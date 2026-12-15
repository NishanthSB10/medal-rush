'use strict';
/* ============================================================
   EVENTS: 100 m, 110 m hurdles, long jump, javelin, weightlifting
   Each event simulates the athletes this client "owns" (its local
   players, and CPUs on the host) and replicates the rest.
   The host (or the single local machine) makes the referee calls.
   ============================================================ */
const RHY = { MAXR: 12, G0: 5.2 / 12, G1: 9.0 / 12 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DEG = Math.PI / 180;
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- rhythm meter maths (shared by every run-up) ---------- */
function rhyReset(r) { r.rate = 0; r.lastTap = -99; r.over = 0; r.stumble = 0; r.needle = 0; r.v = 0; }
function rhyTap(r, now) {
  if (r.lastTap < -50) r.rate = 4.6;
  else { const inst = 1 / Math.max(0.06, now - r.lastTap); r.rate = r.rate * 0.55 + inst * 0.45; }
  r.lastTap = now;
}
function rhyNeedle(r, now) {
  if (r.lastTap < -50) return 0;
  const since = now - r.lastTap; let eff = r.rate;
  if (since > 0.02) eff = Math.min(eff, 1.15 / since);
  return clamp(eff / RHY.MAXR, 0, 1);
}
/* returns {vT, event} and updates r.over / r.stumble */
function rhySpeed(r, n, vmax, dt) {
  let vT, ev = null;
  if (n < RHY.G0) { vT = vmax * 0.93 * Math.pow(n / RHY.G0, 1.25); r.over = Math.max(0, r.over - dt * 2); }
  else if (n <= RHY.G1) { const c = 1 - Math.abs((n - (RHY.G0 + RHY.G1) / 2) / ((RHY.G1 - RHY.G0) / 2)); vT = vmax * (0.965 + 0.035 * c); r.over = Math.max(0, r.over - dt * 2); }
  else { vT = vmax * 0.85; r.over += dt; if (r.over > 1.0) { r.stumble = 0.9; r.v *= 0.55; r.over = 0; ev = 'stumble'; } }
  if (r.stumble > 0) { r.stumble -= dt; vT = Math.min(vT, r.v * 0.8); }
  const k = vT > r.v ? 0.8 : 1.6;
  r.v += (vT - r.v) * (1 - Math.exp(-k * dt));
  return { vT, ev };
}

/* game time of a key press: frame time + how long after that frame the key went down
   (keeps fast mashing accurate even when several presses land in one frame) */
function tapTime(ev, gameT, ts) {
  const off = ts && ev.wall ? clamp((ts - ev.wall) / 1000, -0.05, 0.05) : 0;
  return gameT + off;
}

/* ---------- CPU brain for tapping ---------- */
class Brain {
  constructor(skill, rnd) { this.s = skill; this.rnd = rnd; this.next = 0; this.target = 6.6; this.wander = 0; }
  reset(t) { this.next = t; }
  rate(dt) {
    this.wander += (this.rnd() - 0.5) * dt * 6 * (1.2 - this.s);
    this.wander = clamp(this.wander * (1 - dt * 0.6), -2.6 * (1.1 - this.s), 2.6 * (1.1 - this.s));
    return (6.75 - (1 - this.s) * 1.5 + this.wander) * (this.k || 1);
  }
  /* returns number of taps due at time t */
  taps(t, dt) { const out = []; const rt = this.rate(dt); while (t >= this.next) { out.push(this.next); this.next += (1 / rt) * (0.85 + this.rnd() * 0.3); } return out; }
}

/* ---------- HUD player card ---------- */
class Card {
  constructor(p, keys, big) {
    const el = document.createElement('div'); el.className = 'pc' + (big ? ' big' : '');
    el.style.borderTopColor = '#' + p.color.toString(16).padStart(6, '0');
    el.innerHTML = `<div class="nm"><span>${esc(p.name)}</span><span class="sp"></span></div>
      <div class="meter"><div class="z lo"></div><div class="z gr"></div><div class="z hi"></div><div class="ndl"></div></div>
      <div class="bar2 hidden"><div class="f"></div></div>
      <div class="st"></div><div class="k">${keys || ''}</div>`;
    document.getElementById('lanes').appendChild(el);
    this.el = el; this.m = el.querySelector('.meter'); this.ndl = el.querySelector('.ndl'); this.st = el.querySelector('.st'); this.sp = el.querySelector('.sp');
    this.lo = el.querySelector('.lo'); this.gr = el.querySelector('.gr'); this.hi = el.querySelector('.hi'); this.b2 = el.querySelector('.bar2'); this.b2f = el.querySelector('.bar2 .f'); this.k = el.querySelector('.k');
    this.zones(RHY.G0, RHY.G1); this._n = -1; this._st = ''; this._sp = '';
  }
  zones(a, b, lowCls, hiCls) {
    this.lo.style.width = (a * 100) + '%'; this.gr.style.left = (a * 100) + '%'; this.gr.style.width = ((b - a) * 100) + '%'; this.hi.style.width = ((1 - b) * 100) + '%';
    this.lo.style.background = lowCls || ''; this.hi.style.background = hiCls || '';
  }
  needle(n) { const v = Math.round(n * 400) / 4; if (v !== this._n) { this._n = v; this.ndl.style.left = v + '%'; } }
  status(s) { if (s !== this._st) { this._st = s; this.st.innerHTML = s; } }
  speed(s) { if (s !== this._sp) { this._sp = s; this.sp.textContent = s; } }
  bar(f) { if (f == null) { this.b2.classList.add('hidden'); return; } this.b2.classList.remove('hidden'); this.b2f.style.width = clamp(f, 0, 1) * 100 + '%'; }
  meterShow(on) { this.m.style.display = on ? '' : 'none'; }
  flash() { this.m.classList.remove('flash'); void this.m.offsetWidth; this.m.classList.add('flash'); }
  remove() { this.el.remove(); }
}
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
const hex = c => '#' + c.toString(16).padStart(6, '0');
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/* ============================================================
   RACES: 100 m and 110 m hurdles
   ============================================================ */
const HURDLE_POS = Array.from({ length: 10 }, (_, i) => 13.72 + i * 9.14);
const LANE_ORDER = [3, 4, 2, 5, 1, 6, 0, 7];

class RaceEv {
  constructor(kind, parts, seed, ctx) {
    this.kind = kind; this.parts = parts; this.ctx = ctx; this.rnd = mulberry(seed);
    this.hurdles = kind === 'hurdles';
    this.oval = kind === 'r200' || kind === 'r400'; this.stamina = kind === 'r400';
    this.dist = { sprint: 100, hurdles: 110, r200: 200, r400: 400 }[kind]; this.vmax = { sprint: 11.6, hurdles: 9.75, r200: 11.3, r400: 10.4 }[kind];
    this.startX = TR.FIN - this.dist;
    this.name = { sprint: '100 m SPRINT', hurdles: '110 m HURDLES', r200: '200 m', r400: '400 m' }[kind];
    this._o = {};
    this.phase = 'intro'; this.t = 0; this.seqT = 0; this.gunAt = 99; this.raceT = 0; this.photoTaken = false; this.fsLock = false;
    this.objs = [];
    parts.forEach((p, i) => {
      p.lane = LANE_ORDER[i % 8];
      p.r = { E: 1, x: 0, v: 0, st: 'idle', warned: false, dq: false, fin: null, react: null, air: -1, tox: 0, hh: 0, netX: 0, netV: 0, netT: 0, phx: 0 };
      rhyReset(p.r);
      this.place(p, -3); p.ath.g.position.y = 0; p.ath.g.visible = true;
      if (p.cpu) p.brain = new Brain(p.skill, this.rnd);
    });
    // starting blocks
    const bm = new THREE.MeshStandardMaterial({ color: 0x30343a, metalness: 0.6, roughness: 0.4 }), pm = new THREE.MeshStandardMaterial({ color: 0x1c58c9, roughness: 0.6 });
    for (let l = 0; l < 8; l++) {
      const g = new THREE.Group();
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.04, 0.08), bm); rail.position.y = 0.02; g.add(rail);
      [[0.18, 0.09], [-0.15, -0.09]].forEach(([x, z]) => { const p = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.14), pm); p.position.set(x, 0.08, z); p.rotation.z = 0.8; p.castShadow = true; g.add(p); });
      const o = this.ptAt(-0.55, TR.laneZ(l)); g.position.set(o.x, 0, o.z); g.rotation.y = o.a - Math.PI / 2; World.scene.add(g); this.objs.push(g);
    }
    // hurdles (instanced)
    if (this.hurdles) {
      const n = 80;
      const fg = new THREE.BoxGeometry(0.04, 0.95, 0.04); fg.translate(0, 0.475, 0);
      const baseG = new THREE.BoxGeometry(0.7, 0.04, 0.05); baseG.translate(-0.3, 0.02, 0);
      const topTex = World.ctex(128, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#111' : '#fff'; g.fillRect(i * w / 8, 0, w / 8, h); } });
      this.hF = [new THREE.InstancedMesh(fg, new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4 }), n * 2),
        new THREE.InstancedMesh(baseG, new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.6, roughness: 0.4 }), n * 2)];
      const tg = new THREE.BoxGeometry(0.02, 0.07, 1.18); tg.translate(0, 0.95, 0);
      this.hT = new THREE.InstancedMesh(tg, new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.5 }), n);
      [this.hF[0], this.hF[1], this.hT].forEach(m => { m.castShadow = true; World.scene.add(m); this.objs.push(m); });
      this.hState = new Float32Array(n); // fall angle
      this.hDirty = true;
    }
    this.cards = new Map();
    parts.forEach(p => { if (ctx.isLocalHuman(p)) this.cards.set(p.id, new Card(p, ctx.keysHint(p, this.hurdles ? 'JUMP' : null))); });
    ctx.hud.title(this.name);
    World.drawScreen(this.name, parts.map(p => ['Lane ' + (p.lane + 1) + '  ' + p.name, p.cpu ? 'CPU' : '']), 'Get ready!');
    this.rec = new Rec(parts.map(p => p.ath)); this.recT = 0;
    if (this.oval) { this.startCam(true); World.camSnap(); this.introOval(); }
    else { World.camTo(V3(this.startX + 16, 2.2, TR.laneZ(6) + 5), V3(this.startX - 1, 0.9, TR.laneZ(3.5)), 1.2, 40); World.camSnap(); this.introCine(); }
  }
  /* point on the running line of radius R, d metres after this race's start line */
  ptAt(d, R) { return this.oval ? ovalPos(2 * TR.L - (this.dist - d), R, {}) : { x: this.startX + d, z: R, a: Math.PI / 2 }; }
  place(p, d) { const o = this.ptAt(d, TR.laneZ(p.lane)), g = p.ath.g; g.position.x = o.x; g.position.z = o.z; g.rotation.y = o.a; }
  /* camera on the infield looking at the staggered start */
  startCam(wide) {
    const c = this.ptAt(wide ? 14 : 8, TR.R1 - (wide ? 9 : 6)), cp = V3(c.x, wide ? 5 : 2.6, c.z);
    const l = this.ptAt(-1, TR.laneZ(3.5)); World.camTo(cp, V3(l.x, 0.8, l.z), 1.5, wide ? 52 : 44);
  }
  introOval() {
    const ctx = this.ctx, E = EVENTS[this.kind], lanes = this.parts.slice().sort((a, b) => a.lane - b.lane);
    const shots = [{ d: 3.4, fov: [55, 48], cam: u => { const a = 2.2 + u * 0.7; return { p: V3(Math.cos(a) * 105, 52 - u * 16, Math.sin(a) * 85), l: V3(0, 0, 0) }; },
      on: () => { TV.title(E.icon, this.name, eventSub(), 3300); Audio2.cheer(0.6); World.excite(0.5); } }];
    lanes.forEach(p => {
      const o = this.ptAt(-3, TR.laneZ(p.lane)), fx = Math.sin(o.a), fz = Math.cos(o.a), ax = o.x, az = o.z, d = ctx.isLocalHuman(p) ? 1.5 : 0.9;
      shots.push({ d, fov: 30, p0: V3(ax + fx * 3.9 - fz * 0.9, 1.5, az + fz * 3.9 + fx * 0.9), p1: V3(ax + fx * 3.1 - fz * 0.6, 1.45, az + fz * 3.1 + fx * 0.6), l0: V3(ax, 1.35, az), l1: V3(ax, 1.4, az),
        on: () => { this.introP = p; TV.lower(pFlag(p), p.name, `Lane ${p.lane + 1} · ${pCode(p)}${p.cpu ? '' : ' · ' + pTag(p)}`); } });
    });
    const c = this.ptAt(10, TR.R1 - 10), l = this.ptAt(-2, TR.laneZ(3.5));
    shots.push({ d: 3.6, fov: [50, 46], p0: V3(c.x, 7, c.z), p1: V3(c.x, 5, c.z), l0: V3(l.x, 0.8, l.z), l1: V3(l.x, 0.8, l.z),
      on: () => { this.introP = null; TV.hideLower(); TV.table(E.icon, this.name, 'Start list' + (this.stamina ? ' · save energy for the last 100 m' : ''), [{ h: 'LANE', cls: 'num' }], lanes.map(p => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [p.lane + 1], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3500 }); } });
    Cine.play(shots, () => { this.introP = null; TV.hideBanner(); if (ctx.isHost()) this.hostGo(); else if (this.phase === 'intro') this.startCam(false); });
  }
  introCine() {
    const ctx = this.ctx, sx = this.startX, E = EVENTS[this.kind], lanes = this.parts.slice().sort((a, b) => a.lane - b.lane);
    const shots = [
      { d: 3.4, fov: [55, 48], cam: u => { const a = 2.2 + u * 0.7; return { p: V3(Math.cos(a) * 105, 52 - u * 16, Math.sin(a) * 85), l: V3(0, 0, 12 - u * 4) }; },
        on: () => { TV.title(E.icon, this.name, eventSub(), 3300); Audio2.cheer(0.6); World.excite(0.5); } },
      { d: 2.6, fov: 34, p0: V3(TR.FIN + 6, 0.45, TR.ROUT + 0.6), p1: V3(sx + 26, 0.7, TR.ROUT + 0.4), l0: V3(sx, 1.0, TR.laneZ(3.5)), l1: V3(sx - 2, 1.0, TR.laneZ(3.5)) }
    ];
    lanes.forEach(p => {
      const ax = sx - 3, z = TR.laneZ(p.lane), d = ctx.isLocalHuman(p) ? 1.5 : 0.95;
      shots.push({ d, fov: 30, p0: V3(ax + 3.9, 1.5, z + 1.0), p1: V3(ax + 3.1, 1.45, z + 0.6), l0: V3(ax, 1.35, z), l1: V3(ax, 1.4, z),
        on: () => { this.introP = p; TV.lower(pFlag(p), p.name, `Lane ${p.lane + 1} · ${pCode(p)}${p.cpu ? '' : ' · ' + pTag(p)}`); } });
    });
    shots.push({ d: 3.6, fov: [44, 40], p0: V3(sx - 9, 3.4, TR.laneZ(3.5) - 1), p1: V3(sx - 7, 2.6, TR.laneZ(3.5)), l0: V3(sx + 8, 0.8, TR.laneZ(3.5)), l1: V3(sx + 5, 0.8, TR.laneZ(3.5)),
      on: () => { this.introP = null; TV.hideLower(); TV.table(E.icon, this.name, 'Start list', [{ h: 'LANE', cls: 'num' }], lanes.map(p => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [p.lane + 1], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3500 }); } });
    Cine.play(shots, () => { this.introP = null; TV.hideBanner(); if (ctx.isHost()) this.hostGo(); else if (this.phase === 'intro') World.camTo(V3(sx + 9, 1.4, TR.laneZ(6) + 3), V3(sx - 0.5, 0.5, TR.laneZ(3.5)), 1.5, 40); });
  }
  hostGo() { if (this.dead || this.phase !== 'intro') return; this.ctx.send({ t: 'go', d: 1.1 + this.rnd() * 1.2 }); }
  replay(done) {
    if (!this.rec.marks.fin || G.timeScale > 1) return false;
    const R = this.rec, tf = R.marks.fin, lane = this.firstP ? this.firstP.ath : null;
    return Replay.play(R, tf - 1.7, tf + 0.7, 0.3, (u) => {
      const fx = lane ? lane.g.position.x : TR.FIN;
      if (u < 0.55) return { p: V3(fx + 6 - u * 3, 0.55, TR.R1 - 3.2), l: V3(fx, 1.0, TR.laneZ(3.5)), fov: 34 };
      return { p: V3(TR.FIN - 1.4, 1.5, TR.R1 - 7), l: V3(Math.min(fx, TR.FIN + 5), 0.9, TR.laneZ(3.5)), fov: 28 };
    }, done);
  }
  msg(m) {
    if (m.t === 'go') { if (this.ctx.isHost()) this.lastMsg = m; if (this.went) return; this.went = true; Cine.end(false); TV.clear(); this.beginSeq(m.d); }
    else if (m.t === 'fs' && this.ctx.isHost()) {
      if (this.fsLock || this.phase === 'run' && this.raceT > 0.6) return;
      const p = this.part(m.pid); if (!p || p.r.dq) return;
      this.fsLock = true; const dq = p.r.warned;
      this.ctx.send({ t: 'restart', pid: p.id, dq, d: 1.1 + this.rnd() * 1.2 });
    }
    else if (m.t === 'restart') {
      const p = this.part(m.pid); if (!p) return;
      if (m.dq) { p.r.dq = true; p.r.st = 'dq'; } else p.r.warned = true;
      this.phase = 'fs'; Audio2.gun(); setTimeout(() => Audio2.gun(), 180);
      this.ctx.hud.big('', esc(p.name) + (m.dq ? ' false-started twice and is out!' : ' gets a warning. Next one is out!'), 2600);
      TV.pop(m.dq ? 'DISQUALIFIED' : 'FALSE START', 'red', 2400);
      World.excite(0.45); Audio2.ooh();
      setTimeout(() => { if (this.dead) return; this.fsLock = false; this.resetRunners(); this.beginSeq(m.d); }, 2800);
    }
    else if (m.t === 'done') {
      const p = this.part(m.pid); if (!p) return;
      if (!this.ctx.isOwner(p)) { p.r.fin = m.time; p.r.react = m.react; p.r.st = 'done'; }
      if (this.ctx.isHost()) this.checkEnd();
    }
  }
  part(id) { return this.parts.find(p => p.id === id); }
  catchUp(m) { if (m.t === 'go' && !this.went) { m.ei = evTag(); G.ev.msg(m); } }
  resetRunners() {
    this.parts.forEach(p => {
      const r = p.r; Object.assign(r, { E: 1, x: 0, v: 0, fin: null, react: null, air: -1, tox: 0, hh: 0 }); rhyReset(r);
      r.st = r.dq ? 'dq' : 'idle';
    });
    if (this.hState) { this.hState.fill(0); this.hDirty = true; }
  }
  beginSeq(delay) {
    this.phase = 'marks'; this.seqT = 0; this.gunAt = 2.6 + delay; this.raceT = 0; this.photoTaken = false;
    this.parts.forEach(p => { if (!p.r.dq) p.r.st = 'marks'; if (p.brain) { p.brain.fs = this.rnd() < 0.03 * (1 - p.skill); p.brain.react = 0.12 + this.rnd() * 0.12 * (1.4 - p.skill); } });
    this.ctx.hud.big('', 'Tap your key in rhythm. Keep the needle in the green!', 2400); TV.pop('ON YOUR MARKS', 'small', 1700); Audio2.say('On your marks');
    if (this.oval) this.startCam(false); else World.camTo(V3(this.startX + 9, 1.4, TR.laneZ(6) + 3), V3(this.startX - 0.5, 0.5, TR.laneZ(3.5)), 1.5, 40);
    World.excite(0.12); this.ctx.hud.clock('0.00');
  }
  input(p, kind, down, ts) {
    if (!down || p.r.dq) return;
    const r = p.r;
    const now = Math.max(this.raceT > 0 ? 0.0001 : 0, tapTime(this, this.raceT, ts), r.lastTap + 0.002);
    if (this.phase === 'set') { if (this.ctx.isOwner(p)) { this.ctx.send({ t: 'fs', pid: p.id }); } return; }
    if (this.phase !== 'run' || r.st === 'done' || r.st === 'dq') return;
    if (kind === 'tap') {
      if (r.react === null) { r.react = Math.max(0, now); if (r.react < 0.1) { r.react = null; this.ctx.send({ t: 'fs', pid: p.id }); return; } r.st = 'run'; if (p.brain) p.brain.next = this.raceT + 0.16; if (this.ctx.isLocalHuman(p) && r.react < 0.17) TV.pop('GREAT START!', 'green small', 1100); }
      rhyTap(r, now);
      if (this.ctx.isLocalHuman(p)) Audio2.tap();
    } else if (kind === 'act' && this.hurdles && r.react !== null && r.air < 0 && r.x > 1) { r.air = 0; r.tox = r.x; }
  }
  update(dt) {
    this.t += dt; this.wall = performance.now();
    const ctx = this.ctx;
    if (this.phase === 'intro') {
      this.parts.forEach(p => { p.ath.blendTo(p === this.introP ? POSES.cheer : POSES.ready, dt, 4); p.ath.g.position.y = p === this.introP ? 0 : Math.abs(Math.sin(this.t * 4 + p.lane)) * 0.04; });
      return;
    }
    if (this.phase === 'fs') { this.parts.forEach(p => { p.ath.blendTo(p.r.dq ? POSES.sad : POSES.stand, dt, 4); p.ath.g.position.y = 0; }); return; }
    if (this.phase === 'marks' || this.phase === 'set') {
      this.seqT += dt;
      if (this.phase === 'marks' && this.seqT >= 2.6) { this.phase = 'set'; TV.pop('SET', 'gold', 1100); Audio2.say('Set'); if (!this.oval) World.camTo(V3(this.startX + 7, 1.0, TR.laneZ(5) + 2), V3(this.startX - 0.6, 0.5, TR.laneZ(3.5)), 0.8, 38); }
      if (this.phase === 'set' && this.seqT >= this.gunAt) {
        this.phase = 'run'; this.raceT = this.seqT - this.gunAt; Audio2.gun(); TV.pop('GO!', 'green', 800); World.whiteFlash(0.25); World.excite(0.5);
        this.parts.forEach(p => { if (p.brain) p.brain.reset(p.brain.react); });
      }
      this.parts.forEach(p => {
        const r = p.r;
        if (r.dq) { this.place(p, -4); p.ath.g.position.y = 0; p.ath.blendTo(POSES.sad, dt, 4); return; }
        const crouch = this.phase === 'marks' ? (this.seqT < 1.0 ? POSES.stand : POSES.marks) : POSES.set;
        if (this.oval) this.place(p, -0.35); else p.ath.g.position.x += ((this.startX - 0.35) - p.ath.g.position.x) * Math.min(1, dt * 3);
        p.ath.g.position.y = 0;
        p.ath.blendTo(crouch, dt, this.phase === 'set' ? 7 : 4);
        if (p.brain && ctx.isOwner(p) && this.phase === 'set' && p.brain.fs && this.seqT > this.gunAt - 0.25) { p.brain.fs = false; ctx.send({ t: 'fs', pid: p.id }); }
      });
      if (this.phase !== 'run') return;
    }
    // --- running ---
    this.raceT += dt;
    this.recT += dt; if (this.recT >= 1 / 60) { this.rec.tick(this.recT); this.recT = 0; }
    ctx.hud.clock(this.raceT.toFixed(2));
    let lead = null, sumX = 0, nH = 0;
    this.parts.forEach(p => {
      const r = p.r, ath = p.ath;
      if (r.dq) return;
      const owned = ctx.isOwner(p);
      const prevX = r.x;
      if (owned) {
        if (p.brain && r.st !== 'done') {
          if (r.react === null && this.raceT >= p.brain.react) { this.input(p, 'tap', true); }
          if (r.react !== null) { for (const tt of p.brain.taps(this.raceT, dt)) rhyTap(r, tt); }
          if (this.hurdles && r.air < 0) { const h = HURDLE_POS.find(h => h > r.x); if (h !== undefined && r.x >= h - (2.0 + (p.brain.jo || (p.brain.jo = (this.rnd() - 0.5) * 1.6 * (1.15 - p.skill))))) { r.air = 0; r.tox = r.x; p.brain.jo = 0; } }
        }
        if (r.react !== null) {
          r.needle = r.st === 'done' ? 0 : rhyNeedle(r, this.raceT);
          if (r.st === 'done') { r.v = Math.max(0, r.v - dt * 3.2); }
          else if (r.air >= 0) { r.v *= Math.exp(-0.04 * dt); }
          else {
            let vm = this.vmax;
            if (this.stamina) {
              if (p.brain) p.brain.k = r.x < this.dist - 110 ? 0.88 : 1.07;
              r.E = Math.max(0, r.E - dt * (0.016 + 0.062 * clamp((r.needle - RHY.G0) / (RHY.G1 - RHY.G0), 0, 1.3)));
              vm *= 0.7 + 0.3 * Math.min(1, r.E * 3.5);
            }
            const res = rhySpeed(r, r.needle, vm, dt); if (res.ev === 'stumble') this.stumbleFx(p);
          }
          r.x += r.v * dt;
          if (r.air >= 0 && r.x - r.tox >= 3.3) r.air = -1;
          if (this.hurdles && r.st !== 'done') this.hurdleCheck(p, prevX);
          if (r.fin === null && r.x >= this.dist) {
            const f = (this.dist - prevX) / Math.max(1e-4, r.x - prevX);
            r.fin = this.raceT - dt + f * dt; r.st = 'done';
            if (ctx.isLocalHuman(p)) { const first = !this.parts.some(q => q !== p && q.r.fin != null && q.r.fin < r.fin); TV.pop(first ? 'WINNER!' : r.fin.toFixed(2), first ? 'gold' : 'gold small', 1600); }
            ctx.send({ t: 'done', pid: p.id, time: +r.fin.toFixed(3), react: +(r.react || 0).toFixed(3) });
          }
        }
      } else {
        // remote: dead-reckon from the last state
        const age = Math.min(0.5, performance.now() / 1000 - r.netT);
        const pred = r.netX + r.netV * age;
        r.x += (pred - r.x) * Math.min(1, dt * 8); r.v = r.netV;
        if (this.hurdles) this.applyHH(p);
      }
      // crossing detection for the photo (uses what this client sees)
      if (!this.photoTaken && prevX < this.dist && r.x >= this.dist) { this.photoTaken = true; this.rec.mark('fin'); this.firstP = p; World.whiteFlash(0.35); this.photoX = TR.FIN; this.needPhoto = true; World.excite(0.95); Audio2.cheer(1.2); }
      // animate
      this.place(p, r.x - 0.2);
      const air = r.air >= 0 ? (r.x - r.tox) / 3.3 : -1;
      if (air >= 0) { ath.blendTo(POSES.hurdle, dt, 14); ath.g.position.y = Math.sin(Math.PI * clamp(air, 0, 1)) * 0.42; }
      else if (r.stumble > 0) { ath.run(dt, Math.max(r.v, 2), 0.4); ath.blendTo(POSES.stumble, dt, 6); ath.g.position.y = 0; }
      else if (r.react === null && r.v < 0.1) { ath.blendTo(POSES.set, dt, 6); ath.g.position.y = 0; }
      else {
        const acc = r.st === 'done' ? 0 : clamp(1 - r.x / 30, 0, 1) * 0.6;
        if (r.v < 0.3 && r.st === 'done') ath.blendTo(POSES.cheer, dt, 3); else ath.run(dt, Math.max(r.v, r.react !== null ? 1.5 : 0), acc);
        ath.g.position.y = 0;
      }
      if (!lead || r.x > lead.r.x) lead = p;
      if (ctx.isLocalHuman(p)) { sumX += r.x; nH++; }
      const c = this.cards.get(p.id);
      if (c && r.st === 'run') {
        if (r.needle >= RHY.G0 && r.needle <= RHY.G1 && r.v > this.vmax * 0.9) { r.lockT = (r.lockT || 0) + dt; if (r.lockT > 1.0 && !r.locked) { r.locked = true; TV.pop('SPEED LOCK', 'gold small', 1200); Audio2.beep(); } } else r.lockT = 0;
      }
      if (c) {
        c.needle(r.needle);
        c.speed((r.v * 3.6).toFixed(0) + ' km/h');
        const n = r.needle;
        if (this.stamina) c.bar(r.E);
        c.status(this.stamina && r.st === 'run' && r.E < 0.3 ? '<b style="color:#ff7070">Out of energy!</b>' : this.stamina && r.st === 'run' && r.x < this.dist - 110 && n > (RHY.G0 + RHY.G1) / 2 ? 'Steady - stay <b>low in the green</b> to save energy' : r.st === 'done' ? `<b>FINISHED ${r.fin.toFixed(2)}s</b>` : r.stumble > 0 ? '<b style="color:#ff7070">STUMBLE!</b>' : r.react === null ? 'Tap to start!' : n < RHY.G0 ? 'Faster!' : n > RHY.G1 ? '<b style="color:#ff7070">Too fast! Ease off</b>' : '<b style="color:#4ce07b">Perfect rhythm</b>');
      }
    });
    if (this.hurdles && this.hDirty) this.drawHurdles();
    // camera: follow the local humans, else the leader
    const fx = nH ? sumX / nH : (lead ? lead.r.x : 0);
    const cx = this.startX + Math.min(fx, this.dist + 6), lz = TR.laneZ(3.5);
    const T = this.raceT, done = lead && lead.r.fin != null;
    if (this.oval && this.dist - fx > 70) {
      // follow the focus runner from the infield side
      const fp = this.parts.find(q => ctx.isLocalHuman(q) && !q.r.dq) || lead, o = this.ptAt(fp ? fp.r.x : fx, TR.laneZ(fp ? fp.lane : 3.5));
      const fwx = Math.sin(o.a), fwz = Math.cos(o.a), inx = fwz, inz = -fwx;
      World.camTo(V3(o.x + inx * 7 - fwx * 6, 2.8, o.z + inz * 7 - fwz * 6), V3(o.x + fwx * 6 - inx * 2, 1.0, o.z + fwz * 6 - inz * 2), 3.5, 50);
    }
    else if (this.oval) { const x = TR.FIN - (this.dist - Math.min(fx, this.dist + 6)); Crew.track(x - 1, dt); World.camTo(V3(x - 2.5, 2.3, TR.R1 - 7.5), V3(x + 4.5, 1.0, lz), 4, 44); }
    else if ((Crew.track(cx - 1, dt), T < 1.3)) World.camTo(V3(this.startX - 6, 1.3, lz + 0.4), V3(cx + 6, 0.8, lz), 3, 40);
    else if (!done && lead && this.dist <= 110 && T > 4.6 && T < 6.6 && lead.r.x - fx < 4) { const lx = this.startX + lead.r.x; World.camTo(V3(lx + 32, 3.0, lz), V3(lx - 1, 0.9, lz), 5, 16); }
    else World.camTo(V3(cx - 2.5, 2.3, TR.R1 - 7.5), V3(cx + 4.5, 1.0, lz), 4, 44);
    // side ranking
    if ((this.t * 10 | 0) !== this._sideT) {
      this._sideT = this.t * 10 | 0;
      const sorted = this.parts.slice().sort((a, b) => (a.r.dq - b.r.dq) || ((a.r.fin ?? 1e9) - (b.r.fin ?? 1e9)) || (b.r.x - a.r.x));
      ctx.hud.side(sorted.map(p => ({ color: p.color, name: p.name, val: p.r.dq ? 'DQ' : p.r.fin != null ? p.r.fin.toFixed(2) : (p.r.v * 3.6).toFixed(0) + ' km/h' })));
    }
    // host timeout
    if (ctx.isHost() && this.raceT > 16 + this.dist * 0.16 && !this.ended) this.checkEnd(true);
  }
  stumbleFx(p) { if (this.ctx.isLocalHuman(p)) { const c = this.cards.get(p.id); c && c.flash(); TV.pop('STUMBLE!', 'red small', 1000); p.r.locked = false; } Audio2.ooh(); World.excite(0.5); }
  hurdleCheck(p, prevX) {
    const r = p.r;
    HURDLE_POS.forEach((h, i) => {
      if (prevX < h && r.x >= h) {
        const bit = 1 << i;
        if (r.air >= 0) {
          const off = h - r.tox;
          if (off < 1.3 || off > 2.75) { r.hh |= bit; r.v *= 0.84; this.knock(p, i); }
        } else { r.hh |= bit; r.v *= 0.42; r.stumble = 0.8; this.knock(p, i); this.stumbleFx(p); }
      }
    });
  }
  knock(p, i) { const k = p.lane * 10 + i; if (this.hState[k] === 0) { this.hState[k] = 0.01; this.hDirty = true; Audio2.hurdle(); } }
  applyHH(p) { for (let i = 0; i < 10; i++) if (p.r.hh & (1 << i)) this.knock(p, i); }
  drawHurdles() {
    const d = new THREE.Object3D(); let any = false;
    for (let l = 0; l < 8; l++) for (let i = 0; i < 10; i++) {
      const k = l * 10 + i; let a = this.hState[k];
      if (a > 0 && a < 1.45) { a = Math.min(1.45, a + 0.12 + a * 0.15); this.hState[k] = a; any = true; }
      const x = this.startX + HURDLE_POS[i], z = TR.laneZ(l);
      // fall forward (+x) around the base
      d.position.set(x, 0, z); d.rotation.set(0, 0, -a); d.updateMatrix();
      this.hT.setMatrixAt(k, d.matrix);
      [-0.57, 0.57].forEach((o, j) => {
        d.position.set(x, 0, z + o); d.rotation.set(0, 0, -a); d.updateMatrix(); this.hF[0].setMatrixAt(k * 2 + j, d.matrix);
        d.position.set(x, 0, z + o); d.rotation.set(0, 0, 0); d.updateMatrix(); this.hF[1].setMatrixAt(k * 2 + j, d.matrix);
      });
    }
    this.hT.instanceMatrix.needsUpdate = true; this.hF[0].instanceMatrix.needsUpdate = true; this.hF[1].instanceMatrix.needsUpdate = true;
    this.hDirty = any;
  }
  afterRender() {
    if (this.needPhoto) { this.needPhoto = false; const c = document.getElementById('photo'); World.snapPhoto(c, this.photoX); this.photoOK = true; }
  }
  checkEnd(force) {
    if (this.ended) return;
    const live = this.parts.filter(p => !p.r.dq);
    if (!force && live.some(p => p.r.fin === null)) return;
    this.ended = true;
    setTimeout(() => {
      const rows = this.parts.map(p => ({ pid: p.id, val: p.r.dq ? null : p.r.fin, note: p.r.dq ? 'DQ' : p.r.fin === null ? 'DNF' : '', react: p.r.react, hh: p.hh || 0 }));
      this.ctx.finish(rows, 'asc');
    }, 2200);
  }
  packState() { const d = {}; this.parts.forEach(p => { if (this.ctx.isOwner(p) && !p.r.dq) d[p.id] = [+p.r.x.toFixed(2), +p.r.v.toFixed(2), p.r.hh, p.r.air >= 0 ? +p.r.tox.toFixed(2) : -1, p.r.react === null ? 0 : 1]; }); return d; }
  applyState(id, a) {
    const p = this.part(id); if (!p || this.ctx.isOwner(p)) return;
    const r = p.r; r.netX = a[0]; r.netV = a[1]; r.hh = a[2]; r.air = a[3] >= 0 ? 0 : -1; if (a[3] >= 0) r.tox = a[3]; r.netT = performance.now() / 1000;
    if (a[4] && r.react === null) r.react = 0;
  }
  photoInfo() { return this.photoOK ? 'PHOTO FINISH' : null; }
  dispose() { this.dead = true; this.objs.forEach(o => World.scene.remove(o)); this.cards.forEach(c => c.remove()); }
}

