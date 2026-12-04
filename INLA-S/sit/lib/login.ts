import { expect, type Page } from "@playwright/test";
import type { Account } from "./accounts.ts";

/** Đăng nhập qua màn login của app; chờ về dashboard của role. */
export async function loginViaUi(page: Page, account: Account): Promise<void> {
  await page.goto("/");
  await page.getByPlaceholder("nhapemail@inla.vn").fill(account.email);
  await page.getByPlaceholder("Nhập mật khẩu").fill(account.password);
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page, `Đăng nhập ${account.email} không thành công`).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}
