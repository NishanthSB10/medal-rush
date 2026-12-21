'use strict';
/* ============================================================
   GAME: menus, players, sessions, results, podium, leaderboards,
   input, online lobby and the main loop.
   ============================================================ */
const $ = id => document.getElementById(id);
const KEYSETS = [
  { tap: 'KeyA', act: 'KeyS', lt: 'A', la: 'S' },
  { tap: 'KeyK', act: 'KeyL', lt: 'K', la: 'L' },
  { tap: 'KeyV', act: 'KeyB', lt: 'V', la: 'B' },
  { tap: 'ArrowLeft', act: 'ArrowRight', lt: '←', la: '→' }
];
const COLORS = [0xd62828, 0x1d4ed8, 0x16a34a, 0xf59e0b, 0x9333ea, 0x0891b2, 0xdb2777, 0x111827, 0xf97316, 0x65a30d];
const SKINS = [0xf1c7a5, 0xe0ac82, 0xc68c62, 0x9c6a45, 0x6e4a30, 0x4a2f1f];
const HAIRS = [0x1b120c, 0x3b2414, 0x6b4423, 0xc9a25b, 0x111111, 0x8a3b12];
const CPU_NAMES = ['Ari Kallio', 'Mateo Ruiz', 'Kenji Sato', 'Tomas Novak', 'Jabari Okoro', 'Lucas Moreau', 'Ravi Menon', 'Elias Berg', 'Femi Adeyemi', 'Nils Strand', 'Diego Santos', 'Yuto Mori', 'Sami Haddad', 'Owen Price'];
const POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
};

const SETTINGS_DEF = { quality: 'auto', atmos: 'day', sound: true, sfxVol: 0.9, musicVol: 0.7, haptics: true, reduced: null, fps: false };
const G = {
  screen: 'menu', locals: store.get('mr_locals', [{ name: 'Player 1', color: COLORS[0] }]), cpuN: store.get('mr_cpu', 3),
  pick: 'sprint', sess: null, ev: null, parts: [], athletes: new Map(), timeScale: 1,
  lobby: { players: [], seen: new Map() }, lastHost: 0, joined: false, skipBots: store.get('mr_skipbots', false),
  settings: Object.assign({}, SETTINGS_DEF, store.get('mr_settings', {})),
  input: matchMedia('(pointer:coarse)').matches ? 'touch' : 'kb'
};
if (!Array.isArray(G.locals) || !G.locals.length) G.locals = [{ name: 'Player 1', color: COLORS[0] }];

/* ---------------- settings (persisted) ---------------- */
function saveSettings() { store.set('mr_settings', G.settings); }
function applySettings(which) {
  const S = G.settings, all = !which;
  // at boot GFX has already picked quality/atmosphere (it also honours ?lowgfx / ?gfx / ?atmos): don't fight it
  const q = new URLSearchParams(location.search);
  if ((all && S.quality !== 'auto' && !/lowgfx|gfx=/.test(location.search)) || which === 'quality') { if (typeof World !== 'undefined' && World.setQuality) try { World.setQuality(S.quality); } catch (e) { } }
  if ((all && !q.get('atmos')) || which === 'atmos') { if (typeof World !== 'undefined' && World.setAtmos) try { if (World.atmos !== S.atmos) World.setAtmos(S.atmos, all); } catch (e) { } }
  if (all || which === 'sound') { Audio2.setMuted(!S.sound); Audio2.setVolume('sfx', S.sfxVol); Audio2.setVolume('music', S.musicVol); }
  const rm = S.reduced != null ? S.reduced : matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.body.classList.toggle('rm', !!rm);
  $('fps').classList.toggle('hidden', !S.fps);
}

/* ---------------- HUD ---------------- */
const HUD = (() => {
  let bigT = 0, lastTitle = '';
  const sideRows = new Map();
  return {
    title(t) {
      t = String(t || ''); if (t === lastTitle) return; lastTitle = t;
      // "EVENT NAME  ·  EVENT 2/5" -> name + small counter; the programme position is added when known
      const parts = t.split(/\s+·\s+/), name = parts[0];
      const S = G.sess, n = S ? S.program.length : 1, sub = n > 1 ? `${S.idx + 1}<i>/</i>${n}` : '';
      const key = S && S.program[S.idx], ic = key && EVENTS[key] ? EVENTS[key].icon : '🏅';
      $('evTitle').innerHTML = `<span class="ic">${ic}</span><span class="nm">${esc(name)}</span>${sub ? `<span class="ct">${sub}</span>` : ''}`;
    },
    big(t, sub, ms) {
      $('bigMsg').innerHTML = t || ''; const sm = $('subMsg'); sm.innerHTML = sub || ''; sm.classList.toggle('on', !!sub);
      $('bigMsg').classList.remove('in'); if (t) { void $('bigMsg').offsetWidth; $('bigMsg').classList.add('in'); }
      clearTimeout(bigT); if (ms) bigT = setTimeout(() => { $('bigMsg').innerHTML = ''; sm.innerHTML = ''; sm.classList.remove('on'); }, ms);
    },
    clock(s) { const c = $('clock'); if (s == null) { c.style.display = 'none'; return; } c.style.display = 'block'; if (c.textContent !== s) c.textContent = s; },
    /* live standings: rows keep their DOM node and slide to their new position */
    side(rows) {
      const box = $('side'), seen = new Set(), RH = innerHeight < 500 ? 22 : 27;
      rows.forEach((r, i) => {
        const k = r.name + '|' + r.color; seen.add(k);
        let e = sideRows.get(k);
        if (!e) {
          e = document.createElement('div'); e.className = 'r'; e.innerHTML = `<span class="pos"></span><span class="dot"></span><span class="n"></span><span class="v"></span>`;
          e.querySelector('.dot').style.background = hex(r.color); e.querySelector('.n').textContent = r.name;
          e.style.transform = `translateY(${i * RH}px)`; box.appendChild(e); sideRows.set(k, e); e._i = -1; e._v = null;
        }
        if (e._i !== i) { e.style.transform = `translateY(${i * RH}px)`; e.querySelector('.pos').textContent = i + 1; if (e._i > i && e._i >= 0) { e.classList.remove('up'); void e.offsetWidth; e.classList.add('up'); } e._i = i; }
        const v = String(r.val ?? ''); if (e._v !== v) { e._v = v; e.querySelector('.v').textContent = v; }
        e.classList.toggle('act', !!r.act); e.classList.toggle('me', !!(G.parts.find(p => p.name === r.name && p.color === r.color && p.owner === Net.myId && !p.cpu)));
      });
      sideRows.forEach((e, k) => { if (!seen.has(k)) { e.remove(); sideRows.delete(k); } });
      box.style.height = rows.length * RH + 'px';
    },
    /* small readouts (wind, attempt, height…): chips([{l:'WIND', v:'+1.2 m/s'}, {l:'ATTEMPT', v:'2/3'}]) */
    chips(list) {
      const el = $('chips'); if (!list || !list.length) { el.innerHTML = ''; return; }
      const html = list.map(c => `<div class="chip${c.cls ? ' ' + c.cls : ''}"><span>${esc(c.l)}</span><b>${c.v}</b></div>`).join('');
      if (el._h !== html) { el._h = html; el.innerHTML = html; }
    },
    /* attempt dots: attempts(['ok', 'x', null]) => ●✕○ */
    attempts(list, label) { this.chips([{ l: label || 'ATTEMPTS', v: list.map(a => `<i class="at ${a || 'e'}"></i>`).join('') }]); },
    clear() { this.big(''); this.clock(null); $('side').innerHTML = ''; sideRows.clear(); $('side').style.height = ''; $('lanes').innerHTML = ''; $('center').textContent = ''; $('chips').innerHTML = ''; $('chips')._h = ''; lastTitle = ''; $('evTitle').innerHTML = ''; }
  };
})();
function toast(t, ms = 2500) { const e = $('toast'); e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), ms); }
function show(id) {
  ['menu', 'lobby', 'results', 'boards'].forEach(s => $(s).classList.toggle('hidden', s !== id)); $('hud').classList.toggle('hidden', id !== 'hud'); G.screen = id;
  // a focused menu button would be "clicked" again by Space during play
  if (id === 'hud' && document.activeElement && document.activeElement !== document.body) try { document.activeElement.blur(); } catch (e) { }
  document.body.dataset.screen = id;
  touchVis();
}

/* player cards: drop the key-hint row once that card shows a result (attempt done) so it never
   crowds the mark; it comes back when the status turns into a live prompt again */
const RESULT_RE = /\d+\.\d{2,3}\s*(m|s)\b|\d+\s*kg\b|\bfoul\b|no lift|good lift|too flat|\bdq\b|\bbalk\b|\bfall\b|winner|no mark|\bnm\b|\bmissed\b|\bcleared?\b|\bpts?\b|points|perfect round|\d+\s*\/\s*\d+$/i;
const cardWatch = (() => {
  let q = 0;
  const run = () => { q = 0; document.querySelectorAll('#lanes .pc').forEach(c => { const st = c.querySelector('.st'); c.classList.toggle('done', !!(st && RESULT_RE.test(st.textContent || ''))); }); };
  const mo = new MutationObserver(() => { if (!q) q = requestAnimationFrame(run); });
  mo.observe($('lanes'), { childList: true, subtree: true, characterData: true });
  return { run };
})();

/* ---------------- event context passed to events ---------------- */
const ctx = {
  hud: HUD,
  isOwner: p => p.owner === Net.myId,
  isHost: () => Net.host,
  isLocalHuman: p => p.owner === Net.myId && !p.cpu,
  send: m => {
    // tag event traffic with the event index so late copies never leak into the next event
    if (G.sess) m.ei = evTag();
    Net.send(m);
    // a score or finish that is lost in a network blip would cost the player the attempt: send it again (handlers ignore repeats)
    if (Net.online && (m.t === 'att' || m.t === 'done')) [1500, 4000, 9000].forEach(d => setTimeout(() => { if (G.ev && G.sess && evTag() === m.ei) Net.send(m); }, d));
  },
  keyName(p, kind) { return inputLabel(kind, p); },
  keysHint(p, act) {
    const verb = act ? esc(act.charAt(0) + act.slice(1).toLowerCase()) : '';
    if (G.input === 'touch' && !(p.ks || 0)) return act ? `<span class="kh">${inputLabel('act', p)} ${verb}</span>` : '';
    return `<span class="kh">${inputLabel('tap', p)} Tap</span>${act ? `<span class="kh">${inputLabel('act', p)} ${verb}</span>` : ''}`;
  },
  setSkippable(b) { $('skipBtn').classList.toggle('hidden', !b); if (!b) G.timeScale = 1; },
  finish(rows, order) {
    if (!Net.host || G.finished) return; G.finished = true;
    const valid = rows.filter(r => r.val != null).sort((a, b) => order === 'asc' ? a.val - b.val : (b.val - a.val) || ((b.tie || 0) - (a.tie || 0)));
    const bad = rows.filter(r => r.val == null);
    valid.forEach((r, i) => { r.rank = i + 1; r.pts = POINTS[i] || 0; }); bad.forEach(r => { r.rank = null; r.pts = 0; });
    Net.send({ t: 'res', ev: G.sess.program[G.sess.idx], rows: valid.concat(bad) });
  }
};

