-- Up Migration
-- Accounting leaves the quotation workflow: executor_consolidation -> director_review.
-- EXECUTOR enters the final value, VAT, and payment terms on the consolidation form.
-- `accounting_review` stays in both enums and `quotation_accounting_data` stays in place:
-- history rows still refer to them. Application code no longer writes either.

-- ---------------------------------------------------------------------------
-- Consolidation owns the commercial header
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_executor_consolidation
  ADD COLUMN payment_terms text,
  ADD COLUMN vat_rate numeric(18, 2) NOT NULL DEFAULT 10,
  ADD COLUMN final_quotation_value numeric(18, 2);

COMMENT ON COLUMN public.quotation_executor_consolidation.final_quotation_value IS
  'Entered by EXECUTOR. Never computed from unit price and quantity.';

UPDATE public.quotation_executor_consolidation ec
SET payment_terms = ad.payment_terms,
    vat_rate = ad.vat_rate,
    final_quotation_value = ad.final_quotation_value
FROM public.quotation_accounting_data ad
WHERE ad.workflow_cycle_id = ec.workflow_cycle_id;

-- ---------------------------------------------------------------------------
-- Quotations waiting on accounting go to the director
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _046_moved ON COMMIT DROP AS
SELECT q.quotation_code, q.current_cycle_id AS cycle_id
FROM public.quotations q
WHERE q.workflow_status = 'accounting_review';

UPDATE public.quotations q
SET workflow_status = 'director_review'
FROM _046_moved m
WHERE m.quotation_code = q.quotation_code;

INSERT INTO public.quotation_workflow_events (
  quotation_code, cycle_id, from_status, to_status, action_type,
  actor_username, actor_role, action_note
)
SELECT m.quotation_code, m.cycle_id, 'accounting_review', 'director_review', 'task_complete',
  'migration:046', 'SYSTEM', 'Accounting step removed from the workflow.'
FROM _046_moved m
WHERE m.cycle_id IS NOT NULL;

-- Open accounting tasks have no owner any more. Completed ones stay as history.
DELETE FROM public.quotation_tasks
WHERE task_type = 'accounting_review'
  AND task_status <> 'completed';

-- ---------------------------------------------------------------------------
-- Task row for the current stage. Until now the application created only the
-- QA and R&D tasks, so later stages may have none. SLA starts at migration time.
-- ---------------------------------------------------------------------------
INSERT INTO public.quotation_tasks (
  quotation_code, cycle_id, task_type, task_status,
  sla_duration_hours, sla_started_at, sla_deadline_at
)
SELECT q.quotation_code, q.current_cycle_id, s.task_type, 'pending'::public.task_status_enum,
  2, now(), now() + interval '2 hours'
FROM public.quotations q
JOIN (
  VALUES
    ('executor_consolidation'::public.workflow_status_enum, 'executor_consolidation'::public.task_type_enum),
    ('director_review'::public.workflow_status_enum, 'director_review'::public.task_type_enum)
) AS s(workflow_status, task_type) ON s.workflow_status = q.workflow_status
WHERE q.current_cycle_id IS NOT NULL
ON CONFLICT (cycle_id, task_type) DO NOTHING;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '046_remove_accounting_step is forward-only';
END
$$;
