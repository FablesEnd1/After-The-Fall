// Procedural humanoid rig with blended procedural animation
import * as THREE from 'three';
import { mat } from './textures.js';

const matCache = {};
function cm(color, rough = 0.85) { const k = color + ':' + rough; return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough })); }
function limb(r, len, m, seg = 6) { const g = new THREE.CapsuleGeometry(r, len, 3, seg); g.translate(0, -len / 2 - r * 0.3, 0); const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; return mesh; }
function box(w, h, d, m, y = 0) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.y = y; mesh.castShadow = true; return mesh; }

export class Humanoid {
  constructor(o = {}) {
    const skin = cm(o.skin ?? 0xc89a7a), shirt = cm(o.shirt ?? 0x4a5a3a), pants = cm(o.pants ?? 0x3a3a44), shoes = cm(o.shoes ?? 0x2a2018), hair = cm(o.hair ?? 0x2a1a10);
    this.mats = { skin, shirt, pants, shoes };
    this.root = new THREE.Group();
    this.body = new THREE.Group(); this.root.add(this.body);
    const S = o.scale ?? 1; this.body.scale.setScalar(S);
    this.hips = new THREE.Group(); this.hips.position.y = 0.95; this.body.add(this.hips);
    this.hips.add(box(0.36, 0.2, 0.22, pants, 0));
    this.spine = new THREE.Group(); this.spine.position.y = 0.08; this.hips.add(this.spine);
    const torso = box(0.4, 0.34, 0.22, shirt, 0.2); this.spine.add(torso);
    this.chest = new THREE.Group(); this.chest.position.y = 0.34; this.spine.add(this.chest);
    this.chest.add(box(0.46, 0.26, 0.25, shirt, 0.08));
    if (o.jacket) { const j = box(0.5, 0.5, 0.29, cm(o.jacket), -0.07); this.chest.add(j); const col = box(0.36, 0.08, 0.3, cm(o.jacket), 0.24); this.chest.add(col); }
    if (o.backpack) {
      const bp = box(0.34, 0.42, 0.16, cm(0x4a3e2a), -0.02); bp.position.z = -0.21; this.chest.add(bp);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8), cm(0x5a6a4a)); roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.24, -0.22); this.chest.add(roll);
    }
    this.neck = new THREE.Group(); this.neck.position.y = 0.22; this.chest.add(this.neck);
    this.neck.add(box(0.1, 0.1, 0.1, skin, 0.03));
    this.head = new THREE.Group(); this.head.position.y = 0.1; this.neck.add(this.head);
    const headM = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.25, 0.23), skin); headM.position.y = 0.12; headM.castShadow = true; this.head.add(headM);
    const hairM = box(0.235, 0.08, 0.24, hair, 0.24); this.head.add(hairM);
    const hairB = box(0.235, 0.18, 0.06, hair, 0.16); hairB.position.z = -0.1; this.head.add(hairB);
    const eyeM = cm(o.eyes ?? 0x111111, 0.4);
    for (const s of [-1, 1]) { const e = box(0.04, 0.025, 0.01, eyeM, 0.14); e.position.set(s * 0.05, 0.14, 0.116); this.head.add(e); }
    if (o.beard) { const bd = box(0.2, 0.08, 0.04, hair, 0.04); bd.position.z = 0.11; this.head.add(bd); }
    this.hatSlot = new THREE.Group(); this.hatSlot.position.y = 0.2; this.head.add(this.hatSlot);
    this.setHat(o.hat);
    // arms
    const mkArm = (s) => {
      const sh = new THREE.Group(); sh.position.set(s * 0.29, 0.16, 0); this.chest.add(sh);
      sh.add(limb(0.065, 0.24, o.jacket ? cm(o.jacket) : shirt));
      const el = new THREE.Group(); el.position.y = -0.33; sh.add(el);
      el.add(limb(0.055, 0.22, o.jacket ? cm(o.jacket) : skin));
      const hand = new THREE.Group(); hand.position.y = -0.3; el.add(hand);
      hand.add(box(0.08, 0.1, 0.08, skin, -0.03));
      return { sh, el, hand };
    };
    this.armL = mkArm(1); this.armR = mkArm(-1);
    this.tool = new THREE.Group(); this.tool.position.set(0, -0.07, 0.02); this.armR.hand.add(this.tool);
    this.offhand = new THREE.Group(); this.offhand.position.set(0, -0.07, 0.02); this.armL.hand.add(this.offhand);
    const mkLeg = (s) => {
      const th = new THREE.Group(); th.position.set(s * 0.11, -0.05, 0); this.hips.add(th);
      th.add(limb(0.08, 0.32, pants));
      const kn = new THREE.Group(); kn.position.y = -0.43; th.add(kn);
      kn.add(limb(0.07, 0.3, pants));
      const ft = new THREE.Group(); ft.position.y = -0.42; kn.add(ft);
      const f = box(0.11, 0.08, 0.24, shoes, -0.02); f.position.z = 0.05; ft.add(f);
      return { th, kn, ft };
    };
    this.legL = mkLeg(1); this.legR = mkLeg(-1);
    this.phase = 0; this.action = null; this.actionT = 0; this.blend = {};
    this.lean = 0; this.crouch = 0; this.air = 0; this.moveAmt = 0; this.dead = 0;
    this.shamble = !!o.shamble;
  }
  setHat(type) {
    this.hatSlot.clear();
    if (!type) return;
    let m;
    if (type === 'beanie') { m = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 6, 0, 6.3, 0, 1.7), cm(0x7a2a22)); m.position.y = -0.02; }
    else if (type === 'hard_hat') { m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, 6.3, 0, 1.6), cm(0xd0a020, 0.5)); const br = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.02, 12), cm(0xd0a020, 0.5)); br.position.y = -0.0; m.add(br); }
    else if (type === 'mil_helmet') { m = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 6, 0, 6.3, 0, 1.65), cm(0x4a5a3a, 0.7)); }
    else if (type === 'cap') { m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 6, 0, 6.3, 0, 1.5), cm(0x2a3a5a)); const v = box(0.2, 0.02, 0.12, cm(0x2a3a5a), 0); v.position.z = 0.14; m.add(v); }
    if (m) { m.castShadow = true; this.hatSlot.add(m); }
  }
  setColors(body, legs) { if (body) this.mats.shirt.color.set(body); if (legs) this.mats.pants.color.set(legs); }
  play(action, dur = 0.6) { this.action = action; this.actionT = 0; this.actionDur = dur; }
  // state: {speed, ground, crouch, swim, aim}
  update(dt, st) {
    const B = (k, v, rate = 12) => { const c = this.blend[k] ?? v; const n = c + (v - c) * Math.min(1, dt * rate); this.blend[k] = n; return n; };
    const sp = st.speed;
    const runF = Math.min(1, sp / 4.5);
    const sprintF = Math.max(0, Math.min(1, (sp - 4.8) / 2));
    const freq = this.shamble ? 4 + sp * 1.2 : 5 + sp * 1.25;
    if (sp > 0.1) this.phase += dt * freq; else this.phase += dt * 1.2 * (1 - this.moveAmt);
    this.moveAmt = B('move', sp > 0.15 ? 1 : 0, 8);
    const crouch = B('crouch', st.crouch ? 1 : 0, 10);
    const air = B('air', st.ground ? 0 : 1, 10);
    const swim = B('swim', st.swim ? 1 : 0, 5);
    const ph = this.phase, s = Math.sin(ph), c = Math.cos(ph);
    const amp = (0.45 + runF * 0.35 + sprintF * 0.25) * this.moveAmt * (1 - air) * (1 - swim);
    const leanT = (runF * 0.1 + sprintF * 0.25) * this.moveAmt + crouch * 0.35 + (this.shamble ? 0.35 : 0);
    const lean = B('lean', leanT, 6);
    // legs
    const legSwing = (sgn) => {
      const p = sgn * s;
      return { th: -p * amp * 1.05 - crouch * 0.9 - air * 0.6 + swim * Math.sin(ph * 1.5 + sgn) * 0.4, kn: Math.max(0, (sgn * c > 0 ? sgn * c : 0) * amp * 1.6) + crouch * 1.5 + air * 1.1 + 0.05 };
    };
    const L = legSwing(1), R = legSwing(-1);
    this.legL.th.rotation.x = B('lth', L.th, 18); this.legR.th.rotation.x = B('rth', R.th, 18);
    this.legL.kn.rotation.x = B('lkn', L.kn, 18); this.legR.kn.rotation.x = B('rkn', R.kn, 18);
    this.legL.ft.rotation.x = -crouch * 0.6 + air * 0.2; this.legR.ft.rotation.x = -crouch * 0.6 + air * 0.2;
    this.legL.th.rotation.z = this.shamble ? 0.08 : 0; this.legR.th.rotation.z = this.shamble ? -0.08 : 0;
    // hips height & bob
    const bob = Math.abs(c) * 0.05 * amp;
    this.hips.position.y = 0.95 - crouch * 0.32 + bob - air * 0.05 - swim * 0.2;
    this.spine.rotation.x = lean + swim * 0.9;
    this.hips.rotation.y = s * 0.08 * amp;
    this.chest.rotation.y = -s * 0.12 * amp;
    // arms: base swing
    let lsh = s * amp * 0.9, rsh = -s * amp * 0.9, lel = -0.25 - runF * 0.6 * this.moveAmt, rel = -0.25 - runF * 0.6 * this.moveAmt;
    let lz = 0.08, rz = -0.08, ry = 0, ly = 0;
    if (this.shamble) { lsh = -1.35 + s * 0.1; rsh = -1.25 - s * 0.1; lel = -0.2; rel = -0.3; }
    lsh += air * -0.8; rsh += air * -0.8; lz += air * 0.5; rz -= air * 0.5;
    if (swim > 0.5) { lsh = -2.5 + Math.sin(ph * 1.5) * 0.8; rsh = -2.5 - Math.sin(ph * 1.5) * 0.8; lz = 0.4; rz = -0.4; }
    if (!this.shamble) { const br = Math.sin(performance.now() * 0.0018) * 0.02; this.chest.rotation.x = br; }
    // holding item adjustments
    if (st.holding && !this.action) { rel = Math.min(rel, -0.7); rsh = rsh * 0.5 - 0.2; }
    if (st.aim === 'bow') { lsh = -1.5; ly = 0.3; lel = 0; rsh = -1.45; rel = -1.4; ry = -0.6; this.chest.rotation.y = 0.0; }
    else if (st.aim === 'gun') { rsh = -1.5; rel = -0.05; lsh = -1.4; lel = -0.4; ly = 0.6; }
    let headX = -lean * 0.6 - (st.lookPitch || 0) * 0.5;
    // actions (upper body override)
    if (this.action) {
      this.actionT += dt / this.actionDur;
      const t = Math.min(1, this.actionT);
      const a = this.action;
      if (a === 'swing' || a === 'chop') {
        // wind up 0-0.4, strike 0.4-0.65, recover
        const wind = t < 0.4 ? t / 0.4 : t < 0.6 ? 1 - (t - 0.4) / 0.2 * 1.6 : -0.6 + (t - 0.6) / 0.4 * 0.6;
        rsh = -1.2 - wind * 1.6; rel = -0.5 - Math.max(0, wind) * 0.8; rz = -0.2;
        lsh = -0.6 - wind * 0.5; lel = -0.8;
        this.chest.rotation.y = wind * 0.5; this.spine.rotation.x = lean + (1 - wind) * 0.2;
      } else if (a === 'stab') {
        const k = t < 0.3 ? -t / 0.3 : t < 0.55 ? -1 + (t - 0.3) / 0.25 * 2.4 : 1.4 - (t - 0.55) / 0.45 * 1.4;
        rsh = -1.3 - k * 0.2; rel = -1.2 + k * 0.8; lsh = -1.1; lel = -0.9 + k * 0.4; this.chest.rotation.y = -k * 0.3;
      } else if (a === 'gather') {
        const k = Math.sin(t * Math.PI * 4) * 0.5 + 0.5;
        rsh = -0.9 - k * 0.5; lsh = -0.9 - (1 - k) * 0.5; rel = -1.0; lel = -1.0; this.spine.rotation.x = lean + 0.5; headX += 0.4;
        this.hips.position.y -= 0.18; this.legL.th.rotation.x -= 0.6; this.legR.th.rotation.x -= 0.6; this.legL.kn.rotation.x += 1.0; this.legR.kn.rotation.x += 1.0;
      } else if (a === 'interact') {
        const k = Math.sin(Math.min(1, t * 1.6) * Math.PI);
        rsh = -0.4 - k * 1.1; rel = -0.3 - k * 0.3; this.spine.rotation.x = lean + k * 0.2;
      } else if (a === 'hammer') {
        const k = Math.sin(t * Math.PI * 6);
        rsh = -1.6 - k * 0.6; rel = -1.0 + k * 0.4; lsh = -0.8; lel = -0.9; this.spine.rotation.x = lean + 0.25;
      } else if (a === 'eat') {
        const k = Math.sin(Math.min(1, t * 1.3) * Math.PI);
        rsh = -0.2 - k * 1.3; rel = -0.3 - k * 1.9; headX -= k * 0.15;
      } else if (a === 'shoot') {
        rsh = st.aim === 'bow' ? -1.45 : -1.6 + Math.sin(t * Math.PI) * 0.3; rel = st.aim === 'bow' ? -0.6 - t * 0.8 : -0.05; lsh = -1.45;
      } else if (a === 'hit') {
        const k = Math.sin(t * Math.PI); this.spine.rotation.x = lean - k * 0.35; headX += k * 0.3; lsh -= k * 0.4; rsh -= k * 0.4;
      } else if (a === 'claw') {
        const k = Math.sin(t * Math.PI);
        rsh = -1.4 - k * 1.0; lsh = -1.4 + k * 0.6; rel = -0.2 - k; lel = -0.6 + k * 0.4; this.chest.rotation.y = k * 0.5; this.spine.rotation.x = lean + k * 0.3;
      }
      if (this.actionT >= 1) this.action = null;
    }
    this.armL.sh.rotation.set(B('lsh', lsh, 16), B('ly', ly, 12), B('lz', lz, 12));
    this.armR.sh.rotation.set(B('rsh', rsh, 16), B('ry', ry, 12), B('rz', rz, 12));
    this.armL.el.rotation.x = B('lel', lel, 16); this.armR.el.rotation.x = B('rel', rel, 16);
    this.neck.rotation.x = B('head', headX, 10);
    // death
    if (st.dead) { this.dead = Math.min(1, this.dead + dt * 2); } else this.dead = Math.max(0, this.dead - dt * 3);
    this.body.rotation.x = -this.dead * Math.PI / 2;
    this.body.position.y = this.dead * 0.25;
    this.body.position.z = -this.dead * 0.6;
  }
}

