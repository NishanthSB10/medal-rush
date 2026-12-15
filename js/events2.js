'use strict';
/* ============================================================
   MORE EVENTS: triple jump, shot put, discus, hammer, high jump,
   pole vault, archery. Same rules as events.js: the owner of an
   athlete simulates it and broadcasts the decisive moments; the host
   decides whose turn it is.
   ============================================================ */

/* ---------- extra poses ---------- */
Object.assign(POSES, {
  tjHop: mkPose({ lean: 0.15, thL: 1.25, knL: 1.3, thR: -0.45, knR: 0.9, shL: 1.3, shR: -0.5, saL: 0.2, saR: 0.2, elL: 0.6, elR: 0.4 }),
  tjStep: mkPose({ rootY: -0.12, lean: 0.25, thL: 0.5, knL: 0.7, thR: 0.1, knR: 0.3, shL: 0.6, shR: 0.6, elL: 0.8, elR: 0.8 }),
  shotHold: mkPose({ shR: 1.2, saR: 1.2, elR: 2.5, shL: 0.6, saL: 0.5, elL: 0.4 }),
  shotCrouch: mkPose({ rootY: -0.3, lean: 0.75, head: -0.2, thL: 1.0, knL: 1.4, thR: 0.55, knR: 1.15, anL: -0.2, anR: -0.2, shR: 1.2, saR: 1.2, elR: 2.5, shL: 1.3, saL: 0.3, elL: 0.3 }),
  shotPut: mkPose({ lean: 0.15, twist: 0.5, head: 0.2, shR: 2.5, saR: 0.3, elR: 0.05, shL: 0.1, saL: 0.9, elL: 0.6, thL: 0.25, thR: -0.5, knR: 0.4 }),
  discSpin: mkPose({ rootY: -0.18, lean: 0.25, twist: -0.4, thL: 0.5, knL: 0.7, thR: 0.4, knR: 0.6, shL: 0.3, saL: 1.35, shR: 0.1, saR: 1.45, elL: 0.4, elR: 0.05 }),
  discThrow: mkPose({ lean: 0.2, twist: 0.6, shR: 1.4, saR: 1.2, elR: 0.05, shL: 0.2, saL: 0.9, elL: 0.6, thL: 0.3, thR: -0.4, knR: 0.4 }),
  hamSpin: mkPose({ rootY: -0.22, lean: 0.12, head: 0.1, thL: 0.55, knL: 0.75, thR: 0.55, knR: 0.75, shL: 1.25, shR: 1.25, saL: 0.12, saR: 0.12, elL: 0.05, elR: 0.05 }),
  hamThrow: mkPose({ lean: -0.35, head: 0.4, shL: 2.7, shR: 2.7, saL: 0.15, saR: 0.15, elL: 0, elR: 0, thL: 0.2, thR: 0.2 }),
  hjArch: mkPose({ lean: -0.55, head: -0.5, thL: 0.7, knL: 1.5, thR: 0.7, knR: 1.5, shL: 0.3, shR: 0.3, saL: 0.7, saR: 0.7, elL: 0.2, elR: 0.2 }),
  hjTuck: mkPose({ lean: 0.3, head: 0.4, thL: 1.5, knL: 0.3, thR: 1.5, knR: 0.3, shL: 0.6, shR: 0.6, saL: 0.4, saR: 0.4 }),
  pvCarry: mkPose({ shL: 0.5, saL: 0.2, elL: 1.3, shR: 0.3, saR: 0.2, elR: 1.5 }),
  pvSwing: mkPose({ head: -0.2, shL: 3.05, shR: 3.05, saL: 0.1, saR: 0.1, elL: 0, elR: 0, thL: 1.4, thR: 1.4, knL: 1.2, knR: 1.2 }),
  pvOver: mkPose({ lean: 0.5, head: 0.3, shL: 2.6, shR: 2.6, saL: 0.5, saR: 0.5, elL: 0.1, elR: 0.1, thL: 0.9, thR: 0.9, knL: 0.2, knR: 0.2 }),
  lieBack: mkPose({ lean: -0.1, thL: 0.9, knL: 1.4, thR: 0.9, knR: 1.4, shL: 0.4, shR: 0.4, saL: 0.6, saR: 0.6 }),
  bowRest: mkPose({ shL: 0.3, saL: 0.35, elL: 0.2, shR: 0.1, elR: 0.3 }),
  bowDraw: mkPose({ twist: 0.2, head: 0.05, saL: 1.5, shL: 0.05, elL: 0.0, shR: 0.15, saR: 1.45, elR: 2.6 })
});

/* ---------- sites ---------- */
const SITES2 = {
  thr: { x: -70, z: 14 },                       // throwing circle, throws go +x
  hj: { bar: 62, z: -18, start: 46 },           // high jump
  pv: { box: 64, z: 18, start: 24 },            // pole vault
  ar: { x: -22, z: -8, tx: 48 }                 // archery: shooting line and target
};
const TJ_BOARD = SITES.lj.board - 11;

(() => {
  const S = World.scene, ctex = World.ctex;
  const run = new THREE.MeshStandardMaterial({ color: 0xa6402c, roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.7 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.7, roughness: 0.35 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x1f4fa8, roughness: 0.8 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true; S.add(m); return m; };
  // triple jump board on the long jump runway
  add(new THREE.BoxGeometry(0.2, 0.02, 1.22), white, TJ_BOARD - 0.1, 0.012, SITES.lj.z);
  // throwing circle + cage + toe board
  const T = SITES2.thr;
  add(new THREE.CylinderGeometry(1.35, 1.35, 0.03, 40), new THREE.MeshStandardMaterial({ color: 0x5b5f66, roughness: 0.6 }), T.x, 0.015, T.z);
  add(new THREE.TorusGeometry(1.35, 0.03, 6, 48).rotateX(Math.PI / 2), white, T.x, 0.03, T.z);
  const toe = add(new THREE.BoxGeometry(0.12, 0.1, 1.2), white, T.x + 1.42, 0.05, T.z);
  toe.geometry.computeBoundingBox();
  const netTex = ctex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(30,30,30,0.9)'; g.lineWidth = 2; for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }, 24, 6);
  const net = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 5.5, 28, 1, true, Math.PI * 0.62, Math.PI * 1.76), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.8 }));
  net.position.set(T.x, 2.75, T.z); S.add(net); World.thrCage = net;
  for (let i = 0; i <= 8; i++) { const a = Math.PI * 0.62 + Math.PI * 1.76 * i / 8; add(new THREE.CylinderGeometry(0.05, 0.05, 5.6, 6), metal, T.x + Math.sin(a) * 3.6, 2.8, T.z + Math.cos(a) * 3.6); }
  [15, 20, 50, 60, 70, 80].forEach(d => {
    const t = ctex(128, 64, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.fillText(d, w / 2, 48); });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), new THREE.MeshStandardMaterial({ map: t, transparent: true })); s.position.set(T.x + 1.4 + d, 0.35, T.z - 3.2); S.add(s);
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 5).rotateX(-Math.PI / 2), white); l.position.set(T.x + 1.4 + d, 0.012, T.z); S.add(l);
  });
  // high jump: apron, mat, standards (bar is built per event)
  const H = SITES2.hj;
  add(new THREE.PlaneGeometry(H.bar - H.start + 2, 6).rotateX(-Math.PI / 2), run, (H.start + H.bar) / 2, 0.009, H.z);
  add(new THREE.BoxGeometry(3.6, 0.65, 5.2), blueMat, H.bar + 2.0, 0.325, H.z);
  [-2.1, 2.1].forEach(o => add(new THREE.CylinderGeometry(0.04, 0.04, 2.7, 8), metal, H.bar, 1.35, H.z + o));
  // pole vault: runway, box, mat, standards
  const P = SITES2.pv;
  add(new THREE.PlaneGeometry(P.box - P.start + 1, 1.4).rotateX(-Math.PI / 2), run, (P.box + P.start) / 2, 0.009, P.z);
  add(new THREE.BoxGeometry(0.9, 0.04, 0.6), metal, P.box - 0.45, 0.0, P.z);
  add(new THREE.BoxGeometry(5.5, 0.8, 6), blueMat, P.box + 3.2, 0.4, P.z);
  [-2.4, 2.4].forEach(o => add(new THREE.CylinderGeometry(0.05, 0.05, 6.6, 8), metal, P.box + 0.4, 3.3, P.z + o));
  // archery: shooting line, target boss on a stand, wind flags
  const A = SITES2.ar;
  add(new THREE.PlaneGeometry(0.08, 8).rotateX(-Math.PI / 2), white, A.x + 0.5, 0.012, A.z);
  const face = ctex(256, 256, (g, w, h) => {
    const cols = ['#f4f4f0', '#f4f4f0', '#111', '#111', '#2b78d8', '#2b78d8', '#e23b3b', '#e23b3b', '#ffd23f', '#ffd23f'];
    g.fillStyle = '#d8cfb8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(w / 2, h / 2, (w / 2) * (1 - i / 10), 0, Math.PI * 2); g.fillStyle = cols[i]; g.fill(); g.strokeStyle = i === 2 || i === 3 ? '#555' : '#222'; g.lineWidth = 1; g.stroke(); }
  });
  const boss = add(new THREE.CylinderGeometry(0.75, 0.75, 0.35, 32).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xcfc29e, roughness: 1 }), A.tx + 0.2, 1.3, A.z);
  const tf = new THREE.Mesh(new THREE.CircleGeometry(0.61, 48), new THREE.MeshStandardMaterial({ map: face, roughness: 0.8 }));
  tf.rotation.y = -Math.PI / 2; tf.position.set(A.tx + 0.02, 1.3, A.z); S.add(tf);
  [-0.5, 0.5].forEach(o => { const l = add(new THREE.BoxGeometry(0.08, 2.0, 0.08), new THREE.MeshStandardMaterial({ color: 0x6b4b2a }), A.tx + 0.45, 0.85, A.z + o); l.rotation.z = 0.25; });
  World.windFlags = [];
  [A.x + 18, A.x + 40, A.tx - 4].forEach(x => {
    add(new THREE.CylinderGeometry(0.03, 0.03, 3, 6), metal, x, 1.5, A.z - 3);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), new THREE.MeshStandardMaterial({ color: 0xffd23f, side: THREE.DoubleSide })); f.position.set(x, 2.75, A.z - 3); S.add(f); World.windFlags.push(f);
  });
})();

