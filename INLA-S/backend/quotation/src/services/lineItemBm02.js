/**
 * BM02 per-line fields — `document/annex/BM02-field-map.md`
 * Post-032: natural key `(quotation_code, line_number)`; flat reads via explicit JOINs.
 */

const {
  INK_COVERAGE_BANDS,
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
  DEFAULT_QUANTITY_UNIT,
} = require("./bm02LineLiterals");
const { QA_DB_COPY_LIST, qaFlatSelectList } = require("./qaLineColumns");
const { RND_DB_LIST, rndFlatSelectList } = require("./rndLineColumns");

// TODO(clone/resubmit): LEGACY_* còn trỏ bảng đã drop ở 041 (clone/re-submit ngoài phạm vi).
/** API camelCase → DB snake_case (legacy tables dropped in 041). */
const LEGACY_PRODUCT_SPEC_COLUMNS = [
  ["itemCode", "item_code"],
  ["fgCode", "fg_code"],
  ["sapCode", "sap_code"],
  ["quantity", "quantity"],
  ["lengthMm", "length_mm"],
  ["widthMm", "width_mm"],
  ["heightMm", "height_mm"],
  ["innerLengthMm", "inner_length_mm"],
  ["innerWidthMm", "inner_width_mm"],
  ["innerHeightMm", "inner_height_mm"],
  ["outerLengthMm", "outer_length_mm"],
  ["outerWidthMm", "outer_width_mm"],
  ["outerHeightMm", "outer_height_mm"],
  ["layerCount", "layer_count"],
  ["boxCategory", "box_category"],
  ["boxStyle", "box_style"],
  ["deliveryLocation", "delivery_location"],
  ["salesLineNote", "sales_line_note"],
];

const LEGACY_TECHNICAL_SPEC_COLUMNS = [
  ["paperStructureNote", "paper_structure_note"],
  ["burstWithDriverNote", "burst_with_driver_note"],
  ["burstWithoutDriverNote", "burst_without_driver_note"],
  ["compressionStrengthNote", "compression_strength_note"],
  ["productWeightG", "product_weight_g"],
];

const LEGACY_MANUFACTURAL_SPEC_COLUMNS = [
  ["printColorCount", "print_color_count"],
  ["inkCoverageBand", "ink_coverage_band"],
  ["moistureResistance", "moisture_resistance"],
  ["moistureResistanceTc", "moisture_resistance_tc"],
  ["laminationKind", "lamination_kind"],
  ["laminationSpec", "lamination_spec"],
  ["outerCoating", "outer_coating"],
];

const LEGACY_PACKAGE_SPEC_COLUMNS = [
  ["unitsPerBundle", "units_per_bundle"],
  ["bundlesPerPallet", "bundles_per_pallet"],
  ["palletStackStrapped", "pallet_stack_strapped"],
  ["palletStackUnstrapped", "pallet_stack_unstrapped"],
  ["shrinkWrap", "shrink_wrap"],
  ["noShrinkWrap", "no_shrink_wrap"],
];

const EXECUTION_COLUMNS = [
  ["unitPrice", "unit_price"],
  ["lineRemark", "line_remark"],
];

const LEGACY_PRODUCT_SPEC_DB_LIST = LEGACY_PRODUCT_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const LEGACY_TECHNICAL_SPEC_DB_LIST = LEGACY_TECHNICAL_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const LEGACY_MANUFACTURAL_SPEC_DB_LIST = LEGACY_MANUFACTURAL_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const LEGACY_PACKAGE_SPEC_DB_LIST = LEGACY_PACKAGE_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const EXECUTION_DB_LIST = EXECUTION_COLUMNS.map(([, col]) => col).join(", ");

function paramsFromColumns(line, columns) {
  return columns.map(([apiKey]) => {
    const v = line[apiKey];
    return v === undefined ? null : v;
  });
}