/* ============================================================
   FIELD EVENTS: turn-based base (long jump, javelin, weightlifting)
   ============================================================ */
class TurnEv {
  constructor(parts, seed, ctx) {
    this.parts = parts; this.ctx = ctx; this.rnd = mulberry(seed); this.t = 0; this.active = null; this.turnN = 0; this.queue = [];
    parts.forEach(p => { p.att = []; p.best = null; if (p.cpu) p.brain = new Brain(p.skill, this.rnd); });
    this.card = null;
  }
  part(id) { return this.parts.find(p => p.id === id); }
  hostNext() {
    if (this.dead || !this.ctx.isHost()) return;
    clearTimeout(this.skipT);
    const nx = this.nextTurn();
    // the host advances only when the result of THIS turn comes in (exactly one chain of turns)
    this.cur = null;
    if (!nx) { if (!this.finished) { this.finished = true; this.ctx.finish(this.rows(), 'desc'); } return; }
    const p = this.part(nx.pid);
    if (p && p.cpu && G.skipBots) {
      // bots' attempts are worked out instantly: no run-up to sit through
      this.ctx.send(Object.assign({ t: 'att', pid: p.id, n: nx.n, kg: nx.kg, skip: 1 }, this.quickAtt(p, nx)));
      this.skipT = setTimeout(() => this.hostNext(), 450); return;
    }
    this.cur = { pid: nx.pid, n: nx.n };
    this.seq = (this.seq || 0) + 1;
    this.ctx.send(Object.assign({ t: 'turn', seq: this.seq }, nx));
  }
  /* a guest that missed a turn message while reconnecting picks it up from the host heartbeat */
  catchUp(m) { if (m.t === 'turn' && m.seq > (this.seq || 0) && !(this.part(m.pid) || {})._done?.has(m.n)) { m.ei = evTag(); G.ev.msg(m); } }
  /* skip the bot attempt that is playing right now */
  skipNow() {
    const p = this.active; if (!this.ctx.isHost() || !p || !p.cpu || this.attemptDone) return;
    this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, kg: this.st && this.st.kg, skip: 1, ...this.quickAtt(p, { n: this.turnN, kg: this.st && this.st.kg }) });
  }
  msg(m) {
    if (m.t === 'turn') this.startTurn(m);
    else if (m.t === 'att') {
      const p = this.part(m.pid); if (!p) return;
      p._done = p._done || new Set(); if (p._done.has(m.n)) return; p._done.add(m.n);
      if (m.skip) { TV.lower(pFlag(p), p.name, 'BOT · ' + (this.skipText ? this.skipText(m) : (m.ok ? 'OK' : 'X')), 1300); if (p === this.active && this.st) { this.st.p.ath.setPose(POSES.ready); } }
      if (p === this.active) { this.attemptDone = true; TV.counter(null); if (m.timeout) TV.pop('TIME OUT', 'red', 1500); }
      if (p.att.length <= m.n) p.att[m.n] = m.val;
      this.recordAtt(p, m);
      this.refreshSide();
      if (this.ctx.isHost() && this.cur && this.cur.pid === m.pid && this.cur.n === m.n) { this.cur = null; clearTimeout(this.toT); setTimeout(() => { if (!this.dead) this.hostNext(); }, m.skip ? 400 : this.delayFor ? this.delayFor(m) : m.ok ? 5400 : 2300); }
    } else this.msg2 && this.msg2(m);
  }
  playIntro(site) {
    const E = EVENTS[this.key], ctx = this.ctx;
    const shots = [
      { d: 3.2, fov: [52, 46], cam: u => { const a = site.a0 + u * 0.6; return { p: V3(site.x * 0.4 + Math.cos(a) * 34, 30 - u * 10, site.z * 0.4 + Math.sin(a) * 24), l: V3(site.x, 0, site.z) }; },
        on: () => { TV.title(E.icon, this.name, eventSub(), 3100); World.excite(0.45); Audio2.cheer(0.5); } },
      Object.assign({ d: 2.8 }, site.sweep),
      Object.assign({ d: 3.4 }, site.wide, { on: () => TV.table(E.icon, this.name, site.sub, [{ h: 'BIB', cls: 'num' }], this.parts.map(p => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [p.num || ''], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3400 }) })
    ];
    Cine.play(shots, () => { TV.hideBanner(); if (ctx.isHost() && !this.started) { this.started = true; this.hostNext(); } });
  }
  tickRec(dt) { this.recT = (this.recT || 0) + dt; if (this.rec && this.recT >= 1 / 60) { this.rec.tick(this.recT); this.recT = 0; } }
  timeoutHud() {
    const p = this.active; if (!p || !this.ctx.isLocalHuman(p) || this.attemptDone) { TV.counter(null); return; }
    const left = (this.turnLimit || 30000) / 1000 - this.tt; TV.counter(left < 10 ? 'Timeout in ' + Math.max(0, Math.ceil(left)) : null);
  }
  startTurn(m) {
    const p = this.part(m.pid); if (!p) return;
    if (m.seq != null) { if (m.seq <= (this.seqSeen || 0)) return; this.seqSeen = this.seq = m.seq; }
    if (this.ctx.isHost()) this.lastMsg = m;
    Cine.end(false); Replay.stop(false); TV.counter(null); this.attemptDone = false;
    this.active = p; this.turnN = m.n; this.tt = 0;
    if (this.card) { this.card.remove(); this.card = null; }
    if (this.ctx.isLocalHuman(p) || p.cpu || true) this.card = new Card(p, this.ctx.isLocalHuman(p) ? this.ctx.keysHint(p, this.actName) : (p.cpu ? 'CPU athlete' : 'Online player'), true);
    TV.lower(pFlag(p), p.name, pCode(p) + ' · ' + this.turnLabel(m) + (p.cpu ? '' : ' · ' + pTag(p)), 2600);
    this.ctx.setSkippable(p.cpu && Net.host);
    this.beginAttempt(p, m);
    this.refreshSide();
    if (this.ctx.isHost()) { clearTimeout(this.toT); this.toT = setTimeout(() => { if (this.active === p && !this.dead) this.ctx.send({ t: 'att', pid: p.id, n: m.n, kg: m.kg, val: null, ok: false, timeout: 1 }); }, this.turnLimit || 30000); }
  }
  refreshSide() { this.ctx.hud.side(this.parts.map(p => ({ color: p.color, name: p.name, val: this.sideVal(p), act: p === this.active }))); }
  dispose() { this.dead = true; clearTimeout(this.toT); TV.counter(null); if (this.card) this.card.remove(); this.objs && this.objs.forEach(o => World.scene.remove(o)); }
}

