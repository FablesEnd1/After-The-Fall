// Companion: one rescued survivor can travel with you. They follow, fight, can be downed and revived,
// give a perk tied to their role, and comment on what is happening around them.
import * as THREE from 'three';
import { SURVIVORS } from './data.js';
import { Humanoid, toolMesh } from './character.js';
import { resolve, groundAt, raycast } from './collision.js';
import { terrainHeight } from './worldgen.js';
import { angleLerp } from './noise.js';

const PERKS = {
  medic: 'Heals you when you are hurt', hunter: 'Extra meat and hide from animals', mechanic: 'Your vehicles use 20% less fuel',
  cook: 'You get hungry 20% slower', gunsmith: 'A deadly shot with a rifle', scout: 'Spots threats and calls them out', farmer: 'Finds berries and herbs as you travel', engineer: 'Repairs your structures nearby',
};
const BARKS = {
  combat: ['Contact!', 'Here they come!', 'Watch your back!', 'I\'ve got this one!'],
  night: ['It\'s getting dark. Stay close.', 'I hate the nights out here.', 'We should find some light.'],
  hurt: ['You\'re bleeding, let me help.', 'Easy. Breathe.', 'Stay with me!'],
  idle: ['Quiet out here. Too quiet.', 'Remember when people just... drove to the store?', 'I keep thinking I hear engines.', 'We\'re doing good. Keep going.'],
  discover: ['Never been this far out.', 'Let\'s see what\'s here.', 'Careful. New place.'],
};

