'use strict';
/* ============================================================
   EVENTS: 100 m, 110 m hurdles, long jump, javelin, weightlifting
   Each event simulates the athletes this client "owns" (its local
   players, and CPUs on the host) and replicates the rest.
   The host (or the single local machine) makes the referee calls.
   ============================================================ */
/* rhythm meter: needle = cadence / MAXR taps per second. Green G0..G1, centred on C.
   Inside the green: a gold PERFECT band (C ± PW) and a bright GREAT band (C ± GW). */
const RHY = { MAXR: 12, G0: 5.2 / 12, G1: 9.0 / 12, C: 7.1 / 12, PW: 0.55 / 12, GW: 1.2 / 12 };
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DEG = Math.PI / 180;
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- rhythm meter maths (shared by every run-up) ---------- */
function rhyReset(r) { r.rate = 0; r.lastTap = -99; r.over = 0; r.stumble = 0; r.needle = 0; r.v = 0; r.jit = 0; r.inst = 0; r.taps = 0; }
function rhyTap(r, now) {
  if (r.lastTap < -50) { r.rate = 4.6; r.inst = 4.6; }
  else {
    const inst = 1 / Math.max(0.06, now - r.lastTap);
    // jitter: how far each tap strays from the running cadence (steady tapping ~0.05-0.1, flailing 0.3+)
    r.jit = (r.jit || 0) * 0.8 + Math.min(1, Math.abs(inst / Math.max(1, r.rate) - 1)) * 0.2;
    r.rate = r.rate * 0.55 + inst * 0.45; r.inst = inst;
  }
  r.lastTap = now; r.taps = (r.taps || 0) + 1;
}
function rhyNeedle(r, now) {
  if (r.lastTap < -50) return 0;
  const since = now - r.lastTap; let eff = r.rate;
  if (since > 0.02) eff = Math.min(eff, 1.15 / since);
  return clamp(eff / RHY.MAXR, 0, 1);
}
/* which band a needle value is in: 'slow' | 'good' | 'great' | 'perfect' | 'over' */
function rhyZone(n, c) {
  if (n > RHY.G1) return 'over'; if (n < RHY.G0) return 'slow';
  const d = Math.abs(n - (c == null ? RHY.C : c));
  return d <= RHY.PW ? 'perfect' : d <= RHY.GW ? 'great' : 'good';
}
/* returns {vT, event} and updates r.over / r.stumble.
   Top speed needs the needle in the gold band; the rest of the green costs up to 4.5 %,
   erratic (flailing) tapping costs up to 3 % more, and over-cadence (mashing) drops to 87 % and stumbles every 1.35 s. */
