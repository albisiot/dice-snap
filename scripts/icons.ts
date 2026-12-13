// Disegna le icone dell'app (il dado d'oro di favicon.svg) in PNG, senza
// dipendenze: rasterizzazione con sovracampionamento e codifica PNG a mano.
// Uso: npm run icons  → scrive i file in public/.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

type RGBA = [number, number, number, number];
const GOLD: RGBA = [0xe9, 0xb4, 0x4c, 255];
const PIP: RGBA = [0x1a, 0x14, 0x06, 255];
const CLEAR: RGBA = [0, 0, 0, 0];
// Coordinate sulla griglia 64×64 di favicon.svg.
const PIPS = [[20, 20], [44, 20], [32, 32], [20, 44], [44, 44]];
const PIP_R = 5;

function inRoundRect(x: number, y: number, x0: number, y0: number, x1: number, y1: number, r: number) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** full: sfondo d'oro a tutto quadrato (icone «maskable» e Apple, che
 *  arrotondano da sé); altrimenti il quadrato arrotondato su trasparente. */
function render(size: number, full: boolean): Buffer {
  const SS = 4;
  const k = 64 / size;
  const rows: Buffer[] = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4); // byte di filtro 0 + RGBA
    for (let px = 0; px < size; px++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = (px + (sx + 0.5) / SS) * k;
        const y = (py + (sy + 0.5) / SS) * k;
        let col = CLEAR;
        if (full || inRoundRect(x, y, 6, 6, 58, 58, 12)) col = GOLD;
        if (col !== CLEAR && PIPS.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= PIP_R * PIP_R)) col = PIP;
        const a = col[3] / 255;
        acc[0] += col[0] * a; acc[1] += col[1] * a; acc[2] += col[2] * a; acc[3] += a;
      }
      const n = SS * SS;
      const alpha = acc[3] / n;
      const o = 1 + px * 4;
      row[o] = alpha ? Math.round(acc[0] / acc[3]) : 0;
      row[o + 1] = alpha ? Math.round(acc[1] / acc[3]) : 0;
      row[o + 2] = alpha ? Math.round(acc[2] / acc[3]) : 0;
      row[o + 3] = Math.round(alpha * 255);
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Buffer) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w: number, h: number, raw: Buffer) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit per canale
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out: [string, number, boolean][] = [
  ['public/icon-192.png', 192, false],
  ['public/icon-512.png', 512, false],
  ['public/icon-maskable-512.png', 512, true],
  ['public/apple-touch-icon.png', 180, true],
];
for (const [file, size, full] of out) {
  writeFileSync(file, render(size, full));
  console.log(`${file} (${size}×${size})`);
}
