// Tree geometry built from a bark-textured trunk with branches and alpha-tested leaf cards.
// Leaf card normals point away from the canopy centre so foliage shades as a soft volume, not as flat planes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from './noise.js';
import { artTex } from './art.js';
import { wind } from './world.js';

function branch(r0, r1, len, segs, from, dir, vScale = 1) {
  const g = new THREE.CylinderGeometry(r1, r0, len, segs, 3, true);
  // bend slightly and scale uvs so bark texels stay square-ish
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r0 * 12)), uv.getY(i) * len * 0.5 * vScale);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.applyQuaternion(q); g.translate(from.x, from.y, from.z);
  return g;
}
// one leaf card: quad of size w x h centred at p, facing a random direction, normals blended toward (p - centre)
function card(p, w, h, centre, rng, tint, opts = {}) {
  const g = new THREE.PlaneGeometry(w, h);
  const e = new THREE.Euler(opts.rx ?? (rng() - 0.5) * 2.2, opts.ry ?? rng() * Math.PI * 2, opts.rz ?? (rng() - 0.5) * 1.2);
  if (opts.shift) g.translate(opts.shift.x, opts.shift.y, opts.shift.z); // offset before rotating, so cards pivot around the trunk
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
  g.translate(p.x, p.y, p.z);
  const pos = g.attributes.position, nor = g.attributes.normal, n = new THREE.Vector3();
  // tint is a hue hint: normalise so the brightest channel is 1 and the texture keeps its own colour
  const tr = ((tint >> 16) & 255) / 255, tg = ((tint >> 8) & 255) / 255, tb = (tint & 255) / 255, mx = Math.max(tr, tg, tb);
  const c = { r: 0.35 + 0.65 * tr / mx, g: 0.35 + 0.65 * tg / mx, b: 0.35 + 0.65 * tb / mx };
  const col = new Float32Array(pos.count * 3);
  const k = 0.82 + rng() * 0.3;
  for (let i = 0; i < pos.count; i++) {
    n.set(pos.getX(i) - centre.x, (pos.getY(i) - centre.y) * (opts.flatten ?? 1) + (opts.lift ?? 0.3), pos.getZ(i) - centre.z).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
    // inner leaves darker: fake ambient occlusion from distance to centre
    const d = Math.min(1, Math.hypot(pos.getX(i) - centre.x, pos.getY(i) - centre.y, pos.getZ(i) - centre.z) / (opts.radius ?? 2.5));
    const ao = 0.6 + 0.4 * d;
    col[i * 3] = c.r * k * ao; col[i * 3 + 1] = c.g * k * ao; col[i * 3 + 2] = c.b * k * ao;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
function finish(parts) { const g = mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)); g.computeBoundingSphere(); return g; }

