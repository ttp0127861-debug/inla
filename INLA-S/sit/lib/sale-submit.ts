import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { hasAccount, loadAccounts, storageStatePath, type Role } from "./accounts.ts";
import { apiCall, API_URL, pageAs, SUBMITTABLE_LINE, test as base } from "./fixtures.ts";
import { expandLine, lineRow, submitButton } from "./app.ts";

export { expect };

/** Khách SIT riêng của sale-submit: tạo một lần, các lần sau dùng lại (không tạo thêm). */
export const SIT_CUSTOMER_NAME = "SIT sale-submit";
const SIT_CUSTOMER_TAX_ID = "9999000001";
const SIT_CONTACTS = [
  { fullName: "SIT Liên hệ chính", phone: "0900000001", isPrimary: true },
  { fullName: "SIT Liên hệ phụ", phone: "0900000002", isPrimary: false },
];

export type SitCustomer = {
  id: string;
  code: string;
  name: string;
  primaryContactId: string;
  secondContactId: string;
};

type Fixtures = {
  /**
   * Mã báo giá của test (nháp hoặc đã gửi). Cuối test: nháp thì Sales chủ xóa, đã gửi thì ADMIN cancel.
   * Báo giá đã gửi không xóa được, nên mọi mã phải được đẩy vào đây.
   */
  tracked: string[];
};

export const test = base.extend<Fixtures>({
  tracked: async ({ browser }, use) => {
    const codes: string[] = [];
    await use(codes);
    await cleanupTracked(browser, codes);
  },
});

/** Dọn: GET bằng Sales chủ (và Sales2 nếu có) để biết trạng thái. Nháp → DELETE, còn lại → ADMIN cancel. */
export async function cleanupTracked(browser: Browser, codes: string[]): Promise<void> {
  if (!codes.length) return;
  const sales = await pageAs(browser, "sales");
  const admin = await pageAs(browser, "admin");
  try {
    for (const code of [...new Set(codes.splice(0))]) {
      try {
        const got = await apiCall(sales.page, "GET", `/quotations/${code}`);
        if (got.status === 404) continue;
        const status = (got.json as { quotation?: { workflowStatus?: string } })?.quotation?.workflowStatus;
        if (status === "draft") {
          await apiCall(sales.page, "DELETE", `/quotations/${code}`);
        } else if (status !== "cancelled") {
          const res = await apiCall(admin.page, "POST", `/quotations/${code}/cancel`, {});
          if (res.status !== 200 && res.status !== 409) throw new Error(`cancel trả ${res.status}`);
        }
      } catch (error) {
        console.warn(`Không dọn được ${code}:`, error instanceof Error ? error.message : error);
      }
    }
  } finally {
    await sales.close();
    await admin.close();
  }
}

/** Case cần tài khoản `sales2` (test.sales2@inla.vn, nhóm SALES). Chưa có thì báo rõ thay vì lỗi đăng nhập. */
export function requireSales2(): void {
  if (!hasAccount("sales2")) {
    throw new Error("Thiếu tài khoản sales2 trong env/dev/.accounts (sales2=test.sales2@inla.vn, nhóm SALES). Tạo tài khoản rồi chạy lại.");
  }
}

export async function pageAsSales2(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  requireSales2();
  return pageAs(browser, "sales2");
}

export function salesEmail(role: Role = "sales"): string {
  return loadAccounts()[role].email;
}

/* ------------------------------------------------------------------ khách SIT */

type CustomerRow = { id: string; code: string; name: string; status: number };
type ContactRow = { id: string; fullName: string; isPrimary: boolean; status: number };

async function listSitContacts(admin: Page, code: string): Promise<ContactRow[]> {
  const res = await apiCall(admin, "GET", `/customers/${encodeURIComponent(code)}/contacts?pageSize=100`);
  expect(res.status, `GET contacts ${code}`).toBe(200);
  return (res.json as { contacts: ContactRow[] }).contacts;
}

