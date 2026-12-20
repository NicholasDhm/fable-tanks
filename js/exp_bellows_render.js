(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render, BW = () => RY.Bellows;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => k * k * (3 - 2 * k);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const time = () => R().fx.time || 0;
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);
  // kite colours over slate-teal card
  const K = { coral: '#e8664a', coralD: '#a8402a', saffron: '#f2b33d', saffronD: '#b47d18', sky: '#8ccbd9', skyD: '#3f8094', cream: '#f4ecd8', creamD: '#cdbf9a',
    plum: '#8a4f7d', ink: '#16222a', teal: '#2f5f6b', tealD: '#173640', tealL: '#4f8794', brass: '#d9a441', brassD: '#8f6420', wood: '#a07a52', woodD: '#5f4329', abyss: '#0d1820' };
  const KITE = [K.coral, K.saffron, K.sky, K.cream];
  const PAPER = ['#f4ecd8', '#e8664a', '#f2b33d', '#8ccbd9', '#cdbf9a'];

  // ---------- render-only state (one expedition is on screen at a time) ----------
  const V = { streaks: [], flyers: [], ghosts: [], floor: [], floorKey: '', layers: {}, lee: null, sail: null, kite: null, last: -1 };
  function stamp(ctx, key, fn) {
    let c = V.layers[key];
    if (c === undefined && typeof document !== 'undefined' && document.createElement) {
      c = document.createElement('canvas');
      const g = c && c.getContext && (c.width = W, c.height = H, c.getContext('2d'));
      if (g && g.fillRect) { fn(g); V.layers[key] = c; } else c = V.layers[key] = null;
    }
    if (c) ctx.drawImage(c, 0, 0); else fn(ctx);
  }
  const roomKey = (sim, st) => sim.exp.def.id + ':' + sim.exp.ri + ':' + st.sig;
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // the wind the room is about to have or has now: [{ dx, dy, k (0..1 shown), gust (bool), src }]
  function planned(st) {
    const out = [], B = BW();
    for (let i = 0; i < st.src.length; i++) {
      const q = B.srcState(st, i), s = st.src[i];
      if (q.s === 'gust') out.push({ dx: s.dx, dy: s.dy, k: Math.max(0.35, q.k), gust: true, src: s, w: 1 });
      else if (q.s === 'warn') out.push({ dx: s.dx, dy: s.dy, k: q.w, gust: false, src: s, w: q.w });
    }
    if (st.storm) out.push({ dx: Math.cos(st.storm.a), dy: Math.sin(st.storm.a), k: 1, gust: true, src: null, w: 1 });
    return out;
  }
  // the sock direction and lift: the strongest planned wind, or a droop
  function sockWind(st) {
    const p = planned(st);
    let best = null;
    for (const q of p) if (!best || q.k > best.k) best = q;
    return best ? { a: Math.atan2(best.dy, best.dx), lift: best.gust ? 1 : 0.15 + 0.75 * best.w, gust: best.gust } : { a: Math.PI / 2, lift: 0, gust: false };
  }

  // ---------- events ----------
  function consume(e, sim) {
    const f = FX(), st = sim && sim.exp && sim.exp.bellows;
    switch (e.type) {
      case 'expBellowsWarn': if (st) for (const u of bellowsUnits(st.src[e.i])) f.smokes(u.nx, u.ny, 1, 6, 6); break;
      case 'expBellowsGust': f.shake(2); if (st) for (const u of bellowsUnits(st.src[e.i])) { f.dots(u.nx, u.ny, 6, '#e8f4f2', 3, 18); f.smokes(u.nx + st.src[e.i].dx * 16, u.ny + st.src[e.i].dy * 16, 2, 8, 6); } break;
      case 'expBellowsFall':
        V.ghosts.push({ x: e.x, y: e.y, dx: e.dx, dy: e.dy, r: e.r, ty: e.ty, hull: e.hull, t: 0, max: 54, team: e.team });
        f.dots(e.x + e.dx * e.r, e.y + e.dy * e.r, 14, '#cfe0dc', 3, 22); f.smokes(e.x + e.dx * e.r, e.y + e.dy * e.r, 3, 8, 6); f.shake(4); break;
      case 'expBellowsMine': f.dots(e.x, e.y, 6, '#cfe0dc', 2, 14); break;
      case 'expBellowsKite': f.dots(e.x, e.y, 10, K.saffron, 3.4, 14); f.shock(e.x, e.y, 30, '255,226,160', 12); break;
      case 'expBellowsPorts': break;
      case 'expBellowsBroadside': f.shake(5); break;
      case 'expBellowsGlint': break;
      case 'expBellowsLuff': f.smokes(e.x, e.y - 30, 6, 10, 24); f.chunks(e.x, e.y - 40, 8, 4, PAPER); break;
      case 'expBellowsSnap': f.shake(8); f.dots(e.x, e.y, 18, K.cream, 5, 20); f.shock(e.x, e.y, 70, '255,236,200', 18); V.kite = { x: e.x, y: e.y, a: e.a, t: 0 }; break;
      case 'expBellowsKiteUp': f.shock(e.x - 80, e.y, 60, '242,179,61', 18); f.dots(e.x - 80, e.y, 12, K.saffron, 3, 18); break;
      case 'expBellowsAnchor': f.shake(7); f.smokes(e.x, e.y, 8, 10, 30); f.shock(e.x, e.y, 90, '205,240,240', 20); break;
      case 'expBellowsCrank': f.dots(e.x, e.y, 6, K.brass, 2.4, 14); break;
      case 'expBellowsMortar': f.smokes(e.x, e.y - 20, 4, 8, 8); f.shake(3); break;
      case 'expBellowsTear':
        f.shake(12); f.chunks(e.x, e.y - 40, 26, 6, PAPER); f.bloom(e.x, e.y, 120, 20);
        V.sail = { x: e.x, y: e.y, t: 0, hd: e.hd }; break;
      case 'expBellowsCapsize': f.shake(14); f.smokes(e.x, e.y, 16, 14, 40); f.chunks(e.x, e.y, 24, 6, [K.teal, K.tealD, K.wood, K.brass, K.cream]); break;
      case 'expBellowsDown': f.bloom(e.x, e.y, 220, 34); f.shock(e.x, e.y, 260, '205,240,240', 34); f.chunks(e.x, e.y, 30, 7, PAPER); f.smokes(e.x, e.y, 18, 16, 60); f.shake(16); break;
      case 'expBellowsBlown': V.ghosts.push({ x: e.x, y: e.y, dx: e.dx, dy: e.dy, r: e.r, ty: e.ty, hull: e.hull, t: 0, max: 60, blown: true }); f.smokes(e.x, e.y, 3, 8, 8); break;
      case 'expBellowsEscort': f.shock(e.x, e.y, 40, '205,240,240', 16); f.smokes(e.x, e.y, 4, 8, 10); break;
      case 'expBellowsJam': f.dots(e.x, e.y, 14, K.brass, 3.4, 16); f.smokes(e.x, e.y, 3, 7, 6); f.shake(4); break;
      case 'expBellowsClang': f.dots(e.x, e.y, 5, '#fff3d6', 3, 10); break;
      case 'expBossBreak': f.chunks(e.x, e.y - 40, 16, 6, PAPER); f.smokes(e.x, e.y, 10, 12, 30); break;
      case 'expBossPhase': f.shock(e.x, e.y, 160, '242,179,61', 24); break;
      default: break;
    }
  }

  // ---------- bellows on the wall: units of about 2.6 cells along the source band, skipping openings ----------
  function bellowsUnits(s) {
    if (!s) return [];
    if (s.units) return s.units;
    const vert = s.side === 'L' || s.side === 'R', n = s.n, count = Math.max(1, Math.round(n / 3.4)), out = [];
    for (let i = 0; i < count; i++) {
      const mid = s.at + (i + 0.5) * n / count;
      const ux = s.side === 'L' ? CELL * 0.5 : s.side === 'R' ? W - CELL * 0.5 : mid * CELL;
      const uy = s.side === 'T' ? CELL * 0.5 : s.side === 'B' ? H - CELL * 0.5 : mid * CELL;
      out.push({ x: ux, y: uy, vert, len: Math.min(CELL * 2.4, n / count * CELL - 10), nx: ux + s.dx * (CELL * 0.5 + 10), ny: uy + s.dy * (CELL * 0.5 + 10), cell: Math.floor(mid) });
    }
    s.units = out;
    return out;
  }
  function drawBellows(ctx, s, q, T, grid) {
    // inflate: lull rests half full, warn fills, gust empties with a pumping shiver
    const fill = q.s === 'warn' ? 0.4 + 0.6 * ease(q.w) : q.s === 'gust' ? 0.25 + 0.15 * Math.sin(T * 0.6) * q.k : q.s === 'off' ? 0.3 : 0.4;
    for (const u of bellowsUnits(s)) {
      const cx = s.side === 'L' || s.side === 'R' ? (s.side === 'L' ? 0 : COLS - 1) : u.cell, cy = s.side === 'T' || s.side === 'B' ? (s.side === 'T' ? 0 : ROWS - 1) : u.cell;
      if (grid[cy] && grid[cy][cx] !== TT.WALL) continue;
      ctx.save(); ctx.translate(u.x, u.y);
      ctx.rotate(Math.atan2(s.dy, s.dx));
      // local frame: +x points into the room, the wall runs along y
      const L = u.len, dep = 14 + 14 * fill;
      ctx.fillStyle = 'rgba(8,12,24,0.35)'; rr(ctx, -16, -L / 2 + 4, 30, L, 6); ctx.fill();
      // back board
      ctx.fillStyle = K.woodD; rr(ctx, -18, -L / 2, 12, L, 4); ctx.fill();
      ctx.fillStyle = K.wood; rr(ctx, -17, -L / 2 + 2, 9, L - 4, 3); ctx.fill();
      // pleats
      const n = 6, x0 = -8, x1 = x0 + dep;
      for (let i = 0; i < n; i++) {
        const a = x0 + (x1 - x0) * i / n, b2 = x0 + (x1 - x0) * (i + 1) / n, pinch = 3 + 2 * Math.sin(i * 1.7);
        ctx.fillStyle = i % 2 ? '#8a4f3a' : '#b56a4a';
        ctx.beginPath(); ctx.moveTo(a, -L / 2 + 3); ctx.lineTo(b2, -L / 2 + 3 + pinch); ctx.lineTo(b2, L / 2 - 3 - pinch); ctx.lineTo(a, L / 2 - 3); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(30,14,10,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(b2, -L / 2 + 3 + pinch); ctx.lineTo(b2, L / 2 - 3 - pinch); ctx.stroke();
      }
      // front board and nozzle
      ctx.fillStyle = K.woodD; rr(ctx, x1 - 2, -L / 2 + 2, 8, L - 4, 3); ctx.fill();
      ctx.fillStyle = K.wood; rr(ctx, x1 - 1, -L / 2 + 4, 5, L - 8, 2); ctx.fill();
      ctx.fillStyle = K.brassD; ctx.beginPath(); ctx.moveTo(x1 + 4, -9); ctx.lineTo(x1 + 18, -5); ctx.lineTo(x1 + 18, 5); ctx.lineTo(x1 + 4, 9); ctx.closePath(); ctx.fill();
      ctx.fillStyle = K.brass; ctx.beginPath(); ctx.moveTo(x1 + 4, -7); ctx.lineTo(x1 + 17, -4); ctx.lineTo(x1 + 17, 1); ctx.lineTo(x1 + 4, 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.ellipse(x1 + 18, 0, 2, 5, 0, 0, TAU); ctx.fill();
      // brass corner studs
      ctx.fillStyle = K.brass; for (const yy of [-L / 2 + 6, L / 2 - 6]) { ctx.beginPath(); ctx.arc(-12, yy, 2.2, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(x1 + 2, yy, 2, 0, TAU); ctx.fill(); }
      // warning: a glow at the nozzle while it fills
      if (q.s === 'warn') { ctx.fillStyle = `rgba(255,214,120,${0.2 + 0.5 * q.w * (0.6 + 0.4 * Math.sin(T * 0.4))})`; ctx.beginPath(); ctx.arc(x1 + 20, 0, 5 + 4 * q.w, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
  }

  // ---------- windsocks and pennants ----------
  function sock(ctx, x, y, sw, T, seed) {
    const lift = sw.lift, flut = Math.sin(T * (sw.gust ? 0.5 : 0.15) + seed) * (sw.gust ? 0.12 : 0.25);
    const a = lerp(Math.PI / 2 + 0.3 * Math.sin(seed), sw.a, ease(clamp(lift, 0, 1))) + flut;
    const len = 14 + 24 * lift, w0 = 6.5, w1 = 3 + 2 * lift;
    ctx.fillStyle = 'rgba(8,12,24,0.3)'; ctx.beginPath(); ctx.ellipse(x + 3, y + 4, 3, 2, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = K.woodD; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y - 14); ctx.stroke();
    const px = x, py = y - 14, ux = Math.cos(a), uy = Math.sin(a), nx = -uy, ny = ux;
    for (let i = 0; i < 4; i++) {
      const k0 = i / 4, k1 = (i + 1) / 4, wa = lerp(w0, w1, k0), wb = lerp(w0, w1, k1), sag = (1 - lift) * 6;
      const x0 = px + ux * len * k0, y0 = py + uy * len * k0 + sag * k0 * k0, x1 = px + ux * len * k1, y1 = py + uy * len * k1 + sag * k1 * k1;
      const wob = Math.sin(T * 0.6 + seed + i) * lift * 1.2;
      ctx.fillStyle = i % 2 ? K.cream : K.coral;
      ctx.beginPath(); ctx.moveTo(x0 + nx * wa, y0 + ny * wa); ctx.lineTo(x1 + nx * (wb + wob), y1 + ny * (wb + wob)); ctx.lineTo(x1 - nx * (wb - wob), y1 - ny * (wb - wob)); ctx.lineTo(x0 - nx * wa, y0 - ny * wa); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(40,20,14,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.ellipse(px, py, 1.5, w0, a, 0, TAU); ctx.stroke();
    ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(px, py, 2, 0, TAU); ctx.fill();
  }
  function pennants(ctx, x0, y0, x1, y1, sw, T, seed) {
    ctx.strokeStyle = 'rgba(40,24,18,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + 4, x1, y1); ctx.stroke();
    const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / 9));
    for (let i = 1; i < n; i++) {
      const k = i / n, x = lerp(x0, x1, k), y = lerp(y0, y1, k) + 4 * 4 * k * (1 - k) * 0.5;
      const a = lerp(Math.PI / 2, sw.a, sw.lift) + Math.sin(T * 0.5 + i + seed) * (0.15 + 0.2 * sw.lift), l = 6 + 4 * sw.lift;
      ctx.fillStyle = KITE[(i + seed) % 4];
      ctx.beginPath(); ctx.moveTo(x - Math.sin(a) * 2.5, y + Math.cos(a) * 2.5); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.lineTo(x + Math.sin(a) * 2.5, y - Math.cos(a) * 2.5); ctx.closePath(); ctx.fill();
    }
  }

  // ---------- the static floor layer: cliff edges, worn paper, grit ----------
  function drawStatic(g, sim) {
    const grid = sim.grid, pit = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && grid[y][x] === TT.PIT, floor = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && grid[y][x] === TT.FLOOR;
    // grit and fibres on the slate card
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
      if (!floor(x, y)) continue;
      for (let i = 0; i < 3; i++) {
        const h = hash(x * 3 + i, y * 7 + i), h2 = hash(y + i * 13, x + 5);
        g.fillStyle = h > 0.5 ? 'rgba(230,248,244,0.06)' : 'rgba(10,24,28,0.12)';
        g.fillRect(x * CELL + h * 36 + 2, y * CELL + h2 * 36 + 2, 1.5 + h2 * 2.5, 1.2);
      }
      if (hash(x, y) > 0.86) { g.strokeStyle = 'rgba(220,240,236,0.07)'; g.lineWidth = 1; g.beginPath(); const sx = x * CELL + 6 + hash(y, x) * 20, sy = y * CELL + 8 + hash(x + 9, y) * 20; g.moveTo(sx, sy); g.quadraticCurveTo(sx + 8, sy - 4, sx + 18, sy + 2); g.stroke(); }
    }
    // the drop: an abyss under the ridge, with far valley shapes and haze
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (!pit(x, y)) continue;
      const px = x * CELL, py = y * CELL;
      g.fillStyle = K.abyss; g.fillRect(px, py, CELL, CELL);
      g.fillStyle = 'rgba(40,74,84,0.35)';
      g.beginPath(); g.moveTo(px, py + 30 + hash(x, y) * 6);
      for (let k = 0; k <= 4; k++) g.lineTo(px + k * 10, py + 24 + Math.sin(x * 2.1 + k * 1.3 + y) * 5);
      g.lineTo(px + CELL, py + CELL); g.lineTo(px, py + CELL); g.closePath(); g.fill();
      if (hash(x + 3, y + 1) > 0.55) { g.fillStyle = 'rgba(200,225,230,0.08)'; g.beginPath(); g.ellipse(px + 10 + hash(x, y + 2) * 20, py + 12 + hash(y, x) * 14, 9, 2.5, 0, 0, TAU); g.fill(); }
    }
    // cliff faces where floor sits north of a pit, torn rims on the other sides
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (!pit(x, y)) continue;
      const px = x * CELL, py = y * CELL;
      if (floor(x, y - 1)) {
        g.fillStyle = '#2a454c'; g.fillRect(px, py, CELL, 13);
        g.fillStyle = '#1d3238'; g.fillRect(px, py + 9, CELL, 4);
        g.strokeStyle = 'rgba(10,20,24,0.55)'; g.lineWidth = 1; g.beginPath();
        for (let k = 3; k < CELL; k += 6) { const o = hash(x * 5 + k, y) * 4; g.moveTo(px + k, py + 1); g.lineTo(px + k + o - 2, py + 12); }
        g.stroke();
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px, py + 13, CELL, 5);
      }
      const rim = (x0, y0, x1, y1, ox, oy) => {
        g.fillStyle = '#e6efe9'; g.beginPath(); g.moveTo(x0, y0);
        const n = 6;
        for (let k = 1; k <= n; k++) { const t = k / n, j = (hash(x0 + k, y0 + k) - 0.5) * 3; g.lineTo(lerp(x0, x1, t) + ox * j, lerp(y0, y1, t) + oy * j); }
        g.lineTo(x1 - ox * 2, y1 - oy * 2); g.lineTo(x0 - ox * 2, y0 - oy * 2); g.closePath(); g.fill();
      };
      if (floor(x, y - 1)) rim(px, py, px + CELL, py, 0, 1);
      if (floor(x, y + 1)) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(px, py + CELL - 4, CELL, 4); rim(px, py + CELL, px + CELL, py + CELL, 0, -1); }
      if (floor(x - 1, y)) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px, py, 5, CELL); rim(px, py, px, py + CELL, 1, 0); }
      if (floor(x + 1, y)) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(px + CELL - 5, py, 5, CELL); rim(px + CELL, py, px + CELL, py + CELL, -1, 0); }
    }
    // a faint chalk hazard dash along every floor cell that faces a drop
    g.strokeStyle = 'rgba(242,179,61,0.22)'; g.lineWidth = 2; g.setLineDash && g.setLineDash([5, 6]); g.beginPath();
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
      if (!floor(x, y)) continue;
      const px = x * CELL, py = y * CELL;
      if (pit(x, y + 1)) { g.moveTo(px + 3, py + CELL - 5); g.lineTo(px + CELL - 3, py + CELL - 5); }
      if (pit(x, y - 1)) { g.moveTo(px + 3, py + 5); g.lineTo(px + CELL - 3, py + 5); }
      if (pit(x + 1, y)) { g.moveTo(px + CELL - 5, py + 3); g.lineTo(px + CELL - 5, py + CELL - 3); }
      if (pit(x - 1, y)) { g.moveTo(px + 5, py + 3); g.lineTo(px + 5, py + CELL - 3); }
    }
    g.stroke(); g.setLineDash && g.setLineDash([]);
  }

  // the lee of the planned wind, cell by cell (cached per direction set and wall layout)
  function leeCells(sim, st, plan) {
    const key = plan.map((q) => Math.round(Math.atan2(q.dy, q.dx) * 20) + ':' + (q.src ? q.src.side + q.src.at : 's')).join(',') + '|' + st.sig;
    if (V.lee && V.lee.key === key) return V.lee.cells;
    const cells = [], B = BW();
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.FLOOR) continue;
      const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
      let lee = 0, any = 0;
      for (const q of plan) {
        if (!B.inBand(q.src, x, y)) continue;
        any++;
        if (B.shelter(sim, st, x, y, q.dx, q.dy) < 0.5) lee++;
      }
      if (any && lee === any) cells.push(cx, cy);
    }
    V.lee = { key, cells };
    return cells;
  }

  // ---------- per-frame motion ----------
  function update(sim, st) {
    const T = time();
    if (V.last === T) return;
    V.last = T;
    const B = BW(), act = st.act;
    // streaks ride the wind and fade where the lee begins, so they part around walls
    if (act.length) {
      for (const a of act) {
        const n = a.k > 0.3 ? 4 : 1;
        for (let i = 0; i < n && V.streaks.length < 220; i++) {
          let x, y;
          if (a.src) { const along = rnd(a.src.lo, a.src.hi); if (a.src.dy === 0) { x = rnd(CELL, W - CELL); y = along; } else { x = along; y = rnd(CELL, H - CELL); } }
          else { x = rnd(CELL, W - CELL); y = rnd(CELL, H - CELL); }
          V.streaks.push({ x, y, len: rnd(36, 90), life: rnd(26, 46), max: 46, ph: rnd(0, TAU), w: rnd(1.1, 2.4), a: 0 });
        }
      }
      if (T % 5 === 0 && V.flyers.length < 26) {
        const a = act[(Math.random() * act.length) | 0];
        V.flyers.push({ x: a.dx > 0 ? CELL : a.dx < 0 ? W - CELL : rnd(CELL, W - CELL), y: a.dy > 0 ? CELL : a.dy < 0 ? H - CELL : rnd(CELL, H - CELL), z: rnd(8, 26), rot: rnd(0, TAU), vr: rnd(-0.3, 0.3), s: rnd(3, 7), c: PAPER[(Math.random() * PAPER.length) | 0], life: 160 });
      }
    }
    const w = { x: 0, y: 0 };
    for (const s of V.streaks) {
      B.windAt(sim, st, s.x, s.y, w);
      const l = Math.hypot(w.x, w.y);
      s.a = l;
      if (l > 0.02) { s.dx = w.x / l; s.dy = w.y / l; }
      const sp = 9 + 6 * l;
      s.x += (s.dx || 0) * sp; s.y += (s.dy || 0) * sp;
      // a wall ahead: slide around it
      const v = RY.Sim.tileAt(sim, Math.floor(s.x / CELL), Math.floor(s.y / CELL));
      if (v === TT.WALL || v === TT.BREAK) { const sg = hash(Math.floor(s.x / CELL), Math.floor(s.y / CELL)) > 0.5 ? 1 : -1; s.x += -(s.dy || 0) * 9 * sg; s.y += (s.dx || 0) * 9 * sg; s.life -= 4; }
      s.life--;
    }
    V.streaks = V.streaks.filter((s) => s.life > 0 && s.x > -40 && s.x < W + 40 && s.y > -40 && s.y < H + 40);
    for (const f of V.flyers) {
      B.windAt(sim, st, f.x, f.y, w);
      f.x += w.x * 6 + Math.sin(T * 0.1 + f.rot) * 0.6; f.y += w.y * 6 + Math.cos(T * 0.13 + f.rot) * 0.5;
      f.rot += f.vr * (0.3 + Math.hypot(w.x, w.y));
      if (Math.hypot(w.x, w.y) < 0.05) { f.z = Math.max(0, f.z - 0.4); f.life -= 2; } else f.life--;
    }
    V.flyers = V.flyers.filter((f) => f.life > 0 && f.x > -20 && f.x < W + 20 && f.y > -20 && f.y < H + 20);
    // settled scraps on the floor: seeded per room, slide in a gust, drop off edges
    const key = roomKey(sim, st).split(':').slice(0, 2).join(':');
    if (V.floorKey !== key) {
      V.floorKey = key; V.floor = [];
      for (let i = 0; i < 46; i++) {
        const cx = 1 + Math.floor(hash(i, sim.exp.ri + 1) * (COLS - 2)), cy = 1 + Math.floor(hash(sim.exp.ri + 7, i) * (ROWS - 2));
        if (sim.grid[cy][cx] !== TT.FLOOR) continue;
        V.floor.push({ x: (cx + hash(i, 3)) * CELL, y: (cy + hash(4, i)) * CELL, rot: hash(i, 9) * TAU, s: 3 + hash(9, i) * 4, c: PAPER[i % PAPER.length], drop: 0 });
      }
    }
    for (const f of V.floor) {
      if (f.drop > 0) { f.drop++; continue; }
      B.windAt(sim, st, f.x, f.y, w);
      if (Math.abs(w.x) + Math.abs(w.y) < 0.02) continue;
      const nx = f.x + w.x * 1.6, ny = f.y + w.y * 1.6, v = RY.Sim.tileAt(sim, Math.floor(nx / CELL), Math.floor(ny / CELL));
      if (v === TT.WALL || v === TT.BREAK) continue;
      f.x = nx; f.y = ny; f.rot += 0.08;
      if (v === TT.PIT) f.drop = 1;
    }
    V.floor = V.floor.filter((f) => f.drop < 40);
    // a teetering tank sheds grit over the edge
    for (let i = 0; i < st.tees.length; i += 5) if (T % 3 === 0) {
      const x = st.tees[i] + st.tees[i + 2] * 16, y = st.tees[i + 1] + st.tees[i + 3] * 16;
      FX().dots(x, y, 2, '#cfe0dc', 1.6, 16);
    }
    for (const g of V.ghosts) g.t++;
    V.ghosts = V.ghosts.filter((g) => g.t < g.max);
  }

  // ---------- layers ----------
  function drawFloor(ctx, sim, st) {
    stamp(ctx, roomKey(sim, st), (g) => drawStatic(g, sim));
    const plan = planned(st);
    if (plan.length) {
      // the lee: a calmer, darker patch behind walls, fading in while the bellows fill
      const cells = leeCells(sim, st, plan), k = Math.max(...plan.map((q) => (q.gust ? 1 : q.w)));
      ctx.fillStyle = `rgba(12,30,36,${0.24 * k})`;
      for (let i = 0; i < cells.length; i += 2) rr(ctx, cells[i] * CELL + 2, cells[i + 1] * CELL + 2, CELL - 4, CELL - 4, 8), ctx.fill();
      ctx.strokeStyle = `rgba(160,230,220,${0.16 * k})`; ctx.lineWidth = 1;
      for (let i = 0; i < cells.length; i += 2) { const x = cells[i] * CELL + CELL / 2, y = cells[i + 1] * CELL + CELL / 2; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.stroke(); }
    }
    for (const f of V.floor) {
      const a = f.drop ? 1 - f.drop / 40 : 1, s = f.s * (f.drop ? 1 - f.drop / 50 : 1);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(f.x, f.y + (f.drop ? f.drop * 0.6 : 0)); ctx.rotate(f.rot);
      ctx.fillStyle = 'rgba(8,12,24,0.25)'; ctx.fillRect(-s + 1, -s * 0.6 + 2, s * 2, s * 1.2);
      ctx.fillStyle = f.c; ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
      ctx.restore();
    }
  }

  function drawWalls(ctx, sim, st) {
    const T = time(), sw = sockWind(st), B = BW();
    // card windbreaks: slatted card panels with posts and a pennant line
    const set = new Set();
    for (const [cx, cy] of st.breaks) if (sim.grid[cy][cx] === TT.WALL) set.add(cy * COLS + cx);
    for (const k of set) {
      const cx = k % COLS, cy = (k / COLS) | 0, px = cx * CELL, py = cy * CELL;
      ctx.fillStyle = '#c9b890'; rr(ctx, px + 1, py - 4, CELL - 2, CELL - 2, 3); ctx.fill();
      ctx.fillStyle = '#efe3c4'; rr(ctx, px + 3, py - 3, CELL - 6, CELL - 8, 2); ctx.fill();
      ctx.strokeStyle = 'rgba(120,96,60,0.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let i = 1; i < 5; i++) { ctx.moveTo(px + 3 + i * (CELL - 6) / 5, py - 2); ctx.lineTo(px + 3 + i * (CELL - 6) / 5, py + CELL - 12); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(232,102,74,0.7)'; ctx.setLineDash && ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(px + 5, py + 1); ctx.lineTo(px + CELL - 5, py + 1); ctx.stroke(); ctx.setLineDash && ctx.setLineDash([]);
      const right = set.has(k + 1), down = set.has(k + COLS);
      ctx.fillStyle = K.woodD;
      for (const [x, y] of [[px + 3, py - 3], [px + CELL - 3, py - 3]]) { ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fill(); }
      if (right) pennants(ctx, px + CELL / 2, py - 6, px + CELL * 1.5, py - 6, sw, T, cx + cy);
      if (down) pennants(ctx, px + CELL / 2, py - 6, px + CELL / 2, py + CELL - 6, sw, T, cx * 3 + cy);
    }
    // bellows in the border walls
    for (let i = 0; i < st.src.length; i++) drawBellows(ctx, st.src[i], B.srcState(st, i), T, sim.grid);
    // windsocks: one on the first cell of every windbreak run, and on the four inner corners
    const socks = [[CELL + 6, CELL + 4], [W - CELL - 6, CELL + 4], [CELL + 6, H - CELL - 2], [W - CELL - 6, H - CELL - 2]];
    for (const k of set) if (!set.has(k - 1) && !set.has(k - COLS)) socks.push([(k % COLS) * CELL + 8, ((k / COLS) | 0) * CELL - 2]);
    socks.forEach(([x, y], i) => { if (sim.grid[Math.floor(y / CELL)] && sim.grid[Math.floor(y / CELL)][Math.floor(x / CELL)] !== TT.PIT) sock(ctx, x, y, sw, T, i * 1.7); });
  }

  function drawAbove(ctx, sim, st) {
    const T = time();
    // streaks: thin airy strokes with a slight wave
    ctx.lineCap = 'round';
    for (const s of V.streaks) {
      if (!s.dx && !s.dy) continue;
      const a = Math.min(1, s.life / 10, (s.max - s.life) / 8 + 0.2) * Math.min(1, s.a * 1.4);
      if (a < 0.03) continue;
      const nx = -s.dy, ny = s.dx, wv = Math.sin(T * 0.25 + s.ph) * 3;
      ctx.strokeStyle = `rgba(8,20,26,${0.22 * a})`; ctx.lineWidth = s.w + 1;
      ctx.beginPath(); ctx.moveTo(s.x - s.dx * s.len + 2, s.y - s.dy * s.len + 4);
      ctx.quadraticCurveTo(s.x - s.dx * s.len * 0.5 + nx * wv + 2, s.y - s.dy * s.len * 0.5 + ny * wv + 4, s.x + 2, s.y + 4); ctx.stroke();
      ctx.strokeStyle = `rgba(236,248,246,${0.62 * a})`; ctx.lineWidth = s.w;
      ctx.beginPath(); ctx.moveTo(s.x - s.dx * s.len, s.y - s.dy * s.len);
      ctx.quadraticCurveTo(s.x - s.dx * s.len * 0.5 + nx * wv, s.y - s.dy * s.len * 0.5 + ny * wv, s.x, s.y); ctx.stroke();
    }
    // flying scraps with their shadows
    for (const f of V.flyers) {
      const a = Math.min(1, f.life / 30);
      ctx.save(); ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(8,12,24,0.22)'; ctx.beginPath(); ctx.ellipse(f.x + f.z * 0.3, f.y + f.z * 0.6, f.s, f.s * 0.5, 0, 0, TAU); ctx.fill();
      ctx.translate(f.x, f.y - f.z * 0.4); ctx.rotate(f.rot); ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.sin(f.rot * 2)));
      ctx.fillStyle = f.c; ctx.fillRect(-f.s, -f.s * 0.6, f.s * 2, f.s * 1.2);
      ctx.restore();
    }
    // teetering: the edge cracks under the treads (amber, then red)
    for (let i = 0; i < st.tees.length; i += 5) {
      const x = st.tees[i], y = st.tees[i + 1], nx = st.tees[i + 2], ny = st.tees[i + 3], k = clamp(st.tees[i + 4], 0, 1), a = Math.atan2(ny, nx);
      const ex = x + nx * 18, ey = y + ny * 18, hot = k > 0.6;
      ctx.strokeStyle = hot ? `rgba(255,80,60,${0.6 + 0.4 * Math.sin(T * 0.9)})` : 'rgba(255,196,90,0.85)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 20, a - 0.7, a + 0.7); ctx.stroke();
      ctx.strokeStyle = 'rgba(20,14,10,0.7)'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let j = -2; j <= 2; j++) { const b = a + j * 0.25; ctx.moveTo(x + Math.cos(b) * 14, y + Math.sin(b) * 14); ctx.lineTo(ex + Math.cos(b) * (6 + 8 * k), ey + Math.sin(b) * (6 + 8 * k)); }
      ctx.stroke();
    }
    // tanks going over the edge: they tip, shrink into the drop and darken
    for (const g of V.ghosts) {
      const k = g.t / g.max, def = RY.TANKS[g.ty] || RY.TANKS.drifter;
      const d = g.blown ? k * 160 : 10 + k * 26, sc = g.blown ? 1 - k * 0.5 : 1 - ease(k) * 0.7;
      ctx.save(); ctx.globalAlpha = 1 - k * (g.blown ? 1 : 0.85);
      ctx.translate(g.x + g.dx * d, g.y + g.dy * d + (g.blown ? -Math.sin(k * Math.PI) * 30 : k * 10)); ctx.rotate(g.hull + k * (g.blown ? 6 : 2.2)); ctx.scale(sc, sc * (g.blown ? 1 : 1 - k * 0.5));
      R().drawTank(ctx, { x: 0, y: 0, r: g.r, hull: 0, turret: 0.4, def, type: g.ty, recoil: 0, tread: 0, hp: 1, maxHp: 1, alive: true, level: 1, vis: 1, id: -1, noShadow: true });
      if (!g.blown) { ctx.fillStyle = `rgba(8,14,20,${0.6 * k})`; ctx.beginPath(); ctx.arc(0, 0, g.r * 1.3, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
  }

  // ---------- HUD: the gust gauge (a dial pointing downwind, a ring timing the cycle) ----------
  function drawHud(ctx, sim, st) {
    if (!st.src.length && !st.storm) return;
    const B = BW(), T = time(), x = 214, y = 24;
    let best = null;
    for (let i = 0; i < st.src.length; i++) { const q = B.srcState(st, i); if (q.s === 'off') continue; const rank = q.s === 'gust' ? -1 : q.toGust; if (!best || rank < best.rank) best = { rank, q, s: st.src[i] }; }
    const storm = !!st.storm, q = best && best.q, a = storm ? st.storm.a : best ? Math.atan2(best.s.dy, best.s.dx) : -Math.PI / 2;
    ctx.fillStyle = 'rgba(243,232,201,0.08)'; ctx.beginPath(); ctx.arc(x, y, 16, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(243,232,201,0.22)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 16, 0, TAU); ctx.stroke();
    let f = 0, col = 'rgba(243,232,201,0.5)', label = 'CALM';
    if (storm) { f = 1; col = K.coral; label = 'STORM'; }
    else if (q && q.s === 'gust') { f = 1; col = K.coral; label = 'GUST'; }
    else if (q && q.s === 'warn') { f = q.w; col = K.saffron; label = 'GUST IN ' + Math.ceil(q.toGust / 60); }
    else if (q) { f = clamp(1 - q.toGust / (st.cycle || 1), 0, 1) * 0.7; }
    if (f > 0) { ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(x, y, 16, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke(); }
    for (let i = 0; i < 8; i++) { const b = i * TAU / 8; ctx.fillStyle = 'rgba(243,232,201,0.35)'; ctx.fillRect(x + Math.cos(b) * 11 - 1, y + Math.sin(b) * 11 - 1, 2, 2); }
    const live = storm || (q && q.s !== 'lull');
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = live ? col : 'rgba(243,232,201,0.4)';
    ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5); ctx.closePath(); ctx.fill();
    ctx.restore();
    R().text(ctx, label, x + 24, 29, { size: 12, color: live ? col : 'rgba(243,232,201,0.55)' });
    if (q && q.s === 'warn' && Math.floor(T / 8) % 2) { ctx.strokeStyle = 'rgba(242,179,61,0.5)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, 20, 0, TAU); ctx.stroke(); }
  }

  // the storm: cloud shadows racing downwind over the arena
  function drawMask(ctx, sim, st) {
    if (!st.storm) { V.cloudK = Math.max(0, (V.cloudK || 0) - 0.02); if (!V.cloudK) return; }
    else V.cloudK = Math.min(1, (V.cloudK || 0) + 0.02);
    const T = time(), a = st.storm ? st.storm.a : V.cloudA || 0, dx = Math.cos(a), dy = Math.sin(a);
    V.cloudA = a;
    if (!V.clouds) V.clouds = Array.from({ length: 7 }, (_, i) => ({ x: hash(i, 1) * W, y: hash(2, i) * H, r: 90 + hash(i, 5) * 90 }));
    ctx.save();
    ctx.fillStyle = `rgba(6,14,22,${0.1 * V.cloudK})`; ctx.fillRect(0, 0, W, H);
    for (const c of V.clouds) {
      c.x += dx * 2.2; c.y += dy * 2.2;
      if (c.x < -c.r * 1.6) c.x += W + c.r * 3; if (c.x > W + c.r * 1.6) c.x -= W + c.r * 3;
      if (c.y < -c.r * 1.6) c.y += H + c.r * 3; if (c.y > H + c.r * 1.6) c.y -= H + c.r * 3;
      ctx.fillStyle = `rgba(6,14,22,${0.09 * V.cloudK})`;
      for (const [ox, oy, k] of [[0, 0, 1], [c.r * 0.5, c.r * 0.15, 0.7], [-c.r * 0.45, c.r * 0.2, 0.65]]) { ctx.beginPath(); ctx.ellipse(c.x + ox, c.y + oy, c.r * k, c.r * 0.55 * k, a, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }

  function reset() { V.clouds = null; V.cloudK = 0; V.streaks = []; V.flyers = []; V.ghosts = []; V.floor = []; V.floorKey = ''; V.layers = {}; V.lee = null; V.sail = null; V.kite = null; V.last = -1; }

  // ================================================================ the Gale Baron
  const BBc = () => BW().BB;
  // the hull in local space (+x the bow), drawn as layered card on brass-trimmed teal
  function hullPath(ctx, s) {
    ctx.beginPath();
    ctx.moveTo(48 * s, 0);
    ctx.bezierCurveTo(38 * s, -16 * s, 18 * s, -25 * s, -6 * s, -25 * s);
    ctx.lineTo(-34 * s, -24 * s); ctx.quadraticCurveTo(-44 * s, -22 * s, -44 * s, -12 * s); ctx.lineTo(-44 * s, 12 * s); ctx.quadraticCurveTo(-44 * s, 22 * s, -34 * s, 24 * s);
    ctx.lineTo(-6 * s, 25 * s); ctx.bezierCurveTo(18 * s, 25 * s, 38 * s, 16 * s, 48 * s, 0);
    ctx.closePath();
  }
  function drawHull(ctx, b, T, o) {
    const s = 1, tread = (o.tread || 0);
    // treads
    for (const sg of [-1, 1]) {
      ctx.fillStyle = '#1b2228'; rr(ctx, -40, sg * 22 - 7, 80, 14, 6); ctx.fill();
      ctx.fillStyle = '#3b4650';
      for (let x = -38 + (tread % 7); x < 38; x += 7) ctx.fillRect(x, sg * 22 - 5, 2.2, 10);
    }
    // outriggers: struts and floats
    for (const sg of [-1, 1]) {
      ctx.strokeStyle = K.woodD; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.moveTo(-14, sg * 18); ctx.lineTo(-10, sg * 42); ctx.moveTo(14, sg * 18); ctx.lineTo(10, sg * 42); ctx.stroke();
      ctx.fillStyle = 'rgba(8,12,24,0.3)'; ctx.beginPath(); ctx.ellipse(2, sg * 44 + 3, 26, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = K.creamD; ctx.beginPath(); ctx.ellipse(0, sg * 43, 26, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = K.cream; ctx.beginPath(); ctx.ellipse(0, sg * 42, 24, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = K.coral; ctx.fillRect(-6, sg * 42 - 5, 4, 10); ctx.fillRect(8, sg * 42 - 5, 4, 10);
    }
    // hull: dark base, deck, planks, brass rim
    ctx.save(); ctx.translate(0, 3); hullPath(ctx, 1.02); ctx.fillStyle = 'rgba(8,12,24,0.4)'; ctx.fill(); ctx.restore();
    hullPath(ctx, 1); ctx.fillStyle = K.tealD; ctx.fill();
    ctx.save(); ctx.translate(0, -2); hullPath(ctx, 0.92); ctx.fillStyle = K.teal; ctx.fill();
    ctx.clip();
    ctx.strokeStyle = 'rgba(120,180,190,0.35)'; ctx.lineWidth = 1;
    for (let y = -20; y <= 20; y += 6.5) { ctx.beginPath(); ctx.moveTo(-44, y); ctx.lineTo(48, y); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(10,30,36,0.5)';
    for (let i = 0; i < 9; i++) { const x = -40 + i * 11 + ((i * 7) % 5), y = -20 + (i % 6) * 6.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 6.5); ctx.stroke(); }
    ctx.restore();
    ctx.save(); ctx.translate(0, -2); hullPath(ctx, 0.92); ctx.strokeStyle = K.brass; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
    // a patch of cream card riveted on the stern
    ctx.fillStyle = K.creamD; rr(ctx, -40, -9, 10, 16, 2); ctx.fill(); ctx.fillStyle = K.brassD; for (const yy of [-7, 5]) { ctx.beginPath(); ctx.arc(-35, yy, 1.2, 0, TAU); ctx.fill(); }
    // gunports
    const glow = b.ports > 0 ? 1 - b.ports / BBc().ports : 0;
    for (const sg of [-1, 1]) for (const x of [-24, 0, 24]) {
      ctx.fillStyle = '#0f1a1e'; rr(ctx, x - 4, sg * 22 - 3, 8, 6, 1.5); ctx.fill();
      if (glow > 0) { ctx.fillStyle = `rgba(255,${Math.round(200 - 120 * glow)},80,${0.4 + 0.6 * glow})`; rr(ctx, x - 3, sg * 22 - 2, 6, 4, 1); ctx.fill(); ctx.fillStyle = `rgba(255,180,90,${0.25 * glow})`; ctx.beginPath(); ctx.arc(x, sg * 26, 8 + 6 * glow, 0, TAU); ctx.fill(); }
    }
    // anchor winch on the bow: brass drum, ratchet spokes; open and glowing while it hauls
    const wo = b.winch && !o.dead, spin = wo ? T * 0.35 : 0;
    ctx.fillStyle = K.woodD; rr(ctx, 34, -11, 10, 22, 3); ctx.fill();
    ctx.fillStyle = wo ? '#ffcf6a' : K.brassD; rr(ctx, 35, -9, 8, 18, 3); ctx.fill();
    ctx.strokeStyle = wo ? '#7a3a10' : 'rgba(40,24,10,0.6)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (let i = 0; i < 5; i++) { const yy = -8 + ((i * 4 + spin * 6) % 18); ctx.moveTo(35, yy); ctx.lineTo(43, yy); } ctx.stroke();
    if (wo) {
      const p = 0.6 + 0.4 * Math.sin(T * 0.5);
      ctx.fillStyle = `rgba(255,214,120,${0.35 * p})`; ctx.beginPath(); ctx.arc(BBc().winch, 0, 15, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,240,190,${0.8 * p})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(BBc().winch, 0, BBc().winchR, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,190,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a2 = spin + i * TAU / 6; ctx.moveTo(BBc().winch + Math.cos(a2) * 4, Math.sin(a2) * 4); ctx.lineTo(BBc().winch + Math.cos(a2) * 9, Math.sin(a2) * 9); }
      ctx.stroke();
    }
    // deck gun (absolute aim)
    const ga = (b.gun || 0) - (b.hd || 0);
    ctx.save(); ctx.translate(18, 0); ctx.rotate(ga);
    ctx.fillStyle = K.ink; rr(ctx, 0, -3.5, 28, 7, 2); ctx.fill();
    ctx.fillStyle = K.brassD; ctx.fillRect(25, -4.5, 4, 9);
    ctx.restore();
    ctx.fillStyle = K.brassD; ctx.beginPath(); ctx.arc(18, 0, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(17, -1, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.beginPath(); ctx.arc(15.5, -2.5, 3, 0, TAU); ctx.fill();
    if (b.glint > 0) { const k = 1 - b.glint / BBc().gunWarn, gx = 18 + Math.cos(ga) * 30, gy = Math.sin(ga) * 30; ctx.fillStyle = `rgba(255,246,200,${0.3 + 0.7 * k})`; ctx.beginPath(); ctx.arc(gx, gy, 3 + 5 * k, 0, TAU); ctx.fill(); }
    // mast foot
    ctx.fillStyle = K.woodD; ctx.beginPath(); ctx.arc(-4, 0, 6.5, 0, TAU); ctx.fill();
    ctx.fillStyle = K.wood; ctx.beginPath(); ctx.arc(-4.5, -0.5, 4.5, 0, TAU); ctx.fill();
  }
  // the sail stands up off the deck (drawn upright on screen like the diorama walls), bellied by the wind, patched kite panels
  function drawSail(ctx, b, T, wind, o) {
    const fill = clamp(b.sail == null ? 0.5 : b.sail, 0, 1), mx = b.x + Math.cos(b.hd) * -4, my = b.y + Math.sin(b.hd) * -4;
    const span = 18 + 44 * Math.abs(Math.cos(b.hd)), hgt = 74 * (o.h == null ? 1 : o.h), belly = (wind.x * 26 + (Math.cos(b.hd) > 0 ? 6 : -6)) * fill + Math.sin(T * 0.2) * 2 * (1 - fill);
    const lx = mx - span / 2, rx = mx + span / 2, top = my - hgt, bot = my - 10;
    // mast
    ctx.strokeStyle = K.woodD; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx, top - 8); ctx.stroke();
    ctx.strokeStyle = K.wood; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx - 0.5, my); ctx.lineTo(mx - 0.5, top - 8); ctx.stroke();
    // shadow of the sail on the deck
    ctx.fillStyle = 'rgba(8,12,24,0.18)'; ctx.beginPath(); ctx.ellipse(mx + belly * 0.4 + 10, my + 6, span * 0.6, 7, 0, 0, TAU); ctx.fill();
    // panels: 2 x 3, each a quad bent by the belly
    const at = (u, v) => [lerp(lx, rx, u) + belly * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.sin(Math.PI * u)), lerp(top, bot, v) + (v > 0.98 ? 0 : Math.sin(Math.PI * u) * 4 * fill)];
    const torn = o.torn || 0;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 3; j++) {
      if (torn && i === 1 && j === 0) continue;
      const u0 = i / 2, u1 = (i + 1) / 2, v0 = j / 3, v1 = (j + 1) / 3;
      const p = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
      ctx.fillStyle = KITE[(i + j * 2) % 4];
      ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let k = 1; k < 4; k++) ctx.lineTo(p[k][0], p[k][1]); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,30,20,0.55)'; ctx.lineWidth = 1; ctx.stroke();
    }
    // a hanging torn flap after the first barrier
    if (torn) {
      const a = at(0.5, 0), b2 = at(1, 0), f = Math.sin(T * 0.4) * 6;
      ctx.fillStyle = K.creamD; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b2[0], b2[1]); ctx.lineTo(b2[0] + f, b2[1] + 22); ctx.lineTo(a[0] + f * 0.5 + 6, a[1] + 14); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,30,20,0.5)'; ctx.stroke();
    }
    // patches with stitches
    for (const [u, v, c] of [[0.3, 0.55, K.cream], [0.72, 0.28, K.plum]]) {
      if (torn && u > 0.5 && v < 0.34) continue;
      const [px, py] = at(u, v);
      ctx.fillStyle = c; ctx.fillRect(px - 5, py - 5, 10, 9);
      ctx.strokeStyle = 'rgba(30,20,14,0.7)'; ctx.setLineDash && ctx.setLineDash([2, 2]); ctx.strokeRect(px - 5, py - 5, 10, 9); ctx.setLineDash && ctx.setLineDash([]);
    }
    // boom and yard
    ctx.strokeStyle = K.woodD; ctx.lineWidth = 2.5; ctx.beginPath(); const t0 = at(0, 0), t1 = at(1, 0); ctx.moveTo(t0[0] - 3, t0[1]); ctx.lineTo(t1[0] + 3, t1[1]); ctx.stroke();
    const b0 = at(0, 1), b1 = at(1, 1); ctx.beginPath(); ctx.moveTo(b0[0] - 3, b0[1]); ctx.lineTo(b1[0] + 3, b1[1]); ctx.stroke();
    // pennant from the masthead, streaming downwind
    const wa = Math.hypot(wind.x, wind.y) > 0.05 ? Math.atan2(wind.y, wind.x) : Math.PI / 2 + 0.4, pl = 16 + 14 * Math.min(1, Math.hypot(wind.x, wind.y) + 0.2);
    const tip = [mx + Math.cos(wa) * pl, top - 8 + Math.sin(wa) * pl * 0.5 + Math.sin(T * 0.5) * 2];
    ctx.fillStyle = K.coral; ctx.beginPath(); ctx.moveTo(mx, top - 12); ctx.lineTo(tip[0], tip[1]); ctx.lineTo(mx, top - 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(mx, top - 9, 2.6, 0, TAU); ctx.fill();
  }
  // the kite shield: a big diamond of kite panels with spars, a ribbon tail and a sagging tether to the bow
  function drawKite(ctx, cx, cy, a, T, o) {
    const along = 26, across = BBc().kite.half + 2, flash = o.flash || 0;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
    // tail ribbons trail away from the hull
    ctx.strokeStyle = 'rgba(60,30,20,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(along, 0);
    for (let i = 1; i <= 6; i++) ctx.lineTo(along + i * 9, Math.sin(T * 0.3 + i) * 5 * i / 6);
    ctx.stroke();
    for (let i = 1; i <= 6; i++) { const x = along + i * 9, y = Math.sin(T * 0.3 + i) * 5 * i / 6; ctx.fillStyle = KITE[i % 4]; ctx.beginPath(); ctx.moveTo(x, y - 3); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 3); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.fill(); }
    // diamond (near point toward the hull)
    const pts = [[-along, 0], [0, -across], [along * 0.7, 0], [0, across]];
    const quads = [[0, 1], [1, 2], [2, 3], [3, 0]];
    quads.forEach(([i, j], k) => { ctx.fillStyle = KITE[k]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(pts[i][0], pts[i][1]); ctx.lineTo(pts[j][0], pts[j][1]); ctx.closePath(); ctx.fill(); });
    ctx.strokeStyle = K.woodD; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-along, 0); ctx.lineTo(along * 0.7, 0); ctx.moveTo(0, -across); ctx.lineTo(0, across); ctx.stroke();
    ctx.strokeStyle = flash > 0 ? `rgba(255,246,210,${0.5 + 0.5 * flash})` : 'rgba(60,30,20,0.7)'; ctx.lineWidth = flash > 0 ? 3 : 1.4;
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.stroke();
    // the shield face: the line that turns shells
    ctx.strokeStyle = `rgba(255,236,170,${0.35 + 0.25 * Math.sin(T * 0.3)})`; ctx.lineWidth = 2; ctx.setLineDash && ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(-2, -across + 2); ctx.lineTo(-2, across - 2); ctx.stroke(); ctx.setLineDash && ctx.setLineDash([]);
    ctx.fillStyle = K.cream; ctx.fillRect(-8, -12, 8, 8); ctx.strokeStyle = 'rgba(30,20,14,0.6)'; ctx.setLineDash && ctx.setLineDash([2, 2]); ctx.strokeRect(-8, -12, 8, 8); ctx.setLineDash && ctx.setLineDash([]);
    ctx.restore();
  }

  function bossWind(sim, b) {
    const st = sim.exp.bellows, w = { x: 0, y: 0 };
    if (st) for (const a of st.act) { w.x += a.dx * a.k; w.y += a.dy * a.k; }
    return w;
  }
  // the floor layer under the tanks: compass rose (storm), course line (ride), shadows, anchor and chain
  function drawBoss(ctx, sim, b) {
    const T = time(), st = sim.exp.bellows, B = BBc();
    if (b.mode === 'storm' || b.mode === 'sail') {
      const k = b.mode === 'sail' ? clamp(1 - b.trans / 170, 0, 1) : 1, cx = 520, cy = 320, r0 = 150;
      ctx.save(); ctx.globalAlpha = 0.85 * k;
      ctx.fillStyle = 'rgba(230,246,240,0.05)'; ctx.beginPath(); ctx.arc(cx, cy, r0, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(230,246,240,0.22)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, r0, 0, TAU); ctx.stroke();
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, r0 - 14, 0, TAU); ctx.stroke();
      for (let i = 0; i < 32; i++) { const a = i * TAU / 32, l = i % 8 === 0 ? 14 : i % 4 === 0 ? 9 : 5; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); ctx.lineTo(cx + Math.cos(a) * (r0 - l), cy + Math.sin(a) * (r0 - l)); ctx.stroke(); }
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8 - Math.PI / 2, l = i % 2 ? r0 * 0.55 : r0 * 0.88, w = i % 2 ? 9 : 14;
        ctx.fillStyle = i % 2 ? 'rgba(140,203,217,0.22)' : 'rgba(244,236,216,0.22)';
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); ctx.lineTo(cx + Math.cos(a + Math.PI / 2) * w, cy + Math.sin(a + Math.PI / 2) * w); ctx.lineTo(cx, cy); ctx.lineTo(cx + Math.cos(a - Math.PI / 2) * w, cy + Math.sin(a - Math.PI / 2) * w); ctx.closePath(); ctx.fill();
      }
      if (st && st.storm) {
        // the needle: where the storm blows now, and a faint arc of where it is turning
        const a = st.storm.a;
        ctx.strokeStyle = 'rgba(232,102,74,0.5)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(cx, cy, r0 + 8, a, a + 1.1); ctx.stroke();
        ctx.fillStyle = 'rgba(232,102,74,0.85)';
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (r0 + 22), cy + Math.sin(a) * (r0 + 22)); ctx.lineTo(cx + Math.cos(a + 0.09) * (r0 + 2), cy + Math.sin(a + 0.09) * (r0 + 2)); ctx.lineTo(cx + Math.cos(a - 0.09) * (r0 + 2), cy + Math.sin(a - 0.09) * (r0 + 2)); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // anchor and chain
      if (b.mode === 'storm' && b.state === 'fight') {
        const ax = b.haul ? null : null;
        const tgt = b.haul ? [b.x + Math.cos(b.hd) * (60 - 40 * b.haul.k), b.y + Math.sin(b.hd) * (60 - 40 * b.haul.k)] : [b.x + Math.cos(b.hd) * 62, b.y + Math.sin(b.hd) * 62];
        const w0 = RY.Bellows.winchAt(b);
        ctx.strokeStyle = 'rgba(30,30,34,0.85)'; ctx.lineWidth = 2;
        const n = 9;
        for (let i = 0; i < n; i++) { const k2 = i / n, x = lerp(w0.x, tgt[0], k2), y = lerp(w0.y, tgt[1], k2) + Math.sin(k2 * Math.PI) * 4; ctx.beginPath(); ctx.ellipse(x, y, 2.6, 1.6, b.hd + (i % 2) * 1.5, 0, TAU); ctx.stroke(); }
        drawAnchor(ctx, tgt[0], tgt[1], b.hd, ax);
      }
    }
    // the course: a dashed line down the lane while the next gust is called
    if (b.mode === 'ride' && b.state === 'fight' && st) {
      const L = RY.Bellows.lead(st);
      if (L && L.q.s !== 'lull' && L.q.s !== 'off') {
        const stop = L.s.dx > 0 ? B.xr : B.xl, k = L.q.s === 'warn' ? L.q.w : 1;
        ctx.strokeStyle = `rgba(242,179,61,${0.25 + 0.35 * k})`; ctx.lineWidth = 3; ctx.setLineDash && ctx.setLineDash([10, 9]); ctx.lineDashOffset = -T * 1.5 * L.s.dx;
        for (const off of [-24, 24]) { ctx.beginPath(); ctx.moveTo(b.x, b.y + off); ctx.lineTo(stop + L.s.dx * 44, b.y + off); ctx.stroke(); }
        ctx.setLineDash && ctx.setLineDash([]); ctx.lineDashOffset = 0;
      }
      if (b.sp > 1) {
        ctx.strokeStyle = 'rgba(232,246,244,0.25)'; ctx.lineWidth = 2;
        for (const off of [-30, -10, 10, 30]) { ctx.beginPath(); ctx.moveTo(b.x - Math.cos(b.hd) * 44, b.y + off); ctx.lineTo(b.x - Math.cos(b.hd) * (44 + 20 * b.sp), b.y + off * 1.2); ctx.stroke(); }
      }
    }
    // kite shadow and tether shadow
    const k = RY.Bellows.kiteSeg(b);
    if (k) {
      ctx.strokeStyle = 'rgba(8,12,24,0.22)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(k.x0 + 6, k.y0 + 10); ctx.lineTo(k.x1 + 6, k.y1 + 10); ctx.stroke();
    }
  }
  function drawAnchor(ctx, x, y, a) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.ellipse(3, 4, 12, 9, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#2b2f36'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.moveTo(8, -9); ctx.quadraticCurveTo(14, 0, 8, 9); ctx.stroke();
    ctx.strokeStyle = '#59606b'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
    ctx.fillStyle = '#2b2f36'; ctx.beginPath(); ctx.arc(-9, 0, 3, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawBossAbove(ctx, sim, b) {
    const T = time(), w = bossWind(sim, b), B = BBc();
    if (b.state === 'dead' && !(V.sail)) return;
    const dying = b.state === 'dying' || b.state === 'dead', dk = dying ? clamp(((b.dieT || 0) - 60) / 110, 0, 1) : 0;
    // tether and kite
    const k = RY.Bellows.kiteSeg(b);
    if (k || (b.mode === 'kite' && b.kiteT > 0 && b.state === 'fight')) {
      const kk = k ? 1 : clamp(b.kiteT / 30, 0, 1), ka = b.ka, L = B.kite.len * kk;
      const cx = b.x + Math.cos(ka) * L, cy = b.y + Math.sin(ka) * L, bx = b.x + Math.cos(b.hd) * 40, by = b.y + Math.sin(b.hd) * 40;
      ctx.strokeStyle = 'rgba(60,40,30,0.85)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo((bx + cx) / 2 + 6, (by + cy) / 2 + 8, cx - Math.cos(ka) * 24, cy - Math.sin(ka) * 24); ctx.stroke();
      ctx.save(); ctx.translate(cx, cy); ctx.scale(kk, kk); ctx.translate(-cx, -cy);
      drawKite(ctx, cx, cy, ka, T, { flash: (b.kiteHit || 0) / 12 });
      ctx.restore();
    }
    // the snapped kite tumbling away downwind
    if (b.snap && b.snap.t > 0 && b.snap.t < 150) {
      const s = b.snap, kk = s.t / 150, x = s.x + s.t * 2.2 * Math.cos(s.a) - s.t * 0.6, y = s.y - s.t * 1.4 - Math.sin(s.t * 0.05) * 20;
      ctx.save(); ctx.globalAlpha = 1 - kk; ctx.translate(x, y); ctx.scale(1 + kk * 0.8, 1 + kk * 0.8); ctx.translate(-x, -y);
      drawKite(ctx, x, y, s.a + s.t * 0.09, T, {});
      ctx.restore();
    }
    // the hull (capsizing at the end: the beam squeezes, the keel turns up, it sinks into the haze)
    const roll = dk * Math.PI, sq = Math.cos(roll);
    ctx.save();
    ctx.translate(b.x + (dying ? Math.sin(dk * 3) * 10 : 0), b.y + dk * 10);
    ctx.globalAlpha = dying ? 1 - clamp((dk - 0.7) / 0.3, 0, 1) : 1;
    ctx.rotate(b.hd + (b.stun > 0 ? Math.sin(T * 0.8) * 0.04 : 0));
    ctx.fillStyle = 'rgba(8,12,24,0.32)'; ctx.beginPath(); ctx.ellipse(6, 8, 52, 34 * Math.max(0.3, Math.abs(sq)), 0, 0, TAU); ctx.fill();
    ctx.scale(1, Math.max(0.05, Math.abs(sq)) * (sq < 0 ? -1 : 1));
    if (sq >= 0) drawHull(ctx, b, T, { tread: (b.t || 0) * (b.sp || 0) * 0.6, dead: dying });
    else {
      // the underside: dark keel planks and barnacled patches
      hullPath(ctx, 1); ctx.fillStyle = '#1d2a2e'; ctx.fill();
      ctx.save(); hullPath(ctx, 1); ctx.clip();
      ctx.strokeStyle = 'rgba(160,140,110,0.35)'; ctx.lineWidth = 1.2; for (let y = -22; y <= 22; y += 7) { ctx.beginPath(); ctx.moveTo(-44, y); ctx.lineTo(48, y); ctx.stroke(); }
      ctx.fillStyle = K.woodD; rr(ctx, -44, -4, 92, 8, 3); ctx.fill();
      ctx.fillStyle = 'rgba(244,236,216,0.5)'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(-34 + i * 9, ((i * 13) % 30) - 15, 1.8, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
    if (b.hitT > 0 && !dying) { hullPath(ctx, 1); ctx.fillStyle = `rgba(255,255,255,${b.hitT / 18})`; ctx.fill(); }
    ctx.restore();
    // the sail (gone once it tears free)
    if (!dying) drawSail(ctx, b, T, w, { torn: b.phase >= 2 ? 1 : 0, h: b.mode === 'storm' ? 0.72 : 1 });
    if (b.stun > 0) { for (let i = 0; i < 4; i++) { const a = T * 0.2 + i * TAU / 4; ctx.fillStyle = 'rgba(255,240,190,0.9)'; ctx.fillRect(b.x + Math.cos(a) * 30 - 2, b.y - 50 + Math.sin(a) * 8 - 2, 4, 4); } }
    // the torn sail flying off at the end
    if (V.sail && b.state !== 'fight') {
      const s = V.sail; s.t++;
      const kk = s.t / 140, x = s.x + s.t * 3, y = s.y - 50 - s.t * 1.6;
      if (kk < 1) {
        ctx.save(); ctx.globalAlpha = 1 - kk; ctx.translate(x, y); ctx.rotate(s.t * 0.06); ctx.scale(1 - kk * 0.4, 0.6 + 0.4 * Math.sin(s.t * 0.2));
        for (let i = 0; i < 4; i++) { ctx.fillStyle = KITE[i]; ctx.fillRect(-26 + (i % 2) * 26, -30 + (i >> 1) * 30, 26, 30); }
        ctx.strokeStyle = 'rgba(60,30,20,0.6)'; ctx.strokeRect(-26, -30, 52, 60);
        ctx.restore();
      } else V.sail = null;
    }
    // transition: a ring of gusting paper while it is untouchable
    if (b.trans > 0 && b.state === 'fight') {
      ctx.strokeStyle = `rgba(232,246,244,${0.25 + 0.2 * Math.sin(T * 0.3)})`; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) { const r = 56 + ((T * 1.5 + i * 20) % 60); ctx.beginPath(); ctx.arc(b.x, b.y, r, 0, TAU); ctx.stroke(); }
    }
  }
  function bossUpdate(sim, b) {
    const T = time(), f = FX();
    if (b.state === 'dying') {
      if (b.dieT % 5 === 0) f.smokes(b.x + rnd(-40, 40), b.y + rnd(-20, 20), 1, 10, 8);
      if (b.dieT % 11 === 0) { f.chunks(b.x + rnd(-30, 30), b.y + rnd(-20, 20), 4, 4, [K.teal, K.wood, K.cream, K.coral]); f.shake(4); }
      return;
    }
    if (b.state !== 'fight') return;
    if (b.winch && T % 4 === 0) { const w = RY.Bellows.winchAt(b); f.dots(w.x, w.y, 2, '#ffd27a', 2.4, 12); }
    if (b.ports > 0 && T % 3 === 0) for (const sg of [-1, 1]) f.dots(b.x - Math.sin(b.hd) * 26 * sg, b.y + Math.cos(b.hd) * 26 * sg, 1, '#ffb347', 1.2, 10);
    if (b.mode === 'ride' && b.sp > 1.2 && T % 3 === 0) f.smokes(b.x - Math.cos(b.hd) * 40, b.y - Math.sin(b.hd) * 40 + rnd(-20, 20), 1, 6, 4);
    if (b.trans > 0 && T % 4 === 0) f.dots(b.x + rnd(-50, 50), b.y + rnd(-40, 20), 1, PAPER[(T / 4) % PAPER.length | 0], 2, 18);
  }

  RY.ExpMods.render('bellows', { consume, update, drawFloor, drawWalls, drawAbove, drawMask, drawHud, reset, drawBoss, drawBossAbove, bossUpdate });
})();
