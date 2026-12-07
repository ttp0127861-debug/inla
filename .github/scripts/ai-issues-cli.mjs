// Commands used by the workflows. Every child process gets an argument array: no shell, no interpolation.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as lib from './ai-issues.mjs';
import * as ctx from './ai-context.mjs';
import * as tf from './ai-terraform.mjs';
import { runClaude } from './ai-claude.mjs';
import { STATUS, dependsMarker, isInReview, todoStatus } from './ai-review.mjs';

const repo = process.env.GITHUB_REPOSITORY;
const opts = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 };
const gh = (args, extra = {}) => execFileSync('gh', args, { ...opts, ...extra });
const git = (...args) => execFileSync('git', args, opts);
const list = (path) => JSON.parse(gh(['api', '--paginate', '--slurp', `repos/${repo}/${path}`])).flat();
const issuesOf = (query) => list(`issues?${query}&per_page=100`).filter((i) => !i.pull_request);
const output = (key, value) => appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const edit = (number, args, extra = {}) => gh(['issue', 'edit', String(number), ...args], extra);
// Label Claude duyệt: `triage` (issue AI quét tạo) hoặc label nhập khi chạy tay workflow.
const triageLabel = (process.env.TRIAGE_LABEL ?? '').trim() || 'triage';
// Agent làm issue (lệnh implement-*): Claude Code. Quyết định label, nhánh và tên trong comment/PR.
const agent = lib.AGENT;
const agentName = lib.AGENT_NAME;

const errors = [];
/** Run one item; a failure is reported and fails the job at the end, but the other items still run. */
function attempt(what, fn) {
  try {
    fn();
  } catch (error) {
    errors.push(what);
    console.log(`::error::${what}: ${String(error.stderr || error.message).split('\n')[0]}`);
  }
}
function ensureLabels() {
  for (const [name, [color, description]] of Object.entries(lib.LABELS)) {
    gh(['label', 'create', name, '--color', color, '--description', description, '--force']);
  }
}

