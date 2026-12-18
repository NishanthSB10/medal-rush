'use strict';
/* ============================================================
   ATHLETE: articulated original athlete model + procedural poses
   Local frame: faces +z, left side is +x, y up.
   Skeleton (unchanged, events rely on it): hip height 0.97, thigh 0.44,
   shin 0.43, shoulders at chest +/-0.2, upper arm 0.29, forearm 0.27.
   Meshes are smooth swept "profile" surfaces (shared geometry, built once).
   Animation: critically damped springs toward target poses + secondary
   motion (breathing, weight shift, hair bounce, blinks, expressions).
   Procedural pose generators live in js/anim.js (Anim.*).
   ============================================================ */
const POSE_KEYS = ['rootY', 'rootZ', 'pitch', 'lean', 'twist', 'side', 'head', 'thL', 'thR', 'knL', 'knR', 'anL', 'anR', 'abL', 'abR', 'shL', 'shR', 'saL', 'saR', 'elL', 'elR', 'wrL', 'wrR', 'twL', 'twR'];
/* rootZ: forward shift of the hips (crouches keep feet/hands planted); twL/twR: upper-arm twist about its own axis
   (+ turns the elbow bend inward, toward the body). Both default 0 = the original rig. */
function mkPose(o) { const p = {}; POSE_KEYS.forEach(k => p[k] = 0); p.elL = p.elR = 0.15; p.saL = p.saR = 0.08; return Object.assign(p, o || {}); }
function lerpPose(a, b, t, out) { out = out || {}; for (const k of POSE_KEYS) out[k] = a[k] + (b[k] - a[k]) * t; return out; }
function copyPose(a, out) { for (const k of POSE_KEYS) out[k] = a[k]; return out; }

const POSES = {
  stand: mkPose({}),
  ready: mkPose({ lean: 0.08, shL: 0.1, shR: 0.1, elL: 0.3, elR: 0.3 }),
  // crouch in the blocks ("on your marks"); left foot forward. Solved so hands (z .44) and feet (z -.1/-.45) stay planted marks->set
  marks: mkPose({ rootZ: -0.12, rootY: -0.43, lean: 1.44, head: -0.2, thL: 0.81, knL: 2.15, anL: 0.3, thR: -0.05, knR: 1.61, anR: 0.5, shL: 1.43, shR: 1.43, saL: 0.12, saR: 0.12, elL: 0, elR: 0, wrL: 0.25, wrR: 0.25 }),
  set: mkPose({ rootZ: -0.12, rootY: -0.15, lean: 2.08, head: -0.62, thL: 0.5, knL: 1.32, anL: 0.35, thR: -0.24, knR: 0.7, anR: 0.5, shL: 2.14, shR: 2.14, saL: 0.12, saR: 0.12, elL: 0.05, elR: 0.05, wrL: 0.25, wrR: 0.25 }),
  // weightlifting
  wlSetup: mkPose({ rootY: -0.42, lean: 0.62, head: -0.25, thL: 1.45, thR: 1.45, knL: 1.75, knR: 1.75, anL: -0.2, anR: -0.2, abL: 0.22, abR: 0.22, shL: 0.62, shR: 0.62, saL: 0.22, saR: 0.22, elL: 0, elR: 0 }),
  wlPull: mkPose({ rootY: -0.02, lean: -0.12, head: 0.1, thL: 0.05, thR: 0.05, knL: 0.08, knR: 0.08, anL: 0.5, anR: 0.5, abL: 0.12, abR: 0.12, shL: -0.12, shR: -0.12, saL: 0.22, saR: 0.22, elL: 0.6, elR: 0.6 }),
  wlRackSquat: mkPose({ rootY: -0.5, lean: 0.12, head: 0.05, thL: 1.75, thR: 1.75, knL: 2.35, knR: 2.35, anL: -0.6, anR: -0.6, abL: 0.35, abR: 0.35, shL: 1.25, shR: 1.25, saL: 0.5, saR: 0.5, elL: 2.75, elR: 2.75 }),
  wlRack: mkPose({ rootY: 0, lean: 0.0, head: 0.05, thL: 0.04, thR: 0.04, abL: 0.1, abR: 0.1, shL: 1.25, shR: 1.25, saL: 0.5, saR: 0.5, elL: 2.75, elR: 2.75 }),
  wlDip: mkPose({ rootY: -0.12, lean: 0.02, thL: 0.35, thR: 0.35, knL: 0.55, knR: 0.55, anL: -0.25, anR: -0.25, abL: 0.1, abR: 0.1, shL: 1.25, shR: 1.25, saL: 0.5, saR: 0.5, elL: 2.75, elR: 2.75 }),
  wlSplit: mkPose({ rootY: -0.22, lean: -0.05, head: 0.1, thL: 0.9, knL: 1.1, anL: -0.3, thR: -0.65, knR: 0.55, anR: 0.4, shL: 3.0, shR: 3.0, saL: 0.42, saR: 0.42, elL: 0, elR: 0 }),
  wlOver: mkPose({ rootY: 0, lean: -0.04, head: 0.05, thL: 0.03, thR: 0.03, abL: 0.1, abR: 0.1, shL: 3.0, shR: 3.0, saL: 0.42, saR: 0.42, elL: 0, elR: 0 }),
  // celebrations (cheer/sad are animated procedurally by Anim.dyn when blended to)
  cheer: mkPose({ lean: -0.12, head: 0.3, shL: 2.7, shR: 2.7, saL: 0.6, saR: 0.6, elL: 0.3, elR: 0.3 }),
  sad: mkPose({ lean: 0.35, head: -0.5, shL: 0.1, shR: 0.1, elL: 0.2, elR: 0.2, knL: 0.1, knR: 0.1 }),
  // long jump
  ljAir: mkPose({ lean: 0.1, thL: 1.0, knL: 0.6, thR: -0.35, knR: 1.3, shL: 2.4, shR: 1.0, saL: 0.3, saR: 0.4, elL: 0.2, elR: 0.3, head: 0.15 }),
  ljLand: mkPose({ rootY: -0.62, lean: 0.75, head: 0.2, thL: 1.9, thR: 1.9, knL: 0.35, knR: 0.35, shL: 1.4, shR: 1.4, elL: 0.1, elR: 0.1 }),
  // javelin
  javCarry: mkPose({ shR: 2.0, saR: 0.5, elR: 1.9, shL: 0.6, elL: 1.2 }),
  javDraw: mkPose({ lean: -0.25, twist: -0.7, shR: -0.6, saR: 1.3, elR: 0.15, shL: 1.5, saL: 0.2, elL: 0.3, thL: 0.5, knL: 0.15, thR: -0.3, knR: 0.5 }),
  javThrow: mkPose({ lean: 0.45, twist: 0.4, shR: 2.6, saR: 0.4, elR: 0.1, shL: -0.3, elL: 0.6, thL: 0.6, knL: 0.2, thR: -0.6, knR: 0.6 }),
  // hurdling
  hurdle: mkPose({ lean: 0.55, head: -0.2, thL: 1.55, knL: 0.15, anL: 0.2, thR: 0.05, knR: 1.9, abR: 1.0, shL: 0.2, shR: 1.7, saR: 0.15, elL: 1.4, elR: 0.25 }),
  stumble: mkPose({ rootY: -0.25, lean: 0.9, head: -0.3, thL: 1.0, knL: 1.2, thR: -0.4, knR: 0.6, shL: 1.6, shR: 1.6, saL: 0.6, saR: 0.6, elL: 0.3, elR: 0.3 }),
  // --- additions (ATHLETE agent): building blocks for Anim.* ---
  armsUp: mkPose({ lean: -0.14, head: 0.35, shL: 2.85, shR: 2.85, saL: 0.42, saR: 0.42, elL: 0.12, elR: 0.12 }),
  fistUp: mkPose({ lean: 0.05, head: 0.15, thL: 0.12, knL: 0.2, thR: 0.12, knR: 0.2, shR: 1.9, saR: 0.25, elR: 1.9, shL: 0.35, saL: 0.2, elL: 1.5 }),
  fistDown: mkPose({ rootY: -0.06, lean: 0.25, head: 0.0, thL: 0.32, knL: 0.55, thR: 0.32, knR: 0.55, anL: -0.1, anR: -0.1, shR: 0.55, saR: 0.18, elR: 2.35, shL: 0.25, saL: 0.2, elL: 1.6 }),
  wave: mkPose({ head: 0.12, side: 0.05, shR: 2.55, saR: 0.45, elR: 0.45, shL: 0.05, saL: 0.1, elL: 0.25 }),
  point: mkPose({ lean: -0.05, head: 0.2, twist: -0.15, shR: 2.1, saR: 0.55, elR: 0.05, shL: 0.1, saL: 0.15, elL: 0.6 }),
  crouchHop: mkPose({ rootY: -0.13, lean: 0.35, head: 0.15, thL: 0.62, thR: 0.62, knL: 1.05, knR: 1.05, anL: -0.15, anR: -0.15, shL: -0.4, shR: -0.4, saL: 0.2, saR: 0.2, elL: 0.5, elR: 0.5 }),
  airHop: mkPose({ lean: -0.08, head: 0.35, thL: 0.35, thR: 0.2, knL: 0.75, knR: 0.6, anL: 0.35, anR: 0.35, shL: 2.9, shR: 2.9, saL: 0.4, saR: 0.4, elL: 0.15, elR: 0.15 }),
  handsHead: mkPose({ lean: -0.05, head: -0.15, shL: -0.39, shR: -0.39, saL: 2.65, saR: 2.65, elL: 1.79, elR: 1.79, twL: 1.89, twR: 1.89 }),
  handsKnees: mkPose({ rootY: -0.1, lean: 1.32, head: 0.55, thL: 0.56, thR: 0.56, knL: 1.14, knR: 1.14, anL: -0.12, anR: -0.12, shL: 0.9, shR: 0.9, saL: -0.02, saR: -0.02, elL: 0.05, elR: 0.05 }),
  takeoff: mkPose({ lean: 0.05, head: 0.15, thL: 1.35, knL: 1.5, anL: -0.3, thR: -0.4, knR: 0.12, anR: 0.55, shL: -0.5, saL: 0.15, elL: 0.6, shR: 2.0, saR: 0.15, elR: 0.6 }),
  javFollow: mkPose({ lean: 0.7, twist: 0.55, head: 0.1, shR: 1.0, saR: 0.25, elR: 0.25, shL: -0.4, saL: 0.3, elL: 0.8, thL: 0.75, knL: 0.35, thR: -0.2, knR: 0.9 }),
  shotFollow: mkPose({ rootY: -0.05, lean: 0.45, twist: 0.7, head: 0.25, shR: 1.5, saR: 0.4, elR: 0.1, shL: 0.1, saL: 1.0, elL: 0.9, thL: 0.3, knL: 0.4, thR: -0.2, knR: 0.5 })
};

