-- Up Migration
-- BM02 Sales expand read model: one row per line (`quotation_line_items_sales`).
-- Write path still uses 4 child tables; quotation module syncs here on write (later).

CREATE TABLE public.quotation_line_items_sales (
  quotation_code text NOT NULL,
  line_number integer NOT NULL,
  box_category text,
  box_style text,
  paper_structure_note text,
  burst_with_driver_note text,
  compression_strength_note text,
  product_weight_g integer,
  print_color_count integer,
  ink_coverage_band public.ink_coverage_band_enum,
  moisture_resistance text NOT NULL DEFAULT 'Không chống thấm',
  moisture_resistance_tc numeric(18, 2),
  lamination_kind text NOT NULL DEFAULT 'Không cán màng',
  lamination_spec text,
  outer_coating text,
  outer_coating_spec text,
  units_per_bundle integer,
  bundles_per_pallet integer,
  pallet_stack_strapped boolean NOT NULL DEFAULT false,
  pallet_stack_unstrapped boolean NOT NULL DEFAULT false,
  pallet_column_strap boolean NOT NULL DEFAULT false,
  shrink_wrap boolean NOT NULL DEFAULT false,
  no_shrink_wrap boolean NOT NULL DEFAULT false,
  delivery_location text,
  sales_line_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_items_sales_pkey PRIMARY KEY (quotation_code, line_number),
  CONSTRAINT quotation_line_items_sales_line_number_chk CHECK (line_number >= 1),
  CONSTRAINT quotation_line_items_sales_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT,
  CONSTRAINT quotation_line_items_sales_product_weight_g_chk
    CHECK (product_weight_g IS NULL OR product_weight_g > 0),
  CONSTRAINT quotation_line_items_sales_burst_with_driver_note_fmt_chk
    CHECK (
      burst_with_driver_note IS NULL
      OR burst_with_driver_note ~ '^\d+(\.\d+)?$'
    ),
  CONSTRAINT quotation_line_items_sales_compression_strength_note_fmt_chk
    CHECK (
      compression_strength_note IS NULL
      OR compression_strength_note ~ '^\d+(\.\d+)?$'
    ),
  CONSTRAINT quotation_line_items_sales_moisture_resistance_chk
    CHECK (
      moisture_resistance IN (
        'Không chống thấm',
        'Chống thấm mặt ngoài',
        'Chống thấm mặt trong',
        'Chống thấm 2 mặt'
      )
    ),
  CONSTRAINT quotation_line_items_sales_lamination_kind_chk
    CHECK (
      lamination_kind IN (
        'Không cán màng',
        'Cán màng mặt ngoài',
        'Cán màng mặt trong',
        'Cán màng 2 mặt'
      )
    ),
  CONSTRAINT quotation_line_items_sales_moisture_resistance_tc_chk
    CHECK (moisture_resistance_tc IS NULL OR moisture_resistance_tc > 0),
  CONSTRAINT quotation_line_items_sales_moisture_resistance_tc_none_chk
    CHECK (
      moisture_resistance <> 'Không chống thấm'
      OR moisture_resistance_tc IS NULL
    ),
  CONSTRAINT quotation_line_items_sales_lamination_spec_none_chk
    CHECK (lamination_kind <> 'Không cán màng' OR lamination_spec IS NULL),
  CONSTRAINT quotation_line_items_sales_print_color_count_chk
    CHECK (
      print_color_count IS NULL
      OR (print_color_count >= 0 AND print_color_count <= 7)
    ),
  CONSTRAINT quotation_line_items_sales_ink_coverage_no_print_chk
    CHECK (NOT (COALESCE(print_color_count, 0) = 0 AND ink_coverage_band IS NOT NULL)),
  CONSTRAINT quotation_line_items_sales_units_per_bundle_chk
    CHECK (units_per_bundle IS NULL OR units_per_bundle > 0),
  CONSTRAINT quotation_line_items_sales_bundles_per_pallet_chk
    CHECK (bundles_per_pallet IS NULL OR bundles_per_pallet > 0)
);

CREATE INDEX quotation_line_items_sales_quotation_code_idx
  ON public.quotation_line_items_sales (quotation_code);

