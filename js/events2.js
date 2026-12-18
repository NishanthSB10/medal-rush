'use strict';
/* ============================================================
   MORE EVENTS: triple jump, shot put, discus, hammer, high jump,
   pole vault, archery. Same rules as events.js: the owner of an
   athlete simulates it and broadcasts the decisive moments; the host
   decides whose turn it is.
   ============================================================ */

/* ---------- extra poses ---------- */
Object.assign(POSES, {
  tjHop: mkPose({ lean: 0.15, thL: 1.25, knL: 1.3, thR: -0.45, knR: 0.9, shL: 1.3, shR: -0.5, saL: 0.2, saR: 0.2, elL: 0.6, elR: 0.4 }),
  tjStep: mkPose({ rootY: -0.12, lean: 0.25, thL: 0.5, knL: 0.7, thR: 0.1, knR: 0.3, shL: 0.6, shR: 0.6, elL: 0.8, elR: 0.8 }),
  shotHold: mkPose({ shR: 1.2, saR: 1.2, elR: 2.5, shL: 0.6, saL: 0.5, elL: 0.4 }),
  shotCrouch: mkPose({ rootY: -0.3, lean: 0.75, head: -0.2, thL: 1.0, knL: 1.4, thR: 0.55, knR: 1.15, anL: -0.2, anR: -0.2, shR: 1.2, saR: 1.2, elR: 2.5, shL: 1.3, saL: 0.3, elL: 0.3 }),
  shotPut: mkPose({ lean: 0.15, twist: 0.5, head: 0.2, shR: 2.5, saR: 0.3, elR: 0.05, shL: 0.1, saL: 0.9, elL: 0.6, thL: 0.25, thR: -0.5, knR: 0.4 }),
  discSpin: mkPose({ rootY: -0.18, lean: 0.25, twist: -0.4, thL: 0.5, knL: 0.7, thR: 0.4, knR: 0.6, shL: 0.3, saL: 1.35, shR: 0.1, saR: 1.45, elL: 0.4, elR: 0.05 }),
  discThrow: mkPose({ lean: 0.2, twist: 0.6, shR: 1.4, saR: 1.2, elR: 0.05, shL: 0.2, saL: 0.9, elL: 0.6, thL: 0.3, thR: -0.4, knR: 0.4 }),
  hamSpin: mkPose({ rootY: -0.22, lean: 0.12, head: 0.1, thL: 0.55, knL: 0.75, thR: 0.55, knR: 0.75, shL: 1.25, shR: 1.25, saL: 0.12, saR: 0.12, elL: 0.05, elR: 0.05 }),
  hamThrow: mkPose({ lean: -0.35, head: 0.4, shL: 2.7, shR: 2.7, saL: 0.15, saR: 0.15, elL: 0, elR: 0, thL: 0.2, thR: 0.2 }),
  hjArch: mkPose({ lean: -0.55, head: -0.5, thL: 0.7, knL: 1.5, thR: 0.7, knR: 1.5, shL: 0.3, shR: 0.3, saL: 0.7, saR: 0.7, elL: 0.2, elR: 0.2 }),
  hjTuck: mkPose({ lean: 0.3, head: 0.4, thL: 1.5, knL: 0.3, thR: 1.5, knR: 0.3, shL: 0.6, shR: 0.6, saL: 0.4, saR: 0.4 }),
  pvCarry: mkPose({ shL: 0.5, saL: 0.2, elL: 1.3, shR: 0.3, saR: 0.2, elR: 1.5 }),
  pvSwing: mkPose({ head: -0.2, shL: 3.05, shR: 3.05, saL: 0.1, saR: 0.1, elL: 0, elR: 0, thL: 1.4, thR: 1.4, knL: 1.2, knR: 1.2 }),
  pvOver: mkPose({ lean: 0.5, head: 0.3, shL: 2.6, shR: 2.6, saL: 0.5, saR: 0.5, elL: 0.1, elR: 0.1, thL: 0.9, thR: 0.9, knL: 0.2, knR: 0.2 }),
  lieBack: mkPose({ lean: -0.1, thL: 0.9, knL: 1.4, thR: 0.9, knR: 1.4, shL: 0.4, shR: 0.4, saL: 0.6, saR: 0.6 }),
  bowRest: mkPose({ shL: 0.3, saL: 0.35, elL: 0.2, shR: 0.1, elR: 0.3 }),
  bowDraw: mkPose({ twist: 0.2, head: 0.05, saL: 1.5, shL: 0.05, elL: 0.0, shR: 0.15, saR: 1.45, elR: 2.6 })
});

/* ============================================================
   EB: game-feel helpers shared by events2/3/4 (EVENTS-B).
   Every call goes through FX / World defensively, with a working
   fallback when those APIs are missing. One rAF loop animates our own
   trails and particles (scaled by FX.scale so hit-stop/slow-mo apply).
   ============================================================ */
