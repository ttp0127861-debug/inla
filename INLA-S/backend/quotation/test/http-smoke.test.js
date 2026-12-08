const test = require("node:test");
const assert = require("node:assert/strict");
const payloads = require("../src/services/payloads");
const payloadHandlers = require("../src/handlers/payloads");
const { parseAttachmentId } = require("../src/services/attachments");

test("executor intake is gone (route, handler, service)", () => {
  assert.equal(payloads.updateExecutorIntake, undefined);
  assert.equal(payloadHandlers.putExecutorIntake, undefined);
  const src = require("node:fs").readFileSync(require.resolve("../src/index.js"), "utf8");
  assert.doesNotMatch(src, /executor\/intake/);
});

test("parseAttachmentId round-trip shape", () => {
  const id = "2:qa:scan.pdf";
  const parsed = parseAttachmentId(id);
  assert.deepEqual(parsed, { lineNumber: 2, section: "qa", attachment: "scan.pdf" });
  assert.equal(parseAttachmentId("bad"), null);
});