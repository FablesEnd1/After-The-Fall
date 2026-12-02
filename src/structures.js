// Procedural buildings: houses, cabins, shops, ruins, military base, radio tower, survivor camp, bridges, vehicles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeo, mat, getTex } from './textures.js';
import { model, paint, xf } from './models.js';
import { propMat } from './world.js';
import { makeBox, addCollider, removeCollider } from './collision.js';
import { mulberry32, hashStr } from './noise.js';
import { NOTES } from './data.js';
const SPECIAL_NOTES = { pharmacy: 'n6', ranger: 'n7', military: 'n8', banditcamp: 'n9', camp: 'n15' };
const NOTE_POOL = NOTES.filter(n => !Object.values(SPECIAL_NOTES).includes(n.id));
import { roads, terrainHeight } from './worldgen.js';
import { foliageAlphaFix } from './trees.js';
import { buildCar } from './vehicles.js';
import { artTex } from './art.js';
let _ivy = null;
const ivyMat = () => _ivy || (_ivy = foliageAlphaFix(new THREE.MeshStandardMaterial({ map: artTex('leavesOak'), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9 })));

const SIDINGS = ['sidingWhite', 'sidingBlue', 'sidingYellow', 'sidingRed', 'sidingGreen'];
const carMats = {};
function carMat(i) {
  const cols = [0x8a3a30, 0x3a5a7a, 0x6a6a62, 0x9a8a4a, 0x3a5a42, 0xc0bcb0];
  return carMats[i] || (carMats[i] = new THREE.MeshStandardMaterial({ vertexColors: true, color: cols[i % 6], roughness: 0.65, metalness: 0.3, flatShading: true }));
}

export class Kit {
  constructor(game, b) {
    this.game = game; this.b = b;
    this.group = new THREE.Group();
    this.group.position.set(b.x, b.h, b.z); this.group.rotation.y = b.rot;
    this.cos = Math.cos(b.rot); this.sin = Math.sin(b.rot);
    this.parts = {}; this.vparts = []; this.ivyParts = [];
    this.cols = []; this.inter = []; this.doors = []; this.lights = []; this.stations = []; this.extra = [];
    this.ci = 0;
  }
  w(lx, lz) { return [this.b.x + lx * this.cos + lz * this.sin, this.b.z - lx * this.sin + lz * this.cos]; }
  box(m, x, y, z, w, h, d, o = {}) {
    const g = boxGeo(w, h, d, o.uv || 2);
    if (o.rx || o.ry || o.rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0)));
    g.translate(x, y + (this.yo || 0) + h / 2, z);
    (this.parts[m] = this.parts[m] || []).push(g);
    if (o.col !== false) this.collider(x, y, z, w / 2, d / 2, h, o.ry || 0, o);
    return g;
  }
  collider(x, y, z, hx, hz, h, ry = 0, o = {}) {
    const [wx, wz] = this.w(x, z);
    const yo = this.yo || 0;
    const c = addCollider(makeBox(wx, this.b.h + y + yo, wz, hx, hz, this.b.h + y + yo + h, this.b.rot + ry, { noStand: o.noStand, noCam: o.noCam, ramp: o.ramp, building: this.b.id }));
    this.cols.push(c); return c;
  }
  vmodel(name, x, z, ry = 0, y = 0, s = 1, col = null) {
    const g = model(name).clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s)));
    this.vparts.push(g);
    if (col) this.collider(x, y, z, col[0] * s, col[1] * s, col[2] * s, ry);
    return g;
  }
  container(modelName, x, z, ry, loot, label, opts = {}) {
    if (modelName === 'barrelc') modelName = 'barrel';
    const col = { barrel: [0.35, 0.35, 0.9], cabinet: [0.5, 0.25, 1], fridge: [0.4, 0.35, 1.8], crate: [0.45, 0.35, 0.7], milcrate: [0.55, 0.3, 0.6], toolbox: [0.35, 0.18, 0.4], medcab: [0.45, 0.22, 1.6], shelf: [0.6, 0.22, 1.8] }[modelName] || [0.4, 0.4, 0.8];
    this.vmodel(modelName, x, z, ry, opts.y || 0, 1, col);
    const id = this.b.id + '_c' + (this.ci++);
    const [wx, wz] = this.w(x, z);
    this.inter.push(this.game.interact.add({ x: wx, y: this.b.h + (opts.y || 0) + 0.6, z: wz, r: 1.8, id, kind: 'container',
      label: () => (this.game.containerEmpty(id) ? `${label} (empty)` : `Search ${label}`), action: () => this.game.openContainer(id, loot, label, opts.quest) }));
  }
  note(x, z, y, noteId) {
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.004, 0.3), new THREE.MeshStandardMaterial({ color: 0xe8e0c8, roughness: 0.9, emissive: 0x302a18 }));
    paper.position.set(x, y + 0.004, z); paper.rotation.y = Math.random() * 3; this.group.add(paper);
    const [wx, wz] = this.w(x, z); const n = NOTES.find(n => n.id === noteId);
    this.inter.push(this.game.interact.add({ x: wx, y: this.b.h + y + 0.4, z: wz, r: 1.6, id: this.b.id + '_note', kind: 'note', label: () => (this.game.state.notes || {})[noteId] ? `Read "${n.title}"` : 'Read Note', action: () => this.game.readNote(n) }));
  }
  door(x, z, ry, width = 1.0, height = 2.15, m = 'planks') {
    const pivot = new THREE.Group();
    pivot.position.set(x - Math.cos(ry) * width / 2, 0.12 + (this.yo || 0), z + Math.sin(ry) * width / 2);
    pivot.rotation.y = ry;
    const mesh = new THREE.Mesh(boxGeo(width, height, 0.06, 1), mat(m));
    mesh.position.set(width / 2, height / 2, 0); mesh.castShadow = true; mesh.receiveShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), mat('metal')); knob.position.set(width - 0.12, 1.0, 0.05); mesh.add(knob);
    pivot.add(mesh); this.group.add(pivot);
    const col = this.collider(x, 0.1, z, width / 2, 0.08, height, ry);
    const id = this.b.id + '_d' + this.doors.length;
    const d = { pivot, col, open: !!this.game.state.doors[id], angle: 0, id };
    if (d.open) { d.angle = -1.6; pivot.rotation.y = ry - 1.6; col.enabled = false; }
    d.base = ry;
    const [wx, wz] = this.w(x, z);
    this.inter.push(this.game.interact.add({ x: wx, y: this.b.h + (this.yo || 0) + 1, z: wz, r: 1.8, id, kind: 'door', label: () => d.open ? 'Close Door' : 'Open Door',
      action: () => { d.open = !d.open; d.col.enabled = !d.open; this.game.state.doors[id] = d.open; this.game.audio.play('door'); } }));
    this.doors.push(d);
    return d;
  }
  // wall along local X from x0..x1 at z, or along Z if axis==='z'
  wall(m, axis, a0, a1, c, H, t, openings = [], inner = 'interior') {
    openings = openings.slice().sort((p, q) => p.at - q.at);
    let cur = a0;
    const seg = (s0, s1, y0, y1) => {
      if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
      const mid = (s0 + s1) / 2, len = s1 - s0;
      if (axis === 'x') { this.box(m, mid, y0, c, len, y1 - y0, t); }
      else this.box(m, c, y0, mid, t, y1 - y0, len);
    };
    for (const o of openings) {
      const s0 = o.at - o.w / 2, s1 = o.at + o.w / 2;
      seg(cur, s0, 0, H);
      if (o.y0 > 0) seg(s0, s1, 0, o.y0);
      seg(s0, s1, o.y1, H);
      // frames around windows and doors
      if (!this.noTrim && (o.glass || o.y0 === 0) && t <= 0.3) {
        const fw = 0.08, fd = t + 0.06, tm = o.glass ? 'trim' : 'trimDark';
        const fr = (a, y, wA, h) => axis === 'x' ? this.box(tm, a, y, c, wA, h, fd, { col: false, uv: 1 }) : this.box(tm, c, y, a, fd, h, wA, { col: false, uv: 1 });
        fr(o.at - o.w / 2 - fw / 2, o.y0, fw, o.y1 - o.y0); fr(o.at + o.w / 2 + fw / 2, o.y0, fw, o.y1 - o.y0);
        fr(o.at, o.y1, o.w + fw * 2, fw);
        if (o.glass) fr(o.at, o.y0 - 0.06, o.w + fw * 3, 0.07); // sill
      }
      if (o.glass) {
        const mid = o.at;
        if (axis === 'x') this.box(o.boarded ? 'plankDark' : 'glass', mid, o.y0, c, o.w, o.y1 - o.y0, 0.04, { uv: 1 });
        else this.box(o.boarded ? 'plankDark' : 'glass', c, o.y0, mid, 0.04, o.y1 - o.y0, o.w, { uv: 1 });
      }
      cur = s1;
    }
    seg(cur, a1, 0, H);
  }
  gableRoof(w, d, H, overhang = 0.4, pitch = 0.5, m = 'shingles', gableMat = 'sidingWhite') {
    const rise = (w / 2) * pitch;
    const slopeLen = Math.hypot(w / 2 + overhang, rise + overhang * pitch);
    const ang = Math.atan2(rise, w / 2);
    for (const s of [-1, 1]) {
      const g = boxGeo(slopeLen, 0.12, d + overhang * 2, 2);
      g.applyMatrix4(new THREE.Matrix4().makeRotationZ(s * -ang));
      g.translate(s * (w / 4 + overhang / 2) * 1.0, H + rise / 2 - overhang * pitch / 2 + 0.06, 0);
      (this.parts[m] = this.parts[m] || []).push(g);
    }
    // gable triangles
    for (const zs of [-1, 1]) {
      const geo = new THREE.BufferGeometry();
      const z = zs * d / 2;
      const v = [-w / 2, H, z, w / 2, H, z, 0, H + rise, z];
      const a = zs > 0 ? v : [v[3], v[4], v[5], v[0], v[1], v[2], v[6], v[7], v[8]];
      const bk = [a[3], a[4], a[5], a[0], a[1], a[2], a[6], a[7], a[8]].map((q, i) => i % 3 === 2 ? q - zs * 0.02 : q);
      geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...bk], 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, w / 2, 0, w / 4, rise / 2, w / 2, 0, 0, 0, w / 4, rise / 2], 2));
      geo.computeVertexNormals();
      (this.parts[gableMat] = this.parts[gableMat] || []).push(geo);
    }
    this.collider(0, H, 0, w / 2, d / 2, 0.3, 0, { noStand: true });
    this.box('interior', 0, H - 0.02, 0, w - 0.1, 0.05, d - 0.1, { col: false, uv: 3 }); // ceiling
    // fascia boards along the eaves and corner trim
    for (const s of [-1, 1]) this.box('trimDark', s * (w / 2 + overhang - 0.02), H - 0.12, 0, 0.06, 0.16, d + overhang * 2, { col: false, uv: 1 });
    if (!this.noTrim) for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box('trim', sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02), 0.14, H, 0.14, { col: false, uv: 1 });
    this.roofInfo = { w, d, H, rise };
  }
  chimney(x, z, base, height) { this.box('brick', x, base, z, 0.6, height, 0.6, { col: false, uv: 1 }); this.box('concrete', x, base + height, z, 0.72, 0.1, 0.72, { col: false, uv: 1 }); }
  porch(at, d, H, m = 'shingles') { // small roof over the front door on two posts
    this.box(m, at, H - 0.55, d / 2 + 0.75, 2.2, 0.08, 1.5, { col: false, rx: 0.18, noStand: true });
    for (const sx of [-1, 1]) this.box('trim', at + sx * 0.95, 0, d / 2 + 1.35, 0.1, H - 0.5, 0.1, { uv: 1 });
  }
  ivy(x, z, ry, y0, h, w) { // patch of creeping leaves on a wall face
    const rng = Math.random; const n = Math.round(w * h * 5);
    for (let i = 0; i < n; i++) {
      const g = new THREE.PlaneGeometry(0.55 + rng() * 0.4, 0.55 + rng() * 0.4);
      g.rotateZ(rng() * Math.PI); g.translate((rng() - 0.5) * w, y0 + Math.pow(rng(), 1.6) * h, 0.03 + rng() * 0.05);
      g.rotateY(ry); g.translate(x, 0, z);
      const k = 0.8 + rng() * 0.3, col = new Float32Array(g.attributes.position.count * 3).fill(0).map((_, j) => (j % 3 === 2 ? 0.75 : 0.95) * k);
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      this.ivyParts.push(g);
    }
  }
  flatRoof(w, d, H, m = 'concrete') { this.box(m, 0, H, 0, w + 0.3, 0.25, d + 0.3, { noStand: true }); }
  finish(scene) {
    for (const m in this.parts) {
      const geos = this.parts[m].map(g => { const ng = g.index ? g.toNonIndexed() : g; if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2)); if (!ng.attributes.normal) ng.computeVertexNormals(); return ng; });
      const g = mergeGeometries(geos, false);
      const mesh = new THREE.Mesh(g, mat(m));
      mesh.castShadow = m !== 'glass'; mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    if (this.ivyParts.length) {
      const mesh = new THREE.Mesh(mergeGeometries(this.ivyParts, false), ivyMat()); mesh.castShadow = true;
      this.group.add(mesh);
    }
    if (this.vparts.length) {
      const g = mergeGeometries(this.vparts, false);
      const mesh = new THREE.Mesh(g, propMat); mesh.castShadow = true; mesh.receiveShadow = true;
      this.group.add(mesh);
    }
    scene.add(this.group);
    return this;
  }
}

