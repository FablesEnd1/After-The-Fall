// Inventory, skills, events, interactables, quests, NPCs
import * as THREE from 'three';
import { ITEMS, QUESTS, SKILLS } from './data.js';
import { Humanoid } from './character.js';
import { LOCATIONS, terrainHeight } from './worldgen.js';

// count-weighted freshness merge so stacking never refreshes or ruins food
export function mergeFresh(target, k, f) {
  if (!ITEMS[target.id].spoil) return;
  const a = target.f ?? 1, b = f ?? 1;
  target.f = (a * target.n + b * k) / (target.n + k);
}
// age every perishable stack in a container by `mins` game minutes; rotten stacks become spoiled food
export function ageContainer(slots, mins, rate = 1) {
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i]; if (!s) continue;
    const d = ITEMS[s.id]; if (!d || !d.spoil) continue;
    s.f = (s.f ?? 1) - (mins * rate) / d.spoil;
    if (s.f <= 0) slots[i] = { id: 'spoiled_food', n: s.n };
  }
}

export class Events {
  constructor() { this.h = {}; }
  on(e, f) { (this.h[e] = this.h[e] || []).push(f); }
  emit(e, ...a) { (this.h[e] || []).forEach(f => f(...a)); }
}

export class Inventory {
  constructor(game, size = 32) { this.game = game; this.slots = new Array(size).fill(null); this.selected = 0; this.equip = { head: null, body: null, legs: null, feet: null }; }
  stackOf(id) { return ITEMS[id].stack; }
  count(id) { let n = 0; for (const s of this.slots) if (s && s.id === id) n += s.n; return n; }
  has(id, n = 1) { return this.count(id) >= n; }
  hasAll(cost) { for (const k in cost) if (!this.has(k, cost[k])) return false; return true; }
  add(id, n = 1, dur, f) {
    const def = ITEMS[id]; if (!def) return n;
    if (def.spoil && f === undefined) f = 1;
    if (def.stack > 1) for (const s of this.slots) { if (n <= 0) break; if (s && s.id === id && s.n < def.stack) { const k = Math.min(n, def.stack - s.n); mergeFresh(s, k, f); s.n += k; n -= k; } }
    for (let i = 0; i < this.slots.length && n > 0; i++) {
      if (!this.slots[i]) { const k = Math.min(n, def.stack); this.slots[i] = { id, n: k }; if (def.dur) this.slots[i].dur = dur ?? def.dur; if (def.spoil) this.slots[i].f = f; n -= k; }
    }
    this.game.ui?.refresh();
    return n;
  }
  addOrDrop(id, n) {
    const left = this.add(id, n);
    if (left > 0) { this.game.dropBag(this.game.player.pos.clone(), [{ id, n: left }], 'Dropped Items'); this.game.ui.toast('Inventory full - items dropped'); }
    if (n - left > 0) this.game.ui.pickupNote(id, n - left);
    this.game.events.emit('inv');
  }
  remove(id, n = 1) {
    for (let i = this.slots.length - 1; i >= 0 && n > 0; i--) { const s = this.slots[i]; if (s && s.id === id) { const k = Math.min(n, s.n); s.n -= k; n -= k; if (s.n <= 0) this.slots[i] = null; } }
    this.game.ui?.refresh(); this.game.events.emit('inv');
    return n === 0;
  }
  removeAll(cost) { for (const k in cost) this.remove(k, cost[k]); }
  selectedItem() { return this.slots[this.selected]; }
  wear(item, amt) {
    if (!item || item.dur === undefined) return;
    item.dur -= amt;
    if (item.dur <= 0) {
      const i = this.slots.indexOf(item); if (i >= 0) this.slots[i] = null;
      this.game.ui.toast(`${ITEMS[item.id].name} broke!`); this.game.audio.play('break');
    }
    this.game.ui.refresh();
  }
  armor() { let d = 0, w = 0; for (const k in this.equip) { const it = this.equip[k]; if (it) { d += ITEMS[it.id].armor.def; w += ITEMS[it.id].armor.warm; } } return { def: d, warm: w }; }
  serialize() { return { slots: this.slots, equip: this.equip, selected: this.selected }; }
  load(d) { if (!d) return; this.slots = d.slots.map(s => s && ITEMS[s.id] ? s : null); while (this.slots.length < 32) this.slots.push(null); this.equip = d.equip || this.equip; this.selected = d.selected || 0; }
}

