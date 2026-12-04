// Helpers for the AI issue pipeline (Gemini or Cursor -> Claude -> Codex).
import { createHash } from 'node:crypto';
import { locationProblem } from './ai-context.mjs';

export const MAX_NEW_ISSUES = 10;
export const MAX_AUTO_CODEX = 5;
/** Below this an issue is real but not worth doing automatically. */
export const MIN_AUTO_SCORE = 40;
export const BOT = 'github-actions[bot]';
export const LABELS = {
  triage: ['fbca04', 'AI quét báo, chờ Claude duyệt'],
  ready: ['0e8a16', 'Claude đã duyệt và enrich; gắn claude thủ công khi muốn'],
  codex: ['5319e7', 'Giao Codex làm'],
  rejected: ['b60205', 'Claude từ chối'],
  'codex-failed': ['d93f0b', 'Codex không làm được'],
  claude: ['d4a373', 'Giao Claude Code làm'],
  'claude-failed': ['d93f0b', 'Claude Code không làm được'],
  manual: ['8b5cf6', 'Cần người làm thủ công'],
  blocked: ['bfbfbf', 'Chờ issue khác làm xong'],
  'claude-working': ['fef2c0', 'Claude Code đang làm'],
  'claude-pr': ['0e8a16', 'Claude Code đã mở PR'],
  'claude-answered': ['1d76db', 'Claude Code đã comment kết quả, không có thay đổi code; người xem và đóng issue'],
  'claude-review-failed': ['f97316', 'Claude review không đạt, cần sửa PR'],
  'claude-resolve': ['2ea44f', 'Claude review đạt, PR đã merge'],
  P0: ['b60205', 'Ưu tiên 0 - khẩn cấp'],
  P1: ['d93f0b', 'Ưu tiên 1 - cao'],
  P2: ['fbca04', 'Ưu tiên 2 - trung bình'],
  P3: ['c2e0c6', 'Ưu tiên 3 - thấp (mặc định)'],
};

/** Terraform code: forbidden for Codex, allowed for Claude Code (state, tfvars and .terraform/ stay forbidden). */
const TERRAFORM = /(^|\/)terraform\//i;
export const canEditTerraform = (agent) => agent === 'claude';

/** `.env*`: forbidden for Codex, allowed for Claude Code (files ignored by git never reach the change). */
const ENV_FILE = /(^|\/)\.env(\.|$)/i;
export const canEditEnv = (agent) => agent === 'claude';

/** Paths an automated change must not touch: terraform, migrations, .github, plus agent config, env and terraform secrets. */
const FORBIDDEN = [
  TERRAFORM,
  /\.tfstate(\.|$)/i,
  /\.tfvars(\.json)?$/i,
  /(^|\/)\.terraform\//i,
  /(^|\/)migrations\//i,
  /^\.github\//i,
  /(^|\/)\.(claude|cursor|codex|gemini)\//i,
  /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/i,
  /(^|\/)\.gitmodules$/i,
  ENV_FILE,
];
const allowed = (re, agent) => (re === TERRAFORM && canEditTerraform(agent)) || (re === ENV_FILE && canEditEnv(agent));
export const forbiddenPaths = (paths, agent = 'codex') =>
  paths.filter((p) => FORBIDDEN.some((re) => re.test(p) && !allowed(re, agent)));

/** Terraform root dirs to check for changed paths: nearest ancestor for which `isRoot(dir)` holds, else the file's dir. */
export function terraformRoots(paths, isRoot) {
  const roots = new Set();
  for (const p of paths.filter((x) => TERRAFORM.test(x) && /\.(tf|hcl)$/i.test(x))) {
    const parts = p.split('/').slice(0, -1);
    let dir = parts.join('/');
    for (let n = parts.length; n > 0; n--) {
      const candidate = parts.slice(0, n).join('/');
      if (isRoot(candidate)) {
        dir = candidate;
        break;
      }
      if (/^terraform$/i.test(parts[n - 1])) break;
    }
    roots.add(dir);
  }
  return [...roots].sort();
}

/** fmt, init (no backend, lock file unchanged) and validate for each terraform root. */
export const terraformChecks = (roots) =>
  roots.flatMap((dir) =>
    [
      ['fmt', '-check', '-recursive'],
      ['init', '-backend=false', '-input=false', '-lockfile=readonly'],
      ['validate', '-no-color'],
    ].map((args) => ({ dir, cmd: 'terraform', args, label: `terraform ${args[0]}` })),
  );

