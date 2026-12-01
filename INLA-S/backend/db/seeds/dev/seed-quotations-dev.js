const fs = require("fs");
const path = require("path");
const { query, runWithRequestContext } = require("../../src/index.js");
const { resolveDevSalesUserId } = require("./generateQuoRef.js");

const REPO_DIR = path.resolve(__dirname, "../../../repo");
const TSV_PATH = path.join(REPO_DIR, "quotations.tsv");
const MAP_PATH = path.join(REPO_DIR, "sales-label-map.json");
const CREATED_BY = "seed:quotations:dev";
const ACTOR = { username: CREATED_BY, role: "SYSTEM", requestId: "seed-quotations-dev" };

const TASK_TYPES = [
  "qa_review",
  "rnd_review",
  "executor_consolidation",
  "accounting_review",
  "director_review",
];

const SLA_NEW = {
  qa_review: 4,
  rnd_review: 5,
  executor_consolidation: 2,
  accounting_review: 3,
  director_review: 2,
};

const WORKFLOW_STATUSES = new Set([
  "draft",
  "cancelled",
  "qa_rnd_review",
  "executor_consolidation",
  "accounting_review",
  "director_review",
  "approved",
  "rejected",
]);

const CYCLE_TYPES = new Set(["new", "re_submit"]);

const OUTCOMES = new Set(["not_updated", "sent_to_customer", "won", "lost"]);

/**
 * Dev quotation seed — natural keys (`032`), line summary + header display (`033`/`034`), sales expand (`035`):
 *   npm run migrate
 *   npm run seed:quotations:dev:down   (if re-seeding)
 *   npm run seed:quotations:dev
 *
 * Lines: summary `code`, qty, inner/outer, `layer_count` on `quotation_line_items` + full BM02 children.
 * Header: `customer_code` / `customer_name` / `contact_full_name` on `quotations`.
 * `quotation_code` comes from `next_quotation_code(sales_username, user_id)`.
 *
 * Literals mirror `backend/quotation/src/services/bm02LineLiterals.js` +
 * `frontend/src/lib/bm02ProductionOptions.ts` + `bm02BoxCategories.ts`.
 */
const MOISTURE_RESISTANCE_NONE = "Không chống thấm";
const LAMINATION_NONE = "Không cán màng";
const MOISTURE_RESISTANCE_VALUES = [
  MOISTURE_RESISTANCE_NONE,
  "Chống thấm mặt ngoài",
  "Chống thấm mặt trong",
  "Chống thấm 2 mặt",
];
const LAMINATION_KIND_VALUES = [
  LAMINATION_NONE,
  "Cán màng mặt ngoài",
  "Cán màng mặt trong",
  "Cán màng 2 mặt",
];
const INK_COVERAGE_BANDS = ["le_30", "le_50", "le_70", "le_100"];
const DECIMAL_NOTE_RE = /^\d+(\.\d+)?$/;
/** Closed carton walls. 4 and 6 are not valid layer counts. */
const LAYER_COUNTS = [2, 3, 5, 7];
/** Flute code depends on layer count. Stored value is the letter string, outside → in. */
const FLUTES_BY_LAYER = {
  2: ["T", "E", "B", "C", "A"],
  3: ["T", "E", "B", "C", "A"],
  5: ["BT", "BE", "BC", "AB"],
  7: ["CTE", "CBE", "ATE", "ABE"],
};

const BM02_BOX_CATEGORY_OPTIONS = [
  "Thùng carton nắp gập (RSC)",
  "Thùng nắp đối khẩu",
  "Thùng nắp gài (tuck end)",
  "Thùng carton sóng B",
  "Thùng carton sóng C",
  "Thùng carton sóng E",
  "Thùng nguyên khối (FOL)",
  "Thùng bế (die-cut)",
  "Thùng ngăn chia",
  "Thùng carton chống ẩm",
];

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function numericNoteOk(value) {
  return nonEmptyText(value) && DECIMAL_NOTE_RE.test(String(value).trim());
}

function dimensionTripletFull(l, w, h) {
  return l != null && w != null && h != null && Number(l) > 0 && Number(w) > 0 && Number(h) > 0;
}

function dimensionTripletPartial(l, w, h) {
  const set = [l, w, h].filter((v) => v != null);
  if (!set.length) return false;
  return !dimensionTripletFull(l, w, h);
}

function outerAtLeastTwo(l, w, h) {
  return [l, w, h].filter((v) => v != null && Number(v) > 0).length >= 2;
}

function effectiveInnerDimensions(row) {
  let l = row.inner_length_mm;
  let w = row.inner_width_mm;
  let h = row.inner_height_mm;
  if (l == null && w == null && h == null) {
    l = row.length_mm;
    w = row.width_mm;
    h = row.height_mm;
  }
  return { l, w, h };
}

/** Mirror `validateSalesLineRow` on a DB-shaped row (throws on failure). */
function assertBm02LineSeed(label, dbRow) {
  const ctx = `[seed BM02 ${label}]`;
  if (!nonEmptyText(dbRow.item_name)) throw new Error(`${ctx} item_name required`);
  if (!nonEmptyText(dbRow.flute_type)) throw new Error(`${ctx} flute_type required`);
  const allowedFlutes = FLUTES_BY_LAYER[Number(dbRow.layer_count)];
  if (!allowedFlutes) {
    throw new Error(`${ctx} layer_count must be 2, 3, 5, or 7`);
  }
  if (!allowedFlutes.includes(String(dbRow.flute_type).trim())) {
    throw new Error(
      `${ctx} flute_type ${dbRow.flute_type} is not allowed for layer_count ${dbRow.layer_count}`
    );
  }
  if (dbRow.quantity == null || Number(dbRow.quantity) < 1) {
    throw new Error(`${ctx} quantity >= 1 required`);
  }

  const inner = effectiveInnerDimensions(dbRow);
  if (dimensionTripletPartial(inner.l, inner.w, inner.h)) {
    throw new Error(`${ctx} partial inner dimensions`);
  }
  if (
    dimensionTripletPartial(dbRow.outer_length_mm, dbRow.outer_width_mm, dbRow.outer_height_mm) &&
    !outerAtLeastTwo(dbRow.outer_length_mm, dbRow.outer_width_mm, dbRow.outer_height_mm)
  ) {
    throw new Error(`${ctx} invalid partial outer dimensions`);
  }
  const innerFull = dimensionTripletFull(inner.l, inner.w, inner.h);
  const outerTwo = outerAtLeastTwo(
    dbRow.outer_length_mm,
    dbRow.outer_width_mm,
    dbRow.outer_height_mm
  );
  if (!innerFull && !outerTwo) {
    throw new Error(`${ctx} need full inner or >=2 outer sides`);
  }

  if (!nonEmptyText(dbRow.box_category) || !BM02_BOX_CATEGORY_OPTIONS.includes(dbRow.box_category.trim())) {
    throw new Error(`${ctx} invalid box_category`);
  }
  if (!nonEmptyText(dbRow.box_style)) throw new Error(`${ctx} box_style required`);
  if (!nonEmptyText(dbRow.paper_structure_note)) throw new Error(`${ctx} paper_structure_note required`);
  if (dbRow.product_weight_g == null || Number(dbRow.product_weight_g) <= 0) {
    throw new Error(`${ctx} product_weight_g > 0 required`);
  }
  if (!numericNoteOk(dbRow.burst_with_driver_note)) {
    throw new Error(`${ctx} burst_with_driver_note numeric required`);
  }
  if (!numericNoteOk(dbRow.compression_strength_note)) {
    throw new Error(`${ctx} compression_strength_note numeric required`);
  }

  const colors = dbRow.print_color_count != null ? Number(dbRow.print_color_count) : 0;
  if (colors < 0 || colors > 7) throw new Error(`${ctx} print_color_count 0–7`);
  if (colors > 0 && !dbRow.ink_coverage_band) throw new Error(`${ctx} ink_coverage_band required when printing`);
  if (colors === 0 && dbRow.ink_coverage_band) throw new Error(`${ctx} ink_coverage_band must be null when print 0`);
  if (dbRow.ink_coverage_band && !INK_COVERAGE_BANDS.includes(dbRow.ink_coverage_band)) {
    throw new Error(`${ctx} invalid ink_coverage_band`);
  }

  if (!nonEmptyText(dbRow.moisture_resistance) || !MOISTURE_RESISTANCE_VALUES.includes(dbRow.moisture_resistance)) {
    throw new Error(`${ctx} invalid moisture_resistance`);
  }
  if (
    dbRow.moisture_resistance !== MOISTURE_RESISTANCE_NONE &&
    (dbRow.moisture_resistance_tc == null || Number(dbRow.moisture_resistance_tc) <= 0)
  ) {
    throw new Error(`${ctx} moisture_resistance_tc required`);
  }
  if (dbRow.moisture_resistance === MOISTURE_RESISTANCE_NONE && dbRow.moisture_resistance_tc != null) {
    throw new Error(`${ctx} moisture_resistance_tc must be null when none`);
  }

  if (!nonEmptyText(dbRow.lamination_kind) || !LAMINATION_KIND_VALUES.includes(dbRow.lamination_kind)) {
    throw new Error(`${ctx} invalid lamination_kind`);
  }
  if (dbRow.lamination_kind !== LAMINATION_NONE && !nonEmptyText(dbRow.lamination_spec)) {
    throw new Error(`${ctx} lamination_spec required`);
  }
  if (dbRow.lamination_kind === LAMINATION_NONE && dbRow.lamination_spec != null && String(dbRow.lamination_spec).trim()) {
    throw new Error(`${ctx} lamination_spec must be null when none`);
  }

  if (!nonEmptyText(dbRow.outer_coating)) throw new Error(`${ctx} outer_coating required`);
  if (!nonEmptyText(dbRow.delivery_location)) throw new Error(`${ctx} delivery_location required`);

  if (dbRow.pallet_stack_strapped === true && dbRow.pallet_stack_unstrapped === true) {
    throw new Error(`${ctx} pallet strapped/unstrapped mutex`);
  }
}

