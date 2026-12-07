-- Up Migration
-- QUO-07 chốt form R&D (2026-12-07):
-- 1. Bỏ hẳn biên bản phát triển (BM03 chỉ là tài liệu tham khảo của khách, phần mềm không lưu nội dung họp):
--    drop `quotation_development_minutes` và gỡ bảng này khỏi `audit.capture_row_change()`.
--    Dữ liệu R&D theo SKU nằm ở `quotation_line_items_rnd` và `quotation_line_items_rnd_print_plates` (không đổi).
--    Dữ liệu cũ trong payload biên bản bị bỏ cùng bảng (user đồng ý). audit_events cũ giữ nguyên.
-- 2. `quotation_cycle_attachments`: chu kỳ nào dùng đúng version file nào. App ghi khi R&D hoàn thành task chung
--    `qa_rnd_review` (cùng transaction): mọi file section `rnd` đang sống, version mới nhất trong
--    `quotation_attachments_snapshot` (045). INSERT-only; giữ mãi kể cả khi file sống bị xóa mềm hoặc thay.

DROP TABLE public.quotation_development_minutes;

DO $$
DECLARE
  def text;
BEGIN
  def := pg_get_functiondef('audit.capture_row_change()'::regprocedure);
  def := regexp_replace(def, E'\\n[ \\t]*''quotation_development_minutes'',\\r?', '', 'g');
  def := regexp_replace(def, E'\\n[ \\t]*WHEN ''quotation_development_minutes'' THEN ''quotation\\.development_minutes\\.(updated|deleted)''\\r?', '', 'g');
  def := regexp_replace(
    def,
    E'\\n[ \\t]*ELSIF TG_TABLE_NAME = ''quotation_development_minutes'' THEN\\r?\\n[ \\t]*semantic := ''quotation\\.development_minutes\\.updated'';\\r?',
    '',
    'g'
  );
  IF def LIKE '%quotation_development_minutes%' THEN
    RAISE EXCEPTION 'audit.capture_row_change vẫn còn tham chiếu quotation_development_minutes';
  END IF;
  EXECUTE def;
END
$$;

CREATE TABLE public.quotation_cycle_attachments (
  cycle_id uuid NOT NULL,
  quotation_code text NOT NULL,
  line_number integer NOT NULL,
  section public.attachment_section_enum NOT NULL,
  attachment text NOT NULL,
  version numeric(16, 0) NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by text,
  CONSTRAINT quotation_cycle_attachments_pkey
    PRIMARY KEY (cycle_id, quotation_code, line_number, section, attachment, version),
  CONSTRAINT quotation_cycle_attachments_cycle_fkey
    FOREIGN KEY (cycle_id) REFERENCES public.workflow_cycles (id) ON DELETE RESTRICT,
  CONSTRAINT quotation_cycle_attachments_snapshot_fkey
    FOREIGN KEY (quotation_code, line_number, section, attachment, version)
    REFERENCES public.quotation_attachments_snapshot (quotation_code, line_number, section, attachment, version)
    ON DELETE RESTRICT
);

CREATE INDEX quotation_cycle_attachments_quotation_code_idx
  ON public.quotation_cycle_attachments (quotation_code, cycle_id);

CREATE FUNCTION public.quotation_cycle_attachments_insert_only()
RETURNS trigger
LANGUAGE plpgsql
AS $cyc_att$
BEGIN
  RAISE EXCEPTION 'quotation_cycle_attachments is insert-only';
END;
$cyc_att$;

CREATE TRIGGER quotation_cycle_attachments_reject_mutation
  BEFORE UPDATE OR DELETE ON public.quotation_cycle_attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.quotation_cycle_attachments_insert_only();

COMMENT ON TABLE public.quotation_cycle_attachments IS
  'Version file dùng cho một chu kỳ (QUO-07): ghi khi R&D hoàn thành qa_rnd_review, section rnd. INSERT-only.';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '053_rnd_form_logic is forward-only';
END
$$;
