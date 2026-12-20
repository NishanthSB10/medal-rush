'use strict';
/* ============================================================
   GFX: quality presets, atmospheres (day / golden / night),
   post-processing, screen overlays and the fps watchdog.
   Owned by the WORLD agent. Public surface lives on World:
     World.quality            'low' | 'medium' | 'high'
     World.setQuality(q)      q = 'low'|'medium'|'high'|'auto' (user choice is remembered)
     World.atmos              'day' | 'golden' | 'night'
     World.setAtmos(a, instant?)
   URL: ?lowgfx forces low, ?gfx=high|medium|low forces a preset, ?atmos=night
   ============================================================ */
const GFX = (() => {
  const I = World._, R = I.renderer, RANK = { low: 0, medium: 1, high: 2 };
  const ua = navigator.userAgent || '';
  const isPhone = /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
  const PRESETS = {
    low: { dpr: 1, shadow: 1024, soft: false, bloom: false, crowd: 0.36, aniso: 2, flags: 0.4, flashes: 0.45, clouds: 2, shadowHz: 30, beams: false },
    medium: { dpr: isPhone ? 1.3 : 1.5, shadow: 2048, soft: false, bloom: false, crowd: 0.62, aniso: 4, flags: 0.7, flashes: 0.7, clouds: 3, shadowHz: 60, beams: true },
    high: { dpr: 2, shadow: 2048, soft: true, bloom: true, crowd: 1, aniso: 16, flags: 1, flashes: 1, clouds: 4, shadowHz: 60, beams: true }
  };
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } } };
  const qs = new URLSearchParams(location.search);
  let cur = null, auto = true;

  function detect() {
    if (/lowgfx/.test(location.search)) { auto = false; return 'low'; }
    const g = qs.get('gfx'); if (PRESETS[g]) { auto = false; return g; }
    const s = store.get('mr_gfx'); if (PRESETS[s]) { auto = false; return s; }
    auto = true;
    let d = isPhone ? 'medium' : 'high';
    if (!isPhone && (navigator.hardwareConcurrency || 8) <= 2) d = 'medium';
    if (!R.capabilities.isWebGL2 && d === 'high') d = 'medium';
    try { const gl = R.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''; if (/swiftshader|llvmpipe|software|basic render/i.test(name)) d = 'low'; } catch (e) { }
    const a = store.get('mr_gfx_auto'); if (PRESETS[a] && RANK[a] < RANK[d]) d = a;
    return d;
  }

  /* ---------- post-processing (high): HDR bloom + filmic tone map in one grade pass ---------- */
  const GRADE = {
    uniforms: { tDiffuse: { value: null }, exposure: { value: 1 }, sat: { value: 1.04 }, replay: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure, sat, replay, time; varying vec2 vUv;
      vec3 RRTAndODTFit(vec3 v){ vec3 a = v*(v+0.0245786)-0.000090537; vec3 b = v*(0.983729*v+0.4329510)+0.238081; return a/b; }
      vec3 aces(vec3 c){ const mat3 IM = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
        const mat3 OM = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
        c *= exposure/0.6; c = IM*c; c = RRTAndODTFit(c); c = OM*c; return clamp(c, 0.0, 1.0); }
      vec3 toSRGB(vec3 v){ return mix(pow(v, vec3(0.41666))*1.055 - vec3(0.055), v*12.92, vec3(lessThanEqual(v, vec3(0.0031308)))); }
      float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      void main(){ vec3 c = aces(texture2D(tDiffuse, vUv).rgb);
        float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l), c, sat - replay*0.35);
        c = mix(c, c*vec3(1.04,1.0,0.92), replay*0.5);
        c = toSRGB(c);
        c += (h12(gl_FragCoord.xy + fract(time)*61.0) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0); }`
  };
  function setupPost() {
    if (I.post.composer || !THREE.EffectComposer || !THREE.UnrealBloomPass || !R.capabilities.isWebGL2) return false;
    try {
      const sz = R.getDrawingBufferSize(new THREE.Vector2());
      const RT = THREE.WebGLMultisampleRenderTarget || THREE.WebGLRenderTarget;
      const rt = new RT(sz.x, sz.y, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, stencilBuffer: true });   // depth+stencil => 24-bit depth (plain depth is 16-bit in r128 RTs: z-fighting far away)
      const composer = new THREE.EffectComposer(R, rt);
      const renderPass = new THREE.RenderPass(I.scene, I.camera); composer.addPass(renderPass);
      const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), 0.35, 0.55, 1.6); composer.addPass(bloom);
      const grade = new THREE.ShaderPass(GRADE); composer.addPass(grade);
      Object.assign(I.post, { composer, renderPass, bloom, grade });
      R.toneMapping = THREE.NoToneMapping; R.outputEncoding = THREE.LinearEncoding;
      return true;
    } catch (e) { console.warn('post-processing off', e); teardownPost(); return false; }
  }
  function teardownPost() {
    const P = I.post;
    if (P.composer) { try { P.composer.renderTarget1.dispose(); P.composer.renderTarget2.dispose(); P.bloom && P.bloom.dispose && P.bloom.dispose(); } catch (e) { } }
    P.composer = P.bloom = P.grade = P.renderPass = null;
    R.toneMapping = THREE.ACESFilmicToneMapping; R.outputEncoding = THREE.sRGBEncoding;
  }

  /* ---------- apply a preset (safe to call at runtime) ---------- */
  let shadowEvery = 1, frameN = 0;
  function apply(q) {
    const P = PRESETS[q]; if (!P) return; const first = cur === null; cur = q;
    let recompile = false;
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, P.dpr));
    const sun = I.sun;
    if (sun.shadow.mapSize.x !== P.shadow) { sun.shadow.mapSize.set(P.shadow, P.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    const type = P.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (R.shadowMap.type !== type) { R.shadowMap.type = type; recompile = true; }
    shadowEvery = P.shadowHz >= 60 ? 1 : 2; R.shadowMap.autoUpdate = shadowEvery === 1; R.shadowMap.needsUpdate = true;
    I.crowdMesh.count = Math.floor(I.crowdMax * P.crowd); window.World_crowdCount = I.crowdMesh.count;
    I.flagMesh.count = Math.floor(240 * P.flags);
    I.flashPts.geometry.setDrawRange(0, Math.floor(1000 * P.flashes)); I.phonePts.geometry.setDrawRange(0, Math.floor(900 * P.flashes)); I.setBeams(P.beams);
    I.setAniso(Math.min(P.aniso, R.capabilities.getMaxAnisotropy()));
    if (I.skyMat.defines.CLOUD_OCT !== P.clouds) { I.skyMat.defines.CLOUD_OCT = P.clouds; I.skyMat.needsUpdate = true; }
    const wantPost = P.bloom && R.capabilities.isWebGL2;
    if (wantPost && !I.post.composer) { if (setupPost()) recompile = true; }
    else if (!wantPost && I.post.composer) { teardownPost(); recompile = true; }
    I.resize();
    if (recompile && !first) I.scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
    pushAtmos();
    lastChange = performance.now();
    try { document.dispatchEvent(new CustomEvent('mr-quality', { detail: q })); } catch (e) { }
  }

  /* ---------- atmospheres ---------- */
  const C = (h, k = 1) => new THREE.Color(h).convertSRGBToLinear().multiplyScalar(k);
  const D = (x, y, z) => new THREE.Vector3(x, y, z).normalize();
  const ATM = {
    day: {
      skyTop: C(0x1f5fc4, 0.95), skyMid: C(0x6ea6e6, 1.0), skyHor: C(0xc4d8ea, 1.0), sunDir: D(-0.45, 0.62, -0.64), keyDir: D(-0.45, 0.62, -0.64),
      sunCol: C(0xfff0d8), sunInt: 2.5, fillDir: D(0.55, 0.35, 0.65), fillCol: C(0xb8d0ff), fillInt: 0.3,
      hemiSky: C(0xc4dcff), hemiGnd: C(0x6e6a58), hemiInt: 0.42, fog: C(0xa9c2dc), fogNear: 380, fogFar: 1700,
      cloud: 0.5, cloudCol: C(0xffffff, 1.1), stars: 0, sunDisc: 1, exposure: 0.9, night: 0, bloom: 0.25, bloomThr: 2.2,
      grass: C(0x3f8233), apron: C(0x346a2f), skyline: C(0x7d93ae)
    },
    golden: {
      skyTop: C(0x34508f, 1.1), skyMid: C(0xe39a73, 1.25), skyHor: C(0xffc98a, 1.4), sunDir: D(-0.8, 0.13, -0.58), keyDir: D(-0.8, 0.26, -0.55),
      sunCol: C(0xffc285), sunInt: 2.9, fillDir: D(0.6, 0.3, 0.6), fillCol: C(0x8c8cff), fillInt: 0.4,
      hemiSky: C(0xb4a8d0), hemiGnd: C(0x4b3d2a), hemiInt: 0.5, fog: C(0xe9ad7d, 1.1), fogNear: 200, fogFar: 1100,
      cloud: 0.6, cloudCol: C(0xffb894, 1.3), stars: 0, sunDisc: 1, exposure: 1.0, night: 0.45, bloom: 0.45, bloomThr: 1.6,
      grass: C(0x5a9040), apron: C(0x41703a), skyline: C(0x6a5a86, 1.0)
    },
    night: {
      skyTop: C(0x02040d, 1), skyMid: C(0x08132c, 1), skyHor: C(0x23304e, 1.1), sunDir: D(0.5, 0.45, 0.74), keyDir: D(0.32, 0.86, 0.4),
      sunCol: C(0xeef3ff), sunInt: 2.3, fillDir: D(-0.4, 0.8, -0.45), fillCol: C(0xdde7ff), fillInt: 0.7,
      hemiSky: C(0x3a4a7a), hemiGnd: C(0x16200f), hemiInt: 0.36, fog: C(0x0c1226), fogNear: 260, fogFar: 1100,
      cloud: 0.18, cloudCol: C(0x2a3350), stars: 1, sunDisc: 0, exposure: 1.0, night: 1, bloom: 0.8, bloomThr: 1.15,
      grass: C(0x3a8a30), apron: C(0x2e6a2b), skyline: C(0x101626)
    }
  };
  const keys = Object.keys(ATM.day);
  const clone = P => { const o = {}; keys.forEach(k => o[k] = P[k] && P[k].clone ? P[k].clone() : P[k]); return o; };
  const live = clone(ATM.day), from = clone(ATM.day);
  let atmos = 'day', target = ATM.day, mixT = 1, mixDur = 1.6;
  function lerpInto(o, a, b, e) {
    keys.forEach(k => {
      const x = a[k], y = b[k];
      if (typeof x === 'number') o[k] = x + (y - x) * e;
      else if (x.isColor) o[k].copy(x).lerp(y, e);
      else if (x.isVector3) o[k].copy(x).lerp(y, e).normalize();
    });
  }
  function pushAtmos() { I.applyAtmos(live); }
  function setAtmos(name, instant) {
    if (!ATM[name]) return;
    const same = name === atmos && mixT >= 1; atmos = name; store.set('mr_atmos', name);
    I.scene.environment = I.makeEnv(name, ATM[name]);
    if (same) return;
    keys.forEach(k => { const v = live[k]; if (v && v.copy) from[k].copy(v); else from[k] = v; });
    target = ATM[name]; mixT = instant ? 1 : 0;
    if (instant) { lerpInto(live, target, target, 1); pushAtmos(); }
    try { document.dispatchEvent(new CustomEvent('mr-atmos', { detail: name })); } catch (e) { }
  }

  /* ---------- overlays: vignette, flash ---------- */
  const canvas = R.domElement;
  const vig = document.createElement('div'); vig.id = 'gfxVig';
  vig.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;opacity:1;transition:opacity .5s;background:radial-gradient(ellipse 78% 72% at 50% 48%,rgba(0,0,0,0) 58%,rgba(4,8,20,.34) 100%)';
  const fl = document.createElement('div'); fl.id = 'gfxFlash';
  fl.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2;background:#fff;opacity:0;will-change:opacity';
  canvas.insertAdjacentElement('afterend', fl); canvas.insertAdjacentElement('afterend', vig);
  let flShown = 0, replayV = 0, replayOn = false;
  function replay(on) { replayOn = !!on; vig.style.background = on ? 'radial-gradient(ellipse 72% 66% at 50% 48%,rgba(0,0,0,0) 50%,rgba(4,8,20,.55) 100%)' : 'radial-gradient(ellipse 78% 72% at 50% 48%,rgba(0,0,0,0) 58%,rgba(4,8,20,.34) 100%)'; }

  /* ---------- per-frame: atmosphere blend, overlays, low-fps watchdog ---------- */
  let lastNow = performance.now(), winT = 0, winN = 0, slow = 0, hitch = false, lastChange = performance.now();
  const born = performance.now();
  function tick(dt, flashV) {
    if (mixT < 1) { mixT = Math.min(1, mixT + dt / mixDur); const e = mixT * mixT * (3 - 2 * mixT); lerpInto(live, from, target, e); pushAtmos(); }
    const f = Math.round(flashV * 40) / 40; if (f !== flShown) { flShown = f; fl.style.opacity = String(Math.min(0.85, f)); }
    replayV += ((replayOn ? 1 : 0) - replayV) * Math.min(1, dt * 4); if (I.post.grade) I.post.grade.uniforms.replay.value = replayV;
    if (shadowEvery > 1) { frameN++; if (frameN % shadowEvery === 0) R.shadowMap.needsUpdate = true; }
    // watchdog: 3 s of < 40 fps drops one preset (only while on automatic quality)
    const now = performance.now(), d = (now - lastNow) / 1000; lastNow = now;
    if (document.hidden) { winT = winN = 0; slow = 0; return; }
    if (d > 0.25) hitch = true;
    winT += d; winN++;
    if (winT >= 1) {
      const fps = winN / winT;
      if (!hitch && now - lastChange > 2500 && now - born > 2500) {
        slow = fps < 40 ? slow + winT : 0;
        if (slow >= 3 && auto && cur !== 'low') { const nq = cur === 'high' ? 'medium' : 'low'; store.set('mr_gfx_auto', nq); slow = 0; apply(nq); if (window.toast) try { toast('Graphics set to ' + nq + ' for smoother play'); } catch (e) { } }
      } else slow = 0;
      winT = winN = 0; hitch = false;
    }
  }

  /* ---------- boot ---------- */
  apply(detect());
  const a0 = qs.get('atmos'); setAtmos(ATM[a0] ? a0 : (ATM[store.get('mr_atmos')] ? store.get('mr_atmos') : 'day'), true);

  return {
    PRESETS, ATM, tick, replay, isPhone, refresh: () => pushAtmos(),
    get quality() { return cur; }, get atmos() { return atmos; }, get auto() { return auto; },
    setQuality(q) {
      if (q === 'auto') { store.set('mr_gfx', null); store.set('mr_gfx_auto', null); apply(detect()); return cur; }
      if (!PRESETS[q]) return cur; auto = false; store.set('mr_gfx', q); if (q !== cur) apply(q); return cur;
    },
    setAtmos
  };
})();
Object.defineProperty(World, 'quality', { get: () => GFX.quality, enumerable: true });
Object.defineProperty(World, 'atmos', { get: () => GFX.atmos, enumerable: true });
World.qualities = ['low', 'medium', 'high'];
World.atmospheres = ['day', 'golden', 'night'];
World.setQuality = q => GFX.setQuality(q);
World.setAtmos = (a, instant) => GFX.setAtmos(a, instant);
World.replayLook = on => GFX.replay(on);
window.World = World;
