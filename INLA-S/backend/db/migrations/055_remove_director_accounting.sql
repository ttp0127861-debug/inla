-- Up Migration
-- DIRECTOR and ACCOUNTING are read-only on quotations. The workflow ends at Executor consolidation:
--   draft → qa_rnd_review → executor_consolidation → approved | rejected
-- Executor prices each SKU or rejects it with a reason (`quotation_line_execution.executor_rejected`,
-- `executor_rejection_reason`, migration `054`); completing ends at approved / rejected (application, `backend/quotation`).
--
-- Removes every director / accounting trace from the quotation data:
--   * quotations in `director_review` (and any left in `accounting_review`) go back to `executor_consolidation`,
--     with the Executor task reopened `in_progress` (as `054`) and a fresh SLA;
--   * tasks, workflow events and audit rows of the director / accounting steps;
--   * attachments of section `accounting`;
--   * tables `quotation_line_director`, `quotation_accounting_data`;
--   * enum values `director_review`, `accounting_review` (`workflow_status_enum`, `task_type_enum`),
--     `accounting` (`attachment_section_enum`) and enum `director_decision_enum`.
-- Forward-only. Runs after `054`.

-- Deferred constraint triggers fired by the UPDATEs below must run now: ALTER TABLE in steps 5-7 fails while
-- trigger events are pending ("cannot ALTER TABLE ... because it has pending trigger events").
SET CONSTRAINTS ALL IMMEDIATE;

-- ---------------------------------------------------------------------------
-- 1. Quotations waiting on the director (or accounting) go back to the Executor
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _055_moved ON COMMIT DROP AS
SELECT q.quotation_code, q.current_cycle_id AS cycle_id
FROM public.quotations q
WHERE q.workflow_status::text IN ('director_review', 'accounting_review');

UPDATE public.quotations q
SET workflow_status = 'executor_consolidation'
FROM _055_moved m
WHERE m.quotation_code = q.quotation_code;

-- Reopen the Executor task of the current cycle. SLA restarts at migration time.
UPDATE public.quotation_tasks t
SET task_status = 'in_progress'::public.task_status_enum,
    started_at = COALESCE(t.started_at, now()),
    completed_at = NULL,
    sla_completed_at = NULL,
    sla_alert_state = 'normal',
    sla_started_at = now(),
    sla_deadline_at = now() + (COALESCE(t.sla_duration_hours, 2) * interval '1 hour')
FROM _055_moved m
WHERE t.cycle_id = m.cycle_id
  AND t.task_type = 'executor_consolidation';

INSERT INTO public.quotation_tasks (
  quotation_code, cycle_id, task_type, task_status, started_at,
  sla_duration_hours, sla_started_at, sla_deadline_at
)
SELECT m.quotation_code, m.cycle_id, 'executor_consolidation', 'in_progress', now(),
  2, now(), now() + interval '2 hours'
FROM _055_moved m
WHERE m.cycle_id IS NOT NULL
ON CONFLICT (cycle_id, task_type) DO NOTHING;

-- History columns that use workflow_status_enum (no rows expected; keeps the enum swap safe).
UPDATE public.quotations_snapshot
SET workflow_status = 'executor_consolidation'
WHERE workflow_status::text IN ('director_review', 'accounting_review');

UPDATE public.quotation_source_snapshot
SET workflow_status = 'executor_consolidation'
WHERE workflow_status::text IN ('director_review', 'accounting_review');

-- ---------------------------------------------------------------------------
-- 2. Director / accounting history: tasks, workflow events, attachments
-- ---------------------------------------------------------------------------
DELETE FROM public.quotation_tasks
WHERE task_type::text IN ('director_review', 'accounting_review');

ALTER TABLE public.quotation_workflow_events
  DISABLE TRIGGER quotation_workflow_events_reject_mutation;

DELETE FROM public.quotation_workflow_events
WHERE from_status::text IN ('director_review', 'accounting_review')
   OR to_status::text IN ('director_review', 'accounting_review');

ALTER TABLE public.quotation_workflow_events
  ENABLE TRIGGER quotation_workflow_events_reject_mutation;

ALTER TABLE public.quotation_cycle_attachments
  DISABLE TRIGGER quotation_cycle_attachments_reject_mutation;

DELETE FROM public.quotation_cycle_attachments
WHERE section::text = 'accounting';

ALTER TABLE public.quotation_cycle_attachments
  ENABLE TRIGGER quotation_cycle_attachments_reject_mutation;

