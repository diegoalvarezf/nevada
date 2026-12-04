// Genera los iconos (PNG) sin dependencias: un copo de 6 brazos rasterizado a mano.
//   node scripts/icons.mjs
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Segmentos del copo en coordenadas normalizadas (-1..1).
function flakeSegments() {
  const segs = [];
  for (let a = 0; a < 6; a++) {
    const t = (a * Math.PI) / 3 - Math.PI / 2;
    const dx = Math.cos(t), dy = Math.sin(t);
    segs.push([0, 0, dx * 0.9, dy * 0.9]);
    for (const [at, len] of [[0.5, 0.3], [0.72, 0.18]]) {
      const bx = dx * at, by = dy * at;
      for (const s of [-1, 1]) {
        const u = t + s * (Math.PI / 4);
        segs.push([bx, by, bx + Math.cos(u) * len, by + Math.sin(u) * len]);
      }
    }
  }
  return segs;
}
function distSeg(px, py, [ax, ay, bx, by]) {
  const vx = bx - ax, vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function render(size, { fg, bg = null, scale = 0.92, stroke = 0.09, ss = 3, radius = 0.22 }) {
  const segs = flakeSegments();
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cover = 0, bgCover = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const nx = ((x + (sx + 0.5) / ss) / size) * 2 - 1;
          const ny = ((y + (sy + 0.5) / ss) / size) * 2 - 1;
          if (bg) {
            // cuadrado redondeado
            const qx = Math.max(Math.abs(nx) - (1 - radius), 0), qy = Math.max(Math.abs(ny) - (1 - radius), 0);
            if (Math.hypot(qx, qy) <= radius) bgCover++;
          }
          const px = nx / scale, py = ny / scale;
          if (segs.some((s) => distSeg(px, py, s) < stroke / 2)) cover++;
        }
      }
      const a = cover / (ss * ss), ba = bgCover / (ss * ss);
      const o = (y * size + x) * 4;
      if (bg) {
        // fondo degradado vertical
        const t = y / size;
        const col = bg[0].map((c, k) => Math.round(c + (bg[1][k] - c) * t));
        for (let k = 0; k < 3; k++) out[o + k] = Math.round(col[k] * (1 - a) + fg[k] * a);
        out[o + 3] = Math.round(255 * ba);
      } else {
        for (let k = 0; k < 3; k++) out[o + k] = fg[k];
        out[o + 3] = Math.round(255 * a);
      }
    }
  }
  return png(size, out);
}

mkdirSync('assets', { recursive: true });
mkdirSync('build', { recursive: true });
// macOS: imagen "template" (negra con alfa) para la barra de menús, 1x y 2x.
writeFileSync('assets/trayTemplate.png', render(18, { fg: [0, 0, 0], stroke: 0.16, ss: 6 }));
writeFileSync('assets/trayTemplate@2x.png', render(36, { fg: [0, 0, 0], stroke: 0.14, ss: 6 }));
// Windows: bandeja en azul claro.
writeFileSync('assets/tray.png', render(32, { fg: [156, 211, 255], stroke: 0.15, ss: 6 }));
// Icono de la app (electron-builder genera .icns / .ico a partir de este).
writeFileSync('build/icon.png', render(1024, {
  fg: [255, 255, 255], bg: [[38, 74, 140], [14, 26, 58]], scale: 0.62, stroke: 0.085, ss: 2,
}));
console.log('Iconos generados en assets/ y build/');
