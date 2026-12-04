// Commands of the Claude Review workflow. Every child process gets an argument array: no shell, no interpolation.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as lib from './ai-issues.mjs';
import * as ctx from './ai-context.mjs';
import * as tf from './ai-terraform.mjs';
import * as review from './ai-review.mjs';
import { runClaude } from './ai-claude.mjs';

const repo = process.env.GITHUB_REPOSITORY;
const [owner, name] = String(repo).split('/');
const opts = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 };
const gh = (args, extra = {}) => execFileSync('gh', args, { ...opts, ...extra });
const list = (path) => JSON.parse(gh(['api', '--paginate', '--slurp', `repos/${repo}/${path}`])).flat();
const output = (key, value) => appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const graphql = (query, vars = {}) =>
  JSON.parse(gh(['api', 'graphql', '-f', `query=${query}`, ...Object.entries(vars).flatMap(([k, v]) => [typeof v === 'number' ? '-F' : '-f', `${k}=${v}`])]))
    .data;

const errors = [];
function attempt(what, fn) {
  try {
    fn();
  } catch (error) {
    errors.push(what);
    console.log(`::error::${what}: ${String(error.stderr || error.message).split('\n')[0]}`);
  }
}

const ISSUES_QUERY = `query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 50, after: $cursor, states: OPEN) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number authorAssociation author { login }
        status { name category { key } }
        closedByPullRequestsReferences(first: 10, includeClosedPrs: false) {
          nodes { number state isDraft headRefOid headRefName baseRefName isCrossRepository authorAssociation author { login } }
        }
      }
    }
  }
}`;

