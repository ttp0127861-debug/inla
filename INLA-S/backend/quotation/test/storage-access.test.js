const test = require("node:test");
const assert = require("node:assert/strict");

require("./stub-external");
const db = require("inla-s-db");

const CODE = "QUO-261204-123-01";
const OWNER = "sales1@inla.vn";

let quotationRow;
let attachmentFound;
let queries;
let dbConfigured;
let dbError;

Object.assign(db, {
  isDatabaseConfigured: () => dbConfigured,
  query: async (text, params) => {
    if (dbError) throw dbError;
    queries.push({ text, params });
    if (/FROM quotation_attachments/.test(text)) return { rows: [{ ok: attachmentFound }] };
    if (/FROM quotations WHERE quotation_code = \$1/.test(text)) {
      return { rows: quotationRow && params[0] === quotationRow.quotation_code ? [quotationRow] : [] };
    }
    throw new Error(`unexpected query: ${text}`);
  },
});

const { checkStorageAccess, storageAccessDecision, parseInput } = require("../src/services/storageAccess");
const { handler } = require("../src/index");

function caller(role, email = `${role.toLowerCase()}@inla.vn`) {
  return { authorizer: { jwt: { claims: { "cognito:groups": role, email } } } };
}

function input(operation, role, overrides = {}) {
  return {
    operation,
    quotationCode: CODE,
    lineNumber: 1,
    section: "sales",
    fileName: "anh.png",
    requestContext: caller(role, role === "SALES" ? OWNER : undefined),
    ...overrides,
  };
}

test.beforeEach(() => {
  quotationRow = { quotation_code: CODE, workflow_status: "draft", sales_owner_username: OWNER };
  attachmentFound = true;
  queries = [];
  dbConfigured = true;
  dbError = null;
});

test("SALES chủ: get/put/delete file sales của nháp → được", async () => {
  for (const op of ["get", "put", "delete"]) {
    assert.equal(await checkStorageAccess(input(op, "SALES")), true, op);
  }
});

test("SALES không phải chủ → không được, kể cả get", async () => {
  for (const op of ["get", "put", "delete"]) {
    const req = input(op, "SALES", { requestContext: caller("SALES", "sales2@inla.vn") });
    assert.equal(await checkStorageAccess(req), false, op);
  }
});

test("role khác SALES không thấy nháp → không được get/put/delete", async () => {
  for (const role of ["ADMIN", "DIRECTOR", "EXECUTOR", "QA", "R&D", "ACCOUNTING"]) {
    for (const op of ["get", "put", "delete"]) {
      assert.equal(await checkStorageAccess(input(op, role)), false, `${role} ${op}`);
    }
  }
});

test("báo giá không tồn tại → không được", async () => {
  quotationRow = null;
  assert.equal(await checkStorageAccess(input("get", "SALES")), false);
});

test("get: không có dòng attachment khớp code, line, section, tên file → không được", async () => {
  attachmentFound = false;
  assert.equal(await checkStorageAccess(input("get", "SALES")), false);
  const q = queries.find((x) => /quotation_attachments/.test(x.text));
  assert.deepEqual(q.params, [CODE, 1, "sales", "anh.png"]);
});

test("put/delete không đòi dòng attachment (PUT chạy trước khi lưu, DELETE sau khi DB đã xóa)", async () => {
  attachmentFound = false;
  assert.equal(await checkStorageAccess(input("put", "SALES")), true);
  assert.equal(await checkStorageAccess(input("delete", "SALES")), true);
  assert.ok(!queries.some((x) => /quotation_attachments/.test(x.text)));
});

test("đã gửi: SALES chủ vẫn get được, không put/delete section sales", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  assert.equal(await checkStorageAccess(input("get", "SALES")), true);
  assert.equal(await checkStorageAccess(input("put", "SALES")), false);
  assert.equal(await checkStorageAccess(input("delete", "SALES")), false);
});

