// Commands of the Claude Fix Review workflow. Every child process gets an argument array: no shell, no interpolation.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as lib from './ai-issues.mjs';
import * as ctx from './ai-context.mjs';
import * as tf from './ai-terraform.mjs';
import * as fix from './ai-fix.mjs';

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

/** Claude writes what it changed here; read and removed before the diff. */
const SUMMARY_FILE = '.ai-fix-summary.md';
const STATE_LABELS = ['claude-pr', 'claude-failed', 'manual'];

const errors = [];
function attempt(what, fn) {
  try {
    fn();
  } catch (error) {
    errors.push(what);
    console.log(`::error::${what}: ${String(error.stderr || error.message).split('\n')[0]}`);
  }
}

const BOT = ['-c', 'user.name=claude-bot[bot]', '-c', 'user.email=claude-bot[bot]@users.noreply.github.com'];

/**
 * Merge origin/main into the PR checkout as a local commit, so Claude works on main's latest code.
 * Conflicts are committed with their markers for Claude to resolve. Returns `{ mainSha, base, conflicts }`;
 * `mainSha` is null when the branch already contains main.
 */
function mergeMain(prDir) {
  const git = (...args) => execFileSync('git', ['-C', prDir, ...BOT, ...args], opts);
  const mainSha = git('rev-parse', 'origin/main').trim();
  if (spawnSync('git', ['-C', prDir, 'merge-base', '--is-ancestor', mainSha, 'HEAD']).status === 0) return { mainSha: null, conflicts: [] };
  const r = spawnSync('git', ['-C', prDir, ...BOT, 'merge', '--no-ff', '--no-edit', '-m', fix.MERGE_MESSAGE, mainSha], opts);
  let conflicts = [];
  if (r.status !== 0) {
    conflicts = git('diff', '--name-only', '--diff-filter=U', '-z').split('\0').filter(Boolean);
    if (!conflicts.length) throw new Error(`git merge main lỗi: ${String(r.stderr || r.stdout).split('\n')[0]}`);
    git('add', '-A');
    git('commit', '--quiet', '--no-verify', '-m', `${fix.MERGE_MESSAGE} (conflict chưa giải quyết)`);
  }
  return { mainSha, base: git('rev-parse', 'HEAD').trim(), conflicts };
}

/** Tree of the automatic merge of two commits (conflicted files keep their markers). */
function mergeTree(a, b) {
  const r = spawnSync('git', ['merge-tree', '--write-tree', '--no-messages', a, b], opts);
  if (r.status !== 0 && r.status !== 1) throw new Error(`git merge-tree lỗi: ${String(r.stderr).split('\n')[0]}`);
  return r.stdout.split('\n')[0].trim();
}

const ISSUES_QUERY = `query($owner: String!, $name: String!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: 50, after: $cursor, states: OPEN) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number authorAssociation author { login }
        status { name category { key } }
        labels(first: 50) { nodes { name } }
        closedByPullRequestsReferences(first: 10, includeClosedPrs: false) {
          nodes { number state isDraft headRefOid headRefName baseRefName isCrossRepository authorAssociation author { login } }
        }
      }
    }
  }
}`;

