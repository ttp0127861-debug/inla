/**
 * One-off / maintenance: writes 28 PNGs to public/assets/pallet/
 * Usage: node scripts/generate-pallet-assets.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, "..", "public", "assets", "pallet");

const LAYOUTS = {
  10: { leftCols: 2, leftRows: 4, rightRows: 2, splitX: 0.66 },
  11: { leftCols: 2, leftRows: 4, rightRows: 3, splitX: 0.66 },
  12: { leftCols: 2, leftRows: 4, rightRows: 4, splitX: 0.66 },
  13: { leftCols: 2, leftRows: 5, rightRows: 3, splitX: 0.66 },
  14: { leftCols: 2, leftRows: 5, rightRows: 4, splitX: 0.66 },
  15: { leftCols: 2, leftRows: 6, rightRows: 3, splitX: 0.66 },
  16: { leftCols: 3, leftRows: 4, rightRows: 4, splitX: 0.75 },
};

function getLayerBoxes(cartonsPerLayer, isAlternateLayer) {
  const cfg = LAYOUTS[cartonsPerLayer] || LAYOUTS[13];
  const boxes = [];
  const colW = cfg.splitX / cfg.leftCols;
  const leftRowH = 1 / cfg.leftRows;
  for (let c = 0; c < cfg.leftCols; c++) {
    for (let r = 0; r < cfg.leftRows; r++) {
      boxes.push({ x: c * colW, y: r * leftRowH, w: colW, h: leftRowH });
    }
  }
  const rightW = 1 - cfg.splitX;
  const rightRowH = 1 / cfg.rightRows;
  for (let r = 0; r < cfg.rightRows; r++) {
    boxes.push({ x: cfg.splitX, y: r * rightRowH, w: rightW, h: rightRowH });
  }
  return boxes.map((b) => (isAlternateLayer ? { x: b.y, y: b.x, w: b.h, h: b.w } : b));
}

/** Ảnh static — không nhúng caption màng phim (wrap chỉ là text UI). */
function generatePalletSvg(cartonsPerLayer, layers) {
  const total = cartonsPerLayer * layers;
  const scaleX = 74;
  const scaleY = 36;
  const boxH = 15;
  const palletH = 12;
  const totalZ = palletH + layers * boxH;
  const cx = 565;
  const baseCy = 140 - scaleY + totalZ / 2;

  const proj = (x, y, z) => [cx + (x - y) * scaleX, baseCy + (x + y) * scaleY - z];
  const poly = (pts, fill, stroke = "#222", sw = 1) =>
    `<polygon points="${pts
      .map((p) => p.map((n) => n.toFixed(1)).join(","))
      .join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"/>`;

  const isoParts = [];
  const pTop = [proj(0, 0, palletH), proj(1, 0, palletH), proj(1, 1, palletH), proj(0, 1, palletH)];
  const pLeft = [proj(0, 1, palletH), proj(1, 1, palletH), proj(1, 1, 0), proj(0, 1, 0)];
  const pRight = [proj(1, 0, palletH), proj(1, 1, palletH), proj(1, 1, 0), proj(1, 0, 0)];
  isoParts.push(poly(pLeft, "#bdbdbd"), poly(pRight, "#9e9e9e"), poly(pTop, "#d6d6d6"));

  [0.14, 0.56].forEach((pos) => {
    const holeL = [
      proj(pos, 1, palletH - 3),
      proj(pos + 0.28, 1, palletH - 3),
      proj(pos + 0.28, 1, 2),
      proj(pos, 1, 2),
    ];
    const holeR = [
      proj(1, pos, palletH - 3),
      proj(1, pos + 0.28, palletH - 3),
      proj(1, pos + 0.28, 2),
      proj(1, pos, 2),
    ];
    isoParts.push(poly(holeL, "#444", "#222", 0.8), poly(holeR, "#333", "#222", 0.8));
  });

  for (let l = 0; l < layers; l++) {
    const z0 = palletH + l * boxH;
    const z1 = z0 + boxH;
    const isAlt = l % 2 === 1;
    const colorLeft = isAlt ? "#9e9e9e" : "#dcdcdc";
    const colorRight = isAlt ? "#828282" : "#c0c0c0";
    const colorTop = "#f4f4f4";
    const boxes = getLayerBoxes(cartonsPerLayer, isAlt);
    for (const b of boxes) {
      const { x, y, w, h } = b;
      const topFace = [proj(x, y, z1), proj(x + w, y, z1), proj(x + w, y + h, z1), proj(x, y + h, z1)];
      const leftFace = [proj(x, y + h, z1), proj(x + w, y + h, z1), proj(x + w, y + h, z0), proj(x, y + h, z0)];
      const rightFace = [proj(x + w, y, z1), proj(x + w, y + h, z1), proj(x + w, y + h, z0), proj(x + w, y, z0)];
      isoParts.push(poly(leftFace, colorLeft), poly(rightFace, colorRight));
      if (l === layers - 1) {
        isoParts.push(poly(topFace, colorTop));
        const isWide = w >= h;
        const t1 = isWide ? proj(x + w * 0.22, y + h * 0.5, z1) : proj(x + w * 0.5, y + h * 0.22, z1);
        const t2 = isWide ? proj(x + w * 0.78, y + h * 0.5, z1) : proj(x + w * 0.5, y + h * 0.78, z1);
        isoParts.push(
          `<line x1="${t1[0].toFixed(1)}" y1="${t1[1].toFixed(1)}" x2="${t2[0].toFixed(1)}" y2="${t2[1].toFixed(1)}" stroke="#444" stroke-width="1.2"/>`,
        );
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 700 280" width="700" height="280">
  <rect x="6" y="6" width="688" height="268" fill="#ffffff" stroke="#cccccc" stroke-dasharray="4 4" rx="4"/>
  <text x="320" y="132" text-anchor="middle" font-size="22" font-weight="700" fill="#111111" font-family="Arial, Helvetica, sans-serif">
    ${cartonsPerLayer} thùng x ${layers} lớp = ${total} thùng
  </text>
  <g>${isoParts.join("")}</g>
</svg>`;
}

const CARTONS = [10, 11, 12, 13, 14, 15, 16];
const LAYERS = [4, 5, 6, 7];

fs.mkdirSync(outDir, { recursive: true });

let count = 0;
for (const l of LAYERS) {
  for (const c of CARTONS) {
    const svg = generatePalletSvg(c, l);
    const fileName = `pallet_${c}_thung_${l}_lop.png`;
    const outPath = path.join(outDir, fileName);
    await sharp(Buffer.from(svg)).resize(1400, 560).png().toFile(outPath);
    count += 1;
    console.log(`wrote ${fileName}`);
  }
}
console.log(`Done: ${count} PNG files in ${outDir}`);