test("đã gửi: role đọc được thì get được; ADMIN chỉ get", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  for (const role of ["ADMIN", "DIRECTOR", "EXECUTOR", "QA", "R&D", "ACCOUNTING"]) {
    assert.equal(await checkStorageAccess(input("get", role)), true, role);
  }
  assert.equal(await checkStorageAccess(input("put", "ADMIN", { section: "qa" })), false);
  assert.equal(await checkStorageAccess(input("delete", "ADMIN", { section: "qa" })), false);
});

test("đã gửi: section sales chỉ SALES chủ khi còn nháp → QA không put file sales", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  assert.equal(await checkStorageAccess(input("put", "QA")), false);
});

test("chỉ sales/rnd/executor_consolidation có tệp: section khác get → 404 (allowed false), put/delete → forbidden (403), mọi role", async () => {
  for (const status of ["qa_rnd_review", "executor_consolidation", "approved"]) {
    quotationRow.workflow_status = status;
    for (const section of ["qa"]) {
      for (const role of ["SALES", "QA", "R&D", "EXECUTOR", "DIRECTOR", "ACCOUNTING", "ADMIN"]) {
        assert.deepEqual(await storageAccessDecision(input("get", role, { section })), { allowed: false }, `${role} get ${section}`);
        for (const op of ["put", "delete"]) {
          assert.deepEqual(
            await storageAccessDecision(input(op, role, { section })),
            { allowed: false, forbidden: true },
            `${role} ${op} ${section}`
          );
        }
      }
    }
  }
  // Section `accounting` (055) và `executor_intake` (060) đã bỏ: không còn là key hợp lệ.
  assert.equal(await checkStorageAccess(input("get", "ACCOUNTING", { section: "accounting" })), false);
  assert.equal(parseInput(input("get", "EXECUTOR", { section: "executor_intake" })), null);
});

test("get sales/rnd/executor_consolidation: mọi role đọc được báo giá đều tải được", async () => {
  quotationRow.workflow_status = "approved";
  for (const section of ["sales", "rnd", "executor_consolidation"]) {
    for (const role of ["QA", "R&D", "EXECUTOR", "DIRECTOR", "ACCOUNTING", "ADMIN"]) {
      assert.equal(await checkStorageAccess(input("get", role, { section })), true, `${role} get ${section}`);
    }
  }
});

test("section rnd (QUO-07): chỉ R&D put/delete khi qa_rnd_review; role khác → forbidden (s3 trả 403)", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  const rnd = { section: "rnd" };
  for (const op of ["put", "delete"]) {
    assert.deepEqual(await storageAccessDecision(input(op, "R&D", rnd)), { allowed: true }, op);
    for (const role of ["QA", "EXECUTOR", "DIRECTOR", "ACCOUNTING", "ADMIN"]) {
      assert.deepEqual(
        await storageAccessDecision(input(op, role, rnd)),
        { allowed: false, forbidden: true },
        `${role} ${op}`
      );
    }
  }
  // SALES chủ đọc được báo giá đã gửi nhưng không phải R&D → forbidden.
  assert.deepEqual(await storageAccessDecision(input("put", "SALES", rnd)), { allowed: false, forbidden: true });
  // get vẫn theo quyền đọc.
  assert.deepEqual(await storageAccessDecision(input("get", "QA", rnd)), { allowed: true });
});

test("section rnd: R&D ngoài qa_rnd_review → forbidden; nháp (R&D không đọc được) → chỉ allowed false (404)", async () => {
  for (const status of ["executor_consolidation", "approved", "cancelled"]) {
    quotationRow.workflow_status = status;
    assert.deepEqual(
      await storageAccessDecision(input("put", "R&D", { section: "rnd" })),
      { allowed: false, forbidden: true },
      status
    );
  }
  quotationRow.workflow_status = "draft";
  assert.deepEqual(await storageAccessDecision(input("put", "R&D", { section: "rnd" })), { allowed: false });
});

