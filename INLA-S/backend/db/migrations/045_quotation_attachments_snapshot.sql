-- Up Migration
-- Append-only history for living quotation_attachments, same rule as customers_snapshot.
-- Compare object_key, mime_type, file_size_bytes, uploaded_by, deleted_at.
-- uploaded_at, snapshot_at, and snapshot_by are stored and not compared.
-- Hard delete of the living row removes its versions (ON DELETE CASCADE).
-- Customer snapshot rules and quotation customer images are unchanged.

CREATE TABLE public.quotation_attachments_snapshot (
  quotation_code text NOT NULL,
  line_number integer NOT NULL,
  section public.attachment_section_enum NOT NULL,
  attachment text NOT NULL,
  version numeric(16, 0) NOT NULL,
  object_key text NOT NULL,
  mime_type text,
  file_size_bytes bigint NOT NULL,
  uploaded_by text NOT NULL,
  uploaded_at timestamptz NOT NULL,
  deleted_at timestamptz,
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  snapshot_by text,
  CONSTRAINT quotation_attachments_snapshot_pkey
    PRIMARY KEY (quotation_code, line_number, section, attachment, version),
  CONSTRAINT quotation_attachments_snapshot_line_fkey
    FOREIGN KEY (quotation_code, line_number, section, attachment)
    REFERENCES public.quotation_attachments (quotation_code, line_number, section, attachment)
    ON DELETE CASCADE
);

CREATE INDEX quotation_attachments_snapshot_key_version_idx
  ON public.quotation_attachments_snapshot (quotation_code, line_number, section, attachment, version DESC);

CREATE FUNCTION public.quotation_attachments_snapshot_living_matches_latest(
  p_code text,
  p_line integer,
  p_section public.attachment_section_enum,
  p_attachment text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog, public
AS $att_match$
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
$att_match$;

CREATE FUNCTION public.quotation_attachments_snapshot_capture(
  p_code text,
  p_line integer,
  p_section public.attachment_section_enum,
  p_attachment text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $att_cap$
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
$att_cap$;

CREATE FUNCTION public.quotation_attachments_snapshot_deferred_capture()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $att_def$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN NULL;
  END IF;

  PERFORM public.quotation_attachments_snapshot_capture(
    NEW.quotation_code,
    NEW.line_number,
    NEW.section,
    NEW.attachment
  );
  RETURN NULL;
END;
$att_def$;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT quotation_code, line_number, section, attachment
    FROM public.quotation_attachments
  LOOP
    PERFORM public.quotation_attachments_snapshot_capture(
      r.quotation_code,
      r.line_number,
      r.section,
      r.attachment
    );
  END LOOP;
END
$$;

CREATE CONSTRAINT TRIGGER quotation_attachments_ai_deferred_snapshot
  AFTER INSERT ON public.quotation_attachments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.quotation_attachments_snapshot_deferred_capture();

CREATE CONSTRAINT TRIGGER quotation_attachments_au_deferred_snapshot
  AFTER UPDATE OF object_key, mime_type, file_size_bytes, uploaded_by, deleted_at
  ON public.quotation_attachments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.quotation_attachments_snapshot_deferred_capture();

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '045_quotation_attachments_snapshot is forward-only';
END
$$;