/* ---------- run-up event shared by long jump and javelin ---------- */
class RunupEv extends TurnEv {
  constructor(parts, seed, ctx, cfg) {
    super(parts, seed, ctx);
    Object.assign(this, cfg); this.actName = cfg.actName;
    this.order = []; for (let n = 0; n < 3; n++) parts.forEach(p => this.order.push({ pid: p.id, n }));
    this.objs = [];
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen(this.name, parts.map(p => [p.name, '']), '3 attempts each - best counts');
    World.camTo(V3(this.start - 2, 2.2, this.z + this.camSide * 7), V3(this.start + 5, 1, this.z), 2, 45); World.camSnap();
    const lx = (this.start + this.line) / 2;
    this.playIntro({ x: lx, z: this.z, a0: -1.2, sub: '3 attempts · best counts',
      sweep: { fov: 30, p0: V3(this.line + 4, 0.5, this.z - 2.4), p1: V3(this.line + 1, 0.8, this.z - 1.6), l0: V3(this.line - 6, 0.4, this.z), l1: V3(this.line - 10, 0.6, this.z) },
      wide: { fov: 40, p0: V3(this.waitX - 6, 2.6, this.waitZ + 5), p1: V3(this.waitX - 4, 2.2, this.waitZ + 4), l0: V3(this.waitX + 2, 1.0, this.waitZ), l1: V3(this.waitX + 2, 1.1, this.waitZ) } });
    this.extras = [];
  }
  nextTurn() { return this.order.shift() || null; }
  turnLabel(m) { return 'Attempt ' + (m.n + 1) + ' of 3'; }
  sideVal(p) { const s = p.att.map(v => v == null ? 'X' : v.toFixed(2)).join(' · '); return s || '-'; }
  recordAtt(p, m) { if (m.val != null && (p.best == null || m.val > p.best)) p.best = m.val; }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.best, note: p.best == null ? 'NM' : '', att: p.att.map(v => v == null ? 'X' : v.toFixed(2)).join('  ') })); }
  quickAtt(p) {
    const r = this.rnd, sk = p.skill || 0.6;
    const v = this.vmax * clamp(0.87 + 0.11 * sk + (r() - 0.5) * 0.06, 0.6, 1);
    const ang = this.optAng + (r() - 0.5) * 18 * (1.2 - sk);
    const foul = r() < 0.12 * (1.25 - sk) || (this.key === 'javelin' && ang < 9);
    const d = this.distance(v, ang) - (0.05 + r() * 0.45 * (1.2 - sk));
    return foul ? { val: null, ok: false } : { val: +d.toFixed(2), ok: true };
  }
  skipText(m) { return m.ok ? m.val.toFixed(2) + ' m' : 'FOUL'; }
  beginAttempt(p, m) {
    this.lineup();
    const s = this.st = { p, ph: 'ready', x: this.start, v: 0, ang: 0, n: 0, fl: null, netX: this.start, netV: 0, netT: 0 };
    this.rec = new Rec([p.ath], this.extras);
    rhyReset(s);
    p.ath.g.position.set(this.start, 0, this.z); p.ath.face(Math.PI / 2); p.ath.setPose(POSES.ready);
    if (p.brain) { p.brain.reset(1.2); p.brain.angT = this.optAng + (this.rnd() - 0.5) * 18 * (1.2 - p.skill); p.brain.margin = 0.05 + this.rnd() * 0.5 * (1.2 - p.skill); p.brain.holding = false; }
    this.onBegin && this.onBegin(p);
    World.camTo(V3(this.start - 2, 2.2, this.z + this.camSide * 7), V3(this.start + 5, 1, this.z), 2, 45);
  }
  lineup() {
    this.parts.forEach((p, i) => {
      if (p === this.active) return;
      p.ath.g.position.set(this.waitX + (i % 4) * 1.1, 0, this.waitZ + Math.floor(i / 4) * 1.1); p.ath.face(this.waitFace); p.ath.g.position.y = 0;
    });
  }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p)) return;
    if (kind === 'tap' && down && (s.ph === 'ready' || s.ph === 'run')) { if (s.ph === 'ready' && this.tt < 0.6 || Cine.active) return; s.ph = 'run'; rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002)); if (this.ctx.isLocalHuman(p)) Audio2.tap(); }
    else if (kind === 'act' && s.ph === 'run' && down) { s.ph = 'hold'; s.ang = 0; }
    else if (kind === 'act' && s.ph === 'hold' && !down) this.release(s);
  }
  release(s) {
    if (s.ph !== 'hold') return; s.ph = 'rel';
    const foul = s.x > this.line;
    const d = this.distance(s.v, s.ang);
    const meas = foul ? null : +(d - (this.line - s.x)).toFixed(2);
    this.ctx.send({ t: 'rel', pid: s.p.id, x: +s.x.toFixed(3), v: +s.v.toFixed(3), ang: +s.ang.toFixed(2), d: +d.toFixed(3), meas, foul });
  }
  msg2(m) {
    if (m.t === 'rel') { const s = this.st; if (!s || s.p.id !== m.pid) return; s.ph = 'air'; s.fl = { x0: m.x, v: m.v, ang: m.ang, d: m.d, meas: m.meas, foul: m.foul, t: 0 }; s.x = m.x; this.rec.mark('rel'); this.onRelease(s);
      if (Math.abs(m.ang - this.optAng) <= 3 && !m.foul && this.ctx.isLocalHuman(s.p)) TV.pop('PERFECT ANGLE!', 'green small', 1200); }
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p);
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    // idle others
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned && (s.ph === 'ready' || s.ph === 'run' || s.ph === 'hold')) {
      if (p.brain && this.tt > 1.0) {
        if (s.ph === 'ready') { s.ph = 'run'; p.brain.reset(this.tt); }
        if (s.ph === 'run') {
          for (const tt of p.brain.taps(this.tt, dt)) rhyTap(s, tt);
          const holdDur = p.brain.angT / this.angRate;
          if (s.x >= this.line - p.brain.margin - s.v * holdDur) { s.ph = 'hold'; s.ang = 0; }
        } else if (s.ph === 'hold' && s.ang >= p.brain.angT) this.release(s);
      }
      if (s.ph === 'run') { s.needle = rhyNeedle(s, this.tt); const r = rhySpeed(s, s.needle, this.vmax, dt); if (r.ev && this.card) { this.card.flash(); Audio2.ooh(); } }
      if (s.ph === 'hold') { s.ang += this.angRate * dt; s.v *= Math.exp(-0.05 * dt); s.needle = 0; if (s.ang >= this.angMax) this.release(s); }
      s.x += s.v * dt;
      if ((s.ph === 'run' || s.ph === 'hold') && s.x > this.line + this.overrun) { s.ph = 'hold'; s.ang = 0; this.release(s); }
    } else if (!owned && (s.ph === 'ready' || s.ph === 'run' || s.ph === 'hold')) {
      const age = Math.min(0.5, performance.now() / 1000 - s.netT);
      s.x += (s.netX + s.netV * age - s.x) * Math.min(1, dt * 8); s.v = s.netV;
    }
    // animation + camera
    if (s.ph === 'ready') { ath.blendTo(POSES.ready, dt, 4); this.carry && this.carry(s, dt); }
    else if (s.ph === 'run' || s.ph === 'hold') {
      ath.g.position.x = s.x; ath.g.position.y = 0;
      if (s.ph === 'hold' && this.holdPose) { ath.run(dt, s.v, 0); ath.blendTo(this.holdPose, dt, 8); } else ath.run(dt, Math.max(s.v, 0.5), clamp(1 - (s.x - this.start) / 25, 0, 1) * 0.4);
      this.carry && this.carry(s, dt);
      const left = this.line - s.x;
      if (left > 7 && s.ph === 'run') World.camTo(V3(s.x - 5.2, 1.9, this.z + this.camSide * 1.6), V3(s.x + 7, 1.1, this.z), 4.5, 50);
      else World.camTo(V3(s.x - 3, 2.4, this.z + this.camSide * 8), V3(s.x + 5, 1, this.z), 3.5, 45);
    } else this.flight(s, dt);
    // HUD
    if (this.card) {
      const c = this.card;
      if (s.ph === 'hold') { c.zones(0, 0); c.needle(clamp(s.ang / 90, 0, 1)); c.zones(this.optAng / 90 - 0.06, this.optAng / 90 + 0.06, '#334', '#334'); c.status(`Angle <b>${s.ang.toFixed(0)}°</b> - release near ${this.optAng}°`); }
      else if (s.ph === 'run' || s.ph === 'ready') { c.zones(RHY.G0, RHY.G1); c.needle(s.needle || 0); const left = this.line - s.x; c.status(s.ph === 'ready' ? 'Tap to start your run-up' : left > 0 ? `${left.toFixed(1)} m to the line - hold <b>${this.actName}</b> to set the angle` : '<b style="color:#ff7070">Over the line!</b>'); }
      c.speed((s.v * 3.6).toFixed(0) + ' km/h');
    }
  }
  distance(v, ang) {
    const a = clamp(ang * 45 / this.optAng, 0, 180) * DEG;
    return Math.max(0.5, this.k * v * v * Math.max(0.12, Math.sin(2 * a)) / 9.81 + this.base);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || !(s.ph === 'run' || s.ph === 'hold' || s.ph === 'ready')) return {}; return { [s.p.id]: [+s.x.toFixed(2), +s.v.toFixed(2), s.ph === 'hold' ? 2 : 1, +s.ang.toFixed(1), +(s.needle || 0).toFixed(2)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p)) return; s.netX = a[0]; s.netV = a[1]; s.netT = performance.now() / 1000; if (s.ph === 'ready' || s.ph === 'run' || s.ph === 'hold') s.ph = a[2] === 2 ? 'hold' : 'run'; s.ang = a[3]; s.needle = a[4]; }
  finishAttempt(s, txt, good) {
    const p = s.p; p.lastOk = good; this.rec.mark('land');
    const lead = good && !this.parts.some(q => q.best != null && q.best >= s.fl.meas);
    TV.pop(good ? txt : 'FOUL', good ? 'gold' : 'red', 1700);
    if (good && lead) setTimeout(() => { if (!this.dead && this.st === s) TV.pop('NEW LEADER', 'green small', 1200); }, 700);
    if (good && (lead || this.ctx.isLocalHuman(p))) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayAtt(s); }, 1100);
    if (good) { World.excite(0.75); Audio2.cheer(); } else { Audio2.ooh(); World.excite(0.35); }
    if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: s.fl.meas, ok: !s.fl.foul }); }, 1500);
  }
}

