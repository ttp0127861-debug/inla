import { apiJsonRequest, HttpRequestError } from "./http";

export type CustomerType = "business" | "individual";
export type CustomerEntityStatus = 0 | 1;
export type ContactEntityStatus = 0 | 1;

export type ApiCustomer = {
  id: string;
  code: string;
  customerType: CustomerType;
  name: string;
  shortName: string | null;
  taxId: string;
  phone: string | null;
  email: string | null;
  addressLine: string | null;
  province: string;
  website: string | null;
  notes: string | null;
  status: CustomerEntityStatus;
  createdAt: string;
  createdBy: string | null;
};

export type ApiContact = {
  id: string;
  customerId: string;
  fullName: string;
  jobTitle: string | null;
  department: string | null;
  email: string | null;
  phone: string;
  notes: string | null;
  isPrimary: boolean;
  status: ContactEntityStatus;
  createdAt: string;
  createdBy: string | null;
};

export type ApiCustomerHistorySnapshot = {
  version: number;
  snapshotAt: string;
  snapshotBy: string | null;
  id: string;
  code: string;
  customerType: CustomerType;
  name: string;
  shortName: string | null;
  taxId: string;
  phone: string | null;
  email: string | null;
  addressLine: string | null;
  province: string;
  website: string | null;
  notes: string | null;
  status: CustomerEntityStatus;
  createdAt: string;
  createdBy: string | null;
  contacts: ApiContact[];
};

export type ApiSalesRelation = {
  id: string;
  customerId: string;
  salesUsername: string;
  status: "active" | "inactive";
  createdAt: string;
  createdBy: string | null;
  endedAt: string | null;
  endedBy: string | null;
};

export type CustomerInput = {
  customerType: CustomerType;
  name: string;
  taxId: string;
  phone: string | null;
  email: string | null;
  addressLine: string | null;
  province: string;
  shortName?: string | null;
  website?: string | null;
  notes?: string | null;
};

export type CreateCustomerInput = CustomerInput & {
  contacts?: ContactInput[];
};

export type ContactInput = {
  fullName: string;
  email: string | null;
  phone: string;
  jobTitle?: string | null;
  department?: string | null;
  notes?: string | null;
  isPrimary?: boolean;
};

export type ListCustomersParams = {
  q?: string;
  customerType?: CustomerType;
  province?: string;
  status?: CustomerEntityStatus;
  hasPrimaryContact?: boolean;
  page?: number;
  pageSize?: number;
};

export class CustomersApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "CustomersApiError";
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  try {
    return await apiJsonRequest<T>(path, init);
  } catch (error) {
    if (error instanceof HttpRequestError) {
      const message =
        error.code === "NETWORK" ? "Không kết nối được máy chủ khách hàng." : error.message;
      throw new CustomersApiError(error.status, error.code, message);
    }
    throw error;
  }
}

function customerPath(code: string): string {
  return `/customers/${encodeURIComponent(code)}`;
}

function queryString(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    if (typeof value === "boolean") {
      if (value) search.set(key, "true");
      continue;
    }
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export function listCustomers(params: ListCustomersParams = {}): Promise<{ customers: ApiCustomer[]; page: number; pageSize: number; total: number }> {
  return request(`/customers${queryString(params)}`);
}

export function getCustomer(code: string): Promise<{ customer: ApiCustomer }> {
  return request(customerPath(code));
}

export function createCustomer(input: CreateCustomerInput): Promise<{ customer: ApiCustomer }> {
  return request("/customers", { method: "POST", body: JSON.stringify(input) });
}

export function updateCustomer(code: string, input: Partial<CustomerInput>): Promise<{ customer: ApiCustomer }> {
  return request(customerPath(code), { method: "PUT", body: JSON.stringify(input) });
}

export function deactivateCustomer(code: string): Promise<{ customer: ApiCustomer }> {
  return request(`${customerPath(code)}/deactivate`, { method: "POST" });
}

export function activateCustomer(code: string): Promise<{ customer: ApiCustomer }> {
  return request(`${customerPath(code)}/activate`, { method: "POST" });
}

const LIST_PAGE_SIZE = 100;

async function fetchAllPages<T>(
  fetchPage: (page: number) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page += 1) {
    const { items, total } = await fetchPage(page);
    all.push(...items);
    if (items.length === 0 || all.length >= total) return all;
  }
}

