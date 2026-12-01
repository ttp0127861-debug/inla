-- Up Migration
-- BM02/BM03 per-line expand: quotation_line_items_qa + quotation_line_items_rnd;
-- backfill from legacy tables; drop legacy; rename print plates.

CREATE TABLE public.quotation_line_items_qa (
  quotation_code text NOT NULL,
  line_number integer NOT NULL,
  quality_assessment_result text,
  quality_requirements text,
  qa_note text,
  burst_standard text,
  compression_standard text,
  weight_limit_standard text,
  kcg_standard text,
  kcg_qa_sx_proposal_1 text,
  kcg_qa_sx_proposal_2 text,
  kcg_qa_sx_proposal_3 text,
  edge_crush_standard text,
  slip_angle_standard text,
  waterproof_standard text,
  face_paper_type text,
  face_basis_weight text,
  flute_paper_type text,
  flute_basis_weight text,
  middle_paper_type text,
  middle_basis_weight text,
  flute2_paper_type text,
  flute2_basis_weight text,
  middle2_paper_type text,
  middle2_basis_weight text,
  flute3_paper_type text,
  flute3_basis_weight text,
  bottom_paper_type text,
  bottom_basis_weight text,
  run_quality_assessment_result text,
  run_qa_note text,
  run_burst_standard text,
  run_compression_standard text,
  run_weight_limit_standard text,
  run_kcg_standard text,
  run_edge_crush_standard text,
  run_slip_angle_standard text,
  run_waterproof_standard text,
  run_kcg_qa_sx_proposal_1 text,
  run_face_paper_type text,
  run_face_basis_weight text,
  run_flute_paper_type text,
  run_flute_basis_weight text,
  run_middle_paper_type text,
  run_middle_basis_weight text,
  run_flute2_paper_type text,
  run_flute2_basis_weight text,
  run_middle2_paper_type text,
  run_middle2_basis_weight text,
  run_flute3_paper_type text,
  run_flute3_basis_weight text,
  run_bottom_paper_type text,
  run_bottom_basis_weight text,
  run_paper_structures jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_items_qa_pkey PRIMARY KEY (quotation_code, line_number),
  CONSTRAINT quotation_line_items_qa_line_number_chk CHECK (line_number >= 1),
  CONSTRAINT quotation_line_items_qa_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT
);

CREATE INDEX quotation_line_items_qa_quotation_code_idx
  ON public.quotation_line_items_qa (quotation_code);

CREATE TRIGGER quotation_line_items_qa_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_items_qa
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.quotation_line_items_rnd (
  quotation_code text NOT NULL,
  line_number integer NOT NULL,
  printing_plate_cost numeric(18, 2) NOT NULL DEFAULT 0,
  die_cost numeric(18, 2) NOT NULL DEFAULT 0,
  production_plan text,
  rnd_note text,
  layout_code text,
  die_code text,
  layout_quote_code text,
  die_quote_code text,
  flute_kind text,
  creasing text,
  sheet_size text,
  flute_other text,
  print_other_notes text,
  finish_glue text,
  finish_staple text,
  finish_die_cut text,
  film_lamination text,
  bundling_method text,
  pallet_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT quotation_line_items_rnd_pkey PRIMARY KEY (quotation_code, line_number),
  CONSTRAINT quotation_line_items_rnd_line_number_chk CHECK (line_number >= 1),
  CONSTRAINT quotation_line_items_rnd_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT
);

CREATE INDEX quotation_line_items_rnd_quotation_code_idx
  ON public.quotation_line_items_rnd (quotation_code);

CREATE TRIGGER quotation_line_items_rnd_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_items_rnd
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

