/** Anyone who can open the quotation sees every tab; editing is decided by `canEditForm`. */
export function quoteTabs(code: string): { to: string; label: string; end?: boolean }[] {
  const base = `/quotations/${encodeURIComponent(code)}`;
  return [
    { to: base, label: "Yêu cầu Sales", end: true },
    { to: `${base}/qa`, label: "Kỹ thuật (QA - R&D)" },
    { to: `${base}/consolidation`, label: "Tổng hợp" },
    { to: `${base}/files`, label: "File đính kèm" },
    { to: `${base}/closing`, label: "Kết quả" },
    { to: `${base}/history`, label: "Lịch sử" },
  ];
}

export function customerTabs(code: string): { to: string; label: string; end?: boolean }[] {
  const base = `/customers/${encodeURIComponent(code)}`;
  return [
    { to: base, label: "Thông tin", end: true },
    { to: `${base}/contacts`, label: "Người liên hệ" },
    { to: `${base}/sales`, label: "Sales liên quan" },
    { to: `${base}/quotes`, label: "Báo giá" },
    { to: `${base}/history`, label: "Lịch sử thay đổi" },
  ];
}
