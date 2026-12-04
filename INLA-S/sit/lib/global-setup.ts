import { chromium, expect, type FullConfig } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { loadAccounts, ROLES, storageStatePath } from "./accounts.ts";

/** Đăng nhập một lần cho mỗi role, lưu phiên (Amplify giữ token trong localStorage) để các test dùng lại. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const accounts = loadAccounts();
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("Thiếu baseURL.");
  mkdirSync(".auth", { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const role of ROLES) {
      const page = await browser.newPage({ baseURL });
      await page.goto("/");
      await page.getByPlaceholder("nhapemail@inla.vn").fill(accounts[role].email);
      await page.getByPlaceholder("Nhập mật khẩu").fill(accounts[role].password);
      await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
      await expect(page, `Đăng nhập role ${role} không thành công`).toHaveURL(/\/dashboard/, { timeout: 30_000 });
      await page.context().storageState({ path: storageStatePath(role) });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
