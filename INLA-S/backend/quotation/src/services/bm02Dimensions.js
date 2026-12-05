/** BM02 outer dimension rule used by submit (QUO-02): at least two outer sides > 0. Inner dimensions are optional. */

function outerAtLeastTwo(l, w, h) {
  return [l, w, h].filter((v) => v != null && Number(v) > 0).length >= 2;
}

module.exports = {
  outerAtLeastTwo,
};
