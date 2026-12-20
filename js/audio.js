'use strict';
/* ============================================================
   AUDIO: synthesized crowd, starting gun, cheers, clanks, voice,
   UI ticks, timing chimes. Everything is procedural (no files).
   Mix: master -> [sfx bus, crowd/ambience bus ("music")], each with
   its own volume (0..1) stored by game.js settings.
   ============================================================ */
window.Audio2 = (() => {
  let ctx = null, master, sfx, amb, comp, crowdG, crowdF, crowdG2, muted = false;
  const vol = { master: 0.85, sfx: 0.9, music: 0.7 };
  function noiseBuf(sec, pink) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; } else d[i] = w; }
    return b;
  }
  let nb, pb, cb;
  function applyVol() {
    if (!ctx) return;
    const t = ctx.currentTime;
    master.gain.setTargetAtTime(muted ? 0 : vol.master, t, 0.03);
    sfx.gain.setTargetAtTime(vol.sfx, t, 0.03);
    amb.gain.setTargetAtTime(vol.music, t, 0.03);
  }
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch (e) { return; }
    // gentle bus compressor keeps cheers + gun from clipping
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = muted ? 0 : vol.master; master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = vol.sfx; sfx.connect(master);
    amb = ctx.createGain(); amb.gain.value = vol.music; amb.connect(master);
    nb = noiseBuf(1.5, false); pb = noiseBuf(4, true); cb = clapBuf(3);
    // crowd bed: a murmur of many synthetic voices (pitched, vowel-shaped — no noise, so no hiss).
    // Rendered once, off the main thread, then looped. A second, higher "roar" layer rises with excitement.
    crowdF = ctx.createBiquadFilter(); crowdF.type = 'lowpass'; crowdF.frequency.value = 1800; crowdF.Q.value = 0.4;
    crowdG = ctx.createGain(); crowdG.gain.value = 0.0; crowdF.connect(crowdG); crowdG.connect(amb);
    crowdG2 = ctx.createGain(); crowdG2.gain.value = 0.0; crowdG2.connect(crowdF);
    const loopIt = (buf, bus) => { if (!buf) return; const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(bus); s.start(0, Math.random() * buf.duration); };
    renderBabble(14, 5.2, 1, 0.55).then(b => loopIt(b, crowdF)).catch(() => { });
    renderBabble(22, 6.1, 1.4, 0.15).then(b => loopIt(b, crowdG2)).catch(() => { });
  }
  /* Offline-rendered crowd babble: n voices, each a band-limited glottal tone through two formant
     filters that hop between vowels syllable by syllable, with pauses; a short room tail blurs the
     talkers into a crowd. `lift` raises pitch/effort (cheering); `gap` is the share of silence. */
  const VOW = [[730, 1090], [530, 1840], [400, 2000], [570, 840], [440, 1020], [660, 1700], [300, 870]];
  let glot = null;
  function renderBabble(n, sec, lift, gap) {
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) return Promise.resolve(null);
    const tail = 1, sr = 22050; let oc;
    try { oc = new OAC(1, Math.ceil((sec + tail) * sr), sr); } catch (e) { try { oc = new OAC(1, Math.ceil((sec + tail) * 44100), 44100); } catch (e2) { return Promise.resolve(null); } }
    // glottal source: first 14 harmonics falling ~12 dB/oct — voiced, warm, nothing up in the hiss band
    const re = new Float32Array(15), im = new Float32Array(15); for (let h = 1; h < 15; h++) im[h] = 1 / (h * h * 0.6 + 0.4);
    const wave = oc.createPeriodicWave(re, im);
    // short room tail (decaying, low-passed) — smears syllables into a crowd
    const irLen = Math.floor(oc.sampleRate * 0.5), ir = oc.createBuffer(1, irLen, oc.sampleRate), irD = ir.getChannelData(0); let lp = 0;
    for (let i = 0; i < irLen; i++) { lp += ((Math.random() * 2 - 1) - lp) * 0.25; irD[i] = lp * Math.exp(-i / (irLen * 0.22)); }
    irD[0] = 1;
    const conv = oc.createConvolver(); conv.normalize = true; conv.buffer = ir;
    const out = oc.createGain(); out.gain.value = 1.6 / Math.sqrt(n); out.connect(conv); conv.connect(oc.destination);
    for (let v = 0; v < n; v++) {
      const female = Math.random() < 0.45, f0 = (female ? 185 + Math.random() * 60 : 100 + Math.random() * 40) * lift;
      const o = oc.createOscillator(); o.setPeriodicWave(wave);
      const g = oc.createGain(); g.gain.value = 0;
      const fa = oc.createBiquadFilter(); fa.type = 'bandpass'; fa.Q.value = 4;
      const fb = oc.createBiquadFilter(); fb.type = 'bandpass'; fb.Q.value = 6;
      const fbG = oc.createGain(); fbG.gain.value = 0.55;
      o.connect(fa); o.connect(fb); fa.connect(g); fb.connect(fbG); fbG.connect(g);
      const pan = 0.5 + Math.random() * 0.8; const vg = oc.createGain(); vg.gain.value = pan; g.connect(vg); vg.connect(out);
      let t = Math.random() * 0.6;
      o.frequency.setValueAtTime(f0, 0); fa.frequency.setValueAtTime(VOW[0][0], 0); fb.frequency.setValueAtTime(VOW[0][1], 0);
      while (t < sec + tail) {
        const syl = (0.12 + Math.random() * 0.16) * (lift > 1.2 ? 1.6 : 1), [F1, F2] = VOW[Math.floor(Math.random() * VOW.length)];
        const amp = 0.5 + Math.random() * 0.5, pf = f0 * (0.9 + Math.random() * 0.25) * (lift > 1.2 ? 1 + Math.random() * 0.25 : 1);
        o.frequency.linearRampToValueAtTime(pf, t + syl * 0.3);
        fa.frequency.setTargetAtTime(F1, t, 0.035); fb.frequency.setTargetAtTime(F2, t, 0.035);   // glide (coarticulation), never jump
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + syl * 0.3); g.gain.linearRampToValueAtTime(amp * 0.7, t + syl * 0.75); g.gain.linearRampToValueAtTime(0, t + syl);
        t += syl + (Math.random() < gap ? 0.15 + Math.random() * 0.5 : 0.01 + Math.random() * 0.05);
      }
      o.start(0); o.stop(sec + tail);
    }
    const done = buf => {
      // fold the tail back onto the start so the loop is seamless
      const L = Math.floor(sec * buf.sampleRate), d = buf.getChannelData(0), res = ctx.createBuffer(1, L, buf.sampleRate), r = res.getChannelData(0);
      let pk = 0; for (let i = 0; i < L; i++) { r[i] = d[i] + (i < d.length - L ? d[L + i] : 0); pk = Math.max(pk, Math.abs(r[i])); }
      const k = pk > 0 ? 0.9 / pk : 1; for (let i = 0; i < L; i++) r[i] *= k;
      return res;
    };
    return new Promise((ok, no) => {
      oc.oncomplete = e => { try { ok(done(e.renderedBuffer)); } catch (er) { no(er); } };
      try { const p = oc.startRendering(); if (p && p.then) p.then(b => { oc.oncomplete = null; ok(done(b)); }, no); } catch (e) { no(e); }
    });
  }
  /* sparse claps (short decaying clicks) — applause texture instead of continuous hiss */
  function clapBuf(sec) {
    const sr = ctx.sampleRate, b = ctx.createBuffer(1, sr * sec, sr), d = b.getChannelData(0);
    // each clap: a tiny burst exciting a hand-cavity resonance (0.8-1.6 kHz) — a "pap", not a hiss
    const n = Math.floor(sec * 70);
    for (let k = 0; k < n; k++) {
      const at = Math.floor(Math.random() * (d.length - 900)), a = 0.3 + Math.random() * 0.7, f = 800 + Math.random() * 800;
      const w = 2 * Math.PI * f / sr, rr = 0.985, c1 = 2 * rr * Math.cos(w), c2 = -rr * rr; let y1 = 0, y2 = 0;
      for (let i = 0; i < 880; i++) { const x = i < 40 ? (Math.random() * 2 - 1) * (1 - i / 40) : 0, y = x + c1 * y1 + c2 * y2; y2 = y1; y1 = y; d[at + i] += y * a * 0.08; }
    }
    let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < d.length; i++) d[i] *= 0.6 / (pk || 1);
    return b;
  }
  /* a crowd of synthetic voices singing a vowel (formants), gliding in pitch — cheers, oohs, awws */
  const VOWEL = { ah: [750, 1150], eh: [560, 1750], oo: [330, 870], uh: [620, 1180] };
  function voices(dur, vowel, gain, glide = 1, at = 0, n = 9, bus) {
    if (!ctx) return;
    const t = ctx.currentTime + at, [f1, f2] = VOWEL[vowel] || VOWEL.ah;
    const out = ctx.createGain(); out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.35, dur * 0.3));
    out.gain.setTargetAtTime(0.0001, t + dur * 0.55, dur * 0.18);
    const a = ctx.createBiquadFilter(); a.type = 'bandpass'; a.frequency.value = f1; a.Q.value = 5;
    const b = ctx.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f2; b.Q.value = 7;
    const mix = ctx.createGain(); mix.gain.value = 1;
    a.connect(out); b.connect(out); out.connect(bus || sfx);
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      const f = (i % 2 ? 150 : 230) * (0.85 + Math.random() * 0.5), st = t + Math.random() * 0.12;
      o.frequency.setValueAtTime(f, st); o.frequency.exponentialRampToValueAtTime(f * glide, st + dur);
      const vib = ctx.createOscillator(); vib.frequency.value = 4.5 + Math.random() * 2.5;
      const vd = ctx.createGain(); vd.gain.value = f * 0.025; vib.connect(vd); vd.connect(o.frequency);
      const g = ctx.createGain(); g.gain.value = 0.11 / Math.sqrt(n);
      o.connect(g); g.connect(a); g.connect(b);
      o.start(st); vib.start(st); o.stop(t + dur + 0.6); vib.stop(t + dur + 0.6);
    }
  }
  /* applause burst */
  function applause(dur, gain, at = 0, bus) {
    if (!ctx) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = cb; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2600; f.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain * 0.7, t + 0.25); g.gain.setTargetAtTime(0.0001, t + dur * 0.6, dur * 0.2);
    s.connect(f); f.connect(g); g.connect(bus || sfx); s.start(t, Math.random() * 2); s.stop(t + dur + 1);
  }
  let swellT = 0;
  function crowdLevel(ex, wave) {
    if (!ctx) return;
    const t = ctx.currentTime, sw = Math.max(0, swellT - t) > 0 ? 0.25 : 0;
    crowdG.gain.setTargetAtTime(0.035 + ex * 0.1 + wave * 0.05 + sw * 0.15, t, 0.3);
    crowdF.frequency.setTargetAtTime(1500 + ex * 1100, t, 0.3);
    crowdG2.gain.setTargetAtTime(Math.min(1, Math.max(0, ex - 0.3) * 1.2 + wave * 0.5 + sw * 1.5), t, 0.25);
  }
  function burst(dur, freq, q, gain, type = 'lowpass', at = 0, bus, sweep) {
    if (!ctx) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = nb; s.loop = dur > 1.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || sfx); s.start(t); s.stop(t + dur + 0.05);
  }
  /* swelling noise (attack then decay) — for whooshes and crowd roars */
  function swell(dur, freq, q, gain, type, at = 0, bus, sweep) {
    if (!ctx) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = pb; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (sweep) f.frequency.exponentialRampToValueAtTime(freq * sweep, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || sfx); s.start(t, Math.random() * 3); s.stop(t + dur + 0.05);
  }
  function tone(freq, dur, type = 'sine', gain = 0.2, at = 0, slide = 0, bus) {
    if (!ctx) return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || sfx); o.start(t); o.stop(t + dur + 0.05);
  }
  /* bell: a few inharmonic partials — the "perfect" chime */
  function bell(f, gain = 0.12, at = 0, dur = 0.9) { tone(f, dur, 'sine', gain, at); tone(f * 2.01, dur * 0.6, 'sine', gain * 0.45, at); tone(f * 3.98, dur * 0.35, 'sine', gain * 0.2, at); }
  let lastTap = 0;
  const A = {
    init, crowdLevel, _renderBabble: (n, sec, lift, gap) => renderBabble(n, sec, lift, gap),
    get ctx() { return ctx; },
    gun() { burst(0.08, 5000, 0.3, 1.4, 'highpass'); burst(0.5, 3000, 0.4, 1.1); burst(1.4, 400, 0.6, 0.6); tone(90, 0.25, 'sine', 0.7, 0, 0.5); burst(1.6, 900, 0.8, 0.12, 'bandpass', 0.12); },
    tap() { const t = ctx ? ctx.currentTime : 0; if (t - lastTap < 0.02) return; lastTap = t; tone(1500 + Math.random() * 120, 0.03, 'square', 0.03); },
    beep(hi) { tone(hi ? 1320 : 880, 0.14, 'sine', 0.2); tone(hi ? 2640 : 1760, 0.08, 'sine', 0.04); },
    cheer(n = 1) { voices(1.6 + n, Math.random() < 0.5 ? 'ah' : 'eh', 0.32 * Math.min(1.4, n), 1.12, 0, 10, amb); applause(2.2 + n, 0.5 * Math.min(1.4, n), 0.15, amb); swellT = (ctx ? ctx.currentTime : 0) + 1.5 * n; },
    /* rising crowd roar, e.g. building up to a big attempt */
    swell(sec = 2, g = 0.3) { voices(sec, 'oo', g * 0.6, 1.3, 0, 8, amb); applause(sec, g * 0.8, sec * 0.3, amb); swellT = (ctx ? ctx.currentTime : 0) + sec; },
    ooh() { voices(1.1, 'oo', 0.28, 0.8, 0, 9, amb); },
    aww() { voices(1.4, 'uh', 0.28, 0.7, 0, 9, amb); },
    applause(sec = 2.5, g = 0.45) { applause(sec, g, 0, amb); },
    /* engine voice for vehicles: returns {set(speed01, load01), stop()} */
    engine() {
      if (!ctx) return { set() { }, stop() { } };
      // band-limited "firing" wave (10 harmonics, odd ones stronger) + a sine sub an octave down
      const re = new Float32Array(11), im = new Float32Array(11); for (let h = 1; h < 11; h++) im[h] = (h % 2 ? 1 : 0.45) / Math.pow(h, 1.3);
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), g2 = ctx.createGain();
      o1.setPeriodicWave(ctx.createPeriodicWave(re, im)); o2.type = 'sine';
      lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 0.7; g2.gain.value = 0.6;
      g.gain.value = 0.0001; o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(sfx); o1.start(); o2.start();
      let dead = false;
      return {
        set(sp, load = 0.5) { if (dead) return; const t = ctx.currentTime, f = 48 + sp * 150; o1.frequency.setTargetAtTime(f, t, 0.12); o2.frequency.setTargetAtTime(f / 2, t, 0.12); lp.frequency.setTargetAtTime(380 + sp * 700 + load * 350, t, 0.15); g.gain.setTargetAtTime(0.05 + load * 0.06, t, 0.12); },
        stop() { if (dead) return; dead = true; const t = ctx.currentTime; g.gain.setTargetAtTime(0.0001, t, 0.1); o1.stop(t + 0.5); o2.stop(t + 0.5); }
      };
    },
    thud() { tone(70, 0.3, 'sine', 0.5, 0, 0.6); burst(0.25, 300, 0.7, 0.4); },
    impact(k = 1) { tone(55, 0.35, 'sine', 0.6 * k, 0, 0.5); burst(0.18, 600, 0.7, 0.45 * k); burst(0.05, 3500, 0.5, 0.15 * k, 'highpass'); },
    clank() { tone(220, 0.6, 'triangle', 0.25, 0, 0.98); tone(447, 0.4, 'triangle', 0.12); burst(0.3, 2500, 1, 0.3, 'highpass'); tone(60, 0.4, 'sine', 0.5, 0, 0.6); },
    whoosh(k = 1) { swell(0.45 * k, 500, 1.6, 0.4, 'bandpass', 0, sfx, 4); },
    sand() { burst(0.5, 900, 0.5, 0.45); burst(0.3, 2500, 0.6, 0.12, 'highpass', 0.03); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => { tone(f, 0.5, 'triangle', 0.16, i * 0.16); tone(f * 2, 0.3, 'sine', 0.03, i * 0.16); }); tone(1047, 1.2, 'triangle', 0.14, 0.7); tone(784, 1.2, 'triangle', 0.1, 0.7); tone(523, 1.4, 'triangle', 0.08, 0.7); },
    fail() { tone(300, 0.35, 'square', 0.07, 0, 0.6); tone(200, 0.5, 'square', 0.07, 0.3, 0.6); },
    hurdle() { tone(160, 0.2, 'triangle', 0.3, 0, 0.7); burst(0.2, 1800, 1, 0.3, 'bandpass'); },
    /* UI */
    ui(kind) {
      if (kind === 'hover') tone(2200, 0.025, 'sine', 0.025);
      else if (kind === 'back') { tone(660, 0.06, 'triangle', 0.08); tone(440, 0.08, 'triangle', 0.07, 0.05); }
      else if (kind === 'go') { tone(523, 0.08, 'triangle', 0.1); tone(784, 0.1, 'triangle', 0.1, 0.06); tone(1047, 0.18, 'triangle', 0.09, 0.12); }
      else if (kind === 'toggle') tone(1200, 0.04, 'square', 0.03);
      else tone(1650, 0.035, 'triangle', 0.08);
    },
    /* timing judgement sounds */
    judge(kind, k = 1) {
      if (kind === 'perfect') { bell(1568, 0.11 * k); bell(2093, 0.08 * k, 0.07); }
      else if (kind === 'great') { bell(1319, 0.09 * k, 0, 0.5); bell(1760, 0.05 * k, 0.05, 0.4); }
      else if (kind === 'good') tone(1175, 0.12, 'triangle', 0.08 * k);
      else if (kind === 'miss') tone(240, 0.14, 'triangle', 0.08 * k, 0, 0.8);
      else if (kind === 'foul') { tone(180, 0.25, 'square', 0.07 * k, 0, 0.85); tone(120, 0.32, 'square', 0.06 * k, 0.12, 0.85); burst(0.15, 900, 1, 0.1 * k, 'bandpass'); }
    },
    /* short stinger for callouts */
    sting() { tone(784, 0.12, 'triangle', 0.07); tone(1175, 0.22, 'triangle', 0.07, 0.07); burst(0.4, 4000, 0.4, 0.05, 'highpass'); },
    tick(hi) { tone(hi ? 2400 : 1800, 0.02, 'square', 0.025); },
    say(text) {
      if (muted || vol.master < 0.05 || !window.speechSynthesis) return;
      try { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 0.9; u.volume = Math.min(1, vol.master * vol.sfx * 1.1); speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { }
    },
    toggle() { muted = !muted; applyVol(); return !muted; },
    setMuted(b) { muted = !!b; applyVol(); },
    setVolume(bus, v) { if (bus in vol) { vol[bus] = Math.max(0, Math.min(1, +v)); applyVol(); } },
    get volumes() { return Object.assign({}, vol); },
    get muted() { return muted; }
  };
  return A;
})();
