const { json, noContent, fail } = require("../lib/http");
const { readBody, pathParam, parsePagination } = require("../lib/request");
const { requireSales, requireAdmin, getPrincipal } = require("../middleware/auth");
const { hardDeleteDraftQuotation } = require("../services/deleteDraft");
const {
  loadQuotationForRead,
  loadQuotationLandingForRead,
  loadQuotationForSalesOwner,
} = require("../services/access");
const { loadQuotationLanding } = require("../services/quotationLanding");
const quotationService = require("../services/quotations");
const { submitQuotation } = require("../services/submit");
const { closeQuotation } = require("../services/closing");
const {
  parseDraftSave,
  parseListFilters,
  parseQuotationCodeParam,
  parseResubmitSubmit,
  parseResubmitPrepare,
  parseClone,
} = require("../services/validation");

async function list(event) {
  const filters = parseListFilters(event.queryStringParameters || {});
  const pagination = parsePagination(event.queryStringParameters || {});
  return json(200, await quotationService.listQuotations(event, filters, pagination));
}

async function get(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationLandingForRead(event, code);
  if (loaded.response) return loaded.response;
  return json(200, await loadQuotationLanding(loaded.row));
}

async function removeDraft(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;

  const result = await hardDeleteDraftQuotation(event, loaded.row);
  if (result?.statusCode) return result;
  return noContent();
}

async function create(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const data = parseDraftSave(readBody(event));
  // Nháp mới luôn là chu kỳ `new`: lý do gửi lại chỉ có ở PUT nháp gửi lại.
  if (data.resubmitReason !== undefined) {
    return fail(400, "VALIDATION_ERROR", "resubmitReason is only accepted on a re-submit draft.");
  }
  const result = await quotationService.createDraftQuotation(event, data);
  if (result.statusCode) return result;
  return json(201, result);
}

async function updateDraft(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;
  const updated = await quotationService.updateDraftQuotation(
    event,
    loaded.row,
    parseDraftSave(readBody(event))
  );
  if (updated.statusCode) return updated;
  return json(200, updated);
}

/**
 * `POST …/cancel`: SALES chủ hủy nháp gửi lại (2026-12-09); ADMIN hủy báo giá không phải nháp (như cũ).
 * Role khác → 403.
 */
async function cancelDraft(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const { groups } = getPrincipal(event);
  const isSalesUser = groups.includes("SALES");
  // Người có cả SALES và ADMIN: báo giá nháp đi đường SALES chủ, báo giá khác đi đường ADMIN (quyền là hợp các nhóm).
  let loaded = null;
  let salesPath = isSalesUser && !groups.includes("ADMIN");
  if (isSalesUser && !salesPath) {
    loaded = await loadQuotationForRead(event, code);
    if (loaded.response) return loaded.response;
    salesPath = loaded.row.workflow_status === "draft";
  }
  if (salesPath) {
    const denied = requireSales(event);
    if (denied) return denied;
    const owned = await loadQuotationForSalesOwner(event, code);
    if (owned.response) return owned.response;
    const result = await quotationService.cancelResubmitDraft(event, owned.row);
    if (result.statusCode) return result;
    return json(200, result);
  }
  const denied = requireAdmin(event);
  if (denied) return denied;
  loaded = loaded || (await loadQuotationForRead(event, code));
  if (loaded.response) return loaded.response;
  const cancelled = await quotationService.cancelQuotation(event, loaded.row);
  if (cancelled.statusCode) return cancelled;
  return json(200, cancelled);
}

async function submit(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;
  const body = readBody(event);
  const result = await submitQuotation(event, loaded.row, {
    resubmitReason: body.resubmitReason,
  });
  if (result.statusCode) return result;
  return json(200, result);
}

async function resubmitPrepare(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;
  const result = await quotationService.prepareResubmit(event, loaded.row, parseResubmitPrepare(readBody(event)));
  if (result.statusCode) return result;
  return json(200, result);
}

async function resubmitSubmit(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;
  const parsed = parseResubmitSubmit(readBody(event));
  const result = await submitQuotation(event, loaded.row, parsed, { requireResubmit: true });
  if (result.statusCode) return result;
  return json(200, result);
}

/**
 * `POST …/clone` (user decision 2026-12-17). Phạm vi đọc trước (không đọc được → 404), rồi theo trạng thái nguồn:
 * nguồn nháp → chỉ Sales chủ (phạm vi đọc đã bảo đảm), không được gửi `copyThroughStep` (403);
 * nguồn khác → chỉ ADMIN (nhóm khác 403), `copyThroughStep` bắt buộc (400).
 */
async function clone(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;
  const body = readBody(event);
  const isDraft = loaded.row.workflow_status === "draft";
  if (isDraft) {
    if (body.copyThroughStep !== undefined) {
      return fail(403, "FORBIDDEN", "Only ADMIN can choose copyThroughStep.");
    }
  } else if (!getPrincipal(event).groups.includes("ADMIN")) {
    return fail(403, "FORBIDDEN", "Only ADMIN can clone a quotation that is not a draft.");
  }
  const parsed = parseClone(body);
  if (!isDraft && !parsed.copyThroughStep) {
    return fail(400, "VALIDATION_ERROR", "copyThroughStep is required when cloning a quotation that is not a draft.");
  }
  const result = await quotationService.cloneQuotation(event, loaded.row, parsed);
  if (result.statusCode) return result;
  return json(201, result);
}

/** `GET …/clone-options`: ADMIN. Phạm vi đọc trước (nháp/ngoài phạm vi → 404), rồi nhóm (khác ADMIN → 403). */
async function cloneOptions(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;
  if (!getPrincipal(event).groups.includes("ADMIN")) {
    return fail(403, "FORBIDDEN", "Only ADMIN can perform this action.");
  }
  if (loaded.row.workflow_status === "draft") return fail(404, "NOT_FOUND", "Quotation not found.");
  const { reachableSteps } = require("../services/cloneThroughStep");
  return json(200, { steps: await reachableSteps(loaded.row) });
}

/** QUO-13: Sales chủ chốt kết quả báo giá approved / kết thúc báo giá rejected → `closed`. */
async function close(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;
  const result = await closeQuotation(event, loaded.row, readBody(event));
  if (result.statusCode) return result;
  return json(200, result);
}

module.exports = {
  create,
  list,
  get,
  removeDraft,
  updateDraft,
  cancelDraft,
  submit,
  resubmitPrepare,
  resubmitSubmit,
  clone,
  cloneOptions,
  close,
};
