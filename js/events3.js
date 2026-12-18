'use strict';
/* ============================================================
   EVEN MORE EVENTS: trap shooting, gymnastics vault, speed climbing
   (the 200 m and 400 m live in RaceEv)
   ============================================================ */
Object.assign(POSES, {
  gunAim: mkPose({ twist: 0.25, head: 0.15, shL: 1.45, saL: 0.15, elL: 0.25, shR: 1.2, saR: 0.6, elR: 1.6 }),
  gunRest: mkPose({ shL: 0.6, elL: 1.2, shR: 0.4, elR: 1.3 }),
  vTuck: mkPose({ lean: 0.5, head: 0.3, thL: 2.2, thR: 2.2, knL: 2.3, knR: 2.3, shL: 1.0, shR: 1.0, saL: 0.2, saR: 0.2, elL: 1.4, elR: 1.4 }),
  vOpen: mkPose({ head: -0.1, shL: 2.9, shR: 2.9, saL: 0.15, saR: 0.15, elL: 0, elR: 0 }),
  vReach: mkPose({ lean: 0.6, head: 0.2, shL: 2.7, shR: 2.7, saL: 0.15, saR: 0.15, elL: 0, elR: 0, thL: -0.2, thR: -0.2 }),
  vStick: mkPose({ rootY: -0.25, lean: 0.25, thL: 0.7, thR: 0.7, knL: 1.0, knR: 1.0, anL: -0.3, anR: -0.3, shL: 2.6, shR: 2.6, saL: 0.5, saR: 0.5, elL: 0, elR: 0 }),
  vFall: mkPose({ rootY: -0.75, lean: -0.3, thL: 1.6, thR: 1.6, knL: 0.6, knR: 0.6, shL: 0.3, shR: 0.3, saL: 1.1, saR: 1.1 }),
  climbReady: mkPose({ head: 0.3, shL: 2.6, shR: 1.2, elL: 0.4, elR: 1.4, thL: 0.6, knL: 1.0, thR: 0.1, knR: 0.2 })
});

const SITES3 = {
  trap: { x: 38, z: 4, hx: 53 },          // shooting station; trap house in front (+x)
  vault: { z: 27, start: -58, board: -34 }, // runway along +x
  climb: { z: -33, x0: 26.3, dx: 2.6, H: 15 } // wall faces +z
};

(() => {
  const S = World.scene;
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; S.add(m); return m; };
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 });
  // trap: concrete pad + low trap house
  const T = SITES3.trap;
  add(new THREE.BoxGeometry(2.4, 0.06, 2.4), mat(0x8d8a84), T.x, 0.03, T.z);
  add(new THREE.BoxGeometry(2.4, 0.9, 3.2), mat(0x3d6b3a), T.hx, 0.45, T.z);
  // vault: runway, springboard, table, landing mat
  const V = SITES3.vault;
  add(new THREE.BoxGeometry(V.board - V.start, 0.03, 1.1), mat(0x2b4c9b), (V.start + V.board) / 2, 0.015, V.z);
  const sb = add(new THREE.BoxGeometry(1.2, 0.12, 0.6), mat(0xe8e2d0), V.board, 0.12, V.z); sb.rotation.z = 0.12;
  add(new THREE.CylinderGeometry(0.09, 0.25, 1.1, 10), mat(0x30343a), V.board + 1.3, 0.55, V.z);
  const top = add(new THREE.BoxGeometry(1.2, 0.22, 0.95), mat(0x1d4fb8), V.board + 1.3, 1.24, V.z);
  top.geometry.translate(0, 0, 0);
  add(new THREE.BoxGeometry(8, 0.2, 2.6), mat(0x2e6fd1), V.board + 6.4, 0.1, V.z);
  // climbing wall: 8 lanes, 15 m, small holds, two big dyno holds per lane, buzzer pads
  const C = SITES3.climb, W = C.dx * 8 + 1;
  // muted slate panels (a calm backdrop in wide shots) with faint bolt holes; the holds carry the colour
  const tex = World.ctex(256, 512, (g, w, h) => {
    g.fillStyle = '#5c6676'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) { g.fillStyle = ((x + y) / 64) % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)'; g.fillRect(x, y, 64, 64); }
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.35)'; for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 1.2, 0, 7); g.fill(); }
  }, 4, 2);
  const wx = C.x0 + C.dx * 3.5;
  add(new THREE.BoxGeometry(W, C.H + 0.6, 0.3), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 }), wx, (C.H + 0.6) / 2, C.z - 0.15);
  add(new THREE.BoxGeometry(W + 2, 0.3, 4), mat(0x2b2f36), wx, 0.15, C.z + 2);
  const holdG = new THREE.DodecahedronGeometry(0.09, 0), holds = new THREE.InstancedMesh(holdG, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }), 8 * 30), dummy = new THREE.Object3D(), hc = new THREE.Color();
  let k = 0;
  for (let l = 0; l < 8; l++) for (let i = 0; i < 30; i++) { dummy.position.set(C.x0 + l * C.dx + (i % 2 ? 0.35 : -0.35) + Math.sin(i * 7.3) * 0.15, 0.4 + i * 0.5, C.z + 0.04); dummy.rotation.set(i, i * 2, 0); dummy.updateMatrix(); holds.setColorAt(k, hc.setHex(i % 5 === 4 ? 0xf2f2ee : 0xe4572e)); holds.setMatrixAt(k++, dummy.matrix); }
  holds.castShadow = true; S.add(holds);
  const dyn = mat(0xffd23f); World.climbPads = [];
  for (let l = 0; l < 8; l++) {
    [5, 10].forEach(h => add(new THREE.BoxGeometry(0.5, 0.22, 0.16), dyn, C.x0 + l * C.dx, h, C.z + 0.08));
    const pad = add(new THREE.BoxGeometry(0.55, 0.4, 0.1), new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0x000000 }), C.x0 + l * C.dx, C.H + 0.1, C.z + 0.06);
    World.climbPads.push(pad);
    // lane number
    const n = World.ctex(64, 64, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 48px Arial'; g.textAlign = 'center'; g.fillText(String(l + 1), w / 2, 48); });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), new THREE.MeshStandardMaterial({ map: n, transparent: true })); s.position.set(C.x0 + l * C.dx, 0.9, C.z + 0.02); S.add(s);
  }
})();

function makeGun() {
  const g = new THREE.Group(), dark = new THREE.MeshStandardMaterial({ color: 0x222428, metalness: 0.7, roughness: 0.3 });
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.75, 6).rotateX(Math.PI / 2), dark); b.position.z = 0.3; g.add(b);
  const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.4), new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.6 })); st.position.z = -0.2; g.add(st);
  return g;
}
function makeClay() { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.13, 0.05, 16), new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6, emissive: 0x401000 })); m.castShadow = true; return m; }

/* ============================================================
   TRAP SHOOTING: 2 rounds of 5 clays. TAP calls "PULL!", ACTION
   fires (2 shots per clay). The sight swings around the clay.
   ============================================================ */
