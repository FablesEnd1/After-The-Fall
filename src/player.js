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
    this.gatherJob = null;
  }
  get maxHp() { return 100 + this.game.skills.lvl('vitality') * 15; }
  get maxStamina() { return 100 * (1 + this.game.skills.lvl('endurance') * 0.15); }
  setPos(x, y, z) { this.game.cam?.snap(); this.pos.set(x, y, z); this.vel.set(0, 0, 0); this.obj.position.copy(this.pos); this.fallTop = y; this.onGround = true; }
  equipVisual(item) {
    const model = item ? ITEMS[item.id].model : null;
    if (this.currentTool === model) return;
    this.currentTool = model;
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
    const aimMode = this.aiming ? def.ranged === 'bow' ? 'bow' : 'gun' : null;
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
    this.pos.x += md[0] * sp * dt; this.pos.z += md[1] * sp * dt;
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
    this.rig.update(dt, { speed: realSp, ground: this.onGround || this.swim, crouch: this.crouch, swim: this.swim, aim: aimMode, holding: !!this.currentTool, dead: this.dead, lookPitch: this.aiming ? cam.pitch : 0 });
    // torch light
    const torch = held && held.id === 'torch';
    this.torchLight.intensity += ((torch ? 26 : 0) - this.torchLight.intensity) * damp(dt, 8);
    if (torch) { const p = new THREE.Vector3(); this.rig.tool.getWorldPosition(p); this.torchLight.position.set(p.x, p.y + 0.5, p.z); this.torchLight.intensity *= 0.92 + Math.random() * 0.1; }
    // combat timers
    this.attackCd -= dt;
    if (this.pendingHit) { this.pendingHit.t -= dt; if (this.pendingHit.t <= 0) { const h = this.pendingHit; this.pendingHit = null; this.doHit(h); } }
    if (this.gatherJob) { this.gatherJob.t -= dt; if (this.gatherJob.t <= 0) { const j = this.gatherJob; this.gatherJob = null; j.done(); } else if (moving && this.gatherJob.t < this.gatherJob.total - 0.2) { this.gatherJob = null; this.rig.action = null; } }
  }
  forward() { return [Math.sin(this.yaw), Math.cos(this.yaw)]; }
  // Primary action (left mouse)
  primary(cam) {
    const g = this.game;
    if (this.dead || this.attackCd > 0 || this.gatherJob) return;
    const held = g.inv.selectedItem();
    const def = held ? ITEMS[held.id] : null;
    if (def && (def.type === 'food' || def.type === 'medical')) { g.useItem(g.inv.selected); return; }
    if (def && def.type === 'blueprint') { g.useItem(g.inv.selected); return; }
    if (def && def.ranged) {
      if (!this.aiming) { g.ui.toast('Hold right mouse to aim'); return; }
      return this.shoot(cam, held, def);
    }
    const speed = def?.speed || 1.1;
    const dur = 0.62 / speed;
    if (this.stats.stamina < 4) { g.ui.toast('Too exhausted'); return; }
    this.stats.stamina -= 4;
    this.rig.play(def?.model === 'spear' ? 'stab' : 'swing', dur);
    this.attackCd = dur * 0.95;
    this.pendingHit = { t: dur * 0.5, item: held, def };
    g.audio.play('swing');
  }
  doHit({ item, def }) {
    const g = this.game;
    const [fx, fz] = this.forward();
    const range = def?.range || (def ? 2.3 : 1.8);
    // enemies first
    const str = g.skills.lvl('strength');
    let dmg = (def?.dmg || 6) * (1 + str * 0.12);
    const enemy = g.enemies.findTarget(this.pos, fx, fz, range + 0.3);
    if (enemy) {
      const wasAlive = !enemy.dead;
      g.enemies.damage(enemy, dmg, this.pos);
      g.feedback(wasAlive && enemy.dead ? 'large' : 'medium');
      if (item) g.inv.wear(item, 1);
      return;
    }
    // resource nodes
    const hx = this.pos.x + fx * 1.0, hz = this.pos.z + fz * 1.0;
    const node = g.world.nearestNode(hx, hz, range - 0.6, n => !n.def.pick);
    if (node) { g.harvest(node, item, def); g.feedback('small'); return; }
    // player structures (demolish damage not applied with melee)
  }
  shoot(cam, held, def) {
    const g = this.game;
    if (!g.inv.has(def.ammo, 1)) { g.ui.toast(`No ${ITEMS[def.ammo].name}`); g.audio.play('click'); return; }
    g.inv.remove(def.ammo, 1);
    this.rig.play('shoot', def.ranged === 'bow' ? 0.5 : 0.25);
    this.attackCd = def.ranged === 'bow' ? 0.8 : 0.35;
    const origin = new THREE.Vector3(); this.rig.armR.hand.getWorldPosition(origin);
    const dir = cam.aimDir();
    const mk = g.skills.lvl('marksman');
    const dmg = def.dmg * (1 + mk * 0.15);
    if (def.ranged === 'bow') { g.fx.arrow(origin, dir, 48, dmg); g.audio.play('bow'); this.noise = 4; }
    else {
      g.audio.play('gun'); g.fx.muzzle(origin); this.noise = 60; g.enemies.alertAll(this.pos, 60);
      const camPos = cam.camera.position;
      const hit = g.enemies.raycast(camPos, dir, 90);
      const wallD = raycast(camPos.x, camPos.y, camPos.z, dir.x, dir.y, dir.z, hit ? hit.d : 90, 0.3);
      if (hit && wallD >= hit.d - 0.2) g.enemies.damage(hit.e, dmg, this.pos, hit.head);
      else { const p = camPos.clone().addScaledVector(dir, wallD); g.fx.burst(p, 0x8a8070, 6, 2); }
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
    this.yaw -= dx * sens; this.pitch += dy * sens;
    this.pitch = clamp(this.pitch, -1.2, 1.35);
  }
  cycle() { this.mode = (this.mode + 1) % 3; }
  addTrauma(a) { this.trauma = Math.min(1, this.trauma + a); }
  snap() { this.curDist = [4.2, 6.5, 2.6][this.mode]; this.trauma = 0; } // hard cut after teleport/respawn: no slingshot
  aimDir() { const d = new THREE.Vector3(); this.camera.getWorldDirection(d); return d; }
  update(dt, player) {
    const aiming = player.aiming;
    const baseD = [4.2, 6.5, 2.6][this.mode];
    const want = aiming ? 1.9 : baseD;
    const shoulder = aiming ? 0.75 : this.mode === 2 ? 0.6 : 0.45;
    const tgt = new THREE.Vector3(player.pos.x, player.pos.y + (player.crouch ? 1.15 : 1.6) - (player.swim ? 0.3 : 0), player.pos.z);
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
    const fov = aiming ? 45 : player.speed > 6 ? 72 : 65;
    this.camera.fov += (fov - this.camera.fov) * damp(dt, 6); this.camera.updateProjectionMatrix();
  }
}