/** Flatten nested BM02 line builder to a DB-shaped row for `assertBm02LineSeed`. */
function flattenLineForAssert(nested, sales) {
  const p = nested.salesData.productSpec;
  const t = nested.salesData.technicalSpec;
  const m = nested.salesData.manufacturalSpec;
  const pk = nested.salesData.packageSpec;
  return {
    item_name: nested.itemName,
    flute_type: nested.fluteType,
    layer_count: p.layerCount,
    quantity: p.quantity,
    length_mm: p.lengthMm,
    width_mm: p.widthMm,
    height_mm: p.heightMm,
    inner_length_mm: p.innerLengthMm,
    inner_width_mm: p.innerWidthMm,
    inner_height_mm: p.innerHeightMm,
    outer_length_mm: p.outerLengthMm,
    outer_width_mm: p.outerWidthMm,
    outer_height_mm: p.outerHeightMm,
    box_category: p.boxCategory,
    box_style: p.boxStyle,
    paper_structure_note: t.paperStructureNote,
    product_weight_g: t.productWeightG,
    burst_with_driver_note: t.burstWithDriverNote,
    compression_strength_note: t.compressionStrengthNote,
    print_color_count: m.printColorCount,
    ink_coverage_band: m.inkCoverageBand,
    moisture_resistance: m.moistureResistance,
    moisture_resistance_tc: m.moistureResistanceTc,
    lamination_kind: m.laminationKind,
    lamination_spec: m.laminationSpec,
    outer_coating: m.outerCoating,
    delivery_location: p.deliveryLocation,
    pallet_stack_strapped: pk.palletStackStrapped,
    pallet_stack_unstrapped: pk.palletStackUnstrapped,
  };
}

const SYNC_QUOTATION_CODE_DAILY = `
INSERT INTO quotation_code_daily (biz_date, sales_username, last_seq)
SELECT
  to_date(substring(quotation_code FROM 5 FOR 6), 'YYMMDD') AS biz_date,
  lower(btrim(sales_owner_username)) AS sales_username,
  max((substring(quotation_code FROM 16 FOR 2))::integer) AS last_seq
FROM quotations
WHERE quotation_code ~ '^QUO-[0-9]{6}-[0-9]{3}-[0-9]{2}$'
GROUP BY 1, 2
ON CONFLICT (biz_date, sales_username) DO UPDATE
SET last_seq = GREATEST(quotation_code_daily.last_seq, EXCLUDED.last_seq)
`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function defaultSales(row) {
  return {
    salesNote: `[${row.scenarioId}] Dev seed scenario`,
    boxType: row.boxType,
    lengthMm: row.lengthMm,
    widthMm: row.widthMm,
    heightMm: row.heightMm,
    dimensionType: "inner",
    material: "Carton 3 lớp sóng B",
    layerCount: 3,
    fluteType: "B",
    productLoadKg: 12.5,
    printingDescription: "In offset 4 màu mặt ngoài",
    printColorCount: 4,
    printSideCount: 1,
    quantityPieces: row.quantityPieces,
    deliveryLocation: "Kho khách hàng — TP.HCM",
    desiredDeliveryTime: "15 ngày kể từ PO",
    additionalRequirements: row.notes || null,
  };
}

/** Rotate 2, 3, 5, 7 by scenario then line. */
function layerCountForLine(scenarioOrdinal, lineNumber) {
  const slot = scenarioOrdinal * 3 + (lineNumber - 1);
  return LAYER_COUNTS[slot % LAYER_COUNTS.length];
}

/**
 * Outside → in. Each gsm is one ply.
 * 2 = single face (liner + flute). 3 / 5 / 7 = 1 / 2 / 3 flutes.
 * Flute code is the letter string for that wall, outside flute first.
 */
function paperStructureForLine(layerCount, scenarioOrdinal) {
  const face = "Mặt Kraft 150 gsm";
  const duplex = "Mặt Duplex 150 gsm";
  const mid = "Giữa Test 135 gsm";
  const liner = "Lót Test 135 gsm";
  const innerKraft = "Lót Kraft 150 gsm";
  const flute = (letter) => `Sóng ${letter} 115 gsm`;
  const faceFor = (letter) => (letter === "T" || letter === "E" ? duplex : face);
  const options = FLUTES_BY_LAYER[layerCount];
  if (!options) {
    throw new Error(`layer_count ${layerCount} must be 2, 3, 5, or 7`);
  }

  const fluteType = options[Math.floor(scenarioOrdinal / 2) % options.length];
  const letters = fluteType.split("");
  let pickedLayers;
  if (layerCount === 2) {
    pickedLayers = [faceFor(letters[0]), flute(letters[0])];
  } else if (layerCount === 3) {
    pickedLayers = [faceFor(letters[0]), flute(letters[0]), liner];
  } else if (layerCount === 5) {
    pickedLayers = [faceFor(letters[0]), flute(letters[0]), mid, flute(letters[1]), liner];
  } else {
    pickedLayers = [
      faceFor(letters[0]),
      flute(letters[0]),
      mid,
      flute(letters[1]),
      mid,
      flute(letters[2]),
      letters[0] === "A" ? innerKraft : liner,
    ];
  }

  if (pickedLayers.length !== layerCount) {
    throw new Error(`paper structure length ${pickedLayers.length} != layer_count ${layerCount}`);
  }
  const layers = pickedLayers.slice();
  while (layers.length < 7) layers.push(null);
  return { fluteType, layers };
}

/** BM02 per-line sample (`BM02-field-map.md` bảng 1 + 2 + production). */
function bm02ForLine(row, sales, lineNumber, scenarioOrdinal) {
  const outerPad = 4;
  const inkBands = INK_COVERAGE_BANDS;
  const printColorCount = lineNumber === 3 ? 0 : sales.printColorCount;
  const boxCategory = BM02_BOX_CATEGORY_OPTIONS[(lineNumber - 1) % BM02_BOX_CATEGORY_OPTIONS.length];
  const boxStyles = ["Dán", "Ghim", "Bế tấm lót"];
  const isDemoFullLine = lineNumber === 1;
  const moistureResistance =
    lineNumber === 2 ? "Chống thấm 2 mặt" : lineNumber === 3 ? MOISTURE_RESISTANCE_NONE : "Chống thấm mặt ngoài";
  const laminationKind =
    lineNumber === 1 ? "Cán màng mặt ngoài" : lineNumber === 2 ? "Cán màng 2 mặt" : LAMINATION_NONE;
  const itemName = nonEmptyText(sales.boxType)
    ? String(sales.boxType).trim()
    : `${boxCategory} — ${row.scenarioId} L${lineNumber}`;
  const layerCount = layerCountForLine(scenarioOrdinal, lineNumber);
  const paper = paperStructureForLine(layerCount, scenarioOrdinal);
  return {
    itemName,
    fluteType: paper.fluteType,
    salesData: {
      productSpec: {
        fgCode: `FG-${row.scenarioId}-L${lineNumber}`,
        sapCode: `45${String(lineNumber).padStart(2, "0")}${row.scenarioId.replace(/\D/g, "").padStart(6, "0")}`.slice(0, 18),
        quantity: sales.quantityPieces,
        lengthMm: sales.lengthMm,
        widthMm: sales.widthMm,
        heightMm: sales.heightMm,
        innerLengthMm: sales.lengthMm,
        innerWidthMm: sales.widthMm,
        innerHeightMm: sales.heightMm,
        outerLengthMm: sales.lengthMm + outerPad,
        outerWidthMm: sales.widthMm + outerPad,
        outerHeightMm: sales.heightMm + outerPad,
        layerCount,
        boxCategory,
        boxStyle: boxStyles[(lineNumber - 1) % boxStyles.length],
        deliveryLocation: sales.deliveryLocation,
        salesLineNote: `[${row.scenarioId}] Ghi chú BM02 dòng ${lineNumber}`,
      },
      technicalSpec: {
        paperStructureNote: paper.layers.filter(Boolean).join(" | "),
        paperStructures: paper.layers,
        burstWithDriverNote: isDemoFullLine ? "12.5" : String(10 + lineNumber),
        burstWithoutDriverNote: null,
        compressionStrengthNote: isDemoFullLine ? "4000" : String(3500 + lineNumber * 100),
        productWeightG: 12000 + lineNumber * 150,
      },
      manufacturalSpec: {
        printColorCount,
        inkCoverageBand: printColorCount > 0 ? inkBands[(lineNumber - 1) % inkBands.length] : null,
        moistureResistance,
        moistureResistanceTc: moistureResistance === MOISTURE_RESISTANCE_NONE ? null : 120 + lineNumber * 10,
        laminationKind,
        laminationSpec: laminationKind === LAMINATION_NONE ? null : `TC-${lineNumber} gloss`,
        outerCoating: isDemoFullLine ? "OPV mặt ngoài" : `Phủ ngoài L${lineNumber}`,
      },
      packageSpec: {
        unitsPerBundle: 20 + lineNumber,
        bundlesPerPallet: 36,
        palletStackStrapped: lineNumber === 1,
        palletStackUnstrapped: lineNumber === 2,
        shrinkWrap: lineNumber !== 3,
        noShrinkWrap: false,
      },
    },
    execution: {
      unitPrice: null,
      lineRemark: null,
    },
  };
}

