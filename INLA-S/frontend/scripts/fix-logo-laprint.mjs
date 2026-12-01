/**
 * Remove outer white matte from logo-laprint.png (JPEG misnamed as .png).
 * Flood-fills white from image corners only; interior white (inside brown frame) stays opaque.
 * Trims and re-exports as true PNG with alpha.
 */
import { renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const input = join(root, "public", "images", "logo-laprint.png");
const output = join(root, "public", "images", "logo-laprint.fixed.png");

const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height, channels } = info;
const pixels = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

function isFloodWhite(r, g, b) {
  return r >= 248 && g >= 248 && b >= 248;
}

function pixelIndex(x, y) {
  return (y * width + x) * channels;
}

const outside = new Uint8Array(width * height);
const queue = [];

for (const [x, y] of [
  [0, 0],
  [width - 1, 0],
  [0, height - 1],
  [width - 1, height - 1],
]) {
  const off = y * width + x;
  const i = pixelIndex(x, y);
  if (isFloodWhite(pixels[i], pixels[i + 1], pixels[i + 2]) && !outside[off]) {
    outside[off] = 1;
    queue.push(x, y);
  }
}

while (queue.length > 0) {
  const y = queue.pop();
  const x = queue.pop();
  for (const [dx, dy] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
    const noff = ny * width + nx;
    if (outside[noff]) continue;
    const ni = pixelIndex(nx, ny);
    if (!isFloodWhite(pixels[ni], pixels[ni + 1], pixels[ni + 2])) continue;
    outside[noff] = 1;
    queue.push(nx, ny);
  }
}

for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    if (!outside[y * width + x]) continue;
    const i = pixelIndex(x, y);
    pixels[i + 3] = 0;
  }
}

/** Rounded-rect alpha so canvas corners match the brown frame curvature (~ratio from artwork). */
const radiusPx = Math.round(Math.min(width, height) * 0.058);
const inset = 1;
const x0 = inset;
const y0 = inset;
const x1 = width - 1 - inset;
const y1 = height - 1 - inset;
const r = Math.max(4, radiusPx);

function insideRoundedRect(x, y) {
  if (x < x0 || y < y0 || x > x1 || y > y1) return false;
  if (x < x0 + r && y < y0 + r) {
    const dx = x0 + r - x;
    const dy = y0 + r - y;
    return dx * dx + dy * dy <= r * r;
  }
  if (x > x1 - r && y < y0 + r) {
    const dx = x - (x1 - r);
    const dy = y0 + r - y;
    return dx * dx + dy * dy <= r * r;
  }
  if (x < x0 + r && y > y1 - r) {
    const dx = x0 + r - x;
    const dy = y - (y1 - r);
    return dx * dx + dy * dy <= r * r;
  }
  if (x > x1 - r && y > y1 - r) {
    const dx = x - (x1 - r);
    const dy = y - (y1 - r);
    return dx * dx + dy * dy <= r * r;
  }
  return true;
}

for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    if (insideRoundedRect(x, y)) continue;
    const i = pixelIndex(x, y);
    if (pixels[i + 3] === 0) continue;
    pixels[i + 3] = 0;
  }
}

const cleaned = await sharp(Buffer.from(pixels), {
  raw: { width, height, channels },
})
  .png({ compressionLevel: 9 })
  .toBuffer();

const trimmed = await sharp(cleaned).trim({ threshold: 1 }).png({ compressionLevel: 9 }).toBuffer();

writeFileSync(output, trimmed);
try {
  unlinkSync(input);
} catch {
  // ignore — Windows may allow rename over existing
}
renameSync(output, input);

const meta = await sharp(input).metadata();
const size = trimmed.length;
console.log(`[fix-logo-laprint] wrote ${output} ${meta.width}x${meta.height} ${size} bytes alpha=${meta.hasAlpha}`);