/* ---------------- participants ---------------- */
function buildAthlete(spec) {
  const a = new Athlete({ color: spec.color, color2: spec.color2, skin: spec.skin, hair: spec.hair, hairStyle: spec.hs, number: spec.num, band: spec.band });
  World.scene.add(a.g); a.g.visible = false;
  return a;
}
function makeSpecs(humans, cpuN) {
  const specs = []; let num = 101 + Math.floor(Math.random() * 600);
  humans.forEach((h, i) => specs.push({ id: 'p' + i + '_' + h.owner.slice(-4), name: h.name.slice(0, 16) || 'Player', color: h.color, color2: 0x15151a, owner: h.owner, cpu: false, skill: 1, ks: h.ks || 0, skin: SKINS[(Math.random() * SKINS.length) | 0], hair: HAIRS[(Math.random() * HAIRS.length) | 0], hs: (Math.random() * 3) | 0, num: num++, band: Math.random() < 0.3 }));
  const used = new Set(specs.map(s => s.color)); const names = CPU_NAMES.slice().sort(() => Math.random() - 0.5);
  for (let i = 0; i < cpuN; i++) {
    let col = COLORS.find(c => !used.has(c)) || (Math.random() * 0xffffff) | 0; used.add(col);
    specs.push({ id: 'c' + i, name: names[i % names.length], color: col, color2: 0x15151a, owner: Net.myId, cpu: true, skill: 0.35 + Math.random() * 0.6, skin: SKINS[(Math.random() * SKINS.length) | 0], hair: HAIRS[(Math.random() * HAIRS.length) | 0], hs: (Math.random() * 3) | 0, num: num++, band: Math.random() < 0.3 });
  }
  return specs.slice(0, 8);
}

/* ---------------- session flow (host decides, everyone follows) ---------------- */
function hostStartSession(program) {
  const humans = Net.online ? G.lobby.players.map(p => ({ name: p.name, color: p.color, owner: p.id, ks: 0 })) : G.locals.map((l, i) => ({ name: l.name, color: l.color, owner: Net.myId, ks: i }));
  const cpuN = Net.online ? +$('cpuN2').value : G.cpuN;
  const specs = makeSpecs(humans, Math.max(0, Math.min(cpuN, 8 - humans.length)));
  Net.send({ t: 'sess', id: Math.random().toString(36).slice(2, 8), parts: specs, program });
  // local play: queue the first event right behind the session (a delayed timer can be starved while
  // the player is already mashing keys on a busy main thread); online guests get a moment to build athletes
  const ev0 = () => Net.send({ t: 'ev', i: 0, seed: (Math.random() * 1e9) | 0 });
  if (Net.online) setTimeout(ev0, 150); else ev0();
}
/* every client tracks where the session is (sess id / event / stage); the host
   advertises its key in each heartbeat and re-sends what a guest missed */
function evTag() { return G.sess ? G.sess.id + ':' + G.sess.idx : ''; }
function syncKey() { return G.sess ? G.sess.id + '/' + G.sess.idx + '/' + G.stage : 'none'; }
function keepCrit(k, m) { if (Net.host) { if (k === 'sess') G.crit = { sess: m }; else if (G.crit) G.crit[k] = m; } }
function onSync(m) {
  G.syncAsk = 0;
  if (!m.sess || m.stage === 'menu') { if (G.sess) backToMenu(); return; }
  if (!G.sess || G.sess.id !== m.sess.id) onSess(m.sess);
  if (m.ev && (G.sess.idx !== m.ev.i || G.stage === 'sess')) onEv(m.ev);
  if ((m.stage === 'res' || m.stage === 'final') && m.res && G.stage === 'ev') onRes(m.res);
  if (m.stage === 'final' && !G.sess.final) onFinal();
}
function onSess(m) {
  keepCrit('sess', m); G.stage = 'sess';
  endEvent(); G.athletes.forEach(a => a.dispose(World.scene)); G.athletes.clear();
  G.sess = { id: m.id || 'x', parts: m.parts, program: m.program, idx: -1, pts: {}, results: [], medals: {} };
  m.parts.forEach(s => { G.sess.pts[s.id] = 0; G.athletes.set(s.id, buildAthlete(s)); });
  menuDecor(false);
}
function onEv(m) {
  if (!G.sess) return;
  keepCrit('ev', m); if (G.crit) G.crit.res = null; G.stage = 'ev';
  endEvent(); G.finished = false;
  G.sess.idx = m.i; const key = G.sess.program[m.i];
  G.parts = G.sess.parts.map(s => Object.assign({}, s, { ath: G.athletes.get(s.id) }));
  G.athletes.forEach(a => { a.g.visible = false; a.g.position.y = 0; a.g.rotation.set(0, 0, 0); a.setPose(POSES.stand); a.spine.rotation.z = 0; removeMedal(a); });
  G.parts.forEach(p => p.ath.g.visible = true);
  show('hud'); HUD.clear(); World.conf.stop();
  G.ev = EVENTS[key].make(G.parts, m.seed, ctx);
  World.warm();
  const n = G.sess.program.length; HUD.title(EVENTS[key].name.toUpperCase() + (n > 1 ? `  ·  EVENT ${m.i + 1}/${n}` : ''));
  World.excite(0.4);
}
function endEvent() { if (window.FX) FX.clear(); Cine.end(false); Replay.stop(false); TV.clear(); if (G.ev) { G.ev.dispose(); G.ev = null; } $('skipBtn').classList.add('hidden'); G.timeScale = 1; }

