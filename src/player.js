// Player controller, third-person camera, combat & gathering
import * as THREE from 'three';
import { Humanoid, toolMesh } from './character.js';
import { resolve, groundAt, raycast, pointBlocked } from './collision.js';
import { terrainHeight, WATER_LEVEL, WORLD_HALF } from './worldgen.js';
import { ITEMS } from './data.js';
import { clamp, angleLerp } from './noise.js';

const HANDS = { wood: 0.35, stone: 0.2 };
// frame-rate independent smoothing factor (camera-systems skill): same feel at 30 and 144 fps
export const damp = (dt, rate) => 1 - Math.exp(-rate * dt);

export class Player {
  constructor(game) {
    this.game = game;
    this.rig = new Humanoid({ skin: 0xc8967a, shirt: 0x6a6a5a, pants: 0x3a4250, shoes: 0x2a2018, jacket: 0x5a5236, backpack: true, hair: 0x3a2414, beard: true });
    this.obj = this.rig.root;
    game.scene.add(this.obj);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0;
    this.onGround = true; this.crouch = false; this.walkToggle = false; this.swim = false;
    this.speed = 0; this.attackCd = 0; this.pendingHit = null; this.aiming = false;
    this.stats = { hp: 100, hunger: 85, thirst: 85, stamina: 100, temp: 18 };
    this.status = { bleed: 0, sick: 0, wellFed: 0 };
    this.dead = false; this.fallStart = 0; this.footT = 0; this.noise = 0;
    this.currentTool = null; this.torchLight = new THREE.PointLight(0xffa050, 0, 14, 1.6); this.torchLight.castShadow = false; game.scene.add(this.torchLight);
    this.flash = new THREE.SpotLight(0xfff2d8, 0, 38, 0.42, 0.45, 1.3); game.scene.add(this.flash); game.scene.add(this.flash.target);
    this.gatherJob = null;
  }
  // rebuild the character model with a new look (character creator / loading a save)
  setLook(look) {
    const L = Object.assign({ skin: 0xc8967a, shirt: 0x6a6a5a, pants: 0x3a4250, shoes: 0x2a2018, jacket: 0x5a5236, backpack: true, hair: 0x3a2414, beard: true }, look);
    const vis = this.obj.visible;
    this.game.scene.remove(this.obj);
    this.rig = new Humanoid(L); this.obj = this.rig.root; this.obj.visible = vis;
    this.obj.position.copy(this.pos); this.obj.rotation.y = this.yaw; this.game.scene.add(this.obj);
    this.currentTool = undefined;
    const head = this.game.inv && this.game.inv.equip && this.game.inv.equip.head;
    if (head) this.rig.setHat(head.id === 'beanie' ? 'beanie' : head.id === 'hard_hat' ? 'hard_hat' : head.id === 'mil_helmet' ? 'mil_helmet' : null);
    if (this.game.inv) this.game.updateClothing();
  }
  get maxHp() { return 100 + this.game.skills.lvl('vitality') * 15; }
  get maxStamina() { return 100 * (1 + this.game.skills.lvl('endurance') * 0.15); }
  setPos(x, y, z) { this.game.cam?.snap(); this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.obj.position.copy(this.pos); this.fallTop = y; this.onGround = true; }
  equipVisual(item) {
    const model = item ? ITEMS[item.id].model : null;
    if (this.currentTool === model) return;
    this.currentTool = model;
    this.rig.twoHanded = ['axe', 'axe2', 'pick', 'pick2'].includes(model);
    this.rig.tool.clear();
    if (model) { const m = toolMesh(model); if (model === 'bow') { this.rig.tool.clear(); this.rig.offhand.clear(); this.rig.offhand.add(m); } else { this.rig.offhand.clear(); this.rig.tool.add(m); } }
    else this.rig.offhand.clear();
  }
  update(dt, input, cam) {
    const g = this.game;
    const held = g.inv.selectedItem();
    const def = held ? ITEMS[held.id] : null;
    this.equipVisual(held && (def.type === 'tool' || def.type === 'weapon') ? held : null);
    // aiming
    this.aiming = !this.dead && input.mouse[2] && def && def.ranged && !g.ui.open && !g.build.active;
    const aimMode = this.aiming ? (def.ranged === 'bow' ? 'bow' : 'gun') : null;
    this.scoped = this.aiming && def.ranged === 'rifle';
    // block with melee weapons or fists (hold right mouse)
    const wantBlock = !this.dead && input.mouse[2] && this.isMelee(def) && !g.ui.open && !g.build.active && !this.dodge && !this.guardBroken;
    if (wantBlock && !this.blocking) this.blockStart = performance.now();
    this.blocking = wantBlock;
    if (this.guardBroken) { this.guardBroken -= dt; if (this.guardBroken <= 0) this.guardBroken = 0; }
    if (this.charge) { this.charge.t += dt; if (this.charge.t > 1.3) this.release(); }
    this.updateFishing(dt);
    // movement input
    let mx = 0, mz = 0;
    if (!g.ui.open && !this.dead) {
      if (input.keys.KeyW) mz += 1; if (input.keys.KeyS) mz -= 1;
      if (input.keys.KeyA) mx -= 1; if (input.keys.KeyD) mx += 1;
    }
    const moving = mx !== 0 || mz !== 0;
    const water = WATER_LEVEL - this.pos.y;
    this.swim = water > 1.15;
    this.crouch = !!(input.keys.KeyC || input.keys.ControlLeft) && !this.swim;
    const wantsSprint = input.keys.ShiftLeft && moving && mz >= 0 && !this.crouch && !this.swim && !this.aiming;
    const canSprint = this.stats.stamina > 2 && !this.exhausted;
    let target = 0;
    if (moving) {
      if (this.swim) target = 2.4;
      else if (this.crouch) target = 1.7;
      else if (this.aiming) target = 2.0;
      else if (wantsSprint && canSprint) target = 7.2;
      else if (this.walkToggle) target = 1.9;
      else target = 4.4;
      if (this.stats.temp < 5) target *= 0.85;
      if (this.gatherJob) target = 0;
      if (this.blocking) target = Math.min(target, 1.6);
      if (this.charge) target = Math.min(target, 2.4);
    }
    if (this.stats.stamina <= 1) this.exhausted = true;
    if (this.exhausted && this.stats.stamina > 25) this.exhausted = false;
    this.speed += (target - this.speed) * damp(dt, (target > this.speed ? 6 : 10));
    const sprinting = target > 6;
    // direction relative to camera
    const cy = cam.yaw;
    if (moving) {
      const fx = Math.sin(cy), fz = Math.cos(cy);
      const rx = -Math.cos(cy), rz = Math.sin(cy);
      let dx = fx * mz + rx * mx, dz = fz * mz + rz * mx; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
      this.moveDir = [dx, dz];
      if (!this.aiming) this.yaw = angleLerp(this.yaw, Math.atan2(dx, dz), damp(dt, 12));
    }
    if (this.aiming || this.rig.action === 'swing' || this.rig.action === 'stab' || this.rig.action === 'shoot') this.yaw = angleLerp(this.yaw, cy, damp(dt, 18));
    const md = this.moveDir || [0, 0];
    const sp = moving ? this.speed : this.speed * 0.9;
    if (!moving && this.speed < 0.05) this.speed = 0;
    const ox = this.pos.x, oz = this.pos.z;
    if (this.dodge) { this.dodge.t -= dt; this.pos.x += this.dodge.dir[0] * 7.5 * dt; this.pos.z += this.dodge.dir[1] * 7.5 * dt; if (this.dodge.t <= 0) this.dodge = null; }
    else { this.pos.x += md[0] * sp * dt; this.pos.z += md[1] * sp * dt; }
    // gravity / jump
    if (this.swim) {
      const targetY = WATER_LEVEL - 1.25;
      this.vel.y += (targetY - this.pos.y) * 4 * dt - this.vel.y * 3 * dt;
      if (input.keys.Space) this.vel.y += 6 * dt;
      this.onGround = false;
    } else {
      this.vel.y -= 20 * dt;
    }
    if (input.pressed.Space && this.onGround && !g.ui.open && !this.dead && this.stats.stamina > 8 && !this.crouch) {
      this.vel.y = 6.6; this.onGround = false; this.stats.stamina -= 8; this.fallStart = this.pos.y; g.audio.play('jump');
    }
    this.pos.y += this.vel.y * dt;
    // collisions
    resolve(this.pos, 0.33, this.crouch ? 1.2 : 1.75, 0.5);
    const lim = WORLD_HALF - 30;
    this.pos.x = clamp(this.pos.x, -lim, lim); this.pos.z = clamp(this.pos.z, -lim, lim);
    const gy = groundAt(this.pos.x, this.pos.y, this.pos.z, 0.3, 0.55);
    if (this.pos.y <= gy + 0.02 && this.vel.y <= 0) {
      if (!this.onGround) {
        const fall = this.fallTop - gy;
        if (fall > 4.5 && !this.swim) { const d = (fall - 4.5) * 9; g.damagePlayer(d, 'fall'); }
        if (fall > 1) g.audio.play('land');
      }
      // smooth step-up
      if (gy - this.pos.y > 0.05 && gy - this.pos.y < 0.6) this.pos.y += (gy - this.pos.y) * damp(dt, 18); else this.pos.y = gy;
      this.vel.y = 0; this.onGround = true; this.fallTop = this.pos.y;
    } else {
      if (this.onGround && this.pos.y - gy < 0.35 && this.vel.y <= 0 && !this.swim) { this.pos.y = gy; this.vel.y = 0; } // stick to slopes / stairs down
      else { this.onGround = false; this.fallTop = Math.max(this.fallTop ?? this.pos.y, this.pos.y); }
    }
    if (this.swim) this.fallTop = this.pos.y;
    // actual speed for anim
    const realSp = Math.hypot(this.pos.x - ox, this.pos.z - oz) / Math.max(dt, 1e-4);
    // stamina
    const end = this.game.skills.lvl('endurance');
    if (sprinting && realSp > 3) this.stats.stamina -= dt * 13 * (1 - end * 0.08);
    else if (this.swim && moving) this.stats.stamina -= dt * 4;
    else this.stats.stamina += dt * (this.stats.hunger > 10 ? 16 : 6) * (this.stats.temp < 5 ? 0.6 : 1);
    this.stats.stamina = clamp(this.stats.stamina, 0, this.maxStamina);
    // noise level for AI
    this.noise = this.dead ? 0 : realSp < 0.3 ? 1 : this.crouch ? 2.5 : sprinting ? 22 : realSp > 3 ? 12 : 6;
    // footsteps
    if (this.onGround && realSp > 0.5) { this.footT -= dt * realSp * (this.crouch ? 0.5 : 1); if (this.footT <= 0) { this.footT = 1.6; g.audio.play('step', { vol: this.crouch ? 0.25 : sprinting ? 0.8 : 0.5 }); } }
    // anim
    this.obj.position.copy(this.pos);
    this.obj.rotation.y = this.yaw;
    this.rig.update(dt, { speed: this.dodge ? 0 : realSp, ground: this.onGround || this.swim, crouch: this.crouch, swim: this.swim, aim: aimMode, holding: !!this.currentTool, dead: this.dead, lookPitch: this.aiming ? cam.pitch : 0, block: this.blocking, charging: !!this.charge && this.charge.t > 0.12, fishing: !!this.fishing });
    // torch light
    const torch = held && held.id === 'torch';
    this.torchLight.intensity += ((torch ? 26 : 0) - this.torchLight.intensity) * damp(dt, 8);
    if (torch) { const p = new THREE.Vector3(); this.rig.tool.getWorldPosition(p); this.torchLight.position.set(p.x, p.y + 0.5, p.z); this.torchLight.intensity *= 0.92 + Math.random() * 0.1; }
    // flashlight beam follows the camera's aim
    const fl = held && held.id === 'flashlight' && held.dur > 0 && !this.dead;
    this.flash.intensity += ((fl ? 90 : 0) - this.flash.intensity) * damp(dt, 12);
    if (this.flash.intensity > 0.5) { const p = new THREE.Vector3(); this.rig.tool.getWorldPosition(p); const d = cam.aimDir(); this.flash.position.copy(p); this.flash.target.position.copy(p).addScaledVector(d, 10); }
    // combat timers
    this.attackCd -= dt;
    if (this.pendingHit) { this.pendingHit.t -= dt; if (this.pendingHit.t <= 0) { const h = this.pendingHit; this.pendingHit = null; this.doHit(h); } }
    if (this.gatherJob) { this.gatherJob.t -= dt; if (this.gatherJob.t <= 0) { const j = this.gatherJob; this.gatherJob = null; j.done(); } else if (moving && this.gatherJob.t < this.gatherJob.total - 0.2) { this.gatherJob = null; this.rig.action = null; } }
  }
  forward() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
  // Primary action (left mouse)
  isMelee(def) { return !def || ((def.type === 'tool' || def.type === 'weapon') && !def.ranged && def.model !== 'rod'); }
  // Primary action (left mouse down). Melee attacks charge while held; release decides light or heavy.
  primary(cam) {
    const g = this.game;
    if (this.dead || this.attackCd > 0 || this.gatherJob || this.dodge) return;
    const held = g.inv.selectedItem();
    const def = held ? ITEMS[held.id] : null;
    if (def && (def.type === 'food' || def.type === 'medical')) { g.useItem(g.inv.selected); return; }
    if (def && def.type === 'blueprint') { g.useItem(g.inv.selected); return; }
    if (def && def.model === 'rod') return this.fish(held);
    if (def && def.ranged) {
      if (!this.aiming) { g.ui.toast('Hold right mouse to aim'); return; }
      return this.shoot(cam, held, def);
    }
    if (this.blocking) return;
    if (this.stats.stamina < 4) { g.ui.toast('Too exhausted'); return; }
    this.charge = { t: 0, item: held, def };
  }
  release() {
    const c = this.charge; this.charge = null;
    if (!c || this.dead) return;
    this.attack(c.item, c.def, c.t >= 0.35);
  }
  attack(held, def, heavy) {
    const g = this.game;
    const speed = def?.speed || 1.1;
    const dur = (0.62 / speed) * (heavy ? 1.25 : 1);
    const cost = heavy ? 14 : 4;
    if (this.stats.stamina < cost) heavy = false;
    this.stats.stamina -= heavy ? 14 : 4;
    this.rig.play(def?.model === 'spear' ? 'stab' : 'swing', dur);
    this.attackCd = dur * 0.95;
    this.pendingHit = { t: dur * 0.5, item: held, def, heavy };
    g.audio.play('swing', { pitch: heavy ? 0.7 : 1 });
  }
  doHit({ item, def, heavy }) {
    const g = this.game;
    const [fx, fz] = this.forward();
    const range = def?.range || (def ? 2.3 : 1.8);
    const str = g.skills.lvl('strength');
    let dmg = (def?.dmg || 6) * (1 + str * 0.12) * (heavy ? 2.2 : 1);
    const enemy = g.enemies.findTarget(this.pos, fx, fz, range + 0.3);
    if (enemy) {
      const wasAlive = !enemy.dead;
      g.enemies.damage(enemy, dmg, this.pos);
      if (heavy && !enemy.dead) { enemy.stunT = enemy.T.scale > 1.2 ? 0.5 : 0.9; enemy.pos.x += fx * 1.1; enemy.pos.z += fz * 1.1; }
      g.feedback(wasAlive && enemy.dead ? 'large' : heavy ? 'large' : 'medium');
      if (item) g.inv.wear(item, heavy ? 2 : 1);
      return;
    }
    const hx = this.pos.x + fx * 1.0, hz = this.pos.z + fz * 1.0;
    const node = g.world.nearestNode(hx, hz, range - 0.6, n => !n.def.pick);
    if (node) { g.harvest(node, item, def, heavy ? 1.8 : 1); g.feedback('small'); return; }
  }
  startDodge() {
    const g = this.game;
    if (this.dead || this.dodge || !this.onGround || this.swim || this.stats.stamina < 18 || g.ui.open) return;
    this.stats.stamina -= 18; this.charge = null; this.blocking = false;
    const d = this.moveDir && this.speed > 0.5 ? this.moveDir : [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    this.dodge = { t: 0.45, dir: d };
    this.rig.play('roll', 0.45); g.audio.play('jump');
  }
  get invulnerable() { return this.dodge && this.dodge.t > 0.1; }
  // ---------- fishing ----------
  fish(held) {
    const g = this.game, f = this.fishing;
    if (f) {
      if (f.phase === 'bite') this.catchFish(held);
      else g.ui.toast('You reel in. Nothing yet.');
      this.stopFishing(); return;
    }
    const [fx, fz] = this.forward();
    let spot = null;
    for (let d = 3; d <= 10; d += 0.5) { const x = this.pos.x + fx * d, z = this.pos.z + fz * d; if (terrainHeight(x, z) < WATER_LEVEL - 0.4) { spot = [x, z]; if (d > 5) break; } }
    if (!spot) { g.ui.toast('Face open water to cast'); return; }
    const bob = new THREE.Group();
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xd02020, emissive: 0x400000 })); top.position.y = 0.04; bob.add(top);
    const bot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); bob.add(bot);
    bob.position.set(spot[0], WATER_LEVEL, spot[1]); g.scene.add(bob);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xdddddd, transparent: true, opacity: 0.6 }));
    line.frustumCulled = false; g.scene.add(line);
    const wait = (4 + Math.random() * 7) * (g.env.w.rain > 0.3 ? 0.65 : 1) * (g.env.isNight() ? 0.85 : 1);
    this.fishing = { phase: 'wait', t: wait, bob, line, at: this.pos.clone(), lake: Math.hypot(spot[0] + 470, spot[1] - 360) < 120 };
    this.rig.play('swing', 0.5); g.audio.play('swing'); g.fx.burst(new THREE.Vector3(spot[0], WATER_LEVEL, spot[1]), 0xaaccdd, 6, 1.2);
  }
  updateFishing(dt) {
    const f = this.fishing; if (!f) return;
    const g = this.game, held = g.inv.selectedItem();
    if (!held || held.id !== 'fishing_rod' || this.pos.distanceTo(f.at) > 3 || this.swim) { this.stopFishing(); return; }
    f.t -= dt; const tm = performance.now() / 1000;
    if (f.phase === 'wait') { f.bob.position.y = WATER_LEVEL + Math.sin(tm * 2) * 0.02; if (f.t <= 0) { f.phase = 'bite'; f.t = 1.4; g.audio.play('drink'); g.fx.burst(f.bob.position.clone(), 0xaaccdd, 10, 1.6); g.ui.toast('Bite! Click to reel in!'); } }
    else if (f.phase === 'bite') { f.bob.position.y = WATER_LEVEL - 0.08 + Math.sin(tm * 25) * 0.04; if (f.t <= 0) { g.ui.toast('It got away...'); this.stopFishing(); return; } }
    const tip = new THREE.Vector3(); this.rig.tool.getWorldPosition(tip); tip.y += 0.9;
    const pa = f.line.geometry.attributes.position; pa.setXYZ(0, tip.x, tip.y, tip.z); pa.setXYZ(1, f.bob.position.x, f.bob.position.y + 0.05, f.bob.position.z); pa.needsUpdate = true;
  }
  catchFish(held) {
    const g = this.game, f = this.fishing, r = Math.random() - g.skills.lvl('gatherer') * 0.03;
    const id = r < 0.1 ? 'old_boot' : r < (f.lake ? 0.2 : 0.14) ? 'raw_catfish' : r < 0.45 ? 'raw_trout' : 'raw_fish';
    g.inv.addOrDrop(id, 1); g.addXP(id === 'raw_catfish' ? 20 : 6); g.audio.play('pickup');
    g.ui.toast(id === 'old_boot' ? 'You fished up an old boot.' : `Caught a ${ITEMS[id].name.replace('Raw ', '')}!`);
    g.inv.wear(held, 1); g.events.emit('fish', id);
  }
  stopFishing() { const f = this.fishing; if (!f) return; this.game.scene.remove(f.bob); this.game.scene.remove(f.line); this.fishing = null; }
  shoot(cam, held, def) {
    const g = this.game;
    if (!g.inv.has(def.ammo, 1)) { g.ui.toast(`No ${ITEMS[def.ammo].name}`); g.audio.play('click'); return; }
    g.inv.remove(def.ammo, 1);
    const kind = def.ranged;
    this.rig.play('shoot', kind === 'bow' ? 0.5 : 0.25);
    this.attackCd = { bow: 0.8, xbow: 1.5, gun: 0.35, shotgun: 0.95, rifle: 1.3 }[kind] || 0.5;
    const origin = new THREE.Vector3(); this.rig.armR.hand.getWorldPosition(origin);
    const dir = cam.aimDir();
    const mk = g.skills.lvl('marksman');
    const dmg = def.dmg * (1 + mk * 0.15);
    const camPos = cam.camera.position;
    const hitscan = (d, dmgI) => {
      const hit = g.enemies.raycast(camPos, d, kind === 'rifle' ? 160 : 90);
      const wallD = raycast(camPos.x, camPos.y, camPos.z, d.x, d.y, d.z, hit ? hit.d : 90, 0.3);
      if (hit && wallD >= hit.d - 0.2) { g.enemies.damage(hit.e, dmgI, this.pos, hit.head); return hit; }
      const p = camPos.clone().addScaledVector(d, wallD); g.fx.burst(p, 0x8a8070, 4, 2); return null;
    };
    if (kind === 'bow' || kind === 'xbow') {
      g.fx.arrow(origin, dir, kind === 'xbow' ? 75 : 48, dmg); g.audio.play('bow', { pitch: kind === 'xbow' ? 0.7 : 1 }); this.noise = 4;
    } else {
      g.audio.play('gun', { pitch: kind === 'shotgun' ? 0.6 : kind === 'rifle' ? 0.8 : 1 }); g.fx.muzzle(origin);
      this.noise = kind === 'rifle' ? 90 : 65; g.enemies.alertAll(this.pos, this.noise);
      if (kind === 'shotgun') {
        let hits = 0; for (let k = 0; k < (def.pellets || 8); k++) { const d = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.11, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.11)).normalize(); if (hitscan(d, dmg)) hits++; }
        cam.addTrauma(0.4);
      } else {
        const sway = kind === 'rifle' && !this.crouch ? 0.006 : 0;
        hitscan(dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * sway, (Math.random() - 0.5) * sway, 0)).normalize(), dmg);
        cam.addTrauma(kind === 'rifle' ? 0.3 : 0.15);
      }
    }
    g.inv.wear(held, 1);
  }
}

