'use strict';
/* ============================================================
   AUDIO: synthesized crowd, starting gun, cheers, clanks, voice
   ============================================================ */
window.Audio2 = (() => {
  let ctx = null, master, crowdG, crowdF, crowdG2, muted = false;
  function noiseBuf(sec, pink) {
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (pink) { b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; } else d[i] = w; }
    return b;
  }
  let nb, pb;
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    nb = noiseBuf(1.5, false); pb = noiseBuf(4, true);
    // crowd bed: pink noise, band-limited, with a babble layer
    const src = ctx.createBufferSource(); src.buffer = pb; src.loop = true;
    crowdF = ctx.createBiquadFilter(); crowdF.type = 'bandpass'; crowdF.frequency.value = 700; crowdF.Q.value = 0.6;
    crowdG = ctx.createGain(); crowdG.gain.value = 0.15;
    src.connect(crowdF); crowdF.connect(crowdG); crowdG.connect(master); src.start();
    const src2 = ctx.createBufferSource(); src2.buffer = pb; src2.loop = true; src2.playbackRate.value = 1.7;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1800; f2.Q.value = 1.2;
    crowdG2 = ctx.createGain(); crowdG2.gain.value = 0.0;
    src2.connect(f2); f2.connect(crowdG2); crowdG2.connect(master); src2.start();
  }
  function crowdLevel(ex, wave) {
    if (!ctx) return;
    const t = ctx.currentTime;
    crowdG.gain.setTargetAtTime(0.1 + ex * 0.55 + wave * 0.15, t, 0.15);
    crowdF.frequency.setTargetAtTime(600 + ex * 900, t, 0.2);
    crowdG2.gain.setTargetAtTime(Math.max(0, ex - 0.35) * 0.5, t, 0.15);
  }
  function burst(dur, freq, q, gain, type = 'lowpass', at = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = nb;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
  }
  function tone(freq, dur, type = 'sine', gain = 0.2, at = 0, slide = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(freq * slide, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  const A = {
    init, crowdLevel,
    gun() { burst(0.5, 3000, 0.4, 1.2); burst(1.2, 400, 0.6, 0.6); tone(90, 0.25, 'sine', 0.6, 0, 0.5); },
    tap() { tone(1500, 0.03, 'square', 0.03); },
    beep(hi) { tone(hi ? 1320 : 880, 0.12, 'sine', 0.18); },
    cheer(n = 1) { burst(2.2 * n, 1400, 0.5, 0.35 * n, 'bandpass'); burst(1.6 * n, 900, 0.7, 0.25 * n, 'bandpass', 0.05); },
    ooh() { tone(330, 0.9, 'sawtooth', 0.04, 0, 0.7); burst(1.0, 500, 1.5, 0.2, 'bandpass'); },
    thud() { tone(70, 0.3, 'sine', 0.5, 0, 0.6); burst(0.25, 300, 0.7, 0.4); },
    clank() { tone(220, 0.6, 'triangle', 0.25, 0, 0.98); tone(447, 0.4, 'triangle', 0.12); burst(0.3, 2500, 1, 0.3, 'highpass'); tone(60, 0.4, 'sine', 0.5, 0, 0.6); },
    whoosh() { burst(0.6, 1200, 2, 0.35, 'bandpass'); },
    sand() { burst(0.5, 900, 0.5, 0.45); },
    fanfare() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, 'triangle', 0.16, i * 0.16)); tone(1047, 1.2, 'triangle', 0.14, 0.7); tone(784, 1.2, 'triangle', 0.1, 0.7); },
    fail() { tone(300, 0.35, 'square', 0.08, 0, 0.6); tone(200, 0.5, 'square', 0.08, 0.3, 0.6); },
    hurdle() { tone(160, 0.2, 'triangle', 0.3, 0, 0.7); burst(0.2, 1800, 1, 0.3, 'bandpass'); },
    say(text) {
      if (muted || !window.speechSynthesis) return;
      try { const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; u.pitch = 0.9; u.volume = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { }
    },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; return !muted; },
    get muted() { return muted; }
  };
  return A;
})();
