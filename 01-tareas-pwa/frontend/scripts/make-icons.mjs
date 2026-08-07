/**
 * Genera los iconos PNG del manifest sin depender de ninguna librería de imagen.
 * Dibuja los píxeles a mano en un búfer RGBA y los empaqueta como PNG con zlib.
 *
 *   node scripts/make-icons.mjs
 *
 * La salida se guarda en public/icons/ y se versiona: no hace falta ejecutarlo
 * en cada build, solo si se cambia el diseño del icono.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icons');

const BG = [15, 23, 42]; // #0f172a
const FG = [56, 189, 248]; // #38bdf8

// --- utilidades PNG ---------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

/** rgba: Buffer de size*size*4 → PNG RGBA de 8 bits. */
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // profundidad de bits
  ihdr[9] = 6; // color RGBA
  ihdr[10] = 0; // compresión deflate
  ihdr[11] = 0; // filtro estándar
  ihdr[12] = 0; // sin entrelazado

  // Cada scanline va precedida por un byte de filtro (0 = sin filtro).
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// --- dibujo ----------------------------------------------------------------

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** Antialiasing: 1 dentro de la forma, 0 fuera, transición suave en el borde. */
const coverage = (distance, edge) => clamp01(0.5 - distance / edge);

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : clamp01(((px - ax) * dx + (py - ay) * dy) / lengthSq);
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

/** Distancia con signo a un rectángulo redondeado centrado en el lienzo. */
function distanceToRoundedRect(px, py, half, radius) {
  const qx = Math.abs(px - 0.5) - (half - radius);
  const qy = Math.abs(py - 0.5) - (half - radius);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

function blend(target, offset, color, alpha) {
  for (let i = 0; i < 3; i++) {
    target[offset + i] = Math.round(target[offset + i] * (1 - alpha) + color[i] * alpha);
  }
  target[offset + 3] = Math.round(target[offset + 3] * (1 - alpha) + 255 * alpha);
}

/**
 * @param {number} size lado en píxeles
 * @param {boolean} maskable si es true el fondo va a sangre y el símbolo se
 *   encoge para caber en la zona segura circular que exige `purpose: maskable`.
 */
function drawIcon(size, maskable) {
  const rgba = Buffer.alloc(size * size * 4, 0);
  const edge = 1.5 / size; // ancho de la transición de antialiasing, en unidades 0..1

  // Trazo del check en coordenadas normalizadas 0..1.
  const scale = maskable ? 0.68 : 1;
  const pt = (x, y) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale];
  const [ax, ay] = pt(0.28, 0.52);
  const [bx, by] = pt(0.44, 0.68);
  const [cx, cy] = pt(0.74, 0.34);
  const strokeHalf = (0.085 * scale) / 2 + 0.03 * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = (x + 0.5) / size;
      const py = (y + 0.5) / size;
      const offset = (y * size + x) * 4;

      const bgAlpha = maskable ? 1 : coverage(distanceToRoundedRect(px, py, 0.5, 0.22), edge);
      if (bgAlpha > 0) blend(rgba, offset, BG, bgAlpha);

      const d = Math.min(
        distanceToSegment(px, py, ax, ay, bx, by),
        distanceToSegment(px, py, bx, by, cx, cy),
      );
      const fgAlpha = coverage(d - strokeHalf, edge);
      if (fgAlpha > 0) blend(rgba, offset, FG, fgAlpha);
    }
  }

  return encodePng(size, rgba);
}

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
];

for (const [name, size, maskable] of targets) {
  const png = drawIcon(size, maskable);
  writeFileSync(join(OUT_DIR, name), png);
  console.log(`${name} — ${size}x${size} — ${png.length} bytes`);
}
