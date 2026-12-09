-- Up Migration
-- Gửi lại báo giá (re-submit, user decision 2026-12-09): kết quả EXECUTOR của từng SKU nằm trên
-- `quotation_line_execution` (một dòng / SKU, không theo chu kỳ). Mở chu kỳ gửi lại xóa giá, cờ từ chối và lý do
-- trên bảng đó để EXECUTOR tổng hợp lại. Trước khi xóa, app chụp kết quả của chu kỳ vừa kết thúc vào bảng này
-- (cùng transaction với `POST /quotations/{code}/resubmit/prepare`) để form nháp gửi lại và tab «Kết quả»
-- hiện «Kết quả vòng trước». INSERT-only.
-- SKU nào mang từ vòng trước được tính bằng `quotation_line_items.created_at` < `workflow_cycles.created_at` của
-- chu kỳ gửi lại (không cần cột mới). Báo giá đã gửi lại trước migration này không có bản chụp (không backfill được:
-- giá trị cũ đã bị xóa).

CREATE TABLE public.quotation_cycle_line_results (
  cycle_id uuid NOT NULL,
  quotation_code text NOT NULL,
  line_number integer NOT NULL,
  item_name text,
  unit_price numeric(18, 2),
  executor_rejected boolean NOT NULL DEFAULT false,
  executor_rejection_reason text,
  captured_at timestamptz NOT NULL DEFAULT now(),
  captured_by text,
  CONSTRAINT quotation_cycle_line_results_pkey PRIMARY KEY (cycle_id, line_number),
  CONSTRAINT quotation_cycle_line_results_line_number_chk CHECK (line_number >= 1),
  CONSTRAINT quotation_cycle_line_results_cycle_fkey
    FOREIGN KEY (cycle_id) REFERENCES public.workflow_cycles (id) ON DELETE RESTRICT,
  CONSTRAINT quotation_cycle_line_results_quotation_fkey
    FOREIGN KEY (quotation_code) REFERENCES public.quotations (quotation_code) ON DELETE RESTRICT
);

CREATE INDEX quotation_cycle_line_results_quotation_code_idx
  ON public.quotation_cycle_line_results (quotation_code, cycle_id);

CREATE FUNCTION public.quotation_cycle_line_results_insert_only()
RETURNS trigger
LANGUAGE plpgsql
AS $cyc_res$
BEGIN
  RAISE EXCEPTION 'quotation_cycle_line_results is insert-only';
END;
$cyc_res$;

CREATE TRIGGER quotation_cycle_line_results_reject_mutation
  BEFORE UPDATE OR DELETE ON public.quotation_cycle_line_results
  FOR EACH ROW
  EXECUTE FUNCTION public.quotation_cycle_line_results_insert_only();

COMMENT ON TABLE public.quotation_cycle_line_results IS
  'Kết quả EXECUTOR từng SKU của một chu kỳ đã kết thúc, chụp khi Sales mở chu kỳ gửi lại (re-submit). INSERT-only.';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '063_cycle_line_results is forward-only';
END
$$;
