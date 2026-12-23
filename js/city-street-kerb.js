// Kerb stones, raised pavements, planting strips and gutters, built along the traced carriageway edge.
import { Buf } from './city-util.js';

export const LAYOUT = { position: 3, normal: 3, color: 3, uv: 2, aRibbon: 3 };
const UP = [0, 1, 0], WHITE = [1, 1, 1];
const QUADS = [0, 1, 2], QUADS_OPEN = [0, 1, 2, 4]; // column strips: face, arris, pavement, (soil slope)

/** Raised kerb + pavement, tiled for culling. */
export function kerbGeometry(field, tile) {
  const map = new Map(), make = () => new Buf(LAYOUT);
  for (const line of field.lines) {
    let buf = null, prev = -1, run = 0;
    line.forEach((c, i) => {
      if (!buf || run > 24) { // hand over to the tile we are in now, repeating the shared column
        buf = tile(map, c.x, c.z, make); run = 0;
        prev = i ? column(buf, line[i - 1]) : -1;
      }
      const at = column(buf, c);
      if (prev >= 0) for (const k of c.capped && line[i - 1].capped ? QUADS : QUADS_OPEN) {
        const a = prev + k, b = at + k;
        buf.tri(a, a + 1, b); buf.tri(a + 1, b + 1, b);
      }
      prev = at; run++;
    });
  }
  return map;
}

/** Six vertices from the gutter to the soil behind the pavement. */
function column(buf, c) {
  const rib = [c.w, c.rank, c.drop], face = [-c.nx, 0.25, -c.nz], h = c.h, B = Math.min(0.025, h * 0.4);
  const p = (o, y, n, v) => buf.v([c.x + c.nx * o, y, c.z + c.nz * o], n, WHITE, [c.s, v], rib);
  const i = p(0, -0.02, face, -h);
  p(0.008, h - B, face, -B);
  p(0.008 + B, h, UP, 0.02);
  p(c.w, h, UP, c.w);
  p(c.w, h, UP, c.w + 0.05);
  p(c.w + (c.capped ? 0.02 : 0.32), c.capped ? h : -0.03, UP, c.w + 0.35);
  return i;
}

/** Flat strip just inside the carriageway for drifted dust, the shadow line under the kerb and the yellow edge line. */
export function gutterGeometry(field) {
  const buf = new Buf(LAYOUT), W = 1.1;
  for (const line of field.lines) line.forEach((c, i) => {
    const rib = [0, c.rank, c.drop];
    const k = buf.v([c.x + c.nx * 0.03, 0, c.z + c.nz * 0.03], UP, WHITE, [c.s, -0.03], rib);
    buf.v([c.x - c.nx * W, 0, c.z - c.nz * W], UP, WHITE, [c.s, W], rib);
    if (i) { buf.tri(k - 2, k, k - 1); buf.tri(k, k + 1, k - 1); }
  });
  return buf;
}

/**
 * Planted strip behind the pavement of main roads and in their medians, like the watered verges of
 * the real district. Only where the map says nothing else is there. Marks columns with `verge` width.
 */
export function vergeStrips(field, surfaces, collider, buf, kind) {
  for (const line of field.lines) {
    for (const c of line) {
      c.verge = 0;
      if (c.rank >= 4 || (c.rank === 3 && c.median)) {
        let v = Math.min(c.median ? c.room + 0.1 : Math.min(c.room, c.w + 3.4), 11) - c.w - 0.1;
        for (let o = 0.8; v > 0.7 && o <= v; o += 0.9) {
          const x = c.x + c.nx * (c.w + o), z = c.z + c.nz * (c.w + o);
          if (surfaces.areaAt(x, z) !== null || collider.blocked(x, z, 0.7)) { v = o - 0.9; break; }
        }
        if (v > 0.7 && c.drop < 0.02) c.verge = v;
      }
    }
    // Second pass, now that every width is known: soft edge behind, and soft ends to each run.
    for (let i = 1; i < line.length; i++) {
      const p = line[i - 1], c = line[i];
      if (!(p.verge > 0 && c.verge > 0)) continue;
      const put = (q, end) => {
        const at = (o, e) => buf.v([q.x + q.nx * (q.w + 0.1 + o), 0, q.z + q.nz * (q.w + 0.1 + o)], UP, WHITE, [0, 0], [kind, e, 0]);
        const k = at(0, end); at(q.verge * 0.6, end); at(q.verge, q.median ? end : 1); return k;
      };
      const k = put(p, line[i - 2]?.verge > 0 ? 0 : 1), m = put(c, line[i + 1]?.verge > 0 ? 0 : 1);
      for (let j = 0; j < 2; j++) { buf.tri(k + j, k + j + 1, m + j); buf.tri(k + j + 1, m + j + 1, m + j); }
    }
  }
}