/**
 * Khách SIT ở trạng thái chuẩn: đang hoạt động, 2 liên hệ đang hoạt động (1 chính), quan hệ với `sales` đang hiệu lực.
 * Có rồi thì dùng lại và đưa về trạng thái chuẩn (các case nhóm F có thể làm đổi). Chưa có thì tạo.
 */
export async function ensureSitCustomer(admin: Page): Promise<SitCustomer> {
  const found = await apiCall(admin, "GET", `/customers?q=${encodeURIComponent(SIT_CUSTOMER_NAME)}&pageSize=50`);
  expect(found.status, "GET /customers").toBe(200);
  let customer = (found.json as { customers: CustomerRow[] }).customers.find((c) => c.name === SIT_CUSTOMER_NAME);
  if (!customer) {
    const created = await apiCall(admin, "POST", "/customers", {
      customerType: "business",
      name: SIT_CUSTOMER_NAME,
      taxId: SIT_CUSTOMER_TAX_ID,
      province: "Hà Nội",
      phone: "0900000000",
      contacts: SIT_CONTACTS,
    });
    expect(created.status, `POST /customers ${JSON.stringify(created.json)}`).toBe(201);
    customer = (created.json as { customer: CustomerRow }).customer;
  }
  if (customer.status !== 1) {
    expect((await apiCall(admin, "POST", `/customers/${customer.code}/activate`, {})).status).toBe(200);
  }
  const contacts = await listSitContacts(admin, customer.code);
  for (const wanted of SIT_CONTACTS) {
    const row = contacts.find((c) => c.fullName === wanted.fullName);
    if (!row) {
      const res = await apiCall(admin, "POST", `/customers/${customer.code}/contacts`, wanted);
      expect(res.status, `POST contact ${wanted.fullName}`).toBe(201);
    } else if (row.status !== 1 || row.isPrimary !== wanted.isPrimary) {
      const res = await apiCall(admin, "PUT", `/customers/${customer.code}/contacts/${row.id}`, { status: 1, isPrimary: wanted.isPrimary });
      expect(res.status, `PUT contact ${wanted.fullName} ${JSON.stringify(res.json)}`).toBe(200);
    }
  }
  const rel = await apiCall(admin, "POST", `/customers/${customer.code}/sales`, { salesUsername: salesEmail("sales") });
  expect([201, 409], `add sales relation ${JSON.stringify(rel.json)}`).toContain(rel.status);

  const finalContacts = await listSitContacts(admin, customer.code);
  const primary = finalContacts.find((c) => c.fullName === SIT_CONTACTS[0]!.fullName)!;
  const second = finalContacts.find((c) => c.fullName === SIT_CONTACTS[1]!.fullName)!;
  return { id: customer.id, code: customer.code, name: customer.name, primaryContactId: primary.id, secondContactId: second.id };
}