export class ThirdPersonCamera {
  constructor(camera) {
    this.camera = camera; this.yaw = 0; this.pitch = 0.25; this.dist = 4.2; this.curDist = 4.2; this.mode = 0;
    this.pos = new THREE.Vector3(); this.trauma = 0; this.shakeT = 0; this.shakeScale = 1; this.fov = 65;
  }
  onMouse(dx, dy, sens = 0.0024) {
    this.yaw -= dx * sens; this.pitch += dy * sens; if (Math.abs(dx) + Math.abs(dy) > 1) this.mouseIdle = 0;
    this.pitch = clamp(this.pitch, -1.2, 1.35);
  }
  cycle() { this.mode = (this.mode + 1) % 3; }
  addTrauma(a) { this.trauma = Math.min(1, this.trauma + a); }
  snap() { this.curDist = [4.2, 6.5, 2.6][this.mode]; this.trauma = 0; } // hard cut after teleport/respawn: no slingshot
  aimDir() { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); return d; }
  update(dt, player) {
    const veh = this.vehicle;
    const aiming = player.aiming;
    const baseD = [4.2, 6.5, 2.6][this.mode];
    const want = veh ? 7.5 + this.mode * 1.5 : aiming ? (player.scoped ? 0.6 : 1.9) : baseD;
    const shoulder = veh ? 0 : aiming ? 0.75 : this.mode === 2 ? 0.6 : 0.45;
    const tgt = veh ? new THREE.Vector3(veh.pos.x, veh.pos.y + 2.1, veh.pos.z) : new THREE.Vector3(player.pos.x, player.pos.y + (player.crouch ? 1.15 : 1.6) - (player.swim ? 0.3 : 0), player.pos.z);
    if (veh) { // drift the camera behind the car when driving forward
      this.mouseIdle = (this.mouseIdle || 0) + dt;
      if (this.mouseIdle > 1.2 && Math.abs(veh.speed) > 3) this.yaw = angleLerp(this.yaw, veh.yaw + (veh.speed < 0 ? Math.PI : 0), damp(dt, 2.5));
    }
    // camera orbit direction (pitch>0 looks down from above)
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const back = new THREE.Vector3(-Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp);
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const pivot = tgt.clone().addScaledVector(right, shoulder);
    // pivot itself shouldn't be inside walls
    const sideD = raycast(tgt.x, tgt.y, tgt.z, right.x, 0, right.z, shoulder, 0.1, 0.12);
    pivot.copy(tgt).addScaledVector(right, Math.max(0, sideD - 0.15));
    const hit = raycast(pivot.x, pivot.y, pivot.z, back.x, back.y, back.z, want, 0.15, 0.15);
    const d = Math.max(0.4, hit - 0.25);
    this.curDist = d < this.curDist ? d : this.curDist + (d - this.curDist) * damp(dt, 4);
    const p = pivot.clone().addScaledVector(back, this.curDist);
    const th = terrainHeight(p.x, p.z) + 0.3; if (p.y < th) p.y = th;
    this.camera.position.copy(p);
    const look = pivot.clone().addScaledVector(back, -10);
    this.camera.lookAt(look);
    // trauma shake applied last, on top of the smoothed follow; summed sines (not per-frame random) and decayed in real time
    const rdt = this.realDt ?? dt;
    this.shakeT += rdt;
    if (this.trauma > 0) {
      const k = this.trauma * this.trauma * this.shakeScale, t = this.shakeT;
      const n = (a, b, c) => (Math.sin(t * a) + Math.sin(t * b * 1.31) * 0.6 + Math.sin(t * c * 0.73) * 0.4) / 2;
      this.camera.rotateZ(n(23, 17, 31) * 0.05 * k);
      this.camera.rotateX(n(19, 29, 13) * 0.035 * k);
      this.camera.rotateY(n(27, 11, 21) * 0.035 * k);
      this.trauma = Math.max(0, this.trauma - rdt * 1.6);
    }
    const fov = veh ? 68 + Math.min(14, Math.abs(veh.speed) * 0.5) : aiming ? (player.scoped ? 22 : 45) : player.speed > 6 ? 72 : 65;
    this.camera.fov += (fov - this.camera.fov) * damp(dt, 6); this.camera.updateProjectionMatrix();
  }
}
