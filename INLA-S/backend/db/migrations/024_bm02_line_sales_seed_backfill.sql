-- Up Migration
-- Dev/data fix: every `quotation_line_items` row satisfies `validateSalesLineRow` (BM02 Sales submit).

-- 1) Legacy inner mirror
UPDATE public.quotation_line_items
SET
  inner_length_mm = COALESCE(inner_length_mm, length_mm),
  inner_width_mm = COALESCE(inner_width_mm, width_mm),
  inner_height_mm = COALESCE(inner_height_mm, height_mm)
WHERE inner_length_mm IS NULL
   OR inner_width_mm IS NULL
   OR inner_height_mm IS NULL;

-- 2) Outer pad when inner full but <2 outer sides (seed pattern outerPad = 4)
UPDATE public.quotation_line_items
SET
  outer_length_mm = COALESCE(NULLIF(outer_length_mm, 0), inner_length_mm + 4),
  outer_width_mm = COALESCE(NULLIF(outer_width_mm, 0), inner_width_mm + 4),
  outer_height_mm = COALESCE(NULLIF(outer_height_mm, 0), inner_height_mm + 4)
WHERE inner_length_mm > 0
  AND inner_width_mm > 0
  AND inner_height_mm > 0
  AND (
    (CASE WHEN outer_length_mm > 0 THEN 1 ELSE 0 END)
    + (CASE WHEN outer_width_mm > 0 THEN 1 ELSE 0 END)
    + (CASE WHEN outer_height_mm > 0 THEN 1 ELSE 0 END)
  ) < 2;

-- 3) Box category / style / product desc
UPDATE public.quotation_line_items
SET box_category = (
  ARRAY[
    'Thùng carton nắp gập (RSC)',
    'Thùng nắp đối khẩu',
    'Thùng nắp gài (tuck end)',
    'Thùng carton sóng B',
    'Thùng carton sóng C',
    'Thùng carton sóng E',
    'Thùng nguyên khối (FOL)',
    'Thùng bế (die-cut)',
    'Thùng ngăn chia',
    'Thùng carton chống ẩm'
  ]
)[1 + ((line_number - 1) % 10)]
WHERE trim(coalesce(box_category, '')) = '';

UPDATE public.quotation_line_items
SET box_style = 'Dán'
WHERE trim(coalesce(box_style, '')) = '';

UPDATE public.quotation_line_items
SET paper_structure_note = COALESCE(
  NULLIF(trim(paper_structure_note), ''),
  'Kraft/Test BC — dev backfill'
)
WHERE trim(coalesce(paper_structure_note, '')) = '';

UPDATE public.quotation_line_items
SET outer_coating = COALESCE(
  NULLIF(trim(outer_coating), ''),
  'Không phủ ngoài'
)
WHERE trim(coalesce(outer_coating, '')) = '';

-- 4) Core numeric / notes
UPDATE public.quotation_line_items
SET
  product_weight_g = COALESCE(NULLIF(product_weight_g, 0), 12000),
  layer_count = COALESCE(NULLIF(layer_count, 0), 3),
  print_color_count = COALESCE(print_color_count, 0),
  burst_with_driver_note = COALESCE(
    NULLIF(trim(burst_with_driver_note), ''),
    '14'
  ),
  compression_strength_note = COALESCE(
    NULLIF(trim(compression_strength_note), ''),
    '4000'
  );

UPDATE public.quotation_line_items
SET burst_with_driver_note = '14'
WHERE burst_with_driver_note IS NULL
   OR burst_with_driver_note !~ '^\d+(\.\d+)?$';

UPDATE public.quotation_line_items
SET compression_strength_note = '4000'
WHERE compression_strength_note IS NULL
   OR compression_strength_note !~ '^\d+(\.\d+)?$';

-- 5) Print / ink
UPDATE public.quotation_line_items
SET ink_coverage_band = NULL
WHERE COALESCE(print_color_count, 0) = 0;

UPDATE public.quotation_line_items
SET ink_coverage_band = 'le_30'::public.ink_coverage_band_enum
WHERE print_color_count > 0
  AND ink_coverage_band IS NULL;

-- 6) Moisture / lamination defaults + TC discipline
UPDATE public.quotation_line_items
SET moisture_resistance = COALESCE(moisture_resistance, 'Không chống thấm'),
    lamination_kind = COALESCE(lamination_kind, 'Không cán màng');

UPDATE public.quotation_line_items
SET moisture_resistance_tc = NULL
WHERE moisture_resistance = 'Không chống thấm';

UPDATE public.quotation_line_items
SET moisture_resistance_tc = 120
WHERE moisture_resistance <> 'Không chống thấm'
  AND (moisture_resistance_tc IS NULL OR moisture_resistance_tc <= 0);

UPDATE public.quotation_line_items
SET lamination_spec = NULL
WHERE lamination_kind = 'Không cán màng';

UPDATE public.quotation_line_items
SET lamination_spec = 'TC dev backfill'
WHERE lamination_kind <> 'Không cán màng'
  AND trim(coalesce(lamination_spec, '')) = '';

-- 7) Per-line delivery
UPDATE public.quotation_line_items li
SET delivery_location = COALESCE(
  NULLIF(trim(li.delivery_location), ''),
  (
    SELECT NULLIF(trim(sd.delivery_location), '')
    FROM public.quotation_sales_data sd
    WHERE sd.workflow_cycle_id = li.workflow_cycle_id
    LIMIT 1
  ),
  'Kho khách hàng — TP.HCM'
)
WHERE trim(coalesce(li.delivery_location, '')) = '';

-- 8) Pallet mutex
UPDATE public.quotation_line_items
SET pallet_stack_unstrapped = false
WHERE pallet_stack_strapped IS TRUE
  AND pallet_stack_unstrapped IS TRUE;

-- Verification (run after migrate on dev):
-- SELECT line_number, box_category, box_style, delivery_location
-- FROM quotation_line_items
-- WHERE trim(coalesce(box_category,'')) = ''
--    OR trim(coalesce(box_style,'')) = ''
--    OR trim(coalesce(delivery_location,'')) = '';
-- -- expect 0 rows

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '024_bm02_line_sales_seed_backfill is forward-only';
END
$$;
