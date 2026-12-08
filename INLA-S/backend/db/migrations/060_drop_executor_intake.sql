-- Up Migration
-- Executor intake is gone from the product (user decision 2026-12-08); the workflow has no intake step since `031`.
-- Removes what was left of it:
--   * table `quotation_executor_intake` (one empty row per cycle, never shown or edited);
--   * attachments of section `executor_intake` (rows, snapshots, cycle captures; objects stay in the bucket);
--   * enum value `executor_intake` of `attachment_section_enum`;
--   * audit rows of that table / section.
-- Forward-only. Runs after `059`.

-- Deferred constraint triggers fired by the DELETEs below must run now (ALTER TABLE in step 4).
SET CONSTRAINTS ALL IMMEDIATE;

-- ---------------------------------------------------------------------------
-- 1. Attachments of section `executor_intake`
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_cycle_attachments
  DISABLE TRIGGER quotation_cycle_attachments_reject_mutation;

DELETE FROM public.quotation_cycle_attachments
WHERE section::text = 'executor_intake';

ALTER TABLE public.quotation_cycle_attachments
  ENABLE TRIGGER quotation_cycle_attachments_reject_mutation;

DELETE FROM public.quotation_attachments_snapshot
WHERE section::text = 'executor_intake';

DELETE FROM public.quotation_attachments
WHERE section::text = 'executor_intake';

-- ---------------------------------------------------------------------------
-- 2. Drop table `quotation_executor_intake` (its audit trigger goes with it)
-- ---------------------------------------------------------------------------
DROP TABLE public.quotation_executor_intake;

-- ---------------------------------------------------------------------------
-- 3. Audit function without `quotation_executor_intake` (same body as `055` otherwise)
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
-- 4. Replace attachment_section_enum (drop `executor_intake`)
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

-- Same bodies as before (045, 055); only the parameter type is the new enum.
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
-- 5. Audit rows of the removed data (last: the statements above also wrote audit rows)
-- ---------------------------------------------------------------------------
DELETE FROM public.audit_events
WHERE table_name = 'quotation_executor_intake'
   OR old_data->>'section' = 'executor_intake'
   OR new_data->>'section' = 'executor_intake';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '060_drop_executor_intake is forward-only';
END
$$;