const cache = {};
export function treeGeometry(type, lod = 0) {
  const key = type + lod;
  if (cache[key]) return cache[key];
  const rng = mulberry32(type.length * 977 + lod * 13 + 5);
  const hi = lod === 0, seg = hi ? 8 : 5;
  const trunk = [], leaves = [];
  const up = new THREE.Vector3(0, 1, 0);
  switch (type) {
    case 'oak': {
      trunk.push(branch(0.42, 0.26, 3.4, seg, new THREE.Vector3(0, -0.3, 0), up));
      const crown = new THREE.Vector3(0, 5.0, 0);
      const limbs = hi ? 6 : 4;
      for (let i = 0; i < limbs; i++) {
        const a = i / limbs * Math.PI * 2 + rng(), out = new THREE.Vector3(Math.cos(a), 0.9 + rng() * 0.5, Math.sin(a));
        trunk.push(branch(0.2, 0.06, 2.6 + rng(), hi ? 5 : 4, new THREE.Vector3(0, 2.8 + rng() * 0.5, 0), out));
      }
      const N = hi ? 95 : 36;
      for (let i = 0; i < N; i++) {
        // points in a squashed ellipsoid, biased to the shell
        const u = rng() * Math.PI * 2, v = Math.acos(2 * rng() - 1), r = 0.55 + Math.sqrt(rng()) * 0.45;
        const p = new THREE.Vector3(Math.sin(v) * Math.cos(u) * 2.8 * r, Math.cos(v) * 1.9 * r, Math.sin(v) * Math.sin(u) * 2.8 * r).add(crown);
        leaves.push(card(p, hi ? 1.9 : 2.6, hi ? 1.9 : 2.6, crown, rng, [0x6a8a3a, 0x5a7a32, 0x7a8a40][i % 3], { radius: 3 }));
      }
      break;
    }
    case 'birch': {
      trunk.push(branch(0.2, 0.1, 5.4, seg, new THREE.Vector3(0, -0.3, 0), up));
      for (let i = 0; i < (hi ? 5 : 3); i++) { const a = rng() * 6.28; trunk.push(branch(0.07, 0.03, 1.6, 4, new THREE.Vector3(0, 3 + i * 0.5, 0), new THREE.Vector3(Math.cos(a), 1.2, Math.sin(a)))); }
      const crown = new THREE.Vector3(0, 5.2, 0); const N = hi ? 70 : 26;
      for (let i = 0; i < N; i++) {
        const u = rng() * Math.PI * 2, v = Math.acos(2 * rng() - 1), r = 0.5 + Math.sqrt(rng()) * 0.5;
        const p = new THREE.Vector3(Math.sin(v) * Math.cos(u) * 1.5 * r, Math.cos(v) * 2.3 * r, Math.sin(v) * Math.sin(u) * 1.5 * r).add(crown);
        leaves.push(card(p, hi ? 1.3 : 1.9, hi ? 1.3 : 1.9, crown, rng, [0xa8b858, 0x98a84a, 0xb8b860][i % 3], { radius: 2.4 }));
      }
      break;
    }
    case 'pine': {
      trunk.push(branch(0.34, 0.06, 9.5, seg, new THREE.Vector3(0, -0.3, 0), up));
      const tiers = hi ? 9 : 5;
      for (let t = 0; t < tiers; t++) {
        const y = 2.0 + t * (7.2 / tiers), R = 2.6 * (1 - t / tiers) + 0.5, n = hi ? 9 : 6;
        const centre = new THREE.Vector3(0, y + 0.6, 0);
        for (let k = 0; k < n; k++) {
          const a = k / n * Math.PI * 2 + t * 0.7 + rng() * 0.3;
          // card extends outward from the trunk and droops
          const g = card(new THREE.Vector3(0, y, 0), R * 1.15, 1.1, centre, rng, [0x3a5a38, 0x2e4e30, 0x44603a][k % 3],
            { rx: 0, ry: -a, rz: -0.35 - rng() * 0.2, shift: new THREE.Vector3(R * 0.55, 0, 0), radius: R, lift: 0.8, flatten: 0.5 });
          leaves.push(g);
          if (hi && k % 2 === 0) leaves.push(card(new THREE.Vector3(0, y + 0.25, 0), R * 0.9, 1.0, centre, rng, 0x355534, { rx: Math.PI / 2 - 0.4, ry: -a + 0.3, rz: 0, shift: new THREE.Vector3(R * 0.45, 0, 0), radius: R, lift: 1 }));
        }
      }
      // top spike
      for (let k = 0; k < 3; k++) leaves.push(card(new THREE.Vector3(0, 9.6, 0), 0.9, 1.8, new THREE.Vector3(0, 9, 0), rng, 0x3a5a38, { rx: 0, ry: k * 1.05, rz: 0 }));
      break;
    }
    case 'bush': case 'berrybush': {
      trunk.push(branch(0.05, 0.02, 0.6, 3, new THREE.Vector3(0, 0, 0), up));
      const crown = new THREE.Vector3(0, 0.55, 0); const N = hi ? 22 : 10;
      for (let i = 0; i < N; i++) {
        const u = rng() * Math.PI * 2, v = Math.acos(rng()), r = 0.5 + rng() * 0.5;
        const p = new THREE.Vector3(Math.sin(v) * Math.cos(u) * 0.9 * r, Math.cos(v) * 0.6 * r + 0.15, Math.sin(v) * Math.sin(u) * 0.9 * r).add(new THREE.Vector3(0, 0.25, 0));
        leaves.push(card(p, 0.9, 0.9, crown, rng, type === 'berrybush' ? [0x4a6a34, 0x3e5e2e][i % 2] : [0x5a7a36, 0x6a8038][i % 2], { radius: 1 }));
      }
      break;
    }
    case 'deadtree': {
      trunk.push(branch(0.36, 0.12, 5.2, seg, new THREE.Vector3(0, -0.3, 0), up));
      for (let i = 0; i < (hi ? 7 : 4); i++) {
        const a = rng() * 6.28, from = new THREE.Vector3(0, 2.2 + rng() * 2.6, 0), dir = new THREE.Vector3(Math.cos(a), 0.4 + rng() * 0.9, Math.sin(a));
        trunk.push(branch(0.1, 0.02, 1.6 + rng() * 1.4, 4, from, dir));
        if (hi) { const end = from.clone().add(dir.clone().normalize().multiplyScalar(1.2)); trunk.push(branch(0.04, 0.01, 0.9, 3, end, new THREE.Vector3(dir.x + (rng() - 0.5), 1, dir.z + (rng() - 0.5)))); }
      }
      // a few dry leaves clinging on
      for (let i = 0; i < (hi ? 8 : 3); i++) leaves.push(card(new THREE.Vector3((rng() - 0.5) * 3, 4 + rng() * 1.5, (rng() - 0.5) * 3), 1.0, 1.0, new THREE.Vector3(0, 4.5, 0), rng, 0x9a8050, {}));
      break;
    }
  }
  return cache[key] = { trunk: finish(trunk), leaves: finish(leaves) };
}

