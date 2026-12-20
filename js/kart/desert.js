'use strict';
/* Kart circuit: Desert Oasis — a modern desert GP around an oasis lagoon (see docs/KART_CIRCUITS.md)
   Main straight (pits) -> high-speed double left -> the longest straight, under the glowing hotel vault ->
   tight two-hairpin switchback -> esses -> chicane -> a long left that wraps round the lagoon -> onto the straight. */
(() => {
  /* ---- layout: a turtle path (straights + constant-radius arcs), closed by stretching the back straight and the lagoon exit ---- */
  const PATH = [
    ['S', 200],                                   // main straight (pit)
    ['L', 62, 70], ['S', 40], ['L', 48, 110],     // T1-T2: high-speed double left
    ['S', 330, 'back'],                           // the long back straight
    ['L', 13, 180],                               // T3 hairpin
    ['S', 60],
    ['R', 13, 180],                               // T4 hairpin (stadium switchback)
    ['S', 46], ['L', 24, 90],                     // T5
    ['S', 26], ['L', 34, 45], ['R', 34, 90], ['L', 34, 45],    // esses
    ['S', 34], ['R', 22, 28], ['L', 22, 56], ['R', 22, 28],    // chicane
    ['S', 24], ['L', 46, 180],                    // lagoon wrap
    ['S', 40, 'north'], ['R', 30, 90], ['S', 40]  // onto the main straight
  ];
  /* the venue sits 600 m east of the (hidden) stadium so its analytic stand shadow (world.js) can never reach it */
  const OX = 600, X0 = OX - 60;
  function walk(adj) {
    let x = X0, z = 0, a = 0; const pts = [];
    const push = () => pts.push([+x.toFixed(2), +z.toFixed(2)]);
    for (const sg of PATH) {
      if (sg[0] === 'S') {
        const len = sg[1] + (adj[sg[2]] || 0), n = Math.max(1, Math.round(len / 22));
        for (let k = 0; k < n; k++) { x += Math.cos(a) * len / n; z += Math.sin(a) * len / n; push(); }
      } else {
        const R = sg[1], th = sg[2] * Math.PI / 180, sgn = sg[0] === 'L' ? -1 : 1, n = Math.max(2, Math.round(R * th / Math.min(9, R * 0.55)));
        for (let k = 0; k < n; k++) {
          const da = sgn * th / n, cx = x - Math.sin(a) * R * sgn, cz = z + Math.cos(a) * R * sgn;
          a += da; x = cx + Math.sin(a) * R * sgn; z = cz - Math.cos(a) * R * sgn; push();
        }
      }
    }
    return pts;
  }
  let adj = {};
  for (let it = 0; it < 2; it++) { const p = walk(adj), e = p[p.length - 1]; adj = { back: (adj.back || 0) + (e[0] - X0), north: (adj.north || 0) + e[1] }; }
  const CP = walk(adj); CP.pop();                 // last point == first; drop the duplicate (closed loop)
  CP.unshift(CP.pop());

  /* ---- venue geometry (world metres) ---- */
  const LAG = { x: OX - 176, z: 125, rx: 22, rz: 52 };                         // oasis lagoon (inside the lagoon wrap)
  const lagR = (a) => 1 + 0.08 * Math.sin(a * 3 + 0.6) + 0.05 * Math.sin(a * 5 + 2.1);
  const inLag = (x, z, m) => { const dx = (x - LAG.x) / (LAG.rx + m), dz = (z - LAG.z) / (LAG.rz + m), a = Math.atan2(-dz, dx); return Math.hypot(dx, dz) < lagR(a); };
  const VAULT = { x0: OX - 45, x1: OX + 75, z0: -202, z1: -88, h: 30 };             // hotel vault over the back straight (z = -143)
  const vaultZ = (u, v) => { const bul = Math.sin(Math.PI * u), z0 = VAULT.z0 + 10 * (1 - bul), z1 = VAULT.z1 - 8 * (1 - bul); return z0 + (z1 - z0) * v; };
  const HOTEL = [[OX - 30, OX + 62, -127, -109, 16], [OX - 30, OX + 62, -182, -160, 21]];     // [x0, x1, z0, z1, height]
  const BRIDGE = [OX + 12, OX + 28, -160, -127, 9.5, 13.5];                           // link bridge over the track: x0, x1, z0, z1, y0, y1 (clear 9.5 m)
  const STANDS = [                                                          // [cx, cz, length, yaw] (local -z faces the track)
    [OX - 58, 18, 70, 0], [OX + 34, 18, 70, 0],                                      // main straight, opposite the pits
    [OX - 246, -112, 64, -Math.PI / 2], [OX + 238, -88, 62, Math.PI / 2],            // switchback, T1-T2
    [OX - 176, 218, 54, 0]                                                      // lagoon wrap (south)
  ];
  const PIT = { x0: OX - 72, x1: OX + 112 };
  const clear = [];                                                         // footprints kept free of towers / palms
  HOTEL.forEach(h => clear.push([h[0] - 4, h[1] + 4, h[2] - 4, h[3] + 4]));
  clear.push([PIT.x0 - 22, PIT.x1 + 4, -50, -6]);
  STANDS.forEach(s => { const c = Math.abs(Math.cos(s[3])) > 0.5, hl = s[2] / 2 + 4; const o = [Math.sin(s[3]) * 8, Math.cos(s[3]) * 8]; clear.push(c ? [s[0] - hl, s[0] + hl, s[1] + o[1] - 13, s[1] + o[1] + 13] : [s[0] - o[0] - 13, s[0] - o[0] + 13, s[1] - hl, s[1] + hl]); });
  const inClear = (x, z) => clear.some(r => x > r[0] && x < r[1] && z > r[2] && z < r[3]);
  const inVault = (x, z, m) => x > VAULT.x0 - m && x < VAULT.x1 + m && z > VAULT.z0 - m && z < VAULT.z1 + m;

  KTRACKS.add({
    id: 'desert', key: 'kart_desert', name: 'Desert Oasis', title: 'DESERT OASIS', icon: '🏜️', laps: 3, venue: 'open', nightDim: 0.45,
    desc: 'A huge straight under the hotel vault into a tight switchback, then round the lagoon. Drift the hairpins for turbos.',
    sub: 'Flat out · switchback · lagoon',
    CP, FIN: [OX - 10, 0], HW: 5.2, runoff: 6,
    bound: (x, z) => inLag(x, z, 3),
    pit: (x, z) => Math.abs(z) < 3 && x > PIT.x0 && x < PIT.x1,
    pitWall: (x, z, HW) => Math.abs(z) < 3 && x > PIT.x0 - 2 && x < PIT.x1 + 2 ? HW + 1.3 : null,
    strips: [[OX + 60, 0], [OX + 40, -143], [OX - 130, 90]],
    intro: { orbit: { cx: OX - 5, cz: 30, rx: 330, rz: 260, y: 120 }, corners: [[OX - 180, -117], [OX - 176, 201]] },

    /* pit lane, garages and the control tower structure (baked into one draw call by the core) */
    pitProps(ev, g, box, T) {
      const HW = T.HW, zw = -(HW + 1.3), x0 = PIT.x0, x1 = PIT.x1, L = x1 - x0, cx = (x0 + x1) / 2;
      box(g, L + 8, 0.03, 6.6, 0x3a3d44, cx, 0.02, zw - 3.6);                       // pit lane
      box(g, L + 8, 0.035, 0.18, 0xf2f2f2, cx, 0.025, zw - 6.8);                    // pit lane line
      box(g, L + 30, 0.04, 30, 0x9a948a, cx - 8, 0.01, zw - 22);                     // paddock plaza
      const bays = 14, bw = L / bays, cols = [0x16a7a3, 0xe8622c, 0x2a5bd7, 0xf2c230, 0xd9dde2];
      const gz = zw - 7.2;                                                          // garage front
      box(g, L, 4.4, 8, 0xe9ebee, cx, 2.2, gz - 4);                                 // garage block
      box(g, L + 2, 0.35, 11, 0xf6f7f8, cx, 8.9, gz - 4.4);                         // roof slab (overhang)
      box(g, L + 2, 0.5, 0.5, 0x16a7a3, cx, 8.6, gz + 1.0);                         // teal fascia
      box(g, L, 0.25, 9.2, 0xd5d8dc, cx, 4.55, gz - 4.2);                           // floor slab between storeys
      for (let b = 0; b < bays; b++) {
        const bx = x0 + bw * (b + 0.5);
        box(g, bw - 1.2, 3.4, 0.1, 0x1a1d22, bx, 1.7, gz + 0.02);                    // open door
        box(g, bw - 1.2, 0.35, 0.12, cols[b % 5], bx, 3.6, gz + 0.04);              // team header
        box(g, 0.5, 4.4, 0.6, 0xf4f5f6, bx - bw / 2, 2.2, gz + 0.1);                // pillar
        box(g, 0.9, 1.1, 0.7, cols[b % 5], bx - 1.6, 0.55, gz + 1.2);                // tool chest
        box(g, 1.6, 0.04, 2.4, cols[b % 5], bx + 0.8, 0.05, zw - 3.2);               // pit box marking
      }
      // control tower (west end): slim core, fins, pod on top (glazing added in scenery)
      const tx = x0 - 12, tz = zw - 18;
      box(g, 4.2, 30, 4.2, 0xeef0f2, tx, 15, tz);
      box(g, 0.6, 32, 7, 0xdfe3e7, tx - 2.6, 16, tz);
      box(g, 0.6, 32, 7, 0xdfe3e7, tx + 2.6, 16, tz);
      const cyl = (rt, rb, hh, y, c) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, hh, 28), new THREE.MeshStandardMaterial({ color: c })); m.position.set(tx, y, tz); g.add(m); };
      cyl(8.5, 6, 1.2, 30.6, 0xf2f3f5); cyl(6.5, 9, 1.0, 35.2, 0xf6f7f8); cyl(0.12, 0.3, 10, 40.5, 0xc9ced4);
    },

    scenery(ev, h) {
      const T = h.T, HW = T.HW, add = h.add, W = T.w, lo = World.quality === 'low';
      const M = (o) => new THREE.MeshStandardMaterial(o);
      const st = ev._desert = { t: 0, dims: [] };
      const dim = (m, r, g, b) => { st.dims.push([m, m.color.clone(), new THREE.Color(r, g, b)]); return m; };
      let seed = 20261220; const srand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      // ---------- distance to the circuit (coarse) ----------
      const sub = []; for (let i = 0; i < T.N; i += 3) sub.push(T.X[i], T.Z[i]);
      const poly = CP, inside = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
      const dTrack = (x, z, cap) => { let b = cap * cap; for (let k = 0; k < sub.length; k += 2) { const dx = sub[k] - x, dz = sub[k + 1] - z, d = dx * dx + dz * dz; if (d < b) b = d; } return Math.sqrt(b); };

      // ---------- ground: flat sand around the circuit rising into dunes (one mesh) ----------
      {
        const sandTex = World.ctex(256, 256, (g, w, hh) => {
          g.fillStyle = '#d8b27c'; g.fillRect(0, 0, w, hh);
          for (let i = 0; i < 5000; i++) { const v = Math.random(); g.fillStyle = v > 0.5 ? `rgba(255,236,200,${0.15 + Math.random() * 0.2})` : `rgba(150,105,60,${0.1 + Math.random() * 0.15})`; g.fillRect(Math.random() * w, Math.random() * hh, 1.5, 1.5); }
          g.strokeStyle = 'rgba(140,96,52,0.10)'; g.lineWidth = 2;
          for (let y = 0; y < hh; y += 11) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / w * Math.PI * 4 + y) * 3); g.stroke(); }
        }, 1, 1);
        const cx = OX - 5, cz = 30, E = 2600, n = lo ? 70 : 104, dx = E / n;
        const pos = new Float32Array((n + 1) * (n + 1) * 3), col = new Float32Array((n + 1) * (n + 1) * 3), uv = new Float32Array((n + 1) * (n + 1) * 2);
        const cA = new THREE.Color(0xd9b07a), cB = new THREE.Color(0xc08650), cC = new THREE.Color(0xecd2a2), c = new THREE.Color();
        for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
          const k = j * (n + 1) + i, x = cx - E / 2 + i * dx, z = cz - E / 2 + j * dx;
          const d = inside(x, z) ? 0 : dTrack(x, z, 260), ramp = Math.min(1, Math.max(0, (d - 70) / 150)), sm = ramp * ramp * (3 - 2 * ramp);
          const r1 = Math.sin(x * 0.011 + Math.sin(z * 0.006) * 2.2 + z * 0.004), r2 = Math.sin(z * 0.017 - x * 0.006 + Math.cos(x * 0.004) * 1.7);
          const dune = (Math.pow(0.5 + 0.5 * r1, 2.2) * 30 + Math.pow(0.5 + 0.5 * r2, 3) * 16 + 4) * sm * (1 + Math.min(1, Math.max(0, (d - 400) / 600)) * 1.4);
          pos[k * 3] = x; pos[k * 3 + 1] = -0.02 + dune; pos[k * 3 + 2] = z; uv[k * 2] = x / 9; uv[k * 2 + 1] = z / 9;
          c.copy(cA).lerp(cB, Math.max(0, 0.5 - 0.5 * r1) * sm * 0.9).lerp(cC, Math.max(0, r2) * 0.35 * sm);
          if (d < 70) c.lerp(cC, 0.18);
          col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
        }
        const idx = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
        const gm = add(new THREE.Mesh(g, M({ map: sandTex, vertexColors: true, roughness: 0.95 }))); gm.receiveShadow = true; dim(gm.material, 0.2, 0.23, 0.36);
      }

      // runs of samples where ok(i) holds (wrapping not needed: ribbons may split at the line)
      const runsOf = (ok) => { const out = []; let a = -1; for (let i = 0; i <= T.N; i++) { const o = i < T.N && ok(i); if (o && a < 0) a = i; if (!o && a >= 0) { out.push([a, i]); a = -1; } } return out; };

      // ---------- run-off: bold striped band by the kerbs + slate run-off with pinstripes, both sides ----------
      {
        const rTex = World.ctex(128, 256, (g, w, hh) => {
          const hw = w / 2;
          for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#f1ede6' : '#16a7a3'; g.fillRect(0, k * hh / 4, hw, hh / 4); }
          g.fillStyle = '#3d4350'; g.fillRect(hw, 0, hw, hh);
          g.strokeStyle = '#e8622c'; g.lineWidth = 7;
          for (let k = -2; k < 6; k++) { g.beginPath(); g.moveTo(hw, k * 64); g.lineTo(w, k * 64 + hw * 0.9); g.stroke(); }
          g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(hw - 2, 0, 4, hh);
        });
        const rib = [], yR = 0.014;
        for (const sd of [1, -1]) {
          const B = sd > 0 ? T.bL : T.bR;
          const inner = () => sd * (HW + 0.36), mid = i => sd * Math.min(HW + 2.1, Math.max(HW + 0.36, B[i] - KC.wallHalf)), out = i => sd * Math.max(HW + 0.36, B[i] - KC.wallHalf);
          const colsL = [[inner, yR, 0], [mid, yR, 0.49], [mid, yR, 0.51], [out, yR, 1]];
          const cols = sd > 0 ? colsL : colsL.slice().reverse();
          runsOf(i => !(sd > 0 && T.PIT[i])).forEach(([a, b]) => rib.push(KG.ribbon(T, a, b, cols, 8, false)));
        }
        rib.forEach(g => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); });
        const rm = add(new THREE.Mesh(KG.mergeIdx(rib), M({ map: rTex, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -2 }))); rm.receiveShadow = true; dim(rm.material, 0.55, 0.58, 0.68);
      }

      // ---------- clean white walls behind the tyre barriers (+ debris fence on medium / high) ----------
      {
        const wTex = World.ctex(64, 256, (g, w, hh) => {
          g.fillStyle = '#f3f4f5'; g.fillRect(0, 0, w, hh);
          g.fillStyle = '#16a7a3'; g.fillRect(w * 0.04, 0, w * 0.1, hh);              // top accent (u ~ 0 at the top)
          g.fillStyle = '#c9cdd2'; g.fillRect(w * 0.86, 0, w * 0.14, hh);              // base
          g.fillStyle = 'rgba(0,0,0,0.08)'; for (let y = 0; y < hh; y += 64) g.fillRect(0, y, w, 2);
        });
        const walls = [], fence = [], WH = 1.3;
        for (const sd of [1, -1]) {
          const B = sd > 0 ? T.bL : T.bR, din = i => sd * (B[i] + KC.wallHalf + 0.05), dout = i => sd * (B[i] + KC.wallHalf + 0.35), dm = i => sd * (B[i] + KC.wallHalf + 0.2);
          const front = [[din, 0, 0.92], [din, WH, 0.02], [dout, WH, 0.0], [dout, 0, 0.92]];
          const cols = sd > 0 ? front : front.slice().reverse();
          runsOf(i => !(sd > 0 && T.PIT[i])).forEach(([a, b]) => {
            walls.push(KG.ribbon(T, a, b, cols, 16, false));
            if (!lo) fence.push(KG.ribbon(T, a, b, sd > 0 ? [[dm, WH, 0], [i => dm(i) + 0.001, WH + 2.6, 0.87]] : [[i => dm(i) - 0.001, WH + 2.2, 0.87], [dm, WH, 0]], 3, false));
          });
        }
        const wm = add(new THREE.Mesh(KG.mergeIdx(walls), M({ map: wTex, roughness: 0.7 }))); wm.receiveShadow = true; dim(wm.material, 0.6, 0.62, 0.7);
        if (fence.length) {
          const fTex = World.ctex(64, 64, (g, w, hh) => { g.clearRect(0, 0, w, hh); g.fillStyle = 'rgba(70,78,88,0.2)'; g.fillRect(0, 0, w, hh); g.fillStyle = 'rgba(70,78,88,0.12)'; for (let i = 0; i < hh; i += 4) g.fillRect(0, i, w, 1); g.fillStyle = '#4a515a'; g.fillRect(0, 0, 3, hh); g.fillRect(0, 0, w, 3); }, 1, 1);
          add(new THREE.Mesh(KG.mergeIdx(fence), new THREE.MeshBasicMaterial({ map: fTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xbfc4ca })));
        }
      }

      // ---------- lagoon: turquoise water, a white beach ring ----------
      {
        const n = 64, P = [], C = [], idx = [];
        const deep = new THREE.Color(0x0a7686), shal = new THREE.Color(0x46dccb);
        P.push(LAG.x, 0.012, LAG.z); C.push(deep.r, deep.g, deep.b);
        for (let r = 1; r <= 3; r++) for (let k = 0; k < n; k++) {
          const a = k / n * Math.PI * 2, f = r / 3 * lagR(a), c = deep.clone().lerp(shal, Math.pow(r / 3, 2.2));
          P.push(LAG.x + Math.cos(a) * LAG.rx * f, 0.012, LAG.z - Math.sin(a) * LAG.rz * f); C.push(c.r, c.g, c.b);
        }
        for (let k = 0; k < n; k++) idx.push(0, 1 + k, 1 + (k + 1) % n);
        for (let r = 1; r < 3; r++) for (let k = 0; k < n; k++) { const a = 1 + (r - 1) * n + k, b = 1 + (r - 1) * n + (k + 1) % n, c2 = a + n, d = b + n; idx.push(a, c2, b, b, c2, d); }
        const wTex = World.ctex(256, 256, (g, w, hh) => {
          g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, w, hh);
          for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.3})`; g.lineWidth = 1 + Math.random() * 1.5; const x = Math.random() * w, y = Math.random() * hh; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 10, y - 6, x + 22, y + Math.random() * 4); g.stroke(); }
        }, 1, 1);
        const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); wg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
        const uv = []; for (let i = 0; i < P.length; i += 3) uv.push(P[i] / 14, P[i + 2] / 14); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        wg.setIndex(idx); wg.computeVertexNormals();
        const wn = wg.attributes.normal; for (let i = 0; i < wn.count; i++) wn.setXYZ(i, 0, 1, 0);
        st.waterTex = wTex;
        const wm = add(new THREE.Mesh(wg, M({ map: wTex, vertexColors: true, roughness: 0.12, metalness: 0.35, emissive: 0x0a6f78, emissiveIntensity: 0.25, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3 })));
        wm.receiveShadow = true; st.waterMat = wm.material; dim(wm.material, 0.5, 0.6, 0.7);
        const bp = [], bc = [], bi = [], ring = [[-0.6, new THREE.Color(0xc9b48c)], [5.5, new THREE.Color(0xf2e2bf)], [10, new THREE.Color(0xe0c592)]];
        for (let k = 0; k <= n; k++) {
          const a = k / n * Math.PI * 2, f = lagR(a);
          for (const [m, cc] of ring) { bp.push(LAG.x + Math.cos(a) * (LAG.rx * f + m), 0.004, LAG.z - Math.sin(a) * (LAG.rz * f + m)); bc.push(cc.r, cc.g, cc.b); }
        }
        for (let k = 0; k < n; k++) for (let r = 0; r < 2; r++) { const a = k * 3 + r, b = a + 1, c2 = a + 3, d = c2 + 1; bi.push(a, b, c2, c2, b, d); }
        const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3)); bg.setIndex(bi); bg.computeVertexNormals();
        const bn = bg.attributes.normal; for (let i = 0; i < bn.count; i++) bn.setXYZ(i, 0, 1, 0);
        const bm = add(new THREE.Mesh(bg, M({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1 }))); bm.receiveShadow = true; dim(bm.material, 0.26, 0.3, 0.44);
      }

      // ---------- structures: hotel blocks, bridge, stands, marina, billboard frames (baked: one draw call) ----------
      const prop = new THREE.Group(), box = h.box;
      const winList = [], ledList = [], seatList = [], boards = [];
      // window boxes: side faces tiled with the window atlas (4 x 4 windows per tile), caps on a solid pixel
      const winBox = (w, hh, d, x, y, z, cell) => {
        const g = new THREE.BoxGeometry(w, hh, d), uv = g.attributes.uv, cw = cell || 6;
        const dims = [[d, hh], [d, hh], [0, 0], [0, 0], [w, hh], [w, hh]];
        for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; if (!dims[f][0]) uv.setXY(i, 0.005, 0.995); else uv.setXY(i, uv.getX(i) * dims[f][0] / (cw * 4), uv.getY(i) * dims[f][1] / 14); }
        g.translate(x, y, z); winList.push(g); return g;
      };
      const led = (w, hh, d, x, y, z) => { const g = new THREE.BoxGeometry(w, hh, d); g.translate(x, y, z); ledList.push(g); };
      // hotel: two glazed blocks with white floor bands, a glass link bridge over the straight
      HOTEL.forEach(([x0, x1, z0, z1, hh]) => {
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = x1 - x0, D = z1 - z0;
        winBox(L, hh - 1, D, cx, (hh - 1) / 2 + 1, cz, 1.8);
        box(prop, L + 1.2, 1.0, D + 1.2, 0xf4f5f6, cx, 0.5, cz);
        box(prop, L + 2.5, 0.6, D + 2.5, 0xf6f7f8, cx, hh + 0.3, cz);
        for (let f = 1; f < 4; f++) box(prop, L + 0.6, 0.35, D + 0.6, 0xeef0f2, cx, 1 + f * (hh - 1) / 4, cz);
        led(L + 2.6, 0.22, 0.22, cx, hh + 0.65, z1 + 1.25); led(L + 2.6, 0.22, 0.22, cx, hh + 0.65, z0 - 1.25);
      });
      {
        const [x0, x1, z0, z1, y0, y1] = BRIDGE, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
        winBox(x1 - x0, y1 - y0, z1 - z0, cx, (y0 + y1) / 2, cz, 1.2);
        box(prop, x1 - x0 + 1, 0.6, z1 - z0, 0xf4f5f6, cx, y0 - 0.3, cz);
        box(prop, x1 - x0 + 1, 0.5, z1 - z0, 0xf4f5f6, cx, y1 + 0.25, cz);
        led(0.25, 0.2, z1 - z0, x0 - 0.4, y0 - 0.55, cz); led(0.25, 0.2, z1 - z0, x1 + 0.4, y0 - 0.55, cz);
      }
      // the vault: a sweeping lattice shell over both blocks and the straight (open at the ends)
      {
        const nu = lo ? 24 : 40, nv = lo ? 16 : 26, P = [], U = [], I = [];
        for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
          const u = a / nu, v = b / nv, x = VAULT.x0 + (VAULT.x1 - VAULT.x0) * u, bul = Math.sin(Math.PI * u);
          const y = (VAULT.h + 5 * bul) * Math.pow(Math.sin(Math.PI * v), 0.55) * (0.93 + 0.07 * Math.cos(u * 9 + v * 3));
          P.push(x, y, vaultZ(u, v)); U.push(u * 14, v * 10);
        }
        for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const i = a * (nv + 1) + b, j = i + nv + 1; I.push(i, i + 1, j, j, i + 1, j + 1); }
        const vg = new THREE.BufferGeometry(); vg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); vg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); vg.setIndex(I); vg.computeVertexNormals();
        const lTex = World.ctex(128, 128, (g, w, hh) => {
          g.clearRect(0, 0, w, hh); g.strokeStyle = '#fff'; g.lineWidth = 15;
          g.beginPath(); g.moveTo(0, 0); g.lineTo(w, hh); g.moveTo(w, 0); g.lineTo(0, hh); g.stroke();
          g.lineWidth = 8; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, hh); g.stroke();
        }, 1, 1);
        const vm = add(new THREE.Mesh(vg, M({ color: 0xeef1f4, map: lTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.35, metalness: 0.5, emissive: 0xffffff, emissiveMap: lTex, emissiveIntensity: 0.0 })));
        vm.castShadow = true; st.vaultMat = vm.material;
        const vy = (u, v) => (VAULT.h + 5 * Math.sin(Math.PI * u)) * Math.pow(Math.sin(Math.PI * v), 0.55) * (0.93 + 0.07 * Math.cos(u * 9 + v * 3));
        for (const u of [0, 1]) {
          const pts = []; for (let b = 0; b <= 24; b++) { const v = b / 24; pts.push(new THREE.Vector3(VAULT.x0 + (VAULT.x1 - VAULT.x0) * u, vy(u, v), vaultZ(u, v))); }
          const cur = new THREE.CatmullRomCurve3(pts);
          prop.add(new THREE.Mesh(new THREE.TubeGeometry(cur, 48, 0.9, 8, false), new THREE.MeshStandardMaterial({ color: 0xf4f5f6 })));
          const lp = pts.map(p => new THREE.Vector3(p.x + (u ? 0.75 : -0.75), p.y - 0.5, p.z));
          ledList.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lp), 48, 0.22, 5, false));
        }
        for (const v of [0, 1]) for (let a = 0; a <= 6; a++) { const u = a / 6; box(prop, 2.4, 1.4, 2.4, 0xf4f5f6, VAULT.x0 + (VAULT.x1 - VAULT.x0) * u, 0.7, vaultZ(u, v)); }
      }
      // grandstands: concrete tiers (baked), seat slope (textured), shade canopy on masts, LED edge, a board on top
      STANDS.forEach(([cx, cz, L, yaw], k) => {
        const s = new THREE.Group(); s.position.set(cx, 0, cz); s.rotation.y = yaw; prop.add(s);
        const rows = 11, rd = 1.25, rh = 0.62, D = rows * rd, rise = rows * rh;
        box(s, L, 1.4, 1.2, 0xe9ebee, 0, 0.7, 0.6);
        for (let r = 0; r < rows; r++) box(s, L, 1.4 + r * rh, rd, 0xc9cdd2, 0, (1.4 + r * rh) / 2, 1.2 + r * rd + rd / 2);
        box(s, L + 0.8, 1.4 + rise + 2.5, 0.6, 0xe9ebee, 0, (1.4 + rise + 2.5) / 2, 1.5 + D);
        for (const e of [-1, 1]) box(s, 0.6, 1.4 + rise + 1.2, D + 1.4, 0xeef0f2, e * (L / 2 + 0.3), (1.4 + rise + 1.2) / 2, 0.8 + D / 2);
        const top = 1.4 + rise + 6.5, nm = Math.round(L / 14);
        for (let m = 0; m <= nm; m++) box(s, 0.45, top, 0.45, 0xd5d9de, -L / 2 + m * L / nm, top / 2, 2.2 + D);
        const roof = box(s, L + 3, 0.3, D + 4, 0xf7f8f9, 0, top - 1.2, D / 2 + 0.2); roof.rotation.x = -0.09;
        const toW = (g) => { g.rotateY(yaw); g.translate(cx, 0, cz); return g; };
        const g = new THREE.PlaneGeometry(L - 0.4, Math.hypot(D, rise), Math.max(1, Math.round(L / 6)), 1);
        const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * L / 12, uv.getY(i));
        g.rotateX(-Math.PI / 2 - Math.atan2(rise, D)); g.translate(0, 1.4 + rise / 2 + 0.06, 1.2 + D / 2); seatList.push(toW(g));
        const lg = new THREE.BoxGeometry(L + 3, 0.2, 0.2); lg.translate(0, top - 1.2 - (D / 2 + 2.2) * 0.09 - 0.22, -1.75); ledList.push(toW(lg));
        const bo = new THREE.Vector3(0, 0, 1.5 + D - 0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        boards.push([cx + bo.x, cz + bo.z, yaw + Math.PI, (k + 3) % 8, top + 1.9, 1.6]);
        for (const e of [-4.5, 4.5]) box(s, 0.3, 2.6, 0.3, 0x9aa1a9, e, top - 0.2, 1.5 + D - 0.45);
        box(s, 13.2, 3.5, 0.16, 0x1c2026, 0, top + 1.9, 1.5 + D - 0.48);
      });
      // marina: boardwalk on the east shore, finger piers, harbour office
      const bwx = LAG.x + LAG.rx * 0.98 - 1.5;
      {
        box(prop, 3, 0.3, 70, 0xb58d62, bwx, 0.15, LAG.z);
        for (let k = 0; k < 6; k++) box(prop, 9, 0.25, 1.4, 0xb58d62, bwx - 5.5, 0.14, LAG.z - 25 + k * 10);
        box(prop, 8, 3.2, 12, 0xf4f5f6, bwx + 9, 1.6, LAG.z - 40);
        box(prop, 9, 0.3, 13, 0x16a7a3, bwx + 9, 3.35, LAG.z - 40);
        winBox(8.12, 1.8, 12.12, bwx + 9, 1.8, LAG.z - 40, 0.8);
      }
      // trackside billboards at the braking zones
      [[110, -1], [135, 1], [470, -1], [640, -1], [700, 1], [712, -1], [880, 1], [1010, -1], [1180, 1], [1300, 1], [1420, -1], [300, 1]].forEach(([s, sd], k) => {
        const i = W(Math.round(s / T.ds)), B = sd > 0 ? T.bL[i] : T.bR[i], d = sd * (B + KC.wallHalf + 2.2);
        const x = T.X[i] + T.TZ[i] * d, z = T.Z[i] - T.TX[i] * d; if (inLag(x, z, 2) || (T.PIT[i] && sd > 0) || inClear(x, z)) return;
        const yaw = T.H[i] + (sd > 0 ? -Math.PI / 2 : Math.PI / 2);
        const f = new THREE.Group(); f.position.set(x, 0, z); f.rotation.y = yaw; prop.add(f);
        box(f, 0.25, 2.2, 0.25, 0x9aa1a9, -3.2, 1.1, -0.2); box(f, 0.25, 2.2, 0.25, 0x9aa1a9, 3.2, 1.1, -0.2);
        box(f, 8.4, 2.3, 0.18, 0x1c2026, 0, 2.95, -0.12);
        boards.push([x, z, yaw, k % 8, 2.95, 1]);
      });
      const baked = add(bakeMeshes([prop], World.scene)); baked.castShadow = true; baked.receiveShadow = true; dim(baked.material, 0.5, 0.53, 0.66);
      prop.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); });

      // pit building upper glass + control tower glazing (window material), LED edges
      {
        const zw = -(HW + 1.3), gz = zw - 7.2, tx = PIT.x0 - 12, tz = zw - 18, L = PIT.x1 - PIT.x0;
        winBox(L, 3.8, 8.6, (PIT.x0 + PIT.x1) / 2, 6.6, gz - 4.4, 1.4);
        const cg = new THREE.CylinderGeometry(7.6, 8.2, 3.6, 28, 1, true), uv = cg.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 8, uv.getY(i) * 3.6 / 14);
        cg.translate(tx, 33, tz); winList.push(cg);
        led(L + 2, 0.18, 0.18, (PIT.x0 + PIT.x1) / 2, 9.05, gz + 1.3);
        const rg = new THREE.TorusGeometry(8.6, 0.16, 6, 40); rg.rotateX(Math.PI / 2); rg.translate(tx, 31.3, tz); ledList.push(rg);
      }
      {
        const glass = World.ctex(256, 256, (g, w, hh) => {
          g.fillStyle = '#e4e7eb'; g.fillRect(0, 0, w, hh);
          for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const gr = g.createLinearGradient(0, r * 64, 0, r * 64 + 56); gr.addColorStop(0, '#7f9fb8'); gr.addColorStop(1, '#2b4056'); g.fillStyle = gr; g.fillRect(c * 64 + 3, r * 64 + 8, 58, 52); }
          g.fillStyle = '#e4e7eb'; g.fillRect(0, 0, 6, 6);
        });
        const lit = World.ctex(256, 256, (g, w, hh) => {
          g.fillStyle = '#000'; g.fillRect(0, 0, w, hh);
          for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { const q = Math.random(); if (q < 0.25) continue; const v = 90 + Math.random() * 150 | 0, x = c * 64 + 3, y = r * 64 + 8; const gr = g.createLinearGradient(0, y, 0, y + 52); gr.addColorStop(0, q < 0.45 ? `rgb(${v * 0.8 | 0},${v * 0.9 | 0},${v})` : `rgb(${v},${v * 0.78 | 0},${v * 0.5 | 0})`); gr.addColorStop(1, `rgb(${v * 0.35 | 0},${v * 0.28 | 0},${v * 0.2 | 0})`); g.fillStyle = gr; g.fillRect(x, y, 58, 52); }
          g.fillStyle = '#000'; g.fillRect(0, 0, 6, 6);
        });
        const wm = add(new THREE.Mesh(KG.mergeIdx(winList), M({ map: glass, roughness: 0.25, metalness: 0.4, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0.05 })));
        wm.castShadow = true; wm.receiveShadow = true; st.winMat = wm.material;
      }
      {
        const sTex = World.ctex(256, 128, (g, w, hh) => {
          g.fillStyle = '#2a3340'; g.fillRect(0, 0, w, hh);
          const rows = 11, rh = hh / rows, crowd = ['#f2f2f2', '#16a7a3', '#e8622c', '#2a5bd7', '#f2c230', '#1c1c1c', '#c94a4a', '#e5d5b5'];
          for (let r = 0; r < rows; r++) {
            g.fillStyle = r % 2 ? '#16a7a3' : '#138f8c'; g.fillRect(0, r * rh + rh * 0.55, w, rh * 0.45);
            for (let x = 2; x < w; x += 6) if (Math.random() < 0.72) { g.fillStyle = crowd[Math.random() * crowd.length | 0]; g.fillRect(x, r * rh + rh * 0.2, 4, rh * 0.55); g.fillStyle = '#d9a982'; g.fillRect(x + 1, r * rh + 0.5, 2.5, rh * 0.25); }
          }
        });
        const sm = add(new THREE.Mesh(KG.mergeIdx(seatList), M({ map: sTex, roughness: 0.9 }))); sm.receiveShadow = true; dim(sm.material, 0.6, 0.6, 0.7);
      }
      // billboards (original names)
      {
        const names = ['SOLARIQ', 'DUNEFORGE', 'AZURINE', 'MIRAQ', 'OASIRA', 'VELOXA', 'SANDLINE', 'HALO NINE'];
        const bg = ['#0f1b2d', '#16a7a3', '#f1ede6', '#e8622c', '#0f1b2d', '#f1ede6', '#16a7a3', '#e8622c'];
        const fg = ['#f2c230', '#ffffff', '#0f1b2d', '#ffffff', '#3fd6c9', '#e8622c', '#0f1b2d', '#0f1b2d'];
        const bTex = World.ctex(1024, 512, (g) => {
          for (let k = 0; k < 8; k++) {
            const x = (k % 2) * 512, y = (k >> 1) * 128;
            g.fillStyle = bg[k]; g.fillRect(x, y, 512, 128);
            g.fillStyle = fg[k]; g.font = `italic 900 ${k === 1 || k === 7 ? 64 : 76}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(names[k], x + 256, y + 66);
            g.fillRect(x + 40, y + 108, 432, 5);
          }
        }, 1, 1);
        const list = boards.map(([x, z, yaw, k, y, s]) => {
          const g = new THREE.PlaneGeometry(8 * s, 2 * s), uv = g.attributes.uv, u0 = (k % 2) * 0.5, v1 = 1 - (k >> 1) * 0.25;
          for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v1 - 0.25 + uv.getY(i) * 0.25);
          g.rotateY(yaw); g.translate(x, y, z); return g;
        });
        const bm = add(new THREE.Mesh(KG.mergeIdx(list), M({ map: bTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: bTex, emissiveIntensity: 0.12, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })));
        st.boardMat = bm.material;
      }
      st.ledMat = add(new THREE.Mesh(KG.mergeIdx(ledList), new THREE.MeshBasicMaterial({ color: 0x9ff3ff }))).material;

      // ---------- light towers (poles + lamp heads + pools of light on the track at night) ----------
      {
        const spots = [];
        for (let i = 20; i < T.N; i += 46) {
          const sd = T.K[i] > 0.004 ? -1 : T.K[i] < -0.004 ? 1 : (spots.length % 2 ? 1 : -1);
          for (const s2 of [sd, -sd]) {
            const B = s2 > 0 ? T.bL[i] : T.bR[i], d = s2 * (B + 3.2), x = T.X[i] + T.TZ[i] * d, z = T.Z[i] - T.TX[i] * d;
            if (inLag(x, z, 4) || inClear(x, z) || dTrack(x, z, 30) < HW + 5.5 || inVault(x, z, 4)) continue;
            spots.push([x, z, Math.atan2(-(T.X[i] - x), -(T.Z[i] - z)), i]); break;
          }
        }
        const pg = [], C = 0xd9dde2;
        pg.push(KG.part(new THREE.CylinderGeometry(0.22, 0.42, 24, 8), C, 0, 12, 0));
        pg.push(KG.part(new THREE.BoxGeometry(5.2, 0.25, 0.4), 0x7d848c, 0, 24.2, -0.5));
        pg.push(KG.part(new THREE.BoxGeometry(5.0, 2.4, 0.5), 0x2b3038, 0, 25.4, -0.4));
        pg.push(KG.part(new THREE.BoxGeometry(1.2, 0.5, 1.2), 0xb9bec4, 0, 0.25, 0));
        const pm = new THREE.InstancedMesh(KG.merge(pg), dim(M({ vertexColors: true, roughness: 0.5, metalness: 0.5 }), 0.6, 0.62, 0.72), spots.length);
        const headG = new THREE.PlaneGeometry(4.6, 2.0); headG.rotateY(Math.PI); headG.translate(0, 25.4, -0.66);
        const hm = new THREE.InstancedMesh(headG, new THREE.MeshBasicMaterial({ color: 0x8e949b }), spots.length);
        const poolTex = World.ctex(128, 128, (g, w, hh) => { const gr = g.createRadialGradient(w / 2, hh / 2, 0, w / 2, hh / 2, w / 2); gr.addColorStop(0, 'rgba(255,240,215,0.55)'); gr.addColorStop(0.5, 'rgba(255,230,200,0.22)'); gr.addColorStop(1, 'rgba(255,230,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, hh); }, 1, 1);
        const poolG = new THREE.PlaneGeometry(1, 1); poolG.rotateX(-Math.PI / 2);
        const poolM = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -20 });
        const om = new THREE.InstancedMesh(poolG, poolM, spots.length), o = new THREE.Object3D();
        spots.forEach(([x, z, yaw, i], k) => {
          o.position.set(x, 0, z); o.rotation.set(0, yaw, 0); o.scale.set(1, 1, 1); o.updateMatrix(); pm.setMatrixAt(k, o.matrix); hm.setMatrixAt(k, o.matrix);
          o.position.set(T.X[i] * 0.75 + x * 0.25, KC.Y + 0.02, T.Z[i] * 0.75 + z * 0.25); o.scale.set(34, 1, 26); o.updateMatrix(); om.setMatrixAt(k, o.matrix);
        });
        pm.castShadow = true; add(pm); add(hm); om.renderOrder = 4; add(om);
        st.headMat = hm.material; st.poolMat = poolM;
      }

      // ---------- palms (one instanced mesh: trunk + crown) and yachts ----------
      {
        const parts = [], segs = 5, Ht = 8.5;
        let px = 0, py = 0;
        for (let s = 0; s < segs; s++) {
          const r0 = 0.32 - s * 0.035, r1 = r0 - 0.035, len = Ht / segs, bend = 0.06 + s * 0.035;
          parts.push(KG.part(new THREE.CylinderGeometry(r1, r0, len + 0.05, 6, 1, true), s % 2 ? 0x8a6a48 : 0x7a5c3e, px + Math.sin(bend) * len / 2, py + Math.cos(bend) * len / 2, 0, 0, 0, -bend));
          px += Math.sin(bend) * len; py += Math.cos(bend) * len;
        }
        for (let f = 0; f < 9; f++) {
          const a = f / 9 * Math.PI * 2 + (f % 2) * 0.2, P = [], len = 4.2 + (f % 3) * 0.5, w = 0.75;
          const pt = t => { const r = len * t, y = Math.sin(t * 2.4) * 1.1 - t * t * 2.0; return [px + Math.cos(a) * r, py + y, Math.sin(a) * r]; };
          const sx = -Math.sin(a), sz = Math.cos(a);
          for (let k = 0; k < 4; k++) {
            const t0 = k / 4, t1 = (k + 1) / 4, A = pt(t0), B = pt(t1), w0 = w * Math.sin(Math.PI * (0.15 + t0 * 0.85)), w1 = w * Math.sin(Math.PI * Math.min(1, 0.15 + t1 * 0.85));
            const a0 = [A[0] + sx * w0, A[1] - 0.15, A[2] + sz * w0], a1 = [A[0] - sx * w0, A[1] - 0.15, A[2] - sz * w0];
            const b0 = [B[0] + sx * w1, B[1] - 0.15, B[2] + sz * w1], b1 = [B[0] - sx * w1, B[1] - 0.15, B[2] - sz * w1];
            P.push(...A, ...a0, ...B, ...A, ...B, ...a1, ...a0, ...b0, ...B, ...a1, ...B, ...b1);
          }
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
          const n = P.length / 3, col = new Float32Array(n * 3), c1 = new THREE.Color(f % 2 ? 0x4f7d2c : 0x5e8f33);
          for (let i = 0; i < n; i++) { col[i * 3] = c1.r; col[i * 3 + 1] = c1.g; col[i * 3 + 2] = c1.b; }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          parts.push(g);
        }
        const palmG = KG.merge(parts);
        const pl = [], tryPalm = (x, z, s) => { if (inLag(x, z, 3) || inClear(x, z) || inVault(x, z, 3)) return; const d = dTrack(x, z, 70); if (d < HW + 9 || d > 66) return; pl.push([x, z, s]); };
        for (let k = 0; k < 44; k++) { const a = k / 44 * Math.PI * 2, f = lagR(a), m = 4 + srand() * 6; tryPalm(LAG.x + Math.cos(a) * (LAG.rx * f + m), LAG.z - Math.sin(a) * (LAG.rz * f + m), 0.9 + srand() * 0.35); }
        for (let x = OX - 95; x <= OX + 110; x += 9) tryPalm(x + srand() * 3, 41 + srand() * 4, 0.95 + srand() * 0.2);
        for (let x = OX - 100; x <= OX + 120; x += 12) tryPalm(x, -56 - srand() * 4, 1 + srand() * 0.2);
        for (let x = OX - 50; x <= OX + 80; x += 8) { tryPalm(x, -84 + srand() * 2, 1.0); tryPalm(x, -206 - srand() * 3, 1.0); }
        const [bx0, bx1, bz0, bz1] = T.box;
        for (let k = 0; k < (lo ? 90 : 200); k++) tryPalm(bx0 - 60 + srand() * (bx1 - bx0 + 120), bz0 - 60 + srand() * (bz1 - bz0 + 120), 0.8 + srand() * 0.45);
        for (let k = 0; k < (lo ? 30 : 70); k++) tryPalm(OX + 80 + srand() * 120, -110 + srand() * 95, 0.85 + srand() * 0.4);   // infield grove (east)
        const im = new THREE.InstancedMesh(palmG, M({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), pl.length), o = new THREE.Object3D();
        pl.forEach(([x, z, s], k) => { o.position.set(x, -0.1, z); o.rotation.set((srand() - 0.5) * 0.12, srand() * Math.PI * 2, (srand() - 0.5) * 0.12); o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(k, o.matrix); });
        im.castShadow = true; im.receiveShadow = true; add(im); dim(im.material, 0.32, 0.36, 0.5);
        st.nPalms = pl.length;
        // yachts at the finger piers
        const yp = [];
        const hull = new THREE.Shape(); hull.moveTo(-5, -1.3); hull.lineTo(3, -1.3); hull.quadraticCurveTo(5.8, -0.9, 6.6, 0); hull.quadraticCurveTo(5.8, 0.9, 3, 1.3); hull.lineTo(-5, 1.3); hull.lineTo(-5, -1.3);
        const hg = new THREE.ExtrudeGeometry(hull, { depth: 1.1, bevelEnabled: false }); hg.rotateX(-Math.PI / 2);
        yp.push(KG.part(hg, 0xf6f7f8, 0, 0, 0));
        yp.push(KG.part(new THREE.BoxGeometry(5.2, 0.9, 2.0), 0xeef0f2, -1.0, 1.55, 0));
        yp.push(KG.part(new THREE.BoxGeometry(4.6, 0.45, 2.04), 0x22303e, -0.8, 1.6, 0));
        yp.push(KG.part(new THREE.BoxGeometry(3.0, 0.6, 1.6), 0xf6f7f8, -1.6, 2.3, 0));
        yp.push(KG.part(new THREE.BoxGeometry(10.4, 0.12, 2.62), 0x16a7a3, 0.4, 0.35, 0));
        const ym = new THREE.InstancedMesh(KG.merge(yp), M({ vertexColors: true, roughness: 0.4 }), 9);
        for (let k = 0; k < 9; k++) {
          const side = k % 2 ? 1 : -1, row = k >> 1, last = k === 8;
          o.position.set(last ? LAG.x - 5 : bwx - 7, -0.15, last ? LAG.z + 22 : LAG.z - 25 + row * 10 + side * 2.6);
          o.rotation.set(0, last ? 1.9 : Math.PI, 0); o.scale.setScalar(last ? 1.4 : 0.85 + (k % 3) * 0.08); o.updateMatrix(); ym.setMatrixAt(k, o.matrix);
        }
        ym.castShadow = true; add(ym); dim(ym.material, 0.6, 0.62, 0.72);
      }
    },

    update(ev, dt) {
      const st = ev._desert; if (!st) return;
      st.t += dt; const n = World.night || 0, t = st.t, k = Math.max(0, (n - 0.3) / 0.7);
      if (st.waterTex) { st.waterTex.offset.x = t * 0.012; st.waterTex.offset.y = t * 0.007; }
      const c = st._c || (st._c = new THREE.Color());
      c.setHSL((t * 0.035) % 1, 0.85, 0.55);                                   // LED colour cycle (night), cool white by day
      if (st.ledMat) st.ledMat.color.setRGB(0.75, 0.95, 1.0).lerp(c, k).multiplyScalar(1 + k * 2.2);
      if (st.vaultMat) { st.vaultMat.emissive.copy(c); st.vaultMat.emissiveIntensity = k * 1.6; }
      if (st.winMat) st.winMat.emissiveIntensity = 0.04 + n * 0.95;
      for (const [m, c0, cn] of st.dims) m.color.setRGB(c0.r * (1 + (cn.r - 1) * k), c0.g * (1 + (cn.g - 1) * k), c0.b * (1 + (cn.b - 1) * k));
      if (st.boardMat) st.boardMat.emissiveIntensity = 0.12 + k * 0.6;
      if (st.headMat) st.headMat.color.setRGB(0.55 + k * 3.2, 0.57 + k * 3.0, 0.6 + k * 2.6);
      if (st.poolMat) st.poolMat.opacity = k * 0.9;
      if (st.waterMat) st.waterMat.emissiveIntensity = 0.25 + k * 0.9;
    },
    dispose(ev) { ev._desert = null; }
  });
})();