function loadRows() {
  const map = JSON.parse(fs.readFileSync(MAP_PATH, "utf8"));
  const lines = fs
    .readFileSync(TSV_PATH, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) throw new Error("quotations.tsv needs a header row and at least one data row.");

  const header = lines[0].split("\t");
  const expected = [
    "scenario_id",
    "customer_name",
    "sales_label",
    "workflow_status",
    "business_outcome",
    "cycle_type",
    "box_type",
    "length_mm",
    "width_mm",
    "height_mm",
    "quantity_pieces",
    "seed_flags",
    "notes",
  ];
  if (header.join("\t") !== expected.join("\t")) {
    throw new Error(`quotations.tsv header mismatch.\nExpected: ${expected.join("\t")}\nGot: ${header.join("\t")}`);
  }

  const scenarioIds = new Set();
  return lines.slice(1).map((line, offset) => {
    const index = offset + 2;
    const parts = line.split("\t");
    if (parts.length !== expected.length) {
      throw new Error(`Row ${index}: expected ${expected.length} columns, got ${parts.length}.`);
    }
    const [
      scenarioId,
      customerName,
      salesLabel,
      workflowStatus,
      businessOutcomeRaw,
      cycleType,
      boxType,
      lengthMm,
      widthMm,
      heightMm,
      quantityPieces,
      seedFlags,
      notes,
    ] = parts.map((p) => p.trim());

    if (!scenarioIds.has(scenarioId)) scenarioIds.add(scenarioId);
    else throw new Error(`Row ${index}: duplicate scenario_id ${scenarioId}.`);

    if (!WORKFLOW_STATUSES.has(workflowStatus)) {
      throw new Error(`Row ${index}: invalid workflow_status ${JSON.stringify(workflowStatus)}.`);
    }
    if (!CYCLE_TYPES.has(cycleType)) {
      throw new Error(`Row ${index}: cycle_type must be new or re_submit.`);
    }
    let businessOutcome = null;
    if (businessOutcomeRaw && businessOutcomeRaw !== "-") {
      if (!OUTCOMES.has(businessOutcomeRaw)) {
        throw new Error(`Row ${index}: invalid business_outcome ${JSON.stringify(businessOutcomeRaw)}.`);
      }
      businessOutcome = businessOutcomeRaw;
    }
    if (workflowStatus === "approved" && !businessOutcome) {
      throw new Error(`Row ${index}: approved rows need business_outcome (not '-').`);
    }
    if (workflowStatus !== "approved" && businessOutcome) {
      throw new Error(`Row ${index}: business_outcome only allowed when workflow_status is approved.`);
    }
    if (!Object.prototype.hasOwnProperty.call(map, salesLabel)) {
      throw new Error(`Row ${index}: sales_label ${JSON.stringify(salesLabel)} missing from sales-label-map.json.`);
    }
    const salesUsername = String(map[salesLabel]).trim().toLowerCase();
    if (!salesUsername) throw new Error(`Row ${index}: empty sales username for label ${salesLabel}.`);

    const length = Number(lengthMm);
    const width = Number(widthMm);
    const height = Number(heightMm);
    const qty = Number(quantityPieces);
    if (!boxType) throw new Error(`Row ${index}: box_type is required.`);
    if (!Number.isFinite(length) || length <= 0) throw new Error(`Row ${index}: invalid length_mm.`);
    if (!Number.isFinite(width) || width <= 0) throw new Error(`Row ${index}: invalid width_mm.`);
    if (!Number.isFinite(height) || height <= 0) throw new Error(`Row ${index}: invalid height_mm.`);
    if (!Number.isInteger(qty) || qty < 1) throw new Error(`Row ${index}: invalid quantity_pieces.`);

    const flags = seedFlags && seedFlags !== "-" ? seedFlags : "";
    if (workflowStatus === "qa_rnd_review" && flags && !["qa_done", "both_active"].includes(flags)) {
      throw new Error(`Row ${index}: seed_flags must be qa_done, both_active, or '-'.`);
    }

    return {
      index,
      scenarioId,
      customerName,
      salesLabel,
      salesUsername,
      workflowStatus,
      businessOutcome: businessOutcome || "not_updated",
      cycleType,
      boxType,
      lengthMm: length,
      widthMm: width,
      heightMm: height,
      quantityPieces: qty,
      seedFlags: flags,
      notes,
    };
  });
}

async function resolveCustomer(customerName, salesUsername) {
  const result = await query(
    `SELECT c.id, c.customer_type, c.code, c.name, c.tax_id, c.phone, c.email, c.address_line, c.province,
            cc.id AS contact_id, cc.full_name AS contact_full_name, cc.email AS contact_email,
            cc.phone AS contact_phone, cc.job_title AS contact_job_title
     FROM customers c
     JOIN customer_sales_relations r ON r.customer_id = c.id AND r.status = 'active' AND r.sales_username = $2
     JOIN customer_contacts cc ON cc.customer_id = c.id AND cc.is_primary = true AND cc.status = 1
     WHERE c.name = $1 AND c.created_by = 'seed:dev'
     LIMIT 1`,
    [customerName, salesUsername]
  );
  if (!result.rows[0]) {
    throw new Error(
      `No seed:dev customer ${JSON.stringify(customerName)} with active sales ${salesUsername}. Run npm run seed:dev first.`
    );
  }
  return result.rows[0];
}

function emptyPayloadStatements(txn, cycleId, quotationCode) {
  return [
    txn.query(
      `INSERT INTO quotation_development_minutes (workflow_cycle_id, quotation_code) VALUES ($1, $2)`,
      [cycleId, quotationCode]
    ),
    txn.query(
      `INSERT INTO quotation_executor_intake (workflow_cycle_id, quotation_code) VALUES ($1, $2)`,
      [cycleId, quotationCode]
    ),
    txn.query(
      `INSERT INTO quotation_executor_consolidation (workflow_cycle_id, quotation_code) VALUES ($1, $2)`,
      [cycleId, quotationCode]
    ),
    txn.query(
      `INSERT INTO quotation_accounting_data (workflow_cycle_id, quotation_code) VALUES ($1, $2)`,
      [cycleId, quotationCode]
    ),
  ];
}

function quotationCustomerDisplayUpdate(txn, quotationCode, customer) {
  return txn.query(
    `UPDATE quotations SET
       customer_code = $2,
       customer_name = $3,
       contact_full_name = $4
     WHERE quotation_code = $1`,
    [quotationCode, customer.code, customer.name, customer.contact_full_name]
  );
}

function salesHeaderInsert(txn, cycleId, quotationCode, sales) {
  return txn.query(
    `INSERT INTO quotation_sales_data (
       workflow_cycle_id, quotation_code, sales_note, delivery_location,
       desired_delivery_time, additional_requirements
     ) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      cycleId,
      quotationCode,
      sales.salesNote,
      sales.deliveryLocation,
      sales.desiredDeliveryTime,
      sales.additionalRequirements,
    ]
  );
}

function upsertLineItemsSales(txn, quotationCode, lineNumber, p, t, m, pk) {
  const paper = t.paperStructures;
  if (!Array.isArray(paper) || paper.length !== 7) {
    throw new Error(`paperStructures must be 7 entries for line ${lineNumber}`);
  }
  return txn.query(
    `INSERT INTO quotation_line_items_sales (
       quotation_code, line_number,
       box_category, box_style,
       paper_structure_1, paper_structure_2, paper_structure_3, paper_structure_4,
       paper_structure_5, paper_structure_6, paper_structure_7,
       burst_with_driver_note, compression_strength_note,
       product_weight_g, print_color_count, ink_coverage_band,
       moisture_resistance, moisture_resistance_tc,
       lamination_kind, lamination_spec, outer_coating, outer_coating_spec,
       units_per_bundle, bundles_per_pallet,
       pallet_stack_strapped, pallet_stack_unstrapped, pallet_column_strap,
       shrink_wrap, no_shrink_wrap,
       delivery_location, sales_line_note
     ) VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::ink_coverage_band_enum,
       $17, $18, $19, $20, $21, $22, $23, $24,
       $25, $26, false, $27, $28, $29, $30
     )
     ON CONFLICT (quotation_code, line_number) DO UPDATE SET
       box_category = EXCLUDED.box_category,
       box_style = EXCLUDED.box_style,
       paper_structure_1 = EXCLUDED.paper_structure_1,
       paper_structure_2 = EXCLUDED.paper_structure_2,
       paper_structure_3 = EXCLUDED.paper_structure_3,
       paper_structure_4 = EXCLUDED.paper_structure_4,
       paper_structure_5 = EXCLUDED.paper_structure_5,
       paper_structure_6 = EXCLUDED.paper_structure_6,
       paper_structure_7 = EXCLUDED.paper_structure_7,
       burst_with_driver_note = EXCLUDED.burst_with_driver_note,
       compression_strength_note = EXCLUDED.compression_strength_note,
       product_weight_g = EXCLUDED.product_weight_g,
       print_color_count = EXCLUDED.print_color_count,
       ink_coverage_band = EXCLUDED.ink_coverage_band,
       moisture_resistance = EXCLUDED.moisture_resistance,
       moisture_resistance_tc = EXCLUDED.moisture_resistance_tc,
       lamination_kind = EXCLUDED.lamination_kind,
       lamination_spec = EXCLUDED.lamination_spec,
       outer_coating = EXCLUDED.outer_coating,
       outer_coating_spec = EXCLUDED.outer_coating_spec,
       units_per_bundle = EXCLUDED.units_per_bundle,
       bundles_per_pallet = EXCLUDED.bundles_per_pallet,
       pallet_stack_strapped = EXCLUDED.pallet_stack_strapped,
       pallet_stack_unstrapped = EXCLUDED.pallet_stack_unstrapped,
       pallet_column_strap = EXCLUDED.pallet_column_strap,
       shrink_wrap = EXCLUDED.shrink_wrap,
       no_shrink_wrap = EXCLUDED.no_shrink_wrap,
       delivery_location = EXCLUDED.delivery_location,
       sales_line_note = EXCLUDED.sales_line_note,
       updated_at = now()`,
    [
      quotationCode,
      lineNumber,
      p.boxCategory,
      p.boxStyle,
      paper[0],
      paper[1],
      paper[2],
      paper[3],
      paper[4],
      paper[5],
      paper[6],
      t.burstWithDriverNote,
      t.compressionStrengthNote,
      t.productWeightG,
      m.printColorCount,
      m.inkCoverageBand,
      m.moistureResistance,
      m.moistureResistanceTc,
      m.laminationKind,
      m.laminationSpec,
      m.outerCoating,
      null,
      pk.unitsPerBundle,
      pk.bundlesPerPallet,
      pk.palletStackStrapped,
      pk.palletStackUnstrapped,
      pk.shrinkWrap,
      pk.noShrinkWrap,
      p.deliveryLocation,
      p.salesLineNote,
    ]
  );
}

function lineItemInsert(txn, quotationCode, row, sales, lineNumber = 1, scenarioOrdinal = 0) {
  const nested = bm02ForLine(row, sales, lineNumber, scenarioOrdinal);
  const p = nested.salesData.productSpec;
  const t = nested.salesData.technicalSpec;
  const m = nested.salesData.manufacturalSpec;
  const pk = nested.salesData.packageSpec;
  const ex = nested.execution;
  const quantityUnit = "/đơn hàng";
  const productionVolume = lineNumber === 1 ? Math.round(p.quantity * 1.2) : null;
  const productionVolumeUnit = lineNumber === 1 ? "/tháng" : null;
  assertBm02LineSeed(`${row.scenarioId} L${lineNumber}`, flattenLineForAssert(nested, sales));
  const childInsert = txn.query(
    `WITH inserted AS (
       INSERT INTO quotation_line_items (
         quotation_code, line_number, code, item_name, quantity,
         quantity_unit, production_volume, production_volume_unit,
         inner_length_mm, inner_width_mm, inner_height_mm,
         outer_length_mm, outer_width_mm, outer_height_mm,
         layer_count, flute_type
       ) VALUES (
         $1, $2, $3, $4, $5,
         $6, $7, $8,
         $9, $10, $11, $12, $13, $14, $15, $16
       )
       RETURNING quotation_code, line_number
     ),
     _execution AS (
       INSERT INTO quotation_line_execution (
         quotation_code, line_number, unit_price, line_remark
       )
       SELECT quotation_code, line_number, $17, $18
       FROM inserted
     ),
     qa AS (
       INSERT INTO quotation_line_items_qa (quotation_code, line_number)
       SELECT quotation_code, line_number FROM inserted
       RETURNING 1 AS _seed_ok
     ),
     rnd AS (
       INSERT INTO quotation_line_items_rnd (quotation_code, line_number)
       SELECT quotation_code, line_number FROM inserted
       RETURNING 1 AS _seed_ok
     ),
     _plates AS (
       INSERT INTO quotation_line_items_rnd_print_plates (quotation_code, line_number, plate_no)
       SELECT i.quotation_code, i.line_number, gs.n
       FROM inserted i
       CROSS JOIN generate_series(1, 7) AS gs(n)
     ),
     director AS (
       INSERT INTO quotation_line_director (quotation_code, line_number)
       SELECT quotation_code, line_number FROM inserted
       RETURNING 1 AS _seed_ok
     )
     SELECT i.quotation_code, i.line_number
     FROM inserted i CROSS JOIN qa CROSS JOIN rnd CROSS JOIN director`,
    [
      quotationCode,
      lineNumber,
      p.fgCode,
      nested.itemName,
      p.quantity,
      quantityUnit,
      productionVolume,
      productionVolumeUnit,
      p.innerLengthMm,
      p.innerWidthMm,
      p.innerHeightMm,
      p.outerLengthMm,
      p.outerWidthMm,
      p.outerHeightMm,
      p.layerCount,
      nested.fluteType,
      ex.unitPrice,
      ex.lineRemark,
    ]
  );
  const salesUpsert = upsertLineItemsSales(txn, quotationCode, lineNumber, p, t, m, pk);
  return [childInsert, salesUpsert];
}

const CAPTURE_HEADER_ON_SUBMIT = `
WITH cust AS (
  INSERT INTO quotation_customer_images (
    source_customer_id, code, customer_type, name, short_name, tax_id, phone, email,
    address_line, province, website, notes, status, created_at, created_by, captured_by
  )
  SELECT
    c.id, c.code, c.customer_type, c.name, c.short_name, c.tax_id, c.phone, c.email,
    c.address_line, c.province, c.website, c.notes, c.status, c.created_at, c.created_by, $2
  FROM public.quotations q
  INNER JOIN public.customers c ON c.id = q.customer_id
  WHERE q.quotation_code = $1
  RETURNING id, code AS customer_code, name AS customer_name
),
cont AS (
  INSERT INTO quotation_contact_images (
    source_contact_id, source_customer_id, full_name, job_title, department, email, phone,
    notes, is_primary, status, created_at, created_by, captured_by
  )
  SELECT
    cc.id, cc.customer_id, cc.full_name, cc.job_title, cc.department, cc.email, cc.phone,
    cc.notes, cc.is_primary, cc.status, cc.created_at, cc.created_by, $2
  FROM public.quotations q
  INNER JOIN public.customer_contacts cc ON cc.id = q.contact_id
  WHERE q.quotation_code = $1
  RETURNING id, full_name AS contact_full_name
)
UPDATE public.quotations q
SET
  customer_snapshot_id = cust.id,
  contact_snapshot_id = cont.id,
  customer_id = NULL,
  contact_id = NULL,
  customer_code = cust.customer_code,
  customer_name = cust.customer_name,
  contact_full_name = cont.contact_full_name,
  workflow_status = 'qa_rnd_review'::workflow_status_enum
FROM cust, cont
WHERE q.quotation_code = $1
`;

function submitStatements(txn, ids, customer, revisionNumber = 1) {
  const { quotationCode, cycleId } = ids;
  const revisionCode = `REV-${String(revisionNumber).padStart(2, "0")}`;
  const stmts = [
    txn.query(
      `UPDATE workflow_cycles SET submitted_at = now(), submitted_by = $2 WHERE id = $1`,
      [cycleId, CREATED_BY]
    ),
    txn.query(
      `INSERT INTO quotation_customer_snapshots (
         workflow_cycle_id, quotation_code, customer_type, customer_code, customer_name, tax_id,
         phone, email, address_line, province, contact_id, contact_full_name, contact_email,
         contact_phone, contact_job_title
       ) VALUES (
         $1, $2, $3::customer_type_enum, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15
       ) ON CONFLICT (workflow_cycle_id) DO NOTHING`,
      [
        cycleId,
        quotationCode,
        customer.customer_type,
        customer.code,
        customer.name,
        customer.tax_id,
        customer.phone,
        customer.email,
        customer.address_line,
        customer.province,
        customer.contact_id,
        customer.contact_full_name,
        customer.contact_email,
        customer.contact_phone,
        customer.contact_job_title,
      ]
    ),
  ];
  for (const taskType of TASK_TYPES) {
    stmts.push(
      txn.query(
        `INSERT INTO quotation_tasks (quotation_code, cycle_id, task_type, task_status, sla_duration_hours)
         VALUES ($1, $2, $3::task_type_enum, 'pending', $4)
         ON CONFLICT (cycle_id, task_type) DO NOTHING`,
        [quotationCode, cycleId, taskType, SLA_NEW[taskType]]
      )
    );
  }
  stmts.push(
    txn.query(
      `INSERT INTO quotation_revisions (
         quotation_code, cycle_id, revision_number, revision_code, snapshot_jsonb, created_by
       ) VALUES ($1, $2, $3, $4, '{}'::jsonb, $5)`,
      [quotationCode, cycleId, revisionNumber, revisionCode, CREATED_BY]
    ),
    txn.query(CAPTURE_HEADER_ON_SUBMIT, [quotationCode, CREATED_BY]),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       ) VALUES ($1, $2, 'draft'::workflow_status_enum, 'qa_rnd_review'::workflow_status_enum,
         'submit'::workflow_action_type_enum, $3, 'SYSTEM')`,
      [quotationCode, cycleId, CREATED_BY]
    )
  );
  return stmts;
}

