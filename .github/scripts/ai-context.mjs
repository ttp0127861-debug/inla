// Areas of the repo: what Claude Scan Issues scans each day, and which rules/skills an agent must get for a path.
import { existsSync, readFileSync } from 'node:fs';
import { join, normalize, isAbsolute } from 'node:path';

const FE = 'INLA-S/frontend/';
const BE = 'INLA-S/backend/';
// ux-review: tiêu chí UX dùng chung cho Claude Scan Issues, Claude triage, Claude UX scan và khi sửa màn hình.
const feRules = [
  `${FE}.cursor/rules/frontend-specialist.mdc`,
  `${FE}.cursor/rules/03-read-screen-ui-before-change.mdc`,
  `${FE}.cursor/rules/ux-review.mdc`,
];
const feSkill = (name) => `${FE}.cursor/skills/frontend-${name}/SKILL.md`;
const beSkill = (module, name) => `${BE}${module}/.cursor/skills/${name}/SKILL.md`;
// Màn hình: tra Screen ID/route rồi đọc document/ui của màn (rule 03 yêu cầu).
const feScreenSkills = ['screen-map', 'screen-ui-spec'].map(feSkill);
// Bố cục chung của backend (module nào sở hữu gì). Không chèn backend.mdc: đó là rule orchestrator, chỉ từ chối sửa code.
const beShared = `${BE}.cursor/skills/backend-structure/SKILL.md`;

/** Order matters: the first area whose `match` covers a path owns it. */
export const AREAS = [
  {
    id: 'frontend-quotation',
    title: 'Frontend — màn báo giá',
    refs: [`${BE}quotation/openapi.yaml`],
    scan: [`${FE}src/pages/quotation/`, `${FE}src/lib/`],
    match: [`${FE}src/pages/quotation/`, `${FE}src/lib/`, `${FE}src/api/quotations.ts`],
    rules: [...feRules, `${FE}.cursor/rules/bm02-editor-regression-gate.mdc`],
    skills: [...['quotation-change', 'quotation-domain', 'api-contract', 'testing', 'ui'].map(feSkill), ...feScreenSkills],
  },
  {
    id: 'backend-quotation',
    title: 'Backend — quotation',
    refs: [`${BE}db/SCHEMA.md`],
    scan: [`${BE}quotation/src/`, `${BE}quotation/openapi.yaml`],
    match: [`${BE}quotation/`],
    rules: [`${BE}quotation/.cursor/rules/quotation.mdc`],
    skills: [beShared, ...['quotation-domain', 'quotation-lambda-patterns', 'quotation-openapi', 'quotation-workflow-auth'].map((s) => beSkill('quotation', s))],
  },
  {
    id: 'frontend-rest',
    title: 'Frontend — phần còn lại',
    refs: [`${BE}customer/openapi.yaml`, `${BE}users/openapi.yaml`, `${BE}configuration/openapi.yaml`],
    scan: ['auth', 'api', 'components', 'pages/customer', 'pages/dashboard', 'pages/reports', 'pages/admin', 'pages/history', 'pages/auth', 'pages/shared'].map((d) => `${FE}src/${d}/`),
    match: [FE],
    rules: feRules,
    skills: [...['architecture', 'api-auth', 'api-contract', 'testing', 'ui'].map(feSkill), ...feScreenSkills],
  },
  {
    id: 'backend-customer',
    title: 'Backend — customer',
    refs: [`${BE}db/SCHEMA.md`],
    scan: [`${BE}customer/src/`, `${BE}customer/openapi.yaml`],
    match: [`${BE}customer/`],
    rules: [`${BE}customer/.cursor/rules/customer.mdc`],
    skills: [beShared, ...['customer-module', 'customer-api-change', 'customer-auth-access', 'customer-data-access'].map((s) => beSkill('customer', s))],
  },
  {
    id: 'backend-users',
    title: 'Backend — users',
    refs: [`${BE}db/SCHEMA.md`],
    scan: [`${BE}users/src/`, `${BE}users/openapi.yaml`],
    match: [`${BE}users/`],
    rules: [`${BE}users/.cursor/rules/users.mdc`],
    skills: [beShared, ...['users-module', 'users-api-endpoint', 'users-cognito', 'users-openapi'].map((s) => beSkill('users', s))],
  },
  {
    id: 'backend-s3',
    title: 'Backend — s3 và db client',
    refs: [`${BE}db/SCHEMA.md`],
    scan: [`${BE}s3/src/`, `${BE}s3/openapi.yaml`, `${BE}db/src/`],
    match: [`${BE}s3/`],
    rules: [`${BE}s3/.cursor/rules/s3.mdc`],
    skills: [beShared, ...['s3-module', 's3-api-change', 's3-auth-access', 's3-storage-access'].map((s) => beSkill('s3', s))],
  },
  {
    id: 'backend-db',
    title: 'Backend — db',
    refs: [],
    scan: [],
    match: [`${BE}db/`],
    rules: [`${BE}db/.cursor/rules/db.mdc`],
    skills: [beShared, ...['inla-s-db-overview', 'inla-s-db-client', 'inla-s-db-schema'].map((s) => beSkill('db', s))],
  },
  {
    // Phần backend không thuộc module nào (repo/, scripts/, file ở gốc backend/).
    id: 'backend-shared',
    title: 'Backend — phần chung',
    refs: [],
    scan: [],
    match: [BE],
    rules: [],
    skills: [beShared],
  },
  {
    // Chỉ Claude Code được sửa terraform. `terraform/` ở gốc (repo GitHub) chưa có rule riêng.
    id: 'terraform',
    title: 'Terraform — INLA-S (AWS)',
    refs: [],
    scan: [],
    match: ['INLA-S/terraform/'],
    rules: ['INLA-S/terraform/.cursor/rules/terraform.mdc'],
    // Không chèn terraform-plan-gate: cần người duyệt plan, không hợp lần chạy tự động.
    skills: ['terraform'].map((s) => `INLA-S/terraform/.cursor/skills/${s}/SKILL.md`),
  },
];

