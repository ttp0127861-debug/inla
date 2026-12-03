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

test('select: bot issue from REST login, codex branch gets strict rules, shared PR listed once', () => {
  const shared = pr(10, { headRefName: 'codex/issue-1', author: { login: 'github-actions[bot]' } });
  const { prs, issues } = review.selectReviews([
    issue(1, [shared], { author: { login: 'github-actions' }, authorAssociation: 'NONE' }),
    issue(2, [shared]),
  ]);
  assert.deepEqual(prs, [{ number: 10, sha: 'sha10', branch: 'codex/issue-1', agent: 'codex', issues: [1, 2] }]);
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
  assert.deepEqual(review.pathProblems(['INLA-S/frontend/src/a.ts'], [':100644 100644 a b M'], 'codex'), []);
  assert.match(review.pathProblems(['.github/workflows/x.yml'], [], 'claude')[0], /vùng cấm/);
  assert.match(review.pathProblems(['INLA-S/terraform/main.tf'], [], 'codex')[0], /vùng cấm/);
  assert.deepEqual(review.pathProblems(['INLA-S/terraform/main.tf'], [], 'claude'), []);
  assert.match(review.pathProblems(['a'], [':000000 120000 0 b A'], 'codex')[0], /symlink/);
});

const envelope = (v) => JSON.stringify({ structured_output: v });
test('parse review', () => {
  assert.deepEqual(review.parseReview(envelope({ verdict: 'pass', summary: ' ok ', problems: [] })), { verdict: 'pass', summary: 'ok', problems: [] });
  assert.throws(() => review.parseReview(envelope({ verdict: 'fail', summary: 'x', problems: [] })), /without problems/);
  assert.throws(() => review.parseReview(envelope({ verdict: 'maybe', summary: 'x', problems: [] })));
  assert.throws(() => review.parseReview(JSON.stringify({ is_error: true, result: 'boom' })), /boom/);
  assert.equal(review.parseReview(JSON.stringify({ result: JSON.stringify({ verdict: 'pass', summary: 's' }) })).verdict, 'pass');
});

const pass = { review: { verdict: 'pass', summary: 'tốt', problems: [] }, checks: { ok: true, lines: '- [x] a', problems: [] } };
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
    21: { ...pass, review: { verdict: 'fail', summary: 'thiếu', problems: [{ location: 'a.ts:1', problem: 'p', fix: 'f' }] } },
    30: { ...pass, checks: { ok: false, lines: '', problems: ['test đỏ'] } },
  });
  assert.deepEqual(plan.merge.map((p) => p.number), [10]);
  assert.deepEqual(plan.issues.map((i) => [i.number, i.pass]), [[1, true], [2, false], [3, false]]);
  assert.deepEqual(plan.issues[2].prs[0].problems, ['test đỏ']);
  assert.match(plan.issues[1].prs[1].problems[0], /a\.ts:1/);
});

test('plan: a missing artifact fails the PR', () => {
  const plan = review.planReview({ prs: [selection.prs[0]], issues: [selection.issues[0]] }, {});
  assert.equal(plan.merge.length, 0);
  assert.equal(plan.issues[0].prs[0].problems.length, 2);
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