/* ---------- implements ---------- */
function makeShot() { const m = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.35 })); m.castShadow = true; const g = new THREE.Group(); g.add(m); return g; }
function makeDiscus() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.045, 24), new THREE.MeshStandardMaterial({ color: 0x2a2f38, metalness: 0.5, roughness: 0.4 })); m.castShadow = true; g.add(m); const r = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.008, 6, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.9, roughness: 0.2 })); g.add(r); return g; }
function makeHammer() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshStandardMaterial({ color: 0x4a4e55, metalness: 0.8, roughness: 0.3 })); b.castShadow = true; g.add(b);
  const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.15, 4).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.8 })); w.position.z = 0.6; g.add(w);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 4, 12), new THREE.MeshStandardMaterial({ color: 0x222222 })); h.position.z = 1.2; g.add(h);
  return g;
}
function makePole() { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 4.6, 6), new THREE.MeshStandardMaterial({ color: 0x1fa3d8, roughness: 0.35, metalness: 0.2 })); c.position.y = 2.3; c.castShadow = true; g.add(c); return g; }
function makeBar(len) { const g = new THREE.Group(); const tex = World.ctex(128, 8, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#111' : '#f2f2f2'; c.fillRect(i * w / 8, 0, w / 8, h); } }); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, emissive: 0x333333 })); m.castShadow = true; g.add(m); return g; }
function makeBow() {
  const g = new THREE.Group();
  const limb = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.014, 6, 24, Math.PI * 0.62), new THREE.MeshStandardMaterial({ color: 0x1c2330, metalness: 0.4, roughness: 0.4 }));
  limb.rotation.z = Math.PI - Math.PI * 0.31; limb.position.x = 0.5; g.add(limb);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), new THREE.MeshStandardMaterial({ color: 0x8a1c1c })); g.add(grip);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1.12, 3), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); str.position.x = -0.06; g.add(str);
  return g;
}
function makeArrow() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.75, 5).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222222 })); g.add(s);
  [0, 1, 2].forEach(i => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.03), new THREE.MeshStandardMaterial({ color: i ? 0xffffff : 0xe23b3b, side: THREE.DoubleSide })); f.position.x = -0.33; f.rotation.x = i * Math.PI / 3; g.add(f); });
  return g;
}

/* ============================================================
   TRIPLE JUMP: run-up and take-off like the long jump, then press
   ACTION as each foot lands (hop -> step -> jump)
   ============================================================ */
const TJF = [0.37, 0.30, 0.33], tjG = q => 0.6 + 0.4 * q;
class TripleJumpEv extends RunupEv {
  constructor(parts, seed, ctx) {
    const L = SITES.lj;
    super(parts, seed, ctx, { key: 'triple', name: 'TRIPLE JUMP', start: L.start, line: TJ_BOARD, z: L.z, vmax: 10.8, optAng: 16, angRate: 45, angMax: 60, k: 0.72, base: 0, overrun: 0.35, camSide: -1, actName: 'JUMP (hold, release) · ACTION on landings', waitX: L.start - 6, waitZ: L.z + 3.5, waitFace: Math.PI / 2 });
  }
  distance(v, ang) { const a = clamp(ang * 45 / this.optAng, 0, 180) * DEG; return Math.max(1.5, 2.05 * this.k * v * v * Math.max(0.12, Math.sin(2 * a)) / 9.81); }
  quickAtt(p) {
    const r = this.rnd, sk = p.skill || 0.6;
    const v = this.vmax * clamp(0.87 + 0.11 * sk + (r() - 0.5) * 0.06, 0.6, 1), ang = this.optAng + (r() - 0.5) * 14 * (1.2 - sk);
    const q = () => clamp(1 - Math.abs(r() - 0.5) * (1.4 - sk), 0, 1), g1 = tjG(q()), g2 = tjG(q());
    const d = this.distance(v, ang) * (TJF[0] + TJF[1] * g1 + TJF[2] * g1 * g2) - (0.05 + r() * 0.45 * (1.2 - sk));
    return r() < 0.12 * (1.25 - sk) ? { val: null, ok: false } : { val: +d.toFixed(2), ok: true };
  }
  onRelease(s) { Audio2.whoosh(); }
  segLen(f, i) { let m = 1; for (let k = 1; k <= i; k++) m *= tjG(f.q[k]); return TJF[i] * f.d * m; }
  segT(f) { return 0.3 + f.L * 0.062; }
  input(p, kind, down, ts) {
    const s = this.st;
    if (s && s.p === p && s.ph === 'air' && kind === 'act' && down) { if (this.ctx.isOwner(p)) this.tjPress(s); return; }
    super.input(p, kind, down, ts);
  }
  tjPress(s, qq) {
    const f = s.fl; if (!f || f.seg == null || f.seg > 1 || f.q[f.seg + 1] != null || f.sentQ === f.seg) return;
    const u = f.st / this.segT(f);
    if (qq == null) { if (u < 0.7) return; qq = clamp(1 - Math.abs(u - 1) / 0.22, 0, 1); }
    f.sentQ = f.seg;
    this.ctx.send({ t: 'ex', k: 'tjq', pid: s.p.id, i: f.seg + 1, q: +qq.toFixed(3) });
  }
  msg2(m) {
    if (m.t === 'ex' && m.k === 'tjq') {
      const s = this.st; if (!s || s.p.id !== m.pid || !s.fl) { this.pendQ = m; return; }
      s.fl.q[m.i] = m.q;
      if (this.ctx.isLocalHuman(s.p)) TV.pop(m.q > 0.8 ? (m.i === 1 ? 'PERFECT HOP!' : 'PERFECT STEP!') : m.q > 0.4 ? 'GOOD' : 'STUTTER', m.q > 0.4 ? 'green small' : 'red small', 800);
      return;
    }
    super.msg2(m);
  }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    if (f.seg == null) { f.seg = 0; f.q = [1, null, null]; f.sx = f.x0; f.st = 0; f.L = this.segLen(f, 0); if (this.pendQ && this.pendQ.pid === s.p.id) { f.q[this.pendQ.i] = this.pendQ.q; this.pendQ = null; } }
    const c = this.card;
    if (f.landed) {
      f.lt += dt; ath.g.position.y = 0;
      ath.blendTo(f.lt > 0.9 ? (f.foul ? POSES.sad : POSES.cheer) : POSES.ljLand, dt, 3);
      World.camTo(V3(f.xe - 1, 2.6, this.z - 6), V3(f.xe - 0.5, 0.4, this.z), 2, 45);
      if (c) { c.meterShow(false); c.status(f.foul ? 'Foul - over the board' : `<b>${f.meas.toFixed(2)} m</b>`); }
      return;
    }
    f.st += dt;
    const i = f.seg, T = this.segT(f), u = f.st / T, uu = Math.min(u, 1);
    const H = [0.5, 0.38, 0.85][i] * clamp(f.v / 10, 0.5, 1.1) * (i === 2 ? 0.6 + 0.4 * Math.sin(clamp(f.ang * 45 / 16, 0, 90) * DEG) : 1);
    const x = f.sx + f.L * uu;
    ath.g.position.set(x, 4 * H * uu * (1 - uu), this.z);
    if (i < 2) ath.blendTo(u >= 0.92 ? POSES.tjStep : POSES.tjHop, dt, 9); else ath.blendTo(u < 0.65 ? POSES.ljAir : POSES.ljLand, dt, u < 0.65 ? 7 : 10);
    World.camTo(V3(x - 2.5, 2.2, this.z - 7.5), V3(x + 2, 0.8, this.z), 4, 45);
    if (i < 2) {
      const owned = this.ctx.isOwner(s.p);
      if (owned && f.q[i + 1] == null && f.sentQ !== i) {
        if (s.p.brain) { if (f.aim == null) f.aim = 1 + (this.rnd() - 0.5) * 0.4 * (1.25 - s.p.skill); if (u >= f.aim) this.tjPress(s); }
        if (u >= 1.22) this.tjPress(s, 0);
      }
      if (!owned && u > 3 && f.q[i + 1] == null) f.q[i + 1] = 0.5;
      if (u >= 1 && !f.thud) { f.thud = true; Audio2.tap(); }
      if (u >= 1 && f.q[i + 1] != null) { f.seg++; f.sx = x; f.st = 0; f.L = this.segLen(f, f.seg); f.aim = null; f.thud = false; }
      if (c) { c.meterShow(true); c.zones((0.9 - 0.7) / 0.52, (1.1 - 0.7) / 0.52, '#2a3242', '#2a3242'); c.needle(clamp((u - 0.7) / 0.52, 0, 1)); c.status(`<b>${i === 0 ? 'HOP' : 'STEP'}</b> - press ${this.ctx.isLocalHuman(s.p) ? this.ctx.keyName(s.p, 'act') : 'ACTION'} as the foot lands`); }
    } else {
      if (c) { c.meterShow(false); c.status('<b>JUMP!</b>'); }
      if (u >= 1) {
        f.landed = true; f.lt = 0; f.xe = x;
        if (!f.foul) f.meas = +(x - this.line).toFixed(2);
        if (x > SITES.lj.pitA - 0.3) { World.puff.burst(x, 0, this.z); Audio2.sand(); }
        this.finishAttempt(s, f.foul ? '🚩 FOUL' : f.meas.toFixed(2) + ' m', !f.foul);
      }
    }
  }
  replayAtt(s) {
    const R = this.rec, a = s.p.ath;
    Replay.play(R, R.marks.rel - 0.6, R.marks.land + 0.25, 0.55, u => ({ p: V3(a.g.position.x - 3 + u * 2, 1.2, this.z - 7.5), l: V3(a.g.position.x + 1, a.g.position.y + 0.8, this.z), fov: 42 }), null);
  }
}

