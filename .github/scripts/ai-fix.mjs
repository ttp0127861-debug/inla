// Logic of the Claude Fix Review workflow: pick Todo issues whose PR failed review, fix the PR branch, send back to review.
import { BOT, priorityOf } from './ai-issues.mjs';
import { STATUS, trustedActor, agentOfBranch } from './ai-review.mjs';
import { pathsIn } from './ai-context.mjs';

/** At most this many PRs per run. */
export const MAX_FIX_PRS = 10;
/** Label patterns when a manual run gives none. */
export const DEFAULT_FIX_LABELS = ['*review-failed'];
/** Comment text sent in the prompt; the newest comments are kept. */
export const MAX_COMMENT_BYTES = 120_000;
/** Status the issue moves to after the fix is pushed. */
export const IN_REVIEW = STATUS.inReview;

const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
export const isTodo = (issue) =>
  sameName(issue.status?.name, STATUS.todo.name) || issue.status?.category?.key === STATUS.todo.category;

/** Comma-separated input -> label patterns (`*` matches any text); empty -> DEFAULT_FIX_LABELS. */
export function fixPatterns(text) {
  const list = [...new Set(String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean))];
  return list.length ? list : DEFAULT_FIX_LABELS;
}

const toRegex = (pattern) =>
  new RegExp(`^${pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 'i');
export const matchesAny = (name, patterns) => patterns.some((p) => toRegex(p).test(String(name)));

const labelNames = (issue) => (issue.labels?.nodes ?? issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));

/**
 * GraphQL issue nodes -> PRs to fix.
 * Issue: open, status Todo, a label matching `patterns`, trusted author. PR: open, into main, same repo, trusted author, not from main.
 * Highest priority first. Returns { prs: [{ number, sha, branch, agent, issues }], issues: [{ number, prs }], skipped: [text] }.
 */
export function selectFixes(nodes, patterns, max = MAX_FIX_PRS) {
  const prs = new Map();
  const issues = [];
  const skipped = [];
  const ordered = [...nodes].sort(
    (a, b) => priorityOf({ labels: labelNames(a).map((name) => ({ name })) }) - priorityOf({ labels: labelNames(b).map((name) => ({ name })) }) || a.number - b.number,
  );
  for (const issue of ordered) {
    if (!labelNames(issue).some((l) => matchesAny(l, patterns))) continue;
    if (!isTodo(issue)) {
      skipped.push(`#${issue.number}: status ${issue.status?.name ?? '(trống)'}, không phải Todo`);
      continue;
    }
    if (!trustedActor(issue)) {
      skipped.push(`#${issue.number}: tác giả issue không có quyền ghi repo`);
      continue;
    }
    const usable = [];
    for (const pr of issue.closedByPullRequestsReferences?.nodes ?? []) {
      const why =
        pr.state !== 'OPEN' ? null
        : pr.baseRefName !== 'main' ? `PR vào nhánh ${pr.baseRefName}, không phải main`
        : pr.isCrossRepository ? 'PR từ fork'
        : pr.headRefName === 'main' ? 'PR từ nhánh main'
        : !trustedActor(pr) ? 'tác giả PR không có quyền ghi repo'
        : '';
      if (why === null) continue;
      if (why) skipped.push(`#${issue.number} / PR #${pr.number}: ${why}`);
      else usable.push(pr);
    }
    if (!usable.length) {
      skipped.push(`#${issue.number}: không có PR mở nào để sửa`);
      continue;
    }
    const fresh = usable.filter((pr) => !prs.has(pr.number));
    if (prs.size + fresh.length > max) {
      skipped.push(`#${issue.number}: quá ${max} PR mỗi lần chạy, để lần sau`);
      continue;
    }
    for (const pr of usable) {
      const entry = prs.get(pr.number) ?? {
        number: pr.number,
        sha: pr.headRefOid,
        branch: pr.headRefName,
        agent: agentOfBranch(pr.headRefName),
        issues: [],
      };
      entry.issues.push(issue.number);
      prs.set(pr.number, entry);
    }
    issues.push({ number: issue.number, prs: usable.map((pr) => pr.number) });
  }
  return { prs: [...prs.values()], issues, skipped };
}

