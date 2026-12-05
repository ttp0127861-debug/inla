const WORKFLOW_STATUSES = [
  "draft",
  "cancelled",
  "qa_rnd_review",
  "executor_consolidation",
  "director_review",
  "approved",
  "rejected",
];
const BUSINESS_OUTCOMES = ["not_updated", "sent_to_customer", "won", "lost"];
const CYCLE_TYPES = ["new", "re_submit"];
const TASK_TYPES = [
  "qa_review",
  "rnd_review",
  "executor_consolidation",
  "director_review",
];
const ATTACHMENT_SECTIONS = [
  "sales",
  "qa",
  "rnd",
  "executor_intake",
  "executor_consolidation",
];
const {
  INK_COVERAGE_BANDS,
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
} = require("./bm02LineLiterals");
const DIRECTOR_DECISIONS = ["approved", "rejected"];
const SLA_ALERT_STATES = ["normal", "warning", "overdue"];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-\d{2,3}$/;
const CUSTOMER_CODE_RE = /^KH-\d{6,}$/;

/** Dung lượng tối đa mỗi tệp đính kèm, mọi loại (frontend `QUOTATION_ATTACHMENT_MAX_MB`). */
const ATTACHMENT_MAX_BYTES = 50 * 1024 * 1024;

const ATT_MIME = {
  image: ["image/jpeg", "image/png", "image/webp"],
  video: ["video/mp4", "video/quicktime", "video/webm"],
  doc: [
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ],
};
const ATT_EXT = {
  image: ["jpg", "jpeg", "png", "webp"],
  video: ["mp4", "mov", "webm"],
  doc: ["pdf", "doc", "docx", "xls", "xlsx"],
};

function invalid(field) {
  const error = new Error(`Invalid ${field}.`);
  error.name = "ValidationError";
  return error;
}

function cleanText(value, maxLen) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  if (!text || text.length > maxLen || /[\u0000-\u001F]/.test(text)) return null;
  return text;
}

function cleanOptionalText(value, maxLen) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return cleanText(value, maxLen);
}

function cleanUuid(value) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim().toLowerCase();
  return UUID_RE.test(text) ? text : null;
}

function cleanEnum(value, allowed) {
  if (value === undefined || value === null || value === "") return undefined;
  return allowed.includes(value) ? value : null;
}

function cleanInt(value, min = null) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = parseInt(String(value), 10);
  if (!Number.isFinite(n)) return null;
  if (min != null && n < min) return null;
  return n;
}

function cleanDecimal(value, min = null) {
  if (value === undefined || value === null || value === "") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (min != null && n < min) return null;
  return n;
}

function cleanBool(value) {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "boolean") return value;
  if (value === true || value === "true" || value === 1 || value === "1") return true;
  if (value === false || value === "false" || value === 0 || value === "0") return false;
  return null;
}

function parseConsolidationLineItemPatch(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw invalid(`lineItems[${index}]`);
  }
  const id = cleanUuid(item.id);
  const lineNumber = cleanInt(item.lineNumber, 1);
  if (item.id !== undefined && item.id !== null && item.id !== "" && !id) {
    throw invalid(`lineItems[${index}].id`);
  }
  if (item.lineNumber !== undefined && lineNumber === null) {
    throw invalid(`lineItems[${index}].lineNumber`);
  }
  if (!id && lineNumber === undefined) {
    throw invalid(`lineItems[${index}]`);
  }
  const unitPrice =
    item.unitPrice === undefined ? undefined : cleanDecimal(item.unitPrice, 0);
  if (item.unitPrice !== undefined && unitPrice === null) {
    throw invalid(`lineItems[${index}].unitPrice`);
  }
  return {
    id,
    lineNumber,
    unitPrice,
    lineRemark: cleanOptionalText(item.lineRemark, 4000),
  };
}

