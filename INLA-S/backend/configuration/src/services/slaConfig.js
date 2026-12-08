const { query, runWithRequestContext } = require("inla-s-db");

/**
 * Công đoạn mang SLA (enum `task_type_enum` trong DB). Module quotation dùng cùng danh sách khi tạo task
 * (`backend/quotation/src/services/sla.js`); thêm công đoạn thì đổi cả hai nơi và migration.
 */
const TASK_TYPES = ["qa_rnd_review", "executor_consolidation"];
/** Ngưỡng «Gần đến hạn» cố định 50% (ADM-008); quotation tính trạng thái cảnh báo theo cùng giá trị. */
const WARNING_THRESHOLD_PERCENT = 50;

/**
 * Cấu hình SLA (SLA spec §8, ADM-06..08; bảng `sla_configurations`, `057`).
 * Mỗi lần lưu là một phiên bản mới, INSERT-only. Phiên bản hiệu lực tại T = `effective_from <= T` mới nhất của loại
 * task (hòa thì id lớn hơn). Task tạo sau thời điểm hiệu lực dùng giá trị mới; task đã tạo giữ bản chụp (ADM-005/006).
 * Bảng phiên bản cũng là lịch sử cấu hình (người tạo, thời điểm, giá trị trước / sau).
 */

/** Giờ tối đa cho một công đoạn (1 năm). Số giờ có tối đa 2 chữ số thập phân (`numeric(10,2)`). */
const MAX_HOURS = 8760;
/** Thời điểm hiệu lực đặt trước tối đa 1 năm. */
const MAX_SCHEDULE_MS = 366 * 24 * 60 * 60 * 1000;
/** Cho phép lệch đồng hồ giữa trình duyệt và server: hiệu lực trễ hơn hiện tại ≤ 5 phút coi là «ngay». */
const PAST_TOLERANCE_MS = 5 * 60 * 1000;
const HISTORY_LIMIT = 200;

function validationError(message) {
  const error = new Error(message);
  error.name = "ValidationError";
  return error;
}

function parseHours(value, field) {
  if (value === undefined || value === null || value === "") throw validationError(`${field} is required.`);
  if (typeof value !== "number" || !Number.isFinite(value)) throw validationError(`${field} must be a number.`);
  if (value <= 0) throw validationError(`${field} must be greater than 0.`);
  if (value > MAX_HOURS) throw validationError(`${field} must be at most ${MAX_HOURS}.`);
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    throw validationError(`${field} allows at most 2 decimal places.`);
  }
  return value;
}

/**
 * Body `POST /sla-configurations`: `{ taskType, newHours, resubmitHours, effectiveFrom? }`.
 * `effectiveFrom` bỏ trống = ngay khi lưu; phải là ISO 8601 có múi giờ, không ở quá khứ (quá 5 phút), tối đa 1 năm.
 */
function parseSlaConfigurationInput(body, now = new Date()) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw validationError("Invalid body.");
  const taskType = body.taskType;
  if (typeof taskType !== "string" || !TASK_TYPES.includes(taskType)) throw validationError("Invalid taskType.");
  const newHours = parseHours(body.newHours, "newHours");
  const resubmitHours = parseHours(body.resubmitHours, "resubmitHours");

  let effectiveFrom = null;
  if (body.effectiveFrom !== undefined && body.effectiveFrom !== null && body.effectiveFrom !== "") {
    const raw = body.effectiveFrom;
    // Bắt buộc có múi giờ (Z hoặc ±hh:mm) để không phụ thuộc múi giờ của server.
    if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(raw)) {
      throw validationError("effectiveFrom must be an ISO 8601 date-time with time zone.");
    }
    const at = new Date(raw);
    if (Number.isNaN(at.getTime())) throw validationError("effectiveFrom must be an ISO 8601 date-time with time zone.");
    if (at.getTime() < now.getTime() - PAST_TOLERANCE_MS) throw validationError("effectiveFrom must not be in the past.");
    if (at.getTime() > now.getTime() + MAX_SCHEDULE_MS) throw validationError("effectiveFrom must be within one year.");
    effectiveFrom = at.toISOString();
  }
  return { taskType, newHours, resubmitHours, effectiveFrom };
}

