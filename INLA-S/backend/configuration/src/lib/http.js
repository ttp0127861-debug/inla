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
  return fail(500, "INTERNAL_ERROR", "Unexpected error.");
}

module.exports = { json, fail, mapError };
