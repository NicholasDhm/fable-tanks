(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render, F = () => RY.Foundry;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (k) => k * k * (3 - 2 * k);
  const time = () => (R().fx && R().fx.time) || 0;
  const key = (cx, cy) => cy * COLS + cx;
  const cells = (set, fn) => { for (const k of set) fn(k % COLS, (k / COLS) | 0); };

  // Paperclip Foundry: graph-paper steel floors, riveted card walls, bins of silver clips, horseshoe magnets painted red and blue, copper coils
  const COL = {
    red: '#d9483b', redDk: '#8e2a21', redLt: '#f2846f', blue: '#3f7fd8', blueDk: '#24508f', blueLt: '#86b5f2', off: '#7b838b', offDk: '#4c535a',
    steel: '#c9ced3', steel2: '#9aa2aa', steel3: '#6d757d', steelDk: '#30363c', copper: '#c8783e', copperLt: '#e9a468', copperDk: '#7e421c',
    amber: '#ffcf6a', cap: '#9ff2ff', ink: '#1b2026', paper: '#efe6cf', clip: '#dfe5ea', clipDk: '#8c959e', hazard: '#e8b923'
  };
  const polCol = (p) => (p > 0 ? COL.red : p < 0 ? COL.blue : COL.off);
  const polDk = (p) => (p > 0 ? COL.redDk : p < 0 ? COL.blueDk : COL.offDk);
  const polRgb = (p) => (p > 0 ? '235,86,66' : p < 0 ? '80,150,240' : '160,168,176');

  // ---------------------------------------------------------------- shapes
  function rr(ctx, x, y, w, h, r) { R().rr(ctx, x, y, w, h, r); }
  // a horseshoe magnet: the U in the polarity colour, silver pole tips, a = the direction the poles point
  function horseshoe(ctx, x, y, s, a, pol, glow) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(10,12,16,0.35)'; ctx.lineWidth = s * 0.5; ctx.beginPath(); ctx.arc(1, 2, s * 0.62, Math.PI / 2, Math.PI * 1.5); ctx.moveTo(1, 2 - s * 0.62); ctx.lineTo(1 + s * 0.6, 2 - s * 0.62); ctx.moveTo(1, 2 + s * 0.62); ctx.lineTo(1 + s * 0.6, 2 + s * 0.62); ctx.stroke();
    ctx.strokeStyle = polCol(pol); ctx.lineWidth = s * 0.46; ctx.beginPath(); ctx.arc(0, 0, s * 0.62, Math.PI / 2, Math.PI * 1.5); ctx.moveTo(0, -s * 0.62); ctx.lineTo(s * 0.32, -s * 0.62); ctx.moveTo(0, s * 0.62); ctx.lineTo(s * 0.32, s * 0.62); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = s * 0.1; ctx.beginPath(); ctx.arc(0, 0, s * 0.74, Math.PI * 0.62, Math.PI * 1.38); ctx.stroke();
    ctx.fillStyle = glow ? '#ffffff' : COL.steel; ctx.fillRect(s * 0.32, -s * 0.85, s * 0.34, s * 0.46); ctx.fillRect(s * 0.32, s * 0.39, s * 0.34, s * 0.46);
    ctx.fillStyle = COL.steel3; ctx.fillRect(s * 0.32, -s * 0.85, s * 0.34, s * 0.08); ctx.fillRect(s * 0.32, s * 0.39, s * 0.34, s * 0.08);
    ctx.restore();
  }
  // a ring of copper windings
  function coil(ctx, x, y, r, w, n, phase) {
    ctx.strokeStyle = COL.copperDk; ctx.lineWidth = w + 2; ctx.beginPath(); ctx.arc(x, y + 1, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = COL.copper; ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = COL.copperLt; ctx.lineWidth = 1.2; ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (phase || 0), c = Math.cos(a), s = Math.sin(a);
      ctx.moveTo(x + c * (r - w / 2) - s * 1.5, y + s * (r - w / 2) + c * 1.5); ctx.lineTo(x + c * (r + w / 2) + s * 1.5, y + s * (r + w / 2) - c * 1.5);
    }
    ctx.stroke();
  }
  // a silver paperclip outline
  function clip(ctx, x, y, a, s) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.beginPath();
    ctx.moveTo(s * 0.5, -s * 0.12); ctx.lineTo(-s * 0.4, -s * 0.12); ctx.arc(-s * 0.4, 0, s * 0.12, -Math.PI / 2, Math.PI / 2, true);
    ctx.lineTo(s * 0.45, s * 0.12); ctx.arc(s * 0.45, 0.02 * s, s * 0.1, Math.PI / 2, -Math.PI / 2, true); ctx.lineTo(-s * 0.25, -s * 0.08);
    ctx.stroke(); ctx.restore();
  }
  function rivets(ctx, x, y, w, h, inset) {
    const pts = [[x + inset, y + inset], [x + w - inset, y + inset], [x + inset, y + h - inset], [x + w - inset, y + h - inset]];
    ctx.fillStyle = 'rgba(20,24,30,0.45)'; for (const [px, py] of pts) ctx.fillRect(px - 1, py, 2.4, 2.4);
    ctx.fillStyle = 'rgba(255,255,255,0.7)'; for (const [px, py] of pts) ctx.fillRect(px - 1.2, py - 1.2, 1.6, 1.6);
  }
  function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }

  // ---------------------------------------------------------------- floor
  function graphPaper(ctx) {
    ctx.strokeStyle = 'rgba(150,190,225,0.055)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 10; x < W; x += 20) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 10; y < H; y += 20) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    // steel plate seams every four cells with a bolt at each crossing
    ctx.strokeStyle = 'rgba(12,16,20,0.28)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let x = CELL * 4; x < W; x += CELL * 4) { ctx.moveTo(x, CELL); ctx.lineTo(x, H - CELL); }
    for (let y = CELL * 4; y < H; y += CELL * 4) { ctx.moveTo(CELL, y); ctx.lineTo(W - CELL, y); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,230,240,0.18)';
    for (let x = CELL * 4; x < W; x += CELL * 4) for (let y = CELL * 4; y < H; y += CELL * 4) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
  }
  // iron filings: dashes on rings around a plate, leaning along the force, drifting in (pull) or out (push)
  function filings(ctx, pl, pol, k, T) {
    if (!pol) return;
    const R0 = pl.R, n = 16, rings = 4, drift = ((T * 0.6) % 22) / 22;
    ctx.strokeStyle = `rgba(${polRgb(pol)},${0.5 * k})`; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.beginPath();
    for (let j = 0; j < rings; j++) {
      const f = (j + (pol > 0 ? 1 - drift : drift)) / rings, r = 20 + f * (R0 - 26), len = 3 + 7 * (1 - f);
      for (let i = 0; i < n; i++) {
        const a = (i + (j % 2) * 0.5) / n * TAU, c = Math.cos(a), s = Math.sin(a);
        if (pl.wall && !openAt(pl, c, s, r)) continue;
        ctx.moveTo(pl.x + c * r, pl.y + s * r); ctx.lineTo(pl.x + c * (r + len), pl.y + s * (r + len));
      }
    }
    ctx.stroke();
    // chevrons on the outer ring show the way it pushes
    ctx.strokeStyle = `rgba(${polRgb(pol)},${0.75 * k})`; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.25) / 8 * TAU, c = Math.cos(a), s = Math.sin(a), r = R0 - 16, d = pol > 0 ? -1 : 1;
      if (pl.wall && !openAt(pl, c, s, r)) continue;
      const tx = pl.x + c * (r + 5 * d), ty = pl.y + s * (r + 5 * d);
      ctx.moveTo(tx - c * 5 * d - s * 4, ty - s * 5 * d + c * 4); ctx.lineTo(tx, ty); ctx.lineTo(tx - c * 5 * d + s * 4, ty - s * 5 * d - c * 4);
    }
    ctx.stroke();
    // the outline of the field
    ctx.setLineDash([3, 7]); ctx.strokeStyle = `rgba(${polRgb(pol)},${0.32 * k})`; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(pl.x, pl.y, R0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  }
  // a wall plate's field only fills the floor side
  let gridNow = null;
  function openAt(pl, c, s, r) {
    const x = pl.x + c * r, y = pl.y + s * r, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    return gridNow && cx > 0 && cy > 0 && cx < COLS - 1 && cy < ROWS - 1 && gridNow[cy][cx] !== TT.WALL;
  }
  // the polarity gauge: an arc that fills over the cycle, flickering before the flip
  function gauge(ctx, st, pl, pol, r) {
    if (pl.kind !== 'cyc') return;
    const per = st.period, c = ((st.cyc % per) + per) % per, k = c / per, warn = per - c <= F().MAG.warn, next = -pol;
    const fl = warn && Math.floor(time() / 4) % 2 === 0;
    ctx.strokeStyle = 'rgba(10,12,16,0.55)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(pl.x, pl.y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = fl ? '#fff6d8' : polCol(next); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pl.x, pl.y, r, -Math.PI / 2, -Math.PI / 2 + k * TAU); ctx.stroke();
    if (warn) { ctx.strokeStyle = `rgba(${polRgb(next)},${fl ? 0.8 : 0.3})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pl.x, pl.y, r + 5, 0, TAU); ctx.stroke(); }
  }
  function drawPlate(ctx, st, pl, pol, T) {
    const x = pl.x, y = pl.y, hum = pol ? 0.5 + 0.5 * Math.sin(T * 0.25 + pl.i) : 0;
    ctx.fillStyle = 'rgba(8,10,14,0.4)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, 18, 0, TAU); ctx.fill();
    coil(ctx, x, y, 15, 5, 18, pol ? T * 0.02 * pol : 0);
    ctx.fillStyle = COL.steel2; ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.fill();
    ctx.fillStyle = COL.steel; ctx.beginPath(); ctx.arc(x - 1, y - 1, 10.5, 0, TAU); ctx.fill();
    if (pol) { ctx.fillStyle = `rgba(${polRgb(pol)},${0.18 + 0.12 * hum})`; ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.fill(); }
    horseshoe(ctx, x - 1, y, 9, pol < 0 ? Math.PI : 0, pol, false);
    if (pl.kind === 'wired') { ctx.strokeStyle = COL.hazard; ctx.lineWidth = 1.5; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.arc(x, y, 20, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
    gauge(ctx, st, pl, pol, 21);
  }
  function drawHopper(ctx, sim, st, T) {
    const g = sim.grid;
    cells(st.hop, (cx, cy) => {
      const x = cx * CELL, y = cy * CELL;
      ctx.fillStyle = '#121519'; ctx.fillRect(x, y, CELL, CELL);
      // two toothed rollers turning in towards each other
      for (const [ry, dir] of [[y + 12, 1], [y + 28, -1]]) {
        ctx.fillStyle = '#4a5259'; ctx.fillRect(x, ry - 6, CELL, 12);
        ctx.fillStyle = '#6c757d'; ctx.fillRect(x, ry - 6, CELL, 3);
        ctx.fillStyle = '#2a3036';
        for (let i = 0; i < 4; i++) { const tx = x + (((i * 10 + T * 0.8 * dir) % CELL) + CELL) % CELL; ctx.fillRect(tx, ry - 6, 3, 12); }
      }
      ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(x, y, CELL, 6);
      // hazard lip where the hopper meets the floor
      const edge = (dx, dy) => { const v = g[cy + dy] && g[cy + dy][cx + dx]; return v === TT.FLOOR && !st.hop.has(key(cx + dx, cy + dy)); };
      ctx.save();
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        if (!edge(dx, dy)) continue;
        const lx = dx > 0 ? x + CELL - 5 : x, ly = dy > 0 ? y + CELL - 5 : y, lw = dx ? 5 : CELL, lh = dy ? 5 : CELL;
        ctx.beginPath(); ctx.rect(lx, ly, lw, lh); ctx.clip();
        ctx.fillStyle = COL.hazard; ctx.fillRect(lx, ly, lw, lh);
        ctx.strokeStyle = '#1b1d20'; ctx.lineWidth = 3; ctx.beginPath();
        for (let k = -CELL; k < CELL * 2; k += 9) { ctx.moveTo(x + k, y - 2); ctx.lineTo(x + k + CELL, y + CELL + 2); }
        ctx.stroke();
        ctx.restore(); ctx.save();
      }
      ctx.restore();
    });
    // a tank pinned against the edge: the lip glows red and grows sparks
    const pd = st.pinDraw || [];
    for (let i = 0; i + 2 < pd.length; i += 3) {
      const k = pd[i + 2] / F().MAG.pin;
      ctx.fillStyle = `rgba(255,70,40,${0.18 + 0.4 * k})`; ctx.beginPath(); ctx.arc(pd[i], pd[i + 1], 22 + 10 * k, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,220,120,${0.4 + 0.5 * k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pd[i], pd[i + 1], 18, -Math.PI / 2, -Math.PI / 2 + k * TAU); ctx.stroke();
    }
  }
  function drawBossFloor(ctx, sim, b, T) {
    if (!b || b.mod !== 'foundry' || b.state !== 'fight') return;
    const Fd = F(), BZ = Fd.BZ, h = Fd.headAt(b);
    if (b.mode === 'drag' && !(b.trans > 0) && (b.st === 'charge' || b.st === 'pull')) {
      const pull = b.st === 'pull', k = pull ? 1 : b.k / BZ.charge, pulse = 0.5 + 0.5 * Math.sin(T * (pull ? 0.5 : 0.25));
      ctx.fillStyle = `rgba(235,70,50,${(pull ? 0.12 : 0.05 * k) + 0.04 * pulse})`; ctx.beginPath(); ctx.arc(h.x, h.y, BZ.zoneR, 0, TAU); ctx.fill();
      ctx.setLineDash([10, 8]); ctx.lineDashOffset = -T * (pull ? 1.5 : 0.5);
      ctx.strokeStyle = `rgba(255,110,80,${0.35 + 0.5 * k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(h.x, h.y, BZ.zoneR * (pull ? 1 : 0.4 + 0.6 * k), 0, TAU); ctx.stroke();
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      // filings streaming in toward the head
      ctx.strokeStyle = `rgba(255,140,110,${pull ? 0.6 : 0.25 * k})`; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath();
      for (let i = 0; i < 22; i++) {
        const a = Math.PI * 0.05 + (i / 21) * Math.PI * 0.9, f = ((T * (pull ? 0.02 : 0.006) + hash(i)) % 1), r = BZ.zoneR * (1 - f) + 30;
        ctx.moveTo(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r); ctx.lineTo(h.x + Math.cos(a) * (r - 12), h.y + Math.sin(a) * (r - 12));
      }
      ctx.stroke();
    }
    // impact circles of thrown scrap
    for (const th of b.throws) {
      const k = clamp(th.t / (BZ.liftT + BZ.flyT), 0, 1), hot = k > 0.7;
      ctx.fillStyle = `rgba(${hot ? '255,70,50' : '255,160,70'},${0.1 + 0.22 * k})`; ctx.beginPath(); ctx.arc(th.tx, th.ty, BZ.impactR, 0, TAU); ctx.fill();
      ctx.fillStyle = `rgba(255,90,60,${0.25 + 0.3 * k})`; ctx.beginPath(); ctx.arc(th.tx, th.ty, BZ.impactR * k, 0, TAU); ctx.fill();
      ctx.setLineDash([6, 5]); ctx.strokeStyle = hot ? '#ff6a4a' : '#ffb46a'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(th.tx, th.ty, BZ.impactR, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,230,190,0.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(th.tx - 10, th.ty); ctx.lineTo(th.tx + 10, th.ty); ctx.moveTo(th.tx, th.ty - 10); ctx.lineTo(th.tx, th.ty + 10); ctx.stroke();
    }
    // the volley's aim
    if (b.mode === 'rev' && b.vol && (b.st === 'flip' || b.st === 'fling')) {
      const k = b.st === 'flip' ? b.k / BZ.flipT : 1, fl = Math.floor(T / 5) % 2;
      ctx.setLineDash([12, 8]); ctx.lineDashOffset = -T * 2; ctx.strokeStyle = `rgba(110,170,255,${0.3 + 0.5 * k})`; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.lineTo(b.vol.x, b.vol.y); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
      ctx.strokeStyle = fl ? '#e9f2ff' : '#6aa8ff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(b.vol.x, b.vol.y, 26 - 10 * k, 0, TAU); ctx.stroke();
      ctx.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + T * 0.04; ctx.moveTo(b.vol.x + Math.cos(a) * 30, b.vol.y + Math.sin(a) * 30); ctx.lineTo(b.vol.x + Math.cos(a) * 40, b.vol.y + Math.sin(a) * 40); } ctx.stroke();
    }
  }

  // ---------------------------------------------------------------- walls
  function drawBin(ctx, cx, cy, T) {
    const x = cx * CELL, y = cy * CELL - 5;
    ctx.fillStyle = '#5f676e'; rr(ctx, x + 3, y + 3, CELL - 6, CELL - 4, 4); ctx.fill();
    ctx.fillStyle = '#20252a'; rr(ctx, x + 6, y + 6, CELL - 12, CELL - 14, 3); ctx.fill();
    ctx.save(); rr(ctx, x + 6, y + 6, CELL - 12, CELL - 14, 3); ctx.clip();
    ctx.strokeStyle = COL.clipDk; ctx.lineWidth = 1.4;
    for (let i = 0; i < 12; i++) clip(ctx, x + 9 + hash(cx * 31 + cy * 7 + i) * 22, y + 9 + hash(cx * 13 + cy * 3 + i * 5) * 18, hash(i + cx) * TAU, 11);
    ctx.strokeStyle = COL.clip; ctx.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) clip(ctx, x + 8 + hash(cx * 17 + cy * 5 + i * 3) * 24, y + 8 + hash(cx * 11 + cy * 9 + i * 7) * 20, hash(i * 3 + cy) * TAU, 12);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 6, y + 4); ctx.lineTo(x + CELL - 6, y + 4); ctx.stroke();
    ctx.fillStyle = COL.hazard; ctx.fillRect(x + 4, y + CELL - 9, CELL - 8, 3);
  }
  function drawBlock(ctx, x, y, s, rot) {
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    const h = s / 2;
    ctx.fillStyle = '#7a4a26'; rr(ctx, -h, -h + 3, s, s - 2, 3); ctx.fill();
    ctx.fillStyle = '#c98b55'; rr(ctx, -h, -h - 2, s, s - 3, 3); ctx.fill();
    ctx.fillStyle = '#ddab79'; rr(ctx, -h + 3, -h + 1, s - 6, s - 9, 2); ctx.fill();
    // steel strapping and a clip bundle under it
    ctx.fillStyle = COL.steel2; ctx.fillRect(-h + 2, -2.5, s - 4, 4);
    ctx.strokeStyle = COL.clip; ctx.lineWidth = 1.2; clip(ctx, -h * 0.35, -h * 0.45, 0.3, s * 0.32); clip(ctx, h * 0.3, h * 0.35, -0.5, s * 0.3);
    rivets(ctx, -h + 1, -h - 1, s - 2, s - 8, 3);
    ctx.restore();
  }
  function drawSwitch(ctx, q, on, hot) {
    const x = q.cx * CELL, y = q.cy * CELL - 5;
    ctx.fillStyle = '#2b3036'; rr(ctx, x + 6, y + 6, CELL - 12, CELL - 14, 4); ctx.fill();
    ctx.fillStyle = COL.hazard; rr(ctx, x + 8, y + 8, CELL - 16, CELL - 18, 3); ctx.fill();
    ctx.fillStyle = '#1b1d20'; ctx.fillRect(x + 11, y + 11, CELL - 22, CELL - 24);
    // the knife-switch blade, red side or blue side
    const a = on > 0 ? -0.7 : 0.7;
    ctx.save(); ctx.translate(x + CELL / 2, y + CELL / 2 + 2); ctx.rotate(a);
    ctx.fillStyle = COL.copperLt; ctx.fillRect(-2, -12, 4, 13); ctx.fillStyle = on > 0 ? COL.red : COL.blue; ctx.fillRect(-4, -15, 8, 5);
    ctx.restore();
    ctx.fillStyle = COL.copperDk; ctx.beginPath(); ctx.arc(x + CELL / 2, y + CELL / 2 + 2, 3, 0, TAU); ctx.fill();
    if (hot) { ctx.strokeStyle = `rgba(255,240,180,${hot})`; ctx.lineWidth = 3; rr(ctx, x + 3, y + 3, CELL - 6, CELL - 8, 5); ctx.stroke(); }
  }
  function drawWallPlate(ctx, st, pl, pol, T) {
    const x = pl.cx * CELL, y = pl.cy * CELL - 5;
    ctx.fillStyle = '#3c434a'; rr(ctx, x + 4, y + 4, CELL - 8, CELL - 10, 4); ctx.fill();
    coil(ctx, pl.x, pl.y - 4, 12, 4, 14, pol ? T * 0.02 * pol : 0);
    if (pol) { ctx.fillStyle = `rgba(${polRgb(pol)},0.3)`; ctx.beginPath(); ctx.arc(pl.x, pl.y - 4, 10, 0, TAU); ctx.fill(); }
    // the poles face the open side
    const g = gridNow, open = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, Math.PI / 2], [0, -1, -Math.PI / 2]].find(([dx, dy]) => g && g[pl.cy + dy] && g[pl.cy + dy][pl.cx + dx] === TT.FLOOR);
    horseshoe(ctx, pl.x, pl.y - 4, 9, open ? open[2] : 0, pol, false);
    gauge(ctx, st, Object.assign({}, pl, { y: pl.y - 4 }), pol, 17);
  }

  // ---------------------------------------------------------------- the player's aim: a faint predicted bend
  function aimBend(ctx, sim, st) {
    const p = sim.player;
    if (!p || !p.alive || p.form !== 'tank' || !st.plates.length && !(sim.exp.boss && sim.exp.boss.mod === 'foundry')) return;
    const Fd = F(), b = sim.exp.boss && sim.exp.boss.mod === 'foundry' && sim.exp.boss.state === 'fight' ? sim.exp.boss : null;
    const sp = p.def.shellSpeed, a = p.turret, P = st.pol;
    let x = p.x + Math.cos(a) * (p.r + 8), y = p.y + Math.sin(a) * (p.r + 8), vx = Math.cos(a) * sp, vy = Math.sin(a) * sp, bent = 0, ric = p.def.ric;
    const pts = [];
    for (let i = 0; i < 110; i++) {
      const v = Fd.bend(st, P, x, y, vx, vy, sp);
      if (v) { bent += Math.abs(Math.atan2(vx * v[1] - vy * v[0], vx * v[0] + vy * v[1])); vx = v[0]; vy = v[1]; }
      if (b) { const v2 = Fd.headBend(sim, b, x, y, vx, vy, sp); if (v2 === 'eat') break; if (v2) { vx = v2[0]; vy = v2[1]; bent += 0.02; } }
      const nx = x + vx, ny = y + vy;
      if (RY.Sim.solidPx(sim, nx, ny)) {
        if (ric-- <= 0) break;
        const sx = RY.Sim.solidPx(sim, nx, y), sy = RY.Sim.solidPx(sim, x, ny);
        if (sx && !sy) vx = -vx; else if (sy && !sx) vy = -vy; else { vx = -vx; vy = -vy; }
        continue;
      }
      x = nx; y = ny;
      if (i % 4 === 0) pts.push(x, y);
    }
    if (bent < 0.08) return;
    for (let i = 0; i < pts.length; i += 2) {
      const k = 1 - i / pts.length;
      ctx.fillStyle = `rgba(255,243,214,${0.4 * k})`; ctx.beginPath(); ctx.arc(pts[i], pts[i + 1], 1.7, 0, TAU); ctx.fill();
    }
  }

  // ---------------------------------------------------------------- the Lodestone
  const BOSS_COL = { gantry: '#5d666e', gantryLt: '#8b949c', gantryDk: '#353b41', cab: '#b9c0c6', cabLt: '#dde2e6', cabDk: '#7e868d' };
  // the rail and its truss, folding segment by segment when it dies
  function drawGantry(ctx, b, T) {
    const fold = b.state === 'dying' ? clamp((b.dieT - 70) / 110, 0, 1) : b.state === 'dead' ? 1 : 0;
    const segs = 6, x0 = 70, x1 = 960, sw = (x1 - x0) / segs;
    ctx.save();
    for (let i = 0; i < segs; i++) {
      const sx = x0 + i * sw, droop = fold * ease(clamp(fold * 1.6 - i * 0.12, 0, 1)) * (i % 2 ? -0.35 : 0.45);
      ctx.save(); ctx.translate(sx, 22); ctx.rotate(droop);
      ctx.fillStyle = 'rgba(8,10,14,0.35)'; ctx.fillRect(2, 4, sw, 18);
      ctx.fillStyle = BOSS_COL.gantryDk; ctx.fillRect(0, -10, sw + 1, 22);
      ctx.fillStyle = BOSS_COL.gantry; ctx.fillRect(0, -10, sw + 1, 6); ctx.fillRect(0, 6, sw + 1, 6);
      ctx.strokeStyle = BOSS_COL.gantryLt; ctx.lineWidth = 2; ctx.beginPath();
      for (let k = 0; k < 4; k++) { const a = k * sw / 4; ctx.moveTo(a, -4); ctx.lineTo(a + sw / 8, 6); ctx.lineTo(a + sw / 4, -4); }
      ctx.stroke();
      ctx.fillStyle = COL.hazard; for (let k = 0; k < sw; k += 22) ctx.fillRect(k + 4, -10, 9, 2.5);
      ctx.fillStyle = '#e7ecef'; for (let k = 6; k < sw; k += 26) { ctx.fillRect(k, 8, 2, 2); ctx.fillRect(k, -8, 2, 2); }
      ctx.restore();
    }
    ctx.restore();
    // the left A-frame leg
    ctx.fillStyle = 'rgba(8,10,14,0.35)'; ctx.fillRect(44, 18, 74, 66);
    ctx.fillStyle = BOSS_COL.gantryDk; ctx.beginPath(); ctx.moveTo(42, 118); ctx.lineTo(70, 10); ctx.lineTo(96, 10); ctx.lineTo(118, 118); ctx.closePath(); ctx.fill();
    ctx.fillStyle = BOSS_COL.gantry; ctx.beginPath(); ctx.moveTo(52, 112); ctx.lineTo(74, 18); ctx.lineTo(92, 18); ctx.lineTo(108, 112); ctx.lineTo(96, 112); ctx.lineTo(83, 40); ctx.lineTo(66, 112); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = BOSS_COL.gantryLt; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(60, 90); ctx.lineTo(100, 90); ctx.moveTo(66, 64); ctx.lineTo(96, 64); ctx.stroke();
    coil(ctx, 83, 98, 9, 4, 10, 0);
  }
  function drawCab(ctx, sim, b, T) {
    const BZ = F().BZ, on = b.state !== 'dead' && !(b.state === 'dying' && b.dieT > 60), open = b.state === 'fight' && !(b.trans > 0) && F().capOpen(b);
    // the cab housing over cells 21-24 x 1-2 and the column 23-24 x 3-5
    ctx.fillStyle = 'rgba(8,10,14,0.4)'; ctx.fillRect(846, 48, 160, 88); ctx.fillRect(926, 120, 80, 130);
    ctx.fillStyle = BOSS_COL.cabDk; rr(ctx, 840, 36, 160, 88, 6); ctx.fill(); rr(ctx, 920, 110, 80, 132, 6); ctx.fill();
    ctx.fillStyle = BOSS_COL.cab; rr(ctx, 842, 32, 156, 84, 6); ctx.fill(); rr(ctx, 922, 106, 76, 130, 6); ctx.fill();
    ctx.fillStyle = BOSS_COL.cabLt; rr(ctx, 848, 38, 144, 10, 3); ctx.fill();
    rivets(ctx, 846, 36, 148, 74, 5); rivets(ctx, 926, 120, 68, 112, 5);
    // window with the operator's lamp
    ctx.fillStyle = '#20262c'; rr(ctx, 856, 54, 58, 34, 4); ctx.fill();
    ctx.fillStyle = on ? `rgba(255,207,106,${0.65 + 0.2 * Math.sin(T * 0.1)})` : '#3a3f44'; rr(ctx, 860, 58, 50, 26, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(864, 82); ctx.lineTo(878, 60); ctx.lineTo(884, 60); ctx.lineTo(870, 82); ctx.fill();
    // coils and gauges on the side
    coil(ctx, 950, 74, 15, 6, 16, on ? T * 0.01 : 0);
    ctx.fillStyle = BOSS_COL.gantryDk; ctx.beginPath(); ctx.arc(950, 74, 9, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const gy = 140 + i * 30; ctx.fillStyle = '#f0ead6'; ctx.beginPath(); ctx.arc(960, gy, 9, 0, TAU); ctx.fill();
      ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(960, gy); const a = -Math.PI / 2 + (on ? Math.sin(T * 0.05 + i * 2) * 0.9 : 1.2); ctx.lineTo(960 + Math.cos(a) * 7, gy + Math.sin(a) * 7); ctx.stroke();
    }
    // the capacitor: a canister on the cab's underside with an armoured hood in front
    const cx = BZ.cab.x, cy = BZ.cab.y, glow = open ? 0.6 + 0.4 * Math.sin(T * 0.4) : 0;
    ctx.fillStyle = 'rgba(8,10,14,0.4)'; ctx.fillRect(cx - 18, cy - 4, 40, 26);
    ctx.fillStyle = '#4b535a'; rr(ctx, cx - 16, cy - 10, 32, 24, 5); ctx.fill();
    ctx.fillStyle = open ? `rgba(159,242,255,${0.75 + 0.25 * glow})` : '#7a858e'; ctx.beginPath(); ctx.arc(cx, cy, BZ.cab.r - 1, 0, TAU); ctx.fill();
    if (open) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, 34); g.addColorStop(0, 'rgba(200,250,255,0.85)'); g.addColorStop(1, 'rgba(80,200,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, 34, 0, TAU); ctx.fill(); ctx.restore();
      ctx.strokeStyle = '#e8fdff'; ctx.lineWidth = 1.5; ctx.beginPath();
      for (let i = 0; i < 3; i++) { const a = T * 0.3 + i * 2.1; ctx.moveTo(cx + Math.cos(a) * 4, cy + Math.sin(a) * 4); ctx.lineTo(cx + Math.cos(a + 0.4) * 10, cy + Math.sin(a + 0.4) * 10); ctx.lineTo(cx + Math.cos(a - 0.2) * 14, cy + Math.sin(a - 0.2) * 14); }
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#3a4248'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, TAU); ctx.moveTo(cx - 7, cy); ctx.lineTo(cx + 7, cy); ctx.stroke();
    }
    // the hood: a curved shield over the front, slid back on its hinges when the capacitor vents
    const hood = open ? 7 : 0;
    ctx.strokeStyle = '#2c3238'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(cx, cy - 2 + hood, BZ.cab.r + 5, Math.PI * 0.2, Math.PI * 0.8); ctx.stroke();
    ctx.strokeStyle = COL.hazard; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx, cy - 2 + hood, BZ.cab.r + 5, Math.PI * 0.26, Math.PI * 0.74); ctx.stroke();
    ctx.lineCap = 'butt';
    if (b.hitT > 0 && b.mode === 'rev') { ctx.fillStyle = `rgba(255,255,255,${b.hitT / 14})`; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, TAU); ctx.fill(); }
  }
  function headPol(b) { return b.mode === 'rev' ? -1 : b.mode === 'storm' ? (Math.floor(b.t / 300) % 2 ? 1 : -1) : 1; }
  function drawHead(ctx, sim, b, T) {
    const Fd = F(), BZ = Fd.BZ;
    let h = Fd.headAt(b), drop = 0, sink = 0;
    const wake = b.state === 'wake' || b.state === 'dormant' ? ease(clamp((b.wakeT || 0) / 90, 0, 1)) : 1;
    if (b.state === 'dying' || b.state === 'dead') { const d = b.state === 'dead' ? 999 : b.dieT; drop = clamp((d - 20) / 14, 0, 1); sink = clamp((d - 34) / 60, 0, 1); }
    const y = h.y - (1 - wake) * 70 + drop * drop * 26, x = h.x;
    // trolley and cables
    ctx.fillStyle = BOSS_COL.gantryDk; rr(ctx, b.hx - 26, 10, 52, 26, 4); ctx.fill();
    ctx.fillStyle = BOSS_COL.gantryLt; rr(ctx, b.hx - 24, 10, 48, 8, 3); ctx.fill();
    ctx.fillStyle = '#22272c'; for (const dx of [-16, 16]) { ctx.beginPath(); ctx.arc(b.hx + dx, 22, 6, 0, TAU); ctx.fill(); }
    ctx.fillStyle = COL.copper; ctx.fillRect(b.hx - 6, 16, 12, 12);
    if (drop < 1) {
      ctx.strokeStyle = '#1d2227'; ctx.lineWidth = 2.5; ctx.beginPath();
      ctx.moveTo(b.hx - 8, 30); ctx.lineTo(x - 10, y - 24); ctx.moveTo(b.hx + 8, 30); ctx.lineTo(x + 10, y - 24); ctx.stroke();
    } else {
      const sw = Math.sin(T * 0.2) * 6; ctx.strokeStyle = '#1d2227'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(b.hx - 8, 30); ctx.lineTo(b.hx - 12 + sw, 62); ctx.moveTo(b.hx + 8, 30); ctx.lineTo(b.hx + 4 + sw, 58); ctx.stroke();
    }
    ctx.save(); ctx.translate(x, y);
    if (sink > 0) { ctx.scale(1 - sink * 0.35, 1 - sink * 0.35); ctx.globalAlpha = 1 - sink * 0.6; }
    const pol = headPol(b), R0 = BZ.headR, hot = b.mode === 'drag' && b.st === 'hot' && b.state === 'fight' && !(b.trans > 0);
    const pull = Fd.pulling(b) && b.state === 'fight' && !(b.trans > 0), charge = b.mode === 'drag' && b.st === 'charge' && !(b.trans > 0);
    // shadow on the floor
    ctx.fillStyle = 'rgba(8,10,14,0.35)'; ctx.beginPath(); ctx.ellipse(6, 12, R0 + 4, R0 * 0.8, 0, 0, TAU); ctx.fill();
    // the hanging yoke
    ctx.fillStyle = BOSS_COL.gantryDk; ctx.fillRect(-14, -R0 - 2, 28, 10);
    // copper windings round the housing
    coil(ctx, 0, 0, R0 - 2, 9, 26, pull ? T * 0.08 : charge ? T * 0.03 : 0);
    ctx.fillStyle = '#4a5259'; ctx.beginPath(); ctx.arc(0, 0, R0 - 8, 0, TAU); ctx.fill();
    // the painted pole face: split open over the core when it reloads
    const core = b.mode === 'storm' && b.st === 'reload' && b.state === 'fight' && !(b.trans > 0), gap = core ? Math.min(1, b.k / 16) * 8 : 0;
    for (const sg of [-1, 1]) {
      ctx.save(); ctx.translate(sg * gap, 0);
      ctx.fillStyle = sg < 0 ? polCol(pol) : polDk(pol); ctx.beginPath(); ctx.arc(0, 0, R0 - 10, sg < 0 ? Math.PI / 2 : -Math.PI / 2, sg < 0 ? Math.PI * 1.5 : Math.PI / 2); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    if (core) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 1, 0, 0, 30); g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(0.4, 'rgba(255,200,120,0.8)'); g.addColorStop(1, 'rgba(255,120,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#fff6dc'; ctx.fillRect(-gap + 1, -14, gap * 2 - 2, 28);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, R0 - 12, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
    horseshoe(ctx, 0, 0, 10, pol < 0 ? Math.PI / 2 : -Math.PI / 2, 0, pull);
    // the coil pack on the face toward the room: glows white-hot after a pull
    const cp = hot ? 0.6 + 0.4 * Math.sin(T * 0.5) : pull ? 0.25 : 0, cy0 = R0 - 6;
    ctx.fillStyle = '#3a3f44'; rr(ctx, -16, cy0, 32, 17, 4); ctx.fill();
    ctx.fillStyle = hot ? `rgb(255,${Math.round(170 + 80 * cp)},${Math.round(90 + 120 * cp)})` : COL.copper; rr(ctx, -13, cy0 + 2, 26, 12, 3); ctx.fill();
    ctx.strokeStyle = hot ? '#fff3d0' : COL.copperDk; ctx.lineWidth = 1.2; ctx.beginPath(); for (let i = -10; i <= 10; i += 4) { ctx.moveTo(i, cy0 + 2); ctx.lineTo(i, cy0 + 14); } ctx.stroke();
    if (hot) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, cy0 + 8, 1, 0, cy0 + 8, 40); g.addColorStop(0, 'rgba(255,240,200,0.95)'); g.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, cy0 + 8, 40, 0, TAU); ctx.fill(); ctx.restore();
    }
    if (pull || charge) {
      ctx.strokeStyle = `rgba(255,${pull ? 130 : 190},${pull ? 100 : 150},${pull ? 0.9 : 0.5})`; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i < 5; i++) { const a = T * 0.2 + i * 1.3, r1 = R0 + 4, r2 = R0 + 12 + 6 * Math.sin(T * 0.7 + i); ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); ctx.lineTo(Math.cos(a + 0.2) * r2, Math.sin(a + 0.2) * r2); }
      ctx.stroke();
    }
    if (b.hitT > 0 && b.mode !== 'rev') { ctx.fillStyle = `rgba(255,255,255,${b.hitT / 14})`; ctx.beginPath(); ctx.arc(0, b.mode === 'drag' ? R0 + 2 : 0, 20, 0, TAU); ctx.fill(); }
    if (b.stun > 0) { ctx.strokeStyle = 'rgba(200,230,255,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, R0 + 8, T * 0.2, T * 0.2 + 4); ctx.stroke(); }
    ctx.restore();
    // phase 2: the orbit ring the caught shells ride
    if (b.mode === 'rev' && b.state === 'fight') {
      const catching = Fd.catching(b);
      ctx.setLineDash([4, 6]); ctx.lineDashOffset = -T; ctx.strokeStyle = `rgba(120,175,255,${catching ? 0.6 : 0.25})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, BZ.orbitR, 0, TAU); ctx.stroke();
      if (catching) { ctx.strokeStyle = 'rgba(120,175,255,0.18)'; ctx.beginPath(); ctx.arc(x, y, BZ.catchR, 0, TAU); ctx.stroke(); }
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
      // the caught shells: a streak along the ring behind each one
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (const s of sim.shells) {
        if (!s.alive || !s.fdOrb) continue;
        const a = Math.atan2(s.y - y, s.x - x);
        ctx.strokeStyle = 'rgba(120,175,255,0.55)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, BZ.orbitR, a - 0.5, a); ctx.stroke();
        ctx.fillStyle = 'rgba(200,225,255,0.9)'; ctx.beginPath(); ctx.arc(s.x, s.y, 5, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
  function drawThrows(ctx, b) {
    const Fd = F();
    for (const th of b.throws) {
      const q = Fd.throwPos(b, th);
      ctx.fillStyle = 'rgba(8,10,14,0.35)'; ctx.beginPath(); ctx.ellipse(q.x, q.y + 6, 14, 7, 0, 0, TAU); ctx.fill();
      if (th.kind === 1 || th.kind === 2) {
        ctx.save(); ctx.translate(q.x, q.y - q.z); ctx.rotate(th.t * 0.15);
        ctx.strokeStyle = COL.clipDk; ctx.lineWidth = 2.4; for (let i = 0; i < 6; i++) clip(ctx, Math.cos(i) * 6, Math.sin(i * 2) * 6, i, 16);
        ctx.strokeStyle = COL.clip; ctx.lineWidth = 1.6; for (let i = 0; i < 6; i++) clip(ctx, Math.cos(i) * 6, Math.sin(i * 2) * 6 - 1, i, 16);
        ctx.fillStyle = COL.copper; ctx.fillRect(-10, -2, 20, 4);
        ctx.restore();
      } else drawBlock(ctx, q.x, q.y - q.z, 30, th.t * 0.09);
    }
  }

  RY.ExpMods.render('foundry', {
    consume(e, sim) {
      const fx = FX();
      switch (e.type) {
        case 'expFoundryPole': fx.dots(e.x, e.y, 8, e.pol > 0 ? COL.redLt : e.pol < 0 ? COL.blueLt : '#cfd6dc', 2.6, 14); fx.shock(e.x, e.y, 46, polRgb(e.pol), 14); break;
        case 'expFoundrySwitch': fx.flash(e.x, e.y, 22); fx.dots(e.x, e.y, 10, '#ffe9a8', 3, 14); fx.shake(2); switchHot[e.i] = time(); break;
        case 'expFoundryCrush': fx.chunks(e.x, e.y, 10, 4, ['#c9ced3', '#6d757d', '#dfe5ea', '#e8b923']); fx.dots(e.x, e.y, 16, '#ffd36a', 4, 16); fx.smokes(e.x, e.y, 4, 9, 8); fx.shake(7); break;
        case 'expFoundryCharge': fx.shock(e.x, e.y, 80, '255,120,90', 20); break;
        case 'expFoundryPull': fx.shake(4); fx.shock(e.x, e.y, 160, '255,90,70', 22); break;
        case 'expFoundryHot': fx.bloom(e.x, e.y + 30, 70, 18); fx.smokes(e.x, e.y + 30, 8, 9, 12); fx.dots(e.x, e.y + 30, 10, '#ffd28a', 3, 16); break;
        case 'expFoundryCool': fx.smokes(e.x, e.y + 30, 4, 8, 10); break;
        case 'expFoundryEat': fx.dots(e.x, e.y, 6, '#ffb27a', 2.4, 10); break;
        case 'expFoundryClang': fx.dots(e.x, e.y, 7, '#f4f8ff', 3.2, 10); fx.flash(e.x, e.y, 10); break;
        case 'expFoundryCatch': fx.dots(e.x, e.y, 5, '#a9cbff', 2.2, 12); break;
        case 'expFoundryFlip': fx.shock(e.x, e.y, 120, '110,170,255', 24); fx.shake(3); break;
        case 'expFoundryFling': fx.shake(5); fx.bloom(e.x, e.y, 80, 14); break;
        case 'expFoundryThrowShell': fx.flash(e.x, e.y, 12); break;
        case 'expFoundryClose': fx.smokes(e.x, e.y, 3, 7, 8); break;
        case 'expFoundryRip':
          if (e.cx >= 0) { fx.chunks(e.x, e.y, 8, 3.4, e.kind ? ['#dfe5ea', '#8c959e'] : ['#c98b55', '#7a4a26', '#9aa2aa']); fx.smokes(e.x, e.y, 5, 10, 14); fx.shock(e.x, e.y, 44, '255,200,150', 14); fx.shake(4); }
          else fx.dots(e.x, e.y, 10, '#dfe5ea', 2.4, 14);
          break;
        case 'expFoundryHurl': fx.shake(3); break;
        case 'expFoundryLand':
          fx.bloom(e.x, e.y, 80, 16); fx.shock(e.x, e.y, 62, '255,200,150', 18); fx.chunks(e.x, e.y, 12, 5, e.kind ? ['#dfe5ea', '#8c959e', '#c8783e'] : ['#c98b55', '#7a4a26', '#ddab79', '#9aa2aa']);
          fx.smokes(e.x, e.y, 6, 11, 16); fx.scorch(e.x, e.y, 26); fx.shake(9); break;
        case 'expFoundryReload': fx.bloom(e.x, e.y, 90, 18); fx.dots(e.x, e.y, 14, '#fff1c8', 3.2, 18); break;
        case 'expFoundryVent': fx.smokes(e.x, e.y, 18, 14, 40); fx.shock(e.x, e.y, 160, '230,235,240', 30); fx.shake(10); break;
        case 'expFoundryArm': fx.shock(e.x, e.y, 200, e.phase === 2 ? '110,170,255' : '255,170,90', 30); fx.bloom(e.x, e.y, 110, 20); fx.shake(8); break;
        case 'expFoundryCall': fx.shock(e.x, e.y, 70, '255,220,160', 20); fx.smokes(e.x, e.y, 8, 10, 12); break;
        case 'expFoundryDown': fx.shake(14); R().fx.flash = Math.max(R().fx.flash, 0.35); fx.bloom(e.x, e.y, 160, 26); fx.embers(e.x, e.y, 20, 4); break;
        case 'expFoundryDrop': fx.shake(16); fx.chunks(e.x, e.y + 20, 24, 6, ['#c9ced3', '#6d757d', '#c8783e', '#d9483b']); fx.smokes(e.x, e.y + 20, 16, 14, 30); fx.bloom(e.x, e.y + 20, 140, 22); break;
        case 'expFoundryFold':
          for (let i = 0; i < 5; i++) { const x = 140 + i * 180 + Math.random() * 60; fx.chunks(x, 30, 6, 4, ['#5d666e', '#8b949c', '#e8b923']); fx.smokes(x, 40, 3, 10, 14); }
          fx.shake(e.last ? 16 : 10); if (e.last) R().fx.flash = Math.max(R().fx.flash, 0.3); break;
        case 'expBossBreak': fx.smokes(e.x, e.y, 14, 12, 30); break;
        default: break;
      }
    },
    update(sim, st) {
      const fx = FX(), T = sim.exp.clock;
      if (T % 7 === 0) for (const pl of st.plates) { const p = st.pol[pl.i]; if (p) { const a = Math.random() * TAU, r = pl.R * (0.4 + 0.5 * Math.random()), d = p > 0 ? -1.4 : 1.4; R().fx.parts.push({ kind: 'dot', x: pl.x + Math.cos(a) * r, y: pl.y + Math.sin(a) * r, vx: Math.cos(a) * d, vy: Math.sin(a) * d, life: 22, max: 22, size: 1.3, color: p > 0 ? 'rgba(255,170,150,0.8)' : 'rgba(170,205,255,0.8)', drag: 1 }); } }
      const pd = st.pinDraw || [];
      if (T % 3 === 0) for (let i = 0; i + 2 < pd.length; i += 3) fx.dots(pd[i], pd[i + 1], 1, '#ffd36a', 2.6, 10);
    },
    drawFloor(ctx, sim, st) {
      const T = time();
      gridNow = sim.grid;
      graphPaper(ctx);
      drawHopper(ctx, sim, st, T);
      for (const pl of st.plates) filings(ctx, pl, st.pol[pl.i], 1, T);
      for (const pl of st.plates) if (!pl.wall) drawPlate(ctx, st, pl, st.pol[pl.i], T);
      drawBossFloor(ctx, sim, sim.exp.boss, T);
    },
    drawWalls(ctx, sim, st) {
      const T = time(), g = sim.grid, b = sim.exp.boss && sim.exp.boss.mod === 'foundry' ? sim.exp.boss : null;
      gridNow = g;
      for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
        if (g[cy][cx] !== TT.WALL || (b && F().cabCell(cx, cy))) continue;
        const k = key(cx, cy);
        if (st.bins.has(k) || st.blocks.has(k)) continue;
        rivets(ctx, cx * CELL + 3, cy * CELL - 2, CELL - 6, CELL - 7, 4);
      }
      cells(st.blocks, (cx, cy) => drawBlock(ctx, (cx + 0.5) * CELL, (cy + 0.5) * CELL - 3, CELL - 4, 0));
      cells(st.bins, (cx, cy) => drawBin(ctx, cx, cy, T));
      st.switches.forEach((q, i) => drawSwitch(ctx, q, st.sw, switchHot[i] != null ? clamp(1 - (T - switchHot[i]) / 20, 0, 1) : 0));
      for (const pl of st.plates) if (pl.wall) drawWallPlate(ctx, st, pl, st.pol[pl.i], T);
    },
    drawAbove(ctx, sim, st) { aimBend(ctx, sim, st); },
    drawHud(ctx, sim, st) {
      if (!st.plates.some((pl) => pl.kind === 'cyc')) return;
      // a small horseshoe with the cycle's gauge, beside the room chain
      const x = sim.mode === 'director' ? 252 : 372, y = C.HUD / 2, per = st.period, c = ((st.cyc % per) + per) % per, warn = per - c <= F().MAG.warn;
      const pl = st.plates.find((q) => q.kind === 'cyc'), pol = st.pol[pl.i];
      ctx.fillStyle = 'rgba(10,12,16,0.5)'; ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill();
      ctx.strokeStyle = warn && Math.floor(time() / 4) % 2 ? '#fff6d8' : polCol(-pol); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 15, -Math.PI / 2, -Math.PI / 2 + c / per * TAU); ctx.stroke();
      horseshoe(ctx, x - 1, y, 8, pol < 0 ? Math.PI : 0, pol, false);
    },
    reset() { for (const k of Object.keys(switchHot)) delete switchHot[k]; },

    drawBoss(ctx, sim, b) {
      const T = time();
      drawGantry(ctx, b, T);
      drawCab(ctx, sim, b, T);
    },
    drawBossAbove(ctx, sim, b) {
      const T = time();
      drawHead(ctx, sim, b, T);
      if (b.throws && b.throws.length) drawThrows(ctx, b);
      if (b.trans > 0) {
        const h = F().headAt(b), k = (b.trans % 40) / 40;
        ctx.strokeStyle = `rgba(230,240,255,${0.5 * (1 - k)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(h.x, h.y, 34 + k * 50, 0, TAU); ctx.stroke();
      }
    },
    bossUpdate(sim, b) {
      const fx = FX(), T = sim.exp.clock, h = F().headAt(b);
      if (b.state === 'dying') {
        if (b.dieT % 5 === 0) fx.smokes(h.x + (Math.random() - 0.5) * 60, h.y, 1, 12, 10);
        if (b.dieT % 11 === 0) { const x = 100 + Math.random() * 840; fx.dots(x, 26, 6, '#ffd36a', 3, 14); }
        return;
      }
      if (b.state !== 'fight') return;
      if (b.trans > 0 && T % 3 === 0) fx.smokes(h.x + (Math.random() - 0.5) * 40, h.y - 10, 1, 10, 6);
      if (b.mode === 'drag' && b.st === 'hot' && T % 5 === 0) fx.smokes(h.x + (Math.random() - 0.5) * 20, h.y + 30, 1, 7, 4);
      if (F().capOpen(b) && !(b.trans > 0) && T % 6 === 0) fx.dots(F().BZ.cab.x, F().BZ.cab.y, 1, '#bff6ff', 2, 12);
      if (b.mode === 'storm' && b.st === 'reload' && T % 4 === 0) fx.embers(h.x, h.y, 1, 1.5);
    }
  });
  const switchHot = {};
})();
