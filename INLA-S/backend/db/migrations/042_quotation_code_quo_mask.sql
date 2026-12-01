-- Up Migration
-- New quotation codes are QUO-YYMMDD-XXX-NN (Asia/Ho_Chi_Minh date, last 3 digits
-- of the sales user id, per-user daily sequence 01–99).
-- Existing quotation_code values (BG-yymmdd-NNN, BG-######) are not rewritten.
-- quotation_code_seq stays; it is not used for new codes.
--
-- quotations.quotation_code has no DEFAULT. On INSERT the app must set
--   quotation_code = public.next_quotation_code(sales_username, user_id)
-- The no-argument function cannot see the user, so it is removed.

ALTER TABLE public.quotations
  ALTER COLUMN quotation_code DROP DEFAULT;

DROP FUNCTION public.next_quotation_code();

DROP TABLE public.quotation_code_daily;

CREATE TABLE public.quotation_code_daily (
  biz_date date NOT NULL,
  sales_username text NOT NULL,
  last_seq integer NOT NULL,
  CONSTRAINT quotation_code_daily_pkey PRIMARY KEY (biz_date, sales_username),
  CONSTRAINT quotation_code_daily_sales_username_chk
    CHECK (
      sales_username = lower(sales_username)
      AND sales_username = btrim(sales_username)
      AND sales_username <> ''
    ),
  CONSTRAINT quotation_code_daily_last_seq_chk
    CHECK (last_seq >= 1)
);

CREATE FUNCTION public.next_quotation_code(p_sales_username text, p_user_id text)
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

  IF v_seq > 99 THEN
    RAISE EXCEPTION
      '042: quotation code daily limit exceeded for % on % (Asia/Ho_Chi_Minh)',
      v_user, v_local;
  END IF;

  RETURN 'QUO-' || to_char(v_local, 'YYMMDD') || '-' || v_xxx || '-' || lpad(v_seq::text, 2, '0');
END;
$$;

COMMENT ON FUNCTION public.next_quotation_code(text, text) IS
  'Next quotation_code QUO-YYMMDD-XXX-NN for one sales user. App must call this on INSERT; there is no column default.';

ALTER TABLE public.quotation_sales_data
  DROP COLUMN customer_request_no;

-- Down Migration

DO $$
BEGIN
  RAISE EXCEPTION '042_quotation_code_quo_mask is forward-only';
END
$$;