const commands = {
  // ---------------------------------------------------------------- Claude scan
  // Bước 1 (có token GitHub): phạm vi hôm nay (hoặc SCOPE) + danh sách issue đã có -> prompt.
  'scan-prompt'(promptFile, outFile) {
    const existing = issuesOf('state=all').map((i) => `- #${i.number} [${i.state}] ${i.title}`).join('\n') || '(không có)';
    const manual = (process.env.SCOPE ?? '').trim();
    const tracked = git('ls-files', '-z').split('\0').filter(Boolean);
    const scan = manual ? ctx.scanOfScope(manual, tracked) : ctx.scanOfDay(ctx.scanPlan(tracked));
    console.log(`Phạm vi: ${scan.title} — ${scan.files.length} file`);
    writeFileSync(
      outFile,
      `${readFileSync(promptFile, 'utf8')}\n${ctx.scopeText(scan)}\n## Issue đã có (mở và đóng): không báo lại\n\n${lib.neutralizeMentions(existing)}\n`,
    );
  },

  // Bước 2 (không có token GitHub): Claude chỉ có Read/Glob/Grep, trả findings theo JSON schema.
  'run-claude-scan'(promptFile, schemaFile, outFile) {
    delete process.env.GH_TOKEN;
    delete process.env.GITHUB_TOKEN;
    // Model: biến CLAUDE_SCAN_MODEL; trống = model mặc định của Claude Code CLI.
    const model = (process.env.CLAUDE_SCAN_MODEL ?? '').trim();
    const args = [
      '-p', ...(model ? ['--model', model] : []), '--output-format', 'json', '--json-schema', JSON.stringify(json(schemaFile)),
      '--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep', '--strict-mcp-config', '--setting-sources', 'user',
    ];
    console.log(`Gọi Claude (${model || 'model mặc định của CLI'})...`);
    const run = runClaude(args, { ...opts, input: readFileSync(promptFile, 'utf8'), timeout: 40 * 60 * 1000 });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`claude exit ${run.status}: ${(run.stderr || run.stdout).slice(0, 300)}`);
    const items = lib.parseScanEnvelope(run.stdout);
    const { kept, dropped } = lib.withEvidence(items);
    for (const d of dropped) console.log(`::warning::Loại "${d.title}": ${d.problem}`);
    writeFileSync(outFile, JSON.stringify(kept));
    console.log(`Claude trả về ${items.length} mục, giữ ${kept.length}.`);
  },

  // ---------------------------------------------------------------- Claude UX scan
  // Ảnh chụp từ INLA-S/sit (project ux) + code frontend -> findings. Claude chỉ có Read/Glob/Grep, không có token GitHub.
  'run-claude-ux'(shotsDir, schemaFile, promptFile, outFile) {
    const manifestFile = join(shotsDir, 'manifest.json');
    if (!existsSync(manifestFile)) throw new Error(`Không có ${manifestFile}: bước chụp màn hình chưa chạy xong`);
    const manifest = json(manifestFile);
    const existing = issuesOf('state=all').map((i) => `- #${i.number} [${i.state}] ${i.title}`).join('\n') || '(không có)';
    // Claude không được nhận token GitHub: danh sách issue đã đọc ở trên, bên dưới không gọi gh.
    delete process.env.GH_TOKEN;
    delete process.env.GITHUB_TOKEN;
    const areas = ctx.AREAS.filter((a) => a.id.startsWith('frontend-'));
    const input =
      `${readFileSync(promptFile, 'utf8')}\n${ctx.contextText(areas)}\n` +
      `${lib.uxShotsText(manifest, shotsDir)}\n## Issue đã có (mở và đóng): không báo lại\n\n${lib.neutralizeMentions(existing)}\n`;
    // Model: biến CLAUDE_UX_MODEL; trống = model mặc định của Claude Code CLI.
    const model = (process.env.CLAUDE_UX_MODEL ?? '').trim();
    const args = [
      '-p', ...(model ? ['--model', model] : []), '--output-format', 'json', '--json-schema', JSON.stringify(json(schemaFile)),
      '--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep', '--strict-mcp-config', '--setting-sources', 'user',
      `--add-dir=${shotsDir}`,
    ];
    console.log(`UX scan: ${manifest.shots?.length ?? 0} ảnh, model ${model || '(mặc định của CLI)'}`);
    const run = runClaude(args, { ...opts, input, timeout: 40 * 60 * 1000 });
    if (run.error) throw run.error;
    if (run.status !== 0) throw new Error(`claude exit ${run.status}: ${(run.stderr || run.stdout).slice(0, 300)}`);
    const items = lib.parseScanEnvelope(run.stdout);
    const { kept, dropped } = lib.withEvidence(items);
    for (const d of dropped) console.log(`::warning::Loại "${d.title}": ${d.problem}`);
    writeFileSync(outFile, JSON.stringify(kept));
    console.log(`Claude trả về ${items.length} mục, giữ ${kept.length}.`);
  },

  // ---------------------------------------------------------------- Issues
  // Label thêm sau tên file (vd. `ux`) được gắn cùng `triage`; chỉ nhận label có trong lib.LABELS.
  'create-issues'(file, ...extraLabels) {
    ensureLabels();
    const items = lib.selectNew(json(file), issuesOf('state=all'));
    for (const item of items) {
      attempt(`Tạo issue "${item.title}"`, () => {
        const title = lib.neutralizeMentions(item.title).slice(0, 240);
        const labels = ['triage', ...extraLabels.filter((l) => l in lib.LABELS)].flatMap((l) => ['--label', l]);
        const args = ['issue', 'create', '--title', title, ...labels, '--body-file', '-'];
        console.log(gh(args, { input: lib.issueBody(item) }).trim());
      });
    }
    console.log(items.length ? `Đã tạo ${items.length - errors.length}/${items.length} issue.` : 'Không có issue mới.');
  },

  // ---------------------------------------------------------------- Claude
  'export-triage'(dir) {
    mkdirSync(dir, { recursive: true });
    // `triage`: chỉ issue bot tạo. Label khác: issue của bot hoặc người có quyền ghi.
    const fromAuthor = triageLabel === 'triage' ? (i) => i.user.login === lib.BOT : lib.trustedAuthor;
    const issues = issuesOf(`state=open&labels=${encodeURIComponent(triageLabel)}`)
      .filter(fromAuthor)
      .sort((a, b) => a.number - b.number)
      .slice(0, 20);
    for (const { number, title, body } of issues) {
      writeFileSync(join(dir, `${number}.json`), JSON.stringify({ number, title, body: body ?? '' }));
    }
    output('count', issues.length);
    console.log(`${issues.length} issue chờ duyệt (label ${triageLabel}).`);
  },

  'run-claude'(dir, schemaFile, promptFile, outDir) {
    mkdirSync(outDir, { recursive: true });
    const schema = JSON.stringify(json(schemaFile));
    const prompt = readFileSync(promptFile, 'utf8');
    const args = [
      '-p', '--model', 'sonnet', '--output-format', 'json', '--json-schema', schema,
      '--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep', '--strict-mcp-config', '--setting-sources', 'user',
    ];
    for (const file of readdirSync(dir)) {
      const issue = json(join(dir, file));
      console.log(`::group::Issue #${issue.number}`);
      attempt(`Duyệt issue #${issue.number}`, () => {
        const rules = ctx.contextText(ctx.areasForIssue(issue));
        const input = `${prompt}\n${rules}\n<issue>\n${JSON.stringify(issue)}\n</issue>\n`;
        const run = runClaude(args, { ...opts, input, timeout: 10 * 60 * 1000 });
        if (run.error) throw run.error;
        if (run.status !== 0) throw new Error(`claude exit ${run.status}: ${(run.stderr || run.stdout).slice(0, 300)}`);
        const verdict = lib.parseVerdict(run.stdout, issue.number);
        writeFileSync(join(outDir, file), JSON.stringify({ ...verdict, id: lib.readMarker(issue.body) }));
        const rating = verdict.verdict === 'accept' ? `${lib.scoreOf(verdict)} điểm (${verdict.severity}, ${verdict.likelihood}, ${verdict.effort})` : '';
        console.log(verdict.verdict, rating, verdict.reason);
      });
      console.log('::endgroup::');
    }
  },

  'apply-triage'(dir) {
    ensureLabels();
    const verdicts = existsSync(dir) ? readdirSync(dir).map((f) => json(join(dir, f))) : [];
    const plan = lib.planTriage(verdicts);

    for (const v of plan.rejected) {
      attempt(`Từ chối #${v.number}`, () => {
        edit(v.number, ['--add-label', 'rejected', '--remove-label', triageLabel]);
        const comment = lib.neutralizeMentions(`**Claude từ chối.** ${v.reason}`);
        gh(['issue', 'close', String(v.number), '--reason', 'not planned', '--comment', comment]);
      });
    }

    // Issue được duyệt chuyển sang status Todo (issue status của GitHub, như Claude Review).
    const [owner, name] = repo.split('/');
    const graphql = (query, vars) =>
      JSON.parse(gh(['api', 'graphql', '-f', `query=${query}`, ...Object.entries(vars).flatMap(([k, val]) => ['-f', `${k}=${val}`])])).data;
    let todo;
    const setTodo = (number) => {
      todo ??= todoStatus(
        graphql('query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { planningStatuses(first: 20) { nodes { id name category { key } } } } }', { owner, name })
          .repository.planningStatuses?.nodes ?? [],
      );
      if (!todo) throw new Error('Repo không có status Todo');
      const issue = JSON.parse(gh(['api', `repos/${repo}/issues/${Number(number)}`]));
      graphql('mutation($issue: ID!, $status: ID!) { setIssueStatus(input: { issueId: $issue, statusId: $status }) { issue { number } } }', {
        issue: issue.node_id,
        status: todo.id,
      });
    };
    const enrich = (v) => {
      const body = `${lib.neutralizeMentions(v.body)}\n${v.id ? `\n${lib.marker(v.id)}\n` : ''}`;
      const title = lib.neutralizeMentions(v.title).slice(0, 240);
      edit(v.number, ['--title', title, '--body-file', '-', '--add-label', 'ready', '--remove-label', triageLabel], { input: body });
      // Trước khi gắn `claude`: Claude Implement chỉ chọn issue có status Todo. Lỗi status vẫn báo đỏ nhưng không chặn gắn label.
      attempt(`Status Todo #${v.number}`, () => setTodo(v.number));
    };
    for (const v of plan.ready) attempt(`Enrich #${v.number}`, () => enrich(v));
    for (const v of plan.claude) {
      attempt(`Giao Claude Code #${v.number}`, () => {
        // `ready` first: if the PAT call fails, the issue still waits for a manual label.
        enrich(v);
        // A label added with GITHUB_TOKEN does not start workflows, so this one call uses the PAT.
        edit(v.number, ['--add-label', 'claude'], { env: { ...process.env, GH_TOKEN: process.env.GH_PAT } });
        edit(v.number, ['--remove-label', 'ready']);
      });
    }
    console.log(`Từ chối ${plan.rejected.length}, claude ${plan.claude.length}, ready ${plan.ready.length}.`);
  },

  // ---------------------------------------------------------------- Claude Code implement
  'select-issues'() {
    // Gắn label của agent: chỉ issue có label đó. Chạy tay: issue có ít nhất một label nhập vào (API `labels=a,b` là AND nên hỏi từng label).
    const labels = lib.issueLabels(process.env.ISSUE_LABELS);
    const byNumber = new Map();
    for (const label of labels) {
      for (const i of issuesOf(`state=open&labels=${encodeURIComponent(label)}`)) byNumber.set(i.number, i);
    }
    let issues = [...byNumber.values()];
    console.log(`Label: ${labels.join(', ')} — ${issues.length} issue mở.`);
    // Claude Code: chỉ issue có status (issue status của GitHub, như Claude Review) = ISSUE_STATUS hoặc chưa có status.
    const wanted = (process.env.ISSUE_STATUS ?? '').trim();
    if (wanted && issues.length) {
      const [owner, name] = repo.split('/');
      const query = lib.issueStatusQuery(issues.map((i) => i.number));
      const answer = gh(['api', 'graphql', '-f', `query=${query}`, '-f', `owner=${owner}`, '-f', `name=${name}`]);
      const statuses = lib.issueStatuses(JSON.parse(answer));
      if ([...statuses.values()].every((s) => s == null)) {
        console.log('::warning::Không đọc được status của issue nào. Repo đã bật issue status chưa?');
      }
      issues = issues.filter((i) => {
        const status = statuses.get(i.number) ?? null;
        // Status trống (issue chưa xếp vào cột nào) cũng nhận: gắn `claude` là đủ để giao việc.
        if (status == null || lib.hasStatus(status, wanted)) return true;
        console.log(`Bỏ qua #${i.number}: status = ${status?.name ?? '(trống)'}`);
        return false;
      });
      console.log(`Status ${wanted}: ${issues.length} issue.`);
    }
    const branches = list('pulls?state=open&per_page=100').map((p) => p.head.ref);
    for (const i of issues.filter((x) => !lib.trustedAuthor(x))) {
      console.log(`::warning::Bỏ qua #${i.number}: tác giả không có quyền ghi repo.`);
    }
    const numbers = lib.selectIssues(issues, branches, lib.MAX_ISSUES_PER_RUN);
    // Claude Code: bắt đầu làm thì gỡ label đã dùng để tìm ra issue và gắn `claude-working`.
    if (numbers.length) {
      ensureLabels();
      for (const n of numbers) {
        const have = (byNumber.get(n).labels ?? []).map((l) => (typeof l === 'string' ? l : l.name));
        const lookup = labels.filter((l) => have.includes(l));
        try {
          edit(n, [...lookup.flatMap((l) => ['--remove-label', l]), '--add-label', 'claude-working']);
        } catch (error) {
          console.log(`::warning::Không đổi được label #${n}: ${String(error.stderr || error.message).split('\n')[0]}`);
        }
      }
    }
    output('issues', JSON.stringify(numbers));
    // Issue P0 chạy bằng model mạnh hơn (workflow đọc output này).
    output('p0', JSON.stringify(numbers.filter((n) => lib.priorityOf(byNumber.get(n)) === 0)));
    console.log('Issue sẽ làm:', numbers.join(', ') || '(không có)');
  },

  // Prompt files after the first are appended to it (e.g. agent-specific rules).
  'implement-prompt'(number, promptFile, outFile, ...extraFiles) {
    const issue = JSON.parse(gh(['api', `repos/${repo}/issues/${Number(number)}`]));
    if (!lib.trustedAuthor(issue)) throw new Error('Untrusted issue author');
    const prompt = [promptFile, ...extraFiles].map((f) => readFileSync(f, 'utf8')).join('\n');
    const rules = ctx.contextText(ctx.areasForIssue(issue), { skills: true });
    // Claude Code: danh sách issue mở để chỉ ra issue mà issue này phụ thuộc vào.
    const open = `## Issue đang mở (P0 cao nhất, mặc định P3)\n${issuesOf('state=open')
      .filter((i) => i.number !== issue.number)
      .map((i) => `- #${i.number} P${lib.priorityOf(i)}: ${lib.neutralizeMentions(i.title)}`)
      .join('\n') || '(không có)'}\n`;
    // Comment của người có quyền ghi (bổ sung, chốt quyết định); không lấy comment bot để không nạp lại kết quả cũ.
    const comments = issue.comments ? ctx.commentsText(list(`issues/${issue.number}/comments?per_page=100`)) : '';
    writeFileSync(
      outFile,
      `${prompt}\n${rules}\n${open}\n<issue number="${issue.number}">\n# ${issue.title}\n\n${issue.body ?? ''}\n${comments}</issue>\n`,
    );
  },

  // Runs after the agent in the job without write access. Writes change.patch and result.json.
  'implement-collect'(number, dir) {
    mkdirSync(dir, { recursive: true });
    const finish = (status, reason, extra = {}) =>
      writeFileSync(join(dir, 'result.json'), JSON.stringify({ number: Number(number), status, reason, ...extra }));
    // Secret the agent could read (env of this step); nothing containing it leaves the job.
    const secrets = [process.env.DATABASE_URL_DEV_READONLY];
    // Comment kết quả (.ai-comment.md): bỏ khỏi thay đổi, workflow publish đăng lên issue.
    let comment = '';
    if (existsSync(lib.COMMENT_FILE)) {
      comment = readFileSync(lib.COMMENT_FILE, 'utf8').trim().slice(0, lib.MAX_COMMENT);
      rmSync(lib.COMMENT_FILE);
      if (lib.leakedSecrets(comment, secrets).length) return finish('failed', 'Comment của agent chứa secret, đã bỏ.');
      if (comment) writeFileSync(join(dir, 'comment.md'), comment);
    }
    if (existsSync(lib.BLOCKED_FILE)) {
      const blocked = lib.parseBlocked(readFileSync(lib.BLOCKED_FILE, 'utf8'), number);
      if (blocked) return finish('blocked', blocked.reason, { dependsOn: blocked.dependsOn });
      return finish('manual', `${lib.BLOCKED_FILE} không hợp lệ hoặc không có issue phụ thuộc.`);
    }
    if (existsSync(lib.MANUAL_FILE)) {
      return finish('manual', readFileSync(lib.MANUAL_FILE, 'utf8').trim() || 'Agent báo issue cần làm thủ công.');
    }
    // Issue đã được code hiện tại đáp ứng / không còn đúng: đóng issue, bỏ mọi thay đổi khác.
    if (existsSync(lib.RESOLVED_FILE)) {
      const reason = readFileSync(lib.RESOLVED_FILE, 'utf8').trim().slice(0, lib.MAX_RESOLVED);
      if (!reason) return finish('failed', `${lib.RESOLVED_FILE} rỗng: agent không nêu căn cứ.`);
      if (lib.leakedSecrets(reason, secrets).length) return finish('failed', `${lib.RESOLVED_FILE} chứa secret, đã bỏ.`);
      return finish('resolved', reason);
    }
    git('add', '-A');
    const paths = git('diff', '--cached', '--name-only', '--no-renames', '-z').split('\0').filter(Boolean);
    if (!paths.length) {
      if (comment) return finish('answered', 'Không có thay đổi code; kết quả ở comment.');
      return finish('failed', `${agentName} không tạo thay đổi nào.`);
    }
    const bad = lib.forbiddenPaths(paths, agent);
    if (bad.length) return finish('manual', `Thay đổi chạm vùng cấm: ${bad.join(', ')}`);
    const patch = execFileSync('git', ['diff', '--cached', '--binary', '--no-renames', '--no-ext-diff'], { maxBuffer: opts.maxBuffer });
    if (lib.leakedSecrets(patch.toString('utf8'), secrets).length) return finish('failed', 'Thay đổi chứa secret, đã bỏ.');
    writeFileSync(join(dir, 'change.patch'), patch);
    const checks = [
      ...lib.checksFor(paths).map((c) => ({ dir: c.dir, cmd: 'npm', args: ['run', c.script], label: `npm run ${c.script}` })),
      ...tf.withZipStubs(lib.terraformChecks(lib.terraformRoots(paths, (d) => existsSync(join(d, '.terraform.lock.hcl'))))),
    ];
    const failed = checks.filter(
      (c) => spawnSync(c.cmd, c.args, { cwd: c.dir, stdio: 'inherit', timeout: 15 * 60 * 1000 }).status !== 0,
    );
    if (failed.length) return finish('failed', `Kiểm tra không đạt: ${failed.map((c) => `${c.dir} (${c.label})`).join(', ')}`);
    finish('ok', checks.map((c) => `- [x] \`${c.dir}\`: \`${c.label}\``).join('\n') || '- Phần này chưa có kiểm tra tự động.');
  },

  // Has write access; everything under `root` is untrusted data produced by the agent job.
  'implement-publish'(root, numbers) {
    ensureLabels();
    const base = git('rev-parse', 'HEAD').trim();
    // Mỗi issue đã xử lý giữ đúng một label trạng thái (claude-pr, claude-answered, claude-failed, manual, blocked),
    // trừ issue đã đúng sẵn (.ai-resolved.md): gỡ hết label trạng thái và đóng.
    const comment = (number, text) =>
      gh(['issue', 'comment', String(number), '--body-file', '-'], { input: lib.neutralizeMentions(text) });
    const list = JSON.parse(numbers).map(Number);
    // Claude Code: mở PR xong thì chuyển issue sang In review và chạy Claude Review PRs.
    const [owner, name] = repo.split('/');
    const graphql = (query, vars) =>
      JSON.parse(gh(['api', 'graphql', '-f', `query=${query}`, ...Object.entries(vars).flatMap(([k, val]) => ['-f', `${k}=${val}`])])).data;
    let inReview;
    const setInReview = (issue) => {
      inReview ??= (
        graphql('query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { planningStatuses(first: 20) { nodes { id name } } } }', { owner, name })
          .repository.planningStatuses?.nodes ?? []
      ).find((s) => isInReview({ status: s }));
      if (!inReview) throw new Error(`Repo không có status ${STATUS.inReview}`);
      graphql('mutation($issue: ID!, $status: ID!) { setIssueStatus(input: { issueId: $issue, statusId: $status }) { issue { number } } }', {
        issue: issue.node_id,
        status: inReview.id,
      });
    };
    const toReview = [];
    for (const number of list) {
      const dir = ctx.artifactDir(root, `${agent}-${number}`, list.length);
      const fail = (reason) => {
        edit(number, lib.claudeStateArgs(`${agent}-failed`));
        const retry = `Gắn lại label \`${agent}\` để thử lại.`;
        comment(number, `**${agentName} chưa làm được.** ${String(reason).slice(0, 1500)}\n\n${retry}`);
      };
      const manual = (reason) => {
        edit(number, lib.claudeStateArgs('manual'));
        const text = `**Cần làm thủ công.** ${agentName} không tự làm issue này: ${String(reason).slice(0, 1500)}`;
        gh(['issue', 'comment', String(number), '--body-file', '-'], { input: lib.neutralizeMentions(text) });
      };
      // Phụ thuộc code/test chưa có: nâng priority của issue được phụ thuộc lên 1 bậc, issue này chờ (`blocked`).
      const blocked = (result) => {
        const raised = [];
        const deps = lib.parseBlocked(JSON.stringify(result), number)?.dependsOn ?? [];
        for (const dep of deps) {
          attempt(`Nâng priority #${dep}`, () => {
            const target = JSON.parse(gh(['api', `repos/${repo}/issues/${dep}`]));
            if (target.pull_request || target.state !== 'open') return;
            const { next, args } = lib.raisePriority(target);
            edit(dep, args);
            raised.push(`#${dep} → P${next}`);
          });
        }
        if (!raised.length) return manual(`Phụ thuộc issue không còn mở: ${result.reason}`);
        edit(number, lib.claudeStateArgs('blocked'));
        const text = `**Chờ issue khác.** ${String(result.reason).slice(0, 1500)}\n\nĐã nâng priority: ${raised.join(', ')}. ` +
          `Các issue này đóng hết thì workflow Claude Unblock tự gỡ \`blocked\` và giao lại.\n\n${dependsMarker(deps)}`;
        gh(['issue', 'comment', String(number), '--body-file', '-'], { input: lib.neutralizeMentions(text) });
      };
      const handle = () => {
        const file = join(dir, 'result.json');
        const result = existsSync(file) ? json(file) : { status: 'failed', reason: `Job ${agentName} lỗi hoặc hết thời gian, xem log.` };
        // Kết quả kiểm tra/xác nhận agent ghi (.ai-comment.md), đăng trước label trạng thái.
        const notes = join(dir, 'comment.md');
        if (existsSync(notes)) {
          const text = readFileSync(notes, 'utf8').trim().slice(0, lib.MAX_COMMENT);
          if (text) comment(number, `**Kết quả của ${agentName}:**\n\n${text}`);
        }
        if (result.status === 'answered') {
          edit(number, lib.claudeStateArgs('claude-answered'));
          return comment(number, `${result.reason} Xem lại rồi tự đóng issue, hoặc gắn lại label \`${agent}\` để làm tiếp.`);
        }
        if (result.status === 'resolved') {
          comment(number, lib.resolvedComment(agentName, result.reason));
          edit(number, lib.claudeClearArgs());
          return gh(['issue', 'close', String(number), '--reason', 'completed']);
        }
        if (result.status === 'manual') return manual(result.reason);
        if (result.status === 'blocked') return blocked(result);
        if (result.status !== 'ok') return fail(result.reason);
        const issue = JSON.parse(gh(['api', `repos/${repo}/issues/${number}`]));
        const branch = lib.branchFor(number);
        git('checkout', '--quiet', '--force', '-B', branch, base);
        try {
          git('apply', '--index', join(dir, 'change.patch'));
          const entries = git('diff', '--cached', '--raw', '--no-renames', '-z').split('\0').filter(Boolean);
          const modes = entries.filter((e) => e.startsWith(':')).map((e) => e.split(' ')[1]);
          const bad = lib.forbiddenPaths(entries.filter((e) => !e.startsWith(':')), agent);
          if (bad.length) throw new Error(`Thay đổi chạm vùng cấm: ${bad.join(', ')}`);
          if (modes.some((m) => m === '120000' || m === '160000')) throw new Error('Thay đổi chứa symlink hoặc submodule.');
        } catch (error) {
          git('reset', '--hard', '--quiet', base);
          return fail(error.message);
        }
        git('commit', '--quiet', '--no-verify', '-m', `fix: resolve issue #${number}\n\n${issue.title}`);
        git('push', '--quiet', '--force', 'origin', `${branch}:${branch}`);
        const title = `${agentName} #${number}: ${issue.title}`.slice(0, 240);
        const body = `${agentName} tự động làm theo issue.\n\n## Kiểm tra tự động\n${String(result.reason).slice(0, 3000)}\n\nCloses #${number}\n`;
        gh(['pr', 'create', '--base', 'main', '--head', branch, '--title', title, '--body-file', '-'], { input: lib.neutralizeMentions(body) });
        // Gỡ mọi label của issue và gắn `claude-pr`; issue đóng khi PR (Closes #N) được merge.
        const old = issue.labels.map((l) => (typeof l === 'string' ? l : l.name)).filter((l) => l !== 'claude-pr');
        edit(number, [...old.flatMap((l) => ['--remove-label', l]), '--add-label', 'claude-pr']);
        attempt(`Status ${STATUS.inReview} #${number}`, () => {
          setInReview(issue);
          toReview.push(number);
        });
      };
      attempt(`Xử lý issue #${number}`, () => {
        try {
          handle();
        } catch (error) {
          // Lỗi giữa chừng (commit, push, tạo PR, API): vẫn gắn `claude-failed` để không mất dấu issue.
          try {
            fail(`Lỗi khi mở PR: ${String(error.stderr || error.message).split('\n')[0]}`);
          } catch {
            // Báo lỗi gốc ở dưới.
          }
          throw error;
        }
      });
    }
    // Status đổi bằng GITHUB_TOKEN không kích hoạt workflow khác; workflow_dispatch thì có.
    if (toReview.length) {
      attempt('Chạy Claude Review PRs', () => gh(['workflow', 'run', 'claude-review.yml', '--ref', 'main']));
      console.log(`Đã yêu cầu Claude Review PRs cho ${toReview.map((n) => `#${n}`).join(', ')}.`);
    }
  },
};

const [name, ...args] = process.argv.slice(2);
if (!commands[name]) throw new Error(`Unknown command: ${name}`);
commands[name](...args);
if (errors.length) process.exit(1);
