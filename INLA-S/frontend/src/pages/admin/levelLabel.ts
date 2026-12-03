export const levels = [
  { value: "staff", label: "Nhân viên" },
  { value: "manager", label: "Quản lý" },
];

export function levelLabel(level: string): string {
  return levels.find((item) => item.value === level)?.label || level || "—";
}