const EB = (() => {
  const S = () => World.scene;
  const isLocal = p => !!(p && !p.cpu && window.Net && p.owner === Net.myId);
  const POPCLS = { perfect: 'gold small', great: 'green small', good: 'green small', miss: 'red small', foul: 'red' };
  const _cp = new THREE.Vector3(), _cl = new THREE.Vector3();
  const softTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

  /* ---- camera-facing additive ribbon trail (fallback for World.trail) ---- */
  class Ribbon {
    constructor(obj, color, opts) {
      opts = opts || {};
      this.obj = obj; this.n = opts.n || 28; this.w = opts.width || 0.07; this.col = new THREE.Color(color == null ? 0xffffff : color); this.on = true;
      this.p = new Float32Array(this.n * 3); this.k = 0;
      const g = new THREE.BufferGeometry(); this.pos = new Float32Array(this.n * 6); this.cols = new Float32Array(this.n * 6);
      g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.cols, 3));
      const idx = []; for (let i = 0; i < this.n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
      this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; S().add(this.mesh); g.setDrawRange(0, 0);
      this.wp = new THREE.Vector3(); this.t = new THREE.Vector3(); this.v = new THREE.Vector3(); this.sd = new THREE.Vector3();
    }
    reset() { this.k = 0; this.mesh.geometry.setDrawRange(0, 0); }
    step() {
      if (this.on && this.obj && this.obj.visible !== false && this.obj.parent) {
        this.obj.getWorldPosition(this.wp);
        const P = this.p, k = this.k;
        if (k === 0 || Math.abs(P[(k - 1) * 3] - this.wp.x) + Math.abs(P[(k - 1) * 3 + 1] - this.wp.y) + Math.abs(P[(k - 1) * 3 + 2] - this.wp.z) > 0.04) {
          if (k < this.n) this.k++; else P.copyWithin(0, 3);
          const j = (this.k - 1) * 3; P[j] = this.wp.x; P[j + 1] = this.wp.y; P[j + 2] = this.wp.z;
        }
      } else if (this.k > 0) { this.p.copyWithin(0, 3); this.k--; }
      const n = this.k, P = this.p, cam = World.camera.position;
      if (n < 2) { this.mesh.geometry.setDrawRange(0, 0); return; }
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        this.t.set(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
        this.v.set(cam.x - P[i * 3], cam.y - P[i * 3 + 1], cam.z - P[i * 3 + 2]);
        this.sd.crossVectors(this.t, this.v); const L = this.sd.length() || 1;
        const f = i / (n - 1), w = this.w * (0.25 + 0.75 * f) / L, o = i * 6;
        this.pos[o] = P[i * 3] + this.sd.x * w; this.pos[o + 1] = P[i * 3 + 1] + this.sd.y * w; this.pos[o + 2] = P[i * 3 + 2] + this.sd.z * w;
        this.pos[o + 3] = P[i * 3] - this.sd.x * w; this.pos[o + 4] = P[i * 3 + 1] - this.sd.y * w; this.pos[o + 5] = P[i * 3 + 2] - this.sd.z * w;
        const c = f * f * 0.95;
        this.cols[o] = this.cols[o + 3] = this.col.r * c; this.cols[o + 1] = this.cols[o + 4] = this.col.g * c; this.cols[o + 2] = this.cols[o + 5] = this.col.b * c;
      }
      const g = this.mesh.geometry; g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.setDrawRange(0, (n - 1) * 6);
    }
    dispose() { S().remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
  }
  const trails = new Set();

  const DUST_N = 56, dust = [];
  const SH_N = 90; let shards = null; const shv = new Float32Array(SH_N * 7), shs = new Float32Array(SH_N), shr = new Float32Array(SH_N); const shd = new THREE.Object3D();
  const rings = [];
  let built = false;
  function build() {
    if (built) return; built = true;
    for (let i = 0; i < DUST_N; i++) {
      const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softTex, transparent: true, depthWrite: false, opacity: 0 }));
      m.visible = false; m.renderOrder = 4; S().add(m); dust.push({ m, vx: 0, vy: 0, vz: 0, life: 0, max: 1, s0: 0.2, s1: 1, a: 0.6 });
    }
    shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 }), SH_N);
    shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage); shards.frustumCulled = false;
    const c = new THREE.Color(0xffffff); shd.position.set(0, -50, 0); shd.scale.setScalar(0.0001); shd.updateMatrix();
    for (let i = 0; i < SH_N; i++) { shards.setColorAt(i, c); shards.setMatrixAt(i, shd.matrix); }
    S().add(shards);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      m.visible = false; m.renderOrder = 4; S().add(m); rings.push({ m, life: 0, max: 0.5, r0: 0.2, r1: 2, a: 0.8 });
    }
  }
  let shk = 0, shDirty = false;
  const tmpC = new THREE.Color();
  function dustBurst(x, y, z, n, color, o) {
    build(); o = o || {};
    for (let k = 0; k < n; k++) {
      let d = dust.find(q => q.life <= 0); if (!d) d = dust[(Math.random() * DUST_N) | 0];
      const sp = o.speed || 1.4, up = o.up == null ? 1 : o.up;
      d.m.position.set(x + (Math.random() - 0.5) * 0.3, y + 0.05, z + (Math.random() - 0.5) * 0.3);
      d.vx = (Math.random() - 0.5) * 2 * sp + (o.dx || 0); d.vy = (0.3 + Math.random()) * sp * up; d.vz = (Math.random() - 0.5) * 2 * sp + (o.dz || 0);
      d.max = d.life = (o.life || 1.1) * (0.7 + Math.random() * 0.6); d.s0 = (o.size || 0.35) * (0.6 + Math.random() * 0.5); d.s1 = d.s0 * (o.grow || 3.2); d.a = o.alpha || 0.55;
      d.m.material.color.setHex(color == null ? 0xd8c29a : color); d.m.visible = true; d.m.material.rotation = Math.random() * 6; d.m.scale.setScalar(d.s0); d.m.material.opacity = 0;
    }
  }
  function shardBurst(x, y, z, n, color, o) {
    build(); o = o || {};
    for (let k = 0; k < n; k++) {
      const i = shk = (shk + 1) % SH_N, b = i * 7, sp = o.speed || 4;
      shv[b] = x; shv[b + 1] = y; shv[b + 2] = z;
      shv[b + 3] = (Math.random() - 0.5) * 2 * sp + (o.dx || 0); shv[b + 4] = (Math.random() * 0.9 + 0.2) * sp * (o.up == null ? 1 : o.up); shv[b + 5] = (Math.random() - 0.5) * 2 * sp + (o.dz || 0);
      shv[b + 6] = (o.life || 1.6) * (0.6 + Math.random() * 0.6);
      shs[i] = (o.size || 0.03) * (0.5 + Math.random()); shr[i] = Math.random() * 6;
      tmpC.setHex(Array.isArray(color) ? color[k % color.length] : (color == null ? 0xffffff : color)); shards.setColorAt(i, tmpC);
    }
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
  }
  function ringFx(x, y, z, color, o) {
    build(); o = o || {};
    const r = rings.find(q => q.life <= 0) || rings[0];
    r.m.position.set(x, y, z); r.m.rotation.set(o.vertical ? 0 : -Math.PI / 2, o.ry || 0, 0, 'YXZ'); r.max = r.life = o.life || 0.5; r.r0 = o.r0 || 0.15; r.r1 = o.r1 || 1.6; r.a = o.alpha || 0.8;
    r.m.material.color.setHex(color == null ? 0xffffff : color); r.m.visible = true; r.m.scale.setScalar(r.r0);
  }
  let last = performance.now();
  function loop(now) {
    requestAnimationFrame(loop);
    const rdt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!built && !trails.size) return;
    const sc = (window.FX && FX.scale != null ? FX.scale : 1), dt = rdt * sc;
    trails.forEach(t => t.step());
    if (!built) return;
    for (const d of dust) {
      if (d.life <= 0) continue; d.life -= dt; if (d.life <= 0) { d.m.visible = false; continue; }
      const u = 1 - d.life / d.max; d.vx *= 1 - 1.8 * dt; d.vz *= 1 - 1.8 * dt; d.vy = d.vy * (1 - 2.2 * dt) - 0.4 * dt;
      d.m.position.x += d.vx * dt; d.m.position.y = Math.max(0.05, d.m.position.y + d.vy * dt); d.m.position.z += d.vz * dt;
      const s = d.s0 + (d.s1 - d.s0) * (1 - (1 - u) * (1 - u)); d.m.scale.set(s, s, s); d.m.material.opacity = d.a * (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85);
    }
    let any = false;
    for (let i = 0; i < SH_N; i++) {
      const b = i * 7; if (shv[b + 6] <= 0) continue; any = true; shv[b + 6] -= dt;
      shv[b + 4] -= 9.8 * dt; shv[b] += shv[b + 3] * dt; shv[b + 1] += shv[b + 4] * dt; shv[b + 2] += shv[b + 5] * dt;
      if (shv[b + 1] < 0.02) { shv[b + 1] = 0.02; shv[b + 4] *= -0.3; shv[b + 3] *= 0.6; shv[b + 5] *= 0.6; }
      const life = shv[b + 6], s = shs[i] * (life <= 0 ? 0.0001 : Math.min(1, life * 2.5));
      const r = (shr[i] += dt * 9);
      shd.position.set(shv[b], shv[b + 1], shv[b + 2]); shd.rotation.set(r, r * 0.7, r * 1.3); shd.scale.set(s, s * 0.45, s); shd.updateMatrix(); shards.setMatrixAt(i, shd.matrix);
    }
    if (any || shDirty) { shards.instanceMatrix.needsUpdate = true; shDirty = any; }
    for (const r of rings) {
      if (r.life <= 0) continue; r.life -= dt; if (r.life <= 0) { r.m.visible = false; continue; }
      const u = 1 - r.life / r.max, s = r.r0 + (r.r1 - r.r0) * (1 - (1 - u) * (1 - u) * (1 - u)); r.m.scale.set(s, s, s); r.m.material.opacity = r.a * (1 - u);
    }
  }
  requestAnimationFrame(loop);

  const API = {
    isLocal, worldTrail: true,
    /* judgement popup for a player (FX, or a TV pop for local humans). Keep words short. */
    judge(p, kind, text) {
      if (window.FX && FX.judge) { try { return FX.judge(p, kind, text); } catch (e) { } }
      if (!p || isLocal(p)) TV.pop(text || kind.toUpperCase(), POPCLS[kind] || 'small', 900);
    },
    big(text, kind, sub, ms) { if (window.FX && FX.pop) { try { return FX.pop(text, { kind: kind || 'gold', sub, ms: ms || 1500 }); } catch (e) { } } TV.pop(text, kind || 'gold', ms || 1500); },
    /* one short line per phase, only for local humans; fades by itself */
    hint(p, text, ms) { if (p && !isLocal(p)) return; if (!text) return; if (window.FX && FX.hint) { try { FX.hint(text, ms); } catch (e) { } } },
    /* the same hint only once per key (phase) for this event object */
    hintOnce(ev, p, key, text, ms) { if (p && !isLocal(p)) return; ev._hints = ev._hints || new Set(); if (ev._hints.has(key)) return; ev._hints.add(key); API.hint(p, text, ms); },
    snd(name, a, b) { const A = window.Audio2; if (A && A[name]) try { A[name](a, b); } catch (e) { } },
    hitstop(ms) { if (window.FX && FX.hitstop) try { FX.hitstop(ms); } catch (e) { } },
    slowmo(s, secs) { if (window.FX && FX.slowmo) try { FX.slowmo(s, secs); } catch (e) { } },
    flash(c, ms) { if (window.FX && FX.flash) { try { FX.flash(c, ms); } catch (e) { } } else if (World.whiteFlash) World.whiteFlash(0.15); },
    combo(p, n) { if (window.FX && FX.combo) try { FX.combo(p, n); } catch (e) { } },
    haptic(ms) { if (window.FX && FX.haptic) try { FX.haptic(ms); } catch (e) { } },
    shake(a, secs) { if (window.FX && FX.reduced) return; if (window.World && World.shake) try { World.shake(a, secs); } catch (e) { } },
    excite(v) { World.excite && World.excite(v); },
    /* end-of-attempt body language: the athlete's own celebrate / dejected motion when available */
    mood(ath, dt, ok, kind) { if (ok) { if (ath.celebrate) ath.celebrate(dt, kind); else ath.blendTo(POSES.cheer, dt, 3); } else if (ath.dejected) ath.dejected(dt, kind); else ath.blendTo(POSES.sad, dt, 3); },
    /* a big moment: fireworks over the stadium (skipped in reduced motion / fast-forward) */
    fireworks(n, x, z) { if ((window.FX && FX.reduced) || (window.G && G.timeScale > 1)) return; if (World.fireworks) try { World.fireworks(n, x, z); } catch (e) { } },
    /* free event meshes (GPU memory too) */
    free(list) { (list || []).forEach(o => { if (!o) return; if (World.release) { try { World.release(o); } catch (e) { } } else if (o.parent) o.parent.remove(o); }); },
    dust(x, y, z, n, color, o) { if (World.quality === 'low') n = Math.ceil((n || 10) / 2); dustBurst(x, y, z, n || 10, color, o); },
    shards(x, y, z, n, color, o) { shardBurst(x, y, z, n || 12, color, o); },
    ring(x, y, z, color, o) { ringFx(x, y, z, color, o); },
    /* motion trail behind an object: { stop(), start(), reset(), dispose() } */
    trail(obj, color, opts) {
      // the stadium's pooled shader trails when available (restartable wrapper), else our own ribbon
      // NOTE: World.trail (world.js) currently throws while its history is short (q0 index not clamped), so it is opt-in
      if (window.World && World.trail && API.worldTrail) {
        const W = { r: { on: false, col: new THREE.Color(color == null ? 0xffffff : color) }, h: null,
          start() { if (W.h) W.h.stop(); try { W.h = World.trail(obj, W.r.col.getHex(), (opts && opts.width) || 0.06); } catch (e) { W.h = null; } W.r.on = true; },
          stop() { if (W.h) { W.h.stop(); W.h = null; } W.r.on = false; }, reset() { }, dispose() { W.stop(); } };
        return W;
      }
      const r = new Ribbon(obj, color, opts); trails.add(r);
      return { r, stop() { r.on = false; }, start() { r.reset(); r.on = true; }, reset() { r.reset(); }, dispose() { trails.delete(r); r.dispose(); } };
    },
    /* a flat decal on the ground (landing mark), owned by the caller */
    mark(x, z, color, rx, rz, op) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({ color: color == null ? 0x3b2a16 : color, transparent: true, opacity: op == null ? 0.55 : op, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.scale.set(rx || 0.2, rz || rx || 0.2, 1); m.position.set(x, 0.02, z); m.renderOrder = 2; S().add(m); return m;
    },
    cam(px, py, pz, lx, ly, lz, k, fov) { _cp.set(px, py, pz); _cl.set(lx, ly, lz); World.camTo(_cp, _cl, k, fov); },
    pulse(el, s) { if (!el || !el.animate || (window.FX && FX.reduced)) return; try { el.animate([{ transform: `scale(${s || 1.04})`, filter: 'brightness(1.6)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 140, easing: 'ease-out' }); } catch (e) { } },
    grade(err, wp, wg, wo) { err = Math.abs(err); return err <= wp ? 'perfect' : err <= wg ? 'great' : err <= wo ? 'good' : 'miss'; },
    LBL: { perfect: 'Perfect', great: 'Great', good: 'Good', miss: 'Miss', foul: 'Foul' },
    /* meter with drawn target windows: FX.meter in the HUD dock, or the card's built-in meter */
    meter(ev, opts) {
      if (ev.mtr) { ev.mtr.destroy(); ev.mtr = null; }
      const card = ev.card || opts.card;
      if (window.FX && FX.meter) {
        try {
          const h = FX.meter('eb_' + (opts.id || ev.key), Object.assign({ kind: 'needle', big: true }, opts));
          if (card) card.meterShow(false);
          const H = { h, card, set(v) { h.set(v); return H; }, zones(z) { h.zones(z); return H; }, label(t) { if (t !== H._l) { H._l = t; h.label(t); } return H; }, value(t) { h.value(t); return H; }, flash(k) { h.flash(k); return H; }, show(b) { b = b !== false; if (b !== H._s) { H._s = b; h.show(b); } if (card) card.meterShow(false); return H; }, destroy() { h.destroy(); } };
          return (ev.mtr = H);
        } catch (e) { }
      }
      const H = {
        card, zs: opts.zones || [],
        set(v) { if (card) card.needle(clamp(v, 0, 1)); return H; },
        zones(z) { H.zs = z; H.apply(); return H; },
        apply() { if (!card) return; const good = H.zs.filter(q => /perfect|good|ok/.test(q.cls || 'good')); if (!good.length) { card.zones(0, 0); return; } const a = Math.min(...good.map(q => q.from)), b = Math.max(...good.map(q => q.to)); card.zones(a, b, '#2a3242', '#2a3242'); },
        label() { return H; }, value() { return H; }, flash() { if (card) card.flash(); return H; },
        show(b) { if (card) card.meterShow(b !== false); return H; }, destroy() { }
      };
      H.apply(); return (ev.mtr = H);
    },
    rhyZones() { const c = (RHY.G0 + RHY.G1) / 2, w = (RHY.G1 - RHY.G0) * 0.18; return [{ from: 0, to: RHY.G0, cls: 'cold' }, { from: RHY.G0, to: RHY.G1, cls: 'good' }, { from: c - w, to: c + w, cls: 'perfect' }, { from: RHY.G1, to: 1, cls: 'bad' }]; },
    targetZones(t, wp, wg, wo, base) { const z = base ? base.slice() : []; z.push({ from: t - wo, to: t + wo, cls: 'ok' }, { from: t - wg, to: t + wg, cls: 'good' }, { from: t - wp, to: t + wp, cls: 'perfect' }); return z; },
    /* per-bot personality: how much its form swings from attempt to attempt */
    botForm(ev, p) {
      if (!p.cpu) return p.skill || 1;
      if (p.style == null) { const r = ev.rnd(); p.style = r < 0.4 ? 'steady' : r < 0.75 ? 'streaky' : 'gambler'; }
      const sw = p.style === 'steady' ? 0.08 : p.style === 'streaky' ? 0.28 : 0.16;
      return clamp((p.skill || 0.6) + (ev.rnd() - 0.5) * 2 * sw, 0.15, 1);
    }
  };
  return API;
})();

/* ---------- sites ---------- */
const SITES2 = {
  thr: { x: -70, z: 14 },                       // throwing circle, throws go +x
  hj: { bar: 62, z: -18, start: 46 },           // high jump
  pv: { box: 64, z: 18, start: 24 },            // pole vault
  ar: { x: -22, z: -8, tx: 48 }                 // archery: shooting line and target
};
const TJ_BOARD = SITES.lj.board - 11;

(() => {
  const S = World.scene, ctex = World.ctex;
  const run = new THREE.MeshStandardMaterial({ color: 0xa6402c, roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.7 });
  const metal = new THREE.MeshStandardMaterial({ color: 0xb9bec6, metalness: 0.7, roughness: 0.35 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x1f4fa8, roughness: 0.8 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = true; S.add(m); return m; };
  // triple jump board on the long jump runway
  add(new THREE.BoxGeometry(0.2, 0.02, 1.22), white, TJ_BOARD - 0.1, 0.012, SITES.lj.z);
  // throwing circle + cage + toe board
  const T = SITES2.thr;
  add(new THREE.CylinderGeometry(1.35, 1.35, 0.03, 40), new THREE.MeshStandardMaterial({ color: 0x5b5f66, roughness: 0.6 }), T.x, 0.015, T.z);
  add(new THREE.TorusGeometry(1.35, 0.03, 6, 48).rotateX(Math.PI / 2), white, T.x, 0.03, T.z);
  const toe = add(new THREE.BoxGeometry(0.12, 0.1, 1.2), white, T.x + 1.42, 0.05, T.z);
  toe.geometry.computeBoundingBox();
  const netTex = ctex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(30,30,30,0.9)'; g.lineWidth = 2; for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }, 24, 6);
  const net = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 5.5, 28, 1, true, Math.PI * 0.62, Math.PI * 1.76), new THREE.MeshBasicMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.8 }));
  net.position.set(T.x, 2.75, T.z); S.add(net); World.thrCage = net;
  for (let i = 0; i <= 8; i++) { const a = Math.PI * 0.62 + Math.PI * 1.76 * i / 8; add(new THREE.CylinderGeometry(0.05, 0.05, 5.6, 6), metal, T.x + Math.sin(a) * 3.6, 2.8, T.z + Math.cos(a) * 3.6); }
  [15, 20, 50, 60, 70, 80].forEach(d => {
    const t = ctex(128, 64, (g, w, h) => { g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.fillText(d, w / 2, 48); });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.5), new THREE.MeshStandardMaterial({ map: t, transparent: true })); s.position.set(T.x + 1.4 + d, 0.35, T.z - 3.2); S.add(s);
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 5).rotateX(-Math.PI / 2), white); l.position.set(T.x + 1.4 + d, 0.012, T.z); S.add(l);
  });
  // high jump: apron, mat, standards (bar is built per event)
  const H = SITES2.hj;
  add(new THREE.PlaneGeometry(H.bar - H.start + 2, 6).rotateX(-Math.PI / 2), run, (H.start + H.bar) / 2, 0.009, H.z);
  add(new THREE.BoxGeometry(3.6, 0.65, 5.2), blueMat, H.bar + 2.0, 0.325, H.z);
  [-2.1, 2.1].forEach(o => add(new THREE.CylinderGeometry(0.04, 0.04, 2.7, 8), metal, H.bar, 1.35, H.z + o));
  // pole vault: runway, box, mat, standards
  const P = SITES2.pv;
  add(new THREE.PlaneGeometry(P.box - P.start + 1, 1.4).rotateX(-Math.PI / 2), run, (P.box + P.start) / 2, 0.009, P.z);
  add(new THREE.BoxGeometry(0.9, 0.04, 0.6), metal, P.box - 0.45, 0.0, P.z);
  add(new THREE.BoxGeometry(5.5, 0.8, 6), blueMat, P.box + 3.2, 0.4, P.z);
  [-2.4, 2.4].forEach(o => add(new THREE.CylinderGeometry(0.05, 0.05, 6.6, 8), metal, P.box + 0.4, 3.3, P.z + o));
  // archery: shooting line, target boss on a stand, wind flags
  const A = SITES2.ar;
  add(new THREE.PlaneGeometry(0.08, 8).rotateX(-Math.PI / 2), white, A.x + 0.5, 0.012, A.z);
  const face = ctex(256, 256, (g, w, h) => {
    const cols = ['#f4f4f0', '#f4f4f0', '#111', '#111', '#2b78d8', '#2b78d8', '#e23b3b', '#e23b3b', '#ffd23f', '#ffd23f'];
    g.fillStyle = '#d8cfb8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(w / 2, h / 2, (w / 2) * (1 - i / 10), 0, Math.PI * 2); g.fillStyle = cols[i]; g.fill(); g.strokeStyle = i === 2 || i === 3 ? '#555' : '#222'; g.lineWidth = 1; g.stroke(); }
  });
  const boss = add(new THREE.CylinderGeometry(0.75, 0.75, 0.35, 32).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xcfc29e, roughness: 1 }), A.tx + 0.2, 1.3, A.z);
  const tf = new THREE.Mesh(new THREE.CircleGeometry(0.61, 48), new THREE.MeshStandardMaterial({ map: face, roughness: 0.8 }));
  tf.rotation.y = -Math.PI / 2; tf.position.set(A.tx + 0.02, 1.3, A.z); S.add(tf);
  [-0.5, 0.5].forEach(o => { const l = add(new THREE.BoxGeometry(0.08, 2.0, 0.08), new THREE.MeshStandardMaterial({ color: 0x6b4b2a }), A.tx + 0.45, 0.85, A.z + o); l.rotation.z = 0.25; });
  World.windFlags = [];
  [A.x + 18, A.x + 40, A.tx - 4].forEach(x => {
    add(new THREE.CylinderGeometry(0.03, 0.03, 3, 6), metal, x, 1.5, A.z - 3);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), new THREE.MeshStandardMaterial({ color: 0xffd23f, side: THREE.DoubleSide })); f.position.set(x, 2.75, A.z - 3); S.add(f); World.windFlags.push(f);
  });
})();

