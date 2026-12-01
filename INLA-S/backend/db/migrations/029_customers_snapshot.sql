-- Up Migration
-- Customer history: `customers_snapshot` + `customers_snapshot_contacts` (`2026-11-15` delta).

-- ---------------------------------------------------------------------------
-- Snapshot tables (no audit)
-- ---------------------------------------------------------------------------
CREATE TABLE public.customers_snapshot (
  customer_id uuid NOT NULL REFERENCES public.customers (id) ON DELETE CASCADE,
  version numeric(16, 0) NOT NULL,
  code text NOT NULL,
  customer_type public.customer_type_enum NOT NULL,
  name varchar(256) NOT NULL,
  short_name varchar(256),
  tax_id text NOT NULL,
  phone varchar(16),
  email varchar(256),
  address_line varchar(4000),
  province varchar(256) NOT NULL,
  website varchar(256),
  notes varchar(4000),
  status smallint NOT NULL,
  created_at timestamptz NOT NULL,
  created_by varchar(256),
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  snapshot_by text,
  PRIMARY KEY (customer_id, version),
  CONSTRAINT customers_snapshot_status_chk CHECK (status IN (0, 1)),
  CONSTRAINT customers_snapshot_phone_digits_chk
    CHECK (phone IS NULL OR phone ~ '^[0-9]{1,16}$')
);

CREATE INDEX customers_snapshot_customer_id_version_idx
  ON public.customers_snapshot (customer_id, version DESC);

CREATE TABLE public.customers_snapshot_contacts (
  customer_id uuid NOT NULL,
  customer_version numeric(16, 0) NOT NULL,
  contact_id uuid NOT NULL,
  full_name varchar(256) NOT NULL,
  job_title varchar(256),
  department varchar(256),
  email text,
  phone varchar(16) NOT NULL,
  notes text,
  is_primary boolean NOT NULL,
  status smallint NOT NULL,
  created_at timestamptz NOT NULL,
  created_by varchar(256),
  PRIMARY KEY (customer_id, customer_version, contact_id),
  CONSTRAINT customers_snapshot_contacts_snapshot_fk
    FOREIGN KEY (customer_id, customer_version)
    REFERENCES public.customers_snapshot (customer_id, version)
    ON DELETE CASCADE,
  CONSTRAINT customers_snapshot_contacts_status_chk CHECK (status IN (0, 1)),
  CONSTRAINT customers_snapshot_contacts_phone_digits_chk CHECK (phone ~ '^[0-9]{1,16}$')
);

CREATE INDEX customers_snapshot_contacts_customer_version_idx
  ON public.customers_snapshot_contacts (customer_id, customer_version);

-- ---------------------------------------------------------------------------
-- Living `customers` reshape
-- ---------------------------------------------------------------------------
UPDATE public.customers
SET
  short_name = NULLIF(short_name, ''),
  email = NULLIF(email, ''),
  address_line = NULLIF(address_line, ''),
  website = NULLIF(website, ''),
  notes = NULLIF(notes, '')
WHERE short_name = ''
   OR email = ''
   OR address_line = ''
   OR website = ''
   OR notes = '';

ALTER TABLE public.customers
  DROP CONSTRAINT IF EXISTS customers_phone_mvp_chk;

UPDATE public.customers
SET phone = regexp_replace(phone, '^\+', '')
WHERE phone LIKE '+%';

UPDATE public.customers
SET phone = NULL
WHERE phone = '';

DO $$
DECLARE
  bad_phone bigint;
  bad_len bigint;
