-- Up Migration
-- Force line layer_count to 2, 3, 5, or 7.
-- flute_type on the line header must match that layer count.
-- product_spec.layer_count stays in the same set and must equal the header.
-- Cycle-level quotation_sales_data keeps the same pair rule when layer_count is set.

-- ---------------------------------------------------------------------------
-- 1. Paper-structure prefix: only 2 / 3 / 5 / 7 (NULL still means all seven null)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_quotation_line_sales_paper_structure()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_code text;
  v_line integer;
  v_layers integer;
  v_vals text[];
  i integer;
  v_present boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  v_code := NEW.quotation_code;
  v_line := NEW.line_number;

  SELECT li.layer_count
  INTO v_layers
  FROM public.quotation_line_items li
  WHERE li.quotation_code = v_code
    AND li.line_number = v_line;

  SELECT ARRAY[
    s.paper_structure_1,
    s.paper_structure_2,
    s.paper_structure_3,
    s.paper_structure_4,
    s.paper_structure_5,
    s.paper_structure_6,
    s.paper_structure_7
  ]
  INTO v_vals
  FROM public.quotation_line_items_sales s
  WHERE s.quotation_code = v_code
    AND s.line_number = v_line;

  IF v_vals IS NULL THEN
    RETURN NEW;
  END IF;

  IF v_layers IS NULL THEN
    FOR i IN 1..7 LOOP
      IF nullif(btrim(coalesce(v_vals[i], '')), '') IS NOT NULL THEN
        RAISE EXCEPTION
          'paper_structure_% must be null when layer_count is null (%:%)',
          i, v_code, v_line;
      END IF;
    END LOOP;
    RETURN NEW;
  END IF;

  IF v_layers NOT IN (2, 3, 5, 7) THEN
    RAISE EXCEPTION
      'layer_count must be 2, 3, 5, or 7 when quotation_line_items_sales exists, got % (%:%)',
      v_layers, v_code, v_line;
  END IF;

  FOR i IN 1..7 LOOP
    v_present := nullif(btrim(coalesce(v_vals[i], '')), '') IS NOT NULL;
    IF i <= v_layers AND NOT v_present THEN
      RAISE EXCEPTION
        'paper_structure_% is required when layer_count = % (%:%)',
        i, v_layers, v_code, v_line;
    END IF;
    IF i > v_layers AND v_present THEN
      RAISE EXCEPTION
        'paper_structure_% must be null when layer_count = % (%:%)',
        i, v_layers, v_code, v_line;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. Remap existing rows so the new CHECKs can be added
--    1 → 2, 4 → 3, 6 → 5, anything else outside the set → nearest closed wall
--    Deferred paper triggers cannot stay pending across ALTER TABLE.
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_line_items
  DISABLE TRIGGER quotation_line_items_paper_structure_chk;
ALTER TABLE public.quotation_line_items_sales
  DISABLE TRIGGER quotation_line_items_sales_paper_structure_chk;
UPDATE public.quotation_line_items AS li
SET
  layer_count = mapped.new_layers,
  flute_type = mapped.new_flute
FROM (
  SELECT
    src.quotation_code,
    src.line_number,
    src.new_layers,
    CASE
      WHEN src.new_layers IS NULL THEN src.flute
      WHEN src.new_layers IN (2, 3) AND src.flute IN ('T', 'E', 'B', 'C', 'A') THEN src.flute
      WHEN src.new_layers IN (2, 3) THEN 'B'
      WHEN src.new_layers = 5 AND src.flute IN ('BT', 'BE', 'BC', 'AB') THEN src.flute
      WHEN src.new_layers = 5 THEN 'BC'
      WHEN src.new_layers = 7 AND src.flute IN ('CTE', 'CBE', 'ATE', 'ABE') THEN src.flute
      WHEN src.new_layers = 7 THEN 'CTE'
      ELSE src.flute
    END AS new_flute
  FROM (
    SELECT
      quotation_code,
      line_number,
      CASE
        WHEN layer_count IS NULL THEN NULL
        WHEN layer_count IN (2, 3, 5, 7) THEN layer_count
        WHEN layer_count <= 2 THEN 2
        WHEN layer_count = 4 THEN 3
        WHEN layer_count = 6 THEN 5
        WHEN layer_count < 5 THEN 3
        WHEN layer_count < 7 THEN 5
        ELSE 7
      END AS new_layers,
      upper(btrim(flute_type)) AS flute
    FROM public.quotation_line_items
  ) AS src
) AS mapped
WHERE li.quotation_code = mapped.quotation_code
  AND li.line_number = mapped.line_number
  AND (
    li.layer_count IS DISTINCT FROM mapped.new_layers
    OR li.flute_type IS DISTINCT FROM mapped.new_flute
  );

