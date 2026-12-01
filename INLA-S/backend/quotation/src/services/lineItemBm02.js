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

/** API camelCase → DB snake_case per table (insert param order). */
const PRODUCT_SPEC_COLUMNS = [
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

const TECHNICAL_SPEC_COLUMNS = [
  ["paperStructureNote", "paper_structure_note"],
  ["burstWithDriverNote", "burst_with_driver_note"],
  ["burstWithoutDriverNote", "burst_without_driver_note"],
  ["compressionStrengthNote", "compression_strength_note"],
  ["productWeightG", "product_weight_g"],
];

const MANUFACTURAL_SPEC_COLUMNS = [
  ["printColorCount", "print_color_count"],
  ["inkCoverageBand", "ink_coverage_band"],
  ["moistureResistance", "moisture_resistance"],
  ["moistureResistanceTc", "moisture_resistance_tc"],
  ["laminationKind", "lamination_kind"],
  ["laminationSpec", "lamination_spec"],
  ["outerCoating", "outer_coating"],
];

const PACKAGE_SPEC_COLUMNS = [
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

const PRODUCT_SPEC_DB_LIST = PRODUCT_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const TECHNICAL_SPEC_DB_LIST = TECHNICAL_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const MANUFACTURAL_SPEC_DB_LIST = MANUFACTURAL_SPEC_COLUMNS.map(([, col]) => col).join(", ");
const PACKAGE_SPEC_DB_LIST = PACKAGE_SPEC_COLUMNS.map(([, col]) => col).join(", ");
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

function manufacturalBindParams(line) {
  const values = paramsFromColumns(line, MANUFACTURAL_SPEC_COLUMNS);
  const moistureIdx = MANUFACTURAL_SPEC_COLUMNS.findIndex(([k]) => k === "moistureResistance");
  const laminationIdx = MANUFACTURAL_SPEC_COLUMNS.findIndex(([k]) => k === "laminationKind");
  if (values[moistureIdx] == null) values[moistureIdx] = MOISTURE_RESISTANCE_NONE;
  if (values[laminationIdx] == null) values[laminationIdx] = LAMINATION_KIND_NONE;
  return values;
}

function lineInsertBindParams(line) {
  return [
    line.lineNumber,
    line.itemName,
    line.fluteType,
    line.quantityUnit ?? DEFAULT_QUANTITY_UNIT,
    line.productionVolume ?? null,
    line.productionVolumeUnit ?? null,
    ...paramsFromColumns(line, PRODUCT_SPEC_COLUMNS),
    ...paramsFromColumns(line, TECHNICAL_SPEC_COLUMNS),
    ...manufacturalBindParams(line),
    ...paramsFromColumns(line, PACKAGE_SPEC_COLUMNS),
    line.unitPrice !== undefined ? line.unitPrice : null,
    line.lineRemark !== undefined ? line.lineRemark : null,
  ];
}

const INK_ENUM = { ink_coverage_band: "ink_coverage_band_enum" };

function lineInsertWithChildCteSql() {
  const pProduct = placeholdersFromIndex(PRODUCT_SPEC_COLUMNS, 8);
  const pTechnical = placeholdersFromIndex(TECHNICAL_SPEC_COLUMNS, 8 + PRODUCT_SPEC_COLUMNS.length);
  const mStart = 8 + PRODUCT_SPEC_COLUMNS.length + TECHNICAL_SPEC_COLUMNS.length;
  const pManufactural = placeholdersFromIndex(MANUFACTURAL_SPEC_COLUMNS, mStart, INK_ENUM);
  const pStart = mStart + MANUFACTURAL_SPEC_COLUMNS.length;
  const pPackage = placeholdersFromIndex(PACKAGE_SPEC_COLUMNS, pStart);
  const eStart = pStart + PACKAGE_SPEC_COLUMNS.length;
  const pExecution = placeholdersFromIndex(EXECUTION_COLUMNS, eStart);

  return `
    WITH inserted AS (
      INSERT INTO quotation_line_items (
        quotation_code, line_number, item_name, flute_type,
        quantity_unit, production_volume, production_volume_unit
      ) VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING quotation_code, line_number
    ),
    product_spec AS (
      INSERT INTO quotation_line_sales_product_spec (
        quotation_code, line_number, ${PRODUCT_SPEC_DB_LIST}
      )
      SELECT quotation_code, line_number, ${pProduct}
      FROM inserted
    ),
    technical_spec AS (
      INSERT INTO quotation_line_sales_technical_spec (
        quotation_code, line_number, ${TECHNICAL_SPEC_DB_LIST}
      )
      SELECT quotation_code, line_number, ${pTechnical}
      FROM inserted
    ),
    manufactural_spec AS (
      INSERT INTO quotation_line_sales_manufactural_spec (
        quotation_code, line_number, ${MANUFACTURAL_SPEC_DB_LIST}
      )
      SELECT quotation_code, line_number, ${pManufactural}
      FROM inserted
    ),
    package_spec AS (
      INSERT INTO quotation_line_sales_package_spec (
        quotation_code, line_number, ${PACKAGE_SPEC_DB_LIST}
      )
      SELECT quotation_code, line_number, ${pPackage}
      FROM inserted
    ),
    execution_row AS (
      INSERT INTO quotation_line_execution (
        quotation_code, line_number, ${EXECUTION_DB_LIST}
      )
      SELECT quotation_code, line_number, ${pExecution}
      FROM inserted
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
  return TECHNICAL_SPEC_COLUMNS.map(([, col]) => `${alias}.${col}`).join(", ");
}

function flatManufacturalSelectList(alias = "fl") {
  return MANUFACTURAL_SPEC_COLUMNS.map(([, col]) => `${alias}.${col}`).join(", ");
}

function flatPackageSelectList(alias = "fl") {
  return PACKAGE_SPEC_COLUMNS.map(([, col]) => `${alias}.${col}`).join(", ");
}

/** Flat line row SELECT list (replaces dropped `quotation_line_items_flat_v`). */
const LINE_ITEMS_FLAT_SELECT = `
  SELECT
    li.quotation_code,
    li.line_number,
    ps.item_code,
    ps.fg_code,
    ps.sap_code,
    li.item_name,
    li.flute_type,
    li.quantity_unit,
    li.production_volume,
    li.production_volume_unit,
    ps.length_mm,
    ps.width_mm,
    ps.height_mm,
    ps.inner_length_mm,
    ps.inner_width_mm,
    ps.inner_height_mm,
    ps.outer_length_mm,
    ps.outer_width_mm,
    ps.outer_height_mm,
    ps.layer_count,
    ts.product_weight_g,
    ms.print_color_count,
    ps.quantity,
    ps.delivery_location,
    ps.sales_line_note,
    ps.box_category,
    ps.box_style,
    ms.moisture_resistance,
    ms.moisture_resistance_tc,
    ms.lamination_kind,
    ms.lamination_spec,
    ms.outer_coating,
    ts.burst_with_driver_note,
    ts.burst_without_driver_note,
    ts.compression_strength_note,
    ts.paper_structure_note,
    pk.units_per_bundle,
    pk.bundles_per_pallet,
    pk.pallet_stack_strapped,
    pk.pallet_stack_unstrapped,
    pk.shrink_wrap,
    pk.no_shrink_wrap,
    ms.ink_coverage_band,
    ex.unit_price,
    ex.line_remark,
    li.created_at,
    li.updated_at
  FROM quotation_line_items li
  LEFT JOIN quotation_line_sales_product_spec ps
    ON ps.quotation_code = li.quotation_code AND ps.line_number = li.line_number
  LEFT JOIN quotation_line_sales_technical_spec ts
    ON ts.quotation_code = li.quotation_code AND ts.line_number = li.line_number
  LEFT JOIN quotation_line_sales_manufactural_spec ms
    ON ms.quotation_code = li.quotation_code AND ms.line_number = li.line_number
  LEFT JOIN quotation_line_sales_package_spec pk
    ON pk.quotation_code = li.quotation_code AND pk.line_number = li.line_number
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
        quotation_code, line_number, ${PRODUCT_SPEC_DB_LIST}
      )
      SELECT ${destCode}, ps.line_number, ${flatSelectList("ps")}
      FROM ${destCte}
      JOIN quotation_line_sales_product_spec ps ON ps.quotation_code = ${src}
    ),
    ins_line_technical AS (
      INSERT INTO quotation_line_sales_technical_spec (
        quotation_code, line_number, ${TECHNICAL_SPEC_DB_LIST}
      )
      SELECT ${destCode}, ts.line_number, ${flatTechnicalSelectList("ts")}
      FROM ${destCte}
      JOIN quotation_line_sales_technical_spec ts ON ts.quotation_code = ${src}
    ),
    ins_line_manufactural AS (
      INSERT INTO quotation_line_sales_manufactural_spec (
        quotation_code, line_number, ${MANUFACTURAL_SPEC_DB_LIST}
      )
      SELECT ${destCode}, ms.line_number, ${flatManufacturalSelectList("ms")}
      FROM ${destCte}
      JOIN quotation_line_sales_manufactural_spec ms ON ms.quotation_code = ${src}
    ),
    ins_line_package AS (
      INSERT INTO quotation_line_sales_package_spec (
        quotation_code, line_number, ${PACKAGE_SPEC_DB_LIST}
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
  PRODUCT_SPEC_COLUMNS,
  LINE_ITEMS_FLAT_SELECT,
  lineInsertWithChildCteSql,
  lineInsertBindParams,
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  mapLineItemFlatFromDb,
  mapLineItemAggregateFromDb,
  mapLineItemFromDb,
};
