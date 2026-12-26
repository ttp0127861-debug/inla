const crypto = require("crypto");
const { LambdaClient, InvokeCommand } = require("@aws-sdk/client-lambda");
const { query } = require("inla-s-db");
const { fail, json } = require("../lib/http");

/**
 * In form báo giá ra PDF (Sales, QA, R&D). Quotation chỉ kiểm quyền, gom dữ liệu rồi:
 * 1) gọi ĐỒNG BỘ Lambda file-generator (template + dữ liệu). File-generator tự tính hash từ tên template, nội dung
 *    template/logo (đóng gói trong zip của nó) và dữ liệu, kiểm tra `quotations/{code}/print/{hash}.pdf` trên S3, chỉ sinh khi chưa có, rồi trả `objectKey`;
 * 2) gọi ĐỒNG BỘ Lambda s3 xin URL tải về (GET) cho `objectKey` đó;
 * 3) trả URL cho frontend. Khi URL được trả thì file đã có trên S3. Quotation không có S3 client.
 */

/** Trạng thái cho in theo từng form (user chốt 2026-12-09). `draft` và `cancelled` không bao giờ in. */
const AFTER_RND_SUBMIT = ["executor_consolidation", "approved", "rejected", "closed"];
const PRINT_FORMS = {
  sales: {
    templateName: "BM02-QT01-BH",
    filePrefix: "YCBG",
    statuses: new Set(["qa_rnd_review", ...AFTER_RND_SUBMIT]),
  },
  qa: { templateName: "FORM-QA", filePrefix: "TCKT", statuses: new Set(AFTER_RND_SUBMIT) },
  rnd: { templateName: "BM03-QT02-LTM", filePrefix: "PASX", statuses: new Set(AFTER_RND_SUBMIT) },
};

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

function parsePrintBody(body) {
  const form = body?.form;
  if (typeof form !== "string" || !Object.prototype.hasOwnProperty.call(PRINT_FORMS, form)) {
    throw validationError("form must be one of: sales, qa, rnd.");
  }
  return { form };
}

function canPrint(form, workflowStatus) {
  return PRINT_FORMS[form].statuses.has(workflowStatus);
}

function pad(n) {
  return String(n).padStart(2, "0");
}

