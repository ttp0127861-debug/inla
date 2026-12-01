function salesInsertQuery(txn, cycleId, quotationId, sales) {
  const { sets, params } = salesUpdateSets(sales);
  if (!sets.length) {
    return txn.query(
      `INSERT INTO quotation_sales_data (workflow_cycle_id, quotation_code) VALUES ($1, $2)`,
      [cycleId, quotationId]
    );
  }
  const columns = sets.map((s) => s.split(" = ")[0]).join(", ");
  const placeholders = sets
    .map((setLine, i) => {
      const cast = setLine.includes("::") ? setLine.slice(setLine.indexOf("::")) : "";
      return `$${i + 3}${cast}`;
    })
    .join(", ");
  return txn.query(
    `INSERT INTO quotation_sales_data (workflow_cycle_id, quotation_code, ${columns})
     VALUES ($1, $2, ${placeholders})`,
    [cycleId, quotationId, ...params]
  );
}

function salesUpdateSets(sales) {
  const sets = [];
  const params = [];
  const map = [
    ["salesNote", "sales_note"],
    ["boxType", "box_type"],
    ["lengthMm", "length_mm"],
    ["widthMm", "width_mm"],
    ["heightMm", "height_mm"],
    ["dimensionType", "dimension_type", "dimension_type_enum"],
    ["material", "material"],
    ["layerCount", "layer_count"],
    ["fluteType", "flute_type"],
    ["productLoadKg", "product_load_kg"],
    ["printingDescription", "printing_description"],
    ["printColorCount", "print_color_count"],
    ["printSideCount", "print_side_count"],
    ["quantityPieces", "quantity_pieces"],
    ["deliveryLocation", "delivery_location"],
    ["desiredDeliveryTime", "desired_delivery_time"],
    ["additionalRequirements", "additional_requirements"],
  ];
  for (const [key, column, enumType] of map) {
    if (sales[key] !== undefined) {
      params.push(sales[key]);
      const cast = enumType ? `::${enumType}` : "";
      sets.push(`${column} = $${params.length}${cast}`);
    }
  }
  return { sets, params };
}

/** Columns copied on clone/resubmit (`quotation_sales_data` INSERT…SELECT). */
const SALES_DATA_COPY_COLUMNS = [
  "sales_note",
  "box_type",
  "length_mm",
  "width_mm",
  "height_mm",
  "dimension_type",
  "material",
  "layer_count",
  "flute_type",
  "product_load_kg",
  "printing_description",
  "print_color_count",
  "print_side_count",
  "quantity_pieces",
  "delivery_location",
  "desired_delivery_time",
  "additional_requirements",
];

const SALES_DATA_COPY_COLUMN_LIST = SALES_DATA_COPY_COLUMNS.join(", ");

function salesDataCopySelectList(alias = "s") {
  return SALES_DATA_COPY_COLUMNS.map((col) => `${alias}.${col}`).join(", ");
}

module.exports = {
  salesUpdateSets,
  salesInsertQuery,
  SALES_DATA_COPY_COLUMN_LIST,
  salesDataCopySelectList,
};