BEGIN
  SELECT count(*) INTO bad_phone
  FROM public.customers
  WHERE phone IS NOT NULL
    AND phone !~ '^[0-9]{1,16}$';

  SELECT count(*) INTO bad_len
  FROM public.customers
  WHERE length(name) > 256
     OR (short_name IS NOT NULL AND length(short_name) > 256)
     OR (email IS NOT NULL AND length(email) > 256)
     OR length(province) > 256
     OR (website IS NOT NULL AND length(website) > 256)
     OR (address_line IS NOT NULL AND length(address_line) > 4000)
     OR (notes IS NOT NULL AND length(notes) > 4000)
     OR (created_by IS NOT NULL AND length(created_by) > 256);

  IF bad_phone > 0 THEN
    RAISE EXCEPTION '029: % customer row(s) violate phone digits (1–16) after backfill', bad_phone;
  END IF;
  IF bad_len > 0 THEN
    RAISE EXCEPTION '029: % customer row(s) exceed varchar limits', bad_len;
  END IF;
END
$$;

DROP TRIGGER customers_touch_updated_at ON public.customers;

ALTER TABLE public.customers
  DROP COLUMN updated_at,
  DROP COLUMN updated_by;

DROP INDEX IF EXISTS public.customers_status_updated_at_idx;

ALTER TABLE public.customers
  ALTER COLUMN phone DROP NOT NULL;

ALTER TABLE public.customers
  ALTER COLUMN address_line DROP NOT NULL;

ALTER TABLE public.customers
  ALTER COLUMN status DROP DEFAULT;

ALTER TABLE public.customers
  ALTER COLUMN status TYPE smallint
  USING (CASE WHEN status::text = 'active' THEN 1 ELSE 0 END);

ALTER TABLE public.customers
  ALTER COLUMN status SET DEFAULT 1;

ALTER TABLE public.customers
  ALTER COLUMN id DROP DEFAULT,
  ALTER COLUMN code DROP DEFAULT,
  ALTER COLUMN created_at DROP DEFAULT;

ALTER TABLE public.customers
  ALTER COLUMN name TYPE varchar(256),
  ALTER COLUMN short_name TYPE varchar(256),
  ALTER COLUMN email TYPE varchar(256),
  ALTER COLUMN province TYPE varchar(256),
  ALTER COLUMN website TYPE varchar(256),
  ALTER COLUMN address_line TYPE varchar(4000),
  ALTER COLUMN notes TYPE varchar(4000),
  ALTER COLUMN phone TYPE varchar(16),
  ALTER COLUMN created_by TYPE varchar(256);

ALTER TABLE public.customers
  ADD CONSTRAINT customers_status_smallint_chk CHECK (status IN (0, 1)),
  ADD CONSTRAINT customers_phone_digits_chk
    CHECK (phone IS NULL OR phone ~ '^[0-9]{1,16}$');

CREATE INDEX customers_status_created_at_idx
  ON public.customers (status, created_at DESC);

-- ---------------------------------------------------------------------------
-- Living row guards (customers)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.customers_bi_assign_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.id IS NOT NULL THEN
    RAISE EXCEPTION 'customers.id must not be supplied on INSERT';
  END IF;
  NEW.id := gen_random_uuid();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_bi_assign_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.code IS NOT NULL THEN
    RAISE EXCEPTION 'customers.code must not be supplied on INSERT';
  END IF;
  NEW.code := public.next_customer_code();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_bi_assign_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.created_at IS NOT NULL THEN
    RAISE EXCEPTION 'customers.created_at must not be supplied on INSERT';
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_immutable_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.id IS DISTINCT FROM NEW.id THEN
    RAISE EXCEPTION 'customers.id cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_immutable_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.code IS DISTINCT FROM NEW.code THEN
    RAISE EXCEPTION 'customers.code cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_immutable_created_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.created_at IS DISTINCT FROM NEW.created_at THEN
    RAISE EXCEPTION 'customers.created_at cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_immutable_created_by()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.created_by IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'customers.created_by cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_normalize_empty_strings()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NEW.short_name = '' THEN
    NEW.short_name := NULL;
  END IF;
  IF NEW.phone = '' THEN
    NEW.phone := NULL;
  END IF;
  IF NEW.email = '' THEN
    NEW.email := NULL;
  END IF;
  IF NEW.address_line = '' THEN
    NEW.address_line := NULL;
  END IF;
  IF NEW.website = '' THEN
    NEW.website := NULL;
  END IF;
  IF NEW.notes = '' THEN
    NEW.notes := NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER customers_bi_assign_id
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_bi_assign_id();

