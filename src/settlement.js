// Haven as a living settlement: reputation, a shared stockpile you donate to, upgrade projects that get
// physically built in the camp and change how the game plays, residents who follow a daily schedule,
// and resident requests. Everything here is saved in state.haven.
import * as THREE from 'three';
import { ITEMS } from './data.js';
import { terrainHeight } from './worldgen.js';
import { addCollider, removeCollider, makeBox, resolve } from './collision.js';
import { model, paint, xf, merge } from './models.js';
import { propMat } from './world.js';
import { Humanoid, toolMesh } from './character.js';

export const HAVEN_C = { x: 75, z: 245 };
const W = (lx, lz) => [HAVEN_C.x + lx, HAVEN_C.z + lz];

// what each donated item is worth to the camp, per category
export const DONATE = {
  food: { berries: 1, mushroom: 1, raw_meat: 3, cooked_meat: 4, potato: 2, baked_potato: 3, stew: 8, canned_food: 5, mre: 8, clean_water: 2, soda: 2, raw_fish: 2, raw_trout: 3, raw_catfish: 3, cooked_fish: 4 },
  mat: { wood: 1, stone: 1, scrap: 2, metal: 4, cloth: 2, leather: 3, rope: 3, charcoal: 1, duct_tape: 4, electronics: 6, battery: 5 },
  med: { bandage: 3, herbal: 3, antibiotics: 8, medkit: 12 },
};
export const CAT_NAME = { food: 'Food', mat: 'Materials', med: 'Medicine' };

export const PROJECTS = [
  { id: 'towers', name: 'Watchtowers', cost: { mat: 90 }, res: 1, desc: 'Two armed lookouts. Guards shoot any hostile that comes within 60 m of Haven.' },
  { id: 'garden', name: 'Vegetable Garden', cost: { food: 25, mat: 40 }, res: 1, desc: 'Raised beds behind the fire. Potatoes and berries in the supply crate every dawn.' },
  { id: 'infirmary', name: 'Infirmary', cost: { med: 40, mat: 50 }, res: 2, desc: 'Doc Ellis treats you for free, and bandages and antibiotics show up in the crate.' },
  { id: 'workshop', name: 'Workshop', cost: { mat: 120 }, res: 2, desc: 'A forge and an advanced bench inside Haven, and salvaged scrap in the crate each dawn.' },
  { id: 'lights', name: 'Generator & Lights', cost: { mat: 90, med: 0 }, res: 3, desc: 'Floodlights keep Haven bright at night. The safe zone grows and horde nights pass Haven by.' },
  { id: 'radio', name: 'Radio Room', cost: { mat: 70, med: 10 }, res: 4, desc: 'A listening post. Distress calls and supply drops come twice as often.' },
];
const BUILD_MINUTES = 90;

export const TIERS = [
  { rep: 0, name: 'Newcomer', price: 1.0, gift: null },
  { rep: 60, name: 'Known Face', price: 0.95, gift: { bandage: 3, clean_water: 2 } },
  { rep: 160, name: 'Trusted', price: 0.9, gift: { bp_medkit: 1 } },
  { rep: 350, name: 'Respected', price: 0.85, gift: { hunting_rifle: 1, rifle_ammo: 10 } },
  { rep: 700, name: 'Hero of Haven', price: 0.8, gift: { kevlar: 1, medkit: 2 } },
];
const STAGES = ['Camp', 'Outpost', 'Outpost', 'Settlement', 'Settlement', 'Town', 'Town'];

// resident request pools by role / id
const REQUESTS = {
  marcus: [['wood', 20], ['stone', 20], ['rope', 3]], rosa: [['leather', 4], ['cloth', 6], ['electronics', 2]], ellis: [['herbal', 3], ['bandage', 4], ['clean_water', 5]],
  mechanic: [['engine_parts', 1], ['gas_can', 1], ['metal', 4]], gunsmith: [['gunpowder', 4], ['metal', 5], ['scrap', 15]], farmer: [['potato', 6], ['clean_water', 4], ['fiber', 15]],
  medic: [['herbal', 4], ['cloth', 5]], hunter: [['raw_meat', 4], ['leather', 3], ['arrow', 10]], scout: [['battery', 2], ['canned_food', 3]], engineer: [['metal', 6], ['electronics', 2], ['duct_tape', 2]], cook: [['raw_meat', 5], ['potato', 5], ['mushroom', 5]],
};

