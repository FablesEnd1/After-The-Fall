// Particles, projectiles, falling trees, construction dust
import * as THREE from 'three';
import { getTex } from './textures.js';
import { terrainHeight } from './worldgen.js';
import { pointBlocked } from './collision.js';

export class FX {
  constructor(game) {
    this.game = game; this.parts = []; this.arrows = []; this.anims = []; this.flames = [];
    const N = 600;
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 3); this.col = new Float32Array(N * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({ size: 0.12, vertexColors: true, map: getTex('smoke'), transparent: true, depthWrite: false, alphaTest: 0.05 }));
    this.points.frustumCulled = false; game.scene.add(this.points);
    this.N = N;
    this.smokeMat = new THREE.SpriteMaterial({ map: getTex('smoke'), color: 0x777777, transparent: true, opacity: 0.35, depthWrite: false });
    this.smokes = []; this.smokeT = 0;
    this.arrowGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4); this.arrowGeo.rotateX(Math.PI / 2);
    this.arrowMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2a });
  }
  burst(p, color, n = 8, speed = 2, life = 0.8) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      if (this.parts.length >= this.N) this.parts.shift();
      this.parts.push({ x: p.x, y: p.y, z: p.z, vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed, vz: (Math.random() - 0.5) * speed, life, max: life, r: c.r * (0.8 + Math.random() * 0.4), g: c.g * (0.8 + Math.random() * 0.4), b: c.b * (0.8 + Math.random() * 0.4), grav: 9 });
    }
  }
  dust(p, n = 20) { for (let i = 0; i < n; i++) this.burst({ x: p.x + (Math.random() - 0.5) * 3, y: p.y, z: p.z + (Math.random() - 0.5) * 3 }, 0x9a8a70, 1, 1.5, 1.2); }
  muzzle(p) { this.burst(p, 0xffd080, 8, 3, 0.15); const l = new THREE.PointLight(0xffc070, 30, 10); l.position.copy(p); this.game.scene.add(l); setTimeout(() => this.game.scene.remove(l), 60); }
  tracer(a, b) {
    const geo = new THREE.BufferGeometry().setFromPoints([a.clone(), b.clone()]);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe0a0, transparent: true, opacity: 0.9 }));
    line.frustumCulled = false; this.game.scene.add(line);
    this.anim(0.08, (t) => { line.material.opacity = 0.9 * (1 - t / 0.08); }, () => { this.game.scene.remove(line); geo.dispose(); });
  }
  arrow(origin, dir, speed, dmg) {
    const m = new THREE.Mesh(this.arrowGeo, this.arrowMat); m.position.copy(origin); m.castShadow = true;
    this.game.scene.add(m);
    this.arrows.push({ m, v: dir.clone().multiplyScalar(speed), dmg, life: 5, stuck: false });
  }
  fallTree(node) {
    const geo = node.mesh?.geometry; if (!geo) return;
    const m = new THREE.Group();
    for (const src of [node.mesh, node.mesh2]) if (src) { const part = new THREE.Mesh(src.geometry, src.material); part.castShadow = true; m.add(part); }
    const pivot = new THREE.Group(); pivot.position.set(node.x, node.y - 0.15, node.z); pivot.add(m);
    m.scale.setScalar(node.s); m.rotation.y = node.rot;
    const p = this.game.player.pos; const ax = Math.atan2(node.x - p.x, node.z - p.z);
    pivot.rotation.y = ax;
    this.game.scene.add(pivot);
    this.anims.push({ t: 0, dur: 2.6, update: (t) => { const k = Math.min(1, t / 1.6); pivot.rotation.x = k * k * 1.5; if (t > 1.6 && !pivot.userData.d) { pivot.userData.d = 1; this.dust(new THREE.Vector3(node.x + Math.sin(ax) * 4, node.y, node.z + Math.cos(ax) * 4), 25); this.game.audio.play('treefall', { pos: pivot.position }); } if (t > 2.0) m.scale.setScalar(node.s * Math.max(0.001, 1 - (t - 2.0) / 0.6)); }, end: () => this.game.scene.remove(pivot) });
  }
  anim(dur, update, end) { this.anims.push({ t: 0, dur, update, end }); }
  update(dt) {
    // particles
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    for (let i = 0; i < this.N; i++) {
      const p = this.parts[i];
      if (p) { this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z; this.col[i * 3] = p.r; this.col[i * 3 + 1] = p.g; this.col[i * 3 + 2] = p.b; }
      else { this.pos[i * 3 + 1] = -9999; }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
    // arrows
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i]; a.life -= dt;
      if (a.life <= 0) { this.game.scene.remove(a.m); this.arrows.splice(i, 1); continue; }
      if (a.stuck) continue;
      const steps = 3;
      for (let s = 0; s < steps; s++) {
        const sd = dt / steps;
        a.v.y -= 9.8 * sd; a.m.position.addScaledVector(a.v, sd);
        a.m.lookAt(a.m.position.clone().add(a.v));
        const hit = this.game.enemies.raycast(a.m.position.clone().addScaledVector(a.v, -sd), a.v.clone().normalize(), a.v.length() * sd + 0.2);
        if (hit) { this.game.enemies.damage(hit.e, a.dmg, this.game.player.pos, hit.head); this.game.scene.remove(a.m); this.arrows.splice(i, 1); break; }
        const p = a.m.position;
        if (p.y < terrainHeight(p.x, p.z) || pointBlocked(p.x, p.y, p.z)) { a.stuck = true; a.life = 8; this.burst(p, 0x8a7a60, 4, 1); break; }
      }
    }
    // fire flicker & smoke
    this.smokeT -= dt;
    const camP = this.game.camera.position;
    for (const f of this.flames) {
      if (f.flame) { const s = 0.85 + Math.random() * 0.3; f.flame.scale.set(s, 0.8 + Math.random() * 0.5, s); f.flame.rotation.y += dt * 3; }
      if (this.smokeT <= 0 && Math.hypot(f.x - camP.x, f.z - camP.z) < 80 && this.smokes.length < 60) {
        const sp = new THREE.Sprite(this.smokeMat.clone()); sp.position.set(f.x + (Math.random() - 0.5) * 0.3, f.y + 1, f.z + (Math.random() - 0.5) * 0.3); sp.scale.setScalar(0.6);
        this.game.scene.add(sp); this.smokes.push({ sp, life: 4 });
      }
    }
    if (this.smokeT <= 0) this.smokeT = 0.25;
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i]; s.life -= dt;
      s.sp.position.y += dt * 0.9; s.sp.position.x += dt * 0.3; s.sp.scale.setScalar(0.6 + (4 - s.life) * 0.5); s.sp.material.opacity = Math.max(0, s.life / 4 * 0.3);
      if (s.life <= 0) { this.game.scene.remove(s.sp); s.sp.material.dispose(); this.smokes.splice(i, 1); }
    }
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i]; a.t += dt; a.update(a.t);
      if (a.t >= a.dur) { a.end && a.end(); this.anims.splice(i, 1); }
    }
  }
}
