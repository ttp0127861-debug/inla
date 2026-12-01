-- Up Migration
-- Remove `executor_intake` from `workflow_status_enum` and `task_type_enum`.
-- `attachment_section_enum` keeps `executor_intake` for legacy attachments.
-- Table `quotation_executor_intake` is unchanged.

-- ---------------------------------------------------------------------------
-- Capture cycles for quotations currently at executor_intake (before remap)
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _031_executor_intake_cycles ON COMMIT DROP AS
SELECT DISTINCT
  q.id AS quotation_id,
  q.current_cycle_id AS cycle_id
FROM public.quotations q
WHERE q.workflow_status = 'executor_intake'
  AND q.current_cycle_id IS NOT NULL;

-- ---------------------------------------------------------------------------
-- Living header + history columns using workflow_status_enum
-- ---------------------------------------------------------------------------
UPDATE public.quotations
SET workflow_status = 'qa_rnd_review'
WHERE workflow_status = 'executor_intake';

UPDATE public.quotations_snapshot
SET workflow_status = 'qa_rnd_review'
WHERE workflow_status = 'executor_intake';

UPDATE public.quotation_source_images
SET workflow_status = 'qa_rnd_review'
WHERE workflow_status = 'executor_intake';

ALTER TABLE public.quotation_workflow_events
  DISABLE TRIGGER quotation_workflow_events_reject_mutation;

UPDATE public.quotation_workflow_events
SET from_status = 'qa_rnd_review'
WHERE from_status = 'executor_intake';

UPDATE public.quotation_workflow_events
SET to_status = 'qa_rnd_review'
WHERE to_status = 'executor_intake';

ALTER TABLE public.quotation_workflow_events
  ENABLE TRIGGER quotation_workflow_events_reject_mutation;

-- ---------------------------------------------------------------------------
-- Parallel QA / R&D tasks for bumped quotations (SLA starts at migration time)
-- ---------------------------------------------------------------------------
INSERT INTO public.quotation_tasks (
  quotation_id,
  cycle_id,
  task_type,
  task_status,
  sla_started_at,
  sla_duration_hours,
  sla_deadline_at,
  sla_alert_state
)
SELECT
  c.quotation_id,
  c.cycle_id,
  specs.task_type::public.task_type_enum,
  'pending'::public.task_status_enum,
  now(),
  specs.sla_hours,
  now() + (specs.sla_hours * interval '1 hour'),
  'normal'::public.sla_alert_state_enum
FROM _031_executor_intake_cycles c
CROSS JOIN (
  VALUES
    ('qa_review'::text, 4::numeric(10, 2)),
    ('rnd_review'::text, 5::numeric(10, 2))
) AS specs(task_type, sla_hours)
ON CONFLICT (cycle_id, task_type) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Remove executor_intake SLA tasks (row is the SLA store)
-- ---------------------------------------------------------------------------
DELETE FROM public.quotation_tasks
WHERE task_type = 'executor_intake';

-- ---------------------------------------------------------------------------
-- Replace workflow_status_enum (no in-place enum label drop)
-- ---------------------------------------------------------------------------
CREATE TYPE public.workflow_status_enum_new AS ENUM (
  'draft',
  'cancelled',
  'qa_rnd_review',
  'executor_consolidation',
  'accounting_review',
  'director_review',
  'approved',
  'rejected'
);

ALTER TABLE public.quotations
  ALTER COLUMN workflow_status DROP DEFAULT;

ALTER TABLE public.quotations
  DROP CONSTRAINT quotations_draft_live_pair_chk,
  DROP CONSTRAINT quotations_cancelled_audit_chk;

ALTER TABLE public.quotations
  ALTER COLUMN workflow_status TYPE public.workflow_status_enum_new
  USING workflow_status::text::public.workflow_status_enum_new;

ALTER TABLE public.quotation_workflow_events
  ALTER COLUMN from_status TYPE public.workflow_status_enum_new
  USING from_status::text::public.workflow_status_enum_new;

ALTER TABLE public.quotation_workflow_events
  ALTER COLUMN to_status TYPE public.workflow_status_enum_new
  USING to_status::text::public.workflow_status_enum_new;

ALTER TABLE public.quotations_snapshot
  ALTER COLUMN workflow_status TYPE public.workflow_status_enum_new
  USING workflow_status::text::public.workflow_status_enum_new;

ALTER TABLE public.quotation_source_images
  ALTER COLUMN workflow_status TYPE public.workflow_status_enum_new
  USING workflow_status::text::public.workflow_status_enum_new;

ALTER TABLE public.quotations
  ALTER COLUMN workflow_status SET DEFAULT 'draft'::public.workflow_status_enum_new;

DROP TYPE public.workflow_status_enum;

ALTER TYPE public.workflow_status_enum_new RENAME TO workflow_status_enum;

ALTER TABLE public.quotations
  ADD CONSTRAINT quotations_draft_live_pair_chk
    CHECK (
      (
        workflow_status = 'draft'
        AND customer_id IS NOT NULL
        AND contact_id IS NOT NULL
        AND customer_snapshot_id IS NULL
        AND contact_snapshot_id IS NULL
      )
      OR (
        workflow_status <> 'draft'
        AND customer_id IS NULL
        AND contact_id IS NULL
        AND customer_snapshot_id IS NOT NULL
        AND contact_snapshot_id IS NOT NULL
      )
    ),
  ADD CONSTRAINT quotations_cancelled_audit_chk
    CHECK (
      (
        workflow_status = 'cancelled'
        AND cancelled_at IS NOT NULL
        AND cancelled_by IS NOT NULL
        AND char_length(trim(cancelled_by)) > 0
      )
      OR (
        workflow_status <> 'cancelled'
        AND cancelled_at IS NULL
        AND cancelled_by IS NULL
      )
    );

-- ---------------------------------------------------------------------------
-- Replace task_type_enum
-- ---------------------------------------------------------------------------
CREATE TYPE public.task_type_enum_new AS ENUM (
  'qa_review',
  'rnd_review',
  'executor_consolidation',
  'accounting_review',
  'director_review'
);

ALTER TABLE public.quotation_tasks
  ALTER COLUMN task_type TYPE public.task_type_enum_new
  USING task_type::text::public.task_type_enum_new;

DROP TYPE public.task_type_enum;

ALTER TYPE public.task_type_enum_new RENAME TO task_type_enum;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '031_drop_executor_intake_enums is forward-only';
END
$$;