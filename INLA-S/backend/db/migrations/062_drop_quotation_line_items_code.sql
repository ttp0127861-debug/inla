-- Up Migration
-- Bỏ hẳn FGCODE (user decision 2026-12-08): cột `quotation_line_items.code` («mã thùng», `033` tạo là `fg_code`,
-- `034` đổi tên thành `code`) không còn trên UI, API và DB. Không view / function / trigger nào đọc cột này;
-- audit (`013`) chỉ lưu JSON của dòng nên không cần sửa. Dữ liệu cột bị xóa, không giữ bản sao.

ALTER TABLE public.quotation_line_items DROP COLUMN IF EXISTS code;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '062_drop_quotation_line_items_code is forward-only';
END
$$;
