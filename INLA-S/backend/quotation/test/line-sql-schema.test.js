const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  LINE_HEADER_COLUMNS,
  LINE_SALES_COLUMNS,
  LINE_ITEMS_FLAT_SELECT,
  lineHeaderInsertSql,
  lineHeaderInsertParams,
  lineHeaderUpdateSql,
  lineSalesUpsertSql,
  lineSalesUpsertParams,
  lineDeleteStatements,
  copyLineItemsInsertSql,
  resubmitCopyLineItemsSql,
  mapLineItemFlatFromDb,
} = require("../src/services/lineItemBm02");

const DROPPED = /quotation_line_sales_(product|technical|manufactural|package)_spec/;
const schema = fs.readFileSync(path.join(__dirname, "../../db/SCHEMA.md"), "utf8");

function deleteSqls() {
  const calls = [];
  lineDeleteStatements({ query: (text, values) => calls.push({ text, values }) }, "QUO-1", 2);
  return calls;
}

function allSql() {
  return [
    lineHeaderInsertSql(),
    lineHeaderUpdateSql(),
    lineSalesUpsertSql(),
    LINE_ITEMS_FLAT_SELECT,
    copyLineItemsInsertSql(1),
    resubmitCopyLineItemsSql(),
    ...deleteSqls().map((c) => c.text),
  ];
}

