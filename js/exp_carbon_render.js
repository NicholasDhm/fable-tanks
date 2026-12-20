(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2, TT = C.TILE;
  const R = () => RY.Render, FX = () => RY.RenderExp.fx, CB = () => RY.Carbon;
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);
  const time = () => R().fx.time;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  // Carbon Copy Annex, drawn: indigo carbon-paper floors with blue transfer smudges and typed ghost lines, cream form-paper walls
  // with ruled lines, a red margin and binder punches; the holes are punched voids with a reinforcement ring in their pair's colour.
  const K = { ink: '#141742', indigo: '#2c3170', indigoL: '#4a54a8', blue: '#7f93ff', pale: '#c9d3ff', cream: '#f5eedb', rule: 'rgba(80,120,210,0.42)', margin: 'rgba(214,80,72,0.55)', red: '#d8463a', redL: '#f07a62' };
  const PAIR = { a: '#f2c14e', c: '#4fd6e6', d: '#f27aa8', e: '#9be15d', f: '#c79bff', g: '#ff9a4d', h: '#f5f1e6' };
  const PAIR_RGB = { a: '242,193,78', c: '79,214,230', d: '242,122,168', e: '155,225,93', f: '199,155,255', g: '255,154,77', h: '245,241,230' };

  function mkCanvas(w, h) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const cv = document.createElement('canvas');
    if (!cv || typeof cv.getContext !== 'function') return null;
    cv.width = w; cv.height = h;
    return cv.getContext('2d') ? cv : null;
  }
  // a seeded random per room, so the floor stays put
  function seeded(n) { let a = n >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  // ---------- the pair's mark, printed in the ring and on the HUD ----------
  function symbol(ctx, ch, x, y, s) {
    ctx.beginPath();
    switch (ch) {
      case 'a': ctx.arc(x, y, s * 0.55, 0, TAU); ctx.moveTo(x + s * 0.2, y); ctx.arc(x, y, s * 0.2, 0, TAU); break;
      case 'c': ctx.moveTo(x, y - s * 0.62); ctx.lineTo(x + s * 0.58, y + s * 0.42); ctx.lineTo(x - s * 0.58, y + s * 0.42); ctx.closePath(); break;
      case 'd': ctx.rect(x - s * 0.45, y - s * 0.45, s * 0.9, s * 0.9); break;
      case 'e': ctx.moveTo(x, y - s * 0.62); ctx.lineTo(x + s * 0.5, y); ctx.lineTo(x, y + s * 0.62); ctx.lineTo(x - s * 0.5, y); ctx.closePath(); break;
      case 'f': ctx.moveTo(x - s * 0.55, y); ctx.lineTo(x + s * 0.55, y); ctx.moveTo(x, y - s * 0.55); ctx.lineTo(x, y + s * 0.55); break;
      case 'g': ctx.moveTo(x - s * 0.5, y - s * 0.25); ctx.lineTo(x + s * 0.5, y - s * 0.25); ctx.moveTo(x - s * 0.5, y + s * 0.25); ctx.lineTo(x + s * 0.5, y + s * 0.25); break;
      default: for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * TAU / 5, b = a + TAU / 10; ctx.lineTo(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.6); ctx.lineTo(x + Math.cos(b) * s * 0.25, y + Math.sin(b) * s * 0.25); } ctx.closePath();
    }
  }

  // ---------- floor: one offscreen sheet per room ----------
  const L = { floorKey: null, floorCv: null, trail: [], blots: [], arcs: [], jams: [], rings: [], last: -1, down: null, wake: 0 };
  function paintFloor(g, sim, st) {
    const rnd2 = seeded(((sim.exp.ei + 1) * 977 + sim.exp.ri * 131) | 0), r = (a, b) => a + rnd2() * (b - a);
    // carbon grain: fine diagonal hatching
    g.strokeStyle = 'rgba(160,180,255,0.035)'; g.lineWidth = 1; g.beginPath();
    for (let k = -H; k < W; k += 7) { g.moveTo(k, 0); g.lineTo(k + H, H); }
    g.stroke();
    // blue transfer smudges: soft blots where the sheet was pressed
    for (let i = 0; i < 26; i++) {
      const x = r(0, W), y = r(0, H), rad = r(26, 80), gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(110,135,245,${r(0.07, 0.14)})`); gr.addColorStop(0.6, `rgba(90,110,230,${r(0.03, 0.06)})`); gr.addColorStop(1, 'rgba(80,100,220,0)');
      g.save(); g.translate(x, y); g.rotate(r(0, TAU)); g.scale(1, r(0.35, 0.8)); g.translate(-x, -y);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill(); g.restore();
    }
    // typed ghost lines: rows of short transferred strokes
    g.fillStyle = 'rgba(170,190,255,0.09)';
    for (let i = 0; i < 9; i++) {
      const x0 = r(60, W - 360), y0 = r(60, H - 80), rows = 2 + ((rnd2() * 4) | 0), sk = r(-0.04, 0.04);
      for (let k = 0; k < rows; k++) {
        let x = x0 + r(-4, 4);
        const end = x0 + r(140, 300);
        while (x < end) { const w = r(3, 9); g.fillRect(x, y0 + k * 11 + (x - x0) * sk, w, 2.2); x += w + (rnd2() < 0.18 ? r(6, 12) : r(1.5, 3)); }
      }
    }
    // duplicate stamps: faint double rings with bars, pressed through from the sheet above
    for (let i = 0; i < 4; i++) {
      const x = r(80, W - 80), y = r(80, H - 80), s = r(18, 28), a = r(-0.6, 0.6);
      g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = 'rgba(200,120,140,0.11)'; g.lineWidth = 2.5;
      g.beginPath(); g.arc(0, 0, s, 0, TAU); g.stroke(); g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, s - 5, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(200,120,140,0.1)'; for (let k = -1; k <= 1; k++) g.fillRect(-s * 0.5, k * 5 - 1.2, s, 2.4);
      g.restore();
    }
    // the punched voids (their rings are drawn live)
    for (const h of st ? st.holes : []) {
      g.fillStyle = 'rgba(6,8,24,0.45)'; g.beginPath(); g.ellipse(h.x + 2, h.y + 3, 17, 16, 0, 0, TAU); g.fill();
      g.fillStyle = '#05061a'; g.beginPath(); g.arc(h.x, h.y, 14.5, 0, TAU); g.fill();
      const gr = g.createRadialGradient(h.x - 3, h.y - 4, 2, h.x, h.y, 14.5);
      gr.addColorStop(0, 'rgba(70,80,170,0.35)'); gr.addColorStop(1, 'rgba(5,6,26,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(h.x, h.y, 14.5, 0, TAU); g.fill();
      // paper fibres torn around the punch
      g.strokeStyle = 'rgba(230,232,255,0.22)'; g.lineWidth = 1; g.beginPath();
      for (let k = 0; k < 14; k++) { const a = k * TAU / 14 + r(-0.1, 0.1), r0 = 14.5, r1 = r0 + r(1.5, 4); g.moveTo(h.x + Math.cos(a) * r0, h.y + Math.sin(a) * r0); g.lineTo(h.x + Math.cos(a) * r1, h.y + Math.sin(a) * r1); }
      g.stroke();
    }
    // keep the pits visible
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (sim.grid[cy][cx] === TT.PIT) g.clearRect(cx * CELL, cy * CELL, CELL, CELL);
  }
  function floorLayer(sim, st) {
    const k = sim.exp.ei + ':' + sim.exp.ri;
    if (L.floorKey === k) return L.floorCv;
    L.floorKey = k; L.floorCv = mkCanvas(W, H);
    if (L.floorCv) paintFloor(L.floorCv.getContext('2d'), sim, st);
    return L.floorCv;
  }

  // ---------- holes ----------
  function drawHole(ctx, sim, st, h, T) {
    const ch = st.lch[h.i] || h.ch, col = PAIR[ch] || '#fff', rgb = PAIR_RGB[ch] || '255,255,255', sw = st.swap && st.swap.idx.includes(h.i), linked = st.partner[h.i] >= 0;
    // the ink swirl inside the void, turning slowly
    ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(T * 0.03 + h.i);
    ctx.strokeStyle = `rgba(${rgb},0.38)`; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(0, 0, 4 + k * 3.2, k * 2.1, k * 2.1 + 2.2); ctx.stroke(); }
    ctx.restore();
    // reinforcement ring: a paper washer, shaded, in the link colour
    ctx.fillStyle = 'rgba(6,8,24,0.35)'; ctx.beginPath(); ctx.arc(h.x + 1.5, h.y + 2.5, 19.5, 0, TAU); ctx.arc(h.x + 1.5, h.y + 2.5, 14, 0, TAU, true); ctx.fill();
    let ringCol = col;
    if (sw && st.toSwap <= RY.Carbon.CP.warn && Math.floor(T / 6) % 2) {
      // about to trade partners: blink to the colour it will take
      const g = st.swap, k = g.idx.indexOf(h.i), next = st.mode === 0 ? [g.pairs[0], g.pairs[1], g.pairs[1], g.pairs[0]][k] : [g.pairs[0], g.pairs[1], g.pairs[0], g.pairs[1]][k];
      ringCol = PAIR[next];
    }
    ctx.fillStyle = ringCol; ctx.beginPath(); ctx.arc(h.x, h.y, 19, 0, TAU); ctx.arc(h.x, h.y, 14.5, 0, TAU, true); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(h.x, h.y, 19, Math.PI * 1.05, Math.PI * 1.7); ctx.arc(h.x, h.y, 16.5, Math.PI * 1.7, Math.PI * 1.05, true); ctx.fill();
    ctx.strokeStyle = 'rgba(10,12,40,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(h.x, h.y, 19, 0, TAU); ctx.stroke();
    // the pair's mark, printed on the ring's lower left and inside the void
    ctx.strokeStyle = 'rgba(10,12,40,0.75)'; ctx.lineWidth = 1.6; symbol(ctx, ch, h.x - 12, h.y + 12, 7); ctx.stroke();
    ctx.fillStyle = ringCol; ctx.strokeStyle = ringCol; ctx.lineWidth = 1.8; symbol(ctx, ch, h.x, h.y, 8);
    if (ch === 'f' || ch === 'g') ctx.stroke(); else { ctx.globalAlpha = linked ? 0.85 : 0.3; ctx.fill(); ctx.globalAlpha = 1; }
    // a turning pair: a quarter-turn arrow around the ring
    if (st.turn.includes(ch)) {
      ctx.strokeStyle = '#fbf6e6'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      const a0 = -Math.PI * 0.95 + Math.sin(T * 0.05) * 0.08, a1 = a0 + Math.PI / 2;
      ctx.beginPath(); ctx.arc(h.x, h.y, 24, a0, a1); ctx.stroke();
      const ex = h.x + Math.cos(a1) * 24, ey = h.y + Math.sin(a1) * 24, tx = -Math.sin(a1), ty = Math.cos(a1);
      ctx.fillStyle = '#fbf6e6'; ctx.beginPath();
      ctx.moveTo(ex + tx * 6, ey + ty * 6); ctx.lineTo(ex - tx * 1 + Math.cos(a1) * 5, ey - ty * 1 + Math.sin(a1) * 5); ctx.lineTo(ex - tx * 1 - Math.cos(a1) * 5, ey - ty * 1 - Math.sin(a1) * 5); ctx.closePath(); ctx.fill();
    }
    // a swapping pair: the countdown to its next partner, as a thin arc outside the ring
    if (sw) {
      const k = 1 - st.toSwap / st.swap.per;
      ctx.strokeStyle = 'rgba(10,12,40,0.5)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(h.x, h.y, 24, 0, TAU); ctx.stroke();
      ctx.strokeStyle = st.toSwap <= RY.Carbon.CP.warn ? K.redL : 'rgba(245,238,219,0.8)'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(h.x, h.y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
    }
  }

  // a dotted ink trace between two holes, bowed a little
  function pairTrace(ctx, a, b, col, alpha, T) {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1, bow = Math.min(60, l * 0.15);
    const cx = mx - dy / l * bow, cy = my + dx / l * bow, n = Math.max(8, Math.floor(l / 14));
    ctx.fillStyle = col;
    for (let i = 1; i < n; i++) {
      const k = i / n, u = 1 - k, x = u * u * a.x + 2 * u * k * cx + k * k * b.x, y = u * u * a.y + 2 * u * k * cy + k * k * b.y;
      ctx.globalAlpha = alpha * (0.5 + 0.5 * Math.sin(T * 0.15 - i * 0.7));
      ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // ---------- the Twin ----------
  function twinTank(sim) { for (const t of sim.tanks) if (t.alive && t.type === 'carbontwin') return t; return null; }
  function drawTwin(ctx, x, y, hull, turret, o) {
    const r = 22, Lg = r * 1.9, T = time(), a = o.alpha == null ? 1 : o.alpha;
    ctx.save(); ctx.globalAlpha = a;
    // a soft shadow, then the cut-paper edge: the whole silhouette in pale card, so the ink body reads on the ink floor
    ctx.fillStyle = 'rgba(4,6,20,0.45)'; ctx.beginPath(); ctx.ellipse(x + 5, y + 8, r * 1.45, r * 1.15, hull, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.rotate(hull);
    ctx.fillStyle = o.glow ? '#fff4e6' : '#dfe3ff'; rr(ctx, -Lg / 2 - 3, -r * 1.08 - 3, Lg + 6, r * 2.16 + 6, 10); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(turret);
    ctx.fillStyle = o.glow ? '#fff4e6' : '#dfe3ff'; rr(ctx, 0, -7.5, r * 1.5 - (o.recoil || 0) * 6 + 3, 15, 4); ctx.fill();
    ctx.restore();
    // misregistered carbon: the same body printed again, offset and pale
    ctx.save(); ctx.translate(x + 5, y + 4); ctx.rotate(hull);
    ctx.fillStyle = 'rgba(127,147,255,0.4)'; rr(ctx, -Lg / 2, -r * 1.02, Lg, r * 2.04, 7); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.translate(x, y); ctx.rotate(hull);
    // treads
    const tw = r * 0.55;
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#0d0f2c'; rr(ctx, -Lg / 2, s * r * 0.8 - tw / 2, Lg, tw, tw * 0.45); ctx.fill();
      ctx.fillStyle = '#2a2f66'; const off = (o.tread || 0) % 7;
      for (let k = -Lg / 2 + 3 + off; k < Lg / 2 - 3; k += 7) ctx.fillRect(k, s * r * 0.8 - tw / 2 + 2, 2.4, tw - 4);
    }
    // hull: two layered sheets, the upper one inked
    ctx.fillStyle = K.ink; rr(ctx, -Lg * 0.44, -r * 0.68, Lg * 0.88, r * 1.36, r * 0.36); ctx.fill();
    ctx.fillStyle = o.glow ? '#3a419a' : K.indigo; rr(ctx, -Lg * 0.42, -r * 0.64, Lg * 0.84, r * 1.22, r * 0.34); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.beginPath(); ctx.moveTo(-Lg * 0.42, -r * 0.64); ctx.lineTo(Lg * 0.42, -r * 0.64); ctx.lineTo(-Lg * 0.42, r * 0.5); ctx.closePath(); ctx.fill();
    // the copied stripe of your own tank, slightly smeared
    ctx.fillStyle = K.pale; rr(ctx, -Lg * 0.4, -r * 0.12, Lg * 0.8, r * 0.24, 2); ctx.fill();
    ctx.fillStyle = 'rgba(201,211,255,0.35)'; rr(ctx, -Lg * 0.36, -r * 0.05, Lg * 0.8, r * 0.24, 2); ctx.fill();
    // smudge streaks
    ctx.strokeStyle = 'rgba(127,147,255,0.35)'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
    ctx.moveTo(-Lg * 0.3, -r * 0.42); ctx.lineTo(-Lg * 0.05, -r * 0.38); ctx.moveTo(Lg * 0.05, r * 0.4); ctx.lineTo(Lg * 0.32, r * 0.36); ctx.stroke();
    // the stamp mark (only the real one carries it)
    if (o.stamp) {
      ctx.save(); ctx.translate(-Lg * 0.22, r * 0.32); ctx.rotate(-0.35);
      ctx.strokeStyle = K.red; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 4.8, 0, TAU); ctx.stroke();
      ctx.fillStyle = K.red; ctx.fillRect(-4, -1, 8, 2); ctx.fillRect(-3, -3.4, 6, 1.2); ctx.fillRect(-3, 2.2, 6, 1.2);
      ctx.restore();
    }
    ctx.strokeStyle = o.glow ? K.cream : '#0a0c26'; ctx.lineWidth = o.glow ? 2 : 1.5; rr(ctx, -Lg * 0.42, -r * 0.64, Lg * 0.84, r * 1.28, r * 0.36); ctx.stroke();
    ctx.restore();
    // turret
    ctx.save(); ctx.translate(x, y); ctx.rotate(turret);
    const rc = (o.recoil || 0) * 6, bl = r * 1.5;
    ctx.fillStyle = K.ink; rr(ctx, 0, -4.5, bl - rc, 9, 2); ctx.fill();
    ctx.fillStyle = '#060718'; ctx.fillRect(bl - rc - 3, -5.5, 4, 11);
    ctx.fillStyle = 'rgba(127,147,255,0.4)'; ctx.fillRect(4, -3, bl - rc - 8, 1.6);
    const tr = r * 0.55;
    ctx.fillStyle = K.indigo; ctx.beginPath(); ctx.arc(0, 0, tr, 0, TAU); ctx.fill(); ctx.strokeStyle = '#0a0c26'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.arc(-tr * 0.25, -tr * 0.25, tr * 0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = K.pale; ctx.beginPath(); ctx.arc(0, 0, tr * 0.28, 0, TAU); ctx.fill();
    if (o.glint > 0) {
      const k = o.glint, gx = bl + 2;
      ctx.fillStyle = `rgba(255,236,200,${0.5 + 0.5 * Math.sin(T * 0.6)})`; ctx.beginPath(); ctx.arc(gx, 0, 3 + 5 * k, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,210,0.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(gx - 9 * k, 0); ctx.lineTo(gx + 9 * k, 0); ctx.moveTo(gx, -9 * k); ctx.lineTo(gx, 9 * k); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }
  // smudged duplicate outlines left behind it
  function drawTrail(ctx, pts, faint) {
    ctx.save(); ctx.lineJoin = 'round';
    for (let k = 0; k < pts.length; k++) {
      const q = pts[k], a = (faint ? 0.2 : 0.42) * (1 - k / (pts.length + 1));
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.h);
      ctx.fillStyle = `rgba(60,70,150,${a * 0.7})`; rr(ctx, -21, -24, 42, 48, 9); ctx.fill();
      ctx.strokeStyle = `rgba(170,185,255,${a})`; ctx.lineWidth = 2.5; ctx.setLineDash([7, 4]); rr(ctx, -22, -25, 44, 50, 10); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(201,211,255,${a * 0.6})`; ctx.fillRect(-18, -2.5, 36, 5);
      ctx.restore();
    }
    ctx.restore();
  }
  function ring(ctx, x, y, rad, col, w, dash) {
    ctx.strokeStyle = col; ctx.lineWidth = w; if (dash) ctx.setLineDash(dash);
    ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.stroke(); if (dash) ctx.setLineDash([]);
  }
  // a rubber stamp's face: double ring and bars, turning as it closes
  function stampRing(ctx, x, y, rad, a, alpha) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.globalAlpha = alpha;
    ring(ctx, 0, 0, rad, K.red, 3.5, [10, 6]);
    ring(ctx, 0, 0, rad - 6, K.redL, 1.5);
    ctx.fillStyle = K.red; for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.fillRect(rad - 4, -2, 8, 4); }
    ctx.restore();
  }
  // the defeat: an ink blot that spreads and soaks in
  function drawBlot(ctx, q) {
    const k = Math.min(1, q.t / 70), e = 1 - Math.pow(1 - k, 3), fade = q.t < 140 ? 1 : Math.max(0, 1 - (q.t - 140) / 120), rad = 26 + q.r * e;
    ctx.save(); ctx.globalAlpha = 0.85 * fade; ctx.fillStyle = K.ink; ctx.beginPath();
    for (let i = 0; i <= 28; i++) { const a = i * TAU / 28, w = 1 + 0.18 * Math.sin(a * 3 + q.s) + 0.1 * Math.sin(a * 7 + q.s * 2); ctx.lineTo(q.x + Math.cos(a) * rad * w, q.y + Math.sin(a) * rad * w * 0.9); }
    ctx.fill();
    ctx.fillStyle = 'rgba(80,96,210,0.35)'; ctx.beginPath(); ctx.arc(q.x - rad * 0.2, q.y - rad * 0.25, rad * 0.45, 0, TAU); ctx.fill();
    for (const d of q.drops) { const dk = Math.min(1, q.t / d.t); ctx.fillStyle = K.ink; ctx.beginPath(); ctx.arc(q.x + Math.cos(d.a) * d.d * dk * (0.4 + 0.6 * e), q.y + Math.sin(d.a) * d.d * dk * (0.4 + 0.6 * e), d.r, 0, TAU); ctx.fill(); }
    ctx.restore();
  }

  RY.ExpMods.render('carbon', {
    consume(e, sim) {
      const st = sim.exp && sim.exp.carbon, col = (i) => (st && st.lch[i] ? PAIR[st.lch[i]] : '#c9d3ff');
      switch (e.type) {
        case 'expCarbonShell': FX().dots(e.x, e.y, 3, col(e.i), 1.6, 10); FX().dots(e.x2, e.y2, 4, col(e.j), 2.2, 12); break;
        case 'expCarbonWarp':
          FX().dots(e.x, e.y, 10, col(e.i), 2.6, 18); FX().shock(e.x2, e.y2, 40, PAIR_RGB[st ? st.lch[e.j] : 'h'] || '201,211,255', 16); FX().dots(e.x2, e.y2, 10, col(e.j), 3, 18);
          L.arcs.push({ a: { x: e.x, y: e.y }, b: { x: e.x2, y: e.y2 }, col: col(e.j), t: 0 }); FX().shake(2); break;
        case 'expCarbonJam': L.jams.push({ x: e.x, y: e.y, t: 0 }); break;
        case 'expCarbonSwap': case 'expCarbonLink':
          if (st) for (const h of st.holes) { L.rings.push({ x: h.x, y: h.y, t: 0, col: PAIR[st.lch[h.i]] }); FX().dots(h.x, h.y, 5, PAIR[st.lch[h.i]], 2, 14); }
          break;
        case 'expCarbonWarn': if (st) for (const i of e.idx) FX().dots(st.holes[i].x, st.holes[i].y, 4, '#f07a62', 1.6, 14); break;
        case 'expCarbonCopy': FX().flash(e.x + Math.cos(e.ang) * 36, e.y + Math.sin(e.ang) * 36, e.ghost ? 10 : 14); FX().dots(e.x + Math.cos(e.ang) * 34, e.y + Math.sin(e.ang) * 34, 4, '#7f93ff', 2, 10); break;
        case 'expCarbonGlint': if (e.ret) FX().dots(e.x, e.y, 6, '#f07a62', 2.4, 12); break;
        case 'expCarbonFan': FX().flash(e.x + Math.cos(e.ang) * 36, e.y + Math.sin(e.ang) * 36, 18); FX().shake(3); break;
        case 'expCarbonBlank': inkBurst(e.x, e.y, 5, 0.5); FX().dots(e.x, e.y, 6, '#7f93ff', 2, 12); break;
        case 'expCarbonDeflect': FX().dots(e.x, e.y, 8, '#c9d3ff', 3, 12); FX().shock(e.x, e.y, 34, '201,211,255', 10); break;
        case 'expCarbonTradeWarn': break;
        case 'expCarbonTrade': inkBurst(e.x, e.y, 6, 0.7); inkBurst(e.gx, e.gy, 6, 0.7); L.arcs.push({ a: { x: e.gx, y: e.gy }, b: { x: e.x, y: e.y }, col: '#7f93ff', t: 0 }); FX().shake(4); break;
        case 'expCarbonSplit': inkBurst(e.x, e.y, 10, 1); inkBurst(e.gx, e.gy, 10, 1); FX().shock(W / 2, H / 2, 260, '127,147,255', 26); FX().shake(8); break;
        case 'expCarbonSmear': inkBurst(e.x, e.y, 16, 1.4); FX().chunks(e.x, e.y, 10, 5, ['#f5eedb', '#c9d3ff', '#2c3170']); break;
        case 'expCarbonRing': break;
        case 'expCarbonTranspose':
          inkBurst(e.x, e.y, 8, 1); inkBurst(e.px, e.py, 8, 1); FX().shock(e.x, e.y, 70, '216,70,58', 18); FX().shock(e.px, e.py, 70, '216,70,58', 18);
          L.arcs.push({ a: { x: e.x, y: e.y }, b: { x: e.px, y: e.py }, col: K.redL, t: 0 }); FX().shake(9); R().fx.flash = Math.max(R().fx.flash, 0.18); break;
        case 'expCarbonStampHit': FX().shock(e.x, e.y, 60, '216,70,58', 16); FX().shake(6); break;
        case 'expCarbonSeal': FX().dots(e.x, e.y, 10, '#c9d3ff', 2.4, 14); break;
        case 'expCarbonDown':
          L.blots.push({ x: e.x, y: e.y, t: 0, r: 150, s: Math.random() * 9, drops: Array.from({ length: 14 }, () => ({ a: Math.random() * TAU, d: rnd(60, 210), r: rnd(3, 9), t: rnd(30, 80) })) });
          inkBurst(e.x, e.y, 24, 2.2); FX().chunks(e.x, e.y, 18, 6, ['#f5eedb', '#c9d3ff', '#2c3170', '#141742']); FX().shake(16); R().fx.flash = Math.max(R().fx.flash, 0.35); break;
        case 'expBossBreak': inkBurst(e.x, e.y, 20, 1.8); L.blots.push({ x: e.x, y: e.y, t: 0, r: 46, s: Math.random() * 9, drops: [] }); break;
        case 'expBossPhase': FX().shock(e.x, e.y, 120, '127,147,255', 20); break;
        default: break;
      }
    },
    update(sim, st) {
      const T = sim.exp.clock;
      if (T === L.last) return;
      L.last = T;
      for (const q of L.arcs) q.t++;
      for (const q of L.jams) q.t++;
      for (const q of L.rings) q.t++;
      for (const q of L.blots) q.t++;
      L.arcs = L.arcs.filter((q) => q.t < 30); L.jams = L.jams.filter((q) => q.t < 36); L.rings = L.rings.filter((q) => q.t < 24); L.blots = L.blots.filter((q) => q.t < 260);
      for (const q of L.ink) { q.x += q.vx; q.y += q.vy; q.vx *= 0.9; q.vy *= 0.9; q.t++; }
      L.ink = L.ink.filter((q) => q.t < q.life);
      if (st && T % 24 === 0) for (const h of st.holes) if (Math.random() < 0.5) FX().dots(h.x + rnd(-8, 8), h.y + rnd(-8, 8), 1, PAIR[st.lch[h.i]] || '#fff', 0.5, 18);
    },
    drawFloor(ctx, sim, st) {
      const cv = floorLayer(sim, st);
      if (cv) ctx.drawImage(cv, 0, 0);
      else for (const h of st.holes) { ctx.fillStyle = '#05061a'; ctx.beginPath(); ctx.arc(h.x, h.y, 14.5, 0, TAU); ctx.fill(); }
      const T = time();
      for (const h of st.holes) drawHole(ctx, sim, st, h, T);
      // ink blots under everything that moves
      for (const q of L.blots) drawBlot(ctx, q);
      for (const q of L.ink) { ctx.fillStyle = `rgba(20,23,66,${0.7 * (1 - q.t / q.life)})`; ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r, q.r * 0.8, q.a, 0, TAU); ctx.fill(); }
    },
    // form paper: ruled lines and a red margin on every wall top, binder punches along the runs
    drawWalls(ctx, sim) {
      const g = sim.grid, isW = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g[y][x] === TT.WALL;
      ctx.strokeStyle = K.rule; ctx.lineWidth = 1; ctx.beginPath();
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (!isW(x, y)) continue;
        const px = x * CELL, py = y * CELL - 2, x0 = px + (isW(x - 1, y) ? 0 : 3), x1 = px + CELL - (isW(x + 1, y) ? 0 : 3);
        for (const k of [8, 17, 26]) { ctx.moveTo(x0, py + k + 0.5); ctx.lineTo(x1, py + k + 0.5); }
      }
      ctx.stroke();
      ctx.strokeStyle = K.margin; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (!isW(x, y) || isW(x - 1, y)) continue;
        const px = x * CELL + 9, py = y * CELL - 2;
        ctx.moveTo(px + 0.5, py + (isW(x, y - 1) ? -3 : 1)); ctx.lineTo(px + 0.5, py + CELL - (isW(x, y + 1) ? -3 : 6));
      }
      ctx.stroke();
      ctx.fillStyle = 'rgba(20,23,66,0.55)'; ctx.beginPath();
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        if (!isW(x, y) || (x * 3 + y * 5) % 4) continue;
        const px = x * CELL + 4.5, py = y * CELL + 11;
        ctx.moveTo(px + 2.2, py); ctx.arc(px, py, 2.2, 0, TAU);
      }
      ctx.fill();
    },
    drawAbove(ctx, sim, st) {
      const T = time();
      // a body that travelled: the dotted path it took, fading
      for (const q of L.arcs) pairTrace(ctx, q.a, q.b, q.col, 0.9 * (1 - q.t / 30), T);
      for (const q of L.rings) { const k = q.t / 24; ctx.strokeStyle = q.col; ctx.globalAlpha = 1 - k; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(q.x, q.y, 19 + 16 * k, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
      // a blocked exit: the hole flashes a cross
      for (const q of L.jams) {
        const a = 1 - q.t / 36; ctx.strokeStyle = `rgba(240,122,98,${a})`; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(q.x - 9, q.y - 9); ctx.lineTo(q.x + 9, q.y + 9); ctx.moveTo(q.x + 9, q.y - 9); ctx.lineTo(q.x - 9, q.y + 9); ctx.stroke();
      }
      // the Twin's copies: ink shells with a smeared tail
      for (const s of sim.shells) {
        if (!s.alive || !s.carbon) continue;
        const sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp;
        ctx.strokeStyle = s.carbon === 'blank' ? 'rgba(127,147,255,0.35)' : 'rgba(127,147,255,0.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * 14, s.y - uy * 14); ctx.stroke();
        ctx.fillStyle = s.carbon === 'fan' || s.carbon === 'stamp' ? K.red : K.indigo; ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU); ctx.fill();
        ctx.strokeStyle = K.pale; ctx.lineWidth = 1.2; ctx.stroke();
      }
      // aiming: the pair you aim near shows its link, and the shot's line continues out of the partner
      const p = sim.player;
      if (!p || !p.alive || !st.holes.length) return;
      const tank = !p.form || p.form === 'tank';
      const ang = p.turret, ux = Math.cos(ang), uy = Math.sin(ang), x0 = p.x + ux * (p.r + 8), y0 = p.y + uy * (p.r + 8);
      const tr = CB().trace(sim, st, x0, y0, ang, 0, { max: 1000 });
      const near = new Set();
      for (const h of st.holes) {
        const vx = h.x - p.x, vy = h.y - p.y, along = vx * ux + vy * uy, perp = Math.abs(vx * uy - vy * ux);
        if (along > 0 && along < 720 && perp < 46) near.add(h.i);
      }
      const seg = tr.segs[0];
      for (const i of near) {
        const j = st.partner[i];
        if (j < 0) continue;
        const h = st.holes[i];
        // only when the straight line reaches the hole before a wall
        if (seg && Math.hypot(h.x - x0, h.y - y0) > Math.hypot(seg[2] - x0, seg[3] - y0) + 20) continue;
        pairTrace(ctx, h, st.holes[j], PAIR[st.lch[i]], 0.45, T);
      }
      if (tank && tr.warps > 0) {
        const hi = st.holes.findIndex((h) => Math.hypot(h.x - tr.segs[0][2], h.y - tr.segs[0][3]) < 1);
        ctx.fillStyle = hi >= 0 ? PAIR[st.lch[hi]] : '#fbf6e6';
        for (let si = 1; si < tr.segs.length; si++) {
          const [ax, ay, bx, by] = tr.segs[si], l = Math.hypot(bx - ax, by - ay);
          for (let d = 22; d < Math.min(l, 260); d += 11) { ctx.globalAlpha = 0.55 * (1 - d / 280); ctx.beginPath(); ctx.arc(ax + (bx - ax) * d / l, ay + (by - ay) * d / l, 1.8, 0, TAU); ctx.fill(); }
        }
        ctx.globalAlpha = 1;
      }
    },
    drawHud(ctx, sim, st) {
      if (!st.swap) return;
      const g = st.swap, x = 218, y = C.HUD - 24, k = 1 - st.toSwap / g.per, warn = st.toSwap <= RY.Carbon.CP.warn;
      ctx.fillStyle = 'rgba(20,23,66,0.75)'; rr(ctx, x - 6, y - 14, 156, 28, 6); ctx.fill();
      ctx.strokeStyle = warn ? K.redL : 'rgba(201,211,255,0.4)'; ctx.lineWidth = 1.5; rr(ctx, x - 6, y - 14, 156, 28, 6); ctx.stroke();
      // the two holes of each letter now, and the countdown to the cross-over
      const pairs = st.mode === 0 ? [[g.pairs[0], g.pairs[0]], [g.pairs[1], g.pairs[1]]] : [[g.pairs[0], g.pairs[1]], [g.pairs[1], g.pairs[0]]];
      pairs.forEach(([a, b], i) => {
        const cx = x + 14 + i * 52;
        ctx.strokeStyle = PAIR[a]; ctx.lineWidth = 2; symbol(ctx, a, cx, y, 10); ctx.stroke();
        ctx.fillStyle = 'rgba(201,211,255,0.6)'; ctx.fillRect(cx + 9, y - 1, 10, 2);
        ctx.strokeStyle = PAIR[a]; symbol(ctx, b, cx + 28, y, 10); ctx.stroke();
      });
      ctx.strokeStyle = 'rgba(201,211,255,0.25)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 132, y, 8, 0, TAU); ctx.stroke();
      ctx.strokeStyle = warn ? K.redL : K.pale; ctx.beginPath(); ctx.arc(x + 132, y, 8, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
    },
    reset() { L.trail = []; L.blots = []; L.arcs = []; L.jams = []; L.rings = []; L.ink = []; L.floorKey = null; L.down = null; },

    // ---------- the boss ----------
    bossUpdate(sim, b) {
      const t = twinTank(sim);
      if (t && sim.exp.clock % 4 === 0 && sim.exp.clock !== L.trailAt) {
        L.trailAt = sim.exp.clock;
        L.trail.unshift({ x: t.x, y: t.y, h: t.hull });
        if (L.trail.length > 4) L.trail.length = 4;
        if (b.sub === 'duo') { (L.gtrail ||= []).unshift({ x: b.gx, y: b.gy, h: b.gh }); if (L.gtrail.length > 3) L.gtrail.length = 3; }
      }
      if (b.trans > 0 && t && sim.exp.clock % 3 === 0) inkBurst(t.x + rnd(-14, 14), t.y + rnd(-14, 14), 1, 0.6);
    },
    drawBoss(ctx, sim, b) {
      const t = twinTank(sim);
      if (!t || b.state === 'dead') return;
      // trailing duplicates, drawn under the tanks (spread wide while it smears)
      const pts = L.trail.slice(1).filter((q) => Math.hypot(q.x - t.x, q.y - t.y) > 4);
      if (pts.length) drawTrail(ctx, pts, false);
      if (b.sub === 'duo' && L.gtrail) drawTrail(ctx, L.gtrail.slice(1), true);
    },
    drawBossAbove(ctx, sim, b) {
      const T = time(), t = twinTank(sim), ps = sim.players || [sim.player], p = ps[b.mark] || sim.player;
      if (b.state === 'dead' || !t) return;
      // the mark: a thin ink thread from the Twin to the player it copies
      if (p && p.alive && b.state === 'fight' && (b.sub === 'copy' || b.sub === 'trans') && ps.length > 1) {
        ctx.strokeStyle = 'rgba(127,147,255,0.25)'; ctx.setLineDash([2, 8]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.setLineDash([]);
        ring(ctx, p.x, p.y, p.r + 9, 'rgba(127,147,255,0.45)', 1.5, [3, 4]);
      }
      // the faint blank (barrier 2): flickering, no stamp
      if (b.sub === 'duo' || (b.sub === 'merge' && b.trans > 0)) {
        const fl = 0.32 + 0.16 * Math.sin(T * 0.21) + (Math.sin(T * 1.7) > 0.85 ? -0.18 : 0), mk = b.sub === 'merge' ? Math.min(1, b.trans / 60) : 1;
        drawTwin(ctx, b.gx, b.gy, b.gh, b.gt, { alpha: Math.max(0.08, fl) * mk, glint: b.gg > 0 ? 1 - b.gg / 24 : 0 });
        ctx.save(); ctx.globalAlpha = 0.5 * mk; ring(ctx, b.gx, b.gy, 27, 'rgba(201,211,255,0.6)', 1.2, [4, 5]); ctx.restore();
      }
      // the real Twin, drawn over the engine's tank
      let alpha = 1;
      if (b.state === 'dormant') alpha = 0.55;
      if (b.state === 'wake') alpha = 0.55 + 0.45 * Math.min(1, (b.wakeT || 0) / 60);
      const glow = b.sub === 'trans' && b.win > 0;
      if (b.trans > 0) {
        // smearing: stretched copies along its drift
        for (let k = 3; k >= 1; k--) drawTwin(ctx, t.x - k * 5 * Math.sin(T * 0.3 + k), t.y + k * 3, t.hull, t.turret, { alpha: 0.12 * k });
      }
      drawTwin(ctx, t.x, t.y, t.hull, t.turret, { alpha, stamp: true, glow, recoil: t.recoil, tread: t.tread, glint: b.glint > 0 ? 1 - b.glint / 30 : b.ret > 0 ? 1 - b.ret / 24 : 0 });
      if (b.hitT > 0) { ctx.fillStyle = `rgba(255,250,235,${b.hitT / 20})`; ctx.beginPath(); ctx.arc(t.x, t.y, 24, 0, TAU); ctx.fill(); }
      if (b.state === 'wake' || b.state === 'dormant') {
        // printing in: a copier's light bar sweeping across it
        const k = b.state === 'wake' ? (b.wakeT || 0) / 60 : 0, y = t.y - 30 + 60 * ((T % 60) / 60);
        ctx.fillStyle = `rgba(200,220,255,${0.35 * (1 - k)})`; ctx.fillRect(t.x - 34, y - 2, 68, 4);
      }
      // barrier 2: the trade telegraph, a shimmering thread between the two
      if (b.sub === 'duo' && b.state === 'fight' && !(b.trans > 0) && b.tradeT <= 50) pairTrace(ctx, t, { x: b.gx, y: b.gy }, '#c9d3ff', 0.9, T);
      // barrier 3: the stamp closing on both tanks, then the open window
      if (b.sub === 'trans' && b.state === 'fight') {
        if (b.tel > 0) {
          const k = b.tel / 80, rad = 26 + 90 * k, al = 0.5 + 0.5 * (1 - k);
          stampRing(ctx, t.x, t.y, rad, T * 0.05, al);
          if (p && p.alive) { stampRing(ctx, p.x, p.y, rad * 0.8, -T * 0.05, al); pairTrace(ctx, t, p, K.redL, 0.7, T); }
        } else if (b.win > 0) {
          const k = b.win / 180;
          stampRing(ctx, t.x, t.y, 32 + 2 * Math.sin(T * 0.3), 0.3, 0.9);
          ctx.strokeStyle = K.cream; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(t.x, t.y, 40, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
        } else {
          // sealed: a pale carbon film over it
          ring(ctx, t.x, t.y, 29, 'rgba(201,211,255,0.45)', 2, [6, 4]);
        }
      }
      if (b.stun > 0) ring(ctx, t.x, t.y, 30 + Math.sin(T * 0.4) * 3, 'rgba(255,236,200,0.6)', 2, [3, 6]);
    }
  });

  // ink: indigo blots that soak outward and fade (a few at a time)
  L.ink = [];
  function inkBurst(x, y, n, sp) {
    for (let i = 0; i < n && L.ink.length < 120; i++) { const a = Math.random() * TAU, v = rnd(0.5, 2.2) * sp; L.ink.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rnd(3, 9), a: Math.random() * TAU, t: 0, life: rnd(50, 110) }); }
  }
})();
