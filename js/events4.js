'use strict';
/* ============================================================
   BOWLING: 5 frames, real scoring (strikes and spares earn bonus pins).
   Each ball: TAP locks the aim, TAP locks the spin, ACTION in the green
   releases. The pin physics uses only + - * / and sqrt, so every browser
   computes exactly the same pinfall from the same inputs; the bowler's
   count is still the official one.
   ============================================================ */
const BW = { LZ: -16, FX: -8, W: 0.527, BR: 0.108, PR: 0.06, FR: 5 };
BW.HEAD = BW.FX + 18.29;                 // head pin
BW.ROW = 0.2639; BW.SP = 0.3048;         // pin row spacing / pin spacing
BW.PIT = BW.HEAD + BW.ROW * 3 + 0.42;    // end of the pin deck
BW.XH = BW.FX + 8;                       // the ball starts to hook here (end of the oil)
BW.HOOK = 0.55;                          // lateral acceleration at full spin, m/s²
BW.STEER = 0.9;                          // lateral acceleration at full steer while rolling, m/s²
BW.VMAX = 8.6;
const BW_STEER_EASE = 9;                 // how fast the ball's steer follows your input (1/s)
BW.PINS = (() => { const a = []; for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) a.push([BW.HEAD + r * BW.ROW, BW.LZ + (i - r / 2) * BW.SP]); return a; })();

Object.assign(POSES, {
  bowlHold: mkPose({ lean: 0.15, shR: 0.9, elR: 1.5, saR: 0.1, shL: 0.8, elL: 1.6, saL: 0.15, twist: 0.1 }),
  bowlBack: mkPose({ rootY: -0.12, lean: 0.45, head: -0.2, shR: -1.4, elR: 0.05, saR: 0.15, shL: 0.6, saL: 0.9, elL: 0.3, thL: 0.5, knL: 0.6, thR: -0.2, knR: 0.3 }),
  bowlRel: mkPose({ rootY: -0.42, lean: 0.75, head: -0.35, shR: 0.75, elR: 0.05, saR: 0.05, shL: 0.2, saL: 1.3, elL: 0.2, thL: 1.25, knL: 1.45, anL: -0.3, thR: -0.75, knR: 0.35, anR: 0.5 }),
  bowlFollow: mkPose({ rootY: -0.35, lean: 0.55, head: -0.3, shR: 2.4, elR: 0.3, saR: 0.05, shL: 0.2, saL: 1.2, elL: 0.2, thL: 1.15, knL: 1.3, anL: -0.3, thR: -0.6, knR: 0.6, anR: 0.6 })
});

/* ---------- the alley ---------- */
(() => {
  const S = World.scene, B = BW;
  const add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = shadow; S.add(m); return m; };
  const std = (c, r = 0.6, extra) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: r }, extra || {}));
  const L0 = B.FX - 4.8, L1 = B.PIT + 1.4;
  add(new THREE.BoxGeometry(L1 - L0, 0.06, 3.4), std(0x1b2230, 0.8), (L0 + L1) / 2, 0.03, B.LZ, false);
  // lane + approach: maple boards, aiming arrows and dots
  const wood = World.ctex(128, 1024, (g, w, h) => {
    for (let i = 0; i < 16; i++) { g.fillStyle = ['#d9a96a', '#cf9d5d', '#e2b67a', '#c99455'][i % 4]; g.fillRect(i * w / 16, 0, w / 16, h); }
    g.globalAlpha = 0.12; for (let i = 0; i < 300; i++) { g.fillStyle = Math.random() < 0.5 ? '#7a5228' : '#f6d6a4'; g.fillRect(Math.random() * w, Math.random() * h, 1, 6 + Math.random() * 30); }
    g.globalAlpha = 1;
  }, 1, 1);
  const lane = add(new THREE.BoxGeometry(B.PIT - B.FX, 0.05, B.W * 2), std(0xffffff, 0.18, { map: wood, metalness: 0.05 }), (B.FX + B.PIT) / 2, 0.085, B.LZ, false);
  lane.material.map.rotation = Math.PI / 2; lane.material.map.center.set(0.5, 0.5);
  add(new THREE.BoxGeometry(4.6, 0.05, 1.7), std(0xffffff, 0.3, { map: wood }), B.FX - 2.3, 0.085, B.LZ, false);
  add(new THREE.BoxGeometry(0.03, 0.052, B.W * 2 + 0.6), std(0xc81e1e, 0.5), B.FX, 0.088, B.LZ, false);
  const mark = std(0x5a2d10, 0.5);
  for (let i = -3; i <= 3; i++) {
    const a = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.2, 3), mark); a.rotation.set(0, 0, -Math.PI / 2); a.scale.set(1, 1, 0.15);
    a.position.set(B.FX + 4.6 + Math.abs(i) * 0.3, 0.112, B.LZ + i * 0.127); S.add(a);
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.012, 10), mark); d.rotation.x = -Math.PI / 2; d.position.set(B.FX + 2.1, 0.112, B.LZ + i * 0.127); S.add(d);
  }
  // gutters, kickbacks, pit, masking board
  const gm = std(0x2e333b, 0.35, { metalness: 0.4 });
  [-1, 1].forEach(s => {
    add(new THREE.BoxGeometry(B.PIT - B.FX, 0.02, 0.24), gm, (B.FX + B.PIT) / 2, 0.05, B.LZ + s * (B.W + 0.12), false);
    add(new THREE.BoxGeometry(L1 - B.HEAD + 1.2, 0.75, 0.08), std(0x13161c, 0.7), (B.HEAD - 1.2 + L1) / 2, 0.42, B.LZ + s * (B.W + 0.29));
    add(new THREE.BoxGeometry(B.PIT - B.FX - 1.2, 0.12, 0.08), std(0x3a4150, 0.5), (B.FX + B.HEAD - 1.2) / 2, 0.12, B.LZ + s * (B.W + 0.29), false);
  });
  add(new THREE.BoxGeometry(1.3, 0.02, B.W * 2 + 0.7), std(0x07080a, 0.9), B.PIT + 0.65, 0.04, B.LZ, false);
  add(new THREE.BoxGeometry(0.12, 1.2, B.W * 2 + 0.7), std(0x0d0f14, 0.9), L1 - 0.05, 0.6, B.LZ, false);
  const sign = World.ctex(512, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#0b1f4a'); gr.addColorStop(1, '#d62828'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd34d'; g.font = 'italic 900 64px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STRIKE ZONE', w / 2, h / 2 + 4);
  });
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), new THREE.MeshStandardMaterial({ map: sign, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 0.45 }));
  sg.position.set(B.PIT + 0.2, 1.05, B.LZ); sg.rotation.y = -Math.PI / 2; S.add(sg);
  add(new THREE.BoxGeometry(0.1, 0.56, 2.0), std(0x10131a, 0.8), B.PIT + 0.26, 1.05, B.LZ);
  // ball return and a bench
  add(new THREE.BoxGeometry(1.0, 0.45, 0.5), std(0x2b5cd6, 0.4), B.FX - 4.0, 0.25, B.LZ + 1.25);
  add(new THREE.BoxGeometry(2.6, 0.4, 0.5), std(0x37404f, 0.7), B.FX - 6.3, 0.22, B.LZ - 1.0);
})();

