// Main game orchestration: loop, survival, interaction, crafting, containers, persistence
import * as THREE from 'three';
import { ITEMS, RECIPES, LOOT, BUILDABLES, QUESTS, freshTier } from './data.js';
import { generateWorld, terrainHeight, WATER_LEVEL, LOCATIONS, locationAt, buildings, spawnPoint } from './worldgen.js';
import { World, NODE_DEFS } from './world.js';
import { Structures } from './structures.js';
import { Environment } from './env.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { Player, ThirdPersonCamera } from './player.js';
import { Enemies } from './enemies.js';
import { Building } from './building.js';
import { Vehicles } from './vehicles.js';
import { WorldEvents } from './events.js';
import { Achievements } from './achievements.js';
import { Companion } from './companion.js';
import { Settlement } from './settlement.js';
import { Dungeon } from './dungeon.js';
import { Events, Inventory, Skills, Interact, Quests, NPCs, ageContainer } from './systems.js';
import { UI } from './ui.js';
import { Post } from './post.js';
import { store } from './store.js';
import { readSave, writeSave, SAVE_KEY } from './save.js';
import { pointBlocked } from './collision.js';
import { mulberry32, hashStr, clamp } from './noise.js';
import { model } from './models.js';
import { propMat } from './world.js';

const SET_KEY = 'afterthefall_settings_v1';
const HAVEN = { x: 75, z: 250 };


export class Game {
  constructor() {
    this.settings = Object.assign({ shadows: 2048, view: 5, difficulty: 1, fogMul: 1, sens: 1, volume: 0.6, invertY: false, grass: 1, post: true, shake: 1, reduceFlash: false, showFps: false }, (() => { try { return JSON.parse(store.get(SET_KEY) || '{}'); } catch (e) { return {}; } })());
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1;
    r.outputColorSpace = THREE.SRGBColorSpace;
    document.getElementById('game').appendChild(r.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 1200);
    window.addEventListener('resize', () => { r.setSize(window.innerWidth, window.innerHeight); this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix(); });
    this.state = this.freshState();
    this.events = new Events(); this.interact = new Interact(); this.stations = [];
    this.audio = new Audio(this); this.audio.vol = this.settings.volume;
    this.fx = new FX(this);
    this.inv = new Inventory(this); this.skills = new Skills(this);
    this.quests = new Quests(this);
    this.npcs = new NPCs(this);
    this.events2 = new WorldEvents(this);
    this.achievements = new Achievements(this);
    this.ui = new UI(this);
    generateWorld();
    this.env = new Environment(this);
    try { this.post = new Post(this); } catch (e) { console.warn('post-processing unavailable', e); this.post = null; }
    r.info.autoReset = false;
    this.world = new World(this.scene, this); this.world.radius = this.settings.view;
    this.structures = new Structures(this);
    this.player = new Player(this);
    this.cam = new ThirdPersonCamera(this.camera); this.cam.shakeScale = this.settings.shake;
    this.enemies = new Enemies(this);
    this.build = new Building(this);
    this.vehicles = new Vehicles(this);
    this.companion = new Companion(this);
    this.haven = new Settlement(this);
    this.dungeon = new Dungeon(this); this.indoors = false;
    this.bags = [];
    this.craftQueue = [];
    this.xp = 0; this.level = 1;
    this.input = { keys: {}, pressed: {}, mouse: {}, mdx: 0, mdy: 0 };
    this.running = false; this.paused = true;
    this.setupInput();
    this.clock = new THREE.Clock();
    this.events.on('inv', () => this.ui.refreshQuest());
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }
  freshState() { return { time: 480, spoilAt: 480, doors: {}, containers: {}, questItems: {}, weather: 'clear', weatherUntil: 600, spawn: null, bags: [], stats: { kills: 0, crafted: 0, built: 0, days: 1 } }; }
  saveSettings() { store.set(SET_KEY, JSON.stringify(this.settings)); }
  hasSave() { return !!(store.get(SAVE_KEY) || store.get(SAVE_KEY + '.bak')); }