const DRAFT_MAX_LINES = 200;
const DRAFT_MAX_ATTACHMENTS = 5;
const DRAFT_FILE_NAME_FORBIDDEN = /[\/\\?#%*:|"<>]/;

/** Storage fileName rule (s3-storage-access § Storage key conventions). Server never rewrites names. */
function isValidStorageFileName(name) {
  if (typeof name !== "string") return false;
  if (name.length < 1 || name.length > 120) return false;
  if (name !== name.normalize("NFC")) return false;
  if (/\s/.test(name)) return false;
  if (DRAFT_FILE_NAME_FORBIDDEN.test(name)) return false;
  if (/[\u0000-\u001F\u007F-\u009F]/.test(name)) return false;
  if (name.includes("--")) return false;
  if (name === "." || name === ".." || name.startsWith(".")) return false;
  const dot = name.lastIndexOf(".");
  if (dot < 1 || dot === name.length - 1) return false;
  const ext = name.slice(dot + 1);
  return ext === ext.toLowerCase();
}

/*
 * Lưu nháp (POST /quotations, PUT /quotations/{code}) — rule product owner 2026-12-05:
 * KHÔNG rule dữ liệu nào chặn lưu nháp (không độ đầy đủ, rule nghiệp vụ, khoảng giá trị, độ dài, tập giá trị,
 * cặp cờ, «ít nhất một dòng»). Ngoại lệ duy nhất: customerId + contactId (danh tính của nháp).
 * Chỉ giữ giới hạn hợp đồng/bảo mật: body là object, id UUID, lineNumber nguyên ≥ 1 và duy nhất, ≤ 200 dòng,
 * file đính kèm, và sai KIỂU (vd. chữ cho trường số) → 400 vì không lưu được vào kiểu cột.
 * Các rule giá trị do submit kiểm (`lineItems.validateSalesLineRow`, trigger DB 043) — không nhầm hai luồng.
 */
const isBlankDraft = (v) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

/** Optional value: blank -> null; sai kiểu cột -> ValidationError. */
function draftOpt(value, field, cleaner) {
  if (isBlankDraft(value)) return null;
  const r = cleaner(value);
  if (r === null || r === undefined) throw invalid(field);
  return r;
}

/** Cột `int`: số nguyên JSON hoặc chuỗi số nguyên; mọi giá trị (0, âm, lớn) được lưu nguyên. */
function draftInt(value) {
  if (typeof value === "number") return Number.isInteger(value) ? value : null;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

/** Cột `numeric`: số hữu hạn hoặc chuỗi số; không kiểm khoảng. */
function draftDecimal(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = Number(value.trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Cột `text`: chuỗi (hoặc số) bất kỳ độ dài, kể cả xuống dòng; chỉ từ chối NUL vì Postgres text không chứa được. */
function draftText(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  if (text.includes("\u0000")) return null;
  return text;
}

const DRAFT_LINE_HEADER_FIELDS = {
  itemName: draftText,
  fgCode: draftText,
  fluteType: draftText,
  layerCount: draftInt,
  quantity: draftInt,
  quantityUnit: draftText,
  productionVolume: draftInt,
  productionVolumeUnit: draftText,
  innerLengthMm: draftDecimal,
  innerWidthMm: draftDecimal,
  innerHeightMm: draftDecimal,
  outerLengthMm: draftDecimal,
  outerWidthMm: draftDecimal,
  outerHeightMm: draftDecimal,
};

const DRAFT_LINE_SALES_FIELDS = {
  unitsPerBundle: draftInt,
  bundlesPerPallet: draftInt,
  productWeightG: draftInt,
  printColorCount: draftInt,
  // Cột kiểu enum Postgres (`ink_coverage_band_enum`): giá trị ngoài enum không lưu được → lỗi kiểu (400).
  inkCoverageBand: (v) => cleanEnum(v, INK_COVERAGE_BANDS),
  moistureResistance: draftText,
  moistureResistanceTc: draftDecimal,
  laminationKind: draftText,
  boxCategory: draftText,
  boxStyle: draftText,
  paperStructure1: draftText,
  paperStructure2: draftText,
  paperStructure3: draftText,
  paperStructure4: draftText,
  paperStructure5: draftText,
  paperStructure6: draftText,
  paperStructure7: draftText,
  laminationSpec: draftText,
  outerCoating: draftText,
  outerCoatingSpec: draftText,
  deliveryLocation: draftText,
  burstWithDriverNote: draftText,
  compressionStrengthNote: draftText,
  salesLineNote: draftText,
};
const DRAFT_LINE_BOOL_FIELDS = [
  "palletStackStrapped",
  "palletStackUnstrapped",
  "palletColumnStrap",
  "shrinkWrap",
  "noShrinkWrap",
];

function parseDraftAttachments(value, index) {
  const field = `lineItems[${index}].attachments`;
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > DRAFT_MAX_ATTACHMENTS) throw invalid(field);
  const seen = new Set();
  return value.map((a) => {
    if (!a || typeof a !== "object" || Array.isArray(a)) throw invalid(field);
    const { fileName, mimeType, size } = a;
    if (!isValidStorageFileName(fileName)) throw invalid(field);
    if (typeof mimeType !== "string" || !mimeType.trim()) throw invalid(field);
    if (!Number.isInteger(size) || size < 1) throw invalid(field);
    if (seen.has(fileName)) throw invalid(field);
    seen.add(fileName);
    validateAttachmentFile(fileName, mimeType, size);
    return { fileName, mimeType, size };
  });
}

function parseDraftLine(item, index, seenNumbers) {
  const at = `lineItems[${index}]`;
  if (!item || typeof item !== "object" || Array.isArray(item)) throw invalid(at);
  const lineNumber = item.lineNumber;
  if (!Number.isInteger(lineNumber) || lineNumber < 1) {
    // accept numeric strings of digits too
    const n = typeof lineNumber === "string" && /^\d+$/.test(lineNumber.trim()) ? Number(lineNumber) : NaN;
    if (!Number.isInteger(n) || n < 1) throw invalid(`${at}.lineNumber`);
  }
  const num = Number(lineNumber);
  if (seenNumbers.has(num)) throw invalid(`${at}.lineNumber`);
  seenNumbers.add(num);

  const header = {};
  for (const [k, fn] of Object.entries(DRAFT_LINE_HEADER_FIELDS)) {
    header[k] = draftOpt(item[k], `${at}.${k}`, fn);
  }

  let includesSalesDetail = true;
  if (item.includesSalesDetail !== undefined) {
    if (typeof item.includesSalesDetail !== "boolean") throw invalid(`${at}.includesSalesDetail`);
    includesSalesDetail = item.includesSalesDetail;
  }

  let sales;
  if (includesSalesDetail) {
    sales = {};
    for (const [k, fn] of Object.entries(DRAFT_LINE_SALES_FIELDS)) {
      sales[k] = draftOpt(item[k], `${at}.${k}`, fn);
    }
    for (const k of DRAFT_LINE_BOOL_FIELDS) {
      sales[k] = draftOpt(item[k], `${at}.${k}`, cleanBool) ?? false;
    }
    // Chuẩn hóa (không chặn): trường phụ thuộc bị xóa khi lựa chọn cha là «không».
    if (sales.moistureResistance == null || sales.moistureResistance === MOISTURE_RESISTANCE_NONE) {
      sales.moistureResistanceTc = null;
    }
    if (sales.laminationKind == null || sales.laminationKind === LAMINATION_KIND_NONE) {
      sales.laminationSpec = null;
    }
    if (!sales.printColorCount) sales.inkCoverageBand = null;
  }

  const attachments = parseDraftAttachments(item.attachments, index);
  return { lineNumber: num, header, includesSalesDetail, sales, attachments };
}

const DRAFT_HEADER_TEXT_FIELDS = [
  "printingDescription",
  "deliveryLocation",
  "desiredDeliveryTime",
  "salesNote",
  "additionalRequirements",
];

/**
 * Body for POST /quotations and PUT /quotations/{code} (Lưu nháp). Không rule dữ liệu nào chặn lưu
 * (xem chú thích trên `draftOpt`); bắt buộc duy nhất là customerId + contactId.
 */
function parseDraftSave(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("body");
  const customerId = cleanUuid(body.customerId);
  if (!customerId) throw invalid("customerId");
  const contactId = cleanUuid(body.contactId);
  if (!contactId) throw invalid("contactId");

  const header = {};
  for (const k of DRAFT_HEADER_TEXT_FIELDS) {
    header[k] = body[k] === undefined ? undefined : draftOpt(body[k], k, draftText);
  }

  if (!Array.isArray(body.lineItems) || body.lineItems.length > DRAFT_MAX_LINES) throw invalid("lineItems");
  const seen = new Set();
  const lineItems = body.lineItems.map((item, i) => parseDraftLine(item, i, seen));
  // Chỉ POST dùng: gửi lại cùng UUID → trả nháp đã tạo (chống trùng khi client mất phản hồi).
  const clientRequestId = cleanUuid(body.clientRequestId);
  if (clientRequestId === null) throw invalid("clientRequestId");
  return { customerId, contactId, header, lineItems, clientRequestId };
}

function parseTaskInboxFilters(query) {
  const slaAlertState = cleanEnum(query?.slaAlertState, SLA_ALERT_STATES);
  if (query?.slaAlertState && !slaAlertState) throw invalid("slaAlertState");
  return { slaAlertState };
}

function parseListFilters(query) {
  const q = query?.q ? String(query.q).trim().slice(0, 200) : undefined;
  const workflowStatus = cleanEnum(query?.workflowStatus, WORKFLOW_STATUSES);
  const businessOutcome = cleanEnum(query?.businessOutcome, BUSINESS_OUTCOMES);
  if (query?.workflowStatus && !workflowStatus) throw invalid("workflowStatus");
  if (query?.businessOutcome && !businessOutcome) throw invalid("businessOutcome");
  if (query?.cycleType) throw invalid("cycleType");
  return { q: q || undefined, workflowStatus, businessOutcome };
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isoDateOnly(date) {
  return date.toISOString().slice(0, 10);
}

/** OQ-RPT-02: default reporting window = last 30 calendar days (UTC). */
function defaultReportDateRange() {
  const toDate = new Date();
  const fromDate = new Date();
  fromDate.setUTCDate(fromDate.getUTCDate() - 30);
  return { fromDate: isoDateOnly(fromDate), toDate: isoDateOnly(toDate) };
}

function parseIsoDateField(value, field) {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  if (!ISO_DATE_RE.test(text)) throw invalid(field);
  const parsed = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || isoDateOnly(parsed) !== text) throw invalid(field);
  return text;
}

function parseReportFilters(query) {
  const defaults = defaultReportDateRange();
  const fromDate = parseIsoDateField(query?.fromDate, "fromDate") ?? defaults.fromDate;
  const toDate = parseIsoDateField(query?.toDate, "toDate") ?? defaults.toDate;
  if (fromDate > toDate) throw invalid("dateRange");

  const department = cleanEnum(query?.department, TASK_TYPES);
  if (query?.department && query.department !== "all" && !department) throw invalid("department");
  return {
    fromDate,
    toDate,
    department: department || undefined,
  };
}

function parseQuotationCodeParam(code) {
  const cleaned = String(code).trim();
  if (!QUOTATION_CODE_RE.test(cleaned)) throw invalid("code");
  return cleaned;
}

function parseLineNumberPathParam(raw) {
  const n = cleanInt(raw, 1);
  if (n === null) throw invalid("lineNumber");
  return n;
}

function parseCustomerCodeParam(code) {
  const cleaned = String(code).trim();
  if (!CUSTOMER_CODE_RE.test(cleaned)) throw invalid("customerCode");
  return cleaned;
}

function parseTaskTypeParam(taskType) {
  const t = cleanEnum(taskType, TASK_TYPES);
  if (!t) throw invalid("taskType");
  return t;
}

function parseResubmitSubmit(body) {
  const resubmitReason = cleanText(body.resubmitReason, 2000);
  if (!resubmitReason) throw invalid("resubmitReason");
  return { resubmitReason };
}

function parseClone(body) {
  if (!body || body.copyAttachmentIds === undefined) {
    return { copyAttachmentIds: [] };
  }
  if (!Array.isArray(body.copyAttachmentIds)) {
    throw invalid("copyAttachmentIds");
  }
  const copyAttachmentIds = body.copyAttachmentIds.map((id) => cleanUuid(id)).filter(Boolean);
  if (copyAttachmentIds.length !== body.copyAttachmentIds.length) {
    throw invalid("copyAttachmentIds");
  }
  return { copyAttachmentIds };
}

function parseBusinessOutcome(body) {
  const businessOutcome = cleanEnum(body.businessOutcome, BUSINESS_OUTCOMES);
  if (!businessOutcome) throw invalid("businessOutcome");
  return { businessOutcome };
}

function parseDirectorLineDecision(item, index) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw invalid(`lines[${index}]`);
  }
  const lineNumber = cleanInt(item.lineNumber, 1);
  const decision = cleanEnum(item.decision, DIRECTOR_DECISIONS);
  const approvalNote = cleanOptionalText(item.approvalNote, 2000);
  const rejectionReason = cleanOptionalText(item.rejectionReason, 2000);
  if (!lineNumber) throw invalid(`lines[${index}].lineNumber`);
  if (!decision) throw invalid(`lines[${index}].decision`);
  if (decision === "rejected" && !rejectionReason) throw invalid(`lines[${index}].rejectionReason`);
  return { lineNumber, decision, approvalNote, rejectionReason };
}

function parseDirectorDecision(body) {
  if (!Array.isArray(body.lines) || body.lines.length === 0) throw invalid("lines");
  const lines = body.lines.map((item, index) => parseDirectorLineDecision(item, index));
  return { lines };
}

function parseAttachmentUploadFields(body) {
  const fileName = cleanText(body.fileName, 255);
  const mimeType = cleanText(body.mimeType, 100);
  const section = cleanEnum(body.section, ATTACHMENT_SECTIONS);
  const lineNumber = cleanInt(body.lineNumber, 1);
  const size = cleanInt(body.size, 1);
  if (!fileName) throw invalid("fileName");
  if (fileName.includes("/") || fileName.includes("\\")) throw invalid("fileName");
  if (!mimeType) throw invalid("mimeType");
  if (!section) throw invalid("section");
  if (!lineNumber) throw invalid("lineNumber");
  if (!size) throw invalid("size");
  validateAttachmentFile(fileName, mimeType, size);
  return { fileName, mimeType, section, lineNumber, size };
}

function parseConfirmAttachment(body) {
  const fields = parseAttachmentUploadFields(body);
  const storageKey = cleanText(body.storageKey, 500);
  if (!storageKey) throw invalid("storageKey");
  return { ...fields, storageKey };
}

function validateAttachmentFile(fileName, mimeType, sizeBytes) {
  const ext = fileName.includes(".") ? fileName.split(".").pop().toLowerCase() : "";
  let category = null;
  if (ATT_EXT.image.includes(ext) && ATT_MIME.image.includes(mimeType)) category = "image";
  else if (ATT_EXT.video.includes(ext) && ATT_MIME.video.includes(mimeType)) category = "video";
  else if (ATT_EXT.doc.includes(ext) && ATT_MIME.doc.includes(mimeType)) category = "doc";
  if (!category) {
    const error = new Error("Unsupported file type or MIME.");
    error.name = "ValidationError";
    throw error;
  }
  if (sizeBytes > ATTACHMENT_MAX_BYTES) {
    const error = new Error("File exceeds size limit for its type.");
    error.name = "ValidationError";
    throw error;
  }
}

function isIsoDate(value) {
  if (value == null) return false;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  return Number.isFinite(Date.parse(text));
}

function cleanOptionalIsoDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (!isIsoDate(value)) throw invalid("meetingDate");
  return String(value).trim();
}

