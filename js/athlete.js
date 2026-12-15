'use strict';
/* ============================================================
   ATHLETE: articulated original athlete model + procedural poses
   Local frame: faces +z, left side is +x, y up.
   ============================================================ */
const POSE_KEYS = ['rootY', 'pitch', 'lean', 'twist', 'side', 'head', 'thL', 'thR', 'knL', 'knR', 'anL', 'anR', 'abL', 'abR', 'shL', 'shR', 'saL', 'saR', 'elL', 'elR', 'wrL', 'wrR'];
function mkPose(o) { const p = {}; POSE_KEYS.forEach(k => p[k] = 0); p.elL = p.elR = 0.15; p.saL = p.saR = 0.08; return Object.assign(p, o || {}); }
function lerpPose(a, b, t, out) { out = out || {}; for (const k of POSE_KEYS) out[k] = a[k] + (b[k] - a[k]) * t; return out; }
function copyPose(a, out) { for (const k of POSE_KEYS) out[k] = a[k]; return out; }

const POSES = {
  stand: mkPose({}),
  ready: mkPose({ lean: 0.08, shL: 0.1, shR: 0.1, elL: 0.3, elR: 0.3 }),
  // crouch in the blocks ("on your marks"); left foot forward
  marks: mkPose({ rootY: -0.5, lean: 1.15, head: -0.6, thL: 1.95, knL: 2.25, anL: -0.5, thR: 1.2, knR: 2.3, anR: -0.4, shL: 1.15, shR: 1.15, saL: 0.12, saR: 0.12, elL: 0, elR: 0 }),
  set: mkPose({ rootY: -0.3, lean: 1.3, head: -0.7, thL: 1.55, knL: 1.6, anL: -0.4, thR: 0.75, knR: 1.15, anR: -0.4, shL: 1.32, shR: 1.32, saL: 0.12, saR: 0.12, elL: 0, elR: 0 }),
  // weightlifting
  wlSetup: mkPose({ rootY: -0.42, lean: 0.62, head: -0.25, thL: 1.45, thR: 1.45, knL: 1.75, knR: 1.75, anL: -0.2, anR: -0.2, abL: 0.22, abR: 0.22, shL: 0.62, shR: 0.62, saL: 0.22, saR: 0.22, elL: 0, elR: 0 }),
  wlPull: mkPose({ rootY: -0.02, lean: -0.12, head: 0.1, thL: 0.05, thR: 0.05, knL: 0.08, knR: 0.08, anL: 0.5, anR: 0.5, abL: 0.12, abR: 0.12, shL: -0.12, shR: -0.12, saL: 0.22, saR: 0.22, elL: 0.6, elR: 0.6 }),
  wlRackSquat: mkPose({ rootY: -0.5, lean: 0.12, head: 0.05, thL: 1.75, thR: 1.75, knL: 2.35, knR: 2.35, anL: -0.6, anR: -0.6, abL: 0.35, abR: 0.35, shL: 1.25, shR: 1.25, saL: 0.5, saR: 0.5, elL: 2.75, elR: 2.75 }),
  wlRack: mkPose({ rootY: 0, lean: 0.0, head: 0.05, thL: 0.04, thR: 0.04, abL: 0.1, abR: 0.1, shL: 1.25, shR: 1.25, saL: 0.5, saR: 0.5, elL: 2.75, elR: 2.75 }),
  wlDip: mkPose({ rootY: -0.12, lean: 0.02, thL: 0.35, thR: 0.35, knL: 0.55, knR: 0.55, anL: -0.25, anR: -0.25, abL: 0.1, abR: 0.1, shL: 1.25, shR: 1.25, saL: 0.5, saR: 0.5, elL: 2.75, elR: 2.75 }),
  wlSplit: mkPose({ rootY: -0.22, lean: -0.05, head: 0.1, thL: 0.9, knL: 1.1, anL: -0.3, thR: -0.65, knR: 0.55, anR: 0.4, shL: 3.0, shR: 3.0, saL: 0.42, saR: 0.42, elL: 0, elR: 0 }),
  wlOver: mkPose({ rootY: 0, lean: -0.04, head: 0.05, thL: 0.03, thR: 0.03, abL: 0.1, abR: 0.1, shL: 3.0, shR: 3.0, saL: 0.42, saR: 0.42, elL: 0, elR: 0 }),
  // celebrations
  cheer: mkPose({ lean: -0.12, head: 0.3, shL: 2.7, shR: 2.7, saL: 0.6, saR: 0.6, elL: 0.3, elR: 0.3 }),
  sad: mkPose({ lean: 0.35, head: -0.5, shL: 0.1, shR: 0.1, elL: 0.2, elR: 0.2, knL: 0.1, knR: 0.1 }),
  // long jump
  ljAir: mkPose({ lean: 0.1, thL: 1.0, knL: 0.6, thR: -0.35, knR: 1.3, shL: 2.4, shR: 1.0, saL: 0.3, saR: 0.4, elL: 0.2, elR: 0.3, head: 0.15 }),
  ljLand: mkPose({ rootY: -0.62, lean: 0.75, head: 0.2, thL: 1.9, thR: 1.9, knL: 0.35, knR: 0.35, shL: 1.4, shR: 1.4, elL: 0.1, elR: 0.1 }),
  // javelin
  javCarry: mkPose({ shR: 2.0, saR: 0.5, elR: 1.9, shL: 0.6, elL: 1.2 }),
  javDraw: mkPose({ lean: -0.25, twist: -0.7, shR: -0.6, saR: 1.3, elR: 0.15, shL: 1.5, saL: 0.2, elL: 0.3, thL: 0.5, knL: 0.15, thR: -0.3, knR: 0.5 }),
  javThrow: mkPose({ lean: 0.45, twist: 0.4, shR: 2.6, saR: 0.4, elR: 0.1, shL: -0.3, elL: 0.6, thL: 0.6, knL: 0.2, thR: -0.6, knR: 0.6 }),
  // hurdling
  hurdle: mkPose({ lean: 0.55, head: -0.2, thL: 1.55, knL: 0.15, anL: 0.2, thR: 0.05, knR: 1.9, abR: 1.0, shL: 0.2, shR: 1.7, saR: 0.15, elL: 1.4, elR: 0.25 }),
  stumble: mkPose({ rootY: -0.25, lean: 0.9, head: -0.3, thL: 1.0, knL: 1.2, thR: -0.4, knR: 0.6, shL: 1.6, shR: 1.6, saL: 0.6, saR: 0.6, elL: 0.3, elR: 0.3 })
};