function makePin() {
  const outer = new THREE.Group(), inner = new THREE.Group();
  const prof = [[0, 0], [0.026, 0], [0.042, 0.03], [0.056, 0.085], [0.0605, 0.13], [0.055, 0.185], [0.036, 0.24], [0.022, 0.272], [0.0235, 0.3], [0.03, 0.335], [0.028, 0.36], [0.015, 0.378], [0, 0.381]].map(p => new THREE.Vector2(p[0], p[1]));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), new THREE.MeshStandardMaterial({ color: 0xf8f6f0, roughness: 0.25 }));
  body.castShadow = true; inner.add(body);
  const red = new THREE.MeshStandardMaterial({ color: 0xd01818, roughness: 0.3 });
  [0.262, 0.284].forEach(y => { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.0236, 0.0236, 0.009, 14), red); r.position.y = y; inner.add(r); });
  outer.add(inner); outer.inner = inner; return outer;
}

/* ---------- pin physics (deterministic: no trig in the loop) ---------- */
class BowlSim {
  constructor(standing, tz, hook, spd) {
    const B = BW;
    this.t = 0; this.done = false; this.hit = false;
    // ball starts just past the foul line in the middle, heading for the aim point at the head-pin row
    const x0 = B.FX + 0.3, z0 = B.LZ, dx = B.HEAD - x0, dz = tz - z0, n = Math.sqrt(dx * dx + dz * dz);
    this.b = { x: x0, z: z0, vx: spd * dx / n, vz: spd * dz / n, gut: false, gone: false };
    this.hook = hook * B.HOOK;
    this.p = B.PINS.map((q, i) => ({ x: q[0], z: q[1], vx: 0, vz: 0, st: standing[i] ? 0 : 3, ft: -1, dx: 1, dz: 0 }));
    this.quiet = 0; this.si = 0; this.steer = 0; this.ctrl = null;
  }
  step(dt) {
    const B = BW, b = this.b, P = this.p; this.t += dt;
    if (this.ctrl) this.ctrl(this);
    this.si++;
    if (!b.gone) {
      if (b.x > B.XH && !b.gut) b.vz += this.hook * dt;
      // the player steers the ball until it reaches the pins
      if (!b.gut && b.x > B.FX + 1.5 && b.x < B.HEAD - 0.25) b.vz += this.steer * B.STEER * dt;
      const sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz); if (sp > 0.001) { const k = Math.max(0, sp - 0.1 * dt) / sp; b.vx *= k; b.vz *= k; }
      b.x += b.vx * dt; b.z += b.vz * dt;
      const off = b.z - B.LZ;
      if (!b.gut && (off > B.W || off < -B.W)) { b.gut = true; b.vz = 0; b.z = B.LZ + (off > 0 ? 1 : -1) * (B.W + 0.11); }
      if (b.x > B.PIT || sp < 0.05) b.gone = true;
      if (!b.gut && !b.gone) for (const q of P) if (q.st < 2) this.collide(b, 7, B.BR, q, 1.5, q.st ? 0.09 : B.PR, 0.7);
    }
    for (let i = 0; i < 10; i++) {
      const a = P[i]; if (a.st !== 1) continue;
      for (let j = 0; j < 10; j++) if (j !== i && P[j].st < 2 && (P[j].st === 0 || j > i)) this.collide(a, 1.5, 0.09, P[j], 1.5, P[j].st ? 0.09 : B.PR, 0.45);
    }
    let moving = false;
    for (const q of P) {
      if (q.st !== 1) continue;
      const sp = Math.sqrt(q.vx * q.vx + q.vz * q.vz);
      if (sp > 0.001) { const k = Math.max(0, sp - 2.6 * dt) / sp; q.vx *= k; q.vz *= k; }
      q.x += q.vx * dt; q.z += q.vz * dt;
      const off = q.z - B.LZ, wall = B.W + 0.25;
      if (q.x > B.HEAD - 0.6 && (off > wall || off < -wall)) { q.z = B.LZ + (off > 0 ? wall : -wall); q.vz = -q.vz * 0.5; }
      if (q.x > B.PIT) q.st = 2;                       // into the pit
      if (sp > 0.04) moving = true;
    }
    if (b.gone && !moving) { this.quiet += dt; if (this.quiet > 0.6) this.done = true; } else this.quiet = 0;
    if (this.t > 9) this.done = true;
  }
  collide(a, ma, ra, q, mq, rq, e) {
    const dx = q.x - a.x, dz = q.z - a.z, d2 = dx * dx + dz * dz, R = ra + rq;
    if (d2 >= R * R || d2 < 1e-9) return;
    const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
    const vr = (a.vx - q.vx) * nx + (a.vz - q.vz) * nz;
    const ov = R - d, wa = mq / (ma + mq), wq = ma / (ma + mq);
    a.x -= nx * ov * wa; a.z -= nz * ov * wa;
    if (vr <= 0) { if (q.st === 0) { a.x -= nx * ov * wq; a.z -= nz * ov * wq; } else { q.x += nx * ov * wq; q.z += nz * ov * wq; } return; }
    const j = (1 + e) * vr / (1 / ma + 1 / mq);
    const dvq = j / mq;
    if (q.st === 0) {
      if (dvq < 0.5) { a.vx -= nx * (j / ma) * 0.5; a.vz -= nz * (j / ma) * 0.5; return; }   // a wobble: the pin stays up
      q.st = 1; q.ft = this.t; this.hit = true;
    } else { q.x += nx * ov * wq; q.z += nz * ov * wq; }
    a.vx -= nx * j / ma; a.vz -= nz * j / ma;
    q.vx += nx * dvq; q.vz += nz * dvq;
    const s = Math.sqrt(q.vx * q.vx + q.vz * q.vz); if (s > 0.01 && q.ft === this.t) { q.dx = q.vx / s; q.dz = q.vz / s; }
  }
  run() { while (!this.done) this.step(1 / 240); return this; }
  standing() { return this.p.map(q => q.st === 0 ? 1 : 0); }
}

