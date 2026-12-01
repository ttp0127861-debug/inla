/** Vietnamese literals — must match DB CHECK (`023_bm02_line_production_and_product_desc.sql`) + FE options. */

const MOISTURE_RESISTANCE_VALUES = [
  "Không chống thấm",
  "Chống thấm mặt ngoài",
  "Chống thấm mặt trong",
  "Chống thấm 2 mặt",
];

const LAMINATION_KIND_VALUES = [
  "Không cán màng",
  "Cán màng mặt ngoài",
  "Cán màng mặt trong",
  "Cán màng 2 mặt",
];

const MOISTURE_RESISTANCE_NONE = MOISTURE_RESISTANCE_VALUES[0];
const LAMINATION_KIND_NONE = LAMINATION_KIND_VALUES[0];

const INK_COVERAGE_BANDS = ["le_30", "le_50", "le_70", "le_100"];

const QUANTITY_UNIT_VALUES = ["/đơn hàng", "/tuần", "/tháng", "/quý"];
const PRODUCTION_VOLUME_UNIT_VALUES = ["/đơn hàng", "/tháng", "/quý", "/năm"];
const DEFAULT_QUANTITY_UNIT = "/đơn hàng";

function cleanQuantityUnit(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  return QUANTITY_UNIT_VALUES.includes(text) ? text : null;
}

function cleanProductionVolumeUnit(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  return PRODUCTION_VOLUME_UNIT_VALUES.includes(text) ? text : null;
}

function cleanMoistureResistance(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  return MOISTURE_RESISTANCE_VALUES.includes(text) ? text : null;
}

function cleanLaminationKind(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  return LAMINATION_KIND_VALUES.includes(text) ? text : null;
}

module.exports = {
  INK_COVERAGE_BANDS,
  QUANTITY_UNIT_VALUES,
  PRODUCTION_VOLUME_UNIT_VALUES,
  DEFAULT_QUANTITY_UNIT,
  MOISTURE_RESISTANCE_VALUES,
  LAMINATION_KIND_VALUES,
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
  cleanMoistureResistance,
  cleanLaminationKind,
  cleanQuantityUnit,
  cleanProductionVolumeUnit,
};