/** Claude Code: labels that describe where an issue stands. Exactly one is kept after each step. */
export const CLAUDE_STATE_LABELS = ['claude', 'claude-working', 'claude-failed', 'claude-pr', 'claude-answered', 'manual', 'blocked', 'ready'];
export const claudeStateArgs = (label) => [
  ...CLAUDE_STATE_LABELS.filter((l) => l !== label).flatMap((l) => ['--remove-label', l]),
  '--add-label',
  label,
];

export const normalize = (text) =>
  String(text)
    .normalize('NFC')
    .toLowerCase()
    .replace(/^\s*\[[^\]]*\]\s*/, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function fingerprint(item) {
  const files = item.files.map((f) => f.split(':')[0].trim()).sort().join('|');
  return createHash('sha256').update(`${files}\n${normalize(item.title)}`).digest('hex').slice(0, 16);
}
export const marker = (id) => `<!-- ai-scan:${id} -->`;
export const readMarker = (body) => /<!-- ai-scan:([0-9a-f]{16}) -->/.exec(body ?? '')?.[1] ?? null;

/** Keep model text from pinging people, outside code spans and blocks. */
export function neutralizeMentions(text) {
  return String(text)
    .split(/(```[\s\S]*?```|`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/@(?=[A-Za-z0-9])/g, '@​')))
    .join('');
}

/** Text of an answer -> array of findings. Throws when it is not usable. */
export function parseFindings(text) {
  const outer = text.slice(text.indexOf('['), text.lastIndexOf(']') + 1);
  const fenced = /```(?:json)?\s*(\[[\s\S]*\])\s*```/.exec(text)?.[1];
  let items;
  for (const candidate of [fenced, outer]) {
    try {
      items ??= JSON.parse(candidate);
    } catch {
      // try the next candidate
    }
  }
  if (!Array.isArray(items)) throw new Error('Answer has no JSON array');
  const str = (v) => typeof v === 'string' && v.trim() !== '';
  for (const item of items) {
    const ok =
      item &&
      [item.title, item.context, item.scenario, item.implementation, item.verification].every(str) &&
      Array.isArray(item.files) &&
      item.files.length > 0 &&
      item.files.every(str);
    if (!ok) throw new Error(`Invalid finding: ${JSON.stringify(item).slice(0, 200)}`);
  }
  return items;
}

/** Gemini `generateContent` response -> array of findings. Throws when the answer is not usable. */
export function parseGemini(raw) {
  const response = JSON.parse(raw);
  if (response.error) throw new Error(`Gemini error: ${JSON.stringify(response.error)}`);
  const candidate = response.candidates?.[0];
  if (candidate?.finishReason !== 'STOP') {
    throw new Error(`Gemini dừng giữa chừng: ${candidate?.finishReason ?? JSON.stringify(response.promptFeedback ?? {})}`);
  }
  return parseFindings((candidate.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? '').join(''));
}

/** Cursor CLI `--output-format json` result (last line) -> array of findings. Throws when the answer is not usable. */
export function parseCursor(raw) {
  const result = JSON.parse(raw.trim().split('\n').at(-1));
  if (result.is_error || typeof result.result !== 'string') throw new Error(`Cursor error: ${JSON.stringify(result).slice(0, 500)}`);
  return parseFindings(result.result);
}

/** `call()` -> { ok, stdout, text }. One more try after a failure, unless the key, model or plan is the problem. */
export function cursorScan(call, pause) {
  let last = '';
  for (const wait of [0, 3]) {
    if (wait) pause(wait, last);
    const run = call();
    if (run.ok) {
      try {
        return parseCursor(run.stdout);
      } catch (error) {
        last = `${error.message}\n${run.stdout.slice(0, 1500)}`;
        continue;
      }
    }
    last = run.text.trim().slice(-1500);
    if (/api key|authenticat|cannot use this model|usage limit|upgrade|unknown option/i.test(run.text)) break;
  }
  throw new Error(`Cursor lỗi:\n${last}`);
}

/** The free tier allows 20 requests a day for this model; each try is one request. */
/** The free tier allows 20 requests a day for this model; each try is one request. */
export const GEMINI_MODEL = 'gemini-3.8-flash';
/** Model and wait (minutes) before each try: the preferred model first, then the fallbacks, twice each. */
export function geminiTries(preferred) {
  const [first, ...rest] = new Set([preferred || GEMINI_MODEL, GEMINI_MODEL, 'gemini-flash-latest']);
  return [...[0, 2, 5].map((wait) => ({ model: first, wait })), ...rest.flatMap((model) => [5, 10].map((wait) => ({ model, wait })))];
}

/** This key cannot use the model today: unknown model, no quota, or the daily quota is used up. Waiting is useless. */
export function isExhausted(text) {
  return /"?code"?:\s*404\b|\blimit:\s*0\b|PerDay|daily quota|TerminalQuotaError|(?:retry in|reset after) \d+h/i.test(text);
}

/** Worth another try: overload, rate limit, server error, timeout. Bad key or bad request is not. */
export function isTransient(text) {
  const code = Number(/"?code"?:\s*(\d{3})\b/.exec(text)?.[1] ?? 0);
  if (code) return code === 429 || code >= 500;
  return /high demand|overloaded|UNAVAILABLE|RESOURCE_EXHAUSTED|curl: \(\d+\)/i.test(text);
}

/** `call(model)` -> { ok, stdout, text }. Returns the first usable findings; throws when tries run out. */
export function scanWithRetry(call, pause, tries = geminiTries(), warn = () => {}) {
  const exhausted = new Set();
  let calls = 0;
  let last = '';
  let skipWait = false;
  for (const { model, wait } of tries) {
    if (exhausted.has(model)) continue;
    if (wait && !skipWait) pause(wait, last);
    skipWait = false;
    const run = call(model);
    calls += 1;
    if (run.ok) {
      try {
        return { model, items: parseGemini(run.stdout) };
      } catch (error) {
        last = error.message;
        continue;
      }
    }
    last = run.text.trim().split('\n').slice(-12).join('\n');
    if (isExhausted(run.text)) {
      exhausted.add(model);
      skipWait = true;
      warn(model, run.text);
    } else if (!isTransient(run.text)) {
      throw new Error(`Gemini lỗi, không thử lại (lần ${calls}, ${model}):\n${last}`);
    }
  }
  const quota = exhausted.size ? ` Model hết hạn mức, không có quyền dùng hoặc không tồn tại: ${[...exhausted].join(', ')}.` : '';
  throw new Error(`Gemini vẫn lỗi sau ${calls} lần.${quota}\n${last}`);
}

/** Keep findings whose every cited location is a real file and line. */
export function withEvidence(items, root = '.') {
  const kept = [];
  const dropped = [];
  for (const item of items) {
    const problem = item.files.map((f) => locationProblem(f, root)).find(Boolean);
    if (problem) dropped.push({ title: item.title, problem });
    else kept.push(item);
  }
  return { kept, dropped };
}

/** Drop duplicates of any existing issue (open or closed) and cap the list, keeping the given order. */
export function selectNew(items, existing, max = MAX_NEW_ISSUES) {
  const ids = new Set(existing.map((i) => readMarker(i.body)).filter(Boolean));
  const titles = new Set(existing.map((i) => normalize(i.title)));
  const out = [];
  for (const item of items) {
    const id = fingerprint(item);
    const title = normalize(item.title);
    if (ids.has(id) || titles.has(title)) continue;
    ids.add(id);
    titles.add(title);
    out.push(item);
    if (out.length === max) break;
  }
  return out;
}

export function issueBody(item) {
  const files = item.files.map((f) => `- \`${f}\``).join('\n');
  const text =
    `## Context\n${item.context}\n\n**Kịch bản gây lỗi:** ${item.scenario}\n\n## Target Files\n${files}\n\n` +
    `## Implementation Details\n${item.implementation}\n\n## Verification\n${item.verification}\n`;
  return `${neutralizeMentions(text)}\n${marker(fingerprint(item))}\n`;
}

const SEVERITY = { critical: 4, high: 3, medium: 2, low: 1 };
const LIKELIHOOD = { certain: 3, likely: 2, rare: 1 };
const EFFORT = { S: 4, M: 2, L: 0 };
/** Fixed scale 0-100: severity x likelihood, small bonus for low effort; unclear work is capped. */
export function scoreOf(v) {
  const raw = SEVERITY[v.severity] * LIKELIHOOD[v.likelihood] * 8 + EFFORT[v.effort];
  return v.handoffReady ? raw : Math.min(raw, MIN_AUTO_SCORE - 1);
}

/** Claude verdicts -> actions. Accepted issues are ranked; the best `max` allowed ones get `codex`. */
export function planTriage(verdicts, max = MAX_AUTO_CODEX) {
  const accepted = verdicts
    .filter((v) => v.verdict === 'accept')
    .map((v) => ({ ...v, score: scoreOf(v) }))
    .sort((a, b) => b.score - a.score || a.number - b.number);
  const codex = accepted
    .filter((v) => v.score >= MIN_AUTO_SCORE && !v.needsForbiddenPaths && forbiddenPaths(v.files ?? []).length === 0)
    .slice(0, max);
  const picked = new Set(codex.map((v) => v.number));
  return {
    rejected: verdicts.filter((v) => v.verdict === 'reject'),
    codex,
    ready: accepted.filter((v) => !picked.has(v.number)),
  };
}

/** `claude -p --output-format json --json-schema` envelope -> verdict. */
export function parseVerdict(raw, number) {
  const envelope = JSON.parse(raw);
  if (envelope.is_error) throw new Error(`Claude error: ${String(envelope.result).slice(0, 300)}`);
  const v = envelope.structured_output ?? JSON.parse(envelope.result);
  const str = (s) => typeof s === 'string' && s.trim() !== '';
  if (!['accept', 'reject'].includes(v?.verdict)) throw new Error('Missing verdict');
  if (!str(v.reason)) throw new Error('Missing reason');
  if (v.verdict === 'accept') {
    if (!str(v.title) || !str(v.body)) throw new Error('Missing enriched title or body');
    if (!(v.severity in SEVERITY && v.likelihood in LIKELIHOOD && v.effort in EFFORT) || typeof v.handoffReady !== 'boolean') {
      throw new Error('Missing rating');
    }
  }
  return { ...v, number };
}

/** Agents that implement issues; each has its own label, `<agent>-failed` label and branch prefix. */
export const AGENTS = { codex: 'Codex', claude: 'Claude Code' };
/** Claude Code: issue cần làm tay thì gắn `manual`; làm xong thì gỡ mọi label của issue. Codex giữ cách cũ. */
export const usesManualFlow = (agent) => agent === 'claude';
/** File agent ghi ở gốc repo khi issue cần làm thủ công; nội dung là lý do. */
export const MANUAL_FILE = '.ai-manual.md';
/** File agent ghi ở gốc repo khi issue phụ thuộc issue khác chưa làm: {"dependsOn": [số issue], "reason": "..."}. */
export const BLOCKED_FILE = '.ai-blocked.json';
/** File agent ghi ở gốc repo: kết quả kiểm tra/xác nhận, workflow đăng thành comment issue (không commit). */
export const COMMENT_FILE = '.ai-comment.md';
export const MAX_COMMENT = 6000;

/** Secret values (and the password inside a connection URL) that occur in `text`; empty when none. */
export function leakedSecrets(text, secrets) {
  const s = String(text ?? '');
  const values = [];
  for (const raw of secrets) {
    const v = String(raw ?? '').trim();
    if (!v) continue;
    values.push(v);
    try {
      const password = decodeURIComponent(new URL(v).password);
      if (password.length >= 8) values.push(password);
    } catch {
      // not a URL
    }
  }
  return values.filter((v) => s.includes(v));
}

/** Priority 0 (khẩn cấp) .. 3 (thấp). Label P0-P3 trước, rồi dòng Priority trong body; không có thì 3. */
export const DEFAULT_PRIORITY = 3;
const labelNames = (issue) => (issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));
export function priorityOf(issue) {
  const fromLabels = labelNames(issue)
    .map((n) => /^P([0-3])$/i.exec(n)?.[1])
    .filter(Boolean)
    .map(Number);
  if (fromLabels.length) return Math.min(...fromLabels);
  // Template chưa điền liệt kê cả P0..P3 trên một dòng: chỉ nhận khi dòng có đúng một giá trị.
  const line = String(issue.body ?? '').split(/\r?\n/).find((l) => /priority/i.test(l)) ?? '';
  const fromBody = [...new Set([...line.matchAll(/\bP([0-3])\b/g)].map((m) => Number(m[1])))];
  return fromBody.length === 1 ? fromBody[0] : DEFAULT_PRIORITY;
}
/** Label edits that raise an issue's priority one step (never above P0). */
export function raisePriority(issue) {
  const next = Math.max(0, priorityOf(issue) - 1);
  const old = labelNames(issue).filter((n) => /^P[0-3]$/i.test(n) && n.toUpperCase() !== `P${next}`);
  return { next, args: [...old.flatMap((n) => ['--remove-label', n]), '--add-label', `P${next}`] };
}