/* ============================================================
   THROWS from the circle: shot put (mash), discus + hammer (spin in
   rhythm), then ACTION when the swinging angle needle is in the green
   ============================================================ */
const THR_PH = ['ready', 'build', 'aim', 'rel', 'air'];
class ThrowEv extends RunupEv {
  constructor(parts, seed, ctx, cfg) {
    const T = SITES2.thr;
    super(parts, seed, ctx, Object.assign({ start: T.x - 1, line: T.x + 1.4, z: T.z, vmax: 1, angRate: 0, angMax: 90, overrun: 99, camSide: -1, waitX: T.x + 3, waitZ: T.z + 5, waitFace: Math.PI / 2, base: 0 }, cfg));
    this.T = T;
    this.imp = cfg.kind === 'shot' ? makeShot() : cfg.kind === 'discus' ? makeDiscus() : makeHammer();
    World.scene.add(this.imp); this.objs.push(this.imp); this.extras.push(this.imp);
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3();
    World.thrCage.visible = cfg.kind !== 'shot';
  }
  dispose() { super.dispose(); World.thrCage.visible = true; }
  distance(Q, ang) { const v = this.v0 + (this.v1s - this.v0) * clamp(Q, 0, 1), a = clamp(ang * 45 / this.optAng, 0, 89) * DEG; return Math.max(1, this.kd * v * v * Math.sin(2 * a) / 9.81 + this.base); }
  quickAtt(p) {
    const r = this.rnd, sk = p.skill || 0.6;
    const Q = clamp((this.kind === 'shot' ? 0.72 + 0.26 * sk : 0.8 + 0.13 * sk) + (r() - 0.5) * 0.08, 0.3, 1), ang = this.optAng + (r() - 0.5) * 26 * (1.2 - sk);
    const foul = r() < 0.1 * (1.25 - sk) || ang < 8 || ang > 72;
    return foul ? { val: null, ok: false } : { val: +this.distance(Q, ang).toFixed(2), ok: true };
  }
  lineup() { super.lineup(); }
  beginAttempt(p, m) {
    this.lineup();
    const T = this.T, s = this.st = { p, ph: 'ready', P: 0, Q: 0, m: 0, a: -Math.PI / 2, bt: 0, at: 0, x: T.x, fl: null };
    rhyReset(s);
    this.rec = new Rec([p.ath], this.extras);
    p.ath.g.position.set(T.x - 0.9, 0, T.z); p.ath.face(this.kind === 'shot' ? -Math.PI / 2 : -Math.PI / 2); p.ath.setPose(POSES.ready);
    this.imp.visible = true; this.imp.rotation.set(0, 0, 0);
    if (p.brain) { p.brain.reset(1.0); p.brain.aimM = clamp(this.optAng / 80 + (this.rnd() - 0.5) * 0.3 * (1.2 - p.skill), 0.05, 0.95); }
    World.camTo(V3(T.x + 2.2, 1.9, T.z - 2.2), V3(T.x - 0.6, 1.1, T.z), 2, 50);
  }
  toBuild(s) { s.ph = 'build'; s.bt = 0; }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap') {
      if (s.ph === 'ready') { if (this.tt < 0.6 || Cine.active) return; this.toBuild(s); }
      if (s.ph === 'build') {
        if (this.kind === 'shot') s.P = Math.min(1.15, s.P + 0.075); else rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002));
        if (this.ctx.isLocalHuman(p)) Audio2.tap();
      }
    } else if (kind === 'act' && s.ph === 'aim') this.release(s);
  }
  release(s, late) {
    if (s.ph !== 'aim') return; s.ph = 'rel';
    const ang = s.m * 80, foul = !!late || ang < 8 || ang > 72, d = late ? 2 : this.distance(s.Q, ang);
    this.ctx.send({ t: 'rel', pid: s.p.id, x: this.T.x + 1.4, v: +s.Q.toFixed(3), ang: +ang.toFixed(2), d: +d.toFixed(3), meas: foul ? null : +d.toFixed(2), foul });
  }
  onRelease(s) { Audio2.whoosh(); s.fl.side = (this.rnd() < 0.5 ? -1 : 1); }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), T = this.T;
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned) {
      if (p.brain) {
        if (s.ph === 'ready' && this.tt > 1.0) { this.toBuild(s); p.brain.reset(this.tt); }
        if (s.ph === 'build') for (const tt of p.brain.taps(this.tt, dt)) { if (this.kind === 'shot') s.P = Math.min(1.15, s.P + 0.075 * (1.1 + 0.3 * p.skill)); else rhyTap(s, tt); }
        if (s.ph === 'aim' && s.at > 0.3 && Math.abs(s.m - p.brain.aimM) < 0.03) this.release(s);
      }
      if (s.ph === 'ready' && this.tt > 12) this.toBuild(s);
      if (s.ph === 'build') {
        s.bt += dt;
        if (this.kind === 'shot') { s.P = Math.max(0, s.P - s.P * 0.62 * dt); s.Q = clamp(s.P, 0, 1); }
        else { s.needle = rhyNeedle(s, this.tt); const r = rhySpeed(s, s.needle, 1, dt); if (r.ev) { this.card && this.card.flash(); Audio2.ooh(); } s.Q = clamp(s.v, 0, 1); }
        if (s.bt >= this.buildT) { s.ph = 'aim'; s.at = 0; }
      } else if (s.ph === 'aim') {
        s.at += dt; const per = 1.45 - 0.5 * s.Q, k = (s.at / per) % 2; s.m = k < 1 ? k : 2 - k;
        if (s.at > per * 4) this.release(s, true);
      }
    }
    // animation
    const P = POSES;
    if (s.ph === 'ready') { ath.blendTo(this.kind === 'shot' ? P.shotHold : P.ready, dt, 4); ath.g.rotation.y = -Math.PI / 2; }
    else if (s.ph === 'build' || s.ph === 'aim' || s.ph === 'rel') {
      const u = clamp(s.bt / this.buildT, 0, 1);
      if (this.kind === 'shot') { ath.g.position.x = T.x - 0.9 + 1.1 * u * u; ath.g.rotation.y = -Math.PI / 2; ath.blendTo(P.shotCrouch, dt, 5); if (s.ph !== 'build') ath.g.position.y = Math.sin(this.t * 9) * 0.01; }
      else { s.a += (1.0 + 2.2 * s.Q) * Math.PI * 2 * (this.kind === 'hammer' ? 0.55 : 0.45) * dt; ath.g.rotation.y = s.a; ath.g.position.x = T.x - 0.9 + 0.7 * u; ath.blendTo(this.kind === 'hammer' ? P.hamSpin : P.discSpin, dt, 6); }
    } else this.flight(s, dt);
    this.carry(s);
    // camera before release
    if (s.ph !== 'air') World.camTo(V3(T.x + 2.2, 1.9, T.z - 2.2), V3(T.x - 0.6, 1.1, T.z), 2, 50);
    // HUD
    const c = this.card;
    if (c) {
      c.speed(this.kind === 'shot' ? Math.round(s.Q * 100) + '% power' : (s.Q * 100).toFixed(0) + '% speed');
      if (s.ph === 'ready') { c.meterShow(false); c.bar(null); c.status(this.kind === 'shot' ? 'Tap to start - then <b>MASH</b> for power' : 'Tap to start spinning - tap <b>in rhythm</b>'); }
      else if (s.ph === 'build') {
        if (this.kind === 'shot') { c.meterShow(false); c.bar(s.Q); c.status('<b>POWER!</b> Tap tap tap!'); }
        else { c.bar(null); c.meterShow(true); c.zones(RHY.G0, RHY.G1); c.needle(s.needle || 0); c.status('<b>SPIN!</b> Keep the needle in the green'); }
      } else if (s.ph === 'aim') { c.bar(null); c.meterShow(true); c.zones(this.optAng / 80 - 0.07, this.optAng / 80 + 0.07, '#2a3242', '#2a3242'); c.needle(s.m); c.status(`Angle <b>${(s.m * 80).toFixed(0)}°</b> - ${this.ctx.isLocalHuman(p) ? this.ctx.keyName(p, 'act') : 'ACTION'} near ${this.optAng}°`); }
    }
  }
  carry(s) {
    const ath = s.p.ath, I = this.imp;
    if (s.ph === 'air' && s.fl && s.fl.init) return;
    if (this.kind === 'hammer') {
      if (s.ph === 'ready') { I.position.set(ath.g.position.x - 1.3, 0.06, this.T.z); I.rotation.set(0, Math.PI / 2, 0); return; }
      ath.handPos(true, this.v1); ath.handPos(false, this.v2); this.v1.add(this.v2).multiplyScalar(0.5);
      const a = ath.g.rotation.y, r = 1.75;
      I.position.set(ath.g.position.x + Math.sin(a) * r, 0.25 + 0.95 * (0.5 + 0.5 * Math.sin(a + 1.2)), ath.g.position.z + Math.cos(a) * r);
      I.lookAt(this.v1);
    } else { ath.handPos(false, this.v1); I.position.copy(this.v1); if (this.kind === 'discus') I.rotation.set(0, 0, 0.2); }
  }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath, I = this.imp, T = this.T; if (!f) return;
    if (!f.init) { this.carry(s); f.init = true; f.p0 = I.position.clone(); ath.g.rotation.y = Math.PI / 2; f.t = 0; }
    f.t += dt;
    const relPose = this.kind === 'shot' ? POSES.shotPut : this.kind === 'discus' ? POSES.discThrow : POSES.hamThrow;
    ath.blendTo(f.t < 0.45 ? relPose : (f.landed && f.lt > 0.6 ? (f.foul ? POSES.sad : POSES.cheer) : POSES.ready), dt, f.t < 0.45 ? 12 : 4);
    const dd = f.foul ? Math.min(f.d, 25) : f.d, TT = 0.8 + dd / 30, u = clamp(f.t / TT, 0, 1);
    const H = clamp(dd * Math.tan(clamp(f.ang, 5, 70) * DEG) / 4, 0.4, 28);
    const lx = T.x + 1.4 + dd, lz = T.z + (f.foul ? f.side * dd * 0.55 : 0);
    const x = f.p0.x + (lx - f.p0.x) * u, y = f.p0.y * (1 - u) + 4 * H * u * (1 - u), z = f.p0.z + (lz - f.p0.z) * u;
    if (!f.landed) {
      I.position.set(x, Math.max(0.06, y), z);
      if (this.kind === 'discus') I.rotation.y += dt * 25;
      if (this.kind === 'hammer') I.lookAt(x - 1, y + (u < 0.5 ? -0.3 : 0.3), z);
      if (x > T.x + 7) World.camTo(V3(x - 9, y + 3, T.z - 11), V3(x + 2, y * 0.75, z), 3.5, 46); else World.camTo(V3(T.x - 0.8, 1.9, T.z - 1.4), V3(x + 6, y, z), 4, 50);
      if (u >= 1) {
        f.landed = true; f.lt = 0; I.position.y = 0.06;
        World.puff.burst(x, 0, z, 0x6b5a3a); Audio2.thud();
        if (!f.foul) { const fl = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xffffff })); pole.position.y = 0.6; fl.add(pole); const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), new THREE.MeshStandardMaterial({ color: s.p.color, side: THREE.DoubleSide })); flag.position.set(0.2, 1.05, 0); fl.add(flag); fl.position.set(x, 0, z + 0.5); World.scene.add(fl); this.objs.push(fl); }
        this.finishAttempt(s, f.foul ? '🚩 OUT OF SECTOR' : f.meas.toFixed(2) + ' m', !f.foul);
      }
    } else { f.lt += dt; World.camTo(V3(I.position.x - 3, 2.6, I.position.z - 7), V3(I.position.x, 0.4, I.position.z), 2, 45); }
    if (this.card) { this.card.meterShow(false); this.card.status(f.landed ? (f.foul ? 'Foul - out of the sector' : `<b>${f.meas.toFixed(2)} m</b> (angle ${f.ang.toFixed(0)}°)`) : 'In flight…'); }
  }
  replayAtt(s) {
    const R = this.rec, t0 = R.marks.rel, I = this.imp, T = this.T;
    Replay.play(R, t0 - 1.2, t0 + 1.6, 0.45, u => u < 0.5
      ? { p: V3(T.x + 2.3, 1.3, T.z - 1.9), l: V3(T.x - 0.3, 1.2, T.z), fov: 46 }
      : { p: V3(I.position.x - 5, I.position.y + 1.5, T.z - 5), l: V3(I.position.x + 1, I.position.y, I.position.z), fov: 44 }, null);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || s.ph === 'air') return {}; return { [s.p.id]: [THR_PH.indexOf(s.ph), +s.Q.toFixed(3), +s.m.toFixed(3), +s.bt.toFixed(2), +(s.needle || 0).toFixed(2)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || s.ph === 'air') return; s.ph = THR_PH[a[0]] || s.ph; s.Q = a[1]; s.m = a[2]; s.bt = a[3]; s.needle = a[4]; }
}

