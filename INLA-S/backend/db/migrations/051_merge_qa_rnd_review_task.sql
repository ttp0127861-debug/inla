-- Up Migration
-- QA và R&D dùng chung một task cho trạng thái `qa_rnd_review` (task type `qa_rnd_review`), thay cho
-- hai task `qa_review` + `rnd_review`. Task chung bắt đầu ngay khi Sales submit (`in_progress`),
-- R&D complete để báo giá sang `executor_consolidation`. QA chỉ lưu dữ liệu QA, không có task riêng.
--
-- Dữ liệu:
--   1. Chu kỳ chỉ có `qa_review` (không có `rnd_review`): row QA thành row task chung.
--   2. Báo giá đang `qa_rnd_review` mà task R&D đã completed (đang chờ QA): mở lại task chung
--      (`in_progress`) để R&D hoàn thành lại. Không tự chuyển bước, không tạo event giả.
--   3. Báo giá đang `qa_rnd_review` có task chung `pending`: chuyển `in_progress`, mốc bắt đầu = mốc SLA.
--   4. Xóa mọi row `qa_review`. Lịch sử còn ở `quotation_workflow_events` (actor_role QA) và
--      `audit_events` (trigger `quotation_tasks_audit_row_change` ghi DELETE).
--   5. Đổi tên giá trị enum `rnd_review` → `qa_rnd_review`. `qa_review` ở lại trong enum làm giá trị
--      chết (Postgres không xóa được giá trị enum tại chỗ): không còn row nào, ứng dụng không ghi.

-- 1. Chu kỳ chỉ có task QA
UPDATE public.quotation_tasks t
SET task_type = 'rnd_review'::public.task_type_enum
WHERE t.task_type = 'qa_review'::public.task_type_enum
  AND NOT EXISTS (
    SELECT 1 FROM public.quotation_tasks r
    WHERE r.cycle_id = t.cycle_id
      AND r.task_type = 'rnd_review'::public.task_type_enum
  );

-- 2 + 3. Task chung của báo giá đang ở qa_rnd_review luôn đang mở
UPDATE public.quotation_tasks t
SET task_status = 'in_progress'::public.task_status_enum,
    started_at = COALESCE(t.started_at, t.sla_started_at, now()),
    completed_at = NULL,
    sla_completed_at = NULL,
    sla_alert_state = 'normal'::public.sla_alert_state_enum
FROM public.quotations q
WHERE q.quotation_code = t.quotation_code
  AND q.current_cycle_id = t.cycle_id
  AND q.workflow_status = 'qa_rnd_review'::public.workflow_status_enum
  AND t.task_type = 'rnd_review'::public.task_type_enum
  AND t.task_status <> 'in_progress'::public.task_status_enum;

-- 4. Bỏ task QA
DELETE FROM public.quotation_tasks
WHERE task_type = 'qa_review'::public.task_type_enum;

-- 5. Tên task chung
ALTER TYPE public.task_type_enum RENAME VALUE 'rnd_review' TO 'qa_rnd_review';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '051_merge_qa_rnd_review_task is forward-only';
END
$$;
