// World layout: terrain height, river, lake, roads, building lots, towns.
import { Simplex, mulberry32, smoothstep, lerp, clamp } from './noise.js';

export const WORLD_HALF = 1024;
export const CHUNK = 64;
export const WATER_LEVEL = 0;
const S = new Simplex(1337);
const S2 = new Simplex(4242);

export function riverX(z) { return 230 + 120 * Math.sin(z * 0.0031) + 45 * Math.sin(z * 0.0083 + 1.3); }
export function riverWidth(z) { return 13 + 5 * Math.sin(z * 0.011 + 2); }
const LAKE = { x: -470, z: 360, r: 85 };

export function baseHeight(x, z) {
  const n = S.fbm(x * 0.0011, z * 0.0011, 5);
  let h = 12 + n * 20;
  const hillMask = smoothstep(0.0, 0.6, S2.noise(x * 0.0009 + 50, z * 0.0009 - 20));
  h += S.ridged(x * 0.0028 + 100, z * 0.0028, 4) * 26 * hillMask;
  h += S2.fbm(x * 0.02, z * 0.02, 2) * 1.2; // small bumps
  const north = smoothstep(-520, -880, z);
  h += north * (35 + S.ridged(x * 0.0042, z * 0.0042, 4) * 75);
  const d = Math.max(Math.abs(x), Math.abs(z));
  h += smoothstep(860, 1010, d) * 110;
  // river valley
  const rx = riverX(z), rw = riverWidth(z), dist = Math.abs(x - rx);
  const v = smoothstep(rw + 80, rw + 5, dist);
  h = lerp(h, Math.min(h, 3.5), v * 0.85);
  const bed = smoothstep(rw + 16, rw - 5, dist);
  h = lerp(h, -3.2, bed * bed * (1.6 - 0.6 * bed));
  // lake
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  h = lerp(h, Math.min(h, 3), smoothstep(LAKE.r + 70, LAKE.r, ld) * 0.9);
  h = lerp(h, -4, smoothstep(LAKE.r, LAKE.r - 35, ld));
  return h;
}

// ---------- Roads ----------
const ROAD_DEFS = [
  { name: 'Highway 9', w: 7, pts: [[-1000, -210], [-760, -170], [-600, -150], [-420, -90], [-240, -50], [-60, -5], [120, 30], [300, 50], [480, 90], [650, 120], [830, 90], [1000, 100]] },
  { name: 'North Road', w: 4.5, pts: [[-60, -5], [-90, -200], [-120, -380], [-160, -520], [-230, -680], [-300, -800], [-330, -870]] },
  { name: 'South Road', w: 4.5, pts: [[-60, -5], [-20, 120], [30, 230], [20, 400], [-60, 560], [-160, 700], [-250, 820]] },
  { name: 'Quarry Road', w: 4.5, pts: [[650, 120], [700, -40], [740, -220], [760, -380]] },
  { name: 'Lake Road', w: 4, pts: [[-20, 120], [-180, 220], [-330, 290], [-400, 330]] },
];
export const roads = [];   // polylines with heights
export const segments = []; // {ax,az,bx,bz,ha,hb,w,bridge,road}
const GRID = 64;
const segGrid = new Map(), zoneGrid = new Map();
const gkey = (i, j) => i * 100000 + j;

