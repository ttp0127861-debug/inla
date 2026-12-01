-- Up Migration
-- Landing summary: order quantity unit + optional production volume on `quotation_line_items`.

ALTER TABLE public.quotation_line_items
  ADD COLUMN quantity_unit text NOT NULL DEFAULT '/đơn hàng',
  ADD COLUMN production_volume integer,
  ADD COLUMN production_volume_unit text;

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_quantity_unit_chk
    CHECK (quantity_unit IN ('/đơn hàng', '/tuần', '/tháng', '/quý')),
  ADD CONSTRAINT quotation_line_items_production_volume_chk
    CHECK (production_volume IS NULL OR production_volume > 0),
  ADD CONSTRAINT quotation_line_items_production_volume_unit_chk
    CHECK (
      production_volume_unit IS NULL
      OR production_volume_unit IN ('/đơn hàng', '/tháng', '/quý', '/năm')
    ),
  ADD CONSTRAINT quotation_line_items_production_volume_pair_chk
    CHECK (
      (production_volume IS NULL AND production_volume_unit IS NULL)
      OR (production_volume IS NOT NULL AND production_volume_unit IS NOT NULL)
    );

UPDATE public.quotation_line_items
SET quantity_unit = '/đơn hàng'
WHERE quantity_unit IS DISTINCT FROM '/đơn hàng';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '036_quotation_line_items_quantity_units is forward-only';
END
$$;