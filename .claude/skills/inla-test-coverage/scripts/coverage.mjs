#!/usr/bin/env node
// Đo coverage của INLA-S: UT (% code, chạy test cục bộ) và IT (độ phủ API, chỉ đọc file).
// Dùng: node .claude/skills/inla-test-coverage/scripts/coverage.mjs [ut|it|all] [--module a,b] [--json FILE]
// Không sửa file nào trong repo; báo cáo coverage tạm nằm ở thư mục tạm của hệ điều hành.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// realpathSync.native trả đúng hoa/thường của Windows: «c:» và «C:» lẫn nhau thì Vitest đếm mỗi file hai lần.
const ROOT = fs.realpathSync.native(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.."));
const APP = path.join(ROOT, "INLA-S");
const BACKEND = ["users", "customer", "quotation", "configuration", "s3", "file-generator"];
const API_MODULES = ["users", "customer", "quotation", "configuration", "s3"];
const THRESHOLD = { lines: 100, statements: 100, functions: 100, branches: 90 };

const args = process.argv.slice(2);
const mode = ["ut", "it", "all"].includes(args[0]) ? args.shift() : "all";
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const only = opt("--module")?.split(",");
const jsonOut = opt("--json");

const posix = (p) => p.split(path.sep).join("/");
const read = (p) => fs.readFileSync(p, "utf8");
const walk = (dir, keep) =>
  !fs.existsSync(dir)
    ? []
    : fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === "node_modules" ? [] : walk(p, keep);
        return keep(p) ? [p] : [];
      });
const pct = (hit, total) => (total ? Math.floor((hit / total) * 10000) / 100 : 100);
const below = (m) => Object.entries(m).some(([k, v]) => v < THRESHOLD[k]);

/* ------------------------------------------------------------------ UT */

function run(cwd, argv) {
  const r = spawnSync(process.execPath, argv, { cwd, encoding: "utf8", maxBuffer: 1 << 27 });
  return { status: r.status, tail: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-25).join("\n") };
}

function utFrontend(tmp) {
  const cwd = path.join(APP, "frontend");
  const vitest = path.join(cwd, "node_modules/vitest/vitest.mjs");
  if (!fs.existsSync(vitest)) return { module: "frontend", error: "Chưa cài node_modules (npm ci)." };
  const dir = path.join(tmp, "frontend");
  const r = run(cwd, [
    vitest, "run",
    "--coverage.enabled=true", "--coverage.provider=v8", "--coverage.reporter=json-summary",
    "--coverage.reportOnFailure=true", `--coverage.reportsDirectory=${dir}`,
    "--coverage.include=src/**/*.{ts,tsx}",
    "--coverage.exclude=src/**/*.test.{ts,tsx}", "--coverage.exclude=src/test/**", "--coverage.exclude=src/**/*.d.ts",
  ]);
  const file = path.join(dir, "coverage-summary.json");
  if (!fs.existsSync(file)) return { module: "frontend", error: r.tail, testsFailed: r.status !== 0 };
  const { total, ...perFile } = JSON.parse(read(file));
  const metrics = (s) => Object.fromEntries(Object.keys(THRESHOLD).map((k) => [k, s[k].pct]));
  return {
    module: "frontend",
    testsFailed: r.status !== 0,
    tail: r.status !== 0 ? r.tail : undefined,
    total: metrics(total),
    files: Object.entries(perFile)
      .map(([f, s]) => ({ file: posix(path.relative(cwd, f)), ...metrics(s), uncoveredLines: s.lines.total - s.lines.covered }))
      .filter((f) => below({ lines: f.lines, statements: f.statements, functions: f.functions, branches: f.branches })),
    notLoaded: [],
  };
}

