/** camelCase API field → snake_case DB column on `quotation_line_items_qa`. */

const QA_LINE_COLUMN_MAP = [
  ["runQaNote", "run_qa_note"],
  ["runBurstStandard", "run_burst_standard"],
  ["runCompressionStandard", "run_compression_standard"],
  ["runWeightLimitStandard", "run_weight_limit_standard"],
  ["runEdgeCrushStandard", "run_edge_crush_standard"],
  ["runSlipAngleStandard", "run_slip_angle_standard"],
  ["runMoistureResistance", "run_moisture_resistance"],
  ["runMoistureResistanceTc", "run_moisture_resistance_tc"],
  ["runPaperStructures", "run_paper_structures"],
];

/** API keys whose DB column is `numeric` (mapped to JS number). */
const QA_NUMERIC_KEYS = new Set(["runMoistureResistanceTc"]);

const QA_LINE_SQL_SELECT = QA_LINE_COLUMN_MAP.map(([, col]) => `qa.${col}`).join(",\n       ");

function parseRunPaperStructuresJson(value) {
  if (value == null) return null;
  let parsed = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  return parsed;
}

function mapQaLineRowFromDb(row) {
  const out = { lineNumber: row.line_number };
  for (const [apiKey, dbCol] of QA_LINE_COLUMN_MAP) {
    if (apiKey === "runPaperStructures") {
      out.runPaperStructures = parseRunPaperStructuresJson(row[dbCol]);
    } else if (QA_NUMERIC_KEYS.has(apiKey)) {
      out[apiKey] = row[dbCol] == null ? null : Number(row[dbCol]);
    } else {
      out[apiKey] = row[dbCol] ?? null;
    }
  }
  return out;
}

function qaLineUpdateAssignments(startParamIndex) {
  const sets = [];
  let i = startParamIndex;
  for (const [, dbCol] of QA_LINE_COLUMN_MAP) {
    sets.push(
      dbCol === "run_paper_structures"
        ? `${dbCol} = $${i}::jsonb`
        : `${dbCol} = $${i}`
    );
    i += 1;
  }
  return { setSql: sets.join(",\n           "), paramCount: QA_LINE_COLUMN_MAP.length };
}

function qaLineUpdateParams(line) {
  return QA_LINE_COLUMN_MAP.map(([apiKey]) => {
    if (apiKey === "runPaperStructures") {
      if (line.runPaperStructures === undefined) return null;
      if (line.runPaperStructures === null) return null;
      return JSON.stringify(line.runPaperStructures);
    }
    const val = line[apiKey];
    if (val === undefined) return null;
    return val;
  });
}

const QA_DB_COPY_LIST = QA_LINE_COLUMN_MAP.map(([, col]) => col).join(", ");

function qaFlatSelectList(alias = "qa") {
  return QA_LINE_COLUMN_MAP.map(([, col]) => `${alias}.${col}`).join(", ");
}

module.exports = {
  QA_LINE_COLUMN_MAP,
  QA_NUMERIC_KEYS,
  QA_LINE_SQL_SELECT,
  QA_DB_COPY_LIST,
  mapQaLineRowFromDb,
  qaLineUpdateAssignments,
  qaLineUpdateParams,
  qaFlatSelectList,
};
