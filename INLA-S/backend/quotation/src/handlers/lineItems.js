const { json, fail } = require("../lib/http");
const { readBody, pathParam } = require("../lib/request");
const { requireRole } = require("../middleware/auth");
const { loadQuotationForRead } = require("../services/access");
const { loadLineItemSales, loadLineItemSalesAttachments, lineItemExists } = require("../services/lineItemSales");
const { loadLineItemQa, updateLineItemQa, loadLineLayerCount } = require("../services/lineItemQa");
const { loadLineItemRnd, updateLineItemRnd } = require("../services/lineItemRnd");
const { assertRolePayloadEditable } = require("../services/rolePayloadGate");
const { assertQaLineRowForPut, assertRndLineRowForPut } = require("../services/qaRndLinePayload");
const {
  parseQuotationCodeParam,
  parseLineNumberPathParam,
  parseQaLineItemBody,
  parseRndLineItemBody,
} = require("../services/validation");

function parseLineNumber(event) {
  try {
    return parseLineNumberPathParam(pathParam(event, "lineNumber"));
  } catch (e) {
    if (e.name === "ValidationError") {
      return { error: fail(400, "VALIDATION_ERROR", e.message) };
    }
    throw e;
  }
}

async function getSales(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const lineNumberParsed = parseLineNumber(event);
  if (lineNumberParsed.error) return lineNumberParsed.error;
  const lineNumber = lineNumberParsed;

  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;

  const exists = await lineItemExists(code, lineNumber);
  if (!exists) {
    return fail(404, "NOT_FOUND", "Line item not found.");
  }

  const [sales, attachments] = await Promise.all([
    loadLineItemSales(code, lineNumber),
    loadLineItemSalesAttachments(code, lineNumber),
  ]);
  return json(200, { ...sales, attachments });
}

async function getQa(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const lineNumberParsed = parseLineNumber(event);
  if (lineNumberParsed.error) return lineNumberParsed.error;
  const lineNumber = lineNumberParsed;

  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;

  const exists = await lineItemExists(code, lineNumber);
  if (!exists) {
    return fail(404, "NOT_FOUND", "Line item not found.");
  }

  return json(200, await loadLineItemQa(code, lineNumber));
}

async function getRnd(event) {
  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const lineNumberParsed = parseLineNumber(event);
  if (lineNumberParsed.error) return lineNumberParsed.error;
  const lineNumber = lineNumberParsed;

  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;

  const exists = await lineItemExists(code, lineNumber);
  if (!exists) {
    return fail(404, "NOT_FOUND", "Line item not found.");
  }

  return json(200, await loadLineItemRnd(code, lineNumber));
}

async function putQa(event) {
  const denied = requireRole(event, "QA");
  if (denied) return denied;

  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const lineNumberParsed = parseLineNumber(event);
  if (lineNumberParsed.error) return lineNumberParsed.error;
  const lineNumber = lineNumberParsed;

  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;

  const gate = await assertRolePayloadEditable(loaded.row, "qa_rnd_review");
  if (gate) return gate;

  const layerCount = await loadLineLayerCount(code, lineNumber);
  if (layerCount === undefined) {
    return fail(404, "NOT_FOUND", "Line item not found.");
  }

  let body;
  try {
    body = parseQaLineItemBody(readBody(event));
  } catch (e) {
    if (e.name === "ValidationError") {
      return fail(400, "VALIDATION_ERROR", e.message);
    }
    throw e;
  }

  const check = assertQaLineRowForPut(body, lineNumber, layerCount);
  if (check.statusCode) return check;

  await updateLineItemQa(event, code, lineNumber, check.normalized);
  return json(200, await loadLineItemQa(code, lineNumber));
}

async function putRnd(event) {
  const denied = requireRole(event, "R&D");
  if (denied) return denied;

  const code = parseQuotationCodeParam(pathParam(event, "code"));
  const lineNumberParsed = parseLineNumber(event);
  if (lineNumberParsed.error) return lineNumberParsed.error;
  const lineNumber = lineNumberParsed;

  const loaded = await loadQuotationForRead(event, code);
  if (loaded.response) return loaded.response;

  const gate = await assertRolePayloadEditable(loaded.row, "qa_rnd_review");
  if (gate) return gate;

  const exists = await lineItemExists(code, lineNumber);
  if (!exists) {
    return fail(404, "NOT_FOUND", "Line item not found.");
  }

  let body;
  try {
    body = parseRndLineItemBody(readBody(event));
  } catch (e) {
    if (e.name === "ValidationError") {
      return fail(400, "VALIDATION_ERROR", e.message);
    }
    throw e;
  }

  const check = assertRndLineRowForPut(body, lineNumber);
  if (check.statusCode) return check;

  await updateLineItemRnd(event, code, lineNumber, check.normalized);
  return json(200, await loadLineItemRnd(code, lineNumber));
}

module.exports = { getSales, getQa, getRnd, putQa, putRnd };