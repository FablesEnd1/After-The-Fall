// DOM user interface: HUD, inventory, crafting, skills, journal, map, storage, dialogs, menus.
// Visual language: dark field-kit panels, amber accents, drawn SVG icons (see icons.js) and condensed headings.
import * as THREE from 'three';
import { ITEMS, RECIPES, BUILDABLES, SKILLS, QUESTS, TRADES, SELLS, NOTES, SURVIVORS, PERK_TRADES, freshTier } from './data.js';
import { terrainHeight, WATER_LEVEL, roads, LOCATIONS, locationAt, buildings, WORLD_HALF, CHUNK } from './worldgen.js';
import { store } from './store.js';
import { saveSummary } from './save.js';
import { mergeFresh } from './systems.js';
import { iconSVG, buildIconSVG, UI_ICONS } from './icons.js';
import { PROJECTS, DONATE, CAT_NAME, TIERS } from './settlement.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BUILD_ORDER = Object.keys(BUILDABLES);
const ico = (id) => iconSVG(id);
const STATION_NAMES = { campfire: 'Campfire', workbench: 'Workbench', forge: 'Forge', advbench: 'Adv. Workbench' };
const NPC_COLORS = { marcus: '#7a8aa0', rosa: '#b0605a', ellis: '#8ab0a0' };
const GIVER = { marcus: 'Marcus', rosa: 'Rosa', ellis: 'Doc Ellis' };