/* ---------------- results, podium, leaderboards ---------------- */
function onRes(m) {
  if (!G.sess || !G.ev || G.stage !== 'ev') return;
  keepCrit('res', m); G.stage = 'res';
  const key = m.ev, E = EVENTS[key];
  const photo = G.ev.photoInfo ? G.ev.photoInfo() : null;
  G.sess.results.push(m);
  m.rows.forEach(r => { G.sess.pts[r.pid] = (G.sess.pts[r.pid] || 0) + (r.pts || 0); const md = G.sess.medals[r.pid] || (G.sess.medals[r.pid] = [0, 0, 0]); if (r.rank && r.rank <= 3) md[r.rank - 1]++; });
  const evParts = G.ev.parts || [];
  const spec = id => G.sess.parts.find(p => p.id === id) || { name: '?', color: 0x888888 };
  // leaderboards: each device stores its own humans' marks
  const lb = store.get('mr_lb_v1', {}); const list = lb[key] || [];
  const tags = {};
  m.rows.forEach(r => {
    const s = spec(r.pid); if (r.val == null || s.cpu || s.owner !== Net.myId) return;
    const prevBest = list.filter(e => e.n === s.name).map(e => e.v).sort((a, b) => E.order === 'asc' ? a - b : b - a)[0];
    list.push({ n: s.name, v: r.val, d: new Date().toISOString().slice(0, 10) });
    list.sort((a, b) => E.order === 'asc' ? a.v - b.v : b.v - a.v);
    if (list[0].v === r.val && list[0].n === s.name) tags[r.pid] = 'RECORD!'; else if (prevBest == null || (E.order === 'asc' ? r.val < prevBest : r.val > prevBest)) tags[r.pid] = 'PB';
  });
  lb[key] = list.slice(0, 10); store.set('mr_lb_v1', lb);
  // table
  $('resTitle').textContent = E.name + ' - Results';
  $('photo').classList.toggle('hidden', !photo); $('photoCap').textContent = photo ? 'Photo finish at the line' : '';
  const extra = key === 'sprint' || key === 'hurdles' ? 'Reaction' : key === 'lifting' ? 'Misses' : (E.kart) ? 'Best lap' : 'Attempts';
  // photo-finish ties: show thousandths when hundredths are equal
  const fmtV = r => { if (E.unit === 's' && m.rows.some(o => o !== r && o.val != null && o.val.toFixed(2) === r.val.toFixed(2))) return r.val.toFixed(3) + ' s'; return E.fmt(r.val); };
  $('resTable').innerHTML = `<tr><th></th><th>Athlete</th><th>${extra}</th><th style="text-align:right">Result</th><th style="text-align:right">Pts</th></tr>` + m.rows.map(r => {
    const s = spec(r.pid);
    const md = r.rank && r.rank <= 3 ? `<span class="md m${r.rank}">${r.rank}</span>` : (r.rank || '-');
    const ex = r.react != null ? r.react.toFixed(3) + ' s' : (r.att || '');
    return `<tr><td>${md}</td><td><span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${hex(s.color)}"></span> ${esc(s.name)}${s.cpu ? ' <span class="muted">CPU</span>' : ''}${tags[r.pid] ? `<span class="pb">${tags[r.pid]}</span>` : ''}</td><td>${ex}</td><td class="v">${r.val != null ? fmtV(r) : r.note || '-'}</td><td class="v">${r.pts || 0}</td></tr>`;
  }).join('');
  if (G.sess.program.length > 1) {
    const st = standings();
    $('standBox').innerHTML = `<h3>Overall standings after ${G.sess.idx + 1}/${G.sess.program.length}</h3><table>` + st.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td class="v">${G.sess.pts[s.id]} pts</td></tr>`).join('') + '</table>';
  } else $('standBox').innerHTML = '';
  const last = G.sess.idx >= G.sess.program.length - 1;
  $('resNext').textContent = last ? (G.sess.program.length > 1 ? 'Final ceremony ▶' : 'Back to menu ▶') : 'Next event ▶';
  $('resNext').classList.toggle('hidden', !Net.host); $('resWait').textContent = Net.host ? '' : 'Waiting for the host…';
  World.drawScreen(E.name.toUpperCase(), m.rows.slice(0, 8).map(r => [(r.rank || '-') + '. ' + spec(r.pid).name, r.val != null ? E.fmt(r.val) : r.note, r.rank === 1 ? '#ffd34d' : '#fff']), 'Results');
  const tv = () => tvResults(m, E, key, evParts, tags, fmtV);
  const go = () => { if (G.ev) { G.ev.dispose(); G.ev = null; } HUD.clear(); show('results'); tv(); ceremony(m.rows.filter(r => r.rank && r.rank <= 3).map(r => r.pid)); };
  const ev = G.ev;
  setTimeout(() => { if (G.ev !== ev) return; if (G.ev.replay && G.ev.replay(go)) return; go(); }, 600);
}
function tvResults(m, E, key, evParts, tags, fmtV) {
  clearInterval(G.tvCycle);
  const spec = id => G.sess.parts.find(p => p.id === id) || { name: '?' };
  const pp = id => evParts.find(p => p.id === id) || {};
  let cols, cells;
  if (E.unit === 's') { cols = [{ h: 'REACT', cls: 'num', w: 60 }, { h: 'TIME', cls: 'tot', w: 74 }, { h: 'PTS', cls: 'num', w: 40 }]; cells = r => [r.react != null ? r.react.toFixed(3) : '', r.val != null ? fmtV(r).replace(' s', '') : r.note, r.pts || 0]; }
  else if (key === 'lifting') { cols = [{ h: 'MISSES', cls: 'num', w: 60 }, { h: 'BEST', cls: 'tot', w: 74 }, { h: 'PTS', cls: 'num', w: 40 }]; cells = r => [r.att || '', r.val != null ? r.val + ' kg' : r.note, r.pts || 0]; }
  else if (E.tv) { cols = E.tv.cols; cells = r => E.tv.cells(r); }
  else { cols = [{ h: '1', cls: 'num', w: 54 }, { h: '2', cls: 'num', w: 54 }, { h: '3', cls: 'num', w: 54 }, { h: 'BEST', cls: 'tot', w: 64 }, { h: 'PTS', cls: 'num', w: 36 }]; cells = r => { const a = pp(r.pid).att || []; return [0, 1, 2].map(i => a[i] == null ? (i < a.length ? 'X' : '-') : a[i].toFixed(2)).concat([r.val != null ? r.val.toFixed(2) : r.note, r.pts || 0]); }; }
  const resRows = m.rows.map(r => { const s = spec(r.pid); return { rank: r.rank && r.rank <= 3 ? `<span class="md m${r.rank}">${r.rank}</span>` : (r.rank || '-'), name: s.name, flag: pFlag(s), code: pCode(s), cells: cells(r), me: s.owner === Net.myId && !s.cpu, tags: pTags(s).concat(tags[r.pid] ? [tags[r.pid]] : []) }; });
  const showRes = () => TV.table(E.icon, E.name, 'Results', cols, resRows);
  showRes();
  if (G.sess.program.length > 1) { let k = 0; G.tvCycle = setInterval(() => { if (G.screen !== 'results') { clearInterval(G.tvCycle); return; } (k++ % 2 ? showRes : tvTally)(); }, 7000); }
}
function tvTally(final) {
  const st = G.sess.parts.slice().sort((a, b) => { const A = G.sess.medals[a.id] || [0, 0, 0], B = G.sess.medals[b.id] || [0, 0, 0]; return (B[0] - A[0]) || (B[1] - A[1]) || (B[2] - A[2]) || (G.sess.pts[b.id] - G.sess.pts[a.id]); });
  const md = n => `<span class="md m${n}" style="width:14px;height:14px"></span>`;
  TV.table('🏅', final ? 'Final Medal Tally' : 'Medal Tally', `After ${G.sess.idx + 1} of ${G.sess.program.length} events`,
    [{ h: md(1), cls: 'num', w: 34 }, { h: md(2), cls: 'num', w: 34 }, { h: md(3), cls: 'num', w: 34 }, { h: 'PTS', cls: 'tot', w: 48 }],
    st.map((s, i) => { const M = G.sess.medals[s.id] || [0, 0, 0]; return { rank: i + 1, name: s.name, flag: pFlag(s), code: pCode(s), cells: [M[0], M[1], M[2], G.sess.pts[s.id] || 0], me: s.owner === Net.myId && !s.cpu, tags: pTags(s) }; }));
}
function standings() { return G.sess.parts.slice().sort((a, b) => G.sess.pts[b.id] - G.sess.pts[a.id]); }
function medalMesh(rank) {
  const g = new THREE.Group(); g.name = 'medal';
  const col = [0xffc935, 0xd9dee6, 0xc77b3a][rank - 1];
  const d = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24), new THREE.MeshStandardMaterial({ color: col, metalness: 1, roughness: 0.25 }));
  d.rotation.x = Math.PI / 2; d.position.set(0, 0.16, 0.115); g.add(d);
  const rib = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.012, 4, 24, Math.PI), new THREE.MeshStandardMaterial({ color: 0x1d4ed8 })); rib.rotation.z = Math.PI; rib.position.set(0, 0.36, 0.06); rib.rotation.x = -0.35; g.add(rib);
  return g;
}
function removeMedal(a) { const m = a.spine.getObjectByName('medal'); if (m) a.spine.remove(m); }
function ceremony(top) {
  G.cer = { t: 0, top };
  G.athletes.forEach(a => { a.g.visible = false; removeMedal(a); });
  const P = SITES.pod, xs = [0, 1.3, -1.3], hs = [0.75, 0.5, 0.35];
  top.forEach((pid, i) => {
    const a = G.athletes.get(pid); if (!a) return;
    a.g.visible = true; a.g.position.set(P.x + xs[i], hs[i], P.z); a.face(Math.PI); a.g.rotation.z = 0; a.spine.rotation.z = 0; a.setPose(POSES.stand);
    a.spine.add(medalMesh(i + 1));
  });
  World.warm();
  World.camTo(V3(P.x - 3, 2.2, P.z - 8), V3(P.x, 1.4, P.z), 1.5, 40); World.camSnap();
  World.excite(1); Audio2.fanfare(); Audio2.cheer(1.5);
  const names = ['GOLD', 'SILVER', 'BRONZE'], shots = [
    { d: 3.0, fov: [50, 40], p0: V3(P.x + 10, 12, P.z - 22), p1: V3(P.x + 2, 3.2, P.z - 9), l0: V3(P.x, 0.5, P.z), l1: V3(P.x, 1.4, P.z) }];
  [2, 1, 0].forEach(i => { const pid = top[i], a = G.athletes.get(pid), s = G.sess.parts.find(q => q.id === pid); if (!a || !s) return;
    shots.push({ d: 1.9, fov: 26, p0: V3(P.x + xs[i] + 0.6, hs[i] + 1.3, P.z - 3.4), p1: V3(P.x + xs[i] + 0.3, hs[i] + 1.4, P.z - 2.9), l0: V3(P.x + xs[i], hs[i] + 1.35, P.z), l1: V3(P.x + xs[i], hs[i] + 1.4, P.z),
      on: () => { TV.lower(pFlag(s), s.name, names[i] + ' MEDAL · ' + pCode(s)); if (i === 0) { World.conf.burst(P.x, 6, P.z, 4); World.whiteFlash(0.3); fireworks(G.sess && G.sess.final ? 8 : 4); } } }); });
  G.cer.cine = true;
  Cine.play(shots, () => { G.cer && (G.cer.cine = false); TV.hideLower(); });
}
function fireworks(n) { if (typeof World !== 'undefined' && World.fireworks) try { World.fireworks(n); } catch (e) { } }
function onFinal() {
  if (!G.sess || G.sess.final) return;
  G.stage = 'final';
  const st = standings();
  $('resTitle').textContent = 'Final standings - Medal Rush Games';
  $('photo').classList.add('hidden'); $('photoCap').textContent = '';
  $('resTable').innerHTML = '<tr><th></th><th>Athlete</th><th></th><th style="text-align:right">Points</th><th></th></tr>' + st.map((s, i) => `<tr><td>${i < 3 ? `<span class="md m${i + 1}">${i + 1}</span>` : i + 1}</td><td>${esc(s.name)}${s.cpu ? ' <span class="muted">CPU</span>' : ''}</td><td></td><td class="v">${G.sess.pts[s.id]}</td><td></td></tr>`).join('');
  $('standBox').innerHTML = '<p class="muted">Champions crowned! Points per event: 10-8-6-5-4-3-2-1.</p>';
  $('resNext').textContent = 'Back to menu ▶'; $('resNext').classList.toggle('hidden', !Net.host);
  G.sess.final = true;
  World.drawScreen('CHAMPIONS', st.slice(0, 8).map((s, i) => [(i + 1) + '. ' + s.name, G.sess.pts[s.id] + ' pts', i === 0 ? '#ffd34d' : '#fff']), 'Medal Rush Games');
  clearInterval(G.tvCycle); show('results'); tvTally(true); ceremony(st.slice(0, 3).map(s => s.id)); World.mexicanWave(12); fireworks(6);
}
function hostContinue() {
  if (!Net.host || !G.sess) return;
  const last = G.sess.idx >= G.sess.program.length - 1;
  if (!last) Net.send({ t: 'ev', i: G.sess.idx + 1, seed: (Math.random() * 1e9) | 0 });
  else if (G.sess.program.length > 1 && !G.sess.final) Net.send({ t: 'final' });
  else Net.send({ t: 'menu' });
}
function backToMenu() {
  if (typeof Pause !== 'undefined') Pause.close();
  G.stage = 'menu'; G.crit = null;
  endEvent(); clearInterval(G.tvCycle); G.sess = null; G.cer = null; World.conf.stop();
  G.athletes.forEach(a => a.dispose(World.scene)); G.athletes.clear();
  menuDecor(true);
  if (Net.online) { show('lobby'); renderLobby(); } else { show('menu'); menuPage('home'); renderMenu(); }
}

/* ---------------- message router ---------------- */
Net.onMsg = m => {
  if (m.f !== Net.myId && G.lobby.hostId === m.f) G.lastHost = performance.now();
  switch (m.t) {
    case 'st': if (G.ev && m.d) for (const id in m.d) G.ev.applyState(id, m.d[id]); return;
    case 'sess': if (fromHost(m)) onSess(m); return;
    case 'ev': if (fromHost(m)) onEv(m); return;
    case 'res': if (fromHost(m)) onRes(m); return;
    case 'final': if (fromHost(m)) onFinal(); return;
    case 'menu': if (fromHost(m)) backToMenu(); return;
    case 'hello': if (Net.host && Net.online) lobbyHello(m); return;
    case 'ping': if (Net.host && Net.online) { G.lobby.seen.set(m.f, performance.now()); const pl = G.lobby.players.find(p => p.id === m.f); if (!pl && m.name) lobbyHello(m); else if (pl && !G.sess && lobbyProfile(pl, m)) pushLobby(); } return;
    case 'lobby': if (!Net.host) lobbyUpdate(m); return;
    case 'sync?': if (Net.host && Net.online) { const c = G.crit || {}; Net.send({ t: 'sync', to: m.f, stage: G.sess ? G.stage : 'menu', sess: G.sess ? c.sess : null, ev: c.ev || null, res: c.res || null }, { local: false }); } return;
    case 'sync': if (!Net.host && m.to === Net.myId && fromHost(m)) onSync(m); return;
    case 'bye': if (Net.host) { G.lobby.players = G.lobby.players.filter(p => p.id !== m.f); pushLobby(); } return;
    case 'hostgone': if (!Net.host) { leaveOnline('The host closed the room.'); } return;
  }
  if (m.ei != null && G.sess && m.ei !== evTag()) return;
  if (G.ev && (m.t === 'go' || m.t === 'restart' || m.t === 'turn' || m.t === 'rel' || m.t === 'att' || m.t === 'done' || m.t === 'fs' || m.t === 'ex')) {
    if (['go', 'restart', 'turn'].includes(m.t) && !fromHost(m)) return;
    G.ev.msg(m);
  }
};
function fromHost(m) { return !Net.online || m.f === Net.myId && Net.host || m.f === G.lobby.hostId; }

/* ---------------- online lobby ---------------- */
function cleanName(s, i = 0) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Player ' + (i + 1); }
function myName() { return cleanName(G.locals[0] && G.locals[0].name); }
/* host: apply a guest's new name / colour (colour only if nobody else has it) */
function lobbyProfile(pl, m) {
  let ch = false; const nm = m.name ? cleanName(m.name) : pl.name;
  if (nm !== pl.name) { pl.name = nm; ch = true; }
  if (m.color != null && m.color !== pl.color && !G.lobby.players.some(q => q !== pl && q.color === m.color)) { pl.color = m.color; ch = true; }
  return ch;
}
/* a name box bound to G.locals[i]: live save, select-all on focus, Enter to finish, blank -> "Player N" */
function bindName(inp, idx, after) {
  // select the whole name on focus — the click's mouseup / tap would otherwise drop the selection
  let fresh = false; const sel = () => { try { inp.select(); } catch (e) { } };
  inp.onfocus = () => { fresh = true; sel(); setTimeout(() => fresh && sel(), 0); setTimeout(() => fresh && sel(), 80); };
  inp.onmouseup = e => { if (fresh) { e.preventDefault(); sel(); } };
  inp.ontouchend = () => { if (fresh) setTimeout(() => fresh && sel(), 0); };
  inp.addEventListener('beforeinput', () => { fresh = false; });
  inp.oninput = () => { fresh = false; const i = idx(); if (!G.locals[i]) return; G.locals[i].name = inp.value.slice(0, 16); store.set('mr_locals', G.locals); updateSubs && updateSubs(); after && after(false); };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') inp.blur(); };
  inp.onkeyup = e => e.stopPropagation();
  inp.onblur = () => { const i = idx(); if (!G.locals[i]) return; const v = cleanName(inp.value, i); G.locals[i].name = v; inp.value = v; store.set('mr_locals', G.locals); updateSubs && updateSubs(); after && after(true); };
}
/* "Your name" (player 1) on the Online page and inside a room */
function syncMyProfile() {
  ['onName', 'lobName'].forEach(id => { const e = $(id); if (e && document.activeElement !== e) e.value = G.locals[0].name; });
  ['onSw', 'lobSw'].forEach(id => { const e = $(id); if (e) e.style.background = hex(myColor()); });
}
let profT = 0;
function pushMyProfile(now) {
  clearTimeout(profT);
  profT = setTimeout(() => {
    if (!Net.online || !G.lobby) return;
    if (Net.host) { const me = G.lobby.players.find(p => p.id === Net.myId); if (me && lobbyProfile(me, { name: myName(), color: myColor() })) { pushLobby(); renderLobby(); } }
    else if (G.joined) Net.send({ t: 'ping', name: myName(), color: myColor() }, { local: false });
  }, now ? 0 : 450);
}
['onName', 'lobName'].forEach(id => bindName($(id), () => 0, done => { syncMyProfile(); pushMyProfile(done); }));
['onSw', 'lobSw'].forEach(id => $(id).onclick = () => {
  const l = G.locals[0], taken = (Net.online && G.lobby && G.lobby.players || []).filter(p => p.id !== Net.myId).map(p => p.color);
  let c = l.color; for (let k = 0; k < COLORS.length; k++) { c = COLORS[(COLORS.indexOf(c) + 1) % COLORS.length]; if (!taken.includes(c)) break; }
  l.color = c; store.set('mr_locals', G.locals); Audio2.ui('toggle'); syncMyProfile(); pushMyProfile(true); if (G.screen === 'menu') renderMenu();
});
function myColor() { return (G.locals[0] && G.locals[0].color) || COLORS[0]; }
async function hostOnline() {
  $('netErr').textContent = 'Opening a room…'; $('hostBtn').disabled = true;
  try { await Net.hostRoom(); } catch (e) { $('netErr').textContent = e.message; Net.leave(); $('hostBtn').disabled = false; return; }
  $('hostBtn').disabled = false;
  G.lobby = { players: [{ id: Net.myId, name: myName(), color: myColor() }], seen: new Map(), hostId: Net.myId, iv: 0 };
  $('netErr').textContent = '';
  G.lobby.iv = Net.every(() => {
    // players whose phone slept or who switched apps get a long grace period; a closed tab sends 'bye'
    const now = performance.now(), grace = G.sess ? 150000 : 60000;
    const before = G.lobby.players.length;
    G.lobby.players = G.lobby.players.filter(p => p.id === Net.myId || now - (G.lobby.seen.get(p.id) || now) < grace);
    if (G.lobby.players.length !== before) toast('A player left the room');
    pushLobby();
  }, 2000);
  history.replaceState(null, '', '?room=' + Net.code);
  show('lobby'); renderLobby(); pushLobby();
}
function pushLobby() { if (Net.host && Net.online) Net.send({ t: 'lobby', players: G.lobby.players, code: Net.code, pick: G.pick, cust: G.pick === 'custom' ? G.custom : null, cpu: +$('cpuN2').value, busy: !!G.sess, sk: syncKey(), cur: G.stage === 'ev' && G.ev && G.ev.lastMsg ? G.ev.lastMsg : null }, { local: false }); if (G.screen === 'lobby') renderLobby(); }
function lobbyHello(m) {
  G.lobby.seen.set(m.f, performance.now());
  if (!G.lobby.players.find(p => p.id === m.f)) {
    if (G.lobby.players.length >= 8) return;
    let col = m.color; if (G.lobby.players.some(p => p.color === col)) col = COLORS.find(c => !G.lobby.players.some(p => p.color === c)) || col;
    G.lobby.players.push({ id: m.f, name: String(m.name || 'Guest').slice(0, 16), color: col }); toast(String(m.name || 'Guest').slice(0, 16) + ' joined!'); Audio2.beep(true);
  }
  pushLobby();
}
async function joinOnline(code) {
  code = (code || '').trim().toUpperCase(); if (code.length < 4) { $('netErr').textContent = 'Enter the room code your friend shared.'; return; }
  $('netErr').textContent = 'Joining room ' + code + '…'; if (G.screen === 'menu') menuPage('pOnline');
  try { await Net.joinRoom(code); } catch (e) { $('netErr').textContent = e.message; Net.leave(); return; }
  G.lobby = { players: [], seen: new Map(), hostId: null, iv: 0 }; G.joined = false; G.wasJoined = false; G.syncAsk = 0;
  const t0 = performance.now();
  G.lobby.iv = Net.every(() => {
    if (!G.joined && !G.wasJoined) {
      Net.send({ t: 'hello', name: myName(), color: myColor() }, { local: false });
      if (performance.now() - t0 > 20000) { leaveOnline('Room ' + code + ' was not found. Check the code, or ask your friend to create a new room.'); }
    } else {
      // ping doubles as a re-join if the host dropped us
      Net.send({ t: 'ping', name: myName(), color: myColor() }, { local: false });
      const quiet = performance.now() - G.lastHost;
      if (quiet > 6000) { Net.wake(); netBanner('Reconnecting to the host…'); }
      if (quiet > 120000) leaveOnline('Lost the connection to the host.');
    }
  }, 1500);
  history.replaceState(null, '', '?room=' + code);
}
function lobbyUpdate(m) {
  if (G.lobby.hostId && G.lobby.hostId !== m.f) return;
  G.lobby.hostId = m.f; G.lastHost = performance.now(); netBanner(null);
  G.lobby.players = m.players || []; G.lobby.pick = m.pick;
  { const me = G.lobby.players.find(p => p.id === Net.myId); // the host gave us another colour because ours is taken: adopt it
    if (me && me.color !== G.locals[0].color && G.lobby.players.some(p => p !== me && p.color === G.locals[0].color)) { G.locals[0].color = me.color; store.set('mr_locals', G.locals); } } G.lobby.cust = m.cust; G.lobby.cpu = m.cpu; G.lobby.busy = m.busy;
  if (!G.joined && G.lobby.players.some(p => p.id === Net.myId)) { G.joined = true; $('netErr').textContent = ''; if (!G.wasJoined && !G.sess) show('lobby'); toast((G.wasJoined ? 'Back in room ' : 'Joined room ') + Net.code); G.wasJoined = true; }
  else if (G.joined && !G.lobby.players.some(p => p.id === Net.myId)) G.joined = false;   // the host dropped us: the next ping re-joins
  // missed a "next event" / "results" message while asleep? ask the host to re-send it
  // missed the start of a race or whose turn it is? the host repeats it in every heartbeat
  if (m.cur && G.ev && m.sk === syncKey() && G.ev.catchUp) G.ev.catchUp(m.cur);
  if (m.sk && m.sk !== syncKey() && G.wasJoined) { if (++G.syncAsk >= 2) { G.syncAsk = 0; Net.send({ t: 'sync?' }, { local: false }); } } else G.syncAsk = 0;
  if (G.screen === 'lobby') renderLobby();
}
function leaveOnline(msg) {
  if (Net.online && Net.host) Net.send({ t: 'hostgone' }, { local: false });
  else if (Net.online) Net.send({ t: 'bye' }, { local: false });
  if (G.lobby.iv) G.lobby.iv.stop();
  setTimeout(() => Net.leave(), 300);
  G.lobby = { players: [], seen: new Map() }; G.joined = false; G.wasJoined = false; netBanner(null);
  history.replaceState(null, '', location.pathname);
  endEvent(); G.sess = null; World.conf.stop(); G.athletes.forEach(a => a.dispose(World.scene)); G.athletes.clear(); menuDecor(true);
  show('menu'); renderMenu(); if (msg) { $('netErr').textContent = msg; menuPage('pOnline'); }
}
function renderLobby() {
  syncMyProfile();
  $('lobCode').textContent = Net.code;
  $('lobLink').value = location.origin + location.pathname + '?room=' + Net.code;
  const up = Net.brokersUp; $('lobNet').innerHTML = up ? `<i class="ok"></i>Connected · ${up}/3 relays` : '<i></i>Connecting…';
  const lh = G.lobby.players.map(p => `<div class="lp"><span class="dot" style="background:${hex(p.color)}"></span><span class="n">${esc(p.name)}</span>${p.id === (G.lobby.hostId) ? '<span class="tag">HOST</span>' : ''}${p.id === Net.myId ? '<span class="tag you">YOU</span>' : ''}</div>`).join('') || '<div class="muted">Connecting…</div>';
  if ($('lobList')._h !== lh) { $('lobList')._h = lh; $('lobList').innerHTML = lh; }
  $('lobHost').classList.toggle('hidden', !Net.host); $('lobCpu').classList.toggle('hidden', !Net.host); document.querySelector('.room').classList.toggle('solo', !Net.host); $('lobStart').classList.toggle('hidden', !Net.host);
  $('lobWait').classList.toggle('hidden', Net.host);
  if (!Net.host) $('lobWait').innerHTML = G.lobby.busy ? 'Game in progress · you join the next one' : `<span class="pulse-dot"></span>Waiting for the host${G.lobby.pick ? ` · <b>${esc(pickName(G.lobby.pick, G.lobby.cust || []))}</b>` : ''}`;
}
Net.onStatus = () => { if (G.screen === 'lobby') renderLobby(); };

/* ---------------- menu ---------------- */
/* event picker (menu + lobby): tabs for programmes / single events / a custom programme you build yourself */
G.custom = (store.get('mr_custom', []) || []).filter(k => EVENTS[k]);
const pickers = [];
const progName = k => PROGRAMS[k].name.split(/\s+-\s+/)[0];
const progCount = k => PROGRAMS[k].ev.length;
const EV_SUB = { sprint: 'Tap in rhythm', hurdles: 'Run · jump the hurdles', longjump: 'Run-up · take-off angle', javelin: 'Run-up · release angle', lifting: 'Mash · time · balance',
  triple: 'Hop · step · jump', highjump: 'Clear the rising bar', polevault: 'Plant the pole · fly', shot: 'Power · release angle', discus: 'Spin · release', hammer: 'Whirl · let go',
  archery: 'Draw · aim · wind', r200: 'Sprint the bend', r400: 'Pace your stamina', climb: 'Race up the wall', vault: 'Spring · twist · land', trap: 'Pull · track · shoot', bowling: 'Aim · power · spin',
  kart: 'Steer · slide · turbo' };
const shortDesc = (d, k) => EV_SUB[k] || (EVENTS[k] && EVENTS[k].sub) || shortDesc0(d);
const shortDesc0 = d => { d = String(d || ''); const i = d.search(/[.!](\s|$)/); return i > 0 && i < 70 ? d.slice(0, i) : d.length > 64 ? d.slice(0, 62).replace(/\s+\S*$/, '') + '…' : d; };
function pickName(pick, cust) {
  if (pick === 'custom') { const c = (cust || G.custom).filter(k => EVENTS[k]); return c.length ? `Custom · ${c.length} event${c.length > 1 ? 's' : ''}` : 'Custom'; }
  return PROGRAMS[pick] ? progName(pick) : (EVENTS[pick] || {}).name || '';
}
function eventCards(el, onPick) {
  const tab0 = G.pick === 'custom' ? 'custom' : PROGRAMS[G.pick] ? 'prog' : 'single';
  el.dataset.tab = tab0;
  el.innerHTML = `<div class="tabs seg"><button data-t="prog">Programmes</button><button data-t="single">Single</button><button data-t="custom">Custom</button></div>
    <div class="custbar"><span class="ph">Tap events in play order</span><span class="cn"></span><button class="chip-btn" data-a="all">All</button><button class="chip-btn" data-a="clear">Clear</button></div>
    <div class="grid prog">` +
    Object.keys(PROGRAMS).map(k => `<div class="ev full" data-k="${k}" tabindex="0"><div class="i">${PROGRAMS[k].icon}</div><div class="tx"><div class="n">${esc(progName(k))}</div><div class="d">${PROGRAMS[k].ev.map(e => EVENTS[e] ? EVENTS[e].icon : '').join(' ')}</div></div><span class="badge">${progCount(k)}</span></div>`).join('') +
    `</div><div class="grid single">` +
    Object.keys(EVENTS).map(k => `<div class="ev" data-k="${k}" tabindex="0"><span class="ord"></span><div class="i">${EVENTS[k].icon}</div><div class="n">${esc(EVENTS[k].name)}</div><div class="d">${esc(shortDesc(EVENTS[k].desc, k))}</div><button class="how" data-how="${k}" aria-label="How to play">?</button></div>`).join('') + '</div>';
  const setTab = t => {
    el.dataset.tab = t; el.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    if (t === 'custom' && G.pick !== 'custom') { G.pick = 'custom'; markPick(); onPick && onPick(); }
    el.scrollTop = 0;
  };
  el.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { Audio2.ui('toggle'); setTab(b.dataset.t); });
  el.querySelectorAll('.ev').forEach(d => d.onclick = e => {
    if (e.target.closest('.how')) return;
    const k = d.dataset.k; Audio2.ui();
    if (el.dataset.tab === 'custom' && EVENTS[k]) { G.pick = 'custom'; const i = G.custom.indexOf(k); if (i >= 0) G.custom.splice(i, 1); else G.custom.push(k); store.set('mr_custom', G.custom); }
    else G.pick = k;
    markPick(); onPick && onPick();
  });
  el.querySelectorAll('.how').forEach(b => b.onclick = e => { e.stopPropagation(); howTo(b.dataset.how); });
  el.querySelectorAll('.custbar button').forEach(b => b.onclick = e => {
    e.stopPropagation(); G.pick = 'custom'; Audio2.ui('toggle');
    G.custom = b.dataset.a === 'all' ? Object.keys(EVENTS) : []; store.set('mr_custom', G.custom);
    markPick(); onPick && onPick();
  });
  pickers.push(el); setTab(tab0); markPick();
}
function markPick() {
  const cust = G.pick === 'custom';
  document.querySelectorAll('.ev').forEach(d => {
    const k = d.dataset.k, i = cust ? G.custom.indexOf(k) : -1;
    d.classList.toggle('sel', k === G.pick || i >= 0);
    const o = d.querySelector('.ord'); if (o) o.textContent = i >= 0 ? i + 1 : '';
  });
  document.querySelectorAll('.custbar .cn').forEach(e => e.textContent = G.custom.length ? `${G.custom.length} selected` : '');
  pickers.forEach(el => { if (cust && el.dataset.tab !== 'custom') { el.dataset.tab = 'custom'; el.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === 'custom')); } });
  updateSubs();
}
function howTo(k) {
  const E = EVENTS[k]; if (!E) return;
  const p = { ks: 0, owner: Net.myId };
  const steps = (EV_SUB[k] || E.sub || '').split(/\s*·\s*/).filter(Boolean);
  $('howBody').innerHTML = `<div class="hi">${E.icon}</div><h2>${esc(E.name)}</h2>` +
    (steps.length > 1 ? `<div class="steps">${steps.map((t, i) => `<span><i>${i + 1}</i>${esc(t.charAt(0).toUpperCase() + t.slice(1))}</span>`).join('')}</div>` : '') +
    `<p>${esc(E.desc)}</p><div class="keys">${inputLabel('tap', p)} <span>${esc((E.keys || [])[0] || 'Tap')}</span> ${inputLabel('act', p)} <span>${esc((E.keys || [])[1] || 'Action')}</span></div>`;
  $('howto').classList.remove('hidden'); Audio2.ui();
}
$('howOk').onclick = () => { $('howto').classList.add('hidden'); Audio2.ui('back'); };
$('howto').onclick = e => { if (e.target === $('howto')) $('howto').classList.add('hidden'); };
function pickOk() { if (G.pick === 'custom' && !programFor('custom').length) { toast('Pick at least one event for your custom programme'); menuPage('pEvents'); return false; } return true; }
function updateSubs() {
  const nP = G.locals.length;
  if ($('evSub')) $('evSub').textContent = pickName(G.pick);
  if ($('plSub')) $('plSub').textContent = `${nP} player${nP > 1 ? 's' : ''} · ${G.cpuN} CPU`;
  if ($('playSub')) { const n = programFor(G.pick).length; $('playSub').textContent = n > 1 ? `${n} events · ${nP + G.cpuN} athletes` : `${nP + G.cpuN} athletes · ${(EVENTS[programFor(G.pick)[0]] || {}).icon || ''}`; }
}
/* tappable number chips in place of sliders */
function chipRow(el, n0, n1, val, onSet) {
  el.innerHTML = Array.from({ length: n1 - n0 + 1 }, (_, i) => `<button data-v="${n0 + i}" class="${n0 + i === +val ? 'on' : ''}">${n0 + i}</button>`).join('');
  el.querySelectorAll('button').forEach(b => b.onclick = () => { Audio2.ui('toggle'); el.querySelectorAll('button').forEach(o => o.classList.toggle('on', o === b)); onSet(+b.dataset.v); });
}
function renderMenu() {
  syncMyProfile();
  const pl = $('plist');
  pl.innerHTML = G.locals.map((l, i) => `<div class="prow"><button class="sw" data-i="${i}" style="background:${hex(l.color)}" title="Change colour" aria-label="Change colour"></button><input type="text" maxlength="16" value="${esc(l.name)}" data-i="${i}" placeholder="Player ${i + 1}" autocomplete="off" spellcheck="false" aria-label="Player ${i + 1} name"><span class="keys"><kbd>${KEYSETS[i].lt}</kbd><kbd>${KEYSETS[i].la}</kbd></span>${i ? `<button class="x" data-i="${i}" aria-label="Remove">✕</button>` : '<span class="x0"></span>'}</div>`).join('');
  pl.querySelectorAll('input').forEach(inp => bindName(inp, () => +inp.dataset.i));
  pl.querySelectorAll('.sw').forEach(sw => sw.onclick = () => { const l = G.locals[+sw.dataset.i]; l.color = COLORS[(COLORS.indexOf(l.color) + 1) % COLORS.length]; store.set('mr_locals', G.locals); Audio2.ui('toggle'); renderMenu(); });
  pl.querySelectorAll('.x').forEach(b => b.onclick = () => { G.locals.splice(+b.dataset.i, 1); store.set('mr_locals', G.locals); Audio2.ui('back'); renderMenu(); });
  $('addP').disabled = G.locals.length >= 4;
  $('cpuN').value = G.cpuN; $('cpuV').textContent = G.cpuN;
  chipRow($('cpuChips'), 0, 7, G.cpuN, v => { G.cpuN = v; $('cpuN').value = v; $('cpuV').textContent = v; store.set('mr_cpu', v); updateSubs(); });
  $('botSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'skip') === !!G.skipBots));
  $('botBtn').textContent = 'Bot turns: ' + (G.skipBots ? 'skip' : 'watch');
  updateSubs(); renderSettings(); renderAtmoQuick();
}
/* ---- menu pages: home -> detail screens ---- */
function menuPage(id) {
  if (G.screen !== 'menu') { if (id === 'pSettings') { G.setBack = G.screen; show('menu'); } else return; }
  document.querySelectorAll('#menu .mpage').forEach(p => p.classList.toggle('on', p.id === id));
  $('menu').dataset.page = id; $('menu').scrollTop = 0;
  if (id === 'pPlayers' || id === 'pOnline') renderMenu();   // names typed on one page show on the other
}
document.querySelectorAll('[data-page]').forEach(b => b.onclick = () => { Audio2.init(); Audio2.ui(); menuPage(b.dataset.page); });
document.querySelectorAll('#menu .back').forEach(b => b.onclick = () => {
  Audio2.ui('back');
  if (G.setBack && $('pSettings').classList.contains('on')) { const s = G.setBack; G.setBack = null; menuPage('home'); show(s); if (s === 'lobby') renderLobby(); return; }
  menuPage('home');
});
document.querySelectorAll('[data-start]').forEach(b => b.onclick = () => startLocal());
document.querySelectorAll('[data-settings]').forEach(b => b.onclick = () => { Audio2.ui(); menuPage('pSettings'); });
$('setBtn').onclick = () => { Audio2.init(); Audio2.ui(); menuPage('pSettings'); };
$('botSeg').querySelectorAll('button').forEach(b => b.onclick = () => { G.skipBots = b.dataset.v === 'skip'; store.set('mr_skipbots', G.skipBots); Audio2.ui('toggle'); renderMenu(); });

/* ---- settings screen ---- */
const ATMOS = {
  day: { n: 'Day', ic: '☀️', bg: 'linear-gradient(160deg,#5aa8ff,#cfe9ff 58%,#58a84a 59%)' },
  golden: { n: 'Golden', ic: '🌇', bg: 'radial-gradient(circle at 22% 62%,#fff3c4 0 6%,transparent 7%),linear-gradient(170deg,#3d4f93,#f39a6b 52%,#ffd59a 58%,#6f8a3a 59%)' },
  night: { n: 'Night', ic: '🌙', bg: 'radial-gradient(circle at 18% 22%,#fff 0 1.5%,transparent 2.5%),radial-gradient(circle at 46% 12%,#fff 0 1%,transparent 2%),radial-gradient(circle at 82% 20%,#fff 0 4%,transparent 5%),radial-gradient(ellipse at 50% 70%,rgba(160,200,255,.45),transparent 45%),linear-gradient(170deg,#030716,#13224d 58%,#2a6b34 59%)' },
  snow: { n: 'Snow', ic: '❄️', bg: 'radial-gradient(circle at 20% 30%,#fff 0 2%,transparent 3%),radial-gradient(circle at 60% 18%,#fff 0 2%,transparent 3%),radial-gradient(circle at 80% 40%,#fff 0 2%,transparent 3%),linear-gradient(170deg,#9fb4cc,#dfe9f3 58%,#f4f8fc 59%)' }
};
/* atmospheres the world actually supports (World.atmospheres), in a stable order */
function atmosList() {
  const w = (typeof World !== 'undefined' && Array.isArray(World.atmospheres) && World.atmospheres.length) ? World.atmospheres : ['day', 'golden', 'night'];
  return w.map(v => Object.assign({ v }, ATMOS[v] || { n: v.charAt(0).toUpperCase() + v.slice(1), ic: '✨', bg: 'linear-gradient(160deg,#334,#667)' }));
}
function setAtmos(v) {
  if (G.settings.atmos === v) return;
  G.settings.atmos = v; saveSettings(); applySettings('atmos'); Audio2.init(); Audio2.ui('toggle'); renderSettings(); renderAtmoQuick();
}
/* the mode switcher on the home screen: one row of small pills */
function renderAtmoQuick() {
  const el = $('atmoQuick'); if (!el) return;
  const cur = G.settings.atmos, list = atmosList();
  const html = list.map(a => `<button data-v="${a.v}" class="${a.v === cur ? 'on' : ''}" aria-label="${a.n}"><span class="ai">${a.ic}</span><span class="an">${a.n}</span></button>`).join('');
  if (el._h !== html) { el._h = html; el.innerHTML = html; el.querySelectorAll('button').forEach(b => b.onclick = () => setAtmos(b.dataset.v)); }
}
document.addEventListener('mr-atmos', e => { const v = e.detail; if (v && G.settings.atmos !== v && ATMOS[v] !== undefined) { G.settings.atmos = v; saveSettings(); renderSettings(); renderAtmoQuick(); } });
function renderSettings() {
  const S = G.settings, body = $('setBody'); if (!body) return;
  const seg = (key, opts) => `<div class="seg" data-set="${key}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(S[key]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
  const tog = (key, on) => `<button class="tog${on ? ' on' : ''}" data-tog="${key}" role="switch" aria-checked="${on}"><i></i></button>`;
  const lvl = (key) => `<div class="lvl" data-lvl="${key}">${[0.2, 0.4, 0.6, 0.8, 1].map((v, i) => `<button data-v="${v}" class="${S[key] >= v - 0.05 ? 'on' : ''}" style="height:${8 + i * 4}px" aria-label="${Math.round(v * 100)}%"></button>`).join('')}</div>`;
  const rm = S.reduced != null ? S.reduced : matchMedia('(prefers-reduced-motion: reduce)').matches;
  body.innerHTML = `
    <div class="lbl">Atmosphere</div>
    <div class="atm" style="--n:${atmosList().length}">${atmosList().map(a => `<button data-v="${a.v}" class="${S.atmos === a.v ? 'on' : ''}"><span class="pv" style="background:${a.bg}"></span><b>${a.n}</b></button>`).join('')}</div>
    <div class="lbl">Graphics</div>${seg('quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']])}
    <div class="srow"><span>Sound</span>${tog('sound', S.sound)}</div>
    <div class="srow${S.sound ? '' : ' dim'}"><span>Effects</span>${lvl('sfxVol')}</div>
    <div class="srow${S.sound ? '' : ' dim'}"><span>Crowd</span>${lvl('musicVol')}</div>
    <div class="srow"><span>Haptics</span>${tog('haptics', S.haptics)}</div>
    <div class="srow"><span>Reduced motion</span>${tog('reduced', rm)}</div>
    <div class="srow"><span>FPS counter</span>${tog('fps', S.fps)}</div>`;
  body.querySelectorAll('.seg[data-set] button').forEach(b => b.onclick = () => { const k = b.parentNode.dataset.set; S[k] = b.dataset.v; saveSettings(); applySettings(k); Audio2.ui('toggle'); renderSettings(); });
  body.querySelectorAll('.atm button').forEach(b => b.onclick = () => setAtmos(b.dataset.v));
  body.querySelectorAll('.tog').forEach(b => b.onclick = () => {
    const k = b.dataset.tog; Audio2.init();
    if (k === 'reduced') S.reduced = !rm; else S[k] = !S[k];
    saveSettings(); applySettings(k === 'sound' ? 'sound' : 'x'); if (k === 'haptics' && S.haptics) FX.haptic(20);
    Audio2.ui('toggle'); renderSettings();
  });
  body.querySelectorAll('.lvl button').forEach(b => b.onclick = () => { const k = b.parentNode.dataset.lvl; S[k] = +b.dataset.v; if (!S.sound) S.sound = true; saveSettings(); applySettings('sound'); Audio2.init(); Audio2.ui(); renderSettings(); });
}
function startLocal() {
  Audio2.init();
  Net.startLocal(); G.lobby = { players: [], seen: new Map(), hostId: Net.myId };
  if (!pickOk()) return;
  Audio2.ui('go');
  const program = programFor(G.pick);
  hostStartSession(program);
}

/* ---------------- leaderboards ---------------- */
function showBoards(key) {
  key = key || G.lbKey || 'sprint'; G.lbKey = key;
  $('lbTabs').innerHTML = Object.keys(EVENTS).map(k => `<button data-k="${k}" class="${k === key ? 'on' : ''}" title="${esc(EVENTS[k].name)}"><span>${EVENTS[k].icon}</span><em>${esc(EVENTS[k].name)}</em></button>`).join('');
  $('lbTabs').querySelectorAll('button').forEach(b => b.onclick = () => { Audio2.ui('toggle'); showBoards(b.dataset.k); });
  const on = $('lbTabs').querySelector('.on'); if (on && on.scrollIntoView) try { on.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { }
  const list = (store.get('mr_lb_v1', {})[key]) || [];
  $('lbTable').innerHTML = `<tr><th></th><th>${esc(EVENTS[key].name)}</th><th></th><th style="text-align:right">Mark</th></tr>` + (list.length ? list.map((e, i) => `<tr style="animation-delay:${i * 0.04}s"><td>${i < 3 ? `<span class="md m${i + 1}">${i + 1}</span>` : `<span class="rk">${i + 1}</span>`}</td><td>${esc(e.n)}</td><td class="muted">${e.d}</td><td class="v">${EVENTS[key].fmt(e.v)}</td></tr>`).join('') : '<tr><td colspan="4" class="empty">No marks yet. Go set one!</td></tr>');
  show('boards');
}

/* ---------------- input ---------------- */
function localParts() { return G.parts.filter(p => p.owner === Net.myId && !p.cpu); }
/* device-aware key label for hints: keyboard key, touch button or gamepad button */
const PAD_ICON = { tap: '<kbd class="pad a">A</kbd>', act: '<kbd class="pad b">B</kbd>' };
function inputLabel(kind, p) {
  kind = kind === 'tap' ? 'tap' : 'act';
  const ks = (p && p.ks) || 0;
  if (ks === 0 && G.input === 'pad') return PAD_ICON[kind];
  if (ks === 0 && G.input === 'touch') return `<kbd class="tch ${kind}">${kind === 'tap' ? 'TAP' : 'ACTION'}</kbd>`;
  const k = KEYSETS[ks]; return `<kbd>${kind === 'tap' ? k.lt : k.la}</kbd>`;
}
window.inputLabel = inputLabel;
const SKIP_TXT = { touch: 'Tap to skip ▶▶', pad: 'A to skip ▶▶', kb: 'Any key to skip ▶▶' };
function setInput(kind) { if (G.input === kind) return; G.input = kind; document.body.dataset.input = kind; $('skipHint').textContent = SKIP_TXT[kind] || SKIP_TXT.kb; touchVis(); }
document.body.dataset.input = G.input; $('skipHint').textContent = SKIP_TXT[G.input] || SKIP_TXT.kb;
const held = new Set();   // keys currently held down (released on blur so nothing sticks)
function route(code, down, e) {
  if (!G.ev) return false;
  // an event may claim extra keys (e.g. the kart race: arrows / Space for player 1)
  if (G.ev.keyRoute && G.ev.keyRoute(code, down, e)) return true;
  let hit = false;
  localParts().forEach(p => {
    const k = KEYSETS[p.ks || 0];
    const ts = e && e.timeStamp;
    if (code === k.tap || (code === 'Space' && (p.ks || 0) === 0)) { if (down) G.ev.input(p, 'tap', true, ts); else if (G.ev.tapUp) G.ev.tapUp(p, ts); hit = true; }
    else if (code === k.act) { G.ev.input(p, 'act', down, ts); hit = true; }
  });
  return hit;
}
function releaseAll() {
  held.forEach(code => { try { route(code, false); } catch (e) { } }); held.clear();
  touchHeld.forEach((n, kind) => { if (n > 0 && kind === 'act') padInput(0, 'act', false); }); touchHeld.clear();
  if (G.ev && G.ev.tapUp) try { localParts().forEach(p => G.ev.tapUp(p)); } catch (e) { }
  document.querySelectorAll('#touch button.down').forEach(b => b.classList.remove('down'));
  padPrev.length = 0;
}

/* ---------------- pause menu (Esc / Start / ⏸) ---------------- */
const Pause = (() => {
  let el = null, btn = null;
  const inGame = () => !!G.sess && G.stage !== 'menu' && (G.screen === 'hud' || G.screen === 'results');
  function build() {
    if (el) return;
    el = document.createElement('div'); el.id = 'pause'; el.className = 'modal hidden';
    el.innerHTML = `<div class="mcard pcard"><div class="ptitle">Paused</div><div class="psub" id="pSub"></div>
      <button class="pbtn primary" id="pResume">Resume</button>
      <button class="pbtn" id="pSkip">Skip bot turns</button>
      <button class="pbtn danger" id="pQuit">Quit to menu</button></div>`;
    document.body.appendChild(el);
    el.addEventListener('pointerdown', e => { if (e.target === el) close(); });
    $('pResume').onclick = close;
    $('pSkip').onclick = () => { close(); skipBots(); };
    $('pQuit').onclick = quit;
    btn = document.createElement('button'); btn.id = 'pauseBtn'; btn.className = 'ibtn'; btn.setAttribute('aria-label', 'Pause');
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
    btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); open(); });
    $('hud').appendChild(btn);
  }
  function open() {
    if (!inGame()) return; build();
    if (!el.classList.contains('hidden')) return;
    G.paused = !Net.online; held.clear && held.clear();
    $('pSub').textContent = Net.online ? 'The race keeps going for everyone else' : '';
    $('pSkip').style.display = G.ev && !$('skipBtn').classList.contains('hidden') ? '' : 'none';
    $('pQuit').textContent = Net.online ? (Net.host ? 'End game & leave' : 'Leave room') : 'Quit to menu';
    el.classList.remove('hidden');
    try { Audio2.ui && Audio2.ui('open'); } catch (e) { }
    setTimeout(() => $('pResume').focus(), 30);
  }
  function close() { if (!el) return; G.paused = false; el.classList.add('hidden'); }
  function quit() { close(); if (Net.online) leaveOnline(); else backToMenu(); }
  const isOpen = () => !!el && !el.classList.contains('hidden');
  return { build, open, close, quit, isOpen, inGame, toggle() { isOpen() ? close() : open(); } };
})();
addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  Audio2.init(); if (!e.repeat) setInput('kb');
  if (e.code === 'Escape' && !$('howto').classList.contains('hidden')) { $('howto').classList.add('hidden'); return; }
  if (e.code === 'Escape' && (Pause.isOpen() || Pause.inGame())) { Pause.toggle(); e.preventDefault(); return; }
  if (Pause.isOpen()) return;
  if (e.code === 'Escape' && G.screen === 'menu' && $('menu').dataset.page && $('menu').dataset.page !== 'home') { const b = document.querySelector('#menu .mpage.on .back'); b && b.click(); return; }
  if (e.code === 'Enter' && G.screen === 'results' && Net.host) { hostContinue(); return; }
  if (e.repeat) { if (G.ev && /Key|Arrow|Space/.test(e.code)) e.preventDefault(); return; }
  if (Cine.skip() || Replay.skip()) { e.preventDefault(); return; }
  if (route(e.code, true, e)) { held.add(e.code); e.preventDefault(); }
});
addEventListener('keyup', e => { if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return; held.delete(e.code); if (route(e.code, false, e)) e.preventDefault(); });
addEventListener('blur', releaseAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
function touchVis() {
  const coarse = matchMedia('(pointer:coarse)').matches || G.input === 'touch';
  const on = coarse && G.screen === 'hud' && localParts().length > 0;
  $('touch').classList.toggle('hidden', !on); document.body.classList.toggle('touchui', on);
}
/* one entry point for touch + gamepad: player index i (0 = player 1) */
function padInput(i, kind, down, ts) {
  const lp = localParts(); const p = lp[i] || (i === 0 ? null : null);
  if (!p || !G.ev) return;
  if (kind === 'tap') { if (down) G.ev.input(p, 'tap', true, ts); else if (G.ev.tapUp) G.ev.tapUp(p, ts); } else G.ev.input(p, 'act', down, ts);
}
const touchHeld = new Map(); // kind -> number of fingers down (hold mechanics with multi-touch)
function touchBtn(el, kind) {
  // pointer events: every finger / click is its own press, so fast two-finger mashing all counts
  const ptrs = new Set();
  const down = ev => {
    ev.preventDefault(); Audio2.init(); setInput('touch');
    try { el.setPointerCapture(ev.pointerId); } catch (e) { }
    ptrs.add(ev.pointerId); el.classList.remove('down'); void el.offsetWidth; el.classList.add('down');
    FX.haptic(kind === 'tap' ? 6 : 12);
    if (Cine.skip() || Replay.skip()) return;
    if (kind === 'tap') padInput(0, 'tap', true, ev.timeStamp);
    else { const n = (touchHeld.get(kind) || 0) + 1; touchHeld.set(kind, n); if (n === 1) padInput(0, 'act', true, ev.timeStamp); }
  };
  const up = ev => {
    if (!ptrs.has(ev.pointerId)) return; ptrs.delete(ev.pointerId);
    if (!ptrs.size) el.classList.remove('down');
    if (kind !== 'tap') { const n = Math.max(0, (touchHeld.get(kind) || 0) - 1); touchHeld.set(kind, n); if (n === 0) padInput(0, 'act', false, ev.timeStamp); }
    else if (!ptrs.size) padInput(0, 'tap', false, ev.timeStamp);   // TAP release (hold-to-steer events)
  };
  el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('touchstart', e => e.preventDefault(), { passive: false });   // no double-tap zoom / ghost clicks
}
touchBtn($('tTap'), 'tap'); touchBtn($('tAct'), 'act');
$('c').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') setInput('touch'); Cine.skip() || Replay.skip(); });

/* ---- gamepads: A = TAP, B or X = ACTION (pad 1 -> player 1, pad 2 -> player 2…), Start = skip / continue ---- */
const padPrev = [];
function pollPads() {
  if (!navigator.getGamepads) return;
  let pads; try { pads = navigator.getGamepads(); } catch (e) { return; }
  if (!pads) return;
  let slot = 0;
  for (let gi = 0; gi < pads.length; gi++) {
    const gp = pads[gi]; if (!gp || !gp.connected) continue;
    const i = slot++, b = gp.buttons, pr = padPrev[i] || (padPrev[i] = { a: false, act: false, st: false, any: false });
    const pressed = n => !!(b[n] && (b[n].pressed || b[n].value > 0.5));
    const a = pressed(0), act = pressed(1) || pressed(2) || pressed(5) || pressed(7), st = pressed(9) || pressed(8), any = a || act || st || pressed(3);
    const ts = performance.now();
    if (any && !pr.any) { Audio2.init(); setInput('pad'); }
    const startBtn = pressed(9);
    if (startBtn && !pr.start && Pause.inGame()) { Pause.toggle(); pr.start = startBtn; pr.a = a; pr.act = act; pr.st = st; pr.any = any; continue; }
    pr.start = startBtn;
    if (Pause.isOpen()) { pr.a = a; pr.act = act; pr.st = st; pr.any = any; continue; }
    if ((a && !pr.a) || (st && !pr.st)) {
      if (Cine.skip() || Replay.skip()) { /* skipped */ }
      else if (G.ev && a && !pr.a) padInput(i, 'tap', true, ts);
      else if (G.screen === 'results' && Net.host && G.cer && !G.cer.cine) hostContinue();
      else if (G.screen === 'menu' && st && !pr.st && i === 0) startLocal();
    }
    if (act !== pr.act && G.ev) padInput(i, 'act', act, ts);
    if (!a && pr.a && G.ev) padInput(i, 'tap', false, ts);
    pr.a = a; pr.act = act; pr.st = st; pr.any = any;
  }
}
addEventListener('gamepadconnected', e => { toast('Controller connected · A = Tap, B = Action'); setInput('pad'); });
addEventListener('gamepaddisconnected', () => { toast('Controller disconnected'); releaseAll(); });

/* ---------------- menu wiring ---------------- */
$('addP').onclick = () => { if (G.locals.length >= 4) return; const used = G.locals.map(l => l.color); G.locals.push({ name: 'Player ' + (G.locals.length + 1), color: COLORS.find(c => !used.includes(c)) }); store.set('mr_locals', G.locals); Audio2.ui(); renderMenu(); };
$('cpuN').oninput = () => { G.cpuN = +$('cpuN').value; $('cpuV').textContent = G.cpuN; store.set('mr_cpu', G.cpuN); };
chipRow($('cpuChips2'), 0, 7, $('cpuN2').value, v => { $('cpuN2').value = v; $('cpuV2').textContent = v; pushLobby(); });
$('cpuN2').oninput = () => { $('cpuV2').textContent = $('cpuN2').value; pushLobby(); };
$('startBtn').onclick = startLocal;
$('hostBtn').onclick = () => { Audio2.init(); Audio2.ui(); hostOnline(); };
$('joinBtn').onclick = () => { Audio2.init(); Audio2.ui(); joinOnline($('codeIn').value); };
$('codeIn').onkeydown = e => { if (e.key === 'Enter') joinOnline($('codeIn').value); };
$('codeIn').oninput = () => { const v = $('codeIn').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (v !== $('codeIn').value) $('codeIn').value = v; };
$('lbBtn').onclick = () => { Audio2.init(); Audio2.ui(); showBoards(); };
$('lbClose').onclick = () => { Audio2.ui('back'); show('menu'); };
$('sndBtn') && ($('sndBtn').onclick = () => { Audio2.init(); G.settings.sound = !G.settings.sound; saveSettings(); applySettings('sound'); renderMenu(); });
$('botBtn').onclick = () => { G.skipBots = !G.skipBots; store.set('mr_skipbots', G.skipBots); renderMenu(); };
$('copyBtn').onclick = () => { const v = $('lobLink').value; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast('Invite link copied!'), () => { $('lobLink').select(); document.execCommand('copy'); toast('Invite link copied!'); }); };
$('leaveBtn').onclick = () => { Audio2.ui('back'); leaveOnline(''); };
$('lobStart').onclick = () => { Audio2.init(); if (!Net.host) return; if (!pickOk()) return; Audio2.ui('go'); hostStartSession(programFor(G.pick)); };
$('resNext').onclick = hostContinue;
/* skipping only ever touches bots: friends' turns always play out */
function skipBots() { G.skipBots = true; store.set('mr_skipbots', true); $('skipBtn').classList.add('hidden'); toast('Skipping bot turns (change it in Players)'); if (G.ev && G.ev.skipNow) G.ev.skipNow(); }
$('skipBtn').onclick = skipBots;
// soft UI tick on hover for pointer devices
document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && e.target.closest && e.target.closest('.hcard,.ev,.bigopt')) { const t = e.target.closest('.hcard,.ev,.bigopt'); if (t !== G._hov) { G._hov = t; Audio2.ctx && Audio2.ui('hover'); } } });
eventCards($('events')); eventCards($('events2'), () => pushLobby());
applySettings();
renderMenu();

