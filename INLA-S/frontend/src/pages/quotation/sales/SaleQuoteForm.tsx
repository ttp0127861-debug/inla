import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  discardDraftSave,
  enqueueDraftSave,
  getDraftSaveJob,
  pendingDraftSaveFor,
  supersedeDraftSaves,
} from "../../../lib/draftSaveQueue";
import {
  getCustomer,
  customersErrorMessage,
  listContacts,
  listCustomers,
  type ApiContact,
  type ApiCustomer,
} from "../../../api/customers";
import {
  createQuotation,
  customerNotAssignedToastMessage,
  getQuotation,
  isCustomerNotAssignedError,
  QuotationsApiError,
  quotationsErrorMessage,
  submitQuotation,
  updateQuotationDraft,
} from "../../../api/quotations";
import { useAuth } from "../../../auth/AuthContext";
import { homeFor } from "../../../auth/cognito";
import { Button } from "../../../components/ui/Button";
import { showToast } from "../../../components/ui/toast";
import { Card, PageTitle } from "../../../components/ui/DataTable";
import { Combobox } from "../../../components/ui/Combobox";
import { CircleIconButton, CollapsibleSection } from "../../../components/ui/CollapsibleSection";
import { Field } from "../../../components/ui/Field";
import { ViewOnlyField, ViewOnlyFieldValueLoading } from "../../../components/ui/ViewOnlyField";
import { fieldIcons } from "../../../components/ui/fieldIcons";
import { HoverTooltip } from "../../../components/ui/HoverTooltip";
import {
  lineItemFieldLabel,
  lineItemsFromDetail,
  mergeLineSalesDetailIntoRow,
  validateLineItemDrafts,
  bm02InnerDimFormatMessage,
  type LineItemDraft,
} from "../../../lib/lineItems";
import { RESUBMIT_REASON_MAX, resubmitReasonError } from "../../../lib/closingForm";
import { fetchQuotationLineSalesCached } from "../../../lib/quotationLineSalesCache";
import { deleteObjectFromS3, putObjectToS3 } from "../../../api/storage";
import { clearQuotationLineSalesCache } from "../../../lib/quotationLineSalesCache";
import { useFreshLineCaches } from "../../../lib/useFreshLineCaches";
import { quotationAttachmentStorageKey } from "../../../lib/storageKey";
import { draftAttachmentOps } from "../../../lib/quotationAttachmentUpload";
import {
  canSalesEditDraft,
  quotationDetailLinkForViewer,
  quotationOwnerMatches,
  viewerIsSales,
} from "../../../lib/quotationAccess";
import { Bm02LineItemsSkeleton } from "../Bm02LineItemsEditor";
import { LineItemsEditor } from "../LineItemsEditor";
import { QuoteInlineCustomerDrawer } from "../QuoteInlineCustomerDrawer";
import { QuoteInlineContactDrawer } from "../QuoteInlineContactDrawer";
import { quoteHref, useQuotationCode } from "../quotationContext";
import { useQuotationApiNavigation } from "../quotationListHelpers";
import {
  customerComboboxLabel,
  emptySalesForm,
  salesBodyFromForm,
  salesFormCanonical,
  type SalesFormState,
} from "./salesDraftFormModel";

function SalesFormNotice({ tone, children }: { tone: "error" | "info" | "ok"; children: string }) {
  const toneClass =
    tone === "error" ? "bg-[#fef2f2] text-[#b91c1c]" : tone === "ok" ? "bg-[#f0fdf4] text-[#166534]" : "bg-[var(--color-action-soft)] text-[var(--color-text-body)]";
  return (
    <p
      className={`mb-4 rounded-[var(--radius-sm)] p-3 text-sm ${toneClass}`}
      role={tone === "error" ? "alert" : undefined}
      data-testid={tone === "error" ? "quote-error" : undefined}
    >
      {children}
    </p>
  );
}

/** Tải tệp lên S3 lỗi trong «Lưu & xử lý»: báo đúng tên tệp thay vì lỗi chung. */
class AttachmentUploadError extends Error {}

/** Dữ liệu form gửi kèm job Lưu nháp, để «Sửa lại» nạp lại khi lưu lỗi. */
type SalesDraftSnapshot = {
  form: SalesFormState;
  removedSavedLines: LineItemDraft[];
  selectedCustomer: ApiCustomer | null;
  maxSavedLineNumber: number;
  clonedFromCode: string | null;
  baselineSignature: string | null;
};

type SaleQuoteFormProps = { mode: "create" | "edit"; initialCustomerCode?: string };

export function SaleQuoteForm(props: SaleQuoteFormProps) {
  const [search] = useSearchParams();
  const restoreId = search.get("restore");
  return <SaleQuoteFormBody key={restoreId ?? ""} {...props} restoreId={restoreId} />;
}

