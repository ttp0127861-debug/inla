import { NON_SALES_ROLES, type NonSalesRole } from "../../lib/accounts.ts";
import { apiCall, ATTACHMENTS_BUCKET, putToUrl, session } from "../../lib/client.ts";
import { createDraftViaApi, draftBody, objectStatus, readLineSales, RUN_TAG, validDraftRefs } from "../../lib/data.ts";
import { PNG } from "../../lib/files.ts";
import { codesCleanedAfterAll, expect, test } from "../../lib/test.ts";

/**
 * G. Ma trận quyền trên một nháp của Sales (phần API): mọi role khác (ADMIN, DIRECTOR, QA, R&D, ACCOUNTING, EXECUTOR)
 * không tạo, sửa, xóa, gửi, xem được nháp; nháp không bị đổi. Phần UI (màn tạo/sửa bị chặn, nút Xóa nháp ẩn) là unit test
 * (`routeAccess.test.ts`, `quotationListUi.test.tsx`); SIT chỉ còn một role đại diện ở `sale-submit/g-roles.spec.ts`.
 *
 * Mã lỗi theo `backend/quotation`: hành động chỉ của SALES → 403 (`requireSales` chạy trước);
 * đọc nháp → 404 (nháp chỉ chủ thấy); ADMIN bị chặn mọi mutation workflow → 403.
 * Nháp dựng bằng API như frontend Lưu nháp: POST kèm metadata tệp, rồi presign PUT và PUT lên S3.
 */
test.describe.configure({ mode: "serial" });

const NAME = `${RUN_TAG} G`;
const FILE = "g1.png";