/* ---------- implements ---------- */
function makeShot() { const m = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.35 })); m.castShadow = true; const g = new THREE.Group(); g.add(m); return g; }
function makeDiscus() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.045, 24), new THREE.MeshStandardMaterial({ color: 0x2a2f38, metalness: 0.5, roughness: 0.4 })); m.castShadow = true; g.add(m); const r = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.008, 6, 24).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.9, roughness: 0.2 })); g.add(r); return g; }
function makeHammer() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshStandardMaterial({ color: 0x4a4e55, metalness: 0.8, roughness: 0.3 })); b.castShadow = true; g.add(b);
  const w = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 1.15, 4).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.8 })); w.position.z = 0.6; g.add(w);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.01, 4, 12), new THREE.MeshStandardMaterial({ color: 0x222222 })); h.position.z = 1.2; g.add(h);
  return g;
}
function makePole() { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 4.6, 6), new THREE.MeshStandardMaterial({ color: 0x1fa3d8, roughness: 0.35, metalness: 0.2 })); c.position.y = 2.3; c.castShadow = true; g.add(c); return g; }
function makeBar(len) { const g = new THREE.Group(); const tex = World.ctex(128, 8, (c, w, h) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#111' : '#f2f2f2'; c.fillRect(i * w / 8, 0, w / 8, h); } }); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex, emissive: 0x333333 })); m.castShadow = true; g.add(m); return g; }
function makeBow() {
  const g = new THREE.Group();
  const limb = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.014, 6, 24, Math.PI * 0.62), new THREE.MeshStandardMaterial({ color: 0x1c2330, metalness: 0.4, roughness: 0.4 }));
  limb.rotation.z = Math.PI - Math.PI * 0.31; limb.position.x = 0.5; g.add(limb);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 0.04), new THREE.MeshStandardMaterial({ color: 0x8a1c1c })); g.add(grip);
  const str = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1.12, 3), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); str.position.x = -0.06; g.add(str);
  return g;
}
function makeArrow() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.75, 5).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x222222 })); g.add(s);
  [0, 1, 2].forEach(i => { const f = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.03), new THREE.MeshStandardMaterial({ color: i ? 0xffffff : 0xe23b3b, side: THREE.DoubleSide })); f.position.x = -0.33; f.rotation.x = i * Math.PI / 3; g.add(f); });
  return g;
}

/* ============================================================
   TRIPLE JUMP: run-up and take-off like the long jump, then press
   ACTION as each foot lands (hop -> step -> jump)
   ============================================================ */
const TJF = [0.37, 0.30, 0.33], tjG = q => 0.6 + 0.4 * q;
/* hop/step timing: the first press after the foot leaves the ground is judged against the landing (u = 1) */
const TJW = { P: 0.06, G: 0.12, O: 0.2, Q: 0.3, U0: 0.3, ULATE: 1.3 };
class TripleJumpEv extends RunupEv {
  constructor(parts, seed, ctx) {
    const L = SITES.lj;
    super(parts, seed, ctx, { key: 'triple', name: 'TRIPLE JUMP', start: L.start, line: TJ_BOARD, z: L.z, vmax: 10.8, optAng: 16, angRate: 45, angMax: 60, k: 0.72, base: 0, overrun: 0.35, camSide: -1, actName: 'JUMP', waitX: L.start - 6, waitZ: L.z + 3.5, waitFace: Math.PI / 2 });
  }
  distance(v, ang) { const a = clamp(ang * 45 / this.optAng, 0, 180) * DEG; return Math.max(1.5, 2.05 * this.k * v * v * Math.max(0.12, Math.sin(2 * a)) / 9.81); }
  quickAtt(p) {
    const r = this.rnd, sk = EB.botForm(this, p);
    const v = this.vmax * clamp(0.87 + 0.11 * sk + (r() - 0.5) * 0.06, 0.6, 1), ang = this.optAng + (r() - 0.5) * 14 * (1.2 - sk);
    const q = () => clamp(1 - Math.abs(r() - 0.5) * (1.4 - sk), 0, 1), g1 = tjG(q()), g2 = tjG(q());
    const d = this.distance(v, ang) * (TJF[0] + TJF[1] * g1 + TJF[2] * g1 * g2) - (0.05 + r() * 0.45 * (1.2 - sk));
    return r() < 0.12 * (1.25 - sk) ? { val: null, ok: false } : { val: +d.toFixed(2), ok: true };
  }
  onBegin(p) {
    this.hud = null; this.combo = 0;
    if (p.brain) { const sk = EB.botForm(this, p); p.brain.angT = this.optAng + (this.rnd() - 0.5) * 14 * (1.2 - sk); p.brain.margin = 0.05 + this.rnd() * 0.45 * (1.2 - sk); p.brain.tjErr = 0.4 * (1.25 - sk); }
    EB.hintOnce(this, p, 'tap' + this.turnN, 'Tap {TAP} in rhythm');
  }
  onRelease(s) { EB.snd('whoosh', 1.1); }
  segLen(f, i) { let m = 1; for (let k = 1; k <= i; k++) m *= tjG(f.q[k]); return TJF[i] * f.d * m; }
  segT(f) { return 0.3 + f.L * 0.062; }
  input(p, kind, down, ts) {
    const s = this.st;
    if (s && s.p === p && s.ph === 'air' && kind === 'act' && down) { if (this.ctx.isOwner(p)) this.tjPress(s); return; }
    if (s && s.p === p && kind === 'act' && down && s.ph === 'run' && this.ctx.isLocalHuman(p)) { EB.snd('tick'); EB.pulse(this.mtr && this.mtr.h && this.mtr.h.el); }
    super.input(p, kind, down, ts);
    if (s && s.p === p && kind === 'tap' && down && s.ph === 'run' && this.ctx.isLocalHuman(p)) this.tapFx(s);
  }
  tapFx(s) {
    // every press: a pulse on the meter, a streak counter while the needle stays in the green
    const n = rhyNeedle(s, this.tt); const inG = n >= RHY.G0 && n <= RHY.G1;
    this.combo = inG ? this.combo + 1 : 0; if (this.combo >= 4) EB.combo(s.p, this.combo);
    if (this.mtr && this.mtr.h) EB.pulse(this.mtr.h.el, 1.02);
  }
  tjPress(s, qq) {
    const f = s.fl; if (!f || f.seg == null || f.seg > 1 || f.q[f.seg + 1] != null || f.sentQ === f.seg) return;
    const u = f.st / this.segT(f);
    if (qq == null) { if (u < TJW.U0) return; qq = clamp(1 - Math.abs(u - 1) / TJW.Q, 0, 1); }
    f.sentQ = f.seg;
    this.ctx.send({ t: 'ex', k: 'tjq', pid: s.p.id, i: f.seg + 1, q: +qq.toFixed(3) });
  }
  msg2(m) {
    if (m.t === 'ex' && m.k === 'tjq') {
      const s = this.st; if (!s || s.p.id !== m.pid || !s.fl) { this.pendQ = m; return; }
      s.fl.q[m.i] = m.q;
      const g = m.q >= 1 - TJW.P / TJW.Q ? 'perfect' : m.q >= 1 - TJW.G / TJW.Q ? 'great' : m.q >= 1 - TJW.O / TJW.Q ? 'good' : 'miss';
      EB.judge(s.p, g); if (this.mtr) this.mtr.flash(g);
      return;
    }
    if (m.t === 'rel') {
      const s = this.st; if (!s || s.p.id !== m.pid || s.fl) return;
      s.ph = 'air'; s.fl = { x0: m.x, v: m.v, ang: m.ang, d: m.d, meas: m.meas, foul: m.foul, t: 0 }; s.x = m.x; this.rec.mark('rel'); this.onRelease(s);
      const err = Math.abs(m.ang - this.optAng), g = m.foul ? 'foul' : EB.grade(err, 2, 4, 7);
      EB.judge(s.p, g); if (this.mtr) this.mtr.flash(g);
      if (g === 'perfect' || g === 'great') EB.hitstop(g === 'perfect' ? 80 : 50);
      EB.dust(m.x, 0, this.z, 6, 0xb5654a, { speed: 1, size: 0.25, life: 0.8 });
      return;
    }
    super.msg2(m);
  }
  update(dt) {
    // RunupEv drives the run-up; the HUD here is ours (meter + one short line)
    const c = this.card; this.card = null; super.update(dt); this.card = c;
    const s = this.st; if (!s || !c) return;
    const p = s.p, me = this.ctx.isLocalHuman(p);
    let want = s.ph === 'hold' ? 'ang' : (s.ph === 'ready' || s.ph === 'run') ? 'rhy' : (s.ph === 'air' && s.fl && !s.fl.landed && s.fl.seg != null && s.fl.seg < 2) ? 'hop' : null;
    if (want !== this.hud) {
      this.hud = want;
      if (want === 'rhy') EB.meter(this, { kind: 'needle', zones: EB.rhyZones(), label: 'Rhythm' });
      else if (want === 'ang') EB.meter(this, { kind: 'arc', zones: EB.targetZones(this.optAng / 90, 2 / 90, 4 / 90, 7 / 90), label: 'Angle' });
      else if (want === 'hop') EB.meter(this, { kind: 'needle', zones: EB.targetZones((1 - 0.55) / 0.8, TJW.P / 0.8, TJW.G / 0.8, TJW.O / 0.8), label: 'Land' });
      else if (this.mtr) { this.mtr.destroy(); this.mtr = null; }
    }
    const M = this.mtr;
    if (want === 'rhy' && M) { M.set(s.needle || 0).value((s.v * 3.6).toFixed(0) + ' km/h'); const left = this.line - s.x; c.status(s.ph === 'ready' ? '' : left > 0 ? left.toFixed(1) + ' m' : '<b style="color:#ff7070">Over!</b>'); if (left < 9 && s.ph === 'run') EB.hintOnce(this, p, 'hold' + this.turnN, 'Hold {ACTION} · release at 16°'); }
    else if (want === 'ang' && M) { M.set(clamp(s.ang / 90, 0, 1)).value(s.ang.toFixed(0) + '°'); c.status(''); }
    else if (want === 'hop' && M) { const f = s.fl, u = f.st / this.segT(f); M.set(clamp((u - 0.55) / 0.8, 0, 1)).label(f.seg === 0 ? 'Hop' : 'Step'); c.status(''); if (me) EB.hintOnce(this, p, 'hop' + this.turnN, '{ACTION} as the foot lands'); }
    c.speed((s.v * 3.6).toFixed(0) + ' km/h');
    if (s.fl && s.fl.landed) c.status(s.fl.foul ? '<b style="color:#ff7070">Foul</b>' : `<b>${s.fl.meas.toFixed(2)} m</b>`);
  }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    if (f.seg == null) { f.seg = 0; f.q = [1, null, null]; f.sx = f.x0; f.st = 0; f.L = this.segLen(f, 0); if (this.pendQ && this.pendQ.pid === s.p.id) { f.q[this.pendQ.i] = this.pendQ.q; this.pendQ = null; } }
    if (f.landed) {
      f.lt += dt; ath.g.position.y = 0;
      if (f.lt > 0.9) EB.mood(ath, dt, !f.foul); else ath.blendTo(POSES.ljLand, dt, 3);
      EB.cam(f.xe - 1, 2.6, this.z - 6, f.xe - 0.5, 0.4, this.z, 2, 45);
      return;
    }
    f.st += dt;
    const i = f.seg, T = this.segT(f), u = f.st / T, uu = Math.min(u, 1);
    const H = [0.5, 0.38, 0.85][i] * clamp(f.v / 10, 0.5, 1.1) * (i === 2 ? 0.6 + 0.4 * Math.sin(clamp(f.ang * 45 / 16, 0, 90) * DEG) : 1);
    const x = f.sx + f.L * uu;
    ath.g.position.set(x, 4 * H * uu * (1 - uu), this.z);
    if (i < 2) ath.blendTo(u >= 0.92 ? POSES.tjStep : POSES.tjHop, dt, 9); else ath.blendTo(u < 0.65 ? POSES.ljAir : POSES.ljLand, dt, u < 0.65 ? 7 : 10);
    EB.cam(x - 2.5, 2.2, this.z - 7.5, x + 2, 0.8, this.z, 4, 45);
    if (i < 2) {
      const owned = this.ctx.isOwner(s.p);
      if (owned && f.q[i + 1] == null && f.sentQ !== i) {
        if (s.p.brain) { if (f.aim == null) f.aim = 1 + (this.rnd() - 0.5) * (s.p.brain.tjErr || 0.3); if (u >= f.aim) this.tjPress(s); }
        if (u >= TJW.ULATE) this.tjPress(s, 0);
      }
      if (!owned && u > 3 && f.q[i + 1] == null) f.q[i + 1] = 0.5;
      if (u >= 1 && !f.thud) { f.thud = true; Audio2.tap(); EB.dust(x, 0, this.z, 4, 0xb5654a, { speed: 0.8, size: 0.22, life: 0.7 }); EB.shake(0.05, 0.12); }
      if (u >= 1 && f.q[i + 1] != null) { f.seg++; f.sx = x; f.st = 0; f.L = this.segLen(f, f.seg); f.aim = null; f.thud = false; }
    } else if (u >= 1) {
      f.landed = true; f.lt = 0; f.xe = x;
      // landing short of the sand is a foul (and never a negative mark)
      if (!f.foul && x < SITES.lj.pitA - 0.3) { f.foul = true; f.meas = null; }
      if (!f.foul) f.meas = +(x - this.line).toFixed(2);
      if (x > SITES.lj.pitA - 0.3) {
        World.puff.burst(x, 0, this.z); Audio2.sand();
        EB.dust(x, 0, this.z, 12, 0xe0c28f, { speed: 1.6, size: 0.35, dx: 1 }); EB.shards(x, 0.05, this.z, 16, 0xd9bd86, { speed: 2.2, size: 0.025, dx: 1 });
        const mk = EB.mark(x - 0.2, this.z, 0x9c7b4a, 0.45, 0.3, 0.5); this.objs.push(mk);
      }
      EB.shake(0.22, 0.25); EB.snd('impact', 0.6);
      this.finishAttempt(s, f.foul ? 'FOUL' : f.meas.toFixed(2) + ' m', !f.foul);
    }
  }
  replayAtt(s) {
    const R = this.rec, a = s.p.ath;
    Replay.play(R, R.marks.rel - 0.6, R.marks.land + 0.25, 0.55, u => ({ p: V3(a.g.position.x - 3 + u * 2, 1.2, this.z - 7.5), l: V3(a.g.position.x + 1, a.g.position.y + 0.8, this.z), fov: 42 }), null);
  }
  dispose() { super.dispose(); if (this.mtr) this.mtr.destroy(); EB.free(this.objs); }
}