function rhySpeed(r, n, vmax, dt) {
  let vT, ev = null;
  if (n < RHY.G0) { vT = vmax * 0.93 * Math.pow(n / RHY.G0, 1.25); r.over = Math.max(0, r.over - dt * 2); }
  else if (n <= RHY.G1) {
    const d = Math.abs(n - RHY.C), half = RHY.G1 - RHY.C;
    const c = d <= RHY.PW ? 1 : 1 - (d - RHY.PW) / (half - RHY.PW);
    const flow = 1 - 0.03 * clamp(((r.jit || 0) - 0.12) / 0.2, 0, 1);
    vT = vmax * (0.955 + 0.045 * c) * flow; r.over = Math.max(0, r.over - dt * 2);
  }
  else { vT = vmax * 0.87; if (!(r.stumble > 0)) r.over += dt; if (r.over > 1.35) { r.stumble = 0.5; r.v *= 0.85; r.over = 0; ev = 'stumble'; } }
  if (r.stumble > 0) { r.stumble -= dt; vT = Math.min(vT, vmax * 0.68); }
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

const EA_TRAILS = true;
/* ---------- game-feel helpers (FX / World are built by other modules: always call defensively) ---------- */
const Juice = {
  ff: () => !!(window.G && G.timeScale > 1),                 // bots being fast-forwarded: no slow-mo / pops
  judge(p, kind, text) {
    if (this.ff()) return;
    if (window.FX && FX.judge) { try { FX.judge(p, kind, text); return; } catch (e) { } }
    const cls = { perfect: 'gold small', great: 'green small', good: 'green small', miss: 'red small', foul: 'red small' }[kind] || 'small';
    TV.pop(text || kind.toUpperCase(), cls, 900);
  },
  hint(text, ms) {
    if (window.FX && FX.hint) { try { FX.hint(text, ms); return; } catch (e) { } }
    if (window.G && G.ev && G.ev.ctx) G.ev.ctx.hud.big('', String(text || '').replace(/\{TAP\}/g, 'TAP').replace(/\{ACTION\}/g, 'ACTION'), ms || 2400);
  },
  pop(text, kind, ms) { if (window.FX && FX.pop) { try { FX.pop(text, { kind, ms, size: 'small' }); return; } catch (e) { } } TV.pop(text, kind + ' small', ms || 1200); },
  combo(p, n) { if (window.FX && FX.combo) try { FX.combo(p, n); } catch (e) { } },
  hitstop(ms) { if (!this.ff() && window.FX && FX.hitstop) try { FX.hitstop(ms); } catch (e) { } },
  slowmo(sc, secs) { if (!this.ff() && window.FX && FX.slowmo) try { FX.slowmo(sc, secs); } catch (e) { } },
  flash(c, ms) { if (!this.ff() && window.FX && FX.flash) try { FX.flash(c, ms); } catch (e) { } },
  shake(a, secs) { if (this.ff()) return; try { if (window.World && World.shake) World.shake(a, secs); else if (window.FX && FX.shake) FX.shake(a, secs); } catch (e) { } },
  haptic(pat) { if (window.FX && FX.haptic) try { FX.haptic(pat); } catch (e) { } },
  excite(v) { try { World.excite(v); } catch (e) { } },
  dust(x, y, z, n, col, power) {
    try { if (World.dust) World.dust(x, y, z, n, col, power); else if (World.puff && n >= 6) World.puff.burst(x, y, z, col); } catch (e) { }
  },
  /* remove + free GPU memory (World.release), falling back to a plain scene.remove */
  release(o) { if (!o) return; try { if (World.release) World.release(o); else World.scene.remove(o); } catch (e) { try { World.scene.remove(o); } catch (e2) { } } },
  fireworks(n, x, z) { if (this.ff()) return; try { if (World.fireworks) World.fireworks(n, x, z); } catch (e) { } },
  /* World.trail currently throws in World.update while a trail has < 21 samples (q0 index not clamped in world.js);
     flip EA_TRAILS on once that is fixed */
  trail(obj, col, w) { if (!EA_TRAILS) return null; try { if (World.trail) return World.trail(obj, col, w) || null; } catch (e) { } return null; },
  /* crisp zoned meter (FX.meter) or null when FX is missing: callers keep a Card fallback */
  meter(id, opts) { if (!(window.FX && FX.meter)) return null; try { return FX.meter(id, opts); } catch (e) { return null; } },
  /* Athlete motion extras (athlete.js / anim.js) with plain-pose fallbacks */
  cheer(ath, dt) { if (ath.celebrate) ath.celebrate(dt); else ath.blendTo(POSES.cheer, dt, 3); },
  sad(ath, dt) { if (ath.dejected) ath.dejected(dt); else ath.blendTo(POSES.sad, dt, 3); },
  snd(name, a) { try { if (Audio2[name]) Audio2[name](a); } catch (e) { } }
};
/* judgement tier from an absolute error and [perfect, great, good] tolerances */
function tier(err, tol) { err = Math.abs(err); return err <= tol[0] ? 'perfect' : err <= tol[1] ? 'great' : err <= tol[2] ? 'good' : 'miss'; }
/* zones for FX.meter around a centre c with tolerances (all already in 0..1 meter units) */
function tierZones(c, tol, edgeBad) {
  const z = [];
  if (edgeBad) z.push({ from: 0, to: 1, cls: 'bad' });
  z.push({ from: c - tol[2], to: c + tol[2], cls: 'ok' }, { from: c - tol[1], to: c + tol[1], cls: 'good' }, { from: c - tol[0], to: c + tol[0], cls: 'perfect' });
  return z;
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
(() => {
  // styles for the card extras added here (perfect/great bands, tap ticks, speed bar); the base card lives in style.css
  if (document.getElementById('evA-css')) return;
  const st = document.createElement('style'); st.id = 'evA-css';
  st.textContent = `
.pc .meter .zg,.pc .meter .zp{position:absolute;top:0;bottom:0;pointer-events:none}
.pc .meter .zg{background:linear-gradient(180deg,#5cf08c,#27b85a);box-shadow:inset 0 1px 0 rgba(255,255,255,.45)}
.pc .meter .zp{background:linear-gradient(180deg,#ffe58a,#f5b81c);box-shadow:inset 0 1px 0 rgba(255,255,255,.8),0 0 10px rgba(255,211,77,.9);z-index:1}
.pc .meter.rhy .gr{background:linear-gradient(180deg,#2f8f52,#1f6b3b)}
.pc .meter .ndl{z-index:3}
.pc .meter .tk{position:absolute;top:2px;bottom:2px;width:4px;margin-left:-2px;border-radius:2px;opacity:0;z-index:2;pointer-events:none}
.pc .meter .tk.perfect{background:#fff6c8;box-shadow:0 0 6px #ffd34d}.pc .meter .tk.great{background:#c9ffd9}.pc .meter .tk.good{background:#e6ffb0}
.pc .meter .tk.slow{background:#9fc2ff}.pc .meter .tk.over{background:#ff8a8a;box-shadow:0 0 6px #ff3030}
.pc .meter[data-z=perfect]{box-shadow:inset 0 0 0 2px #ffd34d,0 0 14px rgba(255,211,77,.6)}
.pc .meter[data-z=over]{box-shadow:inset 0 0 0 2px #ff5050,0 0 14px rgba(255,60,60,.6)}
.pc .ea-spd{position:relative;height:5px;border-radius:3px;background:rgba(255,255,255,.12);margin:2px 0 4px;overflow:hidden}
.pc .ea-spd i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:3px;background:linear-gradient(90deg,#3aa0ff,#7fe7ff);transition:width .08s linear}
.pc .ea-spd.top i{background:linear-gradient(90deg,#ffd34d,#fff3b0);box-shadow:0 0 8px #ffd34d}
.pc .bar2.ea-en{height:9px}.pc .bar2.ea-en .f{background:linear-gradient(90deg,#3ed37a,#a7e04a)}
.pc .bar2.ea-en.mid .f{background:linear-gradient(90deg,#ffb02e,#ffd34d)}.pc .bar2.ea-en.low .f{background:linear-gradient(90deg,#e2413b,#ff7a50);animation:eaBl .5s infinite alternate}
.pc .bar2.ea-en::after{content:"ENERGY";position:absolute;right:6px;top:-1px;font:800 8px/11px sans-serif;letter-spacing:1.5px;opacity:.85}
@keyframes eaBl{to{opacity:.45}}
.pc .fxm{width:auto;margin:6px 0 2px;padding:4px 8px 6px;box-shadow:none}
#eaSpeed{position:fixed;inset:-10%;pointer-events:none;z-index:2;opacity:0;transition:opacity .25s;
 background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(255,255,255,0) 0deg 2.2deg,rgba(255,255,255,.55) 2.4deg 2.7deg,rgba(255,255,255,0) 2.9deg 5.1deg);
 -webkit-mask-image:radial-gradient(ellipse at center,transparent 38%,rgba(0,0,0,.9) 78%);mask-image:radial-gradient(ellipse at center,transparent 38%,rgba(0,0,0,.9) 78%);
 animation:eaSl .24s steps(3) infinite}
@keyframes eaSl{0%{transform:rotate(0)}100%{transform:rotate(4deg)}}
@media (prefers-reduced-motion:reduce){#eaSpeed{display:none}}`;
  document.head.appendChild(st);
})();
class Card {
  constructor(p, keys, big) {
    const el = document.createElement('div'); el.className = 'pc' + (big ? ' big' : '');
    el.style.borderTopColor = '#' + p.color.toString(16).padStart(6, '0');
    el.dataset.pid = p.id;
    el.innerHTML = `<div class="nm"><span>${esc(p.name)}</span><span class="sp"></span></div>
      <div class="meter"><div class="z lo"></div><div class="z gr"></div><div class="z hi"></div><div class="zg"></div><div class="zp"></div><i class="tk"></i><i class="tk"></i><i class="tk"></i><i class="tk"></i><i class="tk"></i><i class="tk"></i><div class="ndl"></div></div>
      <div class="bar2 hidden"><div class="f"></div></div>
      <div class="st"></div><div class="k">${keys || ''}</div>`;
    document.getElementById('lanes').appendChild(el);
    this.el = el; this.m = el.querySelector('.meter'); this.ndl = el.querySelector('.ndl'); this.st = el.querySelector('.st'); this.sp = el.querySelector('.sp');
    this.lo = el.querySelector('.lo'); this.gr = el.querySelector('.gr'); this.hi = el.querySelector('.hi'); this.b2 = el.querySelector('.bar2'); this.b2f = el.querySelector('.bar2 .f'); this.k = el.querySelector('.k');
    this.zg = el.querySelector('.zg'); this.zp = el.querySelector('.zp'); this.tks = Array.from(el.querySelectorAll('.tk')); this.tkI = 0;
    this.zones(RHY.G0, RHY.G1); this._n = -1; this._st = ''; this._sp = ''; this._z = '';
  }
  /* good window a..b (red outside). inner: true = the rhythm perfect/great bands scaled into a..b,
     {g:[a,b], p:[a,b]} = explicit bands, false = none. Default: bands only for the standard rhythm window. */
  zones(a, b, lowCls, hiCls, inner) {
    const Z = this._zz || (this._zz = {});
    if (Z.a === a && Z.b === b && Z.l === lowCls && Z.h === hiCls && Z.i === inner) return;
    Z.a = a; Z.b = b; Z.l = lowCls; Z.h = hiCls; Z.i = inner;
    this.lo.style.width = (a * 100) + '%'; this.gr.style.left = (a * 100) + '%'; this.gr.style.width = ((b - a) * 100) + '%'; this.hi.style.width = ((1 - b) * 100) + '%';
    this.lo.style.background = lowCls || ''; this.hi.style.background = hiCls || '';
    if (inner == null) inner = a === RHY.G0 && b === RHY.G1;
    let g = null, pp = null;
    if (inner === true) { const c = (a + b) / 2, h = (b - a) / 2, gw = h * RHY.GW / (RHY.G1 - RHY.C), pw = h * RHY.PW / (RHY.G1 - RHY.C); g = [c - gw, c + gw]; pp = [c - pw, c + pw]; }
    else if (inner && inner.g) { g = inner.g; pp = inner.p; }
    const put = (e, r) => { if (!r) { e.style.display = 'none'; return; } e.style.display = ''; e.style.left = r[0] * 100 + '%'; e.style.width = (r[1] - r[0]) * 100 + '%'; };
    put(this.zg, g); put(this.zp, pp); this.m.classList.toggle('rhy', !!g);
  }
  needle(n) { const v = Math.round(n * 400) / 4; if (v !== this._n) { this._n = v; this.ndl.style.left = v + '%'; } }
  /* colour the meter frame by the band the needle is in ('perfect' / 'over' / '') */
  zoneState(z) { z = z === 'perfect' || z === 'over' ? z : ''; if (z !== this._z) { this._z = z; this.m.dataset.z = z; } }
  /* a fading mark where this tap's own cadence landed + a needle pulse: instant feedback for every press */
  tick(n, kind) {
    const e = this.tks[this.tkI++ % this.tks.length];
    e.className = 'tk ' + kind; e.style.left = clamp(n, 0, 1) * 100 + '%';
    if (e.animate) e.animate([{ opacity: 1, transform: 'scaleY(1.25)' }, { opacity: 0, transform: 'scaleY(0.6)' }], { duration: 520, easing: 'ease-out' });
    this.pulse();
  }
  pulse(big) { if (this.ndl.animate) this.ndl.animate([{ transform: big ? 'scale(1.9,1.4)' : 'scale(1.6,1.25)' }, { transform: 'scale(1,1)' }], { duration: 150, easing: 'ease-out' }); }
  status(s) { if (s !== this._st) { this._st = s; this.st.innerHTML = s; } }
  speed(s) { if (s !== this._sp) { this._sp = s; this.sp.textContent = s; } }
  /* thin speed bar under the meter (f = v / vmax); glows gold at top speed */
  speedBar(f) {
    if (!this.sb) { this.sb = document.createElement('div'); this.sb.className = 'ea-spd'; this.sb.innerHTML = '<i></i>'; this.m.after(this.sb); this.sbi = this.sb.firstChild; this._sb = -1; }
    if (f == null) { this.sb.style.display = 'none'; return; } this.sb.style.display = '';
    const v = Math.round(clamp(f, 0, 1) * 100); if (v === this._sb) return; this._sb = v;
    this.sbi.style.width = v + '%'; this.sb.classList.toggle('top', v >= 97);
  }
  bar(f) { if (f == null) { this.b2.classList.add('hidden'); return; } this.b2.classList.remove('hidden'); const w = (clamp(f, 0, 1) * 100).toFixed(1) + '%'; if (w !== this._bw) { this._bw = w; this.b2f.style.width = w; } }
  meterShow(on) { const d = on ? '' : 'none'; if (d !== this._ms) { this._ms = d; this.m.style.display = d; } }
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

/* hurdle take-off: ideal distance before the hurdle and perfect/great/good tolerances (m);
   speed kept per grade; the approach meter spans far..near metres before the hurdle */
const HJ = { ideal: 2.1, tol: [0.25, 0.5, 0.78], keep: { perfect: 1, great: 0.99, good: 0.975, miss: 0.975 }, far: 4.2, near: 0.6 };
HJ.zones = (() => { const m = d => (HJ.far - d) / (HJ.far - HJ.near), c = m(HJ.ideal), s = 1 / (HJ.far - HJ.near); return tierZones(c, HJ.tol.map(t => t * s), true); })();
/* 400 m: cruise band (low green) for the first 290 m, then the normal gold band for the kick */
const CRUISE_C = 0.485, CRUISE_IN = { g: [RHY.G0, 0.585], p: [CRUISE_C - RHY.PW, CRUISE_C + RHY.PW] };

class RaceEv {
  constructor(kind, parts, seed, ctx) {
    this.kind = kind; this.parts = parts; this.ctx = ctx; this.rnd = mulberry(seed);
    this.hurdles = kind === 'hurdles';
    this.oval = kind === 'r200' || kind === 'r400'; this.stamina = kind === 'r400';
    this.dist = { sprint: 100, hurdles: 110, r200: 200, r400: 400 }[kind]; this.vmax = { sprint: 11.6, hurdles: 9.75, r200: 11.3, r400: 9.9 }[kind];
    this.startX = TR.FIN - this.dist;
    this.name = { sprint: '100 m SPRINT', hurdles: '110 m HURDLES', r200: '200 m', r400: '400 m' }[kind];
    this._o = {};
    this.phase = 'intro'; this.t = 0; this.seqT = 0; this.gunAt = 99; this.raceT = 0; this.photoTaken = false; this.fsLock = false;
    // rhythm runs on a real-time clock so hit-stop / slow-mo never distort anyone's cadence
    this.rt0 = performance.now(); this.rt = 0; this._pn = 0;
    this.objs = [];
    parts.forEach((p, i) => {
      p.lane = LANE_ORDER[i % 8];
      p.r = { E: 1, x: 0, v: 0, st: 'idle', warned: false, dq: false, fin: null, react: null, air: -1, tox: 0, hh: 0, netX: 0, netV: 0, netT: 0, phx: 0, streak: 0, kick: 0, dustT: 0 };
      rhyReset(p.r);
      this.place(p, -3); p.ath.g.position.y = 0; p.ath.g.visible = true;
      if (p.cpu) { p.brain = new Brain(p.skill, this.rnd); p.brain.style = ['steady', 'starter', 'closer'][(this.rnd() * 3) | 0]; p.brain.cruise = 5.85 - (1 - p.skill) * 0.8 + (this.rnd() - 0.5) * 0.5 * (1.1 - p.skill); p.brain.kickHz = 6.6 + 0.45 * p.skill; }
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
      this.takeoffMarks(parts.filter(p => ctx.isLocalHuman(p)));
    }
    this.cards = new Map();
    parts.forEach(p => {
      if (!ctx.isLocalHuman(p)) return;
      const c = new Card(p, ctx.keysHint(p, this.hurdles ? 'JUMP' : null)); this.cards.set(p.id, c);
      if (this.stamina) c.b2.classList.add('ea-en');
      if (this.hurdles) c.hm = Juice.meter('hm_' + p.id, { kind: 'needle', parent: c.el, label: 'Take-off', zones: HJ.zones });
      if (c.hm) c.hm.show(false);
    });
    ctx.hud.title(this.name);
    World.drawScreen(this.name, parts.map(p => ['Lane ' + (p.lane + 1) + '  ' + p.name, p.cpu ? 'CPU' : '']), 'Get ready!');
    this.rec = new Rec(parts.map(p => p.ath)); this.recT = 0;
    if (Array.from(this.cards.keys()).length) { this.speedEl = document.createElement('div'); this.speedEl.id = 'eaSpeed'; (document.getElementById('hud') || document.body).appendChild(this.speedEl); this._sl = 0; }
    if (this.oval) { this.startCam(true); World.camSnap(); this.introOval(); }
    else { World.camTo(V3(this.startX + 16, 2.2, TR.laneZ(6) + 5), V3(this.startX - 1, 0.9, TR.laneZ(3.5)), 1.2, 40); World.camSnap(); this.introCine(); }
  }
  /* glowing take-off strips before each hurdle in the local players' lanes: gold = perfect, green = great, pale = good */
  takeoffMarks(hs) {
    if (!hs.length) return;
    const L = HJ.tol[2] * 2, tex = World.ctex(256, 8, (g, w, h) => {
      const px = m => (m / L + 0.5) * w;
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(200,255,150,0.30)'; g.fillRect(px(-HJ.tol[2]), 0, px(HJ.tol[2]) - px(-HJ.tol[2]), h);
      g.fillStyle = 'rgba(70,230,120,0.65)'; g.fillRect(px(-HJ.tol[1]), 0, px(HJ.tol[1]) - px(-HJ.tol[1]), h);
      g.fillStyle = 'rgba(255,215,80,0.95)'; g.fillRect(px(-HJ.tol[0]), 0, px(HJ.tol[0]) - px(-HJ.tol[0]), h);
    });
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const geo = new THREE.PlaneGeometry(L, 0.72); geo.rotateX(-Math.PI / 2);
    const im = new THREE.InstancedMesh(geo, mat, hs.length * HURDLE_POS.length), d = new THREE.Object3D(); let k = 0;
    hs.forEach(p => HURDLE_POS.forEach(h => { d.position.set(this.startX + h - HJ.ideal, 0.012, TR.laneZ(p.lane)); d.updateMatrix(); im.setMatrixAt(k++, d.matrix); }));
    im.renderOrder = 2; World.scene.add(im); this.objs.push(im);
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
      on: () => { this.introP = null; TV.hideLower(); TV.table(E.icon, this.name, 'Start list' + (this.stamina ? ' · cruise, then kick' : ''), [{ h: 'LANE', cls: 'num' }], lanes.map(p => ({ name: p.name, flag: pFlag(p), code: pCode(p), cells: [p.lane + 1], me: ctx.isLocalHuman(p), tags: pTags(p) })), { ms: 3500 }); } });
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
      this.ctx.hud.big('', esc(p.name) + (m.dq ? ' · out' : ' · warning'), 2400);
      TV.pop(m.dq ? 'DISQUALIFIED' : 'FALSE START', 'red', 2400);
      Juice.judge(p, 'foul', m.dq ? 'Out' : 'False start');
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
      const r = p.r; Object.assign(r, { E: 1, x: 0, v: 0, fin: null, react: null, air: -1, tox: 0, hh: 0, streak: 0, kick: 0, locked: false, lockT: 0, rank: 0 }); rhyReset(r);
      r.st = r.dq ? 'dq' : 'idle';
      const c = this.cards.get(p.id); if (c) Juice.combo(p, 0);
    });
    if (this.hState) { this.hState.fill(0); this.hDirty = true; }
  }
  beginSeq(delay) {
    this.phase = 'marks'; this.seqT = 0; this.gunAt = 2.6 + delay; this.raceT = 0; this.photoTaken = false; this.slowDone = false;
    this.parts.forEach(p => { if (!p.r.dq) p.r.st = 'marks'; if (p.brain) { const B = p.brain; B.fs = this.rnd() < 0.03 * (1 - p.skill); B.react = (B.style === 'starter' ? 0.16 : B.style === 'closer' ? 0.2 : 0.18) + this.rnd() * 0.08 * (1.5 - p.skill); } });
    Juice.hint(this.hurdles ? 'Tap {TAP} in rhythm · {ACTION} on the gold' : this.stamina ? 'Cruise in the gold · kick at 100 m' : 'Tap {TAP} in rhythm · stay in the gold', 3000);
    TV.pop('ON YOUR MARKS', 'small', 1700); Audio2.say('On your marks');
    if (this.oval) this.startCam(false); else World.camTo(V3(this.startX + 9, 1.4, TR.laneZ(6) + 3), V3(this.startX - 0.5, 0.5, TR.laneZ(3.5)), 1.5, 40);
    World.excite(0.12); this.ctx.hud.clock('0.00');
  }
  /* real-time rhythm clock reading for a key press (event timeStamp when sane) */
  rtNow(ts) { const n = performance.now(); let t = ts > 0 && ts <= n + 1 ? ts : n; if (n - t > 80) t = n - 80; return (t - this.rt0) / 1000; }
  cruise(p) { return this.stamina && p.r.x < this.dist - 110; }
  input(p, kind, down, ts) {
    if (!down || p.r.dq) return;
    const r = p.r;
    if (this.phase === 'set') { if (this.ctx.isOwner(p)) { this.ctx.send({ t: 'fs', pid: p.id }); } return; }
    if (this.phase !== 'run' || r.st === 'done' || r.st === 'dq') return;
    const local = this.ctx.isLocalHuman(p);
    if (kind === 'tap') {
      if (r.react === null) {
        r.react = Math.max(0.0001, tapTime(this, this.raceT, ts)); if (r.react < 0.1) { r.react = null; this.ctx.send({ t: 'fs', pid: p.id }); return; }
        r.st = 'run'; if (p.brain) p.brain.next = this.rt + 0.16;
        if (local) this.startFx(p);
      }
      rhyTap(r, Math.max(this.rtNow(ts), r.lastTap + 0.002));
      if (local) this.tapFx(p);
    } else if (kind === 'act' && this.hurdles && r.react !== null && r.air < 0 && r.x > 1) this.jump(p);
  }
  startFx(p) {
    const r = p.r, k = r.react <= 0.15 ? 'perfect' : r.react <= 0.2 ? 'great' : r.react <= 0.28 ? 'good' : 'miss';
    Juice.judge(p, k, k === 'miss' ? 'Slow start' : k[0].toUpperCase() + k.slice(1) + ' start');
    const o = this.ptAt(0, TR.laneZ(p.lane)); Juice.dust(o.x, 0, o.z, 8, 0xb04a3a);
  }
  /* every press: click + a tick on the meter where this tap's own cadence landed + athlete drive + streak */
  tapFx(p) {
    const r = p.r, c = this.cards.get(p.id), cz = this.cruise(p) ? CRUISE_C : RHY.C;
    Audio2.tap(); r.kick = 1;
    if (c && r.taps > 1) c.tick(r.inst / RHY.MAXR, rhyZone(r.inst / RHY.MAXR, cz)); else if (c) c.pulse();
    const z = rhyZone(clamp(r.rate / RHY.MAXR, 0, 1), cz);
    if (z === 'perfect' || z === 'great') {
      r.streak++;
      if (r.streak === 12) Juice.judge(p, 'perfect', 'In the zone');
      if (r.streak >= 6) Juice.combo(p, r.streak);
    } else {
      if (r.streak >= 6) Juice.combo(p, 0);
      r.streak = 0;
      if (z === 'over' && this.raceT - (r.overJ || -9) > 1.6) { r.overJ = this.raceT; Juice.judge(p, 'miss', 'Too fast'); }
    }
  }
  /* hurdle take-off: graded by distance to the next hurdle (HJ.ideal ± HJ.tol) */
  jump(p) {
    const r = p.r; r.air = 0; r.tox = r.x;
    const h = HURDLE_POS.find(h => h > r.x + 0.3), off = h === undefined ? 99 : h - r.x;
    r.toq = off > 4.5 ? 'miss' : tier(off - HJ.ideal, HJ.tol);
    if (this.ctx.isLocalHuman(p)) {
      Audio2.whoosh && Audio2.whoosh(0.5); const c = this.cards.get(p.id);
      if (c) { c.pulse(true); if (c.hm) { c.hm.set(clamp((HJ.far - off) / (HJ.far - HJ.near), 0, 1)); c.hm.flash(r.toq); c.hmHold = 0.45; } }
      if (h !== undefined) Juice.judge(p, r.toq, r.toq === 'miss' ? (off > HJ.ideal ? 'Too early' : 'Too late') : null);
    }
  }
  update(dt) {
    this.t += dt; this.wall = performance.now();
    const pn = this.wall, rdt = this._pn ? Math.min(0.1, (pn - this._pn) / 1000) : 0; this._pn = pn; this.rt = (pn - this.rt0) / 1000;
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
        Juice.shake(0.12, 0.25);
        this.parts.forEach(p => { if (p.brain) p.brain.reset(this.rt + p.brain.react); });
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
    let lead = null, second = null, sumX = 0, nH = 0, focusV = 0;
    this.parts.forEach(p => {
      const r = p.r, ath = p.ath;
      if (r.dq) return;
      const owned = ctx.isOwner(p);
      const prevX = r.x;
      if (owned) {
        if (p.brain && r.st !== 'done') {
          const B = p.brain;
          if (r.react === null && this.raceT >= B.react) { this.input(p, 'tap', true); }
          if (r.react !== null) {
            const f = r.x / this.dist, base = 6.75 - (1 - p.skill) * 1.5;
            B.k = B.style === 'starter' ? (f < 0.45 ? 1.03 : 0.975) : B.style === 'closer' ? (f < 0.45 ? 0.975 : 1.03) : 1;
            if (this.stamina) B.k = (r.x < this.dist - 110 ? B.cruise : B.kickHz) / base;
            for (const tt of B.taps(this.rt, rdt || dt)) rhyTap(r, tt);
          }
          if (this.hurdles && r.air < 0) {
            const h = HURDLE_POS.find(h => h > r.x);
            if (B.jo == null) B.jo = (this.rnd() - 0.5) * 1.4 * (1.15 - p.skill) + (this.rnd() < 0.06 * (1 - p.skill) ? (this.rnd() < 0.5 ? -1 : 1) * 0.9 : 0);
            if (h !== undefined && r.x >= h - (HJ.ideal + B.jo)) { this.jump(p); B.jo = null; }
          }
        }
        if (r.react !== null) {
          r.needle = r.st === 'done' ? 0 : rhyNeedle(r, this.rt);
          if (r.st === 'done') { r.v = Math.max(0, r.v - dt * 3.2); }
          else if (r.air >= 0) { r.v *= Math.exp(-0.04 * dt); }
          else {
            let vm = this.vmax;
            if (this.stamina) {
              r.E = Math.max(0, r.E - dt * (0.0105 + 0.06 * Math.pow(clamp((r.needle - RHY.G0) / (RHY.G1 - RHY.G0), 0, 1.3), 1.5)));
              vm *= 0.78 + 0.22 * Math.min(1, r.E * 3.5);
            }
            const res = rhySpeed(r, r.needle, vm, dt); if (res.ev === 'stumble') this.stumbleFx(p);
          }
          r.x += r.v * dt;
          if (r.air >= 0 && r.x - r.tox >= 3.3) { r.air = -1; if (ctx.isLocalHuman(p)) { Audio2.tap(); const o = this.ptAt(r.x, TR.laneZ(p.lane)); Juice.dust(o.x, 0, o.z, 4); } }
          if (this.hurdles && r.st !== 'done') this.hurdleCheck(p, prevX);
          if (r.fin === null && r.x >= this.dist) {
            const f = (this.dist - prevX) / Math.max(1e-4, r.x - prevX);
            r.fin = this.raceT - dt + f * dt; r.st = 'done'; r.rank = 1 + this.parts.filter(q => q !== p && q.r.fin != null && q.r.fin < r.fin).length;
            if (ctx.isLocalHuman(p)) { const first = !this.parts.some(q => q !== p && q.r.fin != null && q.r.fin < r.fin); TV.pop(first ? 'WINNER!' : r.fin.toFixed(2), first ? 'gold' : 'gold small', 1600); Juice.combo(p, 0); if (first) Juice.flash('rgba(255,215,90,0.25)', 260); }
            if (!this.fwDone && !this.parts.some(q => q !== p && q.r.fin != null)) { this.fwDone = true; const o = this.ptAt(this.dist, TR.laneZ(3.5)); Juice.fireworks(this.slowDone || ctx.isLocalHuman(p) ? 6 : 3, o.x, o.z); World.excite(1); }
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
      r.kick = Math.max(0, r.kick - dt * 7);
      if (air >= 0) { ath.blendTo(POSES.hurdle, dt, 14); ath.g.position.y = Math.sin(Math.PI * clamp(air, 0, 1)) * 0.42; }
      else if (r.stumble > 0) { ath.run(dt, Math.max(r.v, 2), 0.4); ath.blendTo(POSES.stumble, dt, 6); ath.g.position.y = 0; }
      else if (r.react === null && r.v < 0.1) { ath.blendTo(POSES.set, dt, 6); ath.g.position.y = 0; }
      else {
        const acc = r.st === 'done' ? 0 : clamp(1 - r.x / 30, 0, 1) * 0.6 + r.kick * 0.12;
        if (r.v < 0.3 && r.st === 'done') { if (r.rank === 1 || !r.rank && ctx.isLocalHuman(p)) Juice.cheer(ath, dt); else if (r.rank >= this.parts.length && this.parts.length > 2) Juice.sad(ath, dt); else ath.blendTo(POSES.stand || POSES.ready, dt, 3); } else ath.run(dt, Math.max(r.v, r.react !== null ? 1.5 : 0), acc);
        ath.g.position.y = 0;
        // drive-phase dust from the spikes
        if (r.st === 'run' && r.x < 22 && r.v > 3 && (r.dustT -= dt) < 0) { r.dustT = 0.16; const o = this.ptAt(r.x - 0.4, TR.laneZ(p.lane)); Juice.dust(o.x, 0, o.z, 2, 0xb04a3a); }
      }
      if (!lead || r.x > lead.r.x) { second = lead; lead = p; } else if (!second || r.x > second.r.x) second = p;
      if (ctx.isLocalHuman(p)) { sumX += r.x; nH++; if (r.st === 'run') focusV = Math.max(focusV, r.v / this.vmax); }
      const c = this.cards.get(p.id);
      if (c && r.st === 'run') {
        if (rhyZone(r.needle, this.cruise(p) ? CRUISE_C : RHY.C) === 'perfect' && r.v > this.vmax * 0.9) { r.lockT = (r.lockT || 0) + dt; if (r.lockT > 1.0 && !r.locked) { r.locked = true; Juice.judge(p, 'perfect', 'Top speed'); } } else r.lockT = 0;
      }
      if (c) this.drawCard(p, c, dt);
    });
    if (this.hurdles && this.hDirty) this.drawHurdles();
    // speed lines for the local runners at pace
    if (this.speedEl) { const o = Math.round(clamp((focusV - 0.8) / 0.2, 0, 1) * 10) / 10 * (World.quality === 'low' ? 0.5 : 0.85); if (o !== this._sl) { this._sl = o; this.speedEl.style.opacity = o; } }
    // photo finish: a blanket finish near the line slows time down for a moment (local games only)
    if (!this.slowDone && lead && second && !Net.online && !lead.r.dq && !second.r.dq && lead.r.st === 'run' && this.dist - lead.r.x < 3.5 && lead.r.x - second.r.x < 0.7) {
      this.slowDone = true; Juice.slowmo(0.3, 1.2); World.excite(1); Audio2.swell && Audio2.swell(1.2);
    }
    // camera: follow the local humans, else the leader
    const fx = nH ? sumX / nH : (lead ? lead.r.x : 0);
    const cx = this.startX + Math.min(fx, this.dist + 6), lz = TR.laneZ(3.5);
    const T = this.raceT, done = lead && lead.r.fin != null;
    const fovK = 4 * clamp((focusV - 0.7) / 0.3, 0, 1);    // gentle FOV push at top speed
    if (this.oval && this.dist - fx > 70) {
      // follow the focus runner from the infield side
      const fp = this.parts.find(q => ctx.isLocalHuman(q) && !q.r.dq) || lead, o = this.ptAt(fp ? fp.r.x : fx, TR.laneZ(fp ? fp.lane : 3.5));
      const fwx = Math.sin(o.a), fwz = Math.cos(o.a), inx = fwz, inz = -fwx;
      World.camTo(V3(o.x + inx * 7 - fwx * 6, 2.8, o.z + inz * 7 - fwz * 6), V3(o.x + fwx * 6 - inx * 2, 1.0, o.z + fwz * 6 - inz * 2), 3.5, 50 + fovK);
    }
    else if (this.oval) { const x = TR.FIN - (this.dist - Math.min(fx, this.dist + 6)); Crew.track(x - 1, dt); World.camTo(V3(x - 2.5, 2.3, TR.R1 - 7.5), V3(x + 4.5, 1.0, lz), 4, 44 + fovK); }
    else if ((Crew.track(cx - 1, dt), T < 1.3)) World.camTo(V3(this.startX - 6, 1.3, lz + 0.4), V3(cx + 6, 0.8, lz), 3, 40);
    else if (!done && lead && this.dist <= 110 && T > 4.6 && T < 6.6 && lead.r.x - fx < 4) { const lx = this.startX + lead.r.x; World.camTo(V3(lx + 32, 3.0, lz), V3(lx - 1, 0.9, lz), 5, 16); }
    else World.camTo(V3(cx - 2.5, 2.3, TR.R1 - 7.5), V3(cx + 4.5, 1.0, lz), 4, 44 + fovK);
    // side ranking
    if ((this.t * 10 | 0) !== this._sideT) {
      this._sideT = this.t * 10 | 0;
      const sorted = this.parts.slice().sort((a, b) => (a.r.dq - b.r.dq) || ((a.r.fin ?? 1e9) - (b.r.fin ?? 1e9)) || (b.r.x - a.r.x));
      ctx.hud.side(sorted.map(p => ({ color: p.color, name: p.name, val: p.r.dq ? 'DQ' : p.r.fin != null ? p.r.fin.toFixed(2) : (p.r.v * 3.6).toFixed(0) + ' km/h' })));
    }
    // host timeout
    if (ctx.isHost() && this.raceT > 16 + this.dist * 0.16 && !this.ended) this.checkEnd(true);
  }
  drawCard(p, c, dt) {
    const r = p.r, n = r.needle, cr = this.cruise(p);
    if (this.stamina) c.zones(RHY.G0, RHY.G1, '', '', cr ? CRUISE_IN : true);
    c.needle(n);
    const z = r.st === 'run' ? rhyZone(n, cr ? CRUISE_C : RHY.C) : '';
    c.zoneState(z);
    c.speed((r.v * 3.6).toFixed(0) + ' km/h');
    c.speedBar(r.react === null ? 0 : r.v / this.vmax);
    if (this.stamina) { c.bar(r.E); const cl = r.E < 0.3 ? 'low' : r.E < 0.55 ? 'mid' : ''; if (cl !== c._ecl) { c._ecl = cl; c.b2.classList.toggle('low', cl === 'low'); c.b2.classList.toggle('mid', cl === 'mid'); } }
    if (this.stamina && r.st === 'run' && !cr && !r.kicked) { r.kicked = true; Juice.hint('Kick!', 1500); Juice.pop('KICK!', 'gold', 900); }
    c.status(r.st === 'done' ? `<b>${r.fin.toFixed(2)} s</b>` : r.stumble > 0 ? '<b style="color:#ff7070">Stumble</b>' : r.react === null ? 'Tap to go' : r.air >= 0 ? '' :
      z === 'over' ? '<b style="color:#ff7070">Too fast</b>' : z === 'slow' ? 'Faster' : z === 'perfect' ? `<b style="color:#ffd34d">${cr ? 'Cruise' : 'Perfect'}</b>` : z === 'great' ? '<b style="color:#4ce07b">Great</b>' : 'Good');
    // hurdle approach meter
    if (c.hm) {
      if (r.st !== 'run' || r.react === null) { c.hm.show(false); return; }
      c.hm.show(true);
      if (c.hmHold > 0) { c.hmHold -= dt; return; }
      if (r.air >= 0) return;
      const h = HURDLE_POS.find(h => h > r.x + 0.3);
      if (h === undefined) { c.hm.show(false); return; }
      c.hm.set(clamp((HJ.far - (h - r.x)) / (HJ.far - HJ.near), 0, 1));
    }
  }
  stumbleFx(p) { if (this.ctx.isLocalHuman(p)) { const c = this.cards.get(p.id); c && c.flash(); Juice.judge(p, 'miss', 'Stumble'); Juice.combo(p, 0); p.r.streak = 0; p.r.locked = false; Juice.shake(0.15, 0.25); } Audio2.ooh(); World.excite(0.5); }
  hurdleCheck(p, prevX) {
    const r = p.r;
    HURDLE_POS.forEach((h, i) => {
      if (prevX < h && r.x >= h) {
        const bit = 1 << i;
        if (r.air >= 0) {
          const off = h - r.tox;
          if (off < 1.0) { r.hh |= bit; r.v *= 0.6; r.stumble = 0.5; this.knock(p, i); this.stumbleFx(p); }
          else if (off < HJ.ideal - HJ.tol[2] || off > HJ.ideal + HJ.tol[2]) { r.hh |= bit; r.v *= 0.86; this.knock(p, i); if (this.ctx.isLocalHuman(p)) Juice.shake(0.08, 0.15); }
          else r.v *= HJ.keep[r.toq] || 0.975;
        } else { r.hh |= bit; r.v *= 0.42; r.stumble = 0.8; this.knock(p, i); this.stumbleFx(p); }
      }
    });
  }
  knock(p, i) { const k = p.lane * 10 + i; if (this.hState[k] === 0) { this.hState[k] = 0.01; this.hDirty = true; Audio2.hurdle(); } }
  applyHH(p) { for (let i = 0; i < 10; i++) if (p.r.hh & (1 << i)) this.knock(p, i); }
  drawHurdles() {
    const d = this._hd || (this._hd = new THREE.Object3D()); let any = false;
    for (let l = 0; l < 8; l++) for (let i = 0; i < 10; i++) {
      const k = l * 10 + i; let a = this.hState[k];
      if (a > 0 && a < 1.45) { a = Math.min(1.45, a + 0.12 + a * 0.15); this.hState[k] = a; any = true; }
      const x = this.startX + HURDLE_POS[i], z = TR.laneZ(l);
      // fall forward (+x) around the base
      d.position.set(x, 0, z); d.rotation.set(0, 0, -a); d.updateMatrix();
      this.hT.setMatrixAt(k, d.matrix);
      for (let j = 0; j < 2; j++) {
        const o = j ? 0.57 : -0.57;
        d.position.set(x, 0, z + o); d.rotation.set(0, 0, -a); d.updateMatrix(); this.hF[0].setMatrixAt(k * 2 + j, d.matrix);
        d.position.set(x, 0, z + o); d.rotation.set(0, 0, 0); d.updateMatrix(); this.hF[1].setMatrixAt(k * 2 + j, d.matrix);
      }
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
  dispose() {
    this.dead = true; this.objs.forEach(o => Juice.release(o));
    this.cards.forEach((c, id) => { if (c.hm) c.hm.destroy(); c.remove(); const p = this.part(id); if (p) Juice.combo(p, 0); });
    if (this.speedEl) this.speedEl.remove();
  }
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
  dispose() { this.dead = true; clearTimeout(this.toT); TV.counter(null); if (this.card) this.card.remove(); this.objs && this.objs.forEach(o => Juice.release(o)); }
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
    if (p.brain) { p.brain.reset(1.2); p.brain.angT = this.optAng + (this.rnd() - 0.5) * 18 * (1.2 - p.skill); p.brain.margin = 0.08 + this.rnd() * 0.5 * (1.2 - p.skill); p.brain.holding = false; }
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
    let foul = s.x > this.line;
    const d = this.distance(s.v, s.ang);
    let meas = foul ? null : +(d - (this.line - s.x)).toFixed(2);
    if (meas != null && meas <= 0) { foul = true; meas = null; }   // took off so early it never reached the board: no mark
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
          if (s.x >= this.line - p.brain.margin - s.v * (holdDur + 2 * dt)) { s.ph = 'hold'; s.ang = 0; }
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
    this.drawHud(s);
  }
  drawHud(s) {
    if (this.card) {
      const c = this.card;
      if (s.ph === 'hold') { c.needle(clamp(s.ang / 90, 0, 1)); c.zones(this.optAng / 90 - 0.06, this.optAng / 90 + 0.06, '#334', '#334'); c.status(`Angle <b>${s.ang.toFixed(0)}°</b> - release near ${this.optAng}°`); }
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
    if (good && lead) setTimeout(() => { if (!this.dead && this.st === s) { TV.pop('NEW LEADER', 'green small', 1200); if (this.ctx.isLocalHuman(p)) Juice.fireworks(4, s.p.ath.g.position.x, this.z); } }, 700);
    if (good && (lead || this.ctx.isLocalHuman(p))) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayAtt(s); }, 1100);
    if (good) { World.excite(0.75); Audio2.cheer(); } else { Audio2.ooh(); World.excite(0.35); }
    if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: s.fl.meas, ok: !s.fl.foul }); }, 1500);
  }
}