function SaleQuoteFormBody({ mode, initialCustomerCode, restoreId }: SaleQuoteFormProps & { restoreId: string | null }) {
  const navigate = useNavigate();
  const editCode = useQuotationCode();
  useFreshLineCaches(mode === "edit" ? editCode : null);
  const { user } = useAuth();
  /** Job lỗi được mở lại (đọc một lần khi mở form); null nếu không có hoặc không khớp route. */
  const [restored] = useState(() => {
    const job = restoreId ? getDraftSaveJob(restoreId) : undefined;
    if (!job?.draft || job.ownerUsername !== user?.username || job.stale || job.status !== "failed" || job.code !== (mode === "edit" ? editCode : null)) return null;
    return {
      jobId: job.id,
      requestId: job.mode === "create" ? (job.requestId ?? job.id) : undefined,
      draft: job.draft as SalesDraftSnapshot,
    };
  });
  const [form, setForm] = useState<SalesFormState>(() => restored?.draft.form ?? { ...emptySalesForm });
  const [maxSavedLineNumber, setMaxSavedLineNumber] = useState(restored?.draft.maxSavedLineNumber ?? 0);
  const [customerDrawerOpen, setCustomerDrawerOpen] = useState(false);
  const [customerDrawerFormKey, setCustomerDrawerFormKey] = useState(0);
  const [contactDrawerOpen, setContactDrawerOpen] = useState(false);
  const [contactDrawerFormKey, setContactDrawerFormKey] = useState(0);
  const [clonedFromCode, setClonedFromCode] = useState<string | null>(restored?.draft.clonedFromCode ?? null);
  const [customers, setCustomers] = useState<ApiCustomer[]>([]);
  const [contacts, setContacts] = useState<ApiContact[]>([]);
  /** Kết quả tải liên hệ gần nhất, theo mã khách; chưa có kết quả cho khách đang chọn là đang tải. */
  const [contactsLoad, setContactsLoad] = useState<{ code: string; status: "error" | "loaded" } | null>(null);
  const [contactsAttempt, setContactsAttempt] = useState(0);
  const [customerQuery, setCustomerQuery] = useState(() =>
    restored?.draft.selectedCustomer ? customerComboboxLabel(restored.draft.selectedCustomer) : "",
  );
  const [selectedCustomer, setSelectedCustomer] = useState<ApiCustomer | null>(restored?.draft.selectedCustomer ?? null);
  const [loading, setLoading] = useState(mode === "edit");
  const [waitingDraftSave, setWaitingDraftSave] = useState(() => mode === "edit" && Boolean(editCode) && pendingDraftSaveFor(editCode ?? "") !== null);
  /** Chế độ sửa: chưa tải được nháp trên server → ẩn form, không cho lưu/gửi đè lên nháp. */
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  /** Nháp đã tải nhưng `getCustomer` lỗi: mã khách để tải lại. */
  const [failedCustomerCode, setFailedCustomerCode] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [customerSectionOpen, setCustomerSectionOpen] = useState(true);
  const [bm02SectionOpen, setBm02SectionOpen] = useState(true);
  /** Dòng đã lưu bị xóa khỏi form: file của chúng phải xóa trên S3 khi Lưu nháp. */
  const [removedSavedLines, setRemovedSavedLines] = useState<LineItemDraft[]>(restored?.draft.removedSavedLines ?? []);
  const [baselineSignature, setBaselineSignature] = useState<string | null>(restored?.draft.baselineSignature ?? null);
  /** «Lưu & xử lý» ở create: mã nháp đã POST thành công, để bấm lại không POST thêm nháp. */
  const submitCreatedCodeRef = useRef<string | null>(null);
  /** `clientRequestId` của POST trong «Lưu & xử lý»: giữ đến khi POST thành công, để mất phản hồi cũng không tạo trùng. */
  const submitCreateRequestIdRef = useRef<string | null>(restored?.requestId ?? null);
  /** Đã gửi lệnh submit mà chưa nhận phản hồi thành công: lần bấm lại gặp 409 có thể do server đã nhận submit trước. */
  const submitSentRef = useRef(false);
  /** Đang gửi «Lưu & xử lý»: chặn click thứ hai trong cùng tick, trước khi state `pending` kịp render. */
  const submitInFlightRef = useRef(false);
  /** «Lưu & xử lý» đã ghi DB nhưng tệp chưa tải xong: tệp chỉ còn trên form, cảnh báo khi đóng tab. */
  const [filesNotUploaded, setFilesNotUploaded] = useState(false);
  useEffect(() => {
    if (!filesNotUploaded) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [filesNotUploaded]);

  const canMutate = canSalesEditDraft(user);
  const navigateApiError = useQuotationApiNavigation();
  const quoteFormCancelTo = viewerIsSales(user) ? homeFor(user?.groups ?? []) : "/quotations";
  const customerReady = Boolean(form.customerId && selectedCustomer);
  const formHydrating = mode === "edit" && loading;
  const showSalesSections = mode === "edit" || customerReady;

  // Các reset dưới đây chạy ngay trong render khi giá trị nguồn đổi, thay cho setState trong effect.
  const [createBaselineFor, setCreateBaselineFor] = useState({ mode, initialCustomerCode });
  if (createBaselineFor.mode !== mode || createBaselineFor.initialCustomerCode !== initialCustomerCode) {
    setCreateBaselineFor({ mode, initialCustomerCode });
    if (mode === "create") setBaselineSignature(null);
  }

  const [editBaselineFor, setEditBaselineFor] = useState({ mode, editCode });
  if (editBaselineFor.mode !== mode || editBaselineFor.editCode !== editCode) {
    setEditBaselineFor({ mode, editCode });
    if (mode === "edit") {
      setBaselineSignature(null);
      setLoading(true);
      setLoadFailed(false);
      setFailedCustomerCode(null);
    }
  }

  if (mode === "create" && baselineSignature === null && user?.username) {
    setBaselineSignature(salesFormCanonical(form));
  }

  const formSignature = useMemo(() => salesFormCanonical(form), [form]);
  const formDirty = baselineSignature !== null && formSignature !== baselineSignature;

  // Đọc navigate/user/navigateApiError mới nhất mà không tải lại khi chúng đổi (giữ deps [mode, editCode]).
  const leaveIfNotEditable = useEffectEvent((detail: Awaited<ReturnType<typeof getQuotation>>, code: string) => {
    if (detail.quotation.workflowStatus !== "draft") {
      // Không còn nháp: về tab hợp vai trò (Sales chủ + approved / rejected → Kết quả).
      navigate(quotationDetailLinkForViewer(code, detail.quotation, user), { replace: true });
      return true;
    }
    if (!quotationOwnerMatches(detail.quotation, user)) {
      navigate("/shared/forbidden", { replace: true });
      return true;
    }
    return false;
  });
  const navigateLoadError = useEffectEvent((loadError: unknown) => navigateApiError(loadError));

  useEffect(() => {
    if (mode !== "edit" || !editCode) return;
    let active = true;
    const waiting = pendingDraftSaveFor(editCode);
    (waiting ?? Promise.resolve())
      .then(() => {
        if (!active) return null;
        setWaitingDraftSave(false);
        return getQuotation(editCode);
      })
      .then(async (detail) => {
        if (!active || !detail) return;
        if (leaveIfNotEditable(detail, editCode)) return;
        // Mở lại từ job lỗi: giữ dữ liệu đã nhập, không ghi đè bằng bản trên server.
        if (restored) {
          setLoading(false);
          return;
        }
        const loadedForm: SalesFormState = {
          ...emptySalesForm,
          customerId: detail.quotation.customerId ?? "",
          contactId: detail.quotation.contactId ?? "",
          lineItems: lineItemsFromDetail(detail),
          ...(detail.quotation.currentCycleType === "re_submit" && detail.resubmitReason !== undefined
            ? { resubmitReason: detail.resubmitReason ?? "" }
            : {}),
        };
        setForm(loadedForm);
        setMaxSavedLineNumber(Math.max(0, ...loadedForm.lineItems.map((r) => r.lineNumber)));
        setBaselineSignature(salesFormCanonical(loadedForm));
        setClonedFromCode(detail.quotation.clonedFromCode ?? null);
        setRemovedSavedLines([]);
        const customerCode = detail.quotation.customerCode?.trim();
        if (customerCode) {
          try {
            const { customer } = await getCustomer(customerCode);
            if (!active) return;
            setSelectedCustomer(customer);
            setCustomerQuery(customerComboboxLabel(customer));
          } catch {
            if (!active) return;
            setError(customersErrorMessage(new Error("Không tải được khách hàng.")));
            setFailedCustomerCode(customerCode);
          }
        }
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        if (navigateLoadError(loadError)) return;
        setError(quotationsErrorMessage(loadError));
        setLoadFailed(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [mode, editCode, restored, loadAttempt]);

  const retryLoad = () => {
    setError(null);
    setLoadFailed(false);
    setLoading(true);
    setLoadAttempt((n) => n + 1);
  };

  const retryLoadCustomer = async (code: string) => {
    setError(null);
    setFailedCustomerCode(null);
    try {
      const { customer } = await getCustomer(code);
      // Không đụng `contactId` của nháp; người dùng đã chọn khách khác thì giữ lựa chọn đó.
      setSelectedCustomer((prev) => prev ?? customer);
      setCustomerQuery(customerComboboxLabel(customer));
    } catch {
      setError(customersErrorMessage(new Error("Không tải được khách hàng.")));
      setFailedCustomerCode(code);
    }
  };

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      listCustomers({ q: customerQuery || undefined, status: 1, hasPrimaryContact: true, pageSize: 20 })
        .then((result) => {
          if (active) setCustomers(result.customers);
        })
        .catch(() => {
          if (active) setCustomers([]);
        });
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [customerQuery]);

  // Bỏ chọn khách hàng → xóa danh sách liên hệ ngay trong render.
  const contactsSourceCode = form.customerId ? selectedCustomer?.code : undefined;
  if (!contactsSourceCode && contacts.length > 0) {
    setContacts([]);
  }
  if (!contactsSourceCode && contactsLoad) {
    setContactsLoad(null);
  }
  const contactsStatus = contactsLoad && contactsLoad.code === contactsSourceCode ? contactsLoad.status : "loading";

  /** Khách đang chọn, cho callback bất đồng bộ của drawer liên hệ. */
  const customerIdRef = useRef(form.customerId);
  useEffect(() => {
    customerIdRef.current = form.customerId;
  }, [form.customerId]);

  useEffect(() => {
    if (!form.customerId || !selectedCustomer?.code) return;
    let active = true;
    const code = selectedCustomer.code;
    listContacts(code)
      .then((result) => {
        if (!active) return;
        const activeContacts = result.contacts.filter((c) => c.status === 1);
        setContacts(activeContacts);
        setContactsLoad({ code, status: "loaded" });
        setForm((f) => {
          if (f.contactId && activeContacts.some((c) => c.id === f.contactId)) return f;
          if (activeContacts.length === 1) return { ...f, contactId: activeContacts[0]!.id };
          return { ...f, contactId: "" };
        });
      })
      .catch(() => {
        if (!active) return;
        // Tải lại lỗi: giữ liên hệ đã có của đúng khách này (gồm người vừa tạo), bỏ của khách khác.
        setContacts((prev) => prev.filter((c) => c.customerId === form.customerId));
        setContactsLoad({ code, status: "error" });
      });
    return () => {
      active = false;
    };
  }, [form.customerId, selectedCustomer?.code, contactsAttempt]);

  const retryLoadContacts = () => {
    setContactsLoad(null);
    setContactsAttempt((n) => n + 1);
  };

  const pickCustomer = (customer: ApiCustomer) => {
    setSelectedCustomer(customer);
    setForm((f) => ({ ...f, customerId: customer.id, contactId: "" }));
    setCustomerQuery(customerComboboxLabel(customer));
    setBm02SectionOpen(true);
  };

  useEffect(() => {
    const code = initialCustomerCode?.trim();
    if (mode !== "create" || !code || restored) return;
    let active = true;
    getCustomer(code)
      .then(async ({ customer }) => {
        if (!active) return;
        if (customer.status !== 1) return;
        let contactList: { contacts: ApiContact[] };
        try {
          contactList = await listContacts(customer.code);
        } catch {
          return;
        }
        if (!active) return;
        const hasActivePrimary = contactList.contacts.some((c) => c.isPrimary && c.status === 1);
        if (!hasActivePrimary) return;
        pickCustomer(customer);
        setCustomers((prev) => (prev.some((row) => row.id === customer.id) ? prev : [customer, ...prev]));
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(customersErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, [mode, initialCustomerCode, restored]);

  const customerOptions = useMemo(() => customers.map(customerComboboxLabel), [customers]);
  const selectedCustomerLabel = selectedCustomer ? customerComboboxLabel(selectedCustomer) : "";
  const soleContact = contacts.length === 1 ? contacts[0] : undefined;
  const openContactDrawer = () => {
    setContactDrawerFormKey((k) => k + 1);
    setContactDrawerOpen(true);
  };
  const contactAddButton =
    canMutate && selectedCustomer && contactsStatus === "loaded" ? (
      <CircleIconButton
        label="Thêm người liên hệ"
        variant="add"
        size="inField"
        onClick={openContactDrawer}
      />
    ) : undefined;
  const lineErrors = useMemo(() => validateLineItemDrafts(form.lineItems), [form.lineItems]);
  const contactRuleOk = Boolean(form.contactId.trim());
  const reasonError = form.resubmitReason === undefined ? null : resubmitReasonError(form.resubmitReason);
  const canSaveDraft = Boolean(
    canMutate && form.customerId && contactRuleOk && formDirty,
  );
  const canSubmitSales = Boolean(
    canMutate && form.customerId && contactRuleOk && form.lineItems.length >= 1 && lineErrors.length === 0 && !reasonError,
  );
  const salesSubmitBlockedTooltip = "Bạn không thể submit báo giá khi chưa đủ thông tin!";

  /** Đã enqueue Lưu nháp trong lần mở form này (form rời trang ngay sau đó). */
  const draftEnqueuedRef = useRef(false);

  const changeLineItems = (lineItems: LineItemDraft[]) => {
    const kept = new Set(lineItems.map((r) => r.lineNumber));
    const dropped = form.lineItems.filter(
      (r) => !kept.has(r.lineNumber) && (r.attachments.existing?.length ?? 0) > 0,
    );
    if (dropped.length) setRemovedSavedLines((prev) => [...prev, ...dropped]);
    setForm((f) => ({ ...f, lineItems }));
  };

  const saveDraft = () => {
    // Bấm 2 lần liền: click thứ 2 tới trước khi form rời trang → không enqueue lần nữa (T19 3: không trùng nháp).
    if (draftEnqueuedRef.current) return;
    if (formHydrating || loadFailed) return;
    if (!canSalesEditDraft(user)) {
      setError("Chỉ nhân viên Sales được lưu nháp báo giá.");
      return;
    }
    if (!formDirty) return;
    if (!form.customerId || !form.contactId.trim()) {
      setError("Chọn khách hàng và người liên hệ.");
      return;
    }
    // Lưu nháp chỉ bắt buộc khách + liên hệ (kể cả 0 dòng); riêng lọt lòng sai định dạng thì chặn vì sẽ mất dữ liệu.
    const formatError = bm02InnerDimFormatMessage(form.lineItems);
    if (formatError) {
      setError(formatError);
      return;
    }
    // Để trống vẫn lưu được (submit sẽ đòi lại); quá dài thì server từ chối cả nháp.
    if ((form.resubmitReason?.trim().length ?? 0) > RESUBMIT_REASON_MAX) {
      setError(reasonError);
      return;
    }
    setError(null);
    const { uploads, deletes } = draftAttachmentOps(form.lineItems, removedSavedLines);
    draftEnqueuedRef.current = true;
    // «Lưu & xử lý» lỗi giữa chừng có thể đã tạo nháp: sửa nháp đó, hoặc POST lại cùng `clientRequestId`.
    const code = mode === "edit" ? editCode : submitCreatedCodeRef.current;
    enqueueDraftSave({
      ownerUsername: user?.username ?? "",
      mode: code ? "edit" : "create",
      code,
      body: salesBodyFromForm(form),
      uploads,
      deletes,
      requestId: code ? undefined : (submitCreateRequestIdRef.current ?? undefined),
      draft: {
        form,
        removedSavedLines,
        selectedCustomer,
        maxSavedLineNumber,
        clonedFromCode,
        baselineSignature,
      } satisfies SalesDraftSnapshot,
    });
    // Job mới thay job lỗi đã mở lại.
    if (restored) discardDraftSave(restored.jobId);
    navigate(homeFor(user?.groups ?? []));
  };

  const syncAttachmentsBeforeSubmit = async (code: string, submitForm: typeof form) => {
    const { uploads, deletes } = draftAttachmentOps(submitForm.lineItems, removedSavedLines);
    if (uploads.length === 0 && deletes.length === 0) return;
    const results = await Promise.allSettled(
      uploads.map((u) =>
        putObjectToS3(quotationAttachmentStorageKey(code, u.lineNumber, "sales", u.fileName), u.file, u.contentType),
      ),
    );
    const failed = uploads.filter((_, i) => results[i]?.status === "rejected").map((u) => u.fileName);
    if (failed.length > 0) throw new AttachmentUploadError(`Không tải lên được tệp: ${failed.join(", ")}. Bấm lại để thử lại.`);
    await Promise.allSettled(deletes.map((d) => deleteObjectFromS3(d.storageKey)));
    clearQuotationLineSalesCache(code);
  };

  const sendSubmit = async () => {
    if (!canMutate || formHydrating || loadFailed) return;
    if (form.lineItems.length < 1) {
      setError("Thêm ít nhất một dòng sản phẩm BM02.");
      return;
    }
    if (!contactRuleOk) {
      setError("Chọn người liên hệ.");
      return;
    }
    if (lineErrors.length) return;
    if (submitInFlightRef.current) return;
    submitInFlightRef.current = true;
    setPending(true);
    setError(null);
    let code = editCode;
    try {
      // Dòng chưa mở chưa có chi tiết trên form: tải GET sales của từng dòng đó, ghép vào form, rồi kiểm đủ trước khi gửi.
      let submitForm = form;
      if (mode === "edit" && editCode && form.lineItems.some((r) => !r.salesDetailLoaded)) {
        const lineItems = await Promise.all(
          form.lineItems.map(async (row) =>
            row.salesDetailLoaded ? row : mergeLineSalesDetailIntoRow(row, await fetchQuotationLineSalesCached(editCode, row.lineNumber)),
          ),
        );
        submitForm = { ...form, lineItems };
        setForm(submitForm);
        const fullErrors = validateLineItemDrafts(lineItems);
        const firstError = fullErrors[0];
        if (firstError) {
          const pos = lineItems.findIndex((r) => r.lineNumber === firstError.lineNumber) + 1;
          setError(`SKU dòng ${pos}: chưa đủ thông tin để gửi (${firstError.fields.map(lineItemFieldLabel).join(", ")}).`);
          return;
        }
      }
      // Job lưu nền còn chạy phải xong trước, để không ghi đè dữ liệu gửi đi.
      const waiting = code ? pendingDraftSaveFor(code) : null;
      if (waiting) await waiting;
      if (mode === "create") {
        code = submitCreatedCodeRef.current;
        if (code) {
          await updateQuotationDraft(code, salesBodyFromForm(submitForm));
        } else {
          submitCreateRequestIdRef.current ??= crypto.randomUUID();
          const created = await createQuotation({ ...salesBodyFromForm(submitForm), clientRequestId: submitCreateRequestIdRef.current });
          code = created.quotation.code;
          submitCreatedCodeRef.current = code;
          // Mở lại từ job lỗi: POST có thể trả nháp đã tạo trước đó → PUT dữ liệu hiện tại.
          if (restored?.requestId) await updateQuotationDraft(code, salesBodyFromForm(submitForm));
        }
      } else if (editCode) {
        await updateQuotationDraft(editCode, salesBodyFromForm(submitForm));
      }
      if (!code) return;
      // DB đã đổi: bỏ chi tiết Sales đã cache, kể cả khi không có tệp hoặc bước gửi sau đó lỗi.
      clearQuotationLineSalesCache(code);
      // DB đã nhận dữ liệu mới: bỏ job lỗi đã mở lại và chặn job cũ khác ghi đè. Tệp vẫn còn trên form.
      const { uploads } = draftAttachmentOps(submitForm.lineItems, removedSavedLines);
      setFilesNotUploaded(uploads.length > 0);
      if (restored) discardDraftSave(restored.jobId);
      supersedeDraftSaves({ code, requestId: submitCreateRequestIdRef.current ?? undefined, uploads });
      // File đang chờ: lưu DB xong thì tải lên S3 (và xóa file đã bỏ) trước khi gửi xử lý; lỗi thì dừng, bấm lại sẽ tải lại.
      await syncAttachmentsBeforeSubmit(code, submitForm);
      setFilesNotUploaded(false);
      submitSentRef.current = true;
      const submitted = await submitQuotation(code);
      navigate(quoteHref(submitted.quotation.code));
    } catch (submitError: unknown) {
      // 409 sau khi đã gửi submit (mất phản hồi): báo giá không còn là nháp thì coi là thành công.
      if (submitSentRef.current && code && submitError instanceof QuotationsApiError && submitError.status === 409) {
        const current = await getQuotation(code).catch(() => null);
        if (current && current.quotation.workflowStatus !== "draft") {
          navigate(quoteHref(code));
          return;
        }
      }
      // Quan hệ Sales–khách đã bị gỡ (PUT hoặc submit trả CUSTOMER_NOT_ASSIGNED): báo bằng toast, ở lại form.
      if (isCustomerNotAssignedError(submitError)) {
        showToast(customerNotAssignedToastMessage(selectedCustomer?.name), "error");
        return;
      }
      setError(submitError instanceof AttachmentUploadError ? submitError.message : quotationsErrorMessage(submitError));
    } finally {
      submitInFlightRef.current = false;
      setPending(false);
    }
  };

  if (mode === "edit" && !editCode) {
    return null;
  }

  const pageTitle = (
    <PageTitle
      title={mode === "edit" ? "" : "Tạo báo giá mới"}
      kicker={mode === "edit" && editCode ? `${editCode} · Bản nháp` : undefined}
    />
  );
  const errorNotice = error ? <SalesFormNotice tone="error">{error}</SalesFormNotice> : null;

  if (loadFailed) {
    return (
      <>
        {pageTitle}
        {errorNotice}
        <Button variant="secondary" testId="quote-load-retry" onClick={retryLoad}>
          Thử lại
        </Button>
      </>
    );
  }

  return (
    <>
      {pageTitle}
      {errorNotice}
      {failedCustomerCode && form.customerId && !selectedCustomer ? (
        <div className="mb-4">
          <Button variant="secondary" testId="quote-customer-retry" onClick={() => void retryLoadCustomer(failedCustomerCode)}>
            Tải lại khách hàng
          </Button>
        </div>
      ) : null}
      <div
        className="form-stack min-w-0 max-w-full"
        aria-busy={formHydrating || undefined}
        aria-label={formHydrating ? "Đang tải báo giá" : undefined}
      >
        {formHydrating && waitingDraftSave ? (
          <p role="status" className="text-sm text-[var(--color-text-muted)]">
            Đang lưu bản nháp… Vui lòng chờ.
          </p>
        ) : null}
        {!formHydrating && form.resubmitReason !== undefined ? (
          <Card>
            <Field
              label="Lý do gửi lại"
              iconKind="note"
              as="textarea"
              rows={3}
              required
              requiredInside
              labelOnHover={false}
              showStaticLabel
              value={form.resubmitReason}
              onChange={(value) => setForm((f) => ({ ...f, resubmitReason: value }))}
              error={reasonError ?? undefined}
              disabled={!canMutate || pending}
              testId="quote-resubmit-reason"
            />
          </Card>
        ) : null}
        <Card>
          <CollapsibleSection
            title="Thông tin khách hàng"
            open={customerSectionOpen}
            onToggle={() => setCustomerSectionOpen((v) => !v)}
          >
            <div className="form-grid form-grid--2 items-center">
              {clonedFromCode ? (
                <ViewOnlyField label="Sao chép từ" iconKind="note" value={clonedFromCode} alignWithControl />
              ) : null}
              {formHydrating ? (
                <>
                  <ViewOnlyFieldValueLoading label="Tìm khách hàng" iconKind="customer" />
                  <ViewOnlyFieldValueLoading label="Người liên hệ" iconKind="contact" />
                  <ViewOnlyFieldValueLoading label="Mã số thuế" iconKind="tax" />
                  <ViewOnlyFieldValueLoading label="Số điện thoại" iconKind="phone" />
                  <ViewOnlyFieldValueLoading label="Địa chỉ" iconKind="address" />
                </>
              ) : null}
              {!formHydrating ? (
              <>
              <Combobox
                label="Tìm khách hàng"
                testId="quote-customer"
                icon={fieldIcons.customer}
                required
                requiredInside
                allowCustom={false}
                placeholder="Nhập tên hoặc mã KH"
                value={selectedCustomerLabel}
                onChange={(label) => {
                  const match = customers.find((customer) => customerComboboxLabel(customer) === label);
                  if (match) pickCustomer(match);
                }}
                onDraftChange={(draft) => {
                  setCustomerQuery(draft);
                  if (selectedCustomer && draft !== customerComboboxLabel(selectedCustomer)) {
                    setSelectedCustomer(null);
                    setForm((f) => ({ ...f, customerId: "", contactId: "" }));
                  }
                }}
                options={customerOptions}
                disabled={!canMutate}
                trailing={
                  canMutate ? (
                    <CircleIconButton
                      label="Tạo khách hàng mới"
                      variant="add"
                      size="inField"
                      onClick={() => {
                        setCustomerDrawerFormKey((k) => k + 1);
                        setCustomerDrawerOpen(true);
                      }}
                    />
                  ) : undefined
                }
              />
              {showSalesSections ? (
                <>
                  {soleContact ? (
                    <div className="relative w-full">
                      <ViewOnlyField
                        label="Người liên hệ"
                        iconKind="contact"
                        value={soleContact.fullName}
                        alignWithControl
                      />
                      {contactAddButton ? (
                        <span
                          className="absolute top-1/2 right-0 z-[2] -translate-y-1/2"
                          onMouseDown={(event) => event.preventDefault()}
                        >
                          {contactAddButton}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <Field
                      label="Người liên hệ"
                      iconKind="contact"
                      required
                      requiredInside
                      allowEmpty
                      as="select"
                      placeholder="Chọn người liên hệ"
                      testId="quote-contact"
                      options={contacts.map((c) => ({ value: c.id, label: c.fullName }))}
                      value={form.contactId}
                      onChange={(value) => setForm((f) => ({ ...f, contactId: value }))}
                      disabled={!canMutate || !form.customerId}
                      trailing={contactAddButton}
                    />
                  )}
                  <ViewOnlyField
                    label="Mã số thuế"
                    iconKind="tax"
                    value={selectedCustomer?.taxId ?? ""}
                    alignWithControl
                  />
                  <ViewOnlyField
                    label="Số điện thoại"
                    iconKind="phone"
                    value={selectedCustomer?.phone ?? ""}
                    alignWithControl
                  />
                  <ViewOnlyField
                    label="Địa chỉ"
                    iconKind="address"
                    value={selectedCustomer?.addressLine ?? ""}
                    alignWithControl
                  />
                </>
              ) : null}
              </>
              ) : null}
            </div>
            {!formHydrating && contactsSourceCode && contactsStatus === "loading" ? (
              <p role="status" className="mt-3 text-sm text-[var(--color-text-muted)]">
                Đang tải người liên hệ…
              </p>
            ) : null}
            {!formHydrating && contactsSourceCode && contactsStatus === "error" ? (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <p role="alert" className="text-sm text-[var(--color-semantic-error)]">
                  Không tải được danh sách người liên hệ.
                </p>
                <Button variant="secondary" testId="quote-contacts-retry" onClick={retryLoadContacts}>
                  Thử lại
                </Button>
              </div>
            ) : null}
            {mode === "create" && !showSalesSections ? (
              <p className="mt-3 text-sm text-[var(--color-text-muted)]">Chọn khách hàng để nhập yêu cầu báo giá.</p>
            ) : null}
          </CollapsibleSection>
        </Card>
        {showSalesSections ? (
          <>
            <Card className="min-w-0 max-w-full">
              <CollapsibleSection
                title="Yêu cầu báo giá"
                open={bm02SectionOpen}
                onToggle={() => setBm02SectionOpen((v) => !v)}
              >
                <div className="min-w-0 max-w-full">
                  {formHydrating ? (
                    <Bm02LineItemsSkeleton />
                  ) : (
                    <LineItemsEditor
                      rows={form.lineItems}
                      maxSavedLineNumber={maxSavedLineNumber}
                      disabled={!canMutate}
                      onChange={changeLineItems}
                      quotationCode={mode === "edit" ? editCode : null}
                      canUploadImages={Boolean(canMutate)}
                    />
                  )}
                </div>
              </CollapsibleSection>
            </Card>
            <div className="relative z-10 mt-4 flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] pt-4">
              {pending || formHydrating ? (
                <Button type="button" variant="text" disabled>
                  Hủy
                </Button>
              ) : (
                <Button variant="text" to={quoteFormCancelTo}>
                  Hủy
                </Button>
              )}
              {canMutate ? (
                <>
                  <Button
                    variant="secondary"
                    disabled={formHydrating || pending || !canSaveDraft}
                    testId="quote-save-draft"
                    onClick={saveDraft}
                  >
                    Lưu nháp
                  </Button>
                  {!canSubmitSales ? (
                    <HoverTooltip title={salesSubmitBlockedTooltip} placement="above">
                      <span className="inline-flex">
                        <Button testId="quote-submit" disabled={formHydrating || pending || !canSubmitSales} onClick={() => void sendSubmit()}>
                          Lưu & xử lý
                        </Button>
                      </span>
                    </HoverTooltip>
                  ) : (
                    <Button testId="quote-submit" disabled={formHydrating || pending} onClick={() => void sendSubmit()}>
                      Lưu & xử lý
                    </Button>
                  )}
                </>
              ) : null}
            </div>
          </>
        ) : (
          <div className="relative z-10 mt-4 flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] pt-4">
            {pending || formHydrating ? (
              <Button type="button" variant="text" disabled>
                Hủy
              </Button>
            ) : (
              <Button variant="text" to={quoteFormCancelTo}>
                Hủy
              </Button>
            )}
          </div>
        )}
      </div>
      <QuoteInlineCustomerDrawer
        open={customerDrawerOpen}
        formKey={customerDrawerFormKey}
        onClose={() => setCustomerDrawerOpen(false)}
        onCreated={(customer, primaryContactId) => {
          setCustomers((prev) => (prev.some((c) => c.id === customer.id) ? prev : [customer, ...prev]));
          pickCustomer(customer);
          if (primaryContactId) setForm((f) => ({ ...f, contactId: primaryContactId }));
        }}
      />
      {selectedCustomer?.code ? (
        <QuoteInlineContactDrawer
          open={contactDrawerOpen}
          formKey={contactDrawerFormKey}
          customerCode={selectedCustomer.code}
          customerName={selectedCustomer.name}
          existingContacts={contacts}
          existingContactCount={contacts.length}
          onClose={() => setContactDrawerOpen(false)}
          onCreated={(contact) => {
            const code = selectedCustomer.code;
            const customerId = selectedCustomer.id;
            listContacts(code)
              .then((result) => {
                const activeContacts = result.contacts.filter((c) => c.status === 1);
                setContacts(activeContacts);
                setForm((f) => ({ ...f, contactId: contact.id }));
              })
              .catch(() => {
                if (customerIdRef.current !== customerId) return;
                // Tự thêm người vừa tạo để ô hiển thị khớp `contactId` sẽ lưu/gửi.
                setContacts((prev) => [
                  ...prev
                    .filter((c) => c.id !== contact.id)
                    .map((c) => (contact.isPrimary ? { ...c, isPrimary: false } : c)),
                  contact,
                ]);
                // Danh sách có thể vẫn thiếu/cũ: khóa drawer đến khi tải lại được.
                setContactsLoad({ code, status: "error" });
                setForm((f) => ({ ...f, contactId: contact.id }));
              });
          }}
        />
      ) : null}
    </>
  );
}