/**
 * Issue không nêu đường dẫn nào thuộc vùng ở trên (kể cả `terraform/` ở gốc, chưa có rule riêng): chèn skill tổng quan
 * để agent tự tìm vùng code, rồi tự đọc rule/skill của vùng đó.
 */
export const FALLBACK_AREA = {
  id: 'overview',
  title: 'Tổng quan INLA-S',
  note:
    'Issue không nêu đường dẫn thuộc vùng code nào có rule riêng. Dưới đây là skill tổng quan để tìm file cần sửa. ' +
    'Xác định được file thì đọc rule và skill trong `.cursor/` của module chứa file đó trước khi sửa.',
  refs: [],
  scan: [],
  match: [],
  rules: [],
  skills: [beShared, feSkill('architecture'), feSkill('screen-map')],
};

/** Whole prompt, in bytes. About 3 bytes per token, so ~180K tokens: under the free tier's 250K per minute. */
export const PROMPT_BYTES = 540_000;
/** Part of it kept for the instructions and the list of existing issues. */
const RESERVED_BYTES = 40_000;
const bytes = (text) => Buffer.byteLength(text);

/** Source worth scanning: no tests, migrations or build output. */
export const isSource = (path) =>
  /\.(ts|tsx|js|mjs|cjs|sql|yaml|tf)$/.test(path) &&
  !/(^|\/)(node_modules|dist|migrations|test|tests)\/|\.(test|spec)\./.test(path);

