-- Up Migration
-- Natural/composite keys: quotations(quotation_code), quotation_line_items(quotation_code, line_number),
-- quotation_attachments(quotation_code, line_number, section, attachment).
-- Dev: truncates quotation domain + quotation-scoped audit rows; drops quotation_line_items_flat_v.

-- ---------------------------------------------------------------------------
-- 1. Drop view; truncate quotation domain (keep customers + non-quotation audit)
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS public.quotation_line_items_flat_v;

DELETE FROM public.audit_events WHERE quotation_id IS NOT NULL;

TRUNCATE TABLE
  public.quotation_workflow_events,
  public.quotation_revisions,
  public.quotation_attachments,
  public.quotation_tasks,
  public.quotation_line_rnd_print_plates,
  public.quotation_line_qa,
  public.quotation_line_rnd,
  public.quotation_line_director,
  public.quotation_line_sales_product_spec,
  public.quotation_line_sales_technical_spec,
  public.quotation_line_sales_manufactural_spec,
  public.quotation_line_sales_package_spec,
  public.quotation_line_execution,
  public.quotation_line_items,
  public.quotation_development_minutes,
  public.quotation_executor_intake,
  public.quotation_executor_consolidation,
  public.quotation_accounting_data,
  public.quotation_sales_data,
  public.quotation_customer_snapshots,
  public.workflow_cycles,
  public.quotations_snapshot,
  public.quotations,
  public.quotation_customer_images,
  public.quotation_contact_images,
  public.quotation_source_images;

-- ---------------------------------------------------------------------------
-- 2. Drop quotation audit triggers (recreate after DDL)
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS quotations_audit_row_change ON public.quotations;
DROP TRIGGER IF EXISTS workflow_cycles_audit_row_change ON public.workflow_cycles;
DROP TRIGGER IF EXISTS quotation_customer_snapshots_audit_row_change ON public.quotation_customer_snapshots;
DROP TRIGGER IF EXISTS quotation_sales_data_audit_row_change ON public.quotation_sales_data;
DROP TRIGGER IF EXISTS quotation_development_minutes_audit_row_change ON public.quotation_development_minutes;
DROP TRIGGER IF EXISTS quotation_executor_intake_audit_row_change ON public.quotation_executor_intake;
DROP TRIGGER IF EXISTS quotation_executor_consolidation_audit_row_change ON public.quotation_executor_consolidation;
DROP TRIGGER IF EXISTS quotation_accounting_data_audit_row_change ON public.quotation_accounting_data;
DROP TRIGGER IF EXISTS quotation_line_items_audit_row_change ON public.quotation_line_items;
DROP TRIGGER IF EXISTS quotation_line_qa_audit_row_change ON public.quotation_line_qa;
DROP TRIGGER IF EXISTS quotation_line_rnd_audit_row_change ON public.quotation_line_rnd;
DROP TRIGGER IF EXISTS quotation_line_director_audit_row_change ON public.quotation_line_director;
DROP TRIGGER IF EXISTS quotation_line_rnd_print_plates_audit_row_change ON public.quotation_line_rnd_print_plates;
DROP TRIGGER IF EXISTS quotation_line_sales_product_spec_audit_row_change ON public.quotation_line_sales_product_spec;
DROP TRIGGER IF EXISTS quotation_line_sales_technical_spec_audit_row_change ON public.quotation_line_sales_technical_spec;
DROP TRIGGER IF EXISTS quotation_line_sales_manufactural_spec_audit_row_change ON public.quotation_line_sales_manufactural_spec;
DROP TRIGGER IF EXISTS quotation_line_sales_package_spec_audit_row_change ON public.quotation_line_sales_package_spec;
DROP TRIGGER IF EXISTS quotation_line_execution_audit_row_change ON public.quotation_line_execution;
DROP TRIGGER IF EXISTS quotation_tasks_audit_row_change ON public.quotation_tasks;
DROP TRIGGER IF EXISTS quotation_attachments_audit_row_change ON public.quotation_attachments;
DROP TRIGGER IF EXISTS quotation_revisions_audit_row_change ON public.quotation_revisions;
DROP TRIGGER IF EXISTS quotation_workflow_events_audit_row_change ON public.quotation_workflow_events;