/* ============================================================
   THROWS from the circle: shot put (mash), discus + hammer (spin in
   rhythm), then ACTION when the swinging angle needle is in the green
   ============================================================ */
const THR_PH = ['ready', 'build', 'aim', 'rel', 'air'];
/* spin/glide speed from the rhythm needle: green = full speed, too fast = you lose balance */
function spinSpeed(s, n, dt, k) {
  let vT, ev = null;
  if (n < RHY.G0) { vT = 0.93 * Math.pow(n / RHY.G0, 1.25); s.over = Math.max(0, s.over - dt * 2); }
  else if (n <= RHY.G1) { const c = 1 - Math.abs((n - (RHY.G0 + RHY.G1) / 2) / ((RHY.G1 - RHY.G0) / 2)); vT = 0.965 + 0.035 * c; s.over = Math.max(0, s.over - dt * 2); }
  else { vT = 0.8; s.over += dt; if (s.over > 0.8) { s.stumble = 0.6; s.v *= 0.7; s.over = 0; ev = 'stumble'; } }
  if (s.stumble > 0) { s.stumble -= dt; vT = Math.min(vT, s.v * 0.85); }
  s.v += (vT - s.v) * (1 - Math.exp(-k * dt));
  return ev;
}
const THR_W = { P: 2.5, G: 5, O: 9 };       // angle windows (degrees) around the best release angle
class ThrowEv extends RunupEv {
  constructor(parts, seed, ctx, cfg) {
    const T = SITES2.thr;
    super(parts, seed, ctx, Object.assign({ start: T.x - 1, line: T.x + 1.4, z: T.z, vmax: 1, angRate: 0, angMax: 90, overrun: 99, camSide: -1, waitX: T.x + 3, waitZ: T.z + 5, waitFace: Math.PI / 2, base: 0 }, cfg));
    this.T = T;
    this.imp = cfg.kind === 'shot' ? makeShot() : cfg.kind === 'discus' ? makeDiscus() : makeHammer();
    World.scene.add(this.imp); this.objs.push(this.imp); this.extras.push(this.imp);
    this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3();
    World.thrCage.visible = cfg.kind !== 'shot';
    this.trailFx = EB.trail(this.imp.children[0] || this.imp, cfg.kind === 'shot' ? 0xffc46b : cfg.kind === 'discus' ? 0x9fd8ff : 0xffe08a, { width: cfg.kind === 'hammer' ? 0.09 : 0.07, n: 30 });
    this.trailFx.stop();
    this.spinK = cfg.kind === 'shot' ? 1.5 : cfg.kind === 'discus' ? 1.2 : 1.0;
  }
  dispose() { super.dispose(); World.thrCage.visible = true; this.trailFx.dispose(); if (this.mtr) this.mtr.destroy(); EB.free(this.objs); }
  distance(Q, ang) { const v = this.v0 + (this.v1s - this.v0) * clamp(Q, 0, 1), a = clamp(ang * 45 / this.optAng, 0, 89) * DEG; return Math.max(1, this.kd * v * v * Math.sin(2 * a) / 9.81 + this.base); }
  quickAtt(p) {
    const r = this.rnd, sk = EB.botForm(this, p);
    const Q = clamp(0.8 + 0.15 * sk + (r() - 0.5) * 0.08, 0.3, 1), ang = this.optAng + (r() - 0.5) * 22 * (1.2 - sk);
    const foul = r() < 0.1 * (1.25 - sk) || ang < 8 || ang > 72;
    return foul ? { val: null, ok: false } : { val: +this.distance(Q, ang).toFixed(2), ok: true };
  }
  lineup() { super.lineup(); }
  beginAttempt(p, m) {
    this.lineup();
    const T = this.T, s = this.st = { p, ph: 'ready', P: 0, Q: 0, m: 0, a: -Math.PI / 2, bt: 0, at: 0, x: T.x, fl: null, kick: 0 };
    rhyReset(s);
    this.rec = new Rec([p.ath], this.extras);
    p.ath.g.position.set(T.x - 0.9, 0, T.z); p.ath.face(-Math.PI / 2); p.ath.setPose(POSES.ready);
    this.imp.visible = true; this.imp.rotation.set(0, 0, 0); this.trailFx.stop(); this.trailFx.reset();
    this.hud = null; this.combo = 0;
    if (p.brain) { const sk = EB.botForm(this, p); p.brain.k = 0.95 + 0.1 * sk; p.brain.aimM = clamp(this.optAng / 80 + (this.rnd() - 0.5) * 0.22 * (1.2 - sk), 0.05, 0.95); }
    EB.hintOnce(this, p, 'spin', this.kind === 'shot' ? 'Tap {TAP} in rhythm to glide' : 'Tap {TAP} in rhythm to spin');
    World.camTo(V3(T.x + 2.2, 1.9, T.z - 2.2), V3(T.x - 0.6, 1.1, T.z), 2, 50);
  }
  toBuild(s) { s.ph = 'build'; s.bt = 0; }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap') {
      if (s.ph === 'ready') { if (this.tt < 0.6 || Cine.active) return; this.toBuild(s); }
      if (s.ph === 'build') {
        rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002)); s.kick = 1;
        if (this.ctx.isLocalHuman(p)) {
          Audio2.tap();
          const n = rhyNeedle(s, this.tt), inG = n >= RHY.G0 && n <= RHY.G1;
          this.combo = inG ? this.combo + 1 : 0; if (this.combo >= 4) EB.combo(p, this.combo);
          if (this.mtr && this.mtr.h) EB.pulse(this.mtr.h.el, 1.02);
        }
      }
    } else if (kind === 'act') {
      if (s.ph === 'aim') this.release(s);
      else if (this.ctx.isLocalHuman(p)) EB.snd('tick');
    }
  }
  release(s, late) {
    if (s.ph !== 'aim') return; s.ph = 'rel';
    const ang = s.m * 80, foul = !!late || ang < 8 || ang > 72, d = late ? 2 : this.distance(s.Q, ang);
    this.ctx.send({ t: 'rel', pid: s.p.id, x: this.T.x + 1.4, v: +s.Q.toFixed(3), ang: +ang.toFixed(2), d: +d.toFixed(3), meas: foul ? null : +d.toFixed(2), foul });
  }
  onRelease(s) { EB.snd('whoosh', this.kind === 'shot' ? 0.8 : 1.3); s.fl.side = (this.rnd() < 0.5 ? -1 : 1); }
  msg2(m) {
    if (m.t === 'rel') {
      const s = this.st; if (!s || s.p.id !== m.pid || s.fl) return;
      s.ph = 'air'; s.fl = { x0: m.x, v: m.v, ang: m.ang, d: m.d, meas: m.meas, foul: m.foul, t: 0 }; s.x = m.x; this.rec.mark('rel'); this.onRelease(s);
      const g = m.foul ? 'foul' : EB.grade(m.ang - this.optAng, THR_W.P, THR_W.G, THR_W.O);
      EB.judge(s.p, g); if (this.mtr) this.mtr.flash(g);
      if (g === 'perfect') { EB.hitstop(90); EB.slowmo(0.45, 0.7); } else if (g === 'great') EB.hitstop(55);
      return;
    }
    super.msg2(m);
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), T = this.T;
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned) {
      if (p.brain) {
        if (s.ph === 'ready' && this.tt > 1.0) { this.toBuild(s); p.brain.reset(this.tt); }
        if (s.ph === 'build') for (const tt of p.brain.taps(this.tt, dt)) { rhyTap(s, tt); s.kick = 1; }
        if (s.ph === 'aim' && s.at > 0.3 && Math.abs(s.m - p.brain.aimM) < 0.03) this.release(s);
      }
      if (s.ph === 'ready' && this.tt > 12) this.toBuild(s);
      if (s.ph === 'build') {
        s.bt += dt;
        s.needle = rhyNeedle(s, this.tt);
        if (spinSpeed(s, s.needle, dt, this.spinK)) { if (this.mtr) this.mtr.flash('miss'); if (this.ctx.isLocalHuman(p)) { EB.judge(p, 'miss', 'Too fast'); this.combo = 0; } Audio2.ooh(); }
        s.Q = clamp(s.v, 0, 1);
        if (s.bt >= this.buildT) { s.ph = 'aim'; s.at = 0; EB.hintOnce(this, p, 'aim', '{ACTION} at the gold'); }
      } else if (s.ph === 'aim') {
        // a slower needle at full speed than before: 0..80° and back in ~1.1-1.6 s
        s.at += dt; const per = 1.6 - 0.5 * s.Q, k = (s.at / per) % 2; s.m = k < 1 ? k : 2 - k;
        if (s.at > per * 4) this.release(s, true);
      }
    }
    s.kick = Math.max(0, s.kick - dt * 6);
    // animation
    const P = POSES;
    if (s.ph === 'ready') { ath.blendTo(this.kind === 'shot' ? P.shotHold : P.ready, dt, 4); ath.g.rotation.y = -Math.PI / 2; }
    else if (s.ph === 'build' || s.ph === 'aim' || s.ph === 'rel') {
      const u = clamp(s.bt / this.buildT, 0, 1);
      if (this.kind === 'shot') { ath.g.position.x = T.x - 0.9 + 1.1 * u * u; ath.g.rotation.y = -Math.PI / 2; ath.blendTo(P.shotCrouch, dt, 5); ath.g.position.y = s.ph !== 'build' ? Math.sin(this.t * 9) * 0.01 : -0.03 * s.kick; }
      else { s.a += (1.0 + 2.2 * s.Q + 0.8 * s.kick) * Math.PI * 2 * (this.kind === 'hammer' ? 0.55 : 0.45) * dt; ath.g.rotation.y = s.a; ath.g.position.x = T.x - 0.9 + 0.7 * u; ath.blendTo(this.kind === 'hammer' ? P.hamSpin : P.discSpin, dt, 6); }
    } else this.flight(s, dt);
    this.carry(s);
    if (s.ph !== 'air') EB.cam(T.x + 2.2, 1.9 - 0.15 * s.Q, T.z - 2.2, T.x - 0.6, 1.1, T.z, 2, 50 - 4 * s.Q);
    this.hudUpdate(s);
  }
  hudUpdate(s) {
    const c = this.card; if (!c) return;
    const want = s.ph === 'ready' || s.ph === 'build' ? 'spin' : s.ph === 'aim' || s.ph === 'rel' ? 'ang' : null;
    if (want !== this.hud) {
      this.hud = want;
      if (want === 'spin') EB.meter(this, { kind: 'needle', zones: EB.rhyZones(), label: this.kind === 'shot' ? 'Glide' : 'Spin' });
      else if (want === 'ang') EB.meter(this, { kind: 'arc', zones: EB.targetZones(this.optAng / 80, THR_W.P / 80, THR_W.G / 80, THR_W.O / 80, [{ from: 0, to: 8 / 80, cls: 'foul' }, { from: 72 / 80, to: 1, cls: 'foul' }]), label: 'Angle' });
      else if (this.mtr) { this.mtr.destroy(); this.mtr = null; }
    }
    const M = this.mtr;
    c.speed(Math.round(s.Q * 100) + '%');
    if (want === 'spin' && M) { M.set(s.needle || 0).value(Math.round(s.Q * 100) + '%'); c.status(''); }
    else if (want === 'ang' && M) { M.set(s.m).value((s.m * 80).toFixed(0) + '°'); c.status(''); }
    else if (s.fl) c.status(s.fl.landed ? (s.fl.foul ? '<b style="color:#ff7070">Foul</b>' : `<b>${s.fl.meas.toFixed(2)} m</b>`) : '');
  }
  carry(s) {
    const ath = s.p.ath, I = this.imp;
    if (s.ph === 'air' && s.fl && s.fl.init) return;
    if (this.kind === 'hammer') {
      if (s.ph === 'ready') { I.position.set(ath.g.position.x - 1.3, 0.06, this.T.z); I.rotation.set(0, Math.PI / 2, 0); return; }
      ath.handPos(true, this.v1); ath.handPos(false, this.v2); this.v1.add(this.v2).multiplyScalar(0.5);
      const a = ath.g.rotation.y, r = 1.75;
      I.position.set(ath.g.position.x + Math.sin(a) * r, 0.25 + 0.95 * (0.5 + 0.5 * Math.sin(a + 1.2)), ath.g.position.z + Math.cos(a) * r);
      I.lookAt(this.v1);
      // the head of the hammer leaves a streak once it is really flying round
      if (s.ph === 'build' && s.Q > 0.55 && !this.trailFx.r.on) this.trailFx.start(); else if (s.ph === 'ready') this.trailFx.stop();
    } else { ath.handPos(false, this.v1); I.position.copy(this.v1); if (this.kind === 'discus') I.rotation.set(0, 0, 0.2); }
  }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath, I = this.imp, T = this.T; if (!f) return;
    if (!f.init) { this.carry(s); f.init = true; f.p0 = I.position.clone(); ath.g.rotation.y = Math.PI / 2; f.t = 0; if (!this.trailFx.r.on) this.trailFx.start(); }
    f.t += dt;
    const relPose = this.kind === 'shot' ? POSES.shotPut : this.kind === 'discus' ? POSES.discThrow : POSES.hamThrow;
    if (f.landed && f.lt > 0.6 && f.t >= 0.45) EB.mood(ath, dt, !f.foul); else ath.blendTo(f.t < 0.45 ? relPose : POSES.ready, dt, f.t < 0.45 ? 12 : 4);
    const dd = f.foul ? Math.min(f.d, 25) : f.d, TT = 0.8 + dd / 30, u = clamp(f.t / TT, 0, 1);
    const H = clamp(dd * Math.tan(clamp(f.ang, 5, 70) * DEG) / 4, 0.4, 28);
    const lx = T.x + 1.4 + dd, lz = T.z + (f.foul ? f.side * dd * 0.55 : 0);
    const x = f.p0.x + (lx - f.p0.x) * u, y = f.p0.y * (1 - u) + 4 * H * u * (1 - u), z = f.p0.z + (lz - f.p0.z) * u;
    if (!f.landed) {
      I.position.set(x, Math.max(0.06, y), z);
      if (this.kind === 'discus') { I.rotation.y += dt * 25; I.rotation.z = 0.2 - 0.25 * u; }
      if (this.kind === 'hammer') I.lookAt(x - 1, y + (u < 0.5 ? -0.3 : 0.3), z);
      if (x > T.x + 7) EB.cam(x - 9, y + 3, T.z - 11, x + 2, y * 0.75, z, 3.5, 46); else EB.cam(T.x - 0.8, 1.9, T.z - 1.4, x + 6, y, z, 4, 50);
      if (u >= 1) {
        f.landed = true; f.lt = 0; I.position.y = 0.06; this.trailFx.stop();
        const heavy = this.kind === 'discus' ? 0.4 : 1;
        World.puff.burst(x, 0, z, 0x6b5a3a); Audio2.thud(); EB.snd('impact', 0.5 + 0.5 * heavy);
        EB.dust(x, 0, z, Math.round(8 + 6 * heavy), 0x8a7550, { speed: 1.3, size: 0.4, dx: 1.2 });
        EB.shards(x, 0.05, z, Math.round(10 + 10 * heavy), [0x3f7a2c, 0x5a4630, 0x2f5e22], { speed: 2.6 * heavy + 1, size: 0.03, dx: 1.5 });
        EB.ring(x, 0.03, z, 0xffffff, { r1: 1.8 * heavy + 0.6, life: 0.45, alpha: 0.6 });
        EB.shake(0.1 + 0.22 * heavy, 0.25);
        this.objs.push(EB.mark(x, z, 0x2c2214, 0.22 + 0.12 * heavy, 0.16 + 0.08 * heavy, 0.7));
        if (!f.foul) { const fl = new THREE.Group(); const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0xffffff })); pole.position.y = 0.6; fl.add(pole); const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.28), new THREE.MeshStandardMaterial({ color: s.p.color, side: THREE.DoubleSide })); flag.position.set(0.2, 1.05, 0); fl.add(flag); fl.position.set(x, 0, z + 0.5); World.scene.add(fl); this.objs.push(fl); }
        else EB.judge(s.p, 'foul', 'Out');
        this.finishAttempt(s, f.foul ? 'OUT' : f.meas.toFixed(2) + ' m', !f.foul);
      }
    } else { f.lt += dt; EB.cam(I.position.x - 3, 2.6, I.position.z - 7, I.position.x, 0.4, I.position.z, 2, 45); }
  }
  replayAtt(s) {
    const R = this.rec, t0 = R.marks.rel, I = this.imp, T = this.T;
    Replay.play(R, t0 - 1.2, t0 + 1.6, 0.45, u => u < 0.5
      ? { p: V3(T.x + 2.3, 1.3, T.z - 1.9), l: V3(T.x - 0.3, 1.2, T.z), fov: 46 }
      : { p: V3(I.position.x - 5, I.position.y + 1.5, T.z - 5), l: V3(I.position.x + 1, I.position.y, I.position.z), fov: 44 }, null);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || s.ph === 'air') return {}; return { [s.p.id]: [THR_PH.indexOf(s.ph), +s.Q.toFixed(3), +s.m.toFixed(3), +s.bt.toFixed(2), +(s.needle || 0).toFixed(2)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || s.ph === 'air') return; s.ph = THR_PH[a[0]] || s.ph; s.Q = a[1]; s.m = a[2]; s.bt = a[3]; s.needle = a[4]; }
}

