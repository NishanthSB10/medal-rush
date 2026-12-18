'use strict';
/* ============================================================
   CINE: TV-broadcast graphics, cinematic director, slow-mo replays,
   floating feedback words and the field crew (officials, camera rail).
   ============================================================ */

/* ---------- team flags & codes (original, generated per athlete) ---------- */
const FLAG_COLS = ['#d62828', '#ffffff', '#1d4ed8', '#16a34a', '#ffd34d', '#111111', '#f97316', '#0891b2', '#9333ea', '#7f1d1d'];
function makeFlag(seed) {
  const r = mulberry(seed * 7919 + 13); const pick = () => FLAG_COLS[(r() * FLAG_COLS.length) | 0];
  let a = pick(), b = pick(), c = pick(); while (b === a) b = pick(); while (c === b) c = pick();
  return { a, b, c, t: (r() * 3) | 0 };
}
function flagCss(f) {
  if (!f) return '#888';
  if (f.t === 2) return `linear-gradient(135deg, ${f.a} 0 40%, ${f.b} 40% 60%, ${f.c} 60%)`;
  return `linear-gradient(${f.t ? 90 : 180}deg, ${f.a} 0 33.3%, ${f.b} 33.3% 66.6%, ${f.c} 66.6%)`;
}
function flagHtml(f) { return `<span class="flag" style="background:${flagCss(f)}"></span>`; }
function teamCode(name) { const w = String(name).toUpperCase().replace(/[^A-Z ]/g, '').split(' ').filter(Boolean); const s = (w.length > 1 ? w[0][0] + w[1].slice(0, 2) : (w[0] || 'XXX').slice(0, 3)); return (s + 'XXX').slice(0, 3); }

