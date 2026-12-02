// Procedural low-poly vertex-coloured models (trees, rocks, props, vehicles)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';

const _c = new THREE.Color();
const ni = (g) => g.index ? g.toNonIndexed() : g;
export function paint(geo, color, jitter = 0, rng = Math.random) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  geo.deleteAttribute('uv');
  const n = geo.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.set(color);
  for (let i = 0; i < n; i += 3) {
    const j = (rng() - 0.5) * jitter;
    for (let k = 0; k < 3; k++) { col[(i + k) * 3] = Math.max(0, _c.r + j); col[(i + k) * 3 + 1] = Math.max(0, _c.g + j); col[(i + k) * 3 + 2] = Math.max(0, _c.b + j * 0.6); }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}
export function xf(geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(m); return geo;
}
function jitterGeo(geo, amt, rng) {
  const p = geo.attributes.position;
  // jitter shared positions consistently
  const map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    let o = map.get(k); if (!o) map.set(k, o = [(rng() - 0.5) * amt, (rng() - 0.5) * amt, (rng() - 0.5) * amt]);
    p.setXYZ(i, p.getX(i) + o[0], p.getY(i) + o[1], p.getZ(i) + o[2]);
  }
  return geo;
}
export function merge(list) { const g = mergeGeometries(list, false); g.computeVertexNormals(); return g; }