export class Companion {
  constructor(game) { this.game = game; this.e = null; this.barkT = 30; }
  get st() { return this.game.state.companion; }
  def() { return this.st && SURVIVORS.find(s => s.id === this.st.id); }
  perk() { return this.e && !this.e.downed && this.st.mode === 'follow' ? this.def().perk : null; }
  recruit(id) {
    const g = this.game;
    this.dismissEntity();
    g.state.companion = { id, mode: 'follow', hp: 150 };
    this.spawn(g.player.pos.x + 1.5, g.player.pos.z + 1.5);
    const d = this.def(); g.ui.toast(`${d.name} is travelling with you. Perk: ${PERKS[d.perk]}.`); g.audio.play('quest');
  }
  dismiss(toHaven) {
    const g = this.game, d = this.def(); if (!d) return;
    if (toHaven) { g.state.companion = null; this.dismissEntity(); g.ui.toast(`${d.name} heads back to Haven.`); }
    else { this.st.mode = this.st.mode === 'wait' ? 'follow' : 'wait'; this.st.x = this.e.pos.x; this.st.z = this.e.pos.z; g.ui.toast(this.st.mode === 'wait' ? `${d.name} will wait here.` : `${d.name} is following you.`); }
  }
  restore() { this.dismissEntity(); const st = this.st; if (st) this.spawn(st.x ?? this.game.player.pos.x + 1.5, st.z ?? this.game.player.pos.z + 1.5); }
  spawn(x, z) {
    const g = this.game, d = this.def(); if (!d) return;
    const rig = new Humanoid(Object.assign({ backpack: true }, d.look));
    const ranged = ['hunter', 'gunsmith', 'scout'].includes(d.perk);
    rig.tool.add(toolMesh(ranged ? 'rifle' : 'machete'));
    const y = groundAt(x, terrainHeight(x, z) + 3, z);
    this.e = { rig, pos: new THREE.Vector3(x, y, z), yaw: 0, speed: 0, ranged, cd: 0, downed: false, vy: 0 };
    rig.root.position.copy(this.e.pos); g.scene.add(rig.root);
    this.inter = g.interact.add({ x, y: y + 1, z, r: 2.4, id: 'companion', kind: 'npc', label: () => this.e.downed ? `Revive ${d.name}` : `Talk to ${d.name} (companion)`, action: () => this.talk() });
  }
  dismissEntity() { if (this.e) { this.game.scene.remove(this.e.rig.root); this.game.interact.remove(this.inter); } this.e = null; }
  talk() {
    const g = this.game, d = this.def();
    if (this.e.downed) { this.e.downed = false; this.st.hp = 75; g.player.rig.play('gather', 1); g.ui.toast(`${d.name} is back on their feet.`); g.audio.play('pickup'); return; }
    g.ui.openCompanion(this, d, PERKS[d.perk]);
  }
  bark(kind) {
    const d = this.def(); if (!d || this.barkCd > 0) return;
    const l = BARKS[kind]; this.game.ui.toast(`<b>${d.name}:</b> ${l[Math.floor(Math.random() * l.length)]}`); this.barkCd = 25;
  }
  update(dt) {
    const g = this.game, e = this.e; if (!e) return;
    const st = this.st, d = this.def(), P = g.player;
    if (e.hitT !== undefined) { e.hitT -= dt; if (e.hitT <= 0) { const t = e.hitTarget; e.hitT = undefined; if (t && !t.dead && t.pos.distanceTo(e.pos) < 2.4) g.enemies.damage(t, 18, e.pos); } }
    this.barkCd = (this.barkCd || 0) - dt;
    e.rig.root.visible = !(g.vehicles.driving && st.mode === 'follow');
    // riding along in the vehicle
    if (g.vehicles.driving && st.mode === 'follow') { e.pos.copy(P.pos); this.inter.x = e.pos.x; this.inter.z = e.pos.z; return; }
    if (st.mode === 'follow' && e.pos.distanceTo(P.pos) > 55) { const a = Math.random() * 6.28; e.pos.set(P.pos.x + Math.cos(a) * 2, P.pos.y, P.pos.z + Math.sin(a) * 2); }
    const night = g.env.isNight();
    if (night && !this.wasNight) this.bark('night'); this.wasNight = night;
    if (P.stats.hp < P.maxHp * 0.35 && d.perk !== 'medic') this.bark('hurt');
    // take hits from adjacent hostiles
    let targ = null, td = 1e9;
    for (const en of g.enemies.list) {
      if (en.dead || !en.T.hostile) continue;
      const dd = en.pos.distanceTo(e.pos);
      if (dd < 1.6 && en.atkCd <= 0 && !e.downed && Math.random() < 0.5) { en.atkCd = en.T.cd; en.rig.play('claw', 0.5); st.hp -= en.T.dmg * 0.6; e.rig.play('hit', 0.3); en.state = 'chase'; }
      if (dd < 22 && dd < td) { td = dd; targ = en; }
    }
    if (st.hp <= 0 && !e.downed) { e.downed = true; st.hp = 0; g.ui.toast(`${d.name} is down! Get to them and press E.`); }
    if (!e.downed) st.hp = Math.min(150, st.hp + dt * 0.8);
    // role perks in the field
    if (d.perk === 'medic' && !e.downed && st.mode === 'follow' && P.stats.hp < P.maxHp * 0.6 && e.pos.distanceTo(P.pos) < 8) { P.stats.hp += dt * 0.8; if (P.status.bleed > 0 && Math.random() < dt * 0.3) { P.status.bleed = 0; this.bark('hurt'); } }
    if (d.perk === 'engineer' && Math.random() < dt * 0.2) for (const pc of g.build.pieces) if (pc.hp < (pc.maxHp || 300) && pc.x !== undefined && Math.hypot(pc.x - e.pos.x, pc.z - e.pos.z) < 10) pc.hp += 10;
    if (d.perk === 'farmer' && Math.random() < dt / 120 && st.mode === 'follow') { g.inv.addOrDrop(Math.random() < 0.6 ? 'berries' : 'mushroom', 1 + Math.floor(Math.random() * 2)); }
    // decide movement
    let gx = e.pos.x, gz = e.pos.z, spd = 0;
    if (e.downed) { /* stays put */ }
    else if (targ && (st.mode === 'follow' || td < 12)) {
      if (!this.inCombat) { this.inCombat = true; if (d.perk === 'scout' || Math.random() < 0.5) this.bark('combat'); }
      e.face = Math.atan2(targ.pos.x - e.pos.x, targ.pos.z - e.pos.z);
      e.cd -= dt;
      if (e.ranged) {
        if (td > 16) { gx = targ.pos.x; gz = targ.pos.z; spd = 4.2; }
        if (e.cd <= 0 && td < 30 && this.los(e.pos, targ.pos, td)) {
          e.cd = d.perk === 'gunsmith' ? 1.2 : 1.7; e.rig.play('shoot', 0.3);
          const m = new THREE.Vector3(); e.rig.armR.hand.getWorldPosition(m); const to = targ.pos.clone(); to.y += targ.T.quad ? 0.6 : 1.2;
          g.fx.tracer(m, to); g.fx.muzzle(m); g.audio.play('gun', { pos: e.pos, pitch: 0.85, vol: 0.7 });
          if (Math.random() < (d.perk === 'gunsmith' ? 0.85 : 0.68)) g.enemies.damage(targ, d.perk === 'gunsmith' ? 30 : 20, e.pos);
        }
      } else {
        if (td > 1.4) { gx = targ.pos.x; gz = targ.pos.z; spd = 4.4; }
        else if (e.cd <= 0) { e.cd = 1.0; e.rig.play('swing', 0.5); e.hitT = 0.25; e.hitTarget = targ; }
      }
    } else {
      this.inCombat = false;
      if (st.mode === 'follow') {
        const [fx, fz] = P.forward(), dist = e.pos.distanceTo(P.pos);
        gx = P.pos.x - fx * 2.2 + fz * 1.4; gz = P.pos.z - fz * 2.2 - fx * 1.4;
        spd = dist > 9 ? Math.max(5, P.speed * 1.1) : dist > 3 ? Math.max(2.2, P.speed) : 0;
        this.barkT -= dt; if (this.barkT <= 0) { this.barkT = 90 + Math.random() * 120; if (Math.random() < 0.6) this.bark('idle'); }
      }
    }
    const dx = gx - e.pos.x, dz = gz - e.pos.z, dl = Math.hypot(dx, dz);
    const ox = e.pos.x, oz = e.pos.z;
    if (spd > 0 && dl > 0.5) {
      const my = Math.atan2(dx, dz); e.speed += (spd - e.speed) * Math.min(1, dt * 5);
      e.pos.x += Math.sin(my) * e.speed * dt; e.pos.z += Math.cos(my) * e.speed * dt;
      e.yaw = angleLerp(e.yaw, e.face ?? my, Math.min(1, dt * 8));
      resolve(e.pos, 0.35, 1.7, 0.5);
    } else { e.speed *= 0.8; if (e.face !== undefined) e.yaw = angleLerp(e.yaw, e.face, Math.min(1, dt * 8)); else e.yaw = angleLerp(e.yaw, Math.atan2(P.pos.x - e.pos.x, P.pos.z - e.pos.z), Math.min(1, dt * 2)); }
    e.face = undefined;
    const gy = groundAt(e.pos.x, e.pos.y, e.pos.z);
    e.vy -= 20 * dt; e.pos.y += e.vy * dt; if (e.pos.y <= gy || e.pos.y - gy < 0.5) { e.pos.y = gy; e.vy = 0; }
    const real = Math.hypot(e.pos.x - ox, e.pos.z - oz) / Math.max(dt, 1e-4);
    e.rig.root.position.copy(e.pos); e.rig.root.rotation.y = e.yaw;
    e.rig.update(dt, { speed: real, ground: true, crouch: e.downed, holding: true, aim: e.ranged && targ && !e.downed ? 'gun' : null });
    this.inter.x = e.pos.x; this.inter.y = e.pos.y + 1; this.inter.z = e.pos.z;
    st.x = e.pos.x; st.z = e.pos.z;
  }
  los(a, b, d) { const dx = (b.x - a.x) / d, dy = (b.y - a.y) / d, dz = (b.z - a.z) / d; return raycast(a.x + dx, a.y + 1.4 + dy, a.z + dz, dx, dy, dz, d - 1.5, 0.3, 0.05) >= d - 1.6; }
}
