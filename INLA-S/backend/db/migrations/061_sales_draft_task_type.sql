-- Up Migration
-- Task «Soạn nháp» của Sales (user decision 2026-12-08): mỗi báo giá nháp có một task `sales_draft` để `GET /tasks`
-- trả được nháp như mọi việc khác. Task không có SLA (hạn, số giờ, cấu hình đều NULL; luôn `normal`).
-- App mở task `in_progress` khi tạo nháp, clone, hoặc mở vòng gửi lại; đóng `completed` khi Sales submit.
-- Chỉ thêm giá trị enum, KHÔNG backfill: nháp có từ trước migration này không có task (user decision).
-- `ALTER TYPE … ADD VALUE` không đổi OID; giá trị chỉ dùng được sau khi transaction này commit (`--no-single-transaction`).
--   task_type_enum + `sales_draft`

ALTER TYPE public.task_type_enum ADD VALUE IF NOT EXISTS 'sales_draft';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '061_sales_draft_task_type is forward-only';
END
$$;