// smooth-coloured custom mesh from positions + per-vertex colours (non-indexed triangles)
function rawGeo(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
// grass tuft: curved tapering two-sided blades, darker at the root
function grassTuft(rng, n, hMin, hMax, base, tip) {
  const pos = [], col = [], cb = new THREE.Color(base), ct = new THREE.Color(tip), c = new THREE.Color();
  const SEG = 4;
  for (let b = 0; b < n; b++) {
    const a = rng() * 6.283, h = hMin + rng() * (hMax - hMin), lean = 0.25 + rng() * 0.55, w = 0.035 + rng() * 0.02;
    const r0 = rng() * 0.12, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, tw = (rng() - 0.5) * 0.6;
    const pts = [];
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG, ww = w * (1 - t * 0.92), off = r0 + lean * h * t * t * 0.6;
      const y = h * (t - lean * t * t * 0.22), cx = dx * off, cz = dz * off;
      const qx = px * Math.cos(tw * t) + dx * Math.sin(tw * t) * 0.3, qz = pz * Math.cos(tw * t) + dz * Math.sin(tw * t) * 0.3;
      c.copy(cb).lerp(ct, Math.pow(t, 0.8));
      pts.push([cx - qx * ww, y, cz - qz * ww, cx + qx * ww, y, cz + qz * ww, c.r, c.g, c.b]);
    }
    for (let s = 0; s < SEG; s++) {
      const A = pts[s], B = pts[s + 1];
      const quad = [[A[0], A[1], A[2], A], [A[3], A[4], A[5], A], [B[3], B[4], B[5], B], [A[0], A[1], A[2], A], [B[3], B[4], B[5], B], [B[0], B[1], B[2], B]];
      for (const order of [[0, 1, 2, 3, 4, 5], [0, 2, 1, 3, 5, 4]]) for (const i of order) { const v = quad[i]; pos.push(v[0], v[1], v[2]); col.push(v[3][6], v[3][7], v[3][8]); }
    }
  }
  return rawGeo(pos, col);
}
// A-frame ridge tent: sagging canvas panels, closed back, tied-back front flaps, poles, ridge line and guy lines
function ridgeTent(rng, canvas = 0x6b7048) {
  const W = 1.4, L = 1.7, H = 1.85, NX = 8, NY = 4;
  const pos = [], col = [], cc = new THREE.Color(canvas), ci = new THREE.Color(canvas).multiplyScalar(0.55), c = new THREE.Color();
  const tri = (a, b, cA, cB, cC, cl) => { pos.push(...a, ...b, ...cA); for (let i = 0; i < 3; i++) col.push(cl.r, cl.g, cl.b); };
  const panel = (side) => {
    const P = (i, j) => { // i along length, j from ridge (0) to ground (1)
      const u = i / NX, v = j / NY, z = (u - 0.5) * 2 * L;
      const sag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.09 + Math.sin(v * Math.PI) * 0.02;
      const x = side * (W * v + 0.05 * v * v), y = H * (1 - v) - sag * 0.6;
      return [x - side * sag, Math.max(0.02, y), z];
    };
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) {
      const a = P(i, j), b = P(i + 1, j), d = P(i, j + 1), e = P(i + 1, j + 1);
      const shade = 0.92 + rng() * 0.1 - (j / NY) * 0.06; c.copy(cc).multiplyScalar(shade);
      if (side > 0) { tri(a, d, b, null, null, c); tri(b, d, e, null, null, c); tri(a, b, d, null, null, ci); tri(b, e, d, null, null, ci); }
      else { tri(a, b, d, null, null, c); tri(b, e, d, null, null, c); tri(a, d, b, null, null, ci); tri(b, d, e, null, null, ci); }
    }
  };
  panel(1); panel(-1);
  // back wall (closed) and front flaps (tied open)
  const bk = -L, fr = L, cb = new THREE.Color(canvas).multiplyScalar(0.85);
  const two = (a, b, d, cl, cin) => { tri(a, b, d, 0, 0, cl); tri(a, d, b, 0, 0, cin); };
  two([0, H, bk], [-W, 0.02, bk], [W, 0.02, bk], cb, ci);
  for (const s of [-1, 1]) { // each flap rolled back to the side, a narrow triangle
    two([0, H, fr], [s * W, 0.02, fr], [s * W * 0.72, 0.02, fr + 0.05], cb, ci);
  }
  // dark interior floor
  const fl = new THREE.Color(0x2a2a22); two([-W * 0.95, 0.03, bk], [W * 0.95, 0.03, fr], [W * 0.95, 0.03, bk], fl, fl); two([-W * 0.95, 0.03, bk], [-W * 0.95, 0.03, fr], [W * 0.95, 0.03, fr], fl, fl);
  const parts = [rawGeo(pos, col)];
  // poles, ridge line, guy lines, pegs
  const wood = 0x5a4632, rope = 0xb8ae90;
  for (const z of [bk - 0.02, fr + 0.02]) parts.push(paint(xf(new THREE.CylinderGeometry(0.025, 0.03, H + 0.25, 5), 0, (H + 0.25) / 2, z), wood, 0, rng));
  const line = (a, b, r = 0.008) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); const g = new THREE.CylinderGeometry(r, r, len, 3); g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(...a); return paint(g, rope, 0, rng); };
  for (const [z, s] of [[bk, -1], [fr, 1]]) { const top = [0, H + 0.2, z], peg = [0, 0, z + s * 1.0]; parts.push(line(top, peg)); parts.push(paint(xf(new THREE.BoxGeometry(0.04, 0.16, 0.04), ...peg), wood, 0, rng)); }
  for (const s of [-1, 1]) for (const z of [-L * 0.6, L * 0.6]) { const a = [s * W * 0.55, H * 0.45, z], peg = [s * (W + 0.55), 0, z]; parts.push(line(a, peg)); parts.push(paint(xf(new THREE.BoxGeometry(0.04, 0.14, 0.04), ...peg), wood, 0, rng)); }
  return merge(parts);
}