test.describe("G. Quyền theo role trên nháp", () => {
  let code = "";
  let body: Record<string, unknown> = {};
  const leftovers = codesCleanedAfterAll();

  test.beforeAll(async () => {
    const sales = session("sales");
    const refs = await validDraftRefs(sales);
    code = await createDraftViaApi(
      sales,
      draftBody(refs, [{ lineNumber: 1, itemName: NAME, attachments: [{ fileName: FILE, mimeType: "image/png", size: PNG.length }] }]),
    );
    leftovers.push(code);
    const key = `quotations/${code}/1/sales/${FILE}`;
    const signed = await apiCall(sales, "POST", "/storage/presign", {
      action: "put",
      bucket: ATTACHMENTS_BUCKET,
      objectKey: key,
      contentType: "image/png",
      contentLength: PNG.length,
    });
    expect(signed.status, `presign put ${key}: ${JSON.stringify(signed.json)}`).toBe(200);
    expect(await putToUrl((signed.json as { url: string }).url, PNG, "image/png"), `PUT S3 ${key}`).toBe(200);
    body = draftBody(refs, [{ lineNumber: 1, itemName: `${NAME} bị ghi đè` }]);
  });

  // Một test cho cả 6 role (gọi qua phiên dùng lại theo role); `expect.soft` ghi role + request để một lần chạy báo đủ.
  test("G-api @role mọi role khác: tạo/sửa/xóa/gửi nháp → 403; đọc nháp → 404", async () => {
    test.setTimeout(60_000); // 6 role × 11 request tuần tự, 20 giây không đủ trên GitHub runner
    for (const role of NON_SALES_ROLES) {
      const api = session(role);
      const isAdmin = role === "admin";
      const checks: [string, string, unknown, number][] = [
        ["POST", "/quotations", body, 403],
        ["PUT", `/quotations/${code}`, body, 403],
        ["DELETE", `/quotations/${code}`, undefined, 403],
        ["POST", `/quotations/${code}/submit`, {}, 403],
        ["POST", `/quotations/${code}/clone`, {}, 403],
        ["POST", `/quotations/${code}/resubmit/prepare`, {}, 403],
        ["GET", `/quotations/${code}`, undefined, 404],
        ["GET", `/quotations/${code}/line-items/1/sales`, undefined, 404],
        // ADMIN: hủy là quyền của ADMIN nhưng nháp không hiện với ADMIN → 404; role khác → 403.
        ["POST", `/quotations/${code}/cancel`, {}, isAdmin ? 404 : 403],
        // ADMIN chỉ đọc với mutation workflow → 403; role khác không thấy nháp → 404.
        ["POST", `/quotations/${code}/attachments/confirm`, { fileName: "x.png", mimeType: "image/png", size: 1, section: "sales", lineNumber: 1 }, isAdmin ? 403 : 404],
        ["DELETE", `/quotations/${code}/attachments/1`, undefined, isAdmin ? 403 : 404],
      ];
      for (const [method, path, payload, expected] of checks) {
        const res = await apiCall(api, method, path, payload);
        expect.soft(res.status, `${role} ${method} ${path}`).toBe(expected);
      }
    }
  });

  // Thay phần «danh sách không có nháp» của SIT G-{role} UI: danh sách trả về cho role khác không chứa nháp của Sales.
  test("G-list @role mọi role khác: GET /quotations?workflowStatus=draft → 200 hoặc 403, không chứa nháp của Sales", async () => {
    test.setTimeout(60_000);
    for (const role of NON_SALES_ROLES) {
      const res = await apiCall(session(role), "GET", "/quotations?workflowStatus=draft&pageSize=100");
      expect.soft([200, 403], `${role} GET /quotations?workflowStatus=draft`).toContain(res.status);
      if (res.status === 200) {
        const codes = ((res.json as { quotations?: { code: string }[] }).quotations ?? []).map((q) => q.code);
        expect.soft(codes, `${role}: danh sách không có nháp ${code}`).not.toContain(code);
      }
    }
  });

  const ownMutations: Record<NonSalesRole, [string, string, unknown][]> = {
    admin: [],
    accounting: [],
    qa: [
      // QA chỉ còn một route ghi (PUT /qa, mọi dòng); body hợp lệ để case kiểm đúng việc chặn trên nháp.
      ["PUT", "/qa", { lineItems: [{ lineNumber: 1, includesQaDetail: false }] }],
      ["POST", "/tasks/qa_rnd_review/start", {}],
    ],
    rnd: [
      // R&D chỉ còn một route ghi (PUT /rnd, mọi dòng; route theo dòng đã bỏ ở 053).
      ["PUT", "/rnd", { lineItems: [{ lineNumber: 1, includesRndDetail: false }] }],
      ["POST", "/tasks/qa_rnd_review/start", {}],
    ],
    // DIRECTOR chỉ đọc báo giá (`055`): không còn API ghi riêng.
    director: [],
    executor: [
      // EXECUTOR chỉ còn một route ghi (PUT /executor/consolidation, mọi dòng; route intake đã bỏ ở 054).
      ["PUT", "/executor/consolidation", { lineItems: [{ lineNumber: 1, includesExecutorDetail: false }] }],
      ["POST", "/tasks/executor_consolidation/start", {}],
    ],
  };

  test("G-own @role QA, R&D, EXECUTOR: API nghiệp vụ của chính role trên nháp → 4xx (nháp chưa gửi, không hiện)", async () => {
    for (const role of ["qa", "rnd", "executor"] as const) {
      const api = session(role);
      for (const [method, suffix, payload] of ownMutations[role]) {
        const res = await apiCall(api, method, `/quotations/${code}${suffix}`, payload);
        expect(res.status, `${role} ${method} ${suffix}`).toBeGreaterThanOrEqual(400);
        expect(res.status, `${role} ${method} ${suffix} không được lỗi 5xx`).toBeLessThan(500);
      }
    }
  });

  test(
    "G-s3 @role presign get/put/delete file của nháp bởi role khác → 404 (s3 hỏi quotation quyền với báo giá cha)",
    async () => {
      const key = `quotations/${code}/1/sales/${FILE}`;
      for (const role of NON_SALES_ROLES) {
        const api = session(role);
        // Chỉ xin URL, không bao giờ gọi URL nhận được (tránh xóa/ghi đè file thật nếu lỗ hổng còn).
        for (const req of [
          { action: "get", bucket: ATTACHMENTS_BUCKET, objectKey: key },
          { action: "put", bucket: ATTACHMENTS_BUCKET, objectKey: key, contentType: "image/png", contentLength: 10 },
          { action: "delete", bucket: ATTACHMENTS_BUCKET, objectKey: key },
        ]) {
          const res = await apiCall(api, "POST", "/storage/presign", req);
          expect.soft(res.status, `${role} presign ${req.action}`).toBe(404);
        }
      }
    },
  );

  test("G-intact sau mọi thao tác của role khác, nháp của Sales không đổi (dòng, tên SP, file)", async () => {
    const api = session("sales");
    const line = await readLineSales(api, code, 1);
    expect(line.status).toBe(200);
    expect(line.files).toEqual([FILE]);
    const detail = await apiCall(api, "GET", `/quotations/${code}`);
    expect(detail.status).toBe(200);
    expect(JSON.stringify(detail.json)).toContain(NAME);
    expect(JSON.stringify(detail.json)).not.toContain("bị ghi đè");
    expect(await objectStatus(api, `quotations/${code}/1/sales/${FILE}`)).toBe(200);
  });
});
