-- Up Migration
-- Landing line summary: rename `fg_code` → `code` on line header (`033`).

ALTER TABLE public.quotation_line_items
  RENAME COLUMN fg_code TO code;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '034_quotation_line_items_code is forward-only';
END
$$;