const TRAP_N = 5;
const TRAP_HIT = 1.0;                       // hit cone (degrees of sight offset)
class TrapEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.key = 'trap'; this.name = 'TRAP SHOOTING'; this.actName = 'FIRE'; this.turnLimit = 45000; this.S = SITES3.trap;
    this.order = []; for (let n = 0; n < 2; n++) parts.forEach(p => this.order.push({ pid: p.id, n, seed: (this.rnd() * 1e9) | 0 }));
    this.objs = []; this.clay = makeClay(); this.clay.visible = false; World.scene.add(this.clay); this.objs.push(this.clay);
    this.trailFx = EB.trail(this.clay, 0xff8a3a, { width: 0.05, n: 18 }); this.trailFx.stop();
    this.gun = makeGun();
    this.xh = document.createElement('div'); this.xh.id = 'xhair'; this.xh.className = 'hidden'; document.body.appendChild(this.xh);
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.up = new THREE.Vector3(0, 1, 0); this.eye = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen('TRAP', parts.map(p => [p.name, '']), '2 rounds x 5 clays · 2 shots per clay');
    const s = this.S;
    World.camTo(V3(s.x - 4, 2.4, s.z + 5), V3(s.hx, 1, s.z), 2, 44); World.camSnap();
    this.playIntro({ x: (s.x + s.hx) / 2, z: s.z, a0: -2.2, sub: '2 rounds of 5 clays · most hits wins',
      sweep: { fov: 34, p0: V3(s.hx + 4, 1.2, s.z - 4), p1: V3(s.hx + 2, 1.4, s.z - 3), l0: V3(s.hx, 0.6, s.z), l1: V3(s.x, 1.2, s.z) },
      wide: { fov: 40, p0: V3(s.x - 6, 2.4, s.z - 6), p1: V3(s.x - 5, 2.2, s.z - 5), l0: V3(s.x - 3, 1.0, s.z - 2), l1: V3(s.x - 3, 1.1, s.z - 2) } });
  }
  nextTurn() { return this.order.shift() || null; }
  turnLabel(m) { return 'Round ' + (m.n + 1) + ' of 2 · 5 clays'; }
  sideVal(p) { const a = p.att.filter(v => v != null); return a.length ? a.join(' + ') + ' = ' + a.reduce((x, y) => x + y, 0) : '-'; }
  recordAtt(p) { p.best = p.att.reduce((x, y) => x + (y || 0), 0); }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.att.length ? p.best || 0 : null, note: p.att.length ? '' : 'NM', att: p.att.map(v => v == null ? 0 : v).join(' + ') })); }
  delayFor() { return 1800; }
  quickAtt(p) { const sk = EB.botForm(this, p); let h = 0; for (let i = 0; i < TRAP_N; i++) if (this.rnd() < 0.42 + 0.52 * sk) h++; return { val: h, ok: true }; }
  skipText(m) { return m.val + ' / ' + TRAP_N; }
  lineup() { this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.S.x - 3 - (i % 4) * 1.0, 0, this.S.z - 3 - Math.floor(i / 4)); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; }); }
  clayParams(seed) { const r = mulberry(seed), out = []; for (let i = 0; i < TRAP_N; i++) out.push({ vx: 13 + r() * 4, vy: 12 + r() * 3, vz: (r() - 0.5) * 14, p1: r() * 6, p2: r() * 6, p3: r() * 6 }); return out; }
  beginAttempt(p, m) {
    this.lineup();
    const s = this.st = { p, ph: 'wait', i: 0, ct: 0, wt: 0, shots: 0, hits: 0, C: this.clayParams(m.seed || 1), res: [], streak: 0, kick: 0 };
    p.ath.g.position.set(this.S.x, 0, this.S.z); p.ath.face(Math.PI / 2); p.ath.setPose(POSES.gunRest);
    if (this.gun.parent) this.gun.parent.remove(this.gun);
    p.ath.aR.wr.add(this.gun); this.gun.position.set(0, -0.05, 0.05); this.gun.rotation.set(-Math.PI / 2, 0, 0);
    this.clay.visible = false;
    if (p.brain) { const sk = EB.botForm(this, p); p.brain.sk = sk; p.brain.pull = 0.8 + this.rnd() * 0.8; }
    EB.hintOnce(this, p, 'pull', '{TAP} to call Pull · {ACTION} to fire');
  }
  clayPos(c, t, out) { const S = this.S; return out.set(S.hx - 0.6 + c.vx * t, 0.9 + c.vy * t - 4.9 * t * t, S.z + c.vz * t); }
  /* how far the sight is off the clay (degrees): it swings wide at first and settles; the fast wobble is small so tracking is fair */
  sway(c, t) { const A = 0.8 + 2.4 * Math.exp(-1.5 * t); return [A * (Math.sin(1.9 * t + c.p1) + 0.25 * Math.sin(4.3 * t + c.p2)), A * 0.7 * (Math.sin(2.3 * t + c.p3) + 0.22 * Math.sin(3.7 * t + c.p1))]; }
  input(p, kind, down) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap' && s.ph === 'wait' && this.tt > 0.6 && !Cine.active) { if (!s.pullSent) { s.pullSent = s.i + 1; this.ctx.send({ t: 'ex', k: 'pull', pid: p.id, i: s.i }); } }
    else if (kind === 'tap' && s.ph === 'gap' && this.ctx.isLocalHuman(p)) s.bufPull = true;     // call early: the next clay goes as soon as it is loaded
    else if (kind === 'act' && s.ph === 'fly') this.fire(s);
  }
  fire(s) {
    if (s.shots >= 2 || s.ph !== 'fly' || s.firing) return;
    const c = s.C[s.i], [ox, oy] = this.sway(c, s.ct), d = Math.hypot(ox, oy), hit = d < TRAP_HIT;
    s.firing = true; this.ctx.send({ t: 'ex', k: 'fire', pid: s.p.id, i: s.i, hit: hit ? 1 : 0, ct: +s.ct.toFixed(3), d: +d.toFixed(2) });
  }
  msg2(m) {
    const s = this.st; if (m.t !== 'ex' || !s || s.p.id !== m.pid) return;
    if (m.k === 'pull' && s.ph === 'wait' && m.i === s.i) { s.ph = 'fly'; s.ct = 0; s.shots = 0; this.clay.visible = true; this.trailFx.start(); Audio2.say && Audio2.say('Pull'); EB.snd('whoosh', 0.8); EB.shake(0.03, 0.1); }
    else if (m.k === 'fire' && m.i === s.i && s.ph === 'fly') {
      s.firing = false; s.shots++; Audio2.gun(); s.kick = 1;
      EB.shake(0.14, 0.14); EB.flash('rgba(255,230,180,0.18)', 70);
      s.p.ath.handPos(false, this.v); EB.dust(this.v.x + 0.5, this.v.y + 0.1, this.v.z, 3, 0xb8b8b8, { speed: 0.6, size: 0.18, life: 0.7, dx: 1.5 });
      if (m.hit) {
        s.hits++; s.res[s.i] = 1; s.streak++;
        this.clay.getWorldPosition(this.v);
        // the clay shatters: orange shards, black pitch dust and a puff
        EB.shards(this.v.x, this.v.y, this.v.z, 26, [0xff6a1a, 0xff8a3a, 0x2a1a10], { speed: 5, size: 0.06, life: 1.4, dx: 4 });
        EB.dust(this.v.x, this.v.y, this.v.z, 8, 0xff8a40, { speed: 2.4, size: 0.5, life: 0.9, up: 0.4, dx: 3 });
        World.puff.burst(this.v.x, this.v.y, this.v.z, 0xff6a1a);
        this.clay.visible = false; this.trailFx.stop();
        const g = s.shots === 1 ? (m.d != null && m.d < 0.45 ? 'perfect' : 'great') : 'good';
        EB.judge(s.p, g, g === 'perfect' ? 'Smoked' : null); EB.combo(s.p, s.streak);
        EB.snd('impact', 0.35); EB.hitstop(55); if (this.ctx.isLocalHuman(s.p)) EB.slowmo(0.4, 0.35);
        World.excite(0.55); this.endClay(s);
      } else if (s.shots >= 2) { EB.judge(s.p, 'miss'); s.streak = 0; EB.combo(s.p, 0); }
    }
  }
  endClay(s) {
    s.ph = 'gap'; s.wt = 0; if (s.res[s.i] == null) s.res[s.i] = 0; s.i++;
    if (s.i >= TRAP_N) {
      s.ph = 'done'; const p = s.p; p.lastOk = s.hits >= 3; this.trailFx.stop();
      EB.big(s.hits + ' / ' + TRAP_N, s.hits >= 4 ? 'gold' : s.hits >= 2 ? 'green' : 'red', s.hits === TRAP_N ? 'Perfect round' : '', 1500);
      if (s.hits === TRAP_N) { Audio2.cheer(1.2); World.excite(0.9); EB.fireworks(3, this.S.hx, this.S.z); } else if (s.hits <= 1) EB.snd('aww');
      if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: s.hits, ok: true }); }, 1400);
    }
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) { this.xh.classList.add('hidden'); return; }
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), S = this.S;
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(POSES.ready, dt, 3); });
    if (s.ph === 'wait') { s.wt += dt; if (owned && (p.brain ? s.wt > p.brain.pull : s.wt > 3.5 || s.bufPull) && !s.pullSent) { s.bufPull = false; s.pullSent = s.i + 1; this.ctx.send({ t: 'ex', k: 'pull', pid: p.id, i: s.i }); } }
    if (s.pullSent && s.pullSent !== s.i + 1) s.pullSent = 0;
    if (s.ph === 'gap') { s.wt += dt; if (s.wt > 0.9) { s.ph = 'wait'; s.wt = 0; this.clay.visible = false; if (p.brain) p.brain.pull = 0.7 + this.rnd() * 0.8; } }
    const c = s.C[Math.min(s.i, TRAP_N - 1)];
    let inCone = false;
    if (s.ph === 'fly') {
      s.ct += dt;
      this.clayPos(c, s.ct, this.clay.position); this.clay.rotation.x += dt * 9;
      const sw = this.sway(c, s.ct), d = Math.hypot(sw[0], sw[1]); inCone = d < TRAP_HIT;
      if (owned && p.brain && !s.firing && s.shots < 2) {
        // each shot is decided by skill: a "good" shot waits for the sight, a bad one is snatched off-target
        if (s.plan !== s.i * 2 + s.shots) { s.plan = s.i * 2 + s.shots; s.good = this.rnd() < 0.3 + 0.45 * (p.brain.sk || p.skill); s.react = 0.06 + this.rnd() * 0.12; s.seen = null; }
        if (s.good) { if (d < 0.8) { if (s.seen == null) s.seen = s.ct; if (s.ct > 0.35 && s.ct - s.seen >= s.react) this.fire(s); } else s.seen = null; }
        else if (s.ct > 0.35 && d > 1.25) this.fire(s);
        if (s.ct > 1.7 + s.shots * 0.4) this.fire(s);
      }
      if (s.ct > 2.6 || this.clay.position.y < 0) { this.clay.visible = false; this.trailFx.stop(); if (owned && !s.endSent) { s.endSent = s.i + 1; this.ctx.send({ t: 'ex', k: 'lost', pid: p.id, i: s.i }); } }
    }
    if (s.endSent && s.endSent !== s.i + 1) s.endSent = 0;
    s.kick = Math.max(0, s.kick - dt * 7);
    // camera = the gun: look at the clay, offset by the sight's swing; recoil kicks it up
    const eye = this.eye.set(S.x - 0.9, 1.95, S.z - 0.35);
    if (s.ph === 'fly' && this.clay.visible) {
      const [ox, oy] = this.sway(c, s.ct); this.v.copy(this.clay.position).sub(eye); const d = this.v.length(); this.v.normalize();
      this.v2.crossVectors(this.v, this.up).normalize();
      const look = this.look.copy(this.clay.position).addScaledVector(this.v2, d * Math.tan(ox * DEG)).addScaledVector(this.up, d * Math.tan((oy + 2.2 * s.kick) * DEG));
      World.setCam(eye, look, 26);
      ath.blendTo(POSES.gunAim, dt, 10);
      ath.g.rotation.y = Math.atan2(look.x - S.x, look.z - S.z);
    } else if (s.ph !== 'done') { EB.cam(eye.x, eye.y, eye.z, S.hx + 18, 6 + 2 * s.kick, S.z, 3, 40); ath.blendTo(POSES.gunAim, dt, 5); ath.g.rotation.y = Math.PI / 2; }
    else { EB.cam(S.x + 3, 1.8, S.z - 3, S.x, 1.3, S.z, 2, 42); EB.mood(ath, dt, s.hits >= 3); }
    const showX = s.ph === 'fly' && this.clay.visible;
    this.xh.classList.toggle('hidden', !showX);
    // the sight lights up while the clay is inside the hit cone
    if (showX && inCone !== this._inCone) { this._inCone = inCone; this.xh.style.borderColor = inCone ? '#ffd34d' : ''; this.xh.style.boxShadow = inCone ? '0 0 0 2px #000, 0 0 18px #ffd34d' : ''; this.xh.style.transform = inCone ? 'scale(0.85)' : ''; }
    const cd = this.card;
    if (cd) {
      cd.meterShow(false); cd.speed(s.hits + ' / ' + TRAP_N);
      cd.status(s.res.map(v => v ? '🟠' : '⚫').join('') + '⚪'.repeat(Math.max(0, TRAP_N - s.res.length)) + (s.ph === 'fly' ? ' &nbsp;' + '▮'.repeat(2 - s.shots) : ''));
    }
  }
  packState() { return {}; }
  applyState() { }
  replay() { return false; }
  dispose() { super.dispose(); this.xh.remove(); this.trailFx.dispose(); EB.free(this.objs.concat([this.gun])); }
}
/* a clay that fell without being hit is ended by its owner */
TrapEv.prototype.msg2 = (function (orig) { return function (m) { if (m.t === 'ex' && m.k === 'lost') { const s = this.st; if (s && s.p.id === m.pid && s.ph === 'fly' && s.i === m.i) { if (!s.shots) EB.judge(s.p, 'miss'); s.streak = 0; EB.combo(s.p, 0); this.endClay(s); } return; } orig.call(this, m); }; })(TrapEv.prototype.msg2);