/* ============================================================
   HIGH JUMP + POLE VAULT: the bar goes up; 3 tries per height.
   Run in rhythm, press ACTION on the take-off mark.
   ============================================================ */
const HJ_LADDER = [1.90, 2.00, 2.08, 2.15, 2.20, 2.25, 2.30, 2.34, 2.38, 2.42, 2.46, 2.50];
const PV_LADDER = [4.80, 5.10, 5.35, 5.55, 5.70, 5.82, 5.92, 6.00, 6.08, 6.15, 6.22];
const BAR_PH = ['ready', 'run', 'wait', 'air', 'done'];
class BarEv extends TurnEv {
  constructor(parts, seed, ctx, cfg) {
    super(parts, seed, ctx);
    Object.assign(this, cfg); this.actName = 'TAKE OFF';
    this.objs = []; this.extras = []; this.hIdx = 0; this.queue = [];
    parts.forEach(p => { p.fails = 0; p.out = false; p.clr = -1; p.nA = 0; p.tot = 0; p.lastOk = null; });
    this.bar = makeBar(this.pv ? 4.9 : 4.3); World.scene.add(this.bar); this.objs.push(this.bar); this.extras.push(this.bar);
    if (this.pv) { this.pole = makePole(); World.scene.add(this.pole); this.objs.push(this.pole); this.extras.push(this.pole); }
    this.setBar(this.ladder[0]);
    this.v1 = new THREE.Vector3();
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen(this.name, parts.map(p => [p.name, '']), 'The bar goes up - 3 tries per height');
    World.camTo(V3(this.barX - 6, 2.4, this.z - 9), V3(this.barX, 1.5, this.z), 2, 45); World.camSnap();
    this.playIntro({ x: this.barX, z: this.z, a0: -1.6, sub: '3 tries per height · last one standing',
      sweep: { fov: 34, p0: V3(this.barX + 5, 0.8, this.z - 4), p1: V3(this.barX + 3, 1.2, this.z - 3), l0: V3(this.barX, this.bar.position.y, this.z), l1: V3(this.barX - 2, this.bar.position.y, this.z) },
      wide: { fov: 40, p0: V3(this.start - 6, 2.6, this.z - 5), p1: V3(this.start - 4, 2.2, this.z - 4), l0: V3(this.start + 2, 1.0, this.z + 3), l1: V3(this.start + 2, 1.1, this.z + 3) } });
  }
  setBar(h) { this.bar.position.set(this.barX, h, this.z); this.bar.rotation.set(0, 0, 0); this.barFall = null; }
  nextTurn() {
    for (let guard = 0; guard < 40; guard++) {
      if (this.queue.length) return this.queue.shift();
      if (this.hIdx >= this.ladder.length) return null;
      const h = this.ladder[this.hIdx];
      const need = this.parts.filter(p => !p.out && p.clr < this.hIdx && p.clr === this.hIdx - 1);
      if (need.length) { this.queue = need.map(p => ({ pid: p.id, n: p.nA++, kg: h })); continue; }
      const up = this.parts.filter(p => !p.out && p.clr === this.hIdx);
      if (!up.length) return null;
      this.hIdx++;
    }
    return null;
  }
  turnLabel(m) { const p = this.part(m.pid); return m.kg.toFixed(2) + ' m · try ' + ((p && p.fails || 0) + 1) + ' of 3'; }
  sideVal(p) { return (p.best ? p.best.toFixed(2) : '-') + ' ' + '✖'.repeat(p.fails || 0) + (p.out ? ' out' : ''); }
  recordAtt(p, m) {
    const hi = this.ladder.indexOf(m.kg);
    if (m.ok) { p.clr = Math.max(p.clr, hi); p.best = Math.max(p.best || 0, m.kg); p.fails = 0; }
    else { p.fails = (p.fails || 0) + 1; p.tot = (p.tot || 0) + 1; if (p.fails >= 3) p.out = true; }
  }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.best || null, note: p.best ? '' : 'NM', att: (p.tot || 0) + ' miss', tie: -(p.tot || 0) })); }
  delayFor(m) { return m.ok ? 4600 : 2400; }
  botMax(p) { return this.pv ? 5.05 + 0.95 * p.skill : 2.02 + 0.33 * p.skill; }
  quickAtt(p, nx) { const kg = nx.kg, ok = this.botMax(p) + (this.rnd() - 0.5) * (this.pv ? 0.36 : 0.12) >= kg; return { kg, val: ok ? kg : null, ok }; }
  skipText(m) { return m.kg.toFixed(2) + ' m ' + (m.ok ? 'CLEAR' : 'MISS'); }
  clearance(v, q) { const k = Math.pow(clamp(v / this.vmax, 0, 1.05), 1.5) * (0.5 + 0.5 * q); return this.pv ? 4.3 + 1.95 * k : 1.5 + 1.0 * k; }
  lineup() {
    this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.start - 4 + (i % 4) * 1.1, 0, this.z + 3.2 + Math.floor(i / 4) * 1.1); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; p.ath.g.rotation.z = 0; p.ath.pose.pitch = 0; p.ath.apply(); });
  }
  beginAttempt(p, m) {
    this.lineup();
    const s = this.st = { p, kg: m.kg, ph: 'ready', x: this.start, v: 0, fl: null, netX: this.start, netV: 0, netT: 0 };
    rhyReset(s);
    this.setBar(m.kg);
    p.ath.g.position.set(this.start, 0, this.z); p.ath.face(Math.PI / 2); p.ath.setPose(POSES.ready);
    this.rec = new Rec([p.ath], this.extras);
    if (p.brain) { p.brain.reset(1.2); p.brain.tk = this.mark + (this.rnd() - 0.5) * 1.3 * (1.25 - p.skill); }
    World.drawScreen(this.name, this.parts.map(q => [q.name, q.best ? q.best.toFixed(2) + ' m' : '-', q === p ? '#ffd34d' : '#fff']), p.name + ' - ' + m.kg.toFixed(2) + ' m');
  }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap' && (s.ph === 'ready' || s.ph === 'run')) { if (s.ph === 'ready' && (this.tt < 0.6 || Cine.active)) return; s.ph = 'run'; rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002)); if (this.ctx.isLocalHuman(p)) Audio2.tap(); }
    else if (kind === 'act' && s.ph === 'run' && s.x > this.mark - 4) this.takeoff(s);
  }
  takeoff(s, balk) {
    if (s.ph !== 'run') return; s.ph = 'wait';
    const q = balk ? 0 : clamp(1 - Math.abs(s.x - this.mark) / 1.0, 0, 1);
    const H = this.clearance(s.v, q) + (this.rnd() - 0.5) * 0.04, ok = !balk && H >= s.kg;
    this.ctx.send({ t: 'ex', k: 'jump', pid: s.p.id, x: +s.x.toFixed(3), v: +s.v.toFixed(3), q: +q.toFixed(3), H: +H.toFixed(3), ok, balk: balk ? 1 : 0 });
  }
  msg2(m) {
    if (m.t !== 'ex' || m.k !== 'jump') return;
    const s = this.st; if (!s || s.p.id !== m.pid || s.fl) return;
    s.ph = 'air'; s.x = m.x; s.fl = { x0: m.x, v: m.v, q: m.q, H: m.H, ok: m.ok, balk: m.balk, t: 0 }; this.rec.mark('rel');
    if (this.ctx.isLocalHuman(s.p) && !m.balk) TV.pop(m.q > 0.85 ? 'PERFECT TAKE-OFF!' : m.q > 0.5 ? 'GOOD TAKE-OFF' : 'LATE TAKE-OFF', m.q > 0.5 ? 'green small' : 'red small', 1000);
    if (m.balk) TV.pop('RAN THROUGH', 'red', 1400);
    Audio2.whoosh();
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p);
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned && (s.ph === 'ready' || s.ph === 'run')) {
      if (p.brain && this.tt > 1.0) {
        if (s.ph === 'ready') { s.ph = 'run'; p.brain.reset(this.tt); }
        for (const tt of p.brain.taps(this.tt, dt)) rhyTap(s, tt);
        if (s.x >= p.brain.tk) this.takeoff(s);
      }
      if (s.ph === 'run') { s.needle = rhyNeedle(s, this.tt); const r = rhySpeed(s, s.needle, this.vmax, dt); if (r.ev && this.card) { this.card.flash(); Audio2.ooh(); } }
      s.x += s.v * dt;
      if (s.ph === 'run' && s.x > this.mark + 0.9) this.takeoff(s, true);
    } else if (!owned && (s.ph === 'ready' || s.ph === 'run')) {
      const age = Math.min(0.5, performance.now() / 1000 - s.netT);
      s.x += (s.netX + s.netV * age - s.x) * Math.min(1, dt * 8); s.v = s.netV;
    } else if (s.ph === 'wait') s.x += s.v * dt * 0.3;
    // bar falling
    if (this.barFall) { const b = this.barFall; b.v -= 9.8 * dt; this.bar.position.y = Math.max(this.pv ? 0.85 : 0.7, this.bar.position.y + b.v * dt); this.bar.rotation.x += dt * 2; this.bar.position.x += dt * 0.6; }
    // animation
    if (s.ph === 'ready') { ath.blendTo(this.pv ? POSES.pvCarry : POSES.ready, dt, 4); }
    else if (s.ph === 'run' || s.ph === 'wait') {
      ath.g.position.x = s.x; ath.g.position.y = 0;
      ath.run(dt, Math.max(s.v, 0.5), clamp(1 - (s.x - this.start) / 15, 0, 1) * 0.3);
      if (this.pv) { const tp = ath.pose; tp.shL = 0.5; tp.elL = 1.3; tp.shR = 0.3; tp.elR = 1.5; tp.saL = 0.2; tp.saR = 0.2; ath.apply(); }
      const left = this.mark - s.x;
      World.camTo(left > 6 ? V3(s.x - 5, 1.9, this.z - 2.2) : V3(s.x - 4, 2.3, this.z - 6.5), left > 6 ? V3(s.x + 7, 1.2, this.z) : V3(this.barX, this.pv ? 3 : 1.5, this.z), 4, 50);
    } else if (s.ph === 'air' || s.ph === 'done') this.flight(s, dt);
    if (this.pv) this.carryPole(s);
    // HUD
    const c = this.card;
    if (c) {
      c.speed((s.v * 3.6).toFixed(0) + ' km/h');
      if (s.ph === 'ready') { c.meterShow(true); c.zones(RHY.G0, RHY.G1); c.needle(0); c.status(`Bar at <b>${s.kg.toFixed(2)} m</b> - tap to start your run-up`); }
      else if (s.ph === 'run') {
        const left = this.mark - s.x;
        if (left > 3.2) { c.zones(RHY.G0, RHY.G1); c.needle(s.needle || 0); c.status(`${left.toFixed(1)} m to take-off - tap in rhythm`); }
        else { c.zones((3 - 0.4) / 4.2, (3 + 0.4) / 4.2, '#2a3242', '#2a3242'); c.needle(clamp((s.x - (this.mark - 3)) / 4.2, 0, 1)); c.status(`<b>TAKE OFF!</b> Press ${this.ctx.isLocalHuman(p) ? this.ctx.keyName(p, 'act') : 'ACTION'} on the mark`); }
      } else if (s.fl && s.fl.end) { c.meterShow(false); c.status(s.fl.ok ? `<b style="color:#4ce07b">CLEARED ${s.kg.toFixed(2)} m</b>` : '<b style="color:#ff7070">MISS</b>' + (s.fl.balk ? ' - ran through' : ` - reached ${s.fl.H.toFixed(2)} m`)); }
      else if (s.ph === 'air') { c.meterShow(false); c.status(this.pv ? 'Vaulting…' : 'Flying…'); }
    }
  }
  /* body pivots about the feet: hip (1 m up the body) as a function of pitch */
  placeByHip(ath, hx, hy, pitch, facePlusX) { const sx = facePlusX ? 1 : -1; ath.pose.pitch = pitch; ath.apply(); ath.g.position.set(hx - sx * Math.sin(pitch) * 0.97, hy - Math.cos(pitch) * 0.97, this.z); }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    f.t += dt;
    if (f.balk) {
      ath.blendTo(f.t > 0.6 ? POSES.sad : POSES.stand, dt, 4); ath.g.position.x = f.x0 + Math.min(f.t, 0.5) * f.v * 0.4;
      if (!f.end && f.t > 0.8) this.endJump(s);
      World.camTo(V3(f.x0 - 3, 2.3, this.z - 8), V3(this.barX - 1, 1.5, this.z), 3, 48);
      return;
    }
    const top = f.ok ? s.kg + 0.12 : Math.min(f.H, s.kg - 0.02) + 0.1;
    if (!this.pv) {
      const T = 1.05, u = clamp(f.t / T, 0, 1), e = u * u * (3 - 2 * u);
      if (u < 1) {
        ath.g.rotation.y = Math.PI / 2 + Math.PI * clamp(u / 0.35, 0, 1);
        const pitch = -1.7 * clamp((u - 0.08) / 0.5, 0, 1);
        ath.blendTo(u < 0.45 ? POSES.hjArch : POSES.hjTuck, dt, 8);
        const hx = f.x0 + 0.3 + (this.barX + 1.6 - f.x0 - 0.3) * e;
        const hy = u < 0.5 ? 1.0 + (top - 1.0) * Math.sin(u / 0.5 * Math.PI / 2) : top + (0.85 - top) * ((u - 0.5) / 0.5) * ((u - 0.5) / 0.5);
        this.placeByHip(ath, hx, hy, pitch, false);
        if (!f.ok && u > 0.48 && !this.barFall) { this.barFall = { v: 0.5 }; Audio2.hurdle(); }
      } else {
        if (!f.end) this.endJump(s);
        ath.blendTo(f.t > 2.2 ? (f.ok ? POSES.cheer : POSES.sad) : POSES.lieBack, dt, 3);
        if (f.t > 2.2) { ath.pose.pitch = 0; ath.apply(); ath.g.position.set(this.barX + 2.0, 0.65, this.z); ath.g.rotation.y = -Math.PI / 2; }
        else this.placeByHip(ath, this.barX + 1.7, 0.85, -1.62, false);
      }
      World.camTo(V3(this.barX - 4.2, Math.max(1.7, s.kg * 0.85), this.z - 5.2), V3(this.barX + 0.4, s.kg * 0.7, this.z), 3, 50);
    } else {
      const T = 1.9, u = clamp(f.t / T, 0, 1);
      if (!f.plant) { ath.handPos(false, this.v1); f.plant = { hx: this.v1.x, hy: this.v1.y, th0: Math.atan2(this.v1.y, this.box - this.v1.x), L: Math.hypot(this.v1.y, this.box - this.v1.x) }; }
      const pl = f.plant;
      if (u < 0.55) {
        const k = u / 0.55, e = k * k * (3 - 2 * k), th = pl.th0 + (1.5 - pl.th0) * e, L = pl.L * (1 - 0.14 * Math.sin(Math.PI * k));
        const tx = this.box - Math.cos(th) * L, ty = Math.sin(th) * L, pitch = -2.9 * e;
        ath.blendTo(POSES.pvSwing, dt, 8);
        this.placeByHip(ath, tx - Math.sin(pitch) * 1.15, ty - Math.cos(pitch) * 1.15, pitch, true);
        f.hip0 = { x: tx - Math.sin(pitch) * 1.15, y: ty - Math.cos(pitch) * 1.15 }; f.th = th; f.L = L;
      } else if (u < 1) {
        const k = (u - 0.55) / 0.45, h0 = f.hip0;
        const hx = h0.x + (this.barX + 2.2 - h0.x) * k, hy = k < 0.35 ? h0.y + (top - h0.y) * Math.sin(k / 0.35 * Math.PI / 2) : top + (1.0 - top) * Math.pow((k - 0.35) / 0.65, 2);
        ath.blendTo(POSES.pvOver, dt, 6);
        this.placeByHip(ath, hx, hy, -2.9 - 1.6 * k, true);
        if (!f.ok && k > 0.3 && !this.barFall) { this.barFall = { v: 0.5 }; Audio2.hurdle(); }
      } else {
        if (!f.end) this.endJump(s);
        ath.blendTo(f.t > 3.0 ? (f.ok ? POSES.cheer : POSES.sad) : POSES.lieBack, dt, 3);
        if (f.t > 3.0) { ath.pose.pitch = 0; ath.apply(); ath.g.position.set(this.box + 3.2, 0.8, this.z); ath.g.rotation.y = -Math.PI / 2; }
        else this.placeByHip(ath, this.box + 2.6, 1.0, -4.5, true);
      }
      World.camTo(V3(this.barX - 8, Math.max(2.4, s.kg * 0.65), this.z - 9.5), V3(this.barX + 0.5, s.kg * 0.6, this.z), 3, 50);
    }
  }
  carryPole(s) {
    const P = this.pole, ath = s.p.ath;
    let th, tx, ty;
    if (s.fl && s.fl.plant && !s.fl.balk) {
      const f = s.fl; if (f.t / 1.9 < 0.55) { th = f.th; } else { f.thf = (f.thf || f.th) + 0.02; th = Math.min(f.thf, 2.3); }
      P.position.set(this.box, 0, this.z); P.rotation.set(0, 0, Math.PI / 2 - th); return;
    }
    ath.handPos(false, this.v1); th = 0.28;
    tx = this.v1.x + Math.cos(th) * 4.6; ty = Math.max(0.05, this.v1.y - Math.sin(th) * 4.6);
    P.position.set(tx, ty, this.z + 0.15); P.rotation.set(0, 0, Math.PI / 2 - th);
  }
  endJump(s) {
    const f = s.fl; f.end = true; this.rec.mark('land');
    const p = s.p; p.lastOk = f.ok;
    if (f.ok) {
      TV.pop('CLEARED!', 'gold', 1500); World.excite(0.85); Audio2.cheer(1.2);
      const lead = !this.parts.some(q => q !== p && (q.best || 0) >= s.kg);
      if (lead || this.ctx.isLocalHuman(p)) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayJump(s); }, 1300);
    } else { TV.pop(f.balk ? 'NO JUMP' : 'MISS', 'red', 1400); Audio2.ooh(); World.excite(0.35); }
    if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, kg: s.kg, val: f.ok ? s.kg : null, ok: f.ok }); }, 1500);
  }
  replayJump(s) {
    const R = this.rec; if (R.marks.rel == null) return;
    Replay.play(R, R.marks.rel - 0.5, R.marks.land + 0.2, 0.45, u => this.pv
      ? { p: V3(this.barX + 5 - u * 2, 1.0 + u * 2, this.z - 7), l: V3(this.barX, s.kg * 0.7, this.z), fov: 50 }
      : { p: V3(this.barX + 3.5 - u * 1.5, 0.7, this.z - 4.5), l: V3(this.barX, s.kg * 0.8, this.z), fov: 46 }, null);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || !(s.ph === 'run' || s.ph === 'ready')) return {}; return { [s.p.id]: [+s.x.toFixed(2), +s.v.toFixed(2), s.ph === 'run' ? 1 : 0, +(s.needle || 0).toFixed(2)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || !(s.ph === 'run' || s.ph === 'ready')) return; s.netX = a[0]; s.netV = a[1]; s.netT = performance.now() / 1000; if (a[2]) s.ph = 'run'; s.needle = a[3]; }
  dispose() { super.dispose(); }
}
class HighJumpEv extends BarEv {
  constructor(parts, seed, ctx) { const H = SITES2.hj; super(parts, seed, ctx, { key: 'highjump', name: 'HIGH JUMP', pv: false, barX: H.bar, z: H.z, start: H.start, mark: H.bar - 1.0, vmax: 8.2, ladder: HJ_LADDER }); }
}
class PoleVaultEv extends BarEv {
  constructor(parts, seed, ctx) { const P = SITES2.pv; super(parts, seed, ctx, { key: 'polevault', name: 'POLE VAULT', pv: true, barX: P.box + 0.4, box: P.box, z: P.z, start: P.start, mark: P.box - 4.0, vmax: 9.6, ladder: PV_LADDER }); }
}

