const { query } = require("inla-s-db");
const { fail } = require("../lib/http");
const { mapAttachment } = require("./mappers");

/**
 * QUO-08 — dữ liệu EXECUTOR theo SKU (`quotation_line_execution`, `054`) + chi phí R&D chỉ đọc
 * (`quotation_line_items_rnd`). Dùng cho `GET …/line-items/{n}/executor`, `PUT …/executor/consolidation`
 * và kiểm luật khi Hoàn thành task `executor_consolidation`.
 */

const TEXT_MAX = 4000;
const HEADER_SHORT_TEXT_MAX = 500;
/** numeric(18,2): giới hạn kiểu cột, không phải luật nghiệp vụ. */
const NUMERIC_LIMIT = 1e16;

const EXECUTOR_LINE_SELECT = `
  SELECT li.line_number,
         ex.unit_price,
         ex.line_remark,
         ex.executor_rejected,
         ex.executor_rejection_reason,
         r.printing_plate_cost,
         r.die_cost
  FROM quotation_line_items li
  LEFT JOIN quotation_line_execution ex
    ON ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number
  LEFT JOIN quotation_line_items_rnd r
    ON r.quotation_code = li.quotation_code AND r.line_number = li.line_number`;

function numOrNull(value) {
  return value != null ? Number(value) : null;
}

function mapExecutorLineRow(row, lineNumber) {
  return {
    lineNumber: row?.line_number ?? lineNumber,
    unitPrice: numOrNull(row?.unit_price),
    lineRemark: row?.line_remark ?? null,
    rejected: row?.executor_rejected === true,
    rejectionReason: row?.executor_rejection_reason ?? null,
    printingPlateCost: numOrNull(row?.printing_plate_cost),
    dieCost: numOrNull(row?.die_cost),
  };
}

async function loadLineItemExecutor(quotationCode, lineNumber) {
  const result = await query(`${EXECUTOR_LINE_SELECT} WHERE li.quotation_code = $1 AND li.line_number = $2`, [
    quotationCode,
    lineNumber,
  ]);
  return mapExecutorLineRow(result.rows[0], lineNumber);
}

const EXECUTOR_ATTACHMENTS_SQL = `
  SELECT *
  FROM quotation_attachments
  WHERE quotation_code = $1 AND line_number = $2
    AND section = 'executor_consolidation'::attachment_section_enum AND deleted_at IS NULL
  ORDER BY uploaded_at DESC, attachment ASC`;

/** File `executor_consolidation` đang sống của một SKU (tối đa 3), cho `attachments` trong GET `…/executor`. */
async function loadLineItemExecutorAttachments(quotationCode, lineNumber) {
  const result = await query(EXECUTOR_ATTACHMENTS_SQL, [quotationCode, lineNumber]);
  return result.rows.map(mapAttachment);
}

async function fetchExecutorLinesForQuotation(quotationCode) {
  const result = await query(`${EXECUTOR_LINE_SELECT} WHERE li.quotation_code = $1 ORDER BY li.line_number`, [
    quotationCode,
  ]);
  return result.rows.map((row) => mapExecutorLineRow(row));
}

/* ------------------------------------------------------------------ parse (chỉ kiểu + độ dài) */

function invalidField(path) {
  return new Error(`INVALID:${path}`);
}

function parseText(value, path, maxLen) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") throw invalidField(path);
  const text = value.trim();
  if (text.length > maxLen) throw invalidField(path);
  return text || null;
}

function parseMoney(value, path) {
  if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) return null;
  const n = Number(value);
  if (typeof value === "boolean" || !Number.isFinite(n) || Math.abs(n) >= NUMERIC_LIMIT) throw invalidField(path);
  return n;
}

function parseExecutorLineRaw(item, index) {
  const at = `lineItems[${index}]`;
  const rejected = item.rejected === undefined || item.rejected === null ? false : item.rejected;
  if (typeof rejected !== "boolean") throw invalidField(`${at}.rejected`);
  return {
    lineNumber: item.lineNumber,
    unitPrice: parseMoney(item.unitPrice, `${at}.unitPrice`),
    lineRemark: parseText(item.lineRemark, `${at}.lineRemark`, TEXT_MAX),
    rejected,
    rejectionReason: parseText(item.rejectionReason, `${at}.rejectionReason`, TEXT_MAX),
  };
}

/**
 * Phần chung của chu kỳ (`quotation_executor_consolidation`): ghi đè toàn bộ, thiếu field = xóa.
 * `vatRate` thiếu hoặc `null` → 10 (cột NOT NULL, mặc định 10). Không kiểm luật VAT 0–100 ở đây (chỉ khi Hoàn thành).
 */
function parseExecutorHeader(body) {
  const vat = parseMoney(body.vatRate, "vatRate");
  return {
    deliveryTerms: parseText(body.deliveryTerms, "deliveryTerms", HEADER_SHORT_TEXT_MAX),
    consolidationNote: parseText(body.consolidationNote, "consolidationNote", TEXT_MAX),
    paymentTerms: parseText(body.paymentTerms, "paymentTerms", HEADER_SHORT_TEXT_MAX),
    vatRate: vat == null ? 10 : vat,
  };
}

function invalidResponse(e) {
  if (e.message.startsWith("INVALID:")) {
    return fail(400, "VALIDATION_ERROR", `Invalid ${e.message.slice(8)}.`);
  }
  throw e;
}

