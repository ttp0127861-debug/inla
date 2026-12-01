-- Up Migration
-- BM02: split wide `quotation_line_items` into header + 4 sales region tables + execution (`025`).

-- ---------------------------------------------------------------------------
-- quotation_line_sales_product_spec (1:1)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_line_sales_product_spec (
  line_item_id uuid PRIMARY KEY REFERENCES public.quotation_line_items (id) ON DELETE RESTRICT,
  workflow_cycle_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  item_code text,
  fg_code text,
  sap_code text,
  quantity integer NOT NULL CHECK (quantity > 0),
  length_mm numeric(18, 2) NOT NULL CHECK (length_mm > 0),
  width_mm numeric(18, 2) NOT NULL CHECK (width_mm > 0),
  height_mm numeric(18, 2) NOT NULL CHECK (height_mm > 0),
  inner_length_mm numeric(18, 2),
  inner_width_mm numeric(18, 2),
  inner_height_mm numeric(18, 2),
  outer_length_mm numeric(18, 2),
  outer_width_mm numeric(18, 2),
  outer_height_mm numeric(18, 2),
  layer_count integer,
  box_category text,
  box_style text,
  delivery_location text,
  sales_line_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_sales_product_spec_li_cycle_quotation_fk
    FOREIGN KEY (line_item_id, workflow_cycle_id, quotation_id)
    REFERENCES public.quotation_line_items (id, workflow_cycle_id, quotation_id)
    ON DELETE RESTRICT,
  CONSTRAINT quotation_line_sales_product_spec_inner_length_chk
    CHECK (inner_length_mm IS NULL OR inner_length_mm > 0),
  CONSTRAINT quotation_line_sales_product_spec_inner_width_chk
    CHECK (inner_width_mm IS NULL OR inner_width_mm > 0),
  CONSTRAINT quotation_line_sales_product_spec_inner_height_chk
    CHECK (inner_height_mm IS NULL OR inner_height_mm > 0),
  CONSTRAINT quotation_line_sales_product_spec_outer_length_chk
    CHECK (outer_length_mm IS NULL OR outer_length_mm > 0),
  CONSTRAINT quotation_line_sales_product_spec_outer_width_chk
    CHECK (outer_width_mm IS NULL OR outer_width_mm > 0),
  CONSTRAINT quotation_line_sales_product_spec_outer_height_chk
    CHECK (outer_height_mm IS NULL OR outer_height_mm > 0),
  CONSTRAINT quotation_line_sales_product_spec_layer_count_chk
    CHECK (layer_count IS NULL OR layer_count > 0)
);

CREATE INDEX quotation_line_sales_product_spec_quotation_id_idx
  ON public.quotation_line_sales_product_spec (quotation_id);

CREATE TRIGGER quotation_line_sales_product_spec_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_sales_product_spec
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- quotation_line_sales_technical_spec (1:1)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_line_sales_technical_spec (
  line_item_id uuid PRIMARY KEY REFERENCES public.quotation_line_items (id) ON DELETE RESTRICT,
  workflow_cycle_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  paper_structure_note text,
  burst_with_driver_note text,
  burst_without_driver_note text,
  compression_strength_note text,
  product_weight_g integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_sales_technical_spec_li_cycle_quotation_fk
    FOREIGN KEY (line_item_id, workflow_cycle_id, quotation_id)
    REFERENCES public.quotation_line_items (id, workflow_cycle_id, quotation_id)
    ON DELETE RESTRICT,
  CONSTRAINT quotation_line_sales_technical_spec_product_weight_g_chk
    CHECK (product_weight_g IS NULL OR product_weight_g > 0),
  CONSTRAINT quotation_line_sales_technical_spec_burst_with_driver_note_fmt_chk
    CHECK (
      burst_with_driver_note IS NULL
      OR burst_with_driver_note ~ '^\d+(\.\d+)?$'
    ),
  CONSTRAINT quotation_line_sales_technical_spec_compression_strength_note_fmt_chk
    CHECK (
      compression_strength_note IS NULL
      OR compression_strength_note ~ '^\d+(\.\d+)?$'
    )
);