const CANCEL_DRAFT_WITH_HEADER_CAPTURE = `
WITH cust AS (
  INSERT INTO quotation_customer_images (
    source_customer_id, code, customer_type, name, short_name, tax_id, phone, email,
    address_line, province, website, notes, status, created_at, created_by, captured_by
  )
  SELECT
    c.id, c.code, c.customer_type, c.name, c.short_name, c.tax_id, c.phone, c.email,
    c.address_line, c.province, c.website, c.notes, c.status, c.created_at, c.created_by, $2
  FROM public.quotations q
  INNER JOIN public.customers c ON c.id = q.customer_id
  WHERE q.quotation_code = $1
  RETURNING id
),
cont AS (
  INSERT INTO quotation_contact_images (
    source_contact_id, source_customer_id, full_name, job_title, department, email, phone,
    notes, is_primary, status, created_at, created_by, captured_by
  )
  SELECT
    cc.id, cc.customer_id, cc.full_name, cc.job_title, cc.department, cc.email, cc.phone,
    cc.notes, cc.is_primary, cc.status, cc.created_at, cc.created_by, $2
  FROM public.quotations q
  INNER JOIN public.customer_contacts cc ON cc.id = q.contact_id
  WHERE q.quotation_code = $1
  RETURNING id
)
UPDATE public.quotations q
SET
  customer_snapshot_id = cust.id,
  contact_snapshot_id = cont.id,
  customer_id = NULL,
  contact_id = NULL,
  workflow_status = 'cancelled'::workflow_status_enum,
  cancelled_at = now(),
  cancelled_by = $2
FROM cust, cont
WHERE q.quotation_code = $1
`;

function cancelDraftStatements(txn, quotationCode, cycleId) {
  return [
    txn.query(CANCEL_DRAFT_WITH_HEADER_CAPTURE, [quotationCode, CREATED_BY]),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       ) VALUES ($1, $2, 'draft'::workflow_status_enum, 'cancelled'::workflow_status_enum,
         'cancel'::workflow_action_type_enum, $3, 'SYSTEM')`,
      [quotationCode, cycleId, CREATED_BY]
    ),
  ];
}

function setTaskStatus(txn, cycleId, taskType, status) {
  return txn.query(
    `UPDATE quotation_tasks SET
       task_status = $3::task_status_enum,
       started_at = CASE WHEN $3::text IN ('in_progress', 'completed') THEN COALESCE(started_at, now()) ELSE started_at END,
       completed_at = CASE WHEN $3::text = 'completed' THEN now() ELSE NULL END,
       sla_started_at = CASE WHEN $3::text IN ('in_progress', 'completed') THEN COALESCE(sla_started_at, now()) ELSE sla_started_at END,
       sla_completed_at = CASE WHEN $3::text = 'completed' THEN now() ELSE NULL END
     WHERE cycle_id = $1 AND task_type = $2::task_type_enum`,
    [cycleId, taskType, status]
  );
}

function setWorkflow(txn, quotationCode, cycleId, fromStatus, toStatus) {
  return [
    txn.query(
      `UPDATE quotations SET workflow_status = $2::workflow_status_enum WHERE quotation_code = $1`,
      [quotationCode, toStatus]
    ),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
       ) VALUES ($1, $2, $3::workflow_status_enum, $4::workflow_status_enum,
         'task_complete'::workflow_action_type_enum, $5, 'SYSTEM')`,
      [quotationCode, cycleId, fromStatus, toStatus, CREATED_BY]
    ),
  ];
}

function samplePaperLayers(suffix) {
  return {
    facePaperType: `Duplex mặt ${suffix}`,
    faceBasisWeight: "250",
    flutePaperType: "Kraft liner",
    fluteBasisWeight: "150",
    middlePaperType: "Medium C",
    middleBasisWeight: "112",
    flute2PaperType: "Kraft liner",
    flute2BasisWeight: "150",
    middle2PaperType: "Medium B",
    middle2BasisWeight: "125",
    flute3PaperType: "Test liner nâu",
    flute3BasisWeight: "140",
    bottomPaperType: "Test liner",
    bottomBasisWeight: "180",
  };
}

function runPaperStructure(variant) {
  const types = [
    `K80-${variant}`,
    `M112-${variant}`,
    `K150-${variant}`,
    `M125-${variant}`,
    `K150-${variant}`,
    `M112-${variant}`,
    `T180-${variant}`,
  ];
  const weights = ["250", "112", "150", "125", "150", "112", "180"];
  return { paperTypes: types, basisWeights: weights };
}

