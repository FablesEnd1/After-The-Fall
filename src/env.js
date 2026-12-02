// Sky, day/night cycle, lighting, weather, fog
import * as THREE from 'three';
import { getTex } from './textures.js';
import { clamp, lerp, smoothstep } from './noise.js';
import { SEASON_U } from './art.js';
import { treeMaterials } from './trees.js';
import { grassMat } from './world.js';

// four seasons of SEASON_DAYS each; a new game starts in summer
export const SEASONS = [
  { name: 'Spring', temp: 0, grow: 1.15, leaf: [0.95, 1.08, 0.85], grass: [0.95, 1.05, 0.85] },
  { name: 'Summer', temp: 6, grow: 1.3, leaf: [1, 1, 1], grass: [1, 1, 1] },
  { name: 'Autumn', temp: -4, grow: 0.8, leaf: [1, 1, 1], grass: [1.3, 0.95, 0.5] },
  { name: 'Winter', temp: -14, grow: 0, leaf: [1, 1, 1], grass: [1.3, 1.15, 0.85] },
];
export const SEASON_DAYS = 5;
const SEASON_MIN = SEASON_DAYS * 1440, SEASON_OFFSET = 1;
export function seasonAt(t) { return (Math.floor(t / SEASON_MIN) + SEASON_OFFSET) % 4; }
// crop growth minutes between two times, weighted by each season's growth rate
export function growMinutes(t0, t1) {
  let t = t0, sum = 0;
  while (t < t1) { const end = Math.min(t1, (Math.floor(t / SEASON_MIN) + 1) * SEASON_MIN); sum += (end - t) * SEASONS[seasonAt(t)].grow; t = end; }
  return sum;
}