CREATE INDEX quotation_line_sales_technical_spec_quotation_id_idx
  ON public.quotation_line_sales_technical_spec (quotation_id);

CREATE TRIGGER quotation_line_sales_technical_spec_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_sales_technical_spec
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- quotation_line_sales_manufactural_spec (1:1)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_line_sales_manufactural_spec (
  line_item_id uuid PRIMARY KEY REFERENCES public.quotation_line_items (id) ON DELETE RESTRICT,
  workflow_cycle_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  print_color_count integer,
  ink_coverage_band public.ink_coverage_band_enum,
  moisture_resistance text NOT NULL DEFAULT 'Không chống thấm',
  moisture_resistance_tc integer,
  lamination_kind text NOT NULL DEFAULT 'Không cán màng',
  lamination_spec text,
  outer_coating text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_sales_manufactural_spec_li_cycle_quotation_fk
    FOREIGN KEY (line_item_id, workflow_cycle_id, quotation_id)
    REFERENCES public.quotation_line_items (id, workflow_cycle_id, quotation_id)
    ON DELETE RESTRICT,
  CONSTRAINT quotation_line_sales_manufactural_spec_moisture_resistance_chk
    CHECK (
      moisture_resistance IN (
        'Không chống thấm',
        'Chống thấm mặt ngoài',
        'Chống thấm mặt trong',
        'Chống thấm 2 mặt'
      )
    ),
  CONSTRAINT quotation_line_sales_manufactural_spec_lamination_kind_chk
    CHECK (
      lamination_kind IN (
        'Không cán màng',
        'Cán màng mặt ngoài',
        'Cán màng mặt trong',
        'Cán màng 2 mặt'
      )
    ),
  CONSTRAINT quotation_line_sales_manufactural_spec_moisture_resistance_tc_chk
    CHECK (moisture_resistance_tc IS NULL OR moisture_resistance_tc > 0),
  CONSTRAINT quotation_line_sales_manufactural_spec_moisture_resistance_tc_none_chk
    CHECK (
      moisture_resistance <> 'Không chống thấm'
      OR moisture_resistance_tc IS NULL
    ),
  CONSTRAINT quotation_line_sales_manufactural_spec_lamination_spec_none_chk
    CHECK (lamination_kind <> 'Không cán màng' OR lamination_spec IS NULL),
  CONSTRAINT quotation_line_sales_manufactural_spec_print_color_count_chk
    CHECK (
      print_color_count IS NULL
      OR (print_color_count >= 0 AND print_color_count <= 7)
    ),
  CONSTRAINT quotation_line_sales_manufactural_spec_ink_coverage_no_print_chk
    CHECK (NOT (COALESCE(print_color_count, 0) = 0 AND ink_coverage_band IS NOT NULL))
);

CREATE INDEX quotation_line_sales_manufactural_spec_quotation_id_idx
  ON public.quotation_line_sales_manufactural_spec (quotation_id);

CREATE TRIGGER quotation_line_sales_manufactural_spec_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_sales_manufactural_spec
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- quotation_line_sales_package_spec (1:1)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_line_sales_package_spec (
  line_item_id uuid PRIMARY KEY REFERENCES public.quotation_line_items (id) ON DELETE RESTRICT,
  workflow_cycle_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  units_per_bundle integer,
  bundles_per_pallet integer,
  pallet_stack_strapped boolean,
  pallet_stack_unstrapped boolean,
  shrink_wrap boolean,
  no_shrink_wrap boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_sales_package_spec_li_cycle_quotation_fk
    FOREIGN KEY (line_item_id, workflow_cycle_id, quotation_id)
    REFERENCES public.quotation_line_items (id, workflow_cycle_id, quotation_id)
    ON DELETE RESTRICT,
  CONSTRAINT quotation_line_sales_package_spec_units_per_bundle_chk
    CHECK (units_per_bundle IS NULL OR units_per_bundle > 0),
  CONSTRAINT quotation_line_sales_package_spec_bundles_per_pallet_chk
    CHECK (bundles_per_pallet IS NULL OR bundles_per_pallet > 0)
);