const SEED_QA_LINE_JSON = JSON.stringify([
  {
    lineNumber: 1,
    qualityAssessmentResult: "Đạt (seed full UI)",
    qualityRequirements: "Đáp ứng quy cách dev seed — QaLineDataRow đầy đủ",
    qaNote: "Ghi chú QA mẫu thùng dòng 1",
    burstStandard: "≥ 800 kPa",
    compressionStandard: "≥ 4000 N",
    weightLimitStandard: "≤ 15 kg",
    kcgStandard: "Đạt Tiger spec seed",
    kcgQaSxProposal1: "Đề xuất QA+SX dòng 1 (seed)",
    kcgQaSxProposal2: "Đề xuất QA+SX phương án 2",
    kcgQaSxProposal3: "Đề xuất QA+SX phương án 3",
    edgeCrushStandard: "≥ 6.5 kN/m",
    slipAngleStandard: "≥ 28°",
    waterproofStandard: "Chống ẩm 24h không vỡ",
    ...samplePaperLayers("L1"),
    runQualityAssessmentResult: "Đạt chạy máy (seed)",
    runQaNote: "Chạy thử line 1 — 2 cấu trúc giấy",
    runBurstStandard: "≥ 780 kPa",
    runCompressionStandard: "≥ 3950 N",
    runWeightLimitStandard: "≤ 14.5 kg",
    runKcgStandard: "Đạt spec chạy máy",
    runEdgeCrushStandard: "≥ 6.2 kN/m",
    runSlipAngleStandard: "≥ 27°",
    runWaterproofStandard: "Không thấm 12h",
    runKcgQaSxProposal1: "Run proposal 1 — giảm middle 5%",
    runFacePaperType: "Duplex chạy máy",
    runFaceBasisWeight: "245",
    runFlutePaperType: "Kraft",
    runFluteBasisWeight: "148",
    runMiddlePaperType: "Medium C run",
    runMiddleBasisWeight: "110",
    runFlute2PaperType: "Kraft 2",
    runFlute2BasisWeight: "148",
    runMiddle2PaperType: "Medium B run",
    runMiddle2BasisWeight: "122",
    runFlute3PaperType: "Test liner",
    runFlute3BasisWeight: "138",
    runBottomPaperType: "Test liner đáy",
    runBottomBasisWeight: "175",
    runPaperStructures: [runPaperStructure("A"), runPaperStructure("B")],
  },
  {
    lineNumber: 2,
    qualityAssessmentResult: "Đạt (seed L2)",
    qualityRequirements: "Quy cách dòng 2 seed",
    qaNote: "Ghi chú QA dòng 2",
    burstStandard: "≥ 750 kPa",
    compressionStandard: "≥ 3800 N",
    weightLimitStandard: "≤ 14 kg",
    kcgStandard: "Tiger spec seed L2",
    kcgQaSxProposal1: "Đề xuất QA+SX L2-1",
    kcgQaSxProposal2: null,
    kcgQaSxProposal3: "Đề xuất QA+SX L2-3",
    edgeCrushStandard: "≥ 6.0 kN/m",
    slipAngleStandard: "≥ 26°",
    waterproofStandard: "Chống ẩm cơ bản",
    ...samplePaperLayers("L2"),
    runQualityAssessmentResult: "Đạt chạy máy L2",
    runBurstStandard: "≥ 740 kPa",
    runCompressionStandard: "≥ 3750 N",
    runWeightLimitStandard: "≤ 13.8 kg",
    runKcgStandard: "Spec L2 run",
    runEdgeCrushStandard: "≥ 5.8 kN/m",
    runSlipAngleStandard: "≥ 25°",
    runWaterproofStandard: "Không thấm 8h",
    runKcgQaSxProposal1: "Run L2 — tăng flute",
    runPaperStructures: [runPaperStructure("L2")],
  },
  {
    lineNumber: 3,
    qualityAssessmentResult: "Đạt (seed L3)",
    qualityRequirements: "Quy cách dòng 3 — multi-line full cycle",
    qaNote: "Ghi chú QA dòng 3",
    burstStandard: "≥ 720 kPa",
    compressionStandard: "≥ 3600 N",
    weightLimitStandard: "≤ 13 kg",
    kcgStandard: "Tiger spec seed L3",
    kcgQaSxProposal1: "Đề xuất QA+SX L3-1",
    kcgQaSxProposal2: "Đề xuất QA+SX L3-2",
    kcgQaSxProposal3: null,
    edgeCrushStandard: "≥ 5.5 kN/m",
    slipAngleStandard: "≥ 24°",
    waterproofStandard: "Không yêu cầu đặc biệt",
    ...samplePaperLayers("L3"),
    runQualityAssessmentResult: "Đạt chạy máy L3",
    runBurstStandard: "≥ 710 kPa",
    runCompressionStandard: "≥ 3550 N",
    runWeightLimitStandard: "≤ 12.8 kg",
    runKcgStandard: "Spec L3 run",
    runEdgeCrushStandard: "≥ 5.4 kN/m",
    runSlipAngleStandard: "≥ 23°",
    runWaterproofStandard: "—",
    runKcgQaSxProposal1: "Run L3 — giữ nguyên cấu trúc",
    runPaperStructures: [runPaperStructure("L3")],
  },
]);

const SEED_RND_LINE_JSON = JSON.stringify([
  {
    lineNumber: 1,
    printingPlateCost: 1500000,
    dieCost: 800000,
    productionPlan: "in cuộn > sóng > bế > xếp thành phẩm > đóng pallet",
    rndNote: "R&D line 1 seed — full technical",
    layoutCode: "LYT-BG-001",
    dieCode: "KB-2026-001",
    layoutQuoteCode: "BGIN-7781",
    dieQuoteCode: "BGKB-4420",
    fluteKind: "BC",
    creasing: "Cán lằn 3 đường",
    sheetSize: "1200 x 800 mm",
    fluteOther: "Sóng BC tiêu chuẩn nội bộ",
    printOtherNotes: "In mặt ngoài 4 màu + logo",
    finishGlue: "Dán keo nóng đáy",
    finishStaple: "Không ghim",
    finishDieCut: "Bế tự động Kongsberg",
    filmLamination: "Cán màng matt",
    bundlingMethod: "Bó 25 chiếc / kiện",
    palletNotes: "Pallet gỗ 1.2x1m, stretch film",
  },
  {
    lineNumber: 2,
    printingPlateCost: 1200000,
    dieCost: 650000,
    productionPlan: "in > sóng > bế > dán > đóng kiện",
    rndNote: "R&D line 2 seed",
    layoutCode: "LYT-BG-002",
    dieCode: "KB-2026-002",
    layoutQuoteCode: "BGIN-7782",
    dieQuoteCode: "BGKB-4421",
    fluteKind: "BE",
    creasing: "Cán lằn 2 đường",
    sheetSize: "1150 x 760 mm",
    finishGlue: "Dán keo",
    finishDieCut: "Bế tay phụ",
    filmLamination: "Không cán",
    bundlingMethod: "Bó 20 chiếc",
    palletNotes: "Pallet nhựa tái sử dụng",
  },
  {
    lineNumber: 3,
    printingPlateCost: 980000,
    dieCost: 520000,
    productionPlan: "in > sóng > bế > dán > QC > đóng pallet (line 3)",
    rndNote: "R&D line 3 seed — multi-SKU",
    layoutCode: "LYT-BG-003",
    dieCode: "KB-2026-003",
    fluteKind: "BC",
    sheetSize: "1100 x 720 mm",
    finishStaple: "Ghim đáy 2 điểm",
    bundlingMethod: "Xếp chồng không bó",
  },
]);

const SEED_PRINT_PLATES_JSON = JSON.stringify(
  [1, 2, 3, 4, 5, 6, 7].map((plateNo) => ({
    lineNumber: 1,
    plateNo,
    colorSystem: plateNo <= 4 ? `PMS ${180 + plateNo}C` : "Mực phủ (spot)",
    formulaComposition: `Công thức P${plateNo} — cyan/magenta blend seed`,
    quota: `${1.2 + plateNo * 0.05} g/m²`,
    trame: plateNo % 2 === 0 ? "150 LPI" : "133 LPI",
    anilox: String(800 + plateNo * 100),
  }))
);

function seedDevelopmentMinutesPayload() {
  const printPlates = [1, 2, 3, 4, 5, 6, 7].map((plateNo) => ({
    plateNo,
    colorSystem: `BM3-P${plateNo}`,
    formulaComposition: `BM03 plate ${plateNo}`,
    quota: "1.0 g/m²",
    trame: "133",
    anilox: "900",
  }));
  return {
    participants: [
      { seq: 1, fullName: "Nguyễn R&D Seed", department: "PTDSP" },
      { seq: 2, fullName: "Trần QA Seed", department: "QA" },
      { seq: 3, fullName: "Lê Sales Seed", department: "Sales" },
    ],
    printPlates,
    designNotes: "Layout thùng mẫu seed — đồng bộ FE minutesToApi",
    sampleBoxNotes: "Mẫu thùng #1: BC 1200x800, tải 12.5kg",
    finishDieCut: "Bế tự động",
    finishGlue: "Dán keo nóng đáy",
    finishStaple: "Không ghim",
    uvCoating: "UV partial logo",
    bundlingMethod: "Bó 25 chiếc / kiện",
    palletNotes: "Pallet gỗ 1.2x1m",
    shippingNotes: "Giao tại kho KH TP.HCM",
    otherNotes: "Ghi chú in khác — seed",
    meetingConclusion: "Đồng ý triển khai MVP — đủ field BM03",
    fluteKind: "BC",
    creasing: "Cán lằn 3 đường",
    sheetSize: "1200 x 800 mm",
    fluteOther: "Sóng BC",
    filmLamination: "Cán màng matt",
  };
}

