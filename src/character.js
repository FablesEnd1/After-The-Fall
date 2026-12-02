// Humans: one seamless skinned body (torso, arms and legs share a single smooth surface that bends at the joints),
// a sculpted head, hands, shoes and hair as rigid parts on the skeleton, and a keyframed animation system with
// blended locomotion and action clips.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const matCache = {};
let fabricTex = null, grimeTex = null;
function fabric() {
  if (fabricTex) return fabricTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) { g.fillStyle = `rgba(0,0,0,${0.04 + Math.random() * 0.04})`; g.fillRect(0, y, 128, 1); }
  for (let x = 0; x < 128; x += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.03})`; g.fillRect(x, 0, 1, 128); }
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.05})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 6, 1 + Math.random() * 3); }
  fabricTex = new THREE.CanvasTexture(c); fabricTex.wrapS = fabricTex.wrapT = THREE.RepeatWrapping; fabricTex.repeat.set(4, 4); fabricTex.colorSpace = THREE.SRGBColorSpace;
  return fabricTex;
}
function grime() {
  if (grimeTex) return grimeTex;
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.drawImage(fabric().image, 0, 0, 256, 256);
  for (let i = 0; i < 40; i++) { const x = Math.random() * 256, y = Math.random() * 256, r = 6 + Math.random() * 26; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, Math.random() < 0.45 ? 'rgba(90,10,8,0.75)' : 'rgba(40,32,20,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
  grimeTex = new THREE.CanvasTexture(c); grimeTex.wrapS = grimeTex.wrapT = THREE.RepeatWrapping; grimeTex.repeat.set(2, 2); grimeTex.colorSpace = THREE.SRGBColorSpace;
  return grimeTex;
}
function cm(color, rough = 0.85) { const k = color + ':' + rough; return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough })); }
function cloth(color, dirty, skinned = false) { return new THREE.MeshStandardMaterial({ color, roughness: 0.92, map: dirty ? grime() : fabric() }); }
function mesh(geo, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; return o; }
function ellip(rx, ry, rz, ws = 16, hs = 12) { const g = new THREE.SphereGeometry(1, ws, hs); g.scale(rx, ry, rz); return g; }
function box(w, h, d, m, y = 0) { return mesh(new THREE.BoxGeometry(w, h, d), m, 0, y, 0); }

// ---------- skeleton (rest pose, body space, metres; character faces +z, left is +x) ----------
const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, shL: 5, elL: 6, haL: 7, shR: 8, elR: 9, haR: 10, thL: 11, knL: 12, ftL: 13, thR: 14, knR: 15, ftR: 16 };
const REST = [
  ['hips', null, 0, 0.95, 0], ['spine', 'hips', 0, 1.03, 0], ['chest', 'spine', 0, 1.36, 0], ['neck', 'chest', 0, 1.525, -0.005], ['head', 'neck', 0, 1.585, 0.005],
  ['shL', 'chest', 0.195, 1.465, -0.01], ['elL', 'shL', 0.205, 1.165, -0.02], ['haL', 'elL', 0.21, 0.9, 0.0],
  ['shR', 'chest', -0.195, 1.465, -0.01], ['elR', 'shR', -0.205, 1.165, -0.02], ['haR', 'elR', -0.21, 0.9, 0.0],
  ['thL', 'hips', 0.092, 0.91, 0], ['knL', 'thL', 0.095, 0.5, 0.01], ['ftL', 'knL', 0.095, 0.085, -0.01],
  ['thR', 'hips', -0.092, 0.91, 0], ['knR', 'thR', -0.095, 0.5, 0.01], ['ftR', 'knR', -0.095, 0.085, -0.01],
];
const REST_POS = Object.fromEntries(REST.map(([n, , x, y, z]) => [n, new THREE.Vector3(x, y, z)]));

// ---------- skinned tube builder ----------
// rings: [{ c:[x,y,z], rx, rz, w:[[bone,weight],...], sq }]; a tube along a path with elliptical (superelliptic) sections
function tube(rings, seg = 16) {
  const pos = [], nor = [], uv = [], si = [], sw = [], idx = [];
  const up = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0);
  let len = 0;
  for (let r = 0; r < rings.length; r++) {
    const R = rings[r], c = new THREE.Vector3(...R.c);
    const a = new THREE.Vector3(...rings[Math.max(0, r - 1)].c), b = new THREE.Vector3(...rings[Math.min(rings.length - 1, r + 1)].c);
    // body tubes run roughly vertically in the rest pose: horizontal sections with a fixed frame mean
    // two tubes that share a ring line up exactly (no seams at elbows, knees or the waist)
    u.set(1, 0, 0); v.set(0, 0, 1);
    if (r > 0) len += c.distanceTo(new THREE.Vector3(...rings[r - 1].c));
    const w = R.w.slice(0, 4); while (w.length < 4) w.push([0, 0]);
    const sum = w.reduce((s, x) => s + x[1], 0);
    const sq = R.sq ?? 2.2;
    for (let k = 0; k <= seg; k++) {
      const ang = k / seg * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / sq), ez = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / sq);
      const p = c.clone().addScaledVector(u, ex * R.rx).addScaledVector(v, ez * R.rz + (R.fz || 0) * Math.max(0, sa));
      pos.push(p.x, p.y, p.z); nor.push(0, 0, 0); uv.push(k / seg, len * 2);
      for (const [bi, bw] of w) { si.push(bi); sw.push(bw / sum); }
    }
  }
  const n = seg + 1;
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < seg; k++) { const a = r * n + k, b = a + 1, c2 = a + n, d = c2 + 1; idx.push(a, c2, b, b, c2, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.setIndex(idx); g.computeVertexNormals();
  // the wrap-around seam has duplicated vertices: average their normals so the seam is invisible
  const N = g.attributes.normal;
  for (let r = 0; r < rings.length; r++) { const a = r * n, b = r * n + seg; const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b), l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  return g;
}
const W = (...pairs) => { const out = []; for (let i = 0; i < pairs.length; i += 2) out.push([B[pairs[i]], pairs[i + 1]]); return out; };
function bodyGeometries(o) {
  const fem = !!o.female, bw = o.build ?? 1; // build widens the torso
  const hipW = fem ? 1.08 : 1, chestW = (fem ? 0.92 : 1) * bw;
  const lower = tube([
    { c: [0, 0.82, 0.0], rx: 0.13 * hipW, rz: 0.1, w: W('hips', 1) },
    { c: [0, 0.89, 0.0], rx: 0.163 * hipW, rz: 0.118, w: W('hips', 1) },
    { c: [0, 0.97, 0.005], rx: 0.158 * hipW, rz: 0.113, w: W('hips', 0.7, 'spine', 0.3) },
    { c: [0, 1.03, 0.005], rx: 0.148 * (fem ? 0.95 : 1) * bw, rz: 0.108, w: W('hips', 0.4, 'spine', 0.6) },
  ], 18);
  const upper = tube([
    { c: [0, 1.0, 0.005], rx: 0.152 * bw, rz: 0.11, w: W('hips', 0.5, 'spine', 0.5) },
    { c: [0, 1.08, 0.006], rx: 0.145 * bw, rz: 0.106, w: W('spine', 1) },
    { c: [0, 1.17, 0.008], rx: 0.152 * bw, rz: 0.11, w: W('spine', 0.75, 'chest', 0.25) },
    { c: [0, 1.27, 0.012], rx: 0.168 * chestW, rz: 0.12, fz: fem ? 0.03 : 0, w: W('spine', 0.3, 'chest', 0.7) },
    { c: [0, 1.36, 0.012], rx: 0.18 * chestW, rz: 0.122, fz: fem ? 0.035 : 0, w: W('chest', 1), sq: 2.6 },
    { c: [0, 1.435, 0.0], rx: 0.19 * chestW, rz: 0.108, w: W('chest', 1), sq: 2.8 },
    { c: [0, 1.485, -0.008], rx: 0.155 * chestW, rz: 0.09, w: W('chest', 1), sq: 2.4 },
    { c: [0, 1.515, -0.008], rx: 0.1, rz: 0.075, w: W('chest', 0.8, 'neck', 0.2) },
    { c: [0, 1.535, -0.006], rx: 0.07, rz: 0.066, w: W('chest', 0.5, 'neck', 0.5) },
  ], 20);
  const neck = tube([
    { c: [0, 1.51, -0.006], rx: 0.068, rz: 0.064, w: W('chest', 0.5, 'neck', 0.5) },
    { c: [0, 1.56, -0.002], rx: 0.058, rz: 0.058, w: W('neck', 1) },
    { c: [0, 1.62, 0.004], rx: 0.055, rz: 0.055, w: W('neck', 0.4, 'head', 0.6) },
  ], 12);
  const arm = (s, sleeve) => {
    const L = s > 0 ? 'L' : 'R', x = (v) => v * s;
    const rings = [
      { c: [x(0.2), 1.455, -0.012], rx: 0.03, rz: 0.03, w: W('sh' + L, 1) },
      { c: [x(0.2), 1.44, -0.012], rx: 0.06, rz: 0.058, w: W('chest', 0.25, 'sh' + L, 0.75) },
      { c: [x(0.202), 1.4, -0.014], rx: 0.064 * bw, rz: 0.062, w: W('sh' + L, 1) },
      { c: [x(0.203), 1.3, -0.016], rx: 0.058 * bw, rz: 0.057, w: W('sh' + L, 1) },
      { c: [x(0.204), 1.21, -0.018], rx: 0.05, rz: 0.05, w: W('sh' + L, 0.75, 'el' + L, 0.25) },
      { c: [x(0.205), 1.165, -0.02], rx: 0.048, rz: 0.048, w: W('sh' + L, 0.5, 'el' + L, 0.5) },
    ];
    const fore = [
      { c: [x(0.205), 1.165, -0.02], rx: 0.048, rz: 0.048, w: W('sh' + L, 0.5, 'el' + L, 0.5) },
      { c: [x(0.206), 1.12, -0.015], rx: 0.05, rz: 0.048, w: W('el' + L, 1) },
      { c: [x(0.208), 1.03, -0.008], rx: 0.044, rz: 0.04, w: W('el' + L, 1) },
      { c: [x(0.209), 0.945, -0.002], rx: 0.034, rz: 0.029, w: W('el' + L, 0.8, 'ha' + L, 0.2) },
      { c: [x(0.21), 0.91, 0.0], rx: 0.031, rz: 0.026, w: W('el' + L, 0.4, 'ha' + L, 0.6) },
      { c: [x(0.21), 0.895, 0.0], rx: 0.012, rz: 0.01, w: W('ha' + L, 1) },
    ];
    return [tube(rings, 12), tube(fore, 12)];
  };
  const leg = (s) => {
    const L = s > 0 ? 'L' : 'R', x = (v) => v * s;
    return tube([
      { c: [x(0.07), 0.96, 0.0], rx: 0.105, rz: 0.104, w: W('hips', 1) },
      { c: [x(0.09), 0.87, 0.0], rx: 0.1 * hipW, rz: 0.098, w: W('hips', 0.4, 'th' + L, 0.6) },
      { c: [x(0.094), 0.74, 0.004], rx: 0.086, rz: 0.086, w: W('th' + L, 1) },
      { c: [x(0.095), 0.6, 0.008], rx: 0.069, rz: 0.071, w: W('th' + L, 1) },
      { c: [x(0.095), 0.52, 0.012], rx: 0.056, rz: 0.058, w: W('th' + L, 0.65, 'kn' + L, 0.35) },
      { c: [x(0.095), 0.47, 0.012], rx: 0.054, rz: 0.056, w: W('th' + L, 0.35, 'kn' + L, 0.65) },
      { c: [x(0.095), 0.38, 0.0], rx: 0.06, rz: 0.066, w: W('kn' + L, 1) },
      { c: [x(0.095), 0.28, -0.006], rx: 0.054, rz: 0.06, w: W('kn' + L, 1) },
      { c: [x(0.095), 0.16, -0.008], rx: 0.04, rz: 0.042, w: W('kn' + L, 1) },
      { c: [x(0.095), 0.1, -0.01], rx: 0.038, rz: 0.04, w: W('kn' + L, 0.6, 'ft' + L, 0.4) },
      { c: [x(0.095), 0.08, -0.01], rx: 0.01, rz: 0.01, w: W('ft' + L, 1) },
    ], 14);
  };
  const [uaL, faL] = arm(1), [uaR, faR] = arm(-1);
  return { lower, upper, neck, uaL, uaR, faL, faR, legL: leg(1), legR: leg(-1) };
}

// ---------- head sculpt ----------
function headGeometry(fem) {
  const g = new THREE.SphereGeometry(1, 36, 28), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // jaw tapers toward the chin, cranium fuller at the back, face slightly flatter
    const jaw = y < -0.1 ? Math.min(1, (-0.1 - y) / 0.9) : 0;
    x *= 1 - jaw * (fem ? 0.42 : 0.34); z *= 1 - jaw * 0.18;
    if (y < -0.55) z += (z > 0 ? 0.12 : 0) * (-0.55 - y) / 0.45; // chin forward
    if (z < 0) z *= 1.1; else if (z > 0.55) z = 0.55 + (z - 0.55) * 0.55;
    if (z > 0.2 && y > -0.2 && y < 0.25) x *= 1.04; // cheekbones
    p.setXYZ(i, x * 0.09, y * 0.118 + 0.1, z * 0.102 + 0.006);
  }
  g.computeVertexNormals();
  return g;
}
function hairGeometry(style, fem) {
  if (style === 'bald') return null;
  const parts = [];
  // one smooth shell over the skull and down the back of the head, with a hairline cut in at the front
  const cap = new THREE.SphereGeometry(1, 32, 22, 0, Math.PI * 2, 0, Math.PI * (style === 'buzz' ? 0.55 : 0.68));
  const cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
    if (z > 0.15) { const lift = (z - 0.15) / 0.85; y = Math.max(y, 0.25 + lift * 0.35 - Math.abs(x) * 0.15); } // forehead hairline
    if (z > -0.2 && Math.abs(x) > 0.75) y = Math.max(y, 0.0); // above the ears
    const s = style === 'buzz' ? 1.02 : 1.07;
    cp.setXYZ(i, x * 0.092 * s, y * 0.12 * s + 0.105, z * 0.105 * s + 0.002);
  }
  cap.computeVertexNormals(); parts.push(cap);
  if (style === 'long') { const d = new THREE.CapsuleGeometry(0.075, 0.12, 6, 14); d.scale(1.15, 1, 0.45); d.translate(0, 0.03, -0.07); parts.push(d); }
  if (style === 'ponytail') { const pt = new THREE.CapsuleGeometry(0.026, 0.13, 4, 10); pt.rotateX(0.35); pt.translate(0, 0.08, -0.115); parts.push(pt); const tie = new THREE.SphereGeometry(0.03, 10, 8); tie.translate(0, 0.15, -0.1); parts.push(tie); }
  return mergeGeometries(parts.map(q => q.index ? q.toNonIndexed() : q));
}
// ---------- animation clips (keys hold absolute joint rotations, sampled with Catmull-Rom) ----------
const CLIPS = {
  swing: [
    [0, { shR: [-0.55, 0, -0.12], elR: -0.7, chest: [0, 0, 0], spine: [0.05, 0, 0] }],
    [0.3, { shR: [-2.55, 0.35, -0.5], elR: -1.75, haR: -0.5, chest: [-0.06, 0.55, 0], spine: [-0.08, 0.1, 0], shL: [-0.45, 0, 0.25], elL: -0.9, hips: [0, 0.15, 0] }],
    [0.48, { shR: [-1.0, -0.15, -0.12], elR: -0.25, haR: 0.35, chest: [0.12, -0.45, 0], spine: [0.28, -0.1, 0], shL: [0.25, 0, 0.15], elL: -0.5, hips: [0, -0.15, 0] }],
    [0.62, { shR: [-0.3, -0.35, 0.1], elR: -0.35, haR: 0.15, chest: [0.1, -0.6, 0], spine: [0.3, -0.12, 0], shL: [0.3, 0, 0.12], elL: -0.55, hips: [0, -0.18, 0] }],
    [1, { shR: [-0.55, 0, -0.12], elR: -0.7, chest: [0, 0, 0], spine: [0.05, 0, 0], shL: [0, 0, 0.08], elL: -0.3, hips: [0, 0, 0] }],
  ],
  chop: [ // two-handed tools: both hands on the haft
    [0, { shR: [-0.7, 0, -0.1], elR: -0.9, shL: [-0.7, 0, -0.35], elL: -1.0 }],
    [0.32, { shR: [-2.75, 0.2, -0.25], elR: -1.5, haR: -0.6, shL: [-2.6, -0.2, -0.45], elL: -1.5, chest: [-0.12, 0.35, 0], spine: [-0.12, 0.05, 0], hips: [0, 0.1, 0] }],
    [0.5, { shR: [-0.9, -0.1, -0.15], elR: -0.2, haR: 0.4, shL: [-0.85, 0.1, -0.5], elL: -0.3, chest: [0.15, -0.35, 0], spine: [0.4, -0.05, 0], hips: [0, -0.12, 0] }],
    [0.65, { shR: [-0.5, -0.1, -0.1], elR: -0.35, shL: [-0.5, 0.1, -0.45], elL: -0.4, chest: [0.12, -0.4, 0], spine: [0.42, -0.05, 0] }],
    [1, { shR: [-0.7, 0, -0.1], elR: -0.9, shL: [-0.7, 0, -0.35], elL: -1.0, chest: [0, 0, 0], spine: [0.05, 0, 0], hips: [0, 0, 0] }],
  ],
  stab: [
    [0, { shR: [-0.6, 0, -0.1], elR: -1.3, shL: [-0.9, 0, -0.3], elL: -1.2 }],
    [0.3, { shR: [-0.15, 0.2, -0.15], elR: -1.9, shL: [-0.6, 0, -0.35], elL: -1.5, chest: [0, 0.45, 0], spine: [-0.05, 0.1, 0] }],
    [0.5, { shR: [-1.55, -0.1, -0.05], elR: -0.08, shL: [-1.35, 0, -0.4], elL: -0.4, chest: [0.05, -0.35, 0], spine: [0.25, -0.1, 0], hips: [0, -0.1, 0] }],
    [1, { shR: [-0.6, 0, -0.1], elR: -1.3, shL: [-0.9, 0, -0.3], elL: -1.2, chest: [0, 0, 0], spine: [0.05, 0, 0], hips: [0, 0, 0] }],
  ],
  gather: [
    [0, {}],
    [0.22, { spine: [0.75, 0, 0], neck: [0.3, 0, 0], shR: [-1.05, 0, -0.1], elR: -0.5, shL: [-0.9, 0, 0.1], elL: -0.6, thL: [-1.1, 0, 0.1], thR: [-1.25, 0, -0.1], knL: 1.8, knR: 1.95, ftL: [-0.6, 0, 0], ftR: [-0.6, 0, 0], hy: -0.33 }],
    [0.45, { spine: [0.8, 0, 0], neck: [0.35, 0, 0], shR: [-0.7, 0, -0.1], elR: -1.3, shL: [-1.1, 0, 0.1], elL: -0.4, thL: [-1.1, 0, 0.1], thR: [-1.25, 0, -0.1], knL: 1.8, knR: 1.95, ftL: [-0.6, 0, 0], ftR: [-0.6, 0, 0], hy: -0.34 }],
    [0.7, { spine: [0.75, 0, 0], neck: [0.3, 0, 0], shR: [-1.05, 0, -0.1], elR: -0.5, shL: [-0.7, 0, 0.1], elL: -1.2, thL: [-1.1, 0, 0.1], thR: [-1.25, 0, -0.1], knL: 1.8, knR: 1.95, ftL: [-0.6, 0, 0], ftR: [-0.6, 0, 0], hy: -0.33 }],
    [1, {}],
  ],
  interact: [[0, {}], [0.4, { shR: [-1.35, 0, -0.05], elR: -0.25, haR: 0.2, spine: [0.15, -0.1, 0], chest: [0.05, -0.15, 0] }], [0.65, { shR: [-1.25, 0, -0.05], elR: -0.35, spine: [0.12, -0.1, 0] }], [1, {}]],
  hammer: [
    [0, { shR: [-1.1, 0, -0.1], elR: -0.5, shL: [-0.9, 0, 0.2], elL: -1.0, spine: [0.3, 0, 0] }],
    ...[0.17, 0.5, 0.83].flatMap(t => [[t, { shR: [-2.3, 0.2, -0.2], elR: -1.7, haR: -0.4, shL: [-0.9, 0, 0.2], elL: -1.0, spine: [0.22, 0.1, 0] }], [t + 0.12, { shR: [-1.0, 0, -0.1], elR: -0.35, haR: 0.3, shL: [-0.9, 0, 0.2], elL: -1.0, spine: [0.35, -0.05, 0] }]]),
    [1, { shR: [-1.1, 0, -0.1], elR: -0.5, shL: [-0.9, 0, 0.2], elL: -1.0, spine: [0.3, 0, 0] }],
  ],
  eat: [[0, {}], [0.3, { shR: [-0.55, 0.3, -0.2], elR: -2.3, haR: -0.4, neck: [-0.12, 0, 0] }], [0.5, { shR: [-0.5, 0.3, -0.2], elR: -2.4, haR: -0.5, neck: [-0.18, 0, 0] }], [0.72, { shR: [-0.55, 0.3, -0.2], elR: -2.3, neck: [-0.1, 0, 0] }], [1, {}]],
  shoot: [[0, {}], [0.12, { shR: [-1.85, 0, -0.05], elR: -0.25, chest: [-0.06, 0.05, 0], neck: [-0.05, 0, 0] }], [1, {}]],
  hit: [[0, {}], [0.14, { spine: [-0.22, 0.12, 0.08], chest: [-0.12, 0.18, 0], neck: [-0.25, 0.25, 0.1], shL: [-0.3, 0.2, 0.32], shR: [-0.25, -0.2, -0.32], elL: -1.75, elR: -1.65, knL: 0.35, knR: 0.25, thL: [-0.2, 0, 0.03], thR: [0.05, 0, -0.03], hy: -0.06 }],
    [0.45, { spine: [-0.08, 0.06, 0.04], chest: [-0.04, 0.08, 0], neck: [-0.08, 0.1, 0], shL: [-0.2, 0.1, 0.2], shR: [-0.15, -0.1, -0.2], elL: -1.1, elR: -1.0, knL: 0.2, knR: 0.15, hy: -0.03 }], [1, {}]],
  claw: [
    [0, {}],
    [0.38, { shR: [-2.6, 0.2, -0.45], shL: [-2.4, -0.2, 0.45], elR: -0.8, elL: -0.8, chest: [-0.15, 0.25, 0], spine: [-0.1, 0, 0] }],
    [0.55, { shR: [-1.0, -0.1, -0.2], shL: [-1.0, 0.1, 0.2], elR: -0.25, elL: -0.25, chest: [0.15, -0.2, 0], spine: [0.5, 0, 0], hips: [0.1, 0, 0] }],
    [1, {}],
  ],
  roll: [[0, {}], [0.15, { spine: [1.0, 0, 0], thL: [-1.5, 0, 0], thR: [-1.5, 0, 0], knL: 2.2, knR: 2.2, shL: [-1.4, 0, 0.3], shR: [-1.4, 0, -0.3], elL: -1.9, elR: -1.9, neck: [0.6, 0, 0], hy: -0.45 }],
    [0.85, { spine: [1.0, 0, 0], thL: [-1.5, 0, 0], thR: [-1.5, 0, 0], knL: 2.2, knR: 2.2, shL: [-1.4, 0, 0.3], shR: [-1.4, 0, -0.3], elL: -1.9, elR: -1.9, neck: [0.6, 0, 0], hy: -0.45 }], [1, {}]],
};
const LOWER = new Set(['thL', 'thR', 'knL', 'knR', 'ftL', 'ftR', 'hy']);
function catmull(p0, p1, p2, p3, t) { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3); }
// sample a clip at t, filling channel values into out (missing channels in a key fall back to the base pose)
function sampleClip(clip, t, base, out) {
  let i = 0; while (i < clip.length - 2 && clip[i + 1][0] <= t) i++;
  const k1 = clip[i], k2 = clip[Math.min(clip.length - 1, i + 1)], k0 = clip[Math.max(0, i - 1)], k3 = clip[Math.min(clip.length - 1, i + 2)];
  const u = k2[0] > k1[0] ? Math.min(1, (t - k1[0]) / (k2[0] - k1[0])) : 0;
  const chans = new Set([...Object.keys(k0[1]), ...Object.keys(k1[1]), ...Object.keys(k2[1]), ...Object.keys(k3[1])]);
  for (const ch of chans) {
    const get = (k) => { const v = k[1][ch]; return v === undefined ? base[ch] : v; };
    const a = get(k0), b = get(k1), c = get(k2), d = get(k3);
    if (Array.isArray(b)) out[ch] = [0, 1, 2].map(j => catmull(a[j], b[j], c[j], d[j], u));
    else out[ch] = catmull(a, b, c, d, u);
  }
}
const damp = (dt, r) => 1 - Math.exp(-r * dt);

// ---------- hands: palm, knuckle ridge, three-segment fingers and a two-segment thumb ----------
// built hanging down the hand bone (-Y), palm facing the body's midline, thumb on the front edge
const handCache = {};
function handGeometry(s, fist, fem) {
  const key = s + ':' + fist + ':' + fem; if (handCache[key]) return handCache[key];
  const k = fem ? 0.9 : 1, parts = [];
  const seg = (m, len, r) => { const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r), 5, 12); g.translate(0, -len / 2, 0); g.applyMatrix4(m); parts.push(g); };
  // palm: thick at the heel, flatter toward the knuckles
  const palm = new THREE.CapsuleGeometry(0.028 * k, 0.032 * k, 8, 18); palm.scale(0.58, 1, 1.45);
  { const p = palm.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1.08 - (y + 0.05) * 1.6)); } }
  palm.computeVertexNormals(); palm.translate(-s * 0.002, -0.047 * k, 0); parts.push(palm);
  const kn = new THREE.CapsuleGeometry(0.013 * k, 0.05 * k, 6, 12); kn.rotateX(Math.PI / 2); kn.scale(0.95, 1, 1); kn.translate(0, -0.081 * k, -0.001); parts.push(kn);
  const fingers = [[0.028, [0.046, 0.028, 0.022], 0.0092], [0.0095, [0.051, 0.031, 0.023], 0.0095], [-0.0095, [0.048, 0.029, 0.022], 0.009], [-0.027, [0.038, 0.023, 0.02], 0.008]];
  const curl = fist ? [1.5, 1.65, 1.05] : [0.22, 0.32, 0.22];
  fingers.forEach(([z, lens, r], fi) => {
    let m = new THREE.Matrix4().makeTranslation(0, -0.084 * k, z * k);
    const spread = fist ? 0 : (fi - 1.5) * 0.05;
    m.multiply(new THREE.Matrix4().makeRotationX(spread));
    lens.forEach((len, j) => {
      m.multiply(new THREE.Matrix4().makeRotationZ(-s * curl[j] * (fist ? 1 : 1 + fi * 0.12)));
      seg(m, len * k, r * k * (1 - j * 0.08));
      m.multiply(new THREE.Matrix4().makeTranslation(0, -len * k, 0));
    });
  });
  // thumb: from the base of the palm, angled forward and across
  let tm = new THREE.Matrix4().makeTranslation(-s * 0.008 * k, -0.026 * k, 0.033 * k);
  const tdir = fist ? [-s * 1.35, 0.05] : [-s * 0.35, 0.62]; // [toward palm, forward]
  tm.multiply(new THREE.Matrix4().makeRotationX(tdir[1])); tm.multiply(new THREE.Matrix4().makeRotationZ(tdir[0]));
  [[0.034, 0.0125], [0.028, 0.0108], [0.022, 0.0098]].forEach(([len, r], j) => {
    if (j) tm.multiply(new THREE.Matrix4().makeRotationZ(-s * (fist ? 1.0 : 0.18)));
    seg(tm, len * k, r * k); tm.multiply(new THREE.Matrix4().makeTranslation(0, -len * k, 0));
  });
  const g = mergeGeometries(parts.map(q => { q.deleteAttribute('uv'); return q.index ? q : q; }));
  return handCache[key] = g;
}

export class Humanoid {
  constructor(o = {}) {
    const infected = !!o.shamble || !!o.infected;
    this.opts = o; this.infected = infected;
    const skin = new THREE.MeshStandardMaterial({ color: o.skin ?? 0xc89a7a, roughness: infected ? 0.75 : 0.55 });
    const shirt = cloth(o.shirt ?? 0x4a5a3a, infected), pants = cloth(o.pants ?? 0x3a3a44, infected);
    const shoes = new THREE.MeshStandardMaterial({ color: o.shoes ?? 0x2a2018, roughness: 0.65 }), sole = cm(0x151210, 0.9);
    const hair = new THREE.MeshStandardMaterial({ color: o.hair ?? 0x2a1a10, roughness: 0.8 });
    const jacketM = o.jacket ? cloth(o.jacket, infected) : null;
    this.mats = { skin, shirt: jacketM || shirt, pants, shoes };
    this.root = new THREE.Group();
    this.body = new THREE.Group(); this.root.add(this.body);
    const S = o.scale ?? 1; this.body.scale.setScalar(S);
    // bones
    const bones = {};
    for (const [n, parent, x, y, z] of REST) {
      const b = new THREE.Bone(); b.name = n;
      const pp = parent ? REST_POS[parent] : new THREE.Vector3(0, 0, 0);
      b.position.set(x - pp.x, y - pp.y, z - pp.z);
      if (parent) bones[parent].add(b);
      bones[n] = b;
    }
    this.bones = bones;
    // skinned body: one surface, materials per region
    const G = bodyGeometries(o);
    const top = jacketM || shirt, sleeve = jacketM || (o.longSleeves !== false ? shirt : skin);
    const parts = [[G.lower, pants], [G.legL, pants], [G.legR, pants], [G.upper, top], [G.uaL, top], [G.uaR, top], [G.faL, jacketM || (infected ? skin : sleeve)], [G.faR, jacketM || (infected ? skin : sleeve)], [G.neck, skin]];
    const mats = [...new Set(parts.map(p => p[1]))];
    const geo = mergeGeometries(parts.map(p => p[0]), true);
    // remap geometry groups to the material list
    geo.groups.forEach((gr, i) => { gr.materialIndex = mats.indexOf(parts[i][1]); });
    const sk = new THREE.SkinnedMesh(geo, mats); sk.castShadow = true; sk.receiveShadow = true; sk.frustumCulled = false;
    sk.add(bones.hips);
    this.body.add(sk);
    sk.updateMatrixWorld(true);
    sk.bind(new THREE.Skeleton(REST.map(r => bones[r[0]])));
    this.skin = sk;
    // aliases used by the rest of the game
    this.hips = bones.hips; this.spine = bones.spine; this.chest = bones.chest; this.neck = bones.neck; this.head = bones.head;
    this.armL = { sh: bones.shL, el: bones.elL, hand: bones.haL }; this.armR = { sh: bones.shR, el: bones.elR, hand: bones.haR };
    this.legL = { th: bones.thL, kn: bones.knL, ft: bones.ftL }; this.legR = { th: bones.thR, kn: bones.knR, ft: bones.ftR };
    // head
    const H = bones.head, fem = !!o.female;
    H.add(mesh(headGeometry(fem), skin));
    const nose = new THREE.SphereGeometry(1, 10, 8); nose.scale(0.016, 0.026, 0.02); const pn = nose.attributes.position;
    for (let i = 0; i < pn.count; i++) if (pn.getY(i) < 0) pn.setZ(i, pn.getZ(i) + 0.012 * (-pn.getY(i) / 0.026));
    nose.computeVertexNormals(); H.add(mesh(nose, skin, 0, 0.094, 0.098));
    for (const sx of [-1, 1]) {
      const ear = ellip(0.012, 0.027, 0.02, 10, 8); H.add(mesh(ear, skin, sx * 0.088, 0.105, -0.006));
      const eyeW = mesh(ellip(0.0135, 0.0105, 0.008, 12, 10), infected ? cm(0xb8b090, 0.4) : cm(0xf2ede6, 0.25), sx * 0.034, 0.118, 0.087);
      H.add(eyeW);
      const irisM = infected ? new THREE.MeshStandardMaterial({ color: o.eyes ?? 0xd0c060, emissive: o.eyes ?? 0xd0c060, emissiveIntensity: o.eyes === 0xc02010 ? 2.4 : 1.1 }) : cm(o.eyes ?? 0x4a3420, 0.2);
      H.add(mesh(ellip(0.0065, 0.0065, 0.004, 10, 8), irisM, sx * 0.034, 0.118, 0.0945));
      const lid = mesh(ellip(0.015, 0.006, 0.009, 10, 6), skin, sx * 0.034, 0.127, 0.088); H.add(lid); // upper lid gives the eye a shape
      const brow = mesh(ellip(0.02, 0.0045, 0.006, 8, 6), hair, sx * 0.035, 0.141, 0.093); brow.rotation.z = sx * -0.12; H.add(brow);
    }
    const lips = ellip(0.02, 0.0055, 0.008, 12, 6); H.add(mesh(lips, cm(infected ? 0x4a2020 : (fem ? 0xa85a5a : 0x9a6458), 0.5), 0, 0.058, 0.092));
    const hg = hairGeometry(o.hairStyle || (o.beard ? 'short' : fem ? 'ponytail' : 'short'), fem); if (hg && !o.bald) H.add(mesh(hg, hair));
    if (o.beard) { const bd = new THREE.SphereGeometry(1, 22, 12, -Math.PI * 0.1, Math.PI * 1.2, Math.PI * 0.6, Math.PI * 0.36); bd.rotateY(Math.PI * 0.4); bd.scale(0.086, 0.1, 0.094); bd.translate(0, 0.078, 0.012); H.add(mesh(bd, hair)); H.add(mesh(ellip(0.026, 0.006, 0.008), hair, 0, 0.066, 0.094)); }
    if (o.mask) { const mk = new THREE.CylinderGeometry(0.094, 0.082, 0.07, 18, 1, true, -Math.PI * 0.62, Math.PI * 1.24); H.add(mesh(mk, cloth(0x5a1a1a), 0, 0.06, 0.012)); }
    this.hatSlot = new THREE.Group(); this.hatSlot.position.y = 0.2; H.add(this.hatSlot);
    this.setHat(o.hat);
    for (const [sb, s] of [[bones.shL, 1], [bones.shR, -1]]) sb.add(mesh(ellip(0.05, 0.056, 0.058, 18, 14), top, -s * 0.004, -0.04, -0.004)); // deltoid caps the shoulder
    // hands: relaxed and gripping versions, swapped when something is held
    this.hands = [];
    for (const [hb, s] of [[bones.haL, 1], [bones.haR, -1]]) {
      const relaxed = mesh(handGeometry(s, false, fem), skin), fist = mesh(handGeometry(s, true, fem), skin);
      fist.visible = false; hb.add(relaxed, fist); this.hands.push({ relaxed, fist });
    }
    // shoes
    for (const fb of [bones.ftL, bones.ftR]) {
      const shoe = new THREE.CapsuleGeometry(0.045, 0.15, 6, 12); shoe.rotateX(Math.PI / 2); shoe.scale(1.05, 0.85, 1);
      const sp = shoe.attributes.position; for (let i = 0; i < sp.count; i++) if (sp.getY(i) < -0.012) sp.setY(i, -0.012); shoe.computeVertexNormals();
      fb.add(mesh(shoe, shoes, 0, -0.035, 0.05)); fb.add(mesh(new THREE.BoxGeometry(0.095, 0.02, 0.25), sole, 0, -0.057, 0.05));
      fb.add(mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.08, 14), shoes, 0, 0.0, 0.0));
    }
    // clothing details riding the bones
    const belt = mesh(new THREE.TorusGeometry(0.152, 0.016, 6, 24), cm(0x2a2016, 0.6), 0, 0.05, 0.005); belt.rotation.x = Math.PI / 2; belt.scale.set(1, 0.74, 1); bones.hips.add(belt);
    bones.hips.add(mesh(new THREE.BoxGeometry(0.04, 0.03, 0.01), cm(0x9a8a5a, 0.3), 0, 0.05, 0.118));
    if (jacketM) {
      const collar = new THREE.TorusGeometry(0.07, 0.022, 8, 18, Math.PI * 1.6); collar.rotateX(Math.PI / 2); collar.rotateY(Math.PI * 0.7);
      bones.chest.add(mesh(collar, jacketM, 0, 0.165, -0.005));
      bones.chest.add(mesh(new THREE.BoxGeometry(0.008, 0.38, 0.006), cm(0x8a8a8a, 0.35), 0, -0.04, 0.124)); // zip
      for (const sx of [-1, 1]) bones.chest.add(mesh(new THREE.BoxGeometry(0.075, 0.06, 0.014), jacketM, sx * 0.085, -0.24, 0.112));
    }
    if (o.backpack) {
      const bpM = cloth(0x4a3e2a);
      const bp = new THREE.CapsuleGeometry(0.13, 0.18, 6, 14); bp.scale(1.15, 1, 0.55); bones.chest.add(mesh(bp, bpM, 0, -0.04, -0.2));
      const pk = new THREE.CapsuleGeometry(0.08, 0.05, 4, 10); pk.scale(1.2, 1, 0.5); bones.chest.add(mesh(pk, bpM, 0, -0.14, -0.27));
      const roll = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 14), cloth(0x5a6a4a), 0, 0.15, -0.2); roll.rotation.z = Math.PI / 2; bones.chest.add(roll);
      for (const sx of [-1, 1]) { const st = mesh(new THREE.BoxGeometry(0.035, 0.36, 0.012), cm(0x2a2416, 0.8), sx * 0.09, 0.0, 0.122); st.rotation.x = -0.08; bones.chest.add(st); }
    }
    this.tool = new THREE.Group(); this.tool.position.set(0, -0.075, 0.02); bones.haR.add(this.tool);
    this.offhand = new THREE.Group(); this.offhand.position.set(0, -0.075, 0.02); bones.haL.add(this.offhand);
    this.action = null; this.actionT = 0; this.phase = Math.random() * 6; this.cur = {}; this.w = { move: 0, crouch: 0, air: 0, swim: 0, act: 0 };
    this.dead = 0; this.shamble = !!o.shamble; this.t = Math.random() * 10;
  }
  setHat(type) {
    this.hatSlot.clear();
    if (!type) return;
    let m;
    if (type === 'beanie') { m = new THREE.Mesh(new THREE.SphereGeometry(0.108, 18, 10, 0, 6.3, 0, 1.75), cm(0x7a2a22)); m.scale.set(0.95, 1.1, 1.08); m.position.y = -0.075; }
    else if (type === 'hard_hat') { m = new THREE.Mesh(new THREE.SphereGeometry(0.118, 18, 10, 0, 6.3, 0, 1.6), cm(0xd0a020, 0.45)); m.position.y = -0.07; const br = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 20), cm(0xd0a020, 0.45)); br.position.y = 0.0; m.add(br); }
    else if (type === 'mil_helmet') { m = new THREE.Mesh(new THREE.SphereGeometry(0.122, 18, 10, 0, 6.3, 0, 1.68), cm(0x4a5a3a, 0.7)); m.position.y = -0.075; }
    else if (type === 'cap') { m = new THREE.Mesh(new THREE.SphereGeometry(0.104, 18, 10, 0, 6.3, 0, 1.5), cm(0x2a3a5a)); m.position.y = -0.065; const v = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.01, 16, 1, false, -Math.PI * 0.5, Math.PI), cm(0x2a3a5a)); v.position.set(0, 0.0, 0.07); v.scale.z = 0.9; m.add(v); }
    if (m) { m.castShadow = true; this.hatSlot.add(m); }
  }
  setColors(body, legs) { if (body) this.mats.shirt.color.set(body); if (legs) this.mats.pants.color.set(legs); }
  play(action, dur = 0.6) { this.action = action; this.actionT = 0; this.actionDur = dur; }
  // locomotion + overlays -> target channel values
  basePose(dt, st) {
    const w = this.w, sp = st.speed, T = {};
    const k = (r) => damp(dt, r);
    w.move += ((sp > 0.15 ? 1 : 0) - w.move) * k(7); w.crouch += ((st.crouch ? 1 : 0) - w.crouch) * k(9);
    w.air += ((st.ground ? 0 : 1) - w.air) * k(9); w.swim += ((st.swim ? 1 : 0) - w.swim) * k(5);
    // stride-matched cadence so feet don't skate
    const stride = this.shamble ? 0.55 : 0.68 + Math.min(sp, 8) * 0.075;
    this.phase += dt * Math.PI * Math.max(sp, 0.0) / stride;
    this.t += dt;
    const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
    const run = Math.min(1, sp / 4.5), spr = Math.max(0, Math.min(1, (sp - 5) / 2));
    const A = w.move * (1 - w.air) * (1 - w.swim), crouch = w.crouch, air = w.air;
    const aHip = (0.38 + run * 0.3 + spr * 0.2) * A * (1 - crouch * 0.35), aArm = (0.22 + run * 0.5 + spr * 0.2) * A;
    const lean = (run * 0.16 + spr * 0.26) * A + crouch * 0.38 + (this.shamble ? 0.32 : 0);
    const legs = (sg, drag) => {
      const ss = sg * s, swingPhase = Math.max(0, Math.sin(ph + (sg > 0 ? 0 : Math.PI) - 0.6));
      return { th: [-ss * aHip * drag - crouch * 0.95 - air * 0.55, 0, sg * (this.shamble ? 0.07 : 0.02)], kn: 0.06 + swingPhase * (0.7 + run * 0.65) * A * drag + crouch * 1.55 + air * 1.0, ft: [Math.max(0, ss) * 0.25 * A - Math.max(0, -ss) * 0.35 * A * run - crouch * 0.55 + air * 0.3, 0, 0] };
    };
    const L = legs(1, this.shamble ? 0.6 : 1), R = legs(-1, 1);
    T.thL = L.th; T.knL = L.kn; T.ftL = L.ft; T.thR = R.th; T.knR = R.kn; T.ftR = R.ft;
    const bob = -Math.abs(c) * 0.035 * A * (0.6 + run * 0.6);
    T.hy = bob - crouch * 0.3 - w.swim * 0.2 + (this.shamble ? Math.sin(ph * 2) * 0.015 : 0);
    T.hips = [0, s * 0.11 * A, c * 0.045 * A + (this.shamble ? Math.sin(ph) * 0.06 : 0)];
    const breath = Math.sin(this.t * 1.7) * 0.02 * (1 - A);
    T.spine = [lean * 0.6 + w.swim * 0.9, -s * 0.13 * A, -c * 0.03 * A];
    T.chest = [lean * 0.4 + breath, -s * 0.09 * A, 0];
    T.neck = [0.14 - lean * 0.55 - (st.lookPitch || 0) * 0.45 + (this.shamble ? 0.3 : 0), s * 0.08 * A + (this.shamble ? Math.sin(this.t * 0.8) * 0.2 : 0), this.shamble ? 0.18 : 0];
    // arms swing against the legs, more elbow as you speed up
    const idleZ = 0.07 + (1 - A) * 0.02;
    T.shL = [s * aArm, 0, idleZ + air * 0.5]; T.shR = [-s * aArm, 0, -idleZ - air * 0.5];
    T.elL = -0.22 - run * 1.2 * A - Math.max(0, -s) * (0.3 - run * 0.1) * A; T.elR = -0.22 - run * 1.2 * A - Math.max(0, s) * (0.3 - run * 0.1) * A;
    T.haL = 0; T.haR = 0;
    if (air > 0.3) { T.shL[0] -= air * 0.7; T.shR[0] -= air * 0.7; }
    if (this.shamble) { T.shL = [-1.3 + s * 0.12, 0.1, 0.18]; T.shR = [-1.2 - s * 0.12, -0.1, -0.18]; T.elL = -0.25; T.elR = -0.4; }
    if (w.swim > 0.5) { const sw = Math.sin(this.t * 3); T.shL = [-2.6 + sw * 0.9, 0, 0.45]; T.shR = [-2.6 - sw * 0.9, 0, -0.45]; T.elL = -0.3; T.elR = -0.3; T.thL = [Math.sin(this.t * 6) * 0.4, 0, 0.05]; T.thR = [-Math.sin(this.t * 6) * 0.4, 0, -0.05]; }
    if (st.holding && !this.shamble) { T.shR = [T.shR[0] * 0.4 - 0.3, 0, -0.1]; T.elR = Math.min(T.elR, -0.75); T.haR = -0.15; }
    if (st.aim === 'bow') { T.shL = [-1.5, 0.35, 0.05]; T.elL = -0.05; T.shR = [-1.45, -0.55, -0.2]; T.elR = -1.5; T.chest = [T.chest[0], 0.35, 0]; T.spine[1] = 0.1; }
    else if (st.aim === 'gun') { T.shR = [-1.48 - (st.lookPitch || 0) * 0.6, 0.05, -0.05]; T.elR = -0.08; T.shL = [-1.38 - (st.lookPitch || 0) * 0.6, 0.62, 0.1]; T.elL = -0.55; T.chest = [T.chest[0], 0.12, 0]; }
    if (st.block) { T.shR = [-1.95, 0.25, -0.5]; T.elR = -1.55; T.shL = [-1.8, -0.25, 0.55]; T.elL = -1.65; T.chest = [0.08, 0.15, 0]; T.spine[0] += 0.08; }
    if (st.charging) { T.shR = [-2.8, 0.35, -0.35]; T.elR = -1.25; T.haR = -0.5; T.shL = [-0.7, 0, 0.3]; T.elL = -0.9; T.chest = [-0.1, 0.55, 0]; T.spine[0] -= 0.06; T.hips = [0, 0.15, 0]; }
    if (st.fishing) { T.shR = [-1.15, 0.1, -0.1]; T.elR = -0.55; T.shL = [-1.0, 0.45, 0.1]; T.elL = -0.75; }
    return T;
  }
  update(dt, st) {
    if (this.hands) { const gl = this.offhand.children.length > 0 || (this.twoHanded && this.tool.children.length > 0), gr = this.tool.children.length > 0; const [L, R] = this.hands; L.fist.visible = gl; L.relaxed.visible = !gl; R.fist.visible = gr; R.relaxed.visible = !gr; }
    const T = this.basePose(dt, st);
    // action clip blended over the base pose with a quick fade in and out
    if (this.action) {
      this.actionT += dt / this.actionDur;
      const t = Math.min(1, this.actionT);
      let name = this.action;
      if (name === 'swing' && this.twoHanded) name = 'chop';
      const clip = CLIPS[name];
      if (clip) {
        const out = {}; sampleClip(clip, t, T, out);
        const wgt = Math.min(1, t / 0.08) * Math.min(1, (1 - t) / 0.12 + 0.0001);
        const full = name === 'gather' || name === 'roll' || name === 'hit';
        for (const ch in out) {
          if (LOWER.has(ch) && !full) continue;
          const a = T[ch], b = out[ch];
          T[ch] = Array.isArray(b) ? b.map((v, j) => (a ? a[j] : 0) + (v - (a ? a[j] : 0)) * Math.min(1, wgt * 1.2)) : (a ?? 0) + (b - (a ?? 0)) * Math.min(1, wgt * 1.2);
        }
      }
      if (this.actionT >= 1) this.action = null;
    }
    // critically damped follow on every channel removes pops between states
    const r = damp(dt, this.action ? 26 : 16), cur = this.cur;
    for (const ch in T) {
      const v = T[ch];
      if (Array.isArray(v)) { const c = cur[ch] || (cur[ch] = v.slice()); for (let j = 0; j < 3; j++) c[j] += (v[j] - c[j]) * r; }
      else cur[ch] = (cur[ch] ?? v) + (v - (cur[ch] ?? v)) * r;
    }
    const set3 = (b, v) => b.rotation.set(v[0], v[1], v[2]);
    set3(this.hips, cur.hips); this.hips.position.y = 0.95 + cur.hy;
    set3(this.spine, cur.spine); set3(this.chest, cur.chest); set3(this.neck, cur.neck);
    set3(this.armL.sh, cur.shL); set3(this.armR.sh, cur.shR); this.armL.el.rotation.x = cur.elL; this.armR.el.rotation.x = cur.elR;
    this.armL.hand.rotation.x = cur.haL; this.armR.hand.rotation.x = cur.haR;
    set3(this.legL.th, cur.thL); set3(this.legR.th, cur.thR); this.legL.kn.rotation.x = cur.knL; this.legR.kn.rotation.x = cur.knR;
    set3(this.legL.ft, cur.ftL); set3(this.legR.ft, cur.ftR);
    // forward roll pivots the whole body about its centre
    if (this.action === 'roll') {
      const a = Math.min(1, this.actionT) * Math.PI * 2, c0 = 0.45;
      this.body.rotation.x = a; this.body.position.set(0, c0 - c0 * Math.cos(a), -c0 * Math.sin(a) + Math.min(1, this.actionT) * 0.0);
    } else if (!st.dead) { this.body.rotation.x = 0; this.body.position.set(0, 0, 0); }
    if (st.dead) { this.dead = Math.min(1, this.dead + dt * 1.8); } else this.dead = Math.max(0, this.dead - dt * 3);
    if (this.dead > 0) { const e = this.dead * this.dead * (3 - 2 * this.dead); this.body.rotation.x = -e * Math.PI / 2; this.body.position.y = e * 0.18; this.body.position.z = -e * 0.55; }
  }
}

// Hand-held item meshes
const toolCache = {};
export function toolMesh(kind) {
  const g = new THREE.Group();
  const wood = cm(0x6a4a2a), stone = cm(0x7a7a72), metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.8 });
  const handle = (len, r = 0.025, m = wood) => { const h = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m); h.rotation.x = Math.PI / 2; h.position.z = len / 2 - 0.1; h.castShadow = true; return h; };
  const add = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); };
  switch (kind) {
    case 'axe': case 'axe2': { g.add(handle(0.7)); add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.14), kind === 'axe' ? stone : metal), 0, 0.06, 0.5); break; }
    case 'pick': case 'pick2': { g.add(handle(0.7)); add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.5), kind === 'pick' ? stone : metal), 0, 0.0, 0.52, Math.PI / 2, 0, 0); break; }
    case 'hammer': { g.add(handle(0.45)); add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.18), metal), 0, 0, 0.34, Math.PI / 2, 0, 0); break; }
    case 'club': { add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 0.7, 6), wood), 0, 0, 0.25, Math.PI / 2, 0, 0); break; }
    case 'bat': { add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.02, 0.85, 8), cm(0xa07a4a)), 0, 0, 0.32, Math.PI / 2, 0, 0); break; }
    case 'spear': { g.add(handle(1.6, 0.022)); add(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 4), stone), 0, 0, 1.6, Math.PI / 2, 0, 0); break; }
    case 'machete': { g.add(handle(0.15, 0.025, cm(0x222222))); add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.55), metal), 0, 0.01, 0.35); break; }
    case 'torch': { g.add(handle(0.5, 0.03)); const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 })); add(f, 0, 0, 0.45, Math.PI / 2, 0, 0); g.userData.flame = f; break; }
    case 'bow': { const arc = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.018, 4, 16, Math.PI * 0.8), wood); arc.rotation.set(0, Math.PI / 2, Math.PI / 2 + Math.PI * 0.1); arc.position.set(0, 0, 0.0); g.add(arc); break; }
    case 'crossbow': { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.6), wood); st.position.z = 0.2; g.add(st); const bow = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.015, 4, 12, Math.PI * 0.75), metal); bow.rotation.set(Math.PI / 2, 0, Math.PI * 0.125 + Math.PI); bow.position.z = 0.45; g.add(bow); g.traverse(o => o.castShadow = true); break; }
    case 'shotgun': case 'rifle': {
      const len = kind === 'rifle' ? 0.95 : 0.75;
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len * 0.7, 8), cm(0x2a2a2a, 0.35)), 0, 0.04, len * 0.42, Math.PI / 2, 0, 0);
      if (kind === 'shotgun') add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, len * 0.4, 8), cm(0x4a3020, 0.6)), 0, 0.0, len * 0.35, Math.PI / 2, 0, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.09, 0.32), cm(0x5a3a20, 0.6)), 0, -0.02, -0.08, 0.15, 0, 0);
      add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.22), cm(0x222222, 0.4)), 0, 0.03, 0.12);
      if (kind === 'rifle') add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.26, 10), cm(0x111111, 0.3)), 0, 0.1, 0.12, Math.PI / 2, 0, 0);
      break;
    }
    case 'flashlight': { add(new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.22, 10), cm(0x2a2a2a, 0.4)), 0, 0, 0.08, Math.PI / 2, 0, 0); const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xfff4c0, emissive: 0xfff0c0, emissiveIntensity: 1 })); add(lens, 0, 0, 0.21, Math.PI / 2, 0, 0); break; }
    case 'rod': { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.016, 1.8, 6), wood); r.rotation.x = Math.PI / 2 - 0.5; r.position.set(0, 0.4, 0.7); r.castShadow = true; g.add(r); add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10), metal), 0.04, 0, 0.12, 0, 0, Math.PI / 2); break; }
    case 'pistol': { add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.22), cm(0x2a2a2a, 0.4)), 0, 0.03, 0.1); add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.05), cm(0x3a2a1a)), 0, -0.03, 0.0, 0.2, 0, 0); break; }
    default: break;
  }
  return g;
}