/* ---------- scoring ---------- */
function bowlTotal(frames) {
  const F = []; for (let f = 0; f < frames.length; f++) F.push(frames[f] || [0, 0]);
  const rolls = [].concat(...F);
  let s = 0, i = 0;
  for (let f = 0; f < F.length && f < BW.FR; f++) {
    if (f === BW.FR - 1) { s += F[f].reduce((a, b) => a + b, 0); break; }
    if (rolls[i] === 10) { s += 10 + (rolls[i + 1] || 0) + (rolls[i + 2] || 0); i += 1; }
    else if ((rolls[i] || 0) + (rolls[i + 1] || 0) === 10) { s += 10 + (rolls[i + 2] || 0); i += 2; }
    else { s += (rolls[i] || 0) + (rolls[i + 1] || 0); i += 2; }
  }
  return s;
}
function bowlMarks(f) {
  if (!f) return '--';
  let out = '', up = 10;
  f.forEach(v => {
    if (up === 10 && v === 10) out += 'X';
    else if (up < 10 && v === up) { out += '/'; up = 10; return; }
    else { out += v ? v : '-'; }
    up = up === 10 && v < 10 ? 10 - v : 10;
  });
  return out;
}
/* is the frame over after these rolls, and does the next ball get a fresh rack? */
function bowlNext(rolls, last) {
  const n = rolls.length, a = rolls[0], b = rolls[1];
  if (!last) return n === 1 && a < 10 ? 'keep' : 'end';
  if (n === 1) return a === 10 ? 'full' : 'keep';
  if (n === 2) { if (a === 10) return b === 10 ? 'full' : 'keep'; return a + b === 10 ? 'full' : 'end'; }
  return 'end';
}

