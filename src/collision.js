// Lightweight collision world: oriented boxes (rotation about Y) in a spatial hash + terrain.
import { terrainHeight } from './worldgen.js';

const CELL = 8;
const grid = new Map();
const key = (i, j) => i * 73856093 ^ j * 19349663;
let stamp = 1;

export function makeBox(x, y0, z, hx, hz, y1, rot = 0, opts = {}) {
  return Object.assign({ x, z, hx, hz, y0, y1, rot, cos: Math.cos(rot), sin: Math.sin(rot), enabled: true, cells: null, _s: 0 }, opts);
}
export function addCollider(c) {
  const r = Math.hypot(c.hx, c.hz);
  c.cells = [];
  for (let i = Math.floor((c.x - r) / CELL); i <= Math.floor((c.x + r) / CELL); i++)
    for (let j = Math.floor((c.z - r) / CELL); j <= Math.floor((c.z + r) / CELL); j++) {
      const k = key(i, j); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(c); c.cells.push(k);
    }
  return c;
}
export function removeCollider(c) {
  if (!c.cells) return;
  for (const k of c.cells) { const l = grid.get(k); if (l) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); if (!l.length) grid.delete(k); } }
  c.cells = null;
}
export function query(x, z, r, out = []) {
  out.length = 0; stamp++;
  for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
    for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const l = grid.get(key(i, j)); if (!l) continue;
      for (const c of l) if (c._s !== stamp && c.enabled) { c._s = stamp; out.push(c); }
    }
  return out;
}
function toLocal(c, x, z) {
  const dx = x - c.x, dz = z - c.z;
  return [dx * c.cos - dz * c.sin, dx * c.sin + dz * c.cos];
}
const tmp = [];
// returns ground height under a circle (terrain or box tops within step reach)
export function groundAt(x, y, z, r = 0.3, step = 0.55) {
  let g = terrainHeight(x, z);
  query(x, z, r + 1, tmp);
  for (const c of tmp) {
    if (c.noStand) continue;
    if (!c.ramp && c.y1 > y + step) continue;
    if (c.ramp && c.y0 > y + step) continue;
    const [lx, lz] = toLocal(c, x, z);
    if (Math.abs(lx) <= c.hx + r * 0.5 && Math.abs(lz) <= c.hz + r * 0.5) {
      let top = c.y1;
      if (c.ramp) { // ramp rises along local +z
        const t = Math.min(1, Math.max(0, (lz + c.hz) / (2 * c.hz)));
        top = c.y0 + (c.y1 - c.y0) * t;
        if (top > y + step) continue;
      }
      if (top > g) g = top;
    }
  }
  return g;
}
// push a cylinder (feet at y, height h) out of boxes. Mutates pos (THREE.Vector3-like). returns true if collided
export function resolve(pos, r = 0.35, h = 1.8, step = 0.55) {
  query(pos.x, pos.z, r + 2, tmp);
  let hit = false;
  for (let iter = 0; iter < 2; iter++) {
    for (const c of tmp) {
      if (c.ramp) continue;
      if (c.y1 <= pos.y + step || c.y0 >= pos.y + h) continue;
      const [lx, lz] = toLocal(c, pos.x, pos.z);
      const cx = Math.max(-c.hx, Math.min(c.hx, lx)), cz = Math.max(-c.hz, Math.min(c.hz, lz));
      let dx = lx - cx, dz = lz - cz;
      let d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let px, pz;
      if (d2 < 1e-8) { // center inside: push out along smallest axis
        const ox = c.hx - Math.abs(lx), oz = c.hz - Math.abs(lz);
        if (ox < oz) { px = Math.sign(lx || 1) * (ox + r); pz = 0; } else { px = 0; pz = Math.sign(lz || 1) * (oz + r); }
      } else {
        const d = Math.sqrt(d2), push = r - d;
        px = dx / d * push; pz = dz / d * push;
      }
      // local -> world (inverse rotation)
      pos.x += px * c.cos + pz * c.sin;
      pos.z += -px * c.sin + pz * c.cos;
      hit = true;
      if (c.onTouch) c.onTouch(c);
    }
  }
  return hit;
}
export function pointBlocked(x, y, z, pad = 0) {
  if (y < terrainHeight(x, z) + 0.15) return true;
  query(x, z, 1 + pad, tmp);
  for (const c of tmp) {
    if (c.noCam) continue;
    if (y < c.y0 - pad || y > c.y1 + pad) continue;
    const [lx, lz] = toLocal(c, x, z);
    if (Math.abs(lx) <= c.hx + pad && Math.abs(lz) <= c.hz + pad) return c;
  }
  return false;
}
// march a ray; returns distance to first blocking hit or maxD
export function raycast(ox, oy, oz, dx, dy, dz, maxD, stepLen = 0.2, pad = 0) {
  for (let t = stepLen; t <= maxD; t += stepLen) {
    if (pointBlocked(ox + dx * t, oy + dy * t, oz + dz * t, pad)) return t;
  }
  return maxD;
}
// does oriented box overlap any collider (for building placement)
export function boxOverlaps(x, y0, z, hx, hz, y1, rot, ignore) {
  const c = Math.cos(rot), s = Math.sin(rot);
  query(x, z, Math.hypot(hx, hz) + 1, tmp);
  for (const o of tmp) {
    if (ignore && ignore(o)) continue;
    if (o.y1 <= y0 || o.y0 >= y1) continue;
    if (obbOverlap2D(x, z, hx, hz, c, s, o)) return o;
  }
  return null;
}
function obbOverlap2D(ax, az, ahx, ahz, ac, as, o) {
  // separating axis test on 4 axes
  const A = [[ac, -as], [as, ac]];
  const B = [[o.cos, -o.sin], [o.sin, o.cos]];
  const dx = o.x - ax, dz = o.z - az;
  const axes = [A[0], A[1], B[0], B[1]];
  for (const ax2 of axes) {
    const proj = (u, hx, hz) => Math.abs(u[0][0] * ax2[0] + u[0][1] * ax2[1]) * hx + Math.abs(u[1][0] * ax2[0] + u[1][1] * ax2[1]) * hz;
    const ra = proj(A, ahx, ahz), rb = proj(B, o.hx, o.hz);
    const d = Math.abs(dx * ax2[0] + dz * ax2[1]);
    if (d > ra + rb) return false;
  }
  return true;
}
