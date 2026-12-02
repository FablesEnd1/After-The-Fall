// Creatures & infected: spawning, AI, combat
import * as THREE from 'three';
import { Humanoid, toolMesh } from './character.js';
import { resolve, groundAt, pointBlocked, raycast } from './collision.js';

// line of sight at chest height; walls, rocks, trees and structures block it (terrain too)
function occluded(a, b, dist) {
  const dx = (b.x - a.x) / dist, dy = ((b.y + 1.3) - (a.y + 1.4)) / dist, dz = (b.z - a.z) / dist;
  return raycast(a.x + dx * 0.6, a.y + 1.4 + dy * 0.6, a.z + dz * 0.6, dx, dy, dz, dist - 1.0, 0.25, 0.06) < dist - 1.1;
}
import { terrainHeight, dangerAt, roadQuery, LOCATIONS, WATER_LEVEL, inZone } from './worldgen.js';
import { forestDensity } from './world.js';
import { angleLerp, clamp } from './noise.js';
import { animalRig } from './animals.js';
import { astar } from './pathfind.js';

// Build a 1 m grid around agent and goal, mark cells whose chest-height point hits a collider, and plan.
const CELL = 1, MAXG = 56;
function planPath(from, to) {
  const minX = Math.min(from.x, to.x) - 10, minZ = Math.min(from.z, to.z) - 10;
  const w = Math.min(MAXG, Math.ceil(Math.abs(to.x - from.x) + 20)), h = Math.min(MAXG, Math.ceil(Math.abs(to.z - from.z) + 20));
  const cache = new Int8Array(w * h);
  const blocked = (i, j) => {
    const k = j * w + i; if (cache[k]) return cache[k] > 0;
    const x = minX + (i + 0.5) * CELL, z = minZ + (j + 0.5) * CELL, th = terrainHeight(x, z), air = from.y > th + 20, ty = air ? from.y : th;
    const b = (!air && ty < WATER_LEVEL - 0.8) || !!pointBlocked(x, ty + 0.9, z, 0.3) || !!pointBlocked(x, ty + 1.5, z, 0.3);
    cache[k] = b ? 1 : -1; return b;
  };
  const cl = (v, n) => Math.max(0, Math.min(n - 1, v));
  const s = [cl(Math.floor((from.x - minX) / CELL), w), cl(Math.floor((from.z - minZ) / CELL), h)];
  const gl = [cl(Math.floor((to.x - minX) / CELL), w), cl(Math.floor((to.z - minZ) / CELL), h)];
  cache[s[1] * w + s[0]] = -1; // the agent's own cell is walkable even if it is brushing a wall
  const r = astar(w, h, s, gl, blocked, { maxExpand: 2500 });
  if (!r) return null;
  return r.path.filter((_, k) => k % 2 === 0 || k === r.path.length - 1).map(([i, j]) => [minX + (i + 0.5) * CELL, minZ + (j + 0.5) * CELL]);
}

const TYPES = {
  infected: { hp: 60, walk: 0.9, run: 3.4, dmg: 10, range: 1.5, cd: 1.3, xp: 15, sight: 24, hostile: true, human: true, loot: [['cloth', 0.5, 1, 2], ['scrap', 0.35, 1, 4], ['bandage', 0.08, 1, 1], ['canned_food', 0.08, 1, 1], ['ammo', 0.04, 1, 3]] },
  runner:   { hp: 45, walk: 1.2, run: 5.6, dmg: 8, range: 1.4, cd: 0.9, xp: 22, sight: 30, hostile: true, human: true, loot: [['cloth', 0.5, 1, 2], ['scrap', 0.4, 2, 5], ['electronics', 0.05, 1, 1]] },
  brute:    { hp: 240, walk: 0.8, run: 2.7, dmg: 26, range: 2.0, cd: 1.8, xp: 70, sight: 22, hostile: true, human: true, scale: 1.35, loot: [['scrap', 0.9, 4, 10], ['metal', 0.6, 2, 5], ['medkit', 0.15, 1, 1], ['ammo', 0.25, 2, 6], ['electronics', 0.2, 1, 2]] },
  wolf:     { hp: 55, walk: 1.6, run: 6.6, dmg: 12, range: 1.6, cd: 1.0, xp: 22, sight: 30, hostile: true, quad: 'wolf', loot: [['raw_meat', 1, 1, 2], ['leather', 0.8, 1, 2]] },
  deer:     { hp: 40, walk: 1.3, run: 7.0, dmg: 0, range: 0, cd: 1, xp: 12, sight: 28, hostile: false, quad: 'deer', loot: [['raw_meat', 1, 2, 3], ['leather', 1, 1, 2]] },
  bandit:   { hp: 95, walk: 1.3, run: 4.6, dmg: 13, range: 1.6, cd: 1.5, xp: 45, sight: 36, hostile: true, human: true, bandit: true, loot: [['ammo', 0.5, 2, 6], ['rifle_ammo', 0.35, 2, 5], ['shells', 0.25, 2, 4], ['scrap', 0.8, 3, 8], ['bandage', 0.4, 1, 2], ['canned_food', 0.35, 1, 2], ['cloth', 0.5, 1, 3], ['gas_can', 0.08, 1, 1], ['pistol', 0.05, 1, 1], ['hunting_rifle', 0.04, 1, 1]] },
  bear:     { hp: 260, walk: 0.9, run: 6.0, dmg: 28, range: 2.0, cd: 1.6, xp: 80, sight: 16, hostile: false, defensive: true, territorial: 9, quad: 'bear', loot: [['raw_meat', 1, 4, 6], ['leather', 1, 3, 5]] },
  rabbit:   { hp: 10, walk: 1.5, run: 8.5, dmg: 0, range: 0, cd: 1, xp: 5, sight: 20, hostile: false, quad: 'rabbit', loot: [['raw_meat', 1, 1, 1], ['leather', 0.4, 1, 1]] },
  boar:     { hp: 80, walk: 1.0, run: 5.2, dmg: 14, range: 1.4, cd: 1.2, xp: 20, sight: 14, hostile: false, defensive: true, quad: 'boar', loot: [['raw_meat', 1, 2, 4], ['leather', 0.9, 1, 2]] },
};

