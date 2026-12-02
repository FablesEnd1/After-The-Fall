// Wildlife: one continuous skinned mesh per animal on a real skeleton (spine, neck, head, tail and
// three-segment legs), lofted from per-species cross-sections so bodies taper naturally, legs grow out of
// the torso and heads have shaped skulls and muzzles. Legs are driven by two-bone IK with planted feet
// and proper gait timing (walk, trot, gallop, hop), so hooves and paws don't slide on the ground.
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const C = (h) => new THREE.Color(h);

// ---------------- species ----------------
// torso rings: [z, halfWidth, top, bottom]; neck: [[x,y,z, halfWidth, halfHeight] ...];
// head rings in head space (z forward): [z, rx, ry, yOff]; legs: lengths [upper, middle, lower], radii, joint, plant lean
const SP = {
  deer: {
    hipH: 0.86, shH: 0.9, hipZ: -0.36, shZ: 0.34, sq: 2.3,
    torso: [[-0.53, 0.05, 0.93, 0.84], [-0.47, 0.115, 0.99, 0.72], [-0.36, 0.145, 1.01, 0.63], [-0.16, 0.148, 0.99, 0.59], [0.05, 0.152, 0.99, 0.56], [0.24, 0.145, 1.02, 0.57], [0.37, 0.125, 1.03, 0.62], [0.45, 0.085, 1.01, 0.72], [0.49, 0.04, 0.98, 0.8]],
    neck: [[0, 0.97, 0.36, 0.075, 0.11], [0, 1.1, 0.45, 0.06, 0.085], [0, 1.24, 0.52, 0.05, 0.068], [0, 1.37, 0.57, 0.046, 0.06]],
    head: [[-0.05, 0.035, 0.04, 0.0], [-0.02, 0.055, 0.06, 0.005], [0.04, 0.058, 0.064, 0.0], [0.1, 0.045, 0.05, -0.02], [0.16, 0.034, 0.038, -0.035], [0.21, 0.027, 0.03, -0.045], [0.235, 0.018, 0.02, -0.05]],
    headPitch: 0.62,
    hind: { len: [0.34, 0.36, 0.3], r: [0.1, 0.075, 0.045, 0.034, 0.028, 0.019, 0.021], x: 0.075, lean: 0.22, footZ: -0.05 },
    front: { len: [0.27, 0.33, 0.25], r: [0.085, 0.065, 0.04, 0.032, 0.027, 0.018, 0.02], x: 0.08, lean: -0.04, footZ: 0.02 },
    hoof: 'hoof', hoofH: 0.035, tail: { y: 0.94, z: -0.52, len: 0.13, r: 0.035, ang: 0.35, under: 0xf4efe6 },
    col: { back: 0x8a6440, belly: 0xefe6d6, leg: 0x7a5a3c, muzzle: 0x3a2a20, throat: 0xefe6d6, nose: 0x161210 },
    ears: { w: 0.036, h: 0.1, at: [0.042, 0.06, -0.005], tilt: 0.8, pointed: true }, eye: 0.012, eyeAt: [0.05, 0.03, 0.06], antlers: true,
    stride: { walk: 0.42, trot: 0.6, run: 0.8 }, gaits: ['walk', 'run'], walkMax: 2.2,
  },
  wolf: {
    hipH: 0.54, shH: 0.6, hipZ: -0.3, shZ: 0.27, sq: 2.2,
    torso: [[-0.43, 0.045, 0.6, 0.52], [-0.38, 0.09, 0.64, 0.45], [-0.27, 0.105, 0.65, 0.41], [-0.08, 0.105, 0.64, 0.39], [0.1, 0.12, 0.68, 0.35], [0.25, 0.125, 0.7, 0.33], [0.35, 0.11, 0.7, 0.37], [0.42, 0.075, 0.68, 0.46], [0.46, 0.04, 0.66, 0.53]],
    neck: [[0, 0.66, 0.32, 0.09, 0.11], [0, 0.71, 0.4, 0.082, 0.095], [0, 0.76, 0.46, 0.07, 0.075], [0, 0.8, 0.5, 0.062, 0.064]],
    head: [[-0.05, 0.045, 0.045, 0.01], [-0.02, 0.07, 0.065, 0.01], [0.04, 0.072, 0.064, 0.0], [0.09, 0.05, 0.045, -0.015], [0.14, 0.036, 0.034, -0.025], [0.19, 0.028, 0.026, -0.03], [0.215, 0.02, 0.018, -0.032]],
    headPitch: 0.12,
    hind: { len: [0.22, 0.24, 0.16], r: [0.085, 0.065, 0.04, 0.03, 0.024, 0.018, 0.022], x: 0.065, lean: 0.38, footZ: -0.06 },
    front: { len: [0.2, 0.25, 0.13], r: [0.075, 0.055, 0.035, 0.028, 0.023, 0.018, 0.022], x: 0.07, lean: -0.12, footZ: 0.03 },
    hoof: 'paw', hoofH: 0.022, tail: { y: 0.6, z: -0.42, len: 0.42, r: 0.05, ang: 1.05, bushy: true },
    col: { back: 0x8a8478, belly: 0xe2dccf, leg: 0xb4ac9e, muzzle: 0xe0d8ca, throat: 0xe6e0d4, nose: 0x101010, saddle: 0x4c4842 },
    ears: { w: 0.03, h: 0.07, at: [0.04, 0.06, -0.01], tilt: 0.2, pointed: true }, eye: 0.011, eyeAt: [0.045, 0.028, 0.05], eyeCol: 0xc89a20,
    stride: { walk: 0.32, trot: 0.46, run: 0.6 }, gaits: ['walk', 'trot', 'run'], walkMax: 1.8, trotMax: 3.8,
  },
  boar: {
    hipH: 0.45, shH: 0.5, hipZ: -0.3, shZ: 0.28, sq: 2.6,
    torso: [[-0.45, 0.06, 0.5, 0.41], [-0.39, 0.14, 0.56, 0.31], [-0.26, 0.17, 0.6, 0.26], [-0.06, 0.18, 0.64, 0.24], [0.14, 0.19, 0.7, 0.24], [0.29, 0.175, 0.73, 0.27], [0.4, 0.14, 0.71, 0.32], [0.47, 0.1, 0.67, 0.41], [0.5, 0.06, 0.64, 0.48]],
    neck: [[0, 0.62, 0.42, 0.13, 0.15], [0, 0.6, 0.48, 0.12, 0.135], [0, 0.58, 0.53, 0.105, 0.12], [0, 0.57, 0.56, 0.095, 0.11]],
    head: [[-0.06, 0.07, 0.08, 0.02], [-0.02, 0.1, 0.11, 0.01], [0.05, 0.095, 0.1, -0.01], [0.12, 0.072, 0.07, -0.04], [0.19, 0.055, 0.05, -0.065], [0.25, 0.046, 0.042, -0.08], [0.27, 0.042, 0.038, -0.083]],
    headPitch: 0.38,
    hind: { len: [0.16, 0.17, 0.11], r: [0.11, 0.08, 0.045, 0.033, 0.027, 0.02, 0.022], x: 0.1, lean: 0.18, footZ: -0.03 },
    front: { len: [0.15, 0.18, 0.1], r: [0.1, 0.075, 0.042, 0.032, 0.027, 0.02, 0.022], x: 0.105, lean: -0.05, footZ: 0.02 },
    hoof: 'hoof', hoofH: 0.03, tail: { y: 0.5, z: -0.44, len: 0.16, r: 0.014, ang: 1.2 },
    col: { back: 0x4a3b2e, belly: 0x5c4a3a, leg: 0x332820, muzzle: 0x3a2e26, throat: 0x5c4a3a, nose: 0x5a3e3a, ridge: 0x2a2018 },
    ears: { w: 0.035, h: 0.06, at: [0.06, 0.08, -0.01], tilt: 0.55, pointed: true }, eye: 0.01, eyeAt: [0.07, 0.03, 0.05], tusks: true, snout: true,
    stride: { walk: 0.26, trot: 0.34, run: 0.44 }, gaits: ['walk', 'trot', 'run'], walkMax: 1.4, trotMax: 3.2,
  },
  bear: {
    hipH: 0.7, shH: 0.78, hipZ: -0.4, shZ: 0.37, sq: 2.1,
    torso: [[-0.63, 0.09, 0.78, 0.62], [-0.56, 0.23, 0.9, 0.44], [-0.41, 0.285, 0.95, 0.37], [-0.16, 0.295, 0.97, 0.35], [0.1, 0.3, 1.0, 0.37], [0.29, 0.285, 1.07, 0.41], [0.44, 0.24, 1.05, 0.48], [0.54, 0.17, 0.99, 0.57], [0.6, 0.09, 0.94, 0.66]],
    neck: [[0, 0.93, 0.5, 0.17, 0.2], [0, 0.9, 0.6, 0.15, 0.17], [0, 0.87, 0.68, 0.13, 0.145], [0, 0.85, 0.73, 0.12, 0.13]],
    head: [[-0.08, 0.09, 0.09, 0.02], [-0.03, 0.14, 0.13, 0.02], [0.05, 0.145, 0.13, 0.0], [0.12, 0.1, 0.09, -0.035], [0.19, 0.068, 0.062, -0.055], [0.25, 0.054, 0.048, -0.066], [0.28, 0.044, 0.04, -0.07]],
    headPitch: 0.22,
    hind: { len: [0.3, 0.28, 0.15], r: [0.19, 0.14, 0.09, 0.075, 0.065, 0.06, 0.07], x: 0.17, lean: 1.05, footZ: 0.0 },
    front: { len: [0.31, 0.3, 0.11], r: [0.17, 0.13, 0.095, 0.08, 0.07, 0.065, 0.075], x: 0.17, lean: 0.35, footZ: 0.05 },
    hoof: 'bearpaw', hoofH: 0.03, tail: { y: 0.8, z: -0.62, len: 0.08, r: 0.04, ang: 0.8 },
    col: { back: 0x4e3524, belly: 0x3e2a1c, leg: 0x34241a, muzzle: 0x9a7856, throat: 0x4a3222, nose: 0x141010 },
    ears: { w: 0.05, h: 0.05, at: [0.09, 0.1, -0.02], tilt: 0.5, round: true }, eye: 0.012, eyeAt: [0.075, 0.04, 0.09],
    stride: { walk: 0.42, trot: 0.56, run: 0.74 }, gaits: ['walk', 'trot', 'run'], walkMax: 1.6, trotMax: 3.4,
  },
  rabbit: {
    hipH: 0.105, shH: 0.085, hipZ: -0.055, shZ: 0.06, sq: 2.0,
    torso: [[-0.14, 0.03, 0.16, 0.09], [-0.115, 0.07, 0.2, 0.045], [-0.07, 0.083, 0.215, 0.035], [-0.01, 0.08, 0.205, 0.035], [0.04, 0.07, 0.185, 0.04], [0.08, 0.055, 0.165, 0.05], [0.11, 0.035, 0.15, 0.075], [0.125, 0.015, 0.14, 0.1]],
    neck: [[0, 0.15, 0.08, 0.04, 0.042], [0, 0.165, 0.1, 0.036, 0.037], [0, 0.18, 0.115, 0.034, 0.034], [0, 0.19, 0.122, 0.033, 0.033]],
    head: [[-0.03, 0.026, 0.028, 0.005], [-0.01, 0.04, 0.04, 0.003], [0.02, 0.04, 0.038, 0.0], [0.045, 0.03, 0.028, -0.008], [0.062, 0.02, 0.019, -0.013], [0.07, 0.012, 0.012, -0.015]],
    headPitch: 0.3,
    hind: { len: [0.055, 0.06, 0.075], r: [0.05, 0.04, 0.022, 0.016, 0.014, 0.012, 0.014], x: 0.045, lean: 1.35, footZ: 0.04 },
    front: { len: [0.035, 0.045, 0.025], r: [0.025, 0.018, 0.012, 0.01, 0.009, 0.008, 0.009], x: 0.03, lean: 0.15, footZ: 0.02 },
    hoof: 'none', hoofH: 0.006, tail: { y: 0.15, z: -0.14, len: 0.03, r: 0.025, ang: 0.4, puff: 0xf2ede4 },
    col: { back: 0x8a7860, belly: 0xece4d4, leg: 0x9a8a72, muzzle: 0xc8b8a0, throat: 0xece4d4, nose: 0x7a5a50 },
    ears: { w: 0.016, h: 0.085, at: [0.016, 0.03, -0.01], tilt: 0.12, long: true }, eye: 0.009, eyeAt: [0.032, 0.012, 0.02],
    stride: { walk: 0.08, trot: 0.12, run: 0.2 }, gaits: ['hop'], walkMax: 9,
  },
};