function placeholdersFromIndex(columns, startIndex, typed = {}) {
  return columns
    .map(([, col], i) => {
      const n = startIndex + i;
      if (typed[col]) return `$${n}::${typed[col]}`;
      return `$${n}`;
    })
    .join(", ");
}

/** `quotation_line_items` header columns (API field → column), insert param order. */
const LINE_HEADER_COLUMNS = [
  ["fgCode", "code"],
  ["itemName", "item_name"],
  ["quantity", "quantity"],
  ["quantityUnit", "quantity_unit"],
  ["productionVolume", "production_volume"],
  ["productionVolumeUnit", "production_volume_unit"],
  ["innerLengthMm", "inner_length_mm"],
  ["innerWidthMm", "inner_width_mm"],
  ["innerHeightMm", "inner_height_mm"],
  ["outerLengthMm", "outer_length_mm"],
  ["outerWidthMm", "outer_width_mm"],
  ["outerHeightMm", "outer_height_mm"],
  ["layerCount", "layer_count"],
  ["fluteType", "flute_type"],
];

/** `quotation_line_items_sales` columns (API field → column). */
const LINE_SALES_COLUMNS = [
  ["boxCategory", "box_category"],
  ["boxStyle", "box_style"],
  ...[1, 2, 3, 4, 5, 6, 7].map((i) => [`paperStructure${i}`, `paper_structure_${i}`]),
  ["burstWithDriverNote", "burst_with_driver_note"],
  ["compressionStrengthNote", "compression_strength_note"],
  ["productWeightG", "product_weight_g"],
  ["printColorCount", "print_color_count"],
  ["inkCoverageBand", "ink_coverage_band"],
  ["moistureResistance", "moisture_resistance"],
  ["moistureResistanceTc", "moisture_resistance_tc"],
  ["laminationKind", "lamination_kind"],
  ["laminationSpec", "lamination_spec"],
  ["outerCoating", "outer_coating"],
  ["outerCoatingSpec", "outer_coating_spec"],
  ["unitsPerBundle", "units_per_bundle"],
  ["bundlesPerPallet", "bundles_per_pallet"],
  ["palletStackStrapped", "pallet_stack_strapped"],
  ["palletStackUnstrapped", "pallet_stack_unstrapped"],
  ["palletColumnStrap", "pallet_column_strap"],
  ["shrinkWrap", "shrink_wrap"],
  ["noShrinkWrap", "no_shrink_wrap"],
  ["deliveryLocation", "delivery_location"],
  ["salesLineNote", "sales_line_note"],
];

const SALES_BOOLEAN_FIELDS = new Set([
  "palletStackStrapped",
  "palletStackUnstrapped",
  "palletColumnStrap",
  "shrinkWrap",
  "noShrinkWrap",
]);

const LINE_HEADER_DB_LIST = LINE_HEADER_COLUMNS.map(([, c]) => c).join(", ");
const LINE_SALES_DB_LIST = LINE_SALES_COLUMNS.map(([, c]) => c).join(", ");
const INK_ENUM = { ink_coverage_band: "ink_coverage_band_enum" };

/** Header bind values (14), after `quotation_code`, `line_number`. */
function lineHeaderBindParams(line) {
  return LINE_HEADER_COLUMNS.map(([k]) => {
    if (k === "quantityUnit") return line.quantityUnit ?? DEFAULT_QUANTITY_UNIT;
    const v = line[k];
    return v === undefined ? null : v;
  });
}

/** Sales bind values (29). Falls back to splitting `paperStructureNote` by newline. */
function lineSalesBindParams(line) {
  const noteLayers =
    typeof line.paperStructureNote === "string" ? line.paperStructureNote.split("\n") : [];
  return LINE_SALES_COLUMNS.map(([k]) => {
    let v = line[k];
    const m = /^paperStructure([1-7])$/.exec(k);
    if (m && v === undefined) v = noteLayers[Number(m[1]) - 1];
    if (SALES_BOOLEAN_FIELDS.has(k)) return v === true;
    if (k === "moistureResistance" && v == null) return MOISTURE_RESISTANCE_NONE;
    if (k === "laminationKind" && v == null) return LAMINATION_KIND_NONE;
    return v === undefined ? null : v;
  });
}

