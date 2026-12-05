import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fix from './ai-fix.mjs';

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
const issue = (number, labels, prs, extra = {}) => ({
  number,
  authorAssociation: 'OWNER',
  author: { login: 'owner' },
  status: { name: 'Todo', category: { key: 'planned' } },
  labels: { nodes: labels.map((name) => ({ name })) },
  closedByPullRequestsReferences: { nodes: prs },
  ...extra,
});

test('fixPatterns: default and list', () => {
  assert.deepEqual(fix.fixPatterns(''), ['*review-failed']);
  assert.deepEqual(fix.fixPatterns(' a, b ,a'), ['a', 'b']);
});

test('matchesAny: * wildcard, case-insensitive, whole name', () => {
  assert.ok(fix.matchesAny('claude-review-failed', ['*review-failed']));
  assert.ok(fix.matchesAny('Review-Failed', ['*review-failed']));
  assert.ok(!fix.matchesAny('review-failed-old', ['*review-failed']));
  assert.ok(fix.matchesAny('a.b', ['a.b']));
  assert.ok(!fix.matchesAny('axb', ['a.b']));
});

test('selectFixes: Todo + label + usable PR, priority first', () => {
  const nodes = [
    issue(1, ['claude-review-failed'], [pr(10)]),
    issue(2, ['claude-review-failed', 'P1'], [pr(20)]),
    issue(3, ['claude-pr'], [pr(30)]),
    issue(4, ['claude-review-failed'], [pr(40)], { status: { name: 'In review', category: { key: 'started' } } }),
    issue(5, ['claude-review-failed'], [pr(50, { isCrossRepository: true })]),
    issue(6, ['claude-review-failed'], [pr(60, { state: 'CLOSED' })]),
    issue(7, ['claude-review-failed'], [pr(70)], { authorAssociation: 'NONE', author: { login: 'stranger' } }),
  ];
  const s = fix.selectFixes(nodes, ['*review-failed']);
  assert.deepEqual(s.issues.map((i) => i.number), [2, 1]);
  assert.deepEqual(s.prs.map((p) => [p.number, p.sha, p.branch, p.agent]), [[20, 'sha20', 'claude/issue-20', 'claude'], [10, 'sha10', 'claude/issue-10', 'claude']]);
  // #4 status, #5 fork (PR + issue), #6 không PR mở, #7 tác giả.
  assert.equal(s.skipped.length, 5);
});

test('selectFixes: a non-Claude branch gets the stricter rules, max PRs', () => {
  const s = fix.selectFixes([issue(1, ['x-review-failed'], [pr(10, { headRefName: 'feature/issue-1' })])], ['*review-failed']);
  assert.equal(s.prs[0].agent, 'other');
  const many = fix.selectFixes([issue(1, ['r'], [pr(10)]), issue(2, ['r'], [pr(20)])], ['r'], 1);
  assert.deepEqual(many.issues.map((i) => i.number), [1]);
});

test('trustedComment', () => {
  assert.ok(fix.trustedComment({ user: { login: 'github-actions[bot]' }, author_association: 'NONE' }));
  assert.ok(fix.trustedComment({ user: { login: 'me' }, author_association: 'OWNER' }));
  assert.ok(!fix.trustedComment({ user: { login: 'x' }, author_association: 'NONE' }));
});

test('commentsText: oldest first, drops oldest when too long', () => {
  const items = [
    { where: 'PR #1', user: 'b', at: '2026-01-02', body: 'second' },
    { where: 'issue #1', user: 'a', at: '2026-01-01', body: 'first' },
    { where: 'PR #1', user: 'c', at: '2026-01-03', body: '  ', path: 'x.js' },
  ];
  const text = fix.commentsText(items);
  assert.ok(text.indexOf('first') < text.indexOf('second'));
  assert.ok(!text.includes('by="c"'));
  const cut = fix.commentsText(items, 90);
  assert.ok(cut.includes('second') && !cut.includes('>\nfirst') && cut.startsWith('(bỏ 1'));
  assert.equal(fix.commentsText([]), '(không có comment nào)');
});

test('issueOutcome', () => {
  const r = new Map([[10, { status: 'ok' }], [20, { status: 'manual', reason: 'm' }]]);
  assert.equal(fix.issueOutcome({ prs: [10] }, r).status, 'ok');
  assert.equal(fix.issueOutcome({ prs: [10, 20] }, r).status, 'manual');
  assert.equal(fix.issueOutcome({ prs: [10, 30] }, r).status, 'failed');
});

test('replaceLabelsArgs removes everything, adds label', () => {
  assert.deepEqual(fix.replaceLabelsArgs([{ name: 'P1' }, 'claude-review-failed', 'claude-pr'], 'claude-pr'), [
    '--remove-label', 'P1', '--remove-label', 'claude-review-failed', '--add-label', 'claude-pr',
  ]);
});

test('mergePromptText: nothing without a merge, conflict list when there are conflicts', () => {
  assert.equal(fix.mergePromptText({}), '');
  assert.match(fix.mergePromptText({ mainSha: 'a'.repeat(40) }), /không có conflict/);
  const text = fix.mergePromptText({ mainSha: 'b'.repeat(40), conflicts: ['INLA-S/x.ts'] });
  assert.match(text, /Conflict với main/);
  assert.match(text, /`INLA-S\/x\.ts`/);
});

test('hasConflictMarkers', () => {
  assert.equal(fix.hasConflictMarkers('a\n<<<<<<< HEAD\nb\n=======\nc\n>>>>>>> main\n'), true);
  assert.equal(fix.hasConflictMarkers('a\n>>>>>>>\n'), true);
  assert.equal(fix.hasConflictMarkers('const s = "<<<<<<< not at line start";\n'), false);
  assert.equal(fix.hasConflictMarkers('=======\n'), false);
});

test('fixContextPaths: diff, inline comment files and paths named in trusted text, deduped', () => {
  const paths = fix.fixContextPaths({
    diff: ['INLA-S/frontend/src/App.tsx', 'INLA-S/backend/s3/src/index.js'],
    comments: [{ body: 'a' }, { path: 'INLA-S/backend/users/src/index.js', body: 'b' }, { path: './INLA-S/frontend/src/App.tsx' }],
    texts: ['Sửa thêm backend/db/SCHEMA.md và `INLA-S/backend/s3/src/index.js:12`', null, 'không có đường dẫn'],
  });
  assert.deepEqual(paths, [
    'INLA-S/frontend/src/App.tsx',
    'INLA-S/backend/s3/src/index.js',
    'INLA-S/backend/users/src/index.js',
    'INLA-S/backend/db/SCHEMA.md',
  ]);
  assert.deepEqual(fix.fixContextPaths({}), []);
});
