const crypto = require("crypto");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { query } = require("inla-s-db");
const { fail, json } = require("../lib/http");

/**
 * In form báo giá ra PDF (Sales, QA, R&D). Quotation chỉ kiểm quyền, gom dữ liệu rồi:
 * 1) gọi ĐỒNG BỘ Lambda s3 xin URL PUT + GET cho object `quotations/{code}/print/*.pdf`;
 * 2) gọi BẤT ĐỒNG BỘ Lambda file-generator (template + dữ liệu + URL PUT);
 * 3) trả URL GET cho frontend và kết thúc. Quotation không có S3 client và không chờ file.
 */
const PDF = "application/pdf";

/** Trạng thái cho in theo từng form (user chốt 2026-12-09). `draft` và `cancelled` không bao giờ in. */
const AFTER_RND_SUBMIT = ["executor_consolidation", "approved", "rejected", "closed"];
const PRINT_FORMS = {
  sales: {
    templateName: "BM02-QT01-BH",
    filePrefix: "YCBG",
    statuses: new Set(["qa_rnd_review", ...AFTER_RND_SUBMIT]),
  },
  qa: { templateName: "FORM-QA", filePrefix: "TCKT", statuses: new Set(AFTER_RND_SUBMIT) },
  rnd: { templateName: "BM03-QT02-LTM", filePrefix: "PASX", statuses: new Set(AFTER_RND_SUBMIT) },
};

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

function parsePrintBody(body) {
  const form = body?.form;
  if (typeof form !== "string" || !Object.prototype.hasOwnProperty.call(PRINT_FORMS, form)) {
    throw validationError("form must be one of: sales, qa, rnd.");
  }
  return { form };
}

function canPrint(form, workflowStatus) {
  return PRINT_FORMS[form].statuses.has(workflowStatus);
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function stamp(date) {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `-${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
  );
}

/** Ngày in theo giờ Việt Nam (UTC+7, không có giờ mùa hè): dd/MM/yyyy HH:mm. */
function printedAtText(date) {
  const vn = new Date(date.getTime() + 7 * 3600 * 1000);
  return `${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

async function loadPrintLines(quotationCode) {
  const result = await query(
    `SELECT line_number, item_name FROM quotation_line_items WHERE quotation_code = $1 ORDER BY line_number`,
    [quotationCode]
  );
  return result.rows.map((r) => ({ lineNumber: Number(r.line_number), productName: r.item_name ?? "" }));
}

function buildPrintData(quotationCode, lines, now) {
  return { quotationCode, printedAt: printedAtText(now), lines };
}

function parsePayload(output) {
  const text = Buffer.from(output.Payload || []).toString("utf8");
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function envName(name) {
  return (process.env[name] || "").trim();
}

/** Lỗi hạ tầng (thiếu env, s3/file-generator lỗi): ghi log, trả 500 chung cho người dùng. */
function infraFailure(reason, extra = {}) {
  console.error(JSON.stringify({ msg: "print form failed", reason, ...extra }));
  return fail(500, "INTERNAL_ERROR", "Không tạo được file in. Vui lòng thử lại sau.");
}

async function requestPrintForm(row, form, deps = {}) {
  const client = deps.client || new LambdaClient({});
  const now = deps.now || new Date();
  const requestId = deps.requestId || crypto.randomUUID();
  const loadLines = deps.loadLines || loadPrintLines;
  const config = PRINT_FORMS[form];
  const quotationCode = row.quotation_code;

  if (!canPrint(form, row.workflow_status)) {
    return fail(409, "CONFLICT", "Quotation status does not allow printing this form.");
  }
  const s3Lambda = envName("S3_LAMBDA_NAME");
  const generatorLambda = envName("FILE_GENERATOR_LAMBDA_NAME");
  if (!s3Lambda || !generatorLambda) {
    return infraFailure("lambda name env missing", { requestId, quotationCode });
  }

  const lines = await loadLines(quotationCode);
  const fileName = `${config.filePrefix}-${quotationCode}.pdf`;
  const objectKey = `quotations/${quotationCode}/print/${form}-${stamp(now)}-${requestId.slice(0, 8)}.pdf`;

  let presigned;
  try {
    const output = await client.send(
      new InvokeCommand({
        FunctionName: s3Lambda,
        InvocationType: "RequestResponse",
        Payload: Buffer.from(
          JSON.stringify({
            source: "inla.quotation",
            action: "presignGeneratedObject",
            objectKey,
            contentType: PDF,
            downloadFileName: fileName,
          })
        ),
      })
    );
    presigned = output.FunctionError ? null : parsePayload(output);
  } catch (error) {
    return infraFailure("s3 invoke failed", { requestId, quotationCode, error: error.message });
  }
  if (!presigned || presigned.ok !== true || !presigned.getUrl || !presigned.putUrl) {
    return infraFailure("s3 presign refused", { requestId, quotationCode });
  }

  try {
    await client.send(
      new InvokeCommand({
        FunctionName: generatorLambda,
        InvocationType: "Event",
        Payload: Buffer.from(
          JSON.stringify({
            requestId,
            templateName: config.templateName,
            data: buildPrintData(quotationCode, lines, now),
            putUrl: presigned.putUrl,
            contentType: PDF,
          })
        ),
      })
    );
  } catch (error) {
    return infraFailure("file-generator invoke failed", { requestId, quotationCode, error: error.message });
  }

  console.log(JSON.stringify({ msg: "print form requested", requestId, quotationCode, form, objectKey }));
  return json(200, { url: presigned.getUrl, fileName });
}

module.exports = {
  PRINT_FORMS,
  parsePrintBody,
  canPrint,
  buildPrintData,
  printedAtText,
  requestPrintForm,
};