export async function removeSalesRelation(admin: Page, customerCode: string, username: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/sales/${encodeURIComponent(username)}/remove`, {});
  expect(res.status, `remove relation ${JSON.stringify(res.json)}`).toBe(200);
}

export async function addSalesRelation(admin: Page, customerCode: string, username: string): Promise<void> {
  const res = await apiCall(admin, "POST", `/customers/${customerCode}/sales`, { salesUsername: username });
  expect([201, 409], `add relation ${JSON.stringify(res.json)}`).toContain(res.status);
}

/* ------------------------------------------------------------------ dữ liệu qua API */

/** Một dòng đủ điều kiện gửi, đã gắn tên theo lần chạy. */
export function submittableLine(lineNumber: number, name: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { ...SUBMITTABLE_LINE, lineNumber, itemName: name, ...overrides };
}

/**
 * Dòng đủ điều kiện gửi ở CẢ frontend và backend: thêm phủ bì, sản lượng, thùng/bó (frontend bắt buộc; backend chỉ cần lọt lòng đủ bộ hoặc phủ bì ≥ 2 chiều).
 * Dùng cho nháp tạo qua API rồi mở màn sửa bấm «Lưu & xử lý».
 */
export function uiReadyLine(lineNumber: number, name: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return submittableLine(lineNumber, name, {
    outerLengthMm: 320,
    outerWidthMm: 220,
    outerHeightMm: 170,
    productionVolume: 5000,
    productionVolumeUnit: "/tháng",
    unitsPerBundle: 50,
    ...overrides,
  });
}

export async function createDraftFor(page: Page, customer: SitCustomer, lines: Record<string, unknown>[], contactId = customer.primaryContactId): Promise<string> {
  const res = await apiCall(page, "POST", "/quotations", { customerId: customer.id, contactId, lineItems: lines });
  expect(res.status, `POST /quotations ${JSON.stringify(res.json)}`).toBe(201);
  return (res.json as { quotation: { code: string } }).quotation.code;
}

export async function submitViaApi(page: Page, code: string): Promise<{ status: number; json: unknown }> {
  return apiCall(page, "POST", `/quotations/${code}/submit`, {});
}

type Detail = {
  quotation: Record<string, unknown> & { code: string; workflowStatus: string; customerId?: string | null; contactId?: string | null };
  currentCycle?: Record<string, unknown> & { cycleType?: string; submittedAt?: string | null };
  tasks?: { taskType: string; taskStatus: string; slaDurationHours: number | null; slaStartedAt: string; slaDeadlineAt: string }[];
  lineItems: Record<string, unknown>[];
  customerSnapshot?: Record<string, unknown> | null;
};

export async function readDetail(page: Page, code: string): Promise<Detail> {
  const res = await apiCall(page, "GET", `/quotations/${code}`);
  expect(res.status, `GET /quotations/${code}`).toBe(200);
  return res.json as Detail;
}

export async function revisionsOf(page: Page, code: string): Promise<{ revisionCode: string }[]> {
  const res = await apiCall(page, "GET", `/quotations/${code}/revisions`);
  expect(res.status, `GET revisions ${code}`).toBe(200);
  return (res.json as { revisions: { revisionCode: string }[] }).revisions;
}

export async function eventsOf(page: Page, code: string): Promise<{ fromStatus: string; toStatus: string; actionType: string; actorRole: string }[]> {
  const res = await apiCall(page, "GET", `/quotations/${code}/history?pageSize=100`);
  expect(res.status, `GET history ${code}`).toBe(200);
  return (res.json as { events: { fromStatus: string; toStatus: string; actionType: string; actorRole: string }[] }).events;
}

/** Submit bị từ chối: báo giá vẫn là nháp, không sinh task, revision hay snapshot khách. */
export async function expectStillDraft(page: Page, code: string): Promise<void> {
  const d = await readDetail(page, code);
  expect(d.quotation.workflowStatus, `${code} phải còn draft`).toBe("draft");
  expect(d.quotation.customerId, "chưa chụp snapshot khách").toBeTruthy();
  expect(d.tasks ?? [], "không có task").toHaveLength(0);
  expect(await revisionsOf(page, code), "không có revision").toHaveLength(0);
}

/** Trạng thái sau submit thành công (đọc qua API, không truy vấn DB). */
export async function expectSubmitted(page: Page, code: string): Promise<Detail> {
  const d = await readDetail(page, code);
  expect(d.quotation.workflowStatus).toBe("qa_rnd_review");
  expect(d.currentCycle?.submittedAt, "cycle đã submit").toBeTruthy();
  expect(d.currentCycle?.cycleType).toBe("new");
  const types = (d.tasks ?? []).map((t) => t.taskType).sort();
  expect(types, "đúng 2 task QA và R&D").toEqual(["qa_review", "rnd_review"]);
  return d;
}

/* ------------------------------------------------------------------ điền form BM02 qua UI */

export type LineSpec = {
  name: string;
  quantity: string;
  quantityUnit?: string;
  productionVolume?: string;
  productionVolumeUnit?: string;
  /** Lọt lòng [dài, rộng, cao]; bỏ trống nếu chỉ nhập phủ bì. */
  inner?: [string, string, string];
  outer?: [string, string, string];
  layerCount?: "2" | "3" | "5" | "7";
  flute?: string;
  boxCategory?: string;
  boxStyle: string;
  /** Kết cấu giấy theo từng lớp; đúng `layerCount` phần tử. */
  paper: string[];
  burst: string;
  compression: string;
  weight: string;
  printColors?: string;
  inkBand?: string;
  moisture?: string;
  moistureTc?: string;
  lamination?: string;
  laminationTc?: string;
  outerCoating: string;
  outerCoatingTc?: string;
  delivery: string;
  note?: string;
  /** Thùng/bó (bắt buộc ở frontend). */
  unitsPerBundle: string;
  strapped?: boolean;
  /** Bó/pallet (bắt buộc khi chất pallet). */
  bundlesPerPallet?: string;
};

/**
 * Dòng hợp lệ tối thiểu theo catalog submit của frontend (document/ui/QUO/02/validations.md): sản lượng, ít nhất 2 chiều phủ bì,
 * thùng/bó và các ô bắt buộc; lọt lòng không bắt buộc ở frontend (backend chấp nhận lọt lòng đủ bộ HOẶC phủ bì ≥ 2 chiều).
 */
export function validLineSpec(name: string, overrides: Partial<LineSpec> = {}): LineSpec {
  return {
    name,
    quantity: "1000",
    productionVolume: "5000",
    outer: ["320", "220", "170"],
    unitsPerBundle: "50",
    layerCount: "3",
    flute: "B",
    boxStyle: "Thùng A1",
    paper: ["Mặt Kraft 150 gsm", "Sóng B 115 gsm", "Lót Test 135 gsm"],
    burst: "10",
    compression: "5",
    weight: "250",
    outerCoating: "Không",
    delivery: "Kho khách hàng",
    ...overrides,
  };
}

/** Phần chi tiết của dòng đã mở (hàng ngay sau dòng tóm tắt). */
export function detailOf(page: Page, index: number): Locator {
  return lineRow(page, index).locator("xpath=following-sibling::tr[1]");
}

/**
 * Điền một dòng SKU qua UI: ô trên bảng tóm tắt, rồi mở dòng và điền phần chi tiết.
 * Chỉ thao tác thật trên giao diện; không gọi API.
 */
export async function fillLineViaUi(page: Page, index: number, spec: LineSpec): Promise<void> {
  const row = lineRow(page, index);
  await row.getByLabel("Tên SP", { exact: true }).fill(spec.name);
  await row.getByLabel("Số lượng", { exact: true }).fill(spec.quantity);
  if (spec.quantityUnit) await row.getByLabel("Đơn vị số lượng").selectOption(spec.quantityUnit);
  if (spec.productionVolume) await row.getByLabel("Sản lượng", { exact: true }).fill(spec.productionVolume);
  if (spec.productionVolumeUnit) await row.getByLabel("Đơn vị sản lượng").selectOption(spec.productionVolumeUnit);
  const dims = async (kind: "lọt lòng" | "phủ bì", v?: [string, string, string]) => {
    if (!v) return;
    await row.getByLabel(`Chiều dài ${kind}`).fill(v[0]);
    await row.getByLabel(`Chiều rộng ${kind}`).fill(v[1]);
    await row.getByLabel(`Chiều cao ${kind}`).fill(v[2]);
  };
  await dims("lọt lòng", spec.inner);
  await dims("phủ bì", spec.outer);
  if (spec.layerCount) await row.getByLabel("Lớp", { exact: true }).selectOption(spec.layerCount);
  if (spec.flute) await row.getByLabel("Sóng", { exact: true }).selectOption(spec.flute);

  await expandLine(page, index);
  const d = detailOf(page, index);
  if (spec.boxCategory) {
    await d.getByRole("button", { name: "Loại thùng" }).click();
    await page.getByRole("listbox", { name: "Loại thùng" }).getByRole("button", { name: new RegExp(`^${spec.boxCategory}`) }).click();
  }
  await d.getByLabel("Kiểu dáng thùng", { exact: true }).fill(spec.boxStyle);
  for (const [i, text] of spec.paper.entries()) await d.getByLabel(`Kết cấu giấy ${i + 1}`, { exact: true }).fill(text);
  await d.getByLabel("Bục", { exact: true }).fill(spec.burst);
  await d.getByLabel("Nén", { exact: true }).fill(spec.compression);
  await d.getByLabel("Trọng lượng", { exact: true }).fill(spec.weight);
  if (spec.printColors) await d.getByLabel("Số màu mực", { exact: true }).selectOption(spec.printColors);
  if (spec.inkBand) await d.getByLabel("Diện tích phủ mực", { exact: true }).selectOption(spec.inkBand);
  if (spec.moisture) await d.getByLabel("Chống thấm", { exact: true }).selectOption(spec.moisture);
  if (spec.moistureTc) await d.getByLabel("TC chống thấm", { exact: true }).fill(spec.moistureTc);
  if (spec.lamination) await d.getByLabel("Cán màng", { exact: true }).selectOption(spec.lamination);
  if (spec.laminationTc) await d.getByLabel("TC cán màng", { exact: true }).fill(spec.laminationTc);
  await d.getByLabel("Lớp phủ ngoài", { exact: true }).fill(spec.outerCoating);
  if (spec.outerCoatingTc) await d.getByLabel("TC lớp phủ ngoài", { exact: true }).fill(spec.outerCoatingTc);
  await d.getByLabel("Thùng/bó", { exact: true }).fill(spec.unitsPerBundle);
  if (spec.strapped) {
    await d.getByLabel("Chất xá", { exact: true }).check();
    await d.getByLabel("Bó/pallet", { exact: true }).fill(spec.bundlesPerPallet ?? "10");
  }
  await d.getByLabel("Địa điểm giao", { exact: true }).fill(spec.delivery);
  if (spec.note) await d.getByLabel("Ghi chú", { exact: true }).fill(spec.note);
}

/** Chọn khách SIT trên form tạo mới (và liên hệ nếu cần chọn tay). `contactName` để chọn liên hệ cụ thể. */
export async function openNewFormForSitCustomer(page: Page, contactName?: string): Promise<void> {
  await page.goto("/quotations/new");
  const customer = page.getByRole("combobox", { name: /Tìm khách hàng|Nhập tên hoặc mã KH/ });
  await expect(customer).toBeEnabled();
  await customer.click();
  await customer.fill(SIT_CUSTOMER_NAME);
  await page.getByRole("option").filter({ hasText: SIT_CUSTOMER_NAME }).first().click();
  const select = page.locator("select").filter({ has: page.locator("option", { hasText: "Chọn người liên hệ" }) });
  await expect(select).toBeVisible({ timeout: 15_000 });
  if (contactName) await select.selectOption({ label: contactName });
  else await select.selectOption({ label: SIT_CONTACTS[0]!.fullName });
  await expect(page.getByRole("button", { name: "Thêm dòng SKU" })).toBeVisible();
}

/** Bấm "Lưu & xử lý" và chờ sang màn xem `/quotations/{code}`; trả mã. */
export async function submitAndWait(page: Page, timeout = 45_000): Promise<string> {
  await submitButton(page).click();
  await expect(page).toHaveURL(/\/quotations\/QUO-\d{6}-\d{3}-\d{2,3}$/, { timeout });
  return page.url().match(/QUO-\d{6}-\d{3}-\d{2,3}/)![0];
}

/** Khách SIT dùng cho cả file spec: chuẩn bị (hoặc tạo) trong beforeAll, trả hàm đọc. */
export function useSitCustomer(): () => SitCustomer {
  let value: SitCustomer | undefined;
  test.beforeAll(async ({ browser }) => {
    const admin = await pageAs(browser, "admin");
    try {
      value = await ensureSitCustomer(admin.page);
    } finally {
      await admin.close();
    }
  });
  return () => {
    if (!value) throw new Error("Chưa chuẩn bị được khách SIT.");
    return value;
  };
}

/** Dọn các mã dùng chung giữa nhiều test của một file (tạo trong beforeAll). */
export function cleanupAfterAll(codes: string[]): void {
  test.afterAll(async ({ browser }) => {
    await cleanupTracked(browser, codes);
  });
}

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

export { storageStatePath, submitButton };
