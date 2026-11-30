import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { Sim, PHASE } from '../src/engine/sim';
import { W, H, DC, DW } from '../src/engine/world';

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b: Uint8Array) => {
  let c = 0xffffffff;
  for (const v of b) c = crcTable[(c ^ v) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function dump(sim: Sim, file: string) {
  const S = 3;
  const w = W * S;
  const h = H * S;
  const rgb = new Uint8Array(w * h * 3);
  const g = sim.fs.grid;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = ((y / S) | 0) * W + ((x / S) | 0);
      const k = g.kind[c];
      const r = sim.rho[(((y / S / DC) | 0) * DW + ((x / S / DC) | 0))];
      let col = [20, 22, 30];
      if (g.walk[c]) col = k === 2 ? [50, 50, 70] : k === 4 ? [45, 40, 30] : [40, 44, 58];
      if (k === 3) col = [20, 40, 80];
      if (g.walk[c] && r > 0.2) {
        const t = Math.min(1, r / 7);
        col = [Math.round(40 + 215 * t), Math.round(150 * (1 - Math.abs(t - 0.45) * 1.6)), Math.round(120 * (1 - t))];
      }
      const o = (y * w + x) * 3;
      rgb[o] = col[0];
      rgb[o + 1] = col[1];
      rgb[o + 2] = col[2];
    }
  for (let i = 0; i < sim.n; i++) {
    if (!sim.phase[i]) continue;
    const px = Math.round(sim.x[i] * S);
    const py = Math.round(sim.y[i] * S);
    if (px < 0 || py < 0 || px >= w || py >= h) continue;
    const o = (py * w + px) * 3;
    const ph = sim.phase[i];
    const col = ph === PHASE.HELD ? [255, 190, 60] : ph === PHASE.BATH ? [120, 220, 255] : ph === PHASE.OUT ? [255, 255, 255] : [200, 255, 200];
    rgb[o] = col[0];
    rgb[o + 1] = col[1];
    rgb[o + 2] = col[2];
  }
  writeFileSync(file, png(w, h, rgb));
}

if (process.argv[1]?.endsWith('dumppng.ts')) {
  const scen = process.argv[2] ?? 'shahi-snan';
  const mins = (process.argv[3] ?? '20,35,45').split(',').map(Number);
  const out = process.argv[4] ?? '.';
  const sim = new Sim({ scenarioId: scen, seed: 7 });
  for (const m of mins) {
    sim.run(m * 60 - sim.t, 0.5);
    dump(sim, `${out}/dump-${scen}-${m}.png`);
    console.log('wrote', m);
  }
}
