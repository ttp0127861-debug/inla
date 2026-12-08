-- Up Migration
-- Sales chốt kết quả báo giá (QUO-13, user decision 2026-12-08): thêm giá trị enum cho bước mới.
-- `ALTER TYPE … ADD VALUE` không đổi OID của kiểu (không cần tạo lại enum, không cần biên dịch lại hàm như `056`),
-- nhưng giá trị mới chỉ dùng được sau khi transaction thêm nó đã commit. Vì vậy `npm run migrate` chạy mỗi migration
-- một transaction (`--no-single-transaction`) và `058` (dùng các giá trị này) nằm ở file riêng.
--   workflow_status_enum      + `closed`         báo giá đã kết thúc vòng đời (Sales chốt kết quả)
--   task_type_enum            + `sales_closing`  task của Sales chủ sau khi EXECUTOR Hoàn thành
--   workflow_action_type_enum + `close`          sự kiện Sales kết thúc báo giá

ALTER TYPE public.workflow_status_enum ADD VALUE IF NOT EXISTS 'closed';
ALTER TYPE public.task_type_enum ADD VALUE IF NOT EXISTS 'sales_closing';
ALTER TYPE public.workflow_action_type_enum ADD VALUE IF NOT EXISTS 'close';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '057_sales_closing_enums is forward-only';
END
$$;
