/**
 * Resize public/images/bg-4.JPG → public/images/bg-4-{1280,1920}.{jpg,webp}
 * for login background (deploy these, not the ~13MB original).
 */
import { existsSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const publicImages = join(root, "public", "images");

const sourceCandidates = [
  join(publicImages, "bg-4.JPG"),
  join(publicImages, "bg-4.jpg"),
  join(publicImages, "background.jpg"),
];

const variants = [
  { width: 1280, suffix: "1280" },
  { width: 1920, suffix: "1920" },
];

const source = sourceCandidates.find((path) => existsSync(path));

const legacyAuthOutputs = variants.flatMap(({ suffix }) => [
  join(publicImages, `auth-bg-${suffix}.jpg`),
  join(publicImages, `auth-bg-${suffix}.webp`),
]);

if (!source) {
  const hasVariant = variants.some(({ suffix }) =>
    existsSync(join(publicImages, `bg-4-${suffix}.webp`)),
  );
  if (hasVariant) {
    console.log("[optimize-auth-background] bg-4 source missing; bg-4-* outputs present — skip.");
    process.exit(0);
  }
  console.error("[optimize-auth-background] Missing public/images/bg-4.JPG and no bg-4-* outputs.");
  process.exit(1);
}

for (const { width, suffix } of variants) {
  const base = join(publicImages, `bg-4-${suffix}`);
  const pipeline = sharp(source).rotate().resize({ width, fit: "inside", withoutEnlargement: true });

  await pipeline.clone().jpeg({ quality: 80, mozjpeg: true }).toFile(`${base}.jpg`);
  await pipeline.clone().webp({ quality: 82 }).toFile(`${base}.webp`);

  const jpg = await sharp(`${base}.jpg`).metadata();
  console.log(`[optimize-auth-background] bg-4-${suffix}.jpg ${jpg.width}x${jpg.height}`);
}

for (const legacy of legacyAuthOutputs) {
  if (existsSync(legacy)) {
    unlinkSync(legacy);
    console.log(`[optimize-auth-background] Removed legacy ${legacy.split(/[/\\]/).pop()}`);
  }
}

const legacyDropIn = join(publicImages, "background.jpg");
if (source === legacyDropIn && existsSync(legacyDropIn)) {
  unlinkSync(legacyDropIn);
  console.log("[optimize-auth-background] Removed public/images/background.jpg");
}

console.log(`[optimize-auth-background] Generated bg-4-* from ${source.split(/[/\\]/).pop()}`);