/** INSERT header + empty child rows (SCHEMA §4.13.2.5). Params: code, lineNumber, ...header. */
function lineHeaderInsertSql() {
  const ph = LINE_HEADER_COLUMNS.map((_, i) => `$${i + 3}`).join(", ");
  return `
    WITH inserted AS (
      INSERT INTO quotation_line_items (
        quotation_code, line_number, ${LINE_HEADER_DB_LIST}
      ) VALUES ($1, $2, ${ph})
      RETURNING quotation_code, line_number
    ),
    sales AS (
      INSERT INTO quotation_line_items_sales (quotation_code, line_number)
      SELECT quotation_code, line_number FROM inserted
    ),
    execution_row AS (
      INSERT INTO quotation_line_execution (quotation_code, line_number, unit_price)
      SELECT quotation_code, line_number, NULL::numeric FROM inserted
    ),
    qa AS (
      INSERT INTO quotation_line_items_qa (quotation_code, line_number)
      SELECT quotation_code, line_number FROM inserted
    ),
    rnd AS (
      INSERT INTO quotation_line_items_rnd (quotation_code, line_number)
      SELECT quotation_code, line_number FROM inserted
    ),
    plates AS (
      INSERT INTO quotation_line_items_rnd_print_plates (quotation_code, line_number, plate_no)
      SELECT i.quotation_code, i.line_number, gs.n
      FROM inserted i
      CROSS JOIN generate_series(1, 7) AS gs(n)
    ),
    director AS (
      INSERT INTO quotation_line_director (quotation_code, line_number)
      SELECT quotation_code, line_number FROM inserted
    )
    SELECT quotation_code, line_number FROM inserted`;
}

function lineHeaderInsertParams(quotationCode, line) {
  return [quotationCode, line.lineNumber, ...lineHeaderBindParams(line)];
}

/** UPDATE header columns. Params: code, lineNumber, ...header. */
function lineHeaderUpdateSql() {
  const sets = LINE_HEADER_COLUMNS.map(([, c], i) => `${c} = $${i + 3}`).join(", ");
  return `UPDATE quotation_line_items SET ${sets}
    WHERE quotation_code = $1 AND line_number = $2`;
}

const lineHeaderUpdateParams = lineHeaderInsertParams;

/** UPSERT sales row. Params: code, lineNumber, ...sales. */
function lineSalesUpsertSql() {
  const ph = placeholdersFromIndex(LINE_SALES_COLUMNS, 3, INK_ENUM);
  const sets = LINE_SALES_COLUMNS.map(([, c]) => `${c} = EXCLUDED.${c}`).join(", ");
  return `INSERT INTO quotation_line_items_sales (quotation_code, line_number, ${LINE_SALES_DB_LIST})
    VALUES ($1, $2, ${ph})
    ON CONFLICT (quotation_code, line_number) DO UPDATE SET ${sets}`;
}

function lineSalesUpsertParams(quotationCode, line) {
  return [quotationCode, line.lineNumber, ...lineSalesBindParams(line)];
}

const LINE_DELETE_TABLES = [
  "quotation_line_items_rnd_print_plates",
  "quotation_line_items_qa",
  "quotation_line_items_rnd",
  "quotation_line_items_sales",
  "quotation_line_director",
  "quotation_line_execution",
  "quotation_line_items",
];

/** Delete one line; children first, header last. Attachments are removed by the caller beforehand. */
function lineDeleteStatements(txn, quotationCode, lineNumber) {
  return LINE_DELETE_TABLES.map((table) =>
    txn.query(`DELETE FROM ${table} WHERE quotation_code = $1 AND line_number = $2`, [
      quotationCode,
      lineNumber,
    ])
  );
}