function subdivide(pts, step) {
  const out = [];
  // Catmull-Rom smoothing
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

function buildRoads() {
  ROAD_DEFS.forEach((def, ri) => {
    const pts = subdivide(def.pts, 8);
    const raw = pts.map(p => baseHeight(p[0], p[1]));
    // smooth heights
    let hs = raw.slice();
    for (let pass = 0; pass < 3; pass++) {
      const nh = hs.slice();
      for (let i = 0; i < hs.length; i++) {
        let s = 0, c = 0;
        for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < hs.length) { s += hs[j]; c++; } }
        nh[i] = s / c;
      }
      hs = nh;
    }
    // bridges: where raw terrain dips near/below water
    const bridge = raw.map(h => h < 2.2);
    for (let i = 0; i < pts.length; i++) {
      if (!bridge[i]) { hs[i] = Math.max(hs[i], 1.6); continue; }
    }
    // for runs of bridge points, interpolate deck between the endpoints
    let i = 0;
    while (i < pts.length) {
      if (bridge[i]) {
        let j = i; while (j < pts.length && bridge[j]) j++;
        const a = Math.max(0, i - 1), b = Math.min(pts.length - 1, j);
        const ha = Math.max(hs[a], 4.5), hb = Math.max(hs[b], 4.5);
        hs[a] = ha; hs[b] = hb;
        for (let k = i; k < j; k++) { const t = (k - a) / (b - a); hs[k] = lerp(ha, hb, t) + Math.sin(t * Math.PI) * 1.2; }
        i = j;
      } else i++;
    }
    const road = { name: def.name, w: def.w, pts, hs, bridge, index: ri };
    roads.push(road);
    for (let k = 0; k < pts.length - 1; k++) {
      const seg = { ax: pts[k][0], az: pts[k][1], bx: pts[k + 1][0], bz: pts[k + 1][1], ha: hs[k], hb: hs[k + 1], w: def.w,
        bridge: bridge[k] || bridge[k + 1], road: ri, idx: k };
      const si = segments.length; segments.push(seg);
      const pad = def.w + 16;
      const minI = Math.floor((Math.min(seg.ax, seg.bx) - pad) / GRID), maxI = Math.floor((Math.max(seg.ax, seg.bx) + pad) / GRID);
      const minJ = Math.floor((Math.min(seg.az, seg.bz) - pad) / GRID), maxJ = Math.floor((Math.max(seg.az, seg.bz) + pad) / GRID);
      for (let gi = minI; gi <= maxI; gi++) for (let gj = minJ; gj <= maxJ; gj++) {
        const key = gkey(gi, gj); let l = segGrid.get(key); if (!l) segGrid.set(key, l = []); l.push(si);
      }
    }
  });
}

