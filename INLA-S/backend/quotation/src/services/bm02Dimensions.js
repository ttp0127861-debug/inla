/** BM02 outer dimension rule used by submit (QUO-02): at least two outer sides > 0. Inner dimensions are optional. */

function outerAtLeastTwo(l, w, h) {
  return [l, w, h].filter((v) => v != null && Number(v) > 0).length >= 2;
}

/**
 * Chiều dài phải lớn hơn chiều rộng (nghiêm ngặt) khi cả hai cùng có giá trị > 0. Áp cho phủ bì và lọt lòng.
 * Thiếu một trong hai thì không xét (rule "≥ 2 chiều phủ bì" và "giá trị > 0" ở chỗ khác).
 */
function lengthGreaterThanWidth(l, w) {
  if (l == null || w == null) return true;
  const ln = Number(l);
  const wn = Number(w);
  if (!(ln > 0) || !(wn > 0)) return true;
  return ln > wn;
}

module.exports = {
  outerAtLeastTwo,
  lengthGreaterThanWidth,
};