/** Order: 0 QA, 1 minutes, 2 RND, 3 print plates, 4 unit prices, 5 consolidation, 6 accounting */
function fillRoleDataStatements(txn, cycleId, quotationCode) {
  return [
    txn.query(
      `UPDATE quotation_line_items_qa qa SET
         quality_assessment_result = elem->>'qualityAssessmentResult',
         quality_requirements = elem->>'qualityRequirements',
         qa_note = elem->>'qaNote',
         burst_standard = elem->>'burstStandard',
         compression_standard = elem->>'compressionStandard',
         weight_limit_standard = elem->>'weightLimitStandard',
         kcg_standard = elem->>'kcgStandard',
         kcg_qa_sx_proposal_1 = elem->>'kcgQaSxProposal1',
         kcg_qa_sx_proposal_2 = elem->>'kcgQaSxProposal2',
         kcg_qa_sx_proposal_3 = elem->>'kcgQaSxProposal3',
         edge_crush_standard = elem->>'edgeCrushStandard',
         slip_angle_standard = elem->>'slipAngleStandard',
         waterproof_standard = elem->>'waterproofStandard',
         face_paper_type = elem->>'facePaperType',
         face_basis_weight = elem->>'faceBasisWeight',
         flute_paper_type = elem->>'flutePaperType',
         flute_basis_weight = elem->>'fluteBasisWeight',
         middle_paper_type = elem->>'middlePaperType',
         middle_basis_weight = elem->>'middleBasisWeight',
         flute2_paper_type = elem->>'flute2PaperType',
         flute2_basis_weight = elem->>'flute2BasisWeight',
         middle2_paper_type = elem->>'middle2PaperType',
         middle2_basis_weight = elem->>'middle2BasisWeight',
         flute3_paper_type = elem->>'flute3PaperType',
         flute3_basis_weight = elem->>'flute3BasisWeight',
         bottom_paper_type = elem->>'bottomPaperType',
         bottom_basis_weight = elem->>'bottomBasisWeight',
         run_quality_assessment_result = elem->>'runQualityAssessmentResult',
         run_qa_note = elem->>'runQaNote',
         run_burst_standard = elem->>'runBurstStandard',
         run_compression_standard = elem->>'runCompressionStandard',
         run_weight_limit_standard = elem->>'runWeightLimitStandard',
         run_kcg_standard = elem->>'runKcgStandard',
         run_edge_crush_standard = elem->>'runEdgeCrushStandard',
         run_slip_angle_standard = elem->>'runSlipAngleStandard',
         run_waterproof_standard = elem->>'runWaterproofStandard',
         run_kcg_qa_sx_proposal_1 = elem->>'runKcgQaSxProposal1',
         run_face_paper_type = elem->>'runFacePaperType',
         run_face_basis_weight = elem->>'runFaceBasisWeight',
         run_flute_paper_type = elem->>'runFlutePaperType',
         run_flute_basis_weight = elem->>'runFluteBasisWeight',
         run_middle_paper_type = elem->>'runMiddlePaperType',
         run_middle_basis_weight = elem->>'runMiddleBasisWeight',
         run_flute2_paper_type = elem->>'runFlute2PaperType',
         run_flute2_basis_weight = elem->>'runFlute2BasisWeight',
         run_middle2_paper_type = elem->>'runMiddle2PaperType',
         run_middle2_basis_weight = elem->>'runMiddle2BasisWeight',
         run_flute3_paper_type = elem->>'runFlute3PaperType',
         run_flute3_basis_weight = elem->>'runFlute3BasisWeight',
         run_bottom_paper_type = elem->>'runBottomPaperType',
         run_bottom_basis_weight = elem->>'runBottomBasisWeight',
         run_paper_structures = CASE
           WHEN elem->'runPaperStructures' IS NOT NULL AND jsonb_typeof(elem->'runPaperStructures') = 'array'
           THEN elem->'runPaperStructures'
           ELSE NULL
         END
       FROM quotation_line_items li
       JOIN jsonb_array_elements($2::jsonb) elem
         ON (elem->>'lineNumber')::int = li.line_number
       WHERE qa.quotation_code = li.quotation_code AND qa.line_number = li.line_number
         AND li.quotation_code = $1`,
      [quotationCode, SEED_QA_LINE_JSON]
    ),
    txn.query(
      `UPDATE quotation_development_minutes SET meeting_place = $3, meeting_date = $4::date,
         payload = $5::jsonb
       WHERE workflow_cycle_id = $1 AND quotation_code = $2`,
      [
        cycleId,
        quotationCode,
        "Phòng họp PTDSP (seed)",
        "2026-01-15",
        JSON.stringify(seedDevelopmentMinutesPayload()),
      ]
    ),
    txn.query(
      `UPDATE quotation_line_items_rnd rnd SET
         printing_plate_cost = COALESCE((elem->>'printingPlateCost')::numeric, 0),
         die_cost = COALESCE((elem->>'dieCost')::numeric, 0),
         production_plan = elem->>'productionPlan',
         rnd_note = elem->>'rndNote',
         layout_code = elem->>'layoutCode',
         die_code = elem->>'dieCode',
         layout_quote_code = elem->>'layoutQuoteCode',
         die_quote_code = elem->>'dieQuoteCode',
         flute_kind = elem->>'fluteKind',
         creasing = elem->>'creasing',
         sheet_size = elem->>'sheetSize',
         flute_other = elem->>'fluteOther',
         print_other_notes = elem->>'printOtherNotes',
         finish_glue = elem->>'finishGlue',
         finish_staple = elem->>'finishStaple',
         finish_die_cut = elem->>'finishDieCut',
         film_lamination = elem->>'filmLamination',
         bundling_method = elem->>'bundlingMethod',
         pallet_notes = elem->>'palletNotes'
       FROM quotation_line_items li
       JOIN jsonb_array_elements($2::jsonb) elem
         ON (elem->>'lineNumber')::int = li.line_number
       WHERE rnd.quotation_code = li.quotation_code AND rnd.line_number = li.line_number
         AND li.quotation_code = $1`,
      [quotationCode, SEED_RND_LINE_JSON]
    ),
    txn.query(
      `UPDATE quotation_line_items_rnd_print_plates AS p
       SET
         color_system = mapped.color_system,
         formula_composition = mapped.formula_composition,
         quota = mapped.quota,
         trame = mapped.trame,
         anilox = mapped.anilox
       FROM (
         SELECT
           p2.quotation_code,
           p2.line_number,
           p2.plate_no,
           seed.elem->>'colorSystem' AS color_system,
           seed.elem->>'formulaComposition' AS formula_composition,
           seed.elem->>'quota' AS quota,
           seed.elem->>'trame' AS trame,
           seed.elem->>'anilox' AS anilox
         FROM quotation_line_items_rnd_print_plates p2
         INNER JOIN quotation_line_items li
           ON li.quotation_code = p2.quotation_code AND li.line_number = p2.line_number
         CROSS JOIN jsonb_array_elements($2::jsonb) AS seed(elem)
         WHERE li.quotation_code = $1
           AND (seed.elem->>'lineNumber')::int = li.line_number
           AND (seed.elem->>'plateNo')::int = p2.plate_no
       ) AS mapped
       WHERE p.quotation_code = mapped.quotation_code
         AND p.line_number = mapped.line_number
         AND p.plate_no = mapped.plate_no`,
      [quotationCode, SEED_PRINT_PLATES_JSON]
    ),
    txn.query(
      `UPDATE quotation_line_execution ex SET unit_price = CASE li.line_number
         WHEN 1 THEN 5200
         WHEN 2 THEN 5100
         WHEN 3 THEN 5000
         ELSE ex.unit_price
       END
       FROM quotation_line_items li
       WHERE ex.quotation_code = li.quotation_code AND ex.line_number = li.line_number
         AND li.quotation_code = $1
         AND li.line_number IN (1, 2, 3)`,
      [quotationCode]
    ),
    txn.query(
      `UPDATE quotation_executor_consolidation SET
         delivery_terms = 'Giao tại kho KH',
         consolidation_note = 'Seed dev — tổng hợp Executor hoàn tất'
       WHERE workflow_cycle_id = $1 AND quotation_code = $2`,
      [cycleId, quotationCode]
    ),
    txn.query(
      `UPDATE quotation_accounting_data SET payment_terms = 'Net 30', vat_rate = 10,
         final_quotation_value = 98500000, financial_adjustment = 'Điều chỉnh demo 0',
         accounting_note = 'Seed kế toán — đã duyệt giá trị BG'
       WHERE workflow_cycle_id = $1 AND quotation_code = $2`,
      [cycleId, quotationCode]
    ),
  ];
}

function advanceToTarget(txn, ids, row) {
  const { quotationCode, cycleId } = ids;
  const target = row.workflowStatus;
  const stmts = [];

  if (target === "draft") return stmts;

  if (target === "qa_rnd_review") {
    if (row.seedFlags === "both_active") {
      stmts.push(setTaskStatus(txn, cycleId, "qa_review", "in_progress"));
      stmts.push(setTaskStatus(txn, cycleId, "rnd_review", "in_progress"));
    } else if (row.seedFlags === "qa_done") {
      stmts.push(...fillRoleDataStatements(txn, cycleId, quotationCode).slice(0, 1));
      stmts.push(setTaskStatus(txn, cycleId, "qa_review", "completed"));
      stmts.push(setTaskStatus(txn, cycleId, "rnd_review", "pending"));
    }
    return stmts;
  }

  stmts.push(...fillRoleDataStatements(txn, cycleId, quotationCode).slice(0, 2));
  stmts.push(setTaskStatus(txn, cycleId, "qa_review", "completed"));
  stmts.push(setTaskStatus(txn, cycleId, "rnd_review", "completed"));
  stmts.push(...setWorkflow(txn, quotationCode, cycleId, "qa_rnd_review", "executor_consolidation"));

  if (target === "executor_consolidation") {
    stmts.push(setTaskStatus(txn, cycleId, "executor_consolidation", "in_progress"));
    return stmts;
  }

  stmts.push(...fillRoleDataStatements(txn, cycleId, quotationCode).slice(2, 4));
  stmts.push(setTaskStatus(txn, cycleId, "executor_consolidation", "completed"));
  stmts.push(...setWorkflow(txn, quotationCode, cycleId, "executor_consolidation", "accounting_review"));

  if (target === "accounting_review") {
    stmts.push(setTaskStatus(txn, cycleId, "accounting_review", "in_progress"));
    return stmts;
  }

  stmts.push(...fillRoleDataStatements(txn, cycleId, quotationCode).slice(6, 7));
  stmts.push(setTaskStatus(txn, cycleId, "accounting_review", "completed"));
  stmts.push(...setWorkflow(txn, quotationCode, cycleId, "accounting_review", "director_review"));

  if (target === "director_review") {
    stmts.push(setTaskStatus(txn, cycleId, "director_review", "pending"));
    return stmts;
  }

  if (target === "approved") {
    stmts.push(
      txn.query(
        `UPDATE quotation_line_director ldir SET director_decision = 'approved'::director_decision_enum,
           approval_note = 'Phê duyệt seed dev', rejection_reason = NULL, decision_at = now()
         FROM quotation_line_items li
         WHERE ldir.quotation_code = li.quotation_code AND ldir.line_number = li.line_number
           AND li.quotation_code = $1`,
        [quotationCode]
      )
    );
    stmts.push(setTaskStatus(txn, cycleId, "director_review", "completed"));
    stmts.push(
      txn.query(
        `UPDATE quotations SET workflow_status = 'approved'::workflow_status_enum,
           business_outcome = $2::business_outcome_enum
         WHERE quotation_code = $1`,
        [quotationCode, row.businessOutcome]
      ),
      txn.query(
        `INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role
         ) VALUES ($1, $2, 'director_review'::workflow_status_enum, 'approved'::workflow_status_enum,
           'approve'::workflow_action_type_enum, $3, 'SYSTEM')`,
        [quotationCode, cycleId, CREATED_BY]
      )
    );
    return stmts;
  }

  if (target === "rejected") {
    stmts.push(
      txn.query(
        `UPDATE quotation_line_director ldir SET director_decision = 'rejected'::director_decision_enum,
           rejection_reason = $2, approval_note = NULL, decision_at = now()
         FROM quotation_line_items li
         WHERE ldir.quotation_code = li.quotation_code AND ldir.line_number = li.line_number
           AND li.quotation_code = $1`,
        [quotationCode, "Từ chối seed dev — giá/vật tư chưa phù hợp"]
      )
    );
    stmts.push(setTaskStatus(txn, cycleId, "director_review", "completed"));
    stmts.push(
      txn.query(
        `UPDATE quotations SET workflow_status = 'rejected'::workflow_status_enum WHERE quotation_code = $1`,
        [quotationCode]
      ),
      txn.query(
        `INSERT INTO quotation_workflow_events (
           quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
         ) VALUES ($1, $2, 'director_review'::workflow_status_enum, 'rejected'::workflow_status_enum,
           'reject'::workflow_action_type_enum, $3, 'SYSTEM', $4)`,
        [quotationCode, cycleId, CREATED_BY, "Từ chối seed dev — giá/vật tư chưa phù hợp"]
      )
    );
  }

  return stmts;
}

