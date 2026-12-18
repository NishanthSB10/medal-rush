'use strict';
/* ============================================================
   ANIM: procedural athlete animation helpers (owned by the ATHLETE agent).
   - Anim.dyn(ath, target, dt) is called by Athlete.blendTo: it turns some static
     targets into living motion (cheer -> fist pumps / arms up / jumps / podium wave,
     sad -> dejection, stand/ready -> idle weight shift, ljAir -> hitch kick) and
     picks the face expression. Events need no changes to benefit.
   - Pose generators for events that want finer control:
       Anim.crouchPose(u)               u 0..1 stand->marks, 1..2 marks->set
       Anim.jumpPose(phase, u)          phase 'approach'|'takeoff'|'flight'|'land'
       Anim.throwPose(kind, u)          kind 'jav'|'shot'|'discus'|'hammer', u 0..1 wind-up->release->follow
       Anim.liftPose(phase, u)          'pull'|'catch'|'stand'|'dip'|'jerk'|'recover'|'drop'
       Anim.celebratePose(kind, t)      'fist'|'arms'|'jump'|'wave'|'point'
       Anim.dejectedPose(kind, t)       'slump'|'head'|'knees'
     Each returns a pose (pass `out` to avoid allocations) for ath.blendTo(pose, dt, k).
   - Pose keys added in athlete.js (default 0 = original rig): rootZ (hip forward shift, used by marks/set so
     hands+feet stay planted) and twL/twR (upper-arm twist; lets hands reach the head, chest, bar...).
   - Math: Anim.ease.*, Anim.spring(state{x,v}, target, w, dt), Anim.seq(keys, u, out), Anim.blend(a, b, t, out, ease)
   ============================================================ */
