// Versioned, validated save format with a rolling backup (see save-systems skill).
// localStorage writes are atomic per key, so "temp + rename" becomes "keep the previous save as .bak".
import { store } from './store.js';

export const SAVE_KEY = 'afterthefall_save_v1'; // storage key stays stable; the schema version lives inside
export const SAVE_VERSION = 2;

// Each migration is a pure function from version n to n+1. Never delete one.
const MIGRATIONS = {
  1: (d) => { // v1 -> v2: food spoilage clock, explicit versions
    d.state = d.state || {};
    if (d.state.spoilAt === undefined) d.state.spoilAt = d.state.time ?? 480;
    d.state.unlocks = d.state.unlocks || {};
    return d;
  },
};

export function validate(d) {
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  if (!d || typeof d !== 'object') throw new Error('not an object');
  if (!d.state || !num(d.state.time)) throw new Error('missing state.time');
  if (!d.player || !num(d.player.x) || !num(d.player.y) || !num(d.player.z)) throw new Error('bad player position');
  if (!d.inv || !Array.isArray(d.inv.slots)) throw new Error('missing inventory');
  if (!Array.isArray(d.pieces || [])) throw new Error('bad structures');
  return d;
}

// Returns { data } on success, or { error } with a player-facing reason.
export function parseSave(raw) {
  let d = JSON.parse(raw);
  let v = Math.trunc(Number(d.v ?? 1));
  if (v > SAVE_VERSION) return { error: `This save is from a newer version of the game (v${v}).`, newer: true };
  while (v < SAVE_VERSION) { d = MIGRATIONS[v](d); v++; d.v = v; }
  return { data: validate(d) };
}

export function readSave() {
  let firstError = null;
  for (const key of [SAVE_KEY, SAVE_KEY + '.bak']) {
    const raw = store.get(key); if (!raw) continue;
    try {
      const r = parseSave(raw);
      if (r.newer) return r; // never fall back past a newer save, and never overwrite it
      if (r.data) return { data: r.data, fromBackup: key !== SAVE_KEY, warning: firstError };
    } catch (e) { firstError = firstError || `Save was damaged (${e.message}).`; }
  }
  return { error: firstError };
}

export function writeSave(data) {
  data.v = SAVE_VERSION;
  const json = JSON.stringify(data);
  try { validate(JSON.parse(json)); } catch (e) { return { ok: false, error: 'refused to write an invalid save: ' + e.message }; }
  const prev = store.get(SAVE_KEY);
  if (prev) { try { parseSave(prev); store.set(SAVE_KEY + '.bak', prev); } catch (e) { /* keep the older good backup */ } }
  return { ok: store.set(SAVE_KEY, json) };
}

export function saveSummary() {
  const r = readSave();
  return r.data ? { day: Math.floor(r.data.state.time / 1440) + 1, level: r.data.level } : null;
}