/* ============================================================
   GYMNASTICS VAULT: run in rhythm, ACTION on the springboard,
   then HOLD ACTION to tuck and flip, let go to open up and land
   upright. 2 vaults, best score counts (difficulty + execution).
   ============================================================ */
const VLT_PH = ['ready', 'run', 'wait', 'pre', 'air', 'land'];
const VLT_W = { P: 0.25, G: 0.5, O: 1.0 };   // landing windows: radians off upright (stuck / clean / on your feet)
class VaultEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.key = 'vault'; this.name = 'VAULT'; this.actName = 'SPRING · HOLD to flip'; this.V = SITES3.vault; this.z = this.V.z; this.B = this.V.board;
    this.order = []; for (let n = 0; n < 2; n++) parts.forEach(p => this.order.push({ pid: p.id, n }));
    this.objs = []; this.extras = [];
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen('VAULT', parts.map(p => [p.name, '']), '2 vaults each · best score counts');
    const B = this.B, z = this.z;
    World.camTo(V3(B - 3, 2.2, z - 8), V3(B + 2, 1.2, z), 2, 45); World.camSnap();
    this.playIntro({ x: B, z, a0: -0.8, sub: '2 vaults · difficulty + execution',
      sweep: { fov: 34, p0: V3(B + 6, 1.0, z - 3), p1: V3(B + 4, 1.4, z - 2.5), l0: V3(B + 1.3, 1.2, z), l1: V3(B, 1.0, z) },
      wide: { fov: 40, p0: V3(this.V.start - 4, 2.4, z - 5), p1: V3(this.V.start - 3, 2.2, z - 4), l0: V3(this.V.start + 1, 1.0, z + 3), l1: V3(this.V.start + 1, 1.1, z + 3) } });
  }
  nextTurn() { return this.order.shift() || null; }
  turnLabel(m) { return 'Vault ' + (m.n + 1) + ' of 2'; }
  sideVal(p) { const a = p.att.map(v => v == null ? 'X' : v.toFixed(3)); return a.length ? a.join(' · ') : '-'; }
  recordAtt(p, m) { if (m.val != null && (p.best == null || m.val > p.best)) p.best = m.val; }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.best, note: p.best == null ? 'NM' : '', att: p.att.map(v => v == null ? 'X' : v.toFixed(3)).join('  ') })); }
  delayFor(m) { return m.ok ? 4800 : 2400; }
  quickAtt(p) { const sk = EB.botForm(this, p), n = this.rnd() < sk * 0.8 ? 2 : 1, e = Math.abs((this.rnd() - 0.5) * 1.6 * (1.15 - sk)); const sc = this.score(n, e, 0.75 + 0.25 * sk); return { val: sc.total, ok: true }; }
  skipText(m) { return m.val.toFixed(3); }
  score(n, e, q) { const D = n < 1 ? 1.5 : 2.4 + 1.6 * Math.min(n, 3); let E = 9.6 - 4 * e - 1.2 * (1 - q); if (e < 0.25) E += 0.2; if (e > 1.0) E -= 2.5; E = clamp(E, 0, 10); return { D: +D.toFixed(1), E: +E.toFixed(3), total: +(D + E).toFixed(3) }; }
  lineup() { this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.V.start - 3 + (i % 4) * 1.1, 0, this.z + 3 + Math.floor(i / 4) * 1.1); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; p.ath.pose.pitch = 0; p.ath.apply(); }); }
  beginAttempt(p, m) {
    this.lineup();
    const s = this.st = { p, ph: 'ready', x: this.V.start, v: 0, pitch: 0, hy: 1.0, hx: 0, tuck: false, at: 0, netX: this.V.start, netV: 0, netT: 0 };
    rhyReset(s);
    p.ath.g.position.set(this.V.start, 0, this.z); p.ath.face(Math.PI / 2); p.ath.setPose(POSES.ready);
    this.rec = new Rec([p.ath], this.extras);
    if (p.brain) { p.brain.reset(1.2); const sk = EB.botForm(this, p); p.brain.tk = this.B + (this.rnd() - 0.5) * 0.9 * (1.2 - sk); p.brain.n = this.rnd() < sk * 0.85 ? (this.rnd() < sk * 0.35 ? 3 : 2) : 1; p.brain.err = (this.rnd() - 0.5) * 1.4 * (1.15 - sk); }
    this.hud = null; this.combo = 0;
    EB.hintOnce(this, p, 'run', 'Tap {TAP} in rhythm · {ACTION} on the board');
  }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p)) return;
    if (kind === 'tap' && down && (s.ph === 'ready' || s.ph === 'run')) {
      if (s.ph === 'ready' && (this.tt < 0.6 || Cine.active)) return; s.ph = 'run'; rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002));
      if (this.ctx.isLocalHuman(p)) { Audio2.tap(); const n = rhyNeedle(s, this.tt), inG = n >= RHY.G0 && n <= RHY.G1; this.combo = inG ? this.combo + 1 : 0; if (this.combo >= 4) EB.combo(p, this.combo); if (this.mtr && this.mtr.h) EB.pulse(this.mtr.h.el, 1.02); }
    }
    else if (kind === 'act' && down && s.ph === 'run') { if (s.x > this.B - 3.5) this.spring(s); else if (this.ctx.isLocalHuman(p)) { EB.snd('tick'); if (this.mtr) this.mtr.flash('miss'); } }
    else if (kind === 'act' && (s.ph === 'air' || s.ph === 'pre')) s.tuck = !!down;
  }
  spring(s, balk) {
    if (s.ph !== 'run') return;
    s.q = balk ? 0 : clamp(1 - Math.abs(s.x - this.B) / 0.9, 0, 1);
    s.vy = 3.0 + 2.2 * clamp(s.v / 8.6, 0, 1.05) * (0.45 + 0.55 * s.q); s.vx = 1.2 + 0.25 * s.v; s.at = 0; s.balk = !!balk;
    s.ph = balk ? 'land' : 'pre'; s.tuck = !balk && !s.p.cpu; this.rec.mark('rel'); Audio2.thud();
    if (balk) { this.landed(s, true); return; }
    // the springboard bangs, chalk flies; the judgement is about the board contact
    const g = s.q >= 0.9 ? 'perfect' : s.q >= 0.7 ? 'great' : s.q >= 0.4 ? 'good' : 'miss';
    EB.judge(s.p, g); if (this.mtr) this.mtr.flash(g);
    EB.snd('impact', 0.5); EB.shake(0.08, 0.15); EB.dust(this.B, 0.15, this.z, 6, 0xf4f4f4, { speed: 1, size: 0.25, life: 0.8 });
    if (g === 'perfect') EB.hitstop(60);
    EB.hintOnce(this, s.p, 'flip', 'Hold {ACTION} to flip · let go to land');
  }
  landed(s, balk) {
    const n = Math.round(s.pitch / (Math.PI * 2)), e = Math.abs(s.pitch - n * Math.PI * 2);
    const sc = balk ? { D: 0, E: 0, total: 0 } : this.score(n, e, s.q);
    s.sc = sc; s.fall = !balk && e > 1.0; s.ph = 'land'; s.at = 0; this.rec.mark('land'); s.e = e; s.n = n;
    if (this.ctx.isOwner(s.p)) this.ctx.send({ t: 'ex', k: 'vland', pid: s.p.id, total: sc.total, D: sc.D, E: sc.E, fall: s.fall ? 1 : 0, balk: balk ? 1 : 0, n, e: +e.toFixed(3) });
  }
  msg2(m) {
    if (m.t !== 'ex' || m.k !== 'vland') return;
    const s = this.st; if (!s || s.p.id !== m.pid || s.shown) return; s.shown = true;
    s.sc = { D: m.D, E: m.E, total: m.total }; s.fall = !!m.fall; s.ph = 'land'; s.at = 0;
    const p = s.p; p.lastOk = !m.fall && !m.balk;
    // landing: how upright you came down decides the execution bonus
    if (!m.balk) {
      const lx = (s.hx || this.B + 4) - 0.2;
      const g = m.fall ? 'miss' : m.e != null ? EB.grade(m.e, VLT_W.P, VLT_W.G, VLT_W.O) : m.E >= 9.3 ? 'perfect' : m.E >= 8.5 ? 'great' : 'good';
      EB.judge(p, g, m.fall ? 'Fall' : g === 'perfect' ? 'Stuck' : null);
      EB.dust(lx, 0.2, this.z, m.fall ? 10 : 7, 0xf4f4f4, { speed: 1.3, size: 0.35, up: 0.5 });
      EB.shake(m.fall ? 0.3 : 0.14, 0.22); EB.snd('impact', m.fall ? 0.8 : 0.5);
      if (g === 'perfect') { EB.hitstop(90); EB.flash('rgba(255,220,120,0.2)', 150); if (m.n >= 2) EB.fireworks(3, this.B + 4, this.z); }
    }
    EB.big(m.balk ? 'Balk' : m.fall ? 'Fall' : m.total.toFixed(3), m.balk || m.fall ? 'red' : 'gold', m.balk ? '' : `D ${m.D.toFixed(1)} + E ${m.E.toFixed(3)}`, 1800);
    if (!m.balk) setTimeout(() => { if (!this.dead && this.st === s) TV.lower(pFlag(p), p.name, `D ${m.D.toFixed(1)} · E ${m.E.toFixed(3)} · ${m.n} salto${m.n === 1 ? '' : 's'}`, 2200); }, 600);
    if (!m.fall && !m.balk) { World.excite(0.85); Audio2.cheer(1.1); const lead = !this.parts.some(q => q !== p && (q.best || 0) >= m.total); if (lead || this.ctx.isLocalHuman(p)) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayVault(s); }, 1500); }
    else { EB.snd('aww'); World.excite(0.3); }
    if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: m.balk ? null : m.total, ok: !m.balk && !m.fall }); }, 1600);
  }
  placeHip(ath, hx, hy, pitch) { ath.pose.pitch = pitch; ath.apply(); ath.g.position.set(hx - Math.sin(pitch) * 0.97, hy - Math.cos(pitch) * 0.97, this.z); }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), B = this.B;
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned) {
      if (p.brain && this.tt > 1.0) {
        if (s.ph === 'ready') { s.ph = 'run'; p.brain.reset(this.tt); }
        if (s.ph === 'run') { for (const tt of p.brain.taps(this.tt, dt)) rhyTap(s, tt); if (s.x >= p.brain.tk) this.spring(s); }
        if (s.ph === 'pre' || s.ph === 'air') {
          // tuck until the remaining open rotation would land on the target number of saltos
          const tLeft = this.airLeft(s), target = p.brain.n * Math.PI * 2 + p.brain.err;
          s.tuck = s.pitch + 3.5 * tLeft < target;
        }
      }
      if (s.ph === 'run') { s.needle = rhyNeedle(s, this.tt); const r = rhySpeed(s, s.needle, 8.6, dt); if (r.ev && this.card) { this.card.flash(); Audio2.ooh(); } s.x += s.v * dt; if (s.x > B + 0.6) this.spring(s, true); }
      else if (s.ph === 'ready') { }
      if (s.ph === 'pre') {
        s.at += dt; const u = Math.min(1, s.at / 0.24);
        s.hx = s.x + 1.3 * u; s.hy = 1.0 + 0.6 * u; s.pitch = 1.1 * u;
        if (u >= 1) { s.ph = 'air'; s.at = 0; s.hx0 = s.hx; Audio2.whoosh(); }
      } else if (s.ph === 'air') {
        s.at += dt; s.pitch += (s.tuck ? 14 : 3.5) * dt;
        s.hx = s.hx0 + s.vx * s.at; s.hy = 1.6 + s.vy * s.at - 4.9 * s.at * s.at;
        if (!s.peak && s.vy - 9.8 * s.at < 0) { s.peak = true; if (this.ctx.isLocalHuman(p)) EB.slowmo(0.55, 0.45); }
        if (s.hy <= 1.0 && s.at > 0.2) this.landed(s);
      }
    } else if (s.ph === 'ready' || s.ph === 'run') {
      const age = Math.min(0.5, performance.now() / 1000 - s.netT); s.x += (s.netX + s.netV * age - s.x) * Math.min(1, dt * 8); s.v = s.netV;
    }
    // animation
    if (s.ph === 'ready') ath.blendTo(POSES.ready, dt, 4);
    else if (s.ph === 'run' || s.ph === 'wait') { ath.g.position.x = s.x; ath.g.position.y = 0; ath.run(dt, Math.max(s.v, 0.5), clamp(1 - (s.x - this.V.start) / 10, 0, 1) * 0.3); }
    else if (s.ph === 'pre' || s.ph === 'air') { ath.blendTo(s.ph === 'pre' ? POSES.vReach : s.tuck ? POSES.vTuck : POSES.vOpen, dt, s.tuck ? 16 : 10); this.placeHip(ath, s.hx, s.hy, s.pitch); }
    else if (s.ph === 'land') {
      s.at += dt;
      if (s.balk) { ath.blendTo(POSES.sad, dt, 4); ath.pose.pitch = 0; ath.apply(); }
      else {
        const lx = s.hx || B + 4;
        if (!s.wrapped) { s.wrapped = true; let w = ath.pose.pitch % (Math.PI * 2); if (w > Math.PI) w -= Math.PI * 2; if (w < -Math.PI) w += Math.PI * 2; ath.pose.pitch = w; }
        ath.blendTo(s.fall ? POSES.vFall : s.at > 1.2 ? POSES.cheer : POSES.vStick, dt, 8);
        ath.g.position.set(lx - 0.2, 0.2, this.z); ath.g.rotation.y = Math.PI / 2;
      }
    }
    // camera
    if (s.ph === 'run' && B - s.x > 6) World.camTo(V3(s.x - 5, 1.8, this.z - 2.2), V3(s.x + 6, 1.1, this.z), 4, 48);
    else if (s.ph !== 'ready') World.camTo(V3(B + 2, 2.4, this.z - 8.5), V3(B + 2.4, 1.6, this.z), 3, 46);
    else World.camTo(V3(this.V.start - 3, 2.2, this.z - 5), V3(this.V.start + 5, 1.0, this.z), 2, 45);
    // HUD: rhythm -> springboard window -> rotation dial (upright = gold, the middle)
    const c = this.card;
    if (c) {
      const left = B - s.x;
      const want = s.ph === 'ready' || (s.ph === 'run' && left > 3.2) ? 'rhy' : s.ph === 'run' ? 'board' : (s.ph === 'pre' || s.ph === 'air') ? 'rot' : null;
      if (want !== this.hud) {
        this.hud = want;
        if (want === 'rhy') EB.meter(this, { kind: 'needle', zones: EB.rhyZones(), label: 'Rhythm' });
        else if (want === 'board') EB.meter(this, { kind: 'needle', zones: EB.targetZones(3 / 3.8, 0.09 / 3.8, 0.27 / 3.8, 0.54 / 3.8), label: 'Board' });
        else if (want === 'rot') EB.meter(this, { kind: 'needle', zones: EB.targetZones(0.5, VLT_W.P / (2 * Math.PI), VLT_W.G / (2 * Math.PI), VLT_W.O / (2 * Math.PI), [{ from: 0, to: 0.5 - VLT_W.O / (2 * Math.PI), cls: 'bad' }, { from: 0.5 + VLT_W.O / (2 * Math.PI), to: 1, cls: 'bad' }]), label: 'Rotation' });
        else if (this.mtr) { this.mtr.destroy(); this.mtr = null; }
      }
      const M = this.mtr;
      c.speed((s.v * 3.6).toFixed(0) + ' km/h');
      if (want === 'rhy' && M) { M.set(s.needle || 0).value((s.v * 3.6).toFixed(0) + ' km/h'); c.status(s.ph === 'ready' ? '' : left.toFixed(1) + ' m'); }
      else if (want === 'board' && M) { M.set(clamp((s.x - (B - 3)) / 3.8, 0, 1)); c.status(''); }
      else if (want === 'rot' && M) { const f = ((s.pitch / (Math.PI * 2)) % 1 + 1) % 1; M.set(f < 0.5 ? 0.5 + f : f - 0.5).label(s.tuck ? 'Tuck' : 'Open').value((s.pitch / (Math.PI * 2)).toFixed(1) + ' saltos'); c.status(''); }
      else if (s.ph === 'land' && s.sc) c.status(`<b>${s.sc.total.toFixed(3)}</b> &nbsp;D ${s.sc.D.toFixed(1)} + E ${s.sc.E.toFixed(3)}`);
    }
  }
  dispose() { super.dispose(); if (this.mtr) this.mtr.destroy(); EB.free(this.objs); }
  airLeft(s) { if (s.ph === 'pre') return 0.6; const a = -4.9, b = s.vy, c = 0.6; const T = (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a); return Math.max(0, T - s.at); }
  replayVault(s) {
    const R = this.rec; if (R.marks.rel == null) return;
    Replay.play(R, R.marks.rel - 0.5, R.marks.land + 0.4, 0.4, u => ({ p: V3(this.B + 6 - u * 2, 1.4, this.z - 5.5 + u), l: V3(this.B + 3, 1.6, this.z), fov: 46 }), null);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || s.ph === 'land') return {}; return { [s.p.id]: [VLT_PH.indexOf(s.ph), +s.x.toFixed(2), +s.v.toFixed(2), +s.pitch.toFixed(2), +s.hx.toFixed(2), +s.hy.toFixed(2), s.tuck ? 1 : 0, +(s.needle || 0).toFixed(2)] }; }
  applyState(id, a) {
    const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || s.ph === 'land') return;
    s.ph = VLT_PH[a[0]] || s.ph; s.netX = a[1]; s.netV = a[2]; s.netT = performance.now() / 1000; s.pitch = a[3]; s.hx = a[4]; s.hy = a[5]; s.tuck = !!a[6]; s.needle = a[7];
  }
}

