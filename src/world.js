// Chunked world streaming: terrain LOD, roads, vegetation instancing, resource nodes, buildings.
import * as THREE from 'three';
import { CHUNK, WORLD_HALF, WATER_LEVEL, terrainHeight, baseHeight, roadQuery, inZone, segments, roads, buildings, props, riverX } from './worldgen.js';
import { Simplex, mulberry32, smoothstep, lerp, clamp, hash2 } from './noise.js';
import { model } from './models.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { treeGeometry, treeMaterials, foliageAlphaFix } from './trees.js';
import { getTex, mat } from './textures.js';
import { makeTerrainMaterial, makeTriplanarMaterial, artTex } from './art.js';
import { makeBox, addCollider, removeCollider } from './collision.js';

const S3 = new Simplex(99);
export const wind = { uTime: { value: 0 }, uStrength: { value: 1 } };
function addWind(m, base, amp) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = wind.uTime; sh.uniforms.uStrength = wind.uStrength;
    sh.vertexShader = 'uniform float uTime; uniform float uStrength;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
      #else
        vec3 ip = vec3(0.0);
      #endif
      float sw = max(0.0, transformed.y - ${base.toFixed(2)}) * uStrength * ${amp.toFixed(3)};
      transformed.x += sin(uTime * 1.6 + ip.x * 0.35 + ip.z * 0.21) * sw;
      transformed.z += cos(uTime * 1.25 + ip.x * 0.17 + ip.z * 0.31) * sw * 0.7;`);
  };
  return m;
}
const treeMat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }), 1.8, 0.035);
// textured grass cards tinted per instance to match the ground beneath them
export const grassMat = foliageAlphaFix(addWind(new THREE.MeshStandardMaterial({ map: artTex('grassCard'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }), 0.0, 0.22));
{ const ob = grassMat.onBeforeCompile; grassMat.onBeforeCompile = (sh) => { ob(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')); }; }
let grassGeo = null;
function grassCardGeo() {
  if (grassGeo) return grassGeo;
  const parts = [];
  for (let k = 0; k < 3; k++) { const g = new THREE.PlaneGeometry(1.1, 0.62); g.translate(0, 0.31, 0); g.rotateY(k * Math.PI / 3); parts.push(g); }
  grassGeo = mergeGeometries(parts);
  const n = grassGeo.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  return grassGeo;
}
const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
const rockMat = makeTriplanarMaterial('rock', 0.45, { vertexColors: true, flat: true });
export { treeMat, propMat };

// resource node definitions
export const NODE_DEFS = {
  pine:      { model: 'pine', hp: 90, kind: 'tree', yield: 'wood', col: [0.35, 3], respawn: 2880 },
  oak:       { model: 'oak', hp: 110, kind: 'tree', yield: 'wood', col: [0.4, 3], respawn: 2880 },
  birch:     { model: 'birch', hp: 70, kind: 'tree', yield: 'wood', col: [0.25, 3], respawn: 2880 },
  deadtree:  { model: 'deadtree', hp: 45, kind: 'tree', yield: 'wood', col: [0.3, 3], respawn: 2880 },
  rock:      { model: 'rock', hp: 90, kind: 'rock', yield: 'stone', col: [1.1, 1.2], respawn: 2880 },
  ore:       { model: 'ore', hp: 130, kind: 'ore', yield: 'iron_ore', col: [1.1, 1.3], respawn: 4320 },
  scrappile: { model: 'scrappile', hp: 50, kind: 'scrap', yield: 'scrap', col: null, respawn: 2880 },
  berrybush: { model: 'berrybush', pick: { berries: [2, 4], fiber: [0, 2] }, respawn: 1440, label: 'Pick Berries' },
  fiberplant:{ model: 'fiberplant', pick: { fiber: [3, 6] }, respawn: 1440, label: 'Gather Fiber' },
  mushroom:  { model: 'mushroom', pick: { mushroom: [1, 2] }, respawn: 1440, label: 'Pick Mushrooms' },
  loosestone:{ model: 'loosestone', pick: { stone: [2, 3] }, respawn: 1440, label: 'Pick up Stones' },
  sticks:    { model: 'sticks', pick: { wood: [2, 3] }, respawn: 1440, label: 'Pick up Sticks' },
  bush:      { model: 'bush', decor: true },
};

export function forestDensity(x, z) {
  return smoothstep(-0.15, 0.45, S3.fbm(x * 0.0035 + 10, z * 0.0035 - 7, 3));
}

export class World {
  constructor(scene, game) {
    this.scene = scene; this.game = game;
    this.chunks = new Map();
    this.nodes = new Map(); // id -> node
    this.depleted = {};     // id -> respawn game-minute
    this.loadedBuildings = new Map();
    this.loadedProps = new Map();
    this.queue = [];
    this.terrainMat = makeTerrainMaterial();
    this.roadMat = mat('asphalt');
    this.buildWater();
    this.center = { cx: 1e9, cz: 1e9 };
    this.radius = 5;
    this.loadBudget = 2;
  }
  buildWater() {
    const geo = new THREE.PlaneGeometry(2200, 2200, 1, 1); geo.rotateX(-Math.PI / 2);
    const n = getTex('waternormal'); n.repeat.set(300, 300);
    this.waterMat = new THREE.MeshStandardMaterial({ color: 0x24464c, roughness: 0.06, metalness: 0.0, normalMap: n, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.86, envMapIntensity: 1.4 });
    this.water = new THREE.Mesh(geo, this.waterMat);
    this.water.position.y = WATER_LEVEL; this.water.receiveShadow = true;
    this.scene.add(this.water);
  }
  key(cx, cz) { return cx + ',' + cz; }

  update(px, pz, dt, gameMinutes) {
    wind.uTime.value += dt;
    this.waterMat.normalMap.offset.x += dt * 0.004; this.waterMat.normalMap.offset.y += dt * 0.0025;
    const cx = Math.floor(px / CHUNK), cz = Math.floor(pz / CHUNK);
    if (cx !== this.center.cx || cz !== this.center.cz) { this.center = { cx, cz }; this.refreshWanted(); }
    // process build queue
    // time-sliced streaming: at least one job, then keep going while under ~5ms
    const t0 = performance.now();
    let n = 0;
    while (this.queue.length && (n === 0 || performance.now() - t0 < 5)) {
      const job = this.queue.shift();
      const ch = this.chunks.get(job.key);
      if (!ch) continue;
      this.applyLOD(ch); n++;
    }
    // buildings / props streaming
    this._bTimer = (this._bTimer || 0) - dt;
    if (this._bTimer <= 0) { this._bTimer = 0.5; this.streamBuildings(px, pz); }
    // respawns
    this._rTimer = (this._rTimer || 0) - dt;
    if (this._rTimer <= 0) { this._rTimer = 5; this.checkRespawns(gameMinutes); }
  }
  refreshWanted() {
    const { cx, cz } = this.center, R = this.radius;
    const lim = Math.ceil(WORLD_HALF / CHUNK) + 1;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) {
      const x = cx + i, z = cz + j;
      if (x < -lim || x >= lim || z < -lim || z >= lim) continue;
      const k = this.key(x, z);
      let ch = this.chunks.get(k);
      const ring = Math.max(Math.abs(i), Math.abs(j));
      const tl = ring <= 1 ? 0 : ring <= 3 ? 1 : 2;
      const vl = ring <= 1 ? 0 : ring <= 3 ? 1 : ring <= 4 ? 2 : 3; // 3 = no vegetation
      if (!ch) { ch = { cx: x, cz: z, key: k, tl: -1, vl: -1, wantT: tl, wantV: vl, ring }; this.chunks.set(k, ch); }
      ch.wantT = tl; ch.wantV = vl; ch.ring = ring;
      if (ch.tl !== tl || ch.vl !== vl) this.queue.push({ key: k, d: ring });
    }
    for (const [k, ch] of this.chunks) {
      if (Math.abs(ch.cx - cx) > R + 1 || Math.abs(ch.cz - cz) > R + 1) this.unloadChunk(ch);
    }
    // dedupe & sort by distance
    const seen = new Set();
    this.queue = this.queue.filter(j => { if (seen.has(j.key)) return false; seen.add(j.key); return true; });
    this.queue.forEach(j => { const ch = this.chunks.get(j.key); j.d = ch ? ch.ring : 99; });
    this.queue.sort((a, b) => a.d - b.d);
  }
  rebuildVegetation() { for (const ch of this.chunks.values()) { ch.vl = -1; } this.center = { cx: 1e9, cz: 1e9 }; }
  forceLoadAround(px, pz) {
    this.center = { cx: Math.floor(px / CHUNK), cz: Math.floor(pz / CHUNK) };
    this.refreshWanted();
    while (this.queue.length) { const j = this.queue.shift(); const ch = this.chunks.get(j.key); if (ch) this.applyLOD(ch); }
    this.streamBuildings(px, pz);
  }
  applyLOD(ch) {
    if (ch.tl !== ch.wantT) {
      if (ch.terrain) { this.scene.remove(ch.terrain); ch.terrain.geometry.dispose(); }
      ch.terrain = this.buildTerrain(ch.cx, ch.cz, [40, 16, 8][ch.wantT]);
      ch.terrain.receiveShadow = ch.wantT === 0 || ch.wantT === 1;
      this.scene.add(ch.terrain);
      ch.tl = ch.wantT;
      if (!ch.roads) { ch.roads = this.buildRoads(ch.cx, ch.cz); if (ch.roads) this.scene.add(ch.roads); }
    }
    if (ch.vl !== ch.wantV) {
      this.buildVegetation(ch, ch.wantV);
      ch.vl = ch.wantV;
    }
  }
  unloadChunk(ch) {
    if (ch.terrain) { this.scene.remove(ch.terrain); ch.terrain.geometry.dispose(); }
    if (ch.roads) { this.scene.remove(ch.roads); ch.roads.geometry.dispose(); }
    this.clearVegetation(ch, true);
    this.chunks.delete(ch.key);
  }

  // ---------- Terrain ----------
  // per-vertex terrain description: grass tint (rgb multiplier) + layer weights (dirt, rock, sand, snow)
  terrainLayers(x, z, h, slope, tint, splat) {
    const n = S3.noise(x * 0.01, z * 0.01) * 0.5 + S3.noise(x * 0.05, z * 0.05) * 0.25;
    const dry = smoothstep(-0.3, 0.6, S3.noise(x * 0.002 + 40, z * 0.002));
    const forest = forestDensity(x, z);
    // grass hue: lush green -> dry olive; forests darker
    let r = lerp(0.9, 1.25, dry), g = lerp(0.98, 0.95, dry), b = lerp(0.85, 0.75, dry);
    const fd = 1 - forest * 0.28; r *= fd; g *= fd; b *= fd * 0.95;
    tint[0] = r + n * 0.08; tint[1] = g + n * 0.08; tint[2] = b + n * 0.04;
    const alpine = smoothstep(55, 95, h + n * 10);
    const rock = Math.min(1, smoothstep(0.36, 0.58, slope + n * 0.1) + alpine * 0.55);
    const snow = smoothstep(100, 122, h + n * 12) * (1 - smoothstep(0.45, 0.7, slope) * 0.8);
    const sand = smoothstep(2.4, 0.8, h) * (1 - rock);
    let dirt = Math.max(forest * 0.35 * (0.6 + n), smoothstep(0, -2, h) * 0.9);
    const rq = roadQuery(x, z);
    if (rq.seg && !rq.seg.bridge) dirt = Math.max(dirt, smoothstep(4, 0.8, rq.dist) * 0.95);
    if (inZone(x, z, 0.5)) dirt = Math.max(dirt, 0.6 + n * 0.3);
    // normalise so weights never exceed 1 in total
    let tot = dirt + rock + sand + snow; const k = tot > 1 ? 1 / tot : 1;
    splat[0] = dirt * k; splat[1] = rock * k; splat[2] = sand * k; splat[3] = snow * k;
  }
  buildTerrain(cx, cz, seg) {
    const size = CHUNK, step = size / seg;
    const ox = cx * size, oz = cz * size;
    const n = seg + 1;
    // heights with 1-cell border for normals
    const H = new Float32Array((n + 2) * (n + 2));
    for (let j = -1; j <= n; j++) for (let i = -1; i <= n; i++) H[(j + 1) * (n + 2) + (i + 1)] = terrainHeight(ox + i * step, oz + j * step);
    const hAt = (i, j) => H[(j + 1) * (n + 2) + (i + 1)];
    const vcount = n * n + 4 * n; // + skirts
    const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3), spl = new Float32Array(vcount * 4);
    const c3 = [0, 0, 0], s4 = [0, 0, 0, 0];
    let v = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = ox + i * step, z = oz + j * step, h = hAt(i, j);
      const dx = hAt(i + 1, j) - hAt(i - 1, j), dz = hAt(i, j + 1) - hAt(i, j - 1);
      let nx = -dx, ny = 2 * step, nz = -dz; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      pos[v * 3] = i * step; pos[v * 3 + 1] = h; pos[v * 3 + 2] = j * step;
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
      this.terrainLayers(x, z, h, 1 - ny, c3, s4);
      col[v * 3] = c3[0]; col[v * 3 + 1] = c3[1]; col[v * 3 + 2] = c3[2];
      spl[v * 4] = s4[0]; spl[v * 4 + 1] = s4[1]; spl[v * 4 + 2] = s4[2]; spl[v * 4 + 3] = s4[3];
      v++;
    }
    const idx = [];
    for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // skirts: duplicate edge vertices lowered
    const edges = [];
    for (let i = 0; i < n; i++) edges.push([i, 0]);
    for (let j = 0; j < n; j++) edges.push([n - 1, j]);
    for (let i = n - 1; i >= 0; i--) edges.push([i, n - 1]);
    for (let j = n - 1; j >= 0; j--) edges.push([0, j]);
    const skirtStart = v;
    const edgeIdx = [];
    for (const [i, j] of edges.slice(0, 4 * n)) {
      const src = j * n + i;
      if (v >= vcount) break;
      pos[v * 3] = pos[src * 3]; pos[v * 3 + 1] = pos[src * 3 + 1] - 3; pos[v * 3 + 2] = pos[src * 3 + 2];
      nor.set(nor.subarray(src * 3, src * 3 + 3), v * 3); col.set(col.subarray(src * 3, src * 3 + 3), v * 3); spl.set(spl.subarray(src * 4, src * 4 + 4), v * 4);
      edgeIdx.push([src, v]); v++;
    }
    for (let k = 0; k < edgeIdx.length - 1; k++) {
      const [a, as] = edgeIdx[k], [b, bs] = edgeIdx[k + 1];
      if (a === b) continue;
      idx.push(a, b, as, b, bs, as);
      idx.push(a, as, b, b, as, bs);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('tint', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('splat', new THREE.BufferAttribute(spl, 4));
    geo.setIndex(idx);
    geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new THREE.Mesh(geo, this.terrainMat);
    m.position.set(ox, 0, oz);
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }

  // ---------- Roads ----------
  buildRoads(cx, cz) {
    const x0 = cx * CHUNK, z0 = cz * CHUNK, x1 = x0 + CHUNK, z1 = z0 + CHUNK;
    const pos = [], uv = [], idx = [];
    for (const road of roads) {
      let vstart = 0;
      for (let k = 0; k < road.pts.length - 1; k++) {
        const [ax, az] = road.pts[k], [bx, bz] = road.pts[k + 1];
        const mx = (ax + bx) / 2, mz = (az + bz) / 2;
        if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1) continue;
        const pa = road.pts[Math.max(0, k - 1)], pb = road.pts[Math.min(road.pts.length - 1, k + 2)];
        const w = road.w;
        const dirA = [bx - pa[0], bz - pa[1]], dirB = [pb[0] - ax, pb[1] - az];
        const nA = norm2(-dirA[1], dirA[0]), nB = norm2(-dirB[1], dirB[0]);
        const ha = road.hs[k] + 0.06, hb = road.hs[k + 1] + 0.06;
        const L = Math.hypot(bx - ax, bz - az);
        const v0 = (k * 8) / (w * 2), v1 = v0 + L / (w * 2);
        const base = pos.length / 3;
        pos.push(ax + nA[0] * w, ha, az + nA[1] * w, ax - nA[0] * w, ha, az - nA[1] * w, bx + nB[0] * w, hb, bz + nB[1] * w, bx - nB[0] * w, hb, bz - nB[1] * w);
        uv.push(0, v0, 1, v0, 0, v1, 1, v1);
        idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      }
    }
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    for (let i = 0; i < pos.length; i += 3) { pos[i] -= x0; pos[i + 2] -= z0; }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, this.roadMat);
    m.position.set(x0, 0, z0); m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }

  // ---------- Vegetation & nodes ----------
  genNodes(cx, cz) {
    // deterministic list for chunk
    const rng = mulberry32((cx * 92837111) ^ (cz * 689287499) ^ 0x5bd1e995);
    const list = [];
    const x0 = cx * CHUNK, z0 = cz * CHUNK;
    const fd = forestDensity(x0 + 32, z0 + 32);
    const nTrees = Math.floor(10 + fd * 60);
    const tryPlace = (type, count, opts = {}) => {
      for (let k = 0; k < count; k++) {
        const x = x0 + rng() * CHUNK, z = z0 + rng() * CHUNK;
        const r1 = rng(), r2 = rng(), r3 = rng();
        if (Math.abs(x) > WORLD_HALF - 20 || Math.abs(z) > WORLD_HALF - 20) continue;
        if (opts.forest && r1 > forestDensity(x, z) * 1.15 + 0.08) continue;
        const h = terrainHeight(x, z);
        if (h < (opts.minH ?? 1.2)) continue;
        if (opts.maxH && h > opts.maxH) continue;
        const rq = roadQuery(x, z); if (rq.dist < (opts.roadPad ?? 3)) continue;
        if (inZone(x, z, opts.zonePad ?? 3)) continue;
        if (opts.near && !opts.near(x, z, h)) continue;
        const e = 1.2; const sl = Math.abs(terrainHeight(x + e, z) - terrainHeight(x - e, z)) + Math.abs(terrainHeight(x, z + e) - terrainHeight(x, z - e));
        if (sl > (opts.maxSlope ?? 1.6)) continue;
        let t = typeof type === 'function' ? type(x, z, h, r2) : type;
        list.push({ type: t, x, y: h, z, rot: r3 * Math.PI * 2, s: (opts.smin ?? 0.8) + r2 * ((opts.smax ?? 1.3) - (opts.smin ?? 0.8)), i: list.length });
      }
    };
    tryPlace((x, z, h, r) => {
      if (h > 60 || z < -500) return r < 0.85 ? 'pine' : 'deadtree';
      const dryish = S3.noise(x * 0.002 + 40, z * 0.002);
      if (dryish > 0.45) return r < 0.5 ? 'deadtree' : 'birch';
      return r < 0.4 ? 'pine' : r < 0.75 ? 'oak' : r < 0.92 ? 'birch' : 'deadtree';
    }, nTrees, { forest: true, maxH: 118, smin: 0.75, smax: 1.35 });
    tryPlace('rock', 3 + Math.floor(rng() * 4), { maxSlope: 3, smin: 0.6, smax: 1.6 });
    const hills = smoothstep(18, 40, baseHeight(x0 + 32, z0 + 32));
    tryPlace('ore', Math.floor(hills * 4 + (rng() < 0.15 ? 1 : 0)), { maxSlope: 3, smin: 0.8, smax: 1.2 });
    tryPlace('berrybush', 2 + Math.floor(rng() * 3), { smin: 0.8, smax: 1.1 });
    tryPlace('bush', 6 + Math.floor(fd * 10), { smin: 0.7, smax: 1.4 });
    tryPlace('fiberplant', 4 + Math.floor(rng() * 4), { smin: 0.8, smax: 1.2 });
    tryPlace('mushroom', Math.floor(fd * 4), { forest: true, smin: 1, smax: 1.4 });
    tryPlace('loosestone', 3, { smin: 1, smax: 1.3 });
    tryPlace('sticks', 2 + Math.floor(fd * 3), { smin: 1, smax: 1.2 });
    // scrap piles near roads
    tryPlace('scrappile', rng() < 0.4 ? 1 : 0, { roadPad: 4, near: (x, z) => roadQuery(x, z).dist < 14, smin: 0.9, smax: 1.2 });
    return list;
  }
  buildVegetation(ch, vl) {
    this.clearVegetation(ch, false);
    if (vl >= 3) return;
    if (!ch.nodeList) {
      ch.nodeList = this.genNodes(ch.cx, ch.cz);
      for (const n of ch.nodeList) {
        n.id = `${ch.cx},${ch.cz},${n.i}`;
        const def = NODE_DEFS[n.type];
        n.def = def; n.hp = (def.hp || 1) * n.s; n.maxHp = n.hp;
        if (!def.decor) this.nodes.set(n.id, n);
      }
    }
    const lod = vl === 0 ? 0 : 1;
    const byType = {};
    for (const n of ch.nodeList) {
      if (vl >= 2 && n.def.kind !== 'tree') continue; // far: only trees
      if (vl === 1 && !(n.def.kind === 'tree' || n.type === 'rock' || n.type === 'ore' || n.type === 'bush' || n.type === 'berrybush')) continue;
      (byType[n.type] = byType[n.type] || []).push(n);
    }
    ch.meshes = [];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const type in byType) {
      const list = byType[type];
      const def = NODE_DEFS[type];
      const foliage = def.kind === 'tree' || type === 'bush' || type === 'berrybush';
      const mk = (geo, mat) => {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        im.castShadow = vl === 0 || (vl === 1 && def.kind === 'tree');
        im.receiveShadow = vl <= 1;
        list.forEach((n, i) => {
          const dead = this.isDepleted(n.id);
          q.setFromAxisAngle(up, n.rot); sc.setScalar(dead ? 0 : n.s); p.set(n.x, n.y - 0.15, n.z);
          im.setMatrixAt(i, m4.compose(p, q, sc));
        });
        im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere();
        this.scene.add(im); ch.meshes.push(im);
        return im;
      };
      let im, im2 = null;
      if (foliage) {
        const tg = treeGeometry(type, lod), tm = treeMaterials(type);
        im = mk(tg.trunk, tm.bark); im2 = mk(tg.leaves, tm.leaves);
        if (type === 'berrybush' && vl === 0) { const b = mk(model('berrydots'), propMat); list.forEach(n => n.mesh3 = b); }
      } else im = mk(model(def.model, lod), type === 'rock' || type === 'ore' ? rockMat : propMat);
      list.forEach((n, i) => { n.mesh = im; n.mesh2 = im2; n.mi = i; });
      // stumps for trees
      if (def.kind === 'tree' && vl === 0) {
        const st = new THREE.InstancedMesh(model('stump'), propMat, list.length);
        list.forEach((n, i) => {
          n.stump = st; q.setFromAxisAngle(up, n.rot); sc.setScalar(this.isDepleted(n.id) ? n.s : 0); p.set(n.x, n.y - 0.1, n.z);
          st.setMatrixAt(i, m4.compose(p, q, sc));
        });
        st.instanceMatrix.needsUpdate = true; st.computeBoundingSphere(); st.receiveShadow = true;
        this.scene.add(st); ch.meshes.push(st);
      }
    }
    // colliders for trees and rocks (always when vegetation present)
    ch.colliders = [];
    for (const n of ch.nodeList) {
      const def = n.def; if (!def.col) continue;
      if (this.isDepleted(n.id)) continue;
      const r = def.col[0] * n.s;
      n.col = addCollider(makeBox(n.x, n.y - 1, n.z, r, r, n.y + def.col[1] * n.s, n.rot, { node: n }));
      ch.colliders.push(n.col);
    }
    // grass near player
    if (vl === 0) this.buildGrass(ch);
  }
  buildGrass(ch) {
    const rng = mulberry32(ch.cx * 1013 + ch.cz * 7919 + 17);
    const x0 = ch.cx * CHUNK, z0 = ch.cz * CHUNK;
    const pts = [];
    const N = Math.round(5200 * (this.game.settings.grass ?? 1)), t3 = [0, 0, 0], s4 = [0, 0, 0, 0];
    if (!N) return;
    for (let k = 0; k < N; k++) {
      const x = x0 + rng() * CHUNK, z = z0 + rng() * CHUNK;
      const r = rng(), s = rng();
      const fd = forestDensity(x, z);
      if (r < fd * 0.6) continue;
      const h = terrainHeight(x, z);
      if (h < 1.2 || h > 80) continue;
      const rq = roadQuery(x, z); if (rq.dist < 1.2) continue;
      if (inZone(x, z, 0.5)) continue;
      const e = 1.0, sl = Math.abs(terrainHeight(x + e, z) - terrainHeight(x - e, z)) + Math.abs(terrainHeight(x, z + e) - terrainHeight(x, z - e));
      this.terrainLayers(x, z, h, Math.min(1, sl * 0.45), t3, s4);
      if (s4[0] + s4[1] + s4[2] + s4[3] > 0.55 + s * 0.3) continue; // no grass on rock, sand, snow or dirt
      pts.push(x, h, z, s, t3[0], t3[1], t3[2]);
    }
    const count = pts.length / 7;
    if (!count) return;
    const im = new THREE.InstancedMesh(grassCardGeo(), grassMat, count);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const o = i * 7, s = pts[o + 3];
      q.setFromAxisAngle(up, s * 6.28 * 7); const k = 0.75 + s * 0.6; sc.set(k, k * (0.75 + ((s * 13) % 1) * 0.6), k);
      p.set(pts[o], pts[o + 1] - 0.04, pts[o + 2]);
      im.setMatrixAt(i, m4.compose(p, q, sc));
      // grass colour follows the ground tint, with a little per-clump variation
      const v = 0.78 + ((s * 7.3) % 1) * 0.3; c.setRGB(pts[o + 4] * v * 0.82, pts[o + 5] * v * 0.82, pts[o + 6] * v * 0.75);
      im.setColorAt(i, c);
    }
    im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere(); im.receiveShadow = false;
    this.scene.add(im); ch.meshes.push(im);
  }
  clearVegetation(ch, removeNodes) {
    if (ch.meshes) for (const m of ch.meshes) { this.scene.remove(m); m.dispose(); }
    ch.meshes = null;
    if (ch.colliders) for (const c of ch.colliders) removeCollider(c);
    ch.colliders = null;
    if (ch.nodeList) for (const n of ch.nodeList) { n.mesh = null; n.mesh2 = null; n.mesh3 = null; n.stump = null; n.col = null; }
    if (removeNodes && ch.nodeList) { for (const n of ch.nodeList) this.nodes.delete(n.id); ch.nodeList = null; }
  }
  isDepleted(id) { return this.depleted[id] !== undefined; }
  setNodeVisible(n, vis) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), n.rot);
    for (const mm of [n.mesh, n.mesh2, n.mesh3]) if (mm) { mm.setMatrixAt(n.mi, m4.compose(new THREE.Vector3(n.x, n.y - 0.15, n.z), q, new THREE.Vector3().setScalar(vis ? n.s : 0))); mm.instanceMatrix.needsUpdate = true; }
    if (n.stump) { n.stump.setMatrixAt(n.mi, m4.compose(new THREE.Vector3(n.x, n.y - 0.1, n.z), q, new THREE.Vector3().setScalar(vis ? 0 : n.s))); n.stump.instanceMatrix.needsUpdate = true; }
    if (!vis && n.col) { removeCollider(n.col); n.col = null; }
    if (vis && !n.col && n.def.col && n.mesh) {
      const r = n.def.col[0] * n.s;
      n.col = addCollider(makeBox(n.x, n.y - 1, n.z, r, r, n.y + n.def.col[1] * n.s, n.rot, { node: n }));
      const ch = this.chunks.get(n.id.split(',').slice(0, 2).join(','));
      if (ch && ch.colliders) ch.colliders.push(n.col);
    }
  }
  depleteNode(n, minutesNow) {
    this.depleted[n.id] = minutesNow + (n.def.respawn || 1440);
    this.setNodeVisible(n, false);
  }
  checkRespawns(now) {
    for (const id in this.depleted) {
      if (this.depleted[id] <= now) {
        delete this.depleted[id];
        const n = this.nodes.get(id);
        if (n) { n.hp = n.maxHp; this.setNodeVisible(n, true); }
      }
    }
  }
  // nearest node of kinds satisfying filter
  nearestNode(x, z, maxD, filter) {
    let best = null, bd = maxD;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const ch = this.chunks.get(this.key(cx + i, cz + j));
      if (!ch || !ch.nodeList || !ch.meshes) continue;
      for (const n of ch.nodeList) {
        if (n.def.decor || this.isDepleted(n.id)) continue;
        if (filter && !filter(n)) continue;
        const d = Math.hypot(n.x - x, n.z - z) - (n.def.col ? n.def.col[0] * n.s : 0);
        if (d < bd) { bd = d; best = n; }
      }
    }
    return best;
  }

  // ---------- Buildings & props ----------
  streamBuildings(px, pz) {
    const S = this.game.structures;
    for (const b of buildings) {
      const d = Math.hypot(b.x - px, b.z - pz);
      const loaded = this.loadedBuildings.get(b.id);
      if (d < 230 && !loaded) this.loadedBuildings.set(b.id, S.build(b));
      else if (d > 280 && loaded) { S.unload(loaded); this.loadedBuildings.delete(b.id); }
    }
    for (const p of props) {
      const d = Math.hypot(p.x - px, p.z - pz);
      const loaded = this.loadedProps.get(p.id);
      if (d < 200 && !loaded) this.loadedProps.set(p.id, S.buildProp(p));
      else if (d > 250 && loaded) { S.unload(loaded); this.loadedProps.delete(p.id); }
    }
    S.ensureBridges(px, pz);
  }
}
function norm2(x, z) { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }
