-- Up Migration
-- BM02 Sales UI: product description + production options on `quotation_line_items` (`2026-11-13`).

ALTER TABLE public.quotation_line_items
  ADD COLUMN box_category text,
  ADD COLUMN box_style text,
  ADD COLUMN moisture_resistance text NOT NULL DEFAULT 'Không chống thấm',
  ADD COLUMN moisture_resistance_tc integer,
  ADD COLUMN lamination_kind text NOT NULL DEFAULT 'Không cán màng',
  ADD COLUMN lamination_spec text,
  ADD COLUMN outer_coating text;

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_moisture_resistance_chk
    CHECK (
      moisture_resistance IN (
        'Không chống thấm',
        'Chống thấm mặt ngoài',
        'Chống thấm mặt trong',
        'Chống thấm 2 mặt'
      )
    ),
  ADD CONSTRAINT quotation_line_items_lamination_kind_chk
    CHECK (
      lamination_kind IN (
        'Không cán màng',
        'Cán màng mặt ngoài',
        'Cán màng mặt trong',
        'Cán màng 2 mặt'
      )
    ),
  ADD CONSTRAINT quotation_line_items_moisture_resistance_tc_chk
    CHECK (moisture_resistance_tc IS NULL OR moisture_resistance_tc > 0),
  ADD CONSTRAINT quotation_line_items_moisture_resistance_tc_none_chk
    CHECK (
      moisture_resistance <> 'Không chống thấm'
      OR moisture_resistance_tc IS NULL
    ),
  ADD CONSTRAINT quotation_line_items_lamination_spec_none_chk
    CHECK (lamination_kind <> 'Không cán màng' OR lamination_spec IS NULL);

UPDATE public.quotation_line_items
SET
  box_category = COALESCE(NULLIF(trim(box_category), ''), 'Thùng nắp đối khẩu'),
  box_style = COALESCE(NULLIF(trim(box_style), ''), 'Dán'),
  moisture_resistance = COALESCE(moisture_resistance, 'Không chống thấm'),
  lamination_kind = COALESCE(lamination_kind, 'Không cán màng'),
  print_color_count = COALESCE(print_color_count, 0),
  product_weight_g = COALESCE(product_weight_g, 12000),
  burst_with_driver_note = COALESCE(
    NULLIF(trim(burst_with_driver_note), ''),
    '14'
  ),
  compression_strength_note = COALESCE(
    NULLIF(trim(compression_strength_note), ''),
    '8'
  ),
  outer_coating = COALESCE(NULLIF(trim(outer_coating), ''), 'Không phủ ngoài');

UPDATE public.quotation_line_items
SET moisture_resistance_tc = NULL
WHERE moisture_resistance = 'Không chống thấm';

UPDATE public.quotation_line_items
SET lamination_spec = NULL
WHERE lamination_kind = 'Không cán màng';

UPDATE public.quotation_line_items
SET ink_coverage_band = NULL
WHERE COALESCE(print_color_count, 0) = 0;

UPDATE public.quotation_line_items
SET ink_coverage_band = 'le_30'::public.ink_coverage_band_enum
WHERE print_color_count > 0
  AND ink_coverage_band IS NULL;

UPDATE public.quotation_line_items
SET
  burst_with_driver_note = '14'
WHERE burst_with_driver_note IS NULL
   OR burst_with_driver_note !~ '^\d+(\.\d+)?$';

UPDATE public.quotation_line_items
SET
  compression_strength_note = '4000'
WHERE compression_strength_note IS NULL
   OR compression_strength_note !~ '^\d+(\.\d+)?$';

ALTER TABLE public.quotation_line_items
  DROP CONSTRAINT IF EXISTS quotation_line_items_print_color_count_chk;

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_print_color_count_chk
    CHECK (
      print_color_count IS NULL
      OR (print_color_count >= 0 AND print_color_count <= 7)
    ),
  ADD CONSTRAINT quotation_line_items_ink_coverage_no_print_chk
    CHECK (NOT (COALESCE(print_color_count, 0) = 0 AND ink_coverage_band IS NOT NULL)),
  ADD CONSTRAINT quotation_line_items_burst_with_driver_note_fmt_chk
    CHECK (
      burst_with_driver_note IS NULL
      OR burst_with_driver_note ~ '^\d+(\.\d+)?$'
    ),
  ADD CONSTRAINT quotation_line_items_compression_strength_note_fmt_chk
    CHECK (
      compression_strength_note IS NULL
      OR compression_strength_note ~ '^\d+(\.\d+)?$'
    );

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '023_bm02_line_production_and_product_desc is forward-only';
END
$$;