/* Run cycle. ph 0..1 (one cycle = two steps), k intensity 0..1 (v/10), accel 0..1 (drive phase).
   Arm drive opposite to legs, knee lift + heel recovery scaled by speed, foot strike/push-off,
   vertical bob twice per cycle, counter-rotation of the shoulders, forward lean in acceleration. */
function runPose(ph, k, accel, out) {
  const a = ph * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
  const A = 0.32 + 0.58 * k, B = 0.05 + 0.3 * k;                     // thigh swing amplitude / forward bias
  out.thL = A * s + B; out.thR = -A * s + B;
  const sw = 0.45 + 1.6 * k;                                          // heel recovery (swing knee flexion)
  const kn = x => 0.2 + sw * Math.pow(Math.max(0, Math.sin(x + 0.6)), 1.6) + 0.22 * k * Math.max(0, Math.sin(x - Math.PI / 2));
  out.knL = kn(a); out.knR = kn(a + Math.PI);
  out.anL = -0.32 * k * Math.sin(a - 0.25); out.anR = 0.32 * k * Math.sin(a - 0.25);
  out.abL = out.abR = 0.035;
  const arm = 0.34 + 0.8 * k;
  out.shL = -arm * s + 0.12 + 0.12 * k; out.shR = arm * s + 0.12 + 0.12 * k;
  out.saL = out.saR = 0.11 + 0.05 * k;
  out.elL = 1.32 + 0.22 * k * -s; out.elR = 1.32 + 0.22 * k * s;      // tighter elbow in front
  out.wrL = out.wrR = 0.12;
  out.lean = 0.07 + 0.12 * k + 0.5 * accel;
  out.twist = (0.07 + 0.08 * k) * s;
  out.side = 0.03 * (1 - 0.5 * k) * Math.cos(a - 0.06);
  out.head = -0.04 - 0.08 * k - 0.32 * accel + 0.035 * Math.cos(2 * (a - 0.1));
  out.rootY = -0.02 - 0.05 * k - 0.1 * accel - (0.022 + 0.03 * k) * Math.cos(2 * (a - 0.1));
  out.pitch = 0;
  return out;
}

