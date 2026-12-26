(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, TAU = Math.PI * 2, E3 = RY.E3;
  const R = RY.Render, fx = R.fx, rr = R.rr, RE = RY.RenderE2, X = () => RY.Enemies3;
  const RE3 = RY.RenderE3 = { snaps: [], pops: new Map(), T: 0 };
  const OWN = new Set(['needle', 'binder', 'mason', 'mole', 'twine']);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const BRASS = '#c9a24a', BRASS_D = '#7a5c1e', GOLD = '#ffd54a', GOLD_D = '#b5821a';
  const GLUE = '#f2b632', GLUE_D = '#a8710f', PAPER = '#efe4c6', PAPER_D = '#b9a982', INK = '#1d2230', STEEL = '#c9d1dc', STEEL_D = '#59616e', DIRT = '#6b4a33', DIRT_L = '#94704f';

  // ---------- hull outlines (hull-local frame, +x forward) ----------
  const HULL = {
    needle(c, L, r) {
      const a = L * 0.5, b = r * 0.5;
      c.beginPath(); c.moveTo(a + 3, 0); c.lineTo(a - 6, -b); c.lineTo(-a + 4, -b * 1.12); c.lineTo(-a - 2, -b * 0.5); c.lineTo(-a - 2, b * 0.5); c.lineTo(-a + 4, b * 1.12); c.lineTo(a - 6, b); c.closePath();
    },
    binder(c, L, r) { rr(c, -L * 0.42, -r * 0.7, L * 0.84, r * 1.4, r * 0.68); },
    mason(c, L, r) {
      const a = L * 0.44, b = r * 0.74;
      c.beginPath(); c.moveTo(-a, -b); c.lineTo(a - 3, -b); c.lineTo(a + 2, -b + 5); c.lineTo(a + 2, b - 5); c.lineTo(a - 3, b); c.lineTo(-a, b); c.closePath();
    },
    mole(c, L, r) {
      const a = L * 0.4, b = r * 0.72;
      c.beginPath(); c.moveTo(a, -b * 0.55); c.quadraticCurveTo(a * 0.2, -b * 1.12, -a * 0.6, -b); c.quadraticCurveTo(-a * 1.25, -b * 0.4, -a * 1.2, 0);
      c.quadraticCurveTo(-a * 1.25, b * 0.4, -a * 0.6, b); c.quadraticCurveTo(a * 0.2, b * 1.12, a, b * 0.55); c.closePath();
    },
    twine(c, L, r) {
      const a = L * 0.42, b = r * 0.78;
      c.beginPath(); c.moveTo(-a + 4, -b); c.lineTo(a - 4, -b); c.quadraticCurveTo(a + 3, 0, a - 4, b); c.lineTo(-a + 4, b); c.quadraticCurveTo(-a - 3, 0, -a + 4, -b); c.closePath();
    }
  };
  const hullPath = (c, t, L, r) => HULL[t.type](c, L, r);

  function treads(c, t, L, r) {
    const tw = r * (t.type === 'twine' ? 0.6 : 0.55), y = t.type === 'needle' ? r * 0.66 : t.type === 'mason' ? r * 0.86 : r * 0.8, len = t.type === 'needle' ? L * 0.92 : L;
    for (const s of [-1, 1]) {
      c.fillStyle = '#20242f'; rr(c, -len / 2, s * y - tw / 2, len, tw, tw * 0.45); c.fill();
      c.fillStyle = t.type === 'mole' ? '#5a4a3f' : '#3b4252';
      const off = (t.tread || 0) % 6;
      for (let x = -len / 2 + 2 + off; x < len / 2 - 2; x += 6) c.fillRect(x, s * y - tw / 2 + 1.5, 2, tw - 3);
    }
  }

  // ---------- hull details ----------
  const DETAIL = {
    needle(c, t, L, r) {
      c.fillStyle = PAPER; rr(c, -L * 0.42, -1.4, L * 0.78, 2.8, 1.2); c.fill();
      c.fillStyle = t.def.dark;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-L * 0.36, s * r * 0.55); c.lineTo(-L * 0.6, s * r * 0.98); c.lineTo(-L * 0.52, s * r * 0.5); c.closePath(); c.fill(); }
      c.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 3; i++) c.fillRect(L * 0.06 + i * 4.5, -r * 0.42, 2, r * 0.84);
    },
    binder(c, t, L, r) {
      c.save(); hullPath(c, t, L, r); c.clip();
      for (const x0 of [-L * 0.22, L * 0.12]) {
        c.fillStyle = '#fbf6e8'; c.beginPath(); c.moveTo(x0 - 4, -r); c.lineTo(x0 + 3, -r); c.lineTo(x0 + 9, r); c.lineTo(x0 + 2, r); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(120,150,140,0.8)'; c.lineWidth = 0.8; c.setLineDash([1.6, 1.8]);
        c.beginPath(); c.moveTo(x0 - 2.6, -r); c.lineTo(x0 + 3.4, r); c.moveTo(x0 + 1.6, -r); c.lineTo(x0 + 7.6, r); c.stroke(); c.setLineDash([]);
      }
      c.restore();
      c.fillStyle = GLUE; c.beginPath(); c.ellipse(-L * 0.34, r * 0.42, 2.4, 3.4, 0.3, 0, TAU); c.fill();
    },
    mason(c, t, L, r) {
      const bw = 7, bh = 4.2;
      for (let row = 0; row < 3; row++) {
        for (let k = 0; k < 2; k++) {
          const x = -L * 0.42 + 1 + k * (bw + 0.8) + (row % 2 ? 3.5 : 0), y = -r * 0.62 + row * (bh + 0.8);
          c.fillStyle = row === 1 && k === 1 ? '#f08a6c' : '#e2674f'; rr(c, x, y, bw, bh, 1); c.fill();
          c.strokeStyle = '#a8412e'; c.lineWidth = 0.8; c.stroke();
        }
      }
      c.fillStyle = t.def.dark; for (const y of [-r * 0.5, r * 0.5]) { c.beginPath(); c.arc(L * 0.3, y, 1.6, 0, TAU); c.fill(); }
      c.strokeStyle = 'rgba(255,248,230,0.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-L * 0.42, r * 0.36); c.lineTo(L * 0.4, r * 0.36); c.stroke();
    },
    mole(c, t, L, r) {
      const a = L * 0.4;
      // the drill: a steel cone with a spiral groove
      c.fillStyle = STEEL; c.beginPath(); c.moveTo(a - 2, -r * 0.5); c.lineTo(a + r * 0.95, 0); c.lineTo(a - 2, r * 0.5); c.closePath(); c.fill();
      c.strokeStyle = STEEL_D; c.lineWidth = 1; c.stroke();
      const sp = (t.tread || 0) * 0.35 + (fx.time || 0) * 0.15 * (t.ml && t.ml.st !== 'up' ? 1 : 0);
      c.save(); c.beginPath(); c.moveTo(a - 2, -r * 0.5); c.lineTo(a + r * 0.95, 0); c.lineTo(a - 2, r * 0.5); c.closePath(); c.clip();
      c.strokeStyle = 'rgba(40,44,54,0.7)'; c.lineWidth = 1.2; c.beginPath();
      for (let i = -1; i < 5; i++) { const x = a - 2 + ((i * 4 + sp) % 16 + 16) % 16; c.moveTo(x, -r * 0.6); c.lineTo(x + 3, r * 0.6); }
      c.stroke(); c.restore();
      c.fillStyle = '#f2a0b4';
      for (const s of [-1, 1]) {
        c.beginPath(); c.moveTo(a * 0.55, s * r * 0.62); c.lineTo(a * 0.95, s * r * 1.02); c.lineTo(a * 0.7, s * r * 0.86); c.lineTo(a * 0.6, s * r * 1.08); c.lineTo(a * 0.35, s * r * 0.72); c.closePath(); c.fill();
      }
      c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.ellipse(-a * 0.35, -r * 0.3, a * 0.45, r * 0.22, 0, 0, TAU); c.fill();
    },
    twine(c, t, L, r) {
      c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 1;
      for (const x of [-L * 0.24, L * 0.24]) { c.beginPath(); c.moveTo(x, -r * 0.62); c.lineTo(x, r * 0.62); c.stroke(); }
    }
  };

  function turret(c, t, r, dark, col) {
    const rc = (t.recoil || 0) * 5, ty = t.type;
    if (ty === 'needle') {
      const bl = r * 2.7, glow = t.nd && t.nd.st === 'charge' ? t.nd.p : 0;
      c.fillStyle = STEEL_D; rr(c, 0, -1.6, bl - rc, 3.2, 1.2); c.fill();
      c.fillStyle = STEEL; rr(c, 0, -1.1, bl - rc, 1.4, 0.7); c.fill();
      c.fillStyle = INK; c.fillRect(bl - rc - 3, -2.4, 3, 4.8);
      c.fillStyle = dark; rr(c, 2, -r * 0.62 - 3, r * 1.1, 4.4, 2); c.fill();
      c.fillStyle = `rgba(255,${Math.round(120 + 100 * glow)},${Math.round(150 + 60 * glow)},${0.75 + 0.25 * glow})`;
      c.beginPath(); c.arc(2 + r * 1.1, -r * 0.62 - 0.8, 2.1 + glow * 1.2, 0, TAU); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(0, 0, r * 0.46, 0, TAU); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.arc(-r * 0.12, -r * 0.12, r * 0.22, 0, TAU); c.fill();
      return;
    }
    if (ty === 'binder') {
      // a glue pot with a nozzle instead of a gun
      c.fillStyle = '#e9dcc0'; rr(c, 2, -2, r * 1.05, 4, 2); c.fill(); c.strokeStyle = '#8a7a58'; c.lineWidth = 1; c.stroke();
      c.fillStyle = GLUE; c.beginPath(); c.arc(r * 1.05 + 2, 0, 2.4, 0, TAU); c.fill();
      c.fillStyle = '#f7f0dc'; c.beginPath(); c.arc(0, 0, r * 0.56, 0, TAU); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = GLUE; c.beginPath(); c.arc(0, 0, r * 0.36, 0, TAU); c.fill();
      c.fillStyle = 'rgba(255,240,190,0.9)'; c.beginPath(); c.arc(-r * 0.1, -r * 0.12, r * 0.13, 0, TAU); c.fill();
      c.strokeStyle = GLUE_D; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r * 0.36, 0.3, 1.6); c.stroke();
      return;
    }
    if (ty === 'mason') {
      const bl = r * 1.35;
      c.fillStyle = dark; rr(c, 0, -2.2, bl - 6 - rc, 4.4, 1.5); c.fill();
      c.fillStyle = STEEL; c.beginPath(); c.moveTo(bl - 7 - rc, -5.5); c.lineTo(bl + 3 - rc, -3); c.lineTo(bl + 3 - rc, 3); c.lineTo(bl - 7 - rc, 5.5); c.closePath(); c.fill();
      c.strokeStyle = STEEL_D; c.lineWidth = 1; c.stroke();
      c.fillStyle = col; rr(c, -r * 0.55, -r * 0.55, r * 1.1, r * 1.1, 2.5); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#e2674f'; rr(c, -r * 0.3, -r * 0.18, r * 0.6, r * 0.36, 1); c.fill();
      return;
    }
    if (ty === 'mole') {
      const bl = r * 1.15;
      c.fillStyle = dark; rr(c, 0, -2.6, bl - rc, 5.2, 2); c.fill(); c.fillStyle = INK; c.fillRect(bl - rc - 2, -3.4, 3, 6.8);
      c.fillStyle = col; c.beginPath(); c.ellipse(-1, 0, r * 0.5, r * 0.44, 0, 0, TAU); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#16131a'; for (const s of [-1, 1]) { c.beginPath(); c.arc(r * 0.2, s * r * 0.2, 1.4, 0, TAU); c.fill(); }
      c.fillStyle = '#f2a0b4'; c.beginPath(); c.arc(r * 0.42, 0, 1.6, 0, TAU); c.fill();
      return;
    }
    // twine: a thread spool with a short barrel
    const bl = r * 1.4;
    c.fillStyle = dark; rr(c, 0, -2, bl - rc, 4, 1.5); c.fill(); c.fillStyle = INK; c.fillRect(bl - rc - 2, -3, 3, 6);
    c.fillStyle = '#e9dcc0'; c.beginPath(); c.arc(0, 0, r * 0.62, 0, TAU); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.4; c.stroke();
    c.fillStyle = t.tw && t.tw.berserk ? '#ff7a5c' : GLUE; c.beginPath(); c.arc(0, 0, r * 0.46, 0, TAU); c.fill();
    c.strokeStyle = t.tw && t.tw.berserk ? '#b8321f' : GLUE_D; c.lineWidth = 0.8;
    for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0, 0, r * (0.2 + i * 0.1), 0, TAU); c.stroke(); }
    c.fillStyle = '#e9dcc0'; c.beginPath(); c.arc(0, 0, r * 0.14, 0, TAU); c.fill();
  }

  function trim(c, t, L, r) {
    const lv = t.level || 1;
    if (lv < 2) return;
    const col = lv === 3 ? GOLD : BRASS, dk = lv === 3 ? GOLD_D : BRASS_D;
    c.save(); c.lineJoin = 'round';
    hullPath(c, t, L, r); c.strokeStyle = dk; c.lineWidth = lv === 3 ? 3.4 : 2.8; c.stroke();
    hullPath(c, t, L, r); c.strokeStyle = col; c.lineWidth = lv === 3 ? 2.2 : 1.7; c.stroke();
    for (let i = 0; i < lv - 1; i++) {
      const x0 = -L * 0.2 - i * 5, w = r * 0.32;
      c.beginPath(); c.moveTo(x0 - 3, -w); c.lineTo(x0 + 2, 0); c.lineTo(x0 - 3, w);
      c.strokeStyle = dk; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = col; c.lineWidth = 1.8; c.stroke();
    }
    c.restore();
  }

  // a revived tank: an amber glue seam with stitches across the hull (hull frame)
  function seam(c, t, L, r) {
    const n = Math.min(2, t.glued || 1);
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    for (let s = 0; s < n; s++) {
      const off = s ? -L * 0.18 : L * 0.08, pts = [];
      for (let i = 0; i <= 6; i++) { const k = i / 6; pts.push([off + (k - 0.5) * L * 0.34 + (i % 2 ? 2.2 : -2.2), (k - 0.5) * r * 1.7]); }
      c.strokeStyle = GLUE_D; c.lineWidth = 3.6; c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
      c.strokeStyle = GLUE; c.lineWidth = 2.2; c.stroke();
      c.strokeStyle = 'rgba(255,246,214,0.9)'; c.lineWidth = 0.9;
      for (let i = 1; i < 6; i++) { const [x, y] = pts[i]; c.beginPath(); c.moveTo(x - 2.6, y - 1); c.lineTo(x + 2.6, y + 1); c.stroke(); }
    }
    c.restore();
  }

  function body(c, t) {
    const d = t.def, r = t.r, L = r * 1.9, rage = t.type === 'twine' && t.tw && t.tw.berserk;
    let col = d.color, dark = d.dark;
    if (rage) { const k = 0.5 + 0.5 * Math.sin((fx.time || 0) * 0.35 + t.id); col = k > 0.5 ? '#e8455a' : '#c42f48'; dark = '#5e0f1d'; }
    if (!t.noShadow) { c.fillStyle = RY.PALETTE.shadow; c.beginPath(); c.ellipse(t.x + 4, t.y + 6, r * 1.3, r * 1.05, t.hull, 0, TAU); c.fill(); }
    c.save(); c.translate(t.x, t.y); c.rotate(t.hull);
    treads(c, t, L, r);
    hullPath(c, t, L, r); c.fillStyle = col; c.fill(); c.lineWidth = 1.5; c.strokeStyle = dark; c.stroke();
    DETAIL[t.type](c, t, L, r);
    trim(c, t, L, r);
    if (t.glued) seam(c, t, L, r);
    c.restore();
    c.save(); c.translate(t.x, t.y); c.rotate(t.turret);
    turret(c, t, r, dark, col);
    c.restore();
    if (rage) {
      c.save(); c.strokeStyle = `rgba(255,110,80,${0.35 + 0.25 * Math.sin((fx.time || 0) * 0.5)})`; c.lineWidth = 2;
      c.beginPath(); c.arc(t.x, t.y, r + 5, 0, TAU); c.stroke();
      c.fillStyle = '#ffd0b0';
      for (let i = 0; i < 3; i++) { const a = (fx.time || 0) * 0.12 + (i * TAU) / 3; c.beginPath(); c.arc(t.x + Math.cos(a) * (r + 5), t.y + Math.sin(a) * (r + 5), 1.4, 0, TAU); c.fill(); }
      c.restore();
    }
  }

  // a Mole coming up or going down: clipped into the floor
  function moleBody(c, t) {
    const m = t.ml, k = m.st === 'sink' ? 1 - m.p : 1;
    if (k >= 0.999) { body(c, t); return; }
    c.save();
    c.beginPath(); c.ellipse(t.x, t.y, t.r * 2, t.r * 2, 0, 0, TAU); c.clip();
    c.globalAlpha = clamp01(0.3 + k);
    c.translate(t.x, t.y); c.scale(0.55 + 0.45 * k, 0.55 + 0.45 * k); c.translate(-t.x, -t.y);
    body(c, t);
    c.restore();
    dirtRing(c, t.x, t.y, t.r * 1.2, 1 - k);
  }

  Object.assign(RE3, { mound, wreck, glueThread, aimLine });
  RE3.owns = (t) => OWN.has(t.type) || !!t.glued;
  const owns0 = RE.owns, draw0 = RE.draw;
  RE.owns = (t) => RE3.owns(t) || owns0(t);
  RE.draw = function (c, t, base) {
    if (!RE3.owns(t)) { draw0(c, t, base); return; }
    if (!OWN.has(t.type)) {
      draw0(c, t, base);
      if (t.vis == null || t.vis > 0.3) { c.save(); c.translate(t.x, t.y); c.rotate(t.hull); seam(c, t, t.r * 1.9, t.r); c.restore(); }
      return;
    }
    if (t.type === 'mole' && t.under) return;
    c.save();
    if (t.vis != null && t.vis < 1) c.globalAlpha *= t.vis;
    if (t.type === 'mole' && t.ml) moleBody(c, t); else body(c, t);
    c.restore();
  };

  // ---------- floor layer: wrecks, mounds, telegraphs, aim lines, glue threads ----------
  function dirtRing(c, x, y, r, k) {
    if (k <= 0.01) return;
    c.save(); c.globalAlpha = clamp01(k);
    c.fillStyle = DIRT; c.beginPath();
    for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, rad = r * (1 + 0.18 * Math.sin(i * 2.3 + x)); c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.8); }
    c.closePath(); c.fill();
    c.restore();
  }
  function mound(c, t) {
    const m = t.ml, x = t.x, y = t.y, r = t.r, T = fx.time || 0;
    c.fillStyle = 'rgba(8,12,24,0.35)'; c.beginPath(); c.ellipse(x + 3, y + 5, r * 1.25, r * 0.9, 0, 0, TAU); c.fill();
    c.fillStyle = DIRT; c.beginPath();
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU, rad = r * (1.02 + 0.14 * Math.sin(i * 2.7 + T * 0.2 + t.id)); c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad * 0.82); }
    c.closePath(); c.fill(); c.strokeStyle = '#3e2a1c'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = DIRT_L; c.beginPath(); c.ellipse(x - r * 0.2, y - r * 0.28, r * 0.62, r * 0.38, -0.3, 0, TAU); c.fill();
    c.fillStyle = '#4a3222';
    for (let i = 0; i < 5; i++) { const a = i * 1.9 + t.id, d = r * (0.3 + 0.12 * i); c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8, 1.6 + (i % 2), 0, TAU); c.fill(); }
    if (m.st === 'tele') {
      const k = m.p, rr0 = r * (1.2 + 0.9 * k), pulse = 0.5 + 0.5 * Math.sin(T * 0.6);
      c.save();
      c.strokeStyle = `rgba(255,214,140,${0.45 + 0.45 * k * pulse})`; c.lineWidth = 2; c.setLineDash([4, 3]);
      c.beginPath(); c.ellipse(x, y, rr0, rr0 * 0.85, 0, 0, TAU); c.stroke(); c.setLineDash([]);
      c.strokeStyle = `rgba(30,18,10,${0.6 + 0.3 * k})`; c.lineWidth = 1.6; c.beginPath();
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + t.id * 0.7, l1 = r * 0.9, l2 = l1 + (r * 1.4) * k;
        c.moveTo(x + Math.cos(a) * l1, y + Math.sin(a) * l1 * 0.85); c.lineTo(x + Math.cos(a + 0.18) * (l1 + l2) / 2, y + Math.sin(a + 0.18) * (l1 + l2) / 2 * 0.85); c.lineTo(x + Math.cos(a - 0.05) * l2, y + Math.sin(a - 0.05) * l2 * 0.85);
      }
      c.stroke();
      c.restore();
    }
  }
  function wreck(c, w, sim) {
    const def = RY.TANKS[w.type], r = def ? Math.min(def.r, 16) : 14, a = clamp01(w.ttl / 90) * 0.85, L = r * 1.9;
    c.save(); c.globalAlpha = a; c.translate(w.x, w.y); c.rotate(w.hull);
    c.fillStyle = 'rgba(8,12,24,0.4)'; c.beginPath(); c.ellipse(3, 4, r * 1.2, r * 0.85, 0, 0, TAU); c.fill();
    c.fillStyle = '#4c4f58';
    c.beginPath();
    for (let i = 0; i < 10; i++) { const ang = (i / 10) * TAU, rad = r * (0.95 + 0.25 * Math.sin(i * 2.9 + w.id)); c.lineTo(Math.cos(ang) * rad * (L / r) * 0.52, Math.sin(ang) * rad * 0.72); }
    c.closePath(); c.fill(); c.strokeStyle = '#25272e'; c.lineWidth = 1.2; c.stroke();
    c.fillStyle = def ? def.color : '#888'; c.globalAlpha = a * 0.55;
    c.beginPath(); c.moveTo(-L * 0.3, -r * 0.4); c.lineTo(L * 0.1, -r * 0.5); c.lineTo(L * 0.25, r * 0.1); c.lineTo(-L * 0.1, r * 0.45); c.lineTo(-L * 0.32, r * 0.1); c.closePath(); c.fill();
    c.globalAlpha = a;
    c.strokeStyle = 'rgba(20,20,26,0.8)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-L * 0.2, -r * 0.3); c.lineTo(L * 0.05, r * 0.05); c.lineTo(-L * 0.05, r * 0.35); c.moveTo(L * 0.18, -r * 0.35); c.lineTo(L * 0.02, -r * 0.05); c.stroke();
    c.restore();
    const blink = 0.5 + 0.5 * Math.sin((fx.time || 0) * 0.12 + w.id);
    c.save(); c.globalAlpha = a * (0.35 + 0.3 * blink); c.strokeStyle = GLUE; c.lineWidth = 1.2; c.setLineDash([3, 4]);
    c.beginPath(); c.arc(w.x, w.y, r + 7, 0, TAU); c.stroke(); c.setLineDash([]); c.restore();
  }
  function glueThread(c, b, w) {
    const T = fx.time || 0, a = Math.atan2(w.y - b.y, w.x - b.x), sx = b.x + Math.cos(a) * (b.r * 1.05 + 4), sy = b.y + Math.sin(a) * (b.r * 1.05 + 4);
    const dx = w.x - sx, dy = w.y - sy, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    c.save(); c.lineCap = 'round';
    for (const [col, lw] of [[GLUE_D, 3.4], [GLUE, 2]]) {
      c.strokeStyle = col; c.lineWidth = lw; c.beginPath();
      for (let i = 0; i <= 16; i++) { const k = i / 16, o = Math.sin(k * 9 - T * 0.3) * 2.6 * Math.sin(k * Math.PI); c.lineTo(sx + dx * k + nx * o, sy + dy * k + ny * o); }
      c.stroke();
    }
    const p = b.bd.p, r = (RY.TANKS[w.type] ? Math.min(RY.TANKS[w.type].r, 16) : 14) + 7;
    c.strokeStyle = 'rgba(40,24,6,0.5)'; c.lineWidth = 4; c.beginPath(); c.arc(w.x, w.y, r, 0, TAU); c.stroke();
    c.strokeStyle = GLUE; c.lineWidth = 2.6; c.beginPath(); c.arc(w.x, w.y, r, -Math.PI / 2, -Math.PI / 2 + TAU * p); c.stroke();
    for (let i = 0; i < 3; i++) { const k = ((T * 0.03 + i / 3) % 1), x = sx + dx * k, y = sy + dy * k; c.fillStyle = '#ffe39a'; c.beginPath(); c.arc(x, y, 1.6, 0, TAU); c.fill(); }
    c.restore();
  }
  function aimLine(c, sim, t) {
    const n = t.nd, flash = n.flash > 0, k = flash ? 1 : n.p, pts = X().aimPath(sim, t, n.a, t.def ? t.def.ric || 0 : 0);
    const T = fx.time || 0;
    c.save(); c.lineCap = 'round';
    if (!flash) {
      // two guide lines that close on the aim as the charge fills
      const spread = (1 - k) * 0.16, len = Math.min(260, Math.hypot(pts[2] - pts[0], pts[3] - pts[1]));
      c.strokeStyle = `rgba(255,150,170,${0.12 + 0.25 * k})`; c.lineWidth = 1;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(pts[0], pts[1]); c.lineTo(pts[0] + Math.cos(n.a + s * spread) * len, pts[1] + Math.sin(n.a + s * spread) * len); c.stroke(); }
    }
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const bounce = i > 0;
      c.strokeStyle = flash ? 'rgba(255,255,255,0.95)' : `rgba(255,${Math.round(90 + 120 * k)},${Math.round(120 + 90 * k)},${0.18 + 0.72 * k})`;
      c.lineWidth = flash ? 2.2 : 2.8 - 1.9 * k;
      if (bounce) c.setLineDash([5, 4]);
      c.beginPath(); c.moveTo(pts[i], pts[i + 1]); c.lineTo(pts[i + 2], pts[i + 3]); c.stroke();
      c.setLineDash([]);
      if (i + 4 < pts.length) { c.fillStyle = `rgba(255,220,230,${0.4 + 0.5 * k})`; c.beginPath(); c.arc(pts[i + 2], pts[i + 3], 2.4, 0, TAU); c.fill(); }
    }
    const ex = pts[pts.length - 2], ey = pts[pts.length - 1];
    if (!flash) {
      const rad = 10 - 6 * k + Math.sin(T * 0.5) * 0.6;
      c.strokeStyle = `rgba(255,190,205,${0.3 + 0.6 * k})`; c.lineWidth = 1.2;
      c.beginPath(); c.arc(ex, ey, rad, 0, TAU); c.moveTo(ex - rad - 3, ey); c.lineTo(ex - rad + 2, ey); c.moveTo(ex + rad - 2, ey); c.lineTo(ex + rad + 3, ey); c.stroke();
    }
    c.restore();
  }
  const drawFloor0 = RE.drawFloor;
  RE.drawFloor = function (c, sim) {
    drawFloor0(c, sim);
    const st = sim.e3;
    if (st) for (const w of st.wrecks) wreck(c, w, sim);
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      if (t.type === 'mole' && t.ml && t.under) mound(c, t);
      else if (t.type === 'needle' && t.nd && (t.nd.st === 'charge' || t.nd.flash > 0)) aimLine(c, sim, t);
      else if (t.type === 'binder' && t.bd && t.bd.chan && st) { const w = st.wrecks.find((q) => q.id === t.bd.w); if (w) glueThread(c, t, w); }
    }
  };

  // ---------- above the tanks: Mason blocks and Twine wires ----------
  function block(c, b) {
    const px = b.cx * CELL, py = b.cy * CELL, life = b.life || E3.MASON.life, left = life - b.age, pop = RE3.pops.get(b.cy * 64 + b.cx);
    const s = pop != null ? 0.55 + 0.45 * clamp01(pop / 10) : 1, crumble = clamp01(1 - left / 90), cx = px + CELL / 2, cy = py + CELL / 2;
    c.save(); c.translate(cx, cy); c.scale(s, s); c.translate(-cx, -cy);
    c.fillStyle = 'rgba(8,12,24,0.4)'; rr(c, px + 3, py + 7, CELL, CELL, 4); c.fill();
    const shake = crumble > 0 ? Math.sin((fx.time || 0) * 1.3 + b.cx) * crumble * 1.4 : 0;
    c.translate(shake, 0);
    c.fillStyle = PAPER_D; rr(c, px, py, CELL, CELL, 3); c.fill();
    c.fillStyle = PAPER; rr(c, px, py - 5, CELL, CELL - 1, 3); c.fill();
    c.strokeStyle = 'rgba(120,100,60,0.55)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(px + 2, py - 3); c.lineTo(px + CELL - 2, py + CELL - 8); c.moveTo(px + CELL - 2, py - 3); c.lineTo(px + 2, py + CELL - 8); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.moveTo(px + 3, py - 3); c.lineTo(px + CELL / 2, py + CELL / 2 - 5); c.lineTo(px + CELL - 3, py - 3); c.closePath(); c.fill();
    c.fillStyle = RY.TANKS.mason.color; c.fillRect(px + 4, py + CELL / 2 - 9, CELL - 8, 6);
    c.fillStyle = '#e2674f'; c.fillRect(px + 4, py + CELL / 2 - 9, CELL - 8, 1.6);
    if (b.max > 1) { c.fillStyle = RY.TANKS.mason.dark; for (const x of [px + 8, px + CELL - 8]) { c.beginPath(); c.arc(x, py + 2, 2, 0, TAU); c.fill(); } }
    if (b.hp < b.max) {
      c.strokeStyle = 'rgba(60,40,20,0.85)'; c.lineWidth = 1.4; c.beginPath();
      c.moveTo(px + 9, py - 5); c.lineTo(px + 16, py + 6); c.lineTo(px + 12, py + 14); c.lineTo(px + 22, py + 26); c.moveTo(px + 16, py + 6); c.lineTo(px + 28, py + 4); c.stroke();
    }
    if (crumble > 0) {
      c.fillStyle = `rgba(38,52,79,${0.6 * crumble})`;
      for (let i = 0; i < 6; i++) { const ox = ((i * 13 + b.cx * 7) % 34) + 3, oy = ((i * 17 + b.cy * 5) % 30) - 2, sz = 2 + crumble * 5; c.fillRect(px + ox, py + oy, sz, sz * 0.8); }
      c.strokeStyle = `rgba(60,40,20,${0.7 * crumble})`; c.lineWidth = 1; c.beginPath(); c.moveTo(px + 4, py + 10); c.lineTo(px + 18, py + 18); c.lineTo(px + 34, py + 12); c.stroke();
    }
    c.restore();
  }
  function wire(c, a, b, t) {
    const w = a.tw, T = fx.time || 0, slack = w.slack || !w.live, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1;
    c.save(); c.lineCap = 'round';
    if (slack) {
      const sag = Math.max(10, (E3.TWINE.len[(a.level || 1) - 1] - l) * 0.25 + 12);
      c.strokeStyle = 'rgba(200,190,170,0.55)'; c.lineWidth = 1.6; c.setLineDash([4, 4]);
      c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + sag, b.x, b.y); c.stroke(); c.setLineDash([]);
      c.restore(); return;
    }
    const nx = -dy / l, ny = dx / l, hum = Math.sin(T * 0.9) * 0.8;
    c.strokeStyle = 'rgba(8,12,24,0.35)'; c.lineWidth = 3; c.beginPath(); c.moveTo(a.x + 2, a.y + 5); c.lineTo(b.x + 2, b.y + 5); c.stroke();
    c.strokeStyle = '#7a4fc8'; c.lineWidth = 3; c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo((a.x + b.x) / 2 + nx * hum, (a.y + b.y) / 2 + ny * hum, b.x, b.y); c.stroke();
    c.strokeStyle = '#f1d27a'; c.lineWidth = 1.6; c.setLineDash([5, 5]); c.lineDashOffset = -T * 0.8;
    c.beginPath(); c.moveTo(a.x, a.y); c.quadraticCurveTo((a.x + b.x) / 2 + nx * hum, (a.y + b.y) / 2 + ny * hum, b.x, b.y); c.stroke(); c.setLineDash([]);
    if (E3.TWINE.cut[(a.level || 1) - 1]) {
      c.strokeStyle = `rgba(255,255,255,${0.35 + 0.25 * Math.sin(T * 0.4)})`; c.lineWidth = 0.9; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      c.fillStyle = '#fff6d0'; for (let i = 1; i < 6; i++) { const k = i / 6; c.beginPath(); c.moveTo(a.x + dx * k + nx * 3, a.y + dy * k + ny * 3); c.lineTo(a.x + dx * k - nx * 3, a.y + dy * k - ny * 3); c.lineTo(a.x + dx * (k + 0.02), a.y + dy * (k + 0.02)); c.closePath(); c.fill(); }
    }
    // warning shimmer where the wire nears a player
    for (const p of t) {
      if (!p || !p.alive) continue;
      const d = X().segDist(p.x, p.y, a.x, a.y, b.x, b.y);
      if (d > E3.TWINE.warn + p.r) continue;
      const k = 1 - (d - p.r) / E3.TWINE.warn, kk = clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy) / (l * l)), qx = a.x + dx * kk, qy = a.y + dy * kk;
      const g = c.createRadialGradient(qx, qy, 0, qx, qy, 26 + 10 * k);
      g.addColorStop(0, `rgba(255,250,210,${0.55 * k})`); g.addColorStop(1, 'rgba(255,220,140,0)');
      c.fillStyle = g; c.beginPath(); c.arc(qx, qy, 26 + 10 * k, 0, TAU); c.fill();
      c.strokeStyle = `rgba(255,255,255,${0.5 + 0.5 * k})`; c.lineWidth = 1.2;
      for (let i = -2; i <= 2; i++) { const o = i * 7 + Math.sin(T * 0.7 + i) * 2, sx = qx + (dx / l) * o, sy = qy + (dy / l) * o; c.beginPath(); c.moveTo(sx + nx * 4, sy + ny * 4); c.lineTo(sx - nx * 4, sy - ny * 4); c.stroke(); }
    }
    c.restore();
  }
  const drawClones0 = RE.drawClones;
  RE.drawClones = function (c, sim) {
    const st = sim.e3;
    if (st) for (const b of st.blocks) block(c, b);
    const ps = sim.players || [sim.player];
    for (const t of sim.tanks) {
      if (!t.alive || t.type !== 'twine' || !t.tw || !t.tw.lead || !t.tw.mate) continue;
      const m = sim.tanks.find((q) => q.id === t.tw.mate && q.alive);
      if (m) wire(c, t, m, ps);
    }
    for (const q of RE3.snaps) {
      const k = q.life / q.max;
      c.save(); c.globalAlpha = k; c.strokeStyle = '#f1d27a'; c.lineWidth = 2; c.lineCap = 'round';
      for (const [x, y, a] of [[q.x, q.y, q.a], [q.ox, q.oy, q.a + Math.PI]]) {
        c.beginPath(); c.moveTo(x, y);
        for (let i = 1; i <= 8; i++) { const u = i / 8, rr0 = 34 * (1 - k * 0.6) * u; c.lineTo(x + Math.cos(a + u * 3.2 * (1 - k)) * rr0, y + Math.sin(a + u * 3.2 * (1 - k)) * rr0); }
        c.stroke();
      }
      c.restore();
    }
    drawClones0(c, sim);
  };

  // ---------- shells ----------
  const drawShell0 = RE.drawShell;
  RE.drawShell = function (c, s) {
    if (s.kind !== 'needle') return drawShell0(c, s);
    const ang = Math.atan2(s.vy, s.vx);
    c.save(); c.translate(s.x, s.y); c.rotate(ang);
    const g = c.createLinearGradient(-34, 0, 0, 0); g.addColorStop(0, 'rgba(255,140,170,0)'); g.addColorStop(1, 'rgba(255,200,215,0.85)');
    c.strokeStyle = g; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-34, 0); c.lineTo(-2, 0); c.stroke();
    c.fillStyle = 'rgba(8,12,24,0.35)'; c.beginPath(); c.ellipse(2, 4, 7, 1.8, 0, 0, TAU); c.fill();
    c.fillStyle = s.hard ? '#dfe6ef' : STEEL; c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, -2); c.lineTo(-7, 0); c.lineTo(-5, 2); c.closePath(); c.fill();
    c.strokeStyle = s.hard ? '#1d2230' : '#4d0f22'; c.lineWidth = 0.9; c.stroke();
    c.fillStyle = '#9b2a48'; c.fillRect(-7, -1, 3, 2);
    c.restore();
    return true;
  };

  // ---------- fx ----------
  const burst = (x, y, n, cols, sp, life, size) => {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(sp * 0.3, sp); fx.parts.push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(life * 0.6, life), max: life, size: rnd(size * 0.6, size), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: cols[i % cols.length], drag: 0.92 }); }
  };
  const dots = (x, y, n, col, sp, life, size) => {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(sp * 0.4, sp); fx.parts.push({ kind: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size, color: col, drag: 0.9 }); }
  };
  RE3.consume = function (e) {
    const P = fx.parts;
    switch (e.type) {
      case 'e3needleCharge': dots(e.x, e.y, 5, '#ffc2d0', 1.2, 12, 1.5); break;
      case 'e3needleCancel': dots(e.x, e.y, 8, '#ffd9e2', 2.2, 14, 1.6); P.push({ kind: 'shock', x: e.x, y: e.y, size: 22, col: '255,180,200', life: 10, max: 10, delay: 0 }); break;
      case 'e3wreck': break;
      case 'e3glueStart': dots(e.x, e.y, 6, GLUE, 1.4, 16, 2); break;
      case 'e3glueBreak': dots(e.x, e.y, 10, GLUE, 2.6, 18, 2.2); break;
      case 'e3revive':
        P.push({ kind: 'shock', x: e.x, y: e.y, size: 40, col: '255,214,120', life: 18, max: 18, delay: 0 });
        P.push({ kind: 'flash', x: e.x, y: e.y, life: 6, max: 6, size: 26 });
        burst(e.x, e.y, 12, [GLUE, '#fff3cf', PAPER], 2.4, 34, 4);
        break;
      case 'e3block': {
        for (const [cx, cy] of [[e.cx, e.cy], [e.cx2, e.cy2]]) {
          if (cx < 0) continue;
          RE3.pops.set(cy * 64 + cx, 0);
          const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
          burst(x, y, 8, [PAPER, PAPER_D, '#e2674f'], 2, 26, 4);
          P.push({ kind: 'shock', x, y, size: 30, col: '243,232,201', life: 12, max: 12, delay: 0 });
        }
        break;
      }
      case 'e3blockHit': burst(e.x, e.y, 5, [PAPER, PAPER_D], 1.8, 18, 3); break;
      case 'e3blockBreak': burst(e.x, e.y, 16, [PAPER, PAPER_D, RY.TANKS.mason.color, '#e2674f'], 3, 42, 5); fx.shake = Math.max(fx.shake, 2); break;
      case 'e3crumble':
        for (let i = 0; i < 14; i++) P.push({ kind: 'rect', x: e.x + rnd(-16, 16), y: e.y + rnd(-18, 12), vx: rnd(-0.4, 0.4), vy: rnd(0.3, 1.4), life: rnd(24, 44), max: 44, size: rnd(2.5, 5), rot: Math.random() * TAU, vr: rnd(-0.2, 0.2), color: i % 3 ? PAPER : PAPER_D, drag: 0.95 });
        for (let i = 0; i < 3; i++) P.push({ kind: 'smoke', x: e.x + rnd(-10, 10), y: e.y + rnd(-8, 8), vx: rnd(-0.2, 0.2), vy: rnd(-0.3, 0), life: 30, max: 30, size: 6, drag: 0.95 });
        break;
      case 'e3moleBulge': dots(e.x, e.y, 6, DIRT_L, 1, 20, 2); break;
      case 'e3molePop':
        burst(e.x, e.y, 16, [DIRT, DIRT_L, '#3e2a1c'], 3.2, 34, 4.5);
        P.push({ kind: 'shock', x: e.x, y: e.y, size: 44, col: '170,130,90', life: 16, max: 16, delay: 0 });
        fx.decals.push({ kind: 'scorch', x: e.x, y: e.y, r: 16, rot: Math.random() * TAU });
        if (fx.decals.length > 140) fx.decals.shift();
        fx.shake = Math.max(fx.shake, 3);
        break;
      case 'e3moleSink': burst(e.x, e.y, 10, [DIRT, DIRT_L], 1.8, 26, 3.5); break;
      case 'e3snap':
        RE3.snaps.push({ x: e.x, y: e.y, ox: e.ox, oy: e.oy, a: Math.atan2(e.oy - e.y, e.ox - e.x), life: 24, max: 24 });
        dots(e.x, e.y, 10, '#ffb08a', 2.4, 18, 1.8);
        break;
      case 'e3wireHit': dots(e.x, e.y, 12, '#fff2a8', 3, 16, 1.8); P.push({ kind: 'shock', x: e.x, y: e.y, size: 26, col: '255,240,170', life: 10, max: 10, delay: 0 }); break;
      case 'e3wireCut': dots(e.x, e.y, 6, '#ffffff', 2, 10, 1.4); break;
      default: break;
    }
  };

  const update0 = RE.update;
  RE.update = function (sim) {
    update0(sim);
    RE3.T++;
    for (const [k, v] of RE3.pops) { if (v >= 10) RE3.pops.delete(k); else RE3.pops.set(k, v + 1); }
    for (const q of RE3.snaps) q.life--;
    RE3.snaps = RE3.snaps.filter((q) => q.life > 0);
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      if (t.type === 'mole' && t.under && fx.time % 4 === 0) fx.parts.push({ kind: 'dot', x: t.x + rnd(-10, 10), y: t.y + rnd(-8, 8), vx: rnd(-0.4, 0.4), vy: rnd(-0.6, 0), life: 18, max: 18, size: 1.6, color: DIRT_L, drag: 0.92 });
      if (t.type === 'mole' && t.ml && t.ml.st === 'tele' && fx.time % 3 === 0) fx.parts.push({ kind: 'dot', x: t.x + rnd(-18, 18), y: t.y + rnd(-14, 14), vx: rnd(-0.5, 0.5), vy: rnd(-1.2, -0.2), life: 16, max: 16, size: 1.8, color: '#c9a77e', drag: 0.9 });
      if (t.type === 'twine' && t.tw && t.tw.berserk && fx.time % 5 === 0) fx.parts.push({ kind: 'dot', x: t.x + rnd(-8, 8), y: t.y + rnd(-8, 8), vx: rnd(-0.6, 0.6), vy: rnd(-1, -0.2), life: 16, max: 16, size: 1.6, color: '#ffb08a', drag: 0.92 });
    }
  };
  const reset0 = RE.reset;
  RE.reset = function () { reset0(); RE3.snaps.length = 0; RE3.pops.clear(); };

  // ---------- How to Play ----------
  const INFO = [
    ['needle', 'Needle', 'Sniper. Holds an aim line for a moment, then one very fast shell; break sight to cancel.'],
    ['binder', 'Binder', 'Unarmed. Glues destroyed tanks back together. Destroy it first.'],
    ['mason', 'Mason', 'Lays paper blocks across your line of fire; one shell breaks them.'],
    ['mole', 'Mole', 'Travels under the floor; the floor cracks where it surfaces behind you.'],
    ['twine', 'Twine', 'A pair joined by a wire that destroys you. Kill one and the other goes berserk.']
  ];
  function dummy(tp) {
    const def = RY.TANKS[tp];
    const t = { x: 0, y: 0, r: Math.min(def.r, 14) * 0.95, hull: 0, turret: -0.35, def, type: tp, recoil: 0, tread: 0, hp: def.hp, maxHp: def.hp, alive: true, level: 1, vis: 1 };
    if (tp === 'mole') t.ml = { st: 'up', p: 0 };
    if (tp === 'needle') { t.turret = -2.5; t.hull = -0.3; }
    return t;
  }
  if (RY.HowTo) {
    const HT = RY.HowTo, P = RY.PALETTE;
    HT.register({ id: 'hostiles3', title: 'Hostiles', order: 91.5, draw(c, x, y, w) {
      HT.heading(c, 'HOSTILES', x, y);
      let ry = y + 26;
      INFO.forEach(([tp, nm, ds]) => {
        const t = dummy(tp); t.x = x + 28; t.y = ry + 14;
        R.drawTank(c, t, true);
        R.text(c, nm, x + 64, ry + 12, { size: 16, color: P.ink });
        const rows = HT.wrap ? HT.wrap(c, ds, (w || 450) - 72, 12, 'normal') : [ds];
        rows.forEach((s, i) => R.text(c, s, x + 64, ry + 31 + i * 15, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.62)' }));
        ry += 44 + (rows.length - 1) * 15;
      });
      return ry - y;
    } });
  }
})();
