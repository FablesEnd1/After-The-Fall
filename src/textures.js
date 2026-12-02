import * as THREE from 'three';
import { mulberry32 } from './noise.js';

function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function noiseFill(ctx, w, h, base, amp, rng, size = 1) {
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * amp;
    img.data[i] = Math.max(0, Math.min(255, base[0] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, base[1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, base[2] + n));
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
const cache = {};
export function getTex(name) {
  if (cache[name]) return cache[name];
  const rng = mulberry32(name.length * 997 + name.charCodeAt(0));
  let c, g;
  switch (name) {
    case 'grain': { // terrain detail, grayscale near white
      [c, g] = canvas(256); noiseFill(g, 256, 256, [220, 220, 220], 70, rng);
      for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${rng() < 0.5 ? '255,255,255' : '90,90,90'},${0.08 + rng() * 0.12})`; g.beginPath(); g.arc(rng() * 256, rng() * 256, 1 + rng() * 6, 0, 7); g.fill(); }
      cache[name] = tex(c, true, true); break;
    }
    case 'asphalt': {
      [c, g] = canvas(256, 512); noiseFill(g, 256, 512, [62, 62, 64], 30, rng);
      for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(20,20,20,${0.3 + rng() * 0.4})`; g.lineWidth = 1 + rng(); g.beginPath(); let x = rng() * 256, y = rng() * 512; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rng() - 0.5) * 30; y += (rng() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 25; i++) { g.fillStyle = `rgba(40,40,38,${0.4 + rng() * 0.3})`; g.beginPath(); g.ellipse(rng() * 256, rng() * 512, 4 + rng() * 14, 3 + rng() * 10, rng() * 3, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(210,190,90,0.75)'; g.fillRect(122, 0, 4, 512); g.fillRect(130, 0, 4, 512);
      g.fillStyle = 'rgba(220,220,220,0.6)'; g.fillRect(8, 0, 4, 512); g.fillRect(244, 0, 4, 512);
      cache[name] = tex(c); break;
    }
    case 'planks': {
      [c, g] = canvas(256); g.fillStyle = '#8a6440'; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 32) {
        const shade = 0.75 + rng() * 0.35;
        g.fillStyle = `rgb(${138 * shade | 0},${100 * shade | 0},${64 * shade | 0})`; g.fillRect(0, y, 256, 31);
        for (let k = 0; k < 30; k++) { g.strokeStyle = `rgba(60,40,20,${0.15 + rng() * 0.2})`; g.beginPath(); const yy = y + rng() * 31; g.moveTo(0, yy); g.bezierCurveTo(80, yy + rng() * 4 - 2, 160, yy + rng() * 4 - 2, 256, yy); g.stroke(); }
        g.fillStyle = 'rgba(30,20,10,0.8)'; g.fillRect(0, y + 31, 256, 1);
        const xs = rng() * 256; g.fillRect(xs, y, 2, 31);
      }
      cache[name] = tex(c); break;
    }
    case 'siding': {
      [c, g] = canvas(256); g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 21) { const gr = g.createLinearGradient(0, y, 0, y + 21); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.85, '#d0d0d0'); gr.addColorStop(1, '#8f8f8f'); g.fillStyle = gr; g.fillRect(0, y, 256, 21); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(80,70,50,${rng() * 0.15})`; g.fillRect(rng() * 256, rng() * 256, rng() * 30, rng() * 60); }
      for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(40,50,30,${0.1 + rng() * 0.2})`; g.fillRect(rng() * 256, 200 + rng() * 56, 3 + rng() * 10, 56); }
      cache[name] = tex(c); break;
    }
    case 'brick': {
      [c, g] = canvas(256); g.fillStyle = '#9a9184'; g.fillRect(0, 0, 256, 256);
      for (let y = 0, r = 0; y < 256; y += 16, r++) for (let x = (r % 2) * -16; x < 256; x += 32) {
        const s = 0.75 + rng() * 0.3; g.fillStyle = `rgb(${150 * s | 0},${70 * s | 0},${50 * s | 0})`; g.fillRect(x + 1, y + 1, 30, 14);
      }
      cache[name] = tex(c); break;
    }
    case 'shingles': {
      [c, g] = canvas(256); g.fillStyle = '#333'; g.fillRect(0, 0, 256, 256);
      for (let y = 0, r = 0; y < 256; y += 16, r++) for (let x = (r % 2) * -12; x < 256; x += 24) {
        const s = 0.6 + rng() * 0.5; g.fillStyle = `rgb(${70 * s | 0},${62 * s | 0},${58 * s | 0})`; g.fillRect(x + 1, y + 1, 22, 15);
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 1, y + 13, 22, 3);
      }
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(60,80,40,${rng() * 0.3})`; g.beginPath(); g.arc(rng() * 256, rng() * 256, 4 + rng() * 14, 0, 7); g.fill(); }
      cache[name] = tex(c); break;
    }
    case 'concrete': {
      [c, g] = canvas(256); noiseFill(g, 256, 256, [150, 148, 142], 26, rng);
      for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(70,65,55,${rng() * 0.18})`; g.beginPath(); g.arc(rng() * 256, rng() * 256, 6 + rng() * 30, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(60,60,60,0.5)'; g.strokeRect(0, 0, 256, 256);
      for (let i = 0; i < 10; i++) { g.strokeStyle = 'rgba(40,40,40,0.5)'; g.beginPath(); let x = rng() * 256, y = rng() * 256; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rng() - 0.5) * 40; y += (rng() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
      cache[name] = tex(c); break;
    }
    case 'metal': {
      [c, g] = canvas(256); g.fillStyle = '#888'; g.fillRect(0, 0, 256, 256);
      for (let x = 0; x < 256; x += 16) { const gr = g.createLinearGradient(x, 0, x + 16, 0); gr.addColorStop(0, '#6c6c6c'); gr.addColorStop(0.5, '#b0b0b0'); gr.addColorStop(1, '#6c6c6c'); g.fillStyle = gr; g.fillRect(x, 0, 16, 256); }
      for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(${120 + rng() * 60},${60 + rng() * 20},20,${rng() * 0.35})`; g.beginPath(); g.arc(rng() * 256, rng() * 256, 2 + rng() * 18, 0, 7); g.fill(); }
      cache[name] = tex(c); break;
    }
    case 'stonewall': {
      [c, g] = canvas(256); g.fillStyle = '#555'; g.fillRect(0, 0, 256, 256);
      for (let y = 0, r = 0; y < 256; y += 32, r++) for (let x = (r % 2) * -20; x < 256; x += 40 + rng() * 10) {
        const s = 0.6 + rng() * 0.4; g.fillStyle = `rgb(${140 * s | 0},${135 * s | 0},${125 * s | 0})`; g.beginPath(); g.roundRect(x + 2, y + 2, 38, 28, 6); g.fill();
      }
      cache[name] = tex(c); break;
    }
    case 'waternormal': {
      [c, g] = canvas(256); const img = g.createImageData(256, 256);
      const h = new Float32Array(256 * 256);
      for (let k = 0; k < 60; k++) { const fx = Math.floor(rng() * 6) + 1, fy = Math.floor(rng() * 6) + 1, ph = rng() * 6.28, a = 1 / (fx + fy); for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) h[y * 256 + x] += a * Math.sin((x * fx + y * fy) / 256 * Math.PI * 2 + ph); }
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
        const dx = h[y * 256 + ((x + 1) & 255)] - h[y * 256 + ((x + 255) & 255)], dy = h[((y + 1) & 255) * 256 + x] - h[((y + 255) & 255) * 256 + x];
        const i = (y * 256 + x) * 4; img.data[i] = 128 - dx * 90; img.data[i + 1] = 128 - dy * 90; img.data[i + 2] = 255; img.data[i + 3] = 255;
      }
      g.putImageData(img, 0, 0); cache[name] = tex(c, true, false); break;
    }
    case 'bark': {
      [c, g] = canvas(64, 256); g.fillStyle = '#5a4430'; g.fillRect(0, 0, 64, 256);
      for (let i = 0; i < 80; i++) { g.strokeStyle = `rgba(${rng() < 0.5 ? '30,20,10' : '120,95,70'},0.5)`; g.lineWidth = 1 + rng() * 2; const x = rng() * 64; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rng() - 0.5) * 6, 256); g.stroke(); }
      cache[name] = tex(c); break;
    }
    case 'cloud': {
      [c, g] = canvas(512); g.clearRect(0, 0, 512, 512);
      for (let i = 0; i < 260; i++) { const x = rng() * 512, y = rng() * 512, r = 20 + rng() * 70; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) { g.save(); g.translate(ox, oy); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore(); } }
      cache[name] = tex(c); break;
    }
    case 'smoke': {
      [c, g] = canvas(64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      cache[name] = tex(c, false); break;
    }
    case 'blood': {
      [c, g] = canvas(64); for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(120,10,10,0.7)'; g.beginPath(); g.arc(32 + (rng() - 0.5) * 30, 32 + (rng() - 0.5) * 30, 3 + rng() * 9, 0, 7); g.fill(); }
      cache[name] = tex(c, false); break;
    }
  }
  return cache[name];
}

// Box geometry whose UVs are scaled to world meters (texture tiles every `scale` meters)
export function boxGeo(w, h, d, scale = 2) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / scale, uv.getY(i) * dims[f][1] / scale);
  }
  return geo;
}

const mats = {};
export function mat(name) {
  if (mats[name]) return mats[name];
  let m;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  switch (name) {
    case 'vc': m = std({ vertexColors: true, roughness: 0.9, flatShading: true }); break;
    case 'vcSmooth': m = std({ vertexColors: true, roughness: 0.9 }); break;
    case 'planks': m = std({ map: getTex('planks'), roughness: 0.85 }); break;
    case 'plankDark': m = std({ map: getTex('planks'), color: 0x8a7a6a, roughness: 0.9 }); break;
    case 'sidingWhite': m = std({ map: getTex('siding'), color: 0xd8d4c8, roughness: 0.85 }); break;
    case 'sidingBlue': m = std({ map: getTex('siding'), color: 0x8aa0b0, roughness: 0.85 }); break;
    case 'sidingYellow': m = std({ map: getTex('siding'), color: 0xc8b884, roughness: 0.85 }); break;
    case 'sidingRed': m = std({ map: getTex('siding'), color: 0xa06458, roughness: 0.85 }); break;
    case 'sidingGreen': m = std({ map: getTex('siding'), color: 0x8a9c80, roughness: 0.85 }); break;
    case 'brick': m = std({ map: getTex('brick'), roughness: 0.95 }); break;
    case 'shingles': m = std({ map: getTex('shingles'), roughness: 0.95 }); break;
    case 'concrete': m = std({ map: getTex('concrete'), roughness: 0.95 }); break;
    case 'stonewall': m = std({ map: getTex('stonewall'), roughness: 0.95 }); break;
    case 'metal': m = std({ map: getTex('metal'), roughness: 0.6, metalness: 0.4 }); break;
    case 'rust': m = std({ map: getTex('metal'), color: 0xa07050, roughness: 0.8, metalness: 0.3 }); break;
    case 'trim': m = std({ map: getTex('planks'), color: 0xe0dccf, roughness: 0.8 }); break;
    case 'trimDark': m = std({ map: getTex('planks'), color: 0x5a4a3a, roughness: 0.85 }); break;
    case 'floor': m = std({ map: getTex('planks'), color: 0x9a8070, roughness: 0.8 }); break;
    case 'interior': m = std({ color: 0xb8b0a0, map: getTex('concrete'), roughness: 0.95 }); break;
    case 'glass': m = new THREE.MeshStandardMaterial({ color: 0x223038, roughness: 0.1, metalness: 0.6, transparent: true, opacity: 0.55 }); break;
    case 'asphalt': m = std({ map: getTex('asphalt'), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); break;
    case 'dark': m = std({ color: 0x1a1a1a, roughness: 1 }); break;
    case 'cloth': m = std({ color: 0x5a6a4a, roughness: 1, side: THREE.DoubleSide }); break;
    case 'clothTan': m = std({ color: 0x9a8a6a, roughness: 1, side: THREE.DoubleSide }); break;
    case 'carpaint0': case 'carpaint1': case 'carpaint2': case 'carpaint3': case 'carpaint4': case 'carpaint5': {
      const cols = [0x7a2a22, 0x2a4a6a, 0x5a5a52, 0x8a7a3a, 0x2a4a32, 0xb0aca0];
      m = std({ color: cols[+name.slice(-1)], map: getTex('metal'), roughness: 0.7, metalness: 0.3 }); break;
    }
    default: m = std({ color: 0xff00ff });
  }
  mats[name] = m;
  return m;
}
