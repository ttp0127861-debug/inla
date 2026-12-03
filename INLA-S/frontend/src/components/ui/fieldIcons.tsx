import type { ReactNode } from "react";
import { FieldStrokeIcon } from "./FieldStrokeIcon";

export type FieldIconKind =
  | "text"
  | "number"
  | "date"
  | "phone"
  | "email"
  | "tax"
  | "address"
  | "note"
  | "customer"
  | "contact"
  | "product"
  | "dimension"
  | "quantity"
  | "money"
  | "search"
  | "user"
  | "password"
  | "file"
  | "select"
  | "default"
  | "checkbox";

const I = FieldStrokeIcon;

export const fieldIcons: Record<FieldIconKind, ReactNode> = {
  text: (
    <I>
      <path d="M4 7h16M4 12h10M4 17h14" />
    </I>
  ),
  number: (
    <I>
      <path d="M4 7h4v10H4zM10 7h4v10h-4zM16 7h4v10h-4z" />
    </I>
  ),
  date: (
    <I>
      <rect x="4" y="5" width="16" height="16" rx="2" />
      <path d="M8 3v4M16 3v4M4 11h16" />
    </I>
  ),
  phone: (
    <I>
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </I>
  ),
  email: (
    <I>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </I>
  ),
  tax: (
    <I>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
      <path d="M14 3v4h4M9 13h6M9 17h4" />
    </I>
  ),
  address: (
    <I>
      <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />
    </I>
  ),
  note: (
    <I>
      <path d="M7 3h8l5 5v13H7z" />
      <path d="M15 3v5h5M8 13h8M8 17h5" />
    </I>
  ),
  customer: (
    <I>
      <path d="M3 21h18" />
      <path d="M5 21V7l8-4v18" />
      <path d="M19 21V11l-6-3" />
    </I>
  ),
  contact: (
    <I>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </I>
  ),
  product: (
    <I>
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
      <path d="M3.3 7 12 12l8.7-5M12 22V12" />
    </I>
  ),
  dimension: (
    <I>
      <path d="M4 8h16v12H4z" />
      <path d="M8 8V4h8v4M12 8v12" />
    </I>
  ),
  quantity: (
    <I>
      <path d="M4 7h16v10H4z" />
      <path d="M9 12h6" />
    </I>
  ),
  money: (
    <I>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v10M9 10h4.5a2 2 0 1 1 0 4H9" />
    </I>
  ),
  search: (
    <I>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </I>
  ),
  user: (
    <I>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" />
    </I>
  ),
  password: (
    <I>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </I>
  ),
  file: (
    <I>
      <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z" />
      <path d="M14 3v4h4" />
    </I>
  ),
  select: (
    <I>
      <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
    </I>
  ),
  checkbox: (
    <I size="sm">
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="m8 12 2.5 2.5L16 9" />
    </I>
  ),
  default: (
    <I>
      <circle cx="12" cy="12" r="2" />
      <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
    </I>
  ),
};

export function fieldIconCompact(icon: ReactNode): ReactNode {
  return icon;
}

export function inferFieldIconKind(options: {
  label: string;
  type?: string;
  as?: "input" | "textarea" | "select";
}): FieldIconKind {
  const { label, type, as } = options;
  if (type === "password") return "password";
  if (type === "email") return "email";
  if (type === "tel") return "phone";
  if (type === "number") return "number";
  if (type === "date" || type === "datetime-local") return "date";
  if (as === "select") return "select";
  if (as === "textarea") return "note";
  const l = label.toLowerCase();
  if (/điện thoại|sđt/.test(l)) return "phone";
  if (/email/.test(l)) return "email";
  if (/thuế/.test(l)) return "tax";
  if (/địa chỉ/.test(l)) return "address";
  if (/ghi chú|mô tả|yêu cầu|lý do|ý kiến/.test(l)) return "note";
  if (/khách hàng|tìm khách/.test(l)) return "customer";
  if (/liên hệ/.test(l)) return "contact";
  if (/ycbg|báo giá|sản phẩm|quy cách/.test(l)) return "product";
  if (/thời gian|ngày/.test(l)) return "date";
  if (/số lượng|sl\b|qty/.test(l)) return "quantity";
  if (/giá|tiền|vat|đơn giá/.test(l)) return "money";
  if (/vai trò|cấp độ|trạng thái|chọn/.test(l)) return "select";
  if (/mật khẩu|xác nhận/.test(l)) return "password";
  if (/mã xác nhận/.test(l)) return "text";
  if (/đính kèm|tệp|file/.test(l)) return "file";
  if (/giao hàng|điều kiện/.test(l)) return "note";
  return "text";
}

export function resolveFieldIcon(options: {
  icon?: ReactNode;
  iconKind?: FieldIconKind;
  label: string;
  type?: string;
  as?: "input" | "textarea" | "select";
}): ReactNode {
  if (options.icon) return options.icon;
  if (options.iconKind) return fieldIcons[options.iconKind];
  return fieldIcons[inferFieldIconKind(options)];
}

