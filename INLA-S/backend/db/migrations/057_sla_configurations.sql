-- Up Migration
-- Cấu hình SLA do Admin quản lý (SLA spec §8, ADM-06..08). Mỗi lần lưu là một phiên bản mới (INSERT-only) với
-- thời điểm hiệu lực Admin chọn. Task tạo lúc T dùng phiên bản có effective_from <= T mới nhất của loại task đó
-- (hòa thì id lớn hơn thắng). Task vẫn lưu bản chụp sla_duration_hours (LIFE-006), thêm sla_configuration_id để
-- biết đã dùng phiên bản nào. Ngưỡng cảnh báo cố định 50% (ADM-008), không lưu.

CREATE TABLE public.sla_configurations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_type public.task_type_enum NOT NULL,
  new_hours numeric(10, 2) NOT NULL,
  resubmit_hours numeric(10, 2) NOT NULL,
  effective_from timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL,
  CONSTRAINT sla_configurations_task_type_chk
    CHECK (task_type::text IN ('qa_rnd_review', 'executor_consolidation')),
  CONSTRAINT sla_configurations_new_hours_chk CHECK (new_hours > 0),
  CONSTRAINT sla_configurations_resubmit_hours_chk CHECK (resubmit_hours > 0)
);

CREATE INDEX sla_configurations_lookup_idx
  ON public.sla_configurations (task_type, effective_from DESC, id DESC);

CREATE FUNCTION public.sla_configurations_insert_only()
RETURNS trigger
LANGUAGE plpgsql
AS $sla_cfg$
BEGIN
  RAISE EXCEPTION 'sla_configurations is insert-only';
END;
$sla_cfg$;

CREATE TRIGGER sla_configurations_reject_mutation
  BEFORE UPDATE OR DELETE ON public.sla_configurations
  FOR EACH ROW
  EXECUTE FUNCTION public.sla_configurations_insert_only();

COMMENT ON TABLE public.sla_configurations IS
  'Phiên bản cấu hình SLA theo loại task (giờ luồng Mới / Re-submit, thời điểm hiệu lực). INSERT-only; bảng này cũng là lịch sử cấu hình.';

-- Giá trị đang dùng trong code trước 057: qa_rnd_review 5 / 2 giờ, executor_consolidation 2 / 2 giờ.
INSERT INTO public.sla_configurations (task_type, new_hours, resubmit_hours, effective_from, created_by)
VALUES
  ('qa_rnd_review', 5, 2, now(), 'system:migration-057'),
  ('executor_consolidation', 2, 2, now(), 'system:migration-057');

/*
 * Phiên bản hiệu lực tại p_at cho loại task và số giờ theo loại chu kỳ. Không có phiên bản nào → lỗi
 * SLA_CONFIGURATION_MISSING (SLA §9.1: không tạo task, rollback cả transition).
 */
CREATE FUNCTION public.sla_task_hours(
  p_task_type public.task_type_enum,
  p_cycle_type public.cycle_type_enum,
  p_at timestamptz
)
RETURNS TABLE (configuration_id bigint, duration_hours numeric)
LANGUAGE plpgsql
STABLE
AS $sla_hours$
DECLARE
  v_row public.sla_configurations%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.sla_configurations c
  WHERE c.task_type = p_task_type AND c.effective_from <= p_at
  ORDER BY c.effective_from DESC, c.id DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SLA_CONFIGURATION_MISSING: no SLA configuration for % at %', p_task_type, p_at
      USING ERRCODE = 'P0001';
  END IF;
  configuration_id := v_row.id;
  duration_hours := CASE WHEN p_cycle_type = 're_submit' THEN v_row.resubmit_hours ELSE v_row.new_hours END;
  RETURN NEXT;
END;
$sla_hours$;

ALTER TABLE public.quotation_tasks
  ADD COLUMN sla_configuration_id bigint
    CONSTRAINT quotation_tasks_sla_configuration_fkey
    REFERENCES public.sla_configurations (id) ON DELETE RESTRICT;

COMMENT ON COLUMN public.quotation_tasks.sla_configuration_id IS
  'Phiên bản sla_configurations dùng khi tạo task (NULL với task tạo trước 057).';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '057_sla_configurations is forward-only';
END
$$;
