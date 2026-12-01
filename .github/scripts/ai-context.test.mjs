import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as ctx from './ai-context.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

test('every scan path, rule and skill in the map exists', () => {
  for (const area of ctx.AREAS) {
    for (const file of [...area.scan, ...area.rules, ...area.skills]) {
      assert.ok(existsSync(join(root, file)), `${area.id}: ${file}`);
    }
  }
});

test('plan-gate and write-scope rules are never injected', () => {
  const files = ctx.AREAS.flatMap((a) => [...a.rules, ...a.skills]).join('\n');
  assert.doesNotMatch(files, /plan-gate|plan-before|plan-template|frontend-scope|write-scope/);
});

test('the daily scan rotates through every area and changes at midnight in Vietnam', () => {
  const seen = new Set();
  for (let d = 1; d <= 6; d += 1) seen.add(ctx.areaOfDay(new Date(Date.UTC(2026, 11, d, 15))).id);
  assert.equal(seen.size, 6);
  const before = ctx.areaOfDay(new Date('2026-12-01T16:59:00Z')).id;
  const after = ctx.areaOfDay(new Date('2026-12-01T17:01:00Z')).id;
  assert.notEqual(before, after);
});

test('paths map to the area that owns them', () => {
  const ids = (paths) => ctx.areasFor(paths).map((a) => a.id);
  assert.deepEqual(ids(['INLA-S/frontend/src/pages/quotation/QuotePages.tsx']), ['frontend-quotation']);
  assert.deepEqual(ids(['INLA-S/frontend/src/auth/routeAccess.ts', 'INLA-S/backend/db/src/index.js']), ['frontend-rest', 'backend-db']);
  assert.deepEqual(ids(['README.md']), []);
});

test('paths are found in an issue body', () => {
  assert.deepEqual(ctx.pathsIn('- `INLA-S/backend/s3/src/index.js:12` và INLA-S/backend/s3/src/index.js:20'), ['INLA-S/backend/s3/src/index.js']);
});

test('a cited location must be a real file and line inside the repo', () => {
  const ok = 'INLA-S/backend/s3/src/index.js';
  assert.equal(ctx.locationProblem(`${ok}:3`, root), null);
  assert.equal(ctx.locationProblem(`${ok}:3-9`, root), null);
  for (const bad of [ok, `${ok}:99999`, `${ok}:0`, 'INLA-S/khong-co.ts:1', '../x.ts:1', '/etc/passwd:1', 'C:/x.ts:1', 'INLA-S/backend:1']) {
    assert.ok(ctx.locationProblem(bad, root), bad);
  }
});

test('context carries rules, and skills only on request', () => {
  const areas = ctx.areasFor(['INLA-S/backend/quotation/src/index.js']);
  const rules = ctx.contextText(areas, { root });
  const full = ctx.contextText(areas, { root, skills: true });
  assert.match(rules, /quotation\.mdc/);
  assert.doesNotMatch(rules, /SKILL\.md"/);
  assert.match(full, /quotation-lambda-patterns\/SKILL\.md"/);
  assert.equal(ctx.contextText([], { root }), '');
});
