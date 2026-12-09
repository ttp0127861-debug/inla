import { defineConfig } from "@playwright/test";

/**
 * IT (integration test) chỉ gọi API, chạy trên môi trường dev đã deploy (API Gateway + Lambda + Neon + S3 thật).
 * Không mở trình duyệt: đăng nhập Cognito bằng API (`lib/client.ts`). Case có thao tác giao diện thuộc bộ SIT (`../sit`).
 * Một worker: các case dùng chung tài khoản và quota 999 mã nháp/Sales/ngày.
 */
export default defineConfig({
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Case API tối đa 20 giây; dữ liệu dùng chung dựng trong beforeAll (timeout riêng của `prepared`).
  timeout: 20_000,
  expect: { timeout: 15_000 },
  globalSetup: "./lib/global-setup.ts",
  reporter: [["list"], ["html", { open: "never" }]],
  // Mỗi bộ là một project, chạy riêng bằng `--project rnd` hoặc nhiều `--project`. Mã case giữ như khi còn ở SIT.
  // Case `@slow` chỉ chạy khi đặt IT_SLOW=1.
  grepInvert: process.env.IT_SLOW ? undefined : /@slow/,
  projects: [
    // Lưu nháp (QUO-01): phần API của bộ draft.
    { name: "draft", testDir: "tests/draft" },
    // Gửi xử lý của Sales (QUO-02).
    { name: "sale-submit", testDir: "tests/sale-submit" },
    // QA lưu tiêu chuẩn kỹ thuật (QUO-06).
    { name: "qa", testDir: "tests/qa" },
    // R&D (QUO-07): dữ liệu theo SKU, tệp R&D, Hoàn thành.
    { name: "rnd", testDir: "tests/rnd" },
    // EXECUTOR Tổng hợp (QUO-08).
    { name: "executor", testDir: "tests/executor" },
    // Cấu hình SLA của Admin (ADM-06..08): đổi cấu hình dùng chung của dev rồi khôi phục trong cùng case và afterAll.
    { name: "sla", testDir: "tests/sla" },
    // Gửi lại báo giá (re-submit, 2026-12-09): prepare, kết quả vòng trước, Hủy nháp gửi lại.
    { name: "resubmit", testDir: "tests/resubmit" },
    // In form Sales / QA / R&D ra PDF (2026-12-09): quyền đọc báo giá × trạng thái × form.
    { name: "print", testDir: "tests/print" },
  ],
});