/** A file with line numbers, so the model can cite them. */
export function fileText(path, root = '.') {
  const lines = readFileSync(join(root, path), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  return `<file path="${path}">\n${lines.map((line, i) => `${i + 1}| ${line}`).join('\n')}\n</file>\n`;
}

/** Rules, AGENTS.md and contracts sent with an area (contracts already in `files` are not repeated). */
function referenceText(areas, files, root) {
  const refs = [...new Set(areas.flatMap((a) => a.refs))].filter((f) => !files.includes(f));
  return `\n## AGENTS.md\n\n${readFileSync(join(root, 'AGENTS.md'), 'utf8')}\n${contextText(areas, { root })}\n## Tài liệu tham chiếu (không phải phạm vi quét)\n\n${refs.map((f) => fileText(f, root)).join('\n')}`;
}

/** Split files, in order, into parts that each fit one prompt together with the references. */
export function splitParts(areas, files, root = '.') {
  const budget = PROMPT_BYTES - RESERVED_BYTES - bytes(referenceText(areas, files, root));
  const parts = [[]];
  let used = 0;
  for (const file of files) {
    const size = bytes(fileText(file, root));
    if (size > budget) throw new Error(`File quá lớn cho một lượt quét: ${file}`);
    if (used + size > budget) {
      parts.push([]);
      used = 0;
    }
    parts.at(-1).push(file);
    used += size;
  }
  return parts;
}

/** Every scan of the rotation: an area, or a part of it when it does not fit one prompt. */
export function scanPlan(tracked, root = '.') {
  return AREAS.filter((a) => a.scan.length > 0).flatMap((area) => {
    const files = tracked.filter((f) => isSource(f) && area.scan.some((p) => f.startsWith(p)));
    return splitParts([area], files, root).map((part, i, all) => ({
      title: all.length > 1 ? `${area.title} (phần ${i + 1}/${all.length})` : area.title,
      areas: [area],
      files: part,
    }));
  });
}

/** One scan per Vietnam calendar day, in turn. */
export function scanOfDay(plan, now = new Date()) {
  const day = Math.floor((now.getTime() + 7 * 3600 * 1000) / (24 * 3600 * 1000));
  return plan[day % plan.length];
}

/** The scan of a folder typed by the user. */
export function scanOfScope(scope, tracked, root = '.') {
  const path = scope.replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\/+$/, '');
  const files = tracked.filter((f) => isSource(f) && (f === path || f.startsWith(`${path}/`)));
  if (!files.length) throw new Error(`Không có file code nào trong "${scope}"`);
  const areas = areasFor(files);
  if (splitParts(areas, files, root).length > 1) throw new Error(`"${scope}" quá lớn cho một lượt quét; chọn thư mục nhỏ hơn`);
  return { title: path, areas, files };
}

/** The code and references of a scan, ready to paste into a prompt. */
export function scanText({ title, areas, files }, tracked, root = '.') {
  const others = tracked.filter((f) => isSource(f) && !files.includes(f) && areas.some((a) => a.match.some((p) => f.startsWith(p))));
  return (
    `${referenceText(areas, files, root)}\n## Phạm vi quét: ${title}\n\n${files.map((f) => fileText(f, root)).join('\n')}\n` +
    `## File cùng vùng KHÔNG được gửi (bạn không thấy nội dung)\n\n${others.map((f) => `- ${f}`).join('\n') || '(không có)'}\n`
  );
}

/** `path/to/file.ts:12-20` or `path/to/file.ts` -> { path, line }. */
export function splitLocation(location) {
  const m = /^(.*?)(?::(\d+)(?:-\d+)?)?$/.exec(String(location).trim().replace(/^`|`$/g, ''));
  return { path: m[1], line: m[2] ? Number(m[2]) : null };
}

/** Reason the cited location is not real, or null. */
export function locationProblem(location, root = '.') {
  const { path, line } = splitLocation(location);
  if (!path || isAbsolute(path) || /^[A-Za-z]:/.test(path) || normalize(path).startsWith('..')) return `đường dẫn không hợp lệ: ${location}`;
  if (!existsSync(join(root, path))) return `file không tồn tại: ${path}`;
  if (line === null) return `thiếu số dòng: ${location}`;
  let text;
  try {
    text = readFileSync(join(root, path), 'utf8');
  } catch {
    return `không đọc được: ${path}`;
  }
  return line < 1 || line > text.split('\n').length ? `dòng không tồn tại: ${location}` : null;
}

