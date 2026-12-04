// Terraform checks in CI: `terraform validate` evaluates filebase64sha256() on the Lambda zips,
// which CI never builds. Before validate, create empty stand-ins for zips that are missing
// (they live in git-ignored dist/ folders and are never committed or deployed).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

/** Zip paths a stack references as "${path.module}/….zip", relative to the stack dir. */
export function lambdaZips(tfTexts) {
  const out = new Set();
  for (const text of tfTexts) {
    for (const m of String(text).matchAll(/"\$\{path\.module\}\/([^"$]+\.zip)"/g)) out.add(m[1]);
  }
  return [...out];
}

/** Create an empty file for every referenced zip that does not exist. Returns the created paths. */
export function stubLambdaZips(dir) {
  const texts = readdirSync(dir)
    .filter((f) => f.endsWith('.tf'))
    .map((f) => readFileSync(resolve(dir, f), 'utf8'));
  const created = [];
  for (const rel of lambdaZips(texts)) {
    const path = resolve(dir, rel);
    if (existsSync(path)) continue;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '');
    created.push(path);
  }
  return created;
}

/** Insert the zip stand-in step before each `terraform validate` check. */
export const withZipStubs = (checks) =>
  checks.flatMap((c) =>
    c.cmd === 'terraform' && c.args[0] === 'validate'
      ? [{ dir: c.dir, cmd: process.execPath, args: [SELF, 'stub-zips'], label: 'zip Lambda giả cho validate' }, c]
      : [c],
  );

if (process.argv[1] && resolve(process.argv[1]) === SELF && process.argv[2] === 'stub-zips') {
  for (const p of stubLambdaZips('.')) console.log(`Zip Lambda giả: ${p}`);
}
