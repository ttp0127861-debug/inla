/** camelCase API field → snake_case DB column on `quotation_line_items_rnd`. */

const RND_LINE_COLUMN_MAP = [
  ["printingPlateCost", "printing_plate_cost"],
  ["dieCost", "die_cost"],
  ["productionPlan", "production_plan"],
  ["rndNote", "rnd_note"],
  ["layoutCode", "layout_code"],
  ["dieCode", "die_code"],
  ["layoutQuoteCode", "layout_quote_code"],
  ["dieQuoteCode", "die_quote_code"],
  ["fluteKind", "flute_kind"],
  ["creasing", "creasing"],
  ["sheetSize", "sheet_size"],
  ["fluteOther", "flute_other"],
  ["printOtherNotes", "print_other_notes"],
  ["finishGlue", "finish_glue"],
  ["finishStaple", "finish_staple"],
  ["finishDieCut", "finish_die_cut"],
  ["filmLamination", "film_lamination"],
  ["bundlingMethod", "bundling_method"],
  ["palletNotes", "pallet_notes"],
  ["palletCartonsPerLayer", "pallet_cartons_per_layer"],
  ["palletLayers", "pallet_layers"],
  ["palletWrapRounds", "pallet_wrap_rounds"],
];

const RND_MONEY_KEYS = new Set(["printingPlateCost", "dieCost"]);
const RND_INTEGER_KEYS = new Set([
  "palletCartonsPerLayer",
  "palletLayers",
  "palletWrapRounds",
]);

/** @type {Record<string, { min: number, max: number, allowNull: boolean, putDefault?: number }>} */
const RND_INTEGER_RULES = {
  palletCartonsPerLayer: { min: 10, max: 16, allowNull: true },
  palletLayers: { min: 4, max: 7, allowNull: true },
  palletWrapRounds: { min: 0, max: 10, allowNull: false, putDefault: 0 },
};

/** @deprecated alias — money fields only */
const RND_NUMERIC_KEYS = RND_MONEY_KEYS;

const RND_LINE_SQL_SELECT = RND_LINE_COLUMN_MAP.map(([, col]) => `rnd.${col}`).join(",\n       ");

const RND_DB_LIST = RND_LINE_COLUMN_MAP.map(([, col]) => col).join(", ");

function mapRndLineRowFromDb(row) {
  const out = { lineNumber: row.line_number };
  for (const [apiKey, dbCol] of RND_LINE_COLUMN_MAP) {
    const val = row[dbCol];
    if (RND_MONEY_KEYS.has(apiKey)) {
      out[apiKey] = val != null ? Number(val) : null;
    } else if (RND_INTEGER_KEYS.has(apiKey)) {
      out[apiKey] = val != null ? Math.trunc(Number(val)) : null;
    } else {
      out[apiKey] = val ?? null;
    }
  }
  return out;
}

function rndLineUpdateAssignments(startParamIndex) {
  const sets = [];
  let i = startParamIndex;
  for (const [apiKey, dbCol] of RND_LINE_COLUMN_MAP) {
    sets.push(`${dbCol} = $${i}`);
    i += 1;
  }
  return { setSql: sets.join(",\n           "), paramCount: RND_LINE_COLUMN_MAP.length };
}

function rndLineUpdateParams(line) {
  return RND_LINE_COLUMN_MAP.map(([apiKey]) => {
    const val = line[apiKey];
    if (val === undefined) {
      if (RND_MONEY_KEYS.has(apiKey)) return 0;
      const rule = RND_INTEGER_RULES[apiKey];
      if (rule) return rule.putDefault !== undefined ? rule.putDefault : null;
      return null;
    }
    if (RND_MONEY_KEYS.has(apiKey)) {
      return val == null ? 0 : Number(val);
    }
    if (RND_INTEGER_KEYS.has(apiKey)) {
      return val == null ? null : Math.trunc(Number(val));
    }
    return val;
  });
}

function rndFlatSelectList(alias = "rnd") {
  return RND_LINE_COLUMN_MAP.map(([, col]) => `${alias}.${col}`).join(", ");
}

module.exports = {
  RND_LINE_COLUMN_MAP,
  RND_LINE_SQL_SELECT,
  RND_DB_LIST,
  RND_MONEY_KEYS,
  RND_INTEGER_KEYS,
  RND_INTEGER_RULES,
  RND_NUMERIC_KEYS,
  mapRndLineRowFromDb,
  rndLineUpdateAssignments,
  rndLineUpdateParams,
  rndFlatSelectList,
};