DELETE FROM public.quotation_attachments_snapshot
WHERE section::text = 'accounting';

DELETE FROM public.quotation_attachments
WHERE section::text = 'accounting';

-- ---------------------------------------------------------------------------
-- 3. Drop director / accounting tables
-- ---------------------------------------------------------------------------
DROP TABLE public.quotation_line_director;

DROP TABLE public.quotation_accounting_data;

DROP TYPE public.director_decision_enum;

-- ---------------------------------------------------------------------------
-- 4. Audit function without the dropped tables
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit.capture_row_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  entity_id_text text;
  scoped_customer_id uuid;
  scoped_quotation_code text;
  semantic text;
  line_entity_table text[] := ARRAY[
    'quotation_line_items_qa',
    'quotation_line_items_rnd',
    'quotation_line_execution',
    'quotation_line_items_sales'
  ];
  payload_role_table text[] := ARRAY[
    'quotation_sales_data',
    'quotation_executor_intake',
    'quotation_executor_consolidation'
  ];
BEGIN
  IF TG_TABLE_NAME = ANY (line_entity_table) THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.quotation_code || ':' || OLD.line_number::text;
    ELSE
      entity_id_text := NEW.quotation_code || ':' || NEW.line_number::text;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_line_items_rnd_print_plates' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text :=
        OLD.quotation_code || ':' || OLD.line_number::text || ':' || OLD.plate_no::text;
    ELSE
      entity_id_text :=
        NEW.quotation_code || ':' || NEW.line_number::text || ':' || NEW.plate_no::text;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_line_items' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.quotation_code || ':' || OLD.line_number::text;
    ELSE
      entity_id_text := NEW.quotation_code || ':' || NEW.line_number::text;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotations' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.quotation_code;
    ELSE
      entity_id_text := NEW.quotation_code;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_attachments' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text :=
        OLD.quotation_code || ':' || OLD.line_number::text || ':' || OLD.section::text || ':' || OLD.attachment;
    ELSE
      entity_id_text :=
        NEW.quotation_code || ':' || NEW.line_number::text || ':' || NEW.section::text || ':' || NEW.attachment;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = ANY (payload_role_table) THEN
      entity_id_text := OLD.workflow_cycle_id::text;
    ELSE
      entity_id_text := OLD.id::text;
    END IF;
  ELSE
    IF TG_TABLE_NAME = ANY (payload_role_table) THEN
      entity_id_text := NEW.workflow_cycle_id::text;
    ELSE
      entity_id_text := NEW.id::text;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'customers' THEN
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  ELSIF TG_TABLE_NAME IN ('customer_contacts', 'customer_sales_relations') THEN
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id ELSE NEW.customer_id END;
  ELSIF TG_TABLE_NAME = 'quotations' THEN
    scoped_quotation_code := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_code ELSE NEW.quotation_code END;
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id ELSE NEW.customer_id END;
  ELSIF TG_TABLE_NAME = 'workflow_cycles' THEN
    scoped_quotation_code := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_code ELSE NEW.quotation_code END;
  ELSIF TG_TABLE_NAME IN (
    'quotation_sales_data',
    'quotation_executor_intake',
    'quotation_executor_consolidation',
    'quotation_line_items_qa',
    'quotation_line_items_rnd',
    'quotation_line_items_rnd_print_plates',
    'quotation_line_execution',
    'quotation_line_items',
    'quotation_line_items_sales',
    'quotation_tasks',
    'quotation_attachments',
    'quotation_revisions',
    'quotation_workflow_events'
  ) THEN
    scoped_quotation_code := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_code ELSE NEW.quotation_code END;
  END IF;

  IF scoped_quotation_code IS NOT NULL AND scoped_customer_id IS NULL THEN
    SELECT q.customer_id INTO scoped_customer_id
    FROM public.quotations q
    WHERE q.quotation_code = scoped_quotation_code;
  END IF;

  IF TG_OP = 'INSERT' THEN
    semantic := CASE TG_TABLE_NAME
      WHEN 'customers' THEN 'customer.created'
      WHEN 'customer_contacts' THEN 'contact.created'
      WHEN 'customer_sales_relations' THEN 'relation.added'
      WHEN 'quotations' THEN 'quotation.created'
      WHEN 'workflow_cycles' THEN 'quotation.cycle.created'
      WHEN 'quotation_sales_data' THEN 'quotation.sales.updated'
      WHEN 'quotation_line_items_qa' THEN 'quotation.line_items_qa.created'
      WHEN 'quotation_line_items_rnd' THEN 'quotation.line_items_rnd.created'
      WHEN 'quotation_line_items_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.created'
      WHEN 'quotation_line_execution' THEN 'quotation.line_execution.created'
      WHEN 'quotation_line_items_sales' THEN 'quotation.line_items_sales.created'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.created'
      WHEN 'quotation_executor_intake' THEN 'quotation.executor_intake.updated'
      WHEN 'quotation_executor_consolidation' THEN 'quotation.executor_consolidation.updated'
      WHEN 'quotation_tasks' THEN 'quotation.task.updated'
      WHEN 'quotation_attachments' THEN 'quotation.attachment.added'
      WHEN 'quotation_revisions' THEN 'quotation.revision.recorded'
      WHEN 'quotation_workflow_events' THEN 'quotation.workflow.event'
      ELSE TG_TABLE_NAME || '.created'
    END;
  ELSIF TG_OP = 'DELETE' THEN
    semantic := CASE TG_TABLE_NAME
      WHEN 'customers' THEN 'customer.deleted'
      WHEN 'customer_contacts' THEN 'contact.deleted'
      WHEN 'customer_sales_relations' THEN 'relation.deleted'
      WHEN 'quotations' THEN 'quotation.deleted'
      WHEN 'quotation_line_items_qa' THEN 'quotation.line_items_qa.deleted'
      WHEN 'quotation_line_items_rnd' THEN 'quotation.line_items_rnd.deleted'
      WHEN 'quotation_line_items_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.deleted'
      WHEN 'quotation_line_execution' THEN 'quotation.line_execution.deleted'
      WHEN 'quotation_line_items_sales' THEN 'quotation.line_items_sales.deleted'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.deleted'
      ELSE TG_TABLE_NAME || '.deleted'
    END;
  ELSIF TG_TABLE_NAME = 'customers' THEN
    IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 0 THEN
      semantic := 'customer.deactivated';
    ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 1 THEN
      semantic := 'customer.activated';
    ELSE
      semantic := 'customer.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'customer_contacts' THEN
    IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 0 THEN
      semantic := 'contact.deactivated';
    ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 1 THEN
      semantic := 'contact.activated';
    ELSIF OLD.is_primary IS DISTINCT FROM NEW.is_primary AND NEW.is_primary THEN
      semantic := 'contact.primary_changed';
    ELSE
      semantic := 'contact.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'customer_sales_relations' THEN
    IF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'inactive' THEN
      semantic := 'relation.removed';
    ELSE
      semantic := 'relation.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'quotations' THEN
    IF OLD.workflow_status IS DISTINCT FROM NEW.workflow_status
       AND NEW.workflow_status = 'cancelled' THEN
      semantic := 'quotation.cancelled';
    ELSIF OLD.workflow_status IS DISTINCT FROM NEW.workflow_status THEN
      semantic := 'quotation.status_changed';
    ELSIF OLD.business_outcome IS DISTINCT FROM NEW.business_outcome THEN
      semantic := 'quotation.outcome_changed';
    ELSE
      semantic := 'quotation.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'workflow_cycles' THEN
    semantic := 'quotation.cycle.updated';
  ELSIF TG_TABLE_NAME = 'quotation_sales_data' THEN
    semantic := 'quotation.sales.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items_qa' THEN
    semantic := 'quotation.line_items_qa.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items_rnd' THEN
    semantic := 'quotation.line_items_rnd.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items_rnd_print_plates' THEN
    semantic := 'quotation.line_rnd_print_plate.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_execution' THEN
    semantic := 'quotation.line_execution.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items_sales' THEN
    semantic := 'quotation.line_items_sales.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items' THEN
    semantic := 'quotation.line_item.updated';
  ELSIF TG_TABLE_NAME = 'quotation_executor_intake' THEN
    semantic := 'quotation.executor_intake.updated';
  ELSIF TG_TABLE_NAME = 'quotation_executor_consolidation' THEN
    semantic := 'quotation.executor_consolidation.updated';
  ELSIF TG_TABLE_NAME = 'quotation_tasks' THEN
    IF OLD.task_status IS DISTINCT FROM NEW.task_status
       AND NEW.task_status = 'completed' THEN
      semantic := 'quotation.task.completed';
    ELSE
      semantic := 'quotation.task.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_attachments' THEN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      semantic := 'quotation.attachment.removed';
    ELSE
      semantic := 'quotation.attachment.updated';
    END IF;
  ELSE
    semantic := TG_TABLE_NAME || '.updated';
  END IF;

  INSERT INTO public.audit_events (
    actor_username,
    actor_role,
    request_id,
    schema_name,
    table_name,
    operation,
    entity_id,
    customer_id,
    quotation_code,
    action,
    old_data,
    new_data
  ) VALUES (
    NULLIF(current_setting('audit.actor_username', true), ''),
    NULLIF(current_setting('audit.actor_role', true), ''),
    NULLIF(current_setting('audit.request_id', true), ''),
    TG_TABLE_SCHEMA,
    TG_TABLE_NAME,
    TG_OP,
    entity_id_text,
    scoped_customer_id,
    scoped_quotation_code,
    semantic,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Replace workflow_status_enum (no in-place enum label drop)
-- ---------------------------------------------------------------------------
CREATE TYPE public.workflow_status_enum_new AS ENUM (
  'draft',
  'cancelled',
  'qa_rnd_review',
  'executor_consolidation',
  'approved',
  'rejected'
);

ALTER TABLE public.quotations
  ALTER COLUMN workflow_status DROP DEFAULT;

ALTER TABLE public.quotations
  DROP CONSTRAINT quotations_draft_live_pair_chk,
  DROP CONSTRAINT quotations_cancelled_audit_chk;

-- `UPDATE OF workflow_status` trigger blocks the column type change; recreated below with the same definition.
DROP TRIGGER quotations_submitted_rules_chk ON public.quotations;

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

ALTER TABLE public.quotation_source_snapshot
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

CREATE CONSTRAINT TRIGGER quotations_submitted_rules_chk
  AFTER UPDATE OF workflow_status ON public.quotations
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.enforce_quotation_submitted_rules();

-- ---------------------------------------------------------------------------
-- 6. Replace task_type_enum (`qa_review` stays: legacy label, no rows since 051)
-- ---------------------------------------------------------------------------
CREATE TYPE public.task_type_enum_new AS ENUM (
  'qa_review',
  'qa_rnd_review',
  'executor_consolidation'
);

ALTER TABLE public.quotation_tasks
  ALTER COLUMN task_type TYPE public.task_type_enum_new
  USING task_type::text::public.task_type_enum_new;

DROP TYPE public.task_type_enum;

ALTER TYPE public.task_type_enum_new RENAME TO task_type_enum;

-- ---------------------------------------------------------------------------
-- 7. Replace attachment_section_enum (drop `accounting`)
--    Composite FKs and two snapshot functions use the type: drop, swap, recreate.
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_cycle_attachments
  DROP CONSTRAINT quotation_cycle_attachments_snapshot_fkey;

ALTER TABLE public.quotation_attachments_snapshot
  DROP CONSTRAINT quotation_attachments_snapshot_line_fkey;

DROP FUNCTION public.quotation_attachments_snapshot_capture(text, integer, public.attachment_section_enum, text);

DROP FUNCTION public.quotation_attachments_snapshot_living_matches_latest(text, integer, public.attachment_section_enum, text);

CREATE TYPE public.attachment_section_enum_new AS ENUM (
  'sales',
  'qa',
  'rnd',
  'executor_intake',
  'executor_consolidation'
);

ALTER TABLE public.quotation_attachments
  ALTER COLUMN section TYPE public.attachment_section_enum_new
  USING section::text::public.attachment_section_enum_new;

ALTER TABLE public.quotation_attachments_snapshot
  ALTER COLUMN section TYPE public.attachment_section_enum_new
  USING section::text::public.attachment_section_enum_new;

ALTER TABLE public.quotation_cycle_attachments
  ALTER COLUMN section TYPE public.attachment_section_enum_new
  USING section::text::public.attachment_section_enum_new;

DROP TYPE public.attachment_section_enum;

ALTER TYPE public.attachment_section_enum_new RENAME TO attachment_section_enum;

ALTER TABLE public.quotation_attachments_snapshot
  ADD CONSTRAINT quotation_attachments_snapshot_line_fkey
    FOREIGN KEY (quotation_code, line_number, section, attachment)
    REFERENCES public.quotation_attachments (quotation_code, line_number, section, attachment)
    ON DELETE CASCADE;

ALTER TABLE public.quotation_cycle_attachments
  ADD CONSTRAINT quotation_cycle_attachments_snapshot_fkey
    FOREIGN KEY (quotation_code, line_number, section, attachment, version)
    REFERENCES public.quotation_attachments_snapshot (quotation_code, line_number, section, attachment, version)
    ON DELETE RESTRICT;

-- Same bodies as before (045); only the parameter type is the new enum.
CREATE FUNCTION public.quotation_attachments_snapshot_living_matches_latest(
  p_code text, p_line integer, p_section public.attachment_section_enum, p_attachment text
)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_live public.quotation_attachments%ROWTYPE;
  v_ver numeric(16, 0);
  v_snap public.quotation_attachments_snapshot%ROWTYPE;
BEGIN
  SELECT *
  INTO v_live
  FROM public.quotation_attachments
  WHERE quotation_code = p_code
    AND line_number = p_line
    AND section = p_section
    AND attachment = p_attachment;

  IF NOT FOUND THEN
    RETURN true;
  END IF;

  SELECT max(s.version)
  INTO v_ver
  FROM public.quotation_attachments_snapshot AS s
  WHERE s.quotation_code = p_code
    AND s.line_number = p_line
    AND s.section = p_section
    AND s.attachment = p_attachment;

  IF v_ver IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
  INTO v_snap
  FROM public.quotation_attachments_snapshot AS s
  WHERE s.quotation_code = p_code
    AND s.line_number = p_line
    AND s.section = p_section
    AND s.attachment = p_attachment
    AND s.version = v_ver;

  RETURN
    v_snap.object_key IS NOT DISTINCT FROM v_live.object_key
    AND v_snap.mime_type IS NOT DISTINCT FROM v_live.mime_type
    AND v_snap.file_size_bytes IS NOT DISTINCT FROM v_live.file_size_bytes
    AND v_snap.uploaded_by IS NOT DISTINCT FROM v_live.uploaded_by
    AND v_snap.deleted_at IS NOT DISTINCT FROM v_live.deleted_at;
END;
$function$;

CREATE FUNCTION public.quotation_attachments_snapshot_capture(
  p_code text, p_line integer, p_section public.attachment_section_enum, p_attachment text
)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_live public.quotation_attachments%ROWTYPE;
  v_next numeric(16, 0);
BEGIN
  SELECT *
  INTO v_live
  FROM public.quotation_attachments
  WHERE quotation_code = p_code
    AND line_number = p_line
    AND section = p_section
    AND attachment = p_attachment
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF public.quotation_attachments_snapshot_living_matches_latest(
    p_code, p_line, p_section, p_attachment
  ) THEN
    RETURN;
  END IF;

  SELECT COALESCE(max(s.version), 0) + 1
  INTO v_next
  FROM public.quotation_attachments_snapshot AS s
  WHERE s.quotation_code = p_code
    AND s.line_number = p_line
    AND s.section = p_section
    AND s.attachment = p_attachment;

  INSERT INTO public.quotation_attachments_snapshot (
    quotation_code,
    line_number,
    section,
    attachment,
    version,
    object_key,
    mime_type,
    file_size_bytes,
    uploaded_by,
    uploaded_at,
    deleted_at,
    snapshot_by
  ) VALUES (
    v_live.quotation_code,
    v_live.line_number,
    v_live.section,
    v_live.attachment,
    v_next,
    v_live.object_key,
    v_live.mime_type,
    v_live.file_size_bytes,
    v_live.uploaded_by,
    v_live.uploaded_at,
    v_live.deleted_at,
    NULLIF(current_setting('audit.actor_username', true), '')
  );
END;
$function$;

-- ---------------------------------------------------------------------------
-- 8. Audit rows of the removed data (last: the statements above also wrote audit rows)
-- ---------------------------------------------------------------------------
DELETE FROM public.audit_events
WHERE table_name IN ('quotation_line_director', 'quotation_accounting_data', 'quotation_director_data')
   OR old_data->>'workflow_status' IN ('director_review', 'accounting_review')
   OR new_data->>'workflow_status' IN ('director_review', 'accounting_review')
   OR old_data->>'task_type' IN ('director_review', 'accounting_review')
   OR new_data->>'task_type' IN ('director_review', 'accounting_review')
   OR old_data->>'from_status' IN ('director_review', 'accounting_review')
   OR new_data->>'from_status' IN ('director_review', 'accounting_review')
   OR old_data->>'to_status' IN ('director_review', 'accounting_review')
   OR new_data->>'to_status' IN ('director_review', 'accounting_review')
   OR old_data->>'section' = 'accounting'
   OR new_data->>'section' = 'accounting';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '055_remove_director_accounting is forward-only';
END
$$;
