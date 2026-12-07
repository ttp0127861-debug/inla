const { query } = require("inla-s-db");
const { fail } = require("../lib/http");
const { mapQaLineRow, mapRndLineRow } = require("./mappers");
const { QA_LINE_SQL_SELECT, QA_LINE_COLUMN_MAP, QA_NUMERIC_KEYS } = require("./qaLineColumns");
const { qaLineRuleError, QA_PAPER_LAYER_SLOTS } = require("./qaLineRules");
const {
  RND_LINE_SQL_SELECT,
  RND_LINE_COLUMN_MAP,
  RND_MONEY_KEYS,
  RND_INTEGER_KEYS,
  RND_PLATE_COUNT,
  RND_PLATE_COLUMN_MAP,
  emptyPrintPlates,
  mapPrintPlatesFromDb,
} = require("./rndLineColumns");
const { rndLineRuleError } = require("./rndLineRules");

async function fetchLineNumbersOrdered(quotationCode) {
  const result = await query(
    `SELECT line_number FROM quotation_line_items WHERE quotation_code = $1 ORDER BY line_number`,
    [quotationCode]
  );
  return result.rows.map((r) => r.line_number);
}

/** `Map<lineNumber, layer_count>` của các dòng Sales (N dùng cho luật kết cấu giấy QA). */
async function fetchLineLayerCounts(quotationCode) {
  const result = await query(
    `SELECT line_number, layer_count FROM quotation_line_items WHERE quotation_code = $1 ORDER BY line_number`,
    [quotationCode]
  );
  return new Map(result.rows.map((r) => [r.line_number, r.layer_count == null ? null : Number(r.layer_count)]));
}

async function fetchQaLinesForQuotation(quotationCode) {
  const result = await query(
    `SELECT qa.line_number,
       ${QA_LINE_SQL_SELECT}
     FROM quotation_line_items_qa qa
     WHERE qa.quotation_code = $1
     ORDER BY qa.line_number`,
    [quotationCode]
  );
  return result.rows.map(mapQaLineRow);
}

async function fetchRndLinesForQuotation(quotationCode) {
  const [lines, plates] = await Promise.all([
    query(
      `SELECT rnd.line_number,
       ${RND_LINE_SQL_SELECT}
     FROM quotation_line_items_rnd rnd
     WHERE rnd.quotation_code = $1
     ORDER BY rnd.line_number`,
      [quotationCode]
    ),
    query(
      `SELECT line_number, plate_no, color_system, formula_composition, quota, trame, anilox
     FROM quotation_line_items_rnd_print_plates
     WHERE quotation_code = $1
     ORDER BY line_number, plate_no`,
      [quotationCode]
    ),
  ]);
  const platesByLine = new Map();
  for (const row of plates.rows) {
    if (!platesByLine.has(row.line_number)) platesByLine.set(row.line_number, []);
    platesByLine.get(row.line_number).push(row);
  }
  return lines.rows.map((row) => ({
    ...mapRndLineRow(row),
    printPlates: mapPrintPlatesFromDb(platesByLine.get(row.line_number)),
  }));
}

function optionalQaText(item, key) {
  if (item[key] === undefined) return undefined;
  if (item[key] === null) return null;
  const text = String(item[key]).trim();
  return text || null;
}

function parseRunPaperStructures(value, index) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw new Error(`INVALID:lineItems[${index}].runPaperStructures`);
  return value.map((entry, si) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`INVALID:lineItems[${index}].runPaperStructures[${si}]`);
    }
    for (const key of ["paperTypes", "basisWeights"]) {
      if (entry[key] !== undefined && entry[key] !== null && !Array.isArray(entry[key])) {
        throw new Error(`INVALID:lineItems[${index}].runPaperStructures[${si}].${key}`);
      }
    }
    // Client gửi lớp 1..N; lưu đủ 7 ô (N+1..7 rỗng). Mảng dài hơn 7 giữ nguyên để luật báo lỗi.
    const pad = (arr) => {
      const cells = (Array.isArray(arr) ? arr : []).map((v) => String(v ?? "").trim());
      while (cells.length < QA_PAPER_LAYER_SLOTS) cells.push("");
      return cells;
    };
    return { paperTypes: pad(entry.paperTypes), basisWeights: pad(entry.basisWeights) };
  });
}

