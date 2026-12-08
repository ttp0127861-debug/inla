import test from 'node:test';
import assert from 'node:assert/strict';
import * as review from './ai-review.mjs';
import { LABELS } from './ai-issues.mjs';

const pr = (number, extra = {}) => ({
  number,
  state: 'OPEN',
  isDraft: false,
  headRefOid: `sha${number}`,
  headRefName: `claude/issue-${number}`,
  baseRefName: 'main',
  isCrossRepository: false,
  authorAssociation: 'NONE',
  author: { login: 'github-actions' },
  ...extra,
});
const issue = (number, prs, extra = {}) => ({
  number,
  authorAssociation: 'OWNER',
  author: { login: 'owner' },
  status: { name: 'In review', category: { key: 'started' } },
  closedByPullRequestsReferences: { nodes: prs },
  ...extra,
});

test('select: only In review issues with usable PRs', () => {
  const { prs, issues, skipped } = review.selectReviews([
    issue(3, [pr(30)]),
    issue(1, [pr(10), pr(11, { state: 'MERGED' })]),
    issue(2, [pr(20)], { status: { name: 'In progress', category: { key: 'started' } } }),
    issue(4, [pr(40, { isDraft: true })]),
    issue(5, [pr(50, { isCrossRepository: true })]),
    issue(6, [pr(60, { author: { login: 'stranger' }, authorAssociation: 'CONTRIBUTOR' })]),
    issue(7, [pr(70)], { author: { login: 'stranger' }, authorAssociation: 'NONE' }),
    issue(8, [pr(80, { baseRefName: 'dev' })]),
    issue(9, [], { status: null }),
  ]);
  assert.deepEqual(issues, [
    { number: 1, prs: [10] },
    { number: 3, prs: [30] },
  ]);
  assert.deepEqual(prs.map((p) => [p.number, p.sha, p.agent, p.issues]), [
    [10, 'sha10', 'claude', [1]],
    [30, 'sha30', 'claude', [3]],
  ]);
  assert.equal(skipped.length, 9);
});

test('select: bot issue from REST login, non-Claude branch gets strict rules, shared PR listed once', () => {
  const shared = pr(10, { headRefName: 'feature/issue-1', author: { login: 'github-actions[bot]' } });
  const { prs, issues } = review.selectReviews([
    issue(1, [shared], { author: { login: 'github-actions' }, authorAssociation: 'NONE' }),
    issue(2, [shared]),
  ]);
  assert.deepEqual(prs, [{ number: 10, sha: 'sha10', branch: 'feature/issue-1', agent: 'other', issues: [1, 2] }]);
  assert.equal(issues.length, 2);
});