function flatSelectList(alias = "fl") {
  return [
    `${alias}.item_code`,
    `${alias}.fg_code`,
    `${alias}.sap_code`,
    `${alias}.quantity`,
    `${alias}.length_mm`,
    `${alias}.width_mm`,
    `${alias}.height_mm`,
    `${alias}.inner_length_mm`,
    `${alias}.inner_width_mm`,
    `${alias}.inner_height_mm`,
    `${alias}.outer_length_mm`,
    `${alias}.outer_width_mm`,
    `${alias}.outer_height_mm`,
    `${alias}.layer_count`,
    `${alias}.box_category`,
    `${alias}.box_style`,
    `${alias}.delivery_location`,
    `${alias}.sales_line_note`,
  ].join(", ");
}

function flatTechnicalSelectList(alias = "fl") {
  return LEGACY_TECHNICAL_SPEC_COLUMNS.map(([, col]) => `${alias}.${col}`).join(", ");
}

function flatManufacturalSelectList(alias = "fl") {
  return LEGACY_MANUFACTURAL_SPEC_COLUMNS.map(([, col]) => `${alias}.${col}`).join(", ");
}

function flatPackageSelectList(alias = "fl") {
  return LEGACY_PACKAGE_SPEC_COLUMNS.map(([, col]) => `${alias}.${col}`).join(", ");
}

/** Flat line row SELECT list (replaces dropped `quotation_line_items_flat_v`). */
const LINE_ITEMS_FLAT_SELECT = `
  SELECT
    li.quotation_code,
    li.line_number,
    NULL::text AS item_code,
    li.code AS fg_code,
    NULL::text AS sap_code,
    li.item_name,
    li.flute_type,
    li.quantity_unit,
    li.production_volume,
    li.production_volume_unit,
    NULL::numeric AS length_mm,
    NULL::numeric AS width_mm,
    NULL::numeric AS height_mm,
    li.inner_length_mm,
    li.inner_width_mm,
    li.inner_height_mm,
    li.outer_length_mm,
    li.outer_width_mm,
    li.outer_height_mm,
    li.layer_count,
    li.quantity,
    s.product_weight_g,
    s.print_color_count,
    s.delivery_location,
    s.sales_line_note,
    s.box_category,
    s.box_style,
    s.moisture_resistance,
    s.moisture_resistance_tc,
    s.lamination_kind,
    s.lamination_spec,
    s.outer_coating,
    s.outer_coating_spec,
    s.burst_with_driver_note,
    NULL::text AS burst_without_driver_note,
    s.compression_strength_note,
    concat_ws(E'\\n', s.paper_structure_1, s.paper_structure_2, s.paper_structure_3,
      s.paper_structure_4, s.paper_structure_5, s.paper_structure_6, s.paper_structure_7)
      AS paper_structure_note,
    s.paper_structure_1, s.paper_structure_2, s.paper_structure_3, s.paper_structure_4,
    s.paper_structure_5, s.paper_structure_6, s.paper_structure_7,
    s.units_per_bundle,
    s.bundles_per_pallet,
    s.pallet_stack_strapped,
    s.pallet_stack_unstrapped,
    s.pallet_column_strap,
    s.shrink_wrap,
    s.no_shrink_wrap,
    s.ink_coverage_band,
    ex.unit_price,
    ex.line_remark,
    li.created_at,
    li.updated_at
  FROM quotation_line_items li
  LEFT JOIN quotation_line_items_sales s
    ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
  LEFT JOIN quotation_line_execution ex
    ON ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number`;

/**
 * Clone: copy all line tables from source quotation_code into dest row from CTE `link`.
 * @param {number} sourceQuotationCodeParamIndex bind index of source `quotation_code`
 */