/* ============================================================
   SPEED CLIMBING: everyone races up a 15 m wall at once. Tap in
   rhythm to climb; press ACTION at each yellow dyno hold (5 m, 10 m)
   or slip back down.
   ============================================================ */
const CL_DYNO = [5, 10];
const CL_W = { P: 0.45, G: 0.75, O: 1.0, LATE: 0.15, EARLY: 1.6 };   // grab windows below the hold (m); presses further below than EARLY are ignored
class ClimbEv {
  constructor(parts, seed, ctx) {
    this.key = 'climb'; this.kind = 'climb'; this.parts = parts; this.ctx = ctx; this.rnd = mulberry(seed); this.C = SITES3.climb;
    this.name = 'SPEED CLIMBING'; this.phase = 'intro'; this.t = 0; this.raceT = 0; this.objs = [];
    parts.forEach((p, i) => {
      p.lane = i; p.r = { y: 0, v: 0, st: 'idle', fin: null, react: null, dy: 0, slip: 0, netY: 0, netV: 0, netT: 0, ph: Math.random() };
      rhyReset(p.r);
      p.ath.g.position.set(this.laneX(p), 0, this.C.z + 0.45); p.ath.face(Math.PI); p.ath.setPose(POSES.ready); p.ath.g.visible = true;
      if (p.cpu) p.brain = new Brain(p.skill, this.rnd);
    });
    World.climbPads.forEach(m => m.material.emissive.setHex(0x000000));
    this.cards = new Map(); this.mtrs = new Map(); this.glows = new Map();
    parts.forEach(p => {
      if (!ctx.isLocalHuman(p)) return;
      const c = new Card(p, ctx.keysHint(p, 'GRAB')); this.cards.set(p.id, c);
      // a crisp timing meter inside the card, and a glow on the next yellow hold in your lane
      if (window.FX && FX.meter) try { const h = FX.meter('eb_climb_' + p.id, { kind: 'needle', zones: EB.rhyZones(), label: 'Rhythm', parent: c.el, width: '100%' }); c.m.after(h.el); c.meterShow(false); this.mtrs.set(p.id, { h, mode: 'rhy' }); } catch (e) { }
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.12), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false }));
      gl.position.set(this.laneX(p), CL_DYNO[0], this.C.z + 0.1); World.scene.add(gl); this.objs.push(gl); this.glows.set(p.id, gl);
    });
    ctx.hud.title(this.name);
    World.drawScreen('SPEED CLIMBING', parts.map(p => ['Lane ' + (p.lane + 1) + '  ' + p.name, p.cpu ? 'CPU' : '']), '15 m wall · fastest to the buzzer');
    this.camWide(); World.camSnap();
    const C = this.C, E = EVENTS.climb, cx = C.x0 + C.dx * (this.parts.length - 1) / 2;
    const shots = [
      { d: 3.2, fov: [52, 46], cam: u => ({ p: V3(cx - 30 + u * 20, 22 - u * 6, C.z + 34), l: V3(cx, 7, C.z) }), on: () => { TV.title(E.icon, this.name, eventSub(), 3100); World.excite(0.45); Audio2.cheer(0.5); } },
      { d: 2.6, fov: 36, p0: V3(cx + 6, 14, C.z + 6), p1: V3(cx - 6, 3, C.z + 6), l0: V3(cx + 2, 15, C.z), l1: V3(cx - 2, 2, C.z) },
      { d: 3.4, fov: 46, p0: V3(cx, 3, C.z + 16), p1: V3(cx, 2.6, C.z + 13), l0: V3(cx, 3.5, C.z), l1: V3(cx, 3.2, C.z),
        on: () => TV.table(E.icon, this.name, 'Start list', [{ h: 'LANE', cls: 'num' }], parts.map(p => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [p.lane + 1], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3300 }) }
    ];
    Cine.play(shots, () => { TV.hideBanner(); if (ctx.isHost()) this.hostGo(); });
  }
  catchUp(m) { if (m.t === 'go' && this.phase === 'intro') { m.ei = evTag(); G.ev.msg(m); } }
  laneX(p) { return this.C.x0 + this.C.dx * p.lane; }
  camWide() { const C = this.C, cx = C.x0 + C.dx * (this.parts.length - 1) / 2; World.camTo(V3(cx, 4.5, C.z + 21), V3(cx, 6, C.z), 2, 50); }
  part(id) { return this.parts.find(p => p.id === id); }
  hostGo() { if (this.dead || this.phase !== 'intro') return; this.ctx.send({ t: 'go', d: 0 }); }
  msg(m) {
    if (m.t === 'go') { if (this.ctx.isHost()) this.lastMsg = m; if (this.phase !== 'intro') return; Cine.end(false); TV.clear(); this.phase = 'count'; this.cT = 0; this.beeps = 0; if (this.cards.size) EB.hint(null, 'Tap {TAP} in rhythm · {ACTION} at the yellow holds'); this.camWide(); }
    else if (m.t === 'done') { const p = this.part(m.pid); if (!p) return; if (!this.ctx.isOwner(p)) { p.r.fin = m.time; p.r.st = 'done'; this.pad(p); } if (this.ctx.isHost()) this.checkEnd(); }
    else if (m.t === 'ex' && m.k === 'slip') { const p = this.part(m.pid); if (p && !this.ctx.isOwner(p)) { p.r.slip = 0.7; Audio2.ooh(); } }
  }
  input(p, kind, down, ts) {
    if (!down || this.phase !== 'run') return; const r = p.r; if (r.st === 'done' || !this.ctx.isOwner(p)) return;
    if (kind === 'tap') { rhyTap(r, Math.max(tapTime(this, this.raceT, ts), r.lastTap + 0.002)); if (r.st === 'idle') { r.st = 'run'; r.react = this.raceT; } if (this.ctx.isLocalHuman(p)) { Audio2.tap(); const M = this.mtrs.get(p.id); if (M) EB.pulse(M.h.el, 1.02); } }
    else if (kind === 'act') this.grab(p);
  }
  grab(p) {
    const r = p.r, h = CL_DYNO[r.dy]; if (h == null || r.slip > 0) return;
    if (r.y >= h - CL_W.O && r.y <= h + CL_W.LATE) {
      const g = EB.grade(Math.max(0, h - r.y), CL_W.P, CL_W.G, CL_W.O);
      r.dy++; r.v += g === 'perfect' ? 0.6 : g === 'great' ? 0.4 : 0.25; Audio2.thud();
      if (this.ctx.isLocalHuman(p)) { EB.judge(p, g); const M = this.mtrs.get(p.id); if (M) M.h.flash(g); EB.dust(this.laneX(p), h, this.C.z + 0.3, 3, 0xffffff, { speed: 0.6, size: 0.18, life: 0.6 }); }
    }
    else if (r.y < h - CL_W.O && r.y > h - CL_W.EARLY) { this.slip(p); }
    else if (this.ctx.isLocalHuman(p)) EB.snd('tick');
  }
  slip(p) { const r = p.r; r.slip = 0.7; r.v = 0; r.y = Math.max(0, r.y - 1.0); r.dy = Math.min(r.dy + 1, CL_DYNO.length); if (this.ctx.isLocalHuman(p)) { EB.judge(p, 'miss', 'Slip'); const M = this.mtrs.get(p.id); if (M) M.h.flash('miss'); const c = this.cards.get(p.id); c && c.flash(); EB.shake(0.1, 0.2); } EB.dust(this.laneX(p), r.y + 0.6, this.C.z + 0.3, 4, 0xffffff, { speed: 0.8, size: 0.25, life: 0.8 }); Audio2.ooh(); this.ctx.send({ t: 'ex', k: 'slip', pid: p.id }); }
  pad(p) { const m = World.climbPads[p.lane]; m && m.material.emissive.setHex(0x22ff55); }
  update(dt) {
    this.t += dt; this.wall = performance.now();
    const ctx = this.ctx;
    if (this.phase === 'intro') { this.parts.forEach(p => p.ath.blendTo(POSES.ready, dt, 4)); return; }
    if (this.phase === 'count') {
      this.cT += dt; this.parts.forEach(p => p.ath.blendTo(POSES.climbReady, dt, 4));
      const b = Math.floor(this.cT / 0.8);
      if (b > this.beeps && b <= 4) { this.beeps = b; Audio2.beep(b === 4); EB.big(b === 4 ? 'Go' : String(4 - b), b === 4 ? 'green' : 'white', '', 600); if (b === 4) { this.phase = 'run'; this.raceT = 0; World.excite(0.5); this.parts.forEach(p => { if (p.brain) { p.brain.reset(0.15 + this.rnd() * 0.15); p.brain.dyErr = 0; } }); } }
      this.camWide(); return;
    }
    this.raceT += dt; ctx.hud.clock(this.raceT.toFixed(2));
    let sumY = 0, nH = 0, lead = null;
    this.parts.forEach(p => {
      const r = p.r, ath = p.ath;
      if (ctx.isOwner(p) && r.st !== 'done') {
        if (p.brain) {
          for (const tt of p.brain.taps(this.raceT, dt)) { rhyTap(r, tt); if (r.st === 'idle') { r.st = 'run'; r.react = this.raceT; } }
          const h = CL_DYNO[r.dy]; if (h != null) { if (p.brain.dyAim == null) { const sk = EB.botForm(this, p); p.brain.dyAim = h - 0.4 + (this.rnd() - 0.5) * 1.4 * (1.15 - sk); } if (r.y >= p.brain.dyAim) { p.brain.dyAim = null; this.grab(p); } }
        }
        if (r.st === 'run') {
          r.needle = rhyNeedle(r, this.raceT);
          if (r.slip > 0) { r.slip -= dt; r.v = 0; }
          else { const res = rhySpeed(r, r.needle, 3.2, dt); if (res.ev === 'stumble') { r.v *= 0.5; if (ctx.isLocalHuman(p)) { EB.judge(p, 'miss', 'Too fast'); const M = this.mtrs.get(p.id); if (M) M.h.flash('miss'); } } }
          r.y += r.v * dt;
          const h = CL_DYNO[r.dy]; if (h != null && r.y > h + 0.15) this.slip(p);
          if (r.y >= this.C.H - 1.9) {
            r.y = this.C.H - 1.9; r.fin = this.raceT; r.st = 'done'; this.pad(p); Audio2.beep(true);
            if (ctx.isLocalHuman(p)) { const first = !this.parts.some(q => q !== p && q.r.fin != null && q.r.fin < r.fin); EB.big(first ? 'Winner' : r.fin.toFixed(2) + ' s', 'gold', first ? r.fin.toFixed(2) + ' s' : '', 1500); EB.shake(0.08, 0.2); if (first) EB.fireworks(3, this.laneX(p), this.C.z); }
            World.excite(0.6);
            ctx.send({ t: 'done', pid: p.id, time: +r.fin.toFixed(3) });
          }
        }
      } else if (!ctx.isOwner(p) && r.st !== 'done') {
        const age = Math.min(0.5, performance.now() / 1000 - r.netT); r.y += (r.netY + r.netV * age - r.y) * Math.min(1, dt * 8); r.v = r.netV; if (r.slip > 0) r.slip -= dt;
      }
      // animation: alternate reaches
      r.ph += Math.max(r.v, 0) * dt * 0.9;
      const a = Math.sin(r.ph * Math.PI * 2), P = ath.tp;
      copyPose(POSES.climbReady, P);
      P.shL = 2.2 + 0.7 * a; P.shR = 2.2 - 0.7 * a; P.elL = 0.6 - 0.5 * a; P.elR = 0.6 + 0.5 * a; P.thL = 0.8 - 0.6 * a; P.thR = 0.8 + 0.6 * a; P.knL = 1.2 - 0.8 * a; P.knR = 1.2 + 0.8 * a; P.saL = P.saR = 0.35; P.head = 0.35;
      if (r.st === 'done') EB.mood(ath, dt, true); else ath.blendTo(r.slip > 0 ? POSES.stumble : P, dt, 10);
      ath.g.position.set(this.laneX(p), r.y, this.C.z + 0.45);
      if (!lead || r.y > lead.r.y) lead = p;
      if (ctx.isLocalHuman(p)) { sumY += r.y; nH++; }
      const c = this.cards.get(p.id);
      if (c) {
        const h = CL_DYNO[r.dy], M = this.mtrs.get(p.id), near = h != null && r.y > h - 2.2 && r.st === 'run';
        c.speed(r.y.toFixed(1) + ' m');
        // grab meter spans h-2.2 .. h+0.4: red slip band, then the ok/good/perfect windows right under the hold
        const G0 = h - 2.2, span = 2.6, at = v => (v - G0) / span;
        if (M) {
          const mode = near ? 'grab' : 'rhy';
          if (mode !== M.mode) { M.mode = mode; if (mode === 'grab') M.h.zones([{ from: at(h - CL_W.EARLY), to: at(h - CL_W.O), cls: 'bad' }, { from: at(h - CL_W.O), to: at(h + CL_W.LATE), cls: 'ok' }, { from: at(h - CL_W.G), to: at(h + CL_W.LATE), cls: 'good' }, { from: at(h - CL_W.P), to: at(h + CL_W.LATE), cls: 'perfect' }]).label('Grab'); else M.h.zones(EB.rhyZones()).label('Rhythm'); }
          M.h.set(near ? clamp(at(r.y), 0, 1) : r.needle || 0);
          const showM = r.st !== 'done'; if (showM !== M.shown) { M.shown = showM; M.h.show(showM); }
        } else if (near) { c.zones(at(h - CL_W.O), at(h + CL_W.LATE), '#2a3242', '#2a3242'); c.needle(clamp(at(r.y), 0, 1)); } else { c.zones(RHY.G0, RHY.G1); c.needle(r.needle || 0); }
        c.status(r.st === 'done' ? `<b>${r.fin.toFixed(2)} s</b>` : r.slip > 0 ? '<b style="color:#ff7070">Slip</b>' : '');
        const gl = this.glows.get(p.id);
        if (gl) {
          if (h == null || r.st === 'done') gl.material.opacity = 0;
          else { gl.position.y = h; const d = h - r.y, inW = d <= CL_W.O && d >= -CL_W.LATE, early = d > CL_W.O && d < CL_W.EARLY; gl.material.color.setHex(inW ? (d <= CL_W.P ? 0xffd34d : 0x3ed37a) : early ? 0xff4d4d : 0xffd34d); gl.material.opacity = inW ? 0.9 : early ? 0.55 : 0.25 + 0.2 * Math.sin(this.t * 6); gl.scale.setScalar(inW ? 1.25 : 1); }
        }
      }
    });
    const fy = nH ? sumY / nH : (lead ? lead.r.y : 0), C = this.C, cx = C.x0 + C.dx * (this.parts.length - 1) / 2;
    World.camTo(V3(cx, 3 + fy * 0.75, C.z + 19), V3(cx, 2.5 + fy * 0.85, C.z), 3, 52);
    if ((this.t * 10 | 0) !== this._sideT) { this._sideT = this.t * 10 | 0; const sorted = this.parts.slice().sort((a, b) => ((a.r.fin ?? 1e9) - (b.r.fin ?? 1e9)) || (b.r.y - a.r.y)); ctx.hud.side(sorted.map(p => ({ color: p.color, name: p.name, val: p.r.fin != null ? p.r.fin.toFixed(2) : p.r.y.toFixed(1) + ' m' }))); }
    if (ctx.isHost() && this.raceT > 25 && !this.ended) this.checkEnd(true);
  }
  checkEnd(force) {
    if (this.ended) return;
    if (!force && this.parts.some(p => p.r.fin === null)) return;
    this.ended = true; World.excite(0.9); Audio2.cheer(1.1);
    setTimeout(() => this.ctx.finish(this.parts.map(p => ({ pid: p.id, val: p.r.fin, note: p.r.fin == null ? 'DNF' : '' })), 'asc'), 2000);
  }
  packState() { const d = {}; this.parts.forEach(p => { if (this.ctx.isOwner(p) && p.r.st !== 'done') d[p.id] = [+p.r.y.toFixed(2), +p.r.v.toFixed(2)]; }); return d; }
  applyState(id, a) { const p = this.part(id); if (!p || this.ctx.isOwner(p)) return; p.r.netY = a[0]; p.r.netV = a[1]; p.r.netT = performance.now() / 1000; if (p.r.st === 'idle') p.r.st = 'run'; }
  photoInfo() { return null; }
  replay() { return false; }
  dispose() { this.dead = true; this.mtrs.forEach(m => m.h.destroy()); this.cards.forEach(c => c.remove()); EB.free(this.objs); this.parts.forEach(p => { p.ath.g.position.y = 0; }); World.climbPads.forEach(m => m.material.emissive.setHex(0x000000)); }
}