/* ---------------- menu decoration: joggers + orbiting camera ---------------- */
const decor = { on: true, jog: [] };
function ovalPos(s, R, o) {
  const L = TR.L, P = 4 * L + 2 * Math.PI * R; s = ((s % P) + P) % P;
  if (s < 2 * L) { o.x = -L + s; o.z = R; o.a = Math.PI / 2; }
  else if (s < 2 * L + Math.PI * R) { const f = (s - 2 * L) / R; o.x = L + R * Math.sin(f); o.z = R * Math.cos(f); o.a = Math.PI / 2 + f; }
  else if (s < 4 * L + Math.PI * R) { const d = s - 2 * L - Math.PI * R; o.x = L - d; o.z = -R; o.a = -Math.PI / 2; }
  else { const f = (s - 4 * L - Math.PI * R) / R; o.x = -L - R * Math.sin(f); o.z = -R * Math.cos(f); o.a = -Math.PI / 2 + f; }
  return o;
}
for (let i = 0; i < 4; i++) {
  const a = new Athlete({ color: COLORS[(i * 3) % COLORS.length], skin: SKINS[(i * 2 + 1) % SKINS.length], hair: HAIRS[i % HAIRS.length], hairStyle: i % 3, number: 10 + i });
  World.scene.add(a.g); decor.jog.push({ a, s: i * 9 + Math.random() * 4, v: 4.2 + Math.random() * 1.8, lane: 4 + (i % 4) });
}
function menuDecor(on) { decor.on = on; decor.jog.forEach(j => j.a.g.visible = on); if (on) World.drawScreen('MEDAL RUSH', [['19 events', '🏅'], ['Sprint · Hurdles', ''], ['Jumps · Pole Vault', ''], ['Throws · Archery', ''], ['Bowling · Kart Sprint', '']], 'Welcome to the stadium!'); }
const _o = {};
function updateDecor(dt, t) {
  decor.jog.forEach(j => {
    j.s += j.v * dt; ovalPos(j.s, TR.laneZ(j.lane), _o);
    j.a.g.position.set(_o.x, 0, _o.z); j.a.face(_o.a); j.a.run(dt, j.v, 0);
  });
  if (G.screen === 'menu' || G.screen === 'lobby' || G.screen === 'boards') {
    const a = t * 0.05;
    World.camTo(V3(Math.cos(a) * 95, 30 + Math.sin(t * 0.07) * 6, Math.sin(a) * 70), V3(0, 2, 0), 1.0, 50);
    if (Math.random() < dt * 0.03) World.mexicanWave(9);
  }
}