-- ---------------------------------------------------------------------------
-- 3. Drop FKs to quotations(id) and quotation_line_items(id)
-- ---------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.workflow_cycles
  DROP CONSTRAINT IF EXISTS workflow_cycles_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_customer_snapshots
  DROP CONSTRAINT IF EXISTS quotation_customer_snapshots_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_sales_data
  DROP CONSTRAINT IF EXISTS quotation_sales_data_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_development_minutes
  DROP CONSTRAINT IF EXISTS quotation_development_minutes_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_executor_intake
  DROP CONSTRAINT IF EXISTS quotation_executor_intake_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_executor_consolidation
  DROP CONSTRAINT IF EXISTS quotation_executor_consolidation_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_accounting_data
  DROP CONSTRAINT IF EXISTS quotation_accounting_data_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_tasks
  DROP CONSTRAINT IF EXISTS quotation_tasks_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_attachments
  DROP CONSTRAINT IF EXISTS quotation_attachments_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_revisions
  DROP CONSTRAINT IF EXISTS quotation_revisions_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_workflow_events
  DROP CONSTRAINT IF EXISTS quotation_workflow_events_quotation_id_fkey;

ALTER TABLE IF EXISTS public.quotation_line_items
  DROP CONSTRAINT IF EXISTS quotation_line_items_quotation_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_items_workflow_cycle_id_fkey;

ALTER TABLE IF EXISTS public.quotations_snapshot
  DROP CONSTRAINT IF EXISTS quotations_snapshot_quotation_id_fkey;

ALTER TABLE public.quotation_line_qa
  DROP CONSTRAINT IF EXISTS quotation_line_qa_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_qa_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_rnd
  DROP CONSTRAINT IF EXISTS quotation_line_rnd_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_rnd_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_director
  DROP CONSTRAINT IF EXISTS quotation_line_director_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_director_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_rnd_print_plates
  DROP CONSTRAINT IF EXISTS quotation_line_rnd_print_plates_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_sales_product_spec
  DROP CONSTRAINT IF EXISTS quotation_line_sales_product_spec_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_sales_product_spec_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_sales_technical_spec
  DROP CONSTRAINT IF EXISTS quotation_line_sales_technical_spec_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_sales_technical_spec_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_sales_manufactural_spec
  DROP CONSTRAINT IF EXISTS quotation_line_sales_manufactural_spec_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_sales_manufactural_spec_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_sales_package_spec
  DROP CONSTRAINT IF EXISTS quotation_line_sales_package_spec_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_sales_package_spec_li_cycle_quotation_fk;

ALTER TABLE public.quotation_line_execution
  DROP CONSTRAINT IF EXISTS quotation_line_execution_line_item_id_fkey,
  DROP CONSTRAINT IF EXISTS quotation_line_execution_li_cycle_quotation_fk;

-- ---------------------------------------------------------------------------
-- 4. quotations: PK quotation_code (rename from code)
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotations DROP CONSTRAINT IF EXISTS quotations_pkey;

ALTER TABLE public.quotations
  RENAME COLUMN code TO quotation_code;

ALTER TABLE public.quotations DROP COLUMN IF EXISTS id;

ALTER TABLE public.quotations
  ADD CONSTRAINT quotations_pkey PRIMARY KEY (quotation_code);

ALTER TABLE public.quotations
  DROP CONSTRAINT IF EXISTS quotations_code_key;

-- ---------------------------------------------------------------------------
-- 5. quotations_snapshot: PK (quotation_code, version)
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotations_snapshot DROP CONSTRAINT IF EXISTS quotations_snapshot_pkey;

ALTER TABLE public.quotations_snapshot
  DROP COLUMN IF EXISTS quotation_id;

