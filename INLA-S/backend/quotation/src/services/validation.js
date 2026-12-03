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
const DIMENSION_TYPES = ["inner", "outer"];
const {
  INK_COVERAGE_BANDS,
  cleanMoistureResistance,
  cleanLaminationKind,
  cleanQuantityUnit,
  cleanProductionVolumeUnit,
  MOISTURE_RESISTANCE_NONE,
  LAMINATION_KIND_NONE,
} = require("./bm02LineLiterals");
const {
  dimensionTripletFull,
  dimensionTripletPartial,
  outerAtLeastTwo,
  legacyMirrorForDb,
} = require("./bm02Dimensions");
const { parseLineItemQuantityFields } = require("../lib/lineItemQuantity");
const DIRECTOR_DECISIONS = ["approved", "rejected"];
const SLA_ALERT_STATES = ["normal", "warning", "overdue"];

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUOTATION_CODE_RE = /^QUO-\d{6}-\d{3}-\d{2}$/;
const CUSTOMER_CODE_RE = /^KH-\d{6,}$/;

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

function cleanDecimalNoteString(value, maxLen = 2000) {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const text = String(value).trim();
  if (!text) return null;
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  if (text.length > maxLen) return null;
  return text;
}

function resolveLineItemDimensions(item, index) {
  let innerL = cleanDecimal(item.innerLengthMm, 0.0001);
  let innerW = cleanDecimal(item.innerWidthMm, 0.0001);
  let innerH = cleanDecimal(item.innerHeightMm, 0.0001);
  let outerL = cleanDecimal(item.outerLengthMm, 0.0001);
  let outerW = cleanDecimal(item.outerWidthMm, 0.0001);
  let outerH = cleanDecimal(item.outerHeightMm, 0.0001);

  if (item.lengthMm !== undefined || item.widthMm !== undefined || item.heightMm !== undefined) {
    if (innerL == null && item.lengthMm !== undefined) innerL = cleanDecimal(item.lengthMm, 0.0001);
    if (innerW == null && item.widthMm !== undefined) innerW = cleanDecimal(item.widthMm, 0.0001);
    if (innerH == null && item.heightMm !== undefined) innerH = cleanDecimal(item.heightMm, 0.0001);
  }

  if (dimensionTripletPartial(innerL, innerW, innerH)) {
    throw invalid(`lineItems[${index}].innerLengthMm`);
  }
  if (dimensionTripletPartial(outerL, outerW, outerH) && !outerAtLeastTwo(outerL, outerW, outerH)) {
    throw invalid(`lineItems[${index}].outerLengthMm`);
  }

  const innerFull = dimensionTripletFull(innerL, innerW, innerH);
  const outerTwo = outerAtLeastTwo(outerL, outerW, outerH);
  if (!innerFull && !outerTwo) {
    throw invalid(`lineItems[${index}]`);
  }

  const legacy = legacyMirrorForDb(innerFull, innerL, innerW, innerH, outerL, outerW, outerH);
  if (legacy.lengthMm == null || legacy.widthMm == null || legacy.heightMm == null) {
    throw invalid(`lineItems[${index}]`);
  }

  return {
    lengthMm: legacy.lengthMm,
    widthMm: legacy.widthMm,
    heightMm: legacy.heightMm,
    innerLengthMm: innerFull ? innerL : null,
    innerWidthMm: innerFull ? innerW : null,
    innerHeightMm: innerFull ? innerH : null,
    outerLengthMm: outerL != null && outerL > 0 ? outerL : null,
    outerWidthMm: outerW != null && outerW > 0 ? outerW : null,
    outerHeightMm: outerH != null && outerH > 0 ? outerH : null,
  };
}

function validatePackagingFlags(item, index) {
  if (item.palletStackStrapped === true && item.palletStackUnstrapped === true) {
    throw invalid(`lineItems[${index}].palletStack`);
  }
  if (item.shrinkWrap === true && item.noShrinkWrap === true) {
    throw invalid(`lineItems[${index}].shrinkWrap`);
  }
}