CREATE TRIGGER quotation_line_items_sales_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_items_sales
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.quotation_line_items_sales (
  quotation_code,
  line_number,
  box_category,
  box_style,
  paper_structure_note,
  burst_with_driver_note,
  compression_strength_note,
  product_weight_g,
  print_color_count,
  ink_coverage_band,
  moisture_resistance,
  moisture_resistance_tc,
  lamination_kind,
  lamination_spec,
  outer_coating,
  outer_coating_spec,
  units_per_bundle,
  bundles_per_pallet,
  pallet_stack_strapped,
  pallet_stack_unstrapped,
  pallet_column_strap,
  shrink_wrap,
  no_shrink_wrap,
  delivery_location,
  sales_line_note,
  created_at,
  updated_at
)
SELECT
  li.quotation_code,
  li.line_number,
  ps.box_category,
  ps.box_style,
  ts.paper_structure_note,
  ts.burst_with_driver_note,
  ts.compression_strength_note,
  ts.product_weight_g,
  ms.print_color_count,
  ms.ink_coverage_band,
  ms.moisture_resistance,
  ms.moisture_resistance_tc::numeric(18, 2),
  ms.lamination_kind,
  ms.lamination_spec,
  ms.outer_coating,
  NULL::text AS outer_coating_spec,
  pk.units_per_bundle,
  pk.bundles_per_pallet,
  COALESCE(pk.pallet_stack_strapped, false),
  COALESCE(pk.pallet_stack_unstrapped, false),
  false AS pallet_column_strap,
  COALESCE(pk.shrink_wrap, false),
  COALESCE(pk.no_shrink_wrap, false),
  ps.delivery_location,
  ps.sales_line_note,
  GREATEST(ps.created_at, ts.created_at, ms.created_at, pk.created_at),
  GREATEST(ps.updated_at, ts.updated_at, ms.updated_at, pk.updated_at)
FROM public.quotation_line_items li
INNER JOIN public.quotation_line_sales_product_spec ps
  ON ps.quotation_code = li.quotation_code AND ps.line_number = li.line_number
INNER JOIN public.quotation_line_sales_technical_spec ts
  ON ts.quotation_code = li.quotation_code AND ts.line_number = li.line_number
INNER JOIN public.quotation_line_sales_manufactural_spec ms
  ON ms.quotation_code = li.quotation_code AND ms.line_number = li.line_number
INNER JOIN public.quotation_line_sales_package_spec pk
  ON pk.quotation_code = li.quotation_code AND pk.line_number = li.line_number
ON CONFLICT (quotation_code, line_number) DO UPDATE SET
  box_category = EXCLUDED.box_category,
  box_style = EXCLUDED.box_style,
  paper_structure_note = EXCLUDED.paper_structure_note,
  burst_with_driver_note = EXCLUDED.burst_with_driver_note,
  compression_strength_note = EXCLUDED.compression_strength_note,
  product_weight_g = EXCLUDED.product_weight_g,
  print_color_count = EXCLUDED.print_color_count,
  ink_coverage_band = EXCLUDED.ink_coverage_band,
  moisture_resistance = EXCLUDED.moisture_resistance,
  moisture_resistance_tc = EXCLUDED.moisture_resistance_tc,
  lamination_kind = EXCLUDED.lamination_kind,
  lamination_spec = EXCLUDED.lamination_spec,
  outer_coating = EXCLUDED.outer_coating,
  outer_coating_spec = EXCLUDED.outer_coating_spec,
  units_per_bundle = EXCLUDED.units_per_bundle,
  bundles_per_pallet = EXCLUDED.bundles_per_pallet,
  pallet_stack_strapped = EXCLUDED.pallet_stack_strapped,
  pallet_stack_unstrapped = EXCLUDED.pallet_stack_unstrapped,
  pallet_column_strap = EXCLUDED.pallet_column_strap,
  shrink_wrap = EXCLUDED.shrink_wrap,
  no_shrink_wrap = EXCLUDED.no_shrink_wrap,
  delivery_location = EXCLUDED.delivery_location,
  sales_line_note = EXCLUDED.sales_line_note,
  updated_at = now();

DO $$
DECLARE
  v_incomplete bigint;
  v_lines bigint;
  v_sales bigint;
