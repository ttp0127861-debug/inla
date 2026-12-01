-- Up Migration
-- Per-line R&D pallet stacking: cartons/layer, layers, wrap rounds on quotation_line_items_rnd.

ALTER TABLE public.quotation_line_items_rnd
  ADD COLUMN pallet_cartons_per_layer integer,
  ADD COLUMN pallet_layers integer,
  ADD COLUMN pallet_wrap_rounds integer NOT NULL DEFAULT 0;

ALTER TABLE public.quotation_line_items_rnd
  ADD CONSTRAINT quotation_line_items_rnd_pallet_cartons_per_layer_chk
    CHECK (pallet_cartons_per_layer IS NULL OR pallet_cartons_per_layer BETWEEN 10 AND 16),
  ADD CONSTRAINT quotation_line_items_rnd_pallet_layers_chk
    CHECK (pallet_layers IS NULL OR pallet_layers BETWEEN 4 AND 7),
  ADD CONSTRAINT quotation_line_items_rnd_pallet_wrap_rounds_chk
    CHECK (pallet_wrap_rounds BETWEEN 0 AND 10);

-- Existing rows: wrap default 0; cartons/layers stay NULL until UI/API sets them.
UPDATE public.quotation_line_items_rnd
SET pallet_wrap_rounds = 0
WHERE pallet_wrap_rounds IS DISTINCT FROM 0;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '038_quotation_line_items_rnd_pallet is forward-only';
END
$$;