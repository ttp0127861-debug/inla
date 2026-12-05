-- Up Migration
-- Quotation code becomes QUO-YYMMDD-XXX-NNN: per-user daily sequence 001–999 (was 01–99).
-- Codes already issued (…-01 … …-99) are not rewritten; both widths stay valid.
-- Only next_quotation_code changes: pad the sequence to 3 digits, raise the daily limit to 999.
-- quotation_code_daily.last_seq is an integer with CHECK (last_seq >= 1), so the table needs no change.

CREATE OR REPLACE FUNCTION public.next_quotation_code(p_sales_username text, p_user_id text)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_user text := lower(btrim(coalesce(p_sales_username, '')));
  v_digits text := regexp_replace(coalesce(btrim(p_user_id), ''), '[^0-9]', '', 'g');
  v_xxx text;
  v_local date := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_seq integer;
BEGIN
  IF v_user = '' THEN
    RAISE EXCEPTION 'next_quotation_code: sales username is required';
  END IF;

  IF v_digits = '' THEN
    v_xxx := '000';
  ELSE
    v_xxx := lpad(right(v_digits, 3), 3, '0');
  END IF;

  INSERT INTO public.quotation_code_daily (biz_date, sales_username, last_seq)
  VALUES (v_local, v_user, 1)
  ON CONFLICT (biz_date, sales_username) DO UPDATE
  SET last_seq = public.quotation_code_daily.last_seq + 1
  RETURNING last_seq INTO v_seq;

  IF v_seq > 999 THEN
    RAISE EXCEPTION
      '048: quotation code daily limit exceeded for % on % (Asia/Ho_Chi_Minh)',
      v_user, v_local;
  END IF;

  RETURN 'QUO-' || to_char(v_local, 'YYMMDD') || '-' || v_xxx || '-' || lpad(v_seq::text, 3, '0');
END;
$$;

COMMENT ON FUNCTION public.next_quotation_code(text, text) IS
  'Next quotation_code QUO-YYMMDD-XXX-NNN for one sales user (NNN 001-999). App must call this on INSERT; there is no column default.';

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '048_quotation_code_seq_3digits is forward-only';
END
$$;
