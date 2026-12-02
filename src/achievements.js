// Achievements and lifetime statistics. Each achievement watches a statistic; unlocking one pays out XP and scrap.
const LIST = [
  { id: 'first_night', name: 'First Night', desc: 'Survive until day 2', stat: 'day', n: 2 },
  { id: 'week', name: 'Hardened', desc: 'Survive until day 7', stat: 'day', n: 7 },
  { id: 'lumber', name: 'Lumberjack', desc: 'Fell 25 trees', stat: 'trees', n: 25 },
  { id: 'miner', name: 'Prospector', desc: 'Mine 50 rock and ore nodes', stat: 'rocks', n: 50 },
  { id: 'hunter', name: 'Wildlife Expert', desc: 'Hunt 15 animals', stat: 'animals', n: 15 },
  { id: 'bear', name: 'Apex', desc: 'Kill a bear', stat: 'bears', n: 1 },
  { id: 'angler', name: 'Angler', desc: 'Catch 10 fish', stat: 'fish', n: 10 },
  { id: 'cleaner', name: 'Street Sweeper', desc: 'Kill 100 infected', stat: 'infected', n: 100 },
  { id: 'raiders', name: 'Raider Bane', desc: 'Kill 25 raiders', stat: 'bandits', n: 25 },
  { id: 'parry', name: 'Riposte', desc: 'Land 10 perfect parries', stat: 'parries', n: 10 },
  { id: 'scav', name: 'Master Scavenger', desc: 'Search 75 containers', stat: 'loot', n: 75 },
  { id: 'crafter', name: 'Tinkerer', desc: 'Craft 50 items', stat: 'crafted', n: 50 },
  { id: 'builder', name: 'Master Builder', desc: 'Place 60 structures', stat: 'built', n: 60 },
  { id: 'wheels', name: 'First Vehicle', desc: 'Get an abandoned car running', stat: 'vehicles', n: 1 },
  { id: 'fleet', name: 'Collector', desc: 'Recover 4 vehicles', stat: 'vehicles', n: 4 },
  { id: 'mechanic', name: 'Grease Monkey', desc: 'Install 4 vehicle upgrades', stat: 'mods', n: 4 },
  { id: 'roadtrip', name: 'Road Trip', desc: 'Drive 10 km', stat: 'driven', n: 10000 },
  { id: 'walker', name: 'Long Walk', desc: 'Travel 25 km on foot', stat: 'walked', n: 25000 },
  { id: 'explorer', name: 'World Explorer', desc: 'Discover every location', stat: 'discovered', n: 14 },
  { id: 'reader', name: 'Archivist', desc: 'Find every note', stat: 'notes', n: 19 },
  { id: 'savior', name: 'Good Samaritan', desc: 'Rescue a survivor', stat: 'rescued', n: 1 },
  { id: 'haven', name: 'Settlement Founder', desc: 'Bring all 8 survivors to Haven', stat: 'rescued', n: 8 },
  { id: 'drops', name: 'Air Mail', desc: 'Loot 3 supply drops', stat: 'drops', n: 3 },
  { id: 'bounty', name: 'Bounty Hunter', desc: 'Complete 10 bounties', stat: 'bounties', n: 10 },
  { id: 'donor', name: 'Pulling Together', desc: 'Donate 300 supplies to Haven', stat: 'donated', n: 300 },
  { id: 'town', name: 'From Camp to Town', desc: 'Build every Haven project', stat: 'projects', n: 6 },
  { id: 'hero', name: 'Hero of Haven', desc: 'Reach the highest reputation', stat: 'reptier', n: 4 },
  { id: 'helper', name: 'Good Neighbour', desc: 'Fulfil 5 resident requests', stat: 'requests', n: 5 },
  { id: 'bunker', name: 'Into the Dark', desc: 'Restore power in Bunker 7', stat: 'bunkerpower', n: 1 },
  { id: 'warden', name: 'Specimen W', desc: 'Kill the Warden', stat: 'warden', n: 1 },
  { id: 'story', name: 'The Last Broadcast', desc: 'Finish the story', stat: 'story', n: 10 },
];