/* ---------- long jump + javelin: run-up with graded take-off / release ----------
   Rhythm run-up (gold band = top speed), hold ACTION to raise the angle, release at the board.
   A glowing strip on the runway shows where to start holding; while holding, a marker shows where
   you will be when the angle reaches the target (green = before the line, red = foul). */
class FeelRunup extends RunupEv {
  constructor(parts, seed, ctx, cfg) {
    super(parts, seed, ctx, cfg);
    // runway strip: gold/green/pale bands, length in metres is set per frame via scale.x
    const tex = World.ctex(256, 8, (g, w, h) => {
      const t = this.tol, px = d => (d / t[2] * 0.5 + 0.5) * w; g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(200,255,150,0.30)'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(70,230,120,0.7)'; g.fillRect(px(-t[1]), 0, px(t[1]) - px(-t[1]), h);
      g.fillStyle = 'rgba(255,215,80,0.95)'; g.fillRect(px(-t[0]), 0, px(t[0]) - px(-t[0]), h);
    });
    const geo = new THREE.PlaneGeometry(1, 1.1); geo.rotateX(-Math.PI / 2);
    this.strip = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.proj = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x4ce07b, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    this.proj.scale.x = 0.14; this.strip.renderOrder = 2; this.proj.renderOrder = 3; this.strip.visible = this.proj.visible = false;
    World.scene.add(this.strip, this.proj); this.objs.push(this.strip, this.proj);
    this.speedEl = document.createElement('div'); this.speedEl.id = 'eaSpeed'; (document.getElementById('hud') || document.body).appendChild(this.speedEl); this._sl = 0;
  }
  beginAttempt(p, m) {
    super.beginAttempt(p, m);
    const s = this.st; s.topJ = false;
    if (this.arc) this.arc.destroy();
    const sc = 1 / this.angMax, c = this.optAng * sc;   // arc spans 0..angMax so the target band reads big
    this.arc = Juice.meter('ea_arc', { kind: 'arc', label: 'Angle', width: 'min(210px, 26vw, 34vh)', zones: tierZones(c, this.tol.map(t => t * sc)) });
    if (this.arc) this.arc.show(false);
    if (this.ctx.isLocalHuman(p)) Juice.hint('Tap {TAP} in rhythm · hold {ACTION}, release at the line', 3200);
  }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p)) return;
    const local = this.ctx.isLocalHuman(p);
    if (kind === 'tap' && down && (s.ph === 'ready' || s.ph === 'run')) {
      if (Cine.active) return;
      if (s.ph === 'ready' && this.tt < 0.45) { if (this.tt > 0.15) s.buf = true; return; }
      s.ph = 'run'; rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002));
      if (local) { Audio2.tap(); const c = this.card; if (c) { if (s.taps > 1) c.tick(s.inst / RHY.MAXR, rhyZone(s.inst / RHY.MAXR)); else c.pulse(); } }
    }
    else if (kind === 'act' && down && s.ph === 'run') { s.ph = 'hold'; s.ang = 0; if (local) { Juice.snd('tick'); this.card && this.card.pulse(true); Juice.haptic(8); } }
    else if (kind === 'act' && !down && s.ph === 'hold') this.release(s);
  }
  msg2(m) {
    if (m.t !== 'rel') { super.msg2(m); return; }
    const s = this.st; if (!s || s.p.id !== m.pid) return;
    s.ph = 'air'; s.fl = { x0: m.x, v: m.v, ang: m.ang, d: m.d, meas: m.meas, foul: m.foul, t: 0 }; s.x = m.x; this.rec.mark('rel'); this.onRelease(s);
    const f = s.fl, p = s.p;
    f.angQ = tier(m.ang - this.optAng, this.tol);
    const gap = this.line - m.x; f.gap = gap;
    f.boardQ = f.foul ? 'foul' : tier(gap, [0.1, 0.3, 0.7]);
    if (f.flatFoul) f.angQ = 'foul';
    Juice.judge(p, f.angQ, f.angQ === 'foul' ? 'Too flat' : f.angQ === 'miss' ? (m.ang < this.optAng ? 'Too low' : 'Too high') : f.angQ[0].toUpperCase() + f.angQ.slice(1) + ' angle');
    setTimeout(() => { if (!this.dead && this.st === s) Juice.judge(p, f.boardQ, f.boardQ === 'foul' ? 'Foul' : f.boardQ === 'miss' ? 'Early' : (gap * 100).toFixed(0) + ' cm'); }, 140);
    Juice.hitstop(f.foul ? 50 : 80);
    if (!f.foul && f.angQ === 'perfect' && (f.boardQ === 'perfect' || f.boardQ === 'great')) { Juice.slowmo(0.45, 1.0); World.excite(0.9); }
    if (this.arc) { this.arc.set(m.ang / this.angMax); this.arc.value(Math.round(m.ang) + '°'); this.arc.flash(f.angQ); }
    if (this.card) this.card.zoneState(f.angQ === 'perfect' ? 'perfect' : f.foul ? 'over' : '');
  }
  finishAttempt(s, txt, good) {
    super.finishAttempt(s, txt, good);
    Juice.shake(this.key === 'longjump' ? 0.22 : 0.1, 0.3);
    if (good) Juice.excite(0.85);
  }
  update(dt) {
    { const s = this.st; if (s && s.buf && s.ph === 'ready' && this.tt >= 0.45 && !Cine.active) { s.buf = false; this.input(s.p, 'tap', true); } }
    super.update(dt);
    const s = this.st; if (!s) return;
    const local = this.ctx.isLocalHuman(s.p), run = s.ph === 'run' || s.ph === 'ready';
    // runway strip: where to start holding to reach the target angle right at the line
    const T = this.optAng / this.angRate, v = Math.max(s.v, 2);
    this.strip.visible = local && s.ph === 'run' && s.v > 2;
    if (this.strip.visible) { this.strip.scale.x = 2 * v * this.tol[2] / this.angRate; this.strip.position.set(this.line - 0.1 - v * T, 0.014, this.z); }
    this.proj.visible = local && s.ph === 'hold';
    if (this.proj.visible) {
      const xo = s.x + s.v * Math.max(0, this.optAng - s.ang) / this.angRate, ok = xo <= this.line;
      this.proj.position.set(Math.min(xo, this.line + 3), 0.016, this.z); this.proj.material.color.setHex(ok ? 0x4ce07b : 0xff4040);
    }
    // top-speed callout + speed lines
    if (local && s.ph === 'run' && !s.topJ && s.v > this.vmax * 0.97) { s.topJ = true; Juice.judge(s.p, 'perfect', 'Top speed'); }
    const o = local && (s.ph === 'run' || s.ph === 'hold') ? Math.round(clamp((s.v / this.vmax - 0.82) / 0.18, 0, 1) * 10) / 10 * 0.7 : 0;
    if (o !== this._sl) { this._sl = o; this.speedEl.style.opacity = o; }
    void run;
  }
  drawHud(s) {
    const c = this.card; if (!c) return;
    const hold = s.ph === 'hold', air = s.ph === 'rel' || s.ph === 'air';
    if (this.arc) { this.arc.show(hold || air && s.fl && s.fl.t < 0.8); if (hold) { this.arc.set(s.ang / this.angMax); this.arc.value(Math.round(s.ang) + '°'); } }
    if (s.ph === 'run' || s.ph === 'ready') {
      c.meterShow(true); c.zones(RHY.G0, RHY.G1); c.needle(s.needle || 0); c.zoneState(s.ph === 'run' ? rhyZone(s.needle || 0) : '');
      const left = this.line - s.x;
      c.status(s.ph === 'ready' ? 'Tap to run' : left > 0 ? `<b>${left.toFixed(1)} m</b>` : '<b style="color:#ff7070">Over the line</b>');
    } else if (hold) {
      if (this.arc) c.meterShow(false);
      else { c.meterShow(true); const a = this.optAng / 90; c.zones(a - this.tol[2] / 90, a + this.tol[2] / 90, '#334', '#334', { g: [a - this.tol[1] / 90, a + this.tol[1] / 90], p: [a - this.tol[0] / 90, a + this.tol[0] / 90] }); c.needle(clamp(s.ang / 90, 0, 1)); }
      c.status(this.arc ? `Release at <b>${this.optAng}°</b>` : `<b>${s.ang.toFixed(0)}°</b> · ${this.optAng}°`);
    }
    c.speed((s.v * 3.6).toFixed(0) + ' km/h');
    c.speedBar(air ? null : s.v / this.vmax);
  }
  dispose() { super.dispose(); if (this.arc) this.arc.destroy(); this.speedEl.remove(); }
}

