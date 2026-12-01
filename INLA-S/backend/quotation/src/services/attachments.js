const { query, runWithRequestContext } = require("inla-s-db");
const { fail } = require("../lib/http");
const { getPrincipal } = require("../middleware/auth");
const { mapAttachment } = require("./mappers");
const { quotationCode } = require("../lib/quotationKey");

const MAX_FILES_PER_SCOPE = 5;

/** ATT-007/008: section must match caller role. */
const SECTION_ROLE = {
  sales: "SALES",
  qa: "QA",
  rnd: "R&D",
  executor_intake: "EXECUTOR",
  executor_consolidation: "EXECUTOR",
  accounting: "ACCOUNTING",
};

function assertSectionRole(section, role) {
  const expected = SECTION_ROLE[section];
  if (!expected || expected !== role) {
    return fail(403, "FORBIDDEN", "Attachment section does not match your role.");
  }
  return null;
}

function expectedStorageKey(code, lineNumber, section, fileName) {
  return `quotations/${code}/${lineNumber}/${section}/${fileName}`;
}

function storageKeyMatchesQuotation(storageKey, code, lineNumber, section, fileName) {
  if (!storageKey || storageKey.includes("..")) return false;
  return storageKey === expectedStorageKey(code, lineNumber, section, fileName);
}

function attachmentCompositeId(row) {
  return `${row.line_number}:${row.section}:${row.attachment}`;
}

function parseAttachmentId(attachmentId) {
  if (!attachmentId || typeof attachmentId !== "string") return null;
  const first = attachmentId.indexOf(":");
  const second = attachmentId.indexOf(":", first + 1);
  if (first < 1 || second < 0) return null;
  const lineNumber = Number(attachmentId.slice(0, first));
  if (!Number.isInteger(lineNumber) || lineNumber < 1) return null;
  const section = attachmentId.slice(first + 1, second);
  const attachment = attachmentId.slice(second + 1);
  if (!section || !attachment) return null;
  return { lineNumber, section, attachment };
}

async function lineBelongsToQuotation(code, lineNumber) {
  const result = await query(
    `SELECT 1 FROM quotation_line_items
     WHERE quotation_code = $1 AND line_number = $2
     LIMIT 1`,
    [code, lineNumber]
  );
  return result.rows.length > 0;
}

async function listAttachments(row, { lineNumber, section }, pagination) {
  const code = quotationCode(row);
  const params = [code];
  const where = ["quotation_code = $1", "deleted_at IS NULL"];
  if (lineNumber != null) {
    params.push(lineNumber);
    where.push(`line_number = $${params.length}`);
  }
  if (section) {
    params.push(section);
    where.push(`section = $${params.length}::attachment_section_enum`);
  }
  const whereSql = where.join(" AND ");
  const countResult = await query(
    `SELECT count(*)::int AS total FROM quotation_attachments WHERE ${whereSql}`,
    params
  );
  params.push(pagination.pageSize);
  const limitIdx = params.length;
  params.push(pagination.offset);
  const offsetIdx = params.length;
  const result = await query(
    `SELECT * FROM quotation_attachments WHERE ${whereSql}
     ORDER BY uploaded_at DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params
  );
  return {
    attachments: result.rows.map(mapAttachment),
    page: pagination.page,
    pageSize: pagination.pageSize,
    total: countResult.rows[0].total,
  };
}

async function confirmUpload(event, row, body) {
  const code = quotationCode(row);
  if (!storageKeyMatchesQuotation(body.storageKey, code, body.lineNumber, body.section, body.fileName)) {
    return fail(400, "VALIDATION_ERROR", "storageKey does not match the expected object key for this quotation.");
  }
  const { username, role } = getPrincipal(event);
  const roleDenied = assertSectionRole(body.section, role);
  if (roleDenied) return roleDenied;

  if (!row.current_cycle_id) {
    return fail(409, "CONFLICT", "No workflow cycle.");
  }
  const lineOk = await lineBelongsToQuotation(code, body.lineNumber);
  if (!lineOk) {
    return fail(400, "VALIDATION_ERROR", "lineNumber is not on this quotation.");
  }

  const count = await query(
    `SELECT count(*)::int AS n FROM quotation_attachments
     WHERE quotation_code = $1 AND line_number = $2 AND section = $3::attachment_section_enum
       AND deleted_at IS NULL`,
    [code, body.lineNumber, body.section]
  );
  if (count.rows[0].n >= MAX_FILES_PER_SCOPE) {
    return fail(409, "CONFLICT", "Maximum 5 attachments per line and section.");
  }

  const results = await runWithRequestContext(event, (txn) => [
    txn.query(
      `INSERT INTO quotation_attachments (
         quotation_code, line_number, section, attachment, object_key, mime_type, file_size_bytes, uploaded_by
       ) VALUES ($1,$2,$3::attachment_section_enum,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        code,
        body.lineNumber,
        body.section,
        body.fileName,
        body.storageKey,
        body.mimeType,
        body.size,
        username,
      ]
    ),
  ]);
  return { attachment: mapAttachment(results[0].rows[0]) };
}

async function softDeleteAttachment(event, row, attachmentId) {
  const code = quotationCode(row);
  const parsed = parseAttachmentId(attachmentId);
  if (!parsed) {
    return fail(400, "VALIDATION_ERROR", "Invalid attachment id.");
  }
  const existing = await query(
    `SELECT * FROM quotation_attachments
     WHERE quotation_code = $1 AND line_number = $2 AND section = $3::attachment_section_enum
       AND attachment = $4 AND deleted_at IS NULL`,
    [code, parsed.lineNumber, parsed.section, parsed.attachment]
  );
  const att = existing.rows[0];
  if (!att) return fail(404, "NOT_FOUND", "Attachment not found.");
  const { username } = getPrincipal(event);
  if (att.uploaded_by !== username) {
    return fail(403, "FORBIDDEN", "You can only delete your own attachments.");
  }

  await runWithRequestContext(event, (txn) => [
    txn.query(
      `UPDATE quotation_attachments SET deleted_at = now()
       WHERE quotation_code = $1 AND line_number = $2 AND section = $3::attachment_section_enum AND attachment = $4`,
      [code, parsed.lineNumber, parsed.section, parsed.attachment]
    ),
  ]);
  return { ok: true };
}

module.exports = {
  listAttachments,
  confirmUpload,
  softDeleteAttachment,
  expectedStorageKey,
  parseAttachmentId,
  attachmentCompositeId,
  MAX_FILES_PER_SCOPE,
};