// ---------------- geometry: lofted skinned tubes ----------------
const BONES = ['body', 'rump', 'chest', 'neck1', 'neck2', 'head', 'tail1', 'tail2'];
const LEGS = ['HL', 'HR', 'FL', 'FR'];
LEGS.forEach(l => BONES.push(l + '0', l + '1', l + '2'));
const BI = Object.fromEntries(BONES.map((b, i) => [b, i]));

// rings: { c: Vector3, rx, ry, w: {bone: weight}, col: fn(v) or Color }, tangents from neighbours
function loft(out, rings, seg, { capStart = false, capEnd = false, sq = 2 } = {}) {
  const base = out.pos.length / 3, n = rings.length;
  const T = rings.map((r, i) => { const a = rings[Math.max(0, i - 1)].c, b = rings[Math.min(n - 1, i + 1)].c; return b.clone().sub(a).normalize(); });
  let vlen = 0;
  for (let i = 0; i < n; i++) {
    const r = rings[i], t = r.t || T[i];
    const ref = Math.abs(t.y) > 0.9 ? V(0, 0, 1) : V(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(ref, t).normalize(), u = new THREE.Vector3().crossVectors(t, s).normalize();
    if (i > 0) vlen += r.c.distanceTo(rings[i - 1].c);
    const ws = Object.entries(r.w).sort((a, b) => b[1] - a[1]).slice(0, 4);
    for (let j = 0; j <= seg; j++) {
      const th = j / seg * Math.PI * 2, ct = Math.cos(th), st = Math.sin(th);
      const e = 2 / sq, px = Math.sign(ct) * Math.pow(Math.abs(ct), e), py = Math.sign(st) * Math.pow(Math.abs(st), e);
      const p = r.c.clone().addScaledVector(s, px * r.rx).addScaledVector(u, py * r.ry);
      out.pos.push(p.x, p.y, p.z);
      out.uv.push(j / seg * 2, vlen * 4);
      const col = typeof r.col === 'function' ? r.col(st, ct) : r.col;
      out.col.push(col.r, col.g, col.b);
      const idx = [0, 0, 0, 0], wt = [0, 0, 0, 0]; let tot = 0;
      ws.forEach(([b, w], k) => { idx[k] = BI[b]; wt[k] = w; tot += w; });
      out.si.push(...idx); out.sw.push(...wt.map(w => w / tot));
    }
  }
  const row = seg + 1;
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
    const a = base + i * row + j, b = a + 1, c = a + row, d = c + 1;
    out.idx.push(a, b, c, b, d, c);
  }
  const cap = (ri, flip) => {
    const r = rings[ri], ci = out.pos.length / 3, t = (r.t || T[ri]);
    const cp = r.c.clone().addScaledVector(t, (flip ? -1 : 1) * Math.min(r.rx, r.ry) * 0.5);
    out.pos.push(cp.x, cp.y, cp.z); out.uv.push(0.5, vlen * 4);
    const col = typeof r.col === 'function' ? r.col(0, 1) : r.col; out.col.push(col.r, col.g, col.b);
    const k = base + ri * row; out.si.push(...out.si.slice(k * 4, k * 4 + 4)); out.sw.push(...out.sw.slice(k * 4, k * 4 + 4));
    for (let j = 0; j < seg; j++) { const a = base + ri * row + j; if (flip) out.idx.push(ci, a + 1, a); else out.idx.push(ci, a, a + 1); }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(n - 1, false);
  return { base, row, n };
}
function finishGeo(out, seams) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(out.si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(out.sw, 4));
  g.setIndex(out.idx); g.computeVertexNormals();
  // weld normals along each tube's uv seam so the fur doesn't show a hard line
  const N = g.attributes.normal;
  for (const { base, row, n } of seams) for (let i = 0; i < n; i++) {
    const a = base + i * row, b = a + row - 1;
    const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1;
    N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

function buildGeometry(kind) {
  const P = SP[kind], K = P.col, out = { pos: [], uv: [], col: [], si: [], sw: [], idx: [] }, seams = [];
  const back = C(K.back), belly = C(K.belly), leg = C(K.leg), throat = C(K.throat), muzzle = C(K.muzzle);
  const saddle = K.saddle ? C(K.saddle) : null, ridge = K.ridge ? C(K.ridge) : null;
  const furCol = (st) => { const c = back.clone().lerp(belly, sstep(-0.5, -0.88, st)); if (saddle) c.lerp(saddle, sstep(0.55, 0.95, st) * 0.7); if (ridge) c.lerp(ridge, sstep(0.75, 1, st)); return c; };
  // torso
  const span = P.shZ - P.hipZ;
  const torso = P.torso.map(([z, w, top, bot]) => { const k = sstep(P.hipZ - 0.05, P.shZ + 0.05, z); return { c: V(0, (top + bot) / 2, z), rx: w, ry: (top - bot) / 2, w: { rump: 1 - k, chest: k }, col: (st) => furCol(st) }; });
  seams.push(loft(out, torso, 22, { capStart: true, capEnd: true, sq: P.sq }));
  // neck (into the head)
  const nk = P.neck.map(([x, y, z, w, h], i, a) => { const t = i / (a.length - 1); return { c: V(x, y, z), rx: w, ry: h, w: t < 0.34 ? { chest: 1 - t * 3, neck1: t * 3 } : t < 0.67 ? { neck1: 1 - (t - 0.34) * 3, neck2: (t - 0.34) * 3 } : { neck2: 1 - (t - 0.67) * 3, head: (t - 0.67) * 3 }, col: (st) => back.clone().lerp(throat, sstep(-0.55, -0.95, st) * 0.85) }; });
  nk.unshift({ c: V(0, P.neck[0][1] - P.neck[0][4] * 0.6, P.neck[0][2] - 0.08 * (P.hipH)), rx: P.neck[0][3] * 1.05, ry: P.neck[0][4] * 1.05, w: { chest: 1 }, col: (st) => furCol(st) });
  seams.push(loft(out, nk, 16));
  // head: rings in head space, pitched down, placed at the head bone
  const H = P.neck[P.neck.length - 1], hp = V(H[0], H[1], H[2]), q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), P.headPitch);
  const hn = P.head.length;
  const head = P.head.map(([z, rx, ry, yo], i) => { const tip = i / (hn - 1); return { c: V(0, yo, z).applyQuaternion(q).add(hp), t: V(0, 0, 1).applyQuaternion(q), rx, ry, w: { head: 1 }, col: (st) => back.clone().lerp(throat, sstep(-0.3, -0.8, st) * 0.7).lerp(muzzle, sstep(0.55, 1.0, tip)) }; });
  seams.push(loft(out, head, 18, { capStart: true, capEnd: true }));
  // tail
  const T = P.tail, td = V(0, -Math.sin(T.ang), -Math.cos(T.ang)), t0 = V(0, T.y, T.z);
  const tailRings = [];
  for (let i = 0; i <= 5; i++) {
    const t = i / 5, rr = T.bushy ? T.r * (0.55 + Math.sin(t * Math.PI * 0.85) * 0.75) : T.r * (1 - t * 0.7);
    const under = T.under ? C(T.under) : null;
    tailRings.push({ c: t0.clone().addScaledVector(td, t * T.len), rx: rr, ry: rr, w: t < 0.5 ? { rump: 1 - t * 2, tail1: t * 2 } : { tail1: 1 - (t - 0.5) * 2, tail2: (t - 0.5) * 2 }, col: (st) => { const c = back.clone(); if (under) c.lerp(under, sstep(-0.1, -0.6, st)); if (T.bushy && t > 0.8) c.lerp(C(0x2a2622), (t - 0.8) * 4); return c; } });
  }
  if (!T.puff) seams.push(loft(out, tailRings, 10, { capEnd: true }));
  // legs (bind pose: straight down from the joint)
  for (const L of LEGS) {
    const D = L[0] === 'H' ? P.hind : P.front, sx = L[1] === 'L' ? -1 : 1, parent = L[0] === 'H' ? 'rump' : 'chest';
    const J = V(sx * D.x, L[0] === 'H' ? P.hipH : P.shH, L[0] === 'H' ? P.hipZ : P.shZ);
    const [l1, l2, l3] = D.len, r = D.r, b0 = L + '0', b1 = L + '1', b2 = L + '2';
    const ring = (dy, rr, w, c, depth = 1.15, xs = 1) => ({ c: V(J.x * xs, J.y + dy, J.z), rx: rr * 0.82, ry: rr * depth, w, col: c, t: V(0, -1, 0) });
    const up = (st) => furCol(Math.min(st * 0.3, 0.2) - 0.1);
    const rings = [
      ring(P.hipH * 0.1, r[0] * 0.6, { [parent]: 1 }, back, 1.15, 0.3),
      ring(0.0, r[0], { [parent]: 0.45, [b0]: 0.55 }, back.clone().lerp(belly, 0.15)),
      ring(-l1 * 0.4, r[1], { [b0]: 1 }, back.clone().lerp(leg, 0.35)),
      ring(-l1 * 0.82, r[2] * 1.15, { [b0]: 1 }, back.clone().lerp(leg, 0.6)),
      ring(-l1, r[2], { [b0]: 0.5, [b1]: 0.5 }, leg),
      ring(-l1 - l2 * 0.35, r[3], { [b1]: 1 }, leg),
      ring(-l1 - l2 * 0.85, r[4], { [b1]: 1 }, leg),
      ring(-l1 - l2, r[4] * 0.95, { [b1]: 0.5, [b2]: 0.5 }, leg, 1.25),
      ring(-l1 - l2 - l3 * 0.5, r[5], { [b2]: 1 }, leg),
      ring(-l1 - l2 - l3 * 0.92, r[6], { [b2]: 1 }, leg.clone().multiplyScalar(0.8)),
      ring(-l1 - l2 - l3, r[6] * 0.9, { [b2]: 1 }, leg.clone().multiplyScalar(0.7)),
    ];
    void up;
    seams.push(loft(out, rings, 12, { capEnd: true }));
  }
  return finishGeo(out, seams);
}

