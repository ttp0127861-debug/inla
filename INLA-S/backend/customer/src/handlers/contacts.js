const { json, fail } = require("../lib/http");
const { readBody, pathParam, parsePagination } = require("../lib/request");
const { loadCustomerForAccess, loadCustomerByIdForAccess } = require("../services/access");
const contactService = require("../services/contacts");
const { parseCreateContact, parseUpdateContact, parseContactId } = require("../services/validation");

async function list(event) {
  const code = pathParam(event, "code");
  const loaded = await loadCustomerForAccess(event, code);
  if (loaded.response) return loaded.response;
  const qs = event.queryStringParameters || {};
  const pagination = parsePagination(qs);
  let status;
  if (qs.status !== undefined && qs.status !== "") {
    if (qs.status !== "0" && qs.status !== "1") {
      const error = new Error("status must be 0 or 1.");
      error.name = "ValidationError";
      throw error;
    }
    status = Number(qs.status);
  }
  return json(200, await contactService.listContacts(loaded.customer.id, pagination, { status }));
}

async function create(event) {
  const code = pathParam(event, "code");
  const loaded = await loadCustomerForAccess(event, code);
  if (loaded.response) return loaded.response;
  const contact = await contactService.createContact(
    event,
    loaded.customer.id,
    parseCreateContact(readBody(event))
  );
  return json(201, { contact });
}

async function get(event) {
  const code = pathParam(event, "code");
  const loaded = await loadCustomerForAccess(event, code);
  if (loaded.response) return loaded.response;
  const contactId = parseContactId(pathParam(event, "contactId"));
  const contact = await contactService.getContact(loaded.customer.id, contactId);
  if (!contact) return fail(404, "NOT_FOUND", "Contact not found.");
  return json(200, { contact });
}

async function update(event) {
  const code = pathParam(event, "code");
  const loaded = await loadCustomerForAccess(event, code);
  if (loaded.response) return loaded.response;
  const contactId = parseContactId(pathParam(event, "contactId"));
  const existing = await contactService.getContact(loaded.customer.id, contactId);
  if (!existing) return fail(404, "NOT_FOUND", "Contact not found.");
  const data = parseUpdateContact(readBody(event));
  if (data.customerId !== undefined && data.customerId !== loaded.customer.id) {
    const target = await loadCustomerByIdForAccess(event, data.customerId);
    if (target.response) return target.response;
  }
  const contact = await contactService.updateContact(
    event,
    loaded.customer.id,
    contactId,
    data,
    existing
  );
  if (!contact) return fail(404, "NOT_FOUND", "Contact not found.");
  return json(200, { contact });
}

async function listHistory(event) {
  const code = pathParam(event, "code");
  const loaded = await loadCustomerForAccess(event, code);
  if (loaded.response) return loaded.response;
  const contactId = parseContactId(pathParam(event, "contactId"));
  const pagination = parsePagination(event.queryStringParameters || {});
  const result = await contactService.listContactHistory(loaded.customer.id, contactId, pagination);
  if (!result) return fail(404, "NOT_FOUND", "Contact not found.");
  return json(200, result);
}

async function deactivate(event) {
  const code = pathParam(event, "code");
  const loaded = await loadCustomerForAccess(event, code);
  if (loaded.response) return loaded.response;
  const contactId = parseContactId(pathParam(event, "contactId"));
  const existing = await contactService.getContact(loaded.customer.id, contactId);
  if (!existing) return fail(404, "NOT_FOUND", "Contact not found.");
  const contact = await contactService.deactivateContact(event, loaded.customer.id, contactId);
  if (!contact) return fail(404, "NOT_FOUND", "Contact not found.");
  return json(200, { contact });
}

module.exports = { list, create, get, update, deactivate, listHistory };