class LongJumpEv extends FeelRunup {
  constructor(parts, seed, ctx) {
    const L = SITES.lj;
    super(parts, seed, ctx, { key: 'longjump', name: 'LONG JUMP', start: L.start, line: L.board, z: L.z, vmax: 11.0, optAng: 22, angRate: 55, angMax: 70, k: 0.72, base: 0, overrun: 0.35, camSide: -1, actName: 'JUMP', tol: [2, 5, 9], waitX: L.start - 6, waitZ: L.z + 3.5, waitFace: Math.PI / 2 });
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
      if (ath.jumpPhase && window.Anim && Anim.jumpPose) ath.jumpPhase(dt, u < 0.1 ? 'takeoff' : u < 0.65 ? 'flight' : 'land', u < 0.1 ? u / 0.1 : u < 0.65 ? (u - 0.1) / 0.55 : (u - 0.65) / 0.35);
      else ath.blendTo(u < 0.65 ? POSES.ljAir : POSES.ljLand, dt, u < 0.65 ? 7 : 10);
      if (u < 0.6) { ath.pose.thL += Math.sin(f.t * 14) * 0.02; }
      World.camTo(V3(x - 2.5, 2.2, this.z + this.camSide * 7.5), V3(x + 2, 0.8, this.z), 4, 45);
      if (u >= 1) {
        f.landed = true; f.lt = 0;
        if (x > SITES.lj.pitA - 0.3) { World.puff.burst(x, 0, this.z); Juice.dust(x, 0, this.z, 14, 0xe0c28f, 1.5); Audio2.sand(); const m = new THREE.Mesh(new THREE.CircleGeometry(0.22, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a6c42, roughness: 1 })); m.position.set(x - 0.05, 0.025, this.z); World.scene.add(m); this.objs.push(m); }
        this.finishAttempt(s, f.foul ? '🚩 FOUL' : f.meas.toFixed(2) + ' m', !f.foul);
      }
    } else {
      f.lt += dt; ath.g.position.y = 0;
      if (f.lt > 0.9) { if (f.foul) Juice.sad(ath, dt); else Juice.cheer(ath, dt); } else ath.blendTo(POSES.ljLand, dt, 3);
      World.camTo(V3(x - 1, 2.6, this.z + this.camSide * 6), V3(x - 0.5, 0.4, this.z), 2, 45);
    }
    if (this.card) this.card.status(f.landed ? (f.foul ? '<b style="color:#ff7070">Foul</b>' : `<b>${f.meas.toFixed(2)} m</b>`) : '');
  }
  replayAtt(s) {
    const R = this.rec, t0 = R.marks.rel, a = s.p.ath;
    Replay.play(R, t0 - 0.9, R.marks.land + 0.25, 0.4, u => ({ p: V3(a.g.position.x - 2.5 + u * 2, 1.1, this.z - 7), l: V3(a.g.position.x + 0.8, a.g.position.y + 0.8, this.z), fov: 40 }), null);
  }
  dispose() { super.dispose(); }
}

