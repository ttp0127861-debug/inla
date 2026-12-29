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
    // Case `@slow` (H3c, nháp 200 dòng) chỉ chạy khi đặt SIT_SLOW=1.
    {
      name: "draft",
      testDir: "tests",
      testIgnore: ["**/sale-submit/**", "**/qa/**", "**/rnd/**", "**/executor/**", "**/sla/**", "**/ux/**", "**/slides/**"],
      grepInvert: process.env.SIT_SLOW ? undefined : /@slow/,
      use: browser,
    },
    // Gửi xử lý của Sales (QUO-02): nháp và báo giá dùng chung dựng song song một lần mỗi file trong beforeAll, gọi API qua
    // phiên dùng lại theo role, dọn (ADMIN cancel / xóa nháp) trong afterAll. Case API tối đa 20 giây; case điền form BM02
    // qua UI đặt 45 giây ngay trong file (describe.configure hoặc test.setTimeout).
    { name: "sale-submit", testDir: "tests/sale-submit", timeout: 20_000, use: browser },
    // QA lưu tiêu chuẩn kỹ thuật (QUO-06): báo giá đã gửi (qa_rnd_review) của mọi case dựng song song một lần mỗi file
    // trong beforeAll; mỗi case chỉ còn phần kiểm nên tối đa 20 giây. ADMIN cancel khi dọn.
    { name: "qa", testDir: "tests/qa", timeout: 20_000, use: browser },
    // R&D (QUO-07): dữ liệu (báo giá qa_rnd_review, trạng thái sau đó qua luồng thật) dựng một lần mỗi file trong beforeAll,
    // song song, timeout riêng; mỗi case chỉ còn phần kiểm nên tối đa 20 giây. ADMIN cancel khi dọn.
    // Case `@slow` (báo giá 200 dòng) chỉ chạy khi đặt SIT_SLOW=1.
    {
      name: "rnd",
      testDir: "tests/rnd",
      timeout: 20_000,
      grepInvert: process.env.SIT_SLOW ? undefined : /@slow/,
      use: browser,
    },
    // EXECUTOR Tổng hợp (QUO-08): báo giá executor_consolidation (đi luồng thật qua R&D Hoàn thành) dựng một lần mỗi file
    // trong beforeAll, song song; case API tối đa 20 giây, case UI đặt 45 giây trong file. ADMIN cancel khi dọn
    // (báo giá đã approved / rejected không cancel được thì giữ lại).
    { name: "executor", testDir: "tests/executor", timeout: 20_000, use: browser },
    // Cấu hình SLA của Admin (ADM-06..08): đổi cấu hình dùng chung của dev rồi khôi phục giá trị gốc trong cùng case và
    // trong afterAll. An toàn khi chạy chung lần với bộ khác vì SIT chỉ một worker (các case chạy lần lượt).
    { name: "sla", testDir: "tests/sla", timeout: 20_000, use: browser },
    // Mỗi test chụp mọi màn của một role ở một cỡ màn hình nên cho 5 phút.
    { name: "ux", testDir: "tests/ux", timeout: 300_000, use: browser },
    // Không phải SIT: chụp màn hình cho slide trình khách (workflow Slide Capture), chỉ chạy khi gọi `--project slides`.
    { name: "slides", testDir: "tests/slides", timeout: 180_000, use: browser },
  ],
});
