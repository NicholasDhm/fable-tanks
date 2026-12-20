(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2, TT = C.TILE;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render, K = () => RY.Inkwell;
  const hyp = Math.hypot;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = (k) => k * k * (3 - 2 * k);
  const time = () => R().fx.time || 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  // a small seeded random so the pre-rendered textures stay the same every load
  const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const canvas = (w, h) => { const c = typeof document !== 'undefined' && document.createElement ? document.createElement('canvas') : null; if (!c || typeof c.getContext !== 'function') return null; { c.width = w; c.height = h; } return c; };

  const INKC = ['#0a0e1c', '#141c34', '#273257', '#cfc7b0', '#efe8d4'];
  const DARK = 'rgba(4,6,14,1)', DARK_A = 0.8;
  const AMBER = '255,206,122', COLD = '190,240,255';

  // ---------- sprites (built once) ----------
  const SP = {};
  function sprite(name, size, draw) {
    if (SP[name]) return SP[name];
    const c = canvas(size, size);
    if (c) { const g = c.getContext('2d'); if (g) draw(g, size); }
    return (SP[name] = c);
  }
  // white disc fading out: the light cut out of the dark (destination-out)
  const lightSprite = () => sprite('light', 256, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.92)'); gr.addColorStop(0.78, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const tintSprite = (name, rgb) => sprite(name, 128, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, `rgba(${rgb},0.55)`); gr.addColorStop(0.45, `rgba(${rgb},0.22)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // a soft disc: the shape of the patch of bare floor painted over a hostile standing in the dark
  const coverSprite = () => sprite('cover', 96, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
    gr.addColorStop(0, DARK); gr.addColorStop(0.66, DARK); gr.addColorStop(1, 'rgba(4,6,14,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  // the room's bare floor (palette, sheen, puddles), to paint over hidden hostiles before the dark goes on
  function buildBase(sim) {
    const c = canvas(W, H), g = c && c.getContext('2d'), D = sim.palette;
    if (!g || !D) return null;
    g.fillStyle = D.floor; g.fillRect(0, 0, W, H);
    g.fillStyle = D.floor2;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if ((x + y) % 2) g.fillRect(x * CELL, y * CELL, CELL, CELL);
    g.strokeStyle = D.line; g.lineWidth = 1; g.beginPath();
    for (let x = 0; x <= W; x += 20) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += 20) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
    g.stroke();
    g.lineWidth = 2; g.beginPath();
    for (let x = 0; x <= W; x += CELL) { g.moveTo(x, 0); g.lineTo(x, H); }
    for (let y = 0; y <= H; y += CELL) { g.moveTo(0, y); g.lineTo(W, y); }
    g.stroke();
    if (V.floorC) g.drawImage(V.floorC, 0, 0);
    if (V.inkC) g.drawImage(V.inkC, 0, 0);
    return c;
  }
  function coverTank(ctx, sim, t, a) {
    const r = Math.ceil(t.r * 2), d = r * 2, tc = V.tmp || (V.tmp = canvas(96, 96)), g = tc && tc.getContext('2d');
    if (!g || !V.base || d > 96) return;
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, 96, 96);
    g.drawImage(V.base, t.x - r, t.y - r, d, d, 0, 0, d, d);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(coverSprite(), 0, 0, d, d);
    // keep the walls: only floor cells get painted
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (let cy = Math.floor((t.y - r) / CELL); cy <= Math.floor((t.y + r) / CELL); cy++) for (let cx = Math.floor((t.x - r) / CELL); cx <= Math.floor((t.x + r) / CELL); cx++) {
      const v = sim.grid[cy] && sim.grid[cy][cx];
      if (v === TT.WALL || v === TT.BREAK) g.fillRect(cx * CELL - (t.x - r), cy * CELL - 5 - (t.y - r), CELL, CELL + 12);
    }
    g.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = Math.min(1, a); ctx.drawImage(tc, 0, 0, d, d, t.x - r, t.y - r, d, d); ctx.globalAlpha = 1;
  }
  const vignette = () => sprite('vig', 512, (g, s) => {
    const r = s / 2, gr = g.createRadialGradient(r, r, s * 0.18, r, r, s * 0.72);
    gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,1)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const stamp = (ctx, img, x, y, r, a) => { if (!img || !(a > 0.004) || r < 1) return; ctx.globalAlpha = Math.min(1, a); ctx.drawImage(img, x - r, y - r, r * 2, r * 2); };

  // ---------- per-room textures: the floor sheen and stains, ink puddles, wall dressing (vellum fibres, brass ink taps) ----------
  const V = { roomKey: null, floorC: null, inkC: null, rimC: null, wallC: null, wallN: -1, mask: null, prints: [], seen: new Map(), last: 0, glints: [] };
  function roomKey(sim) { const ex = sim.exp; return ex.def.id + ':' + ex.ri; }
  function buildFloor(sim, st) {
    const c = canvas(W, H), g = c && c.getContext('2d');
    if (!g) return null;
    const rr = seeded(7 + sim.exp.ri * 31);
    // faint wet sheen in long diagonal bands, the night-shift floor of an ink works
    for (let i = 0; i < 5; i++) {
      const x = rr() * W, y = rr() * H, r = 160 + rr() * 220, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(110,140,220,0.07)'); gr.addColorStop(1, 'rgba(110,140,220,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.6, r * 0.55, -0.5, 0, TAU); g.fill();
    }
    // old dried stains and paper fibres
    for (let i = 0; i < 26; i++) {
      const x = CELL + rr() * (W - 2 * CELL), y = CELL + rr() * (H - 2 * CELL), r = 4 + rr() * 16;
      g.fillStyle = `rgba(3,5,12,${0.12 + rr() * 0.16})`; g.beginPath();
      for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, q = r * (0.7 + rr() * 0.5); if (k) g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8); else g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q * 0.8); }
      g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(200,210,240,0.035)'; g.lineWidth = 1;
    for (let i = 0; i < 160; i++) { const x = rr() * W, y = rr() * H, a = rr() * TAU, l = 3 + rr() * 9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    return c;
  }
  // puddles: one glossy shape per patch, grown from overlapping lobes over the ink cells
  function buildInk(sim, st) {
    const c = canvas(W, H), g = c && c.getContext('2d');
    if (!g || !st.ink.size) return null;
    const rr = seeded(91 + sim.exp.ri * 17), lobes = [];
    for (const k of st.ink) {
      const cx = k % COLS, cy = (k / COLS) | 0, x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
      lobes.push([x, y, 25 + rr() * 5, !st.ink.has(k - COLS) && !st.ink.has(k - 1)]);
      for (let i = 0; i < 2; i++) lobes.push([x + (rr() - 0.5) * 22, y + (rr() - 0.5) * 22, 12 + rr() * 9]);
    }
    // only lobes on the upper-left rim of a patch carry a sheen streak, so a big spill reads as one surface
    const edge = lobes.filter((l) => l[3]);
    const blob = (grow) => { g.beginPath(); for (const [x, y, r] of lobes) { g.moveTo(x + r + grow, y); g.arc(x, y, r + grow, 0, TAU); } };
    g.fillStyle = 'rgba(2,3,8,0.45)'; g.save(); g.translate(2, 3); blob(1); g.fill(); g.restore();
    g.fillStyle = '#04060d'; blob(0); g.fill();
    g.save(); blob(-3); g.clip();
    g.fillStyle = '#0a1024'; blob(-6); g.fill();
    // sheen streaks along the top-left of each lobe
    g.strokeStyle = 'rgba(150,180,255,0.22)'; g.lineWidth = 2; g.lineCap = 'round';
    for (const [x, y, r] of edge) { g.beginPath(); g.arc(x, y, r * 0.62, Math.PI * 1.08, Math.PI * 1.42); g.stroke(); }
    g.restore();
    // the rim and sheen again on their own layer, drawn over the dark so a puddle reads before you drive into it
    const rc = canvas(W, H), rg = rc && rc.getContext('2d');
    if (rg) {
      rg.strokeStyle = 'rgba(120,150,235,0.55)'; rg.lineWidth = 1.3; rg.beginPath(); for (const [x, y, r] of lobes) { rg.moveTo(x + r, y); rg.arc(x, y, r, 0, TAU); } rg.stroke();
      rg.globalCompositeOperation = 'destination-out'; rg.fillStyle = '#000'; rg.beginPath(); for (const [x, y, r] of lobes) { rg.moveTo(x + r - 1.2, y); rg.arc(x, y, r - 1.2, 0, TAU); } rg.fill();
      rg.globalCompositeOperation = 'source-over'; rg.strokeStyle = 'rgba(160,190,255,0.35)'; rg.lineWidth = 1.6; rg.lineCap = 'round';
      for (const [x, y, r] of edge) { rg.beginPath(); rg.arc(x, y, r * 0.62, Math.PI * 1.08, Math.PI * 1.42); rg.stroke(); }
    }
    V.rimC = rc;
    // splash droplets around the rim
    g.fillStyle = '#05070f';
    for (let i = 0; i < st.ink.size * 1.4; i++) { const l = lobes[(rr() * lobes.length) | 0], a = rr() * TAU, d = l[2] + 4 + rr() * 9; g.beginPath(); g.arc(l[0] + Math.cos(a) * d, l[1] + Math.sin(a) * d, 1 + rr() * 2.2, 0, TAU); g.fill(); }
    return c;
  }
  function wallCount(sim) { let n = 0; for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (sim.grid[y][x] === TT.WALL) n++; return n; }
  function buildWalls(sim, st) {
    const c = canvas(W, H + 8), g = c && c.getContext('2d');
    if (!g) return null;
    const rr = seeded(5 + sim.exp.ri * 13), gr = sim.grid;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (gr[y][x] !== TT.WALL) continue;
      const px = x * CELL, py = y * CELL;
      // vellum fibres and a blotting-paper bloom on the top face
      g.strokeStyle = 'rgba(120,110,90,0.18)'; g.lineWidth = 0.8;
      for (let i = 0; i < 4; i++) { const a = rr() * 0.6 - 0.3, x0 = px + 5 + rr() * 26, y0 = py - 2 + rr() * 26; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(a) * 9, y0 + Math.sin(a) * 9); g.stroke(); }
      if (rr() < 0.22) {
        const bx = px + 10 + rr() * 20, by = py + 4 + rr() * 18, br = 3 + rr() * 5, bg = g.createRadialGradient(bx, by, 0, bx, by, br * 1.8);
        bg.addColorStop(0, 'rgba(30,40,80,0.45)'); bg.addColorStop(0.6, 'rgba(40,52,100,0.18)'); bg.addColorStop(1, 'rgba(40,52,100,0)');
        g.fillStyle = bg; g.beginPath(); g.arc(bx, by, br * 1.8, 0, TAU); g.fill();
      }
    }
    // brass ink taps on interior walls that face an ink puddle below them
    for (let y = 1; y < ROWS - 2; y++) for (let x = 1; x < COLS - 1; x++) {
      if (gr[y][x] !== TT.WALL || gr[y + 1][x] !== TT.FLOOR) continue;
      let near = false;
      for (let j = 1; j <= 3 && !near; j++) for (let i = -2; i <= 2; i++) if (st.ink.has((y + j) * COLS + x + i)) near = true;
      if (!near) continue;
      const tx = x * CELL + CELL / 2, ty = y * CELL + CELL - 6;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(tx + 2, ty + 10, 7, 3, 0, 0, TAU); g.fill();
      g.fillStyle = '#7a5a22'; g.fillRect(tx - 3, ty - 4, 6, 10);
      g.fillStyle = '#c9a046'; g.fillRect(tx - 2, ty - 4, 3, 9);
      g.fillStyle = '#b48a34'; g.beginPath(); g.arc(tx, ty + 7, 3.4, 0, TAU); g.fill();
      g.strokeStyle = '#e8c46c'; g.lineWidth = 1.6; g.beginPath(); g.arc(tx, ty - 7, 4.6, 0, TAU); g.stroke();
      g.beginPath(); g.moveTo(tx - 4.6, ty - 7); g.lineTo(tx + 4.6, ty - 7); g.moveTo(tx, ty - 11.6); g.lineTo(tx, ty - 2.4); g.stroke();
    }
    return c;
  }
  function ensure(sim, st) {
    const k = roomKey(sim);
    if (V.roomKey !== k) { V.roomKey = k; V.rimC = null; V.floorC = buildFloor(sim, st); V.inkC = buildInk(sim, st); V.base = buildBase(sim); V.wallC = null; V.prints.length = 0; V.seen.clear(); V.glints.length = 0; }
    const n = wallCount(sim);
    if (!V.wallC || V.wallN !== n) { V.wallN = n; V.wallC = buildWalls(sim, st); }
  }

  // ---------- light: how much a point is lit, for the view ----------
  function lights(sim, st) {
    const I = K(), out = [];
    for (const p of sim.players) if (p.alive) out.push({ x: p.x, y: p.y, r: I.lantR(sim, st, p) * 1.3, a: 1, kind: 'lant' });
    for (const q of st.posts) if (q.lit > 0) {
      const left = q.lit / (q.max || 1), fl = left < 0.18 ? 0.55 + 0.45 * Math.abs(Math.sin(time() * 0.5 + q.i)) : 1;
      out.push({ x: q.x, y: q.y, r: I.INK.post.r * 1.25 * (0.92 + 0.08 * Math.sin(time() * 0.13 + q.i)), a: fl, kind: 'post' });
    }
    for (const f of st.flares) out.push({ x: f.x, y: f.y, r: f.r * 1.25, a: f.t / f.max, kind: 'flare' });
    for (const s of sim.shells) if (s.alive) out.push({ x: s.x, y: s.y, r: 34, a: 0.75, kind: 'shell' });
    const b = sim.exp.boss;
    if (b && b.mod === 'inkwell' && b.state !== 'dormant' && b.state !== 'dead' && b.lureB > 0.05) {
      const q = K().lurePos(b);
      out.push({ x: q.x, y: q.y, r: 40 + 70 * b.lureB, a: 0.35 + 0.6 * b.lureB, kind: 'lure' });
    }
    if (b && b.mod === 'inkwell') for (const o of b.blobs || []) { const k = o.t / o.dur; out.push({ x: o.x0 + (o.x1 - o.x0) * k, y: o.y0 + (o.y1 - o.y0) * k, r: 30, a: 0.5, kind: 'blob' }); }
    for (const g of sim.exp.gates.concat(sim.exp.carry)) {
      const gs = RY.Hazards.gateState(g, sim.exp.clock);
      if (gs.s === 'fire') for (const r of g.rects) out.push({ rect: r, a: 1 });
    }
    return out;
  }
  function levelAt(L, x, y) {
    let v = 0;
    for (const l of L) {
      if (l.rect) { if (x > l.rect.x0 - 30 && x < l.rect.x1 + 30 && y > l.rect.y0 - 30 && y < l.rect.y1 + 30) v = 1; continue; }
      const d = hyp(l.x - x, l.y - y) / l.r;
      if (d < 1) v = Math.max(v, l.a * (d < 0.5 ? 1 : 1 - (d - 0.5) * 2));
    }
    return v;
  }

  // ---------- view update: ink prints, tread glints ----------
  function update(sim, st) {
    const T = time();
    ensure(sim, st);
    if (T === V.last) return;
    V.last = T;
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      const m = st.marks[t.id] > 0, s = V.seen.get(t) || { x: t.x, y: t.y, d: 0, tr: t.tread };
      const moved = hyp(t.x - s.x, t.y - s.y);
      s.d += moved;
      if (m && s.d > 11) {
        s.d = 0;
        V.prints.push({ x: t.x, y: t.y, a: t.hull || 0, r: t.r, life: 240, team: t.team });
        if (V.prints.length > 260) V.prints.shift();
      }
      s.mv = moved > 0.2; s.x = t.x; s.y = t.y;
      V.seen.set(t, s);
    }
    for (const p of V.prints) p.life--;
    if (V.prints.length && V.prints[0].life <= 0) V.prints = V.prints.filter((p) => p.life > 0);
    // drips from the brass taps and small sheen glints on the puddles
    if (st.ink.size && T % 9 === 0) {
      const ks = [...st.ink], k = ks[(Math.random() * ks.length) | 0];
      V.glints.push({ x: ((k % COLS) + 0.2 + Math.random() * 0.6) * CELL, y: (((k / COLS) | 0) + 0.2 + Math.random() * 0.6) * CELL, life: 40 });
    }
    for (const g of V.glints) g.life--;
    if (V.glints.length) V.glints = V.glints.filter((g) => g.life > 0);
  }

  // ---------- floor: sheen, puddles, flood lanes ----------
  function drawFloor(ctx, sim, st) {
    ensure(sim, st);
    if (V.floorC) ctx.drawImage(V.floorC, 0, 0);
    if (V.inkC) ctx.drawImage(V.inkC, 0, 0);
    for (const g of V.glints) {
      const a = Math.sin(g.life / 40 * Math.PI);
      ctx.strokeStyle = `rgba(170,200,255,${0.35 * a})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.ellipse(g.x, g.y, 5 + (1 - g.life / 40) * 6, 2 + (1 - g.life / 40) * 2, 0, 0, TAU); ctx.stroke();
    }
    drawFlood(ctx, sim, st, false);
  }
  function drawFlood(ctx, sim, st, over) {
    const F = st.flood;
    if (!F || !F.cells) return;
    const T = time(), P = K().BOSS.p3;
    if (F.s === 'warn') {
      const k = F.t / P.warn, pulse = 0.5 + 0.5 * Math.sin(T * 0.3);
      ctx.fillStyle = `rgba(40,60,130,${(over ? 0.05 : 0.12) + 0.12 * k * pulse})`;
      for (const c of F.cells) ctx.fillRect((c % COLS) * CELL + 2, ((c / COLS) | 0) * CELL + 2, CELL - 4, CELL - 4);
      // rising droplets mark the lanes
      ctx.fillStyle = `rgba(150,180,255,${(over ? 0.35 : 0.5) * (0.4 + 0.6 * k)})`;
      for (const c of F.cells) { const ph = (c * 37 + T) % 40; if (ph < 6) { ctx.beginPath(); ctx.arc((c % COLS + 0.5) * CELL + Math.sin(c) * 10, (((c / COLS) | 0) + 0.5) * CELL + Math.cos(c * 3) * 10, 1.6 + ph * 0.3, 0, TAU); ctx.fill(); } }
      return;
    }
    const k = F.s === 'wet' ? Math.min(1, F.t / 14) : 1 - F.t / P.ebb;
    if (k <= 0) return;
    if (over) {
      ctx.strokeStyle = `rgba(120,150,240,${0.25 * k})`; ctx.lineWidth = 1;
      for (const c of F.cells) { const x = (c % COLS) * CELL, y = ((c / COLS) | 0) * CELL; if ((c + (T >> 3)) % 5 === 0) { ctx.beginPath(); ctx.moveTo(x + 6, y + 20); ctx.lineTo(x + 30, y + 20); ctx.stroke(); } }
      return;
    }
    ctx.fillStyle = `rgba(3,5,12,${0.88 * k})`;
    for (const c of F.cells) ctx.fillRect((c % COLS) * CELL - 1, ((c / COLS) | 0) * CELL - 1, CELL + 2, CELL + 2);
    ctx.strokeStyle = `rgba(140,170,255,${0.22 * k})`; ctx.lineWidth = 1.5;
    for (const c of F.cells) {
      const x = (c % COLS) * CELL, y = ((c / COLS) | 0) * CELL, o = Math.sin(T * 0.05 + c) * 6;
      ctx.beginPath(); ctx.moveTo(x + 8 + o, y + 14); ctx.lineTo(x + 22 + o, y + 12); ctx.stroke();
    }
  }

  // ---------- walls: dressing and the lantern posts ----------
  function postSprite(lit) {
    return sprite(lit ? 'postOn' : 'postOff', 64, (g) => {
      const x = 32, y = 36;
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(x + 3, y + 5, 13, 9, 0, 0, TAU); g.fill();
      g.fillStyle = '#6b4c1a'; g.beginPath(); g.arc(x, y, 12, 0, TAU); g.fill();
      g.fillStyle = '#b8892f'; g.beginPath(); g.arc(x, y - 1, 10.5, 0, TAU); g.fill();
      g.strokeStyle = '#e6c26a'; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y - 1, 10.5, Math.PI * 1.1, Math.PI * 1.75); g.stroke();
      // the lantern housing: a paper cage on a brass cap, raised above the base
      const hy = y - 9;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - 7, hy - 6, 16, 16);
      g.fillStyle = lit ? '#ffe7a8' : '#1c2440'; g.fillRect(x - 8, hy - 8, 16, 16);
      if (lit) { const gr = g.createRadialGradient(x, hy, 0, x, hy, 11); gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(1, 'rgba(255,180,80,0.2)'); g.fillStyle = gr; g.fillRect(x - 8, hy - 8, 16, 16); }
      g.strokeStyle = '#8a6624'; g.lineWidth = 2; g.strokeRect(x - 8, hy - 8, 16, 16);
      g.strokeStyle = lit ? 'rgba(160,110,40,0.8)' : 'rgba(120,100,60,0.8)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, hy - 8); g.lineTo(x, hy + 8); g.moveTo(x - 8, hy); g.lineTo(x + 8, hy); g.stroke();
      g.fillStyle = '#d8b25a'; g.fillRect(x - 10, hy - 11, 20, 4);
      g.fillStyle = '#8a6624'; g.fillRect(x - 3, hy - 14, 6, 3);
      if (!lit) { g.fillStyle = 'rgba(255,220,150,0.55)'; g.beginPath(); g.arc(x, hy + 3, 1.6, 0, TAU); g.fill(); }
    });
  }
  function drawWalls(ctx, sim, st) {
    if (V.wallC) ctx.drawImage(V.wallC, 0, 0);
    for (const q of st.posts) {
      const on = q.lit > 0, img = postSprite(on);
      if (img) ctx.drawImage(img, q.x - 32, q.y - 36);
      if (on) {
        // the burning-down ring: what is left of the light
        const k = q.lit / (q.max || 1);
        ctx.strokeStyle = 'rgba(40,24,6,0.55)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(q.x, q.y, 16, 0, TAU); ctx.stroke();
        ctx.strokeStyle = k < 0.18 ? `rgba(255,140,70,${0.6 + 0.4 * Math.sin(time() * 0.5)})` : 'rgba(255,210,120,0.95)'; ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(q.x, q.y, 16, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      }
    }
  }

  // ---------- the dark ----------
  function maskCanvas() {
    if (!V.mask) V.mask = canvas(W, H);
    return V.mask;
  }
  function drawMask(ctx, sim, st) {
    if (!st.dark) { drawOverlays(ctx, sim, st, null, 0); return; }
    const k = clamp01(1 - (st.dawn || 0)), L = lights(sim, st), T = time();
    if (k > 0.01) {
      // hostiles standing in the dark are covered (only their muzzle flashes, tread glints and ink trails give them away)
      for (const t of sim.tanks) {
        if (!t.alive || t.team !== 'e' || t.bossBody) continue;
        const v = Math.max(levelAt(L, t.x, t.y), st.marks[t.id] > 0 ? 0.45 : 0);
        if (v < 1) coverTank(ctx, sim, t, (1 - v) * k);
      }
      ctx.globalAlpha = 1;
      const mc = maskCanvas(), g = mc && mc.getContext('2d');
      if (g) {
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        g.clearRect(0, 0, W, H);
        g.fillStyle = `rgba(4,6,14,${DARK_A * k})`; g.fillRect(0, 0, W, H);
        const vig = vignette();
        if (vig) { g.globalAlpha = 0.35 * k; g.drawImage(vig, -80, -80, W + 160, H + 160); g.globalAlpha = 1; }
        g.globalCompositeOperation = 'destination-out';
        const ls = lightSprite();
        for (const l of L) {
          if (l.rect) { g.globalAlpha = 0.85; g.fillStyle = '#fff'; g.fillRect(l.rect.x0 - 18, l.rect.y0 - 18, l.rect.x1 - l.rect.x0 + 36, l.rect.y1 - l.rect.y0 + 36); continue; }
          stamp(g, ls, l.x, l.y, l.r, l.a);
        }
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        ctx.drawImage(mc, 0, 0);
      }
      // warm lantern light and the cold lure light tint the lit ground
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const am = tintSprite('amber', AMBER), co = tintSprite('cold', COLD);
      for (const l of L) {
        if (l.rect) continue;
        if (l.kind === 'post') stamp(ctx, am, l.x, l.y, l.r * 0.8, 0.32 * l.a);
        else if (l.kind === 'lant') stamp(ctx, am, l.x, l.y, l.r * 0.7, 0.16);
        else if (l.kind === 'flare') stamp(ctx, am, l.x, l.y, l.r * 0.6, 0.5 * l.a);
        else if (l.kind === 'lure') stamp(ctx, co, l.x, l.y, l.r * 0.9, 0.45 * l.a);
      }
      ctx.restore(); ctx.globalAlpha = 1;
    }
    drawOverlays(ctx, sim, st, L, k, T);
  }

  // what reads through the dark: posts to aim at, tread glints, ink trails, mines and mortar markers, the boss's telegraphs
  function drawOverlays(ctx, sim, st, L, k, T) {
    T = T || time();
    ctx.save();
    if (k > 0.01) {
      if (V.rimC) { ctx.globalAlpha = 0.6 * k; ctx.drawImage(V.rimC, 0, 0); ctx.globalAlpha = 1; }
      for (const q of st.posts) if (q.lit <= 0) {
        const a = (0.35 + 0.2 * Math.sin(T * 0.06 + q.i)) * k;
        ctx.strokeStyle = `rgba(230,194,106,${a})`; ctx.lineWidth = 1.4; ctx.strokeRect(q.x - 8, q.y - 17, 16, 16);
        ctx.fillStyle = `rgba(255,220,150,${a * 1.4})`; ctx.beginPath(); ctx.arc(q.x, q.y - 6, 1.8, 0, TAU); ctx.fill();
      }
      for (const m of sim.mines) if (m.alive) {
        const on = (m.age % 30) < 10;
        ctx.fillStyle = on ? `rgba(255,80,60,${0.8 * k})` : `rgba(120,40,40,${0.5 * k})`; ctx.beginPath(); ctx.arc(m.x, m.y, 3.2, 0, TAU); ctx.fill();
        if (on) { ctx.strokeStyle = `rgba(255,80,60,${0.3 * k})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(m.x, m.y, 11, 0, TAU); ctx.stroke(); }
      }
      for (const m of sim.mortars) {
        ctx.strokeStyle = `rgba(217,150,255,${0.55 * k})`; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.arc(m.tx, m.ty, C.MORTAR_BLAST, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      }
      // tread glints: a moving hostile in the dark shows two pale specks at its treads
      for (const t of sim.tanks) {
        if (!t.alive || t.team !== 'e' || t.bossBody) continue;
        const s = V.seen.get(t), v = L ? levelAt(L, t.x, t.y) : 1;
        if (!s || !s.mv || v > 0.6) continue;
        const flick = ((t.tread | 0) % 6) < 3 ? 1 : 0.45, ca = Math.cos(t.hull || 0), sa = Math.sin(t.hull || 0);
        ctx.fillStyle = `rgba(200,220,255,${0.32 * flick * k})`;
        for (const sd of [-1, 1]) { const ox = -ca * t.r * 0.8 - sa * sd * t.r * 0.8, oy = -sa * t.r * 0.8 + ca * sd * t.r * 0.8; ctx.fillRect(t.x + ox - 1.2, t.y + oy - 1.2, 2.4, 2.4); }
        if (st.marks[t.id] > 0) { ctx.strokeStyle = `rgba(150,180,255,${0.35 * k})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(t.x, t.y, t.r + 5, 0, TAU); ctx.stroke(); }
      }
    }
    // ink tread trails, visible even in the dark
    for (const p of V.prints) {
      const a = clamp01(p.life / 240) * (p.team === 'e' ? 0.85 : 0.6);
      const ca = Math.cos(p.a), sa = Math.sin(p.a);
      for (const sd of [-1, 1]) {
        const ox = -sa * sd * p.r * 0.8, oy = ca * sd * p.r * 0.8;
        ctx.fillStyle = `rgba(4,6,14,${a * 0.8})`; ctx.save(); ctx.translate(p.x + ox, p.y + oy); ctx.rotate(p.a); ctx.fillRect(-4, -2.5, 8, 5);
        ctx.strokeStyle = `rgba(130,160,255,${a * 0.5})`; ctx.lineWidth = 0.8; ctx.strokeRect(-4, -2.5, 8, 5); ctx.restore();
      }
    }
    drawFlood(ctx, sim, st, true);
    const b = sim.exp.boss;
    if (b && b.mod === 'inkwell') bossOverlay(ctx, sim, b, st, k, T);
    ctx.restore();
  }

  // ---------- HUD: a lantern icon per post, lit or not ----------
  function drawHud(ctx, sim, st) {
    const n = st.posts.length;
    if (!n) return;
    // the Director's Cut badge takes 276-394 of the HUD strip, so the icons move left of it
    const U = RY.Expedition && RY.Expedition.UI, dc = !!(U && U.ui && U.ui.form === 'director' && U.sim === sim);
    const x0 = dc ? 140 : 236, y = 24, gap = Math.min(18, (dc ? 124 : 150) / n);
    for (let i = 0; i < n; i++) {
      const q = st.posts[i], x = x0 + i * gap, on = q.lit > 0;
      ctx.fillStyle = on ? '#ffe7a8' : '#1c2440'; ctx.fillRect(x - 4, y - 6, 8, 10);
      ctx.strokeStyle = on ? '#e6c26a' : 'rgba(230,194,106,0.45)'; ctx.lineWidth = 1.2; ctx.strokeRect(x - 4, y - 6, 8, 10);
      ctx.fillStyle = on ? '#d8b25a' : 'rgba(216,178,90,0.4)'; ctx.fillRect(x - 5, y - 8, 10, 2);
      if (on) { ctx.strokeStyle = 'rgba(255,210,120,0.9)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(x, y - 1, 8, -Math.PI / 2, -Math.PI / 2 + TAU * q.lit / (q.max || 1)); ctx.stroke(); }
    }
  }

  // ---------- events ----------
  function consume(e, sim) {
    const F = FX();
    switch (e.type) {
      case 'expInkwellLight': F.bloom(e.x, e.y - 8, 90, 18); F.shock(e.x, e.y, 60, AMBER, 16); F.embers(e.x, e.y - 8, 6, 2.2); break;
      case 'expInkwellOut': F.smokes(e.x, e.y - 10, 2, 6, 3); break;
      case 'expInkwellSnuff': F.smokes(e.x, e.y - 10, 4, 8, 6); F.dots(e.x, e.y, 10, '#0a0e1c', 3, 18); break;
      case 'expInkwellSplash': F.dots(e.x, e.y, 6, '#273257', 2.4, 14); break;
      case 'expInkwellAim': break;
      case 'expInkwellLunge': F.shake(4); break;
      case 'expInkwellSlam': F.shake(9); F.chunks(e.x, e.y, 6, 4, INKC); F.smokes(e.x, e.y, 4, 10, 16); break;
      case 'expInkwellSettle': F.dots(e.x, e.y, 10, '#273257', 3, 18); break;
      case 'expInkwellLash': F.shake(3); F.dots(e.x1, e.y1, 8, '#9fb4ff', 3, 14); break;
      case 'expInkwellCaught': F.shock(e.x, e.y, 70, COLD, 18); F.dots(e.x, e.y, 12, '#e8f6ff', 3.4, 16); break;
      case 'expInkwellShriek': F.shake(14); F.shock(e.x, e.y, 320, '150,170,255', 40); F.shock(e.x, e.y, 200, '230,240,255', 30, 6); for (let i = 0; i < 3; i++) F.chunks(e.x, e.y, 6, 6, INKC, i * 6); break;
      case 'expInkwellRise': F.shake(10); F.smokes(e.x, e.y, 10, 12, 40); F.shock(e.x, e.y, 240, '120,150,240', 34); break;
      case 'expInkwellSpit': F.dots(e.x, e.y, 8, '#273257', 3, 14); break;
      case 'expInkwellBlot': F.shock(e.x, e.y, 60, '60,80,160', 16); F.dots(e.x, e.y, 18, '#0a0e1c', 4, 22); F.chunks(e.x, e.y, 5, 3, INKC); F.scorch(e.x, e.y, 30); F.shake(4); break;
      case 'expInkwellFlood': F.shake(5); break;
      case 'expInkwellDown': F.shake(16); F.flash(e.x, e.y, 120); F.shock(e.x, e.y, 260, '255,236,190', 40); for (let i = 0; i < 4; i++) F.chunks(e.x, e.y, 8, 6, INKC.concat(['#efe8d4', '#cfc7b0']), i * 10); break;
      case 'expInkwellGone': F.bloom(e.x, e.y, 200, 40); F.shock(e.x, e.y, 340, AMBER, 50); for (let i = 0; i < 5; i++) F.embers(e.x + rnd(-40, 40), e.y + rnd(-30, 30), 6, 3, i * 5); F.scorch(e.x, e.y, 60); break;
      case 'expBossBreak': F.chunks(e.x, e.y, 14, 6, INKC.concat(['#efe8d4'])); F.dots(e.x, e.y, 20, '#bff4ff', 4, 20); break;
      case 'expBossPhase': F.shock(e.x, e.y, 120, COLD, 24); break;
      default: break;
    }
  }

  // ---------- The Gloam ----------
  // the static paper layers of its body, pre-rendered once facing +x (the jaw at the right)
  const bodySprite = () => sprite('gloam', 200, (g, s) => {
    const cx = s / 2 - 10, cy = s / 2;
    g.translate(cx, cy);
    // deckled paper plates, back to front: pale vellum edges under deep ink
    const plate = (x, y, rx, ry, fill, edge) => {
      g.beginPath();
      for (let i = 0; i <= 28; i++) { const a = i / 28 * TAU, j = 1 + 0.05 * Math.sin(i * 7.3) + 0.03 * Math.sin(i * 13.1); const px = x + Math.cos(a) * rx * j, py = y + Math.sin(a) * ry * j; if (i) g.lineTo(px, py); else g.moveTo(px, py); }
      g.closePath(); g.fillStyle = fill; g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 1.4; g.stroke(); }
    };
    plate(-8, 0, 58, 38, '#cfc7b0');
    plate(-6, 0, 55, 35, '#0b0f1d', 'rgba(239,232,212,0.55)');
    plate(-18, 0, 38, 25, '#141c34', 'rgba(239,232,212,0.25)');
    plate(10, 0, 30, 27, '#10172b', 'rgba(239,232,212,0.3)');
    // folded ridge down the back with pale stitches
    g.strokeStyle = 'rgba(239,232,212,0.45)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-52, 0); g.quadraticCurveTo(-10, -4, 26, 0); g.stroke();
    g.strokeStyle = 'rgba(239,232,212,0.6)'; g.lineWidth = 1;
    for (let x = -44; x < 22; x += 8) { g.beginPath(); g.moveTo(x, -3); g.lineTo(x + 3, 3); g.stroke(); }
    // ink spots
    g.fillStyle = 'rgba(39,50,87,0.9)';
    for (const [x, y, r] of [[-30, -16, 4], [-20, 15, 3], [-40, 8, 2.5], [0, -20, 3], [4, 18, 2.6], [-8, -10, 2]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  });

  function drawBoss(ctx, sim, b) {
    if (b.state === 'dormant' || b.state === 'dead') { drawWell(ctx, b, 0); return; }
    const T = time(), wk = b.state === 'wake' ? ease(clamp01(b.wakeT / K().BOSS.wakeT)) : 1;
    const dk = b.state === 'dying' ? clamp01(b.dieT / 200) : 0;
    drawWell(ctx, b, wk);
    ctx.save();
    ctx.globalAlpha = (0.25 + 0.75 * wk) * (1 - dk * 0.85);
    ctx.translate(b.x, b.y);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.ellipse(6, 10, 62 * wk, 40 * wk, b.ang, 0, TAU); ctx.fill();
    ctx.rotate(b.ang);
    const sc = 0.55 + 0.45 * wk;
    ctx.scale(sc, sc);
    const sw = Math.sin(b.t * 0.08) * 0.12, lunge = b.mode === 'lunge' ? 1 : 0;
    // ink tendrils trailing behind, undulating
    ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const off = (i - 2.5) * 9, len = 70 + (i % 3) * 14 - lunge * 12;
      ctx.strokeStyle = i % 2 ? 'rgba(20,28,52,0.95)' : 'rgba(10,14,28,0.95)'; ctx.lineWidth = 5 - (i % 3);
      ctx.beginPath(); ctx.moveTo(-40, off * 0.6);
      for (let s = 1; s <= 6; s++) { const u = s / 6; ctx.lineTo(-40 - len * u, off * (0.6 + u * 0.9) + Math.sin(T * 0.09 + i * 1.7 + u * 4) * 8 * u); }
      ctx.stroke();
    }
    // torn paper fins, fluttering
    for (const sd of [-1, 1]) {
      const fl = Math.sin(T * 0.12 + sd) * 0.2 + sw * sd;
      ctx.save(); ctx.translate(-6, sd * 30); ctx.rotate(sd * (0.5 + fl));
      ctx.fillStyle = '#cfc7b0'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-30, sd * 6); ctx.lineTo(-24, sd * 16); ctx.lineTo(-14, sd * 10); ctx.lineTo(-8, sd * 18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#273257'; ctx.beginPath(); ctx.moveTo(-2, sd * 2); ctx.lineTo(-26, sd * 7); ctx.lineTo(-20, sd * 13); ctx.lineTo(-10, sd * 9); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // the body sprite
    const img = bodySprite();
    if (img) ctx.drawImage(img, -90, -100);
    // the jaw: two paper mandibles, open on a lunge, an attack, the maw window and the shriek
    const open = b.mode === 'lunge' ? 1 : b.mode === 'shriek' ? 0.9 : b.maw > 0 ? 0.85 : b.tend ? 0.5 : b.mode === 'aim' ? 0.35 : 0.12;
    const ja = 0.12 + open * 0.42;
    if (open > 0.3) {
      // the throat behind the teeth; it glows when the maw is the weak point
      const mg = b.maw > 0 ? 0.5 + 0.5 * Math.sin(T * 0.3) : 0;
      ctx.fillStyle = b.maw > 0 ? `rgba(${180 + 60 * mg},70,${110 + 40 * mg},1)` : '#3a0f22';
      ctx.beginPath(); ctx.ellipse(36, 0, 14 * open + 4, 18 * open + 2, 0, 0, TAU); ctx.fill();
      if (b.maw > 0) { ctx.fillStyle = `rgba(255,220,240,${0.5 + 0.4 * mg})`; ctx.beginPath(); ctx.arc(38, 0, 5, 0, TAU); ctx.fill(); }
    }
    for (const sd of [-1, 1]) {
      ctx.save(); ctx.translate(24, sd * 6); ctx.rotate(sd * ja);
      ctx.fillStyle = '#0b0f1d'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(22, sd * 4, 34, sd * 2); ctx.lineTo(30, sd * 14); ctx.quadraticCurveTo(14, sd * 20, 0, sd * 22); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(239,232,212,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
      // paper teeth
      ctx.fillStyle = '#efe8d4';
      for (let i = 0; i < 5; i++) { const x = 6 + i * 5.6; ctx.beginPath(); ctx.moveTo(x, sd * (1.5 + i * 0.2)); ctx.lineTo(x + 2.4, -sd * (4 + (i % 2) * 2)); ctx.lineTo(x + 4.6, sd * (1.5 + i * 0.2)); ctx.closePath(); ctx.fill(); }
      ctx.restore();
    }
    // the eye on top of the head: a paper lid, open on lit ground in the second barrier
    const eyeOpen = b.phase === 2 && b.eye ? 1 : b.state === 'dying' ? 0.6 : b.mode === 'caught' ? 0.6 : 0.18;
    ctx.save(); ctx.translate(14, 0);
    ctx.fillStyle = '#cfc7b0'; ctx.beginPath(); ctx.ellipse(0, 0, 10, 8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = b.phase === 2 && b.eye ? '#e9ff9a' : '#b8c28a'; ctx.beginPath(); ctx.ellipse(0, 0, 8, 6.5 * eyeOpen, 0, 0, TAU); ctx.fill();
    if (eyeOpen > 0.3) { ctx.fillStyle = '#05070f'; ctx.beginPath(); ctx.ellipse(1, 0, 2, 5 * eyeOpen, 0, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = '#0b0f1d'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(0, 0, 9, 7, 0, 0, TAU); ctx.stroke();
    ctx.restore();
    if (b.hitT > 0) { ctx.globalAlpha = b.hitT / 14 * 0.7; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-6, 0, 50, 32, 0, 0, TAU); ctx.fill(); }
    ctx.restore();
    if (b.stun > 0 && b.state === 'fight') for (let i = 0; i < 3; i++) { const a = T * 0.1 + i * TAU / 3; ctx.fillStyle = 'rgba(220,235,255,0.8)'; ctx.beginPath(); ctx.arc(b.x + Math.cos(a) * 26, b.y - 30 + Math.sin(a) * 8, 2.4, 0, TAU); ctx.fill(); }
  }
  // the ink well it rises from at the far side of the boss room
  function drawWell(ctx, b, wk) {
    const x = K().BOSS.lurk.x, y = K().BOSS.lurk.y, T = time();
    ctx.fillStyle = 'rgba(2,3,8,0.85)'; ctx.beginPath(); ctx.ellipse(x, y, 70, 46, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(120,150,230,0.25)'; ctx.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) { const k = ((T * 0.01 + i * 0.5) % 1); ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.ellipse(x, y, 30 + 40 * k, 20 + 26 * k, 0, 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(200,170,90,0.45)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, y, 72, 48, 0, Math.PI * 0.95, Math.PI * 1.6); ctx.stroke();
  }
  function drawBossAbove(ctx, sim, b) {
    // blobs in flight: an arc and a shadow
    for (const o of b.blobs || []) {
      const k = o.t / o.dur, x = o.x0 + (o.x1 - o.x0) * k, y = o.y0 + (o.y1 - o.y0) * k, h = Math.sin(k * Math.PI) * 90;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(x, y, 9, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#0a0e1c'; ctx.beginPath(); ctx.arc(x, y - h, 9, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(150,180,255,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
  }
  // drawn after the dark: the lure and its stalk, the eyes in the dark, every telegraph
  function bossOverlay(ctx, sim, b, st, k, T) {
    if (b.state === 'dormant' || b.state === 'dead') return;
    const I = K(), BO = I.BOSS;
    const wk = b.state === 'wake' ? ease(clamp01(b.wakeT / BO.wakeT)) : 1, dk = b.state === 'dying' ? clamp01(b.dieT / 200) : 0;
    // phase 1 lunge telegraph: a dotted line that turns solid when it locks
    if (b.state === 'fight' && b.mode === 'aim' && !(b.trans > 0)) {
      const P = BO.p1, lock = b.mt > P.aim - P.lock, a = clamp01(b.mt / 20);
      ctx.strokeStyle = lock ? `rgba(${COLD},${0.75 * a})` : `rgba(${COLD},${0.4 * a})`; ctx.lineWidth = lock ? 3 : 2; ctx.setLineDash(lock ? [14, 6] : [4, 8]);
      ctx.lineDashOffset = -T * 1.5; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.lx, b.ly); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = `rgba(${COLD},${0.6 * a})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(b.lx, b.ly, BO.body + (lock ? 4 : 10 + 6 * Math.sin(T * 0.3)), 0, TAU); ctx.stroke();
    }
    // tendrils: a pale line that tightens, then the lash
    const Tn = b.tend;
    if (Tn) {
      const lock = Tn.t > Tn.aim - Tn.lock, hit = Tn.t > Tn.aim, a = clamp01(Tn.t / 12);
      if (!hit) {
        ctx.strokeStyle = Tn.fast ? `rgba(255,150,170,${(lock ? 0.8 : 0.45) * a})` : `rgba(200,215,255,${(lock ? 0.75 : 0.4) * a})`;
        ctx.lineWidth = lock ? 2.5 : 1.5; ctx.setLineDash(lock ? [10, 5] : [3, 7]); ctx.lineDashOffset = -T;
        ctx.beginPath(); ctx.moveTo(Tn.x0, Tn.y0); ctx.lineTo(Tn.x1, Tn.y1); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = `rgba(200,215,255,${0.5 * a})`; ctx.beginPath(); ctx.arc(Tn.x1, Tn.y1, 4 + (lock ? 0 : 2 * Math.sin(T * 0.4)), 0, TAU); ctx.fill();
      } else {
        const u = (Tn.t - Tn.aim) / BO.p2.hit, dx = Tn.x1 - Tn.x0, dy = Tn.y1 - Tn.y0, n = 12;
        ctx.lineCap = 'round';
        for (const [w, c] of [[BO.p2.tr * 2, 'rgba(8,10,22,0.95)'], [BO.p2.tr, 'rgba(39,50,87,1)'], [3, 'rgba(200,215,255,0.9)']]) {
          ctx.strokeStyle = c; ctx.lineWidth = w * (1 - u * 0.4); ctx.beginPath();
          for (let i = 0; i <= n; i++) { const v = i / n, wob = Math.sin(v * 9 + T * 0.6) * 5 * (1 - v) * (1 - u); const x = Tn.x0 + dx * v - dy / (hyp(dx, dy) || 1) * wob, y = Tn.y0 + dy * v + dx / (hyp(dx, dy) || 1) * wob; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
          ctx.stroke();
        }
      }
    }
    // blob landing markers
    for (const o of b.blobs || []) {
      const u = o.t / o.dur;
      ctx.strokeStyle = `rgba(150,180,255,${0.5 + 0.4 * u})`; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(o.x1, o.y1, BO.p3.blot, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(20,30,70,${0.25 + 0.35 * u})`; ctx.beginPath(); ctx.arc(o.x1, o.y1, BO.p3.blot * u, 0, TAU); ctx.fill();
      const x = o.x0 + (o.x1 - o.x0) * u, y = o.y0 + (o.y1 - o.y0) * u - Math.sin(u * Math.PI) * 90;
      ctx.fillStyle = 'rgba(150,180,255,0.5)'; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
    }
    // the eyes shine in the dark
    if (k > 0.05 && b.state !== 'dying') {
      const e = I.headPos(b, 14), sh = b.phase === 2 && !b.eye ? 0.55 : 0.25;
      ctx.fillStyle = `rgba(233,255,154,${sh * k * wk})`; ctx.beginPath(); ctx.arc(e.x, e.y, 2.6, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(233,255,154,${sh * 0.4 * k * wk})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(e.x, e.y, 7, 0, TAU); ctx.stroke();
    }
    // the lure: a stalk from the head, a bulb of cold light; it brightens and swings before a lunge, and hangs low and open after one
    if (b.lureB > 0.02 || b.phase === 1) {
      const h = I.headPos(b, 22), q = I.lurePos(b), a = (1 - dk) * wk;
      const mx = (h.x + q.x) / 2 - Math.sin(b.ang) * 14, my = (h.y + q.y) / 2 - 18;
      ctx.strokeStyle = `rgba(207,199,176,${0.8 * a})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(h.x, h.y); ctx.quadraticCurveTo(mx, my, q.x, q.y); ctx.stroke();
      const open = b.phase === 1 && b.mode === 'recover' && b.state === 'fight' && !(b.trans > 0), br = 0.3 + 0.7 * b.lureB;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      stamp(ctx, tintSprite('cold', COLD), q.x, q.y, 18 + 26 * br, 0.8 * a);
      ctx.restore(); ctx.globalAlpha = 1;
      ctx.fillStyle = open ? `rgba(255,255,255,${a})` : `rgba(${COLD},${(0.5 + 0.5 * br) * a})`; ctx.beginPath(); ctx.arc(q.x, q.y, open ? BO.lure * 0.75 : 6.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(20,30,60,${a})`; ctx.lineWidth = 1.4; ctx.stroke();
      if (open) {
        const left = 1 - b.mt / (BO.p1.recover + (b.slam ? BO.p1.slam : 0));
        ctx.strokeStyle = `rgba(${COLD},0.9)`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(q.x, q.y, BO.lure + 5, -Math.PI / 2, -Math.PI / 2 + TAU * clamp01(left)); ctx.stroke();
      }
    }
    // weak point rings for the eye and the maw (they read through the dark)
    if (b.state === 'fight' && !(b.trans > 0)) {
      if (b.phase === 2 && b.eye) { const e = I.headPos(b, 14); ctx.strokeStyle = `rgba(233,255,154,${0.6 + 0.3 * Math.sin(T * 0.3)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(e.x, e.y, BO.eye + 5, 0, TAU); ctx.stroke(); }
      if (b.phase === 3 && b.maw > 0) { const m = I.headPos(b, 30); ctx.strokeStyle = `rgba(255,170,210,${0.5 + 0.3 * Math.sin(T * 0.3)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(m.x, m.y, BO.maw + 5, -Math.PI / 2, -Math.PI / 2 + TAU * b.maw / BO.p3.maw); ctx.stroke(); }
    }
    // the shriek: rings of torn paper going out
    if (b.trans > 0 && b.mode === 'shriek' && b.mt < 60) {
      for (let i = 0; i < 3; i++) { const u = ((b.mt + i * 14) % 42) / 42; ctx.strokeStyle = `rgba(200,215,255,${0.5 * (1 - u)})`; ctx.lineWidth = 2; ctx.setLineDash([6, 10]); ctx.beginPath(); ctx.arc(b.x, b.y, 40 + u * 220, 0, TAU); ctx.stroke(); }
      ctx.setLineDash([]);
    }
  }
  function bossUpdate(sim, b) {
    const F = FX(), T = time();
    if (b.state === 'dying') {
      if (T % 5 === 0) F.chunks(b.x + rnd(-30, 30), b.y + rnd(-20, 20), 1, 3, INKC.concat(['#efe8d4']));
      if (T % 7 === 0) F.dots(b.x + rnd(-40, 40), b.y + rnd(-30, 30), 3, '#0a0e1c', 2, 20);
      return;
    }
    if (b.state === 'wake' && T % 3 === 0) F.dots(b.x + rnd(-50, 50), b.y + rnd(-30, 30), 1, '#273257', 1.6, 18);
    if (b.state === 'fight' && b.mode === 'lunge' && T % 2 === 0) F.dots(b.x, b.y, 2, '#141c34', 2, 16);
  }

  RY.ExpMods.render('inkwell', {
    consume, update, drawFloor, drawWalls, drawMask, drawHud,
    drawAbove() {},
    reset() { V.roomKey = null; V.prints.length = 0; V.seen.clear(); V.glints.length = 0; },
    drawBoss, drawBossAbove, bossUpdate
  });
})();
