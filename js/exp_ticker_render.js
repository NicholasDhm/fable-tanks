(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render, TK = () => RY.Ticker;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (k) => k * k * (3 - 2 * k);
  const wrapPos = (a) => ((a % TAU) + TAU) % TAU;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const time = () => R().fx.time || 0;

  // Ticker Yard: a clockmaker's counting yard. Ledger-green floor ruled like an account book, ivory dials inlaid under every hand,
  // brass gears turning in cut-outs of the walnut walls, ticker tape hanging from the top wall, and the Regulator's case on the right.
  const P = {
    ink: '#1c1712', walnut: '#5b331f', walnutD: '#3b2013', walnutL: '#80502f', walnutHi: '#9a6a44',
    brass: '#d1a24a', brassD: '#8a6220', brassL: '#f2d385', ivory: '#efe5cb', ivoryD: '#d5c6a0', ivoryL: '#fbf5e4',
    steel: '#243256', steelD: '#141c33', steelL: '#8aa0d2', red: '#c8402c', rule: 'rgba(196,74,58,0.42)', teal: 'rgba(120,190,170,0.22)'
  };
  const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  const WOOD = ['#5b331f', '#80502f', '#3b2013', '#d1a24a', '#efe5cb'];
  const GLASS = ['#d8eef0', '#b9d6dc', '#efe5cb', '#d1a24a'];
  const TAPE = ['#efe5cb', '#fbf5e4', '#d5c6a0', '#c8402c'];

  // ---------- offscreen stamps (static art drawn once) ----------
  const stamps = {};
  function stamp(ctx, key, x, y, w, h, fn) {
    let c = stamps[key];
    if (c === undefined) {
      c = null;
      if (typeof document !== 'undefined' && document.createElement) {
        const cv = document.createElement('canvas'), g = cv && cv.getContext && cv.getContext('2d');
        if (g && typeof g.fillRect === 'function') { cv.width = w; cv.height = h; g.translate(-x, -y); fn(g); c = cv; }
      }
      stamps[key] = c;
    }
    if (c) ctx.drawImage(c, x, y); else fn(ctx);
  }
  function gearPath(c, r, teeth, inner) {
    c.beginPath();
    const n = teeth * 4;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU, q = i % 4, rr = q === 1 || q === 2 ? r : r * 0.8;
      if (i) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    c.closePath();
    if (inner) { c.moveTo(inner, 0); c.arc(0, 0, inner, 0, TAU, true); }
  }
  // a brass gear with spokes, centred on the origin
  function gearArt(c, r, teeth, col, dark, light) {
    c.fillStyle = 'rgba(10,6,3,0.4)'; c.save(); c.translate(2, 3); gearPath(c, r, teeth); c.fill(); c.restore();
    c.fillStyle = col; gearPath(c, r, teeth, r * 0.62); c.fill('evenodd');
    c.strokeStyle = dark; c.lineWidth = 1.1; gearPath(c, r, teeth, r * 0.62); c.stroke();
    c.fillStyle = col; c.beginPath(); c.arc(0, 0, r * 0.66, 0, TAU); c.arc(0, 0, r * 0.5, 0, TAU, true); c.fill('evenodd');
    c.lineWidth = r * 0.14; c.strokeStyle = col; c.beginPath();
    for (let k = 0; k < 4; k++) { const a = k * TAU / 4 + 0.3; c.moveTo(Math.cos(a) * r * 0.16, Math.sin(a) * r * 0.16); c.lineTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58); }
    c.stroke();
    c.fillStyle = light; c.beginPath(); c.arc(0, 0, r * 0.2, 0, TAU); c.fill();
    c.fillStyle = dark; c.beginPath(); c.arc(0, 0, r * 0.08, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(255,240,200,0.45)'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r * 0.74, -2.4, -1.1); c.stroke();
  }
  const gearSprites = {};
  function drawGear(ctx, x, y, r, teeth, rot, tone) {
    const k = r + ':' + teeth + ':' + (tone || 0);
    let s = gearSprites[k];
    if (s === undefined) {
      s = null;
      if (typeof document !== 'undefined' && document.createElement) {
        const cv = document.createElement('canvas'), g = cv && cv.getContext && cv.getContext('2d');
        if (g && typeof g.fillRect === 'function') { const d = Math.ceil(r * 2 + 8); cv.width = cv.height = d; g.translate(d / 2, d / 2); gearArt(g, r, teeth, tone ? P.brassL : P.brass, P.brassD, P.ivoryL); s = cv; }
      }
      gearSprites[k] = s;
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    if (s) ctx.drawImage(s, -s.width / 2, -s.height / 2); else gearArt(ctx, r, teeth, tone ? P.brassL : P.brass, P.brassD, P.ivoryL);
    ctx.restore();
  }

  // ---------- the ledger floor ----------
  function ledger(c, sim) {
    // margin and column rules of an account book
    c.lineWidth = 1;
    for (const x of [3 * CELL + 6, 3 * CELL + 10]) { c.strokeStyle = P.rule; c.beginPath(); c.moveTo(x, CELL); c.lineTo(x, H - CELL); c.stroke(); }
    for (const x of [17 * CELL, 17 * CELL + 4, 21 * CELL]) { c.strokeStyle = P.teal; c.beginPath(); c.moveTo(x, CELL); c.lineTo(x, H - CELL); c.stroke(); }
    for (const y of [2 * CELL + 4, 2 * CELL + 8]) { c.strokeStyle = P.rule; c.beginPath(); c.moveTo(CELL, y); c.lineTo(W - CELL, y); c.stroke(); }
    // faint ink tallies and totals in the columns
    let seed = (sim.exp.ri + 3) * 977;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    c.strokeStyle = 'rgba(230,240,220,0.09)'; c.lineWidth = 1.2; c.beginPath();
    for (let i = 0; i < 40; i++) {
      const x = CELL + 20 + r() * (W - 2 * CELL - 60), y = (Math.floor(r() * 26) + 3) * 20 - 5;
      if (sim.grid[Math.floor(y / CELL)] && sim.grid[Math.floor(y / CELL)][Math.floor(x / CELL)] !== 0) continue;
      const n = 2 + Math.floor(r() * 4);
      for (let k = 0; k < n; k++) { c.moveTo(x + k * 4, y - 4); c.lineTo(x + k * 4 + 1, y + 3); }
      if (n === 5) { c.moveTo(x - 2, y + 2); c.lineTo(x + 18, y - 3); }
      c.moveTo(x + 26, y); for (let k = 0; k < 4; k++) c.quadraticCurveTo(x + 29 + k * 6, y - 5 + (k % 2) * 8, x + 32 + k * 6, y);
    }
    c.stroke();
  }
  // an ivory dial inlaid in the floor under a hub
  function dial(c, x, y, r, big) {
    c.fillStyle = 'rgba(6,14,10,0.42)'; c.beginPath(); c.arc(x + 3, y + 5, r + 6, 0, TAU); c.fill();
    c.fillStyle = P.brassD; c.beginPath(); c.arc(x, y, r + 6, 0, TAU); c.fill();
    c.fillStyle = P.brass; c.beginPath(); c.arc(x, y, r + 4, 0, TAU); c.fill();
    c.fillStyle = P.ivory; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    // paper grain: a light and a shaded half, concentric chapter rings
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.beginPath(); c.arc(x, y, r, Math.PI * 0.9, Math.PI * 1.9); c.fill();
    c.fillStyle = 'rgba(120,90,40,0.08)'; c.beginPath(); c.arc(x, y, r, -0.1, Math.PI * 0.9); c.fill();
    c.strokeStyle = 'rgba(60,40,20,0.55)'; c.lineWidth = 1.2;
    for (const k of [0.96, 0.8, big ? 0.36 : 0.3]) { c.beginPath(); c.arc(x, y, r * k, 0, TAU); c.stroke(); }
    c.strokeStyle = 'rgba(60,40,20,0.35)'; c.lineWidth = 0.8;
    for (let k = 0.42; k < 0.78; k += 0.06) { c.beginPath(); c.arc(x, y, r * k, 0, TAU); c.stroke(); }
    // minute track and hour bars
    c.strokeStyle = P.ink; c.lineCap = 'butt';
    for (let i = 0; i < 60; i++) {
      const a = -Math.PI / 2 + i * TAU / 60, hr = i % 5 === 0;
      c.lineWidth = hr ? 3.4 : 1; c.beginPath();
      c.moveTo(x + Math.cos(a) * r * (hr ? 0.84 : 0.9), y + Math.sin(a) * r * (hr ? 0.84 : 0.9)); c.lineTo(x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96); c.stroke();
    }
    c.fillStyle = 'rgba(28,23,18,0.78)'; c.font = `bold ${big ? 15 : Math.max(9, Math.round(r / 13))}px Georgia, serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (!big) for (let i = 0; i < 12; i++) { const a = -Math.PI / 2 + i * TAU / 12; c.fillText(ROMAN[i], x + Math.cos(a) * r * 0.69, y + Math.sin(a) * r * 0.69); }
    c.textBaseline = 'alphabetic';
    // a rosette under the hub
    c.fillStyle = 'rgba(160,110,40,0.35)';
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; c.beginPath(); c.ellipse(x + Math.cos(a) * 17, y + Math.sin(a) * 17, 9, 4, a, 0, TAU); c.fill(); }
  }
  function tableWell(c, tb) {
    c.fillStyle = 'rgba(4,10,8,0.55)'; c.beginPath(); c.arc(tb.x, tb.y, tb.r + 5, 0, TAU); c.fill();
    c.strokeStyle = P.brassD; c.lineWidth = 3; c.beginPath(); c.arc(tb.x, tb.y, tb.r + 4, 0, TAU); c.stroke();
  }
  function floorArt(c, sim, st) {
    ledger(c, sim);
    const b = sim.exp.boss, seen = new Set();
    for (const h of st.hands) {
      if (h.boss) continue;
      const k = h.hx + ',' + h.hy;
      if (seen.has(k)) continue;
      seen.add(k); dial(c, h.hx, h.hy, h.len + 12, false);
    }
    if (b) { const T = TK(); dial(c, T.HUB.x, T.HUB.y, T.RG.nums + 22, true); bossDialArt(c); }
    for (const tb of st.tables) tableWell(c, tb);
  }
  // the Regulator's dial: numeral plates on the rim, from which it fires
  function bossDialArt(c) {
    const T = TK();
    for (let i = 0; i < 12; i++) {
      const q = T.numPos(i), a = T.numAng(i);
      c.save(); c.translate(q.x, q.y); c.rotate(a + Math.PI / 2);
      c.fillStyle = 'rgba(6,14,10,0.4)'; R().rr(c, -15, -10, 32, 24, 5); c.fill();
      c.fillStyle = P.brassD; R().rr(c, -16, -12, 32, 24, 5); c.fill();
      c.fillStyle = P.brass; R().rr(c, -14, -11, 28, 20, 4); c.fill();
      c.fillStyle = P.ink; c.font = 'bold 12px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(ROMAN[i], 0, -1); c.textBaseline = 'alphabetic';
      c.restore();
    }
  }

  // ---------- the hands ----------
  function handShape(c, len, w, big) {
    const L = len, s = L * 0.7;
    c.beginPath();
    c.moveTo(-14, -w * 0.7); c.lineTo(0, -w); c.lineTo(s, -w * 0.5); c.lineTo(s + 6, -w * 1.05); c.lineTo(L - 2, -1.2); c.lineTo(L + 4, 0); c.lineTo(L - 2, 1.2); c.lineTo(s + 6, w * 1.05); c.lineTo(s, w * 0.5); c.lineTo(0, w); c.lineTo(-14, w * 0.7); c.closePath();
  }
  function drawHand(ctx, h, a, o) {
    o = o || {};
    const big = h.boss, w = h.w, L = h.len, lift = h.lift || 0;
    ctx.save(); ctx.translate(h.hx, h.hy - lift * 12); ctx.rotate(a);
    if (o.ghost) {
      ctx.setLineDash([7, 6]); ctx.lineDashOffset = -time() * 0.6; ctx.strokeStyle = o.ghost; ctx.lineWidth = 2; handShape(ctx, L, w, big); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore(); return;
    }
    const body = big ? '#b48632' : P.steel, edge = big ? P.brassL : P.steelL, dark = big ? '#5c3f12' : P.steelD;
    // counterweight tail and body
    ctx.fillStyle = dark; handShape(ctx, L, w + 1.5, big); ctx.fill();
    ctx.fillStyle = body; handShape(ctx, L, w, big); ctx.fill();
    ctx.save(); handShape(ctx, L, w, big); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(-16, -w - 2, L + 24, w * 0.75);
    ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(-16, w * 0.35, L + 24, w);
    ctx.restore();
    ctx.strokeStyle = edge; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(2, -w * 0.62); ctx.lineTo(L * 0.7, -w * 0.32); ctx.stroke();
    // open filigree ring and a pierced lozenge at the tip
    const s = L * 0.7;
    ctx.strokeStyle = big ? P.brassL : P.brass; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(s * 0.55, 0, w * 0.95, 0, TAU); ctx.stroke();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(s * 0.55, 0, w * 0.45, 0, TAU); ctx.fill();
    ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(s + 10, 0); ctx.lineTo(s + 22, -w * 0.4); ctx.lineTo(s + 34, 0); ctx.lineTo(s + 22, w * 0.4); ctx.closePath(); ctx.fill();
    ctx.fillStyle = big ? P.brass : P.brass; ctx.beginPath(); ctx.arc(-12, 0, w * 0.85, 0, TAU); ctx.fill();
    ctx.strokeStyle = P.brassD; ctx.lineWidth = 1; ctx.stroke();
    if (o.hot) { ctx.fillStyle = `rgba(255,90,50,${o.hot})`; handShape(ctx, L, w, big); ctx.fill(); }
    ctx.restore();
  }
  function hubCap(ctx, x, y, big) {
    const r = big ? 15 : 12;
    ctx.fillStyle = 'rgba(10,6,3,0.4)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, r + 2, 0, TAU); ctx.fill();
    ctx.fillStyle = P.brassD; ctx.beginPath(); ctx.arc(x, y, r + 2, 0, TAU); ctx.fill();
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = P.brassL; ctx.beginPath(); ctx.arc(x - 2, y - 2, r * 0.55, 0, TAU); ctx.fill();
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, TAU); ctx.fill();
    ctx.strokeStyle = P.brassD; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - r * 0.35, y + r * 0.2); ctx.lineTo(x + r * 0.35, y - r * 0.2); ctx.stroke();
  }
  function hubPost(ctx, x, y) {
    // the hub cell: a walnut post with a brass collar
    ctx.fillStyle = P.walnutD; R().rr(ctx, x - 20, y - 18, 40, 38, 6); ctx.fill();
    ctx.fillStyle = P.walnut; R().rr(ctx, x - 19, y - 24, 38, 36, 6); ctx.fill();
    ctx.strokeStyle = P.brass; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y - 6, 15, 0, TAU); ctx.stroke();
  }

  // ---------- per-room cached lists ----------
  let roomKey = null, cutouts = [], streamers = [];
  function refresh(sim, st) {
    const k = sim.exp.def.id + ':' + sim.exp.ri + ':' + (sim.exp.boss ? 'b' : '');
    if (k === roomKey) return;
    roomKey = k;
    cutouts = st.gears.map(([cx, cy], i) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL - 3, r: 13, t: 10 + (i % 3) * 2, dir: i % 2 ? -1 : 1 }));
    const g = sim.grid, cl = st.clock;
    for (let cx = 3; cx < COLS - 3; cx += 5) for (const cy of [0, ROWS - 1]) {
      if (sim.exp.boss && cx >= 19) continue;
      if (g[cy][cx] !== C.TILE.WALL || g[cy][cx - 1] !== C.TILE.WALL || g[cy][cx + 1] !== C.TILE.WALL || (cl && Math.abs(cl[0] - cx) < 2 && cl[1] === cy)) continue;
      cutouts.push({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL - 3, r: 12, t: 10, dir: cx % 2 ? 1 : -1, border: true });
    }
    streamers = [];
    for (let cx = 2; cx < COLS - 2; cx += 4) {
      if (g[0][cx] !== C.TILE.WALL || (cl && Math.abs(cl[0] - cx) < 2) || (sim.exp.boss && cx >= 19)) continue;
      streamers.push({ x: cx * CELL + 12 + (cx * 7) % 16, len: 50 + (cx * 13) % 46, ph: cx * 0.7, w: 6 });
    }
  }

  // ---------- telegraphs on the floor ----------
  function wedge(ctx, x, y, r, a0, a1, fill) {
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    if (hi - lo < 1e-3) return;
    ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, lo, hi); ctx.closePath(); ctx.fill();
  }
  function hatchCell(ctx, cx, cy, a) {
    const x = cx * CELL, y = cy * CELL;
    ctx.fillStyle = `rgba(210,50,36,${0.16 * a})`; ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
    ctx.save(); ctx.beginPath(); ctx.rect(x + 1, y + 1, CELL - 2, CELL - 2); ctx.clip();
    ctx.strokeStyle = `rgba(240,70,50,${0.55 * a})`; ctx.lineWidth = 2.2; ctx.beginPath();
    for (let k = -CELL; k < CELL; k += 9) { ctx.moveTo(x + k, y + CELL); ctx.lineTo(x + k + CELL, y); }
    ctx.stroke(); ctx.restore();
  }
  function telegraphs(ctx, sim, st) {
    const T = TK(), K = T.TK, t = time();
    const warn = st.on && st.t <= K.warn, wk = warn ? 1 - st.t / K.warn : 0;
    for (const h of st.hands) {
      if (!T.solidHand(h)) continue;
      const a1 = T.angleAt(st, h, K.look);
      // the ground it covers in the next second
      wedge(ctx, h.hx, h.hy, h.len + 4, h.a, a1, 'rgba(214,120,30,0.2)');
      ctx.save(); ctx.strokeStyle = 'rgba(150,70,20,0.55)'; ctx.lineWidth = 1.2; ctx.setLineDash([3, 4]);
      const e = h.a + (a1 - h.a); ctx.beginPath(); ctx.moveTo(h.hx, h.hy); ctx.lineTo(h.hx + Math.cos(e) * (h.len + 4), h.hy + Math.sin(e) * (h.len + 4)); ctx.stroke(); ctx.restore();
      ctx.strokeStyle = 'rgba(255,170,70,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(h.hx, h.hy, h.len + 9, Math.min(h.a, a1), Math.max(h.a, a1)); ctx.stroke();
      // pinch cells it reaches in that time
      const pin = T.pinchOf(sim, st, h), pulse = 0.65 + 0.35 * Math.sin(t * 0.25);
      for (const k of pin) {
        const cx = k % COLS, cy = (k / COLS) | 0;
        if (T.sweeps(st, h, (cx + 0.5) * CELL, (cy + 0.5) * CELL, 14, K.look)) hatchCell(ctx, cx, cy, pulse);
      }
      // the chime: where the hand will jump to
      if (warn && h.steps > 0) {
        const to = h.a + h.dir * K.step * h.steps;
        wedge(ctx, h.hx, h.hy, h.len + 2, h.a, to, `rgba(255,110,60,${0.05 + 0.13 * wk})`);
      }
    }
    // two hands on one hub: the closing gap
    for (let i = 0; i < st.hands.length; i++) for (let j = 0; j < st.hands.length; j++) {
      const h = st.hands[i], g = st.hands[j];
      if (i === j || !T.solidHand(h) || !T.solidHand(g) || h.hx !== g.hx || h.hy !== g.hy) continue;
      const gap = wrapPos((g.a - h.a) * h.dir), gapK = T.scissor(st, h, g, K.look);
      if (!(gapK < gap) || gap > 1.1) continue;
      const a0 = h.a, a1 = h.a + h.dir * gap, k = 1 - gap / 1.1, r = Math.min(h.len, g.len);
      wedge(ctx, h.hx, h.hy, r, a0, a1, `rgba(230,60,40,${0.12 + 0.25 * k})`);
      ctx.save(); ctx.beginPath(); ctx.moveTo(h.hx, h.hy); ctx.arc(h.hx, h.hy, r, Math.min(a0, a1), Math.max(a0, a1)); ctx.closePath(); ctx.clip();
      ctx.strokeStyle = `rgba(255,90,60,${0.3 + 0.4 * k})`; ctx.lineWidth = 2; ctx.beginPath();
      for (let q = -r; q < r; q += 10) { ctx.moveTo(h.hx + q - r, h.hy + r); ctx.lineTo(h.hx + q + r, h.hy - r); }
      ctx.stroke(); ctx.restore();
    }
  }
  function tables(ctx, st) {
    const T = TK(), t = time(), warn = st.on && st.t <= T.TK.warn;
    for (const tb of st.tables) {
      ctx.save(); ctx.translate(tb.x, tb.y); ctx.rotate(tb.rot);
      ctx.fillStyle = P.ivoryD; ctx.beginPath(); ctx.arc(0, 0, tb.r, 0, TAU); ctx.fill();
      ctx.fillStyle = P.ivory; ctx.beginPath(); ctx.arc(0, 0, tb.r - 4, 0, TAU); ctx.fill();
      // engine-turned sectors and spokes
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? 'rgba(160,120,60,0.14)' : 'rgba(255,255,255,0.16)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, tb.r - 4, i * TAU / 8, (i + 1) * TAU / 8); ctx.closePath(); ctx.fill(); }
      ctx.strokeStyle = 'rgba(60,40,20,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, tb.r * 0.55, 0, TAU); ctx.stroke();
      ctx.strokeStyle = P.brassD; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4; ctx.moveTo(Math.cos(a) * 10, Math.sin(a) * 10); ctx.lineTo(Math.cos(a) * (tb.r - 8), Math.sin(a) * (tb.r - 8)); }
      ctx.stroke();
      // studs round the rim
      ctx.fillStyle = P.brass; for (let i = 0; i < 16; i++) { const a = i * TAU / 16; ctx.beginPath(); ctx.arc(Math.cos(a) * (tb.r - 2.5), Math.sin(a) * (tb.r - 2.5), 2, 0, TAU); ctx.fill(); }
      ctx.restore();
      // direction chevrons (not rotating with the plate, so the way it turns reads at once); they blink before a reversal
      const dir = Math.sign(tb.om || tb.tw);
      ctx.save(); ctx.translate(tb.x, tb.y);
      if (dir) {
        const flip = warn && tb.rev, col = flip && Math.floor(t / 8) % 2 ? 'rgba(230,70,50,0.95)' : 'rgba(60,40,20,0.75)';
        ctx.strokeStyle = col; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let i = 0; i < 3; i++) {
          const a = tb.rot * 0.0 + i * TAU / 3 + t * 0.02 * dir, r = tb.r * 0.78, tx = -Math.sin(a) * dir, ty = Math.cos(a) * dir, cx = Math.cos(a) * r, cy = Math.sin(a) * r, nx = Math.cos(a), ny = Math.sin(a);
          ctx.beginPath(); ctx.moveTo(cx - tx * 5 + nx * 5, cy - ty * 5 + ny * 5); ctx.lineTo(cx + tx * 3, cy + ty * 3); ctx.lineTo(cx - tx * 5 - nx * 5, cy - ty * 5 - ny * 5); ctx.stroke();
        }
      }
      hubCap(ctx, 0, 0, false);
      ctx.restore();
    }
  }
  function shadows(ctx, st) {
    for (const h of st.hands) {
      if (h.fall) continue;
      const lift = h.lift || 0, ox = 5 + lift * 22, oy = 7 + lift * 30;
      ctx.save(); ctx.globalAlpha = 0.34 * (1 - lift * 0.5); ctx.fillStyle = '#05100a';
      ctx.translate(h.hx + ox, h.hy + oy); ctx.rotate(h.a); handShape(ctx, h.len, h.w + 1, h.boss); ctx.fill(); ctx.restore();
    }
  }

  // ---------- walls: gears in cut-outs, the wall clock ----------
  function cutout(ctx, q, t) {
    ctx.fillStyle = '#1a0e07'; R().rr(ctx, q.x - 16, q.y - 15, 32, 30, 6); ctx.fill();
    ctx.strokeStyle = P.brassD; ctx.lineWidth = 2; R().rr(ctx, q.x - 16, q.y - 15, 32, 30, 6); ctx.stroke();
    ctx.save(); ctx.beginPath(); R().rr(ctx, q.x - 15, q.y - 14, 30, 28, 5); ctx.clip();
    drawGear(ctx, q.x - 3, q.y - 2, q.r, q.t, t * 0.03 * q.dir, 0);
    drawGear(ctx, q.x + 11, q.y + 9, 8, 8, -t * 0.03 * q.dir * q.r / 8 + 0.2, 1);
    ctx.restore();
  }
  function wallClock(ctx, st, t) {
    const c = st.clock;
    if (!c) return;
    const x = (c[0] + 0.5) * CELL, y = (c[1] + 0.5) * CELL + (c[1] === 0 ? 2 : -2), r = 19;
    const left = st.on ? st.t / st.period : 1, warn = st.on && st.t <= TK().TK.warn, ring = warn ? Math.sin(t * 1.3) * (1 - st.t / TK().TK.warn) * 2.5 : 0;
    ctx.save(); ctx.translate(x + ring, y);
    ctx.fillStyle = 'rgba(8,4,2,0.45)'; ctx.beginPath(); ctx.arc(3, 5, r + 6, 0, TAU); ctx.fill();
    // walnut octagon, brass bezel, ivory face
    ctx.fillStyle = P.walnutD; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; ctx.lineTo(Math.cos(a) * (r + 7), Math.sin(a) * (r + 7)); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.walnutL; ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + TAU / 16; ctx.lineTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5) - 1); } ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(0, 0, r + 2, 0, TAU); ctx.fill();
    ctx.fillStyle = P.ivory; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    // the countdown: a red sector shrinking to the strike
    ctx.fillStyle = warn ? `rgba(220,60,40,${0.55 + 0.3 * Math.sin(t * 0.5)})` : 'rgba(200,64,44,0.42)';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r - 3, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78); ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95); ctx.stroke(); }
    const ma = -Math.PI / 2 + TAU * left, ha = -Math.PI / 2 + (st.n % 12) * TAU / 12;
    ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ha) * r * 0.5, Math.sin(ha) * r * 0.5); ctx.stroke();
    ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ma) * r * 0.85, Math.sin(ma) * r * 0.85); ctx.stroke();
    ctx.fillStyle = P.brassD; ctx.beginPath(); ctx.arc(0, 0, 2.4, 0, TAU); ctx.fill();
    // the bell on top
    ctx.fillStyle = warn ? P.brassL : P.brass; ctx.beginPath(); ctx.moveTo(-6, -r - 4); ctx.quadraticCurveTo(-6, -r - 13, 0, -r - 13); ctx.quadraticCurveTo(6, -r - 13, 6, -r - 4); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ---------- above the tanks ----------
  function tape(ctx, s, t) {
    // a curl of ticker tape hanging off the top wall: a flat paper strip with a punched edge and printed dashes
    const n = 10, seg = s.len / n, pts = [];
    let x = s.x, y = 36;
    pts.push([x, y, 0]);
    for (let i = 0; i < n; i++) {
      const a = Math.PI / 2 + Math.sin(t * 0.03 + s.ph + i * 0.45) * 0.18 * (i / n) + Math.sin(i * 0.8 + s.ph) * 0.5;
      x += Math.cos(a) * seg; y += Math.sin(a) * seg; pts.push([x, y, a]);
    }
    const quad = (o, w) => { ctx.beginPath(); for (let i = 0; i < pts.length; i++) { const [px, py, a] = pts[i], tw = w * (0.55 + 0.45 * Math.abs(Math.cos(i * 0.7 + s.ph + t * 0.02))); const nx = Math.cos(a + Math.PI / 2) * tw, ny = Math.sin(a + Math.PI / 2) * tw; if (i) ctx.lineTo(px + nx + o, py + ny + o * 1.6); else ctx.moveTo(px + nx + o, py + ny + o * 1.6); } for (let i = pts.length - 1; i >= 0; i--) { const [px, py, a] = pts[i], tw = w * (0.55 + 0.45 * Math.abs(Math.cos(i * 0.7 + s.ph + t * 0.02))); ctx.lineTo(px - Math.cos(a + Math.PI / 2) * tw + o, py - Math.sin(a + Math.PI / 2) * tw + o * 1.6); } ctx.closePath(); };
    ctx.fillStyle = 'rgba(6,14,10,0.3)'; quad(3, s.w); ctx.fill();
    ctx.fillStyle = P.ivoryD; quad(0, s.w); ctx.fill();
    ctx.fillStyle = P.ivoryL; quad(-0.8, s.w * 0.7); ctx.fill();
    ctx.fillStyle = 'rgba(40,60,50,0.6)'; ctx.strokeStyle = 'rgba(160,50,40,0.55)'; ctx.lineWidth = 1.2;
    for (let i = 1; i < pts.length - 1; i++) {
      const [px, py, a] = pts[i], nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
      ctx.beginPath(); ctx.arc(px + nx * s.w * 0.45, py + ny * s.w * 0.45, 1, 0, TAU); ctx.fill();
      if (i % 2) { ctx.beginPath(); ctx.moveTo(px - nx * 2 - Math.cos(a) * 2, py - ny * 2 - Math.sin(a) * 2); ctx.lineTo(px - nx * 2 + Math.cos(a) * 2, py - ny * 2 + Math.sin(a) * 2); ctx.stroke(); }
    }
  }
  function pinchWarn(ctx, sim, st) {
    const T = TK();
    for (const p of sim.players) {
      if (!p.alive || !RY.ExpMods.grounded(p) || !T.danger(sim, st, p.x, p.y, p.r, 45)) continue;
      const k = 0.55 + 0.45 * Math.sin(time() * 0.45);
      ctx.save(); ctx.translate(p.x, p.y); ctx.strokeStyle = `rgba(255,70,50,${k})`; ctx.lineWidth = 2.5;
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4 + Math.PI / 4, r0 = p.r + 16 - k * 4;
        ctx.beginPath(); ctx.moveTo(Math.cos(a - 0.25) * r0, Math.sin(a - 0.25) * r0); ctx.lineTo(Math.cos(a) * (r0 - 7), Math.sin(a) * (r0 - 7)); ctx.lineTo(Math.cos(a + 0.25) * r0, Math.sin(a + 0.25) * r0); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // ---------- the Regulator ----------
  const BV = { breakT: -1e9, breakPhase: 0, doorsShut: -1e9 };
  function caseArt(c) {
    const x0 = 802, x1 = 996, y0 = 44, y1 = 598;
    c.fillStyle = 'rgba(6,4,2,0.5)'; R().rr(c, x0 - 10, y0 + 10, x1 - x0 + 10, y1 - y0, 10); c.fill();
    c.fillStyle = P.walnutD; R().rr(c, x0, y0 - 4, x1 - x0, y1 - y0 + 4, 10); c.fill();
    c.fillStyle = P.walnut; R().rr(c, x0 + 4, y0 - 8, x1 - x0 - 8, y1 - y0, 9); c.fill();
    // grain
    c.save(); R().rr(c, x0 + 4, y0 - 8, x1 - x0 - 8, y1 - y0, 9); c.clip();
    c.strokeStyle = 'rgba(30,14,6,0.28)'; c.lineWidth = 1;
    for (let k = 0; k < 26; k++) { const x = x0 + 8 + k * 7.3; c.beginPath(); c.moveTo(x, y0); for (let y = y0; y < y1; y += 24) c.quadraticCurveTo(x + Math.sin(y * 0.05 + k) * 4, y + 12, x + Math.sin(y * 0.03 + k * 2) * 2, y + 24); c.stroke(); }
    c.restore();
    // pilasters with brass capitals
    for (const px of [x0 + 6, x1 - 20]) {
      c.fillStyle = P.walnutL; R().rr(c, px, y0 + 30, 14, y1 - y0 - 50, 4); c.fill();
      c.fillStyle = 'rgba(255,220,170,0.12)'; c.fillRect(px + 2, y0 + 32, 3, y1 - y0 - 54);
      for (const py of [y0 + 26, y1 - 28]) { c.fillStyle = P.brassD; R().rr(c, px - 3, py, 20, 10, 3); c.fill(); c.fillStyle = P.brass; R().rr(c, px - 2, py, 18, 7, 3); c.fill(); }
    }
    // hood: broken-arch pediment and finials
    c.fillStyle = P.walnutD; c.beginPath(); c.moveTo(x0 + 2, y0 + 20); c.lineTo(x0 + 2, y0 - 4); c.quadraticCurveTo(x0 + 40, y0 - 30, 880, y0 - 26); c.lineTo(880, y0 - 10); c.quadraticCurveTo(x0 + 40, y0 - 14, x0 + 14, y0 + 20); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(x1 - 2, y0 + 20); c.lineTo(x1 - 2, y0 - 4); c.quadraticCurveTo(x1 - 40, y0 - 30, 920, y0 - 26); c.lineTo(920, y0 - 10); c.quadraticCurveTo(x1 - 40, y0 - 14, x1 - 14, y0 + 20); c.closePath(); c.fill();
    for (const fx of [x0 + 10, 900, x1 - 10]) { c.fillStyle = P.brassD; c.beginPath(); c.arc(fx, y0 - 22 - (fx === 900 ? 6 : 0), 7, 0, TAU); c.fill(); c.fillStyle = P.brass; c.beginPath(); c.arc(fx - 1, y0 - 23 - (fx === 900 ? 6 : 0), 5, 0, TAU); c.fill(); c.fillStyle = P.brassL; c.beginPath(); c.arc(fx - 2, y0 - 25 - (fx === 900 ? 6 : 0), 2, 0, TAU); c.fill(); }
    // dial plate with spandrels
    c.fillStyle = P.brassD; R().rr(c, 824, 86, 152, 168, 6); c.fill();
    c.fillStyle = P.brass; R().rr(c, 826, 84, 148, 164, 6); c.fill();
    c.strokeStyle = P.brassD; c.lineWidth = 1.4;
    for (const [sx, sy, dx, dy] of [[832, 92, 1, 1], [968, 92, -1, 1], [832, 240, 1, -1], [968, 240, -1, -1]]) {
      c.beginPath(); c.moveTo(sx, sy + dy * 30); c.quadraticCurveTo(sx, sy, sx + dx * 30, sy); c.stroke();
      c.beginPath(); c.arc(sx + dx * 12, sy + dy * 12, 6, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(sx + dx * 4, sy + dy * 22); c.quadraticCurveTo(sx + dx * 16, sy + dy * 16, sx + dx * 22, sy + dy * 4); c.stroke();
    }
    // chapter ring
    const fx = 900, fy = 172, fr = 66;
    c.fillStyle = P.ivoryD; c.beginPath(); c.arc(fx, fy, fr + 2, 0, TAU); c.fill();
    c.fillStyle = P.ivory; c.beginPath(); c.arc(fx, fy, fr, 0, TAU); c.fill();
    c.fillStyle = 'rgba(210,190,140,0.55)'; c.beginPath(); c.arc(fx, fy, fr * 0.6, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(120,90,40,0.4)'; c.lineWidth = 0.8;
    for (let k = 4; k < fr * 0.6; k += 4) { c.beginPath(); c.arc(fx, fy, k, 0, TAU); c.stroke(); }
    c.strokeStyle = P.ink; c.lineWidth = 1;
    for (let i = 0; i < 60; i++) { const a = i * TAU / 60; c.lineWidth = i % 5 ? 0.8 : 2.4; c.beginPath(); c.moveTo(fx + Math.cos(a) * fr * 0.9, fy + Math.sin(a) * fr * 0.9); c.lineTo(fx + Math.cos(a) * fr * 0.98, fy + Math.sin(a) * fr * 0.98); c.stroke(); }
    c.fillStyle = P.ink; c.font = 'bold 10px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) { const a = -Math.PI / 2 + i * TAU / 12; c.fillText(ROMAN[i], fx + Math.cos(a) * fr * 0.76, fy + Math.sin(a) * fr * 0.76); }
    c.textBaseline = 'alphabetic';
    // escapement window beside the face
    c.fillStyle = P.walnutD; c.beginPath(); c.arc(818, 300, 30, 0, TAU); c.fill();
    c.fillStyle = '#120a05'; c.beginPath(); c.arc(818, 300, 26, 0, TAU); c.fill();
    c.strokeStyle = P.brass; c.lineWidth = 3; c.beginPath(); c.arc(818, 300, 28, 0, TAU); c.stroke();
    // trunk: door frame and glass window
    c.fillStyle = P.walnutD; R().rr(c, 832, 330, 136, 250, 8); c.fill();
    c.fillStyle = P.walnutL; R().rr(c, 836, 326, 128, 248, 8); c.fill();
    c.fillStyle = '#1b120b'; R().rr(c, 846, 340, 108, 222, 50); c.fill();
    c.fillStyle = 'rgba(190,220,230,0.08)'; c.beginPath(); c.moveTo(852, 360); c.lineTo(880, 346); c.lineTo(860, 550); c.lineTo(850, 550); c.closePath(); c.fill();
    c.strokeStyle = P.brass; c.lineWidth = 2; R().rr(c, 846, 340, 108, 222, 50); c.stroke();
    // the arena-side door slot and cuckoo hatch frame on the left edge
    c.fillStyle = '#140b06'; c.fillRect(798, 388, 12, 168);
    c.strokeStyle = P.brassD; c.lineWidth = 2; c.strokeRect(798, 388, 12, 168);
    c.fillStyle = '#140b06'; R().rr(c, 796, 78, 16, 44, 7); c.fill();
    c.strokeStyle = P.brass; c.lineWidth = 2; R().rr(c, 796, 78, 16, 44, 7); c.stroke();
    // a maker's plate
    c.fillStyle = P.brassD; R().rr(c, 862, 270, 76, 22, 4); c.fill(); c.fillStyle = P.brass; R().rr(c, 863, 269, 74, 19, 4); c.fill();
    c.strokeStyle = P.brassD; c.lineWidth = 1; for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(870 + k * 12, 279); c.lineTo(878 + k * 12, 279); c.stroke(); }
  }
  function escapeWheel(ctx, b, x, y, r) {
    const T = TK(), tickN = Math.floor(b.t / T.RG.tick), ph = b.t % T.RG.tick, step = TAU / 15;
    const rot = tickN * step + step * ease(clamp(ph / 6, 0, 1));
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.fillStyle = P.brass; ctx.beginPath();
    for (let i = 0; i < 15; i++) { const a = i * step; ctx.lineTo(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72); ctx.lineTo(Math.cos(a + step * 0.15) * r, Math.sin(a + step * 0.15) * r); ctx.lineTo(Math.cos(a + step * 0.55) * r * 0.72, Math.sin(a + step * 0.55) * r * 0.72); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = P.brassD; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#120a05'; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, TAU); ctx.fill();
    ctx.strokeStyle = P.brass; ctx.lineWidth = 2; ctx.beginPath(); for (let k = 0; k < 3; k++) { const a = k * TAU / 3; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5); } ctx.stroke();
    ctx.restore();
  }
  // the anchor (pallet fork) rocks; over the wheel it locks it (closed), between ticks it swings clear (open)
  function anchor(ctx, b, x, y, open) {
    const T = TK(), ph = b.t % T.RG.tick, lock = ph < T.RG.lock, sw = lock ? 0 : Math.sin((ph - T.RG.lock) / (T.RG.tick - T.RG.lock) * Math.PI);
    ctx.save(); ctx.translate(x + 22, y - 30); ctx.rotate(0.5 + sw * 0.75);
    ctx.fillStyle = P.steel; ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(3, 0); ctx.lineTo(4, 30); ctx.lineTo(-4, 30); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-18, 26); ctx.lineTo(18, 26); ctx.lineTo(16, 34); ctx.lineTo(-16, 34); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b83a2a'; ctx.fillRect(-18, 30, 6, 10); ctx.fillRect(12, 30, 6, 10);
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function doorLeaves(ctx, k, t) {
    // two leaves hinged at the ends of the slot; they swing out into the arena as they open
    const hinge = [[800, 390, 1], [800, 554, -1]];
    for (const [hx, hy, s] of hinge) {
      const a = Math.PI / 2 * s + (Math.PI / 2 + 0.35) * ease(k) * s, L = 82;
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(a);
      ctx.fillStyle = 'rgba(6,4,2,0.4)'; ctx.fillRect(2, -2, L, 10);
      ctx.fillStyle = P.walnutD; R().rr(ctx, 0, -5, L, 10, 3); ctx.fill();
      ctx.fillStyle = P.walnutHi; R().rr(ctx, 1, -5, L - 2, 6, 3); ctx.fill();
      ctx.fillStyle = P.brass; ctx.fillRect(L - 14, -4, 6, 8);
      ctx.fillStyle = P.brassD; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill(); ctx.fillStyle = P.brassL; ctx.beginPath(); ctx.arc(-1, -1, 2, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  function bob(ctx, x, y, r, glow, hit) {
    if (glow > 0) {
      const g = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 2.1);
      g.addColorStop(0, `rgba(255,210,120,${0.55 * glow})`); g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 2.1, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = P.brassD; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(x - 1, y - 1, r - 2.5, 0, TAU); ctx.fill();
    ctx.fillStyle = P.brassL; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.42, 0, TAU); ctx.fill();
    ctx.strokeStyle = P.brassD; ctx.lineWidth = 1.2;
    for (const k of [0.66, 0.4]) { ctx.beginPath(); ctx.arc(x, y, r * k, 0, TAU); ctx.stroke(); }
    ctx.beginPath(); for (let i = 0; i < 12; i++) { const a = i * TAU / 12; ctx.moveTo(x + Math.cos(a) * r * 0.42, y + Math.sin(a) * r * 0.42); ctx.lineTo(x + Math.cos(a) * r * 0.64, y + Math.sin(a) * r * 0.64); } ctx.stroke();
    if (glow > 0) { ctx.strokeStyle = `rgba(255,236,170,${0.5 + 0.5 * glow})`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, r + 2, 0, TAU); ctx.stroke(); }
    if (hit > 0) { ctx.fillStyle = `rgba(255,255,240,${hit})`; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }
  }
  function inCaseBob(b) { const a = 0.3 * Math.sin(b.ph); return { x: 900 + Math.sin(a) * 180, y: 340 + Math.cos(a) * 180, a }; }
  function drawFace(ctx, sim, b) {
    // the face's own hands follow the great hands on the floor
    const st = sim.exp.ticker, hs = st.hands.filter((h) => h.boss), fx = 900, fy = 172;
    ctx.lineCap = 'round';
    for (const h of hs) {
      const L = h.role === 'second' ? 40 : 54;
      ctx.save(); ctx.translate(fx, fy); ctx.rotate(h.a);
      ctx.fillStyle = P.ink; ctx.beginPath(); ctx.moveTo(-10, -2.5); ctx.lineTo(L * 0.7, -2); ctx.lineTo(L, 0); ctx.lineTo(L * 0.7, 2); ctx.lineTo(-10, 2.5); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = P.brassD; ctx.beginPath(); ctx.arc(fx, fy, 5, 0, TAU); ctx.fill(); ctx.fillStyle = P.brassL; ctx.beginPath(); ctx.arc(fx - 1, fy - 1, 2, 0, TAU); ctx.fill();
    // chime countdown in the arch above the face: a brass pointer over a red scale
    const left = st.on ? st.t / st.period : 0, ax = 900, ay = 84;
    ctx.fillStyle = P.walnutD; ctx.beginPath(); ctx.arc(ax, ay, 34, Math.PI, TAU); ctx.closePath(); ctx.fill();
    ctx.fillStyle = P.ivory; ctx.beginPath(); ctx.arc(ax, ay, 30, Math.PI, TAU); ctx.closePath(); ctx.fill();
    const warn = st.on && st.t <= TK().TK.warn;
    ctx.fillStyle = warn ? `rgba(220,60,40,${0.6 + 0.3 * Math.sin(time() * 0.5)})` : 'rgba(200,64,44,0.45)';
    ctx.beginPath(); ctx.moveTo(ax, ay); ctx.arc(ax, ay, 27, Math.PI, Math.PI + Math.PI * left); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
    for (let i = 0; i <= 6; i++) { const a = Math.PI + i * Math.PI / 6; ctx.beginPath(); ctx.moveTo(ax + Math.cos(a) * 22, ay + Math.sin(a) * 22); ctx.lineTo(ax + Math.cos(a) * 29, ay + Math.sin(a) * 29); ctx.stroke(); }
    const pa = Math.PI + Math.PI * left;
    ctx.strokeStyle = P.brassD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + Math.cos(pa) * 26, ay + Math.sin(pa) * 26); ctx.stroke();
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(ax, ay, 4, 0, TAU); ctx.fill();
  }
  function cuckooHatch(ctx, b) {
    const k = ease(b.hatch || 0), x = 800, y = 100;
    if (k > 0.05) {
      // the carved bird leans out of the hatch
      ctx.save(); ctx.translate(x - 4 - k * 12, y);
      ctx.fillStyle = P.walnutL; ctx.beginPath(); ctx.ellipse(0, 0, 11, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = P.ivory; ctx.beginPath(); ctx.ellipse(2, 2, 6, 3.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = P.brass; ctx.beginPath(); ctx.moveTo(-10, -2); ctx.lineTo(-18 - k * 3, 0); ctx.lineTo(-10, 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = P.ink; ctx.beginPath(); ctx.arc(-5, -2.5, 1.6, 0, TAU); ctx.fill();
      ctx.fillStyle = P.walnutD; ctx.beginPath(); ctx.moveTo(6, -5); ctx.lineTo(16, -9); ctx.lineTo(12, -1); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // the hatch door
    ctx.save(); ctx.translate(x, y - 20); ctx.rotate(Math.PI / 2 + k * 1.6);
    ctx.fillStyle = P.walnutD; R().rr(ctx, 0, -4, 40, 8, 3); ctx.fill(); ctx.fillStyle = P.walnutHi; R().rr(ctx, 1, -4, 38, 5, 3); ctx.fill();
    ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawBoss(ctx, sim, b) {
    const T = TK(), RG = T.RG, t = time(), dieK = b.state === 'dying' ? b.dieT / RG.die : b.state === 'dead' ? 1 : 0;
    ctx.save();
    if (dieK > 0.7) { ctx.globalAlpha = 1; ctx.translate(Math.sin(t * 1.7) * 2 * (1 - dieK), 0); }
    stamp(ctx, 'tk:case', 770, 0, 240, H, caseArt);
    drawFace(ctx, sim, b);
    // pendulum inside the trunk (it hangs there until barrier 3 tears it loose)
    ctx.save(); R().rr(ctx, 846, 340, 108, 222, 50); ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(846, 340, 108, 222);
    if (b.free < 1 && b.state !== 'dead') {
      const q = inCaseBob(b), off = (b.free || 0) * 260;
      ctx.strokeStyle = P.brassD; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(900, 340); ctx.lineTo(q.x, q.y + off); ctx.stroke();
      ctx.strokeStyle = P.brassL; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(899, 340); ctx.lineTo(q.x - 1, q.y + off); ctx.stroke();
      const open = b.phase === 1 && b.doors > 0.8 && b.state === 'fight' && !(b.trans > 0);
      bob(ctx, q.x, q.y + off, 22, open ? 0.6 + 0.4 * Math.sin(t * 0.3) : 0, b.phase === 1 ? (b.hitT || 0) / 14 : 0);
    } else {
      ctx.strokeStyle = P.brassD; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(900, 340); ctx.lineTo(904, 372); ctx.stroke();
      ctx.fillStyle = 'rgba(216,238,240,0.35)'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(850 + i * 20, 560); ctx.lineTo(860 + i * 20, 520 - (i % 2) * 20); ctx.lineTo(868 + i * 20, 560); ctx.closePath(); ctx.fill(); }
    }
    ctx.restore();
    // the slot glows while the doors stand open in barrier 1
    if (b.phase === 1 && b.doors > 0.05) {
      ctx.fillStyle = `rgba(255,190,90,${0.7 * b.doors * (0.8 + 0.2 * Math.sin(t * 0.3))})`; ctx.fillRect(799, 390, 10, 164);
      if (b.hitT > 0) { ctx.fillStyle = `rgba(255,255,240,${b.hitT / 14})`; ctx.fillRect(796, 390, 14, 164); }
    }
    doorLeaves(ctx, b.doors, t);
    // escapement: wheel and anchor; open = amber
    const open2 = b.phase === 2 && b.state === 'fight' && !(b.trans > 0) && T.escOpen(b);
    ctx.save(); ctx.beginPath(); ctx.arc(818, 300, 26, 0, TAU); ctx.clip();
    if (open2) { ctx.fillStyle = 'rgba(255,170,70,0.5)'; ctx.fillRect(790, 272, 56, 56); }
    escapeWheel(ctx, b, 816, 300, 20);
    anchor(ctx, b, 816, 300, open2);
    ctx.restore();
    if (open2) {
      const gl = ctx.createRadialGradient(812, 300, 10, 812, 300, 60);
      gl.addColorStop(0, 'rgba(255,196,96,0.55)'); gl.addColorStop(1, 'rgba(255,170,70,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(812, 300, 60, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,220,140,${0.6 + 0.4 * Math.sin(t * 0.4)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(818, 300, 29, 0, TAU); ctx.stroke();
    }
    if (b.phase === 2 && b.hitT > 0) { ctx.fillStyle = `rgba(255,255,240,${b.hitT / 14})`; ctx.beginPath(); ctx.arc(812, 300, 22, 0, TAU); ctx.fill(); }
    cuckooHatch(ctx, b);
    // the stalled escapement (Bellow)
    if (b.stun > 0) { ctx.strokeStyle = `rgba(150,220,255,${Math.min(1, b.stun / 30)})`; ctx.lineWidth = 2; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(900, 172, 74, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    // the break: cracks spreading over the case
    const sinceBreak = (sim.exp.clock - BV.breakT);
    if (b.phase >= 2 || b.state === 'dying' || b.state === 'dead') cracks(ctx, b.phase >= 3 || b.state !== 'fight' ? 2 : 1, dieK);
    if (sinceBreak >= 0 && sinceBreak < 40) { ctx.fillStyle = `rgba(255,240,200,${0.35 * (1 - sinceBreak / 40)})`; R().rr(ctx, 802, 40, 194, 558, 10); ctx.fill(); }
    // dead: the hood sags and the case goes dark
    if (dieK > 0) { ctx.fillStyle = `rgba(10,6,4,${0.45 * dieK})`; R().rr(ctx, 802, 36, 194, 562, 10); ctx.fill(); }
    ctx.restore();
  }
  function cracks(ctx, n, dieK) {
    ctx.strokeStyle = 'rgba(20,10,4,0.75)'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    const sets = [[[830, 60], [842, 90], [836, 120], [850, 150]], [[990, 300], [970, 330], [978, 370], [960, 400], [966, 440]], [[820, 560], [846, 540], [840, 510]], [[930, 590], [940, 560], [928, 530], [950, 500]]];
    const m = n === 1 ? 2 : dieK > 0 ? 4 : 3;
    for (let i = 0; i < m; i++) { const s = sets[i]; ctx.beginPath(); s.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); }
  }
  function drawBossAbove(ctx, sim, b) {
    const T = TK(), RG = T.RG, t = time(), st = sim.exp.ticker;
    // barrier 1: the numeral the minute hand is about to pass warms up
    if (b.phase === 1 && b.state === 'fight' && !(b.trans > 0)) {
      const h = st.hands.find((q) => q.boss);
      if (h) for (let i = 0; i < 12; i++) {
        const d = wrapPos(T.numAng(i) - h.a);
        if (d > RG.numWarn) continue;
        const k = 1 - d / RG.numWarn, q = T.numPos(i);
        ctx.fillStyle = `rgba(255,${Math.round(200 - 120 * k)},70,${0.25 + 0.55 * k})`; ctx.beginPath(); ctx.arc(q.x, q.y, 14 + 6 * k, 0, TAU); ctx.fill();
        ctx.strokeStyle = `rgba(255,240,190,${0.4 + 0.6 * k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, 20 + 4 * k, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      }
    }
    // the free pendulum: pivot bracket on the top wall, rod and bob over everything, its path on the floor
    if (b.free > 0 && b.state !== 'dead') {
      const k = ease(clamp(b.free, 0, 1)), q = T.bobAt(b), c = inCaseBob(b);
      const x = c.x + (q.x - c.x) * k, y = c.y + (q.y - c.y) * k;
      if (k > 0.5 && b.state === 'fight') {
        ctx.save(); ctx.strokeStyle = `rgba(255,200,120,${0.35 * k})`; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(RG.pend.x, RG.pend.y, RG.pend.len, Math.PI / 2 - RG.pend.amp, Math.PI / 2 + RG.pend.amp); ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = 'rgba(4,10,6,0.32)'; ctx.beginPath(); ctx.ellipse(x + 10, y + 16, RG.pend.r + 4, RG.pend.r * 0.7, 0, 0, TAU); ctx.fill();
      const px0 = RG.pend.x + (900 - RG.pend.x) * (1 - k), py0 = RG.pend.y + (340 - RG.pend.y) * (1 - k);
      ctx.fillStyle = P.brassD; R().rr(ctx, RG.pend.x - 26, 18, 52, 26, 6); ctx.fill(); ctx.fillStyle = P.brass; R().rr(ctx, RG.pend.x - 24, 16, 48, 22, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(6,4,2,0.35)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(px0 + 6, py0 + 8); ctx.lineTo(x + 6, y + 8); ctx.stroke();
      ctx.strokeStyle = P.brassD; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(x, y); ctx.stroke();
      ctx.strokeStyle = P.brassL; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(px0 - 1, py0); ctx.lineTo(x - 1, y); ctx.stroke();
      ctx.fillStyle = P.brass; ctx.beginPath(); ctx.arc(px0, py0, 7, 0, TAU); ctx.fill();
      const live = b.state === 'fight' && !(b.trans > 0) && b.free >= 1;
      bob(ctx, x, y, RG.pend.r + 2, live ? 0.7 + 0.3 * Math.sin(t * 0.3) : 0.2, b.phase === 3 ? (b.hitT || 0) / 14 : 0);
    }
    // transitions: a whirl of lifted hands and a ring round the hub
    if (b.trans > 0) {
      const u = t * 0.08;
      ctx.strokeStyle = 'rgba(255,230,170,0.5)'; ctx.lineWidth = 3; ctx.setLineDash([12, 10]); ctx.lineDashOffset = -t * 2;
      ctx.beginPath(); ctx.arc(T.HUB.x, T.HUB.y, 40 + 8 * Math.sin(u), 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    // defeat: the mainspring uncoils out of the case
    if (b.state === 'dying' || b.state === 'dead') spring(ctx, b);
  }
  function spring(ctx, b) {
    const T = TK(), k = clamp(b.dieT / T.RG.die, 0, 1), turns = 7 - 5 * ease(k), cx = 900, cy = 300, rmax = 40 + 200 * ease(clamp(k * 1.4, 0, 1));
    ctx.save(); ctx.globalAlpha = 1 - Math.max(0, k - 0.75) * 4;
    ctx.strokeStyle = '#2a2622'; ctx.lineWidth = 5; ctx.beginPath();
    const n = 160;
    for (let i = 0; i <= n; i++) { const u = i / n, a = u * turns * TAU + k * 6, r = 6 + u * rmax; const x = cx + Math.cos(a) * r - u * u * 120 * k, y = cy + Math.sin(a) * r * 0.9; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
    ctx.stroke();
    ctx.strokeStyle = '#8a8f9c'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
  }

  // ---------- events ----------
  function consume(e, sim) {
    const F = FX();
    switch (e.type) {
      case 'expTickerChime': {
        F.shake(3); F.shock(e.x, e.y + 10, 60, '255,214,140', 22);
        F.chunks(e.x, e.y + 18, 10, 4, TAPE);
        const st = sim.exp && sim.exp.ticker;
        if (st) for (const h of st.hands) F.shock(h.hx, h.hy, 30, '255,214,140', 16);
        break;
      }
      case 'expTickerCrush': F.dots(e.x, e.y, 16, '#ff7a5a', 4, 18); F.chunks(e.x, e.y, 6, 4, WOOD); F.smokes(e.x, e.y, 3, 8, 6); F.shake(e.team === 'p' ? 8 : 4); break;
      case 'expTickerSpark': F.dots(e.x, e.y, 5, '#ffe3a0', 2.5, 10); break;
      case 'expTickerBolt': F.flash(e.x, e.y, 22); F.bloom(e.x, e.y, 46, 12); F.dots(e.x, e.y, 6, '#ffd07a', 3, 12); break;
      case 'expTickerDoors': if (e.open) { F.smokes(e.x - 10, e.y, 4, 8, 40); F.dots(e.x - 4, e.y, 8, '#ffd07a', 2, 16); } else { F.dots(e.x - 4, e.y, 6, '#efe5cb', 2, 10); F.shake(2); } break;
      case 'expTickerSlam': BV.doorsShut = sim.exp.clock; F.shake(10); F.smokes(800, 470, 10, 10, 60); F.chunks(800, 470, 8, 4, WOOD); break;
      case 'expTickerOverwind': F.shake(12); F.bloom(900, 300, 140, 24); F.chunks(900, 172, 12, 6, WOOD); break;
      case 'expTickerSecond': F.shock(e.x, e.y, 120, '255,220,150', 24); F.dots(e.x, e.y, 14, '#ffe3a0', 3, 18); break;
      case 'expTickerHatch': F.dots(e.x - 6, e.y, 6, '#efe5cb', 2, 14); break;
      case 'expTickerCuckoo': F.smokes(e.x - 20, e.y, 6, 9, 10); F.chunks(e.x - 10, e.y, 6, 3.5, WOOD); F.shake(3); break;
      case 'expTickerBob': F.dots(e.x, e.y, 12, '#ffd07a', 4, 16); F.shake(6); break;
      case 'expTickerStall': F.shock(900, 172, 90, '150,220,255', 22); break;
      case 'expTickerTear': F.chunks(900, 470, 20, 6, GLASS); F.bloom(900, 470, 120, 20); F.shake(12); F.smokes(900, 470, 8, 10, 30); break;
      case 'expTickerSpring': F.bloom(900, 300, 200, 30); F.shock(900, 300, 260, '255,230,170', 32); F.chunks(900, 300, 24, 8, WOOD); F.shake(16); R().fx.flash = Math.max(R().fx.flash, 0.4); break;
      case 'expTickerBurst': for (let i = 0; i < 6; i++) { const x = 840 + Math.random() * 130, y = e.y + rnd(-50, 50); F.chunks(x, y, 6, 6, WOOD); F.embers(x, y, 4, 3); } F.bloom(900, e.y, 140, 22); F.shake(10); break;
      case 'expTickerFall': F.smokes(e.x, e.y, 14, 12, 80); F.chunks(e.x, e.y, 12, 6, ['#b48632', '#5c3f12', '#f2d385']); F.shock(e.x, e.y, 160, '243,232,201', 26); F.shake(14); break;
      case 'expTickerCollapse': F.bloom(900, 320, 260, 36); F.smokes(900, 320, 24, 16, 120); F.chunks(900, 320, 40, 7, WOOD); F.shake(18); R().fx.flash = Math.max(R().fx.flash, 0.5); break;
      case 'expBossBreak': BV.breakT = sim.exp.clock; BV.breakPhase = e.phase; F.chunks(e.x, e.y, 16, 6, e.phase === 1 ? WOOD : GLASS); F.embers(e.x, e.y, 12, 4); break;
      case 'expBossPhase': F.shock(TK().HUB.x, TK().HUB.y, 260, '255,220,150', 30); F.shake(8); break;
      case 'expBossWake': F.shock(900, 172, 120, '255,220,150', 26); F.smokes(900, 172, 8, 12, 60); break;
      default: break;
    }
  }

  RY.ExpMods.render('ticker', {
    consume,
    update(sim, st) {
      const t = sim.exp.clock;
      for (const h of st.hands) if (h.jump && h.jump.t < 10 && t % 2 === 0) { const q = TK().tipOf(h, h.a); FX().dots(q.x, q.y, 2, '#ffe3a0', 2.4, 10); }
      if (t % 7 === 0) for (const tb of st.tables) if (Math.abs(tb.om) > 0.004) { const a = Math.random() * TAU; FX().dots(tb.x + Math.cos(a) * tb.r, tb.y + Math.sin(a) * tb.r, 1, '#f2d385', 0.8, 10); }
    },
    drawFloor(ctx, sim, st) {
      refresh(sim, st);
      stamp(ctx, 'tk:floor:' + roomKey, 0, 0, W, H, (c) => floorArt(c, sim, st));
      tables(ctx, st);
      telegraphs(ctx, sim, st);
      shadows(ctx, st);
    },
    drawWalls(ctx, sim, st) {
      const t = time();
      refresh(sim, st);
      for (const q of cutouts) cutout(ctx, q, t);
      for (const k of st.hubs) hubPost(ctx, (k % COLS + 0.5) * CELL, (((k / COLS) | 0) + 0.5) * CELL);
      for (const h of st.hands) if (TK().solidHand(h)) {
        const ghost = st.on && st.t <= TK().TK.warn && h.steps > 0;
        if (ghost) drawHand(ctx, h, h.a + h.dir * TK().TK.step * h.steps, { ghost: `rgba(255,120,70,${0.5 + 0.4 * Math.sin(t * 0.4)})` });
        drawHand(ctx, h, h.a, { hot: h.jump ? 0.35 * (1 - h.jump.t / TK().TK.jump) : 0 });
      }
      for (const k of st.hubs) hubCap(ctx, (k % COLS + 0.5) * CELL, (((k / COLS) | 0) + 0.5) * CELL - 4, !!sim.exp.boss);
      wallClock(ctx, st, t);
    },
    drawAbove(ctx, sim, st) {
      const t = time();
      for (const h of st.hands) if (!TK().solidHand(h)) {
        if (h.fall) {
          // a fallen hand: it drops flat onto the floor and lies there
          const k = ease(h.fall);
          ctx.save(); ctx.globalAlpha = 1; drawHand(ctx, Object.assign({}, h, { lift: (1 - k) * 1.2 }), h.a + k * 0.25, {}); ctx.restore();
          if (k > 0.5) {
            // lying dull on the floor: soot over the gilt
            const a = h.a + k * 0.25, ex = h.hx + Math.cos(a) * h.len, ey = h.hy + Math.sin(a) * h.len;
            ctx.strokeStyle = `rgba(24,14,8,${0.5 * (k - 0.5) * 2})`; ctx.lineWidth = h.w * 2 - 2; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(h.hx, h.hy); ctx.lineTo(ex, ey); ctx.stroke(); ctx.lineCap = 'butt';
          }
        } else drawHand(ctx, h, h.a, {});
      }
      for (const s of streamers) tape(ctx, s, t);
      pinchWarn(ctx, sim, st);
    },
    drawHud(ctx, sim, st) {
      if (!st.on && !(sim.exp.boss && st.hands.length)) return;
      const x = 132, y = 24, left = st.on ? st.t / st.period : 0, warn = st.on && st.t <= TK().TK.warn;
      ctx.fillStyle = P.ivory; ctx.beginPath(); ctx.arc(x, y, 11, 0, TAU); ctx.fill();
      ctx.fillStyle = warn ? '#e2674f' : 'rgba(200,64,44,0.7)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 9, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = P.brass; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 11, 0, TAU); ctx.stroke();
      R().text(ctx, st.on ? 'CHIME ' + Math.ceil(st.t / 60) : 'CHIME', x + 18, 29, { size: 13, color: warn ? '#ffb27a' : 'rgba(243,232,201,0.75)' });
    },
    reset() { roomKey = null; BV.breakT = -1e9; },
    drawBoss, drawBossAbove,
    bossUpdate(sim, b) {
      const t = sim.exp.clock, T = TK();
      if (b.state === 'dying') { if (b.dieT % 5 === 0) FX().smokes(820 + Math.random() * 170, rnd(60, 580), 1, 12, 8); if (b.dieT % 11 === 0) { const x = 820 + Math.random() * 160, y = rnd(80, 560); FX().chunks(x, y, 3, 4, WOOD); } }
      else if (b.state === 'fight') {
        if (b.phase === 1 && b.doors > 0.8 && t % 5 === 0) FX().dots(806, rnd(400, 550), 1, '#ffd07a', 1.4, 12);
        if (b.phase === 2 && T.escOpen(b) && t % 6 === 0) FX().dots(806, 300 + rnd(-14, 14), 1, '#ffd07a', 1.4, 12);
        if (b.phase === 3 && b.free >= 1 && t % 3 === 0) { const q = T.bobAt(b); FX().dots(q.x, q.y, 1, '#ffe3a0', 1, 14); }
      }
    }
  });
})();