function parseSalesFields(body, { required = false } = {}) {
  const fields = {
    salesNote: cleanOptionalText(body.salesNote, 4000),
    boxType: cleanText(body.boxType, 200),
    lengthMm: cleanDecimal(body.lengthMm, required ? 0.0001 : null),
    widthMm: cleanDecimal(body.widthMm, required ? 0.0001 : null),
    heightMm: cleanDecimal(body.heightMm, required ? 0.0001 : null),
    dimensionType: cleanEnum(body.dimensionType, DIMENSION_TYPES),
    material: cleanText(body.material, 200),
    layerCount: cleanInt(body.layerCount, required ? 1 : 0),
    fluteType: cleanText(body.fluteType, 100),
    productLoadKg: cleanDecimal(body.productLoadKg, required ? 0.0001 : null),
    printingDescription: cleanText(body.printingDescription, 4000),
    printColorCount: cleanInt(body.printColorCount, 0),
    printSideCount: cleanInt(body.printSideCount, 0),
    quantityPieces: cleanInt(body.quantityPieces, required ? 1 : 0),
    deliveryLocation: cleanText(body.deliveryLocation, 500),
    desiredDeliveryTime: cleanText(body.desiredDeliveryTime, 200),
    additionalRequirements: cleanOptionalText(body.additionalRequirements, 4000),
  };
  if (required) {
    const req = [
      "boxType",
      "lengthMm",
      "widthMm",
      "heightMm",
      "dimensionType",
      "material",
      "layerCount",
      "fluteType",
      "productLoadKg",
      "printingDescription",
      "printColorCount",
      "printSideCount",
      "quantityPieces",
      "deliveryLocation",
      "desiredDeliveryTime",
    ];
    for (const key of req) {
      if (fields[key] === undefined || fields[key] === null) throw invalid(key);
    }
  }
  return fields;
}

