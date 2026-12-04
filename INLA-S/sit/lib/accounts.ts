import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export type Role = "sales" | "sales2" | "admin";
export const ROLES: Role[] = ["sales", "sales2", "admin"];
export type Account = { email: string; password: string };

/** Đường dẫn file tài khoản: `SIT_ACCOUNTS_FILE` hoặc `env/dev/.accounts`. */
export function accountsFile(): string {
  return resolve(process.env.SIT_ACCOUNTS_FILE || "env/dev/.accounts");
}

/** Đọc `role=email:password` từng dòng. Thiếu role nào thì báo lỗi ngay, không in mật khẩu. */
export function loadAccounts(file = accountsFile()): Record<Role, Account> {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error(`Không đọc được ${file}. Chép env/.accounts.example thành env/dev/.accounts và điền tài khoản.`);
  }
  const out: Partial<Record<Role, Account>> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    const colon = line.indexOf(":", eq + 1);
    if (eq < 1 || colon < 0) throw new Error(`Dòng sai định dạng trong ${file} (cần role=email:password).`);
    const role = line.slice(0, eq).trim() as Role;
    if (!ROLES.includes(role)) continue;
    out[role] = { email: line.slice(eq + 1, colon).trim(), password: line.slice(colon + 1) };
  }
  const missing = ROLES.filter((r) => !out[r]?.email || !out[r]?.password);
  if (missing.length) throw new Error(`Thiếu tài khoản trong ${file}: ${missing.join(", ")}.`);
  return out as Record<Role, Account>;
}

export function storageStatePath(role: Role): string {
  return resolve(".auth", `${role}.json`);
}