/* ---------------- geometry toolkit: swept profile surfaces ---------------- */
const AthShape = (() => {
  const TAU = Math.PI * 2;
  /* rows: [[y, rx, rz?, zc?, xc?], ...] ascending y -> dense smooth profile with arc length column */
  function prof(rows, n = 72) {
    rows = rows.map(r => [r[0], r[1], r[2] == null ? r[1] : r[2], r[3] || 0, r[4] || 0]);
    const R = rows.length, out = [], g = i => rows[Math.max(0, Math.min(R - 1, i))];
    const steps = Math.max(2, Math.ceil(n / (R - 1)));
    for (let s = 0; s < R - 1; s++) {
      const p0 = g(s - 1), p1 = g(s), p2 = g(s + 1), p3 = g(s + 2);
      for (let k = 0; k < steps; k++) {
        const t = k / steps, t2 = t * t, t3 = t2 * t, row = [];
        for (let c = 0; c < 5; c++) row.push(0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3));
        out.push(row);
      }
    }
    out.push(rows[R - 1].slice());
    let s = 0;
    for (let i = 0; i < out.length; i++) {
      const r = out[i];
      if (i) { const q = out[i - 1]; if (r[0] <= q[0]) r[0] = q[0] + 1e-6; s += Math.hypot(r[0] - q[0], (r[1] + r[2] - q[1] - q[2]) / 2); }
      r[1] = Math.max(0, r[1]); r[2] = Math.max(0, r[2]); r.push(s);
    }
    return out;
  }
  function look(P, c, val, o) {
    const n = P.length - 1;
    if (val <= P[0][c]) { for (let k = 0; k < 6; k++) o[k] = P[0][k]; return o; }
    if (val >= P[n][c]) { for (let k = 0; k < 6; k++) o[k] = P[n][k]; return o; }
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][c] <= val) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], t = (val - a[c]) / ((b[c] - a[c]) || 1);
    for (let k = 0; k < 6; k++) o[k] = a[k] + (b[k] - a[k]) * t;
    return o;
  }
  const capTop = (y, rx, rz, zc = 0, h) => { h = h || (rx + rz) / 2; const o = []; [0.4, 0.8, 1.15, 1.42].forEach(a => o.push([y + h * Math.sin(a), rx * Math.cos(a), rz * Math.cos(a), zc])); o.push([y + h, 0, 0, zc]); return o; };
  const capBot = (y, rx, rz, zc = 0, h) => capTop(-y, rx, rz, zc, h).map(r => [-r[0], r[1], r[2], r[3]]).reverse();
  /* sweep the profile around y. o: seg, rings, p0/p1 (angle range, 0 = front +z), y0/y1 or yr(phi)->[lo,hi],
     grow (offset along the normal), mul, ex (superellipse exponent), disp(phi,y), uvY [y0,y1] (v from y), flipU */
  function surf(P, o = {}) {
    const seg = o.seg || 16, rings = o.rings || 16;
    const p0 = o.p0 == null ? -Math.PI : o.p0, p1 = o.p1 == null ? Math.PI : o.p1;
    const full = Math.abs(p1 - p0 - TAU) < 1e-6, ex = o.ex || 2, mul = o.mul || 1;
    const pos = [], uv = [], idx = [], q = [0, 0, 0, 0, 0, 0], qa = [0, 0, 0, 0, 0, 0], qb = [0, 0, 0, 0, 0, 0];
    const yA = o.y0 == null ? P[0][0] : o.y0, yB = o.y1 == null ? P[P.length - 1][0] : o.y1, sEnd = P[P.length - 1][5];
    const pw = v => ex === 2 ? v : Math.sign(v) * Math.pow(Math.abs(v), 2 / ex);
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const u = i / seg, ph = p0 + (p1 - p0) * u;
      let lo = yA, hi = yB; if (o.yr) { const r = o.yr(ph); lo = r[0]; hi = r[1]; }
      const sLo = look(P, 0, lo, q)[5], sHi = look(P, 0, hi, q)[5];
      let f = j / rings; if (o.ease) f = o.ease(f);
      const s = sLo + (sHi - sLo) * f;
      look(P, 5, s, q);
      // profile normal in (r, y) for offsets
      look(P, 5, Math.max(0, s - 0.002), qa); look(P, 5, Math.min(sEnd, s + 0.002), qb);
      let dy = qb[0] - qa[0], dr = (qb[1] + qb[2] - qa[1] - qa[2]) / 2; const L = Math.hypot(dy, dr) || 1; dy /= L; dr /= L;
      const off = (o.grow || 0) + (o.disp ? o.disp(ph, q[0]) : 0);
      const sx = pw(Math.sin(ph)), sz = pw(Math.cos(ph));
      const rx = q[1] * mul + off * dy, rz = q[2] * mul + off * dy, y = q[0] - off * dr;
      const pole = q[1] < 1e-5 && q[2] < 1e-5;
      pos.push(q[4] + (pole ? 0 : rx * sx), y, q[3] + (pole ? 0 : rz * sz));
      uv.push(o.flipU ? 1 - u : u, o.uvY ? (y - o.uvY[0]) / (o.uvY[1] - o.uvY[0]) : f);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 2, d = a + seg + 1;
      idx.push(a, b, c, a, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    const N = g.attributes.normal.array, Pp = g.attributes.position.array, W = seg + 1;
    for (let j = 0; j <= rings; j++) {
      if (full) { const a = (j * W) * 3, b = (j * W + seg) * 3; for (let k = 0; k < 3; k++) { const m = (N[a + k] + N[b + k]) / 2; N[a + k] = N[b + k] = m; } }
      const a0 = j * W * 3, am = (j * W + (seg >> 1)) * 3;
      if (Math.abs(Pp[a0] - Pp[am]) + Math.abs(Pp[a0 + 2] - Pp[am + 2]) < 1e-6) {          // pole ring: average
        let x = 0, y = 0, z = 0; for (let i = 0; i <= seg; i++) { const b = (j * W + i) * 3; x += N[b]; y += N[b + 1]; z += N[b + 2]; }
        const l = Math.hypot(x, y, z) || 1; for (let i = 0; i <= seg; i++) { const b = (j * W + i) * 3; N[b] = x / l; N[b + 1] = y / l; N[b + 2] = z / l; }
      }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return g;
  }
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  /* transform a geometry in place: position, euler rotation, scale */
  function tf(g, p, r, s) {
    _e.set(r ? r[0] : 0, r ? r[1] : 0, r ? r[2] : 0); _q.setFromEuler(_e);
    _p.set(p ? p[0] : 0, p ? p[1] : 0, p ? p[2] : 0); _s.set(s ? s[0] : 1, s ? s[1] : 1, s ? s[2] : 1);
    g.applyMatrix4(_m.compose(_p, _q, _s)); return g;
  }
  /* merge indexed/non-indexed geometries with position, normal, uv */
  function merge(list) {
    let nv = 0, ni = 0;
    list.forEach(g => { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
    let ov = 0, oi = 0;
    list.forEach(g => {
      const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, ix = g.index ? g.index.array : null, c = ix ? ix.length : p.count;
      P.set(p.array, ov * 3); if (n) N.set(n.array, ov * 3); if (u) U.set(u.array, ov * 2);
      for (let k = 0; k < c; k++) I[oi + k] = (ix ? ix[k] : k) + ov;
      oi += c; ov += p.count;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
    g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere();
    return g;
  }
  /* periodic smooth table lookup over |phi| in [0, PI]: tbl [[phi, val], ...] */
  function ptab(tbl) {
    return ph => {
      let a = Math.abs(((ph + Math.PI) % TAU + TAU) % TAU - Math.PI);
      for (let i = 1; i < tbl.length; i++) if (a <= tbl[i][0]) { const p = tbl[i - 1], n = tbl[i], t = (a - p[0]) / (n[0] - p[0]), e = t * t * (3 - 2 * t); return p[1] + (n[1] - p[1]) * e; }
      return tbl[tbl.length - 1][1];
    };
  }
  return { prof, surf, tf, merge, capTop, capBot, ptab, look };
})();

/* ---------------- shared textures ---------------- */
const AthTex = (() => {
  const cv = (w, h, draw, srgb = true) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); if (srgb) t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
  };
  let kitT = null, hairT = null, afroT = null; const faces = new Map();
  function kit() {
    return kitT || (kitT = cv(128, 128, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      // side panels (u = .25 / .75 are the flanks), soft edged
      [0.25, 0.75].forEach(u => { const gr = g.createLinearGradient((u - 0.09) * w, 0, (u + 0.09) * w, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.3, 'rgba(0,0,0,0.2)'); gr.addColorStop(0.7, 'rgba(0,0,0,0.2)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect((u - 0.09) * w, 0, 0.18 * w, h); });
      // piping along the panels
      g.fillStyle = 'rgba(255,255,255,0.9)'; [0.16, 0.34, 0.66, 0.84].forEach(u => g.fillRect(u * w - 0.5, 0, 1.2, h));
      // breathable mesh texture
      for (let y = 0; y < h; y += 3) for (let x = (y / 3) % 2 ? 1 : 0; x < w; x += 3) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(x, y, 1, 1); }
    }));
  }
  function hair() {
    return hairT || (hairT = cv(64, 128, (g, w, h) => {
      g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) { const x = Math.random() * w, v = 150 + Math.random() * 105 | 0; g.strokeStyle = `rgba(${v},${v},${v},0.7)`; g.lineWidth = 0.6 + Math.random(); g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + (Math.random() - 0.5) * 6, h / 2, x + (Math.random() - 0.5) * 10, 0); g.stroke(); }
    }));
  }
  function afro() {
    return afroT || (afroT = cv(128, 128, (g, w, h) => {
      g.fillStyle = '#cfcfcf'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) { const v = 120 + Math.random() * 135 | 0; g.fillStyle = `rgba(${v},${v},${v},0.8)`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 0.8 + Math.random() * 1.8, 0, 6.3); g.fill(); }
    }));
  }
  /* painted face for the face patch (u = phi -1.1..1.1, v = head y 0.02..0.19). expr: n h s e b */
  const IRIS = ['#4a2a16', '#2a4a6e', '#3d5a2a', '#2a1a0e'];
  function face(style, brow, expr) {
    const key = style + '|' + brow + '|' + expr; if (faces.has(key)) return faces.get(key);
    const tex = cv(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.scale(w / 256, h / 256);
      const X = ph => (ph + 1.1) / 2.2 * 256, Y = y => (1 - (y - 0.02) / 0.17) * 256;
      const bc = '#' + new THREE.Color(brow).multiplyScalar(0.7).getHexString();
      const ey = Y(0.118), lift = expr === 'h' ? -3 : 0;
      // soft socket shading + cheeks
      [-1, 1].forEach(sd => {
        const cx = X(sd * 0.36);
        const rg = g.createRadialGradient(cx, ey - 2, 4, cx, ey - 2, 30); rg.addColorStop(0, 'rgba(70,35,25,0.22)'); rg.addColorStop(1, 'rgba(70,35,25,0)'); g.fillStyle = rg; g.fillRect(cx - 32, ey - 34, 64, 64);
        const ch = g.createRadialGradient(X(sd * 0.5), Y(0.075), 2, X(sd * 0.5), Y(0.075), 22); ch.addColorStop(0, expr === 'e' ? 'rgba(200,50,50,0.22)' : 'rgba(200,80,70,0.12)'); ch.addColorStop(1, 'rgba(200,80,70,0)'); g.fillStyle = ch; g.fillRect(X(sd * 0.5) - 24, Y(0.075) - 24, 48, 48);
      });
      [-1, 1].forEach(sd => {
        const cx = X(sd * 0.36), rw = 19, rh = expr === 'e' ? 7.5 : expr === 'h' ? 9.5 : 12;
        if (expr === 'b') {
          g.strokeStyle = 'rgba(25,12,8,0.95)'; g.lineWidth = 4; g.lineCap = 'round';
          g.beginPath(); g.moveTo(cx - rw, ey); g.quadraticCurveTo(cx, ey + 6, cx + rw, ey); g.stroke();
        } else {
          g.save(); g.beginPath(); g.ellipse(cx, ey, rw, rh, 0, 0, Math.PI * 2); g.clip();
          g.fillStyle = '#f6f3ec'; g.fillRect(cx - rw, ey - rh, rw * 2, rh * 2);
          const ix = cx - sd * 1.5, iy = ey + (expr === 's' ? 2.5 : 0.5);
          g.fillStyle = IRIS[style % 4]; g.beginPath(); g.arc(ix, iy, 9.6, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#060404'; g.beginPath(); g.arc(ix, iy, 5, 0, Math.PI * 2); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(ix + 2.8, iy - 3, 2.2, 0, Math.PI * 2); g.fill();
          g.restore();
          // upper lid line, bold so it reads from afar
          g.strokeStyle = 'rgba(22,10,6,0.95)'; g.lineWidth = 4.2; g.lineCap = 'round';
          g.beginPath(); g.ellipse(cx, ey, rw + 1, rh + 1, 0, Math.PI * 1.04, Math.PI * 1.96); g.stroke();
          if (expr === 'h') { g.strokeStyle = 'rgba(60,25,15,0.5)'; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, ey + 4, rw, rh, 0, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); }
        }
        // brow: tapered stroke; inner end shaped by expression
        const inY = Y(0.147) + lift + (expr === 'e' ? 7 : expr === 's' ? -7 : 0) + (style === 3 ? 2 : 0), outY = Y(0.147) + lift + (expr === 's' ? 4 : 0) + (style === 1 ? -2 : 0);
        const xi = X(sd * 0.16), xo = X(sd * 0.57), th = style === 2 ? 5 : 7;
        g.fillStyle = bc; g.beginPath();
        g.moveTo(xi, inY - th * 0.5); g.quadraticCurveTo((xi + xo) / 2, Math.min(inY, outY) - th - 5, xo, outY - 1);
        g.quadraticCurveTo((xi + xo) / 2, Math.min(inY, outY) - 3, xi, inY + th * 0.5); g.closePath(); g.fill();
      });
      // mouth
      const my = Y(0.052), mx = 128;
      g.lineCap = 'round';
      if (expr === 'h') {
        g.fillStyle = '#4a1414'; g.beginPath(); g.moveTo(mx - 25, my - 6); g.quadraticCurveTo(mx, my - 2, mx + 25, my - 6); g.quadraticCurveTo(mx, my + 24, mx - 25, my - 6); g.fill();
        g.fillStyle = '#fbfaf5'; g.beginPath(); g.moveTo(mx - 21, my - 5); g.quadraticCurveTo(mx, my - 1, mx + 21, my - 5); g.lineTo(mx + 18, my + 1); g.quadraticCurveTo(mx, my + 4, mx - 18, my + 1); g.fill();
      } else if (expr === 'e') {
        g.fillStyle = '#fbfaf5'; g.strokeStyle = 'rgba(80,25,20,0.95)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(mx - 20, my - 6); g.lineTo(mx + 20, my - 6); g.quadraticCurveTo(mx + 24, my, mx + 20, my + 6); g.lineTo(mx - 20, my + 6); g.quadraticCurveTo(mx - 24, my, mx - 20, my - 6); g.fill(); g.stroke();
        g.lineWidth = 1.5; g.beginPath(); g.moveTo(mx - 19, my); g.lineTo(mx + 19, my); g.stroke();
      } else if (expr === 's') {
        g.strokeStyle = 'rgba(100,35,30,0.95)'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(mx - 18, my + 6); g.quadraticCurveTo(mx, my - 6, mx + 18, my + 6); g.stroke();
      } else {
        g.strokeStyle = 'rgba(95,30,26,0.95)'; g.lineWidth = 5; g.beginPath(); g.moveTo(mx - 22, my - 2); g.quadraticCurveTo(mx, my + 6, mx + 22, my - 2); g.stroke();
        g.fillStyle = 'rgba(150,60,55,0.3)'; g.beginPath(); g.ellipse(mx, my + 8, 12, 4, 0, 0, Math.PI * 2); g.fill();
      }
    });
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.04, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    faces.set(key, m); return m;
  }
  function bib(num) {
    return cv(128, 112, (g, w, h) => {
      g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#16181d'; g.fillRect(0, 0, w, 20);
      g.fillStyle = '#ffd34d'; g.font = 'bold 13px Arial'; g.textAlign = 'center'; g.fillText('MEDAL RUSH', w / 2, 15);
      g.fillStyle = '#111'; g.font = 'bold 66px Arial'; g.fillText(String(num), w / 2, 88);
      g.fillStyle = 'rgba(0,0,0,0.25)'; [[6, 26], [w - 6, 26], [6, h - 6], [w - 6, h - 6]].forEach(p => { g.beginPath(); g.arc(p[0], p[1], 2.5, 0, 6.3); g.fill(); });
    });
  }
  return { kit, hair, afro, face, bib, cv };
})();

