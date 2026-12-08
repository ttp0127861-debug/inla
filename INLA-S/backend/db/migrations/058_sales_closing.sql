-- Up Migration
-- Sales chốt kết quả báo giá (QUO-13, user decision 2026-12-08). Cần `057` đã commit.
-- 1. Kết quả theo SKU trên `quotation_line_execution` (một dòng mỗi SKU, đã có audit trigger):
--    `sales_won` NULL = chưa chốt; true = won kèm giá bán thực tế > 0; false = lost kèm lý do (≤ 4000 ký tự, app kiểm).
--    SKU bị EXECUTOR từ chối không có kết quả (để NULL).
-- 2. Bỏ `business_outcome = sent_to_customer`: dòng cũ về `not_updated`; CHECK cấm dùng lại
--    (giữ nhãn trong enum để không phải tạo lại kiểu như `055`).
-- 3. Dữ liệu cũ (user đồng ý): báo giá `approved` đã có won/lost → `closed` (không có kết quả theo SKU);
--    báo giá `approved` chưa có kết quả và `rejected` → mở task `sales_closing` `in_progress`,
--    SLA tính từ lúc migrate (approved 24 giờ, rejected 2 giờ).

ALTER TABLE public.quotation_line_execution
  ADD COLUMN sales_won boolean,
  ADD COLUMN sales_actual_unit_price numeric(18, 2),
  ADD COLUMN sales_lost_reason text;

ALTER TABLE public.quotation_line_execution
  ADD CONSTRAINT quotation_line_execution_sales_result_chk
    CHECK (
      (sales_won IS NULL AND sales_actual_unit_price IS NULL AND sales_lost_reason IS NULL)
      OR (sales_won AND sales_actual_unit_price > 0 AND sales_lost_reason IS NULL)
      OR (
        NOT sales_won
        AND sales_actual_unit_price IS NULL
        AND sales_lost_reason IS NOT NULL
        AND char_length(btrim(sales_lost_reason)) > 0
      )
    );

COMMENT ON COLUMN public.quotation_line_execution.sales_won IS
  'Sales chốt kết quả SKU (QUO-13): NULL chưa chốt, true won, false lost. SKU bị EXECUTOR từ chối để NULL.';
COMMENT ON COLUMN public.quotation_line_execution.sales_actual_unit_price IS
  'Giá bán thực tế (VNĐ / thùng) khi won, > 0.';
COMMENT ON COLUMN public.quotation_line_execution.sales_lost_reason IS
  'Lý do lost, tối đa 4000 ký tự (app kiểm).';

UPDATE public.quotations
SET business_outcome = 'not_updated'::public.business_outcome_enum
WHERE business_outcome = 'sent_to_customer'::public.business_outcome_enum;

ALTER TABLE public.quotations
  ADD CONSTRAINT quotations_business_outcome_no_sent_chk
    CHECK (business_outcome <> 'sent_to_customer'::public.business_outcome_enum);

-- Báo giá approved đã có kết quả cũ → closed (một sự kiện `close`, không có người thao tác).
WITH moved AS (
  UPDATE public.quotations q
  SET workflow_status = 'closed'::public.workflow_status_enum
  WHERE q.workflow_status = 'approved'::public.workflow_status_enum
    AND q.business_outcome IN ('won'::public.business_outcome_enum, 'lost'::public.business_outcome_enum)
  RETURNING q.quotation_code, q.current_cycle_id
)
INSERT INTO public.quotation_workflow_events (
  quotation_code, cycle_id, from_status, to_status, action_type, action_note
)
SELECT quotation_code, current_cycle_id, 'approved'::public.workflow_status_enum,
  'closed'::public.workflow_status_enum, 'close'::public.workflow_action_type_enum,
  'Migration 058: kết quả đã có trước bước Sales chốt kết quả'
FROM moved;

-- Báo giá approved chưa có kết quả và rejected → task Sales chốt kết quả.
INSERT INTO public.quotation_tasks (
  quotation_code, cycle_id, task_type, task_status, started_at, sla_duration_hours,
  sla_started_at, sla_deadline_at
)
SELECT q.quotation_code, q.current_cycle_id, 'sales_closing'::public.task_type_enum,
  'in_progress'::public.task_status_enum, now(), h.hours, now(), now() + (h.hours * interval '1 hour')
FROM public.quotations q
CROSS JOIN LATERAL (
  SELECT CASE WHEN q.workflow_status = 'approved'::public.workflow_status_enum THEN 24 ELSE 2 END::numeric AS hours
) h
WHERE q.workflow_status IN ('approved'::public.workflow_status_enum, 'rejected'::public.workflow_status_enum)
  AND q.current_cycle_id IS NOT NULL
ON CONFLICT (cycle_id, task_type) DO NOTHING;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '058_sales_closing is forward-only';
END
$$;