function copyLineItemsCteSql({ sourceQuotationCodeParamIndex, destCte, destCodeCol }) {
  const src = `$${sourceQuotationCodeParamIndex}`;
  const destCode = `${destCte}.${destCodeCol}`;
  return `
    ins_line_headers AS (
      INSERT INTO quotation_line_items (
        quotation_code, line_number, item_name, flute_type,
        quantity_unit, production_volume, production_volume_unit
      )
      SELECT ${destCode}, li.line_number, li.item_name, li.flute_type,
        li.quantity_unit, li.production_volume, li.production_volume_unit
      FROM ${destCte}
      JOIN quotation_line_items li ON li.quotation_code = ${src}
      RETURNING quotation_code, line_number
    ),
    ins_line_product AS (
      INSERT INTO quotation_line_sales_product_spec (
        quotation_code, line_number, ${LEGACY_PRODUCT_SPEC_DB_LIST}
      )
      SELECT ${destCode}, ps.line_number, ${flatSelectList("ps")}
      FROM ${destCte}
      JOIN quotation_line_sales_product_spec ps ON ps.quotation_code = ${src}
    ),
    ins_line_technical AS (
      INSERT INTO quotation_line_sales_technical_spec (
        quotation_code, line_number, ${LEGACY_TECHNICAL_SPEC_DB_LIST}
      )
      SELECT ${destCode}, ts.line_number, ${flatTechnicalSelectList("ts")}
      FROM ${destCte}
      JOIN quotation_line_sales_technical_spec ts ON ts.quotation_code = ${src}
    ),
    ins_line_manufactural AS (
      INSERT INTO quotation_line_sales_manufactural_spec (
        quotation_code, line_number, ${LEGACY_MANUFACTURAL_SPEC_DB_LIST}
      )
      SELECT ${destCode}, ms.line_number, ${flatManufacturalSelectList("ms")}
      FROM ${destCte}
      JOIN quotation_line_sales_manufactural_spec ms ON ms.quotation_code = ${src}
    ),
    ins_line_package AS (
      INSERT INTO quotation_line_sales_package_spec (
        quotation_code, line_number, ${LEGACY_PACKAGE_SPEC_DB_LIST}
      )
      SELECT ${destCode}, pk.line_number, ${flatPackageSelectList("pk")}
      FROM ${destCte}
      JOIN quotation_line_sales_package_spec pk ON pk.quotation_code = ${src}
    ),
    ins_line_execution AS (
      INSERT INTO quotation_line_execution (quotation_code, line_number, unit_price, line_remark)
      SELECT ${destCode}, ex.line_number, NULL::numeric, ex.line_remark
      FROM ${destCte}
      JOIN quotation_line_execution ex ON ex.quotation_code = ${src}
    ),
    ins_line_qa AS (
      INSERT INTO quotation_line_items_qa (
        quotation_code, line_number, ${QA_DB_COPY_LIST}
      )
      SELECT ${destCode}, qa.line_number, ${qaFlatSelectList("qa")}
      FROM ${destCte}
      JOIN quotation_line_items_qa qa ON qa.quotation_code = ${src}
    ),
    ins_line_rnd AS (
      INSERT INTO quotation_line_items_rnd (
        quotation_code, line_number, ${RND_DB_LIST}
      )
      SELECT ${destCode}, rnd.line_number, ${rndFlatSelectList("rnd")}
      FROM ${destCte}
      JOIN quotation_line_items_rnd rnd ON rnd.quotation_code = ${src}
    ),
    ins_line_plates AS (
      INSERT INTO quotation_line_items_rnd_print_plates (
        quotation_code, line_number, plate_no,
        color_system, formula_composition, quota, trame, anilox
      )
      SELECT ${destCode}, p.line_number, p.plate_no,
        p.color_system, p.formula_composition, p.quota, p.trame, p.anilox
      FROM ${destCte}
      JOIN quotation_line_items_rnd_print_plates p ON p.quotation_code = ${src}
    ),
    ins_line_director AS (
      INSERT INTO quotation_line_director (
        quotation_code, line_number, director_decision, approval_note, rejection_reason, decision_at
      )
      SELECT ${destCode}, d.line_number, d.director_decision, d.approval_note, d.rejection_reason, d.decision_at
      FROM ${destCte}
      JOIN quotation_line_director d ON d.quotation_code = ${src}
    ),
    ins_line_copy_done AS (SELECT 1 AS n)
    SELECT n FROM ins_line_copy_done`;
}