class LongJumpEv extends RunupEv {
  constructor(parts, seed, ctx) {
    const L = SITES.lj;
    super(parts, seed, ctx, { key: 'longjump', name: 'LONG JUMP', start: L.start, line: L.board, z: L.z, vmax: 11.0, optAng: 22, angRate: 55, angMax: 70, k: 0.72, base: 0, overrun: 0.35, camSide: -1, actName: 'JUMP (hold, release)', waitX: L.start - 6, waitZ: L.z + 3.5, waitFace: Math.PI / 2 });
    this.marks = [];
  }
  onRelease(s) { Audio2.whoosh(); }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    f.t += dt;
    const fx = f.foul && f.d < 0.6 ? 0.5 : f.d;
    const T = 0.5 + fx * 0.065, u = clamp(f.t / T, 0, 1);
    const H = 0.15 + 0.75 * Math.sin(clamp(f.ang * 45 / 22, 0, 90) * DEG) * clamp(f.v / 10, 0.4, 1.1);
    const x = f.x0 + fx * u;
    if (!f.landed) {
      ath.g.position.set(x, 4 * H * u * (1 - u), this.z);
      ath.blendTo(u < 0.65 ? POSES.ljAir : POSES.ljLand, dt, u < 0.65 ? 7 : 10);
      if (u < 0.6) { ath.pose.thL += Math.sin(f.t * 14) * 0.02; }
      World.camTo(V3(x - 2.5, 2.2, this.z + this.camSide * 7.5), V3(x + 2, 0.8, this.z), 4, 45);
      if (u >= 1) {
        f.landed = true; f.lt = 0;
        if (x > SITES.lj.pitA - 0.3) { World.puff.burst(x, 0, this.z); Audio2.sand(); const m = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a6c42, roughness: 1 })); m.position.set(x - 0.05, 0.025, this.z); World.scene.add(m); this.objs.push(m); }
        this.finishAttempt(s, f.foul ? '🚩 FOUL' : f.meas.toFixed(2) + ' m', !f.foul);
      }
    } else {
      f.lt += dt; ath.g.position.y = 0;
      ath.blendTo(f.lt > 0.9 ? (f.foul ? POSES.sad : POSES.cheer) : POSES.ljLand, dt, 3);
      World.camTo(V3(x - 1, 2.6, this.z + this.camSide * 6), V3(x - 0.5, 0.4, this.z), 2, 45);
    }
    if (this.card) this.card.status(f.landed ? (f.foul ? 'Foul - over the board' : `<b>${f.meas.toFixed(2)} m</b>  (angle ${f.ang.toFixed(0)}°)`) : 'Flying…');
  }
  replayAtt(s) {
    const R = this.rec, t0 = R.marks.rel, a = s.p.ath;
    Replay.play(R, t0 - 0.9, R.marks.land + 0.25, 0.4, u => ({ p: V3(a.g.position.x - 2.5 + u * 2, 1.1, this.z - 7), l: V3(a.g.position.x + 0.8, a.g.position.y + 0.8, this.z), fov: 40 }), null);
  }
  dispose() { super.dispose(); }
}

