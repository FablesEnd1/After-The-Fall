// Hand-drawn SVG item icons in one consistent style: flat fills, dark ink outline, a soft highlight.
const INK = '#1a1610';
const S = `stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"`;
const hi = (d) => `<path d="${d}" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="2" stroke-linecap="round"/>`;

const G = {
  log: (c = '#9a6a3c') => `<path d="M10 40 L44 18 Q52 14 55 21 Q58 28 50 32 L16 52 Q9 55 7 48 Q5 43 10 40Z" fill="${c}" ${S}/><ellipse cx="51" cy="25" rx="5.5" ry="7.5" transform="rotate(-32 51 25)" fill="#d8b47a" ${S}/><path d="M49.5 22.5 q3 1 2.5 5" fill="none" stroke="#8a6030" stroke-width="1.6"/>${hi('M14 43 L42 25')}`,
  rock: (c = '#8e8a82') => `<path d="M8 46 L14 26 L28 16 L46 20 L56 34 L52 48 L30 54Z" fill="${c}" ${S}/><path d="M28 16 L30 34 L14 26 M30 34 L56 34 M30 34 L30 54" fill="none" stroke="rgba(0,0,0,0.25)" stroke-width="2"/>${hi('M17 28 L27 21')}`,
  ore: () => G.rock('#6e6a64') + `<path d="M34 24 l6 2 -2 5 -6 -1Z M18 38 l5 1 -1 5 -5 -2Z M40 40 l6 0 0 5 -6 0Z" fill="#d08a40" stroke="${INK}" stroke-width="1.6"/>`,
  fiber: () => `<path d="M32 56 C30 40 22 28 12 18 M32 56 C32 38 34 24 30 8 M32 56 C34 42 42 30 52 20 M32 56 C28 46 20 42 10 40 M32 56 C38 48 46 46 56 46" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M32 56 C30 40 22 28 12 18 M32 56 C32 38 34 24 30 8 M32 56 C34 42 42 30 52 20 M32 56 C28 46 20 42 10 40 M32 56 C38 48 46 46 56 46" fill="none" stroke="#a8b050" stroke-width="3" stroke-linecap="round"/>`,
  scrap: () => `<path d="M32 10 l16 9 v18 l-16 9 l-16 -9 v-18Z" fill="#9a9a9a" ${S}/><circle cx="32" cy="28" r="7" fill="#5a5a5a" ${S}/><path d="M12 50 l10 -6 4 8 -10 4Z" fill="#a0603a" ${S}/>${hi('M20 21 L32 14')}`,
  ingot: () => `<path d="M10 42 L18 30 H46 L54 42Z" fill="#a8acb0" ${S}/><path d="M18 30 L22 20 H42 L46 30Z" fill="#c8ccd0" ${S}/><path d="M10 42 V48 H54 V42" fill="#7a7e82" ${S}/>${hi('M25 23 H40')}`,
  cloth: () => `<path d="M10 22 Q32 14 54 22 V44 Q32 52 10 44Z" fill="#b8a888" ${S}/><path d="M10 30 Q32 22 54 30 M10 37 Q32 29 54 37" fill="none" stroke="rgba(0,0,0,0.25)" stroke-width="2"/>${hi('M14 25 Q32 18 50 25')}`,
  hide: () => `<path d="M22 10 Q32 16 42 10 L46 20 Q56 22 54 32 Q52 40 46 42 L48 54 Q32 48 16 54 L18 42 Q12 40 10 32 Q8 22 18 20Z" fill="#9a6a44" ${S}/>${hi('M24 18 Q32 22 40 18')}`,
  rope: () => `<ellipse cx="32" cy="34" rx="20" ry="16" fill="#c4a066" ${S}/><ellipse cx="32" cy="34" rx="12" ry="9" fill="none" ${S}/><ellipse cx="32" cy="34" rx="5" ry="4" fill="#3a2a1a" ${S}/><path d="M50 40 Q58 50 52 56" fill="none" ${S}/>`,
  lumps: (c = '#2c2a28') => `<path d="M12 46 l6 -12 10 2 2 12 -10 4Z M28 50 l4 -14 12 -2 6 12 -8 8Z M22 32 l8 -12 10 4 -2 10 -12 2Z" fill="${c}" ${S}/>`,
  powder: () => `<path d="M8 50 Q32 22 56 50Z" fill="#4a4440" ${S}/><path d="M40 18 l3 6 6 -2 -4 5 5 4 -7 0 -1 7 -3 -6 -6 3 3 -6 -6 -4 7 0Z" fill="#ffb030" stroke="${INK}" stroke-width="1.6"/>`,
  flask: () => `<path d="M26 8 H38 V24 L52 50 Q54 56 48 56 H16 Q10 56 12 50 L26 24Z" fill="#d0e0e8" ${S}/><path d="M19 40 H45 L50 50 Q51 53 48 53 H16 Q13 53 14 50Z" fill="#7ac850"/><path d="M26 8 H38" ${S}/>`,
  chip: () => `<rect x="16" y="16" width="32" height="32" rx="3" fill="#2a5a3a" ${S}/><rect x="24" y="24" width="16" height="16" fill="#1a1a1a" ${S}/><path d="M22 10 v6 M32 10 v6 M42 10 v6 M22 48 v6 M32 48 v6 M42 48 v6 M10 22 h6 M10 32 h6 M10 42 h6 M48 22 h6 M48 32 h6 M48 42 h6" stroke="#c8a040" stroke-width="3"/>`,
  tape: () => `<circle cx="32" cy="32" r="20" fill="#9aa0a6" ${S}/><circle cx="32" cy="32" r="9" fill="#2a2a2a" ${S}/><path d="M50 40 L58 52 L50 54" fill="#9aa0a6" ${S}/>${hi('M20 22 Q26 16 34 15')}`,
  bottle: (liq) => `<path d="M27 6 H37 V16 Q46 20 46 30 V52 Q46 58 40 58 H24 Q18 58 18 52 V30 Q18 20 27 16Z" fill="rgba(210,230,240,0.75)" ${S}/>${liq ? `<path d="M19.5 34 H44.5 V52 Q44.5 56.5 40 56.5 H24 Q19.5 56.5 19.5 52Z" fill="${liq}"/>` : ''}<rect x="26" y="3" width="12" height="5" rx="1" fill="#3a6aa0" ${S}/>${hi('M22 30 V48')}`,
  berries: () => `<path d="M32 14 Q36 6 46 8" fill="none" ${S}/><path d="M34 12 Q44 2 52 12 Q42 18 34 12Z" fill="#5a8a3a" ${S}/>` + [[22, 34], [36, 30], [30, 46], [44, 42], [18, 48]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="#4a3aa0" ${S}/><circle cx="${x - 3}" cy="${y - 3}" r="2" fill="rgba(255,255,255,0.6)"/>`).join(''),
  mushroom: () => `<path d="M24 34 H40 L42 54 Q32 58 22 54Z" fill="#ece4d0" ${S}/><path d="M8 34 Q10 12 32 10 Q54 12 56 34Z" fill="#b04a2a" ${S}/><circle cx="22" cy="24" r="3" fill="#f0e0c8"/><circle cx="38" cy="18" r="3" fill="#f0e0c8"/><circle cx="44" cy="28" r="2.5" fill="#f0e0c8"/>`,
  meat: (c = '#c84040', bone = true) => `<path d="M14 30 Q12 14 30 12 Q48 12 50 28 Q52 44 36 48 Q22 50 14 30Z" fill="${c}" ${S}/>${bone ? `<path d="M42 44 L52 54" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M42 44 L52 54" stroke="#f0e8d8" stroke-width="4" stroke-linecap="round"/><circle cx="54" cy="52" r="4" fill="#f0e8d8" ${S}/>` : ''}<path d="M22 24 Q30 20 38 26" fill="none" stroke="rgba(255,255,255,0.4)" stroke-width="3"/>`,
  potato: (c = '#c8a060') => `<path d="M12 34 Q10 18 28 14 Q50 10 54 28 Q56 46 34 50 Q14 52 12 34Z" fill="${c}" ${S}/><circle cx="26" cy="26" r="1.8" fill="#6a4a2a"/><circle cx="40" cy="36" r="1.8" fill="#6a4a2a"/><circle cx="30" cy="40" r="1.5" fill="#6a4a2a"/>`,
  bowl: () => `<path d="M8 30 H56 Q54 52 32 54 Q10 52 8 30Z" fill="#9a6a3a" ${S}/><ellipse cx="32" cy="30" rx="24" ry="6" fill="#b85a2a" ${S}/><path d="M24 22 Q26 14 22 8 M34 22 Q36 14 32 8" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="2.5"/>`,
  can: (c = '#c8a040', label = '#a83a2a') => `<rect x="16" y="12" width="32" height="42" rx="4" fill="#b8bcc0" ${S}/><rect x="16" y="22" width="32" height="22" fill="${c}" ${S}/><circle cx="32" cy="33" r="6" fill="${label}"/><ellipse cx="32" cy="12" rx="16" ry="3" fill="#d8dce0" ${S}/>`,
  pack: () => `<path d="M14 14 L50 10 L54 50 L18 54Z" fill="#6a7048" ${S}/><path d="M16 22 L51 18" stroke="${INK}" stroke-width="2"/><rect x="24" y="28" width="18" height="12" fill="#e8e0b8" ${S}/>`,
  fish: (c = '#8aa0a8', belly = '#d8d8c8') => `<path d="M6 32 Q22 14 42 24 L56 14 L54 32 L56 50 L42 40 Q22 50 6 32Z" fill="${c}" ${S}/><path d="M12 34 Q24 44 40 38" fill="none" stroke="${belly}" stroke-width="3"/><circle cx="16" cy="29" r="2.5" fill="${INK}"/>`,
  boot: () => `<path d="M18 8 H36 V36 L54 42 Q58 46 54 52 H14 Q12 30 18 8Z" fill="#5a4030" ${S}/><path d="M14 52 H54" stroke="${INK}" stroke-width="5"/>`,
  bandage: () => `<rect x="8" y="22" width="48" height="20" rx="6" fill="#f0ece0" transform="rotate(-30 32 32)" ${S}/><rect x="24" y="24" width="16" height="16" rx="2" fill="#e0c8a8" transform="rotate(-30 32 32)"/>`,
  herb: () => `<path d="M32 56 V20" ${S} fill="none"/><path d="M32 30 Q14 26 12 10 Q28 12 32 30Z M32 38 Q50 34 54 18 Q38 18 32 38Z M32 22 Q28 10 32 4 Q36 10 32 22Z" fill="#5a9a40" ${S}/>`,
  pills: () => `<rect x="10" y="24" width="40" height="16" rx="8" fill="#e8e8e8" transform="rotate(-35 30 32)" ${S}/><path d="M30 18 L30 46" transform="rotate(-35 30 32)" stroke="${INK}" stroke-width="2.4"/><rect x="10" y="24" width="20" height="16" rx="8" fill="#c83a3a" transform="rotate(-35 30 32)" ${S}/><circle cx="48" cy="48" r="7" fill="#f0f0f0" ${S}/>`,
  medkit: () => `<rect x="8" y="18" width="48" height="36" rx="5" fill="#e8e8e4" ${S}/><path d="M24 18 V12 H40 V18" fill="none" ${S}/><path d="M28 26 H36 V32 H42 V40 H36 V46 H28 V40 H22 V32 H28Z" fill="#d03030" stroke="${INK}" stroke-width="1.8"/>`,
  axe: (head = '#8a8a82') => `<path d="M18 56 L42 12" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M18 56 L42 12" stroke="#a06a3a" stroke-width="4" stroke-linecap="round"/><path d="M36 14 Q48 4 58 14 Q52 28 40 26Z" fill="${head}" ${S}/>${hi('M44 12 Q50 9 55 13')}`,
  pick: (head = '#8a8a82') => `<path d="M20 56 L40 14" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M20 56 L40 14" stroke="#a06a3a" stroke-width="4" stroke-linecap="round"/><path d="M14 18 Q38 2 58 22 Q40 14 14 18Z" fill="${head}" ${S}/>`,
  hammer: () => `<path d="M22 56 L38 22" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M22 56 L38 22" stroke="#a06a3a" stroke-width="4" stroke-linecap="round"/><rect x="24" y="8" width="30" height="14" rx="2" fill="#9aa0a6" transform="rotate(25 39 15)" ${S}/>`,
  torch: () => `<path d="M24 58 L34 26" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M24 58 L34 26" stroke="#8a5a2a" stroke-width="4" stroke-linecap="round"/><path d="M36 26 Q22 18 32 4 Q34 12 40 10 Q48 20 36 26Z" fill="#ff9a30" ${S}/><path d="M35 23 Q30 18 34 11 Q38 17 35 23Z" fill="#ffe070"/>`,
  club: (c = '#a07040') => `<path d="M16 54 L44 14" stroke="${INK}" stroke-width="12" stroke-linecap="round"/><path d="M16 54 L44 14" stroke="${c}" stroke-width="8" stroke-linecap="round"/><path d="M20 48 L16 54" stroke="#3a2a1a" stroke-width="6" stroke-linecap="round"/>`,
  spear: () => `<path d="M12 58 L46 14" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="M12 58 L46 14" stroke="#a07040" stroke-width="3" stroke-linecap="round"/><path d="M44 18 L56 4 L50 22Z" fill="#9a9a92" ${S}/>`,
  machete: () => `<path d="M12 54 L22 44" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M12 54 L22 44" stroke="#2a2a2a" stroke-width="5" stroke-linecap="round"/><path d="M20 42 L50 10 Q58 8 56 18 L28 48Z" fill="#c8ccd0" ${S}/>${hi('M26 40 L48 16')}`,
  bow: () => `<path d="M18 8 Q50 32 18 56" fill="none" stroke="${INK}" stroke-width="7"/><path d="M18 8 Q50 32 18 56" fill="none" stroke="#a06a3a" stroke-width="4"/><path d="M18 8 L18 56" stroke="#e0d8c8" stroke-width="1.6"/>`,
  arrow: (c = '#a07040') => `<path d="M10 54 L52 12" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M10 54 L52 12" stroke="${c}" stroke-width="2.4"/><path d="M46 12 L56 8 L52 18Z" fill="#9a9a92" ${S}/><path d="M10 54 l-2 -8 6 2 M10 54 l8 2 -2 -6" fill="#d84a3a" ${S}/>`,
  crossbow: () => `<path d="M12 52 L44 20" stroke="${INK}" stroke-width="9" stroke-linecap="round"/><path d="M12 52 L44 20" stroke="#7a5030" stroke-width="5" stroke-linecap="round"/><path d="M22 10 Q48 12 54 40" fill="none" stroke="${INK}" stroke-width="6"/><path d="M22 10 Q48 12 54 40" fill="none" stroke="#8a8e92" stroke-width="3"/><path d="M22 10 L54 40" stroke="#e0d8c8" stroke-width="1.4"/>`,
  pistol: () => `<path d="M10 18 H50 V30 H30 L26 52 H14 L18 30 H10Z" fill="#3a3a3a" ${S}/><path d="M30 30 Q32 38 38 34" fill="none" ${S}/>${hi('M14 22 H46')}`,
  rifle: () => `<path d="M4 34 H40 L48 30 H60 V36 H48 L44 40 H24 L20 50 H8 L12 40 H4Z" fill="#6a4a2a" ${S}/><rect x="22" y="24" width="16" height="6" rx="2" fill="#1a1a1a" ${S}/><path d="M40 33 H60" stroke="#2a2a2a" stroke-width="3"/>`,
  shotgun: () => `<path d="M4 30 H58 V36 H40 L36 42 H22 L18 54 H8 L12 40 H4Z" fill="#5a3a20" ${S}/><path d="M24 30 H58" stroke="#2a2a2a" stroke-width="4"/><rect x="30" y="36" width="10" height="5" fill="#3a2a1a" ${S}/>`,
  bullet: (c = '#c8a040', n = 3) => Array.from({ length: n }, (_, i) => { const x = 16 + i * 12; return `<path d="M${x} 52 V26 Q${x} 14 ${x + 4} 10 Q${x + 8} 14 ${x + 8} 26 V52Z" fill="${c}" ${S}/><rect x="${x}" y="44" width="8" height="8" fill="#a07a30" ${S}/>`; }).join(''),
  shell: () => [[14, 0], [30, 0]].map(([x]) => `<rect x="${x}" y="14" width="14" height="30" rx="2" fill="#c83a2a" ${S}/><rect x="${x}" y="42" width="14" height="10" fill="#c8a040" ${S}/>`).join(''),
  hat: (c = '#8a2a22') => `<path d="M12 40 Q12 12 32 12 Q52 12 52 40Z" fill="${c}" ${S}/><rect x="10" y="38" width="44" height="10" rx="4" fill="${c}" ${S}/><path d="M22 18 V38 M32 14 V38 M42 18 V38" stroke="rgba(0,0,0,0.25)" stroke-width="2"/>`,
  helmet: (c = '#4a5a3a') => `<path d="M8 42 Q8 10 32 10 Q56 10 56 42 Z" fill="${c}" ${S}/><path d="M4 42 H60 V46 H4Z" fill="${c}" ${S}/>${hi('M18 22 Q26 14 36 14')}`,
  jacket: (c = '#7a5a3a') => `<path d="M22 8 L32 14 L42 8 L56 18 L50 30 L46 28 V56 H18 V28 L14 30 L8 18Z" fill="${c}" ${S}/><path d="M32 14 V56" stroke="${INK}" stroke-width="2"/>`,
  vest: (c = '#5a6048') => `<path d="M20 8 H28 L32 16 L36 8 H44 L50 20 V56 H14 V20Z" fill="${c}" ${S}/><rect x="18" y="30" width="10" height="10" fill="rgba(0,0,0,0.25)" ${S}/><rect x="36" y="30" width="10" height="10" fill="rgba(0,0,0,0.25)" ${S}/>`,
  pants: (c = '#5a4a3a') => `<path d="M16 8 H48 L52 56 H36 L32 26 L28 56 H12Z" fill="${c}" ${S}/><path d="M16 14 H48" stroke="${INK}" stroke-width="2"/>`,
  boots: (c = '#5a3a20') => `<path d="M10 14 H24 V40 L32 44 V54 H8Z M34 14 H48 V40 L56 44 V54 H32" fill="${c}" ${S}/>`,
  scroll: () => `<path d="M14 12 H46 V52 H14Z" fill="#3a6aa8" ${S}/><path d="M20 22 H40 M20 30 H40 M20 38 H32" stroke="#c8dcf0" stroke-width="2.5"/><path d="M34 40 l6 6 -6 6" fill="none" stroke="#c8dcf0" stroke-width="2.5"/><ellipse cx="14" cy="32" rx="4" ry="20" fill="#2a5a90" ${S}/>`,
  book: () => `<path d="M10 14 Q22 8 32 14 Q42 8 54 14 V52 Q42 46 32 52 Q22 46 10 52Z" fill="#3a5a8a" ${S}/><path d="M32 14 V52" stroke="${INK}" stroke-width="2.4"/>`,
  case: () => `<rect x="8" y="20" width="48" height="32" rx="4" fill="#5a6a4a" ${S}/><path d="M24 20 V14 H40 V20" fill="none" ${S}/><path d="M8 32 H56" stroke="${INK}" stroke-width="2.4"/>`,
  radio: () => `<rect x="10" y="22" width="44" height="30" rx="4" fill="#3a3a3a" ${S}/><circle cx="24" cy="37" r="8" fill="#5a5a5a" ${S}/><rect x="36" y="30" width="12" height="6" fill="#7ac850" ${S}/><path d="M44 22 L52 6" ${S}/>`,
  gear: () => `<path d="M28 6 h8 l2 7 6 3 6 -4 6 6 -4 6 3 6 7 2 v8 l-7 2 -3 6 4 6 -6 6 -6 -4 -6 3 -2 7 h-8 l-2 -7 -6 -3 -6 4 -6 -6 4 -6 -3 -6 -7 -2 v-8 l7 -2 3 -6 -4 -6 6 -6 6 4 6 -3Z" fill="#8a9098" ${S}/><circle cx="32" cy="32" r="9" fill="#3a3a3a" ${S}/>`,
  jerry: () => `<path d="M14 18 L22 10 H46 Q52 10 52 16 V54 Q52 58 48 58 H18 Q14 58 14 54Z" fill="#b83a2a" ${S}/><path d="M26 10 V18 H40 V10" fill="none" ${S}/><path d="M20 30 L46 50 M46 30 L20 50" stroke="rgba(0,0,0,0.3)" stroke-width="3"/>`,
  rod: () => `<path d="M8 58 L56 6" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M8 58 L56 6" stroke="#8a6a3a" stroke-width="2.4"/><circle cx="18" cy="46" r="6" fill="#8a8e92" ${S}/><path d="M56 6 Q60 30 50 40" fill="none" stroke="#e0e0e0" stroke-width="1.5"/><circle cx="50" cy="42" r="3" fill="#d03030" ${S}/>`,
  tire: () => `<circle cx="32" cy="32" r="24" fill="#222" ${S}/><circle cx="32" cy="32" r="12" fill="#8a8e92" ${S}/><circle cx="32" cy="32" r="4" fill="#444"/><path d="M32 8 v6 M32 50 v6 M8 32 h6 M50 32 h6 M15 15 l4 4 M45 45 l4 4 M49 15 l-4 4 M19 45 l-4 4" stroke="#555" stroke-width="3"/>`,
  bar: () => `<path d="M6 26 H58 M6 40 H58 M14 26 V48 M50 26 V48 M32 26 V40" stroke="${INK}" stroke-width="8" stroke-linecap="round"/><path d="M6 26 H58 M6 40 H58 M14 26 V48 M50 26 V48 M32 26 V40" stroke="#9aa0a6" stroke-width="4" stroke-linecap="round"/>`,
  lightbar: () => `<rect x="6" y="22" width="52" height="16" rx="4" fill="#2a2a2a" ${S}/>` + [14, 26, 38, 50].map(x => `<circle cx="${x}" cy="30" r="4.5" fill="#fff4c0"/>`).join('') + `<path d="M12 38 V48 M52 38 V48" stroke="${INK}" stroke-width="4"/>`,
  flash: () => `<path d="M8 40 L36 18 L44 28 L16 50Z" fill="#3a3a3a" ${S}/><path d="M36 18 L48 8 L56 18 L44 28Z" fill="#c8a040" ${S}/><path d="M56 18 L48 8" stroke="#fff4c0" stroke-width="4"/>`,
  batt: () => `<rect x="18" y="12" width="28" height="44" rx="4" fill="#3a6aa8" ${S}/><rect x="26" y="6" width="12" height="6" fill="#8a8e92" ${S}/><path d="M34 22 L26 36 H33 L29 48 L40 31 H33 L37 22Z" fill="#ffd040"/>`,
  blob: () => `<path d="M12 40 Q8 24 24 20 Q30 8 42 14 Q56 16 54 32 Q58 48 40 50 Q20 56 12 40Z" fill="#7a8a3a" ${S}/><circle cx="26" cy="32" r="3" fill="#4a5a1a"/><circle cx="40" cy="28" r="2" fill="#4a5a1a"/>`,
};

const MAP = {
  wood: ['log'], stone: ['rock'], fiber: ['fiber'], scrap: ['scrap'], iron_ore: ['ore'], metal: ['ingot'], cloth: ['cloth'], leather: ['hide'], rope: ['rope'],
  charcoal: ['lumps'], gunpowder: ['powder'], chemicals: ['flask'], electronics: ['chip'], duct_tape: ['tape'], empty_bottle: ['bottle'], spoiled_food: ['blob'],
  berries: ['berries'], mushroom: ['mushroom'], raw_meat: ['meat'], cooked_meat: ['meat', '#8a4a24'], potato: ['potato'], baked_potato: ['potato', '#8a5a2a'], stew: ['bowl'],
  canned_food: ['can'], mre: ['pack'], dirty_water: ['bottle', '#8a8a5a'], clean_water: ['bottle', '#4a9ad8'], soda: ['can', '#c83a2a', '#e8e8e8'],
  bandage: ['bandage'], herbal: ['herb'], antibiotics: ['pills'], medkit: ['medkit'],
  stone_axe: ['axe'], stone_pickaxe: ['pick'], iron_axe: ['axe', '#c8ccd0'], iron_pickaxe: ['pick', '#c8ccd0'], hammer: ['hammer'], torch: ['torch'],
  club: ['club'], spear: ['spear'], bat: ['club', '#c8a070'], machete: ['machete'], fire_axe: ['axe', '#c83a2a'], bow: ['bow'], arrow: ['arrow'],
  pistol: ['pistol'], ammo: ['bullet', '#c8a040', 3], crossbow: ['crossbow'], bolt: ['arrow', '#5a5a5a'], shotgun: ['shotgun'], shells: ['shell'], hunting_rifle: ['rifle'], rifle_ammo: ['bullet', '#d8b850', 2],
  beanie: ['hat'], hard_hat: ['helmet', '#d8a020'], mil_helmet: ['helmet'], hide_jacket: ['jacket'], scrap_vest: ['vest', '#7a7e82'], kevlar: ['vest'], hide_pants: ['pants'], scrap_greaves: ['pants', '#7a7e82'], hide_boots: ['boots'], combat_boots: ['boots', '#2a2a22'],
  medical_supplies: ['medkit'], radio_manual: ['book'], transmitter_parts: ['radio'], signal_booster: ['radio'],
  engine_parts: ['gear'], offroad_tires: ['tire'], big_tank: ['jerry', '#5a6a4a'], tuned_engine: ['gear', '#d8a040'], bull_bar: ['bar'], roof_lights: ['lightbar'], flashlight: ['flash'], battery: ['batt'], gas_can: ['jerry'], fishing_rod: ['rod'], raw_fish: ['fish'], raw_trout: ['fish', '#a07a5a', '#e8c8a8'], raw_catfish: ['fish', '#5a5a4a', '#a8a890'], cooked_fish: ['fish', '#a8642a', '#e0a860'], old_boot: ['boot'],
};
const cache = {};
export function iconSVG(id) {
  if (cache[id]) return cache[id];
  let m = MAP[id];
  if (!m) m = id.startsWith('bp_') ? ['scroll'] : ['case'];
  const [g, ...args] = m;
  return cache[id] = `<svg viewBox="0 0 64 64" class="ico" aria-hidden="true">${G[g](...args)}</svg>`;
}
// small UI glyphs (HUD)
export const UI_ICONS = {
  health: `<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="currentColor"/></svg>`,
  food: `<svg viewBox="0 0 24 24"><path d="M7 3v8a2 2 0 0 0 2 2v8h2v-8a2 2 0 0 0 2-2V3h-1.5v6h-1V3h-1v6h-1V3zm9 0c-1.7 0-3 2-3 5v5h2v8h2V3z" fill="currentColor"/></svg>`,
  water: `<svg viewBox="0 0 24 24"><path d="M12 2.5S5 10.2 5 14.5a7 7 0 0 0 14 0C19 10.2 12 2.5 12 2.5z" fill="currentColor"/></svg>`,
  stamina: `<svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor"/></svg>`,
  temp: `<svg viewBox="0 0 24 24"><path d="M10 3a2 2 0 0 1 4 0v10.3a4.5 4.5 0 1 1-4 0z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="17" r="2.3" fill="currentColor"/></svg>`,
  sun: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  moon: `<svg viewBox="0 0 24 24"><path d="M20 15.5A8.5 8.5 0 0 1 8.5 4a8.5 8.5 0 1 0 11.5 11.5z" fill="currentColor"/></svg>`,
  cloud: `<svg viewBox="0 0 24 24"><path d="M7 19a5 5 0 0 1-.6-10A6 6 0 0 1 18 9.5 4.8 4.8 0 0 1 17.5 19z" fill="currentColor"/></svg>`,
  rain: `<svg viewBox="0 0 24 24"><path d="M7 15a5 5 0 0 1-.6-10A6 6 0 0 1 18 5.5 4.8 4.8 0 0 1 17.5 15z" fill="currentColor"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  fog: `<svg viewBox="0 0 24 24"><path d="M3 8h18M5 12h14M3 16h18M7 20h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  storm: `<svg viewBox="0 0 24 24"><path d="M7 14a5 5 0 0 1-.6-10A6 6 0 0 1 18 4.5 4.8 4.8 0 0 1 17.5 14z" fill="currentColor"/><path d="M12 14l-3 5h3l-2 4" stroke="#ffd040" stroke-width="2" fill="none" stroke-linecap="round"/></svg>`,
};

// buildable structure icons
const B = {
  slab: (c) => `<path d="M6 38 L32 26 L58 38 L32 50Z" fill="${c}" ${S}/><path d="M6 38 V46 L32 58 V50 M58 38 V46 L32 58" fill="${c}" ${S}/>`,
  wall: (c) => `<rect x="10" y="12" width="44" height="40" fill="${c}" ${S}/><path d="M10 25 H54 M10 38 H54 M24 12 V25 M40 25 V38 M24 38 V52" stroke="rgba(0,0,0,0.35)" stroke-width="2"/>`,
  doorway: (c) => `<path d="M10 52 V12 H54 V52 H40 V26 H24 V52Z" fill="${c}" ${S}/>`,
  window: (c) => `<rect x="10" y="12" width="44" height="40" fill="${c}" ${S}/><rect x="22" y="22" width="20" height="16" fill="#8ab0c8" ${S}/><path d="M32 22 V38" stroke="${INK}" stroke-width="2"/>`,
  door: (c) => `<rect x="18" y="8" width="28" height="48" rx="2" fill="${c}" ${S}/><circle cx="40" cy="34" r="2.5" fill="#d8c070" ${S}/><path d="M24 14 H40 V28 H24Z M24 34 H34 V50 H24Z" fill="none" stroke="rgba(0,0,0,0.3)" stroke-width="2"/>`,
  roof: (c) => `<path d="M4 44 L32 14 L60 44Z" fill="${c}" ${S}/><path d="M12 36 H52 M20 28 H44" stroke="rgba(0,0,0,0.3)" stroke-width="2"/>`,
  stairs: (c) => `<path d="M8 54 V46 H20 V36 H32 V26 H44 V16 H56 V54Z" fill="${c}" ${S}/>`,
  fence: (c) => `<path d="M12 54 V18 L16 12 L20 18 V54 M28 54 V18 L32 12 L36 18 V54 M44 54 V18 L48 12 L52 18 V54" fill="${c}" ${S}/><path d="M8 26 H56 M8 42 H56" stroke="${INK}" stroke-width="5"/><path d="M8 26 H56 M8 42 H56" stroke="${c}" stroke-width="2.5"/>`,
  spikes: (c) => `<path d="M6 52 L16 20 L22 52 M20 52 L32 12 L42 52 M40 52 L50 22 L58 52" fill="${c}" ${S}/><path d="M4 44 H60" stroke="${INK}" stroke-width="5"/>`,
  fire: () => `<path d="M10 52 L54 44 M10 44 L54 52" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M10 52 L54 44 M10 44 L54 52" stroke="#8a5a2a" stroke-width="4" stroke-linecap="round"/><path d="M32 44 Q14 34 26 14 Q28 24 34 22 Q34 12 40 8 Q52 26 40 42Z" fill="#ff9a30" ${S}/><path d="M32 40 Q26 32 31 24 Q35 30 37 28 Q40 34 34 40Z" fill="#ffe070"/>`,
  bench: (c) => `<path d="M6 24 H58 V30 H6Z" fill="${c}" ${S}/><path d="M12 30 V54 M52 30 V54 M12 44 H52" stroke="${INK}" stroke-width="5"/><path d="M12 30 V54 M52 30 V54" stroke="${c}" stroke-width="2.5"/><rect x="34" y="14" width="16" height="10" fill="#b83a2a" ${S}/>`,
  forge: () => `<path d="M10 54 V26 H54 V54Z" fill="#7a7468" ${S}/><path d="M20 26 V10 H36 V26" fill="#8a847a" ${S}/><path d="M22 40 Q32 30 42 40 V54 H22Z" fill="#2a1a10" ${S}/><path d="M26 52 Q32 40 38 52Z" fill="#ff8a30"/>`,
  crate: (c) => `<path d="M8 22 L32 12 L56 22 V46 L32 56 L8 46Z" fill="${c}" ${S}/><path d="M8 22 L32 32 L56 22 M32 32 V56" fill="none" ${S}/>`,
  bed: () => `<path d="M6 46 V24 H14 V36 H58 V46Z" fill="#7a5a3a" ${S}/><rect x="14" y="30" width="44" height="8" fill="#8a9ab8" ${S}/><rect x="16" y="26" width="12" height="6" rx="2" fill="#e8e0d0" ${S}/><path d="M8 46 V54 M56 46 V54" stroke="${INK}" stroke-width="4"/>`,
  barrel: () => `<path d="M8 18 Q32 4 56 18 L44 26 H20Z" fill="#c8b890" ${S}/><path d="M20 26 H44 V54 Q32 58 20 54Z" fill="#6a3a22" ${S}/><path d="M20 36 H44 M20 46 H44" stroke="${INK}" stroke-width="2"/>`,
  planter: () => `<path d="M8 38 H56 L52 54 H12Z" fill="#8a5a30" ${S}/><path d="M20 38 Q16 24 22 14 Q28 26 24 38 M32 38 Q32 22 40 14 Q42 28 36 38 M44 38 Q46 28 52 24 Q52 34 48 38" fill="#6aa040" ${S}/>`,
  lamp: () => `<path d="M30 58 V24 M34 58 V24" stroke="${INK}" stroke-width="5"/><path d="M32 58 V24" stroke="#6a4a2a" stroke-width="3"/><path d="M32 24 Q22 16 30 4 Q32 12 36 10 Q42 18 32 24Z" fill="#ffb040" ${S}/>`,
};
const BMAP = {
  foundation_wood: ['slab', '#9a6a3c'], foundation_stone: ['slab', '#8e8a82'], wall_wood: ['wall', '#9a6a3c'], wall_stone: ['wall', '#8e8a82'], wall_metal: ['wall', '#8a9098'],
  doorway_wood: ['doorway', '#9a6a3c'], doorway_stone: ['doorway', '#8e8a82'], window_wood: ['window', '#9a6a3c'], door_wood: ['door', '#9a6a3c'], door_metal: ['door', '#8a9098'],
  floor_wood: ['slab', '#b08050'], roof_wood: ['roof', '#6a5040'], stairs_wood: ['stairs', '#9a6a3c'], fence_wood: ['fence', '#9a6a3c'], spikes: ['spikes', '#8a6a3a'],
  campfire: ['fire'], workbench: ['bench', '#9a6a3c'], forge: ['forge'], advbench: ['bench', '#8a9098'], storage_box: ['crate', '#9a6a3c'], large_storage: ['crate', '#7a7e82'],
  bed: ['bed'], rain_collector: ['barrel'], planter: ['planter'], lamp_post: ['lamp'],
};
export function buildIconSVG(id) { const [g, c] = BMAP[id] || ['crate', '#888']; return `<svg viewBox="0 0 64 64" class="ico">${B[g](c)}</svg>`; }