/** Repo paths in a text. `frontend/…` and `backend/…` without the `INLA-S/` prefix count as INLA-S paths. */
export const pathsIn = (text) => [
  ...new Set(
    (String(text ?? '').match(/(?<![\w./-])(?:INLA-S\/[\w./@-]+|(?:frontend|backend)\/[\w./@-]+)/g) ?? []).map((p) =>
      p.startsWith('INLA-S/') ? p : `INLA-S/${p}`,
    ),
  ),
];

export function areasFor(paths) {
  const out = new Map();
  for (const p of paths) {
    const area = AREAS.find((a) => a.match.some((prefix) => p.startsWith(prefix)));
    if (area) out.set(area.id, area);
  }
  return [...out.values()];
}

/** Areas for a set of paths; the overview when none of them belongs to an area. */
export function areasOrFallback(paths) {
  const areas = areasFor(paths);
  return areas.length ? areas : [FALLBACK_AREA];
}

/** Areas whose rules/skills an agent gets for an issue; the overview when its text names none. */
export function areasForIssue(issue) {
  return areasOrFallback(pathsIn(`${issue.title ?? ''}\n${issue.body ?? ''}`));
}

/** Scope of a scan for an agent that opens the files itself. */
export function scopeText({ title, areas, files }) {
  const items = (paths) => paths.map((p) => `- ${p}`).join('\n') || '(không có)';
  const rules = [...new Set(areas.flatMap((a) => a.rules))];
  const refs = [...new Set(areas.flatMap((a) => a.refs))];
  return `## Rule cần đọc\n${items(rules)}\n\n## Tài liệu tham chiếu\n${items(refs)}\n\n## Phạm vi quét: ${title}\n${items(files)}\n`;
}

/** Text of the rules (and skills) for some areas, ready to paste into a prompt. */
export function contextText(areas, { skills = false, root = '.' } = {}) {
  const files = [...new Set(areas.flatMap((a) => [...a.rules, ...(skills ? a.skills : [])]))];
  if (!files.length) return '';
  const body = files.map((f) => `<rule file="${f}">\n${readFileSync(join(root, f), 'utf8').trim()}\n</rule>`).join('\n\n');
  const notes = areas.map((a) => a.note).filter(Boolean).map((n) => `${n}\n\n`).join('');
  return (
    '\n## Rule của vùng code liên quan\n\n' +
    notes +
    'Áp dụng phần kỹ thuật. `AGENTS.md` thắng khi mâu thuẫn: bỏ qua vai trò, câu từ chối, ranh giới workspace và bước chờ duyệt plan.\n\n' +
    `${body}\n`
  );
}

/**
 * Folder of one job's artifact after `actions/download-artifact` with `pattern`. Several matches
 * land in `root/<name>`, but a single match is extracted straight into `root`. Fall back to `root`
 * only when exactly one artifact was expected, so files are never credited to the wrong item.
 */
export function artifactDir(root, name, expected) {
  const dir = join(root, name);
  return expected === 1 && !existsSync(dir) ? root : dir;
}

const TRUSTED_COMMENTERS = ['OWNER', 'MEMBER', 'COLLABORATOR'];

/**
 * Issue comments worth giving the agent: written by people with write access (no bots, so earlier
 * agent results are not fed back), oldest first. Each is cut to `perComment` chars; stops once the
 * total would pass `total`, and says how many were left out.
 */
export function commentsText(comments, { perComment = 3000, total = 12000 } = {}) {
  const kept = comments.filter(
    (c) => c.user?.type !== 'Bot' && TRUSTED_COMMENTERS.includes(c.author_association) && c.body?.trim(),
  );
  const parts = [];
  let size = 0;
  for (const c of kept) {
    const body = c.body.trim();
    const text = body.length > perComment ? `${body.slice(0, perComment)}\n…(cắt bớt)` : body;
    if (size + text.length > total) break;
    size += text.length;
    parts.push(`<comment author="${c.user?.login ?? ''}" at="${c.created_at ?? ''}">\n${text}\n</comment>`);
  }
  if (!parts.length) return '';
  const left = kept.length - parts.length;
  return `<comments>\n${parts.join('\n')}${left ? `\n(bỏ ${left} comment sau vì quá dài)` : ''}\n</comments>\n`;
}