/** Domain icons for QA/R&D/minutes (stroke); raster assets unchanged. */
export const qaIcons = {
  result: (
    <FieldStrokeIcon size="lg">
      <path d="M8 4h8v2H8z" />
      <path d="M8 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-1" />
      <path d="m9 13 2 2 4-4" />
    </FieldStrokeIcon>
  ),
  note: (
    <FieldStrokeIcon size="lg">
      <path d="M7 3h8l5 5v13H7z" />
      <path d="M15 3v5h5M8 13h8M8 17h5" />
    </FieldStrokeIcon>
  ),
  burst: (
    <FieldStrokeIcon size="lg">
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3z" />
      <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" />
    </FieldStrokeIcon>
  ),
  compression: (
    <FieldStrokeIcon size="lg">
      <path d="M12 3v6M9 6l3 3 3-3" />
      <path d="M12 21v-6M9 18l3-3 3 3" />
    </FieldStrokeIcon>
  ),
  weight: (
    <FieldStrokeIcon size="lg">
      <path d="M12 3v3" />
      <path d="M5 8h14" />
      <path d="M7 8 4 15h6L7 8zM17 8l-3 7h6l-3-7z" />
      <path d="M12 6v15" />
    </FieldStrokeIcon>
  ),
  kcg: (
    <FieldStrokeIcon size="lg">
      <path d="M12 3.5 14.8 9l6 .9-4.4 4.2 1 5.9L12 17.2 6.6 20l1-5.9L3.2 9.9 9.2 9z" />
    </FieldStrokeIcon>
  ),
  proposal: (
    <FieldStrokeIcon size="lg">
      <path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
      <path d="m13.5 6.5 3 3" />
    </FieldStrokeIcon>
  ),
  plate: (
    <FieldStrokeIcon size="lg">
      <rect x="4" y="6" width="16" height="12" rx="2" />
      <path d="M8 10h8M8 14h5" />
    </FieldStrokeIcon>
  ),
  die: (
    <FieldStrokeIcon size="lg">
      <path d="M5 4h14v6H5z" />
      <path d="M8 10v10M16 10v10M8 15h8" />
    </FieldStrokeIcon>
  ),
  plan: (
    <FieldStrokeIcon size="lg">
      <path d="M5 7h6M5 12h14M5 17h10" />
      <path d="m14 5 3 2-3 2M19 15l-3 2 3 2" />
    </FieldStrokeIcon>
  ),
  glue: <img src="/icons/dan.png" alt="" className="h-8 w-8 object-contain" />,
  staple: <img src="/icons/ghim.png" alt="" className="h-8 w-8 object-contain" />,
  box: <img src="/icons/be.png" alt="" className="h-8 w-8 object-contain" />,
  film: <img src="/icons/can-mang.png" alt="" className="h-8 w-8 object-contain" />,
  flute: (
    <FieldStrokeIcon size="lg">
      <path d="M3 15c2-4 4-4 6 0s4 4 6 0 4-4 6 0" />
      <path d="M3 19h18" />
    </FieldStrokeIcon>
  ),
  crease: (
    <FieldStrokeIcon size="lg">
      <path d="M5 6h14M5 12h14M5 18h14" />
    </FieldStrokeIcon>
  ),
  sheet: (
    <FieldStrokeIcon size="lg">
      <rect x="4" y="5" width="16" height="14" rx="1" />
      <path d="M8 9h8M8 13h5" />
    </FieldStrokeIcon>
  ),
  bundle: (
    <FieldStrokeIcon size="lg">
      <path d="M4 8h16v10H4z" />
      <path d="M8 8V6h8v2M12 8v10" />
    </FieldStrokeIcon>
  ),
  pallet: (
    <FieldStrokeIcon size="lg">
      <path d="M4 8h16v6H4z" />
      <path d="M6 14v3M12 14v3M18 14v3M4 17h16" />
    </FieldStrokeIcon>
  ),
  edge: (
    <FieldStrokeIcon size="lg">
      <path d="M8 5v14M16 5v14" />
      <path d="M4 8h4M16 8h4M4 16h4M16 16h4" />
    </FieldStrokeIcon>
  ),
  angle: (
    <FieldStrokeIcon size="lg">
      <path d="M5 19h14" />
      <path d="M5 19 16 7" />
      <path d="M8 19a5 5 0 0 1 4-4" />
    </FieldStrokeIcon>
  ),
  water: (
    <FieldStrokeIcon size="lg">
      <path d="M12 3s5 5.2 5 9a5 5 0 0 1-10 0c0-3.8 5-9 5-9z" />
      <path d="M9 14h6" />
    </FieldStrokeIcon>
  ),
  paper: (
    <FieldStrokeIcon size="lg">
      <path d="M7 3h7l5 5v13H7z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </FieldStrokeIcon>
  ),
};