INSERT INTO public.quotation_line_items_qa (
  quotation_code,
  line_number,
  quality_assessment_result,
  quality_requirements,
  qa_note,
  burst_standard,
  compression_standard,
  weight_limit_standard,
  kcg_standard,
  kcg_qa_sx_proposal_1,
  kcg_qa_sx_proposal_2,
  kcg_qa_sx_proposal_3,
  edge_crush_standard,
  slip_angle_standard,
  waterproof_standard,
  face_paper_type,
  face_basis_weight,
  flute_paper_type,
  flute_basis_weight,
  middle_paper_type,
  middle_basis_weight,
  flute2_paper_type,
  flute2_basis_weight,
  middle2_paper_type,
  middle2_basis_weight,
  flute3_paper_type,
  flute3_basis_weight,
  bottom_paper_type,
  bottom_basis_weight,
  run_quality_assessment_result,
  run_qa_note,
  run_burst_standard,
  run_compression_standard,
  run_weight_limit_standard,
  run_kcg_standard,
  run_edge_crush_standard,
  run_slip_angle_standard,
  run_waterproof_standard,
  run_kcg_qa_sx_proposal_1,
  run_face_paper_type,
  run_face_basis_weight,
  run_flute_paper_type,
  run_flute_basis_weight,
  run_middle_paper_type,
  run_middle_basis_weight,
  run_flute2_paper_type,
  run_flute2_basis_weight,
  run_middle2_paper_type,
  run_middle2_basis_weight,
  run_flute3_paper_type,
  run_flute3_basis_weight,
  run_bottom_paper_type,
  run_bottom_basis_weight,
  run_paper_structures,
  created_at,
  updated_at
)
SELECT
  quotation_code,
  line_number,
  quality_assessment_result,
  quality_requirements,
  qa_note,
  burst_standard,
  compression_standard,
  weight_limit_standard,
  kcg_standard,
  kcg_qa_sx_proposal_1,
  kcg_qa_sx_proposal_2,
  kcg_qa_sx_proposal_3,
  edge_crush_standard,
  slip_angle_standard,
  waterproof_standard,
  face_paper_type,
  face_basis_weight,
  flute_paper_type,
  flute_basis_weight,
  middle_paper_type,
  middle_basis_weight,
  flute2_paper_type,
  flute2_basis_weight,
  middle2_paper_type,
  middle2_basis_weight,
  flute3_paper_type,
  flute3_basis_weight,
  bottom_paper_type,
  bottom_basis_weight,
  run_quality_assessment_result,
  run_qa_note,
  run_burst_standard,
  run_compression_standard,
  run_weight_limit_standard,
  run_kcg_standard,
  run_edge_crush_standard,
  run_slip_angle_standard,
  run_waterproof_standard,
  run_kcg_qa_sx_proposal_1,
  run_face_paper_type,
  run_face_basis_weight,
  run_flute_paper_type,
  run_flute_basis_weight,
  run_middle_paper_type,
  run_middle_basis_weight,
  run_flute2_paper_type,
  run_flute2_basis_weight,
  run_middle2_paper_type,
  run_middle2_basis_weight,
  run_flute3_paper_type,
  run_flute3_basis_weight,
  run_bottom_paper_type,
  run_bottom_basis_weight,
  run_paper_structures,
  created_at,
  updated_at
FROM public.quotation_line_qa;

INSERT INTO public.quotation_line_items_rnd (
  quotation_code,
  line_number,
  printing_plate_cost,
  die_cost,
  production_plan,
  rnd_note,
  layout_code,
  die_code,
  layout_quote_code,
  die_quote_code,
  flute_kind,
  creasing,
  sheet_size,
  flute_other,
  print_other_notes,
  finish_glue,
  finish_staple,
  finish_die_cut,
  film_lamination,
  bundling_method,
  pallet_notes,
  created_at,
  updated_at
)
SELECT
  quotation_code,
  line_number,
  printing_plate_cost,
  die_cost,
  production_plan,
  rnd_note,
  layout_code,
  die_code,
  layout_quote_code,
  die_quote_code,
  flute_kind,
  creasing,
  sheet_size,
  flute_other,
  print_other_notes,
  finish_glue,
  finish_staple,
  finish_die_cut,
  film_lamination,
  bundling_method,
  pallet_notes,
  created_at,
  updated_at
FROM public.quotation_line_rnd;

INSERT INTO public.quotation_line_items_qa (quotation_code, line_number)
SELECT li.quotation_code, li.line_number
FROM public.quotation_line_items li
WHERE NOT EXISTS (
  SELECT 1
  FROM public.quotation_line_items_qa q
  WHERE q.quotation_code = li.quotation_code
    AND q.line_number = li.line_number
);

INSERT INTO public.quotation_line_items_rnd (quotation_code, line_number)
SELECT li.quotation_code, li.line_number
FROM public.quotation_line_items li
WHERE NOT EXISTS (
  SELECT 1
  FROM public.quotation_line_items_rnd r
  WHERE r.quotation_code = li.quotation_code
    AND r.line_number = li.line_number
);

DO $$
DECLARE
  v_legacy_qa bigint;
  v_expand_qa bigint;
  v_legacy_rnd bigint;
  v_expand_rnd bigint;
  v_lines bigint;
  v_missing_qa bigint;
  v_missing_rnd bigint;