export class Structures {
  constructor(game) { this.game = game; this.scene = game.scene; this.doors = []; this.bridgesBuilt = false; this.fires = []; }
  build(b) {
    const k = new Kit(this.game, b);
    const rng = mulberry32(hashStr(b.id));
    const fn = this['b_' + (b.type2 || b.type)] || this.b_house;
    fn.call(this, k, rng, b);
    // lore notes: fixed ones at story locations, random ones in ordinary buildings
    const t = b.type2 || b.type;
    if (SPECIAL_NOTES[t]) k.note(t === 'camp' ? -3 : t === 'banditcamp' ? 2.5 : 0.6, t === 'camp' ? 5.5 : t === 'banditcamp' ? -3 : 0.4, t === 'camp' ? 0 : 0.17, SPECIAL_NOTES[t]);
    else if (['house', 'house2', 'cabin', 'shop', 'garage', 'ruin'].includes(t) && hashStr(b.id + 'n') % 100 < 40) k.note((rng() - 0.5) * (b.w - 3), (rng() - 0.5) * (b.d - 3), 0.17, NOTE_POOL[hashStr(b.id) % NOTE_POOL.length].id);
    k.finish(this.scene);
    this.doors.push(...k.doors);
    for (const s of k.stations) this.game.stations.push(s);
    return k;
  }
  unload(k) {
    this.scene.remove(k.group);
    k.group.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
    for (const c of k.cols) removeCollider(c);
    for (const i of k.inter) this.game.interact.remove(i);
    for (const d of k.doors) { const ix = this.doors.indexOf(d); if (ix >= 0) this.doors.splice(ix, 1); }
    for (const s of k.stations) { const ix = this.game.stations.indexOf(s); if (ix >= 0) this.game.stations.splice(ix, 1); }
    for (const l of k.lights) { const ix = this.fires.indexOf(l); if (ix >= 0) this.fires.splice(ix, 1); }
    for (const e of k.extra) e();
  }
  update(dt) {
    for (const d of this.doors) {
      const target = d.open ? -1.6 : 0;
      d.angle += (target - d.angle) * Math.min(1, dt * 6);
      d.pivot.rotation.y = d.base + d.angle;
    }
    const t = performance.now() * 0.001;
    for (const f of this.fires) if (f.light) f.light.intensity = f.base * (0.85 + Math.sin(t * 13 + f.x) * 0.08 + Math.sin(t * 7.3) * 0.07);
  }
  addFire(k, x, z, y = 0, scale = 1) {
    const g = new THREE.Group();
    const logs = new THREE.Mesh(model('sticks'), propMat); logs.scale.setScalar(1.2 * scale); g.add(logs);
    for (let i = 0; i < 8; i++) { const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 * scale, 0), mat('stonewall')); const a = i / 8 * 6.28; st.position.set(Math.cos(a) * 0.55 * scale, 0.05, Math.sin(a) * 0.55 * scale); g.add(st); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28 * scale, 0.8 * scale, 6), new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.85 }));
    flame.position.y = 0.4 * scale; g.add(flame);
    const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.16 * scale, 0.55 * scale, 5), new THREE.MeshBasicMaterial({ color: 0xffe07a }));
    flame2.position.y = 0.3 * scale; g.add(flame2);
    g.position.set(x, y, z); k.group.add(g);
    const light = new THREE.PointLight(0xff8a3a, 18, 16, 1.8); light.position.set(x, y + 1.2, z); k.group.add(light);
    const [wx, wz] = k.w(x, z);
    const f = { light, base: 18, x: wx, z: wz, y: k.b.h + y, flame, flame2 };
    this.fires.push(f); k.lights.push(f);
    this.game.fx.flames.push(f);
    k.extra.push(() => { const ix = this.game.fx.flames.indexOf(f); if (ix >= 0) this.game.fx.flames.splice(ix, 1); });
    return f;
  }

  decorate(k, rng, b, H, doorAt, cabin = false) {
    const { w, d } = b, ri = k.roofInfo;
    if (rng() < 0.7) k.chimney(w / 2 - 1.0, -d / 4, H - 0.2, (ri ? ri.rise : 1.5) + 1.0);
    if (!cabin && rng() < 0.6) k.porch(doorAt, d, H);
    // overgrowth: the world has been abandoned for months
    const faces = [[0, d / 2 + 0.11, 0], [0, -d / 2 - 0.11, Math.PI], [w / 2 + 0.11, 0, Math.PI / 2], [-w / 2 - 0.11, 0, -Math.PI / 2]];
    for (const [fx, fz, ry] of faces) if (rng() < 0.55) {
      const along = ry === 0 || ry === Math.PI ? w : d, off = (rng() - 0.5) * along * 0.5;
      const x = fx + (Math.abs(Math.sin(ry)) < 0.5 ? off : 0), z = fz + (Math.abs(Math.sin(ry)) > 0.5 ? off : 0);
      k.ivy(x, z, ry, 0, 1.2 + rng() * (H - 0.8), 1.2 + rng() * 2);
    }
    if (rng() < 0.5) k.vmodel('tire', w / 2 + 0.8, d / 2 - 1, rng() * 3, 0.15);
  }
  // ---------- generic house ----------
  houseShell(k, rng, b, opt) {
    const { w, d } = b; const H = opt.H || 2.9, t = 0.2;
    const wm = opt.wallMat;
    k.box(opt.floorMat || 'floor', 0, 0, 0, w, 0.15, d, { uv: 2 });
    k.box('concrete', 0, -0.6, 0, w + 0.1, 0.6, d + 0.1, { col: false });
    const doorAt = opt.doorAt ?? 0;
    const win = (at, wdt = 1.1) => ({ at, w: wdt, y0: 0.95, y1: 2.0, glass: true, boarded: rng() < 0.35 });
    // front (+z)
    const front = [{ at: doorAt, w: opt.doorW || 1.0, y0: 0, y1: 2.2 }];
    if (w > 7 && !opt.noFrontWin) { front.push(win(doorAt > 0 ? -w / 4 : w / 4)); }
    k.wall(wm, 'x', -w / 2, w / 2, d / 2 - t / 2, H, t, front);
    // back
    const back = [];
    if (opt.backDoor) back.push({ at: 0, w: 1.0, y0: 0, y1: 2.2 }); else back.push(win(-w / 4)), back.push(win(w / 4));
    k.wall(wm, 'x', -w / 2, w / 2, -d / 2 + t / 2, H, t, back);
    // sides (along z)
    const side = d > 7 ? [win(-d / 4), win(d / 4)] : [win(0)];
    k.wall(wm, 'z', -d / 2 + t, d / 2 - t, -w / 2 + t / 2, H, t, side);
    k.wall(wm, 'z', -d / 2 + t, d / 2 - t, w / 2 - t / 2, H, t, opt.sideDoor ? [{ at: 0, w: 1.0, y0: 0, y1: 2.2 }] : side);
    if (!opt.noDoor) k.door(doorAt, d / 2 - t / 2, 0, opt.doorW || 1.0, 2.15, opt.doorMat || 'planks');
    if (opt.backDoor && !opt.noDoor) k.door(0, -d / 2 + t / 2, Math.PI, 1.0, 2.15, 'planks');
    // porch step
    k.box('concrete', doorAt, -0.3, d / 2 + 0.55, 1.6, 0.42, 0.9, { uv: 1 });
    return H;
  }
  // two-storey roadside motel: rooms on both floors, an outside staircase up the east end and a balcony walkway
  b_motel(k, rng, b) {
    const { w, d } = b, H = 3.0, t = 0.2, F = 3.1, rooms = 3, rw = w / rooms;
    const wm = ['sidingYellow', 'brick', 'sidingWhite'][Math.floor(rng() * 3)];
    k.box('concrete', 0, -0.6, 0, w + 0.1, 0.6, d + 0.1, { col: false });
    k.box('floor', 0, 0, 0, w, 0.15, d, { uv: 2 });
    k.box('floor', 0, H, 0, w, F - H, d, { uv: 2 }); // upper floor slab (and ground-floor ceiling)
    for (const lvl of [0, 1]) {
      k.yo = lvl * F;
      const front = [], back = [];
      for (let i = 0; i < rooms; i++) {
        const cx = -w / 2 + rw * (i + 0.5);
        front.push({ at: cx - 0.9, w: 1.0, y0: 0, y1: 2.2 }, { at: cx + 1.1, w: 1.3, y0: 0.95, y1: 2.0, glass: true, boarded: rng() < 0.4 });
        back.push({ at: cx, w: 0.9, y0: 1.25, y1: 2.0, glass: true, boarded: rng() < 0.5 });
      }
      k.wall(wm, 'x', -w / 2, w / 2, d / 2 - t / 2, H, t, front);
      k.wall(wm, 'x', -w / 2, w / 2, -d / 2 + t / 2, H, t, back);
      k.wall(wm, 'z', -d / 2 + t, d / 2 - t, -w / 2 + t / 2, H, t, []);
      k.wall(wm, 'z', -d / 2 + t, d / 2 - t, w / 2 - t / 2, H, t, []);
      for (let i = 1; i < rooms; i++) k.wall('interior', 'z', -d / 2 + t, d / 2 - t, -w / 2 + rw * i, H, 0.12, []);
      for (let i = 0; i < rooms; i++) k.door(-w / 2 + rw * (i + 0.5) - 0.9, d / 2 - t / 2, 0, 1.0, 2.15, lvl ? 'trimDark' : 'planks');
      // room numbers
      for (let i = 0; i < rooms; i++) k.box('trim', -w / 2 + rw * (i + 0.5) - 0.9, 2.35, d / 2 + 0.01, 0.3, 0.18, 0.02, { col: false, uv: 1 });
    }
    k.yo = 0;
    k.box('concrete', 0, F + H, 0, w + 0.5, 0.25, d + 0.5, { noStand: true });
    k.box('trimDark', 0, F + H + 0.25, d / 2 + 0.2, w + 0.5, 0.35, 0.1, { col: false, uv: 1 });
    // balcony walkway, posts and railing
    const bz = d / 2 + 0.95;
    k.box('concrete', 0, F - 0.15, bz, w, 0.15, 1.7, { uv: 1 });
    for (let x = -w / 2 + 0.2; x <= w / 2; x += w / 6) k.box('trimDark', x, 0, d / 2 + 1.7, 0.14, F - 0.15, 0.14, { uv: 1 });
    k.box('trimDark', 0, F + 0.95, d / 2 + 1.75, w, 0.07, 0.08, { col: false, uv: 1 });
    for (let x = -w / 2 + 0.3; x < w / 2; x += 0.45) k.box('trimDark', x, F, d / 2 + 1.75, 0.04, 0.95, 0.04, { col: false, uv: 1 });
    k.collider(0, F, d / 2 + 1.75, w / 2, 0.05, 1.0, 0, { noCam: true });
    k.collider(-w / 2 - 0.05, F, bz, 0.05, 0.85, 1.0, 0, { noCam: true });
    // outside staircase: rises from the back-east corner to a landing that joins the balcony
    const sx = w / 2 + 0.85, z0 = -d / 2 + 0.4, z1 = d / 2 + 0.1, L = z1 - z0, N = 14;
    for (let i = 0; i < N; i++) k.box('concrete', sx, 0, z0 + (i + 0.5) * L / N, 1.4, (i + 1) * F / N, L / N, { col: false, uv: 1 });
    k.collider(sx, 0, (z0 + z1) / 2, 0.7, L / 2, F, 0, { ramp: true });
    k.box('concrete', sx, F - 0.15, bz, 1.5, 0.15, 1.7, { uv: 1 });
    k.box('concrete', sx, 0, bz, 0.3, F - 0.15, 0.3, { uv: 1 });
    k.box('trimDark', sx + 0.72, 0, (z0 + z1) / 2, 0.06, F + 1.0, 0.06, { col: false, uv: 1 });
    k.box('trimDark', sx + 0.72, F / 2 + 0.95, (z0 + z1) / 2, 0.06, 0.06, L + 0.3, { col: false, uv: 1, rx: -Math.atan2(F, L) });
    k.collider(sx + 0.75, 0, (z0 + z1) / 2 + 0.85, 0.05, L / 2 + 0.85, F + 1.0, 0, { noCam: true });
    k.collider(sx, F, bz + 0.85, 0.75, 0.05, 1.0, 0, { noCam: true });
    // sign on a pole by the road
    k.box('trimDark', -w / 2 - 1.5, 0, d / 2 + 3.5, 0.14, 4.2, 0.14, { uv: 1 });
    k.box('sidingRed', -w / 2 - 1.5, 4.2, d / 2 + 3.5, 2.6, 0.9, 0.12, { col: false, uv: 1 });
    k.box('trim', -w / 2 - 1.5, 4.35, d / 2 + 3.57, 2.2, 0.55, 0.02, { col: false, uv: 1 });
    // rooms: beds, cabinets, loot; the best stash is upstairs
    for (const lvl of [0, 1]) for (let i = 0; i < rooms; i++) {
      const cx = -w / 2 + rw * (i + 0.5), y = lvl * F + 0.15;
      k.vmodel('bed_old', cx + 1.0, -d / 2 + 1.4, 0, y, 1); k.collider(cx + 1.0, lvl * F, -d / 2 + 1.4, 0.6, 1.0, 0.7);
      if (rng() < 0.7) k.vmodel('chair', cx - 1.6, -0.5, rng() * 3, y, 1);
      const upstairsStash = lvl === 1 && i === 1;
      if (upstairsStash) k.container('milcrate', cx - 1.4, -d / 2 + 0.8, 0.1, 'military', 'Duffel Bag', { y });
      else if (rng() < 0.75) k.container(rng() < 0.5 ? 'cabinet' : 'fridge', cx - 1.5, -d / 2 + 0.7, 0, lvl ? 'house' : rng() < 0.5 ? 'kitchen' : 'house', 'Room ' + (lvl + 1) + '0' + (i + 1), { y });
    }
    k.vmodel('barrel', w / 2 + 2.6, -d / 2 + 1, 0, 0, 1, [0.32, 0.32, 0.9]);
  }
  b_house(k, rng, b) {
    const wallMat = rng() < 0.2 ? 'brick' : SIDINGS[Math.floor(rng() * SIDINGS.length)];
    const H = this.houseShell(k, rng, b, { wallMat });
    k.gableRoof(b.w, b.d, H, 0.45, 0.55, 'shingles', wallMat);
    this.decorate(k, rng, b, H, 0);
    // interior
    const { w, d } = b;
    k.container('cabinet', -w / 2 + 0.7, -d / 2 + 0.5, 0, 'house', 'Cabinet');
    k.container('fridge', w / 2 - 0.6, -d / 2 + 0.6, 0, 'kitchen', 'Fridge');
    k.vmodel('table', 0.5, -0.5, rng() * 0.4, 0.15, 1, [0.7, 0.45, 0.8]);
    k.vmodel('chair', 1.3, -0.4, -1.4, 0.15); k.vmodel('chair', -0.3, -0.7, 1.2, 0.15);
    k.vmodel('bed_old', -w / 2 + 0.9, d / 2 - 1.8, 0, 0.15, 1, [0.6, 1.0, 0.7]);
    if (rng() < 0.6) k.vmodel('couch', w / 2 - 0.7, 0.6, -Math.PI / 2, 0.15, 1, [1.0, 0.45, 0.8]);
    if (rng() < 0.5) k.container('shelf', -w / 2 + 0.5, 0.5, Math.PI / 2, 'house', 'Shelf');
  }
  b_house2(k, rng, b) {
    const wallMat = rng() < 0.3 ? 'brick' : SIDINGS[Math.floor(rng() * SIDINGS.length)];
    const H = this.houseShell(k, rng, b, { wallMat, backDoor: true, doorAt: -1.5 });
    k.gableRoof(b.w, b.d, H, 0.45, 0.5, 'shingles', wallMat);
    this.decorate(k, rng, b, H, -1.5);
    const { w, d } = b;
    // interior partition along x at z=0 with doorway
    k.wall('interior', 'x', -w / 2 + 0.2, w / 2 - 0.2, -0.5, H, 0.12, [{ at: 1.5, w: 1.0, y0: 0, y1: 2.2 }]);
    k.container('cabinet', -w / 2 + 0.7, -d / 2 + 0.5, 0, 'house', 'Cabinet');
    k.container('fridge', w / 2 - 0.6, -d / 2 + 0.6, 0, 'kitchen', 'Fridge');
    k.container('cabinet', w / 2 - 0.5, -2.2, -Math.PI / 2, 'kitchen', 'Kitchen Cabinet');
    k.vmodel('table', -1.0, -2.6, 0, 0.15, 1, [0.7, 0.45, 0.8]);
    k.vmodel('chair', -1.0, -3.4, 0, 0.15); k.vmodel('chair', -1.0, -1.8, Math.PI, 0.15);
    k.vmodel('bed_old', w / 2 - 0.9, d / 2 - 1.5, 0, 0.15, 1, [0.6, 1.0, 0.7]);
    k.vmodel('bed_old', -w / 2 + 0.9, 1.5, 0, 0.15, 1, [0.6, 1.0, 0.7]);
    k.container('shelf', 0.5, 0.0, Math.PI, 'house', 'Bookshelf');
    k.vmodel('couch', w / 2 - 0.7, 2.2, -Math.PI / 2, 0.15, 1, [1.0, 0.45, 0.8]);
    if (rng() < 0.5) k.container('toolbox', -w / 2 + 0.5, 3.5, 0.5, 'garage', 'Toolbox', { y: 0.15 });
  }
  b_cabin(k, rng, b) {
    const H = this.houseShell(k, rng, b, { wallMat: 'planks', noFrontWin: true, H: 2.6 });
    k.gableRoof(b.w, b.d, H, 0.5, 0.75, 'plankDark', 'planks');
    this.decorate(k, rng, b, H, 0, true);
    k.container('crate', -b.w / 2 + 0.7, -b.d / 2 + 0.6, 0.2, 'camping', 'Supply Crate');
    k.vmodel('bed_old', b.w / 2 - 0.8, -0.4, 0, 0.15, 1, [0.6, 1.0, 0.7]);
    k.vmodel('table', -0.6, 0.8, 0.3, 0.15, 1, [0.7, 0.45, 0.8]);
    if (rng() < 0.5) k.container('cabinet', -b.w / 2 + 0.4, 0.8, Math.PI / 2, 'house', 'Cupboard');
    k.vmodel('barrel', b.w / 2 + 0.6, b.d / 2 - 0.5, 0, 0, 1, [0.32, 0.32, 0.9]);
  }
  b_garage(k, rng, b) {
    const { w, d } = b; const H = 3.2;
    k.box('concrete', 0, 0, 0, w, 0.12, d);
    k.wall('rust', 'x', -w / 2, w / 2, d / 2 - 0.1, H, 0.2, [{ at: 0, w: 3.8, y0: 0, y1: 2.8 }]);
    k.wall('rust', 'x', -w / 2, w / 2, -d / 2 + 0.1, H, 0.2, [{ at: w / 4, w: 1.0, y0: 1.2, y1: 2.0, glass: true, boarded: true }]);
    k.wall('rust', 'z', -d / 2 + 0.2, d / 2 - 0.2, -w / 2 + 0.1, H, 0.2, [{ at: 0, w: 1.0, y0: 0, y1: 2.2 }]);
    k.wall('rust', 'z', -d / 2 + 0.2, d / 2 - 0.2, w / 2 - 0.1, H, 0.2);
    k.box('metal', 0, 2.8, d / 2 - 0.1, 3.8, 0.4, 0.22); // rolled door
    k.door(-w / 2 + 0.1, 0, -Math.PI / 2, 1.0, 2.15, 'rust');
    k.flatRoof(w, d, H, 'rust');
    k.container('toolbox', -w / 2 + 0.6, -d / 2 + 0.5, 0, 'garage', 'Toolbox', { y: 0.9 });
    k.vmodel('table', -w / 2 + 0.9, -d / 2 + 0.6, 0, 0.12, 1, [0.7, 0.45, 0.8]);
    k.container('shelf', w / 2 - 0.4, -1, -Math.PI / 2, 'garage', 'Parts Shelf');
    k.vmodel('tire', 1.5, -d / 2 + 0.6, 0, 0.45, 1); k.vmodel('barrel', w / 2 - 0.6, d / 2 - 0.8, 0, 0.12, 1, [0.32, 0.32, 0.9]);
    if (rng() < 0.6) k.vmodel('car', 0, 0.4, Math.PI, 0.12, 1, [0.95, 2.1, 1.5]);
  }
  b_shop(k, rng, b) {
    const { w, d } = b; const H = 3.4;
    k.box('concrete', 0, 0, 0, w, 0.15, d);
    const wm = 'brick';
    k.wall(wm, 'x', -w / 2, w / 2, d / 2 - 0.1, H, 0.2, [{ at: 0, w: 1.6, y0: 0, y1: 2.3 }, { at: -w / 4 - 0.4, w: 3, y0: 0.6, y1: 2.6, glass: true }, { at: w / 4 + 0.4, w: 3, y0: 0.6, y1: 2.6, glass: true, boarded: rng() < 0.5 }]);
    k.wall(wm, 'x', -w / 2, w / 2, -d / 2 + 0.1, H, 0.2, [{ at: w / 2 - 1.5, w: 1.0, y0: 0, y1: 2.2 }]);
    k.wall(wm, 'z', -d / 2 + 0.2, d / 2 - 0.2, -w / 2 + 0.1, H, 0.2);
    k.wall(wm, 'z', -d / 2 + 0.2, d / 2 - 0.2, w / 2 - 0.1, H, 0.2);
    k.flatRoof(w, d, H);
    k.box('sidingRed', 0, H - 0.6, d / 2 + 0.15, w, 0.6, 0.1, { col: false }); // sign band
    k.door(w / 2 - 1.5, -d / 2 + 0.1, Math.PI, 1.0, 2.15, 'metal');
    for (let i = 0; i < 3; i++) k.container('shelf', -w / 2 + 2 + i * 2.6, -0.8, 0, b.loot || 'kitchen', 'Store Shelf');
    k.vmodel('table', w / 2 - 1.5, d / 2 - 2, 0, 0.15, 1, [0.7, 0.45, 0.8]);
    k.container('cabinet', w / 2 - 0.5, 0.5, -Math.PI / 2, 'house', 'Counter');
    for (let i = 0; i < 4; i++) k.vmodel('crate', -w / 2 + 0.7, -d / 2 + 0.6 + i * 0.75, rng(), 0.15, 1, [0.45, 0.35, 0.7]);
  }
  b_pharmacy(k, rng, b) {
    const { w, d } = b; const H = 3.4;
    k.box('concrete', 0, 0, 0, w, 0.15, d);
    k.wall('sidingWhite', 'x', -w / 2, w / 2, d / 2 - 0.1, H, 0.2, [{ at: 0, w: 1.6, y0: 0, y1: 2.3 }, { at: -3.5, w: 2.5, y0: 0.7, y1: 2.5, glass: true }, { at: 3.5, w: 2.5, y0: 0.7, y1: 2.5, glass: true }]);
    k.wall('sidingWhite', 'x', -w / 2, w / 2, -d / 2 + 0.1, H, 0.2);
    k.wall('sidingWhite', 'z', -d / 2 + 0.2, d / 2 - 0.2, -w / 2 + 0.1, H, 0.2);
    k.wall('sidingWhite', 'z', -d / 2 + 0.2, d / 2 - 0.2, w / 2 - 0.1, H, 0.2);
    k.wall('interior', 'x', -w / 2 + 0.2, w / 2 - 0.2, -1.5, H, 0.12, [{ at: 2.5, w: 1.0, y0: 0, y1: 2.2 }]);
    k.door(2.5, -1.5, 0, 1.0, 2.15, 'metal');
    k.flatRoof(w, d, H);
    // green cross sign
    k.box('sidingGreen', 0, H + 0.2, d / 2 + 0.1, 0.4, 1.2, 0.1, { col: false }); k.box('sidingGreen', 0, H + 0.6, d / 2 + 0.1, 1.2, 0.4, 0.1, { col: false });
    for (let i = 0; i < 3; i++) k.container('medcab', -w / 2 + 1.5 + i * 2.2, 0.1, Math.PI, 'medical', 'Medicine Cabinet');
    k.container('milcrate', -3, -d / 2 + 0.6, 0, 'medical', 'Back Room Safe', { quest: 'medical_supplies' });
    k.container('shelf', w / 2 - 0.4, 2.5, -Math.PI / 2, 'medical', 'Shelf');
  }
  b_ranger(k, rng, b) {
    const H = this.houseShell(k, rng, b, { wallMat: 'planks', H: 2.8 });
    k.gableRoof(b.w, b.d, H, 0.5, 0.6, 'shingles', 'planks');
    k.container('cabinet', -b.w / 2 + 0.7, -b.d / 2 + 0.5, 0, 'camping', 'Ranger Locker');
    k.container('crate', b.w / 2 - 0.8, -b.d / 2 + 0.6, 0, 'camping', 'Radio Desk Drawer', { quest: 'radio_manual' });
    k.vmodel('table', b.w / 2 - 1.2, -b.d / 2 + 1.5, 0, 0.15, 1, [0.7, 0.45, 0.8]);
    k.vmodel('bed_old', -b.w / 2 + 0.9, b.d / 2 - 1.6, 0, 0.15, 1, [0.6, 1.0, 0.7]);
    // small antenna
    k.box('metal', b.w / 2 - 0.5, H, -b.d / 2 + 0.5, 0.1, 5, 0.1, { col: false });
  }
  b_ruin(k, rng, b) {
    const { w, d } = b; const t = 0.25;
    const m = rng() < 0.5 ? 'brick' : 'concrete';
    k.box('concrete', 0, 0, 0, w, 0.15, d);
    const walls = [['x', -w / 2, w / 2, d / 2 - t / 2], ['x', -w / 2, w / 2, -d / 2 + t / 2], ['z', -d / 2 + t, d / 2 - t, -w / 2 + t / 2], ['z', -d / 2 + t, d / 2 - t, w / 2 - t / 2]];
    for (const [ax, a0, a1, c] of walls) {
      const n = 4; const L = (a1 - a0) / n;
      for (let i = 0; i < n; i++) {
        if (rng() < 0.25) continue;
        const h = 0.6 + rng() * 2.6, s0 = a0 + i * L, mid = s0 + L / 2;
        if (ax === 'x') k.box(m, mid, 0, c, L, h, t); else k.box(m, c, 0, mid, t, h, L);
      }
    }
    for (let i = 0; i < 8; i++) k.box(m, (rng() - 0.5) * w, 0.1, (rng() - 0.5) * d, 0.4 + rng(), 0.2 + rng() * 0.4, 0.4 + rng(), { ry: rng() * 3, rx: rng() * 0.4, col: false });
    k.container('crate', (rng() - 0.5) * (w - 2), (rng() - 0.5) * (d - 2), rng() * 3, rng() < 0.5 ? 'house' : 'garage', 'Debris Crate');
    if (rng() < 0.6) k.vmodel('barrel', w / 2 - 0.8, -d / 2 + 0.8, 0, 0.1, 1, [0.32, 0.32, 0.9]);
  }
  b_gas(k, rng, b) {
    // canopy + small shop
    const { w, d } = b;
    k.box('concrete', 0, 0, 0, w, 0.1, d, { col: false });
    for (const [x, z] of [[-5, 1.5], [5, 1.5], [-5, 5], [5, 5]]) k.box('metal', x, 0, z, 0.35, 4.2, 0.35);
    k.box('sidingRed', 0, 4.2, 3.2, 12, 0.6, 6, { noStand: true });
    for (const x of [-2.5, 2.5]) { k.box('sidingWhite', x, 0.1, 3.2, 0.7, 1.5, 0.5); }
    // shop at back
    const sw = 8, sd = 5, H = 3.2, zc = -3;
    k.wall('brick', 'x', -sw / 2, sw / 2, zc + sd / 2 - 0.1, H, 0.2, [{ at: -1.5, w: 1.1, y0: 0, y1: 2.2 }, { at: 1.8, w: 2.4, y0: 0.7, y1: 2.4, glass: true, boarded: true }]);
    k.wall('brick', 'x', -sw / 2, sw / 2, zc - sd / 2 + 0.1, H, 0.2);
    k.wall('brick', 'z', zc - sd / 2 + 0.2, zc + sd / 2 - 0.2, -sw / 2 + 0.1, H, 0.2);
    k.wall('brick', 'z', zc - sd / 2 + 0.2, zc + sd / 2 - 0.2, sw / 2 - 0.1, H, 0.2);
    k.box('concrete', 0, H, zc, sw + 0.3, 0.25, sd + 0.3, { noStand: true });
    k.door(-1.5, zc + sd / 2 - 0.1, 0, 1.1, 2.15, 'metal');
    k.container('shelf', 1, zc - 1.7, 0, 'kitchen', 'Snack Shelf');
    k.container('cabinet', -3.2, zc, Math.PI / 2, 'garage', 'Counter');
    k.container('toolbox', 3.3, zc - 1.6, 0, 'garage', 'Toolbox', { y: 0 });
  }
  b_military(k, rng, b) {
    const { w, d } = b;
    // perimeter: barriers and sandbags with gaps
    for (let x = -w / 2; x <= w / 2; x += 2.6) {
      if (Math.abs(x) > 3) { k.vmodel('barrier', x, d / 2, 0, 0, 1, [1.25, 0.25, 0.9]); }
      k.vmodel('barrier', x, -d / 2, 0, 0, 1, [1.25, 0.25, 0.9]);
    }
    for (let z = -d / 2 + 1.3; z < d / 2; z += 2.6) { k.vmodel('barrier', -w / 2, z, Math.PI / 2, 0, 1, [1.25, 0.25, 0.9]); k.vmodel('barrier', w / 2, z, Math.PI / 2, 0, 1, [1.25, 0.25, 0.9]); }
    // bunker
    const bw = 10, bd = 8, H = 3, bz = -10;
    k.box('concrete', 0, 0, bz, bw, 0.15, bd, { col: false });
    k.wall('concrete', 'x', -bw / 2, bw / 2, bz + bd / 2 - 0.2, H, 0.4, [{ at: 0, w: 1.2, y0: 0, y1: 2.2 }]);
    k.wall('concrete', 'x', -bw / 2, bw / 2, bz - bd / 2 + 0.2, H, 0.4);
    k.wall('concrete', 'z', bz - bd / 2 + 0.4, bz + bd / 2 - 0.4, -bw / 2 + 0.2, H, 0.4);
    k.wall('concrete', 'z', bz - bd / 2 + 0.4, bz + bd / 2 - 0.4, bw / 2 - 0.2, H, 0.4);
    k.box('concrete', 0, H, bz, bw + 0.6, 0.5, bd + 0.6, { noStand: true });
    k.door(0, bz + bd / 2 - 0.2, 0, 1.2, 2.15, 'metal');
    k.container('milcrate', -3.5, bz - 2.8, 0, 'military', 'Comms Crate', { quest: 'transmitter_parts' });
    k.container('milcrate', 3.5, bz - 2.8, 0, 'military', 'Weapons Locker');
    k.container('milcrate', -3.8, bz + 1, Math.PI / 2, 'military', 'Supply Crate');
    k.container('medcab', 4.2, bz + 1, -Math.PI / 2, 'medical', 'Field Medical Cabinet');
    // tents
    for (const [x, z] of [[-14, 6], [-6, 8], [8, 7], [15, 5]]) { k.vmodel('tent', x, z, rng(), 0, 1.4, [1.5, 1.5, 2]); }
    k.container('milcrate', -14, 9, 0, 'military', 'Ammo Crate');
    k.container('milcrate', 15, 8.5, 0.3, 'military', 'Ration Crate');
    k.container('crate', 8, 10, 0, 'military', 'Supply Crate');
    // sandbags & watchtower
    for (const [x, z, r] of [[-8, 16, 0], [8, 16, 0], [-18, -3, 1.57], [18, -3, 1.57]]) k.vmodel('sandbags', x, z, r, 0, 1, [1, 0.3, 0.9]);
    for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) k.box('planks', 18 + x, 0, 14 + z, 0.2, 4.5, 0.2, { uv: 1 });
    k.box('planks', 18, 4.5, 14, 3.6, 0.2, 3.6); k.box('plankDark', 18, 4.7, 15.7, 3.6, 1, 0.1, { col: false });
    for (let i = 0; i < 3; i++) k.vmodel('truck', -12 + i * 7, -20 + (i % 2) * 2, 0.2 * i, 0, 1, [1.2, 3.9, 3]);
  }
  b_banditcamp(k, rng, b) {
    const { w, d } = b;
    // scrap-metal palisade with a gap facing +z
    const seg = (x, z, ry, len) => k.box(rng() < 0.5 ? 'rust' : 'metal', x, 0, z, len, 2.0 + rng() * 0.6, 0.15, { ry, rz: (rng() - 0.5) * 0.08, uv: 2 });
    for (let x = -w / 2; x < w / 2; x += 2.6) { seg(x + 1.3, -d / 2, 0, 2.7); if (Math.abs(x + 1.3) > 4) seg(x + 1.3, d / 2, 0, 2.7); }
    for (let z = -d / 2; z < d / 2; z += 2.6) { seg(-w / 2, z + 1.3, Math.PI / 2, 2.7); seg(w / 2, z + 1.3, Math.PI / 2, 2.7); }
    // burnt-out cars as barricades at the gate
    for (const [x, z, r] of [[-6, d / 2 + 3, 0.3], [6.5, d / 2 + 2.5, -0.4]]) { const c = buildCar('car', 2, true); c.group.position.set(x, 0, z); c.group.rotation.y = Math.PI / 2 + r; k.group.add(c.group); k.collider(x, 0, z, 2.1, 0.95, 1.5, Math.PI / 2 + r); }
    for (const [x, z, r] of [[-9, -6, 0.2], [8, -8, -0.3], [-8, 7, 1.2], [9, 5, 2.4]]) k.vmodel('tent', x, z, r, 0, 1.4, [1.5, 1.5, 2]);
    this.addFire(k, 0, 0, 0, 1.1);
    for (const [x, z] of [[-1.8, 1.4], [1.9, -1.2], [1.4, 1.9]]) k.vmodel('crate', x, z, rng() * 3, 0, 0.8);
    // watchtower
    for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) k.box('plankDark', w / 2 - 4 + x, 0, -d / 2 + 4 + z, 0.2, 5, 0.2, { uv: 1 });
    k.box('planks', w / 2 - 4, 5, -d / 2 + 4, 3.2, 0.2, 3.2); k.box('rust', w / 2 - 4, 5.2, -d / 2 + 5.5, 3.2, 1.1, 0.1, { col: false });
    // flag
    k.box('metal', -w / 2 + 3, 0, -d / 2 + 3, 0.08, 6, 0.08, { uv: 1 }); k.box('clothTan', -w / 2 + 3.6, 5.1, -d / 2 + 3, 1.2, 0.8, 0.02, { col: false });
    k.container('crate', -3, -d / 2 + 2, 0, 'raiders', 'Raider Stash');
    k.container('milcrate', 4, -d / 2 + 2, 0, 'raiders', 'Weapons Crate');
    k.container('barrelc', -w / 2 + 2, 2, 0, 'raiders', 'Supply Barrel');
    for (let i = 0; i < 6; i++) k.vmodel('barrel', -w / 2 + 1.5 + (i % 3) * 0.7, d / 2 - 2 - Math.floor(i / 3) * 0.7, 0, 0, 1, [0.32, 0.32, 0.9]);
  }
  b_tower(k, rng, b) {
    // lattice tower
    const Ht = 32;
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      const g = boxGeo(0.25, Ht, 0.25, 1); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(z * 0.025, 0, -x * 0.025))); g.translate(x * 0.6, Ht / 2, z * 0.6);
      (k.parts.metal = k.parts.metal || []).push(g);
      k.collider(x * 0.85, 0, z * 0.85, 0.25, 0.25, 6);
    }
    for (let y = 2; y < Ht; y += 3) {
      const s = 2.4 - (y / Ht) * 1.1;
      for (const [rx, rz, w, d] of [[0, s, s * 2, 0.12], [0, -s, s * 2, 0.12], [s, 0, 0.12, s * 2], [-s, 0, 0.12, s * 2]]) k.box('metal', rx, y, rz, w, 0.12, d, { col: false, uv: 1 });
    }
    k.box('rust', 0, Ht, 0, 0.3, 4, 0.3, { col: false }); 
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 6, 0, 6.3, 0, 1.0), mat('metal')); dish.position.set(0.6, Ht - 3, 0); dish.rotation.z = -1.3; k.group.add(dish);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: 0x441111 })); beacon.position.y = Ht + 4.1; k.group.add(beacon);
    this.game.towerBeacon = beacon;
    // control hut
    const hz = 7;
    k.box('concrete', 0, 0, hz, 5, 0.15, 4, { col: false });
    k.wall('concrete', 'x', -2.5, 2.5, hz + 1.9, 2.7, 0.2, [{ at: 0, w: 1.0, y0: 0, y1: 2.2 }]);
    k.wall('concrete', 'x', -2.5, 2.5, hz - 1.9, 2.7, 0.2, [{ at: 0, w: 1.4, y0: 1.0, y1: 1.9, glass: true }]);
    k.wall('concrete', 'z', hz - 1.8, hz + 1.8, -2.4, 2.7, 0.2); k.wall('concrete', 'z', hz - 1.8, hz + 1.8, 2.4, 2.7, 0.2);
    k.box('concrete', 0, 2.7, hz, 5.3, 0.2, 4.3, { noStand: true });
    k.door(0, hz + 1.9, 0, 1.0, 2.15, 'metal');
    k.vmodel('table', 0, hz - 1.2, 0, 0.15, 1, [0.7, 0.45, 0.8]);
    k.box('dark', 0, 0.9, hz - 1.4, 1.2, 0.5, 0.4, { col: false });
    const [wx, wz] = k.w(0, hz - 1);
    k.inter.push(this.game.interact.add({ x: wx, y: b.h + 1, z: wz, r: 2.0, id: 'tower_console', kind: 'console', label: () => this.game.quests.towerLabel(), action: () => this.game.quests.useTower() }));
    k.container('crate', 1.8, hz + 1, 0, 'military', 'Maintenance Crate');
  }
  b_camp(k, rng, b) {
    const { w, d } = b;
    // palisade with gate on +z side
    const post = (x, z) => k.vmodel('palisadelog', x + (rng() - 0.5) * 0.06, z + (rng() - 0.5) * 0.06, rng() * 6.28, -0.1 - rng() * 0.35, 1, [0.3, 0.3, 3.3]);
    for (let x = -w / 2; x <= w / 2; x += 0.56) { post(x, -d / 2); if (Math.abs(x) > 3) post(x, d / 2); }
    for (let z = -d / 2 + 0.56; z < d / 2; z += 0.56) { post(-w / 2, z); post(w / 2, z); }
    // gate frame
    for (const gx of [-3.4, 3.4]) k.box('plankDark', gx, 0, d / 2, 0.45, 3.7, 0.45, { uv: 1 }); k.box('plankDark', 0, 3.4, d / 2, 7.4, 0.35, 0.35, { col: false });
    // tents & structures
    for (const [x, z, r] of [[-15, -12, 0.2], [-8, -14, -0.2], [12, -13, 0.4], [16, -4, 1.4], [-16, 4, 1.2]]) k.vmodel('tent', x, z, r, 0, 1.3, [1.3, 1.3, 2]);
    this.addFire(k, 0, 0, 0, 1.2);
    k.stations.push({ type: 'campfire', x: b.x, z: b.z, y: b.h });
    // workbench (camp)
    const [wbx, wbz] = k.w(-8, 6);
    k.vmodel('table', -8, 6, 0.2, 0, 1.1, [0.8, 0.5, 0.9]); k.vmodel('toolbox', -8, 6, 0.3, 0.83);
    k.stations.push({ type: 'workbench', x: wbx, z: wbz, y: b.h });
    // trader stall (rosa)
    k.box('planks', 12, 0, 6, 3, 1.0, 1.0, { uv: 1 }); k.box('clothTan', 12, 2.6, 6.5, 3.6, 0.08, 2.4, { col: false, rz: 0.1 });
    for (const [x, z] of [[10.3, 5.5], [13.7, 5.5], [10.3, 7.5], [13.7, 7.5]]) k.box('plankDark', x, 0, z, 0.12, 2.6, 0.12, { col: false, uv: 1 });
    for (let i = 0; i < 5; i++) k.vmodel('crate', 10 + i * 1.0, 8.6 + (i % 2) * 0.3, rng(), 0, 0.9, [0.45, 0.35, 0.7]);
    // medical tent (ellis)
    k.vmodel('tent', 14, -14 + 6, 0, 0, 1.6, [1.6, 1.6, 2]);
    k.vmodel('bed_old', 9, -9, 0.1, 0, 1, [0.6, 1.0, 0.7]); k.vmodel('bed_old', 6.5, -9, -0.1, 0, 1, [0.6, 1.0, 0.7]);
    k.vmodel('medcab', 10.5, -11, 0, 0, 1, [0.45, 0.22, 1.6]);
    // misc
    for (const [x, z] of [[-18, -16], [-17, -16.5], [21, -17], [-21, -17.5]]) k.vmodel('barrel', x, z, 0, 0, 1, [0.32, 0.32, 0.9]);
    // Haven stockpile: donations go here and fund camp projects
    for (const [x, z, r, sc] of [[7, -17.4, 0.1, 1], [8.1, -17.2, -0.2, 1], [7.5, -17.3, 0.3, 0.8], [9.1, -17.6, 0.5, 0.9]]) k.vmodel('crate', x, z, r, x === 7.5 ? 0.7 : 0, sc);
    k.vmodel('sandbags', 6.2, -18.2, 0.2, 0, 0.8); k.vmodel('milcrate', 9.6, -16.5, 1.4, 0, 1);
    k.collider(8.2, 0, -17.3, 1.8, 0.6, 1.2);
    { const [sx, sz] = k.w(8, -16.2); k.inter.push(this.game.interact.add({ x: sx, y: b.h + 0.8, z: sz, r: 2.2, id: 'haven_stock', kind: 'container', label: () => `Haven Stockpile · donate & build (${this.game.haven.tierInfo().name})`, action: () => this.game.ui.openHaven('donate') })); }
    k.vmodel('powerpole', -20, 0, 0, 0, 1);
    for (const [x, z] of [[-4, 3], [4, -3], [3, 4], [-3, -4]]) k.vmodel('chair', x, z, Math.atan2(-x, -z), 0, 1);
    k.vmodel('truck', -14, 14, 1.4, 0, 1, [1.2, 3.9, 3]);
    b.npcSpots = { marcus: k.w(2.5, 1.5), rosa: k.w(12, 7.4), ellis: k.w(8.5, -7.2) };
    this.game.npcs.ensure(b);
    // a stash box for the player
    k.container('crate', -6, -6, 0.3, 'camping', 'Camp Supply Crate');
    // bounty board
    k.box('plankDark', -4, 0, 9, 0.12, 2.2, 0.12, { uv: 1 }); k.box('plankDark', -1.6, 0, 9, 0.12, 2.2, 0.12, { uv: 1 });
    k.box('planks', -2.8, 1.0, 9, 2.6, 1.3, 0.08, { uv: 1 });
    for (let i = 0; i < 5; i++) k.box('trim', -3.8 + i * 0.5, 1.2 + (i % 2) * 0.4, 9.05, 0.32, 0.4, 0.01, { col: false, uv: 1 });
    { const [bx, bz] = k.w(-2.8, 9.6); k.inter.push(this.game.interact.add({ x: bx, y: b.h + 1, z: bz, r: 2.0, id: 'bounty_board', kind: 'board', label: () => `Bounty Board (${this.game.events2.bountySummary()})`, action: () => this.game.ui.openBounties() })); }
    // Haven supply crate, filled every morning by the survivors who live here
    k.vmodel('milcrate', 3, -4, 0.2, 0, 1.2, [0.66, 0.36, 0.7]);
    { const [cx, cz] = k.w(3, -4); k.inter.push(this.game.interact.add({ x: cx, y: b.h + 0.8, z: cz, r: 1.8, id: 'haven_crate', kind: 'container', label: () => this.game.events2.crateLabel(), action: () => this.game.events2.openCrate() })); }
  }
  // ---------- props ----------
  buildProp(p) {
    const b = { id: p.id, x: p.x, z: p.z, rot: p.rot, h: p.bridge ? p.h + 0.06 : terrainHeight(p.x, p.z) };
    const k = new Kit(this.game, b);
    const V = this.game.vehicles, vs = this.game.state.vehicles && this.game.state.vehicles[p.id];
    if (vs && vs.moved) { k.finish(this.scene); return k; } // this car is now a live vehicle somewhere else
    const kind = p.type === 'truck' ? 'pickup' : 'car', burnt = p.color === 2 && kind === 'car';
    const car = buildCar(kind, p.color, burnt);
    car.group.rotation.z = (hashStr(p.id) % 7 - 3) * 0.01;
    k.group.add(car.group);
    const half = car.length / 2;
    k.collider(0, 0, 0, 0.95, half - 0.05, 1.6);
    const tid = p.id + '_trunk'; const [tx, tz] = k.w(0, -half - 0.4);
    k.inter.push(this.game.interact.add({ x: tx, y: b.h + 0.8, z: tz, r: 1.6, id: tid, kind: 'container', label: () => this.game.containerEmpty(tid) ? 'Trunk (empty)' : (kind === 'pickup' ? 'Search Truck Bed' : 'Search Car Trunk'), action: () => this.game.openContainer(tid, 'garage', kind === 'pickup' ? 'Truck Bed' : 'Car Trunk') }));
    if (!burnt) {
      const [dx, dz] = k.w(1.3, 0.3);
      k.inter.push(this.game.interact.add({ x: dx, y: b.h + 1, z: dz, r: 1.8, id: p.id + '_door', kind: 'vehicle', label: () => { const st = V.st(p.id, p); return V.canDrive(st) ? `Drive ${kind === 'pickup' ? 'Pickup' : 'Car'}` : `Inspect ${kind === 'pickup' ? 'Pickup' : 'Car'} (condition ${Math.round(st.cond)}%, fuel ${Math.round(st.fuel)}%)`; }, action: () => { const st = V.st(p.id, p); if (V.canDrive(st)) V.driveFromProp(p.id, p); else V.inspect(p.id, p); } }));
    }
    k.finish(this.scene);
    return k;
  }
  ensureBridges() {
    if (this.bridgesBuilt) return; this.bridgesBuilt = true;
    for (const road of roads) {
      let i = 0;
      while (i < road.pts.length) {
        if (!road.bridge[i]) { i++; continue; }
        let j = i; while (j < road.pts.length && road.bridge[j]) j++;
        this.buildBridge(road, Math.max(0, i - 1), Math.min(road.pts.length - 1, j));
        i = j;
      }
    }
  }
  buildBridge(road, a, b) {
    const parts = { concrete: [], rust: [] };
    const w = road.w + 0.6;
    for (let k = a; k < b; k++) {
      const [ax, az] = road.pts[k], [bx, bz] = road.pts[k + 1];
      const ha = road.hs[k], hb = road.hs[k + 1];
      const L = Math.hypot(bx - ax, bz - az) + 0.3, ang = Math.atan2(bx - ax, bz - az);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, mh = (ha + hb) / 2;
      const pitch = Math.atan2(hb - ha, L);
      const deck = boxGeo(w * 2, 0.7, L, 3);
      deck.applyMatrix4(new THREE.Matrix4().makeRotationX(-pitch)); deck.applyMatrix4(new THREE.Matrix4().makeRotationY(ang)); deck.translate(mx, mh - 0.33, mz);
      parts.concrete.push(deck);
      for (const s of [-1, 1]) {
        const rail = boxGeo(0.25, 0.9, L, 1);
        rail.applyMatrix4(new THREE.Matrix4().makeRotationX(-pitch)); rail.translate(s * (w - 0.1), 0, 0); rail.applyMatrix4(new THREE.Matrix4().makeRotationY(ang)); rail.translate(mx, mh + 0.45, mz);
        parts.rust.push(rail);
        const c = Math.cos(ang), sn = Math.sin(ang);
        addCollider(makeBox(mx + s * (w - 0.1) * c, mh - 0.5, mz - s * (w - 0.1) * sn, 0.15, L / 2, mh + 1.1, ang));
      }
      // ramp collider: local +z from a to b
      if (hb >= ha) addCollider(makeBox(mx, ha, mz, w, L / 2, hb, ang, { ramp: true }));
      else addCollider(makeBox(mx, hb, mz, w, L / 2, ha, ang + Math.PI, { ramp: true }));
      // pillars
      if ((k - a) % 2 === 0) {
        const g = terrainHeight(mx, mz);
        if (g < mh - 2) for (const s of [-1, 1]) {
          const ph = mh - g + 2;
          const p = boxGeo(1.0, ph, 1.0, 2); p.translate(s * (w - 1.2), g - 2 + ph / 2 - 0.7, 0);
          p.applyMatrix4(new THREE.Matrix4().makeRotationY(ang)); p.translate(mx, 0, mz);
          parts.concrete.push(p);
        }
      }
    }
    for (const m in parts) {
      const g = mergeGeometries(parts[m]);
      const mesh = new THREE.Mesh(g, mat(m)); mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }
}
