// Headless checks recommended by the gamedev agent skills (survival-crafting, save-systems, camera-systems).
// Run: node tests/run.mjs
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };

const { ITEMS, RECIPES, BUILDABLES, LOOT, QUESTS, TRADES, SELLS, freshTier } = await import('../src/data.js');
const { ageContainer, mergeFresh } = await import('../src/systems.js');
const { NODE_DEFS } = await import('../src/world.js').catch(() => ({ NODE_DEFS: null }));
const save = await import('../src/save.js');

let fails = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); if (!ok) fails++; };

// ---------- data integrity ----------
const refs = [];
for (const r of RECIPES) { refs.push(r.out, ...Object.keys(r.in)); if (r.unlock) refs.push(r.unlock); }
for (const b of Object.values(BUILDABLES)) refs.push(...Object.keys(b.cost));
for (const t of Object.values(LOOT)) for (const [id] of t) refs.push(id);
for (const q of QUESTS) { refs.push(...Object.keys(q.reward.items)); for (const o of q.obj) if (o.item) refs.push(o.item); }
for (const t of TRADES) refs.push(t.item); refs.push(...Object.keys(SELLS));
for (const it of Object.values(ITEMS)) if (it.unlock) refs.push(it.unlock); if (ITEMS.dirty_water.returns) refs.push(ITEMS.dirty_water.returns);
const missing = [...new Set(refs.filter((id) => !ITEMS[id]))];
check('every referenced item id exists', missing.length === 0, missing.join(', '));

// ---------- recipe reachability (survival-crafting step 7) ----------
// Sources available without crafting: world nodes, creature drops, loot, water, quest rewards, trader.
const base = new Set(['wood', 'stone', 'fiber', 'scrap', 'iron_ore', 'metal', 'berries', 'mushroom', 'raw_meat', 'leather', 'cloth', 'potato', 'dirty_water']);
for (const t of Object.values(LOOT)) for (const [id] of t) base.add(id);
for (const q of QUESTS) for (const id of Object.keys(q.reward.items)) base.add(id);
for (const t of TRADES) base.add(t.item);
['medical_supplies', 'radio_manual', 'transmitter_parts'].forEach((id) => base.add(id)); // quest containers
const have = new Set(base); let grew = true;
// tools that unlock new sources: a fishing rod catches fish
const TOOL_SOURCES = { fishing_rod: ['raw_fish', 'raw_trout', 'raw_catfish', 'old_boot'] };
while (grew) {
  grew = false;
  for (const r of RECIPES) if (!have.has(r.out) && Object.keys(r.in).every((k) => have.has(k))) { have.add(r.out); grew = true; }
  for (const t in TOOL_SOURCES) if (have.has(t)) for (const id of TOOL_SOURCES[t]) if (!have.has(id)) { have.add(id); grew = true; }
}
const unreachable = RECIPES.filter((r) => !have.has(r.out)).map((r) => r.out);
check('every craftable item is reachable from gatherable resources', unreachable.length === 0, unreachable.join(', '));
const selfRef = RECIPES.filter((r) => r.in[r.out]).map((r) => r.out);
check('no recipe consumes its own output', selfRef.length === 0, selfRef.join(', '));
const blueprintOk = RECIPES.filter((r) => r.unlock).every((r) => Object.values(ITEMS).some((i) => i.unlock === r.unlock && base.has(i.id)));
check('every blueprint-locked recipe has an obtainable blueprint', blueprintOk);
const stationOk = RECIPES.every((r) => !r.station || BUILDABLES[r.station]?.station === r.station);
check('every recipe station is buildable', stationOk);
// tool ladder: ore needs a pickaxe; the first pickaxe must not need ore
check('first pickaxe needs no iron', !Object.keys(RECIPES.find((r) => r.out === 'stone_pickaxe').in).some((k) => k === 'iron_ore' || k === 'metal'));

// ---------- needs pacing vs day length ----------
const DAY_MIN = 24; // real minutes per in-game day
const drain = { hunger: 0.045, thirst: 0.065 }; // per second, from game.js updateSurvival
for (const [k, r] of Object.entries(drain)) {
  for (const [mode, mul] of [['idle', 1], ['sprint', 1.6]]) {
    const toWarn = (100 - 25) / (r * mul) / 60, toEmpty = 100 / (r * mul) / 60;
    console.log(`      ${k.padEnd(6)} ${mode.padEnd(6)} full→warning ${toWarn.toFixed(1)} min, full→empty ${toEmpty.toFixed(1)} min (${(toEmpty / DAY_MIN).toFixed(2)} days)`);
  }
}
check('a full hunger bar lasts 1-2 in-game days at idle', 100 / drain.hunger / 60 / DAY_MIN >= 1 && 100 / drain.hunger / 60 / DAY_MIN <= 2);
const ratio = drain.thirst / drain.hunger;
check('thirst drains 1.3-2x faster than hunger', ratio >= 1.3 && ratio <= 2, ratio.toFixed(2) + 'x');