CREATE INDEX quotation_line_sales_package_spec_quotation_id_idx
  ON public.quotation_line_sales_package_spec (quotation_id);

CREATE TRIGGER quotation_line_sales_package_spec_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_sales_package_spec
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- quotation_line_execution (1:1)
-- ---------------------------------------------------------------------------
CREATE TABLE public.quotation_line_execution (
  line_item_id uuid PRIMARY KEY REFERENCES public.quotation_line_items (id) ON DELETE RESTRICT,
  workflow_cycle_id uuid NOT NULL,
  quotation_id uuid NOT NULL,
  unit_price numeric(18, 2),
  line_remark text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_execution_li_cycle_quotation_fk
    FOREIGN KEY (line_item_id, workflow_cycle_id, quotation_id)
    REFERENCES public.quotation_line_items (id, workflow_cycle_id, quotation_id)
    ON DELETE RESTRICT
);

CREATE INDEX quotation_line_execution_quotation_id_idx
  ON public.quotation_line_execution (quotation_id);

CREATE TRIGGER quotation_line_execution_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_execution
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Backfill (one child row per existing line)
-- ---------------------------------------------------------------------------
INSERT INTO public.quotation_line_sales_product_spec (
  line_item_id,
  workflow_cycle_id,
  quotation_id,
  item_code,
  fg_code,
  sap_code,
  quantity,
  length_mm,
  width_mm,
  height_mm,
  inner_length_mm,
  inner_width_mm,
  inner_height_mm,
  outer_length_mm,
  outer_width_mm,
  outer_height_mm,
  layer_count,
  box_category,
  box_style,
  delivery_location,
  sales_line_note
)
SELECT
  li.id,
  li.workflow_cycle_id,
  li.quotation_id,
  li.item_code,
  li.fg_code,
  li.sap_code,
  li.quantity,
  li.length_mm,
  li.width_mm,
  li.height_mm,
  li.inner_length_mm,
  li.inner_width_mm,
  li.inner_height_mm,
  li.outer_length_mm,
  li.outer_width_mm,
  li.outer_height_mm,
  li.layer_count,
  li.box_category,
  li.box_style,
  li.delivery_location,
  li.sales_line_note
FROM public.quotation_line_items li;

INSERT INTO public.quotation_line_sales_technical_spec (
  line_item_id,
  workflow_cycle_id,
  quotation_id,
  paper_structure_note,
  burst_with_driver_note,
  burst_without_driver_note,
  compression_strength_note,
  product_weight_g
)
SELECT
  li.id,
  li.workflow_cycle_id,
  li.quotation_id,
  li.paper_structure_note,
  li.burst_with_driver_note,
  li.burst_without_driver_note,
  li.compression_strength_note,
  li.product_weight_g
FROM public.quotation_line_items li;

INSERT INTO public.quotation_line_sales_manufactural_spec (
  line_item_id,
  workflow_cycle_id,
  quotation_id,
  print_color_count,
  ink_coverage_band,
  moisture_resistance,
  moisture_resistance_tc,
  lamination_kind,
  lamination_spec,
  outer_coating
)
SELECT
  li.id,
  li.workflow_cycle_id,
  li.quotation_id,
  li.print_color_count,
  li.ink_coverage_band,
  li.moisture_resistance,
  li.moisture_resistance_tc,
  li.lamination_kind,
  li.lamination_spec,
  li.outer_coating
FROM public.quotation_line_items li;

INSERT INTO public.quotation_line_sales_package_spec (
  line_item_id,
  workflow_cycle_id,
  quotation_id,
  units_per_bundle,
  bundles_per_pallet,
  pallet_stack_strapped,
  pallet_stack_unstrapped,
  shrink_wrap,
  no_shrink_wrap
)
SELECT
  li.id,
  li.workflow_cycle_id,
  li.quotation_id,
  li.units_per_bundle,
  li.bundles_per_pallet,
  li.pallet_stack_strapped,
  li.pallet_stack_unstrapped,
  li.shrink_wrap,
  li.no_shrink_wrap
FROM public.quotation_line_items li;

