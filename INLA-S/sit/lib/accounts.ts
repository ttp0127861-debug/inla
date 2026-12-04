import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Một tài khoản test cho mỗi nhóm Cognito (`test.*@inla.vn`). */
export type Role = "sales" | "admin" | "director" | "executor" | "qa" | "rnd" | "accounting";
export type NonSalesRole = Exclude<Role, "sales">;
export const ROLES: Role[] = ["sales", "admin", "director", "executor", "qa", "rnd", "accounting"];
/** Các role không phải SALES: không được tạo, sửa, xóa, xem nháp. */
export const NON_SALES_ROLES: NonSalesRole[] = ["admin", "director", "executor", "qa", "rnd", "accounting"];
export type Account = { email: string; password: string };

/** Đường dẫn file tài khoản: `SIT_ACCOUNTS_FILE` hoặc `env/dev/.accounts`. */
export function accountsFile(): string {
  return resolve(process.env.SIT_ACCOUNTS_FILE || "env/dev/.accounts");
}

/**
 * File chỉ chứa `role=email` và được commit. Mật khẩu dùng chung lấy từ biến `SIT_USER_PWD`
 * (GitHub Actions: secret cùng tên). Dòng có mật khẩu (`role=email:password`) bị từ chối
 * để mật khẩu không lọt vào git.
 */
export function loadAccounts(file = accountsFile()): Record<Role, Account> {
  const password = process.env.SIT_USER_PWD;
  if (!password) throw new Error("Thiếu biến SIT_USER_PWD (mật khẩu dùng chung của các tài khoản test.*).");
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new Error(`Không đọc được ${file}.`);
  }
  const out: Partial<Record<Role, Account>> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) throw new Error(`Dòng sai định dạng trong ${file} (cần role=email).`);
    const role = line.slice(0, eq).trim() as Role;
    const email = line.slice(eq + 1).trim();
    if (email.includes(":")) throw new Error(`${file}: không ghi mật khẩu trong file, dùng biến SIT_USER_PWD.`);
    if (!ROLES.includes(role)) continue;
    out[role] = { email, password };
  }
  const missing = ROLES.filter((r) => !out[r]?.email);
  if (missing.length) throw new Error(`Thiếu tài khoản trong ${file}: ${missing.join(", ")}.`);
  return out as Record<Role, Account>;
}

export function storageStatePath(role: Role): string {
  return resolve(".auth", `${role}.json`);
}
