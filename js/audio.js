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
  let nb, pb;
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
    nb = noiseBuf(1.5, false); pb = noiseBuf(4, true);
    // crowd bed: pink noise, band-limited, with a babble layer
    const src = ctx.createBufferSource(); src.buffer = pb; src.loop = true;
    crowdF = ctx.createBiquadFilter(); crowdF.type = 'bandpass'; crowdF.frequency.value = 700; crowdF.Q.value = 0.6;
    crowdG = ctx.createGain(); crowdG.gain.value = 0.15;
    src.connect(crowdF); crowdF.connect(crowdG); crowdG.connect(amb); src.start();
    const src2 = ctx.createBufferSource(); src2.buffer = pb; src2.loop = true; src2.playbackRate.value = 1.7;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1800; f2.Q.value = 1.2;
    crowdG2 = ctx.createGain(); crowdG2.gain.value = 0.0;
    src2.connect(f2); f2.connect(crowdG2); crowdG2.connect(amb); src2.start();
  }
  let swellT = 0;
  function crowdLevel(ex, wave) {
    if (!ctx) return;
    const t = ctx.currentTime, sw = Math.max(0, swellT - t) > 0 ? 0.25 : 0;
    crowdG.gain.setTargetAtTime(0.1 + ex * 0.55 + wave * 0.15 + sw, t, 0.15);
    crowdF.frequency.setTargetAtTime(600 + ex * 900 + sw * 800, t, 0.2);
    crowdG2.gain.setTargetAtTime(Math.max(0, ex - 0.35) * 0.5 + sw * 0.6, t, 0.15);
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
    init, crowdLevel,
    get ctx() { return ctx; },
    gun() { burst(0.08, 5000, 0.3, 1.4, 'highpass'); burst(0.5, 3000, 0.4, 1.1); burst(1.4, 400, 0.6, 0.6); tone(90, 0.25, 'sine', 0.7, 0, 0.5); burst(1.6, 900, 0.8, 0.12, 'bandpass', 0.12); },
    tap() { const t = ctx ? ctx.currentTime : 0; if (t - lastTap < 0.02) return; lastTap = t; tone(1500 + Math.random() * 120, 0.03, 'square', 0.03); },
    beep(hi) { tone(hi ? 1320 : 880, 0.14, 'sine', 0.2); tone(hi ? 2640 : 1760, 0.08, 'sine', 0.04); },
    cheer(n = 1) { burst(2.2 * n, 1400, 0.5, 0.35 * n, 'bandpass'); burst(1.6 * n, 900, 0.7, 0.25 * n, 'bandpass', 0.05); swellT = (ctx ? ctx.currentTime : 0) + 1.5 * n; },
    /* rising crowd roar, e.g. building up to a big attempt */
    swell(sec = 2, g = 0.3) { swell(sec, 700, 0.6, g, 'bandpass', 0, amb, 1.8); swellT = (ctx ? ctx.currentTime : 0) + sec; },
    ooh() { tone(330, 0.9, 'sawtooth', 0.04, 0, 0.7); burst(1.0, 500, 1.5, 0.2, 'bandpass'); },
    aww() { swell(1.4, 700, 1.2, 0.25, 'bandpass', 0, sfx, 0.55); tone(260, 1.0, 'sawtooth', 0.025, 0.05, 0.75); },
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
