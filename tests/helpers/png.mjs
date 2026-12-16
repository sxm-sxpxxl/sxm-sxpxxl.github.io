// Reads a PNG for the tests: RGBA, 8 bits per channel, not interlaced (the logo of SXM Tools). Anything else throws.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

export function readPng(path) {
  const b = readFileSync(path);
  SIG.forEach((v, i) => { if (b[i] !== v) throw new Error(`${path}: not a PNG`); });
  let pos = 8, W = 0, H = 0;
  const idat = [];
  while (pos < b.length) {
    const len = b.readUInt32BE(pos), type = b.toString('latin1', pos + 4, pos + 8), body = b.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      W = body.readUInt32BE(0); H = body.readUInt32BE(4);
      const [depth, color, , , interlace] = body.subarray(8, 13);
      if (depth !== 8 || color !== 6 || interlace !== 0) throw new Error(`${path}: only RGBA 8 bit, not interlaced`);
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), bpp = 4, stride = W * bpp;
  const out = new Uint8ClampedArray(W * H * bpp);
  for (let y = 0; y < H; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, row = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i];
      const a = i >= bpp ? out[row + i - bpp] : 0;
      const up = y ? out[row - stride + i] : 0;
      const c = y && i >= bpp ? out[row - stride + i - bpp] : 0;
      let v;
      if (f === 0) v = x;
      else if (f === 1) v = x + a;
      else if (f === 2) v = x + up;
      else if (f === 3) v = x + ((a + up) >> 1);
      else if (f === 4) {
        const p = a + up - c, pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
      } else throw new Error(`${path}: bad filter ${f}`);
      out[row + i] = v & 255;
    }
  }
  return { width: W, height: H, data: out };
}
