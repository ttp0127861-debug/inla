-- Up Migration
-- Khách hàng quyết định bỏ phần header của form BM02 khi thiết kế phần mềm: báo giá không có
-- ghi chú yêu cầu chung (SAL-03), mô tả in chung (SAL-19), nơi giao / thời gian giao mong muốn
-- (SAL-23/24) hay yêu cầu bổ sung (SAL-25) ở mức chu kỳ. Ghi chú và nơi giao nhập theo từng dòng
-- (`quotation_line_items_sales.sales_line_note`, `delivery_location`). UI chưa từng có ô nhập
-- cho 5 cột này nên không có dữ liệu nghiệp vụ cần chuyển.
-- Không view, hàm hay trigger nào tham chiếu các cột này (audit dùng to_jsonb(NEW/OLD)).

ALTER TABLE public.quotation_sales_data
  DROP COLUMN sales_note,
  DROP COLUMN printing_description,
  DROP COLUMN delivery_location,
  DROP COLUMN desired_delivery_time,
  DROP COLUMN additional_requirements;

-- Down Migration
DO $$
BEGIN
  RAISE EXCEPTION '049_drop_quotation_sales_header_fields is forward-only';
END
$$;
