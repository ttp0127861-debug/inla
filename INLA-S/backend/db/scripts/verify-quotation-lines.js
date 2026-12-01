const { query } = require("../src/index.js");

async function main() {
  const noLines = await query(
    `SELECT q.quotation_code FROM quotations q
     WHERE NOT EXISTS (
       SELECT 1 FROM quotation_line_items li WHERE li.quotation_code = q.quotation_code
     )
     ORDER BY q.quotation_code`
  );
  const missingSales = await query(
    `SELECT li.quotation_code, li.line_number
     FROM quotation_line_items li
     LEFT JOIN quotation_line_items_sales s
       ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
     WHERE s.quotation_code IS NULL
     ORDER BY 1, 2`
  );
  const totals = await query(
    `SELECT
       (SELECT count(*)::int FROM quotations) AS quotations,
       (SELECT count(*)::int FROM quotation_line_items) AS lines,
       (SELECT count(*)::int FROM quotation_line_items_sales) AS sales_rows`
  );
  console.table(totals.rows);
  if (noLines.rows.length) {
    console.error("Quotations WITHOUT any line_items:", noLines.rows.map((r) => r.quotation_code));
    process.exit(2);
  }
  if (missingSales.rows.length) {
    console.error("Lines WITHOUT sales row:", missingSales.rows);
    process.exit(2);
  }
  console.log("OK: every quotation has line_items; every line has line_items_sales.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});