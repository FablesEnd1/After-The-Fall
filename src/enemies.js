// Creatures & infected: spawning, AI, combat
import * as THREE from 'three';
import { Humanoid } from './character.js';
import { resolve, groundAt, pointBlocked, raycast } from './collision.js';

// line of sight at chest height; walls, rocks, trees and structures block it (terrain too)
function occluded(a, b, dist) {
  const dx = (b.x - a.x) / dist, dy = ((b.y + 1.3) - (a.y + 1.4)) / dist, dz = (b.z - a.z) / dist;
  return raycast(a.x + dx * 0.6, a.y + 1.4 + dy * 0.6, a.z + dz * 0.6, dx, dy, dz, dist - 1.0, 0.25, 0.06) < dist - 1.1;
}
import { terrainHeight, dangerAt, roadQuery, LOCATIONS, WATER_LEVEL, inZone } from './worldgen.js';
import { forestDensity } from './world.js';
import { angleLerp, clamp } from './noise.js';
import { astar } from './pathfind.js';

// Build a 1 m grid around agent and goal, mark cells whose chest-height point hits a collider, and plan.
const CELL = 1, MAXG = 56;
function planPath(from, to) {
  const minX = Math.min(from.x, to.x) - 10, minZ = Math.min(from.z, to.z) - 10;
  const w = Math.min(MAXG, Math.ceil(Math.abs(to.x - from.x) + 20)), h = Math.min(MAXG, Math.ceil(Math.abs(to.z - from.z) + 20));
  const cache = new Int8Array(w * h);
  const blocked = (i, j) => {
    const k = j * w + i; if (cache[k]) return cache[k] > 0;
    const x = minX + (i + 0.5) * CELL, z = minZ + (j + 0.5) * CELL, ty = terrainHeight(x, z);
    const b = ty < WATER_LEVEL - 0.8 || !!pointBlocked(x, ty + 0.9, z, 0.3) || !!pointBlocked(x, ty + 1.5, z, 0.3);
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
  boar:     { hp: 80, walk: 1.0, run: 5.2, dmg: 14, range: 1.4, cd: 1.2, xp: 20, sight: 14, hostile: false, defensive: true, quad: 'boar', loot: [['raw_meat', 1, 2, 4], ['leather', 0.9, 1, 2]] },
};

const qm = {};
const qmat = (c) => qm[c] || (qm[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
function quadRig(kind) {
  const col = kind === 'wolf' ? 0x5a5650 : kind === 'deer' ? 0x8a6a48 : 0x4a3a30;
  const m = qmat(col), dark = qmat(0x2a2420);
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const L = kind === 'deer' ? 0.75 : kind === 'boar' ? 0.42 : 0.55;
  const bw = kind === 'boar' ? 0.5 : 0.36, bh = kind === 'boar' ? 0.5 : 0.38, bl = kind === 'deer' ? 1.1 : kind === 'boar' ? 1.0 : 1.0;
  body.position.y = L + 0.2;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bl), m); torso.castShadow = true; body.add(torso);
  const neck = new THREE.Group(); neck.position.set(0, bh * 0.25, bl / 2); body.add(neck);
  const nk = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.2, kind === 'deer' ? 0.5 : 0.3), m); nk.position.set(0, kind === 'deer' ? 0.22 : 0.05, 0.12); nk.rotation.x = kind === 'deer' ? -0.8 : -0.2; nk.castShadow = true; neck.add(nk);
  const head = new THREE.Group(); head.position.set(0, kind === 'deer' ? 0.45 : 0.1, kind === 'deer' ? 0.28 : 0.3); neck.add(head);
  const hd = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.28), m); hd.castShadow = true; head.add(hd);
  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.22), kind === 'boar' ? dark : m); snout.position.set(0, -0.04, 0.22); head.add(snout);
  if (kind === 'wolf') for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 4), m); e.position.set(s * 0.07, 0.15, -0.05); head.add(e); }
  if (kind === 'deer') for (const s of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.4, 4), qmat(0xd8c8a8)); a.position.set(s * 0.08, 0.28, -0.05); a.rotation.z = s * 0.4; head.add(a); const b = a.clone(); b.position.set(s * 0.15, 0.4, 0.02); b.rotation.set(0.6, 0, s * 0.9); b.scale.setScalar(0.6); head.add(b); }
  if (kind === 'boar') for (const s of [-1, 1]) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.1, 4), qmat(0xe8e0d0)); t.position.set(s * 0.06, -0.04, 0.3); t.rotation.x = -1.2; head.add(t); }
  const eyeM = qmat(kind === 'wolf' ? 0xd0a020 : 0x111111);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.02), eyeM); e.position.set(s * 0.09, 0.05, 0.1); head.add(e); }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, kind === 'wolf' ? 0.45 : 0.12), m); tail.position.set(0, bh * 0.2, -bl / 2 - 0.15); tail.rotation.x = 0.5; body.add(tail);
  const legs = [];
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const hip = new THREE.Group(); hip.position.set(x * (bw / 2 - 0.06), -bh * 0.3, z * (bl / 2 - 0.12)); body.add(hip);
    const up = new THREE.Mesh(new THREE.BoxGeometry(0.1, L * 0.55, 0.12), m); up.position.y = -L * 0.27; up.castShadow = true; hip.add(up);
    const knee = new THREE.Group(); knee.position.y = -L * 0.52; hip.add(knee);
    const lo = new THREE.Mesh(new THREE.BoxGeometry(0.07, L * 0.55, 0.08), dark); lo.position.y = -L * 0.27; lo.castShadow = true; knee.add(lo);
    legs.push({ hip, knee, front: z > 0, side: x });
  }
  return { root, body, neck, head, legs, tail, phase: Math.random() * 6, dead: 0, action: null, actionT: 0,
    play(a, d) { this.action = a; this.actionT = 0; this.actionDur = d; },
    update(dt, st) {
      this.phase += dt * (3 + st.speed * 1.6);
      const amp = Math.min(1, st.speed / 2) * 0.7;
      for (const l of this.legs) {
        const off = (l.front ? 0 : Math.PI) + (l.side > 0 ? Math.PI * (st.speed > 4 ? 0.15 : 1) : 0);
        const s = Math.sin(this.phase + off);
        l.hip.rotation.x = s * amp;
        l.knee.rotation.x = (l.front ? -1 : 1) * Math.max(0, Math.cos(this.phase + off)) * amp * 0.9;
      }
      this.body.position.y = L + 0.2 + Math.abs(Math.sin(this.phase)) * 0.04 * amp;
      this.body.rotation.x = st.speed > 4 ? Math.sin(this.phase * 2) * 0.05 : 0;
      this.neck.rotation.x = st.grazing ? 0.9 : st.speed > 3 ? 0.2 : 0;
      this.tail.rotation.x = 0.5 + Math.sin(this.phase * 2) * 0.2;
      if (this.action) {
        this.actionT += dt / this.actionDur; const k = Math.sin(Math.min(1, this.actionT) * Math.PI);
        if (this.action === 'claw') { this.neck.rotation.x = -0.3 + k * 0.6; this.body.position.z = k * 0.35; }
        if (this.action === 'hit') this.body.rotation.z = k * 0.2;
        if (this.actionT >= 1) { this.action = null; this.body.position.z = 0; this.body.rotation.z = 0; }
      }
      if (st.dead) { this.dead = Math.min(1, this.dead + dt * 2.5); this.body.rotation.z = this.dead * Math.PI / 2; this.body.position.y = L + 0.2 - this.dead * L * 0.8; }
    } };
}

