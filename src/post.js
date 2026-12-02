// Post-processing: HDR render with MSAA, bloom, tone mapping, then a grading pass (contrast, saturation,
// split toning, vignette, film grain, low-health desaturation, underwater tint).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 }, uWater: { value: 0 }, uNight: { value: 0 }, uRes: { value: new THREE.Vector2(1, 1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uHurt, uWater, uNight; uniform vec2 uRes; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      if (uWater > 0.5) uv += vec2(sin(uv.y * 30.0 + uTime * 2.0), cos(uv.x * 26.0 + uTime * 1.7)) * 0.003;
      vec3 c = texture2D(tDiffuse, uv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // gentle S-curve contrast and a touch more saturation
      c = mix(vec3(l), c, 1.12 - uHurt * 0.8);
      c = c * c * (3.0 - 2.0 * c) * 0.35 + c * 0.65;
      // split toning: cool shadows, warm highlights (stronger blue at night)
      c += mix(vec3(-0.01, 0.0, 0.025 + uNight * 0.03), vec3(0.025, 0.012, -0.015), smoothstep(0.15, 0.8, l));
      // vignette
      vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d * vec2(uRes.x / uRes.y, 1.0)) * 0.95);
      c *= mix(0.72, 1.0, v);
      c = mix(c, c * vec3(1.0, 0.35, 0.3), uHurt * (1.0 - v) * 0.9);
      if (uWater > 0.5) c = mix(c, vec3(0.05, 0.18, 0.2), 0.55);
      // fine film grain
      c += (h(vUv * uRes + fract(uTime) * 100.0) - 0.5) * 0.025;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export class Post {
  constructor(game) {
    this.game = game;
    const r = game.renderer, w = window.innerWidth, h = window.innerHeight;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.composer.setPixelRatio(r.getPixelRatio());
    this.composer.addPass(new RenderPass(game.scene, game.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.32, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.composer.setSize(w, h);
    this.grade.uniforms.uRes.value.set(w, h);
  }
  render(dt) {
    const g = this.game, u = this.grade.uniforms;
    u.uTime.value += dt;
    const p = g.player;
    const hurt = p && g.running ? Math.max(0, 1 - p.stats.hp / (p.maxHp * 0.4)) : 0;
    u.uHurt.value += (hurt - u.uHurt.value) * Math.min(1, dt * 3);
    u.uWater.value = g.camera.position.y < 0 ? 1 : 0;
    u.uNight.value = g.env ? (g.env.isNight() ? 1 : 0) : 0;
    this.composer.render(dt);
  }
}
