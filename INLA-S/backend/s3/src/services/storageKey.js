/**
 * Tách `storageKey` theo skill `s3-storage-access` § Storage key conventions.
 * Chỉ có miền quotation; key khác định dạng thì không kiểm được báo giá cha → 400.
 */
const QUOTATION_KEY_RE =
  /^quotations\/(QUO-\d{6}-\d{3}-\d{2,3})\/([1-9]\d*)\/(sales|qa|rnd|executor_consolidation)\/([^/]+)$/;

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

function parseQuotationKey(objectKey) {
  const m = QUOTATION_KEY_RE.exec(objectKey);
  if (!m) {
    throw validationError(
      "objectKey must be quotations/{quotationCode}/{lineNumber}/{section}/{fileName}."
    );
  }
  return { quotationCode: m[1], lineNumber: Number(m[2]), section: m[3], fileName: m[4] };
}

/**
 * Section có tệp: SALES (`sales`), R&D (`rnd`), EXECUTOR (`executor_consolidation`, QUO-08).
 * Section `qa` (tệp cũ) vẫn là key hợp lệ nhưng bị chặn ở presign. `executor_intake` đã bỏ (`060`): key sai → 400.
 */
const FILE_SECTIONS = new Set(["sales", "rnd", "executor_consolidation"]);

module.exports = { parseQuotationKey, QUOTATION_KEY_RE, FILE_SECTIONS };
