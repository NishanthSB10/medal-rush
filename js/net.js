'use strict';
/* ============================================================
   NET: private rooms relayed through free public MQTT brokers over
   secure WebSockets. No server of our own. Every peer connects to all
   brokers it can reach and publishes on each; the host re-publishes
   guest traffic so peers on different brokers still see each other.
   Messages carry (from, seq) so duplicates are dropped.
   In local play the same API loops messages back in-process.
   ============================================================ */
const Net = (() => {
  const BROKERS = [
    { u: 'wss://broker.hivemq.com:8884/mqtt' },
    { u: 'wss://broker.emqx.io:8084/mqtt' },
    { u: 'wss://public.cloud.shiftr.io:443/mqtt', o: { username: 'public', password: 'public' } }
  ];
  const PFX = 'medalrush-v1/';
  const N = {
    online: false, host: true, code: '', myId: 'L' + Math.random().toString(36).slice(2, 8),
    clients: [], up: 0, onMsg: null, onStatus: null, seq: 1, seen: new Map(), stateSeq: new Map()
  };
  function loadMqtt() {
    if (window.mqtt) return Promise.resolve();
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the relay library (check the internet connection).')); document.head.appendChild(s); });
  }
  function genCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += A[(Math.random() * A.length) | 0]; return s; }
  function topic() { return PFX + N.code; }
  function status() { N.onStatus && N.onStatus(N.up, N.clients.length); }

  function deliver(m, srcClient) {
    if (!m || typeof m !== 'object' || !m.f || m.f === N.myId) return;
    // de-duplicate
    if (m.t === 'st') { const last = N.stateSeq.get(m.f) || 0; if (m._s <= last) return; N.stateSeq.set(m.f, m._s); }
    else {
      let s = N.seen.get(m.f); if (!s) { s = new Set(); N.seen.set(m.f, s); }
      if (s.has(m._s)) return; s.add(m._s); if (s.size > 600) { const arr = [...s].slice(-300); N.seen.set(m.f, new Set(arr)); }
    }
    // the host relays guest traffic to the other brokers it is connected to
    if (N.host && N.online && m.f !== N.myId) {
      const raw = JSON.stringify(m);
      N.clients.forEach(c => { if (c !== srcClient && c.connected) try { c.publish(topic(), raw, { qos: m.t === 'st' ? 0 : 1 }); } catch (e) { } });
    }
    N.onMsg && N.onMsg(m);
  }
  function connectAll() {
    return loadMqtt().then(() => {
      N.clients = [];
      BROKERS.forEach(b => {
        let c;
        try { c = mqtt.connect(b.u, Object.assign({ connectTimeout: 10000, reconnectPeriod: 2000, clean: true, keepalive: 30, resubscribe: true }, b.o || {})); } catch (e) { return; }
        c._up = false;
        c.on('connect', () => { c.subscribe(topic(), { qos: 1 }); if (!c._up) { c._up = true; N.up++; status(); } });
        c.on('close', () => { if (c._up) { c._up = false; N.up--; status(); } });
        c.on('error', () => { });
        c.on('message', (t, buf) => { let m = null; try { m = JSON.parse(buf.toString()); } catch (e) { } deliver(m, c); });
        N.clients.push(c);
      });
      status();
    });
  }
  /* timers that keep ticking in a hidden tab (browsers throttle page timers to
     once a minute after a while, which used to drop players who switched apps) */
  function every(fn, ms) {
    try {
      const w = new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${ms | 0});`], { type: 'text/javascript' })));
      w.onmessage = () => fn(); return { stop: () => w.terminate() };
    } catch (e) { const id = setInterval(fn, ms); return { stop: () => clearInterval(id) }; }
  }
  /* reconnect any relay that dropped while the page was asleep */
  function wake() { N.clients.forEach(c => { if (!c.connected && !c.reconnecting) try { c.reconnect(); } catch (e) { } }); }
  return {
    every, wake,
    get online() { return N.online; }, get host() { return N.host; }, get code() { return N.code; }, get myId() { return N.myId; },
    get brokersUp() { return N.up; },
    set onMsg(f) { N.onMsg = f; }, get onMsg() { return N.onMsg; }, set onStatus(f) { N.onStatus = f; },
    genCode,
    startLocal() { this.leave(); N.online = false; N.host = true; },
    async hostRoom() { this.leave(); N.online = true; N.host = true; N.code = genCode(); await connectAll(); return N.code; },
    async joinRoom(code) { this.leave(); N.online = true; N.host = false; N.code = code.toUpperCase(); await connectAll(); return N.code; },
    leave() {
      N.clients.forEach(c => { try { c.end(true); } catch (e) { } });
      N.clients = []; N.up = 0; N.online = false; N.host = true; N.code = ''; N.seen.clear(); N.stateSeq.clear();
    },
    /* send: loops back locally (unless local:false) and publishes when online */
    send(m, opts) {
      m.f = N.myId; m._s = N.seq++;
      if (!opts || opts.local !== false) { const copy = JSON.parse(JSON.stringify(m)); setTimeout(() => N.onMsg && N.onMsg(copy), 0); }
      if (N.online) { const raw = JSON.stringify(m); N.clients.forEach(c => { if (c.connected) try { c.publish(topic(), raw, { qos: m.t === 'st' ? 0 : 1 }); } catch (e) { } }); }
    }
  };
})();
window.Net = Net;   // const globals are not window properties: expose for defensive 'window.Net' checks
