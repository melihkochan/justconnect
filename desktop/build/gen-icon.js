/**
 * Generates crisp 256x256 PNG and valid Windows ICO (embedded PNG)
 * for JustConnect by Kochan without any external native dependencies.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 256;
const rgba = Buffer.alloc(SIZE * SIZE * 4);

function clamp(v, lo = 0, hi = 255) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function blendPixel(x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE || a <= 0) return;
  const idx = (y * SIZE + x) * 4;
  const srcA = Math.min(1, a);
  const dstA = rgba[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  rgba[idx] = clamp((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
  rgba[idx + 1] = clamp((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
  rgba[idx + 2] = clamp((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
  rgba[idx + 3] = clamp(outA * 255);
}

// Signed distance to rounded box
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Distance from point to line segment
function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

const cx = SIZE / 2;
const cy = SIZE / 2;

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const px = x - cx + 0.5;
    const py = y - cy + 0.5;

    // 1. Rounded square dark obsidian-blue base badge
    const dBox = sdRoundedBox(px, py, 114, 114, 42);
    const boxAlpha = Math.max(0, Math.min(1, 0.5 - dBox));
    if (boxAlpha <= 0) continue;

    // Deep navy -> electric radial backdrop
    const gradT = (x + y) / (SIZE * 2);
    let r = 6 + gradT * 14;
    let g = 14 + gradT * 26;
    let b = 38 + gradT * 52;

    // Center electric cyan/blue ambient aura
    const distCenter = Math.hypot(px, py) / 118;
    const glow = Math.max(0, 1 - distCenter);
    r += glow * glow * 16;
    g += glow * glow * 68;
    b += glow * glow * 140;

    blendPixel(x, y, r, g, b, boxAlpha);

    // Subtle luminous cyan border rim
    const borderDist = Math.abs(dBox + 2.5);
    if (borderDist < 3) {
      const ba = Math.max(0, 1 - borderDist / 2.6) * 0.55 * boxAlpha;
      blendPixel(x, y, 56, 189, 248, ba);
    }

    // 2. Tilted orbital cyan ring
    const ang = -0.3;
    const rx = px * Math.cos(ang) - (py - 6) * Math.sin(ang);
    const ry = px * Math.sin(ang) + (py - 6) * Math.cos(ang);
    const normR = Math.hypot(rx / 94, ry / 36);
    const ringDist = Math.abs(normR - 1) * 44;
    if (ringDist < 12) {
      const ra = Math.exp(-ringDist * ringDist / 16) * 0.92;
      blendPixel(x, y, 34, 211, 238, ra);
    }

    // 3. Sculpted glowing metallic "K" monogram
    const dStem = distSeg(px, py, -36, -54, -36, 54);
    const dUpper = distSeg(px, py, -26, 2, 42, -54);
    const dLower = distSeg(px, py, -16, -6, 46, 54);
    const dK = Math.min(dStem, dUpper, dLower);

    // Soft outer blue glow around K
    if (dK < 26) {
      const kg = Math.exp(-Math.max(0, dK - 11) * 0.18) * 0.45;
      blendPixel(x, y, 59, 130, 246, kg);
    }

    // Crisp K body
    const kAlpha = Math.max(0, Math.min(1, 13.5 - dK));
    if (kAlpha > 0) {
      const kt = Math.max(0, Math.min(1, (py + 56) / 112));
      const kr = 244 - kt * 90;
      const kg = 250 - kt * 46;
      const kb = 255;
      blendPixel(x, y, kr, kg, kb, kAlpha);
    }
  }
}

// Encode valid PNG
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const rawRows = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  rawRows[y * (1 + SIZE * 4)] = 0; // filter none
  rgba.copy(rawRows, y * (1 + SIZE * 4) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const idat = zlib.deflateSync(rawRows, { level: 9 });
const pngBuf = Buffer.concat([
  pngSig,
  pngChunk('IHDR', ihdr),
  pngChunk('IDAT', idat),
  pngChunk('IEND', Buffer.alloc(0))
]);

// Wrap 256x256 PNG inside a valid Windows ICO container
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type 1 = ICO
icoHeader.writeUInt16LE(1, 4); // 1 image

const icoEntry = Buffer.alloc(16);
icoEntry[0] = 0; // 0 means 256px
icoEntry[1] = 0; // 0 means 256px
icoEntry[2] = 0; // palette
icoEntry[3] = 0; // reserved
icoEntry.writeUInt16LE(1, 4); // planes
icoEntry.writeUInt16LE(32, 6); // bpp
icoEntry.writeUInt32LE(pngBuf.length, 8);
icoEntry.writeUInt32LE(22, 12); // offset = 6 + 16

const icoBuf = Buffer.concat([icoHeader, icoEntry, pngBuf]);

const outDir = __dirname;
fs.writeFileSync(path.join(outDir, 'icon.png'), pngBuf);
fs.writeFileSync(path.join(outDir, 'icon.ico'), icoBuf);
console.log('[JustConnect] Generated icon.png and icon.ico (256x256)');
