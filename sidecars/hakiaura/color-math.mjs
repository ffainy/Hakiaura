/*
 * Color math, WCAG contrast utilities, and deterministic 64x64 grain PNG builder
 * shared across theme compilation.
 */
import { deflateSync } from 'node:zlib';

const PNG_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    t[n] = c >>> 0;
  }
  return t;
})();

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  let crc = 0xffffffff;
  for (let i = 0; i < typeBuf.length; i += 1) crc = PNG_CRC_TABLE[(crc ^ typeBuf[i]) & 0xff] ^ (crc >>> 8);
  for (let i = 0; i < data.length; i += 1) crc = PNG_CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

export function buildGrainPngDataUri(size = 64, seed = 0x51a9c3) {
  const raw = Buffer.alloc((size * 2 + 1) * size); // Grayscale + Alpha (color type 4)
  let s = seed >>> 0;
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * (size * 2 + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < size; x += 1) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const lum = (s >>> 24) & 0xff;
      const alpha = Math.round(((s >>> 16) & 0xff) * 0.20);
      raw[rowOff + 1 + x * 2] = lum;
      raw[rowOff + 2 + x * 2] = alpha;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 4;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return `url("data:image/png;base64,${png.toString('base64')}")`;
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function parseHexRgb(color, fallback = [128, 128, 128]) {
  const s = String(color || '').trim();
  const m6 = /^#([0-9a-f]{6})$/i.exec(s);
  if (m6) {
    const n = parseInt(m6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    return [
      parseInt(m3[1][0] + m3[1][0], 16),
      parseInt(m3[1][1] + m3[1][1], 16),
      parseInt(m3[1][2] + m3[1][2], 16),
    ];
  }
  const mRgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/i.exec(s);
  if (mRgb) {
    return [
      Math.min(255, Number(mRgb[1])),
      Math.min(255, Number(mRgb[2])),
      Math.min(255, Number(mRgb[3])),
    ];
  }
  return fallback;
}

export function rgbToHex([r, g, b]) {
  return (
    '#' +
    [r, g, b]
      .map((v) => clampByte(v).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function rgbStr(rgb) {
  return `${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}`;
}

export function rgba(rgb, alpha) {
  const a = Math.max(0, Math.min(1, Number(alpha)));
  const aText = Number(a.toFixed(4)).toString();
  return `rgba(${clampByte(rgb[0])}, ${clampByte(rgb[1])}, ${clampByte(rgb[2])}, ${aText})`;
}

export function mixRgb(a, b, ratioB) {
  const t = Math.max(0, Math.min(1, Number(ratioB)));
  const s = 1 - t;
  return [
    clampByte(a[0] * s + b[0] * t),
    clampByte(a[1] * s + b[1] * t),
    clampByte(a[2] * s + b[2] * t),
  ];
}

export function mixHex(hexA, hexB, ratioB) {
  return rgbToHex(mixRgb(parseHexRgb(hexA), parseHexRgb(hexB), ratioB));
}

function relLuminance([r, g, b]) {
  const lin = [r, g, b].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(hexA, hexB) {
  const l1 = relLuminance(parseHexRgb(hexA));
  const l2 = relLuminance(parseHexRgb(hexB));
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