// nearest road info
const _rq = { dist: 1e9, h: 0, seg: null, t: 0 };
export function roadQuery(x, z) {
  _rq.dist = 1e9; _rq.seg = null;
  const l = segGrid.get(gkey(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (!l) return _rq;
  for (let i = 0; i < l.length; i++) {
    const s = segments[l[i]];
    const dx = s.bx - s.ax, dz = s.bz - s.az;
    const L2 = dx * dx + dz * dz;
    let t = ((x - s.ax) * dx + (z - s.az) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = s.ax + dx * t, pz = s.az + dz * t;
    const d = Math.hypot(x - px, z - pz) - s.w;
    if (d < _rq.dist) { _rq.dist = d; _rq.seg = s; _rq.t = t; _rq.h = lerp(s.ha, s.hb, t); }
  }
  return _rq;
}

// ---------- Zones (flattened lots) ----------
export const zones = [];
function addZone(z) {
  // z: {x,z,w,d,rot}
  z.cos = Math.cos(z.rot); z.sin = Math.sin(z.rot);
  // average height over the lot to balance cut & fill
  let s = 0, n = 0;
  for (const fx of [-0.5, 0, 0.5]) for (const fz of [-0.5, 0, 0.5]) {
    const lx = fx * z.w, lz = fz * z.d;
    s += heightNoZones(z.x + lx * z.cos + lz * z.sin, z.z - lx * z.sin + lz * z.cos); n++;
  }
  z.h = Math.max(s / n, heightNoZones(z.x, z.z) - 1.5);
  z.fall = clamp(Math.max(z.w, z.d) * 0.6, 10, 32);
  const idx = zones.length; zones.push(z);
  const r = Math.hypot(z.w, z.d) / 2 + z.fall + 2;
  for (let gi = Math.floor((z.x - r) / GRID); gi <= Math.floor((z.x + r) / GRID); gi++)
    for (let gj = Math.floor((z.z - r) / GRID); gj <= Math.floor((z.z + r) / GRID); gj++) {
      const key = gkey(gi, gj); let l = zoneGrid.get(key); if (!l) zoneGrid.set(key, l = []); l.push(idx);
    }
  return z;
}
export function zoneLocal(zn, x, z) {
  const dx = x - zn.x, dz = z - zn.z;
  return [dx * zn.cos - dz * zn.sin, dx * zn.sin + dz * zn.cos];
}
export function zoneOutside(zn, x, z) {
  const [lx, lz] = zoneLocal(zn, x, z);
  const ox = Math.max(Math.abs(lx) - zn.w / 2, 0), oz = Math.max(Math.abs(lz) - zn.d / 2, 0);
  return Math.hypot(ox, oz);
}

function heightNoZones(x, z) {
  let h = baseHeight(x, z);
  const r = roadQuery(x, z);
  if (r.seg && !r.seg.bridge && r.dist < 12) {
    const w = 1 - smoothstep(0, 12, r.dist);
    h = lerp(h, r.h - 0.02, w);
  } else if (r.seg && r.seg.bridge && r.dist < 8) {
    // carve the banks under the bridge deck
    h = Math.min(h, lerp(r.h - 1.6, h, smoothstep(2, 8, r.dist)));
  }
  return h;
}

export function terrainHeight(x, z) {
  let h = heightNoZones(x, z);
  if (_rq.seg && !_rq.seg.bridge && _rq.dist < 0.8) return h;
  const l = zoneGrid.get(gkey(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (l) {
    for (let i = 0; i < l.length; i++) {
      const zn = zones[l[i]];
      const o = zoneOutside(zn, x, z);
      if (o < zn.fall) h = lerp(h, zn.h, 1 - smoothstep(0, zn.fall, o));
    }
  }
  return h;
}
export function terrainNormal(x, z, out) {
  const e = 0.6;
  const hx = terrainHeight(x + e, z) - terrainHeight(x - e, z);
  const hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  out.set(-hx, 2 * e, -hz).normalize();
  return out;
}
export function inZone(x, z, pad = 2) {
  const l = zoneGrid.get(gkey(Math.floor(x / GRID), Math.floor(z / GRID)));
  if (!l) return null;
  for (let i = 0; i < l.length; i++) { const zn = zones[l[i]]; if (zoneOutside(zn, x, z) < pad) return zn; }
  return null;
}
export function isWater(x, z) { return baseHeight(x, z) < WATER_LEVEL + 0.3 && terrainHeight(x, z) < WATER_LEVEL + 0.2; }

// ---------- Locations & buildings ----------
export const LOCATIONS = [
  { id: 'haven', name: 'Haven Camp', x: 75, z: 245, r: 40, safe: true },
  { id: 'millbrook', name: 'Millbrook', x: -40, z: 30, r: 120, danger: 1 },
  { id: 'ashford', name: 'Ashford', x: -600, z: -150, r: 150, danger: 3 },
  { id: 'pinecrest', name: 'Pinecrest', x: -160, z: -520, r: 110, danger: 2 },
  { id: 'southgate', name: 'Southgate Ruins', x: -120, z: 640, r: 120, danger: 2 },
  { id: 'checkpoint', name: 'Checkpoint Delta', x: 760, z: -400, r: 70, danger: 4 },
  { id: 'tower', name: 'Radio Tower', x: -345, z: -905, r: 40, danger: 2 },
  { id: 'lake', name: 'Silver Lake', x: LAKE.x, z: LAKE.z, r: 140, danger: 1 },
  { id: 'bridge', name: 'Iron Bridge', x: 300, z: 50, r: 60, danger: 1 },
  { id: 'quarry', name: 'Old Quarry', x: 720, z: -120, r: 90, danger: 2 },
  { id: 'raiders_east', name: 'Raider Outpost', x: 520, z: -330, r: 45, danger: 3, bandits: true },
  { id: 'raiders_south', name: 'Hollow Pines Camp', x: -420, z: 580, r: 45, danger: 3, bandits: true },
  { id: 'raiders_hwy', name: 'Highway Blockade', x: -340, z: -30, r: 40, danger: 3, bandits: true },
  { id: 'bunker', name: 'Bunker 7', x: 430, z: -560, r: 28, danger: 3 },
];
export const buildings = [];

const TYPES = {
  house:   { w: 8, d: 8, loot: 'house' },
  house2:  { w: 10, d: 12, loot: 'house' },
  cabin:   { w: 6, d: 7, loot: 'camping' },
  garage:  { w: 8, d: 7, loot: 'garage' },
  shop:    { w: 12, d: 10, loot: 'kitchen' },
  ruin:    { w: 9, d: 9, loot: 'house' },
  motel:   { w: 18, d: 8, loot: 'house' },
};

function lotFree(x, z, w, d, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const pts = [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, -d / 2], [0, d / 2], [-w / 2, 0], [w / 2, 0]];
  for (const [lx, lz] of pts) {
    const wx = x + lx * c + lz * s, wz = z - lx * s + lz * c;
    const r = roadQuery(wx, wz);
    if (r.dist < 2.5) return false;
    if (baseHeight(wx, wz) < 1.8) return false;
    if (Math.abs(wx) > 940 || Math.abs(wz) > 940) return false;
  }
  for (const b of buildings) {
    if (Math.hypot(b.x - x, b.z - z) < (Math.hypot(b.w, b.d) + Math.hypot(w, d)) / 2 + 2) return false;
  }
  return true;
}
function addBuilding(b) {
  const t = TYPES[b.type] || {};
  b.w = b.w || t.w; b.d = b.d || t.d; b.loot = b.loot || t.loot;
  b.id = 'b' + buildings.length;
  const zn = addZone({ x: b.x, z: b.z, w: b.w + 3, d: b.d + 3, rot: b.rot });
  b.h = zn.h;
  buildings.push(b);
  return b;
}

function townAlongRoad(loc, rng, types, count, spacing = 20) {
  let placed = 0;
  for (const road of roads) {
    for (let i = 0; i < road.pts.length - 1 && placed < count; i++) {
      const [px, pz] = road.pts[i];
      if (Math.hypot(px - loc.x, pz - loc.z) > loc.r) continue;
      if (road.bridge[i]) continue;
      if (rng() < 0.35) continue;
      const [qx, qz] = road.pts[i + 1];
      const dx = qx - px, dz = qz - pz, L = Math.hypot(dx, dz);
      const nx = -dz / L, nz = dx / L;
      for (const side of [1, -1]) {
        if (placed >= count) break;
        if (rng() < 0.3) continue;
        const type = types[Math.floor(rng() * types.length)];
        const t = TYPES[type];
        const off = road.w + 5 + t.d / 2 + rng() * 3;
        const x = px + nx * off * side, z = pz + nz * off * side;
        // front (local +z) faces the road
        const rot = Math.atan2(-nx * side, -nz * side);
        if (lotFree(x, z, t.w + 2, t.d + 2, rot)) { addBuilding({ type, x, z, rot, loc: loc.id }); placed++; }
      }
    }
  }
  return placed;
}

function placeSpecial(type, x, z, rot, extra = {}) {
  return addBuilding(Object.assign({ type, x, z, rot }, extra));
}

export const props = []; // cars, barrels etc. {type,x,z,rot}
export let spawnPoint = { x: 70, z: 285 };

export function generateWorld() {
  buildRoads();
  const rng = mulberry32(777);
  // special sites first
  placeSpecial('camp', 75, 245, 0, { w: 46, d: 40, loot: null });
  placeSpecial('pharmacy', -575, -125, Math.PI * 0.1, { w: 12, d: 10, loot: 'medical', quest: 'medical_supplies' });
  placeSpecial('ranger', -185, -505, 0.4, { w: 10, d: 8, loot: 'camping', quest: 'radio_manual' });
  placeSpecial('military', 760, -405, 0.15, { w: 50, d: 40, loot: 'military', quest: 'transmitter_parts' });
  placeSpecial('tower', -350, -905, 0.2, { w: 22, d: 22, loot: null });
  for (const id of ['raiders_east', 'raiders_south', 'raiders_hwy']) { const l = LOCATIONS.find(l => l.id === id); placeSpecial('banditcamp', l.x, l.z, (l.x * 0.01) % 3, { w: 34, d: 30, loot: 'raiders', camp: id }); }
  placeSpecial('gas', 40, -10, Math.PI * 0.05 + Math.PI, { w: 16, d: 12, loot: 'garage' });
  placeSpecial('quarry_shed', 735, -150, 1.2, { w: 8, d: 7, loot: 'garage', type2: 'garage' });
  // towns
  townAlongRoad(LOCATIONS[1], rng, ['house', 'house', 'house2', 'garage', 'shop'], 14);
  townAlongRoad(LOCATIONS[2], rng, ['house', 'house2', 'house2', 'garage', 'shop', 'ruin'], 18);
  townAlongRoad(LOCATIONS[3], rng, ['cabin', 'cabin', 'house'], 9);
  townAlongRoad(LOCATIONS[4], rng, ['ruin', 'ruin', 'house', 'garage'], 12);
  townAlongRoad({ id: 'lake', x: -380, z: 320, r: 70 }, rng, ['cabin', 'cabin'], 4);
  // two-storey motels on the highway through Millbrook and Ashford
  townAlongRoad(LOCATIONS[1], rng, ['motel'], 1, 30); townAlongRoad(LOCATIONS[2], rng, ['motel'], 1, 30);
  // scattered farmhouses/cabins along roads
  for (const road of roads) {
    for (let i = 3; i < road.pts.length - 3; i += 1) {
      if (rng() > 0.05) continue;
      const [px, pz] = road.pts[i];
      if (LOCATIONS.some(l => Math.hypot(l.x - px, l.z - pz) < l.r + 30)) continue;
      townAlongRoad({ id: 'wild', x: px, z: pz, r: 12 }, rng, ['house', 'cabin', 'ruin', 'garage'], 1);
    }
  }
  // random wilderness cabins
  for (let k = 0; k < 18; k++) {
    const x = (rng() - 0.5) * 1700, z = (rng() - 0.5) * 1700;
    const rot = rng() * Math.PI * 2;
    if (baseHeight(x, z) > 60) continue;
    if (lotFree(x, z, 8, 9, rot) && roadQuery(x, z).dist > 25) addBuilding({ type: 'cabin', x, z, rot, loc: 'wild' });
  }
  // props: abandoned cars along roads
  for (const road of roads) {
    for (let i = 1; i < road.pts.length - 1; i++) {
      if (rng() > 0.09) continue;
      const [px, pz] = road.pts[i], [qx, qz] = road.pts[i + 1];
      const ang = Math.atan2(qx - px, qz - pz) + (rng() - 0.5) * 0.8;
      const side = (rng() - 0.5) * road.w * 1.2;
      const L = Math.hypot(qx - px, qz - pz);
      props.push({ type: rng() < 0.75 ? 'car' : 'truck', x: px + (-(qz - pz) / L) * side, z: pz + ((qx - px) / L) * side, rot: ang, h: road.hs[i], bridge: road.bridge[i], color: Math.floor(rng() * 6), id: 'car' + props.length });
    }
  }
  return { spawn: spawnPoint };
}

export function locationAt(x, z) {
  let best = null, bd = 1e9;
  for (const l of LOCATIONS) { const d = Math.hypot(l.x - x, l.z - z); if (d < l.r && d < bd) { bd = d; best = l; } }
  return best;
}
export function dangerAt(x, z) {
  let d = 0.6;
  for (const l of LOCATIONS) { const dd = Math.hypot(l.x - x, l.z - z); if (dd < l.r * 1.3) { if (l.safe) return 0; d = Math.max(d, l.danger || 0.6); } }
  const hd = Math.hypot(x - 75, z - 245);
  if (hd < 90) d *= hd / 90;
  return d;
}