class JavelinEv extends FeelRunup {
  constructor(parts, seed, ctx) {
    const J = SITES.jav;
    super(parts, seed, ctx, { key: 'javelin', name: 'JAVELIN', start: J.start, line: J.line, z: J.z, vmax: 8.6, optAng: 36, angRate: 48, angMax: 75, k: 0.93, base: 0, overrun: 1.5, camSide: -1, actName: 'THROW', tol: [3, 6, 11], waitX: J.start - 5, waitZ: J.z + 4, waitFace: Math.PI / 2 });
    this.jav = makeJavelin(); World.scene.add(this.jav); this.objs.push(this.jav); this.extras.push(this.jav);
    this.holdPose = POSES.javDraw;
    this.v1 = new THREE.Vector3();
  }
  distance(v, ang) {
    const Vr = 12 + v * 2.25, a = clamp(ang * 45 / this.optAng, 0, 180) * DEG;
    let d = this.k * Vr * Vr * Math.max(0.1, Math.sin(2 * a)) / 9.81;
    return Math.max(3, d);
  }
  onBegin(p) { this.jav.visible = true; if (this.trl) { this.trl.stop(); this.trl = null; } }
  dispose() { if (this.trl) this.trl.stop(); super.dispose(); }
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
    if (this.trl) this.trl.stop(); this.trl = Juice.trail(this.jav, f.foul ? 0xff7a6a : 0xfff0b0, 0.05);
  }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    f.t += dt;
    // throwing motion then follow-through
    ath.g.position.x = f.x0 + Math.min(f.t, 0.6) * f.v * 0.5;
    if (f.landed && f.lt > 0.6) { if (f.foul) Juice.sad(ath, dt); else Juice.cheer(ath, dt); }
    else if (f.t < 0.5) ath.blendTo(POSES.javThrow, dt, 14);
    else ath.blendTo(POSES.javFollow || POSES.ready, dt, POSES.javFollow ? 8 : 4);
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
        World.puff.burst(x + 1.2, 0, this.z, 0x6b5a3a); Audio2.thud(); if (this.trl) { this.trl.stop(); this.trl = null; }
        Juice.dust(x + 1.2, 0, this.z, 10, 0x6b5a3a, 1.2); Juice.shake(0.08, 0.2);
        if (!f.foul) { const fl = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xffffff })); pole.position.y = 0.6; fl.add(pole); const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), new THREE.MeshStandardMaterial({ color: s.p.color, side: THREE.DoubleSide })); flag.position.set(0.2, 1.05, 0); fl.add(flag); fl.position.set(x + 1.2, 0, this.z + 0.6); World.scene.add(fl); this.objs.push(fl); }
        this.finishAttempt(s, f.foul ? (f.flatFoul ? '🚩 FLAT - NO THROW' : '🚩 FOUL') : f.meas.toFixed(2) + ' m', !f.foul);
      }
    } else { f.lt += dt; World.camTo(V3(this.jav.position.x - 3, 3, this.z - 7), V3(this.jav.position.x, 0.5, this.z), 2, 45); }
    if (this.card) this.card.status(f.landed ? (f.foul ? `<b style="color:#ff7070">${f.flatFoul ? 'Too flat' : 'Foul'}</b>` : `<b>${f.meas.toFixed(2)} m</b>`) : '');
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
const WL_GRACE = 0.025;   // early grace on the catch / jerk window (needle units ≈ 25-30 ms)
const WL_HINT = { pull: 'Mash {TAP}', catch: '{ACTION} on the gold', stand: 'Mash {TAP}', jerk: '{ACTION} on the gold', hold: '◀ {TAP} · balance · {ACTION} ▶' };
class LiftEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.name = 'WEIGHTLIFTING'; this.actName = 'TIME'; this.key = 'lifting';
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
    if (this.bar) { Juice.release(this.bar); }
    this.bar = makeBarbell(m.kg); this.barKg = m.kg; World.scene.add(this.bar);
    this.barFloor = V3(this.W.x, this.floorY + 0.225, this.W.z - 0.32);
    this.bar.position.copy(this.barFloor); this.bar.rotation.set(0, 0, 0);
    const d = clamp((m.kg - 100) / 120, 0, 1.3);
    this.st = { p, kg: m.kg, d, ph: 'ready', P: 0, P2: 0, m: 0, b: 0, bv: 0, holdT: 0, phT: 0, win: 0.62, ww: 0.24 - 0.11 * Math.min(d, 1.2), sweep: 1.15 - 0.4 * Math.min(d, 1.2), barV: 0, dropped: false, ok: null };
    p.ath.g.position.set(this.W.x, this.floorY, this.W.z + 1.4); p.ath.face(Math.PI); p.ath.setPose(POSES.stand);
    this.rec = new Rec([p.ath], [this.bar]);
    World.judgeLights.forEach(l => l.material.color.setHex(0x222222));
    if (p.brain) { p.brain.reset(1.6); p.brain.aim = undefined; p.brain.aimPh = null; }
    if (this.tm) this.tm.destroy();
    this.tm = Juice.meter('ea_wl', { kind: 'needle', big: true, zones: [] }); if (this.tm) this.tm.show(false);
    World.camTo(V3(this.W.x + 1.6, 1.9, this.W.z - 5.2), V3(this.W.x, 1.3, this.W.z), 1.5, 42);
    World.drawScreen('WEIGHTLIFTING', this.parts.map(q => [q.name, q.best ? q.best + ' kg' : '-', q === p ? '#ffd34d' : '#fff']), p.name + ' - ' + m.kg + ' kg');
  }
  setPh(s, ph) { s.ph = ph; s.phT = 0; s.m = 0; }
  /* catch / jerk grade: gold = centre third of the window, green = inner 65 %, then the rest of the
     window (plus a small early grace so a press a few ms early still counts) */
  wlGrade(s) {
    const err = s.m - s.win, half = s.ww / 2, e = Math.abs(err);
    return e <= half / 3 ? 'perfect' : e <= half * 0.65 ? 'great' : (err >= -half - WL_GRACE && err <= half) ? 'good' : 'miss';
  }
  input(p, kind, down) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    const local = this.ctx.isLocalHuman(p);
    if (kind === 'tap') {
      if (s.ph === 'ready') { if (this.tt > 1.3) this.setPh(s, 'pull'); else { if (this.tt > 0.8) s.buf = true; return; } }
      if (s.ph === 'pull') { s.P += 0.085 * (1 - 0.32 * s.d); if (local) this.mashFx(s); }
      else if (s.ph === 'stand') { s.P2 += 0.09 * (1 - 0.28 * s.d); if (local) this.mashFx(s); }
      else if (s.ph === 'hold') { s.bv -= 0.75; if (local) { Audio2.tap(); this.card && this.card.pulse(); } }
    } else if (kind === 'act') {
      if (s.ph === 'catch' || s.ph === 'jerk') {
        const q = this.wlGrade(s), jerk = s.ph === 'jerk';
        Juice.judge(p, q, q === 'miss' ? (s.m < s.win ? 'Early' : 'Late') : null);
        if (this.tm) this.tm.flash(q);
        if (q !== 'miss') {
          Audio2.thud(); Juice.snd('impact', 0.6 + s.d * 0.4);
          Juice.hitstop(q === 'perfect' ? 95 : 60); Juice.shake(0.1 + 0.18 * Math.min(1, s.d), 0.25);
          if (!jerk) { this.setPh(s, 'stand'); s.P2 = q === 'perfect' ? 0.2 : q === 'great' ? 0.1 : 0; }
          else { const k = q === 'perfect' ? 0.35 : q === 'great' ? 0.7 : 1; this.setPh(s, 'hold'); s.b = (this.rnd() - 0.5) * 0.2 * k; s.bv = (this.rnd() - 0.5) * 0.6 * k; }
        }
        else this.fail(s, jerk ? 'Missed the jerk' : 'Missed the catch');
      } else if (s.ph === 'hold') { s.bv += 0.75; if (local) { Audio2.tap(); this.card && this.card.pulse(); } }
    }
  }
  mashFx(s) { Audio2.tap(); s.jolt = 1; if (this.card) this.card.pulse(); }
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
        if ((s.ph === 'catch' || s.ph === 'jerk')) { if (B.aim === undefined || B.aimPh !== s.ph) { B.aimPh = s.ph; B.aim = s.win + (this.rnd() - 0.5) * (0.36 - sk * 0.24 + s.d * 0.14); } if (s.m >= B.aim) { B.aim = 9; this.input(p, 'act', true); } }
        if (s.ph === 'hold') { const err = s.b + s.bv * 0.25; if (this.rnd() < dt * (4 + sk * 6)) { if (err > 0.15) this.input(p, 'tap', true); else if (err < -0.15) this.input(p, 'act', true); } }
      }
      if (s.ph === 'ready' && (this.tt > 8 || s.buf && this.tt > 1.3)) { this.setPh(s, 'pull'); if (s.buf) { s.buf = false; s.P += 0.085 * (1 - 0.32 * s.d); } }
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
        if (this.ctx.isLocalHuman(p) || s.kg >= Math.max(0, ...this.parts.map(q => q.best || 0))) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayLift(s); }, 1500); World.excite(0.95); Audio2.cheer(1.3); p.lastOk = true; s.dropAt = 1.1;
        if (s.kg > Math.max(0, ...this.parts.map(q => q.best || 0))) Juice.fireworks(this.ctx.isLocalHuman(p) ? 6 : 3, this.W.x, this.W.z); }
      if (s.ph === 'fail') { World.judgeLights.forEach(l => l.material.color.setHex(0xe02020)); TV.pop('NO LIFT', 'red', 1700); this.ctx.hud.big('', s.why || '', 2200); Audio2.fail(); World.excite(0.3); Audio2.ooh(); p.lastOk = false; this.dropBar(s); }
      if (s.ph === 'stand' && prev === 'catch') World.excite(0.45);
      if (s.ph === 'hold') World.excite(0.6);
      if (s.ph === 'good') { Juice.shake(0.18 + 0.15 * Math.min(1, s.d), 0.35); Juice.flash('rgba(255,215,90,0.22)', 240); }
      if (this.ctx.isLocalHuman(p)) { const h = WL_HINT[s.ph]; if (h) Juice.hint(h, s.ph === 'hold' ? 2400 : 1800); }
      if (this.tm) {
        if (s.ph === 'catch' || s.ph === 'jerk') { this.tm.zones(tierZones(s.win, [s.ww / 6, s.ww * 0.325, s.ww / 2], true)).label(s.ph === 'catch' ? 'Catch' : 'Jerk').value('').show(true); }
        else if (s.ph === 'hold') { this.tm.zones([{ from: 0, to: 1, cls: 'bad' }, { from: 0.06, to: 0.94, cls: 'warn' }, { from: 0.22, to: 0.78, cls: 'ok' }, { from: 0.36, to: 0.64, cls: 'good' }, { from: 0.45, to: 0.55, cls: 'perfect' }]).label('Balance').show(true); }
        else if (s.ph !== 'good' && s.ph !== 'fail') this.tm.show(false);
      }
    }
    if (s.ph === 'ready' && !s.cue && this.tt > 1.3) { s.cue = true; if (this.ctx.isLocalHuman(p)) { Juice.pop('LIFT!', 'green', 700); Juice.hint('Mash {TAP}', 1600); } }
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
        if (s.jolt > 0) { s.jolt = Math.max(0, s.jolt - dt * 9); this.bar.position.y += 0.014 * s.jolt; }
        this.bar.rotation.z = s.ph === 'hold' ? s.b * 0.15 : 0;
      }
    } else {
      s.barV -= 9.8 * dt; this.bar.position.y += s.barV * dt;
      if (this.bar.position.y <= this.barFloor.y) { this.bar.position.y = this.barFloor.y; if (s.barV < -1.5) { Audio2.clank(); World.puff.burst(this.bar.position.x, this.floorY, this.bar.position.z, 0xffffff); Juice.shake(0.12 + 0.25 * Math.min(1, s.d), 0.3); } s.barV = -s.barV * 0.3; if (Math.abs(s.barV) < 0.5) s.barV = 0; }
      this.bar.rotation.z *= 0.9; if (this.bar.position.z > this.W.z - 0.9) this.bar.position.z -= dt * 0.8;
    }
    // camera: slow drift
    const ang = Math.sin(this.t * 0.15) * 0.35;
    World.camTo(V3(this.W.x + Math.sin(ang) * 5.2, 1.9, this.W.z - Math.cos(ang) * 5.2), V3(this.W.x, 1.25, this.W.z), 1.5, 42);
    // HUD (one short word per phase; the meters carry the detail)
    const c = this.card, tm = this.tm;
    if (tm && (s.ph === 'catch' || s.ph === 'jerk')) tm.set(clamp(s.m, 0, 1));
    else if (tm && s.ph === 'hold') { tm.set((s.b + 1) / 2); tm.value(Math.max(0, 2.2 - s.holdT).toFixed(1) + 's'); }
    if (c) {
      c.speed(s.kg + ' kg');
      const timing = s.ph === 'catch' || s.ph === 'jerk';
      if (s.ph === 'ready') { c.meterShow(false); c.bar(null); c.status(this.tt > 1.3 ? '<b style="color:#4ce07b">Lift!</b>' : 'Get set'); }
      else if (s.ph === 'pull' || s.ph === 'stand') { c.meterShow(false); c.bar(s.ph === 'pull' ? s.P : s.P2); c.status(s.ph === 'pull' ? '<b>Pull</b>' : '<b>Stand</b>'); }
      else if (timing) {
        c.bar(null); c.status(`<b>${s.ph === 'catch' ? 'Catch' : 'Jerk'}</b>`);
        if (tm) c.meterShow(false);
        else { c.meterShow(true); c.zones(s.win - s.ww / 2, s.win + s.ww / 2, '#2a3242', '#2a3242', true); c.needle(clamp(s.m, 0, 1)); }
      }
      else if (s.ph === 'hold') { c.bar(null); c.status(`<b>Hold</b> ${Math.max(0, 2.2 - s.holdT).toFixed(1)}s`); if (tm) c.meterShow(false); else { c.meterShow(true); c.zones(0.12, 0.88, '', '', false); c.needle((s.b + 1) / 2); } }
      else if (s.ph === 'good') { c.meterShow(false); c.bar(null); c.status('<b style="color:#4ce07b">Good lift</b>'); }
      else if (s.ph === 'fail') { c.meterShow(false); c.bar(null); c.status('<b style="color:#ff7070">No lift</b> · ' + (s.why || '')); }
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
  dispose() { super.dispose(); if (this.tm) this.tm.destroy(); if (this.bar) Juice.release(this.bar); World.judgeLights.forEach(l => l.material.color.setHex(0x222222)); }
}