/* ============================================================
   ARCHERY: 3 arrows each. TAP to draw, ACTION to loose while the
   sight sways; the wind pushes the arrow sideways.
   ============================================================ */
const AR_PH = ['ready', 'draw', 'aim', 'fly', 'done'];
class ArcheryEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.key = 'archery'; this.name = 'ARCHERY'; this.actName = 'LOOSE'; this.A = SITES2.ar;
    this.order = []; for (let n = 0; n < 3; n++) parts.forEach(p => this.order.push({ pid: p.id, n, wind: +((this.rnd() - 0.5) * 7).toFixed(1) }));
    this.objs = []; this.extras = []; this.arrows = [];
    this.bow = makeBow(); this.arrow = makeArrow(); World.scene.add(this.arrow); this.objs.push(this.arrow); this.extras.push(this.arrow); this.arrow.visible = false;
    this.v1 = new THREE.Vector3();
    this.cv = document.createElement('canvas'); this.cv.id = 'aimCv'; this.cv.width = this.cv.height = 240; this.cv.className = 'hidden'; document.body.appendChild(this.cv);
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen('ARCHERY', parts.map(p => [p.name, '']), '70 m · 3 arrows each · mind the wind');
    const A = this.A;
    World.camTo(V3(A.x - 3, 2.0, A.z - 4), V3(A.tx, 1.3, A.z), 2, 40); World.camSnap();
    this.playIntro({ x: (A.x + A.tx) / 2, z: A.z, a0: -1.3, sub: '3 arrows · highest total wins',
      sweep: { fov: 26, p0: V3(A.tx - 6, 1.4, A.z - 2.5), p1: V3(A.tx - 3, 1.3, A.z - 1.4), l0: V3(A.tx, 1.3, A.z), l1: V3(A.tx, 1.3, A.z) },
      wide: { fov: 40, p0: V3(A.x - 3, 2.4, A.z + 6), p1: V3(A.x - 2, 2.1, A.z + 5), l0: V3(A.x + 1, 1.0, A.z + 2), l1: V3(A.x + 1, 1.1, A.z + 2) } });
  }
  nextTurn() { return this.order.shift() || null; }
  turnLabel(m) { return 'Arrow ' + (m.n + 1) + ' of 3 · wind ' + this.windTxt(m.wind); }
  windTxt(w) { return (w < 0 ? '◀ ' : '') + Math.abs(w).toFixed(1) + ' m/s' + (w > 0 ? ' ▶' : ''); }
  sideVal(p) { const a = p.att.filter(v => v != null); return a.length ? a.join(' · ') + ' = ' + a.reduce((x, y) => x + y, 0) : '-'; }
  recordAtt(p, m) { p.best = p.att.reduce((x, y) => x + (y || 0), 0); p.tens = p.att.filter(v => v === 10).length; }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.att.length ? p.best || 0 : null, note: p.att.length ? '' : 'NM', tie: p.tens || 0, att: p.att.map(v => v == null ? 'M' : v).join(' ') })); }
  delayFor() { return 2300; }
  score(ix, iy) { const r = Math.hypot(ix, iy); return r >= 1 ? 0 : Math.max(1, 10 - Math.floor(r * 10)); }
  quickAtt(p, nx) { const sk = p.skill || 0.6, sp = 0.08 + 0.42 * (1.1 - sk); const ix = (this.rnd() - 0.5) * 2 * sp, iy = (this.rnd() - 0.5) * 2 * sp, sc = this.score(ix, iy); return { val: sc, ok: true, ix: +ix.toFixed(3), iy: +iy.toFixed(3) }; }
  skipText(m) { return m.val + ' pts'; }
  lineup() { this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.A.x - 3.5 - (i % 4) * 1.0, 0, this.A.z + 3 + Math.floor(i / 4) * 1.1); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; }); }
  beginAttempt(p, m) {
    this.lineup();
    const A = this.A, r = mulberry(((m.wind + 10) * 1000 + m.n * 7 + p.id.length) | 0);
    const s = this.st = { p, ph: 'ready', ax: 0, ay: 0, at: 0, dt0: 0, wind: m.wind || 0, ph1: r() * 6, ph2: r() * 6, ph3: r() * 6, fl: null };
    p.ath.g.position.set(A.x, 0, A.z); p.ath.face(0); p.ath.setPose(POSES.bowRest);
    if (this.bow.parent) this.bow.parent.remove(this.bow);
    p.ath.aL.wr.add(this.bow); this.bow.position.set(0, -0.06, 0); this.bow.rotation.set(0, 0, 0);
    this.arrow.visible = false;
    this.rec = new Rec([p.ath], this.extras);
    World.windFlags.forEach(f => f.userData.w = s.wind);
    if (p.brain) { p.brain.tol = 0.05 + 0.3 * (1.05 - p.skill); p.brain.wait = 1.0 + this.rnd() * 2; }
    World.camTo(V3(A.x - 2.4, 1.8, A.z + 1.5), V3(A.tx, 1.3, A.z), 2, 30);
  }
  input(p, kind, down) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap' && s.ph === 'ready') { if (this.tt < 0.6 || Cine.active) return; s.ph = 'draw'; s.dt0 = 0; }
    else if (kind === 'act' && s.ph === 'aim') this.loose(s);
  }
  loose(s, auto) {
    if (s.ph !== 'aim') return; s.ph = 'fly';
    const ix = s.ax + s.wind * 0.085, iy = s.ay - 0.03, sc = this.score(ix, iy);
    this.ctx.send({ t: 'ex', k: 'loose', pid: s.p.id, ix: +ix.toFixed(3), iy: +iy.toFixed(3), sc });
  }
  msg2(m) {
    if (m.t !== 'ex' || m.k !== 'loose') return;
    const s = this.st; if (!s || s.p.id !== m.pid || s.fl) return;
    s.ph = 'fly'; s.fl = { ix: m.ix, iy: m.iy, sc: m.sc, t: 0 }; this.rec.mark('rel'); Audio2.whoosh();
  }
  sway(s) {
    const t = s.at, A = 0.32 + 0.05 * Math.sin(t * 0.7) + Math.max(0, t - 4) * 0.14;
    s.ax = A * (Math.sin(1.05 * t + s.ph1) * 0.8 + Math.sin(2.7 * t + s.ph2) * 0.25);
    s.ay = A * 0.75 * (Math.sin(1.37 * t + s.ph3) * 0.85 + Math.sin(3.1 * t + s.ph1) * 0.2);
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    World.windFlags.forEach((f, i) => { const w = f.userData.w || 0; f.position.z = this.A.z - 3 + 0.35 * Math.sign(w || 1) * Math.min(1, Math.abs(w) / 2 + 0.2); f.rotation.y = Math.sin(this.t * (3 + Math.abs(w)) + i) * 0.25 * (1 + Math.abs(w) * 0.2); });
    const s = this.st; if (!s) { this.cv.classList.add('hidden'); return; }
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), A = this.A;
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned) {
      if (p.brain) {
        if (s.ph === 'ready' && this.tt > 1.0) { s.ph = 'draw'; s.dt0 = 0; }
        if (s.ph === 'aim' && s.at > p.brain.wait && Math.hypot(s.ax + s.wind * 0.085, s.ay - 0.03) < p.brain.tol) this.loose(s);
        if (s.ph === 'aim' && s.at > 6.5) this.loose(s);
      }
      if (s.ph === 'ready' && this.tt > 14) { s.ph = 'draw'; s.dt0 = 0; }
      if (s.ph === 'draw') { s.dt0 += dt; if (s.dt0 > 0.8) { s.ph = 'aim'; s.at = 0; } }
      if (s.ph === 'aim') { s.at += dt; this.sway(s); if (s.at > 10) this.loose(s, true); }
    }
    // animation
    if (s.ph === 'ready') ath.blendTo(POSES.bowRest, dt, 4);
    else if (s.ph === 'draw' || s.ph === 'aim') { ath.blendTo(POSES.bowDraw, dt, s.ph === 'draw' ? 5 : 8); ath.g.rotation.y = s.ay * 0.03; }
    if (s.ph === 'draw' || s.ph === 'aim') { this.bow.rotation.set(0, 0, 0); }
    if (s.ph === 'fly' && s.fl) {
      const f = s.fl; f.t += dt;
      if (!f.p0) { ath.handPos(true, this.v1); f.p0 = this.v1.clone(); f.p0.x += 0.3; ath.blendTo(POSES.bowDraw, 1, 20); ath.pose.elR = 0.6; ath.pose.shR = 0.5; ath.apply(); }
      const T = 0.6, u = clamp(f.t / T, 0, 1), hx = A.tx - 0.02, hy = 1.3 + f.iy * 0.61, hz = A.z + f.ix * 0.61;
      const miss = f.sc === 0;
      this.arrow.visible = true;
      this.arrow.position.set(f.p0.x + (hx - f.p0.x) * u, f.p0.y + (hy - f.p0.y) * u + Math.sin(Math.PI * u) * 0.5, f.p0.z + (hz - f.p0.z) * u + (miss ? u * u * 2 : 0));
      this.arrow.rotation.set(0, 0, Math.cos(Math.PI * u) * 0.03);
      if (u < 0.35) World.camTo(V3(A.x - 2.4, 1.8, A.z + 1.5), V3(A.tx, 1.3, A.z), 6, 30);
      else World.setCam(V3(A.tx - 3.6, 1.55, A.z - 1.3), V3(A.tx, 1.3, A.z), 30);
      if (u >= 1 && !f.hit) {
        f.hit = true; s.ph = 'done'; this.rec.mark('land');
        Audio2.thud();
        const sc = f.sc; p.lastOk = sc >= 7;
        TV.pop(sc === 10 ? '10! BULLSEYE' : sc === 0 ? 'MISS' : String(sc), sc >= 9 ? 'gold' : sc >= 6 ? 'green' : 'red', 1400);
        if (sc >= 9) { World.excite(0.8); Audio2.cheer(sc === 10 ? 1.3 : 0.8); } else if (sc <= 4) { Audio2.ooh(); World.excite(0.3); }
        const keep = this.arrow.clone(); World.scene.add(keep); this.objs.push(keep); this.arrows.push(keep); if (this.arrows.length > 6) World.scene.remove(this.arrows.shift());
        if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: sc, ok: true }); }, 1300);
      }
    }
    if (s.ph === 'done') World.camTo(V3(A.tx - 3.6, 1.55, A.z - 1.3), V3(A.tx, 1.3, A.z), 2, 30);
    if (s.ph === 'ready' || s.ph === 'draw' || s.ph === 'aim') World.camTo(V3(A.x - 2.4, 1.8, A.z + 1.5), V3(A.tx, 1.3, A.z), 2, 30);
    // sight overlay
    this.drawSight(s);
    const c = this.card;
    if (c) {
      c.meterShow(false); c.speed('Wind ' + this.windTxt(s.wind));
      c.status(s.ph === 'ready' ? `Tap ${this.ctx.isLocalHuman(p) ? this.ctx.keyName(p, 'tap') : ''} to draw the bow` : s.ph === 'draw' ? 'Drawing…' : s.ph === 'aim' ? `Press ${this.ctx.isLocalHuman(p) ? this.ctx.keyName(p, 'act') : 'ACTION'} to loose - aim <b>into</b> the wind` : s.fl ? `<b>${s.fl.sc} points</b>` : '');
    }
  }
  drawSight(s) {
    const show = s.ph === 'aim' || s.ph === 'draw';
    this.cv.classList.toggle('hidden', !show); if (!show) return;
    const g = this.cv.getContext('2d'), W = 240, R = 100, cx = 120, cy = 120;
    g.clearRect(0, 0, W, W);
    const cols = ['#f4f4f0', '#f4f4f0', '#111', '#111', '#2b78d8', '#2b78d8', '#e23b3b', '#e23b3b', '#ffd23f', '#ffd23f'];
    g.fillStyle = 'rgba(10,14,24,0.55)'; g.beginPath(); g.arc(cx, cy, 118, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(cx, cy, R * (1 - i / 10), 0, Math.PI * 2); g.fillStyle = cols[i]; g.fill(); g.strokeStyle = '#333'; g.lineWidth = 0.7; g.stroke(); }
    if (s.ph === 'aim') {
      const x = cx + s.ax * R, y = cy - s.ay * R;
      g.strokeStyle = '#00ff9c'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x - 16, y); g.lineTo(x - 5, y); g.moveTo(x + 5, y); g.lineTo(x + 16, y); g.moveTo(x, y - 16); g.lineTo(x, y - 5); g.moveTo(x, y + 5); g.lineTo(x, y + 16); g.stroke();
    }
    g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('WIND ' + this.windTxt(s.wind), cx, 232);
  }
  replay() { return false; }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || s.ph === 'fly' || s.ph === 'done') return {}; return { [s.p.id]: [AR_PH.indexOf(s.ph), +s.ax.toFixed(3), +s.ay.toFixed(3)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || s.ph === 'fly' || s.ph === 'done') return; s.ph = AR_PH[a[0]] || s.ph; s.ax = a[1]; s.ay = a[2]; }
  dispose() { super.dispose(); if (this.bow.parent) this.bow.parent.remove(this.bow); this.cv.remove(); World.windFlags.forEach(f => f.userData.w = 0); }
}