// ---------------- rigid details (eyes, ears, nose, antlers, hooves, tusks) ----------------
const matCache = {};
const M = (key, opts) => matCache[key] || (matCache[key] = new THREE.MeshStandardMaterial(opts));
function ellipsoid(rx, ry, rz, seg = 12) { const g = new THREE.SphereGeometry(1, seg, Math.max(6, seg * 0.7 | 0)); g.scale(rx, ry, rz); return g; }
function earGeo(E) {
  // a cupped leaf shape: half an ellipsoid shell, flattened, with the opening facing forward
  const g = new THREE.SphereGeometry(1, 12, 10, Math.PI * 0.08, Math.PI * 0.84, 0, Math.PI);
  g.scale(E.w, E.h * 0.5, E.w * 0.45); g.translate(0, E.h * 0.5, 0);
  if (E.pointed || E.long) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / E.h; p.setX(i, p.getX(i) * (1 - t * t * 0.85)); } }
  if (E.round) g.scale(1, 0.75, 1.3);
  g.computeVertexNormals(); return g;
}
function hoofGeo(kind, P) {
  const h = P.hoofH, r = P.hind.r[6];
  if (kind === 'hoof') { const g = new THREE.CylinderGeometry(r * 0.95, r * 1.2, h, 10); g.translate(0, -h / 2, r * 0.15); const cleft = g; return cleft; }
  if (kind === 'paw') { const g = ellipsoid(r * 1.15, h * 0.75, r * 1.6, 10); g.translate(0, -h * 0.35, r * 0.5); return g; }
  if (kind === 'bearpaw') { const g = ellipsoid(r * 1.2, h * 1.1, r * 1.9, 12); g.translate(0, -h * 0.4, r * 0.7); return g; }
  return null;
}
const detailCache = {};
function details(kind) {
  if (detailCache[kind]) return detailCache[kind];
  const P = SP[kind], d = {};
  d.ear = earGeo(P.ears);
  d.eye = ellipsoid(P.eye, P.eye * 0.9, P.eye * 0.8, 10);
  d.hoof = hoofGeo(P.hoof, P);
  d.nose = P.snout ? new THREE.CylinderGeometry(0.04, 0.045, 0.02, 14).rotateX(Math.PI / 2) : ellipsoid(P.head[P.head.length - 1][1] * 1.05, P.head[P.head.length - 1][2] * 0.8, 0.012, 10);
  if (P.antlers) { // two curving main beams with tines, built from tube segments
    const parts = [];
    const seg = (a, b, r0, r1) => { const dir = b.clone().sub(a), len = dir.length(); const g = new THREE.CylinderGeometry(r1, r0, len, 6); g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize())); g.translate(a.x, a.y, a.z); parts.push(g); };
    const beam = [V(0, 0, 0), V(0.03, 0.07, -0.03), V(0.08, 0.13, -0.02), V(0.12, 0.18, 0.04), V(0.12, 0.21, 0.12), V(0.09, 0.22, 0.18)];
    for (let i = 0; i < beam.length - 1; i++) seg(beam[i], beam[i + 1], 0.014 - i * 0.002, 0.012 - i * 0.002);
    for (const [i, h] of [[1, 0.07], [2, 0.11], [3, 0.1], [4, 0.07]]) seg(beam[i], beam[i].clone().add(V(-0.01, h, 0.02)), 0.008, 0.003);
    seg(V(0.01, 0.02, 0), V(0.0, 0.07, 0.06), 0.007, 0.003); // brow tine
    d.antler = mergeAll(parts);
  }
  if (P.tusks) { const g = new THREE.ConeGeometry(0.009, 0.06, 6); g.translate(0, 0.03, 0); g.rotateZ(0.3); d.tusk = g; }
  if (P.tail.puff) d.puff = ellipsoid(P.tail.r, P.tail.r, P.tail.r, 10);
  return detailCache[kind] = d;
}
function mergeAll(list) {
  let n = 0; const pos = [], nor = [], idx = [];
  for (const g of list) { const p = g.attributes.position, q = g.attributes.normal; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(q.getX(i), q.getY(i), q.getZ(i)); } const ix = g.index.array; for (let i = 0; i < ix.length; i++) idx.push(ix[i] + n); n += p.count; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

// ---------------- rig ----------------
const geoCache = {};
export function animalRig(kind, furMap) {
  const P = SP[kind], D = details(kind);
  const geo = geoCache[kind] || (geoCache[kind] = buildGeometry(kind));
  const root = new THREE.Group(), frame = new THREE.Group(); root.add(frame);
  // bones at their rest positions
  const abs = {};
  abs.body = V(0, (P.hipH + P.shH) / 2, 0); abs.rump = V(0, P.hipH, P.hipZ); abs.chest = V(0, P.shH, P.shZ);
  const nk = P.neck; abs.neck1 = V(0, nk[0][1], nk[0][2]); abs.neck2 = V(0, nk[2][1], nk[2][2]); abs.head = V(0, nk[3][1], nk[3][2]);
  const T = P.tail, td = V(0, -Math.sin(T.ang), -Math.cos(T.ang)); abs.tail1 = V(0, T.y, T.z).addScaledVector(td, T.len * 0.5); abs.tail2 = V(0, T.y, T.z).addScaledVector(td, T.len);
  const parentOf = { rump: 'body', chest: 'body', neck1: 'chest', neck2: 'neck1', head: 'neck2', tail1: 'rump', tail2: 'tail1' };
  for (const L of LEGS) {
    const Dl = L[0] === 'H' ? P.hind : P.front, sx = L[1] === 'L' ? -1 : 1;
    abs[L + '0'] = V(sx * Dl.x, L[0] === 'H' ? P.hipH : P.shH, L[0] === 'H' ? P.hipZ : P.shZ);
    abs[L + '1'] = abs[L + '0'].clone().add(V(0, -Dl.len[0], 0)); abs[L + '2'] = abs[L + '1'].clone().add(V(0, -Dl.len[1], 0));
    parentOf[L + '0'] = L[0] === 'H' ? 'rump' : 'chest'; parentOf[L + '1'] = L + '0'; parentOf[L + '2'] = L + '1';
  }
  const bones = {}, list = BONES.map(n => { const b = new THREE.Bone(); b.name = n; bones[n] = b; return b; });
  for (const n of BONES) { const b = bones[n], p = parentOf[n]; if (p) { b.position.copy(abs[n]).sub(abs[p]); bones[p].add(b); } else b.position.copy(abs[n]); }
  const mat = M('fur:' + kind, { map: furMap, vertexColors: true, roughness: 0.95, color: 0xffffff });
  const mesh = new THREE.SkinnedMesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  mesh.add(bones.body); mesh.bind(new THREE.Skeleton(list)); frame.add(mesh);
  // rigid details on bones (head space = rest offsets from the head bone)
  const headB = bones.head, q = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), P.headPitch);
  const hs = (x, y, z) => V(x, y, z).applyQuaternion(q);
  const furM = M('furd:' + kind, { map: furMap, color: C(P.col.back), roughness: 0.95 });
  const innerEar = M('ear:' + kind, { color: C(P.col.back).lerp(C(0xc89a8a), 0.45), roughness: 0.9, side: THREE.DoubleSide });
  const ears = [];
  for (const s of [-1, 1]) {
    const E = P.ears, e = new THREE.Group(); e.position.copy(hs(s * E.at[0], E.at[1], E.at[2])); e.rotation.set(-0.2 + (E.long ? -0.15 : 0), 0, -s * E.tilt); headB.add(e);
    const outer = new THREE.Mesh(D.ear, furM); outer.castShadow = true; e.add(outer);
    const inner = new THREE.Mesh(D.ear, innerEar); inner.scale.set(0.8, 0.9, 0.6); inner.position.z = 0.002; e.add(inner);
    ears.push(e);
    const eye = new THREE.Mesh(D.eye, M('eye:' + (P.eyeCol || 0), { color: P.eyeCol || 0x0c0806, roughness: 0.15, emissive: P.eyeCol ? 0x302000 : 0x000000 }));
    eye.position.copy(hs(s * P.eyeAt[0], P.eyeAt[1], P.eyeAt[2])); headB.add(eye);
    if (D.antler) { const a = new THREE.Mesh(D.antler, M('antler', { color: 0xcdbb9a, roughness: 0.7 })); a.position.copy(hs(s * 0.03, 0.065, 0.0)); a.scale.x = s; a.rotation.x = -0.25; headB.add(a); a.castShadow = true; }
    if (D.tusk) { const t = new THREE.Mesh(D.tusk, M('tusk', { color: 0xf0e8d6, roughness: 0.4 })); t.position.copy(hs(s * 0.04, -0.06, 0.2)); t.rotation.z = -s * 0.5; t.rotation.x = -0.3; headB.add(t); }
  }
  const tipR = P.head[P.head.length - 1];
  const nose = new THREE.Mesh(D.nose, M('nose:' + kind, { color: P.col.nose, roughness: 0.35 })); nose.position.copy(hs(0, tipR[3] + 0.002, tipR[0] + 0.004)); nose.quaternion.copy(q); headB.add(nose);
  if (D.puff) { const p = new THREE.Mesh(D.puff, M('puff', { map: furMap, color: P.tail.puff, roughness: 1 })); p.position.set(0, 0, 0); bones.tail1.add(p); }
  const hooves = {};
  for (const L of LEGS) {
    const end = new THREE.Object3D(); end.position.y = -(L[0] === 'H' ? P.hind : P.front).len[2]; bones[L + '2'].add(end);
    if (D.hoof) { const h = new THREE.Mesh(D.hoof, M('hoof:' + kind, { color: P.hoof === 'hoof' ? 0x1e1814 : C(P.col.leg).multiplyScalar(0.7), roughness: 0.6, map: P.hoof === 'hoof' ? null : furMap })); h.castShadow = true; end.add(h); }
    hooves[L] = end;
  }
  // ---------- animation state ----------
  const legs = LEGS.map(L => {
    const Dl = L[0] === 'H' ? P.hind : P.front;
    return { L, D: Dl, hind: L[0] === 'H', side: L[1] === 'L' ? -1 : 1, b: [bones[L + '0'], bones[L + '1'], bones[L + '2']], J: abs[L + '0'].clone(), foot: V(abs[L + '0'].x, P.hoofH, abs[L + '0'].z + Dl.footZ), cur: null };
  });
  const OFFS = { walk: { HL: 0, FL: 0.25, HR: 0.5, FR: 0.75 }, trot: { HL: 0, FR: 0, HR: 0.5, FL: 0.5 }, run: { HL: 0, HR: 0.12, FL: 0.5, FR: 0.62 }, hop: { HL: 0, HR: 0.03, FL: 0.42, FR: 0.47 } };
  const DUTY = { walk: 0.66, trot: 0.48, run: 0.36, hop: 0.4 };
  const scale = P.hipH;
  const rig = {
    root, frame, bones, kind, phase: Math.random(), action: null, actionT: 0, actionDur: 1, dead: 0, t: Math.random() * 10,
    gait: 'walk', amp: 0, sm: {}, look: 0, lookT: 2 + Math.random() * 4, earT: 1 + Math.random() * 3, earK: 0, graze: 0, flag: 0,
    play(a, d) { this.action = a; this.actionT = 0; this.actionDur = d || 0.6; },
    // two-bone IK in the leg's sagittal plane (z forward, y up); returns bone angles from straight down
    solve(leg, J, F, lean) {
      const [l1, l2, l3] = leg.D.len;
      const A = V(F.x, F.y + Math.cos(lean) * l3, F.z - Math.sin(lean) * l3); // ankle/hock above (and behind) the foot
      let dz = A.z - J.z, dy = A.y - J.y; let dist = Math.hypot(dz, dy); const maxd = (l1 + l2) * 0.999;
      if (dist > maxd) { const k = maxd / dist; dz *= k; dy *= k; dist = maxd; }
      const alpha = Math.atan2(dz, -dy);
      const c1 = Math.acos(Math.min(1, Math.max(-1, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))));
      const th1 = leg.hind ? alpha + c1 : alpha - c1; // stifle points forward, elbow points back
      const Kz = J.z + Math.sin(th1) * l1, Ky = J.y - Math.cos(th1) * l1;
      const Az = J.z + dz, Ay = J.y + dy;
      const th2 = Math.atan2(Az - Kz, -(Ay - Ky));
      const th3 = Math.atan2(F.z - Az, -(F.y - Ay));
      return [th1, th2, th3];
    },
    update(dt, st) {
      this.t += dt;
      const sp = st.dead ? 0 : (st.speed || 0);
      // gait selection with hysteresis-free thresholds per species
      const gaits = P.gaits;
      let g = gaits[0];
      if (gaits.includes('hop')) g = 'hop';
      else if (sp > (P.trotMax ?? P.walkMax) && gaits.includes('run')) g = 'run';
      else if (sp > P.walkMax) g = gaits.includes('trot') ? 'trot' : 'run';
      this.gait = g;
      const strideBase = g === 'hop' ? lerp(P.stride.walk, P.stride.run, Math.min(1, sp / 7)) : g === 'run' ? P.stride.run : g === 'trot' ? P.stride.trot : P.stride.walk;
      const stride = strideBase * Math.min(1.1, 0.7 + sp / Math.max(1, (g === 'walk' ? P.walkMax : g === 'trot' ? P.trotMax : 7)) * 0.45);
      const duty = DUTY[g];
      const moving = sp > 0.08;
      this.amp += ((moving ? 1 : 0) - this.amp) * Math.min(1, dt * 6);
      if (moving) this.phase = (this.phase + dt * sp * duty / Math.max(0.02, stride)) % 1;
      this.graze += ((st.grazing && !moving ? 1 : 0) - this.graze) * Math.min(1, dt * 2.5);
      const lift = scale * (g === 'walk' ? 0.12 : g === 'trot' ? 0.16 : g === 'hop' ? 0.25 : 0.22);
      const ph = this.phase, TAU = Math.PI * 2;
      // body motion
      let bob = 0, pitch = 0, flex = 0;
      if (g === 'walk') bob = Math.cos(ph * TAU * 2) * 0.012 * scale;
      if (g === 'trot') bob = Math.cos(ph * TAU * 2) * 0.03 * scale;
      if (g === 'run') { bob = Math.sin(ph * TAU) * 0.05 * scale; pitch = Math.sin(ph * TAU + 0.6) * 0.07; flex = Math.cos(ph * TAU) * 0.12; }
      if (g === 'hop') { const u = (ph + 0.55) % 1; bob = Math.max(0, Math.sin(u * Math.PI * 1.25)) * 0.35 * scale * Math.min(1, sp / 2); pitch = Math.sin(ph * TAU) * 0.15; flex = Math.cos(ph * TAU) * 0.25; }
      bob *= this.amp; pitch *= this.amp; flex *= this.amp;
      const breathe = Math.sin(this.t * (moving ? 5 : 1.6)) * 0.008;
      let bodyZ = 0, extraPitch = 0, rear = 0, roll = 0, neckX = 0, headX = 0, lunge = 0;
      if (this.action) {
        this.actionT += dt / this.actionDur; const u = Math.min(1, this.actionT), k = Math.sin(u * Math.PI);
        if (this.action === 'claw') {
          if (kind === 'bear') { rear = sstep(0, 0.45, u) * (1 - sstep(0.7, 1, u)); }
          else if (kind === 'boar') { neckX = (u < 0.4 ? sstep(0, 0.4, u) * 0.5 : 0.5 - sstep(0.4, 0.7, u) * 1.0) * (1 - sstep(0.75, 1, u)); bodyZ = k * 0.2 * scale; }
          else { lunge = k; bodyZ = k * 0.35 * scale; neckX = -k * 0.25; headX = -k * 0.35; }
        }
        if (this.action === 'hit') { roll = k * 0.18; extraPitch = -k * 0.08; neckX = -k * 0.3; }
        if (this.actionT >= 1) this.action = null;
      }
      const B = bones.body;
      const rearPitch = -rear * 0.75;
      B.position.set(0, abs.body.y + bob + rear * Math.abs(P.hipZ) * 0.7 - this.graze * 0.01, bodyZ);
      B.rotation.set(pitch + extraPitch + rearPitch, 0, roll);
      bones.rump.rotation.x = flex * 0.5; bones.chest.rotation.x = -flex * 0.5;
      bones.chest.scale.set(1 + breathe, 1 + breathe, 1);
      // head and neck: graze down, look around when idle, nod in time with the front legs at a walk
      this.lookT -= dt; if (this.lookT <= 0) { this.lookT = 2.5 + Math.random() * 5; this.lookTarget = moving ? 0 : (Math.random() - 0.5) * 1.2; }
      this.look += ((this.lookTarget || 0) * (1 - this.graze) - this.look) * Math.min(1, dt * 2);
      const nod = g === 'walk' ? Math.sin(ph * TAU * 2 + 1) * 0.06 * this.amp : g === 'run' ? Math.sin(ph * TAU) * 0.1 * this.amp : 0;
      const runLower = g === 'run' ? 0.25 * this.amp : 0;
      const target = { n1: this.graze * 1.0 + runLower + neckX + rear * 0.3 + nod * 0.5, n2: this.graze * 0.45 + nod * 0.5, h: this.graze * 0.25 + headX - runLower * 0.6 - nod * 0.3 };
      const sm = this.sm, rate = Math.min(1, dt * 10);
      for (const k in target) sm[k] = (sm[k] ?? target[k]) + (target[k] - (sm[k] ?? target[k])) * rate;
      bones.neck1.rotation.set(sm.n1, this.look * 0.5, 0); bones.neck2.rotation.set(sm.n2, this.look * 0.35, 0); bones.head.rotation.set(sm.h, this.look * 0.25, this.look * -0.1);
      // ears twitch now and then; tail sways (wolf wags slowly, deer flags its tail when running)
      this.earT -= dt; if (this.earT <= 0) { this.earT = 1.5 + Math.random() * 4; this.earK = 1; }
      this.earK = Math.max(0, this.earK - dt * 4);
      ears.forEach((e, i) => { e.rotation.x = -0.2 - Math.sin(this.earK * Math.PI) * 0.35 * (i ? 1 : 0.6) + (moving && g === 'run' ? -0.4 : 0); });
      this.flag += (((kind === 'deer' && g === 'run' && moving) ? 1 : 0) - this.flag) * Math.min(1, dt * 4);
      bones.tail1.rotation.x = -this.flag * 1.6 + Math.sin(this.t * 1.7) * 0.06 - (kind === 'wolf' ? this.amp * 0.25 : 0);
      bones.tail1.rotation.y = Math.sin(this.t * (kind === 'wolf' && !moving ? 2.2 : 1.1)) * (kind === 'wolf' ? 0.18 : 0.1);
      bones.tail2.rotation.x = Math.sin(this.t * 2.3 + 1) * 0.08 + Math.sin(ph * TAU) * 0.12 * this.amp;
      // legs: foot path -> IK
      const totalPitch = B.rotation.x;
      for (const leg of legs) {
        const parent = leg.hind ? bones.rump : bones.chest;
        const off = OFFS[g][leg.L];
        const lp = (ph + off) % 1;
        let fz, fy;
        if (lp < duty) { const u = lp / duty; fz = stride * (0.5 - u); fy = 0; }
        else { const u = (lp - duty) / (1 - duty); fz = stride * (-0.5 + (u * u * (3 - 2 * u))); fy = Math.sin(u * Math.PI) * lift; }
        fz *= this.amp; fy *= this.amp;
        // foot in body-root space
        const F = V(leg.foot.x, P.hoofH + fy, leg.foot.z + fz);
        if (rear && !leg.hind) { F.y += rear * (0.45 * scale + Math.max(0, Math.sin(this.actionT * Math.PI * 3)) * 0.2 * scale); F.z += rear * 0.25 * scale; }
        if (lunge && !leg.hind) F.z += lunge * 0.25 * scale;
        // joint position in root space (account for the body's height, pitch and spine flex)
        const pr = totalPitch + parent.rotation.x;
        const rel = leg.J.clone().sub(abs.body); const cy = Math.cos(totalPitch), sy = Math.sin(totalPitch);
        const Jr = V(leg.J.x, abs.body.y + bob + rear * Math.abs(P.hipZ) * 0.7 + rel.y * cy - rel.z * sy, rel.y * sy + rel.z * cy + bodyZ);
        // express the foot relative to the joint, in the parent bone's rotated frame
        const dz0 = F.z - Jr.z, dy0 = F.y - Jr.y, c = Math.cos(-pr), s = Math.sin(-pr);
        const Fl = V(F.x, Jr.y + (dy0 * c - dz0 * s), Jr.z + (dy0 * s + dz0 * c));
        // the lower segment folds while the foot is in the air (hoof flips back), stays near its lean on the ground
        const swingU = lp >= duty ? Math.sin(((lp - duty) / (1 - duty)) * Math.PI) * this.amp : 0;
        const lean = leg.D.lean + (leg.hind ? swingU * 0.5 : -swingU * 1.1);
        const [a1, a2, a3] = this.solve(leg, Jr, Fl, lean);
        leg.b[0].rotation.x = -a1; leg.b[1].rotation.x = -(a2 - a1); leg.b[2].rotation.x = -(a3 - a2);
        hooves[leg.L].rotation.x = (a3 + pr) * (P.hoof === 'bearpaw' || P.hoof === 'paw' ? 0.85 : 0.6);
      }
      // death: settle onto the side with legs relaxed
      if (st.dead) {
        this.dead = Math.min(1, this.dead + dt * 2.2);
        const k = sstep(0, 1, this.dead), w = P.torso.reduce((m, r) => Math.max(m, r[1]), 0);
        frame.rotation.z = k * Math.PI / 2 * 0.96; frame.position.y = -k * (abs.body.y - w * 1.1); frame.position.x = k * (abs.body.y - w) * 0.2;
        bones.neck1.rotation.x = lerp(bones.neck1.rotation.x, 0.4, k); bones.head.rotation.x = lerp(bones.head.rotation.x, 0.3, k);
        for (const leg of legs) { leg.b[0].rotation.x = lerp(leg.b[0].rotation.x, leg.hind ? -0.4 : 0.35, k); leg.b[1].rotation.x = lerp(leg.b[1].rotation.x, leg.hind ? 0.6 : -0.3, k); }
      } else if (this.dead) { this.dead = 0; frame.rotation.z = 0; frame.position.set(0, 0, 0); }
    },
  };
  rig.update(0, { speed: 0 });
  return rig;
}
export const ANIMAL_SPECS = SP;
