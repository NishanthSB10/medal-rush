'use strict';
/* ============================================================
   FX: game-feel feedback shared by all events (owned by the UI agent).
   Always call defensively from events:  if (window.FX) FX.judge(p, 'perfect');

   API
   ---
   FX.judge(p, kind, text?)
       Styled popup for one player. kind = 'perfect' | 'great' | 'good' | 'miss' | 'foul'.
       text overrides the label (e.g. FX.judge(p, 'great', 'GREAT TAKE-OFF')).
       Anchors above that player's HUD card in #lanes (matched by name, or by data-pid) — otherwise
       above the athlete's head (projected 3D position of p.ath) — otherwise lower centre.
       Plays a sound (Audio2.judge) and a haptic tick for local humans. Bots are throttled/quieter.
   FX.pop(text, opts?)
       Big centre callout. opts: { kind:'gold'|'red'|'green'|'blue'|'white', sub:'smaller line', ms:1400,
       size:'small'|'big', sound:true }.
   FX.meter(id, opts) -> handle
       Reusable crisp DOM gauge with drawn target windows.
       opts: { kind:'needle'|'bar'|'arc', zones:[{from,to,cls|color}], parent: Element|selector (default:
       an FX dock centred above the lane cards), label:'POWER', value:0, vertical:false (bar/needle),
       width:'min(460px,80vw)', ticks:[0.25,0.5], big:false }
       Values and zones are 0..1. zone cls: 'perfect' (gold), 'good' (green), 'ok' (yellow-green),
       'warn' (orange), 'bad' (red), 'foul' (dark red) or any CSS colour via color.
       Calling FX.meter with an id that already exists destroys the old one first.
       handle: { el, set(v), zones(arr), label(text), value(text) (right-hand readout), flash(kind),
                 show(bool), destroy() }  — set() is cheap (no-op when unchanged), call it every frame.
       'needle' = sliding marker on a zoned track; 'bar' = filling power bar + marker;
       'arc'    = semicircle gauge (v 0..1 sweeps left→right) for angles/release timing.
   FX.hitstop(ms=70)        brief freeze of event simulation (FX.scale = 0, real-time restore).
   FX.slowmo(scale, secs)   slow event simulation, eases back to 1.
       Both act through FX.scale, which game.js multiplies into G.timeScale each frame, so they never
       clobber the bot fast-forward (G.timeScale > 1 disables them) and G.timeScale === 1 checks stay true.
   FX.flash(color='#fff', ms=180)  full-screen colour flash.
   FX.combo(p, n)           combo counter near the player (n < 2 hides it).
   FX.shake(amount, secs)   forwards to World.shake if present (helper).
   FX.haptic(ms|pattern)    vibrate if enabled and supported.
   FX.reduced               true when reduced motion is requested (OS setting or in-game setting).
   FX.hint(text, ms=3200)   one short, single-line instruction pill (top centre) that fades out on its own.
       Keep it terse: 'Tap in rhythm · ACTION to jump'. Key names are rendered device-aware:
       write {TAP} / {ACTION} and they become the right key/button for player 1 (keyboard key,
       touch button or gamepad button). FX.hint('') hides it. Returns the element.
   FX.clear()               remove all popups/meters (called by game.js between events).
   ============================================================ */