function parseSalesLineItemInput(item, index, { required = false } = {}) {
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    throw invalid(`lineItems[${index}]`);
  }
  const lineNumber = cleanInt(item.lineNumber, 1) ?? index + 1;
  if (item.lineNumber !== undefined && lineNumber === null) throw invalid(`lineItems[${index}].lineNumber`);

  const itemName = cleanText(item.itemName, 500);
  const fluteType = cleanText(item.fluteType, 100);
  const layerCount = cleanInt(item.layerCount, 1);
  const quantity = cleanInt(item.quantity, 1);
  let quantityUnit;
  let productionVolume;
  let productionVolumeUnit;
  try {
    ({ quantityUnit, productionVolume, productionVolumeUnit } = parseLineItemQuantityFields(item, index, {
      cleanInt,
    }));
  } catch (e) {
    if (e.message?.startsWith("INVALID:")) {
      throw invalid(e.message.slice(8).replace(/:/g, "."));
    }
    throw e;
  }
  const dims = resolveLineItemDimensions(item, index);

  const palletStackStrapped = item.palletStackStrapped !== undefined ? cleanBool(item.palletStackStrapped) : undefined;
  const palletStackUnstrapped =
    item.palletStackUnstrapped !== undefined ? cleanBool(item.palletStackUnstrapped) : undefined;
  const shrinkWrap = item.shrinkWrap !== undefined ? cleanBool(item.shrinkWrap) : undefined;
  const noShrinkWrap = item.noShrinkWrap !== undefined ? cleanBool(item.noShrinkWrap) : undefined;
  if (palletStackStrapped === null) throw invalid(`lineItems[${index}].palletStackStrapped`);
  if (palletStackUnstrapped === null) throw invalid(`lineItems[${index}].palletStackUnstrapped`);
  if (shrinkWrap === null) throw invalid(`lineItems[${index}].shrinkWrap`);
  if (noShrinkWrap === null) throw invalid(`lineItems[${index}].noShrinkWrap`);

  const inkCoverageBand = cleanEnum(item.inkCoverageBand, INK_COVERAGE_BANDS);
  if (item.inkCoverageBand !== undefined && item.inkCoverageBand !== null && item.inkCoverageBand !== "" && !inkCoverageBand) {
    throw invalid(`lineItems[${index}].inkCoverageBand`);
  }

  const productWeightG = item.productWeightG !== undefined ? cleanInt(item.productWeightG, 1) : undefined;
  if (item.productWeightG !== undefined && item.productWeightG !== null && item.productWeightG !== "" && productWeightG === null) {
    throw invalid(`lineItems[${index}].productWeightG`);
  }
  let printColorCount = item.printColorCount !== undefined ? cleanInt(item.printColorCount, 0) : undefined;
  if (
    item.printColorCount !== undefined &&
    item.printColorCount !== null &&
    item.printColorCount !== "" &&
    printColorCount === null
  ) {
    throw invalid(`lineItems[${index}].printColorCount`);
  }
  if (printColorCount != null && printColorCount > 7) {
    throw invalid(`lineItems[${index}].printColorCount`);
  }
  const unitsPerBundle = item.unitsPerBundle !== undefined ? cleanInt(item.unitsPerBundle, 1) : undefined;
  if (item.unitsPerBundle !== undefined && item.unitsPerBundle !== null && item.unitsPerBundle !== "" && unitsPerBundle === null) {
    throw invalid(`lineItems[${index}].unitsPerBundle`);
  }
  const bundlesPerPallet = item.bundlesPerPallet !== undefined ? cleanInt(item.bundlesPerPallet, 1) : undefined;
  if (
    item.bundlesPerPallet !== undefined &&
    item.bundlesPerPallet !== null &&
    item.bundlesPerPallet !== "" &&
    bundlesPerPallet === null
  ) {
    throw invalid(`lineItems[${index}].bundlesPerPallet`);
  }

  const boxCategory = item.boxCategory !== undefined ? cleanText(item.boxCategory, 200) : undefined;
  if (item.boxCategory !== undefined && item.boxCategory !== null && item.boxCategory !== "" && boxCategory === null) {
    throw invalid(`lineItems[${index}].boxCategory`);
  }
  const boxStyle = item.boxStyle !== undefined ? cleanText(item.boxStyle, 200) : undefined;
  if (item.boxStyle !== undefined && item.boxStyle !== null && item.boxStyle !== "" && boxStyle === null) {
    throw invalid(`lineItems[${index}].boxStyle`);
  }

  const moistureResistanceRaw =
    item.moistureResistance !== undefined ? cleanMoistureResistance(item.moistureResistance) : undefined;
  if (
    item.moistureResistance !== undefined &&
    item.moistureResistance !== null &&
    item.moistureResistance !== "" &&
    moistureResistanceRaw === null
  ) {
    throw invalid(`lineItems[${index}].moistureResistance`);
  }

  let moistureResistanceTc =
    item.moistureResistanceTc !== undefined ? cleanInt(item.moistureResistanceTc, 1) : undefined;
  if (
    item.moistureResistanceTc !== undefined &&
    item.moistureResistanceTc !== null &&
    item.moistureResistanceTc !== "" &&
    moistureResistanceTc === null
  ) {
    throw invalid(`lineItems[${index}].moistureResistanceTc`);
  }

  const laminationInput = item.laminationKind ?? item.lamination;
  const laminationKindRaw =
    laminationInput !== undefined ? cleanLaminationKind(laminationInput) : undefined;
  if (
    laminationInput !== undefined &&
    laminationInput !== null &&
    String(laminationInput).trim() !== "" &&
    laminationKindRaw === null
  ) {
    throw invalid(`lineItems[${index}].laminationKind`);
  }

  const laminationSpecInput = item.laminationSpec ?? item.laminationTc;
  let laminationSpec = laminationSpecInput !== undefined ? cleanOptionalText(laminationSpecInput, 500) : undefined;
  if (
    laminationSpecInput !== undefined &&
    laminationSpecInput !== null &&
    String(laminationSpecInput).trim() !== "" &&
    laminationSpec === null
  ) {
    throw invalid(`lineItems[${index}].laminationSpec`);
  }

  const outerCoating = item.outerCoating !== undefined ? cleanText(item.outerCoating, 500) : undefined;
  if (
    item.outerCoating !== undefined &&
    item.outerCoating !== null &&
    item.outerCoating !== "" &&
    outerCoating === null
  ) {
    throw invalid(`lineItems[${index}].outerCoating`);
  }

  let burstWithDriverNote =
    item.burstWithDriverNote !== undefined ? cleanDecimalNoteString(item.burstWithDriverNote) : undefined;
  if (
    item.burstWithDriverNote !== undefined &&
    item.burstWithDriverNote !== null &&
    item.burstWithDriverNote !== "" &&
    burstWithDriverNote === null
  ) {
    throw invalid(`lineItems[${index}].burstWithDriverNote`);
  }
  let compressionStrengthNote =
    item.compressionStrengthNote !== undefined ? cleanDecimalNoteString(item.compressionStrengthNote) : undefined;
  if (
    item.compressionStrengthNote !== undefined &&
    item.compressionStrengthNote !== null &&
    item.compressionStrengthNote !== "" &&
    compressionStrengthNote === null
  ) {
    throw invalid(`lineItems[${index}].compressionStrengthNote`);
  }

  const moistureResistance =
    moistureResistanceRaw !== undefined ? moistureResistanceRaw : null;
  if (moistureResistance === MOISTURE_RESISTANCE_NONE || moistureResistance === null) {
    moistureResistanceTc = null;
  }

  const laminationKind = laminationKindRaw !== undefined ? laminationKindRaw : null;
  if (laminationKind === LAMINATION_KIND_NONE || laminationKind === null) {
    laminationSpec = null;
  }

  let resolvedInk = inkCoverageBand ?? null;
  const colorCount = printColorCount ?? 0;
  if (colorCount === 0) {
    resolvedInk = null;
  }

  let salesLineNote = cleanOptionalText(item.salesLineNote, 4000);
  if ((salesLineNote === undefined || salesLineNote === null) && item.lineRemark !== undefined) {
    salesLineNote = cleanOptionalText(item.lineRemark, 4000);
  }
  const lineRemarkOnly =
    item.salesLineNote !== undefined ? cleanOptionalText(item.lineRemark, 4000) : null;

  const draft = {
    lineNumber,
    itemCode: cleanOptionalText(item.itemCode, 100),
    fgCode: cleanOptionalText(item.fgCode, 100),
    sapCode: cleanOptionalText(item.sapCode, 100),
    itemName,
    fluteType,
    ...dims,
    layerCount,
    productWeightG: productWeightG ?? null,
    printColorCount: printColorCount ?? null,
    quantity,
    quantityUnit,
    productionVolume,
    productionVolumeUnit,
    deliveryLocation: cleanOptionalText(item.deliveryLocation, 500),
    salesLineNote: salesLineNote ?? null,
    burstWithDriverNote: burstWithDriverNote ?? null,
    burstWithoutDriverNote: cleanOptionalText(item.burstWithoutDriverNote, 2000),
    compressionStrengthNote: compressionStrengthNote ?? null,
    paperStructureNote: cleanOptionalText(item.paperStructureNote, 4000),
    unitsPerBundle: unitsPerBundle ?? null,
    bundlesPerPallet: bundlesPerPallet ?? null,
    palletStackStrapped: palletStackStrapped ?? null,
    palletStackUnstrapped: palletStackUnstrapped ?? null,
    shrinkWrap: shrinkWrap ?? null,
    noShrinkWrap: noShrinkWrap ?? null,
    inkCoverageBand: resolvedInk,
    boxCategory: boxCategory ?? null,
    boxStyle: boxStyle ?? null,
    moistureResistance,
    moistureResistanceTc: moistureResistanceTc ?? null,
    laminationKind,
    laminationSpec: laminationSpec ?? null,
    outerCoating: outerCoating ?? null,
    lineRemark: lineRemarkOnly,
  };

  validatePackagingFlags(
    {
      palletStackStrapped: draft.palletStackStrapped,
      palletStackUnstrapped: draft.palletStackUnstrapped,
      shrinkWrap: draft.shrinkWrap,
      noShrinkWrap: draft.noShrinkWrap,
    },
    index
  );

  if (required) {
    if (!draft.itemName) throw invalid(`lineItems[${index}].itemName`);
    if (!draft.fluteType) throw invalid(`lineItems[${index}].fluteType`);
    if (draft.layerCount == null) throw invalid(`lineItems[${index}].layerCount`);
    if (draft.quantity == null) throw invalid(`lineItems[${index}].quantity`);
  } else if (!draft.itemName || !draft.fluteType || draft.layerCount == null || draft.quantity == null) {
    throw invalid(`lineItems[${index}]`);
  }

  return draft;
}

