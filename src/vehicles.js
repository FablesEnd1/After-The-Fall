// Drivable vehicles: inspect, repair with engine parts, refuel with gas cans, arcade driving on the terrain.
// Parked props become persistent vehicles once you move them (state.vehicles[id].moved).
import * as THREE from 'three';
import { groundAt, resolve, addCollider, removeCollider, makeBox, pointBlocked } from './collision.js';
import { terrainHeight, WATER_LEVEL, WORLD_HALF, roadQuery } from './worldgen.js';
import { hashStr, clamp, angleLerp } from './noise.js';
import { ITEMS } from './data.js';

const PAINT = [0x8a2f28, 0x2f557a, 0x6a6a62, 0x9a8240, 0x2f5a3a, 0xc8c4b8];
const paintMats = {};
function paintMat(i, burnt) {
  const k = burnt ? 'b' : i;
  return paintMats[k] || (paintMats[k] = new THREE.MeshStandardMaterial({ color: burnt ? 0x2a2622 : PAINT[i % PAINT.length], roughness: burnt ? 0.95 : 0.45, metalness: burnt ? 0.1 : 0.55 }));
}
const M = {};
const mat = (k, o) => M[k] || (M[k] = new THREE.MeshStandardMaterial(o));

// side profile (z forward, y up) extruded across the width
function profile(points, width, bevel = 0.06) {
  const s = new THREE.Shape(); points.forEach(([z, y], i) => (i ? s.lineTo(z, y) : s.moveTo(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2); // extrude along x, profile in z-y
  g.computeVertexNormals();
  return g;
}
function wheel(r, w) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 18), mat('tire', { color: 0x141414, roughness: 0.9 })); tire.rotation.z = Math.PI / 2; tire.castShadow = true; g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w + 0.02, 12), mat('rim', { color: 0x9a9a9a, roughness: 0.3, metalness: 0.9 })); rim.rotation.z = Math.PI / 2; g.add(rim);
  for (let i = 0; i < 5; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, r * 0.12, r * 0.95), mat('rim', {})); sp.rotation.x = i / 5 * Math.PI; g.add(sp); }
  return g;
}
// returns { group, wheels[], lights{} }
export function buildCar(kind, color, burnt = false) {
  const group = new THREE.Group(), paint = paintMat(color, burnt);
  const glass = mat('glass', { color: 0x15202a, roughness: 0.05, metalness: 0.8, transparent: true, opacity: 0.85 });
  const chrome = mat('chrome', { color: 0x777777, roughness: 0.3, metalness: 0.9 }), dark = mat('cdark', { color: 0x1c1c1c, roughness: 0.8 });
  const add = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; group.add(o); return o; };
  let wheels = [], wr, wx, wz;
  if (kind === 'pickup') {
    add(profile([[2.55, 0.35], [2.55, 0.95], [1.3, 1.08], [0.85, 1.75], [-0.35, 1.78], [-0.5, 1.05], [-2.55, 1.05], [-2.55, 0.35]], 1.95), paint);
    add(profile([[0.78, 1.12], [0.42, 1.68], [-0.28, 1.7], [-0.4, 1.12]], 2.0, 0.02), glass); // windows
    add(new THREE.BoxGeometry(1.85, 0.06, 1.95), dark, 0, 1.0, -1.5); // bed floor
    add(new THREE.BoxGeometry(1.9, 0.25, 0.12), chrome, 0, 0.42, 2.62); add(new THREE.BoxGeometry(1.9, 0.25, 0.12), chrome, 0, 0.42, -2.62);
    wr = 0.42; wx = 0.9; wz = 1.65;
  } else {
    add(profile([[2.15, 0.32], [2.2, 0.8], [1.25, 0.95], [0.6, 1.42], [-0.75, 1.45], [-1.55, 1.0], [-2.15, 0.92], [-2.18, 0.32]], 1.8), paint);
    add(profile([[0.55, 0.98], [0.15, 1.36], [-0.65, 1.38], [-1.3, 1.0]], 1.84, 0.02), glass);
    add(new THREE.BoxGeometry(1.75, 0.2, 0.12), chrome, 0, 0.38, 2.22); add(new THREE.BoxGeometry(1.75, 0.2, 0.12), chrome, 0, 0.38, -2.22);
    wr = 0.36; wx = 0.82; wz = 1.35;
  }
  // lights
  const headM = mat('head', { color: 0xfff4d0, emissive: 0xfff0c0, emissiveIntensity: 0.0, roughness: 0.2 });
  const tailM = mat('tail', { color: 0x801010, emissive: 0xff2010, emissiveIntensity: 0.0, roughness: 0.3 });
  const front = kind === 'pickup' ? 2.56 : 2.21, back = -front;
  const heads = [], tails = [];
  for (const s of [-1, 1]) { heads.push(add(new THREE.BoxGeometry(0.34, 0.14, 0.05), burnt ? dark : headM.clone(), s * 0.62, 0.78, front)); tails.push(add(new THREE.BoxGeometry(0.3, 0.12, 0.05), burnt ? dark : tailM.clone(), s * 0.66, 0.82, back)); }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const w = wheel(wr, 0.26); w.position.set(sx * wx, wr, sz * wz); group.add(w); wheels.push(w); }
  if (burnt) group.traverse(o => { if (o.isMesh && o.material !== paint && o.material.name !== 'tire') o.material = dark; });
  return { group, wheels, heads, tails, wr, length: front * 2 };
}

