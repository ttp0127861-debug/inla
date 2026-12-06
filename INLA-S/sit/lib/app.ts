import { expect, type Locator, type Page } from "@playwright/test";

export const CODE_RE = /QUO-\d{6}-\d{3}-\d{2,3}/;

/** Tiền tố tên SP của mỗi lần chạy, để lọc dữ liệu SIT trên dev. */
export const RUN_TAG = `SIT-${process.env.GITHUB_RUN_ID || new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;

export function toast(page: Page, text: string | RegExp): Locator {
  return page.getByText(text).first();
}

/**
 * Mở form tạo nháp và chọn khách hàng: `customerQuery`, hoặc `SIT_CUSTOMER_QUERY`, mặc định khách đầu tiên có người liên hệ chính.
 * `pickContact: false` để giữ trống người liên hệ (khách nhiều người liên hệ).
 */
export async function openNewDraft(page: Page, opts: { customerQuery?: string; pickContact?: boolean } = {}): Promise<void> {
  await page.goto("/quotations/new");
  const customer = page.getByRole("combobox", { name: /Tìm khách hàng|Nhập tên hoặc mã KH/ });
  await expect(customer).toBeEnabled();
  await customer.click();
  const query = opts.customerQuery ?? process.env.SIT_CUSTOMER_QUERY?.trim();
  if (query) await customer.fill(query);
  const option = page.getByRole("option").filter({ hasNotText: /Không có|Không tìm thấy/ }).first();
  await expect(option, "Sales test cần ít nhất một khách hàng có người liên hệ chính").toBeVisible({ timeout: 20_000 });
  await option.click();
  if (opts.pickContact !== false) await pickContactIfNeeded(page);
  await expect(page.getByRole("button", { name: "Thêm dòng SKU" })).toBeVisible();
}

/**
 * Dòng báo giá `code` trong «Danh sách báo giá» của dashboard Sales. Danh sách xếp theo trạng thái (nháp trước,
 * `qa_rnd_review` gần cuối) rồi mới theo ngày tạo, mỗi trang 20 dòng, cuộn tới cuối thì tải trang sau. Vì vậy dòng có thể
 * không nằm ở trang 1 tùy lượng dữ liệu: cuộn tải thêm cho tới khi thấy dòng hoặc hết danh sách (không còn vùng «tải thêm»).
 * Kết quả chỉ phụ thuộc dòng có trong danh sách hay không, không phụ thuộc nó ở trang mấy.
 */
export async function dashboardQuotationRow(page: Page, code: string): Promise<Locator> {
  const rows = page.getByRole("row").filter({ hasText: CODE_RE });
  const row = page.getByRole("row").filter({ hasText: code });
  const more = page.getByTestId("sales-quote-list-more");
  await expect(rows.first(), "dashboard đã tải trang 1").toBeVisible({ timeout: 30_000 });
  for (;;) {
    if ((await row.count()) > 0) break;
    if ((await more.count()) === 0) break; // hết danh sách
    const before = await rows.count();
    await more.scrollIntoViewIfNeeded();
    await expect
      .poll(async () => (await rows.count()) > before || (await more.count()) === 0 || (await more.getByRole("alert").count()) > 0, {
        message: "cuộn tới cuối phải tải thêm trang hoặc báo hết danh sách",
        timeout: 30_000,
      })
      .toBe(true);
    await expect(more.getByRole("alert"), "tải thêm trang dashboard không được lỗi").toHaveCount(0);
  }
  await expect(row, `dashboard (mọi trang) phải có dòng ${code}`).toBeVisible();
  return row;
}

/** Ô chọn người liên hệ (chỉ có khi khách có từ 2 người liên hệ). */
export function contactSelect(page: Page): Locator {
  return page.locator("select").filter({ has: page.locator("option", { hasText: "Chọn người liên hệ" }) });
}

/** Khách có nhiều người liên hệ thì phải chọn tay; một người thì form tự chọn. */
export async function pickContactIfNeeded(page: Page): Promise<void> {
  const select = page.locator("select").filter({ has: page.locator("option", { hasText: "Chọn người liên hệ" }) });
  await page.waitForTimeout(500);
  if ((await select.count()) === 0) return;
  await expect(select.locator("option").nth(1)).toBeAttached({ timeout: 15_000 });
  const value = await select.locator("option").nth(1).getAttribute("value");
  if (value) await select.selectOption(value);
}

/** Dòng SKU thứ `index` (0-based) trong bảng tóm tắt BM02. */
export function lineRow(page: Page, index: number): Locator {
  return lineToggle(page, index).locator("xpath=ancestor::tr[1]");
}

/** Nút mở/thu gọn của dòng thứ `index` (0-based); data-testid `bm02-{số dòng}-toggle`. */
export function lineToggle(page: Page, index: number): Locator {
  return page.locator('[data-testid^="bm02-"][data-testid$="-toggle"]').nth(index);
}

/** Số dòng (lineNumber) của dòng thứ `index`, đọc từ data-testid của nút mở/thu gọn. */
export async function lineNumberOf(page: Page, index: number): Promise<number> {
  const id = await lineToggle(page, index).getAttribute("data-testid");
  const m = id?.match(/^bm02-(\d+)-toggle$/);
  if (!m) throw new Error(`Không đọc được số dòng của dòng ${index}: ${id}`);
  return Number(m[1]);
}

/** Ô nhập của dòng theo tên trường (data-testid `bm02-{số dòng}-{name}`). */
export function lineField(page: Page, lineNumber: number, name: string): Locator {
  return page.getByTestId(`bm02-${lineNumber}-${name}`);
}

export async function fillLine(page: Page, index: number, values: { name?: string; quantity?: string }): Promise<void> {
  const row = lineRow(page, index);
  if (values.name !== undefined) await row.getByLabel("Tên SP", { exact: true }).fill(values.name);
  if (values.quantity !== undefined) await row.getByLabel("Số lượng", { exact: true }).fill(values.quantity);
}

export async function addLine(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Thêm dòng SKU" }).click();
}

export async function expandLine(page: Page, index: number): Promise<void> {
  const toggle = lineToggle(page, index);
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

export async function collapseLine(page: Page, index: number): Promise<void> {
  const toggle = lineToggle(page, index);
  if ((await toggle.getAttribute("aria-expanded")) === "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
}

export async function removeLine(page: Page, index: number): Promise<void> {
  await page.getByRole("button", { name: "Xóa SKU" }).nth(index).click();
}

/**
 * Ô chọn file của dòng đang mở. Chỉ dùng khi đúng một dòng đang mở,
 * vì mỗi dòng mở có một ô «Đính kèm file».
 */
export async function attachToOpenLine(page: Page, paths: string[]): Promise<void> {
  const input = page.getByLabel("Đính kèm file", { exact: true });
  await expect(input).toHaveCount(1);
  await input.setInputFiles(paths);
}

export function saveDraftButton(page: Page): Locator {
  return page.getByTestId("quote-save-draft");
}

export function submitButton(page: Page): Locator {
  return page.getByTestId("quote-submit");
}

/** Bấm Lưu nháp, chờ về dashboard và toast thành công; trả mã báo giá. */
export async function saveDraftAndWait(page: Page, timeout = 30_000): Promise<string> {
  await saveDraftButton(page).click();
  await expect(page).toHaveURL(/\/dashboard/);
  const ok = toast(page, /Đã lưu nháp QUO-\d{6}-\d{3}-\d{2,3}\./);
  await expect(ok).toBeVisible({ timeout });
  const code = (await ok.textContent())?.match(CODE_RE)?.[0];
  if (!code) throw new Error("Không đọc được mã báo giá từ toast.");
  return code;
}

export async function openEdit(page: Page, code: string): Promise<void> {
  await page.goto(`/quotations/${code}/edit`);
  await expect(page.getByRole("button", { name: /Mở rộng dòng|Thu gọn dòng/ }).first()).toBeVisible({ timeout: 30_000 });
}

/** Xóa nháp qua UI dashboard (nút «Xóa nháp» → hộp xác nhận → «Xóa»). Dùng để dọn dữ liệu cuối test. */
export async function deleteDraftViaDashboard(page: Page, code: string): Promise<void> {
  await page.goto("/dashboard");
  const row = page.getByRole("row").filter({ hasText: code });
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole("button", { name: "Xóa nháp" }).click();
  await expect(page.getByRole("heading", { name: "Xác nhận xóa nháp" })).toBeVisible();
  const done = page.waitForResponse((r) => r.request().method() === "DELETE" && r.url().endsWith(`/quotations/${code}`), { timeout: 20_000 });
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  expect((await done).status()).toBe(204);
  await expect(page.getByRole("row").filter({ hasText: code })).toHaveCount(0);
}
