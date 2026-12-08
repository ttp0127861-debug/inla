const { json, noContent } = require("../lib/http");
const { readBody, pathParam, parsePagination } = require("../lib/request");
const { requireSales, requireAdmin } = require("../middleware/auth");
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
  const result = await quotationService.createDraftQuotation(
    event,
    parseDraftSave(readBody(event))
  );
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

async function cancelDraft(event) {
  const denied = requireAdmin(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForRead(event, code);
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
  const result = await quotationService.prepareResubmit(event, loaded.row);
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

async function clone(event) {
  const denied = requireSales(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForSalesOwner(event, code);
  if (loaded.response) return loaded.response;
  const result = await quotationService.cloneQuotation(event, loaded.row, parseClone(readBody(event)));
  if (result.statusCode) return result;
  return json(201, result);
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
  close,
};