ALTER TABLE public.quotations_snapshot
  ADD COLUMN quotation_code text NOT NULL;

ALTER TABLE public.quotations_snapshot
  ADD CONSTRAINT quotations_snapshot_pkey PRIMARY KEY (quotation_code, version);

ALTER TABLE public.quotations_snapshot
  ADD CONSTRAINT quotations_snapshot_quotation_code_fkey
    FOREIGN KEY (quotation_code)
    REFERENCES public.quotations (quotation_code)
    ON DELETE CASCADE;

DROP INDEX IF EXISTS public.quotations_snapshot_quotation_id_version_idx;

CREATE INDEX quotations_snapshot_quotation_code_version_idx
  ON public.quotations_snapshot (quotation_code, version DESC);

-- ---------------------------------------------------------------------------
-- 6. workflow_cycles + cycle payload: quotation_code
-- ---------------------------------------------------------------------------
ALTER TABLE public.workflow_cycles
  DROP CONSTRAINT IF EXISTS workflow_cycles_quotation_cycle_number_key;

ALTER TABLE public.workflow_cycles
  DROP COLUMN IF EXISTS quotation_id;

ALTER TABLE public.workflow_cycles
  ADD COLUMN quotation_code text NOT NULL;

ALTER TABLE public.workflow_cycles
  ADD CONSTRAINT workflow_cycles_quotation_code_fkey
    FOREIGN KEY (quotation_code)
    REFERENCES public.quotations (quotation_code)
    ON DELETE RESTRICT;

ALTER TABLE public.workflow_cycles
  ADD CONSTRAINT workflow_cycles_quotation_cycle_number_key
    UNIQUE (quotation_code, cycle_number);

DROP INDEX IF EXISTS public.workflow_cycles_quotation_id_idx;

CREATE INDEX workflow_cycles_quotation_code_idx
  ON public.workflow_cycles (quotation_code);

-- cycle payload tables (denormalized quotation_code)
ALTER TABLE public.quotation_customer_snapshots DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_customer_snapshots ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_customer_snapshots
  ADD CONSTRAINT quotation_customer_snapshots_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_customer_snapshots_quotation_id_idx;
CREATE INDEX quotation_customer_snapshots_quotation_code_idx
  ON public.quotation_customer_snapshots (quotation_code);

ALTER TABLE public.quotation_sales_data DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_sales_data ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_sales_data
  ADD CONSTRAINT quotation_sales_data_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_sales_data_quotation_id_idx;
CREATE INDEX quotation_sales_data_quotation_code_idx ON public.quotation_sales_data (quotation_code);

ALTER TABLE public.quotation_development_minutes DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_development_minutes ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_development_minutes
  ADD CONSTRAINT quotation_development_minutes_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_development_minutes_quotation_id_idx;
CREATE INDEX quotation_development_minutes_quotation_code_idx
  ON public.quotation_development_minutes (quotation_code);

ALTER TABLE public.quotation_executor_intake DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_executor_intake ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_executor_intake
  ADD CONSTRAINT quotation_executor_intake_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_executor_intake_quotation_id_idx;
CREATE INDEX quotation_executor_intake_quotation_code_idx
  ON public.quotation_executor_intake (quotation_code);

ALTER TABLE public.quotation_executor_consolidation DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_executor_consolidation ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_executor_consolidation
  ADD CONSTRAINT quotation_executor_consolidation_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_executor_consolidation_quotation_id_idx;
CREATE INDEX quotation_executor_consolidation_quotation_code_idx
  ON public.quotation_executor_consolidation (quotation_code);

ALTER TABLE public.quotation_accounting_data DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_accounting_data ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_accounting_data
  ADD CONSTRAINT quotation_accounting_data_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_accounting_data_quotation_id_idx;
CREATE INDEX quotation_accounting_data_quotation_code_idx
  ON public.quotation_accounting_data (quotation_code);