/** GraphQL query for the issue status (GitHub issue statuses, as Claude Review uses) of some issues, one alias per issue. */
export function issueStatusQuery(numbers) {
  const items = numbers
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0)
    .map((n) => `i${n}: issue(number: ${n}) { status { name category { key } } }`);
  return `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${items.join(' ')} } }`;
}

/** Issue number -> { name, category } from the answer to issueStatusQuery; null when the issue has no status. */
export function issueStatuses(data) {
  const out = new Map();
  for (const [key, issue] of Object.entries(data?.data?.repository ?? {})) {
    const s = issue?.status;
    out.set(Number(key.slice(1)), s ? { name: s.name, category: s.category?.key ?? null } : null);
  }
  return out;
}

/** True when the status is `wanted` (case-insensitive). Todo also matches its category `planned`, like Claude Review. */
export const hasStatus = (status, wanted) => {
  const w = String(wanted).trim().toLowerCase();
  if (!status) return false;
  return String(status.name).trim().toLowerCase() === w || (w === 'todo' && status.category === 'planned');
};

/** Agent's .ai-blocked.json (untrusted): open issue numbers other than `self`, at most 5. */
export function parseBlocked(text, self) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const dependsOn = [...new Set((Array.isArray(data?.dependsOn) ? data.dependsOn : []).map(Number))]
    .filter((n) => Number.isInteger(n) && n > 0 && n !== Number(self))
    .slice(0, 5);
  return dependsOn.length ? { dependsOn, reason: String(data.reason ?? '').slice(0, 1500) } : null;
}
export function agentOf(name) {
  const agent = String(name ?? '').trim() || 'codex';
  if (!Object.hasOwn(AGENTS, agent)) throw new Error(`Agent không hợp lệ: ${agent}`);
  return agent;
}

