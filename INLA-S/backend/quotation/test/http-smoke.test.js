const test = require("node:test");
const assert = require("node:assert/strict");
const payloads = require("../src/services/payloads");
const payloadHandlers = require("../src/handlers/payloads");
const { parseAttachmentId } = require("../src/services/attachments");

test("parseAttachmentId round-trip shape", () => {
  const id = "2:qa:scan.pdf";
  const parsed = parseAttachmentId(id);
  assert.deepEqual(parsed, { lineNumber: 2, section: "qa", attachment: "scan.pdf" });
  assert.equal(parseAttachmentId("bad"), null);
});