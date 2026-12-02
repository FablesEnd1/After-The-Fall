// Base building: placement preview, sockets/snapping, rotation, collision checks, construction, persistence
import * as THREE from 'three';
import { growMinutes } from './env.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUILDABLES, ITEMS } from './data.js';
import { boxGeo, mat } from './textures.js';
import { model } from './models.js';
import { propMat } from './world.js';
import { makeBox, addCollider, removeCollider, boxOverlaps, groundAt, pointBlocked, query } from './collision.js';
import { terrainHeight, WATER_LEVEL } from './worldgen.js';

const G = 3, WH = 3, WT = 0.2;
const MAT = { wood: 'planks', stone: 'stonewall', metal: 'metal' };

function geoSet(type) {
  const B = BUILDABLES[type]; const m = MAT[B.mat] || 'planks';
  const out = []; const cols = [];
  const box = (mm, x, y, z, w, h, d, col = true, o = {}) => { const g = boxGeo(w, h, d, 2); if (o.rx) g.rotateX(o.rx); if (o.rz) g.rotateZ(o.rz); g.translate(x, y + h / 2, z); out.push([g, mm]); if (col) cols.push({ x, y, z, hx: w / 2, hz: d / 2, h, ...o }); };
  switch (B.kind) {
    case 'foundation': box(m, 0, -2.5, 0, G, 2.5, G, false); cols.push({ x: 0, y: -0.6, z: 0, hx: G / 2, hz: G / 2, h: 0.6 }); 
      box(B.mat === 'stone' ? 'stonewall' : 'plankDark', 0, -0.02, 0, G + 0.04, 0.04, G + 0.04, false); break;
    case 'wall': box(m, 0, 0, 0, G, WH, WT); break;
    case 'doorway': box(m, -1.05, 0, 0, 0.9, WH, WT); box(m, 1.05, 0, 0, 0.9, WH, WT); box(m, 0, 2.3, 0, 1.2, 0.7, WT); break;
    case 'window': box(m, -1.05, 0, 0, 0.9, WH, WT); box(m, 1.05, 0, 0, 0.9, WH, WT); box(m, 0, 0, 0, 1.2, 1.0, WT); box(m, 0, 2.1, 0, 1.2, 0.9, WT);
      box('plankDark', 0, 1.0, 0, 0.08, 1.1, 0.08, false); break;
    case 'door': box(B.mat === 'metal' ? 'metal' : 'planks', 0.55, 0, 0, 1.1, 2.25, 0.08, false); cols.push({ x: 0, y: 0, z: 0, hx: 0.55, hz: 0.05, h: 2.25 }); break;
    case 'floor': box(m, 0, 0, 0, G, 0.2, G); break;
    case 'roof': { const g = boxGeo(G * 1.12, 0.15, G, 2); g.rotateX(0); g.rotateZ(0); g.rotateX(-0.46); g.translate(0, 0.75, 0); out.push([g, 'shingles']); cols.push({ x: 0, y: 0, z: 0, hx: G / 2, hz: G / 2, h: 0.3, noStand: true }); 
      const tri = boxGeo(0.1, 0.1, 0.1); tri.translate(0, 0, 0); break; }
    case 'stairs': for (let i = 0; i < 10; i++) box(m, 0, i * 0.3, -G / 2 + 0.15 + i * 0.3, 1.4, 0.3, 0.3, false); 
      for (const s of [-1, 1]) { const g = boxGeo(0.1, 0.2, 4.3, 2); g.rotateX(-Math.atan2(3, 3)); g.translate(s * 0.75, 1.6, 0); out.push([g, 'plankDark']); }
      cols.push({ x: 0, y: 0, z: 0, hx: 0.8, hz: G / 2, h: 3, ramp: true }); break;
    case 'fence': for (let i = 0; i < 4; i++) box('planks', -1.4 + i * 0.93, -0.4, 0, 0.12, 1.7, 0.12, false); box('planks', 0, 0.4, 0, G, 0.12, 0.06, false); box('planks', 0, 0.9, 0, G, 0.12, 0.06, false);
      cols.push({ x: 0, y: 0, z: 0, hx: G / 2, hz: 0.1, h: 1.3 }); break;
    case 'spikes': for (let i = 0; i < 5; i++) { const g = new THREE.ConeGeometry(0.07, 1.6, 4); g.rotateX(0.7 * (i % 2 ? 1 : -1)); g.translate(-1 + i * 0.5, 0.5, 0); out.push([g, 'plankDark']); } box('planks', 0, 0.3, 0, 2.2, 0.15, 0.15, false); cols.push({ x: 0, y: 0, z: 0, hx: 1.1, hz: 0.5, h: 1.0, spikes: true }); break;
    case 'prop': {
      const v = (name, x = 0, y = 0, z = 0, ry = 0, s = 1) => { const g = model(name).clone(); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s))); out.push([g, 'vc']); };
      switch (type) {
        case 'campfire': for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; const g = new THREE.DodecahedronGeometry(0.16, 0); g.translate(Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55); out.push([g, 'stonewall']); } v('sticks', 0, 0.05, 0, 0, 1.2); cols.push({ x: 0, y: 0, z: 0, hx: 0.5, hz: 0.5, h: 0.3, noStand: true }); break;
        case 'workbench': box('planks', 0, 0.85, 0, 1.8, 0.1, 0.9, false); for (const [x, z] of [[-0.8, -0.35], [0.8, -0.35], [-0.8, 0.35], [0.8, 0.35]]) box('plankDark', x, 0, z, 0.1, 0.85, 0.1, false); box('planks', 0, 0.25, 0, 1.6, 0.06, 0.8, false); v('toolbox', 0.4, 0.95, 0, 0.3); cols.push({ x: 0, y: 0, z: 0, hx: 0.9, hz: 0.45, h: 0.95 }); break;
        case 'forge': box('stonewall', 0, 0, 0, 1.4, 1.0, 1.2, false); box('stonewall', 0, 1.0, -0.2, 0.9, 1.6, 0.8, false); box('dark', 0, 0.35, 0.55, 0.6, 0.45, 0.12, false); box('metal', 0.9, 0, 0, 0.4, 0.75, 0.4, false); cols.push({ x: 0.1, y: 0, z: 0, hx: 0.9, hz: 0.6, h: 2.6 }); break;
        case 'advbench': box('metal', 0, 0.9, 0, 2.0, 0.08, 1.0, false); for (const [x, z] of [[-0.9, -0.4], [0.9, -0.4], [-0.9, 0.4], [0.9, 0.4]]) box('metal', x, 0, z, 0.08, 0.9, 0.08, false); box('dark', -0.5, 0.98, -0.2, 0.6, 0.4, 0.3, false); box('rust', 0.5, 0.98, 0, 0.5, 0.25, 0.5, false); box('metal', 0, 1.0, -0.45, 2.0, 1.0, 0.05, false); cols.push({ x: 0, y: 0, z: 0, hx: 1.0, hz: 0.5, h: 1.0 }); break;
        case 'storage_box': v('crate', 0, 0, 0, 0, 1.1); cols.push({ x: 0, y: 0, z: 0, hx: 0.5, hz: 0.4, h: 0.8 }); break;
        case 'large_storage': box('rust', 0, 0, 0, 1.6, 1.0, 0.8, false); box('metal', 0, 1.0, 0, 1.65, 0.06, 0.85, false); cols.push({ x: 0, y: 0, z: 0, hx: 0.8, hz: 0.4, h: 1.05 }); break;
        case 'bed': v('bed_old', 0, 0, 0, 0, 1); cols.push({ x: 0, y: 0, z: 0, hx: 0.6, hz: 1.0, h: 0.6 }); break;
        case 'rain_collector': v('barrel', 0, 0, 0, 0, 1.2); { const g = new THREE.CylinderGeometry(0.8, 0.3, 0.4, 10, 1, true); g.translate(0, 1.25, 0); out.push([g, 'clothTan']); } cols.push({ x: 0, y: 0, z: 0, hx: 0.4, hz: 0.4, h: 1.2 }); break;
        case 'planter': box('planks', 0, 0, 0, 1.6, 0.45, 1.0, false); box('dark', 0, 0.45, 0, 1.45, 0.02, 0.85, false); cols.push({ x: 0, y: 0, z: 0, hx: 0.8, hz: 0.5, h: 0.45 }); break;
        case 'lamp_post': box('plankDark', 0, 0, 0, 0.12, 2.0, 0.12, false); box('dark', 0, 2.0, 0, 0.2, 0.3, 0.2, false); cols.push({ x: 0, y: 0, z: 0, hx: 0.1, hz: 0.1, h: 2.2 }); break;
      }
    }
  }
  return { parts: out, cols };
}
const cache = {};
function getSet(type) {
  if (cache[type]) return cache[type];
  const s = geoSet(type);
  const byMat = {};
  for (const [g, m] of s.parts) { let gg = g.index ? g.toNonIndexed() : g; (byMat[m] = byMat[m] || []).push(gg); }
  const meshes = [];
  for (const m in byMat) {
    const list = byMat[m].map(g => { if (m === 'vc') return g; const n = g.clone(); if (n.attributes.color) n.deleteAttribute('color'); if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; });
    meshes.push({ geo: mergeGeometries(list), mat: m });
  }
  return cache[type] = { meshes, cols: s.cols };
}

