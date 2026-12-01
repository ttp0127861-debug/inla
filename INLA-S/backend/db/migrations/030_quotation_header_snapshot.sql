-- Up Migration
-- Quotation living header + snapshot history (`document/spec-deltas/2026-11-16-quotation-header.md`).

-- ---------------------------------------------------------------------------
-- Daily quotation code counter (Asia/Ho_Chi_Minh)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_code_daily (
  biz_date date PRIMARY KEY,
  last_seq integer NOT NULL
);

CREATE OR REPLACE FUNCTION public.next_quotation_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_local date := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_seq integer;
BEGIN
  INSERT INTO public.quotation_code_daily (biz_date, last_seq)
  VALUES (v_local, 1)
  ON CONFLICT (biz_date) DO UPDATE
  SET last_seq = public.quotation_code_daily.last_seq + 1
  RETURNING last_seq INTO v_seq;

  IF v_seq > 999 THEN
    RAISE EXCEPTION
      '030: quotation code daily limit exceeded for % (Asia/Ho_Chi_Minh)',
      v_local;
  END IF;

  RETURN 'BG-' || to_char(v_local, 'YYMMDD') || '-' || lpad(v_seq::text, 3, '0');
END;
$$;

-- ---------------------------------------------------------------------------
-- Header image tables (no audit; no FK to customers / contacts / quotations)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_customer_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_customer_id uuid,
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
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by varchar(256),
  CONSTRAINT quotation_customer_images_status_chk CHECK (status IN (0, 1)),
  CONSTRAINT quotation_customer_images_phone_digits_chk
    CHECK (phone IS NULL OR phone ~ '^[0-9]{1,16}$')
);

CREATE TABLE public.quotation_contact_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_contact_id uuid,
  source_customer_id uuid,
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
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by varchar(256),
  CONSTRAINT quotation_contact_images_status_chk CHECK (status IN (0, 1)),
  CONSTRAINT quotation_contact_images_phone_digits_chk
    CHECK (phone ~ '^[0-9]{1,16}$')
);

CREATE TABLE public.quotation_source_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_quotation_id uuid,
  source_code text NOT NULL,
  sales_owner_username varchar(256) NOT NULL,
  workflow_status public.workflow_status_enum NOT NULL,
  business_outcome public.business_outcome_enum NOT NULL,
  customer_id uuid,
  contact_id uuid,
  customer_snapshot_id uuid,
  contact_snapshot_id uuid,
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by varchar(256)
);

-- ---------------------------------------------------------------------------
-- Header history (`quotations_snapshot`, no audit)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotations_snapshot (
  quotation_id uuid NOT NULL
    REFERENCES public.quotations (id) ON DELETE CASCADE,
  version numeric(16, 0) NOT NULL,
  code text NOT NULL,
  sales_owner_username varchar(256) NOT NULL,
  customer_id uuid,
  contact_id uuid,
  customer_snapshot_id uuid,
  contact_snapshot_id uuid,
  cloned_from_snapshot_id uuid,
  workflow_status public.workflow_status_enum NOT NULL,
  business_outcome public.business_outcome_enum NOT NULL,
  current_cycle_id uuid,
  cancelled_at timestamptz,
  cancelled_by varchar(256),
  created_at timestamptz NOT NULL,
  created_by varchar(256),
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  snapshot_by varchar(256),
  PRIMARY KEY (quotation_id, version)
);

CREATE INDEX quotations_snapshot_quotation_id_version_idx
  ON public.quotations_snapshot (quotation_id, version DESC);

-- ---------------------------------------------------------------------------
-- Pre-migration guards
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  draft_null_contact bigint;
  nontrivial_null_pair bigint;
BEGIN
  SELECT count(*) INTO draft_null_contact
  FROM public.quotations
  WHERE workflow_status = 'draft'
    AND contact_id IS NULL;

  IF draft_null_contact > 0 THEN
    RAISE EXCEPTION
      '030: % draft quotation row(s) have NULL contact_id; assign a contact before migrating',
      draft_null_contact;
  END IF;

  SELECT count(*) INTO nontrivial_null_pair
  FROM public.quotations
  WHERE workflow_status <> 'draft'
    AND (customer_id IS NULL OR contact_id IS NULL);

  IF nontrivial_null_pair > 0 THEN
    RAISE EXCEPTION
      '030: % non-draft quotation row(s) missing customer_id or contact_id for image backfill',
      nontrivial_null_pair;
  END IF;