// ---------- smooth quadruped rigs (deer, wolf, boar, bear, rabbit) ----------
let furTex = null;
function fur() {
  if (furTex) return furTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#e4e4e4'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1400; i++) { const x = Math.random() * 128, y = Math.random() * 128, l = 3 + Math.random() * 6; g.strokeStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${0.06 + Math.random() * 0.1})`; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 2, y + l); g.stroke(); }
  furTex = new THREE.CanvasTexture(c); furTex.wrapS = furTex.wrapT = THREE.RepeatWrapping; furTex.repeat.set(2, 2); furTex.colorSpace = THREE.SRGBColorSpace;
  return furTex;
}
const qm = {};
const qmat = (c, rough = 0.95, map = true) => qm[c + ':' + map] || (qm[c + ':' + map] = new THREE.MeshStandardMaterial({ color: c, roughness: rough, map: map ? fur() : null }));
function qmesh(g, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; return o; }
function ellip(rx, ry, rz, seg = 16) { const g = new THREE.SphereGeometry(1, seg, Math.max(8, seg * 0.6 | 0)); g.scale(rx, ry, rz); return g; }
function taper(r0, r1, len, seg = 9) { // hangs downward from origin
  const pts = []; for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector2((r0 + (r1 - r0) * t) * (1 + Math.sin(t * Math.PI) * 0.1), -t * len)); }
  pts.unshift(new THREE.Vector2(0.001, r0 * 0.5)); pts.push(new THREE.Vector2(0.001, -len - r1 * 0.4));
  const g = new THREE.LatheGeometry(pts, seg); g.computeVertexNormals(); return g;
}
const SPEC = {
  // L: leg length, body radii, colours
  deer:   { col: 0xa87c52, belly: 0xd8c4a0, dark: 0x3a2a1c, L: 0.78, bw: 0.24, bh: 0.28, bl: 0.62, neck: 0.5, head: [0.1, 0.1, 0.17], tailL: 0.12 },
  wolf:   { col: 0x8e887c, belly: 0xc8c0b0, dark: 0x3a3430, L: 0.55, bw: 0.2, bh: 0.24, bl: 0.55, neck: 0.28, head: [0.11, 0.11, 0.16], tailL: 0.45 },
  boar:   { col: 0x74604c, belly: 0x86705a, dark: 0x2e241c, L: 0.36, bw: 0.28, bh: 0.32, bl: 0.55, neck: 0.12, head: [0.14, 0.15, 0.22], tailL: 0.1 },
  bear:   { col: 0x704e34, belly: 0x80604a, dark: 0x2a1c12, L: 0.62, bw: 0.48, bh: 0.5, bl: 0.85, neck: 0.22, head: [0.2, 0.19, 0.25], tailL: 0.06 },
  rabbit: { col: 0x8a7a64, belly: 0xe0d8c8, dark: 0x3a2e24, L: 0.12, bw: 0.1, bh: 0.11, bl: 0.14, neck: 0.04, head: [0.065, 0.065, 0.08], tailL: 0.02 },
};
function quadRig(kind) {
  const P = SPEC[kind], m = qmat(P.col), mb = qmat(P.belly), md = qmat(P.dark, 0.6, false);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const L = P.L; body.position.y = L + P.bh * 0.6;
  // torso: barrel plus chest and haunch masses so the silhouette reads as an animal, not a box
  body.add(qmesh(ellip(P.bw, P.bh, P.bl), m));
  body.add(qmesh(ellip(P.bw * 1.05, P.bh * 1.08, P.bl * 0.5), m, 0, P.bh * 0.08, P.bl * 0.45));
  body.add(qmesh(ellip(P.bw * 1.0, P.bh * 0.98, P.bl * 0.45), m, 0, P.bh * 0.05, -P.bl * 0.5));
  body.add(qmesh(ellip(P.bw * 0.8, P.bh * 0.55, P.bl * 0.8), mb, 0, -P.bh * 0.45, 0));
  if (kind === 'bear') body.add(qmesh(ellip(P.bw * 0.7, P.bh * 0.5, P.bl * 0.35), m, 0, P.bh * 0.6, P.bl * 0.35)); // shoulder hump
  if (kind === 'boar') body.add(qmesh(ellip(P.bw * 0.35, P.bh * 0.35, P.bl * 0.7), md, 0, P.bh * 0.85, 0.05)); // bristly ridge
  // neck & head
  const neck = new THREE.Group(); neck.position.set(0, P.bh * 0.35, P.bl * 0.8); body.add(neck);
  const up = kind === 'deer' ? 0.85 : kind === 'boar' || kind === 'bear' ? 0.15 : kind === 'rabbit' ? 0.6 : 0.45;
  const nl = P.neck; const ng = taper(P.head[0] * 0.95, P.head[0] * 0.75, nl); ng.rotateX(-Math.PI + up); neck.add(qmesh(ng, m));
  const head = new THREE.Group(); head.position.set(0, Math.cos(up) * 0 + Math.sin(up) * nl * 0.95, Math.cos(up) * nl * 0.95); neck.add(head);
  const [hx, hy, hz] = P.head;
  head.add(qmesh(ellip(hx, hy, hz * 0.7), m, 0, 0, 0));
  const snoutL = kind === 'bear' ? hz * 0.7 : kind === 'boar' ? hz * 0.9 : kind === 'rabbit' ? hz * 0.4 : hz * 0.9;
  head.add(qmesh(ellip(hx * 0.6, hy * 0.55, snoutL), kind === 'boar' ? md : m, 0, -hy * 0.25, hz * 0.55));
  head.add(qmesh(ellip(hx * 0.28, hy * 0.22, hx * 0.2), md, 0, -hy * 0.18, hz * 0.55 + snoutL * 0.95)); // nose
  const eyeM = kind === 'wolf' ? new THREE.MeshStandardMaterial({ color: 0xd0a020, emissive: 0x402800, roughness: 0.3 }) : qmat(0x0a0806, 0.2, false);
  for (const s of [-1, 1]) head.add(qmesh(ellip(hx * 0.16, hx * 0.16, hx * 0.12), eyeM, s * hx * 0.7, hy * 0.25, hz * 0.32));
  if (kind === 'wolf' || kind === 'deer' || kind === 'rabbit') for (const s of [-1, 1]) {
    const len = kind === 'rabbit' ? 0.13 : kind === 'deer' ? 0.11 : 0.08;
    const e = new THREE.ConeGeometry(hx * (kind === 'rabbit' ? 0.25 : 0.35), len, 8); e.translate(0, len / 2, 0);
    const ear = qmesh(e, m, s * hx * 0.55, hy * 0.7, -hz * 0.15); ear.rotation.z = -s * (kind === 'rabbit' ? 0.15 : 0.45); ear.rotation.x = kind === 'rabbit' ? -0.3 : 0; head.add(ear);
  }
  if (kind === 'bear' || kind === 'boar') for (const s of [-1, 1]) head.add(qmesh(ellip(hx * 0.22, hx * 0.22, hx * 0.1), m, s * hx * 0.7, hy * 0.75, -hz * 0.1));
  if (kind === 'deer') for (const s of [-1, 1]) { // branching antlers
    const am = qmat(0xd8c8a8, 0.6, false);
    const a = new THREE.Group(); a.position.set(s * hx * 0.4, hy * 0.8, -hz * 0.1); a.rotation.z = -s * 0.35; head.add(a);
    const beam = new THREE.CylinderGeometry(0.012, 0.02, 0.38, 6); beam.translate(0, 0.19, 0); a.add(qmesh(beam, am));
    for (const [y, r] of [[0.12, 0.9], [0.24, 0.7], [0.34, 1.0]]) { const t = new THREE.CylinderGeometry(0.008, 0.013, 0.14, 5); t.translate(0, 0.07, 0); const tm = qmesh(t, am, 0, y, 0); tm.rotation.x = r * 0.9; tm.rotation.z = -s * 0.3; a.add(tm); }
  }
  if (kind === 'boar') for (const s of [-1, 1]) { const t = new THREE.ConeGeometry(0.014, 0.09, 6); t.rotateX(-1.1); head.add(qmesh(t, qmat(0xf0e8d8, 0.4, false), s * hx * 0.45, -hy * 0.35, hz * 0.85)); }
  // tail
  const tail = new THREE.Group(); tail.position.set(0, P.bh * 0.45, -P.bl * 0.92); body.add(tail);
  const tg = kind === 'rabbit' ? ellip(0.035, 0.035, 0.035) : taper(P.tailL * 0.18, P.tailL * 0.05, P.tailL); if (kind !== 'rabbit') tg.rotateX(-0.6); tail.add(qmesh(tg, kind === 'rabbit' ? mb : m));
  // legs: hip -> knee groups (animated)
  const legs = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const front = sz > 0, hip = new THREE.Group();
    hip.position.set(sx * P.bw * 0.6, -P.bh * 0.25, sz * P.bl * (front ? 0.62 : 0.66)); body.add(hip);
    const ur = P.bw * (front ? 0.36 : 0.45);
    hip.add(qmesh(taper(ur, ur * 0.55, L * 0.55), m));
    const knee = new THREE.Group(); knee.position.y = -L * 0.52; hip.add(knee);
    knee.add(qmesh(taper(ur * 0.5, ur * 0.38, L * 0.5), kind === 'deer' ? qmat(P.col) : m));
    knee.add(qmesh(ellip(ur * 0.45, ur * 0.32, ur * 0.6), md, 0, -L * 0.5, ur * 0.15)); // hoof / paw
    legs.push({ hip, knee, front, side: sx });
  }
  if (kind === 'rabbit') { for (const l of legs) if (!l.front) { l.hip.scale.set(1.3, 1.4, 1.6); } }
  return { root, body, neck, head, legs, tail, phase: Math.random() * 6, dead: 0, action: null, actionT: 0, hop: kind === 'rabbit',
    play(a, d) { this.action = a; this.actionT = 0; this.actionDur = d; },
    update(dt, st) {
      this.phase += dt * (3 + st.speed * (this.hop ? 2.4 : 1.6));
      const amp = Math.min(1, st.speed / 2) * 0.7, gallop = st.speed > 4;
      for (const l of this.legs) {
        const off = this.hop ? (l.front ? 0 : Math.PI) : (l.front ? 0 : Math.PI) + (l.side > 0 ? Math.PI * (gallop ? 0.15 : 1) : 0);
        const s = Math.sin(this.phase + off);
        l.hip.rotation.x = s * amp;
        l.knee.rotation.x = (l.front ? -1 : 1) * Math.max(0, Math.cos(this.phase + off)) * amp * 0.9;
      }
      this.body.position.y = L + P.bh * 0.6 + (this.hop ? Math.max(0, Math.sin(this.phase)) * 0.12 * amp : Math.abs(Math.sin(this.phase)) * 0.04 * amp);
      this.body.rotation.x = gallop ? Math.sin(this.phase * 2) * 0.06 : 0;
      this.neck.rotation.x = st.grazing ? 0.9 : gallop ? 0.15 : 0;
      this.tail.rotation.x = Math.sin(this.phase * 2) * 0.2;
      if (this.action) {
        this.actionT += dt / this.actionDur; const k = Math.sin(Math.min(1, this.actionT) * Math.PI);
        if (this.action === 'claw') { this.neck.rotation.x = -0.35 + k * 0.6; this.body.position.z = k * 0.35; if (kind === 'bear') this.body.rotation.x = -k * 0.5; }
        if (this.action === 'hit') this.body.rotation.z = k * 0.2;
        if (this.actionT >= 1) { this.action = null; this.body.position.z = 0; this.body.rotation.z = 0; }
      }
      if (st.dead) { this.dead = Math.min(1, this.dead + dt * 2.5); this.body.rotation.z = this.dead * Math.PI / 2; this.body.position.y = L + P.bh * 0.6 - this.dead * (L * 0.8 + P.bh * 0.2); }
    } };
}

