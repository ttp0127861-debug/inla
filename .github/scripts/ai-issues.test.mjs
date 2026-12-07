import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as lib from './ai-issues.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const item = (n, extra = {}) => ({
  title: `Lỗi ${n}`,
  files: [`src/a${n}.ts:10`],
  context: 'c',
  scenario: 's',
  implementation: 'i',
  verification: 'v',
  ...extra,
});
const rating = { severity: 'critical', likelihood: 'certain', effort: 'S', handoffReady: true };
const accept = (number, extra = {}) => ({ number, verdict: 'accept', files: ['INLA-S/frontend/src/a.ts'], ...rating, ...extra });

test('Cursor: result line is parsed; prose with brackets around a fence is tolerated; errors throw', () => {
  const line = (result, is_error = false) => JSON.stringify({ type: 'result', is_error, result });
  assert.deepEqual(lib.parseCursor(line('[]')), []);
  const text = 'Đã quét [51 file].\n```json\n' + JSON.stringify([item(1, { context: 'code: ```a[0]```' })]) + '\n```\nHết [xong].';
  assert.equal(lib.parseCursor(`cảnh báo\n${line(text)}\n`).length, 1);
  for (const bad of [line('Tôi không thể'), line('[]', true), '{}', '']) assert.throws(() => lib.parseCursor(bad));
});

test('Cursor: one more try after a failure, none for a bad key or model', () => {
  const good = { ok: true, stdout: JSON.stringify({ is_error: false, result: '[]' }), text: '' };
  for (const first of [{ ok: false, stdout: '', text: 'ECONNRESET' }, { ...good, stdout: 'xin lỗi' }]) {
    const answers = [first, good];
    const waits = [];
    assert.deepEqual(lib.cursorScan(() => answers.shift(), (m) => waits.push(m)), []);
    assert.deepEqual(waits, [3]);
  }
  for (const text of ['The provided API key is invalid.', 'Authentication required.', 'Cannot use this model: x.', 'You hit your usage limit']) {
    let calls = 0;
    assert.throws(() => lib.cursorScan(() => ((calls += 1), { ok: false, stdout: '', text }), () => {}), /Cursor lỗi/);
    assert.equal(calls, 1, text);
  }
});