function insertQuotationLines(txn, quotationCode, row, sales, scenarioOrdinal) {
  return [
    ...lineItemInsert(txn, quotationCode, row, sales, 1, scenarioOrdinal),
    ...lineItemInsert(
      txn,
      quotationCode,
      row,
      { ...sales, boxType: `${sales.boxType} (L2)`, quantityPieces: sales.quantityPieces + 1 },
      2,
      scenarioOrdinal
    ),
    ...lineItemInsert(
      txn,
      quotationCode,
      row,
      { ...sales, boxType: `${sales.boxType} (L3)`, quantityPieces: sales.quantityPieces + 2 },
      3,
      scenarioOrdinal
    ),
  ];
}

async function createQuotationShell(row, customer, scenarioOrdinal) {
  const sales = defaultSales(row);
  const insertHeader = await runWithRequestContext(ACTOR, (txn) => [
    txn.query(
      `INSERT INTO quotations (
         quotation_code, sales_owner_username, customer_id, contact_id, created_by
       ) VALUES (public.next_quotation_code($1, $2), $1, $3, $4, $5)
       RETURNING quotation_code`,
      [
        row.salesUsername,
        resolveDevSalesUserId(row.salesUsername),
        customer.id,
        customer.contact_id,
        CREATED_BY,
      ]
    ),
  ]);
  const quotationCode = insertHeader[0].rows[0].quotation_code;

  const insertCycle = await runWithRequestContext(ACTOR, (txn) => [
    txn.query(
      `INSERT INTO workflow_cycles (quotation_code, cycle_number, cycle_type)
       VALUES ($1, 1, 'new'::cycle_type_enum)
       RETURNING id`,
      [quotationCode]
    ),
  ]);
  const cycleId = insertCycle[0].rows[0].id;

  await runWithRequestContext(ACTOR, (txn) => [
    txn.query(`UPDATE quotations SET current_cycle_id = $1 WHERE quotation_code = $2`, [
      cycleId,
      quotationCode,
    ]),
    quotationCustomerDisplayUpdate(txn, quotationCode, customer),
    salesHeaderInsert(txn, cycleId, quotationCode, sales),
    ...insertQuotationLines(txn, quotationCode, row, sales, scenarioOrdinal),
    ...emptyPayloadStatements(txn, cycleId, quotationCode),
    txn.query(
      `INSERT INTO quotation_attachments (
         quotation_code, line_number, section, attachment, object_key,
         mime_type, file_size_bytes, uploaded_by
       ) VALUES (
         $1, 1, 'sales'::attachment_section_enum, 'yeu-cau-khach.pdf',
         'quotations/' || $1 || '/1/sales/yeu-cau-khach.pdf',
         'application/pdf', 24576, $2
       )`,
      [quotationCode, row.salesUsername]
    ),
  ]);

  return { quotationCode, cycleId, sales };
}

async function finishQuotationWorkflow(row, customer, quotationCode, cycleId, revisionNumber = 1) {
  if (row.workflowStatus === "cancelled") {
    await runWithRequestContext(ACTOR, (txn) => cancelDraftStatements(txn, quotationCode, cycleId));
    return;
  }
  if (row.workflowStatus === "draft") return;

  await runWithRequestContext(ACTOR, (txn) =>
    submitStatements(txn, { quotationCode, cycleId }, customer, revisionNumber)
  );
  await runWithRequestContext(ACTOR, (txn) =>
    advanceToTarget(txn, { quotationCode, cycleId }, row)
  );
}

async function seedRow(row, customer, scenarioOrdinal) {
  const { quotationCode, cycleId } = await createQuotationShell(row, customer, scenarioOrdinal);
  await finishQuotationWorkflow(row, customer, quotationCode, cycleId, 1);
}

async function seedResubmitRow(row, customer, scenarioOrdinal) {
  const { quotationCode, cycleId: cycle1Id, sales } = await createQuotationShell(
    row,
    customer,
    scenarioOrdinal
  );
  const bootstrapApproved = {
    ...row,
    workflowStatus: "approved",
    businessOutcome: "not_updated",
    seedFlags: "",
  };

  await runWithRequestContext(ACTOR, (txn) =>
    submitStatements(txn, { quotationCode, cycleId: cycle1Id }, customer, 1)
  );
  await runWithRequestContext(ACTOR, (txn) =>
    advanceToTarget(txn, { quotationCode, cycleId: cycle1Id }, bootstrapApproved)
  );

  await runWithRequestContext(ACTOR, (txn) => [
    txn.query(`UPDATE workflow_cycles SET ended_at = now(), submitted_at = COALESCE(submitted_at, now())
       WHERE id = $1`, [cycle1Id]),
  ]);

  const insertCycle2 = await runWithRequestContext(ACTOR, (txn) => [
    txn.query(
      `INSERT INTO workflow_cycles (
         quotation_code, cycle_number, cycle_type, resubmit_reason
       ) VALUES ($1, 2, 're_submit'::cycle_type_enum, $2)
       RETURNING id`,
      [quotationCode, `[${row.scenarioId}] Re-submit seed — điều chỉnh giá & quy cách`]
    ),
  ]);
  const cycle2Id = insertCycle2[0].rows[0].id;

  await runWithRequestContext(ACTOR, (txn) => [
    txn.query(
      `UPDATE quotations SET
         customer_id = $1,
         contact_id = $2,
         customer_snapshot_id = NULL,
         contact_snapshot_id = NULL,
         customer_code = $5,
         customer_name = $6,
         contact_full_name = $7,
         workflow_status = 'draft'::workflow_status_enum,
         business_outcome = 'not_updated'::business_outcome_enum,
         current_cycle_id = $3,
         cancelled_at = NULL,
         cancelled_by = NULL
       WHERE quotation_code = $4`,
      [
        customer.id,
        customer.contact_id,
        cycle2Id,
        quotationCode,
        customer.code,
        customer.name,
        customer.contact_full_name,
      ]
    ),
    salesHeaderInsert(txn, cycle2Id, quotationCode, {
      ...sales,
      salesNote: `[${row.scenarioId}] Re-submit cycle 2 draft`,
    }),
    ...emptyPayloadStatements(txn, cycle2Id, quotationCode),
    txn.query(
      `INSERT INTO quotation_workflow_events (
         quotation_code, cycle_id, from_status, to_status, action_type, actor_username, actor_role, action_note
       ) VALUES ($1, $2, 'approved'::workflow_status_enum, 'draft'::workflow_status_enum,
         'resubmit_open'::workflow_action_type_enum, $3, 'SYSTEM', $4)`,
      [quotationCode, cycle2Id, CREATED_BY, `Open re_submit cycle for ${row.scenarioId}`]
    ),
  ]);

  await finishQuotationWorkflow(row, customer, quotationCode, cycle2Id, 2);
}