function maxPlaceholder(sql) {
  return Math.max(...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
}

test("no dropped 041 tables; every table exists in SCHEMA.md", () => {
  for (const sql of allSql()) {
    assert.doesNotMatch(sql, DROPPED);
    const tables = [...sql.matchAll(/(?:INTO|FROM|JOIN|UPDATE)\s+(quotation_[a-z_0-9]+)/g)].map(
      (m) => m[1]
    );
    assert.ok(tables.length > 0);
    for (const t of tables) assert.ok(schema.includes(`\`${t}\``), `${t} not in SCHEMA.md`);
  }
});

test("header insert/update: 13 columns (FGCODE dropped in 062), placeholders match values", () => {
  assert.equal(LINE_HEADER_COLUMNS.length, 13);
  const params = lineHeaderInsertParams("QUO-1", { lineNumber: 1 });
  assert.equal(params.length, 15);
  assert.equal(maxPlaceholder(lineHeaderInsertSql()), params.length);
  assert.equal(maxPlaceholder(lineHeaderUpdateSql()), params.length);
  assert.match(lineHeaderInsertSql(), /quotation_line_items_sales/);
  assert.match(lineHeaderInsertSql(), /generate_series\(1, 7\)/);
});

test("sales upsert: 29 columns, placeholders match values, booleans default false", () => {
  assert.equal(LINE_SALES_COLUMNS.length, 29);
  const sql = lineSalesUpsertSql();
  for (const c of ["paper_structure_1", "paper_structure_7", "outer_coating_spec", "pallet_column_strap"]) {
    assert.ok(sql.includes(c));
  }
  const params = lineSalesUpsertParams("QUO-1", { lineNumber: 1, shrinkWrap: null });
  assert.equal(params.length, 31);
  assert.equal(maxPlaceholder(sql), params.length);
  assert.equal(params[LINE_SALES_COLUMNS.findIndex(([k]) => k === "shrinkWrap") + 2], false);
});

test("lineDeleteStatements deletes quotation_line_items last", () => {
  const calls = deleteSqls();
  assert.match(calls.at(-1).text, /DELETE FROM quotation_line_items WHERE/);
  assert.equal(calls.filter((c) => /FROM quotation_line_items WHERE/.test(c.text)).length, 1);
});

test("mapLineItemFlatFromDb: paper_structure_1..3 joined by newline", () => {
  const f = mapLineItemFlatFromDb({
    line_number: 1,
    paper_structure_note: "a\nb\nc",
    paper_structure_1: "a",
    paper_structure_2: "b",
    paper_structure_3: "c",
  });
  assert.equal(f.paperStructureNote, "a\nb\nc");
  assert.equal(f.paperStructure2, "b");
  assert.match(LINE_ITEMS_FLAT_SELECT, /concat_ws\(E'\\n'/);
});

/** Top-level CTE names of a CTE list (depth-0 `name AS (`). */
function topLevelCtes(sql) {
  const names = [];
  let depth = 0;
  for (let i = 0; i < sql.length; i++) {
    if (sql[i] === "(") depth++;
    else if (sql[i] === ")") depth--;
    else if (depth === 0) {
      const m = /^([a-z_]+) AS \(/.exec(sql.slice(i));
      if (m && (i === 0 || /[\s,]/.test(sql[i - 1]))) {
        names.push(m[1]);
        i += m[0].length - 2;
      }
    }
  }
  assert.equal(depth, 0);
  return names;
}

test("clone (Sales → nháp): CTE list copies header + quotation_line_items_sales, no nested CTE", () => {
  const sql = copyLineItemsInsertSql(1).trim();
  assert.match(sql, /^ins_line_headers AS \(/);
  assert.doesNotMatch(sql, /\bWITH\b|SELECT n FROM/);
  assert.deepEqual(topLevelCtes(sql), [
    "ins_line_headers",
    "ins_line_sales",
    "ins_line_execution",
    "ins_line_qa",
    "ins_line_rnd",
    "ins_line_plates",
    "ins_line_copy_done",
  ]);
  for (const [, c] of [...LINE_HEADER_COLUMNS, ...LINE_SALES_COLUMNS]) assert.ok(sql.includes(c), c);
  for (const [cte, n] of [
    ["ins_line_headers", LINE_HEADER_COLUMNS.length],
    ["ins_line_sales", LINE_SALES_COLUMNS.length],
  ]) {
    const body = new RegExp(`${cte} AS \\(([\\s\\S]*?)\\r?\\n    \\),`).exec(sql)[1];
    const [insertCols, rest] = body.split("SELECT");
    assert.equal(insertCols.split(",").length, n + 2, `${cte} insert`);
    assert.equal(rest.split(/\s+FROM\s/)[0].split(",").length, n + 2, `${cte} select`);
  }
});

test("clone: chỉ chép dữ liệu Sales; execution/QA/R&D/7 bản in là hàng rỗng, không đọc bảng nguồn của vai khác", () => {
  const sql = copyLineItemsInsertSql(1).trim();
  for (const t of [
    "quotation_line_execution",
    "quotation_line_items_qa",
    "quotation_line_items_rnd",
    "quotation_line_items_rnd_print_plates",
  ]) {
    assert.doesNotMatch(sql, new RegExp(`JOIN ${t}\\b`), `${t} không được đọc từ nguồn`);
  }
  assert.doesNotMatch(sql, /line_remark/, "line_remark EXECUTOR không được chép");
  assert.match(sql, /INSERT INTO quotation_line_execution \(quotation_code, line_number, unit_price\)\s+SELECT quotation_code, line_number, NULL::numeric FROM ins_line_headers/);
  assert.match(sql, /INSERT INTO quotation_line_items_qa \(quotation_code, line_number\)\s+SELECT quotation_code, line_number FROM ins_line_headers/);
  assert.match(sql, /INSERT INTO quotation_line_items_rnd \(quotation_code, line_number\)\s+SELECT quotation_code, line_number FROM ins_line_headers/);
  assert.match(sql, /plate_no\)\s+SELECT h\.quotation_code, h\.line_number, gs\.n\s+FROM ins_line_headers h\s+CROSS JOIN generate_series\(1, 7\) AS gs\(n\)/);
  // Chỉ một tham số bind (mã nguồn) cho phần dòng hàng.
  assert.equal(maxPlaceholder(sql), 1);
});

test("resubmit: one top-level CTE, no nested CTE", () => {
  assert.deepEqual(topLevelCtes(resubmitCopyLineItemsSql().trim()), ["ins_line_reset"]);
});

test("quotations.js places line CTEs directly in WITH, not inside ins_lines", () => {
  const src = fs.readFileSync(path.join(__dirname, "../src/services/quotations.js"), "utf8");
  assert.doesNotMatch(src, /ins_lines AS \(\s*\$\{/);
  assert.match(src, /\$\{copyLineItemsInsertSql\(1\)\.trim\(\)\},/);
  assert.match(src, /\$\{resubmitCopyLineItemsSql\(\)\.trim\(\)\},/);
});
