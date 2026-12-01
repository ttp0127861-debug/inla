import test from 'node:test';
import assert from 'node:assert/strict';
import * as lib from './ai-issues.mjs';

const item = (n, extra = {}) => ({
  title: `Lỗi ${n}`,
  files: [`src/a${n}.ts:10`],
  context: 'c',
  implementation: 'i',
  verification: 'v',
  ...extra,
});
const envelope = (response) => JSON.stringify({ response, stats: {} });
const accept = (number, score, extra = {}) => ({ number, score, verdict: 'accept', files: ['INLA-S/frontend/src/a.ts'], ...extra });

test('Gemini: an empty list is valid; fences and prose are tolerated', () => {
  assert.deepEqual(lib.parseGemini(envelope('[]')), []);
  assert.equal(lib.parseGemini(envelope('Kết quả:\n```json\n' + JSON.stringify([item(1)]) + '\n```')).length, 1);
});

test('Gemini: errors, a missing array and incomplete findings throw', () => {
  assert.throws(() => lib.parseGemini(JSON.stringify({ error: { message: 'quota' } })));
  assert.throws(() => lib.parseGemini(envelope('không có gì')));
  assert.throws(() => lib.parseGemini(envelope(JSON.stringify([{ title: 'x' }]))));
  assert.throws(() => lib.parseGemini('not json'));
});

test('at most 10 new issues, in order', () => {
  const out = lib.selectNew(Array.from({ length: 15 }, (_, i) => item(i)), []);
  assert.equal(out.length, 10);
  assert.equal(out[0].title, 'Lỗi 0');
});

test('duplicates are dropped: same run, same marker, same title, closed issues too', () => {
  assert.equal(lib.selectNew([item(1), item(1)], []).length, 1);
  assert.equal(lib.selectNew([item(1)], [{ title: 'tên khác', body: lib.issueBody(item(1)), state: 'closed' }]).length, 0);
  assert.equal(lib.selectNew([item(1)], [{ title: '[Daily Review] lỗi 1', body: null }]).length, 0);
});

test('issue body has four sections and a marker; mentions are inert outside code', () => {
  const body = lib.issueBody(item(1, { context: 'hỏi @someone, dùng `@media`' }));
  for (const h of ['Context', 'Target Files', 'Implementation Details', 'Verification']) assert.match(body, new RegExp(`## ${h}`));
  assert.equal(lib.readMarker(body), lib.fingerprint(item(1)));
  assert.doesNotMatch(body, /@someone/);
  assert.match(body, /`@media`/);
});

test('triage: the best 5 go to codex, the rest are ready, rejects are separate', () => {
  const verdicts = Array.from({ length: 8 }, (_, i) => accept(i + 1, i * 10));
  const plan = lib.planTriage([...verdicts, { number: 99, verdict: 'reject' }]);
  assert.deepEqual(plan.codex.map((v) => v.number), [8, 7, 6, 5, 4]);
  assert.deepEqual(plan.ready.map((v) => v.number), [3, 2, 1]);
  assert.deepEqual(plan.rejected.map((v) => v.number), [99]);
});

test('triage: an issue that needs a forbidden path is never sent to codex', () => {
  const plan = lib.planTriage([
    accept(1, 100, { needsForbiddenPaths: true }),
    accept(2, 90, { files: ['INLA-S/backend/db/migrations/047.sql'] }),
    accept(3, 1),
  ]);
  assert.deepEqual(plan.codex.map((v) => v.number), [3]);
  assert.deepEqual(plan.ready.map((v) => v.number), [1, 2]);
});

test('verdict parsing', () => {
  const ok = { verdict: 'accept', reason: 'r', score: 5, title: 't', body: 'b' };
  assert.equal(lib.parseVerdict(JSON.stringify({ structured_output: ok }), 7).number, 7);
  assert.equal(lib.parseVerdict(JSON.stringify({ result: JSON.stringify(ok) }), 7).title, 't');
  assert.throws(() => lib.parseVerdict(JSON.stringify({ is_error: true, result: 'x' }), 1));
  assert.throws(() => lib.parseVerdict(JSON.stringify({ structured_output: { ...ok, body: '' } }), 1));
});

test('forbidden paths', () => {
  const bad = [
    'terraform/main.tf',
    'INLA-S/terraform/api/main.tf',
    'INLA-S/backend/db/migrations/047.sql',
    '.github/workflows/a.yml',
    '.claude/settings.json',
    'INLA-S/frontend/.cursor/rules/a.mdc',
    'AGENTS.md',
    'INLA-S/backend/.env',
  ];
  assert.deepEqual(lib.forbiddenPaths([...bad, 'INLA-S/frontend/src/App.tsx', 'INLA-S/backend/db/SCHEMA.md']), bad);
});

test('codex selection: trusted authors only, no PR yet, in order', () => {
  const issues = [
    { number: 5, user: { login: lib.BOT }, author_association: 'NONE' },
    { number: 2, user: { login: 'me' }, author_association: 'OWNER' },
    { number: 3, user: { login: 'stranger' }, author_association: 'NONE' },
    { number: 4, user: { login: lib.BOT }, author_association: 'NONE' },
    { number: 6, user: { login: lib.BOT }, pull_request: {} },
  ];
  assert.deepEqual(lib.selectForCodex(issues, ['codex/issue-4']), [2, 5]);
});

test('checks follow the touched parts', () => {
  assert.deepEqual(lib.checksFor(['INLA-S/frontend/src/a.ts']).map((c) => c.script), ['test', 'lint', 'build']);
  assert.deepEqual(lib.checksFor(['INLA-S/backend/db/src/index.js']).map((c) => c.dir), ['INLA-S/backend/quotation']);
  assert.deepEqual(lib.checksFor(['INLA-S/backend/customer/src/a.js']), []);
});