class JavelinEv extends RunupEv {
  constructor(parts, seed, ctx) {
    const J = SITES.jav;
    super(parts, seed, ctx, { key: 'javelin', name: 'JAVELIN', start: J.start, line: J.line, z: J.z, vmax: 8.6, optAng: 36, angRate: 48, angMax: 75, k: 0.93, base: 0, overrun: 1.5, camSide: -1, actName: 'THROW (hold, release)', waitX: J.start - 5, waitZ: J.z + 4, waitFace: Math.PI / 2 });
    this.jav = makeJavelin(); World.scene.add(this.jav); this.objs.push(this.jav); this.extras.push(this.jav);
    this.holdPose = POSES.javDraw;
    this.v1 = new THREE.Vector3();
  }
  distance(v, ang) {
    const Vr = 12 + v * 2.25, a = clamp(ang * 45 / this.optAng, 0, 180) * DEG;
    let d = this.k * Vr * Vr * Math.max(0.1, Math.sin(2 * a)) / 9.81;
    return Math.max(3, d);
  }
  onBegin(p) { this.jav.visible = true; }
  carry(s, dt) {
    const ath = s.p.ath;
    if (s.ph !== 'hold') { const tp = ath.pose; tp.shR = 2.0; tp.saR = 0.5; tp.elR = 1.9; tp.shL = 0.6 + 0.4 * Math.sin(ath.phase * 6.283); ath.apply(); }
    ath.handPos(false, this.v1);
    this.jav.position.copy(this.v1); this.jav.position.x += 0.1;
    this.jav.rotation.set(0, 0, s.ph === 'hold' ? 0.3 : 0.12);
  }
  onRelease(s) {
    const f = s.fl; f.flat = f.ang < 9; if (f.flat && !f.foul) { f.foul = true; f.meas = null; f.flatFoul = true; }
    Audio2.whoosh();
  }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    f.t += dt;
    // throwing motion then follow-through
    ath.g.position.x = f.x0 + Math.min(f.t, 0.6) * f.v * 0.5;
    ath.blendTo(f.t < 0.5 ? POSES.javThrow : (f.landed && f.lt > 0.6 ? (f.foul ? POSES.sad : POSES.cheer) : POSES.ready), dt, f.t < 0.5 ? 14 : 4);
    const T = 1.4 + f.d / 28, u = clamp(f.t / T, 0, 1);
    const H = clamp(f.d * Math.tan(clamp(f.ang, 5, 70) * DEG) / 4 * 0.55, 1.5, 32);
    const h0 = 2.0;
    const x = f.x0 + 0.3 + f.d * u, y = h0 * (1 - u) + 4 * H * u * (1 - u);
    if (!f.landed) {
      const dx = f.d / T, dy = -h0 / T + 4 * H * (1 - 2 * u) / T;
      this.jav.position.set(x, Math.max(0.05, y), this.z); this.jav.rotation.set(0, 0, Math.atan2(dy, dx));
      if (f.t > 0.3) World.camTo(V3(x - 9, y + 2.5, this.z - 9), V3(x + 2, y * 0.8, this.z), 3.5, 45);
      if (u >= 1) {
        f.landed = true; f.lt = 0;
        if (f.flatFoul) { this.jav.rotation.z = 0; this.jav.position.y = 0.03; }
        else { this.jav.rotation.z = -0.5; this.jav.position.y = 0.45; }
        World.puff.burst(x + 1.2, 0, this.z, 0x6b5a3a); Audio2.thud();
        if (!f.foul) { const fl = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xffffff })); pole.position.y = 0.6; fl.add(pole); const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), new THREE.MeshStandardMaterial({ color: s.p.color, side: THREE.DoubleSide })); flag.position.set(0.2, 1.05, 0); fl.add(flag); fl.position.set(x + 1.2, 0, this.z + 0.6); World.scene.add(fl); this.objs.push(fl); }
        this.finishAttempt(s, f.foul ? (f.flatFoul ? '🚩 FLAT - NO THROW' : '🚩 FOUL') : f.meas.toFixed(2) + ' m', !f.foul);
      }
    } else { f.lt += dt; World.camTo(V3(this.jav.position.x - 3, 3, this.z - 7), V3(this.jav.position.x, 0.5, this.z), 2, 45); }
    if (this.card) this.card.status(f.landed ? (f.foul ? (f.flatFoul ? 'Too flat - the tip must land first' : 'Foul - over the line') : `<b>${f.meas.toFixed(2)} m</b> (angle ${f.ang.toFixed(0)}°)`) : 'In flight…');
  }
  replayAtt(s) {
    const R = this.rec, t0 = R.marks.rel, a = s.p.ath, J = this.jav;
    Replay.play(R, t0 - 1.0, t0 + 1.4, 0.4, u => u < 0.45
      ? { p: V3(a.g.position.x + 2.2, 1.6, this.z - 3.2), l: V3(a.g.position.x, 1.5, this.z), fov: 38 }
      : { p: V3(J.position.x - 3.5, J.position.y + 0.8, this.z - 3), l: V3(J.position.x + 1, J.position.y, this.z), fov: 40 }, null);
  }
}