/* ---------- registry + programmes ---------- */
Object.assign(EVENTS, {
  r200: { name: '200 m', icon: '🌀', desc: 'Staggered start on the bend, then the home straight. Rhythm tapping like the 100 m.', make: (p, s, c) => new RaceEv('r200', p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  r400: { name: '400 m', icon: '🔋', desc: 'A full lap with a stamina bar: stay low in the green to save energy, then kick for home.', make: (p, s, c) => new RaceEv('r400', p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  climb: { name: 'Speed Climbing', icon: '🧗', desc: 'Race up 15 m. Rhythm taps, ACTION at yellow holds.', make: (p, s, c) => new ClimbEv(p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  vault: { name: 'Vault', icon: '🤸', desc: 'Spring, hold ACTION to flip, let go to land upright.', make: (p, s, c) => new VaultEv(p, s, c), order: 'desc', unit: 'pts', fmt: v => v.toFixed(3),
    tv: { cols: [{ h: 'VAULTS', cls: 'num', w: 110 }, { h: 'BEST', cls: 'tot', w: 64 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val.toFixed(3) : r.note, r.pts || 0] } },
  trap: { name: 'Trap Shooting', icon: '💥', desc: 'Call Pull, fire when the sight glows. 2 × 5 clays.', make: (p, s, c) => new TrapEv(p, s, c), order: 'desc', unit: 'hits', fmt: v => v + ' / 10',
    tv: { cols: [{ h: 'ROUNDS', cls: 'num', w: 80 }, { h: 'HITS', cls: 'tot', w: 64 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val : r.note, r.pts || 0] } }
});
Object.assign(PROGRAMS, {
  speed: { icon: '⚡', name: 'Speed Day - 5 events', desc: '100 m, 200 m, 400 m, hurdles and speed climbing.', ev: ['sprint', 'r200', 'hurdles', 'climb', 'r400'] },
  skill: { icon: '🎪', name: 'Skills Day - 4 events', desc: 'Archery, trap shooting, vault and weightlifting.', ev: ['archery', 'vault', 'trap', 'lifting'] }
});
PROGRAMS.grand = { icon: '👑', name: 'Grand Games - all 17 events', desc: 'Everything, from the 100 m to the vault. Points per event, champions crowned at the end.', ev: ['sprint', 'longjump', 'shot', 'highjump', 'r400', 'hurdles', 'discus', 'polevault', 'vault', 'r200', 'javelin', 'triple', 'climb', 'hammer', 'trap', 'lifting', 'archery'] };