const INFECTED_SKINS = [0x8a9a7a, 0x9a9a88, 0x7a8a6a, 0xa09080];
const INFECTED_CLOTHES = [0x4a3a2a, 0x3a4a5a, 0x5a2a2a, 0x6a6a5a, 0x2a3a2a, 0x5a5a6a];

export class Enemies {
  constructor(game) { this.game = game; this.list = []; this.spawnT = 0; this.guardSpawned = {}; this.v = new THREE.Vector3(); }
  create(type, x, z, opts = {}) {
    const T = TYPES[type];
    let rig;
    if (T.quad) rig = quadRig(T.quad);
    else {
      const r = Math.random;
      rig = new Humanoid({ skin: INFECTED_SKINS[Math.floor(r() * 4)], shirt: INFECTED_CLOTHES[Math.floor(r() * 6)], pants: INFECTED_CLOTHES[Math.floor(r() * 6)], hair: 0x1a1a14, eyes: type === 'runner' ? 0xc02010 : 0xd8d0a0, scale: T.scale || (0.95 + r() * 0.1), shamble: type !== 'runner', jacket: type === 'brute' ? 0x3a3a2a : undefined, hat: type === 'brute' && r() < 0.5 ? 'mil_helmet' : r() < 0.1 ? 'cap' : null });
    }
    const y = groundAt(x, terrainHeight(x, z) + 5, z);
    const e = { type, T, rig, obj: rig.root, pos: new THREE.Vector3(x, y, z), yaw: Math.random() * 6.28, hp: T.hp * (opts.hpMul || 1), maxHp: T.hp * (opts.hpMul || 1),
      state: 'wander', target: null, wanderT: 0, atkCd: 0, speed: 0, vy: 0, dead: false, deadT: 0, stuckT: 0, side: 0, home: new THREE.Vector3(x, y, z), guard: opts.guard, alertT: 0, grazing: false, soundT: Math.random() * 10 };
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
    // guards at dangerous locations
    for (const l of LOCATIONS) {
      const d = Math.hypot(l.x - p.x, l.z - p.z);
      if (d < 200 && !this.guardSpawned[l.id] && l.danger >= 2) {
        this.guardSpawned[l.id] = true;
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
        else if (night && Math.random() < 0.3) t = 'runner';
        else if (Math.random() < 0.05 * danger) t = 'brute';
        const n = t === 'wolf' ? 2 + Math.floor(Math.random() * 2) : t === 'infected' && Math.random() < 0.4 ? 3 : 1;
        for (let i = 0; i < n; i++) this.create(t, pt[0] + Math.random() * 6 - 3, pt[1] + Math.random() * 6 - 3);
      }
    }
    if (animals < (night ? 2 : 6) && Math.random() < 0.4) {
      const pt = this.spawnPoint(p, 60, 120);
      if (pt && dangerAt(pt[0], pt[1]) < 1.5) {
        const t = Math.random() < 0.6 ? 'deer' : 'boar';
        const n = t === 'deer' ? 1 + Math.floor(Math.random() * 3) : 1;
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
          // give up with hysteresis: lost sight for 6 s AND well outside the enter radius
          if (e.state === 'chase' && !seen && e.sinceSeen > 6 && dist > sight * 1.4 && !e.horde) { setState('wander'); e.lastKnown = null; }
        } else if (e.state === 'chase' && !e.horde) { setState('wander'); e.lastKnown = null; e.canSee = false; }
      }
      e.sinceSeen = (e.sinceSeen ?? 99) + dt;
      if (e.reactT !== undefined) { e.reactT -= dt; if (e.reactT <= 0) { e.reactT = undefined; if (e.state !== 'chase') { setState('chase'); if (T.human) g.audio.play('groan', { pos: e.pos }); else if (e.type === 'wolf') g.audio.play('growl', { pos: e.pos }); } } }
      // behaviour
      let tx = 0, tz = 0, spd = 0;
      if (e.state === 'wander') {
        e.wanderT -= dt;
        if (e.wanderT <= 0) {
          e.wanderT = 3 + Math.random() * 6;
          if (Math.random() < 0.4) e.wdir = null;
          else { const a = Math.random() * 6.28; e.wdir = [Math.cos(a), Math.sin(a)]; if (e.guard && e.pos.distanceTo(e.home) > 25) { const hx = e.home.x - e.pos.x, hz = e.home.z - e.pos.z, l = Math.hypot(hx, hz); e.wdir = [hx / l, hz / l]; } }
          e.grazing = !T.hostile && !e.wdir && Math.random() < 0.7;
        }
        if (e.wdir) { tx = e.wdir[0]; tz = e.wdir[1]; spd = T.walk; }
      } else if (e.state === 'chase') {
        // pursue the live target only while it is perceived; otherwise head for the last known position, then search
        let gx = P.pos.x, gz = P.pos.z;
        if (!e.canSee && e.sinceSeen > 0.6 && e.lastKnown && !e.horde) { gx = e.lastKnown.x; gz = e.lastKnown.z; }
        const lx = gx - e.pos.x, lz = gz - e.pos.z, ld = Math.hypot(lx, lz);
        if (ld < 1.5 && (gx !== P.pos.x || gz !== P.pos.z)) { const a = e.yaw + Math.sin(e.stateT * 0.7) * 1.5; tx = Math.sin(a); tz = Math.cos(a); spd = T.walk * 1.4; } // searching
        else { tx = lx / (ld || 1); tz = lz / (ld || 1); spd = dist > T.range * 0.8 ? T.run * (night && T.human ? 1.12 : 1) : 0; }
        if (dist < T.range && e.atkCd <= 0 && !P.dead) {
          e.atkCd = T.cd; e.rig.play('claw', 0.5);
          setTimeout(() => { if (!e.dead && Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z) < T.range + 0.6) g.damagePlayer(T.dmg, e.type, e.pos); }, 250);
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
        e.yaw = angleLerp(e.yaw, ty, Math.min(1, dt * 6));
        const ox = e.pos.x, oz = e.pos.z;
        e.speed += (spd - e.speed) * Math.min(1, dt * 5);
        e.pos.x += Math.sin(e.yaw) * e.speed * dt; e.pos.z += Math.cos(e.yaw) * e.speed * dt;
        resolve(e.pos, T.quad ? 0.4 : 0.35 * (T.scale || 1), 1.7, 0.5);
        // water: animals/infected avoid deep water
        if (terrainHeight(e.pos.x, e.pos.z) < WATER_LEVEL - 0.8) { e.pos.x = ox; e.pos.z = oz; e.wdir = null; e.stuckT = 1; e.side = (Math.random() < 0.5 ? 1 : -1) * 1.3; }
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
      if (e.soundT <= 0 && dist < 35) { e.soundT = 6 + Math.random() * 10; if (T.human) g.audio.play('groan', { pos: e.pos, vol: 0.5 }); else if (e.type === 'wolf' && night) g.audio.play('howl', { pos: e.pos }); }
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
    g.events.emit('kill', e.T.human ? 'infected' : e.type);
    // loot bag
    const items = [];
    for (const [id, ch, a, b] of e.T.loot) if (Math.random() < ch) items.push({ id, n: a + Math.floor(Math.random() * (b - a + 1)) });
    if (items.length) g.dropBag(e.pos.clone(), items, e.T.human ? 'Search Body' : 'Butcher Carcass');
    if (e.T.human) g.audio.play('groan', { pos: e.pos, vol: 0.4, pitch: 0.6 });
  }
  alertAll(pos, r) { for (const e of this.list) if (!e.dead && e.pos.distanceTo(pos) < r) { e.alertT = 3; } }
  countNear(pos, r) { return this.list.filter(e => !e.dead && e.T.hostile && e.pos.distanceTo(pos) < r).length; }
}
