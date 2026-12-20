'use strict';
/* ============================================================
   WORLD: renderer, sky, lighting, stadium, track, crowd, cameras
   Coordinates: home straight runs along +x at z = R1..ROUT.
   Quality presets, atmospheres and post-processing live in gfx.js,
   which drives the handles exposed here as World._ (internal).
   ============================================================ */
const TR = { R1: 36.5, LW: 1.22, NL: 8, L: 42.195 };
TR.ROUT = TR.R1 + TR.LW * TR.NL;
TR.laneZ = i => TR.R1 + (i + 0.5) * TR.LW;
TR.FIN = TR.L;                      // finish line x (end of home straight)
const BOWL = { Ls: 56, R: 52, rows: 28, dr: 0.86, dh: 0.44, h0: 1.5 };
const SITES = {
  lj: { z: -24, board: 12.0, start: -40, pitA: 12.6, pitB: 21.6 },       // long jump
  jav: { z: 0, line: -46, start: -78 },                                   // javelin
  wl: { x: -16, z: 24 },                                                  // weightlifting stage
  pod: { x: 12, z: 27 }                                                   // podium
};
/* stand profile (distance from the stadium loop centre line, height) */
const STAND = {
  rows: (() => {
    const r = [];
    for (let i = 0; i < 14; i++) r.push({ D: 52 + i * 0.86, h: 1.5 + i * 0.42, dh: 0.42, tier: 0, i });
    for (let i = 0; i < 14; i++) r.push({ D: 63 + i * 0.86, h: 10.2 + i * 0.56, dh: 0.56, tier: 1, i });
    return r;
  })(),
  fasD: 63, fasY0: 8.4, fasY1: 10.2,          // upper-tier front fascia (LED ribbon)
  glassD: 65.5, walkY: 6.96,                  // hospitality glass under the overhang
  backD: 75.9, backY: 17.48,                  // top walkway / back wall
  roofIn: 57, roofInY: 24.2, roofOut: 76.8, roofOutY: 26.2, outD: 76.8, outY: 27.6
};

/* --- analytic stadium shadow: every lit standard material asks "does the bowl or roof sit between
   me and the key light?" (a short ray-march against the known stand profile). Gives sweeping
   golden-hour stand shadows that athletes, runways and props all agree with, at no shadow-map cost. */
(() => {
  const C = THREE.ShaderChunk, n = v => v.toFixed(3);
  const fn = `
float mrOccH(vec2 q){ float d = length(vec2(max(abs(q.x)-${n(BOWL.Ls)},0.0), q.y));
  if (d < 52.0 || d > 77.2) return -9.0;
  if (d < 63.0) return 1.5 + (d-52.0)*0.488;
  if (d < 75.9) return 10.2 + (d-63.0)*0.651;
  return 27.0; }
float mrStandShadow(vec3 wp, vec3 L){
  if (wp.y > 19.0 || L.y < 0.05) return 1.0;
  float tn = L.y / max(length(L.xz), 1e-3); vec2 dir = normalize(L.xz);
  float reach = 27.5 / tn; float d0 = length(vec2(max(abs(wp.x)-${n(BOWL.Ls)},0.0), wp.z));
  if (d0 + reach < 52.0) return 1.0;
  float st = min(reach, 150.0) / float(MR_SS_N); float sh = 0.0;
  for (int k = 1; k <= MR_SS_N; k++) {
    float t = st * (float(k) - 0.35); vec2 q = wp.xz + dir * t; float h = wp.y + 0.35 + t * tn;
    float d = length(vec2(max(abs(q.x)-${n(BOWL.Ls)},0.0), q.y));
    float o = smoothstep(-0.9, 0.9, mrOccH(q) - h);
    o = max(o, step(57.0, d) * step(d, 77.0) * (1.0 - smoothstep(0.7, 1.6, abs(h - 25.3))));
    sh = max(sh, o);
  }
  return 1.0 - sh * 0.86; }`;
  C.lights_pars_begin = C.lights_pars_begin + `
#ifndef MR_SS_N
#if defined( SHADOWMAP_TYPE_PCF_SOFT )
#define MR_SS_N 12
#else
#define MR_SS_N 7
#endif
#endif
` + fn;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    'getDirectionalDirectLightIrradiance( directionalLight, geometry, directLight );',
    `getDirectionalDirectLightIrradiance( directionalLight, geometry, directLight );
		#if ( UNROLLED_LOOP_INDEX == 0 )
		{ vec3 mrv = geometry.position - viewMatrix[3].xyz; vec3 mrW = vec3(dot(viewMatrix[0].xyz, mrv), dot(viewMatrix[1].xyz, mrv), dot(viewMatrix[2].xyz, mrv));
		  vec3 mrL = vec3(dot(viewMatrix[0].xyz, directionalLight.direction), dot(viewMatrix[1].xyz, directionalLight.direction), dot(viewMatrix[2].xyz, directionalLight.direction));
		  directLight.color *= mrStandShadow(mrW, mrL); }
		#endif`);
})();