/** Full replace of cycle line items on Sales draft PUT (see openapi). Empty array clears all lines. */
function parseLineItemsForDraft(items) {
  if (items === undefined) return undefined;
  if (!Array.isArray(items)) throw invalid("lineItems");
  return items.map((item, index) => parseSalesLineItemInput(item, index, { required: true }));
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

function parseUpdateQuotationDraft(body) {
  const customerId = body.customerId !== undefined ? cleanUuid(body.customerId) : undefined;
  let contactId;
  if (body.contactId !== undefined) {
    if (body.contactId === null) contactId = null;
    else {
      contactId = cleanUuid(body.contactId);
      if (!contactId) throw invalid("contactId");
    }
  }
  const sales = parseSalesFields(body, { required: false });
  const lineItems = body.lineItems !== undefined ? parseLineItemsForDraft(body.lineItems) : undefined;
  const hasSales = Object.values(sales).some((v) => v !== undefined);
  const hasLineItems = lineItems !== undefined;
  if (body.customerId !== undefined && !customerId) throw invalid("customerId");
  if (
    customerId === undefined &&
    contactId === undefined &&
    !hasSales &&
    !hasLineItems
  ) {
    throw invalid("body");
  }
  return { customerId, contactId, sales, lineItems };
}

function parseCreateQuotationDraft(body) {
  const customerId = cleanUuid(body?.customerId);
  if (!customerId) throw invalid("customerId");
  const contactId = cleanUuid(body?.contactId);
  if (!contactId) throw invalid("contactId");
  const sales = parseSalesFields(body, { required: false });
  const lineItems = body.lineItems !== undefined ? parseLineItemsForDraft(body.lineItems) : [];
  return { customerId, contactId, sales, lineItems };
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

const isBlank = (v) => v === undefined || v === null || v === "";

/** Optional value: blank -> null; present but malformed -> ValidationError. */
function draftOpt(value, field, cleaner) {
  if (isBlank(value)) return null;
  const r = cleaner(value);
  if (r === null || r === undefined) throw invalid(field);
  return r;
}

const DRAFT_LINE_HEADER_FIELDS = {
  itemName: (v) => cleanText(v, 500),
  fgCode: (v) => cleanText(v, 100),
  fluteType: (v) => cleanText(v, 100),
  layerCount: (v) => cleanInt(v, 1),
  quantity: (v) => cleanInt(v, 1),
  quantityUnit: cleanQuantityUnit,
  productionVolume: (v) => cleanInt(v, 1),
  productionVolumeUnit: cleanProductionVolumeUnit,
  innerLengthMm: (v) => cleanDecimal(v, 0.0001),
  innerWidthMm: (v) => cleanDecimal(v, 0.0001),
  innerHeightMm: (v) => cleanDecimal(v, 0.0001),
  outerLengthMm: (v) => cleanDecimal(v, 0.0001),
  outerWidthMm: (v) => cleanDecimal(v, 0.0001),
  outerHeightMm: (v) => cleanDecimal(v, 0.0001),
};

const text500 = (v) => cleanText(v, 500);
const DRAFT_LINE_SALES_FIELDS = {
  unitsPerBundle: (v) => cleanInt(v, 1),
  bundlesPerPallet: (v) => cleanInt(v, 1),
  productWeightG: (v) => cleanInt(v, 1),
  printColorCount: (v) => {
    const n = cleanInt(v, 0);
    return n != null && n > 7 ? null : n;
  },
  inkCoverageBand: (v) => cleanEnum(v, INK_COVERAGE_BANDS),
  moistureResistance: cleanMoistureResistance,
  moistureResistanceTc: (v) => cleanDecimal(v, 0.0001),
  laminationKind: cleanLaminationKind,
  boxCategory: (v) => cleanText(v, 200),
  boxStyle: (v) => cleanText(v, 200),
  paperStructure1: text500,
  paperStructure2: text500,
  paperStructure3: text500,
  paperStructure4: text500,
  paperStructure5: text500,
  paperStructure6: text500,
  paperStructure7: text500,
  laminationSpec: text500,
  outerCoating: text500,
  outerCoatingSpec: text500,
  deliveryLocation: text500,
  burstWithDriverNote: (v) => cleanText(v, 2000),
  compressionStrengthNote: (v) => cleanText(v, 2000),
  salesLineNote: (v) => cleanText(v, 4000),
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
    validatePackagingFlags(sales, index);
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

/** Body for POST /quotations and PUT /quotations/{code} (Lưu nháp): everything optional except ids/lineNumber; format-only checks. */
function parseDraftSave(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw invalid("body");
  const customerId = cleanUuid(body.customerId);
  if (!customerId) throw invalid("customerId");
  const contactId = cleanUuid(body.contactId);
  if (!contactId) throw invalid("contactId");

  const headerSpec = {
    printingDescription: 4000,
    deliveryLocation: 500,
    desiredDeliveryTime: 200,
    salesNote: 4000,
    additionalRequirements: 4000,
  };
  const header = {};
  for (const [k, max] of Object.entries(headerSpec)) {
    header[k] = body[k] === undefined ? undefined : draftOpt(body[k], k, (v) => cleanText(v, max));
  }

  if (!Array.isArray(body.lineItems) || body.lineItems.length > DRAFT_MAX_LINES) throw invalid("lineItems");
  const seen = new Set();
  const lineItems = body.lineItems.map((item, i) => parseDraftLine(item, i, seen));
  return { customerId, contactId, header, lineItems };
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
  const max = category === "image" ? 10 * 1024 * 1024 : category === "video" ? 100 * 1024 * 1024 : 20 * 1024 * 1024;
  if (sizeBytes > max) {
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
  parseUpdateQuotationDraft,
  parseCreateQuotationDraft,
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
  parseSalesFields,
  parseLineItemsForDraft,
  parseSalesLineItemInput,
  TASK_TYPES,
  ATTACHMENT_SECTIONS,
};