export class Skills {
  constructor(game) { this.game = game; this.levels = {}; this.points = 0; for (const k in SKILLS) this.levels[k] = 0; }
  lvl(k) { return this.levels[k] || 0; }
  spend(k) { if (this.points <= 0 || this.levels[k] >= 5) return false; this.levels[k]++; this.points--; this.game.ui.refresh(); this.game.audio.play('click'); return true; }
}

export class Interact {
  constructor() { this.list = new Set(); }
  add(o) { o.enabled = o.enabled ?? true; this.list.add(o); return o; }
  remove(o) { this.list.delete(o); }
  nearest(pos, fx, fz) {
    let best = null, bs = 1e9;
    for (const o of this.list) {
      if (!o.enabled) continue;
      const dx = o.x - pos.x, dz = o.z - pos.z, dy = o.y - (pos.y + 1);
      if (Math.abs(dy) > 2.2) continue;
      const d = Math.hypot(dx, dz);
      if (d > o.r) continue;
      const dot = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
      const score = d - dot * 0.8;
      if (dot > -0.2 && score < bs) { bs = score; best = o; }
    }
    return best;
  }
}

// ---------------- Quests ----------------
export class Quests {
  constructor(game) {
    this.game = game; this.done = []; this.active = null; this.progress = {};
    const ev = game.events;
    ev.on('craft', (id, n) => this.bump('craft', id, n));
    ev.on('build', (type) => this.bump('build', type, 1));
    ev.on('kill', (type) => this.bump('kill', type, 1));
    ev.on('loot', () => this.bump('loot', null, 1));
  }
  def(id) { return QUESTS.find(q => q.id === id); }
  nextFor(npc) {
    if (this.active) return null;
    const q = QUESTS.find(q => !this.done.includes(q.id));
    return q && q.giver === npc ? q : null;
  }
  nextQuest() { return QUESTS.find(q => !this.done.includes(q.id)); }
  accept(q) { this.active = q.id; this.progress = {}; this.game.ui.toast(`New quest: ${q.name}`); this.game.audio.play('quest'); this.game.ui.refresh(); }
  bump(t, key, n) {
    if (!this.active) return;
    const q = this.def(this.active);
    q.obj.forEach((o, i) => {
      if (o.t !== t) return;
      if (t === 'craft' && o.item !== key) return;
      if (t === 'build') { if (o.id && o.id !== key) return; if (o.kind && !key.startsWith(o.kind)) return; }
      if (t === 'kill' && o.type !== key) return;
      this.progress[i] = Math.min(o.n, (this.progress[i] || 0) + n);
    });
    this.game.ui.refreshQuest();
  }
  objDone(q, i) {
    const o = q.obj[i];
    if (o.t === 'have') return this.game.inv.count(o.item) >= o.n;
    if (o.t === 'visit') return !!this.progress[i];
    return (this.progress[i] || 0) >= o.n;
  }
  objText(q, i) {
    const o = q.obj[i];
    if (o.t === 'have') return `${o.label} (${Math.min(o.n, this.game.inv.count(o.item))}/${o.n})`;
    if (o.t === 'visit') return o.label;
    return `${o.label} (${this.progress[i] || 0}/${o.n})`;
  }
  complete() { const q = this.def(this.active); return q && q.obj.every((_, i) => this.objDone(q, i)); }
  turnIn() {
    const q = this.def(this.active); if (!q || !this.complete()) return false;
    q.obj.forEach(o => { if (o.t === 'have' && o.take) this.game.inv.remove(o.item, o.n); });
    this.done.push(q.id); this.active = null; this.progress = {};
    this.game.addXP(q.reward.xp);
    for (const k in q.reward.items) this.game.inv.addOrDrop(k, q.reward.items[k]);
    this.game.ui.toast(`Quest complete: ${q.name}`); this.game.audio.play('quest');
    this.game.ui.refresh();
    return true;
  }
  update() {
    if (!this.active) return;
    const q = this.def(this.active); const p = this.game.player.pos;
    q.obj.forEach((o, i) => {
      if (o.t === 'visit' && o.loc === 'tower' && !this.progress[i]) {
        const l = LOCATIONS.find(l => l.id === 'tower');
        if (Math.hypot(l.x - p.x, l.z - p.z) < 35) { this.progress[i] = 1; this.game.ui.toast('Radio Tower scouted'); this.game.ui.refreshQuest(); }
      }
    });
  }
  towerLabel() {
    if (this.done.includes('q10')) return 'Radio Console (broadcasting)';
    if (this.active === 'q10') return this.game.inv.has('signal_booster') ? 'Install Signal Booster' : 'Radio Console (needs Signal Booster)';
    return 'Radio Console (dead)';
  }
  useTower() {
    const g = this.game;
    if (this.active === 'q10' && g.inv.has('signal_booster')) {
      g.inv.remove('signal_booster', 1);
      const q = this.def('q10'); const i = q.obj.findIndex(o => o.loc === 'tower_install'); this.progress[i] = 1;
      g.player.rig.play('interact', 1);
      g.ui.cinematic(['You wire the booster into the console. The tower hums to life.', '"...this is Haven, broadcasting on all frequencies. Survivors here. Please respond..."', 'Static... then a voice: "Haven, this is Evac Command. We hear you. Hold on. We are coming."', 'The beacon atop the tower glows red. Return to Marcus.']);
      if (g.towerBeacon) g.towerBeacon.material.color.set(0xff2020);
      g.ui.refreshQuest();
    } else if (this.done.includes('q10')) g.ui.toast('The broadcast loops into the static. Help is coming.');
    else g.ui.toast('The console is dead. Parts are missing.');
  }
  serialize() { return { done: this.done, active: this.active, progress: this.progress }; }
  load(d) { if (!d) return; this.done = d.done || []; this.active = d.active; this.progress = d.progress || {}; if (this.done.includes('q10') || (this.active === 'q10' && this.progress[1])) setTimeout(() => this.game.towerBeacon?.material.color.set(0xff2020), 2000); }
}