/* ============================================================
   WEIGHTLIFTING: clean & jerk with an increasing weight ladder
   PULL (tap fast) -> CATCH (timing) -> STAND (tap fast) -> JERK (timing) -> HOLD (balance)
   ============================================================ */
const WL_LADDER = [100, 115, 130, 145, 160, 172, 184, 195, 205, 215, 225, 235, 245, 255, 265, 275];
const WL_CODES = ['ready', 'pull', 'catch', 'stand', 'jerk', 'hold', 'good', 'fail'];
class LiftEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.name = 'WEIGHTLIFTING'; this.actName = 'TIMING'; this.key = 'lifting';
    this.round = 0; this.queue = []; this.misses = new Map(); parts.forEach(p => { this.misses.set(p.id, 0); p.lastOk = null; });
    this.objs = []; this.bar = null; this.barKg = 0; this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3();
    this.W = SITES.wl; this.floorY = 0.66;
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen('WEIGHTLIFTING', parts.map(p => [p.name, '']), 'Clean & jerk - the bar gets heavier!');
    World.camTo(V3(this.W.x + 2, 2.6, this.W.z - 7.5), V3(this.W.x, 1.4, this.W.z), 1.5, 42); World.camSnap();
    const W = this.W;
    this.playIntro({ x: W.x, z: W.z, a0: -2.0, sub: 'Clean & jerk · 2 misses and out',
      sweep: { fov: 32, p0: V3(W.x - 4, 0.9, W.z - 3), p1: V3(W.x + 3, 1.1, W.z - 3.4), l0: V3(W.x, 1.0, W.z), l1: V3(W.x, 1.2, W.z) },
      wide: { fov: 40, p0: V3(W.x + 2, 2.6, W.z - 8), p1: V3(W.x + 3, 2.2, W.z - 7), l0: V3(W.x + 4, 1.0, W.z - 1), l1: V3(W.x + 4, 1.1, W.z - 1) } });
  }
  nextTurn() {
    if (!this.queue.length) {
      const alive = this.parts.filter(p => this.misses.get(p.id) < 2);
      if (!alive.length || this.round >= WL_LADDER.length) return null;
      this.queue = alive.map(p => ({ pid: p.id, n: this.round, kg: WL_LADDER[this.round] }));
      this.lastRoundN = alive.length; this.lastRoundFails = 0; this.round++;
    }
    return this.queue.shift();
  }
  turnLabel(m) { return m.kg + ' kg  ·  ' + (2 - this.misses.get(m.pid)) + ' miss' + (2 - this.misses.get(m.pid) === 1 ? '' : 'es') + ' left'; }
  sideVal(p) { return (p.best ? p.best + ' kg' : '-') + ' ' + '✖'.repeat(this.misses.get(p.id) || 0); }
  recordAtt(p, m) {
    if (m.ok) { if (!p.best || m.kg > p.best) p.best = m.kg; } else { this.misses.set(p.id, (this.misses.get(p.id) || 0) + 1); this.lastRoundFails = (this.lastRoundFails || 0) + 1; }
  }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.best || null, note: p.best ? '' : 'NM', att: (this.misses.get(p.id) || 0) + ' miss', tie: -(this.misses.get(p.id) || 0) })); }
  quickAtt(p, nx) {
    const kg = nx.kg || WL_LADDER[Math.max(0, this.round - 1)], d = clamp((kg - 100) / 120, 0, 1.3), sk = p.skill || 0.6;
    const ok = this.rnd() < clamp(1.08 - d * (1.2 - sk * 0.65), 0.04, 0.97);
    return { kg, val: ok ? kg : null, ok };
  }
  skipText(m) { return m.kg + ' kg ' + (m.ok ? 'GOOD' : 'NO LIFT'); }
  lineup() {
    this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.W.x + 5.5 + (i % 3) * 0.9, 0, this.W.z - 1.5 + Math.floor(i / 3) * 1.0); p.ath.face(-Math.PI / 2 - 0.5); p.ath.g.position.y = 0; });
  }
  beginAttempt(p, m) {
    this.lineup();
    if (this.bar) { World.scene.remove(this.bar); }
    this.bar = makeBarbell(m.kg); this.barKg = m.kg; World.scene.add(this.bar);
    this.barFloor = V3(this.W.x, this.floorY + 0.225, this.W.z - 0.32);
    this.bar.position.copy(this.barFloor); this.bar.rotation.set(0, 0, 0);
    const d = clamp((m.kg - 100) / 120, 0, 1.3);
    this.st = { p, kg: m.kg, d, ph: 'ready', P: 0, P2: 0, m: 0, b: 0, bv: 0, holdT: 0, phT: 0, win: 0.62, ww: 0.24 - 0.11 * Math.min(d, 1.2), sweep: 1.15 - 0.4 * Math.min(d, 1.2), barV: 0, dropped: false, ok: null };
    p.ath.g.position.set(this.W.x, this.floorY, this.W.z + 1.4); p.ath.face(Math.PI); p.ath.setPose(POSES.stand);
    this.rec = new Rec([p.ath], [this.bar]);
    World.judgeLights.forEach(l => l.material.color.setHex(0x222222));
    if (p.brain) { p.brain.reset(1.6); }
    World.camTo(V3(this.W.x + 1.6, 1.9, this.W.z - 5.2), V3(this.W.x, 1.3, this.W.z), 1.5, 42);
    World.drawScreen('WEIGHTLIFTING', this.parts.map(q => [q.name, q.best ? q.best + ' kg' : '-', q === p ? '#ffd34d' : '#fff']), p.name + ' - ' + m.kg + ' kg');
  }
  setPh(s, ph) { s.ph = ph; s.phT = 0; s.m = 0; }
  input(p, kind, down) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap') {
      if (s.ph === 'ready' && this.tt > 1.3) this.setPh(s, 'pull');
      if (s.ph === 'pull') { s.P += 0.085 * (1 - 0.32 * s.d); if (this.ctx.isLocalHuman(p)) Audio2.tap(); }
      else if (s.ph === 'stand') { s.P2 += 0.09 * (1 - 0.28 * s.d); if (this.ctx.isLocalHuman(p)) Audio2.tap(); }
      else if (s.ph === 'hold') s.bv -= 0.75;
    } else if (kind === 'act') {
      if (s.ph === 'catch' || s.ph === 'jerk') {
        const hit = Math.abs(s.m - s.win) <= s.ww / 2;
        if (hit && this.ctx.isLocalHuman(p)) TV.pop(Math.abs(s.m - s.win) <= s.ww / 5 ? 'PERFECT!' : 'GOOD!', 'green small', 900);
        if (hit) { if (s.ph === 'catch') { this.setPh(s, 'stand'); s.P2 = 0; Audio2.thud(); } else { this.setPh(s, 'hold'); s.b = (this.rnd() - 0.5) * 0.2; s.bv = (this.rnd() - 0.5) * 0.6; Audio2.thud(); } }
        else this.fail(s, s.ph === 'catch' ? 'Missed the catch' : 'Missed the jerk');
      } else if (s.ph === 'hold') s.bv += 0.75;
    }
  }
  fail(s, why) { if (s.ok !== null) return; s.why = why; this.setPh(s, 'fail'); s.ok = false; }
  update(dt) {
    this.t += dt; this.tt += dt;
    const s = this.st; this.parts.forEach(q => { if (!s || q !== s.p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p);
    s.phT += dt; if (s.ph !== 'ready') this.tickRec(dt); this.timeoutHud();
    if (owned) {
      // CPU decisions
      if (p.brain) {
        const B = p.brain, sk = p.skill;
        if (s.ph === 'ready' && this.tt > 1.6) this.setPh(s, 'pull');
        if (s.ph === 'pull' || s.ph === 'stand') { const n = B.taps(this.tt, dt).length; const k = 1.05 + sk * 0.45 - s.d * 0.25; for (let i = 0; i < n; i++) { if (s.ph === 'pull') s.P += 0.085 * (1 - 0.32 * s.d) * k; else s.P2 += 0.09 * (1 - 0.28 * s.d) * k; } }
        if ((s.ph === 'catch' || s.ph === 'jerk')) { if (B.aim === undefined || B.aimPh !== s.ph) { B.aimPh = s.ph; B.aim = s.win + (this.rnd() - 0.5) * (0.5 - sk * 0.3 + s.d * 0.12); } if (s.m >= B.aim) { B.aim = 9; this.input(p, 'act', true); } }
        if (s.ph === 'hold') { const err = s.b + s.bv * 0.25; if (this.rnd() < dt * (4 + sk * 6)) { if (err > 0.15) this.input(p, 'tap', true); else if (err < -0.15) this.input(p, 'act', true); } }
      }
      if (s.ph === 'ready' && this.tt > 8) this.setPh(s, 'pull');
      if (s.ph === 'pull') { s.P = Math.max(0, s.P - (0.25 + 0.45 * s.d) * dt); if (s.P >= 1) { this.setPh(s, 'catch'); Audio2.whoosh(); } else if (s.phT > 4.5) this.fail(s, 'Could not pull it up'); }
      else if (s.ph === 'stand') { s.P2 = Math.max(0, s.P2 - (0.3 + 0.35 * s.d) * dt); if (s.P2 >= 1) { this.setPh(s, 'jerk'); } else if (s.phT > 4.2) this.fail(s, 'Stuck in the squat'); }
      else if (s.ph === 'catch' || s.ph === 'jerk') { s.m = s.phT / (s.ph === 'jerk' ? s.sweep * 0.9 : s.sweep); if (s.m >= 1) this.fail(s, 'Too late'); }
      else if (s.ph === 'hold') {
        const gain = 1.3 + 1.6 * s.d;
        s.bv += ((this.rnd() - 0.5) * 3.2 + s.b * gain) * dt; s.bv *= Math.exp(-0.6 * dt); s.b += s.bv * dt; s.holdT += dt;
        if (Math.abs(s.b) >= 1) this.fail(s, 'Lost balance');
        else if (s.holdT >= 2.2) { this.setPh(s, 'good'); s.ok = true; }
      }
      if ((s.ph === 'good' || s.ph === 'fail') && !s.sent && s.phT > 2.0) { s.sent = true; this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, kg: s.kg, val: s.ok ? s.kg : null, ok: s.ok }); }
    }
    // phase-entry effects (all clients)
    if (s.ph !== s.lastPh) {
      const prev = s.lastPh; s.lastPh = s.ph;
      if (s.ph === 'jerk') this.rec.mark('jerk');
      if (s.ph === 'good') { World.judgeLights.forEach(l => l.material.color.setHex(0xffffff)); TV.pop('GOOD LIFT!', 'gold', 1800); this.ctx.hud.big('', s.kg + ' kg', 2200);
        if (this.ctx.isLocalHuman(p) || s.kg >= Math.max(0, ...this.parts.map(q => q.best || 0))) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayLift(s); }, 1500); World.excite(0.95); Audio2.cheer(1.3); p.lastOk = true; s.dropAt = 1.1; }
      if (s.ph === 'fail') { World.judgeLights.forEach(l => l.material.color.setHex(0xe02020)); TV.pop('NO LIFT', 'red', 1700); this.ctx.hud.big('', s.why || '', 2200); Audio2.fail(); World.excite(0.3); Audio2.ooh(); p.lastOk = false; this.dropBar(s); }
      if (s.ph === 'stand' && prev === 'catch') World.excite(0.45);
      if (s.ph === 'hold') World.excite(0.6);
    }
    // --- animation ---
    const P = POSES; let tgt = P.stand, k = 5;
    switch (s.ph) {
      case 'ready': ath.g.position.z += ((this.W.z + 0.12) - ath.g.position.z) * Math.min(1, dt * 1.2); tgt = this.tt > 1.0 ? P.wlSetup : P.ready; k = 3; break;
      case 'pull': tgt = lerpPose(P.wlSetup, P.wlPull, clamp(s.P, 0, 1), this._tp || (this._tp = mkPose())); k = 9; break;
      case 'catch': tgt = s.m < 0.15 ? P.wlPull : P.wlRackSquat; k = 7; break;
      case 'stand': tgt = lerpPose(P.wlRackSquat, P.wlRack, clamp(s.P2, 0, 1), this._tp || (this._tp = mkPose())); k = 8; break;
      case 'jerk': tgt = s.m < 0.5 ? P.wlRack : P.wlDip; k = 6; break;
      case 'hold': tgt = s.holdT > 1.0 ? P.wlOver : P.wlSplit; k = s.holdT > 1.0 ? 3 : 14; break;
      case 'good': tgt = s.dropped ? P.cheer : P.wlOver; k = 4; break;
      case 'fail': tgt = s.phT > 0.5 ? P.sad : P.stand; k = 4; break;
    }
    ath.blendTo(tgt, dt, k);
    if (s.ph === 'hold') { ath.spine.rotation.z = s.b * 0.12; ath.g.rotation.z = 0; }
    // bar follows the hands unless dropped
    if (s.ph === 'good' && !s.dropped && s.phT > (s.dropAt || 1)) this.dropBar(s);
    if (!s.dropped) {
      if (s.ph === 'ready') { this.bar.position.copy(this.barFloor); }
      else {
        ath.handPos(true, this.v1); ath.handPos(false, this.v2); this.v1.add(this.v2).multiplyScalar(0.5);
        if (s.ph === 'pull' && s.P < 0.25) this.v1.lerp(this.barFloor, 1 - s.P / 0.25);
        this.v1.y = Math.max(this.barFloor.y, this.v1.y);
        this.bar.position.lerp(this.v1, Math.min(1, dt * 25));
        this.bar.rotation.z = s.ph === 'hold' ? s.b * 0.15 : 0;
      }
    } else {
      s.barV -= 9.8 * dt; this.bar.position.y += s.barV * dt;
      if (this.bar.position.y <= this.barFloor.y) { this.bar.position.y = this.barFloor.y; if (s.barV < -1.5) { Audio2.clank(); World.puff.burst(this.bar.position.x, this.floorY, this.bar.position.z, 0xffffff); } s.barV = -s.barV * 0.3; if (Math.abs(s.barV) < 0.5) s.barV = 0; }
      this.bar.rotation.z *= 0.9; if (this.bar.position.z > this.W.z - 0.9) this.bar.position.z -= dt * 0.8;
    }
    // camera: slow drift
    const ang = Math.sin(this.t * 0.15) * 0.35;
    World.camTo(V3(this.W.x + Math.sin(ang) * 5.2, 1.9, this.W.z - Math.cos(ang) * 5.2), V3(this.W.x, 1.25, this.W.z), 1.5, 42);
    // HUD
    const c = this.card;
    if (c) {
      c.speed(s.kg + ' kg');
      if (s.ph === 'ready') { c.meterShow(false); c.bar(null); c.status('Get set… then <b>TAP fast</b> to pull the bar'); }
      else if (s.ph === 'pull' || s.ph === 'stand') { c.meterShow(false); c.bar(s.ph === 'pull' ? s.P : s.P2); c.status(s.ph === 'pull' ? '<b>PULL!</b> Tap tap tap!' : '<b>STAND UP!</b> Tap tap tap!'); }
      else if (s.ph === 'catch' || s.ph === 'jerk') { c.bar(null); c.meterShow(true); c.zones(s.win - s.ww / 2, s.win + s.ww / 2, '#2a3242', '#2a3242'); c.needle(clamp(s.m, 0, 1)); c.status(`<b>${s.ph === 'catch' ? 'CATCH' : 'JERK'}!</b> Press ${this.ctx.isLocalHuman(p) ? this.ctx.keyName(p, 'act') : 'ACTION'} in the green`); }
      else if (s.ph === 'hold') { c.bar(null); c.meterShow(true); c.zones(0.12, 0.88); c.needle((s.b + 1) / 2); c.status(`<b>HOLD IT!</b> balance with ${this.ctx.isLocalHuman(p) ? this.ctx.keyName(p, 'tap') + ' ◀ ▶ ' + this.ctx.keyName(p, 'act') : 'both keys'}  ${Math.max(0, 2.2 - s.holdT).toFixed(1)}s`); }
      else if (s.ph === 'good') { c.meterShow(false); c.bar(null); c.status('<b style="color:#4ce07b">GOOD LIFT</b>'); }
      else if (s.ph === 'fail') { c.meterShow(false); c.bar(null); c.status('<b style="color:#ff7070">NO LIFT</b> - ' + (s.why || '')); }
    }
  }
  dropBar(s) { if (s.dropped) return; s.dropped = true; s.barV = 0.5; }
  replayLift(s) {
    const R = this.rec, W = this.W; if (R.marks.jerk == null) return;
    Replay.play(R, R.marks.jerk - 0.2, R.marks.jerk + 2.4, 0.5, u => { const a = -0.9 + u * 1.5; return { p: V3(W.x + Math.sin(a) * 3.4, 0.7 + u * 0.6, W.z - Math.cos(a) * 3.4), l: V3(W.x, 1.7, W.z), fov: 40 }; }, null);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p)) return {}; return { [s.p.id]: [WL_CODES.indexOf(s.ph), +s.P.toFixed(3), +s.P2.toFixed(3), +s.m.toFixed(3), +s.b.toFixed(3), +s.holdT.toFixed(2), s.why || ''] }; }
  applyState(id, a) {
    const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p)) return;
    const ph = WL_CODES[a[0]]; if (ph !== s.ph) { s.ph = ph; s.phT = 0; if (ph === 'good') s.ok = true; if (ph === 'fail') s.ok = false; }
    s.P = a[1]; s.P2 = a[2]; s.m = a[3]; s.b = a[4]; s.holdT = a[5]; s.why = a[6];
  }
  dispose() { super.dispose(); if (this.bar) World.scene.remove(this.bar); World.judgeLights.forEach(l => l.material.color.setHex(0x222222)); }
}