INSERT INTO public.quotation_line_execution (
  line_item_id,
  workflow_cycle_id,
  quotation_id,
  unit_price,
  line_remark
)
SELECT
  li.id,
  li.workflow_cycle_id,
  li.quotation_id,
  li.unit_price,
  li.line_remark
FROM public.quotation_line_items li;

DO $$
DECLARE
  line_count bigint;
  product_count bigint;
  technical_count bigint;
  manufactural_count bigint;
  package_count bigint;
  execution_count bigint;
BEGIN
  SELECT count(*) INTO line_count FROM public.quotation_line_items;
  SELECT count(*) INTO product_count FROM public.quotation_line_sales_product_spec;
  SELECT count(*) INTO technical_count FROM public.quotation_line_sales_technical_spec;
  SELECT count(*) INTO manufactural_count FROM public.quotation_line_sales_manufactural_spec;
  SELECT count(*) INTO package_count FROM public.quotation_line_sales_package_spec;
  SELECT count(*) INTO execution_count FROM public.quotation_line_execution;
  IF line_count <> product_count
     OR line_count <> technical_count
     OR line_count <> manufactural_count
     OR line_count <> package_count
     OR line_count <> execution_count THEN
    RAISE EXCEPTION
      '025 backfill 1:1 mismatch (lines %, product %, technical %, manufactural %, package %, execution %)',
      line_count, product_count, technical_count, manufactural_count, package_count, execution_count;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Slim line header (drop migrated wide columns)
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_line_items
  DROP COLUMN item_code,
  DROP COLUMN fg_code,
  DROP COLUMN sap_code,
  DROP COLUMN length_mm,
  DROP COLUMN width_mm,
  DROP COLUMN height_mm,
  DROP COLUMN inner_length_mm,
  DROP COLUMN inner_width_mm,
  DROP COLUMN inner_height_mm,
  DROP COLUMN outer_length_mm,
  DROP COLUMN outer_width_mm,
  DROP COLUMN outer_height_mm,
  DROP COLUMN layer_count,
  DROP COLUMN product_weight_g,
  DROP COLUMN print_color_count,
  DROP COLUMN quantity,
  DROP COLUMN delivery_location,
  DROP COLUMN sales_line_note,
  DROP COLUMN burst_with_driver_note,
  DROP COLUMN burst_without_driver_note,
  DROP COLUMN compression_strength_note,
  DROP COLUMN paper_structure_note,
  DROP COLUMN units_per_bundle,
  DROP COLUMN bundles_per_pallet,
  DROP COLUMN pallet_stack_strapped,
  DROP COLUMN pallet_stack_unstrapped,
  DROP COLUMN shrink_wrap,
  DROP COLUMN no_shrink_wrap,
  DROP COLUMN ink_coverage_band,
  DROP COLUMN box_category,
  DROP COLUMN box_style,
  DROP COLUMN moisture_resistance,
  DROP COLUMN moisture_resistance_tc,
  DROP COLUMN lamination_kind,
  DROP COLUMN lamination_spec,
  DROP COLUMN outer_coating,
  DROP COLUMN unit_price,
  DROP COLUMN line_remark;

-- ---------------------------------------------------------------------------
-- Audit: replace capture_row_change (from 018); attach triggers on 5 tables
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION audit.capture_row_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  entity_id_text text;
  scoped_customer_id uuid;
  scoped_quotation_id uuid;
  semantic text;
  line_entity_table text[] := ARRAY[
    'quotation_line_qa',
    'quotation_line_rnd',
    'quotation_line_director',
    'quotation_line_sales_product_spec',
    'quotation_line_sales_technical_spec',
    'quotation_line_sales_manufactural_spec',
    'quotation_line_sales_package_spec',
    'quotation_line_execution'
  ];
  payload_role_table text[] := ARRAY[
    'quotation_customer_snapshots',
    'quotation_sales_data',
    'quotation_development_minutes',
    'quotation_executor_intake',
    'quotation_executor_consolidation',
    'quotation_accounting_data'
  ];
