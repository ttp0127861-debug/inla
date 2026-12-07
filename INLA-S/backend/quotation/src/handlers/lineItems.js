const { json, fail } = require("../lib/http");
const { pathParam } = require("../lib/request");
const { loadQuotationForRead } = require("../services/access");
const { loadLineItemSales, loadLineItemSalesAttachments, lineItemExists } = require("../services/lineItemSales");
const { loadLineItemQa } = require("../services/lineItemQa");
const { loadLineItemRnd, loadLineItemRndAttachments } = require("../services/lineItemRnd");
const {
  parseQuotationCodeParam,
  parseLineNumberPathParam,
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

  const [rnd, attachments] = await Promise.all([
    loadLineItemRnd(code, lineNumber),
    loadLineItemRndAttachments(code, lineNumber),
  ]);
  return json(200, { ...rnd, attachments });
}

module.exports = { getSales, getQa, getRnd };