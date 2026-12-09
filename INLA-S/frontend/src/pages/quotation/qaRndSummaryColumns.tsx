import { BM02_FIELD_META } from "../../lib/bm02FieldMeta";
import type { QaRndSummaryColumn } from "./QaRndExpandableTableShell";
import { truncateSummary } from "./quoteQaHelpers";

/** Cột tóm tắt SKU dùng chung cho bảng khối Form QA và khối Form R&D (tab Kỹ thuật). */
export const QA_RND_SUMMARY_COLUMNS: QaRndSummaryColumn[] = [
  {
    key: "name",
    header: "Tên SP",
    cell: (line) => <span className="line-clamp-2">{line.itemName?.trim() || "—"}</span>,
  },
  // Mô tả sản phẩm của form Sales (BM02), ngay sau Tên SP. Bỏ cột Bục / Nén (user 2026-12-08).
  {
    key: "boxCategory",
    header: BM02_FIELD_META.boxCategory?.label ?? "Loại thùng",
    cell: (line) => <span className="line-clamp-2">{truncateSummary(line.boxCategory?.trim() || "—", 40)}</span>,
  },
  {
    key: "boxStyle",
    header: BM02_FIELD_META.boxStyle?.label ?? "Kiểu dáng thùng",
    cell: (line) => <span className="line-clamp-2">{truncateSummary(line.boxStyle?.trim() || "—", 40)}</span>,
  },
  {
    key: "flute",
    header: "Sóng",
    cell: (line) => line.fluteType?.trim() || "—",
  },
];
