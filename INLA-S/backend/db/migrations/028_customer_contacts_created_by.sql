-- Up Migration
-- `created_by` on living contacts + snapshots (creator at INSERT; immutable on living row).

ALTER TABLE public.customer_contacts
  ADD COLUMN created_by varchar(256);

ALTER TABLE public.customer_contacts_snapshot
  ADD COLUMN created_by varchar(256);

DROP FUNCTION IF EXISTS public.customer_contacts_snapshot_insert_version(
  uuid,
  uuid,
  character varying,
  character varying,
  character varying,
  text,
  character varying,
  text,
  boolean,
  smallint,
  timestamp with time zone,
  numeric
);

DROP FUNCTION IF EXISTS public.customer_contacts_snapshot_append_if_changed(
  uuid,
  uuid,
  character varying,
  character varying,
  character varying,
  text,
  character varying,
  text,
  boolean,
  smallint,
  timestamp with time zone
);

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
  p_created_by varchar(256),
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
    created_by,
    version,
    snapshot_by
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
    p_created_by,
    p_version,
    NULLIF(current_setting('audit.actor_username', true), '')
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
  p_created_at timestamptz,
  p_created_by varchar(256)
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
    p_created_by,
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
    v_row.created_at,
    v_row.created_by
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.customer_contacts_immutable_created_by()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF OLD.created_by IS DISTINCT FROM NEW.created_by THEN
    RAISE EXCEPTION 'customer_contacts.created_by cannot be changed';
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
    OLD.created_at,
    OLD.created_by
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
    NEW.created_by,
    1
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER customer_contacts_bu_immutable_created_by
  BEFORE UPDATE ON public.customer_contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.customer_contacts_immutable_created_by();

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '028_customer_contacts_created_by is forward-only';
END
$$;