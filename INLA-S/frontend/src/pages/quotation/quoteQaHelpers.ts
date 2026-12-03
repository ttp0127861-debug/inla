import type { QaLinePayload, RndLinePayload } from "../../lib/qaRndLineData";

export function patchQaLine(rows: QaLinePayload[], lineNumber: number, patch: Partial<QaLinePayload>): QaLinePayload[] {
  return rows.map((row) => (row.lineNumber === lineNumber ? { ...row, ...patch, lineNumber } : row));
}

export function patchRndLine(rows: RndLinePayload[], lineNumber: number, patch: Partial<RndLinePayload>): RndLinePayload[] {
  return rows.map((row) => (row.lineNumber === lineNumber ? { ...row, ...patch, lineNumber } : row));
}

export const PRINT_TITLES = {
  qa: "Tiêu chuẩn kiểm soát chất lượng",
  rnd: "Phương án sản xuất tiêu chuẩn",
} as const;

export function truncateSummary(text: string, max = 28): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}