/** Ngày in theo giờ Việt Nam (UTC+7, không có giờ mùa hè): dd/MM/yyyy HH:mm. */
function printedAtText(date) {
  const vn = new Date(date.getTime() + 7 * 3600 * 1000);
  return `${pad(vn.getUTCDate())}/${pad(vn.getUTCMonth() + 1)}/${vn.getUTCFullYear()} ${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

const PLACE_DATE_BLANK = "Tây Ninh, ngày ……tháng…..năm……";

/** «Tây Ninh, ngày dd tháng MM năm yyyy» theo giờ Việt Nam; chưa có ngày (R&D chưa hoàn thành) → dòng để trống như form giấy. */
function placeDateText(date) {
  if (!date) return PLACE_DATE_BLANK;
  const vn = new Date(new Date(date).getTime() + 7 * 3600 * 1000);
  if (Number.isNaN(vn.getTime())) return PLACE_DATE_BLANK;
  return `Tây Ninh, ngày ${pad(vn.getUTCDate())} tháng ${pad(vn.getUTCMonth() + 1)} năm ${vn.getUTCFullYear()}`;
}

/** Ngày R&D bấm hoàn thành task chung qa_rnd_review (lần hoàn thành mới nhất); chưa hoàn thành → null. */
async function loadRndCompletedAt(quotationCode) {
  const r = await query(
    `SELECT completed_at FROM quotation_tasks
     WHERE quotation_code = $1 AND task_type = 'qa_rnd_review' AND completed_at IS NOT NULL
     ORDER BY completed_at DESC LIMIT 1`,
    [quotationCode]
  );
  return r.rows[0]?.completed_at ?? null;
}

const text = (v) => (v === null || v === undefined ? "" : String(v).trim());

/** Số mm bỏ phần thập phân thừa: "510.00" → "510". */
function mm(v) {
  if (v === null || v === undefined || v === "") return "";
  const n = Number(v);
  return Number.isFinite(n) ? String(n) : text(v);
}

/** Kích thước form R&D: nối các cạnh có giá trị; ít hơn 2 cạnh → "". */
function dimsText(a, b, c) {
  const parts = [mm(a), mm(b), mm(c)].filter(Boolean);
  return parts.length >= 2 ? parts.join("x") : "";
}

/** "KT150-3M125-KT150": loại giấy + định lượng của từng lớp, chỉ lớp có dữ liệu. */
function paperStructureText(types = [], weights = [], layers = 7) {
  const out = [];
  for (let i = 0; i < Math.min(Number(layers) || 7, 7); i += 1) {
    const cell = text(types[i]) + text(weights[i]);
    if (cell) out.push(cell);
  }
  return out.join("-");
}

function productText(row) {
  const dims = dimsText(row.outer_length_mm, row.outer_width_mm, row.outer_height_mm);
  const qty = row.quantity === null || row.quantity === undefined ? "" : String(row.quantity);
  const unit = text(row.quantity_unit).replace(/^\//, "");
  let volume = "";
  if (qty) volume = unit && unit !== "đơn hàng" ? `(sản lượng ${unit} ${qty} thùng)` : `(sản lượng đơn hàng ${qty} thùng)`;
  return [text(row.item_name), dims ? `(${dims})` : "", volume].filter(Boolean).join(" ");
}

/** "421×314×281": các cạnh có dữ liệu, nối bằng × (giống màn Sales). */
function dimsView(a, b, c) {
  return [mm(a), mm(b), mm(c)].filter(Boolean).join("×");
}

/** 5900 → "5.900". */
function groupThousands(v) {
  const n = Number(v);
  if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return text(v);
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

const MARK = "X";

/** Kết cấu giấy trên form BM02: mỗi dòng tối đa 3 lớp nối «-», dòng chưa hết kết cấu kết thúc bằng «-» rồi xuống dòng. */
function paperStructureLines(layers) {
  const lines = [];
  for (let i = 0; i < layers.length; i += 3) lines.push(layers.slice(i, i + 3).join("-"));
  return lines.join("-\n");
}

/**
 * Cột Quy cách vận chuyển (một cột, 2 dòng): dòng trên «36 (bó/pallet)» (chỉ khi chất pallet và có số bó/pallet);
 * dòng dưới «Chất pallet, có cột đai» / «Chất pallet, không cột đai» / «Chất xá». Chưa có bản ghi Sales → "".
 */
function transportText(hasSales, pallet, strap, bundlesPerPallet) {
  if (!hasSales) return "";
  const perPallet = pallet ? text(bundlesPerPallet) : "";
  const kind = pallet ? `Chất pallet, ${strap ? "có" : "không"} cột đai` : "Chất xá";
  return [perPallet ? `${perPallet} (bó/pallet)` : "", kind].filter(Boolean).join("\n");
}

/** ink_coverage_band → chữ in ở cột Diện tích phủ mực in/thùng (một cột, không dùng dấu X). */
const INK_COVERAGE_TEXT = { le_30: "≤30%", le_50: "≤50%", le_70: "≤70%", le_100: "≤100%" };

/** Giá trị + đơn vị xuống dòng trong cùng ô: "9.5\n(kgf/cm²)"; giá trị rỗng thì ô để trống (không in đơn vị lẻ). */
function withUnit(value, unit) {
  return value ? `${value}\n(${unit})` : "";
}

/**
 * Một SKU của form Sales (BM02): chuỗi hiển thị đã ghép sẵn, null → "". Ô đánh dấu = "X".
 * Chất pallet / Chất xá theo `pallet_stack_strapped`; cột đai theo `pallet_column_strap` (chỉ khi chất pallet);
 * Cuốn màng co theo `shrink_wrap`: «Có» đậm / «Không» thường (rich text). Dòng chưa có bản ghi Sales thì mọi ô đánh dấu/Có-Không để trống.
 */
function buildSalesLine(row) {
  const layers = Number(row.layer_count) || 7;
  const kcg = paperStructureLines([1, 2, 3, 4, 5, 6, 7].slice(0, layers).map((n) => text(row[`paper_structure_${n}`])).filter(Boolean));
  const hasSales = row.pallet_stack_strapped !== null && row.pallet_stack_strapped !== undefined;
  const pallet = hasSales && row.pallet_stack_strapped === true;
  const strap = pallet && row.pallet_column_strap === true;
  const shrink = hasSales && row.shrink_wrap === true;
  const unit = text(row.quantity_unit);
  const qty = groupThousands(row.quantity);
  const band = text(row.ink_coverage_band);
  const mark = (on) => (on ? MARK : "");
  return {
    lineNumber: Number(row.line_number),
    productName: text(row.item_name),
    inner: withUnit(dimsView(row.inner_length_mm, row.inner_width_mm, row.inner_height_mm), "mm"),
    outer: withUnit(dimsView(row.outer_length_mm, row.outer_width_mm, row.outer_height_mm), "mm"),
    layers: text(row.layer_count),
    flute: text(row.flute_type),
    burst: withUnit(text(row.burst_with_driver_note), "kgf/cm²"),
    compression: withUnit(text(row.compression_strength_note), "kgf/cm²"),
    weight: withUnit(text(row.product_weight_g), "gam"),
    colors: text(row.print_color_count),
    kcg,
    quantity: unit ? withUnit(qty, unit) : qty,
    delivery: text(row.delivery_location),
    perBundle: withUnit(text(row.units_per_bundle), "thùng/bó"),
    transport: transportText(hasSales, pallet, strap, row.bundles_per_pallet),
    shrink: hasSales ? [{ text: shrink ? "Có" : "Không", bold: shrink }] : "",
    inkCoverage: INK_COVERAGE_TEXT[band] || "",
    note: text(row.sales_line_note),
  };
}

/** Số lớp/sóng theo dữ liệu SKU (dòng hàng) + cán lằn và tấm của R&D: «3 lớp — sóng A — <cán lằn> — Tấm: <kích thước tấm>»; thiếu vế nào bỏ vế đó, thiếu hết → "". */
function layerFluteText(layers, flute, creasing, sheetSize) {
  const l = text(layers);
  const f = text(flute);
  const c = text(creasing);
  const t = text(sheetSize);
  return [l ? `${l} lớp` : "", f ? `sóng ${f}` : "", c, t ? `Tấm: ${t}` : ""].filter(Boolean).join(" — ");
}

/** Ảnh xếp pallet (file-generator có sẵn 28 ảnh pallet_<thùng/lớp>_<lớp>): chỉ khi thùng/lớp 10–16 và số lớp 4–7 (như màn hình R&D), ngược lại không có ảnh. */
function palletImages(row) {
  const c = Number(row.pallet_cartons_per_layer);
  const l = Number(row.pallet_layers);
  const ok = Number.isInteger(c) && c >= 10 && c <= 16 && Number.isInteger(l) && l >= 4 && l <= 7;
  return ok ? [{ name: `pallet_${c}_${l}` }] : [];
}

/** «Nhãn: giá trị»; giá trị rỗng → chuỗi rỗng. */
function labelled(label, value) {
  const v = text(value);
  return v ? `${label}: ${v}` : "";
}

/** Mã bảng in / khuôn bế kèm mã báo giá (dòng 1 mã, dòng 2 mã báo giá): «LYT-BG-001» xuống dòng «Mã báo giá bảng in: BGIN-7781»; thiếu mã báo giá chỉ in mã, thiếu mã thì chỉ in mã báo giá. */
function codeWithQuote(code, quote, quoteLabel) {
  const c = text(code);
  const q = text(quote);
  return [c, q ? `${quoteLabel}: ${q}` : ""].filter(Boolean).join("\n");
}

/**
 * Dòng «Đóng pallet» R&D theo luật form Sales (dữ liệu Sales của cùng SKU): «Chất pallet, có cột đai, 12 (thùng/lớp), 5 (lớp), 2 (vòng màng phim)»;
 * «Chất pallet, không cột đai, …»; «Chất xá, …». Giá trị (đơn vị trong ngoặc): mục chưa nhập bỏ qua, 0 vẫn in. Chưa có bản ghi Sales → chỉ phần xếp pallet.
 */
function palletText(row) {
  const part = (value, unit) => (value === null || value === undefined || value === "" ? "" : `${value} (${unit})`);
  const hasSales = row.pallet_stack_strapped !== null && row.pallet_stack_strapped !== undefined;
  const pallet = hasSales && row.pallet_stack_strapped === true;
  const kind = !hasSales ? "" : pallet ? `Chất pallet, ${row.pallet_column_strap === true ? "có" : "không"} cột đai` : "Chất xá";
  return [
    kind,
    part(row.pallet_cartons_per_layer, "thùng/lớp"),
    part(row.pallet_layers, "lớp"),
    part(row.pallet_wrap_rounds, "vòng màng phim"),
  ]
    .filter(Boolean)
    .join(", ");
}

/**
 * Một SKU của form R&D (PASX): chuỗi hiển thị đã ghép sẵn, null → "". Thiết kế = loại thùng Sales; Thùng mẫu và
 * Vận chuyển/giao hàng chưa có field → để trống (bàn lại sau, user 2026-12-10).
 */
function buildRndLine(row, plates, index) {
  const layers = row.layer_count;
  const proposalList = Array.isArray(row.run_paper_structures) ? row.run_paper_structures : [];
  // Mọi kết cấu giấy QA đề xuất (1–5, không giới hạn cứng), bỏ kết cấu rỗng, đánh số lại 1/ 2/ …, mỗi kết cấu một dòng.
  const proposals = proposalList
    .map((ps) => paperStructureText(ps?.paperTypes, ps?.basisWeights, layers))
    .filter(Boolean)
    .map((line, i) => `${i + 1}/ ${line}`)
    .join("\n");
  const salesPaper = [1, 2, 3, 4, 5, 6, 7].slice(0, Number(layers) || 7).map((n) => text(row[`paper_structure_${n}`])).filter(Boolean);
  const outerDims = dimsText(row.outer_length_mm, row.outer_width_mm, row.outer_height_mm);
  const innerDims = dimsText(row.inner_length_mm, row.inner_width_mm, row.inner_height_mm);
  // «Ghi chú kỹ thuật» (rnd_note) không in ở «Khác» mà ở dòng Khuôn bế; «Phương án sản xuất» ở dòng Bảng in (user 2026-12-10).
  const noPrint = row.print_color_count !== null && row.print_color_count !== undefined && row.print_color_count !== "" && Number(row.print_color_count) === 0;
  const plateRows = [1, 2, 3, 4, 5, 6, 7]
    .map((no) => {
      const plate = plates.find((x) => Number(x.plate_no) === no) || {};
      return { no, color: text(plate.color_system), formula: text(plate.formula_composition), quota: text(plate.quota), trame: text(plate.trame), anilox: text(plate.anilox) };
    })
    .filter((p) => p.color || p.formula || p.quota || p.trame || p.anilox);
  const other = [text(row.print_other_notes), text(row.flute_other)].filter(Boolean);
  return {
    lineNumber: Number(row.line_number),
    productName: text(row.item_name),
    pageBreak: index > 0 ? "before" : "",
    productText: productText(row),
    spec: outerDims ? `${outerDims} (phủ bì)` : innerDims ? `${innerDims} (lọt lòng)` : "",
    flute: layerFluteText(row.layer_count, row.flute_type, row.creasing, row.sheet_size),
    palletImages: palletImages(row),
    layoutCode: codeWithQuote(row.layout_code, row.layout_quote_code, "Mã báo giá bảng in"),
    // Cột phải cạnh mã: bắt đầu ngang dòng mã, dài thì xuống tiếp qua dòng mã báo giá (user 2026-12-10).
    productionPlanText: labelled("Phương án sản xuất", row.production_plan),
    rndNoteText: labelled("Ghi chú kỹ thuật", row.rnd_note),
    dieCode: codeWithQuote(row.die_code, row.die_quote_code, "Mã báo giá khuôn bế"),
    design: [text(row.box_category), text(row.box_style)].filter(Boolean).join(" — "),
    burst: text(row.run_burst_standard),
    compression: text(row.run_compression_standard),
    weight: text(row.run_weight_limit_standard),
    kcg: salesPaper.join("-"),
    proposals,
    dieCut: text(row.finish_die_cut),
    glue: text(row.finish_glue),
    staple: text(row.finish_staple),
    lamination: text(row.film_lamination),
    bundling: text(row.bundling_method),
    pallet: palletText(row),
    transport: text(row.pallet_notes),
    other: other.join("\n"),
    // Sales «Số màu in» = 0 (không in): thay bảng in ấn bằng chữ «Không in» (mảng 0/1 phần tử cho $each).
    noPrint: noPrint ? [{}] : [],
    // Chỉ in những màu có thông tin; không màu nào có (và không phải 0 màu) → «Không tìm thấy thông tin in!».
    noPlates: !noPrint && plateRows.length === 0 ? [{}] : [],
    printTables: !noPrint && plateRows.length > 0 ? [{}] : [],
    plates: plateRows,
  };
}

const RND_LINES_SQL = `
  SELECT li.line_number, li.item_name, li.quantity, li.quantity_unit, li.layer_count, li.flute_type,
         li.inner_length_mm, li.inner_width_mm, li.inner_height_mm,
         li.outer_length_mm, li.outer_width_mm, li.outer_height_mm,
         s.box_category, s.box_style,
         s.paper_structure_1, s.paper_structure_2, s.paper_structure_3, s.paper_structure_4,
         s.paper_structure_5, s.paper_structure_6, s.paper_structure_7,
         qa.run_burst_standard, qa.run_compression_standard, qa.run_weight_limit_standard, qa.run_paper_structures,
         r.layout_code, r.die_code, r.layout_quote_code, r.die_quote_code, r.production_plan, r.rnd_note, r.flute_kind, r.creasing, r.sheet_size, r.flute_other, r.print_other_notes, r.finish_glue, r.finish_staple,
         r.finish_die_cut, r.film_lamination, r.bundling_method, r.pallet_notes, r.pallet_cartons_per_layer, r.pallet_layers, r.pallet_wrap_rounds,
         s.pallet_stack_strapped, s.pallet_column_strap, s.print_color_count
  FROM quotation_line_items li
  LEFT JOIN quotation_line_items_sales s ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
  LEFT JOIN quotation_line_items_qa qa ON qa.quotation_code = li.quotation_code AND qa.line_number = li.line_number
  LEFT JOIN quotation_line_items_rnd r ON r.quotation_code = li.quotation_code AND r.line_number = li.line_number
  WHERE li.quotation_code = $1
  ORDER BY li.line_number`;

/** Form Sales: toàn bộ dữ liệu lấy từ form Sales (quotation_line_items + quotation_line_items_sales), không nguồn khác. */
const SALES_LINES_SQL = `
  SELECT li.line_number, li.item_name, li.quantity, li.quantity_unit, li.layer_count, li.flute_type,
         li.inner_length_mm, li.inner_width_mm, li.inner_height_mm,
         li.outer_length_mm, li.outer_width_mm, li.outer_height_mm,
         s.paper_structure_1, s.paper_structure_2, s.paper_structure_3, s.paper_structure_4,
         s.paper_structure_5, s.paper_structure_6, s.paper_structure_7,
         s.burst_with_driver_note, s.compression_strength_note, s.product_weight_g,
         s.print_color_count, s.ink_coverage_band,
         s.units_per_bundle, s.bundles_per_pallet, s.pallet_stack_strapped, s.pallet_column_strap, s.shrink_wrap,
         s.delivery_location, s.sales_line_note
  FROM quotation_line_items li
  LEFT JOIN quotation_line_items_sales s ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
  WHERE li.quotation_code = $1
  ORDER BY li.line_number`;

async function loadPrintLines(quotationCode, form) {
  if (form === "rnd") {
    const [lines, plates] = await Promise.all([
      query(RND_LINES_SQL, [quotationCode]),
      query(
        `SELECT line_number, plate_no, color_system, formula_composition, quota, trame, anilox FROM quotation_line_items_rnd_print_plates WHERE quotation_code = $1`,
        [quotationCode]
      ),
    ]);
    return lines.rows.map((row, i) =>
      buildRndLine(row, plates.rows.filter((p) => Number(p.line_number) === Number(row.line_number)), i)
    );
  }
  if (form === "sales") {
    const sales = await query(SALES_LINES_SQL, [quotationCode]);
    return sales.rows.map(buildSalesLine);
  }
  const result = await query(
    `SELECT line_number, item_name FROM quotation_line_items WHERE quotation_code = $1 ORDER BY line_number`,
    [quotationCode]
  );
  return result.rows.map((r) => ({ lineNumber: Number(r.line_number), productName: r.item_name ?? "" }));
}

/** Ghi chú của từng SKU gộp cho form Sales: bỏ SKU không có ghi chú (trống / chỉ khoảng trắng). */
function buildNotes(lines) {
  return lines
    .map((l) => ({ sku: l.lineNumber, text: text(l.note) }))
    .filter((n) => n.text !== "");
}

function buildPrintData(quotationCode, lines, now, customerName, extra = {}) {
  return { quotationCode, customerName: customerName ?? "", printedAt: printedAtText(now), lines, notes: buildNotes(lines), ...extra };
}

function parsePayload(output) {
  const text = Buffer.from(output.Payload || []).toString("utf8");
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

/** Gọi Lambda đồng bộ, trả payload đã parse; FunctionError hoặc payload hỏng → null. */
async function invokeSync(client, functionName, payload) {
  const output = await client.send(
    new InvokeCommand({
      FunctionName: functionName,
      InvocationType: "RequestResponse",
      Payload: Buffer.from(JSON.stringify(payload)),
    })
  );
  return output.FunctionError ? null : parsePayload(output);
}

function envName(name) {
  return (process.env[name] || "").trim();
}

/** Lỗi hạ tầng (thiếu env, s3/file-generator lỗi): ghi log, trả 500 chung cho người dùng. */
function infraFailure(reason, extra = {}) {
  console.error(JSON.stringify({ msg: "print form failed", reason, ...extra }));
  return fail(500, "INTERNAL_ERROR", "Không tạo được file in. Vui lòng thử lại sau.");
}

async function requestPrintForm(row, form, deps = {}) {
  const client = deps.client || new LambdaClient({});
  const now = deps.now || new Date();
  const requestId = deps.requestId || crypto.randomUUID();
  const loadLines = deps.loadLines || loadPrintLines;
  const config = PRINT_FORMS[form];
  const quotationCode = row.quotation_code;

  if (!canPrint(form, row.workflow_status)) {
    return fail(409, "CONFLICT", "Quotation status does not allow printing this form.");
  }
  const s3Lambda = envName("S3_LAMBDA_NAME");
  const generatorLambda = envName("FILE_GENERATOR_LAMBDA_NAME");
  if (!s3Lambda || !generatorLambda) {
    return infraFailure("lambda name env missing", { requestId, quotationCode });
  }

  const lines = await loadLines(quotationCode, form);
  // Form R&D: ngày ký = ngày R&D hoàn thành (không phải ngày in).
  const extra = form === "rnd" ? { placeDate: placeDateText(await (deps.loadRndCompletedAt || loadRndCompletedAt)(quotationCode)) } : {};
  const fileName = `${config.filePrefix}-${quotationCode}.pdf`;

  let generated;
  try {
    generated = await invokeSync(client, generatorLambda, {
      requestId,
      templateName: config.templateName,
      quotationCode,
      data: buildPrintData(quotationCode, lines, now, row.customer_name, extra),
    });
  } catch (error) {
    return infraFailure("file-generator invoke failed", { requestId, quotationCode, error: error.message });
  }
  if (!generated || generated.ok !== true || typeof generated.objectKey !== "string") {
    return infraFailure("file-generator failed", { requestId, quotationCode, error: generated?.error ?? "NO_RESPONSE" });
  }
  // Phòng thủ: key phải nằm đúng thư mục in của báo giá này (s3 cũng khóa lại một lần nữa).
  if (!generated.objectKey.startsWith(`quotations/${quotationCode}/print/`)) {
    return infraFailure("file-generator returned an unexpected key", { requestId, quotationCode });
  }

  let presigned;
  try {
    presigned = await invokeSync(client, s3Lambda, {
      source: "inla.quotation",
      action: "presignGeneratedDownload",
      objectKey: generated.objectKey,
      downloadFileName: fileName,
    });
  } catch (error) {
    return infraFailure("s3 invoke failed", { requestId, quotationCode, error: error.message });
  }
  if (!presigned || presigned.ok !== true || !presigned.getUrl) {
    return infraFailure("s3 presign refused", { requestId, quotationCode });
  }

  console.log(
    JSON.stringify({ msg: "print form ready", requestId, quotationCode, form, objectKey: generated.objectKey, existed: generated.existed === true })
  );
  return json(200, { url: presigned.getUrl, fileName });
}

module.exports = {
  buildRndLine,
  palletText,
  layerFluteText,
  buildSalesLine,
  PRINT_FORMS,
  parsePrintBody,
  canPrint,
  buildPrintData,
  placeDateText,
  printedAtText,
  requestPrintForm,
};