/* ============================================================
   HIGH JUMP + POLE VAULT: the bar goes up; 3 tries per height.
   Run in rhythm, press ACTION on the take-off mark.
   ============================================================ */
const HJ_LADDER = [1.90, 2.00, 2.08, 2.15, 2.20, 2.25, 2.30, 2.34, 2.38, 2.42, 2.46, 2.50];
const PV_LADDER = [4.80, 5.10, 5.35, 5.55, 5.70, 5.82, 5.92, 6.00, 6.08, 6.15, 6.22];
const BAR_PH = ['ready', 'run', 'wait', 'air', 'done'];
const BAR_W = { P: 0.15, G: 0.35, O: 0.6, Q: 1.1 };   // take-off windows (m from the mark) and quality falloff
class BarEv extends TurnEv {
  constructor(parts, seed, ctx, cfg) {
    super(parts, seed, ctx);
    Object.assign(this, cfg); this.actName = 'TAKE OFF';
    this.objs = []; this.extras = []; this.hIdx = 0; this.queue = [];
    parts.forEach(p => { p.fails = 0; p.out = false; p.clr = -1; p.nA = 0; p.tot = 0; p.lastOk = null; });
    this.bar = makeBar(this.pv ? 4.9 : 4.3); World.scene.add(this.bar); this.objs.push(this.bar); this.extras.push(this.bar);
    if (this.pv) { this.pole = makePole(); World.scene.add(this.pole); this.objs.push(this.pole); this.extras.push(this.pole); }
    this.setBar(this.ladder[0]);
    this.v1 = new THREE.Vector3();
    // the take-off zone painted on the runway: good / great / perfect stripes and a white mark
    const zone = (w, col, op, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, this.pv ? 1.3 : 2.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, depthWrite: false })); m.position.set(this.mark, y, this.z); m.renderOrder = 2; World.scene.add(m); this.objs.push(m); return m; };
    this.zoneMs = [zone(BAR_W.O, 0x3ed37a, 0.16, 0.013), zone(BAR_W.G, 0x3ed37a, 0.22, 0.014), zone(BAR_W.P, 0xffd34d, 0.5, 0.015), zone(0.03, 0xffffff, 0.9, 0.016)];
    this.zoneMs.forEach(m => m.visible = false);
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen(this.name, parts.map(p => [p.name, '']), 'The bar goes up - 3 tries per height');
    World.camTo(V3(this.barX - 6, 2.4, this.z - 9), V3(this.barX, 1.5, this.z), 2, 45); World.camSnap();
    this.playIntro({ x: this.barX, z: this.z, a0: -1.6, sub: '3 tries per height · last one standing',
      sweep: { fov: 34, p0: V3(this.barX + 5, 0.8, this.z - 4), p1: V3(this.barX + 3, 1.2, this.z - 3), l0: V3(this.barX, this.bar.position.y, this.z), l1: V3(this.barX - 2, this.bar.position.y, this.z) },
      wide: { fov: 40, p0: V3(this.start - 6, 2.6, this.z - 5), p1: V3(this.start - 4, 2.2, this.z - 4), l0: V3(this.start + 2, 1.0, this.z + 3), l1: V3(this.start + 2, 1.1, this.z + 3) } });
  }
  setBar(h) { this.bar.position.set(this.barX, h, this.z); this.bar.rotation.set(0, 0, 0); this.barFall = null; }
  nextTurn() {
    for (let guard = 0; guard < 40; guard++) {
      if (this.queue.length) return this.queue.shift();
      if (this.hIdx >= this.ladder.length) return null;
      const h = this.ladder[this.hIdx];
      const need = this.parts.filter(p => !p.out && p.clr < this.hIdx && p.clr === this.hIdx - 1);
      if (need.length) { this.queue = need.map(p => ({ pid: p.id, n: p.nA++, kg: h })); continue; }
      const up = this.parts.filter(p => !p.out && p.clr === this.hIdx);
      if (!up.length) return null;
      this.hIdx++;
    }
    return null;
  }
  turnLabel(m) { const p = this.part(m.pid); return m.kg.toFixed(2) + ' m · try ' + ((p && p.fails || 0) + 1) + ' of 3'; }
  sideVal(p) { return (p.best ? p.best.toFixed(2) : '-') + ' ' + '✖'.repeat(p.fails || 0) + (p.out ? ' out' : ''); }
  recordAtt(p, m) {
    const hi = this.ladder.indexOf(m.kg);
    if (m.ok) { p.clr = Math.max(p.clr, hi); p.best = Math.max(p.best || 0, m.kg); p.fails = 0; }
    else { p.fails = (p.fails || 0) + 1; p.tot = (p.tot || 0) + 1; if (p.fails >= 3) p.out = true; }
  }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.best || null, note: p.best ? '' : 'NM', att: (p.tot || 0) + ' miss', tie: -(p.tot || 0) })); }
  delayFor(m) { return m.ok ? 4600 : 2400; }
  botMax(p) { return this.pv ? 5.05 + 0.95 * p.skill : 2.02 + 0.33 * p.skill; }
  quickAtt(p, nx) { const kg = nx.kg, ok = this.botMax(p) + (this.rnd() - 0.5) * (this.pv ? 0.36 : 0.12) >= kg; return { kg, val: ok ? kg : null, ok }; }
  skipText(m) { return m.kg.toFixed(2) + ' m ' + (m.ok ? 'CLEAR' : 'MISS'); }
  clearance(v, q) { const k = Math.pow(clamp(v / this.vmax, 0, 1.05), 1.5) * (0.5 + 0.5 * q); return this.pv ? 4.3 + 1.95 * k : 1.5 + 1.0 * k; }
  lineup() {
    this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.start - 4 + (i % 4) * 1.1, 0, this.z + 3.2 + Math.floor(i / 4) * 1.1); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; p.ath.g.rotation.z = 0; p.ath.pose.pitch = 0; p.ath.apply(); });
  }
  beginAttempt(p, m) {
    this.lineup();
    const s = this.st = { p, kg: m.kg, ph: 'ready', x: this.start, v: 0, fl: null, netX: this.start, netV: 0, netT: 0 };
    this.hud = null; this.combo = 0; this.zoneMs.forEach(z => z.visible = true);
    EB.hintOnce(this, p, 'run' + this.hIdx + '_' + (p.fails || 0), 'Tap {TAP} in rhythm · {ACTION} on the mark');
    rhyReset(s);
    this.setBar(m.kg);
    p.ath.g.position.set(this.start, 0, this.z); p.ath.face(Math.PI / 2); p.ath.setPose(POSES.ready);
    this.rec = new Rec([p.ath], this.extras);
    if (p.brain) { p.brain.reset(1.2); const sk = EB.botForm(this, p); p.brain.k = 0.96 + 0.06 * sk; p.brain.tk = this.mark + (this.rnd() - 0.5) * 1.3 * (1.25 - sk); }
    World.drawScreen(this.name, this.parts.map(q => [q.name, q.best ? q.best.toFixed(2) + ' m' : '-', q === p ? '#ffd34d' : '#fff']), p.name + ' - ' + m.kg.toFixed(2) + ' m');
  }
  input(p, kind, down, ts) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap' && (s.ph === 'ready' || s.ph === 'run')) {
      if (s.ph === 'ready' && (this.tt < 0.6 || Cine.active)) return; s.ph = 'run'; rhyTap(s, Math.max(tapTime(this, this.tt, ts), s.lastTap + 0.002));
      if (this.ctx.isLocalHuman(p)) { Audio2.tap(); const n = rhyNeedle(s, this.tt), inG = n >= RHY.G0 && n <= RHY.G1; this.combo = inG ? this.combo + 1 : 0; if (this.combo >= 4) EB.combo(p, this.combo); if (this.mtr && this.mtr.h) EB.pulse(this.mtr.h.el, 1.02); }
    }
    else if (kind === 'act' && s.ph === 'run') {
      if (s.x > this.mark - 4) this.takeoff(s);
      else if (this.ctx.isLocalHuman(p)) { EB.snd('tick'); if (this.mtr) this.mtr.flash('miss'); }      // too early: no penalty, just a nudge
    }
  }
  takeoff(s, balk) {
    if (s.ph !== 'run') return; s.ph = 'wait';
    // forgiving near the mark, still clearly worse the further off you are
    const q = balk ? 0 : clamp(1 - Math.pow(Math.abs(s.x - this.mark) / BAR_W.Q, 1.6), 0, 1);
    const H = this.clearance(s.v, q) + (this.rnd() - 0.5) * 0.04, ok = !balk && H >= s.kg;
    this.ctx.send({ t: 'ex', k: 'jump', pid: s.p.id, x: +s.x.toFixed(3), v: +s.v.toFixed(3), q: +q.toFixed(3), H: +H.toFixed(3), ok, balk: balk ? 1 : 0 });
  }
  msg2(m) {
    if (m.t !== 'ex' || m.k !== 'jump') return;
    const s = this.st; if (!s || s.p.id !== m.pid || s.fl) return;
    s.ph = 'air'; s.x = m.x; s.fl = { x0: m.x, v: m.v, q: m.q, H: m.H, ok: m.ok, balk: m.balk, t: 0 }; this.rec.mark('rel');
    const g = m.balk ? 'foul' : m.q >= 0.95 ? 'perfect' : m.q >= 0.8 ? 'great' : m.q >= 0.5 ? 'good' : 'miss';
    EB.judge(s.p, g, m.balk ? 'No jump' : null); if (this.mtr) this.mtr.flash(g);
    if (!m.balk) { EB.dust(m.x, 0, this.z, 5, 0xb5654a, { speed: 0.9, size: 0.25, life: 0.7 }); if (g === 'perfect') EB.hitstop(70); if (this.pv) EB.snd('impact', 0.35); }
    this.zoneMs.forEach(z => z.visible = false);
    EB.snd('whoosh', 1);
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    const s = this.st; if (!s) return;
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p);
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned && (s.ph === 'ready' || s.ph === 'run')) {
      if (p.brain && this.tt > 1.0) {
        if (s.ph === 'ready') { s.ph = 'run'; p.brain.reset(this.tt); }
        for (const tt of p.brain.taps(this.tt, dt)) rhyTap(s, tt);
        if (s.x >= p.brain.tk) this.takeoff(s);
      }
      if (s.ph === 'run') { s.needle = rhyNeedle(s, this.tt); const r = rhySpeed(s, s.needle, this.vmax, dt); if (r.ev && this.card) { this.card.flash(); Audio2.ooh(); } }
      s.x += s.v * dt;
      if (s.ph === 'run' && s.x > this.mark + 0.9) this.takeoff(s, true);
    } else if (!owned && (s.ph === 'ready' || s.ph === 'run')) {
      const age = Math.min(0.5, performance.now() / 1000 - s.netT);
      s.x += (s.netX + s.netV * age - s.x) * Math.min(1, dt * 8); s.v = s.netV;
    } else if (s.ph === 'wait') s.x += s.v * dt * 0.3;
    // bar falling
    if (this.barFall) { const b = this.barFall, fl = this.pv ? 0.85 : 0.7; b.v -= 9.8 * dt; this.bar.position.y += b.v * dt; if (this.bar.position.y < fl) { this.bar.position.y = fl; if (b.v < -1.5) { b.v *= -0.3; Audio2.hurdle(); } else b.v = 0; } if (this.bar.position.y > fl + 0.01) { this.bar.rotation.x += dt * 2; this.bar.position.x += dt * 0.6; } }
    // animation
    if (s.ph === 'ready') { ath.blendTo(this.pv ? POSES.pvCarry : POSES.ready, dt, 4); }
    else if (s.ph === 'run' || s.ph === 'wait') {
      ath.g.position.x = s.x; ath.g.position.y = 0;
      ath.run(dt, Math.max(s.v, 0.5), clamp(1 - (s.x - this.start) / 15, 0, 1) * 0.3);
      if (this.pv) { const tp = ath.pose; tp.shL = 0.5; tp.elL = 1.3; tp.shR = 0.3; tp.elR = 1.5; tp.saL = 0.2; tp.saR = 0.2; ath.apply(); }
      const left = this.mark - s.x;
      World.camTo(left > 6 ? V3(s.x - 5, 1.9, this.z - 2.2) : V3(s.x - 4, 2.3, this.z - 6.5), left > 6 ? V3(s.x + 7, 1.2, this.z) : V3(this.barX, this.pv ? 3 : 1.5, this.z), 4, 50);
    } else if (s.ph === 'air' || s.ph === 'done') this.flight(s, dt);
    if (this.pv) this.carryPole(s);
    // HUD: rhythm meter on the run-up, then the take-off window as the mark comes up
    const c = this.card;
    if (c) {
      const left = this.mark - s.x;
      const want = (s.ph === 'ready' || s.ph === 'run') ? (left > 4.2 ? 'rhy' : 'tk') : null;
      if (want !== this.hud) {
        this.hud = want;
        if (want === 'rhy') EB.meter(this, { kind: 'needle', zones: EB.rhyZones(), label: 'Rhythm' });
        else if (want === 'tk') EB.meter(this, { kind: 'needle', zones: EB.targetZones(4 / 6, BAR_W.P / 6, BAR_W.G / 6, BAR_W.O / 6), label: 'Take-off' });
        else if (this.mtr) { this.mtr.destroy(); this.mtr = null; }
      }
      c.speed((s.v * 3.6).toFixed(0) + ' km/h');
      if (want === 'rhy' && this.mtr) { this.mtr.set(s.needle || 0).value(s.kg.toFixed(2) + ' m'); c.status(s.ph === 'ready' ? `Bar <b>${s.kg.toFixed(2)} m</b>` : left.toFixed(1) + ' m'); }
      else if (want === 'tk' && this.mtr) { this.mtr.set(clamp((s.x - (this.mark - 4)) / 6, 0, 1)).value(s.kg.toFixed(2) + ' m'); c.status(''); }
      else if (s.fl && s.fl.end) c.status(s.fl.ok ? `<b style="color:#4ce07b">${s.kg.toFixed(2)} m</b>` : `<b style="color:#ff7070">${s.fl.balk ? 'No jump' : 'Miss'}</b>`);
      else c.status('');
    }
  }
  /* body pivots about the feet: hip (1 m up the body) as a function of pitch */
  placeByHip(ath, hx, hy, pitch, facePlusX) { const sx = facePlusX ? 1 : -1; ath.pose.pitch = pitch; ath.apply(); ath.g.position.set(hx - sx * Math.sin(pitch) * 0.97, hy - Math.cos(pitch) * 0.97, this.z); }
  flight(s, dt) {
    const f = s.fl, ath = s.p.ath; if (!f) return;
    f.t += dt;
    if (f.balk) {
      ath.blendTo(f.t > 0.6 ? POSES.sad : POSES.stand, dt, 4); ath.g.position.x = f.x0 + Math.min(f.t, 0.5) * f.v * 0.4;
      if (!f.end && f.t > 0.8) this.endJump(s);
      World.camTo(V3(f.x0 - 3, 2.3, this.z - 8), V3(this.barX - 1, 1.5, this.z), 3, 48);
      return;
    }
    const top = f.ok ? s.kg + 0.12 : Math.min(f.H, s.kg - 0.02) + 0.1;
    if (!this.pv) {
      const T = 1.05, u = clamp(f.t / T, 0, 1), e = u * u * (3 - 2 * u);
      if (u < 1) {
        ath.g.rotation.y = Math.PI / 2 + Math.PI * clamp(u / 0.35, 0, 1);
        const pitch = -1.7 * clamp((u - 0.08) / 0.5, 0, 1);
        ath.blendTo(u < 0.45 ? POSES.hjArch : POSES.hjTuck, dt, 8);
        const hx = f.x0 + 0.3 + (this.barX + 1.6 - f.x0 - 0.3) * e;
        const hy = u < 0.5 ? 1.0 + (top - 1.0) * Math.sin(u / 0.5 * Math.PI / 2) : top + (0.85 - top) * ((u - 0.5) / 0.5) * ((u - 0.5) / 0.5);
        this.placeByHip(ath, hx, hy, pitch, false);
        if (!f.ok && u > 0.48 && !this.barFall) this.knock();
        if (f.ok && u > 0.36 && !f.over) { f.over = true; this.overFx(s); }
      } else {
        if (!f.end) this.endJump(s);
        if (f.t > 2.2) EB.mood(ath, dt, f.ok); else ath.blendTo(POSES.lieBack, dt, 3);
        if (f.t > 2.2) { ath.pose.pitch = 0; ath.apply(); ath.g.position.set(this.barX + 2.0, 0.65, this.z); ath.g.rotation.y = -Math.PI / 2; }
        else this.placeByHip(ath, this.barX + 1.7, 0.85, -1.62, false);
      }
      World.camTo(V3(this.barX - 4.2, Math.max(1.7, s.kg * 0.85), this.z - 5.2), V3(this.barX + 0.4, s.kg * 0.7, this.z), 3, 50);
    } else {
      const T = 1.9, u = clamp(f.t / T, 0, 1);
      if (!f.plant) { ath.handPos(false, this.v1); f.plant = { hx: this.v1.x, hy: this.v1.y, th0: Math.atan2(this.v1.y, this.box - this.v1.x), L: Math.hypot(this.v1.y, this.box - this.v1.x) }; }
      const pl = f.plant;
      if (u < 0.55) {
        const k = u / 0.55, e = k * k * (3 - 2 * k), th = pl.th0 + (1.5 - pl.th0) * e, L = pl.L * (1 - 0.14 * Math.sin(Math.PI * k));
        const tx = this.box - Math.cos(th) * L, ty = Math.sin(th) * L, pitch = -2.9 * e;
        ath.blendTo(POSES.pvSwing, dt, 8);
        this.placeByHip(ath, tx - Math.sin(pitch) * 1.15, ty - Math.cos(pitch) * 1.15, pitch, true);
        f.hip0 = { x: tx - Math.sin(pitch) * 1.15, y: ty - Math.cos(pitch) * 1.15 }; f.th = th; f.L = L;
      } else if (u < 1) {
        const k = (u - 0.55) / 0.45, h0 = f.hip0;
        const hx = h0.x + (this.barX + 2.2 - h0.x) * k, hy = k < 0.35 ? h0.y + (top - h0.y) * Math.sin(k / 0.35 * Math.PI / 2) : top + (1.0 - top) * Math.pow((k - 0.35) / 0.65, 2);
        ath.blendTo(POSES.pvOver, dt, 6);
        this.placeByHip(ath, hx, hy, -2.9 - 1.6 * k, true);
        if (!f.ok && k > 0.3 && !this.barFall) this.knock();
        if (f.ok && k > 0.18 && !f.over) { f.over = true; this.overFx(s); }
      } else {
        if (!f.end) this.endJump(s);
        if (f.t > 3.0) EB.mood(ath, dt, f.ok); else ath.blendTo(POSES.lieBack, dt, 3);
        if (f.t > 3.0) { ath.pose.pitch = 0; ath.apply(); ath.g.position.set(this.box + 3.2, 0.8, this.z); ath.g.rotation.y = -Math.PI / 2; }
        else this.placeByHip(ath, this.box + 2.6, 1.0, -4.5, true);
      }
      World.camTo(V3(this.barX - 8, Math.max(2.4, s.kg * 0.65), this.z - 9.5), V3(this.barX + 0.5, s.kg * 0.6, this.z), 3, 50);
    }
  }
  carryPole(s) {
    const P = this.pole, ath = s.p.ath;
    let th, tx, ty;
    if (s.fl && s.fl.plant && !s.fl.balk) {
      const f = s.fl; if (f.t / 1.9 < 0.55) { th = f.th; } else { f.thf = (f.thf || f.th) + 0.02; th = Math.min(f.thf, 2.3); }
      P.position.set(this.box, 0, this.z); P.rotation.set(0, 0, Math.PI / 2 - th); return;
    }
    ath.handPos(false, this.v1); th = 0.28;
    tx = this.v1.x + Math.cos(th) * 4.6; ty = Math.max(0.05, this.v1.y - Math.sin(th) * 4.6);
    P.position.set(tx, ty, this.z + 0.15); P.rotation.set(0, 0, Math.PI / 2 - th);
  }
  /* the bar is clipped: it jumps, rattles and falls */
  knock() { this.barFall = { v: 1.2 }; Audio2.hurdle(); EB.snd('impact', 0.3); EB.shake(0.12, 0.2); EB.hitstop(45); }
  /* clearing the bar: a slow-motion beat for close calls and for your own jumps */
  overFx(s) {
    const close = s.fl.H - s.kg < 0.06;
    if (this.ctx.isLocalHuman(s.p) || close) EB.slowmo(0.35, 0.75);
    if (close) EB.excite(0.7);
  }
  endJump(s) {
    const f = s.fl; f.end = true; this.rec.mark('land');
    const p = s.p; p.lastOk = f.ok;
    if (!f.balk) { const mx = this.pv ? this.box + 2.8 : this.barX + 1.9; EB.dust(mx, this.pv ? 0.8 : 0.65, this.z, 8, 0xdfe8ff, { speed: 1.2, size: 0.4, up: 0.6 }); EB.shake(0.1, 0.2); EB.snd('impact', 0.35); }
    if (f.ok) {
      EB.big('Clear', 'gold', s.kg.toFixed(2) + ' m', 1500); World.excite(0.85); Audio2.cheer(1.2);
      const lead = !this.parts.some(q => q !== p && (q.best || 0) >= s.kg);
      if (lead && this.hIdx >= 5) EB.fireworks(3, this.barX, this.z);
      if (lead || this.ctx.isLocalHuman(p)) setTimeout(() => { if (!this.dead && this.st === s && G.timeScale === 1) this.replayJump(s); }, 1300);
    } else { EB.big(f.balk ? 'No jump' : 'Miss', 'red', f.balk ? '' : 'reached ' + f.H.toFixed(2) + ' m', 1400); EB.snd('aww'); World.excite(0.35); }
    if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, kg: s.kg, val: f.ok ? s.kg : null, ok: f.ok }); }, 1500);
  }
  replayJump(s) {
    const R = this.rec; if (R.marks.rel == null) return;
    Replay.play(R, R.marks.rel - 0.5, R.marks.land + 0.2, 0.45, u => this.pv
      ? { p: V3(this.barX + 5 - u * 2, 1.0 + u * 2, this.z - 7), l: V3(this.barX, s.kg * 0.7, this.z), fov: 50 }
      : { p: V3(this.barX + 3.5 - u * 1.5, 0.7, this.z - 4.5), l: V3(this.barX, s.kg * 0.8, this.z), fov: 46 }, null);
  }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || !(s.ph === 'run' || s.ph === 'ready')) return {}; return { [s.p.id]: [+s.x.toFixed(2), +s.v.toFixed(2), s.ph === 'run' ? 1 : 0, +(s.needle || 0).toFixed(2)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || !(s.ph === 'run' || s.ph === 'ready')) return; s.netX = a[0]; s.netV = a[1]; s.netT = performance.now() / 1000; if (a[2]) s.ph = 'run'; s.needle = a[3]; }
  dispose() { super.dispose(); if (this.mtr) this.mtr.destroy(); EB.free(this.objs); }
}
class HighJumpEv extends BarEv {
  constructor(parts, seed, ctx) { const H = SITES2.hj; super(parts, seed, ctx, { key: 'highjump', name: 'HIGH JUMP', pv: false, barX: H.bar, z: H.z, start: H.start, mark: H.bar - 1.0, vmax: 8.2, ladder: HJ_LADDER }); }
}
class PoleVaultEv extends BarEv {
  constructor(parts, seed, ctx) { const P = SITES2.pv; super(parts, seed, ctx, { key: 'polevault', name: 'POLE VAULT', pv: true, barX: P.box + 0.4, box: P.box, z: P.z, start: P.start, mark: P.box - 4.0, vmax: 9.6, ladder: PV_LADDER }); }
}