function runPose(ph, k, accel, out) {
  const a = ph * Math.PI * 2, s = Math.sin(a);
  const amp = 0.25 + 0.75 * k;
  out.thL = amp * s + 0.18 * k; out.thR = -amp * s + 0.18 * k;
  const kn = (x) => 0.18 + (0.45 + 1.55 * k) * Math.pow(Math.max(0, Math.cos(x - 0.35)), 2);
  out.knL = kn(a); out.knR = kn(a + Math.PI);
  out.anL = -0.25 * k * Math.max(0, -s); out.anR = -0.25 * k * Math.max(0, s);
  out.abL = out.abR = 0.03;
  out.shL = -(0.25 + 0.95 * k) * s + 0.1; out.shR = (0.25 + 0.95 * k) * s + 0.1;
  out.saL = out.saR = 0.1; out.elL = 1.35 + 0.15 * s; out.elR = 1.35 - 0.15 * s;
  out.lean = 0.07 + 0.12 * k + 0.45 * accel; out.twist = 0.08 * k * s; out.side = 0; out.head = -0.05 - 0.25 * accel;
  out.rootY = -0.06 * k + 0.05 * k * Math.abs(Math.cos(a)) - 0.1 * accel; out.pitch = 0;
  out.wrL = out.wrR = 0;
  return out;
}

const AthGeo = (() => {
  const c = (rt, rb, h, seg = 12) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1); g.translate(0, -h / 2, 0); return g; };
  return {
    torso: (() => { const g = new THREE.CylinderGeometry(0.175, 0.14, 0.5, 16, 3); g.scale(1, 1, 0.62); g.translate(0, 0.25, 0); return g; })(),
    pelvis: (() => { const g = new THREE.SphereGeometry(0.16, 16, 10); g.scale(1.05, 0.72, 0.78); return g; })(),
    sphere: new THREE.SphereGeometry(1, 14, 10),
    thigh: c(0.085, 0.058, 0.44), shin: c(0.058, 0.038, 0.43), shorts: c(0.098, 0.088, 0.2),
    uarm: c(0.048, 0.04, 0.29), farm: c(0.04, 0.03, 0.27), neck: c(0.05, 0.055, 0.12, 10),
    shoe: (() => { const g = new THREE.BoxGeometry(0.1, 0.075, 0.26); g.translate(0, -0.035, 0.055); return g; })(),
    bib: new THREE.PlaneGeometry(0.17, 0.13),
    face: new THREE.SphereGeometry(1, 24, 16, Math.PI / 2 - 1.0, 2.0, 0.85, 1.35)
  };
})();

