const { json } = require("../lib/http");
const { readBody } = require("../lib/request");
const { parsePresignRequest } = require("../services/validation");
const { createPresignedUrl } = require("../services/presign");

async function handle(event) {
  const body = readBody(event);
  const input = parsePresignRequest(body);
  const result = await createPresignedUrl(input);
  return json(200, result);
}

module.exports = { handle };