const { json } = require("../lib/http");
const { readBody, pathParam } = require("../lib/request");
const { requireWorkflowMutation } = require("../middleware/auth");
const { loadQuotationForRead } = require("../services/access");
const attachmentService = require("../services/attachments");
const {
  parseQuotationCodeParam,
  parseConfirmAttachment,
} = require("../services/validation");

/** QUO-11: ai đọc được báo giá thì xem / tải được mọi tệp của báo giá đó. */
async function list(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;
  return json(200, await attachmentService.listQuotationAttachments(code));
}

async function confirm(event) {
  const denied = requireWorkflowMutation(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;
  const result = await attachmentService.confirmUpload(
    event,
    loaded.row,
    parseConfirmAttachment(readBody(event))
  );
  if (result.statusCode) return result;
  return json(201, result);
}

async function remove(event) {
  const denied = requireWorkflowMutation(event);
  if (denied) return denied;
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;
  const attachmentId = pathParam(event, "attachmentId");
  const result = await attachmentService.softDeleteAttachment(event, loaded.row, attachmentId);
  if (result.statusCode) return result;
  return json(200, result);
}

module.exports = { list, confirm, remove };