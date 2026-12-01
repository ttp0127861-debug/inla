-- Up Migration
-- quotation_line_items_sales: drop paper_structure_note; store up to 7 paper layers.
-- Filled columns must match quotation_line_items.layer_count (deferred constraint trigger).

ALTER TABLE public.quotation_line_items_sales
  ADD COLUMN paper_structure_1 text,
  ADD COLUMN paper_structure_2 text,
  ADD COLUMN paper_structure_3 text,
  ADD COLUMN paper_structure_4 text,
  ADD COLUMN paper_structure_5 text,
  ADD COLUMN paper_structure_6 text,
  ADD COLUMN paper_structure_7 text;

-- Demo quotations the user is testing: spread layer_count across 2..7.
UPDATE public.quotation_line_items li
SET layer_count = m.layers
FROM (
  VALUES
    ('BG-261125-039', 1, 2),
    ('BG-261125-039', 2, 3),
    ('BG-261125-039', 3, 4),
    ('BG-261125-041', 1, 5),
    ('BG-261125-041', 2, 6),
    ('BG-261125-041', 3, 7),
    ('BG-261125-045', 1, 2),
    ('BG-261125-045', 2, 5),
    ('BG-261125-045', 3, 7)
) AS m(quotation_code, line_number, layers)
WHERE li.quotation_code = m.quotation_code
  AND li.line_number = m.line_number;

UPDATE public.quotation_line_sales_product_spec ps
SET layer_count = li.layer_count
FROM public.quotation_line_items li
WHERE ps.quotation_code = li.quotation_code
  AND ps.line_number = li.line_number
  AND li.quotation_code IN ('BG-261125-039', 'BG-261125-041', 'BG-261125-045');

UPDATE public.quotation_line_items_sales s
SET
  paper_structure_1 = CASE WHEN li.layer_count >= 1 THEN 'Giấy lớp 1' ELSE NULL END,
  paper_structure_2 = CASE WHEN li.layer_count >= 2 THEN 'Giấy lớp 2' ELSE NULL END,
  paper_structure_3 = CASE WHEN li.layer_count >= 3 THEN 'Giấy lớp 3' ELSE NULL END,
  paper_structure_4 = CASE WHEN li.layer_count >= 4 THEN 'Giấy lớp 4' ELSE NULL END,
  paper_structure_5 = CASE WHEN li.layer_count >= 5 THEN 'Giấy lớp 5' ELSE NULL END,
  paper_structure_6 = CASE WHEN li.layer_count >= 6 THEN 'Giấy lớp 6' ELSE NULL END,
  paper_structure_7 = CASE WHEN li.layer_count >= 7 THEN 'Giấy lớp 7' ELSE NULL END
FROM public.quotation_line_items li
WHERE s.quotation_code = li.quotation_code
  AND s.line_number = li.line_number;

ALTER TABLE public.quotation_line_items_sales
  DROP COLUMN paper_structure_note;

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

  IF v_layers < 1 OR v_layers > 7 THEN
    RAISE EXCEPTION
      'layer_count must be between 1 and 7 when quotation_line_items_sales exists, got % (%:%)',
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

CREATE CONSTRAINT TRIGGER quotation_line_items_sales_paper_structure_chk
  AFTER INSERT OR UPDATE ON public.quotation_line_items_sales
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_quotation_line_sales_paper_structure();

CREATE CONSTRAINT TRIGGER quotation_line_items_paper_structure_chk
  AFTER UPDATE OF layer_count ON public.quotation_line_items
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_quotation_line_sales_paper_structure();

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
      li.layer_count BETWEEN 1 AND 7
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
    RAISE EXCEPTION '039 paper structure backfill left % invalid row(s)', v_bad;
  END IF;
END
$$;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '039_quotation_line_items_sales_paper_structure is forward-only';
END
$$;