/* painted face decals (eyes, brows, mouth), cached per style + brow colour */
const _faceMats = new Map();
function AthFace(style, browCol) {
  const key = style + '_' + browCol; if (_faceMats.has(key)) return _faceMats.get(key);
  const tex = World.ctex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const bc = '#' + new THREE.Color(browCol).multiplyScalar(0.8).getHexString();
    const eyeY = 86 + (style % 2) * 4, ex = 46;
    [-1, 1].forEach(sd => {
      const cx = w / 2 + sd * ex;
      // eye socket shade
      const rg = g.createRadialGradient(cx, eyeY, 4, cx, eyeY, 26); rg.addColorStop(0, 'rgba(60,30,20,0.18)'); rg.addColorStop(1, 'rgba(60,30,20,0)'); g.fillStyle = rg; g.fillRect(cx - 30, eyeY - 30, 60, 60);
      g.fillStyle = '#f4f1ea'; g.beginPath(); g.ellipse(cx, eyeY, 15, 8.5, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = ['#3b2314', '#1f3550', '#2c4a22', '#24160c'][style]; g.beginPath(); g.arc(cx + sd * -1, eyeY + 0.5, 7.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#050505'; g.beginPath(); g.arc(cx + sd * -1, eyeY + 0.5, 3.4, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + sd * -1 + 2.5, eyeY - 2.5, 1.8, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(30,15,10,0.85)'; g.lineWidth = 2.6; g.beginPath(); g.ellipse(cx, eyeY, 15, 8.5, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      // brow
      g.strokeStyle = bc; g.lineCap = 'round'; g.lineWidth = style === 2 ? 6 : 8.5;
      g.beginPath(); g.moveTo(cx - sd * 17, eyeY - 18 + (style === 3 ? 3 : 0)); g.quadraticCurveTo(cx, eyeY - 27, cx + sd * 19, eyeY - 20 - (style === 3 ? 3 : 0)); g.stroke();
    });
    // mouth
    g.strokeStyle = 'rgba(110,40,35,0.9)'; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(w / 2 - 20, 176); g.quadraticCurveTo(w / 2, 182 + (style === 1 ? 4 : 0), w / 2 + 20, 176); g.stroke();
    g.fillStyle = 'rgba(150,60,55,0.35)'; g.beginPath(); g.ellipse(w / 2, 184, 13, 4, 0, 0, Math.PI * 2); g.fill();
  }, 1, 1);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, roughness: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  _faceMats.set(key, m); return m;
}