const EVENTS = {
  sprint: { name: '100 m Sprint', icon: '🏃', desc: 'Tap in rhythm. Green = top speed.', make: (p, s, c) => new RaceEv('sprint', p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  hurdles: { name: '110 m Hurdles', icon: '🚧', desc: 'Tap to run, ACTION to jump each hurdle.', make: (p, s, c) => new RaceEv('hurdles', p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  longjump: { name: 'Long Jump', icon: '🦘', desc: 'Run up, hold ACTION at the board, release at ~22°.', make: (p, s, c) => new LongJumpEv(p, s, c), order: 'desc', unit: 'm', fmt: v => v.toFixed(2) + ' m' },
  javelin: { name: 'Javelin', icon: '🎯', desc: 'Run up, hold ACTION, release at ~36°.', make: (p, s, c) => new JavelinEv(p, s, c), order: 'desc', unit: 'm', fmt: v => v.toFixed(2) + ' m' },
  lifting: { name: 'Weightlifting', icon: '🏋️', desc: 'Clean & jerk. Mash, time, balance. Heavier every round.', make: (p, s, c) => new LiftEv(p, s, c), order: 'desc', unit: 'kg', fmt: v => v + ' kg' }
};
const FULL_PROGRAM = ['sprint', 'longjump', 'lifting', 'hurdles', 'javelin'];