const INFECTED_SKINS = [0x8a9a7a, 0x9a9a88, 0x7a8a6a, 0xa09080];
const INFECTED_CLOTHES = [0x4a3a2a, 0x3a4a5a, 0x5a2a2a, 0x6a6a5a, 0x2a3a2a, 0x5a5a6a];

export class Enemies {
  constructor(game) { this.game = game; this.list = []; this.spawnT = 0; this.guardSpawned = {}; this.v = new THREE.Vector3(); }
  create(type, x, z, opts = {}) {
    const T = TYPES[type];
    let rig;
    if (T.quad) rig = animalRig(T.quad, fur());
    else {
      const r = Math.random;
      if (T.bandit) rig = new Humanoid({ skin: [0xc8967a, 0xa8785a, 0x8a5a3a, 0xd8a888][Math.floor(r() * 4)], shirt: [0x3a3a3a, 0x4a3a2a, 0x2a3a2a][Math.floor(r() * 3)], pants: [0x2a2a2a, 0x3a3428, 0x2a3040][Math.floor(r() * 3)], jacket: [0x3a2a1a, 0x2a2a2a, 0x4a4a3a, 0x5a2a1a][Math.floor(r() * 4)], hair: 0x1a1210, mask: r() < 0.7, hat: ['cap', 'beanie', null, 'mil_helmet'][Math.floor(r() * 4)], beard: r() < 0.4 });
      else rig = new Humanoid({ skin: INFECTED_SKINS[Math.floor(r() * 4)], shirt: INFECTED_CLOTHES[Math.floor(r() * 6)], pants: INFECTED_CLOTHES[Math.floor(r() * 6)], hair: 0x1a1a14, eyes: type === 'runner' ? 0xc02010 : 0xd8d0a0, scale: T.scale || (0.95 + r() * 0.1), shamble: type !== 'runner', infected: true, jacket: type === 'brute' ? 0x3a3a2a : undefined, hat: type === 'brute' && r() < 0.5 ? 'mil_helmet' : r() < 0.1 ? 'cap' : null });
    }
    const y = opts.y !== undefined ? groundAt(x, opts.y + 0.6, z) : groundAt(x, terrainHeight(x, z) + 5, z);
    const e = { type, T, rig, obj: rig.root, pos: new THREE.Vector3(x, y, z), yaw: Math.random() * 6.28, hp: T.hp * (opts.hpMul || 1), maxHp: T.hp * (opts.hpMul || 1),
      state: 'wander', target: null, wanderT: 0, atkCd: 0, speed: 0, vy: 0, dead: false, deadT: 0, stuckT: 0, side: 0, home: new THREE.Vector3(x, y, z), guard: opts.guard, alertT: 0, grazing: false, soundT: Math.random() * 10 };
    if (T.bandit) {
      e.gun = opts.gun || (Math.random() < 0.78 ? (Math.random() < 0.45 ? 'rifle' : 'pistol') : 'machete');
      e.ranged = e.gun !== 'machete'; e.rig.tool.add(toolMesh(e.gun)); e.shootCd = 1 + Math.random() * 2; e.strafeT = 0;
    }
    e.obj.position.copy(e.pos);
    this.game.scene.add(e.obj);
    this.list.push(e);
    return e;
  }
  remove(e) { this.game.scene.remove(e.obj); e.obj.traverse(o => { if (o.isMesh && o.geometry) o.geometry.dispose(); }); const i = this.list.indexOf(e); if (i >= 0) this.list.splice(i, 1); }
  clear() { for (const e of this.list.slice()) this.remove(e); this.guardSpawned = {}; }
  isNight() { return this.game.env.isNight(); }
  spawnLogic(dt) {
    const g = this.game, p = g.player.pos;
    this.spawnT -= dt; if (this.spawnT > 0) return; this.spawnT = 2;
    for (const e of this.list.slice()) { if (!e.guard && e.pos.distanceTo(p) > (e.horde ? 260 : 170)) this.remove(e); if (e.guard && e.pos.distanceTo(p) > 260) this.remove(e); }
    if (g.indoors) return;
    // guards at dangerous locations
    for (const l of LOCATIONS) {
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      if (d < 200 && !this.guardSpawned[l.id] && l.danger >= 2) {
        this.guardSpawned[l.id] = true;
        if (l.bandits) { for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28, r = 4 + Math.random() * l.r * 0.55; this.create('bandit', l.x + Math.cos(a) * r, l.z + Math.sin(a) * r, { guard: l.id, gun: i === 0 ? 'rifle' : undefined }); } continue; }
        const n = { 2: 6, 3: 12, 4: 9 }[l.danger] || 4;
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28, r = Math.random() * l.r * 0.7;
          const t = l.danger >= 4 ? (i < 4 ? 'brute' : i < 6 ? 'runner' : 'infected') : l.danger >= 3 ? (i < 2 ? 'brute' : i < 5 ? 'runner' : 'infected') : (i < 1 && l.id !== 'tower' ? 'brute' : 'infected');
          this.create(t, l.x + Math.cos(a) * r, l.z + Math.sin(a) * r, { guard: l.id });
        }
      }
      if (d > 300 && this.guardSpawned[l.id] && !this.list.some(e => e.guard === l.id)) this.guardSpawned[l.id] = false; // respawn when revisited
    }
    // horde nights: every 4th night a wave hunts the player
    const night = this.isNight();
    const env = g.env, day = env.dayNumber(), hr = env.hour();
    if (day % 4 === 3 && hr > 18 && hr < 18.3 && this.hordeEve !== day) { this.hordeEve = day; g.ui.toast('Survivors on the radio warn of a horde moving in tomorrow night. Prepare your defenses.'); }
    if (day % 4 === 0 && hr > 19 && hr < 19.2 && this.hordeWarned !== day) { this.hordeWarned = day; g.ui.banner('Horde Night', 'The infected are restless tonight. Fortify your shelter.'); g.audio.play('groan', { vol: 1, pitch: 0.7 }); }
    if (day % 4 === 0 && night && hr > 21 && this.hordeDay !== day && !g.safeZone) {
      this.hordeDay = day;
      const n = Math.min(24, 6 + day);
      for (let i = 0; i < n; i++) {
        const pt = this.spawnPoint(p, 45, 70); if (!pt) continue;
        const t = i % 6 === 0 && day >= 8 ? 'brute' : i % 3 === 0 ? 'runner' : 'infected';
        const e = this.create(t, pt[0], pt[1], { hpMul: 1 + day * 0.03 }); e.state = 'chase'; e.alertT = 9999; e.horde = true;
      }
      g.ui.toast('You hear a horde approaching!');
    }
    // ambient spawns
    const danger = dangerAt(p.x, p.z);
    const hostiles = this.list.filter(e => e.T.hostile && !e.guard && !e.dead).length;
    const animals = this.list.filter(e => !e.T.human && !e.dead).length;
    const maxH = Math.floor((night ? 9 : 4) * danger * g.settings.difficulty);
    if (hostiles < maxH && Math.random() < 0.6) {
      const pt = this.spawnPoint(p, 55, 110); 
      if (pt) {
        const fd = forestDensity(pt[0], pt[1]);
        let t = 'infected';
        if (fd > 0.5 && Math.random() < 0.5) t = 'wolf';
        else if (!night && danger >= 1 && Math.random() < 0.12 && g.env.dayNumber() >= 2) t = 'bandit';
        else if (night && Math.random() < 0.3) t = 'runner';
        else if (Math.random() < 0.05 * danger) t = 'brute';
        const n = t === 'wolf' ? 2 + Math.floor(Math.random() * 2) : t === 'bandit' ? 2 + Math.floor(Math.random() * 2) : t === 'infected' && Math.random() < 0.4 ? 3 : 1;
        for (let i = 0; i < n; i++) this.create(t, pt[0] + Math.random() * 6 - 3, pt[1] + Math.random() * 6 - 3);
      }
    }
    if (animals < (night ? 2 : 6) && Math.random() < 0.4) {
      const pt = this.spawnPoint(p, 60, 120);
      if (pt && dangerAt(pt[0], pt[1]) < 1.5) {
        const fd2 = forestDensity(pt[0], pt[1]), rr = Math.random();
        const t = rr < 0.4 ? 'deer' : rr < 0.68 ? 'rabbit' : rr < 0.92 ? 'boar' : (fd2 > 0.45 ? 'bear' : 'deer');
        const n = t === 'deer' ? 1 + Math.floor(Math.random() * 3) : t === 'rabbit' ? 1 + Math.floor(Math.random() * 2) : 1;
        for (let i = 0; i < n; i++) this.create(t, pt[0] + Math.random() * 8 - 4, pt[1] + Math.random() * 8 - 4);
      }
    }
  }
  spawnPoint(p, r0, r1) {
    for (let k = 0; k < 6; k++) {
      const a = Math.random() * 6.28, r = r0 + Math.random() * (r1 - r0);
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (terrainHeight(x, z) < 1) continue;
      if (dangerAt(x, z) <= 0) continue;
      if (inZone(x, z, 0)) continue;
      if (Math.abs(x) > 960 || Math.abs(z) > 960) continue;
      return [x, z];
    }
    return null;
  }
  update(dt) {
    const g = this.game, P = g.player;
    this.spawnLogic(dt);
    const night = this.isNight();
    for (const e of this.list.slice()) {
      if (e.dead) {
        e.deadT += dt; e.rig.update(dt, { speed: 0, ground: true, dead: true });
        if (e.deadT > 40) this.remove(e);
        continue;
      }
      const T = e.T;
      const dx = P.pos.x - e.pos.x, dz = P.pos.z - e.pos.z, dist = Math.hypot(dx, dz);
      e.atkCd -= dt; e.alertT -= dt;
      // perception: sensed at ~8 Hz (staggered per agent); decisions below only read these facts
      e.stateT = (e.stateT || 0) + dt;
      e.senseT = (e.senseT ?? Math.random() * 0.12) - dt;
      const setState = (s) => { if (e.state !== s && (e.stateT > 0.4 || s === 'chase')) { e.state = s; e.stateT = 0; } };
      if (e.senseT <= 0) {
        e.senseT = 0.12 + Math.random() * 0.03;
        const sight = T.sight * (night ? 0.6 : 1) * (P.crouch ? 0.55 : 1);
        if (!P.dead && !g.safeZone) {
          const heard = dist < P.noise * (T.human ? 1 : 1.3);
          const fwdDot = (Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / (dist || 1);
          // cheap to expensive: distance, view cone, then one occlusion probe at chest height
          const inCone = dist < sight && (fwdDot > Math.cos(1.4) || dist < 5);
          const seen = inCone && (dist < 4 || !occluded(e.pos, P.pos, dist));
          e.canSee = seen;
          if (seen || heard || e.alertT > 0) {
            e.lastKnown = (e.lastKnown || new THREE.Vector3()).copy(P.pos); e.sinceSeen = 0;
            if (T.hostile && e.state !== 'chase' && e.reactT === undefined) e.reactT = dist < 6 ? 0.15 : 0.35 + Math.random() * 0.2; // fair reaction delay
            else if (!T.hostile && (!T.defensive || e.provoked)) setState(T.defensive && e.provoked ? 'chase' : 'flee');
          }
          if (T.territorial && !e.provoked && dist < T.territorial * (P.crouch ? 0.6 : 1) && !g.safeZone) { e.provoked = true; e.reactT = 0.4; g.audio.play('growl', { pos: e.pos, pitch: 0.6 }); g.ui.toast('A bear! Back away or fight.');
          }
          // give up with hysteresis: lost sight for 6 s AND well outside the enter radius
          if (e.state === 'chase' && !seen && e.sinceSeen > 6 && dist > sight * 1.4 && !e.horde) { setState('wander'); e.lastKnown = null; }
        } else if (e.state === 'chase' && !e.horde) { setState('wander'); e.lastKnown = null; e.canSee = false; }
      }
      e.sinceSeen = (e.sinceSeen ?? 99) + dt;
      if (e.reactT !== undefined) { e.reactT -= dt; if (e.reactT <= 0) { e.reactT = undefined; if (e.state !== 'chase' && (T.hostile || e.provoked)) { setState('chase'); if (T.human && !T.bandit) g.audio.play('groan', { pos: e.pos }); else if (e.type === 'wolf') g.audio.play('growl', { pos: e.pos }); } } }
      // behaviour
      let tx = 0, tz = 0, spd = 0;
      if (e.stunT > 0) { e.stunT -= dt; e.atkCd = Math.max(e.atkCd, 0.3); e.obj.position.copy(e.pos); if (dist < 70) e.rig.update(dt, { speed: 0, ground: true }); continue; }
      if (e.state === 'wander') {
        e.wanderT -= dt;
        if (e.wanderT <= 0) {
          e.wanderT = 3 + Math.random() * 6;
          if (Math.random() < 0.4) e.wdir = null;
          else { const a = Math.random() * 6.28; e.wdir = [Math.cos(a), Math.sin(a)]; if (e.guard && e.pos.distanceTo(e.home) > 25) { const hx = e.home.x - e.pos.x, hz = e.home.z - e.pos.z, l = Math.hypot(hx, hz); e.wdir = [hx / l, hz / l]; } }
          e.grazing = !T.hostile && !e.wdir && Math.random() < 0.7;
        }
        if (e.wdir) { tx = e.wdir[0]; tz = e.wdir[1]; spd = T.walk; }
      } else if (e.state === 'chase' && e.ranged && (e.canSee || e.sinceSeen < 1.5)) {
        // raiders keep their distance, strafe and shoot
        const want = e.gun === 'rifle' ? 18 : 11, nx = dx / (dist || 1), nz = dz / (dist || 1);
        e.strafeT -= dt; if (e.strafeT <= 0) { e.strafeT = 1.4 + Math.random() * 2; e.strafeDir = Math.random() < 0.5 ? 1 : -1; }
        if (dist > want + 6) { tx = nx; tz = nz; spd = T.run; }
        else if (dist < want - 6) { tx = -nx; tz = -nz; spd = T.walk * 1.4; }
        else { tx = nz * e.strafeDir; tz = -nx * e.strafeDir; spd = T.walk * 1.3; }
        e.face = Math.atan2(dx, dz);
        e.shootCd -= dt;
        if (e.canSee && e.shootCd <= 0 && dist < 50 && !P.dead) {
          e.shootCd = e.gun === 'rifle' ? 2.2 + Math.random() * 1.2 : 1.1 + Math.random() * 0.9;
          this.fire(e, dist);
        }
      } else if (e.state === 'chase') {
        // pursue the live target only while it is perceived; otherwise head for the last known position, then search
        let gx = P.pos.x, gz = P.pos.z;
        if (!e.canSee && e.sinceSeen > 0.6 && e.lastKnown && !e.horde) { gx = e.lastKnown.x; gz = e.lastKnown.z; }
        const lx = gx - e.pos.x, lz = gz - e.pos.z, ld = Math.hypot(lx, lz);
        if (ld < 1.5 && (gx !== P.pos.x || gz !== P.pos.z)) { const a = e.yaw + Math.sin(e.stateT * 0.7) * 1.5; tx = Math.sin(a); tz = Math.cos(a); spd = T.walk * 1.4; } // searching
        else { tx = lx / (ld || 1); tz = lz / (ld || 1); spd = dist > T.range * 0.8 ? T.run * (night && T.human ? 1.12 : 1) : 0; }
        if (dist < T.range && e.atkCd <= 0 && !P.dead) {
          e.atkCd = T.cd; e.rig.play('claw', 0.5);
          setTimeout(() => { if (!e.dead && !(e.stunT > 0) && Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z) < T.range + 0.6) g.damagePlayer(T.dmg, e.type, e.pos, e); }, 250);
        }
        e.grazing = false;
      } else if (e.state === 'flee') {
        e.fleeT = (e.fleeT || 0) + dt;
        tx = -dx / (dist || 1); tz = -dz / (dist || 1); spd = e.fleeT > 7 ? T.run * 0.45 : T.run; e.grazing = false; // animals tire out
        if (dist > 60) { setState('wander'); e.fleeT = 0; }
      }
      // stuck guard (game-ai skill): no 0.5 m of progress toward the goal in 2 s -> escalate a consistent wall-follow; give up after repeated failures
      if (e.state === 'chase' && spd > 0) {
        const gd = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z);
        if (e.bestD === undefined || gd < e.bestD - 0.5) { e.bestD = gd; e.progT = 0; e.stuckLvl = 0; }
        else if ((e.progT = (e.progT || 0) + dt) > 2) {
          e.progT = 0; e.stuckLvl = (e.stuckLvl || 0) + 1;
          if (!e.followSide) e.followSide = Math.random() < 0.5 ? 1 : -1;
          if (e.stuckLvl === 3) e.followSide *= -1; // try the other way round the obstacle
          e.stuckT = 1.2 + e.stuckLvl * 0.6; e.side = e.followSide * Math.min(2.3, 1.0 + e.stuckLvl * 0.3);
          // plan around the obstacle on a coarse grid; fall back to wall-following, then give up
          const goal = e.canSee || !e.lastKnown ? P.pos : e.lastKnown;
          e.path = planPath(e.pos, goal); e.pathI = 0; e.pathGoal = goal.clone(); e.pathT = 0;
          if (e.path) e.stuckT = 0;
          if (e.stuckLvl > 5 && !e.horde) { setState('wander'); e.bestD = undefined; e.stuckLvl = 0; e.lastKnown = null; e.path = null; }
        }
      } else e.bestD = undefined;
      // follow a planned path (repath if the goal moved > 2 m or every 1.5 s)
      if (e.path && e.state === 'chase') {
        e.pathT += dt;
        if (e.pathT > 1.5 || e.pathGoal.distanceTo(P.pos) > 2 && e.canSee) { e.path = planPath(e.pos, e.canSee ? P.pos : e.pathGoal); e.pathI = 0; e.pathT = 0; if (e.canSee) e.pathGoal.copy(P.pos); }
        const wp = e.path && e.path[e.pathI];
        if (wp) {
          const wx = wp[0] - e.pos.x, wz = wp[1] - e.pos.z, wd = Math.hypot(wx, wz);
          if (wd < Math.max(0.8, spd * dt)) e.pathI++;
          else { tx = wx / wd; tz = wz / wd; spd = Math.max(spd, T.run * 0.9); }
          if (e.pathI >= e.path.length || (e.canSee && dist < 4)) e.path = null;
        } else e.path = null;
      } else if (e.state !== 'chase') e.path = null;
      // obstacle avoidance
      if (spd > 0) {
        if (e.stuckT > 0) { e.stuckT -= dt; const c = Math.cos(e.side), s = Math.sin(e.side); const nx = tx * c - tz * s, nz = tx * s + tz * c; tx = nx; tz = nz; }
        const ty = Math.atan2(tx, tz);
        e.moveYaw = angleLerp(e.moveYaw ?? e.yaw, ty, Math.min(1, dt * 6));
        e.yaw = e.face !== undefined ? angleLerp(e.yaw, e.face, Math.min(1, dt * 8)) : e.moveYaw; // strafers look at you while moving
        e.face = undefined;
        const ox = e.pos.x, oz = e.pos.z;
        e.speed += (spd - e.speed) * Math.min(1, dt * 5);
        e.pos.x += Math.sin(e.moveYaw) * e.speed * dt; e.pos.z += Math.cos(e.moveYaw) * e.speed * dt;
        resolve(e.pos, T.quad ? 0.4 : 0.35 * (T.scale || 1), 1.7, 0.5);
        // water: animals/infected avoid deep water
        if (terrainHeight(e.pos.x, e.pos.z) < WATER_LEVEL - 0.8 && e.pos.y < terrainHeight(e.pos.x, e.pos.z) + 20) { e.pos.x = ox; e.pos.z = oz; e.wdir = null; e.stuckT = 1; e.side = (Math.random() < 0.5 ? 1 : -1) * 1.3; }
        const moved = Math.hypot(e.pos.x - ox, e.pos.z - oz);
        if (moved < e.speed * dt * 0.3 && e.stuckT <= 0) {
          // blocked: attack player structures if chasing
          const probe = pointBlocked(e.pos.x + Math.sin(e.yaw) * 0.7, e.pos.y + 0.9, e.pos.z + Math.cos(e.yaw) * 0.7);
          if (probe && probe.piece && e.state === 'chase' && T.dmg > 0) {
            if (e.atkCd <= 0) { e.atkCd = T.cd * 1.2; e.rig.play('claw', 0.5); g.build.damagePiece(probe.piece, T.dmg * 1.5); }
          } else { e.stuckT = 0.8 + Math.random(); e.side = (Math.random() < 0.5 ? 1 : -1) * (0.9 + Math.random() * 0.8); }
        }
        e.realSpeed = moved / dt;
      } else { e.speed *= 0.8; e.realSpeed = 0; if (e.state === 'chase') e.yaw = angleLerp(e.yaw, Math.atan2(dx, dz), Math.min(1, dt * 8)); }
      // gravity
      const gy = groundAt(e.pos.x, e.pos.y, e.pos.z, 0.3, 0.55);
      e.vy -= 20 * dt; e.pos.y += e.vy * dt;
      if (e.pos.y <= gy) { e.pos.y = gy; e.vy = 0; } else if (e.pos.y - gy < 0.4) { e.pos.y = gy; e.vy = 0; }
      // spikes
      e.obj.position.copy(e.pos); e.obj.rotation.y = e.yaw;
      if (dist < 70) e.rig.update(dt, { speed: e.realSpeed || 0, ground: true, grazing: e.grazing });
      e.obj.visible = dist < 150;
      // ambient sounds
      e.soundT -= dt;
      if (e.soundT <= 0 && dist < 35) { e.soundT = 6 + Math.random() * 10; if (T.human && !T.bandit) g.audio.play('groan', { pos: e.pos, vol: 0.5 }); else if (e.type === 'wolf' && night) g.audio.play('howl', { pos: e.pos }); }
    }
  }
  findTarget(pos, fx, fz, range) {
    let best = null, bd = range;
    for (const e of this.list) {
      if (e.dead) continue;
      const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, d = Math.hypot(dx, dz);
      if (d > range + 0.4 || Math.abs(e.pos.y - pos.y) > 2) continue;
      const dot = (dx * fx + dz * fz) / (d || 1);
      if (dot < 0.45 && d > 0.9) continue;
      if (d < bd + 0.4) { bd = d; best = e; }
    }
    return best;
  }
  raycast(o, dir, maxD) {
    let best = null;
    for (const e of this.list) {
      if (e.dead) continue;
      const s = e.T.scale || 1;
      const centers = e.T.quad ? [[0.7, 0.45, false]] : [[1.0 * s, 0.4 * s, false], [1.62 * s, 0.17 * s, true]];
      for (const [h, r, head] of centers) {
        const cx = e.pos.x - o.x, cy = e.pos.y + h - o.y, cz = e.pos.z - o.z;
        const t = cx * dir.x + cy * dir.y + cz * dir.z;
        if (t < 0 || t > maxD) continue;
        const d2 = cx * cx + cy * cy + cz * cz - t * t;
        if (d2 < r * r && (!best || t < best.d)) best = { e, d: t, head };
      }
    }
    return best;
  }
  damage(e, dmg, from, head = false) {
    const g = this.game;
    if (e.dead) return;
    if (head) dmg *= 2;
    e.hp -= dmg;
    e.rig.play('hit', 0.3);
    g.audio.play('hit', { pos: e.pos });
    const p = e.pos.clone(); p.y += e.T.quad ? 0.7 : 1.2;
    g.fx.burst(p, 0x6a0a0a, 10, 3); g.ui.damageNumber(p, Math.round(dmg), head);
    if (from) { const dx = e.pos.x - from.x, dz = e.pos.z - from.z, l = Math.hypot(dx, dz) || 1; e.pos.x += dx / l * 0.3; e.pos.z += dz / l * 0.3; }
    if (e.T.hostile || e.T.defensive) { e.state = 'chase'; e.stateT = 0; e.provoked = true; e.reactT = undefined; if (from) { e.lastKnown = (e.lastKnown || new THREE.Vector3()).copy(from); e.sinceSeen = 0; } }
    else { e.state = 'flee'; e.stateT = 0; }
    if (e.hp <= 0) this.kill(e);
  }
  kill(e) {
    const g = this.game;
    e.dead = true; e.deadT = 0;
    g.addXP(e.T.xp);
    g.events.emit('kill', e.T.bandit ? 'bandit' : e.T.human ? 'infected' : e.type, e);
    // loot bag
    const items = [];
    for (const [id, ch, a, b] of e.T.loot) if (Math.random() < ch) items.push({ id, n: a + Math.floor(Math.random() * (b - a + 1)) });
    if (!e.T.human && g.companion.perk() === 'hunter') { items.push({ id: 'raw_meat', n: 1 }, { id: 'leather', n: 1 }); }
    if (items.length) g.dropBag(e.pos.clone(), items, e.T.human ? 'Search Body' : 'Butcher Carcass');
    if (e.T.human && !e.T.bandit) g.audio.play('groan', { pos: e.pos, vol: 0.4, pitch: 0.6 });
  }
  fire(e, dist) {
    const g = this.game, P = g.player;
    e.rig.play('shoot', 0.3);
    const muzzle = new THREE.Vector3(); e.rig.armR.hand.getWorldPosition(muzzle);
    let chance = 0.72 - dist * 0.011 - (P.speed > 3.5 ? 0.2 : 0) - (P.crouch ? 0.12 : 0) - (P.dodge ? 0.5 : 0);
    if (g.vehicles.driving) chance -= Math.min(0.35, Math.abs(g.vehicles.driving.speed) * 0.02);
    chance = clamp(chance * Math.min(1.2, g.settings.difficulty), 0.06, 0.82);
    const hit = Math.random() < chance;
    const to = P.pos.clone(); to.y += 1.3;
    if (!hit) { to.x += (Math.random() - 0.5) * 3; to.y += (Math.random() - 0.3) * 1.5; to.z += (Math.random() - 0.5) * 3; }
    g.fx.tracer(muzzle, to); g.fx.muzzle(muzzle);
    g.audio.play('gun', { pos: e.pos, pitch: e.gun === 'rifle' ? 0.8 : 1.1, vol: 0.8 });
    if (hit) g.damagePlayer(e.gun === 'rifle' ? 16 : 11, 'bandit', e.pos, e);
    else g.audio.play('whiz', { vol: Math.max(0.2, 1 - dist / 40) });
    this.alertAll(e.pos, 40);
  }
  alertAll(pos, r) { for (const e of this.list) if (!e.dead && e.pos.distanceTo(pos) < r) { e.alertT = 3; } }
  countNear(pos, r) { return this.list.filter(e => !e.dead && e.T.hostile && e.pos.distanceTo(pos) < r).length; }
}
