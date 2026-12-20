(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const DG = RY.DG, BR = DG.BREATH, FL = DG.FLY, SH = DG.SHOT, GD = DG.GUARD, DC = RY.DC, R = RY.Render, fx = R.fx;
  const WPX = COLS * CELL, HPX = ROWS * CELL;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sst = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const ready = (p) => p.form === 'dragon' && p.dgT >= DG.XF_DUR;
  const owns = (p) => !!p && (p.form === 'dragon' || p.dgT > 0);

  // paper palette: crimson and vermilion card, gilt edges, cream underbelly
  const CRIM = '#b82a1c', CRIM_D = '#7a1812', VERM = '#ee5a34', VERM_L = '#ff8c5c', GILT = '#f2c14e', GILT_L = '#fff0b0', CREAM = '#f6ead0', CREAM_D = '#d9c49a', INK = '#2a0d0d';
  const FIG = 0.68;
  const RD = { parts: [], T: 0, flameT: -1, flameAt: null, floorGlow: 0, floorAt: null, headAng: 0, headInit: false, blink: 0, nextBlink: 120, gait: 0, flap: 0, beat: 0, sim: null, scorch: [], rings: [], wingK: 0, wrapK: 0, guardPulse: 0, warn: 0, last: {}, hearts: [], scorchCv: null, sootCv: null, prevForm: null, aim: { x: 0, y: 0 }, breathK: 0, jawK: 0, shimmer: [], cells: {} };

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
    RD.parts.length = 0; RD.flameT = -1; RD.floorGlow = 0; RD.headInit = false; RD.rings.length = 0; RD.wingK = 0; RD.wrapK = 0; RD.warn = 0; RD.last = {}; RD.cells = {}; RD.shimmer.length = 0;
    for (const k of ['scorchCv', 'sootCv']) if (RD[k]) RD[k].getContext('2d').clearRect(0, 0, WPX, HPX);
  }

  // ---------- flame sprites: soft puffs in four heats, made once ----------
  const SPR = [];
  function sprites() {
    if (SPR.length || typeof document === 'undefined') return SPR;
    const stops = [
      [[255, 255, 235, 1], [255, 236, 150, 0.9], [255, 190, 70, 0.35], [255, 150, 40, 0]],
      [[255, 226, 120, 1], [255, 168, 50, 0.85], [240, 100, 25, 0.35], [220, 70, 20, 0]],
      [[255, 150, 50, 0.95], [235, 80, 25, 0.75], [190, 40, 18, 0.3], [150, 25, 15, 0]],
      [[200, 60, 25, 0.8], [140, 30, 18, 0.55], [90, 18, 14, 0.2], [60, 10, 10, 0]]
    ];
    for (const st of stops) {
      const cv = mkCanvas(64, 64); if (!cv) return SPR;
      const c = cv.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      st.forEach((s, i) => g.addColorStop([0, 0.32, 0.65, 1][i], `rgba(${s[0]},${s[1]},${s[2]},${s[3]})`));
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
  // a flame puff of size r (px radius) at heat h in 0..3 (0 white-hot, 3 dying red)
  function puff(ctx, x, y, r, h, a) {
    const S = sprites(); if (!S.length) return;
    h = h < 0 ? 0 : h > 2.999 ? 2.999 : h;
    const i = Math.floor(h), f = h - i;
    ctx.globalAlpha = a * (1 - f); ctx.drawImage(S[i], x - r, y - r, r * 2, r * 2);
    if (f > 0.02) { ctx.globalAlpha = a * f; ctx.drawImage(S[i + 1], x - r, y - r, r * 2, r * 2); }
  }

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
  function scraps(x, y, n, speed, colors) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.35, 1) * speed;
      add({ kind: 'scrap', x, y, z: rnd(2, 12), vz: rnd(1.5, 5), g: 0.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(36, 80), max: 80, size: rnd(3.5, 8), rot: Math.random() * TAU, vr: rnd(-0.35, 0.35), color: pick(colors || [CRIM, VERM, CREAM, GILT, CRIM_D]), drag: 0.96 });
    }
  }
  function smokes(x, y, n, size, rise) {
    for (let i = 0; i < n; i++) add({ kind: 'smoke', x: x + rnd(-5, 5), y: y + rnd(-5, 5), vx: rnd(-0.3, 0.3), vy: -(rise || 0.5) * rnd(0.5, 1.2), life: rnd(34, 60), max: 60, size: size || 8, drag: 0.97 });
  }
  function dust(x, y, n, speed) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; add({ kind: 'dust', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, life: rnd(22, 40), max: 40, size: rnd(5, 10), drag: 0.93 }); }
  }
  function shimmerRing(x, y, r0, r1, life, delay) { RD.shimmer.push({ x, y, r0, r1, life, max: life, delay: delay || 0 }); }

  // ---------- the dragon, drawn in its own frame (facing +x) ----------
  const mixc = (a, b, k) => {
    const h = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)], A = h(a), B = h(b);
    return `rgb(${Math.round(lerp(A[0], B[0], k))},${Math.round(lerp(A[1], B[1], k))},${Math.round(lerp(A[2], B[2], k))})`;
  };

  // an edge of gilt: dark outline, gold line, and a lit fuse (a bright comet) when `fuse` is inside 0..1
  function gilt(ctx, path, w, fuse, len) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = w + 1.6; path(); ctx.stroke();
    ctx.strokeStyle = GILT; ctx.lineWidth = w; path(); ctx.stroke();
    if (fuse > 0 && fuse < 1) {
      const L = len || 120, head = fuse * (L * 1.5) - L * 0.1;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [lw, col] of [[w * 3.4, 'rgba(255,150,40,0.5)'], [w * 1.7, 'rgba(255,230,140,0.95)'], [w * 0.8, 'rgba(255,255,255,1)']]) {
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.setLineDash([L * 0.16, L * 3]); ctx.lineDashOffset = -(head - L * 0.16);
        path(); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.restore();
    }
  }

  function quad(ctx, pts) { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); }

  // a pleated paper wing; open 0..1 unfans spoke by spoke, wrapK folds it across the body, flap -1..1 beats it
  function drawWing(ctx, o, side) {
    const open = o.wing, wrapK = o.wrapK || 0, flap = o.flap || 0, fuse = o.fuse;
    ctx.save();
    if (side < 0) ctx.scale(1, -1);
    const S = [9, 11];
    ctx.translate(S[0], S[1]);
    const ysc = 1 - 0.34 * clamp01(flap) + 0.06 * clamp01(-flap);
    ctx.scale(1, ysc);
    ctx.translate(-S[0], -S[1]);
    let a1 = lerp(2.92, 1.18, open) - flap * 0.2, L1 = lerp(15, 26, open), a2 = lerp(3.02, 1.62, open) - flap * 0.12, L2 = lerp(20, 34, open);
    if (wrapK > 0) { a1 = lerp(a1, 0.55, wrapK); a2 = lerp(a2, -0.7, wrapK); L1 = lerp(L1, 21, wrapK); L2 = lerp(L2, 30, wrapK); }
    const E = [S[0] + Math.cos(a1) * L1, S[1] + Math.sin(a1) * L1], Wr = [E[0] + Math.cos(a2) * L2, E[1] + Math.sin(a2) * L2];
    const OFF_O = [-0.5, 0, 0.5, 1.0, 1.52], OFF_C = [0, 0.05, 0.1, 0.15, 0.2], LEN_O = [48, 54, 50, 42, 31], LEN_C = [30, 28, 25, 22, 18];
    const tips = [], th = [];
    for (let k = 0; k < 5; k++) {
      const ok = sst(open, k * 0.09, k * 0.09 + 0.46), wk = wrapK;
      const off = lerp(lerp(OFF_C[k], OFF_O[k], ok), (k - 1.2) * 0.62, wk), len = lerp(lerp(LEN_C[k], LEN_O[k], ok), 46 + k * 2, wk);
      const an = a2 + off; th.push(an);
      tips.push([Wr[0] + Math.cos(an) * len, Wr[1] + Math.sin(an) * len]);
    }
    const root = [-15, 13];
    const shade = o.wingShade != null ? o.wingShade : 0, under = clamp01(flap - 0.45) * 1.4;
    const pA = mixc(VERM, CREAM_D, under * 0.8), pB = mixc(CRIM, '#d9885a', under * 0.8), base = mixc(CRIM_D, '#b86a4a', under * 0.7);
    ctx.globalAlpha = o.alpha != null ? o.alpha : 1;
    // membrane body
    quad(ctx, [S, E, Wr, tips[0], tips[1], tips[2], tips[3], tips[4], root]);
    ctx.fillStyle = base; ctx.fill();
    // pleats: alternating light and dark folds between spokes, scalloped tips
    for (let k = 0; k < 4; k++) {
      const t0 = tips[k], t1 = tips[k + 1];
      const mid = [(t0[0] + t1[0]) / 2, (t0[1] + t1[1]) / 2], pull = 0.9;
      const ridge = [Wr[0] + (mid[0] - Wr[0]) * 1.03, Wr[1] + (mid[1] - Wr[1]) * 1.03];
      for (let h = 0; h < 2; h++) {
        const a = h ? ridge : t0, b = h ? t1 : ridge;
        ctx.beginPath(); ctx.moveTo(Wr[0], Wr[1]); ctx.lineTo(a[0], a[1]);
        const cx = (a[0] + b[0]) / 2 * pull + Wr[0] * (1 - pull), cy = (a[1] + b[1]) / 2 * pull + Wr[1] * (1 - pull);
        ctx.quadraticCurveTo(cx, cy, b[0], b[1]); ctx.closePath();
        ctx.fillStyle = (k + h) % 2 ? pA : pB; ctx.fill();
        ctx.fillStyle = `rgba(255,220,160,${0.08 + 0.06 * (h ? 0 : 1)})`; ctx.fill();
      }
      ctx.strokeStyle = 'rgba(80,12,8,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(Wr[0], Wr[1]); ctx.lineTo(ridge[0], ridge[1]); ctx.stroke();
    }
    // inner membrane towards the flank
    quad(ctx, [S, Wr, tips[4], root]); ctx.fillStyle = mixc(CRIM, VERM, 0.25 + under * 0.4); ctx.fill();
    ctx.strokeStyle = 'rgba(80,12,8,0.45)'; ctx.lineWidth = 0.8;
    for (const f of [0.35, 0.68]) { const q = [lerp(tips[4][0], root[0], f), lerp(tips[4][1], root[1], f)]; ctx.beginPath(); ctx.moveTo(Wr[0], Wr[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
    if (shade > 0) { quad(ctx, [S, E, Wr, tips[0], tips[1], tips[2], tips[3], tips[4], root]); ctx.fillStyle = `rgba(20,4,4,${shade})`; ctx.fill(); }
    ctx.globalAlpha = 1;
    // spokes, arm and wrist claw in gilt
    const f0 = fuse != null ? fuse : -1;
    for (let k = 0; k < 5; k++) {
      const fk = f0 < 0 ? -1 : clamp01((f0 - 0.15 - k * 0.04) / 0.5);
      gilt(ctx, () => { ctx.beginPath(); ctx.moveTo(Wr[0], Wr[1]); ctx.lineTo(tips[k][0], tips[k][1]); }, 1.5 - k * 0.1, fk > 0 ? fk : -1, 50);
      ctx.fillStyle = GILT; ctx.beginPath(); ctx.arc(tips[k][0], tips[k][1], 1.5, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = CRIM_D; ctx.lineWidth = 6.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(S[0], S[1]); ctx.lineTo(E[0], E[1]); ctx.lineTo(Wr[0], Wr[1]); ctx.stroke();
    ctx.strokeStyle = VERM; ctx.lineWidth = 4.2; ctx.beginPath(); ctx.moveTo(S[0], S[1]); ctx.lineTo(E[0], E[1]); ctx.lineTo(Wr[0], Wr[1]); ctx.stroke();
    gilt(ctx, () => { ctx.beginPath(); ctx.moveTo(S[0], S[1] - 0.6); ctx.lineTo(E[0], E[1] - 0.6); ctx.lineTo(Wr[0], Wr[1] - 0.6); }, 1, f0 < 0 ? -1 : clamp01(f0 * 1.5), 80);
    ctx.fillStyle = GILT; ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(E[0], E[1], 2.6, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = CREAM; ctx.beginPath(); ctx.moveTo(Wr[0] + Math.cos(a2 - 0.9) * 2, Wr[1] + Math.sin(a2 - 0.9) * 2); ctx.lineTo(Wr[0] + Math.cos(a2 - 0.6) * 11, Wr[1] + Math.sin(a2 - 0.6) * 11); ctx.lineTo(Wr[0] + Math.cos(a2 - 0.1) * 3, Wr[1] + Math.sin(a2 - 0.1) * 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function drawLeg(ctx, hx, hy, sgn, ph, walk, tuck, o) {
    const s = Math.sin(ph), c = Math.cos(ph), swing = s * 7 * walk, lift = Math.max(0, c) * walk;
    const k0 = [hx + swing * 0.5, hy + sgn * (6.5 - tuck * 3)], ft = [hx + swing, hy + sgn * (12 - tuck * 6)];
    ctx.save();
    if (!tuck) { ctx.fillStyle = 'rgba(8,6,12,0.26)'; ctx.beginPath(); ctx.ellipse(ft[0] + 1.5, ft[1] + 2.5, 6.5, 4, 0, 0, TAU); ctx.fill(); }
    const path = () => { ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(k0[0], k0[1]); ctx.lineTo(ft[0], ft[1]); };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = INK; ctx.lineWidth = 8.2; path(); ctx.stroke();
    ctx.strokeStyle = lift > 0.3 ? VERM : CRIM; ctx.lineWidth = 6; path(); ctx.stroke();
    ctx.strokeStyle = GILT; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx, hy - 1.5); ctx.lineTo(k0[0], k0[1] - 1.5); ctx.stroke();
    const sc = 1 + 0.14 * lift;
    ctx.translate(ft[0], ft[1]); ctx.scale(sc, sc);
    ctx.fillStyle = CREAM; ctx.strokeStyle = INK; ctx.lineWidth = 0.9;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(1, i * 3.2 - 1.2); ctx.lineTo(7.4, i * 3.9 * 1 + sgn * 0.8); ctx.lineTo(1, i * 3.2 + 1.2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.restore();
  }

  function drawTail(ctx, o) {
    const curl = o.tailCurl || 0, sway = o.sway || 0, n = 5, segL = 11.5;
    let x = -24, y = 0, a = Math.PI;
    const pts = [[x, y, a, 13]];
    for (let i = 0; i < n; i++) {
      a += Math.sin(o.T * 0.09 - i * 0.9) * sway * (0.1 + i * 0.05) + curl * (0.55 + i * 0.1) * 1.0;
      const L = segL * (1 - curl * 0.35);
      x += Math.cos(a) * L; y += Math.sin(a) * L;
      pts.push([x, y, a, 13 - i * 2.3]);
    }
    for (let i = n; i >= 1; i--) {
      const p0 = pts[i - 1], p1 = pts[i], w0 = p0[3] / 2, w1 = Math.max(1.5, p1[3] / 2);
      const n0 = [-Math.sin(p0[2]) * w0, Math.cos(p0[2]) * w0], n1 = [-Math.sin(p1[2]) * w1, Math.cos(p1[2]) * w1];
      const q = [[p0[0] + n0[0], p0[1] + n0[1]], [p1[0] + n1[0], p1[1] + n1[1]], [p1[0] - n1[0], p1[1] - n1[1]], [p0[0] - n0[0], p0[1] - n0[1]]];
      quad(ctx, q); ctx.fillStyle = i % 2 ? CRIM : mixc(CRIM, VERM, 0.35); ctx.fill();
      ctx.strokeStyle = 'rgba(255,200,120,0.28)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke();
      gilt(ctx, () => { quad(ctx, q); }, 1, o.fuse != null ? clamp01((o.fuse - 0.25 - (n - i) * 0.04) / 0.5) : -1, 40);
      ctx.fillStyle = i % 2 ? GILT : GILT_L; ctx.beginPath(); ctx.arc((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, 1.3, 0, TAU); ctx.fill();
    }
    // the folded paper fin
    const e = pts[n], fa = e[2], fin = 17 * (0.6 + 0.4 * (1 - curl));
    ctx.save(); ctx.translate(e[0], e[1]); ctx.rotate(fa);
    const wing = (s) => { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(fin * 0.5, s * fin * 0.62); ctx.lineTo(fin * 1.05, s * fin * 0.12); ctx.lineTo(fin * 0.7, 0); ctx.closePath(); };
    for (const s of [-1, 1]) { wing(s); ctx.fillStyle = s > 0 ? VERM : CRIM; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(fin * 1.05, 0); ctx.strokeStyle = GILT; ctx.lineWidth = 1.3; ctx.stroke();
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(fin * 0.5, s * fin * 0.62); ctx.strokeStyle = GILT; ctx.lineWidth = 1; ctx.stroke(); }
    ctx.restore();
  }

  function drawNeckHead(ctx, o) {
    // neck from the chest toward the head, then the head in its own frame
    const unroll = o.neck, rear = o.rear || 0;
    const B = [29, 0], rel = o.headRel, nl = lerp(5, 25, unroll) * (1 + rear * 0.15);
    const H = [B[0] + Math.cos(rel) * nl, B[1] + Math.sin(rel) * nl];
    const C1 = [B[0] + 14 * unroll, B[1] + Math.sin(rel) * 2];
    const at = (t) => { const u = 1 - t; return [u * u * B[0] + 2 * u * t * C1[0] + t * t * H[0], u * u * B[1] + 2 * u * t * C1[1] + t * t * H[1]]; };
    const tan = (t) => { const a = at(Math.max(0, t - 0.05)), b = at(Math.min(1, t + 0.05)); return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    for (const t of [0.15, 0.4, 0.65, 0.88]) {
      const q = at(t), a = tan(t), w = lerp(10.5, 7, t) * (0.6 + 0.4 * unroll), L = 8.4;
      ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(a);
      quad(ctx, [[-L / 2, -w], [L / 2, -w * 0.88], [L / 2, w * 0.88], [-L / 2, w]]);
      ctx.fillStyle = mixc(CRIM, VERM, t * 0.6); ctx.fill();
      ctx.fillStyle = 'rgba(255,230,170,0.16)'; ctx.fillRect(-L / 2, -w, L, w * 0.5);
      gilt(ctx, () => { quad(ctx, [[-L / 2, -w], [L / 2, -w * 0.88], [L / 2, w * 0.88], [-L / 2, w]]); }, 1, o.fuse != null ? clamp01((o.fuse - 0.2 - t * 0.2) / 0.5) : -1, 40);
      ctx.restore();
    }
    ctx.save(); ctx.translate(H[0], H[1]); ctx.rotate(o.headAbs - o.hull);
    drawHead(ctx, o);
    ctx.restore();
    return H;
  }

  function drawHead(ctx, o) {
    const jaw = o.jaw || 0, T = o.T, hs = o.headScale || 1, ang = o.angry || 0, glow = o.mouthGlow || 0;
    ctx.save(); ctx.scale(hs, hs);
    // frill: a fan of folded cards behind the skull
    for (let i = -2; i <= 2; i++) {
      const a = Math.PI + i * 0.42, l = 14 - Math.abs(i) * 2.2;
      ctx.beginPath(); ctx.moveTo(-6, i * 2); ctx.lineTo(-6 + Math.cos(a - 0.2) * l, i * 2 + Math.sin(a - 0.2) * l); ctx.lineTo(-6 + Math.cos(a + 0.2) * l * 0.82, i * 2 + Math.sin(a + 0.2) * l * 0.82); ctx.closePath();
      ctx.fillStyle = i % 2 ? CRIM : VERM; ctx.fill(); ctx.strokeStyle = GILT; ctx.lineWidth = 1; ctx.stroke();
    }
    // horns sweep back and out
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(-1, s * 6); ctx.quadraticCurveTo(-9, s * 12, -20, s * 11); ctx.quadraticCurveTo(-11, s * 8.5, -5, s * 4); ctx.closePath();
      ctx.fillStyle = CREAM; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-14, s * 10.2); ctx.lineTo(-20, s * 11); ctx.strokeStyle = GILT; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1, s * 9.5); ctx.lineTo(-5, s * 16); ctx.lineTo(-1, s * 7); ctx.closePath(); ctx.fillStyle = GILT; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke();
    }
    // lower jaw: pale card, swings open (seen from above it slides forward and widens)
    const jx = jaw * 5.5, jw = 6.4 + jaw * 3.4;
    ctx.beginPath(); ctx.moveTo(-2, -6); ctx.lineTo(12 + jx, -jw); ctx.quadraticCurveTo(25 + jx, -jw * 0.9, 27 + jx, 0); ctx.quadraticCurveTo(25 + jx, jw * 0.9, 12 + jx, jw); ctx.lineTo(-2, 6); ctx.closePath();
    ctx.fillStyle = CREAM; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
    ctx.strokeStyle = GILT; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(4, -5.4); ctx.lineTo(24 + jx, -jw * 0.5); ctx.moveTo(4, 5.4); ctx.lineTo(24 + jx, jw * 0.5); ctx.stroke();
    if (jaw > 0.05) {
      // the open mouth: dark gullet, ember glow, a row of paper teeth
      const mg = ctx.createRadialGradient(18 + jx * 0.4, 0, 0, 18 + jx * 0.4, 0, 12);
      mg.addColorStop(0, glow > 0 ? `rgba(255,${190 - 60 * (1 - glow) | 0},70,1)` : '#7a1a10'); mg.addColorStop(0.55, '#3a0806'); mg.addColorStop(1, '#1a0404');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.ellipse(17 + jx * 0.45, 0, 8 + jaw * 3.5, 3.6 + jaw * 3.8, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = CREAM; ctx.strokeStyle = INK; ctx.lineWidth = 0.7;
      for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = 11 + i * 3.6 + jx * 0.4, y = s * (3.4 + jaw * 3.2 + i * 0.1); ctx.beginPath(); ctx.moveTo(x - 1.4, y); ctx.lineTo(x, y - s * 3); ctx.lineTo(x + 1.4, y); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
    // skull and snout (the upper jaw), tilting back as the mouth opens
    const sx = 1 - jaw * 0.14;
    ctx.save(); ctx.scale(sx, 1);
    ctx.beginPath(); ctx.moveTo(-8, -8); ctx.quadraticCurveTo(0, -11.5, 6, -9.6); ctx.lineTo(16, -7.4); ctx.quadraticCurveTo(24, -6.8, 25.5, -3.4); ctx.lineTo(25.5, 3.4); ctx.quadraticCurveTo(24, 6.8, 16, 7.4); ctx.lineTo(6, 9.6); ctx.quadraticCurveTo(0, 11.5, -8, 8); ctx.closePath();
    const g = ctx.createLinearGradient(-8, 0, 26, 0); g.addColorStop(0, CRIM); g.addColorStop(0.5, VERM); g.addColorStop(1, VERM_L);
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.strokeStyle = GILT; ctx.lineWidth = 1; ctx.stroke();
    // paper folds: brow ridges, a centre crease, nostril bumps
    ctx.strokeStyle = 'rgba(90,14,10,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(24, 0); ctx.moveTo(4, -8.6); ctx.lineTo(14, -3.6); ctx.moveTo(4, 8.6); ctx.lineTo(14, 3.6); ctx.stroke();
    ctx.fillStyle = 'rgba(255,230,170,0.18)'; ctx.beginPath(); ctx.moveTo(-8, -8); ctx.lineTo(24, -3.2); ctx.lineTo(24, 0); ctx.lineTo(-6, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = INK; for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(21.4, s * 2.1, 1.5, 0.95, s * 0.4, 0, TAU); ctx.fill(); }
    ctx.restore();
    // eyes: they track the aim point
    for (const s of [-1, 1]) {
      const ex = 6.2, ey = s * 6.3;
      ctx.save(); ctx.translate(ex, ey);
      ctx.beginPath(); ctx.ellipse(0, 0, 3.8, 2.9, s * 0.3, 0, TAU); ctx.fillStyle = o.blink > 0.5 ? CRIM_D : '#fff6d8'; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
      if (o.blink <= 0.5) {
        const px = clamp01(0.5 + o.eyeX * 0.5) * 2.4 - 1.2, py = o.eyeY * 1.4;
        ctx.fillStyle = '#f2a21c'; ctx.beginPath(); ctx.arc(px * 0.9, py * 0.9, 2.1, 0, TAU); ctx.fill();
        ctx.fillStyle = INK; ctx.beginPath(); ctx.ellipse(px, py, 0.8, 1.9, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(px - 0.7, py - 0.9, 0.55, 0, TAU); ctx.fill();
      } else { ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.stroke(); }
      // brow: lowers and slants when angry
      ctx.strokeStyle = CRIM_D; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-3.6, -s * (3.4 - ang * 0.6) - s * 0.6); ctx.lineTo(3.8, -s * (3.8 - ang * 2.3)); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // the torso: broad chest, folded panels, dorsal ridge, cream belly plates
  function drawTorso(ctx, o) {
    const path = () => {
      ctx.beginPath(); ctx.moveTo(-26, 0);
      ctx.bezierCurveTo(-25, -8, -17, -13, -6, -15); ctx.bezierCurveTo(4, -17, 16, -19, 25, -14); ctx.bezierCurveTo(30, -10, 32, -5, 32, 0);
      ctx.bezierCurveTo(32, 5, 30, 10, 25, 14); ctx.bezierCurveTo(16, 19, 4, 17, -6, 15); ctx.bezierCurveTo(-17, 13, -25, 8, -26, 0); ctx.closePath();
    };
    path();
    const g = ctx.createLinearGradient(-26, 0, 32, 0); g.addColorStop(0, CRIM_D); g.addColorStop(0.45, CRIM); g.addColorStop(1, VERM);
    ctx.fillStyle = g; ctx.fill();
    ctx.save(); path(); ctx.clip();
    // belly plates peeking at the flanks
    ctx.fillStyle = CREAM;
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const x = -22 + i * 9; ctx.beginPath(); ctx.moveTo(x, s * 20); ctx.lineTo(x + 3.6, s * 13.4 + (i > 3 ? s * 1.6 : 0)); ctx.lineTo(x + 8, s * 20); ctx.closePath(); ctx.fill(); ctx.strokeStyle = CREAM_D; ctx.lineWidth = 0.8; ctx.stroke(); }
    // folded panels: creases across the back with a light and a dark half
    for (let i = 0; i < 5; i++) {
      const x = -20 + i * 11.6;
      ctx.fillStyle = i % 2 ? 'rgba(255,200,140,0.13)' : 'rgba(40,0,0,0.13)'; ctx.fillRect(x, -20, 11.6, 40);
      ctx.strokeStyle = 'rgba(70,8,6,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, -17); ctx.lineTo(x + 2, 0); ctx.lineTo(x, 17); ctx.stroke();
    }
    ctx.restore();
    gilt(ctx, path, 1.6, o.fuse != null ? clamp01((o.fuse - 0.05) / 0.55) : -1, 170);
    // dorsal ridge: a row of paper chevrons
    for (let i = 0; i < 8; i++) {
      const x = -22 + i * 7.6, w = 4.8 - Math.abs(i - 4) * 0.3;
      quad(ctx, [[x - 4.4, 0], [x, -w], [x + 4.4, 0], [x, w]]);
      ctx.fillStyle = i % 2 ? GILT : VERM_L; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 4.4, 0); ctx.lineTo(x + 4.4, 0); ctx.strokeStyle = 'rgba(80,10,6,0.5)'; ctx.stroke();
    }
  }

  function drawShoulders(ctx) {
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(9, s * 12.5, 6.6, 5, s * 0.4, 0, TAU); ctx.fillStyle = VERM; ctx.fill(); ctx.strokeStyle = GILT; ctx.lineWidth = 1.4; ctx.stroke(); }
  }

  // full figure in its own frame; o carries the pose
  function drawFigure(ctx, o) {
    const walk = o.walk, tuck = o.tuck || 0;
    // legs sit under everything
    const ph = o.gait;
    drawLeg(ctx, -14, -14, -1, ph + Math.PI, walk, tuck, o); drawLeg(ctx, 15, 14, 1, ph + Math.PI, walk, tuck, o);
    drawLeg(ctx, -14, 14, 1, ph, walk, tuck, o); drawLeg(ctx, 15, -14, -1, ph, walk, tuck, o);
    drawTail(ctx, o);
    drawTorso(ctx, o);
    drawWing(ctx, o, -1); drawWing(ctx, o, 1);
    drawShoulders(ctx);
    return drawNeckHead(ctx, o);
  }

  const RDX = { drawWing, drawFigure, drawHead, drawTorso, drawTail, gilt, puff, sprites, mixc };

  // ---------- pose and the egg ----------
  const tankShell = (ctx, p, o) => {
    // six folded panels of the tank hull; they hinge open at the rim like a cracked egg
    const Rr = 19, open = o.shellOpen, beta = open * Math.PI * 0.94, cb = Math.cos(beta), sb = Math.sin(beta);
    for (let i = 0; i < 6; i++) {
      const a0 = p.hull + i * TAU / 6 + 0.2, vs = [[0, 0], [0.92, -0.5], [1.0, 0], [0.92, 0.5]];
      const pts = vs.map(([rho, da]) => { const a = a0 + da * 0.5236, rr = Rr * (1 + (rho - 1) * cb); return [Math.cos(a) * rr, Math.sin(a) * rr]; });
      ctx.save(); ctx.translate(p.x, p.y - (o.lift || 0));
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
    ctx.save(); ctx.translate(p.x, p.y - (o.lift || 0));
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

  function poseOf(p, sim) {
    const T = RD.T, dgT = p.dgT, xf = dgT < DG.XF_DUR, back = p.form !== 'dragon', fz = p.dgFz || 0;
    const spd = Math.hypot(p.vx, p.vy), walkR = clamp01(spd / 2.2) * (1 - fz);
    const o = {
      T, hull: p.hull, headAbs: RD.headAng, walk: walkR, gait: RD.gait, tuck: sst(fz, 0.1, 0.9), wing: 0, wrapK: RD.wrapK, flap: 0, neck: 1, tailCurl: 0, sway: 0.5 + spd * 0.18, fuse: null,
      jaw: 0, mouthGlow: 0, angry: 0, blink: RD.blink > 0 ? 1 : 0, eyeX: 1, eyeY: 0, headScale: 1, rear: 0, shellOpen: 1, crack: 1, scale: FIG, lift: 18 * fz, alpha: 1, fz, wingShade: 0
    };
    if (xf && !back) {
      o.crack = sst(dgT, 1, 18); o.shellOpen = sst(dgT, 9, 38);
      o.scale = FIG * lerp(0.4, 1, sst(dgT, 8, 44)); o.wing = sst(dgT, 18, 58) * (1 - sst(dgT, 64, 84));
      o.neck = sst(dgT, 22, 54); o.tailCurl = (1 - sst(dgT, 26, 58)) * 1.0; o.fuse = clamp01((dgT - 4) / 56);
      o.headScale = lerp(0.55, 1, o.neck);
    } else if (back) {
      const bk = 1 - dgT / DG.XF_DUR;
      o.wrapK = Math.max(RD.wrapK, sst(bk, 0, 0.38)); o.scale = FIG * lerp(1, 0.4, sst(bk, 0.3, 0.92)); o.neck = 1 - sst(bk, 0.2, 0.7); o.tailCurl = sst(bk, 0.2, 0.7);
      o.shellOpen = 1 - sst(bk, 0.55, 0.98); o.crack = 1 - sst(bk, 0.85, 1); o.headScale = lerp(1, 0.55, sst(bk, 0.3, 0.8)); o.alpha = 1; o.wing = 0; o.fuse = null;
    }
    if (RD.flameT >= 0 && (xf || RD.flameT < 80)) {
      const t = RD.flameT;
      o.rear = sst(t, 0, 7) * (1 - sst(t, 46, 70)); o.jaw = Math.max(o.jaw, o.rear); o.angry = Math.max(o.angry, o.rear); o.mouthGlow = Math.max(o.mouthGlow, o.rear);
      o.headScale *= 1 + 0.38 * o.rear; o.scale *= 1 + 0.07 * o.rear;
    }
    if (!xf && !back) {
      // flight: wings spread and beat; on the ground they lie along the back
      o.wing = Math.max(o.wing, sst(fz, 0.05, 0.65));
      o.flap = fz > 0.05 ? Math.sin(RD.beat) * Math.min(1, fz * 1.4) : 0;
      o.wingShade = fz > 0.05 ? 0.12 * clamp01(o.flap) : 0;
      o.jaw = Math.max(o.jaw, RD.jawK); o.mouthGlow = Math.max(o.mouthGlow, RD.breathK); o.angry = Math.max(o.angry, RD.breathK * 0.9);
    }
    o.scale *= (1 + 0.26 * fz) * (1 + 0.012 * Math.sin(T * 0.07));
    // eyes look at the aim point, in the head's own frame
    const hx = p.x + Math.cos(p.hull) * 40, hy = p.y + Math.sin(p.hull) * 40, rel = Math.atan2(RD.aim.y - hy, RD.aim.x - hx) - RD.headAng;
    o.eyeX = Math.cos(rel); o.eyeY = Math.sin(rel);
    o.headRel = clamp(wrap(RD.headAng - p.hull), -1.4, 1.4);
    o.headAbs = p.hull + o.headRel;
    return o;
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function drawGroundShadow(ctx, p, o) {
    const fz = o.fz, sc = o.scale * (1 - 0.2 * fz);
    ctx.save(); ctx.translate(p.x + 3 + 9 * fz, p.y + 5 + 10 * fz); ctx.rotate(p.hull); ctx.scale(sc, sc * 0.86);
    ctx.fillStyle = `rgba(8,12,24,${0.4 - 0.16 * fz})`;
    ctx.beginPath(); ctx.ellipse(0, 0, 40, 22, 0, 0, TAU); ctx.fill();
    if (o.wing > 0.2) {
      const w = o.wing * (0.7 + 0.3 * Math.max(0, o.flap > 0 ? 1 - o.flap * 0.4 : 1));
      ctx.beginPath(); ctx.ellipse(-4, 0, 22, 66 * w, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  function drawPlayer(ctx, p, sim) {
    const o = poseOf(p, sim);
    drawGroundShadow(ctx, p, o);
    if (o.shellOpen < 0.2) {
      // the tank itself, until the cracks open
      ctx.save(); ctx.globalAlpha = 1 - sst(o.crack, 0.3, 1) * 0.0;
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
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 54);
          g.addColorStop(0, `rgba(255,190,80,${0.75 * (1 - o.shellOpen * 0.5)})`); g.addColorStop(0.5, `rgba(255,110,30,${0.35 * (1 - o.shellOpen * 0.5)})`); g.addColorStop(1, 'rgba(255,80,20,0)');
          ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, 54, 0, TAU); ctx.fill(); ctx.restore();
        }
        ctx.save(); ctx.translate(p.x, p.y - o.lift); ctx.rotate(p.hull); ctx.scale(o.scale, o.scale);
        ctx.globalAlpha = o.alpha;
        drawFigure(ctx, o);
        ctx.restore();
      }
    }
    if (o.shellOpen < 0.995) { tankShell(ctx, p, o); }
    if (o.shellOpen < 0.2) crackLines(ctx, p, o);
    if (p.dgGd > 0 || RD.wrapK > 0.05) drawGuardFx(ctx, p, o);
  }

  function drawGuardFx(ctx, p, o) {
    const k = RD.wrapK, pulse = RD.guardPulse;
    ctx.save(); ctx.translate(p.x, p.y - o.lift); ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255,200,110,${0.28 * k + 0.5 * pulse})`; ctx.lineWidth = 2 + 4 * pulse; ctx.setLineDash([7, 6]); ctx.lineDashOffset = -RD.T * 0.5;
    ctx.beginPath(); ctx.arc(0, 0, GD.r - 2 + 4 * pulse, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    if (p.dgGd > 0) { const left = 1 - p.dgGd / GD.max; ctx.strokeStyle = left < 0.25 ? `rgba(255,90,60,${0.6 + 0.4 * Math.sin(RD.T * 0.9)})` : 'rgba(255,230,160,0.7)'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, GD.r + 5, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke(); }
    ctx.restore();
  }

  function drawLeaving(ctx, p, k) {
    const o = poseOf(Object.assign({}, p, { dgT: DG.XF_DUR, dgFz: 0, form: 'dragon' }), null);
    o.wrapK = sst(k, 0, 0.45); o.scale *= lerp(1, 0.55, k); o.alpha = 1 - sst(k, 0.3, 1); o.fuse = null;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.hull); ctx.scale(o.scale, o.scale); ctx.globalAlpha = o.alpha;
    drawFigure(ctx, o); ctx.restore();
  }

  function noMarks(t) { return t.form === 'dragon' || t.dgT > 0; }

  RD.pose = poseOf;

  // ---------- fire: paper-cut tongues, soft glow on top ----------
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  function tongue(ctx, x, y, h, w, lean, hot) {
    const L = (k) => {
      ctx.beginPath(); ctx.moveTo(x - w * k, y);
      ctx.bezierCurveTo(x - w * 1.25 * k, y - h * 0.42 * k, x + lean * 0.35 * k, y - h * 0.62 * k, x + lean * k, y - h * k);
      ctx.bezierCurveTo(x + lean * 0.2 * k + w * 0.5 * k, y - h * 0.5 * k, x + w * 1.25 * k, y - h * 0.38 * k, x + w * k, y); ctx.closePath();
    };
    L(1); ctx.fillStyle = hot > 0.5 ? '#f0561c' : '#c93012'; ctx.fill();
    L(0.72); ctx.fillStyle = '#ff9a2a'; ctx.fill();
    L(0.46); ctx.fillStyle = '#ffd64e'; ctx.fill();
    L(0.2); ctx.fillStyle = '#fff6c8'; ctx.fill();
  }
  const fireEnv = (f, sim) => sst(sim.tick - f.t0, 0, 8) * sst(f.end - sim.tick, 0, 48);

  function drawFires(ctx, sim) {
    const F = sim.dgFires; if (!F.length) return;
    const T = RD.T;
    // flat paper tongues first
    for (let fi = 0; fi < F.length; fi++) {
      const f = F[fi], e = fireEnv(f, sim); if (e <= 0.01) continue;
      const seed = f.t0 * 0.37 + fi;
      if (f.kind === 'patch') {
        const R_ = f.hw, rings = [[R_ * 0.82, Math.max(6, Math.round(R_ / 4.2)), 0.95], [R_ * 0.5, Math.max(4, Math.round(R_ / 7)), 1.25], [0, 1, 1.55]];
        for (const [rr, n, hs] of rings) for (let i = 0; i < n; i++) {
          const an = i / n * TAU + seed, bx = f.x0 + Math.cos(an) * rr, by = f.y0 + Math.sin(an) * rr * 0.86;
          const fl = 0.66 + 0.34 * Math.sin(T * 0.45 + i * 1.9 + seed) * Math.sin(T * 0.23 + i), h = (11 + R_ * 0.34 * hs) * e * fl, w = h * 0.3;
          tongue(ctx, bx, by, h, w, Math.sin(T * 0.3 + i + seed) * w * 1.1, e);
        }
      } else if (f.kind === 'path') {
        const len = Math.hypot(f.x1 - f.x0, f.y1 - f.y0), n = Math.max(2, Math.round(len / 7));
        for (let i = 0; i <= n; i++) {
          const t = i / n, bx = lerp(f.x0, f.x1, t), by = lerp(f.y0, f.y1, t), side = hash(i, seed) - 0.5;
          const px = -(f.y1 - f.y0) / (len || 1), py = (f.x1 - f.x0) / (len || 1), off = side * f.hw * 1.1;
          const fl = 0.6 + 0.4 * Math.sin(T * 0.5 + i * 2.3 + seed * 3) * Math.sin(T * 0.29 + i * 0.7), h = (10 + 9 * hash(i * 3, seed)) * e * fl, w = h * 0.3;
          tongue(ctx, bx + px * off, by + py * off, h, w, Math.sin(T * 0.34 + i * 1.3 + seed) * w, e);
        }
      } else {
        const n = 6, vert = Math.abs(f.x1 - f.x0) < Math.abs(f.y1 - f.y0);
        for (let i = 0; i < n; i++) {
          const t = (i + 0.5) / n, bx = lerp(f.x0, f.x1, t), by = lerp(f.y0, f.y1, t);
          const fl = 0.6 + 0.4 * Math.sin(T * 0.55 + i * 2.1 + seed), h = (15 + 10 * hash(i, seed)) * e * fl, w = h * 0.28;
          const away = f.face === 'L' ? -1 : f.face === 'R' ? 1 : 0;
          tongue(ctx, bx + (vert ? away * 2 : 0), by + (vert ? 4 : 5), h, w, (vert ? away * w * 1.4 : 0) + Math.sin(T * 0.33 + i) * w * 0.8, e);
        }
      }
    }
    // soft heat on top
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let fi = 0; fi < F.length; fi++) {
      const f = F[fi], e = fireEnv(f, sim); if (e <= 0.01) continue;
      const len = Math.hypot(f.x1 - f.x0, f.y1 - f.y0), n = f.kind === 'patch' ? 4 : Math.max(1, Math.round(len / 18));
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1), bx = lerp(f.x0, f.x1, t) + (f.kind === 'patch' ? (hash(i, fi) - 0.5) * f.hw : 0), by = lerp(f.y0, f.y1, t) + (f.kind === 'patch' ? (hash(i + 7, fi) - 0.5) * f.hw * 0.8 : 0) - 6;
        puff(ctx, bx, by, (f.kind === 'patch' ? f.hw * 0.62 : 17) * (0.85 + 0.15 * Math.sin(T * 0.4 + i + fi)), 0.5 + (1 - e) * 1.5, 0.34 * e);
      }
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }

  function drawFireFloor(ctx, sim) {
    const F = sim.dgFires; if (!F.length) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const f of F) {
      const e = fireEnv(f, sim); if (e <= 0.01) continue;
      const fl = 0.82 + 0.18 * Math.sin(RD.T * 0.5 + f.t0);
      for (const [w, a] of [[f.hw * 3.4, 0.07], [f.hw * 2.2, 0.1], [f.hw * 1.2, 0.14]]) {
        ctx.strokeStyle = `rgba(255,${110 + 60 * (1 - e) | 0},30,${a * e * fl})`; ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1 + 0.01, f.y1); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawBalls(ctx, sim) {
    const T = RD.T;
    ctx.save();
    for (const b of sim.dgBalls) {
      const a = b.ang, fl = 0.85 + 0.15 * Math.sin(T * 0.9 + b.id);
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(a);
      ctx.globalCompositeOperation = 'lighter'; puff(ctx, 0, 0, 34 * fl, 1, 0.55); puff(ctx, -10, 0, 22, 0.4, 0.5);
      ctx.globalCompositeOperation = 'source-over';
      // paper flame trailing the orb
      for (const [k, col] of [[1, '#c93012'], [0.72, '#ff7a1a'], [0.46, '#ffd64e']]) {
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(4 * k, -7 * k); ctx.quadraticCurveTo(-14 * k, -8 * k - Math.sin(T * 0.7) * 2, -30 * k * fl, 0); ctx.quadraticCurveTo(-14 * k, 8 * k + Math.sin(T * 0.8) * 2, 4 * k, 7 * k); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = '#fff6d0'; ctx.strokeStyle = '#ff9a2a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(2, 0, 6.5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    for (const d of sim.dgDrops) {
      const k = d.t / FL.drop, x = lerp(d.sx, d.x, k), y = lerp(d.sy, d.y, k) - (1 - k) * 28 - Math.sin(k * Math.PI) * 74;
      ctx.save(); ctx.translate(x, y);
      ctx.globalCompositeOperation = 'lighter'; puff(ctx, 0, 0, 30 + 16 * k, 0.6, 0.6); puff(ctx, 0, -14, 22, 1.2, 0.4);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#c93012'; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-11, -22, 0, -44 - Math.sin(T * 0.8) * 4); ctx.quadraticCurveTo(11, -22, 9, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff9a2a'; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.quadraticCurveTo(-7, -16, 0, -30); ctx.quadraticCurveTo(7, -16, 6, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff6d0'; ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function dropMarks(ctx, sim) {
    for (const d of sim.dgDrops) {
      const k = d.t / FL.drop;
      ctx.save(); ctx.translate(d.x, d.y);
      ctx.strokeStyle = `rgba(255,150,60,${0.35 + 0.4 * k})`; ctx.lineWidth = 2; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -RD.T;
      ctx.beginPath(); ctx.arc(0, 0, FL.dropR, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,120,30,${0.08 + 0.22 * k * k})`; ctx.beginPath(); ctx.arc(0, 0, FL.dropR * (0.4 + 0.6 * k), 0, TAU); ctx.fill();
      ctx.restore();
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
      const x = r.sx + r.ca * len * fl - r.sa * wv, y = r.sy + r.sa * len * fl + r.ca * wv;
      pts.push(tr(x, y));
    }
    const first = rayAt(c, 0), last = rayAt(c, N - 1);
    pts.unshift(tr(first.sx, first.sy)); pts.push(tr(last.sx, last.sy));
    return pts;
  }
  const polyPath = (ctx, pts) => { ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };

  function drawBreath(ctx, sim, p) {
    const c = p.dgCone; if (!c || !p.dgBrOn) return;
    const T = RD.T, Lg = Math.min(c.reach, 820) + 30, gx = c.ox + c.c * Lg, gy = c.oy + c.s * Lg;
    ctx.save();
    const layers = [
      { sl: 1, ss: 1, wob: 3.2, op: 'source-over', st: [[0, 'rgba(255,196,90,0.95)'], [0.1, 'rgba(255,128,32,0.92)'], [0.4, 'rgba(226,58,16,0.72)'], [0.78, 'rgba(150,22,8,0.34)'], [1, 'rgba(100,10,5,0)']] },
      { sl: 0.7, ss: 0.8, wob: 2, op: 'lighter', st: [[0, 'rgba(255,244,190,1)'], [0.15, 'rgba(255,190,60,0.92)'], [0.5, 'rgba(255,120,24,0.55)'], [1, 'rgba(255,80,10,0)']] },
      { sl: 0.36, ss: 0.55, wob: 1, op: 'lighter', st: [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,246,200,0.9)'], [0.7, 'rgba(255,210,100,0.3)'], [1, 'rgba(255,180,60,0)']] }
    ];
    const poly = [];
    for (const L of layers) {
      const pts = breathPoly(c, T, L.sl, L.ss, L.wob, poly), g = ctx.createLinearGradient(c.ox, c.oy, gx, gy);
      g.addColorStop(0, L.op === 'lighter' ? 'rgba(255,230,160,0.12)' : 'rgba(255,170,60,0.18)');
      for (const [o, col] of L.st) g.addColorStop(0.045 + o * 0.955, col);
      ctx.globalCompositeOperation = L.op; ctx.fillStyle = g; polyPath(ctx, pts); ctx.fill();
    }
    // ragged edges and licking tongues along both sides of the stream
    ctx.globalCompositeOperation = 'source-over';
    for (const side of [0, c.n - 1]) {
      const r = rayAt(c, side), len = c.len[side], sg = side ? 1 : -1;
      for (let s = 24; s < Math.min(len, 640); s += 22) {
        const fall = 1 - s / 700, ph = T * 0.5 + s * 0.09 + side, w = (3 + 4 * fall) * (0.7 + 0.3 * Math.sin(ph)), h = (13 + 16 * fall) * (0.6 + 0.4 * Math.sin(ph * 1.3 + 1));
        const x = r.sx + r.ca * s - r.sa * sg * (2 + Math.sin(ph) * 3), y = r.sy + r.sa * s + r.ca * sg * (2 + Math.sin(ph) * 3);
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(r.sa, r.ca) + sg * 0.55 + Math.sin(ph * 0.7) * 0.25);
        ctx.fillStyle = s < 200 ? 'rgba(255,120,30,0.9)' : 'rgba(210,50,16,0.78)'; ctx.beginPath(); ctx.moveTo(0, -w); ctx.quadraticCurveTo(h * 0.6, -w * 0.8, h, 0); ctx.quadraticCurveTo(h * 0.6, w * 0.8, 0, w); ctx.closePath(); ctx.fill();
        ctx.fillStyle = s < 200 ? 'rgba(255,210,90,0.9)' : 'rgba(255,140,40,0.7)'; ctx.beginPath(); ctx.moveTo(0, -w * 0.5); ctx.quadraticCurveTo(h * 0.4, -w * 0.4, h * 0.65, 0); ctx.quadraticCurveTo(h * 0.4, w * 0.4, 0, w * 0.5); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    // where rays meet a wall the flame flares and washes along the surface
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < c.n; i += 2) {
      if (!c.hit[i]) continue;
      const r = rayAt(c, i), x = r.sx + r.ca * c.len[i], y = r.sy + r.sa * c.len[i];
      puff(ctx, x + c.nx[i] * 3, y + c.ny[i] * 3, 15 + 4 * Math.sin(T * 0.7 + i), 0.5, 0.5);
    }
    ctx.restore(); ctx.globalAlpha = 1;
    // heat shimmer: a wavering copy of what is already drawn, clipped to the flame
    const cv = ctx.canvas;
    if (cv && ctx.getTransform) {
      const pts = breathPoly(c, T, 1.15, 1, 0, []);
      for (let k = 0; k < 2; k++) {
        ctx.save(); polyPath(ctx, pts); ctx.clip();
        const tr = ctx.getTransform(); ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 0.5; const sc = tr.a || 1;
        ctx.drawImage(cv, Math.sin(T * 0.31 + k * 2.2) * 2.6 * sc, (k ? 1.6 : -1.6) * sc * Math.cos(T * 0.37));
        ctx.restore();
      }
    }
    // the mouth, over the cut end of the stream
    const fl = 0.9 + 0.1 * Math.sin(T * 0.8);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    puff(ctx, c.ox + c.c * 6, c.oy + c.s * 6, 40 * fl, 0.1, 1); puff(ctx, c.ox - c.c * 8, c.oy - c.s * 8, 26, 0, 0.9); puff(ctx, c.ox + c.c * 16, c.oy + c.s * 16, 34, 0.6, 0.6); puff(ctx, c.ox, c.oy, 62, 1, 0.4);
    ctx.restore();
  }

  function drawBreathFloor(ctx, sim, p) {
    const c = p.dgCone; if (!c || !p.dgBrOn) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const pts = breathPoly(c, RD.T, 1.25, 1, 0, []), Lg = Math.min(c.reach, 820) + 30;
    const g = ctx.createLinearGradient(c.ox, c.oy, c.ox + c.c * Lg, c.oy + c.s * Lg);
    g.addColorStop(0, 'rgba(255,150,50,0.34)'); g.addColorStop(0.5, 'rgba(255,100,30,0.2)'); g.addColorStop(1, 'rgba(255,70,20,0.06)');
    ctx.fillStyle = g; polyPath(ctx, pts); ctx.fill();
    ctx.restore();
  }

  // ---------- the flame column of the transformation ----------
  function drawColumn(ctx, sim) {
    if (RD.flameT < 0 || !RD.flameAt) return;
    const t = RD.flameT; if (t > 100) return;
    const a = sst(t, 0, 5) * (1 - sst(t, 50, 100)), T = RD.T, bx = RD.flameAt.x, by = RD.flameAt.y - 6;
    const H = (60 + 380 * sst(t, 0, 14)) * (1 - 0.35 * sst(t, 56, 100));
    const prof = (u, w0, ph) => w0 * (0.5 + 0.5 * (1 - u)) * (1 + 0.16 * Math.sin(u * 11 - T * 0.4 + ph)) + (u > 0.75 ? w0 * 1.1 * sst(u, 0.75, 1) : 0);
    ctx.save();
    const layers = [[26, '#c42a10', 0.9, 'source-over', 0], [19, '#ff7a1a', 0.92, 'source-over', 1], [12.5, '#ffd24a', 0.94, 'lighter', 2], [6, '#fffbe6', 0.95, 'lighter', 3]];
    for (const [w0, col, al, op, ph] of layers) {
      ctx.globalCompositeOperation = op; ctx.globalAlpha = a * al; ctx.fillStyle = col;
      ctx.beginPath(); const n = 30;
      for (let i = 0; i <= n; i++) { const u = i / n, w = prof(u, w0, ph); i ? ctx.lineTo(bx - w, by - H * u) : ctx.moveTo(bx - w, by); }
      for (let i = n; i >= 0; i--) { const u = i / n, w = prof(u, w0, ph + 2); ctx.lineTo(bx + w, by - H * u); }
      ctx.closePath(); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter';
    puff(ctx, bx, by, 46 * a + 8, 0.4, 0.55 * a); puff(ctx, bx, by - H * 0.5, 50 * a + 6, 0.8, 0.45 * a); puff(ctx, bx, by - H, 70 * a + 8, 1.4, 0.5 * a);
    ctx.restore(); ctx.globalAlpha = 1;
  }

  // ---------- particles ----------
  function stepParts() {
    for (const q of RD.parts) {
      if (q.delay > 0) { q.delay--; continue; }
      q.life--; q.age = (q.age || 0) + 1;
      switch (q.kind) {
        case 'bpuff': q.s += q.v; break;
        case 'spark': case 'smoke': case 'dust': case 'puff': q.x += q.vx; q.y += q.vy; if (q.drag) { q.vx *= q.drag; q.vy *= q.drag; } if (q.grow) q.size += q.grow; break;
        case 'ember': case 'scrap': q.x += q.vx; q.y += q.vy; q.z += q.vz; q.vz -= q.g; q.vx *= q.drag; q.vy *= q.drag; if (q.rot != null) q.rot += q.vr; if (q.z < 0) q.life = 0; break;
        default: break;
      }
    }
    RD.parts = RD.parts.filter((q) => q.life > 0);
    for (const s of RD.shimmer) { if (s.delay > 0) s.delay--; else s.life--; }
    RD.shimmer = RD.shimmer.filter((s) => s.life > 0);
  }

  function drawParts(ctx, sim) {
    const T = RD.T, p = sim.player, c = p && p.dgCone;
    for (const q of RD.parts) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      switch (q.kind) {
        case 'ring': {
          const k = 1 - a, e = 1 - Math.pow(1 - k, 2.4), r = q.size * e + 2;
          ctx.save(); ctx.fillStyle = `rgba(${q.col},${0.1 * a})`; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = `rgba(${q.col},${Math.min(1, a * 1.4)})`; ctx.lineWidth = 1.5 + q.lw * a * a; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke(); ctx.restore(); break;
        }
        case 'bloom': {
          const k = 1 - a, r = q.size * (0.3 + 0.7 * Math.min(1, k * 2.2)), g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
          g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a * 1.6)})`); g.addColorStop(0.35, `rgba(255,220,130,${a * 0.85})`); g.addColorStop(0.7, `rgba(${q.col},${a * 0.4})`); g.addColorStop(1, `rgba(${q.col},0)`);
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill(); ctx.restore(); break;
        }
        case 'spark':
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(${q.col},${a})`; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 2.4, q.y - q.vy * 2.4); ctx.stroke(); ctx.restore(); break;
        case 'ember': {
          const h = clamp01(q.heat + (1 - a) * 0.5);
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          puff(ctx, q.x, q.y - q.z, q.size * 3, 0.9 + (1 - h) * 0.8, 0.5 * Math.min(1, a * 2));
          ctx.globalAlpha = Math.min(1, a * 2); ctx.fillStyle = h > 0.6 ? '#ff9a3a' : '#ffd86a'; ctx.beginPath(); ctx.arc(q.x, q.y - q.z, q.size * (0.5 + a * 0.4), 0, TAU); ctx.fill(); ctx.restore(); break;
        }
        case 'scrap':
          ctx.fillStyle = 'rgba(8,12,24,0.25)'; ctx.beginPath(); ctx.arc(q.x + 1, q.y + 2, q.size * 0.4, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y - q.z); ctx.rotate(q.rot); ctx.fillStyle = q.color;
          ctx.beginPath(); ctx.moveTo(-q.size * 0.6, -q.size * 0.4); ctx.lineTo(q.size * 0.7, 0); ctx.lineTo(-q.size * 0.2, q.size * 0.5); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(20,6,6,0.5)'; ctx.lineWidth = 0.7; ctx.stroke(); ctx.restore(); break;
        case 'smoke': soft(ctx, '58,50,64', q.x, q.y, q.size * (1.2 + (1 - a) * 1.8), 0.4 * a); break;
        case 'dust': soft(ctx, '214,200,170', q.x, q.y, q.size * (1.2 + (1 - a) * 1.5), 0.4 * a); break;
        case 'puff': {
          const k = 1 - a, r = q.size * (0.7 + k * (q.growK != null ? q.growK : 0.6));
          ctx.save(); ctx.globalCompositeOperation = q.heat0 > 2 ? 'source-over' : 'lighter'; puff(ctx, q.x, q.y - (q.z || 0), r, q.heat0 + k * (q.cool != null ? q.cool : 2), Math.min(1, a * 1.8) * (q.alpha != null ? q.alpha : 0.8)); ctx.restore(); break;
        }
        case 'bpuff': {
          if (!c || !p.dgBrOn) { q.life = 0; break; }
          const i = Math.max(0, Math.min(c.n - 1, Math.round(q.i))), r = rayAt(c, i), len = c.len[i];
          if (q.s >= len) { q.life = 0; if (c.hit[i] && Math.random() < 0.7) wash(c, i, r, len); break; }
          const lat = q.lat * (0.4 + q.s / 500), x = r.sx + r.ca * q.s - r.sa * lat, y = r.sy + r.sa * q.s + r.ca * lat, k = q.s / Math.min(520, Math.max(120, len));
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          puff(ctx, x, y, q.size * (0.8 + 1.6 * k), 0.1 + 2.3 * k + (1 - a) * 0.4, (0.55 - 0.3 * k) * Math.min(1, a * 3));
          ctx.restore(); break;
        }
        default: break;
      }
    }
    ctx.globalAlpha = 1;
  }

  function wash(c, i, r, len) {
    const x = r.sx + r.ca * len, y = r.sy + r.sa * len, nx = c.nx[i], ny = c.ny[i], tx = -ny, ty = nx, sg = Math.random() < 0.5 ? -1 : 1;
    add({ kind: 'puff', x: x + nx * 2, y: y + ny * 2, vx: tx * sg * rnd(1.5, 4) + nx * 0.8, vy: ty * sg * rnd(1.5, 4) + ny * 0.8, life: rnd(12, 24), max: 24, size: rnd(8, 14), heat0: 0.6, cool: 1.8, growK: 0.5, drag: 0.92, alpha: 0.7 });
    if (Math.random() < 0.22) add({ kind: 'spark', x, y, vx: nx * rnd(1, 3) + tx * sg * rnd(0, 3), vy: ny * rnd(1, 3) + ty * sg * rnd(0, 3), life: 14, max: 14, col: '255,200,100', drag: 0.9 });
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
    const T = RD.T, y = p.y - o.lift - 52 * (0.8 + 0.2 * o.scale / FIG), n = DG.EMBERS;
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
    switch (name) {
      case 'shot': ctx.beginPath(); ctx.arc(4, 2, 5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-1, -1); ctx.quadraticCurveTo(-5, -4, -10, -8); ctx.moveTo(-1, 4); ctx.quadraticCurveTo(-5, 5, -11, 3); ctx.moveTo(1, -3); ctx.quadraticCurveTo(-2, -8, -4, -12); ctx.stroke(); break;
      case 'breath': ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, -9); ctx.moveTo(-10, 0); ctx.lineTo(10, 9); ctx.moveTo(-10, 0); ctx.lineTo(11, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(-9, 0, 2.6, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(4, -5); ctx.quadraticCurveTo(7, -2, 10, -4); ctx.moveTo(4, 5); ctx.quadraticCurveTo(7, 2, 10, 4); ctx.stroke(); break;
      case 'wing': ctx.beginPath(); ctx.moveTo(-10, 6); ctx.quadraticCurveTo(-7, -4, 0, -9); ctx.quadraticCurveTo(3, -4, 6, -7); ctx.quadraticCurveTo(7, -1, 11, -3); ctx.quadraticCurveTo(8, 4, 2, 5); ctx.quadraticCurveTo(-3, 8, -10, 6); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(0, -8); ctx.moveTo(-4, 6); ctx.lineTo(6, -6); ctx.stroke(); break;
      case 'guard': ctx.beginPath(); ctx.moveTo(0, -10); ctx.quadraticCurveTo(10, -8, 11, 2); ctx.quadraticCurveTo(7, 9, 0, 10); ctx.quadraticCurveTo(-7, 9, -11, 2); ctx.quadraticCurveTo(-10, -8, 0, -10); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 9); ctx.moveTo(-8, -4); ctx.lineTo(8, -4); ctx.stroke(); break;
      case 'dragon': ctx.beginPath(); ctx.moveTo(-9, -9); ctx.quadraticCurveTo(-8, -4, -4, -3); ctx.moveTo(-9, 9); ctx.quadraticCurveTo(-8, 4, -4, 3); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(7, -3); ctx.lineTo(11, 0); ctx.lineTo(7, 3); ctx.lineTo(-5, 5); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(2, -2, 1.5, 0, TAU); ctx.arc(2, 2, 1.5, 0, TAU); ctx.fill(); break;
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
    // six little paper flames orbit the ring
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.02);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(TAU / 6); ctx.fillStyle = low && !p.dgBrOn ? '#ff8aa0' : '#fffaf0';
      ctx.beginPath(); ctx.moveTo(19, 0); ctx.quadraticCurveTo(14, -3.6, 10.5, 0); ctx.quadraticCurveTo(14, 3.6, 19, 0); ctx.fill();
    }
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
      const g = ctx.createRadialGradient(RD.floorAt.x, RD.floorAt.y, 0, RD.floorAt.x, RD.floorAt.y, 340);
      g.addColorStop(0, `rgba(255,140,40,${0.6 * RD.floorGlow})`); g.addColorStop(0.4, `rgba(255,80,10,${0.4 * RD.floorGlow})`); g.addColorStop(1, 'rgba(255,80,20,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, WPX, HPX); ctx.restore();
    }
    dropMarks(ctx, sim);
    drawFireFloor(ctx, sim);
    if (p && p.alive) drawBreathFloor(ctx, sim, p);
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
    drawFires(ctx, sim);
    drawBalls(ctx, sim);
    if (p && p.alive) drawBreath(ctx, sim, p);
    drawColumn(ctx, sim);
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
    if (p && p.alive && ready(p)) { const o = { lift: 18 * (p.dgFz || 0), scale: FIG * (1 + 0.26 * (p.dgFz || 0)) }; drawHearts(ctx, p, o); }
    if (RD.warn > 0 && p && p.alive) {
      ctx.save(); ctx.strokeStyle = `rgba(255,90,70,${RD.warn})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y - 18 * (p.dgFz || 0), 30 + (1 - RD.warn) * 10, 0, TAU); ctx.stroke(); ctx.restore();
    }
  }

  function drawScreen(ctx, sim) {
    const p = sim.player, W = WPX, H = HPX;
    ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, H); ctx.clip();
    if (RD.floorGlow > 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.3, W / 2, HUD + H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(255,120,30,0)'); g.addColorStop(1, `rgba(255,100,20,${0.28 * RD.floorGlow})`);
      ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H);
    }
    if (p && p.dgBrOn) {
      const g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.45, W / 2, HUD + H / 2, H);
      g.addColorStop(0, 'rgba(255,90,20,0)'); g.addColorStop(1, 'rgba(255,90,20,0.12)');
      ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H);
    }
    ctx.restore();
  }

  function howtoArt(ctx) {
    const o = { T: RD.T, hull: -0.25, headAbs: -0.25, headRel: 0, walk: 0, gait: 0.5, tuck: 0, wing: 0.9, wrapK: 0, flap: 0.1, neck: 1, tailCurl: 0, sway: 0.5, fuse: null, jaw: 0.25, mouthGlow: 0, angry: 0, blink: 0, eyeX: 1, eyeY: 0, headScale: 1, scale: 0.6, alpha: 1, wingShade: 0 };
    ctx.rotate(-0.25); ctx.scale(0.3, 0.3); drawFigure(ctx, o);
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
        ring(e.x, e.y, 70, e.to === 'dragon' ? '255,150,70' : '255,200,120', 18, 0, 6); scraps(e.x, e.y, 18, 4.4); sparks(e.x, e.y, 14, 4, '255,190,90', 20);
        fx.shake = Math.max(fx.shake, 4);
        break;
      case 'dragonFlame': {
        const hx = e.x + Math.cos(p ? p.hull : 0) * 4, hy = e.y;
        RD.flameT = 0; RD.flameAt = { x: hx, y: hy - 22 * 0.68 }; RD.floorGlow = 1; RD.floorAt = { x: e.x, y: e.y };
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
      case 'dragonFoldDone': smokes(e.x, e.y, 5, 8, 0.6); sparks(e.x, e.y, 8, 2.4, '255,200,110', 14); break;
      case 'dragonCollapse':
        ring(e.x, e.y, 70, '200,190,170', 24, 0, 6); scraps(e.x, e.y, 30, 5.4); embers(e.x, e.y, 26, 3.4, 60, 2); smokes(e.x, e.y, 10, 10, 0.8); dust(e.x, e.y, 10, 4);
        fx.shake = Math.max(fx.shake, 12); fx.flash = Math.max(fx.flash, 0.22);
        break;
      case 'dragonEmber':
        if (e.kind === 'lost') {
          RD.last.lost = e.em; RD.last.lostK = 1;
          embers(e.x, e.y - 40, 16, 3.2, 40, 1.6); sparks(e.x, e.y - 30, 14, 4.6, '255,150,60', 18); ring(e.x, e.y - 20, 44, '255,120,50', 14, 0, 5);
          scraps(e.x, e.y - 20, 6, 3, [CRIM, VERM, GILT]);
          fx.shake = Math.max(fx.shake, 7); fx.flash = Math.max(fx.flash, 0.16);
        } else { sparks(e.x, e.y - 46, 12, 2.4, '255,226,140', 20); embers(e.x, e.y - 44, 6, 1.4, 40, 0.8); }
        break;
      case 'dragonShot': sparks(e.x, e.y, 10, 4, '255,200,100', 14); bloom(e.x, e.y, 36, 8, '255,140,40'); embers(e.x, e.y, 5, 1.4, 30, 0.6); break;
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
      case 'dragonBreathStart': bloom(e.x + Math.cos(e.ang) * 46, e.y + Math.sin(e.ang) * 46, 70, 12, '255,160,50'); sparks(e.x + Math.cos(e.ang) * 46, e.y + Math.sin(e.ang) * 46, 18, 6, '255,220,130', 16); fx.shake = Math.max(fx.shake, 3); break;
      case 'dragonBreathEnd': {
        const q = RD.sim && RD.sim.player, ang = q ? q.dgBrAng : 0, mx = e.x + Math.cos(ang) * 46, my = e.y + Math.sin(ang) * 46;
        for (let i = 0; i < 22; i++) add({ kind: 'puff', x: mx, y: my, vx: Math.cos(ang) * rnd(2, 8) + rnd(-1, 1), vy: Math.sin(ang) * rnd(2, 8) + rnd(-1, 1), life: rnd(14, 30), max: 30, size: rnd(9, 16), heat0: 0.4, cool: 2.4, drag: 0.9, alpha: 0.8 });
        smokes(mx, my, 3, 7, 0.4);
        break;
      }
      case 'dragonScorch': for (const k of e.cells) { const c = RD.cells[k] || (RD.cells[k] = { lvl: 0, hot: 0 }); c.lvl = Math.min(1, c.lvl + 0.04); c.hot = 1; } break;
      case 'dragonTakeoff':
        ring(e.x, e.y, e.r * 1.1, '230,215,185', 22, 0, 7); ring(e.x, e.y, e.r * 0.7, '255,200,130', 18, 3, 5); dust(e.x, e.y, 26, 6); scraps(e.x, e.y, 22, 6.5, [CREAM, CREAM_D, CRIM, GILT]);
        shimmerRing(e.x, e.y, 20, e.r * 1.2, 24, 0); fx.shake = Math.max(fx.shake, 5);
        break;
      case 'dragonLanding': dust(e.x, e.y, 6, 2.5); break;
      case 'dragonLand': {
        const r = e.r;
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
      case 'dragonDeflect': sparks(e.x, e.y, 12, 4.4, '255,236,170', 14); ring(e.x, e.y, 22, '255,226,150', 10, 0, 4); RD.guardPulse = 1; fx.shake = Math.max(fx.shake, 3); break;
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
    if (RD.flameT >= 0 && ++RD.flameT > 110) RD.flameT = -1;
    for (const k in RD.cells) { const c = RD.cells[k]; c.hot *= 0.96; }
    if (!p || !p.alive || !owns(p)) { RD.headInit = false; RD.wrapK *= 0.8; RD.breathK *= 0.8; RD.jawK *= 0.8; spawnWorld(sim, null); return; }
    if (!RD.headInit) { RD.headAng = p.turret; RD.headInit = true; }
    RD.headAng += wrap(p.turret - RD.headAng) * 0.32;
    RD.gait = p.tread * 0.17;
    const fz = p.dgFz || 0;
    RD.beat += fz > 0.05 ? 0.27 + 0.08 * Math.min(1, Math.hypot(p.vx, p.vy) / 3) : 0;
    if (RD.blink > 0) RD.blink--; else if (--RD.nextBlink <= 0) { RD.blink = 6; RD.nextBlink = 90 + ((Math.random() * 200) | 0); }
    RD.wrapK += ((p.dgGd > 0 ? 1 : 0) - RD.wrapK) * 0.28;
    RD.breathK += ((p.dgBrOn ? 1 : 0) - RD.breathK) * 0.22; RD.jawK = RD.breathK * 0.85;
    spawnWorld(sim, p);
  }

  function headWorld(p) {
    const fz = p.dgFz || 0, sc = FIG * (1 + 0.26 * fz), rel = clamp(wrap(RD.headAng - p.hull), -1.4, 1.4);
    const lx = 29 + Math.cos(rel) * 25 + Math.cos(rel) * 25, ly = Math.sin(rel) * 25 + Math.sin(rel) * 25, c = Math.cos(p.hull), s = Math.sin(p.hull);
    return { x: p.x + (c * lx - s * ly) * sc, y: p.y - 18 * fz + (s * lx + c * ly) * sc };
  }

  function spawnWorld(sim, p) {
    const T = RD.T;
    // flames and heat on the floor
    const F = sim.dgFires;
    for (let n = 0; n < Math.min(4, F.length); n++) {
      const f = F[(Math.random() * F.length) | 0], e = fireEnv(f, sim); if (e < 0.2) continue;
      const t = Math.random(), x = lerp(f.x0, f.x1, t) + (f.kind === 'patch' ? rnd(-f.hw, f.hw) * 0.8 : rnd(-f.hw, f.hw) * 0.6), y = lerp(f.y0, f.y1, t) + (f.kind === 'patch' ? rnd(-f.hw, f.hw) * 0.7 : rnd(-6, 6));
      if (Math.random() < 0.55) embers(x, y - 6, 1, 1.0, 50, 1.3);
      if (Math.random() < 0.12) smokes(x, y - 12, 1, 6, 0.5);
    }
    for (const b of sim.dgBalls) {
      add({ kind: 'puff', x: b.x - b.vx * 0.6 + rnd(-3, 3), y: b.y - b.vy * 0.6 + rnd(-3, 3), vx: -b.vx * 0.05, vy: -b.vy * 0.05 - 0.2, life: 16, max: 16, size: 10, heat0: 0.4, cool: 2.4, drag: 0.9, alpha: 0.75 });
      add({ kind: 'spark', x: b.x, y: b.y, vx: -b.vx * rnd(0.1, 0.4) + rnd(-1, 1), vy: -b.vy * rnd(0.1, 0.4) + rnd(-1, 1), life: 14, max: 14, col: '255,190,90', drag: 0.9 });
    }
    for (const d of sim.dgDrops) {
      const k = d.t / FL.drop, x = lerp(d.sx, d.x, k), y = lerp(d.sy, d.y, k) - (1 - k) * 28 - Math.sin(k * Math.PI) * 74;
      add({ kind: 'puff', x, y: y - 4, vx: rnd(-0.6, 0.6), vy: rnd(-0.5, 0.8), life: 18, max: 18, size: 11, heat0: 0.3, cool: 2.4, drag: 0.92, alpha: 0.8 });
    }
    // breath
    const c = p && p.dgBrOn && p.dgCone;
    if (c) {
      for (let j = 0; j < 14; j++) {
        const i = clamp(Math.floor(c.n * (0.5 + (Math.random() + Math.random() - 1) * 0.5)), 0, c.n - 1);
        add({ kind: 'bpuff', i, s: rnd(0, 36), v: rnd(10, 17), lat: rnd(-1, 1) * 5, size: rnd(8, 14), life: 90, max: 90 });
      }
      for (let j = 0; j < 3; j++) {
        const i = (Math.random() * c.n) | 0, r = rayAt(c, i), s = rnd(20, Math.min(c.len[i], 520)), x = r.sx + r.ca * s, y = r.sy + r.sa * s;
        add({ kind: 'ember', x, y, z: rnd(0, 8), vx: r.ca * 1.4 + rnd(-0.6, 0.6), vy: r.sa * 1.4 + rnd(-0.6, 0.6), vz: rnd(0.4, 1.8), g: 0.03, life: rnd(26, 60), max: 60, size: rnd(1.1, 2.3), heat: rnd(0, 1), drag: 0.96 });
        if (j === 0) soot(x, y, rnd(7, 12), 0.05);
      }
      for (let i = 0; i < c.n - 1; i++) {
        // flame curling round the corner of an obstacle
        const a = c.hit[i], b = c.hit[i + 1];
        if (a === b || Math.random() > 0.35) continue;
        const free = a ? i + 1 : i, blk = a ? i : i + 1, r = rayAt(c, free), s = Math.max(0, c.len[blk]) + rnd(-6, 22);
        if (s > c.len[free] || c.len[blk] > c.len[free] - 20) continue;
        const sg = a ? -1 : 1, x = r.sx + r.ca * s, y = r.sy + r.sa * s, an = Math.atan2(r.sa, r.ca) + sg * rnd(0.7, 1.15);
        add({ kind: 'puff', x, y, vx: Math.cos(an) * rnd(2, 4.6), vy: Math.sin(an) * rnd(2, 4.6), life: rnd(10, 20), max: 20, size: rnd(7, 12), heat0: 0.5, cool: 2, drag: 0.9, alpha: 0.75 });
      }
      for (let i = 0; i < c.n; i += 3) if (c.hit[i] && Math.random() < 0.3) { const r = rayAt(c, i); wash(c, i, r, c.len[i]); }
      add({ kind: 'spark', x: c.ox, y: c.oy, vx: c.c * rnd(3, 8) + rnd(-2, 2), vy: c.s * rnd(3, 8) + rnd(-2, 2), life: 14, max: 14, col: '255,220,130', drag: 0.94 });
      if (p.dgFl > 0) add({ kind: 'puff', x: lerp(c.ox, headWorld(p).x, Math.random()), y: lerp(c.oy, headWorld(p).y, Math.random()), vx: 0, vy: rnd(0, 1.5), life: 12, max: 12, size: 7, heat0: 0.3, cool: 2, drag: 0.9, alpha: 0.6 });
    }
    // the column of the transformation
    if (RD.flameT >= 0 && RD.flameT < 60 && RD.flameAt) {
      const f = RD.flameAt, a = 1 - sst(RD.flameT, 40, 60);
      for (let j = 0; j < 7; j++) add({ kind: 'puff', x: f.x + rnd(-10, 10), y: f.y, vx: rnd(-1.2, 1.2), vy: -rnd(5, 12) * a - 1, life: rnd(22, 40), max: 40, size: rnd(14, 24), heat0: 0.1, cool: 2.6, drag: 0.985, alpha: 0.7, growK: 0.9 });
      for (let j = 0; j < 3; j++) embers(f.x + rnd(-14, 14), f.y, 1, 3.2, 90, rnd(3, 6));
      for (let j = 0; j < 1; j++) { const an = Math.random() * TAU, rr = Math.sqrt(Math.random()) * 190; add({ kind: 'ember', x: f.x + Math.cos(an) * rr, y: f.y + Math.sin(an) * rr * 0.8, z: rnd(120, 260), vx: rnd(-0.4, 0.4), vy: 0, vz: -rnd(1.1, 2.2), g: 0, life: 150, max: 90, size: rnd(1.4, 2.8), heat: rnd(0, 1), drag: 1 }); }
    }
    if (!p) return;
    // transformation: gilt sparks racing along the folds, paper shards from the cracking shell
    if (p.form === 'dragon' && p.dgT < DG.XF_DUR && p.dgT > 3) {
      const t = p.dgT, a = Math.random() * TAU, r = rnd(8, 34) * FIG * 1.2;
      add({ kind: 'spark', x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, vx: Math.cos(a) * rnd(0.5, 2.4), vy: Math.sin(a) * rnd(0.5, 2.4), life: 14, max: 14, col: '255,226,140', drag: 0.93 });
      if (t > 8 && t < 36 && T % 2 === 0) scraps(p.x, p.y, 1, 3.6, ['#f26b3a', '#f6ead0', '#b8431d']);
      if (t > 8 && t < 40) add({ kind: 'puff', x: p.x + rnd(-8, 8), y: p.y + rnd(-8, 8), vx: rnd(-1, 1), vy: rnd(-1.4, 0), life: 14, max: 14, size: rnd(10, 16), heat0: 0.2, cool: 2, drag: 0.9, alpha: 0.5 });
    }
    // flying: the beat stirs dust and paper scraps on the floor
    if (p.dgFl === 2 || p.dgFl === 1) {
      if (Math.sin(RD.beat) > 0.96 && Math.sin(RD.beat - 0.3) < 0.96) { dust(p.x, p.y + 4, 5, 2.8); scraps(p.x, p.y, 2, 3, [CREAM, CREAM_D]); }
    }
    // idle: a thread of smoke from the nostrils
    if (ready(p) && T % 38 === 0 && p.dgFl === 0 && !p.dgBrOn) { const h = headWorld(p); smokes(h.x, h.y, 1, 4, 0.3); }
  }

  RY.RenderDragon = { reset, consume, update, owns, drawPlayer, drawLeaving, drawFloor, drawAbove, drawScreen, reticle, gauges, slots, icon, tabIcon, howtoArt, noMarks, state: RD, pose: poseOf, drawFigure, FIG };
})();
