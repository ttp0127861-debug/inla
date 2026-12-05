import { test, expect, useSitCustomer, createDraftFor, uiReadyLine, revisionsOf, readDetail } from "../../lib/sale-submit.ts";
import { API_URL, apiCall } from "../../lib/fixtures.ts";
import { RUN_TAG, openEdit, submitButton } from "../../lib/app.ts";

/** SS-I. Song song và idempotency. */
const sit = useSitCustomer();

test.describe("SS-I. Song song", () => {
  test("SS-I1 hai submit song song: một 200, một 409; đúng 2 task và 1 revision", async ({ page, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} I1`)]);
    tracked.push(code);
    const statuses = await page.evaluate(
      async ({ url }) => {
        const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
        const token = key ? localStorage.getItem(key) : null;
        const call = () => fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: "{}" }).then((r) => r.status);
        return Promise.all([call(), call()]);
      },
      { url: `${API_URL}/quotations/${code}/submit` },
    );
    expect([...statuses].sort()).toEqual([200, 409]);
    const detail = await readDetail(page, code);
    expect(detail.tasks).toHaveLength(2);
    expect(await revisionsOf(page, code)).toHaveLength(1);
  });

  test("SS-I2 hai tab: tab A gửi trước, tab B bấm «Lưu & xử lý» → PUT 409, banner, trạng thái không đổi thêm", async ({ page, context, tracked }) => {
    const code = await createDraftFor(page, sit(), [uiReadyLine(1, `${RUN_TAG} I2`)]);
    tracked.push(code);
    const tabB = await context.newPage();
    try {
      await openEdit(page, code);
      await openEdit(tabB, code);
      await submitButton(page).click();
      await expect(page).toHaveURL(new RegExp(`/quotations/${code}$`), { timeout: 45_000 });
      const put = tabB.waitForResponse((r) => r.request().method() === "PUT" && r.url().endsWith(`/quotations/${code}`), { timeout: 20_000 });
      await submitButton(tabB).click();
      expect((await put).status()).toBe(409);
      await expect(tabB.getByText(/Conflict|draft|đã|không/i).first()).toBeVisible({ timeout: 20_000 });
      expect(await revisionsOf(page, code)).toHaveLength(1);
      expect((await apiCall(page, "GET", `/quotations/${code}`)).status).toBe(200);
    } finally {
      await tabB.close();
    }
  });
});
