const { test } = require("node:test");
const assert = require("node:assert/strict");
const { confirmUpload, softDeleteAttachment } = require("../src/services/attachments");

for (const status of ["approved", "rejected", "cancelled"]) {
  test(`confirmUpload: 409 khi báo giá ${status}`, async () => {
    const res = await confirmUpload({}, { workflow_status: status, quotation_code: "QUO-251122-001-01" }, {});
    assert.equal(res.statusCode, 409);
  });
  test(`softDeleteAttachment: 409 khi báo giá ${status}`, async () => {
    const res = await softDeleteAttachment({}, { workflow_status: status, quotation_code: "QUO-251122-001-01" }, "1:sales:a.pdf");
    assert.equal(res.statusCode, 409);
  });
}