function mapVersion(row) {
  return {
    id: Number(row.id),
    taskType: row.task_type,
    newHours: Number(row.new_hours),
    resubmitHours: Number(row.resubmit_hours),
    effectiveFrom: row.effective_from,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

const VERSION_COLUMNS = "id, task_type::text AS task_type, new_hours, resubmit_hours, effective_from, created_by, created_at";

/** Bảng cấu hình: mỗi công đoạn phiên bản đang hiệu lực và các phiên bản đã lên lịch (hiệu lực sau hiện tại). */
async function listSlaConfigurations() {
  const result = await query(
    `SELECT ${VERSION_COLUMNS},
       (effective_from > now()) AS is_scheduled,
       row_number() OVER (
         PARTITION BY task_type, (effective_from > now())
         ORDER BY effective_from DESC, id DESC
       ) AS rank_in_group
     FROM sla_configurations
     ORDER BY task_type, effective_from, id`
  );
  const items = TASK_TYPES.map((taskType) => {
    const rows = result.rows.filter((r) => r.task_type === taskType);
    const current = rows.find((r) => !r.is_scheduled && Number(r.rank_in_group) === 1);
    return {
      taskType,
      current: current ? mapVersion(current) : null,
      scheduled: rows.filter((r) => r.is_scheduled).map(mapVersion),
    };
  });
  return { warningThresholdPercent: WARNING_THRESHOLD_PERCENT, items };
}

/** Lưu phiên bản mới. `effectiveFrom` null hoặc đã qua (trong dung sai) → hiệu lực ngay (`now()` của DB). */
async function createSlaConfiguration(event, username, input) {
  const results = await runWithRequestContext(event, (txn) => [
    txn.query(
      `INSERT INTO sla_configurations (task_type, new_hours, resubmit_hours, effective_from, created_by)
       VALUES ($1::task_type_enum, $2, $3, GREATEST(COALESCE($4::timestamptz, now()), now()), $5)
       RETURNING ${VERSION_COLUMNS}`,
      [input.taskType, input.newHours, input.resubmitHours, input.effectiveFrom, username]
    ),
  ]);
  return mapVersion(results[0].rows[0]);
}

/**
 * Lịch sử cấu hình, mới lưu trước. `previous` = phiên bản liền trước theo thứ tự hiệu lực của cùng công đoạn
 * (giá trị trước khi phiên bản này có hiệu lực). `state`: `active` (đang hiệu lực), `scheduled` (chưa tới hiệu lực),
 * `superseded` (đã bị phiên bản sau thay).
 */
async function listSlaConfigurationHistory(taskType) {
  const params = [];
  let where = "";
  if (taskType) {
    params.push(taskType);
    where = "WHERE task_type = $1::task_type_enum";
  }
  params.push(HISTORY_LIMIT);
  const result = await query(
    `WITH ordered AS (
       SELECT ${VERSION_COLUMNS},
         lag(new_hours) OVER w AS previous_new_hours,
         lag(resubmit_hours) OVER w AS previous_resubmit_hours,
         lag(id) OVER w AS previous_id
       FROM sla_configurations
       ${where}
       WINDOW w AS (PARTITION BY task_type ORDER BY effective_from, id)
     ),
     active AS (
       SELECT DISTINCT ON (task_type) id
       FROM sla_configurations
       WHERE effective_from <= now()
       ORDER BY task_type, effective_from DESC, id DESC
     )
     SELECT o.*,
       CASE
         WHEN o.effective_from > now() THEN 'scheduled'
         WHEN o.id IN (SELECT id FROM active) THEN 'active'
         ELSE 'superseded'
       END AS state
     FROM ordered o
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT $${params.length}`,
    params
  );
  return {
    items: result.rows.map((row) => ({
      ...mapVersion(row),
      state: row.state,
      previous:
        row.previous_id == null
          ? null
          : { newHours: Number(row.previous_new_hours), resubmitHours: Number(row.previous_resubmit_hours) },
    })),
  };
}

module.exports = {
  parseSlaConfigurationInput,
  listSlaConfigurations,
  createSlaConfiguration,
  listSlaConfigurationHistory,
  TASK_TYPES,
  WARNING_THRESHOLD_PERCENT,
  MAX_HOURS,
};