-- ---------------------------------------------------------------------------
-- 7. quotation_line_items: PK (quotation_code, line_number)
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_line_items DROP CONSTRAINT IF EXISTS quotation_line_items_pkey;
ALTER TABLE public.quotation_line_items
  DROP CONSTRAINT IF EXISTS quotation_line_items_id_cycle_quotation_uniq;
DROP INDEX IF EXISTS public.quotation_line_items_cycle_idx;
DROP INDEX IF EXISTS public.quotation_line_items_quotation_id_idx;

ALTER TABLE public.quotation_line_items
  DROP COLUMN IF EXISTS id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;

ALTER TABLE public.quotation_line_items
  ADD COLUMN quotation_code text NOT NULL;

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_pkey PRIMARY KEY (quotation_code, line_number);

ALTER TABLE public.quotation_line_items
  ADD CONSTRAINT quotation_line_items_quotation_code_fkey
    FOREIGN KEY (quotation_code)
    REFERENCES public.quotations (quotation_code)
    ON DELETE RESTRICT;

CREATE INDEX quotation_line_items_quotation_code_idx
  ON public.quotation_line_items (quotation_code);

-- ---------------------------------------------------------------------------
-- 8. Line children: PK (quotation_code, line_number)
-- ---------------------------------------------------------------------------
-- quotation_line_qa
ALTER TABLE public.quotation_line_qa DROP CONSTRAINT IF EXISTS quotation_line_qa_pkey;
ALTER TABLE public.quotation_line_qa
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_qa
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_qa
  ADD CONSTRAINT quotation_line_qa_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_qa
  ADD CONSTRAINT quotation_line_qa_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_qa_quotation_id_idx;
CREATE INDEX quotation_line_qa_quotation_code_idx ON public.quotation_line_qa (quotation_code);

-- quotation_line_rnd
ALTER TABLE public.quotation_line_rnd DROP CONSTRAINT IF EXISTS quotation_line_rnd_pkey;
ALTER TABLE public.quotation_line_rnd
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_rnd
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_rnd
  ADD CONSTRAINT quotation_line_rnd_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_rnd
  ADD CONSTRAINT quotation_line_rnd_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_rnd_quotation_id_idx;
CREATE INDEX quotation_line_rnd_quotation_code_idx ON public.quotation_line_rnd (quotation_code);

-- quotation_line_director
ALTER TABLE public.quotation_line_director DROP CONSTRAINT IF EXISTS quotation_line_director_pkey;
ALTER TABLE public.quotation_line_director
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_director
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_director
  ADD CONSTRAINT quotation_line_director_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_director
  ADD CONSTRAINT quotation_line_director_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_director_quotation_id_idx;
CREATE INDEX quotation_line_director_quotation_code_idx
  ON public.quotation_line_director (quotation_code);

-- quotation_line_rnd_print_plates
ALTER TABLE public.quotation_line_rnd_print_plates DROP CONSTRAINT IF EXISTS quotation_line_rnd_print_plates_pkey;
ALTER TABLE public.quotation_line_rnd_print_plates
  DROP CONSTRAINT IF EXISTS quotation_line_rnd_print_plates_line_plate_uniq;
ALTER TABLE public.quotation_line_rnd_print_plates
  DROP COLUMN IF EXISTS id,
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_rnd_print_plates
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_rnd_print_plates
  ADD CONSTRAINT quotation_line_rnd_print_plates_pkey
    PRIMARY KEY (quotation_code, line_number, plate_no);
ALTER TABLE public.quotation_line_rnd_print_plates
  ADD CONSTRAINT quotation_line_rnd_print_plates_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_rnd_print_plates_quotation_id_idx;
CREATE INDEX quotation_line_rnd_print_plates_quotation_code_idx
  ON public.quotation_line_rnd_print_plates (quotation_code);

-- BM02 sales region tables
ALTER TABLE public.quotation_line_sales_product_spec DROP CONSTRAINT IF EXISTS quotation_line_sales_product_spec_pkey;
ALTER TABLE public.quotation_line_sales_product_spec
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_sales_product_spec
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_sales_product_spec
  ADD CONSTRAINT quotation_line_sales_product_spec_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_sales_product_spec
  ADD CONSTRAINT quotation_line_sales_product_spec_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_sales_product_spec_quotation_id_idx;