BEGIN
  IF TG_TABLE_NAME = ANY (line_entity_table) THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.line_item_id::text;
    ELSE
      entity_id_text := NEW.line_item_id::text;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = ANY (payload_role_table) THEN
      entity_id_text := OLD.workflow_cycle_id::text;
    ELSE
      entity_id_text := OLD.id::text;
    END IF;
  ELSE
    IF TG_TABLE_NAME = ANY (payload_role_table) THEN
      entity_id_text := NEW.workflow_cycle_id::text;
    ELSE
      entity_id_text := NEW.id::text;
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'customers' THEN
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  ELSIF TG_TABLE_NAME IN ('customer_contacts', 'customer_sales_relations') THEN
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id ELSE NEW.customer_id END;
  ELSIF TG_TABLE_NAME = 'quotations' THEN
    scoped_quotation_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id ELSE NEW.customer_id END;
  ELSIF TG_TABLE_NAME = 'workflow_cycles' THEN
    scoped_quotation_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_id ELSE NEW.quotation_id END;
  ELSIF TG_TABLE_NAME IN (
    'quotation_customer_snapshots',
    'quotation_sales_data',
    'quotation_development_minutes',
    'quotation_executor_intake',
    'quotation_executor_consolidation',
    'quotation_accounting_data',
    'quotation_line_qa',
    'quotation_line_rnd',
    'quotation_line_rnd_print_plates',
    'quotation_line_director',
    'quotation_line_sales_product_spec',
    'quotation_line_sales_technical_spec',
    'quotation_line_sales_manufactural_spec',
    'quotation_line_sales_package_spec',
    'quotation_line_execution',
    'quotation_line_items',
    'quotation_tasks',
    'quotation_attachments',
    'quotation_revisions',
    'quotation_workflow_events'
  ) THEN
    scoped_quotation_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_id ELSE NEW.quotation_id END;
  END IF;

  IF scoped_quotation_id IS NOT NULL AND scoped_customer_id IS NULL THEN
    SELECT q.customer_id INTO scoped_customer_id
    FROM public.quotations q
    WHERE q.id = scoped_quotation_id;
  END IF;

  IF TG_OP = 'INSERT' THEN
    semantic := CASE TG_TABLE_NAME
      WHEN 'customers' THEN 'customer.created'
      WHEN 'customer_contacts' THEN 'contact.created'
      WHEN 'customer_sales_relations' THEN 'relation.added'
      WHEN 'quotations' THEN 'quotation.created'
      WHEN 'workflow_cycles' THEN 'quotation.cycle.created'
      WHEN 'quotation_customer_snapshots' THEN 'quotation.snapshot.recorded'
      WHEN 'quotation_sales_data' THEN 'quotation.sales.updated'
      WHEN 'quotation_development_minutes' THEN 'quotation.development_minutes.updated'
      WHEN 'quotation_line_qa' THEN 'quotation.line_qa.created'
      WHEN 'quotation_line_rnd' THEN 'quotation.line_rnd.created'
      WHEN 'quotation_line_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.created'
      WHEN 'quotation_line_director' THEN 'quotation.line_director.created'
      WHEN 'quotation_line_sales_product_spec' THEN 'quotation.line_sales_product.created'
      WHEN 'quotation_line_sales_technical_spec' THEN 'quotation.line_sales_technical.created'
      WHEN 'quotation_line_sales_manufactural_spec' THEN 'quotation.line_sales_manufactural.created'
      WHEN 'quotation_line_sales_package_spec' THEN 'quotation.line_sales_package.created'
      WHEN 'quotation_line_execution' THEN 'quotation.line_execution.created'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.created'
      WHEN 'quotation_executor_intake' THEN 'quotation.executor_intake.updated'
      WHEN 'quotation_executor_consolidation' THEN 'quotation.executor_consolidation.updated'
      WHEN 'quotation_accounting_data' THEN 'quotation.accounting.updated'
      WHEN 'quotation_tasks' THEN 'quotation.task.updated'
      WHEN 'quotation_attachments' THEN 'quotation.attachment.added'
      WHEN 'quotation_revisions' THEN 'quotation.revision.recorded'
      WHEN 'quotation_workflow_events' THEN 'quotation.workflow.event'
      ELSE TG_TABLE_NAME || '.created'
    END;
  ELSIF TG_OP = 'DELETE' THEN
    semantic := CASE TG_TABLE_NAME
      WHEN 'customers' THEN 'customer.deleted'
      WHEN 'customer_contacts' THEN 'contact.deleted'
      WHEN 'customer_sales_relations' THEN 'relation.deleted'
      WHEN 'quotations' THEN 'quotation.deleted'
      WHEN 'quotation_development_minutes' THEN 'quotation.development_minutes.deleted'
      WHEN 'quotation_line_qa' THEN 'quotation.line_qa.deleted'
      WHEN 'quotation_line_rnd' THEN 'quotation.line_rnd.deleted'
      WHEN 'quotation_line_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.deleted'
      WHEN 'quotation_line_director' THEN 'quotation.line_director.deleted'
      WHEN 'quotation_line_sales_product_spec' THEN 'quotation.line_sales_product.deleted'
      WHEN 'quotation_line_sales_technical_spec' THEN 'quotation.line_sales_technical.deleted'
      WHEN 'quotation_line_sales_manufactural_spec' THEN 'quotation.line_sales_manufactural.deleted'
      WHEN 'quotation_line_sales_package_spec' THEN 'quotation.line_sales_package.deleted'
      WHEN 'quotation_line_execution' THEN 'quotation.line_execution.deleted'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.deleted'
      ELSE TG_TABLE_NAME || '.deleted'
    END;
  ELSIF TG_TABLE_NAME = 'customers' THEN
    IF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'inactive' THEN
      semantic := 'customer.deactivated';
    ELSIF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'active' THEN
      semantic := 'customer.activated';
    ELSE
      semantic := 'customer.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'customer_contacts' THEN
    IF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'inactive' THEN
      semantic := 'contact.deactivated';
    ELSIF OLD.is_primary IS DISTINCT FROM NEW.is_primary AND NEW.is_primary THEN
      semantic := 'contact.primary_changed';
    ELSE
      semantic := 'contact.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'customer_sales_relations' THEN
    IF OLD.status::text IS DISTINCT FROM NEW.status::text AND NEW.status::text = 'inactive' THEN
      semantic := 'relation.removed';
    ELSE
      semantic := 'relation.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'quotations' THEN
    IF OLD.workflow_status IS DISTINCT FROM NEW.workflow_status
       AND NEW.workflow_status = 'cancelled' THEN
      semantic := 'quotation.cancelled';
    ELSIF OLD.workflow_status IS DISTINCT FROM NEW.workflow_status THEN
      semantic := 'quotation.status_changed';
    ELSIF OLD.business_outcome IS DISTINCT FROM NEW.business_outcome THEN
      semantic := 'quotation.outcome_changed';
    ELSE
      semantic := 'quotation.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'workflow_cycles' THEN
    semantic := 'quotation.cycle.updated';
  ELSIF TG_TABLE_NAME = 'quotation_sales_data' THEN
    semantic := 'quotation.sales.updated';
  ELSIF TG_TABLE_NAME = 'quotation_development_minutes' THEN
    semantic := 'quotation.development_minutes.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_qa' THEN
    semantic := 'quotation.line_qa.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_rnd' THEN
    semantic := 'quotation.line_rnd.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_rnd_print_plates' THEN
    semantic := 'quotation.line_rnd_print_plate.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_director' THEN
    semantic := 'quotation.line_director.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_product_spec' THEN
    semantic := 'quotation.line_sales_product.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_technical_spec' THEN
    semantic := 'quotation.line_sales_technical.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_manufactural_spec' THEN
    semantic := 'quotation.line_sales_manufactural.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_sales_package_spec' THEN
    semantic := 'quotation.line_sales_package.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_execution' THEN
    semantic := 'quotation.line_execution.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items' THEN
    semantic := 'quotation.line_item.updated';
  ELSIF TG_TABLE_NAME = 'quotation_executor_intake' THEN
    semantic := 'quotation.executor_intake.updated';
  ELSIF TG_TABLE_NAME = 'quotation_executor_consolidation' THEN
    semantic := 'quotation.executor_consolidation.updated';
  ELSIF TG_TABLE_NAME = 'quotation_accounting_data' THEN
    semantic := 'quotation.accounting.updated';
  ELSIF TG_TABLE_NAME = 'quotation_tasks' THEN
    IF OLD.task_status IS DISTINCT FROM NEW.task_status
       AND NEW.task_status = 'completed' THEN
      semantic := 'quotation.task.completed';
    ELSE
      semantic := 'quotation.task.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_attachments' THEN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      semantic := 'quotation.attachment.removed';
    ELSE
      semantic := 'quotation.attachment.updated';
    END IF;
  ELSE
    semantic := TG_TABLE_NAME || '.updated';
  END IF;

  INSERT INTO public.audit_events (
    actor_username,
    actor_role,
    request_id,
    schema_name,
    table_name,
    operation,
    entity_id,
    customer_id,
    quotation_id,
    action,
    old_data,
    new_data
  ) VALUES (
    NULLIF(current_setting('audit.actor_username', true), ''),
    NULLIF(current_setting('audit.actor_role', true), ''),
    NULLIF(current_setting('audit.request_id', true), ''),
    TG_TABLE_SCHEMA,
    TG_TABLE_NAME,
    TG_OP,
    entity_id_text,
    scoped_customer_id,
    scoped_quotation_id,
    semantic,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER quotation_line_sales_product_spec_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_sales_product_spec
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_sales_technical_spec_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_sales_technical_spec
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_sales_manufactural_spec_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_sales_manufactural_spec
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_sales_package_spec_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_sales_package_spec
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_execution_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_execution
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

-- ---------------------------------------------------------------------------
-- Compatibility view (read-only; drop when quotation module uses explicit JOINs)
-- ---------------------------------------------------------------------------
CREATE VIEW public.quotation_line_items_flat_v AS
SELECT
  li.id,
  li.workflow_cycle_id,
  li.quotation_id,
  li.line_number,
  ps.item_code,
  ps.fg_code,
  ps.sap_code,
  li.item_name,
  li.flute_type,
  ps.length_mm,
  ps.width_mm,
  ps.height_mm,
  ps.inner_length_mm,
  ps.inner_width_mm,
  ps.inner_height_mm,
  ps.outer_length_mm,
  ps.outer_width_mm,
  ps.outer_height_mm,
  ps.layer_count,
  ts.product_weight_g,
  ms.print_color_count,
  ps.quantity,
  ps.delivery_location,
  ps.sales_line_note,
  ps.box_category,
  ps.box_style,
  ms.moisture_resistance,
  ms.moisture_resistance_tc,
  ms.lamination_kind,
  ms.lamination_spec,
  ms.outer_coating,
  ts.burst_with_driver_note,
  ts.burst_without_driver_note,
  ts.compression_strength_note,
  ts.paper_structure_note,
  pk.units_per_bundle,
  pk.bundles_per_pallet,
  pk.pallet_stack_strapped,
  pk.pallet_stack_unstrapped,
  pk.shrink_wrap,
  pk.no_shrink_wrap,
  ms.ink_coverage_band,
  ex.unit_price,
  ex.line_remark,
  li.created_at,
  li.updated_at
FROM public.quotation_line_items li
LEFT JOIN public.quotation_line_sales_product_spec ps ON ps.line_item_id = li.id
LEFT JOIN public.quotation_line_sales_technical_spec ts ON ts.line_item_id = li.id
LEFT JOIN public.quotation_line_sales_manufactural_spec ms ON ms.line_item_id = li.id
LEFT JOIN public.quotation_line_sales_package_spec pk ON pk.line_item_id = li.id
LEFT JOIN public.quotation_line_execution ex ON ex.line_item_id = li.id;

COMMENT ON VIEW public.quotation_line_items_flat_v IS
  'Temporary compatibility for quotation module during 025 rollout: one row per line with pre-025 wide columns. Prefer explicit JOINs or nested mapper; drop when quotation no longer references flat columns.';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '025_line_sales_regions_and_execution is forward-only';
END
$$;
