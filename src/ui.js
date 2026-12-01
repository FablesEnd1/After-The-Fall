// DOM user interface: HUD, inventory, crafting, skills, journal, map, storage, dialogs, menus
import * as THREE from 'three';
import { ITEMS, RECIPES, BUILDABLES, SKILLS, QUESTS, TRADES, SELLS } from './data.js';
import { terrainHeight, WATER_LEVEL, roads, LOCATIONS, locationAt, buildings, WORLD_HALF } from './worldgen.js';
import { store } from './store.js';
import { saveSummary } from './save.js';
import { mergeFresh } from './systems.js';
import { freshTier } from './data.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const BUILD_ORDER = Object.keys(BUILDABLES);

export class UI {
  constructor(game) {
    this.game = game; this.open = null; this.tab = 'inventory'; this.selSlot = null; this.drag = null; this.buildCat = 'Structure';
    this.toasts = $('#toasts'); this.dmgLayer = $('#dmg');
    this.bindMenus();
    window.addEventListener('mouseup', () => { setTimeout(() => { this.drag = null; document.body.classList.remove('dragging'); }, 0); });
  }
  get g() { return this.game; }
  // ---------- menus ----------
  bindMenus() {
    $('#btn-new').onclick = () => { const b = $('#btn-new'); if (this.g.hasSave() && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Overwrite save? Click again'; return; } $('#title').classList.add('hidden'); this.g.start(false); };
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
    else { const s = saveSummary(); if (s) $('#btn-continue').textContent = `Continue (Day ${s.day}, Lv ${s.level})`; }
    document.querySelectorAll('#panel .tabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.tab; this.renderPanel(); });
    $('#panel .x').onclick = () => this.closeAll();
    $('#storage .x').onclick = () => this.closeAll();
    $('#dialog .x').onclick = () => this.closeAll();
  }
  showSettings() {
    const s = this.g.settings; const box = $('#settings .body');
    box.innerHTML = `
      <label>Render distance <select id="s-view"><option value="3">Low (3)</option><option value="4">Medium (4)</option><option value="5">High (5)</option><option value="6">Ultra (6)</option></select></label>
      <label>Shadow quality <select id="s-shadow"><option value="1024">Low</option><option value="2048">High</option><option value="4096">Ultra</option></select></label>
      <label>Difficulty <select id="s-diff"><option value="0.6">Easy</option><option value="1">Normal</option><option value="1.5">Hard</option></select></label>
      <label>Mouse sensitivity <input id="s-sens" type="range" min="0.3" max="2.5" step="0.1"></label>
      <label>Invert Y <input id="s-inv" type="checkbox"></label>
      <label>Volume <input id="s-vol" type="range" min="0" max="1" step="0.05"></label>
      <label>Camera shake <input id="s-shake" type="range" min="0" max="1" step="0.1"></label>
      <label>Reduce flashing (lightning) <input id="s-flash" type="checkbox"></label>
      <label>Show frame time (F3) <input id="s-fps" type="checkbox"></label>
      <p class="hint">Shadow quality applies after reload.</p>`;
    $('#s-view').value = s.view; $('#s-shadow').value = s.shadows; $('#s-diff').value = s.difficulty; $('#s-sens').value = s.sens; $('#s-inv').checked = s.invertY; $('#s-vol').value = s.volume; $('#s-shake').value = s.shake; $('#s-flash').checked = s.reduceFlash; $('#s-fps').checked = s.showFps;
    const save = () => { s.view = +$('#s-view').value; s.shadows = +$('#s-shadow').value; s.difficulty = +$('#s-diff').value; s.sens = +$('#s-sens').value; s.invertY = $('#s-inv').checked; s.volume = +$('#s-vol').value; s.shake = +$('#s-shake').value; s.reduceFlash = $('#s-flash').checked; s.showFps = $('#s-fps').checked; this.g.cam.shakeScale = s.shake; this.g.audio.setVolume(s.volume); this.g.world.radius = s.view; this.g.world.center = { cx: 1e9, cz: 1e9 }; this.g.saveSettings(); };
    box.querySelectorAll('select,input').forEach(i => i.onchange = save);
    $('#settings').classList.remove('hidden');
  }
  onStart(isNew) {
    $('#hud').classList.remove('hidden');
    this.refresh();
    if (isNew) setTimeout(() => this.cinematic(['Six months after the Fall.', 'The cities burned. The infected took the rest.', 'You wake up near Haven, a small survivor camp in the hills.', 'Find Marcus, the camp leader. He will know what to do.'], () => this.toast('Talk to Marcus at the campfire [E]')), 300);
  }
  showPause() { if (!this.g.running || this.g.player.dead) return; this.g.paused = true; $('#pause').classList.remove('hidden'); }
  hidePause() { $('#pause').classList.add('hidden'); this.g.paused = false; this.g.lockPointer(); }
  showDeath(reason) { $('#death .reason').textContent = `You ${reason}. Your belongings were left where you fell.`; $('#death').classList.remove('hidden'); }
  hideDeath() { $('#death').classList.add('hidden'); }
  pausesGame() { return false; }
  closeAll() {
    if (this.open === 'storage' && this.storageClose) this.storageClose();
    this.storageClose = null;
    ['#panel', '#storage', '#dialog'].forEach(s => $(s).classList.add('hidden'));
    this.open = null; this.selSlot = null;
    $('#tooltip').classList.add('hidden');
    if (!this.g.paused) this.g.lockPointer();
  }
  togglePanel(tab) {
    if (this.open === 'panel' && this.tab === tab) { this.closeAll(); return; }
    this.openPanel(tab);
  }
  openPanel(tab) {
    if (this.open && this.open !== 'panel') this.closeAll();
    this.tab = tab; this.open = 'panel';
    $('#panel').classList.remove('hidden'); this.g.unlockPointer();
    this.renderPanel();
  }
  // ---------- HUD ----------
  frame(dt) {
    if (!this.g.running) return;
    const p = this.g.player, s = p.stats;
    const set = (id, v, max = 100) => { const e = document.getElementById(id); e.style.width = Math.max(0, Math.min(100, v / max * 100)) + '%'; };
    set('b-hp', s.hp, p.maxHp); set('b-food', s.hunger); set('b-water', s.thirst); set('b-stam', s.stamina, p.maxStamina);
    $('#v-hp').textContent = Math.ceil(s.hp); $('#v-food').textContent = Math.ceil(s.hunger); $('#v-water').textContent = Math.ceil(s.thirst);
    const t = s.temp; $('#v-temp').textContent = `${t.toFixed(0)}°C`; $('#temp').className = 'temp ' + (t < 5 ? 'cold' : t < 12 ? 'cool' : t > 30 ? 'hot' : '');
    const st = []; if (p.status.bleed > 0) st.push('<span class="bad">🩸 Bleeding</span>'); if (p.status.sick > 0) st.push('<span class="bad">🤢 Sick</span>'); if (p.status.wellFed > 0) st.push('<span class="good">🍖 Well Fed</span>');
    if (s.temp < 5) st.push('<span class="bad">🥶 Freezing</span>'); if (s.hunger < 15) st.push('<span class="bad">Starving</span>'); if (s.thirst < 15) st.push('<span class="bad">Dehydrated</span>');
    if (this.g.safeZone) st.push('<span class="good">🛡 Safe Zone</span>'); if (this.g.sheltered) st.push('<span>🏠 Sheltered</span>');
    if (p.crouch) st.push('<span>Crouching</span>'); if (p.walkToggle) st.push('<span>Walking</span>');
    const sh = st.join(''); if (sh !== this._lastSt) { $('#status').innerHTML = sh; this._lastSt = sh; }
    // clock
    const env = this.g.env, h = env.hour(), hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    const wIcon = { clear: env.isNight() ? '🌙' : '☀️', cloudy: '☁️', fog: '🌫️', rain: '🌧️', storm: '⛈️' }[this.g.state.weather] || '';
    $('#clock').textContent = `Day ${env.dayNumber()}  ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}  ${wIcon}`;
    // location
    const loc = locationAt(p.pos.x, p.pos.z);
    const ln = loc ? loc.name : 'Wilderness';
    if (ln !== this._loc) { this._loc = ln; $('#location').textContent = ln; if (loc) this.banner(loc.name, loc.safe ? 'Safe Zone' : ['', 'Low danger', 'Moderate danger', 'High danger', 'Extreme danger'][loc.danger || 0]); }
    this.compass();
    // damage numbers
    for (let i = this.dmgNums?.length - 1; i >= 0; i--) {
      const d = this.dmgNums[i]; d.t += dt; d.pos.y += dt * 0.8;
      const v = d.pos.clone().project(this.g.camera);
      if (v.z > 1 || d.t > 1) { d.e.remove(); this.dmgNums.splice(i, 1); continue; }
      d.e.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px, ${(-v.y * 0.5 + 0.5) * innerHeight}px)`; d.e.style.opacity = 1 - d.t;
    }
    // crosshair
    $('#crosshair').className = p.aiming ? 'aim' : this.g.build.active ? 'build' : '';
    if (this.open === 'panel' && this.tab === 'map') this.drawMapDynamic();
    if (this._minimapT === undefined || (this._minimapT -= dt) <= 0) { this._minimapT = 0.25; }
  }
  compass() {
    const yaw = this.g.cam.yaw; // facing direction (sin yaw, cos yaw); north = -z
    const heading = ((Math.atan2(-Math.sin(yaw), Math.cos(yaw)) * 180 / Math.PI) + 180 + 360) % 360; // 0 = north
    const c = $('#compass .strip');
    if (!c.dataset.init) {
      let h = ''; for (let i = -360; i <= 720; i += 15) { const a = (i + 360) % 360; const lab = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[a]; h += `<span style="left:${(i + 360) * 4}px" class="${lab ? 'lab' : ''}">${lab || '|'}</span>`; }
      c.innerHTML = h; c.dataset.init = 1;
    }
    c.style.transform = `translateX(${-((heading + 360) * 4) + 200}px)`;
    const tgt = this.g.questTarget(); const m = $('#compass .marker');
    if (tgt) {
      const p = this.g.player.pos; const bearing = (Math.atan2(tgt.x - p.x, -(tgt.z - p.z)) * 180 / Math.PI + 360) % 360;
      let d = ((bearing - heading + 540) % 360) - 180; d = Math.max(-190, Math.min(190, d * 4));
      m.style.display = 'block'; m.style.transform = `translateX(${d + 200}px)`;
      m.title = tgt.label; $('#compass .dist').textContent = `${tgt.label} ${Math.round(Math.hypot(tgt.x - p.x, tgt.z - p.z))}m`;
    } else { m.style.display = 'none'; $('#compass .dist').textContent = ''; }
  }
  setPrompt(t) { if (t !== this._prompt) { this._prompt = t; const e = $('#prompt'); e.textContent = t; e.style.display = t ? 'block' : 'none'; } }
  toast(msg) {
    const e = el('div', 'toast', msg); this.toasts.prepend(e);
    setTimeout(() => e.classList.add('out'), 3200); setTimeout(() => e.remove(), 3800);
    while (this.toasts.children.length > 6) this.toasts.lastChild.remove();
  }
  pickupNote(id, n) {
    const f = $('#pickups'); const d = ITEMS[id];
    const ex = [...f.children].find(c => c.dataset.id === id && !c.classList.contains('out'));
    if (ex) { ex.dataset.n = +ex.dataset.n + n; ex.innerHTML = `${d.icon} +${ex.dataset.n} ${d.name}`; clearTimeout(ex._t); ex._t = setTimeout(() => { ex.classList.add('out'); setTimeout(() => ex.remove(), 500); }, 2200); return; }
    const e = el('div', 'pick', `${d.icon} +${n} ${d.name}`); e.dataset.id = id; e.dataset.n = n; f.appendChild(e);
    e._t = setTimeout(() => { e.classList.add('out'); setTimeout(() => e.remove(), 500); }, 2200);
    this.refreshHotbar();
  }
  banner(title, sub) { const b = $('#banner'); b.innerHTML = `<div class="t">${title}</div><div class="s">${sub}</div>`; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
  damageNumber(pos, n, head) { this.dmgNums = this.dmgNums || []; const e = el('div', 'dnum' + (head ? ' head' : ''), head ? `${n}!` : n); this.dmgLayer.appendChild(e); this.dmgNums.push({ e, pos: pos.clone(), t: 0 }); }
  hurtFlash(k) { const h = $('#hurt'); h.style.opacity = 0.3 + k * 0.5; clearTimeout(this._hf); this._hf = setTimeout(() => h.style.opacity = 0, 200); }
  levelUp(l) { this.banner(`Level ${l}`, 'Skill point gained — press K to spend'); }
  refresh() { this.refreshHotbar(); this.refreshXP(); this.refreshQuest(); if (this.open === 'panel') this.renderPanel(); if (this.open === 'storage') this.renderStorage(); }
  refreshXP() { const g = this.g; $('#xpbar i').style.width = (g.xp / g.xpNeed() * 100) + '%'; $('#level').textContent = `Lv ${g.level}` + (g.skills.points ? ` (+${g.skills.points})` : ''); }
  refreshHotbar() {
    const hb = $('#hotbar'); const inv = this.g.inv;
    let h = '';
    for (let i = 0; i < 8; i++) { const s = inv.slots[i]; h += `<div class="slot ${i === inv.selected ? 'sel' : ''}"><span class="k">${i + 1}</span>${s ? this.itemInner(s) : ''}</div>`; }
    hb.innerHTML = h;
    const s = inv.selectedItem(); $('#helditem').textContent = s ? ITEMS[s.id].name + (ITEMS[s.id].ranged ? `  (${inv.count(ITEMS[s.id].ammo)} ${ITEMS[ITEMS[s.id].ammo].name})` : '') : '';
  }
  itemInner(s) {
    const d = ITEMS[s.id];
    const dur = d.dur && s.dur !== undefined ? `<i class="dur" style="width:${Math.max(0, s.dur / d.dur * 100)}%;background:${s.dur / d.dur < 0.25 ? '#c33' : '#8c6'}"></i>` : '';
    const fr = d.spoil ? `<i class="fresh ${freshTier(s.f)}" title="${freshTier(s.f)}"></i>` : '';
    return `<span class="ic">${d.icon}</span>${s.n > 1 ? `<span class="n">${s.n}</span>` : ''}${dur}${fr}`;
  }
  refreshQuest() {
    const q = this.g.quests; const box = $('#questtrack');
    if (!q.active) { const nq = q.nextQuest(); box.innerHTML = nq ? `<div class="qt">Next: talk to ${nq.giver === 'marcus' ? 'Marcus' : nq.giver === 'rosa' ? 'Rosa' : 'Doc Ellis'} at Haven</div>` : '<div class="qt">All quests complete. Survive.</div>'; return; }
    const d = q.def(q.active);
    box.innerHTML = `<div class="qt">${d.name}</div>` + d.obj.map((o, i) => `<div class="qo ${q.objDone(d, i) ? 'done' : ''}">${q.objDone(d, i) ? '☑' : '☐'} ${q.objText(d, i)}</div>`).join('') + (q.complete() ? '<div class="qo ready">Return to ' + ({ marcus: 'Marcus', rosa: 'Rosa', ellis: 'Doc Ellis' }[d.giver]) + '</div>' : '');
  }
  refreshCraftQueue() {
    const q = this.g.craftQueue; const e = $('#craftq');
    if (!q.length) { e.style.display = 'none'; return; }
    e.style.display = 'block';
    const j = q[0]; e.innerHTML = `${ITEMS[j.r.out].icon} Crafting ${ITEMS[j.r.out].name}${q.length > 1 ? ` (+${q.length - 1})` : ''}<i style="width:${(1 - j.t / j.total) * 100}%"></i>`;
  }
  // ---------- panel ----------
  renderPanel() {
    document.querySelectorAll('#panel .tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));
    const body = $('#panel .body'); body.innerHTML = '';
    this['tab_' + this.tab](body);
  }
  slotEl(container, i, kind) {
    const s = container[i];
    const e = el('div', 'slot' + (kind === 'inv' && i < 8 ? ' hb' : '') + (this.selSlot && this.selSlot.c === container && this.selSlot.i === i ? ' sel' : ''), s ? this.itemInner(s) : '');
    e.onmousedown = (ev) => { if (ev.button !== 0 || !container[i]) return; this.drag = { c: container, i }; document.body.classList.add('dragging'); };
    e.onmouseup = (ev) => {
      if (ev.button !== 0) return;
      if (this.drag && (this.drag.c !== container || this.drag.i !== i)) { this.moveItem(this.drag.c, this.drag.i, container, i); this.drag = null; this.refresh(); return; }
      this.drag = null;
      if (this.open === 'storage' && s) { this.transfer(container, i); return; }
      this.selSlot = s ? { c: container, i } : null; this.refresh();
    };
    e.oncontextmenu = (ev) => { ev.preventDefault(); if (!s) return; if (container === this.g.inv.slots) { this.g.useItem(i); } else this.transfer(container, i); this.refresh(); };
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
    if (container === inv.slots) { // to storage
      const tgt = this.storageItems; if (!tgt) return;
      for (let k = 0; k < tgt.length; k++) if (tgt[k] && tgt[k].id === s.id && ITEMS[s.id].stack > 1 && tgt[k].n < ITEMS[s.id].stack) { const m = Math.min(s.n, ITEMS[s.id].stack - tgt[k].n); mergeFresh(tgt[k], m, s.f); tgt[k].n += m; s.n -= m; if (s.n <= 0) { container[i] = null; break; } }
      if (container[i]) { const f = tgt.findIndex(x => !x); if (f >= 0) { tgt[f] = s; container[i] = null; } else this.toast('Storage full'); }
    } else {
      const left = inv.add(s.id, s.n, s.dur, s.f);
      if (left > 0) { s.n = left; this.toast('Inventory full'); } else { container[i] = null; }
      if (this.onTake) this.onTake(s.id);
      if (left < s.n || !container[i]) this.g.audio.play('pickup');
    }
    this.g.events.emit('inv'); this.refresh();
  }
  tooltip(s, ev) {
    const d = ITEMS[s.id]; const t = $('#tooltip');
    let info = '';
    if (d.food) info += Object.entries(d.food).map(([k, v]) => k === 'sick' ? `<span class="bad">Sickness risk ${Math.round(v * 100)}%</span>` : `+${v} ${k}`).join(' · ');
    if (d.med) info += [d.med.health ? `+${d.med.health} health` : '', d.med.bleed ? 'stops bleeding' : '', d.med.cure ? 'cures sickness' : ''].filter(Boolean).join(' · ');
    if (d.dmg) info += `Damage ${d.dmg}` + (d.tool ? ` · Wood ${d.tool.wood ?? 0}× Stone ${d.tool.stone ?? 0}×` : '');
    if (d.armor) info += `${d.armor.slot} · Armor ${d.armor.def} · Warmth ${d.armor.warm}`;
    if (d.dur) info += `<br>Durability ${Math.max(0, Math.round(s.dur))}/${d.dur}`;
    if (d.spoil) { const t = freshTier(s.f); info += `<br><span class="${t === 'fresh' ? 'good' : 'bad'}">${t[0].toUpperCase() + t.slice(1)} (${Math.round((s.f ?? 1) * 100)}%)</span>${t === 'stale' ? ' · 2/3 food value' : t === 'spoiled' ? ' · half food, may sicken' : ''}`; }
    t.innerHTML = `<b>${d.icon} ${d.name}</b><div class="ty">${d.type}</div>${d.desc ? `<div>${d.desc}</div>` : ''}<div>${info}</div><div class="hint">Right-click: ${this.open === 'storage' ? 'transfer' : 'use / equip'} · Drag to move</div>`;
    t.classList.remove('hidden'); t.style.left = Math.min(innerWidth - 260, ev.clientX + 16) + 'px'; t.style.top = Math.min(innerHeight - 160, ev.clientY + 10) + 'px';
  }
  tab_inventory(body) {
    const g = this.g, inv = g.inv;
    const left = el('div', 'col eq');
    left.appendChild(el('h3', '', 'Equipment'));
    for (const slot of ['head', 'body', 'legs', 'feet']) {
      const it = inv.equip[slot];
      const row = el('div', 'eqrow', `<div class="slot">${it ? this.itemInner(it) : '<span class="ph">' + { head: '🧢', body: '🧥', legs: '👖', feet: '🥾' }[slot] + '</span>'}</div><span>${it ? ITEMS[it.id].name : slot}</span>`);
      row.querySelector('.slot').onclick = () => g.unequip(slot);
      if (it) { row.querySelector('.slot').onmouseenter = (ev) => this.tooltip(it, ev); row.querySelector('.slot').onmouseleave = () => $('#tooltip').classList.add('hidden'); }
      left.appendChild(row);
    }
    const a = inv.armor(), p = g.player;
    left.appendChild(el('div', 'stats', `<div>❤️ Health <b>${Math.ceil(p.stats.hp)}/${p.maxHp}</b></div><div>🛡 Armor <b>${a.def}</b></div><div>🧣 Warmth <b>${a.warm}</b></div><div>🌡 Feels like <b>${(g.feelTemp ?? 0).toFixed(0)}°C</b></div><div>⭐ Level <b>${g.level}</b> (${g.xp}/${g.xpNeed()} XP)</div><div>📅 Day <b>${g.env.dayNumber()}</b></div>`));
    body.appendChild(left);
    const mid = el('div', 'col');
    mid.appendChild(el('h3', '', 'Backpack <small>(first row = hotbar)</small>'));
    const grid = el('div', 'grid');
    inv.slots.forEach((_, i) => grid.appendChild(this.slotEl(inv.slots, i, 'inv')));
    mid.appendChild(grid);
    body.appendChild(mid);
    const right = el('div', 'col detail');
    const sel = this.selSlot && this.selSlot.c[this.selSlot.i];
    if (sel) {
      const d = ITEMS[sel.id];
      right.innerHTML = `<div class="big">${d.icon}</div><h3>${d.name}${sel.n > 1 ? ' ×' + sel.n : ''}</h3><div class="ty">${d.type}</div><p>${d.desc || ''}</p>`;
      const acts = el('div', 'acts');
      const btn = (t, f) => { const b = el('button', '', t); b.onclick = f; acts.appendChild(b); };
      const i = this.selSlot.i;
      if (['food', 'medical'].includes(d.type)) btn(d.type === 'food' ? 'Consume' : 'Use', () => { g.useItem(i); });
      if (d.type === 'armor') btn('Equip', () => g.useItem(i));
      if (d.type === 'blueprint') btn('Learn', () => g.useItem(i));
      if (['tool', 'weapon'].includes(d.type)) btn(i < 8 ? 'Select' : 'To Hotbar', () => g.useItem(i));
      if (sel.n > 1) btn('Split', () => { const f = inv.slots.findIndex(x => !x); if (f < 0) return; const k = Math.floor(sel.n / 2); sel.n -= k; inv.slots[f] = { id: sel.id, n: k }; this.refresh(); });
      btn('Drop', () => { inv.slots[i] = null; g.dropBag(g.player.pos.clone(), [sel], 'Dropped Items'); this.selSlot = null; g.events.emit('inv'); this.refresh(); });
      right.appendChild(acts);
    } else right.innerHTML = '<p class="hint">Select an item to see details.<br><br>Right-click to use/equip.<br>Drag items to rearrange.<br>Slots 1-8 form your hotbar.</p>';
    body.appendChild(right);
  }
  tab_craft(body) {
    const g = this.g;
    const stations = ['all', null, 'campfire', 'workbench', 'forge', 'advbench'];
    const filt = this.craftFilter ?? 'all';
    const bar = el('div', 'filters');
    for (const s of stations) { const b = el('button', filt === s ? 'on' : '', s === 'all' ? 'All' : s ? BUILDABLES[s].name : 'Hand'); b.onclick = () => { this.craftFilter = s; this.renderPanel(); }; bar.appendChild(b); }
    const near = ['campfire', 'workbench', 'forge', 'advbench'].filter(s => g.nearStation(s)).map(s => BUILDABLES[s].name);
    bar.appendChild(el('span', 'near', near.length ? `Nearby: ${near.join(', ')}` : 'No crafting stations nearby'));
    body.appendChild(bar);
    const list = el('div', 'recipes');
    RECIPES.forEach((r, idx) => {
      if (filt !== 'all' && (r.station || null) !== filt) return;
      const st = g.recipeStatus(r);
      if (st.hidden) return;
      const d = ITEMS[r.out];
      const ing = Object.entries(r.in).map(([k, v]) => `<span class="${g.inv.count(k) >= v ? 'ok' : 'no'}">${ITEMS[k].icon} ${g.inv.count(k)}/${v} ${ITEMS[k].name}</span>`).join('');
      const row = el('div', 'recipe' + (st.ok ? ' can' : ''), `<div class="ic">${d.icon}</div><div class="info"><b>${d.name}${(r.qty || 1) > 1 ? ' ×' + r.qty : ''}</b> <small>${r.station ? BUILDABLES[r.station].name : 'Hand'} · ${r.time}s${r.skill ? ` · ${SKILLS[r.skill[0]].name} ${r.skill[1]}` : ''}</small><div class="ing">${ing}</div>${!st.ok ? `<div class="why">${st.why}</div>` : ''}</div>`);
      const b1 = el('button', '', 'Craft'); b1.disabled = !st.ok; b1.onclick = () => { g.craft(r, 1); };
      const b5 = el('button', '', '×5'); b5.disabled = !st.ok; b5.onclick = () => { g.craft(r, 5); };
      const bx = el('div', 'btns'); bx.append(b1, b5); row.appendChild(bx);
      list.appendChild(row);
    });
    body.appendChild(list);
    const bl = el('div', 'buildinfo', '<h3>Building</h3><p>Equip the <b>Building Hammer</b> and press <b>B</b> to open the build menu. Stations such as the Campfire, Workbench, Forge and Advanced Workbench are built, not crafted.</p>');
    body.appendChild(bl);
  }
  tab_skills(body) {
    const g = this.g;
    body.appendChild(el('div', 'skillhead', `<h3>Skills</h3><p>Level ${g.level} · ${g.xp}/${g.xpNeed()} XP · <b>${g.skills.points}</b> point(s) to spend</p>`));
    const list = el('div', 'skills');
    for (const k in SKILLS) {
      const s = SKILLS[k], l = g.skills.lvl(k);
      const row = el('div', 'skill', `<div class="ic">${s.icon}</div><div class="info"><b>${s.name}</b> <small>${s.desc}</small><div class="pips">${[0, 1, 2, 3, 4].map(i => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div></div>`);
      const b = el('button', '', '+'); b.disabled = !g.skills.points || l >= 5; b.onclick = () => { g.skills.spend(k); };
      row.appendChild(b); list.appendChild(row);
    }
    body.appendChild(list);
    const st = g.state.stats;
    body.appendChild(el('div', 'stats', `<h3>Records</h3><div>Days survived <b>${g.env.dayNumber()}</b></div><div>Items crafted <b>${st.crafted}</b></div><div>Structures standing <b>${g.build.pieces.length}</b></div><div>Quests completed <b>${g.quests.done.length}/${QUESTS.length}</b></div>`));
  }
  tab_journal(body) {
    const q = this.g.quests;
    const col = el('div', 'journal');
    if (q.active) {
      const d = q.def(q.active);
      col.appendChild(el('div', 'jq active', `<h3>${d.name}</h3><p class="quote">"${d.text}"</p>` + d.obj.map((o, i) => `<div class="qo ${q.objDone(d, i) ? 'done' : ''}">${q.objDone(d, i) ? '☑' : '☐'} ${q.objText(d, i)}</div>`).join('') + `<p class="rw">Reward: ${d.reward.xp} XP, ${Object.entries(d.reward.items).map(([k, v]) => `${ITEMS[k].icon}${v} ${ITEMS[k].name}`).join(', ')}</p>`));
    } else { const nq = q.nextQuest(); col.appendChild(el('div', 'jq', nq ? `<h3>No active quest</h3><p>Talk to ${nq.giver === 'marcus' ? 'Marcus' : nq.giver === 'rosa' ? 'Rosa' : 'Doc Ellis'} at Haven Camp for work.</p>` : '<h3>The broadcast is out.</h3><p>Evac is coming. Keep surviving, keep building.</p>')); }
    col.appendChild(el('h3', '', 'Completed'));
    for (const id of q.done) col.appendChild(el('div', 'jq done', `✔ ${q.def(id).name}`));
    col.appendChild(el('h3', '', 'Survival Tips'));
    col.appendChild(el('div', 'tips', `<ul><li>Hold <b>Shift</b> to sprint, <b>C</b> to crouch (quieter, harder to spot).</li><li>Chop trees and mine rocks with <b>Left Mouse</b>. Pick up plants, sticks and stones with <b>E</b>.</li><li>Drinking from rivers can make you sick. Fill bottles and boil water at a campfire.</li><li>Nights are cold and dangerous. Stay near fire, wear warm clothes, shelter from rain.</li><li>Infected break down structures blocking them. Use stone and metal walls and spike barricades.</li><li>Sleep in a bed to skip the night and set your respawn point.</li><li>Rosa trades scrap for supplies. Doc Ellis can heal you.</li></ul>`));
    body.appendChild(col);
  }
  tab_map(body) {
    const wrap = el('div', 'mapwrap');
    const c = el('canvas'); c.width = 700; c.height = 700; c.id = 'mapcv';
    const overlay = el('canvas'); overlay.width = 700; overlay.height = 700; overlay.id = 'mapov';
    wrap.append(c, overlay); body.appendChild(wrap);
    body.appendChild(el('div', 'legend', '<b>Legend</b><div><i style="background:#e8c050"></i> You</div><div><i style="background:#ff5050"></i> Quest target</div><div><i style="background:#60c0ff"></i> Bed / respawn</div><div><i style="background:#c8a878"></i> Buildings</div><div><i style="background:#4a4a4a"></i> Roads</div><p class="hint">Danger rises far from Haven. Ashford and Checkpoint Delta are overrun.</p>'));
    this.drawMapBase(c);
    this.drawMapDynamic();
  }
  drawMapBase(c) {
    if (!this.mapImg) {
      const N = 350, img = new ImageData(N, N);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const x = (i / N - 0.5) * 2 * WORLD_HALF, z = (j / N - 0.5) * 2 * WORLD_HALF;
        const h = terrainHeight(x, z); const k = (j * N + i) * 4;
        let r, g, b;
        if (h < WATER_LEVEL) { r = 40; g = 70; b = 90; }
        else if (h > 100) { r = 220; g = 225; b = 230; }
        else if (h > 55) { r = 120; g = 115; b = 105; }
        else { const t = h / 55; r = 70 + t * 60; g = 95 + t * 30; b = 50 + t * 30; }
        const hx = terrainHeight(x + 6, z) - h; const sh = Math.max(-25, Math.min(25, -hx * 6));
        img.data[k] = r + sh; img.data[k + 1] = g + sh; img.data[k + 2] = b + sh; img.data[k + 3] = 255;
      }
      const off = document.createElement('canvas'); off.width = N; off.height = N; off.getContext('2d').putImageData(img, 0, 0);
      const ctx = off.getContext('2d');
      const S = N / (2 * WORLD_HALF), T = (x) => (x + WORLD_HALF) * S;
      ctx.strokeStyle = '#3a3a3a'; ctx.lineCap = 'round';
      for (const r of roads) { ctx.lineWidth = r.w > 5 ? 2.5 : 1.6; ctx.beginPath(); r.pts.forEach((p, i) => i ? ctx.lineTo(T(p[0]), T(p[1])) : ctx.moveTo(T(p[0]), T(p[1]))); ctx.stroke(); }
      ctx.fillStyle = '#c8a878';
      for (const b of buildings) { ctx.save(); ctx.translate(T(b.x), T(b.z)); ctx.rotate(-b.rot); ctx.fillRect(-b.w * S / 2, -b.d * S / 2, Math.max(2, b.w * S), Math.max(2, b.d * S)); ctx.restore(); }
      this.mapImg = off;
    }
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.mapImg, 0, 0, c.width, c.height);
    ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
    const T = (x) => (x + WORLD_HALF) / (2 * WORLD_HALF) * c.width;
    for (const l of LOCATIONS) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(l.name, T(l.x) + 1, T(l.z) - 7); ctx.fillStyle = l.safe ? '#9f9' : l.danger >= 3 ? '#f99' : '#fff'; ctx.fillText(l.name, T(l.x), T(l.z) - 8); }
  }
  drawMapDynamic() {
    const c = document.getElementById('mapov'); if (!c) return;
    const ctx = c.getContext('2d'); ctx.clearRect(0, 0, c.width, c.height);
    const T = (x) => (x + WORLD_HALF) / (2 * WORLD_HALF) * c.width;
    const p = this.g.player;
    const bed = this.g.state.spawn && this.g.build.pieces.find(x => x.id === this.g.state.spawn);
    if (bed) { ctx.fillStyle = '#60c0ff'; ctx.beginPath(); ctx.arc(T(bed.x), T(bed.z), 5, 0, 7); ctx.fill(); }
    ctx.fillStyle = 'rgba(200,170,120,0.9)'; for (const pc of this.g.build.pieces) ctx.fillRect(T(pc.x) - 1, T(pc.z) - 1, 2, 2);
    for (const b of this.g.bags) if (b.important) { ctx.fillStyle = '#ffa020'; ctx.fillText('☠', T(b.x), T(b.z)); }
    const t = this.g.questTarget();
    if (t) { ctx.strokeStyle = '#ff5050'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(T(t.x), T(t.z), 9, 0, 7); ctx.stroke(); ctx.fillStyle = '#ff5050'; ctx.fillText(t.label, T(t.x), T(t.z) + 22); }
    ctx.save(); ctx.translate(T(p.pos.x), T(p.pos.z)); ctx.rotate(-p.yaw + Math.PI);
    ctx.fillStyle = '#e8c050'; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  // ---------- storage ----------
  openStorage(items, label, onTake, onClose) {
    if (this.open) this.closeAll();
    this.storageItems = items; this.storageLabel = label; this.onTake = onTake; this.storageClose = onClose;
    this.open = 'storage'; $('#storage').classList.remove('hidden'); this.g.unlockPointer();
    this.renderStorage();
  }
  renderStorage() {
    const s = $('#storage .body'); s.innerHTML = '';
    const a = el('div', 'col'); a.appendChild(el('h3', '', this.storageLabel));
    const ga = el('div', 'grid small'); this.storageItems.forEach((_, i) => ga.appendChild(this.slotEl(this.storageItems, i, 'st'))); a.appendChild(ga);
    const take = el('button', 'wide', 'Take All [click]'); take.onclick = () => { for (let i = 0; i < this.storageItems.length; i++) if (this.storageItems[i]) this.transfer(this.storageItems, i); };
    a.appendChild(take);
    const b = el('div', 'col'); b.appendChild(el('h3', '', 'Backpack'));
    const gb = el('div', 'grid'); this.g.inv.slots.forEach((_, i) => gb.appendChild(this.slotEl(this.g.inv.slots, i, 'inv'))); b.appendChild(gb);
    s.append(a, b);
    s.appendChild(el('p', 'hint', 'Click an item to transfer it. Drag to place precisely.'));
  }
  // ---------- dialog ----------
  openDialog(npc) {
    if (this.open) this.closeAll();
    this.open = 'dialog'; this.npc = npc; $('#dialog').classList.remove('hidden'); this.g.unlockPointer();
    this.renderDialog('main');
  }
  renderDialog(view) {
    const g = this.g, npc = this.npc, q = g.quests, d = npc.def;
    const box = $('#dialog .body'); box.innerHTML = '';
    box.appendChild(el('div', 'who', `<b>${d.name}</b> <small>${d.title}</small>`));
    const opts = el('div', 'opts');
    const opt = (t, f) => { const b = el('button', '', t); b.onclick = f; opts.appendChild(b); };
    if (view === 'main') {
      let text = { marcus: "Keep your head down out there. Haven is safe as long as we stick together.", rosa: "Scrap talks, friend. What are you buying?", ellis: "Let me take a look at you. Infection spreads fast out here." }[npc.id];
      const act = q.active && q.def(q.active);
      if (act && act.giver === npc.id) {
        if (q.complete()) { text = `You did it. ${act.name} — that's done. Here, you've earned this.`; opt('✔ Complete quest', () => { q.turnIn(); this.renderDialog('main'); }); }
        else text = `How's it going with "${act.name}"? ` + act.obj.filter((o, i) => !q.objDone(act, i)).map(o => o.label).join(', ') + ' still to do.';
      }
      const nq = q.nextFor(npc.id);
      if (nq) { text = nq.text; opt(`❗ Accept: ${nq.name}`, () => { q.accept(nq); this.renderDialog('main'); }); }
      if (g.quests.done.includes('q10') && npc.id === 'marcus') text = "You did it. The whole camp heard the reply. Evac is coming... until then, we keep Haven standing. Thank you.";
      box.appendChild(el('p', 'say', text));
      if (npc.id === 'rosa') opt('🛒 Trade', () => this.renderDialog('trade'));
      if (npc.id === 'ellis') opt(`⛑ Treat wounds (10 scrap)`, () => { if (!g.inv.has('scrap', 10)) { this.toast('Not enough scrap'); return; } g.inv.remove('scrap', 10); const p = g.player; p.stats.hp = p.maxHp; p.status.bleed = 0; p.status.sick = 0; this.toast('Doc Ellis patches you up. Fully healed.'); g.audio.play('pickup'); });
      if (npc.id === 'marcus') opt('❓ Any advice?', () => { box.querySelector('.say').textContent = ["Trees for wood, rocks for stone, the tall grass for fiber. A stone axe makes chopping much faster.", "Build near Haven if you're unsure. The infected get bolder at night and in the bigger towns.", "Hides from deer and wolves make warm clothes. You'll need them on the mountain.", "Iron ore shows up in the rocky hills, rusty-looking stones. You'll need a pickaxe.", "Keep a bed in your shelter. Waking up there beats crawling back from Haven."][Math.floor(Math.random() * 5)]; });
      opt('👋 Goodbye', () => this.closeAll());
    } else if (view === 'trade') {
      box.appendChild(el('p', 'say', `You have <b>${g.inv.count('scrap')} 🔩 scrap</b>.`));
      const t = el('div', 'trade');
      const buy = el('div', 'col'); buy.appendChild(el('h4', '', 'Buy'));
      for (const tr of TRADES) {
        const row = el('div', 'trow', `<span>${ITEMS[tr.item].icon} ${tr.qty}× ${ITEMS[tr.item].name}</span><span>${tr.price} 🔩</span>`);
        const b = el('button', '', 'Buy'); b.disabled = g.inv.count('scrap') < tr.price;
        b.onclick = () => { if (!g.inv.has('scrap', tr.price)) return; g.inv.remove('scrap', tr.price); g.inv.addOrDrop(tr.item, tr.qty); g.audio.play('pickup'); this.renderDialog('trade'); };
        row.appendChild(b); buy.appendChild(row);
      }
      const sell = el('div', 'col'); sell.appendChild(el('h4', '', 'Sell'));
      for (const id in SELLS) {
        const n = g.inv.count(id); if (!n) continue;
        const row = el('div', 'trow', `<span>${ITEMS[id].icon} ${ITEMS[id].name} (${n})</span><span>${SELLS[id]} 🔩 ea</span>`);
        const b = el('button', '', 'Sell 1'); b.onclick = () => { g.inv.remove(id, 1); g.inv.add('scrap', SELLS[id]); g.audio.play('click'); this.renderDialog('trade'); };
        const b2 = el('button', '', 'All'); b2.onclick = () => { g.inv.remove(id, n); g.inv.add('scrap', SELLS[id] * n); g.audio.play('click'); this.renderDialog('trade'); };
        row.append(b, b2); sell.appendChild(row);
      }
      if (sell.children.length === 1) sell.appendChild(el('p', 'hint', 'Nothing Rosa wants.'));
      t.append(buy, sell); box.appendChild(t);
      opt('⬅ Back', () => this.renderDialog('main'));
    }
    box.appendChild(opts);
  }
  // ---------- build menu ----------
  showBuildMenu() { $('#buildmenu').classList.remove('hidden'); this.renderBuildMenu(); }
  hideBuildMenu() { $('#buildmenu').classList.add('hidden'); }
  buildList() { return BUILD_ORDER.filter(k => BUILDABLES[k].cat === this.buildCat); }
  renderBuildMenu() {
    const g = this.g, m = $('#buildmenu');
    const cats = ['Structure', 'Defense', 'Utility'];
    let h = `<div class="cats">${cats.map(c => `<button class="${c === this.buildCat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('')}<span class="hint">Shift+Wheel / 1-8 select · R rotate · G snap · X demolish · B exit</span></div><div class="items">`;
    this.buildList().forEach((k, i) => { const B = BUILDABLES[k]; const can = g.inv.hasAll(B.cost); h += `<div class="bi ${k === g.build.sel ? 'sel' : ''} ${can ? '' : 'no'}" data-k="${k}"><span class="k">${i + 1}</span><span class="ic">${B.icon}</span><span class="nm">${B.name}</span><span class="cost">${Object.entries(B.cost).map(([c, v]) => `${ITEMS[c].icon}${v}`).join(' ')}</span></div>`; });
    h += '</div><div class="status"></div>';
    m.innerHTML = h;
    m.querySelectorAll('.cats button').forEach(b => b.onclick = () => { this.buildCat = b.dataset.c; const l = this.buildList(); g.build.select(l[0]); this.renderBuildMenu(); });
    m.querySelectorAll('.bi').forEach(b => b.onclick = () => { g.build.select(b.dataset.k); this.renderBuildMenu(); });
  }
  pickBuild(i) { const l = this.buildList(); if (l[i]) { this.g.build.select(l[i]); this.renderBuildMenu(); } }
  cycleBuild(d) { const l = this.buildList(); let i = l.indexOf(this.g.build.sel); i = (i + d + l.length) % l.length; this.g.build.select(l[i]); this.renderBuildMenu(); }
  buildStatus(B, reason, snap) {
    const s = $('#buildmenu .status'); if (!s) return;
    const txt = `<b>${B.name}</b> — ${reason ? `<span class="bad">${reason}</span>` : '<span class="good">Click to build</span>'} · ${snap ? 'Snap' : 'Free'}`;
    if (txt !== this._bs) { s.innerHTML = txt; this._bs = txt; }
    const can = this.g.inv.hasAll(B.cost);
    if (this._bcan !== JSON.stringify(this.g.inv.slots.map(x => x && x.n))) { this._bcan = JSON.stringify(this.g.inv.slots.map(x => x && x.n)); this.renderBuildMenu(); }
  }
  // ---------- overlays ----------
  fadeSleep(cb) { const f = $('#fade'); f.textContent = 'Sleeping...'; f.classList.add('on'); setTimeout(() => { cb(); setTimeout(() => f.classList.remove('on'), 600); }, 1300); }
  cinematic(lines, done) {
    const c = $('#cinematic'); c.classList.remove('hidden'); let i = 0; let t0 = performance.now();
    const show = () => { c.innerHTML = `<p>${lines[i]}</p><small>click or press any key</small>`; t0 = performance.now(); };
    const next = () => { if (performance.now() - t0 < 350) return; i++; if (i >= lines.length) { c.classList.add('hidden'); window.removeEventListener('keydown', next); c.onclick = null; this.cinematicNext = null; done && done(); } else show(); };
    show(); c.onclick = next; this.cinematicNext = next; window.addEventListener('keydown', next);
  }
}
