-- Up Migration
-- QUO-06 chốt form QA: QA chỉ nhập bộ chỉ tiêu `run_*` và kết cấu giấy `run_paper_structures` (1–5 set).
-- Thêm chống thấm phía QA (`run_moisture_resistance`, `run_moisture_resistance_tc`); cùng 4 giá trị như
-- Sales nhưng không thêm CHECK: luật kiểm ở app (PUT QA + complete `qa_rnd_review`), giống Sales từ `043`.
-- Bỏ các cột QA không còn dùng (mẫu chuẩn, KCG, đánh giá chất lượng, 14 cột giấy phẳng + 14 cột `run_*` giấy).
-- Không viết lại dữ liệu QA cũ; snapshot revision cũ giữ key cũ.
-- Không view, hàm hay trigger nào tham chiếu các cột này (`quotation_line_items_flat_v` đã bỏ ở `032`;
-- audit dùng to_jsonb(NEW/OLD)).

ALTER TABLE public.quotation_line_items_qa
  ADD COLUMN run_moisture_resistance text,
  ADD COLUMN run_moisture_resistance_tc numeric(18,2);

ALTER TABLE public.quotation_line_items_qa
  DROP COLUMN quality_assessment_result,
  DROP COLUMN quality_requirements,
  DROP COLUMN qa_note,
  DROP COLUMN burst_standard,
  DROP COLUMN compression_standard,
  DROP COLUMN weight_limit_standard,
  DROP COLUMN kcg_standard,
  DROP COLUMN kcg_qa_sx_proposal_1,
  DROP COLUMN kcg_qa_sx_proposal_2,
  DROP COLUMN kcg_qa_sx_proposal_3,
  DROP COLUMN edge_crush_standard,
  DROP COLUMN slip_angle_standard,
  DROP COLUMN waterproof_standard,
  DROP COLUMN face_paper_type,
  DROP COLUMN face_basis_weight,
  DROP COLUMN flute_paper_type,
  DROP COLUMN flute_basis_weight,
  DROP COLUMN middle_paper_type,
  DROP COLUMN middle_basis_weight,
  DROP COLUMN flute2_paper_type,
  DROP COLUMN flute2_basis_weight,
  DROP COLUMN middle2_paper_type,
  DROP COLUMN middle2_basis_weight,
  DROP COLUMN flute3_paper_type,
  DROP COLUMN flute3_basis_weight,
  DROP COLUMN bottom_paper_type,
  DROP COLUMN bottom_basis_weight,
  DROP COLUMN run_quality_assessment_result,
  DROP COLUMN run_kcg_standard,
  DROP COLUMN run_waterproof_standard,
  DROP COLUMN run_kcg_qa_sx_proposal_1,
  DROP COLUMN run_face_paper_type,
  DROP COLUMN run_face_basis_weight,
  DROP COLUMN run_flute_paper_type,
  DROP COLUMN run_flute_basis_weight,
  DROP COLUMN run_middle_paper_type,
  DROP COLUMN run_middle_basis_weight,
  DROP COLUMN run_flute2_paper_type,
  DROP COLUMN run_flute2_basis_weight,
  DROP COLUMN run_middle2_paper_type,
  DROP COLUMN run_middle2_basis_weight,
  DROP COLUMN run_flute3_paper_type,
  DROP COLUMN run_flute3_basis_weight,
  DROP COLUMN run_bottom_paper_type,
  DROP COLUMN run_bottom_basis_weight;

COMMENT ON COLUMN public.quotation_line_items_qa.run_moisture_resistance IS
  'QA Chống thấm (QUO-06): một trong 4 giá trị như quotation_line_items_sales.moisture_resistance; kiểm ở app.';
COMMENT ON COLUMN public.quotation_line_items_qa.run_moisture_resistance_tc IS
  'QA TC chống thấm: > 0 khi có chống thấm, NULL khi «Không chống thấm»; kiểm ở app.';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '052_qa_form_logic is forward-only';
END
$$;
