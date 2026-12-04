-- Up Migration
-- Chống tạo nháp trùng khi client gửi lại POST /quotations (mất phản hồi nhưng server đã lưu).
-- Client sinh một UUID cho mỗi lần Lưu nháp tạo mới và gửi lại đúng UUID đó khi Thử lại.
-- Header không đổi nghiệp vụ; không thêm vào compare-for-append của quotations_snapshot.

ALTER TABLE public.quotations
  ADD COLUMN client_request_id uuid;

COMMENT ON COLUMN public.quotations.client_request_id IS
  'UUID client gửi khi tạo nháp (POST /quotations). Gửi lại cùng UUID trả về nháp đã tạo, không tạo mới.';

CREATE UNIQUE INDEX quotations_client_request_id_key
  ON public.quotations (client_request_id)
  WHERE client_request_id IS NOT NULL;

-- Down Migration
DO $$
BEGIN
  RAISE EXCEPTION '047_quotation_client_request_id is forward-only';
END
$$;