function parseDevelopmentMinutesPayload(body) {
  const meetingPlace = cleanOptionalText(body.meetingPlace, 500);
  const meetingDate = cleanOptionalIsoDate(body.meetingDate);
  if (body.payload === undefined) {
    return { meetingPlace, meetingDate, payload: undefined };
  }
  if (body.payload === null || typeof body.payload !== "object" || Array.isArray(body.payload)) {
    throw invalid("payload");
  }
  const p = body.payload;
  const payload = {};

  if (p.participants !== undefined) {
    if (!Array.isArray(p.participants)) throw invalid("participants");
    payload.participants = p.participants.map((item, index) => {
      if (!item || typeof item !== "object") throw invalid(`participants[${index}]`);
      const seq = cleanInt(item.seq, 1);
      const fullName = cleanText(item.fullName, 200);
      const department = cleanText(item.department, 200);
      if (!seq) throw invalid(`participants[${index}].seq`);
      if (!fullName) throw invalid(`participants[${index}].fullName`);
      if (!department) throw invalid(`participants[${index}].department`);
      return {
        seq,
        fullName,
        department,
        jobTitle: cleanOptionalText(item.jobTitle, 200),
      };
    });
  }

  if (p.printPlates !== undefined) {
    if (!Array.isArray(p.printPlates)) throw invalid("printPlates");
    payload.printPlates = p.printPlates.map((item, index) => {
      if (!item || typeof item !== "object") throw invalid(`printPlates[${index}]`);
      const plateNo = cleanInt(item.plateNo, 1);
      if (!plateNo || plateNo > 7) throw invalid(`printPlates[${index}].plateNo`);
      return {
        plateNo,
        colorSystem: cleanOptionalText(item.colorSystem, 200),
        formulaComposition: cleanOptionalText(item.formulaComposition, 500),
        quota: cleanOptionalText(item.quota, 200),
        trame: cleanOptionalText(item.trame, 200),
        anilox: cleanOptionalText(item.anilox, 200),
      };
    });
  }

  const textFields = [
    ["designNotes", 4000],
    ["sampleBoxNotes", 4000],
    ["finishDieCut", 500],
    ["finishGlue", 500],
    ["finishStaple", 500],
    ["uvCoating", 500],
    ["bundlingMethod", 4000],
    ["palletNotes", 4000],
    ["shippingNotes", 4000],
    ["otherNotes", 4000],
    ["meetingConclusion", 4000],
    ["fluteKind", 200],
    ["creasing", 200],
    ["sheetSize", 500],
    ["fluteOther", 500],
    ["filmLamination", 500],
  ];
  for (const [key, maxLen] of textFields) {
    if (p[key] !== undefined) payload[key] = cleanOptionalText(p[key], maxLen);
  }

  const topLevelPayloadKeys = ["fluteKind", "creasing", "sheetSize", "fluteOther", "filmLamination"];
  for (const key of topLevelPayloadKeys) {
    if (body[key] !== undefined) payload[key] = cleanOptionalText(body[key], 500);
  }

  return { meetingPlace, meetingDate, payload };
}