/* shared constant materials */
const AthMat = (() => {
  let m = null;
  return () => m || (m = {
    trim: new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.6 }),
    sock: new THREE.MeshStandardMaterial({ color: 0xf7f7f7, roughness: 0.85 }),
    sole: new THREE.MeshStandardMaterial({ color: 0xf0f0ec, roughness: 0.6 }),
    soleDark: new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.6 })
  });
})();

/* ---------------- shared athlete geometry (built once) ---------------- */
const AthGeo = (() => {
  const S = AthShape, G = {};
  const HS = 1.06; // head scale (slightly stylised for readability)
  let done = false;
  function init() {
    if (done) return G; done = true;
    const { prof, tf, merge, capTop, capBot, ptab } = S;
    /* 'low' graphics at first build: ~40% fewer triangles on the big swept surfaces */
    const LQ = (window.World && World.quality === 'low') ? 0.62 : 1;
    const surf = LQ === 1 ? S.surf : (P, o = {}) => S.surf(P, Object.assign({}, o, { seg: Math.max(8, Math.round((o.seg || 16) * LQ)), rings: (o.rings || 16) > 4 ? Math.max(4, Math.round((o.rings || 16) * LQ)) : o.rings }));
    /* head */
    const headP = prof([[-0.02, 0, 0, 0.045], [-0.018, 0.02, 0.016, 0.046], [-0.008, 0.04, 0.034, 0.042], [0.01, 0.06, 0.06, 0.03], [0.04, 0.077, 0.084, 0.02], [0.075, 0.09, 0.101, 0.01], [0.115, 0.097, 0.11, 0.003], [0.155, 0.099, 0.113, -0.004], [0.19, 0.091, 0.105, -0.01], [0.217, 0.072, 0.085, -0.013], [0.234, 0.044, 0.054, -0.014], [0.242, 0.015, 0.02, -0.014], [0.243, 0, 0, -0.014]], 90);
    G.headP = headP;
    const sph = (r, ws = 12, hs = 8) => new THREE.SphereGeometry(r, Math.max(6, Math.round(ws * LQ)), Math.max(4, Math.round(hs * LQ)));
    const head = surf(headP, { seg: 28, rings: 24 });
    const nose = merge([tf(sph(1, 10, 8), [0, 0.092, 0.104], [-0.35, 0, 0], [0.011, 0.03, 0.016]), tf(sph(1, 10, 8), [0, 0.072, 0.108], null, [0.016, 0.011, 0.014])]);
    const earL = tf(sph(1, 10, 8), [0.098, 0.108, -0.006], [0, 0.3, 0], [0.015, 0.03, 0.022]);
    const earR = tf(sph(1, 10, 8), [-0.098, 0.108, -0.006], [0, -0.3, 0], [0.015, 0.03, 0.022]);
    G.head = tf(merge([head, nose, earL, earR]), null, null, [HS, HS, HS]);
    G.face = tf(surf(headP, { p0: -1.1, p1: 1.1, seg: 18, y0: 0.02, y1: 0.19, rings: 16, grow: 0.0012, uvY: [0.02, 0.19] }), null, null, [HS, HS, HS]);
    /* hair shells: from a hairline curve to the crown */
    const hl = ptab([[0, 0.178], [0.6, 0.17], [1.0, 0.152], [1.4, 0.14], [1.75, 0.138], [2.05, 0.105], [2.5, 0.07], [Math.PI, 0.05]]);
    const shell = (grow, o = {}) => surf(headP, Object.assign({ seg: 40, rings: 12, yr: ph => [hl(ph) + (o.hl || 0) + (o.jag == null ? 0.005 : o.jag) * Math.sin(ph * 17) * (1 - Math.abs(ph) / Math.PI), 0.243], grow, ease: f => Math.sin(f * Math.PI / 2) }, o));
    const hairPivot = 0.12;
    const H = {};
    H.crop = shell(0.008);
    H.buzz = shell(0.0042, { hl: 0.006 });
    const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    H.top = shell(0.007, { disp: (ph, y) => 0.03 * ss(0.165, 0.225, y) * (0.65 + 0.35 * Math.cos(ph)) });
    H.afro = shell(0.007, { seg: 36, rings: 16, hl: -0.012, jag: 0, ease: f => f, disp: (ph, y) => { const e = ss(hl(ph) - 0.012, hl(ph) + 0.035, y); return e * (0.038 + 0.012 * ss(0.12, 0.24, y) + 0.005 * Math.sin(ph * 11) * Math.sin(y * 110)); } });
    const bun = tf(sph(0.046, 14, 10), [0, 0.215, -0.092], null, [1, 0.92, 1]);
    H.bun = merge([shell(0.008), bun]);
    H.pony = shell(0.008);
    for (const k in H) G['hair_' + k] = tf(tf(H[k], null, null, [HS, HS, HS]), [0, -hairPivot * HS, 0]);
    G.hairPivotY = hairPivot * HS;
    G.tieY = 0.165 * HS; G.tieZ = -0.112 * HS;
    // ponytail hangs down (-y) from its pivot
    G.tail = surf(prof([...capBot(-0.25, 0.012, 0.01, -0.02, 0.02), [-0.22, 0.016, 0.014, -0.02], [-0.13, 0.03, 0.025, -0.016], [-0.05, 0.034, 0.028, -0.008], [0, 0.024, 0.022, 0], ...capTop(0, 0.024, 0.022, 0, 0.012)]), { seg: 12, rings: 18 });
    G.tie = new THREE.TorusGeometry(0.022, 0.007, 6, 14).rotateX(Math.PI / 2);
    // headband: conforms to the head just above the brow
    G.band = tf(surf(headP, { y0: 0.158, y1: 0.188, seg: 26, rings: 3, grow: 0.0125 }), null, null, [HS, HS, HS]);
    /* torso (spine local) */
    const torsoP = prof([[-0.15, 0.12, 0.08, -0.01], [-0.06, 0.128, 0.085, -0.006], [0.02, 0.134, 0.09, 0], [0.08, 0.139, 0.093, 0.003], [0.16, 0.15, 0.096, 0.006], [0.26, 0.168, 0.104, 0.011], [0.34, 0.18, 0.11, 0.015], [0.41, 0.182, 0.104, 0.01], [0.46, 0.163, 0.091, 0.0], [0.5, 0.12, 0.072, -0.008], [0.53, 0.07, 0.056, -0.01], [0.545, 0.0, 0.0, -0.01]], 80);
    G.torsoP = torsoP;
    const top = ptab([[0, 0.4], [0.35, 0.47], [0.6, 0.53], [0.85, 0.47], [1.2, 0.365], [1.57, 0.335], [1.95, 0.365], [2.3, 0.47], [2.55, 0.53], [2.8, 0.49], [Math.PI, 0.465]]);
    G.torso = surf(torsoP, { seg: 28, rings: 26, ex: 2.5 });                                              // full (suits)
    G.torsoSkin = surf(torsoP, { seg: 28, rings: 10, ex: 2.5, yr: ph => [top(ph) - 0.035, 0.55] });
    G.singlet = surf(torsoP, { seg: 28, rings: 18, ex: 2.5, grow: 0.0035, yr: ph => [-0.1, top(ph)] });
    G.trim = surf(torsoP, { seg: 40, rings: 2, ex: 2.5, grow: 0.0055, yr: ph => [top(ph) - 0.016, top(ph) + 0.002] });
    const bibF = surf(torsoP, { p0: -0.56, p1: 0.56, y0: 0.14, y1: 0.3, seg: 10, rings: 6, ex: 2.5, grow: 0.008, uvY: [0.14, 0.3] });
    const bibB = surf(torsoP, { p0: Math.PI - 0.56, p1: Math.PI + 0.56, y0: 0.15, y1: 0.31, seg: 10, rings: 6, ex: 2.5, grow: 0.008, uvY: [0.15, 0.31], flipU: true });
    G.bib = merge([bibF, bibB]);
    /* neck (chest local) */
    G.neck = surf(prof([[-0.05, 0.06, 0.055, -0.008], [0.03, 0.05, 0.048, -0.002], [0.09, 0.046, 0.046, 0.004], [0.14, 0.047, 0.047, 0.008]]), { seg: 14, rings: 6 });
    /* pelvis / shorts (pelvis local) */
    G.pelvis = surf(prof([[-0.15, 0, 0, 0], [-0.147, 0.05, 0.04, 0], [-0.125, 0.12, 0.085, -0.004], [-0.06, 0.163, 0.108, -0.012], [0.0, 0.164, 0.107, -0.01], [0.06, 0.156, 0.106, 0.0], [0.11, 0.153, 0.105, 0.002], [0.128, 0.152, 0.104, 0.002], [0.132, 0.12, 0.08, 0], [0.134, 0, 0, 0]]), { seg: 24, rings: 16, ex: 2.4 });
    G.waist = surf(prof([[0.09, 0.154, 0.105, 0.002], [0.13, 0.152, 0.104, 0.002]]), { seg: 24, rings: 2, ex: 2.4, grow: 0.003 });
    const legP = prof([[-0.18, 0.093, 0.092, 0.008], [-0.1, 0.096, 0.097, 0.005], [-0.02, 0.097, 0.099, 0.0], [0.07, 0.094, 0.094, 0.0]]);
    G.shortLeg = surf(legP, { seg: 16, rings: 5 });
    G.hem = surf(legP, { seg: 16, rings: 2, y0: -0.18, y1: -0.162, grow: 0.0028 });
    /* legs */
    const thighP = prof([...capBot(-0.44, 0.056, 0.058, 0, 0.03), [-0.44, 0.056, 0.058, 0], [-0.38, 0.062, 0.064, 0.004], [-0.28, 0.075, 0.077, 0.008], [-0.16, 0.086, 0.089, 0.008], [-0.06, 0.088, 0.088, 0.002], [0, 0.085, 0.085, 0], ...capTop(0, 0.085, 0.085, 0, 0.05)]);
    G.thigh = surf(thighP, { seg: 16, rings: 20 });
    const shinP = prof([...capBot(-0.42, 0.033, 0.035, 0, 0.02), [-0.42, 0.033, 0.035, 0], [-0.34, 0.036, 0.039, -0.002], [-0.22, 0.048, 0.054, -0.01], [-0.11, 0.056, 0.064, -0.014], [-0.03, 0.055, 0.058, -0.004], [0, 0.055, 0.056, 0], ...capTop(0, 0.055, 0.056, 0, 0.04)]);
    G.shin = surf(shinP, { seg: 16, rings: 20 });
    G.sock = surf(shinP, { seg: 16, rings: 3, y0: -0.43, y1: -0.37, grow: 0.0035 });
    /* shoe (ankle local): swept along +z (heel -> toe), cross-section in x/y */
    const shoeRows = [[-0.08, 0, 0, 0.02], [-0.076, 0.03, 0.03, 0.018], [-0.062, 0.042, 0.045, 0.01], [-0.032, 0.047, 0.052, 0.003], [0.01, 0.049, 0.05, 0.004], [0.06, 0.052, 0.036, 0.018], [0.11, 0.05, 0.027, 0.027], [0.16, 0.042, 0.02, 0.032], [0.193, 0.027, 0.014, 0.036], [0.208, 0, 0, 0.038]];
    G.shoe = surf(prof(shoeRows), { seg: 16, rings: 16, ex: 2.6 }).rotateX(Math.PI / 2);
    const soleRows = [[-0.084, 0, 0, 0.0515], [-0.08, 0.034, 0.0085, 0.0515], [-0.06, 0.047, 0.0085, 0.0515], [0.0, 0.052, 0.0085, 0.0515], [0.07, 0.057, 0.0085, 0.0515], [0.13, 0.054, 0.0085, 0.05], [0.18, 0.042, 0.0085, 0.047], [0.205, 0.024, 0.0075, 0.043], [0.214, 0, 0, 0.041]];
    G.sole = surf(prof(soleRows), { seg: 16, rings: 12, ex: 5 }).rotateX(Math.PI / 2);
    /* arms */
    const uarmP = prof([...capBot(-0.29, 0.038, 0.039, 0, 0.026), [-0.29, 0.038, 0.039, 0], [-0.22, 0.045, 0.046, 0.002], [-0.14, 0.055, 0.056, 0.01], [-0.07, 0.06, 0.057, 0.004], [0, 0.058, 0.055, 0], ...capTop(0, 0.058, 0.055, 0, 0.045)]);
    G.uarm = surf(uarmP, { seg: 14, rings: 18 });
    /* deltoid: rounded shoulder cap riding on the upper arm, hides the joint seam */
    G.delt = tf(sph(1, 14, 10), [-0.014, -0.05, -0.004], [0, 0, 0.35], [0.058, 0.07, 0.06]);
    const farmP = prof([...capBot(-0.265, 0.027, 0.021, 0, 0.012), [-0.265, 0.027, 0.021, 0], [-0.2, 0.031, 0.026, 0], [-0.1, 0.042, 0.037, 0.005], [-0.04, 0.044, 0.04, 0], [0, 0.039, 0.039, 0], ...capTop(0, 0.039, 0.039, 0, 0.032)]);
    G.farm = surf(farmP, { seg: 12, rings: 16 });
    G.wband = surf(farmP, { seg: 12, rings: 2, y0: -0.255, y1: -0.205, grow: 0.0065 });
    /* hand (wrist local): palm + curled fingers + thumb, thumb toward +z */
    G.hand = merge([
      tf(sph(1, 10, 8), [0, -0.045, 0.004], null, [0.022, 0.046, 0.035]),
      tf(sph(1, 10, 8), [0, -0.084, 0.014], [-0.35, 0, 0], [0.02, 0.033, 0.031]),
      tf(sph(1, 8, 6), [0, -0.036, 0.036], [0.55, 0, 0], [0.013, 0.031, 0.013])
    ]);
    G.HS = HS;
    return G;
  }
  G.init = init;
  return G;
})();

