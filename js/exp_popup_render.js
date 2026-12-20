(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render, PU = () => RY.Popup;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = (k) => k * k * (3 - 2 * k);
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);
  const time = () => R().fx.time;
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // Render half of Pop-up Gorge: a storybook gorge of layered card cliffs (moss), ochre paper floor, deep gorges with strata,
  // cream pop-up panels on fold lines, hinged card bridges, paper switch tabs, and the Bookbinder press on the east wall.
  const K = {
    ink: '#3a2a14', inkSoft: 'rgba(58,42,20,0.55)', paper: '#f4e8c8', cream: '#efe2bf', creamD: '#d8c497', creamS: '#b89d68',
    moss: '#6e8a44', mossD: '#4a6230', mossL: '#9bb766', ochre: '#b48a45', ochreD: '#8a6430', umber: '#5c3f1e',
    abyss: '#141c1a', mist: '150,186,168', red: '#d0432a', redL: '#ff7a4a', gold: '#f0c24a', brass: '#c99a3e', brassL: '#f1d27a', iron: '#3d3a3a', ironL: '#6a6560',
    leather: '#7d2f27', leatherL: '#a54a36', thread: '#c8323a'
  };
  const STRATA = ['#9a6c32', '#82592a', '#6a4823', '#53381c', '#3d2a16', '#2a1e12'];
  const LINK = ['#d9573f', '#3f7fc4', '#a454b8', '#2f9a83', '#d8962a', '#c4476f', '#5a8f2e'];

  // ---------- offscreen layers ----------
  function layer(w, h, fn) {
    if (typeof document === 'undefined' || !document.createElement) return null;
    const c = document.createElement('canvas');
    if (!c || !c.getContext) return null;
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    if (!g) return null;
    fn(g);
    return c;
  }
  let cache = { st: null };
  function roomCache(sim, st) {
    if (cache.st === st && cache.grid === sim.grid) return cache;
    const gorge = new Uint8Array(COLS * ROWS);
    const pr = RY.Expedition.parseRoom(sim.exp.def, sim.exp.ri);
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (pr.grid[cy][cx] === TT.PIT) gorge[cy * COLS + cx] = 1;
    cache = { st, grid: sim.grid, gorge, vk: new Map(), tabK: new Map(), sig: -1, walls: null, base: null };
    cache.base = layer(W, H, (g) => { paperFloor(g, sim); gorgeArt(g, gorge); });
    return cache;
  }
  const isG = (c, cx, cy) => cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && c.gorge[cy * COLS + cx] === 1;

  // ochre paper floor: fibres, cut-paper tabs along the walls and soft fold creases
  function paperFloor(g, sim) {
    for (let i = 0; i < 520; i++) {
      const x = hash(i, 1) * W, y = hash(i, 2) * H;
      g.fillStyle = i % 3 ? 'rgba(255,240,200,0.06)' : 'rgba(70,45,15,0.07)';
      g.fillRect(x, y, 1 + hash(i, 3) * 3, 1);
    }
    // creases: a light and a shadow line side by side
    const ri = sim.exp.ri;
    for (let k = 0; k < 3; k++) {
      const y0 = (2.2 + k * 4.6 + (ri % 2)) * CELL, x0 = CELL, x1 = W - CELL, wob = (k + ri) % 2 ? 18 : -18;
      g.lineWidth = 1.2;
      g.strokeStyle = 'rgba(255,238,196,0.13)'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(W / 2, y0 + wob, x1, y0 + wob * 0.4); g.stroke();
      g.strokeStyle = 'rgba(70,45,15,0.12)'; g.beginPath(); g.moveTo(x0, y0 + 2); g.quadraticCurveTo(W / 2, y0 + wob + 2, x1, y0 + wob * 0.4 + 2); g.stroke();
    }
    g.setLineDash([5, 6]); g.strokeStyle = 'rgba(70,45,15,0.14)'; g.lineWidth = 1;
    for (let k = 0; k < 2; k++) { const x = (6 + k * 11 + ri) * CELL + 20; g.beginPath(); g.moveTo(x, CELL); g.lineTo(x + 26, H - CELL); g.stroke(); }
    g.setLineDash([]);
  }

  // the gorge: terraced card strata stepping down from every rim (deepest on the far, north side), a dark abyss, a lit near lip
  function gorgeArt(g, gorge) {
    const at = (cx, cy) => cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && gorge[cy * COLS + cx] === 1;
    const STEP = { n: 5.2, s: 1.4, w: 3.4, e: 3.0 };
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
      if (!at(cx, cy)) continue;
      const x = cx * CELL, y = cy * CELL, N = !at(cx, cy - 1), Sd = !at(cx, cy + 1), Wd = !at(cx - 1, cy), E = !at(cx + 1, cy);
      for (let d = 0; d <= STRATA.length; d++) {
        const l = Wd ? d * STEP.w : 0, r = E ? d * STEP.e : 0, t = N ? d * STEP.n : 0, b = Sd ? d * STEP.s : 0;
        if (d === STRATA.length) {
          const gr = g.createLinearGradient(0, y + t, 0, y + CELL);
          gr.addColorStop(0, '#0e1513'); gr.addColorStop(1, K.abyss);
          g.fillStyle = gr;
        } else g.fillStyle = STRATA[d];
        g.beginPath();
        // torn card edges on the far cliff
        g.moveTo(x + l, y + t);
        if (N && d > 0) for (let s = 1; s <= 4; s++) g.lineTo(x + l + (CELL - l - r) * s / 4, y + t + (hash(cx * 5 + s, cy * 3 + d) - 0.5) * 2.4);
        else g.lineTo(x + CELL - r, y + t);
        g.lineTo(x + CELL - r, y + CELL - b); g.lineTo(x + l, y + CELL - b); g.closePath(); g.fill();
        if (d > 0 && d < STRATA.length && N) { g.fillStyle = 'rgba(255,226,160,0.16)'; g.fillRect(x + l, y + t, CELL - l - r, 1); }
      }
      if (N) { g.fillStyle = 'rgba(255,230,170,0.4)'; g.fillRect(x, y, CELL, 1.5); }
      if (Sd) { g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x, y + CELL - 9, CELL, 3); g.fillStyle = 'rgba(255,236,190,0.3)'; g.fillRect(x, y + CELL - 1.5, CELL, 1.5); }
      if (Wd) { g.fillStyle = 'rgba(255,226,160,0.22)'; g.fillRect(x, y, 1.5, CELL); }
      // paper scraps far below
      for (let i = 0; i < 2; i++) { g.fillStyle = 'rgba(210,196,150,0.14)'; g.fillRect(x + 12 + hash(cx * 9 + i, cy) * 16, y + 16 + hash(cy * 7 + i, cx) * 14, 2, 1); }
    }
  }

  // moss card cliffs: every static wall gets stepped card layers and a cut edge (redrawn when the walls change)
  function wallSig(sim) { let n = 0; const g = sim.grid; for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (g[y][x] === TT.WALL) n += x * 31 + y * 7 + 1; return n; }
  function cliffArt(g, sim) {
    const grid = sim.grid, wall = (cx, cy) => cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && grid[cy][cx] === TT.WALL;
    const proof = sim.exp.proof;
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
      if (!wall(cx, cy) || proof[cy * COLS + cx]) continue;
      const x = cx * CELL, y = cy * CELL - 5;
      // inner card layer, inset where the neighbour is open
      const l = wall(cx - 1, cy) ? 0 : 4, r = wall(cx + 1, cy) ? 0 : 4, t = wall(cx, cy - 1) ? 0 : 4, b = wall(cx, cy + 1) ? 0 : 5;
      g.fillStyle = '#7f9c4e'; g.fillRect(x + l, y + t, CELL - l - r, CELL - t - b);
      const l2 = wall(cx - 1, cy) ? 0 : 9, r2 = wall(cx + 1, cy) ? 0 : 9, t2 = wall(cx, cy - 1) ? 0 : 9, b2 = wall(cx, cy + 1) ? 0 : 10;
      g.fillStyle = '#93b25e'; g.fillRect(x + l2, y + t2, CELL - l2 - r2, CELL - t2 - b2);
      // grass-cut tufts on the open top edges
      if (!wall(cx, cy - 1)) {
        g.fillStyle = '#b3cd78';
        for (let i = 0; i < 4; i++) { const tx = x + 4 + i * 9 + hash(cx, cy + i) * 3; g.beginPath(); g.moveTo(tx, y + 1); g.lineTo(tx + 3, y - 3); g.lineTo(tx + 6, y + 1); g.fill(); }
      }
      if (!wall(cx, cy + 1)) { g.fillStyle = 'rgba(40,52,22,0.55)'; g.fillRect(x, y + CELL - 1, CELL, 1); g.fillStyle = 'rgba(255,250,220,0.12)'; g.fillRect(x + 3, y + CELL - 8, CELL - 6, 1); }
      // a few printed leaf marks
      if (hash(cx * 3, cy * 5) > 0.55) { g.strokeStyle = 'rgba(40,60,20,0.35)'; g.lineWidth = 1; g.beginPath(); const lx = x + 12 + hash(cx, cy) * 14, ly = y + 14 + hash(cy, cx) * 10; g.ellipse(lx, ly, 5, 2.4, -0.6, 0, TAU); g.moveTo(lx - 5, ly + 3); g.lineTo(lx + 5, ly - 3); g.stroke(); }
    }
  }

  // ---------- animation state ----------
  function vkOf(c, i, target) {
    let v = c.vk.get(i);
    if (v == null) { v = target ? 1 : 0; c.vk.set(i, v); }
    return v;
  }
  const falls = [], aimsSeen = new Map();

  // ---------- drawing helpers ----------
  function cellsBox(cells) {
    let x0 = 99, y0 = 99, x1 = -1, y1 = -1;
    for (const k of cells) { const cx = k % COLS, cy = (k / COLS) | 0; x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy); }
    return { x0, y0, x1, y1 };
  }
  // a countdown ring: k runs 1 -> 0
  function ring(ctx, x, y, r, k, col, back) {
    ctx.fillStyle = back || 'rgba(244,232,200,0.92)'; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.fill();
    ctx.strokeStyle = K.ink; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(k, 0, 1)); ctx.closePath(); ctx.fill();
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.fillStyle = K.ink; ctx.fillRect(x + Math.cos(a) * (r + 1) - 0.6, y + Math.sin(a) * (r + 1) - 0.6, 1.2, 1.2); }
  }
  // the paper tab of a timed group: it fills before the group moves
  function fillTab(ctx, x, y, k, hot, jam) {
    const w = 16, h = 9;
    ctx.fillStyle = 'rgba(30,20,10,0.35)'; rr(ctx, x - w / 2 + 1, y - h / 2 + 2, w, h, 3); ctx.fill();
    ctx.fillStyle = K.paper; rr(ctx, x - w / 2, y - h / 2, w, h, 3); ctx.fill();
    if (k > 0) { ctx.fillStyle = jam ? (Math.floor(time() / 6) % 2 ? K.red : '#ffb070') : hot ? K.redL : K.gold; rr(ctx, x - w / 2 + 1.5, y - h / 2 + 1.5, (w - 3) * clamp(k, 0, 1), h - 3, 2); ctx.fill(); }
    ctx.strokeStyle = K.ink; ctx.lineWidth = 1; rr(ctx, x - w / 2, y - h / 2, w, h, 3); ctx.stroke();
  }

  // a pop-up panel cell: flat card on its fold line (k 0) up to a standing card wall (k 1)
  function panelCell(ctx, cx, cy, k, col, shake) {
    const x = cx * CELL + shake, y = cy * CELL;
    if (k < 0.02) {
      ctx.fillStyle = 'rgba(80,55,20,0.22)'; ctx.fillRect(x + 2, y + 3, CELL - 3, CELL - 3);
      ctx.fillStyle = 'rgba(246,234,204,0.55)'; ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
      ctx.strokeStyle = 'rgba(70,45,15,0.6)'; ctx.lineWidth = 1; ctx.strokeRect(x + 2.5, y + 2.5, CELL - 5, CELL - 5);
      ctx.fillStyle = col; ctx.globalAlpha = 0.7; ctx.fillRect(x + 4, y + CELL - 8, CELL - 8, 2.5); ctx.globalAlpha = 1;
      // the fold line at the hinge and the pop-up score marks
      ctx.setLineDash([4, 3]); ctx.strokeStyle = 'rgba(70,45,15,0.8)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(x + 3, y + CELL - 3.5); ctx.lineTo(x + CELL - 3, y + CELL - 3.5); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(70,45,15,0.3)'; ctx.beginPath(); ctx.moveTo(x + 7, y + 7); ctx.lineTo(x + 13, y + 13); ctx.moveTo(x + CELL - 7, y + 7); ctx.lineTo(x + CELL - 13, y + 13); ctx.stroke();
      return;
    }
    const lift = 12 * k + 10 * Math.sin(Math.PI * clamp(k, 0, 1)) * (k < 1 ? 1 : 0);
    const top = y + CELL - (CELL + lift) * Math.min(1, k * 1.15) ;
    ctx.fillStyle = `rgba(30,22,10,${0.4 * k})`; rr(ctx, x + 4, y + 6, CELL, CELL - 2, 4); ctx.fill();
    // the card's underside (front face) grows from the hinge
    ctx.fillStyle = K.creamS; rr(ctx, x, y + CELL - 5 - lift * 0.75 - 0.5, CELL, 5 + lift * 0.75 + 0.5, 3); ctx.fill();
    ctx.fillStyle = K.cream; rr(ctx, x, top, CELL, y + CELL - 5 - lift * 0.75 - top, 4); ctx.fill();
    // printed storybook border and a coloured band for its group
    ctx.strokeStyle = 'rgba(120,80,30,0.45)'; ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
    ctx.strokeRect(x + 4.5, top + 4.5, CELL - 9, Math.max(2, y + CELL - 13 - lift * 0.75 - top)); ctx.setLineDash([]);
    ctx.fillStyle = col; ctx.fillRect(x + 4, top + 2, CELL - 8, 2);
    ctx.strokeStyle = 'rgba(58,42,20,0.65)'; ctx.lineWidth = 1; rr(ctx, x + 0.5, top + 0.5, CELL - 1, y + CELL - 5.5 - lift * 0.75 - top, 4); ctx.stroke();
  }

  // a fold-out bridge: one card per cell; open (k 1), unfolding or folding (0 < k < 1), folded (k 0: a stack at the bank)
  function bridgeCell(ctx, c, cx, cy, horiz, k, hot) {
    const x = cx * CELL, y = cy * CELL;
    if (k < 0.03) return;
    const ox = horiz ? x : x, oy = y;
    ctx.save();
    if (k < 1) { ctx.globalAlpha = 0.35 + 0.65 * k; }
    // shadow into the gorge
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(ox + 3, oy + 6, CELL, CELL);
    const lift = (1 - k) * 10;
    ctx.translate(0, -lift);
    ctx.fillStyle = (cx + cy) % 2 ? '#e9d6a6' : '#e2cd99'; ctx.fillRect(ox, oy, CELL, CELL);
    // plank folds across the crossing
    ctx.strokeStyle = hot ? `rgba(208,67,42,${0.55 + 0.45 * Math.sin(time() * 0.5)})` : 'rgba(110,78,36,0.55)'; ctx.lineWidth = hot ? 2 : 1;
    ctx.beginPath();
    if (horiz) { for (let i = 1; i < 4; i++) { ctx.moveTo(ox + i * 10, oy + 1); ctx.lineTo(ox + i * 10, oy + CELL - 1); } }
    else { for (let i = 1; i < 4; i++) { ctx.moveTo(ox + 1, oy + i * 10); ctx.lineTo(ox + CELL - 1, oy + i * 10); } }
    ctx.stroke();
    // edges of the card
    ctx.fillStyle = 'rgba(80,55,20,0.5)';
    if (horiz) { if (!isG(c, cx, cy - 1) || true) ctx.fillRect(ox, oy, CELL, 1.5); ctx.fillRect(ox, oy + CELL - 2, CELL, 2); }
    else { ctx.fillRect(ox, oy, 1.5, CELL); ctx.fillRect(ox + CELL - 2, oy, 2, CELL); }
    ctx.restore();
  }
  function bankStack(ctx, x, y, horiz, col) {
    // a folded bridge waits as a little stack of card against the bank
    ctx.save(); ctx.translate(x, y);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 ? '#d9c491' : '#ead8aa';
      if (horiz) rr(ctx, -3 + i * 2, -14 + i, 6, 28, 2); else rr(ctx, -14 + i, -3 + i * 2, 28, 6, 2);
      ctx.fill(); ctx.strokeStyle = 'rgba(70,45,15,0.6)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    ctx.fillStyle = col; if (horiz) ctx.fillRect(-1, -6, 2, 12); else ctx.fillRect(-6, -1, 12, 2);
    ctx.restore();
  }

  // a switch tab on a wall face
  function drawTab(ctx, t, live, flash, col, aimed) {
    const d = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] }[t.f], fx = t.x - d[0] * 6, fy = t.y - d[1] * 6;
    const ext = live ? 13 : 5;
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(Math.atan2(d[1], d[0]));
    ctx.fillStyle = 'rgba(30,20,10,0.35)'; ctx.beginPath(); ctx.moveTo(1, -9 + 2); ctx.lineTo(ext + 1, -6 + 2); ctx.lineTo(ext + 1, 6 + 2); ctx.lineTo(1, 9 + 2); ctx.fill();
    ctx.fillStyle = flash > 0 ? '#fff6dc' : t.ric ? K.gold : '#e9674c';
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(ext, -6); ctx.lineTo(ext, 6); ctx.lineTo(0, 9); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = K.ink; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = col; ctx.fillRect(2, -3, Math.max(1, ext - 5), 6);
    ctx.strokeStyle = 'rgba(58,42,20,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0.5, -8); ctx.lineTo(0.5, 8); ctx.stroke();
    if (live) { ctx.strokeStyle = 'rgba(255,250,230,0.8)'; ctx.beginPath(); ctx.moveTo(ext - 2, -5); ctx.lineTo(ext - 2, 5); ctx.stroke(); }
    ctx.restore();
    if (live && !aimed) {
      const p = 0.5 + 0.5 * Math.sin(time() * 0.12 + t.x * 0.01);
      ctx.strokeStyle = `rgba(255,244,210,${0.3 + 0.35 * p})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(t.x, t.y, 12 + p * 3, 0, TAU); ctx.stroke();
    }
  }

  // ---------- the mod's layers ----------
  RY.ExpMods.render('popup', {
    consume(e, sim) {
      const fx = FX();
      switch (e.type) {
        case 'expPopupWall': if (e.on) { fx.shake(1.5); fx.dots(e.x, e.y, 6, '#f4e8c8', 1.6, 16); } break;
        case 'expPopupBridge': fx.dots(e.x, e.y, e.on ? 6 : 10, '#e9d6a6', e.on ? 1.2 : 2.2, 18); if (!e.on) fx.chunks(e.x, e.y, 5, 1.6, ['#e9d6a6', '#d9c491', '#c9b07a']); break;
        case 'expPopupTab': fx.flash(e.x, e.y, 16); fx.dots(e.x, e.y, 5, '#ffd36a', 1.6, 12); break;
        case 'expPopupFall': falls.push({ x: e.x, y: e.y, hull: e.hull || 0, color: e.color || '#e2674f', t: 0 }); fx.dots(e.x, e.y, 8, '#e9d6a6', 1.8, 18); break;
        case 'expPopupDrop': fx.dots(e.x, e.y, 4, '#2a2f3d', 1, 14); break;
        case 'expPopupSlam': fx.shake(7); for (let x = 60; x < PU().FACE; x += 70) fx.smokes(x, e.y + 10, 1, 9, 18); break;
        case 'expPopupPress': break;
        case 'expPopupScrew': if (e.open) { fx.dots(e.x, e.y, 8, '#f1d27a', 1.8, 18); } break;
        case 'expPopupNeedle': fx.shake(2); break;
        case 'expPopupStitch': fx.dots(e.x, e.y, 5, '#e8e8f0', 1.6, 12); break;
        case 'expPopupPage': fx.dots(e.x, e.y, 10, '#f4e8c8', 2.2, 20); break;
        case 'expPopupTear': fx.chunks(e.x, e.y, 5, 1.6, ['#f4e8c8', '#efe2bf', '#d8c497']); break;
        case 'expPopupHeart': if (e.open) { fx.bloom(e.x, e.y, 70, 22); fx.shock(e.x, e.y, 60, '255,214,120', 20); } break;
        case 'expPopupRewind': fx.shake(8); fx.bloom(e.x, e.y, 120, 26); fx.chunks(e.x, e.y + 60, 14, 3, ['#c99a3e', '#3d3a3a', '#efe2bf']); break;
        case 'expPopupDeck': fx.shake(3); break;
        case 'expPopupCall': fx.smokes(e.x, e.y, 6, 10, 10); fx.shock(e.x, e.y, 40, '244,232,200', 18); break;
        case 'expPopupDown': fx.shake(14); fx.bloom(e.x, e.y, 200, 40); break;
        case 'expBossBreak': fx.shake(10); fx.bloom(e.x, e.y, 110, 28); fx.chunks(e.x, e.y, 16, 3.4, ['#efe2bf', '#c99a3e', '#7d2f27']); break;
        case 'expBossPhase': fx.shake(4); break;
        default: break;
      }
    },
    update(sim, st) {
      if (!st) return;
      const c = roomCache(sim, st);
      st.g.forEach((g, i) => {
        const tgt = g.on ? 1 : 0, v = vkOf(c, i, g.on);
        const sp = g.kind === 'w' ? (tgt > v ? 0.075 : 0.12) : (tgt > v ? 0.05 : 0.07);
        c.vk.set(i, tgt > v ? Math.min(tgt, v + sp) : Math.max(tgt, v - sp));
      });
      for (const f of falls) f.t++;
      while (falls.length && falls[0].t > 60) falls.shift();
      if (sim.exp.clock % 14 === 0) for (const g of st.g) if (g.kind === 'w' && g.jam) FX().dots(g.x, g.y, 1, '#ff9a6a', 1, 10);
    },
    drawFloor(ctx, sim, st) {
      if (!st) return;
      const c = roomCache(sim, st), T = time();
      if (c.base) ctx.drawImage(c.base, 0, 0); else { paperFloor(ctx, sim); gorgeArt(ctx, c.gorge); }
      // drifting mist low in the gorge
      ctx.save();
      for (let i = 0; i < 9; i++) {
        const k = ((T * 0.15 + i * 117) % (W + 200)) - 100, cy = (i * 5 + 3) % 14 + 1;
        for (let cx = Math.floor(k / CELL) - 1; cx <= Math.floor(k / CELL) + 1; cx++) if (isG(c, cx, cy)) {
          ctx.fillStyle = `rgba(${K.mist},0.06)`; ctx.beginPath(); ctx.ellipse(k, (cy + 0.6) * CELL, 34, 7, 0, 0, TAU); ctx.fill(); break;
        }
      }
      ctx.restore();
      // bridges over the gorge
      st.g.forEach((g, i) => {
        if (g.kind !== 'b' || !g.cells.length) return;
        const k = vkOf(c, i, g.on), bx = cellsBox(g.cells), horiz = !isG(c, bx.x0 - 1, bx.y0) || !isG(c, bx.x1 + 1, bx.y0);
        const hot = g.on && PU().nextOn(sim, g) === false && g.sn <= PU().POP.fold;
        for (const key of g.cells) bridgeCell(ctx, c, key % COLS, (key / COLS) | 0, horiz, k, hot);
        if (k < 0.5 && !g.deck) {
          // folded: a stack against each bank and a ghost outline across
          const col = LINK[i % LINK.length];
          ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(244,232,200,0.35)'; ctx.lineWidth = 1;
          ctx.strokeRect(bx.x0 * CELL + 2, bx.y0 * CELL + 2, (bx.x1 - bx.x0 + 1) * CELL - 4, (bx.y1 - bx.y0 + 1) * CELL - 4); ctx.setLineDash([]);
          if (horiz) { bankStack(ctx, bx.x0 * CELL - 4, (bx.y0 + bx.y1 + 1) / 2 * CELL, true, col); }
          else bankStack(ctx, (bx.x0 + bx.x1 + 1) / 2 * CELL, bx.y0 * CELL - 4, false, col);
        }
      });
      // strings from each switch tab to what it moves
      ctx.save(); ctx.setLineDash([2, 5]); ctx.lineWidth = 1;
      for (const t of st.tabs) {
        if (!t.on || t.host >= 0) continue;
        const g = st.g[t.link];
        ctx.strokeStyle = LINK[t.link % LINK.length]; ctx.globalAlpha = 0.33;
        ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.quadraticCurveTo((t.x + g.x) / 2, (t.y + g.y) / 2 + 30, g.x, g.y); ctx.stroke();
      }
      ctx.restore();
      // falling tanks drop into the gorge
      for (const f of falls) {
        const k = f.t / 60, s = 1 - 0.75 * k;
        ctx.save(); ctx.translate(f.x, f.y + k * 18); ctx.rotate(f.hull + k * 2.4); ctx.scale(s, s);
        ctx.globalAlpha = 1 - k * 0.9;
        ctx.fillStyle = f.color; rr(ctx, -16, -12, 32, 24, 5); ctx.fill();
        ctx.fillStyle = `rgba(10,14,12,${0.3 + 0.6 * k})`; rr(ctx, -16, -12, 32, 24, 5); ctx.fill();
        ctx.restore();
      }
    },
    drawWalls(ctx, sim, st) {
      if (!st) return;
      const c = roomCache(sim, st), sig = wallSig(sim);
      if (c.sig !== sig) { c.sig = sig; c.walls = layer(W, H, (g) => cliffArt(g, sim)); }
      if (c.walls) ctx.drawImage(c.walls, 0, 0); else cliffArt(ctx, sim);
      const POP = PU().POP;
      st.g.forEach((g, i) => {
        if (g.kind !== 'w' || !g.cells.length) return;
        const k = vkOf(c, i, g.on), col = LINK[i % LINK.length];
        const shake = g.jam ? Math.sin(time() * 1.7) * 1.2 : 0;
        const ks = [...g.cells].sort((a, b) => a - b);
        for (const key of ks) panelCell(ctx, key % COLS, (key / COLS) | 0, ease(clamp(k, 0, 1)), col, shake);
      });
      // indicator tabs: a timed or scheduled group fills its tab before it moves
      st.g.forEach((g, i) => {
        if (!g.cells.length || g.deck) return;
        const k = vkOf(c, i, g.on), next = PU().nextOn(sim, g);
        const win = g.kind === 'w' ? POP.warn : next === false ? POP.fold : POP.warn;
        const f = g.sn < win ? 1 - g.sn / win : 0;
        const bx = cellsBox(g.cells);
        if (g.kind === 'w') {
          const x = (bx.x0 + bx.x1 + 1) / 2 * CELL, y = bx.y1 * CELL + CELL - 4 - (k > 0.5 ? 5 : 0) + (bx.x0 === bx.x1 ? 0 : 0);
          if (g.mode !== 'boss' || f > 0) fillTab(ctx, (bx.x1 + 1) * CELL - 10, (bx.y1 + 1) * CELL - 4, f, f > 0.75, g.jam);
          void x; void y;
        } else if (g.on && next === false && g.sn <= POP.fold) {
          const cx = (bx.x0 + bx.x1 + 1) / 2 * CELL, cy = (bx.y0 + bx.y1 + 1) / 2 * CELL;
          ring(ctx, cx, cy, 8, g.sn / POP.fold, g.sn < 40 ? K.red : '#e98a3a');
        } else if (!g.on && f > 0 && k < 0.5) {
          const cx = (bx.x0 + bx.x1 + 1) / 2 * CELL, cy = (bx.y0 + bx.y1 + 1) / 2 * CELL;
          ctx.globalAlpha = 0.5 + 0.5 * f; fillTab(ctx, cx, cy, f, false, false); ctx.globalAlpha = 1;
        }
      });
      // switch tabs
      st.tabs.forEach((t, i) => {
        if (!t.on) return;
        const live = PU().tabLive(sim, st, t) && t.cool <= 0;
        if (t.host >= 0 && !(st.g[t.host].on)) return;
        const fl = c.tabK.get(i) || 0;
        drawTab(ctx, t, live, fl, LINK[t.link % LINK.length], st.aims.some((a) => a.tab === i));
      });
    },
    drawAbove(ctx, sim, st) {
      if (!st) return;
      // an enemy lining up a switch tab: ink sight line and a closing target ring
      for (const a of st.aims) {
        const t = sim.tanks.find((q) => q.id === a.tid && q.alive), tab = st.tabs[a.tab];
        if (!t || !tab) continue;
        const k = clamp(a.fired ? 1 : a.t / PU().POP.aim, 0, 1);
        ctx.save();
        ctx.strokeStyle = `rgba(150,30,20,${0.35 + 0.45 * k})`; ctx.lineWidth = 1.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -time() * 0.6;
        ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(tab.x, tab.y); ctx.stroke(); ctx.setLineDash([]);
        const r = lerp(26, 10, k);
        ctx.strokeStyle = `rgba(208,50,30,${0.5 + 0.5 * k})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(tab.x, tab.y, r, 0, TAU); ctx.stroke();
        for (let q = 0; q < 4; q++) { const an = q * Math.PI / 2 + time() * 0.05; ctx.beginPath(); ctx.moveTo(tab.x + Math.cos(an) * (r + 3), tab.y + Math.sin(an) * (r + 3)); ctx.lineTo(tab.x + Math.cos(an) * (r + 8), tab.y + Math.sin(an) * (r + 8)); ctx.stroke(); }
        ctx.restore();
      }
    },
    reset() { falls.length = 0; cache = { st: null }; aimsSeen.clear(); },

    // ---------- the boss ----------
    drawBoss(ctx, sim, b) { drawMachine(ctx, sim, b); drawFloorMarks(ctx, sim, b); },
    drawBossAbove(ctx, sim, b) { drawPlates(ctx, sim, b); drawNeedles(ctx, sim, b); drawPages(ctx, sim, b); drawDying(ctx, sim, b); },
    bossUpdate(sim, b) {
      const fx = FX(), BK = PU().BK, T = sim.exp.clock;
      if (b.state === 'fight' && b.open && T % 5 === 0) {
        if (b.phase === 1) fx.dots(BK.screw.x, lerp(BK.screw.y0, BK.screw.y1, Math.random()), 1, '#f1d27a', 1.2, 14);
        else if (b.phase === 2) fx.dots(BK.head.x, b.hy, 1, '#ff8a7a', 1.2, 12);
        else fx.embers(BK.heart.x, BK.heart.y, 1, 1.2);
      }
      if (b.state === 'dying') {
        if (b.dieT % 7 === 0) fx.smokes(PU().FACE + 20 + Math.random() * 130, 80 + Math.random() * 480, 1, 12, 10);
        if (b.dieT % 12 === 0) fx.chunks(PU().FACE + 30 + Math.random() * 120, 300 + Math.random() * 200, 4, 2.6, ['#f4e8c8', '#efe2bf', '#7d2f27']);
        if (b.dieT === 120) { fx.shake(16); fx.bloom(PU().FACE + 70, 420, 220, 40); fx.chunks(PU().FACE + 60, 420, 40, 5, ['#f4e8c8', '#efe2bf', '#c99a3e', '#7d2f27']); }
      }
      if (b.rewind > 0 && T % 4 === 0) fx.dots(PU().FACE + 10, 120 + Math.random() * 200, 2, '#f1d27a', 2.2, 14);
    }
  });

  // ---------- the Bookbinder ----------
  let machineArt = null;
  const MX = () => PU().FACE;
  function machineStatic(g) {
    const x0 = MX(), x1 = W - CELL, y0 = CELL - 6, y1 = H - CELL + 2;
    // back plate: layered ochre card with a moss cloth spine strip
    g.fillStyle = 'rgba(20,14,8,0.5)'; g.fillRect(x0 - 6, y0 + 6, x1 - x0 + 6, y1 - y0);
    g.fillStyle = '#5a3d1d'; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = '#7a5428'; rr(g, x0 + 6, y0 + 6, x1 - x0 - 12, y1 - y0 - 12, 8); g.fill();
    g.fillStyle = '#946a33'; rr(g, x0 + 14, y0 + 14, x1 - x0 - 28, y1 - y0 - 28, 8); g.fill();
    for (let y = y0 + 20; y < y1 - 20; y += 9) { g.fillStyle = 'rgba(255,230,170,0.06)'; g.fillRect(x0 + 16, y, x1 - x0 - 32, 3); }
    g.fillStyle = K.mossD; g.fillRect(x1 - 26, y0 + 6, 16, y1 - y0 - 12);
    g.fillStyle = K.moss; for (let y = y0 + 16; y < y1 - 16; y += 28) rr(g, x1 - 24, y, 12, 14, 3), g.fill();
    // the press frame: two iron posts and the crossbeam
    for (const px of [x0 + 34, x0 + 120]) {
      g.fillStyle = K.iron; rr(g, px - 9, y0 + 30, 18, 280, 4); g.fill();
      g.fillStyle = K.ironL; g.fillRect(px - 7, y0 + 32, 3, 276);
    }
    g.fillStyle = K.iron; rr(g, x0 + 14, y0 + 20, 136, 30, 6); g.fill();
    g.fillStyle = K.ironL; g.fillRect(x0 + 18, y0 + 23, 128, 4);
    for (const px of [x0 + 22, x0 + 142]) { g.fillStyle = K.brass; g.beginPath(); g.arc(px, y0 + 35, 5, 0, TAU); g.fill(); }
    // the bed under the book
    g.fillStyle = '#3e2a14'; rr(g, x0 + 8, 300, 150, 200, 8); g.fill();
    g.fillStyle = '#4f3618'; rr(g, x0 + 12, 304, 142, 192, 8); g.fill();
    // the sewing frame at the foot: uprights, cords, spools
    g.fillStyle = '#6d4a22'; rr(g, x0 + 20, 510, 10, 74, 3); g.fill(); rr(g, x0 + 132, 510, 10, 74, 3); g.fill();
    g.fillStyle = '#7d5728'; rr(g, x0 + 16, 506, 130, 10, 3); g.fill();
    g.strokeStyle = '#e9dcbc'; g.lineWidth = 1.5; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(x0 + 44 + i * 20, 516); g.lineTo(x0 + 44 + i * 20, 584); g.stroke(); }
    const spool = (x, y, col) => { g.fillStyle = '#d9c491'; rr(g, x - 9, y - 12, 18, 24, 3); g.fill(); g.fillStyle = col; g.fillRect(x - 7, y - 8, 14, 16); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1; for (let k = -6; k <= 6; k += 3) { g.beginPath(); g.moveTo(x - 7, y + k); g.lineTo(x + 7, y + k + 1); g.stroke(); } };
    spool(x0 + 54, 556, K.thread); spool(x0 + 84, 560, '#3f7fc4'); spool(x0 + 112, 554, '#e0a030');
    // stacked signatures beside the book
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#efe2bf' : '#e2d2a8'; rr(g, x0 + 104, 470 - i * 5, 46, 6, 2); g.fill(); g.strokeStyle = 'rgba(70,45,15,0.4)'; g.lineWidth = 0.8; g.stroke(); }
    // the stitching rail along the face
    g.fillStyle = K.brass; g.fillRect(x0 - 2, y0 + 8, 4, y1 - y0 - 16); g.fillRect(x0 + 6, y0 + 8, 3, y1 - y0 - 16);
    g.fillStyle = K.brassL; g.fillRect(x0 - 1, y0 + 8, 1, y1 - y0 - 16);
    for (let y = y0 + 20; y < y1 - 10; y += 40) { g.fillStyle = K.iron; g.fillRect(x0 - 4, y, 14, 4); }
  }
  function drawMachine(ctx, sim, b) {
    const BK = PU().BK, x0 = MX(), T = time();
    if (!machineArt) machineArt = layer(W - CELL - x0 + 8, H, (g) => { g.translate(-(x0 - 8), 0); machineStatic(g); }) || null;
    // dormant: folded flat into the page; wake: pops up out of it
    const pk = b.state === 'dormant' ? 0.08 : b.state === 'wake' ? ease(clamp(b.wakeT / BK.wake, 0, 1)) : 1;
    if (pk < 1) {
      // the closed spread the machine lies folded in until it wakes
      const cy0 = CELL - 6, cy1 = H - CELL + 2, cw = W - CELL - x0;
      ctx.fillStyle = 'rgba(20,14,8,0.45)'; ctx.fillRect(x0 - 6, cy0 + 6, cw + 6, cy1 - cy0);
      ctx.fillStyle = '#6b4a24'; ctx.fillRect(x0, cy0, cw, cy1 - cy0);
      ctx.fillStyle = '#8a6230'; ctx.fillRect(x0 + 5, cy0 + 5, cw - 10, cy1 - cy0 - 10);
      ctx.strokeStyle = 'rgba(40,26,10,0.5)'; ctx.lineWidth = 1;
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x0 + 5 + i * 3, cy0 + 8); ctx.lineTo(x0 + 5 + i * 3, cy1 - 8); ctx.stroke(); }
      ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(x0 + cw / 2, cy0 + 10); ctx.lineTo(x0 + cw / 2, cy1 - 10); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.save();
    if (pk < 1) { ctx.translate(W - CELL, 0); ctx.scale(Math.max(0.08, pk), 1); ctx.translate(-(W - CELL), 0); }
    if (machineArt) ctx.drawImage(machineArt, x0 - 8, 0); else machineStatic(ctx);
    const dk = b.state === 'dying' ? clamp(b.dieT / 120, 0, 1) : b.state === 'dead' ? 1 : 0;
    const spin = (b.rewind > 0 ? -b.rewind * 0.25 : 0) + (b.phase === 1 && b.slams.length ? b.slams[0].t * 0.05 : 0) + T * 0.01 + dk * 30;
    // handwheel
    const hx = x0 + 77, hy = 80;
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(spin);
    ctx.strokeStyle = K.iron; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.stroke();
    ctx.strokeStyle = K.ironL; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 32, -2.4, -1.2); ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = K.iron;
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 28, Math.sin(a) * 28); ctx.stroke(); }
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + 0.5; ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(Math.cos(a) * 30, Math.sin(a) * 30, 3.5, 0, TAU); ctx.fill(); }
    ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fill(); ctx.fillStyle = K.brassL; ctx.beginPath(); ctx.arc(-2, -2, 3, 0, TAU); ctx.fill();
    ctx.restore();
    // the press screw standing proud of the face, under its iron sleeve
    const S = BK.screw, sx = S.x + 3, open1 = b.phase === 1 && b.open && b.state === 'fight' && !(b.trans > 0);
    const sl = open1 ? Math.min(1, (BK.slam.open - b.openT) / 10 + 0.0001) : 0;
    const sleeveTop = S.y0 - 6 - sl * (S.y1 - S.y0 - 8);
    ctx.fillStyle = 'rgba(20,14,8,0.4)'; rr(ctx, sx - 11, S.y0 - 4, 24, S.y1 - S.y0 + 16, 6); ctx.fill();
    const tg = ctx.createLinearGradient(sx - 10, 0, sx + 10, 0);
    tg.addColorStop(0, '#8a6424'); tg.addColorStop(0.45, open1 ? '#ffe9a0' : K.brassL); tg.addColorStop(1, '#7a5420');
    ctx.fillStyle = tg; rr(ctx, sx - 10, S.y0 - 6, 20, S.y1 - S.y0 + 12, 5); ctx.fill();
    ctx.save(); rr(ctx, sx - 10, S.y0 - 6, 20, S.y1 - S.y0 + 12, 5); ctx.clip();
    ctx.strokeStyle = open1 ? 'rgba(120,70,10,0.8)' : 'rgba(90,60,20,0.7)'; ctx.lineWidth = 2.2;
    const scroll = (spin * 14) % 10;
    for (let y = S.y0 - 16 + scroll; y < S.y1 + 10; y += 10) { ctx.beginPath(); ctx.moveTo(sx - 10, y); ctx.lineTo(sx + 10, y + 6); ctx.stroke(); }
    ctx.restore();
    if (open1) {
      const p = 0.5 + 0.5 * Math.sin(T * 0.25);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,200,90,${0.22 + 0.2 * p})`; rr(ctx, sx - 16, S.y0 - 8, 32, S.y1 - S.y0 + 16, 10); ctx.fill();
      ctx.restore();
    }
    // the sleeve (iron, with brass bands); it slides up while the plate lifts
    ctx.save(); ctx.beginPath(); ctx.rect(sx - 14, Math.max(66, sleeveTop - 4), 28, Math.max(10, S.y1 + 12 - sleeveTop - sl * (S.y1 - S.y0 - 8))); ctx.clip();
    ctx.fillStyle = K.iron; rr(ctx, sx - 12, sleeveTop, 24, S.y1 - S.y0 + 14, 6); ctx.fill();
    ctx.fillStyle = K.ironL; ctx.fillRect(sx - 9, sleeveTop + 2, 3, S.y1 - S.y0 + 8);
    for (let y = sleeveTop + 14; y < sleeveTop + S.y1 - S.y0; y += 34) { ctx.fillStyle = K.brass; ctx.fillRect(sx - 12, y, 24, 4); }
    ctx.restore();
    // the book on its bed, half open toward the arena; the heart glows when a volley is spent
    drawBook(ctx, sim, b, dk);
    // the stitching head on its rail
    drawHead(ctx, sim, b);
    // the crosshead plate, lowered over the book as the press closes on itself
    if (dk > 0) {
      const py = lerp(110, 330, ease(dk));
      ctx.fillStyle = 'rgba(20,14,8,0.45)'; rr(ctx, x0 + 10, py + 8, 150, 26, 5); ctx.fill();
      ctx.fillStyle = K.iron; rr(ctx, x0 + 6, py, 150, 24, 5); ctx.fill();
      ctx.fillStyle = K.ironL; ctx.fillRect(x0 + 10, py + 3, 142, 3);
      ctx.fillStyle = K.brass; ctx.fillRect(x0 + 70, 50, 14, py - 50);
    }
    // hit flash on the current weak point
    if (b.hitT > 0 && b.state === 'fight') {
      const pt = currentPoint(sim, b);
      if (pt) { ctx.fillStyle = `rgba(255,250,230,${b.hitT / 14})`; ctx.beginPath(); ctx.arc(pt.x, pt.y, (pt.r || 12) + 8, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
  function currentPoint(sim, b) {
    const BK = PU().BK;
    return b.phase === 1 ? { x: BK.screw.x, y: (BK.screw.y0 + BK.screw.y1) / 2, r: 30 } : b.phase === 2 ? { x: BK.head.x, y: b.hy, r: BK.head.r } : { x: BK.heart.x, y: BK.heart.y, r: BK.heart.r };
  }
  function drawBook(ctx, sim, b, dk) {
    const BK = PU().BK, x0 = MX(), T = time(), cx = x0 + 96, cy = BK.heart.y;
    const open3 = b.phase === 3 && b.open && b.state === 'fight' && !(b.trans > 0);
    const shut = ease(dk);
    // back cover and spine
    ctx.fillStyle = 'rgba(15,10,5,0.45)'; rr(ctx, x0 + 4, cy - 92, 150, 196, 8); ctx.fill();
    ctx.fillStyle = K.leather; rr(ctx, cx - 6, cy - 96, 64, 192, 6); ctx.fill();
    ctx.fillStyle = K.leatherL; for (const y of [cy - 70, cy - 20, cy + 30, cy + 80]) ctx.fillRect(cx - 6, y, 64, 5);
    ctx.fillStyle = K.gold; ctx.fillRect(cx + 4, cy - 90, 2, 180);
    // pages fanned toward the face; they flutter while a volley flies and close up as the book shuts
    const fan = (1 - shut) * (b.phase === 3 ? 1 : 0.55);
    for (let i = 0; i < 9; i++) {
      const k = i / 8, flut = b.pages && b.pages.length ? Math.sin(T * 0.3 + i) * 3 : 0;
      const ex = lerp(cx - 4, x0 - 10 + i * 2, fan) + flut, top = cy - 84 + k * 4, bot = cy + 84 - k * 4;
      ctx.fillStyle = i % 2 ? '#f4e8c8' : '#e9dab3';
      ctx.beginPath(); ctx.moveTo(cx, top); ctx.quadraticCurveTo((cx + ex) / 2, top - 8 * fan, ex, top + 6); ctx.lineTo(ex, bot - 6); ctx.quadraticCurveTo((cx + ex) / 2, bot + 8 * fan, cx, bot); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(70,45,15,0.35)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    // printed lines on the top page
    if (fan > 0.2) {
      ctx.strokeStyle = 'rgba(58,42,20,0.3)'; ctx.lineWidth = 1;
      for (let y = cy - 60; y < cy + 60; y += 9) { ctx.beginPath(); ctx.moveTo(lerp(cx - 2, x0 + 8, fan), y); ctx.lineTo(cx - 8, y); ctx.stroke(); }
    }
    // the heart: a gilt medallion in the gutter, shuttered by two page flaps unless open
    const hx = BK.heart.x + 6, hy = cy;
    const glow = open3 ? 0.6 + 0.4 * Math.sin(T * 0.3) : 0;
    if (glow > 0) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(hx, hy, 2, hx, hy, 48);
      gr.addColorStop(0, `rgba(255,236,170,${0.85 * glow})`); gr.addColorStop(0.5, `rgba(255,160,80,${0.35 * glow})`); gr.addColorStop(1, 'rgba(255,120,60,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(hx, hy, 48, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = K.leather; ctx.beginPath(); ctx.arc(hx, hy, 18, 0, TAU); ctx.fill();
    ctx.fillStyle = open3 ? '#ffd47a' : '#8a5a2a'; ctx.beginPath(); ctx.arc(hx, hy, 13, 0, TAU); ctx.fill();
    ctx.strokeStyle = K.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(hx, hy, 15, 0, TAU); ctx.stroke();
    ctx.strokeStyle = open3 ? '#a4561e' : '#4a2c12'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + T * 0.02; ctx.beginPath(); ctx.moveTo(hx + Math.cos(a) * 4, hy + Math.sin(a) * 4); ctx.lineTo(hx + Math.cos(a) * 11, hy + Math.sin(a) * 11); ctx.stroke(); }
    if (!open3) {
      // closed: an iron clasp plate buckled over the medallion
      ctx.fillStyle = K.iron; rr(ctx, hx - 17, hy - 12, 30, 24, 5); ctx.fill();
      ctx.fillStyle = K.ironL; ctx.fillRect(hx - 15, hy - 10, 26, 3);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(hx - 2, hy - 11); ctx.lineTo(hx - 2, hy + 11); ctx.stroke();
      ctx.fillStyle = K.brass; ctx.fillRect(hx - 22, hy - 4, 10, 8);
    }
    // front cover: swung open toward the arena, swinging shut on defeat
    const ang = lerp(-1.05, 0, shut), len = 92;
    ctx.save(); ctx.translate(cx, cy - 96);
    ctx.fillStyle = K.leather;
    const w = len * Math.cos(ang * 0.9);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-w * (1 - shut) * 0.25 - 2, -8 * (1 - shut)); ctx.lineTo(-w * (1 - shut) * 0.25 - 2, 192 + 8 * (1 - shut)); ctx.lineTo(0, 192); ctx.closePath(); ctx.fill();
    ctx.restore();
    if (shut > 0) {
      // the cover comes over the pages as the book folds shut
      ctx.fillStyle = K.leather; rr(ctx, lerp(cx - 4, x0 - 6, shut) , cy - 96, lerp(4, cx - x0 + 6, shut), 192, 6); ctx.fill();
      ctx.fillStyle = K.leatherL; for (const y of [cy - 70, cy - 20, cy + 30, cy + 80]) ctx.fillRect(lerp(cx - 4, x0 - 6, shut), y, lerp(4, cx - x0 + 6, shut), 4);
      ctx.fillStyle = K.gold; ctx.beginPath(); ctx.arc(lerp(cx, x0 + 40, shut), cy, 10 * shut, 0, TAU); ctx.fill();
    }
  }
  function drawHead(ctx, sim, b) {
    const BK = PU().BK, x = MX() - 4, y = b.hy, T = time();
    const open2 = b.phase === 2 && b.open && b.state === 'fight' && !(b.trans > 0);
    const warn = b.phase === 2 && b.hd.st === 'warn';
    ctx.fillStyle = 'rgba(15,10,5,0.45)'; rr(ctx, x - 22, y - 16, 40, 36, 6); ctx.fill();
    ctx.fillStyle = '#6d4a22'; rr(ctx, x - 24, y - 20, 36, 36, 6); ctx.fill();
    ctx.fillStyle = '#8a6430'; rr(ctx, x - 21, y - 17, 30, 30, 5); ctx.fill();
    ctx.fillStyle = K.brass; ctx.fillRect(x + 4, y - 22, 8, 40);
    // the needle bar pointing at the arena
    const thrust = warn ? Math.sin(T * 0.6) * 3 : b.hd.st === 'run' ? 6 : 0;
    ctx.fillStyle = '#c9ccd6'; ctx.beginPath(); ctx.moveTo(x - 24 - 12 - thrust, y - 1); ctx.lineTo(x - 22, y - 3); ctx.lineTo(x - 22, y + 3); ctx.closePath(); ctx.fill();
    // the spool eye: the weak point
    const glow = open2 ? 0.6 + 0.4 * Math.sin(T * 0.35) : 0;
    if (glow) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,120,110,${0.35 * glow})`; ctx.beginPath(); ctx.arc(BK.head.x, y, 22, 0, TAU); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#d9c491'; ctx.beginPath(); ctx.arc(BK.head.x + 4, y, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = open2 ? '#ff5a4a' : K.thread; ctx.beginPath(); ctx.arc(BK.head.x + 4, y, 7, 0, TAU); ctx.fill();
    ctx.strokeStyle = open2 ? '#ffd0c0' : 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1;
    for (let k = -5; k <= 5; k += 2.5) { ctx.beginPath(); ctx.moveTo(BK.head.x - 3, y + k); ctx.lineTo(BK.head.x + 11, y + k + 1); ctx.stroke(); }
    if (!open2) { ctx.fillStyle = K.iron; ctx.beginPath(); ctx.arc(BK.head.x + 4, y, 10, -Math.PI / 2, Math.PI / 2, true); ctx.fill(); }
  }
  // floor marks under everything: the lane shadows and creasing lines, the thread lines
  function drawFloorMarks(ctx, sim, b) {
    if (b.state !== 'fight') return;
    const BK = PU().BK, P = BK.slam, F = MX(), T = time();
    for (const s of b.slams) {
      if (s.t <= 0) continue;
      const band = PU().laneBand(s.lane), k = clamp(s.t / P.warn, 0, 1), down = s.t >= P.warn && s.t < P.warn + P.hold;
      const reach = lerp(F, CELL, ease(Math.min(1, k * 1.6)));
      ctx.fillStyle = `rgba(30,18,8,${down ? 0.5 : 0.1 + 0.32 * k})`; ctx.fillRect(reach, band.y0 + 3, F - reach, band.y1 - band.y0 - 6);
      if (s.t < P.warn) {
        // creasing lines along both lane edges, running out from the machine
        ctx.save(); ctx.setLineDash([10, 6]); ctx.lineDashOffset = T * 0.8;
        ctx.strokeStyle = `rgba(200,50,30,${0.45 + 0.5 * k})`; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(F, band.y0 + 2); ctx.lineTo(reach, band.y0 + 2); ctx.moveTo(F, band.y1 - 2); ctx.lineTo(reach, band.y1 - 2); ctx.stroke();
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,240,200,0.25)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(F, band.y0 + 4); ctx.lineTo(reach, band.y0 + 4); ctx.stroke();
      }
    }
    for (const q of b.needles) {
      if (q.st === 0) {
        const pulse = 0.5 + 0.5 * Math.sin(T * 0.5);
        let x = F - 6;
        while (x > CELL && !RY.Sim.solidPx(sim, x, q.y)) x -= 6;
        ctx.save(); ctx.strokeStyle = `rgba(200,40,50,${0.35 + 0.45 * pulse})`; ctx.lineWidth = 1.6; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -T;
        ctx.beginPath(); ctx.moveTo(F - 6, q.y); ctx.lineTo(x, q.y); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(200,40,50,0.35)'; for (let xx = F - 20; xx > x; xx -= 24) { ctx.beginPath(); ctx.moveTo(xx, q.y - 5); ctx.lineTo(xx - 6, q.y + 5); ctx.stroke(); }
        ctx.restore();
      }
    }
  }
  // the press plates: a long pressing board on folding arms over the lane, coming down
  function drawPlates(ctx, sim, b) {
    if (b.state !== 'fight' && b.state !== 'wake') return;
    const P = PU().BK.slam, F = MX();
    for (const s of b.slams) {
      if (s.t <= 0) continue;
      const band = PU().laneBand(s.lane), k = clamp(s.t / P.warn, 0, 1);
      let h, out;
      if (s.t < P.warn) { h = lerp(70, 26, ease(k)); out = ease(Math.min(1, k * 1.6)); }
      else if (s.t < P.warn + P.hold) { h = 0; out = 1; }
      else { const u = clamp((s.t - P.warn - P.hold) / P.lift, 0, 1); h = lerp(0, 60, ease(u)); out = 1 - ease(u); }
      const x0 = lerp(F, CELL + 4, out), y0 = band.y0 + 4 - h, hh = band.y1 - band.y0 - 8;
      if (F - x0 < 6) continue;
      ctx.save();
      ctx.globalAlpha = s.t >= P.warn && s.t < P.warn + P.hold ? 1 : 0.5 + 0.25 * k;
      // folding arms back to the face
      ctx.strokeStyle = K.iron; ctx.lineWidth = 4; ctx.beginPath();
      const segs = 6;
      for (let i = 0; i <= segs; i++) { const x = lerp(F, x0, i / segs), y = y0 + hh / 2 + (i % 2 ? -10 : 10) * (1 - out * 0.6); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
      ctx.stroke();
      ctx.fillStyle = '#4b3a22'; rr(ctx, x0, y0, F - x0 - 10, hh, 5); ctx.fill();
      ctx.fillStyle = '#6a5230'; rr(ctx, x0 + 3, y0 + 3, F - x0 - 16, hh - 8, 4); ctx.fill();
      ctx.fillStyle = 'rgba(255,236,190,0.12)'; ctx.fillRect(x0 + 4, y0 + 4, F - x0 - 18, 3);
      for (let x = x0 + 60; x < F - 20; x += 120) { ctx.fillStyle = K.iron; ctx.fillRect(x, y0, 8, hh); ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(x + 4, y0 + hh / 2, 3, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
  }
  function drawNeedles(ctx, sim, b) {
    if (b.state !== 'fight') return;
    const F = MX();
    for (const q of b.needles) {
      if (q.st === 0) continue;
      const a = q.st === 2 ? Math.max(0, 1 - q.t / 50) : 1;
      if (a <= 0) continue;
      ctx.save(); ctx.globalAlpha = a;
      ctx.strokeStyle = K.thread; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(F - 10, q.y); ctx.lineTo(q.x + 16, q.y); ctx.stroke();
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.moveTo(q.x + 2, q.y + 4); ctx.lineTo(q.x + 30, q.y + 2); ctx.lineTo(q.x + 30, q.y + 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#dfe2ea'; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x + 28, q.y - 2.5); ctx.lineTo(q.x + 30, q.y); ctx.lineTo(q.x + 28, q.y + 2.5); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6a6e7a'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.fillStyle = '#6a6e7a'; ctx.fillRect(q.x + 22, q.y - 0.6, 4, 1.2);
      ctx.restore();
    }
  }
  function drawPages(ctx, sim, b) {
    if (!b.pages || !b.pages.length) return;
    const T = time();
    for (const q of b.pages) {
      if (q.t < 0) continue;
      const fl = Math.sin(T * 0.4 + q.id * 1.3), hgt = 12 + 4 * Math.sin(T * 0.1 + q.id);
      ctx.fillStyle = 'rgba(20,14,8,0.28)'; ctx.beginPath(); ctx.ellipse(q.x + 3, q.y + hgt * 0.6, 10, 5, q.ang, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.ang + Math.PI / 2 + fl * 0.25); ctx.scale(1, 0.75 + 0.25 * fl);
      ctx.fillStyle = '#f6ecd0'; ctx.beginPath(); ctx.moveTo(-9, -12); ctx.lineTo(9, -12); ctx.lineTo(9, 12); ctx.lineTo(-9, 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#dfcfa6'; ctx.beginPath(); ctx.moveTo(9, -12); ctx.lineTo(9, -4); ctx.lineTo(3, -12); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = K.ink; ctx.lineWidth = 1; ctx.strokeRect(-9, -12, 18, 24);
      ctx.strokeStyle = 'rgba(58,42,20,0.45)'; for (let y = -7; y <= 8; y += 4) { ctx.beginPath(); ctx.moveTo(-6, y); ctx.lineTo(5, y); ctx.stroke(); }
      ctx.fillStyle = K.thread; ctx.fillRect(-9, -12, 2, 24);
      ctx.restore();
    }
  }
  function drawDying(ctx, sim, b) {
    if (b.state !== 'dying' && b.state !== 'dead') return;
    const k = b.state === 'dead' ? 1 : clamp(b.dieT / PU().BK.die, 0, 1), F = MX();
    if (k > 0.7) { ctx.fillStyle = `rgba(20,14,8,${(k - 0.7) * 0.8})`; ctx.fillRect(F, CELL, W - CELL - F, H - 2 * CELL); }
  }

  RY.PopupRender = { roomCache, LINK, K };
})();
