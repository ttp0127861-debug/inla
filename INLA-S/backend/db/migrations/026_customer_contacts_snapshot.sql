-- Up Migration
-- Customer contact history: reshape `customer_contacts`, add `customer_contacts_snapshot` (`2026-11-15` delta).

-- ---------------------------------------------------------------------------
-- Snapshot table (no audit trigger)
-- ---------------------------------------------------------------------------
CREATE TABLE public.customer_contacts_snapshot (
  contact_id uuid NOT NULL REFERENCES public.customer_contacts (id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  full_name varchar(256) NOT NULL,
  job_title varchar(256),
  department varchar(256),
  email text,
  phone varchar(16) NOT NULL,
  notes text,
  is_primary boolean NOT NULL,
  status smallint NOT NULL,
  created_at timestamptz NOT NULL,
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  version numeric(16, 0) NOT NULL,
  PRIMARY KEY (contact_id, version),
  CONSTRAINT customer_contacts_snapshot_status_chk CHECK (status IN (0, 1)),
  CONSTRAINT customer_contacts_snapshot_phone_digits_chk CHECK (phone ~ '^[0-9]{1,16}$'),
  CONSTRAINT customer_contacts_snapshot_primary_requires_active_chk
    CHECK (NOT is_primary OR status = 1)
);

CREATE INDEX customer_contacts_snapshot_customer_id_idx
  ON public.customer_contacts_snapshot (customer_id);

CREATE INDEX customer_contacts_snapshot_contact_id_version_idx
  ON public.customer_contacts_snapshot (contact_id, version DESC);

-- ---------------------------------------------------------------------------
-- Pre-migration data fixes (living rows)
-- ---------------------------------------------------------------------------
UPDATE public.customer_contacts
SET is_primary = false
WHERE status = 'inactive'::public.entity_status_enum
  AND is_primary;

UPDATE public.customer_contacts
SET email = NULL
WHERE email = '';

UPDATE public.customer_contacts
SET job_title = NULL
WHERE job_title = '';

UPDATE public.customer_contacts
SET department = NULL
WHERE department = '';

UPDATE public.customer_contacts
SET notes = NULL
WHERE notes = '';

ALTER TABLE public.customer_contacts
  DROP CONSTRAINT IF EXISTS customer_contacts_phone_mvp_chk;

UPDATE public.customer_contacts
SET phone = regexp_replace(phone, '\D', '', 'g');

DO $$
DECLARE
  bad_phone bigint;
  bad_name bigint;
BEGIN
  SELECT count(*) INTO bad_phone
  FROM public.customer_contacts
  WHERE phone !~ '^[0-9]{1,16}$';

  SELECT count(*) INTO bad_name
  FROM public.customer_contacts
  WHERE length(full_name) > 256
     OR (job_title IS NOT NULL AND length(job_title) > 256)
     OR (department IS NOT NULL AND length(department) > 256);

  IF bad_phone > 0 THEN
    RAISE EXCEPTION '026: % contact row(s) violate digit phone (1–16)', bad_phone;
  END IF;
  IF bad_name > 0 THEN
    RAISE EXCEPTION '026: % contact row(s) exceed varchar(256) on name/title/dept', bad_name;
  END IF;
END
$$;

DROP TRIGGER customer_contacts_touch_updated_at ON public.customer_contacts;

ALTER TABLE public.customer_contacts
  DROP COLUMN updated_at;

DROP INDEX IF EXISTS public.customer_contacts_one_active_primary_uniq;

ALTER TABLE public.customer_contacts
  ALTER COLUMN status DROP DEFAULT;

ALTER TABLE public.customer_contacts
  ALTER COLUMN status TYPE smallint
  USING (CASE WHEN status::text = 'active' THEN 1 ELSE 0 END);

ALTER TABLE public.customer_contacts
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE public.customer_contacts
  ALTER COLUMN full_name TYPE varchar(256),
  ALTER COLUMN job_title TYPE varchar(256),
  ALTER COLUMN department TYPE varchar(256),
  ALTER COLUMN phone TYPE varchar(16);

ALTER TABLE public.customer_contacts
  ALTER COLUMN id DROP DEFAULT,
  ALTER COLUMN created_at DROP DEFAULT;

ALTER TABLE public.customer_contacts
  ADD CONSTRAINT customer_contacts_status_smallint_chk CHECK (status IN (0, 1)),
  ADD CONSTRAINT customer_contacts_phone_digits_chk CHECK (phone ~ '^[0-9]{1,16}$'),
  ADD CONSTRAINT customer_contacts_primary_requires_active_chk
    CHECK (NOT is_primary OR status = 1);

CREATE UNIQUE INDEX customer_contacts_one_primary_per_customer_uniq
  ON public.customer_contacts (customer_id)
  WHERE is_primary = true;

-- ---------------------------------------------------------------------------
-- Snapshot helpers + public capture RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.customer_contacts_snapshot_living_differs_from_latest(
  p_contact_id uuid,
  p_customer_id uuid,
  p_full_name varchar(256),
  p_job_title varchar(256),
  p_department varchar(256),
  p_email text,
  p_phone varchar(16),
  p_notes text,
  p_is_primary boolean,
  p_status smallint
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  latest record;
BEGIN
  SELECT
    s.customer_id,
    s.full_name,
    s.job_title,
    s.department,
    s.email,
    s.phone,
    s.notes,
    s.is_primary,
    s.status
  INTO latest
  FROM public.customer_contacts_snapshot AS s
  WHERE s.contact_id = p_contact_id
  ORDER BY s.version DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN true;
  END IF;

  RETURN NOT (
    latest.customer_id IS NOT DISTINCT FROM p_customer_id
    AND latest.full_name IS NOT DISTINCT FROM p_full_name
    AND latest.job_title IS NOT DISTINCT FROM p_job_title
    AND latest.department IS NOT DISTINCT FROM p_department
    AND latest.email IS NOT DISTINCT FROM p_email
    AND latest.phone IS NOT DISTINCT FROM p_phone
    AND latest.notes IS NOT DISTINCT FROM p_notes
    AND latest.is_primary IS NOT DISTINCT FROM p_is_primary
    AND latest.status IS NOT DISTINCT FROM p_status
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_snapshot_insert_version(
  p_contact_id uuid,
  p_customer_id uuid,
  p_full_name varchar(256),
  p_job_title varchar(256),
  p_department varchar(256),
  p_email text,
  p_phone varchar(16),
  p_notes text,
  p_is_primary boolean,
  p_status smallint,
  p_created_at timestamptz,
  p_version numeric(16, 0)
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  INSERT INTO public.customer_contacts_snapshot (
    contact_id,
    customer_id,
    full_name,
    job_title,
    department,
    email,
    phone,
    notes,
    is_primary,
    status,
    created_at,
    version
  ) VALUES (
    p_contact_id,
    p_customer_id,
    p_full_name,
    p_job_title,
    p_department,
    p_email,
    p_phone,
    p_notes,
    p_is_primary,
    p_status,
    p_created_at,
    p_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_snapshot_append_if_changed(
  p_contact_id uuid,
  p_customer_id uuid,
  p_full_name varchar(256),
  p_job_title varchar(256),
  p_department varchar(256),
  p_email text,
  p_phone varchar(16),
  p_notes text,
  p_is_primary boolean,
  p_status smallint,
  p_created_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_next numeric(16, 0);
BEGIN
  IF NOT public.customer_contacts_snapshot_living_differs_from_latest(
    p_contact_id,
    p_customer_id,
    p_full_name,
    p_job_title,
    p_department,
    p_email,
    p_phone,
    p_notes,
    p_is_primary,
    p_status
  ) THEN
    RETURN;
  END IF;

  SELECT COALESCE(max(s.version), 0) + 1
  INTO v_next
  FROM public.customer_contacts_snapshot AS s
  WHERE s.contact_id = p_contact_id;

  PERFORM public.customer_contacts_snapshot_insert_version(
    p_contact_id,
    p_customer_id,
    p_full_name,
    p_job_title,
    p_department,
    p_email,
    p_phone,
    p_notes,
    p_is_primary,
    p_status,
    p_created_at,
    v_next
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contact_snapshot_capture(p_contact_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.customer_contacts%ROWTYPE;
BEGIN
  IF p_contact_id IS NULL THEN
    RETURN;
  END IF;

  SELECT *
  INTO v_row
  FROM public.customer_contacts
  WHERE id = p_contact_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  PERFORM public.customer_contacts_snapshot_append_if_changed(
    v_row.id,
    v_row.customer_id,
    v_row.full_name,
    v_row.job_title,
    v_row.department,
    v_row.email,
    v_row.phone,
    v_row.notes,
    v_row.is_primary,
    v_row.status,
    v_row.created_at
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- `customer_contacts` row guards + history triggers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.customer_contacts_bi_assign_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.id IS NOT NULL THEN
    RAISE EXCEPTION 'customer_contacts.id must not be supplied on INSERT';
  END IF;
  NEW.id := gen_random_uuid();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_bi_assign_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.created_at IS NOT NULL THEN
    RAISE EXCEPTION 'customer_contacts.created_at must not be supplied on INSERT';
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_immutable_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.id IS DISTINCT FROM NEW.id THEN
    RAISE EXCEPTION 'customer_contacts.id cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_immutable_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.created_at IS DISTINCT FROM NEW.created_at THEN
    RAISE EXCEPTION 'customer_contacts.created_at cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_normalize_empty_strings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.job_title = '' THEN
    NEW.job_title := NULL;
  END IF;
  IF NEW.department = '' THEN
    NEW.department := NULL;
  END IF;
  IF NEW.email = '' THEN
    NEW.email := NULL;
  END IF;
  IF NEW.notes = '' THEN
    NEW.notes := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_guard_status_primary()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.status = 0 THEN
    NEW.is_primary := false;
  END IF;
  IF NEW.is_primary AND NEW.status IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'customer_contacts.is_primary requires status = 1';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_bu_snapshot_from_old()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM public.customer_contacts_snapshot_append_if_changed(
    OLD.id,
    OLD.customer_id,
    OLD.full_name,
    OLD.job_title,
    OLD.department,
    OLD.email,
    OLD.phone,
    OLD.notes,
    OLD.is_primary,
    OLD.status,
    OLD.created_at
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_ai_snapshot_initial()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  PERFORM public.customer_contacts_snapshot_insert_version(
    NEW.id,
    NEW.customer_id,
    NEW.full_name,
    NEW.job_title,
    NEW.department,
    NEW.email,
    NEW.phone,
    NEW.notes,
    NEW.is_primary,
    NEW.status,
    NEW.created_at,
    1
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER customer_contacts_bi_assign_id
  BEFORE INSERT ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_bi_assign_id();

CREATE TRIGGER customer_contacts_bi_assign_created_at
  BEFORE INSERT ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_bi_assign_created_at();

CREATE TRIGGER customer_contacts_bi_normalize_empty_strings
  BEFORE INSERT ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_normalize_empty_strings();

CREATE TRIGGER customer_contacts_bi_guard_status_primary
  BEFORE INSERT ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_guard_status_primary();

CREATE TRIGGER customer_contacts_bu_immutable_id
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_immutable_id();

CREATE TRIGGER customer_contacts_bu_immutable_created_at
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_immutable_created_at();

CREATE TRIGGER customer_contacts_bu_normalize_empty_strings
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_normalize_empty_strings();

CREATE TRIGGER customer_contacts_bu_snapshot_from_old
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_bu_snapshot_from_old();

CREATE TRIGGER customer_contacts_bu_guard_status_primary
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_guard_status_primary();

CREATE TRIGGER customer_contacts_ai_snapshot_initial
  AFTER INSERT ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_ai_snapshot_initial();

-- ---------------------------------------------------------------------------
-- Backfill version 1 (pre-trigger-era rows)
-- ---------------------------------------------------------------------------
INSERT INTO public.customer_contacts_snapshot (
  contact_id,
  customer_id,
  full_name,
  job_title,
  department,
  email,
  phone,
  notes,
  is_primary,
  status,
  created_at,
  version
)
SELECT
  c.id,
  c.customer_id,
  c.full_name,
  c.job_title,
  c.department,
  c.email,
  c.phone,
  c.notes,
  c.is_primary,
  c.status,
  c.created_at,
  1::numeric(16, 0)
FROM public.customer_contacts AS c;

-- ---------------------------------------------------------------------------
-- Audit: contact.status is smallint (0 / 1)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit.capture_row_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  entity_id_text text;
  scoped_customer_id uuid;
  scoped_quotation_id uuid;
  semantic text;
  line_entity_table text[] := ARRAY[
    'quotation_line_qa',
    'quotation_line_rnd',
    'quotation_line_director',
    'quotation_line_sales_product_spec',
    'quotation_line_sales_technical_spec',
    'quotation_line_sales_manufactural_spec',
    'quotation_line_sales_package_spec',
    'quotation_line_execution'
  ];
  payload_role_table text[] := ARRAY[
    'quotation_customer_snapshots',
    'quotation_sales_data',
    'quotation_development_minutes',
    'quotation_executor_intake',
    'quotation_executor_consolidation',
    'quotation_accounting_data'
  ];
BEGIN
  IF TG_TABLE_NAME = ANY (line_entity_table) THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.line_item_id::text;
    ELSE
      entity_id_text := NEW.line_item_id::text;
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
    scoped_quotation_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id ELSE NEW.customer_id END;
  ELSIF TG_TABLE_NAME = 'workflow_cycles' THEN
    scoped_quotation_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_id ELSE NEW.quotation_id END;
  ELSIF TG_TABLE_NAME IN (
    'quotation_customer_snapshots',
    'quotation_sales_data',
    'quotation_development_minutes',
    'quotation_executor_intake',
    'quotation_executor_consolidation',
    'quotation_accounting_data',
    'quotation_line_qa',
    'quotation_line_rnd',
    'quotation_line_rnd_print_plates',
    'quotation_line_director',
    'quotation_line_sales_product_spec',
    'quotation_line_sales_technical_spec',
    'quotation_line_sales_manufactural_spec',
    'quotation_line_sales_package_spec',
    'quotation_line_execution',
    'quotation_line_items',
    'quotation_tasks',
    'quotation_attachments',
    'quotation_revisions',
    'quotation_workflow_events'
  ) THEN
    scoped_quotation_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_id ELSE NEW.quotation_id END;
  END IF;

  IF scoped_quotation_id IS NOT NULL AND scoped_customer_id IS NULL THEN
    SELECT q.customer_id INTO scoped_customer_id
    FROM public.quotations q
    WHERE q.id = scoped_quotation_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    semantic := CASE TG_TABLE_NAME
      WHEN 'customers' THEN 'customer.created'
      WHEN 'customer_contacts' THEN 'contact.created'
      WHEN 'customer_sales_relations' THEN 'relation.added'
      WHEN 'quotations' THEN 'quotation.created'
      WHEN 'workflow_cycles' THEN 'quotation.cycle.created'
      WHEN 'quotation_customer_snapshots' THEN 'quotation.snapshot.recorded'
      WHEN 'quotation_sales_data' THEN 'quotation.sales.updated'
      WHEN 'quotation_development_minutes' THEN 'quotation.development_minutes.updated'
      WHEN 'quotation_line_qa' THEN 'quotation.line_qa.created'
      WHEN 'quotation_line_rnd' THEN 'quotation.line_rnd.created'
      WHEN 'quotation_line_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.created'
      WHEN 'quotation_line_director' THEN 'quotation.line_director.created'
      WHEN 'quotation_line_sales_product_spec' THEN 'quotation.line_sales_product.created'
      WHEN 'quotation_line_sales_technical_spec' THEN 'quotation.line_sales_technical.created'
      WHEN 'quotation_line_sales_manufactural_spec' THEN 'quotation.line_sales_manufactural.created'
      WHEN 'quotation_line_sales_package_spec' THEN 'quotation.line_sales_package.created'
      WHEN 'quotation_line_execution' THEN 'quotation.line_execution.created'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.created'
      WHEN 'quotation_executor_intake' THEN 'quotation.executor_intake.updated'
      WHEN 'quotation_executor_consolidation' THEN 'quotation.executor_consolidation.updated'
      WHEN 'quotation_accounting_data' THEN 'quotation.accounting.updated'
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
      WHEN 'quotation_development_minutes' THEN 'quotation.development_minutes.deleted'
      WHEN 'quotation_line_qa' THEN 'quotation.line_qa.deleted'
      WHEN 'quotation_line_rnd' THEN 'quotation.line_rnd.deleted'
      WHEN 'quotation_line_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.deleted'
      WHEN 'quotation_line_director' THEN 'quotation.line_director.deleted'
      WHEN 'quotation_line_sales_product_spec' THEN 'quotation.line_sales_product.deleted'
      WHEN 'quotation_line_sales_technical_spec' THEN 'quotation.line_sales_technical.deleted'
      WHEN 'quotation_line_sales_manufactural_spec' THEN 'quotation.line_sales_manufactural.deleted'
      WHEN 'quotation_line_sales_package_spec' THEN 'quotation.line_sales_package.deleted'
      WHEN 'quotation_line_execution' THEN 'quotation.line_execution.deleted'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.deleted'
      ELSE TG_TABLE_NAME || '.deleted'
    END;
  ELSIF TG_TABLE_NAME = 'customers' THEN
    IF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'inactive' THEN
      semantic := 'customer.deactivated';
    ELSIF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'active' THEN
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
  ELSIF TG_TABLE_NAME = 'quotation_development_minutes' THEN
    semantic := 'quotation.development_minutes.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_qa' THEN
    semantic := 'quotation.line_qa.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_rnd' THEN
    semantic := 'quotation.line_rnd.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_rnd_print_plates' THEN
    semantic := 'quotation.line_rnd_print_plate.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_director' THEN
    semantic := 'quotation.line_director.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_product_spec' THEN
    semantic := 'quotation.line_sales_product.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_technical_spec' THEN
    semantic := 'quotation.line_sales_technical.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_manufactural_spec' THEN
    semantic := 'quotation.line_sales_manufactural.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_package_spec' THEN
    semantic := 'quotation.line_sales_package.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_execution' THEN
    semantic := 'quotation.line_execution.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items' THEN
    semantic := 'quotation.line_item.updated';
  ELSIF TG_TABLE_NAME = 'quotation_executor_intake' THEN
    semantic := 'quotation.executor_intake.updated';
  ELSIF TG_TABLE_NAME = 'quotation_executor_consolidation' THEN
    semantic := 'quotation.executor_consolidation.updated';
  ELSIF TG_TABLE_NAME = 'quotation_accounting_data' THEN
    semantic := 'quotation.accounting.updated';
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
    quotation_id,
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
    scoped_quotation_id,
    semantic,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '026_customer_contacts_snapshot is forward-only';
END
$$;