// Procedural art: tileable noise, painted terrain/foliage textures and the splat-blended terrain material.
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

// ---------- tileable value noise ----------
function hashI(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// periodic value noise: period p (in lattice cells)
function vnoise(x, y, p, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = ((xi % p) + p) % p, y0 = ((yi % p) + p) % p, x1 = (x0 + 1) % p, y1 = (y0 + 1) % p;
  const a = hashI(x0, y0, s), b = hashI(x1, y0, s), c = hashI(x0, y1, s), d = hashI(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// fbm over a unit tile: (u,v) in [0,1), base frequency f lattice cells per tile
export function tfbm(u, v, f, oct = 5, s = 1, gain = 0.5) {
  let a = 1, sum = 0, n = 0;
  for (let o = 0; o < oct; o++) { sum += a * vnoise(u * f, v * f, f, s + o * 17); n += a; a *= gain; f *= 2; }
  return sum / n;
}
function ridge(u, v, f, oct, s) { let a = 1, sum = 0, n = 0; for (let o = 0; o < oct; o++) { const r = 1 - Math.abs(vnoise(u * f, v * f, f, s + o * 31) * 2 - 1); sum += a * r * r; n += a; a *= 0.5; f *= 2; } return sum / n; }

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
function makeCanvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// paint a tile per pixel: fn(u, v) -> [r, g, b] (0..255)
function paint(size, fn) {
  const c = makeCanvas(size), g = c.getContext('2d'), img = g.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const [r, gg, b] = fn(x / size, y / size); const i = (y * size + x) * 4;
    d[i] = clamp255(r); d[i + 1] = clamp255(gg); d[i + 2] = clamp255(b); d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
// draw something on a canvas so it wraps across tile edges
function wrapDraw(size, draw) { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) draw(ox, oy); }

const cache = {};
export function artTex(name) {
  if (cache[name]) return cache[name];
  const rng = mulberry32(name.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);
  let c;
  switch (name) {
    case 'grass': {
      const S = 512;
      c = paint(S, (u, v) => {
        const n = tfbm(u, v, 8, 5, 3), m = tfbm(u, v, 3, 3, 9), f = tfbm(u, v, 64, 2, 5);
        const k = n * 0.7 + f * 0.3;
        return [52 + k * 50 + m * 26, 66 + k * 56 + m * 8, 30 + k * 22];
      });
      const g = c.getContext('2d');
      for (let i = 0; i < 2600; i++) {
        const x = rng() * S, y = rng() * S, len = 4 + rng() * 10, ang = -Math.PI / 2 + (rng() - 0.5) * 1.2;
        const l = 0.6 + rng() * 0.6, yel = rng();
        g.strokeStyle = `rgba(${(70 + yel * 70) * l | 0},${(110 + yel * 30) * l | 0},${(40 + yel * 10) * l | 0},${0.35 + rng() * 0.4})`;
        g.lineWidth = 0.8 + rng() * 1.2;
        wrapDraw(S, (ox, oy) => { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len); g.stroke(); });
      }
      for (let i = 0; i < 90; i++) { // tiny flowers / clover specks
        const x = rng() * S, y = rng() * S, col = rng() < 0.5 ? 'rgba(220,210,120,0.6)' : rng() < 0.5 ? 'rgba(230,230,235,0.5)' : 'rgba(160,120,200,0.5)';
        g.fillStyle = col; wrapDraw(S, (ox, oy) => { g.beginPath(); g.arc(x + ox, y + oy, 1 + rng() * 1.2, 0, 7); g.fill(); });
      }
      break;
    }
    case 'dirt': {
      const S = 512;
      c = paint(S, (u, v) => {
        const n = tfbm(u, v, 6, 6, 21), f = tfbm(u, v, 48, 2, 4), cr = ridge(u, v, 5, 3, 8);
        const k = n * 0.75 + f * 0.25 - Math.pow(cr, 6) * 0.25;
        return [88 + k * 70, 70 + k * 55, 50 + k * 40];
      });
      const g = c.getContext('2d');
      for (let i = 0; i < 700; i++) { // pebbles with light and shadow
        const x = rng() * S, y = rng() * S, r = 1 + rng() * 3.5, t = 0.6 + rng() * 0.6;
        wrapDraw(S, (ox, oy) => {
          g.fillStyle = 'rgba(30,22,15,0.45)'; g.beginPath(); g.ellipse(x + ox + 0.8, y + oy + 1, r, r * 0.75, 0, 0, 7); g.fill();
          g.fillStyle = `rgb(${130 * t | 0},${118 * t | 0},${100 * t | 0})`; g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.75, 0, 0, 7); g.fill();
          g.fillStyle = 'rgba(255,250,235,0.25)'; g.beginPath(); g.ellipse(x + ox - r * 0.3, y + oy - r * 0.3, r * 0.4, r * 0.3, 0, 0, 7); g.fill();
        });
      }
      for (let i = 0; i < 120; i++) { const x = rng() * S, y = rng() * S; g.strokeStyle = 'rgba(60,45,25,0.5)'; g.lineWidth = 0.7; wrapDraw(S, (ox, oy) => { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + (rng() - 0.5) * 14, y + oy + (rng() - 0.5) * 14); g.stroke(); }); }
      break;
    }
    case 'rock': {
      const S = 512;
      c = paint(S, (u, v) => {
        const n = tfbm(u, v, 4, 6, 41), f = tfbm(u, v, 32, 3, 2), cr = ridge(u + n * 0.08, v, 6, 4, 13), strata = Math.sin((v + n * 0.15) * Math.PI * 12) * 0.5 + 0.5;
        const k = n * 0.55 + f * 0.25 + strata * 0.12 - Math.pow(cr, 5) * 0.55;
        const warm = tfbm(u, v, 2, 2, 77);
        return [92 + k * 95 + warm * 18, 90 + k * 90 + warm * 8, 86 + k * 85 - warm * 6];
      });
      const g = c.getContext('2d');
      for (let i = 0; i < 60; i++) { const x = rng() * S, y = rng() * S, r = 6 + rng() * 22; g.fillStyle = `rgba(${70 + rng() * 40 | 0},${90 + rng() * 40 | 0},${50 + rng() * 20 | 0},${0.12 + rng() * 0.15})`; wrapDraw(S, (ox, oy) => { g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.6, rng(), 0, 7); g.fill(); }); } // lichen
      break;
    }
    case 'sand': {
      c = paint(512, (u, v) => {
        const n = tfbm(u, v, 6, 4, 55), f = tfbm(u, v, 96, 1, 6), rip = Math.sin((v * 22 + tfbm(u, v, 3, 3, 9) * 6) * Math.PI * 2) * 0.5 + 0.5;
        const k = n * 0.5 + f * 0.35 + rip * 0.15;
        return [150 + k * 60, 136 + k * 55, 104 + k * 45];
      });
      break;
    }
    case 'snow': {
      c = paint(512, (u, v) => {
        const n = tfbm(u, v, 5, 5, 63), f = tfbm(u, v, 80, 1, 3);
        const k = n * 0.7 + f * 0.3;
        return [205 + k * 45, 212 + k * 40, 225 + k * 30];
      });
      break;
    }
    case 'macro': {
      c = paint(256, (u, v) => { const n = tfbm(u, v, 4, 5, 99) * 255; return [n, tfbm(u, v, 8, 4, 7) * 255, tfbm(u, v, 2, 3, 3) * 255]; });
      cache[name] = toTex(c, false); return cache[name];
    }
    case 'bark': {
      const W = 256, H = 512, cc = makeCanvas(W, H), g = cc.getContext('2d'), img = g.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const u = x / W, v = y / H, n = tfbm(u, v * 0.5, 6, 5, 15), grooves = ridge(u * 1 + n * 0.12, v * 0.25, 10, 2, 4);
        const k = n * 0.5 - Math.pow(grooves, 3) * 0.6 + 0.3, i = (y * W + x) * 4;
        img.data[i] = clamp255(70 + k * 70); img.data[i + 1] = clamp255(55 + k * 55); img.data[i + 2] = clamp255(40 + k * 40); img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0); c = cc; break;
    }
    case 'barkBirch': {
      const W = 256, H = 512, cc = makeCanvas(W, H), g = cc.getContext('2d');
      g.fillStyle = '#e4e0d6'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 160; i++) { const y = rng() * H, x = rng() * W, w = 10 + rng() * 50, h = 2 + rng() * 6; g.fillStyle = `rgba(30,28,25,${0.4 + rng() * 0.5})`; wrapDraw(W, (ox) => { g.beginPath(); g.ellipse(x + ox, y, w / 2, h / 2, 0, 0, 7); g.fill(); }); }
      for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(120,110,95,${rng() * 0.25})`; g.fillRect(rng() * W, rng() * H, 1 + rng() * 3, 1); }
      c = cc; break;
    }
    case 'leavesOak': case 'leavesBirch': case 'leavesDead': {
      const S = 256; c = makeCanvas(S); const g = c.getContext('2d');
      const birch = name === 'leavesBirch';
      // twigs
      g.strokeStyle = 'rgba(70,50,30,1)'; g.lineWidth = 2;
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(S / 2, S); g.quadraticCurveTo(S / 2 + (rng() - 0.5) * 80, S * 0.5, rng() * S, rng() * S * 0.4); g.stroke(); }
      const N = birch ? 150 : 110;
      for (let i = 0; i < N; i++) {
        const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * S * 0.44, x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r * 0.9;
        const len = birch ? 9 + rng() * 6 : 13 + rng() * 9, wid = len * (birch ? 0.75 : 0.5), rot = rng() * Math.PI * 2;
        const l = 0.65 + rng() * 0.55, hueY = rng();
        const base = birch ? [120 + hueY * 60, 150 + hueY * 30, 50] : [55 + hueY * 50, 95 + hueY * 40, 32 + hueY * 10];
        g.save(); g.translate(x, y); g.rotate(rot);
        g.fillStyle = `rgb(${base[0] * l | 0},${base[1] * l | 0},${base[2] * l | 0})`;
        g.beginPath(); g.moveTo(-len / 2, 0); g.quadraticCurveTo(0, -wid, len / 2, 0); g.quadraticCurveTo(0, wid, -len / 2, 0); g.fill();
        g.strokeStyle = `rgba(0,0,0,0.25)`; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-len / 2, 0); g.lineTo(len / 2, 0); g.stroke();
        g.restore();
      }
      break;
    }
    case 'needles': {
      const S = 256; c = makeCanvas(S); const g = c.getContext('2d');
      // a drooping branch with needles along it, pointing to the right (u axis)
      for (let b = 0; b < 3; b++) {
        const y0 = S * (0.3 + b * 0.2);
        g.strokeStyle = 'rgb(60,42,28)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(0, y0); g.quadraticCurveTo(S * 0.5, y0 - 10, S, y0 + 18); g.stroke();
        for (let i = 0; i < 260; i++) {
          const t = rng(), x = t * S, y = y0 - 10 * Math.sin(t * Math.PI) + t * 18 + (rng() - 0.5) * 4;
          const len = 9 + rng() * 12 * (1 - t * 0.5), ang = (rng() < 0.5 ? -1 : 1) * (0.6 + rng() * 0.9) + 0.2;
          const l = 0.6 + rng() * 0.5;
          g.strokeStyle = `rgb(${32 * l | 0},${70 * l | 0},${42 * l | 0})`; g.lineWidth = 1.3;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len * 0.5, y + Math.sin(ang) * len); g.stroke();
        }
      }
      break;
    }
    case 'grassCard': {
      const W = 256, H = 256; c = makeCanvas(W, H); const g = c.getContext('2d');
      for (let i = 0; i < 46; i++) {
        const x = 10 + rng() * (W - 20), h = H * (0.45 + rng() * 0.55), lean = (rng() - 0.5) * 60, w = 3 + rng() * 4;
        const grad = g.createLinearGradient(0, H, 0, H - h);
        const yel = rng(); grad.addColorStop(0, '#2e3c18'); grad.addColorStop(0.5, `rgb(${90 + yel * 50 | 0},${120 + yel * 20 | 0},${45})`); grad.addColorStop(1, `rgb(${150 + yel * 60 | 0},${160 + yel * 30 | 0},${80})`);
        g.fillStyle = grad;
        g.beginPath(); g.moveTo(x - w, H); g.quadraticCurveTo(x - w * 0.3 + lean * 0.4, H - h * 0.6, x + lean, H - h); g.quadraticCurveTo(x + w * 0.3 + lean * 0.4, H - h * 0.6, x + w, H); g.fill();
      }
      for (let i = 0; i < 4; i++) { // seed heads
        const x = 30 + rng() * (W - 60), h = H * (0.85 + rng() * 0.12);
        g.strokeStyle = '#8a8050'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, H); g.lineTo(x + (rng() - 0.5) * 20, H - h); g.stroke();
        g.fillStyle = '#b8a870'; g.beginPath(); g.ellipse(x, H - h, 3, 9, 0, 0, 7); g.fill();
      }
      cache[name] = toTex(c, true, false); return cache[name];
    }
  }
  cache[name] = toTex(c);
  return cache[name];
}

// ---------- terrain material: per-pixel splat blending ----------
// attributes: tint (vec3, grass hue), splat (vec4: dirt, rock, sand, snow)
// season state shared by every terrain chunk (driven by Environment)
export const SEASON_U = { uSnow: { value: 0 }, uAutumn: { value: 0 } };
export function makeTerrainMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const U = { tGrass: { value: artTex('grass') }, tDirt: { value: artTex('dirt') }, tRock: { value: artTex('rock') }, tSand: { value: artTex('sand') }, tSnow: { value: artTex('snow') }, tMacro: { value: artTex('macro') }, ...SEASON_U };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'attribute vec3 tint; attribute vec4 splat; varying vec3 vTint; varying vec4 vSplat; varying vec3 vWPos; varying vec3 vWN;\nvoid main() {')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vTint = tint; vSplat = splat; vWPos = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', `uniform sampler2D tGrass, tDirt, tRock, tSand, tSnow, tMacro; uniform float uSnow, uAutumn;
        varying vec3 vTint; varying vec4 vSplat; varying vec3 vWPos; varying vec3 vWN;
        float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
        vec3 twoScale(sampler2D t, vec2 p, float a, float b) { return mix(texture2D(t, p * a).rgb, texture2D(t, p * b + 0.37).rgb, 0.4); }
        void main() {`)
      .replace('#include <map_fragment>', `
        vec2 p = vWPos.xz;
        vec3 mac = texture2D(tMacro, p * 0.0025).rgb;
        float camDist = length(vWPos - cameraPosition);
        float far = smoothstep(40.0, 160.0, camDist);
        vec3 grass = twoScale(tGrass, p, 0.28, 0.051) * vTint * (0.8 + mac.r * 0.45);
        grass *= mix(vec3(1.0), vec3(1.28, 0.9, 0.5), uAutumn * (0.6 + mac.g * 0.6));
        vec3 dirt = twoScale(tDirt, p, 0.24, 0.047) * (0.85 + mac.g * 0.3);
        vec3 wn = abs(normalize(vWN)); wn = pow(wn, vec3(5.0)); wn /= (wn.x + wn.y + wn.z);
        vec3 rock = (texture2D(tRock, vWPos.zy * 0.11).rgb * wn.x + texture2D(tRock, p * 0.11).rgb * wn.y + texture2D(tRock, vWPos.xy * 0.11).rgb * wn.z) * (0.85 + mac.b * 0.3);
        vec3 sand = twoScale(tSand, p, 0.2, 0.043);
        vec3 snow = twoScale(tSnow, p, 0.15, 0.031);
        vec4 s = clamp(vSplat, 0.0, 1.0);
        float wg = max(0.0, 1.0 - s.x - s.y - s.z - s.w);
        // height-aware blending: brighter (higher) texels win, giving crisp organic borders
        float sharp = mix(6.0, 2.0, far);
        vec4 w4 = pow(s * (vec4(lum(dirt), lum(rock), lum(sand), lum(snow)) + 0.35), vec4(sharp));
        float wG = pow(wg * (lum(grass) + 0.35), sharp);
        float tot = wG + w4.x + w4.y + w4.z + w4.w + 1e-5;
        vec3 col = (grass * wG + dirt * w4.x + rock * w4.y + sand * w4.z + snow * w4.w) / tot;
        // seasonal snow settles on flat ground first, patchy at the edges
        float flatK = smoothstep(0.62, 0.9, normalize(vWN).y);
        float cover = clamp(uSnow * 1.35 - (1.0 - flatK) * 0.9 - (mac.r - 0.5) * 0.5, 0.0, 1.0) * (1.0 - s.z * 0.8);
        col = mix(col, snow * 1.08, smoothstep(0.15, 0.6, cover * (0.75 + lum(snow) * 0.5)));
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.95, 0.6, max(vSplat.w, uSnow * 0.7));');
  };
  return m;
}

// triplanar world-space texturing for rocks and cliffs (no UVs needed, works on instanced meshes)
export function makeTriplanarMaterial(texName, scale = 0.35, opts = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: !!opts.vertexColors, flatShading: !!opts.flat });
  const U = { tTri: { value: artTex(texName) }, tScale: { value: scale } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vTP; varying vec3 vTN;\nvoid main() {')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 tpw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          tpw = instanceMatrix * tpw;
        #endif
        vTP = (modelMatrix * tpw).xyz;
        #ifdef USE_INSTANCING
          vTN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vTN = normalize(mat3(modelMatrix) * objectNormal);
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D tTri; uniform float tScale; varying vec3 vTP; varying vec3 vTN;\nvoid main() {')
      .replace('#include <map_fragment>', `vec3 bw = pow(abs(vTN), vec3(4.0)); bw /= (bw.x + bw.y + bw.z);
        vec3 tc = texture2D(tTri, vTP.zy * tScale).rgb * bw.x + texture2D(tTri, vTP.xz * tScale).rgb * bw.y + texture2D(tTri, vTP.xy * tScale).rgb * bw.z;
        diffuseColor.rgb *= tc * 1.6;`);
  };
  return m;
}