UPDATE public.quotation_line_sales_product_spec AS ps
SET layer_count = li.layer_count
FROM public.quotation_line_items AS li
WHERE ps.quotation_code = li.quotation_code
  AND ps.line_number = li.line_number
  AND ps.layer_count IS DISTINCT FROM li.layer_count;

UPDATE public.quotation_line_items_sales AS s
SET
  paper_structure_1 = CASE
    WHEN li.layer_count IS NULL THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_1), ''), 'Mặt Kraft 150 gsm')
  END,
  paper_structure_2 = CASE
    WHEN li.layer_count IS NULL OR li.layer_count < 2 THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_2), ''), 'Sóng B 115 gsm')
  END,
  paper_structure_3 = CASE
    WHEN li.layer_count IS NULL OR li.layer_count < 3 THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_3), ''), 'Lót Test 135 gsm')
  END,
  paper_structure_4 = CASE
    WHEN li.layer_count IS NULL OR li.layer_count < 4 THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_4), ''), 'Giữa Test 135 gsm')
  END,
  paper_structure_5 = CASE
    WHEN li.layer_count IS NULL OR li.layer_count < 5 THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_5), ''), 'Lót Test 135 gsm')
  END,
  paper_structure_6 = CASE
    WHEN li.layer_count IS NULL OR li.layer_count < 6 THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_6), ''), 'Sóng E 115 gsm')
  END,
  paper_structure_7 = CASE
    WHEN li.layer_count IS NULL OR li.layer_count < 7 THEN NULL
    ELSE COALESCE(NULLIF(btrim(s.paper_structure_7), ''), 'Lót Kraft 150 gsm')
  END
FROM public.quotation_line_items AS li
WHERE s.quotation_code = li.quotation_code
  AND s.line_number = li.line_number;

UPDATE public.quotation_sales_data AS sd
SET
  layer_count = mapped.new_layers,
  flute_type = mapped.new_flute
FROM (
  SELECT
    src.workflow_cycle_id,
    src.new_layers,
    CASE
      WHEN src.new_layers IS NULL THEN src.flute
      WHEN src.new_layers IN (2, 3) AND src.flute IN ('T', 'E', 'B', 'C', 'A') THEN src.flute
      WHEN src.new_layers IN (2, 3) THEN 'B'
      WHEN src.new_layers = 5 AND src.flute IN ('BT', 'BE', 'BC', 'AB') THEN src.flute
      WHEN src.new_layers = 5 THEN 'BC'
      WHEN src.new_layers = 7 AND src.flute IN ('CTE', 'CBE', 'ATE', 'ABE') THEN src.flute
      WHEN src.new_layers = 7 THEN 'CTE'
      ELSE src.flute
    END AS new_flute
  FROM (
    SELECT
      workflow_cycle_id,
      CASE
        WHEN layer_count IS NULL THEN NULL
        WHEN layer_count IN (2, 3, 5, 7) THEN layer_count
        WHEN layer_count <= 2 THEN 2
        WHEN layer_count = 4 THEN 3
        WHEN layer_count = 6 THEN 5
        WHEN layer_count < 5 THEN 3
        WHEN layer_count < 7 THEN 5
        ELSE 7
      END AS new_layers,
      NULLIF(upper(btrim(flute_type)), '') AS flute
    FROM public.quotation_sales_data
  ) AS src
) AS mapped
WHERE sd.workflow_cycle_id = mapped.workflow_cycle_id
  AND (
    sd.layer_count IS DISTINCT FROM mapped.new_layers
    OR sd.flute_type IS DISTINCT FROM mapped.new_flute
  );

ALTER TABLE public.quotation_line_items
  ENABLE TRIGGER quotation_line_items_paper_structure_chk;
ALTER TABLE public.quotation_line_items_sales
  ENABLE TRIGGER quotation_line_items_sales_paper_structure_chk;

-- ---------------------------------------------------------------------------
-- 3. CHECKs
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_line_items
  DROP CONSTRAINT quotation_line_items_layer_count_chk;

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_layer_count_chk
    CHECK (layer_count IS NULL OR layer_count IN (2, 3, 5, 7)),
  ADD CONSTRAINT quotation_line_items_flute_for_layers_chk
    CHECK (
      layer_count IS NULL
      OR (layer_count IN (2, 3) AND flute_type IN ('T', 'E', 'B', 'C', 'A'))
      OR (layer_count = 5 AND flute_type IN ('BT', 'BE', 'BC', 'AB'))
      OR (layer_count = 7 AND flute_type IN ('CTE', 'CBE', 'ATE', 'ABE'))
    );

ALTER TABLE public.quotation_line_sales_product_spec
  DROP CONSTRAINT quotation_line_sales_product_spec_layer_count_chk;

