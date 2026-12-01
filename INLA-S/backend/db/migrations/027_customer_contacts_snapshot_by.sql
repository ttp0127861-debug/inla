-- Up Migration
-- `customer_contacts_snapshot.snapshot_by` from audit session context on INSERT.

ALTER TABLE public.customer_contacts_snapshot
  ADD COLUMN snapshot_by text NULL;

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
    p_version,
    NULLIF(current_setting('audit.actor_username', true), '')
  );
END;
$$;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '027_customer_contacts_snapshot_by is forward-only';
END
$$;