const HAIR_STYLES = ['crop', 'buzz', 'bun', 'top', 'afro', 'pony'];
const SHOE_COLS = [0xf2f2f2, 0xff5a1f, 0x22e39a, 0xffd21f, 0x2f8bff, 0xff2d7a, 0x15161a];

class Athlete {
  constructor(o) {
    o = o || {};
    const A = AthGeo.init(), SM = AthMat();
    this.opts = o;
    this.g = new THREE.Group();
    const num = o.number || 1;
    const skinC = new THREE.Color(o.skin || 0xc68c62).offsetHSL(0, 0.08, -0.03);
    const skin = new THREE.MeshStandardMaterial({ color: skinC, roughness: 0.62, emissive: skinC.clone().multiplyScalar(0.09) });
    const kit = new THREE.MeshStandardMaterial({ color: o.color || 0xd62828, roughness: 0.62, map: AthTex.kit() });
    const kit2 = new THREE.MeshStandardMaterial({ color: o.color2 || 0x111111, roughness: 0.72, map: AthTex.kit() });
    const shoeCol = o.shoe != null ? o.shoe : SHOE_COLS[((num * 5) + (num >> 3)) % SHOE_COLS.length];
    const shoe = new THREE.MeshStandardMaterial({ color: shoeCol, roughness: 0.42 });
    const sc = new THREE.Color(shoeCol), soleMat = (sc.r + sc.g + sc.b < 0.5 || shoeCol === 0xf2f2f2) ? SM.soleDark : SM.sole;
    const hairCol = o.hair || 0x1b120c;
    const hair = new THREE.MeshStandardMaterial({ color: hairCol, roughness: 0.78 });
    this.mats = { skin, kit, kit2, shoe, hair };
    const M = (geo, mat, par, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; par.add(m); return m; };
    const G = (par, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; };
    const s = o.scale || 1;
    this.body = G(this.g); this.body.scale.setScalar(s);
    this.hipH = 0.97;
    this.pelvis = G(this.body, 0, this.hipH, 0);
    M(A.pelvis, kit2, this.pelvis);
    if (!o.suit) M(A.waist, kit, this.pelvis, false);
    this.spine = G(this.pelvis, 0, 0.04, 0);
    this.rib = G(this.spine);                       // breathing scales this (torso shell + kit + bib)
    if (o.suit) M(A.torso, kit, this.rib);
    else { M(A.torsoSkin, skin, this.rib); M(A.singlet, kit, this.rib); M(A.trim, SM.trim, this.rib, false); }
    this.bibTex = AthTex.bib(num);
    this.bib = M(A.bib, new THREE.MeshStandardMaterial({ map: this.bibTex, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1 }), this.rib, false);
    if (o.suit) this.bib.visible = false;
    this.chest = G(this.spine, 0, 0.47, 0);
    M(A.neck, skin, this.chest);
    this.headG = G(this.chest, 0, 0.1, 0);
    this.headM = M(A.head, skin, this.headG);
    // face
    this.faceStyle = o.face == null ? (num * 7 + 3) % 4 : o.face;
    this.browCol = hairCol;
    this.expr = 'n';
    this.faceM = M(A.face, AthTex.face(this.faceStyle, this.browCol, 'n'), this.headG, false);
    this.faceM.renderOrder = 1;
    // hair
    const hs = o.hairStyle || 0, alt = (num >> 1) & 1;
    this.hairStyle = hs < 3 ? [['crop', 'top'], ['buzz', 'afro'], ['bun', 'pony']][hs][alt] : HAIR_STYLES[hs % HAIR_STYLES.length];
    if (this.hairStyle === 'afro') hair.map = AthTex.afro(); else hair.map = AthTex.hair();
    if (this.hairStyle === 'buzz') hair.roughness = 0.9;
    this.hairG = G(this.headG, 0, A.hairPivotY, 0);
    this.hairM = M(A['hair_' + this.hairStyle], hair, this.hairG);
    if (this.hairStyle === 'pony') {
      this.tail = G(this.headG, 0, A.tieY, A.tieZ);
      M(A.tie, kit, this.tail, false);
      M(A.tail, hair, this.tail);
    }
    if (o.band) M(A.band, kit, this.headG, false);
    // arms
    const arm = (sg) => {
      const sh = G(this.chest, sg * 0.2, -0.02, 0); sh.rotation.order = 'XZY';   // twist about the arm axis first
      const sl = o.suit ? kit : skin;
      M(A.uarm, sl, sh); const dl = M(A.delt, sl, sh); dl.scale.x = sg;
      const el = G(sh, 0, -0.29, 0);
      M(A.farm, sl, el);
      if (o.band && !o.suit) M(A.wband, kit, el, false);
      const wr = G(el, 0, -0.27, 0);
      M(A.hand, skin, wr);
      return { sh, el, wr };
    };
    this.aL = arm(1); this.aR = arm(-1);
    // legs
    const leg = (sg) => {
      const hp = G(this.pelvis, sg * 0.092, -0.04, 0);
      const lg = o.suit ? kit2 : skin;
      M(A.thigh, lg, hp); M(A.shortLeg, kit2, hp);
      if (!o.suit) M(A.hem, kit, hp, false);
      const kn = G(hp, 0, -0.44, 0); M(A.shin, lg, kn);
      if (!o.suit) M(A.sock, SM.sock, kn, false);
      const an = G(kn, 0, -0.43, 0); M(A.shoe, shoe, an); M(A.sole, soleMat, an, false);
      return { hp, kn, an };
    };
    this.lL = leg(1); this.lR = leg(-1);
    // pose state
    this.pose = mkPose(); this.tp = mkPose();
    this._v = new Float64Array(POSE_KEYS.length);       // spring velocities
    this._last = new Float64Array(POSE_KEYS.length);    // last spring output (detects external edits)
    this._dp = mkPose();                                 // scratch for procedural targets
    this.phase = Math.random(); this.held = null;
    this.seed = (num * 9301 + 49297) % 233280 / 233280;
    // overlays (additive, not part of the recorded pose)
    this.ov = { hx: 0, lean: 0, side: 0, twist: 0, head: 0, look: 0, tilt: 0, br: 0, hop: 0, hairX: 0, hairZ: 0 };
    this.sec = { t: this.seed * 20, hx: 0, hv: 0, hz: 0, hzv: 0, yP: null, vyP: 0, exert: 0, idleW: 0, blinkT: 1 + this.seed * 3, blink: 0, speed: 0, runT: 0, lookT: 0, lookTo: 0, dynT: 0, dynTgt: null, kind: null, kMin: 0, lockExpr: null };
    this._lookOn = false;
    for (let i = 0; i < POSE_KEYS.length; i++) this._last[i] = this.pose[POSE_KEYS[i]];
    this.apply();
  }
  apply() {
    const p = this.pose, o = this.ov;
    this.pelvis.position.set(o.hx, this.hipH + p.rootY, p.rootZ);
    this.body.rotation.x = p.pitch;
    this.body.position.y = o.hop;
    this.spine.rotation.set(p.lean + o.lean, p.twist + o.twist, p.side + o.side);
    this.headG.rotation.x = p.head + o.head;
    if (this._lookOn || o.look || o.tilt) { this.headG.rotation.y = o.look; this.headG.rotation.z = o.tilt; this._lookOn = !!(o.look || o.tilt); }
    const hz = -o.hx / 0.87;
    this.lL.hp.rotation.set(-p.thL, 0, p.abL + hz); this.lR.hp.rotation.set(-p.thR, 0, -p.abR + hz);
    this.lL.kn.rotation.x = p.knL; this.lR.kn.rotation.x = p.knR;
    this.lL.an.rotation.set(p.anL - p.knL + p.thL, 0, -hz); this.lR.an.rotation.set(p.anR - p.knR + p.thR, 0, -hz);  // keep foot roughly level
    this.aL.sh.rotation.set(-p.shL, p.twL, p.saL); this.aR.sh.rotation.set(-p.shR, -p.twR, -p.saR);
    this.aL.el.rotation.x = -p.elL; this.aR.el.rotation.x = -p.elR;
    this.aL.wr.rotation.x = p.wrL; this.aR.wr.rotation.x = p.wrR;
    const b = o.br; this.rib.scale.set(1 + b * 0.45, 1 + b * 0.12, 1 + b); this.chest.position.y = 0.47 + b * 0.35;
    if (this.tail) this.tail.rotation.set(0.32 + o.hairX, 0, o.hairZ);
    if (this.hairStyle === 'afro' || this.hairStyle === 'top') { const q = Math.max(-0.08, Math.min(0.08, o.hairX * 0.25)); this.hairG.scale.set(1 + q * 0.4, 1 - q, 1 + q * 0.4); }
  }
  /* critically damped spring of the pose toward target (k ~ old lerp rate, per second) */
  _spring(T, dt, k) {
    const p = this.pose, v = this._v, last = this._last;
    if (!(dt > 0)) return;
    const w = Math.max(0.5, 2 * Math.max(k, this.sec.kMin)), x = w * dt;
    if (x > 9) { for (let i = 0; i < POSE_KEYS.length; i++) { const kk = POSE_KEYS[i]; p[kk] = T[kk]; v[i] = 0; last[i] = p[kk]; } return; }
    const e = Math.exp(-x);
    for (let i = 0; i < POSE_KEYS.length; i++) {
      const kk = POSE_KEYS[i]; let cur = p[kk];
      if (cur !== last[i]) v[i] = 0;                     // someone edited the pose directly: restart from rest
      const y = cur - T[kk], vv = v[i], tmp = (vv + w * y) * dt;
      cur = T[kk] + (y + tmp) * e; v[i] = (vv - w * tmp) * e;
      p[kk] = cur; last[i] = cur;
    }
  }
  /* blend current pose toward target with rate k (per second) */
  blendTo(target, dt, k = 10) {
    let T = target;
    if (window.Anim && Anim.dyn) T = Anim.dyn(this, target, dt) || target;
    this._spring(T, dt, k);
    this._tick(dt);
    this.apply();
  }
  setPose(p) {
    copyPose(p, this.pose);
    for (let i = 0; i < POSE_KEYS.length; i++) { this._v[i] = 0; this._last[i] = this.pose[POSE_KEYS[i]]; }
    this.apply();
  }
  /* running: speed in m/s; advances internal phase */
  run(dt, v, accel = 0, k = 14) {
    const rate = v / (1.6 + 0.29 * v);
    this.phase = (this.phase + rate * dt) % 1;
    const inten = Math.min(1, v / 10);
    this.sec.speed = v; this.sec.runT = 0.3;
    runPose(this.phase, inten, accel, this.tp);
    this.blendTo(this.tp, dt, k);
  }
  /* secondary motion: breathing, idle weight shift, hair bounce, blinks */
  _tick(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.1);
    const S = this.sec, o = this.ov; S.t += dt;
    const running = S.runT > 0; S.runT -= dt;
    if (!running) S.speed *= Math.exp(-4 * dt);
    S.exert = running ? Math.min(1, S.exert + dt * Math.min(1, S.speed / 10) * 0.12) : Math.max(0, S.exert - dt * 0.035);
    // breathing (faster and deeper after exertion)
    const br = (0.007 + 0.016 * S.exert) * Math.sin(S.t * (1.7 + 2.6 * S.exert));
    o.br += (br - o.br) * Math.min(1, dt * 12);
    // idle weight shift + glances (only when Anim.dyn flagged an idle target)
    const iw = S.idleW;
    o.hx = iw * 0.016 * Math.sin(S.t * 0.55 + this.seed * 6);
    o.side = iw * -0.022 * Math.sin(S.t * 0.55 + this.seed * 6);
    o.lean = iw * (0.02 * S.exert + 0.012 * Math.sin(S.t * 0.8)) + S.exert * 0.04 * (running ? 0 : 1) * Math.max(0, Math.sin(S.t * (1.7 + 2.6 * S.exert)));
    S.lookT -= dt; if (S.lookT < 0) { S.lookT = 1.5 + Math.random() * 3.5; S.lookTo = (Math.random() - 0.5) * 0.9; }
    const lookTgt = iw * S.lookTo + (S.lookAdd || 0);
    o.look += (lookTgt - o.look) * Math.min(1, dt * (S.lookAdd ? 10 : 3));
    o.tilt += (iw * 0.06 * Math.sin(S.t * 0.4) - o.tilt) * Math.min(1, dt * 3);
    if (Math.abs(o.look) < 1e-4 && !lookTgt) o.look = 0;
    if (Math.abs(o.tilt) < 1e-4 && iw === 0) o.tilt = 0;
    // hair bounce: spring driven by vertical acceleration of the head + speed drag
    const y = this.g.position.y + o.hop + this.pose.rootY;
    if (S.yP === null) S.yP = y;
    const vy = (y - S.yP) / dt; let ay = (vy - S.vyP) / dt; S.yP = y; S.vyP = vy;
    ay = Math.max(-60, Math.min(60, ay));
    const drag = Math.min(1, S.speed / 9) * 0.9;
    const W = 13, Z = 0.32;
    S.hv += (-W * W * (S.hx - drag) - 2 * Z * W * S.hv + ay * 0.9) * dt; S.hx += S.hv * dt;
    S.hx = Math.max(-0.9, Math.min(1.6, S.hx));
    const tw = this.pose.twist + this.pose.side;
    S.hzv += (-W * W * (S.hz + tw * 0.8) - 2 * Z * W * S.hzv) * dt; S.hz += S.hzv * dt;
    o.hairX = S.hx; o.hairZ = S.hz;
    // blinking
    S.blinkT -= dt;
    if (S.blinkT < 0) { S.blink = 0.13; S.blinkT = 2.2 + Math.random() * 3.5; }
    if (S.blink > 0) S.blink -= dt;
    const want = S.lockExpr || (S.blink > 0 && this.expr !== 'h' ? 'b' : (this._exprWant || 'n'));
    this.setExpression(want, true);
    // hop decays if nobody drives it
    if (!S.hopDriven) o.hop *= Math.exp(-10 * dt); if (o.hop < 1e-4) o.hop = 0;
    S.hopDriven = false;
  }
  /* 'n' neutral, 'h' happy, 's' sad, 'e' effort, 'b' blink. lock=true from internal tick */
  setExpression(e, internal) {
    if (!internal) { this.sec.lockExpr = e || null; if (!e) return; }
    const cur = this._shownExpr; if (cur === e) return;
    this._shownExpr = e; this.expr = e === 'b' ? this.expr : e;
    this.faceM.material = AthTex.face(this.faceStyle, this.browCol, e);
  }
  /* advance secondary motion only (for athletes not being posed this frame) */
  update(dt) { this._tick(dt); this.apply(); }
  /* stop all spring motion (e.g. after teleporting an athlete) */
  resetMotion() { this._v.fill(0); this.ov.hop = 0; this.sec.hx = this.sec.hv = 0; this.sec.yP = null; }
  /* vertical hop offset of the whole body (celebrations); does not move g */
  hop(h) { this.ov.hop = Math.max(0, h); this.sec.hopDriven = true; }
  /* --- convenience wrappers around Anim.* (all optional) --- */
  celebrate(dt, kind) { this.sec.force = kind || null; this.blendTo(POSES.cheer, dt, 8); }
  dejected(dt, kind) { this.sec.force = kind || null; this.blendTo(POSES.sad, dt, 5); }
  idle(dt) { this.blendTo(POSES.ready, dt, 4); }
  wave(dt) { this.celebrate(dt, 'wave'); }
  crouch(dt, u) { this.blendTo(Anim.crouchPose(u, this._dp), dt, 8); }
  jumpPhase(dt, phase, u) { this.blendTo(Anim.jumpPose(phase, u, this._dp, this.sec.t), dt, 12); }
  throwPhase(dt, kind, u) { this.blendTo(Anim.throwPose(kind, u, this._dp, this.sec.t), dt, 14); }
  liftPhase(dt, phase, u) { this.blendTo(Anim.liftPose(phase, u, this._dp), dt, 10); }
  /* world position of a hand */
  handPos(side, out) { const w = side ? this.aL.wr : this.aR.wr; w.updateWorldMatrix(true, false); return out.setFromMatrixPosition(w.matrixWorld); }
  /* face direction +x etc */
  face(angle) { this.g.rotation.y = angle; }
  setKit(hex) { this.mats.kit.color.setHex(hex); }
  dispose(scene) {
    scene.remove(this.g);
    if (this.bibTex) this.bibTex.dispose();
    this.bib.material.dispose();
    for (const k in this.mats) this.mats[k].dispose();
  }
}

