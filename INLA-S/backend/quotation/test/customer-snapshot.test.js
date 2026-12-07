const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

let queries;
let snapshotRows;
Object.assign(db, {
  query: async (text, params) => {
    queries.push({ text, params });
    if (/FROM quotation_customer_snapshot cs/.test(text)) return { rows: snapshotRows };
    return { rows: [] };
  },
});

const { loadCustomerSnapshot, buildQuotationDetail } = require("../src/services/aggregate");

test("customerSnapshot: đọc từ quotation_customer_snapshot + quotation_contact_snapshot theo id snapshot của báo giá", async () => {
  queries = [];
  snapshotRows = [
    {
      customer_type: "company",
      customer_code: "KH-000078",
      customer_name: "SIT sale-submit",
      tax_id: "0101",
      phone: "0900",
      email: "a@b.vn",
      address_line: "1 Phố",
      province: "Hà Nội",
      contact_id: "contact-living-id",
      contact_full_name: "SIT Liên hệ chính",
      contact_email: "c@b.vn",
      contact_phone: "0911",
      contact_job_title: "Mua hàng",
      created_at: "2026-12-06T00:00:00.000Z",
    },
  ];
  const snap = await loadCustomerSnapshot({ customer_snapshot_id: "cs-1", contact_snapshot_id: "ct-1" });
  assert.equal(queries.length, 1);
  assert.match(queries[0].text, /FROM quotation_customer_snapshot cs\s+LEFT JOIN quotation_contact_snapshot ct ON ct\.id = \$2\s+WHERE cs\.id = \$1/);
  assert.deepEqual(queries[0].params, ["cs-1", "ct-1"]);
  assert.deepEqual(snap, {
    customerType: "company",
    customerCode: "KH-000078",
    customerName: "SIT sale-submit",
    taxId: "0101",
    phone: "0900",
    email: "a@b.vn",
    addressLine: "1 Phố",
    province: "Hà Nội",
    contactId: "contact-living-id",
    contactFullName: "SIT Liên hệ chính",
    contactEmail: "c@b.vn",
    contactPhone: "0911",
    contactJobTitle: "Mua hàng",
    createdAt: "2026-12-06T00:00:00.000Z",
  });
});

test("customerSnapshot: nháp (chưa có customer_snapshot_id) → null, không truy vấn bảng snapshot", async () => {
  queries = [];
  assert.equal(await loadCustomerSnapshot({ customer_snapshot_id: null, customer_id: "c1" }), null);
  assert.equal(queries.length, 0);
});

test("buildQuotationDetail trả customerSnapshot từ bảng snapshot, không đọc bảng cũ quotation_customer_snapshots", async () => {
  queries = [];
  snapshotRows = [{ customer_name: "SIT sale-submit", contact_full_name: "SIT Liên hệ chính" }];
  const detail = await buildQuotationDetail({
    quotation_code: "QUO-261206-123-001",
    current_cycle_id: "cy-1",
    customer_snapshot_id: "cs-1",
    contact_snapshot_id: "ct-1",
    workflow_status: "qa_rnd_review",
  });
  assert.equal(detail.customerSnapshot.customerName, "SIT sale-submit");
  assert.equal(detail.customerSnapshot.contactFullName, "SIT Liên hệ chính");
  assert.ok(queries.every((q) => !/quotation_customer_snapshots/.test(q.text)));
});
