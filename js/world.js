'use strict';
/* ============================================================
   WORLD: renderer, sky, lighting, stadium, track, crowd, cameras
   Coordinates: home straight runs along +x at z = R1..ROUT.
   ============================================================ */
const TR = { R1: 36.5, LW: 1.22, NL: 8, L: 42.195 };
TR.ROUT = TR.R1 + TR.LW * TR.NL;
TR.laneZ = i => TR.R1 + (i + 0.5) * TR.LW;
TR.FIN = TR.L;                      // finish line x (end of home straight)
const BOWL = { Ls: 56, R: 52, rows: 30, dr: 0.86, dh: 0.44, h0: 1.5 };
const SITES = {
  lj: { z: -24, board: 12.0, start: -40, pitA: 12.6, pitB: 21.6 },       // long jump
  jav: { z: 0, line: -46, start: -78 },                                   // javelin
  wl: { x: -16, z: 24 },                                                  // weightlifting stage
  pod: { x: 12, z: 27 }                                                   // podium
};

const World = (() => {
  const canvas = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const lowGfx = /lowgfx/.test(location.search);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowGfx ? 1 : 1.5));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const FOG = 0xd9c9b0;
  scene.fog = new THREE.Fog(FOG, 220, 640);
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 1500);
  camera.position.set(0, 20, 0);

  /* ---------- helpers ---------- */
  const anis = renderer.capabilities.getMaxAnisotropy();
  function ctex(w, h, draw, rx = 1, ry = 1, srgb = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
    t.anisotropy = Math.min(8, anis);
    if (srgb) t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function noise(g, w, h, n, cols, a = 0.25, sz = 2) {
    for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.globalAlpha = Math.random() * a; g.fillRect(Math.random() * w, Math.random() * h, sz, sz); }
    g.globalAlpha = 1;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* loop samples: a stadium-shaped loop. point at radius r = c + n*r */
  function loopSamples(Ls, nS, nC) {
    const out = [];
    for (let i = 0; i < nS; i++) out.push({ cx: -Ls + 2 * Ls * i / nS, cz: 0, nx: 0, nz: 1 });
    for (let i = 0; i < nC; i++) { const f = Math.PI * i / nC; out.push({ cx: Ls, cz: 0, nx: Math.sin(f), nz: Math.cos(f) }); }
    for (let i = 0; i < nS; i++) out.push({ cx: Ls - 2 * Ls * i / nS, cz: 0, nx: 0, nz: -1 });
    for (let i = 0; i < nC; i++) { const f = Math.PI * i / nC; out.push({ cx: -Ls, cz: 0, nx: -Math.sin(f), nz: -Math.cos(f) }); }
    return out;
  }
  /* strip between (r0,y0) and (r1,y1) along a loop; expect = 'up' | 'in' */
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
    // decide winding from the first quad
    const a = new THREE.Vector3(pos[0], pos[1], pos[2]), b = new THREE.Vector3(pos[3], pos[4], pos[5]), c = new THREE.Vector3(pos[6], pos[7], pos[8]);
    const nrm = b.clone().sub(a).cross(c.clone().sub(a));
    const want = expect === 'up' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(-S[0].nx, 0, -S[0].nz);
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
    // simple merge of indexed BufferGeometries with same attributes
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

  /* ---------- sky ---------- */
  const SUN = new THREE.Vector3(-0.42, 0.5, -0.76).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN }, uLin: { value: 0 } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir; uniform float uLin;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){ vec3 d=normalize(vD); float y=d.y;
        vec3 top=vec3(0.24,0.45,0.78), mid=vec3(0.55,0.70,0.90), hor=vec3(0.98,0.85,0.68);
        vec3 c=mix(hor,mid,smoothstep(0.0,0.18,y)); c=mix(c,top,smoothstep(0.18,0.75,y));
        if(y<0.0) c=mix(hor,vec3(0.55,0.5,0.45),smoothstep(0.0,-0.2,y));
        float s=max(dot(d,sunDir),0.0);
        c+=vec3(1.0,0.75,0.45)*pow(s,8.0)*0.35+vec3(1.0,0.9,0.7)*pow(s,600.0)*3.0;
        vec2 cp=d.xz/max(y+0.12,0.08)*2.0; float cl=n2(cp)*0.6+n2(cp*2.3)*0.3+n2(cp*5.1)*0.1;
        cl=smoothstep(0.55,0.85,cl)*smoothstep(0.02,0.25,y)*0.75;
        c=mix(c,mix(vec3(1.0,0.93,0.85),vec3(1.0,0.8,0.6),pow(s,3.0)),cl);
        gl_FragColor=vec4(mix(c,pow(c,vec3(2.2))*1.25,uLin),1.0); }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), skyMat);
  sky.frustumCulled = false; scene.add(sky);
  // environment map: a painted equirectangular sky/ground (robust, cheap)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = ctex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#3d6fb8'); gr.addColorStop(0.35, '#8fb3de'); gr.addColorStop(0.49, '#f2d6b0'); gr.addColorStop(0.5, '#7a6a55'); gr.addColorStop(0.62, '#4f5a3a'); gr.addColorStop(1, '#2e3524');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    // stands ring as a darker band just above the horizon
    g.fillStyle = 'rgba(70,75,90,0.55)'; g.fillRect(0, h * 0.36, w, h * 0.13);
    const sx = w * 0.82, sy = h * 0.3; const sg = g.createRadialGradient(sx, sy, 0, sx, sy, 60); sg.addColorStop(0, 'rgba(255,245,220,1)'); sg.addColorStop(1, 'rgba(255,230,180,0)'); g.fillStyle = sg; g.fillRect(0, 0, w, h);
  }, 1, 1);
  envTex.mapping = THREE.EquirectangularReflectionMapping; envTex.wrapS = THREE.RepeatWrapping; envTex.wrapT = THREE.ClampToEdgeWrapping;
  scene.environment = pmrem.fromEquirectangular(envTex).texture;
  /* ---------- lights ---------- */
  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6a5a3c, 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b5, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(lowGfx ? 1024 : 2048, lowGfx ? 1024 : 2048);
  const sc = sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 10; sc.far = 400;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  const focus = new THREE.Vector3();

  /* ---------- materials ---------- */
  const trackTex = ctex(256, 256, (g, w, h) => {
    g.fillStyle = '#b5482f'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 9000, ['#7d2a19', '#d9664a', '#8f3320', '#c95a3d'], 0.5, 2);
  }, 1, 1);
  const trackMat = new THREE.MeshStandardMaterial({ map: trackTex, roughness: 0.92, metalness: 0 });
  const grassTex = ctex(512, 512, (g, w, h) => {
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#3f7a2c' : '#4b8a34'; g.fillRect(i * w / 8, 0, w / 8, h); }
    noise(g, w, h, 26000, ['#2e5e1f', '#5c9c42', '#3a6f28', '#6aa84d'], 0.35, 2);
  }, 1, 1);
  grassTex.repeat.set(1 / 64, 1 / 64);
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.95 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.7 });
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x55534f, roughness: 0.95 });

  /* ---------- ground ---------- */
  const apronTex = ctex(256, 256, (g, w, h) => { g.fillStyle = '#2f5d2a'; g.fillRect(0, 0, w, h); noise(g, w, h, 8000, ['#244a20', '#3b6e33'], 0.4, 2); }, 60, 60);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.MeshStandardMaterial({ map: apronTex, roughness: 0.96 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true; scene.add(ground);

  // infield grass
  {
    const S = loopSamples(TR.L, 40, 48); const sh = new THREE.Shape();
    S.forEach((s, i) => { const x = s.cx + s.nx * TR.R1, z = s.cz + s.nz * TR.R1; i ? sh.lineTo(x, -z) : sh.moveTo(x, -z); });
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, grassMat); m.position.y = 0.0; m.receiveShadow = true; scene.add(m);
  }
  // oval track
  const S = loopSamples(TR.L, 60, 72);
  {
    const g = stripGeo(S, TR.R1 - 0.1, 0.004, TR.ROUT + 1.2, 0.004, 0.12, 'up');
    const m = new THREE.Mesh(g, trackMat); m.receiveShadow = true; scene.add(m);
    // home straight chute (both extensions)
    const cg = new THREE.PlaneGeometry(150, TR.ROUT - TR.R1 + 1.3); cg.rotateX(-Math.PI / 2);
    const uv = cg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 18, uv.getY(i) * 1.3);
    const cm = new THREE.Mesh(cg, trackMat); cm.position.set(2, 0.006, (TR.R1 - 0.1 + TR.ROUT + 1.2) / 2); cm.receiveShadow = true; scene.add(cm);
    // lane lines on the oval
    const lines = [];
    for (let k = 0; k <= TR.NL; k++) lines.push(stripGeo(S, TR.R1 + k * TR.LW - 0.025, 0.01, TR.R1 + k * TR.LW + 0.025, 0.01, 0.1, 'up'));
    const lm = new THREE.Mesh(mergeGeos(lines), lineMat); lm.receiveShadow = true; scene.add(lm);
    // straight lane lines on the chute
    for (let k = 0; k <= TR.NL; k++) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(150, 0.05).rotateX(-Math.PI / 2), lineMat);
      b.position.set(2, 0.012, TR.R1 + k * TR.LW); b.receiveShadow = true; scene.add(b);
    }
    // curb
    const curb = new THREE.Mesh(stripGeo(S, TR.R1 - 0.12, 0.05, TR.R1 - 0.02, 0.05, 0.1, 'up'), new THREE.MeshStandardMaterial({ color: 0xdedede, metalness: 0.6, roughness: 0.35 }));
    scene.add(curb);
    // finish / start lines
    const across = (x, w, col) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, TR.ROUT - TR.R1).rotateX(-Math.PI / 2), col || lineMat); p.position.set(x, 0.014, (TR.R1 + TR.ROUT) / 2); p.receiveShadow = true; scene.add(p); return p; };
    across(TR.FIN, 0.05); across(TR.FIN - 100, 0.05); across(TR.FIN - 110, 0.05);
    // lane numbers
    for (let i = 0; i < TR.NL; i++) {
      const t = ctex(128, 128, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 100px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), w / 2, h / 2 + 6); }, 1, 1);
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      const mm = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3 });
      [TR.FIN + 1.6, TR.FIN - 100 - 1.8].forEach(x => {
        const p = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), mm);
        p.rotation.set(-Math.PI / 2, 0, -Math.PI / 2); p.position.set(x, 0.016, TR.laneZ(i)); scene.add(p);
      });
    }
    // finish-line posts with photo-finish camera boxes
    [TR.R1 - 1.2, TR.ROUT + 1.6].forEach((z, j) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.5, roughness: 0.4 }));
      post.position.set(TR.FIN, 1.2, z); post.castShadow = true; scene.add(post);
      if (j) { const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.25, 0.4), new THREE.MeshStandardMaterial({ color: 0x111111 })); box.position.set(TR.FIN, 2.5, z); scene.add(box); }
    });
  }

  /* ---------- long jump runway & pit ---------- */
  {
    const L = SITES.lj, len = L.board - L.start + 1;
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(len, 1.4).rotateX(-Math.PI / 2), trackMat);
    rw.position.set((L.start + L.board) / 2, 0.008, L.z); rw.receiveShadow = true; scene.add(rw);
    [-0.7, 0.7].forEach(o => { const l = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.05).rotateX(-Math.PI / 2), lineMat); l.position.set((L.start + L.board) / 2, 0.012, L.z + o); scene.add(l); });
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 1.22), white); board.position.set(L.board - 0.1, 0.01, L.z); scene.add(board);
    const plast = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 1.22), new THREE.MeshStandardMaterial({ color: 0x55606a })); plast.position.set(L.board + 0.05, 0.011, L.z); scene.add(plast);
    const sandTex = ctex(256, 256, (g, w, h) => { g.fillStyle = '#d8b884'; g.fillRect(0, 0, w, h); noise(g, w, h, 14000, ['#b8955f', '#ecd3a5', '#c4a06c'], 0.5, 2); }, 4, 2);
    const sand = new THREE.Mesh(new THREE.BoxGeometry(L.pitB - L.pitA, 0.1, 2.9), new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
    sand.position.set((L.pitA + L.pitB) / 2, -0.03, L.z); sand.receiveShadow = true; scene.add(sand);
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.8 });
    [[L.pitB - L.pitA + 0.3, 0.12, 0.15, 0, -1.52], [L.pitB - L.pitA + 0.3, 0.12, 0.15, 0, 1.52], [0.15, 0.12, 3.2, (L.pitB - L.pitA) / 2 + 0.08, 0]].forEach(b => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b[0], b[1], b[2]), wood); m.position.set((L.pitA + L.pitB) / 2 + b[3], 0.03, L.z + b[4]); m.receiveShadow = true; scene.add(m);
    });
    // distance signs
    [6, 7, 8, 9].forEach(d => {
      const t = ctex(128, 64, (g, w, h) => { g.fillStyle = '#123'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 44px Arial'; g.textAlign = 'center'; g.fillText(d + 'm', w / 2, 48); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshStandardMaterial({ map: t })); s.position.set(L.board + d, 0.25, L.z - 1.75); scene.add(s);
    });
  }
  /* ---------- javelin runway & sector ---------- */
  {
    const J = SITES.jav, len = J.line - J.start;
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(len, 4).rotateX(-Math.PI / 2), trackMat);
    rw.position.set((J.start + J.line) / 2, 0.008, J.z); rw.receiveShadow = true; scene.add(rw);
    [-2, 2].forEach(o => { const l = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.05).rotateX(-Math.PI / 2), lineMat); l.position.set((J.start + J.line) / 2, 0.012, J.z + o); scene.add(l); });
    const arc = new THREE.Mesh(new THREE.RingGeometry(7.95, 8.05, 40, 1, -0.26, 0.52).rotateX(-Math.PI / 2), lineMat);
    arc.position.set(J.line - 8, 0.013, J.z); scene.add(arc);
    const ang = 0.2527; // half of 28.96 deg
    [-1, 1].forEach(sg => {
      const l = new THREE.Mesh(new THREE.PlaneGeometry(100, 0.05).rotateX(-Math.PI / 2), lineMat);
      l.position.set(J.line - 8 + Math.cos(ang) * 58, 0.012, J.z + sg * Math.sin(ang) * 58); l.rotation.y = -sg * ang; scene.add(l);
    });
    [50, 60, 70, 80, 90].forEach(d => {
      const r = d + 8; const a = new THREE.Mesh(new THREE.RingGeometry(r - 0.03, r + 0.03, 60, 1, -ang, ang * 2).rotateX(-Math.PI / 2), lineMat);
      a.position.set(J.line - 8, 0.012, J.z); scene.add(a);
      const t = ctex(128, 64, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.fillText(d, w / 2, 48); });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.6), new THREE.MeshStandardMaterial({ map: t, transparent: true }));
      s.position.set(J.line + d, 0.4, J.z + Math.tan(ang) * d + 1.4); s.rotation.y = -Math.PI / 2; scene.add(s);
    });
  }
  /* ---------- weightlifting stage ---------- */
  const judgeLights = [];
  {
    const W = SITES.wl;
    const stage = new THREE.Mesh(new THREE.BoxGeometry(9, 0.6, 7), new THREE.MeshStandardMaterial({ color: 0x1d2a44, roughness: 0.6 }));
    stage.position.set(W.x, 0.3, W.z); stage.receiveShadow = true; stage.castShadow = true; scene.add(stage);
    const ptex = ctex(256, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#a77b4c' : '#b98a57'; g.fillRect(0, i * h / 8, w, h / 8); } noise(g, w, h, 5000, ['#6e4c2a', '#d3a571'], 0.3, 3); });
    const plat = new THREE.Mesh(new THREE.BoxGeometry(4, 0.06, 4), new THREE.MeshStandardMaterial({ map: ptex, roughness: 0.7 }));
    plat.position.set(W.x, 0.63, W.z); plat.receiveShadow = true; scene.add(plat);
    const rubber = new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.9 });
    [-1.5, 1.5].forEach(o => { const r = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.065, 4), rubber); r.position.set(W.x + o, 0.632, W.z); r.receiveShadow = true; scene.add(r); });
    // steps
    const st = new THREE.Mesh(new THREE.BoxGeometry(3, 0.3, 1), stage.material); st.position.set(W.x, 0.15, W.z - 4); scene.add(st);
    // judges' lights board
    const bd = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 0.15), new THREE.MeshStandardMaterial({ color: 0x111111 }));
    bd.position.set(W.x + 4.0, 2.4, W.z + 2.6); bd.rotation.y = -0.4; scene.add(bd);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.0), new THREE.MeshStandardMaterial({ color: 0x333333, metalness: .6 })); pole.position.set(W.x + 4.0, 1.0, W.z + 2.6); scene.add(pole);
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(0.2, 20), new THREE.MeshBasicMaterial({ color: 0x222222 }));
      m.position.set(-0.65 + i * 0.65, 0, 0.08); bd.add(m); judgeLights.push(m);
    }
    // chalk bowl
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.2, 0.9, 16), new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.7, roughness: 0.3 }));
    bowl.position.set(W.x - 3.5, 1.05, W.z - 2); scene.add(bowl);
  }
  /* ---------- podium ---------- */
  const podium = new THREE.Group();
  {
    const P = SITES.pod; podium.position.set(P.x, 0, P.z);
    const pm = new THREE.MeshStandardMaterial({ color: 0xf2f2f2, roughness: 0.5 });
    const dm = new THREE.MeshStandardMaterial({ color: 0x15305e, roughness: 0.5 });
    [[0, 0.75], [-1.3, 0.5], [1.3, 0.35]].forEach((b, i) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.25, b[1], 1.2), pm); m.position.set(b[0], b[1] / 2, 0); m.castShadow = m.receiveShadow = true; podium.add(m);
      const t = ctex(128, 128, (g, w, h) => { g.fillStyle = '#15305e'; g.fillRect(0, 0, w, h); g.fillStyle = ['#ffd34d', '#dfe5ee', '#e0995a'][i]; g.font = 'bold 96px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), w / 2, h / 2 + 6); });
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6 * Math.min(1, b[1] / 0.6)), new THREE.MeshStandardMaterial({ map: t })); f.position.set(b[0], b[1] / 2, -0.61); f.rotation.y = Math.PI; podium.add(f);
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(5, 0.08, 2.6), dm); base.position.y = 0.04; base.receiveShadow = true; podium.add(base);
    podium.rotation.y = Math.PI; // faces -z (towards infield camera)
    scene.add(podium);
  }

  /* ---------- stands / bowl ---------- */
  const B = BOWL; const SB = loopSamples(B.Ls, 70, 64);
  const topD = B.R + B.rows * B.dr, topH = B.h0 + B.rows * B.dh;
  {
    const treads = [], risers = [];
    const cA = new THREE.Color(0x1f4f9c), cB = new THREE.Color(0x2e6cc4), cC = new THREE.Color(0xd8dde6);
    for (let r = 0; r < B.rows; r++) {
      const D = B.R + r * B.dr, h = B.h0 + r * B.dh;
      treads.push(stripGeo(SB, D, h, D + B.dr, h, 0.1, 'up', (i, acc) => (acc % 17 < 1.3 ? cC : (r < 15 ? cA : cB))));
      risers.push(stripGeo(SB, D, h - B.dh, D, h, 0.1, 'in', () => new THREE.Color(0x8d8880)));
    }
    const sm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const t = new THREE.Mesh(mergeGeos(treads), sm); scene.add(t);
    const rr = new THREE.Mesh(mergeGeos(risers), sm); scene.add(rr);
    // front wall with LED ad boards
    const adTex = ctex(1024, 64, (g, w, h) => {
      const ads = [['MEDAL RUSH', '#0a2a66', '#ffd34d'], ['TRACK & FIELD', '#d6202b', '#ffffff'], ['GO FASTER', '#111111', '#3cf07a'], ['SPRINT COLA', '#f4b400', '#1a1a1a'], ['NOVA SHOES', '#ffffff', '#0b3a8a'], ['AERO TIME', '#00285e', '#7fd4ff']];
      ads.forEach((a, i) => { const x = i * w / ads.length; g.fillStyle = a[1]; g.fillRect(x, 0, w / ads.length, h); g.fillStyle = a[2]; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.fillText(a[0], x + w / ads.length / 2, 45); });
    }, 1, 1);
    adTex.wrapT = THREE.ClampToEdgeWrapping;
    const wallM = new THREE.MeshBasicMaterial({ map: adTex, toneMapped: false });
    const wall = new THREE.Mesh(stripGeo(SB, B.R - 0.02, 0.0, B.R - 0.02, B.h0 - B.dh, -1 / 34, 'in'), wallM); scene.add(wall);
    World_adTex = adTex;
    // back wall + roof
    const back = new THREE.Mesh(stripGeo(SB, topD, topH - 0.5, topD, topH + 9, 0.05, 'in'), concrete); scene.add(back);
    const roofG = stripGeo(SB, topD + 0.5, topH + 9, topD - 17, topH + 7.4, 0.05, 'up');
    const roof = new THREE.Mesh(roofG, new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide })); scene.add(roof);
    // roof-edge lights
    const lg = new THREE.BoxGeometry(1.4, 0.5, 0.5); const lm = new THREE.MeshBasicMaterial({ color: 0xfff6e0, toneMapped: false });
    const nL = Math.floor(SB.length / 3); const li = new THREE.InstancedMesh(lg, lm, nL); const d = new THREE.Object3D();
    for (let i = 0; i < nL; i++) { const s = SB[i * 3], R = topD - 16.5; d.position.set(s.cx + s.nx * R, topH + 7.1, s.cz + s.nz * R); d.rotation.set(0, Math.atan2(s.nx, s.nz), 0); d.updateMatrix(); li.setMatrixAt(i, d.matrix); }
    scene.add(li);
    // columns
    const colG = new THREE.CylinderGeometry(0.35, 0.35, 9, 8); const ci = new THREE.InstancedMesh(colG, concrete, Math.floor(SB.length / 6));
    for (let i = 0; i < ci.count; i++) { const s = SB[i * 6], R = topD - 0.5; d.position.set(s.cx + s.nx * R, topH + 4.3, s.cz + s.nz * R); d.rotation.set(0, 0, 0); d.updateMatrix(); ci.setMatrixAt(i, d.matrix); }
    scene.add(ci);
  }
  /* ---------- big screens ---------- */
  const scrCanvas = document.createElement('canvas'); scrCanvas.width = 1024; scrCanvas.height = 512;
  const scrTex = new THREE.CanvasTexture(scrCanvas); scrTex.encoding = THREE.sRGBEncoding;
  {
    const sm = new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false });
    [1, -1].forEach(sg => {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1, 12.6, 24.6), new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.6 }));
      const x = sg * (B.Ls + topD - 8);
      fr.position.set(x, topH + 1.5, 0); scene.add(fr);
      const s = new THREE.Mesh(new THREE.PlaneGeometry(24, 12), sm); s.position.set(x - sg * 0.55, topH + 1.5, 0); s.rotation.y = sg > 0 ? -Math.PI / 2 : Math.PI / 2; scene.add(s);
    });
  }
  function drawScreen(title, lines, sub) {
    const g = scrCanvas.getContext('2d'), w = 1024, h = 512;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1f4a'); gr.addColorStop(1, '#050b1c'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd34d'; g.fillRect(0, 0, w, 92); g.fillStyle = '#0b1f4a'; g.font = 'bold 60px Arial'; g.textAlign = 'left'; g.fillText(title || 'MEDAL RUSH', 30, 68);
    g.font = 'bold 40px Arial'; g.fillStyle = '#fff';
    (lines || []).slice(0, 8).forEach((l, i) => {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)'; g.fillRect(20, 110 + i * 46, w - 40, 44);
      g.fillStyle = l[2] || '#fff'; g.textAlign = 'left'; g.fillText(l[0], 34, 146 + i * 46); g.textAlign = 'right'; g.fillText(l[1] || '', w - 34, 146 + i * 46);
    });
    if (sub) { g.fillStyle = '#7fd4ff'; g.textAlign = 'center'; g.font = 'bold 36px Arial'; g.fillText(sub, w / 2, h - 20); }
    scrTex.needsUpdate = true;
  }
  drawScreen('MEDAL RUSH', [], 'Welcome to the stadium!');

  /* ---------- floodlight towers ---------- */
  {
    const pm = new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.6, roughness: 0.4 });
    const panel = new THREE.MeshBasicMaterial({ color: 0xfffbea, toneMapped: false });
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([a, b]) => {
      const x = a * (B.Ls + 62), z = b * 70; const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 50, 8), pm); p.position.y = 25; g.add(p);
      const h = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 0.8), pm); h.position.y = 51; g.add(h);
      for (let i = 0; i < 12; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.1), panel); l.position.set(-3.6 + (i % 6) * 1.45, 52.1 - Math.floor(i / 6) * 1.8, 0.45); g.add(l); }
      g.position.set(x, 0, z); g.lookAt(0, 0, 0); g.rotation.x = 0; scene.add(g); g.rotateX(0.35);
    });
  }
  /* ---------- crowd ---------- */
  const crowdU = { uTime: { value: 0 }, uExcite: { value: 0.2 }, uWave: { value: 0 } };
  {
    const parts = [];
    const box = (w, h, d, x, y, z, part) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); const n = g.attributes.position.count; g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Array(n).fill(part), 1)); g.deleteAttribute('uv'); return g; };
    parts.push(box(0.44, 0.56, 0.3, 0, 0.42, 0, 0));          // torso
    parts.push(box(0.36, 0.3, 0.5, 0, 0.14, 0.18, 0));        // thighs (seated)
    parts.push(box(0.1, 0.46, 0.11, 0.27, 0.46, 0.02, 1));    // arms
    parts.push(box(0.1, 0.46, 0.11, -0.27, 0.46, 0.02, 1));
    parts.push(box(0.22, 0.26, 0.23, 0, 0.86, 0, 2));         // head
    const geo = mergeGeos(parts);
    const seats = [];
    const tmp = { x: 0, z: 0 };
    for (let r = 0; r < B.rows; r++) {
      const D = B.R + r * B.dr + 0.42, h = B.h0 + r * B.dh;
      // walk the loop by distance
      let acc = 0;
      for (let i = 0; i < SB.length; i++) {
        const a = SB[i], b = SB[(i + 1) % SB.length];
        const ax = a.cx + a.nx * D, az = a.cz + a.nz * D, bx = b.cx + b.nx * D, bz = b.cz + b.nz * D;
        const len = Math.hypot(bx - ax, bz - az);
        const step = lowGfx ? 1.0 : 0.7;
        for (let t = (step - (acc % step)) % step; t < len; t += step) {
          const pos = acc + t;
          if (pos % 17 < 1.4) continue;               // aisles
          if (Math.random() > (lowGfx ? 0.6 : 0.8)) continue;
          const f = t / len; const nx = a.nx + (b.nx - a.nx) * f, nz = a.nz + (b.nz - a.nz) * f;
          seats.push([ax + (bx - ax) * f, h, az + (bz - az) * f, Math.atan2(-nx, -nz)]);
        }
        acc += len;
      }
    }
    const N = seats.length;
    const mat = new THREE.MeshLambertMaterial({ color: 0x8c8c8c });
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, crowdU);
      sh.vertexShader = 'attribute vec2 aData;\nattribute float aPart;\nuniform float uTime;\nuniform float uExcite;\nuniform float uWave;\n' + sh.vertexShader
        .replace('#include <color_vertex>', `#include <color_vertex>
          float kk=fract(aData.x*7.13);
          vec3 skin=mix(vec3(0.95,0.76,0.62),vec3(0.36,0.22,0.14),kk);
          vColor.xyz=mix(vColor.xyz,skin,step(1.5,aPart));`)
        .replace('#include <begin_vertex>', `vec3 transformed=vec3(position);
          float ph=aData.x*6.2831;
          float ex=uExcite*(0.6+0.4*sin(uTime*0.9+ph*3.0));
          float hop=ex*max(0.0,sin(uTime*(6.0+aData.x*5.0)+ph));
          float wv=uWave*smoothstep(0.55,1.0,sin(aData.y*2.0-uTime*2.2));
          float stand=smoothstep(0.35,0.75,uExcite+wv);
          float isArm=step(0.5,aPart)*step(aPart,1.5);
          float isLeg=step(position.y,0.3)*(1.0-isArm);
          transformed.z-=isLeg*stand*0.18;
          transformed.y+=(1.0-isLeg)*(stand*0.32+hop*0.22+wv*0.18);
          transformed.y+=isArm*max(ex*0.9*max(0.0,sin(uTime*5.0+ph)),wv)*0.55;
          transformed.x+=sin(uTime*0.8+ph)*0.025;`);
    };
    const im = new THREE.InstancedMesh(geo, mat, N);
    const aData = new Float32Array(N * 2);
    const d = new THREE.Object3D(); const col = new THREE.Color();
    const shirts = [0xd62828, 0xf77f00, 0xfcbf49, 0x1d3557, 0x457b9d, 0xffffff, 0x2a9d8f, 0x6a4c93, 0x111111, 0xe9c46a, 0xef476f, 0x06d6a0, 0x118ab2, 0x8d99ae, 0xffd166];
    for (let i = 0; i < N; i++) {
      const s = seats[i]; d.position.set(s[0], s[1], s[2]); d.rotation.set(0, s[3], 0); const sc = 0.92 + Math.random() * 0.16; d.scale.set(sc, sc, sc); d.updateMatrix();
      im.setMatrixAt(i, d.matrix); col.setHex(shirts[(Math.random() * shirts.length) | 0]); col.multiplyScalar(0.75 + Math.random() * 0.3); im.setColorAt(i, col);
      aData[i * 2] = Math.random(); aData[i * 2 + 1] = Math.atan2(s[2], s[0]);
    }
    geo.setAttribute('aData', new THREE.InstancedBufferAttribute(aData, 2));
    im.frustumCulled = false; scene.add(im);
    World_crowdCount = N;
  }

  /* ---------- particles (confetti / sand) ---------- */
  const conf = (() => {
    const N = 1400, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), c = new Float32Array(N * 3), v = new Float32Array(N * 3);
    const cols = [0xffd34d, 0xff4d6d, 0x4dd4ff, 0x7dff6b, 0xffffff, 0xc77dff].map(h => new THREE.Color(h));
    for (let i = 0; i < N; i++) { const k = cols[i % cols.length]; c[i * 3] = k.r; c[i * 3 + 1] = k.g; c[i * 3 + 2] = k.b; p[i * 3 + 1] = -100; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.12, vertexColors: true })); m.frustumCulled = false; scene.add(m);
    let on = false;
    return {
      burst(x, y, z, spread = 6) { on = true; for (let i = 0; i < N; i++) { p[i * 3] = x + rnd(-spread, spread); p[i * 3 + 1] = y + rnd(0, 8); p[i * 3 + 2] = z + rnd(-spread, spread); v[i * 3] = rnd(-0.5, 0.5); v[i * 3 + 1] = rnd(-1.6, -0.6); v[i * 3 + 2] = rnd(-0.5, 0.5); } },
      stop() { on = false; for (let i = 0; i < N; i++) p[i * 3 + 1] = -100; g.attributes.position.needsUpdate = true; },
      update(dt, t) { if (!on) return; for (let i = 0; i < N; i++) { p[i * 3] += (v[i * 3] + Math.sin(t * 3 + i) * 0.4) * dt; p[i * 3 + 1] = Math.max(0.02, p[i * 3 + 1] + v[i * 3 + 1] * dt); p[i * 3 + 2] += (v[i * 3 + 2] + Math.cos(t * 2.5 + i) * 0.4) * dt; } g.attributes.position.needsUpdate = true; }
    };
  })();
  const puff = (() => {
    const N = 160, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), v = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) p[i * 3 + 1] = -100;
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const mat = new THREE.PointsMaterial({ size: 0.09, color: 0xe0c28f, transparent: true, opacity: 0.9 });
    const m = new THREE.Points(g, mat); m.frustumCulled = false; scene.add(m); let life = 0;
    return {
      burst(x, y, z, col = 0xe0c28f) { mat.color.setHex(col); life = 1.4; for (let i = 0; i < N; i++) { p[i * 3] = x; p[i * 3 + 1] = y + 0.05; p[i * 3 + 2] = z; v[i * 3] = rnd(-1.5, 2.5); v[i * 3 + 1] = rnd(0.5, 3); v[i * 3 + 2] = rnd(-1.5, 1.5); } },
      update(dt) { if (life <= 0) return; life -= dt; mat.opacity = Math.max(0, life / 1.4); for (let i = 0; i < N; i++) { v[i * 3 + 1] -= 9.8 * dt; p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] = Math.max(0.02, p[i * 3 + 1] + v[i * 3 + 1] * dt); p[i * 3 + 2] += v[i * 3 + 2] * dt; } g.attributes.position.needsUpdate = true; if (life <= 0) for (let i = 0; i < N; i++) p[i * 3 + 1] = -100; }
    };
  })();

  /* ---------- roof truss ring (white steel lattice hanging under the roof edge) ---------- */
  {
    const steel = new THREE.MeshStandardMaterial({ color: 0xf2f3f5, metalness: 0.5, roughness: 0.35 });
    const R = topD - 16.6, yT = topH + 7.3, yB = topH + 5.4, n = SB.length;
    const pts = (y) => SB.map(sm => new THREE.Vector3(sm.cx + sm.nx * R, y, sm.cz + sm.nz * R));
    const T = pts(yT), Bt = pts(yB);
    const segs = [];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; segs.push([T[i], T[j]], [Bt[i], Bt[j]], [Bt[i], T[j]], [T[i], Bt[i]]); }
    const g = new THREE.CylinderGeometry(0.09, 0.09, 1, 5); g.translate(0, 0.5, 0); g.rotateX(Math.PI / 2);
    const im = new THREE.InstancedMesh(g, steel, segs.length); const d = new THREE.Object3D();
    segs.forEach((sg, i) => { d.position.copy(sg[0]); d.lookAt(sg[1]); d.scale.set(1, 1, sg[0].distanceTo(sg[1])); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    scene.add(im);
    // hanging flags of many colours along the roof edge
    const fg = new THREE.PlaneGeometry(1.1, 1.6); fg.translate(0, -0.8, 0);
    const fl = new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.8 }), Math.floor(n / 2));
    const cols = [0xd62828, 0x1d4ed8, 0xffd34d, 0x16a34a, 0xffffff, 0xf97316, 0x0891b2, 0x9333ea, 0x111111];
    for (let i = 0; i < fl.count; i++) { const sm = SB[i * 2]; d.position.set(sm.cx + sm.nx * (R + 0.6), yB - 0.1, sm.cz + sm.nz * (R + 0.6)); d.rotation.set(0, Math.atan2(sm.nx, sm.nz) + Math.PI / 2, 0); d.scale.set(1, 1, 1); d.updateMatrix(); fl.setMatrixAt(i, d.matrix); fl.setColorAt(i, new THREE.Color(cols[i % cols.length])); }
    scene.add(fl);
  }
  /* ---------- camera flashes in the crowd ---------- */
  const flashU = { uTime: { value: 0 }, uRate: { value: 0.15 } };
  {
    const N = lowGfx ? 300 : 900, pos = new Float32Array(N * 3), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = Math.floor(Math.random() * B.rows), D = B.R + r * B.dr + 0.5, sm = SB[(Math.random() * SB.length) | 0];
      pos[i * 3] = sm.cx + sm.nx * D; pos[i * 3 + 1] = B.h0 + r * B.dh + 1.1; pos[i * 3 + 2] = sm.cz + sm.nz * D; ph[i] = Math.random();
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: flashU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aPh; uniform float uTime, uRate; varying float vA;
        void main(){ float c = fract(uTime*(0.35+aPh*0.5) + aPh*17.0); vA = step(1.0-uRate*0.12, c) * (1.0-(c-(1.0-uRate*0.12))/(uRate*0.12+1e-4));
          vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = vA>0.0 ? 900.0/(-mv.z) : 0.0; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying float vA; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.0,r); a+=smoothstep(0.06,0.0,abs(d.x))*smoothstep(0.5,0.0,abs(d.y))*0.5+smoothstep(0.06,0.0,abs(d.y))*smoothstep(0.5,0.0,abs(d.x))*0.5; gl_FragColor=vec4(vec3(1.0,0.97,0.9)*a*vA*3.0, a*vA); }`
    });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  }
  /* ---------- waving flags held up in the crowd ---------- */
  const wavU = { uTime: { value: 0 } };
  {
    const N = lowGfx ? 60 : 220;
    const tex = ctex(512, 64, (g, w, h) => {
      const F = [['#d62828', '#fff', '#1d4ed8'], ['#16a34a', '#fff', '#f97316'], ['#111', '#d62828', '#ffd34d'], ['#1d4ed8', '#ffd34d', '#1d4ed8'], ['#fff', '#d62828', '#fff'], ['#0891b2', '#fff', '#0891b2'], ['#9333ea', '#ffd34d', '#9333ea'], ['#d62828', '#16a34a', '#d62828']];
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
    const im = new THREE.InstancedMesh(fg, m, N); const d = new THREE.Object3D(); const aF = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = 2 + Math.floor(Math.random() * (B.rows - 3)), D = B.R + r * B.dr + 0.45, sm = SB[(Math.random() * SB.length) | 0];
      d.position.set(sm.cx + sm.nx * D, B.h0 + r * B.dh, sm.cz + sm.nz * D); d.rotation.set(0, Math.atan2(-sm.nx, -sm.nz) + Math.PI / 2 + (Math.random() - 0.5), 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); aF[i] = Math.random();
    }
    fg.setAttribute('aF', new THREE.InstancedBufferAttribute(aF, 1));
    im.frustumCulled = false; scene.add(im);
  }

  /* ---------- camera rig ---------- */
  const rig = { pos: new THREE.Vector3(30, 14, 20), look: new THREE.Vector3(0, 1, 40), cpos: new THREE.Vector3(30, 14, 20), clook: new THREE.Vector3(0, 1, 40), k: 3, fov: 48, lock: false, roll: 0 };
  function camTo(pos, look, k = 3, fov) { if (rig.lock) return; rig.pos.copy(pos); rig.look.copy(look); rig.k = k; if (fov) rig.fov = fov; }
  function camSnap() { rig.cpos.copy(rig.pos); rig.clook.copy(rig.look); }
  /* hard cut used by the cinematic director */
  function setCam(pos, look, fov) { rig.pos.copy(pos); rig.look.copy(look); rig.cpos.copy(pos); rig.clook.copy(look); if (fov) { rig.fov = fov; camera.fov = fov; camera.updateProjectionMatrix(); } }

  const crowd = { target: 0.2, wave: 0, waveT: 0 };
  function excite(v, hold = 0) { crowd.target = Math.max(crowd.target, v); crowdU.uExcite.value = Math.max(crowdU.uExcite.value, v * 0.8); }
  function mexicanWave(sec = 10) { crowd.waveT = sec; }

  /* ---------- post-processing: bloom + filmic grade + vignette ---------- */
  let composer = null, bloom = null, grade = null;
  function setupFX() {
    if (lowGfx || !THREE.EffectComposer || !THREE.UnrealBloomPass || !renderer.capabilities.isWebGL2) return;
    try {
      const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
      const RT = THREE.WebGLMultisampleRenderTarget || THREE.WebGLRenderTarget;
      const rt = new RT(sz.x, sz.y, { type: THREE.HalfFloatType, format: THREE.RGBAFormat });
      composer = new THREE.EffectComposer(renderer, rt);
      composer.addPass(new THREE.RenderPass(scene, camera));
      bloom = new THREE.UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), 0.38, 0.55, 1.15); composer.addPass(bloom);
      grade = new THREE.ShaderPass({
        uniforms: { tDiffuse: { value: null }, exposure: { value: 0.82 }, vig: { value: 0.45 }, sat: { value: 1.2 }, time: { value: 0 }, flash: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
        fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure, vig, sat, time, flash; varying vec2 vUv;
          vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
          float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
          void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb * exposure;
            c = aces(c);
            c = pow(c, vec3(1.0/2.2));
            float l = dot(c, vec3(0.299,0.587,0.114)); c = mix(vec3(l), c, sat);
            c = (c-0.5)*1.16+0.5; c *= vec3(1.02,1.0,0.97);
            vec2 q = vUv-0.5; c *= 1.0 - vig*pow(length(q)*1.35, 2.6);
            c += (hash(vUv*1000.0+time)-0.5)*0.018;
            c = mix(c, vec3(1.0), flash);
            gl_FragColor = vec4(c,1.0); }`
      });
      composer.addPass(grade);
      renderer.toneMapping = THREE.NoToneMapping; renderer.outputEncoding = THREE.LinearEncoding;
      skyMat.uniforms.uLin.value = 1;
      scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); });
    } catch (e) { console.warn('post-processing off', e); composer = null; }
  }
  setupFX();
  function resize() {
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (composer) { const sz = renderer.getDrawingBufferSize(new THREE.Vector2()); composer.setSize(innerWidth, innerHeight); bloom && bloom.setSize(sz.x / 2, sz.y / 2); }
  }
  window.addEventListener('resize', resize);

  const photoCam = new THREE.PerspectiveCamera(16, 16 / 9, 0.1, 400);
  function snapPhoto(canvas2d, x) {
    // render a side-on finish-line frame into a 2D canvas (plain render path with tone mapping)
    photoCam.position.set(x, 2.6, TR.R1 - 16); photoCam.lookAt(x, 0.9, TR.laneZ(3.5));
    photoCam.aspect = canvas2d.width / canvas2d.height; photoCam.updateProjectionMatrix();
    const tm = renderer.toneMapping, oe = renderer.outputEncoding, ul = skyMat.uniforms.uLin.value;
    if (composer) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.outputEncoding = THREE.sRGBEncoding; skyMat.uniforms.uLin.value = 0; }
    renderer.setRenderTarget(null); renderer.render(scene, photoCam);
    const g = canvas2d.getContext('2d');
    const src = renderer.domElement, sw = src.width, sh = src.height, ar = canvas2d.width / canvas2d.height;
    let cw = sw, ch = sw / ar; if (ch > sh) { ch = sh; cw = sh * ar; }
    g.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, canvas2d.width, canvas2d.height);
    if (composer) { renderer.toneMapping = tm; renderer.outputEncoding = oe; skyMat.uniforms.uLin.value = ul; }
    render();
  }
  let flashV = 0;
  function whiteFlash(v = 0.6) { flashV = Math.max(flashV, v); }

  let t = 0;
  function update(dt) {
    t += dt;
    // camera smoothing
    const a = 1 - Math.exp(-rig.k * dt);
    rig.cpos.lerp(rig.pos, a); rig.clook.lerp(rig.look, a);
    camera.position.copy(rig.cpos); camera.lookAt(rig.clook);
    if (rig.roll) camera.rotateZ(rig.roll);
    if (Math.abs(camera.fov - rig.fov) > 0.05) { camera.fov += (rig.fov - camera.fov) * a; camera.updateProjectionMatrix(); }
    sky.position.copy(camera.position);
    // shadow follows focus
    focus.copy(rig.clook); focus.y = 0;
    sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN, 150);
    // crowd
    crowd.target = Math.max(0.18, crowd.target - dt * 0.12);
    const ex = crowdU.uExcite.value; crowdU.uExcite.value = ex + (crowd.target - ex) * Math.min(1, dt * 2.5);
    crowd.waveT -= dt; crowdU.uWave.value += ((crowd.waveT > 0 ? 1 : 0) - crowdU.uWave.value) * Math.min(1, dt * 1.5);
    crowdU.uTime.value = t; flashU.uTime.value = t; wavU.uTime.value = t;
    flashU.uRate.value = 0.08 + crowdU.uExcite.value * 0.9;
    World_adTex.offset.x = (t * 0.02) % 1;
    conf.update(dt, t); puff.update(dt);
    flashV = Math.max(0, flashV - dt * 2.5);
    if (grade) { grade.uniforms.time.value = t % 10; grade.uniforms.flash.value = flashV; }
    window.Audio2 && Audio2.crowdLevel(crowdU.uExcite.value, crowdU.uWave.value);
  }
  function render() { if (composer) composer.render(); else renderer.render(scene, camera); }

  return { renderer, scene, camera, ctex, update, render, camTo, camSnap, setCam, rig, excite, mexicanWave, drawScreen, snapPhoto, whiteFlash, judgeLights, podium, conf, puff, crowdU, get fx() { return !!composer; }, get time() { return t; } };
})();
var World_adTex, World_crowdCount;
