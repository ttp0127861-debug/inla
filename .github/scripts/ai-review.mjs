// Logic of the Claude Review workflow: pick issues in status "In review", judge their PRs, decide merge or send back.
import { BOT, forbiddenPaths, trustedAuthor } from './ai-issues.mjs';

/** At most this many PRs per run. */
export const MAX_REVIEW_PRS = 10;
/** Diff text sent in the prompt; Claude reads the rest of the files itself. */
export const MAX_DIFF_BYTES = 200_000;
/** Where the review job writes the main checkout path for the Claude step (`--add-dir`), next to prompt.md. */
export const MAIN_DIR_FILE = 'main-dir.txt';

/**
 * Cross-module reference files (schema, openapi), listed instead of inlined: they were ~80% of the prompt
 * while a review needs only the operations and tables the diff touches. Claude greps the main copy in `mainDir`.
 */
export function referencesText(files, mainDir) {
  if (!files.length) return '\n## Tài liệu tham chiếu xuyên module\n\n(không có)\n';
  return (
    `\n## Tài liệu tham chiếu xuyên module (bản trên main, không chèn sẵn)\n\n` +
    `Bản trên \`main\` nằm trong \`${mainDir}/\` (đọc được bằng \`Read\`, \`Grep\`). ` +
    'Dùng `Grep` tìm đúng path, operation, schema hay bảng mà diff chạm tới, rồi `Read` đoạn đó bằng `offset`/`limit`; ' +
    'không đọc cả file. File PR có sửa thì đọc bản của PR trong thư mục hiện tại.\n\n' +
    `${files.map((f) => `- \`${mainDir}/${f}\``).join('\n')}\n`
  );
}
/** Labels this workflow sets; colors and descriptions live in `LABELS` of ai-issues.mjs. */
export const REVIEW_LABELS = ['claude-review-failed', 'claude-resolve'];
/** Review fails of one PR before the issue goes to `manual` instead of another automatic fix. */
export const MAX_REVIEW_FAILS = 3;
/** Start of the comment this workflow posts on a PR that fails review. */
export const PR_FAIL_PREFIX = '**Claude review không đạt** cho issue #';
export const prFailComment = (issueNumber, problems) =>
  `${PR_FAIL_PREFIX}${issueNumber}.\n\n${problems.map((p) => `- ${p}`).join('\n')}`;
/** Review fails already recorded on a PR: bot comments (REST objects) that start with `PR_FAIL_PREFIX`. */
export const countReviewFails = (comments) =>
  comments.filter((c) => c.user?.type === 'Bot' && String(c.body ?? '').startsWith(PR_FAIL_PREFIX)).length;
/** Comment when an issue reaches `MAX_REVIEW_FAILS`. */
export const manualComment = (fails) =>
  `**Claude review không đạt lần thứ ${fails}** (giới hạn ${MAX_REVIEW_FAILS}). ` +
  'Dừng sửa tự động, gắn `manual`: cần người xem lại issue hoặc PR. ' +
  'Muốn Claude thử tiếp thì gỡ `manual`, gắn `claude-review-failed` rồi chạy Claude Fix Review.';
/** Issue numbers in the «Phụ thuộc» row of the issue's property table (`| **Phụ thuộc** | #107 (T14a), #38 |`). */
export function dependsOn(body) {
  const row = String(body ?? '')
    .split('\n')
    .find((l) => /^\s*\|\s*\**\s*Phụ thuộc\b/i.test(l));
  if (!row) return [];
  const cell = row.split('|').slice(2).join('|');
  return [...new Set([...cell.matchAll(/#(\d+)/g)].map((m) => Number(m[1])))];
}
/** Hidden marker Claude Implement adds to its `blocked` comment, listing the issues it waits for. */
export const dependsMarker = (numbers) => `<!-- ai-depends-on: ${numbers.join(',')} -->`;
/** Issue numbers of the last `ai-depends-on` marker in `text`. */
export function markerDeps(text) {
  const all = [...String(text ?? '').matchAll(/<!-- ai-depends-on: ([\d,\s]*) -->/g)];
  if (!all.length) return [];
  return [...new Set(all.at(-1)[1].split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0))];
}
/**
 * Dependencies of a blocked issue: the «Phụ thuộc» row of its body plus the marker of the newest bot comment that has one
 * (comments: REST objects, oldest first). Markers from people are ignored.
 */
export function issueDeps(body, comments = []) {
  const marked = [...comments].reverse().find((c) => c.user?.type === 'Bot' && markerDeps(c.body).length);
  return [...new Set([...dependsOn(body), ...markerDeps(marked?.body)])];
}
/**
 * Blocked issues to hand back to Claude: every dependency is closed and, when `resolved` is given, at least one of them
 * is in `resolved` (issues closed just now). `items` are `{ number, deps }`; `isClosed(n)` tells whether issue n is closed.
 */
export function unblockable(items, resolved, isClosed) {
  const done = new Set(resolved ?? []);
  return items.filter(
    (i) => i.deps.length && (!resolved || i.deps.some((d) => done.has(d))) && i.deps.every((d) => done.has(d) || isClosed(d)),
  );
}
/** Issue status names (GitHub issue statuses, public preview). Names first, category key as fallback. */
export const STATUS = { inReview: 'In review', todo: { name: 'Todo', category: 'planned' } };

const sameName = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
export const isInReview = (issue) => sameName(issue.status?.name, STATUS.inReview);

/** GraphQL actors have no `[bot]` suffix; REST ones do. */
const login = (actor) => String(actor?.login ?? '').replace(/\[bot\]$/, '');
export const trustedActor = (node) =>
  login(node.author) === BOT.replace(/\[bot\]$/, '') || trustedAuthor({ author_association: node.authorAssociation });

/** Path rules for a PR branch: `claude/…` may touch `.env*`, every other branch gets the stricter rules. */
export const agentOfBranch = (branch) => (String(branch).startsWith('claude/') ? 'claude' : 'other');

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

/** The three review passes and the repo skill each one must use (`.claude/skills/<skill>/SKILL.md` on main). */
export const PASSES = {
  correctness: 'inla-code-review',
  security: 'inla-security-review',
  consistency: 'inla-cross-module-consistency',
};
export const REVIEW_SKILLS = Object.values(PASSES);

/** Đường dẫn nhạy cảm (quyền, DB, hạ tầng): review bằng opus. */
const SENSITIVE = [/(^|\/)auth\//i, /[^/]*auth[^/]*$/i, /cognito/i, /^INLA-S\/backend\/db\//, /(^|\/)migrations\//, /(^|\/)terraform\//];
export const isSensitivePath = (path) => SENSITIVE.some((re) => re.test(String(path)));
/** Model review: `override` (biến CLAUDE_REVIEW_MODEL) nếu có; không thì opus khi diff chạm đường dẫn nhạy cảm, còn lại sonnet. */
export function reviewModel(paths, override) {
  const chosen = String(override ?? '').trim();
  if (chosen) return chosen;
  return paths.some(isSensitivePath) ? 'opus' : 'sonnet';
}

/** Structured review -> verdict. All three passes are required; a failed pass fails the review. */
export function toReview(v) {
  if (!['pass', 'fail'].includes(v?.verdict)) throw new Error('Missing verdict');
  if (typeof v.summary !== 'string' || !v.summary.trim()) throw new Error('Missing summary');
  const passes = Array.isArray(v.passes) ? v.passes : [];
  for (const name of Object.keys(PASSES)) {
    const p = passes.find((x) => x?.name === name);
    if (!p || !['pass', 'fail'].includes(p.verdict) || typeof p.notes !== 'string') throw new Error(`Missing pass ${name}`);
  }
  const problems = Array.isArray(v.problems) ? v.problems : [];
  for (const p of problems) {
    if (![p?.location, p?.problem, p?.fix].every((s) => typeof s === 'string')) throw new Error('Invalid problem');
  }
  const failed = passes.filter((p) => p.verdict === 'fail' && Object.hasOwn(PASSES, p.name));
  const verdict = v.verdict === 'fail' || failed.length ? 'fail' : 'pass';
  if (verdict === 'fail' && !problems.length) {
    if (!failed.length) throw new Error('Fail without problems');
    problems.push(...failed.map((p) => ({ pass: p.name, location: '(không ghi)', problem: p.notes, fix: 'Xem ghi chú của lượt review.' })));
  }
  return {
    verdict,
    summary: v.summary.trim(),
    passes: Object.keys(PASSES).map((name) => passes.find((x) => x.name === name)),
    problems,
  };
}

/** `claude -p --output-format json --json-schema` envelope -> review verdict. */
export function parseReview(raw) {
  const envelope = JSON.parse(raw);
  if (envelope.is_error) throw new Error(`Claude error: ${String(envelope.result).slice(0, 300)}`);
  return toReview(envelope.structured_output ?? JSON.parse(envelope.result));
}

/**
 * `claude -p --output-format stream-json --verbose` output -> { review, loaded, used }.
 * `loaded`: review skills listed in the init message; `used`: review skills Claude invoked with the Skill tool.
 */
export function parseStream(text) {
  const events = String(text).split('\n').filter((l) => l.trim().startsWith('{')).map((l) => {
    try {
      return JSON.parse(l);
    } catch {
      return null;
    }
  }).filter(Boolean);
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
  const listed = JSON.stringify([...(init?.skills ?? []), ...(init?.slash_commands ?? [])]);
  const loaded = REVIEW_SKILLS.filter((s) => listed.includes(s));
  const used = new Set();
  for (const e of events.filter((x) => x.type === 'assistant')) {
    for (const c of e.message?.content ?? []) {
      if (c?.type !== 'tool_use' || c.name !== 'Skill') continue;
      const input = JSON.stringify(c.input ?? {});
      for (const s of REVIEW_SKILLS) if (input.includes(s)) used.add(s);
    }
  }
  const result = events.findLast((e) => e.type === 'result');
  if (!result) throw new Error('Claude không trả kết quả');
  return { review: parseReview(JSON.stringify(result)), loaded, used: [...used] };
}

/** Message of Claude's final result when the run ended in an error (hết hạn mức, lỗi API), else null. */
export function streamError(text) {
  const result = String(text)
    .split('\n')
    .filter((l) => l.trim().startsWith('{'))
    .map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    })
    .findLast((e) => e?.type === 'result');
  if (!result?.is_error) return null;
  return String(result.result || result.terminal_reason || 'Claude báo lỗi').slice(0, 500);
}

/** Written by the review job when Claude could not run; read by apply. */
export const UNAVAILABLE_FILE = 'unavailable.json';

/** Usage or rate limit of the Claude account: retry later instead of failing the PR. */
export const isUsageLimit = (message) => /hit your .*limit|usage limit|rate limit|overloaded/i.test(String(message));

/** A review that skipped a required skill is not trusted: it becomes a fail with one problem per missing pass. */
export function requireSkills(review, used) {
  const missing = Object.entries(PASSES).filter(([, skill]) => !used.includes(skill));
  if (!missing.length) return review;
  return {
    ...review,
    verdict: 'fail',
    problems: [
      ...review.problems,
      ...missing.map(([name, skill]) => ({
        pass: name,
        location: '(review)',
        problem: `Claude không chạy skill \`${skill}\` cho lượt ${name}, nên kết quả review chưa đủ tin cậy.`,
        fix: 'Chạy lại workflow Claude Review PRs (chuyển status issue về In review).',
      })),
    ],
  };
}

const BE = 'INLA-S/backend/';
const FE = 'INLA-S/frontend/';
const MODULES = ['users', 'customer', 'quotation', 'configuration', 's3'];
/**
 * Reference files a cross-module review needs for the changed paths, beyond the diff:
 * the db schema, the openapi of every backend module involved, and for frontend changes every module's openapi.
 */
export function counterpartFiles(paths, exists = () => true) {
  const files = new Set();
  const touches = (prefix) => paths.some((p) => p.startsWith(prefix));
  const fe = touches(FE);
  const be = MODULES.filter((m) => touches(`${BE}${m}/`));
  if (fe || be.length || touches(`${BE}db/`) || touches('INLA-S/terraform/')) files.add(`${BE}db/SCHEMA.md`);
  for (const m of fe || touches(`${BE}db/`) || touches('INLA-S/terraform/') ? MODULES : be) files.add(`${BE}${m}/openapi.yaml`);
  return [...files].filter((f) => !paths.includes(f) && exists(f));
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
    // Claude không chạy được (hết hạn mức…): không phải lỗi của PR, để lần sau review lại.
    if (r.unavailable) {
      prResult.set(pr.number, { ...pr, summary: '', passes: [], checks: '', problems: [], pass: false, unavailable: String(r.unavailable) });
      continue;
    }
    const problems = [];
    if (!r.review) problems.push('Không có kết quả review của Claude (job lỗi hoặc hết thời gian, xem log).');
    else if (r.review.verdict !== 'pass') problems.push(...r.review.problems.map((p) => `${p.pass ? `[${p.pass}] ` : ''}\`${p.location}\`: ${p.problem} → ${p.fix}`));
    if (!r.checks) problems.push('Không có kết quả kiểm tra tự động.');
    else if (!r.checks.ok) problems.push(...(r.checks.problems?.length ? r.checks.problems : ['Kiểm tra tự động không đạt.']));
    prResult.set(pr.number, { ...pr, summary: r.review?.summary ?? '', passes: r.review?.passes ?? [], checks: r.checks?.lines ?? '', problems, pass: !problems.length });
  }
  const issuePass = new Map(selection.issues.map((i) => [i.number, i.prs.every((n) => prResult.get(n)?.pass)]));
  const merge = [...prResult.values()].filter((pr) => pr.pass && pr.issues.every((n) => issuePass.get(n)));
  return {
    merge,
    issues: selection.issues.map((i) => {
      const prs = i.prs.map((n) => prResult.get(n));
      const unavailable = prs.find((p) => p?.unavailable)?.unavailable;
      return { number: i.number, pass: issuePass.get(i.number), prs, ...(unavailable ? { skip: unavailable } : {}) };
    }),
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

export const PASS_TITLES = { correctness: 'Đúng sai và nghiệp vụ', security: 'Bảo mật', consistency: 'Nhất quán xuyên module' };
const passLines = (pr) =>
  (pr.passes ?? []).map((p) => `  - ${PASS_TITLES[p.name] ?? p.name}: ${p.verdict === 'pass' ? 'đạt' : 'không đạt'}. ${String(p.notes).replace(/\s+/g, ' ').slice(0, 400)}`).join('\n');

export function passComment(issue) {
  const parts = issue.prs.map((pr) => {
    const passes = passLines(pr);
    const checks = pr.checks ? `\n\n  Kiểm tra tự động:\n${pr.checks.split('\n').map((l) => `  ${l}`).join('\n')}` : '';
    return `- PR #${pr.number}: ${pr.summary}${passes ? `\n\n${passes}` : ''}${checks}`;
  });
  return `**Claude review đạt.** Đã squash merge:\n\n${parts.join('\n')}`;
}
