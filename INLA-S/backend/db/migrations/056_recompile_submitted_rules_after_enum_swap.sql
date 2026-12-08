-- Up Migration
-- After `055` swapped `workflow_status_enum` (new type OID), PL/pgSQL functions already compiled in a
-- long-lived backend keep the old OID for variables declared with that type and fail with
-- "cache lookup failed for type …". Neon's pooler reuses backends, so every pooled session (Lambda, seeds)
-- hits it in `assert_quotation_submitted_rules` (`v_status public.workflow_status_enum`).
-- CREATE OR REPLACE with the unchanged body updates the pg_proc row, which makes every session recompile it.
-- No behaviour change. Forward-only.

CREATE OR REPLACE FUNCTION public.assert_quotation_submitted_rules(p_code text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_status public.workflow_status_enum;
  r public.quotation_line_items%ROWTYPE;
  s public.quotation_line_items_sales%ROWTYPE;
  n public.quotation_line_items_rnd%ROWTYPE;
  d public.quotation_sales_data%ROWTYPE;
  v_vals text[];
  i integer;
  v_present boolean;
BEGIN
  SELECT q.workflow_status
  INTO v_status
  FROM public.quotations q
  WHERE q.quotation_code = p_code;

  IF NOT FOUND OR v_status = 'draft' THEN
    RETURN;
  END IF;

  FOR r IN
    SELECT *
    FROM public.quotation_line_items
    WHERE quotation_code = p_code
    ORDER BY line_number
  LOOP
    IF r.item_name IS NULL OR btrim(r.item_name) = '' THEN
      RAISE EXCEPTION
        'item_name is required when the quotation is not draft (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.flute_type IS NULL OR btrim(r.flute_type) = '' THEN
      RAISE EXCEPTION
        'flute_type is required when the quotation is not draft (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.quantity IS NULL OR r.quantity <= 0 THEN
      RAISE EXCEPTION
        'quantity must be > 0 when the quotation is not draft (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.quantity_unit IS NULL
      OR r.quantity_unit NOT IN ('/đơn hàng', '/tuần', '/tháng', '/quý') THEN
      RAISE EXCEPTION
        'quantity_unit is invalid when the quotation is not draft (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.inner_length_mm IS NOT NULL AND r.inner_length_mm <= 0
      OR r.inner_width_mm IS NOT NULL AND r.inner_width_mm <= 0
      OR r.inner_height_mm IS NOT NULL AND r.inner_height_mm <= 0
      OR r.outer_length_mm IS NOT NULL AND r.outer_length_mm <= 0
      OR r.outer_width_mm IS NOT NULL AND r.outer_width_mm <= 0
      OR r.outer_height_mm IS NOT NULL AND r.outer_height_mm <= 0 THEN
      RAISE EXCEPTION
        'dimensions must be > 0 when set and the quotation is not draft (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.layer_count IS NOT NULL AND r.layer_count NOT IN (2, 3, 5, 7) THEN
      RAISE EXCEPTION
        'layer_count must be 2, 3, 5, or 7 when the quotation is not draft (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.layer_count IS NOT NULL AND NOT (
      (r.layer_count IN (2, 3) AND r.flute_type IN ('T', 'E', 'B', 'C', 'A'))
      OR (r.layer_count = 5 AND r.flute_type IN ('BT', 'BE', 'BC', 'AB'))
      OR (r.layer_count = 7 AND r.flute_type IN ('CTE', 'CBE', 'ATE', 'ABE'))
    ) THEN
      RAISE EXCEPTION
        'flute_type % does not match layer_count % (%:%)',
        r.flute_type, r.layer_count, p_code, r.line_number;
    END IF;

    IF r.production_volume IS NOT NULL AND r.production_volume <= 0 THEN
      RAISE EXCEPTION
        'production_volume must be > 0 when set (%:%)',
        p_code, r.line_number;
    END IF;

    IF (r.production_volume IS NULL) <> (r.production_volume_unit IS NULL) THEN
      RAISE EXCEPTION
        'production_volume and production_volume_unit must both be set or both be null (%:%)',
        p_code, r.line_number;
    END IF;

    IF r.production_volume_unit IS NOT NULL
      AND r.production_volume_unit NOT IN ('/đơn hàng', '/tháng', '/quý', '/năm') THEN
      RAISE EXCEPTION
        'production_volume_unit is invalid (%:%)',
        p_code, r.line_number;
    END IF;

    SELECT *
    INTO s
    FROM public.quotation_line_items_sales
    WHERE quotation_code = r.quotation_code
      AND line_number = r.line_number;

    IF FOUND THEN
      IF s.product_weight_g IS NOT NULL AND s.product_weight_g <= 0 THEN
        RAISE EXCEPTION 'product_weight_g must be > 0 when set (%:%)', p_code, r.line_number;
      END IF;

      IF s.burst_with_driver_note IS NOT NULL
        AND s.burst_with_driver_note !~ '^\d+(\.\d+)?$' THEN
        RAISE EXCEPTION 'burst_with_driver_note format is invalid (%:%)', p_code, r.line_number;
      END IF;

      IF s.compression_strength_note IS NOT NULL
        AND s.compression_strength_note !~ '^\d+(\.\d+)?$' THEN
        RAISE EXCEPTION 'compression_strength_note format is invalid (%:%)', p_code, r.line_number;
      END IF;

      IF s.print_color_count IS NOT NULL
        AND (s.print_color_count < 0 OR s.print_color_count > 7) THEN
        RAISE EXCEPTION 'print_color_count must be between 0 and 7 (%:%)', p_code, r.line_number;
      END IF;

      IF COALESCE(s.print_color_count, 0) = 0 AND s.ink_coverage_band IS NOT NULL THEN
        RAISE EXCEPTION
          'ink_coverage_band must be null when print_color_count is 0 (%:%)',
          p_code, r.line_number;
      END IF;

      IF s.moisture_resistance IS NULL
        OR s.moisture_resistance NOT IN (
          'Không chống thấm',
          'Chống thấm mặt ngoài',
          'Chống thấm mặt trong',
          'Chống thấm 2 mặt'
        ) THEN
        RAISE EXCEPTION 'moisture_resistance is invalid (%:%)', p_code, r.line_number;
      END IF;

      IF s.moisture_resistance_tc IS NOT NULL AND s.moisture_resistance_tc <= 0 THEN
        RAISE EXCEPTION 'moisture_resistance_tc must be > 0 when set (%:%)', p_code, r.line_number;
      END IF;

      IF s.moisture_resistance = 'Không chống thấm' AND s.moisture_resistance_tc IS NOT NULL THEN
        RAISE EXCEPTION
          'moisture_resistance_tc must be null when moisture_resistance is Không chống thấm (%:%)',
          p_code, r.line_number;
      END IF;

      IF s.lamination_kind IS NULL
        OR s.lamination_kind NOT IN (
          'Không cán màng',
          'Cán màng mặt ngoài',
          'Cán màng mặt trong',
          'Cán màng 2 mặt'
        ) THEN
        RAISE EXCEPTION 'lamination_kind is invalid (%:%)', p_code, r.line_number;
      END IF;

      IF s.lamination_kind = 'Không cán màng' AND s.lamination_spec IS NOT NULL THEN
        RAISE EXCEPTION
          'lamination_spec must be null when lamination_kind is Không cán màng (%:%)',
          p_code, r.line_number;
      END IF;

      IF s.units_per_bundle IS NOT NULL AND s.units_per_bundle <= 0 THEN
        RAISE EXCEPTION 'units_per_bundle must be > 0 when set (%:%)', p_code, r.line_number;
      END IF;

      IF s.bundles_per_pallet IS NOT NULL AND s.bundles_per_pallet <= 0 THEN
        RAISE EXCEPTION 'bundles_per_pallet must be > 0 when set (%:%)', p_code, r.line_number;
      END IF;

      v_vals := ARRAY[
        s.paper_structure_1,
        s.paper_structure_2,
        s.paper_structure_3,
        s.paper_structure_4,
        s.paper_structure_5,
        s.paper_structure_6,
        s.paper_structure_7
      ];

      IF r.layer_count IS NULL THEN
        FOR i IN 1..7 LOOP
          IF nullif(btrim(coalesce(v_vals[i], '')), '') IS NOT NULL THEN
            RAISE EXCEPTION
              'paper_structure_% must be null when layer_count is null (%:%)',
              i, p_code, r.line_number;
          END IF;
        END LOOP;
      ELSIF r.layer_count NOT IN (2, 3, 5, 7) THEN
        RAISE EXCEPTION
          'layer_count must be 2, 3, 5, or 7 when quotation_line_items_sales exists, got % (%:%)',
          r.layer_count, p_code, r.line_number;
      ELSE
        FOR i IN 1..7 LOOP
          v_present := nullif(btrim(coalesce(v_vals[i], '')), '') IS NOT NULL;
          IF i <= r.layer_count AND NOT v_present THEN
            RAISE EXCEPTION
              'paper_structure_% is required when layer_count = % (%:%)',
              i, r.layer_count, p_code, r.line_number;
          END IF;
          IF i > r.layer_count AND v_present THEN
            RAISE EXCEPTION
              'paper_structure_% must be null when layer_count = % (%:%)',
              i, r.layer_count, p_code, r.line_number;
          END IF;
        END LOOP;
      END IF;
    END IF;
  END LOOP;

  FOR n IN
    SELECT *
    FROM public.quotation_line_items_rnd
    WHERE quotation_code = p_code
  LOOP
    IF n.pallet_cartons_per_layer IS NOT NULL
      AND (n.pallet_cartons_per_layer < 10 OR n.pallet_cartons_per_layer > 16) THEN
      RAISE EXCEPTION
        'pallet_cartons_per_layer must be between 10 and 16 when set (%:%)',
        p_code, n.line_number;
    END IF;

    IF n.pallet_layers IS NOT NULL
      AND (n.pallet_layers < 4 OR n.pallet_layers > 7) THEN
      RAISE EXCEPTION
        'pallet_layers must be between 4 and 7 when set (%:%)',
        p_code, n.line_number;
    END IF;

    IF n.pallet_wrap_rounds IS NULL
      OR n.pallet_wrap_rounds < 0
      OR n.pallet_wrap_rounds > 10 THEN
      RAISE EXCEPTION
        'pallet_wrap_rounds must be between 0 and 10 when the quotation is not draft (%:%)',
        p_code, n.line_number;
    END IF;
  END LOOP;

  FOR d IN
    SELECT *
    FROM public.quotation_sales_data
    WHERE quotation_code = p_code
  LOOP
    IF d.layer_count IS NOT NULL AND NOT (
      (d.layer_count IN (2, 3) AND d.flute_type IN ('T', 'E', 'B', 'C', 'A'))
      OR (d.layer_count = 5 AND d.flute_type IN ('BT', 'BE', 'BC', 'AB'))
      OR (d.layer_count = 7 AND d.flute_type IN ('CTE', 'CBE', 'ATE', 'ABE'))
    ) THEN
      RAISE EXCEPTION
        'quotation_sales_data flute_type % does not match layer_count % (% cycle %)',
        d.flute_type, d.layer_count, p_code, d.workflow_cycle_id;
    END IF;
  END LOOP;
END;
$function$;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '056_recompile_submitted_rules_after_enum_swap is forward-only';
END
$$;
