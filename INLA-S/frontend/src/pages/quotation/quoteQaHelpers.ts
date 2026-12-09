import type { QaLinePayload, RndLinePayload } from "../../lib/qaRndLineData";

export function patchQaLine(rows: QaLinePayload[], lineNumber: number, patch: Partial<QaLinePayload>): QaLinePayload[] {
  return rows.map((row) => (row.lineNumber === lineNumber ? { ...row, ...patch, lineNumber } : row));
}

export function patchRndLine(rows: RndLinePayload[], lineNumber: number, patch: Partial<RndLinePayload>): RndLinePayload[] {
  return rows.map((row) => (row.lineNumber === lineNumber ? { ...row, ...patch, lineNumber } : row));
}

export function truncateSummary(text: string, max = 28): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}
