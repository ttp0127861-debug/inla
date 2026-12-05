import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as claude from './ai-claude.mjs';

const A3 = 'fake-token-a3';
const INLA = 'fake-token-inla';
const env = (extra = {}) => ({ PATH: '/bin', CLAUDE_OAUTH_TOKEN_A3: A3, CLAUDE_OAUTH_TOKEN_INLA: INLA, ...extra });

/** Fake spawnSync: answers in order, records the token and options of each call. */
function fakeSpawn(...answers) {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    calls.push({ cmd, args, opts, token: opts.env.CLAUDE_CODE_OAUTH_TOKEN });
    return { status: 0, stdout: '', stderr: '', ...answers[calls.length - 1] };
  };
  return { spawn, calls };
}
const quiet = () => {
  const lines = [];
  return { lines, log: (l) => lines.push(l) };
};

test('claudeTokens: A3 then INLA, trimmed, empty and duplicates dropped', () => {
  assert.deepEqual(claude.claudeTokens(env()), [A3, INLA]);
  assert.deepEqual(claude.claudeTokens(env({ CLAUDE_OAUTH_TOKEN_A3: '  ' })), [INLA]);
  assert.deepEqual(claude.claudeTokens(env({ CLAUDE_OAUTH_TOKEN_A3: ` ${INLA}\n` })), [INLA]);
  assert.deepEqual(claude.claudeTokens({}), []);
});

test('CLAUDE_TOKEN_CHOICE: empty/auto = A3 then INLA; A3 or INLA = only that token', () => {
  assert.deepEqual(claude.claudeTokens(env({ CLAUDE_TOKEN_CHOICE: '' })), [A3, INLA]);
  assert.deepEqual(claude.claudeTokens(env({ CLAUDE_TOKEN_CHOICE: 'auto' })), [A3, INLA]);
  assert.deepEqual(claude.claudeTokens(env({ CLAUDE_TOKEN_CHOICE: 'A3' })), [A3]);
  assert.deepEqual(claude.claudeTokens(env({ CLAUDE_TOKEN_CHOICE: ' inla ' })), [INLA]);
  assert.throws(() => claude.claudeTokens(env({ CLAUDE_TOKEN_CHOICE: 'X' })), /CLAUDE_TOKEN_CHOICE không hợp lệ/);
});

test('runClaude: chosen token out of usage -> no retry with the other token', () => {
  const { spawn, calls } = fakeSpawn({ status: 1, stdout: 'usage limit reached' });
  const run = claude.runClaude([], {}, { env: env({ CLAUDE_TOKEN_CHOICE: 'INLA' }), spawn, log: quiet().log, beforeRetry: () => assert.fail('no retry') });
  assert.equal(run.status, 1);
  assert.deepEqual(calls.map((c) => c.token), [INLA]);
});

test('runClaude: chosen token empty -> error names that secret, even if the other exists', () => {
  const { spawn } = fakeSpawn();
  assert.throws(
    () => claude.runClaude([], {}, { env: env({ CLAUDE_TOKEN_CHOICE: 'A3', CLAUDE_OAUTH_TOKEN_A3: '' }), spawn }),
    /Thiếu secret CLAUDE_OAUTH_TOKEN_A3$/,
  );
});

test('isTokenExhausted: limit, quota and auth errors only', () => {
  for (const text of [
    'Claude AI usage limit reached|1764900000',
    "You've hit your limit · resets 5pm",
    'API Error: 429 {"type":"rate_limit_error"}',
    'API Error: 401 {"type":"authentication_error","message":"OAuth token has expired"}',
    'Invalid API key · Please run /login',
    'Credit balance is too low',
    'Failed to authenticate',
  ]) assert.ok(claude.isTokenExhausted(text), text);
  for (const text of [
    '',
    null,
    'Error: tests failed',
    'ETIMEDOUT',
    'API Error: 500 Internal server error',
    'Error: Reached max turns (80)',
    '{"type":"result","subtype":"error_max_turns","is_error":true,"result":"limit reached"}',
  ]) {
    assert.equal(claude.isTokenExhausted(text), false, String(text));
  }
});

test('runClaude: A3 out of usage -> runs again with INLA after beforeRetry', () => {
  const { spawn, calls } = fakeSpawn({ status: 1, stdout: 'Claude AI usage limit reached|123' }, { status: 0, stdout: 'ok' });
  let resets = 0;
  const { lines, log } = quiet();
  const run = claude.runClaude(['-p'], { input: 'prompt' }, { env: env(), spawn, log, beforeRetry: () => (resets += 1) });
  assert.equal(run.stdout, 'ok');
  assert.deepEqual(calls.map((c) => c.token), [A3, INLA]);
  assert.equal(resets, 1);
  assert.equal(calls[1].opts.input, 'prompt');
  assert.match(lines.join('\n'), /::warning::.*CLAUDE_OAUTH_TOKEN_A3.*CLAUDE_OAUTH_TOKEN_INLA/);
});