export class Building {
  constructor(game) {
    this.game = game; this.pieces = []; this.active = false; this.sel = 'foundation_wood'; this.rotOff = 0; this.snap = true;
    this.preview = null; this.previewType = null; this.valid = false; this.pose = null; this.nextId = 1;
    this.okMat = new THREE.MeshBasicMaterial({ color: 0x40ff60, transparent: true, opacity: 0.35, depthWrite: false });
    this.badMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.35, depthWrite: false });
    this.lights = [];
  }
  toggle() {
    const held = this.game.inv.selectedItem();
    if (!this.active && (!held || held.id !== 'hammer')) { this.game.ui.toast('Equip a Building Hammer to build (craft one: 6 wood, 3 stone, 2 fiber)'); return; }
    this.active = !this.active;
    if (this.active) this.game.ui.showBuildMenu(); else { this.game.ui.hideBuildMenu(); this.clearPreview(); }
  }
  select(type) { this.sel = type; this.clearPreview(); }
  clearPreview() { if (this.preview) { this.game.scene.remove(this.preview); this.preview = null; } this.previewType = null; }
  makeMeshGroup(type, preview) {
    const s = getSet(type), g = new THREE.Group();
    for (const m of s.meshes) {
      const mesh = new THREE.Mesh(m.geo, preview ? this.okMat : m.mat === 'vc' ? propMat : mat(m.mat));
      if (!preview) { mesh.castShadow = true; mesh.receiveShadow = true; }
      g.add(mesh);
    }
    return g;
  }
  // ----- sockets -----
  socketsOf(p) {
    const B = BUILDABLES[p.type], out = [];
    const c = Math.cos(p.rot), s = Math.sin(p.rot);
    const W = (lx, lz) => [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
    const add = (lx, y, lz, rot, acc) => { const [x, z] = W(lx, lz); out.push({ x, y, z, rot, acc, parent: p }); };
    const edges = (y) => { add(0, y, G / 2, p.rot, 'wall'); add(0, y, -G / 2, p.rot + Math.PI, 'wall'); add(G / 2, y, 0, p.rot + Math.PI / 2, 'wall'); add(-G / 2, y, 0, p.rot - Math.PI / 2, 'wall'); };
    if (B.kind === 'foundation') {
      for (const [dx, dz] of [[G, 0], [-G, 0], [0, G], [0, -G]]) add(dx, p.y, dz, p.rot, 'foundation');
      edges(p.y); add(0, p.y, 0, p.rot, 'center');
    } else if (B.kind === 'floor') {
      for (const [dx, dz] of [[G, 0], [-G, 0], [0, G], [0, -G]]) add(dx, p.y, dz, p.rot, 'floor');
      edges(p.y + 0.2); add(0, p.y + 0.2, 0, p.rot, 'center');
    } else if (['wall', 'doorway', 'window'].includes(B.kind)) {
      add(0, p.y + WH, 0, p.rot, 'wall');
      add(0, p.y + WH, G / 2, p.rot, 'floor'); add(0, p.y + WH, -G / 2, p.rot, 'floor');
      if (B.kind === 'doorway') add(0, p.y, 0, p.rot, 'door');
    } else if (B.kind === 'fence') {
      add(G, p.y, 0, p.rot, 'fence'); add(-G, p.y, 0, p.rot, 'fence');
    }
    return out;
  }
  acceptKey(kind) { return { foundation: 'foundation', wall: 'wall', doorway: 'wall', window: 'wall', door: 'door', floor: 'floor', roof: 'floor', stairs: 'center', fence: 'fence' }[kind]; }
  aimPoint() {
    const cam = this.game.camera; const dir = new THREE.Vector3(); cam.getWorldDirection(dir);
    const o = cam.position;
    const pp = this.game.player.pos;
    for (let t = 0.5; t < 16; t += 0.1) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      if (Math.hypot(x - pp.x, z - pp.z) > 9) return new THREE.Vector3(x, y, z);
      if (y < terrainHeight(x, z)) return new THREE.Vector3(x, terrainHeight(x, z), z);
      const c = pointBlocked(x, y, z);
      if (c && !c.noStand) { return new THREE.Vector3(x, Math.min(c.y1, y + 0.3), z); }
    }
    return new THREE.Vector3(o.x + dir.x * 6, o.y + dir.y * 6, o.z + dir.z * 6);
  }
  pieceAt(maxD = 8) {
    const cam = this.game.camera; const dir = new THREE.Vector3(); cam.getWorldDirection(dir); const o = cam.position;
    for (let t = 0.5; t < maxD + 4; t += 0.1) {
      const x = o.x + dir.x * t, y = o.y + dir.y * t, z = o.z + dir.z * t;
      if (y < terrainHeight(x, z)) return null;
      const c = pointBlocked(x, y, z);
      if (c) return c.piece || null;
    }
    return null;
  }
  update(dt) {
    // spikes damage & lights & rain collectors & planters
    this.tickT = (this.tickT || 0) - dt;
    if (this.tickT <= 0) {
      this.tickT = 0.5;
      for (const p of this.pieces) {
        if (p.type === 'spikes') for (const e of this.game.enemies.list) if (!e.dead && e.T.hostile && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < 1.5) { this.game.enemies.damage(e, 8, null); this.damagePiece(p, 3); }
        if (p.type === 'rain_collector') { p.data.water = Math.min(5, (p.data.water || 0) + this.game.env.w.rain * 0.5 * 0.5 / 30); }
      }
      this.updateLights();
    }
    if (!this.active) return;
    const g = this.game;
    const held = g.inv.selectedItem();
    if (!held || held.id !== 'hammer') { this.active = false; g.ui.hideBuildMenu(); this.clearPreview(); return; }
    const type = this.sel, B = BUILDABLES[type];
    if (this.previewType !== type) { this.clearPreview(); this.preview = this.makeMeshGroup(type, true); this.previewType = type; g.scene.add(this.preview); }
    const P = this.aimPoint();
    let pose = null, reason = '';
    const acc = this.acceptKey(B.kind);
    if (this.snap && acc) {
      let best = null, bd = 2.2;
      for (const p of this.pieces) {
        if (Math.hypot(p.x - P.x, p.z - P.z) > 8) continue;
        for (const s of this.socketsOf(p)) {
          if (s.acc !== acc) continue;
          const d = Math.hypot(s.x - P.x, (s.y - P.y) * 0.5, s.z - P.z);
          if (d < bd) { bd = d; best = s; }
        }
      }
      if (best) {
        let rot = best.rot;
        if (B.kind === 'stairs' || B.kind === 'foundation' || B.kind === 'floor' || B.kind === 'roof') rot += Math.round(this.rotOff / (Math.PI / 2)) * Math.PI / 2;
        if (B.kind === 'roof') rot = best.rot + (this.rotOff ? Math.round(this.rotOff / (Math.PI / 2)) * Math.PI / 2 : 0);
        pose = { x: best.x, y: best.y, z: best.z, rot, snapped: best };
        if (B.kind === 'roof' || B.kind === 'floor') { pose.x = best.x; pose.z = best.z; }
      }
    }
    if (!pose) {
      const rot = g.player.yaw + Math.PI + this.rotOff;
      let x = P.x, z = P.z;
      if (this.snap && (B.kind === 'foundation')) { x = Math.round(x / 0.5) * 0.5; z = Math.round(z / 0.5) * 0.5; }
      if (B.kind === 'foundation') {
        const c = Math.cos(rot), s = Math.sin(rot); let mx = -1e9, mn = 1e9;
        for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5], [0, 0]]) { const h = terrainHeight(x + lx * c + lz * s, z - lx * s + lz * c); mx = Math.max(mx, h); mn = Math.min(mn, h); }
        pose = { x, y: mx + 0.15, z, rot: this.snap ? Math.round(rot / (Math.PI / 12)) * (Math.PI / 12) : rot };
        if (mx - mn > 2.4) reason = 'Ground too steep';
        if (mn < WATER_LEVEL + 0.2) reason = 'Cannot build in water';
      } else if (['door', 'floor', 'roof'].includes(B.kind)) {
        pose = { x, y: P.y, z, rot }; reason = B.kind === 'door' ? 'Must be placed in a doorway' : 'Needs support from walls';
      } else {
        const gy = groundAt(x, P.y + 0.5, z, 0.2, 1.0);
        pose = { x, y: gy, z, rot: this.snap ? Math.round(rot / (Math.PI / 12)) * (Math.PI / 12) : rot };
        if (gy < WATER_LEVEL + 0.1 && terrainHeight(x, z) < WATER_LEVEL) reason = 'Cannot build in water';
      }
    }
    // collision / validity
    if (!reason) reason = this.checkPlacement(type, pose);
    if (!reason && !g.inv.hasAll(B.cost)) reason = 'Missing materials';
    this.valid = !reason; this.pose = pose; this.reason = reason;
    this.preview.position.set(pose.x, pose.y, pose.z); this.preview.rotation.y = pose.rot;
    this.preview.children.forEach(m => m.material = this.valid ? this.okMat : this.badMat);
    g.ui.buildStatus(B, reason, this.snap);
  }
  checkPlacement(type, pose) {
    const B = BUILDABLES[type]; const s = getSet(type);
    const pp = this.game.player.pos;
    if (Math.hypot(pose.x - pp.x, pose.z - pp.z) > 10) return 'Too far away';
    // duplicates on same socket
    for (const p of this.pieces) {
      if (Math.hypot(p.x - pose.x, p.z - pose.z) < 0.35 && Math.abs(p.y - pose.y) < 0.35) {
        const pk = BUILDABLES[p.type].kind;
        const same = this.acceptKey(pk) === this.acceptKey(B.kind) || (B.kind === 'prop' && pk === 'prop');
        if (same) return 'Space occupied';
      }
    }
    if (B.kind === 'door') return null;
    const c = Math.cos(pose.rot), sn = Math.sin(pose.rot);
    for (const col of s.cols) {
      if (col.ramp) continue;
      const wx = pose.x + col.x * c + col.z * sn, wz = pose.z - col.x * sn + col.z * c;
      const shrink = 0.16;
      const y0 = pose.y + col.y + 0.06, y1 = pose.y + col.y + col.h - 0.04;
      const hit = boxOverlaps(wx, y0, wz, Math.max(0.05, col.hx - shrink), Math.max(0.05, col.hz - shrink), y1, pose.rot, (o) => o.ramp || (o.piece && o.piece.type.startsWith('door')));
      if (hit) return hit.piece ? 'Blocked by structure' : 'Blocked';
      // player overlap
      const lx = (pp.x - wx) * c - (pp.z - wz) * sn, lz = (pp.x - wx) * sn + (pp.z - wz) * c;
      if (Math.abs(lx) < col.hx + 0.3 && Math.abs(lz) < col.hz + 0.3 && pp.y + 1.7 > y0 && pp.y < y1 - 0.3) return "You're in the way";
    }
    return null;
  }
  place() {
    if (!this.active || !this.valid) { if (this.active && this.reason) { this.game.ui.toast(this.reason); this.game.audio.play('click'); } return; }
    const g = this.game, B = BUILDABLES[this.sel];
    g.inv.removeAll(B.cost);
    const p = this.spawn({ id: 'p' + (this.nextId++) + '_' + Date.now().toString(36), type: this.sel, x: this.pose.x, y: this.pose.y, z: this.pose.z, rot: this.pose.rot, hp: B.hp, data: {} }, true);
    g.player.rig.play('hammer', 0.8);
    g.audio.play('build');
    g.addXP(3 + Math.round(Object.values(B.cost).reduce((a, b) => a + b, 0) / 6));
    g.events.emit('build', p.type);
  }
  spawn(p, animate = false) {
    const g = this.game, B = BUILDABLES[p.type];
    p.group = this.makeMeshGroup(p.type, false);
    p.group.position.set(p.x, p.y, p.z); p.group.rotation.y = p.rot;
    g.scene.add(p.group);
    p.cols = [];
    const s = getSet(p.type); const c = Math.cos(p.rot), sn = Math.sin(p.rot);
    for (const col of s.cols) {
      const wx = p.x + col.x * c + col.z * sn, wz = p.z - col.x * sn + col.z * c;
      const box = addCollider(makeBox(wx, p.y + col.y, wz, col.hx, col.hz, p.y + col.y + col.h, p.rot, { piece: p, ramp: col.ramp, noStand: col.noStand }));
      p.cols.push(box);
    }
    if (B.kind === 'door') {
      p.open = !!p.data.open;
      const pivot = p.group; // rotate whole piece around hinge (origin at hinge -0.55)
      p.group.position.set(p.x - 0.55 * c, p.y, p.z + 0.55 * sn);
      p.baseRot = p.rot;
      if (p.open) { p.group.rotation.y = p.rot - 1.6; p.cols.forEach(c => c.enabled = false); }
      p.group.children.forEach(m => m.position.x = 0); // geometry already offset by +0.55 so hinge at origin
    }
    this.pieces.push(p);
    // interaction
    const label = this.labelFor(p);
    if (label) p.inter = g.interact.add({ x: p.x, y: p.y + 0.8, z: p.z, r: B.kind === 'door' ? 1.8 : 1.9, id: p.id, kind: 'piece', label: () => this.labelFor(p), action: () => this.use(p) });
    if (B.station) { p.station = { type: B.station, x: p.x, y: p.y, z: p.z }; g.stations.push(p.station); }
    if (p.type === 'campfire' || p.type === 'lamp_post') {
      p.light = new THREE.PointLight(p.type === 'campfire' ? 0xff8a3a : 0xffb060, 0, p.type === 'campfire' ? 16 : 12, 1.8);
      p.light.position.set(p.x, p.y + (p.type === 'campfire' ? 1.0 : 2.3), p.z); g.scene.add(p.light);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(p.type === 'campfire' ? 0.3 : 0.08, p.type === 'campfire' ? 0.8 : 0.22, 6), new THREE.MeshBasicMaterial({ color: 0xff9a3a, transparent: true, opacity: 0.9 }));
      fl.position.set(p.x, p.y + (p.type === 'campfire' ? 0.4 : 2.32), p.z); g.scene.add(fl); p.flameMesh = fl;
      p.fx = { light: p.light, base: p.type === 'campfire' ? 18 : 10, x: p.x, z: p.z, y: p.y, flame: fl };
      if (p.type === 'campfire') g.fx.flames.push(p.fx);
      this.lights.push(p);
    }
    if (p.type === 'planter') this.updatePlanter(p);
    if (animate) {
      p.group.scale.set(1, 0.02, 1);
      g.fx.dust(new THREE.Vector3(p.x, p.y, p.z), 14);
      g.fx.anim(0.7, (t) => { const k = Math.min(1, t / 0.7); p.group.scale.set(1, 0.02 + 0.98 * (1 - Math.pow(1 - k, 3)), 1); }, () => p.group.scale.set(1, 1, 1));
    }
    return p;
  }
  remove(p, refund = false) {
    const g = this.game;
    g.scene.remove(p.group);
    for (const c of p.cols) removeCollider(c);
    if (p.inter) g.interact.remove(p.inter);
    if (p.station) { const i = g.stations.indexOf(p.station); if (i >= 0) g.stations.splice(i, 1); }
    if (p.light) g.scene.remove(p.light);
    if (p.flameMesh) g.scene.remove(p.flameMesh);
    if (p.cropMesh) g.scene.remove(p.cropMesh);
    if (p.fx) { const i = g.fx.flames.indexOf(p.fx); if (i >= 0) g.fx.flames.splice(i, 1); }
    const li = this.lights.indexOf(p); if (li >= 0) this.lights.splice(li, 1);
    const i = this.pieces.indexOf(p); if (i >= 0) this.pieces.splice(i, 1);
    if (refund) { const B = BUILDABLES[p.type]; for (const k in B.cost) { const n = Math.floor(B.cost[k] / 2); if (n) g.inv.addOrDrop(k, n); } }
    if (p.data.items) { const items = p.data.items.filter(Boolean); if (items.length) g.dropBag(new THREE.Vector3(p.x, p.y, p.z), items, 'Spilled Storage'); }
  }
  demolish() {
    const p = this.pieceAt();
    if (!p) { this.game.ui.toast('Aim at one of your structures to demolish it'); return; }
    this.remove(p, true); this.game.audio.play('break'); this.game.ui.toast(`Demolished ${BUILDABLES[p.type].name} (50% refunded)`);
  }
  damagePiece(p, dmg) {
    p.hp -= dmg;
    this.game.audio.play('chop', { pos: p, vol: 0.6 });
    this.game.fx.burst(new THREE.Vector3(p.x, p.y + 1, p.z), 0x8a6a40, 5, 2);
    if (p.hp <= 0) { this.remove(p, false); this.game.audio.play('break', { pos: p }); this.game.ui.toast(`Your ${BUILDABLES[p.type].name} was destroyed!`); }
  }
  labelFor(p) {
    const B = BUILDABLES[p.type];
    if (B.kind === 'door') return p.open ? 'Close Door' : 'Open Door';
    if (B.storage) return `Open ${B.name}`;
    if (B.station) return `Use ${B.name}`;
    if (p.type === 'bed') return 'Sleep / Set Respawn';
    if (p.type === 'rain_collector') return `Collect Water (${Math.floor(p.data.water || 0)})`;
    if (p.type === 'planter') return this.planterLabel(p);
    return null;
  }
  use(p) {
    const g = this.game, B = BUILDABLES[p.type];
    g.player.rig.play('interact', 0.5);
    if (B.kind === 'door') {
      p.open = !p.open; p.data.open = p.open; p.cols.forEach(c => c.enabled = !p.open);
      const from = p.group.rotation.y, to = p.baseRot - (p.open ? 1.6 : 0);
      g.fx.anim(0.35, (t) => { p.group.rotation.y = from + (to - from) * Math.min(1, t / 0.35); });
      g.audio.play('door'); return;
    }
    if (B.storage) { if (!p.data.items) p.data.items = new Array(B.storage).fill(null); g.ui.openStorage(p.data.items, B.name); return; }
    if (B.station) { g.ui.openPanel('craft'); return; }
    if (p.type === 'bed') { g.sleep(p); return; }
    if (p.type === 'rain_collector') {
      const n = Math.floor(p.data.water || 0);
      if (!n) { g.ui.toast('No water collected yet. Wait for rain.'); return; }
      const bottles = g.inv.count('empty_bottle');
      if (!bottles) { g.drinkClean(n * 20); p.data.water -= n; g.ui.toast('You drink the collected rainwater'); return; }
      const k = Math.min(n, bottles); g.inv.remove('empty_bottle', k); g.inv.addOrDrop('clean_water', k); p.data.water -= k; g.ui.toast(`Filled ${k} bottle(s) with clean water`); g.audio.play('drink'); return;
    }
    if (p.type === 'planter') return this.usePlanter(p);
  }
  planterLabel(p) {
    const d = p.data;
    if (!d.crop) return 'Plant Seeds (potato / berries)';
    const pr = this.growth(p);
    return pr >= 1 ? `Harvest ${ITEMS[d.crop].name}` : `${this.game.env.season() === 3 ? 'Dormant for winter' : 'Growing'}: ${ITEMS[d.crop].name} (${Math.floor(pr * 100)}%)`;
  }
  growth(p) { return Math.min(1, growMinutes(p.data.planted, this.game.state.time) / (p.data.fert ? 120 : 240)); }
  usePlanter(p) {
    const g = this.game, d = p.data;
    if (!d.crop) {
      const seed = g.inv.has('potato', 1) ? 'potato' : g.inv.has('berries', 2) ? 'berries' : null;
      if (!seed) { g.ui.toast('You need a potato or 2 berries to plant'); return; }
      g.inv.remove(seed, seed === 'potato' ? 1 : 2); d.crop = seed; d.planted = g.state.time; d.fert = g.inv.remove('spoiled_food', 1) && true; g.ui.toast(`Planted ${ITEMS[seed].name}${d.fert ? ' (fertilized)' : ''}`); g.audio.play('pickup');
    } else if (this.growth(p) >= 1) {
      const n = d.crop === 'potato' ? 4 + Math.floor(Math.random() * 3) : 6 + Math.floor(Math.random() * 4);
      g.inv.addOrDrop(d.crop, n); g.ui.toast(`Harvested ${n} ${ITEMS[d.crop].name}`); g.addXP(8); d.crop = null; g.audio.play('pickup');
    } else { g.ui.toast('Still growing...'); return; }
    this.updatePlanter(p);
  }
  updatePlanter(p) {
    if (p.cropMesh) { this.game.scene.remove(p.cropMesh); p.cropMesh = null; }
    if (!p.data.crop) return;
    const g = new THREE.Group();
    const k = this.growth(p);
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(model(p.data.crop === 'potato' ? 'fiberplant' : 'berrybush'), propMat); m.scale.setScalar(0.25 + k * 0.3); m.position.set((i % 3 - 1) * 0.45, 0.45, (Math.floor(i / 3) - 0.5) * 0.4); g.add(m); }
    g.position.set(p.x, p.y, p.z); g.rotation.y = p.rot; this.game.scene.add(g); p.cropMesh = g; p.cropK = k;
  }
  updateLights() {
    const pp = this.game.player.pos; const night = this.game.env.isNight();
    this.lights.sort((a, b) => Math.hypot(a.x - pp.x, a.z - pp.z) - Math.hypot(b.x - pp.x, b.z - pp.z));
    this.lights.forEach((p, i) => { p.light.intensity = i < 6 ? (p.type === 'lamp_post' && !night ? 0 : p.fx.base) : 0; p.flameMesh.visible = p.type === 'campfire' || night; });
    for (const p of this.pieces) if (p.type === 'planter' && p.data.crop && Math.abs(this.growth(p) - (p.cropK || 0)) > 0.1) this.updatePlanter(p);
  }
  serialize() { return this.pieces.map(p => ({ id: p.id, type: p.type, x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), rot: +p.rot.toFixed(4), hp: p.hp, data: p.data })); }
  load(list) { for (const p of this.pieces.slice()) this.remove(p); for (const d of list || []) this.spawn({ ...d }); this.nextId = (list?.length || 0) + 1; }
}