function parseQaNumber(item, key, index) {
  const val = item[key];
  if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) return null;
  const n = Number(val);
  if (typeof val === "boolean" || !Number.isFinite(n) || n < 0 || n >= 1e16) {
    throw new Error(`INVALID:lineItems[${index}].${key}`);
  }
  return n;
}

const QA_TEXT_API_KEYS = QA_LINE_COLUMN_MAP.filter(
  ([k]) => k !== "runPaperStructures" && !QA_NUMERIC_KEYS.has(k)
).map(([k]) => k);

function parseQaLineItemRaw(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`INVALID:lineItems[${index}]`);
  }
  const lineNumber = Number(item.lineNumber);
  if (!Number.isInteger(lineNumber) || lineNumber < 1) {
    throw new Error(`INVALID:lineItems[${index}].lineNumber`);
  }
  const row = { lineNumber, runPaperStructures: parseRunPaperStructures(item.runPaperStructures, index) };
  for (const key of QA_TEXT_API_KEYS) {
    const val = optionalQaText(item, key);
    row[key] = val === undefined ? null : val;
  }
  for (const key of QA_NUMERIC_KEYS) {
    row[key] = parseQaNumber(item, key, index);
  }
  return row;
}

/** Luật QA (`qaLineRules.js`) → 400 VALIDATION_ERROR, hoặc `null` khi hợp lệ. */
function validateQaLineShape(line, layerCount) {
  const message = qaLineRuleError(line, layerCount);
  return message ? fail(400, "VALIDATION_ERROR", message) : null;
}

/** Chữ ký so sánh của một dòng QA (đã chuẩn hóa hoặc đọc từ DB): bằng nhau ⇔ không cần UPDATE. */
function qaLineCompareKey(line) {
  const out = [];
  for (const [apiKey] of QA_LINE_COLUMN_MAP) {
    const val = line?.[apiKey];
    if (apiKey === "runPaperStructures") {
      if (!Array.isArray(val)) {
        out.push(null);
        continue;
      }
      const pad = (arr) => {
        const cells = (Array.isArray(arr) ? arr : []).map((v) => String(v ?? "").trim());
        while (cells.length < QA_PAPER_LAYER_SLOTS) cells.push("");
        return cells;
      };
      out.push(val.map((set) => [pad(set?.paperTypes), pad(set?.basisWeights)]));
    } else if (QA_NUMERIC_KEYS.has(apiKey)) {
      out.push(val == null || val === "" ? null : Number(val));
    } else {
      out.push(val == null ? null : String(val).trim() || null);
    }
  }
  return JSON.stringify(out);
}

function invalidQaResponse(e) {
  if (e.message.startsWith("INVALID:")) {
    return fail(400, "VALIDATION_ERROR", `Invalid ${e.message.slice(8).replace(/:/g, ".")}.`);
  }
  throw e;
}

/**
 * `PUT /quotations/{code}/qa`: `lineItems` phải đúng tập dòng của báo giá (mỗi `lineNumber` một lần).
 * `includesQaDetail` (mặc định `true`): `true` → dòng thay toàn bộ phần QA và phải qua `qaLineRuleError`;
 * `false` → giữ dữ liệu DB, không kiểm luật, bỏ qua field gửi kèm. Lỗi → 400, không ghi dòng nào.
 * Trả `{ detailLines }`: các dòng `true` đã chuẩn hóa, theo `lineNumber` tăng dần.
 */