// local camp spots
const FIRE_RING = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * Math.PI * 2 + 0.3; return [Math.cos(a) * 2.6, Math.sin(a) * 2.6]; });
const TENTS = [[-15, -12, 0.2], [-8, -14, -0.2], [12, -13, 0.4], [16, -4, 1.4], [-16, 4, 1.2]].map(([x, z, r]) => [x + Math.sin(r) * 2.9, z + Math.cos(r) * 2.9]);
const POSTS = {
  marcus: [[2.5, 1.5], [0, 15.5], [-2.8, 7.8]], rosa: [[12, 7.4]], ellis: [[8.5, -7.2], [7.7, -10.5]],
  mechanic: [[-11.5, 12.5]], gunsmith: [[-8, 7.2]], farmer: [[-0.5, -15.4], [2.5, -15.4]], medic: [[7.7, -10.5]], hunter: [[4, 17], [-4, 17]],
  scout: [[0, 17.5]], engineer: [[-19, -3.5], [6.5, -15.5]], cook: [[1.6, 2.4]],
};

export class Settlement {
  constructor(game) {
    this.game = game; this.group = null; this.built = {}; this.cols = []; this.guards = []; this.lights = [];
    const ev = game.events;
    ev.on('rescue', () => this.addRep(40, 'rescue'));
    ev.on('bounty', () => this.addRep(15, 'bounty'));
    ev.on('quest', () => this.addRep(30, 'quest'));
  }
  get st() {
    const s = this.game.state;
    if (!s.haven) s.haven = { rep: 0, sup: { food: 0, mat: 0, med: 0 }, proj: {}, req: null, reqDay: 0, tier: 0, donated: 0 };
    return s.haven;
  }
  // ---------- reputation ----------
  tier() { let t = 0; TIERS.forEach((x, i) => { if (this.st.rep >= x.rep) t = i; }); return t; }
  tierInfo() { const t = this.tier(); return { i: t, ...TIERS[t], next: TIERS[t + 1] || null }; }
  priceMul() { return TIERS[this.tier()].price; }
  addRep(n, why) {
    const g = this.game, st = this.st, before = this.tier();
    st.rep += n;
    const after = this.tier();
    if (after > before) {
      st.tier = after; const T = TIERS[after];
      g.ui.banner('Reputation', `Haven sees you as: ${T.name}`); g.audio.play('quest');
      if (T.gift) { for (const k in T.gift) g.inv.addOrDrop(k, T.gift[k]); setTimeout(() => g.ui.toast(`Marcus left you a gift: ${Object.entries(T.gift).map(([k, v]) => `${v}× ${ITEMS[k].name}`).join(', ')}`), 2500); }
      g.events.emit('reptier', after);
    }
  }
  stageName() { return STAGES[this.builtCount()]; }
  builtCount() { return PROJECTS.filter(p => this.st.proj[p.id] === 'done').length; }
  has(id) { return this.st.proj[id] === 'done'; }
  residents() { return this.game.state.ev ? this.game.state.ev.survivors.length : 0; }
  // ---------- donations ----------
  catOf(id) { for (const c in DONATE) if (DONATE[c][id]) return c; return null; }
  donate(id, n) {
    const g = this.game, c = this.catOf(id); if (!c) return 0;
    n = Math.min(n, g.inv.count(id)); if (n <= 0) return 0;
    g.inv.remove(id, n);
    const pts = DONATE[c][id] * n; this.st.sup[c] += pts; this.st.donated += pts;
    this.addRep(Math.max(1, Math.round(pts * 0.5)), 'donate');
    g.audio.play('pickup'); g.events.emit('donate', pts);
    return pts;
  }
  // ---------- projects ----------
  canFund(p) {
    const st = this.st; if (st.proj[p.id]) return false;
    if (this.residents() < p.res) return false;
    return Object.entries(p.cost).every(([c, v]) => st.sup[c] >= v);
  }
  fund(id) {
    const g = this.game, p = PROJECTS.find(x => x.id === id); if (!p || !this.canFund(p)) return false;
    for (const c in p.cost) this.st.sup[c] -= p.cost[c];
    this.st.proj[id] = { until: g.state.time + BUILD_MINUTES };
    g.ui.toast(`Construction started: ${p.name}. The residents get to work.`); g.audio.play('build');
    this.refreshModels(); return true;
  }
  finish(id) {
    const g = this.game, p = PROJECTS.find(x => x.id === id);
    this.st.proj[id] = 'done'; this.addRep(20, 'project');
    g.ui.banner(p.name + ' built', `Haven is now a${/^[AEIOU]/.test(this.stageName()) ? 'n' : ''} ${this.stageName()}.`); g.audio.play('quest');
    g.events.emit('project', id);
    this.refreshModels();
  }
  // ---------- requests ----------
  residentList() {
    const g = this.game, out = [];
    for (const n of g.npcs.list) out.push(n);
    for (const n of g.events2.npcs) out.push(n);
    return out;
  }
  roleOf(n) { return n.survivor ? n.survivor.perk : n.id; }
  newRequest() {
    const g = this.game, st = this.st;
    const rs = this.residentList().filter(n => !(g.state.companion && g.state.companion.id === n.id && g.state.companion.mode));
    if (!rs.length) return;
    const n = rs[Math.floor(Math.random() * rs.length)], pool = REQUESTS[this.roleOf(n)] || REQUESTS.marcus;
    const [item, base] = pool[Math.floor(Math.random() * pool.length)];
    const qty = Math.max(1, Math.round(base * (0.8 + Math.random() * 0.5)));
    st.req = { by: n.id, name: n.def.name, item, n: qty, reward: 8 + Math.round(qty * (DONATE.food[item] || DONATE.mat[item] || DONATE.med[item] || 3) * 1.5) };
  }
  requestFor(npcId) { const r = this.st.req; return r && r.by === npcId ? r : null; }
  fulfil() {
    const g = this.game, r = this.st.req; if (!r || !g.inv.has(r.item, r.n)) return false;
    g.inv.remove(r.item, r.n); g.inv.addOrDrop('scrap', r.reward); g.addXP(r.reward * 2);
    this.addRep(25, 'request'); this.st.req = null;
    g.ui.toast(`${r.name} thanks you. +${r.reward} scrap`); g.audio.play('quest'); g.events.emit('request');
    return true;
  }
  // ---------- dawn effects ----------
  dawn(addCrate) {
    if (this.has('garden')) { const winter = this.game.env.season() === 3; addCrate('potato', winter ? 1 : 4); if (!winter) addCrate('berries', 3); }
    if (this.has('infirmary')) { addCrate('bandage', 2); if (Math.random() < 0.5) addCrate('antibiotics', 1); }
    if (this.has('workshop')) addCrate('scrap', 6);
    const st = this.st, day = Math.floor(this.game.state.time / 1440);
    if (!st.req && st.reqDay !== day) { st.reqDay = day; this.newRequest(); }
  }
  // ---------- schedule ----------
  activity(n, hr) {
    if (n.wakeT > 0) return 'awake';
    if (hr >= 22 || hr < 6) return 'sleep';
    if ((hr >= 6 && hr < 7.5) || (hr >= 12 && hr < 13)) return 'meal';
    if (hr >= 19) return 'social';
    // residents help with construction
    const site = Object.keys(this.st.proj).find(k => this.st.proj[k] !== 'done');
    if (site && n.survivor && (n.idx % 2 === 0)) return 'build';
    return 'work';
  }
  target(n, act, hr) {
    const role = this.roleOf(n), i = n.idx;
    if (act === 'sleep') return TENTS[i % TENTS.length];
    if (act === 'meal' || act === 'social') return FIRE_RING[i % FIRE_RING.length];
    if (act === 'build') { const site = Object.keys(this.st.proj).find(k => this.st.proj[k] !== 'done'); const s = SITES[site]; return [s[0] + ((i % 3) - 1) * 1.4, s[1] + 2.4]; }
    let posts = POSTS[role] || [[-6 + i * 2, -2]];
    if (role === 'farmer' && !this.has('garden')) posts = [[3.6, -3]];
    if (role === 'scout' && this.has('towers')) posts = [[19.5, 14.6]];
    if (role === 'marcus' || role === 'hunter' || role === 'farmer' || role === 'engineer') { const k = Math.floor(hr * 0.75 + i) % posts.length; return posts[k]; }
    return posts[i % posts.length];
  }
  tag(n) {
    const a = n.act;
    return a === 'sleep' ? ' · asleep' : a === 'meal' ? ' · eating' : a === 'social' ? ' · by the fire' : a === 'build' ? ' · building' : a === 'work' ? ' · working' : '';
  }
  driveResidents(dt) {
    const g = this.game, P = g.player.pos, hr = g.env.hour();
    const list = this.residentList();
    list.forEach((n, i) => {
      n.idx = i;
      if (n.wakeT > 0) n.wakeT -= dt;
      const away = g.state.companion && g.state.companion.id === n.id;
      if (away) return;
      if (!n.sp) { const p = n.rig.root.position; n.sp = new THREE.Vector3(p.x, p.y, p.z); n.speed = 0; n.stuck = 0; }
      const act = this.activity(n, hr); n.act = act;
      const [lx, lz] = this.target(n, act, hr), [tx, tz] = W(lx, lz);
      const dx = tx - n.sp.x, dz = tz - n.sp.z, d = Math.hypot(dx, dz);
      const far = n.sp.distanceTo(P) > 110;
      let moving = false;
      if (d > 0.35) {
        if (far) { n.sp.x = tx; n.sp.z = tz; }
        else {
          const ox = n.sp.x, oz = n.sp.z, sp = 1.35;
          n.sp.x += dx / d * sp * dt; n.sp.z += dz / d * sp * dt;
          resolve(n.sp, 0.3, 1.7, 0.4);
          const prog = Math.hypot(n.sp.x - ox, n.sp.z - oz);
          n.stuck = prog < sp * dt * 0.3 ? n.stuck + dt : 0;
          if (n.stuck > 2.5) { // sidestep around whatever is blocking
            const s = (i % 2 ? 1 : -1); n.sp.x += -dz / d * s * 0.6; n.sp.z += dx / d * s * 0.6; resolve(n.sp, 0.3, 1.7, 0.4);
            if (n.stuck > 8) { n.sp.x = tx; n.sp.z = tz; n.stuck = 0; }
          }
          n.speed = prog / Math.max(dt, 1e-4); moving = true;
          n.faceYaw = Math.atan2(dx, dz);
        }
      } else n.speed = 0;
      n.sp.y = terrainHeight(n.sp.x, n.sp.z);
      // facing: walking direction, player when close, the fire when sitting around it, the work otherwise
      const pd = Math.hypot(P.x - n.sp.x, P.z - n.sp.z);
      let face = n.faceYaw ?? 0;
      if (!moving) {
        if (pd < 4.5 && act !== 'sleep') face = Math.atan2(P.x - n.sp.x, P.z - n.sp.z);
        else if (act === 'meal' || act === 'social') face = Math.atan2(HAVEN_C.x - n.sp.x, HAVEN_C.z - n.sp.z);
      }
      const r = n.rig.root; let df = face - r.rotation.y; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
      r.rotation.y += df * Math.min(1, dt * 5);
      r.position.copy(n.sp);
      const asleep = act === 'sleep' && d <= 0.35;
      r.visible = !asleep;
      if (n.inter) { n.inter.x = n.sp.x; n.inter.y = n.sp.y + 1; n.inter.z = n.sp.z; }
      // small life: hammering on the build site, eating at meals
      if (!moving && !far) {
        n.idleT = (n.idleT || Math.random() * 4) - dt;
        if (n.idleT <= 0) { n.idleT = 2.5 + Math.random() * 4; if (act === 'build') n.rig.play('hammer', 0.9); else if (act === 'meal' && Math.random() < 0.6) n.rig.play('eat', 1.2); else if (act === 'work' && Math.random() < 0.4) n.rig.play('interact', 0.9); }
      }
      if (!far && r.visible) n.rig.update(dt, { speed: n.speed, ground: true });
    });
  }
  wake(n) { if (n.act === 'sleep') { n.wakeT = 25; this.game.ui.toast(`${n.def.name} wakes up, rubbing their eyes.`); } }
  // ---------- watchtower guards ----------
  updateGuards(dt) {
    if (!this.has('towers') || !this.guards.length) return;
    const g = this.game;
    for (const gd of this.guards) {
      gd.cd -= dt;
      let best = null, bd = 60;
      for (const e of g.enemies.list) {
        if (e.dead || !e.T.hostile) continue;
        const dh = Math.hypot(e.pos.x - HAVEN_C.x, e.pos.z - HAVEN_C.z); if (dh > 60) continue;
        const d = e.pos.distanceTo(gd.pos); if (d < bd) { bd = d; best = e; }
      }
      const r = gd.rig.root;
      if (best) {
        const yaw = Math.atan2(best.pos.x - gd.pos.x, best.pos.z - gd.pos.z); let df = yaw - r.rotation.y; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2; r.rotation.y += df * Math.min(1, dt * 6);
        if (gd.cd <= 0 && Math.abs(df) < 0.3) {
          gd.cd = 1.6 + Math.random() * 0.6; gd.rig.play('shoot', 0.3);
          const m = new THREE.Vector3(); gd.rig.armR.hand.getWorldPosition(m); const to = best.pos.clone(); to.y += best.T.quad ? 0.6 : 1.2;
          g.fx.tracer(m, to); g.fx.muzzle(m); g.audio.play('gun', { pos: gd.pos, pitch: 0.8, vol: 0.6 });
          if (Math.random() < 0.75) g.enemies.damage(best, 30, gd.pos);
        }
      }
      gd.rig.update(dt, { speed: 0, ground: true, holding: true, aim: best ? 'gun' : null });
    }
  }
  // ---------- 3D models of the camp upgrades ----------
  refreshModels() {
    const g = this.game;
    if (this.group) { g.scene.remove(this.group); this.group.traverse(o => { if (o.isMesh && o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); }); }
    for (const c of this.cols) removeCollider(c); this.cols = [];
    for (const gd of this.guards) g.scene.remove(gd.rig.root); this.guards = [];
    g.stations = g.stations.filter(s => !s.haven);
    this.lights = [];
    this.group = new THREE.Group(); g.scene.add(this.group);
    const y0 = terrainHeight(HAVEN_C.x, HAVEN_C.z);
    for (const p of PROJECTS) {
      const s = this.st.proj[p.id]; if (!s) continue;
      const [lx, lz] = SITES[p.id];
      if (s === 'done') BUILD[p.id](this, lx, lz, y0); else scaffold(this, p.id, lx, lz, y0);
    }
    this.modelState = JSON.stringify(this.st.proj);
  }
  addGeo(geo, x, z, y, ry = 0) {
    const m = new THREE.Mesh(geo, propMat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; this.group.add(m); return m;
  }
  col(lx, lz, y, hx, hz, h, ry = 0) { const [x, z] = W(lx, lz); const c = addCollider(makeBox(x, y, z, hx, hz, y + h, ry, { building: 'haven_up' })); this.cols.push(c); }
  update(dt) {
    const g = this.game, st = this.st;
    // construction progress
    for (const id in st.proj) { const p = st.proj[id]; if (p !== 'done' && g.state.time >= p.until) this.finish(id); }
    const near = Math.hypot(g.player.pos.x - HAVEN_C.x, g.player.pos.z - HAVEN_C.z) < 300;
    if (near && (!this.group || this.modelState !== JSON.stringify(st.proj))) this.refreshModels();
    this.driveResidents(dt);
    this.updateGuards(dt);
    // floodlights at night
    const night = g.env.isNight();
    for (const l of this.lights) { l.light.intensity += ((night ? l.on : 0) - l.light.intensity) * Math.min(1, dt * 2); if (l.bulb) l.bulb.material.emissiveIntensity = night ? 3 : 0.2; }
  }
  safeRadius() { return this.has('lights') ? 52 : 30; }
  eventMul() { return this.has('radio') ? 0.5 : 1; }
}

// ---------------- camp upgrade geometry ----------------
const SITES = { towers: [0, 17], garden: [-0.5, -17.5], infirmary: [17.5, 10.5], workshop: [-19, -4], lights: [0, 0], radio: [-12, -18.3] };
const WOOD = 0x6e5236, WOOD_D = 0x4f3a26, CANVAS = 0x8a8468, METAL = 0x6a6c6e;
const plank = (w, h, d, x, y, z, c = WOOD, ry = 0, rx = 0, rz = 0) => paint(xf(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz), c, 0.06);
const post = (x, z, h, r = 0.09, c = WOOD_D) => paint(xf(new THREE.CylinderGeometry(r, r * 1.1, h, 6), x, h / 2, z), c, 0.05);

function towerGeo() {
  const p = [];
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) p.push(post(x, z, 5.6, 0.11));
  for (const y of [1.6, 3.2]) for (const [a, b, c, d] of [[-1, -1, 1, -1], [-1, 1, 1, 1]]) p.push(plank(2.1, 0.08, 0.08, 0, y, a === b ? -1 : 1, WOOD_D));
  for (const s of [-1, 1]) { p.push(plank(0.08, 0.08, 2.2, s, 2.4, 0, WOOD_D, 0, 0.75)); p.push(plank(2.2, 0.08, 0.08, 0, 2.4, s, WOOD_D, 0, 0, 0.75)); }
  p.push(plank(2.6, 0.12, 2.6, 0, 4.0, 0)); // platform
  for (const s of [-1, 1]) { p.push(plank(2.6, 0.7, 0.06, 0, 4.4, s * 1.28)); p.push(plank(0.06, 0.7, 2.6, s * 1.28, 4.4, 0)); }
  p.push(paint(xf(new THREE.ConeGeometry(2.1, 0.9, 4), 0, 6.0, 0, 0, Math.PI / 4), 0x5a4a3a, 0.05)); // roof
  for (let i = 0; i < 9; i++) p.push(plank(0.5, 0.05, 0.07, 0, 0.35 + i * 0.42, 1.12, WOOD)); // ladder rungs
  for (const s of [-1, 1]) p.push(plank(0.06, 4.0, 0.06, s * 0.27, 2.0, 1.12, WOOD_D));
  return merge(p);
}
function gardenGeo(rng) {
  const p = [];
  for (let b = 0; b < 3; b++) {
    const x = -2.6 + b * 2.6;
    p.push(plank(2.0, 0.35, 0.08, x, 0.17, -1.1)); p.push(plank(2.0, 0.35, 0.08, x, 0.17, 1.1)); p.push(plank(0.08, 0.35, 2.2, x - 1, 0.17, 0)); p.push(plank(0.08, 0.35, 2.2, x + 1, 0.17, 0));
    p.push(plank(1.9, 0.28, 2.1, x, 0.14, 0, 0x3e2c1e));
    for (let i = 0; i < 8; i++) { // plants
      const px = x - 0.65 + (i % 3) * 0.65, pz = -0.7 + Math.floor(i / 3) * 0.7;
      for (let k = 0; k < 3; k++) { const a = k / 3 * 6.28 + i; p.push(paint(xf(new THREE.IcosahedronGeometry(0.13, 1), px + Math.cos(a) * 0.09, 0.4 + k * 0.03, pz + Math.sin(a) * 0.09, 0, 0, 0, 1, 0.7, 1), b === 1 ? 0x5a8a30 : 0x4a7a2a, 0.1)); }
      if (b === 1) p.push(paint(xf(new THREE.IcosahedronGeometry(0.06, 0), px, 0.55, pz), 0xb02a2a, 0));
    }
  }
  p.push(post(-4.2, -1.3, 1.2, 0.05)); p.push(post(4.2, -1.3, 1.2, 0.05)); p.push(plank(8.4, 0.04, 0.04, 0, 1.0, -1.3, 0xb8ae90)); // string fence
  p.push(paint(xf(new THREE.CylinderGeometry(0.3, 0.25, 0.6, 8), 4.6, 0.3, 0.6), 0x3a5a7a, 0.05)); // water barrel
  return merge(p);
}
function hutGeo(w, d, h, cloth) {
  const p = [plank(w, 0.12, d, 0, 0.06, 0, WOOD_D)];
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) p.push(post(x * 0.95, z * 0.95, h + 0.4));
  for (let i = 0; i < Math.round(h / 0.32); i++) { p.push(plank(w, 0.28, 0.06, 0, 0.3 + i * 0.32, -d / 2, i % 2 ? WOOD : 0x75583a)); p.push(plank(0.06, 0.28, d, -w / 2, 0.3 + i * 0.32, 0, i % 2 ? 0x75583a : WOOD)); p.push(plank(0.06, 0.28, d, w / 2, 0.3 + i * 0.32, 0, i % 2 ? WOOD : 0x75583a)); }
  p.push(plank(w + 0.6, 0.06, d + 0.8, 0, h + 0.5, 0.1, cloth, 0, 0.12));
  return p;
}
function infirmaryGeo() {
  const p = hutGeo(4, 3.6, 2.2, 0xd8d4c4);
  p.push(plank(0.9, 0.9, 0.04, 0, 1.7, -1.74, 0xe8e8e8)); p.push(plank(0.25, 0.65, 0.04, 0, 1.7, -1.71, 0xc02020)); p.push(plank(0.65, 0.25, 0.04, 0, 1.7, -1.71, 0xc02020));
  for (const x of [-1.1, 1.1]) { p.push(plank(0.8, 0.12, 1.9, x, 0.55, 0.2, 0xd8d8d0)); p.push(plank(0.8, 0.45, 0.06, x, 0.3, -0.7, METAL)); p.push(plank(0.5, 0.1, 0.3, x, 0.66, -0.5, 0xf0f0f0)); }
  return merge(p);
}
function workshopGeo() {
  const p = hutGeo(4.2, 5, 2.4, 0x6a6a5a).slice(0, 1);
  for (const [x, z] of [[-2, -2.4], [2, -2.4], [-2, 2.4], [2, 2.4]]) p.push(post(x, z, 2.8, 0.1));
  p.push(plank(4.8, 0.08, 5.6, 0, 2.85, 0, 0x7a7466, 0, 0, 0.15)); // tin roof
  p.push(plank(0.8, 0.9, 2.4, -1.6, 0.45, 0, WOOD)); p.push(plank(0.8, 0.06, 2.4, -1.6, 0.92, 0, WOOD_D)); // bench
  p.push(plank(0.3, 0.3, 0.5, -1.6, 1.1, -0.6, 0xa02a1a)); p.push(plank(0.4, 0.15, 0.4, -1.6, 1.02, 0.6, METAL));
  p.push(paint(xf(new THREE.CylinderGeometry(0.55, 0.65, 0.9, 10), 1.0, 0.45, 1.2), 0x4a4440, 0.06)); // forge
  p.push(paint(xf(new THREE.CylinderGeometry(0.4, 0.45, 0.1, 10), 1.0, 0.92, 1.2), 0xff7a2a, 0)); // embers
  p.push(paint(xf(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 6), 1.0, 2.0, 1.2), 0x333333, 0)); // chimney
  p.push(plank(0.6, 0.4, 0.3, 1.0, 0.8, -1.0, 0x2a2a2a)); p.push(plank(0.2, 0.25, 0.2, 1.0, 1.1, -1.0, 0x2a2a2a)); // anvil
  return merge(p);
}
function lampGeo() {
  return merge([post(0, 0, 4.2, 0.08), plank(0.9, 0.08, 0.08, 0.35, 4.1, 0, WOOD_D), paint(xf(new THREE.CylinderGeometry(0.08, 0.22, 0.2, 8), 0.75, 3.95, 0), 0x2a2a2a, 0)]);
}
function radioGeo() {
  const p = hutGeo(2.4, 2.2, 2.0, 0x6a6a5a);
  for (let i = 0; i < 4; i++) { const a = i / 4 * 6.28 + 0.78; p.push(plank(0.05, 9, 0.05, Math.cos(a) * 0.3 - 1.8, 4.5, Math.sin(a) * 0.3, METAL, 0, Math.sin(a) * 0.035, -Math.cos(a) * 0.035)); }
  for (let y = 1; y < 9; y += 1.1) p.push(plank(0.62, 0.04, 0.04, -1.8, y, 0, METAL));
  p.push(paint(xf(new THREE.SphereGeometry(0.1, 6, 4), -1.8, 9.1, 0), 0xc02020, 0));
  p.push(plank(1.2, 0.5, 0.4, 0, 1.0, -0.8, 0x3a3a3a)); p.push(plank(0.3, 0.1, 0.02, -0.2, 1.1, -0.59, 0x6aff6a));
  return merge(p);
}
function scaffoldGeo(w, d, h) {
  const p = [];
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) p.push(post(x, z, h, 0.06, 0xa08860));
  for (let y = 1; y < h; y += 1.4) { p.push(plank(w, 0.06, 0.06, 0, y, -d / 2, 0xa08860)); p.push(plank(w, 0.06, 0.06, 0, y, d / 2, 0xa08860)); p.push(plank(0.06, 0.06, d, -w / 2, y, 0, 0xa08860)); p.push(plank(0.06, 0.06, d, w / 2, y, 0, 0xa08860)); }
  p.push(plank(w * 0.5, 0.06, 0.06, 0, h * 0.5, -d / 2, 0xa08860, 0, 0, Math.atan2(h, w) * 0.9));
  for (let i = 0; i < 5; i++) p.push(plank(1.8, 0.1, 0.25, w / 2 + 0.8, 0.06 + i * 0.1, -0.3 + (i % 2) * 0.15, WOOD, i * 0.2)); // lumber pile
  p.push(plank(w, 0.12, d, 0, 0.06, 0, WOOD_D));
  return merge(p);
}
const SIZE = { towers: [2.4, 2.4, 5], garden: [8, 2.6, 1.2], infirmary: [4, 3.6, 2.6], workshop: [4.2, 5, 2.8], lights: [1.5, 1.5, 3], radio: [2.4, 2.2, 4] };
function scaffold(S, id, lx, lz, y0) {
  const [w, d, h] = SIZE[id];
  if (id === 'towers') { for (const s of [-1, 1]) { const [x, z] = W(s * 20, lz); S.addGeo(scaffoldGeo(w, d, h), x, z, terrainHeight(x, z)); } return; }
  const [x, z] = W(lx, lz); S.addGeo(scaffoldGeo(w, d, h), x, z, terrainHeight(x, z));
}
let _rng = 1; const rng = () => { _rng = (_rng * 16807) % 2147483647; return _rng / 2147483647; };
const BUILD = {
  towers(S, lx, lz) {
    const geo = towerGeo();
    for (const s of [-1, 1]) {
      const [x, z] = W(s * 20, lz), y = terrainHeight(x, z);
      S.addGeo(geo, x, z, y, s > 0 ? Math.PI : 0);
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) S.col(s * 20 + px, lz + pz, y, 0.13, 0.13, 5.6);
      const rig = new Humanoid({ shirt: 0x4a5a3a, pants: 0x3a3a2a, jacket: 0x5a5a40, hat: 'cap', backpack: false });
      rig.tool.add(toolMesh('rifle')); rig.root.position.set(x, y + 4.06, z); rig.root.rotation.y = Math.PI; S.game.scene.add(rig.root);
      S.guards.push({ rig, pos: new THREE.Vector3(x, y + 5.4, z), cd: 1 });
    }
  },
  garden(S, lx, lz) { const [x, z] = W(lx, lz); S.addGeo(gardenGeo(rng), x, z, terrainHeight(x, z)); S.col(lx, lz, terrainHeight(x, z), 3.9, 1.15, 0.4); },
  infirmary(S, lx, lz) { const [x, z] = W(lx, lz), y = terrainHeight(x, z); S.addGeo(infirmaryGeo(), x, z, y, Math.PI); S.col(lx, lz + 1.8, y, 2, 0.08, 2.4); S.col(lx - 2, lz, y, 0.08, 1.8, 2.4); S.col(lx + 2, lz, y, 0.08, 1.8, 2.4); },
  workshop(S, lx, lz) {
    const [x, z] = W(lx, lz), y = terrainHeight(x, z); S.addGeo(workshopGeo(), x, z, y, Math.PI / 2);
    S.col(lx, lz + 1.6, y, 1.2, 0.4, 0.95); S.col(lx + 1.2, lz - 1.0, y, 0.65, 0.65, 0.95);
    S.game.stations.push({ type: 'forge', x, z, y, haven: true }, { type: 'advbench', x, z, y, haven: true }, { type: 'workbench', x, z, y, haven: true });
  },
  lights(S) {
    const geo = lampGeo();
    const spots = [[8, 0, Math.PI], [-8, 1, 0], [0, 12, -Math.PI / 2], [5, -12, Math.PI / 2], [-10, -8, 0.6], [15, 14, 2.4]];
    const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff2c8, emissive: 0xffd890, emissiveIntensity: 0.2 });
    const bulbGeo = new THREE.SphereGeometry(0.11, 8, 6);
    spots.forEach(([lx, lz, ry], i) => {
      const [x, z] = W(lx, lz), y = terrainHeight(x, z); S.addGeo(geo, x, z, y, ry); S.col(lx, lz, y, 0.1, 0.1, 4.2);
      const b = new THREE.Mesh(bulbGeo, bulbMat); b.position.set(x + Math.cos(ry) * 0.75, y + 3.82, z - Math.sin(ry) * 0.75); S.group.add(b);
      if (i < 2) { const l = new THREE.PointLight(0xffd8a0, 0, 32, 1.6); l.position.copy(b.position); S.group.add(l); S.lights.push({ light: l, on: 60, bulb: b }); }
      else S.lights.push({ light: { intensity: 0 }, on: 0, bulb: b });
    });
    const [gx, gz] = W(-11, -2), gy = terrainHeight(gx, gz);
    S.addGeo(merge([plank(1.4, 0.8, 0.8, 0, 0.45, 0, 0xb0902a), plank(1.5, 0.08, 0.9, 0, 0.88, 0, 0x2a2a2a), paint(xf(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6), 0.5, 1.1, 0), 0x333333, 0)]), gx, gz, gy, 0.3);
    S.col(-11, -2, gy, 0.75, 0.45, 0.9, 0.3);
  },
  radio(S, lx, lz) { const [x, z] = W(lx, lz), y = terrainHeight(x, z); S.addGeo(radioGeo(), x, z, y); S.col(lx, lz - 1.1, y, 1.2, 0.08, 2.2); S.col(lx - 1.2, lz, y, 0.08, 1.1, 2.2); S.col(lx + 1.2, lz, y, 0.08, 1.1, 2.2); },
};