async function seedAll(rows) {
  const existing = await query(`SELECT count(*)::int AS n FROM quotations WHERE created_by = $1`, [CREATED_BY]);
  if (Number(existing.rows[0].n) > 0) {
    throw new Error("Quotation dev seed already exists. Run npm run seed:quotations:dev:down first.");
  }

  for (let scenarioOrdinal = 0; scenarioOrdinal < rows.length; scenarioOrdinal += 1) {
    const row = rows[scenarioOrdinal];
    const customer = await resolveCustomer(row.customerName, row.salesUsername);
    if (row.cycleType === "re_submit") {
      await seedResubmitRow(row, customer, scenarioOrdinal);
    } else {
      await seedRow(row, customer, scenarioOrdinal);
    }
    const salesRow = await query(
      `SELECT q.quotation_code
       FROM quotations q
       WHERE q.created_by = $1
       ORDER BY q.created_at DESC NULLS LAST, q.quotation_code DESC
       LIMIT 1`,
      [CREATED_BY]
    );
    const latest = salesRow.rows[0];
    console.log(
      `Seeded ${row.scenarioId} (${row.cycleType}) → ${row.workflowStatus} | ${latest.quotation_code}`
    );
  }

  await runWithRequestContext(ACTOR, (txn) => [
    txn.query(
      `UPDATE quotation_attachments
       SET file_size_bytes = file_size_bytes + 1024
       WHERE quotation_code = (
         SELECT quotation_code
         FROM quotations
         WHERE created_by = $1
         ORDER BY created_at, quotation_code
         LIMIT 1
       )
         AND line_number = 1
         AND section = 'sales'::attachment_section_enum
         AND attachment = 'yeu-cau-khach.pdf'`,
      [CREATED_BY]
    ),
  ]);

  await runWithRequestContext(ACTOR, (txn) => [txn.query(SYNC_QUOTATION_CODE_DAILY)]);

  const attachmentGap = await query(
    `SELECT count(*)::int AS n
     FROM quotation_attachments a
     INNER JOIN quotations q ON q.quotation_code = a.quotation_code
     WHERE q.created_by = $1
       AND NOT EXISTS (
         SELECT 1
         FROM quotation_attachments_snapshot s
         WHERE s.quotation_code = a.quotation_code
           AND s.line_number = a.line_number
           AND s.section = a.section
           AND s.attachment = a.attachment
           AND s.version = 1
       )`,
    [CREATED_BY]
  );
  if (Number(attachmentGap.rows[0].n) > 0) {
    throw new Error(
      `Seed attachment snapshot failed: ${attachmentGap.rows[0].n} file(s) missing version 1.`
    );
  }
  const attachmentV2 = await query(
    `SELECT count(*)::int AS n
     FROM quotation_attachments_snapshot s
     INNER JOIN quotations q ON q.quotation_code = s.quotation_code
     WHERE q.created_by = $1 AND s.version = 2`,
    [CREATED_BY]
  );
  if (Number(attachmentV2.rows[0].n) !== 1) {
    throw new Error(
      `Seed attachment snapshot failed: expected 1 version-2 row, got ${attachmentV2.rows[0].n}.`
    );
  }

  const invalid = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     INNER JOIN quotations q ON q.quotation_code = li.quotation_code
     LEFT JOIN quotation_line_items_sales s
       ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
     WHERE q.created_by = $1
       AND (
         s.quotation_code IS NULL
         OR trim(coalesce(s.box_category, '')) = ''
         OR trim(coalesce(s.box_style, '')) = ''
         OR trim(coalesce(s.delivery_location, '')) = ''
         OR trim(coalesce(s.outer_coating, '')) = ''
         OR trim(coalesce(s.paper_structure_1, '')) = ''
       )`,
    [CREATED_BY]
  );
  if (Number(invalid.rows[0].n) > 0) {
    throw new Error(`Seed BM02 lines failed post-check: ${invalid.rows[0].n} row(s) missing required Sales fields.`);
  }

  const summaryGap = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     INNER JOIN quotations q ON q.quotation_code = li.quotation_code
     WHERE q.created_by = $1
       AND (li.code IS NULL OR li.quantity IS NULL OR li.layer_count IS NULL)`,
    [CREATED_BY]
  );
  if (Number(summaryGap.rows[0].n) > 0) {
    throw new Error(`Seed line summary (033/034) failed: ${summaryGap.rows[0].n} row(s) missing code/qty/layer.`);
  }

  const headerGap = await query(
    `SELECT count(*)::int AS n
     FROM quotations
     WHERE created_by = $1
       AND (
         customer_code IS NULL
         OR customer_name IS NULL
         OR contact_full_name IS NULL
       )`,
    [CREATED_BY]
  );
  if (Number(headerGap.rows[0].n) > 0) {
    throw new Error(`Seed quotation header display (033) failed: ${headerGap.rows[0].n} row(s) missing customer/contact names.`);
  }

  const salesExpandGap = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     INNER JOIN quotations q ON q.quotation_code = li.quotation_code
     LEFT JOIN quotation_line_items_sales s
       ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
     WHERE q.created_by = $1 AND s.quotation_code IS NULL`,
    [CREATED_BY]
  );
  if (Number(salesExpandGap.rows[0].n) > 0) {
    throw new Error(`Seed sales expand (035) failed: ${salesExpandGap.rows[0].n} line(s) missing quotation_line_items_sales.`);
  }

  const qaExpandGap = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     INNER JOIN quotations q ON q.quotation_code = li.quotation_code
     LEFT JOIN quotation_line_items_qa qa
       ON qa.quotation_code = li.quotation_code AND qa.line_number = li.line_number
     WHERE q.created_by = $1 AND qa.quotation_code IS NULL`,
    [CREATED_BY]
  );
  if (Number(qaExpandGap.rows[0].n) > 0) {
    throw new Error(
      `Seed QA expand (037) failed: ${qaExpandGap.rows[0].n} line(s) missing quotation_line_items_qa.`
    );
  }

  const rndExpandGap = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     INNER JOIN quotations q ON q.quotation_code = li.quotation_code
     LEFT JOIN quotation_line_items_rnd rnd
       ON rnd.quotation_code = li.quotation_code AND rnd.line_number = li.line_number
     WHERE q.created_by = $1 AND rnd.quotation_code IS NULL`,
    [CREATED_BY]
  );
  if (Number(rndExpandGap.rows[0].n) > 0) {
    throw new Error(
      `Seed RND expand (037) failed: ${rndExpandGap.rows[0].n} line(s) missing quotation_line_items_rnd.`
    );
  }

  const quotationsWithoutLines = await query(
    `SELECT count(*)::int AS n
     FROM quotations q
     WHERE NOT EXISTS (
       SELECT 1 FROM quotation_line_items li WHERE li.quotation_code = q.quotation_code
     )`
  );
  const linesWithoutSales = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     LEFT JOIN quotation_line_items_sales s
       ON s.quotation_code = li.quotation_code AND s.line_number = li.line_number
     WHERE s.quotation_code IS NULL`
  );
  if (Number(quotationsWithoutLines.rows[0].n) > 0) {
    throw new Error(
      `DB integrity: ${quotationsWithoutLines.rows[0].n} quotation(s) have no quotation_line_items.`
    );
  }
  if (Number(linesWithoutSales.rows[0].n) > 0) {
    throw new Error(
      `DB integrity: ${linesWithoutSales.rows[0].n} line(s) missing quotation_line_items_sales.`
    );
  }

  const linesWithoutQa = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     LEFT JOIN quotation_line_items_qa qa
       ON qa.quotation_code = li.quotation_code AND qa.line_number = li.line_number
     WHERE qa.quotation_code IS NULL`
  );
  const linesWithoutRnd = await query(
    `SELECT count(*)::int AS n
     FROM quotation_line_items li
     LEFT JOIN quotation_line_items_rnd rnd
       ON rnd.quotation_code = li.quotation_code AND rnd.line_number = li.line_number
     WHERE rnd.quotation_code IS NULL`
  );
  if (Number(linesWithoutQa.rows[0].n) > 0) {
    throw new Error(
      `DB integrity: ${linesWithoutQa.rows[0].n} line(s) missing quotation_line_items_qa.`
    );
  }
  if (Number(linesWithoutRnd.rows[0].n) > 0) {
    throw new Error(
      `DB integrity: ${linesWithoutRnd.rows[0].n} line(s) missing quotation_line_items_rnd.`
    );
  }

  console.log(`Seeded ${rows.length} dev quotations (${CREATED_BY}).`);
}

async function removeSeed() {
  const ids = await query(`SELECT quotation_code FROM quotations WHERE created_by = $1`, [CREATED_BY]);
  if (ids.rows.length === 0) {
    console.log("No quotation dev seed rows to remove.");
    return;
  }

  const codeSubquery = `SELECT quotation_code FROM quotations WHERE created_by = $1`;

  await runWithRequestContext(ACTOR, (txn) => [
    txn.query(
      `ALTER TABLE public.quotation_workflow_events DISABLE TRIGGER quotation_workflow_events_reject_mutation`
    ),
    txn.query(
      `ALTER TABLE public.quotation_revisions DISABLE TRIGGER quotation_revisions_reject_mutation`
    ),
    txn.query(`DELETE FROM quotation_workflow_events WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_revisions WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(
      `DELETE FROM quotation_attachments_snapshot WHERE quotation_code IN (${codeSubquery})`,
      [CREATED_BY]
    ),
    txn.query(`DELETE FROM quotation_attachments WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_tasks WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_customer_snapshots WHERE quotation_code IN (${codeSubquery})`, [
      CREATED_BY,
    ]),
    txn.query(`DELETE FROM quotation_line_items_qa WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_line_items_rnd_print_plates WHERE quotation_code IN (${codeSubquery})`, [
      CREATED_BY,
    ]),
    txn.query(`DELETE FROM quotation_line_items_rnd WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_line_director WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_line_execution WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_line_items_sales WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_line_items WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_sales_data WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_development_minutes WHERE quotation_code IN (${codeSubquery})`, [
      CREATED_BY,
    ]),
    txn.query(`DELETE FROM quotation_executor_intake WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotation_executor_consolidation WHERE quotation_code IN (${codeSubquery})`, [
      CREATED_BY,
    ]),
    txn.query(`DELETE FROM quotation_accounting_data WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(
      `UPDATE quotations SET
         current_cycle_id = NULL,
         customer_snapshot_id = NULL,
         contact_snapshot_id = NULL,
         cloned_from_snapshot_id = NULL
       WHERE created_by = $1 AND workflow_status = 'draft'`,
      [CREATED_BY]
    ),
    txn.query(
      `UPDATE quotations q SET
         customer_id = ci.source_customer_id,
         contact_id = cci.source_contact_id,
         customer_snapshot_id = NULL,
         contact_snapshot_id = NULL,
         cloned_from_snapshot_id = NULL,
         workflow_status = 'draft',
         cancelled_at = NULL,
         cancelled_by = NULL,
         current_cycle_id = NULL
       FROM quotation_customer_images ci, quotation_contact_images cci
       WHERE q.created_by = $1
         AND q.customer_snapshot_id = ci.id
         AND q.contact_snapshot_id = cci.id`,
      [CREATED_BY]
    ),
    txn.query(`DELETE FROM workflow_cycles WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotations_snapshot WHERE quotation_code IN (${codeSubquery})`, [CREATED_BY]),
    txn.query(`DELETE FROM quotations WHERE created_by = $1`, [CREATED_BY]),
    txn.query(
      `ALTER TABLE public.quotation_workflow_events ENABLE TRIGGER quotation_workflow_events_reject_mutation`
    ),
    txn.query(
      `ALTER TABLE public.quotation_revisions ENABLE TRIGGER quotation_revisions_reject_mutation`
    ),
    txn.query(SYNC_QUOTATION_CODE_DAILY),
  ]);
  console.log(`Removed quotation dev seed (${CREATED_BY}).`);
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    fail("seed:quotations:dev must not run when NODE_ENV=production.");
  }
  const checkOnly = process.argv.includes("--check");
  const down = process.argv.includes("--down");
  try {
    const rows = down ? null : loadRows();
    if (checkOnly) {
      console.log(`Validated ${rows.length} quotations from quotations.tsv.`);
      return;
    }
    if (!process.env.DATABASE_URL?.trim()) {
      fail("DATABASE_URL is not configured. Run migrate + seed:dev, then seed:quotations:dev.");
    }
    if (down) await removeSeed();
    else await seedAll(rows);
  } catch (error) {
    const message = error?.message ? error.message : String(error);
    fail(message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]"));
  }
}

if (require.main === module) {
  main();
}

module.exports = { loadRows };
