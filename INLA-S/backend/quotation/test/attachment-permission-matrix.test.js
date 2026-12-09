const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

/**
 * Ma trận quyền tệp đính kèm (thay phần ma trận của IT RND-A16): role × trạng thái × section × thao tác.
 * Oracle viết độc lập với code (theo đặc tả QUO-07 / QUO-08 / ATT-007/008), không gọi lại hàm đang test.
 * Phủ ba chỗ quyết quyền:
 *   1. `storageAccessDecision` (Lambda quotation trả lời cho s3): allowed / forbidden → s3 map 200 / 403 / 404
 *      (phần map đã có UT ở `backend/s3/test/presign-scope.test.js`).
 *   2. `confirmUpload` (POST …/attachments/confirm).
 *   3. `softDeleteAttachment` (DELETE …/attachments/{id}).
 * «SALES khác chủ» (sales2) không đọc được báo giá → 404 ở cả ba (handler gọi `loadQuotationForRead` trước service).
 */
const CODE = "QUO-261204-123-01";
const OWNER = "sales1@inla.vn";
const STATUSES = ["draft", "qa_rnd_review", "executor_consolidation", "approved", "rejected", "closed", "cancelled"];
const CLOSED = new Set(["approved", "rejected", "closed", "cancelled"]);
const SECTIONS = ["sales", "rnd", "executor_consolidation"];
const SECTION_ROLE = { sales: "SALES", rnd: "R&D", executor_consolidation: "EXECUTOR" };
const SECTION_STATUS = { sales: "draft", rnd: "qa_rnd_review", executor_consolidation: "executor_consolidation" };
/** [nhãn, role, email]. `sales2` là SALES không phải chủ báo giá. */
const ACTORS = [
  ["sales", "SALES", OWNER],
  ["sales2", "SALES", "sales2@inla.vn"],
  ["qa", "QA", "qa@inla.vn"],
  ["rnd", "R&D", "rnd@inla.vn"],
  ["executor", "EXECUTOR", "executor@inla.vn"],
  ["director", "DIRECTOR", "director@inla.vn"],
  ["accounting", "ACCOUNTING", "accounting@inla.vn"],
  ["admin", "ADMIN", "admin@inla.vn"],
];

let status;
let attachmentFound;
let existingAttachment;
db.query = async (text, params) => {
  if (/SELECT EXISTS/.test(text)) return { rows: [{ ok: attachmentFound }] };
  if (/FROM quotations WHERE quotation_code = \$1/.test(text)) {
    return { rows: [{ quotation_code: CODE, workflow_status: status, sales_owner_username: OWNER }] };
  }
  if (/count\(\*\)/.test(text)) return { rows: [{ n: 0 }] };
  if (/FROM quotation_line_items/.test(text)) return { rows: [{ 1: 1 }] };
  if (/FROM quotation_attachments/.test(text)) return { rows: existingAttachment ? [existingAttachment] : [] };
  throw new Error(`unexpected query: ${text}`);
};
db.isDatabaseConfigured = () => true;
db.runWithRequestContext = async (_e, fn) => {
  const stmts = fn({ query: (text, params) => ({ text, params }) });
  return [{ rows: [{ attachment: "a.pdf", section: "x", line_number: 1, object_key: stmts[0].params?.[4] }] }];
};

const { storageAccessDecision } = require("../src/services/storageAccess");
const { confirmUpload, softDeleteAttachment } = require("../src/services/attachments");

test.beforeEach(() => {
  status = "executor_consolidation";
  attachmentFound = false;
  existingAttachment = null;
});

const readable = (role, email) => (role === "SALES" ? email === OWNER : status !== "draft");

/** Kết quả s3 mong đợi cho presign put/delete/get: 200 / 403 / 404. */
function expectedPresign(op, section, role, email) {
  if (!readable(role, email)) return 404;
  if (op === "get") return attachmentFound ? 200 : 404;
  if (section === "sales") return role === "SALES" && status === "draft" ? 200 : 404;
  return role === SECTION_ROLE[section] && status === SECTION_STATUS[section] ? 200 : 403;
}

function httpFromDecision(d) {
  if (d.allowed) return 200;
  return d.forbidden ? 403 : 404;
}