// ---------- spoilage ----------
const slots = [{ id: 'raw_meat', n: 4, f: 1 }, { id: 'berries', n: 2, f: 1 }, { id: 'wood', n: 10 }];
ageContainer(slots, ITEMS.raw_meat.spoil * 0.55);
check('raw meat is stale past half its shelf life', freshTier(slots[0].f) === 'stale', slots[0].f.toFixed(2));
ageContainer(slots, ITEMS.raw_meat.spoil * 0.3);
check('raw meat is spoiled below 20%', freshTier(slots[0].f) === 'spoiled', slots[0].f.toFixed(2));
ageContainer(slots, ITEMS.raw_meat.spoil * 0.2);
check('rotten meat turns into spoiled food, count kept', slots[0].id === 'spoiled_food' && slots[0].n === 4);
check('non-perishables never age', slots[2].f === undefined && slots[2].id === 'wood');
const st = { id: 'cooked_meat', n: 3, f: 0.2 }; mergeFresh(st, 1, 1); st.n += 1;
check('stack merge uses count-weighted freshness', Math.abs(st.f - 0.4) < 1e-9, st.f.toFixed(2));
const st2 = { id: 'cooked_meat', n: 1, f: 0.3 }; ageContainer([st2], 0, 0.5);
check('storage rate halves aging', (() => { const a = { id: 'raw_meat', n: 1, f: 1 }, b = { id: 'raw_meat', n: 1, f: 1 }; ageContainer([a], 100); ageContainer([b], 100, 0.5); return Math.abs((1 - b.f) * 2 - (1 - a.f)) < 1e-9; })());

// ---------- save system ----------
const mk = (hp, time = 600) => ({ state: { time }, player: { x: 1.5, y: 2, z: -3, stats: { hp } }, inv: { slots: [{ id: 'wood', n: 5 }, null] }, pieces: [], level: 2 });
mem.clear();
check('first save writes', save.writeSave(mk(7)).ok);
check('second save writes and keeps a backup', save.writeSave(mk(4)).ok && !!mem.get(save.SAVE_KEY + '.bak'));
let r = save.readSave();
check('round trip restores fields and stamps version', r.data && r.data.player.stats.hp === 4 && r.data.player.x === 1.5 && r.data.v === save.SAVE_VERSION);
mem.set(save.SAVE_KEY, '{"v": 2, "sta'); // truncated primary
r = save.readSave();
check('truncated save falls back to the backup', r.data && r.fromBackup && r.data.player.stats.hp === 7);
mem.set(save.SAVE_KEY, JSON.stringify({ ...mk(9), v: save.SAVE_VERSION + 1 }));
r = save.readSave();
check('save from a newer version is refused, not half-loaded', r.newer === true && !r.data);
const v1 = mk(5); delete v1.state.spoilAt; v1.v = 1;
r = save.parseSave(JSON.stringify(v1));
check('v1 save migrates to the current schema', r.data.v === save.SAVE_VERSION && r.data.state.spoilAt === 600 && typeof r.data.state.unlocks === 'object');
const bad = mk(5); delete bad.player.x;
check('writer refuses to persist an invalid save', save.writeSave(bad).ok === false);

// ---------- camera smoothing is frame-rate independent ----------
const { damp } = await import('../src/player.js');
const lag = (fps) => { let cam = 0, tgt = 0; const dt = 1 / fps; for (let t = 0; t < 2; t += dt) { tgt += 10 * dt; cam += (tgt - cam) * damp(dt, 8); } return tgt - cam; };
const l30 = lag(30), l144 = lag(144);
check('camera follow lag is similar at 30 and 144 fps', Math.abs(l30 - l144) / l144 < 0.15, `${l30.toFixed(2)} m vs ${l144.toFixed(2)} m`);

// ---------- pathfinding (game-ai skill): A* cost must equal Dijkstra (h = 0) on random grids ----------
const { astar } = await import('../src/pathfind.js');
let seed = 12345; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let mismatches = 0, solved = 0, cornerCuts = 0;
for (let k = 0; k < 50; k++) {
  const w = 30, h = 30, walls = new Uint8Array(w * h).map(() => (rnd() < 0.28 ? 1 : 0));
  walls[0] = 0; walls[w * h - 1] = 0;
  const blocked = (i, j) => walls[j * w + i] === 1;
  const a = astar(w, h, [0, 0], [w - 1, h - 1], blocked), d = astar(w, h, [0, 0], [w - 1, h - 1], blocked, { heuristic: () => 0, maxExpand: 1e9 });
  if (!!a !== !!d || (a && Math.abs(a.cost - d.cost) > 1e-9)) mismatches++;
  if (a) { solved++; for (let q = 1; q < a.path.length; q++) { const [i0, j0] = a.path[q - 1], [i1, j1] = a.path[q]; if (i0 !== i1 && j0 !== j1 && (blocked(i1, j0) || blocked(i0, j1))) cornerCuts++; } }
}
check('A* matches Dijkstra cost on 50 random grids', mismatches === 0, `${solved} solvable, ${mismatches} mismatches`);
check('A* never cuts wall corners diagonally', cornerCuts === 0);
check('unreachable goal stops at the expansion cap', astar(40, 40, [0, 0], [39, 39], (i, j) => i === 20, { maxExpand: 500 }) === null);

console.log(fails ? `\n${fails} check(s) failed` : '\nAll checks passed');
process.exit(fails ? 1 : 0);