export class Vehicles {
  constructor(game) { this.game = game; this.list = []; this.driving = null; this.horn = 0; }
  st(id, p) {
    const s = this.game.state; s.vehicles = s.vehicles || {};
    if (!s.vehicles[id]) {
      const h = hashStr(id);
      s.vehicles[id] = { kind: p.type === 'truck' ? 'pickup' : 'car', color: p.color, cond: 10 + (h % 45), fuel: (h >>> 5) % 25, x: p.x, z: p.z, rot: p.rot, moved: false, trunk: null };
    }
    return s.vehicles[id];
  }
  drivable(p) { return p.color !== 2 || p.type === 'truck'; }
  // interaction from a parked prop or a moved vehicle
  inspect(id, p) {
    const st = this.st(id, p);
    this.game.ui.openVehicle(id, st, p);
  }
  repair(id) {
    const g = this.game, st = g.state.vehicles[id];
    if (st.cond >= 100) return g.ui.toast('Already in perfect condition');
    if (!g.inv.has('engine_parts')) return g.ui.toast('You need Engine Parts (workbench: metal, electronics, duct tape)');
    g.inv.remove('engine_parts', 1); st.cond = Math.min(100, st.cond + 25 + g.skills.lvl('craftsman') * 5);
    g.player.rig.play('hammer', 1.0); g.audio.play('build'); g.addXP(10);
  }
  refuel(id) {
    const g = this.game, st = g.state.vehicles[id];
    if (st.fuel >= 99) return g.ui.toast('The tank is full');
    if (!g.inv.has('gas_can')) return g.ui.toast('You need a Gas Can');
    g.inv.remove('gas_can', 1); st.fuel = Math.min(100, st.fuel + 40); g.audio.play('drink'); g.addXP(3);
  }
  // convert a parked prop into a live vehicle entity
  spawnEntity(id) {
    const st = this.game.state.vehicles[id];
    let e = this.list.find(v => v.id === id); if (e) return e;
    const car = buildCar(st.kind, st.color ?? 0, false);
    e = { id, st, car, pos: new THREE.Vector3(st.x, st.y ?? terrainHeight(st.x, st.z), st.z), yaw: st.rot, speed: 0, steer: 0, pitch: 0, roll: 0, vy: 0, col: null, inter: [] };
    this.game.scene.add(car.group);
    e.light = new THREE.SpotLight(0xfff0d0, 0, 45, 0.55, 0.5, 1.2); e.light.position.set(0, 0.9, car.length / 2); e.light.target.position.set(0, 0, car.length / 2 + 10);
    car.group.add(e.light); car.group.add(e.light.target);
    this.list.push(e);
    this.park(e);
    this.place(e);
    return e;
  }
  park(e) {
    const g = this.game;
    if (!e.col) e.col = addCollider(makeBox(e.pos.x, e.pos.y, e.pos.z, 0.95, e.car.length / 2 - 0.05, e.pos.y + 1.6, e.yaw, { vehicle: e }));
    for (const i of e.inter) g.interact.remove(i);
    const f = this.fwd(e), side = [f[1], -f[0]];
    const door = [e.pos.x + side[0] * 1.3, e.pos.z + side[1] * 1.3], back = [e.pos.x - f[0] * (e.car.length / 2 + 0.5), e.pos.z - f[1] * (e.car.length / 2 + 0.5)];
    e.inter = [
      g.interact.add({ x: door[0], y: e.pos.y + 1, z: door[1], r: 2.0, id: e.id + '_drive', kind: 'vehicle', label: () => this.canDrive(e.st) ? `Drive (fuel ${Math.round(e.st.fuel)}%, condition ${Math.round(e.st.cond)}%)` : 'Inspect Vehicle', action: () => this.canDrive(e.st) ? this.enter(e) : this.inspect(e.id) }),
      g.interact.add({ x: back[0], y: e.pos.y + 1, z: back[1], r: 1.8, id: e.id + '_trunk2', kind: 'container', label: () => 'Open Trunk', action: () => { if (!e.st.trunk) e.st.trunk = new Array(e.st.kind === 'pickup' ? 18 : 12).fill(null); g.ui.openStorage(e.st.trunk, e.st.kind === 'pickup' ? 'Truck Bed' : 'Trunk'); } }),
    ];
  }
  unpark(e) { if (e.col) { removeCollider(e.col); e.col = null; } for (const i of e.inter) this.game.interact.remove(i); e.inter = []; }
  canDrive(st) { return st.cond >= 50 && st.fuel > 0.5; }
  install(id, mod) {
    const g = this.game, st = g.state.vehicles[id]; st.mods = st.mods || {};
    if (st.mods[mod]) return g.ui.toast('Already installed');
    if (!g.inv.has(mod)) return g.ui.toast(`You need ${ITEMS[mod].name}`);
    g.inv.remove(mod, 1); st.mods[mod] = 1; g.audio.play('build'); g.player.rig.play('hammer', 1); g.addXP(20); g.events.emit('mod');
    g.ui.toast(`${ITEMS[mod].name} installed`);
  }
  driveFromProp(id, p) {
    const g = this.game, st = this.st(id, p);
    if (!this.canDrive(st)) return g.ui.toast(st.cond < 50 ? 'The engine needs repairs (50% condition)' : 'The tank is empty');
    st.moved = true; st.x = p.x; st.z = p.z; st.rot = p.rot; st.y = p.bridge ? p.h + 0.06 : terrainHeight(p.x, p.z);
    const k = g.world.loadedProps.get(id); if (k) { g.structures.unload(k); g.world.loadedProps.delete(id); }
    this.enter(this.spawnEntity(id));
    g.events.emit('vehicle');
  }
  enter(e) {
    const g = this.game;
    if (!this.canDrive(e.st)) return g.ui.toast('This vehicle cannot be driven yet');
    this.unpark(e); this.driving = e;
    g.player.obj.visible = false; g.player.torchLight.intensity = 0;
    g.audio.engine(true);
    g.ui.toast('W/S throttle · A/D steer · Space handbrake · H horn · E exit');
    g.ui.showVehicleHud(true);
  }
  exit() {
    const g = this.game, e = this.driving; if (!e) return;
    if (Math.abs(e.speed) > 4) return g.ui.toast('Slow down first');
    const f = this.fwd(e), side = [f[1], -f[0]];
    let px = e.pos.x + side[0] * 1.6, pz = e.pos.z + side[1] * 1.6;
    if (pointBlocked(px, terrainHeight(px, pz) + 1, pz)) { px = e.pos.x - side[0] * 1.6; pz = e.pos.z - side[1] * 1.6; }
    g.player.setPos(px, groundAt(px, e.pos.y + 2, pz) + 0.05, pz);
    g.player.obj.visible = true; this.driving = null; e.speed = 0;
    g.audio.engine(false);
    this.park(e); this.save(e); g.ui.showVehicleHud(false);
  }
  fwd(e) { return [Math.sin(e.yaw), Math.cos(e.yaw)]; }
  save(e) { Object.assign(e.st, { x: e.pos.x, z: e.pos.z, y: e.pos.y, rot: e.yaw }); }
  damageCurrent(d) {
    const e = this.driving; if (!e) return;
    e.st.cond = Math.max(0, e.st.cond - d);
    if (e.st.cond <= 0) { this.game.ui.toast('The engine died!'); e.speed *= 0.2; }
  }
  // load persistent (moved) vehicles from the save
  restore() {
    for (const e of this.list.slice()) { this.unpark(e); this.game.scene.remove(e.car.group); }
    this.list = []; this.driving = null;
    const vs = this.game.state.vehicles || {};
    for (const id in vs) if (vs[id].moved) this.spawnEntity(id);
  }
  place(e) {
    const c = e.car;
    c.group.position.copy(e.pos);
    c.group.rotation.set(0, 0, 0); c.group.rotateY(e.yaw); c.group.rotateX(-e.pitch); c.group.rotateZ(e.roll);
  }
  update(dt) {
    const g = this.game, night = g.env.isNight();
    for (const e of this.list) {
      const on = e === this.driving && night;
      e.light.intensity = on ? ((e.st.mods || {}).roof_lights ? 140 : 60) : 0; e.light.distance = (e.st.mods || {}).roof_lights ? 80 : 45;
      for (const h of e.car.heads) if (h.material.emissive) h.material.emissiveIntensity = on ? 3 : 0;
      for (const t of e.car.tails) if (t.material.emissive) t.material.emissiveIntensity = e === this.driving ? (e.braking ? 4 : on ? 1.5 : 0) : 0;
    }
    const e = this.driving; if (!e) return;
    const K = g.input.keys, st = e.st;
    const kind = st.kind, mods = st.mods || {}, maxF = (kind === 'pickup' ? 24 : 28) * (mods.tuned_engine ? 1.18 : 1), accel = (kind === 'pickup' ? 8 : 9.5) * (mods.tuned_engine ? 1.3 : 1);
    const dead = st.cond <= 0 || st.fuel <= 0;
    let thr = 0; if (!g.ui.open) { if (K.KeyW) thr += 1; if (K.KeyS) thr -= 1; }
    let steerIn = 0; if (!g.ui.open) { if (K.KeyA) steerIn += 1; if (K.KeyD) steerIn -= 1; }
    if (dead) thr = 0;
    e.braking = (thr < 0 && e.speed > 0.5) || (thr > 0 && e.speed < -0.5) || K.Space;
    // longitudinal
    if (thr > 0) e.speed += (e.speed < 0 ? 16 : accel * (1 - Math.max(0, e.speed) / maxF * 0.7)) * dt;
    else if (thr < 0) e.speed -= (e.speed > 0 ? 16 : 5) * dt;
    e.speed -= e.speed * 0.13 * dt + Math.sign(e.speed) * 0.5 * dt;
    if (K.Space) e.speed *= 1 - Math.min(1, 2.5 * dt);
    e.speed = clamp(e.speed, -7, maxF);
    if (Math.abs(e.speed) < 0.05 && !thr) e.speed = 0;
    // surface: off-road and water slow you down
    const onRoad = roadQuery(e.pos.x, e.pos.z).dist < 0.6 || groundAt(e.pos.x, e.pos.y + 1, e.pos.z) > terrainHeight(e.pos.x, e.pos.z) + 0.05;
    if (!onRoad) e.speed *= 1 - (kind === 'pickup' ? 0.12 : 0.3) * (mods.offroad_tires ? 0.35 : 1) * dt * Math.min(1, Math.abs(e.speed) / 8);
    // steering: tighter at low speed, keeps grip at high speed
    e.steer += (steerIn - e.steer) * Math.min(1, dt * 5);
    const turn = e.steer * clamp(Math.abs(e.speed) / 5, 0, 1) * (1.9 - Math.min(1.1, Math.abs(e.speed) / 25)) * (K.Space ? 1.6 : 1);
    e.yaw += turn * dt * Math.sign(e.speed || 1);
    // move and collide (three probe circles along the body)
    const f = this.fwd(e), ox = e.pos.x, oz = e.pos.z;
    e.pos.x += f[0] * e.speed * dt; e.pos.z += f[1] * e.speed * dt;
    const half = e.car.length / 2 - 0.9; let push = 0;
    for (const t of [-half, 0, half]) {
      const p = new THREE.Vector3(e.pos.x + f[0] * t, e.pos.y, e.pos.z + f[1] * t), q = p.clone();
      resolve(p, 1.0, 1.4, 0.6);
      const dx = p.x - q.x, dz = p.z - q.z; if (dx || dz) { e.pos.x += dx; e.pos.z += dz; push += Math.hypot(dx, dz); }
    }
    const lim = WORLD_HALF - 30; e.pos.x = clamp(e.pos.x, -lim, lim); e.pos.z = clamp(e.pos.z, -lim, lim);
    if (push > 0.04 && Math.abs(e.speed) > 3) {
      const impact = Math.abs(e.speed);
      if (impact > 9) { this.damageCurrent(impact * 0.6 * (mods.bull_bar ? 0.4 : 1)); g.feedback(impact > 16 ? 'large' : 'medium', true); g.audio.play('break'); if (impact > 18) g.damagePlayer((impact - 18) * 2.5, 'crash'); }
      else g.audio.play('hit');
      e.speed *= -0.25;
    }
    // ground following with four wheel samples
    const s = [f[1], -f[0]], wz = e.car.length * 0.3, wx = 0.85;
    const hAt = (a, b) => groundAt(e.pos.x + f[0] * a + s[0] * b, e.pos.y + 1.2, e.pos.z + f[1] * a + s[1] * b);
    const hFL = hAt(wz, wx), hFR = hAt(wz, -wx), hBL = hAt(-wz, wx), hBR = hAt(-wz, -wx);
    const gy = (hFL + hFR + hBL + hBR) / 4;
    const tp = Math.atan2(((hFL + hFR) - (hBL + hBR)) / 2, wz * 2), tr = Math.atan2(((hFL + hBL) - (hFR + hBR)) / 2, wx * 2);
    e.pitch += (tp - e.pitch) * Math.min(1, dt * 8); e.roll += (tr - e.roll) * Math.min(1, dt * 8);
    e.vy -= 20 * dt; e.pos.y += e.vy * dt;
    if (e.pos.y <= gy) { if (e.vy < -9) { this.damageCurrent(-e.vy); g.feedback('medium', true); } e.pos.y = gy; e.vy = 0; }
    else if (e.pos.y - gy < 0.35 && e.vy <= 0) { e.pos.y = gy; e.vy = 0; }
    // slopes: climbing costs speed, descending adds some
    e.speed -= Math.sin(e.pitch) * 9 * dt;
    // water stalls the engine
    if (terrainHeight(e.pos.x, e.pos.z) < WATER_LEVEL - 0.9) { e.speed *= 1 - 2.5 * dt; if (Math.random() < dt) { this.damageCurrent(3); g.ui.toast('Water is flooding the engine!'); } }
    // fuel
    st.fuel = Math.max(0, st.fuel - (Math.abs(thr) * 0.075 + 0.006) * dt * (kind === 'pickup' ? 1.15 : 1) * (mods.big_tank ? 0.6 : 1) * (g.companion.perk() === 'mechanic' ? 0.8 : 1));
    // run over creatures
    for (const en of g.enemies.list) {
      if (en.dead || Math.abs(e.speed) < 4) continue;
      const dx = en.pos.x - e.pos.x, dz = en.pos.z - e.pos.z;
      const along = dx * f[0] + dz * f[1], lat = dx * s[0] + dz * s[1];
      if (Math.abs(along) < e.car.length / 2 + 0.4 && Math.abs(lat) < 1.3) {
        const dmg = Math.abs(e.speed) * 6;
        g.enemies.damage(en, dmg, e.pos);
        en.pos.x += f[0] * Math.sign(e.speed) * 2.2; en.pos.z += f[1] * Math.sign(e.speed) * 2.2;
        e.speed *= en.T.scale > 1.2 ? (mods.bull_bar ? 0.75 : 0.45) : (mods.bull_bar ? 0.95 : 0.85); if (!mods.bull_bar) this.damageCurrent(en.T.scale > 1.2 ? 6 : 1.5);
        g.feedback('medium');
      }
    }
    this.place(e);
    // wheels spin and steer
    e.spin = (e.spin || 0) + e.speed * dt / e.car.wr;
    e.car.wheels.forEach((w, i) => { w.rotation.x = e.spin; w.rotation.y = i % 2 === 1 ? e.steer * 0.45 : 0; });
    // player rides along
    g.player.pos.set(e.pos.x, e.pos.y + 0.4, e.pos.z); g.player.obj.position.copy(g.player.pos); g.player.yaw = e.yaw; g.player.fallTop = g.player.pos.y;
    g.audio.engineSet(Math.abs(e.speed) / maxF, Math.abs(thr));
    if (K.KeyH && !this._h) { this._h = true; g.audio.play('horn'); g.enemies.alertAll(e.pos, 70); } if (!K.KeyH) this._h = false;
    this.save(e);
    g.ui.vehicleHud(Math.abs(e.speed) * 3.6, st.fuel, st.cond);
  }
}