function hashStr(t) { let h = 2166136261; for (const c of String(t)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const _flags = new Map();
function pFlag(p) { const k = p.name + '|' + (p.num || ''); if (!_flags.has(k)) _flags.set(k, makeFlag(hashStr(k))); return _flags.get(k); }
function pCode(p) { return teamCode(p.name); }
function pTag(p) { const hs = (G.sess ? G.sess.parts : G.parts).filter(q => !q.cpu); const i = hs.findIndex(q => q.id === p.id); return 'P' + (i + 1); }
function pTags(p) { return p.cpu ? [] : [pTag(p)]; }
function eventSub() { const S = G.sess; if (!S) return ''; return S.program.length > 1 ? `Medal Rush Games · Event ${S.idx + 1} of ${S.program.length}` : 'Final'; }

/* ---------- broadcast graphics ---------- */
const TV = (() => {
  const root = document.getElementById('tv');
  const el = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; root.appendChild(d); return d; };
  let banner = null, lower = null, badge = null, ctr = null;
  const hide = (d, ms = 350) => { if (!d) return; d.classList.add('out'); setTimeout(() => d.remove(), ms); };
  return {
    /* title strip: big event title with subtitle */
    title(icon, title, sub, ms) {
      hide(banner); banner = el('tvb', `<div class="hd"><span class="ico">${icon}</span><b>${esc(title)}</b><span class="sub">${esc(sub || '')}</span></div>`);
      banner.classList.add('solo'); if (ms) { const b = banner; setTimeout(() => { if (banner === b) { hide(b); banner = null; } }, ms); }
    },
    /* table banner: start list / round results / medal tally */
    table(icon, title, sub, cols, rows, opts = {}) {
      hide(banner);
      const gc = `grid-template-columns:34px 32px 46px minmax(110px,1fr)${cols.map(c => ' ' + (c.w || 54) + 'px').join('')}`;
      const head = `<div class="tr th" style="${gc}"><span></span><span></span><span></span><span></span>${cols.map(c => `<span class="${c.cls || ''}">${c.h}</span>`).join('')}</div>`;
      const body = rows.map((r, i) => `<div class="tr${r.me ? ' me' : ''}" style="${gc};animation-delay:${0.05 * i + 0.15}s"><span class="rk">${r.rank ?? ''}</span>${flagHtml(r.flag)}<span class="cd">${r.code || ''}</span><span class="nm">${esc(r.name)}${(r.tags || []).map(t => `<i class="tag${/PB|REC/.test(t) ? ' gold' : ''}">${esc(t)}</i>`).join('')}</span>${r.cells.map((c, k) => `<span class="${cols[k].cls || ''}">${c}</span>`).join('')}</div>`).join('');
      banner = el('tvb' + (opts.right ? ' right' : ''), `<div class="hd"><span class="ico">${icon}</span><b>${esc(title)}</b><span class="sub">${esc(sub || '')}</span></div>${head}${body}`);
      if (opts.ms) { const b = banner; setTimeout(() => { if (banner === b) { hide(b); banner = null; } }, opts.ms); }
      return banner;
    },
    hideBanner() { hide(banner); banner = null; },
    /* lower third: flag + name + info line */
    lower(flag, name, info, ms) {
      hide(lower, 250); lower = el('tvl', `${flagHtml(flag)}<div><b>${esc(name)}</b><span>${info || ''}</span></div>`);
      if (ms) { const l = lower; setTimeout(() => { if (lower === l) { hide(l); lower = null; } }, ms); }
    },
    hideLower() { hide(lower, 250); lower = null; },
    /* big floating word ("SPEED LOCK", "FOUL", "PERFECT!") */
    pop(text, kind = 'gold', ms = 1400) {
      const d = el('pop ' + kind, `<span>${text}</span>`); d.style.animationDuration = ms + 'ms'; setTimeout(() => d.remove(), ms + 50);
    },
    replay(on) { if (on && !badge) badge = el('rpl', '<i></i>REPLAY'); else if (!on && badge) { badge.remove(); badge = null; } },
    letterbox(on) { document.body.classList.toggle('cinema', !!on); },
    counter(text) { if (!text) { if (ctr) { ctr.remove(); ctr = null; } return; } if (!ctr) ctr = el('tvc', ''); if (ctr.textContent !== text) ctr.textContent = text; },
    skipHint(on) { document.getElementById('skipHint').classList.toggle('hidden', !on); },
    clear() { this.hideBanner(); this.hideLower(); this.replay(false); this.counter(null); this.letterbox(false); this.skipHint(false); }
  };
})();

/* ---------- cinematic director ---------- */
const ease = u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
const Cine = {
  active: false, shots: [], i: 0, t: 0, onDone: null, pace: 0.8,
  _p: new THREE.Vector3(), _l: new THREE.Vector3(), _fp: new THREE.Vector3(), _fl: new THREE.Vector3(), _bl: 0, _bd: 0.4,
  /* shot: { d, p0, p1, l0, l1, fov, cam(u)->{p,l}, on(), keep (ignore pace), linear }
     Shots play a little faster than authored (pace) and neighbouring shots are joined by a quick
     eased swish instead of a jump cut; far-apart shots still hard-cut like a TV director. */
  play(shots, onDone, skippable = true) {
    this.end(false);
    this.active = true; this.shots = shots; this.i = 0; this.t = 0; this.started = performance.now(); this.onDone = onDone; this.skippable = skippable; this._bl = 0;
    World.rig.lock = true; TV.letterbox(true); TV.skipHint(skippable);
    this.startShot(true);
  },
  pose(s, u, outP, outL) {
    const e = s.linear ? u : ease(u);
    if (s.cam) { const c = s.cam(u); outP.copy(c.p); outL.copy(c.l); }
    else { outP.copy(s.p0).lerp(s.p1 || s.p0, e); outL.copy(s.l0).lerp(s.l1 || s.l0, e); }
  },
  startShot(first) {
    const s = this.shots[this.i]; if (!s) return;
    if (s.on) s.on();
    this._bl = 0;
    if (!first) {
      this.pose(s, 0, this._fp, this._fl);
      const d = this._fp.distanceTo(this._p), ang = this._fl.clone().sub(this._fp).normalize().dot(this._l.clone().sub(this._p).normalize());
      if (d < 14 && ang > 0.2) { this._fp.copy(this._p); this._fl.copy(this._l); this._bl = this._bd; }
    }
  },
  update(dt) {
    if (!this.active) return;
    const s = this.shots[this.i]; if (!s) { this.end(true); return; }
    const dur = s.d * (s.keep ? 1 : this.pace);
    this.t += dt; const u = Math.min(1, this.t / dur), e = s.linear ? u : ease(u);
    this.pose(s, u, this._p, this._l);
    if (this._bl > 0) { this._bl = Math.max(0, this._bl - dt); const k = ease(1 - this._bl / this._bd); this._p.lerpVectors(this._fp, this._p, k); this._l.lerpVectors(this._fl, this._l, k); }
    World.setCam(this._p, this._l, s.fov ? (Array.isArray(s.fov) ? s.fov[0] + (s.fov[1] - s.fov[0]) * e : s.fov) : null);
    if (this.t >= dur) { this.i++; this.t = 0; if (this.i >= this.shots.length) this.end(true); else this.startShot(false); }
  },
  skip() { if (this.active && this.skippable) { if (performance.now() - this.started > 500) this.end(true); return true; } return false; },
  end(callDone) {
    if (!this.active) return; this.active = false; World.rig.lock = false; TV.letterbox(false); TV.skipHint(false); TV.hideLower();
    const f = this.onDone; this.onDone = null; if (callDone && f) f();
  }
};

/* ---------- motion recorder + slow-motion replay ---------- */
class Rec {
  /* fixed-size ring buffer (no per-frame allocations) of athlete poses + extra objects */
  constructor(aths, extras) {
    this.aths = aths; this.extras = extras || []; this.t = 0; this.marks = {};
    this.K = POSE_KEYS.length; this.SA = 5 + this.K; this.SE = 7; this.S = aths.length * this.SA + 8 * this.SE;
    this.cap = 7 * 60 + 8; this.data = new Float32Array(this.cap * this.S); this.times = new Float64Array(this.cap); this.n = 0; this.head = 0;
  }
  tick(dt) {
    this.t += dt; const S = this.S, o0 = this.head * S, D = this.data;
    this.times[this.head] = this.t;
    this.aths.forEach((a, i) => { let o = o0 + i * this.SA; const P = a.g.position; D[o++] = P.x; D[o++] = P.y; D[o++] = P.z; D[o++] = a.g.rotation.y; D[o++] = a.g.visible ? 1 : 0; for (let k = 0; k < this.K; k++) D[o++] = a.pose[POSE_KEYS[k]]; });
    const eb = o0 + this.aths.length * this.SA;
    this.extras.forEach((e, i) => { if (i >= 8) return; let o = eb + i * this.SE; D[o++] = e.position.x; D[o++] = e.position.y; D[o++] = e.position.z; D[o++] = e.rotation.x; D[o++] = e.rotation.y; D[o++] = e.rotation.z; D[o++] = e.visible ? 1 : 0; });
    this.head = (this.head + 1) % this.cap; this.n = Math.min(this.cap, this.n + 1);
  }
  idx(j) { return (this.head - this.n + j + this.cap) % this.cap; }   // j-th oldest frame
  time(j) { return this.times[this.idx(j)]; }
  get length() { return this.n; }
  mark(name) { this.marks[name] = this.t; }
}
const Replay = {
  active: false, _pose: null,
  /* plays rec between t0..t1 at speed, with a camera function cam(u, rec) */
  play(rec, t0, t1, speed, cam, onDone) {
    if (!rec || rec.length < 3) { onDone && onDone(); return false; }
    t0 = Math.max(rec.time(0), t0); t1 = Math.min(rec.time(rec.length - 1), t1);
    if (t1 - t0 < 0.3) { onDone && onDone(); return false; }
    this.active = true; this.rec = rec; this.t0 = t0; this.t1 = t1; this.rt = t0; this.speed = speed; this.cam = cam; this.onDone = onDone; this.idx = 0; this.started = performance.now();
    this._pose = this._pose || mkPose();
    World.rig.lock = true; TV.replay(true); TV.letterbox(true); TV.skipHint(true); World.whiteFlash(0.5); Audio2.whoosh();
    World.replayLook && World.replayLook(true);
    this._snap = true; this.apply(0); return true;
  },
  _cp: new THREE.Vector3(), _cl: new THREE.Vector3(),
  apply(dt) {
    const R = this.rec, D = R.data, S = R.S; while (this.idx < R.length - 2 && R.time(this.idx + 1) < this.rt) this.idx++;
    const j0 = this.idx, j1 = Math.min(R.length - 1, j0 + 1), t0 = R.time(j0), t1 = R.time(j1);
    const k = clamp((this.rt - t0) / Math.max(1e-4, t1 - t0), 0, 1), b0 = R.idx(j0) * S, b1 = R.idx(j1) * S;
    const L = (o) => D[b0 + o] + (D[b1 + o] - D[b0 + o]) * k;
    R.aths.forEach((a, i) => {
      const o = i * R.SA;
      a.g.position.set(L(o), L(o + 1), L(o + 2)); a.g.rotation.y = D[b0 + o + 3]; a.g.visible = D[b0 + o + 4] > 0.5;
      for (let q = 0; q < R.K; q++) this._pose[POSE_KEYS[q]] = L(o + 5 + q); a.setPose(this._pose);
    });
    const eb = R.aths.length * R.SA;
    R.extras.forEach((e, i) => { if (i >= 8) return; const o = eb + i * R.SE; e.position.set(L(o), L(o + 1), L(o + 2)); e.rotation.set(D[b0 + o + 3], D[b0 + o + 4], D[b0 + o + 5]); e.visible = D[b0 + o + 6] > 0.5; });
    const u = (this.rt - this.t0) / (this.t1 - this.t0), c = this.cam(clamp(u, 0, 1), this.rec);
    // ease the camera through the replay so per-frame jitter in the authored path never shows in slow motion
    if (this._snap) { this._cp.copy(c.p); this._cl.copy(c.l); this._snap = false; }
    else { const k = 1 - Math.exp(-9 * (dt || 0)); this._cp.lerp(c.p, k); this._cl.lerp(c.l, k); }
    World.setCam(this._cp, this._cl, c.fov);
  },
  update(dt) {
    if (!this.active) return;
    this.rt += dt * this.speed; this.apply(dt);
    if (this.rt >= this.t1) this.stop(true);
  },
  skip() { if (this.active) { if (performance.now() - this.started > 700) this.stop(true); return true; } return false; },
  stop(done) {
    if (!this.active) return; this.active = false; World.rig.lock = false; TV.replay(false); TV.letterbox(false); TV.skipHint(false);
    World.replayLook && World.replayLook(false);
    const f = this.onDone; this.onDone = null; if (done && f) f();
  }
};

/* merge static meshes (any materials) into one vertex-coloured mesh in the space of `space` */
function bakeMeshes(roots, space) {
  space.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(space.matrixWorld).invert(), m = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3(), c = new THREE.Color();
  const P = [], N = [], C = [];
  const vis = o => { for (let p = o; p && p !== space; p = p.parent) if (!p.visible) return false; return true; };
  roots.forEach(r => {
    r.updateMatrixWorld(true);
    r.traverse(x => {
      if (!x.isMesh || x.isInstancedMesh || !vis(x)) return;
      const g = x.geometry, pa = g.attributes.position, na = g.attributes.normal, mt = Array.isArray(x.material) ? x.material[0] : x.material;
      if (!pa || !na || !mt || !mt.color || (mt.transparent && mt.opacity < 0.5)) return;
      c.copy(mt.color); m.multiplyMatrices(inv, x.matrixWorld); nm.getNormalMatrix(m); const flip = m.determinant() < 0;
      const idx = g.index, n = idx ? idx.count : pa.count;
      for (let i = 0; i + 2 < n; i += 3) for (let j = 0; j < 3; j++) {
        const k = idx ? idx.getX(i + (flip ? 2 - j : j)) : i + (flip ? 2 - j : j);
        v.fromBufferAttribute(pa, k).applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(na, k).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); C.push(c.r, c.g, c.b);
      }
    });
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 }));
  mesh.castShadow = mesh.receiveShadow = true; return mesh;
}