const BW_PH = ['wait', 'aim', 'spin', 'swing', 'run', 'roll', 'show'];
const BW_PG = [0.8, 0.93];   // green zone of the power meter
const BW_PP = [0.845, 0.89]; // perfect band inside it
const BW_SR = 0.32;          // half-range of the Pocket meter (m either side of the head pin)
const BW_POCKET = (BW.LZ + 0.065 - (BW.LZ - 0.5));   // aim-meter value of the 1-3 pocket
class BowlEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.key = 'bowling'; this.name = 'BOWLING'; this.actName = 'POWER'; this.turnLimit = 90000;
    this.order = []; for (let n = 0; n < BW.FR; n++) parts.forEach(p => this.order.push({ pid: p.id, n }));
    this.objs = [];
    this.pins = BW.PINS.map(q => { const m = makePin(); m.position.set(q[0], 0.11, q[1]); World.scene.add(m); this.objs.push(m); return m; });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BW.BR, 24, 16), new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.12, metalness: 0.25 }));
    this.ball.castShadow = true; this.ball.visible = false; World.scene.add(this.ball); this.objs.push(this.ball);
    // aim guide: dots along the predicted line
    this.dots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.022, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85 }), 36);
    this.dots.visible = false; World.scene.add(this.dots); this.objs.push(this.dots); this.dm = new THREE.Object3D();
    this.trailFx = EB.trail(this.ball, 0xffffff, { width: 0.06, n: 26 }); this.trailFx.stop();
    this.lineup();
    // steering: A / D or arrow keys, or the mouse (or a finger) left and right of the screen centre
    // the raw input is a target; the ball's steer eases toward it (smooth, no jumps)
    this.keys = { l: 0, r: 0 }; this.mx = null; this.drag = null;
    this.onKey = e => { const d = e.type === 'keydown' ? 1 : 0; if (e.code === 'KeyA' || e.code === 'ArrowLeft') this.keys.l = d; if (e.code === 'KeyD' || e.code === 'ArrowRight') this.keys.r = d; };
    const onTouchUi = e => e.target && e.target.closest && e.target.closest('#touch, button, .btn');
    this.onMove = e => {
      if (onTouchUi(e)) return;
      if (e.pointerType === 'touch') {
        // touch: drag left/right from where the finger went down (relative), any finger outside the buttons
        if (!this.drag || this.drag.id !== e.pointerId) return;
        this.mx = clamp((e.clientX - this.drag.x0) / (innerWidth * 0.22), -1, 1);
      } else this.mx = clamp((e.clientX / innerWidth - 0.5) * 2.4, -1, 1);
      this.mt = performance.now();
    };
    this.onDown = e => { if (e.pointerType === 'touch' && !onTouchUi(e)) { this.drag = { id: e.pointerId, x0: e.clientX }; this.mx = 0; } };
    this.onUp = e => { if (this.drag && this.drag.id === e.pointerId) { this.drag = null; this.mx = 0; } };
    addEventListener('keydown', this.onKey); addEventListener('keyup', this.onKey); addEventListener('pointermove', this.onMove); addEventListener('pointerdown', this.onDown); addEventListener('pointerup', this.onUp); addEventListener('pointercancel', this.onUp);
    ctx.hud.title(this.name);
    World.drawScreen('BOWLING', parts.map(p => [p.name, '']), '5 frames · strikes and spares score bonus pins');
    const B = BW;
    World.camTo(V3(B.FX - 7, 1.8, B.LZ + 0.6), V3(B.HEAD, 0.4, B.LZ), 2, 28); World.camSnap();
    this.playIntro({ x: (B.FX + B.HEAD) / 2, z: B.LZ, a0: 0.9, sub: '5 frames · highest score wins',
      sweep: { fov: 30, p0: V3(B.HEAD + 0.2, 0.5, B.LZ + 2.6), p1: V3(B.HEAD - 1.2, 0.35, B.LZ + 1.6), l0: V3(B.HEAD + 0.3, 0.2, B.LZ), l1: V3(B.HEAD + 0.3, 0.2, B.LZ) },
      wide: { fov: 42, p0: V3(B.FX - 8, 2.4, B.LZ + 3.5), p1: V3(B.FX - 7, 2.0, B.LZ + 3), l0: V3(B.FX - 5, 1.0, B.LZ - 1), l1: V3(B.FX - 5, 1.0, B.LZ - 1) } });
  }
  nextTurn() { return this.order.shift() || null; }
  turnLabel(m) { return 'Frame ' + (m.n + 1) + ' of ' + BW.FR; }
  frames(p) { return p.att.map(v => v || [0, 0]); }
  sideVal(p) { return p.att.length ? p.att.map(f => bowlMarks(f || [0, 0])).join(' ') + ' · ' + bowlTotal(p.att) : '-'; }
  recordAtt(p) { p.best = bowlTotal(p.att); }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.att.length ? bowlTotal(p.att) : null, note: p.att.length ? '' : 'NM', att: p.att.map(f => bowlMarks(f || [0, 0])).join(' ') })); }
  delayFor() { return 2200; }
  skipText(m) { return bowlMarks(m.val); }
  lineup() { this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(BW.FX - 5.4 - (i % 4) * 0.8, 0, BW.LZ - 1.6 - Math.floor(i / 4) * 0.8); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; }); }
  /* ---- bots: roll at a target line, then steer toward where they think the pocket is ---- */
  botBall(p, standing) {
    const r = this.rnd, sk = EB.botForm(this, p), full = standing.every(v => v);
    let target;
    if (full) target = BW.LZ + 0.065;   // the 1-3 pocket
    else { let sz = 0, n = 0; standing.forEach((v, i) => { if (v) { sz += BW.PINS[i][1]; n++; } }); target = n ? sz / n : BW.LZ; }
    const spd = BW.VMAX - r() * 1.4 * (1.1 - sk);
    const tz = target + (r() - 0.5) * 0.5;
    return { tz: +tz.toFixed(4), hook: 0, spd: +spd.toFixed(4), aimAt: target + (r() - 0.5) * (0.03 + 0.2 * (1 - sk)), gain: 4 + 6 * sk };
  }
  /* steering controller a bot uses (also inside the instant "skip bots" simulation) */
  botCtrl(bot) {
    return sim => {
      const b = sim.b; if (b.gut || b.x < BW.FX + 1.5 || b.x > BW.HEAD) { sim.steer = 0; return; }
      if (sim.si % 12) return;                    // bots react 20 times a second
      const pz = b.z + b.vz * (BW.HEAD - b.x) / Math.max(1, b.vx);
      sim.steer = Math.round(clamp((bot.aimAt - pz) * bot.gain, -1, 1) * 20) / 20;
    };
  }
  quickAtt(p, m) {
    const last = m.n === BW.FR - 1, rolls = []; let st = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    for (let k = 0; k < 3; k++) {
      const inp = this.botBall(p, st), sim = new BowlSim(st, inp.tz, inp.hook, inp.spd); sim.ctrl = this.botCtrl(inp);
      const after = sim.run().standing();
      rolls.push(st.reduce((a, b) => a + b, 0) - after.reduce((a, b) => a + b, 0));
      const nx = bowlNext(rolls, last); if (nx === 'end') break;
      st = nx === 'full' ? [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] : after;
    }
    return { val: rolls, ok: true };
  }
  /* ---- one frame ---- */
  beginAttempt(p, m) {
    this.lineup();
    this.ball.material.color.setHex(p.color);
    const s = this.st = { p, last: m.n === BW.FR - 1, rolls: [], standing: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], ph: 'aim', t: 0, u: 0, tz: BW.LZ, hook: 0, ball: 0, res: null };
    this.rack(s.standing, true);
    this.newBall(s);
  }
  newBall(s) {
    const p = s.p; s.ph = 'aim'; s.t = 0; s.sim = null; s.res = null; s.sent = false; s.bot = null;
    s.resSent = false; s.lastSend = 0; s.steerOut = []; s.steerSent = 0; s.sched = []; s.inp = null; s.msg = '';
    p.ath.g.position.set(BW.FX - 3.6, 0, BW.LZ - 0.22); p.ath.face(Math.PI / 2); p.ath.setPose(POSES.bowlHold);
    this.holdBall(true); this.trailFx.stop(); this.hud = null;
    EB.hintOnce(this, p, 'aim', '{TAP} locks your line · {ACTION} in the green');
    if (p.cpu && this.ctx.isOwner(p)) s.bot = this.botBall(p, s.standing);
  }
  holdBall(on) {
    const ath = this.st.p.ath;
    if (on) { if (this.ball.parent !== ath.aR.wr) { if (this.ball.parent) this.ball.parent.remove(this.ball); ath.aR.wr.add(this.ball); } this.ball.position.set(0, -0.1, 0.02); this.ball.visible = true; }
    else { if (this.ball.parent) this.ball.parent.remove(this.ball); World.scene.add(this.ball); }
  }
  rack(standing, all) {
    this.pins.forEach((m, i) => {
      const q = BW.PINS[i]; m.visible = all || !!standing[i];
      if (standing[i] || all) { m.position.set(q[0], 0.11, q[1]); m.rotation.set(0, 0, 0); m.inner.rotation.set(0, 0, 0); m.inner.position.y = 0; }
    });
  }
  /* meters: aim and spin sweep, the swing goes up and down */
  input(p, kind, down) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down || p.cpu || Cine.active) return;
    if (kind === 'tap' && s.ph === 'aim' && s.t > 0.3) { s.tz = BW.LZ - 0.5 + s.u; s.ph = 'swing'; s.t = 0; Audio2.tap(); if (this.mtr) this.mtr.flash('good'); }
    else if (kind === 'act' && s.ph === 'swing' && s.t > 0.2) {
      // the power needle: green = full, clean power; over the top = fast but it sprays off line
      const u = s.u, over = Math.max(0, u - BW_PG[1]), clean = u >= BW_PG[0] && !over;
      const spd = 4.6 + 4.2 * Math.min(u, BW_PG[1]) / BW_PG[1] + over * 2, tz = s.tz + over * 1.6 * (s.rise ? 1 : -1);
      this.throwBall(s, { tz, hook: 0, spd });
      const g = clean ? (u >= BW_PP[0] && u <= BW_PP[1] ? 'perfect' : 'great') : over ? 'miss' : 'good';
      EB.judge(p, g, over ? 'Over' : !clean ? 'Soft' : null); if (this.mtr) this.mtr.flash(g);
    }
    else if (kind === 'act' && s.ph === 'aim' && s.t > 0.3) { EB.snd('tick'); if (this.mtr) this.mtr.flash('miss'); }
  }
  throwBall(s, inp) { if (s.sent) return; s.sent = true; this.ctx.send({ t: 'ex', k: 'bowl', pid: s.p.id, b: s.rolls.length, tz: +inp.tz.toFixed(4), hook: +clamp(inp.hook, -1, 1).toFixed(4), spd: +inp.spd.toFixed(4) }); }
  msg2(m) {
    const s = this.st; if (m.t !== 'ex' || !s || s.p.id !== m.pid || m.b !== s.rolls.length) return;
    if (m.k === 'bowl' && !s.sim && s.ph !== 'show') {
      s.inp = m; s.ph = 'run'; s.t = 0; s.tz = m.tz; s.hook = m.hook; s.sched = s.sched || []; s.lastSteer = 0;
      this.dots.visible = false; EB.snd('whoosh', 0.6);
    } else if (m.k === 'bres') { s.res = m; }
    else if (m.k === 'steer' && !this.ctx.isOwner(s.p)) { s.sched = (s.sched || []).concat(m.ev); }
  }
  /* aim guide dots: the line the ball will take (shown for the spin too) */
  guide(s, hook) {
    const sim = new BowlSim([0, 0, 0, 0, 0, 0, 0, 0, 0, 0], s.tz, hook, BW.VMAX);
    let k = 0;
    for (let i = 0; i < 400 && k < 36 && !sim.b.gone && sim.b.x < BW.HEAD; i++) { sim.step(1 / 60); if (i % 3 === 0) { this.dm.position.set(sim.b.x, 0.115, sim.b.z); this.dm.updateMatrix(); this.dots.setMatrixAt(k++, this.dm.matrix); } }
    this.dots.count = k; this.dots.instanceMatrix.needsUpdate = true; this.dots.visible = true;
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), B = BW;
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(POSES.ready, dt, 3); });
    s.t += dt;
    if (s.ph === 'aim' || s.ph === 'spin' || s.ph === 'swing') {
      if (owned) {
        const per = s.ph === 'aim' ? 2.2 : 1.5, ph = s.t * Math.PI * 2 / per;
        s.u = 0.5 - 0.5 * Math.cos(ph + (s.ph === 'swing' ? 0 : Math.PI / 2)); s.rise = Math.sin(ph) > 0;
        if (s.bot && this.tt > 0.4 && s.t > 1.4 && !Cine.active) this.throwBall(s, s.bot);
      }
      if (s.ph === 'aim') { s.tz = B.LZ - 0.5 + s.u; this.guide(s, 0); }
      else this.dots.visible = !s.p.cpu;
      ath.blendTo(s.ph === 'swing' ? (s.u > 0.5 ? POSES.bowlBack : POSES.bowlHold) : POSES.bowlHold, dt, 6);
      World.camTo(V3(B.FX - 6.4, 1.55, B.LZ + 0.15), V3(B.HEAD - 2, 0.25, B.LZ), 3, 26);
    } else if (s.ph === 'run') {
      // four-step approach, swing back, slide and release at the foul line
      // spectators start the roll a moment later so the bowler's steering reaches them in time
      const u = Math.min(1, s.t / (owned ? 1.05 : 1.45));
      ath.g.position.x = B.FX - 3.6 + 3.15 * (1 - (1 - u) * (1 - u));
      if (u < 0.55) ath.run(dt, 3.2, 0); else ath.blendTo(u < 0.8 ? POSES.bowlBack : POSES.bowlRel, dt, 12);
      World.camTo(V3(B.FX - 5.2, 1.4, B.LZ + 1.6), V3(B.FX, 0.6, B.LZ), 4, 40);
      if (u >= 1) {
        s.ph = 'roll'; s.t = 0; this.holdBall(false); s.sim = new BowlSim(s.standing, s.inp.tz, s.inp.hook, s.inp.spd); s.acc = 0; s.crash = false;
        s.steerOut = []; s.steerSent = 0; this.mx = this.drag ? 0 : null; this.mt = 0; s.mx0 = null; s.sm = 0;
        this.trailFx.r.col.setHex(p.color).lerp(new THREE.Color(0xffffff), 0.5); this.trailFx.start();
        EB.snd('impact', 0.25); EB.shake(0.04, 0.12);
        if (owned && !p.cpu) EB.hintOnce(this, p, 'steer', matchMedia('(pointer:coarse)').matches ? 'Drag to steer' : 'Steer: mouse or A / D');
        if (owned && p.cpu) s.sim.ctrl = this.botCtrl(s.bot || this.botBall(p, s.standing));
        else if (owned) s.sim.ctrl = sim => {
          // local player: keys win, otherwise the mouse / finger once it has moved; the steer eases toward the input
          let tgt = this.keys.r - this.keys.l;
          if (!tgt && this.mx != null) tgt = this.mx;
          s.sm += (clamp(tgt, -1, 1) - s.sm) * (1 - Math.exp(-BW_STEER_EASE / 240));
          const v = Math.round(s.sm * 20) / 20;
          if (v !== sim.steer) { sim.steer = v; s.steerOut.push([sim.si, v]); }
        };
        else s.sim.ctrl = sim => { const q = s.sched; let v = sim.steer; for (let i = 0; i < q.length; i++) if (q[i][0] <= sim.si) v = q[i][1]; sim.steer = v; };
        if (owned && p.cpu) { const inner = s.sim.ctrl; s.sim.ctrl = sim => { const before = sim.steer; inner(sim); if (sim.steer !== before) s.steerOut.push([sim.si, sim.steer]); }; }
      }
    } else if (s.ph === 'roll') {
      ath.blendTo(POSES.bowlFollow, dt, 4);
      const sim = s.sim; s.acc += dt;
      while (s.acc >= 1 / 240 && !sim.done) { sim.step(1 / 240); s.acc -= 1 / 240; }
      // the bowler streams their steering to everyone else 10 times a second
      if (owned && s.steerOut.length > s.steerSent && (s.t - (s.lastSend || 0) > 0.1 || sim.b.x > BW.HEAD - 0.3)) { s.lastSend = s.t; this.ctx.send({ t: 'ex', k: 'steer', pid: p.id, b: s.rolls.length, ev: s.steerOut.slice(s.steerSent) }); s.steerSent = s.steerOut.length; }
      const b = sim.b;
      this.ball.visible = !b.gone || b.x < B.PIT + 0.3;
      this.ball.position.set(b.x, b.gut ? 0.06 : 0.11 + B.BR, b.z);
      this.ball.rotation.z -= Math.sqrt(b.vx * b.vx + b.vz * b.vz) * dt / B.BR;
      if (sim.hit && !s.crash) {
        s.crash = true; Audio2.clank(); Audio2.thud(); World.excite(0.6);
        const sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        EB.snd('impact', 0.4 + sp * 0.05); EB.shake(0.08 + sp * 0.02, 0.3); EB.hitstop(45);
        if (this.ctx.isLocalHuman(p) && Math.abs(Math.abs(b.z - B.LZ) - 0.065) < 0.035) EB.slowmo(0.45, 0.6);   // a pocket hit: let it breathe
        EB.shards(BW.HEAD, 0.25, b.z, 10, [0xffffff, 0xd01818], { speed: 2.2, size: 0.018, dx: 2 });
        EB.dust(BW.HEAD + 0.2, 0.12, b.z, 4, 0xf0e6d0, { speed: 0.8, size: 0.25, life: 0.6, up: 0.4 });
      }
      let down = 0;
      sim.p.forEach((q, i) => {
        const m = this.pins[i]; if (q.st === 3) return;
        if (q.st === 2) { m.visible = false; return; }
        if (q.ft >= 0) {
          down++;
          // visual only (the count comes from the sim): pins hop, tumble and clatter down
          if (q.hop == null) { const v = Math.sqrt(q.vx * q.vx + q.vz * q.vz); q.hop = Math.min(0.32, v * 0.07); q.flip = v > 2.6 ? Math.PI * 2 * Math.min(2, Math.round(v / 3)) : 0; q.ht = 0.28 + q.hop; }
          const e = sim.t - q.ft, k = clamp(e / 0.32, 0, 1), tilt = k * k * Math.PI / 2, kh = clamp(e / q.ht, 0, 1);
          m.position.set(q.x, 0.11 + q.hop * 4 * kh * (1 - kh), q.z);
          m.rotation.y = Math.atan2(-q.dz, q.dx) + e * Math.sqrt(q.vx * q.vx + q.vz * q.vz) * 2;
          m.inner.rotation.z = -tilt - q.flip * (1 - (1 - kh) * (1 - kh)); m.inner.position.y = Math.sin(tilt) * 0.05;
        } else m.position.set(q.x, 0.11, q.z);
      });
      if (down > (s.down || 0)) { if (down - (s.down || 0) >= 1 && s.t - (s.clk || 0) > 0.05) { s.clk = s.t; Audio2.hurdle(); } s.down = down; }
      if (b.gone || b.gut) this.trailFx.stop();
      if (b.x < B.HEAD - 3.2) EB.cam(b.x - 3.2, 0.85, B.LZ + 0.25 + (b.z - B.LZ) * 0.5, b.x + 7, 0.2, B.LZ + (b.z - B.LZ) * 0.3, 5, 38);
      else EB.cam(B.HEAD - 1.9, 1.15, B.LZ + 0.62, B.HEAD + 0.35, 0.15, B.LZ, 3.5, 40);
      if (sim.done) {
        if (owned && !s.resSent) { s.resSent = true; this.ctx.send({ t: 'ex', k: 'bres', pid: p.id, b: s.rolls.length, mask: sim.standing().join('') }); }
        if (s.res) this.showResult(s);
        else if (sim.t > 9.5 + s.t * 0) { }
      }
    } else if (s.ph === 'show') {
      World.camTo(V3(B.HEAD - 2.3, 1.5, B.LZ + 0.55), V3(B.HEAD + 0.35, 0.15, B.LZ), 2, 40);
      if (s.mood) EB.mood(ath, dt, s.mood > 0); else ath.blendTo(POSES.ready, dt, 3);
      if (s.t > 1.8 && !s.next) { s.next = true; this.afterBall(s); }
    }
    // spectators can arrive at 'show' without their own sim finishing (missed messages): the result is authoritative
    if (s.res && s.ph !== 'show' && s.ph !== 'roll' && s.res.b === s.rolls.length) this.showResult(s);
    // HUD: one meter per phase (line, power, steer) and a short status
    const c = this.card;
    if (c) {
      c.speed(s.rolls.length ? bowlMarks(s.rolls) : '');
      const steering = s.ph === 'roll' && s.sim && !s.sim.b.gut && s.sim.b.x < BW.HEAD - 0.25;
      const want = s.ph === 'aim' ? 'aim' : s.ph === 'swing' ? 'pow' : steering ? 'steer' : null;
      if (want !== this.hud) {
        this.hud = want;
        if (want === 'aim') EB.meter(this, { kind: 'needle', zones: [{ from: BW_POCKET - 0.07, to: BW_POCKET + 0.07, cls: 'good' }, { from: BW_POCKET - 0.025, to: BW_POCKET + 0.025, cls: 'perfect' }], label: 'Line', ticks: [0.5] });
        else if (want === 'pow') EB.meter(this, { kind: 'bar', zones: [{ from: 0, to: BW_PG[0], cls: 'cold' }, { from: BW_PG[0], to: BW_PG[1], cls: 'good' }, { from: BW_PP[0], to: BW_PP[1], cls: 'perfect' }, { from: BW_PG[1], to: 1, cls: 'bad' }], label: 'Power' });
        else if (want === 'steer') { const z = []; [-0.065, 0.065].forEach(c => { const m = (c + BW_SR) / (2 * BW_SR); z.push({ from: m - 0.03 / (2 * BW_SR), to: m + 0.03 / (2 * BW_SR), cls: 'good' }, { from: m - 0.012 / (2 * BW_SR), to: m + 0.012 / (2 * BW_SR), cls: 'perfect' }); }); EB.meter(this, { kind: 'needle', zones: z, label: 'Pocket', ticks: [0.5] }); }
        else if (this.mtr) { this.mtr.destroy(); this.mtr = null; }
      }
      const M = this.mtr;
      if (want === 'aim' && M) { M.set(s.u); c.status(''); }
      else if (want === 'pow' && M) { M.set(s.u).value(Math.round(s.u * 100) + '%'); c.status(''); }
      else if (want === 'steer' && M) { M.set(clamp((this.arrival(s.sim) - BW.LZ + BW_SR) / (2 * BW_SR), 0, 1)); c.status(''); }
      else c.status(s.ph === 'show' && s.msg ? s.msg : '');
    }
  }
  /* where the ball will cross the head pin row if the steer stays as it is (drives the Pocket meter) */
  arrival(sim) {
    const b = sim.b, t = Math.max(0, BW.HEAD - b.x) / Math.max(1, b.vx), ts = Math.max(0, BW.HEAD - 0.25 - b.x) / Math.max(1, b.vx);
    return b.z + b.vz * t + 0.5 * sim.steer * BW.STEER * ts * ts + (b.x > BW.XH ? 0.5 * sim.hook * t * t : 0);
  }
  showResult(s) {
    const m = s.res, after = m.mask.split('').map(Number);
    const n = s.standing.reduce((a, b) => a + b, 0) - after.reduce((a, b) => a + b, 0);
    // snap to the official pinfall (only matters if a device's physics drifted)
    if (s.sim) s.sim.p.forEach((q, i) => { if (after[i] && q.st !== 0) { const m2 = this.pins[i]; m2.visible = true; m2.position.set(BW.PINS[i][0], 0.11, BW.PINS[i][1]); m2.rotation.set(0, 0, 0); m2.inner.rotation.set(0, 0, 0); m2.inner.position.y = 0; } });
    this.pins.forEach((m2, i) => { if (!after[i] && m2.visible && (!s.sim || s.sim.p[i].st === 0)) { m2.inner.rotation.z = -Math.PI / 2; m2.inner.position.y = 0.05; } });
    s.rolls.push(n); s.after = after; s.ph = 'show'; s.t = 0; s.next = false; this.ball.visible = false; this.dots.visible = false;
    const first = s.rolls.length === 1 || (s.last && (s.rolls[s.rolls.length - 2] === 10 || bowlNext(s.rolls.slice(0, -1), true) === 'full'));
    const left = after.reduce((a, b) => a + b, 0);
    let msg, cls = 'gold', mood = 1;
    if (first && n === 10) { msg = 'Strike'; Audio2.cheer(1.4); World.excite(1); EB.flash('rgba(255,220,120,0.3)', 200); EB.shake(0.18, 0.3); EB.fireworks(3, BW.HEAD, BW.LZ); }
    else if (!first && left === 0) { msg = 'Spare'; Audio2.cheer(1.0); World.excite(0.8); }
    else if (n === 0) { msg = s.sim && s.sim.b.gut ? 'Gutter' : 'Miss'; cls = 'red'; mood = -1; EB.snd('aww'); }
    else if (first && left >= 2 && this.split(after)) { msg = 'Split'; cls = 'red'; mood = 0; Audio2.ooh(); }
    else { msg = n + (n === 1 ? ' pin' : ' pins'); cls = 'white'; mood = 0; }
    s.mood = mood; s.msg = `<b>${msg}</b>`;
    if (cls === 'white') EB.judge(s.p, n >= 7 ? 'good' : 'miss', msg);
    else EB.big(msg, cls, msg === 'Split' ? n + ' pins' : '', 1500);
    this.trailFx.stop();
  }
  split(after) {
    // head pin down and two standing pins with an empty pin spot between them (same row or adjacent rows)
    if (after[0]) return false;
    const up = after.map((v, i) => v ? i : -1).filter(i => i >= 0);
    for (const a of up) for (const b of up) if (a < b) { const za = BW.PINS[a][1], zb = BW.PINS[b][1], xa = BW.PINS[a][0], xb = BW.PINS[b][0]; if (Math.abs(za - zb) > BW.SP * 1.4 && Math.abs(xa - xb) < BW.ROW * 1.5) { const mid = BW.PINS.findIndex(q => Math.abs(q[1] - (za + zb) / 2) < 0.02 && q[0] >= Math.min(xa, xb) - 0.01 && q[0] <= Math.max(xa, xb) + BW.ROW + 0.01); if (mid < 0 || !after[mid]) return true; } }
    return false;
  }
  afterBall(s) {
    const nx = bowlNext(s.rolls, s.last), p = s.p;
    if (nx === 'end') {
      s.ph = 'done';
      const tot = bowlTotal(p.att.concat([s.rolls]));
      TV.lower(pFlag(p), p.name, 'Frame ' + (this.turnN + 1) + ': ' + bowlMarks(s.rolls) + ' · total ' + tot, 2000);
      if (this.ctx.isOwner(p)) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: s.rolls.slice(), ok: true });
      return;
    }
    s.standing = nx === 'full' ? [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] : s.after;
    this.rack(s.standing, nx === 'full');
    this.newBall(s);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || !['aim', 'spin', 'swing'].includes(s.ph)) return {}; return { [s.p.id]: [BW_PH.indexOf(s.ph), +s.u.toFixed(3), +s.tz.toFixed(3)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || !['aim', 'spin', 'swing'].includes(s.ph)) return; const ph = BW_PH[a[0]]; if (['aim', 'spin', 'swing'].includes(ph)) { if (ph !== s.ph) s.t = 0; s.ph = ph; s.u = a[1]; if (ph !== 'aim') s.tz = a[2]; } }
  replay() { return false; }
  dispose() { super.dispose(); if (this.mtr) this.mtr.destroy(); this.trailFx.dispose(); EB.free(this.objs); removeEventListener('keydown', this.onKey); removeEventListener('keyup', this.onKey); removeEventListener('pointermove', this.onMove); removeEventListener('pointerdown', this.onDown); removeEventListener('pointerup', this.onUp); removeEventListener('pointercancel', this.onUp); }
}

EVENTS.bowling = { name: 'Bowling', icon: '🎳', desc: 'Lock your line, hit the power, steer the ball. 5 frames.', make: (p, s, c) => new BowlEv(p, s, c), order: 'desc', unit: 'pins', fmt: v => v + ' pins',
  tv: { cols: [{ h: 'FRAMES', cls: 'num', w: 150 }, { h: 'SCORE', cls: 'tot', w: 64 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val : r.note, r.pts || 0] } };
PROGRAMS.skill.ev.push('bowling'); PROGRAMS.skill.name = 'Skills Day - 5 events'; PROGRAMS.skill.desc = 'Archery, trap shooting, vault, weightlifting and bowling.';
PROGRAMS.grand.ev.splice(PROGRAMS.grand.ev.indexOf('trap'), 0, 'bowling'); PROGRAMS.grand.name = 'Grand Games - all 18 events';
