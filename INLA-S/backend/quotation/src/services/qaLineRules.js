/**
 * Luật dữ liệu QA của một dòng (QUO-06), dùng chung cho:
 * - PUT `/quotations/{code}/qa` (mọi lần lưu, mỗi dòng gửi `includesQaDetail: true`),
 * - `validateQaCompleteForQuotation` (complete task chung `qa_rnd_review`),
 * - seed dev (`backend/db/seeds/dev/seed-quotations-dev.js`) trước khi insert.
 *
 * File thuần: không gọi DB, không require package ngoài. Seed của `backend/db` require file này
 * bằng đường dẫn tương đối, nên đừng thêm phụ thuộc vào `inla-s-db` hay `../lib/http` ở đây.
 */
const { MOISTURE_RESISTANCE_VALUES, MOISTURE_RESISTANCE_NONE } = require("./bm02LineLiterals");

/** Số ô lớp giấy của một kết cấu (cố định, khớp `paperStructure1..7` của Sales). */
const QA_PAPER_LAYER_SLOTS = 7;
/** Số kết cấu giấy tối đa trên một dòng. */
const QA_MAX_PAPER_STRUCTURES = 5;
const QA_LAYER_COUNTS = [2, 3, 5, 7];

function nonEmptyText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function cellText(value) {
  return value == null ? "" : String(value).trim();
}

/**
 * Trả về message lỗi (tiếng Việt, kiểu «Dòng n — …») hoặc `null` khi dòng hợp lệ.
 * `line`: object API camelCase (`runBurstStandard`, `runMoistureResistance`, `runPaperStructures`, …).
 * `layerCount`: N của dòng Sales (`quotation_line_items.layer_count`).
 */
function qaLineRuleError(line, layerCount) {
  const n = line?.lineNumber;
  const layers = Number(layerCount);
  if (!QA_LAYER_COUNTS.includes(layers)) {
    return `Dòng ${n} — Số lớp của dòng Sales phải là 2, 3, 5 hoặc 7 trước khi QA lưu.`;
  }
  if (!nonEmptyText(line.runBurstStandard)) return `Dòng ${n} — Nhập Bục`;
  if (!nonEmptyText(line.runCompressionStandard)) return `Dòng ${n} — Nhập Nén`;

  const moisture = cellText(line.runMoistureResistance);
  if (!moisture) return `Dòng ${n} — Chọn Chống thấm`;
  if (!MOISTURE_RESISTANCE_VALUES.includes(moisture)) return `Dòng ${n} — Chống thấm không hợp lệ`;
  const tc = line.runMoistureResistanceTc;
  if (moisture === MOISTURE_RESISTANCE_NONE) {
    if (tc != null) return `Dòng ${n} — TC chống thấm phải để trống khi Không chống thấm`;
  } else if (tc == null || !Number.isFinite(Number(tc)) || Number(tc) <= 0) {
    return `Dòng ${n} — Nhập TC chống thấm (lớn hơn 0)`;
  }

  const sets = line.runPaperStructures;
  if (!Array.isArray(sets) || sets.length === 0) return `Dòng ${n} — Nhập ít nhất 1 kết cấu giấy`;
  if (sets.length > QA_MAX_PAPER_STRUCTURES) {
    return `Dòng ${n} — Tối đa ${QA_MAX_PAPER_STRUCTURES} kết cấu giấy`;
  }
  for (let si = 0; si < sets.length; si++) {
    const set = sets[si];
    const label = `Dòng ${n} — Kết cấu giấy ${si + 1}`;
    if (!set || typeof set !== "object" || Array.isArray(set)) return `${label}: dữ liệu không hợp lệ`;
    const types = Array.isArray(set.paperTypes) ? set.paperTypes : [];
    const weights = Array.isArray(set.basisWeights) ? set.basisWeights : [];
    if (types.length > QA_PAPER_LAYER_SLOTS || weights.length > QA_PAPER_LAYER_SLOTS) {
      return `${label}: tối đa ${QA_PAPER_LAYER_SLOTS} lớp`;
    }
    for (let li = 0; li < QA_PAPER_LAYER_SLOTS; li++) {
      const type = cellText(types[li]);
      const weight = cellText(weights[li]);
      if (li < layers) {
        if (!type) return `${label}, lớp ${li + 1}: nhập loại giấy`;
        if (!weight) return `${label}, lớp ${li + 1}: nhập định lượng`;
      } else if (type || weight) {
        return `${label}, lớp ${li + 1}: phải để trống (dòng có ${layers} lớp)`;
      }
    }
  }
  return null;
}

module.exports = {
  QA_PAPER_LAYER_SLOTS,
  QA_MAX_PAPER_STRUCTURES,
  qaLineRuleError,
};