/* ---------- field crew: officials, photographers, rail camera ---------- */
const Crew = (() => {
  const staff = [];
  const suitP = (o) => new Athlete(Object.assign({ suit: true, color: 0x14254d, color2: 0x1c1f26, shoe: 0x111111, skin: [0xf1c7a5, 0xc68c62, 0x6e4a30][(Math.random() * 3) | 0] }, o));
  const add = (o, x, z, face, pose) => { const a = suitP(o); a.g.position.set(x, 0, z); a.face(face); if (pose) a.setPose(pose); World.scene.add(a.g); staff.push(a); return a; };
  const crouch = mkPose({ rootY: -0.45, lean: 0.35, thL: 1.6, knL: 2.2, thR: 0.6, knR: 1.9, anR: 0.6, shL: 1.3, shR: 1.3, elL: 1.6, elR: 1.6, saL: 0.3, saR: 0.3, head: 0.1 });
  const camBox = (a) => { const c = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.2), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 })); c.position.set(0, 0.12, 0.2); a.headG.add(c); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6 })); l.rotation.x = Math.PI / 2; l.position.set(0, 0.12, 0.36); a.headG.add(l); };
  // finish-line officials and photographers
  const RO = TR.ROUT;
  add({}, TR.FIN + 1.2, RO + 2.2, Math.PI, POSES.ready);
  add({}, TR.FIN - 0.8, RO + 2.4, Math.PI, POSES.ready);
  for (let i = 0; i < 4; i++) { const a = add({ color: 0x1a1a1a, color2: 0x2a2a2a }, TR.FIN + 9 + i * 0.9, RO + 1.2 + (i % 2) * 0.8, -Math.PI / 2 + 0.25, crouch); camBox(a); }
  // starter on a stand near the start
  const stand = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: 0.7 })); stand.position.set(TR.FIN - 104, 0.4, RO + 2.6); stand.castShadow = true; World.scene.add(stand);
  const starter = add({ color: 0xd62828, color2: 0x222222 }, TR.FIN - 104, RO + 2.6, Math.PI - 0.4, mkPose({ shR: 2.6, saR: 0.3, elR: 0.2 })); starter.g.position.y = 0.8;
  // long jump & javelin judges, lifting referees
  add({}, SITES.lj.board + 0.5, SITES.lj.z + 2.0, Math.PI, mkPose({ shR: 0.4, elR: 1.4 }));
  add({}, SITES.lj.board + 6, SITES.lj.z + 2.6, Math.PI, POSES.ready);
  add({}, SITES.jav.line + 1, SITES.jav.z + 3, Math.PI, POSES.ready);
  add({}, SITES.jav.line + 62, SITES.jav.z + 9, -Math.PI / 2, POSES.ready);
  [-2.6, 0, 2.6].forEach(o => add({}, SITES.wl.x + o, SITES.wl.z - 5.2, Math.PI, POSES.ready));
  // rail camera along the home straight
  const rail = new THREE.Group(); const rm = new THREE.MeshStandardMaterial({ color: 0x777b80, metalness: 0.7, roughness: 0.3 });
  [-0.3, 0.3].forEach(o => { const r = new THREE.Mesh(new THREE.BoxGeometry(150, 0.05, 0.06), rm); r.position.set(2, 0.03, RO + 1.0 + o); rail.add(r); });
  World.scene.add(rail);
  const cart = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.3, 1.0), new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.5, roughness: 0.4 })); base.position.y = 0.2; base.castShadow = true; cart.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.2, 8), rm); post.position.y = 0.95; cart.add(post);
  const cam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.35), new THREE.MeshStandardMaterial({ color: 0x111111 })); cam.position.set(0, 1.65, 0.1); cam.castShadow = true; cart.add(cam);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.4, 12), new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.6 })); lens.rotation.x = Math.PI / 2; lens.position.set(0, 1.65, 0.45); cart.add(lens);
  const op = suitP({ color: 0x1a1a1a, color2: 0x2a2a2a }); op.g.position.set(-0.4, 0.35, -0.2); op.setPose(mkPose({ shL: 1.2, shR: 1.2, elL: 1.2, elR: 1.2, lean: 0.2 })); cart.add(op.g);
  cart.position.set(TR.FIN - 100, 0, RO + 1.0); cart.rotation.y = Math.PI; World.scene.add(cart);
  // nobody here moves on their own: bake the crew (+starter's stand and rails) into one draw call, and the cart into another
  try {
    const baked = bakeMeshes(staff.map(a => a.g).concat([stand, rail]), World.scene);
    staff.forEach(a => World.scene.remove(a.g)); World.scene.remove(stand); World.scene.remove(rail); World.scene.add(baked);
    const kids = cart.children.slice(), cb = bakeMeshes(kids, cart); kids.forEach(k => cart.remove(k)); cart.add(cb);
  } catch (e) { console.warn('crew bake skipped', e); }
  let cx = TR.FIN - 100;
  return {
    staff, cart,
    track(x, dt) { cx += (clamp(x, TR.FIN - 108, TR.FIN + 10) - cx) * Math.min(1, dt * 3); cart.position.x = cx; },
    update(dt, t) { }
  };
})();