class Athlete {
  constructor(o) {
    o = o || {};
    this.g = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: o.skin || 0xc68c62, roughness: 0.55 });
    const kit = new THREE.MeshStandardMaterial({ color: o.color || 0xd62828, roughness: 0.6 });
    const kit2 = new THREE.MeshStandardMaterial({ color: o.color2 || 0x111111, roughness: 0.6 });
    const shoe = new THREE.MeshStandardMaterial({ color: o.shoe || 0xf2f2f2, roughness: 0.5 });
    const hair = new THREE.MeshStandardMaterial({ color: o.hair || 0x1b120c, roughness: 0.85 });
    this.mats = { skin, kit, kit2, shoe, hair };
    const M = (geo, mat, par, x = 0, y = 0, z = 0, sx, sy, sz) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (sx) m.scale.set(sx, sy, sz); m.castShadow = true; par.add(m); return m; };
    const G = (par, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; };
    const s = o.scale || 1;
    this.body = G(this.g); this.body.scale.setScalar(s);
    this.hipH = 0.97;
    this.pelvis = G(this.body, 0, this.hipH, 0);
    M(AthGeo.pelvis, kit2, this.pelvis);
    this.spine = G(this.pelvis, 0, 0.04, 0);
    M(AthGeo.torso, kit, this.spine);
    const bibTex = World.ctex(128, 96, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#111'; g.font = 'bold 64px Arial'; g.textAlign = 'center'; g.fillText(String(o.number || 1), w / 2, 72); }, 1, 1);
    const bib = new THREE.Mesh(AthGeo.bib, new THREE.MeshStandardMaterial({ map: bibTex, roughness: 0.8 })); bib.position.set(0, 0.24, 0.103); this.spine.add(bib);
    const bib2 = bib.clone(); bib2.position.z = -0.103; bib2.rotation.y = Math.PI; this.spine.add(bib2); if (o.suit) bib.visible = bib2.visible = false;
    this.chest = G(this.spine, 0, 0.47, 0);
    M(AthGeo.sphere, skin, this.chest, 0.17, -0.01, 0, 0.07, 0.07, 0.07);
    M(AthGeo.sphere, skin, this.chest, -0.17, -0.01, 0, 0.07, 0.07, 0.07);
    M(AthGeo.neck, skin, this.chest, 0, 0.12, 0);
    this.headG = G(this.chest, 0, 0.1, 0);
    M(AthGeo.sphere, skin, this.headG, 0, 0.11, 0.005, 0.105, 0.125, 0.115);
    const hs = o.hairStyle || 0;
    M(AthGeo.sphere, hair, this.headG, 0, 0.15 + (hs === 2 ? 0.02 : 0), -0.012, 0.112, hs === 1 ? 0.085 : 0.1, 0.118);
    if (hs === 2) M(AthGeo.sphere, hair, this.headG, 0, 0.14, -0.12, 0.06, 0.06, 0.06);         // bun
    M(AthGeo.sphere, skin, this.headG, 0, 0.088, 0.112, 0.02, 0.032, 0.026);                      // nose
    M(AthGeo.sphere, skin, this.headG, 0, 0.045, 0.03, 0.088, 0.075, 0.09);                        // jaw
    M(AthGeo.sphere, skin, this.headG, 0.104, 0.105, -0.005, 0.018, 0.03, 0.022); M(AthGeo.sphere, skin, this.headG, -0.104, 0.105, -0.005, 0.018, 0.03, 0.022); // ears
    const face = new THREE.Mesh(AthGeo.face, AthFace(o.face == null ? (Math.random() * 4) | 0 : o.face, o.hair || 0x1b120c));
    face.position.set(0, 0.11, 0.005); face.scale.set(0.106, 0.126, 0.116); this.headG.add(face);
    if (o.band) M(new THREE.TorusGeometry(0.108, 0.014, 6, 20), kit, this.headG, 0, 0.16, 0).rotation.x = Math.PI / 2;
    // arms
    const arm = (sg) => {
      const sh = G(this.chest, sg * 0.2, -0.02, 0);
      const sl = o.suit ? kit : skin;
      M(AthGeo.uarm, sl, sh);
      const el = G(sh, 0, -0.29, 0); M(AthGeo.sphere, sl, el, 0, 0, 0, 0.042, 0.042, 0.042);
      M(AthGeo.farm, sl, el);
      const wr = G(el, 0, -0.27, 0);
      M(AthGeo.sphere, skin, wr, 0, -0.04, 0.0, 0.04, 0.055, 0.03);
      return { sh, el, wr };
    };
    this.aL = arm(1); this.aR = arm(-1);
    // legs
    const leg = (sg) => {
      const hp = G(this.pelvis, sg * 0.092, -0.04, 0);
      const lg = o.suit ? kit2 : skin;
      M(AthGeo.thigh, lg, hp); M(AthGeo.shorts, kit2, hp, 0, 0.01, 0);
      const kn = G(hp, 0, -0.44, 0); M(AthGeo.sphere, lg, kn, 0, 0, 0, 0.058, 0.058, 0.058);
      M(AthGeo.shin, lg, kn);
      const an = G(kn, 0, -0.43, 0); M(AthGeo.shoe, shoe, an);
      return { hp, kn, an };
    };
    this.lL = leg(1); this.lR = leg(-1);
    this.pose = mkPose(); this.tp = mkPose();
    this.phase = Math.random(); this.held = null;
    this.apply();
  }
  apply() {
    const p = this.pose;
    this.pelvis.position.y = this.hipH + p.rootY;
    this.body.rotation.x = p.pitch;
    this.spine.rotation.set(p.lean, p.twist, p.side);
    this.headG.rotation.x = p.head;
    this.lL.hp.rotation.set(-p.thL, 0, p.abL); this.lR.hp.rotation.set(-p.thR, 0, -p.abR);
    this.lL.kn.rotation.x = p.knL; this.lR.kn.rotation.x = p.knR;
    this.lL.an.rotation.x = p.anL - p.knL + p.thL; this.lR.an.rotation.x = p.anR - p.knR + p.thR;  // keep foot roughly level
    this.aL.sh.rotation.set(-p.shL, 0, p.saL); this.aR.sh.rotation.set(-p.shR, 0, -p.saR);
    this.aL.el.rotation.x = -p.elL; this.aR.el.rotation.x = -p.elR;
    this.aL.wr.rotation.x = p.wrL; this.aR.wr.rotation.x = p.wrR;
  }
  /* blend current pose toward target with rate k (per second) */
  blendTo(target, dt, k = 10) { lerpPose(this.pose, target, 1 - Math.exp(-k * dt), this.pose); this.apply(); }
  setPose(p) { copyPose(p, this.pose); this.apply(); }
  /* running: speed in m/s; advances internal phase */
  run(dt, v, accel = 0, k = 14) {
    const rate = v / (1.6 + 0.29 * v);
    this.phase = (this.phase + rate * dt) % 1;
    const inten = Math.min(1, v / 10);
    runPose(this.phase, inten, accel, this.tp);
    this.blendTo(this.tp, dt, k);
  }
  /* world position of a hand */
  handPos(side, out) { const w = side ? this.aL.wr : this.aR.wr; w.updateWorldMatrix(true, false); return out.setFromMatrixPosition(w.matrixWorld); }
  /* face direction +x etc */
  face(angle) { this.g.rotation.y = angle; }
  setKit(hex) { this.mats.kit.color.setHex(hex); }
  dispose(scene) { scene.remove(this.g); this.g.traverse(o => { if (o.material && o.material.map) o.material.map.dispose(); }); }
}

