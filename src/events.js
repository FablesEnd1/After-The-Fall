// Dynamic world events: supply airdrops, survivor distress calls, daily bounties, Haven growth, discovery & fog of war.
import * as THREE from 'three';
import { BOUNTIES, SURVIVORS, ITEMS } from './data.js';
import { LOCATIONS, buildings, terrainHeight, inZone, locationAt, CHUNK } from './worldgen.js';
import { Humanoid } from './character.js';
import { getTex } from './textures.js';
import { model } from './models.js';
import { propMat } from './world.js';

const HAVEN = { x: 75, z: 250 };
const SPOTS = [[-6, 3], [6, 4], [-3, -7], [7, -3], [-9, -2], [10, 9], [-11, 9], [1, 10]]; // around the Haven fire

export class WorldEvents {
  constructor(game) { this.game = game; this.objs = {}; this.npcs = []; this.tick = 0; this.smoke = []; }
  get ev() {
    const s = this.game.state;
    if (!s.ev) s.ev = { nextDrop: s.time + 600, drop: null, nextDistress: s.time + 900, distress: null, bounties: [], bountyDay: 0, survivors: [], crate: new Array(12).fill(null), crateDay: 0, discovered: {}, explored: {} };
    return s.ev;
  }
  // called after a new game or load
  init() {
    for (const k in this.objs) this.removeObj(k);
    for (const n of this.npcs) { this.game.scene.remove(n.rig.root); this.game.interact.remove(n.inter); }
    this.npcs = [];
    const ev = this.ev;
    if (ev.drop) this.showDrop(ev.drop);
    if (ev.distress) this.showDistress(ev.distress);
    ev.survivors.forEach((id, i) => this.spawnHavenSurvivor(id, i));
    this.game.events.on && !this._hooked && (this._hooked = true, this.hook());
  }
  hook() {
    const ev = () => this.ev;
    this.game.events.on('kill', (type) => { for (const b of ev().bounties) if (b.accepted && !b.done && (b.t === 'hunt' || b.t === 'kill') && b.target === type) { b.progress = Math.min(b.n, b.progress + 1); if (b.progress >= b.n) this.game.ui.toast(`Bounty ready to claim: ${b.label}`); } });
    this.game.events.on('airdrop', () => this.bump('airdrop'));
    this.game.events.on('rescue', () => this.bump('rescue'));
  }
  bump(t) { for (const b of this.ev.bounties) if (b.accepted && !b.done && b.t === t) { b.progress = b.n; this.game.ui.toast(`Bounty ready to claim: ${b.label}`); } }
  update(dt) {
    const g = this.game, ev = this.ev, p = g.player.pos, now = g.state.time;
    this.animate(dt);
    this.tick -= dt; if (this.tick > 0) return; this.tick = 1;
    // discovery and exploration
    const cx = Math.floor(p.x / CHUNK), cz = Math.floor(p.z / CHUNK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) ev.explored[(cx + i) + ',' + (cz + j)] = 1;
    const loc = locationAt(p.x, p.z);
    if (loc && !ev.discovered[loc.id]) { ev.discovered[loc.id] = 1; g.ui.banner(`Discovered: ${loc.name}`, '+40 XP'); g.addXP(40); g.companion.bark('discover'); }
    // daily refresh at dawn
    const day = Math.floor(now / 1440) + 1, hr = (now % 1440) / 60;
    if (hr >= 6 && ev.bountyDay !== day) { ev.bountyDay = day; this.refreshBounties(); }
    if (hr >= 6 && ev.crateDay !== day) { ev.crateDay = day; this.fillCrate(); }
    // airdrops
    if (!ev.drop && now > ev.nextDrop && !g.safeZone && !g.player.dead) this.spawnDrop();
    if (ev.drop && now > ev.drop.expires) { g.ui.toast('The supply drop has been picked clean by someone else.'); this.removeObj('drop'); ev.drop = null; ev.nextDrop = now + 900 + Math.random() * 900; }
    if (ev.drop && ev.drop.phase === 'landed' && !ev.drop.guarded && Math.hypot(ev.drop.x - p.x, ev.drop.z - p.z) < 160) this.guardDrop(ev.drop);
    // distress calls
    const left = SURVIVORS.filter(s => !ev.survivors.includes(s.id));
    if (!ev.distress && left.length && now > ev.nextDistress && !g.player.dead) this.spawnDistress(left[Math.floor(Math.random() * left.length)]);
    if (ev.distress && now > ev.distress.expires) { g.ui.toast(`You lost contact with ${SURVIVORS.find(s => s.id === ev.distress.sid).name}.`); this.removeObj('distress'); ev.distress = null; ev.nextDistress = now + 900; }
    if (ev.distress && !ev.distress.guarded && Math.hypot(ev.distress.x - p.x, ev.distress.z - p.z) < 150) {
      ev.distress.guarded = true;
      for (let i = 0; i < 6; i++) { const a = Math.random() * 6.28, r = 9 + Math.random() * 9; g.enemies.create(i < 2 && day > 3 ? 'runner' : 'infected', ev.distress.x + Math.cos(a) * r, ev.distress.z + Math.sin(a) * r, { guard: 'distress' }).alertT = 0; }
    }
  }
  // ---------- airdrops ----------
  spawnDrop() {
    const g = this.game, p = g.player.pos, ev = this.ev;
    let pt = null;
    for (let k = 0; k < 20 && !pt; k++) { const a = Math.random() * 6.28, r = 180 + Math.random() * 150, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r; if (Math.abs(x) < 920 && Math.abs(z) < 920 && terrainHeight(x, z) > 2 && !inZone(x, z, 6) && terrainHeight(x, z) < 70) pt = [x, z]; }
    if (!pt) { ev.nextDrop = g.state.time + 300; return; }
    const h = terrainHeight(pt[0], pt[1]);
    ev.drop = { id: 'drop' + Math.floor(g.state.time), x: pt[0], z: pt[1], ground: h, y: h + 150, phase: 'falling', expires: g.state.time + 1440, opened: false };
    ev.nextDrop = g.state.time + (1200 + Math.random() * 900) * g.haven.eventMul();
    g.ui.banner('Supply Drop', 'A plane is dropping supplies nearby. Follow the red smoke.');
    g.audio.play('plane');
    this.showDrop(ev.drop, true);
  }
  showDrop(d, flyover = false) {
    const g = this.game, grp = new THREE.Group();
    const crate = new THREE.Mesh(model('milcrate'), propMat); crate.scale.setScalar(1.6); grp.add(crate);
    const chute = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2.3), new THREE.MeshStandardMaterial({ color: 0xc8a050, side: THREE.DoubleSide, roughness: 0.9 }));
    chute.position.y = 5; grp.add(chute); grp.userData.chute = chute;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(Math.cos(a) * 2.2, 5.6, Math.sin(a) * 2.2)]), new THREE.LineBasicMaterial({ color: 0x333333 })); chute.add(line); line.position.y = -5; }
    if (d.phase === 'landed' || !flyover) { d.phase = 'landed'; d.y = d.ground; chute.visible = false; }
    grp.position.set(d.x, d.y, d.z); g.scene.add(grp);
    let inter = null;
    if (d.phase === 'landed') inter = this.dropInteract(d);
    let plane = null;
    if (flyover) {
      plane = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.0, 14, 10), new THREE.MeshStandardMaterial({ color: 0x4a5040, roughness: 0.6 })); body.rotation.x = Math.PI / 2; plane.add(body);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(26, 0.3, 3), body.material); plane.add(wing);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(8, 0.3, 2), body.material); tail.position.z = -6; plane.add(tail);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 2), body.material); fin.position.set(0, 1.5, -6); plane.add(fin);
      const dir = new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5).normalize();
      plane.userData = { dir, t: 0 }; plane.position.set(d.x - dir.x * 500, d.ground + 170, d.z - dir.z * 500); plane.lookAt(plane.position.clone().add(dir));
      g.scene.add(plane);
    }
    this.objs.drop = { grp, inter, plane, d };
  }
  dropInteract(d) {
    const g = this.game;
    return g.interact.add({ x: d.x, y: d.ground + 1, z: d.z, r: 2.4, id: d.id, kind: 'container', label: () => d.opened && g.containerEmpty(d.id) ? 'Supply Drop (empty)' : 'Open Supply Drop', action: () => {
      if (!d.opened) { d.opened = true; g.events.emit('airdrop'); g.addXP(30); }
      g.openContainer(d.id, 'airdrop', 'Supply Drop');
    } });
  }
  guardDrop(d) {
    const g = this.game; d.guarded = true;
    const raiders = Math.random() < 0.45 && g.env.dayNumber() >= 2;
    for (let i = 0; i < (raiders ? 4 : 6); i++) { const a = Math.random() * 6.28, r = 7 + Math.random() * 10; g.enemies.create(raiders ? 'bandit' : i < 1 ? 'runner' : 'infected', d.x + Math.cos(a) * r, d.z + Math.sin(a) * r, { guard: 'drop' }); }
    if (raiders) g.ui.toast('Raiders got to the supply drop first!');
  }
  animate(dt) {
    const g = this.game, o = this.objs.drop;
    if (o) {
      const d = o.d;
      if (o.plane) { const u = o.plane.userData; u.t += dt; o.plane.position.addScaledVector(u.dir, 70 * dt); if (u.t > 16) { g.scene.remove(o.plane); o.plane = null; } }
      if (d.phase === 'falling') {
        d.y -= 7 * dt; o.grp.position.y = d.y; o.grp.rotation.y += dt * 0.3; o.grp.rotation.z = Math.sin(performance.now() * 0.001) * 0.06;
        if (d.y <= d.ground) { d.y = d.ground; d.phase = 'landed'; o.grp.position.y = d.ground; o.grp.rotation.set(0, o.grp.rotation.y, 0); o.grp.userData.chute.visible = false; o.inter = this.dropInteract(d); g.audio.play('land', { pos: o.grp.position }); g.fx.dust(o.grp.position, 25); }
      }
      // red smoke column while unopened
      this.smokeT = (this.smokeT || 0) - dt;
      if (!d.opened && this.smokeT <= 0 && this.smoke.length < 70) {
        this.smokeT = 0.12;
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: getTex('smoke'), color: 0xd84030, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
        sp.position.set(d.x + (Math.random() - 0.5) * 0.6, d.y + 1.4, d.z + (Math.random() - 0.5) * 0.6); sp.scale.setScalar(1.5);
        g.scene.add(sp); this.smoke.push({ sp, life: 9 });
      }
    }
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const s = this.smoke[i]; s.life -= dt; s.sp.position.y += dt * 4.5; s.sp.position.x += dt * 1.2; s.sp.scale.setScalar(1.5 + (9 - s.life) * 1.3); s.sp.material.opacity = Math.max(0, s.life / 9 * 0.5);
      if (s.life <= 0) { g.scene.remove(s.sp); s.sp.material.dispose(); this.smoke.splice(i, 1); }
    }
    const cid = this.game.state.companion && this.game.state.companion.id;
    for (const n of this.npcs) { const away = n.id === cid; n.rig.root.visible = !away; n.inter.enabled = !away; }
    const dn = this.objs.distress; if (dn) dn.rig.update(dt, { speed: 0, ground: true, crouch: true });
  }
  removeObj(k) {
    const o = this.objs[k]; if (!o) return;
    if (o.grp) this.game.scene.remove(o.grp); if (o.plane) this.game.scene.remove(o.plane); if (o.rig) this.game.scene.remove(o.rig.root);
    if (o.inter) this.game.interact.remove(o.inter);
    delete this.objs[k];
  }
  // ---------- distress calls & Haven survivors ----------
  spawnDistress(s) {
    const g = this.game, p = g.player.pos, ev = this.ev;
    const cands = buildings.filter(b => !['camp', 'military', 'tower', 'banditcamp'].includes(b.type) && (() => { const d = Math.hypot(b.x - p.x, b.z - p.z); return d > 140 && d < 420; })());
    if (!cands.length) { ev.nextDistress = g.state.time + 300; return; }
    const b = cands[Math.floor(Math.random() * cands.length)];
    const x = b.x + Math.sin(b.rot) * (b.d / 2 + 2.5), z = b.z + Math.cos(b.rot) * (b.d / 2 + 2.5);
    ev.distress = { sid: s.id, x, z, expires: g.state.time + 1440 };
    ev.nextDistress = g.state.time + (1500 + Math.random() * 900) * g.haven.eventMul();
    const loc = locationAt(x, z);
    g.ui.banner('Distress Call', `${s.name} is trapped ${loc ? 'in ' + loc.name : 'out in the wilds'}. Follow the blue marker.`);
    g.audio.play('quest');
    this.showDistress(ev.distress);
  }
  showDistress(dd) {
    const g = this.game, s = SURVIVORS.find(v => v.id === dd.sid);
    const rig = new Humanoid(s.look); const y = terrainHeight(dd.x, dd.z);
    rig.root.position.set(dd.x, y, dd.z); rig.root.rotation.y = Math.random() * 6; g.scene.add(rig.root);
    const inter = g.interact.add({ x: dd.x, y: y + 1, z: dd.z, r: 2.4, id: 'distress', kind: 'npc', label: () => `Help ${s.name} (${s.role})`, action: () => {
      if (g.enemies.countNear(new THREE.Vector3(dd.x, y, dd.z), 18) > 0) { g.ui.toast(`${s.name}: "They're still out there! Clear them first!"`); return; }
      this.rescue(s);
    } });
    this.objs.distress = { rig, inter };
  }
  rescue(s) {
    const g = this.game, ev = this.ev;
    ev.survivors.push(s.id); ev.distress = null; this.removeObj('distress');
    g.ui.cinematic([`${s.name}: "You came! I thought I was done for."`, `"${s.line}"`, `${s.name} heads for Haven. (${s.role} joined the camp.)`]);
    g.addXP(120); g.events.emit('rescue');
    if (s.perk === 'scout') { for (const l of LOCATIONS) ev.discovered[l.id] = 1; for (let i = -17; i <= 17; i++) for (let j = -17; j <= 17; j++) ev.explored[i + ',' + j] = 1; setTimeout(() => g.ui.toast('Priya marked every location on your map.'), 4000); }
    if (s.perk === 'engineer') { g.skills.points += 2; setTimeout(() => g.ui.toast('Sam taught you building tricks: +2 skill points.'), 4000); }
    this.spawnHavenSurvivor(s.id, ev.survivors.length - 1);
  }
  spawnHavenSurvivor(id, i) {
    const g = this.game, s = SURVIVORS.find(v => v.id === id); if (!s) return;
    const [ox, oz] = SPOTS[i % SPOTS.length], x = HAVEN.x + ox, z = HAVEN.z - 5 + oz;
    const rig = new Humanoid(s.look); const y = terrainHeight(x, z);
    rig.root.position.set(x, y, z); rig.root.rotation.y = Math.atan2(HAVEN.x - x, HAVEN.z - 5 - z); g.scene.add(rig.root);
    const npc = { id: s.id, rig, survivor: s, def: { name: s.name, title: s.role } };
    npc.inter = g.interact.add({ x, y: y + 1, z, r: 2.4, id: 'npc_' + s.id, kind: 'npc', label: () => `Talk to ${s.name} (${s.role})${g.haven.tag(npc)}${g.haven.requestFor(s.id) ? ' 📦' : ''}`, action: () => { g.haven.wake(npc); g.player.rig.play('interact', 0.5); g.ui.openDialog(npc); } });
    this.npcs.push(npc);
  }
  hasPerk(p) { return this.ev.survivors.some(id => SURVIVORS.find(s => s.id === id)?.perk === p); }
  fillCrate() {
    const c = this.ev.crate, add = (id, n) => { const ex = c.find(x => x && x.id === id); if (ex) ex.n = Math.min(ITEMS[id].stack, ex.n + n); else { const k = c.findIndex(x => !x); if (k >= 0) c[k] = { id, n }; } };
    add('clean_water', 2);
    if (this.hasPerk('farmer')) { add('potato', 4); add('berries', 6); }
    if (this.hasPerk('cook')) { add('stew', 1); add('cooked_meat', 2); }
    if (this.hasPerk('medic')) { add('bandage', 3); add('antibiotics', 1); }
    if (this.hasPerk('hunter')) add('leather', 2);
    this.game.haven.dawn(add);
  }
  crateLabel() { const n = this.ev.crate.filter(Boolean).length; return n ? `Haven Supply Crate (${n} item${n > 1 ? 's' : ''})` : 'Haven Supply Crate (refills at dawn)'; }
  openCrate() { this.game.ui.openStorage(this.ev.crate, 'Haven Supply Crate'); }
  // ---------- bounties ----------
  refreshBounties() {
    const ev = this.ev, keep = ev.bounties.filter(b => b.accepted && !b.done);
    const pool = BOUNTIES.slice().sort(() => Math.random() - 0.5);
    const fresh = [];
    for (const t of pool) {
      if (fresh.length + keep.length >= 4) break;
      if (keep.some(k => k.t === t.t && k.target === t.target)) continue;
      const n = t.n[0] + Math.floor(Math.random() * (t.n[1] - t.n[0] + 1));
      fresh.push({ id: 'b' + Math.random().toString(36).slice(2, 7), t: t.t, target: t.target, n, label: t.label(n), reward: t.reward[0] + Math.floor(Math.random() * (t.reward[1] - t.reward[0])), progress: 0, accepted: false, done: false });
    }
    ev.bounties = [...keep, ...fresh];
    if (this.game.running) this.game.ui.toast('New bounties are posted on the Haven board.');
  }
  progress(b) { return b.t === 'deliver' ? Math.min(b.n, this.game.inv.count(b.target)) : b.progress; }
  accept(b) { const act = this.ev.bounties.filter(x => x.accepted && !x.done).length; if (act >= 3) return this.game.ui.toast('You can only take 3 bounties at a time'); b.accepted = true; this.game.audio.play('click'); }
  claim(b) {
    const g = this.game;
    if (this.progress(b) < b.n) return;
    if (b.t === 'deliver') g.inv.remove(b.target, b.n);
    b.done = true; g.inv.addOrDrop('scrap', b.reward); g.addXP(b.reward * 3);
    if (Math.random() < 0.35) g.inv.addOrDrop(['medkit', 'gas_can', 'engine_parts', 'ammo', 'shells', 'bolt'][Math.floor(Math.random() * 6)], 1);
    g.audio.play('quest'); g.ui.toast(`Bounty complete: +${b.reward} scrap`); g.events.emit('bounty');
  }
  bountySummary() { const b = this.ev.bounties; const a = b.filter(x => x.accepted && !x.done); const ready = a.filter(x => this.progress(x) >= x.n).length; return ready ? `${ready} ready to claim` : a.length ? `${a.length} active` : `${b.filter(x => !x.accepted).length} posted`; }
  // compass / map markers
  markers() {
    const ev = this.ev, out = [];
    if (ev.drop) out.push({ x: ev.drop.x, z: ev.drop.z, label: 'Supply Drop', color: '#ff8a30' });
    if (ev.distress) out.push({ x: ev.distress.x, z: ev.distress.z, label: SURVIVORS.find(s => s.id === ev.distress.sid).name, color: '#50a8ff' });
    return out;
  }
}