/* ---------------- whose turn ----------------
   Turn-based events (jumps, throws, lifting, archery, trap, vault, bowling) with 2+ human players:
   a persistent pill under the clock — gold "YOUR TURN" when it's yours (with a cue the moment it starts),
   otherwise "<name>'s turn". Display only: nothing is sent over the network. */
const TurnBar = (() => {
  const el = $('turnBar'); let key = '', mineSeq = null;
  function humans() { return G.sess ? G.sess.parts.filter(p => !p.cpu).length : 0; }
  function tick() {
    const ev = G.ev, p = ev && typeof TurnEv !== 'undefined' && ev instanceof TurnEv && !ev.dead && G.screen === 'hud' ? ev.active : null;
    if (!p || humans() < 2) { if (key) { key = ''; el.classList.add('hidden'); el.innerHTML = ''; } return; }
    const mine = ev.ctx.isLocalHuman(p), locals = G.sess.parts.filter(q => !q.cpu && ev.ctx.isLocalHuman(q)).length;
    const state = mine ? (ev.attemptDone ? 'done' : 'go') : 'wait';
    const k = p.id + '|' + ev.turnN + '|' + state;
    if (k === key) return; key = k;
    const dot = `<i style="background:${hex(p.color)}"></i>`;
    el.className = mine ? (state === 'go' ? 'mine' : 'mine done') : 'other';
    if (mine) el.innerHTML = `${dot}<b>${state === 'go' ? 'Your turn' : 'Done'}</b>${locals > 1 ? `<span>${esc(p.name)}</span>` : ''}`;
    else el.innerHTML = `${dot}<b>${esc(p.name)}</b><span>${p.cpu ? 'CPU turn' : 'is up · waiting'}</span>`;
    // the moment it becomes your turn: a clear cue (once per turn)
    const seq = p.id + '|' + ev.turnN;
    if (mine && state === 'go' && mineSeq !== seq) {
      mineSeq = seq; el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
      try { window.FX && FX.pop && FX.pop('Your turn', { kind: 'gold', sub: locals > 1 ? p.name : '', ms: 1300, size: 'big', sound: false }); } catch (e) { }
      try { Audio2.ui && Audio2.ui('toggle'); window.FX && FX.haptic && FX.haptic([20, 40, 20]); } catch (e) { }
    }
  }
  return { tick };
})();