/** Only issues written by the pipeline bot or by people with write access may reach an agent. */
export const trustedAuthor = (issue) =>
  issue.user?.login === BOT || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(issue.author_association);

export const branchFor = (number, agent = 'codex') => `${agent}/issue-${number}`;

/** Labels an agent works on: comma-separated input of a manual run, the agent's own label when empty. */
export function codexLabels(text, fallback = 'codex') {
  const labels = [...new Set(String(text ?? '').split(',').map((l) => l.trim()).filter(Boolean))];
  return labels.length ? labels : [fallback];
}

/** Issue tối đa một lần chạy implement (mỗi issue là một lần chạy agent, tốn quota). */
export const MAX_ISSUES_PER_RUN = 3;

/** Issues with one of the agent's labels, trusted, without an open PR from that agent. Claude: highest priority first, `blocked` skipped. */
export function selectForCodex(issues, openBranches, max = MAX_ISSUES_PER_RUN, agent = 'codex') {
  const busy = new Set(openBranches);
  const byPriority = usesManualFlow(agent);
  return issues
    .filter((i) => !i.pull_request && trustedAuthor(i) && !busy.has(branchFor(i.number, agent)))
    .filter((i) => !byPriority || !labelNames(i).includes('blocked'))
    .sort((a, b) => (byPriority ? priorityOf(a) - priorityOf(b) : 0) || a.number - b.number)
    .slice(0, max)
    .map((i) => i.number);
}

/** npm scripts for the parts a change touched. */
export function checksFor(paths) {
  const under = (prefix) => paths.some((p) => p.startsWith(prefix));
  const checks = [];
  if (under('INLA-S/frontend/')) {
    for (const script of ['test', 'lint', 'build']) checks.push({ dir: 'INLA-S/frontend', script });
  }
  for (const m of ['users', 'quotation', 's3']) {
    if (under(`INLA-S/backend/${m}/`) || (m === 'quotation' && under('INLA-S/backend/db/'))) {
      checks.push({ dir: `INLA-S/backend/${m}`, script: 'test' });
    }
  }
  return checks;
}