/* ============================================================
   EQUIPMENT (shared geometry + materials, refined models).
   Frames match the original builders exactly so events need no changes.
   ============================================================ */
var Equip = (() => {
  const C = {};
  const once = (k, f) => C[k] || (C[k] = f());
  const std = o => new THREE.MeshStandardMaterial(o);
  const V2 = (a) => a.map(p => new THREE.Vector2(p[0], p[1]));
  const lathe = (pts, seg = 24) => new THREE.LatheGeometry(V2(pts), seg);
  const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; return m; };
  const steel = () => once('steel', () => std({ color: 0xdfe2e6, metalness: 0.8, roughness: 0.24 }));
  const dark = () => once('dark', () => std({ color: 0x1b1d21, metalness: 0.3, roughness: 0.45 }));
  /* ---- javelin: tapered shaft along x, steel head at +x, cord grip at x 0..0.2 ---- */
  function javelin() {
    const G = once('jav', () => {
      const rz = g => g.rotateZ(-Math.PI / 2);
      const shaft = rz(lathe([[0, -1.3], [0.006, -1.29], [0.011, -1.2], [0.0155, -0.85], [0.0185, -0.3], [0.0195, 0.1], [0.0185, 0.5], [0.0158, 0.9], [0.0135, 1.2], [0.0128, 1.27]], 14));
      const head = rz(lathe([[0, 1.255], [0.0132, 1.26], [0.0138, 1.31], [0.0118, 1.39], [0.006, 1.5], [0, 1.585]], 14));
      const grip = rz(lathe([[0.0196, -0.005], [0.0232, 0.006], [0.0236, 0.1], [0.0232, 0.194], [0.0196, 0.205]], 14));
      const bands = AthShape.merge([-0.62, -0.55, 0.42].map(x => rz(lathe([[0.0198, x - 0.025], [0.0202, x - 0.02], [0.0202, x + 0.02], [0.0198, x + 0.025]], 14))));
      const cord = AthTex.cv(64, 32, (g, w, h) => { g.fillStyle = '#16337a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#3d6be0'; g.lineWidth = 3; for (let i = -8; i < 16; i++) { g.beginPath(); g.moveTo(i * 6, 0); g.lineTo(i * 6 + 14, h); g.stroke(); } });
      cord.wrapS = cord.wrapT = THREE.RepeatWrapping; cord.repeat.set(2, 6);
      return { shaft, head, grip, bands, mShaft: std({ color: 0xf2f0ea, metalness: 0.55, roughness: 0.28 }), mGrip: std({ map: cord, roughness: 0.9 }), mBand: std({ color: 0xff8a1a, metalness: 0.3, roughness: 0.35 }) };
    });
    const g = new THREE.Group();
    g.add(mesh(G.shaft, G.mShaft)); g.add(mesh(G.head, steel())); g.add(mesh(G.grip, G.mGrip, false)); g.add(mesh(G.bands, G.mBand, false));
    return g;
  }
  /* ---- barbell along x; plates from the centre outwards; userData.kg ---- */
  const PLATES = [[25, 0xd42a2a, 0.225, 0.054], [20, 0x2457c5, 0.225, 0.046], [15, 0xe7c21b, 0.2, 0.038], [10, 0x22a045, 0.18, 0.032], [5, 0xf2f2f2, 0.12, 0.026], [2.5, 0x222222, 0.1, 0.02], [1.25, 0x999999, 0.08, 0.015]];
  function plateGeo(R, t) {
    return once('pl' + R + '_' + t, () => {
      const h = t / 2, lip = Math.min(0.012, R * 0.08), body = R > 0.15;
      const pts = body
        ? [[0.026, -h * 0.98], [0.07, -h * 0.98], [0.075, -h * 0.72], [R - 0.03, -h * 0.72], [R - 0.012, -h], [R - lip * 0.3, -h], [R, -h + lip * 0.4], [R, h - lip * 0.4], [R - lip * 0.3, h], [R - 0.012, h], [R - 0.03, h * 0.72], [0.075, h * 0.72], [0.07, h * 0.98], [0.026, h * 0.98]]
        : [[0.026, -h], [R - 0.006, -h], [R, -h + 0.004], [R, h - 0.004], [R - 0.006, h], [0.026, h]];
      pts.push(pts[0]); return lathe(pts, 40).rotateZ(Math.PI / 2);
    });
  }
  function barbell(kg) {
    const g = new THREE.Group();
    const G = once('bar', () => {
      const knurl = AthTex.cv(16, 64, (c, w, h) => { c.fillStyle = '#c9ccd1'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(60,60,60,0.55)'; c.lineWidth = 1; for (let i = -8; i < 24; i++) { c.beginPath(); c.moveTo(0, i * 4); c.lineTo(w, i * 4 + 8); c.stroke(); c.beginPath(); c.moveTo(0, i * 4 + 8); c.lineTo(w, i * 4); c.stroke(); } });
      knurl.wrapS = knurl.wrapT = THREE.RepeatWrapping; knurl.repeat.set(1, 18);
      return {
        bar: new THREE.CylinderGeometry(0.014, 0.014, 1.31, 14, 1, true).rotateZ(Math.PI / 2),
        sleeve: lathe([[0.016, -0.215], [0.025, -0.21], [0.025, 0.2], [0.032, 0.205], [0.032, 0.215], [0.016, 0.215], [0.016, -0.215]], 20).rotateZ(Math.PI / 2),
        collar: lathe([[0.025, -0.022], [0.04, -0.022], [0.044, -0.015], [0.044, 0.015], [0.04, 0.022], [0.025, 0.022], [0.025, -0.022]], 20).rotateZ(Math.PI / 2),
        mBar: std({ map: knurl, metalness: 0.7, roughness: 0.32, color: 0xffffff }),
        mSleeve: std({ color: 0xeef0f2, metalness: 0.82, roughness: 0.16 })
      };
    });
    const bar = mesh(G.bar, G.mBar); g.add(bar);
    [-1, 1].forEach(sg => { const s = mesh(G.sleeve, G.mSleeve); s.position.x = sg * 0.88; if (sg < 0) s.rotation.z = Math.PI; g.add(s); });
    const plates = []; let rem = Math.max(0, (kg - 20) / 2);
    for (const p of PLATES) while (rem >= p[0] - 1e-6 && plates.length < 12) { plates.push(p); rem -= p[0]; }
    [-1, 1].forEach(sg => {
      let x = 0.7;
      plates.forEach(p => {
        const mat = once('pm' + p[1], () => std({ color: p[1], roughness: p[2] > 0.15 ? 0.55 : 0.35, metalness: p[2] > 0.15 ? 0.05 : 0.6 }));
        const m = mesh(plateGeo(p[2], p[3]), mat); m.position.x = sg * (x + p[3] / 2); g.add(m);
        if (p[2] > 0.15) { const hub = mesh(once('hub', () => lathe([[0.026, -0.006], [0.072, -0.006], [0.072, 0.006], [0.026, 0.006], [0.026, -0.006]], 28).rotateZ(Math.PI / 2)), steel(), false); hub.position.x = sg * (x + p[3] / 2); hub.scale.x = p[3] / 0.012 * 1.02; g.add(hub); }
        x += p[3] + 0.002;
      });
      const col = mesh(G.collar, steel()); col.position.x = sg * (x + 0.022); g.add(col);
    });
    g.userData.kg = kg;
    return g;
  }
  /* ---- shot (r 0.065) ---- */
  function shot() {
    const G = once('shot', () => ({ geo: new THREE.SphereGeometry(0.065, 28, 18), mat: std({ color: 0x6a6e76, metalness: 0.62, roughness: 0.34 }) }));
    const g = new THREE.Group(); g.add(mesh(G.geo, G.mat)); return g;
  }
  /* ---- discus: flat in xz (axis y), r 0.11 ---- */
  function discus() {
    const G = once('disc', () => {
      const pts = [[0, -0.0225], [0.024, -0.0225], [0.032, -0.0205], [0.06, -0.0145], [0.09, -0.0078], [0.103, -0.0048], [0.108, 0], [0.103, 0.0048], [0.09, 0.0078], [0.06, 0.0145], [0.032, 0.0205], [0.024, 0.0225], [0, 0.0225]];
      return {
        body: lathe(pts, 36), rim: new THREE.TorusGeometry(0.106, 0.0052, 8, 40).rotateX(Math.PI / 2),
        cap: new THREE.CylinderGeometry(0.025, 0.025, 0.047, 24),
        mBody: std({ color: 0x1d3f8f, metalness: 0.25, roughness: 0.32 })
      };
    });
    const g = new THREE.Group(); g.add(mesh(G.body, G.mBody)); g.add(mesh(G.rim, steel(), false)); g.add(mesh(G.cap, steel(), false)); return g;
  }
  /* ---- hammer: ball at origin, wire along +z, handle at z 1.2 ---- */
  function hammer() {
    const G = once('ham', () => ({
      ball: new THREE.SphereGeometry(0.06, 24, 16), swivel: new THREE.CylinderGeometry(0.009, 0.013, 0.03, 10).rotateX(Math.PI / 2),
      wire: new THREE.CylinderGeometry(0.0028, 0.0028, 1.1, 5).rotateX(Math.PI / 2),
      loop: new THREE.TorusGeometry(0.045, 0.0065, 8, 22).rotateY(Math.PI / 2),
      grip: new THREE.CylinderGeometry(0.011, 0.011, 0.085, 10),
      mBall: std({ color: 0x737780, metalness: 0.62, roughness: 0.3 }), mGrip: std({ color: 0x18191c, roughness: 0.8 })
    }));
    const g = new THREE.Group();
    g.add(mesh(G.ball, G.mBall));
    const sw = mesh(G.swivel, steel(), false); sw.position.z = 0.07; g.add(sw);
    const w = mesh(G.wire, steel(), false); w.position.z = 0.635; g.add(w);
    const l = mesh(G.loop, G.mGrip, false); l.position.z = 1.225; g.add(l);
    const gr = mesh(G.grip, G.mGrip, false); gr.position.z = 1.265; g.add(gr);
    return g;
  }
  /* ---- pole: base at origin, along +y, length 4.6 ---- */
  function pole() {
    const G = once('pole', () => ({
      body: lathe([[0, 0], [0.019, 0.004], [0.021, 0.05], [0.0205, 1.5], [0.019, 3.2], [0.0172, 4.55], [0.012, 4.6], [0, 4.602]], 12),
      tape: lathe([[0.019, 3.35], [0.0205, 3.36], [0.0198, 4.3], [0.0185, 4.31]], 12),
      bands: AthShape.merge([0.25, 0.32, 4.45].map(y => lathe([[0.0205, y - 0.02], [0.022, y - 0.015], [0.022, y + 0.015], [0.0205, y + 0.02]], 12))),
      mBody: std({ color: 0x1fa3d8, metalness: 0.35, roughness: 0.25 }), mTape: std({ color: 0x15161a, roughness: 0.9 }), mBand: std({ color: 0xf7f7f7, roughness: 0.4 })
    }));
    const g = new THREE.Group(); g.add(mesh(G.body, G.mBody)); g.add(mesh(G.tape, G.mTape, false)); g.add(mesh(G.bands, G.mBand, false)); return g;
  }
  /* ---- recurve bow, held at the grip (origin). Limbs along local +/-x, string on the +y side
     (towards the archer when attached to the left wrist in the draw pose) ---- */
  function bow() {
    const G = once('bow', () => {
      const lim = [];
      const tube = (pts, r0, r1, seg = 8) => {
        const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], 0)));
        const geo = new THREE.TubeGeometry(curve, 24, 1, seg, false);
        // taper radius along the tube
        const P = geo.attributes.position, n = P.count, ring = seg + 1;
        for (let i = 0; i < n; i++) {
          const s = Math.floor(i / ring) / 24, c = curve.getPointAt(Math.min(1, s)), r = r0 + (r1 - r0) * s;
          P.setXYZ(i, c.x + (P.getX(i) - c.x) * r, c.y + (P.getY(i) - c.y) * r, (P.getZ(i) - c.z) * r);
        }
        geo.computeVertexNormals(); return geo;
      };
      const limb = sg => tube([[sg * 0.2, 0.0], [sg * 0.34, 0.05], [sg * 0.5, 0.125], [sg * 0.6, 0.165], [sg * 0.665, 0.15]], 0.017, 0.006);
      const riser = tube([[-0.22, 0.0], [-0.12, -0.03], [0, -0.035], [0.12, -0.03], [0.22, 0.0]], 0.019, 0.019, 10);
      const tipX = 0.66, tipY = 0.152;
      const string = new THREE.CylinderGeometry(0.0016, 0.0016, tipX * 2, 4).rotateZ(Math.PI / 2).translate(0, tipY, 0);
      const sight = AthShape.merge([new THREE.BoxGeometry(0.008, 0.13, 0.008).translate(0.12, -0.1, 0), new THREE.SphereGeometry(0.009, 8, 6).translate(0.12, -0.165, 0), new THREE.CylinderGeometry(0.006, 0.006, 0.4, 8).translate(-0.06, -0.24, 0)]);
      return { limbs: AthShape.merge([limb(1), limb(-1)]), riser, string, sight,
        mLimb: std({ color: 0x1c2330, metalness: 0.4, roughness: 0.35 }), mRiser: std({ color: 0x8a1c1c, metalness: 0.6, roughness: 0.3 }), mStr: std({ color: 0xf2f2f2, roughness: 0.6 }) };
    });
    const g = new THREE.Group();
    g.add(mesh(G.limbs, G.mLimb)); g.add(mesh(G.riser, G.mRiser)); g.add(mesh(G.string, G.mStr, false)); g.add(mesh(G.sight, dark(), false));
    return g;
  }
  /* ---- arrow along x, tip at +x ---- */
  function arrow() {
    const G = once('arrow', () => ({
      shaft: new THREE.CylinderGeometry(0.0042, 0.0042, 0.72, 6).rotateZ(Math.PI / 2),
      tip: new THREE.ConeGeometry(0.006, 0.04, 8).rotateZ(-Math.PI / 2).translate(0.38, 0, 0),
      nock: new THREE.CylinderGeometry(0.005, 0.0045, 0.02, 6).rotateZ(Math.PI / 2).translate(-0.365, 0, 0),
      vane: (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.085, 0); s.quadraticCurveTo(0.03, 0.03, 0, 0.022); s.lineTo(0, 0); return new THREE.ShapeGeometry(s).translate(-0.345, 0.003, 0); })(),
      mShaft: std({ color: 0x23262b, metalness: 0.5, roughness: 0.35 }), mV1: std({ color: 0xe23b3b, side: THREE.DoubleSide, roughness: 0.6 }), mV2: std({ color: 0xf5f5f5, side: THREE.DoubleSide, roughness: 0.6 })
    }));
    const g = new THREE.Group();
    g.add(mesh(G.shaft, G.mShaft, false)); g.add(mesh(G.tip, steel(), false)); g.add(mesh(G.nock, G.mV1, false));
    [0, 1, 2].forEach(i => { const v = mesh(G.vane, i ? G.mV2 : G.mV1, false); v.rotation.x = i * Math.PI * 2 / 3; g.add(v); });
    return g;
  }
  /* ---- over-under shotgun: barrels along +z, stock toward -z ---- */
  function gun() {
    const G = once('gun', () => {
      const sh = new THREE.Shape(); // stock profile in (z, y) -> extruded in x
      sh.moveTo(0, 0.01); sh.lineTo(-0.05, 0.0); sh.quadraticCurveTo(-0.1, -0.035, -0.16, -0.04); sh.lineTo(-0.36, -0.075); sh.lineTo(-0.37, -0.0); sh.lineTo(-0.36, 0.03); sh.quadraticCurveTo(-0.2, 0.025, -0.08, 0.03); sh.lineTo(0, 0.03); sh.lineTo(0, 0.01);
      const stock = new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2 });
      stock.translate(0, 0, -0.02); stock.rotateY(-Math.PI / 2);
      return {
        stock, barrels: AthShape.merge([new THREE.CylinderGeometry(0.0115, 0.0115, 0.72, 12).rotateX(Math.PI / 2).translate(0, 0.0, 0.42), new THREE.CylinderGeometry(0.0115, 0.0115, 0.72, 12).rotateX(Math.PI / 2).translate(0, 0.024, 0.42)]),
        rib: new THREE.BoxGeometry(0.008, 0.004, 0.7).translate(0, 0.038, 0.42),
        receiver: new THREE.BoxGeometry(0.038, 0.06, 0.1).translate(0, 0.012, 0.02),
        fore: new THREE.CylinderGeometry(0.02, 0.018, 0.2, 10).rotateX(Math.PI / 2).scale(1, 0.9, 1).translate(0, -0.012, 0.2),
        mWood: std({ color: 0x6b3a1c, roughness: 0.45, metalness: 0.05 }), mBlue: std({ color: 0x24272c, metalness: 0.85, roughness: 0.28 }), mRec: std({ color: 0xb8bcc2, metalness: 0.95, roughness: 0.25 })
      };
    });
    const g = new THREE.Group();
    g.add(mesh(G.barrels, G.mBlue)); g.add(mesh(G.rib, G.mBlue, false)); g.add(mesh(G.receiver, G.mRec)); g.add(mesh(G.stock, G.mWood)); g.add(mesh(G.fore, G.mWood, false));
    return g;
  }
  return { javelin, barbell, shot, discus, hammer, pole, bow, arrow, gun };
})();