const commands = {
  // Issues in status "In review" and their open PRs.
  select() {
    const nodes = [];
    let cursor = null;
    do {
      const page = graphql(ISSUES_QUERY, { owner, name, ...(cursor ? { cursor } : {}) }).repository.issues;
      nodes.push(...page.nodes);
      cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (cursor);
    if (nodes.length && nodes.every((n) => n.status == null)) {
      console.log('::warning::Không đọc được status của issue nào. Repo đã bật issue status (public preview) chưa?');
    }
    const selection = review.selectReviews(nodes);
    for (const s of selection.skipped) console.log(`::notice::Bỏ qua ${s}`);
    console.log(`Issue In review: ${selection.issues.map((i) => `#${i.number} (PR ${i.prs.map((n) => `#${n}`).join(', ')})`).join('; ') || '(không có)'}`);
    output('prs', JSON.stringify(selection.prs));
    output('selection', JSON.stringify(selection));
  },

  // Runs in the review job. `prDir` is the PR checkout (untrusted), `trusted` the main checkout with the scripts and rules.
  prompt(prJson, prDir, trusted, promptFile, outDir) {
    const pr = JSON.parse(prJson);
    mkdirSync(outDir, { recursive: true });
    const git = (...args) => execFileSync('git', ['-C', prDir, ...args], opts);
    const range = `origin/main...${pr.sha}`;
    const paths = git('diff', '--name-only', '--no-renames', '-z', range).split('\0').filter(Boolean);
    const raw = git('diff', '--raw', '--no-renames', '-z', range).split('\0').filter(Boolean);
    writeFileSync(join(outDir, 'paths.json'), JSON.stringify({ paths, raw }));
    let diff = git('diff', '--no-renames', '--no-ext-diff', range);
    if (Buffer.byteLength(diff) > review.MAX_DIFF_BYTES) {
      diff = `${Buffer.from(diff).subarray(0, review.MAX_DIFF_BYTES).toString('utf8')}\n… (diff bị cắt; tự mở file để đọc phần còn lại)\n`;
    }
    const meta = JSON.parse(gh(['api', `repos/${repo}/pulls/${Number(pr.number)}`]));
    const issues = pr.issues.map((n) => JSON.parse(gh(['api', `repos/${repo}/issues/${Number(n)}`])));
    const areas = ctx.areasFor(paths);
    const rules = ctx.contextText(areas, { skills: true, root: trusted });
    // Cross-module references from main: db schema, openapi of the modules involved, plus each area's own refs.
    const refFiles = [...new Set([...review.counterpartFiles(paths, (f) => existsSync(join(trusted, f))), ...areas.flatMap((a) => a.refs)])]
      .filter((f) => !paths.includes(f) && existsSync(join(trusted, f)));
    // Chỉ liệt kê đường dẫn; Claude tự Grep bản main (thư mục được mở bằng --add-dir ở bước claude).
    const mainDir = resolve(trusted);
    writeFileSync(join(outDir, review.MAIN_DIR_FILE), mainDir);
    const refText = review.referencesText(refFiles, mainDir);
    const text =
      `${readFileSync(promptFile, 'utf8')}\n## AGENTS.md (bản trên main)\n\n${readFileSync(join(trusted, 'AGENTS.md'), 'utf8')}\n${rules}\n${refText}\n` +
      issues.map((i) => `<issue number="${i.number}">\n# ${i.title}\n\n${i.body ?? ''}\n</issue>\n`).join('\n') +
      `\n<pull_request number="${pr.number}" branch="${pr.branch}">\n# ${meta.title}\n\n${meta.body ?? ''}\n</pull_request>\n` +
      `\n## File đã đổi\n${paths.map((p) => `- ${p}`).join('\n') || '(không có)'}\n\n<diff>\n${diff}\n</diff>\n`;
    writeFileSync(join(outDir, 'prompt.md'), text);
    console.log(`PR #${pr.number}: ${paths.length} file, prompt ${Math.round(Buffer.byteLength(text) / 1000)} KB`);
  },

  // Claude: read-only tools plus Skill, no GitHub token, run in the PR checkout.
  // Review skills come from main, copied to ~/.claude/skills by the workflow; `--setting-sources user` keeps the PR's own .claude/ out.
  claude(prDir, schemaFile, outDir) {
    // Sonnet mặc định; opus khi PR chạm auth, DB, migrations hoặc terraform. CLAUDE_REVIEW_MODEL ghi đè cho mọi PR.
    const pathsFile = join(outDir, 'paths.json');
    const changed = existsSync(pathsFile) ? json(pathsFile).paths : [];
    const model = review.reviewModel(changed, process.env.CLAUDE_REVIEW_MODEL);
    console.log(`Model review: ${model}`);
    const tools = 'Read,Glob,Grep,Skill';
    const args = [
      '-p', '--model', model, '--output-format', 'stream-json', '--verbose', '--json-schema', JSON.stringify(json(schemaFile)),
      '--tools', tools, '--allowedTools', tools, '--strict-mcp-config', '--setting-sources', 'user',
    ];
    // Bản main của SCHEMA.md/openapi.yaml (prompt chỉ liệt kê đường dẫn): cho Read/Grep đọc thư mục đó.
    const mainDirFile = join(outDir, review.MAIN_DIR_FILE);
    if (existsSync(mainDirFile)) args.push(`--add-dir=${readFileSync(mainDirFile, 'utf8').trim()}`);
    const input = readFileSync(join(outDir, 'prompt.md'), 'utf8');
    // Token A3 trước, hết hạn mức thì INLA (agent chỉ đọc, không cần dọn thư mục trước khi chạy lại).
    const run = runClaude(args, { ...opts, cwd: prDir, input, timeout: 45 * 60 * 1000 }, {
      errorText: (r) => review.streamError(r.stdout) ?? `${String(r.stdout ?? '').slice(-2000)}\n${String(r.stderr ?? '').slice(-2000)}`,
    });
    writeFileSync(join(outDir, 'claude-stream.jsonl'), run.stdout ?? '');
    if (run.error) throw run.error;
    if (run.status !== 0) {
      const message = review.streamError(run.stdout);
      if (message && review.isUsageLimit(message)) {
        // apply giữ nguyên issue để lần chạy sau review lại, không đánh PR là không đạt.
        writeFileSync(join(outDir, review.UNAVAILABLE_FILE), JSON.stringify({ reason: message }));
      }
      throw new Error(`Claude dừng (exit ${run.status}): ${message ?? (run.stderr || run.stdout).slice(-300)}`);
    }
    const { review: parsed, loaded, used } = review.parseStream(run.stdout);
    const missingSkills = review.REVIEW_SKILLS.filter((s) => !loaded.includes(s));
    if (missingSkills.length) console.log(`::warning::Danh sách skill lúc khởi động không có: ${missingSkills.join(', ')}`);
    console.log(`Skill đã dùng: ${used.join(', ') || '(không có)'}`);
    const verdict = review.requireSkills(parsed, used);
    writeFileSync(join(outDir, 'review.json'), JSON.stringify(verdict));
    console.log(verdict.verdict, verdict.summary);
    for (const p of verdict.passes) console.log(`[${p.name}] ${p.verdict}: ${p.notes}`);
    for (const p of verdict.problems) console.log(`- [${p.pass}] ${p.location}: ${p.problem}`);
  },

  // Forbidden paths, then the same tests as the implement workflows. Runs after Claude, without secrets.
  checks(prJson, prDir, outDir) {
    const pr = JSON.parse(prJson);
    const finish = (ok, lines, problems) => writeFileSync(join(outDir, 'checks.json'), JSON.stringify({ ok, lines, problems }));
    const { paths, raw } = json(join(outDir, 'paths.json'));
    if (!paths.length) return finish(false, '', ['PR không có thay đổi nào so với main.']);
    const problems = review.pathProblems(paths, raw, pr.agent);
    if (problems.length) return finish(false, '', problems);
    const root = resolve(prDir);
    const checks = [
      ...lib.checksFor(paths).map((c) => ({ dir: c.dir, cmd: 'npm', args: ['run', c.script], label: `npm run ${c.script}` })),
      ...(lib.canEditTerraform(pr.agent)
        ? tf.withZipStubs(lib.terraformChecks(lib.terraformRoots(paths, (d) => existsSync(join(root, d, '.terraform.lock.hcl')))))
        : []),
    ];
    const failed = checks.filter(
      (c) => spawnSync(c.cmd, c.args, { cwd: join(root, c.dir), stdio: 'inherit', timeout: 15 * 60 * 1000 }).status !== 0,
    );
    const lines = checks.map((c) => `- [${failed.includes(c) ? ' ' : 'x'}] \`${c.dir}\`: \`${c.label}\``).join('\n') || '- Phần này chưa có kiểm tra tự động.';
    finish(!failed.length, lines, failed.map((c) => `Kiểm tra không đạt: \`${c.dir}\` (\`${c.label}\`)`));
  },

  // Has write access; everything under `root` is untrusted data from the review jobs.
  apply(root) {
    const selection = JSON.parse(process.env.SELECTION);
    for (const label of review.REVIEW_LABELS) {
      const [color, description] = lib.LABELS[label];
      gh(['label', 'create', label, '--color', color, '--description', description, '--force']);
    }
    const results = {};
    for (const pr of selection.prs) {
      const dir = ctx.artifactDir(root, `review-${pr.number}`, selection.prs.length);
      const read = (file) => {
        try {
          return existsSync(join(dir, file)) ? json(join(dir, file)) : undefined;
        } catch {
          return undefined;
        }
      };
      const r = read('review.json');
      let checked;
      try {
        checked = r ? review.parseReview(JSON.stringify({ structured_output: r })) : undefined;
      } catch {
        checked = undefined;
      }
      const c = read('checks.json');
      const u = checked ? undefined : read(review.UNAVAILABLE_FILE);
      results[pr.number] = {
        review: checked,
        unavailable: u ? String(u.reason ?? 'Claude không chạy được').slice(0, 300) : undefined,
        checks: c && { ok: c.ok === true, lines: String(c.lines ?? '').slice(0, 3000), problems: (c.problems ?? []).map((p) => String(p).slice(0, 500)) },
      };
    }
    const plan = review.planReview(selection, results);

    const merged = new Set();
    const mergeErrors = new Map();
    for (const pr of plan.merge) {
      try {
        gh(['pr', 'merge', String(pr.number), '--squash', '--delete-branch', '--match-head-commit', pr.sha]);
        merged.add(pr.number);
        console.log(`Đã merge PR #${pr.number}`);
      } catch (error) {
        const why = String(error.stderr || error.message).split('\n')[0];
        mergeErrors.set(pr.number, why);
        console.log(`::error::Merge PR #${pr.number}: ${why}`);
        errors.push(`Merge PR #${pr.number}`);
      }
    }

    let todo;
    const statusTodo = () => {
      todo ??= review.todoStatus(graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { planningStatuses(first: 20) { nodes { id name category { key } } } } }`, { owner, name }).repository.planningStatuses?.nodes ?? []);
      if (!todo) throw new Error('Repo không có status Todo');
      return todo;
    };
    const comment = (number, text) => gh(['issue', 'comment', String(number), '--body-file', '-'], { input: lib.neutralizeMentions(text) });

    const sentBack = [];
    const resolved = [];
    for (const issue of plan.issues) {
      attempt(`Cập nhật issue #${issue.number}`, () => {
        if (issue.skip) {
          console.log(`::warning::#${issue.number}: Claude không chạy được (${issue.skip}); giữ nguyên trạng thái, lần chạy sau review lại.`);
          return;
        }
        const current = JSON.parse(gh(['api', `repos/${repo}/issues/${issue.number}`]));
        for (const pr of issue.prs) {
          const why = mergeErrors.has(pr.number) && `Không merge được: ${mergeErrors.get(pr.number)}`;
          if (why && !pr.problems.includes(why)) {
            pr.pass = false;
            pr.problems = [...pr.problems, why];
          }
        }
        const pass = issue.pass && issue.prs.every((pr) => merged.has(pr.number));
        if (pass) {
          comment(issue.number, review.passComment(issue));
          const now = JSON.parse(gh(['api', `repos/${repo}/issues/${issue.number}`]));
          if (now.state === 'open') gh(['issue', 'close', String(issue.number), '--reason', 'completed']);
          gh(['issue', 'edit', String(issue.number), ...review.resetLabelsArgs(now.labels ?? [], 'claude-resolve')]);
          console.log(`#${issue.number}: đạt, đã đóng.`);
          resolved.push(issue.number);
          return;
        }
        comment(issue.number, review.failComment(issue));
        let fails = 0;
        for (const pr of issue.prs.filter((p) => !p.pass)) {
          comment(pr.number, review.prFailComment(issue.number, pr.problems));
          fails = Math.max(fails, review.countReviewFails(list(`issues/${pr.number}/comments?per_page=100`)));
        }
        const manual = fails >= review.MAX_REVIEW_FAILS;
        if (manual) comment(issue.number, review.manualComment(fails));
        gh(['issue', 'edit', String(issue.number), ...review.resetLabelsArgs(current.labels ?? [], manual ? 'manual' : 'claude-review-failed')]);
        if (!manual) sentBack.push(issue.number);
        graphql(`mutation($issue: ID!, $status: ID!) { setIssueStatus(input: { issueId: $issue, statusId: $status }) { issue { number } } }`, {
          issue: current.node_id,
          status: statusTodo().id,
        });
        console.log(`#${issue.number}: không đạt (lần ${fails}), đã chuyển về Todo${manual ? ', gắn manual' : ''}.`);
      });
    }
    // Label gắn bằng GITHUB_TOKEN không kích hoạt workflow khác; workflow_dispatch thì có.
    if (sentBack.length) {
      attempt('Chạy Claude Fix Review', () => gh(['workflow', 'run', 'claude-fix-review.yml', '--ref', 'main']));
      console.log(`Đã yêu cầu Claude Fix Review cho ${sentBack.map((n) => `#${n}`).join(', ')}.`);
    }

    // Đóng issue bằng GITHUB_TOKEN không kích hoạt Claude Unblock, nên mở khóa ngay tại đây.
    if (resolved.length) unblock(resolved, statusTodo, comment);
  },

  // Claude Unblock: `closed` = số issue vừa đóng, cách nhau dấu phẩy; để trống = xét mọi issue `blocked`.
  unblock(closed = '') {
    const resolved = String(closed).split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
    let todo;
    const statusTodo = () => {
      todo ??= review.todoStatus(graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { planningStatuses(first: 20) { nodes { id name category { key } } } } }`, { owner, name }).repository.planningStatuses?.nodes ?? []);
      if (!todo) throw new Error('Repo không có status Todo');
      return todo;
    };
    const comment = (number, text) => gh(['issue', 'comment', String(number), '--body-file', '-'], { input: lib.neutralizeMentions(text) });
    unblock(resolved.length ? resolved : null, statusTodo, comment);
  },
};

/**
 * Issue `blocked` có mọi phụ thuộc đã đóng (dòng «Phụ thuộc» của thân issue + marker trong comment `blocked` của bot;
 * khi có `resolved` thì ít nhất một phụ thuộc nằm trong đó): gỡ `blocked`, chuyển Todo, gắn `claude`, rồi chạy
 * Claude Implement Issues (label gắn bằng GITHUB_TOKEN không kích hoạt workflow; workflow_dispatch thì có).
 */
function unblock(resolved, statusTodo, comment) {
  const handed = [];
  attempt('Mở khóa issue phụ thuộc', () => {
    const states = new Map();
    const isClosed = (n) => {
      if (!states.has(n)) states.set(n, JSON.parse(gh(['api', `repos/${repo}/issues/${n}`])).state === 'closed');
      return states.get(n);
    };
    const blocked = list('issues?state=open&labels=blocked&per_page=100')
      .filter((i) => !i.pull_request)
      .map((i) => ({ number: i.number, nodeId: i.node_id, deps: review.issueDeps(i.body, list(`issues/${i.number}/comments?per_page=100`)) }));
    for (const i of blocked) console.log(`#${i.number} blocked, phụ thuộc: ${i.deps.map((d) => `#${d}`).join(', ') || '(không rõ)'}`);
    for (const { number, nodeId, deps } of review.unblockable(blocked, resolved, isClosed)) {
      attempt(`Mở khóa #${number}`, () => {
        gh(['issue', 'edit', String(number), '--remove-label', 'blocked', '--add-label', 'claude']);
        graphql(`mutation($issue: ID!, $status: ID!) { setIssueStatus(input: { issueId: $issue, statusId: $status }) { issue { number } } }`, {
          issue: nodeId,
          status: statusTodo().id,
        });
        comment(number, `**Phụ thuộc đã xong** (${deps.map((d) => `#${d}`).join(', ')}). Gỡ \`blocked\`, giao lại Claude Code.`);
        handed.push(number);
        console.log(`#${number}: đã mở khóa.`);
      });
    }
  });
  if (handed.length) attempt('Chạy Claude Implement Issues', () => gh(['workflow', 'run', 'claude-auto-issues.yml', '--ref', 'main']));
  else console.log('Không có issue nào mở khóa được.');
}

const [cmd, ...args] = process.argv.slice(2);
if (!commands[cmd]) throw new Error(`Unknown command: ${cmd}`);
commands[cmd](...args);
if (errors.length) process.exit(1);