/* ---------------- main loop ---------------- */
let last = performance.now(), stT = 0, fpsN = 0, fpsT = 0, lastFrame = performance.now();
/* a hidden tab gets no animation frames: keep online games moving (no drawing) so a
   host or player who switches apps doesn't freeze the room for everyone */
Net.every(() => {
  const now = performance.now();
  if (!Net.online || !G.ev || now - lastFrame < 300) return;
  const dt = Math.min(0.25, (now - (G.hidT || now - 100)) / 1000); G.hidT = now;
  if (Replay.active) Replay.stop(true);
  if (Cine.active) Cine.end(true);
  for (let i = 0; i < 5; i++) G.ev && G.ev.update(dt / 5);
  const d = G.ev && G.ev.packState(); if (d && Object.keys(d).length) Net.send({ t: 'st', d }, { local: false });
}, 100);
function frame(now) {
  requestAnimationFrame(frame);
  try { TurnBar.tick(); } catch (e) { }
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = World.time;
  const sdt = G.paused ? 0 : dt * G.timeScale * (window.FX ? FX.tick(dt) : 1);
  lastFrame = now;
  pollPads();
  // event may need a few sub-steps when fast-forwarding
  if (G.paused) { /* frozen */ }
  else if (Replay.active) Replay.update(dt);
  else if (G.ev) { const n = G.timeScale > 1 ? 6 : 1; for (let i = 0; i < n; i++) G.ev && G.ev.update(sdt / n); }
  Cine.update(dt); Crew.update(dt, t);
  if (G.timeScale > 1 && G.ev && G.ev.active && !G.ev.active.cpu) G.timeScale = 1;
  if (decor.on) updateDecor(dt, t);
  if (G.cer) {
    G.cer.t += dt; const P = SITES.pod;
    G.cer.top.forEach((pid, i) => { const a = G.athletes.get(pid); if (a) { a.blendTo(i === 0 || Math.sin(G.cer.t * 2 + i) > 0 ? POSES.cheer : POSES.stand, dt, 3); } });
    if (G.cer.t < 0.1 && !G.cer.cine) World.conf.burst(P.x, 6, P.z, 4);
    const ang = Math.sin(G.cer.t * 0.25) * 0.5;
    World.camTo(V3(P.x - 1.6 + Math.sin(ang) * 10, 2.0, P.z - Math.cos(ang) * 10), V3(P.x - 1.6, 1.25, P.z), 1.2, 40);
    if (G.screen === 'results' && $('resNext').classList.contains('hidden') === false && !G.cer.cine && G.cer.t > 1) $('resNext').classList.add('pulse');
    if (G.cer.t > 6 && Math.random() < dt * 0.15) { World.conf.burst(P.x, 7, P.z, 4); if (G.sess && G.sess.final && Math.random() < 0.5) fireworks(2); }
    if (G.screen !== 'results') G.cer = null;
  }
  // replicate my athletes' state ~10x per second when online
  stT += dt;
  if (Net.online && G.ev && stT > 0.1) { stT = 0; const d = G.ev.packState(); if (Object.keys(d).length) Net.send({ t: 'st', d }, { local: false }); }
  World.update(dt);
  World.render();
  if (G.ev && G.ev.afterRender) G.ev.afterRender();
  fpsN++; fpsT += dt; if (fpsT > 1) { $('fps').textContent = Math.round(fpsN / fpsT) + ' fps · ' + World_crowdCount + ' fans'; fpsN = 0; fpsT = 0; }
}
World.warm();
requestAnimationFrame(frame);

// invite link: ?room=CODE joins straight away
(() => {
  const q = new URLSearchParams(location.search); const r = q.get('room');
  if (r) { $('codeIn').value = r.toUpperCase(); setTimeout(() => joinOnline(r), 300); }
  // debug helper for automated checks: ?auto=sprint starts a solo event
  const auto = q.get('auto'); if (auto && (EVENTS[auto] || PROGRAMS[auto])) { G.pick = auto; markPick(); setTimeout(startLocal, 400); }
})();
addEventListener('beforeunload', () => { if (Net.online) leaveOnline(''); });
/* coming back from another app / a locked phone: reconnect at once and catch up */
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !Net.online) return;
  Net.wake();
  if (!Net.host && G.wasJoined) { G.lastHost = Math.max(G.lastHost, performance.now() - 5000); Net.send({ t: 'ping', name: myName(), color: myColor() }, { local: false }); Net.send({ t: 'sync?' }, { local: false }); }
});
function netBanner(t) { const e = $('netBan'); if (!e) return; e.textContent = t || ''; e.classList.toggle('hidden', !t); }
window.G = G; window.ctx = ctx;
