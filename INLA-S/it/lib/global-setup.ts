import { loadAccounts, OPTIONAL_ROLES, ROLES } from "./accounts.ts";
import { loginToken } from "./client.ts";

/** Đăng nhập thử mọi role một lần: thiếu biến hoặc sai mật khẩu thì dừng ngay, không chạy case nào. */
export default async function globalSetup(): Promise<void> {
  const accounts = loadAccounts();
  await Promise.all([...ROLES, ...OPTIONAL_ROLES].filter((role) => accounts[role]).map((role) => loginToken(role)));
}
