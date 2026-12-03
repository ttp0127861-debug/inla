// Logic of the Claude Review workflow: pick issues in status "In review", judge their PRs, decide merge or send back.
import { BOT, forbiddenPaths, trustedAuthor } from './ai-issues.mjs';

/** At most this many PRs per run. */
export const MAX_REVIEW_PRS = 10;
/** Diff text sent in the prompt; Claude reads the rest of the files itself. */
export const MAX_DIFF_BYTES = 300_000;
export const REVIEW_LABELS = {
  'claude-review-failed': ['f97316', 'Claude review không đạt, cần sửa PR'],
  'claude-resolve': ['2ea44f', 'Claude review đạt, PR đã merge'],
};
/** Issue status names (GitHub issue statuses, public preview). Names first, category key as fallback. */
export const STATUS = { inReview: 'In review', todo: { name: 'Todo', category: 'planned' } };

const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
export const isInReview = (issue) => sameName(issue.status?.name, STATUS.inReview);

/** GraphQL actors have no `[bot]` suffix; REST ones do. */
const login = (actor) => String(actor?.login ?? '').replace(/\[bot\]$/, '');
export const trustedActor = (node) =>
  login(node.author) === BOT.replace(/\[bot\]$/, '') || trustedAuthor({ author_association: node.authorAssociation });

/** Agent rules for a PR branch: `claude/…` may touch terraform, everything else gets the strict Codex rules. */
export const agentOfBranch = (branch) => (String(branch).startsWith('claude/') ? 'claude' : 'codex');

/**
 * GraphQL issue nodes -> what to review.
 * Issue: open, status In review, trusted author. PR: open, not draft, into main, same repo, trusted author.
 * Returns { prs: [{ number, sha, branch, agent, issues }], issues: [{ number, prs }], skipped: [text] }.
 */
