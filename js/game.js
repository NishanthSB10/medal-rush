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

const G = {
  screen: 'menu', locals: store.get('mr_locals', [{ name: 'Player 1', color: COLORS[0] }]), cpuN: store.get('mr_cpu', 3),
  pick: 'sprint', sess: null, ev: null, parts: [], athletes: new Map(), timeScale: 1,
  lobby: { players: [], seen: new Map() }, lastHost: 0, joined: false, skipBots: store.get('mr_skipbots', false)
};
if (!Array.isArray(G.locals) || !G.locals.length) G.locals = [{ name: 'Player 1', color: COLORS[0] }];

/* ---------------- HUD ---------------- */
const HUD = (() => {
  let bigT = 0;
  return {
    title(t) { $('evTitle').textContent = t; },
    big(t, sub, ms) { $('bigMsg').innerHTML = t || ''; $('subMsg').innerHTML = sub || ''; clearTimeout(bigT); if (ms) bigT = setTimeout(() => { $('bigMsg').innerHTML = ''; $('subMsg').innerHTML = ''; }, ms); },
    clock(s) { const c = $('clock'); if (s == null) { c.style.display = 'none'; return; } c.style.display = 'block'; if (c.textContent !== s) c.textContent = s; },
    side(rows) { $('side').innerHTML = rows.map((r, i) => `<div class="r${r.act ? ' act' : ''}"><span class="dot" style="background:${hex(r.color)}"></span>${i + 1}. ${esc(r.name)}<span class="v">${r.val}</span></div>`).join(''); },
    clear() { this.big(''); this.clock(null); $('side').innerHTML = ''; $('lanes').innerHTML = ''; $('center').textContent = ''; }
  };
})();
function toast(t, ms = 2500) { const e = $('toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => e.style.display = 'none', ms); }
function show(id) { ['menu', 'lobby', 'results', 'boards'].forEach(s => $(s).classList.toggle('hidden', s !== id)); $('hud').classList.toggle('hidden', id !== 'hud'); G.screen = id; touchVis(); }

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
  keyName(p, kind) { const k = KEYSETS[p.ks || 0]; return `<kbd>${kind === 'tap' ? k.lt : k.la}</kbd>`; },
  keysHint(p, act) { const k = KEYSETS[p.ks || 0]; return `TAP <kbd>${k.lt}</kbd>${(p.ks || 0) === 0 ? ' / <kbd>Space</kbd>' : ''}${act ? ` &nbsp; ${act} <kbd>${k.la}</kbd>` : ''}`; },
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
  setTimeout(() => Net.send({ t: 'ev', i: 0, seed: (Math.random() * 1e9) | 0 }), 150);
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
function endEvent() { Cine.end(false); Replay.stop(false); TV.clear(); if (G.ev) { G.ev.dispose(); G.ev = null; } $('skipBtn').classList.add('hidden'); G.timeScale = 1; }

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
  const extra = key === 'sprint' || key === 'hurdles' ? 'Reaction' : key === 'lifting' ? 'Misses' : 'Attempts';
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
      on: () => { TV.lower(pFlag(s), s.name, names[i] + ' MEDAL · ' + pCode(s)); if (i === 0) { World.conf.burst(P.x, 6, P.z, 4); World.whiteFlash(0.3); } } }); });
  G.cer.cine = true;
  Cine.play(shots, () => { G.cer && (G.cer.cine = false); TV.hideLower(); });
}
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
  clearInterval(G.tvCycle); show('results'); tvTally(true); ceremony(st.slice(0, 3).map(s => s.id)); World.mexicanWave(12);
}
function hostContinue() {
  if (!Net.host || !G.sess) return;
  const last = G.sess.idx >= G.sess.program.length - 1;
  if (!last) Net.send({ t: 'ev', i: G.sess.idx + 1, seed: (Math.random() * 1e9) | 0 });
  else if (G.sess.program.length > 1 && !G.sess.final) Net.send({ t: 'final' });
  else Net.send({ t: 'menu' });
}
function backToMenu() {
  G.stage = 'menu'; G.crit = null;
  endEvent(); clearInterval(G.tvCycle); G.sess = null; G.cer = null; World.conf.stop();
  G.athletes.forEach(a => a.dispose(World.scene)); G.athletes.clear();
  menuDecor(true);
  if (Net.online) { show('lobby'); renderLobby(); } else { show('menu'); renderMenu(); }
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
    case 'ping': if (Net.host && Net.online) { G.lobby.seen.set(m.f, performance.now()); if (!G.lobby.players.find(p => p.id === m.f) && m.name) lobbyHello(m); } return;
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
function myName() { return (G.locals[0] && G.locals[0].name) || 'Player'; }
function myColor() { return (G.locals[0] && G.locals[0].color) || COLORS[0]; }
async function hostOnline() {
  $('netErr').textContent = 'Opening a room…';
  try { await Net.hostRoom(); } catch (e) { $('netErr').textContent = e.message; Net.leave(); return; }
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
  $('netErr').textContent = 'Joining room ' + code + '…';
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
  G.lobby.players = m.players || []; G.lobby.pick = m.pick; G.lobby.cust = m.cust; G.lobby.cpu = m.cpu; G.lobby.busy = m.busy;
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
  show('menu'); renderMenu(); if (msg) $('netErr').textContent = msg;
}
function renderLobby() {
  $('lobCode').textContent = Net.code;
  $('lobLink').value = location.origin + location.pathname + '?room=' + Net.code;
  $('lobNet').textContent = Net.brokersUp ? `Relay connected (${Net.brokersUp}/3 servers) - friends on any network can join.` : 'Connecting to the relay…';
  $('lobList').innerHTML = G.lobby.players.map(p => `<div class="lp"><span class="dot" style="background:${hex(p.color)}"></span>${esc(p.name)}${p.id === (G.lobby.hostId) ? ' <span class="muted">(host)</span>' : ''}${p.id === Net.myId ? ' <span class="muted">(you)</span>' : ''}</div>`).join('') || '<div class="muted">Connecting…</div>';
  $('lobHost').classList.toggle('hidden', !Net.host); $('lobCpu').classList.toggle('hidden', !Net.host); document.querySelector('.room').classList.toggle('solo', !Net.host); $('lobStart').classList.toggle('hidden', !Net.host);
  $('lobWait').classList.toggle('hidden', Net.host);
  if (!Net.host) $('lobWait').textContent = G.lobby.busy ? 'A game is in progress - you will join the next one.' : `Waiting for the host to start… (${G.lobby.pick === 'custom' ? 'Custom: ' + (G.lobby.cust || []).filter(k => EVENTS[k]).map(k => EVENTS[k].name).join(', ') : G.lobby.pick ? (PROGRAMS[G.lobby.pick] ? PROGRAMS[G.lobby.pick].name : (EVENTS[G.lobby.pick] || {}).name || '') : ''})`;
}
Net.onStatus = () => { if (G.screen === 'lobby') renderLobby(); };

/* ---------------- menu ---------------- */
/* event picker (menu + lobby): programmes, a custom programme you tick together yourself, or one event */
G.custom = (store.get('mr_custom', []) || []).filter(k => EVENTS[k]);
const pickers = [];
function eventCards(el, onPick) {
  el.innerHTML = '<div class="pks">Programmes</div>' +
    Object.keys(PROGRAMS).map(k => `<div class="ev full" data-k="${k}"><div class="i">${PROGRAMS[k].icon}</div><div><div class="n">${PROGRAMS[k].name}</div><div class="d">${PROGRAMS[k].desc}</div></div></div>`).join('') +
    `<div class="ev full cust" data-k="custom"><div class="i">🛠️</div><div class="cb"><div class="n">Custom - pick your own events <span class="cn"></span></div><div class="d cd"></div></div><div class="cbtn"><button class="ghost sm" data-a="all">All</button><button class="ghost sm" data-a="clear">Clear</button></div></div>` +
    '<div class="pks">Single events <span class="ph"></span></div>' +
    Object.keys(EVENTS).map(k => `<div class="ev" data-k="${k}"><span class="ord"></span><div class="i">${EVENTS[k].icon}</div><div class="n">${EVENTS[k].name}</div><div class="d">${EVENTS[k].desc}</div></div>`).join('');
  el.querySelectorAll('.ev').forEach(d => d.onclick = () => {
    const k = d.dataset.k;
    if (G.pick === 'custom' && EVENTS[k]) { const i = G.custom.indexOf(k); if (i >= 0) G.custom.splice(i, 1); else G.custom.push(k); store.set('mr_custom', G.custom); }
    else G.pick = k;
    markPick(); onPick && onPick();
  });
  el.querySelectorAll('.cbtn button').forEach(b => b.onclick = e => {
    e.stopPropagation(); G.pick = 'custom';
    G.custom = b.dataset.a === 'all' ? Object.keys(EVENTS) : []; store.set('mr_custom', G.custom);
    markPick(); onPick && onPick();
  });
  pickers.push(el); markPick();
}
function markPick() {
  const cust = G.pick === 'custom';
  document.querySelectorAll('.ev').forEach(d => {
    const k = d.dataset.k, i = cust ? G.custom.indexOf(k) : -1;
    d.classList.toggle('sel', k === G.pick || i >= 0);
    const o = d.querySelector('.ord'); if (o) o.textContent = i >= 0 ? i + 1 : '';
  });
  document.querySelectorAll('.cust .cn').forEach(e => e.textContent = G.custom.length ? `(${G.custom.length})` : '');
  document.querySelectorAll('.cust .cd').forEach(e => e.textContent = G.custom.length ? G.custom.map(k => EVENTS[k].name).join(' → ') : 'Choose this, then tap events below in the order you want to play them.');
  document.querySelectorAll('.pks .ph').forEach(e => e.textContent = cust ? '- tap to add or remove from your custom programme' : '');
}
function pickOk() { if (G.pick === 'custom' && !programFor('custom').length) { toast('Tap the events you want in your custom programme first'); return false; } return true; }
function renderMenu() {
  const pl = $('plist');
  pl.innerHTML = G.locals.map((l, i) => `<div class="prow"><span class="sw" data-i="${i}" style="background:${hex(l.color)}" title="Change colour"></span><input type="text" maxlength="16" value="${esc(l.name)}" data-i="${i}"><span class="keys">TAP <kbd>${KEYSETS[i].lt}</kbd> ACTION <kbd>${KEYSETS[i].la}</kbd></span>${i ? `<button class="x" data-i="${i}">✕</button>` : ''}</div>`).join('');
  pl.querySelectorAll('input').forEach(inp => inp.oninput = () => { G.locals[+inp.dataset.i].name = inp.value; store.set('mr_locals', G.locals); });
  pl.querySelectorAll('.sw').forEach(sw => sw.onclick = () => { const l = G.locals[+sw.dataset.i]; l.color = COLORS[(COLORS.indexOf(l.color) + 1) % COLORS.length]; store.set('mr_locals', G.locals); renderMenu(); });
  pl.querySelectorAll('.x').forEach(b => b.onclick = () => { G.locals.splice(+b.dataset.i, 1); store.set('mr_locals', G.locals); renderMenu(); });
  $('addP').disabled = G.locals.length >= 4;
  $('cpuN').value = G.cpuN; $('cpuV').textContent = G.cpuN;
  $('sndBtn').textContent = 'Sound: ' + (Audio2.muted ? 'off' : 'on');
  $('botBtn').textContent = 'Bot turns: ' + (G.skipBots ? 'skip' : 'watch');
}
function startLocal() {
  Audio2.init();
  Net.startLocal(); G.lobby = { players: [], seen: new Map(), hostId: Net.myId };
  if (!pickOk()) return;
  const program = programFor(G.pick);
  hostStartSession(program);
}

/* ---------------- leaderboards ---------------- */
function showBoards(key) {
  key = key || 'sprint';
  $('lbTabs').innerHTML = Object.keys(EVENTS).map(k => `<button data-k="${k}" class="${k === key ? 'on' : ''}">${EVENTS[k].icon} ${EVENTS[k].name}</button>`).join('');
  $('lbTabs').querySelectorAll('button').forEach(b => b.onclick = () => showBoards(b.dataset.k));
  const list = (store.get('mr_lb_v1', {})[key]) || [];
  $('lbTable').innerHTML = '<tr><th>#</th><th>Athlete</th><th>Date</th><th style="text-align:right">Mark</th></tr>' + (list.length ? list.map((e, i) => `<tr><td>${i < 3 ? `<span class="md m${i + 1}">${i + 1}</span>` : i + 1}</td><td>${esc(e.n)}</td><td class="muted">${e.d}</td><td class="v">${EVENTS[key].fmt(e.v)}</td></tr>`).join('') : '<tr><td colspan="4" class="muted">No marks yet - go set one!</td></tr>');
  show('boards');
}

/* ---------------- input ---------------- */
function localParts() { return G.parts.filter(p => p.owner === Net.myId && !p.cpu); }
function route(code, down, e) {
  if (!G.ev) return false;
  let hit = false;
  localParts().forEach(p => {
    const k = KEYSETS[p.ks || 0];
    const ts = e && e.timeStamp;
    if (code === k.tap || (code === 'Space' && (p.ks || 0) === 0)) { if (down) G.ev.input(p, 'tap', true, ts); hit = true; }
    else if (code === k.act) { G.ev.input(p, 'act', down, ts); hit = true; }
  });
  return hit;
}
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  Audio2.init();
  if (e.code === 'Escape' && G.ev && !$('skipBtn').classList.contains('hidden')) { skipBots(); return; }
  if (e.code === 'Enter' && G.screen === 'results' && Net.host) { hostContinue(); return; }
  if (e.repeat) { if (G.ev && /Key|Arrow|Space/.test(e.code)) e.preventDefault(); return; }
  if (Cine.skip() || Replay.skip()) { e.preventDefault(); return; }
  if (route(e.code, true, e)) e.preventDefault();
});
addEventListener('keyup', e => { if (e.target && e.target.tagName === 'INPUT') return; if (route(e.code, false, e)) e.preventDefault(); });
function touchVis() { const coarse = matchMedia('(pointer:coarse)').matches; $('touch').classList.toggle('hidden', !(coarse && G.screen === 'hud' && localParts().length)); }
function touchBtn(el, kind) {
  // pointer events: every finger / click is its own press, so fast two-finger mashing all counts
  const go = down => ev => { ev.preventDefault(); Audio2.init(); if (down) try { el.setPointerCapture(ev.pointerId); } catch (e) { } if (down && (Cine.skip() || Replay.skip())) return; const p = localParts()[0]; if (p && G.ev) { if (kind === 'tap') { if (down) G.ev.input(p, 'tap', true, ev.timeStamp); } else G.ev.input(p, 'act', down, ev.timeStamp); } };
  el.addEventListener('pointerdown', go(true)); el.addEventListener('pointerup', go(false)); el.addEventListener('pointercancel', go(false));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
touchBtn($('tTap'), 'tap'); touchBtn($('tAct'), 'act');
$('c').addEventListener('pointerdown', () => { Cine.skip() || Replay.skip(); });

/* ---------------- menu wiring ---------------- */
$('addP').onclick = () => { if (G.locals.length >= 4) return; const used = G.locals.map(l => l.color); G.locals.push({ name: 'Player ' + (G.locals.length + 1), color: COLORS.find(c => !used.includes(c)) }); store.set('mr_locals', G.locals); renderMenu(); };
$('cpuN').oninput = () => { G.cpuN = +$('cpuN').value; $('cpuV').textContent = G.cpuN; store.set('mr_cpu', G.cpuN); };
$('cpuN2').oninput = () => { $('cpuV2').textContent = $('cpuN2').value; pushLobby(); };
$('startBtn').onclick = startLocal;
$('hostBtn').onclick = () => { Audio2.init(); hostOnline(); };
$('joinBtn').onclick = () => { Audio2.init(); joinOnline($('codeIn').value); };
$('codeIn').onkeydown = e => { if (e.key === 'Enter') joinOnline($('codeIn').value); };
$('lbBtn').onclick = () => showBoards();
$('lbClose').onclick = () => { show('menu'); };
$('sndBtn').onclick = () => { Audio2.init(); Audio2.toggle(); renderMenu(); };
$('botBtn').onclick = () => { G.skipBots = !G.skipBots; store.set('mr_skipbots', G.skipBots); renderMenu(); };
$('copyBtn').onclick = () => { const v = $('lobLink').value; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast('Invite link copied!'), () => { $('lobLink').select(); document.execCommand('copy'); toast('Invite link copied!'); }); };
$('leaveBtn').onclick = () => leaveOnline('');
$('lobStart').onclick = () => { Audio2.init(); if (!Net.host) return; if (!pickOk()) return; hostStartSession(programFor(G.pick)); };
$('resNext').onclick = hostContinue;
/* skipping only ever touches bots: friends' turns always play out */
function skipBots() { G.skipBots = true; store.set('mr_skipbots', true); $('skipBtn').classList.add('hidden'); toast('Skipping bot turns (change it on the menu)'); if (G.ev && G.ev.skipNow) G.ev.skipNow(); }
$('skipBtn').onclick = skipBots;
eventCards($('events')); eventCards($('events2'), () => pushLobby());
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
function menuDecor(on) { decor.on = on; decor.jog.forEach(j => j.a.g.visible = on); if (on) World.drawScreen('MEDAL RUSH', [['12 events', '🏅'], ['Sprint · Hurdles', ''], ['Jumps · Pole Vault', ''], ['Throws · Hammer', ''], ['Lifting · Archery', '']], 'Welcome to the stadium!'); }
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
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = World.time;
  const sdt = dt * G.timeScale;
  lastFrame = now;
  // event may need a few sub-steps when fast-forwarding
  if (Replay.active) Replay.update(dt);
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
    if (G.cer.t > 6 && Math.random() < dt * 0.15) World.conf.burst(P.x, 7, P.z, 4);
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