var Anim = (() => {
  const cl = (x, a, b) => x < a ? a : x > b ? b : x;
  const sstep = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = {
    linear: u => u,
    in: u => u * u,
    out: u => 1 - (1 - u) * (1 - u),
    inOut: u => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2,
    smooth: u => u * u * (3 - 2 * u),
    sine: u => -(Math.cos(Math.PI * u) - 1) / 2,
    outBack: u => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); }
  };
  /* critically damped spring step on {x, v}; exact for any dt */
  function spring(s, target, w, dt) {
    const y = s.x - target, tmp = (s.v + w * y) * dt, e = Math.exp(-w * dt);
    s.x = target + (y + tmp) * e; s.v = (s.v - w * tmp) * e; return s.x;
  }
  function blend(a, b, t, out, e) { return lerpPose(a, b, e ? e(cl(t, 0, 1)) : cl(t, 0, 1), out || mkPose()); }
  /* keyframes [[u, pose], ...] ascending u, eased between keys */
  function seq(keys, u, out, e = ease.inOut) {
    out = out || mkPose();
    if (u <= keys[0][0]) return copyPose(keys[0][1], out);
    for (let i = 1; i < keys.length; i++) if (u <= keys[i][0]) { const a = keys[i - 1], b = keys[i]; return lerpPose(a[1], b[1], e((u - a[0]) / ((b[0] - a[0]) || 1)), out); }
    return copyPose(keys[keys.length - 1][1], out);
  }
  const P = n => POSES[n] || POSES.ready;

  /* ---------------- celebrations ---------------- */
  function celebratePose(kind, t, out, ath) {
    out = out || mkPose();
    switch (kind) {
      case 'fist': {                                   // "yes!" pumps then a held fist, repeating
        const u = t % 2.6, f = u < 1.25 ? 0.5 - 0.5 * Math.cos(u * Math.PI * 2 * 2.4) : 0.15 + 0.05 * Math.sin(t * 9);
        lerpPose(P('fistUp'), P('fistDown'), f, out); break;
      }
      case 'jump': {                                   // bouncing jumps with arms up
        const per = 0.92, u = (t % per) / per, air = sstep(0.28, 0.42, u) * (1 - sstep(0.86, 0.98, u));
        lerpPose(P('crouchHop'), P('airHop'), air, out);
        if (ath) ath.hop(u > 0.34 ? 0.3 * Math.sin(Math.PI * cl((u - 0.34) / 0.6, 0, 1)) : 0);
        break;
      }
      case 'wave': {                                   // raised arm waving side to side
        copyPose(P('wave'), out);
        const w = Math.sin(t * 7.2);
        out.saR += 0.34 * w; out.elR += 0.22 * Math.sin(t * 7.2 + 0.9); out.side += 0.035 * Math.sin(t * 1.6); out.head += 0.05 * Math.sin(t * 1.3);
        break;
      }
      case 'point': {
        copyPose(P('point'), out);
        out.shR += 0.1 * Math.sin(t * 3.2); out.twist += 0.08 * Math.sin(t * 0.9);
        break;
      }
      default: {                                       // 'arms': both arms up, bouncing on the toes
        copyPose(P('armsUp'), out);
        const b = Math.sin(t * 6.5);
        out.shL += 0.12 * b; out.shR += 0.12 * Math.sin(t * 6.5 + 0.6); out.saL += 0.08 * b; out.saR += 0.08 * b;
        out.rootY = -0.025 * (0.5 + 0.5 * Math.sin(t * 13)); out.knL = out.knR = 0.06 + 0.08 * (0.5 + 0.5 * Math.sin(t * 13)); out.thL = out.thR = out.knL * 0.5;
      }
    }
    return out;
  }
  function dejectedPose(kind, t, out) {
    out = out || mkPose();
    if (kind === 'head') { copyPose(P('handsHead'), out); out.lean += 0.04 * Math.sin(t * 1.1); out.head += 0.06 * Math.sin(t * 0.7); }
    else if (kind === 'knees') { copyPose(P('handsKnees'), out); const b = Math.sin(t * 4); out.lean += 0.03 * b; out.rootY += 0.008 * b; }
    else { copyPose(P('sad'), out); out.lean += 0.03 * Math.sin(t * 2.2); out.head += 0.04 * Math.sin(t * 2.2 + 0.5); }
    return out;
  }
  /* long-jump hitch kick (cycling legs + windmilling arms), legs come forward for landing */
  function hitch(t, out) {
    out = out || mkPose();
    const w = 10, s = Math.sin(t * w), amp = 1 - sstep(0.45, 0.75, t), fw = sstep(0.35, 0.8, t);
    copyPose(P('ljAir'), out);
    out.thL = 0.5 + 0.7 * s * amp + 0.7 * fw; out.thR = 0.5 - 0.7 * s * amp + 0.7 * fw;
    out.knL = 0.95 - 0.55 * s * amp - 0.4 * fw; out.knR = 0.95 + 0.55 * s * amp - 0.4 * fw;
    out.shL = 1.7 - 1.3 * s * amp + 0.6 * fw; out.shR = 1.7 + 1.3 * s * amp + 0.6 * fw;
    out.saL = out.saR = 0.35; out.elL = out.elR = 0.25;
    out.lean = 0.12 + 0.35 * fw; out.head = 0.15;
    return out;
  }

  /* ---------------- event phase helpers ---------------- */
  function crouchPose(u, out) {
    out = out || mkPose();
    return u <= 1 ? blend(P('stand'), P('marks'), u, out, ease.inOut) : blend(P('marks'), P('set'), u - 1, out, ease.inOut);
  }
  const _a = mkPose();
  function jumpPose(phase, u, out, t) {
    out = out || mkPose();
    if (phase === 'approach') return runPose(u % 1, 0.9, 0, out);
    if (phase === 'takeoff') return blend(runPose(0.25, 0.9, 0, _a), P('takeoff'), u, out, ease.out);
    if (phase === 'flight') return hitch(u * 0.85, out);
    // land: absorb into the sand, then rise
    return seq([[0, P('ljAir')], [0.35, P('ljLand')], [0.75, P('ljLand')], [1, P('ready')]], u, out);
  }
  function throwPose(kind, u, out, t) {
    out = out || mkPose(); t = t || 0;
    if (kind === 'shot') return seq([[0, P('shotHold')], [0.45, P('shotCrouch')], [0.72, P('shotPut')], [1, P('shotFollow')]], u, out);
    if (kind === 'discus') { seq([[0, P('discSpin')], [0.7, P('discSpin')], [0.84, P('discThrow')], [1, P('shotFollow')]], u, out); if (u < 0.7) { out.saR += 0.15 * Math.sin(t * 9); out.twist += 0.15 * Math.sin(t * 9); } return out; }
    if (kind === 'hammer') { seq([[0, P('hamSpin')], [0.8, P('hamSpin')], [1, P('hamThrow')]], u, out); if (u < 0.8) { const s = Math.sin(t * 10); out.shL += 0.35 * s; out.shR += 0.35 * s; out.side += 0.08 * s; out.lean -= 0.08 * Math.max(0, s); } return out; }
    return seq([[0, P('javCarry')], [0.4, P('javDraw')], [0.72, P('javThrow')], [1, P('javFollow')]], u, out);
  }
  function liftPose(phase, u, out) {
    out = out || mkPose();
    const m = { pull: ['wlSetup', 'wlPull'], catch: ['wlPull', 'wlRackSquat'], stand: ['wlRackSquat', 'wlRack'], dip: ['wlRack', 'wlDip'], jerk: ['wlDip', 'wlSplit'], recover: ['wlSplit', 'wlOver'], drop: ['wlOver', 'stand'] }[phase] || ['stand', 'stand'];
    return blend(P(m[0]), P(m[1]), u, out, ease.inOut);
  }

  /* ---------------- automatic living motion ---------------- */
  let EFFORT = null;
  const effortSet = () => EFFORT || (EFFORT = new Set(['set', 'wlSetup', 'wlPull', 'wlRackSquat', 'wlDip', 'wlSplit', 'javThrow', 'hurdle', 'shotCrouch', 'shotPut', 'discThrow', 'hamThrow', 'pvSwing', 'climbReady', 'bowlBack', 'vReach', 'takeoff', 'stumble'].filter(k => POSES[k]).map(k => POSES[k])));
  function onPodium(a) {
    const S = window.SITES && SITES.pod; if (!S) return false;
    const p = a.g.position; return Math.abs(p.x - S.x) < 3.5 && Math.abs(p.z - S.z) < 3.5 && p.y > 0.2;
  }
  function dyn(a, T, dt) {
    const S = a.sec;
    if (T !== S.dynTgt) { S.dynTgt = T; S.dynT = 0; S.kind = null; } else S.dynT += dt;
    const t = S.dynT;
    let out = null, idle = 0, expr = 'n';
    S.kMin = 0; S.lookAdd = 0;
    if (T === POSES.cheer) {
      let kind = S.force;
      if (!kind) {
        if (!S.kind) { S.kList = onPodium(a) ? ['wave', 'arms', 'wave', 'fist'] : ['fist', 'arms', 'jump', 'point', 'arms', 'fist']; S.kind = 1; S.kOff = Math.floor(a.seed * S.kList.length); }
        kind = S.kList[(S.kOff + Math.floor(t / 3.2)) % S.kList.length];
      }
      out = celebratePose(kind, t, a._dp, a); expr = 'h';
      S.kMin = 11 * sstep(0, 0.6, t);
    } else if (T === POSES.sad) {
      const list = ['slump', 'head', 'knees'], kind = S.force || (t < 2.4 ? (a.seed < 0.5 ? 'head' : 'slump') : list[Math.floor(a.seed * 3)]);
      out = dejectedPose(kind, t, a._dp); expr = 's';
      if (kind === 'slump') S.lookAdd = 0.32 * Math.sin(t * 3.3) * Math.max(0, 1 - t / 2.6);
      S.kMin = 4 * sstep(0, 0.8, t);
    } else if (T === POSES.stand || T === POSES.ready) {
      idle = 1;
    } else if (T === POSES.ljAir) {
      out = hitch(t, a._dp); expr = 'e'; S.kMin = 9;
    } else if (T === a.tp && S.runT > 0) {
      expr = S.speed > 8 ? 'e' : 'n';
    } else if (effortSet().has(T)) expr = 'e';
    S.force = null;
    S.idleW += (idle - S.idleW) * Math.min(1, dt * (idle ? 1.5 : 6));
    a._exprWant = expr;
    return out;
  }

  return { ease, spring, blend, seq, dyn, run: runPose, celebratePose, dejectedPose, hitchPose: hitch, crouchPose, jumpPose, throwPose, liftPose, clamp: cl, smoothstep: sstep };
})();