/* original builder names (public API, used by events.js) */
function makeBarbell(kg) { return Equip.barbell(kg); }
function makeJavelin() { return Equip.javelin(); }

/* Equipment builders defined in events2/3.js are upgraded at load time ONLY if they are still the
   original simple versions (so we never clobber another agent's improved builder). Set
   Equip.noOverride = true before load to disable. */
addEventListener('load', () => {
  if (Equip.noOverride) return;
  const swap = (name, sig, fn) => { try { const f = window[name]; if (typeof f === 'function' && f.toString().indexOf(sig) >= 0) window[name] = fn; } catch (e) { } };
  swap('makeShot', 'SphereGeometry(0.065, 16, 12)', Equip.shot);
  swap('makeDiscus', 'CylinderGeometry(0.11, 0.11, 0.045, 24)', Equip.discus);
  swap('makeHammer', 'TorusGeometry(0.05, 0.01, 4, 12)', Equip.hammer);
  swap('makePole', 'CylinderGeometry(0.022, 0.018, 4.6, 6)', Equip.pole);
  swap('makeArrow', 'CylinderGeometry(0.005, 0.005, 0.75, 5)', Equip.arrow);
  swap('makeGun', 'CylinderGeometry(0.014, 0.014, 0.75, 6)', Equip.gun);
  swap('makeBow', 'TorusGeometry(0.62, 0.014, 6, 24, Math.PI * 0.62)', Equip.bow);
});
