const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");

/** Nguồn event nội bộ gửi sang Lambda quotation (khớp `backend/quotation/src/handlers/internal.js`). */
const INTERNAL_SOURCE = "inla.s3";

function bearerHeader(event) {
  const headers = event?.headers || {};
  return headers.authorization || headers.Authorization || "";
}

/**
 * Hỏi Lambda quotation (Lambda Invoke đồng bộ, không qua API Gateway) xem người gọi có được
 * `operation` trên file của báo giá cha không. Module này không kết nối DB.
 * Chuyển nguyên claims JWT và Bearer token để quotation tự xác định người gọi như route HTTP của nó.
 * Lỗi invoke hoặc quotation lỗi → ném ra (500); chỉ `allowed: true` mới cho presign.
 */
async function checkQuotationAccess(event, operation, key, client = new LambdaClient({})) {
  const functionName = (process.env.QUOTATION_LAMBDA_NAME || "").trim();
  const payload = {
    source: INTERNAL_SOURCE,
    action: "checkStorageAccess",
    operation,
    quotationCode: key.quotationCode,
    lineNumber: key.lineNumber,
    section: key.section,
    fileName: key.fileName,
    requestContext: { authorizer: { jwt: { claims: event.requestContext?.authorizer?.jwt?.claims || null } } },
    headers: { authorization: bearerHeader(event) },
  };
  const res = await client.send(
    new InvokeCommand({
      FunctionName: functionName,
      InvocationType: "RequestResponse",
      Payload: Buffer.from(JSON.stringify(payload)),
    })
  );
  const body = res.Payload ? Buffer.from(res.Payload).toString("utf8") : "";
  if (res.FunctionError) {
    throw new Error(`Quotation access check failed: ${res.FunctionError} ${body.slice(0, 300)}`);
  }
  let result;
  try {
    result = JSON.parse(body);
  } catch {
    throw new Error("Quotation access check returned an invalid payload.");
  }
  return result?.allowed === true;
}

module.exports = { checkQuotationAccess, INTERNAL_SOURCE };
