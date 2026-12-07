import { defineConfig, devices } from "@playwright/test";
import { storageStatePath } from "./lib/accounts.ts";

/**
 * SIT chạy trên môi trường dev đã deploy (CloudFront + API Gateway + Neon + S3 thật).
 * Một worker: các test dùng chung tài khoản và quota 999 mã nháp/Sales/ngày.
 */
const browser = { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 1000 } };

export default defineConfig({
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Mỗi case tối đa 1 phút (gồm cả dọn nháp). Thao tác và điều hướng có timeout riêng để không treo hết thời gian của case.
  timeout: 60_000,
  expect: { timeout: 15_000 },
  globalSetup: "./lib/global-setup.ts",
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.SIT_BASE_URL || "https://d2i3ye055vm13o.cloudfront.net",
    storageState: storageStatePath("sales"),
    actionTimeout: 10_000,
    navigationTimeout: 20_000,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "retain-on-failure",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Mỗi bộ SIT là một project: chạy riêng bằng `--project draft` hoặc `--project sale-submit`, hoặc cả hai.
  // `ux` không phải SIT: chụp màn hình cho Claude UX Scan (`npm run ux`), chỉ chạy khi gọi `--project ux`.
  projects: [
    { name: "draft", testDir: "tests", testIgnore: ["**/sale-submit/**", "**/qa/**", "**/rnd/**", "**/ux/**"], use: browser },
    // Điền đủ form BM02 qua UI và dọn (ADMIN cancel) nên cho mỗi case 2 phút.
    { name: "sale-submit", testDir: "tests/sale-submit", timeout: 120_000, use: browser },
    // QA lưu tiêu chuẩn kỹ thuật (QUO-06): mỗi case dựng báo giá đã gửi (qa_rnd_review) qua API và ADMIN cancel khi dọn.
    { name: "qa", testDir: "tests/qa", timeout: 120_000, use: browser },
    // R&D (QUO-07): mỗi case dựng báo giá qa_rnd_review (QA hợp lệ sẵn) qua API; case cần trạng thái sau đó đi tiếp luồng
    // thật (R&D, EXECUTOR, DIRECTOR) nên cho 3 phút. ADMIN cancel khi dọn.
    { name: "rnd", testDir: "tests/rnd", timeout: 180_000, use: browser },
    // Mỗi test chụp mọi màn của một role ở một cỡ màn hình nên cho 5 phút.
    { name: "ux", testDir: "tests/ux", timeout: 300_000, use: browser },
  ],
});
