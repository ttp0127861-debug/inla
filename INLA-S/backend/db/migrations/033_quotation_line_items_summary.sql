-- Up Migration
-- Landing list/detail (collapsed line): denormalize summary SKU fields on `quotation_line_items`.
-- Optional header denormalization on `quotations` for 2-table GET (customer display names).

-- ---------------------------------------------------------------------------
-- 1. Line summary columns (source of truth for landing row; BM02 detail stays on child tables)
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_line_items
  ADD COLUMN fg_code text,
  ADD COLUMN quantity integer,
  ADD COLUMN inner_length_mm numeric(18, 2),
  ADD COLUMN inner_width_mm numeric(18, 2),
  ADD COLUMN inner_height_mm numeric(18, 2),
  ADD COLUMN outer_length_mm numeric(18, 2),
  ADD COLUMN outer_width_mm numeric(18, 2),
  ADD COLUMN outer_height_mm numeric(18, 2),
  ADD COLUMN layer_count integer;

UPDATE public.quotation_line_items li
SET
  fg_code = ps.fg_code,
  quantity = ps.quantity,
  inner_length_mm = ps.inner_length_mm,
  inner_width_mm = ps.inner_width_mm,
  inner_height_mm = ps.inner_height_mm,
  outer_length_mm = ps.outer_length_mm,
  outer_width_mm = ps.outer_width_mm,
  outer_height_mm = ps.outer_height_mm,
  layer_count = ps.layer_count
FROM public.quotation_line_sales_product_spec ps
WHERE li.quotation_code = ps.quotation_code
  AND li.line_number = ps.line_number;

DO $$
DECLARE
  v_orphan_lines bigint;
  v_orphan_specs bigint;
BEGIN
  SELECT count(*) INTO v_orphan_lines
  FROM public.quotation_line_items li
  LEFT JOIN public.quotation_line_sales_product_spec ps
    ON ps.quotation_code = li.quotation_code
   AND ps.line_number = li.line_number
  WHERE ps.quotation_code IS NULL;

  SELECT count(*) INTO v_orphan_specs
  FROM public.quotation_line_sales_product_spec ps
  LEFT JOIN public.quotation_line_items li
    ON li.quotation_code = ps.quotation_code
   AND li.line_number = ps.line_number
  WHERE li.quotation_code IS NULL;

  RAISE NOTICE
    '033: lines without product_spec = %; product_spec without line = %',
    v_orphan_lines,
    v_orphan_specs;

  IF v_orphan_lines > 0 THEN
    RAISE WARNING '033: % quotation_line_items row(s) missing quotation_line_sales_product_spec', v_orphan_lines;
  END IF;
END
$$;

-- quantity NOT NULL when every line was backfilled
DO $$
DECLARE
  v_null_qty bigint;
BEGIN
  SELECT count(*) INTO v_null_qty
  FROM public.quotation_line_items
  WHERE quantity IS NULL;

  IF v_null_qty = 0 THEN
    ALTER TABLE public.quotation_line_items
      ALTER COLUMN quantity SET NOT NULL;
  ELSE
    RAISE WARNING '033: quantity left nullable — % line(s) still NULL after backfill', v_null_qty;
  END IF;
END
$$;

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_quantity_chk
    CHECK (quantity IS NULL OR quantity > 0),
  ADD CONSTRAINT quotation_line_items_inner_length_chk
    CHECK (inner_length_mm IS NULL OR inner_length_mm > 0),
  ADD CONSTRAINT quotation_line_items_inner_width_chk
    CHECK (inner_width_mm IS NULL OR inner_width_mm > 0),
  ADD CONSTRAINT quotation_line_items_inner_height_chk
    CHECK (inner_height_mm IS NULL OR inner_height_mm > 0),
  ADD CONSTRAINT quotation_line_items_outer_length_chk
    CHECK (outer_length_mm IS NULL OR outer_length_mm > 0),
  ADD CONSTRAINT quotation_line_items_outer_width_chk
    CHECK (outer_width_mm IS NULL OR outer_width_mm > 0),
  ADD CONSTRAINT quotation_line_items_outer_height_chk
    CHECK (outer_height_mm IS NULL OR outer_height_mm > 0),
  ADD CONSTRAINT quotation_line_items_layer_count_chk
    CHECK (layer_count IS NULL OR layer_count > 0);

-- ---------------------------------------------------------------------------
-- 2. Quotation header display denormalization (landing tab Yêu cầu — avoid image joins)
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotations
  ADD COLUMN customer_code text,
  ADD COLUMN customer_name text,
  ADD COLUMN contact_full_name text;

UPDATE public.quotations q
SET
  customer_code = ci.code,
  customer_name = ci.name,
  contact_full_name = ct.full_name
FROM public.quotation_customer_images ci,
     public.quotation_contact_images ct
WHERE q.workflow_status <> 'draft'::public.workflow_status_enum
  AND q.customer_snapshot_id = ci.id
  AND q.contact_snapshot_id = ct.id;

UPDATE public.quotations q
SET
  customer_code = c.code,
  customer_name = c.name,
  contact_full_name = cc.full_name
FROM public.customers c,
     public.customer_contacts cc
WHERE q.workflow_status = 'draft'::public.workflow_status_enum
  AND q.customer_id = c.id
  AND q.contact_id = cc.id;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '033_quotation_line_items_summary is forward-only';
END
$$;