test('runClaude: A3 empty -> INLA directly, no retry', () => {
  const { spawn, calls } = fakeSpawn({ status: 0 });
  claude.runClaude([], {}, { env: env({ CLAUDE_OAUTH_TOKEN_A3: '' }), spawn, log: quiet().log, beforeRetry: () => assert.fail('no retry') });
  assert.deepEqual(calls.map((c) => c.token), [INLA]);
});

test('runClaude: success or another failure -> no retry', () => {
  const ok = fakeSpawn({ status: 0 });
  claude.runClaude([], {}, { env: env(), spawn: ok.spawn, log: quiet().log });
  assert.equal(ok.calls.length, 1);

  const bad = fakeSpawn({ status: 1, stderr: 'Error: tests failed' });
  const run = claude.runClaude([], {}, { env: env(), spawn: bad.spawn, log: quiet().log, beforeRetry: () => assert.fail('no retry') });
  assert.equal(run.status, 1);
  assert.equal(bad.calls.length, 1);

  const timeout = fakeSpawn({ status: null, error: new Error('spawnSync claude ETIMEDOUT') });
  claude.runClaude([], {}, { env: env(), spawn: timeout.spawn, log: quiet().log });
  assert.equal(timeout.calls.length, 1);
});

test('runClaude: both out of usage -> last result; no token reaches logs or the child env', () => {
  const { spawn, calls } = fakeSpawn({ status: 1, stdout: 'usage limit' }, { status: 1, stdout: 'usage limit again' });
  const { lines, log } = quiet();
  const run = claude.runClaude([], {}, { env: env({ CLAUDE_CODE_OAUTH_TOKEN: 'old' }), spawn, log });
  assert.equal(run.stdout, 'usage limit again');
  assert.equal(calls.length, 2);
  for (const l of lines) assert.ok(!l.includes(A3) && !l.includes(INLA), l);
  for (const c of calls) {
    assert.equal(c.opts.env.CLAUDE_OAUTH_TOKEN_A3, undefined);
    assert.equal(c.opts.env.CLAUDE_OAUTH_TOKEN_INLA, undefined);
    assert.equal(c.opts.env.PATH, '/bin');
  }
  assert.throws(() => claude.runClaude([], {}, { env: {}, spawn }), /Thiếu secret/);
});

test('runClaude: a limit word inside a long, otherwise failing output is not a token error', () => {
  const { spawn, calls } = fakeSpawn({ status: 1, stdout: `Sửa lỗi 401 ở authenticate()\n${'x'.repeat(5000)}\nError: tests failed` });
  claude.runClaude([], {}, { env: env(), spawn, log: quiet().log });
  assert.equal(calls.length, 1);
});

test('snapshotWorktree: restores HEAD, tracked edits and untracked files, keeps ignored ones', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-claude-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8' });
  try {
    git('init', '-q');
    git('config', 'core.autocrlf', 'false');
    writeFileSync(join(dir, '.gitignore'), 'node_modules/\n');
    writeFileSync(join(dir, 'a.txt'), 'a\n');
    git('add', '-A');
    git('commit', '-qm', 'init');
    // State left by the workflow before Claude: an edited tracked file, an untracked file, node_modules.
    writeFileSync(join(dir, 'a.txt'), 'a edited\n');
    writeFileSync(join(dir, 'placed.md'), 'placed\n');
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(join(dir, 'node_modules', 'dep.js'), 'dep\n');
    const restore = claude.snapshotWorktree(dir);

    // First Claude run: edits, new files, even a commit.
    writeFileSync(join(dir, 'a.txt'), 'by claude\n');
    writeFileSync(join(dir, 'placed.md'), 'changed\n');
    writeFileSync(join(dir, 'new.ts'), 'new\n');
    git('add', '-A');
    git('commit', '-qm', 'claude');
    writeFileSync(join(dir, 'later.ts'), 'later\n');

    restore();
    assert.equal(git('log', '--format=%s').trim(), 'init');
    assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'a edited\n');
    assert.equal(readFileSync(join(dir, 'placed.md'), 'utf8'), 'placed\n');
    assert.ok(!existsSync(join(dir, 'new.ts')));
    assert.ok(!existsSync(join(dir, 'later.ts')));
    assert.ok(existsSync(join(dir, 'node_modules', 'dep.js')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
