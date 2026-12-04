import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as tf from './ai-terraform.mjs';

test('lambdaZips: zip paths under ${path.module}', () => {
  const text = 'locals {\n  a = abspath("${path.module}/../../backend/users/dist/users.zip")\n  b = "${path.module}/x.zip"\n  c = "other.zip"\n}';
  assert.deepEqual(tf.lambdaZips([text, text]), ['../../backend/users/dist/users.zip', 'x.zip']);
});

test('stubLambdaZips: creates missing zips only', () => {
  const root = mkdtempSync(join(tmpdir(), 'tf-'));
  try {
    const stack = join(root, 'terraform', 'api');
    mkdirSync(stack, { recursive: true });
    mkdirSync(join(root, 'backend', 'b', 'dist'), { recursive: true });
    writeFileSync(join(root, 'backend', 'b', 'dist', 'b.zip'), 'real');
    writeFileSync(
      join(stack, 'main.tf'),
      'locals {\n  a = abspath("${path.module}/../../backend/a/dist/a.zip")\n  b = abspath("${path.module}/../../backend/b/dist/b.zip")\n}\n',
    );
    const created = tf.stubLambdaZips(stack);
    assert.equal(created.length, 1);
    assert.ok(existsSync(join(root, 'backend', 'a', 'dist', 'a.zip')));
    assert.deepEqual(tf.stubLambdaZips(stack), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('withZipStubs: stub step right before validate', () => {
  const checks = ['fmt', 'init', 'validate'].map((a) => ({ dir: 'd', cmd: 'terraform', args: [a], label: a }));
  const out = tf.withZipStubs(checks);
  assert.deepEqual(out.map((c) => c.label), ['fmt', 'init', 'zip Lambda giả cho validate', 'validate']);
  assert.equal(out[2].dir, 'd');
  assert.deepEqual(tf.withZipStubs([{ dir: 'x', cmd: 'npm', args: ['run', 'test'], label: 't' }]).length, 1);
});