/* ============================================================
   ARCHERY: 3 arrows each. TAP to draw, ACTION to loose while the
   sight sways; the wind pushes the arrow sideways.
   ============================================================ */
const AR_PH = ['ready', 'draw', 'aim', 'fly', 'done'];
const AR = { DRIFT: 0.085, BREATH: 1.7, CALM: 0.35, AIMOFF: 0.75 };   // AIMOFF: the archer aims off into the wind this much, so the gold is always reachable   // wind drift per m/s (target radii), breath-hold length (s) and sway left while holding
class ArcheryEv extends TurnEv {
  constructor(parts, seed, ctx) {
    super(parts, seed, ctx);
    this.key = 'archery'; this.name = 'ARCHERY'; this.actName = 'LOOSE'; this.A = SITES2.ar;
    this.order = []; for (let n = 0; n < 3; n++) parts.forEach(p => this.order.push({ pid: p.id, n, wind: +((this.rnd() - 0.5) * 7).toFixed(1) }));
    this.objs = []; this.extras = []; this.arrows = [];
    this.bow = makeBow(); this.arrow = makeArrow(); World.scene.add(this.arrow); this.objs.push(this.arrow); this.extras.push(this.arrow); this.arrow.visible = false;
    this.trailFx = EB.trail(this.arrow, 0xffffff, { width: 0.03, n: 34 }); this.trailFx.stop();
    this.v1 = new THREE.Vector3();
    this.cv = document.createElement('canvas'); this.cv.id = 'aimCv'; this.cv.width = this.cv.height = 240; this.cv.className = 'hidden'; document.body.appendChild(this.cv);
    this.lineup();
    ctx.hud.title(this.name);
    World.drawScreen('ARCHERY', parts.map(p => [p.name, '']), '70 m · 3 arrows each · mind the wind');
    const A = this.A;
    World.camTo(V3(A.x - 3, 2.0, A.z - 4), V3(A.tx, 1.3, A.z), 2, 40); World.camSnap();
    this.playIntro({ x: (A.x + A.tx) / 2, z: A.z, a0: -1.3, sub: '3 arrows · highest total wins',
      sweep: { fov: 26, p0: V3(A.tx - 6, 1.4, A.z - 2.5), p1: V3(A.tx - 3, 1.3, A.z - 1.4), l0: V3(A.tx, 1.3, A.z), l1: V3(A.tx, 1.3, A.z) },
      wide: { fov: 40, p0: V3(A.x - 3, 2.4, A.z + 6), p1: V3(A.x - 2, 2.1, A.z + 5), l0: V3(A.x + 1, 1.0, A.z + 2), l1: V3(A.x + 1, 1.1, A.z + 2) } });
  }
  nextTurn() { return this.order.shift() || null; }
  turnLabel(m) { return 'Arrow ' + (m.n + 1) + ' of 3 · wind ' + this.windTxt(m.wind); }
  windTxt(w) { return (w < 0 ? '◀ ' : '') + Math.abs(w).toFixed(1) + ' m/s' + (w > 0 ? ' ▶' : ''); }
  sideVal(p) { const a = p.att.filter(v => v != null); return a.length ? a.join(' · ') + ' = ' + a.reduce((x, y) => x + y, 0) : '-'; }
  recordAtt(p, m) { p.best = p.att.reduce((x, y) => x + (y || 0), 0); p.tens = p.att.filter(v => v === 10).length; }
  rows() { return this.parts.map(p => ({ pid: p.id, val: p.att.length ? p.best || 0 : null, note: p.att.length ? '' : 'NM', tie: p.tens || 0, att: p.att.map(v => v == null ? 'M' : v).join(' ') })); }
  delayFor() { return 2300; }
  score(ix, iy) { const r = Math.hypot(ix, iy); return r >= 1 ? 0 : Math.max(1, 10 - Math.floor(r * 10)); }
  quickAtt(p, nx) { const sk = EB.botForm(this, p), sp = 0.08 + 0.42 * (1.1 - sk); const ix = (this.rnd() - 0.5) * 2 * sp, iy = (this.rnd() - 0.5) * 2 * sp, sc = this.score(ix, iy); return { val: sc, ok: true, ix: +ix.toFixed(3), iy: +iy.toFixed(3) }; }
  skipText(m) { return m.val + ' pts'; }
  lineup() { this.parts.forEach((p, i) => { if (p === this.active) return; p.ath.g.position.set(this.A.x - 3.5 - (i % 4) * 1.0, 0, this.A.z + 3 + Math.floor(i / 4) * 1.1); p.ath.face(Math.PI / 2); p.ath.g.position.y = 0; }); }
  beginAttempt(p, m) {
    this.lineup();
    const A = this.A, r = mulberry(((m.wind + 10) * 1000 + m.n * 7 + p.id.length) | 0);
    const s = this.st = { p, ph: 'ready', ax: 0, ay: 0, at: 0, dt0: 0, wind: m.wind || 0, ph1: r() * 6, ph2: r() * 6, ph3: r() * 6, fl: null, br: 0, brUsed: false, calm: 1 };
    p.ath.g.position.set(A.x, 0, A.z); p.ath.face(0); p.ath.setPose(POSES.bowRest);
    if (this.bow.parent) this.bow.parent.remove(this.bow);
    p.ath.aL.wr.add(this.bow); this.bow.position.set(0, -0.06, 0); this.bow.rotation.set(0, 0, 0);
    this.arrow.visible = false; this.trailFx.stop(); this.trailFx.reset();
    this.rec = new Rec([p.ath], this.extras);
    World.windFlags.forEach(f => f.userData.w = s.wind);
    if (p.brain) { const sk = EB.botForm(this, p); p.brain.tol = 0.05 + 0.3 * (1.05 - sk); p.brain.wait = 1.0 + this.rnd() * 2; p.brain.breath = this.rnd() < 0.3 + 0.6 * sk; }
    EB.hintOnce(this, p, 'draw', 'Tap {TAP} to draw');
    World.camTo(V3(A.x - 2.4, 1.8, A.z + 1.5), V3(A.tx, 1.3, A.z), 2, 30);
  }
  input(p, kind, down) {
    const s = this.st; if (!s || s.p !== p || !this.ctx.isOwner(p) || !down) return;
    if (kind === 'tap' && s.ph === 'ready') { if (this.tt < 0.6 || Cine.active) return; s.ph = 'draw'; s.dt0 = 0; EB.snd('whoosh', 0.4); }
    else if (kind === 'tap' && s.ph === 'aim') this.breathe(s);
    else if (kind === 'act' && s.ph === 'aim') this.loose(s);
    else if (kind === 'act' && s.ph === 'draw' && s.dt0 > 0.55) s.buf = true;      // a press just before full draw looses as soon as it is drawn
  }
  /* hold your breath: the sight steadies for a moment, once per arrow; afterwards it shakes a little more */
  breathe(s) {
    if (s.brUsed) { if (this.ctx.isLocalHuman(s.p)) EB.snd('tick'); return; }
    s.brUsed = true; s.br = AR.BREATH; if (this.ctx.isLocalHuman(s.p)) { EB.snd('ui', 'select'); EB.haptic(8); }
  }
  loose(s, auto) {
    if (s.ph !== 'aim') return; s.ph = 'fly';
    const ix = s.ax + s.wind * AR.DRIFT, iy = s.ay - 0.03, sc = this.score(ix, iy);
    this.ctx.send({ t: 'ex', k: 'loose', pid: s.p.id, ix: +ix.toFixed(3), iy: +iy.toFixed(3), sc });
  }
  msg2(m) {
    if (m.t !== 'ex' || m.k !== 'loose') return;
    const s = this.st; if (!s || s.p.id !== m.pid || s.fl) return;
    s.ph = 'fly'; s.fl = { ix: m.ix, iy: m.iy, sc: m.sc, t: 0 }; this.rec.mark('rel'); EB.snd('whoosh', 0.7); Audio2.tap();
    if (this.ctx.isLocalHuman(s.p) && m.sc >= 9) s.fl.cine = true;
  }
  sway(s, dt) {
    // breath hold steadies the bow; after it the sway comes back a bit stronger
    if (s.br > 0) { s.br -= dt; s.calm += (AR.CALM - s.calm) * (1 - Math.exp(-dt * 6)); }
    else s.calm += ((s.brUsed ? 1.15 : 1) - s.calm) * (1 - Math.exp(-dt * 2.5));
    const t = s.at, A = (0.32 + 0.05 * Math.sin(t * 0.7) + Math.max(0, t - 4) * 0.14) * s.calm;
    // the sway is centred a little upwind: the drift ghost ring (where the arrow lands) is what you time, not the crosshair
    s.ax = -s.wind * AR.DRIFT * AR.AIMOFF + A * (Math.sin(1.05 * t + s.ph1) * 0.8 + Math.sin(2.7 * t + s.ph2) * 0.25);
    s.ay = A * 0.75 * (Math.sin(1.37 * t + s.ph3) * 0.85 + Math.sin(3.1 * t + s.ph1) * 0.2);
  }
  update(dt) {
    this.t += dt; this.tt += dt; this.wall = performance.now();
    World.windFlags.forEach((f, i) => { const w = f.userData.w || 0; f.position.z = this.A.z - 3 + 0.35 * Math.sign(w || 1) * Math.min(1, Math.abs(w) / 2 + 0.2); f.rotation.y = Math.sin(this.t * (3 + Math.abs(w)) + i) * 0.25 * (1 + Math.abs(w) * 0.2); });
    const s = this.st; if (!s) { this.cv.classList.add('hidden'); return; }
    const p = s.p, ath = p.ath, owned = this.ctx.isOwner(p), A = this.A;
    if (s.ph !== 'ready') this.tickRec(dt);
    this.timeoutHud();
    this.parts.forEach(q => { if (q !== p) q.ath.blendTo(q.lastOk === false ? POSES.sad : POSES.ready, dt, 3); });
    if (owned) {
      if (p.brain) {
        if (s.ph === 'ready' && this.tt > 1.0) { s.ph = 'draw'; s.dt0 = 0; }
        if (s.ph === 'aim' && p.brain.breath && !s.brUsed && s.at > p.brain.wait * 0.6) this.breathe(s);
        if (s.ph === 'aim' && s.at > p.brain.wait && Math.hypot(s.ax + s.wind * AR.DRIFT, s.ay - 0.03) < p.brain.tol) this.loose(s);
        if (s.ph === 'aim' && s.at > 6.5) this.loose(s);
      }
      if (s.ph === 'ready' && this.tt > 14) { s.ph = 'draw'; s.dt0 = 0; }
      if (s.ph === 'draw') { s.dt0 += dt; if (s.dt0 > 0.8) { s.ph = 'aim'; s.at = 0; this.sway(s, 0); EB.hintOnce(this, p, 'aim', '{ACTION} to loose · {TAP} holds breath'); if (s.buf) { s.buf = false; this.loose(s); } } }
      if (s.ph === 'aim') { s.at += dt; this.sway(s, dt); if (s.at > 10) this.loose(s, true); }
    }
    // animation
    if (s.ph === 'ready') ath.blendTo(POSES.bowRest, dt, 4);
    else if (s.ph === 'draw' || s.ph === 'aim') { ath.blendTo(POSES.bowDraw, dt, s.ph === 'draw' ? 5 : 8); ath.g.rotation.y = s.ay * 0.03; }
    if (s.ph === 'draw' || s.ph === 'aim') { this.bow.rotation.set(0, 0, 0); }
    if (s.ph === 'fly' && s.fl) this.flyArrow(s, dt);
    if (s.ph === 'done' && s.fl) this.quiver(s, dt);
    if (s.ph === 'done') EB.cam(A.tx - 3.6, 1.55, A.z - 1.3, A.tx, 1.3, A.z, 2, 30);
    if (s.ph === 'ready' || s.ph === 'draw' || s.ph === 'aim') EB.cam(A.x - 2.4, 1.8, A.z + 1.5, A.tx, 1.3, A.z, 2, s.ph === 'aim' ? 27 : 30);
    this.drawSight(s);
    const c = this.card;
    if (c) {
      c.meterShow(false); c.speed('Wind ' + this.windTxt(s.wind));
      c.status(s.fl && s.ph === 'done' ? `<b>${s.fl.sc === 0 ? 'Miss' : '+' + s.fl.sc}</b> · ${s.fl.total != null ? s.fl.total : s.fl.sc} pts` : '');
    }
  }
  flyArrow(s, dt) {
    const f = s.fl, A = this.A, p = s.p, ath = p.ath; f.t += dt;
    if (!f.p0) { ath.handPos(true, this.v1); f.p0 = this.v1.clone(); f.p0.x += 0.3; ath.blendTo(POSES.bowDraw, 1, 20); ath.pose.elR = 0.6; ath.pose.shR = 0.5; ath.apply(); this.trailFx.start(); }
    const T = 0.6, u = clamp(f.t / T, 0, 1), hx = A.tx - 0.02, hy = 1.3 + f.iy * 0.61, hz = A.z + f.ix * 0.61;
    const miss = f.sc === 0;
    this.arrow.visible = true;
    const x = f.p0.x + (hx - f.p0.x) * u, y = f.p0.y + (hy - f.p0.y) * u + Math.sin(Math.PI * u) * 0.5, z = f.p0.z + (hz - f.p0.z) * u + (miss ? u * u * 2 : 0);
    this.arrow.position.set(x, y, z);
    this.arrow.rotation.set(0, -Math.atan2((hz - f.p0.z) / 1 + (miss ? 4 * u : 0), hx - f.p0.x) * 0.6, Math.cos(Math.PI * u) * 0.03);
    // chase cam rides behind the arrow, then a close-up of the boss for the hit
    if (u < 0.72) EB.cam(x - 2.2, y + 0.25, z + 0.35, x + 6, y - 0.05, z, 9, 34);
    else { if (f.cine && !f.slow) { f.slow = true; EB.slowmo(0.3, 0.55); } World.setCam(V3(A.tx - 3.6, 1.55, A.z - 1.3), V3(A.tx, 1.3, A.z), 30); }
    if (u >= 1 && !f.hit) {
      f.hit = true; s.ph = 'done'; this.rec.mark('land'); f.qt = 0; this.trailFx.stop();
      const sc = f.sc; p.lastOk = sc >= 7;
      Audio2.thud(); EB.snd('impact', sc === 0 ? 0.2 : 0.4);
      const g = sc === 10 ? 'perfect' : sc >= 8 ? 'great' : sc >= 6 ? 'good' : 'miss';
      EB.judge(p, g, sc === 10 ? 'Bullseye' : sc === 0 ? 'Miss' : String(sc));
      // big, clear score call-out over the target close-up (+ running total)
      f.total = p.att.reduce((x, y) => x + (y || 0), 0) + sc;
      try { if (window.FX && FX.pop && (this.ctx.isLocalHuman ? this.ctx.isLocalHuman(p) : !p.cpu) || (window.FX && FX.pop && !G.skipBots)) FX.pop(sc === 0 ? 'Miss' : (sc === 10 ? '10 · Bullseye' : '+' + sc), { kind: sc >= 9 ? 'gold' : sc >= 6 ? 'white' : sc > 0 ? 'blue' : 'red', sub: p.name + ' · total ' + f.total, ms: 1500, size: sc === 10 ? 'big' : 'small', sound: false }); } catch (e) { }
      if (!miss) {
        EB.shards(hx - 0.05, hy, hz, 8, [0xd9c9a0, 0xb9a77a], { speed: 1.4, size: 0.02, dx: -1.2 });
        EB.ring(hx - 0.03, hy, hz, sc >= 9 ? 0xffd34d : 0xffffff, { vertical: true, ry: Math.PI / 2, r0: 0.05, r1: 0.5, life: 0.4 });
        EB.shake(sc === 10 ? 0.1 : 0.04, 0.15);
      }
      if (sc === 10) { EB.hitstop(90); EB.flash('rgba(255,220,120,0.25)', 160); EB.fireworks(2, A.tx, A.z); }
      if (sc >= 9) { World.excite(0.8); Audio2.cheer(sc === 10 ? 1.3 : 0.8); } else if (sc <= 4) { EB.snd('aww'); World.excite(0.3); }
      const keep = this.arrow.clone(); World.scene.add(keep); this.objs.push(keep); this.arrows.push(keep); if (this.arrows.length > 6) World.scene.remove(this.arrows.shift());
      f.keep = keep; this.arrow.visible = false;
      if (this.ctx.isOwner(p)) setTimeout(() => { if (!this.dead) this.ctx.send({ t: 'att', pid: p.id, n: this.turnN, val: sc, ok: true }); }, 1300);
    }
  }
  /* the arrow twangs in the boss for a moment */
  quiver(s, dt) { const f = s.fl; if (!f.keep || f.sc === 0) return; f.qt += dt; const a = Math.exp(-f.qt * 5) * Math.sin(f.qt * 55) * 0.05; f.keep.rotation.z = a; f.keep.rotation.y = a * 0.6; }
  drawSight(s) {
    const show = s.ph === 'aim' || s.ph === 'draw';
    this.cv.classList.toggle('hidden', !show); if (!show) return;
    const g = this.cv.getContext('2d'), W = 240, R = 96, cx = 120, cy = 112;
    g.clearRect(0, 0, W, W);
    const cols = ['#f4f4f0', '#f4f4f0', '#111', '#111', '#2b78d8', '#2b78d8', '#e23b3b', '#e23b3b', '#ffd23f', '#ffd23f'];
    g.fillStyle = 'rgba(10,14,24,0.55)'; g.beginPath(); g.arc(cx, cy, 112, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(cx, cy, R * (1 - i / 10), 0, Math.PI * 2); g.fillStyle = cols[i]; g.fill(); g.strokeStyle = '#333'; g.lineWidth = 0.7; g.stroke(); }
    const dr = s.wind * AR.DRIFT * R;
    if (s.ph === 'aim') {
      const x = cx + s.ax * R, y = cy - s.ay * R, ix = x + dr, iy = y + 0.03 * R;
      // where the wind will carry the arrow from here: a dashed drift line and a ghost ring
      g.setLineDash([4, 3]); g.strokeStyle = 'rgba(120,200,255,0.95)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(ix, iy); g.stroke(); g.setLineDash([]);
      g.strokeStyle = 'rgba(120,200,255,0.9)'; g.beginPath(); g.arc(ix, iy, 5, 0, Math.PI * 2); g.stroke();
      const inGold = Math.hypot(s.ax + s.wind * AR.DRIFT, s.ay - 0.03) < 0.2;
      g.strokeStyle = inGold ? '#ffd34d' : '#00ff9c'; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.moveTo(x - 16, y); g.lineTo(x - 5, y); g.moveTo(x + 5, y); g.lineTo(x + 16, y); g.moveTo(x, y - 16); g.lineTo(x, y - 5); g.moveTo(x, y + 5); g.lineTo(x, y + 16); g.stroke();
      // breath gauge
      const bw = 120, bx = cx - bw / 2, by = 214, f = s.brUsed ? Math.max(0, s.br) / AR.BREATH : 1;
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(bx, by, bw, 5); g.fillStyle = s.br > 0 ? '#7fd3ff' : s.brUsed ? '#555' : '#cfe9ff'; g.fillRect(bx, by, bw * f, 5);
    }
    // wind: a big arrow whose length is the strength
    const wl = Math.min(1, Math.abs(s.wind) / 3.5), dir = Math.sign(s.wind) || 1, y0 = 234, len = 18 + 62 * wl;
    g.fillStyle = Math.abs(s.wind) > 2.5 ? '#ff9b2f' : '#ffffff'; g.font = 'bold 13px Arial'; g.textAlign = 'center';
    g.save(); g.translate(cx, y0 - 4); g.scale(dir, 1); g.beginPath(); g.moveTo(-len / 2, -2); g.lineTo(len / 2 - 8, -2); g.lineTo(len / 2 - 8, -7); g.lineTo(len / 2 + 2, 0); g.lineTo(len / 2 - 8, 7); g.lineTo(len / 2 - 8, 2); g.lineTo(-len / 2, 2); g.closePath(); g.fill(); g.restore();
    g.fillText(Math.abs(s.wind).toFixed(1), cx + dir * (len / 2 + 18), y0);
  }
  replay() { return false; }
  packState() { const s = this.st; if (!s || !this.ctx.isOwner(s.p) || s.ph === 'fly' || s.ph === 'done') return {}; return { [s.p.id]: [AR_PH.indexOf(s.ph), +s.ax.toFixed(3), +s.ay.toFixed(3)] }; }
  applyState(id, a) { const s = this.st; if (!s || s.p.id !== id || this.ctx.isOwner(s.p) || s.ph === 'fly' || s.ph === 'done') return; s.ph = AR_PH[a[0]] || s.ph; s.ax = a[1]; s.ay = a[2]; }
  dispose() { super.dispose(); this.cv.remove(); World.windFlags.forEach(f => f.userData.w = 0); this.trailFx.dispose(); EB.free(this.objs.concat([this.bow])); }
}