CREATE TRIGGER customers_bi_assign_code
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_bi_assign_code();

CREATE TRIGGER customers_bi_assign_created_at
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_bi_assign_created_at();

CREATE TRIGGER customers_bi_normalize_empty_strings
  BEFORE INSERT ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_normalize_empty_strings();

CREATE TRIGGER customers_bu_immutable_id
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_immutable_id();

CREATE TRIGGER customers_bu_immutable_code
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_immutable_code();

CREATE TRIGGER customers_bu_immutable_created_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_immutable_created_at();

CREATE TRIGGER customers_bu_immutable_created_by
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_immutable_created_by();

CREATE TRIGGER customers_bu_normalize_empty_strings
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_normalize_empty_strings();

-- ---------------------------------------------------------------------------
-- Snapshot capture
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.customers_snapshot_living_matches_latest(p_customer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_live public.customers%ROWTYPE;
  v_ver numeric(16, 0);
  v_snap public.customers_snapshot%ROWTYPE;
  v_mismatch bigint;
BEGIN
  SELECT *
  INTO v_live
  FROM public.customers
  WHERE id = p_customer_id;

  IF NOT FOUND THEN
    RETURN true;
  END IF;

  SELECT max(s.version)
  INTO v_ver
  FROM public.customers_snapshot AS s
  WHERE s.customer_id = p_customer_id;

  IF v_ver IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
  INTO v_snap
  FROM public.customers_snapshot AS s
  WHERE s.customer_id = p_customer_id
    AND s.version = v_ver;

  IF NOT (
    v_snap.code IS NOT DISTINCT FROM v_live.code
    AND v_snap.customer_type IS NOT DISTINCT FROM v_live.customer_type
    AND v_snap.name IS NOT DISTINCT FROM v_live.name
    AND v_snap.short_name IS NOT DISTINCT FROM v_live.short_name
    AND v_snap.tax_id IS NOT DISTINCT FROM v_live.tax_id
    AND v_snap.phone IS NOT DISTINCT FROM v_live.phone
    AND v_snap.email IS NOT DISTINCT FROM v_live.email
    AND v_snap.address_line IS NOT DISTINCT FROM v_live.address_line
    AND v_snap.province IS NOT DISTINCT FROM v_live.province
    AND v_snap.website IS NOT DISTINCT FROM v_live.website
    AND v_snap.notes IS NOT DISTINCT FROM v_live.notes
    AND v_snap.status IS NOT DISTINCT FROM v_live.status
  ) THEN
    RETURN false;
  END IF;

  SELECT count(*)::bigint
  INTO v_mismatch
  FROM (
    SELECT
      c.id AS contact_id,
      c.full_name,
      c.job_title,
      c.department,
      c.email,
      c.phone,
      c.notes,
      c.is_primary,
      c.status
    FROM public.customer_contacts AS c
    WHERE c.customer_id = p_customer_id
    UNION ALL
    SELECT
      sc.contact_id,
      sc.full_name,
      sc.job_title,
      sc.department,
      sc.email,
      sc.phone,
      sc.notes,
      sc.is_primary,
      sc.status
    FROM public.customers_snapshot_contacts AS sc
    WHERE sc.customer_id = p_customer_id
      AND sc.customer_version = v_ver
  ) AS u
  GROUP BY
    contact_id,
    full_name,
    job_title,
    department,
    email,
    phone,
    notes,
    is_primary,
    status
  HAVING count(*) <> 2;

  RETURN v_mismatch = 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_snapshot_capture(p_customer_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_live public.customers%ROWTYPE;
  v_next numeric(16, 0);
BEGIN
  IF p_customer_id IS NULL THEN
    RETURN;
  END IF;

  SELECT *
  INTO v_live
  FROM public.customers
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF public.customers_snapshot_living_matches_latest(p_customer_id) THEN
    RETURN;
  END IF;

  SELECT COALESCE(max(s.version), 0) + 1
  INTO v_next
  FROM public.customers_snapshot AS s
  WHERE s.customer_id = p_customer_id;

  INSERT INTO public.customers_snapshot (
    customer_id,
    version,
    code,
    customer_type,
    name,
    short_name,
    tax_id,
    phone,
    email,
    address_line,
    province,
    website,
    notes,
    status,
    created_at,
    created_by,
    snapshot_by
  ) VALUES (
    v_live.id,
    v_next,
    v_live.code,
    v_live.customer_type,
    v_live.name,
    v_live.short_name,
    v_live.tax_id,
    v_live.phone,
    v_live.email,
    v_live.address_line,
    v_live.province,
    v_live.website,
    v_live.notes,
    v_live.status,
    v_live.created_at,
    v_live.created_by,
    NULLIF(current_setting('audit.actor_username', true), '')
  );

  INSERT INTO public.customers_snapshot_contacts (
    customer_id,
    customer_version,
    contact_id,
    full_name,
    job_title,
    department,
    email,
    phone,
    notes,
    is_primary,
    status,
    created_at,
    created_by
  )
  SELECT
    p_customer_id,
    v_next,
    c.id,
    c.full_name,
    c.job_title,
    c.department,
    c.email,
    c.phone,
    c.notes,
    c.is_primary,
    c.status,
    c.created_at,
    c.created_by
  FROM public.customer_contacts AS c
  WHERE c.customer_id = p_customer_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.customers_snapshot_deferred_capture()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_TABLE_NAME = 'customers' THEN
    PERFORM public.customers_snapshot_capture(NEW.id);
  ELSIF TG_TABLE_NAME = 'customer_contacts' THEN
    IF TG_OP = 'DELETE' THEN
      PERFORM public.customers_snapshot_capture(OLD.customer_id);
    ELSIF TG_OP = 'INSERT' THEN
      PERFORM public.customers_snapshot_capture(NEW.customer_id);
    ELSIF TG_OP = 'UPDATE' THEN
      IF OLD.customer_id IS DISTINCT FROM NEW.customer_id THEN
        PERFORM public.customers_snapshot_capture(OLD.customer_id);
        PERFORM public.customers_snapshot_capture(NEW.customer_id);
      END IF;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- ---------------------------------------------------------------------------
-- Backfill version 1 (before deferred triggers)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM public.customers LOOP
    PERFORM public.customers_snapshot_capture(r.id);
  END LOOP;
END
$$;

CREATE CONSTRAINT TRIGGER customers_ai_deferred_snapshot
  AFTER INSERT ON public.customers
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_snapshot_deferred_capture();

CREATE CONSTRAINT TRIGGER customers_au_deferred_snapshot
  AFTER UPDATE OF
    customer_type,
    name,
    short_name,
    tax_id,
    phone,
    email,
    address_line,
    province,
    website,
    notes,
    status
  ON public.customers
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_snapshot_deferred_capture();

CREATE CONSTRAINT TRIGGER customer_contacts_ai_deferred_customer_snapshot
  AFTER INSERT ON public.customer_contacts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_snapshot_deferred_capture();

CREATE CONSTRAINT TRIGGER customer_contacts_ad_deferred_customer_snapshot
  AFTER DELETE ON public.customer_contacts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_snapshot_deferred_capture();

CREATE CONSTRAINT TRIGGER customer_contacts_au_customer_id_deferred_snapshot
  AFTER UPDATE OF customer_id ON public.customer_contacts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.customers_snapshot_deferred_capture();

-- ---------------------------------------------------------------------------
-- Audit: customers.status is smallint (0 / 1)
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
  RAISE EXCEPTION '029_customers_snapshot is forward-only';
END
$$;