/** REST comment from a trusted source: the pipeline bot or someone with write access. */
export const trustedComment = (c) =>
  c?.user?.login === BOT || ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(c?.author_association);

/**
 * Trusted comments -> prompt text, oldest first, cut from the oldest end to `max` bytes.
 * Each item: { where, user, at, body, path?, line? }.
 */
export function commentsText(items, max = MAX_COMMENT_BYTES) {
  const blocks = [...items]
    .filter((c) => String(c.body ?? '').trim())
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .map((c) => {
      const loc = c.path ? ` file="${c.path}${c.line ? `:${c.line}` : ''}"` : '';
      return `<comment where="${c.where}" by="${c.user}" at="${c.at}"${loc}>\n${String(c.body).trim()}\n</comment>`;
    });
  const kept = [];
  let size = 0;
  for (const block of blocks.reverse()) {
    size += Buffer.byteLength(block) + 2;
    if (size > max) break;
    kept.unshift(block);
  }
  const cut = blocks.length - kept.length;
  return (cut ? `(bỏ ${cut} comment cũ nhất vì quá dài)\n\n` : '') + (kept.join('\n\n') || '(không có comment nào)');
}

/**
 * Per issue outcome from per-PR results ({ status: ok|manual|failed, reason }).
 * ok: every PR fixed and pushed. manual: some PR needs a person. Otherwise failed.
 */
export function issueOutcome(issue, results) {
  const list = issue.prs.map((n) => ({ number: n, ...(results.get(n) ?? { status: 'failed', reason: 'Không có kết quả (job lỗi hoặc hết thời gian, xem log).' }) }));
  const status = list.every((r) => r.status === 'ok') ? 'ok' : list.some((r) => r.status === 'manual') ? 'manual' : 'failed';
  return { status, prs: list };
}

/** Label edits: drop every label (priority included), then add `label`. */
export function replaceLabelsArgs(labels, label) {
  const names = labels.map((l) => (typeof l === 'string' ? l : l.name));
  return [...names.filter((n) => n !== label).flatMap((n) => ['--remove-label', n]), '--add-label', label];
}

export const MERGE_MESSAGE = 'Merge main into PR branch';

/** Prompt section for the merge of main done before Claude runs. */
export function mergePromptText({ mainSha, conflicts = [] } = {}) {
  if (!mainSha) return '';
  if (!conflicts.length) {
    return `\n## Đã merge main\n\nWorkflow đã merge \`main\` (${mainSha.slice(0, 7)}) vào nhánh này, không có conflict. Code mới của main (gồm sửa lint) là chuẩn; không hoàn tác.\n`;
  }
  return (
    `\n## Conflict với main — giải quyết trước tiên\n\n` +
    `Workflow đã merge \`main\` (${mainSha.slice(0, 7)}) vào nhánh này. Các file sau còn conflict marker (\`<<<<<<<\`, \`=======\`, \`>>>>>>>\`):\n\n` +
    `${conflicts.map((f) => `- \`${f}\``).join('\n')}\n\n` +
    '- Giữ ý định của PR **và** code mới của main (gồm sửa lint); không bỏ hẳn một bên khi hai bên cùng cần.\n' +
    '- Code main đã có sẵn phần PR làm (hàm, route, parser mới) thì dùng bản của main, sửa chỗ gọi của PR cho khớp.\n' +
    '- Xóa hết marker; file phải chạy được, test/lint/build xanh.\n' +
    '- Conflict chạm nghiệp vụ mà không tự quyết được: làm theo mục «Không sửa được» (`.ai-manual.md`).\n'
  );
}

/** True when text still holds a git conflict marker line. */
export const hasConflictMarkers = (text) => /^(<{7}|>{7})( |$)/m.test(String(text));

/**
 * Paths whose rules/skills the fix agent gets: files the PR changed, files of the kept (trusted) inline comments,
 * and repo paths named in trusted text (issue, PR, kept comments). Repo-relative, deduped.
 */
export function fixContextPaths({ diff = [], comments = [], texts = [] } = {}) {
  const norm = (p) => String(p).trim().replace(/\\/g, '/').replace(/^\.?\//, '');
  const all = [...diff, ...comments.map((c) => c.path).filter(Boolean), ...texts.flatMap((text) => pathsIn(text))];
  return [...new Set(all.map(norm).filter(Boolean))];
}
