// Chạy Claude Code với token A3 trước; token đó hết hạn mức hoặc không hợp lệ thì chạy lại một lần với token INLA.
// CLAUDE_TOKEN_CHOICE=A3|INLA (input `claude_token` khi chạy tay): chỉ dùng token đó.
//   node ai-claude.mjs run [--reset] -- <tham số claude>   (prompt đọc từ stdin)
// --reset: agent sửa code; trước lần chạy lại, đưa thư mục hiện tại về đúng trạng thái trước lần chạy đầu.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Secret theo thứ tự dùng. */
export const TOKEN_VARS = ['CLAUDE_OAUTH_TOKEN_A3', 'CLAUDE_OAUTH_TOKEN_INLA'];

/**
 * Token user chọn khi chạy tay (input `claude_token` → env CLAUDE_TOKEN_CHOICE): `A3` hoặc `INLA` = chỉ dùng token đó,
 * không chạy lại với token khác. Trống hoặc `auto` = A3 trước, INLA dự phòng.
 */
export function tokenVars(env = process.env) {
  const choice = String(env.CLAUDE_TOKEN_CHOICE ?? '').trim().toUpperCase();
  if (!choice || choice === 'AUTO') return TOKEN_VARS;
  const name = `CLAUDE_OAUTH_TOKEN_${choice}`;
  if (!TOKEN_VARS.includes(name)) throw new Error(`CLAUDE_TOKEN_CHOICE không hợp lệ: ${choice} (dùng auto, A3 hoặc INLA)`);
  return [name];
}

/** [{ name, token }] có giá trị, theo thứ tự, bỏ token trùng. */
export function tokenEntries(env = process.env) {
  const seen = new Set();
  const out = [];
  for (const name of tokenVars(env)) {
    const token = String(env[name] ?? '').trim();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    out.push({ name, token });
  }
  return out;
}

export const claudeTokens = (env = process.env) => tokenEntries(env).map((e) => e.token);

/** Lỗi do token: hết hạn mức, bị giới hạn tốc độ, hết credit, token hết hạn hoặc sai. */
const EXHAUSTED =
  /hit your .*limit|usage limit|rate limit|limit reached|quota|credit balance|out of credits|\b429\b|\b401\b|invalid (api key|token|bearer|oauth)|(token|oauth|credential)s? (has |have |is )?(expired|revoked|invalid)|authenticat/i;
/** Hết lượt (--max-turns) là giới hạn của lần chạy, không phải của token: không chạy lại. */
const MAX_TURNS = /max[ _-]?turns/i;
export const isTokenExhausted = (text) => !MAX_TURNS.test(String(text ?? '')) && EXHAUSTED.test(String(text ?? ''));

const failed = (run) => Boolean(run.error) || run.status !== 0;
/** Phần cuối output: lỗi của claude -p nằm ở cuối, tránh bắt nhầm chữ trong nội dung agent viết. */
const tailText = (run) => `${String(run.stdout ?? '').slice(-2000)}\n${String(run.stderr ?? '').slice(-2000)}\n${run.error?.message ?? ''}`;

/**
 * spawnSync('claude', args, opts) với token đầu tiên. Lần chạy lỗi và lỗi đó do token thì gọi `beforeRetry`
 * rồi chạy lại với token kế tiếp. Trả về kết quả lần chạy cuối. Không bao giờ in token.
 */
export function runClaude(args, opts = {}, { env = process.env, spawn = spawnSync, beforeRetry = () => {}, log = console.log, errorText = tailText } = {}) {
  const entries = tokenEntries(env);
  if (!entries.length) throw new Error(`Thiếu secret ${tokenVars(env).join(' và ')}`);
  const base = { ...env };
  for (const name of [...TOKEN_VARS, 'CLAUDE_CODE_OAUTH_TOKEN']) delete base[name];
  let run;
  for (const [i, { name, token }] of entries.entries()) {
    if (i > 0) beforeRetry();
    run = spawn('claude', args, { ...opts, env: { ...base, CLAUDE_CODE_OAUTH_TOKEN: token } });
    if (!failed(run)) return run;
    const next = entries[i + 1];
    if (!next || !isTokenExhausted(errorText(run))) return run;
    log(`::warning::Claude lỗi với ${name} (hết hạn mức hoặc token không hợp lệ); chạy lại với ${next.name}.`);
  }
  return run;
}

/** Ghi lại trạng thái thư mục làm việc git `cwd`; hàm trả về đưa thư mục về đúng trạng thái đó. */
export function snapshotWorktree(cwd, git = (...args) => execFileSync('git', ['-c', 'user.name=ai-claude', '-c', 'user.email=ai-claude@localhost', ...args], { cwd, encoding: 'utf8' })) {
  const head = git('rev-parse', 'HEAD').trim();
  // File tracked đã sửa (nếu có). Rỗng khi thư mục sạch.
  const stash = git('stash', 'create').trim();
  // File untracked (không tính file bị ignore như node_modules) workflow đặt sẵn: giữ nội dung để ghi lại.
  const untracked = git('ls-files', '-z', '--others', '--exclude-standard').split('\0').filter(Boolean);
  const kept = new Map(untracked.map((f) => [f, readFileSync(resolve(cwd, f))]));
  return () => {
    git('reset', '--hard', '--quiet', head);
    git('clean', '-fdq');
    if (stash) git('stash', 'apply', '--quiet', stash);
    for (const [f, data] of kept) {
      mkdirSync(dirname(resolve(cwd, f)), { recursive: true });
      writeFileSync(resolve(cwd, f), data);
    }
  };
}

function main([command, ...rest]) {
  if (command !== 'run') throw new Error('Dùng: node ai-claude.mjs run [--reset] -- <tham số claude>');
  const sep = rest.indexOf('--');
  const flags = sep < 0 ? [] : rest.slice(0, sep);
  const args = sep < 0 ? rest : rest.slice(sep + 1);
  const input = readFileSync(0);
  const restore = flags.includes('--reset') ? snapshotWorktree(process.cwd()) : null;
  const spawn = (cmd, a, o) => {
    const run = spawnSync(cmd, a, o);
    process.stdout.write(run.stdout ?? '');
    process.stderr.write(run.stderr ?? '');
    return run;
  };
  const run = runClaude(args, { input, maxBuffer: 256 * 1024 * 1024 }, {
    spawn,
    beforeRetry: () => {
      if (!restore) return;
      restore();
      console.log('Đã đưa thư mục làm việc về trạng thái trước lần chạy đầu.');
    },
  });
  if (run.error) console.error(`claude lỗi: ${run.error.message}`);
  process.exitCode = run.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