function assertQaSaveLineItems(lineItems, layerCounts) {
  if (!Array.isArray(lineItems)) {
    return fail(400, "VALIDATION_ERROR", "lineItems must be an array.");
  }
  const seen = new Set();
  const detailLines = [];
  try {
    for (let i = 0; i < lineItems.length; i++) {
      const item = lineItems[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new Error(`INVALID:lineItems[${i}]`);
      }
      const lineNumber = item.lineNumber;
      if (typeof lineNumber !== "number" || !Number.isInteger(lineNumber) || lineNumber < 1) {
        throw new Error(`INVALID:lineItems[${i}].lineNumber`);
      }
      const flag = item.includesQaDetail;
      if (flag !== undefined && typeof flag !== "boolean") {
        throw new Error(`INVALID:lineItems[${i}].includesQaDetail`);
      }
      if (!layerCounts.has(lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `lineItems references unknown lineNumber ${lineNumber}.`);
      }
      if (seen.has(lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${lineNumber} in lineItems.`);
      }
      seen.add(lineNumber);
      if (flag !== false) detailLines.push(parseQaLineItemRaw(item, i));
    }
  } catch (e) {
    return invalidQaResponse(e);
  }
  for (const n of layerCounts.keys()) {
    if (!seen.has(n)) {
      return fail(400, "VALIDATION_ERROR", `lineItems is missing lineNumber ${n}.`);
    }
  }
  detailLines.sort((a, b) => a.lineNumber - b.lineNumber);
  for (const line of detailLines) {
    const err = validateQaLineShape(line, layerCounts.get(line.lineNumber));
    if (err) return err;
  }
  return { detailLines };
}

/* ------------------------------------------------------------------ R&D (QUO-07) */

function invalidRnd(index, key) {
  return new Error(`INVALID:lineItems[${index}]${key ? `.${key}` : ""}`);
}

function parseRndMoney(item, key, index) {
  const val = item[key];
  if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) return null;
  const n = Number(val);
  if (typeof val === "boolean" || !Number.isFinite(n) || n >= 1e16) throw invalidRnd(index, key);
  return n;
}

function parseRndInteger(item, key, index) {
  const val = item[key];
  if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) return null;
  const n = Number(val);
  if (typeof val === "boolean" || !Number.isInteger(n)) throw invalidRnd(index, key);
  return n;
}

function parseRndText(value, index, key) {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" && typeof value !== "number") throw invalidRnd(index, key);
  // Cột `text` của Postgres không chứa được NUL: 400 thay vì lỗi DB 500.
  if (String(value).includes("\u0000")) throw invalidRnd(index, key);
  const text = String(value).trim();
  return text || null;
}

/** `printPlates`: tối đa 7 phần tử, `plateNo` 1..7 không trùng; trả đủ 7 bảng in (bảng không gửi = trống). */
function parseRndPrintPlates(value, index) {
  const plates = emptyPrintPlates();
  if (value === undefined || value === null) return plates;
  if (!Array.isArray(value) || value.length > RND_PLATE_COUNT) throw invalidRnd(index, "printPlates");
  const seen = new Set();
  value.forEach((entry, pi) => {
    const key = `printPlates[${pi}]`;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw invalidRnd(index, key);
    const plateNo = entry.plateNo;
    if (typeof plateNo !== "number" || !Number.isInteger(plateNo) || plateNo < 1 || plateNo > RND_PLATE_COUNT) {
      throw invalidRnd(index, `${key}.plateNo`);
    }
    if (seen.has(plateNo)) throw invalidRnd(index, `${key}.plateNo`);
    seen.add(plateNo);
    for (const [apiKey] of RND_PLATE_COLUMN_MAP) {
      plates[plateNo - 1][apiKey] = parseRndText(entry[apiKey], index, `${key}.${apiKey}`);
    }
  });
  return plates;
}

/** Dòng R&D gửi `includesRndDetail: true`: thay toàn bộ phần R&D (field vắng → null). Chỉ kiểm kiểu ở đây. */
function parseRndLineItemRaw(item, index) {
  const row = { lineNumber: item.lineNumber };
  for (const [apiKey] of RND_LINE_COLUMN_MAP) {
    if (RND_MONEY_KEYS.has(apiKey)) row[apiKey] = parseRndMoney(item, apiKey, index);
    else if (RND_INTEGER_KEYS.has(apiKey)) row[apiKey] = parseRndInteger(item, apiKey, index);
    else row[apiKey] = parseRndText(item[apiKey], index, apiKey);
  }
  row.printPlates = parseRndPrintPlates(item.printPlates, index);
  return row;
}

/** Chữ ký so sánh một dòng R&D (đã chuẩn hóa hoặc đọc từ DB): bằng nhau ⇔ không cần UPDATE. */
function rndLineCompareKey(line) {
  if (!line) return JSON.stringify(null);
  const scalars = RND_LINE_COLUMN_MAP.map(([apiKey]) => {
    const val = line[apiKey];
    if (RND_MONEY_KEYS.has(apiKey) || RND_INTEGER_KEYS.has(apiKey)) return val == null ? null : Number(val);
    return val == null ? null : String(val).trim() || null;
  });
  const plates = (line.printPlates || emptyPrintPlates()).map((plate) =>
    RND_PLATE_COLUMN_MAP.map(([apiKey]) => (plate[apiKey] == null ? null : String(plate[apiKey]).trim() || null))
  );
  return JSON.stringify([scalars, plates]);
}

/**
 * `PUT /quotations/{code}/rnd`: `lineItems` phải đúng tập dòng của báo giá (mỗi `lineNumber` một lần).
 * `includesRndDetail` (mặc định `true`): `true` → dòng thay toàn bộ phần R&D và phải qua `rndLineRuleError`;
 * `false` → giữ dữ liệu DB, không kiểm luật, bỏ qua field gửi kèm. Lỗi → 400, không ghi dòng nào.
 * Trả `{ detailLines }`: các dòng `true` đã chuẩn hóa, theo `lineNumber` tăng dần.
 */
function assertRndSaveLineItems(lineItems, lineNumbers) {
  if (!Array.isArray(lineItems)) {
    return fail(400, "VALIDATION_ERROR", "lineItems must be an array.");
  }
  const known = new Set(lineNumbers);
  const seen = new Set();
  const detailLines = [];
  try {
    for (let i = 0; i < lineItems.length; i++) {
      const item = lineItems[i];
      if (!item || typeof item !== "object" || Array.isArray(item)) throw invalidRnd(i);
      const lineNumber = item.lineNumber;
      if (typeof lineNumber !== "number" || !Number.isInteger(lineNumber) || lineNumber < 1) {
        throw invalidRnd(i, "lineNumber");
      }
      const flag = item.includesRndDetail;
      if (flag !== undefined && typeof flag !== "boolean") throw invalidRnd(i, "includesRndDetail");
      if (!known.has(lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `lineItems references unknown lineNumber ${lineNumber}.`);
      }
      if (seen.has(lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${lineNumber} in lineItems.`);
      }
      seen.add(lineNumber);
      if (flag !== false) detailLines.push(parseRndLineItemRaw(item, i));
    }
  } catch (e) {
    return invalidQaResponse(e);
  }
  for (const n of known) {
    if (!seen.has(n)) {
      return fail(400, "VALIDATION_ERROR", `lineItems is missing lineNumber ${n}.`);
    }
  }
  detailLines.sort((a, b) => a.lineNumber - b.lineNumber);
  for (const line of detailLines) {
    const err = validateRndLineShape(line);
    if (err) return err;
  }
  return { detailLines };
}