/* small helpers to build equipment */
function makeBarbell(kg) {
  const g = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd1, metalness: 0.9, roughness: 0.25 });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.2, 10), steel); bar.rotation.z = Math.PI / 2; bar.castShadow = true; g.add(bar);
  [-1, 1].forEach(sg => { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 12), steel); s.rotation.z = Math.PI / 2; s.position.x = sg * 0.88; g.add(s); });
  const plates = []; let rem = Math.max(0, (kg - 20) / 2);
  const P = [[25, 0xd42a2a, 0.225, 0.054], [20, 0x2457c5, 0.225, 0.046], [15, 0xe7c21b, 0.2, 0.038], [10, 0x22a045, 0.18, 0.032], [5, 0xf2f2f2, 0.12, 0.026], [2.5, 0x222222, 0.1, 0.02], [1.25, 0x999999, 0.08, 0.015]];
  for (const p of P) while (rem >= p[0] - 1e-6 && plates.length < 12) { plates.push(p); rem -= p[0]; }
  [-1, 1].forEach(sg => {
    let x = 0.7;
    plates.forEach(p => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(p[2], p[2], p[3], 28), new THREE.MeshStandardMaterial({ color: p[1], roughness: 0.55 }));
      m.rotation.z = Math.PI / 2; m.position.x = sg * (x + p[3] / 2); m.castShadow = true; g.add(m); x += p[3] + 0.002;
    });
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 12), steel); col.rotation.z = Math.PI / 2; col.position.x = sg * (x + 0.02); g.add(col);
  });
  g.userData.kg = kg;
  return g;
}
function makeJavelin() {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.02, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0xffb020, metalness: 0.3, roughness: 0.4 }));
  shaft.rotation.z = Math.PI / 2; shaft.castShadow = true; g.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x666b70, metalness: 0.9, roughness: 0.2 }));
  tip.rotation.z = -Math.PI / 2; tip.position.x = 1.42; g.add(tip);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.2, 8), new THREE.MeshStandardMaterial({ color: 0x1a3d8f })); grip.rotation.z = Math.PI / 2; grip.position.x = 0.1; g.add(grip);
  return g;
}
