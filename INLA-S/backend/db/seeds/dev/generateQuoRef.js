/**
 * Mirror of `frontend/src/lib/generateQuoRef.ts` for dev quotation seeds.
 * customer_request_no = QUO-{yymmdd}-{saleId3}-{seq2} (per sales user, per VN calendar day).
 */

/** Dev Cognito `custom:userId` — last 3 digits drive the QUO segment (see FE saleId3DigitsFromUserId). */
const DEV_SALES_USER_ID = {
  "sales.ton@inla.vn": "100963",
  "sales.phuong@inla.vn": "100247",
  "sales.vu@inla.vn": "100108",
  "sales.hiep@inla.vn": "100517",
  "sales.dai@inla.vn": "100901",
  "sales.lam@inla.vn": "100334",
};

function saleId3DigitsFromUserId(userId) {
  const raw = userId === null || userId === undefined ? "" : String(userId).trim();
  if (!raw) return "000";
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "000";
  return digits.slice(-3).padStart(3, "0");
}

/** YYMMDD — Asia/Ho_Chi_Minh (aligns with `next_quotation_code()` biz date). */
function formatQuoYymmdd(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return `${parts.year}${parts.month}${parts.day}`;
}

function quoMaskedSegment(yymmdd, saleId3, dailySeq) {
  const seq2 = String(Math.min(Math.max(dailySeq, 1), 99)).padStart(2, "0");
  return `${yymmdd}-${saleId3.padStart(3, "0")}-${seq2}`;
}

function formatQuoCustomerRequestNo(maskedSegment) {
  const body = maskedSegment.trim();
  if (!body) return "";
  return body.toUpperCase().startsWith("QUO-") ? body : `QUO-${body}`;
}

function dailyKey(username, yymmdd) {
  return `${username.trim().toLowerCase()}:${yymmdd}`;
}

/**
 * In-memory equivalent of FE `nextQuotationDailySequence` (localStorage).
 * @param {{ byUserDay: Map<string, number> }} state
 */
function nextQuotationDailySequence(username, yymmdd, state) {
  if (!username.trim()) return 1;
  const key = dailyKey(username, yymmdd);
  const prev = state.byUserDay.get(key) ?? 0;
  const next = prev > 0 ? prev + 1 : 1;
  const capped = Math.min(next, 99);
  state.byUserDay.set(key, capped);
  return capped;
}

function newQuoCustomerRequestNo(salesUsername, userId, state, now = new Date()) {
  const yymmdd = formatQuoYymmdd(now);
  const saleId = saleId3DigitsFromUserId(userId);
  const seq = nextQuotationDailySequence(salesUsername, yymmdd, state);
  return formatQuoCustomerRequestNo(quoMaskedSegment(yymmdd, saleId, seq));
}

function resolveDevSalesUserId(salesUsername) {
  return DEV_SALES_USER_ID[salesUsername] ?? null;
}

module.exports = {
  DEV_SALES_USER_ID,
  newQuoCustomerRequestNo,
  resolveDevSalesUserId,
  formatQuoYymmdd,
  saleId3DigitsFromUserId,
};