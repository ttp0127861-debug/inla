-- Up Migration
-- Thống nhất tên: bản chụp khách / liên hệ / báo giá nguồn khi submit hoặc clone dùng hậu tố `_snapshot`
-- như các bảng lịch sử khác (`customers_snapshot`, `quotations_snapshot`, `quotation_attachments_snapshot`).
--   quotation_customer_images → quotation_customer_snapshot
--   quotation_contact_images  → quotation_contact_snapshot
--   quotation_source_images   → quotation_source_snapshot
-- Không view, hàm hay trigger nào tham chiếu ba bảng này (đã kiểm trên DB dev). FK từ `quotations`
-- (`customer_snapshot_id`, `contact_snapshot_id`, `cloned_from_snapshot_id`) đi theo bảng khi đổi tên.
--
-- Bỏ bảng cũ `quotation_customer_snapshots` (migration 010): code submit không ghi vào bảng này từ khi có
-- bản chụp ở `030`, chỉ seed dev ghi. Giữ lại thì có hai bảng tên gần giống nhau cho cùng một việc.
-- Gỡ luôn bảng này khỏi hàm audit `audit.capture_row_change` (3 dòng trong danh sách bảng).

DROP TABLE public.quotation_customer_snapshots;

DO $$
DECLARE
  def text;
BEGIN
  def := pg_get_functiondef('audit.capture_row_change()'::regprocedure);
  def := regexp_replace(def, E'\\n[ \\t]*''quotation_customer_snapshots'',\\r?', '', 'g');
  def := regexp_replace(def, E'\\n[ \\t]*WHEN ''quotation_customer_snapshots'' THEN ''quotation\\.snapshot\\.recorded''\\r?', '', 'g');
  IF def LIKE '%quotation_customer_snapshots%' THEN
    RAISE EXCEPTION 'audit.capture_row_change vẫn còn tham chiếu quotation_customer_snapshots';
  END IF;
  EXECUTE def;
END
$$;

-- Đổi tên bảng và mọi constraint mang tiền tố tên cũ (pkey kéo theo index; CHECK; NOT NULL có tên ở Postgres 18).
DO $$
DECLARE
  pair text[];
  c record;
BEGIN
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ARRAY['quotation_customer_images', 'quotation_customer_snapshot'],
    ARRAY['quotation_contact_images', 'quotation_contact_snapshot'],
    ARRAY['quotation_source_images', 'quotation_source_snapshot']
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I RENAME TO %I', pair[1], pair[2]);
    FOR c IN
      SELECT conname FROM pg_constraint
      WHERE conrelid = format('public.%I', pair[2])::regclass AND starts_with(conname, pair[1] || '_')
    LOOP
      EXECUTE format(
        'ALTER TABLE public.%I RENAME CONSTRAINT %I TO %I',
        pair[2], c.conname, pair[2] || substr(c.conname, length(pair[1]) + 1)
      );
    END LOOP;
  END LOOP;
END
$$;

-- Down Migration
DO $$
BEGIN
  RAISE EXCEPTION '050_quotation_header_snapshot_naming is forward-only';
END
$$;