CREATE INDEX quotation_line_sales_product_spec_quotation_code_idx
  ON public.quotation_line_sales_product_spec (quotation_code);

ALTER TABLE public.quotation_line_sales_technical_spec DROP CONSTRAINT IF EXISTS quotation_line_sales_technical_spec_pkey;
ALTER TABLE public.quotation_line_sales_technical_spec
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_sales_technical_spec
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_sales_technical_spec
  ADD CONSTRAINT quotation_line_sales_technical_spec_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_sales_technical_spec
  ADD CONSTRAINT quotation_line_sales_technical_spec_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_sales_technical_spec_quotation_id_idx;
CREATE INDEX quotation_line_sales_technical_spec_quotation_code_idx
  ON public.quotation_line_sales_technical_spec (quotation_code);

ALTER TABLE public.quotation_line_sales_manufactural_spec DROP CONSTRAINT IF EXISTS quotation_line_sales_manufactural_spec_pkey;
ALTER TABLE public.quotation_line_sales_manufactural_spec
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_sales_manufactural_spec
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_sales_manufactural_spec
  ADD CONSTRAINT quotation_line_sales_manufactural_spec_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_sales_manufactural_spec
  ADD CONSTRAINT quotation_line_sales_manufactural_spec_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_sales_manufactural_spec_quotation_id_idx;
CREATE INDEX quotation_line_sales_manufactural_spec_quotation_code_idx
  ON public.quotation_line_sales_manufactural_spec (quotation_code);

ALTER TABLE public.quotation_line_sales_package_spec DROP CONSTRAINT IF EXISTS quotation_line_sales_package_spec_pkey;
ALTER TABLE public.quotation_line_sales_package_spec
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_sales_package_spec
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_sales_package_spec
  ADD CONSTRAINT quotation_line_sales_package_spec_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_sales_package_spec
  ADD CONSTRAINT quotation_line_sales_package_spec_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_sales_package_spec_quotation_id_idx;
CREATE INDEX quotation_line_sales_package_spec_quotation_code_idx
  ON public.quotation_line_sales_package_spec (quotation_code);

ALTER TABLE public.quotation_line_execution DROP CONSTRAINT IF EXISTS quotation_line_execution_pkey;
ALTER TABLE public.quotation_line_execution
  DROP COLUMN IF EXISTS line_item_id,
  DROP COLUMN IF EXISTS workflow_cycle_id,
  DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_line_execution
  ADD COLUMN quotation_code text NOT NULL,
  ADD COLUMN line_number integer NOT NULL;
ALTER TABLE public.quotation_line_execution
  ADD CONSTRAINT quotation_line_execution_pkey PRIMARY KEY (quotation_code, line_number);
ALTER TABLE public.quotation_line_execution
  ADD CONSTRAINT quotation_line_execution_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_line_execution_quotation_id_idx;
CREATE INDEX quotation_line_execution_quotation_code_idx
  ON public.quotation_line_execution (quotation_code);

-- ---------------------------------------------------------------------------
-- 9. Tasks, revisions, workflow events: quotation_code
-- ---------------------------------------------------------------------------
ALTER TABLE public.quotation_tasks DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_tasks ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_tasks
  ADD CONSTRAINT quotation_tasks_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_tasks_quotation_id_idx;
CREATE INDEX quotation_tasks_quotation_code_idx ON public.quotation_tasks (quotation_code);

ALTER TABLE public.quotation_revisions
  DROP CONSTRAINT IF EXISTS quotation_revisions_quotation_revision_number_key;

ALTER TABLE public.quotation_revisions DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_revisions ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_revisions
  ADD CONSTRAINT quotation_revisions_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