window.FX = (() => {
  const doc = document;
  const mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  const settings = () => (window.G && G.settings) || {};
  const reduced = () => !!(settings().reduced != null ? settings().reduced : mq.matches);
  let layer = null, dock = null, flashEl = null;
  function root() {
    if (!layer) { layer = doc.createElement('div'); layer.id = 'fx'; doc.body.appendChild(layer); }
    return layer;
  }
  function getDock() {
    if (!dock || !dock.isConnected) {
      dock = doc.createElement('div'); dock.id = 'fxDock'; (doc.getElementById('hud') || doc.body).appendChild(dock);
      const lanes = doc.getElementById('lanes'), fit = () => { const h = lanes ? lanes.offsetHeight : 0; dock.style.setProperty('--lanesH', (h ? h + 6 : 0) + 'px'); };
      fit(); if (lanes && window.ResizeObserver && !getDock.ro) { getDock.ro = new ResizeObserver(() => dock && fit()); getDock.ro.observe(lanes); }
    }
    return dock;
  }
  const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isLocal = p => !!(p && !p.cpu && window.Net && p.owner === Net.myId);

  /* ---------- haptics ---------- */
  function haptic(pat) {
    if (settings().haptics === false) return;
    try { if (navigator.vibrate) navigator.vibrate(pat); } catch (e) { }
  }

  /* ---------- anchors: where on screen a player "lives" ---------- */
  const _v = window.THREE ? new THREE.Vector3() : null;
  function cardOf(p) {
    const lanes = p && doc.getElementById('lanes'); if (!lanes) return null;
    for (const c of lanes.children) {
      if (c.dataset && c.dataset.pid === p.id) return c.offsetParent !== null ? c : null;
      const nm = c.querySelector && c.querySelector('.nm span');
      if (nm && nm.textContent === p.name) return c.offsetParent !== null ? c : null;
    }
    return null;
  }
  function anchor(p) {
    if (p) {
      const lanes = doc.getElementById('lanes');
      if (lanes && lanes.children.length) {
        let card = null;
        for (const c of lanes.children) {
          if (c.dataset && c.dataset.pid === p.id) { card = c; break; }
          const nm = c.querySelector && c.querySelector('.nm span');
          if (!card && nm && nm.textContent === p.name) card = c;
        }
        if (card && card.offsetParent !== null) {
          const r = card.getBoundingClientRect();
          if (r.width) {
            let y = r.top - 8;
            // meters docked above the cards: pop above them instead of covering them
            if (dock && dock.isConnected && dock.children.length) { const d = dock.getBoundingClientRect(); if (d.height && d.left < r.right && d.right > r.left) y = Math.min(y, d.top - 6); }
            return { x: r.left + r.width / 2, y, card: true };
          }
        }
      }
      if (p.ath && p.ath.g && p.ath.g.visible && _v && typeof World !== 'undefined' && World.camera) {
        p.ath.g.getWorldPosition(_v); _v.y += 2.15; _v.project(World.camera);
        if (_v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1) {
          return { x: (_v.x * 0.5 + 0.5) * innerWidth, y: Math.max(70, (-_v.y * 0.5 + 0.5) * innerHeight) };
        }
      }
    }
    return { x: innerWidth / 2, y: innerHeight * 0.62, fallback: true };
  }

  /* ---------- judgements ---------- */
  const LABEL = { perfect: 'PERFECT!', great: 'GREAT!', good: 'GOOD', miss: 'MISS', foul: 'FOUL!' };
  const HAPT = { perfect: [12, 30, 18], great: 14, good: 8, miss: 30, foul: [40, 40, 60] };
  const live = new Map(); // player id -> recent popup elements (stacking)
  let lastBotSnd = 0;
  function judge(p, kind, text) {
    kind = LABEL[kind] ? kind : 'good';
    const a = anchor(p), local = isLocal(p);
    // other athletes only get a popup when we can see them (no pile-up in the middle of the screen)
    if (!local && p && a.fallback) return null;
    const el = doc.createElement('div');
    el.className = 'fxj ' + kind + (local ? '' : ' bot') + (reduced() ? ' rm' : '');
    el.innerHTML = `<span>${escH(text || LABEL[kind])}</span>`;
    const id = a.fallback ? '_' : p ? p.id : '_';
    let arr = live.get(id); if (!arr) live.set(id, arr = []);
    // stack upwards if one is still showing for this player
    arr = arr.filter(e => e.isConnected); live.set(id, arr);
    arr.forEach(e => { e.style.setProperty('--dy', (parseFloat(e.style.getPropertyValue('--dy')) || 0) - 30 + 'px'); });
    el.style.left = Math.max(70, Math.min(innerWidth - 70, a.x)) + 'px'; el.style.top = a.y + 'px';
    el.style.setProperty('--dy', '0px');
    root().appendChild(el); arr.push(el); if (arr.length > 3) arr.shift().remove();
    setTimeout(() => el.remove(), 1000);
    if (local || !p) {
      window.Audio2 && Audio2.judge && Audio2.judge(kind);
      haptic(HAPT[kind]);
      if (kind === 'perfect' && !reduced()) flash('rgba(255,220,120,0.18)', 140);
      if (kind === 'foul') flash('rgba(255,40,40,0.22)', 220);
    } else {
      const now = performance.now();
      if (now - lastBotSnd > 400 && (kind === 'perfect' || kind === 'foul')) { lastBotSnd = now; window.Audio2 && Audio2.judge && Audio2.judge(kind, 0.35); }
    }
    return el;
  }

  /* ---------- big centre callout ---------- */
  function pop(text, opts) {
    opts = opts || {};
    const ms = opts.ms || 1400, el = doc.createElement('div');
    el.className = 'fxp ' + (opts.kind || 'gold') + ' ' + (opts.size || '') + (reduced() ? ' rm' : '');
    el.innerHTML = `<b>${text}</b>${opts.sub ? `<i>${escH(opts.sub)}</i>` : ''}`;
    el.style.animationDuration = ms + 'ms';
    root().appendChild(el); setTimeout(() => el.remove(), ms + 60);
    if (opts.sound !== false && window.Audio2) { if (opts.kind === 'red') Audio2.judge && Audio2.judge('foul', 0.6); else Audio2.sting && Audio2.sting(); }
    return el;
  }

  /* ---------- screen flash ---------- */
  function flash(color, ms) {
    if (!flashEl || !flashEl.isConnected) { flashEl = doc.createElement('div'); flashEl.id = 'fxFlash'; doc.body.appendChild(flashEl); }
    ms = ms || 180; if (reduced()) ms = Math.min(ms, 120);
    const f = flashEl; f.style.transition = 'none'; f.style.background = color || '#fff'; f.style.opacity = reduced() ? '0.35' : '1';
    void f.offsetWidth; f.style.transition = `opacity ${ms}ms ease-out`; f.style.opacity = '0';
  }

  /* ---------- time control ---------- */
  const T = { scale: 1, stopUntil: 0, slow: 1, slowLeft: 0, slowDur: 0 };
  function fastForwarding() { return window.G && G.timeScale > 1; }
  function hitstop(ms) {
    if (fastForwarding() || reduced()) return;
    T.stopUntil = Math.max(T.stopUntil, performance.now() + Math.min(250, ms == null ? 70 : ms));
    T.scale = 0;
  }
  function slowmo(scale, secs) {
    if (fastForwarding()) return;
    T.slow = Math.max(0.05, Math.min(1, scale == null ? 0.35 : scale)); T.slowDur = T.slowLeft = Math.min(4, secs == null ? 0.8 : secs);
    if (reduced()) T.slow = Math.max(T.slow, 0.6);
  }
  /* called once per frame by game.js with the real dt; returns the multiplier for event time */
  function tick(dt) {
    if (fastForwarding()) { T.scale = 1; T.slowLeft = 0; T.stopUntil = 0; return 1; }
    let s = 1;
    if (T.slowLeft > 0) {
      T.slowLeft -= dt;
      const u = Math.max(0, T.slowLeft / T.slowDur);              // ease back during the last 40%
      s = u > 0.4 ? T.slow : 1 - (1 - T.slow) * (u / 0.4);
    }
    if (performance.now() < T.stopUntil) s = 0;
    T.scale = s;
    return s;
  }

  /* ---------- combo ---------- */
  const combos = new Map();
  function combo(p, n) {
    const id = p ? p.id : '_';
    let el = combos.get(id);
    if (!n || n < 2) { if (el) { el.classList.add('out'); setTimeout(() => el.remove(), 250); combos.delete(id); } return; }
    // a small badge pinned to the top edge of the player's card; without a card, a small pill near the player
    const card = cardOf(p);
    if (!el || !el.isConnected || (card && el.parentNode !== card) || (!card && el.parentNode !== root())) {
      if (el) el.remove();
      el = doc.createElement('div'); (card || root()).appendChild(el); combos.set(id, el);
    }
    if (card) { el.style.left = ''; el.style.top = ''; }
    else { const a = anchor(p); el.style.left = Math.max(50, Math.min(innerWidth - 50, a.x)) + 'px'; el.style.top = Math.max(60, a.y - 6) + 'px'; }
    el.className = 'fxc' + (card ? ' oncard' : '') + (n >= 10 ? ' hot' : n >= 5 ? ' warm' : '');
    el.innerHTML = `<b>${n}</b><span>COMBO</span>`;
    if (!reduced()) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
    clearTimeout(el._t); el._t = setTimeout(() => combo(p, 0), 2200);
    if (isLocal(p) && n % 5 === 0) { window.Audio2 && Audio2.judge && Audio2.judge('great', 0.5); haptic(10); }
  }

  /* ---------- meters ---------- */
  const meters = new Map();
  const ZCOL = { perfect: '#ffd34d', good: '#3ed37a', ok: '#a7e04a', warn: '#ff9b2f', bad: '#e2413b', foul: '#8f1010', cold: '#3aa0ff' };
  const zcol = z => z.color || ZCOL[z.cls] || ZCOL.good;
  const SVGNS = 'http://www.w3.org/2000/svg';
  function arcPath(cx, cy, r, a0, a1) {
    // angles in radians, 0 = left, PI = right along the top half
    const p = a => [cx - r * Math.cos(a), cy - r * Math.sin(a)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }
  function meter(id, opts) {
    if (typeof id === 'object' && id) { opts = id; id = opts.id || 'm' + Math.random().toString(36).slice(2, 7); }
    opts = opts || {};
    if (meters.has(id)) meters.get(id).destroy();
    const kind = opts.kind || 'needle';
    const par = typeof opts.parent === 'string' ? doc.querySelector(opts.parent) : opts.parent || getDock();
    const el = doc.createElement('div');
    el.className = 'fxm ' + kind + (opts.vertical ? ' vert' : '') + (opts.big ? ' big' : '');
    el.dataset.fxm = id;
    if (opts.width && !opts.vertical) el.style.width = opts.width;
    let zonesEl, ndl, fill, svg, needleLine, hub, lab, val;
    if (kind === 'arc') {
      el.innerHTML = `<div class="hd"><span class="lb"></span><span class="vl"></span></div>`;
      svg = doc.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 200 112'); svg.classList.add('arcsv');
      el.appendChild(svg);
    } else {
      el.innerHTML = `<div class="hd"><span class="lb"></span><span class="vl"></span></div><div class="trk"><div class="zs"></div><div class="fil"></div><div class="tks"></div><div class="ndl"></div></div>`;
      zonesEl = el.querySelector('.zs'); ndl = el.querySelector('.ndl'); fill = el.querySelector('.fil');
      if (kind !== 'bar') fill.style.display = 'none';
      const tks = el.querySelector('.tks'); (opts.ticks || []).forEach(t => { const d = doc.createElement('i'); d.style[opts.vertical ? 'bottom' : 'left'] = t * 100 + '%'; tks.appendChild(d); });
    }
    lab = el.querySelector('.lb'); val = el.querySelector('.vl');
    par.appendChild(el);
    let cur = -1, zs = [];
    const H = {
      el, id, kind,
      zones(arr) {
        zs = (arr || []).map(z => ({ from: Math.max(0, Math.min(1, z.from)), to: Math.max(0, Math.min(1, z.to)), cls: z.cls, color: z.color }));
        if (kind === 'arc') {
          const R = 84, CX = 100, CY = 100;
          let s = `<path class="bg" d="${arcPath(CX, CY, R, 0, Math.PI)}"/>`;
          zs.forEach(z => { s += `<path class="z ${z.cls || ''}" stroke="${zcol(z)}" d="${arcPath(CX, CY, R, z.from * Math.PI, Math.max(z.from + 0.002, z.to) * Math.PI)}"/>`; });
          s += `<g class="nd"><line x1="${CX}" y1="${CY}" x2="${CX - R - 6}" y2="${CY}"/></g><circle class="hub" cx="${CX}" cy="${CY}" r="7"/>`;
          svg.innerHTML = s; needleLine = svg.querySelector('.nd'); hub = svg.querySelector('.hub');
          const c = cur; cur = -1; H.set(c < 0 ? (opts.value || 0) : c);
        } else {
          zonesEl.innerHTML = zs.map(z => opts.vertical
            ? `<i class="${z.cls || ''}" style="bottom:${z.from * 100}%;height:${(z.to - z.from) * 100}%;background:${zcol(z)}"></i>`
            : `<i class="${z.cls || ''}" style="left:${z.from * 100}%;width:${(z.to - z.from) * 100}%;background:${zcol(z)}"></i>`).join('');
        }
        return H;
      },
      set(v) {
        v = Math.max(0, Math.min(1, +v || 0));
        const q = Math.round(v * 1000) / 1000; if (q === cur) return H; cur = q;
        if (kind === 'arc') { if (needleLine) needleLine.setAttribute('transform', `rotate(${(q * 180).toFixed(1)} 100 100)`); }
        else if (opts.vertical) { ndl.style.bottom = q * 100 + '%'; fill.style.height = q * 100 + '%'; }
        else { ndl.style.left = q * 100 + '%'; fill.style.width = q * 100 + '%'; }
        // highlight when inside a zone
        let inz = null; for (const z of zs) if (q >= z.from && q <= z.to) inz = z;
        const c = inz ? (inz.cls || 'good') : '';
        if (c !== H._in) { H._in = c; el.dataset.in = c; }
        return H;
      },
      get v() { return cur; },
      label(t) { lab.textContent = t || ''; return H; },
      value(t) { if (val.textContent !== String(t ?? '')) val.textContent = t ?? ''; return H; },
      flash(k) { el.classList.remove('fl-perfect', 'fl-great', 'fl-good', 'fl-miss', 'fl-foul'); void el.offsetWidth; el.classList.add('fl-' + (k || 'good')); return H; },
      show(b) { el.style.display = b === false ? 'none' : ''; return H; },
      destroy() { el.remove(); if (meters.get(id) === H) meters.delete(id); }
    };
    H.zones(opts.zones || []); H.label(opts.label || ''); H.set(opts.value || 0);
    meters.set(id, H);
    return H;
  }

  /* ---------- one-line instruction hint ---------- */
  let hintEl = null, hintT = 0;
  function hint(text, ms) {
    if (!hintEl || !hintEl.isConnected) { hintEl = doc.createElement('div'); hintEl.id = 'fxHint'; (doc.getElementById('hud') || doc.body).appendChild(hintEl); }
    clearTimeout(hintT);
    if (!text) { hintEl.classList.remove('on'); return hintEl; }
    const kn = k => (window.inputLabel ? inputLabel(k) : `<kbd>${k}</kbd>`);
    hintEl.innerHTML = String(text).replace(/\{(TAP|ACTION|ACT)\}/g, (_, k) => kn(k === 'TAP' ? 'tap' : 'act'));
    hintEl.classList.remove('on'); void hintEl.offsetWidth; hintEl.classList.add('on');
    hintT = setTimeout(() => hintEl.classList.remove('on'), ms || 3200);
    return hintEl;
  }

  function shake(a, s) { if (typeof World !== 'undefined' && World.shake && !reduced()) try { World.shake(a, s); } catch (e) { } }
  function clear() {
    meters.forEach(m => m.destroy()); meters.clear();
    combos.forEach(e => e.remove()); combos.clear(); live.clear();
    if (layer) layer.innerHTML = '';
    if (hintEl) hintEl.classList.remove('on');
    T.scale = 1; T.slowLeft = 0; T.stopUntil = 0;
  }

  return {
    judge, pop, meter, hint, hitstop, slowmo, flash, combo, shake, haptic, tick, clear, anchor,
    get scale() { return T.scale; },
    get reduced() { return reduced(); }
  };
})();
