/**
 * Luật dữ liệu R&D của một dòng (QUO-07), dùng chung cho:
 * - PUT `/quotations/{code}/rnd` (mọi lần lưu, mỗi dòng gửi `includesRndDetail: true`),
 * - `validateRndCompleteForQuotation` (R&D hoàn thành task chung `qa_rnd_review`).
 *
 * File thuần: không gọi DB, không require package ngoài (seed dev có thể require bằng đường dẫn tương đối).
 */
const { RND_INTEGER_RULES, RND_PLATE_COUNT, RND_TRAME_VALUES } = require("./rndLineColumns");

const ANILOX_RE = /^\d{1,4}$/;

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function nonNegativeMoney(value) {
  if (value == null || value === "" || typeof value === "boolean") return false;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0;
}

function intInRange(value, key) {
  if (value == null || value === "" || typeof value === "boolean") return false;
  const rule = RND_INTEGER_RULES[key];
  const n = Number(value);
  return Number.isInteger(n) && n >= rule.min && n <= rule.max;
}

function cellText(value) {
  return value == null ? "" : String(value).trim();
}

/**
 * Message lỗi (tiếng Việt, kiểu «Dòng n — …») hoặc `null` khi dòng hợp lệ.
 * `line`: object API camelCase (`productionPlan`, `printingPlateCost`, `palletLayers`, `printPlates`, …).
 */
function rndLineRuleError(line) {
  const n = line?.lineNumber;
  if (!nonNegativeMoney(line.printingPlateCost)) return `Dòng ${n} — Nhập Chi phí bản in (số ≥ 0)`;
  if (!nonNegativeMoney(line.dieCost)) return `Dòng ${n} — Nhập Chi phí khuôn bế (số ≥ 0)`;
  if (!nonEmptyText(line.productionPlan)) return `Dòng ${n} — Nhập Phương án sản xuất`;
  if (!intInRange(line.palletCartonsPerLayer, "palletCartonsPerLayer")) {
    return `Dòng ${n} — Chọn số thùng/lớp pallet (10–16)`;
  }
  if (!intInRange(line.palletLayers, "palletLayers")) return `Dòng ${n} — Chọn số lớp pallet (4–7)`;
  if (!intInRange(line.palletWrapRounds, "palletWrapRounds")) {
    return `Dòng ${n} — Số vòng màng phim không hợp lệ (0–10)`;
  }
  const plates = Array.isArray(line.printPlates) ? line.printPlates : [];
  if (plates.length > RND_PLATE_COUNT) return `Dòng ${n} — Tối đa ${RND_PLATE_COUNT} bảng in`;
  for (const plate of plates) {
    const label = `Dòng ${n} — Bảng in P${plate?.plateNo}`;
    const anilox = cellText(plate?.anilox);
    if (anilox && !ANILOX_RE.test(anilox)) return `${label}: Anilox chỉ gồm chữ số, tối đa 4 ký tự`;
    const trame = cellText(plate?.trame);
    if (trame && !RND_TRAME_VALUES.includes(trame)) return `${label}: Trame phải là 50, 55, …, 100`;
  }
  return null;
}

module.exports = { rndLineRuleError };