// ---------------- NPCs ----------------
const NPC_DEFS = {
  marcus: { name: 'Marcus', title: 'Camp Leader', look: { shirt: 0x3a4a5a, pants: 0x3a3428, jacket: 0x4a3a2a, beard: true, hair: 0x5a5a5a, hat: 'cap' } },
  rosa: { name: 'Rosa', title: 'Trader', look: { shirt: 0x8a3a3a, pants: 0x2a2a3a, hair: 0x1a0a05, skin: 0xa8785a, backpack: true } },
  ellis: { name: 'Doc Ellis', title: 'Medic', look: { shirt: 0xd8d8d0, pants: 0x4a4a5a, hair: 0x8a8a8a, jacket: 0xe8e8e0 } },
};
export class NPCs {
  constructor(game) { this.game = game; this.list = []; this.made = false; }
  ensure(b) {
    if (this.made) return; this.made = true;
    for (const id in b.npcSpots) {
      const d = NPC_DEFS[id]; const [x, z] = b.npcSpots[id];
      const rig = new Humanoid(d.look);
      const y = terrainHeight(x, z);
      rig.root.position.set(x, y, z);
      this.game.scene.add(rig.root);
      const npc = { id, def: d, rig, x, y, z, yaw: Math.random() * 6 };
      npc.inter = this.game.interact.add({ x, y: y + 1, z, r: 2.5, id: 'npc_' + id, kind: 'npc', label: () => `Talk to ${d.name} (${d.title})${this.marker(id)}`, action: () => this.talk(npc) });
      this.list.push(npc);
    }
  }
  marker(id) {
    const q = this.game.quests;
    if (q.active && q.def(q.active).giver === id && q.complete()) return ' ✔';
    if (q.nextFor(id)) return ' ❗';
    return '';
  }
  talk(npc) {
    const g = this.game;
    g.player.rig.play('interact', 0.5);
    npc.rig.play('interact', 0.8);
    g.ui.openDialog(npc);
  }
  update(dt) {
    const p = this.game.player.pos;
    for (const n of this.list) {
      const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz);
      const target = d < 8 ? Math.atan2(dx, dz) : n.yaw;
      let diff = target - n.rig.root.rotation.y; while (diff > Math.PI) diff -= Math.PI * 2; while (diff < -Math.PI) diff += Math.PI * 2;
      n.rig.root.rotation.y += diff * Math.min(1, dt * 3);
      if (d < 80) n.rig.update(dt, { speed: 0, ground: true });
    }
  }
}