test('select: cap on PRs per run', () => {
  const nodes = Array.from({ length: 4 }, (_, i) => issue(i + 1, [pr(i + 10)]));
  const { prs, skipped } = review.selectReviews(nodes, 3);
  assert.equal(prs.length, 3);
  assert.match(skipped[0], /#4/);
});

test('status name match ignores case and spaces', () => {
  assert.ok(review.isInReview({ status: { name: ' in review ' } }));
  assert.ok(!review.isInReview({ status: { name: 'In progress' } }));
  assert.ok(!review.isInReview({}));
});

test('path problems: forbidden paths per agent, symlinks', () => {
  assert.deepEqual(review.pathProblems(['INLA-S/frontend/src/a.ts'], [':100644 100644 a b M'], 'other'), []);
  assert.match(review.pathProblems(['.github/workflows/x.yml'], [], 'claude')[0], /vùng cấm/);
  assert.match(review.pathProblems(['AGENTS.md'], [], 'claude')[0], /vùng cấm/);
  assert.deepEqual(review.pathProblems(['INLA-S/terraform/main.tf', 'INLA-S/backend/db/migrations/048.sql', '.github/scripts/a.mjs'], [], 'other'), []);
  assert.match(review.pathProblems(['a'], [':000000 120000 0 b A'], 'other')[0], /symlink/);
});

const envelope = (v) => JSON.stringify({ structured_output: v });
const passes = (verdicts = {}) =>
  ['correctness', 'security', 'consistency'].map((name) => ({ name, verdict: verdicts[name] ?? 'pass', notes: `đã soát ${name}` }));
const problem = (extra = {}) => ({ pass: 'correctness', location: 'a.ts:1', problem: 'p', fix: 'f', ...extra });

test('parse review: three passes required, a failed pass fails the review', () => {
  const ok = review.parseReview(envelope({ verdict: 'pass', summary: ' ok ', passes: passes(), problems: [] }));
  assert.equal(ok.verdict, 'pass');
  assert.equal(ok.summary, 'ok');
  assert.deepEqual(ok.passes.map((p) => p.name), ['correctness', 'security', 'consistency']);
  assert.throws(() => review.parseReview(envelope({ verdict: 'pass', summary: 'x', passes: passes().slice(0, 2), problems: [] })), /consistency/);
  const lied = review.parseReview(envelope({ verdict: 'pass', summary: 'x', passes: passes({ security: 'fail' }), problems: [] }));
  assert.equal(lied.verdict, 'fail');
  assert.equal(lied.problems[0].pass, 'security');
  assert.throws(() => review.parseReview(envelope({ verdict: 'fail', summary: 'x', passes: passes(), problems: [] })), /without problems/);
  assert.throws(() => review.parseReview(envelope({ verdict: 'maybe', summary: 'x', passes: passes(), problems: [] })));
  assert.throws(() => review.parseReview(JSON.stringify({ is_error: true, result: 'boom' })), /boom/);
  assert.equal(review.parseReview(JSON.stringify({ result: JSON.stringify({ verdict: 'pass', summary: 's', passes: passes() }) })).verdict, 'pass');
});

const stream = (skills, used, result) =>
  [
    JSON.stringify({ type: 'system', subtype: 'init', skills, slash_commands: ['compact'] }),
    ...used.map((s) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Skill', input: { skill: s } }] } })),
    JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Grep', input: { pattern: 'inla-code-review' } }] } }),
    'not json',
    JSON.stringify({ type: 'result', structured_output: result }),
  ].join('\n');

test('stream: skills loaded and used, final result parsed', () => {
  const all = review.REVIEW_SKILLS;
  const out = review.parseStream(stream(all, ['inla-code-review', 'inla-security-review'], { verdict: 'pass', summary: 's', passes: passes(), problems: [] }));
  assert.deepEqual(out.loaded, all);
  assert.deepEqual(out.used, ['inla-code-review', 'inla-security-review']);
  assert.equal(out.review.verdict, 'pass');
  assert.throws(() => review.parseStream('{"type":"system","subtype":"init"}'), /không trả kết quả/);
});

test('a skipped skill turns the review into a fail', () => {
  const base = { verdict: 'pass', summary: 's', passes: passes(), problems: [] };
  assert.equal(review.requireSkills(base, review.REVIEW_SKILLS), base);
  const out = review.requireSkills(base, ['inla-code-review', 'inla-security-review']);
  assert.equal(out.verdict, 'fail');
  assert.deepEqual(out.problems.map((p) => p.pass), ['consistency']);
  assert.match(out.problems[0].problem, /inla-cross-module-consistency/);
});

test('counterparts: schema and the openapi of every module involved', () => {
  const be = 'INLA-S/backend/';
  assert.deepEqual(review.counterpartFiles([`${be}quotation/src/a.js`]), [`${be}db/SCHEMA.md`, `${be}quotation/openapi.yaml`]);
  assert.deepEqual(review.counterpartFiles(['INLA-S/frontend/src/api/quotations.ts']), [
    `${be}db/SCHEMA.md`, `${be}users/openapi.yaml`, `${be}customer/openapi.yaml`, `${be}quotation/openapi.yaml`, `${be}configuration/openapi.yaml`,
    `${be}s3/openapi.yaml`,
  ]);
  assert.deepEqual(review.counterpartFiles([`${be}configuration/src/a.js`]), [`${be}db/SCHEMA.md`, `${be}configuration/openapi.yaml`]);
  assert.deepEqual(review.counterpartFiles([`${be}s3/openapi.yaml`, `${be}s3/src/x.js`]), [`${be}db/SCHEMA.md`]);
  assert.deepEqual(review.counterpartFiles(['README.md']), []);
  assert.deepEqual(review.counterpartFiles([`${be}users/src/a.js`], (f) => !f.endsWith('SCHEMA.md')), [`${be}users/openapi.yaml`]);
});

test('references are listed under the main checkout, not inlined', () => {
  const text = review.referencesText(['INLA-S/backend/db/SCHEMA.md', 'INLA-S/backend/quotation/openapi.yaml'], '/w/trusted');
  assert.match(text, /- `\/w\/trusted\/INLA-S\/backend\/db\/SCHEMA\.md`/);
  assert.match(text, /- `\/w\/trusted\/INLA-S\/backend\/quotation\/openapi\.yaml`/);
  assert.match(text, /Grep/);
  assert.ok(!text.includes('<reference'));
  assert.match(review.referencesText([], '/w/trusted'), /\(không có\)/);
});

const pass = { review: { verdict: 'pass', summary: 'tốt', passes: passes(), problems: [] }, checks: { ok: true, lines: '- [x] a', problems: [] } };
const selection = {
  prs: [
    { number: 10, sha: 'a', issues: [1] },
    { number: 20, sha: 'b', issues: [2] },
    { number: 21, sha: 'c', issues: [2] },
    { number: 30, sha: 'd', issues: [3] },
  ],
  issues: [
    { number: 1, prs: [10] },
    { number: 2, prs: [20, 21] },
    { number: 3, prs: [30] },
  ],
};

test('plan: merge only when Claude and checks pass for every PR of the issue', () => {
  const plan = review.planReview(selection, {
    10: pass,
    20: pass,
    21: { ...pass, review: { verdict: 'fail', summary: 'thiếu', passes: passes({ correctness: 'fail' }), problems: [problem()] } },
    30: { ...pass, checks: { ok: false, lines: '', problems: ['test đỏ'] } },
  });
  assert.deepEqual(plan.merge.map((p) => p.number), [10]);
  assert.deepEqual(plan.issues.map((i) => [i.number, i.pass]), [[1, true], [2, false], [3, false]]);
  assert.deepEqual(plan.issues[2].prs[0].problems, ['test đỏ']);
  assert.match(plan.issues[1].prs[1].problems[0], /\[correctness\] `a\.ts:1`/);
});

test('plan: a missing artifact fails the PR', () => {
  const plan = review.planReview({ prs: [selection.prs[0]], issues: [selection.issues[0]] }, {});
  assert.equal(plan.merge.length, 0);
  assert.equal(plan.issues[0].prs[0].problems.length, 2);
});

test('plan: Claude usage limit skips the issue instead of failing it', () => {
  const plan = review.planReview(selection, { 10: { unavailable: 'hết hạn mức' }, 20: pass, 21: pass, 30: pass });
  assert.deepEqual(plan.merge.map((p) => p.number), [20, 21, 30]);
  assert.equal(plan.issues[0].skip, 'hết hạn mức');
  assert.deepEqual(plan.issues[0].prs[0].problems, []);
  assert.equal(plan.issues[1].skip, undefined);
});

test('streamError and isUsageLimit', () => {
  const limit = '{"type":"system","subtype":"init"}\n{"type":"result","subtype":"success","is_error":true,"result":"You\'ve hit your 5-hour limit · resets 8pm (UTC)"}\n';
  assert.equal(review.streamError(limit), "You've hit your 5-hour limit · resets 8pm (UTC)");
  assert.equal(review.isUsageLimit(review.streamError(limit)), true);
  assert.equal(review.streamError('{"type":"result","is_error":false,"result":"ok"}'), null);
  assert.equal(review.streamError('không phải json'), null);
  assert.equal(review.isUsageLimit('Invalid API key'), false);
});

test('labels: keep P0-P3, drop the rest, add the new one', () => {
  assert.deepEqual(review.resetLabelsArgs([{ name: 'claude-pr' }, { name: 'P1' }, 'ready', { name: 'claude-resolve' }], 'claude-resolve'), [
    '--remove-label', 'claude-pr', '--remove-label', 'ready', '--add-label', 'claude-resolve',
  ]);
  assert.deepEqual(review.resetLabelsArgs([], 'claude-review-failed'), ['--add-label', 'claude-review-failed']);
});

test('todo status by name, then by category', () => {
  assert.equal(review.todoStatus([{ id: '1', name: 'Backlog', category: { key: 'backlog' } }, { id: '2', name: 'Todo', category: { key: 'planned' } }]).id, '2');
  assert.equal(review.todoStatus([{ id: '3', name: 'Cần làm', category: { key: 'planned' } }]).id, '3');
  assert.equal(review.todoStatus([]), null);
});

test('comments', () => {
  const plan = review.planReview(selection, { 10: pass, 20: pass, 21: {}, 30: pass });
  assert.match(review.passComment(plan.issues[0]), /PR #10/);
  const text = review.failComment(plan.issues[1]);
  assert.match(text, /In review/);
  assert.match(text, /PR #20[\s\S]*chưa merge vì PR khác/);
  assert.match(text, /PR #21[\s\S]*Cần sửa/);
});

test('review labels are declared in the shared label list', () => {
  for (const label of review.REVIEW_LABELS) assert.ok(LABELS[label], label);
  assert.equal(LABELS['claude-review-failed'][0], 'f97316');
  assert.equal(LABELS['claude-resolve'][0], '2ea44f');
});

test('pass comment lists the three passes', () => {
  const plan = review.planReview({ prs: [{ number: 10, sha: 'a', issues: [1] }], issues: [{ number: 1, prs: [10] }] }, { 10: pass });
  const text = review.passComment(plan.issues[0]);
  assert.match(text, /Đúng sai và nghiệp vụ: đạt/);
  assert.match(text, /Nhất quán xuyên module: đạt/);
});

test('review fails: count bot fail comments on the PR, manual at the limit', () => {
  const bot = { type: 'Bot' };
  const fail = review.prFailComment(107, ['[correctness] a', '[security] b']);
  assert.equal(fail, '**Claude review không đạt** cho issue #107.\n\n- [correctness] a\n- [security] b');
  const comments = [
    { user: bot, body: fail },
    { user: bot, body: '**Claude Code đã sửa theo comment review.**' },
    { user: { type: 'User' }, body: fail },
    { user: bot, body: '**Claude review không đạt.** Vui lòng sửa' },
    { user: bot, body: fail },
  ];
  assert.equal(review.countReviewFails(comments), 2);
  assert.equal(review.countReviewFails([]), 0);
  assert.equal(review.MAX_REVIEW_FAILS, 3);
  assert.match(review.manualComment(3), /lần thứ 3.*giới hạn 3.*`manual`/s);
});

test('dependsOn: issue numbers of the «Phụ thuộc» row only', () => {
  const body = '| Thuộc tính | Giá trị |\n| :--- | :--- |\n| **Phụ thuộc** | #35, #108 (T13a), #35 |\n| **Chặn** | #40 (T18) |\n';
  assert.deepEqual(review.dependsOn(body), [35, 108]);
  assert.deepEqual(review.dependsOn('| **Phụ thuộc** | Không |'), []);
  assert.deepEqual(review.dependsOn('Không có bảng, xem #12'), []);
  assert.deepEqual(review.dependsOn(null), []);
});

test('unblockable: all dependencies closed; with resolved, one of them just closed', () => {
  const items = [
    { number: 109, deps: [35, 108] },
    { number: 40, deps: [38, 39, 35, 109] },
    { number: 50, deps: [38] },
    { number: 51, deps: [] },
  ];
  const closed = new Set([38, 39, 108]);
  const isClosed = (n) => closed.has(n);
  assert.deepEqual(review.unblockable(items, [35], isClosed).map((i) => i.number), [109]);
  assert.deepEqual(review.unblockable(items, [109, 35], isClosed).map((i) => i.number), [109, 40]);
  // Chạy tay, không có resolved: mọi issue có đủ phụ thuộc đã đóng; issue không rõ phụ thuộc thì bỏ qua.
  assert.deepEqual(review.unblockable(items, null, isClosed).map((i) => i.number), [50]);
});

test('depends marker: written by Implement, read from the newest bot comment, merged with the body row', () => {
  assert.equal(review.dependsMarker([38, 39]), '<!-- ai-depends-on: 38,39 -->');
  assert.deepEqual(review.markerDeps(`text
${review.dependsMarker([38, 39])}`), [38, 39]);
  assert.deepEqual(review.markerDeps('<!-- ai-depends-on: 1 --> <!-- ai-depends-on: 2, 3,2 -->'), [2, 3]);
  assert.deepEqual(review.markerDeps('không có'), []);
  const bot = { type: 'Bot' };
  const comments = [
    { user: bot, body: review.dependsMarker([30]) },
    { user: bot, body: `**Chờ issue khác.**

${review.dependsMarker([38, 39])}` },
    { user: { type: 'User' }, body: review.dependsMarker([99]) },
    { user: bot, body: 'comment khác' },
  ];
  assert.deepEqual(review.issueDeps('| **Phụ thuộc** | #35, #38 |', comments), [35, 38, 39]);
  assert.deepEqual(review.issueDeps('', []), []);
});

test('review model: sonnet by default, opus for auth, db, migrations and terraform, override wins', () => {
  assert.equal(review.reviewModel(['INLA-S/frontend/src/pages/quotation/QuotePages.tsx', 'INLA-S/backend/quotation/src/index.js'], ''), 'sonnet');
  assert.equal(review.reviewModel([], undefined), 'sonnet');
  for (const p of [
    'INLA-S/frontend/src/auth/routeAccess.ts',
    'INLA-S/backend/users/src/middleware/auth.js',
    'INLA-S/backend/users/src/lib/cognitoClient.js',
    'INLA-S/backend/db/src/index.js',
    'INLA-S/backend/db/migrations/012_x.sql',
    'INLA-S/terraform/api/main.tf',
    'terraform/github.tf',
  ]) assert.equal(review.reviewModel(['README.md', p], ''), 'opus', p);
  assert.equal(review.reviewModel(['INLA-S/terraform/api/main.tf'], ' sonnet '), 'sonnet');
  assert.equal(review.reviewModel(['README.md'], 'opus'), 'opus');
});