const WEATHERS = {
  clear:  { cloud: 0.15, fog: 0.0028, rain: 0, wind: 0.6, temp: 0, light: 1 },
  cloudy: { cloud: 0.65, fog: 0.0038, rain: 0, wind: 1.0, temp: -3, light: 0.75 },
  fog:    { cloud: 0.5, fog: 0.016, rain: 0, wind: 0.3, temp: -4, light: 0.65 },
  rain:   { cloud: 0.9, fog: 0.0065, rain: 0.6, wind: 1.4, temp: -8, light: 0.5 },
  storm:  { cloud: 1.0, fog: 0.008, rain: 1.0, wind: 2.2, temp: -12, light: 0.35 },
};
export class Environment {
  constructor(game) {
    this.game = game; const scene = game.scene;
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.5);
    this.sun.castShadow = true;
    const q = game.settings.shadows;
    this.sun.shadow.mapSize.set(q, q);
    const sc = this.sun.shadow.camera; sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 400;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.6;
    scene.add(this.sun); scene.add(this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xb0c8e0, 0x4a4030, 0.9); scene.add(this.hemi);
    this.amb = new THREE.AmbientLight(0x404858, 0.2); scene.add(this.amb);
    scene.fog = new THREE.FogExp2(0xa0b0b8, 0.003);
    // sky dome
    this.skyU = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, stars: { value: 0 }, moonDir: { value: new THREE.Vector3() }, cloud: { value: 0 }, uTime: { value: 0 }, dayK: { value: 1 }, rainK: { value: 0 } };
    const skyMat = new THREE.ShaderMaterial({ uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 top, horizon, sunCol, sunDir, moonDir; uniform float stars, cloud, uTime, dayK, rainK; varying vec3 vDir;
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453), b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5453);
          float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5453), d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5453);
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
        float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
        void main(){ vec3 d = normalize(vDir); float y = max(d.y, 0.0);
          vec3 col = mix(horizon, top, pow(y, 0.55));
          if (d.y < 0.0) col = mix(horizon, horizon*0.6, min(1.0, -d.y*4.0));
          float sd = max(dot(d, sunDir), 0.0);
          col += sunCol * (pow(sd, 900.0) * 6.0 * (1.0-cloud*0.8) + pow(sd, 12.0) * 0.35 + pow(sd,3.0)*0.12);
          float md = max(dot(d, moonDir), 0.0); col += vec3(0.8,0.85,1.0) * smoothstep(0.99975, 0.9999, md) * (1.0-cloud*0.9) * stars;
          vec3 sp = floor(d * 380.0); float s = step(0.9975, h(sp)) * stars * (1.0 - cloud) * smoothstep(0.0, 0.25, d.y);
          col += vec3(s) * (0.6 + 0.4*h(sp+1.0));
          // procedural cloud layer: project the view ray onto a sky plane, fbm coverage driven by weather
          if (d.y > 0.0) {
            vec2 cp = d.xz / (d.y + 0.08) * 1.3 + vec2(uTime * 0.012, uTime * 0.004);
            float base = fbm(cp * 0.9);
            float cov = mix(0.62, 0.25, cloud);
            float dens = smoothstep(cov, cov + 0.28, base + fbm(cp * 3.1 + uTime * 0.02) * 0.18);
            float thick = smoothstep(cov, cov + 0.6, base);
            float sunLit = pow(max(dot(d, sunDir), 0.0), 6.0);
            vec3 lit = mix(vec3(1.0, 0.98, 0.95), sunCol * 1.4 + 0.25, 0.25) * dayK + vec3(0.06, 0.07, 0.1) * (1.0 - dayK);
            vec3 shade = mix(horizon, top, 0.35) * mix(0.75, 0.45, rainK);
            vec3 cc = mix(lit, shade, thick * 0.85) + sunCol * sunLit * (1.0 - thick) * 0.6;
            cc = mix(cc, cc * 0.55, rainK);
            col = mix(col, cc, dens * smoothstep(0.0, 0.12, d.y) * mix(0.85, 1.0, cloud));
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat); this.sky.frustumCulled = false; this.sky.renderOrder = -1;
    scene.add(this.sky);
    // clouds
    const ct = getTex('cloud'); ct.repeat.set(3, 3);
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0.5, depthWrite: false, fog: false, color: 0xffffff }));
    this.clouds.rotation.x = Math.PI / 2; this.clouds.position.y = 260; this.clouds.renderOrder = 0;
    scene.add(this.clouds);
    // rain
    const N = 5000, pos = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * 60, y = Math.random() * 30, z = (Math.random() - 0.5) * 60; pos.set([x, y, z, x + 0.05, y - 0.7, z], i * 6); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9ab0c0, transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false; this.rain.visible = false; scene.add(this.rain);
    this.w = { ...WEATHERS.clear }; this.flash = 0; this.nextFlash = 10;
    this.tmpC = new THREE.Color();
  }
  get time() { return this.game.state.time; }
  updateEnvMap(dt, elev) {
    // periodically render the sky into a PMREM env map for reflective water & metal
    this.envT = (this.envT ?? 0) - dt;
    if (this.envT > 0 && Math.abs(elev - (this._envElev ?? 99)) < 0.08) return;
    this.envT = 15; this._envElev = elev;
    if (!this.pmrem) { this.pmrem = new THREE.PMREMGenerator(this.game.renderer); this.skyScene = new THREE.Scene(); this.skyClone = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), this.sky.material); this.skyScene.add(this.skyClone); }
    const old = this.envRT;
    this.envRT = this.pmrem.fromScene(this.skyScene, 0, 0.1, 200);
    const w = this.game.world;
    if (w && w.waterMat) { w.waterMat.envMap = this.envRT.texture; w.waterMat.needsUpdate = !old; }
    if (old) old.dispose();
  }
  hour() { return (this.time % 1440) / 60; }
  isNight() { const h = this.hour(); return h < 5.5 || h > 20; }
  dayNumber() { return Math.floor(this.time / 1440) + 1; }
  season() { return seasonAt(this.time); }
  seasonName() { return SEASONS[this.season()].name; }
  seasonDay() { return Math.floor((this.time % SEASON_MIN) / 1440) + 1; }
  pickWeather() {
    const r = Math.random();
    const s = this.game.state;
    s.weather = r < 0.4 ? 'clear' : r < 0.62 ? 'cloudy' : r < 0.74 ? 'fog' : r < 0.92 ? 'rain' : 'storm';
    s.weatherUntil = this.time + 180 + Math.random() * 420;
  }
  ambientTemp(y) {
    const h = this.hour();
    const dayT = Math.sin(((h - 9) / 24) * Math.PI * 2) * 0.5 + 0.5; // warmest ~15h
    let t = lerp(4, 22, dayT) + this.w.temp + (this.seasonTemp ?? 0) - Math.max(0, y - 40) * 0.12;
    return t;
  }
  update(dt, camPos, playerPos) {
    const s = this.game.state;
    if (!s.weather || this.time > s.weatherUntil) this.pickWeather();
    const target = WEATHERS[s.weather];
    const k = Math.min(1, dt * 0.08);
    for (const key in target) this.w[key] += (target[key] - this.w[key]) * k;
    // sun position
    const h = this.hour();
    const ang = ((h - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(ang) + 0.12;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.9, elev, 0.35).normalize();
    this.updateEnvMap(dt, elev);
    const moonDir = sunDir.clone().multiplyScalar(-1); moonDir.z = 0.3; moonDir.normalize();
    const day = smoothstep(-0.12, 0.25, elev);
    const dusk = smoothstep(0.35, 0.0, Math.abs(elev)) * smoothstep(-0.25, 0.0, elev);
    const L = this.w.light;
    // colors
    const top = this.tmpC.setRGB(lerp(0.015, 0.25, day), lerp(0.02, 0.45, day), lerp(0.05, 0.78, day));
    const grey = new THREE.Color(lerp(0.03, 0.42, day), lerp(0.035, 0.45, day), lerp(0.045, 0.48, day));
    top.lerp(grey, this.w.cloud * 0.75);
    const horizon = new THREE.Color(lerp(0.04, 0.65, day), lerp(0.05, 0.72, day), lerp(0.08, 0.8, day));
    horizon.lerp(new THREE.Color(1.0, 0.5, 0.25), dusk * 0.6 * (1 - this.w.cloud * 0.6));
    horizon.lerp(grey.clone().multiplyScalar(1.15), this.w.cloud * 0.6);
    this.skyU.top.value.copy(top); this.skyU.horizon.value.copy(horizon);
    this.skyU.sunDir.value.copy(sunDir); this.skyU.moonDir.value.copy(moonDir);
    this.skyU.sunCol.value.setRGB(1, lerp(0.55, 0.9, smoothstep(0, 0.4, elev)), lerp(0.3, 0.75, smoothstep(0, 0.4, elev))).multiplyScalar(day);
    this.skyU.stars.value = 1 - smoothstep(-0.2, 0.05, elev);
    this.skyU.cloud.value = this.w.cloud; this.skyU.uTime.value += dt * Math.max(0.3, this.w.wind); this.skyU.dayK.value = day; this.skyU.rainK.value = this.w.rain;
    this.sky.position.copy(camPos);
    // lights
    const useSun = elev > -0.06;
    const ldir = useSun ? sunDir : moonDir;
    const flash = this.flash > 0 ? this.flash : 0;
    this.sun.intensity = useSun ? lerp(0, 2.8, smoothstep(-0.06, 0.3, elev)) * L : 0.5 * (1 - this.w.cloud * 0.6);
    this.sun.color.setRGB(1, lerp(0.6, 0.95, smoothstep(0, 0.5, elev)), lerp(0.4, 0.85, smoothstep(0, 0.5, elev)));
    if (!useSun) this.sun.color.setRGB(0.55, 0.68, 1.0);
    this.hemi.intensity = lerp(0.34, 1.0, day) * lerp(1, 0.75, this.w.cloud) + flash * 3;
    this.hemi.color.copy(top).lerp(new THREE.Color(0.7, 0.75, 0.85), 0.4);
    this.hemi.groundColor.setRGB(lerp(0.05, 0.3, day), lerp(0.05, 0.26, day), lerp(0.06, 0.2, day));
    this.amb.intensity = lerp(0.75, 0.15, day);
    this.amb.color.setRGB(0.25, 0.3, 0.45);
    if (this.game.indoors) { this.sun.intensity = 0; this.hemi.intensity = 0.12; this.hemi.groundColor.setRGB(0.05, 0.05, 0.05); this.amb.intensity = 0.35; this.amb.color.setRGB(0.3, 0.32, 0.36); }
    // shadows follow player, snapped to texels
    const tp = playerPos;
    const ext = 110 / this.sun.shadow.mapSize.x;
    const sx = Math.round(tp.x / ext) * ext, sz = Math.round(tp.z / ext) * ext;
    this.sun.position.set(sx + ldir.x * 150, tp.y + ldir.y * 150, sz + ldir.z * 150);
    this.sun.target.position.set(sx, tp.y, sz);
    this.sun.castShadow = this.sun.intensity > 0.05;
    // fog
    const fogCol = horizon.clone().lerp(new THREE.Color(0.55, 0.58, 0.6).multiplyScalar(day + 0.05), this.w.fog > 0.01 ? 0.5 : 0.2);
    this.game.scene.fog.color.copy(fogCol);
    const nightFog = 1 + (1 - day) * 0.4;
    this.game.scene.fog.density = this.w.fog * nightFog * this.game.settings.fogMul;
    this.game.renderer.toneMappingExposure = lerp(0.75, 1.0, day) + flash * 0.8;
    if (this.game.indoors) { this.game.scene.fog.color.setRGB(0.02, 0.022, 0.025); this.game.scene.fog.density = 0.035; this.game.renderer.toneMappingExposure = 1.0; }
    // clouds
    this.clouds.position.x = camPos.x; this.clouds.position.z = camPos.z;
    this.clouds.material.map.offset.x += dt * 0.0012 * this.w.wind; this.clouds.material.map.offset.y += dt * 0.0006;
    this.clouds.material.map.offset.x -= (camPos.x - (this._lcx ?? camPos.x)) / 800; this.clouds.material.map.offset.y += (camPos.z - (this._lcz ?? camPos.z)) / 800;
    this._lcx = camPos.x; this._lcz = camPos.z;
    this.clouds.visible = false; // clouds are now drawn in the sky shader
    this.clouds.material.color.setRGB(lerp(0.08, 1, day), lerp(0.08, 1, day), lerp(0.1, 1, day)).multiplyScalar(lerp(1, 0.55, this.w.rain));
    // seasons: smooth temperature, foliage colour and snow cover across season changes
    { const si = this.season(), into = (this.time % SEASON_MIN) / 1440, S = SEASONS[si], P = SEASONS[(si + 3) % 4];
      const k = smoothstep(0, 1.2, into); // a day or so of transition
      this.seasonTemp = lerp(P.temp, S.temp, k);
      if (this._season !== undefined && this._season !== si && this.game.running) this.game.ui.banner(S.name, ['The thaw. Crops grow again.', 'Long warm days. Crops grow fastest.', 'The nights grow colder. Stock up before winter.', 'Snow and bitter cold. Crops lie dormant: stay warm, stay fed.'][si]);
      this._season = si;
      const leaf = P.leaf.map((v, i) => lerp(v, S.leaf[i], k)), gr = P.grass.map((v, i) => lerp(v, S.grass[i], k));
      const fall = si === 2 ? k : si === 3 ? 1 : si === 0 ? 1 - k : 0, bare = si === 3 ? k : si === 0 ? 1 - smoothstep(0, 2, into) : 0;
      const tone = { oak: [2.0, 0.78, 0.22], birch: [1.75, 1.05, 0.22], bush: [1.6, 0.8, 0.3], berrybush: [1.3, 0.9, 0.5] };
      for (const t in tone) { const U = treeMaterials(t).leaves.userData.season; U.uFall.value = fall; U.uBare.value = bare * (t === 'berrybush' || t === 'bush' ? 0.55 : 0.88); }
      treeMaterials('pine').leaves.color.setRGB(...(si === 3 ? [0.9 + 0.2 * k, 0.95 + 0.2 * k, 1.0 + 0.25 * k] : [1, 1, 1]));
      grassMat.color.setRGB(...gr); grassMat.alphaTest = lerp(0.5, 0.88, SEASON_U.uSnow.value);
      const snowTarget = si === 3 ? smoothstep(0.1, 1.0, into) : si === 0 ? 1 - smoothstep(0, 1.5, into) : 0;
      SEASON_U.uSnow.value += (snowTarget - SEASON_U.uSnow.value) * Math.min(1, dt * 0.5);
      SEASON_U.uAutumn.value = si === 2 ? k : si === 3 ? 1 - k : 0;
      this.snowing = this.w.rain > 0.05 && this.ambientTemp(playerPos.y) < 1;
      if (this.snowing) SEASON_U.uSnow.value = Math.min(1, SEASON_U.uSnow.value + dt * 0.004 * this.w.rain);
    }
    // rain (or snow when it is cold enough)
    this.rain.visible = this.w.rain > 0.05 && !this.game.indoors;
    if (this.rain.visible) {
      this.rain.position.set(camPos.x, camPos.y - 12, camPos.z);
      const p = this.rain.geometry.attributes.position.array;
      const fall = dt * (this.snowing ? 2.6 : 22);
      if (this.snowing !== this._wasSnow) { this._wasSnow = this.snowing; this.rain.material.color.set(this.snowing ? 0xffffff : 0x9ab0c0); const pa = this.rain.geometry.attributes.position.array; for (let i = 0; i < pa.length; i += 6) pa[i + 4] = pa[i + 1] - (this.snowing ? 0.07 : 0.6); }
      const n = Math.floor(p.length / 6 * this.w.rain);
      const sway = this.snowing ? Math.sin(this.time * 2) * dt * 0.6 : 0;
      for (let i = 0; i < p.length; i += 6) {
        p[i + 1] -= fall; p[i + 4] -= fall; if (sway) { p[i] += sway; p[i + 3] += sway; }
        if (p[i + 1] < 0) { p[i + 1] += 30; p[i + 4] += 30; }
      }
      this.rain.geometry.setDrawRange(0, n * 2);
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.material.opacity = this.snowing ? 0.9 : 0.25 + this.w.rain * 0.3;
    }
    // lightning
    if (this.w.rain > 0.85) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) { this.nextFlash = 6 + Math.random() * 18; this.flash = this.game.settings.reduceFlash ? 0.15 : 1; const delay = 400 + Math.random() * 2500; setTimeout(() => this.game.audio.play('thunder'), delay); }
    }
    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.game.indoors) this.game.audio.setAmbience(0, 0.05, 0); else this.game.audio.setAmbience(this.w.rain, this.w.wind, day);
  }
}
