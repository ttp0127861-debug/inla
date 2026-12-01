// Areas of the repo: what Gemini scans each day, and which rules/skills an agent must get for a path.
import { existsSync, readFileSync } from 'node:fs';
import { join, normalize, isAbsolute } from 'node:path';

const FE = 'INLA-S/frontend/';
const BE = 'INLA-S/backend/';
const feRules = [`${FE}.cursor/rules/frontend-specialist.mdc`, `${FE}.cursor/rules/03-read-screen-ui-before-change.mdc`];
const feSkill = (name) => `${FE}.cursor/skills/frontend-${name}/SKILL.md`;
const beSkill = (module, name) => `${BE}${module}/.cursor/skills/${name}/SKILL.md`;

/** Order matters: the first area whose `match` covers a path owns it. */
export const AREAS = [
  {
    id: 'frontend-quotation',
    title: 'Frontend — màn báo giá',
    scan: [`${FE}src/pages/quotation/`, `${FE}src/lib/`],
    match: [`${FE}src/pages/quotation/`, `${FE}src/lib/`, `${FE}src/api/quotations.ts`],
    rules: [...feRules, `${FE}.cursor/rules/bm02-editor-regression-gate.mdc`],
    skills: ['quotation-change', 'quotation-domain', 'api-contract', 'testing', 'ui'].map(feSkill),
  },
  {
    id: 'backend-quotation',
    title: 'Backend — quotation',
    scan: [`${BE}quotation/src/`, `${BE}quotation/openapi.yaml`],
    match: [`${BE}quotation/`],
    rules: [`${BE}quotation/.cursor/rules/quotation.mdc`],
    skills: ['quotation-domain', 'quotation-lambda-patterns', 'quotation-openapi', 'quotation-workflow-auth'].map((s) => beSkill('quotation', s)),
  },
  {
    id: 'frontend-rest',
    title: 'Frontend — phần còn lại',
    scan: ['auth', 'api', 'components', 'pages/customer', 'pages/dashboard', 'pages/reports', 'pages/admin', 'pages/history', 'pages/auth', 'pages/shared'].map((d) => `${FE}src/${d}/`),
    match: [FE],
    rules: feRules,
    skills: ['architecture', 'api-auth', 'api-contract', 'testing', 'ui'].map(feSkill),
  },
  {
    id: 'backend-customer',
    title: 'Backend — customer',
    scan: [`${BE}customer/src/`, `${BE}customer/openapi.yaml`],
    match: [`${BE}customer/`],
    rules: [`${BE}customer/.cursor/rules/customer.mdc`],
    skills: ['customer-module', 'customer-api-change', 'customer-auth-access', 'customer-data-access'].map((s) => beSkill('customer', s)),
  },
  {
    id: 'backend-users',
    title: 'Backend — users',
    scan: [`${BE}users/src/`, `${BE}users/openapi.yaml`],
    match: [`${BE}users/`],
    rules: [`${BE}users/.cursor/rules/users.mdc`],
    skills: ['users-module', 'users-api-endpoint', 'users-cognito', 'users-openapi'].map((s) => beSkill('users', s)),
  },
  {
    id: 'backend-s3',
    title: 'Backend — s3 và db client',
    scan: [`${BE}s3/src/`, `${BE}s3/openapi.yaml`, `${BE}db/src/`],
    match: [`${BE}s3/`],
    rules: [`${BE}s3/.cursor/rules/s3.mdc`],
    skills: ['s3-module', 's3-api-change', 's3-auth-access', 's3-storage-access'].map((s) => beSkill('s3', s)),
  },
  {
    id: 'backend-db',
    title: 'Backend — db',
    scan: [],
    match: [`${BE}db/`],
    rules: [`${BE}db/.cursor/rules/db.mdc`],
    skills: ['inla-s-db-overview', 'inla-s-db-client', 'inla-s-db-schema'].map((s) => beSkill('db', s)),
  },
];

/** One area per Vietnam calendar day, in turn. */
export function areaOfDay(now = new Date()) {
  const rotation = AREAS.filter((a) => a.scan.length > 0);
  const day = Math.floor((now.getTime() + 7 * 3600 * 1000) / (24 * 3600 * 1000));
  return rotation[day % rotation.length];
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

export const pathsIn = (text) => [...new Set(String(text ?? '').match(/INLA-S\/[\w./@-]+/g) ?? [])];

export function areasFor(paths) {
  const out = new Map();
  for (const p of paths) {
    const area = AREAS.find((a) => a.match.some((prefix) => p.startsWith(prefix)));
    if (area) out.set(area.id, area);
  }
  return [...out.values()];
}

/** Text of the rules (and skills) for some areas, ready to paste into a prompt. */
export function contextText(areas, { skills = false, root = '.' } = {}) {
  const files = [...new Set(areas.flatMap((a) => [...a.rules, ...(skills ? a.skills : [])]))];
  if (!files.length) return '';
  const body = files.map((f) => `<rule file="${f}">\n${readFileSync(join(root, f), 'utf8').trim()}\n</rule>`).join('\n\n');
  return (
    '\n## Rule của vùng code liên quan\n\n' +
    'Áp dụng phần kỹ thuật. `AGENTS.md` thắng khi mâu thuẫn: bỏ qua vai trò, câu từ chối, ranh giới workspace và bước chờ duyệt plan.\n\n' +
    `${body}\n`
  );
}
