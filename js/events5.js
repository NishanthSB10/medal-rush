'use strict';
/* ============================================================
   KART SPRINT (event 19): a 3-lap kart race on a purpose-built
   circuit laid over the stadium infield (~614 m: fast sweeper,
   chicane, hairpin, infield 180, esses).
   Controls (2-button baseline): TAP = steer left, ACTION = steer right,
   both = powerslide; release in the gold for a mini-turbo.
   Extras: P1 arrows / A-D + Space (drift), C (camera: chase / cockpit / bumper), gamepad left stick + Y (camera),
   touch drag or tilt.
   Same rules as the other races: the owner of a kart simulates it
   (local humans, and CPUs on the host) and streams its state; the
   host starts the lights and makes the final classification.
   ============================================================ */

/* ---------------- track maths (pure, built once per page) ---------------- */
const KT = (() => {
  const DS = 1.0;
  function cr(p0, p1, p2, p3, t, out) {     // centripetal Catmull-Rom
    const d = (a, b) => Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5) || 1e-4;
    const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3), u = t1 + (t2 - t1) * t;
    const L = (a, b, ta, tb) => { const k = (u - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
    const B1 = L(A1, A2, 0, t2), B2 = L(A2, A3, t1, t3), C = L(B1, B2, t1, t2);
    out[0] = C[0]; out[1] = C[1]; return out;
  }
  const dB = (x, z) => Math.hypot(Math.max(Math.abs(x) - 56, 0), z);   // distance from the stadium loop (LED wall at 52)
  const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const cacheM = {};
  /* def: a circuit from KTRACKS — { id, CP:[[x,z]...] (race direction), FIN:[x,z], HW?, runoff?, bound?(x,z)->true if a
     barrier may NOT reach there, pit?(x,z)->true on the pit straight, pitWall?(x,z,HW)->max left barrier offset or null } */
  function build(def) {
    def = def || KTRACKS.stadium;
    if (cacheM[def.id]) return cacheM[def.id];
    const CP = def.CP, FIN = def.FIN, HW = def.HW || 4.6;
    const n = CP.length, dense = [];
    for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) dense.push(cr(CP[(i - 1 + n) % n], CP[i], CP[(i + 1) % n], CP[(i + 2) % n], k / 60, [0, 0]));
    // rotate so that dense[0] is the start/finish line
    let f0 = 0, fd = 1e9; dense.forEach((p, i) => { const d = Math.hypot(p[0] - FIN[0], p[1] - FIN[1]); if (d < fd) { fd = d; f0 = i; } });
    const D2 = dense.slice(f0).concat(dense.slice(0, f0));
    let tot = 0; const acc = [0];
    for (let i = 1; i <= D2.length; i++) { const a = D2[i - 1], b = D2[i % D2.length]; tot += Math.hypot(b[0] - a[0], b[1] - a[1]); acc.push(tot); }
    const N = Math.round(tot / DS), ds = tot / N;
    const F = () => new Float32Array(N);
    const X = F(), Z = F(), TX = F(), TZ = F(), H = F(), K = F(), S = F();
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * ds; while (acc[j + 1] < s) j++;
      const a = D2[j], b = D2[(j + 1) % D2.length], f = (s - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
      X[i] = a[0] + (b[0] - a[0]) * f; Z[i] = a[1] + (b[1] - a[1]) * f; S[i] = s;
    }
    const w = i => ((i % N) + N) % N;
    for (let i = 0; i < N; i++) { const dx = X[w(i + 1)] - X[w(i - 1)], dz = Z[w(i + 1)] - Z[w(i - 1)], l = Math.hypot(dx, dz) || 1; TX[i] = dx / l; TZ[i] = dz / l; H[i] = Math.atan2(TX[i], TZ[i]); }
    const K0 = F();
    for (let i = 0; i < N; i++) K0[i] = wrapA(H[w(i + 2)] - H[w(i - 2)]) / (4 * ds);   // + = turning left
    for (let i = 0; i < N; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += K0[w(i + k)]; K[i] = s / 7; }
    // barrier offsets per side (left = +d along NL = (TZ, -TX)): as wide as 5 m of run-off allows without
    // reaching the stands, the inside of a tight corner, or the half-way line to another part of the circuit
    const bL = F(), bR = F(), MAXR = def.runoff || 5.2, KS = F();
    for (let i = 0; i < N; i++) { let m = 0; for (let k = -6; k <= 6; k++) if (Math.abs(K[w(i + k)]) > Math.abs(m)) m = K[w(i + k)]; KS[i] = m; }
    const near = [], CELL = 24, grid = new Map(), gk = (cx, cz) => cx * 65536 + cz;   // spatial hash: O(N) instead of O(N^2)
    for (let q = 0; q < N; q++) { const k = gk(Math.floor(X[q] / CELL), Math.floor(Z[q] / CELL)); let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(q); }
    for (let i = 0; i < N; i++) {
      near.length = 0; const cx = Math.floor(X[i] / CELL), cz = Math.floor(Z[i] / CELL);
      for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) { const b = grid.get(gk(cx + ox, cz + oz)); if (b) for (const q of b) { const a = Math.abs(q - i), arc = Math.min(a, N - a) * ds; if (arc >= 30 && Math.abs(X[q] - X[i]) < 24 && Math.abs(Z[q] - Z[i]) < 24) near.push(q); } }
      near.sort((p, q) => p - q);
      for (const sd of [1, -1]) {
        const nx = TZ[i] * sd, nz = -TX[i] * sd; let best = 0.6;
        for (let r = 0.6; r <= MAXR + 1e-6; r += 0.2) {
          const Dd = HW + r, px = X[i] + nx * Dd, pz = Z[i] + nz * Dd;
          if (def.bound && def.bound(px, pz)) break;
          if (sd * KS[i] > 0 && Dd > 1 / Math.abs(KS[i]) - 1.5) break;
          let ok = true;
          for (const q of near) if (Math.hypot(px - X[q], pz - Z[q]) < Dd + 0.7) { ok = false; break; }
          if (!ok) break; best = r;
        }
        (sd > 0 ? bL : bR)[i] = HW + best;
      }
    }
    // pit wall: close concrete wall on the inside (left) of the main straight
    if (def.pitWall) for (let i = 0; i < N; i++) { const o = def.pitWall(X[i], Z[i], HW); if (o != null) bL[i] = Math.min(bL[i], o); }
    for (const B of [bL, bR]) {     // conservative smoothing: running min, then blur
      const m = F(); for (let i = 0; i < N; i++) { let v = 99; for (let k = -5; k <= 5; k++) v = Math.min(v, B[w(i + k)]); m[i] = v; }
      for (let i = 0; i < N; i++) { let s = 0; for (let k = -7; k <= 7; k++) s += m[w(i + k)]; B[i] = Math.min(B[i], s / 15); }
    }
    const PIT = new Uint8Array(N); if (def.pit) for (let i = 0; i < N; i++) PIT[i] = def.pit(X[i], Z[i]) ? 1 : 0;
    // racing line: minimum-curvature elastic band inside the kerbs
    // (4th-order smoothing: minimises the bend of the line, so it runs outside-inside-outside)
    const LN = F(), lim = HW - 1.25, PX = F(), PZ = F();
    for (let it = 0; it < 1400; it++) {
      for (let i = 0; i < N; i++) { PX[i] = X[i] + TZ[i] * LN[i]; PZ[i] = Z[i] - TX[i] * LN[i]; }
      const kk = it < 700 ? 6 : 3;
      for (let i = 0; i < N; i++) {
        const a2 = w(i - 2 * kk), a1 = w(i - kk), b1 = w(i + kk), b2 = w(i + 2 * kk);
        const tx = (-PX[a2] + 4 * PX[a1] + 4 * PX[b1] - PX[b2]) / 6, tz = (-PZ[a2] + 4 * PZ[a1] + 4 * PZ[b1] - PZ[b2]) / 6;
        const t = (tx - X[i]) * TZ[i] - (tz - Z[i]) * TX[i];
        LN[i] = Math.max(-lim, Math.min(lim, LN[i] + (t - LN[i]) * 0.5));
      }
    }
    // kerbs on corners
    const KB = new Uint8Array(N);
    for (let i = 0; i < N; i++) { let m = 0; for (let k = -7; k <= 7; k++) m = Math.max(m, Math.abs(K[w(i + k)])); KB[i] = m > 1 / 48 ? 1 : 0; }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < N; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); z0 = Math.min(z0, Z[i]); z1 = Math.max(z1, Z[i]); }
    const near2 = (x, z) => { let b = 0, bd = 1e18; for (let i = 0; i < N; i++) { const d = (X[i] - x) ** 2 + (Z[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    return (cacheM[def.id] = { N, L: tot, ds, HW, X, Z, TX, TZ, H, K, S, bL, bR, LN, KB, PIT, w, box: [x0, x1, z0, z1], near: near2 });
  }
  return { build, dB, wrapA };
})();

/* ---------------- circuits ----------------
   Every circuit is its own event (EVENTS[def.key]) so menus, programmes, online picks and leaderboards just work.
   A circuit file calls KTRACKS.add({...}) — see docs/KART_CIRCUITS.md for the full contract. */
const KTRACKS = {
  list: [],
  add(def) {
    def.laps = def.laps || 3; def.title = def.title || def.name.toUpperCase();
    this[def.id] = def; if (!this.list.includes(def)) this.list.push(def);
    if (this.ready) kartRegister(def);      // circuits loaded after events5.js register themselves at once
    return def;
  }
};
KTRACKS.add({
  id: 'stadium', key: 'kart', name: 'Kart Sprint', title: 'KART SPRINT', venue: 'stadium', icon: '🏎️', laps: 3,
  desc: 'Three laps. Hold both to powerslide, let go in the gold for a turbo.', sub: 'Steer · slide · turbo',
  CP: [
    [-58, 40], [-30, 40], [-4, 40], [22, 40], [44, 40], [58, 39.6],
    [74.5, 36], [88.6, 25.4], [96.6, 9.2], [97, -8.8], [89.6, -24.6], [76, -35.6], [60, -40],                      // east sweeper (~R40)
    [42, -40.2], [26, -40.2], [17.5, -40.1], [11, -37], [5.5, -32.9], [-0.5, -32.5], [-6.5, -36], [-13, -40], [-26, -40.2], [-44, -40], // back straight + chicane
    [-63, -39.6], [-70.5, -36.6], [-74.4, -29.5], [-71.8, -21.8], [-64, -17.6],                                     // hairpin
    [-44, -17.4], [-30, -17.4],                                                                                     // infield straight
    [-17, -17.6], [-5.6, -14.2], [1.6, -6.2], [2.2, 3.4], [-3.4, 11], [-14, 14.4],                                   // infield 180
    [-25, 15.6], [-35, 10], [-46, 8], [-57, 11], [-65, 14.6],                                                       // esses
    [-72.5, 15.8], [-81.6, 21.4], [-84.4, 28.6], [-81.6, 35.6], [-73.5, 39.6]                                       // west turn onto the straight
  ],
  FIN: [10, 40],
  bound: (x, z) => KT.dB(x, z) > 49.4,                                   // stay inside the stadium (LED wall at 52)
  pit: (x, z) => z > 38 && x > -56 && x < 48,
  pitWall: (x, z, HW) => z > 38 && x > -58 && x < 50 ? HW + 1.3 + Math.max(0, (Math.abs(x + 4) - 46)) * 0.4 : null,
  strips: [[-40, 40], [34, -40.2]],
  intro: { orbit: { cx: 6, cz: -2, rx: 122, rz: 88, y: 70 }, corners: [[2, -33], [-74.4, -29.5]] },
  spots() {
    const out = [];
    for (let x = -50; x <= 50; x += 25) { out.push({ x, y: 9.5, z: 50.5 }); out.push({ x, y: 9.5, z: -50.5 }); }
    for (const sx of [1, -1]) for (const a of [-0.9, 0, 0.9]) out.push({ x: sx * (56 + Math.cos(a) * 50.5), y: 9.5, z: Math.sin(a) * 50.5 });
    out.push({ x: 0, y: 16, z: 0 });
    return out;
  },
  pitProps(ev, pit, box, T) {          // pit lane strip + garages behind the pit wall
    const HW = T.HW, M = c => new THREE.MeshStandardMaterial({ color: c });
    const cols = [0xd62828, 0x1d4ed8, 0x16a34a, 0xf59e0b, 0x9333ea];
    const zw = 40 - (HW + 1.3);
    box(pit, 92, 0.03, 4.2, 0x34373d, -10, 0.015, zw - 2.6);
    for (let g = 0; g < 5; g++) {
      const gx = -54 + g * 6.4;
      box(pit, 6.0, 3.0, 5.2, 0xe4e6ea, gx, 1.5, zw - 7.6);
      box(pit, 6.3, 0.25, 6.4, 0x1c1f25, gx, 3.1, zw - 7.2);
      box(pit, 4.6, 2.4, 0.06, cols[g], gx, 1.25, zw - 4.98);
      box(pit, 4.6, 0.3, 0.07, 0x111111, gx, 2.6, zw - 4.97);
      for (let k = 0; k < 3; k++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.24, 12), M(0x15161a)); t.position.set(gx + 2.0, 0.12 + k * 0.25, zw - 4.2); pit.add(t); }
      box(pit, 0.6, 0.9, 0.45, cols[(g + 2) % 5], gx - 2.1, 0.45, zw - 4.3);
    }
  }
});

/* ---------------- tuning ---------------- */
const KC = {
  LAPS: 3, H: 1 / 120, Y: 0.07,
  vTop: 23.5, acc: 9.6, steerDrag: 0.06,          // m/s, m/s^2 (auto throttle)
  aLat: 25, steerLow: 2.6, scrub: 8,                // grip: lateral accel limit, low-speed yaw rate, full-lock scrub
  grassV: 11.5, grassDec: 9,                        // grass: top speed, extra drag
  dMin: 9, dOm: 1.0, dOmK: 0.8, dBrake: 5, dTop: 0.9, dDrag: 6.0,   // drift: min speed, yaw rate +- modulation, entry brake
  charge: 0.62, mtGood: 0.35, mtP0: 0.70, mtP1: 0.86,                   // mini-turbo charge per second and windows
  bPerf: 1.25, bGood: 0.6, bStrip: 1.0, bLaunch: 0.7, boostV: 1.3, boostAcc: 15,
  rk: 0.78, wallHalf: 0.3, eWall: 0.3, eKart: 0.45
};
const KART_PH = ['intro', 'grid', 'race', 'over'];

/* ---------------- HUD styles ---------------- */
(() => {
  if (document.getElementById('kart-css')) return;
  const st = document.createElement('style'); st.id = 'kart-css';
  st.textContent = `
#kHud{position:absolute;top:calc(12px + var(--sat));right:calc(64px + var(--sar));display:flex;align-items:stretch;gap:0;height:46px;border-radius:12px;overflow:hidden;
 background:rgba(6,14,36,.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);box-shadow:0 6px 18px rgba(0,0,0,.35),inset 0 0 0 1px var(--line);font-variant-numeric:tabular-nums}
#kHud .kp{display:flex;align-items:baseline;justify-content:center;gap:1px;min-width:62px;padding:0 10px;background:linear-gradient(180deg,#ffe07a,var(--gold2));color:#1a1200}
#kHud .kp b{font:italic 900 30px/46px var(--fd)}#kHud .kp i{font:800 13px/1 var(--fm);font-style:normal;opacity:.7}
#kHud .kl,#kHud .kt{display:flex;flex-direction:column;justify-content:center;padding:0 12px;gap:3px}
#kHud .kl span,#kHud .kt span{font:800 9px/1 var(--fb);letter-spacing:2px;color:var(--txt2)}
#kHud .kl b{font:900 19px/1 var(--fm)}#kHud .kt b{font:800 15px/1 var(--fm)}#kHud .kt small{font:700 11px/1 var(--fm);color:var(--gold)}
#kHud .kt small.pb{color:#5cf09a}
#kHud .kg{font:800 11px/1 var(--fm);color:#ff9d7a}#kHud .kg.ahead{color:#7fe7ff}
#kMap{position:absolute;left:calc(14px + var(--sal));bottom:calc(14px + var(--sab));width:196px;height:104px;border-radius:12px;background:rgba(6,14,36,.62);
 backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:0 6px 18px rgba(0,0,0,.3),inset 0 0 0 1px var(--line)}
body.touchui #kMap{left:auto;bottom:auto;right:calc(64px + var(--sar));top:calc(66px + var(--sat));width:146px;height:78px}
#kSpd{position:absolute;left:50%;bottom:calc(14px + var(--sab));transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
#kSpd .sp{display:flex;align-items:baseline;gap:4px;padding:5px 14px 6px;border-radius:999px;background:rgba(6,14,36,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);box-shadow:inset 0 0 0 1px var(--line)}
#kSpd .sp b{font:900 26px/1 var(--fm);font-variant-numeric:tabular-nums;min-width:2.2ch;text-align:right}#kSpd .sp i{font:800 10px/1 var(--fb);letter-spacing:1.5px;font-style:normal;color:var(--txt2)}
#kSpd .sp.boost{box-shadow:inset 0 0 0 2px #7fe7ff,0 0 18px rgba(80,200,255,.55)}#kSpd .sp.boost b{color:#bff4ff}
#kSpd .fxm,.kc .fxm{width:min(230px,46vw);padding:3px 8px 5px;border-radius:10px;margin:0}
#kSpd .fxm .hd,.kc .fxm .hd{font-size:9px;min-height:10px;margin-bottom:2px}#kSpd .fxm .trk,.kc .fxm .trk{height:10px}
#kSpd .fxm .ndl,.kc .fxm .ndl{top:-3px;bottom:-3px;width:4px;margin-left:-2px}#kSpd .fxm .ndl::before,.kc .fxm .ndl::before{display:none}
#kWarn{position:absolute;left:50%;top:34%;transform:translate(-50%,-50%) scale(.9);padding:10px 22px;border-radius:999px;background:rgba(200,20,30,.88);color:#fff;
 font:italic 900 24px/1 var(--fd);letter-spacing:2px;opacity:0;transition:opacity .2s,transform .2s;pointer-events:none;box-shadow:0 8px 30px rgba(0,0,0,.4)}
#kWarn.on{opacity:1;transform:translate(-50%,-50%) scale(1);animation:kBl .5s infinite alternate}
@keyframes kBl{to{background:rgba(120,10,20,.9)}}
#kLights{position:absolute;left:50%;top:calc(64px + var(--sat));transform:translateX(-50%);display:flex;gap:8px;padding:8px 12px;border-radius:14px;background:rgba(10,12,18,.86);
 box-shadow:0 8px 24px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.08);opacity:0;transition:opacity .25s;pointer-events:none}
#kLights.on{opacity:1}#kLights i{width:22px;height:22px;border-radius:50%;background:#2a0d0d;box-shadow:inset 0 2px 4px rgba(0,0,0,.6)}
#kLights i.r{background:radial-gradient(circle at 40% 35%,#ffb0a0,#ff2a1a 55%,#a00);box-shadow:0 0 14px #ff3020,0 0 4px #ff8060}
#kCam{position:absolute;right:calc(64px + var(--sar));top:calc(150px + var(--sat));pointer-events:auto;padding:6px 11px;border-radius:999px;font:800 11px/1 var(--fb);letter-spacing:1px;border:0;cursor:pointer;
 background:rgba(6,14,36,.7);color:#fff;box-shadow:inset 0 0 0 1px var(--line)}#kCam i{font-style:normal;opacity:.55;margin-right:4px}#kCam:hover{background:rgba(6,14,36,.88)}
#kTilt{position:absolute;right:calc(64px + var(--sar));top:calc(184px + var(--sat));pointer-events:auto;padding:6px 10px;border-radius:999px;font:800 11px/1 var(--fb);letter-spacing:1px;
 background:rgba(6,14,36,.7);color:#fff;box-shadow:inset 0 0 0 1px var(--line)}#kTilt.on{background:var(--gold);color:#111}
.kc{min-width:150px!important;padding:6px 10px!important}.kc .kr{display:flex;gap:10px;align-items:baseline;font:800 13px/1.2 var(--fm);font-variant-numeric:tabular-nums}
.kc .kr b{font:italic 900 20px/1 var(--fd);color:var(--gold)}.kc .kr span{color:var(--txt2);font-size:11px}
body.kartev #side{display:none}
@media (min-height:560px){body.kartev.k1 #side{display:block}}
body.kartev #lanes{bottom:calc(10px + var(--sab))}
@media (max-height:480px){#kHud{height:38px;top:calc(8px + var(--sat))}#kHud .kp b{font-size:24px;line-height:38px}#kHud .kp{min-width:50px}#kHud .kl b{font-size:16px}#kHud .kt b{font-size:13px}
 #kSpd .sp b{font-size:20px}#kSpd{bottom:calc(10px + var(--sab))}#kLights{top:calc(52px + var(--sat))}#kLights i{width:16px;height:16px}
 body.touchui #kMap{top:calc(54px + var(--sat));width:124px;height:66px}#kCam{top:calc(126px + var(--sat))}#kTilt{top:calc(160px + var(--sat))}}
body.cinema #kHud,body.cinema #kMap,body.cinema #kSpd,body.cinema #kTilt,body.cinema #kCam{opacity:0}`;
  document.head.appendChild(st);
})();

