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
  RND_INTEGER_RULES,
} = require("./rndLineColumns");

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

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
  const result = await query(
    `SELECT rnd.line_number,
       ${RND_LINE_SQL_SELECT}
     FROM quotation_line_items_rnd rnd
     WHERE rnd.quotation_code = $1
     ORDER BY rnd.line_number`,
    [quotationCode]
  );
  return result.rows.map(mapRndLineRow);
}

function optionalQaText(item, key) {
  if (item[key] === undefined) return undefined;
  if (item[key] === null) return null;
  const text = String(item[key]).trim();
  return text || null;
}

function parseRunPaperStructures(value, index) {
  if (value === undefined || value === null) return null;
  if (!Array.isArray(value)) throw new Error(`INVALID:qaLineData[${index}].runPaperStructures`);
  return value.map((entry, si) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`INVALID:qaLineData[${index}].runPaperStructures[${si}]`);
    }
    for (const key of ["paperTypes", "basisWeights"]) {
      if (entry[key] !== undefined && entry[key] !== null && !Array.isArray(entry[key])) {
        throw new Error(`INVALID:qaLineData[${index}].runPaperStructures[${si}].${key}`);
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
    throw new Error(`INVALID:qaLineData[${index}].${key}`);
  }
  return n;
}

const QA_TEXT_API_KEYS = QA_LINE_COLUMN_MAP.filter(
  ([k]) => k !== "runPaperStructures" && !QA_NUMERIC_KEYS.has(k)
).map(([k]) => k);

