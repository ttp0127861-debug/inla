import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Overlay } from "../../components/ui/Overlay";
import { Link, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  addSalesRelation,
  createContact,
  CustomersApiError,
  customersErrorMessage,
  deactivateContact,
  activateCustomer,
  deactivateCustomer,
  getContact,
  getCustomer,
  listContacts,
  listCustomerHistory,
  listCustomers,
  listSalesRelations,
  removeSalesRelation,
  updateContact,
  updateCustomer,
  type ApiContact,
  type ApiCustomer,
  type ApiCustomerHistorySnapshot,
  type ApiSalesRelation,
  type ContactEntityStatus,
  type CustomerEntityStatus,
  type CustomerType,
} from "../../api/customers";
import { listCustomerQuotations, quotationsErrorMessage, type Quotation } from "../../api/quotations";
import { listAllUsers, type ApiUser } from "../../api/users";
import { businessOutcomeLabel } from "../../lib/quotationLabels";
import { WorkflowStatusBadge } from "../../components/ui/WorkflowStatusBadge";
import { QuotationCodeLink } from "../quotation/quotationListUi";
import { InfiniteListFooter } from "../dashboard/InfiniteListFooter";
import { useInfinitePages } from "../dashboard/useInfinitePages";
import { useAuth } from "../../auth/AuthContext";
import { canAccessPath, mapPermittedURLs } from "../../auth/routeAccess";
import { Badge } from "../../components/ui/Badge";
import { statusTone } from "../../components/ui/badgeTone";
import { Button } from "../../components/ui/Button";
import { Card, DataTable, PageTitle } from "../../components/ui/DataTable";
import { Combobox } from "../../components/ui/Combobox";
import { FILTER_EMPTY_HINT } from "../../components/ui/Skeleton";
import { EntityStatusIcon } from "../../components/ui/EntityStatusIcon";
import { IconAction } from "../../components/ui/IconAction";
import { Field } from "../../components/ui/Field";
import { ViewOnlyField } from "../../components/ui/ViewOnlyField";
import {
  distinctProvincesFrom,
  mergeProvinceCustomers,
  provinceComboboxOptions,
  useDistinctProvinces,
} from "../../lib/useDistinctProvinces";
import { PROVINCE_OPTIONS } from "../../lib/vietnamProvinces";
import { ContactFormFields, type ContactFormFieldKey } from "./customerContactForm";
import { validateContactForm } from "./customerContactValidation";
import { IconLock } from "../admin/adminUserIcons";
import { customerFormIcons } from "./customerFormIcons";
import { IconUnlink } from "./customerListIcons";
import { CustomerLayoutSkeleton } from "../../components/ui/ListPanelState";
import { CircleIconButton, CollapsibleSection } from "../../components/ui/CollapsibleSection";
import { Modal } from "../../components/ui/Modal";
import { TabRow } from "../../components/ui/Tabs";
import { customerTabs } from "../../components/ui/tabLinks";
import { CustomerCreateForm } from "./CustomerCreateForm";
import { CUSTOMER_LONG_TEXT_MAX, CUSTOMER_NAME_MAX, CUSTOMER_OPTIONAL_TEXT_MAX } from "./customerValidation";
import {
  isActiveSalesUser,
  buildCustomerPayload,
  contactPayloadFromRow,
  contactRowFromApi,
  emptyCustomerForm,
  formFromCustomer,
  newInlineContactRow,
  validateCustomerForm,
  type CustomerFormState,
  type InlineContactFormState,
  type InlineContactRow,
} from "./customerFormShared";

export type CustomerCtx = {
  customer: ApiCustomer;
  reload: () => Promise<void>;
  isAdmin: boolean;
};

export const CustomerContext = createContext<CustomerCtx | null>(null);

function useCustomerContext(): CustomerCtx {
  const ctx = useContext(CustomerContext);
  if (!ctx) throw new Error("CustomerContext missing");
  return ctx;
}

function useCustomerCode(): string {
  const { code } = useParams();
  if (!code) throw new Error("Missing customer code");
  return decodeURIComponent(code);
}

function customerHref(code: string, segment?: string): string {
  const base = `/customers/${encodeURIComponent(code)}`;
  return segment ? `${base}/${segment}` : base;
}

function customerTypeLabel(type: CustomerType): string {
  return type === "business" ? "Doanh nghiệp" : "Cá nhân";
}

function customerStatusLabel(status: CustomerEntityStatus): string {
  return status === 1 ? "Hoạt động" : "Ngừng hoạt động";
}

function contactStatusLabel(status: ContactEntityStatus): string {
  return status === 1 ? "đang dùng" : "ngưng dùng";
}

function salesRelationKeysForAccount(account: ApiUser): string[] {
  const keys = [account.username.toLowerCase()];
  const email = account.email.trim().toLowerCase();
  if (email && !keys.includes(email)) keys.push(email);
  return keys;
}

function isSalesAccountSelected(selectedSales: Set<string>, account: ApiUser): boolean {
  return salesRelationKeysForAccount(account).some((key) => selectedSales.has(key));
}

function selectedSalesWithoutAccount(selectedSales: Set<string>, account: ApiUser): Set<string> {
  const next = new Set(selectedSales);
  for (const key of salesRelationKeysForAccount(account)) {
    next.delete(key);
  }
  return next;
}

function nullableField(value: string | null | undefined): string {
  if (value == null || value === "") return "—";
  return value;
}

type CustomerReadOnlyShape = {
  code?: string;
  name: string;
  shortName?: string | null;
  taxId: string;
  phone: string | null;
  email: string | null;
  province: string;
  addressLine: string | null;
  website?: string | null;
  customerType: CustomerType;
  status: CustomerEntityStatus;
  notes?: string | null;
};

function buildCustomerReadOnlyFields(
  data: CustomerReadOnlyShape,
  options?: { includeCustomerCode?: boolean; showEmptyOptionals?: boolean },
): { label: string; value: string; icon: ReactNode }[] {
  const showEmpty = options?.showEmptyOptionals ?? false;
  const fields: { label: string; value: string; icon: ReactNode }[] = [];

  if (options?.includeCustomerCode && data.code) {
    fields.push({ label: "Mã khách hàng", value: data.code, icon: customerFormIcons.taxId });
  }
  fields.push({ label: "Tên khách hàng", value: data.name, icon: customerFormIcons.name });

  const shortName = data.shortName?.trim();
  if (shortName || showEmpty) {
    fields.push({
      label: "Tên viết tắt",
      value: shortName || "—",
      icon: customerFormIcons.shortName,
    });
  }

  fields.push(
    { label: "Mã số thuế", value: data.taxId, icon: customerFormIcons.taxId },
    { label: "Số điện thoại", value: nullableField(data.phone), icon: customerFormIcons.phone },
    { label: "Email", value: nullableField(data.email), icon: customerFormIcons.email },
    { label: "Tỉnh/Thành phố", value: data.province, icon: customerFormIcons.province },
    { label: "Địa chỉ", value: nullableField(data.addressLine), icon: customerFormIcons.address },
  );

  const website = data.website?.trim();
  if (website || showEmpty) {
    fields.push({
      label: "Website",
      value: website || "—",
      icon: customerFormIcons.website,
    });
  }

  fields.push(
    { label: "Loại khách hàng", value: customerTypeLabel(data.customerType), icon: customerFormIcons.customerType },
    {
      label: "Trạng thái",
      value: customerStatusLabel(data.status),
      icon: <EntityStatusIcon status={data.status} />,
    },
  );

  const notes = data.notes?.trim();
  if (notes || showEmpty) {
    fields.push({
      label: "Ghi chú",
      value: notes || "—",
      icon: customerFormIcons.notes,
    });
  }

  return fields;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("vi-VN");
}