export class Achievements {
  constructor(game) {
    this.game = game; this.list = LIST;
    const ev = game.events;
    ev.on('kill', (type) => { const t = type === 'infected' ? 'infected' : type === 'bandit' ? 'bandits' : 'animals'; this.add(t); if (type === 'bear') this.add('bears'); });
    ev.on('craft', (id, n) => this.add('crafted', n || 1));
    ev.on('build', () => this.add('built'));
    ev.on('loot', () => this.add('loot'));
    ev.on('fish', (id) => { if (id !== 'old_boot') this.add('fish'); });
    ev.on('airdrop', () => this.add('drops'));
    ev.on('rescue', () => this.set('rescued', game.events2.ev.survivors.length));
    ev.on('parry', () => this.add('parries'));
    ev.on('harvest', (kind) => this.add(kind === 'tree' ? 'trees' : 'rocks'));
    ev.on('bounty', () => this.add('bounties'));
    ev.on('vehicle', () => this.set('vehicles', Object.values(game.state.vehicles || {}).filter(v => v.moved).length));
    ev.on('mod', () => this.add('mods'));
    ev.on('donate', (n) => this.add('donated', n));
    ev.on('project', () => this.set('projects', game.haven.builtCount()));
    ev.on('reptier', (t) => this.set('reptier', t));
    ev.on('request', () => this.add('requests'));
    ev.on('bunkerpower', () => this.set('bunkerpower', 1));
    ev.on('warden', () => this.set('warden', 1));
    this.t = 0;
  }
  get s() { const st = this.game.state; st.ach = st.ach || { stats: {}, got: {} }; return st.ach; }
  add(k, n = 1) { this.s.stats[k] = (this.s.stats[k] || 0) + n; this.check(); }
  set(k, v) { this.s.stats[k] = Math.max(this.s.stats[k] || 0, v); this.check(); }
  check() {
    const s = this.s;
    for (const a of LIST) if (!s.got[a.id] && (s.stats[a.stat] || 0) >= a.n) {
      s.got[a.id] = this.game.state.time;
      const g = this.game; g.addXP(50); g.inv.addOrDrop('scrap', 10);
      g.ui.banner('Achievement', `${a.name} · +50 XP`); g.audio.play('levelup');
    }
  }
  // distance travelled and periodic stats
  update(dt) {
    const g = this.game, p = g.player.pos;
    if (this.last) {
      const d = Math.hypot(p.x - this.last.x, p.z - this.last.z);
      if (d < 40) { if (g.vehicles.driving) this.s.stats.driven = (this.s.stats.driven || 0) + d; else this.s.stats.walked = (this.s.stats.walked || 0) + d; }
    }
    this.last = { x: p.x, z: p.z };
    this.t -= dt; if (this.t > 0) return; this.t = 3;
    const ev = g.events2.ev;
    this.set('day', g.env.dayNumber()); this.set('discovered', Object.keys(ev.discovered).length); this.set('notes', Object.keys(g.state.notes || {}).length); this.set('story', g.quests.done.length);
    this.check();
  }
  statRows(stat) {
    const s = this.s.stats, km = (m) => `${((m || 0) / 1000).toFixed(1)} km`;
    return stat('Distance on foot', km(s.walked)) + stat('Distance driven', km(s.driven)) + stat('Infected killed', s.infected || 0) + stat('Raiders killed', s.bandits || 0) + stat('Animals hunted', s.animals || 0) + stat('Fish caught', s.fish || 0) + stat('Trees felled', s.trees || 0) + stat('Containers searched', s.loot || 0) + stat('Supply drops looted', s.drops || 0) + stat('Bounties completed', s.bounties || 0);
  }
  render(el) {
    const s = this.s, box = el('div', 'col');
    const got = LIST.filter(a => s.got[a.id]).length;
    box.appendChild(el('h4', '', `Achievements ${got} / ${LIST.length}`));
    const grid = el('div', 'achs');
    for (const a of LIST) {
      const have = !!s.got[a.id], v = Math.min(a.n, Math.floor(s.stats[a.stat] || 0));
      grid.appendChild(el('div', 'ach card' + (have ? '' : ' locked'), `<div class="medal">${have ? '★' : '?'}</div><div><b>${a.name}</b><small>${a.desc}${have ? '' : ` · ${a.n > 1000 ? (v / 1000).toFixed(1) + '/' + a.n / 1000 + ' km' : v + '/' + a.n}`}</small></div>`));
    }
    box.appendChild(grid);
    return box;
  }
}
