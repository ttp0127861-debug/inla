import { test, expect, prepared, useSitCustomer } from "../../lib/test.ts";
import { apiCall, session } from "../../lib/client.ts";
import { anyPageContains, createDraftFor, requireSales2, RUN_TAG, submittableLine, submitViaApi } from "../../lib/data.ts";
import type { Role } from "../../lib/accounts.ts";

/**
 * SS-D. Chuyển giao sau submit (chỉ đọc, đúng phạm vi đã chốt): Sales thấy trạng thái, QA/R&D thấy task chung qa_rnd_review,
 * các role khác thấy báo giá, Sales khác không thấy. Case UI (màn xem không có nút sửa, SS-D2, SS-D3) ở bộ SIT.
 * Gọi API qua phiên dùng lại theo role.
 */
const sit = useSitCustomer();
let code = "";
const ready = prepared(async (codes) => {
  const sales = session("sales");
  code = await createDraftFor(sales, sit(), [submittableLine(1, `${RUN_TAG} D`)]);
  codes.push(code);
  expect((await submitViaApi(sales, code)).status).toBe(200);
});
test.beforeEach(() => ready());

const READERS: Role[] = ["sales", "admin", "director", "executor", "qa", "rnd", "accounting"];

test.describe("SS-D. Chuyển giao sang role khác", () => {
  for (const role of READERS) {
    test(`SS-D1 ${role}: đọc được báo giá qa_rnd_review qua GET và danh sách`, async () => {
      const api = session(role);
      const got = await apiCall(api, "GET", `/quotations/${code}`);
      expect(got.status).toBe(200);
      expect((got.json as { quotation: { workflowStatus: string } }).quotation.workflowStatus).toBe("qa_rnd_review");
      expect(await anyPageContains(api, "/quotations?workflowStatus=qa_rnd_review", code), "danh sách qa_rnd_review có báo giá").toBe(true);
    });
  }

  for (const role of ["qa", "rnd"] as const) {
    test(`SS-D1 ${role}: hộp task có báo giá với task chung qa_rnd_review`, async () => {
      // Hộp task sắp theo deadline: task mới nằm cuối, nên đọc mọi trang.
      expect(await anyPageContains(session(role), "/tasks", code), "hộp task có báo giá").toBe(true);
    });
  }

  test("SS-D1 sales2: không thấy báo giá (GET 404, danh sách không có)", async () => {
    requireSales2();
    const api = session("sales2");
    expect((await apiCall(api, "GET", `/quotations/${code}`)).status).toBe(404);
    expect(await anyPageContains(api, "/quotations?workflowStatus=qa_rnd_review", code), "danh sách của sales2").toBe(false);
  });
});