END
$$;

UPDATE public.quotations
SET
  cancelled_at = COALESCE(cancelled_at, created_at),
  cancelled_by = COALESCE(
    NULLIF(trim(cancelled_by), ''),
    NULLIF(trim(created_by), ''),
    'migration:030'
  )
WHERE workflow_status = 'cancelled'
  AND (
    cancelled_at IS NULL
    OR cancelled_by IS NULL
    OR trim(cancelled_by) = ''
  );

ALTER TABLE public.quotations
  ADD COLUMN customer_snapshot_id uuid,
  ADD COLUMN contact_snapshot_id uuid,
  ADD COLUMN cloned_from_snapshot_id uuid,
  ALTER COLUMN customer_id DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- Backfill living images for non-draft quotations (one image pair per row)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  r record;
  v_cust_img uuid;
  v_cont_img uuid;
BEGIN
  FOR r IN
    SELECT
      q.id AS quotation_id,
      q.customer_id,
      q.contact_id
    FROM public.quotations q
    WHERE q.workflow_status <> 'draft'
    ORDER BY q.id
  LOOP
    INSERT INTO public.quotation_customer_images (
      source_customer_id,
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
      captured_by
    )
    SELECT
      c.id,
      c.code,
      c.customer_type,
      c.name,
      c.short_name,
      c.tax_id,
      c.phone,
      c.email,
      c.address_line,
      c.province,
      c.website,
      c.notes,
      c.status,
      c.created_at,
      c.created_by,
      'migration:030'
    FROM public.customers c
    WHERE c.id = r.customer_id
    RETURNING id INTO v_cust_img;

    INSERT INTO public.quotation_contact_images (
      source_contact_id,
      source_customer_id,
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
      captured_by
    )
    SELECT
      cc.id,
      cc.customer_id,
      cc.full_name,
      cc.job_title,
      cc.department,
      cc.email,
      cc.phone,
      cc.notes,
      cc.is_primary,
      cc.status,
      cc.created_at,
      cc.created_by,
      'migration:030'
    FROM public.customer_contacts cc
    WHERE cc.id = r.contact_id
    RETURNING id INTO v_cont_img;

    UPDATE public.quotations
    SET
      customer_snapshot_id = v_cust_img,
      contact_snapshot_id = v_cont_img,
      customer_id = NULL,
      contact_id = NULL
    WHERE id = r.quotation_id;
  END LOOP;
END
$$;

DROP TRIGGER quotations_touch_updated_at ON public.quotations;

DROP INDEX IF EXISTS public.quotations_sales_owner_updated_at_idx;

ALTER TABLE public.quotations
  DROP CONSTRAINT IF EXISTS quotations_cloned_from_quotation_id_fkey;

ALTER TABLE public.quotations
  DROP COLUMN cloned_from_quotation_id,
  DROP COLUMN version,
  DROP COLUMN updated_at,
  DROP COLUMN updated_by;

ALTER TABLE public.quotations
  ALTER COLUMN sales_owner_username TYPE varchar(256),
  ALTER COLUMN created_by TYPE varchar(256),
  ALTER COLUMN cancelled_by TYPE varchar(256);

UPDATE public.quotations
SET cancelled_at = NULL,
    cancelled_by = NULL
WHERE workflow_status <> 'cancelled'
  AND (cancelled_at IS NOT NULL OR cancelled_by IS NOT NULL);

ALTER TABLE public.quotations
  ADD CONSTRAINT quotations_customer_snapshot_id_fkey
    FOREIGN KEY (customer_snapshot_id)
    REFERENCES public.quotation_customer_images (id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT quotations_contact_snapshot_id_fkey
    FOREIGN KEY (contact_snapshot_id)
    REFERENCES public.quotation_contact_images (id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT quotations_cloned_from_snapshot_id_fkey
    FOREIGN KEY (cloned_from_snapshot_id)
    REFERENCES public.quotation_source_images (id)
    ON DELETE RESTRICT,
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

CREATE INDEX quotations_sales_owner_created_at_idx
  ON public.quotations (sales_owner_username, created_at DESC);

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '030_quotation_header_snapshot is forward-only';
END
$$;