function parseQaPayload(body) {
  if (!body || typeof body !== "object") throw invalid("body");
  if (body.qaLineData === undefined) throw invalid("qaLineData");
  if (!Array.isArray(body.qaLineData)) throw invalid("qaLineData");
  return { qaLineData: body.qaLineData };
}

function parseRndPayload(body) {
  if (!body || typeof body !== "object") throw invalid("body");
  if (body.rndLineData === undefined) throw invalid("rndLineData");
  if (!Array.isArray(body.rndLineData)) throw invalid("rndLineData");
  return { rndLineData: body.rndLineData };
}

function parseQaLineItemBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("body");
  if (body.lineNumber === undefined) throw invalid("lineNumber");
  return body;
}

function parseRndLineItemBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("body");
  if (body.lineNumber === undefined) throw invalid("lineNumber");
  return body;
}

function parseExecutorIntake(body) {
  return { intakeNote: cleanOptionalText(body.intakeNote, 4000) };
}

function parseExecutorConsolidation(body) {
  let lineItems;
  if (body.lineItems !== undefined) {
    if (!Array.isArray(body.lineItems)) throw invalid("lineItems");
    lineItems = body.lineItems.map((item, index) => parseConsolidationLineItemPatch(item, index));
  }
  return {
    deliveryTerms: cleanOptionalText(body.deliveryTerms, 500),
    consolidationNote: cleanOptionalText(body.consolidationNote, 4000),
    paymentTerms: cleanOptionalText(body.paymentTerms, 500),
    vatRate: cleanDecimal(body.vatRate, 0),
    finalQuotationValue: cleanDecimal(body.finalQuotationValue, 0),
    lineItems,
  };
}

module.exports = {
  parseDraftSave,
  isValidStorageFileName,
  parseListFilters,
  parseReportFilters,
  parseTaskInboxFilters,
  parseQuotationCodeParam,
  parseLineNumberPathParam,
  parseCustomerCodeParam,
  parseTaskTypeParam,
  parseResubmitSubmit,
  parseClone,
  parseBusinessOutcome,
  parseDirectorDecision,
  parseAttachmentUploadFields,
  parseConfirmAttachment,
  parseQaPayload,
  parseRndPayload,
  parseQaLineItemBody,
  parseRndLineItemBody,
  parseDevelopmentMinutesPayload,
  parseExecutorIntake,
  parseExecutorConsolidation,
  TASK_TYPES,
  ATTACHMENT_SECTIONS,
};