ALTER TABLE public.quotation_revisions
  ADD CONSTRAINT quotation_revisions_quotation_revision_number_key
    UNIQUE (quotation_code, revision_number);
DROP INDEX IF EXISTS public.quotation_revisions_quotation_id_idx;
CREATE INDEX quotation_revisions_quotation_code_idx ON public.quotation_revisions (quotation_code);

ALTER TABLE public.quotation_workflow_events DROP COLUMN IF EXISTS quotation_id;
ALTER TABLE public.quotation_workflow_events ADD COLUMN quotation_code text NOT NULL;
ALTER TABLE public.quotation_workflow_events
  ADD CONSTRAINT quotation_workflow_events_quotation_code_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT;
DROP INDEX IF EXISTS public.quotation_workflow_events_quotation_action_at_idx;
CREATE INDEX quotation_workflow_events_quotation_code_action_at_idx
  ON public.quotation_workflow_events (quotation_code, action_at DESC);

-- ---------------------------------------------------------------------------
-- 10. quotation_attachments (minimal schema)
-- ---------------------------------------------------------------------------
DROP TABLE IF EXISTS public.quotation_attachments;

CREATE TABLE public.quotation_attachments (
  quotation_code text NOT NULL,
  line_number integer NOT NULL CHECK (line_number >= 1),
  section public.attachment_section_enum NOT NULL,
  attachment text NOT NULL,
  object_key text NOT NULL,
  mime_type text,
  file_size_bytes bigint NOT NULL,
  uploaded_by text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  CONSTRAINT quotation_line_number_attachment_pkey
    PRIMARY KEY (quotation_code, line_number, section, attachment),
  CONSTRAINT quotation_attachments_line_fkey
    FOREIGN KEY (quotation_code, line_number)
    REFERENCES public.quotation_line_items (quotation_code, line_number)
    ON DELETE RESTRICT,
  CONSTRAINT quotation_attachments_quotation_code_fkey
    FOREIGN KEY (quotation_code)
    REFERENCES public.quotations (quotation_code)
    ON DELETE RESTRICT
);

CREATE INDEX quotation_attachments_quotation_code_idx
  ON public.quotation_attachments (quotation_code);

CREATE INDEX quotation_attachments_active_section_idx
  ON public.quotation_attachments (quotation_code, line_number, section)
  WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- 11. audit_events: quotation_code replaces quotation_id
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.audit_events_quotation_id_occurred_at_idx;

ALTER TABLE public.audit_events
  DROP COLUMN IF EXISTS quotation_id;

ALTER TABLE public.audit_events
  ADD COLUMN quotation_code text;

CREATE INDEX audit_events_quotation_code_occurred_at_idx
  ON public.audit_events (quotation_code, occurred_at DESC)
  WHERE quotation_code IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 12. audit.capture_row_change — natural keys (based on 029)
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

-- ---------------------------------------------------------------------------
-- 13. Reattach quotation audit triggers
-- ---------------------------------------------------------------------------
CREATE TRIGGER quotations_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotations
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER workflow_cycles_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.workflow_cycles
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_customer_snapshots_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_customer_snapshots
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_sales_data_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_sales_data
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_development_minutes_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_development_minutes
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_executor_intake_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_executor_intake
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_executor_consolidation_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_executor_consolidation
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_accounting_data_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_accounting_data
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_items_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_items
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_qa_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_qa
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_rnd_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_rnd
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_director_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_director
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_line_rnd_print_plates_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_line_rnd_print_plates
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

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

CREATE TRIGGER quotation_tasks_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_tasks
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_attachments_audit_row_change
  AFTER INSERT OR UPDATE OR DELETE ON public.quotation_attachments
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_revisions_audit_row_change
  AFTER INSERT ON public.quotation_revisions
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

CREATE TRIGGER quotation_workflow_events_audit_row_change
  AFTER INSERT ON public.quotation_workflow_events
  FOR EACH ROW
  EXECUTE FUNCTION audit.capture_row_change();

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '032_quotation_natural_keys is forward-only';
END
$$;