function utBackend(name, tmp) {
  const module = `backend/${name}`;
  const cwd = path.join(APP, module);
  if (!fs.existsSync(path.join(cwd, "node_modules"))) return { module, error: "Chưa cài node_modules (npm ci)." };
  const lcov = path.join(tmp, `${name}.lcov`);
  const r = run(cwd, [
    "--test", "--experimental-test-coverage", "--test-coverage-include=src/**",
    "--test-reporter=spec", "--test-reporter-destination=stdout",
    "--test-reporter=lcov", `--test-reporter-destination=${lcov}`,
    "test/**/*.test.js",
  ]);
  if (!fs.existsSync(lcov)) return { module, error: r.tail, testsFailed: r.status !== 0 };
  const sum = { lines: [0, 0], functions: [0, 0], branches: [0, 0] };
  const seen = new Set();
  const files = [];
  for (const record of read(lcov).split("end_of_record")) {
    const sf = record.match(/^SF:(.+)$/m)?.[1]?.trim();
    if (!sf) continue;
    const rel = posix(path.relative(cwd, path.resolve(cwd, sf)));
    seen.add(rel);
    const num = (key) => Number(record.match(new RegExp(`^${key}:(\\d+)$`, "m"))?.[1] ?? 0);
    const raw = { lines: [num("LH"), num("LF")], functions: [num("FNH"), num("FNF")], branches: [num("BRH"), num("BRF")] };
    for (const k of Object.keys(sum)) {
      sum[k][0] += raw[k][0];
      sum[k][1] += raw[k][1];
    }
    const m = Object.fromEntries(Object.entries(raw).map(([k, [h, t]]) => [k, pct(h, t)]));
    if (below(m)) files.push({ file: rel, ...m, uncoveredLines: raw.lines[1] - raw.lines[0] });
  }
  return {
    module,
    testsFailed: r.status !== 0,
    tail: r.status !== 0 ? r.tail : undefined,
    total: Object.fromEntries(Object.entries(sum).map(([k, [h, t]]) => [k, pct(h, t)])),
    files,
    // node:test chỉ đo file được nạp: file không test nào require tới không nằm trong %.
    notLoaded: walk(path.join(cwd, "src"), (p) => /\.(c|m)?js$/.test(p))
      .map((p) => posix(path.relative(cwd, p)))
      .filter((p) => !seen.has(p)),
  };
}

/* ------------------------------------------------------------------ IT */

