-- Up Migration
-- QUO-08 chốt form Tổng hợp của EXECUTOR (2026-12-08):
-- 1. Không còn khái niệm «giá trị báo giá cuối»: báo giá chỉ có đơn giá theo từng SKU
--    (`quotation_line_execution.unit_price`). Drop `quotation_executor_consolidation.final_quotation_value`
--    (dữ liệu cũ bỏ cùng cột, user đồng ý). `quotation_accounting_data` không đổi ở bước này.
-- 2. EXECUTOR duyệt giá theo SKU: nhập đơn giá là duyệt, hoặc từ chối SKU kèm lý do.
--    Thêm `executor_rejected` + `executor_rejection_reason` trên `quotation_line_execution`.
--    App kiểm luật khi Hoàn thành (SKU từ chối: có lý do, không đơn giá; SKU không từ chối: đơn giá > 0).
-- 3. Task `executor_consolidation` được tạo `in_progress` khi vào bước (như task chung QA + R&D).
--    Task đang `pending` chuyển sang `in_progress`, giờ bắt đầu = giờ SLA bắt đầu (giờ vào bước).

ALTER TABLE public.quotation_executor_consolidation
  DROP COLUMN final_quotation_value;

ALTER TABLE public.quotation_line_execution
  ADD COLUMN executor_rejected boolean NOT NULL DEFAULT false,
  ADD COLUMN executor_rejection_reason text;

COMMENT ON COLUMN public.quotation_line_execution.executor_rejected IS
  'EXECUTOR từ chối SKU (QUO-08). true thì unit_price để trống và executor_rejection_reason bắt buộc (app kiểm khi Hoàn thành).';
COMMENT ON COLUMN public.quotation_line_execution.executor_rejection_reason IS
  'Lý do EXECUTOR từ chối SKU, tối đa 4000 ký tự (app kiểm).';

UPDATE public.quotation_tasks
SET task_status = 'in_progress'::public.task_status_enum,
    started_at = COALESCE(started_at, sla_started_at, now())
WHERE task_type = 'executor_consolidation'::public.task_type_enum
  AND task_status = 'pending'::public.task_status_enum;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '054_executor_consolidation_logic is forward-only';
END
$$;
