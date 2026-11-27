/**
 * Generates crisp multi-resolution Windows ICO (16, 24, 32, 48, 64, 128, 256px),
 * 256px app PNG, and 32px tray PNG for JustConnect by Kochan.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function clamp(v, lo = 0, hi = 255) {
  return Math.max(lo, Math.min(hi, Math.round(v)));
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function distSeg(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  let t = l2 === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const scale = size / 256;
  const cx = size / 2;
  const cy = size / 2;

  function blend(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
    const idx = (y * size + x) * 4;
    const srcA = Math.min(1, a);
    const dstA = rgba[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    rgba[idx] = clamp((r * srcA + rgba[idx] * dstA * (1 - srcA)) / outA);
    rgba[idx + 1] = clamp((g * srcA + rgba[idx + 1] * dstA * (1 - srcA)) / outA);
    rgba[idx + 2] = clamp((b * srcA + rgba[idx + 2] * dstA * (1 - srcA)) / outA);
    rgba[idx + 3] = clamp(outA * 255);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized to 256-unit coordinate space
      const px = (x - cx + 0.5) / scale;
      const py = (y - cy + 0.5) / scale;

      const dBox = sdRoundedBox(px, py, 116, 116, 44);
      const boxAlpha = Math.max(0, Math.min(1, 0.5 - dBox * scale));
      if (boxAlpha <= 0) continue;

      const gradT = (x + y) / (size * 2);
      let r = 8 + gradT * 18;
      let g = 20 + gradT * 34;
      let b = 52 + gradT * 74;

      const distCenter = Math.hypot(px, py) / 118;
      const glow = Math.max(0, 1 - distCenter);
      r += glow * glow * 20;
      g += glow * glow * 86;
      b += glow * glow * 165;

      blend(x, y, r, g, b, boxAlpha);

      // Bright cyan rim border
      const borderDist = Math.abs(dBox + 3);
      if (borderDist < 5) {
        const ba = Math.max(0, 1 - borderDist / 4) * 0.72 * boxAlpha;
        blend(x, y, 56, 189, 248, ba);
      }

      // Tilted glowing cyan orbital ring
      const ang = -0.3;
      const rx = px * Math.cos(ang) - (py - 6) * Math.sin(ang);
      const ry = px * Math.sin(ang) + (py - 6) * Math.cos(ang);
      const normR = Math.hypot(rx / 94, ry / 36);
      const ringDist = Math.abs(normR - 1) * 42;
      if (ringDist < 14) {
        const ra = Math.exp(-(ringDist * ringDist) / 22) * 0.96;
        blend(x, y, 34, 211, 238, ra);
      }

      // Bold sculpted metallic "K" monogram
      const dStem = distSeg(px, py, -36, -54, -36, 54);
      const dUpper = distSeg(px, py, -26, 2, 44, -54);
      const dLower = distSeg(px, py, -16, -6, 48, 54);
      const dK = Math.min(dStem, dUpper, dLower);

      if (dK < 28) {
        const kg = Math.exp(-Math.max(0, dK - 12) * 0.16) * 0.5;
        blend(x, y, 59, 130, 246, kg);
      }

      const kAlpha = Math.max(0, Math.min(1, (14.5 - dK) * scale));
      if (kAlpha > 0) {
        const kt = Math.max(0, Math.min(1, (py + 56) / 112));
        blend(x, y, 248 - kt * 78, 252 - kt * 38, 255, kAlpha);
      }
    }
  }

  return encodePng(size, size, rgba);
}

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

function encodePng(w, h, rgba) {
  const rawRows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    rawRows[y * (1 + w * 4)] = 0;
    rgba.copy(rawRows, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(rawRows, { level: 9 });
  return Buffer.concat([pngSig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

function buildMultiIco(sizes) {
  const pngs = sizes.map((s) => ({ size: s, buf: renderIconPng(s) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);

  let offset = 6 + pngs.length * 16;
  const entries = pngs.map(({ size, buf }) => {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(buf.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += buf.length;
    return e;
  });

  return {
    ico: Buffer.concat([header, ...entries, ...pngs.map((p) => p.buf)]),
    png256: pngs.find((p) => p.size === 256).buf,
    png32: pngs.find((p) => p.size === 32).buf
  };
}

const { ico, png256, png32 } = buildMultiIco([16, 24, 32, 48, 64, 128, 256]);
const buildDir = __dirname;
const mainAssetsDir = path.resolve(__dirname, '../src/main/assets');
fs.mkdirSync(mainAssetsDir, { recursive: true });

fs.writeFileSync(path.join(buildDir, 'icon.ico'), ico);
fs.writeFileSync(path.join(buildDir, 'icon.png'), png256);
fs.writeFileSync(path.join(mainAssetsDir, 'icon.ico'), ico);
fs.writeFileSync(path.join(mainAssetsDir, 'icon.png'), png256);
fs.writeFileSync(path.join(mainAssetsDir, 'tray.png'), png32);

console.log('[JustConnect] Generated multi-res icon.ico + icon.png + tray.png');
