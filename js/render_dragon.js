(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const DG = RY.DG, BR = DG.BREATH, FL = DG.FLY, SH = DG.SHOT, GD = DG.GUARD, DC = RY.DC, R = RY.Render, fx = R.fx;
  const WPX = COLS * CELL, HPX = ROWS * CELL;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sst = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const fr = (v) => v - Math.floor(v);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const ready = (p) => p.form === 'dragon' && p.dgT >= DG.XF_DUR;
  const owns = (p) => !!p && (p.form === 'dragon' || p.dgT > 0);

  // paper palette for particles, hearts and HUD: crimson and vermilion card, gilt edges, cream
  const CRIM = '#b82a1c', CRIM_D = '#7a1812', VERM = '#ee5a34', GILT = '#f2c14e', CREAM = '#f6ead0', CREAM_D = '#d9c49a';
  const SC = 0.92;
  const RD = { parts: [], T: 0, flameT: -1, flameAt: null, floorGlow: 0, floorAt: null, headAng: 0, body: 0, headInit: false, blink: 0, nextBlink: 120, gait: 0, beatU: 0.4, flapV: 0, flapPrev: 0, sim: null, wrapK: 0, guardPulse: 0, warn: 0, last: {}, scorchCv: null, sootCv: null, aim: { x: 0, y: 0 }, breathK: 0, jawK: 0, shotK: 0, glowK: 0, flinch: 0, flinchA: 0, slamK: 0, wingHold: 0, bank: 0, tailLag: 0, prevHull: 0, shimmer: [], cells: {}, xm: false, step: 0, shakeQ: [], flinchA: 1, mouth: null, mouthO: null, flap: 0 };
  // ---------- offscreen floor layers: scorch marks and soot ----------
  function mkCanvas(w, h) {
    if (typeof document === 'undefined') return null;
    const cv = document.createElement('canvas');
    if (!cv || typeof cv.getContext !== 'function') return null;
    cv.width = w; cv.height = h; return cv;
  }
  function layer(key) {
    if (RD[key]) return RD[key];
    const cv = mkCanvas(WPX, HPX);
    if (cv) RD[key] = cv;
    return cv;
  }
  function fadeLayers() {
    for (const k of ['scorchCv', 'sootCv']) {
      const cv = RD[k]; if (!cv) continue;
      const c = cv.getContext('2d'); c.globalCompositeOperation = 'destination-out'; c.fillStyle = `rgba(0,0,0,${k === 'sootCv' ? 0.012 : 0.0025})`; c.fillRect(0, 0, WPX, HPX); c.globalCompositeOperation = 'source-over';
    }
  }
  function scorchBlob(x, y, r, a) {
    const cv = layer('scorchCv'); if (!cv) return;
    const c = cv.getContext('2d'), n = 16, rot = Math.random() * TAU;
    c.save(); c.translate(x, y); c.rotate(rot);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
    g.addColorStop(0, `rgba(6,4,8,${0.62 * a})`); g.addColorStop(0.6, `rgba(8,6,10,${0.4 * a})`); g.addColorStop(1, 'rgba(8,6,10,0)');
    c.fillStyle = g; c.beginPath();
    for (let i = 0; i < n; i++) { const an = i / n * TAU, rr = r * (0.78 + 0.34 * Math.random()) * (i % 2 ? 1 : 1.12); const px = Math.cos(an) * rr, py = Math.sin(an) * rr * 0.9; i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.closePath(); c.fill();
    c.strokeStyle = `rgba(6,4,8,${0.3 * a})`; c.lineWidth = 2; c.lineCap = 'round'; c.beginPath();
    for (let i = 0; i < 9; i++) { const an = Math.random() * TAU, r0 = r * 0.5, r1 = r * rnd(1.0, 1.5); c.moveTo(Math.cos(an) * r0, Math.sin(an) * r0); c.lineTo(Math.cos(an) * r1, Math.sin(an) * r1); }
    c.stroke(); c.restore();
  }
  function scorchCapsule(x0, y0, x1, y1, hw, a) {
    const cv = layer('scorchCv'); if (!cv) return;
    const c = cv.getContext('2d');
    c.save(); c.lineCap = 'butt';
    const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, ex = dx / d * 0.8, ey = dy / d * 0.8;
    c.strokeStyle = `rgba(8,6,10,${0.3 * a})`; c.lineWidth = hw * 1.6;
    c.beginPath(); c.moveTo(x0 - ex, y0 - ey); c.lineTo(x1 + ex + 0.01, y1 + ey); c.stroke();
    c.strokeStyle = `rgba(6,4,8,${0.3 * a})`; c.lineWidth = hw * 0.7;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 + 0.01, y1); c.stroke();
    c.restore();
  }
  function soot(x, y, r, a) {
    const cv = layer('sootCv'); if (!cv) return;
    const c = cv.getContext('2d'), g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(6,4,8,${a})`); g.addColorStop(1, 'rgba(6,4,8,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
  }

  function reset() {
    RD.parts.length = 0; RD.flameT = -1; RD.floorGlow = 0; RD.headInit = false; RD.wrapK = 0; RD.warn = 0; RD.last = {}; RD.cells = {}; RD.shimmer.length = 0;
    RD.shotK = RD.glowK = RD.flinch = RD.slamK = RD.wingHold = RD.bank = RD.tailLag = RD.step = 0; RD.xm = false;
    for (const k of ['scorchCv', 'sootCv']) if (RD[k]) RD[k].getContext('2d').clearRect(0, 0, WPX, HPX);
  }

  // ---------- fire sprites: soft puffs in six heats, drawn once and blitted additively ----------
  const HEAT = [[255, 255, 240], [255, 236, 170], [255, 180, 60], [255, 110, 24], [210, 50, 14], [120, 20, 12]];
  const SPR = [];
  function sprites() {
    if (SPR.length || typeof document === 'undefined') return SPR;
    for (const h of HEAT) {
      const cv = mkCanvas(64, 64); if (!cv) return SPR;
      const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32), col = h.join(',');
      g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(0.45, `rgba(${col},0.55)`); g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      SPR.push(cv);
    }
    return SPR;
  }
  const SOFT = {};
  function soft(ctx, rgb, x, y, r, a) {
    let cv = SOFT[rgb];
    if (cv === undefined) {
      cv = SOFT[rgb] = mkCanvas(64, 64);
      if (cv) { const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(0.55, `rgba(${rgb},0.55)`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    }
    if (!cv) return;
    ctx.globalAlpha = a; ctx.drawImage(cv, x - r, y - r, r * 2, r * 2); ctx.globalAlpha = 1;
  }
  // a fire puff at temperature t (1 white-hot .. 0 smoke-red); additive callers set the composite mode
  function flame(ctx, x, y, r, t, a) {
    const S = sprites(); if (!S.length || a <= 0.004) return;
    ctx.globalAlpha = a > 1 ? 1 : a; ctx.drawImage(S[Math.round((1 - clamp01(t)) * 5)], x - r, y - r, r * 2, r * 2);
  }
  // the older particle API: heat h in 0..3 (0 white-hot, 3 dying red)
  const puff = (ctx, x, y, r, h, a) => flame(ctx, x, y, r, 1 - h / 3, a);

  // layered sine turbulence and a fixed table of random numbers, so the fire costs no hashing per puff
  const RT = new Float32Array(1024); for (let i = 0; i < 1024; i++) RT[i] = fr(Math.sin(i * 127.1 + 311.7) * 43758.5453);
  const hh = (i, s) => RT[(i * 31 + s * 97 + 5) & 1023];
  const turb = (x, y, T, s) => Math.sin(x * 0.07 + T * 0.05 + s) * 0.5 + Math.sin(y * 0.11 - T * 0.08 + s * 2.3) * 0.3 + Math.sin((x + y) * 0.19 + T * 0.13 + s * 0.7) * 0.2;

  function add(o) { if (RD.parts.length < 1800) RD.parts.push(o); return o; }
  const ring = (x, y, size, col, life, delay, lw) => add({ kind: 'ring', x, y, size, col, life, max: life, delay: delay || 0, lw: lw || 6 });
  const bloom = (x, y, size, life, col, delay) => add({ kind: 'bloom', x, y, size, life, max: life, col: col || '255,170,70', delay: delay || 0 });
  function sparks(x, y, n, speed, col, life) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.3, 1) * speed; add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.6, 1) * (life || 22), max: life || 22, col: col || '255,214,120', drag: 0.92 }); }
  }
  function embers(x, y, n, speed, life, up) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.2, 1) * speed;
      add({ kind: 'ember', x: x + rnd(-4, 4), y, z: rnd(0, 6), vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.5, vz: (up || 1.5) * rnd(0.5, 1.4), g: 0.045, life: rnd(0.6, 1) * (life || 70), max: life || 70, size: rnd(1.2, 2.6), heat: rnd(0, 1), drag: 0.97 });
    }
  }
  function scraps(x, y, n, speed, colors, delay) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.35, 1) * speed;
      add({ kind: 'scrap', delay: delay || 0, x, y, z: rnd(2, 12), vz: rnd(1.5, 5), g: 0.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(36, 80), max: 80, size: rnd(3.5, 8), rot: Math.random() * TAU, vr: rnd(-0.35, 0.35), color: pick(colors || [CRIM, VERM, CREAM, GILT, CRIM_D]), drag: 0.96 });
    }
  }
  function smokes(x, y, n, size, rise) {
    for (let i = 0; i < n; i++) add({ kind: 'smoke', x: x + rnd(-5, 5), y: y + rnd(-5, 5), vx: rnd(-0.3, 0.3), vy: -(rise || 0.5) * rnd(0.5, 1.2), life: rnd(34, 60), max: 60, size: size || 8, drag: 0.97 });
  }
  function dust(x, y, n, speed, delay) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; add({ kind: 'dust', delay: delay || 0, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, life: rnd(22, 40), max: 40, size: rnd(5, 10), drag: 0.93 }); }
  }
  function shimmerRing(x, y, r0, r1, life, delay) { RD.shimmer.push({ x, y, r0, r1, life, max: life, delay: delay || 0 }); }

  // ---------- the Dragon: crimson plate and gold, its wings are its front limbs (own frame, snout along +x) ----------
  const LX = -0.55, LY = -0.83, INK = '#24050a', GILT_L = '#fff0b0';
  const P2 = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
  const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const ramp = (hs) => {
    const st = hs.map(hexRgb), memo = [];
    return (b) => {
      const q = Math.round(clamp01(b) * 48); if (memo[q]) return memo[q];
      const x = q / 48 * (st.length - 1), i = Math.min(st.length - 2, Math.floor(x)), k = x - i, a = st[i], c = st[i + 1];
      return (memo[q] = `rgb(${Math.round(lerp(a[0], c[0], k))},${Math.round(lerp(a[1], c[1], k))},${Math.round(lerp(a[2], c[2], k))})`);
    };
  };
  const HIDE = ramp(['#3a0710', '#6e1019', '#a8192a', '#d8343a', '#f4685a']);
  const PLATE = ramp(['#4a0a12', '#7d1420', '#b8222e', '#e64a44', '#ff8a70']);
  const MEMB = ramp(['#2e050c', '#58101a', '#8c1a26', '#c23a3c', '#e8705a']);
  const HORN = ramp(['#5a3a14', '#a8782c', '#e8c070', '#fff2cc']);
  const GOLD = '#f6c453', GOLD_D = '#8f5a14', CLAW = ['#fff1d0', '#c9a46a', '#5a2a0a'];
  
  let FUSE = null;
  const fz = (pts) => { if (FUSE) FUSE.push(pts); };

  function path(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
  function fillP(ctx, pts, c) { path(ctx, pts); ctx.fillStyle = c; ctx.fill(); }
  function edgeP(ctx, pts, c, w) { path(ctx, pts); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
  function line(ctx, pts, c, w) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.stroke(); }
  const my = (pts, s) => pts.map((p) => [p[0], p[1] * s]);
  const litOf = (nx, ny) => nx * LX + ny * LY;
  const nrm = (p, q) => { const x = -(q[1] - p[1]), y = q[0] - p[0], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
  const off = (p, n, k) => [p[0] + n[0] * k, p[1] + n[1] * k];
  const quad = (ctx, pts) => path(ctx, pts);

  function hullPts(S, W) {
    const n = S.length, N = [];
    for (let i = 0; i < n; i++) { const a = S[Math.max(0, i - 1)], b = S[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; N.push([ty / l, -tx / l]); }
    return { N, side: (sg, k) => S.map((p, i) => [p[0] + N[i][0] * W[i] * sg * k, p[1] + N[i][1] * W[i] * sg * k]) };
  }
  function hull(ctx, S, W, pal, edge, ew, mid, cap) {
    const { N, side } = hullPts(S, W);
    for (const sg of [1, -1]) {
      const O = side(sg, 1), M = side(sg, mid || 0.5);
      for (let i = 0; i < S.length - 1; i++) {
        const s = litOf((N[i][0] + N[i + 1][0]) * sg / 2, (N[i][1] + N[i + 1][1]) * sg / 2), alt = i % 2 ? 0.03 : -0.03;
        fillP(ctx, [S[i], M[i], M[i + 1], S[i + 1]], pal(0.64 + 0.2 * s + alt)); fillP(ctx, [M[i], O[i], O[i + 1], M[i + 1]], pal(0.44 + 0.38 * s - alt));
      }
      line(ctx, M, 'rgba(30,0,6,0.3)', 0.8);
    }
    line(ctx, S, 'rgba(255,220,200,0.28)', 0.9);
    if (edge) {
      const L = side(1, 1), Rr = side(-1, 1); ctx.lineJoin = 'round';
      if (cap) edgeP(ctx, L.concat(Rr.slice().reverse()), edge, ew); else { line(ctx, L, edge, ew); line(ctx, Rr, edge, ew); }
      fz(L); fz(Rr);
    }
  }
  function outline(S, W) { const { side } = hullPts(S, W); return side(1, 1).concat(side(-1, 1).reverse()); }
  // a limb as one tapered two-tone shape through joints J with half-widths Wd
  function limb(ctx, J, Wd, pal, edge, ew) {
    const A = [], B = [];
    for (let i = 0; i < J.length; i++) { const n = i === 0 ? nrm(J[0], J[1]) : i === J.length - 1 ? nrm(J[i - 1], J[i]) : (() => { const a = nrm(J[i - 1], J[i]), b = nrm(J[i], J[i + 1]); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; })(); A.push(off(J[i], n, Wd[i])); B.push(off(J[i], n, -Wd[i])); }
    const s = litOf(...nrm(J[0], J[J.length - 1]));
    fillP(ctx, A.concat(J.slice().reverse()), pal(0.6 + 0.3 * s)); fillP(ctx, B.concat(J.slice().reverse()), pal(0.6 - 0.3 * s));
    edgeP(ctx, A.concat(B.slice().reverse()), edge, ew || 1.2);
  }
  function claws(ctx, p, dir, n, len, spread, sc) {
    ctx.save(); ctx.translate(p[0], p[1]); ctx.rotate(dir); ctx.scale(sc, sc);
    for (let i = 0; i < n; i++) { const cy = (i - (n - 1) / 2) * spread, Cc = [[2, cy - 2.6], [2 + len, cy * 1.6], [2, cy + 2.6]]; fillP(ctx, [Cc[0], Cc[1], [2, cy]], CLAW[0]); fillP(ctx, [[2, cy], Cc[1], Cc[2]], CLAW[1]); edgeP(ctx, Cc, CLAW[2], 0.7); }
    ctx.restore();
  }

  // ---------- body plan ----------
  const TORSO_S = [[40, 0], [28, 0], [12, 0], [-6, 0], [-22, 0], [-36, 0]], TORSO_W = [16, 28, 30, 24, 18, 13];
  const NECK_X = 36, NECK_W = [17, 17, 15.5, 13.5, 12], HEAD_R = 50, MOUTH_X = 57;

  function tailSpine(o) {
    const T = o.T || 0, amp = o.tailAmp == null ? 1 : o.tailAmp, S = [], W = [], cu = o.tailCurl || 0;
    for (let i = 0; i <= 5; i++) {
      const k = i / 5;
      let x = -32 - k * 56, y = Math.sin(T * 0.045 - k * 2.2 + (o.tailPh || 0)) * 7 * amp * k * k + (o.tailSwing || 0) * k * k + (o.tailBend || 0) * 30 * k * k;
      if (cu) { const a = cu * k * 2.5, dx = x + 32, c = Math.cos(a), s = Math.sin(a); x = -32 + dx * c - y * s; y = dx * s + y * c; }
      S.push([x, y]); W.push(lerp(14, 5, k));
    }
    return { S, W };
  }
  function hindPose(o, sg) {
    const st = o.step || 0, ph = (o.walk || 0) * TAU + Math.PI / 2 + (sg > 0 ? Math.PI : 0), tk = clamp01(o.tuck || 0), rc = o.reach || 0;
    const sw = Math.sin(ph) * st + rc * 0.9, up = (Math.max(0, Math.cos(ph)) * st + rc * 0.6) * (1 - tk);
    const hip = [-32, 13 * sg];
    const knee = P2([-50 + up * 2, (27 + up * 4) * sg], [-44, 14 * sg], tk), foot = P2([-50 + sw * 9, (37 + up * 5) * sg], [-62, 9 * sg], tk);
    return { hip, knee, foot, up, tk };
  }
  function drawHind(ctx, L, sg) {
    limb(ctx, [L.hip, L.knee, L.foot], [12, 7.5, 6], HIDE, GOLD_D);
    const sc = 1 + 0.24 * L.up, dir = lerp(0.12 * sg, Math.PI, L.tk);
    claws(ctx, L.foot, dir, 3, 13, 5.5, sc);
    claws(ctx, L.foot, dir + Math.PI + 0.5 * sg, 1, 8, 0, sc);
    const pad = [[L.foot[0] - 5, L.foot[1] - 6], [L.foot[0] + 5, L.foot[1] - 6], [L.foot[0] + 7, L.foot[1]], [L.foot[0] + 5, L.foot[1] + 6], [L.foot[0] - 5, L.foot[1] + 6]];
    fillP(ctx, pad.slice(0, 3).concat([L.foot]), HIDE(0.6)); fillP(ctx, pad.slice(2).concat([L.foot]), HIDE(0.3)); edgeP(ctx, pad, GOLD_D, 1);
  }

  // wing-arm keyframes for the +y side: folded into the hull, grounded (planted as a front leg), spread, wrapped round the body
  const SHD = [16, 20];
  const WC = { E: [8, 26], W: [6, 32], thumb: [13, 32], F: [[2, 33], [-2, 30], [-6, 27]], R: [-8, 22] };
  const WG = { E: [-2, 50], W: [36, 54], thumb: [52, 50], F: [[-14, 84], [-40, 74], [-52, 50]], R: [-34, 19] };
  const WS = { E: [26, 58], W: [14, 96], thumb: [30, 106], F: [[-8, 126], [-42, 110], [-64, 80]], R: [-44, 22] };
  const WW = { E: [30, 34], W: [-2, 28], thumb: [8, 26], F: [[30, 8], [8, 3], [-20, 5]], R: [-32, 12] };
  function wingPts(o, sg) {
    const w = clamp01(o.wing || 0), arms = o.arms == null ? 1 : o.arms, wr = clamp01(o.wrap || 0);
    const f = (o.flap || 0) * w * (1 - wr), bank = o.bank || 0;
    const sy = (1 - 0.32 * f * f) * (1 - bank * sg * 0.22 * w) * (1 + 0.1 * (o.crouch || 0) * (1 - w)), fx = f * 12, lag = (o.lag || 0) * w * (1 - wr), arc = Math.sin(Math.PI * w);
    const st = o.step || 0, ph = (o.walk || 0) * TAU + (sg > 0 ? Math.PI : 0), step = Math.sin(ph) * 9 * st * (1 - w), lift = Math.max(0, Math.cos(ph)) * st * (1 - w);
    const sw = (o.flare || 0) * 0.8, cs = Math.cos(sw), sn = Math.sin(sw);
    const P = (key, i, tip) => {
      const g = i == null ? WG[key] : WG[key][i], s = i == null ? WS[key] : WS[key][i], c = i == null ? WC[key] : WC[key][i], v = i == null ? WW[key] : WW[key][i];
      let p = P2(c, P2(g, s, w), arms); p = P2(p, v, wr);
      let dx = p[0] - SHD[0], dy = p[1] - SHD[1];
      if (sw) { const nx = dx * cs + dy * sn; dy = -dx * sn + dy * cs; dx = nx; }
      return [SHD[0] + dx + fx * tip * dy / 100 - lag * 10 * tip * dy / 100, (SHD[1] + dy * sy) * sg];
    };
    const E = P('E', null, 0.3), W = P('W', null, 0.8), th = P('thumb', null, 0.8);
    E[0] += arc * 6 - step * 0.3; E[1] += arc * 10 * sg + lift * 5 * sg;
    W[0] += step; th[0] += step; W[1] += lift * 2 * sg; th[1] += lift * 2 * sg;
    const br = (o.breath || 0) * (1 - w) * (1 - st); E[1] += br * 1.4 * sg; W[0] += br;
    const fan = 1 + 0.16 * Math.sin(ph) * st * (1 - w);
    return { S: [SHD[0], SHD[1] * sg], E, W, thumb: th, R: P('R', null, 0), F: [0, 1, 2].map((i) => { const q = P('F', i, 1); return [W[0] + (q[0] - W[0]) * fan, W[1] + (q[1] - W[1]) * fan]; }), f, w, lift, wr };
  }
  function drawWing(ctx, o, sg) {
    const g = wingPts(o, sg), lit = sg < 0, w = g.w, fb = -g.f * 0.1, bl = o.billow || 0;
    const ctrl = (a, b, k) => P2(g.W, P2(a, b, 0.5), 1 - k);
    const memb = (a, b, k, col) => { const c = ctrl(a, b, k); ctx.beginPath(); ctx.moveTo(g.W[0], g.W[1]); ctx.lineTo(a[0], a[1]); ctx.quadraticCurveTo(c[0], c[1], b[0], b[1]); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
    const sc = 0.15 + 0.07 * w - 0.22 * Math.max(0, bl) + 0.1 * Math.max(0, -bl), c3 = ctrl(g.F[2], g.R, 0.2);
    ctx.beginPath(); ctx.moveTo(g.S[0], g.S[1]); ctx.lineTo(g.E[0], g.E[1]); ctx.lineTo(g.W[0], g.W[1]); ctx.lineTo(g.F[2][0], g.F[2][1]); ctx.quadraticCurveTo(c3[0], c3[1], g.R[0], g.R[1]); ctx.closePath();
    ctx.fillStyle = MEMB((lit ? 0.5 : 0.3) + fb); ctx.fill();
    // pleats: each panel folded into a light and a dark half
    [[g.F[1], g.F[2]], [g.F[0], g.F[1]]].forEach(([a, b], i) => {
      memb(a, b, sc, MEMB((lit ? 0.7 + 0.15 * i : 0.36 + 0.12 * i) + fb));
      const m = P2(a, b, 0.5), c = ctrl(a, b, sc), mm = P2(m, c, 0.55);
      fillP(ctx, [g.W, a, mm], `rgba(255,${lit ? 200 : 130},${lit ? 170 : 120},${lit ? 0.18 : 0.08})`);
    });
    ctx.beginPath(); ctx.moveTo(g.F[0][0], g.F[0][1]);
    for (let i = 0; i < 3; i++) { const a = g.F[i], b = i < 2 ? g.F[i + 1] : g.R, c = ctrl(a, b, i < 2 ? sc : 0.2); ctx.quadraticCurveTo(c[0], c[1], b[0], b[1]); }
    ctx.strokeStyle = 'rgba(40,0,8,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
    for (const t of g.F) { line(ctx, [g.W, t], 'rgba(60,10,8,0.85)', 2.8); line(ctx, [g.W, P2(g.W, t, 0.93)], GOLD, 1.2); fz([g.W, t]); }
    // the arm: heavy armoured bone, the elbow raised (lighter) when planted
    limb(ctx, [g.S, g.E, g.W], [9, 7.5, 5.5], PLATE, GOLD, 1.8); fz([g.S, g.E, g.W]);
    const el = Math.hypot(g.E[0] - g.S[0], g.E[1] - g.S[1]) || 1;
    const eb = [off(g.E, nrm(g.S, g.E), 4 * sg), off(g.E, [(g.E[0] - g.S[0]) / el, (g.E[1] - g.S[1]) / el], 8), off(g.E, nrm(g.S, g.E), -4 * sg)];
    fillP(ctx, [eb[0], eb[1], g.E], HORN(lit ? 0.9 : 0.6)); fillP(ctx, [g.E, eb[1], eb[2]], HORN(lit ? 0.6 : 0.3)); edgeP(ctx, eb, GOLD_D, 0.8);
    // planted wrist: a knuckle pad with a big thumb claw and two short claws, all pointing forward
    const pdir = Math.atan2(g.thumb[1] - g.W[1], g.thumb[0] - g.W[0]), csc = 1 + 0.25 * g.lift;
    claws(ctx, g.W, pdir + 0.45 * sg, 2, 8 * (1 - 0.5 * w), 5, csc);
    const tb = [off(g.W, nrm(g.W, g.thumb), 4), g.thumb, off(g.W, nrm(g.W, g.thumb), -4)];
    fillP(ctx, [tb[0], tb[1], g.W], CLAW[0]); fillP(ctx, [g.W, tb[1], tb[2]], CLAW[1]); edgeP(ctx, tb, CLAW[2], 0.8);
    const kn = [[g.W[0] + 6, g.W[1]], [g.W[0], g.W[1] + 6], [g.W[0] - 6, g.W[1]], [g.W[0], g.W[1] - 6]];
    fillP(ctx, [kn[3], kn[0], kn[1], kn[2]].slice(0, 3).concat([g.W]), HORN(0.85)); fillP(ctx, [kn[1], kn[2], kn[3], g.W], HORN(0.45)); edgeP(ctx, kn, GOLD_D, 0.9);
  }

  function dorsal(ctx, x, s, b) {
    const pts = [[x + 10 * s, 0], [x - 4 * s, -14 * s], [x - 12 * s, -10 * s], [x - 7 * s, 0], [x - 12 * s, 10 * s], [x - 4 * s, 14 * s]];
    fillP(ctx, [pts[0], pts[1], pts[2], pts[3]], HORN(0.86 + b)); fillP(ctx, [pts[0], pts[3], pts[4], pts[5]], HORN(0.42 + b));
    edgeP(ctx, pts, GOLD_D, 1.3); line(ctx, [pts[0], pts[3]], 'rgba(255,250,220,0.6)', 0.8);
  }
  function cleaver(ctx, e, a, glow) {
    ctx.save(); ctx.translate(e[0], e[1]); ctx.rotate(a);
    const B = [[-4, 0], [6, -12], [22, -11], [42, 0], [22, 11], [6, 12]];
    fillP(ctx, [B[0], B[1], B[2], B[3]], HORN(0.9)); fillP(ctx, [B[0], B[3], B[4], B[5]], HORN(0.45));
    fillP(ctx, [[0, 0], [8, -6], [22, -4], [30, 0], [22, 4], [8, 6]], PLATE(0.7)); edgeP(ctx, B, GOLD_D, 1.4);
    line(ctx, [[2, 0], [38, 0]], `rgba(255,${170 + 70 * glow | 0},90,0.9)`, 1.2);
    ctx.restore();
  }

  // ---------- head (local: origin at the back of the skull, snout along +x) ----------
  const SKULL_S = [[0, 0], [8, 0], [18, 0], [30, 0], [42, 0], [50, 0], [55, 0]], SKULL_W = [10, 17, 19, 14, 11.5, 10, 6];
  function drawHead(ctx, o) {
    const jaw = clamp01(o.jaw || 0), glow = clamp01(o.glow || 0), blink = o.blink ? 1 : 0;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const sg of [1, -1]) {
      const lit = sg < 0, H = my([[16, 12], [2, 24], [-22, 33], [-30, 30], [-8, 19], [6, 10]], sg);
      fillP(ctx, [H[0], H[1], H[2], H[3]], HORN(lit ? 0.88 : 0.55)); fillP(ctx, [H[0], H[3], H[4], H[5]], HORN(lit ? 0.6 : 0.28)); edgeP(ctx, H, GOLD_D, 1.2);
      const J = my([[22, 17], [10, 28], [4, 27], [12, 15]], sg); fillP(ctx, J, PLATE(lit ? 0.75 : 0.35)); edgeP(ctx, J, GOLD, 1.1);
    }
    const jw = 1 + 0.2 * jaw, jx = 4 * jaw;
    const LJ = [[14, 14 * jw], [34, 13 * jw], [48 + jx, 10.5 * jw], [55 + jx, 6 * jw], [57 + jx, 0]], LJF = LJ.concat(my(LJ, -1).reverse());
    fillP(ctx, LJF, HIDE(0.22));
    for (const sg of [1, -1]) for (const [fx_, fy] of [[47, 9.5], [53, 5.5]]) { const x = fx_ + jx, y = fy * jw * sg; fillP(ctx, [[x - 2.5, y], [x + 1, y - 4.5 * sg], [x + 2.5, y]], '#fff4dc'); }
    edgeP(ctx, LJF, GOLD_D, 1.2);
    const sn = 1 - 0.22 * jaw, SX = (x) => (x > 26 ? 26 + (x - 26) * sn : x);
    if (jaw > 0.02) { flame(ctx, 46 + jx * 0.5, 0, 24, 0.9, jaw * (0.45 + 0.55 * glow)); ctx.globalAlpha = 1; }
    hull(ctx, SKULL_S.map((p) => [SX(p[0]), 0]), SKULL_W, HIDE, GOLD, 2, 0.45, true);
    if (jaw > 0.1) for (const sg of [1, -1]) { const x = SX(50), y = 8 * sg; fillP(ctx, [[x - 3, y], [x + 1.5, y + 5 * sg * jaw], [x + 2, y - sg]], '#fff4dc'); }
    const mz = [[SX(55), 0], [SX(50), -8], [SX(40), -7], [SX(36), 0], [SX(40), 7], [SX(50), 8]];
    fillP(ctx, [mz[0], mz[1], mz[2], mz[3]], PLATE(0.88)); fillP(ctx, [mz[0], mz[3], mz[4], mz[5]], PLATE(0.45)); edgeP(ctx, mz, GOLD, 1.2);
    for (const sg of [1, -1]) fillP(ctx, my([[SX(53), 3], [SX(48), 6], [SX(47), 4]], sg), INK);
    for (const sg of [1, -1]) {
      const lit = sg < 0;
      flame(ctx, 24, 10 * sg, 11, 0.7, 0.35 + 0.45 * glow); ctx.globalAlpha = 1;
      const B = my([[36, 4.5], [22, 10.5], [8, 13], [12, 7.5], [26, 3.6]], sg); fillP(ctx, B, PLATE(lit ? 0.92 : 0.5)); edgeP(ctx, B, GOLD, 1.3);
      // the eye: a sliver of light under the brow
      const sl = blink ? 0.45 : 1;
      fillP(ctx, my([[35, 7.6], [21, 14.4], [16, 14.6], [31, 7]], sg), '#3a0608');
      if (!blink) fillP(ctx, my([[33.5, 8], [21, 13.8 * sl + 0.2], [17.5, 14], [30.5, 7.8]], sg), glow > 0.5 ? '#fffbe6' : '#ffd36a');
    }
    const Cc = [[20, 0], [8, -4], [-10, -3.5], [-14, 0], [-10, 3.5], [8, 4]];
    fillP(ctx, [Cc[0], Cc[1], Cc[2], Cc[3]], HORN(0.95)); fillP(ctx, [Cc[0], Cc[3], Cc[4], Cc[5]], HORN(0.5)); edgeP(ctx, Cc, GOLD_D, 1.1);
  }

  // neck and head: the neck bends from the shoulder to a head base that sits on the aim line, so the mouth stays on it
  function neckGeom(o) {
    const yaw = clamp(o.neckYaw || 0, -1.5, 1.5), curl = clamp01(o.curl || 0), ext = o.ext || 0, dip = o.dip || 0, rear = o.rear || 0;
    const ang = yaw + curl * 1.9, Rh = (HEAD_R + 10 * ext) * (1 - 0.5 * curl) * (1 - 0.2 * dip) * (1 - 0.06 * rear);
    const hs = (o.hs == null ? 1 : o.hs) * (1 - 0.1 * dip) * (1 + 0.28 * rear);
    return { ang, hb: [Math.cos(ang) * Rh, Math.sin(ang) * Rh], hs, curl };
  }
  function drawNeckHead(ctx, o) {
    const G = neckGeom(o), NB = [NECK_X, 0], Cn = [NECK_X + 16 * (1 - G.curl * 0.6), 0], HB = G.hb;
    const Q = (t) => { const u = 1 - t; return [u * u * NB[0] + 2 * u * t * Cn[0] + t * t * HB[0], u * u * NB[1] + 2 * u * t * Cn[1] + t * t * HB[1]]; };
    hull(ctx, [[28, 0], Q(0), Q(0.35), Q(0.7), Q(1)], NECK_W, HIDE, GOLD, 2, 0.5);
    ctx.save(); ctx.translate(HB[0], HB[1]); ctx.rotate(G.ang); ctx.scale(G.hs, G.hs);
    const mark = FUSE; FUSE = null; drawHead(ctx, o); FUSE = mark;
    ctx.restore();
  }
  // the mouth in the figure's frame
  function mouthAt(o) { const G = neckGeom(o); return [G.hb[0] + Math.cos(G.ang) * MOUTH_X * G.hs, G.hb[1] + Math.sin(G.ang) * MOUTH_X * G.hs]; }

  // a lit fuse racing along the gilt edges
  function drawFuse(ctx, o) {
    const lines = FUSE; FUSE = null; if (!lines.length) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    lines.forEach((pts, i) => {
      let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      const f = clamp01((o.fuse * 1.25 - (i % 7) * 0.03) / 1.1) ; if (f <= 0 || f >= 1) return;
      const head = f * (L * 1.4) - L * 0.1;
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      for (const [lw, col] of [[4.5, 'rgba(255,150,40,0.4)'], [2.2, 'rgba(255,230,140,0.9)'], [1, 'rgba(255,255,255,1)']]) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash([L * 0.16 + 4, L * 4]); ctx.lineDashOffset = -(head - L * 0.16 - 4); ctx.stroke();
      }
    });
    ctx.setLineDash([]); ctx.restore();
  }

  // full figure in its own frame; o carries the pose
  function drawFigure(ctx, o) {
    const glow = clamp01(o.glow || 0), rear = o.rear || 0;
    FUSE = o.fuse != null && o.fuse > 0 && o.fuse < 1 ? [] : null;
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (rear) ctx.scale(1 - 0.07 * rear, 1 + 0.03 * rear);
    for (const sg of [1, -1]) drawHind(ctx, hindPose(o, sg), sg);
    const t = tailSpine(o), e = t.S[5], pr = t.S[4];
    cleaver(ctx, e, Math.atan2(e[1] - pr[1], e[0] - pr[0]), glow);
    hull(ctx, t.S, t.W, HIDE, GOLD, 1.8, 0.5);
    const br = o.breath || 0;
    ctx.save(); ctx.scale(1, 1 + 0.012 * br);
    hull(ctx, TORSO_S, TORSO_W, HIDE, GOLD, 2.2, 0.48);
    ctx.restore();
    if (glow > 0.01) {
      for (const x of [34, 22]) { const w = x === 34 ? 16 : 22; ctx.strokeStyle = `rgba(255,120,30,${0.55 * glow})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x - 7, -w); ctx.lineTo(x + 3, 0); ctx.lineTo(x - 7, w); ctx.stroke(); ctx.strokeStyle = `rgba(255,220,140,${0.8 * glow})`; ctx.lineWidth = 1.6; ctx.stroke(); }
    }
    [[6, 1.3], [-14, 1.15], [-32, 0.9]].forEach(([x, s], i) => dorsal(ctx, x, s, i % 2 ? -0.05 : 0));
    drawWing(ctx, o, 1); drawWing(ctx, o, -1);
    drawNeckHead(ctx, o);
    if (FUSE) drawFuse(ctx, o);
    FUSE = null;
    ctx.restore();
  }

  function drawShadow(ctx, o) {
    const lift = clamp01(o.lift || 0), sc = 1 - 0.2 * lift;
    const t = tailSpine(o), e = t.S[5], G = neckGeom(o);
    const hd = [[G.hb[0] - 14 * G.hs, -17 * G.hs], [G.hb[0] + 40 * G.hs, -12 * G.hs], [G.hb[0] + 57 * G.hs, 0], [G.hb[0] + 40 * G.hs, 12 * G.hs], [G.hb[0] - 14 * G.hs, 17 * G.hs]];
    const shapes = [outline(TORSO_S, TORSO_W), outline(t.S, t.W), [[e[0], e[1] - 16], [e[0] - 38, e[1]], [e[0], e[1] + 16]], hd];
    for (const sg of [1, -1]) { const g = wingPts(o, sg); shapes.push([g.S, g.E, g.W, g.thumb].concat(g.F, [g.R])); const L = hindPose(o, sg); shapes.push([L.hip, L.knee, [L.foot[0] + 12, L.foot[1]], [L.foot[0] - 6, L.foot[1]]]); }
    const pass = (k, a) => {
      ctx.save(); ctx.scale(sc * k, sc * k); ctx.fillStyle = `rgba(8,12,24,${a})`; ctx.beginPath();
      for (let s of shapes) {
        let ar = 0; for (let i = 0; i < s.length; i++) { const p = s[i], q = s[(i + 1) % s.length]; ar += p[0] * q[1] - q[0] * p[1]; }
        if (ar < 0) s = s.slice().reverse();
        ctx.moveTo(s[0][0], s[0][1]); for (let i = 1; i < s.length; i++) ctx.lineTo(s[i][0], s[i][1]); ctx.closePath();
      }
      ctx.fill('nonzero'); ctx.restore();
    };
    if (lift > 0.25) pass(1.08, 0.09 * lift);
    pass(1, 0.36 - 0.13 * lift);
  }
  const tankShell = (ctx, p, o) => {
    // six folded panels of the tank hull; they hinge open at the rim like a cracked egg
    const Rr = 19, open = o.shellOpen, beta = open * Math.PI * 0.94, cb = Math.cos(beta), sb = Math.sin(beta);
    for (let i = 0; i < 6; i++) {
      const a0 = p.hull + i * TAU / 6 + 0.2, vs = [[0, 0], [0.92, -0.5], [1.0, 0], [0.92, 0.5]];
      const pts = vs.map(([rho, da]) => { const a = a0 + da * 0.5236, rr = Rr * (1 + (rho - 1) * cb); return [Math.cos(a) * rr, Math.sin(a) * rr]; });
      ctx.save(); ctx.translate(p.x, p.y - (o.liftPx || 0));
      quad(ctx, pts);
      if (cb > 0) {
        ctx.fillStyle = i % 2 ? '#f26b3a' : '#ec5e2e'; ctx.fill();
        ctx.fillStyle = `rgba(20,4,4,${0.28 * sb})`; ctx.fill();
        ctx.strokeStyle = '#b8431d'; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(pts[0][0] * 0.3, pts[0][1] * 0.3); ctx.lineTo((pts[1][0] + pts[3][0]) / 2 * 0.9, (pts[1][1] + pts[3][1]) / 2 * 0.9); ctx.stroke();
      } else {
        const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Rr * 1.8);
        g.addColorStop(0, '#ffb35a'); g.addColorStop(0.25, '#f6ead0'); g.addColorStop(1, '#d9c49a');
        ctx.fillStyle = g; ctx.fill(); ctx.fillStyle = `rgba(20,4,4,${0.2 * sb})`; ctx.fill();
        ctx.strokeStyle = GILT; ctx.lineWidth = 1.5; ctx.stroke();
      }
      ctx.restore();
    }
  };

  function crackLines(ctx, p, o) {
    // the glowing cracks across the hull, with a lit fuse racing along them
    const f = o.crack, Rr = 18;
    if (f <= 0) return;
    ctx.save(); ctx.translate(p.x, p.y - (o.liftPx || 0));
    const rays = 6, ring = Math.max(0, (f - 0.55) / 0.45), rad = Math.min(1, f / 0.55);
    for (let i = 0; i < rays; i++) {
      const a0 = p.hull + i * TAU / rays + 0.2 + Math.PI / 6, pts = [[0, 0]];
      for (let s = 1; s <= 5; s++) { const rr = Rr * rad * s / 5, aj = a0 + Math.sin(i * 7.3 + s * 2.1) * 0.22; pts.push([Math.cos(aj) * rr, Math.sin(aj) * rr]); }
      const path = () => { ctx.beginPath(); pts.forEach((q, k) => (k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); };
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.strokeStyle = INK; ctx.lineWidth = 3.2; path(); ctx.stroke();
      ctx.strokeStyle = GILT_L; ctx.lineWidth = 1.5; path(); ctx.stroke();
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,150,40,${0.45 + 0.3 * Math.sin(RD.T * 0.7 + i)})`; ctx.lineWidth = 5.5; path(); ctx.stroke(); ctx.restore();
    }
    if (ring > 0) {
      ctx.strokeStyle = INK; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.arc(0, 0, Rr * 0.9, p.hull, p.hull + TAU * ring); ctx.stroke();
      ctx.strokeStyle = GILT_L; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.restore();
  }

  const back = (k) => { const x = k - 1; return 1 + 2.70158 * x * x * x + 1.70158 * x * x; };
  const beatF = (u) => (u < 0.4 ? -Math.cos(Math.PI * u / 0.4) : Math.cos(Math.PI * (u - 0.4) / 0.6));

  // the transformation, as a function of its clock t (0..84): crack, hull panels open, wing-arms punch out and plant, neck and tail unroll, rear up
  function xfPose(o, t, full) {
    o.crack = sst(t, 1, 18); o.shellOpen = sst(t, 9, 38);
    o.scale = SC * lerp(0.45, 1, sst(t, 8, 46));
    o.arms = back(sst(t, 14, 34)); o.step = 0; o.wing = 0;
    const un = sst(t, 22, 52);
    o.curl = 1 - un; o.hs = lerp(0.6, 1, un); o.tailCurl = 1 - sst(t, 26, 58);
    o.fuse = full ? clamp01((t - 4) / 56) : null;
    if (full) {
      const r = sst(t, 50, 62) * (1 - sst(t, 72, 84));
      o.rear = r; o.wing = sst(t, 54, 66) * (1 - sst(t, 70, 84)); o.flap = 0.55 * o.wing; o.jaw = r * 0.9; o.glow = r; o.ext = r;
      o.scale *= 1 + 0.05 * r;
    }
  }

  function poseOf(p) {
    const T = RD.T, dgT = p.dgT, xf = dgT < DG.XF_DUR, isBack = p.form !== 'dragon', fl = p.dgFl || 0, fz = p.dgFz || 0, st = RD.step;
    const o = {
      T, walk: RD.gait, step: st, wing: 0, arms: 1, flap: 0, lag: 0, billow: 0, bank: 0, flare: 0, wrap: RD.wrapK, tuck: 0, reach: 0, crouch: 0,
      neckYaw: clamp(wrap(RD.headAng - RD.body), -1.45, 1.45), curl: 0, ext: 0, dip: 0, rear: 0, hs: 1, jaw: 0, glow: 0, blink: RD.blink > 0, breath: Math.sin(T * 0.05),
      tailAmp: 1 + 0.8 * st, tailPh: 0, tailSwing: Math.sin(RD.gait * TAU) * st * 9, tailBend: 0, tailCurl: 0, fuse: null, lift: fz, liftPx: 0,
      scale: SC, rock: Math.sin(RD.gait * TAU) * 0.04 * st, offx: 0, offy: Math.sin(RD.gait * TAU) * 1.4 * st, shellOpen: 1, crack: 1, alpha: 1, fz, heading: RD.body
    };
    if (xf) {
      o.heading = p.hull;
      if (!isBack) {
        o.neckYaw = 0;
        if (RD.xm) { xfPose(o, 30 + (dgT - 48) * 1.5, true); o.shellOpen = 1; o.crack = 1; } else xfPose(o, dgT, true);
      } else {
        xfPose(o, dgT, false); o.neckYaw = 0; o.tailSwing = 0; o.rock = 0; o.offy = 0;
      }
      o.wrap = RD.wrapK; o.breath = 0;
      return o;
    }
    // formed: ground, take-off, flight, landing
    const hold = RD.wingHold;
    o.flap = RD.flap; o.lag = clamp(RD.flapV * 7, -1, 1); o.billow = o.lag;
    if (fl === 0) {
      o.wing = hold; o.flare = hold * 0.5; o.flap = 0.5 * hold * (1 - o.wrap); o.crouch = RD.slamK; o.lag = o.billow = 0; o.step = st * (1 - hold);
    } else if (fl === 1) {
      const t = p.dgFlT / FL.rise;
      o.crouch = sst(t, 0, 0.2) * (1 - sst(t, 0.3, 0.42)); o.wing = sst(t, 0.26, 0.8); o.tuck = sst(t, 0.45, 1); o.step = 0; o.tailSwing = 0; o.rock = 0; o.offy = 0;
    } else if (fl === 2) {
      o.wing = 1; o.tuck = 1; o.step = 0; o.tailSwing = 0; o.rock = 0;
    } else {
      const t = p.dgFlT / FL.land;
      o.wing = 1; o.flare = sst(t, 0, 0.5); o.tuck = 1 - sst(t, 0.1, 0.7); o.reach = sst(t, 0.2, 0.9); o.crouch = 0.5 * sst(t, 0.8, 1); o.step = 0; o.tailSwing = 0; o.rock = 0; o.lag = o.billow = 0;
    }
    if (fl > 0) {
      o.bank = RD.bank; o.offy -= RD.bank * 6 * fz; o.rock = RD.bank * 0.07 * fz; o.tailBend = -RD.tailLag; o.neckYaw = clamp(o.neckYaw - RD.tailLag * 0.2, -1.45, 1.45);
      o.liftPx = 22 * fz + 2.5 * o.flap * o.wing * fz;
    }
    o.jaw = Math.max(RD.jawK, clamp01(RD.shotK * 1.5)); o.glow = Math.max(RD.glowK, RD.shotK); o.ext = Math.max(RD.breathK, RD.shotK);
    if (fl > 0) o.dip = RD.breathK;
    if (RD.flinch > 0.02) { o.offx -= RD.flinch * 4; o.offy += RD.flinchA * RD.flinch * 3; o.jaw = Math.max(o.jaw, RD.flinch * 0.6); o.crouch = Math.max(o.crouch, RD.flinch * 0.5); o.ext -= RD.flinch * 0.4; o.rock += RD.flinchA * RD.flinch * 0.05; }
    if (fl === 0 && st < 0.05 && !RD.shotK && !RD.breathK) o.neckYaw += Math.sin(T * 0.021) * 0.04;
    o.crouch = Math.max(o.crouch, o.wrap * 0.3);
    o.scale = SC * (1 + 0.01 * Math.sin(T * 0.07)) * (1 - 0.04 * o.crouch);
    o.alpha = 1;
    return o;
  }

  function drawGroundShadow(ctx, p, o) {
    if (o.shellOpen > 0.5 && o.scale < SC * 0.5) return;
    const l = clamp01(o.lift);
    ctx.save(); ctx.translate(p.x + (4 + 30 * l) * SC, p.y + (7 + 46 * l) * SC); ctx.rotate(o.heading); ctx.scale(o.scale, o.scale);
    drawShadow(ctx, o); ctx.restore();
  }

  function drawPlayer(ctx, p, sim) {
    const o = poseOf(p);
    drawGroundShadow(ctx, p, o);
    if (o.shellOpen < 0.2) {
      // the tank itself, until the cracks open
      ctx.save();
      const j = p.dgT < DG.XF_DUR && p.form === 'dragon' ? sst(p.dgT, 0, 10) * (1 - sst(p.dgT, 10, 18)) * 1.6 : 0;
      if (j) ctx.translate(Math.sin(RD.T * 2.3) * j, Math.cos(RD.T * 1.9) * j);
      R.drawTank(ctx, p);
      ctx.restore();
    }
    if (o.shellOpen >= 0.02 || o.scale > 0.4) {
      if (o.crack >= 0.98 || o.shellOpen > 0.05) {
        // glow of the burning interior leaking out of the egg
        if (o.shellOpen < 1) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          flame(ctx, p.x, p.y, 54, 0.75, 0.9 * (1 - o.shellOpen * 0.5)); flame(ctx, p.x, p.y, 30, 1, 0.7 * (1 - o.shellOpen * 0.5));
          ctx.restore(); ctx.globalAlpha = 1;
        }
        ctx.save(); ctx.translate(p.x, p.y - o.liftPx); ctx.rotate(o.heading); ctx.translate(o.offx, o.offy); ctx.rotate(o.rock); ctx.scale(o.scale, o.scale);
        ctx.globalAlpha = o.alpha;
        drawFigure(ctx, o);
        ctx.restore();
        const m = mouthAt(o), cr = Math.cos(o.rock), sr = Math.sin(o.rock), ch = Math.cos(o.heading), sh = Math.sin(o.heading);
        const mx = m[0] * o.scale, my_ = m[1] * o.scale, rx = mx * cr - my_ * sr + o.offx, ry = mx * sr + my_ * cr + o.offy;
        RD.mouth = { x: p.x + rx * ch - ry * sh, y: p.y - o.liftPx + rx * sh + ry * ch };
        RD.mouthO = o;
      }
    }
    if (o.shellOpen < 0.995) tankShell(ctx, p, o);
    if (o.shellOpen < 0.2) crackLines(ctx, p, o);
    if (p.dgGd > 0 || RD.wrapK > 0.05) drawGuardFx(ctx, p, o);
  }

  function drawGuardFx(ctx, p, o) {
    const k = RD.wrapK, pulse = RD.guardPulse;
    ctx.save(); ctx.translate(p.x, p.y - o.liftPx); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,200,110,${0.16 * k + 0.5 * pulse})`; ctx.lineWidth = 2 + 4 * pulse; ctx.setLineDash([7, 6]); ctx.lineDashOffset = -RD.T * 0.5;
    ctx.beginPath(); ctx.arc(0, 0, GD.r - 2 + 4 * pulse, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    if (p.dgGd > 0) { const left = 1 - p.dgGd / GD.max; ctx.strokeStyle = left < 0.25 ? `rgba(255,90,60,${0.6 + 0.4 * Math.sin(RD.T * 0.9)})` : 'rgba(255,230,160,0.7)'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, GD.r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke(); }
    ctx.restore();
  }

  function drawLeaving(ctx, p, k) {
    const o = poseOf(Object.assign({}, p, { dgT: DG.XF_DUR, dgFl: 0, dgFz: 0, form: 'dragon' }));
    o.wrap = sst(k, 0, 0.45); o.scale *= lerp(1, 0.55, k); o.alpha = 1 - sst(k, 0.3, 1); o.fuse = null; o.step = 0;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(o.heading); ctx.scale(o.scale, o.scale); ctx.globalAlpha = o.alpha;
    drawFigure(ctx, o); ctx.restore();
  }

  function noMarks(t) { return t.form === 'dragon' || t.dgT > 0; }

  RD.pose = poseOf;

  // ---------- fire, style 3: one turbulent body of soft additive puffs, white-hot core cooling to red, a little smoke ----------
  // k: 1 fresh .. 0 dying; e: fade in / out envelope
  function blazeStrip(ctx, f, k, e, T, dens, wall) {
    const x0 = f.x0, y0 = f.y0, x1 = f.x1, y1 = f.y1, hw = wall ? 12 : f.hw, L = Math.hypot(x1 - x0, y1 - y0) || 1, dx = (x1 - x0) / L, dy = (y1 - y0) / L, nx = -dy, ny = dx;
    const seed = (f.t0 * 7 + ((x0 * 0.37 + y0 * 0.91) | 0)) & 255, away = wall ? (f.face === 'L' ? -1 : f.face === 'R' ? 1 : 0) : 0, awy = wall ? (f.face === 'T' ? -1 : f.face === 'B' ? 1 : 0) : 0;
    const rise = hw * 2.7 * (0.4 + 0.6 * k) * (wall ? 1.3 : 1), rk = Math.pow(0.5 / dens, 0.3) * 1.2;
    const sr = (x, j) => Math.floor(x + hh(seed, j)), n = Math.max(1, sr(L * dens * (0.45 + 0.55 * k), 21));
    // floor glow
    const ng = sr(L * dens * 0.3, 22);
    for (let i = 0; i < ng; i++) { const s = (i + 0.5) / ng * L; flame(ctx, x0 + dx * s, y0 + dy * s, hw * 1.4, 0.45, 0.13 * (0.3 + 0.7 * k) * e); }
    for (let i = 0; i < n; i++) {
      const ph = fr(T * (0.012 + 0.008 * hh(i, seed + 1)) + hh(i, seed + 2)), s = hh(i, seed + 3) * L, u = (hh(i, seed + 4) - 0.5) * 1.6;
      const bx = x0 + dx * s + nx * u * hw, by = y0 + dy * s + ny * u * hw, tb = turb(bx, by - ph * rise, T, seed);
      const x = bx + tb * 7 * ph + away * ph * 9, y = by - ph * rise * (0.7 + 0.3 * hh(i, seed + 5)) + awy * ph * 6;
      const temp = ((1 - ph) * (0.5 + 0.5 * (1 - Math.abs(u))) * (0.5 + 0.5 * k) + 0.06 * k) * 0.88;
      flame(ctx, x, y, hw * (0.55 + 0.4 * hh(i, seed + 6)) * (1 - ph * 0.4) * rk, temp, Math.sin(Math.PI * Math.min(1, ph * 1.1 + 0.08)) * 0.6 * (0.35 + 0.65 * temp) * e);
    }
    // white-hot root along the strip
    if (k > 0.2) {
      const nr = sr(L * dens * 0.4, 23);
      for (let i = 0; i < nr; i++) { const s = (i + 0.5) / nr * L, wv = Math.sin(s * 0.13 + T * 0.1) * hw * 0.2; flame(ctx, x0 + dx * s + nx * wv, y0 + dy * s + ny * wv - hw * 0.15, hw * 0.75, 0.9, 0.22 * k * e); }
    }
  }
  function blazePatch(ctx, f, k, e, T) {
    const hw = f.hw, seed = (f.t0 * 7 + ((f.x0 * 0.37 + f.y0 * 0.91) | 0)) & 255, rise = hw * 1.9 * (0.4 + 0.6 * k);
    const n = clamp(Math.round(hw * hw * 0.045 * (0.45 + 0.55 * k)), 8, 80);
    flame(ctx, f.x0, f.y0, hw * 1.5, 0.45, 0.2 * (0.3 + 0.7 * k) * e);
    for (let i = 0; i < n; i++) {
      const ph = fr(T * (0.012 + 0.008 * hh(i, seed + 1)) + hh(i, seed + 2)), an = hh(i, seed + 3) * TAU, rr = Math.sqrt(hh(i, seed + 4)) * hw * 0.85;
      const bx = f.x0 + Math.cos(an) * rr, by = f.y0 + Math.sin(an) * rr * 0.86, tb = turb(bx, by - ph * rise, T, seed);
      const temp = ((1 - ph) * (0.5 + 0.5 * (1 - rr / hw)) * (0.5 + 0.5 * k) + 0.06 * k) * 0.9;
      flame(ctx, bx + tb * 7 * ph, by - ph * rise * (0.7 + 0.3 * hh(i, seed + 5)), hw * (0.3 + 0.2 * hh(i, seed + 6)) * (1 - ph * 0.4), temp, Math.sin(Math.PI * Math.min(1, ph * 1.1 + 0.08)) * 0.6 * (0.35 + 0.65 * temp) * e);
    }
    if (k > 0.2) for (let i = 0; i < 4; i++) { const an = i / 4 * TAU + seed + T * 0.03; flame(ctx, f.x0 + Math.cos(an) * hw * 0.3, f.y0 + Math.sin(an) * hw * 0.25 - hw * 0.1, hw * 0.45, 0.9, 0.22 * k * e); }
  }
  const smokeBit = (ctx, x, y, r, a) => soft(ctx, '60,52,58', x, y, r, a);

  const fireEnv = (f, sim) => sst(sim.tick - f.t0, 0, 10) * sst(f.end - sim.tick, 0, 30);

  // the body of all floor fire and the breath is drawn at half size into one layer, then added to the floor in one go
  function drawFires(ctx, sim) {
    const F = sim.dgFires; if (!F.length) return;
    const T = RD.T, tick = sim.tick;
    let tot = 0;
    for (const f of F) if (f.kind !== 'patch') tot += Math.hypot(f.x1 - f.x0, f.y1 - f.y0);
    const dens = clamp(300 / (tot + 1), 0.07, 0.5);
    for (const f of F) {
      const e = fireEnv(f, sim); if (e <= 0.01) continue;
      const k = clamp01((f.end - tick) / DG.BURN);
      if (f.kind === 'patch') blazePatch(ctx, f, k, e, T);
      else blazeStrip(ctx, f, k, e, T, f.kind === 'wall' ? 0.4 : dens, f.kind === 'wall');
    }
  }
  function drawFireSmoke(ctx, sim) {
    const F = sim.dgFires, T = RD.T, tick = sim.tick;
    for (const f of F) {
      const e = fireEnv(f, sim); if (e <= 0.01) continue;
      const k = clamp01((f.end - tick) / DG.BURN), ph = fr(T * 0.005 + (f.t0 * 0.13 % 1)), len = Math.hypot(f.x1 - f.x0, f.y1 - f.y0), t = hh(f.t0, 8);
      smokeBit(ctx, lerp(f.x0, f.x1, t) + Math.sin(T * 0.02 + f.t0) * 6, lerp(f.y0, f.y1, t) - f.hw * (f.kind === 'wall' ? 2 : 2.6) * (0.9 + ph * 0.8), (f.kind === 'patch' ? f.hw * 0.5 : 10) + ph * 16, 0.14 * Math.sin(Math.PI * ph) * (0.5 + 0.8 * (1 - k)) * e);
      if (len > 40) { const t2 = hh(f.t0, 9); smokeBit(ctx, lerp(f.x0, f.x1, t2), lerp(f.y0, f.y1, t2) - f.hw * 2.4 * (0.9 + (1 - ph) * 0.8), 10 + (1 - ph) * 14, 0.12 * Math.sin(Math.PI * (1 - ph)) * (0.5 + 0.8 * (1 - k)) * e); }
    }
    ctx.globalAlpha = 1;
  }
  let FIRE_CV = null;
  function fireLayer() {
    if (FIRE_CV === null) { const cv = mkCanvas(WPX >> 1, HPX >> 1); FIRE_CV = cv ? { cv, c: cv.getContext('2d') } : false; }
    return FIRE_CV;
  }

  // the fireball in flight: a hot head and a turbulent tail of puffs; the dive-bomb is the same ball falling
  function ballBlaze(ctx, x, y, ang, T, seed, len, r) {
    const c = Math.cos(ang), s = Math.sin(ang);
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 13; j++) {
      const d = j * len / 12, tw = Math.sin(T * 0.4 + j * 0.9 + seed) * (1 + j * 0.45), q = j / 12;
      flame(ctx, x - c * d - s * tw, y - s * d + c * tw, r * (1 - q * 0.4), 0.9 - q * 0.7, 0.75 * (1 - q * 0.55));
    }
    flame(ctx, x, y, r * 1.5, 0.75, 0.55); flame(ctx, x, y, r * 0.85, 1, 0.95); flame(ctx, x, y, r * 0.4, 1, 1);
  }
  function drawBalls(ctx, sim) {
    const T = RD.T;
    ctx.save();
    for (const b of sim.dgBalls) ballBlaze(ctx, b.x, b.y, b.ang, T, b.id, 56, 14 * (0.92 + 0.08 * Math.sin(T * 0.9 + b.id)));
    for (const d of sim.dgDrops) {
      const pos = (k) => [lerp(d.sx, d.x, k), lerp(d.sy, d.y, k) - (1 - k) * 28 - Math.sin(k * Math.PI) * 74], k = d.t / FL.drop, p0 = pos(k), p1 = pos(Math.max(0, k - 0.04));
      ballBlaze(ctx, p0[0], p0[1], Math.atan2(p0[1] - p1[1], p0[0] - p1[0]) || -1.5, T, d.sx, 46, 12 + 6 * k);
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }

  function dropMarks(ctx, sim) {
    for (const d of sim.dgDrops) {
      const k = d.t / FL.drop;
      ctx.save(); ctx.translate(d.x, d.y);
      ctx.strokeStyle = `rgba(255,150,60,${0.35 + 0.4 * k})`; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -RD.T;
      ctx.beginPath(); ctx.arc(0, 0, FL.dropR, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'lighter'; flame(ctx, 0, 0, FL.dropR * (0.5 + 0.5 * k), 0.4, 0.1 + 0.3 * k * k);
      ctx.restore(); ctx.globalAlpha = 1;
    }
  }

  // ---------- fire breath ----------
  function rayAt(c, i) {
    const N = c.n, u = -1 + 2 * i / (N - 1), a = c.ang + u * Math.atan(BR.flare);
    return { sx: c.ox - c.s * u * BR.h0, sy: c.oy + c.c * u * BR.h0, ca: Math.cos(a), sa: Math.sin(a), u };
  }
  function breathPoly(c, T, shrinkL, shrinkS, wob, scratch) {
    const N = c.n, pts = scratch || [], dx = c.c, dy = c.s, nx = -c.s, ny = c.c;
    const tr = (x, y) => { const rx = x - c.ox, ry = y - c.oy, s = rx * dx + ry * dy, l = rx * nx + ry * ny; return [c.ox + dx * s * shrinkS + nx * l * shrinkL, c.oy + dy * s * shrinkS + ny * l * shrinkL]; };
    pts.length = 0;
    for (let i = 0; i < N; i++) {
      const r = rayAt(c, i), len = c.len[i], blocked = c.hit[i];
      const fl = blocked ? 1 - 0.03 * (0.5 + 0.5 * Math.sin(T * 0.6 + i * 1.3)) : 0.88 + 0.1 * Math.sin(T * 0.37 + i * 1.7) + 0.05 * Math.sin(T * 0.93 + i * 0.9);
      const wv = wob * Math.sin(len * 0.02 - T * 0.4 + i * 0.5) * (i === 0 || i === N - 1 ? 1 : 0.35);
      pts.push(tr(r.sx + r.ca * len * fl - r.sa * wv, r.sy + r.sa * len * fl + r.ca * wv));
    }
    const first = rayAt(c, 0), last = rayAt(c, N - 1);
    pts.unshift(tr(first.sx, first.sy)); pts.push(tr(last.sx, last.sy));
    return pts;
  }
  const polyPath = (ctx, pts) => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };

  // the ray fan seen as a table of (start, direction, length) read back from the polygon
  function brRays(poly, c) {
    const n = poly.length - 2, A = poly[0], B = poly[poly.length - 1], Rr = [];
    let max = 0;
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) : 0.5, s = [lerp(A[0], B[0], k), lerp(A[1], B[1], k)], e = poly[i + 1], l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1;
      Rr.push({ s, l, dx: (e[0] - s[0]) / l, dy: (e[1] - s[1]) / l, open: c && !c.hit[i] ? 1 : 0 }); if (l > max) max = l;
    }
    const m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], mid = Rr[Math.floor(n / 2)];
    return { R: Rr, max, m, ax: mid.dx, ay: mid.dy };
  }
  function brRayAt(Cn, u) { const f = clamp01((u + 1) / 2) * (Cn.R.length - 1), i = Math.min(Cn.R.length - 2, Math.floor(f)), t = f - i, a = Cn.R[i], b = Cn.R[i + 1]; return { sx: lerp(a.s[0], b.s[0], t), sy: lerp(a.s[1], b.s[1], t), dx: lerp(a.dx, b.dx, t), dy: lerp(a.dy, b.dy, t), l: Math.min(a.l, b.l), open: a.open && b.open }; }

  const BPUFFS = 150, polyA = [], polyB = [];
  function drawBreath(ctx, sim, p) {
    const c = p.dgCone; if (!c || !p.dgBrOn) return;
    const T = RD.T, poly = breathPoly(c, T, 1, 1, 2, polyA), Cn = brRays(poly, c), M = Math.min(Cn.max, 720), ramp_ = sst(p.dgBrT, 0, 8);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    // splash first (it is not clipped to the fan): fire flattened by a wall rolls along it
    ctx.save(); polyPath(ctx, breathPoly(c, T, 1.12, 1, 0, polyB)); ctx.clip();
    for (let d = 0; d < M; d += 36) flame(ctx, Cn.m[0] + Cn.ax * d, Cn.m[1] + Cn.ay * d, 30 + d * 0.16, 0.4, 0.1 * ramp_);
    const spl = [];
    for (let i = 0; i < BPUFFS; i++) {
      const ph = fr(T * (0.016 + 0.006 * hh(i, 2)) + hh(i, 3)), u = (hh(i, 4) * 2 - 1) * (0.85 + 0.15 * ph), r0 = brRayAt(Cn, u);
      let d = Math.pow(ph, 0.9) * M * 1.08, x, y, sp = 0, tip = 1;
      // a ray that ends in open air is the advancing front: the flame thins out there instead of splashing
      if (r0.open) { if (d > r0.l) continue; tip = clamp01((r0.l - d) / 40); x = r0.sx + r0.dx * d; y = r0.sy + r0.dy * d; }
      else if (d > r0.l - 6) {
        const ex = Math.min(d - (r0.l - 6), 34), sd = hh(i, 5) < 0.5 ? -1 : 1; d = r0.l - 6; sp = ex;
        x = r0.sx + r0.dx * d - r0.dy * ex * 0.9 * sd; y = r0.sy + r0.dy * d + r0.dx * ex * 0.9 * sd;
      } else { x = r0.sx + r0.dx * d; y = r0.sy + r0.dy * d; }
      const tw = turb(x, y, T, 3) * (3 + d * 0.06);
      x += -r0.dy * tw; y += r0.dx * tw;
      const t = d / M, r = (7 + d * 0.1) * (0.75 + 0.5 * hh(i, 6)) + sp * 0.15;
      const temp = ((1 - t) * (0.45 + 0.45 * (1 - u * u)) + 0.04 - sp * 0.004) * 0.88;
      const a = (0.3 - 0.15 * t) * Math.min(1, ph * 10) * (1 - Math.max(0, (ph - 0.85) / 0.15) * 0.8) * ramp_ * tip;
      if (sp > 0) spl.push(x, y, r, temp, a); else flame(ctx, x, y, r, temp, a * (0.4 + 0.6 * clamp01(temp + 0.2)));
    }
    // the white-hot core from the mouth
    const core = brRayAt(Cn, 0).l;
    for (let d = 0; d < Math.min(core, M * 0.55); d += 9) { const t = d / M, tw = turb(d, 0, T, 7) * d * 0.04; flame(ctx, Cn.m[0] + Cn.ax * d - Cn.ay * tw, Cn.m[1] + Cn.ay * d + Cn.ax * tw, 13 * (1 - t) + 4, 0.97, 0.3 * (1 - t * 1.6) * ramp_); }
    ctx.restore();
    for (let j = 0; j < spl.length; j += 5) flame(ctx, spl[j], spl[j + 1], spl[j + 2], spl[j + 3], spl[j + 4] * (0.4 + 0.6 * clamp01(spl[j + 3] + 0.2)));
    ctx.restore(); ctx.globalAlpha = 1;
  }

  // in the air the rays start under the body: the fire visibly leaves the head and drops into them
  function drawAirJet(ctx, p) {
    const c = p.dgCone, m = RD.mouth; if (!c || !p.dgBrOn || !p.dgFl || !m) return;
    const T = RD.T, tx = c.ox + c.c * 36, ty = c.oy + c.s * 36, n = 14;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < n; j++) {
      const q = (j + fr(T * 0.08)) / n, x = lerp(m.x, tx, q), y = lerp(m.y, ty, q), tw = turb(x, y, T, 4) * 7 * q;
      flame(ctx, x + tw, y, 8 + 14 * q, 1 - q * 0.45, 0.5);
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }

  // ---------- the flame column of the transformation ----------
  function drawColumn(ctx, sim) {
    if (RD.flameT < 0 || !RD.flameAt) return;
    const t = RD.flameT; if (t > 100) return;
    const a = sst(t, 0, 5) * (1 - sst(t, 50, 100)), T = RD.T, bx = RD.flameAt.x, by = RD.flameAt.y - 6;
    const H = (60 + 380 * sst(t, 0, 14)) * (1 - 0.35 * sst(t, 56, 100));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    flame(ctx, bx, by, 46 * a + 8, 0.4, 0.55 * a);
    for (let i = 0; i < 120; i++) {
      const u = fr(T * 0.02 * (0.8 + 0.5 * hh(i, 12)) + hh(i, 13)), w = 26 * (1 - u * 0.35) + u * u * 34;
      const x = bx + (hh(i, 14) * 2 - 1) * w * 0.7 + turb(bx, by - u * H, T, 2) * 12 * u, y = by - u * H * (0.55 + 0.45 * hh(i, 15));
      flame(ctx, x, y, (15 + 12 * hh(i, 16)) * (1 + u * 0.6), (1 - u) * 0.62 + 0.08, Math.sin(Math.PI * Math.min(1, u * 1.05 + 0.04)) * 0.4 * a);
    }
    for (let j = 0; j < 12; j++) { const u = j / 11; flame(ctx, bx + Math.sin(T * 0.3 + j) * 3, by - u * H * 0.6, 12 * (1 - u * 0.5), 0.95, 0.22 * a * (1 - u * 0.6)); }
    flame(ctx, bx, by - H, 70 * a + 8, 0.35, 0.3 * a);
    ctx.restore(); ctx.globalAlpha = 1;
  }

  // a tank alight: its blaze grows with heat
  function drawBurningTanks(ctx, sim) {
    const T = RD.T;
    for (const t of sim.tanks) {
      if (!(t.heat > 0) || !t.alive) continue;
      const h = clamp01(t.heat), n = 6 + Math.round(20 * h), r = t.r, sd = (t.id * 13) & 255;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      flame(ctx, t.x, t.y - r * 0.2, r * (1.2 + 0.6 * h), 0.45, 0.2 + 0.3 * h);
      for (let i = 0; i < n; i++) {
        const ph = fr(T * (0.02 + 0.012 * hh(i, sd + 1)) + hh(i, sd + 2)), bx = t.x + (hh(i, sd + 3) * 2 - 1) * r * 0.85, by = t.y + (hh(i, sd + 4) * 2 - 1) * r * 0.55;
        const tb = turb(bx, by - ph * r * 2, T, sd), temp = (1 - ph) * (0.3 + 0.65 * h) + 0.04;
        flame(ctx, bx + tb * 4 * ph, by - ph * r * (1 + 1.6 * h), r * (0.32 + 0.3 * hh(i, sd + 5)) * (1 - ph * 0.4), temp, Math.sin(Math.PI * Math.min(1, ph * 1.1 + 0.08)) * (0.35 + 0.35 * h));
      }
      if (h > 0.55) flame(ctx, t.x, t.y - r * 0.3, r * 0.6, 1, 0.45 * (h - 0.4));
      ctx.restore();
      if (h > 0.4 && (T + t.id) % 3 === 0) smokeBit(ctx, t.x + Math.sin(T * 0.07 + t.id) * 4, t.y - r * (2 + (T % 24) / 24 * 1.4), r * 0.5, 0.12 * h);
    }
    ctx.globalAlpha = 1;
  }
  // ---------- particles ----------
  function stepParts() {
    for (const q of RD.parts) {
      if (q.delay > 0) { q.delay--; continue; }
      q.life--; q.age = (q.age || 0) + 1;
      switch (q.kind) {
        case 'spark': case 'smoke': case 'dust': case 'puff': q.x += q.vx; q.y += q.vy; if (q.drag) { q.vx *= q.drag; q.vy *= q.drag; } if (q.grow) q.size += q.grow; break;
        case 'ember': case 'scrap': q.x += q.vx; q.y += q.vy; q.z += q.vz; q.vz -= q.g; q.vx *= q.drag; q.vy *= q.drag; if (q.rot != null) q.rot += q.vr; if (q.z < 0) q.life = 0; break;
        default: break;
      }
    }
    RD.parts = RD.parts.filter((q) => q.life > 0);
    for (const s of RD.shimmer) { if (s.delay > 0) s.delay--; else s.life--; }
    RD.shimmer = RD.shimmer.filter((s) => s.life > 0);
  }

  // two passes, so the blend mode switches once: ordinary pieces first, then everything additive
  function drawParts(ctx, sim) {
    const P = RD.parts;
    ctx.save();
    for (const q of P) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      switch (q.kind) {
        case 'ring': {
          const k = 1 - a, e = 1 - Math.pow(1 - k, 2.4), r = q.size * e + 2;
          ctx.fillStyle = `rgba(${q.col},${0.1 * a})`; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = `rgba(${q.col},${Math.min(1, a * 1.4)})`; ctx.lineWidth = 1.5 + q.lw * a * a; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke(); break;
        }
        case 'scrap':
          ctx.globalAlpha = 1; ctx.fillStyle = 'rgba(8,12,24,0.25)'; ctx.beginPath(); ctx.arc(q.x + 1, q.y + 2, q.size * 0.4, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y - q.z); ctx.rotate(q.rot); ctx.fillStyle = q.color;
          ctx.beginPath(); ctx.moveTo(-q.size * 0.6, -q.size * 0.4); ctx.lineTo(q.size * 0.7, 0); ctx.lineTo(-q.size * 0.2, q.size * 0.5); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(20,6,6,0.5)'; ctx.lineWidth = 0.7; ctx.stroke(); ctx.restore(); break;
        case 'smoke': soft(ctx, '58,50,64', q.x, q.y, q.size * (1.2 + (1 - a) * 1.8), 0.4 * a); break;
        case 'dust': soft(ctx, '214,200,170', q.x, q.y, q.size * (1.2 + (1 - a) * 1.5), 0.4 * a); break;
        case 'puff': if (q.heat0 > 2) { const k = 1 - a; puff(ctx, q.x, q.y - (q.z || 0), q.size * (0.7 + k * (q.growK != null ? q.growK : 0.6)), q.heat0 + k * (q.cool != null ? q.cool : 2), Math.min(1, a * 1.8) * (q.alpha != null ? q.alpha : 0.8)); } break;
        default: break;
      }
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const q of P) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      switch (q.kind) {
        case 'bloom': {
          const k = 1 - a, r = q.size * (0.3 + 0.7 * Math.min(1, k * 2.2));
          flame(ctx, q.x, q.y, r * 1.1, 0.75, a * 0.9); flame(ctx, q.x, q.y, r * 0.5, 1, Math.min(1, a * 1.4)); break;
        }
        case 'spark':
          ctx.strokeStyle = `rgba(${q.col},${a})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 2.4, q.y - q.vy * 2.4); ctx.stroke(); break;
        case 'ember': {
          const h = clamp01(q.heat + (1 - a) * 0.5), al = Math.min(1, a * 2);
          flame(ctx, q.x, q.y - q.z, q.size * 2.2, 0.85 - h * 0.4, al); break;
        }
        case 'puff': if (q.heat0 <= 2) { const k = 1 - a; puff(ctx, q.x, q.y - (q.z || 0), q.size * (0.7 + k * (q.growK != null ? q.growK : 0.6)), q.heat0 + k * (q.cool != null ? q.cool : 2), Math.min(1, a * 1.8) * (q.alpha != null ? q.alpha : 0.8)); } break;
        default: break;
      }
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }

  function wash(c, i, r, len) {
    const x = r.sx + r.ca * len, y = r.sy + r.sa * len, nx = c.nx[i], ny = c.ny[i], tx = -ny, ty = nx, sg = Math.random() < 0.5 ? -1 : 1;
    if (Math.random() < 0.5) add({ kind: 'spark', x, y, vx: nx * rnd(1, 3) + tx * sg * rnd(0, 3), vy: ny * rnd(1, 3) + ty * sg * rnd(0, 3), life: 14, max: 14, col: '255,200,100', drag: 0.9 });
  }
  // ---------- hearts, gauges and the HUD ----------
  function heart(ctx, x, y, s, fill, rim) {
    ctx.beginPath(); ctx.moveTo(x, y + s * 0.95);
    ctx.bezierCurveTo(x - s * 1.5, y + s * 0.1, x - s * 1.05, y - s * 0.95, x, y - s * 0.28);
    ctx.bezierCurveTo(x + s * 1.05, y - s * 0.95, x + s * 1.5, y + s * 0.1, x, y + s * 0.95); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (rim) { ctx.strokeStyle = rim; ctx.lineWidth = 1.4; ctx.stroke(); }
  }
  function emberHeart(ctx, x, y, s, k, T, i) {
    // k 1 = lit, 0 = out; between = regrowing
    heart(ctx, x, y, s + 0.8, 'rgba(10,6,12,0.55)', null);
    if (k > 0) {
      ctx.save(); heart(ctx, x, y, s, null, null); ctx.clip();
      const g = ctx.createLinearGradient(0, y - s, 0, y + s); g.addColorStop(0, '#ffd24a'); g.addColorStop(0.45, '#ff7a1a'); g.addColorStop(1, '#c42a10');
      ctx.fillStyle = k >= 1 ? g : 'rgba(255,122,26,0.5)'; ctx.fillRect(x - s * 2, y + s - 2 * s * k, s * 4, 2 * s * k + 1);
      if (k >= 1) { ctx.fillStyle = `rgba(255,250,200,${0.35 + 0.2 * Math.sin(T * 0.2 + i)})`; ctx.beginPath(); ctx.ellipse(x - s * 0.35, y - s * 0.2, s * 0.32, s * 0.2, -0.5, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
    heart(ctx, x, y, s, null, k >= 1 ? GILT : 'rgba(242,193,78,0.45)');
  }


  function drawHearts(ctx, p, o) {
    const T = RD.T, y = p.y - o.liftPx - 62 - 26 * clamp01(o.wing), n = DG.EMBERS;
    ctx.save();
    for (let i = 0; i < n; i++) {
      const x = p.x + (i - (n - 1) / 2) * 14, k = i < p.dgEm ? 1 : i === p.dgEm ? p.dgEmT / DG.REGROW * 0.9 : 0;
      const pop = RD.last.lost === i ? RD.last.lostK : 0;
      emberHeart(ctx, x, y - (i < p.dgEm ? Math.sin(T * 0.08 + i) * 0.8 : 0), 5.2 + 2 * pop, k, T, i);
    }
    ctx.restore();
  }

  function icon(ctx, name, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const poly = (pts) => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };
    switch (name) {
      case 'shot': ctx.beginPath(); ctx.arc(5, 0, 5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-1, -5); ctx.lineTo(-10, -7); ctx.moveTo(-2, 0); ctx.lineTo(-11, 0); ctx.moveTo(-1, 5); ctx.lineTo(-10, 7); ctx.stroke(); break;
      case 'breath': ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, -9); ctx.moveTo(-10, 0); ctx.lineTo(10, 9); ctx.moveTo(-10, 0); ctx.lineTo(11, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(-9, 0, 2.6, 0, TAU); ctx.arc(4, -3, 1.3, 0, TAU); ctx.arc(4, 3, 1.3, 0, TAU); ctx.arc(8, 0, 1.3, 0, TAU); ctx.fill(); break;
      case 'wing': poly([[-10, 8], [-5, -8], [10, -4]]); ctx.stroke(); ctx.beginPath(); ctx.moveTo(10, -4); ctx.lineTo(9, 7); ctx.moveTo(10, -4); ctx.lineTo(2, 10); ctx.moveTo(10, -4); ctx.lineTo(-4, 9); ctx.stroke(); break;
      case 'guard': ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(10, -8, 11, 2); ctx.quadraticCurveTo(7, 9, 0, 10); ctx.quadraticCurveTo(-7, 9, -11, 2); ctx.quadraticCurveTo(-10, -8, 0, -10); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.moveTo(-8, -4); ctx.lineTo(8, -4); ctx.stroke(); break;
      case 'dragon':
        // a top-down silhouette: head, body, two wing-arms and the cleaver tail
        ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-9, 0); ctx.stroke();
        ctx.beginPath(); ctx.arc(10, 0, 2.6, 0, TAU); ctx.fill(); poly([[-9, 0], [-13, -2.6], [-13, 2.6]]); ctx.fill();
        ctx.lineWidth = 1.7; for (const s of [-1, 1]) { poly([[3, s * 1.5], [4, s * 11], [-2, s * 8], [-6, s * 10], [-5, s * 2]]); ctx.stroke(); }
        break;
      default: return false;
    }
    return true;
  }
  const tabIcon = (ctx, c) => icon(ctx, 'dragon', c);
  function slots(p) {
    const rd = ready(p), fl = p.dgFl > 0, st = p.dgStam / FL.stam;
    return [
      { key: 'CLICK', name: fl ? 'FIRE DROP' : 'FIRE SHOT', icon: 'shot', on: rd, cd: p.dgCdShot / SH.cd },
      { key: 'R-CLICK', name: 'BREATH', icon: 'breath', on: rd, ok: p.dgBr >= BR.max * BR.min || p.dgBrOn, cd: 0, active: p.dgBrOn },
      { key: 'SPACE', name: fl ? 'LAND' : 'TAKE OFF', icon: 'wing', on: rd, ok: fl || st >= FL.min, cd: 0, active: fl },
      { key: 'SHIFT/E', name: 'WING GUARD', icon: 'guard', on: rd && !fl, cd: p.dgCdGuard / GD.cd, active: p.dgGd > 0 }
    ];
  }

  function gauges(ctx, p) {
    if (!(ready(p) || p.dgT > 0)) return;
    const x0 = 812, T = RD.T;
    R.text(ctx, 'EMBERS', x0, 11, { size: 8.5, color: 'rgba(243,232,201,0.65)' });
    for (let i = 0; i < DG.EMBERS; i++) emberHeart(ctx, x0 + 62 + i * 19, 7, 5.4, i < p.dgEm ? 1 : i === p.dgEm ? p.dgEmT / DG.REGROW * 0.9 : 0, T, i);
    const bar = (label, y, k, hot, cold, low) => {
      R.text(ctx, label, x0, y + 8, { size: 8.5, color: 'rgba(243,232,201,0.65)' });
      const x = x0 + 58, w = 82;
      ctx.fillStyle = 'rgba(243,232,201,0.14)'; R.rr(ctx, x, y, w, 8, 4); ctx.fill();
      const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, cold); g.addColorStop(1, hot);
      ctx.fillStyle = low ? '#ff6a5a' : g; R.rr(ctx, x, y, Math.max(3, w * clamp01(k)), 8, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 1; R.rr(ctx, x, y, w, 8, 4); ctx.stroke();
    };
    bar('BREATH', 17, p.dgBr / BR.max, '#ffd24a', '#e2401a', p.dgBr < BR.max * BR.min && !p.dgBrOn);
    bar('FLIGHT', 29, p.dgStam / FL.stam, '#ffe9a0', '#c8861a', p.dgStam < FL.stam * FL.min && p.dgFl === 0);
  }

  // ---------- reticle ----------
  const scratchCone = {};
  function reticle(ctx, p, mx, my) {
    RD.aim.x = mx; RD.aim.y = my - HUD;
    if (!owns(p) || !ready(p)) return false;
    const T = RD.T, x = mx, y = my - HUD, fl = p.dgFl > 0, sim = RD.sim;
    const cd = p.dgCdShot / SH.cd, low = p.dgBr < BR.max * BR.min;
    ctx.save(); ctx.translate(0, HUD);
    if (sim && !fl && !p.dgBrOn) {
      // the reachable flame, faintly: rays stop at the first wall
      const ang = Math.atan2(y - p.y, x - p.x), m = RY.Dragon.mouth(sim, p, ang, false), cone = RY.Dragon.castCone(sim, m.x, m.y, ang, false, scratchCone.c);
      scratchCone.c = cone;
      const pts = breathPoly(cone, 0, 1, 1, 0, []);
      ctx.fillStyle = 'rgba(255,170,80,0.075)'; polyPath(ctx, pts); ctx.fill();
      ctx.strokeStyle = 'rgba(255,190,110,0.32)'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 6]); ctx.lineDashOffset = -T * 0.4; polyPath(ctx, pts); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,214,150,0.5)';
      for (let i = 0; i < cone.n; i += 4) if (cone.hit[i]) { const r = rayAt(cone, i); ctx.beginPath(); ctx.arc(r.sx + r.ca * cone.len[i], r.sy + r.sa * cone.len[i], 1.8, 0, TAU); ctx.fill(); }
    }
    if (fl) {
      ctx.strokeStyle = 'rgba(255,160,70,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -T * 0.5; ctx.beginPath(); ctx.arc(x, y, FL.dropR, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(255,120,40,0.08)'; ctx.beginPath(); ctx.arc(x, y, FL.dropR, 0, TAU); ctx.fill();
    }
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3;
    ctx.strokeStyle = 'rgba(8,12,24,0.45)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 25, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;
    if (p.dgBrOn) {
      ctx.strokeStyle = '#ffe08a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 25, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(p.dgBr / BR.max)); ctx.stroke();
    } else if (cd > 0) { ctx.strokeStyle = 'rgba(255,140,60,0.95)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 25, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - cd)); ctx.stroke(); }
    else { ctx.strokeStyle = '#ff9a3a'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 25, 0, TAU); ctx.stroke(); }
    // six little paper ticks orbit the ring
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.02);
    ctx.strokeStyle = low && !p.dgBrOn ? '#ff8aa0' : '#fffaf0'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(18, 0); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 6.5, 0, TAU); ctx.stroke();
    ctx.fillStyle = cd > 0 ? '#fffaf0' : '#ffb347'; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, TAU); ctx.fill();
    ctx.restore();
    return true;
  }

  // ---------- floor, above and screen layers ----------
  function drawFloor(ctx, sim) {
    const p = sim.player;
    if (RD.scorchCv) ctx.drawImage(RD.scorchCv, 0, 0);
    if (RD.sootCv) { ctx.save(); ctx.globalAlpha = 0.9; ctx.drawImage(RD.sootCv, 0, 0); ctx.restore(); }
    if (RD.floorGlow > 0.01 && RD.floorAt) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,100,20,${0.06 * RD.floorGlow})`; ctx.fillRect(0, 0, WPX, HPX);
      flame(ctx, RD.floorAt.x, RD.floorAt.y, 340, 0.5, 0.75 * RD.floorGlow);
      ctx.restore(); ctx.globalAlpha = 1;
    }
    dropMarks(ctx, sim);
    // fire sits under the walls so they stay crisp
    const L = fireLayer(), breathing = p && p.alive && p.dgBrOn && p.dgCone;
    if (sim.dgFires.length || breathing) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      const ext = (x, y, m) => { if (x - m < x0) x0 = x - m; if (y - m < y0) y0 = y - m; if (x + m > x1) x1 = x + m; if (y + m > y1) y1 = y + m; };
      for (const f of sim.dgFires) { const m = f.hw * 3.5 + 30; ext(f.x0, f.y0, m); ext(f.x1, f.y1, m); }
      if (breathing) { const c = p.dgCone; for (let i = 0; i < c.n; i += 4) { const r = rayAt(c, i), d = Math.min(c.len[i] * 1.05, 800); ext(r.sx + r.ca * d, r.sy + r.sa * d, 90); } ext(c.ox, c.oy, 90); }
      x0 = Math.max(0, Math.floor(x0 / 2) * 2); y0 = Math.max(0, Math.floor(y0 / 2) * 2); x1 = Math.min(WPX, Math.ceil(x1 / 2) * 2); y1 = Math.min(HPX, Math.ceil(y1 / 2) * 2);
      if (x1 > x0 && y1 > y0) {
        let fc = ctx;
        if (L) { fc = L.c; fc.setTransform(1, 0, 0, 1, 0, 0); fc.globalAlpha = 1; fc.globalCompositeOperation = 'source-over'; fc.clearRect(x0 / 2, y0 / 2, (x1 - x0) / 2, (y1 - y0) / 2); fc.setTransform(0.5, 0, 0, 0.5, 0, 0); }
        fc.save(); fc.globalCompositeOperation = 'lighter';
        drawFires(fc, sim);
        if (breathing) drawBreath(fc, sim, p);
        fc.restore(); fc.globalAlpha = 1;
        if (L) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(L.cv, x0 / 2, y0 / 2, (x1 - x0) / 2, (y1 - y0) / 2, x0, y0, x1 - x0, y1 - y0); ctx.restore(); }
      }
    }
    drawFireSmoke(ctx, sim);
  }

  function drawCells(ctx, sim) {
    const T = RD.T;
    for (const k in RD.cells) {
      const c = RD.cells[k], cx = k % COLS, cy = (k / COLS) | 0;
      if (sim.grid[cy][cx] !== C.TILE.BREAK) { delete RD.cells[k]; continue; }
      const a = clamp01(c.lvl);
      ctx.fillStyle = `rgba(12,6,8,${0.5 * a})`; ctx.fillRect(cx * CELL + 1, cy * CELL + 1, CELL - 2, CELL - 2);
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,90,20,${(0.1 + 0.08 * Math.sin(T * 0.4 + cx)) * a * clamp01(c.hot)})`; ctx.fillRect(cx * CELL, cy * CELL, CELL, CELL); ctx.restore();
    }
  }

  function drawAbove(ctx, sim) {
    const p = sim.player;
    drawCells(ctx, sim);
    drawBalls(ctx, sim);
    drawBurningTanks(ctx, sim);
    if (p && p.alive) drawAirJet(ctx, p);
    drawColumn(ctx, sim);
    // throat flash at the mouth
    if (p && p.alive && ready(p) && RD.mouth && RD.mouthO && (RD.shotK > 0.05 || RD.breathK > 0.05)) {
      const k = Math.max(RD.shotK, RD.breathK * (0.7 + 0.3 * Math.sin(RD.T * 0.8)));
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      flame(ctx, RD.mouth.x, RD.mouth.y, 26 + 14 * k, 0.95, 0.8 * k); flame(ctx, RD.mouth.x, RD.mouth.y, 12 + 6 * k, 1, 0.9 * k);
      ctx.restore(); ctx.globalAlpha = 1;
    }
    // heat shimmer rings
    const cv = ctx.canvas;
    for (const s of RD.shimmer) {
      if (s.delay > 0) continue;
      const k = 1 - s.life / s.max, r = lerp(s.r0, s.r1, 1 - Math.pow(1 - k, 2)), a = 1 - k;
      ctx.save(); ctx.strokeStyle = `rgba(255,235,200,${0.3 * a})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.stroke();
      if (cv && ctx.getTransform) {
        ctx.beginPath(); ctx.arc(s.x, s.y, r + 12, 0, TAU); ctx.arc(s.x, s.y, Math.max(0, r - 12), 0, TAU, true); ctx.clip();
        const tr = ctx.getTransform(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.9 * a;
        const sc = tr.a || 1, dx = Math.cos(RD.T * 0.5) * 5 * sc, dy = Math.sin(RD.T * 0.43) * 3 * sc;
        ctx.drawImage(cv, dx, dy);
      }
      ctx.restore();
    }
    drawParts(ctx, sim);
    if (p && p.alive && ready(p)) { const f = p.dgFz || 0; drawHearts(ctx, p, { liftPx: 22 * f, wing: f }); }
    if (RD.warn > 0 && p && p.alive) {
      ctx.save(); ctx.strokeStyle = `rgba(255,90,70,${RD.warn})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y - 22 * (p.dgFz || 0), 30 + (1 - RD.warn) * 10, 0, TAU); ctx.stroke(); ctx.restore();
    }
  }

  // screen-edge glows: a radial gradient baked once at low resolution, then stretched
  const VIG = {};
  function vignette(ctx, key, inner, rgb, a) {
    let cv = VIG[key];
    if (cv === undefined) {
      cv = VIG[key] = mkCanvas(130, 86);
      if (cv) { const c = cv.getContext('2d'), g = c.createRadialGradient(65, 43, 86 * inner, 65, 43, 86 * (key === 'br' ? 1 : 0.95)); g.addColorStop(0, `rgba(${rgb},0)`); g.addColorStop(1, `rgba(${rgb},1)`); c.fillStyle = g; c.fillRect(0, 0, 130, 86); }
    }
    if (!cv) return;
    ctx.globalAlpha = a; ctx.drawImage(cv, 0, HUD, WPX, HPX); ctx.globalAlpha = 1;
  }
  function drawScreen(ctx, sim) {
    const p = sim.player;
    ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, WPX, HPX); ctx.clip();
    if (RD.floorGlow > 0.02) { ctx.globalCompositeOperation = 'lighter'; vignette(ctx, 'fl', 0.3, '255,100,20', 0.28 * RD.floorGlow); ctx.globalCompositeOperation = 'source-over'; }
    if (p && p.dgBrOn) vignette(ctx, 'br', 0.45, '255,90,20', 0.12);
    ctx.restore();
  }

  function howtoArt(ctx) {
    const o = Object.assign(poseOf({ dgT: DG.XF_DUR, dgFl: 0, dgFz: 0, form: 'dragon', hull: -0.25 }), { wing: 0.55, flap: 0.2, step: 0, jaw: 0.7, glow: 0.6, ext: 1, T: RD.T, fuse: null, blink: false });
    ctx.rotate(-0.25); ctx.save(); ctx.scale(0.26, 0.26); drawFigure(ctx, o); ctx.restore();
    const m = mouthAt(o); ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 12; j++) { const q = j / 11; flame(ctx, (m[0] + 6) * 0.26 + q * 44, (m[1]) * 0.26 + Math.sin(j * 2.1) * 2 * q, 3 + 6 * q, 1 - q * 0.8, 0.7 - 0.3 * q); }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  // ---------- events ----------
  const flameP = () => RD.sim && RD.sim.player;
  function consume(e, sim) {
    const p = sim && sim.player;
    switch (e.type) {
      case 'dragonXf':
        if (e.dir > 0) { sparks(e.x, e.y, 12, 2.4, '255,200,110', 18); }
        else { ring(e.x, e.y, 56, '255,180,90', 18, 0, 5); scraps(e.x, e.y, 14, 3.4); embers(e.x, e.y, 10, 2.2, 40, 1.2); fx.shake = Math.max(fx.shake, 3); }
        break;
      case 'dragonMorph':
        RD.xm = e.to === 'dragon';
        ring(e.x, e.y, 70, e.to === 'dragon' ? '255,150,70' : '255,200,120', 18, 0, 6); scraps(e.x, e.y, 18, 4.4); sparks(e.x, e.y, 14, 4, '255,190,90', 20);
        fx.shake = Math.max(fx.shake, 4);
        break;
      case 'dragonFlame': {
        const hx = e.x + Math.cos(p ? p.hull : 0) * 8, hy = e.y;
        if (RD.xm) {
          // cross-morph: the short version, no column
          RD.floorGlow = 0.5; RD.floorAt = { x: e.x, y: e.y };
          shimmerRing(e.x, e.y - 20, 24, 130, 30, 0); ring(e.x, e.y, 90, '255,150,60', 22, 0, 6); bloom(e.x, e.y, 80, 14, '255,150,50');
          embers(e.x, e.y - 20, 16, 3.4, 60, 2); sparks(e.x, e.y - 20, 14, 5, '255,210,120', 20);
          fx.shake = Math.max(fx.shake, 6);
          break;
        }
        RD.flameT = 0; RD.flameAt = { x: hx, y: hy - 16 }; RD.floorGlow = 1; RD.floorAt = { x: e.x, y: e.y };
        for (let i = 0; i < 4; i++) shimmerRing(e.x, e.y - 20, 24, 190, 44, i * 6);
        ring(e.x, e.y, 120, '255,140,50', 30, 0, 8); bloom(e.x, e.y, 110, 20, '255,140,40'); bloom(e.x, e.y - 60, 80, 24, '255,170,70', 3);
        embers(e.x, e.y - 20, 60, 5.5, 90, 3.2); sparks(e.x, e.y - 20, 40, 7, '255,210,120', 26);
        scorchBlob(e.x, e.y, 54, 1); scorchBlob(e.x + 10, e.y + 8, 36, 0.8);
        fx.shake = Math.max(fx.shake, 15); fx.flash = Math.max(fx.flash, 0.2);
        break;
      }
      case 'dragonRing': {
        const r = e.radius;
        ring(e.x, e.y, r * 1.05, '255,170,80', 34, 0, 9); ring(e.x, e.y, r * 0.72, '255,244,200', 26, 3, 7); ring(e.x, e.y, r * 1.25, '255,110,50', 30, 6, 5);
        shimmerRing(e.x, e.y, 20, r * 1.3, 30, 0);
        dust(e.x, e.y, 20, 5);
        break;
      }
      case 'dragonIgnite': add({ kind: 'puff', x: e.x, y: e.y - 6, vx: 0, vy: -0.7, life: 16, max: 16, size: 18, heat0: 0.1, cool: 2.4, drag: 0.92, alpha: 0.85 }); sparks(e.x, e.y - 6, 5, 3, '255,220,130', 12); break;
      case 'dragonBurnDone':
        bloom(e.x, e.y, 60, 12, '255,130,40'); embers(e.x, e.y, 16, 3.2, 55, 2.4); smokes(e.x, e.y - 4, 6, 10, 0.8); sparks(e.x, e.y, 8, 3.6, '255,190,90', 16);
        for (let i = 0; i < 7; i++) add({ kind: 'puff', x: e.x + rnd(-8, 8), y: e.y + rnd(-6, 6), vx: rnd(-1.6, 1.6), vy: rnd(-2, 0.2), life: rnd(14, 26), max: 26, size: rnd(10, 16), heat0: 0.3, cool: 2.4, drag: 0.9, alpha: 0.8 });
        break;
      case 'dragonFoldDone': smokes(e.x, e.y, 5, 8, 0.6); sparks(e.x, e.y, 8, 2.4, '255,200,110', 14); break;
      case 'dragonCollapse':
        ring(e.x, e.y, 70, '200,190,170', 24, 0, 6); scraps(e.x, e.y, 30, 5.4, [CRIM, VERM, GILT, CRIM_D, CREAM]); embers(e.x, e.y, 26, 3.4, 60, 2); smokes(e.x, e.y, 10, 10, 0.8); dust(e.x, e.y, 10, 4);
        fx.shake = Math.max(fx.shake, 12); fx.flash = Math.max(fx.flash, 0.22);
        break;
      case 'dragonEmber':
        if (e.kind === 'lost') {
          RD.last.lost = e.em; RD.last.lostK = 1; RD.flinch = 1; RD.flinchA = Math.random() < 0.5 ? -1 : 1;
          embers(e.x, e.y - 40, 16, 3.2, 40, 1.6); sparks(e.x, e.y - 30, 14, 4.6, '255,150,60', 18); ring(e.x, e.y - 20, 44, '255,120,50', 14, 0, 5);
          scraps(e.x, e.y - 20, 6, 3, [CRIM, VERM, GILT]);
          fx.shake = Math.max(fx.shake, 7); fx.flash = Math.max(fx.flash, 0.16);
        } else { sparks(e.x, e.y - 46, 12, 2.4, '255,226,140', 20); embers(e.x, e.y - 44, 6, 1.4, 40, 0.8); }
        break;
      case 'dragonShot': RD.shotK = 1; sparks(e.x, e.y, 10, 4, '255,200,100', 14); bloom(e.x, e.y, 36, 8, '255,140,40'); embers(e.x, e.y, 5, 1.4, 30, 0.6); break;
      case 'dragonBurst': {
        bloom(e.x, e.y, 70, 16, '255,120,30'); ring(e.x, e.y, 46, '255,160,70', 14, 0, 5);
        sparks(e.x, e.y, 22, 5.6, '255,210,120', 20); embers(e.x, e.y, 14, 3.4, 60, 2.2); smokes(e.x, e.y, 4, 8, 0.7);
        if (e.wall) { const nx = -Math.cos(e.ang), ny = -Math.sin(e.ang); for (let i = 0; i < 12; i++) add({ kind: 'puff', x: e.x, y: e.y, vx: nx * rnd(0.5, 2.5) + rnd(-2, 2) * Math.abs(ny), vy: ny * rnd(0.5, 2.5) + rnd(-2, 2) * Math.abs(nx), life: rnd(14, 26), max: 26, size: rnd(9, 15), heat0: 0.3, cool: 2, drag: 0.9, alpha: 0.8 }); }
        fx.shake = Math.max(fx.shake, 4);
        break;
      }
      case 'dragonBoom': bloom(e.x, e.y, 64, 14, '255,130,40'); sparks(e.x, e.y, 16, 5, '255,210,110', 18); fx.shake = Math.max(fx.shake, 4); break;
      case 'dragonBurnHit': sparks(e.x, e.y, 6, 3.2, '255,170,70', 12); embers(e.x, e.y, 3, 1.4, 30, 1); break;
      case 'dragonSizzle': sparks(e.x, e.y, 5, 2.4, '255,190,100', 10); smokes(e.x, e.y, 1, 4, 0.6); break;
      case 'dragonBurnOut':
        for (const s of e.segs) {
          if (s.kind === 'patch') { scorchBlob(s.x0, s.y0, s.hw * 1.05, 1); smokes(s.x0, s.y0, 2, 9, 0.5); }
          else if (s.kind === 'wall') scorchCapsule(s.x0, s.y0, s.x1, s.y1, 6, 1);
          else { scorchCapsule(s.x0, s.y0, s.x1, s.y1, s.hw, 1); if (Math.random() < 0.4) smokes((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2, 1, 6, 0.4); }
        }
        break;
      case 'dragonBreathStart': RD.glowK = 0.15; bloom(e.x + Math.cos(e.ang) * 46, e.y + Math.sin(e.ang) * 46, 70, 12, '255,160,50'); sparks(e.x + Math.cos(e.ang) * 46, e.y + Math.sin(e.ang) * 46, 18, 6, '255,220,130', 16); fx.shake = Math.max(fx.shake, 3); break;
      case 'dragonBreathEnd': {
        const q = RD.sim && RD.sim.player, ang = q ? q.dgBrAng : 0, mx = e.x + Math.cos(ang) * 46, my = e.y + Math.sin(ang) * 46;
        for (let i = 0; i < 22; i++) add({ kind: 'puff', x: mx, y: my, vx: Math.cos(ang) * rnd(2, 8) + rnd(-1, 1), vy: Math.sin(ang) * rnd(2, 8) + rnd(-1, 1), life: rnd(14, 30), max: 30, size: rnd(9, 16), heat0: 0.4, cool: 2.4, drag: 0.9, alpha: 0.8 });
        smokes(mx, my, 3, 7, 0.4);
        break;
      }
      case 'dragonScorch': for (const k of e.cells) { const c = RD.cells[k] || (RD.cells[k] = { lvl: 0, hot: 0 }); c.lvl = Math.min(1, c.lvl + 0.04); c.hot = 1; } break;
      case 'dragonTakeoff':
        // the one huge down-beat lands about half-way through the 0.4 s rise
        ring(e.x, e.y, e.r * 1.1, '230,215,185', 22, 11, 7); ring(e.x, e.y, e.r * 0.7, '255,200,130', 18, 14, 5); dust(e.x, e.y, 26, 6, 11); scraps(e.x, e.y, 22, 6.5, [CREAM, CREAM_D, CRIM, GILT], 11);
        shimmerRing(e.x, e.y, 20, e.r * 1.2, 24, 11); RD.shakeQ.push([11, 5]);
        break;
      case 'dragonLanding': dust(e.x, e.y, 6, 2.5); break;
      case 'dragonLand': {
        const r = e.r; RD.slamK = 1;
        ring(e.x, e.y, r * 1.5, '230,210,170', 26, 0, 9); ring(e.x, e.y, r * 1.0, '255,190,110', 22, 3, 6); dust(e.x, e.y, 34, 6.4); scraps(e.x, e.y, 16, 5, [CREAM, CREAM_D, CRIM]);
        embers(e.x, e.y, 10, 3, 40, 2); bloom(e.x, e.y, 90, 12, '255,160,60');
        crackFloor(e.x, e.y, r * 1.35);
        fx.shake = Math.max(fx.shake, 12); fx.flash = Math.max(fx.flash, 0.14);
        break;
      }
      case 'dragonDrop': sparks(e.x, e.y, 8, 3, '255,200,100', 14); break;
      case 'dragonDropHit': {
        bloom(e.x, e.y, 150, 22, '255,120,30'); bloom(e.x, e.y, 90, 16, '255,220,130'); ring(e.x, e.y, e.r * 1.4, '255,150,60', 24, 0, 8); ring(e.x, e.y, e.r * 0.9, '255,230,170', 18, 2, 5);
        sparks(e.x, e.y, 34, 7.5, '255,210,110', 26); embers(e.x, e.y, 24, 4.4, 70, 3); smokes(e.x, e.y, 6, 10, 0.8); shimmerRing(e.x, e.y, 10, e.r * 1.6, 26, 0);
        scorchBlob(e.x, e.y, e.r * 0.9, 0.7);
        fx.shake = Math.max(fx.shake, 9); fx.flash = Math.max(fx.flash, 0.2);
        break;
      }
      case 'dragonGuard': RD.guardPulse = 1; if (e.on) { ring(e.x, e.y, 54, '255,210,130', 14, 0, 5); sparks(e.x, e.y, 12, 3.2, '255,220,140', 14); fx.shake = Math.max(fx.shake, 3); } else ring(e.x, e.y, 40, '255,150,80', 10, 0, 4); break;
      case 'dragonDeflect': bloom(e.x, e.y, 26, 8, '255,220,150'); sparks(e.x, e.y, 14, 5, '255,236,170', 14); ring(e.x, e.y, 22, '255,226,150', 10, 0, 4); RD.guardPulse = 1; fx.shake = Math.max(fx.shake, 3); break;
      case 'dragonEmpty': RD.warn = 1; break;
      case 'dragonDeny': RD.warn = 0.8; break;
      default: break;
    }
  }

  function crackFloor(x, y, r) {
    const cv = layer('scorchCv'); if (!cv) return;
    const c = cv.getContext('2d');
    c.save(); c.translate(x, y); c.lineCap = 'round'; c.lineJoin = 'round';
    for (let i = 0; i < 9; i++) {
      let a = i / 9 * TAU + rnd(-0.2, 0.2), px = 0, py = 0; const pts = [[0, 0]];
      for (let s = 0; s < 5; s++) { a += rnd(-0.5, 0.5); const l = r / 5 * rnd(0.7, 1.4); px += Math.cos(a) * l; py += Math.sin(a) * l; pts.push([px, py]); }
      c.strokeStyle = 'rgba(6,6,12,0.55)'; c.lineWidth = 3; c.beginPath(); pts.forEach((q, k) => (k ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1]))); c.stroke();
      c.strokeStyle = 'rgba(243,232,201,0.22)'; c.lineWidth = 1; c.stroke();
    }
    c.restore();
  }

  // ---------- per frame ----------
  function update(sim) {
    RD.sim = sim; RD.T++;
    const p = sim.player, T = RD.T;
    stepParts();
    if (T % 5 === 0) fadeLayers();
    RD.floorGlow *= 0.972; RD.warn *= 0.94; RD.guardPulse *= 0.88; if (RD.last.lostK) RD.last.lostK *= 0.9;
    RD.shotK *= 0.86; RD.flinch *= 0.88; RD.slamK *= 0.9;
    for (const q of RD.shakeQ) if (--q[0] === 0) fx.shake = Math.max(fx.shake, q[1]);
    RD.shakeQ = RD.shakeQ.filter((q) => q[0] > 0);
    if (RD.flameT >= 0 && ++RD.flameT > 110) RD.flameT = -1;
    for (const k in RD.cells) { const c = RD.cells[k]; c.hot *= 0.96; }
    if (!p || !p.alive || !owns(p)) { RD.headInit = false; RD.wrapK *= 0.8; RD.breathK *= 0.8; RD.jawK *= 0.8; RD.glowK *= 0.8; RD.xm = false; RD.mouth = null; spawnWorld(sim, null); return; }
    if (p.dgT >= DG.XF_DUR) RD.xm = false;
    if (!RD.headInit) { RD.headAng = p.turret; RD.body = p.hull; RD.prevHull = p.hull; RD.headInit = true; }
    RD.headAng += wrap(p.turret - RD.headAng) * 0.32;
    const fl = p.dgFl || 0, spd = Math.hypot(p.vx, p.vy), rdy = ready(p);
    // the body turns toward the aim only when the neck cannot reach it
    const d = wrap(RD.headAng - p.hull), lim = 1.3, tgt = Math.abs(d) > lim && rdy ? RD.headAng - Math.sign(d) * lim : p.hull;
    RD.body += wrap(tgt - RD.body) * (rdy ? 0.16 : 1);
    const fwd = p.vx * Math.cos(RD.body) + p.vy * Math.sin(RD.body), vlat = -p.vx * Math.sin(RD.body) + p.vy * Math.cos(RD.body);
    RD.step += ((fl === 0 && rdy ? clamp01(spd / 1.1) : 0) - RD.step) * 0.2;
    if (fl === 0) RD.gait += spd * 0.011 * (fwd < -0.2 ? -1 : 1);
    // wing beats: big and slow, a fast down-stroke and a longer up-stroke
    let flap = 0;
    if (fl === 1) {
      const t = p.dgFlT / FL.rise;
      if (t < 0.62) { flap = t < 0.42 ? -sst(t, 0.18, 0.42) : lerp(-1, 1, sst(t, 0.42, 0.62)); RD.beatU = 0.4; }
      else { RD.beatU += 1 / 96; flap = beatF(fr(RD.beatU)); }
    } else if (fl === 2) {
      const pu = fr(RD.beatU); RD.beatU += (1 / 96) * (1 + 0.2 * clamp01(spd / 2.4)); flap = beatF(fr(RD.beatU));
      if (pu < 0.4 && fr(RD.beatU) >= 0.4) { dust(p.x, p.y + 4, 5, 2.8); scraps(p.x, p.y, 2, 3, [CREAM, CREAM_D]); }
    } else if (fl === 3) flap = 0.55 + 0.25 * Math.sin(p.dgFlT * 0.35);
    RD.flapV = flap - RD.flap; RD.flap = flap;
    RD.wingHold = fl > 0 ? 1 : Math.max(0, RD.wingHold - 1 / 16);
    const turn = wrap(p.hull - RD.prevHull); RD.prevHull = p.hull;
    RD.tailLag += (clamp(turn * 12, -1, 1) - RD.tailLag) * 0.08;
    RD.bank += (clamp(turn * 18 + vlat * 0.3, -1, 1) - RD.bank) * 0.1;
    if (RD.blink > 0) RD.blink--; else if (--RD.nextBlink <= 0) { RD.blink = 6; RD.nextBlink = 90 + ((Math.random() * 200) | 0); }
    RD.wrapK += ((p.dgGd > 0 ? 1 : 0) - RD.wrapK) * 0.28;
    RD.breathK += ((p.dgBrOn ? 1 : 0) - RD.breathK) * 0.22; RD.jawK = RD.breathK * 0.95;
    RD.glowK = p.dgBrOn ? Math.min(1, RD.glowK + 0.02) : RD.glowK * 0.9;
    spawnWorld(sim, p);
  }

  function spawnWorld(sim, p) {
    const T = RD.T;
    // flames and heat on the floor
    const F = sim.dgFires;
    for (let n = 0; n < Math.min(4, F.length); n++) {
      const f = F[(Math.random() * F.length) | 0], e = fireEnv(f, sim); if (e < 0.2) continue;
      const t = Math.random(), x = lerp(f.x0, f.x1, t) + (f.kind === 'patch' ? rnd(-f.hw, f.hw) * 0.8 : rnd(-f.hw, f.hw) * 0.6), y = lerp(f.y0, f.y1, t) + (f.kind === 'patch' ? rnd(-f.hw, f.hw) * 0.7 : rnd(-6, 6));
      if (Math.random() < 0.2) embers(x, y - 6, 1, 1.0, 50, 1.3);
      if (Math.random() < 0.12) smokes(x, y - 12, 1, 6, 0.5);
    }
    for (const b of sim.dgBalls) if (Math.random() < 0.7) add({ kind: 'spark', x: b.x, y: b.y, vx: -b.vx * rnd(0.1, 0.4) + rnd(-1, 1), vy: -b.vy * rnd(0.1, 0.4) + rnd(-1, 1), life: 14, max: 14, col: '255,190,90', drag: 0.9 });
    for (const t of sim.tanks) if (t.heat > 0 && t.alive && T % 4 === 0) embers(t.x, t.y - 6, 1, 1, 40, 1.2);
    // breath
    const c = p && p.dgBrOn && p.dgCone;
    if (c) {
      for (let j = 0; j < 1; j++) {
        const i = (Math.random() * c.n) | 0, r = rayAt(c, i), s = rnd(20, Math.min(c.len[i], 520)), x = r.sx + r.ca * s, y = r.sy + r.sa * s;
        add({ kind: 'ember', x, y, z: rnd(0, 8), vx: r.ca * 1.4 + rnd(-0.6, 0.6), vy: r.sa * 1.4 + rnd(-0.6, 0.6), vz: rnd(0.4, 1.8), g: 0.03, life: rnd(26, 60), max: 60, size: rnd(1.1, 2.3), heat: rnd(0, 1), drag: 0.96 });
        if (j === 0) soot(x, y, rnd(7, 12), 0.05);
      }
      for (let i = 0; i < c.n; i += 3) if (c.hit[i] && Math.random() < 0.3) { const r = rayAt(c, i); wash(c, i, r, c.len[i]); }
      add({ kind: 'spark', x: c.ox, y: c.oy, vx: c.c * rnd(3, 8) + rnd(-2, 2), vy: c.s * rnd(3, 8) + rnd(-2, 2), life: 14, max: 14, col: '255,220,130', drag: 0.94 });
    }
    // the column of the transformation
    if (RD.flameT >= 0 && RD.flameT < 60 && RD.flameAt) {
      const f = RD.flameAt, a = 1 - sst(RD.flameT, 40, 60);
      for (let j = 0; j < 3; j++) embers(f.x + rnd(-14, 14), f.y, 1, 3.2, 90, rnd(3, 6));
      for (let j = 0; j < 1; j++) { const an = Math.random() * TAU, rr = Math.sqrt(Math.random()) * 190; add({ kind: 'ember', x: f.x + Math.cos(an) * rr, y: f.y + Math.sin(an) * rr * 0.8, z: rnd(120, 260), vx: rnd(-0.4, 0.4), vy: 0, vz: -rnd(1.1, 2.2), g: 0, life: 150, max: 90, size: rnd(1.4, 2.8), heat: rnd(0, 1), drag: 1 }); }
    }
    if (!p) return;
    // transformation: gilt sparks racing along the folds, paper shards from the cracking shell
    if (p.form === 'dragon' && p.dgT < DG.XF_DUR && p.dgT > 3) {
      const t = p.dgT, a = Math.random() * TAU, r = rnd(8, 34) * SC * 1.2;
      add({ kind: 'spark', x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, vx: Math.cos(a) * rnd(0.5, 2.4), vy: Math.sin(a) * rnd(0.5, 2.4), life: 14, max: 14, col: '255,226,140', drag: 0.93 });
      if (t > 8 && t < 36 && T % 2 === 0) scraps(p.x, p.y, 1, 3.6, ['#f26b3a', '#f6ead0', '#b8431d']);
      if (t > 8 && t < 40) add({ kind: 'puff', x: p.x + rnd(-8, 8), y: p.y + rnd(-8, 8), vx: rnd(-1, 1), vy: rnd(-1.4, 0), life: 14, max: 14, size: rnd(10, 16), heat0: 0.2, cool: 2, drag: 0.9, alpha: 0.5 });
    }
    // idle: a thread of smoke from the nostrils
    if (ready(p) && T % 38 === 0 && p.dgFl === 0 && !p.dgBrOn) if (RD.mouth) smokes(RD.mouth.x, RD.mouth.y, 1, 4, 0.3);
  }

  RY.RenderDragon = { reset, consume, update, owns, drawPlayer, drawLeaving, drawFloor, drawAbove, drawScreen, reticle, gauges, slots, icon, tabIcon, howtoArt, noMarks, state: RD, pose: poseOf, drawFigure, mouthAt, FIG: SC };
})();