export function selectReviews(nodes, max = MAX_REVIEW_PRS) {
  const prs = new Map();
  const issues = [];
  const skipped = [];
  for (const issue of [...nodes].sort((a, b) => a.number - b.number)) {
    if (!isInReview(issue)) continue;
    if (!trustedActor(issue)) {
      skipped.push(`#${issue.number}: tác giả issue không có quyền ghi repo`);
      continue;
    }
    const linked = issue.closedByPullRequestsReferences?.nodes ?? [];
    const usable = [];
    for (const pr of linked) {
      const why =
        pr.state !== 'OPEN' ? null
        : pr.isDraft ? 'PR đang draft'
        : pr.baseRefName !== 'main' ? `PR vào nhánh ${pr.baseRefName}, không phải main`
        : pr.isCrossRepository ? 'PR từ fork'
        : !trustedActor(pr) ? 'tác giả PR không có quyền ghi repo'
        : '';
      if (why === null) continue;
      if (why) skipped.push(`#${issue.number} / PR #${pr.number}: ${why}`);
      else usable.push(pr);
    }
    if (!usable.length) {
      skipped.push(`#${issue.number}: không có PR mở nào dùng được`);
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

/** Problems that fail a PR before any test: forbidden paths, symlinks or submodules. `raw` is `git diff --raw -z` split on NUL. */
export function pathProblems(paths, rawEntries, agent) {
  const problems = [];
  const bad = forbiddenPaths(paths, agent);
  if (bad.length) problems.push(`Thay đổi chạm vùng cấm: ${bad.join(', ')}`);
  const modes = rawEntries.filter((e) => e.startsWith(':')).map((e) => e.split(' ')[1]);
  if (modes.some((m) => m === '120000' || m === '160000')) problems.push('Thay đổi chứa symlink hoặc submodule.');
  return problems;
}

/** `claude -p --output-format json --json-schema` envelope -> review verdict. */
export function parseReview(raw) {
  const envelope = JSON.parse(raw);
  if (envelope.is_error) throw new Error(`Claude error: ${String(envelope.result).slice(0, 300)}`);
  const v = envelope.structured_output ?? JSON.parse(envelope.result);
  if (!['pass', 'fail'].includes(v?.verdict)) throw new Error('Missing verdict');
  if (typeof v.summary !== 'string' || !v.summary.trim()) throw new Error('Missing summary');
  const problems = Array.isArray(v.problems) ? v.problems : [];
  for (const p of problems) {
    if (![p?.location, p?.problem, p?.fix].every((s) => typeof s === 'string')) throw new Error('Invalid problem');
  }
  if (v.verdict === 'fail' && !problems.length) throw new Error('Fail without problems');
  return { verdict: v.verdict, summary: v.summary.trim(), problems };
}

/**
 * Results of the review jobs (untrusted: written next to the PR code) -> per issue decision.
 * results: { [pr]: { review?: verdict, checks?: { ok, lines, problems } } }, missing = job failed.
 * A PR passes when Claude says pass and every check passed. An issue passes when all its PRs pass;
 * a PR is merged only when every selected issue it closes passes.
 */
export function planReview(selection, results) {
  const prResult = new Map();
  for (const pr of selection.prs) {
    const r = results[pr.number] ?? {};
    const problems = [];
    if (!r.review) problems.push('Không có kết quả review của Claude (job lỗi hoặc hết thời gian, xem log).');
    else if (r.review.verdict !== 'pass') problems.push(...r.review.problems.map((p) => `\`${p.location}\`: ${p.problem} → ${p.fix}`));
    if (!r.checks) problems.push('Không có kết quả kiểm tra tự động.');
    else if (!r.checks.ok) problems.push(...(r.checks.problems?.length ? r.checks.problems : ['Kiểm tra tự động không đạt.']));
    prResult.set(pr.number, { ...pr, summary: r.review?.summary ?? '', checks: r.checks?.lines ?? '', problems, pass: !problems.length });
  }
  const issuePass = new Map(selection.issues.map((i) => [i.number, i.prs.every((n) => prResult.get(n)?.pass)]));
  const merge = [...prResult.values()].filter((pr) => pr.pass && pr.issues.every((n) => issuePass.get(n)));
  return {
    merge,
    issues: selection.issues.map((i) => ({
      number: i.number,
      pass: issuePass.get(i.number),
      prs: i.prs.map((n) => prResult.get(n)),
    })),
  };
}

/** Label edits: drop every label except priority P0–P3, then add `label`. */
export function resetLabelsArgs(labels, label) {
  const names = labels.map((l) => (typeof l === 'string' ? l : l.name));
  const drop = names.filter((n) => !/^P[0-3]$/i.test(n) && n !== label);
  return [...drop.flatMap((n) => ['--remove-label', n]), '--add-label', label];
}

/** Status option for Todo among the repository's statuses. */
export function todoStatus(statuses) {
  return (
    statuses.find((s) => sameName(s.name, STATUS.todo.name)) ??
    statuses.find((s) => s.category?.key === STATUS.todo.category) ??
    null
  );
}

/** Comment asking for a fix. */
export function failComment(issue) {
  const parts = issue.prs.map((pr) => {
    if (!pr) return '';
    const list = pr.problems.map((p) => `- ${p}`).join('\n');
    return `### PR #${pr.number}\n${pr.summary ? `${pr.summary}\n\n` : ''}${pr.pass ? 'PR này đạt, nhưng chưa merge vì PR khác của issue chưa đạt.' : `Cần sửa:\n${list}`}`;
  });
  return (
    `**Claude review không đạt.** Vui lòng sửa trên nhánh của PR theo các điểm dưới đây.\n\n${parts.join('\n\n')}\n\n` +
    'Sửa xong thì chuyển status issue về **In review** để Claude review lại.'
  );
}

export function passComment(issue) {
  const parts = issue.prs.map(
    (pr) => `- PR #${pr.number}: ${pr.summary}${pr.checks ? `\n\n  Kiểm tra tự động:\n${pr.checks.split('\n').map((l) => `  ${l}`).join('\n')}` : ''}`,
  );
  return `**Claude review đạt.** Đã squash merge:\n\n${parts.join('\n')}`;
}