ALTER TABLE public.quotation_line_sales_product_spec
  ADD CONSTRAINT quotation_line_sales_product_spec_layer_count_chk
    CHECK (layer_count IS NULL OR layer_count IN (2, 3, 5, 7));

ALTER TABLE public.quotation_sales_data
  DROP CONSTRAINT IF EXISTS quotation_sales_data_layer_flute_chk;

ALTER TABLE public.quotation_sales_data
  ADD CONSTRAINT quotation_sales_data_layer_flute_chk
    CHECK (
      layer_count IS NULL
      OR (layer_count IN (2, 3) AND flute_type IN ('T', 'E', 'B', 'C', 'A'))
      OR (layer_count = 5 AND flute_type IN ('BT', 'BE', 'BC', 'AB'))
      OR (layer_count = 7 AND flute_type IN ('CTE', 'CBE', 'ATE', 'ABE'))
    );

-- ---------------------------------------------------------------------------
-- 4. Header layer_count and product_spec.layer_count must match
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_quotation_line_layer_count_match()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_code text;
  v_line integer;
  v_header integer;
  v_spec integer;
  v_has_spec boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  v_code := NEW.quotation_code;
  v_line := NEW.line_number;

  SELECT li.layer_count
  INTO v_header
  FROM public.quotation_line_items li
  WHERE li.quotation_code = v_code
    AND li.line_number = v_line;

  SELECT ps.layer_count IS NOT NULL OR ps.quotation_code IS NOT NULL, ps.layer_count
  INTO v_has_spec, v_spec
  FROM public.quotation_line_sales_product_spec ps
  WHERE ps.quotation_code = v_code
    AND ps.line_number = v_line;

  IF NOT COALESCE(v_has_spec, false) THEN
    RETURN NEW;
  END IF;

  IF v_header IS DISTINCT FROM v_spec THEN
    RAISE EXCEPTION
      'quotation_line_sales_product_spec.layer_count (%) must equal quotation_line_items.layer_count (%) (%:%)',
      v_spec, v_header, v_code, v_line;
  END IF;

  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER quotation_line_items_layer_count_match_chk
  AFTER INSERT OR UPDATE OF layer_count ON public.quotation_line_items
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_quotation_line_layer_count_match();

CREATE CONSTRAINT TRIGGER quotation_line_sales_product_spec_layer_count_match_chk
  AFTER INSERT OR UPDATE OF layer_count ON public.quotation_line_sales_product_spec
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_quotation_line_layer_count_match();

DO $$
DECLARE
  v_bad integer;
BEGIN
  SELECT count(*) INTO v_bad
  FROM public.quotation_line_items_sales s
  JOIN public.quotation_line_items li
    ON li.quotation_code = s.quotation_code
   AND li.line_number = s.line_number
  WHERE NOT (
    (
      li.layer_count IS NULL
      AND s.paper_structure_1 IS NULL
      AND s.paper_structure_2 IS NULL
      AND s.paper_structure_3 IS NULL
      AND s.paper_structure_4 IS NULL
      AND s.paper_structure_5 IS NULL
      AND s.paper_structure_6 IS NULL
      AND s.paper_structure_7 IS NULL
    )
    OR (
      li.layer_count IN (2, 3, 5, 7)
      AND ((li.layer_count >= 1) = (nullif(btrim(s.paper_structure_1), '') IS NOT NULL))
      AND ((li.layer_count >= 2) = (nullif(btrim(s.paper_structure_2), '') IS NOT NULL))
      AND ((li.layer_count >= 3) = (nullif(btrim(s.paper_structure_3), '') IS NOT NULL))
      AND ((li.layer_count >= 4) = (nullif(btrim(s.paper_structure_4), '') IS NOT NULL))
      AND ((li.layer_count >= 5) = (nullif(btrim(s.paper_structure_5), '') IS NOT NULL))
      AND ((li.layer_count >= 6) = (nullif(btrim(s.paper_structure_6), '') IS NOT NULL))
      AND ((li.layer_count >= 7) = (nullif(btrim(s.paper_structure_7), '') IS NOT NULL))
    )
  );

  IF v_bad > 0 THEN
    RAISE EXCEPTION '040 paper structure backfill left % invalid row(s)', v_bad;
  END IF;

  SELECT count(*) INTO v_bad
  FROM public.quotation_line_items li
  JOIN public.quotation_line_sales_product_spec ps
    ON ps.quotation_code = li.quotation_code
   AND ps.line_number = li.line_number
  WHERE li.layer_count IS DISTINCT FROM ps.layer_count;

  IF v_bad > 0 THEN
    RAISE EXCEPTION '040 layer_count mismatch between header and product_spec: % row(s)', v_bad;
  END IF;
END
$$;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '040_line_layer_count_flute_rules is forward-only';
END
$$;
