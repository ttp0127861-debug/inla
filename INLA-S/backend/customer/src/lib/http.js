function json(statusCode, body) {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

function fail(statusCode, code, message) {
  return json(statusCode, { error: { code, message } });
}

function mapError(error) {
  console.error(error.name || "Error", error.message);
  if (error.name === "ConflictError") {
    return fail(409, "CONFLICT", error.message);
  }
  if (error.code === "23505") {
    if (error.constraint === "customer_contacts_one_primary_per_customer_uniq") {
      return fail(409, "CONFLICT", "This customer already has a primary contact.");
    }
    if (error.constraint === "customer_sales_relations_one_active_idx") {
      return fail(409, "CONFLICT", "This sales user is already linked to the customer.");
    }
    return fail(409, "CONFLICT", "A customer with this tax ID (MST) already exists.");
  }
  return fail(500, "INTERNAL_ERROR", "Unexpected error.");
}

module.exports = { json, fail, mapError };