// shared materials
const mats = {};
function addWind(m, base, amp) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime; sh.uniforms.uStrength = wind.uStrength;
    sh.vertexShader = 'uniform float uTime; uniform float uStrength;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.0);
      #endif
      float hgt = max(0.0, transformed.y - ${base.toFixed(2)});
      float sw = hgt * uStrength * ${amp.toFixed(3)};
      float ph = uTime * 1.5 + ip.x * 0.31 + ip.z * 0.23;
      transformed.x += (sin(ph) + 0.35 * sin(ph * 2.7 + transformed.y)) * sw;
      transformed.z += (cos(ph * 0.8) + 0.3 * sin(ph * 3.1 + transformed.x)) * sw * 0.7;
      transformed.y += sin(ph * 2.3 + transformed.x * 2.0) * sw * 0.15;`);
  };
  return m;
}
// keep alpha-tested foliage solid at a distance: boost alpha by the sampled mip level
export function foliageAlphaFix(m, texSize = 256) {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh) => {
    prev && prev(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
      #ifdef USE_MAP
        vec2 mipUv = vMapUv * ${texSize.toFixed(1)};
        float mipL = max(0.0, 0.5 * log2(max(dot(dFdx(mipUv), dFdx(mipUv)), dot(dFdy(mipUv), dFdy(mipUv)))));
        diffuseColor.a *= 1.0 + mipL * 0.35;
      #endif
      if (diffuseColor.a < alphaTest) discard;`);
  };
  return m;
}
export function treeMaterials(type) {
  if (mats[type]) return mats[type];
  const bark = addWind(new THREE.MeshStandardMaterial({ map: artTex(type === 'birch' ? 'barkBirch' : 'bark'), roughness: 0.95, color: type === 'deadtree' ? 0x9a9088 : 0xffffff }), 2.5, 0.012);
  const leafTex = artTex(type === 'pine' ? 'needles' : type === 'birch' ? 'leavesBirch' : type === 'deadtree' ? 'leavesDead' : 'leavesOak');
  const isBush = type === 'bush' || type === 'berrybush';
  const leaves = addWind(new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.85 }), isBush ? 0.2 : 1.5, isBush ? 0.05 : 0.03);
  foliageAlphaFix(leaves);
  if (['oak', 'birch', 'bush', 'berrybush'].includes(type)) {
    // seasons: leaf clusters turn toward an autumn hue, then drop away cluster by cluster in winter
    const S = leaves.userData.season = { uFall: { value: 0 }, uBare: { value: 0 }, uFallCol: { value: new THREE.Color(type === 'birch' ? 0xe0a820 : type === 'oak' ? 0xc8501a : 0xa86a28) } };
    const prev = leaves.onBeforeCompile;
    leaves.onBeforeCompile = (sh) => {
      prev(sh); Object.assign(sh.uniforms, S);
      sh.fragmentShader = 'uniform float uFall, uBare; uniform vec3 uFallCol;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          #ifdef USE_MAP
            vec2 cell = floor(vMapUv * 5.0);
            float hb = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
            float hb2 = fract(hb * 7.31 + 0.17);
            float lw = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
            diffuseColor.rgb = mix(diffuseColor.rgb, uFallCol * (0.3 + lw * 2.6) * (0.75 + hb2 * 0.5), clamp(uFall * (0.55 + hb2 * 0.7), 0.0, 1.0));
            if (hb < uBare) discard;
          #endif`);
    };
  }
  return mats[type] = { bark, leaves };
}