/** `ins_lines` CTE body for clone (`sourceQuotationCodeParamIndex` = source code bind). */
function copyLineItemsInsertSql(sourceQuotationCodeParamIndex) {
  return copyLineItemsCteSql({
    sourceQuotationCodeParamIndex,
    destCte: "link",
    destCodeCol: "new_code",
  });
}

/** Re-submit keeps lines on the same quotation (new cycle only copies cycle payloads). */
function resubmitCopyLineItemsSql() {
  return `ins_line_reset AS (
    UPDATE quotation_line_execution ex
    SET unit_price = NULL, updated_at = now()
  FROM upd
  WHERE ex.quotation_code = upd.quotation_code
  RETURNING 1 AS n
  )`;
}

function num(row, col) {
  return row[col] != null ? Number(row[col]) : null;
}

/** Flat row map — VIEW-shaped row for validate / internal. */
function mapLineItemFlatFromDb(row) {
  if (!row) return null;
  const innerL = num(row, "inner_length_mm");
  const innerW = num(row, "inner_width_mm");
  const innerH = num(row, "inner_height_mm");
  const legacyL = num(row, "length_mm");
  const legacyW = num(row, "width_mm");
  const legacyH = num(row, "height_mm");
  const lineKey =
    row.quotation_code != null
      ? `${row.quotation_code}:${row.line_number}`
      : row.id != null
        ? String(row.id)
        : null;
  return {
    id: lineKey,
    lineNumber: row.line_number,
    itemCode: row.item_code ?? null,
    fgCode: row.fg_code ?? null,
    sapCode: row.sap_code ?? null,
    itemName: row.item_name,
    fluteType: row.flute_type,
    quantityUnit: row.quantity_unit ?? null,
    productionVolume: num(row, "production_volume"),
    productionVolumeUnit: row.production_volume_unit ?? null,
    lengthMm: innerL ?? legacyL,
    widthMm: innerW ?? legacyW,
    heightMm: innerH ?? legacyH,
    innerLengthMm: innerL,
    innerWidthMm: innerW,
    innerHeightMm: innerH,
    outerLengthMm: num(row, "outer_length_mm"),
    outerWidthMm: num(row, "outer_width_mm"),
    outerHeightMm: num(row, "outer_height_mm"),
    layerCount: row.layer_count ?? null,
    productWeightG: row.product_weight_g ?? null,
    printColorCount: row.print_color_count ?? null,
    quantity: row.quantity,
    deliveryLocation: row.delivery_location ?? null,
    salesLineNote: row.sales_line_note ?? null,
    burstWithDriverNote: row.burst_with_driver_note ?? null,
    burstWithoutDriverNote: row.burst_without_driver_note ?? null,
    compressionStrengthNote: row.compression_strength_note ?? null,
    paperStructureNote: row.paper_structure_note ?? null,
    unitsPerBundle: row.units_per_bundle ?? null,
    bundlesPerPallet: row.bundles_per_pallet ?? null,
    palletStackStrapped: row.pallet_stack_strapped ?? null,
    palletStackUnstrapped: row.pallet_stack_unstrapped ?? null,
    shrinkWrap: row.shrink_wrap ?? null,
    noShrinkWrap: row.no_shrink_wrap ?? null,
    inkCoverageBand: row.ink_coverage_band ?? null,
    boxCategory: row.box_category ?? null,
    boxStyle: row.box_style ?? null,
    moistureResistance: row.moisture_resistance ?? null,
    moistureResistanceTc: row.moisture_resistance_tc ?? null,
    laminationKind: row.lamination_kind ?? null,
    laminationSpec: row.lamination_spec ?? null,
    outerCoating: row.outer_coating ?? null,
    outerCoatingSpec: row.outer_coating_spec ?? null,
    palletColumnStrap: row.pallet_column_strap ?? null,
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7].map((i) => [`paperStructure${i}`, row[`paper_structure_${i}`] ?? null])
    ),
    unitPrice: row.unit_price != null ? Number(row.unit_price) : null,
    lineRemark: row.line_remark ?? null,
  };
}