function operations(name) {
  const file = path.join(APP, "backend", name, "openapi.yaml");
  if (!fs.existsSync(file)) return [];
  const ops = [];
  let inPaths = false;
  let route;
  let op;
  for (const line of read(file).split(/\r?\n/)) {
    if (/^\S/.test(line)) inPaths = line.startsWith("paths:");
    if (!inPaths) continue;
    let m;
    if ((m = line.match(/^ {2}["']?(\/[^"':]*)["']?:/))) [route, op] = [m[1], undefined];
    else if ((m = line.match(/^ {4}(get|post|put|patch|delete):/))) ops.push((op = { module: name, method: m[1].toUpperCase(), path: route, statuses: [], inTests: [], inHelpers: [] }));
    else if (/^ {4}\S/.test(line)) op = undefined;
    else if (op && (m = line.match(/^ {8}["']?(\d{3})["']?:/))) op.statuses.push(m[1]);
  }
  return ops;
}

// Chuỗi đường dẫn trong code IT → danh sách đoạn; đoạn nội suy thành "*". undefined = không xác định được.
function segments(literal) {
  const flat = literal.replace(/\$\{[^}]*\}/g, "\0").split("?")[0];
  const parts = flat.split("/").slice(1);
  if (parts.some((p) => p.includes("\0") && p !== "\0")) return undefined;
  return parts.map((p) => (p === "\0" ? "*" : p));
}

function match(ops, method, segs) {
  let best = [];
  let bestScore = -1;
  for (const op of ops) {
    const tpl = op.path.split("/").slice(1);
    if (op.method !== method || tpl.length !== segs.length) continue;
    if (!tpl.every((t, i) => (t.startsWith("{") ? true : t === segs[i]))) continue;
    const score = tpl.filter((t, i) => t === segs[i]).length;
    if (score > bestScore) [best, bestScore] = [[op], score];
  }
  return best[0];
}

function itCoverage() {
  const itDir = path.join(APP, "it");
  const ops = API_MODULES.flatMap(operations);
  const files = walk(itDir, (p) => p.endsWith(".ts") && !posix(p).includes("/lib/api/"));
  const sources = files.map((f) => ({ file: posix(path.relative(APP, f)), text: read(f) }));
  // Hàm một dòng trả đường dẫn, ví dụ: const executorPath = (code) => `/quotations/${code}/…`
  const helpers = new Map();
  for (const { text } of sources)
    for (const m of text.matchAll(/(?:const\s+(\w+)\s*=\s*\([^)]*\)[^=\n]*=>|function\s+(\w+)\s*\([^)]*\)[^{\n]*\{\s*return)\s*[`"'](\/[^`"'\n]*)[`"']/g))
      helpers.set(m[1] ?? m[2], m[3]);
  const unresolved = [];
  const unmatched = [];
  // Bắt cả lời gọi apiCall*/apiNoAuth lẫn bảng case dạng ["PUT", `/…`].
  const pair = /["'](GET|POST|PUT|PATCH|DELETE)["']\s*,\s*(`[^`\n]*`|"[^"\n]*"|'[^'\n]*'|[A-Za-z_]\w*(?:\([^()\n]*\))?)(?!\w|\s*:)/g;
  for (const { file, text } of sources) {
    for (const m of text.matchAll(pair)) {
      const [, method, target] = m;
      const at = `${file}:${text.slice(0, m.index).split("\n").length}`;
      const literal = /^[`"']/.test(target) ? target.slice(1, -1) : helpers.get(target.split("(")[0]);
      const segs = literal?.startsWith("/") ? segments(literal) : undefined;
      if (!segs) {
        unresolved.push({ at, method, target });
        continue;
      }
      const op = match(ops, method, segs);
      if (!op) unmatched.push({ at, method, target });
      else (file.startsWith("it/tests/") ? op.inTests : op.inHelpers).push(at);
    }
  }
  return { operations: ops, unresolved, unmatched };
}

/* ------------------------------------------------------------------ báo cáo */

const report = {};
if (mode !== "it") {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "inla-cov-"));
  const wanted = (m) => !only || only.includes(m);
  report.ut = [...(wanted("frontend") ? [utFrontend(tmp)] : []), ...BACKEND.filter(wanted).map((n) => utBackend(n, tmp))];
  fs.rmSync(tmp, { recursive: true, force: true });

  console.log("## UT — % code (ngưỡng: lines/statements/functions 100, branches ≥ 90)\n");
  console.log("| Module | Test | Lines | Statements | Functions | Branches | File dưới ngưỡng | File chưa được nạp |");
  console.log("|---|---|---|---|---|---|---|---|");
  for (const u of report.ut) {
    if (u.error) console.log(`| ${u.module} | KHÔNG ĐO ĐƯỢC | | | | | | |`);
    else
      console.log(
        `| ${u.module} | ${u.testsFailed ? "FAIL" : "pass"} | ${u.total.lines} | ${u.total.statements ?? "—"} | ${u.total.functions} | ${u.total.branches} | ${u.files.length} | ${u.notLoaded.length} |`,
      );
  }
  for (const u of report.ut) {
    if (u.error || u.testsFailed) console.log(`\n### ${u.module}: lỗi\n\`\`\`\n${u.error ?? u.tail}\n\`\`\``);
    if (u.files?.length) {
      console.log(`\n### ${u.module}: 15 file còn nhiều dòng chưa phủ nhất`);
      for (const f of [...u.files].sort((a, b) => b.uncoveredLines - a.uncoveredLines).slice(0, 15))
        console.log(`- ${f.file}: ${f.uncoveredLines} dòng chưa phủ (lines ${f.lines}, functions ${f.functions}, branches ${f.branches})`);
    }
    if (u.notLoaded?.length) console.log(`\n### ${u.module}: chưa test nào nạp\n${u.notLoaded.map((f) => `- ${f}`).join("\n")}`);
  }
}

if (mode !== "ut") {
  const it = (report.it = itCoverage());
  console.log("\n## IT — độ phủ API (đọc tĩnh, không chạy test, không phải % code)\n");
  console.log("| Module | Endpoint | Test gọi trực tiếp | Chỉ helper gọi | Không thấy gọi |");
  console.log("|---|---|---|---|---|");
  for (const name of API_MODULES) {
    const ops = it.operations.filter((o) => o.module === name);
    const direct = ops.filter((o) => o.inTests.length).length;
    const helper = ops.filter((o) => !o.inTests.length && o.inHelpers.length).length;
    console.log(`| ${name} | ${ops.length} | ${direct} | ${helper} | ${ops.length - direct - helper} |`);
  }
  console.log("\n### Endpoint");
  for (const o of it.operations) {
    const state = o.inTests.length ? "test" : o.inHelpers.length ? "helper" : "THIẾU";
    console.log(`- [${state}] ${o.module} ${o.method} ${o.path} — openapi: ${o.statuses.join(",") || "?"}; ${[...o.inTests, ...o.inHelpers].slice(0, 4).join(", ")}`);
  }
  for (const [title, list] of [["Lời gọi không xác định được đường dẫn (phải đọc tay)", it.unresolved], ["Lời gọi không khớp endpoint nào", it.unmatched]])
    if (list.length) console.log(`\n### ${title}\n${list.map((c) => `- ${c.at}: ${c.method} ${c.target}`).join("\n")}`);
}

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2));
if (report.ut?.some((u) => u.error || u.testsFailed)) process.exitCode = 1;
