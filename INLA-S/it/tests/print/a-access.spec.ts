import { test, expect, useSitCustomer, prepared } from "../../lib/test.ts";
import { apiCall, asRole, eachRole, urlStatus } from "../../lib/client.ts";
import { RUN_TAG, requireSales2, sales2Session } from "../../lib/data.ts";
import { ALL_ROLES, STATUSES, quotationAt, type Status } from "../../lib/rnd.ts";

/**
 * PRINT-A. In form Sales / QA / R&D ra PDF (`POST /quotations/{code}/print`): quyền đọc báo giá + trạng thái cho phép.
 *
 * - Role: ai đọc được báo giá thì được in (SALES chỉ báo giá của mình, người khác → 404; nháp chỉ Sales chủ đọc được).
 * - Trạng thái (409 nếu sai): sales ∈ {qa_rnd_review, executor_consolidation, approved, rejected, closed};
 *   qa và rnd ∈ {executor_consolidation, approved, rejected, closed}; draft và cancelled không bao giờ in.
 *   `closed` không dựng ở đây (cần Sales chốt); luật cho `closed` kiểm ở UT `print-form.test.js`.
 * - Validation body (form sai → 400) là UT, không lặp ở đây.
 *
 * Dữ liệu dựng một lần (`beforeAll`): mỗi trạng thái một báo giá, đi luồng thật. Case gọi API thật sinh file PDF thật
 * dưới `quotations/{code}/print/` (dọn cùng báo giá).
 */
const sit = useSitCustomer();
const data = prepared(async (codes) => {
  const list = await Promise.all(STATUSES.map((status) => quotationAt(sit(), codes, `${RUN_TAG} PRINT-A ${status}`, status)));
  return Object.fromEntries(STATUSES.map((s, i) => [s, list[i]])) as Record<Status, string>;
});
const at = (status: Status) => data()[status];

type Form = "sales" | "qa" | "rnd";
const FORMS: Form[] = ["sales", "qa", "rnd"];
const TECH_STATUSES = new Set<Status>(["executor_consolidation", "approved", "rejected"]);
const printable = (form: Form, status: Status) => (form === "sales" ? status === "qa_rnd_review" : false) || TECH_STATUSES.has(status);

const printPath = (code: string) => `/quotations/${code}/print`;

test.describe("PRINT-A. Quyền và trạng thái", () => {
  for (const status of STATUSES) {
    test(`PRINT-A1 @role ma trận form × role ở ${status}`, async () => {
      const code = at(status);
      for (const form of FORMS) {
        await eachRole(ALL_ROLES, async (api, role) => {
          // Nháp: chỉ Sales chủ đọc được; role khác → 404 (không lộ tồn tại). Sales chủ → 409 (draft không in).
          const expected = status === "draft" && role !== "sales" ? 404 : printable(form, status) ? 200 : 409;
          const res = await apiCall(api, "POST", printPath(code), { form });
          expect.soft(res.status, `${role} in ${form} ở ${status}: ${JSON.stringify(res.json)}`).toBe(expected);
          if (expected === 200) {
            const body = res.json as { url?: string; fileName?: string };
            expect.soft(body.url, `${role} ${form} url`).toMatch(/^https:\/\//);
            expect.soft(body.fileName, `${role} ${form} fileName`).toMatch(/\.pdf$/);
          }
        });
      }
    });
  }

  test("PRINT-A2 SALES không phải chủ báo giá → 404 (không lộ tồn tại)", async () => {
    requireSales2();
    const res = await apiCall(sales2Session(), "POST", printPath(at("approved")), { form: "sales" });
    expect(res.status).toBe(404);
  });

  test("PRINT-A3 happy path: url tải về đúng là PDF ngay (backend đợi file-generator xong); bấm lại cùng nội dung ra cùng file", async () => {
    const print = () => asRole("sales", (api) => apiCall(api, "POST", printPath(at("approved")), { form: "sales" }));
    const res = await print();
    expect(res.status).toBe(200);
    const url = (res.json as { url: string }).url;
    expect(await urlStatus(url), "file đã có trên S3 khi nhận url").toBe(200);
    const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 5)), "đầu file PDF").toBe("%PDF-");
    // Key theo hash nội dung: bấm lại không đổi dữ liệu thì cùng đường dẫn S3 (chỉ khác chữ ký và hạn của url).
    const again = ((await print()).json as { url: string }).url;
    expect(new URL(again).pathname, "cùng key").toBe(new URL(url).pathname);
  });
});