const EVENTS = {
  sprint: { name: '100 m Sprint', icon: '🏃', desc: 'Tap in rhythm. Gold = top speed.', make: (p, s, c) => new RaceEv('sprint', p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  hurdles: { name: '110 m Hurdles', icon: '🚧', desc: 'Tap in rhythm. ACTION on the gold strip.', make: (p, s, c) => new RaceEv('hurdles', p, s, c), order: 'asc', unit: 's', fmt: v => v.toFixed(2) + ' s' },
  longjump: { name: 'Long Jump', icon: '🦘', desc: 'Run up, hold ACTION, release at the board.', make: (p, s, c) => new LongJumpEv(p, s, c), order: 'desc', unit: 'm', fmt: v => v.toFixed(2) + ' m' },
  javelin: { name: 'Javelin', icon: '🎯', desc: 'Run up, hold ACTION, release near 36°.', make: (p, s, c) => new JavelinEv(p, s, c), order: 'desc', unit: 'm', fmt: v => v.toFixed(2) + ' m' },
  lifting: { name: 'Weightlifting', icon: '🏋️', desc: 'Mash, time, balance. Heavier each round.', make: (p, s, c) => new LiftEv(p, s, c), order: 'desc', unit: 'kg', fmt: v => v + ' kg' }
};
const FULL_PROGRAM = ['sprint', 'longjump', 'lifting', 'hurdles', 'javelin'];
