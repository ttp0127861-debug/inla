const { getPrincipal } = require("../middleware/auth");

/**
 * Đơn giá EXECUTOR (`unitPrice`) và giá bán thực tế (`actualUnitPrice`, luôn ≥ đơn giá nên để lộ đơn giá) chỉ cho
 * nhóm nghiệp vụ liên quan giá xem. QA và R&D không xem được (user 2026-12-11). Quyền là HỢP các nhóm: user vừa QA vừa EXECUTOR/SALES/… vẫn xem được.
 */
const EXECUTOR_PRICE_VIEW_GROUPS = ["ADMIN", "DIRECTOR", "EXECUTOR", "SALES", "ACCOUNTING"];

function canViewExecutorPrice(event) {
  const groups = getPrincipal(event).groups || [];
  return EXECUTOR_PRICE_VIEW_GROUPS.some((group) => groups.includes(group));
}

/** Khóa camelCase (API) và snake_case (jsonb audit/snapshot do trigger DB chụp). */
const PRICE_KEYS = new Set(["unitPrice", "unit_price", "actualUnitPrice", "sales_actual_unit_price"]);

/** Bản sao sâu của `value` với mọi khóa giá (`PRICE_KEYS`) thành null (landing, closingData, line item, vòng trước). */
function redactUnitPrice(value) {
  if (Array.isArray(value)) return value.map(redactUnitPrice);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, child] of Object.entries(value)) {
      out[key] = PRICE_KEYS.has(key) ? null : redactUnitPrice(child);
    }
    return out;
  }
  return value;
}

/**
 * Áp ở cổng ra của Lambda: mọi response JSON thành công trả cho người không được xem đơn giá EXECUTOR
 * đều bị xóa các khóa giá, nên đường đọc nào (landing, chi tiết, dòng EXECUTOR, Hoàn thành task…) cũng không lộ.
 */
function applyPriceVisibility(event, response) {
  if (!response || response.statusCode < 200 || response.statusCode >= 300) return response;
  if (typeof response.body !== "string" || ![...PRICE_KEYS].some((key) => response.body.includes(key))) return response;
  if (canViewExecutorPrice(event)) return response;
  let parsed;
  try {
    parsed = JSON.parse(response.body);
  } catch {
    return response;
  }
  return { ...response, body: JSON.stringify(redactUnitPrice(parsed)) };
}

module.exports = { EXECUTOR_PRICE_VIEW_GROUPS, canViewExecutorPrice, redactUnitPrice, applyPriceVisibility };
