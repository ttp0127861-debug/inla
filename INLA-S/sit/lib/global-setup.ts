import { chromium, type FullConfig } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { loadAccounts, OPTIONAL_ROLES, ROLES, storageStatePath } from "./accounts.ts";
import { loginViaUi } from "./login.ts";

/** Đăng nhập một lần cho mỗi role, lưu phiên (Amplify giữ token trong localStorage) để các test dùng lại. */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const accounts = loadAccounts();
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("Thiếu baseURL.");
  mkdirSync(".auth", { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const role of [...ROLES, ...OPTIONAL_ROLES]) {
      if (!accounts[role]) continue;
      const page = await browser.newPage({ baseURL });
      await loginViaUi(page, accounts[role]);
      await page.context().storageState({ path: storageStatePath(role) });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