// Hand-held item meshes
const toolCache = {};
export function toolMesh(kind) {
  const g = new THREE.Group();
  const wood = cm(0x6a4a2a), stone = cm(0x7a7a72), metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.8 });
  const handle = (len, r = 0.025, m = wood) => { const h = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), m); h.rotation.x = Math.PI / 2; h.position.z = len / 2 - 0.1; h.castShadow = true; return h; };
  const add = (m, x, y, z, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); };
  switch (kind) {
    case 'axe': case 'axe2': { g.add(handle(0.7)); add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.16, 0.14), kind === 'axe' ? stone : metal), 0, 0.06, 0.5); break; }
    case 'pick': case 'pick2': { g.add(handle(0.7)); add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.5), kind === 'pick' ? stone : metal), 0, 0.0, 0.52, Math.PI / 2, 0, 0); break; }
    case 'hammer': { g.add(handle(0.45)); add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.18), metal), 0, 0, 0.34, Math.PI / 2, 0, 0); break; }
    case 'club': { add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.03, 0.7, 6), wood), 0, 0, 0.25, Math.PI / 2, 0, 0); break; }
    case 'bat': { add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.02, 0.85, 8), cm(0xa07a4a)), 0, 0, 0.32, Math.PI / 2, 0, 0); break; }
    case 'spear': { g.add(handle(1.6, 0.022)); add(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 4), stone), 0, 0, 1.6, Math.PI / 2, 0, 0); break; }
    case 'machete': { g.add(handle(0.15, 0.025, cm(0x222222))); add(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.55), metal), 0, 0.01, 0.35); break; }
    case 'torch': { g.add(handle(0.5, 0.03)); const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 6), new THREE.MeshBasicMaterial({ color: 0xffa040 })); add(f, 0, 0, 0.45, Math.PI / 2, 0, 0); g.userData.flame = f; break; }
    case 'bow': { const arc = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.018, 4, 16, Math.PI * 0.8), wood); arc.rotation.set(0, Math.PI / 2, Math.PI / 2 + Math.PI * 0.1); arc.position.set(0, 0, 0.0); g.add(arc); break; }
    case 'pistol': { add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.22), cm(0x2a2a2a, 0.4)), 0, 0.03, 0.1); add(new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.05), cm(0x3a2a1a)), 0, -0.03, 0.0, 0.2, 0, 0); break; }
    default: break;
  }
  return g;
}