BEGIN
  SELECT count(*) INTO v_legacy_qa FROM public.quotation_line_qa;
  SELECT count(*) INTO v_expand_qa FROM public.quotation_line_items_qa;
  SELECT count(*) INTO v_legacy_rnd FROM public.quotation_line_rnd;
  SELECT count(*) INTO v_expand_rnd FROM public.quotation_line_items_rnd;
  SELECT count(*) INTO v_lines FROM public.quotation_line_items;

  IF v_legacy_qa <> v_expand_qa THEN
  -- expand may have more rows (orphan line backfill)
    IF v_expand_qa < v_legacy_qa THEN
      RAISE EXCEPTION '037: QA backfill mismatch legacy=% expand=%', v_legacy_qa, v_expand_qa;
    END IF;
  END IF;

  IF v_legacy_rnd <> v_expand_rnd THEN
    IF v_expand_rnd < v_legacy_rnd THEN
      RAISE EXCEPTION '037: RND backfill mismatch legacy=% expand=%', v_legacy_rnd, v_expand_rnd;
    END IF;
  END IF;

  SELECT count(*) INTO v_missing_qa
  FROM public.quotation_line_items li
  LEFT JOIN public.quotation_line_items_qa q
    ON q.quotation_code = li.quotation_code AND q.line_number = li.line_number
  WHERE q.quotation_code IS NULL;

  SELECT count(*) INTO v_missing_rnd
  FROM public.quotation_line_items li
  LEFT JOIN public.quotation_line_items_rnd r
    ON r.quotation_code = li.quotation_code AND r.line_number = li.line_number
  WHERE r.quotation_code IS NULL;

  IF v_missing_qa > 0 OR v_missing_rnd > 0 THEN
    RAISE EXCEPTION
      '037: line(s) missing expand QA/RND (lines=%, missing_qa=%, missing_rnd=%)',
      v_lines, v_missing_qa, v_missing_rnd;
  END IF;

  RAISE NOTICE
    '037: lines=% qa_expand=% rnd_expand=% (legacy qa=% rnd=%)',
    v_lines, v_expand_qa, v_expand_rnd, v_legacy_qa, v_legacy_rnd;
END
$$;

DROP TRIGGER IF EXISTS quotation_line_qa_audit_row_change ON public.quotation_line_qa;
DROP TRIGGER IF EXISTS quotation_line_qa_touch_updated_at ON public.quotation_line_qa;
DROP TRIGGER IF EXISTS quotation_line_rnd_audit_row_change ON public.quotation_line_rnd;
DROP TRIGGER IF EXISTS quotation_line_rnd_touch_updated_at ON public.quotation_line_rnd;

DROP TABLE public.quotation_line_qa;
DROP TABLE public.quotation_line_rnd;

DROP TRIGGER IF EXISTS quotation_line_rnd_print_plates_audit_row_change
  ON public.quotation_line_rnd_print_plates;
DROP TRIGGER IF EXISTS quotation_line_rnd_print_plates_touch_updated_at
  ON public.quotation_line_rnd_print_plates;

ALTER TABLE public.quotation_line_rnd_print_plates
  RENAME TO quotation_line_items_rnd_print_plates;

ALTER TABLE public.quotation_line_items_rnd_print_plates
  RENAME CONSTRAINT quotation_line_rnd_print_plates_pkey
  TO quotation_line_items_rnd_print_plates_pkey;

ALTER TABLE public.quotation_line_items_rnd_print_plates
  RENAME CONSTRAINT quotation_line_rnd_print_plates_plate_no_chk
  TO quotation_line_items_rnd_print_plates_plate_no_chk;

ALTER TABLE public.quotation_line_items_rnd_print_plates
  RENAME CONSTRAINT quotation_line_rnd_print_plates_line_fkey
  TO quotation_line_items_rnd_print_plates_line_fkey;

ALTER INDEX public.quotation_line_rnd_print_plates_quotation_code_idx
  RENAME TO quotation_line_items_rnd_print_plates_quotation_code_idx;

CREATE TRIGGER quotation_line_items_rnd_print_plates_touch_updated_at
  BEFORE UPDATE ON public.quotation_line_items_rnd_print_plates
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

-- Audit: quotation_line_items_qa / quotation_line_items_rnd / renamed print plates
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
    'quotation_line_items_qa',
    'quotation_line_items_rnd',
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
  ELSIF TG_TABLE_NAME = 'quotation_line_items_rnd_print_plates' THEN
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
    'quotation_line_items_qa',
    'quotation_line_items_rnd',
    'quotation_line_items_rnd_print_plates',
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
      WHEN 'quotation_line_items_qa' THEN 'quotation.line_items_qa.created'
      WHEN 'quotation_line_items_rnd' THEN 'quotation.line_items_rnd.created'
      WHEN 'quotation_line_items_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.created'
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
      WHEN 'quotation_line_items_qa' THEN 'quotation.line_items_qa.deleted'
      WHEN 'quotation_line_items_rnd' THEN 'quotation.line_items_rnd.deleted'
      WHEN 'quotation_line_items_rnd_print_plates' THEN 'quotation.line_rnd_print_plate.deleted'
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
  ELSIF TG_TABLE_NAME = 'quotation_line_items_qa' THEN
    semantic := 'quotation.line_items_qa.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items_rnd' THEN
    semantic := 'quotation.line_items_rnd.updated';
  ELSIF TG_TABLE_NAME = 'quotation_line_items_rnd_print_plates' THEN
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

CREATE TRIGGER quotation_line_items_qa_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_items_qa
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_items_rnd_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_items_rnd
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_items_rnd_print_plates_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_items_rnd_print_plates
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '037_quotation_line_items_qa_rnd is forward-only';
END
$$;