/** BM02 inner/outer dimension helpers — aligned with FE `validateBm02LineItemDrafts`. */

function dimensionTripletFull(l, w, h) {
  return l != null && w != null && h != null && Number(l) > 0 && Number(w) > 0 && Number(h) > 0;
}

function dimensionTripletPartial(l, w, h) {
  const set = [l, w, h].filter((v) => v != null);
  if (!set.length) return false;
  return !dimensionTripletFull(l, w, h);
}

function outerAtLeastTwo(l, w, h) {
  return [l, w, h].filter((v) => v != null && Number(v) > 0).length >= 2;
}

function effectiveInnerDimensions(row) {
  let l = row.inner_length_mm;
  let w = row.inner_width_mm;
  let h = row.inner_height_mm;
  if (l == null && w == null && h == null) {
    l = row.length_mm;
    w = row.width_mm;
    h = row.height_mm;
  }
  return { l, w, h };
}

/** Satisfy legacy NOT NULL `length_mm` when only outer (≥2 sides) is provided. */
function legacyMirrorForDb(innerFull, innerL, innerW, innerH, outerL, outerW, outerH) {
  if (innerFull) {
    return { lengthMm: innerL, widthMm: innerW, heightMm: innerH };
  }
  const positives = [outerL, outerW, outerH].filter((v) => v != null && Number(v) > 0);
  const fallback = positives.length ? Math.min(...positives.map(Number)) : null;
  const pick = (v) => (v != null && Number(v) > 0 ? Number(v) : fallback);
  return {
    lengthMm: pick(outerL),
    widthMm: pick(outerW),
    heightMm: pick(outerH),
  };
}

module.exports = {
  dimensionTripletFull,
  dimensionTripletPartial,
  outerAtLeastTwo,
  effectiveInnerDimensions,
  legacyMirrorForDb,
};