/* ---------- registry + programmes ---------- */
const fmtM = v => v.toFixed(2) + ' m';
const TV_BAR = { cols: [{ h: 'MISSES', cls: 'num', w: 60 }, { h: 'BEST', cls: 'tot', w: 74 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val.toFixed(2) : r.note, r.pts || 0] };
Object.assign(EVENTS, {
  triple: { name: 'Triple Jump', icon: '🐇', desc: 'Run up, take off near 16°, then ACTION as each foot lands: hop, step, jump.', make: (p, s, c) => new TripleJumpEv(p, s, c), order: 'desc', unit: 'm', fmt: fmtM },
  highjump: { name: 'High Jump', icon: '🙆', desc: 'Run in rhythm, ACTION on the take-off mark. The bar keeps rising: 3 tries per height.', make: (p, s, c) => new HighJumpEv(p, s, c), order: 'desc', unit: 'm', fmt: fmtM, tv: TV_BAR },
  polevault: { name: 'Pole Vault', icon: '🎋', desc: 'Sprint with the pole, plant it on the mark and fly over a 6 m bar.', make: (p, s, c) => new PoleVaultEv(p, s, c), order: 'desc', unit: 'm', fmt: fmtM, tv: TV_BAR },
  shot: { name: 'Shot Put', icon: '⚫', desc: 'Mash TAP for power, then ACTION when the swinging angle hits ~40°.', make: (p, s, c) => new ThrowEv(p, s, c, { key: 'shot', name: 'SHOT PUT', kind: 'shot', actName: 'PUT', buildT: 2.4, v0: 7, v1s: 14.2, kd: 1.0, base: 1.4, optAng: 40 }), order: 'desc', unit: 'm', fmt: fmtM },
  discus: { name: 'Discus', icon: '🥏', desc: 'Spin in rhythm, then ACTION at ~36°. Too flat or too steep lands out of the sector.', make: (p, s, c) => new ThrowEv(p, s, c, { key: 'discus', name: 'DISCUS', kind: 'discus', actName: 'THROW', buildT: 3.0, v0: 14, v1s: 27, kd: 1.0, base: 0, optAng: 36 }), order: 'desc', unit: 'm', fmt: fmtM },
  hammer: { name: 'Hammer Throw', icon: '🔨', desc: 'Whirl it round in rhythm, then let go at ~42°. The fastest spinners go past 80 m.', make: (p, s, c) => new ThrowEv(p, s, c, { key: 'hammer', name: 'HAMMER THROW', kind: 'hammer', actName: 'RELEASE', buildT: 3.6, v0: 17, v1s: 30, kd: 0.97, base: 0, optAng: 42 }), order: 'desc', unit: 'm', fmt: fmtM },
  archery: { name: 'Archery', icon: '🏹', desc: 'TAP to draw, ACTION to loose while the sight sways. Aim into the wind. 3 arrows.', make: (p, s, c) => new ArcheryEv(p, s, c), order: 'desc', unit: 'pts', fmt: v => v + ' pts',
    tv: { cols: [{ h: 'ARROWS', cls: 'num', w: 80 }, { h: 'TOTAL', cls: 'tot', w: 64 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val : r.note, r.pts || 0] } }
});
const PROGRAMS = {
  full: { icon: '🏅', name: 'Classic Games - 5 events', desc: 'Sprint, long jump, weightlifting, hurdles, javelin.', ev: FULL_PROGRAM },
  throws: { icon: '💪', name: 'Throws Day - 4 events', desc: 'Shot put, discus, javelin, hammer.', ev: ['shot', 'discus', 'javelin', 'hammer'] },
  jumps: { icon: '🦘', name: 'Jumps Day - 4 events', desc: 'Long jump, triple jump, high jump, pole vault.', ev: ['longjump', 'triple', 'highjump', 'polevault'] },
  grand: { icon: '👑', name: 'Grand Games - all 12 events', desc: 'Everything, from the 100 m to archery. Points per event, champions crowned at the end.', ev: ['sprint', 'longjump', 'shot', 'highjump', 'hurdles', 'discus', 'polevault', 'javelin', 'triple', 'hammer', 'lifting', 'archery'] }
};
function programFor(pick) { if (pick === 'custom') return (G.custom || []).filter(k => EVENTS[k]); return PROGRAMS[pick] ? PROGRAMS[pick].ev.slice() : [pick]; }