function Notice({ tone, children }: { tone: "error" | "info" | "ok"; children: string }) {
  const toneClass = tone === "error" ? "bg-[#fef2f2] text-[#b91c1c]" : tone === "ok" ? "bg-[#f0fdf4] text-[#166534]" : "bg-[var(--color-action-soft)] text-[var(--color-text-body)]";
  return <p className={`mb-4 rounded-[var(--radius-sm)] p-3 text-sm ${toneClass}`}>{children}</p>;
}

function userDisplayName(account: ApiUser | undefined, username: string): string {
  if (account?.name) return account.name;
  return username;
}

type ListDraft = { q: string; customerType: string; province: string; status: string };

const emptyListDraft: ListDraft = { q: "", customerType: "", province: "", status: "" };

function CustomerLayout() {
  const code = useCustomerCode();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.groups.includes("ADMIN"));
  const [customer, setCustomer] = useState<ApiCustomer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await getCustomer(code);
      setCustomer(detail.customer);
    } catch (loadError: unknown) {
      setError(customersErrorMessage(loadError));
    } finally {
      setLoading(false);
    }
  }, [code]);

  // Đổi mã → bật lại loading ngay trong render; effect chỉ set state trong callback của promise.
  const [loadingFor, setLoadingFor] = useState(code);
  if (loadingFor !== code) {
    setLoadingFor(code);
    setLoading(true);
    setError(null);
  }

  const canOpenQuotationCreate = canAccessPath(mapPermittedURLs(user?.groups ?? []), "/quotations/new");
  const canCreateQuotation = customer?.status === 1;

  useEffect(() => {
    let active = true;
    getCustomer(code)
      .then((detail) => {
        if (active) setCustomer(detail.customer);
      })
      .catch((loadError: unknown) => {
        if (active) setError(customersErrorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  if (loading) {
    return <CustomerLayoutSkeleton code={code} />;
  }
  if (error || !customer) {
    return <Notice tone="error">{error || "Không tìm thấy khách hàng."}</Notice>;
  }

  return (
    <CustomerContext.Provider value={{ customer, reload, isAdmin }}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white p-5">
        <div>
          <p className="text-xs text-[var(--color-text-muted)]">
            {customer.code} · {customerTypeLabel(customer.customerType)}
          </p>
          <h1 className="font-[family-name:var(--font-serif)] text-2xl font-bold text-[var(--color-brand-primary)]">{customer.name}</h1>
          <Badge tone={statusTone(customerStatusLabel(customer.status))}>{customerStatusLabel(customer.status)}</Badge>
        </div>
        <div className="flex gap-2">
          <Button to={customerHref(code, "edit")} variant="secondary">
            Sửa thông tin
          </Button>
          {!canOpenQuotationCreate ? null : canCreateQuotation ? (
            <Button to={`/quotations/new?customer=${encodeURIComponent(customer.code)}`}>Tạo báo giá</Button>
          ) : (
            <Button disabled title="Khách hàng không ở trạng thái hoạt động.">
              Tạo báo giá
            </Button>
          )}
        </div>
      </div>
      <TabRow tabs={customerTabs(code)} />
      <div className="pt-6">
        <Outlet />
      </div>
    </CustomerContext.Provider>
  );
}

export function CustomerShellRoute() {
  return <CustomerLayout />;
}

export function CustomerListPage() {
  const { user } = useAuth();
  const isSalesListStatusActions = Boolean(
    user?.groups.includes("SALES") || user?.groups.includes("ADMIN"),
  );
  const [statusActionError, setStatusActionError] = useState<string | null>(null);
  const [statusActionCode, setStatusActionCode] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<ApiCustomer | null>(null);
  const [draft, setDraft] = useState<ListDraft>(emptyListDraft);
  const [applied, setApplied] = useState<ListDraft>(emptyListDraft);
  const [provincePool, setProvincePool] = useState<ApiCustomer[]>([]);

  // Chỉ lượt tải trang 1 mới nhất được cập nhật danh sách tỉnh/thành.
  const provinceRequestRef = useRef(0);
  const list = useInfinitePages<ApiCustomer>({
    fetchPage: async (page, pageSize) => {
      const result = await listCustomers({
        q: applied.q || undefined,
        customerType: (applied.customerType as CustomerType) || undefined,
        province: applied.province || undefined,
        status: applied.status === "1" ? 1 : applied.status === "0" ? 0 : undefined,
        page,
        pageSize,
      });
      if (page === 1) {
        const request = ++provinceRequestRef.current;
        let mergedPool = mergeProvinceCustomers([], result.customers);
        let provinces = distinctProvincesFrom(mergedPool);
        if (provinces.length < 3 && result.total > result.customers.length) {
          for (let poolPage = 2; poolPage <= Math.ceil(result.total / 20); poolPage++) {
            if (provinces.length >= 3 || request !== provinceRequestRef.current) break;
            const more = await listCustomers({ page: poolPage, pageSize: 20 });
            mergedPool = mergeProvinceCustomers(mergedPool, more.customers);
            provinces = distinctProvincesFrom(mergedPool);
            if (poolPage * more.pageSize >= more.total) break;
          }
        }
        if (request === provinceRequestRef.current) setProvincePool(mergedPool);
      }
      return { items: result.customers, page: result.page, pageSize: result.pageSize, total: result.total };
    },
    getKey: (row) => row.code,
    toErrorMessage: customersErrorMessage,
    reloadKey: applied,
    resetOnReload: true,
    pageSize: 100,
  });

  const distinctProvinces = useMemo(
    () => distinctProvincesFrom(mergeProvinceCustomers(provincePool, list.rows)),
    [provincePool, list.rows],
  );

  const replaceCustomerRow = (customer: ApiCustomer) => {
    list.setRows((prev) => prev.map((row) => (row.code === customer.code ? customer : row)));
  };

  const activateRow = async (row: ApiCustomer) => {
    setStatusActionError(null);
    setStatusActionCode(row.code);
    try {
      const { customer } = await activateCustomer(row.code);
      replaceCustomerRow(customer);
    } catch (actionError: unknown) {
      setStatusActionError(customersErrorMessage(actionError));
    } finally {
      setStatusActionCode(null);
    }
  };

  const confirmDeactivateOnList = async () => {
    if (!deactivateTarget) return;
    setStatusActionError(null);
    setStatusActionCode(deactivateTarget.code);
    try {
      const { customer } = await deactivateCustomer(deactivateTarget.code);
      replaceCustomerRow(customer);
      setDeactivateTarget(null);
    } catch (actionError: unknown) {
      setStatusActionError(customersErrorMessage(actionError));
    } finally {
      setStatusActionCode(null);
    }
  };

  return (
    <>
      <PageTitle title="Quản lý khách hàng" aside={<Button to="/customers/new">+ Tạo khách hàng</Button>} />
      {list.error ? <Notice tone="error">{list.error}</Notice> : null}
      {statusActionError ? <Notice tone="error">{statusActionError}</Notice> : null}
      <Card className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[min(100%,16rem)] flex-1">
            <Field
              label="Tìm kiếm"
              iconKind="search"
              placeholder="Tên KH, MST, SĐT, email..."
              value={draft.q}
              onChange={(q) => setDraft((prev) => ({ ...prev, q }))}
            />
          </div>
          <div className="w-full min-w-[10rem] sm:w-[11rem]">
            <Field
              label="Loại khách hàng"
              iconKind="select"
              as="select"
              allowEmpty
              options={[
                { value: "business", label: "Doanh nghiệp" },
                { value: "individual", label: "Cá nhân" },
              ]}
              placeholder="Tất cả"
              value={draft.customerType}
              onChange={(customerType) => setDraft((prev) => ({ ...prev, customerType }))}
            />
          </div>
          <div className="w-full min-w-[10rem] sm:w-[12rem]">
            <Combobox
              label="Tỉnh/Thành phố"
              iconKind="address"
              placeholder="Tỉnh/Thành phố"
              value={draft.province}
              options={distinctProvinces}
              onChange={(province) => setDraft((prev) => ({ ...prev, province }))}
            />
          </div>
          <div className="w-full min-w-[10rem] sm:w-[11rem]">
            <Field
              label="Trạng thái"
              iconKind="select"
              as="select"
              allowEmpty
              options={[
                { value: "1", label: "Hoạt động" },
                { value: "0", label: "Ngừng hoạt động" },
              ]}
              placeholder="Tất cả"
              value={draft.status}
              onChange={(status) => setDraft((prev) => ({ ...prev, status }))}
            />
          </div>
          <div className="flex shrink-0 gap-2">
            <Button onClick={() => setApplied({ ...draft })}>Lọc</Button>
            <Button
              variant="text"
              onClick={() => {
                setDraft(emptyListDraft);
                setApplied(emptyListDraft);
              }}
            >
              Đặt lại
            </Button>
          </div>
        </div>
      </Card>
      <DataTable
        loading={list.initialLoading}
        emptyHint={FILTER_EMPTY_HINT}
        skeletonCells={["barWide", "bar", "bar", "barNarrow", "barWide", "bar", "pill"]}
        columnWidths={["15%", "7%", "11%", "9%", "18%", "14%", "7%"]}
        columns={["Tên khách hàng", "Loại KH", "Mã số thuế", "Số điện thoại", "Email", "Tỉnh/Thành phố", "Trạng thái"]}
        rows={list.rows.map((row) => [
          <Link
            key={`${row.code}-name`}
            to={customerHref(row.code)}
            className="inline font-semibold break-words text-[var(--color-action-primary)] [overflow-wrap:anywhere]"
          >
            {row.name}
          </Link>,
          customerTypeLabel(row.customerType),
          row.taxId,
          nullableField(row.phone),
          nullableField(row.email),
          row.province,
          isSalesListStatusActions ? (
            <button
              key={`${row.code}-status`}
              type="button"
              disabled={statusActionCode === row.code}
              className="inline-flex cursor-pointer items-center justify-center rounded-[4px] disabled:cursor-wait disabled:opacity-60"
              title={
                row.status === 1
                  ? "Ngừng hoạt động khách hàng"
                  : statusActionCode === row.code
                    ? "Đang xử lý…"
                    : "Kích hoạt khách hàng"
              }
              aria-label={row.status === 1 ? "Ngừng hoạt động khách hàng" : "Kích hoạt khách hàng"}
              onClick={() => {
                if (statusActionCode) return;
                if (row.status === 0) void activateRow(row);
                else setDeactivateTarget(row);
              }}
            >
              <EntityStatusIcon status={row.status} />
            </button>
          ) : (
            <EntityStatusIcon key={`${row.code}-status`} status={row.status} />
          ),
        ])}
      />
      {!list.initialLoading && !list.error ? (
        <p className="mt-3 text-sm text-[var(--color-text-muted)]">
          Hiển thị {list.rows.length} / tổng {list.total} khách hàng
        </p>
      ) : null}
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="customer-list-more"
      />
      {deactivateTarget ? (
        <Overlay>
          <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
            <header className="border-b border-[var(--color-border)] px-6 py-4">
              <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
                Xác nhận ngừng hoạt động
              </h2>
            </header>
            <div className="px-6 py-5">
              <p className="text-sm">
                Khách hàng <span className="font-semibold">{deactivateTarget.name}</span> ({deactivateTarget.code}) sẽ
                chuyển sang trạng thái Ngừng hoạt động và không được chọn khi tạo báo giá mới.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <Button
                  variant="text"
                  disabled={Boolean(statusActionCode)}
                  onClick={() => {
                    setDeactivateTarget(null);
                    setStatusActionError(null);
                  }}
                >
                  Hủy
                </Button>
                <Button
                  variant="error"
                  loading={statusActionCode === deactivateTarget.code}
                  onClick={() => void confirmDeactivateOnList()}
                >
                  Ngừng hoạt động
                </Button>
              </div>
            </div>
          </section>
        </Overlay>
      ) : null}
    </>
  );
}

export function CustomerFormBody({ code }: { code: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const isAdmin = Boolean(user?.groups.includes("ADMIN"));
  const isSalesStatusEditor = Boolean(user?.groups.includes("SALES") || isAdmin);
  const [form, setForm] = useState<CustomerFormState>(emptyCustomerForm);
  const [inlineContacts, setInlineContacts] = useState<InlineContactRow[]>([newInlineContactRow(true)]);
  const [stashedBusinessContacts, setStashedBusinessContacts] = useState<InlineContactRow[] | null>(null);
  const [inlineContactErrors, setInlineContactErrors] = useState<
    Record<string, Partial<Record<ContactFormFieldKey, string>>>
  >({});
  const [customerInfoOpen, setCustomerInfoOpen] = useState(true);
  const [contactsSectionOpen, setContactsSectionOpen] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<keyof CustomerFormState, string>>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    (location.state as { notice?: string } | null)?.notice ?? null,
  );
  const [salesUsers, setSalesUsers] = useState<ApiUser[]>([]);
  const [selectedSales, setSelectedSales] = useState<Set<string>>(new Set());
  const [initialSales, setInitialSales] = useState<Set<string>>(new Set());
  const [customerStatus, setCustomerStatus] = useState<CustomerEntityStatus>(1);
  const [initialCustomerStatus, setInitialCustomerStatus] = useState<CustomerEntityStatus>(1);
  const [statusDeactivateConfirmOpen, setStatusDeactivateConfirmOpen] = useState(false);
  const [salesAssignConfirmOpen, setSalesAssignConfirmOpen] = useState(false);
  const [initialContactIds, setInitialContactIds] = useState<string[]>([]);
  const [formProvinceSeed, setFormProvinceSeed] = useState<ApiCustomer[] | null>(null);
  const formDistinctProvinces = useDistinctProvinces(formProvinceSeed);
  const formProvinceOptions = useMemo(
    () => provinceComboboxOptions(formDistinctProvinces, form.province, PROVINCE_OPTIONS, true),
    [formDistinctProvinces, form.province],
  );

  useEffect(() => {
    let active = true;
    listCustomers({ pageSize: 100, page: 1 })
      .then((result) => {
        if (!active) return;
        setFormProvinceSeed(result.customers);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoadFailed(false);
    Promise.all([getCustomer(code), listSalesRelations(code), listAllUsers(), listContacts(code)])
      .then(([detail, relations, users, contactList]) => {
        if (!active) return;
        setForm(formFromCustomer(detail.customer));
        setCustomerStatus(detail.customer.status);
        setInitialCustomerStatus(detail.customer.status);
        const activeSales = new Set(
          relations.sales.filter((item) => item.status === "active").map((item) => item.salesUsername.toLowerCase()),
        );
        setSelectedSales(activeSales);
        setInitialSales(new Set(activeSales));
        setSalesUsers(users.users.filter(isActiveSalesUser));
        const activeContacts = contactList.contacts.filter((item) => item.status === 1);
        setInitialContactIds(activeContacts.map((item) => item.id));
        const contactRows =
          activeContacts.length > 0 ? activeContacts.map(contactRowFromApi) : [newInlineContactRow(true)];
        // Khách cá nhân vẫn giữ liên hệ đã có, để chuyển sang doanh nghiệp không làm ngưng chúng khi lưu.
        const isBusiness = detail.customer.customerType === "business";
        setInlineContacts(isBusiness ? contactRows : [newInlineContactRow(true)]);
        setStashedBusinessContacts(isBusiness ? null : contactRows);
        setInlineContactErrors({});
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setNotice(customersErrorMessage(loadError));
        setLoadFailed(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, reloadTick]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    listAllUsers()
      .then((result) => {
        if (!active) return;
        setSalesUsers(result.users.filter(isActiveSalesUser));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAdmin]);

  const setField = (key: keyof CustomerFormState, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const setContactField = (id: string, key: keyof InlineContactFormState | ContactFormFieldKey, value: string | boolean) => {
    setInlineContacts((prev) =>
      prev.map((row) => {
        if (row.id !== id) {
          if (key === "isPrimary" && value === true) return { ...row, isPrimary: false };
          return row;
        }
        return { ...row, [key]: value };
      }),
    );
    setInlineContactErrors((prev) => ({ ...prev, [id]: { ...prev[id], [key]: undefined } }));
  };

  const addInlineContact = () => {
    setInlineContacts((prev) => [...prev, newInlineContactRow(prev.length === 0)]);
  };

  const removeInlineContact = (id: string) => {
    setInlineContacts((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((row) => row.id !== id);
      if (!next.some((row) => row.isPrimary) && next[0]) {
        next[0] = { ...next[0], isPrimary: true };
      }
      return next;
    });
    setInlineContactErrors((prev) => {
      const { [id]: _, ...rest } = prev;
      return rest;
    });
  };

  const toggleSales = (account: ApiUser) => {
    setSelectedSales((prev) => {
      if (isSalesAccountSelected(prev, account)) {
        return selectedSalesWithoutAccount(prev, account);
      }
      const next = new Set(prev);
      next.add(account.email.trim().toLowerCase());
      return next;
    });
  };

  const persistCustomer = async () => {
    setSaving(true);
    setNotice(null);
    const payload = buildCustomerPayload(form);
    try {
      const { customer } = await updateCustomer(code, payload);
      if (customerStatus !== initialCustomerStatus) {
        if (customerStatus === 1) {
          await activateCustomer(code);
        } else {
          await deactivateCustomer(code);
        }
        setInitialCustomerStatus(customerStatus);
      }
      if (isAdmin) {
        const toAdd = [...selectedSales].filter((username) => !initialSales.has(username));
        const toRemove = [...initialSales].filter((username) => !selectedSales.has(username));
        const doneAdd = new Set<string>();
        const doneRemove = new Set<string>();
        const syncSales = () =>
          setInitialSales((prev) => {
            const next = new Set(prev);
            doneAdd.forEach((u) => next.add(u));
            doneRemove.forEach((u) => next.delete(u));
            return next;
          });
        const results = await Promise.allSettled([
          ...toAdd.map((username) =>
            addSalesRelation(customer.code, username).then(() => void doneAdd.add(username)),
          ),
          ...toRemove.map((username) =>
            removeSalesRelation(customer.code, username).then(() => void doneRemove.add(username)),
          ),
        ]);
        syncSales();
        const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
        if (failed) throw failed.reason;
      }
      if (form.customerType === "business") {
        const remainingIds = new Set(
          inlineContacts.map((row) => row.contactId).filter((id): id is string => Boolean(id)),
        );
        const toDeactivate = initialContactIds.filter((id) => !remainingIds.has(id));
        try {
          for (const contactId of toDeactivate) {
            await deactivateContact(code, contactId);
            setInitialContactIds((prev) => prev.filter((id) => id !== contactId));
          }
          for (const row of inlineContacts) {
            const contactPayload = contactPayloadFromRow(row);
            if (row.contactId) {
              await updateContact(code, row.contactId, contactPayload);
            } else {
              const { contact } = await createContact(code, contactPayload);
              setInlineContacts((prev) =>
                prev.map((r) => (r.id === row.id ? { ...r, contactId: contact.id } : r)),
              );
              setInitialContactIds((prev) => [...prev, contact.id]);
            }
          }
        } catch (contactError: unknown) {
          setSaving(false);
          setNotice(customersErrorMessage(contactError));
          return;
        }
      }
      navigate(customerHref(customer.code));
    } catch (saveError: unknown) {
      const message = customersErrorMessage(saveError);
      if (
        saveError instanceof CustomersApiError &&
        (message.includes("Mã số thuế") || saveError.message.includes("tax ID"))
      ) {
        setErrors((prev) => ({ ...prev, taxId: message }));
      } else {
        setNotice(message);
      }
      setSaving(false);
    }
  };

  const saveCustomerChanges = async () => {
    const nextErrors = validateCustomerForm(form);
    setErrors(nextErrors);
    const contactErrorsById: Record<string, Partial<Record<ContactFormFieldKey, string>>> = {};
    if (form.customerType === "business") {
      for (const row of inlineContacts) {
        const rowErrors = validateContactForm(row, { requireAll: true });
        if (Object.keys(rowErrors).length > 0) contactErrorsById[row.id] = rowErrors;
      }
      setInlineContactErrors(contactErrorsById);
    }
    if (Object.keys(nextErrors).length > 0 || Object.keys(contactErrorsById).length > 0) return;
    if (form.customerType === "business" && inlineContacts.length < 1) {
      setNotice("Doanh nghiệp phải có ít nhất một người liên hệ đang hoạt động.");
      return;
    }

    if (isAdmin && selectedSales.size === 0) {
      setSalesAssignConfirmOpen(true);
      return;
    }

    await persistCustomer();
  };

  if (loading) {
    return <p className="text-sm text-[var(--color-text-muted)]">Đang tải…</p>;
  }

  if (loadFailed) {
    return (
      <>
        <Link to="/customers" className="mb-3 inline-block text-sm text-[var(--color-action-primary)]">
          ← Quay lại danh sách khách hàng
        </Link>
        <Notice tone="error">{notice ?? "Không tải được dữ liệu khách hàng."}</Notice>
        <Button
          variant="secondary"
          onClick={() => {
            setNotice(null);
            setLoading(true);
            setReloadTick((n) => n + 1);
          }}
        >
          Thử lại
        </Button>
      </>
    );
  }

  return (
    <>
      <Link to="/customers" className="mb-3 inline-block text-sm text-[var(--color-action-primary)]">
        ← Quay lại danh sách khách hàng
      </Link>
      <PageTitle
        title="Cập nhật khách hàng"
        aside={<Badge tone={statusTone(customerStatusLabel(customerStatus))}>{`${code} · ${customerStatusLabel(customerStatus)}`}</Badge>}
      />
      {notice ? <Notice tone="error">{notice}</Notice> : null}
      <Card className="form-stack">
        <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
          <div className="flex gap-4">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="type"
                checked={form.customerType === "business"}
                onChange={() => {
                  setField("customerType", "business");
                  if (stashedBusinessContacts) {
                    setInlineContacts(stashedBusinessContacts);
                    setStashedBusinessContacts(null);
                    setInlineContactErrors({});
                  }
                }}
              />{" "}
              Doanh nghiệp
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="type"
                checked={form.customerType === "individual"}
                onChange={() => {
                  setField("customerType", "individual");
                  if (form.customerType === "business") setStashedBusinessContacts(inlineContacts);
                  setInlineContacts([newInlineContactRow(true)]);
                  setInlineContactErrors({});
                }}
              />{" "}
              Cá nhân
            </label>
          </div>
          <div className="flex items-center gap-2">
            {isSalesStatusEditor ? (
              <button
                type="button"
                className="inline-flex cursor-pointer items-center justify-center rounded-[4px]"
                aria-label={customerStatus === 1 ? "Ngừng hoạt động khách hàng" : "Kích hoạt khách hàng"}
                title={customerStatus === 1 ? "Ngừng hoạt động khách hàng" : "Kích hoạt khách hàng"}
                onClick={() => {
                  if (customerStatus === 1) setStatusDeactivateConfirmOpen(true);
                  else setCustomerStatus(1);
                }}
              >
                <EntityStatusIcon status={customerStatus} />
              </button>
            ) : (
              <EntityStatusIcon status={customerStatus} />
            )}
          </div>
        </div>
        <CollapsibleSection
          title="Thông tin khách hàng"
          open={customerInfoOpen}
          onToggle={() => setCustomerInfoOpen((value) => !value)}
        >
        <div className="form-grid form-grid--2">
          <Field
            label="Tên khách hàng"
            labelOnHover
            required
            requiredInside
            icon={customerFormIcons.name}
            value={form.name}
            error={errors.name}
            placeholder="Nhập tên khách hàng"
            onChange={(value) => setField("name", value.slice(0, CUSTOMER_NAME_MAX))}
          />
          <Field
            label="Tên viết tắt"
            labelOnHover
            icon={customerFormIcons.shortName}
            value={form.shortName ?? ""}
            placeholder="Nhập tên viết tắt"
            onChange={(value) => setField("shortName", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Field
            label="Mã số thuế"
            labelOnHover
            required
            requiredInside
            icon={customerFormIcons.taxId}
            value={form.taxId}
            error={errors.taxId}
            placeholder="Nhập mã số thuế"
            onChange={(value) => setField("taxId", value)}
          />
          <Field
            label="Website"
            labelOnHover
            icon={customerFormIcons.website}
            value={form.website ?? ""}
            error={errors.website}
            placeholder="https://"
            onChange={(value) => setField("website", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Field
            label="Số điện thoại"
            labelOnHover
            icon={customerFormIcons.phone}
            value={form.phone}
            error={errors.phone}
            placeholder="Nhập số điện thoại"
            onChange={(value) => setField("phone", value.replace(/\D/g, "").slice(0, 16))}
          />
          <Field
            label="Email công ty"
            labelOnHover
            icon={customerFormIcons.email}
            value={form.email}
            error={errors.email}
            placeholder="Nhập địa chỉ email"
            onChange={(value) => setField("email", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Combobox
            label="Tỉnh/Thành phố"
            labelOnHover
            required
            requiredInside
            icon={customerFormIcons.province}
            allowCustom
            placeholder="Nhập Tỉnh/Thành phố"
            ariaLabel="Tỉnh/Thành phố"
            value={form.province}
            error={errors.province}
            options={formProvinceOptions}
            onChange={(value) => setField("province", value.slice(0, CUSTOMER_OPTIONAL_TEXT_MAX))}
          />
          <Field
            label="Địa chỉ"
            labelOnHover
            icon={customerFormIcons.address}
            as="textarea"
            rows={1}
            value={form.addressLine}
            error={errors.addressLine}
            placeholder="Nhập số nhà, tên đường, phường/xã"
            onChange={(value) => setField("addressLine", value.slice(0, CUSTOMER_LONG_TEXT_MAX))}
          />
        </div>
        <div className="mt-4">
          <Field
            label="Ghi chú"
            labelOnHover
            icon={customerFormIcons.notes}
            as="textarea"
            rows={2}
            value={form.notes ?? ""}
            placeholder="Nhập ghi chú về khách hàng"
            onChange={(value) => setField("notes", value.slice(0, CUSTOMER_LONG_TEXT_MAX))}
          />
        </div>
        </CollapsibleSection>
        {form.customerType === "business" ? (
          <CollapsibleSection
            title="Người liên hệ"
            open={contactsSectionOpen}
            onToggle={() => setContactsSectionOpen((value) => !value)}
            trailing={<CircleIconButton label="Thêm người liên hệ" variant="add" onClick={addInlineContact} />}
          >
            <Notice tone="info">
              Báo giá chỉ gửi được khi doanh nghiệp có ít nhất một người liên hệ đang hoạt động. Phải giữ ít nhất
              một người liên hệ trên form.
            </Notice>
            <div className="form-stack mt-[var(--form-stack-gap)]">
              {inlineContacts.map((row, index) => {
                const rowErrors = inlineContactErrors[row.id] ?? {};
                return (
                  <div key={row.id} className="rounded-[var(--radius-sm)] border border-[var(--color-border)] p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--color-text-strong)]">Người liên hệ {index + 1}</p>
                      <CircleIconButton
                        label="Xóa người liên hệ"
                        variant="remove"
                        disabled={inlineContacts.length <= 1}
                        onClick={() => removeInlineContact(row.id)}
                      />
                    </div>
                    <ContactFormFields
                      values={row}
                      errors={rowErrors}
                      required
                      layout="grid"
                      primaryMode="checkbox"
                      isPrimary={row.isPrimary}
                      onChange={(key, value) => setContactField(row.id, key, value)}
                      onPrimaryChange={(value) => setContactField(row.id, "isPrimary", Boolean(value))}
                    />
                  </div>
                );
              })}
            </div>
          </CollapsibleSection>
        ) : null}
        {form.customerType === "individual" ? (
          <p className="text-sm text-[var(--color-text-muted)]">
            Cá nhân không bắt buộc người liên hệ để lưu hồ sơ, nhưng cần một người liên hệ chính đang hoạt động để tạo
            báo giá. Thêm người liên hệ ở tab «Người liên hệ» của khách hàng.
          </p>
        ) : null}
        {isAdmin ? (
          <>
            <p className="mt-6 mb-2 text-sm font-semibold">Nhân viên Sales liên quan</p>
            <div className="flex flex-wrap gap-3 text-sm">
              {salesUsers.length === 0 ? (
                <span className="text-[var(--color-text-muted)]">Chưa có tài khoản Sales hoạt động.</span>
              ) : (
                salesUsers.map((account) => (
                  <label key={account.username} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={isSalesAccountSelected(selectedSales, account)}
                      onChange={() => toggleSales(account)}
                    />{" "}
                    {account.name}
                  </label>
                ))
              )}
            </div>
          </>
        ) : null}
        <div className="mt-6 flex justify-end gap-3">
          <Button to="/customers" variant="text">
            Hủy
          </Button>
          <Button loading={saving} onClick={saveCustomerChanges}>
            Lưu thay đổi
          </Button>
        </div>
      </Card>
      {salesAssignConfirmOpen ? (
        <Overlay>
          <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
            <header className="border-b border-[var(--color-border)] px-6 py-4">
              <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
                Lưu không gán Sales
              </h2>
            </header>
            <div className="px-6 py-5">
              <p className="text-sm">
                Khách hàng chưa có nhân viên Sales phụ trách. Bạn vẫn có thể lưu; báo giá mới có thể bị hạn chế phân
                quyền theo Sales.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <Button variant="text" onClick={() => setSalesAssignConfirmOpen(false)}>
                  Quay lại
                </Button>
                <Button
                  loading={saving}
                  onClick={() => {
                    setSalesAssignConfirmOpen(false);
                    void persistCustomer();
                  }}
                >
                  Tiếp tục lưu
                </Button>
              </div>
            </div>
          </section>
        </Overlay>
      ) : null}
      {statusDeactivateConfirmOpen ? (
        <Overlay>
          <section className="w-full max-w-[560px] rounded-[var(--radius-lg)] bg-white shadow-[var(--shadow-lg)]">
            <header className="border-b border-[var(--color-border)] px-6 py-4">
              <h2 className="font-[family-name:var(--font-serif)] text-xl font-bold text-[var(--color-brand-primary)]">
                Xác nhận ngừng hoạt động
              </h2>
            </header>
            <div className="px-6 py-5">
              <p className="text-sm">
                Khách hàng sẽ chuyển sang trạng thái Ngừng hoạt động và không được chọn khi tạo báo giá mới. Thay đổi
                chỉ được ghi khi bạn chọn Lưu thay đổi.
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <Button variant="text" onClick={() => setStatusDeactivateConfirmOpen(false)}>
                  Hủy
                </Button>
                <Button
                  variant="error"
                  onClick={() => {
                    setCustomerStatus(0);
                    setStatusDeactivateConfirmOpen(false);
                  }}
                >
                  Ngừng hoạt động
                </Button>
              </div>
            </div>
          </section>
        </Overlay>
      ) : null}
    </>
  );
}

export function CustomerCreatePage() {
  const navigate = useNavigate();
  return (
    <>
      <Link to="/customers" className="mb-3 inline-block text-sm text-[var(--color-action-primary)]">
        ← Quay lại danh sách khách hàng
      </Link>
      <PageTitle title="Tạo khách hàng mới" />
      <Card className="form-stack">
        <CustomerCreateForm
          onCancel={() => navigate("/customers")}
          onSuccess={(customer, _primaryContactId, options) =>
            navigate(customerHref(customer.code), {
              state: options?.notice ? { notice: options.notice } : undefined,
            })
          }
        />
      </Card>
    </>
  );
}

export function CustomerEditPage() {
  const code = useCustomerCode();
  return <CustomerFormBody code={code} />;
}

export function CustomerDetailPage() {
  const { customer } = useCustomerContext();

  const detailFields = buildCustomerReadOnlyFields(customer);

  const location = useLocation();
  const navigate = useNavigate();
  const routeNotice = (location.state as { notice?: string } | null)?.notice;

  // Cá nhân được lưu không cần liên hệ, nhưng không tạo được báo giá khi thiếu liên hệ chính.
  const [missingPrimaryFor, setMissingPrimaryFor] = useState<string | null>(null);
  useEffect(() => {
    if (customer.customerType !== "individual") return;
    let active = true;
    listContacts(customer.code)
      .then(({ contacts }) => {
        if (!active) return;
        const hasPrimary = contacts.some((row) => row.isPrimary && row.status === 1);
        setMissingPrimaryFor(hasPrimary ? null : customer.code);
      })
      // Không tải được thì không kết luận là thiếu liên hệ.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [customer.code, customer.customerType]);

  return (
    <Card>
      {routeNotice ? <Notice tone="error">{routeNotice}</Notice> : null}
      {customer.customerType === "individual" && missingPrimaryFor === customer.code ? (
        <div className="mb-4">
          <Notice tone="info">Khách hàng chưa có người liên hệ chính nên chưa tạo được báo giá.</Notice>
          <Button
            variant="secondary"
            onClick={() => navigate(customerHref(customer.code, "contacts/new"), { state: { asPrimary: true } })}
          >
            Thêm người liên hệ chính
          </Button>
        </div>
      ) : null}
      <h2 className="mb-4 text-base font-semibold">Thông tin khách hàng</h2>
      <div className="form-grid form-grid--2">
        {detailFields.map((field) => (
          <ViewOnlyField key={field.label} label={field.label} icon={field.icon} value={field.value} />
        ))}
      </div>
    </Card>
  );
}

function ContactFormModal({ contactId }: { contactId?: string }) {
  const code = useCustomerCode();
  const navigate = useNavigate();
  const editing = Boolean(contactId);
  const asPrimary = (useLocation().state as { asPrimary?: boolean } | null)?.asPrimary === true;
  const [form, setForm] = useState({
    fullName: "",
    jobTitle: "",
    department: "",
    email: "",
    phone: "",
    notes: "",
    isPrimary: asPrimary ? "true" : "false",
  });
  const [errors, setErrors] = useState<Partial<Record<ContactFormFieldKey, string>>>({});
  const [loading, setLoading] = useState(editing);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!contactId) return;
    let active = true;
    getContact(code, contactId)
      .then(({ contact }) => {
        if (!active) return;
        setForm({
          fullName: contact.fullName,
          jobTitle: contact.jobTitle ?? "",
          department: contact.department ?? "",
          email: contact.email ?? "",
          phone: contact.phone,
          notes: contact.notes ?? "",
          isPrimary: contact.isPrimary ? "true" : "false",
        });
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setNotice(customersErrorMessage(loadError));
        setLoadFailed(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, contactId, reloadTick]);

  const save = async () => {
    const nextErrors = validateContactForm(
      {
        fullName: form.fullName,
        jobTitle: form.jobTitle,
        department: form.department,
        phone: form.phone,
        email: form.email,
        notes: form.notes,
      },
      { requireAll: true },
    );
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setNotice(null);
    const payload = contactPayloadFromRow({
      id: contactId ?? "",
      contactId,
      fullName: form.fullName,
      jobTitle: form.jobTitle,
      department: form.department,
      phone: form.phone,
      email: form.email,
      notes: form.notes,
      isPrimary: form.isPrimary === "true",
    });
    try {
      if (editing && contactId) {
        await updateContact(code, contactId, payload);
      } else {
        await createContact(code, payload);
      }
      navigate(customerHref(code, "contacts"), { state: { refreshContacts: true } });
    } catch (saveError: unknown) {
      setNotice(customersErrorMessage(saveError));
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? "Chỉnh sửa người liên hệ" : "Thêm người liên hệ"}
      closeTo={customerHref(code, "contacts")}
    >
      {loading ? (
        <p className="text-sm text-[var(--color-text-muted)]">Đang tải…</p>
      ) : loadFailed ? (
        <>
          <Notice tone="error">{notice ?? "Không tải được dữ liệu người liên hệ."}</Notice>
          <div className="mt-6 flex justify-end gap-3">
            <Button to={customerHref(code, "contacts")} variant="text">
              Đóng
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setNotice(null);
                setLoadFailed(false);
                setLoading(true);
                setReloadTick((n) => n + 1);
              }}
            >
              Thử lại
            </Button>
          </div>
        </>
      ) : (
        <>
          {notice ? <Notice tone="error">{notice}</Notice> : null}
          <ContactFormFields
            layout="stack"
            required
            values={{
              fullName: form.fullName,
              jobTitle: form.jobTitle,
              department: form.department,
              phone: form.phone,
              email: form.email,
              notes: form.notes,
            }}
            errors={errors}
            onChange={(key, value) => {
              setForm((prev) => ({ ...prev, [key]: value }));
              setErrors((prev) => ({ ...prev, [key]: undefined }));
            }}
            primaryMode="select"
            isPrimary={form.isPrimary}
            onPrimaryChange={(value) => setForm((prev) => ({ ...prev, isPrimary: String(value) }))}
          />
          <div className="mt-6 flex justify-end gap-3">
            <Button to={customerHref(code, "contacts")} variant="text">
              Hủy
            </Button>
            <Button loading={saving} onClick={save}>
              Lưu
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
}

export function CustomerContactsPage({ modal }: { modal?: boolean }) {
  const code = useCustomerCode();
  const { contactId } = useParams();
  const location = useLocation();
  const [contacts, setContacts] = useState<ApiContact[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Mã hoặc điều hướng đổi → bật lại loading ngay trong render, rồi effect tải lại.
  const loadTrigger = { code, key: location.key, state: location.state as unknown };
  const [loadingFor, setLoadingFor] = useState(loadTrigger);
  if (
    loadingFor.code !== loadTrigger.code ||
    loadingFor.key !== loadTrigger.key ||
    loadingFor.state !== loadTrigger.state
  ) {
    setLoadingFor(loadTrigger);
    setLoading(true);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    listContacts(code)
      .then((result) => {
        if (active) setContacts(result.contacts);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(customersErrorMessage(loadError));
        setContacts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, location.key, location.state]);

  const activeContacts = useMemo(() => (contacts ?? []).filter((row) => row.status === 1), [contacts]);
  const allowDeactivateContact = activeContacts.length > 1;

  return (
    <>
      <div className="mb-4 flex justify-between">
        <h2 className="text-base font-semibold">Danh sách người liên hệ</h2>
        <Button to={customerHref(code, "contacts/new")}>+ Thêm người liên hệ</Button>
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <DataTable
        loading={loading}
        skeletonCells={
          allowDeactivateContact
            ? ["barWide", "bar", "bar", "barNarrow", "barWide", "bar", "icon", "icon"]
            : ["barWide", "bar", "bar", "barNarrow", "barWide", "bar", "icon"]
        }
        columns={
          allowDeactivateContact
            ? ["Họ và tên", "Chức vụ", "Phòng ban", "Số điện thoại", "Email", "Vai trò liên hệ", "Trạng thái", "Hành động"]
            : ["Họ và tên", "Chức vụ", "Phòng ban", "Số điện thoại", "Email", "Vai trò liên hệ", "Trạng thái"]
        }
        rows={activeContacts.map((row) => {
          const cells: ReactNode[] = [
            <Link
              key={`${row.id}-name`}
              to={customerHref(code, `contacts/${row.id}/edit`)}
              className="font-semibold text-[var(--color-action-primary)]"
            >
              {row.fullName}
            </Link>,
            row.jobTitle || "—",
            row.department || "—",
            row.phone,
            nullableField(row.email),
            row.isPrimary ? "Liên hệ chính" : "Liên hệ phụ",
            <EntityStatusIcon key={`${row.id}-status`} status={row.status} variant="contact" />,
          ];
          if (allowDeactivateContact) {
            cells.push(
              <IconAction
                key={`${row.id}-deactivate`}
                label="Ngừng hoạt động"
                variant="danger"
                to={customerHref(code, `contacts/${row.id}/deactivate`)}
                icon={<IconLock open />}
              />,
            );
          }
          return cells;
        })}
      />
      {modal ? <ContactFormModal contactId={contactId} /> : null}
    </>
  );
}

export function CustomerSalesPage() {
  const code = useCustomerCode();
  const { isAdmin } = useCustomerContext();
  const [relations, setRelations] = useState<ApiSalesRelation[] | null>(null);
  const [accounts, setAccounts] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [addUsername, setAddUsername] = useState("");

  // Tải lại sau thao tác (thêm/gỡ sales).
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sales, users] = await Promise.all([listSalesRelations(code), listAllUsers()]);
      setRelations(sales.sales.filter((item) => item.status === "active"));
      setAccounts(users.users);
    } catch (loadError: unknown) {
      setError(customersErrorMessage(loadError));
      setRelations([]);
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, [code]);

  // Đổi mã → bật lại loading ngay trong render; effect chỉ set state trong callback của promise.
  const [loadingFor, setLoadingFor] = useState(code);
  if (loadingFor !== code) {
    setLoadingFor(code);
    setLoading(true);
    setError(null);
  }

  useEffect(() => {
    let active = true;
    Promise.all([listSalesRelations(code), listAllUsers()])
      .then(([sales, users]) => {
        if (!active) return;
        setRelations(sales.sales.filter((item) => item.status === "active"));
        setAccounts(users.users);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(customersErrorMessage(loadError));
        setRelations([]);
        setAccounts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  const accountByUsername = useMemo(() => {
    const map = new Map<string, ApiUser>();
    for (const account of accounts) {
      map.set(account.username.toLowerCase(), account);
      map.set(account.email.toLowerCase(), account);
    }
    return map;
  }, [accounts]);

  const salesOptions = useMemo(
    () =>
      accounts
        .filter(isActiveSalesUser)
        .map((account) => ({ value: account.email.trim().toLowerCase(), label: account.name })),
    [accounts],
  );

  const [unlinkTarget, setUnlinkTarget] = useState<{ username: string; name: string } | null>(null);
  const closeUnlink = useCallback(() => setUnlinkTarget(null), []);

  const remove = async (username: string) => {
    setPending(username);
    setError(null);
    try {
      await removeSalesRelation(code, username);
      await load();
    } catch (removeError: unknown) {
      setError(customersErrorMessage(removeError));
    } finally {
      setPending(null);
      setUnlinkTarget(null);
    }
  };

  const add = async () => {
    if (!addUsername) return;
    setPending("add");
    setError(null);
    try {
      await addSalesRelation(code, addUsername);
      setAddUsername("");
      await load();
    } catch (addError: unknown) {
      setError(customersErrorMessage(addError));
    } finally {
      setPending(null);
    }
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Nhân viên Sales phụ trách</h2>
        {isAdmin ? (
          <div className="flex flex-wrap items-end gap-2">
            <Field
              label="Thêm Sales"
              as="select"
              options={salesOptions}
              value={addUsername}
              placeholder="Chọn nhân viên"
              onChange={setAddUsername}
            />
            <Button variant="secondary" loading={pending === "add"} onClick={add}>
              + Thêm Sales liên quan
            </Button>
          </div>
        ) : null}
      </div>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <DataTable
        loading={loading}
        skeletonCells={
          isAdmin
            ? ["barWide", "barWide", "barNarrow", "barNarrow", "icon", "icon"]
            : ["barWide", "barWide", "barNarrow", "barNarrow", "icon"]
        }
        columns={
          isAdmin
            ? ["Nhân viên Sales", "Email", "Số điện thoại", "Ngày gán", "Trạng thái tài khoản", "Hành động"]
            : ["Nhân viên Sales", "Email", "Số điện thoại", "Ngày gán", "Trạng thái tài khoản"]
        }
        rows={(relations ?? []).map((row) => {
          const account = accountByUsername.get(row.salesUsername.toLowerCase());
          const accountActive = account?.enabled !== false;
          const cells: ReactNode[] = [
            userDisplayName(account, row.salesUsername),
            account?.email ?? "—",
            account?.phoneNumber ?? "—",
            formatDate(row.createdAt),
            <EntityStatusIcon key={`${row.salesUsername}-status`} status={accountActive ? "active" : "inactive"} />,
          ];
          if (isAdmin) {
            cells.push(
              <IconAction
                key={`${row.salesUsername}-unlink`}
                label="Gỡ liên kết"
                variant="danger"
                disabled={pending === row.salesUsername}
                onClick={() => setUnlinkTarget({ username: row.salesUsername, name: userDisplayName(account, row.salesUsername) })}
                icon={<IconUnlink />}
              />,
            );
          }
          return cells;
        })}
      />
      {unlinkTarget ? (
        <Modal title="Xác nhận gỡ liên kết" onClose={closeUnlink}>
          <p className="text-sm">
            Gỡ {unlinkTarget.name} khỏi khách hàng {code}? Sales này sẽ không còn xem được khách hàng và các báo giá liên quan.
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <Button variant="text" onClick={closeUnlink} disabled={pending === unlinkTarget.username}>
              Hủy
            </Button>
            <Button
              variant="error"
              loading={pending === unlinkTarget.username}
              onClick={() => remove(unlinkTarget.username)}
            >
              Gỡ liên kết
            </Button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

export function CustomerQuotesPage() {
  const code = useCustomerCode();
  const { user } = useAuth();
  const list = useInfinitePages<Quotation>({
    fetchPage: (page, pageSize) =>
      listCustomerQuotations(code, { page, pageSize }).then((listed) => ({
        items: listed.quotations,
        page: listed.page,
        pageSize: listed.pageSize,
        total: listed.total,
      })),
    getKey: (row) => row.code,
    toErrorMessage: quotationsErrorMessage,
    reloadKey: code,
    resetOnReload: true,
    pageSize: 50,
  });

  return (
    <>
      <h2 className="mb-4 text-base font-semibold">Danh sách báo giá của khách hàng</h2>
      {list.error ? <Notice tone="error">{list.error}</Notice> : null}
      <DataTable
        loading={list.initialLoading}
        skeletonCells={["link", "pill", "bar", "barNarrow", "barNarrow"]}
        columns={["Mã Báo giá", "Trạng thái quy trình", "Kết quả", "Sales phụ trách", "Ngày tạo"]}
        rows={list.rows.map((row) => [
          // Cùng đích với Danh sách báo giá: Sales chủ + nháp → form, + approved / rejected → tab Kết quả.
          <QuotationCodeLink key={row.code} quotation={row} user={user} />,
          <WorkflowStatusBadge key={`${row.code}-status`} status={row.workflowStatus} />,
          businessOutcomeLabel(row.businessOutcome),
          row.salesOwnerUsername,
          formatDate(row.createdAt),
        ])}
      />
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="customer-quotes-more"
      />
    </>
  );
}

function CustomerHistoryVersionCard({
  snapshot,
  defaultExpanded = false,
}: {
  snapshot: ApiCustomerHistorySnapshot;
  defaultExpanded?: boolean;
}) {
  const [open, setOpen] = useState(defaultExpanded);
  const customerFields = buildCustomerReadOnlyFields(snapshot, {
    includeCustomerCode: true,
    showEmptyOptionals: true,
  });

  return (
    <CollapsibleSection
      title={`Phiên bản ${snapshot.version}`}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      trailing={
        <span className="text-sm text-[var(--color-text-muted)]">
          {formatDateTime(snapshot.snapshotAt)}
          {snapshot.snapshotBy ? ` · ${snapshot.snapshotBy}` : ""}
        </span>
      }
    >
      <div className="form-grid form-grid--2 mb-6">
        {customerFields.map((field) => (
          <ViewOnlyField key={field.label} label={field.label} value={field.value} icon={field.icon} />
        ))}
      </div>
      <h3 className="mb-3 text-sm font-semibold">Người liên hệ tại phiên bản này</h3>
      <DataTable
        emptyHint="Không có người liên hệ trong phiên bản này."
        columns={["Họ và tên", "Chức vụ", "Phòng ban", "Số điện thoại", "Email", "Vai trò", "Trạng thái"]}
        rows={snapshot.contacts.map((row) => [
          row.fullName,
          nullableField(row.jobTitle),
          nullableField(row.department),
          row.phone,
          nullableField(row.email),
          row.isPrimary ? "Liên hệ chính" : "Liên hệ phụ",
          contactStatusLabel(row.status),
        ])}
      />
    </CollapsibleSection>
  );
}

export function CustomerHistoryPage() {
  const code = useCustomerCode();
  const list = useInfinitePages<ApiCustomerHistorySnapshot>({
    fetchPage: (page, pageSize) =>
      listCustomerHistory(code, { page, pageSize }).then((listed) => ({
        items: listed.snapshots,
        page: listed.page,
        pageSize: listed.pageSize,
        total: listed.total,
      })),
    getKey: (snapshot) => String(snapshot.version),
    toErrorMessage: customersErrorMessage,
    reloadKey: code,
    resetOnReload: true,
    pageSize: 50,
  });

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold">Lịch sử thông tin khách hàng</h2>
        <Badge>Chỉ đọc</Badge>
      </div>
      {list.error ? <Notice tone="error">{list.error}</Notice> : null}
      {list.initialLoading ? (
        <p className="text-sm text-[var(--color-text-muted)]">Đang tải…</p>
      ) : list.rows.length === 0 ? (
        list.error ? null : <p className="text-sm text-[var(--color-text-muted)]">Chưa có phiên bản lịch sử.</p>
      ) : (
        <div className="space-y-4">
          {list.rows.map((snapshot, index) => (
            <Card key={snapshot.version} className="p-0">
              <CustomerHistoryVersionCard snapshot={snapshot} defaultExpanded={index === 0} />
            </Card>
          ))}
          <p className="text-sm text-[var(--color-text-muted)]">
            Hiển thị {list.rows.length} / tổng {list.total} phiên bản
          </p>
        </div>
      )}
      <InfiniteListFooter
        sentinelRef={list.sentinelRef}
        hasMore={list.hasMore}
        loadingMore={list.loadingMore}
        moreError={list.moreError}
        onRetry={list.loadNext}
        testId="customer-history-more"
      />
    </>
  );
}

export function CustomerDeactivatePage() {
  const code = useCustomerCode();
  const navigate = useNavigate();
  const { isAdmin } = useCustomerContext();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (!isAdmin) return;
    setPending(true);
    setError(null);
    try {
      await deactivateCustomer(code);
      navigate("/customers");
    } catch (deactivateError: unknown) {
      setError(customersErrorMessage(deactivateError));
      setPending(false);
    }
  };

  return (
    <>
      <CustomerDetailPage />
      <Modal title="Xác nhận ngừng hoạt động" closeTo={customerHref(code)}>
        <p className="text-sm">Khách hàng sẽ chuyển sang trạng thái Ngừng hoạt động và không được chọn khi tạo báo giá mới.</p>
        {!isAdmin ? <Notice tone="error">Chỉ ADMIN mới được ngừng hoạt động khách hàng.</Notice> : null}
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="mt-6 flex justify-end gap-3">
          <Button to={customerHref(code)} variant="text">
            Hủy
          </Button>
          <Button variant="error" loading={pending} disabled={!isAdmin} onClick={confirm}>
            Ngừng hoạt động
          </Button>
        </div>
      </Modal>
    </>
  );
}

export function ContactDeactivatePage() {
  const code = useCustomerCode();
  const { contactId } = useParams();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (!contactId) return;
    setPending(true);
    setError(null);
    try {
      await deactivateContact(code, contactId);
      navigate(customerHref(code, "contacts"), { state: { refreshContacts: true } });
    } catch (deactivateError: unknown) {
      setError(customersErrorMessage(deactivateError));
      setPending(false);
    }
  };

  return (
    <>
      <CustomerContactsPage />
      <Modal title="Xác nhận ngừng hoạt động" closeTo={customerHref(code, "contacts")}>
        <p className="text-sm">Người liên hệ sẽ chuyển sang trạng thái Ngừng hoạt động.</p>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div className="mt-6 flex justify-end gap-3">
          <Button to={customerHref(code, "contacts")} variant="text">
            Hủy
          </Button>
          <Button variant="error" loading={pending} onClick={confirm}>
            Ngừng hoạt động
          </Button>
        </div>
      </Modal>
    </>
  );
}

