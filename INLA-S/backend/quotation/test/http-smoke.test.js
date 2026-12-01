const test = require("node:test");
const assert = require("node:assert/strict");
const { updateExecutorIntake } = require("../src/services/payloads");
const { parseAttachmentId } = require("../src/services/attachments");

test("updateExecutorIntake returns 403", async () => {
  const res = await updateExecutorIntake();
  assert.equal(res.statusCode, 403);
  assert.match(res.body, /no longer supported/);
});

test("parseAttachmentId round-trip shape", () => {
  const id = "2:qa:scan.pdf";
  const parsed = parseAttachmentId(id);
  assert.deepEqual(parsed, { lineNumber: 2, section: "qa", attachment: "scan.pdf" });
  assert.equal(parseAttachmentId("bad"), null);
});