/**
 * `PUT /quotations/{code}/executor/consolidation` — body `{ deliveryTerms, consolidationNote, paymentTerms, vatRate,
 * lineItems: [{ lineNumber, includesExecutorDetail, unitPrice, lineRemark, rejected, rejectionReason }] }`.
 * `lineItems` = đúng tập dòng của báo giá. `includesExecutorDetail` (mặc định `true`): `true` → ghi đè phần EXECUTOR
 * của dòng; `false` → giữ DB, bỏ qua field gửi kèm. Lưu **không** kiểm luật nghiệp vụ (user 2026-12-08): chỉ kiểu,
 * độ dài, giới hạn cột. Lỗi → 400, không ghi gì. Trả `{ header, detailLines }` đã chuẩn hóa.
 */
function assertExecutorSavePayload(body, lineNumbers) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return fail(400, "VALIDATION_ERROR", "Invalid body.");
  }
  if (!Array.isArray(body.lineItems)) {
    return fail(400, "VALIDATION_ERROR", "lineItems must be an array.");
  }
  const known = new Set(lineNumbers);
  const seen = new Set();
  const detailLines = [];
  let header;
  try {
    header = parseExecutorHeader(body);
    body.lineItems.forEach((item, i) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) throw invalidField(`lineItems[${i}]`);
      const { lineNumber } = item;
      if (typeof lineNumber !== "number" || !Number.isInteger(lineNumber) || lineNumber < 1) {
        throw invalidField(`lineItems[${i}].lineNumber`);
      }
      const flag = item.includesExecutorDetail;
      if (flag !== undefined && typeof flag !== "boolean") throw invalidField(`lineItems[${i}].includesExecutorDetail`);
      if (flag !== false) detailLines.push(parseExecutorLineRaw(item, i));
    });
  } catch (e) {
    return invalidResponse(e);
  }
  for (const item of body.lineItems) {
    if (!known.has(item.lineNumber)) {
      return fail(400, "VALIDATION_ERROR", `lineItems references unknown lineNumber ${item.lineNumber}.`);
    }
    if (seen.has(item.lineNumber)) {
      return fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${item.lineNumber} in lineItems.`);
    }
    seen.add(item.lineNumber);
  }
  for (const n of known) {
    if (!seen.has(n)) return fail(400, "VALIDATION_ERROR", `lineItems is missing lineNumber ${n}.`);
  }
  detailLines.sort((a, b) => a.lineNumber - b.lineNumber);
  return { header, detailLines };
}

function executorLineCompareKey(line) {
  if (!line) return "";
  return JSON.stringify([
    line.unitPrice == null ? null : Number(line.unitPrice),
    line.lineRemark ?? null,
    line.rejected === true,
    line.rejectionReason ?? null,
  ]);
}

function executorHeaderCompareKey(h) {
  if (!h) return "";
  return JSON.stringify([
    h.deliveryTerms ?? null,
    h.consolidationNote ?? null,
    h.paymentTerms ?? null,
    h.vatRate == null ? null : Number(h.vatRate),
  ]);
}

/* ------------------------------------------------------------------ luật Hoàn thành */

/**
 * Luật một SKU khi Hoàn thành. Trả câu lỗi (không có tiền tố dòng) hoặc `null`.
 * - Từ chối: lý do bắt buộc (≤ 4000), đơn giá để trống.
 * - Không từ chối: đơn giá bắt buộc > 0, không có lý do từ chối.
 */
function executorLineRuleError(line) {
  if (line.rejected) {
    if (!line.rejectionReason || !String(line.rejectionReason).trim()) return "Nhập lý do từ chối";
    if (String(line.rejectionReason).length > TEXT_MAX) return `Lý do từ chối tối đa ${TEXT_MAX} ký tự`;
    if (line.unitPrice != null) return "SKU đã từ chối không được có đơn giá";
    return null;
  }
  if (line.unitPrice == null) return "Nhập đơn giá";
  if (!(Number(line.unitPrice) > 0)) return "Đơn giá phải lớn hơn 0";
  if (line.rejectionReason != null && String(line.rejectionReason).trim()) {
    return "SKU chưa từ chối không được có lý do từ chối";
  }
  return null;
}

function executorHeaderRuleError(header) {
  const vat = header?.vatRate;
  if (vat == null || !Number.isFinite(Number(vat)) || Number(vat) < 0 || Number(vat) > 100) {
    return "Thuế VAT phải từ 0 đến 100";
  }
  return null;
}

/**
 * Kiểm toàn bộ khi Hoàn thành: VAT 0–100, mọi SKU theo `executorLineRuleError`.
 * Lỗi → `{ error }` (400, nhiều lỗi xuống dòng). Hợp lệ → `{ outcome: "approved" | "rejected", firstRejectionReason }`.
 */
function evaluateExecutorComplete(header, lines) {
  const messages = [];
  const headerErr = executorHeaderRuleError(header);
  if (headerErr) messages.push(headerErr);
  if (lines.length === 0) messages.push("Báo giá chưa có SKU");
  for (const line of lines) {
    const err = executorLineRuleError(line);
    if (err) messages.push(`Dòng ${line.lineNumber} — ${err}`);
  }
  if (messages.length) return { error: fail(400, "VALIDATION_ERROR", messages.join("\n")) };
  const priced = lines.some((l) => !l.rejected);
  return {
    outcome: priced ? "approved" : "rejected",
    firstRejectionReason: priced ? null : lines[0].rejectionReason,
  };
}

module.exports = {
  EXECUTOR_LINE_SELECT,
  mapExecutorLineRow,
  loadLineItemExecutor,
  loadLineItemExecutorAttachments,
  fetchExecutorLinesForQuotation,
  assertExecutorSavePayload,
  executorLineCompareKey,
  executorHeaderCompareKey,
  executorLineRuleError,
  executorHeaderRuleError,
  evaluateExecutorComplete,
};