/** Luật R&D (`rndLineRules.js`) → 400 VALIDATION_ERROR, hoặc `null` khi hợp lệ. */
function validateRndLineShape(line) {
  const message = rndLineRuleError(line);
  return message ? fail(400, "VALIDATION_ERROR", message) : null;
}

async function validateQaCompleteForQuotation(quotationCode) {
  const layerCounts = await fetchLineLayerCounts(quotationCode);
  const lineNumbers = [...layerCounts.keys()];
  const lines = await fetchQaLinesForQuotation(quotationCode);
  if (lineNumbers.length === 0) return null;
  if (lines.length !== lineNumbers.length) {
    return fail(400, "VALIDATION_ERROR", "QA line data must cover every line item before complete.");
  }
  const byLine = new Map(lines.map((l) => [l.lineNumber, l]));
  for (const n of lineNumbers) {
    const line = byLine.get(n);
    if (!line) {
      return fail(400, "VALIDATION_ERROR", `QA data missing for line ${n}.`);
    }
    const err = validateQaLineShape(line, layerCounts.get(n));
    if (err) return err;
  }
  return null;
}

async function validateRndCompleteForQuotation(quotationCode) {
  const lineNumbers = await fetchLineNumbersOrdered(quotationCode);
  if (lineNumbers.length === 0) return null;
  const byLine = new Map((await fetchRndLinesForQuotation(quotationCode)).map((l) => [l.lineNumber, l]));
  for (const n of lineNumbers) {
    const line = byLine.get(n);
    if (!line) return fail(400, "VALIDATION_ERROR", `Dòng ${n} — Chưa có dữ liệu R&D`);
    const err = validateRndLineShape(line);
    if (err) return err;
  }
  return null;
}

module.exports = {
  fetchLineNumbersOrdered,
  fetchLineLayerCounts,
  fetchQaLinesForQuotation,
  fetchRndLinesForQuotation,
  assertQaSaveLineItems,
  qaLineCompareKey,
  assertRndSaveLineItems,
  rndLineCompareKey,
  validateQaLineShape,
  validateRndLineShape,
  validateQaCompleteForQuotation,
  validateRndCompleteForQuotation,
};