/* ---------------- geometry helpers ---------------- */
const KG = {
  /* merge non-indexed geometries that carry position/normal/color (+ optional uv) */
  merge(list, uv) {
    let n = 0; list.forEach(g => n += g.attributes.position.count);
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), U = uv ? new Float32Array(n * 2) : null; let o = 0;
    list.forEach(g => { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); if (U) U.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; g.dispose(); });
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    if (U) out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    out.computeBoundingSphere(); return out;
  },
  /* a primitive, transformed and painted one colour (linear), non-indexed */
  part(geo, hex, x, y, z, rx, ry, rz, sx, sy, sz) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(sx || 1, sy || 1, sz || 1));
    g.applyMatrix4(m);
    const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    return g;
  },
  /* ribbon along the track: rows of [d, y, u] columns; v = s / vScale. Indexed. */
  ribbon(T, i0, i1, cols, vScale, closed) {
    const rows = [], pos = [], uv = [], idx = [];
    const cnt = closed ? T.N + 1 : i1 - i0 + 1;
    for (let r = 0; r < cnt; r++) {
      const i = T.w(i0 + r), s = closed ? r * T.ds : (i0 + r) * T.ds;
      cols.forEach(c => { const d = typeof c[0] === 'function' ? c[0](i) : c[0]; pos.push(T.X[i] + T.TZ[i] * d, c[1], T.Z[i] - T.TX[i] * d); uv.push(c[2], s / vScale); });
      rows.push(r);
    }
    const nc = cols.length;
    for (let r = 0; r < cnt - 1; r++) for (let c = 0; c < nc - 1; c++) { const a = r * nc + c, b = a + 1, d = a + nc, e = d + 1; idx.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    g.computeVertexNormals(); return g;
  }
};
/* smooth normals on a non-indexed geometry across shared positions (keeps hard edges sharper than maxDeg) */
KG.smooth = (g, maxDeg) => {
  if (g.index) { const n = g.toNonIndexed(); g.dispose(); g = n; }
  g.computeVertexNormals();
  const P = g.attributes.position.array, N = g.attributes.normal.array, cnt = P.length / 3, map = new Map(), cos = Math.cos((maxDeg || 50) * Math.PI / 180), out = new Float32Array(N.length);
  const key = i => Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4);
  for (let i = 0; i < cnt; i++) { const k = key(i); let l = map.get(k); if (!l) map.set(k, l = []); l.push(i); }
  for (let i = 0; i < cnt; i++) {
    const l = map.get(key(i)); let x = 0, y = 0, z = 0;
    for (const j of l) { const d = N[i * 3] * N[j * 3] + N[i * 3 + 1] * N[j * 3 + 1] + N[i * 3 + 2] * N[j * 3 + 2]; if (d >= cos) { x += N[j * 3]; y += N[j * 3 + 1]; z += N[j * 3 + 2]; } }
    const L = Math.hypot(x, y, z) || 1; out[i * 3] = x / L; out[i * 3 + 1] = y / L; out[i * 3 + 2] = z / L;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(out, 3)); return g;
};
/* merge indexed geometries with position / normal / uv */
KG.mergeIdx = list => {
  let nv = 0, ni = 0; list.forEach(g => { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni); let vo = 0, io = 0;
  list.forEach(g => {
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count; P.set(g.attributes.position.array, vo * 3); N.set(g.attributes.normal.array, vo * 3); if (g.attributes.uv) U.set(g.attributes.uv.array, vo * 2);
    if (g.index) for (let i = 0; i < g.index.count; i++) I[io + i] = g.index.array[i] + vo; else for (let i = 0; i < n; i++) I[io + i] = vo + i;
    io += g.index ? g.index.count : n; vo += n; g.dispose();
  });
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2)); out.setIndex(new THREE.BufferAttribute(I, 1));
  out.computeBoundingSphere(); return out;
};
const kfmt = v => { if (v == null || !isFinite(v)) return '-'; const m = Math.floor(v / 60), s = v - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
const kfmtS = v => v == null || !isFinite(v) ? '-:--.--' : kfmt(v);

/* seated driver pose (hips on the seat, hands on the wheel, slight recline) */
const KPOSE = mkPose({ lean: -0.14, head: 0.12, thL: 1.42, thR: 1.42, knL: 0.12, knR: 0.12, anL: 0.2, anR: 0.2, abL: 0.13, abR: 0.13, shL: 0.45, shR: 0.45, saL: -0.1, saR: -0.1, elL: 1.0, elR: 1.0, wrL: 0.15, wrR: 0.15 });
const KPOSE_WIN = mkPose({ lean: -0.2, head: 0.05, thL: 1.42, thR: 1.42, knL: 0.12, knR: 0.12, anL: 0.2, anR: 0.2, abL: 0.13, abR: 0.13, shL: 2.9, shR: 0.45, saL: 0.35, saR: -0.1, elL: 0.15, elR: 1.0, wrR: 0.15 });

/* single-player camera views, cycled with C / the CAM button / gamepad Y */
const KCAMS = ['chase', 'cockpit', 'hood'], KCAM_NAME = { chase: 'Chase', cockpit: 'Cockpit', hood: 'Bumper' };

class KartEv {
  constructor(parts, seed, ctx, def) {
    this.TD = def || KTRACKS.stadium; this.laps = this.TD.laps;
    this.key = this.TD.key; this.parts = parts; this.ctx = ctx; this.rnd = mulberry(seed);
    this.T = KT.build(this.TD);
    this.phase = 'intro'; this.t = 0; this.acc = 0; this.raceT = 0; this.gridT = 0; this.lights = 0; this.outAt = 99; this.goDelay = 1;
    this.objs = []; this.dead = false; this.ended = false; this.leadFinT = null; this.photoOK = false; this.recT = 0;
    this.locals = parts.filter(p => ctx.isLocalHuman(p));
    this.me = this.locals.length === 1 ? this.locals[0] : null;
    this._v1 = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._mw = new THREE.Matrix4(); this._o = new THREE.Object3D(); this._o.rotation.order = 'YXZ'; this._ow = new THREE.Object3D();
    this.cam = { p: new THREE.Vector3(), l: new THREE.Vector3(), yaw: 0, fov: 62, init: false, spot: -1, spotT: 0, tvL: new THREE.Vector3(), tvP: new THREE.Vector3(), tvFov: 40, fyaw: 0, fInit: false };
    this.camMode = 'chase'; try { const m = localStorage.getItem('mr_kartcam'); if (KCAMS.includes(m)) this.camMode = m; } catch (e) { }
    this.ckT = new Float64Array(Math.ceil((this.laps * this.T.L + 60) / 10) + 4).fill(-1);
    this.hidden = this.hideInfield();
    if (this.TD.nightDim) { World._.setVenueDim(this.TD.nightDim); GFX.refresh(); }
    this.buildScenery();
    this.buildKarts();
    this.setupGrid();
    this.buildHud();
    this.rec = new Rec(parts.map(p => p.ath), this.proxies);
    this.onKeyDrag();
    ctx.hud.title(this.TD.title);
    World.drawScreen(this.TD.title, this.gridOrder.map((p, i) => [`P${i + 1}  ${p.name}`, p.cpu ? 'CPU' : '']), `${this.laps} laps · ${Math.round(this.T.L)} m`);
    this.syncVisuals(1, 0); this.writeInstances();
    this.introCine();
  }

  /* ---------- the infield: hide the field-event props while the circuit is down ---------- */
  hideInfield() {
    if (this.TD.venue !== 'stadium') return this.hideStadium();
    const out = [], B = new THREE.Box3(), keep = new Set(), v = new THREE.Vector3(), m = new THREE.Matrix4(), sz = new THREE.Vector3();
    this.parts.forEach(p => keep.add(p.ath.g)); if (window.G && G.athletes) G.athletes.forEach(a => keep.add(a.g));
    const inField = (b) => { for (const x of [b.min.x, b.max.x]) for (const z of [b.min.z, b.max.z]) if (KT.dB(x, z) > 51.5) return false; return true; };
    World.scene.children.forEach(o => {
      if (!o.visible || keep.has(o) || o.isLight || o.isPoints || o.isSprite || !(o.isMesh || o.isGroup)) return;
      if (o.isInstancedMesh) {
        if (!o.count || !o.geometry) return;
        B.makeEmpty(); for (let i = 0; i < Math.min(o.count, 400); i++) { o.getMatrixAt(i, m); v.setFromMatrixPosition(m).applyMatrix4(o.matrixWorld); B.expandByPoint(v); }
        B.expandByScalar(0.2);
      } else { try { B.setFromObject(o); } catch (e) { return; } }
      if (B.isEmpty()) return; B.getSize(sz);
      const cxz = KT.dB((B.min.x + B.max.x) / 2, (B.min.z + B.max.z) / 2);
      const lowCrew = sz.y > 0.25 && sz.y < 4 && cxz < 45 && sz.x < 160 && sz.z < 80;   // officials / rails baked into one wide mesh
      if (B.max.y > 20 || B.min.y < -5 || sz.x > 170 || sz.z > 170 || !(inField(B) || lowCrew)) return;
      if (sz.y < 0.25 && (o.isInstancedMesh || sz.x > 100 || sz.z > 100 || o.renderOrder > 0)) return;   // flat: only field markings / pits, never the oval or its paint
      o.visible = false; out.push(o);
    });
    return out;
  }

  /* open venues: hide every stadium object (stands, crowd, pitch, ground, floodlight masts, halos); keep lights, sky, athletes */
  hideStadium() {
    const out = [], keep = new Set([World._.sky]);
    this.parts.forEach(p => keep.add(p.ath.g)); if (window.G && G.athletes) G.athletes.forEach(a => keep.add(a.g));
    World.scene.children.forEach(o => { if (!o.visible || keep.has(o) || o.isLight || (o.isObject3D && o.type === 'Object3D' && !o.children.length)) return; o.visible = false; out.push(o); });
    return out;
  }

  /* point on the circuit (track coordinates) — allocation, only for set-up / cinematics */
  tp(s, d, y) { const T = this.T, i = T.w(Math.round(s / T.ds)); return new THREE.Vector3(T.X[i] + T.TZ[i] * d, y, T.Z[i] - T.TX[i] * d); }

  /* ---------- scenery ---------- */
  buildScenery() {
    const T = this.T, HW = T.HW, Y = KC.Y, objs = this.objs;
    const add = m => { World.scene.add(m); objs.push(m); return m; };
    // asphalt with painted edge lines
    const asTex = World.ctex(256, 256, (g, w, h) => {
      g.fillStyle = '#3a3d43'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 7000; i++) { const v = 34 + Math.random() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v + 5},${0.25 + Math.random() * 0.5})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6); }
      const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,0.0)'); gr.addColorStop(0.3, 'rgba(0,0,0,0.12)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.16)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#eceff2'; g.fillRect(w * 0.014, 0, w * 0.02, h); g.fillRect(w * 0.966, 0, w * 0.02, h);
    });
    const asMat = new THREE.MeshStandardMaterial({ map: asTex, roughness: 0.82, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    const asG = KG.ribbon(T, 0, 0, [[-HW - 0.35, 0.005, 0], [-HW, Y, 0], [HW, Y, 1], [HW + 0.35, 0.005, 1]], 8, true);
    const as = add(new THREE.Mesh(asG, asMat)); as.receiveShadow = true;
    // kerbs (red / white) on every corner, both sides; a little raised
    const kTex = World.ctex(32, 64, (g, w, h) => { g.fillStyle = '#d42a2a'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#f4f4f2'; g.fillRect(0, h / 2, w, h / 2); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, 3, h); g.fillRect(w - 4, 0, 4, h); });
    const kerbs = [];
    this.runs(T.KB).forEach(([a, b]) => {
      kerbs.push(KG.ribbon(T, a, b, [[-HW - 0.95, 0.02, 1], [-HW + 0.35, Y + 0.03, 0.55], [-HW + 0.6, Y + 0.012, 0]], 2.4, false));
      kerbs.push(KG.ribbon(T, a, b, [[HW - 0.6, Y + 0.012, 0], [HW - 0.35, Y + 0.03, 0.45], [HW + 0.95, 0.02, 1]], 2.4, false));
    });
    if (kerbs.length) { const km = add(new THREE.Mesh(KG.mergeIdx(kerbs), new THREE.MeshStandardMaterial({ map: kTex, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }))); km.receiveShadow = true; }
    // start line + grid boxes (one decal atlas)
    const dTex = World.ctex(512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 32; c++) { g.fillStyle = (r + c) % 2 ? '#111' : '#f4f4f4'; g.fillRect(c * 16, r * 32, 16, 32); }
      g.fillStyle = '#f2f2f0'; g.fillRect(8, 130, 112, 10); g.fillRect(8, 130, 9, 76); g.fillRect(111, 130, 9, 76);
    });
    dTex.wrapS = dTex.wrapT = THREE.ClampToEdgeWrapping;
    const dp = [], du = [], di = [];
    const quad = (s, d, w, l, u0, u1, v0, v1) => {
      const i = T.w(Math.round(s / T.ds)), cx = T.X[i] + T.TZ[i] * d, cz = T.Z[i] - T.TX[i] * d, tx = T.TX[i], tz = T.TZ[i], nx = T.TZ[i], nz = -T.TX[i], b = dp.length / 3;
      [[-1, -1, u0, v0], [1, -1, u1, v0], [-1, 1, u0, v1], [1, 1, u1, v1]].forEach(([a, f, u, v]) => { dp.push(cx - nx * a * w / 2 + tx * f * l / 2, Y + 0.012, cz - nz * a * w / 2 + tz * f * l / 2); du.push(u, v); });
      di.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    };
    quad(0, 0, HW * 2, 1.2, 0, 1, 0.5, 1);
    this.gridSlots = [];
    for (let k = 0; k < 8; k++) { const row = k >> 1, col = k & 1, s = T.L - (3.6 + row * 6.2 + col * 3.1), d = col ? -2.2 : 2.2; this.gridSlots.push([s, d]); quad(s + 0.6, d, 2.5, 1.8, 0, 0.25, 0, 0.5); }
    const dG = new THREE.BufferGeometry(); dG.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dG.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); dG.setIndex(di); dG.computeVertexNormals();
    const dm = add(new THREE.Mesh(dG, new THREE.MeshStandardMaterial({ map: dTex, transparent: true, depthWrite: false, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12 }))); dm.receiveShadow = true; dm.renderOrder = 2;
    // boost strips: glowing chevrons on the two long straights
    const bTex = World.ctex(64, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let k = 0; k < 2; k++) { const y0 = k * 64; const gr = g.createLinearGradient(0, y0 + 50, 0, y0 + 6); gr.addColorStop(0, 'rgba(40,190,255,0.0)'); gr.addColorStop(0.5, 'rgba(60,210,255,0.9)'); gr.addColorStop(1, 'rgba(230,255,255,1)'); g.fillStyle = gr;
        g.beginPath(); g.moveTo(4, y0 + 52); g.lineTo(32, y0 + 22); g.lineTo(60, y0 + 52); g.lineTo(60, y0 + 38); g.lineTo(32, y0 + 8); g.lineTo(4, y0 + 38); g.closePath(); g.fill(); }
    });
    this.boostTex = bTex;
    this.strips = [];
    const bp = [], bu = [], bi = [];
    (this.TD.strips || this.autoStrips()).forEach(([x, z]) => {
      const i0 = T.near(x, z), d = clamp(T.LN[i0], -HW + 1.9, HW - 1.9), len = 7;
      this.strips.push({ s0: T.S[i0] - len / 2, s1: T.S[i0] + len / 2, d });
      for (let r = 0; r <= 7; r++) {
        const i = T.w(i0 - 3 + r), b = bp.length / 3;
        [-1.7, 1.7].forEach((o, c) => { bp.push(T.X[i] + T.TZ[i] * (d + o), Y + 0.016, T.Z[i] - T.TX[i] * (d + o)); bu.push(c ? 0 : 1, r / 3.5); });
        if (r < 7) bi.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
      }
    });
    const bG = new THREE.BufferGeometry(); bG.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bG.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2)); bG.setIndex(bi);
    this.boostMat = new THREE.MeshBasicMaterial({ map: bTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.5, 1.5, 1.5), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 });
    add(new THREE.Mesh(bG, this.boostMat)).renderOrder = 3;
    // barriers: tyre walls with a belt, concrete pit wall on the inside of the main straight
    const wTex = World.ctex(128, 512, (g, w, h) => {
      const half = w / 2, fu = 0.84 * half;            // u: [0, half) tyres (front face 0..fu, top fu..half), [half, w) concrete
      g.fillStyle = '#141518'; g.fillRect(0, 0, half, h);
      for (let row = 0; row < 2; row++) for (let k = 0; k < 9; k++) {
        const cx = fu * (0.25 + row * 0.5), cy = k * 64 + (row ? 32 : 0);
        g.fillStyle = '#25272c'; g.beginPath(); g.ellipse(cx, cy, fu * 0.24, 31, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#0b0c0e'; g.beginPath(); g.ellipse(cx, cy, fu * 0.11, 14, 0, 0, Math.PI * 2); g.fill();
      }
      for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? '#f2f2f2' : '#d6262c'; g.fillRect(fu * 0.36, k * 128, fu * 0.28, 128); }
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(fu * 0.36, 0, 2, h); g.fillRect(fu * 0.64 - 2, 0, 2, h);
      g.fillStyle = '#1d1f23'; g.fillRect(fu, 0, half - fu, h);
      const cg = g.createLinearGradient(half, 0, half + fu, 0); cg.addColorStop(0, '#9da2a8'); cg.addColorStop(1, '#d9dce0'); g.fillStyle = cg; g.fillRect(half, 0, fu, h);
      for (let k = 0; k < 2; k++) { g.fillStyle = '#123a8c'; g.fillRect(half + fu * 0.18, k * 256 + 40, fu * 0.56, 176); g.save(); g.translate(half + fu * 0.46, k * 256 + 128); g.rotate(Math.PI / 2); g.fillStyle = '#ffd34d'; g.font = 'italic 900 26px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(this.TD.title, 0, 0); g.restore(); }
      for (let k = 0; k < 16; k++) { g.fillStyle = k % 2 ? '#f2f2f2' : '#d6262c'; g.fillRect(half + fu * 0.86, k * 32, fu * 0.14, 32); }
      g.fillStyle = '#eceef0'; g.fillRect(half + fu, 0, half - fu, h);
    });
    const half = 0.5, fu = 0.84 * half, WH = 0.95, walls = [];
    const wallRibbon = (side, a, b, pit) => {
      const B = side > 0 ? T.bL : T.bR, u0 = pit ? half : 0, uf = u0 + fu, ut = u0 + half - 0.01;
      const din = i => side * B[i] - side * KC.wallHalf, dout = i => side * B[i] + side * KC.wallHalf;
      // columns must increase in d: left wall = front (track side) first, right wall = back first
      const cols = side > 0
        ? [[din, 0, u0], [din, WH, uf], [din, WH, uf + 0.005], [dout, WH, ut], [dout, WH, uf], [dout, 0, u0]]
        : [[dout, 0, u0], [dout, WH, uf], [dout, WH, uf + 0.005], [din, WH, ut], [din, WH, uf], [din, 0, u0]];
      walls.push(KG.ribbon(T, a, b, cols, 4.8, false));
    };
    const pitRuns = this.runs(T.PIT), notPit = new Uint8Array(T.N); for (let i = 0; i < T.N; i++) notPit[i] = T.PIT[i] ? 0 : 1;
    this.runs(notPit).forEach(([a, b]) => wallRibbon(1, a, b + 1, false));
    pitRuns.forEach(([a, b]) => wallRibbon(1, a, b + 1, true));
    wallRibbon(-1, 0, T.N, false);
    const wm = add(new THREE.Mesh(KG.mergeIdx(walls), new THREE.MeshStandardMaterial({ map: wTex, roughness: 0.85 }))); wm.castShadow = true; wm.receiveShadow = true;
    // reflectors on the walls (glow under the floodlights at night)
    const refl = [];
    for (const side of [1, -1]) { const B = side > 0 ? T.bL : T.bR; for (let i = 0; i < T.N; i += 7) refl.push([i, side, B[i]]); }
    this.reflMat = new THREE.MeshBasicMaterial({ color: 0xffb030 });
    const rm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.16, 0.07), this.reflMat, refl.length), o = this._o;
    refl.forEach(([i, side, b], k) => { const d = side * (b - KC.wallHalf - 0.012); o.position.set(T.X[i] + T.TZ[i] * d, 0.66, T.Z[i] - T.TX[i] * d); o.rotation.set(0, T.H[i] + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0); o.updateMatrix(); rm.setMatrixAt(k, o.matrix); });
    add(rm);
    // start / finish gantry, pit garages: built from plain boxes then baked into one draw call
    const prop = new THREE.Group(), M = c => new THREE.MeshStandardMaterial({ color: c });
    const box = (par, w, h, d, c, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M(c)); m.position.set(x, y, z); if (ry) m.rotation.y = ry; par.add(m); return m; };
    const gan = new THREE.Group(); gan.position.set(T.X[0], 0, T.Z[0]); gan.rotation.y = T.H[0]; prop.add(gan);
    const px = HW + 1.7;
    [-px, px].forEach(x => { box(gan, 0.5, 6.7, 0.5, 0x2b2f36, x, 3.35, 0); box(gan, 0.9, 0.2, 0.9, 0x3a3f47, x, 0.1, 0); });
    box(gan, px * 2 + 0.7, 0.7, 0.6, 0x23272e, 0, 6.35, 0);
    box(gan, px * 2 + 0.7, 0.08, 0.66, 0xd62828, 0, 6.0, 0);
    box(gan, 4.0, 0.8, 0.36, 0x0d0f12, 0, 5.45, -0.1);
    box(gan, 0.12, 0.6, 0.12, 0x2b2f36, -1.6, 5.85, -0.1); box(gan, 0.12, 0.6, 0.12, 0x2b2f36, 1.6, 5.85, -0.1);
    const pit = new THREE.Group(); prop.add(pit);
    if (this.TD.pitProps) this.TD.pitProps(this, pit, box, T);
    const baked = add(bakeMeshes([prop], World.scene)); baked.castShadow = true; baked.receiveShadow = true;
    prop.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.material) x.material.dispose(); });
    // banner on the gantry (front + back)
    const sTex = World.ctex(512, 64, (g, w, h) => {
      g.fillStyle = '#0a1d4a'; g.fillRect(0, 0, w, h);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { g.fillStyle = (r + c) % 2 ? '#fff' : '#111'; g.fillRect(c * 10 + 6, r * 10 + 12, 10, 10); g.fillRect(w - 66 + c * 10, r * 10 + 12, 10, 10); }
      g.fillStyle = '#ffd34d'; g.font = 'italic 900 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(this.TD.title, w / 2, h / 2 + 2);
    });
    const bw = px * 2 + 0.7, bannerG = [];
    [-1, 1].forEach(sd => { const p = new THREE.PlaneGeometry(bw - 1.2, 0.62); if (sd < 0) p.rotateY(Math.PI); p.translate(0, 6.35, 0.31 * sd); bannerG.push(p); });
    const ban = add(new THREE.Mesh(KG.mergeIdx(bannerG), new THREE.MeshStandardMaterial({ map: sTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: sTex, emissiveIntensity: 0.15 })));
    ban.position.copy(gan.position); ban.rotation.y = gan.rotation.y;
    this.banMat = ban.material;
    // the five start lights (instanced, colour per lamp)
    const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff }), 10);
    this.lamps = lm; const c0 = new THREE.Color(0.08, 0.015, 0.015);
    for (let k = 0; k < 10; k++) {
      const side = k < 5 ? -1 : 1, x = -1.4 + (k % 5) * 0.7;
      o.position.set(x, 5.45, -0.1 + side * 0.2); o.rotation.set(0, 0, 0); o.updateMatrix();
      gan.updateMatrix(); this._m.multiplyMatrices(gan.matrix, o.matrix); lm.setMatrixAt(k, this._m); lm.setColorAt(k, c0);
    }
    add(lm);
    // the venue itself (open circuits: ground, stands, trees, buildings ...)
    if (this.TD.scenery) this.TD.scenery(this, { T, add, box, KG, Y, HW, tp: (s, d, y) => this.tp(s, d, y), gantry: gan });
    // tyre smoke / skid marks / sparks pools
    this.buildFxPools();
  }
  autoStrips() {
    const T = this.T, st = new Uint8Array(T.N); for (let i = 0; i < T.N; i++) st[i] = T.KB[i] ? 0 : 1;
    return this.runs(st).map(([a, b]) => [a, b, b - a]).filter(r => r[2] > 40).sort((p, q) => q[2] - p[2]).slice(0, this.TD.nStrips || 3)
      .map(([a, b]) => { const i = T.w(Math.round(a + (b - a) * 0.45)); return [T.X[i], T.Z[i]]; });
  }
  /* contiguous runs of 1s in a circular mask: [[a, b], ...] (b inclusive, may exceed N for a wrapped run) */
  runs(mask) {
    const N = mask.length, out = []; let start = -1;
    let s0 = 0; while (s0 < N && mask[s0]) s0++;
    if (s0 === N) return [[0, N]];
    for (let k = 1; k <= N; k++) { const i = (s0 + k) % N, on = mask[i]; if (on && start < 0) start = s0 + k; if (!on && start >= 0) { out.push([start, s0 + k - 1]); start = -1; } }
    if (start >= 0) out.push([start, s0 + N]);
    return out;
  }
  buildFxPools() {
    // skid marks: ring buffer of quads
    const NQ = 900; this.skN = NQ; this.skK = 0;
    const g = new THREE.BufferGeometry(); this.skP = new Float32Array(NQ * 4 * 3); const idx = new Uint16Array(NQ * 6);
    for (let q = 0; q < NQ; q++) { const b = q * 4; idx.set([b, b + 2, b + 1, b + 1, b + 2, b + 3], q * 6); }
    g.setAttribute('position', new THREE.BufferAttribute(this.skP, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.skP.fill(0); for (let i = 1; i < this.skP.length; i += 3) this.skP[i] = -10;
    const sk = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x0a0a0a, transparent: true, opacity: 0.42, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -10 }));
    sk.frustumCulled = false; sk.renderOrder = 2; World.scene.add(sk); this.objs.push(sk); this.skMesh = sk; this.skDirty = false;
    // drift sparks: additive points
    const NS = 220; this.spN = NS; this.spK = 0;
    const sg = new THREE.BufferGeometry(); this.spP = new Float32Array(NS * 3); this.spC = new Float32Array(NS * 3); this.spV = new Float32Array(NS * 4);
    for (let i = 0; i < NS; i++) this.spP[i * 3 + 1] = -20;
    sg.setAttribute('position', new THREE.BufferAttribute(this.spP, 3)); sg.setAttribute('color', new THREE.BufferAttribute(this.spC, 3));
    const dot = World.ctex(32, 32, (c, w, h) => { const gr = c.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    const sp = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.16, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.frustumCulled = false; sp.renderOrder = 4; World.scene.add(sp); this.objs.push(sp); this.spPts = sp;
  }
  skid(k, w, x, z) {
    const L = k.skL[w];
    if (L.on && Math.hypot(x - L.x, z - L.z) < 0.28) return;
    if (L.on && Math.hypot(x - L.x, z - L.z) < 2) {
      const q = this.skK = (this.skK + 1) % this.skN, b = q * 12, P = this.skP;
      const dx = x - L.x, dz = z - L.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * 0.09, nz = dx / l * 0.09, y = (k.grass ? 0.012 : KC.Y + 0.01);
      P[b] = L.x + nx; P[b + 1] = y; P[b + 2] = L.z + nz; P[b + 3] = L.x - nx; P[b + 4] = y; P[b + 5] = L.z - nz;
      P[b + 6] = x + nx; P[b + 7] = y; P[b + 8] = z + nz; P[b + 9] = x - nx; P[b + 10] = y; P[b + 11] = z - nz;
      this.skDirty = true;
    }
    L.on = true; L.x = x; L.z = z;
  }
  spark(x, y, z, hex, n, vx, vz) {
    const c = this._sc || (this._sc = new THREE.Color()); c.setHex(hex);
    for (let j = 0; j < n; j++) {
      const i = this.spK = (this.spK + 1) % this.spN;
      this.spP[i * 3] = x; this.spP[i * 3 + 1] = y; this.spP[i * 3 + 2] = z;
      this.spV[i * 4] = vx * 0.3 + (Math.random() - 0.5) * 3; this.spV[i * 4 + 1] = 1 + Math.random() * 2.2; this.spV[i * 4 + 2] = vz * 0.3 + (Math.random() - 0.5) * 3; this.spV[i * 4 + 3] = 0.25 + Math.random() * 0.25;
      this.spC[i * 3] = c.r * 1.6; this.spC[i * 3 + 1] = c.g * 1.6; this.spC[i * 3 + 2] = c.b * 1.6;
    }
  }
  stepFx(dt) {
    const P = this.spP, V = this.spV, C = this.spC; let any = false;
    for (let i = 0; i < this.spN; i++) {
      if (V[i * 4 + 3] <= 0) continue; any = true; V[i * 4 + 3] -= dt;
      if (V[i * 4 + 3] <= 0) { P[i * 3 + 1] = -20; continue; }
      V[i * 4 + 1] -= 9.8 * dt; P[i * 3] += V[i * 4] * dt; P[i * 3 + 1] = Math.max(KC.Y, P[i * 3 + 1] + V[i * 4 + 1] * dt); P[i * 3 + 2] += V[i * 4 + 2] * dt;
      const f = 1 - dt * 3.5; C[i * 3] *= f; C[i * 3 + 1] *= f; C[i * 3 + 2] *= f;
    }
    if (any || this._spAny) { this.spPts.geometry.attributes.position.needsUpdate = true; this.spPts.geometry.attributes.color.needsUpdate = true; }
    this._spAny = any;
    if (this.skDirty) { this.skMesh.geometry.attributes.position.needsUpdate = true; this.skDirty = false; }
    this.boostTex.offset.y -= dt * 1.6;
    const nv = World.night || 0;
    this.reflMat.color.setRGB(0.55 + nv * 2.6, 0.36 + nv * 1.6, 0.08 + nv * 0.35);
    this.banMat.emissiveIntensity = 0.15 + nv * 0.9;
  }

  /* ---------- karts: 3 instanced draw calls for the whole field + a helmet per driver ---------- */
  buildKarts() {
    const n = this.parts.length, P = KG.part, NB = [], CB = [], WB = [];
    const CY = (r0, r1, h, s, open, t0, tl) => new THREE.CylinderGeometry(r0, r1, h, s || 12, 1, !!open, t0 || 0, tl || Math.PI * 2);
    const metal = 0x9aa1aa, dark = 0x1a1c21, chassis = 0x24272d, lowQ = World.quality === 'low', cs = lowQ ? 3 : 5, bs = lowQ ? 1 : 2;
    /* a rounded polygon (top view: x, forward z) extruded upwards with soft bevelled edges */
    const soft = (pts, r, h, bev) => {
      const sh = new THREE.Shape(), m = pts.length;
      for (let i = 0; i < m; i++) {
        const a = pts[(i - 1 + m) % m], b = pts[i], c = pts[(i + 1) % m];
        const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), ra = Math.min(r, la / 2), rc = Math.min(r, lc / 2);
        const p0 = [b[0] + (a[0] - b[0]) * ra / la, -(b[1] + (a[1] - b[1]) * ra / la)], p1 = [b[0] + (c[0] - b[0]) * rc / lc, -(b[1] + (c[1] - b[1]) * rc / lc)];
        if (i === 0) sh.moveTo(p0[0], p0[1]); else sh.lineTo(p0[0], p0[1]);
        sh.quadraticCurveTo(b[0], -b[1], p1[0], p1[1]);
      }
      sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: bs, curveSegments: cs });
      g.rotateX(-Math.PI / 2); return KG.smooth(g, 60);
    };
    const rect = (w, l, z0) => [[-w / 2, z0], [w / 2, z0], [w / 2, z0 + l], [-w / 2, z0 + l]];
    // --- dark chassis: tube frame, floor tray, curved seat, wheel, engine, exhaust, rear bumper
    NB.push(P(soft(rect(0.86, 1.36, -0.72), 0.12, 0.012, 0.012), chassis, 0, 0.075, 0));
    [-1, 1].forEach(sd => {
      NB.push(P(CY(0.022, 0.022, 1.18, 8), metal, sd * 0.5, 0.11, -0.06, Math.PI / 2));
      NB.push(P(CY(0.02, 0.02, 0.42, 8), metal, sd * 0.32, 0.12, 0.45, Math.PI / 2, sd * 0.55));
      NB.push(P(CY(0.022, 0.022, 0.2, 8), metal, sd * 0.53, 0.14, 0.6, 0, 0, Math.PI / 2));             // front stub axle
    });
    NB.push(P(CY(0.026, 0.026, 1.24, 10), metal, 0, 0.15, -0.6, 0, 0, Math.PI / 2));                    // rear axle
    NB.push(P(soft(rect(0.4, 0.4, -0.52), 0.12, 0.05, 0.03), 0x111317, 0, 0.12, 0));                    // seat cushion
    NB.push(P(CY(0.21, 0.2, 0.46, lowQ ? 10 : 16, true, Math.PI * 0.5, Math.PI), 0x111317, 0, 0.37, -0.36, -0.32));   // curved seat back
    NB.push(P(CY(0.018, 0.018, 0.57, 6), 0x2a2d33, 0, 0.38, 0.28, -0.885));                             // column
    NB.push(P(new THREE.TorusGeometry(0.14, 0.024, 8, lowQ ? 14 : 22), dark, 0, 0.56, 0.06, -0.45));    // steering wheel
    NB.push(P(CY(0.035, 0.035, 0.03, 10), 0x40454d, 0, 0.56, 0.06, -0.45 + Math.PI / 2));
    [0, 2.1, 4.2].forEach(a => NB.push(P(new THREE.BoxGeometry(0.12, 0.018, 0.012), 0x2f333a, 0, 0.56, 0.06, -0.45, 0, a + Math.PI / 2)));
    NB.push(P(soft(rect(0.24, 0.3, -0.68), 0.05, 0.18, 0.03), 0x464b53, -0.4, 0.18, 0));                 // engine block
    NB.push(P(CY(0.09, 0.09, 0.2, 12), 0xb9bec6, -0.4, 0.46, -0.53, 0, 0, Math.PI / 2));                 // head (finned look)
    NB.push(P(CY(0.03, 0.03, 0.34, 8), 0xc8ccd2, -0.48, 0.3, -0.72, Math.PI / 2));                       // exhaust pipe
    NB.push(P(CY(0.06, 0.06, 0.26, 12), 0x9aa1aa, -0.5, 0.3, -0.98, Math.PI / 2));                       // silencer
    NB.push(P(CY(0.085, 0.085, 0.22, 12), dark, 0.42, 0.3, -0.48, Math.PI / 2));                         // airbox
    NB.push(P(CY(0.035, 0.035, 1.16, 10), 0x15171b, 0, 0.19, -0.99, 0, 0, Math.PI / 2));                 // rear bumper bar
    [-1, 1].forEach(sd => { NB.push(P(new THREE.SphereGeometry(0.045, 8, 6), 0x15171b, sd * 0.58, 0.19, -0.99)); NB.push(P(CY(0.02, 0.02, 0.3, 6), metal, sd * 0.38, 0.17, -0.85, Math.PI / 2, sd * 0.5)); });
    // --- team colour bodywork (white = player colour, dark grey = accent)
    CB.push(P(soft([[-0.47, 0.66], [0.47, 0.66], [0.36, 1.02], [-0.36, 1.02]], 0.11, 0.08, 0.05), 0xffffff, 0, 0.13, 0));   // nose fairing
    CB.push(P(soft([[-0.3, 0.68], [0.3, 0.68], [0.22, 0.92], [-0.22, 0.92]], 0.08, 0.03, 0.03), 0x2b2d33, 0, 0.24, 0));      // nose top accent
    [-1, 1].forEach(sd => {
      CB.push(P(soft([[-0.09, -0.38], [0.09, -0.38], [0.08, 0.26], [-0.07, 0.3]].map(q => [q[0] * sd, q[1]]), 0.07, 0.07, 0.045), 0xffffff, sd * 0.64, 0.12, 0));   // side pod
      CB.push(P(soft(rect(0.06, 0.5, -0.3), 0.03, 0.005, 0.012), 0x2b2d33, sd * 0.66, 0.245, 0));       // pod stripe
    });
    const fp = new THREE.Shape(); fp.moveTo(-0.17, 0); fp.lineTo(0.17, 0); fp.quadraticCurveTo(0.2, 0.0, 0.19, 0.06); fp.lineTo(0.13, 0.26); fp.quadraticCurveTo(0.12, 0.3, 0.08, 0.3); fp.lineTo(-0.08, 0.3); fp.quadraticCurveTo(-0.12, 0.3, -0.13, 0.26); fp.lineTo(-0.19, 0.06); fp.quadraticCurveTo(-0.2, 0, -0.17, 0);
    CB.push(P(KG.smooth(new THREE.ExtrudeGeometry(fp, { depth: 0.02, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: bs, curveSegments: cs }), 60), 0xffffff, 0, 0.2, 0.6, 0.38));   // front panel
    CB.push(P(CY(0.215, 0.205, 0.17, lowQ ? 10 : 16, true, Math.PI * 0.55, Math.PI * 0.9), 0xffffff, 0, 0.56, -0.41, -0.32));     // seat-back colour band
    CB.push(P(soft([[-0.6, -1.06], [0.6, -1.06], [0.56, -0.9], [-0.56, -0.9]], 0.06, 0.05, 0.035), 0xffffff, 0, 0.2, 0));             // rear bumper fairing
    CB.push(P(soft([[-0.5, -1.065], [0.5, -1.065], [0.48, -1.0], [-0.48, -1.0]], 0.02, 0.012, 0.01), 0x2b2d33, 0, 0.255, 0));          // fairing accent
    // --- wheel: rounded tyre profile (lathe), rim with spokes and hub cap
    const prof = [[0.084, -0.087], [0.116, -0.087], [0.13, -0.079], [0.139, -0.058], [0.142, -0.02], [0.142, 0.02], [0.139, 0.058], [0.13, 0.079], [0.116, 0.087], [0.084, 0.087]].map(q => new THREE.Vector2(q[0], q[1]));
    WB.push(P(new THREE.LatheGeometry(prof, lowQ ? 12 : 18), 0x141518, 0, 0, 0, 0, 0, Math.PI / 2));
    WB.push(P(CY(0.086, 0.086, 0.168, lowQ ? 10 : 14), 0xc4c9cf, 0, 0, 0, 0, 0, Math.PI / 2));
    WB.push(P(new THREE.TorusGeometry(0.08, 0.008, 4, lowQ ? 10 : 14), 0xe6e9ec, 0.086, 0, 0, 0, Math.PI / 2));
    WB.push(P(new THREE.TorusGeometry(0.08, 0.008, 4, lowQ ? 10 : 14), 0xe6e9ec, -0.086, 0, 0, 0, Math.PI / 2));
    for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; WB.push(P(new THREE.BoxGeometry(0.012, 0.13, 0.022), 0x6d737b, 0.087, 0, 0, a)); WB.push(P(new THREE.BoxGeometry(0.012, 0.13, 0.022), 0x6d737b, -0.087, 0, 0, a)); }
    WB.push(P(CY(0.028, 0.028, 0.19, 8), 0x23262b, 0, 0, 0, 0, 0, Math.PI / 2));
    const mk = (geos, rough, metal, count, side) => { const m = new THREE.InstancedMesh(KG.merge(geos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, side: side || THREE.FrontSide }), count); m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); World.scene.add(m); this.objs.push(m); return m; };
    this.kN = mk(NB, 0.5, 0.35, n, THREE.DoubleSide); this.kC = mk(CB, 0.28, 0.25, n, THREE.DoubleSide); this.kW = mk(WB, 0.7, 0.2, n * 4);
    const col = new THREE.Color();
    this.parts.forEach((p, i) => this.kC.setColorAt(i, col.setHex(p.color)));
    this.kC.instanceColor.needsUpdate = true;
    // number plate on the nose: one instanced quad, each kart picks its cell of a number atlas
    const nums = this.parts.map(p => String(((p.num || 0) % 100) || 1));
    const nTex = World.ctex(1024, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      nums.forEach((t, i) => { const x = i * 128; g.fillStyle = '#f6f6f4'; g.beginPath(); g.moveTo(x + 14, 4); g.lineTo(x + 114, 4); g.quadraticCurveTo(x + 124, 4, x + 124, 14); g.lineTo(x + 124, 50); g.quadraticCurveTo(x + 124, 60, x + 114, 60); g.lineTo(x + 14, 60); g.quadraticCurveTo(x + 4, 60, x + 4, 50); g.lineTo(x + 4, 14); g.quadraticCurveTo(x + 4, 4, x + 14, 4); g.fill();
        g.fillStyle = '#111'; g.font = 'italic 900 46px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 64, 34); });
    });
    nTex.wrapS = nTex.wrapT = THREE.ClampToEdgeWrapping;
    const pg = new THREE.PlaneGeometry(0.27, 0.135); pg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(0, 0.255, 1.045), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.42, 0, 0)), new THREE.Vector3(1, 1, 1)));
    const an = new Float32Array(n); for (let i = 0; i < n; i++) an[i] = i;
    pg.setAttribute('aNum', new THREE.InstancedBufferAttribute(an, 1));
    const pm = new THREE.MeshStandardMaterial({ map: nTex, transparent: true, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    pm.onBeforeCompile = sh => { sh.vertexShader = 'attribute float aNum;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n  vUv.x = (vUv.x + aNum) / 8.0;'); };
    this.kP = new THREE.InstancedMesh(pg, pm, n); this.kP.frustumCulled = false; this.kP.instanceMatrix.setUsage(THREE.DynamicDrawUsage); World.scene.add(this.kP); this.objs.push(this.kP);
    this.WL = [[0.57, 0.14, 0.6, 0.92, 0.99], [-0.57, 0.14, 0.6, 0.92, 0.99], [0.6, 0.148, -0.6, 1.22, 1.05], [-0.6, 0.148, -0.6, 1.22, 1.05]];   // x, y, z, width scale, radius scale
    // helmets (child of each driver's head) + hide hair while the helmet is on
    const hg = new THREE.SphereGeometry(0.154, 18, 12), hp = hg.attributes.position, hc = new Float32Array(hp.count * 3);
    for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i); const visor = z > 0.05 && y > -0.035 && y < 0.07 && Math.abs(x) < 0.13; const c = visor ? 0.03 : y < -0.06 && z > 0.02 ? 0.85 : 1; hc[i * 3] = c; hc[i * 3 + 1] = c; hc[i * 3 + 2] = visor ? 0.05 : c; }
    hg.setAttribute('color', new THREE.BufferAttribute(hc, 3)); this.helmetGeo = hg;
    this.proxies = [];
    this.parts.forEach((p, i) => {
      const a = p.ath, h = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ vertexColors: true, color: p.color, roughness: 0.25, metalness: 0.2 }));
      h.position.set(0, 0.07, 0.005); h.scale.set(1, 1.04, 1.06); h.castShadow = true; a.headG.add(h); p._helmet = h;
      p._hair = [a.hairM, a.tail].concat(a.headG.children.filter(c => c.isMesh && c.material === a.mats.kit)).filter(Boolean).map(m => [m, m.visible]); p._hair.forEach(([m]) => m.visible = false);
      const pr = new THREE.Object3D(); pr.rotation.order = 'YXZ'; pr.userData.i = i; this.proxies.push(pr);
      p.ki = i; p.kpose = mkPose(); copyPose(KPOSE, p.kpose);
    });
  }

  /* ---------- grid: seeded order, humans start mid-pack ---------- */
  setupGrid() {
    const T = this.T, order = this.parts.slice();
    for (let i = order.length - 1; i > 0; i--) { const j = (this.rnd() * (i + 1)) | 0; [order[i], order[j]] = [order[j], order[i]]; }
    const hum = order.filter(p => !p.cpu), bots = order.filter(p => p.cpu);
    // bots in a random order, humans just ahead of the middle of the pack
    const out = bots.slice(), mid = Math.min(out.length, Math.max(0, Math.floor((order.length - 1) / 2) - Math.floor(hum.length / 2)));
    out.splice(mid, 0, ...hum);
    this.gridOrder = out;
    out.forEach((p, slot) => {
      const [s, d] = this.gridSlots[slot], i = T.w(Math.round(s / T.ds));
      const x = T.X[i] + T.TZ[i] * d, z = T.Z[i] - T.TX[i] * d;
      p.k = {
        x, z, px: x, pz: z, vh: T.H[i], v: 0, slip: 0, s: 0, yaw: T.H[i], pyaw: T.H[i], roll: 0, i, d, sl: T.S[i], slPrev: T.S[i], cross: -1, cp: true, dist: T.S[i] - T.L,
        drift: false, dDir: 0, dT: 0, charge: 0, m: 0, boostT: 0, ghost: 0, fin: null, best: null, lapT0: null, laps: [], lastLap: null, ww: 0, stuck: 0, grass: false, kerb: false,
        inp: { L: false, R: false, D: false, kL: false, kR: false, ax: 0, axOn: false, dir: 0 }, last: 'L', launched: false, jump: false, holdT: 0, react: null,
        spin: 0, steerVis: 0, vMul: 1, bumpT: 0, fxT: 0, smT: 0, exT: 0, skL: [{ on: false, x: 0, z: 0 }, { on: false, x: 0, z: 0 }], place: slot + 1, slot, net: null, gap: 0,
        latA: 0, bob: 0, wasPlace: slot + 1, ry: KC.Y, draft: 0
      };
      if (p.cpu) {
        const sk = p.skill;
        p.kb = { skill: sk, drift: sk > 0.42, rel: 0.78 + (this.rnd() - 0.5) * 0.08, relSd: 0.05 + (1 - sk) * 0.2, lineK: 0.75 + sk * 0.25, bias: (slot & 1 ? -1 : 1) * 1.4, avoid: 0, cd: 0, react: 0.17 + this.rnd() * 0.22 * (1.25 - sk), jumpAt: this.rnd() < 0.03 * (1 - sk) ? 1 + (this.rnd() * 4 | 0) : 0, wob: this.rnd() * 10 };
        p.k.vMul0 = 0.92 + 0.05 * sk;
      } else p.k.vMul0 = 1;
      p.k.vMul = p.k.vMul0;
    });
  }

  /* ---------- HUD ---------- */
  buildHud() {
    const hud = document.getElementById('hud'), el = (id, tag, html, par) => { const e = document.createElement(tag || 'div'); e.id = id; if (html) e.innerHTML = html; (par || hud).appendChild(e); return e; };
    document.body.classList.add('kartev'); if (this.me) document.body.classList.add('k1');
    this.dom = [];
    if (this.me) {
      const kh = el('kHud', 'div', `<div class="kp"><b>-</b><i>/${this.parts.length}</i></div><div class="kl"><span>LAP</span><b>1/${this.laps}</b></div><div class="kt"><span class="kg"></span><b>0:00.00</b><small></small></div>`);
      this.dom.push(kh); this.hP = kh.querySelector('.kp b'); this.hL = kh.querySelector('.kl b'); this.hT = kh.querySelector('.kt b'); this.hB = kh.querySelector('.kt small'); this.hG = kh.querySelector('.kg');
      const sp = el('kSpd', 'div', `<div class="sp"><b>0</b><i>KM/H</i></div>`); this.dom.push(sp); this.hS = sp.querySelector('.sp b'); this.hSp = sp.querySelector('.sp');
      this.mt = Juice.meter('kmt', { kind: 'bar', parent: sp, label: 'Turbo', zones: this.mtZones() }); if (this.mt) { this.mt.show(false); sp.insertBefore(this.mt.el, sp.firstChild); }
      const cb = el('kCam', 'button', ''); this.dom.push(cb); this.camBtn = cb; cb.title = 'Camera (C)'; this.camLabel();
      cb.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.cycleCam(); });
      if (matchMedia('(pointer:coarse)').matches && window.DeviceOrientationEvent) {
        const b = el('kTilt', 'button', 'TILT'); this.dom.push(b); this.tiltBtn = b;
        b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); this.toggleTilt(); });
      }
    } else if (this.locals.length > 1) {
      this.cards = new Map();
      this.locals.forEach(p => {
        const c = document.createElement('div'); c.className = 'pc kc'; c.dataset.pid = p.id; c.style.borderTopColor = hex(p.color);
        c.innerHTML = `<div class="nm"><span>${esc(p.name)}</span><span class="sp"></span></div><div class="kr"><b>P-</b><span>LAP 1/${this.laps}</span><span class="v">0 km/h</span></div><div class="k">${this.ctx.keyName(p, 'tap')} ◀ ▶ ${this.ctx.keyName(p, 'act')}</div>`;
        document.getElementById('lanes').appendChild(c);
        const h = { el: c, pos: c.querySelector('.kr b'), lap: c.querySelector('.kr span'), v: c.querySelector('.kr .v'), mt: Juice.meter('kmt_' + p.id, { kind: 'bar', parent: c, label: 'Turbo', zones: this.mtZones() }) };
        if (h.mt) h.mt.show(false); this.cards.set(p.id, h);
      });
    }
    const map = el('kMap', 'canvas'); this.dom.push(map); this.map = map; this.mapBg = null;
    const warn = el('kWarn', 'div', '↺ WRONG WAY'); this.dom.push(warn); this.warn = warn;
    const lights = el('kLights', 'div', '<i></i><i></i><i></i><i></i><i></i>'); this.dom.push(lights); this.lightEl = lights; this.lightDots = Array.from(lights.children);
    if (this.locals.length) { this.speedEl = el('eaSpeed'); this.dom.push(this.speedEl); this._sl = -1; }
    // touch buttons read as steering while the karts are out
    this._tLbl = ['tTap', 'tAct'].map((id, i) => { const b = document.getElementById(id), e = b && b.querySelector('b'); if (!e) return null; const old = e.innerHTML; e.innerHTML = i ? '▶' : '◀'; e.style.fontSize = '34px'; e.style.fontStyle = 'normal'; return [e, old]; });
  }
  camLabel() { if (this.camBtn) this.camBtn.innerHTML = `<i>CAM</i> ${KCAM_NAME[this.camMode].toUpperCase()}`; }
  cycleCam() {
    if (!this.me || this.dead) return;
    this.camMode = KCAMS[(KCAMS.indexOf(this.camMode) + 1) % KCAMS.length];
    try { localStorage.setItem('mr_kartcam', this.camMode); } catch (e) { }
    this.cam.init = false; this.cam.pInit = false; this.cam.fInit = false;
    this.camLabel(); Juice.hint(KCAM_NAME[this.camMode] + ' view', 900); Juice.haptic && Juice.haptic(8);
  }
  hideHead(on) { const p = this.me; if (!p || this._hh === on) return; this._hh = on; p.ath.headG.visible = !on; }
  mtZones() { return [{ from: 0, to: KC.mtGood, cls: 'cold' }, { from: KC.mtGood, to: KC.mtP0, cls: 'good' }, { from: KC.mtP0, to: KC.mtP1, cls: 'perfect' }, { from: KC.mtP1, to: 1, cls: 'warn' }]; }
  toggleTilt() {
    const on = !this.tilt;
    const go = () => {
      this.tilt = on; this.tiltBtn && this.tiltBtn.classList.toggle('on', on);
      if (on && !this._ori) { this._ori = e => { const p = this.me; if (!p || !this.tilt || e.gamma == null) return; const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0; const a = ang === 90 ? e.beta : (ang === -90 || ang === 270) ? -e.beta : e.gamma; p.k.inp.ax = clamp(-a / 20, -1, 1); p.k.inp.axOn = Math.abs(p.k.inp.ax) > 0.06; }; addEventListener('deviceorientation', this._ori); }
      if (!on && this.me) { this.me.k.inp.axOn = false; this.me.k.inp.ax = 0; }
      Juice.hint(on ? 'Tilt to steer · both buttons to drift' : 'Buttons to steer', 1800);
    };
    if (on && window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') DeviceOrientationEvent.requestPermission().then(r => { if (r === 'granted') go(); }).catch(() => { });
    else go();
  }
  /* touch: drag anywhere on the picture to steer (analog); keyboard extras are claimed through keyRoute */
  onKeyDrag() {
    const c = document.getElementById('c'); if (!c || !this.me) return;
    this._drag = null;
    this._pd = e => { if (e.pointerType !== 'touch' || this.phase === 'intro') return; this._drag = { id: e.pointerId, x: e.clientX }; };
    this._pm = e => { const d = this._drag; if (!d || d.id !== e.pointerId || !this.me) return; const ax = clamp(-(e.clientX - d.x) / 60, -1, 1); this.me.k.inp.ax = ax; this.me.k.inp.axOn = Math.abs(ax) > 0.08; };
    this._pu = e => { const d = this._drag; if (!d || d.id !== e.pointerId) return; this._drag = null; if (this.me && !this.tilt) { this.me.k.inp.ax = 0; this.me.k.inp.axOn = false; } };
    c.addEventListener('pointerdown', this._pd); addEventListener('pointermove', this._pm); addEventListener('pointerup', this._pu); addEventListener('pointercancel', this._pu);
  }

  /* ---------- input (game.js routes TAP / ACTION per player; keyRoute claims P1's extra keys) ---------- */
  input(p, kind, down) {
    const k = p.k; if (!k || this.dead) return;
    if (kind === 'tap') { if (down) { k.inp.L = true; this.press(p, 'L'); } else k.inp.L = false; }
    else if (kind === 'act') { k.inp.R = !!down; if (down) this.press(p, 'R'); }
  }
  tapUp(p) { if (p.k) p.k.inp.L = false; }
  keyRoute(code, down) {
    const p = this.locals.find(q => (q.ks || 0) === 0); if (!p || !p.k || this.dead) return false;
    if (down && (Cine.active || Replay.active)) return false;
    const arrows = !this.locals.some(q => q.ks === 3);
    const k = p.k;
    if (code === 'KeyC' && this.me) { if (down && !Cine.active && !Replay.active) this.cycleCam(); return true; }
    if (code === 'Space') { k.inp.D = !!down; if (down) this.press(p, 'D'); return true; }
    if (arrows && code === 'ArrowLeft') { k.inp.kL = !!down; if (down) this.press(p, 'L'); return true; }
    if (arrows && code === 'ArrowRight') { k.inp.kR = !!down; if (down) this.press(p, 'R'); return true; }
    if (code === 'KeyD' && !this.locals.some(q => q !== p && (q.ks || 0) !== 0 && KEYSETS[q.ks] && (KEYSETS[q.ks].tap === 'KeyD' || KEYSETS[q.ks].act === 'KeyD'))) { k.inp.kR = !!down; if (down) this.press(p, 'R'); return true; }
    return false;
  }
  /* a fresh press: launch at lights out, or a jump start while the lights are on */
  press(p, which) {
    const k = p.k; if (which !== 'D') k.last = which;
    if (!this.ctx.isOwner(p)) return;
    if (this.phase === 'grid' && this.lights >= 1 && !k.jump) {
      k.jump = true; Juice.judge(p, 'foul', 'Jump start'); Juice.hint('Jump start · +1 s', 1800); Audio2.aww && Audio2.aww();
    } else if (this.phase === 'race' && !k.launched && !k.jump) this.launch(p, this.raceT);
  }
  launch(p, rt) {
    const k = p.k; k.launched = true; k.react = rt;
    const g = rt <= 0.22 ? 'perfect' : rt <= 0.42 ? 'great' : 'good';
    if (g === 'perfect') k.boostT = KC.bLaunch; else if (g === 'great') k.boostT = KC.bLaunch * 0.5;
    if (this.ctx.isLocalHuman(p)) { Juice.judge(p, g, g === 'perfect' ? 'Perfect start' : g === 'great' ? 'Great start' : 'Go'); if (g !== 'good') Juice.snd('whoosh', 0.6); }
  }

  /* ---------- intro flyover (skippable) ---------- */
  introCine() {
    const T = this.T, E = EVENTS[this.key], ctx = this.ctx;
    const IN = this.TD.intro || {}, [x0, x1, z0, z1] = T.box, ext = Math.max(x1 - x0, z1 - z0);
    const OR = IN.orbit || { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, rx: (x1 - x0) * 0.62 + 40, rz: (z1 - z0) * 0.62 + 40, y: ext * 0.38 + 30 };
    let sC, sH;
    if (IN.corners) { sC = T.S[T.near(IN.corners[0][0], IN.corners[0][1])]; sH = T.S[T.near(IN.corners[1][0], IN.corners[1][1])]; }
    else { const o = []; for (let i = 0; i < T.N; i += 4) o.push(i); o.sort((a, b) => Math.abs(T.K[b]) - Math.abs(T.K[a])); const a = o[0], b = o.find(i => Math.min(Math.abs(i - a), T.N - Math.abs(i - a)) > T.N * 0.25) || o[1]; sC = T.S[a]; sH = T.S[b]; }
    const at = (s) => { const i = T.w(Math.round(s / T.ds)); return i; };
    const lineP = (s, y, out) => { const i = at(s), d = T.LN[i]; out.set(T.X[i] + T.TZ[i] * d, y, T.Z[i] - T.TX[i] * d); return out; };
    const g0 = this.tp(0, 0, 0), gb = this.tp(T.L - 26, -6.5, 2.4);
    const shots = [
      { d: 3.6, fov: [54, 46], cam: u => { const a = 2.45 + u * 0.85; return { p: V3(OR.cx + Math.cos(a) * OR.rx, OR.y - u * OR.y * 0.3, OR.cz + Math.sin(a) * OR.rz), l: V3(OR.cx, 0, OR.cz) }; },
        on: () => { TV.title(E.icon, this.TD.title, eventSub(), 3400); Audio2.cheer(0.6); World.excite(0.5); } },
      { d: 2.9, fov: 58, linear: true, cam: u => { const s = sC - 34 + u * 46; return { p: lineP(s, 1.15, V3()), l: lineP(s + 13, 0.5, V3()) }; } },
      { d: 3.0, fov: 56, linear: true, cam: u => { const s = sH - 30 + u * 44; return { p: lineP(s, 1.3, V3()), l: lineP(s + 12, 0.6, V3()) }; } },
      { d: 2.6, fov: [36, 30], p0: this.tp(-7, 3.2, 1.2), p1: this.tp(-5, 2.4, 1.6), l0: V3(g0.x, 5.4, g0.z), l1: V3(g0.x, 5.5, g0.z) }
    ];
    this.gridOrder.forEach((p, slot) => {
      if (!ctx.isLocalHuman(p)) return;
      const k = p.k, fx = Math.sin(k.vh), fz = Math.cos(k.vh), sx = Math.cos(k.vh), sz = -Math.sin(k.vh);
      shots.push({ d: 1.7, fov: 30, p0: V3(k.x + fx * 3.6 + sx * 1.4, 1.0, k.z + fz * 3.6 + sz * 1.4), p1: V3(k.x + fx * 3.0 + sx * 0.9, 1.05, k.z + fz * 3.0 + sz * 0.9), l0: V3(k.x, 0.75, k.z), l1: V3(k.x, 0.8, k.z),
        on: () => TV.lower(pFlag(p), p.name, `Grid P${slot + 1} · ${pCode(p)} · ${pTag(p)}`) });
    });
    shots.push({ d: 3.4, fov: [46, 42], p0: gb, p1: this.tp(T.L - 22, -5.5, 2.0), l0: this.tp(T.L - 6, 0.5, 0.6), l1: this.tp(T.L - 4, 0.8, 0.6),
      on: () => { TV.hideLower(); TV.table(E.icon, this.TD.title, `Grid · ${this.laps} laps · ${Math.round(T.L)} m`, [{ h: 'GRID', cls: 'num' }], this.gridOrder.map((p, i) => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [i + 1], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3500 }); } });
    Cine.play(shots, () => { TV.hideBanner(); if (ctx.isHost()) this.hostGo(); });
  }
  hostGo() { if (this.dead || this.phase !== 'intro') return; this.ctx.send({ t: 'go', d: +(0.5 + this.rnd() * 1.3).toFixed(2) }); }
  msg(m) {
    if (m.t === 'go') {
      if (this.ctx.isHost()) this.lastMsg = m;
      if (this.went) return; this.went = true; Cine.end(false); TV.clear();
      this.phase = 'grid'; this.gridT = 0; this.goDelay = m.d || 1; this.lights = 0;
      if (this.locals.length) Juice.hint('{TAP} left · {ACTION} right · both to drift', 3600);
      this.startEngines(); World.excite(0.25);
    } else if (m.t === 'done') {
      const p = this.part(m.pid); if (!p) return;
      if (!this.ctx.isOwner(p) && p.k.fin == null) { p.k.fin = m.time; p.k.best = m.best; p.k.cross = this.laps; this.onFinishSeen(p); }
      if (this.ctx.isHost()) this.checkEnd();
    }
  }
  part(id) { return this.parts.find(p => p.id === id); }
  catchUp(m) { if (m.t === 'go' && !this.went) { m.ei = evTag(); G.ev.msg(m); } }
  startEngines() {
    this.engines = [];
    if (!(window.Audio2 && Audio2.engine)) return;
    const mk = p => { try { const e = Audio2.engine(); if (e) this.engines.push({ p, e }); } catch (err) { } };
    this.locals.forEach(mk);
    if (this.me) { const s = this.me.k.slot; const b = this.gridOrder.find((q, i) => q.cpu && Math.abs(i - s) <= 2); if (b) { mk(b); this.engines[this.engines.length - 1].bot = true; } }
  }

  /* ---------- main update ---------- */
  update(dt) {
    if (this.dead) return;
    this.t += dt;
    this.pollPads();
    if (this.TD.update) try { this.TD.update(this, dt); } catch (e) { console.error(e); }
    if (this.phase === 'grid') this.updateLights(dt);
    if (this.phase !== 'intro') {
      this.acc += dt; let n = 0;
      while (this.acc >= KC.H && n < 12) { this.step(KC.H); this.acc -= KC.H; n++; }
      if (n >= 12) this.acc = 0;
      if (this.phase === 'race' || this.phase === 'over') {
        this.recT += dt; if (this.recT >= 1 / 60 && !(this.recStop != null && this.raceT > this.recStop)) { this.rec.tick(this.recT); this.recT = 0; }
      }
    }
    const a = this.phase === 'intro' ? 1 : clamp(this.acc / KC.H, 0, 1);
    this.syncVisuals(a, dt); this.writeInstances(); this.stepFx(dt);
    if (!Cine.active && !Replay.active) this.camera(dt); else this.hideHead(false);
    this.hudUpdate(dt);
    this.audio();
    if (this.ctx.isHost() && !this.ended && this.phase === 'race') this.checkEnd();
  }
  updateLights(dt) {
    this.gridT += dt;
    const on = this.gridT < 1.2 ? 0 : Math.min(5, 1 + Math.floor((this.gridT - 1.2) / 0.9));
    if (on !== this.lights) {
      this.lights = on; Audio2.beep(false); World.excite(0.2 + on * 0.06);
      this.setLamps(on);
      if (on === 5) this.outAt = 1.2 + 4 * 0.9 + 0.9 + this.goDelay;
      this.parts.forEach(p => { if (p.kb && p.kb.jumpAt && p.kb.jumpAt === on && this.ctx.isOwner(p)) this.press(p, 'L'); });
      if (on === 3 && this.locals.length) Juice.hint('Launch on lights out', 1600);
      if (on === 1 && this.me) { let seen = 1; try { seen = localStorage.getItem('mr_kartcamhint'); localStorage.setItem('mr_kartcamhint', '1'); } catch (e) { } if (!seen) Juice.hint(matchMedia('(pointer:coarse)').matches ? 'Tap CAM to change view' : 'C · change camera', 1100); }
    }
    if (this.lights === 5 && this.gridT >= this.outAt) {
      this.phase = 'race'; this.raceT = this.gridT - this.outAt; this.setLamps(0);
      Audio2.beep(true); Juice.snd('whoosh', 0.9); TV.pop('GO!', 'green', 800); World.excite(0.8); Audio2.cheer(0.8); Juice.shake(0.1, 0.25);
      this.parts.forEach(p => { const k = p.k; if (k.jump) { k.launched = true; k.holdT = 1.0; if (this.ctx.isLocalHuman(p)) TV.pop('+1 s', 'red', 1000); } });
      this.ckT[0] = 0;
    }
  }
  setLamps(n) {
    const on = this._lc1 || (this._lc1 = new THREE.Color(2.6, 0.06, 0.03)), off = this._lc0 || (this._lc0 = new THREE.Color(0.09, 0.012, 0.012));
    for (let k = 0; k < 10; k++) this.lamps.setColorAt(k, (k % 5) < n ? on : off);
    this.lamps.instanceColor.needsUpdate = true;
    this.lightDots.forEach((d, i) => d.classList.toggle('r', i < n));
    this.lightEl.classList.toggle('on', this.phase === 'grid' && this.locals.length > 0);
  }

  /* ---------- fixed-step simulation ---------- */
  step(h) {
    if (this.phase === 'race' || this.phase === 'over') this.raceT += h;
    const T = this.T;
    // rubber band: bots ease off when they lead the best human, push a little when behind
    const ps = this.parts; let hd = -1e9;
    for (let n = 0; n < ps.length; n++) { const p = ps[n]; if (!p.cpu && p.k.fin == null) hd = Math.max(hd, p.k.dist); }
    for (let n = 0; n < ps.length; n++) {
      const p = ps[n], k = p.k; k.px = k.x; k.pz = k.z; k.pyaw = k.yaw;
      if (!this.ctx.isOwner(p)) { this.stepRemote(p, k, h); continue; }
      if (p.cpu && hd > -1e8 && k.fin == null) { const D = k.dist - hd; k.vMul = k.vMul0 * (D > 0 ? 1 - Math.min(0.06, D / 450) : 1 + Math.min(0.025, -D / 600)); }
      if (this.phase === 'race' && !k.launched) { const r = p.kb ? p.kb.react : 0.55; if (this.raceT >= r) this.launch(p, this.raceT); }
      if (p.kb && (p.cpu || k.auto || k.fin != null)) this.brain(p, k, h);
      this.stepKart(p, k, h);
    }
    this.collideKarts();
    // slipstream: a kart tucked in behind another gains a little top speed
    if (this.phase === 'race' && ((this._dsT = (this._dsT || 0) + 1) % 6 === 0)) for (let n = 0; n < ps.length; n++) {
      const k = ps[n].k; let dr = 0;
      for (let m = 0; m < ps.length; m++) { if (m === n) continue; const Q = ps[m].k, dd = Q.dist - k.dist; if (dd > 1.5 && dd < 14 && Math.abs(Q.d - k.d) < 1.3 && Q.v > 10) dr = Math.max(dr, 1 - dd / 16); }
      k.draft = dr;
    }
    if (this.phase === 'race') for (let n = 0; n < ps.length; n++) { const k = ps[n].k, ci = Math.floor((k.dist + 40) / 10); if (ci >= 0 && ci < this.ckT.length && this.ckT[ci] < 0) this.ckT[ci] = this.raceT; }
  }
  stepKart(p, k, h) {
    const T = this.T, C = KC, I = k.inp;
    const racing = this.phase !== 'intro' && this.phase !== 'grid' && k.launched && k.holdT <= 0;
    if (k.holdT > 0) k.holdT -= h;
    if (k.ghost > 0) k.ghost -= h;
    const bL = I.L || I.kL, bR = I.R || I.kR, bD = I.D, both = (bL && bR) || bD, any = bL || bR || bD;
    let st = I.axOn ? I.ax : 0;
    if (!both) { const dig = (bL ? 1 : 0) - (bR ? 1 : 0); if (dig && Math.abs(dig) >= Math.abs(st)) st = dig; }
    k.drLock = Math.max(0, (k.drLock || 0) - h);
    // drift start / end
    if (!k.drift && both && racing && k.v > C.dMin && !k.drLock) {
      let dir = I.dir;
      if (!dir) { if (Math.abs(k.s) > 0.2) dir = Math.sign(k.s); else if (I.axOn && Math.abs(I.ax) > 0.2) dir = Math.sign(I.ax); else { let a = 0; for (let j = 5; j <= 22; j++) a += T.K[T.w(k.i + j)]; dir = Math.abs(a / 18) > 1 / 90 ? Math.sign(a) : (k.last === 'R' ? -1 : 1); } }
      k.drift = true; k.dDir = dir; k.dT = 0; k.charge = 0; k.mtStage = 0;
      if (this.ctx.isLocalHuman(p)) { Juice.haptic(10); if (!this._dh) { this._dh = 1; Juice.hint('Release in the gold for a turbo', 2200); } }
    } else if (k.drift && (!any || k.v < 6 || !racing)) this.endDrift(p, k, any ? false : true);
    let target = C.vTop * k.vMul * (1 + 0.05 * k.draft), accel = C.acc * (1 - 0.5 * k.v / C.vTop);
    if (k.fin != null) target *= 0.6;
    if (k.drift) {
      let m = 0;
      const inside = k.dDir > 0 ? bL : bR, outside = k.dDir > 0 ? bR : bL;
      if (bD && !(bL && bR)) m = inside ? 1 : outside ? -1 : 0; else if (!bD) m = inside && outside ? 0 : inside ? 1 : outside ? -1 : 0;
      if (I.axOn && Math.abs(I.ax) > 0.15) m = clamp(I.ax * k.dDir * 1.4, -1, 1);
      k.m = m; k.dT += h;
      const vf = clamp(k.v / 12, 0.35, 1);
      k.vh += k.dDir * (C.dOm + C.dOmK * m) * vf * h;
      k.slip += (k.dDir * (0.42 + 0.1 * m) - k.slip) * Math.min(1, h * 7);
      target *= C.dTop - 0.1 * Math.max(0, m);
      if (k.dT < 0.22) k.v -= C.dBrake * h;
      k.charge = Math.min(1.25, k.charge + h * C.charge * (1 + 0.25 * Math.max(0, m)));
      k.s += (-k.dDir * (0.35 - 0.25 * m) - k.s) * Math.min(1, h * 10);     // counter-steer look on the front wheels
    } else {
      k.s += (st - k.s) * Math.min(1, h * (I.axOn ? 14 : 9));
      const omMax = Math.min(C.steerLow, (C.aLat + (k.boostT > 0 ? 7 : 0)) / Math.max(k.v, 0.5)) * clamp(k.v / 2.5, 0, 1);
      k.vh += k.s * omMax * h * (k.grass ? 0.85 : 1);
      k.slip += (k.s * 0.05 - k.slip) * Math.min(1, h * 9);
      target *= 1 - C.steerDrag * Math.abs(k.s);
      if (Math.abs(k.s) > 0.8 && k.v > 12 && C.steerLow * Math.abs(k.s) > omMax * 1.25) { const sc = C.scrub * (Math.abs(k.s) - 0.6) * 2.5; k.v -= sc * h; target = Math.min(target, k.v); k.scrubbing = true; } else k.scrubbing = false;
      if (both && k.v <= C.dMin) target = Math.min(target, 4);
    }
    if (k.grass) target = Math.min(target, C.grassV);
    if (k.boostT > 0) { if (!k.drift) k.boostT -= h; if (!k.drift && !k.scrubbing) { target = Math.max(target, C.vTop * C.boostV * Math.min(1, k.vMul) * (k.grass ? 0.6 : 1)); accel = C.boostAcc; } }
    if (!racing) target = 0;
    if (k.v < target) k.v = Math.min(target, k.v + accel * h);
    else k.v = Math.max(target, k.v - (k.grass ? C.grassDec : k.drift ? C.dDrag : racing ? 3.5 : 12) * h);
    const ox = k.x, oz = k.z;
    k.x += Math.sin(k.vh) * k.v * h; k.z += Math.cos(k.vh) * k.v * h;
    k.yaw = k.vh + k.slip;
    k.latA += ((k.drift ? k.dDir * 1.2 : k.s * Math.min(1, k.v / 15)) - k.latA) * Math.min(1, h * 6);
    // where on the circuit
    this.locate(k, false);
    const i = k.i, edge = T.HW + (T.KB[i] ? 1.0 : 0.3), ad = Math.abs(k.d);
    k.grass = ad > edge; if (k.grass && racing) k.grassT = (k.grassT || 0) + h; k.kerb = !k.grass && ad > T.HW - 0.25 && !!T.KB[i];
    // boost strips
    if (racing) for (const S of this.strips) if (k.sl >= S.s0 && k.sl <= S.s1 && Math.abs(k.d - S.d) < 1.9) { if (k.boostT < C.bStrip * 0.8) { k.boostT = Math.max(k.boostT, C.bStrip); if (this.ctx.isLocalHuman(p)) { Juice.snd('whoosh', 1); Juice.haptic(15); } } }
    // barriers: push back inside, bounce, never stuck
    const lim = (k.d > 0 ? T.bL[i] : T.bR[i]) - C.wallHalf - C.rk;
    if (ad > lim) {
      const sg = k.d > 0 ? 1 : -1, nx = T.TZ[i] * sg, nz = -T.TX[i] * sg, push = ad - lim;
      k.x -= nx * push; k.z -= nz * push; k.d = sg * lim;
      let vx = Math.sin(k.vh) * k.v, vz = Math.cos(k.vh) * k.v; const vn = vx * nx + vz * nz;
      if (vn > 0) {
        vx -= (1 + C.eWall) * vn * nx; vz -= (1 + C.eWall) * vn * nz;
        const sp = Math.hypot(vx, vz), fr = Math.max(0.55, 1 - 0.35 * vn / Math.max(k.v, 1));
        k.v = sp * fr; if (sp > 0.2) k.vh = Math.atan2(vx, vz);
        const th = T.H[i], fwd = Math.cos(k.vh - th) >= -0.2 ? th : th + Math.PI;
        k.vh += KT.wrapA(fwd - k.vh) * Math.min(0.5, 0.12 + vn * 0.03);
        if (k.drift) this.endDrift(p, k, false);
        this.impact(p, k, vn, k.x + nx * 0.9, k.z + nz * 0.9);
      }
    }
    // laps
    const sp = k.slPrev; k.slPrev = k.sl;
    if (sp > T.L - 40 && k.sl < 40) {
      if (k.cross < 0 || k.cp) { const f = clamp((T.L - sp) / Math.max(1e-4, (T.L - sp) + k.sl), 0, 1); k.cross++; k.cp = false; this.lapDone(p, k, this.raceT - h + f * h); }
    } else if (sp < 40 && k.sl > T.L - 40) { if (k.cross >= 0) { k.cross--; k.cp = true; } }
    if (k.sl > T.L * 0.42 && k.sl < T.L * 0.62) k.cp = true;
    k.dist = k.cross * T.L + k.sl;
    // wrong way / stuck / escaped -> respawn
    if (racing && k.fin == null) {
      const fw = Math.cos(k.vh - T.H[i]);
      if (k.v > 2.5 && fw < -0.3) k.ww += h; else k.ww = Math.max(0, k.ww - h * 2);
      if (k.v < 1.2) k.stuck += h; else k.stuck = Math.max(0, k.stuck - h * 2);
      if (k.ww > 5 || k.stuck > 2.5 || ad > Math.max(T.bL[i], T.bR[i]) + 2) this.respawn(p, k);
    } else { k.ww = 0; k.stuck = 0; }
    if (!isFinite(k.x) || !isFinite(k.z) || !isFinite(k.v)) { k.x = ox; k.z = oz; k.v = 0; this.respawn(p, k); }
  }
  endDrift(p, k, release) {
    const c = k.charge, local = this.ctx.isLocalHuman(p);
    k.drift = false; k.dT = 0; k.charge = 0; k.drLock = 0.12;
    if (!release || c < KC.mtGood) { if (local && this.mtUI(p)) this.mtUI(p).show(false); return; }
    const perf = c >= KC.mtP0 && c <= KC.mtP1;
    k.boostT = Math.min(2.2, Math.max(k.boostT, 0) + (perf ? KC.bPerf : KC.bGood));
    k.mts = (k.mts || 0) + 1; if (perf) k.mtp = (k.mtp || 0) + 1;
    if (local) {
      const ui = this.mtUI(p); if (ui) { ui.flash(perf ? 'perfect' : 'good'); setTimeout(() => { if (!k.drift && !this.dead) ui.show(false); }, 260); }
      Juice.judge(p, perf ? 'perfect' : 'good', perf ? 'Turbo!' : 'Boost'); Juice.snd('whoosh', perf ? 1.1 : 0.7); if (perf) Juice.shake(0.06, 0.2);
    }
  }
  mtUI(p) { if (p === this.me) return this.mt; const c = this.cards && this.cards.get(p.id); return c ? c.mt : null; }
  impact(p, k, vn, x, z) {
    if (vn > 1) { k.nImp = (k.nImp || 0) + 1;  }
    if (vn < 1.2) return;
    const local = this.ctx.isLocalHuman(p);
    if (vn > 2.5 && this.t - (k.impT || -9) > 0.3) {
      k.impT = this.t;
      if (local || this.near(k, 30)) { Juice.snd('impact', clamp(vn / 10, 0.15, 0.8)); Juice.dust(x, 0.2, z, 3, 0x2a2a2a, 0.6); }
      if (local) { Juice.shake(clamp(vn / 30, 0.05, 0.3), 0.25); Juice.haptic(vn > 6 ? 30 : 12); }
      if (vn > 7) World.excite(0.6);
    }
  }
  near(k, r) { const c = World.camera.position; return (c.x - k.x) ** 2 + (c.z - k.z) ** 2 < r * r; }
  locate(k, wide) {
    const T = this.T; let bi = k.i, bd = 1e18; const W = wide ? (T.N >> 1) : 10;
    for (let o = -W; o <= W; o++) { const i = T.w(k.i + o), dx = k.x - T.X[i], dz = k.z - T.Z[i], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; bi = i; } }
    k.i = bi; const dx = k.x - T.X[bi], dz = k.z - T.Z[bi];
    k.d = dx * T.TZ[bi] - dz * T.TX[bi];
    k.sl = T.S[bi] + dx * T.TX[bi] + dz * T.TZ[bi];
    if (k.sl < 0) k.sl += T.L; else if (k.sl >= T.L) k.sl -= T.L;
  }
  respawn(p, k) {
    const T = this.T, old = k.sl; k.nResp = (k.nResp || 0) + 1;
    this.locate(k, true);
    const i = T.w(k.i - 4), d = clamp(T.LN[i] * 0.5, -2, 2);
    k.x = T.X[i] + T.TZ[i] * d; k.z = T.Z[i] - T.TX[i] * d; k.px = k.x; k.pz = k.z; k.vh = k.yaw = k.pyaw = T.H[i]; k.slip = 0; k.s = 0;
    k.v = 7; k.ghost = 1.6; k.ww = 0; k.stuck = 0; k.boostT = 0; if (k.drift) { k.drift = false; k.charge = 0; }
    k.i = i; this.locate(k, false);
    if (old < 15 && k.sl > T.L - 15 && k.cross >= 0) { k.cross--; k.cp = true; }
    k.slPrev = k.sl; k.dist = k.cross * T.L + k.sl;
    k.skL[0].on = k.skL[1].on = false;
    if (this.ctx.isLocalHuman(p)) { Juice.hint('Back on track', 1200); Juice.flash('rgba(255,255,255,0.35)', 160); }
  }
  stepRemote(p, k, h) {
    const n = k.net; if (!n) return;
    const age = Math.min(0.4, performance.now() / 1000 - n.t);
    const tx = n.x + Math.sin(n.vh) * n.v * age, tz = n.z + Math.cos(n.vh) * n.v * age, f = Math.min(1, h * 10);
    if ((tx - k.x) ** 2 + (tz - k.z) ** 2 > 64) { k.x = tx; k.z = tz; k.px = tx; k.pz = tz; } else { k.x += (tx - k.x) * f; k.z += (tz - k.z) * f; }
    k.vh += KT.wrapA(n.vh - k.vh) * f; k.v = n.v; k.slip += (n.slip - k.slip) * f; k.s += (n.s - k.s) * f; k.yaw = k.vh + k.slip;
    k.drift = !!(n.fl & 1); k.boostT = n.fl & 2 ? 0.1 : 0; k.grass = !!(n.fl & 4); k.launched = !!(n.fl & 16); k.ghost = n.fl & 32 ? 0.1 : 0; k.dDir = n.fl & 64 ? -1 : 1; k.charge = n.ch || 0;
    this.locate(k, false); k.cross = n.cross;
    k.dist = k.cross * this.T.L + k.sl;
    if (k.dist - (n.cross * this.T.L) > this.T.L * 0.8 && k.sl > this.T.L - 30) k.dist -= this.T.L;   // line crossed before the next state arrived
    k.latA += ((k.drift ? k.dDir * 1.2 : k.s) - k.latA) * Math.min(1, h * 6);
  }
  collideKarts() {
    const ps = this.parts, n = ps.length, D = 2 * KC.rk;
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      const A = ps[a].k, B = ps[b].k; if (A.ghost > 0 || B.ghost > 0) continue;
      const dx = B.x - A.x, dz = B.z - A.z, d2 = dx * dx + dz * dz; if (d2 > D * D || d2 < 1e-8) continue;
      const oa = this.ctx.isOwner(ps[a]), ob = this.ctx.isOwner(ps[b]); if (!oa && !ob) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, pen = D - d, wa = oa && ob ? 0.5 : oa ? 1 : 0, wb = oa && ob ? 0.5 : ob ? 1 : 0;
      A.x -= nx * pen * wa; A.z -= nz * pen * wa; B.x += nx * pen * wb; B.z += nz * pen * wb;
      const avx = Math.sin(A.vh) * A.v, avz = Math.cos(A.vh) * A.v, bvx = Math.sin(B.vh) * B.v, bvz = Math.cos(B.vh) * B.v;
      const rel = (avx - bvx) * nx + (avz - bvz) * nz;
      if (rel <= 0) continue;
      A.nBump = (A.nBump || 0) + 1; B.nBump = (B.nBump || 0) + 1;
      const j = (1 + KC.eKart) * rel / 2;
      if (oa) { const vx = avx - j * nx, vz = avz - j * nz; A.v = Math.hypot(vx, vz) * 0.98; if (A.v > 0.3) A.vh += KT.wrapA(Math.atan2(vx, vz) - A.vh) * 0.6; }
      if (ob) { const vx = bvx + j * nx, vz = bvz + j * nz; B.v = Math.hypot(vx, vz) * 0.98; if (B.v > 0.3) B.vh += KT.wrapA(Math.atan2(vx, vz) - B.vh) * 0.6; }
      if (rel > 1.8 && this.t - (A.bumpT || -9) > 0.35) {
        A.bumpT = B.bumpT = this.t;
        const lp = this.ctx.isLocalHuman(ps[a]) || this.ctx.isLocalHuman(ps[b]);
        if (lp || this.near(A, 25)) Juice.snd('impact', clamp(rel / 14, 0.12, 0.5));
        if (lp) { Juice.shake(clamp(rel / 40, 0.04, 0.18), 0.2); Juice.haptic(14); }
        this.spark((A.x + B.x) / 2, KC.Y + 0.25, (A.z + B.z) / 2, 0xffd080, 6, 0, 0);
      }
    }
  }
  lapDone(p, k, tc) {
    const local = this.ctx.isLocalHuman(p);
    if (k.fin != null) return;
    if (k.cross === 0) { k.lapT0 = tc; return; }
    const lt = tc - (k.lapT0 != null ? k.lapT0 : 0); k.lapT0 = tc; k.laps.push(lt); k.lastLap = lt;
    const pb = k.best == null || lt < k.best; if (pb) k.best = lt;
    const fastest = this.parts.every(q => q === p || q.k.best == null || lt <= q.k.best);
    if (k.cross >= this.laps) { this.finish(p, k, tc); return; }
    if (local) {
      if (fastest && k.laps.length >= 1) Juice.pop('BEST LAP ' + kfmt(lt), 'green', 1500);
      if (k.cross === this.laps - 1) { if (this.me === p || this.locals.length > 1) setTimeout(() => !this.dead && Juice.pop('FINAL LAP', 'gold', 1500), fastest ? 900 : 0); Audio2.sting && Audio2.sting(); World.excite(0.7); Audio2.swell && Audio2.swell(1.5, 0.25); }
      else { setTimeout(() => !this.dead && Juice.pop('LAP ' + (k.cross + 1), 'blue', 1200), fastest ? 900 : 0); Audio2.sting && Audio2.sting(); }
    }
  }
  finish(p, k, tc) {
    k.fin = tc; const local = this.ctx.isLocalHuman(p);
    if (!p.kb) p.kb = { skill: 0.7, drift: false, rel: 0.78, relSd: 0.05, lineK: 0.9, bias: 0, avoid: 0, cd: 0, react: 0, jumpAt: 0, wob: 0 };
    this.ctx.send({ t: 'done', pid: p.id, time: +tc.toFixed(3), best: k.best != null ? +k.best.toFixed(3) : null });
    this.onFinishSeen(p);
    if (local) {
      const pos = 1 + this.parts.filter(q => q !== p && q.k.fin != null && q.k.fin < tc).length;
      TV.pop(pos === 1 ? 'WINNER!' : 'P' + pos + ' · ' + kfmt(tc), 'gold', 2000);
      if (pos === 1) Juice.flash('rgba(255,215,90,0.25)', 260);
      if (this.locals.every(q => q.k.fin != null) && this.parts.some(q => q.k.fin == null) && Net.host) this.ctx.setSkippable(true);
    }
  }
  /* first time this client sees a kart cross the line at the end */
  onFinishSeen(p) {
    if (this.leadFinT == null) {
      this.leadFinT = this.raceT; this.firstP = p;
      this.rec.mark('fin'); this.recStop = this.raceT + 1.2;
      this.needPhoto = true; World.whiteFlash(0.35); World.excite(1); Audio2.cheer(1.4); Audio2.applause && Audio2.applause(4, 0.5);
      const T = this.T; Juice.fireworks(this.ctx.isLocalHuman(p) ? 7 : 4, T.X[0], T.Z[0]);
    }
  }

  /* ---------- CPU driver (also used by humans after the flag and by test autopilots) ---------- */
  brain(p, k, h) {
    const T = this.T, B = p.kb, I = k.inp, C = KC;
    B.cd = Math.max(0, B.cd - h);
    const look = 3.5 + k.v * 0.32, j = T.w(k.i + Math.round(look / T.ds));
    // avoid the kart right ahead
    const wob = Math.sin(this.t * 0.7 + B.wob) * (1 - B.skill) * 0.8, lim = T.HW - 0.9;
    const base = T.LN[j] * B.lineK + B.bias * Math.exp(-this.raceT / 5) + wob;
    // racecraft: pass a slower kart ahead on the side with room, never squeeze a kart alongside
    let av = 0, near = 99, push = 0;
    for (const q of this.parts) {
      if (q === p) continue; const Q = q.k, dd = Q.dist - k.dist, ld = Q.d - k.d;
      if (dd > 0.6 && dd < 13 && Math.abs(ld) < 2.1 && dd < near && (Q.v < k.v + 1.5 || dd < 4)) {
        near = dd; let pass = Q.d + (Q.d > base ? -2.5 : 2.5);
        if (Math.abs(pass) > lim) pass = Q.d + (Q.d > base ? 2.5 : -2.5);
        av = clamp(pass, -lim, lim) - base;
      }
      if (Math.abs(dd) < 1.9 && Math.abs(ld) < 2.0) push += (ld > 0 ? -1 : 1) * (2.0 - Math.abs(ld)) * 0.8;
    }
    B.avoid += (av + push - B.avoid) * Math.min(1, h * (av ? 4 : 2));
    const off = clamp(base + B.avoid, -lim, lim);
    const tx = T.X[j] + T.TZ[j] * off, tz = T.Z[j] - T.TX[j] * off;
    const err = KT.wrapA(Math.atan2(tx - k.x, tz - k.z) - k.vh);
    const omDes = 2 * Math.max(k.v, 4) * Math.sin(err) / look;
    const vf = clamp(k.v / 12, 0.35, 1);
    if (k.drift) {
      const mN = clamp((k.dDir * omDes / vf - C.dOm) / C.dOmK, -1, 1);
      if (B.skill > 0.55) { I.L = I.R = true; I.ax = clamp(mN / 1.4, -0.72, 0.72) * k.dDir; if (Math.abs(I.ax) < 0.16) I.ax = 0; I.axOn = I.ax !== 0; }
      else { const ins = mN > 0.35, out = mN < -0.35; I.L = k.dDir > 0 ? (ins || !out) : (out || !ins); I.R = k.dDir > 0 ? (out || !ins) : (ins || !out); I.axOn = false; }
      let ka = 0; for (let q = 4; q <= 10; q++) ka += T.K[T.w(k.i + q)]; ka /= 7;
      const rel = B.relT != null ? B.relT : (B.relT = clamp(B.rel + (this.rnd() - 0.5) * 2 * B.relSd, 0.4, 1.0));
      const cornerEnds = Math.abs(ka) < 1 / 34 || k.dDir * ka < 0;
      // remaining turn ahead (rad) -> can a perfect release be followed by a fresh slide?
      let rem = 0; for (let q = 2; q <= 30; q++) { const kk = T.K[T.w(k.i + q)] * k.dDir; if (kk < 1 / 60) break; rem += kk * T.ds; }
      // release at the exit; a perfect charge is cashed in once little of the corner is left
      const inGold = k.charge >= KC.mtP0 && k.charge <= KC.mtP1, near = Math.abs(k.charge - rel) < 0.03;
      const chain = B.skill > 0.6 && rem > 0.7;
      const go = (cornerEnds && k.dT > 0.3) || (inGold && near && (rem < 0.35 + B.skill * 0.1 || chain)) || k.charge > 1.2;
      if (go || Math.abs(err) > 1.25 || k.dT > 3.4) { I.L = I.R = false; B.cd = chain && !cornerEnds ? 0.1 : 0.35; B.relT = null; B.again = chain && !cornerEnds; }
    } else {
      I.L = I.R = false; I.dir = 0;
      const omMax = Math.min(C.steerLow, C.aLat / Math.max(k.v, 0.5)) * clamp(k.v / 2.5, 0, 1);
      I.ax = clamp(omDes / Math.max(0.05, omMax), -1, 1); I.axOn = true;
      if (B.drift && k.fin == null && B.cd <= 0 && k.v > 14 && this.phase === 'race') {
        // slide only into a real corner: >= ~50 degrees of turn, tighter than R25, starting just ahead
        const q0 = B.again ? 1 : Math.round(1 + k.v * 0.12);
        let ang = 0, mk = 0; for (let q = q0; q <= q0 + 34; q++) { const kk = T.K[T.w(k.i + q)]; if (q > q0 + 4 && Math.abs(kk) < 1 / 70 && Math.abs(ang) > 0.3) break; ang += kk * T.ds; if (Math.abs(kk) > Math.abs(mk)) mk = kk; }
        const need = B.again ? 0.3 : 0.85; B.again = false;
        if (Math.abs(ang) > need && Math.abs(mk) > 1 / 25 && Math.sign(mk) === Math.sign(ang)) { I.L = I.R = true; I.dir = Math.sign(ang); I.axOn = false; }
      }
    }
  }
  autopilot(pid, o) {       // test hook: let a scripted driver take a human kart
    const p = this.part(pid); if (!p) return;
    p.kb = Object.assign({ skill: 1, drift: true, rel: 0.78, relSd: 0, lineK: 1, bias: 0, avoid: 0, cd: 0, react: 0.2, jumpAt: 0, wob: 0 }, o || {});
    p.k.auto = true;
  }

  /* ---------- visuals ---------- */
  syncVisuals(a, dt) {
    const T = this.T, cam = World.camera.position, nv = World.night || 0;
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i], k = p.k, pr = this.proxies[i];
      const x = k.px + (k.x - k.px) * a, z = k.pz + (k.z - k.pz) * a, yaw = k.pyaw + KT.wrapA(k.yaw - k.pyaw) * a;
      const onT = Math.abs(k.d) < T.HW + 0.35 || (k.kerb && Math.abs(k.d) < T.HW + 1.0);
      k.ry += ((onT ? KC.Y + (k.kerb ? 0.015 : 0) : 0) - k.ry) * Math.min(1, dt * 12);
      k.bob = k.kerb && k.v > 5 ? Math.sin(this.t * 55 + i) * 0.012 : k.grass && k.v > 4 ? Math.sin(this.t * 31 + i) * 0.018 : 0;
      pr.position.set(x, k.ry + k.bob, z);
      const roll = clamp(-k.latA * Math.min(1, k.v / 18) * 0.05, -0.07, 0.07);
      k.steerVis += (clamp(k.s, -1, 1) * 0.42 - k.steerVis) * Math.min(1, dt * 14);
      pr.rotation.set(k.steerVis, yaw, roll);
      pr.visible = !(k.ghost > 0 && Math.floor(this.t * 12) % 2);
      k.spin += k.v * dt / 0.14;
      // driver in the seat
      const ath = p.ath, sy = Math.sin(yaw), cy = Math.cos(yaw);
      ath.g.position.set(x - sy * 0.3, k.ry + k.bob - 0.68, z - cy * 0.3); ath.g.rotation.set(0, yaw, 0); ath.g.visible = true;
      const tp = p.kpose, win = k.fin != null && (k.place === 1 || (k.fin != null && !p.cpu && k.v < 8));
      copyPose(win && this.t % 2.4 < 1.6 && k.place <= 3 ? KPOSE_WIN : KPOSE, tp);
      tp.side = -roll * 2.2 - k.latA * 0.05; tp.head += (k.drift ? 0.05 : 0); tp.twist = -k.steerVis * 0.25;
      if (!win) { tp.shL += k.steerVis * 0.22; tp.shR -= k.steerVis * 0.22; tp.elL -= k.steerVis * 0.25; tp.elR += k.steerVis * 0.25; }
      tp.lean -= Math.min(0.15, k.boostT > 0 ? 0.12 : 0);
      ath.blendTo(tp, dt || 1 / 60, 12);
      // fx: smoke + skid marks while sliding, sparks by turbo charge, exhaust, grass dust
      if (!dt || this.phase === 'intro') continue;
      const close = (cam.x - x) ** 2 + (cam.z - z) ** 2 < 2500;
      const rx0 = x - sy * 0.6, rz0 = z - cy * 0.6, ox = Math.cos(yaw) * 0.6, oz = -Math.sin(yaw) * 0.6;
      const sliding = (k.drift && k.v > 6) || (Math.abs(k.s) > 0.95 && k.v > 17);
      if (sliding && !k.grass) {
        this.skid(k, 0, rx0 + ox, rz0 + oz); this.skid(k, 1, rx0 - ox, rz0 - oz);
        if (close && (k.smT -= dt) <= 0) { k.smT = World.quality === 'low' ? 0.1 : 0.05; const sd = k.dDir > 0 ? -1 : 1; Juice.dust(rx0 + ox * sd, KC.Y + 0.05, rz0 + oz * sd, k.drift ? 2 : 1, nv > 0.5 ? 0xa4a9b2 : 0xe2e2e2, 0.45); }
      } else { k.skL[0].on = k.skL[1].on = false; }
      if (k.drift && close && (k.fxT -= dt) <= 0) {
        k.fxT = 0.045; const c = k.charge, col = c < KC.mtGood ? 0x8fd8ff : c < KC.mtP0 ? 0xff9a2a : c <= KC.mtP1 ? 0xffe066 : 0xff5a2a;
        const n = c >= KC.mtP0 && c <= KC.mtP1 ? 3 : 1, vx = Math.sin(k.vh) * k.v, vz = Math.cos(k.vh) * k.v;
        this.spark(rx0 + ox, KC.Y + 0.08, rz0 + oz, col, n, vx, vz); this.spark(rx0 - ox, KC.Y + 0.08, rz0 - oz, col, n, vx, vz);
      }
      if (k.grass && k.v > 5 && close && (k.smT -= dt) <= 0) { k.smT = 0.08; Juice.dust(rx0, 0.05, rz0, 1, 0x7a6a45, 0.5); }
      if (close && (k.exT -= dt) <= 0) {
        const ex = x - sy * 1.05 - Math.cos(yaw) * 0.5, ez = z - cy * 1.05 + Math.sin(yaw) * 0.5;
        if (k.boostT > 0 && !k.drift) { k.exT = 0.03; this.spark(ex, KC.Y + 0.31, ez, 0xff8a30, 2, -sy * 6, -cy * 6); this.spark(ex, KC.Y + 0.31, ez, 0x7fe0ff, 1, -sy * 4, -cy * 4); }
        else { k.exT = 0.5 + Math.random() * 0.4; if (k.v > 3) Juice.dust(ex, KC.Y + 0.3, ez, 1, 0x6a6d73, 0.08); }
      }
    }
  }
  writeInstances() {
    const o = this._o, w = this._ow, M = this._m, MW = this._mw, WL = this.WL;
    for (let i = 0; i < this.proxies.length; i++) {
      const pr = this.proxies[i], k = this.parts[i].k;
      if (pr.visible) { o.position.copy(pr.position); o.rotation.set(0, pr.rotation.y, pr.rotation.z); o.scale.set(1, 1, 1); } else { o.position.set(0, -50, 0); o.scale.set(0.001, 0.001, 0.001); o.rotation.set(0, 0, 0); }
      o.updateMatrix(); this.kN.setMatrixAt(i, o.matrix); this.kC.setMatrixAt(i, o.matrix); this.kP.setMatrixAt(i, o.matrix);
      for (let j = 0; j < 4; j++) {
        const L = WL[j]; w.position.set(L[0], L[1], L[2]); w.rotation.set(k.spin, j < 2 ? pr.rotation.x : 0, 0, 'YXZ'); w.scale.set(L[3], L[4], L[4]); w.updateMatrix();
        MW.multiplyMatrices(o.matrix, w.matrix); this.kW.setMatrixAt(i * 4 + j, MW);
      }
    }
    this.kN.instanceMatrix.needsUpdate = true; this.kC.instanceMatrix.needsUpdate = true; this.kP.instanceMatrix.needsUpdate = true; this.kW.instanceMatrix.needsUpdate = true;
  }
  afterRender() {
    if (Replay.active) {       // replay drives the proxies: follow them (wheel spin from motion)
      this.proxies.forEach((pr, i) => { const k = this.parts[i].k, lx = k._rx == null ? pr.position.x : k._rx, lz = k._rz == null ? pr.position.z : k._rz; k.spin += Math.hypot(pr.position.x - lx, pr.position.z - lz) / 0.14; k._rx = pr.position.x; k._rz = pr.position.z; });
      this.writeInstances();
    }
    if (this.needPhoto) { this.needPhoto = false; try { this.snapPhoto(); this.photoOK = true; } catch (e) { } }
    // the big screens carry the live order
    if (this.phase === 'race' && this.t - (this._scrT || 0) > 4) { this._scrT = this.t; const o = this.parts.slice().sort((a, b) => a.k.place - b.k.place); World.drawScreen(this.TD.title, o.map(p => [`P${p.k.place}  ${p.name}`, p.k.fin != null ? kfmt(p.k.fin) : p.k.place === 1 ? 'LAP ' + clamp(p.k.cross + 1, 1, this.laps) : '+' + p.k.gap.toFixed(1), p.k.place === 1 ? '#ffd34d' : '#fff']), 'Live'); }
  }

  /* ---------- cameras ---------- */
  camera(dt) {
    const C = this.cam, T = this.T;
    let focus = this.me;
    if (this.phase === 'intro') return;
    if (focus && focus.k.fin != null && this.raceT - focus.k.fin > 5) focus = null;
    if (focus && this.camMode !== 'chase') { this.fpCam(focus, dt); return; }
    this.hideHead(false);
    if (focus) {
      const k = focus.k, pr = this.proxies[focus.ki], x = pr.position.x, z = pr.position.z;
      const want = k.vh + k.slip * 0.35;
      if (!C.init) { C.yaw = want; C.init = true; }
      C.yaw += KT.wrapA(want - C.yaw) * (1 - Math.exp(-(k.drift ? 4 : 6.5) * dt));
      const dist = 4.7 + k.v * 0.035, hgt = 2.05 + k.v * 0.01, sy = Math.sin(C.yaw), cy = Math.cos(C.yaw);
      this._v1.set(x - sy * dist, KC.Y + hgt, z - cy * dist);
      this._v2.set(x + sy * 5.5, KC.Y + 0.55, z + cy * 5.5);
      if (this.phase === 'grid') { this._v1.y += 0.4; }
      const sp01 = clamp(k.v / KC.vTop, 0, 1.4), fovT = 58 + sp01 * 6 + (k.boostT > 0 ? 9 : 0);
      C.fov += (fovT - C.fov) * (1 - Math.exp(-4 * dt));
      // position follows the kart exactly (only the yaw swings), so nothing slips in between
      if (!C.pInit) { C.hy = this._v1.y; C.pInit = true; }
      C.hy += (this._v1.y - C.hy) * (1 - Math.exp(-6 * dt)); this._v1.y = C.hy;
      C.p.copy(this._v1); C.l.copy(this._v2);
      World.setCam(C.p, C.l, C.fov);
      return;
    }
    // broadcast camera: frame the local humans (or the leading pack) from a stand-side position
    const list = this.tvList || this.leadPack();
    let cx = 0, cz = 0; list.forEach(p => { cx += this.proxies[p.ki].position.x; cz += this.proxies[p.ki].position.z; }); cx /= list.length; cz /= list.length;
    let spread = 0; list.forEach(p => { spread = Math.max(spread, Math.hypot(this.proxies[p.ki].position.x - cx, this.proxies[p.ki].position.z - cz)); });
    const spots = this.spots || (this.spots = this.makeSpots());
    const want = clamp(spread * 1.15 + 18, 20, 75);
    const score = s => Math.abs(Math.hypot(s.x - cx, s.z - cz) - want * 0.8);
    let best = -1, bd = 1e9;
    spots.forEach((s, i) => { const sc = score(s); if (sc < bd) { bd = sc; best = i; } });
    C.spotT -= dt;
    if (C.spot < 0 || (best !== C.spot && C.spotT <= 0 && score(spots[C.spot]) > bd + 12)) { C.spot = best; C.spotT = 3.5; C.cut = true; }
    // look from the chosen stand side, backing up into the stands if the pack is spread out
    const s = spots[C.spot], dx = s.x - cx, dz = s.z - cz, dl = Math.hypot(dx, dz) || 1;
    const hgt = clamp(want * 0.42, 7, 22), px = cx + dx / dl * want, pz = cz + dz / dl * want;
    this._v2.set(cx, 0.6, cz); this._v1.set(px, hgt, pz);
    if (C.cut) { C.tvL.copy(this._v2); C.tvP.copy(this._v1); C.cut = false; }
    C.tvL.lerp(this._v2, 1 - Math.exp(-5 * dt)); C.tvP.lerp(this._v1, 1 - Math.exp(-2 * dt));
    const dist = C.tvP.distanceTo(C.tvL);
    const fovT = clamp(2 * Math.atan((spread + 6) / Math.max(8, dist)) * 180 / Math.PI * 1.15, 18, 62);
    C.tvFov += (fovT - C.tvFov) * (1 - Math.exp(-2.5 * dt));
    this._v1.copy(C.tvP);
    World.setCam(this._v1, C.tvL, C.tvFov);
  }
  /* cockpit (driver's eyes, hands on the wheel) and bumper (low, just ahead of the nose) */
  fpCam(focus, dt) {
    const C = this.cam, k = focus.k, pr = this.proxies[focus.ki], yaw = pr.rotation.y;
    const cockpit = this.camMode === 'cockpit';
    // look slightly into the turn / the slide, smoothed so drifts feel like drifts
    const want = yaw + k.steerVis * (cockpit ? 0.35 : 0.22) + k.slip * 0.25;
    if (!C.fInit) { C.fyaw = want; C.fInit = true; C.fov = cockpit ? 72 : 66; }
    C.fyaw += KT.wrapA(want - C.fyaw) * (1 - Math.exp(-10 * dt));
    const fy = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.sin(C.fyaw), lz = Math.cos(C.fyaw);
    const sp01 = clamp(k.v / KC.vTop, 0, 1.4), rough = (k.kerb ? 0.012 : 0) + (k.grass ? 0.02 : 0);
    const buzz = (Math.sin(this.t * 61) + Math.sin(this.t * 37.3)) * (0.0015 * sp01 + rough);
    if (cockpit) {
      this.hideHead(true);
      const h = focus.ath.headG; h.updateWorldMatrix(true, false); h.getWorldPosition(this._v1);
      // eyes sit a touch forward of the head centre; lean with the cornering load
      const side = clamp(k.latA * 0.004, -0.05, 0.05);
      this._v1.x += fy * 0.07 + fz * side; this._v1.z += fz * 0.07 - fy * side; this._v1.y += 0.06 + buzz;
      this._v2.set(this._v1.x + lx * 12, this._v1.y - 1.05, this._v1.z + lz * 12);
    } else {
      this.hideHead(false);
      const H = { f: 1.3, y: 0.42, d: 0.35 };     // just ahead of the nose, low: a bumper view
      this._v1.set(pr.position.x + fy * H.f, pr.position.y + H.y + buzz, pr.position.z + fz * H.f);
      this._v2.set(this._v1.x + lx * 14, this._v1.y - H.d, this._v1.z + lz * 14);
    }
    const fovT = (cockpit ? 72 : 66) + sp01 * 9 + (k.boostT > 0 ? 8 : 0);
    C.fov += (fovT - C.fov) * (1 - Math.exp(-4 * dt));
    C.p.copy(this._v1); C.l.copy(this._v2);
    World.setCam(C.p, C.l, C.fov);
  }
  leadPack() { const live = this.parts.filter(p => p.k.fin == null); const L = (live.length ? live : this.parts).slice().sort((a, b) => b.k.dist - a.k.dist); return L.slice(0, Math.min(3, L.length)); }
  makeSpots() {
    if (this.TD.spots) return this.TD.spots(this.T);
    // open venue: camera towers just outside the barriers every ~55 m, alternating sides
    const T = this.T, out = []; let sd = 1;
    for (let i = 0; i < T.N; i += Math.round(55 / T.ds)) { const B = sd > 0 ? T.bL : T.bR, d = sd * (B[i] + 4.5); out.push({ x: T.X[i] + T.TZ[i] * d, y: 7.5, z: T.Z[i] - T.TX[i] * d }); sd = -sd; }
    return out;
  }

  /* ---------- HUD ---------- */
  hudUpdate(dt) {
    this._hT = (this._hT || 0) - dt;
    const T = this.T;
    if (this._hT <= 0) {
      this._hT = 0.1;
      const order = this.parts.slice().sort((a, b) => ((a.k.fin ?? 1e9) - (b.k.fin ?? 1e9)) || (b.k.dist - a.k.dist));
      order.forEach((p, i) => { p.k.place = i + 1; });
      const lead = order[0];
      order.forEach(p => { const k = p.k; if (k.fin != null) { k.gap = lead.k.fin != null ? k.fin - lead.k.fin : 0; return; } const ci = Math.floor((k.dist + 40) / 10); k.gap = ci >= 0 && ci < this.ckT.length && this.ckT[ci] >= 0 ? Math.max(0, this.raceT - this.ckT[ci]) : 0; });
      if (this.phase === 'race' || this.phase === 'over') this.ctx.hud.side(order.map((p, i) => ({ color: p.color, name: p.name, val: p.k.fin != null ? kfmt(p.k.fin) : i === 0 ? 'L' + clamp(p.k.cross + 1, 1, this.laps) : '+' + p.k.gap.toFixed(1), act: p === this.me })));
      // a blanket finish involving a local driver: a moment of slow motion at the line
      if (!this.slowDone && !Net.online && this.phase === 'race' && order.length > 1) {
        const a = order[0].k, b = order[1].k, toLine = this.laps * T.L - a.dist;
        if (a.fin == null && a.cross === this.laps - 1 && toLine < 22 && toLine > 2 && a.dist - b.dist < 6 && (this.ctx.isLocalHuman(order[0]) || this.ctx.isLocalHuman(order[1]))) { this.slowDone = true; Juice.slowmo(0.35, 1.3); World.excite(1); Audio2.swell && Audio2.swell(1.2, 0.3); }
      }
      this.tvList = this.locals.length > 1 && this.locals.some(q => q.k.fin == null) ? this.locals.filter(q => q.k.fin == null) : order.filter(q => q.k.fin == null).slice(0, 3);
      if (!this.tvList.length) this.tvList = order.slice(0, 3);
      // overtakes by the local driver
      this.locals.forEach(p => { const k = p.k; if (this.phase === 'race' && k.fin == null && k.place < k.wasPlace && this.raceT > 4) { Juice.judge(p, 'good', 'P' + k.place); World.excite(0.55); } k.wasPlace = k.place; });
      this.drawMap();
    }
    if (this.phase === 'race' || this.phase === 'over') this.ctx.hud.clock(kfmt(this.raceT)); else this.ctx.hud.clock(null);
    const p = this.me;
    if (p) {
      const k = p.k, sp = Math.round(k.v * 3.6) + '';
      if (this.hS.textContent !== sp) this.hS.textContent = sp;
      const bo = k.boostT > 0; if (bo !== this._bo) { this._bo = bo; this.hSp.classList.toggle('boost', bo); }
      const ps = k.place + ''; if (this.hP.textContent !== ps) this.hP.textContent = ps;
      const lp = clamp(k.cross + 1, 1, this.laps) + '/' + this.laps; if (this.hL.textContent !== lp) this.hL.textContent = lp;
      const lt = k.fin != null ? kfmt(k.fin) : this.phase === 'race' ? kfmt(this.raceT - (k.lapT0 != null && k.cross >= 0 ? k.lapT0 : 0)) : '0:00.00';
      if (this.hT.textContent !== lt) this.hT.textContent = lt;
      const bt = k.best != null ? 'BEST ' + kfmt(k.best) : ''; if (this.hB.textContent !== bt) this.hB.textContent = bt;
      const gt = this.phase !== 'race' || k.fin != null ? '' : k.place === 1 ? this.gapBehind(p) : 'GAP +' + k.gap.toFixed(1);
      if (this.hG.textContent !== gt) { this.hG.textContent = gt; this.hG.classList.toggle('ahead', k.place === 1); }
      if (this.mt) { if (k.drift) { this.mt.show(true); this.mt.set(Math.min(1, k.charge)); } else if (!this._mtHold) this.mt.show(false); }
      const ww = k.ww > 0.7 && k.fin == null; if (ww !== this._ww) { this._ww = ww; this.warn.classList.toggle('on', ww); }
      if (this.speedEl) { const o = Math.round(clamp((k.v - KC.vTop * 0.95) / (KC.vTop * 0.3), 0, 1) * 10) / 10 * (World.quality === 'low' ? 0.45 : 0.8); if (o !== this._sl) { this._sl = o; this.speedEl.style.opacity = o; } }
    } else if (this.cards) {
      let ww = false;
      this.cards.forEach((c, id) => {
        const q = this.part(id), k = q.k;
        const s1 = 'P' + k.place; if (c.pos.textContent !== s1) c.pos.textContent = s1;
        const s2 = k.fin != null ? kfmt(k.fin) : 'LAP ' + clamp(k.cross + 1, 1, this.laps) + '/' + this.laps; if (c.lap.textContent !== s2) c.lap.textContent = s2;
        const s3 = Math.round(k.v * 3.6) + ' km/h'; if (c.v.textContent !== s3) c.v.textContent = s3;
        if (c.mt) { if (k.drift) { c.mt.show(true); c.mt.set(Math.min(1, k.charge)); } else c.mt.show(false); }
        if (k.ww > 0.7 && k.fin == null) ww = true;
      });
      if (ww !== this._ww) { this._ww = ww; this.warn.classList.toggle('on', ww); }
    }
  }
  gapBehind(p) { const k = p.k, nx = this.parts.find(q => q.k.place === 2); if (!nx || nx.k.fin != null) return ''; return 'LEAD +' + Math.max(0, nx.k.gap - k.gap).toFixed(1); }
  drawMap() {
    const cv = this.map; if (!cv || !cv.isConnected) return;
    const T = this.T, r = cv.getBoundingClientRect(); if (!r.width) return;
    const dpr = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    const [x0, x1, z0, z1] = T.box, pad = 8 * dpr, sc = Math.min((W - pad * 2) / (x1 - x0), (H - pad * 2) / (z1 - z0)), ox = (W - (x1 - x0) * sc) / 2 - x0 * sc, oz = (H - (z1 - z0) * sc) / 2 - z0 * sc;
    if (cv.width !== W || cv.height !== H || !this.mapBg) {
      cv.width = W; cv.height = H;
      const bg = this.mapBg = document.createElement('canvas'); bg.width = W; bg.height = H; const g = bg.getContext('2d');
      g.lineJoin = 'round'; g.lineCap = 'round';
      const path = () => { g.beginPath(); for (let i = 0; i <= T.N; i += 2) { const q = T.w(i); const X = T.X[q] * sc + ox, Y = T.Z[q] * sc + oz; i ? g.lineTo(X, Y) : g.moveTo(X, Y); } g.closePath(); };
      g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 7 * dpr; path(); g.stroke();
      g.strokeStyle = 'rgba(235,240,255,0.85)'; g.lineWidth = 3.2 * dpr; path(); g.stroke();
      const fx = T.X[0] * sc + ox, fz = T.Z[0] * sc + oz; g.fillStyle = '#ffd34d'; g.fillRect(fx - 1.5 * dpr, fz - 5 * dpr, 3 * dpr, 10 * dpr);
    }
    const g = cv.getContext('2d'); g.clearRect(0, 0, W, H); g.drawImage(this.mapBg, 0, 0);
    const mine = this.parts.filter(q => this.ctx.isLocalHuman(q));
    this.parts.slice().sort((a, b) => (mine.includes(a) ? 1 : 0) - (mine.includes(b) ? 1 : 0)).forEach(q => {
      const pr = this.proxies[q.ki], X = pr.position.x * sc + ox, Y = pr.position.z * sc + oz, me = mine.includes(q);
      g.beginPath(); g.arc(X, Y, (me ? 4.6 : 3.2) * dpr, 0, Math.PI * 2); g.fillStyle = hex(q.color); g.fill();
      g.lineWidth = (me ? 2 : 1) * dpr; g.strokeStyle = me ? '#fff' : 'rgba(0,0,0,0.7)'; g.stroke();
    });
  }
  audio() {
    if (!this.engines) return;
    const cam = World.camera.position;
    this.engines.forEach(E => {
      const k = E.p.k, sp = clamp(k.v / (KC.vTop * KC.boostV), 0, 1);
      let load = this.phase === 'grid' ? 0.35 + 0.25 * Math.sin(this.t * 9) * (this.lights / 5) : k.boostT > 0 ? 1 : k.v < KC.vTop * k.vMul * 0.97 ? 0.75 : 0.45;
      if (E.bot) { const d = Math.hypot(cam.x - k.x, cam.z - k.z); load *= clamp(1 - d / 40, 0, 1) * 0.6; }
      if (k.fin != null && E.p.cpu) load *= 0.5;
      try { E.e.set(this.phase === 'grid' ? 0.15 + 0.12 * (this.lights / 5) : sp, load); } catch (e) { }
    });
  }
  pollPads() {
    if (!this.locals.length || !navigator.getGamepads) return;
    let pads; try { pads = navigator.getGamepads(); } catch (e) { return; } if (!pads) return;
    const lp = this.locals.slice().sort((a, b) => (a.ks || 0) - (b.ks || 0)); let slot = 0;
    for (let gi = 0; gi < pads.length; gi++) {
      const gp = pads[gi]; if (!gp || !gp.connected) continue; const p = lp[slot++]; if (!p) break;
      const ax = gp.axes && gp.axes.length ? gp.axes[0] : 0, k = p.k;
      if (Math.abs(ax) > 0.18) { k.inp.ax = clamp(-(ax - Math.sign(ax) * 0.18) / 0.72, -1, 1); k.inp.axOn = true; k._padAx = true; }
      else if (k._padAx) { k.inp.ax = 0; k.inp.axOn = false; k._padAx = false; }
      if (p === this.me) { const y = !!(gp.buttons && gp.buttons[3] && gp.buttons[3].pressed); if (y && !this._padY) this.cycleCam(); this._padY = y; }
    }
  }

  /* ---------- end of race (host decides) ---------- */
  checkEnd(force) {
    if (this.ended || !this.ctx.isHost()) return;
    const all = this.parts.every(p => p.k.fin != null);
    const humansDone = this.parts.filter(p => !p.cpu).every(p => p.k.fin != null);
    const wait = this.leadFinT == null ? null : this.raceT - this.leadFinT;
    if (!force && !all && !(wait != null && wait > (humansDone ? 8 : 40)) && !(this.raceT > 420)) return;
    this.ended = true;
    // anyone still racing gets a projected time from their pace (keeps the order on track)
    const live = this.parts.filter(p => p.k.fin == null).sort((a, b) => b.k.dist - a.k.dist);
    let floor = Math.max(this.raceT, ...this.parts.filter(p => p.k.fin != null).map(p => p.k.fin));
    live.forEach(p => { const k = p.k, rem = Math.max(0, this.laps * this.T.L - k.dist), pace = Math.max(8, (k.dist + 30) / Math.max(1, this.raceT)); let est = this.raceT + rem / pace; est = Math.max(est, floor + 0.05); floor = est; k.est = est; });
    setTimeout(() => {
      if (this.dead) return;
      const rows = this.parts.map(p => ({ pid: p.id, val: +(p.k.fin != null ? p.k.fin : p.k.est).toFixed(3), att: p.k.best != null ? kfmt(p.k.best) : '-', note: '' }));
      this.ctx.finish(rows, 'asc');
    }, all ? 2600 : 600);
  }
  skipNow() { if (this.ctx.isHost() && this.phase === 'race') this.checkEnd(true); }

  /* ---------- online sync ---------- */
  packState() {
    const d = {};
    this.parts.forEach(p => {
      if (!this.ctx.isOwner(p) || this.phase === 'intro') return; const k = p.k;
      const fl = (k.drift ? 1 : 0) | (k.boostT > 0 ? 2 : 0) | (k.grass ? 4 : 0) | (k.holdT > 0 ? 8 : 0) | (k.launched ? 16 : 0) | (k.ghost > 0 ? 32 : 0) | (k.dDir < 0 ? 64 : 0);
      d[p.id] = [+k.x.toFixed(2), +k.z.toFixed(2), +k.vh.toFixed(3), +k.v.toFixed(2), +k.slip.toFixed(2), +k.s.toFixed(2), fl, k.cross, +k.charge.toFixed(2)];
    });
    return d;
  }
  applyState(id, a) {
    const p = this.part(id); if (!p || this.ctx.isOwner(p) || !Array.isArray(a)) return;
    const k = p.k, n = k.net || (k.net = {});
    n.x = a[0]; n.z = a[1]; n.vh = a[2]; n.v = a[3]; n.slip = a[4]; n.s = a[5]; n.fl = a[6]; n.cross = a[7]; n.ch = a[8]; n.t = performance.now() / 1000;
  }

  /* ---------- replay + photo ---------- */
  replay(done) {
    if (!this.rec.marks.fin || (window.G && G.timeScale > 1)) return false;
    const R = this.rec, tf = R.marks.fin, wi = this.firstP ? this.firstP.ki : 0, pr = this.proxies[wi], T = this.T;
    const lx = T.X[0], lz = T.Z[0];
    this.proxies.forEach((q, i) => { this.parts[i].k._rx = null; });
    return Replay.play(R, tf - 2.4, tf + 0.9, 0.38, u => {
      const x = pr.position.x, z = pr.position.z, y = pr.rotation.y, fx = Math.sin(y), fz = Math.cos(y);
      if (u < 0.55) return { p: V3(lx + 7 - u * 5, 0.55, lz + T.HW + 1.6), l: V3(x, 0.55, z), fov: 30 };
      return { p: V3(x - fx * 3.8 + fz * 2.4, 1.2, z - fz * 3.8 - fx * 2.4), l: V3(x + fx * 1.5, 0.6, z + fz * 1.5), fov: 44 };
    }, done);
  }
  photoInfo() { return this.photoOK ? 'PHOTO FINISH' : null; }
  /* finish-line photo from trackside, outside the line (the stadium's photo camera looks at the running track) */
  snapPhoto() {
    const cv = document.getElementById('photo'), src = World.renderer.domElement, post = World._ && World._.post, T = this.T;
    const cam = this.photoCam || (this.photoCam = new THREE.PerspectiveCamera(20, 16 / 9, 0.1, 500));
    cam.aspect = src.width / src.height; cam.updateProjectionMatrix();
    const x = T.X[0], z = T.Z[0];
    const fk = this.firstP ? this.firstP.k : null, kz = fk ? z - fk.d : z;
    cam.position.set(x + 1.1, 1.25, z + Math.min(T.bR[0] - 0.8, T.HW + 4)); cam.lookAt(x - 0.4, 0.5, kz);
    if (post && post.composer && post.renderPass) { post.renderPass.camera = cam; post.composer.render(); post.renderPass.camera = World.camera; } else World.renderer.render(World.scene, cam);
    const ar = cv.width / cv.height; let cw = src.width, ch = src.width / ar; if (ch > src.height) { ch = src.height; cw = src.height * ar; }
    cv.getContext('2d').drawImage(src, (src.width - cw) / 2, (src.height - ch) / 2, cw, ch, 0, 0, cv.width, cv.height);
    World.render();
  }

  dispose() {
    this.dead = true;
    if (this.TD.dispose) try { this.TD.dispose(this); } catch (e) { }
    if (this.TD.nightDim) { World._.setVenueDim(0); GFX.refresh(); }
    if (this.engines) this.engines.forEach(E => { try { E.e.stop(); } catch (e) { } });
    this.objs.forEach(o => Juice.release(o));
    if (this.helmetGeo) this.helmetGeo.dispose();
    this.hidden.forEach(o => o.visible = true);
    this.parts.forEach(p => {
      if (p._helmet) { p.ath.headG.remove(p._helmet); p._helmet.material.dispose(); p._helmet = null; }
      if (p._hair) p._hair.forEach(([m, v]) => m.visible = v);
      p.ath.headG.visible = true;
      p.ath.g.rotation.set(0, 0, 0); p.ath.g.position.y = 0;
    });
    (this.dom || []).forEach(e => e.remove());
    if (this.mt) this.mt.destroy();
    if (this.cards) this.cards.forEach(c => { if (c.mt) c.mt.destroy(); c.el.remove(); });
    document.body.classList.remove('kartev', 'k1');
    (this._tLbl || []).forEach(x => { if (x) { x[0].innerHTML = x[1]; x[0].style.fontSize = ''; x[0].style.fontStyle = ''; } });
    const c = document.getElementById('c'); if (c && this._pd) c.removeEventListener('pointerdown', this._pd);
    if (this._pm) { removeEventListener('pointermove', this._pm); removeEventListener('pointerup', this._pu); removeEventListener('pointercancel', this._pu); }
    if (this._ori) removeEventListener('deviceorientation', this._ori);
  }
}