test('at most 20 new issues, in order', () => {
  const out = lib.selectNew(Array.from({ length: 25 }, (_, i) => item(i)), []);
  assert.equal(out.length, 20);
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

test('triage: the best 5 go to claude, the rest are ready, rejects are separate', () => {
  const weak = [1, 2, 3].map((n) => accept(n, { severity: 'high', likelihood: 'likely' }));
  const strong = [4, 5, 6, 7, 8].map((n) => accept(n));
  const plan = lib.planTriage([...weak, ...strong, { number: 99, verdict: 'reject' }]);
  assert.deepEqual(plan.claude.map((v) => v.number), [4, 5, 6, 7, 8]);
  assert.deepEqual(plan.ready.map((v) => v.number), [1, 2, 3]);
  assert.deepEqual(plan.rejected.map((v) => v.number), [99]);
});

test('triage: an issue that needs a forbidden path is never sent to claude', () => {
  const plan = lib.planTriage([
    accept(1, { needsForbiddenPaths: true }),
    accept(2, { files: ['.github/workflows/sit.yml'] }),
    accept(3, { effort: 'L' }),
    accept(4, { files: ['INLA-S/backend/db/migrations/048.sql'] }),
  ]);
  assert.deepEqual(plan.claude.map((v) => v.number), [4, 3]);
  assert.deepEqual(plan.ready.map((v) => v.number), [1, 2]);
});

test('fixed score: ordering, cap for unclear work, minor issues are never automatic', () => {
  const s = (extra) => lib.scoreOf({ ...rating, ...extra });
  assert.equal(s({}), 100);
  assert.ok(s({ severity: 'high' }) > s({ severity: 'medium' }));
  assert.ok(s({ effort: 'S' }) > s({ effort: 'L' }));
  assert.ok(s({ handoffReady: false }) < lib.MIN_AUTO_SCORE);
  const plan = lib.planTriage([accept(1, { severity: 'low' }), accept(2, { handoffReady: false }), accept(3, { severity: 'high', likelihood: 'rare' })]);
  assert.deepEqual(plan.claude, []);
  assert.equal(plan.ready.length, 3);
});

test('findings without a real file:line are dropped, not created', () => {
  const real = item(1, { files: ['.github/scripts/ai-issues.mjs:1'] });
  const { kept, dropped } = lib.withEvidence([real, item(2), item(3, { files: ['.github/scripts/ai-issues.mjs'] })], root);
  assert.deepEqual(kept, [real]);
  assert.equal(dropped.length, 2);
});

test('verdict parsing', () => {
  const ok = { verdict: 'accept', reason: 'r', title: 't', body: 'b', ...rating };
  assert.equal(lib.parseVerdict(JSON.stringify({ structured_output: ok }), 7).number, 7);
  assert.equal(lib.parseVerdict(JSON.stringify({ result: JSON.stringify(ok) }), 7).title, 't');
  assert.throws(() => lib.parseVerdict(JSON.stringify({ is_error: true, result: 'x' }), 1));
  assert.throws(() => lib.parseVerdict(JSON.stringify({ structured_output: { ...ok, body: '' } }), 1));
  assert.throws(() => lib.parseVerdict(JSON.stringify({ structured_output: { ...ok, severity: 'huge' } }), 1));
});

test('forbidden paths', () => {
  const bad = [
    '.github/workflows/a.yml',
    '.claude/settings.json',
    'INLA-S/frontend/.cursor/rules/a.mdc',
    'AGENTS.md',
    'INLA-S/backend/.env',
  ];
  const ok = [
    'INLA-S/frontend/src/App.tsx',
    'INLA-S/backend/db/SCHEMA.md',
    'terraform/main.tf',
    'INLA-S/terraform/api/main.tf',
    'INLA-S/backend/db/migrations/048.sql',
    '.github/scripts/ai-issues.mjs',
    '.github/prompts/claude-implement.md',
  ];
  assert.deepEqual(lib.forbiddenPaths([...bad, ...ok]), bad);
});

test('implement takes at most 3 issues per run', () => {
  const issues = [1, 2, 3, 4, 5].map((number) => ({ number, author_association: 'OWNER', labels: [] }));
  assert.equal(lib.MAX_ISSUES_PER_RUN, 3);
  assert.equal(lib.selectIssues(issues, []).length, 3);
});

test('selection: trusted authors only, no Claude Code PR yet, in order', () => {
  const issues = [
    { number: 5, user: { login: lib.BOT }, author_association: 'NONE' },
    { number: 2, user: { login: 'me' }, author_association: 'OWNER' },
    { number: 3, user: { login: 'stranger' }, author_association: 'NONE' },
    { number: 4, user: { login: lib.BOT }, author_association: 'NONE' },
    { number: 6, user: { login: lib.BOT }, pull_request: {} },
  ];
  assert.deepEqual(lib.selectIssues(issues, ['claude/issue-4']), [2, 5]);
});

test('issue labels: manual input, claude by default', () => {
  assert.deepEqual(lib.issueLabels(undefined), ['claude']);
  assert.deepEqual(lib.issueLabels(' , '), ['claude']);
  assert.deepEqual(lib.issueLabels('bug, enhancement,bug'), ['bug', 'enhancement']);
});

test('agent: Claude Code only, own branches and labels', () => {
  assert.equal(lib.AGENT, 'claude');
  assert.equal(lib.branchFor(7), 'claude/issue-7');
  assert.ok(lib.LABELS.manual && lib.LABELS.claude && lib.LABELS['claude-failed']);
  assert.ok(!Object.keys(lib.LABELS).some((l) => l.includes('codex')));
});

test('priority: label first, then a filled Priority row, else P3', () => {
  assert.equal(lib.priorityOf({ labels: [{ name: 'P1' }], body: '| Priority | `P0 - Khẩn cấp` |' }), 1);
  assert.equal(lib.priorityOf({ labels: [], body: '| **Độ ưu tiên (Priority)** | `P2 - Trung bình` |' }), 2);
  assert.equal(lib.priorityOf({ body: '| Priority | `P0` / `P1` / `P2` / `P3` |' }), 3);
  assert.equal(lib.priorityOf({}), 3);
  assert.deepEqual(lib.raisePriority({ labels: [{ name: 'P2' }] }).args, ['--remove-label', 'P2', '--add-label', 'P1']);
  assert.deepEqual(lib.raisePriority({ labels: [] }).args, ['--add-label', 'P2']);
  assert.deepEqual(lib.raisePriority({ labels: ['P0'] }).args, ['--add-label', 'P0']);
});

test('selection: highest priority first, blocked skipped', () => {
  const issues = [
    { number: 2, user: { login: lib.BOT }, labels: [] },
    { number: 3, user: { login: lib.BOT }, labels: [{ name: 'P1' }] },
    { number: 4, user: { login: lib.BOT }, labels: [{ name: 'P0' }, { name: 'blocked' }] },
    { number: 5, user: { login: lib.BOT }, labels: [{ name: 'P2' }] },
  ];
  assert.deepEqual(lib.selectIssues(issues, [], 10), [3, 5, 2]);
});

test('terraform: every agent may edit it, secrets stay forbidden', () => {
  const paths = ['INLA-S/terraform/api/main.tf', 'terraform/github.tf', 'INLA-S/terraform/terraform.tfstate', 'terraform/x.tfvars', 'INLA-S/terraform/.terraform/p'];
  for (const agent of ['other', 'claude']) assert.deepEqual(lib.forbiddenPaths(paths, agent), paths.slice(2));
  assert.deepEqual(lib.forbiddenPaths(['INLA-S/terraform/.cursor/rules/terraform.mdc', '.github/workflows/x.yml', '.github/x.yml'], 'claude'), [
    'INLA-S/terraform/.cursor/rules/terraform.mdc',
    '.github/workflows/x.yml',
  ]);
});

test('env files: Claude Code branches may edit them, other branches may not', () => {
  const paths = ['INLA-S/frontend/.env.development', 'INLA-S/backend/.env', '.env'];
  assert.deepEqual(lib.forbiddenPaths(paths, 'other'), paths);
  assert.deepEqual(lib.forbiddenPaths(paths), paths);
  assert.deepEqual(lib.forbiddenPaths(paths, 'claude'), []);
  assert.deepEqual(lib.forbiddenPaths(['INLA-S/frontend/.env.development', 'INLA-S/backend/db/migrations/1.sql'], 'claude'), []);
});

test('terraform roots: nearest dir with a lock file, else the file dir', () => {
  const roots = new Set(['INLA-S/terraform', 'INLA-S/terraform/api', 'terraform']);
  const paths = ['INLA-S/terraform/api/lambda/main.tf', 'INLA-S/terraform/outputs.tf', 'terraform/github.tf', 'INLA-S/frontend/a.ts', 'INLA-S/terraform/README.md'];
  assert.deepEqual(lib.terraformRoots(paths, (d) => roots.has(d)), ['INLA-S/terraform', 'INLA-S/terraform/api', 'terraform']);
  assert.deepEqual(lib.terraformRoots(['INLA-S/terraform/new/x.tf'], () => false), ['INLA-S/terraform/new']);
  assert.deepEqual(lib.terraformChecks(['terraform']).map((c) => c.args[0]), ['fmt', 'init', 'validate']);
});

test('claude state labels: exactly one kept', () => {
  const args = lib.claudeStateArgs('manual');
  assert.deepEqual(args.slice(-2), ['--add-label', 'manual']);
  assert.ok(!args.slice(0, -2).includes('manual'));
  for (const l of ['claude', 'claude-working', 'claude-failed', 'claude-pr', 'claude-answered', 'blocked', 'ready']) assert.ok(args.includes(l));
  assert.ok(lib.LABELS['claude-working'] && lib.LABELS['claude-pr'] && lib.LABELS['claude-answered']);
});

test('issue đã đúng sẵn: gỡ mọi label trạng thái, không gắn label nào', () => {
  const args = lib.claudeClearArgs();
  assert.ok(!args.includes('--add-label'));
  for (const l of lib.CLAUDE_STATE_LABELS) assert.ok(args.includes(l), l);
  assert.equal(args.filter((a) => a === '--remove-label').length, lib.CLAUDE_STATE_LABELS.length);
  assert.equal(lib.RESOLVED_FILE, '.ai-resolved.md');
});

test('issue đã đúng sẵn: comment nêu căn cứ, cắt theo MAX_RESOLVED, chỉ cách mở lại', () => {
  const text = lib.resolvedComment('Claude Code', '  auth.js:104 đã chặn  ');
  assert.match(text, /^\*\*Đã đúng sẵn, đóng issue\.\*\* Claude Code/);
  assert.match(text, /auth\.js:104 đã chặn\n/);
  assert.match(text, /mở lại issue/);
  const long = lib.resolvedComment('Claude Code', 'x'.repeat(lib.MAX_RESOLVED + 50));
  assert.ok(!long.includes('x'.repeat(lib.MAX_RESOLVED + 1)));
});

test('secret leaks: full value or URL password, empty secrets ignored', () => {
  const url = 'postgresql://reader:s3cr3t-pass-123@ep-x.neon.tech/inla?sslmode=require';
  assert.deepEqual(lib.leakedSecrets('ok, không có gì', [url, '', undefined]), []);
  assert.equal(lib.leakedSecrets(`DATABASE_URL=${url}`, [url]).length, 2);
  assert.deepEqual(lib.leakedSecrets('mật khẩu s3cr3t-pass-123', [url]), ['s3cr3t-pass-123']);
  assert.deepEqual(lib.leakedSecrets('bucket inla-s-dev-x', ['not a url']), []);
});

test('issue status: query per issue, Todo by name or planned category', () => {
  const query = lib.issueStatusQuery([22, 'x', 30]);
  assert.match(query, /i22: issue\(number: 22\) \{ status/);
  assert.match(query, /i30: issue\(number: 30\)/);
  assert.doesNotMatch(query, /number: x|NaN/);
  const statuses = lib.issueStatuses({
    data: {
      repository: {
        i22: { status: { name: 'Todo', category: { key: 'planned' } } },
        i30: { status: null },
        i31: null,
      },
    },
  });
  assert.deepEqual(statuses.get(22), { name: 'Todo', category: 'planned' });
  assert.equal(statuses.get(30), null);
  assert.equal(statuses.get(31), null);
  assert.equal(lib.hasStatus({ name: ' todo ', category: 'planned' }, 'Todo'), true);
  assert.equal(lib.hasStatus({ name: 'Cần làm', category: 'planned' }, 'Todo'), true);
  assert.equal(lib.hasStatus({ name: 'In review', category: 'started' }, 'Todo'), false);
  assert.equal(lib.hasStatus(null, 'Todo'), false);
});

test('blocked file: only other positive issue numbers', () => {
  assert.deepEqual(lib.parseBlocked('{"dependsOn":[7,"8",7,9,-1,1.5],"reason":"r"}', 9), { dependsOn: [7, 8], reason: 'r' });
  assert.equal(lib.parseBlocked('{"dependsOn":[9]}', 9), null);
  assert.equal(lib.parseBlocked('not json', 9), null);
  const issues = [
    { number: 2, user: { login: lib.BOT } },
    { number: 3, user: { login: lib.BOT } },
  ];
  // Only Claude Code's own PR blocks an issue.
  assert.deepEqual(lib.selectIssues(issues, ['someone/issue-2', 'claude/issue-3'], 10), [2]);
});

test('checks follow the touched parts', () => {
  assert.deepEqual(lib.checksFor(['INLA-S/frontend/src/a.ts']).map((c) => c.script), ['test', 'lint', 'build']);
  assert.deepEqual(lib.checksFor(['INLA-S/backend/db/src/index.js']).map((c) => c.dir), ['INLA-S/backend/quotation']);
  assert.deepEqual(lib.checksFor(['INLA-S/backend/customer/src/a.js']), []);
});

test('UX scan: envelope, screenshot list and screens section', () => {
  const env = (o) => JSON.stringify(o);
  const found = lib.parseScanEnvelope(env({ is_error: false, structured_output: { findings: [item(1, { screens: ['guest-mobile-login.png'] })] } }));
  assert.equal(found.length, 1);
  assert.deepEqual(lib.parseScanEnvelope(env({ result: '{"findings":[]}' })), []);
  assert.throws(() => lib.parseScanEnvelope(env({ is_error: true, result: 'hết hạn mức' })), /hết hạn mức/);
  assert.throws(() => lib.parseScanEnvelope(env({ structured_output: { findings: [{ title: 'x' }] } })), /Invalid finding/);
  assert.throws(() => lib.parseScanEnvelope(env({ structured_output: {} })), /no findings array/);
  assert.match(lib.issueBody(found[0]), /## Màn hình \(UX scan\)\n- `guest-mobile-login\.png`/);
  assert.doesNotMatch(lib.issueBody(item(2)), /UX scan/);
  assert.ok('ux' in lib.LABELS);

  const manifest = {
    shots: [
      {
        file: 'sales-desktop-quotations.png',
        role: 'sales',
        viewport: 'desktop',
        screen: 'quotations',
        url: '/quotations',
        source: ['INLA-S/frontend/src/pages/quotation/QuotePages.tsx'],
        dialogs: ['confirm: Rời trang?'],
        note: 'danh sách có thể trống',
      },
    ],
  };
  const text = lib.uxShotsText(manifest, String.raw`C:\tmp\shots`);
  assert.match(text, /^## Ảnh chụp màn hình \(1\)/);
  assert.match(text, /`C:\/tmp\/shots\/sales-desktop-quotations\.png` \(màn `quotations`\): role sales, desktop, URL \/quotations/);
  assert.match(text, /dialog gốc của trình duyệt: "confirm: Rời trang\?"/);
  assert.match(text, /ghi chú: danh sách có thể trống/);
  assert.match(lib.uxShotsText({}, 'x'), /\(không có\)/);
});