  // ---------------- game lifecycle ----------------
  start(load) {
    this.audio.init();
    this.enemies.clear();
    for (const b of this.bags.slice()) this.removeBag(b);
    let data = null;
    this.saveLocked = !!readSave().newer;
    if (load) {
      const r = readSave();
      if (r.error) { this.ui.toast(r.error + (r.newer ? ' It was not loaded or overwritten.' : ' Starting a new game.')); if (r.newer) this.saveLocked = true; }
      else { data = r.data; if (r.fromBackup) setTimeout(() => this.ui.toast('Main save was damaged - loaded the backup.'), 1500); }
    }
    if (data) {
      this.state = Object.assign(this.freshState(), data.state);
      this.inv.load(data.inv); this.skills.levels = Object.assign(this.skills.levels, data.skills.levels); this.skills.points = data.skills.points;
      this.xp = data.xp; this.level = data.level;
      this.quests.load(data.quests);
      this.world.depleted = data.depleted || {};
      Object.assign(this.player.stats, data.player.stats); Object.assign(this.player.status, data.player.status || {});
      this.player.setPos(data.player.x, data.player.y + 0.5, data.player.z); this.player.yaw = data.player.yaw || 0;
      this.build.load(data.pieces);
      for (const b of this.state.bags || []) this.spawnBag(b);
    } else {
      this.state = this.freshState();
      this.inv = new Inventory(this); this.skills = new Skills(this); this.xp = 0; this.level = 1;
      this.quests.done = []; this.quests.active = null; this.quests.progress = {};
      this.world.depleted = {};
      this.build.load([]);
      this.player.stats = { hp: 100, hunger: 80, thirst: 75, stamina: 100, temp: 18 };
      this.player.status = { bleed: 0, sick: 0, wellFed: 0 };
      this.inv.add('clean_water', 1); this.inv.add('canned_food', 1); this.inv.add('bandage', 1); this.inv.add('torch', 1);
      const sx = HAVEN.x - 6, sz = HAVEN.z + 4;
      this.player.setPos(sx, terrainHeight(sx, sz) + 0.3, sz); this.player.yaw = Math.PI;
    }
    this.player.setLook(this.state.look || null);
    this.player.dead = false; this.player.obj.visible = true;
    this.vehicles.restore(); this.ui.showVehicleHud(false);
    this.events2.init(); this.companion.restore(); this.haven.refreshModels();
    this.cam.yaw = this.player.yaw;
    this.world.forceLoadAround(this.player.pos.x, this.player.pos.z);
    this.player.pos.y = Math.max(this.player.pos.y, terrainHeight(this.player.pos.x, this.player.pos.z));
    this.running = true; this.paused = false;
    this.ui.onStart(!data);
    this.lockPointer();
  }
  save(silent) {
    const p = this.player;
    this.state.bags = this.bags.map(b => ({ x: b.x, y: b.y, z: b.z, items: b.items, label: b.label, id: b.id }));
    if (this.saveLocked) { if (!silent) this.ui.toast('Saving disabled: a newer save exists'); return; }
    const data = { state: this.state, inv: this.inv.serialize(), skills: { levels: this.skills.levels, points: this.skills.points }, xp: this.xp, level: this.level,
      quests: this.quests.serialize(), depleted: this.world.depleted, pieces: this.build.serialize(),
      player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, stats: p.stats, status: p.status }, savedAt: Date.now() };
    const r = writeSave(data);
    if (!silent || !r.ok) this.ui.toast(r.ok ? 'Game saved' : 'Save failed: ' + (r.error || 'storage unavailable'));
  }
  // ---------------- input ----------------
  setupInput() {
    const I = this.input;
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) || (e.ctrlKey && e.code === 'KeyS')) e.preventDefault();
      if (!I.keys[e.code]) I.pressed[e.code] = true;
      I.keys[e.code] = true;
      this.onKey(e.code, e);
    });
    window.addEventListener('keyup', (e) => { I.keys[e.code] = false; });
    window.addEventListener('blur', () => { I.keys = {}; I.mouse = {}; });
    const cv = this.renderer.domElement;
    cv.addEventListener('mousedown', (e) => {
      if (!this.running || this.paused) return;
      if (this.ui.cinematicNext) { this.ui.cinematicNext(); return; }
      if (!this.locked && !this.ui.open && !this.noLock) { this.lockPointer(); return; }
      if (this.ui.open) return;
      I.mouse[e.button] = true;
      if (e.button === 0) { if (this.build.active) this.build.place(); else this.player.primary(this.cam); }
    });
    window.addEventListener('mouseup', (e) => { I.mouse[e.button] = false; if (e.button === 0 && this.running) this.player.release(); });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockerror', () => { if (!this.noLock) { this.noLock = true; this.ui.toast('Mouse capture unavailable here - move the mouse to look around'); } });
    window.addEventListener('mousemove', (e) => {
      if (!this.locked && !(this.noLock && this.running && !this.paused && !this.ui.open)) return;
      this.cam.onMouse(e.movementX, e.movementY * (this.settings.invertY ? -1 : 1), 0.0024 * this.settings.sens);
    });
    window.addEventListener('wheel', (e) => {
      if (!this.running || this.ui.open) return;
      if (this.build.active && (I.keys.ShiftLeft)) { this.ui.cycleBuild(Math.sign(e.deltaY)); return; }
      this.inv.selected = (this.inv.selected + (e.deltaY > 0 ? 1 : -1) + 8) % 8; this.ui.refreshHotbar();
    }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === cv;
      if (!this.locked && this.running && !this.ui.open && !this.paused && !this.player.dead && !this.ui.cinematicNext) this.ui.showPause();
    });
  }
  lockPointer() { const cv = this.renderer.domElement; if (cv.requestPointerLock) { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } }
  unlockPointer() { if (document.pointerLockElement) document.exitPointerLock(); }
  onKey(code, e) {
    if (!this.running) return;
    const ui = this.ui;
    if (ui.cinematicNext) return;
    if (code === 'Escape') { if (ui.open) ui.closeAll(); else if (this.build.active) this.build.toggle(); else if (this.player.dead) {} else if (!this.paused) ui.showPause(); else ui.hidePause(); return; }
    if (this.paused || this.player.dead) return;
    if (code === 'Tab' || code === 'KeyI') { ui.togglePanel('inventory'); return; }
    if (code === 'KeyJ') { ui.togglePanel('journal'); return; }
    if (code === 'KeyM') { ui.togglePanel('map'); return; }
    if (code === 'KeyK') { ui.togglePanel('skills'); return; }
    if (code === 'KeyO') { ui.togglePanel('craft'); return; }
    if (ui.open) return;
    if (code.startsWith('Digit')) { const n = +code.slice(5); if (n >= 1 && n <= 8) { if (this.build.active) { ui.pickBuild(n - 1); } else { this.inv.selected = n - 1; ui.refreshHotbar(); } } }
    if (code === 'KeyE') { if (this.vehicles.driving) this.vehicles.exit(); else this.doInteract(); }
    if (this.vehicles.driving) return; // driving controls are polled in Vehicles.update
    if (code === 'KeyB') this.build.toggle();
    if (code === 'KeyR' && this.build.active) { this.build.rotOff += this.build.snap ? Math.PI / 2 : Math.PI / 12; }
    if (code === 'KeyG' && this.build.active) { this.build.snap = !this.build.snap; ui.toast(this.build.snap ? 'Snapping ON' : 'Free placement'); }
    if (code === 'KeyX' && this.build.active) this.build.demolish();
    if (code === 'KeyV') this.cam.cycle();
    if (code === 'KeyQ') this.player.startDodge();
    if (code === 'KeyZ') { this.player.walkToggle = !this.player.walkToggle; ui.toast(this.player.walkToggle ? 'Walk mode' : 'Run mode'); }
    if (code === 'KeyF') this.quickHeal();
    if (code === 'F5') { e.preventDefault(); this.save(); }
    if (code === 'F3') { e.preventDefault(); this.settings.showFps = !this.settings.showFps; this.saveSettings(); }
  }
  // one place for proportional juice (game-feel skill tiers). Hit-stop never stacks: the longest wins, timed in real time.
  feedback(tier, hurt = false) {
    const T = { small: [0.12, 0], medium: [0.35, 0.05], large: [0.75, 0.11] }[tier];
    this.cam.addTrauma(T[0] * (hurt ? 1 : 0.6));
    if (T[1] && !this.player.dead) this.stopT = Math.max(this.stopT || 0, T[1]);
  }
  quickHeal() {
    for (const id of ['bandage', 'herbal', 'medkit']) { const i = this.inv.slots.findIndex(s => s && s.id === id); if (i >= 0) { this.useItem(i); return; } }
    this.ui.toast('No healing items');
  }

  // ---------------- main loop ----------------
  loop() {
    requestAnimationFrame(this.loop);
    if (window.__pauseLoop) return; // test harness renders frames itself
    let dt = Math.min(this.clock.getDelta(), 0.05);
    if (!this.running) { this.idleRender(dt); return; }
    this.cam.realDt = dt;
    if (this.stopT > 0) { this.stopT -= dt; dt *= 0.05; } // hit-stop: freeze the pose briefly, keep input buffered
    const frozen = this.paused || !!this.ui.cinematicNext || (this.ui.open && this.ui.pausesGame());
    if (!frozen) this.update(dt);
    else { this.env.update(0, this.camera.position, this.player.pos); }
    this.input.pressed = {};
    this.draw(dt);
    this.ui.frame(dt);
    this.perfSample();
  }
  // frame-time overlay: read milliseconds (avg and p95), not FPS
  perfSample() {
    const now = performance.now(); const ft = now - (this._lastFrame || now); this._lastFrame = now;
    const b = this._ft || (this._ft = []); b.push(ft); if (b.length > 240) b.shift();
    const el = document.getElementById('perf');
    if (!this.settings.showFps) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
    if ((this._perfT = (this._perfT || 0) + 1) % 20) return;
    const s = b.slice().sort((x, y) => x - y), avg = b.reduce((x, y) => x + y, 0) / b.length, p95 = s[Math.floor(s.length * 0.95)];
    const i = this.renderer.info;
    el.style.display = 'block';
    el.textContent = `${avg.toFixed(1)} ms avg · ${p95.toFixed(1)} ms p95 · ${Math.round(1000 / avg)} fps\n${i.render.calls} draws · ${(i.render.triangles / 1000).toFixed(0)}k tris · ${this.world.chunks.size} chunks · ${this.enemies.list.length} creatures`;
  }
  draw(dt) {
    this.renderer.info.reset();
    if (this.post && this.settings.post) this.post.render(dt); else this.renderer.render(this.scene, this.camera);
  }
  idleRender(dt) {
    // title screen: slow orbit around Haven
    if (!this._titleInit) { this._titleInit = true; this.world.forceLoadAround(HAVEN.x, HAVEN.z); this.state.time = 1080; }
    this._ta = (this._ta || 0) + dt * 0.04;
    const r = 60, cx = HAVEN.x, cz = HAVEN.z;
    const x = cx + Math.cos(this._ta) * r, z = cz + Math.sin(this._ta) * r;
    this.camera.position.set(x, terrainHeight(x, z) + 18, z);
    this.camera.lookAt(cx, terrainHeight(cx, cz) + 3, cz);
    this.world.update(cx, cz, dt, this.state.time);
    this.env.update(dt, this.camera.position, new THREE.Vector3(cx, terrainHeight(cx, cz), cz));
    this.structures.update(dt); this.fx.update(dt);
    this.draw(dt);
  }
  update(dt) {
    const p = this.player;
    this.state.time += dt * (1 / 1) * 1.0; // 1 game minute per real second
    const day = Math.floor(this.state.time / 1440) + 1;
    if (day !== this.state.stats.days) { this.state.stats.days = day; this.ui.toast(`Day ${day}`); }
    if (this.vehicles.driving) { this.vehicles.update(dt); this.cam.vehicle = this.vehicles.driving; }
    else { this.cam.vehicle = null; p.update(dt, this.input, this.cam); this.vehicles.update(dt); }
    this.cam.update(dt, p);
    this.world.update(p.pos.x, p.pos.z, dt, this.state.time);
    this.env.update(dt, this.camera.position, p.pos);
    this.structures.update(dt);
    this.enemies.update(dt);
    this.npcs.update(dt);
    this.build.update(dt);
    this.fx.update(dt);
    this.quests.update(dt);
    this.events2.update(dt);
    this.haven.update(dt);
    this.dungeon.update(dt);
    this.achievements.update(dt);
    this.companion.update(dt);
    this.updateSurvival(dt);
    this.updateSpoilage();
    this.updateCrafting(dt);
    // prompt
    this._promptT = (this._promptT || 0) - dt;
    if (this._promptT <= 0) { this._promptT = 0.1; this.ui.setPrompt(this.currentPromptText()); }
    // safe zone
    this.safeZone = Math.hypot(p.pos.x - HAVEN.x, p.pos.z - HAVEN.z) < this.haven.safeRadius();
    // autosave
    this._saveT = (this._saveT || 0) + dt;
    if (this._saveT > 90) { this._saveT = 0; this.save(true); }
  }
  // ---------------- survival ----------------
  updateSurvival(dt) {
    const p = this.player, s = p.stats, st = p.status;
    if (p.dead) return;
    const surv = this.skills.lvl('survival');
    const mul = (1 - surv * 0.12) * (st.sick > 0 ? 1.5 : 1) * (this.companion.perk() === 'cook' ? 0.8 : 1);
    const sprint = p.speed > 6 ? 1.6 : 1;
    s.hunger = Math.max(0, s.hunger - dt * 0.045 * mul * sprint);
    s.thirst = Math.max(0, s.thirst - dt * 0.065 * mul * sprint * (s.temp > 28 ? 1.4 : 1));
    // temperature
    const amb = this.env.ambientTemp(p.pos.y);
    const warm = this.inv.armor().warm;
    let fire = 0;
    for (const f of this.structures.fires) if (Math.hypot(f.x - p.pos.x, f.z - p.pos.z) < 6) fire = 18;
    for (const pc of this.build.lights) if (pc.type === 'campfire' && Math.hypot(pc.x - p.pos.x, pc.z - p.pos.z) < 6) fire = 18;
    const sheltered = !!pointBlocked(p.pos.x, p.pos.y + 3.2, p.pos.z) || !!pointBlocked(p.pos.x, p.pos.y + 4.5, p.pos.z);
    this.sheltered = sheltered;
    const wet = (this.env.w.rain > 0.3 && !sheltered ? 7 * this.env.w.rain : 0) + (p.swim ? 10 : 0);
    const torch = this.inv.selectedItem()?.id === 'torch' ? 3 : 0;
    const target = amb + warm * 1.6 + fire + torch + (sheltered ? 5 : 0) - wet + 6;
    s.temp += (target - s.temp) * Math.min(1, dt * 0.05);
    this.feelTemp = target;
    // damage over time
    let dmg = 0;
    if (s.hunger <= 0) dmg += 0.4;
    if (s.thirst <= 0) dmg += 0.6;
    if (s.temp < 2) dmg += 0.35;
    if (st.bleed > 0) { st.bleed -= dt; dmg += 0.5; if (Math.random() < dt * 2) this.fx.burst(new THREE.Vector3(p.pos.x, p.pos.y + 1, p.pos.z), 0x8a0a0a, 2, 1); }
    if (st.sick > 0) { st.sick -= dt; dmg += 0.12; }
    if (st.wellFed > 0) st.wellFed -= dt;
    // early warnings at 25% so needs never kill without notice
    for (const [k, msg] of [['hunger', 'You are getting hungry'], ['thirst', 'You are getting thirsty']]) {
      const low = s[k] < 25; if (low && !this['_warn' + k]) this.ui.toast(msg); this['_warn' + k] = low;
    }
    const cold = s.temp < 8; if (cold && !this._warncold) this.ui.toast('You are getting cold - find fire, shelter or warmer clothes'); this._warncold = cold;
    if (dmg > 0) { s.hp -= dmg * dt; if (s.hp <= 0) this.die(st.bleed > 0 ? 'bled out' : s.hunger <= 0 ? 'starved to death' : s.thirst <= 0 ? 'died of thirst' : s.temp < 2 ? 'froze to death' : 'succumbed to illness'); }
    // torches burn out while held
    const held = this.inv.selectedItem(); if (held && held.id === 'flashlight' && held.dur > 0) { this._flT = (this._flT || 0) + dt; if (this._flT > 1) { this._flT = 0; held.dur = Math.max(0, held.dur - 1); if (held.dur === 0) this.ui.toast('Flashlight battery is dead. Use a Battery to recharge it.'); this.ui.refreshHotbar(); } }
    if (held && held.id === 'torch') { this._torchT = (this._torchT || 0) + dt; if (this._torchT > 1) { this._torchT = 0; this.inv.wear(held, 1); } }
    else if (s.hunger > 40 && s.thirst > 40 && s.temp > 5) s.hp = Math.min(p.maxHp, s.hp + dt * (st.wellFed > 0 ? 0.6 : 0.2));
  }
  updateSpoilage() {
    const st = this.state; if (st.spoilAt === undefined) st.spoilAt = st.time;
    const mins = st.time - st.spoilAt; if (mins < 5) return;
    st.spoilAt = st.time;
    ageContainer(this.inv.slots, mins);
    for (const p of this.build.pieces) if (p.data.items) ageContainer(p.data.items, mins, 0.5); // storage keeps food twice as long
    if (this.ui.open) this.ui.refresh(); else this.ui.refreshHotbar();
  }
  damagePlayer(d, source, from, attacker) {
    const p = this.player; if (p.dead) return;
    if (p.invulnerable && source !== 'fall' && source !== 'crash') { this.ui.damageNumber(p.pos.clone().setY(p.pos.y + 1.8), 'Dodged'); return; }
    // blocking melee attacks from the front; a block raised just before the hit is a parry
    if (p.blocking && from && source !== 'fall' && source !== 'crash' && !(attacker && attacker.ranged)) {
      const dx = from.x - p.pos.x, dz = from.z - p.pos.z, l = Math.hypot(dx, dz) || 1, [fx, fz] = p.forward();
      if ((dx * fx + dz * fz) / l > 0.2) {
        if (performance.now() - (p.blockStart || 0) < 260) {
          if (attacker) { attacker.stunT = 1.5; attacker.rig.play('hit', 0.4); }
          this.audio.play('metalhit'); this.feedback('medium'); this.ui.damageNumber(p.pos.clone().setY(p.pos.y + 1.8), 'Parry!', true); this.addXP(2); this.events.emit('parry');
          return;
        }
        p.stats.stamina -= 6 + d * 0.6; this.audio.play('metalhit', { vol: 0.6 });
        if (p.stats.stamina <= 0) { p.stats.stamina = 0; p.guardBroken = 1.2; p.blocking = false; this.ui.toast('Guard broken!'); }
        else { d *= 0.25; if (attacker) { attacker.pos.x -= fx * 0.4; attacker.pos.z -= fz * 0.4; } }
      }
    }
    if (this.vehicles.driving && source !== 'crash') { this.vehicles.damageCurrent(d * 0.5); d *= 0.3; }
    const def = this.inv.armor().def;
    const dmg = d * (1 - def / (def + 30)) * this.settings.difficulty;
    p.stats.hp -= dmg;
    p.rig.play('hit', 0.3);
    this.feedback(dmg > 18 ? 'large' : 'medium', true);
    this.audio.play('hurt');
    this.ui.hurtFlash(Math.min(1, dmg / 20));
    if ((source === 'infected' || source === 'runner' || source === 'brute' || source === 'wolf') && Math.random() < 0.18) { p.status.bleed = 25; this.ui.toast('You are bleeding! Use a bandage (F)'); }
    if ((source === 'infected' || source === 'runner') && Math.random() < 0.06) { p.status.sick = 120; this.ui.toast('You feel feverish... (sick)'); }
    for (const it of Object.values(this.inv.equip)) if (it && it.dur !== undefined) it.dur -= 1;
    if (p.stats.hp <= 0) this.die(source === 'fall' ? 'fell to your death' : `were killed by ${{ infected: 'the infected', runner: 'a runner', brute: 'a brute', wolf: 'a wolf', boar: 'a wild boar', bandit: 'a raider', crash: 'a car crash' }[source] || source}`);
  }
  die(reason) {
    const p = this.player; if (p.dead) return;
    p.dead = true; p.stats.hp = 0;
    const items = this.inv.slots.filter(Boolean).map(s => ({ ...s }));
    for (const k in this.inv.equip) if (this.inv.equip[k]) { items.push(this.inv.equip[k]); this.inv.equip[k] = null; }
    this.inv.slots.fill(null);
    if (this.vehicles.driving) { const e = this.vehicles.driving; this.vehicles.driving = null; e.speed = 0; this.vehicles.park(e); this.audio.engine(false); this.ui.showVehicleHud(false); p.obj.visible = true; }
    if (items.length) this.dropBag(p.pos.clone(), items, 'Your Lost Backpack', true);
    this.unlockPointer();
    this.build.active = false; this.ui.hideBuildMenu(); this.build.clearPreview();
    setTimeout(() => this.ui.showDeath(reason), 1600);
  }
  respawn() {
    const p = this.player;
    let sp = this.state.spawn && this.build.pieces.find(x => x.id === this.state.spawn);
    const x = sp ? sp.x + 1.4 : HAVEN.x - 6, z = sp ? sp.z : HAVEN.z + 4;
    p.setPos(x, Math.max(terrainHeight(x, z), sp ? sp.y : 0) + 0.3, z);
    p.dead = false; p.stats.hp = 60; p.stats.hunger = Math.max(p.stats.hunger, 50); p.stats.thirst = Math.max(p.stats.thirst, 50); p.stats.temp = 18; p.stats.stamina = 100;
    p.status = { bleed: 0, sick: 0, wellFed: 0 };
    this.inv.add('torch', 1);
    this.enemies.clear();
    this.world.forceLoadAround(x, z);
    this.ui.hideDeath(); this.lockPointer();
  }
  addXP(n) {
    this.xp += n;
    let need = this.xpNeed();
    while (this.xp >= need) { this.xp -= need; this.level++; this.skills.points++; need = this.xpNeed(); this.ui.levelUp(this.level); this.audio.play('levelup'); }
    this.ui.refreshXP();
  }
  xpNeed() { return Math.round(100 * Math.pow(this.level, 1.35)); }

  // ---------------- interaction ----------------
  currentPromptText() {
    const p = this.player; if (p.dead) return '';
    if (this.build.active) return '';
    if (this.vehicles.driving) return '[E] Exit vehicle';
    const [fx, fz] = p.forward();
    const it = this.interact.nearest(p.pos, fx, fz);
    if (it) return `[E] ${typeof it.label === 'function' ? it.label() : it.label}`;
    const node = this.world.nearestNode(p.pos.x + fx * 0.8, p.pos.z + fz * 0.8, 1.6, n => !!n.def.pick);
    if (node) return `[E] ${node.def.label}`;
    const hn = this.world.nearestNode(p.pos.x + fx * 1.0, p.pos.z + fz * 1.0, 1.8, n => !n.def.pick);
    if (hn) { const k = hn.def.kind; return `[LMB] ${k === 'tree' ? 'Chop tree' : k === 'rock' ? 'Mine rock' : k === 'ore' ? 'Mine iron ore' : 'Salvage scrap'}  ${Math.max(0, Math.ceil(hn.hp / hn.maxHp * 100))}%`; }
    if (this.waterNearby()) return this.inv.has('empty_bottle') ? '[E] Fill bottle with water' : '[E] Drink water';
    return '';
  }
  waterNearby() {
    const p = this.player; const [fx, fz] = p.forward();
    if (p.swim) return true;
    for (const d of [0.8, 1.6, 2.4]) { const x = p.pos.x + fx * d, z = p.pos.z + fz * d; if (terrainHeight(x, z) < WATER_LEVEL - 0.15 && p.pos.y < WATER_LEVEL + 1.5) return true; }
    return false;
  }
  doInteract() {
    const p = this.player; if (p.dead || p.gatherJob) return;
    const [fx, fz] = p.forward();
    const it = this.interact.nearest(p.pos, fx, fz);
    if (it) { if (it.kind !== 'npc') p.rig.play('interact', 0.5); it.action(); return; }
    const node = this.world.nearestNode(p.pos.x + fx * 0.8, p.pos.z + fz * 0.8, 1.6, n => !!n.def.pick);
    if (node) {
      p.rig.play('gather', 1.0);
      p.gatherJob = { t: 1.0, total: 1.0, done: () => this.pick(node) };
      return;
    }
    if (this.waterNearby()) {
      p.rig.play('gather', 0.8);
      if (this.inv.has('empty_bottle')) { const n = this.inv.count('empty_bottle'); this.inv.remove('empty_bottle', n); this.inv.addOrDrop('dirty_water', n); this.audio.play('drink'); }
      else { p.stats.thirst = Math.min(100, p.stats.thirst + 15); this.audio.play('drink'); if (Math.random() < 0.2) { p.status.sick = 90; this.ui.toast('The water tasted foul... you feel sick'); } else this.ui.toast('You drink from the water (+15 thirst)'); }
    }
  }
  pick(node) {
    if (this.world.isDepleted(node.id)) return;
    const rng = Math.random;
    const bonus = this.skills.lvl('gatherer') * 0.2;
    for (const k in node.def.pick) {
      const [a, b] = node.def.pick[k]; let n = a + Math.floor(rng() * (b - a + 1));
      if (n > 0 && rng() < bonus) n++;
      if (n > 0) this.inv.addOrDrop(k, n);
    }
    this.audio.play('pickup'); this.addXP(2);
    this.world.depleteNode(node, this.state.time);
  }
  harvest(node, item, def, mult = 1) {
    const kind = node.def.kind;
    const power = def?.tool ? (kind === 'tree' ? def.tool.wood : kind === 'scrap' ? Math.max(def.tool.wood || 0, def.tool.stone || 0, 0.6) : def.tool.stone) ?? 0.2 : (kind === 'tree' ? 0.35 : kind === 'scrap' ? 0.4 : 0.2);
    if (kind === 'ore' && power < 1.5) { this.ui.toast('You need a pickaxe to mine ore'); this.audio.play('stone'); return; }
    const p = new THREE.Vector3(node.x, node.y + (kind === 'tree' ? 1.2 : 0.6), node.z);
    this.audio.play(kind === 'tree' ? 'chop' : kind === 'scrap' ? 'metalhit' : 'stone', { pos: p });
    this.fx.burst(p, kind === 'tree' ? 0x8a6a40 : kind === 'scrap' ? 0x8a5a3a : 0x9a9890, 7, 2.5);
    node.hp -= 22 * Math.max(0.3, power) * mult;
    // yields per hit
    const bonus = this.skills.lvl('gatherer') * 0.2;
    let n = Math.floor(power * 1.1 + Math.random() * 0.8);
    if (power < 1 && Math.random() < power + 0.2) n = Math.max(n, 1);
    if (n > 0 && Math.random() < bonus) n++;
    const y = node.def.yield;
    if (n > 0) { this.inv.addOrDrop(y, n); this.addXP(1); }
    if (kind === 'ore' && Math.random() < 0.5) this.inv.addOrDrop('stone', 1);
    if (kind === 'scrap' && Math.random() < 0.25) this.inv.addOrDrop('metal', 1);
    if (kind === 'tree' && Math.random() < 0.15) this.inv.addOrDrop('fiber', 1);
    if (item) this.inv.wear(item, 1);
    if (node.hp <= 0) {
      this.events.emit('harvest', kind);
      if (kind === 'tree') { this.fx.fallTree(node); this.inv.addOrDrop('wood', 3 + Math.floor(power * 2)); }
      else { this.fx.dust(p, 12); if (kind === 'rock') this.inv.addOrDrop('stone', 3); if (kind === 'ore') this.inv.addOrDrop('iron_ore', 2); }
      this.addXP(5);
      this.world.depleteNode(node, this.state.time);
    }
  }
  // ---------------- items ----------------
  useItem(i, from = this.inv.slots) {
    const s = from[i]; if (!s) return;
    const d = ITEMS[s.id]; const p = this.player;
    if (d.type === 'food') {
      const f = d.food; const tier = freshTier(s.f);
      const hm = tier === 'fresh' ? 1 : tier === 'stale' ? 2 / 3 : 0.5, hp = tier === 'fresh' ? 1 : tier === 'stale' ? 1 / 3 : 0;
      p.stats.hunger = clamp(p.stats.hunger + (f.hunger || 0) * hm, 0, 100);
      p.stats.thirst = clamp(p.stats.thirst + (f.thirst || 0), 0, 100);
      if (f.health) p.stats.hp = Math.min(p.maxHp, p.stats.hp + f.health * hp);
      if (tier !== 'fresh') this.ui.toast(tier === 'stale' ? 'That was stale (2/3 food value)' : 'That was spoiled (half food value)');
      if (((f.sick || 0) + (tier === 'spoiled' ? 0.3 : 0)) > Math.random()) { p.status.sick = 90; this.ui.toast('Your stomach turns... you feel sick'); }
      if (d.wellFed) { p.status.wellFed = 300; this.ui.toast('Well Fed: faster healing'); }
      this.consume(from, i); if (d.returns) this.inv.addOrDrop(d.returns, 1);
      p.rig.play('eat', 1.0); this.audio.play(f.thirst > f.hunger || !f.hunger ? 'drink' : 'eat');
    } else if (d.type === 'medical') {
      const m = d.med;
      if (m.health) p.stats.hp = Math.min(p.maxHp, p.stats.hp + m.health);
      if (m.bleed) p.status.bleed = 0;
      if (m.cure) p.status.sick = 0;
      this.consume(from, i); p.rig.play('eat', 0.8); this.audio.play('pickup');
      this.ui.toast(`Used ${d.name}`);
    } else if (d.type === 'armor') {
      const slot = d.armor.slot; const old = this.inv.equip[slot];
      this.inv.equip[slot] = s; from[i] = old || null;
      if (slot === 'head') p.rig.setHat(s.id === 'beanie' ? 'beanie' : s.id === 'hard_hat' ? 'hard_hat' : s.id === 'mil_helmet' ? 'mil_helmet' : null);
      this.updateClothing(); this.audio.play('pickup');
    } else if (s.id === 'battery') {
      const fl = this.inv.slots.find(x => x && x.id === 'flashlight' && x.dur < ITEMS.flashlight.dur);
      if (!fl) { this.ui.toast('No flashlight needs charging'); return; }
      fl.dur = ITEMS.flashlight.dur; this.consume(from, i); this.audio.play('click'); this.ui.toast('Flashlight recharged');
    } else if (d.type === 'blueprint') {
      this.state.unlocks = this.state.unlocks || {};
      if (this.state.unlocks[d.unlock]) { this.ui.toast('You already know this recipe'); return; }
      this.state.unlocks[d.unlock] = true; this.consume(from, i);
      this.ui.toast(`Learned recipe: ${ITEMS[d.unlock].name}`); this.audio.play('quest'); this.addXP(25);
    } else if (d.type === 'tool' || d.type === 'weapon') {
      if (from === this.inv.slots && i >= 8) { // move to hotbar
        const free = this.inv.slots.findIndex((x, k) => k < 8 && !x);
        const t = free >= 0 ? free : this.inv.selected;
        const tmp = this.inv.slots[t]; this.inv.slots[t] = s; this.inv.slots[i] = tmp; this.inv.selected = t;
      } else if (from === this.inv.slots) this.inv.selected = i;
    }
    this.ui.refresh();
  }
  consume(from, i) { from[i].n--; if (from[i].n <= 0) from[i] = null; this.events.emit('inv'); }
  unequip(slot) {
    const it = this.inv.equip[slot]; if (!it) return;
    const free = this.inv.slots.findIndex(s => !s); if (free < 0) { this.ui.toast('Inventory full'); return; }
    this.inv.slots[free] = it; this.inv.equip[slot] = null;
    if (slot === 'head') this.player.rig.setHat(null);
    this.updateClothing(); this.ui.refresh();
  }
  updateClothing() {
    const e = this.inv.equip, rig = this.player.rig, L = this.state.look || {};
    rig.mats.shirt.color.set(e.body ? (e.body.id === 'hide_jacket' ? 0x7a5a3a : e.body.id === 'kevlar' ? 0x3a4030 : 0x7a7a6a) : (L.jacket ?? 0x5a5236));
    rig.mats.pants.color.set(e.legs ? (e.legs.id === 'hide_pants' ? 0x6a4a2a : 0x5a5a5a) : (L.pants ?? 0x3a4250));
    rig.mats.shoes.color.set(e.feet ? (e.feet.id === 'combat_boots' ? 0x1a1a10 : 0x5a3a20) : 0x2a2018);
  }
  drinkClean(n) { this.player.stats.thirst = Math.min(100, this.player.stats.thirst + n); this.audio.play('drink'); }
  // ---------------- crafting ----------------
  nearStation(type) {
    if (!type) return true;
    const p = this.player.pos;
    return this.stations.some(s => s.type === type && Math.hypot(s.x - p.x, s.z - p.z) < 5 && Math.abs((s.y ?? p.y) - p.y) < 3);
  }
  recipeStatus(r) {
    if (r.unlock && !(this.state.unlocks || {})[r.unlock]) return { ok: false, why: 'Requires blueprint', hidden: true };
    if (r.skill && this.skills.lvl(r.skill[0]) < r.skill[1]) return { ok: false, why: `Requires ${r.skill[0]} ${r.skill[1]}` };
    if (!this.nearStation(r.station)) return { ok: false, why: `Requires ${BUILDABLES[r.station].name} nearby` };
    if (!this.inv.hasAll(r.in)) return { ok: false, why: 'Missing materials' };
    return { ok: true };
  }
  craft(r, times = 1) {
    for (let k = 0; k < times; k++) {
      const st = this.recipeStatus(r);
      if (!st.ok) { if (k === 0) this.ui.toast(st.why); break; }
      this.inv.removeAll(r.in);
      const speed = 1 + this.skills.lvl('craftsman') * 0.15;
      this.craftQueue.push({ r, t: r.time / speed, total: r.time / speed });
    }
    this.audio.play('click'); this.ui.refresh();
  }
  updateCrafting(dt) {
    if (!this.craftQueue.length) return;
    const j = this.craftQueue[0];
    j.t -= dt;
    if (j.t <= 0) {
      this.craftQueue.shift();
      const qty = j.r.qty || 1;
      this.inv.addOrDrop(j.r.out, qty);
      this.audio.play('craft');
      this.addXP(2 + Math.round(j.r.time));
      this.state.stats.crafted++;
      this.events.emit('craft', j.r.out, qty);
    }
    this.ui.refreshCraftQueue();
  }
  // ---------------- containers & bags ----------------
  rollLoot(table, seed, n) {
    const rng = mulberry32(seed); const T = LOOT[table]; const total = T.reduce((a, b) => a + b[1], 0);
    const items = [];
    for (let k = 0; k < n; k++) {
      let r = rng() * total;
      for (const [id, w, a, b] of T) { r -= w; if (r <= 0) { const q = a + Math.floor(rng() * (b - a + 1)); const ex = items.find(x => x.id === id && ITEMS[id].stack > 1); if (ex) ex.n += q; else items.push({ id, n: q, ...(ITEMS[id].dur ? { dur: ITEMS[id].dur } : {}) }); break; } }
    }
    return items;
  }
  getContainer(id, table, quest) {
    let c = this.state.containers[id];
    if (!c || (c.refill && this.state.time > c.refill && c.items.every(x => !x))) {
      const seed = hashStr(id) + Math.floor(this.state.time / 4320) * 7919;
      const n = table === 'airdrop' ? 5 + (seed % 3) : table === 'military' || table === 'raiders' ? 3 + (seed % 3) : 1 + (seed % 3);
      const items = table ? this.rollLoot(table, seed, n) : [];
      if (quest && !this.state.questItems[quest]) items.unshift({ id: quest, n: 1 });
      const slots = new Array(12).fill(null); items.slice(0, 12).forEach((it, i) => slots[i] = it);
      c = this.state.containers[id] = { items: slots, refill: this.state.time + 4320, opened: false };
    }
    return c;
  }
  containerEmpty(id) { const c = this.state.containers[id]; return c && c.opened && c.items.every(x => !x) && !(c.refill && this.state.time > c.refill); }
  openContainer(id, table, label, quest) {
    const c = this.getContainer(id, table, quest);
    if (!c.opened) { c.opened = true; this.events.emit('loot'); this.addXP(3); }
    this.ui.openStorage(c.items, label, (taken) => { if (quest && taken === quest) this.state.questItems[quest] = true; });
  }
  dropBag(pos, items, label, important = false) {
    const b = { x: pos.x, y: pos.y, z: pos.z, items: items.slice(), label, id: 'bag' + Date.now() + Math.random().toString(36).slice(2, 6), important };
    while (b.items.length < 12) b.items.push(null);
    this.spawnBag(b);
    return b;
  }
  spawnBag(b) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: b.important ? 0xb08a30 : 0x6a5a3a, roughness: 0.9, flatShading: true }));
    m.scale.set(1, 0.7, 1); m.position.set(b.x, b.y + 0.18, b.z); m.castShadow = true;
    this.scene.add(m); b.mesh = m;
    b.inter = this.interact.add({ x: b.x, y: b.y + 0.4, z: b.z, r: 1.8, id: b.id, kind: 'bag', label: () => b.label, action: () => this.ui.openStorage(b.items, b.label, null, () => { if (b.items.every(x => !x)) this.removeBag(b); }) });
    this.bags.push(b);
    if (this.bags.length > 60) this.removeBag(this.bags.find(x => !x.important) || this.bags[0]);
  }
  removeBag(b) { this.scene.remove(b.mesh); this.interact.remove(b.inter); const i = this.bags.indexOf(b); if (i >= 0) this.bags.splice(i, 1); }
  // ---------------- sleep ----------------
  sleep(bed) {
    this.state.spawn = bed.id;
    if (this.enemies.countNear(this.player.pos, 25) > 0) { this.ui.toast('Respawn point set. You cannot sleep with enemies nearby!'); return; }
    const h = this.env.hour();
    if (h > 6 && h < 19) { this.ui.toast('Respawn point set. You can only sleep in the evening or at night.'); return; }
    const until = h >= 19 ? (24 - h + 6.5) * 60 : (6.5 - h) * 60;
    this.ui.fadeSleep(() => {
      this.state.time += until;
      const p = this.player.stats; const hrs = until / 60;
      p.hunger = Math.max(5, p.hunger - hrs * 2.5); p.thirst = Math.max(5, p.thirst - hrs * 3.5); p.hp = Math.min(this.player.maxHp, p.hp + hrs * 6); p.stamina = this.player.maxStamina;
      this.enemies.clear();
      this.save(true);
      this.ui.toast(`You slept ${hrs.toFixed(1)} hours. Day ${this.env.dayNumber()}. Game saved.`);
    });
  }
  readNote(n) {
    this.state.notes = this.state.notes || {};
    const fresh = !this.state.notes[n.id];
    this.state.notes[n.id] = 1;
    if (fresh) { this.addXP(15); this.audio.play('pickup'); }
    this.ui.showNote(n, fresh);
  }
  // all compass/map markers: quest target plus dynamic events
  markers() {
    const out = []; const q = this.questTarget();
    if (q) out.push({ ...q, color: '#ff5a4a', quest: true });
    return out.concat(this.events2.markers());
  }
  questTarget() {
    const q = this.quests;
    const giverPos = (id) => { const n = this.npcs.list.find(n => n.id === id); return n ? { x: n.x, z: n.z, label: n.def.name } : { x: HAVEN.x, z: HAVEN.z, label: 'Haven' }; };
    if (!q.active) { const nq = q.nextQuest(); return nq ? giverPos(nq.giver) : null; }
    const d = q.def(q.active);
    if (q.complete()) return giverPos(d.giver);
    const loc = (id) => { const l = LOCATIONS.find(l => l.id === id); return { x: l.x, z: l.z, label: l.name }; };
    switch (d.id) {
      case 'q4': return loc('millbrook');
      case 'q7': return loc('ashford');
      case 'q8': return this.inv.has('radio_manual') ? loc('tower') : loc('pinecrest');
      case 'q9': return this.inv.has('transmitter_parts') ? null : loc('checkpoint');
      case 'q10': return this.inv.has('signal_booster') ? loc('tower') : null;
    }
    return null;
  }
}