/* ---------- registry + programmes ---------- */
function kartRegister(def) {
  EVENTS[def.key] = {
    name: def.name, icon: def.icon || '🏎️', desc: def.desc, sub: def.sub, kart: true, circuit: def.id,
    make: (p, s, c) => new KartEv(p, s, c, def), order: 'asc', unit: 'time', fmt: kfmt, keys: ['Left', 'Right'],
    tv: { cols: [{ h: 'BEST LAP', cls: 'num', w: 70 }, { h: 'TIME', cls: 'tot', w: 74 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? kfmt(r.val) : r.note, r.pts || 0] }
  };
  if (def.key !== 'kart' && !PROGRAMS.gp.ev.includes(def.key)) { PROGRAMS.gp.ev.push(def.key); PROGRAMS.gp.name = `Kart Grand Prix - ${PROGRAMS.gp.ev.length} circuits`; }
}
PROGRAMS.gp = { icon: '🏁', name: 'Kart Grand Prix - 1 circuit', desc: 'Every kart circuit back to back.', ev: ['kart'] };
KTRACKS.list.forEach(kartRegister); KTRACKS.ready = true;
PROGRAMS.grand.ev.push('kart'); PROGRAMS.grand.name = 'Grand Games - all 19 events';
PROGRAMS.festival = { icon: '🎉', name: 'Festival Mix - 4 events', desc: 'Kart sprint, bowling, archery and the 100 m.', ev: ['sprint', 'archery', 'bowling', 'kart'] };
