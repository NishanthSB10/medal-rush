'use strict';
/* ============================================================
   Kart circuit: FOREST RING — a fast parkland GP carved through a pine forest.
   Long main straight (covered grandstand, pit garages), flat-out sweeping T1, a fast flick, the long back straight
   (under a footbridge) into a tight hairpin, the esses through the trees, a chicane and a long double-apex final corner.
   Scenery: striped lawn + forest floor, gravel traps, instanced pines, rolling hills, a lake, stands, marshal posts,
   advertising boards (made-up names), light poles and lit buildings for the night.  See docs/KART_CIRCUITS.md.
   ============================================================ */
(() => {
  /* centre line, race direction (generated from a turtle layout: /home/claude/mr-tools/kart/forest/turtle.mjs) */
  const CP = /*CP*/[[-150,0],[-124.7,0],[-99.4,0],[-74.1,0],[-48.8,0],[-23.6,0],[1.7,0],[27,0],[52.3,0],[77.6,0],[102.9,0],[128.2,0],[153.5,0],[164.2,-1.1],[174.5,-4.2],[184,-9.3],[192.4,-16.1],[199.2,-24.4],[204.3,-34],[207.4,-44.3],[208.5,-55],[208.5,-80],[208.5,-105],[208.5,-130],[208.5,-155],[209.1,-164.7],[210.8,-174.4],[213.8,-183.7],[217.8,-192.6],[222.9,-200.9],[228,-209.2],[232.1,-218.1],[235,-227.4],[236.8,-237],[237.4,-246.8],[237.4,-271.8],[237.4,-296.8],[235.6,-306],[230.4,-313.7],[222.6,-318.9],[213.4,-320.8],[190.1,-320.8],[166.7,-320.8],[143.4,-320.8],[120.1,-320.8],[96.7,-320.8],[73.4,-320.8],[64.2,-321.1],[55.1,-321.9],[46.1,-323.3],[37.1,-325.2],[8,-332.5],[-0.9,-334.4],[-10,-335.8],[-19.1,-336.7],[-28.3,-336.9],[-55.8,-336.9],[-83.3,-336.9],[-110.8,-336.9],[-138.3,-336.9],[-143.9,-335.7],[-148.4,-332],[-151,-326.8],[-151,-321],[-148.4,-315.8],[-143.9,-312.2],[-138.3,-310.9],[-108.3,-310.9],[-78.3,-310.9],[-66.8,-308.7],[-57.1,-302.2],[-50.6,-292.4],[-48.3,-280.9],[-48.3,-250.9],[-46.2,-240.2],[-40.1,-231.1],[-34,-222.1],[-31.9,-211.3],[-34,-200.6],[-40.1,-191.5],[-46.2,-182.5],[-48.3,-171.7],[-48.3,-147.9],[-48.3,-124.1],[-50.2,-114.5],[-55.6,-106.4],[-63.7,-101],[-73.3,-99.1],[-93.3,-99.1],[-113.3,-99.1],[-117.7,-98.3],[-121.6,-96.1],[-125.5,-93.8],[-130,-93],[-155,-93],[-180,-93],[-190.5,-91.4],[-200,-86.5],[-207.5,-79],[-212.3,-69.5],[-214,-59],[-214,-34],[-212.3,-23.5],[-207.5,-14],[-200,-6.5],[-190.5,-1.7],[-180,0]]/*CP*/;
  /* the whole circuit sits ~650 m west of the world origin: well clear of the (hidden) stadium bowl, whose analytic
     stand shadow is baked into every standard material near the origin */
  const OX = -662, OZ = 168;                         // centre ≈ (-650, 0)
  CP.forEach(p => { p[0] = +(p[0] + OX).toFixed(1); p[1] = +(p[1] + OZ).toFixed(1); });
  const lin = h => new THREE.Color(h).convertSRGBToLinear(), LH = h => lin(h).getHex();
  const PX0 = -160, PX1 = 120;                       // pit straight (main straight runs x -180 .. 153 at z = 0)
  const FX = -70;                                    // start / finish line
  const INK = '#0a1d4a', GOLD = '#ffd34d', PAPER = '#f2f2f0', CHAR = '#15171c';
  const BRANDS = [['FOREST RING', INK, GOLD], ['TORVA TYRES', PAPER, INK], ['PINEMARK', CHAR, PAPER], ['SOLVIK ENERGY', GOLD, INK],
    ['FJELLO', INK, PAPER], ['NOVAQ', PAPER, CHAR], ['KIRRA RADIO', CHAR, GOLD], ['HALVO', INK, GOLD]];

  const def = KTRACKS.add({
    id: 'forest', key: 'kart_forest', name: 'Forest Ring', title: 'FOREST RING', icon: '🌲', laps: 3, venue: 'open',
    desc: 'A fast parkland circuit through the pines: flat-out sweepers, a tight hairpin, the esses and a long double-apex finale.',
    sub: 'Sweep · drift · flow',
    CP, FIN: [FX + OX, OZ], nightDim: 0.5, HW: 5.2, runoff: 6,
    pit: (x, z) => (x -= OX, Math.abs(z - OZ) < 3 && x > PX0 && x < PX1),
    pitWall: (x, z, HW) => { x -= OX; return Math.abs(z - OZ) < 3 && x > PX0 - 14 && x < PX1 + 14 ? HW + 1.3 + Math.max(0, PX0 - x, x - PX1) * 0.4 : null; },
    pitProps(ev, pit, box, T) { pitComplex(pit, T); },
    scenery(ev, h) { build(ev, h); },
    update(ev, dt) {
      const S = ev._forest; if (!S) return;
      const nv = World.night || 0; if (Math.abs(nv - S.nv) < 0.004) return; S.nv = nv;
      S.lampMat.color.copy(S.lampOff).lerp(S.lampOn, nv);
      S.winMat.color.copy(S.winOff).lerp(S.winOn, nv);
      S.adMat.emissiveIntensity = 0.08 + nv * 0.55;
      S.crowdMat.emissiveIntensity = nv * 0.25;
      S.dimM.forEach(([m, k]) => m.color.setScalar(1 - k * nv));
      S.poolMat.opacity = nv * 0.5; if (S.poolM) S.poolM.visible = nv > 0.02;
    },
    dispose(ev) { ev._forest = null; }
  });

  /* ---------- small builders: boxes / cylinders into a group, coloured in linear space (baked later) ---------- */
  const MATS = new Map();
  const mat = hex => { let m = MATS.get(hex); if (!m) MATS.set(hex, m = new THREE.MeshStandardMaterial({ color: lin(hex) })); return m; };
  const bx = (par, w, h, d, hex, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(hex)); m.position.set(x, y, z); if (ry) m.rotation.y = ry; par.add(m); return m; };
  const cyl = (par, r0, r1, h, seg, hex, x, y, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat(hex)); m.position.set(x, y, z); par.add(m); return m; };
  const lamps = [], wins = [];        // instanced emissive boxes: [x, y, z, sx, sy, sz, ry, hex]
  const LAMP = 0xfff4dc, WARM = 0xffc878;

  /* ---------- pit complex (baked into the core's prop mesh): pit lane, 24 garages, glazed upper floor, tower, paddock ---------- */
  function pitComplex(pit0, T) {
    const HW = T.HW, zw = -(HW + 1.3);
    lamps.length = 0; wins.length = 0;
    const pit = new THREE.Group(); pit.position.set(OX, 0, OZ); pit0.add(pit);           // built in design coordinates (main straight on z = 0)
    const L0 = lamps.length, W0 = wins.length;
    bx(pit, PX1 - PX0, 0.04, 7.4, 0x34373d, (PX0 + PX1) / 2, 0.02, zw - 4.0);              // pit lane
    bx(pit, PX1 - PX0, 0.045, 0.18, 0xe8e8e4, (PX0 + PX1) / 2, 0.022, zw - 3.6);            // pit lane line
    const z0 = zw - 7.9, D = 13, xb0 = -152, xb1 = 92, mid = (xb0 + xb1) / 2, len = xb1 - xb0;
    bx(pit, len, 4.6, D, 0xd9dce0, mid, 2.3, z0 - D / 2);                                   // ground floor
    bx(pit, len, 3.2, D - 1.6, 0x2a3442, mid, 6.2, z0 - (D - 1.6) / 2 - 0.8);                        // glazed upper floor (dark glass)
    bx(pit, len + 2, 0.5, D + 3.4, 0xd3d7dc, mid, 8.05, z0 - D / 2 + 1.2);
    for (let x = xb0; x <= xb1 + 0.1; x += len / 24) bx(pit, 0.3, 0.14, D + 3.4, 0x8f969e, x, 8.35, z0 - D / 2 + 1.2);                  // roof slab, overhang toward the track
    bx(pit, len + 2, 0.55, 0.3, 0x0a1d4a, mid, 8.05, z0 + 2.95);                              // navy fascia
    for (let x = xb0 + 4; x < xb1; x += 12) bx(pit, 0.3, 3.2, 0.3, 0xe4e6ea, x, 6.2, z0 - 0.7); // mullions
    const cols = [0xc23b3b, 0x1f4fa8, 0x2f8f5b, 0xe0a526, 0x6b4fb3, 0x23272e];
    const nG = 24, gw = len / nG;
    for (let g = 0; g < nG; g++) {
      const gx = xb0 + gw * (g + 0.5);
      wins.push([gx, 1.7, z0 + 0.03, gw - 2.2, 3.4, 0.06, 0, 0x6e6250]);                         // open garage (lit inside after dark)
      bx(pit, gw - 2.2, 0.35, 0.1, cols[(g >> 1) % cols.length], gx, 3.75, z0 + 0.04);        // team band (pairs of garages)
      lamps.push([gx, 4.2, z0 + 0.3, gw - 3, 0.12, 0.4, 0, LAMP]);
    }
    // windows on the upper floor (lit at night)
    for (let x = xb0 + 2; x < xb1 - 1; x += 6) wins.push([x + 2, 6.2, z0 - 0.76, 4.6, 2.2, 0.06, 0, WARM]);
    // control tower above the start line
    bx(pit, 12, 6, 10, 0xe4e6ea, FX, 11.3, z0 - 6); bx(pit, 13, 2.6, 11, 0x2a3442, FX, 15.6, z0 - 6); bx(pit, 14, 0.5, 12, 0xf0f1f2, FX, 17.15, z0 - 6);
    bx(pit, 14, 0.55, 0.3, 0x0a1d4a, FX, 17.15, z0);
    wins.push([FX, 15.6, z0 - 0.45, 12, 2.0, 0.06, 0, WARM]);
    for (let k = 0; k < 3; k++) wins.push([FX - 4 + k * 4, 11.3, z0 - 0.95, 2.6, 1.6, 0.06, 0, WARM]);
    // paddock: asphalt + transporters + motorhomes
    bx(pit, len + 20, 0.04, 30, 0x3a3d43, mid, 0.02, z0 - D - 15.5);
    for (let k = 0; k < 11; k++) {
      const x = xb0 + 10 + k * 21.5, z = z0 - D - 9, c = cols[k % cols.length];
      bx(pit, 13, 3.6, 2.5, 0xeef0f2, x, 2.15, z); bx(pit, 13.02, 0.5, 2.52, c, x, 2.2, z); bx(pit, 2.6, 2.6, 2.5, 0x2b2f36, x + 7.9, 1.65, z);
      bx(pit, 10, 3.2, 2.6, 0xd9dce0, x + 2, 1.95, z - 12); bx(pit, 10.02, 0.3, 2.62, 0x0a1d4a, x + 2, 2.6, z - 12);
      wins.push([x + 2, 2.3, z - 12 + 1.33, 7, 0.8, 0.05, 0, WARM]);
    }
    for (let k = L0; k < lamps.length; k++) { lamps[k][0] += OX; lamps[k][2] += OZ; }
    for (let k = W0; k < wins.length; k++) { wins[k][0] += OX; wins[k][2] += OZ; }
  }

  /* ---------- the venue ---------- */
  function build(ev, h) {
    const T = h.T, HW = h.HW, low = World.quality === 'low', rnd = mulberry(4242);
    const add = m => { m.userData.forest = 1; return h.add(m); };
    const [bx0, bx1, bz0, bz1] = T.box, CX = (bx0 + bx1) / 2, CZ = (bz0 + bz1) / 2;
    const nrm = i => [T.TZ[i], -T.TX[i]];
    const at = (i, d) => [T.X[i] + T.TZ[i] * d, T.Z[i] - T.TX[i] * d];

    // distance-to-centreline field (6 m grid, bilinear)
    const GC = 6, GM = 260, GX0 = bx0 - GM, GZ0 = bz0 - GM, GW = Math.ceil((bx1 - bx0 + 2 * GM) / GC) + 1, GH = Math.ceil((bz1 - bz0 + 2 * GM) / GC) + 1;
    const DF = new Float32Array(GW * GH), SX = [], SZ = [];
    for (let i = 0; i < T.N; i += 3) { SX.push(T.X[i]); SZ.push(T.Z[i]); }
    for (let gz = 0; gz < GH; gz++) for (let gx = 0; gx < GW; gx++) {
      const x = GX0 + gx * GC, z = GZ0 + gz * GC; let m = 1e12;
      for (let k = 0; k < SX.length; k++) { const dx = SX[k] - x, dz = SZ[k] - z, d = dx * dx + dz * dz; if (d < m) m = d; }
      DF[gz * GW + gx] = Math.sqrt(m);
    }
    const df = (x, z) => {
      const fx = (x - GX0) / GC, fz = (z - GZ0) / GC, ix = Math.floor(fx), iz = Math.floor(fz);
      if (ix < 0 || iz < 0 || ix >= GW - 1 || iz >= GH - 1) return 999;
      const u = fx - ix, v = fz - iz, a = DF[iz * GW + ix], b = DF[iz * GW + ix + 1], c = DF[(iz + 1) * GW + ix], d = DF[(iz + 1) * GW + ix + 1];
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };
    const keepOut = [];            // circles [x, z, r] where no trees / props go
    const rects = [[OX + PX0 - 14, OX + PX1 + 10, OZ - 58, OZ - 5]];   // pits + paddock
    const blocked = (x, z, pad) => { for (const [a, b, r] of keepOut) if ((x - a) ** 2 + (z - b) ** 2 < (r + pad) ** 2) return true; for (const [x0, x1, z0, z1] of rects) if (x > x0 - pad && x < x1 + pad && z > z0 - pad && z < z1 + pad) return true; return false; };

    const S = new THREE.Group();   // structures, baked into one draw call at the end
    const crowdG = [], adG = [], pools = [];

    /* ---- ground: lawn with mowing stripes near the track, darker forest floor further out ---- */
    const gTex = World.ctex(128, 128, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#dfe6dc'; g.fillRect(0, 0, w, h / 2);
      for (let i = 0; i < 2200; i++) { const v = Math.random() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.07)'; g.fillStyle = v; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
    });
    gTex.repeat.set(1800 / 14, 1800 / 14);
    const GS = low ? 60 : 90, gGeo = new THREE.PlaneGeometry(1800, 1800, GS, GS); gGeo.rotateX(-Math.PI / 2); gGeo.translate(CX, -0.02, CZ);
    { const p = gGeo.attributes.position, col = new Float32Array(p.count * 3), lawn = lin(0x4b8338), floor = lin(0x33502a), c = new THREE.Color();
      for (let i = 0; i < p.count; i++) { const d = df(p.getX(i), p.getZ(i)), f = Math.min(1, Math.max(0, (d - 34) / 40)); c.copy(lawn).lerp(floor, f); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
      gGeo.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
    const groundMat = new THREE.MeshStandardMaterial({ map: gTex, vertexColors: true, roughness: 1, metalness: 0 });
    const ground = add(new THREE.Mesh(gGeo, groundMat)); ground.receiveShadow = true;

    /* ---- gravel traps on the outside of the faster corners ---- */
    const grTex = World.ctex(128, 128, (g, w, h) => { g.fillStyle = '#a59f90'; g.fillRect(0, 0, w, h); for (let i = 0; i < 3500; i++) { const v = 110 + Math.random() * 90 | 0; g.fillStyle = `rgba(${v},${v - 8},${v - 26},0.7)`; g.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); } });
    const gravel = [];
    { const KS = new Float32Array(T.N); for (let i = 0; i < T.N; i++) { let s = 0; for (let k = -10; k <= 10; k++) s += T.K[T.w(i + k)]; KS[i] = s / 21; }
      for (const sd of [1, -1]) {        // sd = side of the gravel: outside of a corner turning the other way
        const m = new Uint8Array(T.N); for (let i = 0; i < T.N; i++) m[i] = -sd * KS[i] > 1 / 85 ? 1 : 0;
        ev.runs(m).forEach(([a, b]) => {
          if (b - a < 12) return; a -= 10; b += 10; const B = sd > 0 ? T.bL : T.bR, n = b - a;
          const f = i => { const r = ((i - a) % T.N + T.N) % T.N, e = Math.min(r, n - r); return Math.min(1, e / 12); };
          const din = HW + 1.0, dout = i => din + Math.max(0, B[i] - 0.45 - din) * f(i);
          gravel.push(KG.ribbon(T, a, b, sd > 0 ? [[din, 0.0, 0], [dout, 0.0, 1]] : [[i => -dout(i), 0.0, 1], [-din, 0.0, 0]], 6, false));
        });
      } }
    if (gravel.length) { const gm = add(new THREE.Mesh(KG.mergeIdx(gravel), new THREE.MeshStandardMaterial({ map: grTex, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))); gm.receiveShadow = true; }

    /* ---- grandstands: stepped concrete, crowd texture on the steps, optional roof with downlights ---- */
    let standN = 0;
    const standAt = (px, pz, side, L, rows, roof, gap) => {
      const i = T.near(px, pz), B = side > 0 ? T.bL[i] : T.bR[i], [x, z] = at(i, side * (B + (gap || 4))), [nx, nz] = nrm(i);
      const fx = -nx * side, fz = -nz * side, ry = Math.atan2(-fx, -fz);
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; S.add(g);
      const step = 0.9, rise = 0.5, base = 1.3, depth = rows * step;
      for (let r = 0; r < rows; r++) { const hh = base + rise * (r + 1); bx(g, L, hh, step, r % 2 ? 0x9aa1a9 : 0xa7adb5, 0, hh / 2, step * r + step / 2); }
      bx(g, L, 0.25, 0.3, 0x0a1d4a, 0, base + 0.12, 0.05);                                    // front rail band
      const top = base + rise * rows;
      bx(g, L + 0.6, top + 2.2, 0.4, 0x5b6470, 0, (top + 2.2) / 2, depth + 0.2);              // back wall
      g.updateMatrixWorld(true);
      { const v = new THREE.Vector3(0, (top + 2.2) * 0.55, depth + 0.42).applyMatrix4(g.matrixWorld); const bw = Math.min(L * 0.8, (top + 2.2) * 0.42 * 4.6); adQuad(adG, v.x, v.y, v.z, ry, bw, bw / 4.6, standN++ % BRANDS.length); }   // a banner on the back
      [-1, 1].forEach(s => bx(g, 0.4, top + 1.2, depth + 0.4, 0x5b6470, s * (L / 2 + 0.2), (top + 1.2) / 2, depth / 2));
      if (roof) {
        const ry0 = top + 5.2;
        bx(g, L + 2, 0.4, depth + 3.5, 0xc9ced4, 0, ry0, depth / 2 - 1.2);
        for (let x = -L / 2; x <= L / 2 + 0.1; x += L / Math.max(1, Math.round(L / 7))) bx(g, 0.25, 0.12, depth + 3.5, 0x8f969e, x, ry0 + 0.25, depth / 2 - 1.2);
        bx(g, L + 2.1, 0.7, 0.35, 0x0a1d4a, 0, ry0 - 0.05, -2.95);
        for (let x = -L / 2; x <= L / 2 + 0.1; x += L / Math.max(1, Math.round(L / 14))) cyl(g, 0.22, 0.22, ry0, 8, 0xd6d9dd, x, ry0 / 2, depth + 0.55);
        g.updateMatrixWorld(true);
        for (let x = -L / 2 + 2; x < L / 2 - 1; x += 4) { const v = new THREE.Vector3(x, ry0 - 0.28, -1.6).applyMatrix4(g.matrixWorld); lamps.push([v.x, v.y, v.z, 1.4, 0.1, 0.35, ry, LAMP]); }
      }
      // crowd: one sloped quad over the steps (world space)
      g.updateMatrixWorld(true);
      const q = new THREE.PlaneGeometry(L - 0.4, Math.hypot(depth - 0.3, rise * rows));
      q.rotateX(-Math.PI / 2 - Math.atan2(rise, step)); q.translate(0, base + rise * rows / 2 + 0.55, depth / 2);
      const uv = q.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * L / 9, uv.getY(k) * rows / 8);
      q.applyMatrix4(g.matrixWorld); crowdG.push(q);
      keepOut.push([x + fx * -depth / 2, z + fz * -depth / 2, L / 2 + 8]);
      return { x, z, ry, g, top };
    };
    // main straight: big covered grandstand opposite the pits (+ an open one toward T1)
    const main = standAt(OX + FX - 2, OZ, -1, 116, 16, true, 3.2);
    standAt(OX + 52, OZ, -1, 70, 10, false, 3.2);
    // big-screen tower and banner on the main roof
    // corners
    standAt(OX + 196, OZ + 12, -1, 44, 9, true);            // T1 outside
    standAt(OX - 153, OZ - 324, -1, 34, 8, true);         // hairpin
    standAt(OX - 246, OZ - 44, -1, 44, 9, true);          // double-apex final corner
    standAt(OX - 4, OZ - 201, -1, 30, 7, false);          // esses
    standAt(OX - 129, OZ - 110, 1, 26, 6, false);         // chicane (inside)

    /* ---- footbridge over the back straight (deck clear 7.2 m) ---- */
    { const i = T.near(OX + 150, OZ - 321), [nx, nz] = nrm(i), sp = Math.max(T.bL[i], T.bR[i]) + 3.5, ry = Math.atan2(nx, nz);
      const g = new THREE.Group(); g.position.set(T.X[i], 0, T.Z[i]); g.rotation.y = ry; S.add(g);     // local z = across the track
      bx(g, 3.4, 0.6, sp * 2 + 4, 0xeef0f2, 0, 7.5, 0);
      [-1, 1].forEach(s => { bx(g, 0.12, 1.2, sp * 2 + 4, 0x7fa6b8, s * 1.62, 8.4, 0); bx(g, 0.2, 0.12, sp * 2 + 4, 0xd6d9dd, s * 1.62, 9.05, 0);
        bx(g, 4.2, 9.4, 4.2, 0xd9dce0, 0, 4.7, s * (sp + 2)); bx(g, 4.4, 0.4, 4.4, 0x0a1d4a, 0, 9.5, s * (sp + 2)); });
      g.updateMatrixWorld(true);
      const pts = [];
      [-1, 1].forEach(s => { const v = new THREE.Vector3(s * 1.72, 7.5, 0).applyMatrix4(g.matrixWorld); pts.push([v, s]); });
      pts.forEach(([v, s]) => adQuad(adG, v.x, v.y, v.z, ry + (s > 0 ? Math.PI / 2 : -Math.PI / 2), Math.min(16, sp * 2 - 2), 0.58, 0));
      for (let k = -2; k <= 2; k++) { const v = new THREE.Vector3(0, 7.15, k * sp * 0.4).applyMatrix4(g.matrixWorld); lamps.push([v.x, v.y, v.z, 1.6, 0.08, 0.5, ry, LAMP]); }
      keepOut.push([T.X[i] + nx * (sp + 2), T.Z[i] + nz * (sp + 2), 6], [T.X[i] - nx * (sp + 2), T.Z[i] - nz * (sp + 2), 6]);
    }

    /* ---- lake in the infield ---- */
    const LK = { x: OX + 96, z: OZ - 158, rx: 52, rz: 34 };
    const lakeR = a => 1 + 0.13 * Math.sin(a * 3 + 0.7) + 0.08 * Math.sin(a * 5 + 2.1);
    { const sh = new THREE.Shape(); for (let k = 0; k <= 64; k++) { const a = k / 64 * Math.PI * 2, r = lakeR(a); const x = Math.cos(a) * LK.rx * r, y = -Math.sin(a) * LK.rz * r; k ? sh.lineTo(x, y) : sh.moveTo(x, y); }
      const lg = new THREE.ShapeGeometry(sh, 2); lg.rotateX(-Math.PI / 2); lg.translate(LK.x, -0.012, LK.z);
      const sand = new THREE.ShapeGeometry(sh, 2); sand.scale(1.07, 1.1, 1); sand.rotateX(-Math.PI / 2); sand.translate(LK.x, -0.016, LK.z);
      add(new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ color: lin(0x23455c), roughness: 0.08, metalness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
      add(new THREE.Mesh(sand, new THREE.MeshStandardMaterial({ color: lin(0xb9b08f), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }))).receiveShadow = true;
      // a small boathouse
      bx(S, 8, 3, 5, 0xd9dce0, LK.x + LK.rx * 0.92, 1.5, LK.z + 6); bx(S, 9, 0.4, 6, 0x0a1d4a, LK.x + LK.rx * 0.92, 3.2, LK.z + 6);
      wins.push([LK.x + LK.rx * 0.92 - 4.05, 1.6, LK.z + 6, 0.05, 1.0, 3, 0, WARM]);
    }
    const inLake = (x, z, pad) => { const dx = (x - LK.x) / LK.rx, dz = (z - LK.z) / LK.rz; return Math.hypot(dx, dz) < lakeR(Math.atan2(dz, dx)) * 1.1 + pad / LK.rz; };

    /* ---- light poles, marshal posts, advertising boards along the circuit ---- */
    const sideOf = i => (T.bL[i] >= T.bR[i] ? 1 : -1);
    let sd = 1;
    for (let i = 20; i < T.N; i += 46) {
      const s = T.PIT[i] ? -1 : (Math.abs(T.K[i]) > 1 / 60 ? (T.K[i] > 0 ? 1 : -1) : (sd = -sd));  // inside of corners, alternate on straights
      const B = s > 0 ? T.bL[i] : T.bR[i], d = s * (B + 2.4), [x, z] = at(i, d);
      if (blocked(x, z, 1) || df(x, z) < B + 1.6) continue;
      const [nx, nz] = nrm(i), ax = -nx * s, az = -nz * s;          // arm toward the track
      cyl(S, 0.12, 0.2, 10, 6, 0x8a9098, x, 5, z);
      const arm = bx(S, 0.14, 0.14, 2.6, 0x8a9098, x + ax * 1.2, 10, z + az * 1.2); arm.rotation.y = Math.atan2(ax, az);
      lamps.push([x + ax * 2.4, 9.9, z + az * 2.4, 0.7, 0.16, 1.2, Math.atan2(ax, az), LAMP]);
      pools.push([x + ax * (B + 1.2), z + az * (B + 1.2), 10.5]);
    }
    for (let i = 60, k = 0; i < T.N; i += 120, k++) {
      const s = Math.abs(T.K[i]) > 1 / 120 ? (T.K[i] > 0 ? -1 : 1) : sideOf(i);
      const B = s > 0 ? T.bL[i] : T.bR[i], [x, z] = at(i, s * (B + 1.6));
      if (blocked(x, z, 0.5) || T.PIT[i] || df(x, z) < B + 1) continue;
      const ry = T.H[i];
      const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; S.add(g);
      bx(g, 1.8, 0.2, 1.8, 0x8a9098, 0, 1.4, 0); [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]].forEach(([a, b]) => bx(g, 0.1, 1.4, 0.1, 0x8a9098, a, 0.7, b));
      bx(g, 1.6, 1.9, 1.6, 0xf2f2f0, 0, 2.45, 0); bx(g, 1.9, 0.15, 1.9, 0xe36a1b, 0, 3.47, 0);
      const fl = bx(g, 0.03, 0.55, 0.8, 0xe36a1b, 0, 3.2, s * 0.6); fl.position.x = -s * 1.0;
      keepOut.push([x, z, 3]);
    }
    // boards: runs of straights, on the wider side, behind the barrier
    { const st = new Uint8Array(T.N); for (let i = 0; i < T.N; i++) st[i] = T.KB[i] ? 0 : 1;
      let brand = 1;
      ev.runs(st).forEach(([a, b]) => {
        if (b - a < 36) return;
        for (const s of [1, -1]) for (let i = a + 8; i < b - 8; i += 6.4) {
          const ii = T.w(Math.round(i)), B = s > 0 ? T.bL[ii] : T.bR[ii];
          if (T.PIT[ii] && s > 0) continue;
          if (s !== sideOf(ii) && !(T.PIT[ii] && s < 0)) continue;
          const d = s * (B + 0.75), [x, z] = at(ii, d);
          if (blocked(x, z, -2) && !(T.PIT[ii])) continue;
          if (df(x, z) < B + 0.4) continue;
          const ry = T.H[ii] + (s > 0 ? -Math.PI / 2 : Math.PI / 2);
          adQuad(adG, x, 0.95, z, ry, 6.0, 1.2, 1 + (brand++ % (BRANDS.length - 1)));
          const bk = bx(S, 6.1, 1.3, 0.12, 0x23272e, x - Math.sin(ry) * 0.08, 0.95, z - Math.cos(ry) * 0.08); bk.rotation.y = ry;
          [-2.9, 2.9].forEach(o => bx(S, 0.1, 1.6, 0.1, 0x23272e, x + Math.cos(ry) * o - Math.sin(ry) * 0.12, 0.8, z - Math.sin(ry) * o - Math.cos(ry) * 0.12));
        }
      });
    }
    // banner along the main grandstand roof front
    { const g = main.g; g.updateMatrixWorld(true); const v = new THREE.Vector3(0, main.top + 5.2, -3.15).applyMatrix4(g.matrixWorld); adQuad(adG, v.x, v.y, v.z, main.ry + Math.PI, 26, 0.68, 0); }

    /* ---- pines: two instanced shapes, a dense belt near the circuit, thinner further out ---- */
    const P = KG.part;
    const cone = (r, hh, seg) => {          // open cone as a plain fan (ThreeJS cones carry a degenerate triangle per segment)
      const pos = [], nor = [], k0 = hh / Math.hypot(r, hh), k1 = r / Math.hypot(r, hh);
      for (let k = 0; k < seg; k++) {
        const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
        pos.push(0, hh / 2, 0, Math.sin(a0) * r, -hh / 2, Math.cos(a0) * r, Math.sin(a1) * r, -hh / 2, Math.cos(a1) * r);
        nor.push(Math.sin(am) * k0, k1, Math.cos(am) * k0, Math.sin(a0) * k0, k1, Math.cos(a0) * k0, Math.sin(a1) * k0, k1, Math.cos(a1) * k0);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
    };
    const pineA = KG.merge([
      P(new THREE.CylinderGeometry(0.22, 0.32, 3.2, 4, 1, true), LH(0x4a3626), 0, 1.6, 0),
      P(cone(2.6, 5.2, 7), LH(0x24472b), 0, 5.0, 0),
      P(cone(2.0, 4.6, 7), LH(0x2a5231), 0, 7.7, 0, 0, 0.45),
      P(cone(1.3, 3.8, 7), LH(0x305a36), 0, 10.3, 0, 0, 0.9)
    ]);
    const pineB = KG.merge([
      P(new THREE.CylinderGeometry(0.2, 0.28, 2.2, 4, 1, true), LH(0x4a3626), 0, 1.1, 0),
      P(cone(2.9, 6.0, 8), LH(0x2b4a26), 0, 4.6, 0),
      P(cone(1.9, 4.2, 8), LH(0x35582d), 0, 7.6, 0, 0, 0.4)
    ]);
    const tA = [], tB = [], SP = low ? 10.5 : 7.4, RMAX = 250;
    for (let z = bz0 - RMAX; z < bz1 + RMAX; z += SP) for (let x = bx0 - RMAX; x < bx1 + RMAX; x += SP) {
      const px = x + (rnd() - 0.5) * SP * 0.9, pz = z + (rnd() - 0.5) * SP * 0.9, d = df(px, pz);
      if (d < 25 || d > RMAX) continue;
      const pr = d < 42 ? 0.45 : d < 140 ? 0.92 : 0.35 * (1 - (d - 140) / (RMAX - 140)) + 0.1;
      if (rnd() > pr) continue;
      if (blocked(px, pz, 2) || inLake(px, pz, 6)) continue;
      (rnd() < 0.62 ? tA : tB).push([px, pz, 0.75 + rnd() * 0.65, rnd() * 6.28, 0.82 + rnd() * 0.3]);
    }
    const treeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const trees = (geo, list) => {
      const m = new THREE.InstancedMesh(geo, treeMat, list.length), o = new THREE.Object3D(), c = new THREE.Color();
      list.forEach(([x, z, s, r, v], k) => { o.position.set(x, 0, z); o.rotation.set(0, r, 0); o.scale.set(s * (0.9 + v * 0.15), s * (0.85 + v * 0.3), s * (0.9 + v * 0.15)); o.updateMatrix(); m.setMatrixAt(k, o.matrix); c.setRGB(v, v * (0.98 + rnd() * 0.06), v * 0.95); m.setColorAt(k, c); });
      m.receiveShadow = true; m.frustumCulled = false; return add(m);
    };
    trees(pineA, tA); trees(pineB, tB);

    /* ---- rolling hills on the horizon ---- */
    { const R = [430, 560, 720, 880, 1080], H = [-2, 26, 64, 52, 10], SEG = 96, pos = [], col = [], idx = [], cA = lin(0x34552f), cB = lin(0x4f6f52), c = new THREE.Color();
      for (let r = 0; r < R.length; r++) for (let k = 0; k <= SEG; k++) {
        const a = k / SEG * Math.PI * 2, n = 0.55 + 0.45 * Math.sin(a * 3 + r) * Math.sin(a * 7 + 1.3) + 0.25 * Math.sin(a * 13 + r * 2), y = H[r] * Math.max(0.15, n);
        pos.push(CX + Math.cos(a) * R[r] * (1 + 0.06 * Math.sin(a * 5)), y, CZ + Math.sin(a) * R[r]); c.copy(cA).lerp(cB, r / (R.length - 1)); col.push(c.r, c.g, c.b);
      }
      for (let r = 0; r < R.length - 1; r++) for (let k = 0; k < SEG; k++) { const a = r * (SEG + 1) + k, b = a + 1, d = a + SEG + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
      const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); hg.setIndex(idx); hg.computeVertexNormals();
      var hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); add(new THREE.Mesh(hg, hillMat));
    }

    /* ---- bake structures, crowd, boards, lamps ---- */
    const baked = add(bakeMeshes([S], World.scene)); baked.castShadow = true; baked.receiveShadow = true;
    S.traverse(x => { if (x.geometry) x.geometry.dispose(); });
    const crowdTex = World.ctex(512, 256, (g, w, h) => {
      g.fillStyle = '#2b3140'; g.fillRect(0, 0, w, h);
      const pal = ['#f2f2f0', '#0a1d4a', '#ffd34d', '#c23b3b', '#1f4fa8', '#e8e2d6', '#3b4252', '#2f8f5b'];
      for (let r = 0; r < 8; r++) for (let x = 2; x < w; x += 7 + Math.random() * 3) {
        if (Math.random() < 0.12) continue; const y = r * 32 + 10;
        g.fillStyle = pal[Math.random() * pal.length | 0]; g.fillRect(x, y + 6, 6, 12);
        g.fillStyle = ['#e9c3a0', '#b98563', '#7a5236', '#f0d0b0'][Math.random() * 4 | 0]; g.beginPath(); g.arc(x + 3, y + 3, 3, 0, 7); g.fill();
      }
    });
    const crowdMat = new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 1, emissive: 0xffffff, emissiveMap: crowdTex, emissiveIntensity: 0 });
    add(new THREE.Mesh(KG.mergeIdx(crowdG), crowdMat));
    const adTex = World.ctex(1024, 512, (g, w, hh) => {
      BRANDS.forEach(([name, bg, fg], k) => {
        const x = (k & 1) * 512, y = (k >> 1) * 128; g.fillStyle = bg; g.fillRect(x, y, 512, 128);
        g.fillStyle = fg; g.fillRect(x, y + 118, 512, 4);
        g.font = `italic 900 ${name.length > 10 ? 56 : 66}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x + 256, y + 62);
      });
    });
    const adMat = new THREE.MeshStandardMaterial({ map: adTex, roughness: 0.55, emissive: 0xffffff, emissiveMap: adTex, emissiveIntensity: 0.08 });
    if (adG.length) add(new THREE.Mesh(KG.mergeIdx(adG), adMat));
    const inst = (list, m) => {
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, list.length), o = new THREE.Object3D(), c = new THREE.Color();
      list.forEach(([x, y, z, sx, sy, sz, ry, hex], k) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); im.setMatrixAt(k, o.matrix); im.setColorAt(k, c.setHex(hex).convertSRGBToLinear()); });
      im.frustumCulled = false; return add(im);
    };
    // night: warm pools of light on the asphalt under the poles (additive, only drawn after dark)
    const poolTex = World.ctex(128, 128, (g, w, hh) => { const gr = g.createRadialGradient(w / 2, hh / 2, 0, w / 2, hh / 2, w / 2); gr.addColorStop(0, 'rgba(255,236,200,1)'); gr.addColorStop(0.45, 'rgba(255,226,180,0.55)'); gr.addColorStop(1, 'rgba(255,220,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, hh); });
    const pq = pools.map(([x, z, r]) => { const q = new THREE.PlaneGeometry(r * 2, r * 2); q.rotateX(-Math.PI / 2); q.translate(x, 0.118, z); return q; });
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 });
    const poolM = pq.length ? add(new THREE.Mesh(KG.mergeIdx(pq), poolMat)) : null; if (poolM) poolM.renderOrder = 4;
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffffff }), winMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    inst(lamps, lampMat); inst(wins, winMat);
    ev._forest = { nv: -1, dimM: [[groundMat, 0.5], [treeMat, 0.62], [hillMat, 0.8], [baked.material, 0.35]], poolMat, poolM, lampMat, winMat, adMat, crowdMat, lampOff: lin(0xb8bcc2), lampOn: new THREE.Color(1, 1, 1).multiplyScalar(7), winOff: lin(0x3a4656), winOn: new THREE.Color(1, 1, 1).multiplyScalar(1.7) };
    def.update(ev, 0);
  }

  /* a board quad facing yaw ry (local +z), atlas tile k (2 x 4 grid) */
  function adQuad(list, x, y, z, ry, w, hgt, k) {
    const q = new THREE.PlaneGeometry(w, hgt), u0 = (k & 1) * 0.5, v1 = 1 - (k >> 1) * 0.25, v0 = v1 - 0.25, uv = q.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.25);
    q.rotateY(ry); q.translate(x, y, z); list.push(q);
  }
})();