for (const st of STATUSES) {
  for (const section of SECTIONS) {
    test(`presign ${section} ở ${st}: mọi role × get/put/delete`, async () => {
      status = st;
      for (const found of [false, true]) {
        attachmentFound = found;
        for (const [label, role, email] of ACTORS) {
          for (const op of ["get", "put", "delete"]) {
            const decision = await storageAccessDecision({
              operation: op,
              quotationCode: CODE,
              lineNumber: 1,
              section,
              fileName: "a.pdf",
              requestContext: { authorizer: { jwt: { claims: { "cognito:groups": role, email } } } },
            });
            assert.equal(
              httpFromDecision(decision),
              expectedPresign(op, section, role, email),
              `${label} ${op} ${section} ở ${st} (tệp ${found ? "có" : "không có"})`
            );
          }
        }
      }
    });
  }
}

const principal = (role, email) => ({ __principal: { username: email, role, groups: [role] } });
const row = (st) => ({ quotation_code: CODE, current_cycle_id: "c", workflow_status: st, sales_owner_username: OWNER });

/** Kết quả mong đợi của confirm / xóa với người gọi đã đọc được báo giá (sales2 bị chặn trước đó ở handler → 404). */
function expectedConfirm(section, role) {
  if (CLOSED.has(status)) return 409;
  if (role !== SECTION_ROLE[section]) return 403;
  if (section !== "sales" && status !== SECTION_STATUS[section]) return 409;
  return 200;
}

function expectedDelete(section, role) {
  if (CLOSED.has(status)) return 409;
  if (role !== SECTION_ROLE[section]) return 403;
  if (status !== SECTION_STATUS[section]) return 409;
  return 404; // đủ quyền, không có tệp trong DB
}

const statusOf = (res) => (res.statusCode ? res.statusCode : 200);

for (const st of STATUSES) {
  for (const section of SECTIONS) {
    test(`confirm / xóa tệp ${section} ở ${st}: mọi role đọc được báo giá`, async () => {
      status = st;
      for (const [label, role, email] of ACTORS) {
        if (!readable(role, email)) continue; // sales2, và role khác ở nháp: 404 từ bước đọc báo giá (xem storageAccessDecision)
        const confirmBody = {
          storageKey: `quotations/${CODE}/1/${section}/a.pdf`,
          lineNumber: 1,
          section,
          fileName: "a.pdf",
          mimeType: "application/pdf",
          size: 5,
        };
        // Confirm của section `sales` không kiểm trạng thái nháp (presign put đã chặn ở 404): chỉ kiểm role và báo giá đã chốt.
        const skipStatusOnSales = section === "sales" && role === "SALES" && !CLOSED.has(st) && st !== "draft";
        if (!skipStatusOnSales) {
          const res = await confirmUpload(principal(role, email), row(st), confirmBody);
          assert.equal(statusOf(res), expectedConfirm(section, role), `${label} confirm ${section} ở ${st}`);
        }
        const del = await softDeleteAttachment(principal(role, email), row(st), `1:${section}:a.pdf`);
        assert.equal(statusOf(del), expectedDelete(section, role), `${label} xóa ${section} ở ${st}`);
      }
    });
  }
}

test("xóa tệp của người khác tải lên (đủ role, đúng trạng thái) → 403; của chính mình → 200", async () => {
  status = "executor_consolidation";
  existingAttachment = { quotation_code: CODE, uploaded_by: "someone-else@inla.vn" };
  const other = await softDeleteAttachment(principal("EXECUTOR", "executor@inla.vn"), row(status), "1:executor_consolidation:a.pdf");
  assert.equal(statusOf(other), 403);
  existingAttachment = { quotation_code: CODE, uploaded_by: "executor@inla.vn" };
  const own = await softDeleteAttachment(principal("EXECUTOR", "executor@inla.vn"), row(status), "1:executor_consolidation:a.pdf");
  assert.equal(statusOf(own), 200);
});

test("section qa (tệp cũ): xóa → 403 với mọi role, kể cả ADMIN", async () => {
  status = "qa_rnd_review";
  for (const [label, role, email] of ACTORS) {
    const res = await softDeleteAttachment(principal(role, email), row(status), "1:qa:a.pdf");
    assert.equal(statusOf(res), 403, label);
  }
});