export async function listContacts(code: string): Promise<{ contacts: ApiContact[] }> {
  const contacts = await fetchAllPages(async (page) => {
    const res = await request<{ contacts: ApiContact[]; total?: number }>(
      `${customerPath(code)}/contacts${queryString({ status: 1, pageSize: LIST_PAGE_SIZE, page })}`,
    );
    return { items: res.contacts, total: res.total ?? res.contacts.length };
  });
  return { contacts };
}

export function getContact(code: string, contactId: string): Promise<{ contact: ApiContact }> {
  return request(`${customerPath(code)}/contacts/${encodeURIComponent(contactId)}`);
}

export function createContact(code: string, input: ContactInput): Promise<{ contact: ApiContact }> {
  return request(`${customerPath(code)}/contacts`, { method: "POST", body: JSON.stringify(input) });
}

export function updateContact(code: string, contactId: string, input: Partial<ContactInput>): Promise<{ contact: ApiContact }> {
  return request(`${customerPath(code)}/contacts/${encodeURIComponent(contactId)}`, { method: "PUT", body: JSON.stringify(input) });
}

export function deactivateContact(code: string, contactId: string): Promise<{ contact: ApiContact }> {
  return request(`${customerPath(code)}/contacts/${encodeURIComponent(contactId)}/deactivate`, { method: "POST" });
}

export async function listSalesRelations(code: string): Promise<{ sales: ApiSalesRelation[] }> {
  const sales = await fetchAllPages(async (page) => {
    const res = await request<{ sales: ApiSalesRelation[]; total?: number }>(
      `${customerPath(code)}/sales${queryString({ pageSize: LIST_PAGE_SIZE, page })}`,
    );
    return { items: res.sales, total: res.total ?? res.sales.length };
  });
  return { sales };
}

export function addSalesRelation(code: string, salesUsername: string): Promise<{ relation: ApiSalesRelation }> {
  return request(`${customerPath(code)}/sales`, { method: "POST", body: JSON.stringify({ salesUsername }) });
}

export function removeSalesRelation(code: string, salesUsername: string): Promise<{ relation: ApiSalesRelation }> {
  return request(`${customerPath(code)}/sales/${encodeURIComponent(salesUsername)}/remove`, { method: "POST" });
}

export function listCustomerHistory(
  code: string,
  params: { page?: number; pageSize?: number } = {},
): Promise<{ snapshots: ApiCustomerHistorySnapshot[]; page: number; pageSize: number; total: number }> {
  return request(`${customerPath(code)}/history${queryString(params)}`);
}

/** Thông điệp 409 của API customer (backend viết tiếng Anh) → tiếng Việt. */
const CONFLICT_MESSAGE_VI: Record<string, string> = {
  "A customer with this tax ID (MST) already exists.": "Mã số thuế này đã tồn tại.",
  "Contact is used by a draft quotation; remove or change it on the draft before moving.":
    "Người liên hệ đang dùng trong báo giá nháp. Hãy gỡ hoặc đổi trên nháp trước khi chuyển.",
  "Target customer already has a primary contact.": "Khách hàng đích đã có người liên hệ chính.",
  "This customer already has a primary contact.": "Khách hàng này đã có người liên hệ chính.",
  "This sales user is already linked to the customer.": "Sales này đã được gán cho khách hàng.",
};

export function customersErrorMessage(error: unknown): string {
  if (!(error instanceof CustomersApiError)) return "Không thể hoàn tất thao tác. Vui lòng thử lại.";
  if (error.message === "Customer not found.") return "Không tìm thấy khách hàng.";
  if (error.message === "Contact not found.") return "Không tìm thấy người liên hệ.";
  if (error.code === "VALIDATION_ERROR") return "Dữ liệu không hợp lệ. Kiểm tra các trường bắt buộc.";
  if (error.code === "FORBIDDEN") return "Bạn không có quyền thực hiện thao tác này.";
  if (error.code === "UNAUTHORIZED") return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
  if (error.code === "NOT_FOUND") return "Không tìm thấy dữ liệu.";
  if (error.code === "CONFLICT") return CONFLICT_MESSAGE_VI[error.message] ?? "Dữ liệu đã thay đổi. Vui lòng tải lại.";
  if (error.code === "NETWORK") return error.message;
  return "Không thể hoàn tất thao tác. Vui lòng thử lại.";
}