/* ---------- registry + programmes ---------- */
const fmtM = v => v.toFixed(2) + ' m';
const TV_BAR = { cols: [{ h: 'MISSES', cls: 'num', w: 60 }, { h: 'BEST', cls: 'tot', w: 74 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val.toFixed(2) : r.note, r.pts || 0] };
Object.assign(EVENTS, {
  triple: { name: 'Triple Jump', icon: '🐇', desc: 'Run up, take off near 16°, then ACTION as each foot lands: hop, step, jump.', make: (p, s, c) => new TripleJumpEv(p, s, c), order: 'desc', unit: 'm', fmt: fmtM },
  highjump: { name: 'High Jump', icon: '🙆', desc: 'Run in rhythm, ACTION on the mark. 3 tries per height.', make: (p, s, c) => new HighJumpEv(p, s, c), order: 'desc', unit: 'm', fmt: fmtM, tv: TV_BAR },
  polevault: { name: 'Pole Vault', icon: '🎋', desc: 'Sprint, plant on the mark, fly over 6 m.', make: (p, s, c) => new PoleVaultEv(p, s, c), order: 'desc', unit: 'm', fmt: fmtM, tv: TV_BAR },
  shot: { name: 'Shot Put', icon: '⚫', desc: 'Tap in rhythm to glide, then ACTION at ~40°.', make: (p, s, c) => new ThrowEv(p, s, c, { key: 'shot', name: 'SHOT PUT', kind: 'shot', actName: 'PUT', buildT: 2.4, v0: 7, v1s: 14.2, kd: 1.0, base: 1.4, optAng: 40 }), order: 'desc', unit: 'm', fmt: fmtM },
  discus: { name: 'Discus', icon: '🥏', desc: 'Spin in rhythm, then ACTION at ~36°.', make: (p, s, c) => new ThrowEv(p, s, c, { key: 'discus', name: 'DISCUS', kind: 'discus', actName: 'THROW', buildT: 3.0, v0: 14, v1s: 27, kd: 1.0, base: 0, optAng: 36 }), order: 'desc', unit: 'm', fmt: fmtM },
  hammer: { name: 'Hammer Throw', icon: '🔨', desc: 'Whirl in rhythm, let go at ~42°.', make: (p, s, c) => new ThrowEv(p, s, c, { key: 'hammer', name: 'HAMMER THROW', kind: 'hammer', actName: 'RELEASE', buildT: 3.6, v0: 17, v1s: 30, kd: 0.97, base: 0, optAng: 42 }), order: 'desc', unit: 'm', fmt: fmtM },
  archery: { name: 'Archery', icon: '🏹', desc: 'Draw, hold your breath, loose into the wind.', make: (p, s, c) => new ArcheryEv(p, s, c), order: 'desc', unit: 'pts', fmt: v => v + ' pts',
    tv: { cols: [{ h: 'ARROWS', cls: 'num', w: 80 }, { h: 'TOTAL', cls: 'tot', w: 64 }, { h: 'PTS', cls: 'num', w: 40 }], cells: r => [r.att || '', r.val != null ? r.val : r.note, r.pts || 0] } }
});
const PROGRAMS = {
  full: { icon: '🏅', name: 'Classic Games - 5 events', desc: 'Sprint, long jump, weightlifting, hurdles, javelin.', ev: FULL_PROGRAM },
  throws: { icon: '💪', name: 'Throws Day - 4 events', desc: 'Shot put, discus, javelin, hammer.', ev: ['shot', 'discus', 'javelin', 'hammer'] },
  jumps: { icon: '🦘', name: 'Jumps Day - 4 events', desc: 'Long jump, triple jump, high jump, pole vault.', ev: ['longjump', 'triple', 'highjump', 'polevault'] },
  grand: { icon: '👑', name: 'Grand Games - all 12 events', desc: 'Everything, from the 100 m to archery. Points per event, champions crowned at the end.', ev: ['sprint', 'longjump', 'shot', 'highjump', 'hurdles', 'discus', 'polevault', 'javelin', 'triple', 'hammer', 'lifting', 'archery'] }
};
function programFor(pick) { if (pick === 'custom') return (G.custom || []).filter(k => EVENTS[k]); return PROGRAMS[pick] ? PROGRAMS[pick].ev.slice() : [pick]; }