function parseQaLineItemRaw(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`INVALID:qaLineData[${index}]`);
  }
  const lineNumber = Number(item.lineNumber);
  if (!Number.isInteger(lineNumber) || lineNumber < 1) {
    throw new Error(`INVALID:qaLineData[${index}].lineNumber`);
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

function assertQaLineDataForPut(qaLineData, lineNumbers, layerCounts = new Map()) {
  if (!Array.isArray(qaLineData)) {
    return fail(400, "VALIDATION_ERROR", "qaLineData must be an array.");
  }
  if (lineNumbers.length === 0) {
    if (qaLineData.length !== 0) {
      return fail(400, "VALIDATION_ERROR", "qaLineData must be empty when the cycle has no line items.");
    }
    return { normalized: [] };
  }
  if (qaLineData.length !== lineNumbers.length) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "qaLineData length must match quotation line items for this cycle."
    );
  }
  const need = new Set(lineNumbers);
  const parsed = [];
  const seen = new Set();
  try {
    for (let i = 0; i < qaLineData.length; i++) {
      const raw = parseQaLineItemRaw(qaLineData[i], i);
      if (!need.has(raw.lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `qaLineData references unknown lineNumber ${raw.lineNumber}.`);
      }
      if (seen.has(raw.lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${raw.lineNumber} in qaLineData.`);
      }
      seen.add(raw.lineNumber);
      parsed.push(raw);
    }
  } catch (e) {
    if (e.message.startsWith("INVALID:")) {
      return fail(400, "VALIDATION_ERROR", `Invalid ${e.message.slice(8).replace(/:/g, ".")}.`);
    }
    throw e;
  }
  for (const n of need) {
    if (!seen.has(n)) {
      return fail(400, "VALIDATION_ERROR", `qaLineData is missing lineNumber ${n}.`);
    }
  }
  parsed.sort((a, b) => a.lineNumber - b.lineNumber);
  for (const line of parsed) {
    const err = validateQaLineShape(line, layerCounts.get(line.lineNumber));
    if (err) return err;
  }
  return { normalized: parsed };
}

function parseRndMoney(item, key, index) {
  const val = item[key];
  if (val === undefined) return undefined;
  if (val === null) return null;
  const n = Number(val);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`INVALID:rndLineData[${index}].${key}`);
  }
  return n;
}

function parseRndIntegerField(item, key, index) {
  const rule = RND_INTEGER_RULES[key];
  const val = item[key];
  if (val === undefined) return undefined;
  if (val === null) {
    if (!rule.allowNull) {
      throw new Error(`INVALID:rndLineData[${index}].${key}`);
    }
    return null;
  }
  const n = Number(val);
  if (!Number.isInteger(n) || n < rule.min || n > rule.max) {
    throw new Error(`INVALID:rndLineData[${index}].${key}`);
  }
  return n;
}

function optionalRndText(item, key) {
  if (item[key] === undefined) return undefined;
  if (item[key] === null) return null;
  const text = String(item[key]).trim();
  return text || null;
}

function parseRndLineItemRaw(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw new Error(`INVALID:rndLineData[${index}]`);
  }
  const lineNumber = Number(item.lineNumber);
  if (!Number.isInteger(lineNumber) || lineNumber < 1) {
    throw new Error(`INVALID:rndLineData[${index}].lineNumber`);
  }
  const row = { lineNumber };
  for (const [apiKey] of RND_LINE_COLUMN_MAP) {
    if (RND_MONEY_KEYS.has(apiKey)) {
      row[apiKey] = parseRndMoney(item, apiKey, index);
    } else if (RND_INTEGER_KEYS.has(apiKey)) {
      const parsed = parseRndIntegerField(item, apiKey, index);
      if (parsed === undefined) {
        const rule = RND_INTEGER_RULES[apiKey];
        row[apiKey] = rule.allowNull ? null : (rule.putDefault ?? null);
      } else {
        row[apiKey] = parsed;
      }
    } else {
      const val = optionalRndText(item, apiKey);
      row[apiKey] = val === undefined ? null : val;
    }
  }
  return row;
}

function rndPalletIntInRange(value, key) {
  if (value == null) return false;
  const rule = RND_INTEGER_RULES[key];
  const n = Number(value);
  return Number.isInteger(n) && n >= rule.min && n <= rule.max;
}

/** PUT một dòng QA: parse + luật QA với `layerCount` (N) của dòng Sales. Lỗi → 400, không ghi gì. */
function assertQaLineRowForPut(item, expectedLineNumber, layerCount) {
  try {
    const raw = parseQaLineItemRaw(item, 0);
    if (raw.lineNumber !== expectedLineNumber) {
      return fail(
        400,
        "VALIDATION_ERROR",
        `lineNumber ${raw.lineNumber} does not match path lineNumber ${expectedLineNumber}.`
      );
    }
    const err = validateQaLineShape(raw, layerCount);
    if (err) return err;
    return { normalized: raw };
  } catch (e) {
    if (e.message.startsWith("INVALID:")) {
      return fail(400, "VALIDATION_ERROR", `Invalid ${e.message.slice(8).replace(/:/g, ".")}.`);
    }
    throw e;
  }
}

function assertRndLineRowForPut(item, expectedLineNumber) {
  try {
    const raw = parseRndLineItemRaw(item, 0);
    if (raw.lineNumber !== expectedLineNumber) {
      return fail(
        400,
        "VALIDATION_ERROR",
        `lineNumber ${raw.lineNumber} does not match path lineNumber ${expectedLineNumber}.`
      );
    }
    return { normalized: raw };
  } catch (e) {
    if (e.message.startsWith("INVALID:")) {
      return fail(400, "VALIDATION_ERROR", `Invalid ${e.message.slice(8).replace(/:/g, ".")}.`);
    }
    throw e;
  }
}

function validateRndLineShape(line, { forComplete = false } = {}) {
  if (forComplete) {
    if (line.printingPlateCost == null || Number(line.printingPlateCost) < 0) {
      return fail(400, "VALIDATION_ERROR", `printingPlateCost is required for line ${line.lineNumber}.`);
    }
    if (line.dieCost == null || Number(line.dieCost) < 0) {
      return fail(400, "VALIDATION_ERROR", `dieCost is required for line ${line.lineNumber}.`);
    }
    if (!nonEmptyText(line.productionPlan)) {
      return fail(400, "VALIDATION_ERROR", `productionPlan is required for line ${line.lineNumber}.`);
    }
    if (!rndPalletIntInRange(line.palletCartonsPerLayer, "palletCartonsPerLayer")) {
      return fail(
        400,
        "VALIDATION_ERROR",
        `palletCartonsPerLayer (10–16) is required for line ${line.lineNumber}.`
      );
    }
    if (!rndPalletIntInRange(line.palletLayers, "palletLayers")) {
      return fail(
        400,
        "VALIDATION_ERROR",
        `palletLayers (4–7) is required for line ${line.lineNumber}.`
      );
    }
    if (!rndPalletIntInRange(line.palletWrapRounds, "palletWrapRounds")) {
      return fail(
        400,
        "VALIDATION_ERROR",
        `palletWrapRounds (0–10) is required for line ${line.lineNumber}.`
      );
    }
  }
  return null;
}

function assertRndLineDataForPut(rndLineData, lineNumbers) {
  if (!Array.isArray(rndLineData)) {
    return fail(400, "VALIDATION_ERROR", "rndLineData must be an array.");
  }
  if (lineNumbers.length === 0) {
    if (rndLineData.length !== 0) {
      return fail(400, "VALIDATION_ERROR", "rndLineData must be empty when the cycle has no line items.");
    }
    return { normalized: [] };
  }
  if (rndLineData.length !== lineNumbers.length) {
    return fail(
      400,
      "VALIDATION_ERROR",
      "rndLineData length must match quotation line items for this cycle."
    );
  }
  const need = new Set(lineNumbers);
  const parsed = [];
  const seen = new Set();
  try {
    for (let i = 0; i < rndLineData.length; i++) {
      const raw = parseRndLineItemRaw(rndLineData[i], i);
      if (!need.has(raw.lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `rndLineData references unknown lineNumber ${raw.lineNumber}.`);
      }
      if (seen.has(raw.lineNumber)) {
        return fail(400, "VALIDATION_ERROR", `Duplicate lineNumber ${raw.lineNumber} in rndLineData.`);
      }
      seen.add(raw.lineNumber);
      parsed.push(raw);
    }
  } catch (e) {
    if (e.message.startsWith("INVALID:")) {
      return fail(400, "VALIDATION_ERROR", `Invalid ${e.message.slice(8).replace(/:/g, ".")}.`);
    }
    throw e;
  }
  for (const n of need) {
    if (!seen.has(n)) {
      return fail(400, "VALIDATION_ERROR", `rndLineData is missing lineNumber ${n}.`);
    }
  }
  parsed.sort((a, b) => a.lineNumber - b.lineNumber);
  return { normalized: parsed };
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
  const lines = await fetchRndLinesForQuotation(quotationCode);
  if (lineNumbers.length === 0) return null;
  if (lines.length !== lineNumbers.length) {
    return fail(400, "VALIDATION_ERROR", "R&D line data must cover every line item before complete.");
  }
  const byLine = new Map(lines.map((l) => [l.lineNumber, l]));
  for (const n of lineNumbers) {
    const line = byLine.get(n);
    if (!line) {
      return fail(400, "VALIDATION_ERROR", `R&D data missing for line ${n}.`);
    }
    const err = validateRndLineShape(line, { forComplete: true });
    if (err) return err;
  }
  return null;
}

module.exports = {
  fetchLineNumbersOrdered,
  fetchLineLayerCounts,
  fetchQaLinesForQuotation,
  fetchRndLinesForQuotation,
  assertQaLineDataForPut,
  assertRndLineDataForPut,
  assertQaLineRowForPut,
  assertRndLineRowForPut,
  validateQaLineShape,
  validateRndLineShape,
  validateQaCompleteForQuotation,
  validateRndCompleteForQuotation,
};