const commands = {
  // Todo issues with a matching label and their open PRs.
  select() {
    const patterns = fix.fixPatterns(process.env.FIX_LABELS);
    const nodes = [];
    let cursor = null;
    do {
      const page = graphql(ISSUES_QUERY, { owner, name, ...(cursor ? { cursor } : {}) }).repository.issues;
      nodes.push(...page.nodes);
      cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
    } while (cursor);
    if (nodes.length && nodes.every((n) => n.status == null)) {
      console.log('::warning::Không đọc được status của issue nào. Repo đã bật issue status chưa?');
    }
    const selection = fix.selectFixes(nodes, patterns);
    console.log(`Label: ${patterns.join(', ')}`);
    for (const s of selection.skipped) console.log(`Bỏ qua ${s}`);
    console.log(`Sẽ sửa: ${selection.issues.map((i) => `#${i.number} (PR ${i.prs.map((n) => `#${n}`).join(', ')})`).join('; ') || '(không có)'}`);
    output('prs', JSON.stringify(selection.prs));
    output('selection', JSON.stringify(selection));
  },

  // Fix job, before Claude. `prDir` is the PR checkout, `trusted` the main checkout with prompt and rules.
  // Merges origin/main into the checkout first (local commit, never pushed from here) and writes what it did to `mergeFile`.
  prompt(prJson, prDir, trusted, promptFile, outFile, mergeFile) {
    const pr = JSON.parse(prJson);
    const git = (...args) => execFileSync('git', ['-C', prDir, ...args], opts);
    const merge = mergeMain(prDir);
    writeFileSync(mergeFile, JSON.stringify(merge));
    if (merge.mainSha) console.log(`Đã merge main ${merge.mainSha.slice(0, 7)}; conflict: ${merge.conflicts.join(', ') || '(không có)'}`);
    const paths = git('diff', '--name-only', '--no-renames', '-z', `origin/main...${pr.sha}`).split('\0').filter(Boolean);
    const meta = JSON.parse(gh(['api', `repos/${repo}/pulls/${Number(pr.number)}`]));
    const issues = pr.issues.map((n) => JSON.parse(gh(['api', `repos/${repo}/issues/${Number(n)}`])));
    if (!issues.every(lib.trustedAuthor)) throw new Error('Untrusted issue author');

    const comments = [];
    const add = (where, items, extra = () => ({})) => {
      for (const c of items.filter(fix.trustedComment)) {
        comments.push({ where, user: c.user.login, at: c.submitted_at ?? c.created_at, body: c.body, ...extra(c) });
      }
    };
    for (const i of issues) add(`issue #${i.number}`, list(`issues/${i.number}/comments?per_page=100`));
    add(`PR #${pr.number}`, list(`issues/${pr.number}/comments?per_page=100`));
    add(`review PR #${pr.number}`, list(`pulls/${pr.number}/reviews?per_page=100`));
    add(`dòng code PR #${pr.number}`, list(`pulls/${pr.number}/comments?per_page=100`), (c) => ({ path: c.path, line: c.line ?? c.original_line }));

    const terraform = lib.canEditTerraform(pr.agent)
      ? '- Nhánh của Claude Code: **được sửa** `INLA-S/terraform/` và `terraform/` (vẫn cấm `*.tfstate*`, `*.tfvars`, `.terraform/`). Không chạy `terraform plan/apply/destroy/import/state`; được chạy `terraform fmt`, `terraform init -backend=false`, `terraform validate`.\n'
      : '- Nhánh của Codex: **cấm sửa** mọi thư mục `terraform/`.\n';
    // Rule/skill theo file PR đổi, file của comment theo dòng và đường dẫn nêu trong issue, PR và comment đã lọc (chỉ người tin cậy).
    const texts = [...issues.flatMap((i) => [i.title, i.body]), meta.title, meta.body, ...comments.map((c) => c.body)];
    const contextPaths = fix.fixContextPaths({ diff: paths, comments, texts });
    const rules = ctx.contextText(ctx.areasOrFallback(contextPaths), { skills: true, root: trusted });
    const text =
      `${readFileSync(promptFile, 'utf8')}\n${terraform}\n## AGENTS.md (bản trên main)\n\n${readFileSync(join(trusted, 'AGENTS.md'), 'utf8')}\n${rules}\n` +
      issues.map((i) => `<issue number="${i.number}">\n# ${i.title}\n\n${i.body ?? ''}\n</issue>\n`).join('\n') +
      `\n<pull_request number="${pr.number}" branch="${pr.branch}">\n# ${meta.title}\n\n${meta.body ?? ''}\n</pull_request>\n` +
      fix.mergePromptText(merge) +
      `\n## File PR đã đổi so với main\n${paths.map((p) => `- ${p}`).join('\n') || '(không có)'}\n` +
      `\n## Comment (cũ → mới)\n\n${fix.commentsText(comments)}\n`;
    writeFileSync(outFile, text);
    console.log(`PR #${pr.number}: ${paths.length} file, ${comments.length} comment, prompt ${Math.round(Buffer.byteLength(text) / 1000)} KB`);
  },

  // Fix job, after Claude, without secrets. Runs in the PR checkout; writes change.patch and result.json.
  collect(prJson, outDir, mergeFile) {
    const pr = JSON.parse(prJson);
    mkdirSync(outDir, { recursive: true });
    const git = (...args) => execFileSync('git', args, opts);
    const merge = existsSync(mergeFile) ? json(mergeFile) : {};
    // Claude's own change is measured against the merge commit (main + PR, conflict markers included).
    const base = merge.base ?? pr.sha;
    const mergeInfo = merge.mainSha ? { mainSha: merge.mainSha, conflicts: merge.conflicts ?? [] } : {};
    const finish = (status, reason, extra = {}) =>
      writeFileSync(join(outDir, 'result.json'), JSON.stringify({ pr: pr.number, status, reason, ...mergeInfo, ...extra }));
    const summary = existsSync(SUMMARY_FILE) ? readFileSync(SUMMARY_FILE, 'utf8').trim().slice(0, 3000) : '';
    rmSync(SUMMARY_FILE, { force: true });
    for (const file of [lib.MANUAL_FILE, lib.BLOCKED_FILE]) {
      if (existsSync(file)) return finish('manual', readFileSync(file, 'utf8').trim().slice(0, 3000) || 'Claude báo cần làm thủ công.');
    }
    git('add', '-A');
    // So với commit merge (hoặc commit của PR khi không merge), kể cả khi Claude đã tự commit.
    const paths = git('diff', '--cached', '--name-only', '--no-renames', '-z', base).split('\0').filter(Boolean);
    // Nhánh cũ hơn main: chỉ merge main (Claude không sửa gì) vẫn là bản sửa hợp lệ nếu kiểm tra đạt.
    if (!paths.length && !merge.mainSha) return finish('failed', 'Claude Code không tạo thay đổi nào.', { summary });
    const bad = lib.forbiddenPaths(paths, pr.agent);
    if (bad.length) return finish('manual', `Thay đổi chạm vùng cấm: ${bad.join(', ')}`, { summary });
    const left = (merge.conflicts ?? []).filter((f) => existsSync(f) && fix.hasConflictMarkers(readFileSync(f, 'utf8')));
    if (left.length) return finish('failed', `Còn conflict marker: ${left.join(', ')}`, { summary });
    // Patch so với commit của PR: gồm cả phần merge main, để publish dựng lại đúng cây cuối.
    const patch = execFileSync('git', ['diff', '--cached', '--binary', '--no-renames', '--no-ext-diff', pr.sha], { maxBuffer: opts.maxBuffer });
    writeFileSync(join(outDir, 'change.patch'), patch);
    // Kiểm tra theo mọi file PR đã đổi, không chỉ phần vừa sửa.
    const prPaths = git('diff', '--name-only', '--no-renames', '-z', `origin/main...${pr.sha}`).split('\0').filter(Boolean);
    const all = [...new Set([...prPaths, ...paths])];
    const checks = [
      ...lib.checksFor(all).map((c) => ({ dir: c.dir, cmd: 'npm', args: ['run', c.script], label: `npm run ${c.script}` })),
      ...(lib.canEditTerraform(pr.agent)
        ? tf.withZipStubs(lib.terraformChecks(lib.terraformRoots(all, (d) => existsSync(join(d, '.terraform.lock.hcl')))))
        : []),
    ];
    const failed = checks.filter(
      (c) => spawnSync(c.cmd, c.args, { cwd: c.dir, stdio: 'inherit', timeout: 15 * 60 * 1000 }).status !== 0,
    );
    const lines = checks.map((c) => `- [${failed.includes(c) ? ' ' : 'x'}] \`${c.dir}\`: \`${c.label}\``).join('\n') || '- Phần này chưa có kiểm tra tự động.';
    if (failed.length) return finish('failed', `Kiểm tra không đạt: ${failed.map((c) => `${c.dir} (${c.label})`).join(', ')}`, { summary, checks: lines });
    finish('ok', '', { summary, checks: lines });
  },

  // Has write access; everything under `root` is untrusted data from the fix jobs.
  publish(root) {
    const selection = JSON.parse(process.env.SELECTION);
    for (const label of STATE_LABELS) {
      const [color, description] = lib.LABELS[label];
      gh(['label', 'create', label, '--color', color, '--description', description, '--force']);
    }
    const git = (...args) => execFileSync('git', args, opts);
    const comment = (number, text) => gh(['issue', 'comment', String(number), '--body-file', '-'], { input: lib.neutralizeMentions(text) });
    const clip = (s, n) => String(s ?? '').slice(0, n);

    const results = new Map();
    for (const pr of selection.prs) {
      const dir = ctx.artifactDir(root, `fix-${pr.number}`, selection.prs.length);
      let r;
      try {
        r = json(join(dir, 'result.json'));
      } catch {
        r = { status: 'failed', reason: 'Không có kết quả (job lỗi hoặc hết thời gian, xem log).' };
      }
      const status = ['ok', 'manual', 'failed'].includes(r.status) ? r.status : 'failed';
      const result = { status, reason: clip(r.reason, 1500), summary: clip(r.summary, 3000), checks: clip(r.checks, 3000) };
      if (status === 'ok') {
        attempt(`Đẩy code PR #${pr.number}`, () => {
          try {
            git('fetch', '--quiet', 'origin', `refs/heads/${pr.branch}`);
            const head = git('rev-parse', 'FETCH_HEAD').trim();
            if (head !== pr.sha) throw new Error(`Nhánh ${pr.branch} đã có commit mới sau khi chọn (${head.slice(0, 7)}); chạy lại workflow.`);
            git('checkout', '--quiet', '--force', '-B', 'ai-fix', head);
            // mainSha từ artifact không tin được: phải là commit đã có trên main.
            const mainSha = r.mainSha == null ? null : String(r.mainSha);
            if (mainSha != null) {
              if (!/^[0-9a-f]{40}$/.test(mainSha)) throw new Error('mainSha không hợp lệ.');
              git('fetch', '--quiet', 'origin', 'refs/heads/main');
              if (spawnSync('git', ['merge-base', '--is-ancestor', mainSha, 'FETCH_HEAD']).status !== 0) throw new Error('mainSha không thuộc main.');
            }
            git('apply', '--index', join(dir, 'change.patch'));
            const final = git('write-tree').trim();
            // Vùng cấm và mode chỉ xét phần Claude sửa: so với cây merge tự động (có conflict marker), không tính code của main.
            const baseline = mainSha ? mergeTree(head, mainSha) : head;
            const entries = git('diff', '--raw', '--no-renames', '-z', baseline, final).split('\0').filter(Boolean);
            const paths = entries.filter((e) => !e.startsWith(':'));
            if (!paths.length && !mainSha) throw new Error('Patch rỗng.');
            const bad = lib.forbiddenPaths(paths, pr.agent);
            if (bad.length) throw new Error(`Thay đổi chạm vùng cấm: ${bad.join(', ')}`);
            const modes = entries.filter((e) => e.startsWith(':')).map((e) => e.split(' ')[1]);
            if (modes.some((m) => m === '120000' || m === '160000')) throw new Error('Thay đổi chứa symlink hoặc submodule.');
            const issuesLine = `Issue ${pr.issues.map((n) => `#${n}`).join(', ')}`;
            let commit;
            if (mainSha) {
              // Commit merge thật (cha thứ hai là main) để GitHub hết báo conflict.
              const msg = `${fix.MERGE_MESSAGE} and address review comments on PR #${pr.number}\n\n${issuesLine}`;
              commit = git('commit-tree', final, '-p', head, '-p', mainSha, '-m', msg).trim();
            } else {
              git('commit', '--quiet', '--no-verify', '-m', `fix: address review comments on PR #${pr.number}\n\n${issuesLine}`);
              commit = 'HEAD';
            }
            // Không force: nhánh đổi giữa chừng thì push lỗi, không ghi đè.
            git('push', '--quiet', 'origin', `${commit}:refs/heads/${pr.branch}`);
            const conflicts = (Array.isArray(r.conflicts) ? r.conflicts : []).map((f) => `\`${clip(f, 200)}\``).slice(0, 50);
            const mergeNote = mainSha
              ? `\n\n## Merge main\nĐã merge \`main\` (${mainSha.slice(0, 7)}). ${conflicts.length ? `Đã giải quyết conflict: ${conflicts.join(', ')}.` : 'Không có conflict.'}`
              : '';
            comment(pr.number, `**Claude Code đã sửa theo comment review.**\n\n${result.summary || '(không có tóm tắt)'}${mergeNote}\n\n## Kiểm tra tự động\n${result.checks}`);
            console.log(`PR #${pr.number}: đã push lên ${pr.branch}`);
          } catch (error) {
            result.status = 'failed';
            result.reason = `Không đẩy được code: ${String(error.stderr || error.message).split('\n')[0]}`;
            throw error;
          }
        });
      }
      results.set(pr.number, result);
    }

    let inReview;
    const statusInReview = () => {
      inReview ??= (graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { planningStatuses(first: 20) { nodes { id name } } } }`, { owner, name })
        .repository.planningStatuses?.nodes ?? []).find((s) => s.name.trim().toLowerCase() === fix.IN_REVIEW.toLowerCase());
      if (!inReview) throw new Error(`Repo không có status ${fix.IN_REVIEW}`);
      return inReview;
    };

    const reviewAgain = [];
    for (const issue of selection.issues) {
      attempt(`Cập nhật issue #${issue.number}`, () => {
        const current = JSON.parse(gh(['api', `repos/${repo}/issues/${issue.number}`]));
        const outcome = fix.issueOutcome(issue, results);
        const detail = outcome.prs.map((r) => `- PR #${r.number}: ${r.status === 'ok' ? 'đã sửa và push' : r.reason}`).join('\n');
        if (outcome.status === 'ok') {
          graphql(`mutation($issue: ID!, $status: ID!) { setIssueStatus(input: { issueId: $issue, statusId: $status }) { issue { number } } }`, {
            issue: current.node_id,
            status: statusInReview().id,
          });
          gh(['issue', 'edit', String(issue.number), ...fix.replaceLabelsArgs(current.labels ?? [], 'claude-pr')]);
          comment(issue.number, `**Claude Code đã sửa PR theo comment review.** Chuyển sang ${fix.IN_REVIEW}.\n\n${detail}`);
          console.log(`#${issue.number}: đã sửa, chuyển ${fix.IN_REVIEW}.`);
          reviewAgain.push(issue.number);
        } else if (outcome.status === 'manual') {
          gh(['issue', 'edit', String(issue.number), ...fix.replaceLabelsArgs(current.labels ?? [], 'manual')]);
          comment(issue.number, `**Cần sửa thủ công.** Claude Code không tự sửa được comment review:\n\n${detail}`);
          console.log(`#${issue.number}: cần làm thủ công.`);
        } else {
          // Giữ label review-failed để lần chạy sau thử lại.
          gh(['issue', 'edit', String(issue.number), '--add-label', 'claude-failed']);
          comment(issue.number, `**Claude Code chưa sửa được comment review.**\n\n${detail}\n\nChạy lại workflow Claude Fix Review để thử lại.`);
          console.log(`#${issue.number}: chưa sửa được.`);
        }
      });
    }
    // Status đổi bằng GITHUB_TOKEN không kích hoạt workflow khác; workflow_dispatch thì có.
    if (reviewAgain.length) {
      attempt('Chạy Claude Review PRs', () => gh(['workflow', 'run', 'claude-review.yml', '--ref', 'main']));
      console.log(`Đã yêu cầu Claude Review PRs cho ${reviewAgain.map((n) => `#${n}`).join(', ')}.`);
    }
  },
};

const [cmd, ...args] = process.argv.slice(2);
if (!commands[cmd]) throw new Error(`Unknown command: ${cmd}`);
commands[cmd](...args);
if (errors.length) process.exit(1);