test("section executor_consolidation (QUO-08): chỉ EXECUTOR put/delete khi executor_consolidation; role khác → forbidden", async () => {
  quotationRow.workflow_status = "executor_consolidation";
  const ex = { section: "executor_consolidation" };
  for (const op of ["put", "delete"]) {
    assert.deepEqual(await storageAccessDecision(input(op, "EXECUTOR", ex)), { allowed: true }, op);
    for (const role of ["QA", "R&D", "SALES", "ADMIN"]) {
      assert.deepEqual(await storageAccessDecision(input(op, role, ex)), { allowed: false, forbidden: true }, `${role} ${op}`);
    }
  }
  assert.deepEqual(await storageAccessDecision(input("get", "SALES", ex)), { allowed: true });
  for (const status of ["qa_rnd_review", "approved", "rejected", "closed", "cancelled"]) {
    quotationRow.workflow_status = status;
    assert.deepEqual(await storageAccessDecision(input("put", "EXECUTOR", ex)), { allowed: false, forbidden: true }, status);
  }
});

test("section qa (QUO-06): không ai put/get/delete, kể cả file cũ", async () => {
  quotationRow.workflow_status = "qa_rnd_review";
  for (const role of ["QA", "R&D", "SALES", "EXECUTOR"]) {
    for (const op of ["put", "get", "delete"]) {
      assert.equal(await checkStorageAccess(input(op, role, { section: "qa" })), false, `${role} ${op}`);
    }
  }
});

test("đã chốt hoặc hủy: không ai put/delete; vẫn get được", async () => {
  for (const status of ["approved", "rejected", "cancelled"]) {
    quotationRow.workflow_status = status;
    assert.equal(await checkStorageAccess(input("put", "R&D", { section: "rnd" })), false, status);
    assert.equal(await checkStorageAccess(input("delete", "R&D", { section: "rnd" })), false, status);
    assert.equal(await checkStorageAccess(input("get", "R&D", { section: "rnd" })), true, status);
  }
});

test("không có claims hoặc role không thuộc quotation → không được, không chạm DB", async () => {
  assert.equal(await checkStorageAccess(input("get", "SALES", { requestContext: undefined })), false);
  assert.equal(await checkStorageAccess(input("get", "GUEST")), false);
  assert.equal(queries.length, 0);
});

test("parseInput: dữ liệu sai → null", () => {
  const ok = input("get", "SALES");
  assert.ok(parseInput(ok));
  for (const bad of [
    { operation: "copy" },
    { quotationCode: "BG-261204-123-01" },
    { lineNumber: 0 },
    { lineNumber: "1" },
    { section: "other" },
    { fileName: "" },
    { fileName: "a/b.png" },
  ]) {
    assert.equal(parseInput({ ...ok, ...bad }), null, JSON.stringify(bad));
  }
});

test.describe("handler: event nội bộ từ Lambda s3", () => {
  const event = (extra = {}) => ({ source: "inla.s3", action: "checkStorageAccess", ...input("get", "SALES"), ...extra });

  test("trả { allowed } thay vì response HTTP", async () => {
    assert.deepEqual(await handler(event()), { allowed: true });
    quotationRow = null;
    assert.deepEqual(await handler(event()), { allowed: false });
  });

  test("action lạ → allowed false", async () => {
    const res = await handler(event({ action: "deleteEverything" }));
    assert.equal(res.allowed, false);
  });

  test("thiếu DATABASE_URL → ném lỗi để s3 trả 500", async () => {
    dbConfigured = false;
    await assert.rejects(() => handler(event()), /DATABASE_URL/);
  });

  test("lỗi DB → ném lỗi, không thành allowed false", async () => {
    dbError = new Error("connection refused");
    await assert.rejects(() => handler(event()), /connection refused/);
  });

  test("có routeKey thì không vào nhánh nội bộ (trình duyệt không giả được)", async () => {
    const res = await handler({ ...event(), routeKey: "POST /storage/presign" });
    assert.equal(res.statusCode, 404);
  });
});