export class UI {
  constructor(game) {
    this.game = game; this.open = null; this.tab = 'inventory'; this.selSlot = null; this.drag = null; this.buildCat = 'Structure'; this.journalTab = 'quests';
    this.toasts = $('#toasts'); this.dmgLayer = $('#dmg');
    for (const k of ['health', 'food', 'water', 'temp']) document.querySelectorAll(`[data-ui-ico="${k}"]`).forEach(e => e.innerHTML = UI_ICONS[k]);
    this.bindMenus();
    window.addEventListener('mouseup', () => { setTimeout(() => { this.drag = null; document.body.classList.remove('dragging'); }, 0); });
  }
  get g() { return this.game; }
  // ---------- menus ----------
  bindMenus() {
    $('#btn-new').onclick = () => { const b = $('#btn-new'); if (this.g.hasSave() && !b.dataset.sure) { b.dataset.sure = 1; b.innerHTML = 'Overwrite save? <small>click again</small>'; return; } $('#title').classList.add('hidden'); this.g.start(false); };
    $('#btn-continue').onclick = () => { $('#title').classList.add('hidden'); this.g.start(true); };
    $('#btn-controls').onclick = () => $('#controls').classList.remove('hidden');
    $('#btn-settings').onclick = () => this.showSettings();
    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).classList.add('hidden'));
    $('#p-resume').onclick = () => this.hidePause();
    $('#p-save').onclick = () => { this.g.save(); };
    $('#p-settings').onclick = () => this.showSettings();
    $('#p-controls').onclick = () => $('#controls').classList.remove('hidden');
    $('#p-quit').onclick = () => { this.g.save(true); location.reload(); };
    $('#d-respawn').onclick = () => this.g.respawn();
    if (!this.g.hasSave()) $('#btn-continue').disabled = true;
    else { const s = saveSummary(); if (s) $('#btn-continue').innerHTML = `Continue <small>Day ${s.day} · Level ${s.level}</small>`; }
    document.querySelectorAll('#panel .tabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.tab; this.g.audio.play('click'); this.renderPanel(); });
    document.querySelectorAll('.win .x').forEach(b => b.onclick = () => this.closeAll());
    $('#veil').onclick = () => this.closeAll();
  }
  showSettings() {
    const s = this.g.settings; const box = $('#settings .body');
    const row = (label, ctl) => `<label><span>${label}</span>${ctl}</label>`;
    box.innerHTML = `<h4>Graphics</h4>` +
      row('Render distance', '<select id="s-view"><option value="3">Low</option><option value="4">Medium</option><option value="5">High</option><option value="6">Ultra</option></select>') +
      row('Shadow quality', '<select id="s-shadow"><option value="1024">Low</option><option value="2048">High</option><option value="4096">Ultra</option></select>') +
      row('Grass density', '<select id="s-grass"><option value="0">Off</option><option value="0.4">Low</option><option value="0.7">Medium</option><option value="1">High</option></select>') +
      row('Bloom & colour grading', '<input id="s-post" type="checkbox">') +
      `<h4>Gameplay</h4>` +
      row('Difficulty', '<select id="s-diff"><option value="0.6">Easy</option><option value="1">Normal</option><option value="1.5">Hard</option></select>') +
      row('Mouse sensitivity', '<input id="s-sens" type="range" min="0.3" max="2.5" step="0.1">') + row('Invert Y', '<input id="s-inv" type="checkbox">') +
      `<h4>Audio & accessibility</h4>` +
      row('Volume', '<input id="s-vol" type="range" min="0" max="1" step="0.05">') + row('Camera shake', '<input id="s-shake" type="range" min="0" max="1" step="0.1">') +
      row('Reduce flashing', '<input id="s-flash" type="checkbox">') + row('Frame-time overlay (F3)', '<input id="s-fps" type="checkbox">') +
      `<p class="hint">Shadow quality applies after a reload.</p>`;
    $('#s-view').value = s.view; $('#s-grass').value = s.grass ?? 1; $('#s-post').checked = s.post !== false; $('#s-shadow').value = s.shadows; $('#s-diff').value = s.difficulty; $('#s-sens').value = s.sens; $('#s-inv').checked = s.invertY; $('#s-vol').value = s.volume; $('#s-shake').value = s.shake; $('#s-flash').checked = s.reduceFlash; $('#s-fps').checked = s.showFps;
    const save = () => { s.post = $('#s-post').checked; const gOld = s.grass; s.grass = +$('#s-grass').value; s.view = +$('#s-view').value; if (gOld !== s.grass) this.g.world.rebuildVegetation(); s.shadows = +$('#s-shadow').value; s.difficulty = +$('#s-diff').value; s.sens = +$('#s-sens').value; s.invertY = $('#s-inv').checked; s.volume = +$('#s-vol').value; s.shake = +$('#s-shake').value; s.reduceFlash = $('#s-flash').checked; s.showFps = $('#s-fps').checked; this.g.cam.shakeScale = s.shake; this.g.audio.setVolume(s.volume); this.g.world.radius = s.view; this.g.world.center = { cx: 1e9, cz: 1e9 }; this.g.saveSettings(); };
    box.querySelectorAll('select,input').forEach(i => i.onchange = save);
    $('#settings').classList.remove('hidden');
  }
  onStart(isNew) {
    $('#hud').classList.remove('hidden');
    this.refresh();
    if (isNew) setTimeout(() => this.openCreator(() => this.cinematic(['Six months after the Fall.', 'The cities burned. The infected took the rest.', 'You wake up near Haven, a small survivor camp in the hills.', 'Find Marcus, the camp leader. He will know what to do.'], () => this.toast('Talk to Marcus at the campfire', 'E'))), 300);
  }
  showPause() { if (!this.g.running || this.g.player.dead) return; this.g.paused = true; $('#pause').classList.remove('hidden'); }
  hidePause() { $('#pause').classList.add('hidden'); this.g.paused = false; this.g.lockPointer(); }
  showDeath(reason) { $('#death .reason').textContent = `You ${reason}. Your belongings were left where you fell.`; $('#death').classList.remove('hidden'); }
  hideDeath() { $('#death').classList.add('hidden'); }
  pausesGame() { return false; }
  setVeil(on) { $('#veil').classList.toggle('on', on); }
  closeAll() {
    if (this.open === 'storage' && this.storageClose) this.storageClose();
    this.storageClose = null;
    ['#panel', '#storage', '#dialog'].forEach(s => $(s).classList.add('hidden')); $('#dialog').classList.remove('creator');
    this.open = null; this.selSlot = null; this.setVeil(false);
    $('#tooltip').classList.add('hidden');
    if (!this.g.paused) this.g.lockPointer();
  }
  showWin(sel, kind) { if (this.open) this.closeAll(); this.open = kind; $(sel).classList.remove('hidden'); this.setVeil(true); this.g.unlockPointer(); }
  togglePanel(tab) { if (this.open === 'panel' && this.tab === tab) { this.closeAll(); return; } this.openPanel(tab); }
  openPanel(tab) { if (this.open !== 'panel') this.showWin('#panel', 'panel'); this.tab = tab; this.renderPanel(); }
  // ---------- HUD ----------
  frame(dt) {
    if (!this.g.running) return;
    const p = this.g.player, s = p.stats;
    const set = (id, v, max = 100) => { const e = document.getElementById(id); e.style.width = Math.max(0, Math.min(100, v / max * 100)) + '%'; };
    set('b-hp', s.hp, p.maxHp); set('b-food', s.hunger); set('b-water', s.thirst); set('b-stam', s.stamina, p.maxStamina);
    // health "lag" bar trails behind damage
    this._hpLag = Math.max(s.hp, (this._hpLag ?? s.hp) - dt * 18); set('b-hp-lag', this._hpLag, p.maxHp);
    $('#v-hp').textContent = Math.ceil(Math.max(0, s.hp));
    $('#vitals .food').classList.toggle('low', s.hunger < 25); $('#vitals .water').classList.toggle('low', s.thirst < 25); $('#vitals .hp').classList.toggle('low', s.hp < p.maxHp * 0.3);
    const stam = $('#stam'); const full = s.stamina >= p.maxStamina - 0.5; stam.classList.toggle('show', !full || p.exhausted); stam.classList.toggle('ex', !!p.exhausted);
    const t = s.temp; $('#v-temp').textContent = `${t.toFixed(0)}°`; $('#temp').className = 'chip temp ' + (t < 5 ? 'cold' : t < 12 ? 'cool' : t > 30 ? 'hot' : '');
    const st = [];
    const chip = (cls, txt) => st.push(`<span class="${cls}">${txt}</span>`);
    if (p.status.bleed > 0) chip('bad', 'Bleeding'); if (p.status.sick > 0) chip('bad', 'Sick'); if (p.status.wellFed > 0) chip('good', 'Well fed');
    if (s.temp < 5) chip('bad', 'Freezing'); if (s.hunger < 15) chip('bad', 'Starving'); if (s.thirst < 15) chip('bad', 'Dehydrated');
    if (this.g.safeZone) chip('good', 'Safe zone'); if (this.g.sheltered) chip('', 'Sheltered');
    if (p.crouch) chip('', 'Crouched'); if (p.walkToggle) chip('', 'Walking'); if (p.blocking) chip('', 'Blocking');
    const sh = st.join(''); if (sh !== this._lastSt) { $('#status').innerHTML = sh; this._lastSt = sh; }
    // clock & weather
    const env = this.g.env, h = env.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const w = this.g.state.weather, wk = w === 'clear' ? (env.isNight() ? 'moon' : 'sun') : w === 'cloudy' ? 'cloud' : w;
    if (wk !== this._wk) { this._wk = wk; $('#wico').innerHTML = UI_ICONS[wk] || ''; }
    const ct = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; if (ct !== this._ct) { this._ct = ct; $('#clock').innerHTML = `<b>${ct}</b><span>Day ${env.dayNumber()} · ${env.seasonName()}</span>`; }
    const loc = locationAt(p.pos.x, p.pos.z);
    const ln = loc ? loc.name : 'Wilderness';
    if (ln !== this._loc) { this._loc = ln; $('#location').textContent = ln; if (loc) this.banner(loc.name, loc.safe ? 'Safe zone' : ['', 'Low danger', 'Moderate danger', 'High danger', 'Extreme danger'][loc.danger || 0]); }
    this.compass();
    for (let i = this.dmgNums?.length - 1; i >= 0; i--) {
      const d = this.dmgNums[i]; d.t += dt; d.pos.y += dt * 0.8;
      const v = d.pos.clone().project(this.g.camera);
      if (v.z > 1 || d.t > 1) { d.e.remove(); this.dmgNums.splice(i, 1); continue; }
      d.e.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px) scale(${1 + Math.max(0, 0.3 - d.t)})`; d.e.style.opacity = 1 - d.t * d.t;
    }
    $('#crosshair').className = p.scoped ? 'scoped' : p.aiming ? 'aim' : this.g.build.active ? 'build' : p.charge && p.charge.t > 0.35 ? 'charged' : '';
    $('#scope').classList.toggle('on', !!p.scoped);
    if (this.open === 'panel' && this.tab === 'map') this.drawMapDynamic();
  }
  compass() {
    const yaw = this.g.cam.yaw;
    const heading = ((Math.atan2(-Math.sin(yaw), Math.cos(yaw)) * 180 / Math.PI) + 180 + 360) % 360;
    const c = $('#compass .strip'), W = 460, PX = 3.2;
    if (!c.dataset.init) {
      let hh = ''; for (let i = -360; i <= 720; i += 5) { const a = (i + 360) % 360; const lab = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[a]; hh += `<span style="left:${(i + 360) * PX}px" class="${lab ? (lab.length === 1 ? 'lab big' : 'lab') : a % 15 ? 'tk' : 'tk m'}">${lab || ''}</span>`; }
      c.innerHTML = hh; c.dataset.init = 1;
    }
    c.style.transform = `translateX(${-((heading + 360) * PX) + W / 2}px)`;
    const marks = this.g.markers(), box = $('#compass .marks'), p = this.g.player.pos;
    let hh = '', nearest = null;
    for (const m of marks) {
      const bearing = (Math.atan2(m.x - p.x, -(m.z - p.z)) * 180 / Math.PI + 360) % 360;
      let d = ((bearing - heading + 540) % 360) - 180; const off = Math.max(-W / 2 + 8, Math.min(W / 2 - 8, d * PX));
      const dist = Math.round(Math.hypot(m.x - p.x, m.z - p.z));
      hh += `<i style="left:${off + W / 2}px;--c:${m.color}" class="${Math.abs(d * PX) > W / 2 - 8 ? 'edge' : ''}"></i>`;
      if (!nearest || m.quest) nearest = { ...m, dist };
    }
    if (hh !== this._mk) { box.innerHTML = hh; this._mk = hh; }
    const dt = nearest ? `<b style="color:${nearest.color}">${esc(nearest.label)}</b> ${nearest.dist} m` : '';
    if (dt !== this._dt) { $('#cdist').innerHTML = dt; this._dt = dt; }
  }
  setPrompt(t) {
    if (t === this._prompt) return; this._prompt = t; const e = $('#prompt');
    if (!t) { e.style.display = 'none'; return; }
    const m = /^\[(\w+)\]\s*(.*)$/.exec(t);
    e.innerHTML = m ? `<kbd>${m[1]}</kbd><span>${esc(m[2])}</span>` : `<span>${esc(t)}</span>`; e.style.display = 'flex';
  }
  toast(msg, key) {
    const e = el('div', 'toast', `${key ? `<kbd>${key}</kbd>` : '<i></i>'}<span>${msg}</span>`); this.toasts.prepend(e);
    setTimeout(() => e.classList.add('out'), 3600); setTimeout(() => e.remove(), 4200);
    while (this.toasts.children.length > 5) this.toasts.lastChild.remove();
  }
  pickupNote(id, n) {
    const f = $('#pickups'); const d = ITEMS[id];
    const ex = [...f.children].find(c => c.dataset.id === id && !c.classList.contains('out'));
    const html = (k) => `${ico(id)}<span><b>+${k}</b> ${d.name}</span>`;
    if (ex) { ex.dataset.n = +ex.dataset.n + n; ex.innerHTML = html(ex.dataset.n); ex.classList.remove('pop'); void ex.offsetWidth; ex.classList.add('pop'); clearTimeout(ex._t); ex._t = setTimeout(() => { ex.classList.add('out'); setTimeout(() => ex.remove(), 500); }, 2400); return; }
    const e = el('div', 'pick', html(n)); e.dataset.id = id; e.dataset.n = n; f.appendChild(e);
    e._t = setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 500); }, 2400);
    while (f.children.length > 6) f.firstChild.remove();
    this.refreshHotbar();
  }
  banner(title, sub) { const b = $('#banner'); b.innerHTML = `<div class="t">${title}</div><div class="s">${sub}</div>`; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  damageNumber(pos, n, head) { this.dmgNums = this.dmgNums || []; const e = el('div', 'dnum' + (head ? ' head' : '') + (typeof n === 'string' ? ' word' : ''), head && typeof n === 'number' ? `${n}!` : n); this.dmgLayer.appendChild(e); this.dmgNums.push({ e, pos: pos.clone(), t: 0 }); }
  hurtFlash(k) { const h = $('#hurt'); h.style.opacity = 0.3 + k * 0.5; clearTimeout(this._hf); this._hf = setTimeout(() => h.style.opacity = 0, 220); }
  levelUp(l) { this.banner(`Level ${l}`, 'Skill point earned · press K'); }
  refresh() { this.refreshHotbar(); this.refreshXP(); this.refreshQuest(); if (this.open === 'panel') this.renderPanel(); if (this.open === 'storage') this.renderStorage(); }
  refreshXP() { const g = this.g; $('#xpbar i').style.width = (g.xp / g.xpNeed() * 100) + '%'; $('#level').innerHTML = `<b>${g.level}</b>${g.skills.points ? `<em>+${g.skills.points}</em>` : ''}`; }
  refreshHotbar() {
    const hb = $('#hotbar'); const inv = this.g.inv;
    let h = '';
    for (let i = 0; i < 8; i++) { const s = inv.slots[i]; h += `<div class="slot ${i === inv.selected ? 'sel' : ''}"><span class="k">${i + 1}</span>${s ? this.itemInner(s) : ''}</div>`; }
    hb.innerHTML = h;
    const s = inv.selectedItem(), d = s && ITEMS[s.id];
    const name = d ? `<b>${d.name}</b>${d.ranged ? `<span class="ammo">${ico(d.ammo)}${inv.count(d.ammo)}</span>` : ''}` : '';
    if (name !== this._held) { this._held = name; const e = $('#helditem'); e.innerHTML = name; e.classList.remove('fade'); void e.offsetWidth; e.classList.add('fade'); }
  }
  itemInner(s) {
    const d = ITEMS[s.id]; if (!d) return '';
    const dur = d.dur && s.dur !== undefined ? `<i class="dur"><i style="width:${Math.max(0, s.dur / d.dur * 100)}%;background:${s.dur / d.dur < 0.25 ? '#e2574c' : s.dur / d.dur < 0.5 ? '#e3a849' : '#7fc46a'}"></i></i>` : '';
    const fr = d.spoil ? `<i class="fresh ${freshTier(s.f)}"></i>` : '';
    return `${ico(s.id)}${s.n > 1 ? `<span class="n">${s.n}</span>` : ''}${dur}${fr}`;
  }
  refreshQuest() {
    const q = this.g.quests; const box = $('#questtrack');
    if (!q.active) { const nq = q.nextQuest(); box.innerHTML = nq ? `<div class="qt"><small>Story</small>Talk to ${GIVER[nq.giver]}</div><div class="qo">At Haven Camp</div>` : '<div class="qt"><small>Story</small>The broadcast is out</div>'; return; }
    const d = q.def(q.active);
    box.innerHTML = `<div class="qt"><small>Story</small>${d.name}</div>` + d.obj.map((o, i) => `<div class="qo ${q.objDone(d, i) ? 'done' : ''}"><i></i>${q.objText(d, i)}</div>`).join('') + (q.complete() ? `<div class="qo ready"><i></i>Return to ${GIVER[d.giver]}</div>` : '');
  }
  refreshCraftQueue() {
    const q = this.g.craftQueue; const e = $('#craftq');
    if (!q.length) { e.style.display = 'none'; return; }
    e.style.display = 'flex';
    const j = q[0]; e.innerHTML = `${ico(j.r.out)}<div><span>Crafting <b>${ITEMS[j.r.out].name}</b>${q.length > 1 ? ` <em>+${q.length - 1}</em>` : ''}</span><i><i style="width:${(1 - j.t / j.total) * 100}%"></i></i></div>`;
  }
  // ---------- panel ----------
  renderPanel() {
    document.querySelectorAll('#panel .tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));
    const body = $('#panel .body'); body.innerHTML = ''; body.className = 'body tab-' + this.tab;
    this['tab_' + this.tab](body);
  }
  slotEl(container, i, kind) {
    const s = container[i];
    const e = el('div', 'slot' + (kind === 'inv' && i < 8 ? ' hb' : '') + (this.selSlot && this.selSlot.c === container && this.selSlot.i === i ? ' sel' : ''), s ? this.itemInner(s) : '');
    if (kind === 'inv' && i < 8) e.appendChild(el('span', 'k', i + 1));
    e.onmousedown = (ev) => { if (ev.button !== 0 || !container[i]) return; this.drag = { c: container, i }; document.body.classList.add('dragging'); };
    e.onmouseup = (ev) => {
      if (ev.button !== 0) return;
      if (this.drag && (this.drag.c !== container || this.drag.i !== i)) { this.moveItem(this.drag.c, this.drag.i, container, i); this.drag = null; this.refresh(); return; }
      this.drag = null;
      if (this.open === 'storage' && s) { this.transfer(container, i); return; }
      this.selSlot = s ? { c: container, i } : null; this.g.audio.play('click'); this.refresh();
    };
    e.oncontextmenu = (ev) => { ev.preventDefault(); if (!s) return; if (container === this.g.inv.slots && this.open !== 'storage') { this.g.useItem(i); } else this.transfer(container, i); this.refresh(); };
    e.onmouseenter = (ev) => { if (s) this.tooltip(s, ev); };
    e.onmouseleave = () => $('#tooltip').classList.add('hidden');
    return e;
  }
  moveItem(c1, i1, c2, i2) {
    const a = c1[i1], b = c2[i2];
    if (!a) return;
    if (c2 === this.g.inv.equip) return;
    if (b && b.id === a.id && ITEMS[a.id].stack > 1) { const k = Math.min(a.n, ITEMS[a.id].stack - b.n); mergeFresh(b, k, a.f); b.n += k; a.n -= k; if (a.n <= 0) c1[i1] = null; }
    else { c2[i2] = a; c1[i1] = b; }
    if (c1 !== c2 && this.onTake && c2 === this.g.inv.slots) this.onTake(a.id);
    this.g.events.emit('inv');
  }
  transfer(container, i) {
    const inv = this.g.inv; const s = container[i]; if (!s) return;
    if (container === inv.slots) {
      const tgt = this.storageItems; if (!tgt) return;
      for (let k = 0; k < tgt.length; k++) if (tgt[k] && tgt[k].id === s.id && ITEMS[s.id].stack > 1 && tgt[k].n < ITEMS[s.id].stack) { const m = Math.min(s.n, ITEMS[s.id].stack - tgt[k].n); mergeFresh(tgt[k], m, s.f); tgt[k].n += m; s.n -= m; if (s.n <= 0) { container[i] = null; break; } }
      if (container[i]) { const f = tgt.findIndex(x => !x); if (f >= 0) { tgt[f] = s; container[i] = null; } else this.toast('Storage is full'); }
    } else {
      const left = inv.add(s.id, s.n, s.dur, s.f);
      if (left > 0) { s.n = left; this.toast('Your backpack is full'); } else { container[i] = null; }
      if (this.onTake) this.onTake(s.id);
      if (left < s.n || !container[i]) this.g.audio.play('pickup');
    }
    this.g.events.emit('inv'); this.refresh();
  }
  itemStats(s) {
    const d = ITEMS[s.id], rows = [];
    const r = (k, v, cls = '') => rows.push(`<div class="srow ${cls}"><span>${k}</span><b>${v}</b></div>`);
    if (d.food) { if (d.food.hunger) r('Food', '+' + d.food.hunger); if (d.food.thirst) r('Water', '+' + d.food.thirst); if (d.food.health) r('Health', '+' + d.food.health); if (d.food.sick) r('Sickness risk', Math.round(d.food.sick * 100) + '%', 'bad'); }
    if (d.med) { if (d.med.health) r('Health', '+' + d.med.health); if (d.med.bleed) r('Stops bleeding', '✓'); if (d.med.cure) r('Cures sickness', '✓'); }
    if (d.dmg) r('Damage', d.pellets ? `${d.dmg} × ${d.pellets}` : d.dmg);
    if (d.tool && (d.tool.wood || d.tool.stone)) { r('Chopping', (d.tool.wood ?? 0) + '×'); r('Mining', (d.tool.stone ?? 0) + '×'); }
    if (d.ammo) r('Ammo', ITEMS[d.ammo].name);
    if (d.armor) { r('Slot', d.armor.slot); r('Armor', d.armor.def); r('Warmth', d.armor.warm); }
    if (d.dur && s.dur !== undefined) r('Durability', `${Math.max(0, Math.round(s.dur))} / ${d.dur}`);
    if (d.spoil) { const t = freshTier(s.f); r('Freshness', `${t} · ${Math.round((s.f ?? 1) * 100)}%`, t === 'fresh' ? 'good' : 'bad'); }
    if (SELLS[s.id]) r('Trade value', SELLS[s.id] + ' scrap');
    return rows.join('');
  }
  tooltip(s, ev) {
    const d = ITEMS[s.id]; const t = $('#tooltip');
    t.innerHTML = `<div class="th">${ico(s.id)}<div><b>${d.name}</b><small>${d.type}</small></div></div>${d.desc ? `<p>${d.desc}</p>` : ''}<div class="stats">${this.itemStats(s)}</div><div class="hint">${this.open === 'storage' ? 'Click: transfer' : 'Right-click: use / equip'} · Drag: move</div>`;
    t.classList.remove('hidden'); t.style.left = Math.min(innerWidth - 280, ev.clientX + 18) + 'px'; t.style.top = Math.min(innerHeight - t.offsetHeight - 10, ev.clientY + 12) + 'px';
  }
  tab_inventory(body) {
    const g = this.g, inv = g.inv;
    const left = el('div', 'col eq card');
    left.appendChild(el('h3', '', 'Equipment'));
    const ph = { head: 'beanie', body: 'hide_jacket', legs: 'hide_pants', feet: 'hide_boots' };
    for (const slot of ['head', 'body', 'legs', 'feet']) {
      const it = inv.equip[slot];
      const row = el('div', 'eqrow', `<div class="slot ${it ? '' : 'empty'}">${it ? this.itemInner(it) : `<span class="ph">${ico(ph[slot])}</span>`}</div><div><b>${it ? ITEMS[it.id].name : 'Empty'}</b><small>${slot}${it ? ` · armor ${ITEMS[it.id].armor.def} · warmth ${ITEMS[it.id].armor.warm}` : ''}</small></div>`);
      row.querySelector('.slot').onclick = () => g.unequip(slot);
      if (it) { row.querySelector('.slot').onmouseenter = (ev) => this.tooltip(it, ev); row.querySelector('.slot').onmouseleave = () => $('#tooltip').classList.add('hidden'); }
      left.appendChild(row);
    }
    const a = inv.armor(), p = g.player;
    const stat = (k, v) => `<div class="srow"><span>${k}</span><b>${v}</b></div>`;
    left.appendChild(el('div', 'stats', stat('Health', `${Math.ceil(p.stats.hp)} / ${p.maxHp}`) + stat('Armor', a.def) + stat('Warmth', a.warm) + stat('Feels like', `${(g.feelTemp ?? 0).toFixed(0)}°C`) + stat('Scrap', g.inv.count('scrap'))));
    body.appendChild(left);
    const mid = el('div', 'col grow');
    mid.appendChild(el('h3', '', `Backpack <small>${inv.slots.filter(Boolean).length} / ${inv.slots.length} · top row is your hotbar</small>`));
    const grid = el('div', 'grid');
    inv.slots.forEach((_, i) => grid.appendChild(this.slotEl(inv.slots, i, 'inv')));
    mid.appendChild(grid);
    body.appendChild(mid);
    const right = el('div', 'col detail card');
    const sel = this.selSlot && this.selSlot.c[this.selSlot.i];
    if (sel) {
      const d = ITEMS[sel.id];
      right.innerHTML = `<div class="big">${ico(sel.id)}</div><h3>${d.name}${sel.n > 1 ? ` <small>× ${sel.n}</small>` : ''}</h3><div class="ty">${d.type}</div>${d.desc ? `<p>${d.desc}</p>` : ''}<div class="stats">${this.itemStats(sel)}</div>`;
      const acts = el('div', 'acts');
      const btn = (t, f, primary) => { const b = el('button', primary ? 'pri' : '', t); b.onclick = f; acts.appendChild(b); };
      const i = this.selSlot.i;
      if (['food', 'medical'].includes(d.type)) btn(d.type === 'food' ? 'Consume' : 'Use', () => { g.useItem(i); }, true);
      if (d.type === 'armor') btn('Equip', () => g.useItem(i), true);
      if (d.type === 'blueprint') btn('Learn recipe', () => g.useItem(i), true);
      if (['tool', 'weapon'].includes(d.type)) btn(i < 8 ? 'Hold' : 'Move to hotbar', () => g.useItem(i), true);
      if (sel.n > 1) btn('Split', () => { const f = inv.slots.findIndex(x => !x); if (f < 0) return; const k = Math.floor(sel.n / 2); sel.n -= k; inv.slots[f] = { id: sel.id, n: k, ...(sel.f !== undefined ? { f: sel.f } : {}) }; this.refresh(); });
      btn('Drop', () => { inv.slots[i] = null; g.dropBag(g.player.pos.clone(), [sel], 'Dropped Items'); this.selSlot = null; g.events.emit('inv'); this.refresh(); });
      right.appendChild(acts);
    } else right.innerHTML = '<div class="empty-state"><div class="big dim">' + ico('cloth') + '</div><p>Select an item to inspect it.</p><p class="hint">Right-click to use or equip · drag to rearrange · slots 1–8 are your hotbar.</p></div>';
    body.appendChild(right);
  }
  tab_craft(body) {
    const g = this.g;
    const filt = this.craftFilter ?? 'all';
    const side = el('div', 'col side');
    const cats = [['all', 'All recipes'], [null, 'By hand'], ['campfire', 'Campfire'], ['workbench', 'Workbench'], ['forge', 'Forge'], ['advbench', 'Adv. Workbench']];
    for (const [k, label] of cats) {
      const n = RECIPES.filter(r => (k === 'all' || (r.station || null) === k) && !g.recipeStatus(r).hidden && g.recipeStatus(r).ok).length;
      const near = k && k !== 'all' ? g.nearStation(k) : true;
      const b = el('button', 'cat' + (filt === k ? ' on' : ''), `<span>${label}</span>${k && k !== 'all' ? `<i class="dot ${near ? 'on' : ''}" title="${near ? 'nearby' : 'not nearby'}"></i>` : ''}${n ? `<em>${n}</em>` : ''}`);
      b.onclick = () => { this.craftFilter = k; this.renderPanel(); }; side.appendChild(b);
    }
    side.appendChild(el('p', 'hint', 'Green dot: station nearby. Stations are built with the Building Hammer (B).'));
    body.appendChild(side);
    const list = el('div', 'recipes');
    const rs = RECIPES.filter(r => (filt === 'all' || (r.station || null) === filt) && !g.recipeStatus(r).hidden);
    rs.sort((a, b) => (g.recipeStatus(b).ok - g.recipeStatus(a).ok));
    for (const r of rs) {
      const st = g.recipeStatus(r), d = ITEMS[r.out];
      const ing = Object.entries(r.in).map(([k, v]) => `<span class="req ${g.inv.count(k) >= v ? 'ok' : 'no'}" title="${ITEMS[k].name}">${ico(k)}<b>${g.inv.count(k)}/${v}</b></span>`).join('');
      const card = el('div', 'recipe' + (st.ok ? ' can' : ''), `<div class="ic">${ico(r.out)}${(r.qty || 1) > 1 ? `<span class="n">×${r.qty}</span>` : ''}</div><div class="info"><b>${d.name}</b><small>${r.station ? STATION_NAMES[r.station] : 'Hand'} · ${r.time}s${r.skill ? ` · ${SKILLS[r.skill[0]].name} ${r.skill[1]}` : ''}</small><div class="reqs">${ing}</div>${!st.ok ? `<div class="why">${st.why}</div>` : ''}</div>`);
      const bx = el('div', 'btns');
      const b1 = el('button', 'pri', 'Craft'); b1.disabled = !st.ok; b1.onclick = () => g.craft(r, 1);
      const b5 = el('button', '', '×5'); b5.disabled = !st.ok; b5.onclick = () => g.craft(r, 5);
      bx.append(b1, b5); card.appendChild(bx);
      card.onmouseenter = (ev) => this.tooltip({ id: r.out, n: 1, dur: ITEMS[r.out].dur }, ev); card.onmouseleave = () => $('#tooltip').classList.add('hidden');
      list.appendChild(card);
    }
    body.appendChild(list);
  }
  tab_skills(body) {
    const g = this.g;
    body.appendChild(el('div', 'skillhead card', `<div class="lvlbig">${g.level}</div><div class="grow"><b>Level ${g.level}</b><div class="xpline"><i style="width:${g.xp / g.xpNeed() * 100}%"></i></div><small>${g.xp} / ${g.xpNeed()} XP</small></div><div class="pts"><b>${g.skills.points}</b><small>skill point${g.skills.points === 1 ? '' : 's'}</small></div>`));
    const list = el('div', 'skills');
    for (const k in SKILLS) {
      const s = SKILLS[k], l = g.skills.lvl(k);
      const row = el('div', 'skill card', `<div class="info"><b>${s.name}</b><small>${s.desc}</small><div class="pips">${[0, 1, 2, 3, 4].map(i => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div>`);
      const b = el('button', 'pri sq', '+'); b.disabled = !g.skills.points || l >= 5; b.onclick = () => { g.skills.spend(k); };
      row.appendChild(b); list.appendChild(row);
    }
    body.appendChild(list);
  }
  tab_journal(body) {
    const g = this.g, q = g.quests;
    const tabs = el('div', 'subtabs');
    const ach = g.achievements;
    for (const [k, label] of [['quests', 'Quests'], ['notes', `Notes ${Object.keys(g.state.notes || {}).length}/${NOTES.length}`], ['haven', `Haven ${g.events2.ev.survivors.length}/${SURVIVORS.length}`], ['records', 'Records']]) {
      const b = el('button', this.journalTab === k ? 'on' : '', label); b.onclick = () => { this.journalTab = k; this.renderPanel(); }; tabs.appendChild(b);
    }
    body.appendChild(tabs);
    const col = el('div', 'journal');
    if (this.journalTab === 'quests') {
      if (q.active) {
        const d = q.def(q.active);
        col.appendChild(el('div', 'jq active card', `<small>Story · ${GIVER[d.giver]}</small><h3>${d.name}</h3><p class="quote">“${d.text}”</p>` + d.obj.map((o, i) => `<div class="qo ${q.objDone(d, i) ? 'done' : ''}"><i></i>${q.objText(d, i)}</div>`).join('') + `<div class="rw">Reward <b>${d.reward.xp} XP</b> ${Object.entries(d.reward.items).map(([k, v]) => `<span class="req ok">${ico(k)}<b>${v}</b></span>`).join('')}</div>`));
      } else { const nq = q.nextQuest(); col.appendChild(el('div', 'jq card', nq ? `<h3>No active story quest</h3><p>Talk to ${GIVER[nq.giver]} at Haven Camp.</p>` : '<h3>The broadcast is out.</h3><p>Evac is coming. Keep surviving, keep building.</p>')); }
      const bounties = g.events2.ev.bounties.filter(b => b.accepted && !b.done);
      if (bounties.length) { col.appendChild(el('h4', '', 'Bounties')); for (const b of bounties) col.appendChild(el('div', 'jq card', `<div class="qo ${g.events2.progress(b) >= b.n ? 'done' : ''}"><i></i>${b.label} (${g.events2.progress(b)}/${b.n}) · <b>${b.reward} scrap</b></div>`)); }
      if (q.done.length) { col.appendChild(el('h4', '', 'Completed')); col.appendChild(el('div', 'donelist', q.done.map(id => `<span>✓ ${q.def(id).name}</span>`).join(''))); }
    } else if (this.journalTab === 'notes') {
      const got = g.state.notes || {};
      col.appendChild(el('p', 'hint', 'Notes are scattered through houses, cabins and shops. Each one is a piece of what happened.'));
      const grid = el('div', 'notes');
      for (const n of NOTES) { const has = got[n.id]; const c = el('div', 'note card' + (has ? '' : ' locked'), has ? `<b>${n.title}</b><p>${n.text}</p>` : '<b>???</b><p>Not yet found.</p>'); grid.appendChild(c); }
      col.appendChild(grid);
    } else if (this.journalTab === 'haven') {
      const ev = g.events2.ev;
      col.appendChild(el('p', 'hint', 'Rescue survivors from distress calls. Each one moves to Haven and adds a service or fills the supply crate each morning.'));
      const grid = el('div', 'notes');
      for (const s of SURVIVORS) { const has = ev.survivors.includes(s.id); grid.appendChild(el('div', 'note card' + (has ? '' : ' locked'), `<b>${has ? s.name : '???'} <small>${s.role}</small></b><p>${has ? s.line : 'Somewhere out there. Listen for distress calls.'}</p>`)); }
      col.appendChild(grid);
    } else {
      const st = g.state.stats, ev = g.events2.ev;
      const disc = Object.keys(ev.discovered).length;
      const stat = (k, v) => `<div class="srow"><span>${k}</span><b>${v}</b></div>`;
      col.appendChild(el('div', 'card stats two', stat('Days survived', g.env.dayNumber()) + stat('Locations discovered', `${disc} / ${LOCATIONS.length}`) + stat('Items crafted', st.crafted) + stat('Structures standing', g.build.pieces.length) + stat('Story quests', `${q.done.length} / ${QUESTS.length}`) + stat('Notes found', `${Object.keys(g.state.notes || {}).length} / ${NOTES.length}`) + stat('Survivors rescued', `${ev.survivors.length} / ${SURVIVORS.length}`) + stat('Vehicles recovered', Object.values(g.state.vehicles || {}).filter(v => v.moved).length) + (ach ? ach.statRows(stat) : '')));
      if (ach) col.appendChild(ach.render(el));
    }
    body.appendChild(col);
  }
  tab_map(body) {
    const wrap = el('div', 'mapwrap');
    const c = el('canvas'); c.width = 720; c.height = 720; c.id = 'mapcv';
    const overlay = el('canvas'); overlay.width = 720; overlay.height = 720; overlay.id = 'mapov';
    wrap.append(c, overlay); body.appendChild(wrap);
    const key = (c, t) => `<div><i style="background:${c}"></i>${t}</div>`;
    body.appendChild(el('div', 'legend card', '<h3>Map</h3>' + key('#f0c050', 'You') + key('#ff5a4a', 'Story objective') + key('#ff8a30', 'Supply drop') + key('#50a8ff', 'Survivor in distress') + key('#7fd0ff', 'Bed / respawn') + key('#e0d0b0', 'Your vehicles') + '<p class="hint">Unexplored areas stay dark. Undiscovered places show as “???” until you visit them.</p>'));
    this.drawMapBase(c);
    this.drawMapDynamic();
  }
  drawMapBase(c) {
    if (!this.mapImg) {
      const N = 360, img = new ImageData(N, N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i / N - 0.5) * 2 * WORLD_HALF, z = (j / N - 0.5) * 2 * WORLD_HALF;
        const h = terrainHeight(x, z); const k = (j * N + i) * 4;
        let r, g, b;
        if (h < WATER_LEVEL) { r = 52; g = 82; b = 98; }
        else if (h > 100) { r = 214; g = 214; b = 208; }
        else if (h > 55) { r = 132; g = 124; b = 108; }
        else { const t = h / 55; r = 112 + t * 34; g = 116 + t * 14; b = 78 + t * 18; }
        const hx = terrainHeight(x + 6, z) - h, hz = terrainHeight(x, z + 6) - h; const sh = Math.max(-28, Math.min(28, -(hx + hz) * 5));
        img.data[k] = r + sh; img.data[k + 1] = g + sh; img.data[k + 2] = b + sh * 0.8; img.data[k + 3] = 255;
      }
      const off = document.createElement('canvas'); off.width = N; off.height = N; const ctx = off.getContext('2d'); ctx.putImageData(img, 0, 0);
      const S = N / (2 * WORLD_HALF), T = (x) => (x + WORLD_HALF) * S;
      ctx.lineCap = 'round';
      for (const r of roads) { for (const [w, col] of [[r.w > 5 ? 3.4 : 2.4, '#2a2620'], [r.w > 5 ? 1.8 : 1.1, '#d8c8a0']]) { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); r.pts.forEach((p, i) => i ? ctx.lineTo(T(p[0]), T(p[1])) : ctx.moveTo(T(p[0]), T(p[1]))); ctx.stroke(); } }
      ctx.fillStyle = '#3a3228';
      for (const b of buildings) { ctx.save(); ctx.translate(T(b.x), T(b.z)); ctx.rotate(-b.rot); ctx.fillRect(-b.w * S / 2, -b.d * S / 2, Math.max(2, b.w * S), Math.max(2, b.d * S)); ctx.restore(); }
      // paper grain
      for (let i = 0; i < 4000; i++) { ctx.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,240,200'},0.05)`; ctx.fillRect(Math.random() * N, Math.random() * N, 1, 1); }
      this.mapImg = off;
    }
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.mapImg, 0, 0, c.width, c.height);
  }
  drawMapDynamic() {
    const c = document.getElementById('mapov'); if (!c) return;
    const g = this.g, ev = g.events2.ev;
    const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height);
    const T = (x) => (x + WORLD_HALF) / (2 * WORLD_HALF) * c.width;
    // fog of war over unexplored chunks
    const cs = CHUNK / (2 * WORLD_HALF) * c.width, n = Math.ceil(WORLD_HALF / CHUNK);
    ctx.fillStyle = 'rgba(12,13,12,0.78)'; ctx.beginPath(); // one path so overlapping cells don't double-darken
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) if (!ev.explored[i + ',' + j]) ctx.rect(Math.floor(T(i * CHUNK)), Math.floor(T(j * CHUNK)), Math.ceil(cs) + 1, Math.ceil(cs) + 1);
    ctx.fill();
    ctx.font = '600 14px "Barlow Condensed", "Arial Narrow", sans-serif'; ctx.textAlign = 'center';
    for (const l of LOCATIONS) {
      const known = ev.discovered[l.id] || l.id === 'haven';
      const name = known ? l.name.toUpperCase() : '???';
      ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillText(name, T(l.x) + 1, T(l.z) - 9);
      ctx.fillStyle = !known ? '#9a9488' : l.safe ? '#a8e090' : l.bandits ? '#ff9a7a' : l.danger >= 3 ? '#f0a090' : '#f2ead8'; ctx.fillText(name, T(l.x), T(l.z) - 10);
      ctx.beginPath(); ctx.arc(T(l.x), T(l.z), 3, 0, 7); ctx.fill();
    }
    const p = g.player;
    const bed = g.state.spawn && g.build.pieces.find(x => x.id === g.state.spawn);
    if (bed) { ctx.fillStyle = '#7fd0ff'; ctx.beginPath(); ctx.arc(T(bed.x), T(bed.z), 5, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(220,190,140,0.9)'; for (const pc of g.build.pieces) ctx.fillRect(T(pc.x) - 1, T(pc.z) - 1, 2, 2);
    for (const v of g.vehicles.list) { ctx.fillStyle = '#e0d0b0'; ctx.fillRect(T(v.pos.x) - 3, T(v.pos.z) - 2, 6, 4); }
    for (const b of g.bags) if (b.important) { ctx.fillStyle = '#ffa020'; ctx.fillText('✕', T(b.x), T(b.z) + 4); }
    for (const m of g.markers()) { ctx.strokeStyle = m.color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(T(m.x), T(m.z), 10, 0, 7); ctx.stroke(); ctx.fillStyle = m.color; ctx.fillText(m.label, T(m.x), T(m.z) + 24); }
    ctx.save(); ctx.translate(T(p.pos.x), T(p.pos.z)); ctx.rotate(-p.yaw + Math.PI);
    ctx.fillStyle = '#f0c050'; ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  // ---------- storage ----------
  openStorage(items, label, onTake, onClose) {
    this.showWin('#storage', 'storage');
    this.storageItems = items; this.storageLabel = label; this.onTake = onTake; this.storageClose = onClose;
    this.renderStorage();
  }
  renderStorage() {
    const s = $('#storage .body'); s.innerHTML = '';
    const a = el('div', 'col card'); a.appendChild(el('h3', '', esc(this.storageLabel)));
    const ga = el('div', 'grid small'); this.storageItems.forEach((_, i) => ga.appendChild(this.slotEl(this.storageItems, i, 'st'))); a.appendChild(ga);
    const take = el('button', 'pri wide', 'Take all'); take.onclick = () => { for (let i = 0; i < this.storageItems.length; i++) if (this.storageItems[i]) this.transfer(this.storageItems, i); };
    a.appendChild(take);
    const b = el('div', 'col'); b.appendChild(el('h3', '', 'Backpack'));
    const gb = el('div', 'grid'); this.g.inv.slots.forEach((_, i) => gb.appendChild(this.slotEl(this.g.inv.slots, i, 'inv'))); b.appendChild(gb);
    b.appendChild(el('p', 'hint', 'Click an item to move it across · drag to place it exactly.'));
    s.append(a, b);
  }
  // ---------- dialog ----------
  portrait(name, color) { const ini = name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(); return `<div class="portrait" style="--c:${color}">${ini}</div>`; }
  openDialog(npc) { this.showWin('#dialog', 'dialog'); this.npc = npc; this.renderDialog('main'); }
  renderDialog(view) {
    const g = this.g, npc = this.npc, q = g.quests, d = npc.def;
    const box = $('#dialog .body'); box.innerHTML = '';
    box.appendChild(el('div', 'who', `${this.portrait(d.name, NPC_COLORS[npc.id] || '#8a8a7a')}<div><b>${d.name}</b><small>${d.title}</small></div>`));
    const opts = el('div', 'opts');
    const opt = (t, f, dis) => { const b = el('button', '', `<span>${t}</span>`); b.disabled = !!dis; b.onclick = () => { g.audio.play('click'); f(); }; opts.appendChild(b); };
    const say = (t) => box.appendChild(el('p', 'say', t));
    if (npc.survivor) return this.renderSurvivor(view, box, opts, opt, say);
    if (view === 'main') {
      let text = { marcus: "Keep your head down out there. Haven is safe as long as we stick together.", rosa: "Scrap talks, friend. What are you buying?", ellis: "Let me take a look at you. Infection spreads fast out here." }[npc.id];
      const act = q.active && q.def(q.active);
      if (act && act.giver === npc.id) {
        if (q.complete()) { text = `You did it. ${act.name}, done. Here, you've earned this.`; opt('Complete quest', () => { q.turnIn(); this.renderDialog('main'); }); }
        else text = `How's it going with “${act.name}”? Still to do: ` + act.obj.filter((o, i) => !q.objDone(act, i)).map(o => o.label.toLowerCase()).join(', ') + '.';
      }
      const nq = q.nextFor(npc.id);
      if (nq) { text = nq.text; opt(`Accept: ${nq.name}`, () => { q.accept(nq); this.renderDialog('main'); }); }
      if (g.quests.done.includes('q10') && npc.id === 'marcus') text = "You did it. The whole camp heard the reply. Evac is coming... until then, we keep Haven standing. Thank you.";
      say(text);
      this.requestOpt(npc.id, say, opt);
      if (npc.id === 'marcus') opt('Haven development', () => this.openHaven('overview'));
      if (npc.id === 'rosa') opt('Trade', () => this.renderDialog('trade'));
      const fee = g.haven.has('infirmary') || g.haven.tier() >= 2 ? 0 : 10;
      if (npc.id === 'ellis') opt(`Treat my wounds (${fee ? fee + ' scrap' : 'free'})`, () => { if (!g.inv.has('scrap', fee)) { this.toast('Not enough scrap'); return; } if (fee) g.inv.remove('scrap', fee); const p = g.player; p.stats.hp = p.maxHp; p.status.bleed = 0; p.status.sick = 0; this.toast('Doc Ellis patches you up. Fully healed.'); g.audio.play('pickup'); });
      if (npc.id === 'marcus') opt('Any advice?', () => { box.querySelector('.say').textContent = ["Trees for wood, rocks for stone, the tall grass for fiber. A stone axe makes chopping much faster.", "Build near Haven if you're unsure. The infected get bolder at night and in the bigger towns.", "Hides from deer and wolves make warm clothes. You'll need them on the mountain.", "Iron ore shows up in the rocky hills, rusty-looking stones. You'll need a pickaxe.", "Keep a bed in your shelter. Waking up there beats crawling back from Haven.", "Listen for distress calls. Every survivor we bring home makes Haven stronger.", "Raiders hold the old blockade on the highway. Don't go in without a plan.", "There are cars out there that still run. Engine parts and fuel, that's all they need."][Math.floor(Math.random() * 8)]; });
      opt('Goodbye', () => this.closeAll());
    } else if (view === 'trade') this.renderTrade(box, opts, opt, TRADES.concat(...Object.entries(PERK_TRADES).filter(([p]) => g.events2.hasPerk(p)).map(([, t]) => t)), true);
    box.appendChild(opts);
  }
  renderSurvivor(view, box, opts, opt, say) {
    const g = this.g, s = this.npc.survivor, p = s.perk;
    if (view === 'trade') { this.renderTrade(box, opts, opt, PERK_TRADES[p] || [], false); box.appendChild(opts); return; }
    const lines = { mechanic: 'Bring a car into Haven and I can tune it up for you.', gunsmith: 'Ammunition, shells, bolts. Scrap for steel, that\'s the deal.', farmer: 'The crate by the fire gets potatoes and berries every morning.', medic: 'I leave bandages and antibiotics in the supply crate at dawn.', hunter: 'Hides and meat, fair prices. And keep your back to a wall around wolves.', scout: 'Your map should be complete now. Watch the red names, that\'s raider ground.', engineer: 'Haven\'s walls are holding thanks to you. Keep building.', cook: 'Hot stew in the crate every morning. Don\'t let it go cold.' };
    say(`“${lines[p] || s.line}”`);
    this.requestOpt(s.id, say, opt);
    if (PERK_TRADES[p]) opt('Trade', () => this.renderDialog('trade'));
    if (p === 'mechanic') opt('Fully repair all my vehicles (25 scrap)', () => {
      const vs = Object.values(g.state.vehicles || {}).filter(v => v.moved && v.cond < 100);
      if (!vs.length) return this.toast('Your vehicles are in perfect shape');
      if (!g.inv.has('scrap', 25)) return this.toast('Not enough scrap');
      g.inv.remove('scrap', 25); vs.forEach(v => v.cond = 100); this.toast(`Dale repaired ${vs.length} vehicle${vs.length > 1 ? 's' : ''}`); g.audio.play('build');
    });
    const comp = g.state.companion;
    if (!comp || comp.id !== s.id) opt(`Travel with me <small>${comp ? 'replaces your current companion' : 'companion'}</small>`, () => { g.companion.recruit(s.id); this.closeAll(); });
    opt('Goodbye', () => this.closeAll());
    box.appendChild(opts);
  }
  openCompanion(c, d, perkText) {
    this.showWin('#dialog', 'dialog');
    const render = () => {
      const g = this.g, st = c.st, box = $('#dialog .body'); box.innerHTML = '';
      box.appendChild(el('div', 'who', `${this.portrait(d.name, '#6a8a6a')}<div><b>${d.name}</b><small>${d.role} · companion</small></div>`));
      box.appendChild(el('div', 'vstats card', `<div class="vbar"><span>Health</span><div><i style="width:${st.hp / 150 * 100}%;background:var(--good)"></i></div><b>${Math.round(st.hp)}</b></div><div class="srow"><span>Perk</span><b>${perkText}</b></div><div class="srow"><span>Fighting style</span><b>${c.e.ranged ? 'Rifle' : 'Machete'}</b></div>`));
      box.appendChild(el('p', 'say', st.mode === 'wait' ? '“I\'ll hold this spot. Come back for me.”' : `“${d.line}”`));
      const opts = el('div', 'opts');
      const opt = (t, f) => { const b = el('button', '', `<span>${t}</span>`); b.onclick = () => { g.audio.play('click'); f(); }; opts.appendChild(b); };
      opt(st.mode === 'wait' ? 'Follow me' : 'Wait here', () => { c.dismiss(false); render(); });
      opt('Go back to Haven', () => { c.dismiss(true); this.closeAll(); });
      opt('Goodbye', () => this.closeAll());
      box.appendChild(opts);
    };
    render();
  }
  renderTrade(box, opts, opt, list, sells) {
    const g = this.g;
    box.appendChild(el('div', 'wallet', `${ico('scrap')}<b>${g.inv.count('scrap')}</b><span>scrap</span>`));
    const t = el('div', 'trade');
    const buy = el('div', 'col'); buy.appendChild(el('h4', '', 'Buy'));
    const mul = g.haven.priceMul();
    if (mul < 1) box.appendChild(el('small', 'hint', ` · ${Math.round((1 - mul) * 100)}% reputation discount`));
    for (const tr0 of list) {
      const tr = { ...tr0, price: Math.max(1, Math.round(tr0.price * mul)) };
      const row = el('div', 'trow', `${ico(tr.item)}<span><b>${ITEMS[tr.item].name}</b><small>× ${tr.qty}</small></span><em>${tr.price}</em>`);
      const b = el('button', 'pri', 'Buy'); b.disabled = g.inv.count('scrap') < tr.price;
      b.onclick = () => { if (!g.inv.has('scrap', tr.price)) return; g.inv.remove('scrap', tr.price); g.inv.addOrDrop(tr.item, tr.qty); g.audio.play('pickup'); this.renderDialog('trade'); };
      row.appendChild(b); buy.appendChild(row);
    }
    t.appendChild(buy);
    if (sells) {
      const sell = el('div', 'col'); sell.appendChild(el('h4', '', 'Sell'));
      for (const id in SELLS) {
        const n = g.inv.count(id); if (!n) continue;
        const row = el('div', 'trow', `${ico(id)}<span><b>${ITEMS[id].name}</b><small>you have ${n}</small></span><em>${SELLS[id]}</em>`);
        const b = el('button', '', '1'); b.onclick = () => { g.inv.remove(id, 1); g.inv.add('scrap', SELLS[id]); g.audio.play('click'); this.renderDialog('trade'); };
        const b2 = el('button', '', 'All'); b2.onclick = () => { g.inv.remove(id, n); g.inv.add('scrap', SELLS[id] * n); g.audio.play('click'); this.renderDialog('trade'); };
        row.append(b, b2); sell.appendChild(row);
      }
      if (sell.children.length === 1) sell.appendChild(el('p', 'hint', 'Nothing they want right now.'));
      t.appendChild(sell);
    }
    box.appendChild(t);
    opt('Back', () => this.renderDialog('main'));
  }
  requestOpt(id, say, opt) {
    const g = this.g, r = g.haven.requestFor(id); if (!r) return;
    const have = g.inv.count(r.item);
    say(`<b>Request:</b> “Could you bring me ${r.n}× ${ITEMS[r.item].name}? I'll pay ${r.reward} scrap.” <small>(you have ${have})</small>`);
    opt(`Hand over ${r.n}× ${ITEMS[r.item].name}`, () => { if (g.haven.fulfil()) this.renderDialog('main'); }, have < r.n);
  }
  // ---------- character creator (new game) ----------
  openCreator(done) {
    const g = this.g;
    this.showWin('#dialog', 'dialog'); this.setVeil(false); $('#dialog').classList.add('creator');
    const SK = [0xf0c8a8, 0xd8a888, 0xc8967a, 0xa8785a, 0x8a5a3a, 0x5a3a24], HC = [0x1a1210, 0x3a2414, 0x6a4a2a, 0xb08850, 0x8a8a8a, 0x7a2a1a];
    const JK = [0x5a5236, 0x3a4a5a, 0x6a2a24, 0x2a2a2a, 0x4a5a3a, 0x8a7a5a], PN = [0x3a4250, 0x2a2a2a, 0x4a3a2a, 0x3a4a3a];
    const look = g.state.look = Object.assign({ female: false, skin: 0xc8967a, hairStyle: 'short', hair: 0x3a2414, beard: true, jacket: 0x5a5236, pants: 0x3a4250, shirt: 0x6a6a5a }, g.state.look || {});
    const apply = () => { look.bald = look.hairStyle === 'bald'; if (look.female) look.beard = false; g.player.setLook(look); g.player.yaw = g.cam.yaw + Math.PI; g.player.obj.rotation.y = g.player.yaw; render(); };
    const render = () => {
      const box = $('#dialog .body'); box.innerHTML = '';
      box.appendChild(el('div', 'who', `<div class="portrait" style="--c:#8a6a3a">YOU</div><div><b>Your Survivor</b><small>Six months after the Fall. Who made it this far?</small></div>`));
      const row = (label, items) => { const r = el('div', 'crow'); r.appendChild(el('span', 'cl', label)); const w = el('div', 'cv'); items.forEach(i => w.appendChild(i)); r.appendChild(w); box.appendChild(r); };
      const pick = (txt, on, f) => { const b = el('button', on ? 'on' : '', txt); b.onclick = () => { g.audio.play('click'); f(); apply(); }; return b; };
      const sw = (c, on, f) => { const b = el('button', 'sw' + (on ? ' on' : ''), ''); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.onclick = () => { g.audio.play('click'); f(); apply(); }; return b; };
      row('Body', [pick('Masculine', !look.female, () => { look.female = false; }), pick('Feminine', look.female, () => { look.female = true; if (look.hairStyle === 'short') look.hairStyle = 'long'; })]);
      row('Skin', SK.map(c => sw(c, look.skin === c, () => { look.skin = c; })));
      row('Hair', ['short', 'buzz', 'long', 'ponytail', 'bald'].map(s => pick(s[0].toUpperCase() + s.slice(1), look.hairStyle === s, () => { look.hairStyle = s; })));
      row('Colour', HC.map(c => sw(c, look.hair === c, () => { look.hair = c; })));
      if (!look.female) row('Beard', [pick('None', !look.beard, () => { look.beard = false; }), pick('Beard', look.beard, () => { look.beard = true; })]);
      row('Jacket', JK.map(c => sw(c, look.jacket === c, () => { look.jacket = c; })));
      row('Trousers', PN.map(c => sw(c, look.pants === c, () => { look.pants = c; })));
      const opts = el('div', 'opts');
      const rnd = el('button', '', '<span>Randomize</span>'); rnd.onclick = () => { const R = a => a[Math.floor(Math.random() * a.length)]; look.female = Math.random() < 0.5; look.skin = R(SK); look.hair = R(HC); look.hairStyle = R(look.female ? ['long', 'ponytail', 'short', 'buzz'] : ['short', 'buzz', 'short', 'bald', 'long']); look.beard = !look.female && Math.random() < 0.6; look.jacket = R(JK); look.pants = R(PN); apply(); };
      const go = el('button', 'pri', '<span>Begin</span>'); go.onclick = () => { g.audio.play('click'); this.closeAll(); g.lockPointer(); this.creatorOpen = false; done && done(); };
      opts.append(rnd, go); box.appendChild(opts);
    };
    this.creatorOpen = true; apply();
  }
  // ---------- Haven settlement ----------
  openHaven(tab = 'overview') {
    this.showWin('#dialog', 'dialog'); this.havenTab = tab;
    const render = () => {
      const g = this.g, H = g.haven, st = H.st, T = H.tierInfo(), box = $('#dialog .body'); box.innerHTML = '';
      box.appendChild(el('div', 'who', `<div class="portrait" style="--c:#6a8a4a">HV</div><div><b>Haven ${H.stageName()}</b><small>${H.residents() + 3} residents · ${H.builtCount()} / ${PROJECTS.length} projects built</small></div>`));
      const rp = T.next ? (st.rep - T.rep) / (T.next.rep - T.rep) : 1;
      box.appendChild(el('div', 'card hrep', `<div class="row"><b>${T.name}</b><span>${st.rep} reputation${T.next ? ` · ${T.next.rep - st.rep} to ${T.next.name}` : ''}</span></div><div class="xpline"><i style="width:${rp * 100}%"></i></div><small>${T.price < 1 ? `Traders give you ${Math.round((1 - T.price) * 100)}% off. ` : ''}Earn reputation by donating, rescuing survivors, finishing bounties, quests and resident requests.</small>`));
      box.appendChild(el('div', 'hsup', Object.keys(CAT_NAME).map(c => `<div class="card"><small>${CAT_NAME[c]}</small><b>${st.sup[c]}</b></div>`).join('')));
      const tabs = el('div', 'subtabs');
      for (const [k, label] of [['overview', 'Residents'], ['projects', 'Projects'], ['donate', 'Donate']]) { const b = el('button', this.havenTab === k ? 'on' : '', label); b.onclick = () => { this.havenTab = k; render(); }; tabs.appendChild(b); }
      box.appendChild(tabs);
      const list = el('div', 'bounties');
      if (this.havenTab === 'overview') {
        const comp = g.state.companion;
        for (const n of H.residentList()) {
          const away = comp && comp.id === n.id, r = H.requestFor(n.id);
          const act = away ? 'Travelling with you' : { sleep: 'Asleep in a tent', meal: 'Eating by the fire', social: 'Relaxing by the fire', build: 'Working on construction', work: 'At work', awake: 'Awake' }[n.act] || 'At work';
          list.appendChild(el('div', 'bounty card', `<div class="grow"><b>${n.def.name}</b><small>${n.def.title} · ${act}</small>${r ? `<small class="req-line">Wants ${r.n}× ${ITEMS[r.item].name} · pays ${r.reward} scrap</small>` : ''}</div>`));
        }
        list.appendChild(el('p', 'hint', 'Residents keep a routine: breakfast at dawn, work through the day, the fire after 7 pm and sleep after 10 pm. Rescue more survivors to grow the camp.'));
      } else if (this.havenTab === 'projects') {
        for (const p of PROJECTS) {
          const s = st.proj[p.id], done = s === 'done', building = s && !done;
          const cost = Object.entries(p.cost).filter(([, v]) => v > 0).map(([c, v]) => `<span class="req ${st.sup[c] >= v ? 'ok' : 'no'}">${CAT_NAME[c]} <b>${v}</b></span>`).join('') + `<span class="req ${H.residents() >= p.res ? 'ok' : 'no'}">Rescued survivors <b>${p.res}</b></span>`;
          const left = building ? Math.max(0, Math.ceil(s.until - g.state.time)) : 0;
          const row = el('div', 'bounty card' + (done ? ' ready' : building ? ' acc' : ''), `<div class="grow"><b>${p.name}</b><small>${p.desc}</small>${done ? '<small class="ok-line">Built</small>' : building ? `<small>Under construction · ${Math.floor(left / 60)}h ${left % 60}m left</small><div class="xpline"><i style="width:${(1 - left / 90) * 100}%"></i></div>` : `<div class="costs">${cost}</div>`}</div>`);
          if (!s) { const b = el('button', 'pri', 'Build'); b.disabled = !H.canFund(p); b.onclick = () => { H.fund(p.id); render(); }; row.appendChild(b); }
          list.appendChild(row);
        }
      } else {
        let any = false;
        for (const c in DONATE) for (const id in DONATE[c]) {
          const n = g.inv.count(id); if (!n) continue; any = true;
          const row = el('div', 'trow', `${ico(id)}<span><b>${ITEMS[id].name}</b><small>you have ${n} · ${CAT_NAME[c]}</small></span><em>+${DONATE[c][id]}</em>`);
          const b1 = el('button', '', '1'); b1.onclick = () => { H.donate(id, 1); render(); };
          const b2 = el('button', 'pri', 'All'); b2.onclick = () => { H.donate(id, n); render(); };
          row.append(b1, b2); list.appendChild(row);
        }
        if (!any) list.appendChild(el('p', 'hint', 'You have nothing the camp needs. Food, building materials and medicine all help.'));
      }
      box.appendChild(list);
      const opts = el('div', 'opts'); const b = el('button', '', '<span>Close</span>'); b.onclick = () => this.closeAll(); opts.appendChild(b); box.appendChild(opts);
    };
    this.renderHaven = render; render();
  }
  // ---------- bounties ----------
  openBounties() {
    this.showWin('#dialog', 'dialog');
    const render = () => {
      const g = this.g, E = g.events2, box = $('#dialog .body'); box.innerHTML = '';
      box.appendChild(el('div', 'who', `<div class="portrait" style="--c:#8a6a3a">BB</div><div><b>Bounty Board</b><small>New contracts every dawn · take up to 3</small></div>`));
      const list = el('div', 'bounties');
      for (const b of E.ev.bounties) {
        if (b.done) continue;
        const pr = E.progress(b), ready = b.accepted && pr >= b.n;
        const row = el('div', 'bounty card' + (b.accepted ? ' acc' : '') + (ready ? ' ready' : ''), `<div class="grow"><b>${b.label}</b><small>${b.accepted ? `Progress ${pr} / ${b.n}` : b.t === 'deliver' ? 'Bring the items to this board' : 'Accept to start tracking'}</small>${b.accepted ? `<div class="xpline"><i style="width:${pr / b.n * 100}%"></i></div>` : ''}</div><div class="rwd">${ico('scrap')}<b>${b.reward}</b></div>`);
        const btn = el('button', 'pri', ready ? 'Claim' : b.accepted ? 'Active' : 'Accept');
        btn.disabled = b.accepted && !ready;
        btn.onclick = () => { if (ready) E.claim(b); else E.accept(b); render(); };
        row.appendChild(btn); list.appendChild(row);
      }
      if (!list.children.length) list.appendChild(el('p', 'hint', 'No contracts left today. Check back at dawn.'));
      box.appendChild(list);
      const opts = el('div', 'opts'); const b = el('button', '', '<span>Close</span>'); b.onclick = () => this.closeAll(); opts.appendChild(b); box.appendChild(opts);
    };
    render();
  }
  // ---------- notes ----------
  showNote(n, fresh) {
    this.showWin('#dialog', 'dialog');
    const box = $('#dialog .body'); box.innerHTML = '';
    box.appendChild(el('div', 'paper', `<small>${fresh ? 'New note' : 'Note'} · ${Object.keys(this.g.state.notes).length} / ${NOTES.length} found</small><h3>${n.title}</h3><p>${n.text}</p>`));
    const opts = el('div', 'opts'); const b = el('button', '', '<span>Put it away</span>'); b.onclick = () => this.closeAll(); opts.appendChild(b); box.appendChild(opts);
  }
  // ---------- vehicles ----------
  openVehicle(id, st, p) {
    this.showWin('#dialog', 'dialog');
    const render = () => {
      const g = this.g, V = g.vehicles, box = $('#dialog .body'); box.innerHTML = '';
      const name = st.kind === 'pickup' ? 'Pickup Truck' : 'Sedan';
      const bar = (label, v, col) => `<div class="vbar"><span>${label}</span><div><i style="width:${Math.max(0, Math.min(100, v))}%;background:${col}"></i><s style="left:50%"></s></div><b>${Math.round(v)}%</b></div>`;
      box.appendChild(el('div', 'who', `<div class="portrait sq" style="--c:#5a6a7a">${ico(st.kind === 'pickup' ? 'gas_can' : 'engine_parts')}</div><div><b>${name}</b><small>Abandoned vehicle${st.kind === 'pickup' ? ' · bigger bed, better off-road' : ' · faster on roads'}</small></div>`));
      box.appendChild(el('div', 'vstats card', bar('Condition', st.cond, st.cond >= 50 ? '#7fc46a' : '#e2804c') + bar('Fuel', st.fuel, '#e3a849')));
      const can = V.canDrive(st);
      box.appendChild(el('p', 'say', can ? 'The engine turns over. She\'ll run.' : st.cond < 50 ? `The engine is in rough shape. It needs repairs to reach 50% before it will start (${Math.ceil((50 - st.cond) / 25)} Engine Parts).` : 'The tank is bone dry. Pour in a Gas Can.'));
      const opts = el('div', 'opts');
      const opt = (t, f, dis) => { const b = el('button', '', `<span>${t}</span>`); b.disabled = !!dis; b.onclick = () => { f(); render(); }; opts.appendChild(b); };
      opt(`Repair +25% <small>${g.inv.count('engine_parts')} engine parts</small>`, () => V.repair(id), st.cond >= 100 || !g.inv.has('engine_parts'));
      opt(`Refuel +40 <small>${g.inv.count('gas_can')} gas cans</small>`, () => V.refuel(id), st.fuel >= 99 || !g.inv.has('gas_can'));
      if (can) opt('Drive', () => { this.closeAll(); if (p) V.driveFromProp(id, p); else { const e = V.list.find(v => v.id === id); if (e) V.enter(e); } });
      opt('Leave it', () => this.closeAll());
      box.appendChild(opts);
      const MODS = ['offroad_tires', 'big_tank', 'tuned_engine', 'bull_bar', 'roof_lights'], mods = st.mods || {};
      const up = el('div', 'card mods'); up.appendChild(el('h4', '', `Upgrades ${Object.keys(mods).length} / ${MODS.length}`));
      for (const m of MODS) {
        const row = el('div', 'trow', `${ico(m)}<span><b>${ITEMS[m].name}</b><small>${ITEMS[m].desc.replace('Vehicle upgrade: ', '')}</small></span>`);
        if (mods[m]) row.appendChild(el('em', 'good', 'Installed'));
        else { const b = el('button', 'pri', g.inv.has(m) ? 'Install' : 'Need part'); b.disabled = !g.inv.has(m); b.onclick = () => { V.install(id, m); render(); }; row.appendChild(b); }
        up.appendChild(row);
      }
      box.appendChild(up);
      box.appendChild(el('p', 'hint', 'Engine Parts: workbench (4 metal, 1 electronics, 1 duct tape) or garages. Gas Cans: garages, gas stations, airdrops, Rosa, or the advanced workbench.'));
    };
    render();
  }
  showVehicleHud(on) { $('#vhud').style.display = on ? 'block' : 'none'; }
  vehicleHud(kmh, fuel, cond) {
    const t = `${Math.round(kmh)}`; if (t !== this._vk) { $('#vhud .spd b').textContent = t; this._vk = t; }
    $('#vhud .fuel i').style.width = fuel + '%'; $('#vhud .cond i').style.width = cond + '%';
    $('#vhud .fuel').classList.toggle('low', fuel < 15); $('#vhud .cond').classList.toggle('low', cond < 25);
  }
  // ---------- build menu ----------
  showBuildMenu() { $('#buildmenu').classList.remove('hidden'); this.renderBuildMenu(); }
  hideBuildMenu() { $('#buildmenu').classList.add('hidden'); }
  buildList() { return BUILD_ORDER.filter(k => BUILDABLES[k].cat === this.buildCat); }
  renderBuildMenu() {
    const g = this.g, m = $('#buildmenu');
    const cats = ['Structure', 'Defense', 'Utility'];
    let h = `<div class="cats">${cats.map(c => `<button class="${c === this.buildCat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}<span class="keys"><kbd>1-8</kbd> select <kbd>R</kbd> rotate <kbd>G</kbd> snap <kbd>X</kbd> demolish <kbd>B</kbd> exit</span></div><div class="items">`;
    this.buildList().forEach((k, i) => { const B = BUILDABLES[k]; const can = g.inv.hasAll(B.cost); h += `<div class="bi ${k === g.build.sel ? 'sel' : ''} ${can ? '' : 'no'}" data-k="${k}"><span class="k">${i + 1}</span>${buildIconSVG(k)}<span class="nm">${B.name}</span><span class="cost">${Object.entries(B.cost).map(([c, v]) => `<span class="req ${g.inv.count(c) >= v ? 'ok' : 'no'}">${ico(c)}<b>${v}</b></span>`).join('')}</span></div>`; });
    h += '</div><div class="status"></div>';
    m.innerHTML = h;
    m.querySelectorAll('.cats button').forEach(b => b.onclick = () => { this.buildCat = b.dataset.c; const l = this.buildList(); g.build.select(l[0]); this.renderBuildMenu(); });
    m.querySelectorAll('.bi').forEach(b => b.onclick = () => { g.build.select(b.dataset.k); this.renderBuildMenu(); });
  }
  pickBuild(i) { const l = this.buildList(); if (l[i]) { this.g.build.select(l[i]); this.renderBuildMenu(); } }
  cycleBuild(d) { const l = this.buildList(); let i = l.indexOf(this.g.build.sel); i = (i + d + l.length) % l.length; this.g.build.select(l[i]); this.renderBuildMenu(); }
  buildStatus(B, reason, snap) {
    const s = $('#buildmenu .status'); if (!s) return;
    const txt = `<b>${B.name}</b><span class="${reason ? 'bad' : 'good'}">${reason || 'Click to build'}</span><em>${snap ? 'Snapping on' : 'Free placement'}</em>`;
    if (txt !== this._bs) { s.innerHTML = txt; this._bs = txt; }
    const sig = JSON.stringify(this.g.inv.slots.map(x => x && x.n));
    if (this._bcan !== sig) { this._bcan = sig; this.renderBuildMenu(); }
  }
  // ---------- overlays ----------
  fadeSleep(cb) { const f = $('#fade'); f.textContent = 'Sleeping…'; f.classList.add('on'); setTimeout(() => { cb(); setTimeout(() => f.classList.remove('on'), 600); }, 1300); }
  cinematic(lines, done) {
    const c = $('#cinematic'); c.classList.remove('hidden'); let i = 0; let t0 = performance.now();
    const show = () => { c.innerHTML = `<p>${lines[i]}</p><div class="dots">${lines.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div><small>click or press any key</small>`; t0 = performance.now(); };
    const next = () => { if (performance.now() - t0 < 350) return; i++; if (i >= lines.length) { c.classList.add('hidden'); window.removeEventListener('keydown', next); c.onclick = null; this.cinematicNext = null; done && done(); } else show(); };
    show(); c.onclick = next; this.cinematicNext = next; window.addEventListener('keydown', next);
  }
}
