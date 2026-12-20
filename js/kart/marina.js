'use strict';
/* Kart circuit: Marina Night GP — a harbour street circuit (see docs/KART_CIRCUITS.md) */
(() => {
  /* ---------- layout: a turtle walk (straights + arcs), closed by solving two straights ---------- */
  const SEQ = [
    ['S', 250],                       // main straight (pits, grandstands)
    ['A', -90, 12],                   // T1: right-hander into the city
    ['S', 106],
    ['A', 90, 12],                    // T2: left
    ['S', 60],
    ['A', -90, 14],                   // T3: right
    ['S', 16],
    ['A', -45, 20], ['A', 90, 20], ['A', -45, 20],   // esses
    ['S', 20],
    ['A', 12, 60], ['A', -12, 60],    // fast kink under the bridge
    ['S', 10],
    ['A', -90, 45],                   // harbour sweeper
    ['S', 300],                       // waterfront straight
    ['A', -50, 11], ['A', 100, 11], ['A', -50, 11],   // pool chicane
    ['S', 60],
    ['A', -90, 14],                   // west corner
    ['S', 100],
    ['A', -90, 14],                   // into the boulevard
    ['S', 'E'],                       // infield boulevard (solved)
    ['A', 160, 10.5],                 // plaza hairpin around the fountain
    ['S', 16], ['A', 20, 24],
    ['S', 30],
    ['A', -90, 12],
    ['S', 'N'],                       // solved
    ['A', -90, 12]                    // onto the main straight
  ];
  const OZ = 650;                          // the whole venue sits at z ~ +650 (away from the hidden stadium bowl)
  const X0 = -120, Z0 = -60 + OZ;
  function walk(E, Nn, emit) {
    let x = X0, z = Z0, h = Math.PI / 2;
    const P = []; const push = () => P.push([x, z]);
    for (const s of SEQ) {
      if (s[0] === 'S') {
        const L = s[1] === 'E' ? E : s[1] === 'N' ? Nn : s[1], n = Math.max(1, Math.round(L / 10));
        for (let k = 0; k < n; k++) { push(); x += Math.sin(h) * L / n; z += Math.cos(h) * L / n; }
      } else {
        const a = s[1] * Math.PI / 180, R = s[2], n = Math.max(2, Math.round(Math.abs(a) * R / 5));
        const sg = Math.sign(a);
        // centre of the arc: left normal = (cos h, -sin h) for heading (sin h, cos h)
        const cx = x + Math.cos(h) * R * sg, cz = z - Math.sin(h) * R * sg;
        for (let k = 0; k < n; k++) {
          push(); h += a / n;
          x = cx - Math.cos(h) * R * sg; z = cz + Math.sin(h) * R * sg;
        }
      }
    }
    return { P, x, z, h };
  }
  const w0 = walk(0, 0);
  const E = X0 - w0.x, Nn = w0.z - Z0;
  const CP = walk(E, Nn).P;

  /* ---------- small helpers ---------- */
  const lcg = seed => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
  const QUAY = 21;                         // water edge: this far from the waterfront / east-leg centre lines
  // spatial hash of the centre line: distance from a point to the circuit
  function distFn(T) {
    const C = 16, map = new Map();
    for (let i = 0; i < T.N; i += 2) { const k = Math.floor(T.X[i] / C) + ',' + Math.floor(T.Z[i] / C); let l = map.get(k); if (!l) map.set(k, l = []); l.push(i); }
    return (x, z, cap) => {
      cap = cap || 48; const r = Math.ceil(cap / C), cx = Math.floor(x / C), cz = Math.floor(z / C); let best = cap * cap;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const l = map.get((cx + a) + ',' + (cz + b)); if (l) for (const i of l) { const d = (T.X[i] - x) ** 2 + (T.Z[i] - z) ** 2; if (d < best) best = d; } }
      return Math.sqrt(best);
    };
  }
  /* geometry buffer: non-indexed triangles with position / normal / uv / colour */
  function Buf() { this.p = []; this.n = []; this.u = []; this.c = []; }
  Buf.prototype.quad = function (a, b, c, d, n, uv, col) {     // a b c d counter-clockwise seen from the normal side
    const P = [a, b, c, a, c, d], U = [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]];
    for (let k = 0; k < 6; k++) { this.p.push(P[k][0], P[k][1], P[k][2]); this.n.push(n[0], n[1], n[2]); this.u.push(U[k][0], U[k][1]); this.c.push(col[0], col[1], col[2]); }
  };
  /* a box (building / block) rotated by ry; facade uv in metres / tile, roof mapped to a dark texel */
  Buf.prototype.box = function (cx, y0, cz, w, d, h, ry, col, uo, vo, tile, roof) {
    const cs = Math.cos(ry), sn = Math.sin(ry), y1 = y0 + h;
    const P = (lx, lz, y) => [cx + lx * cs + lz * sn, y, cz - lx * sn + lz * cs];
    const hw = w / 2, hd = d / 2, t = tile || 24;
    const sides = [[[-hw, hd], [hw, hd], [0, 1]], [[hw, hd], [hw, -hd], [1, 0]], [[hw, -hd], [-hw, -hd], [0, -1]], [[-hw, -hd], [-hw, hd], [-1, 0]]];
    let uacc = uo || 0;
    for (const [A, B, nl] of sides) {
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]), n = [nl[0] * cs + nl[1] * sn, 0, -nl[0] * sn + nl[1] * cs];
      const u0 = uacc, u1 = uacc + len / t, v0 = (vo || 0) + y0 / t, v1 = (vo || 0) + y1 / t; uacc = u1;
      this.quad(P(A[0], A[1], y0), P(B[0], B[1], y0), P(B[0], B[1], y1), P(A[0], A[1], y1), n, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], col);
    }
    if (roof !== false) { const r = roof || [0.5, 0.004]; this.quad(P(-hw, hd, y1), P(hw, hd, y1), P(hw, -hd, y1), P(-hw, -hd, y1), [0, 1, 0], [r, r, r, r], col); }
  };
  Buf.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); return g;
  };
  const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

  /* ---------- textures (built once per page, kept by the def) ---------- */
  function facadeTex(kind, emissive) {
    const R = lcg(kind === 'glass' ? (emissive ? 11 : 12) : (emissive ? 21 : 22));
    return World.ctex(512, 512, (g, w, h) => {
      const cw = 64, ch = 64;
      g.fillStyle = emissive ? '#000' : (kind === 'glass' ? '#1d2633' : '#b9b3a8'); g.fillRect(0, 0, w, h);
      for (let fy = 0; fy < 8; fy++) {
        const floorLit = R() < (kind === 'glass' ? 0.1 : 0.04), floorDark = R() < 0.3;
        for (let fx = 0; fx < 8; fx++) {
          const x = fx * cw, y = fy * ch;
          if (kind === 'glass') {
            if (!emissive) {
              const gr = g.createLinearGradient(x, y, x + cw, y + ch); gr.addColorStop(0, '#4d6d8e'); gr.addColorStop(1, '#263a52');
              g.fillStyle = gr; g.fillRect(x + 2, y + 13, cw - 4, ch - 15);
              g.fillStyle = '#121820'; g.fillRect(x, y + 10, cw, 3); g.fillRect(x + cw / 2 - 1, y + 13, 2, ch - 15);
            } else {
              const on = !floorDark && (floorLit || R() < 0.3);
              if (on) {
                const col = floorLit ? (fy % 2 ? '#dbeeff' : '#f2f6ff') : ['#ffd9a0', '#fff0d0', '#cfe6ff', '#ffe3b0'][(R() * 4) | 0];
                g.globalAlpha = 0.55 + R() * 0.45; g.fillStyle = col; g.fillRect(x + 2, y + 13, cw - 4, ch - 15); g.globalAlpha = 1;
                g.fillStyle = '#000'; g.fillRect(x + cw / 2 - 1, y + 13, 2, ch - 15);
              }
            }
          } else {
            if (!emissive) {
              g.fillStyle = '#a8a196'; g.fillRect(x + 8, y + 10, cw - 16, 3);
              g.fillStyle = '#26303c'; g.fillRect(x + 12, y + 16, cw - 24, ch - 26);
              g.fillStyle = '#3c4a5a'; g.fillRect(x + 12, y + 16, cw - 24, 6);
              g.fillStyle = '#8f8a80'; g.fillRect(x + 10, y + ch - 10, cw - 20, 3);
            } else if (!floorDark && R() < 0.3) {
              g.globalAlpha = 0.6 + R() * 0.4; g.fillStyle = ['#ffc977', '#ffdca3', '#ffe9c4', '#ffb866'][(R() * 4) | 0]; g.fillRect(x + 12, y + 16, cw - 24, ch - 26); g.globalAlpha = 1;
            }
          }
        }
      }
      g.fillStyle = emissive ? '#000' : '#15181d'; g.fillRect(0, h - 6, w, 6);     // roof texel strip (v ~ 0.004)
    });
  }
  let TX = null;
  function textures() {
    if (TX) return TX;
    TX = {};
    TX.glass = facadeTex('glass', false); TX.glassE = facadeTex('glass', true);
    TX.conc = facadeTex('conc', false); TX.concE = facadeTex('conc', true);
    TX.ground = World.ctex(256, 256, (g, w, h) => {
      g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4000; i++) { const v = 60 + Math.random() * 40 | 0; g.fillStyle = `rgba(${v},${v},${v + 4},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      g.strokeStyle = 'rgba(30,32,36,0.55)'; g.lineWidth = 2;
      for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, k * 64); g.lineTo(w, k * 64); g.stroke(); }
    });
    TX.ground.repeat.set(1 / 16, 1 / 16);
    TX.plaza = World.ctex(512, 512, (g, w, h) => {
      g.fillStyle = '#8d8a84'; g.fillRect(0, 0, w, h);
      for (let r = 250; r > 0; r -= 18) { g.strokeStyle = r % 36 ? 'rgba(60,58,55,0.45)' : 'rgba(220,215,205,0.5)'; g.lineWidth = r % 36 ? 2 : 6; g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke(); }
      for (let a = 0; a < 32; a++) { g.strokeStyle = 'rgba(60,58,55,0.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(256, 256); g.lineTo(256 + Math.cos(a / 32 * Math.PI * 2) * 256, 256 + Math.sin(a / 32 * Math.PI * 2) * 256); g.stroke(); }
    });
    TX.plaza.wrapS = TX.plaza.wrapT = THREE.ClampToEdgeWrapping;
    TX.water = World.ctex(256, 256, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { const a = 0.25 + Math.random() * 0.75; g.fillStyle = `rgba(${200 + Math.random() * 55 | 0},${200 + Math.random() * 40 | 0},${150 + Math.random() * 90 | 0},${a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 5, 1); }
    });
    TX.water.repeat.set(1 / 24, 1 / 24);
    TX.waterN = World.ctex(256, 256, (g, w, h) => {
      g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { const x = Math.random() * w, y = Math.random() * h, l = 6 + Math.random() * 30; g.strokeStyle = `rgba(${100 + Math.random() * 56 | 0},${100 + Math.random() * 56 | 0},255,0.6)`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3, x + l, y); g.stroke(); }
    }, 1, 1, false);
    TX.waterN.repeat.set(1 / 14, 1 / 14);
    TX.fence = World.ctex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(170,180,190,0.95)'; g.lineWidth = 1.4;
      for (let k = -128; k < 256; k += 12) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 128, h); g.stroke(); g.beginPath(); g.moveTo(k + 128, 0); g.lineTo(k, h); g.stroke(); }
      g.fillStyle = '#5d646c'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(w * 0.5 - 2, 0, 4, h);
      g.fillStyle = '#3c4249'; g.fillRect(0, 0, w, 6);                 // post every vScale metres
    }, 1, 1);
    TX.mark = World.ctex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(240,240,236,0.92)';
      g.fillRect(0, 0, 64, 48);                                          // dashed centre line (left half)
      for (let k = 0; k < 8; k++) if (k % 2 === 0) g.fillRect(64 + k * 8, 0, 8, h);   // zebra (right half)
    }, 1, 1);
    TX.crowd = World.ctex(256, 256, (g, w, h) => {
      g.fillStyle = '#1a1d24'; g.fillRect(0, 0, w, h);
      const cols = ['#eef0f2', '#d62828', '#1d4ed8', '#eef0f2', '#2a2f3a', '#9aa3ad', '#5be0ff', '#20242c', '#ffffff'];
      for (let r = 0; r < 16; r++) for (let c = 0; c < 32; c++) { const x = c * 8 + (r % 2) * 4, y = r * 16; g.fillStyle = cols[(Math.random() * cols.length) | 0]; g.fillRect(x + 1, y + 4, 6, 8); g.fillStyle = ['#f0c7a0', '#c68c62', '#6e4a30'][(Math.random() * 3) | 0]; g.fillRect(x + 2, y + 1, 4, 4); }
    });
    TX.pool = World.ctex(256, 128, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#3ad0e8'); gr.addColorStop(1, '#1aa4d2'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let k = 1; k < 8; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,0.55)' : 'rgba(255,90,90,0.6)'; g.fillRect(0, k * h / 8 - 1, w, 2); }
      g.fillStyle = 'rgba(10,60,110,0.6)'; for (let k = 0; k < 8; k++) g.fillRect(12, k * h / 8 + 7, w - 24, 2);
    }, 1, 1);
    TX.ads = World.ctex(1024, 512, (g, w, h) => {
      const ads = [['LUMIQ', '#0b1a3c', '#5be0ff'], ['TIDEWAY', '#f2f2f0', '#0b1a3c'], ['NOCTURNA', '#141016', '#ffd34d'], ['HALCYON BAY', '#0b1a3c', '#ffffff'],
        ['KORVEX', '#d62828', '#ffffff'], ['PORTLIGHT', '#101418', '#5be0ff'], ['SEAGLASS', '#e9f6fb', '#0b4a6c'], ['MARINA NIGHT GP', '#0a1d4a', '#ffd34d']];
      ads.forEach(([t, bg, fg], k) => {
        const x = (k % 2) * 512, y = (k >> 1) * 128; g.fillStyle = bg; g.fillRect(x, y, 512, 128);
        g.fillStyle = fg; g.fillRect(x, y + 118, 512, 4); g.font = `italic 900 ${t.length > 10 ? 54 : 70}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 256, y + 62);
      });
    }, 1, 1);
    TX.ads.wrapS = TX.ads.wrapT = THREE.ClampToEdgeWrapping;
    TX.glow = World.ctex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,240,210,0.6)'); gr.addColorStop(1, 'rgba(255,220,170,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, 1, 1);
    TX.glow.wrapS = TX.glow.wrapT = THREE.ClampToEdgeWrapping;
    return TX;
  }

  const def = {
    id: 'marina', key: 'kart_marina', name: 'Marina Night GP', title: 'MARINA NIGHT GP', icon: '🌃', laps: 3,
    venue: 'open',
    desc: 'A harbour street circuit under the city lights: waterfront blast, city blocks, a fountain hairpin.',
    sub: 'Waterfront · hairpin · neon',
    CP, FIN: [X0 + 90, Z0],
    HW: 5.0, runoff: 3.2, nightDim: 0.6,
    pit: (x, z) => z > OZ - 63 && z < OZ - 57 && x > -104 && x < 104,
    pitWall: (x, z, HW) => z > OZ - 63 && z < OZ - 57 && x > -106 && x < 106 ? HW + 1.3 + Math.max(0, Math.abs(x) - 98) * 0.4 : null,
    pitProps(ev, pit, box, T) {
      const HW = T.HW, zw = Z0 - (HW + 1.3);           // pit wall line (north of the straight)
      const cols = [0xd62828, 0x1d4ed8, 0xffd34d, 0x16a34a, 0x5be0ff, 0xe4e6ea];
      box(pit, 200, 0.03, 4.4, 0x34373d, 0, 0.015, zw - 2.8);          // pit lane
      box(pit, 200, 0.02, 0.18, 0xffd34d, 0, 0.03, zw - 5.0);          // lane line
      for (let g = 0; g < 14; g++) {
        const gx = -91 + g * 14;
        box(pit, 13.4, 4.2, 7, 0xe4e6ea, gx, 2.1, zw - 9.4);
        box(pit, 13.8, 0.35, 8.4, 0x1c1f25, gx, 4.35, zw - 9.0);
        box(pit, 11.4, 3.2, 0.08, 0x23262c, gx, 1.6, zw - 5.86);
        box(pit, 11.4, 0.4, 0.1, cols[g % cols.length], gx, 3.5, zw - 5.84);
        for (let k = 0; k < 3; k++) box(pit, 0.6, 0.24, 0.6, 0x15161a, gx + 4.6, 0.12 + k * 0.25, zw - 6.6);
        box(pit, 0.7, 1.0, 0.5, cols[(g + 2) % cols.length], gx - 4.6, 0.5, zw - 6.4);
      }
      box(pit, 200, 1.2, 0.4, 0xd9dce0, 0, 4.9, zw - 5.8);             // fascia
      box(pit, 200, 8, 10, 0x1c2029, 0, 4, zw - 18);                    // paddock building behind
      box(pit, 200, 0.3, 0.5, 0x5be0ff, 0, 7.2, zw - 12.9);
    },
    scenery(ev, h) { buildScenery(ev, h); },
    update(ev, dt) { updateScenery(ev, dt); },
    dispose(ev) { ev._mar = null; }
  };

  /* ================= scenery ================= */
  function buildScenery(ev, h) {
    const T = h.T, HW = h.HW, tx = textures(), Q = (typeof GFX !== 'undefined' && GFX.quality) || 'high', low = Q === 'low';
    const R = lcg(7), dist = distFn(T);
    const S = ev._mar = { t: 0, nv: -1, mats: [], dims2: [], yachts: null, ydat: [], beacons: null, jets: null };
    const add = h.add; S.o0 = ev.objs.length;
    // ---- key geometry from the track
    let wfZ = -1e9; for (let i = 0; i < T.N; i++) wfZ = Math.max(wfZ, T.Z[i]);   // waterfront straight
    let elX = -1e9; for (let i = 0; i < T.N; i++) if (T.Z[i] > OZ + 120 && T.Z[i] < OZ + 215) elX = Math.max(elX, T.X[i]);   // east leg
    let hp = 0, hk = 0; for (let i = 0; i < T.N; i++) if (T.X[i] > -95 && T.X[i] < -40 && T.Z[i] > OZ + 90 && T.Z[i] < OZ + 140 && Math.abs(T.K[i]) > hk) { hk = Math.abs(T.K[i]); hp = i; }
    const hpc = [T.X[hp] + T.TZ[hp] / T.K[hp], T.Z[hp] - T.TX[hp] / T.K[hp]];   // fountain (hairpin centre)
    let swI = 0, swR = 0; for (let i = 0; i < T.N; i++) if (T.X[i] > 160 && T.Z[i] > OZ + 215 && Math.abs(T.K[i]) > swR) { swR = Math.abs(T.K[i]); swI = i; }
    const swc = [T.X[swI] + T.TZ[swI] / T.K[swI], T.Z[swI] - T.TX[swI] / T.K[swI]], swRad = 1 / swR;
    const qZ = wfZ + QUAY, qX = elX + QUAY, qR = swRad + QUAY;
    S.geo = { wfZ, elX, hpc, swc, qZ, qX };
    const inWater = (x, z, m) => { m = m || 0; if (z > qZ - m) return true; if (x > qX - m && z > OZ + 110 - m) return true; if (x > swc[0] && z > swc[1] && Math.hypot(x - swc[0], z - swc[1]) > qR - m) return true; return false; };
    S.inWater = inWater;

    /* ---- land + quay (shape), water plane ---- */
    const sh = new THREE.Shape(), pts = [];
    pts.push([-1400, OZ - 1100], [1400, OZ - 1100], [1400, OZ + 110], [qX, OZ + 110], [qX, swc[1]]);
    for (let a = 0; a <= 16; a++) { const t = a / 16 * Math.PI / 2; pts.push([swc[0] + Math.cos(t) * qR, swc[1] + Math.sin(t) * qR]); }
    pts.push([swc[0], qZ], [-1400, qZ]);
    pts.forEach(([x, z], k) => k ? sh.lineTo(x, -z) : sh.moveTo(x, -z));
    const far = new THREE.Shape(); [[-1600, qZ + 430], [1600, qZ + 430], [1600, qZ + 1400], [-1600, qZ + 1400]].forEach(([x, z], k) => k ? far.lineTo(x, -z) : far.moveTo(x, -z));
    const lg = new THREE.ShapeGeometry([sh, far]); lg.rotateX(-Math.PI / 2); lg.translate(0, -0.02, 0);
    const land = S.land = add(new THREE.Mesh(lg, new THREE.MeshStandardMaterial({ map: tx.ground, color: 0x9a9ea5, roughness: 0.92 }))); land.receiveShadow = true;
    // water
    const wg = new THREE.PlaneGeometry(3600, 2400); wg.rotateX(-Math.PI / 2); wg.translate(0, -0.75, qZ + 500);
    const wm = new THREE.MeshStandardMaterial({ color: 0x1b4a63, roughness: 0.22, metalness: 0.85, normalMap: tx.waterN, normalScale: new THREE.Vector2(0.35, 0.35), emissive: 0xffffff, emissiveMap: tx.water, emissiveIntensity: 0.2 });
    // uv in metres for the tiled maps
    { const p = wg.attributes.position, u = wg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i), p.getZ(i)); }
    S.water = add(new THREE.Mesh(wg, wm)); S.waterMat = wm;
    S.mats.push([wm, 0.05, 1.1]);

    /* ---- one baked group for every plain solid ---- */
    const P = new THREE.Group(), box = h.box;
    const bx = (w, hh, d, c, x, y, z, ry) => box(P, w, hh, d, c, x, y, z, ry);
    // quay edge + wall along the water line
    const qline = pts.slice(3);
    for (let k = 0; k < qline.length - 1; k++) {
      const [x0, z0] = qline[k], [x1, z1] = qline[k + 1], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.5) continue;
      const ang = Math.atan2(x1 - x0, z1 - z0), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      bx(0.8, 0.9, L + 0.6, 0x8a8f96, mx, -0.47, mz, ang);
      bx(0.9, 0.12, L + 0.6, 0xd8dade, mx, 0.02, mz, ang);
    }

    /* ---- buildings ---- */
    const bGlass = new Buf(), bConc = new Buf(), neon = new Buf(), beac = [];
    const cyan = rgb(0x5be0ff), gold = rgb(0xffc65a), mag = rgb(0xff4fa8), white = rgb(0xeaf6ff);
    const cityC = [40, OZ + 110];
    const nogo = [
      (x, z) => x > -112 && x < 112 && z > OZ - 52 && z < OZ - 18,                 // main grandstand
      (x, z) => Math.hypot(x - hpc[0], z - hpc[1]) < 44,                    // fountain plaza
      (x, z) => x > -190 && x < -95 && z > OZ + 196 && z < OZ + 246,                  // pool complex
      (x, z) => z > OZ + 176 && z < OZ + 206 && x > 100 && x < 260,                    // bridge ramp
      (x, z) => x > 148 && x < 168 && z > OZ - 52 && z < OZ + 30                     // T1 stand
    ];
    const plot = (x, z, w, d, ry) => {
      const r = Math.hypot(w, d) / 2;
      if (dist(x, z, r + 18) < r + 16) return false;
      if (inWater(x, z, r + 4)) return false;
      for (const f of nogo) if (f(x, z)) return false;
      return true;
    };
    const building = (x, z, w, d, hgt, ry, glass) => {
      const B = glass ? bGlass : bConc, tint = glass ? [0.75 + R() * 0.3, 0.8 + R() * 0.25, 0.9 + R() * 0.15] : [0.85 + R() * 0.15, 0.82 + R() * 0.14, 0.78 + R() * 0.14];
      const uo = R(), vo = Math.floor(R() * 8) / 8;
      B.box(x, -0.02, z, w, d, hgt, ry, tint, uo, vo, glass ? 24 : 21);
      // setback crown on tall towers
      let top = hgt;
      if (hgt > 45 && R() < 0.6) { const s = 0.62 + R() * 0.2, ch = 6 + R() * 14; B.box(x, hgt, z, w * s, d * s, ch, ry, tint, uo, vo, glass ? 24 : 21); top = hgt + ch; if (R() < 0.7) neonRing(x, z, w * s, d * s, top, ry); }
      else if (hgt > 22 && R() < 0.45) neonRing(x, z, w, d, hgt, ry);
      if (top > 60) beac.push([x, top + 1.2, z]);
      return top;
    };
    function neonRing(x, z, w, d, y, ry) {
      const c = R() < 0.6 ? cyan : R() < 0.75 ? gold : R() < 0.5 ? mag : white, t = 0.35;
      const cs = Math.cos(ry), sn = Math.sin(ry);
      [[0, d / 2, w, t], [0, -d / 2, w, t], [w / 2, 0, t, d], [-w / 2, 0, t, d]].forEach(([lx, lz, ww, dd]) => neon.box(x + lx * cs + lz * sn, y - 0.9, z - lx * sn + lz * cs, ww + 0.1, dd + 0.1, 0.55, ry, c, 0, 0, 24));
    }
    // city grid
    const G0 = low ? 46 : 40;
    for (let gx = -460; gx <= 460; gx += G0) for (let gz = OZ - 330; gz <= OZ + 300; gz += G0) {
      const jx = gx + (R() - 0.5) * 8, jz = gz + (R() - 0.5) * 8;
      const dc = Math.hypot(jx - cityC[0], jz - cityC[1]), dt = dist(jx, jz, 60);
      const w = 14 + R() * 14, d = 14 + R() * 14;
      if (!plot(jx, jz, w, d, 0)) {        // try a smaller footprint
        const w2 = 10 + R() * 4, d2 = 10 + R() * 4;
        if (plot(jx, jz, w2, d2, 0)) building(jx, jz, w2, d2, 9 + R() * 14, 0, R() < 0.4);
        continue;
      }
      let hgt = 12 + R() * 22;
      if (dc < 150) hgt += (150 - dc) * (0.35 + R() * 0.55);
      if (Math.abs(jx) > 260 || jz < OZ - 150) hgt += R() * 60;
      hgt = Math.min(hgt, 20 + dt * 2.2);                     // keep near-track blocks low so the circuit stays visible
      const glass = hgt > 38 ? R() < 0.8 : R() < 0.3;
      building(jx, jz, w, d, hgt, 0, glass);
      if (w > 22 && d > 22 && R() < 0.5) building(jx + w * 0.25, jz - d * 0.2, w * 0.4, d * 0.4, hgt * (1.2 + R() * 0.5), 0, true);
    }
    // skyline across the bay (+ its light reflections on the water at night)
    const refl = [];
    for (let x = -900; x <= 900; x += low ? 46 : 34) {
      const w = 18 + R() * 16, hgt = 30 + R() * 110 * (1 - Math.abs(x) / 1300), bxx = x + (R() - 0.5) * 10, bzz = qZ + 470 + R() * 60;
      building(bxx, bzz, w, 18 + R() * 14, hgt, 0, R() < 0.7);
      refl.push([bxx, bzz - 40, w * 0.7, Math.min(260, hgt * 2.2)]);
    }
    const facMat = (map, em, rough, metal) => { const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughness: rough, metalness: metal }); return m; };
    const mg = facMat(tx.glass, tx.glassE, 0.25, 0.55), mc = facMat(tx.conc, tx.concE, 0.85, 0.0);
    S.mats.push([mg, 0.0, 1.6], [mc, 0.0, 1.4]); S.dims = [[mg, 0.35], [mc, 0.4]];
    const gm = add(new THREE.Mesh(bGlass.geo(), mg)); gm.receiveShadow = true;
    const cm = add(new THREE.Mesh(bConc.geo(), mc)); cm.receiveShadow = true;
    // neon (unlit, brighter at night)
    const nm = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffffff }); S.neonMat = nm;
    const neonMesh = add(new THREE.Mesh(neon.geo(), nm));
    // beacons on the tallest roofs (blink)
    if (beac.length) {
      const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshBasicMaterial({ color: 0xff2a2a }), beac.length), o = new THREE.Object3D();
      beac.forEach(([x, y, z], k) => { o.position.set(x, y, z); o.updateMatrix(); bm.setMatrixAt(k, o.matrix); });
      S.beacons = add(bm);
    }

    {
      const rp = [], ru = [], ri = [];
      refl.forEach(([x, z, w, l]) => { const b0 = rp.length / 3, y = -0.45; rp.push(x - w / 2, y, z, x + w / 2, y, z, x + w / 2, y, z - l, x - w / 2, y, z - l); ru.push(0, 0, 1, 0, 1, 1, 0, 1); ri.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3); });
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(ru, 2)); rg.setIndex(ri);
      const rt = World.ctex(64, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        for (let y = 0; y < h; y += 2) { const f = Math.pow(y / h, 1.3), a = f * (0.55 + Math.random() * 0.45); const ww = w * (0.45 + Math.random() * 0.55); g.fillStyle = `rgba(255,${200 + Math.random() * 40 | 0},${140 + Math.random() * 60 | 0},${a})`; g.fillRect((w - ww) / 2 + (Math.random() - 0.5) * 10, y, ww, 1 + (Math.random() < 0.3)); }
      }, 1, 1);
      rt.wrapS = rt.wrapT = THREE.ClampToEdgeWrapping;
      const rm = new THREE.MeshBasicMaterial({ map: rt, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.6, 1.25, 0.9) });
      S.reflMat = rm; add(new THREE.Mesh(rg, rm)).renderOrder = 1;
    }

    /* ---- catch fences just outside the tyre walls ---- */
    const FH = 2.7;
    const fl = KG.ribbon(T, 0, 0, [[i => T.bL[i] + 0.55, 0, 0], [i => T.bL[i] + 0.55, FH, 1]], 4, true);
    const fr = KG.ribbon(T, 0, 0, [[i => -T.bR[i] - 0.55, FH, 1], [i => -T.bR[i] - 0.55, 0, 0]], 4, true);
    const fm = new THREE.MeshStandardMaterial({ map: tx.fence, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 });
    add(new THREE.Mesh(KG.mergeIdx([fl, fr]), fm));

    /* ---- painted street markings: dashed centre line on the straights + zebra crossings ---- */
    {
      const mk = [], Y = h.Y, st = new Uint8Array(T.N);
      for (let i = 0; i < T.N; i++) st[i] = T.KB[i] || T.S[i] > T.L - 62 || T.S[i] < 10 ? 0 : 1;
      ev.runs(st).forEach(([a, b]) => { if (b - a > 24) mk.push(KG.ribbon(T, a, b, [[-0.09, Y + 0.011, 0], [0.09, Y + 0.011, 0.5]], 9, false)); });
      const dp = [], du = [], di = [];
      [700, 1180, 1440, 240].forEach(s => {
        const i = T.w(Math.round(s / T.ds)); if (T.KB[i]) return;
        const nx = T.TZ[i], nz = -T.TX[i], b = dp.length / 3;
        [[-1, -1, 0.5, 0], [1, -1, 1, 0], [-1, 1, 0.5, 1], [1, 1, 1, 1]].forEach(([a, f, u, v]) => { dp.push(T.X[i] + nx * a * (HW - 0.4) + T.TX[i] * f * 1.6, Y + 0.011, T.Z[i] + nz * a * (HW - 0.4) + T.TZ[i] * f * 1.6); du.push(u, v); });
        di.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      });
      const zg = new THREE.BufferGeometry(); zg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); zg.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); zg.setIndex(di); zg.computeVertexNormals();
      mk.push(zg);
      const mm = add(new THREE.Mesh(KG.mergeIdx(mk), new THREE.MeshStandardMaterial({ map: tx.mark, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10 })));
      mm.renderOrder = 2; mm.receiveShadow = true;
    }

    /* ---- light poles along the circuit, promenade lamps, glows ---- */
    const heads = [], tall = [], short = [], o = new THREE.Object3D();
    {
      let sd = 1;
      for (let i = 0; i < T.N; i += 34) {
        const B = sd > 0 ? T.bL : T.bR, d = sd * (B[i] + 1.4), x = T.X[i] + T.TZ[i] * d, z = T.Z[i] - T.TX[i] * d;
        const yaw = Math.atan2(-T.TZ[i] * sd, T.TX[i] * sd);       // local +x points at the track
        const ax = x + Math.cos(yaw) * 2.4, az = z - Math.sin(yaw) * 2.4;
        if (!inWater(x, z)) { tall.push([x, z, yaw]); heads.push([ax, 8.7, az, yaw, 1]); }
        sd = -sd;
      }
      // promenade lamps on the quay
      for (let x = -400; x < swc[0]; x += 22) { short.push([x, qZ - 2.2]); heads.push([x, 4.7, qZ - 2.2, 0, 0]); }
      for (let z = OZ + 112; z < swc[1]; z += 22) { short.push([qX - 2.2, z]); heads.push([qX - 2.2, 4.7, z, 0, 0]); }
    }
    const poleG = KG.merge([KG.part(new THREE.BoxGeometry(0.26, 9, 0.26), 0x2b2f36, 0, 4.5, 0), KG.part(new THREE.BoxGeometry(2.6, 0.18, 0.18), 0x2b2f36, 1.3, 8.85, 0), KG.part(new THREE.BoxGeometry(0.7, 0.25, 0.7), 0x3a3f47, 0, 0.12, 0)]);
    const pm = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }), tall.length);
    tall.forEach(([x, z, yaw], k) => { o.position.set(x, 0, z); o.rotation.set(0, yaw, 0); o.updateMatrix(); pm.setMatrixAt(k, o.matrix); });
    pm.castShadow = true; add(pm);
    const spG = KG.merge([KG.part(new THREE.CylinderGeometry(0.07, 0.1, 4.6, 6), 0x23272e, 0, 2.3, 0), KG.part(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 8), 0x23272e, 0, 0.15, 0)]);
    const spm = new THREE.InstancedMesh(spG, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }), short.length);
    short.forEach(([x, z], k) => { o.position.set(x, 0, z); o.rotation.set(0, 0, 0); o.updateMatrix(); spm.setMatrixAt(k, o.matrix); });
    add(spm);
    const headMat = new THREE.MeshBasicMaterial({ color: 0xfff4dc }); S.headMat = headMat;
    const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), headMat, heads.length);
    heads.forEach(([x, y, z, yaw, big], k) => { o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(big ? 1.1 : 0.45, big ? 0.2 : 0.45, big ? 0.55 : 0.45); o.updateMatrix(); hm.setMatrixAt(k, o.matrix); });
    o.scale.set(1, 1, 1); add(hm);

    /* ---- marina: pontoons + yachts (instanced, bobbing) ---- */
    const yachtM = [], yachtS = [];
    for (let x = -360; x < swc[0] - 10; x += 36) {
      const L = 46 + (R() * 3 | 0) * 6;
      bx(2.4, 0.3, L, 0xb59a74, x, -0.45, qZ + L / 2, 0);
      for (let k = 0; k < L / 7.5 - 1; k++) for (const sd of [-1, 1]) {
        if (R() < 0.18) continue;
        const big = R() < 0.55, z = qZ + 5 + k * 7.5;
        (big ? yachtM : yachtS).push({ x: x + sd * (big ? 5.6 : 4.4), z, ry: sd > 0 ? Math.PI / 2 : -Math.PI / 2, s: big ? 0.9 + R() * 0.35 : 0.85 + R() * 0.3, ph: R() * 6.28 });
      }
    }
    // a few big yachts anchored out in the bay
    for (let k = 0; k < 6; k++) yachtM.push({ x: -300 + k * 95 + R() * 30, z: qZ + 110 + R() * 140, ry: R() * 6.28, s: 2.2 + R() * 1.2, ph: R() * 6.28 });
    const hull = (L, Wd) => { const s = new THREE.Shape(); s.moveTo(-Wd / 2, -L / 2); s.lineTo(Wd / 2, -L / 2); s.lineTo(Wd / 2, L * 0.15); s.quadraticCurveTo(Wd * 0.4, L * 0.42, 0, L / 2); s.quadraticCurveTo(-Wd * 0.4, L * 0.42, -Wd / 2, L * 0.15); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 1.3, bevelEnabled: false, curveSegments: 4 }); };
    const motorG = KG.merge([
      KG.part(hull(9, 2.9), 0xdfe2e5, 0, 0, 0, -Math.PI / 2, 0, 0),
      KG.part(new THREE.BoxGeometry(2.95, 0.22, 7.2), 0x0b1a3c, 0, 0.45, 0.6),
      KG.part(new THREE.BoxGeometry(2.1, 1.0, 4.0), 0x1a2633, 0, 1.8, 0.8),
      KG.part(new THREE.BoxGeometry(2.4, 0.2, 4.6), 0xf4f5f6, 0, 2.4, 0.9),
      KG.part(new THREE.BoxGeometry(1.5, 0.7, 2.0), 0xf4f5f6, 0, 2.85, 1.4),
      KG.part(new THREE.BoxGeometry(1.4, 0.3, 1.0), 0x1a2633, 0, 2.95, 0.3)
    ]);
    const sailG = KG.merge([
      KG.part(hull(7.5, 2.3), 0xf4f5f6, 0, 0, 0, -Math.PI / 2, 0, 0),
      KG.part(new THREE.BoxGeometry(2.35, 0.16, 6), 0x1d4ed8, 0, 0.4, 0.5),
      KG.part(new THREE.BoxGeometry(1.4, 0.55, 2.4), 0xe6e8ea, 0, 1.55, 1.0),
      KG.part(new THREE.BoxGeometry(0.12, 11, 0.12), 0xd9dce0, 0, 6.8, -0.4),
      KG.part(new THREE.BoxGeometry(0.1, 0.1, 3.4), 0xd9dce0, 0, 2.6, 1.2)
    ]);
    const yMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.1 }); S.dims2.push([yMat, 0.5]);
    const ymM = new THREE.InstancedMesh(motorG, yMat, yachtM.length), ymS = new THREE.InstancedMesh(sailG, yMat, yachtS.length);
    ymM.instanceMatrix.setUsage(THREE.DynamicDrawUsage); ymS.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    add(ymM); add(ymS); S.yachts = [[ymM, yachtM], [ymS, yachtS]];

    /* ---- palms: promenade, boulevard, plaza ---- */
    const palms = [];
    for (let x = -380; x < swc[0] - 4; x += 16) palms.push([x + 8, qZ - 5.5]);
    for (let z = OZ + 116; z < swc[1]; z += 16) palms.push([qX - 5.5, z + 8]);
    for (let a = 0; a < 18; a++) { const t = a / 18 * Math.PI * 2; palms.push([hpc[0] + Math.cos(t) * 27, hpc[1] + Math.sin(t) * 27]); }
    for (let x = -215; x < -80; x += 15) { palms.push([x, OZ + 129 + 15]); palms.push([x, OZ + 129 - 15.5]); }
    const palmOK = palms.filter(([x, z]) => dist(x, z, 20) > 10.5 && !inWater(x, z, 1));
    const trunkG = new THREE.CylinderGeometry(0.16, 0.3, 7.4, 6); trunkG.translate(0, 3.7, 0);
    const lf = [];
    for (let k = 0; k < 8; k++) {
      const g = new THREE.PlaneGeometry(4.2, 0.9, 6, 1); g.translate(2.1, 0, 0); const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) { const x = p.getX(v), y = p.getY(v); p.setXYZ(v, x, -0.09 * x * x + 0.35 * x, y * (1 - x / 5)); }
      g.computeVertexNormals();
      lf.push(KG.part(g, k % 2 ? 0x173a1d : 0x1f4723, 0, 7.3, 0, 0, k / 8 * Math.PI * 2 + (k % 2) * 0.2, (k % 2 ? -0.1 : 0.15)));
    }
    const frondG = KG.merge(lf);
    const tm = new THREE.InstancedMesh(trunkG, new THREE.MeshStandardMaterial({ color: 0x7a6650, roughness: 0.9 }), palmOK.length);
    const frMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }); S.dims2.push([frMat, 0.45]);
    const frm = new THREE.InstancedMesh(frondG, frMat, palmOK.length);
    palmOK.forEach(([x, z], k) => { const s = 0.85 + R() * 0.35; o.position.set(x, 0, z); o.rotation.set((R() - 0.5) * 0.12, R() * 6.28, (R() - 0.5) * 0.12); o.scale.set(s, s, s); o.updateMatrix(); tm.setMatrixAt(k, o.matrix); frm.setMatrixAt(k, o.matrix); });
    o.scale.set(1, 1, 1); o.rotation.set(0, 0, 0);
    tm.castShadow = true; frm.castShadow = true; add(tm); add(frm);

    /* ---- plaza + fountain inside the hairpin ---- */
    const pg = new THREE.CircleGeometry(44, 48); pg.rotateX(-Math.PI / 2); pg.translate(hpc[0], -0.012, hpc[1]);
    const plm = new THREE.MeshStandardMaterial({ map: tx.plaza, color: 0xb4b4b4, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); S.dims2.push([plm, 0.5]);
    add(new THREE.Mesh(pg, plm)).receiveShadow = true;
    { const c = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.5, 0.55, 28), new THREE.MeshStandardMaterial({ color: 0xd8d4cc })); c.position.set(hpc[0], 0.27, hpc[1]); P.add(c);
      const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 1.4, 12), new THREE.MeshStandardMaterial({ color: 0xd8d4cc })); c2.position.set(hpc[0], 0.7, hpc[1]); P.add(c2); }
    const fw = new THREE.MeshStandardMaterial({ color: 0x2aa6d6, roughness: 0.1, metalness: 0.3, emissive: 0x3fd6ff, emissiveIntensity: 0.2 }); S.mats.push([fw, 0.1, 1.0]);
    const fwd = new THREE.Mesh(new THREE.CircleGeometry(3.05, 28), fw); fwd.rotation.x = -Math.PI / 2; fwd.position.set(hpc[0], 0.5, hpc[1]); add(fwd);
    const jg = []; for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, r = k ? 1.9 : 0; const c = new THREE.CylinderGeometry(0.05, k ? 0.22 : 0.35, k ? 2.6 : 5.0, 8, 1, true); c.translate(Math.cos(a) * r, (k ? 1.3 : 2.5), Math.sin(a) * r); jg.push(c); }
    const jm = new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const jets = add(new THREE.Mesh(KG.mergeIdx(jg), jm)); jets.position.set(hpc[0], 0.5, hpc[1]); S.jets = jets;

    /* ---- pool complex by the chicane ---- */
    {
      const px = -142, pz = OZ + 222;
      bx(64, 0.3, 36, 0xeceae4, px, 0.13, pz);                    // deck
      const pw = new THREE.Mesh(new THREE.PlaneGeometry(50, 21), new THREE.MeshStandardMaterial({ map: tx.pool, roughness: 0.08, metalness: 0.2, emissive: 0xffffff, emissiveMap: tx.pool, emissiveIntensity: 0.1 }));
      pw.rotation.x = -Math.PI / 2; pw.position.set(px, 0.31, pz + 2); add(pw); S.mats.push([pw.material, 0.08, 0.9]);
      for (let k = 0; k < 12; k++) { bx(0.8, 0.25, 2, 0xf4f4f2, px - 24 + k * 4.4, 0.4, pz - 12.5); bx(1.6, 0.06, 1.6, k % 2 ? 0x5be0ff : 0xffd34d, px - 24 + k * 4.4, 2.2, pz - 12.5); bx(0.06, 2.0, 0.06, 0xdddddd, px - 24 + k * 4.4, 1.2, pz - 12.5); }
      bx(30, 6, 7, 0xf2f2f0, px - 8, 3, pz + 16); bx(30.6, 0.4, 8, 0x1c1f25, px - 8, 6.2, pz + 16); bx(30, 0.35, 0.1, 0x5be0ff, px - 8, 5.6, pz + 12.45);
      bx(0.6, 4, 0.6, 0xe0e0e0, px + 22, 2, pz - 6); bx(4, 0.15, 1, 0xe0e0e0, px + 22, 4, pz - 5);   // diving board
    }

    /* ---- grandstands: main straight (south side) + outside T1 ---- */
    const crowdQ = [];
    const stand = (x0, x1, zf, dir, rows, axis) => {        // axis 'x': stand runs along x, faces -dir*z ; 'z': runs along z
      const L = x1 - x0, mid = (x0 + x1) / 2, rd = 0.95, rh = 0.55;
      for (let r = 0; r < rows; r++) {
        const off = zf + dir * (r * rd + rd / 2), y = 0.6 + r * rh;
        if (axis === 'x') bx(L, y, rd, r % 2 ? 0x3a3f48 : 0x434852, mid, y / 2, off); else bx(rd, y, L, r % 2 ? 0x3a3f48 : 0x434852, off, y / 2, mid);
      }
      const back = zf + dir * rows * rd, topY = 0.6 + rows * rh;
      if (axis === 'x') { bx(L, topY + 3.6, 0.5, 0x2b2f36, mid, (topY + 3.6) / 2, back + dir * 0.25); bx(L + 2, 0.3, rows * rd + 2.5, 0xe4e6ea, mid, topY + 3.6, zf + dir * (rows * rd / 2 - 0.6)); bx(L + 2, 0.25, 0.2, 0x5be0ff, mid, topY + 3.35, zf - dir * 1.85); }
      else { bx(0.5, topY + 3.6, L, 0x2b2f36, back + dir * 0.25, (topY + 3.6) / 2, mid); bx(rows * rd + 2.5, 0.3, L + 2, 0xe4e6ea, zf + dir * (rows * rd / 2 - 0.6), topY + 3.6, mid); bx(0.2, 0.25, L + 2, 0x5be0ff, zf - dir * 1.85, topY + 3.35, mid); }
      for (let k = 0; k <= L; k += 12) axis === 'x' ? bx(0.3, topY + 3.6, 0.3, 0x2b2f36, x0 + k, (topY + 3.6) / 2, zf - dir * 1.4) : bx(0.3, topY + 3.6, 0.3, 0x2b2f36, zf - dir * 1.4, (topY + 3.6) / 2, x0 + k);
      crowdQ.push({ x0, x1, zf, dir, rows, rd, rh, axis });
    };
    stand(-100, 92, Z0 + T.bR[0] + 2.6, 1, 10, 'x');
    {
      // T1 outside: along the T1 leg on its east side, facing west
      let t1x = -1e9; for (let i = 0; i < T.N; i++) if (T.Z[i] > OZ - 30 && T.Z[i] < OZ + 20) t1x = Math.max(t1x, T.X[i]);
      stand(-40, 18, t1x + 8.2 + 2.6, 1, 8, 'z');
    }
    {
      const cp = [], cu = [], ci = [];
      crowdQ.forEach(({ x0, x1, zf, dir, rows, rd, rh, axis }) => {
        for (let r = 0; r < rows; r++) {
          const off = zf + dir * (r * rd + rd * 0.55), y = 0.6 + r * rh + 0.02, b = cp.length / 3, L = x1 - x0;
          const P4 = axis === 'x' ? [[x0, y, off], [x1, y, off], [x1, y + 0.75, off], [x0, y + 0.75, off]] : [[off, y, x0], [off, y, x1], [off, y + 0.75, x1], [off, y + 0.75, x0]];
          P4.forEach(p => cp.push(p[0], p[1], p[2])); const v0 = (r % 16) / 16;
          cu.push(0, v0, L / 16, v0, L / 16, v0 + 1 / 16, 0, v0 + 1 / 16);
          ci.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
        }
      });
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2)); cg.setIndex(ci); cg.computeVertexNormals();
      add(new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: tx.crowd, roughness: 0.9, side: THREE.DoubleSide })));
    }

    /* ---- harbour bridge over the east leg (deck 8 m up) ---- */
    {
      const bz = OZ + 190, y = 8.2, x0 = 118, x1 = 1100, rampEnd = 196;
      // ramp from the city up to the deck
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(rampEnd - x0, 1.0, 13), new THREE.MeshStandardMaterial({ color: 0x8e939a }));
      ramp.position.set((x0 + rampEnd) / 2, y / 2 - 0.2, bz); ramp.rotation.z = Math.atan2(y, rampEnd - x0); ramp.scale.x = 1 / Math.cos(ramp.rotation.z) * 1.0; P.add(ramp);
      bx(x1 - rampEnd, 1.2, 13, 0x8e939a, (rampEnd + x1) / 2, y, bz);
      bx(x1 - rampEnd, 1.0, 0.3, 0xd9dce0, (rampEnd + x1) / 2, y + 1.0, bz - 6.4); bx(x1 - rampEnd, 1.0, 0.3, 0xd9dce0, (rampEnd + x1) / 2, y + 1.0, bz + 6.4);
      for (let x = 206; x < x1; x += 42) { if (Math.abs(x - elX) < 14) continue; bx(3, y, 6, 0x9aa0a7, x, y / 2 - 0.6, bz); }
      // signature arch over the track
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(elX - 30, y + 0.6, bz), new THREE.Vector3(elX + 8, y + 40, bz), new THREE.Vector3(elX + 46, y + 0.6, bz));
      for (const dz of [-6.8, 6.8]) { const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.55, 8), new THREE.MeshStandardMaterial({ color: 0xf2f2f0 })); m.position.z = dz; P.add(m); }
      for (let k = 1; k < 12; k++) { const p = curve.getPoint(k / 12); for (const dz of [-6.8, 6.8]) bx(0.08, p.y - y - 0.6, 0.08, 0xdfe3e8, p.x, (p.y + y + 0.6) / 2, bz + dz); }
      // LED strips under the deck + on the arch top
      neon.box((rampEnd + x1) / 2, y - 0.75, bz - 6.0, x1 - rampEnd, 0.2, 0.15, 0, cyan, 0, 0, 24, false);
      neon.box((rampEnd + x1) / 2, y - 0.75, bz + 6.0, x1 - rampEnd, 0.2, 0.15, 0, cyan, 0, 0, 24, false);
    }
    // rebuild the neon mesh now that the bridge strips are in
    neonMesh.geometry.dispose(); neonMesh.geometry = neon.geo();

    /* ---- billboards over the fence on corner exits ---- */
    {
      const bp = [], bu = [], bi = [];
      const spots = [200, 330, 560, 905, 1010, 1130, 1300, 1530, 60];
      spots.forEach((s, k) => {
        const i = T.w(Math.round(s / T.ds)); let ks = 0; for (let k2 = -20; k2 <= 20; k2++) ks += T.K[T.w(i + k2)];
        const sd = ks > 0 ? -1 : 1;                                                   // outside of the corner
        const B = sd > 0 ? T.bL : T.bR, d = sd * (B[i] + 1.2), cx = T.X[i] + T.TZ[i] * d, cz = T.Z[i] - T.TX[i] * d;
        if (inWater(cx, cz) || dist(cx, cz, 30) < B[i] + 0.9) return;
        const tx_ = T.TX[i], tz_ = T.TZ[i], W = 11, y0 = 2.9, y1 = 5.6, a = k % 8, u0 = (a % 2) * 0.5, v1 = 1 - (a >> 1) * 0.25, v0 = v1 - 0.25;
        // face the track: quad spans along the tangent
        const p = f => [cx + tx_ * f * W / 2, cz + tz_ * f * W / 2], A = p(-1), Bp = p(1), b = bp.length / 3;
        const flip = sd > 0;
        const L0 = flip ? Bp : A, L1 = flip ? A : Bp;
        bp.push(L0[0], y0, L0[1], L1[0], y0, L1[1], L1[0], y1, L1[1], L0[0], y1, L0[1]);
        bu.push(u0, v0, u0 + 0.5, v0, u0 + 0.5, v1, u0, v1); bi.push(b, b + 1, b + 2, b, b + 2, b + 3);
        bx(0.25, y1, 0.25, 0x2b2f36, A[0], y1 / 2, A[1]); bx(0.25, y1, 0.25, 0x2b2f36, Bp[0], y1 / 2, Bp[1]);
        // back panel
        const back = new THREE.Mesh(new THREE.BoxGeometry(W, y1 - y0 + 0.2, 0.15), new THREE.MeshStandardMaterial({ color: 0x1c1f25 }));
        back.position.set(cx + T.TZ[i] * sd * 0.12, (y0 + y1) / 2, cz - T.TX[i] * sd * 0.12); back.rotation.y = T.H[i] + Math.PI / 2; P.add(back);
      });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); g.setIndex(bi); g.computeVertexNormals();
      const am = new THREE.MeshStandardMaterial({ map: tx.ads, emissive: 0xffffff, emissiveMap: tx.ads, emissiveIntensity: 0.1, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
      S.mats.push([am, 0.05, 0.85]); add(new THREE.Mesh(g, am));
    }

    /* ---- glows: lamp heads + neon-ish city twinkle (one Points call) ---- */
    {
      const gp = [];
      heads.forEach(([x, y, z, yaw, big]) => gp.push(x, y - 0.25, z));
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
      const m = new THREE.PointsMaterial({ map: tx.glow, size: 5.5, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe2b0, opacity: 0 });
      S.glowMat = m; const pts_ = add(new THREE.Points(g, m)); pts_.renderOrder = 4;
    }

    const baked = add(bakeMeshes([P], World.scene)); baked.castShadow = true; baked.receiveShadow = true; S.dims2.push([baked.material, 0.6]);
    P.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); });
    S.o1 = ev.objs.length;
    updateScenery(ev, 0);
  }

  function updateScenery(ev, dt) {
    const S = ev._mar; if (!S) return;
    S.t += dt; const t = S.t, nv = World.night;
    if (Math.abs(nv - S.nv) > 0.004) {
      S.nv = nv;
      S.mats.forEach(([m, d, n]) => m.emissiveIntensity = d + (n - d) * nv);
      if (S.neonMat) S.neonMat.color.setScalar(0.55 + nv * 1.1);
      if (S.headMat) S.headMat.color.setRGB(0.55 + nv * 0.9, 0.53 + nv * 0.85, 0.5 + nv * 0.7);
      if (S.glowMat) { S.glowMat.opacity = Math.max(0, nv - 0.2) * 1.0; }
      if (S.reflMat) S.reflMat.opacity = Math.max(0, nv - 0.3) * 1.4;
      (S.dims || []).concat(S.dims2 || []).forEach(dm => { dm[2] = dm[2] || dm[0].color.clone(); dm[0].color.copy(dm[2]).multiplyScalar(1 - (1 - dm[1]) * nv); });
      if (S.land) { const m = S.land.material; m._c = m._c || m.color.clone(); m.color.copy(m._c).multiplyScalar(1 - 0.45 * nv); }
      if (S.waterMat) { const m = S.waterMat; m._c = m._c || m.color.clone(); m.color.copy(m._c).multiplyScalar(1 - 0.75 * nv); m.envMapIntensity = 1 - 0.6 * nv; }
    }
    if (S.waterMat) { const m = S.waterMat; m.normalMap.offset.set(t * 0.004, t * 0.0025); m.emissiveMap.offset.set(-t * 0.002, t * 0.0015); }
    if (S.beacons) S.beacons.material.color.setRGB((Math.sin(t * 3.1) > 0.2 ? 1 : 0.15) * (0.4 + nv), 0.05, 0.05);
    if (S.jets) { const k = 1 + Math.sin(t * 5.3) * 0.06; S.jets.scale.set(1, k, 1); }
    if (S.yachts && (!dt || ((S.fr = (S.fr || 0) + 1) & 1) === 0)) {
      const o = S._o || (S._o = new THREE.Object3D());
      for (const [mesh, list] of S.yachts) {
        list.forEach((y, k) => { o.position.set(y.x, -0.98 + Math.sin(t * 1.1 + y.ph) * 0.07 * (y.s > 1.5 ? 0.4 : 1), y.z); o.rotation.set(Math.sin(t * 0.8 + y.ph) * 0.02, y.ry, Math.sin(t * 0.95 + y.ph * 1.3) * 0.035); o.scale.setScalar(y.s); o.updateMatrix(); mesh.setMatrixAt(k, o.matrix); });
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  if (typeof KTRACKS !== 'undefined') KTRACKS.add(def);
  if (typeof module !== 'undefined') module.exports = def;
})();