/** GET `QuotationDetailResponse.lineItems[]` — nested BM02 UI shape. */
function mapLineItemAggregateFromDb(row) {
  const flat = mapLineItemFlatFromDb(row);
  if (!flat) return null;
  const {
    id,
    lineNumber,
    itemCode,
    fgCode,
    sapCode,
    itemName,
    quantity,
    innerLengthMm,
    innerWidthMm,
    innerHeightMm,
    outerLengthMm,
    outerWidthMm,
    outerHeightMm,
    lengthMm,
    widthMm,
    heightMm,
    layerCount,
    fluteType,
    boxCategory,
    boxStyle,
    deliveryLocation,
    salesLineNote,
    paperStructureNote,
    burstWithDriverNote,
    burstWithoutDriverNote,
    compressionStrengthNote,
    productWeightG,
    printColorCount,
    inkCoverageBand,
    moistureResistance,
    moistureResistanceTc,
    laminationKind,
    laminationSpec,
    outerCoating,
    unitsPerBundle,
    bundlesPerPallet,
    palletStackStrapped,
    palletStackUnstrapped,
    shrinkWrap,
    noShrinkWrap,
    unitPrice,
    lineRemark,
  } = flat;

  return {
    id,
    lineNumber,
    salesData: {
      productSpec: {
        itemCode,
        fgCode,
        sapCode,
        itemName,
        quantity,
        innerLengthMm,
        innerWidthMm,
        innerHeightMm,
        outerLengthMm,
        outerWidthMm,
        outerHeightMm,
        lengthMm,
        widthMm,
        heightMm,
        layerCount,
        fluteType,
        boxCategory,
        boxStyle,
        deliveryLocation,
        salesLineNote,
      },
      technicalSpec: {
        paperStructureNote,
        burstWithDriverNote,
        burstWithoutDriverNote,
        compressionStrengthNote,
        productWeightG,
      },
      manufacturalSpec: {
        printColorCount,
        inkCoverageBand,
        moistureResistance,
        moistureResistanceTc,
        laminationKind,
        laminationSpec,
        outerCoating,
      },
      packageSpec: {
        unitsPerBundle,
        bundlesPerPallet,
        palletStackStrapped,
        palletStackUnstrapped,
        shrinkWrap,
        noShrinkWrap,
      },
    },
    qaData: null,
    rndData: null,
    executionData: { unitPrice, lineRemark },
    approvalData: null,
  };
}

function mapLineItemFromDb(row) {
  return mapLineItemFlatFromDb(row);
}

module.exports = {
  INK_COVERAGE_BANDS,
  LINE_HEADER_COLUMNS,
  LINE_SALES_COLUMNS,
  LINE_ITEMS_FLAT_SELECT,
  lineHeaderInsertSql,
  lineHeaderInsertParams,
  lineHeaderUpdateSql,
  lineHeaderUpdateParams,
  lineSalesUpsertSql,
  lineSalesUpsertParams,
  lineDeleteStatements,
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  mapLineItemFlatFromDb,
  mapLineItemAggregateFromDb,
  mapLineItemFromDb,
};