const World = (() => {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xc6d6e6, 240, 1150);
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.15, 2600);
  camera.position.set(0, 20, 0);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const lin = hex => new THREE.Color(hex).convertSRGBToLinear();

  /* ---------- textures ---------- */
  const texList = [];
  let anisoNow = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  function regTex(t) { t.anisotropy = anisoNow; texList.push(t); return t; }
  function ctex(w, h, draw, rx = 1, ry = 1, srgb = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    return regTex(t);
  }
  /* periodic value noise (tiles seamlessly) */
  function pnoise(size, cells, seed) {
    const g = new Float32Array(cells * cells); let s = seed * 9301 + 49297;
    for (let i = 0; i < g.length; i++) { s = (s * 9301 + 49297) % 233280; g[i] = s / 233280; }
    const out = new Float32Array(size * size), k = cells / size;
    for (let y = 0; y < size; y++) {
      const fy = y * k, iy = Math.floor(fy), ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = iy % cells, y1 = (iy + 1) % cells;
      for (let x = 0; x < size; x++) {
        const fx = x * k, ix = Math.floor(fx), tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % cells, x1 = (ix + 1) % cells;
        const a = g[y0 * cells + x0], b = g[y0 * cells + x1], c = g[y1 * cells + x0], d = g[y1 * cells + x1];
        out[y * size + x] = (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
      }
    }
    return out;
  }
  function fbm(size, base, oct, seed) {
    const out = new Float32Array(size * size); let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) { const n = pnoise(size, Math.min(size, base << o), seed + o * 17); for (let i = 0; i < out.length; i++) out[i] += n[i] * amp; tot += amp; amp *= 0.5; }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  }
  function dataCanvas(size, fill) {
    const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    const im = g.createImageData(size, size); fill(im.data); g.putImageData(im, 0, 0); return c;
  }
  const glowTex = ctex(128, 128, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.18, 'rgba(255,255,255,0.55)'); r.addColorStop(0.45, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
  }, 1, 1, false);
  glowTex.wrapS = glowTex.wrapT = THREE.ClampToEdgeWrapping;
  const flareTex = ctex(256, 256, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.1, 'rgba(255,250,235,0.7)'); r.addColorStop(0.35, 'rgba(255,240,210,0.16)'); r.addColorStop(1, 'rgba(255,240,210,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
    const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(200,220,255,0)'); s.addColorStop(0.5, 'rgba(230,240,255,0.55)'); s.addColorStop(1, 'rgba(200,220,255,0)');
    g.fillStyle = s; g.fillRect(0, h / 2 - 2, w, 4);
  }, 1, 1, false);
  flareTex.wrapS = flareTex.wrapT = THREE.ClampToEdgeWrapping;

  /* ground detail: R = fine blades, G = macro blotches, B = paving joints (all tile seamlessly) */
  const groundTex = (() => {
    const S = 512, f1 = fbm(S, 32, 4, 3), f2 = fbm(S, 4, 4, 11);
    const c = dataCanvas(S, d => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const i = y * S + x, j = i * 4;
        const blade = 0.55 * f1[i] + 0.45 * Math.random();
        const jx = Math.min(x % 128, 127 - (x % 128)), jy = Math.min(y % 128, 127 - (y % 128));
        const joint = Math.max(0, 1 - Math.min(jx, jy) / 2.2);
        d[j] = blade * 255; d[j + 1] = f2[i] * 255; d[j + 2] = Math.min(255, joint * 255 + Math.random() * 40); d[j + 3] = 255;
      }
    });
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return regTex(t);
  })();

  /* tartan: u runs along the lanes (4 m per tile), v across the whole track width with baked lane lines */
  const TW0 = TR.R1 - 0.1, TW1 = TR.ROUT + 1.2, TWW = TW1 - TW0, T_U = 0.25;
  function tartan(g, w, h, lines) {
    const n = fbm(256, 16, 3, 5), im = g.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 4, k = n[(y & 255) * 256 + (x & 255)], r = Math.random();
      const v = 0.86 + 0.16 * k + (r - 0.5) * 0.22;
      d[j] = Math.min(255, 186 * v); d[j + 1] = Math.min(255, 70 * v * (0.96 + r * 0.08)); d[j + 2] = Math.min(255, 44 * v); d[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    if (lines) lines(g, w, h);
  }
  const trackTex = ctex(512, 1024, (g, w, h) => tartan(g, w, h, (g, w, h) => {
    const py = r => (1 - (r - TW0) / TWW) * h;
    g.fillStyle = 'rgba(0,0,0,0.05)';                                   // lane 1-2 wear
    g.fillRect(0, py(TR.R1 + 0.9), w, py(TR.R1 + 0.2) - py(TR.R1 + 0.9));
    g.fillStyle = 'rgba(246,246,240,0.96)';
    for (let k = 0; k <= TR.NL; k++) { const y = py(TR.R1 + k * TR.LW); g.fillRect(0, y - 2.3, w, 4.6); }
  }), 1, 1);
  const runwayTex = ctex(256, 256, (g, w, h) => tartan(g, w, h), 1, 1);
  const trackMat = new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.86, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const chuteMat = trackMat.clone(); chuteMat.polygonOffsetUnits = -4;
  const runMat = new THREE.MeshStandardMaterial({ map: runwayTex, roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 });
  const sandTex = ctex(256, 256, (g, w, h) => {
    const n = fbm(256, 8, 4, 21), im = g.createImageData(w, h), d = im.data;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const j = (y * w + x) * 4, rake = 0.5 + 0.5 * Math.sin(y / h * Math.PI * 2 * 14 + n[y * 256 + x] * 3), v = 0.84 + 0.12 * n[y * 256 + x] + 0.06 * rake + (Math.random() - 0.5) * 0.16;
      d[j] = 222 * v; d[j + 1] = 190 * v; d[j + 2] = 140 * v; d[j + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }, 1, 1);
  const sandMat = new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 });
  const turfMat = new THREE.MeshStandardMaterial({ color: 0x2c5a35, roughness: 0.95 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.6 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x8d8b86, roughness: 0.92 });
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x3a3f48, metalness: 0.6, roughness: 0.45 });
  const steelW = new THREE.MeshStandardMaterial({ color: 0xe9ecf0, metalness: 0.45, roughness: 0.35 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.7, roughness: 0.35 });
  const netTex = ctex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(25,28,32,0.9)'; g.lineWidth = 2; for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }, 1, 1);
  const netMat = new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.75 });

  /* ---------- geometry helpers ---------- */
  function loopSamples(Ls, nS, nC) {
    const out = [];
    for (let i = 0; i < nS; i++) out.push({ cx: -Ls + 2 * Ls * i / nS, cz: 0, nx: 0, nz: 1 });
    for (let i = 0; i < nC; i++) { const f = Math.PI * i / nC; out.push({ cx: Ls, cz: 0, nx: Math.sin(f), nz: Math.cos(f) }); }
    for (let i = 0; i < nS; i++) out.push({ cx: Ls - 2 * Ls * i / nS, cz: 0, nx: 0, nz: -1 });
    for (let i = 0; i < nC; i++) { const f = Math.PI * i / nC; out.push({ cx: -Ls, cz: 0, nx: -Math.sin(f), nz: -Math.cos(f) }); }
    return out;
  }
  /* strip between (r0,y0) and (r1,y1) along a loop; expect = 'up' | 'down' | 'in' | 'out' */
  function stripGeo(S, r0, y0, r1, y1, uScale = 0.1, expect = 'up', colorFn = null) {
    const n = S.length, pos = [], uv = [], col = [], idx = [];
    let acc = 0;
    for (let i = 0; i <= n; i++) {
      const s = S[i % n];
      if (i > 0) { const p = S[(i - 1) % n]; acc += Math.hypot((s.cx + s.nx * r0) - (p.cx + p.nx * r0), (s.cz + s.nz * r0) - (p.cz + p.nz * r0)); }
      pos.push(s.cx + s.nx * r0, y0, s.cz + s.nz * r0, s.cx + s.nx * r1, y1, s.cz + s.nz * r1);
      uv.push(acc * uScale, 0, acc * uScale, 1);
      if (colorFn) { const c = colorFn(i, acc); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
    }
    const a = V(pos[0], pos[1], pos[2]), b = V(pos[3], pos[4], pos[5]), c = V(pos[6], pos[7], pos[8]);
    const nrm = b.clone().sub(a).cross(c.clone().sub(a));
    const want = { up: V(0, 1, 0), down: V(0, -1, 0), in: V(-S[0].nx, 0, -S[0].nz), out: V(S[0].nx, 0, S[0].nz) }[expect];
    const flip = nrm.dot(want) < 0;
    for (let i = 0; i < n; i++) {
      const A = i * 2, B = i * 2 + 1, C = i * 2 + 2, D = i * 2 + 3;
      if (!flip) idx.push(A, B, C, B, D, C); else idx.push(A, C, B, B, C, D);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  function mergeGeos(list) {
    let total = 0, totalI = 0; const names = Object.keys(list[0].attributes);
    list.forEach(g => { total += g.attributes.position.count; totalI += g.index.count; });
    const out = new THREE.BufferGeometry(); const arrs = {};
    names.forEach(nm => arrs[nm] = new Float32Array(total * list[0].attributes[nm].itemSize));
    const ind = new Uint32Array(totalI); let vo = 0, io = 0;
    list.forEach(g => {
      names.forEach(nm => arrs[nm].set(g.attributes[nm].array, vo * g.attributes[nm].itemSize));
      for (let i = 0; i < g.index.count; i++) ind[io + i] = g.index.array[i] + vo;
      vo += g.attributes.position.count; io += g.index.count;
    });
    names.forEach(nm => out.setAttribute(nm, new THREE.BufferAttribute(arrs[nm], list[0].attributes[nm].itemSize)));
    out.setIndex(new THREE.BufferAttribute(ind, 1));
    return out;
  }
  /* static props: collected, then merged per material at the end of the build (few draw calls) */
  const statics = [];
  function prop(geo, mat, x = 0, y = 0, z = 0, ry = 0, cast = false) {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; m.updateMatrix(); statics.push(m); return m;
  }
  function mergeStatics() {
    const groups = new Map();
    statics.forEach(m => { const k = m.material.uuid + (m.castShadow ? 'c' : ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); });
    groups.forEach(list => {
      if (list.length === 1) { scene.add(list[0]); return; }
      let n = 0; const gs = list.map(m => { let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); n += g.attributes.position.count; return g; });
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2); let o = 0;
      gs.forEach(g => { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, list[0].material); mesh.castShadow = list[0].castShadow; mesh.receiveShadow = true; scene.add(mesh);
    });
    statics.length = 0;
  }
  /* flat painted lines: quads 3x the line width with a soft centre stripe -> mip-mapped, no shimmer */
  const lineTex = ctex(32, 4, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(w / 3, 0, w / 3, h); }, 1, 1);
  lineTex.wrapS = THREE.ClampToEdgeWrapping; lineTex.magFilter = THREE.LinearFilter;
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, map: lineTex, transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
  const paint = { p: [], u: [] };
  function paintLine(x1, z1, x2, z2, w = 0.05, y = 0.01) {
    const dx = x2 - x1, dz = z2 - z1, L = Math.hypot(dx, dz) || 1, px = -dz / L * w * 1.5, pz = dx / L * w * 1.5;
    paint.p.push(x1 - px, y, z1 - pz, x1 + px, y, z1 + pz, x2 - px, y, z2 - pz, x1 + px, y, z1 + pz, x2 + px, y, z2 + pz, x2 - px, y, z2 - pz);
    paint.u.push(0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 0, 1);
  }
  function paintArc(cx, cz, r, a0, a1, w = 0.05, seg = 48) {
    for (let i = 0; i < seg; i++) { const p = a0 + (a1 - a0) * i / seg, q = a0 + (a1 - a0) * (i + 1) / seg; paintLine(cx + Math.cos(p) * r, cz + Math.sin(p) * r, cx + Math.cos(q) * r, cz + Math.sin(q) * r, w); }
  }
  function flushPaint() {
    const g = new THREE.BufferGeometry(); const n = paint.p.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(paint.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(paint.u, 2));
    const nr = new Float32Array(n * 3); for (let i = 0; i < n; i++) nr[i * 3 + 1] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
    // make every triangle face up
    const P = g.attributes.position.array; for (let i = 0; i < n; i += 3) { const ax = P[(i + 1) * 3] - P[i * 3], az = P[(i + 1) * 3 + 2] - P[i * 3 + 2], bx = P[(i + 2) * 3] - P[i * 3], bz = P[(i + 2) * 3 + 2] - P[i * 3 + 2]; if (az * bx - ax * bz < 0) { for (let k = 0; k < 3; k++) { const t = P[(i + 1) * 3 + k]; P[(i + 1) * 3 + k] = P[(i + 2) * 3 + k]; P[(i + 2) * 3 + k] = t; } const U = g.attributes.uv.array, t0 = U[(i + 1) * 2], t1 = U[(i + 1) * 2 + 1]; U[(i + 1) * 2] = U[(i + 2) * 2]; U[(i + 1) * 2 + 1] = U[(i + 2) * 2 + 1]; U[(i + 2) * 2] = t0; U[(i + 2) * 2 + 1] = t1; } }
    const m = new THREE.Mesh(g, paintMat); m.receiveShadow = true; m.renderOrder = 1; scene.add(m);
  }
  /* flat quad with world-metre UVs (u along x) */
  function flatGeo(w, l, us = 1, vs = 1) { const g = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * us, uv.getY(i) * l * vs); return g; }

  /* ---------- sky ---------- */
  const skyU = {
    uTop: { value: lin(0x2f6fd0) }, uMid: { value: lin(0x86b6ea) }, uHor: { value: lin(0xdbe6ef) },
    uSunDir: { value: V(-0.45, 0.62, -0.64).normalize() }, uSunCol: { value: lin(0xfff1dc) }, uSunDisc: { value: 1 },
    uCloud: { value: 0.5 }, uCloudCol: { value: lin(0xffffff) }, uStars: { value: 0 }, uMoonDir: { value: V(0.5, 0.45, 0.74).normalize() }, uTime: { value: 0 }
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU, defines: { CLOUD_OCT: 4 },
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform vec3 uTop, uMid, uHor, uSunDir, uSunCol, uCloudCol, uMoonDir; uniform float uCloud, uStars, uTime, uSunDisc;
      float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx)*0.1031); p3 += dot(p3, p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
      float h13(vec3 p3){ p3 = fract(p3*0.1031); p3 += dot(p3, p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h12(i),h12(i+vec2(1.0,0.0)),f.x), mix(h12(i+vec2(0.0,1.0)),h12(i+vec2(1.0,1.0)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<CLOUD_OCT;i++){ s+=a*vn(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float y = d.y;
        vec3 c = mix(uHor, uMid, smoothstep(-0.02, 0.22, y));
        c = mix(c, uTop, smoothstep(0.2, 0.95, y));
        float s = max(dot(d, uSunDir), 0.0);
        c += uSunCol * (pow(s, 5.0)*0.20 + pow(s, 40.0)*0.45) * uSunDisc;
        if (y < 0.0) c = mix(uHor, uHor*0.5, smoothstep(0.0, -0.3, y));
        if (uCloud > 0.001 && y > 0.0) {
          vec2 cp = d.xz / (y + 0.12) * 1.25 + vec2(uTime*0.006, uTime*0.0025);
          float n = fbm(cp);
          float cov = smoothstep(0.66 - uCloud*0.28, 0.98 - uCloud*0.22, n);
          float sh = fbm(cp + uSunDir.xz*0.12);
          vec3 cc = uCloudCol * (0.72 + 0.5*clamp(n - sh + 0.45, 0.0, 1.0)) + uSunCol*pow(s, 3.0)*0.55*uSunDisc;
          c = mix(c, cc, cov * smoothstep(0.0, 0.2, y) * 0.95);
        }
        c += uSunCol * smoothstep(0.9993, 0.99972, s) * uSunDisc * 14.0;
        if (uStars > 0.001) {
          vec3 q = d * 230.0; vec3 id = floor(q); vec3 f = fract(q) - 0.5; float r = h13(id);
          float st = step(0.984, r) * smoothstep(0.34, 0.0, length(f));
          float tw = 0.65 + 0.35*sin(uTime*(1.3 + r*4.0) + r*90.0);
          c += vec3(0.8,0.88,1.0) * st * tw * uStars * smoothstep(0.06, 0.4, y) * (0.35 + 2.2*fract(r*31.0));
          float m = max(dot(d, uMoonDir), 0.0);
          c += vec3(0.86,0.9,1.0) * (smoothstep(0.99955, 0.99972, m)*2.6 + pow(m, 400.0)*0.3 + pow(m, 14.0)*0.035) * uStars;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envCache = {};
  /* painted equirectangular environment per atmosphere (cheap; gives metals/skin believable reflections) */
  function makeEnv(key, P) {
    if (envCache[key]) return envCache[key];
    const css = c => '#' + c.clone().convertLinearToSRGB().getHexString();
    const t = ctex(512, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, css(P.skyTop)); gr.addColorStop(0.32, css(P.skyMid)); gr.addColorStop(0.47, css(P.skyHor)); gr.addColorStop(0.5, P.night > 0.5 ? '#0b0f18' : '#5a5f66'); gr.addColorStop(0.56, P.night > 0.5 ? '#1d3a22' : '#3f6b35'); gr.addColorStop(1, P.night > 0.5 ? '#16301b' : '#2f5428');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(0, 0, w, h);
      g.fillStyle = P.night > 0.5 ? 'rgba(30,34,48,0.9)' : 'rgba(60,64,76,0.7)'; g.fillRect(0, h * 0.37, w, h * 0.13);
      if (P.night > 0.5) { g.fillStyle = 'rgba(255,250,235,1)'; for (let i = 0; i < 4; i++) { const x = (i + 0.5) * w / 4; g.beginPath(); g.arc(x, h * 0.3, 7, 0, 7); g.fill(); } for (let x = 0; x < w; x += 9) g.fillRect(x, h * 0.36, 4, 2); }
      else { const s = P.sunDir, sx = (Math.atan2(s.x, -s.z) / (Math.PI * 2) + 0.5) * w, sy = (0.5 - Math.asin(s.y) / Math.PI) * h; const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 70); sg.addColorStop(0, 'rgba(255,246,225,1)'); sg.addColorStop(1, 'rgba(255,230,190,0)'); g.fillStyle = sg; g.fillRect(0, 0, w, h); }
    }, 1, 1);
    t.mapping = THREE.EquirectangularReflectionMapping; t.wrapT = THREE.ClampToEdgeWrapping;
    envCache[key] = pmrem.fromEquirectangular(t).texture; t.dispose();
    return envCache[key];
  }

  /* ---------- lights (constant count: hemi + key (shadows) + fill) ---------- */
  const hemi = new THREE.HemisphereLight(0xbcd6ff, 0x5d6b3c, 0.45); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 400;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xbcd4ff, 0.35); scene.add(fill); scene.add(fill.target);
  const SUN = V(-0.45, 0.62, -0.64).normalize(), FILLD = V(0.5, 0.4, 0.6).normalize();

  /* ---------- ground: one big plane, regions & mowing shaded in the fragment shader ---------- */
  const groundU = { uNight: { value: 0 }, uGrass: { value: lin(0x4f8a3c) }, uApron: { value: lin(0x3c6e35) }, uPave: { value: lin(0xb8b2a6) }, uPark: { value: lin(0x4a7a3a) }, uRoad: { value: lin(0x3a3d42) } };
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 });
  groundMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, groundU);
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWP; uniform vec3 uGrass, uApron, uPave, uPark, uRoad; uniform float uNight;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 wp = vWP.xz;
      vec4 n1 = texture2D(map, wp * 0.3125);
      vec4 n2 = texture2D(map, wp * 0.041 + vec2(0.37, 0.71));
      float dT = length(vec2(max(abs(wp.x) - ${TR.L.toFixed(3)}, 0.0), wp.y));
      float dB = length(vec2(max(abs(wp.x) - ${BOWL.Ls.toFixed(1)}, 0.0), wp.y));
      float sx = smoothstep(-0.3, 0.3, sin(wp.x * 0.5712)), sz = smoothstep(-0.3, 0.3, sin(wp.y * 0.5712 + 1.2));
      float stripe = sx * 0.72 + sz * 0.28;
      float blade = 0.78 + 0.36 * n1.r, mac = 0.84 + 0.3 * n2.g;
      vec3 grass = uGrass * (0.84 + 0.2 * stripe) * blade * mac;
      grass = mix(grass, grass * vec3(1.14, 1.06, 0.72), smoothstep(0.58, 0.85, n2.g) * 0.4);
      vec3 col = mix(uApron * blade * mac, grass, 1.0 - smoothstep(${(TR.R1 - 0.3).toFixed(2)}, ${(TR.R1 - 0.1).toFixed(2)}, dT));
      float plaza = smoothstep(76.6, 77.0, dB);
      col = mix(col, uPave * (0.86 + 0.18 * n2.g) * (1.0 - n1.b * 0.4), plaza);
      float road = smoothstep(122.0, 122.4, dB) * (1.0 - smoothstep(134.0, 134.4, dB));
      col = mix(col, uRoad * (0.85 + 0.2 * n1.r), road);
      col = mix(col, uPark * blade * (0.75 + 0.45 * n2.g), smoothstep(134.0, 134.4, dB));
      col *= mix(1.0, (1.06 - 0.16 * smoothstep(20.0, 70.0, dB)) * (1.0 - 0.75 * smoothstep(77.0, 110.0, dB)), uNight);
      diffuseColor.rgb *= col;`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), groundMat);
  ground.receiveShadow = true; scene.add(ground);

  /* ---------- oval track ---------- */
  const S = loopSamples(TR.L, 80, 96);
  {
    const m = new THREE.Mesh(stripGeo(S, TW0, 0.004, TW1, 0.004, T_U, 'up'), trackMat); m.receiveShadow = true; scene.add(m);
    // straight chute (100 m start / run-out beyond the bends) with the same lane lines
    const x0 = -75, x1 = 79, g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([x0, 0.006, TW0, x0, 0.006, TW1, x1, 0.006, TW0, x1, 0.006, TW1], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([x0 * T_U, 0, x0 * T_U, 1, x1 * T_U, 0, x1 * T_U, 1], 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
    const cm = new THREE.Mesh(g, chuteMat); cm.receiveShadow = true; scene.add(cm);
    // aluminium kerb
    const kerb = new THREE.Mesh(stripGeo(S, TR.R1 - 0.13, 0.05, TR.R1 - 0.02, 0.05, 0.1, 'up'), new THREE.MeshStandardMaterial({ color: 0xe4e6ea, metalness: 0.7, roughness: 0.3 }));
    scene.add(kerb);
    const kerbSide = new THREE.Mesh(stripGeo(S, TR.R1 - 0.13, 0.0, TR.R1 - 0.13, 0.05, 0.1, 'in'), kerb.material); scene.add(kerbSide);
    // start / finish lines across all lanes
    [TR.FIN, TR.FIN - 100, TR.FIN - 110].forEach((x, i) => paintLine(x, TR.R1, x, TR.ROUT, i ? 0.05 : 0.07));
    // lane numbers (one atlas, one draw call)
    const numTex = ctex(1024, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 104px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; for (let i = 0; i < 8; i++) g.fillText(String(i + 1), i * 128 + 64, 70); }, 1, 1);
    numTex.wrapS = numTex.wrapT = THREE.ClampToEdgeWrapping;
    const numMat = new THREE.MeshStandardMaterial({ map: numTex, transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    const nums = [];
    for (let i = 0; i < TR.NL; i++) [TR.FIN + 1.6, TR.FIN - 100 - 1.8].forEach(x => {
      const p = new THREE.PlaneGeometry(0.95, 0.95); const uv = p.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / 8);
      p.rotateZ(-Math.PI / 2); p.rotateX(-Math.PI / 2); p.translate(x, 0.016, TR.laneZ(i)); nums.push(p);
    });
    const nm = new THREE.Mesh(mergeGeos(nums), numMat); nm.renderOrder = 1; nm.receiveShadow = true; scene.add(nm);
    // finish-line posts with photo-finish camera
    [TR.R1 - 1.2, TR.ROUT + 1.6].forEach((z, j) => {
      prop(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8), darkSteel, TR.FIN, 1.2, z, 0, true);
      if (j) prop(new THREE.BoxGeometry(0.3, 0.25, 0.4), darkSteel, TR.FIN, 2.5, z);
    });
  }

  /* ---------- long jump runway & pit ---------- */
  {
    const L = SITES.lj, len = L.board - L.start + 1;
    prop(flatGeo(len, 1.4, 0.25, 0.25), runMat, (L.start + L.board) / 2, 0.008, L.z);
    [-0.7, 0.7].forEach(o => paintLine(L.start - 0.5, L.z + o, L.board + 0.5, L.z + o));
    prop(new THREE.BoxGeometry(0.2, 0.02, 1.22), white, L.board - 0.1, 0.01, L.z);
    prop(new THREE.BoxGeometry(0.1, 0.022, 1.22), new THREE.MeshStandardMaterial({ color: 0x55606a, roughness: 0.7 }), L.board + 0.05, 0.011, L.z);
    const pw = L.pitB - L.pitA;
    prop(flatGeo(pw + 1.6, 4.4), turfMat, (L.pitA + L.pitB) / 2 + 0.2, 0.006, L.z);   // turf surround
    prop(flatGeo(pw, 2.9, 0.4, 0.4), sandMat, (L.pitA + L.pitB) / 2, 0.012, L.z);
    const edge = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.8 });
    [[pw + 0.3, 0.05, 0.12, 0, -1.51], [pw + 0.3, 0.05, 0.12, 0, 1.51], [0.12, 0.05, 3.14, pw / 2 + 0.09, 0]].forEach(b => prop(new THREE.BoxGeometry(b[0], b[1], b[2]), edge, (L.pitA + L.pitB) / 2 + b[3], 0.02, L.z + b[4]));
    [6, 7, 8, 9].forEach(d => {
      const t = ctex(128, 64, (g, w, h) => { g.fillStyle = '#0c2350'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd34d'; g.fillRect(0, h - 6, w, 6); g.fillStyle = '#fff'; g.font = 'bold 42px Arial'; g.textAlign = 'center'; g.fillText(d + 'm', w / 2, 44); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 })); s.position.set(L.board + d, 0.25, L.z - 1.75); scene.add(s);
    });
  }
  /* ---------- javelin runway & sector ---------- */
  {
    const J = SITES.jav, len = J.line - J.start;
    prop(flatGeo(len, 4, 0.25, 0.25), runMat, (J.start + J.line) / 2, 0.008, J.z);
    [-2, 2].forEach(o => paintLine(J.start, J.z + o, J.line, J.z + o));
    const ang = 0.2527, cx = J.line - 8;
    paintArc(cx, J.z, 8, -ang, ang, 0.07, 16);
    [-1, 1].forEach(sg => paintLine(cx + Math.cos(ang) * 8, J.z + sg * Math.sin(ang) * 8, cx + Math.cos(ang) * 108, J.z + sg * Math.sin(ang) * 108));
    [50, 60, 70, 80, 90].forEach(d => {
      paintArc(cx, J.z, d + 8, -ang, ang, 0.05, 40);
      const t = ctex(128, 64, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.fillText(d, w / 2, 48); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshStandardMaterial({ map: t, transparent: true }));
      s.position.set(J.line + d, 0.4, J.z + Math.tan(ang) * d + 1.4); s.rotation.y = -Math.PI / 2; scene.add(s);
    });
  }
  /* ---------- weightlifting stage ---------- */
  const judgeLights = [];
  {
    const W = SITES.wl;
    const stM = new THREE.MeshStandardMaterial({ color: 0x14203a, roughness: 0.45, metalness: 0.2 });
    prop(new THREE.BoxGeometry(9, 0.6, 7), stM, W.x, 0.3, W.z, 0, true);
    const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd34d).multiplyScalar(1.6) });
    prop(new THREE.BoxGeometry(9.02, 0.05, 7.02), strip, W.x, 0.52, W.z);
    const ptex = ctex(256, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#a77b4c' : '#b98a57'; g.fillRect(0, i * h / 8, w, h / 8); } for (let i = 0; i < 2400; i++) { g.fillStyle = Math.random() < 0.5 ? 'rgba(90,60,30,0.25)' : 'rgba(220,180,120,0.2)'; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 18, 1); } });
    prop(new THREE.BoxGeometry(4, 0.06, 4), new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.55 }), W.x, 0.63, W.z);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
    [-1.5, 1.5].forEach(o => prop(new THREE.BoxGeometry(1.0, 0.065, 4), rubber, W.x + o, 0.632, W.z));
    prop(new THREE.BoxGeometry(3, 0.3, 1), stM, W.x, 0.15, W.z - 4);
    const bd = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.15), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }));
    bd.position.set(W.x + 4.0, 2.4, W.z + 2.6); bd.rotation.y = -0.4; scene.add(bd);
    prop(new THREE.CylinderGeometry(0.05, 0.05, 2.0), darkSteel, W.x + 4.0, 1.0, W.z + 2.6);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: 0x222222 }));
      m.position.set(-0.65 + i * 0.65, 0, 0.08); bd.add(m); judgeLights.push(m);
    }
    prop(new THREE.CylinderGeometry(0.35, 0.2, 0.9, 16), metal, W.x - 3.5, 1.05, W.z - 2);
  }
  /* ---------- podium ---------- */
  const podium = new THREE.Group();
  {
    const P = SITES.pod; podium.position.set(P.x, 0, P.z);
    const pm = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.4 });
    const dm = new THREE.MeshStandardMaterial({ color: 0x15305e, roughness: 0.5 });
    [[0, 0.75], [-1.3, 0.5], [1.3, 0.35]].forEach((b, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.25, b[1], 1.2), pm); m.position.set(b[0], b[1] / 2, 0); m.castShadow = m.receiveShadow = true; podium.add(m);
      const t = ctex(128, 128, (g, w, h) => { g.fillStyle = '#15305e'; g.fillRect(0, 0, w, h); g.fillStyle = ['#ffd34d', '#dfe5ee', '#e0995a'][i]; g.font = 'bold 96px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), w / 2, h / 2 + 6); });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6 * Math.min(1, b[1] / 0.6)), new THREE.MeshStandardMaterial({ map: t })); f.position.set(b[0], b[1] / 2, -0.61); f.rotation.y = Math.PI; podium.add(f);
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 2.6), dm); base.position.y = 0.04; base.receiveShadow = true; podium.add(base);
    podium.rotation.y = Math.PI;
    scene.add(podium);
  }

  /* ---------- stands: two tiers, hospitality level, roof canopy ---------- */
  const B = BOWL, SB = loopSamples(B.Ls, 70, 64), ST = STAND;
  const night = { v: 0 };                       // 0 = day .. 1 = floodlit night (driven by gfx.js)
  const emissives = [];                         // [material, dayIntensity, nightIntensity]
  const dims = [];                              // [material, nightColourScale]: structure falls into shadow under the floodlights
  /* LED boards: shader cycles an atlas of ads, synchronised "takeovers" and hype flashes */
  const adTex = ctex(2048, 256, (g, w, h) => {
    const ads = [['MEDAL RUSH', '#0a2a66', '#ffd34d'], ['TRACK & FIELD', '#d6202b', '#ffffff'], ['GO FASTER', '#101418', '#3cf07a'], ['SPRINT COLA', '#f4b400', '#1a1a1a'],
      ['NOVA SHOES', '#f2f4f8', '#0b3a8a'], ['AERO TIME', '#00285e', '#7fd4ff'], ['VOLT ENERGY', '#14161c', '#ffe14d'], ['PEAK SPORT', '#0b6e4f', '#ffffff'],
      ['FAIR PLAY', '#1d4ed8', '#ffffff'], ['MEDAL RUSH', '#ffd34d', '#0a2a66'], ['SKY AIR', '#7fd4ff', '#0a2a66'], ['ZENITH', '#2b0f4f', '#ff8ad8'],
      ['FLASH BANK', '#111', '#ff5a36'], ['ORBIT TEL', '#e6007e', '#fff'], ['TERRA', '#3d2a1a', '#f6c66b'], ['GO! GO! GO!', '#d6202b', '#ffd34d']];
    ads.forEach((a, i) => {
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 64;
      const gr = g.createLinearGradient(0, y, 0, y + 64); gr.addColorStop(0, a[1]); gr.addColorStop(1, a[1]); g.fillStyle = gr; g.fillRect(x, y, 512, 64);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x, y, 512, 22);
      g.fillStyle = a[2]; g.font = 'italic 900 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a[0], x + 256, y + 34);
      g.fillRect(x + 20, y + 30, 40, 6); g.fillRect(x + 452, y + 30, 40, 6);
    });
  }, 1, 1);
  adTex.wrapS = adTex.wrapT = THREE.ClampToEdgeWrapping; adTex.generateMipmaps = true; texList.splice(texList.indexOf(adTex), 1); adTex.anisotropy = 1;   // fract()-tiled lookup: anisotropic taps smear it
  const ledU = { map: { value: adTex }, uTime: { value: 0 }, uHype: { value: 0 }, uBright: { value: 1.25 } };
  const ledMat = new THREE.ShaderMaterial({
    uniforms: ledU,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float uTime, uHype, uBright; varying vec2 vUv;
      vec3 ad(float idx, vec2 f){ idx = mod(idx, 16.0); vec2 uv = vec2((mod(idx, 4.0) + f.x) / 4.0, 1.0 - (floor(idx / 4.0) + 1.0 - f.y) / 4.0); return texture2D(map, uv).rgb; }
      void main(){
        float seg = floor(vUv.x); vec2 f = vec2(fract(vUv.x), clamp(vUv.y, 0.02, 0.98));
        float cyc = uTime / 7.0, page = floor(cyc), k = fract(cyc);
        float wipe = smoothstep(0.0, 0.06, k - f.x * 0.05);
        vec3 a = ad(page + mod(seg, 3.0) * 5.0, f), b = ad(page - 1.0 + mod(seg, 3.0) * 5.0, f);
        vec3 c = mix(b, a, wipe);
        c = pow(c, vec3(2.2));
        float hy = uHype * (0.5 + 0.5 * sin(uTime * 10.0 - vUv.x * 2.5));
        c = mix(c, vec3(1.0, 0.72, 0.12), hy * 0.55);
        c *= 0.9 + 0.1 * smoothstep(0.0, 0.25, abs(fract(f.y * 18.0) - 0.5));
        gl_FragColor = vec4(c * uBright, 1.0);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }`
  });
  {
    const treads = [], risers = [];
    const seatA = new THREE.Color(0x1b3566), seatB = new THREE.Color(0x24457e), aisle = new THREE.Color(0x9a978f), riserC = new THREE.Color(0x6f6c66);
    ST.rows.forEach(r => {
      treads.push(stripGeo(SB, r.D, r.h, r.D + B.dr, r.h, 0.1, 'up', (i, acc) => (acc % 14 < 1.2 ? aisle : (r.tier ? seatB : seatA))));
      if (!(r.tier === 1 && r.i === 0)) risers.push(stripGeo(SB, r.D, r.h - r.dh, r.D, r.h, 0.1, 'in', () => riserC));
    });
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }); dims.push([sm, 0.72]);
    const t = new THREE.Mesh(mergeGeos(treads.concat(risers)), sm); t.receiveShadow = true; scene.add(t);
    // LED boards around the field (front wall) and on the upper-tier fascia
    const front = new THREE.Mesh(stripGeo(SB, B.R - 0.03, 0.02, B.R - 0.03, 1.06, -1 / 8, 'in'), ledMat); scene.add(front);
    const fas = new THREE.Mesh(stripGeo(SB, ST.fasD - 0.14, ST.fasY0 + 0.3, ST.fasD - 0.04, ST.fasY1 - 0.25, -1 / 9, 'in'), ledMat); scene.add(fas);
    const fasBack = new THREE.Mesh(stripGeo(SB, ST.fasD, ST.fasY0, ST.fasD, ST.fasY1, 0.1, 'in'), new THREE.MeshStandardMaterial({ color: 0x1a1f2a, roughness: 0.5, metalness: 0.4 })); scene.add(fasBack);
    const soffit = new THREE.Mesh(stripGeo(SB, ST.fasD, ST.fasY0, ST.glassD, ST.fasY0, 0.1, 'down'), new THREE.MeshStandardMaterial({ color: 0x2a2e36, roughness: 0.8 })); scene.add(soffit);
    const walk = new THREE.Mesh(stripGeo(SB, 63.18 + 0.86, ST.walkY, ST.glassD, ST.walkY, 0.1, 'up'), concrete); scene.add(walk);
    // hospitality glass with warm windows (glow at night)
    const winTex = ctex(256, 32, (g, w, h) => { g.fillStyle = '#0d1420'; g.fillRect(0, 0, w, h); for (let i = 0; i < 16; i++) { const on = Math.random() < 0.8; g.fillStyle = on ? ['#ffe1a8', '#fff2d6', '#ffd08a'][i % 3] : '#2a3344'; g.fillRect(i * 16 + 2, 4, 12, h - 8); } }, 1, 1);
    winTex.wrapT = THREE.ClampToEdgeWrapping;
    const glassM = new THREE.MeshStandardMaterial({ color: 0x22344a, roughness: 0.15, metalness: 0.6, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.15 });
    emissives.push([glassM, 0.12, 1.6]);
    const glass = new THREE.Mesh(stripGeo(SB, ST.glassD, ST.walkY, ST.glassD, ST.fasY0, 1 / 16, 'in'), glassM); scene.add(glass);
    // top walkway, back wall
    scene.add(new THREE.Mesh(stripGeo(SB, 75.04, ST.backY, ST.backD, ST.backY, 0.1, 'up'), concrete));
    // back wall = row of glazed hospitality suites: dark glass, mullions, warm interiors that light up at night
    const suiteTex = ctex(256, 128, (g, w, h) => {
      g.fillStyle = '#2a3140'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) { const x = i * 64; const gr = g.createLinearGradient(0, 18, 0, h - 14); gr.addColorStop(0, '#1a2433'); gr.addColorStop(1, '#0c121c'); g.fillStyle = gr; g.fillRect(x + 4, 18, 56, h - 32); g.fillStyle = 'rgba(160,190,230,0.18)'; g.fillRect(x + 4, 18, 56, 10); g.fillStyle = '#2a3140'; g.fillRect(x + 30, 18, 3, h - 32); }
      g.fillStyle = '#3b4352'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    }, 1, 1);
    const suiteEm = ctex(256, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { if (Math.random() < 0.15) continue; const x = i * 64, gr = g.createLinearGradient(0, 18, 0, h - 14); gr.addColorStop(0, i % 2 ? '#ffd9a0' : '#ffe9c8'); gr.addColorStop(1, '#a8743c'); g.fillStyle = gr; g.fillRect(x + 4, 18, 56, h - 32); g.fillStyle = '#000'; g.fillRect(x + 30, 18, 3, h - 32); } }, 1, 1);
    suiteTex.wrapT = suiteEm.wrapT = THREE.ClampToEdgeWrapping;
    const backM = new THREE.MeshStandardMaterial({ map: suiteTex, emissiveMap: suiteEm, emissive: 0xffffff, emissiveIntensity: 0.05, roughness: 0.35, metalness: 0.4 }); dims.push([backM, 0.6]); emissives.push([backM, 0.05, 0.55]);
    scene.add(new THREE.Mesh(stripGeo(SB, ST.backD, ST.backY - 0.5, ST.backD, ST.roofOutY, 1 / 9, 'in'), backM));
    // concourse downlight band along the top of the back wall (reads as architecture, glows at night)
    const bandTex = ctex(128, 16, (g, w, h) => { g.fillStyle = '#05070b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { const gr = g.createRadialGradient(i * 32 + 16, 8, 0, i * 32 + 16, 8, 14); gr.addColorStop(0, '#fff3dc'); gr.addColorStop(0.35, '#ffcf8a'); gr.addColorStop(1, 'rgba(255,180,90,0)'); g.fillStyle = gr; g.fillRect(i * 32, 0, 32, h); } }, 1, 1);
    bandTex.wrapT = THREE.ClampToEdgeWrapping;
    const bandM = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.6, emissive: 0xffffff, emissiveMap: bandTex, emissiveIntensity: 0.2 });
    emissives.push([bandM, 0.25, 2.2]);
    scene.add(new THREE.Mesh(stripGeo(SB, ST.backD - 0.05, ST.backY + 1.4, ST.backD - 0.05, ST.backY + 2.0, 1 / 2.4, 'in'), bandM));
    // roof canopy: membrane panels on top, dark steel underside, bright lip
    const roofTex = ctex(256, 256, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f4f6f8'); gr.addColorStop(1, '#dfe4ea'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(120,130,145,0.55)'; g.fillRect(0, 0, 6, h); g.fillStyle = 'rgba(160,170,180,0.35)'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
    }, 1, 1);
    const roofTop = new THREE.Mesh(stripGeo(SB, ST.roofIn, ST.roofInY + 0.7, ST.outD, ST.outY, 1 / 7, 'up'), new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.5, metalness: 0.1 }));
    scene.add(roofTop);
    const underM = new THREE.MeshStandardMaterial({ color: 0x8a919c, roughness: 0.7, metalness: 0.2 }); dims.push([underM, 0.4]);
    const under = new THREE.Mesh(stripGeo(SB, ST.roofIn, ST.roofInY, ST.roofOut, ST.roofOutY, 0.1, 'down'), underM);
    scene.add(under);
    const lip = new THREE.Mesh(stripGeo(SB, ST.roofIn, ST.roofInY, ST.roofIn, ST.roofInY + 0.7, 0.1, 'in'), steelW); scene.add(lip);
    // exterior facade with lit vertical slots
    const facTex = ctex(128, 256, (g, w, h) => {
      g.fillStyle = '#c9ced6'; g.fillRect(0, 0, w, h); g.fillStyle = '#1b2230';
      for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 10, 10, 12, h - 20);
    }, 1, 1);
    const facEm = ctex(128, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6fb6ff'); gr.addColorStop(1, '#ffd08a'); g.fillStyle = gr; g.fillRect(i * 32 + 12, 12, 8, h - 24); } }, 1, 1);
    const facM = new THREE.MeshStandardMaterial({ map: facTex, emissiveMap: facEm, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6, metalness: 0.2 });
    emissives.push([facM, 0, 1.3]);
    const fac = new THREE.Mesh(stripGeo(SB, ST.outD, 0, ST.outD, ST.outY, 1 / 5, 'out'), facM);
    scene.add(fac);
    // roof trusses: radial ribs on top of the canopy (instanced)
    const d = new THREE.Object3D(), nR = Math.floor(SB.length / 2);
    const ribG = new THREE.BoxGeometry(0.35, 1.4, 1); ribG.translate(0, 0.7, 0.5);
    const ribs = new THREE.InstancedMesh(ribG, steelW, nR);
    for (let i = 0; i < nR; i++) {
      const s = SB[i * 2], a0 = V(s.cx + s.nx * ST.roofIn, ST.roofInY + 0.7, s.cz + s.nz * ST.roofIn), a1 = V(s.cx + s.nx * (ST.outD + 1), ST.outY + 0.2, s.cz + s.nz * (ST.outD + 1));
      d.position.copy(a0); d.lookAt(a1); d.scale.set(1, 1 + (i % 2) * 0.6, a0.distanceTo(a1)); d.updateMatrix(); ribs.setMatrixAt(i, d.matrix);
    }
    scene.add(ribs);
    // under-roof catwalk truss (instanced struts)
    const R = ST.roofIn + 1.2, yT = ST.roofInY - 0.1, yB = ST.roofInY - 1.7, n = SB.length;
    const pts = y => SB.map(sm => V(sm.cx + sm.nx * R, y, sm.cz + sm.nz * R));
    const T = pts(yT), Bt = pts(yB), segs = [];
    for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; segs.push([Bt[i], Bt[j]], [Bt[i], T[j]], [T[i], Bt[i]]); }
    const sg = new THREE.CylinderGeometry(0.07, 0.07, 1, 5); sg.translate(0, 0.5, 0); sg.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(sg, steelW, segs.length);
    segs.forEach((s, i) => { d.position.copy(s[0]); d.lookAt(s[1]); d.scale.set(1, 1, s[0].distanceTo(s[1])); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    scene.add(im);
    // hanging banners along the catwalk
    const fg = new THREE.PlaneGeometry(1.1, 1.8); fg.translate(0, -0.9, 0);
    const fl = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8 }), Math.floor(n / 4));
    const cols = [0x1d4ed8, 0xffffff, 0xffd34d, 0x0b2a66, 0xd62828, 0xffffff];
    for (let i = 0; i < fl.count; i++) { const sm = SB[i * 4]; d.position.set(sm.cx + sm.nx * (R + 0.5), yB - 0.1, sm.cz + sm.nz * (R + 0.5)); d.rotation.set(0, Math.atan2(sm.nx, sm.nz) + Math.PI / 2, 0); d.scale.set(1, 1, 1); d.updateMatrix(); fl.setMatrixAt(i, d.matrix); fl.setColorAt(i, new THREE.Color(cols[i % cols.length])); }
    scene.add(fl);
    // facade fins
    const finG = new THREE.BoxGeometry(0.5, ST.outY + 1.5, 1.4); finG.translate(0, (ST.outY + 1.5) / 2, 0.7);
    const nF = Math.floor(SB.length / 2), fins = new THREE.InstancedMesh(finG, steelW, nF);
    for (let i = 0; i < nF; i++) { const s = SB[i * 2]; d.position.set(s.cx + s.nx * ST.outD, 0, s.cz + s.nz * ST.outD); d.rotation.set(0, Math.atan2(s.nx, s.nz), 0); d.scale.set(1, 1, 1); d.updateMatrix(); fins.setMatrixAt(i, d.matrix); }
    scene.add(fins);
  }
  /* ---------- big screens (hanging under the roof at both ends) ---------- */
  const scrCanvas = document.createElement('canvas'); scrCanvas.width = 1024; scrCanvas.height = 512;
  const scrTex = new THREE.CanvasTexture(scrCanvas); scrTex.encoding = THREE.sRGBEncoding; regTex(scrTex);
  const scrMat = new THREE.MeshBasicMaterial({ map: scrTex, color: new THREE.Color(1.35, 1.35, 1.35) });
  {
    const frM = new THREE.MeshStandardMaterial({ color: 0x12151b, roughness: 0.4, metalness: 0.5 });
    const rim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4dc3ff).multiplyScalar(1.4) });
    [1, -1].forEach(sg => {
      const x = sg * (B.Ls + 60.5), y = 17.6;
      prop(new THREE.BoxGeometry(1.2, 12.8, 25), frM, x + sg * 0.5, y, 0);
      prop(new THREE.BoxGeometry(1.25, 0.25, 25.1), rim, x + sg * 0.5, y - 6.45, 0);
      prop(new THREE.BoxGeometry(1.25, 0.25, 25.1), rim, x + sg * 0.5, y + 6.45, 0);
      [-8, 8].forEach(o => prop(new THREE.CylinderGeometry(0.08, 0.08, 24.2 - y - 6.4, 6), steelW, x + sg * 0.5, (24.2 + y + 6.4) / 2, o));
      const s = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), scrMat); s.position.set(x - sg * 0.4, y, 0); s.rotation.y = sg > 0 ? -Math.PI / 2 : Math.PI / 2; scene.add(s);
    });
  }
  function drawScreen(title, lines, sub) {
    const g = scrCanvas.getContext('2d'), w = 1024, h = 512;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1f4a'); gr.addColorStop(1, '#050b1c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(77,195,255,0.08)'; for (let i = 0; i < 12; i++) g.fillRect(0, 100 + i * 34, w, 1);
    const hg = g.createLinearGradient(0, 0, w, 0); hg.addColorStop(0, '#ffd34d'); hg.addColorStop(1, '#ffb020'); g.fillStyle = hg; g.fillRect(0, 0, w, 92);
    g.fillStyle = '#0b1f4a'; g.font = 'italic 900 58px Arial'; g.textAlign = 'left'; g.fillText(title || 'MEDAL RUSH', 30, 68);
    g.font = 'bold 40px Arial';
    (lines || []).slice(0, 8).forEach((l, i) => {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)'; g.fillRect(20, 110 + i * 46, w - 40, 44);
      g.fillStyle = l[2] || '#fff'; g.textAlign = 'left'; g.fillText(l[0], 34, 146 + i * 46); g.textAlign = 'right'; g.fillText(l[1] || '', w - 34, 146 + i * 46);
    });
    if (sub) { g.fillStyle = '#7fd4ff'; g.textAlign = 'center'; g.font = 'bold 36px Arial'; g.fillText(sub, w / 2, h - 20); }
    scrTex.needsUpdate = true;
  }
  drawScreen('MEDAL RUSH', [], 'Welcome to the stadium!');

  /* ---------- floodlights: corner masts + roof ring; emissive lamps, sprites, light cones ---------- */
  const lampMat = new THREE.MeshBasicMaterial({ color: 0x9aa0a8 });
  const lampOff = new THREE.Color(0x9aa0a8).convertSRGBToLinear(), lampOn = new THREE.Color(1, 0.97, 0.9).multiplyScalar(9);
  const glowPts = [], halos = [], towerHeads = [];
  {
    const masts = [], heads = [], lamps = [];
    const TX = B.Ls + 64, TZ = 72, TH = 60;
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => {
      const x = a * TX, z = b * TZ;
      const mg = new THREE.CylinderGeometry(0.8, 1.7, TH, 8); mg.translate(x, TH / 2, z); masts.push(mg);
      for (let k = 1; k < 6; k++) { const rg = new THREE.TorusGeometry(1.7 - k * 0.15, 0.12, 4, 10); rg.rotateX(Math.PI / 2); rg.translate(x, k * TH / 6, z); masts.push(rg); }
      const o = new THREE.Object3D(); o.position.set(x, TH + 2, z); o.lookAt(a * 8, 0, b * 6);
      o.updateMatrix(); towerHeads.push({ pos: o.position.clone(), q: o.quaternion.clone(), target: V(a * 8, 0, b * 6) });
      const hg = new THREE.BoxGeometry(15, 8, 1.2); hg.applyMatrix4(o.matrix); heads.push(hg);
      const cg = new THREE.BoxGeometry(2.4, 6, 2.4); cg.translate(0, -4, -1.5); cg.applyMatrix4(o.matrix); heads.push(cg);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        const lg = new THREE.CircleGeometry(0.75, 12); lg.translate(-6 + i * 2.4, -2.7 + j * 1.8, 0.62); lg.applyMatrix4(o.matrix); lamps.push(lg);
        const p = V(-6 + i * 2.4, -2.7 + j * 1.8, 1.2).applyMatrix4(o.matrix); glowPts.push(p.x, p.y, p.z, 5.5);
      }
      halos.push(V(0, 0, 3).applyMatrix4(o.matrix));
    });
    const strip = gs => mergeGeos(gs);
    const mm = new THREE.Mesh(strip(masts), darkSteel); mm.castShadow = false; scene.add(mm);
    scene.add(new THREE.Mesh(strip(heads), darkSteel));
    scene.add(new THREE.Mesh(strip(lamps), lampMat));
    // roof-lip floodlight ring
    const ringG = [], R = ST.roofIn + 0.8, n = SB.length;
    for (let i = 0; i < n; i += 3) {
      const s = SB[i], x = s.cx + s.nx * R, z = s.cz + s.nz * R;
      const o = new THREE.Object3D(); o.position.set(x, ST.roofInY - 0.35, z); o.lookAt(s.cx - s.nx * 25, 0, s.cz - s.nz * 25); o.updateMatrix();
      const lg = new THREE.PlaneGeometry(1.6, 0.5); lg.translate(0, 0, 0.26); lg.applyMatrix4(o.matrix); ringG.push(lg);
      const p = V(0, 0, 0.6).applyMatrix4(o.matrix); glowPts.push(p.x, p.y, p.z, 3.2);
    }
    scene.add(new THREE.Mesh(mergeGeos(ringG), lampMat));
  }
  // lamp glows: one Points draw call
  const glowU = { uNight: { value: 0 }, uScale: { value: 400 }, uTime: { value: 0 } };
  {
    const g = new THREE.BufferGeometry(), N = glowPts.length / 4, p = new Float32Array(N * 3), s = new Float32Array(N);
    for (let i = 0; i < N; i++) { p[i * 3] = glowPts[i * 4]; p[i * 3 + 1] = glowPts[i * 4 + 1]; p[i * 3 + 2] = glowPts[i * 4 + 2]; s[i] = glowPts[i * 4 + 3]; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aSize', new THREE.BufferAttribute(s, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: glowU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSize; uniform float uNight, uScale; varying float vA;
        void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = clamp(aSize*uScale/(-mv.z), 0.0, 220.0) * step(0.01, uNight); vA = uNight; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d)*2.0; float a = exp(-r*r*7.0)*0.9 + exp(-r*r*40.0); gl_FragColor = vec4(vec3(1.0,0.96,0.88)*a*vA*1.2, 1.0); }`
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  }
  // big tower halos (sprites) + light cones (one merged additive mesh)
  const haloMat = new THREE.SpriteMaterial({ map: flareTex, color: 0xfff6e6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
  const haloSprites = halos.map(p => { const s = new THREE.Sprite(haloMat); s.position.copy(p); s.scale.set(60, 60, 1); s.renderOrder = 6; s.visible = false; scene.add(s); return s; });
  const coneU = { uNight: { value: 0 } };
  const cones = (() => {
    const gs = [];
    towerHeads.forEach(h => {
      const L = h.pos.distanceTo(h.target) * 0.92, g = new THREE.CylinderGeometry(4.5, 30, L, 28, 6, true);
      const al = new Float32Array(g.attributes.position.count); for (let i = 0; i < al.length; i++) al[i] = 0.5 - g.attributes.position.getY(i) / L;
      g.setAttribute('aT', new THREE.BufferAttribute(al, 1)); g.deleteAttribute('uv');
      g.translate(0, -L / 2, 0); g.rotateX(-Math.PI / 2); g.rotateY(Math.PI);
      const o = new THREE.Object3D(); o.position.copy(h.pos); o.lookAt(h.target); o.rotateY(Math.PI); o.updateMatrix(); g.applyMatrix4(o.matrix); gs.push(g);
    });
    const m = new THREE.ShaderMaterial({
      uniforms: coneU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aT; varying float vT; varying vec3 vN, vWP; void main(){ vT = aT; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vWP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `uniform float uNight; varying float vT; varying vec3 vN, vWP;
        void main(){ vec3 v = normalize(cameraPosition - vWP); float f = clamp(abs(dot(normalize(vN), v)), 0.0, 1.0); f = f*f*(0.6 + 0.4*f);
          float tt = clamp(vT, 0.0, 1.0), fall = (1.0 - tt)*sqrt(1.0 - tt);
          float a = uNight * 0.085 * f * fall * smoothstep(0.0, 0.06, tt) * smoothstep(1.0, 12.0, vWP.y) * smoothstep(6.0, 40.0, length(cameraPosition - vWP));
          gl_FragColor = vec4(vec3(0.85,0.9,1.0) * max(a, 0.0), 1.0); }`
    });
    const mesh = new THREE.Mesh(mergeGeos(gs), m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; scene.add(mesh); return mesh;
  })();

  /* ---------- night show: sweeping searchlights above the roof (one draw call, animated on the GPU) ---------- */
  const searchU = { uNight: { value: 0 }, uTime: { value: 0 } };
  let searchOn = true;
  const searchMesh = (() => {
    const NB = 8, L = 340, base = new THREE.CylinderGeometry(16, 0.9, L, 18, 8, true), bp = base.attributes.position, bn = base.attributes.normal;
    const P = [], N = [], A = [], ix = [], bi = base.index.array;
    for (let b = 0; b < NB; b++) {
      const sm = SB[Math.floor((b + 0.5) / NB * SB.length)], r = ST.outD - 3;
      const ox = sm.cx + sm.nx * r, oz = sm.cz + sm.nz * r, ph = b / NB * 6.2831 + (b % 2) * 1.7;
      for (let i = 0; i < bp.count; i++) { P.push(bp.getX(i), bp.getY(i) + L / 2, bp.getZ(i)); N.push(bn.getX(i), bn.getY(i), bn.getZ(i)); A.push(ox, oz, ph, (bp.getY(i) + L / 2) / L); }
      const o = b * bp.count; for (let i = 0; i < bi.length; i++) ix.push(bi[i] + o);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(ix);
    const m = new THREE.ShaderMaterial({
      uniforms: searchU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute vec4 aB; uniform float uTime; varying float vT, vF; varying vec3 vWP;
        void main(){
          float ph = aB.z, sw = ph + uTime*0.16 + sin(uTime*0.37 + ph*2.0)*0.9, tilt = 0.34 + 0.2*sin(uTime*0.23 + ph*3.1);
          vec3 Y = normalize(vec3(cos(sw)*sin(tilt), cos(tilt), sin(sw)*sin(tilt)));
          vec3 X = normalize(cross(Y, vec3(0.0, 0.0, 1.0))), Z = cross(X, Y);
          vec3 w = vec3(aB.x, ${(ST.outY + 0.6).toFixed(2)}, aB.y) + X*position.x + Y*position.y + Z*position.z;
          vec3 n = normalize(X*normal.x + Y*normal.y + Z*normal.z);
          vT = aB.w; vWP = w; vF = abs(dot(n, normalize(cameraPosition - w)));
          gl_Position = projectionMatrix*viewMatrix*vec4(w, 1.0); }`,
      fragmentShader: `uniform float uNight; varying float vT, vF; varying vec3 vWP;
        void main(){ float t = clamp(vT, 0.0, 1.0), f = clamp(vF, 0.0, 1.0);
          float a = uNight * 0.05 * f*f * (1.0 - t)*(1.0 - t) * smoothstep(0.0, 0.02, t) * smoothstep(10.0, 60.0, length(cameraPosition - vWP));
          gl_FragColor = vec4(vec3(0.75, 0.85, 1.0) * max(a, 0.0), 1.0); }`
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; mesh.visible = false; scene.add(mesh); return mesh;
  })();

  /* ---------- outside: skyline ring + trees ---------- */
  const skylineU = { uSil: { value: lin(0x8aa0b8) }, uWin: { value: 0 }, uHaze: { value: lin(0xdbe6ef) } };
  {
    const t = ctex(2048, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h); let x = 0;
      while (x < w) {
        const bw = 30 + Math.random() * 90, bh = 30 + Math.random() * Math.random() * 200;
        g.fillStyle = 'rgba(255,0,0,1)'; g.fillRect(x, h - bh, bw, bh);
        if (Math.random() < 0.25) g.fillRect(x + bw * 0.4, h - bh - 18, 3, 18);
        g.fillStyle = 'rgba(255,255,0,1)';
        for (let yy = h - bh + 6; yy < h - 6; yy += 7) for (let xx = x + 4; xx < x + bw - 4; xx += 6) if (Math.random() < 0.35) g.fillRect(xx, yy, 3, 3);
        x += bw + Math.random() * 14;
      }
    }, 3, 1, false);
    t.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.ShaderMaterial({
      uniforms: Object.assign({ map: { value: t } }, skylineU), transparent: true, depthWrite: false, side: THREE.BackSide,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * vec2(3.0, 1.0); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D map; uniform vec3 uSil, uHaze; uniform float uWin; varying vec2 vUv;
        void main(){ vec4 t = texture2D(map, vUv); if (t.r < 0.5) discard;
          vec3 c = mix(uHaze, uSil, 0.35 + 0.65 * vUv.y) + vec3(1.0, 0.78, 0.45) * t.g * step(0.5, t.g) * uWin * 1.6;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`
    });
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(760, 760, 90, 64, 1, true), m); cyl.position.y = 44; cyl.renderOrder = -5; scene.add(cyl);
    // trees around the plaza
    const tg = new THREE.IcosahedronGeometry(1, 0); tg.scale(3.2, 4.2, 3.2); tg.translate(0, 6, 0);
    const tk = new THREE.CylinderGeometry(0.3, 0.4, 3, 5); tk.translate(0, 1.5, 0);
    const N = 170, crowns = new THREE.InstancedMesh(tg, new THREE.MeshLambertMaterial({ color: 0xffffff }), N), trunks = new THREE.InstancedMesh(tk, new THREE.MeshLambertMaterial({ color: 0x5a4330 }), N);
    const d = new THREE.Object3D(), c = new THREE.Color(), SL = loopSamples(B.Ls, 40, 40);
    for (let i = 0; i < N; i++) {
      const s = SL[(Math.random() * SL.length) | 0], D = i < 110 ? rnd(108, 118) : rnd(140, 200);
      d.position.set(s.cx + s.nx * D + rnd(-3, 3), 0, s.cz + s.nz * D + rnd(-3, 3)); const k = rnd(0.8, 1.35); d.scale.set(k, k * rnd(0.85, 1.2), k); d.rotation.y = rnd(0, 6); d.updateMatrix();
      crowns.setMatrixAt(i, d.matrix); trunks.setMatrixAt(i, d.matrix); c.setHSL(rnd(0.24, 0.32), rnd(0.35, 0.5), rnd(0.2, 0.3)); crowns.setColorAt(i, c);
    }
    crowns.castShadow = false; scene.add(crowns); scene.add(trunks);
  }

  /* ---------- crowd ---------- */
  const crowdU = { uTime: { value: 0 }, uExcite: { value: 0.2 }, uWave: { value: 0 }, uNight: { value: 0 } };
  let crowdMesh = null, crowdMax = 0;
  {
    // low-poly fan: torso, head (+hair cap), two arms; only faces that can be seen from the field
    const pos = [], nor = [], part = [];
    const quad = (a, b, c, d, n, p) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); for (let i = 0; i < 6; i++) { nor.push(...n); part.push(p); } };
    const box = (w, h, dd, x, y, z, p, top = p) => {
      const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - dd / 2, z1 = z + dd / 2;
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], p);      // front
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], top);    // top
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], p);      // right
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], p);     // left
    };
    box(0.44, 0.6, 0.3, 0, 0.42, 0, 0);
    box(0.1, 0.46, 0.11, 0.27, 0.46, 0.02, 1); box(0.1, 0.46, 0.11, -0.27, 0.46, 0.02, 1);
    box(0.22, 0.25, 0.23, 0, 0.86, 0, 2, 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
    const seats = [];
    STAND.rows.forEach(r => {
      const D = r.D + 0.45, h = r.h; let acc = 0, step = 0.62;
      for (let i = 0; i < SB.length; i++) {
        const a = SB[i], b = SB[(i + 1) % SB.length];
        const ax = a.cx + a.nx * D, az = a.cz + a.nz * D, bx = b.cx + b.nx * D, bz = b.cz + b.nz * D, len = Math.hypot(bx - ax, bz - az);
        for (let t = (step - (acc % step)) % step; t < len; t += step) {
          const p = acc + t; if (p % 14 < 1.3 || Math.random() > 0.9) continue;
          const f = t / len, nx = a.nx + (b.nx - a.nx) * f, nz = a.nz + (b.nz - a.nz) * f;
          seats.push([ax + (bx - ax) * f, h, az + (bz - az) * f, Math.atan2(-nx, -nz), r, Math.floor(p / 14)]);
        }
        acc += len;
      }
    });
    for (let i = seats.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; const t = seats[i]; seats[i] = seats[j]; seats[j] = t; }   // shuffled so a prefix is an even thinning
    const N = seats.length; crowdMax = N;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, crowdU);
      sh.vertexShader = 'attribute vec2 aData;\nattribute float aPart;\nuniform float uTime;\nuniform float uExcite;\nuniform float uWave;\nuniform float uNight;\n' + sh.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>
          float kk = fract(aData.x*7.13);
          vec3 skin = mix(vec3(0.86,0.62,0.48), vec3(0.24,0.14,0.09), kk*kk);
          vec3 hair = mix(vec3(0.05,0.04,0.03), vec3(0.45,0.32,0.18), step(0.7, fract(aData.x*3.7)));
          vColor.xyz = mix(vColor.xyz, skin, step(1.5, aPart) * step(aPart, 2.5));
          vColor.xyz = mix(vColor.xyz, hair, step(2.5, aPart));
          vColor.xyz *= 1.0 - uNight * 0.08;`)
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position);
          float ph = aData.x*6.2831;
          float ex = uExcite*(0.55+0.45*sin(uTime*0.9+ph*3.0));
          float hop = ex*max(0.0, sin(uTime*(6.0+aData.x*4.0)+ph));
          float wv = uWave*smoothstep(0.6, 1.0, sin(aData.y*2.0-uTime*2.2));
          float stand = smoothstep(0.4, 0.8, uExcite+wv);
          float isArm = step(0.5, aPart)*step(aPart, 1.5);
          transformed.y += stand*0.3 + hop*0.18 + wv*0.16;
          float lift = isArm*max(ex*max(0.0, sin(uTime*5.0+ph)), wv);
          transformed.y += lift*0.5*step(0.45, position.y);
          transformed.y += isArm*lift*0.25;
          transformed.x += sin(uTime*0.7+ph)*0.02*(1.0+ex);`);
    };
    const im = new THREE.InstancedMesh(geo, mat, N);
    const aData = new Float32Array(N * 2), d = new THREE.Object3D(), col = new THREE.Color();
    // calm, broadcast-friendly palette: home blue/white sections, away red sections, neutrals everywhere
    const home = [0x1d4690, 0x2a5aa8, 0xc9d0da, 0x14326a], away = [0xa82a32, 0xc4c7cc, 0x7c1f28], neutral = [0x24272d, 0x3f444c, 0x6b7078, 0x9a9384, 0x33404f, 0x4d3e31, 0x56634a, 0xb5ae9f, 0x17191d, 0x2d3440];
    for (let i = 0; i < N; i++) {
      const s = seats[i], r = s[4], sec = s[5] % 9;
      d.position.set(s[0], s[1], s[2]); d.rotation.set(0, s[3] + rnd(-0.15, 0.15), 0); const k = 0.9 + Math.random() * 0.18; d.scale.set(k, k, k); d.updateMatrix(); im.setMatrixAt(i, d.matrix);
      const pal = sec < 3 ? home : sec < 5 ? away : neutral, pick = Math.random() < (pal === neutral ? 1 : 0.62) ? pal : neutral;
      col.setHex(pick[(Math.random() * pick.length) | 0]);
      const shade = (r.D + 0.45 < STAND.roofIn ? 1.0 : 0.8 - 0.22 * (r.D - STAND.roofIn) / 19) * (r.tier === 0 && r.i === 13 ? 0.8 : 1);
      col.multiplyScalar((0.62 + Math.random() * 0.2) * shade); im.setColorAt(i, col);
      aData[i * 2] = Math.random(); aData[i * 2 + 1] = Math.atan2(s[2], s[0]);
    }
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(aData, 2));
    im.frustumCulled = false; scene.add(im); crowdMesh = im;
    World_crowdCount = N;
  }
  /* ---------- camera flashes in the crowd ---------- */
  const flashU = { uTime: { value: 0 }, uRate: { value: 0.15 }, uScale: { value: 400 }, uNight: { value: 0 } };
  let flashPts = null;
  {
    const N = 1000, pos = new Float32Array(N * 3), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = STAND.rows[(Math.random() * STAND.rows.length) | 0], D = r.D + 0.6, sm = SB[(Math.random() * SB.length) | 0];
      pos[i * 3] = sm.cx + sm.nx * D; pos[i * 3 + 1] = r.h + 1.1; pos[i * 3 + 2] = sm.cz + sm.nz * D; ph[i] = Math.random();
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: flashU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aPh; uniform float uTime, uRate, uScale; varying float vA;
        void main(){ float c = fract(uTime*(0.35+aPh*0.5) + aPh*17.0); float w = uRate*0.12; vA = step(1.0-w, c) * (1.0-(c-(1.0-w))/(w+1e-4));
          vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = vA>0.0 ? clamp(1.2*uScale/(-mv.z), 2.0, 30.0) : 0.0; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform float uNight; varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.0,r); a+=smoothstep(0.05,0.0,abs(d.x))*smoothstep(0.5,0.0,abs(d.y))*0.6+smoothstep(0.05,0.0,abs(d.y))*smoothstep(0.5,0.0,abs(d.x))*0.6; gl_FragColor=vec4(vec3(1.0,0.97,0.92)*a*vA*(1.3+uNight*3.2), 1.0); }`
    });
    flashPts = new THREE.Points(g, m); flashPts.frustumCulled = false; flashPts.renderOrder = 5; scene.add(flashPts);
  }
  /* ---------- phone lights twinkling in the stands at night (one Points draw call) ---------- */
  const phoneU = { uTime: { value: 0 }, uScale: { value: 400 }, uNight: { value: 0 }, uWave: { value: 0 } };
  let phonePts = null;
  {
    const N = 900, pos = new Float32Array(N * 3), ph = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const r = STAND.rows[(Math.random() * STAND.rows.length) | 0], D = r.D + 0.5, sm = SB[(Math.random() * SB.length) | 0];
      pos[i * 3] = sm.cx + sm.nx * D; pos[i * 3 + 1] = r.h + 1.35; pos[i * 3 + 2] = sm.cz + sm.nz * D; ph[i * 2] = Math.random(); ph[i * 2 + 1] = Math.atan2(pos[i * 3 + 2], pos[i * 3]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 2));
    const m = new THREE.ShaderMaterial({
      uniforms: phoneU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec2 aPh; uniform float uTime, uScale, uNight, uWave; varying float vA; varying vec3 vC;
        void main(){ vec3 p = position; p.x += sin(uTime*1.3 + aPh.x*40.0)*0.25; p.y += sin(uTime*1.7 + aPh.x*23.0)*0.12;
          float on = step(0.45 - uWave*0.4, fract(aPh.x*13.7 + floor(uTime*0.05 + aPh.x)*0.37));
          float wv = uWave*smoothstep(0.6, 1.0, sin(aPh.y*2.0 - uTime*2.2));
          vA = uNight * on * (0.55 + 0.45*sin(uTime*(1.5 + aPh.x*3.0) + aPh.x*60.0)) + wv*uNight;
          vC = mix(vec3(1.0, 0.93, 0.8), vec3(0.75, 0.88, 1.0), step(0.6, aPh.x));
          vec4 mv = modelViewMatrix*vec4(p, 1.0); gl_PointSize = vA > 0.01 ? clamp(0.5*uScale/(-mv.z), 1.5, 24.0) : 0.0; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d)*2.0; float a = exp(-r*r*5.0) + exp(-r*r*40.0); gl_FragColor = vec4(vC*a*vA*1.4, 1.0); }`
    });
    phonePts = new THREE.Points(g, m); phonePts.frustumCulled = false; phonePts.renderOrder = 5; phonePts.visible = false; scene.add(phonePts);
  }
  /* ---------- fireworks over the roof (pooled, additive, only simulated while alive) ---------- */
  const fwU = { uScale: { value: 400 } };
  const fireworks = (() => {
    const N = 1200, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), c = new Float32Array(N * 3), a = new Float32Array(N), v = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N);
    for (let i = 0; i < N; i++) p[i * 3 + 1] = -200;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aA', new THREE.BufferAttribute(a, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: fwU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true, fog: false,
      vertexShader: `attribute float aA; uniform float uScale; varying float vA; varying vec3 vC; void main(){ vA = aA; vC = color; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = aA > 0.003 ? clamp(0.9*uScale/(-mv.z), 1.5, 20.0) : 0.0; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d)*2.0; float k = exp(-r*r*4.0); gl_FragColor = vec4((vC + vec3(0.5)*exp(-r*r*30.0))*k*vA*2.2, 1.0); }`
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 6; pts.visible = false; scene.add(pts);
    const PAL = [0xffd34d, 0xff4d6d, 0x4dc3ff, 0x8dff6b, 0xffffff, 0xc77dff, 0xff8a3d].map(h => new THREE.Color(h).convertSRGBToLinear());
    let head = 0, alive = 0, queue = [];
    function burst(x, y, z, n = 140) {
      const col = PAL[(Math.random() * PAL.length) | 0], col2 = PAL[(Math.random() * PAL.length) | 0], sp = rnd(13, 19);
      for (let k = 0; k < n; k++) {
        const i = head; head = (head + 1) % N;
        const u = Math.random() * 2 - 1, th = Math.random() * 6.2831, q = Math.sqrt(1 - u * u), s2 = sp * (0.85 + Math.random() * 0.15);
        p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; v[i * 3] = q * Math.cos(th) * s2; v[i * 3 + 1] = u * s2 + 2; v[i * 3 + 2] = q * Math.sin(th) * s2;
        life[i] = max[i] = rnd(1.4, 2.2); const cc = k % 3 ? col : col2; c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b;
      }
      alive = 3; pts.visible = true;
    }
    return {
      launch(count = 3, cx, cz) {
        for (let k = 0; k < count; k++) {
          const sm = SB[(Math.random() * SB.length) | 0], r = rnd(20, 60);
          const x = cx != null ? cx + rnd(-25, 25) : sm.cx + sm.nx * r, z = cz != null ? cz + rnd(-25, 25) : sm.cz + sm.nz * r;
          queue.push([k * rnd(0.25, 0.5), x, rnd(48, 70), z]);
        }
      },
      update(dt) {
        if (queue.length) { for (let k = queue.length - 1; k >= 0; k--) { const q = queue[k]; q[0] -= dt; if (q[0] <= 0) { burst(q[1], q[2], q[3]); queue.splice(k, 1); } } }
        if (alive <= 0) return; alive -= dt; let any = false;
        const dr = Math.exp(-1.6 * dt);
        for (let i = 0; i < N; i++) {
          if (life[i] <= 0) continue; any = true; life[i] -= dt;
          v[i * 3] *= dr; v[i * 3 + 1] = v[i * 3 + 1] * dr - 5.5 * dt; v[i * 3 + 2] *= dr;
          p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
          const k = Math.max(0, life[i] / max[i]); a[i] = k * k * (0.75 + 0.25 * Math.sin(life[i] * 40 + i));
          if (life[i] <= 0) { a[i] = 0; p[i * 3 + 1] = -200; }
        }
        g.attributes.position.needsUpdate = true; g.attributes.aA.needsUpdate = true; g.attributes.color.needsUpdate = true;
        if (!any && !queue.length) { alive = 0; pts.visible = false; }
        else alive = Math.max(alive, 0.5);
      }
    };
  })();
  /* ---------- flag wavers in the crowd ---------- */
  const wavU = { uTime: { value: 0 } };
  let flagMesh = null;
  {
    const N = 240;
    const tex = ctex(512, 64, (g, w, h) => {
      const F = [['#1d4ed8', '#fff', '#1d4ed8'], ['#d62828', '#fff', '#d62828'], ['#111', '#d62828', '#ffd34d'], ['#1d4ed8', '#ffd34d', '#1d4ed8'], ['#fff', '#d62828', '#fff'], ['#0891b2', '#fff', '#0891b2'], ['#0b2a66', '#ffd34d', '#0b2a66'], ['#d62828', '#16a34a', '#d62828']];
      F.forEach((f, i) => { const x = i * w / 8; f.forEach((c, k) => { g.fillStyle = c; if (i % 2) g.fillRect(x + k * w / 24, 0, w / 24, h); else g.fillRect(x, k * h / 3, w / 8, h / 3); }); });
    }, 1, 1);
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const fg = new THREE.PlaneGeometry(1.2, 0.8, 6, 1); fg.translate(0.6, 1.9, 0);
    const m = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    m.onBeforeCompile = sh => {
      sh.uniforms.uTime = wavU.uTime;
      sh.vertexShader = 'attribute float aF;\nuniform float uTime;\n' + sh.vertexShader
        .replace('#include <begin_vertex>', `vec3 transformed = vec3(position); float k=max(0.0,position.x)/1.2; transformed.z += sin(uTime*6.0 + position.x*4.0 + aF*31.0)*0.18*k; transformed.y += sin(uTime*2.0+aF*9.0)*0.15;`)
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_UV\n vUv = vec2((floor(aF*8.0)+uv.x)/8.0, uv.y);\n#endif`);
    };
    const im = new THREE.InstancedMesh(fg, m, N), d = new THREE.Object3D(), aF = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = STAND.rows[2 + Math.floor(Math.random() * (STAND.rows.length - 3))], D = r.D + 0.45, sm = SB[(Math.random() * SB.length) | 0];
      d.position.set(sm.cx + sm.nx * D, r.h, sm.cz + sm.nz * D); d.rotation.set(0, Math.atan2(-sm.nx, -sm.nz) + Math.PI / 2 + (Math.random() - 0.5), 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); aF[i] = Math.random();
    }
    fg.setAttribute('aF', new THREE.InstancedBufferAttribute(aF, 1));
    im.frustumCulled = false; scene.add(im); flagMesh = im;
  }

  paintLine(0, 0, 0, 0, 0);       // (keeps the paint buffer non-empty)
  flushPaint();
  mergeStatics();

  /* ---------- particles: confetti, sand puffs, soft dust ---------- */
  const pScale = () => (window.G && G.timeScale > 0 && G.timeScale < 1 ? G.timeScale : 1);
  const conf = (() => {
    const N = 1400, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), c = new Float32Array(N * 3), v = new Float32Array(N * 3);
    const cols = [0xffd34d, 0xff4d6d, 0x4dd4ff, 0x7dff6b, 0xffffff, 0xc77dff].map(h => new THREE.Color(h));
    for (let i = 0; i < N; i++) { const k = cols[i % cols.length]; c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; p[i * 3 + 1] = -100; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.13, vertexColors: true })); m.frustumCulled = false; scene.add(m);
    let on = false;
    return {
      burst(x, y, z, spread = 6) { on = true; for (let i = 0; i < N; i++) { p[i * 3] = x + rnd(-spread, spread); p[i * 3 + 1] = y + rnd(0, 8); p[i * 3 + 2] = z + rnd(-spread, spread); v[i * 3] = rnd(-0.5, 0.5); v[i * 3 + 1] = rnd(-1.6, -0.6); v[i * 3 + 2] = rnd(-0.5, 0.5); } },
      stop() { on = false; for (let i = 0; i < N; i++) p[i * 3 + 1] = -100; g.attributes.position.needsUpdate = true; },
      update(dt, t) { if (!on) return; for (let i = 0; i < N; i++) { p[i * 3] += (v[i * 3] + Math.sin(t * 3 + i) * 0.4) * dt; p[i * 3 + 1] = Math.max(0.02, p[i * 3 + 1] + v[i * 3 + 1] * dt); p[i * 3 + 2] += (v[i * 3 + 2] + Math.cos(t * 2.5 + i) * 0.4) * dt; } g.attributes.position.needsUpdate = true; }
    };
  })();
  /* soft particle pool (dust clouds + grains), one draw call */
  const dustU = { uScale: { value: 400 } };
  const dustP = (() => {
    const N = 360, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), c = new Float32Array(N * 3), a = new Float32Array(N * 2), v = new Float32Array(N * 3), life = new Float32Array(N), max = new Float32Array(N), sz = new Float32Array(N);
    for (let i = 0; i < N; i++) p[i * 3 + 1] = -100;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aLS', new THREE.BufferAttribute(a, 2));
    const m = new THREE.ShaderMaterial({
      uniforms: dustU, transparent: true, depthWrite: false, vertexColors: true,
      vertexShader: `attribute vec2 aLS; uniform float uScale; varying float vA; varying vec3 vC;
        void main(){ vC = color; vA = aLS.x; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = clamp(aLS.y*uScale/(-mv.z), 0.0, 180.0); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d)*2.0; float a = smoothstep(1.0, 0.2, r) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vC, a);
        #include <encodings_fragment>
      }`
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);
    let head = 0, live = 0; const col = new THREE.Color();
    function emit(x, y, z, vx, vy, vz, l, s, hex) {
      const i = head; head = (head + 1) % N; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; v[i * 3] = vx; v[i * 3 + 1] = vy; v[i * 3 + 2] = vz; life[i] = max[i] = l; sz[i] = s;
      col.setHex(hex).convertSRGBToLinear(); c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; live = Math.max(live, 3);
    }
    return {
      emit,
      update(dt) {
        if (live <= 0) return; live -= dt; let any = false;
        for (let i = 0; i < N; i++) {
          if (life[i] <= 0) continue; any = true; life[i] -= dt; const k = Math.max(0, life[i] / max[i]);
          const drag = sz[i] > 0.25 ? 2.2 : 0.2; v[i * 3] *= 1 - drag * dt; v[i * 3 + 2] *= 1 - drag * dt;
          v[i * 3 + 1] = sz[i] > 0.25 ? v[i * 3 + 1] * (1 - 2 * dt) + 0.25 * dt : v[i * 3 + 1] - 9.8 * dt;
          p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] = Math.max(0.02, p[i * 3 + 1] + v[i * 3 + 1] * dt); p[i * 3 + 2] += v[i * 3 + 2] * dt;
          a[i * 2] = (sz[i] > 0.25 ? 0.45 * k * Math.min(1, (1 - k) * 8) : k * 0.95); a[i * 2 + 1] = sz[i] * (sz[i] > 0.25 ? 1 + (1 - k) * 2.2 : 1);
          if (life[i] <= 0) { p[i * 3 + 1] = -100; a[i * 2] = 0; }
        }
        g.attributes.position.needsUpdate = true; g.attributes.aLS.needsUpdate = true; g.attributes.color.needsUpdate = true;
        if (!any) live = 0;
      }
    };
  })();
  function dust(x, y, z, n = 10, hex = 0xd8c09a, power = 1) {
    for (let i = 0; i < n; i++) dustP.emit(x + rnd(-0.2, 0.2), y + rnd(0.05, 0.3), z + rnd(-0.2, 0.2), rnd(-1.2, 1.6) * power, rnd(0.3, 1.2) * power, rnd(-1.2, 1.2) * power, rnd(0.9, 1.6), rnd(0.45, 0.9), hex);
  }
  const puff = {
    burst(x, y, z, col = 0xe0c28f) {
      for (let i = 0; i < 26; i++) dustP.emit(x, y + 0.05, z, rnd(-1.5, 2.5), rnd(0.8, 3.2), rnd(-1.5, 1.5), rnd(0.6, 1.1), rnd(0.05, 0.09), col);
      dust(x, y, z, 8, col, 0.8);
    },
    update() { }
  };
  /* motion trails (ribbons) for implements: World.trail(obj, color) -> { stop() } */
  const trails = (() => {
    const POOL = 4, NP = 22, list = [];
    for (let k = 0; k < POOL; k++) {
      const g = new THREE.BufferGeometry(), p = new Float32Array(NP * 2 * 3), a = new Float32Array(NP * 2), idx = [];
      for (let i = 0; i < NP - 1; i++) { const A = i * 2; idx.push(A, A + 1, A + 2, A + 1, A + 3, A + 2); }
      for (let i = 0; i < NP * 2; i++) a[i] = 1 - Math.floor(i / 2) / (NP - 1);
      g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aA', new THREE.BufferAttribute(a, 1)); g.setIndex(idx);
      const m = new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color() }, uOp: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 uCol; uniform float uOp; varying float vA; void main(){ gl_FragColor = vec4(uCol * vA * vA * uOp, 1.0); }' });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
      list.push({ mesh, g, p, obj: null, hist: [], fade: 0, on: false, w: 0.06 });
    }
    const wp = new THREE.Vector3(), side = new THREE.Vector3(), tan = new THREE.Vector3(), view = new THREE.Vector3();
    return {
      add(obj, color = 0xffffff, width = 0.06) {
        const t = list.find(x => !x.on && x.fade <= 0) || list.find(x => !x.on) || list[0];
        t.obj = obj; t.on = true; t.fade = 1; t.w = width; t.hist.length = 0; t.mesh.material.uniforms.uCol.value.setHex(color).convertSRGBToLinear(); t.mesh.visible = true;
        return { stop() { t.on = false; } };
      },
      update(dt) {
        list.forEach(t => {
          if (!t.mesh.visible) return;
          if (t.on && (!t.obj || !t.obj.parent)) t.on = false;
          if (t.on) { t.obj.getWorldPosition(wp); const h = t.hist; if (!h.length || h[0].distanceToSquared(wp) > 0.0025) { const v = h.length >= NP ? h.pop() : new THREE.Vector3(); h.unshift(v.copy(wp)); } }
          else { t.fade -= dt * 2.5; if (t.fade <= 0) { t.mesh.visible = false; return; } }
          t.mesh.material.uniforms.uOp.value = Math.max(0, t.fade) * 1.4;
          const h = t.hist, P = t.p; if (h.length < 2) return;
          for (let i = 0; i < NP; i++) {
            const q = h[Math.min(i, h.length - 1)], q2 = h[Math.min(i + 1, h.length - 1)], q0 = h[Math.min(Math.max(0, i - 1), h.length - 1)];
            tan.copy(q0).sub(q2); view.copy(camera.position).sub(q); side.crossVectors(tan, view); const L = side.length(); if (L > 1e-6) side.multiplyScalar(t.w * (1 - i / NP) / L); else side.set(0, t.w, 0);
            P[i * 6] = q.x + side.x; P[i * 6 + 1] = q.y + side.y; P[i * 6 + 2] = q.z + side.z; P[i * 6 + 3] = q.x - side.x; P[i * 6 + 4] = q.y - side.y; P[i * 6 + 5] = q.z - side.z;
          }
          t.g.attributes.position.needsUpdate = true;
        });
      }
    };
  })();

  /* ---------- camera rig: critically-damped springs, framing, handheld drift, shake ---------- */
  const rig = { pos: V(30, 14, 20), look: V(0, 1, 40), cpos: V(30, 14, 20), clook: V(0, 1, 40), vpos: V(), vlook: V(), k: 3, fov: 48, lock: false, roll: 0, tight: 0.22, hand: 1 };
  const _d = V();
  /* pull play cameras a little closer to their subject (only mid-distance shots; wide/aerial/long-lens untouched) */
  function frame(pos, look) {
    _d.copy(pos).sub(look); const d = _d.length();
    if (d < 5 || d > 40) return pos;
    const pull = Math.min(rig.tight * (d - 4), 3.2) * (1 - Math.max(0, (d - 28) / 12));
    return pos.addScaledVector(_d, -pull / d);
  }
  function camTo(pos, look, k = 3, fov) { if (rig.lock) return; rig.pos.copy(pos); rig.look.copy(look); frame(rig.pos, rig.look); rig.k = k; if (fov) rig.fov = fov; }
  function camSnap() { rig.cpos.copy(rig.pos); rig.clook.copy(rig.look); rig.vpos.set(0, 0, 0); rig.vlook.set(0, 0, 0); camera.fov = rig.fov; camera.updateProjectionMatrix(); }
  /* hard cut used by the cinematic director / replays */
  function setCam(pos, look, fov) { rig.pos.copy(pos); rig.look.copy(look); rig.cpos.copy(pos); rig.clook.copy(look); rig.vpos.set(0, 0, 0); rig.vlook.set(0, 0, 0); if (fov) { rig.fov = fov; camera.fov = fov; camera.updateProjectionMatrix(); } }
  function spring(x, v, target, omega, dt) {
    const ex = Math.exp(-omega * dt);
    ['x', 'y', 'z'].forEach(c => { const x0 = x[c] - target[c], tmp = (v[c] + omega * x0) * dt; v[c] = (v[c] - omega * tmp) * ex; x[c] = target[c] + (x0 + tmp) * ex; });
  }
  const shakeS = { a: 0, t: 0, dur: 0.3 };
  const reduced = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function shake(amount = 0.3, secs = 0.35) { const k = reduced.matches ? 0.3 : 1; shakeS.a = Math.max(shakeS.a * Math.max(0, 1 - shakeS.t / shakeS.dur), amount * k); shakeS.t = 0; shakeS.dur = Math.max(0.08, secs); }

  const crowd = { target: 0.2, waveT: 0 };
  let hype = 0;
  let lastFw = -99;
  function excite(v, hold = 0) { crowd.target = Math.max(crowd.target, v); crowdU.uExcite.value = Math.max(crowdU.uExcite.value, v * 0.8); if (v > 0.75) hype = Math.max(hype, (v - 0.6) * 2.5); if (v >= 0.95 && night.v > 0.5 && t - lastFw > 6) { lastFw = t; fireworks.launch(4); } }
  function launchFireworks(n = 4, x, z) { lastFw = t; fireworks.launch(n, x, z); }
  function mexicanWave(sec = 10) { crowd.waveT = sec; }

  /* ---------- post (set up by gfx.js) ---------- */
  const post = { composer: null, bloom: null, grade: null, renderPass: null };
  function resize() {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (post.composer) { const sz = renderer.getDrawingBufferSize(new THREE.Vector2()); post.composer.setSize(innerWidth, innerHeight); post.bloom && post.bloom.setSize(sz.x / 2, sz.y / 2); }
  }
  window.addEventListener('resize', resize);

  const photoCam = new THREE.PerspectiveCamera(16, 16 / 9, 0.1, 400);
  function snapPhoto(canvas2d, x) {
    const src = renderer.domElement, sw = src.width, sh = src.height, ar = canvas2d.width / canvas2d.height;
    photoCam.aspect = sw / sh; photoCam.updateProjectionMatrix();
    photoCam.position.set(x, 2.6, TR.R1 - 16); photoCam.lookAt(x, 0.9, TR.laneZ(3.5));
    if (post.composer) { post.renderPass.camera = photoCam; post.composer.render(); post.renderPass.camera = camera; }
    else renderer.render(scene, photoCam);
    let cw = sw, ch = sw / ar; if (ch > sh) { ch = sh; cw = sh * ar; }
    canvas2d.getContext('2d').drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, canvas2d.width, canvas2d.height);
    render();
  }
  function warm() { try { renderer.compile(scene, camera); } catch (e) { } }
  let flashV = 0;
  function whiteFlash(v = 0.6) { flashV = Math.max(flashV, v); }

  /* ---------- atmosphere application (values interpolated by gfx.js) ---------- */
  const shadowFocus = V(), lightSpace = new THREE.Matrix4(), _q = V(), _r = V(), _u = V();
  let shadowExt = 30, sunDirNow = SUN.clone(), fillDirNow = FILLD.clone();
  let venueDim = 0;     // open kart venues: 0..1 how much the night key/hemi light is dimmed (no stadium floodlights there)
  function applyAtmos(P) {
    skyU.uTop.value.copy(P.skyTop); skyU.uMid.value.copy(P.skyMid); skyU.uHor.value.copy(P.skyHor);
    skyU.uSunDir.value.copy(P.sunDir); skyU.uSunCol.value.copy(P.sunCol).multiplyScalar(0.35); skyU.uSunDisc.value = P.sunDisc;
    skyU.uCloud.value = P.cloud; skyU.uCloudCol.value.copy(P.cloudCol); skyU.uStars.value = P.stars;
    sunDirNow.copy(P.keyDir).normalize(); fillDirNow.copy(P.fillDir).normalize();
    sun.color.copy(P.sunCol); sun.intensity = P.sunInt; fill.color.copy(P.fillCol); fill.intensity = P.fillInt;
    hemi.color.copy(P.hemiSky); hemi.groundColor.copy(P.hemiGnd); hemi.intensity = P.hemiInt;
    if (venueDim) { const k = (P.night || 0) * venueDim; sun.intensity *= 1 - k * 0.8; fill.intensity *= 1 - k * 0.5; hemi.intensity *= 1 - k * 0.45; }
    scene.fog.color.copy(P.fog); scene.fog.near = P.fogNear; scene.fog.far = P.fogFar;
    groundU.uGrass.value.copy(P.grass); groundU.uApron.value.copy(P.apron);
    skylineU.uSil.value.copy(P.skyline); skylineU.uHaze.value.copy(P.fog); skylineU.uWin.value = P.night;
    renderer.toneMappingExposure = P.exposure; if (post.grade) post.grade.uniforms.exposure.value = P.exposure;
    if (post.bloom) { post.bloom.strength = P.bloom; post.bloom.threshold = P.bloomThr; }
    const nv = P.night; night.v = nv;
    lampMat.color.copy(lampOff).lerp(lampOn, Math.min(1, nv * 1.2));
    glowU.uNight.value = nv; coneU.uNight.value = nv; cones.visible = nv > 0.02;
    haloMat.opacity = nv * 0.85; haloSprites.forEach(s => s.visible = nv > 0.02);
    crowdU.uNight.value = nv; flashU.uNight.value = nv;
    emissives.forEach(([m, d, n]) => m.emissiveIntensity = d + (n - d) * nv);
    dims.forEach(dm => { dm[2] = dm[2] || dm[0].color.clone(); dm[0].color.copy(dm[2]).multiplyScalar(1 - (1 - dm[1]) * nv); });
    groundU.uNight.value = nv; searchU.uNight.value = nv; phoneU.uNight.value = nv; searchMesh.visible = nv > 0.05 && searchOn; phonePts.visible = nv > 0.05;
    ledU.uBright.value = 1.15 + nv * 0.2;
    scrMat.color.setScalar(1.2 + nv * 0.5);
  }

  let t = 0;
  const _sp = V(), _sl = V(), _lead = V();
  function update(dt) {
    t += dt;
    // camera springs (cinematics/replays set the camera directly through setCam)
    const omega = Math.max(0.8, rig.k * 1.9);
    spring(rig.cpos, rig.vpos, rig.pos, omega, dt);
    spring(rig.clook, rig.vlook, rig.look, omega * 1.15, dt);
    _lead.copy(rig.vlook).multiplyScalar(rig.lock ? 0 : 0.12); if (_lead.lengthSq() > 4) _lead.setLength(2);
    _sp.copy(rig.cpos); _sl.copy(rig.clook).add(_lead);
    // handheld drift (broadcast feel) + impact shake
    const hd = rig.hand * 0.035;
    _sp.x += Math.sin(t * 0.71) * hd; _sp.y += Math.sin(t * 0.93 + 1.3) * hd * 0.6; _sp.z += Math.cos(t * 0.63) * hd;
    let roll = rig.roll;
    if (shakeS.a > 0) {
      shakeS.t += dt; const k = Math.max(0, 1 - shakeS.t / shakeS.dur), a = shakeS.a * k * k;
      _sp.x += (Math.sin(t * 61.3) + Math.sin(t * 37.1) * 0.5) * a * 0.12; _sp.y += (Math.sin(t * 53.7 + 1) + Math.sin(t * 29.3) * 0.5) * a * 0.12; _sp.z += Math.sin(t * 47.9 + 2) * a * 0.1;
      _sl.y += Math.sin(t * 43.1) * a * 0.05; roll += Math.sin(t * 39.7) * a * 0.02;
      if (k <= 0) shakeS.a = 0;
    }
    camera.position.copy(_sp); camera.lookAt(_sl);
    if (roll) camera.rotateZ(roll);
    const asp = camera.aspect, fovT = asp < 1.25 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(rig.fov) / 2) * Math.min(1.7, 1.25 / asp))) : rig.fov;
    if (Math.abs(camera.fov - fovT) > 0.02) { camera.fov += (fovT - camera.fov) * (1 - Math.exp(-rig.k * 1.5 * dt)); camera.updateProjectionMatrix(); }
    sky.position.copy(camera.position);
    // shadow box follows the action: centred between camera and subject, sized to the shot, texel-snapped
    const dist = camera.position.distanceTo(_sl);
    const want = dist < 9 ? 14 : dist < 18 ? 22 : dist < 34 ? 32 : 46;
    if (Math.abs(want - shadowExt) > 1) { shadowExt = want; sc.left = -want; sc.right = want; sc.top = want; sc.bottom = -want; sc.updateProjectionMatrix(); }
    shadowFocus.copy(camera.position).lerp(_sl, 0.7); shadowFocus.y = 0;
    const texel = 2 * shadowExt / sun.shadow.mapSize.x;
    _r.crossVectors(sunDirNow, _u.set(0, 1, 0)); if (_r.lengthSq() < 1e-4) _r.set(1, 0, 0); _r.normalize(); _u.crossVectors(_r, sunDirNow).normalize();
    const a1 = Math.round(shadowFocus.dot(_r) / texel) * texel - shadowFocus.dot(_r), a2 = Math.round(shadowFocus.dot(_u) / texel) * texel - shadowFocus.dot(_u);
    shadowFocus.addScaledVector(_r, a1).addScaledVector(_u, a2);
    sun.target.position.copy(shadowFocus); sun.position.copy(shadowFocus).addScaledVector(sunDirNow, 160);
    fill.target.position.copy(shadowFocus); fill.position.copy(shadowFocus).addScaledVector(fillDirNow, 100);
    // crowd
    const pdt = dt * pScale();
    crowd.target = Math.max(0.18, crowd.target - dt * 0.12);
    const ex = crowdU.uExcite.value; crowdU.uExcite.value = ex + (crowd.target - ex) * Math.min(1, dt * 2.5);
    crowd.waveT -= dt; crowdU.uWave.value += ((crowd.waveT > 0 ? 1 : 0) - crowdU.uWave.value) * Math.min(1, dt * 1.5);
    crowdU.uTime.value = t; flashU.uTime.value = t; wavU.uTime.value = t; skyU.uTime.value = t; glowU.uTime.value = t;
    flashU.uRate.value = 0.08 + crowdU.uExcite.value * 0.9 + night.v * 0.12;
    hype = Math.max(0, hype - dt * 0.35); ledU.uHype.value = Math.min(1, hype); ledU.uTime.value = t;
    const ps = renderer.getPixelRatio() * innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    glowU.uScale.value = ps; flashU.uScale.value = ps; dustU.uScale.value = ps;
    phoneU.uTime.value = t; phoneU.uScale.value = ps; phoneU.uWave.value = crowdU.uWave.value; searchU.uTime.value = t; fwU.uScale.value = ps;
    conf.update(pdt, t); dustP.update(pdt); trails.update(dt); fireworks.update(pdt);
    flashV = Math.max(0, flashV - dt * 2.5);
    if (post.grade) post.grade.uniforms.time.value = t % 100;
    if (typeof GFX !== 'undefined') GFX.tick(dt, flashV);
    window.Audio2 && Audio2.crowdLevel && Audio2.crowdLevel(crowdU.uExcite.value, crowdU.uWave.value);
  }
  /* free an event's objects: removes from the scene and disposes geometry/materials/textures that the stadium does not share */
  const keep = new Set();
  function protect() { scene.traverse(x => { if (x.geometry) keep.add(x.geometry); [].concat(x.material || []).forEach(m => { keep.add(m); for (const k in m) if (m[k] && m[k].isTexture) keep.add(m[k]); }); }); Object.values(mats).forEach(m => keep.add(m)); texList.forEach(t => keep.add(t)); }
  function release(o) {
    if (!o) return; if (o.parent) o.parent.remove(o);
    o.traverse(x => {
      if (x.geometry && !keep.has(x.geometry)) x.geometry.dispose();
      [].concat(x.material || []).forEach(m => { if (keep.has(m)) return; for (const k in m) { const v = m[k]; if (v && v.isTexture && !keep.has(v)) v.dispose(); } m.dispose(); });
    });
  }
  function render() { if (post.composer) post.composer.render(); else renderer.render(scene, camera); }

  const mats = { track: runMat, tartan: runMat, sand: sandMat, turf: turfMat, white, concrete, metal, steel: steelW, darkSteel, net: netMat, paint: paintMat };
  setTimeout(protect, 0);   // after Crew/athlete pools etc. have been built
  function surface(kind, w, l) { const m = new THREE.Mesh(flatGeo(w, l, 0.25, 0.25), mats[kind] || runMat); m.receiveShadow = true; return m; }

  return {
    renderer, scene, camera, ctex, update, render, camTo, camSnap, setCam, rig, excite, mexicanWave, drawScreen, snapPhoto, whiteFlash, warm, judgeLights, podium, conf, puff, crowdU,
    shake, dust, trail: (obj, color, w) => trails.add(obj, color, w), mats, surface, paintLine, STAND, fireworks: launchFireworks, release,
    get fx() { return !!post.composer; }, get time() { return t; }, get night() { return night.v; },
    _: { setVenueDim(v) { venueDim = v || 0; }, renderer, scene, camera, post, sky, skyMat, sun, fill, hemi, texList, crowdMesh, crowdMax, flagMesh, flashPts, phonePts, cones, haloSprites, setBeams(on) { searchOn = on; searchMesh.visible = on && night.v > 0.05; }, applyAtmos, makeEnv, rig, setAniso(a) { anisoNow = a; texList.forEach(t => { if (t.anisotropy !== a) { t.anisotropy = a; t.needsUpdate = true; } }); }, resize, flash: () => flashV }
  };
})();
var World_adTex, World_crowdCount;
