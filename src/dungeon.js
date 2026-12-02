// Bunker 7: a sealed military bunker under the north-eastern hills. The entrance hatch is on the surface;
// the interior is a separate pocket space (built high above the map so terrain, water and weather never
// reach it). Power it with the generator to open the armory, read what happened, and put down the Warden.
import * as THREE from 'three';
import { Kit } from './structures.js';
import { NOTES } from './data.js';
import { terrainHeight } from './worldgen.js';
import { mat } from './textures.js';
import { artTex } from './art.js';

export const BUNKER = { x: 430, z: -560 };
const POCKET_Y = 760;
const ARRIVE = [0, 3.6];            // local spot at the bottom of the ladder
const H = 3.2, T = 0.3;              // ceiling height, wall thickness

export class Dungeon {
  constructor(game) { this.game = game; this.surface = null; this.inside = null; this.lightsArr = []; this.spawned = []; this.t = 0; }
  get st() { const s = this.game.state; if (!s.bunker) s.bunker = { fuel: false, power: false, armory: false, warden: false, cleared: -1e9, visits: 0 }; return s.bunker; }
  isInside(p = this.game.player.pos) { return p.y > POCKET_Y - 40; }
  // ---------- surface entrance ----------
  buildSurface() {
    const g = this.game, y = terrainHeight(BUNKER.x, BUNKER.z);
    const k = new Kit(g, { id: 'bunker7_top', x: BUNKER.x, z: BUNKER.z, h: y - 0.2, rot: 0 });
    // half-buried concrete portal with a steel blast hatch facing +z
    k.box('concrete', 0, -1.5, -1, 6, 4.4, 6, { uv: 1 }); k.box('concrete', 0, 0, 1.7, 3.6, 3.0, 0.5, { col: false, uv: 1 });
    
    k.box('concrete', -2.2, 0, 2.6, 0.6, 2.8, 1.4, { uv: 1 }); k.box('concrete', 2.2, 0, 2.6, 0.6, 2.8, 1.4, { uv: 1 });
    k.box('rust', 0, 0.2, 2.02, 2.6, 2.5, 0.12, { col: false, uv: 1 });
    k.box('metal', 0, 1.3, 2.1, 0.5, 0.5, 0.08, { col: false, uv: 1 }); // wheel plate
    for (let i = 0; i < 6; i++) k.box(i % 2 ? 'dark' : 'trimDark', -1.25 + i * 0.5, 2.75, 2.12, 0.5, 0.18, 0.04, { col: false, uv: 1 }); // hazard stripe
    k.vmodel('sandbags', -3.6, 3.2, 0.4, 0, 1, [1, 0.3, 0.9]); k.vmodel('sandbags', 3.6, 3.4, -0.4, 0, 1, [1, 0.3, 0.9]);
    k.vmodel('barrel', 3.4, 1.4, 0, 0, 1, [0.35, 0.35, 0.9]); k.vmodel('milcrate', -3.5, 1.6, 0.3, 0, 1, [0.55, 0.3, 0.6]);
    for (const [x, z] of [[-6, 5], [-2.5, 6.5], [2.5, 6.5], [6, 5]]) k.box('rust', x, 0, z, 0.1, 1.6, 0.1, { col: false, uv: 1 });
    k.box('trimDark', 0, 1.0, 6.6, 1.2, 0.6, 0.05, { col: false, uv: 1 }); k.box('rust', 0, 0, 6.6, 0.08, 1.0, 0.08, { col: false, uv: 1 }); // sign
    // earth mound the bunker is dug into: a squashed, noisy dome with grass on top and dirt on the flanks
    { const geo = new THREE.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2); const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const n = 1 + Math.sin(x * 5.1 + z * 3.3) * 0.06 + Math.sin(z * 7.7 - x * 2.1) * 0.04; pos.setXYZ(i, x * n, y * n, z * n); const gr = Math.min(1, Math.max(0, (y - 0.25) * 2.2)); col[i * 3] = 1.25 - gr * 0.45; col[i * 3 + 1] = 0.95 - gr * 0.05; col[i * 3 + 2] = 0.7 - gr * 0.25; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
      const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) * 2.2, pos.getZ(i) * 2.2);
      const gt = artTex('grass').clone(); gt.needsUpdate = true; gt.wrapS = gt.wrapT = THREE.RepeatWrapping;
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: gt, vertexColors: true, roughness: 1 })); m.scale.set(6.6, 3.4, 6.4); m.position.set(0, -0.2, -5.2); m.receiveShadow = true; m.castShadow = true; k.group.add(m); }
    const [ex, ez] = k.w(0, 2.9);
    k.inter.push(g.interact.add({ x: ex, y: y + 1, z: ez, r: 2.2, id: 'bunker_enter', kind: 'door', label: () => `Enter Bunker 7${this.st.warden ? ' (cleared)' : ''}`, action: () => this.enter() }));
    k.finish(g.scene);
    this.surface = k;
  }
  // ---------- interior ----------
  buildInside() {
    const g = this.game, st = this.st;
    const k = new Kit(g, { id: 'bunker7', x: BUNKER.x, z: BUNKER.z, h: POCKET_Y, rot: 0 });
    k.noTrim = true;
    const W = 'interior';
    // floor, ceiling
    k.box('concrete', 0, -0.4, -13, 21.4, 0.4, 39.6, { uv: 3 });
    k.box('concrete', 0, H, -13, 21.4, 0.3, 39.6, { noStand: true, uv: 3 });
    // entry room
    k.wall(W, 'x', -3, 3, 6, H, T); k.wall(W, 'z', -1, 6, -3, H, T); k.wall(W, 'z', -1, 6, 3, H, T);
    k.wall(W, 'x', -3, -1.5, -1, H, T); k.wall(W, 'x', 1.5, 3, -1, H, T);
    // corridor with doorways to four rooms
    k.wall(W, 'z', -20, -1, -1.5, H, T, [{ at: -5, w: 1.4, y0: 0, y1: 2.3 }, { at: -14, w: 1.6, y0: 0, y1: 2.5 }]);
    k.wall(W, 'z', -20, -1, 1.5, H, T, [{ at: -5, w: 1.4, y0: 0, y1: 2.3 }, { at: -14, w: 1.4, y0: 0, y1: 2.3 }]);
    for (const [x0, x1] of [[1.5, 10], [-10, -1.5]]) for (const [z0, z1] of [[-8, -2], [-17, -11]]) {
      k.wall(W, 'x', x0, x1, z0, H, T); k.wall(W, 'x', x0, x1, z1, H, T);
      k.wall(W, 'z', z0, z1, x0 < 0 ? x0 : x1, H, T);
    }
    // containment hall
    k.wall(W, 'x', -7, -1.5, -20, H, T); k.wall(W, 'x', 1.5, 7, -20, H, T);
    k.wall(W, 'x', -7, 7, -32, H, T); k.wall(W, 'z', -32, -20, -7, H, T); k.wall(W, 'z', -32, -20, 7, H, T);
    // skirting stripe + pipes + ceiling lamps
    k.box('rust', -1.2, 2.75, -10, 0.12, 0.12, 18, { col: false, uv: 1 }); k.box('metal', -1.05, 2.55, -10, 0.08, 0.08, 18, { col: false, uv: 1 });
    for (let z = -19.5; z <= -1.5; z += 1) k.box(Math.round(z) % 2 ? 'dark' : 'trimDark', 0, 0.005, z, 0.12, 0.01, 0.5, { col: false, uv: 1 });
    const lamp = (x, z, power) => { k.box('metal', x, H - 0.12, z, 1.1, 0.1, 0.25, { col: false, uv: 1 }); const m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.18), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff0d0, emissiveIntensity: 0 })); m.position.set(x, H - 0.18, z); k.group.add(m); return m; };
    const L = (x, z, opts) => { const bulb = lamp(x, z); const l = new THREE.PointLight(opts.col || 0xffe8c8, 0, opts.range || 12, 1.4); l.position.set(x, H - 0.4, z); k.group.add(l); this.lightsArr.push({ l, bulb, ...opts }); };
    this.lightsArr = [];
    L(0, 3, { on: 9, emergency: 4 }); L(0, -6, { on: 9, emergency: 3, flicker: true }); L(0, -16, { on: 9, emergency: 0 });
    L(6, -5, { on: 9, emergency: 0 }); L(-6, -5, { on: 10, emergency: 3 }); L(6, -14, { on: 9, emergency: 0 }); L(-6, -14, { on: 9, emergency: 0 });
    L(0, -26, { on: 12, emergency: 2, range: 16, col: 0xd8e8ff });
    // entry: ladder to the hatch + exit
    for (let i = 0; i < 10; i++) k.box('metal', 0, 0.25 + i * 0.3, 5.75, 0.6, 0.04, 0.04, { col: false, uv: 1 });
    for (const s of [-1, 1]) k.box('metal', s * 0.3, 0, 5.75, 0.05, H, 0.05, { col: false, uv: 1 });
    k.box('rust', 0, H - 0.05, 5.4, 1.2, 0.08, 1.2, { col: false, uv: 1 });
    k.box('trimDark', -2.85, 1.2, 2, 0.04, 0.8, 1.4, { col: false, uv: 1 }); // map board
    { const [x, z] = k.w(0, 5.2); k.inter.push(g.interact.add({ x, y: POCKET_Y + 1, z, r: 1.8, id: 'bunker_exit', kind: 'door', label: () => 'Climb out of Bunker 7', action: () => this.exit() })); }
    // barracks (east, front)
    for (const z of [-3.2, -6.8]) for (const x of [4, 7.5]) { k.vmodel('bed_old', x, z, Math.PI / 2, 0, 1, [1.0, 0.6, 0.7]); k.vmodel('bed_old', x, z, Math.PI / 2, 1.15, 1); for (const dx of [-0.95, 0.95]) for (const dz of [-0.55, 0.55]) k.box('metal', x + dx, 0, z + dz, 0.05, 1.9, 0.05, { col: false, uv: 1 }); }
    k.container('cabinet', 9.5, -4.2, -Math.PI / 2, 'military', 'Footlocker');
    k.container('cabinet', 9.5, -5.8, -Math.PI / 2, 'military', 'Locker');
    k.note(2.4, -2.7, 0.0, 'n16');
    // generator room (west, front)
    k.box('rust', -7, 0, -5, 2.2, 1.5, 1.2, { uv: 1 }); k.box('metal', -7, 1.5, -5, 1.8, 0.35, 0.9, { col: false, uv: 1 });
    k.box('dark', -5.85, 0.5, -5, 0.08, 0.6, 0.6, { col: false, uv: 1 }); k.box('metal', -8.6, 0, -6.6, 0.8, 1.2, 0.8, { uv: 1 }); // fuel tank
    for (let i = 0; i < 3; i++) k.vmodel('barrel', -9.3, -2.8 - i * 0.8, 0, 0, 1, [0.33, 0.33, 0.9]);
    this.genLight = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 2 })); this.genLight.position.set(-5.8, 1.25, -4.6); k.group.add(this.genLight);
    { const [x, z] = k.w(-5.4, -5); k.inter.push(g.interact.add({ x, y: POCKET_Y + 1, z, r: 1.9, id: 'bunker_gen', kind: 'station', label: () => this.genLabel(), action: () => this.useGenerator() })); }
    // lab (east, back)
    k.vmodel('table', 4, -12.4, 0, 0, 1.1, [0.8, 0.5, 0.9]); k.vmodel('table', 7.5, -12.4, 0, 0, 1.1, [0.8, 0.5, 0.9]); k.vmodel('chair', 4, -13.5, Math.PI, 0, 1);
    k.box('dark', 7.5, 0.84, -12.2, 0.7, 0.45, 0.06, { col: false, uv: 1 });
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), new THREE.MeshStandardMaterial({ color: 0x103018, emissive: 0x30ff70, emissiveIntensity: 0.2 })); this.screen.position.set(7.5, 1.065, -12.16); this.screen.rotation.y = Math.PI; k.group.add(this.screen);
    { const [x, z] = k.w(7.5, -13.2); k.inter.push(g.interact.add({ x, y: POCKET_Y + 1, z, r: 1.6, id: 'bunker_term', kind: 'note', label: () => st.power ? 'Read terminal' : 'Terminal (no power)', action: () => { if (!st.power) { g.ui.toast('The screen is dead. The bunker has no power.'); return; } g.readNote(NOTES.find(n => n.id === 'n17')); } })); }
    k.container('medcab', 9.6, -15.5, -Math.PI / 2, 'medical', 'Lab Cabinet');
    k.container('medcab', 2.0, -16.5, 0, 'medical', 'Medical Cabinet');
    for (let i = 0; i < 3; i++) k.box('glass', 5 + i * 1.6, 0, -16.4, 1.2, 2.2, 0.04, { uv: 1 });
    // armory (west, back): blast door on the corridor
    for (let i = 0; i < 3; i++) k.vmodel('milcrate', -8.8, -12 - i * 1.4, Math.PI / 2, 0, 1, [0.55, 0.3, 0.6]);
    for (let i = 0; i < 4; i++) k.box('trimDark', -4 - i * 0.9, 0.8, -16.75, 0.12, 1.2, 0.1, { col: false, uv: 1 }); // gun rack
    k.box('metal', -5.5, 0.4, -16.7, 4, 0.08, 0.3, { col: false, uv: 1 }); k.box('metal', -5.5, 1.5, -16.7, 4, 0.08, 0.3, { col: false, uv: 1 });
    k.container('milcrate', -3.6, -12.2, 0.2, 'military', 'Ammo Crate');
    k.container('crate', -6.2, -12, -0.1, 'military', 'Weapons Crate');
    { const [x, z] = k.w(-8.6, -15.6); k.inter.push(g.interact.add({ x, y: POCKET_Y + 1, z, r: 1.8, id: 'bunker_armory', kind: 'container', label: () => st.armory ? 'Armory Locker (empty)' : 'Open Armory Locker', action: () => this.lootArmory() })); }
    k.box('rust', -9.4, 0, -15.6, 0.6, 2.0, 1.2, { uv: 1 });
    // blast door: a sliding steel slab across the armory doorway
    this.blast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.5, 1.62), mat('rust')); this.blast.castShadow = true;
    const bz = -14; this.blast.position.set(-1.5, 1.25, bz); k.group.add(this.blast);
    k.box('trimDark', -1.32, 2.55, bz, 0.06, 0.25, 2.0, { col: false, uv: 1 });
    this.blastCol = k.collider(-1.5, 0, bz, 0.14, 0.82, 2.5);
    this.blastOpen = st.power ? 1 : 0; if (st.power) this.blastCol.enabled = false;
    { const [x, z] = k.w(-0.9, bz); k.inter.push(g.interact.add({ x, y: POCKET_Y + 1, z, r: 1.6, id: 'bunker_blast', kind: 'door', enabled: true, label: () => st.power ? 'Armory (open)' : 'Blast door: no power', action: () => { if (!st.power) g.ui.toast('The blast door will not budge. Get the generator running.'); } })); }
    // containment: cells along the back, one smashed open
    for (let i = 0; i < 4; i++) {
      const x = -5.2 + i * 3.5;
      k.box('interior', x - 1.6, 0, -29, 0.2, H, 6, {});
      if (i !== 2) k.box('glass', x, 0, -26, 3.2, H, 0.06, { uv: 1 });
      else { k.box('glass', x - 1.1, 0, -26, 1.0, 1.0, 0.06, { uv: 1 }); k.box('glass', x + 1.2, 1.5, -26, 0.8, 1.2, 0.06, { col: false, uv: 1 }); }
      k.box('metal', x, 0.01, -29.5, 1.0, 0.04, 2.0, { col: false, uv: 1 });
    }
    k.box('interior', 6.8, 0, -29, 0.2, H, 6, {});
    k.note(-3, -22, 0, 'n18');
    for (let i = 0; i < 4; i++) k.box(i % 2 ? 'dark' : 'trimDark', -1.5 + i, 0.005, -20.6, 1, 0.01, 0.3, { col: false, uv: 1 });
    this.wardenChest = (() => { const [x, z] = k.w(3.6, -29.5); return g.interact.add({ x, y: POCKET_Y + 1, z, r: 1.6, id: 'bunker_cache', kind: 'container', label: () => st.warden ? (st.cache ? 'Prototype Case (empty)' : 'Open Prototype Case') : 'Prototype Case (locked: the Warden has the key)', action: () => this.lootCache() }); })();
    k.vmodel('milcrate', 3.6, -29.5, 0, 0, 1.1, [0.6, 0.33, 0.7]);
    k.finish(g.scene);
    this.inside = k;
    this.populate();
  }
  // ---------- inhabitants ----------
  populate() {
    const g = this.game, st = this.st, E = g.enemies, Y = POCKET_Y;
    this.spawned = [];
    const W = (lx, lz) => [BUNKER.x + lx, BUNKER.z + lz];
    const restocked = g.state.time - st.cleared > 2 * 1440;
    if (restocked) {
      for (const [t, lx, lz] of [['infected', 0.5, -7], ['infected', -0.6, -11], ['runner', 5, -6], ['infected', 7.5, -3], ['infected', -6, -3.5], ['runner', 6, -15], ['infected', 0, -18.5]]) {
        const [x, z] = W(lx, lz); const e = E.create(t, x, z, { y: Y, guard: true }); e.state = 'idle'; e.home.set(x, e.pos.y, z); this.spawned.push(e);
      }
    }
    if (!st.warden) {
      const [x, z] = W(1.8, -29); const w = E.create('brute', x, z, { y: Y, guard: true, hpMul: 3.2 });
      w.warden = true; w.rig.root.scale.multiplyScalar(1.12); w.state = 'idle'; w.T = Object.assign({}, w.T, { dmg: 34, sight: 14, xp: 400 }); w.home.set(x, w.pos.y, z);
      this.warden = w; this.spawned.push(w);
    }
  }
  // ---------- interactions ----------
  genLabel() { const st = this.st; return st.power ? 'Generator (running)' : st.fuel ? 'Start the generator' : 'Generator: needs a Gas Can'; }
  useGenerator() {
    const g = this.game, st = this.st;
    if (st.power) { g.ui.toast('The generator hums steadily.'); return; }
    if (!st.fuel) {
      if (!g.inv.has('gas_can', 1)) { g.ui.toast('The tank is bone dry. Bring a Gas Can.'); return; }
      g.inv.remove('gas_can', 1); st.fuel = true; g.player.rig.play('interact', 1); g.audio.play('pickup'); g.ui.toast('You pour the fuel into the generator. Now start it.'); return;
    }
    st.power = true; g.player.rig.play('gather', 1.2); g.audio.play('build'); g.fx.burst(new THREE.Vector3(BUNKER.x - 5.8, POCKET_Y + 1.2, BUNKER.z - 5), 0xffd080, 10, 2);
    g.ui.banner('Power restored', 'The lights come on. Somewhere deeper, a blast door grinds open.');
    g.addXP(80); g.events.emit('bunkerpower');
    // the noise wakes everything down here
    for (const e of this.spawned) if (!e.dead) { e.alertT = 3; e.state = 'chase'; }
  }
  lootArmory() {
    const g = this.game, st = this.st; if (st.armory) return;
    st.armory = true; g.player.rig.play('gather', 0.8);
    const items = { hunting_rifle: 1, rifle_ammo: 20, mil_helmet: 1, medkit: 1, bp_rifle_ammo: 1 };
    for (const k in items) g.inv.addOrDrop(k, items[k]);
    g.ui.toast('Armory Locker: Hunting Rifle, 20 rifle rounds, Military Helmet, Medkit, Rifle Ammo blueprint'); g.audio.play('quest'); g.events.emit('loot');
  }
  lootCache() {
    const g = this.game, st = this.st;
    if (!st.warden) { g.ui.toast('Locked. The keycard must be on whatever broke out of that cell.'); return; }
    if (st.cache) return;
    st.cache = true; const items = { bp_kevlar: 1, kevlar: 1, antibiotics: 3, electronics: 4, signal_booster: 0 };
    for (const k in items) if (items[k]) g.inv.addOrDrop(k, items[k]);
    g.ui.toast('Prototype Case: Kevlar Vest, Kevlar blueprint, 3 Antibiotics, 4 Electronics'); g.audio.play('quest'); g.events.emit('loot');
  }
  // ---------- travel ----------
  enter() {
    const g = this.game, st = this.st;
    this.fade('Descending');
    st.visits++;
    g.player.setPos(BUNKER.x + ARRIVE[0], POCKET_Y + 0.15, BUNKER.z + ARRIVE[1]); g.player.yaw = Math.PI; g.cam.yaw = Math.PI;
    g.indoors = true;
    if (!this.inside) this.buildInside();
    if (st.visits === 1) setTimeout(() => g.ui.banner('Bunker 7', st.power ? 'Power is on' : 'No power. Find the generator.'), 900);
  }
  exit() {
    const g = this.game;
    this.fade('');
    const x = BUNKER.x, z = BUNKER.z + 4.6;
    g.player.setPos(x, terrainHeight(x, z) + 0.3, z); g.player.yaw = 0; g.cam.yaw = 0;
    g.indoors = false; this.unloadInside();
  }
  fade(text) { const f = document.getElementById('fade'); if (!f) return; f.textContent = text; f.style.transition = 'none'; f.classList.add('on'); void f.offsetWidth; f.style.transition = ''; setTimeout(() => f.classList.remove('on'), 120); }
  unloadInside() {
    if (!this.inside) return;
    const g = this.game, st = this.st;
    if (this.spawned.length && this.spawned.filter(e => !e.warden).every(e => e.dead)) st.cleared = g.state.time;
    for (const e of this.spawned) if (g.enemies.list.includes(e)) g.enemies.remove(e);
    g.interact.remove(this.wardenChest);
    g.structures.unload(this.inside); this.inside = null; this.spawned = []; this.warden = null; this.announced = false;
  }
  update(dt) {
    const g = this.game, p = g.player.pos, st = this.st;
    const inside = this.isInside();
    g.indoors = inside;
    if (inside && !this.inside) this.buildInside();
    if (!inside && this.inside) this.unloadInside();
    const dSurf = Math.hypot(p.x - BUNKER.x, p.z - BUNKER.z);
    if (!inside && dSurf < 380 && !this.surface) this.buildSurface();
    if (this.surface && (inside || dSurf > 460)) { g.structures.unload(this.surface); this.surface = null; }
    if (!this.inside) return;
    this.t += dt;
    // lights: emergency red until the generator runs, flicker in the corridor
    for (const L of this.lightsArr) {
      const on = st.power ? L.on * (L.flicker && Math.sin(this.t * 23) * Math.sin(this.t * 7.3) > 0.8 ? 0.2 : 1) : L.emergency;
      L.l.intensity += (on - L.l.intensity) * Math.min(1, dt * 6);
      L.l.color.set(st.power ? (L.col || 0xffe8c8) : 0xff3a2a);
      L.bulb.material.emissiveIntensity = st.power ? 2.2 : L.emergency ? 0.6 : 0; L.bulb.material.emissive.set(st.power ? 0xfff0d0 : 0xff3020);
    }
    if (this.genLight) this.genLight.material.color.set(st.power ? 0x30ff40 : 0xff2020), this.genLight.material.emissive.set(st.power ? 0x30ff40 : 0xff2020);
    if (this.screen) this.screen.material.emissiveIntensity = st.power ? 1.4 : 0.02;
    // blast door slides into the wall once powered
    const tgt = st.power ? 1 : 0; this.blastOpen += (tgt - this.blastOpen) * Math.min(1, dt * 0.8);
    if (this.blast) { this.blast.position.z = -14 + this.blastOpen * 1.65; if (this.blastCol) this.blastCol.enabled = this.blastOpen < 0.5; }
    // the Warden wakes when you step into containment
    const w = this.warden;
    if (w && !w.dead && !this.announced && (w.state === 'chase' || p.z < BUNKER.z - 20.5)) { this.announced = true; w.state = 'chase'; w.alertT = 5; g.ui.banner('The Warden', 'Specimen W is loose.'); g.audio.play('growl', { pos: w.pos, pitch: 0.5 }); }
    if (w && w.dead && !st.warden) {
      st.warden = true; g.addXP(300); g.events.emit('warden');
      g.ui.banner('Specimen W is dead', 'Its keycard opens the prototype case in containment.'); g.audio.play('quest');
    }
  }
}
