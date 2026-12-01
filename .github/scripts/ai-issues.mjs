// Helpers for the AI issue pipeline (Gemini -> Claude -> Codex).
import { createHash } from 'node:crypto';
import { locationProblem } from './ai-context.mjs';

export const MAX_NEW_ISSUES = 10;
export const MAX_AUTO_CODEX = 5;
/** Below this an issue is real but not worth doing automatically. */
export const MIN_AUTO_SCORE = 40;
export const BOT = 'github-actions[bot]';
export const LABELS = {
  triage: ['fbca04', 'Gemini báo, chờ Claude duyệt'],
  ready: ['0e8a16', 'Claude đã duyệt và enrich; gắn codex thủ công khi muốn'],
  codex: ['5319e7', 'Giao Codex làm'],
  rejected: ['b60205', 'Claude từ chối'],
  'codex-failed': ['d93f0b', 'Codex không làm được'],
};

/** Paths an automated change must not touch: terraform, migrations, .github, plus agent config and env files. */
const FORBIDDEN = [
  /(^|\/)terraform\//i,
  /(^|\/)migrations\//i,
  /^\.github\//i,
  /(^|\/)\.(claude|cursor|codex|gemini)\//i,
  /(^|\/)(AGENTS|CLAUDE|GEMINI)\.md$/i,
  /(^|\/)\.gitmodules$/i,
  /(^|\/)\.env(\.|$)/i,
];
export const forbiddenPaths = (paths) => paths.filter((p) => FORBIDDEN.some((re) => re.test(p)));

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

/** Gemini `--output-format json` envelope -> array of findings. Throws when the answer is not usable. */
export function parseGemini(raw) {
  const envelope = JSON.parse(raw);
  if (envelope.error) throw new Error(`Gemini error: ${JSON.stringify(envelope.error)}`);
  const text = String(envelope.response ?? '');
  const start = text.indexOf('[');
  const end = text.lastIndexOf(']');
  if (start < 0 || end < start) throw new Error('Gemini answer has no JSON array');
  const items = JSON.parse(text.slice(start, end + 1));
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

/** Model and wait (minutes) before each try. Any other preferred model falls back to flash. */
export function geminiTries(preferred) {
  const model = preferred || 'flash';
  const tries = (name, waits) => waits.map((wait) => ({ model: name, wait }));
  return model === 'flash' ? tries('flash', [0, 2, 5, 10]) : [...tries(model, [0, 2, 5]), ...tries('flash', [5, 5])];
}

/** This key cannot use the model today: no quota for it, or the daily quota is used up. Waiting is useless. */
export function isExhausted(text) {
  return /\blimit:\s*0\b|PerDay|daily quota|TerminalQuotaError|(?:retry in|reset after) \d+h/i.test(text);
}

/** Worth another try: overload, rate limit, server error, timeout. Bad key or bad request is not. */
export function isTransient(text) {
  const code = Number(/"?code"?:\s*(\d{3})\b/.exec(text)?.[1] ?? 0);
  if (code) return code === 429 || code >= 500;
  return /high demand|overloaded|UNAVAILABLE|RESOURCE_EXHAUSTED|ETIMEDOUT|ECONNRESET|fetch failed/i.test(text);
}

/** `call(model)` -> { ok, stdout, text }. Returns the first usable findings; throws when tries run out. */
export function scanWithRetry(call, pause, tries = geminiTries()) {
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
    } else if (!isTransient(run.text)) {
      throw new Error(`Gemini lỗi, không thử lại (lần ${calls}, ${model}):\n${last}`);
    }
  }
  const quota = exhausted.size ? ` Key hết hạn mức hoặc không có quyền dùng: ${[...exhausted].join(', ')}.` : '';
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

/** Drop duplicates of any existing issue (open or closed) and cap the list, keeping Gemini's order. */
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

/** Only issues written by the pipeline bot or by people with write access may reach Codex. */
export const trustedAuthor = (issue) =>
  issue.user?.login === BOT || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(issue.author_association);

export const branchFor = (number) => `codex/issue-${number}`;

/** Issues labelled codex, trusted, without an open PR. */
export function selectForCodex(issues, openBranches, max = 10) {
  const busy = new Set(openBranches);
  return issues
    .filter((i) => !i.pull_request && trustedAuthor(i) && !busy.has(branchFor(i.number)))
    .sort((a, b) => a.number - b.number)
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