const cache = {};
export function model(name, lod = 0) {
  const key = name + ':' + lod;
  if (cache[key]) return cache[key];
  const rng = mulberry32(name.length * 131 + lod * 7 + 3);
  const hi = lod === 0;
  let g;
  switch (name) {
    case 'pine': {
      const parts = [paint(xf(new THREE.CylinderGeometry(0.18, 0.32, 3.2, hi ? 6 : 4), 0, 1.6, 0), 0x4a3424, 0.05, rng)];
      const layers = hi ? 4 : 3;
      for (let i = 0; i < layers; i++) {
        const r = 2.4 - i * 0.5, h = 2.6 - i * 0.25, y = 2.2 + i * 1.5;
        let c = new THREE.ConeGeometry(r, h, hi ? 8 : 5, 1); c = ni(c); if (hi) jitterGeo(c, 0.35, rng);
        parts.push(paint(xf(c, 0, y + h / 2, 0, 0, i * 0.7), i % 2 ? 0x2a4a2c : 0x26422a, 0.08, rng));
      }
      g = merge(parts); break;
    }
    case 'oak': {
      const parts = [paint(xf(new THREE.CylinderGeometry(0.22, 0.42, 3.6, hi ? 7 : 4), 0, 1.8, 0), 0x55402c, 0.05, rng)];
      if (hi) { parts.push(paint(xf(new THREE.CylinderGeometry(0.08, 0.16, 2, 4), 0.7, 3.4, 0, 0, 0, -0.8), 0x55402c, 0.05, rng)); parts.push(paint(xf(new THREE.CylinderGeometry(0.08, 0.16, 2, 4), -0.6, 3.6, 0.2, 0.3, 0, 0.8), 0x55402c, 0.05, rng)); }
      const blobs = hi ? 6 : 3;
      for (let i = 0; i < blobs; i++) {
        const a = (i / blobs) * Math.PI * 2, r = i === 0 ? 0 : 1.3;
        let s = ni(new THREE.IcosahedronGeometry(1.5 + rng() * 0.6, hi ? 1 : 0)); if (hi) jitterGeo(s, 0.4, rng);
        parts.push(paint(xf(s, Math.cos(a) * r, 4.6 + (i === 0 ? 1 : rng() * 0.8), Math.sin(a) * r, 0, 0, 0, 1, 0.8, 1), [0x3e5a2a, 0x4a6230, 0x52602c][i % 3], 0.1, rng));
      }
      g = merge(parts); break;
    }
    case 'birch': {
      const parts = [paint(xf(new THREE.CylinderGeometry(0.13, 0.2, 5, hi ? 6 : 4), 0, 2.5, 0), 0xd8d4c8, 0.12, rng)];
      for (let i = 0; i < (hi ? 4 : 2); i++) {
        let s = ni(new THREE.IcosahedronGeometry(1.0 + rng() * 0.4, hi ? 1 : 0)); if (hi) jitterGeo(s, 0.3, rng);
        parts.push(paint(xf(s, (rng() - 0.5) * 1.2, 4.8 + i * 0.6, (rng() - 0.5) * 1.2, 0, 0, 0, 1, 1.3, 1), [0x7a8a3a, 0x8a9440, 0x6a7a34][i % 3], 0.1, rng));
      }
      g = merge(parts); break;
    }
    case 'deadtree': {
      const parts = [paint(xf(new THREE.CylinderGeometry(0.14, 0.34, 5, hi ? 6 : 4), 0, 2.5, 0), 0x4a4238, 0.06, rng)];
      for (let i = 0; i < (hi ? 5 : 2); i++) parts.push(paint(xf(new THREE.CylinderGeometry(0.04, 0.1, 1.8, 4), Math.cos(i * 2.1) * 0.5, 2.6 + i * 0.5, Math.sin(i * 2.1) * 0.5, Math.sin(i * 2.1) * 0.8, 0, -Math.cos(i * 2.1) * 0.8), 0x4a4238, 0.06, rng));
      g = merge(parts); break;
    }
    case 'stump': {
      g = merge([paint(xf(new THREE.CylinderGeometry(0.3, 0.42, 0.5, 7), 0, 0.25, 0), 0x55402c, 0.05, rng), paint(xf(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 7), 0, 0.51, 0), 0xc8a878, 0.05, rng)]);
      break;
    }
    case 'rock': {
      let s = ni(new THREE.IcosahedronGeometry(1, hi ? 1 : 0)); jitterGeo(s, 0.45, rng);
      g = merge([paint(xf(s, 0, 0.4, 0, 0, 0, 0, 1.3, 0.9, 1.1), 0x7a7870, 0.12, rng)]); break;
    }
    case 'ore': {
      let s = ni(new THREE.IcosahedronGeometry(1, hi ? 1 : 0)); jitterGeo(s, 0.5, rng);
      s = paint(xf(s, 0, 0.5, 0, 0, 0, 0, 1.2, 1, 1.2), 0x5a5550, 0.1, rng);
      const col = s.attributes.color;
      for (let i = 0; i < col.count; i += 3) if (rng() < 0.35) for (let k = 0; k < 3; k++) col.setXYZ(i + k, 0.62, 0.36, 0.2);
      g = merge([s]); break;
    }
    case 'scrappile': {
      const parts = [];
      for (let i = 0; i < 7; i++) parts.push(paint(xf(new THREE.BoxGeometry(0.3 + rng() * 0.8, 0.1 + rng() * 0.3, 0.3 + rng() * 0.6), (rng() - 0.5) * 1.2, 0.15 + rng() * 0.3, (rng() - 0.5) * 1.2, rng(), rng() * 3, rng()), [0x6a5a4a, 0x8a5a3a, 0x5a5a5a, 0x7a6a3a][i % 4], 0.1, rng));
      parts.push(paint(xf(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 8), 0.5, 0.3, 0.4, Math.PI / 2, 0.4, 0), 0x7a3a2a, 0.1, rng));
      g = merge(parts); break;
    }
    case 'bush': case 'berrybush': {
      const parts = [];
      for (let i = 0; i < (hi ? 5 : 3); i++) { let s = ni(new THREE.IcosahedronGeometry(0.55 + rng() * 0.3, hi ? 1 : 0)); jitterGeo(s, 0.2, rng); parts.push(paint(xf(s, (rng() - 0.5) * 1, 0.5 + rng() * 0.3, (rng() - 0.5) * 1), name === 'berrybush' ? 0x2e4a26 : 0x3e5a2a, 0.1, rng)); }
      if (name === 'berrybush') for (let i = 0; i < 18; i++) { const a = rng() * 6.28, r = 0.6 + rng() * 0.3; parts.push(paint(xf(new THREE.IcosahedronGeometry(0.07, 0), Math.cos(a) * r, 0.4 + rng() * 0.7, Math.sin(a) * r), rng() < 0.5 ? 0x3a2a8a : 0x8a1a2a, 0, rng)); }
      g = merge(parts); break;
    }
    case 'berrydots': {
      const parts = [];
      for (let i = 0; i < 26; i++) { const a = rng() * 6.28, v = rng() * 1.3, r = 0.75 + rng() * 0.25; parts.push(paint(xf(new THREE.IcosahedronGeometry(0.06, 0), Math.cos(a) * Math.sin(v) * 0.85 * r, 0.42 + Math.cos(v) * 0.5 * r, Math.sin(a) * Math.sin(v) * 0.85 * r), rng() < 0.5 ? 0x3a2a9a : 0xb01a2a, 0, rng)); }
      g = merge(parts); break;
    }
    case 'fiberplant': g = grassTuft(rng, hi ? 26 : 12, 0.8, 1.5, 0x6a7a30, 0xe0d488); g.computeVertexNormals(); break;
    case 'mushroom': {
      const parts = [];
      for (let i = 0; i < 3; i++) { const x = (rng() - 0.5) * 0.4, z = (rng() - 0.5) * 0.4, s = 0.7 + rng() * 0.5; parts.push(paint(xf(new THREE.CylinderGeometry(0.03, 0.04, 0.18, 5), x, 0.09 * s, z, 0, 0, 0, s), 0xe8e0d0, 0, rng)); parts.push(paint(xf(new THREE.SphereGeometry(0.1, 6, 3, 0, 6.3, 0, 1.6), x, 0.17 * s, z, 0, 0, 0, s), 0xa04a2a, 0.05, rng)); }
      g = merge(parts); break;
    }
    case 'loosestone': {
      const parts = [];
      for (let i = 0; i < 3; i++) { let s = ni(new THREE.IcosahedronGeometry(0.15 + rng() * 0.1, 0)); parts.push(paint(xf(s, (rng() - 0.5) * 0.4, 0.08, (rng() - 0.5) * 0.4), 0x8a8880, 0.1, rng)); }
      g = merge(parts); break;
    }
    case 'sticks': {
      const parts = [];
      for (let i = 0; i < 4; i++) parts.push(paint(xf(new THREE.CylinderGeometry(0.03, 0.04, 1 + rng() * 0.5, 4), (rng() - 0.5) * 0.3, 0.05, (rng() - 0.5) * 0.3, Math.PI / 2, rng() * 3, 0), 0x6a4a2a, 0.05, rng));
      g = merge(parts); break;
    }
    case 'grass': {
      const parts = [];
      for (let i = 0; i < 7; i++) {
        const geo = new THREE.BufferGeometry();
        const a = rng() * 6.28, h = 0.35 + rng() * 0.45, w = 0.05, ox = (rng() - 0.5) * 0.5, oz = (rng() - 0.5) * 0.5, lean = (rng() - 0.5) * 0.3;
        const ca = Math.cos(a), sa = Math.sin(a);
        geo.setAttribute('position', new THREE.Float32BufferAttribute([ox - ca * w, 0, oz - sa * w, ox + ca * w, 0, oz + sa * w, ox + lean, h, oz + lean], 3));
        const base = new THREE.Color(0x3a4a1e), tip = new THREE.Color(i % 3 ? 0x8a9a48 : 0xa09a58);
        geo.setAttribute('color', new THREE.Float32BufferAttribute([base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b], 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
        parts.push(geo);
      }
      g = mergeGeometries(parts); break;
    }
    case 'car': case 'car_burnt': {
      const burnt = name === 'car_burnt';
      const body = burnt ? 0x6a6058 : 0xffffff;
      const parts = [
        paint(xf(new THREE.BoxGeometry(1.8, 0.6, 4.2), 0, 0.65, 0), body, 0.04, rng),
        paint(xf(new THREE.BoxGeometry(1.6, 0.55, 2.2), 0, 1.22, -0.2), body, 0.04, rng),
        paint(xf(new THREE.BoxGeometry(1.62, 0.42, 2.0), 0, 1.24, -0.2), 0x1a2228, 0.02, rng),
        paint(xf(new THREE.BoxGeometry(1.85, 0.12, 0.2), 0, 0.45, 2.1), 0x333333, 0, rng),
        paint(xf(new THREE.BoxGeometry(1.85, 0.12, 0.2), 0, 0.45, -2.1), 0x333333, 0, rng),
      ];
      for (const [x, z] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) parts.push(paint(xf(new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10), x, 0.36, z, 0, 0, Math.PI / 2), 0x151515, 0, rng));
      g = merge(parts); break;
    }
    case 'truck': {
      const parts = [
        paint(xf(new THREE.BoxGeometry(2.2, 1.2, 2.2), 0, 1.3, 2.2), 0xffffff, 0.04, rng),
        paint(xf(new THREE.BoxGeometry(2.0, 0.5, 1.0), 0, 1.75, 2.9), 0x1a2228, 0.02, rng),
        paint(xf(new THREE.BoxGeometry(2.4, 2.4, 5.2), 0, 1.9, -1.6), 0xb8b0a0, 0.06, rng),
        paint(xf(new THREE.BoxGeometry(2.3, 0.3, 7.8), 0, 0.65, 0), 0x222222, 0, rng),
      ];
      for (const [x, z] of [[-1, 2.4], [1, 2.4], [-1, -1], [1, -1], [-1, -2.6], [1, -2.6]]) parts.push(paint(xf(new THREE.CylinderGeometry(0.48, 0.48, 0.35, 10), x, 0.48, z, 0, 0, Math.PI / 2), 0x151515, 0, rng));
      g = merge(parts); break;
    }
    case 'barrel': g = merge([paint(xf(new THREE.CylinderGeometry(0.32, 0.32, 0.9, 10), 0, 0.45, 0), 0x6a3a22, 0.12, rng), paint(xf(new THREE.TorusGeometry(0.32, 0.025, 4, 12), 0, 0.7, 0, Math.PI / 2), 0x3a2a1a, 0, rng), paint(xf(new THREE.TorusGeometry(0.32, 0.025, 4, 12), 0, 0.2, 0, Math.PI / 2), 0x3a2a1a, 0, rng)]); break;
    case 'crate': g = merge([paint(xf(new THREE.BoxGeometry(0.9, 0.7, 0.7), 0, 0.35, 0), 0x8a6a40, 0.1, rng), paint(xf(new THREE.BoxGeometry(0.92, 0.08, 0.72), 0, 0.68, 0), 0x6a4a2a, 0, rng), paint(xf(new THREE.BoxGeometry(0.08, 0.72, 0.72), 0.42, 0.35, 0), 0x6a4a2a, 0, rng), paint(xf(new THREE.BoxGeometry(0.08, 0.72, 0.72), -0.42, 0.35, 0), 0x6a4a2a, 0, rng)]); break;
    case 'milcrate': g = merge([paint(xf(new THREE.BoxGeometry(1.1, 0.6, 0.6), 0, 0.3, 0), 0x3a4a2a, 0.06, rng), paint(xf(new THREE.BoxGeometry(1.12, 0.06, 0.62), 0, 0.6, 0), 0x2a3420, 0, rng), paint(xf(new THREE.BoxGeometry(0.2, 0.1, 0.62), 0, 0.45, 0), 0xb0a040, 0, rng)]); break;
    case 'cabinet': g = merge([paint(xf(new THREE.BoxGeometry(1.0, 1.0, 0.5), 0, 0.5, 0), 0x7a5a3a, 0.05, rng), paint(xf(new THREE.BoxGeometry(0.02, 0.8, 0.02), 0, 0.55, 0.26), 0x333333, 0, rng), paint(xf(new THREE.BoxGeometry(0.9, 0.02, 0.02), 0, 0.85, 0.26), 0x3a2a1a, 0, rng)]); break;
    case 'fridge': g = merge([paint(xf(new THREE.BoxGeometry(0.8, 1.8, 0.7), 0, 0.9, 0), 0xd8d4c8, 0.04, rng), paint(xf(new THREE.BoxGeometry(0.05, 0.5, 0.05), 0.3, 1.2, 0.37), 0x888888, 0, rng), paint(xf(new THREE.BoxGeometry(0.8, 0.02, 0.02), 0, 1.25, 0.36), 0x777777, 0, rng)]); break;
    case 'toolbox': g = merge([paint(xf(new THREE.BoxGeometry(0.7, 0.35, 0.35), 0, 0.18, 0), 0xa02a1a, 0.05, rng), paint(xf(new THREE.BoxGeometry(0.4, 0.08, 0.06), 0, 0.42, 0), 0x222222, 0, rng)]); break;
    case 'medcab': g = merge([paint(xf(new THREE.BoxGeometry(0.9, 1.6, 0.45), 0, 0.8, 0), 0xe8e8e8, 0.03, rng), paint(xf(new THREE.BoxGeometry(0.3, 0.08, 0.02), 0, 1.3, 0.23), 0xc02020, 0, rng), paint(xf(new THREE.BoxGeometry(0.08, 0.3, 0.02), 0, 1.3, 0.23), 0xc02020, 0, rng)]); break;
    case 'bed_old': g = merge([paint(xf(new THREE.BoxGeometry(1.2, 0.35, 2.0), 0, 0.25, 0), 0x5a4a3a, 0.05, rng), paint(xf(new THREE.BoxGeometry(1.1, 0.18, 1.9), 0, 0.5, 0), 0x8a8a9a, 0.08, rng), paint(xf(new THREE.BoxGeometry(0.8, 0.12, 0.4), 0, 0.64, -0.7), 0xc8c0b0, 0.05, rng)]); break;
    case 'table': { const p = [paint(xf(new THREE.BoxGeometry(1.4, 0.06, 0.9), 0, 0.75, 0), 0x6a4a30, 0.05, rng)]; for (const [x, z] of [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]]) p.push(paint(xf(new THREE.BoxGeometry(0.06, 0.75, 0.06), x, 0.375, z), 0x5a3a20, 0, rng)); g = merge(p); break; }
    case 'chair': g = merge([paint(xf(new THREE.BoxGeometry(0.45, 0.05, 0.45), 0, 0.45, 0), 0x6a4a30, 0.05, rng), paint(xf(new THREE.BoxGeometry(0.45, 0.5, 0.05), 0, 0.7, -0.2), 0x6a4a30, 0.05, rng), ...[[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([x, z]) => paint(xf(new THREE.BoxGeometry(0.04, 0.45, 0.04), x, 0.225, z), 0x5a3a20, 0, rng))]); break;
    case 'couch': g = merge([paint(xf(new THREE.BoxGeometry(2, 0.45, 0.9), 0, 0.25, 0), 0x5a3a3a, 0.08, rng), paint(xf(new THREE.BoxGeometry(2, 0.6, 0.2), 0, 0.6, -0.35), 0x5a3a3a, 0.08, rng), paint(xf(new THREE.BoxGeometry(0.2, 0.35, 0.9), -0.9, 0.55, 0), 0x4a2a2a, 0.08, rng), paint(xf(new THREE.BoxGeometry(0.2, 0.35, 0.9), 0.9, 0.55, 0), 0x4a2a2a, 0.08, rng)]); break;
    case 'shelf': { const p = [paint(xf(new THREE.BoxGeometry(1.2, 1.8, 0.05), 0, 0.9, -0.2), 0x5a4030, 0, rng)]; for (let i = 0; i < 4; i++) p.push(paint(xf(new THREE.BoxGeometry(1.2, 0.04, 0.4), 0, 0.2 + i * 0.5, 0), 0x6a4a30, 0.05, rng)); for (let i = 0; i < 8; i++) p.push(paint(xf(new THREE.BoxGeometry(0.15, 0.25, 0.15), -0.5 + rng(), 0.35 + Math.floor(rng() * 3) * 0.5, (rng() - 0.5) * 0.2), [0xa03030, 0x3060a0, 0xc0a040, 0x40a050][i % 4], 0.1, rng)); g = merge(p); break; }
    case 'tent': g = ridgeTent(rng); break;
    case 'palisadelog': {
      let c = ni(new THREE.CylinderGeometry(0.27, 0.3, 3.0, 9, 3)); jitterGeo(c, 0.04, rng);
      const parts = [paint(xf(c, 0, 1.5, 0), 0x5e4630, 0.07, rng)];
      let t = ni(new THREE.ConeGeometry(0.27, 0.55, 9)); parts.push(paint(xf(t, 0, 3.27, 0), 0x9a7a52, 0.06, rng));
      parts.push(paint(xf(new THREE.TorusGeometry(0.29, 0.025, 4, 10), 0, 2.2, 0, Math.PI / 2), 0x8a7e62, 0, rng));
      g = merge(parts); break;
    }
    case 'powerpole': g = merge([paint(xf(new THREE.CylinderGeometry(0.12, 0.16, 8, 6), 0, 4, 0), 0x4a3a2a, 0.04, rng), paint(xf(new THREE.BoxGeometry(2.2, 0.12, 0.12), 0, 7.4, 0), 0x4a3a2a, 0, rng)]); break;
    case 'barrier': g = merge([paint(xf(new THREE.BoxGeometry(2.5, 0.9, 0.5), 0, 0.45, 0), 0xa8a49a, 0.05, rng), paint(xf(new THREE.BoxGeometry(2.6, 0.12, 0.52), 0, 0.85, 0), 0xb04030, 0, rng)]); break;
    case 'sandbags': { const p = []; for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) p.push(paint(xf(new THREE.CapsuleGeometry(0.18, 0.4, 2, 6), -0.75 + i * 0.5 + (r % 2) * 0.25, 0.18 + r * 0.3, 0, 0, 0, Math.PI / 2), 0x8a7a5a, 0.08, rng)); g = merge(p); break; }
    case 'tire': g = merge([paint(new THREE.TorusGeometry(0.35, 0.14, 6, 12), 0x1a1a1a, 0.04, rng)]); break;
    default: g = merge([paint(new THREE.BoxGeometry(1, 1, 1), 0xff00ff, 0, rng)]);
  }
  g.computeBoundingSphere();
  cache[key] = g;
  return g;
}