BEGIN
  SELECT count(*) INTO v_lines FROM public.quotation_line_items;

  SELECT count(*) INTO v_incomplete
  FROM public.quotation_line_items li
  LEFT JOIN public.quotation_line_sales_product_spec ps
    ON ps.quotation_code = li.quotation_code AND ps.line_number = li.line_number
  LEFT JOIN public.quotation_line_sales_technical_spec ts
    ON ts.quotation_code = li.quotation_code AND ts.line_number = li.line_number
  LEFT JOIN public.quotation_line_sales_manufactural_spec ms
    ON ms.quotation_code = li.quotation_code AND ms.line_number = li.line_number
  LEFT JOIN public.quotation_line_sales_package_spec pk
    ON pk.quotation_code = li.quotation_code AND pk.line_number = li.line_number
  WHERE ps.quotation_code IS NULL
     OR ts.quotation_code IS NULL
     OR ms.quotation_code IS NULL
     OR pk.quotation_code IS NULL;

  SELECT count(*) INTO v_sales FROM public.quotation_line_items_sales;

  RAISE NOTICE
    '035: quotation_line_items=% sales_rows=% lines_missing_child_tables=%',
    v_lines,
    v_sales,
    v_incomplete;

  IF v_incomplete > 0 THEN
    RAISE WARNING '035: % line(s) missing at least one sales child table — no sales expand row', v_incomplete;
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- Audit: quotation_line_items_sales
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
  scoped_quotation_code text;
  semantic text;
  line_entity_table text[] := ARRAY[
    'quotation_line_qa',
    'quotation_line_rnd',
    'quotation_line_director',
    'quotation_line_sales_product_spec',
    'quotation_line_sales_technical_spec',
    'quotation_line_sales_manufactural_spec',
    'quotation_line_sales_package_spec',
    'quotation_line_execution',
    'quotation_line_items_sales'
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
      entity_id_text := OLD.quotation_code || ':' || OLD.line_number::text;
    ELSE
      entity_id_text := NEW.quotation_code || ':' || NEW.line_number::text;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_line_rnd_print_plates' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text :=
        OLD.quotation_code || ':' || OLD.line_number::text || ':' || OLD.plate_no::text;
    ELSE
      entity_id_text :=
        NEW.quotation_code || ':' || NEW.line_number::text || ':' || NEW.plate_no::text;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_line_items' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.quotation_code || ':' || OLD.line_number::text;
    ELSE
      entity_id_text := NEW.quotation_code || ':' || NEW.line_number::text;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotations' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text := OLD.quotation_code;
    ELSE
      entity_id_text := NEW.quotation_code;
    END IF;
  ELSIF TG_TABLE_NAME = 'quotation_attachments' THEN
    IF TG_OP = 'DELETE' THEN
      entity_id_text :=
        OLD.quotation_code || ':' || OLD.line_number::text || ':' || OLD.section::text || ':' || OLD.attachment;
    ELSE
      entity_id_text :=
        NEW.quotation_code || ':' || NEW.line_number::text || ':' || NEW.section::text || ':' || NEW.attachment;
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
    scoped_quotation_code := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_code ELSE NEW.quotation_code END;
    scoped_customer_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.customer_id ELSE NEW.customer_id END;
  ELSIF TG_TABLE_NAME = 'workflow_cycles' THEN
    scoped_quotation_code := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_code ELSE NEW.quotation_code END;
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
    'quotation_line_items_sales',
    'quotation_tasks',
    'quotation_attachments',
    'quotation_revisions',
    'quotation_workflow_events'
  ) THEN
    scoped_quotation_code := CASE WHEN TG_OP = 'DELETE' THEN OLD.quotation_code ELSE NEW.quotation_code END;
  END IF;

  IF scoped_quotation_code IS NOT NULL AND scoped_customer_id IS NULL THEN
    SELECT q.customer_id INTO scoped_customer_id
    FROM public.quotations q
    WHERE q.quotation_code = scoped_quotation_code;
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
      WHEN 'quotation_line_items_sales' THEN 'quotation.line_items_sales.created'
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
      WHEN 'quotation_line_items_sales' THEN 'quotation.line_items_sales.deleted'
      WHEN 'quotation_line_items' THEN 'quotation.line_item.deleted'
      ELSE TG_TABLE_NAME || '.deleted'
    END;
  ELSIF TG_TABLE_NAME = 'customers' THEN
    IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 0 THEN
      semantic := 'customer.deactivated';
    ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 1 THEN
      semantic := 'customer.activated';
    ELSE
      semantic := 'customer.updated';
    END IF;
  ELSIF TG_TABLE_NAME = 'customer_contacts' THEN
    IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 0 THEN
      semantic := 'contact.deactivated';
    ELSIF OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 1 THEN
      semantic := 'contact.activated';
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
  ELSIF TG_TABLE_NAME = 'quotation_line_items_sales' THEN
    semantic := 'quotation.line_items_sales.updated';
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
    quotation_code,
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
    scoped_quotation_code,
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

CREATE TRIGGER quotation_line_items_sales_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_items_sales
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '035_quotation_line_items_sales is forward-only';
END
$$;