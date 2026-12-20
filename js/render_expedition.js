(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const W = COLS * CELL, H = ROWS * CELL, G = EX.GATE, BO = EX.BOSS, FACE = BO.face, DR = BO.drum;
  const R = () => RY.Render, HZ = () => RY.Hazards;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (k) => k * k * (3 - 2 * k);
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);
  const PU = { triple: '#ffd34a', shield: '#53f0d8', speed: '#8be36a', ric: '#c58bff' };
  const PU_NAME = { triple: 'TRIPLE', shield: 'SHIELD', speed: 'SPEED', ric: 'RICOCHET' };
  const time = () => R().fx.time;
  const PAPER = ['#f3e8c9', '#e2674f', '#d3a56a', '#fffaf0', '#e07a2a', '#f0c987'];

  // ---------- particles (same kinds the main renderer draws) ----------
  const P = (o) => R().fx.parts.push(o);
  const dots = (x, y, n, color, speed, life) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; P({ kind: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: rnd(1.2, 2.6), color, drag: 0.9 }); } };
  const smokes = (x, y, n, size, spread) => { for (let i = 0; i < n; i++) P({ kind: 'smoke', x: x + rnd(-(spread || 4), spread || 4), y: y + rnd(-(spread || 4), spread || 4), vx: rnd(-0.5, 0.5), vy: rnd(-0.7, 0.1), life: rnd(30, 52), max: 52, size: size || 8, drag: 0.96 }); };
  const bloom = (x, y, size, life, delay) => P({ kind: 'bloom', x, y, size, life, max: life, delay: delay || 0 });
  const shock = (x, y, size, col, life, delay) => P({ kind: 'shock', x, y, size, col, life, max: life, delay: delay || 0 });
  const embers = (x, y, n, speed, delay) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.2, 1) * speed; P({ kind: 'ember', x, y, z: rnd(0, 6), vz: rnd(3, 9), g: 0.22, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(40, 90), max: 90, size: rnd(1.2, 2.8), color: ['#ffe08a', '#ffb347', '#ff7a3a'][(Math.random() * 3) | 0], drag: 0.97, delay: delay || 0 }); } };
  const chunks = (x, y, n, speed, colors, delay) => { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.35, 1) * speed; P({ kind: 'chunk', x, y, z: rnd(2, 10), vz: rnd(2.5, 7.5), g: 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(46, 84), max: 84, size: rnd(4, 9), rot: Math.random() * TAU, vr: rnd(-0.4, 0.4), color: colors[(Math.random() * colors.length) | 0], drag: 0.975, delay: delay || 0 }); } };
  const flash = (x, y, size) => P({ kind: 'flash', x, y, life: 6, max: 6, size });
  const scorch = (x, y, r) => { const d = R().fx.decals; d.push({ kind: 'blast', x, y, r, rot: Math.random() * TAU, seed: Math.random() * 9 }); if (d.length > 140) d.shift(); };
  const shake = (v) => R().shakeTo(v);

  // ---------- events ----------
  function consume(e, sim) {
    switch (e.type) {
      case 'expGateFire': shake(7); R().fx.flash = Math.max(R().fx.flash, 0.1); bloom(e.x, e.y, 70, 16); break;
      case 'expGateCharge': shock(e.x, e.y, 36, '255,170,70', 20); break;
      case 'expBeamHit': dots(e.x, e.y, 18, '#ffd36a', 5, 18); bloom(e.x, e.y, 60, 14); shake(8); break;
      case 'expBarrel':
        bloom(e.x, e.y, 120, 20); shock(e.x, e.y, 96, '255,170,80', 18); chunks(e.x, e.y, 10, 5, ['#c8452e', '#f3e8c9', '#6a2a20']);
        embers(e.x, e.y, 14, 4); smokes(e.x, e.y, 6, 10, 10); scorch(e.x, e.y, 34); shake(9); break;
      case 'expBarrelLand': smokes(e.x, e.y, 6, 9, 8); shake(4); shock(e.x, e.y, 40, '243,232,201', 12); break;
      case 'expBarrelDrop': shock(e.x, e.y, 30, '255,200,120', 14); break;
      case 'expPickup': { const c = PU[e.kind] || '#fff'; dots(e.x, e.y, 16, c, 4, 20); shock(e.x, e.y, 46, '255,240,200', 16); break; }
      case 'expExpire': dots(e.x, e.y, 6, PU[e.kind] || '#fff', 2.4, 16); break;
      case 'expShield': dots(e.x, e.y, 22, '#53f0d8', 5, 20); shock(e.x, e.y, 56, '83,240,216', 16); shake(4); break;
      case 'expGrind': dots(e.x, e.y, 3, '#f3e8c9', 2, 10); break;
      case 'expGlint': flash(e.x, e.y, 18); bloom(e.x, e.y, 56, 14); dots(e.x, e.y, 6, '#ffe9a8', 3, 12); break;
      case 'expShutter': for (const c of (sim.exp.shut ? sim.exp.shut.cells : [])) { dots((c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL, 6, '#f3e8c9', 3, 20); smokes((c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL, 2, 8, 12); } shake(3); break;
      case 'expVentHit': ventHit[e.vent] = time(); dots(e.x, e.y, 10, '#ffb347', 4, 18); chunks(e.x, e.y, 5, 3.5, PAPER); bloom(e.x, e.y, 70, 14); shake(5); break;
      case 'expVentOpen': smokes(FACE - 10, e.y, 3, 8, 14); dots(FACE - 6, e.y, 5, '#ffc470', 2, 16); break;
      case 'expClang': case 'expVentDeflect': dots(e.x, e.y, 6, '#fff3d6', 3.4, 10); break;
      case 'expPhase': shake(14); R().fx.flash = Math.max(R().fx.flash, 0.3); shock(DR.x, DR.y, 220, '255,200,120', 30); smokes(DR.x, DR.y, 10, 12, 40); break;
      case 'expRing': shock(DR.x, DR.y, 80, '255,150,70', 14); break;
      case 'expRingHit': dots(e.x, e.y, 14, '#ff9a5a', 4, 16); shake(6); break;
      case 'expSpit': dots(e.x, e.y, 8, '#e9d99a', 3, 14); smokes(e.x, e.y, 3, 8, 6); break;
      case 'expBossCharge': shake(2); break;
      case 'expBossFire': shake(5); break;
      case 'expBossWake': shake(10); smokes(e.x + 40, e.y, 10, 12, 80); break;
      case 'expBossHit': dots(e.x, e.y, 10, '#ffb347', 4, 18); chunks(e.x, e.y, 5, 3.5, PAPER); bloom(e.x, e.y, 70, 14); shake(5); break;
      case 'expBossBreak': shake(14); R().fx.flash = Math.max(R().fx.flash, 0.3); shock(e.x, e.y, 200, '255,220,150', 26); chunks(e.x, e.y, 12, 6, PAPER); { const bv = bossView(sim); if (bv && bv.consume) bv.consume(e, sim); } break;
      case 'expBossPhase': { const bv = bossView(sim); if (bv && bv.consume) bv.consume(e, sim); } break;
      case 'expDrum': dots(e.x, e.y, 14, '#f3e8c9', 4, 20); bloom(e.x, e.y, 60, 12); break;
      case 'expBossDying': shake(12); R().fx.flash = Math.max(R().fx.flash, 0.4); break;
      case 'expVentBlow': bloom(FACE, e.y, 150, 24); shock(FACE, e.y, 120, '255,170,80', 22); chunks(FACE, e.y, 14, 6, PAPER); embers(FACE, e.y, 14, 4); smokes(FACE, e.y, 8, 12, 18); shake(11); break;
      case 'expTear': for (let i = 0; i < 4; i++) { const y = 120 + i * 120 + e.n * 20; chunks(FACE + 60, y, 9, 6, PAPER); bloom(FACE + 60, y, 80, 16); } shake(13); break;
      case 'expCollapse': bloom(FACE + 100, 320, 260, 36); shock(FACE + 100, 320, 300, '255,200,120', 36); smokes(FACE + 100, 320, 24, 16, 120); chunks(FACE + 100, 320, 40, 7, PAPER); shake(18); R().fx.flash = Math.max(R().fx.flash, 0.5); break;
      case 'expComplete': if (pulper(sim)) for (let i = 0; i < 6; i++) embers(FACE + rnd(40, 180), rnd(120, 520), 6, 3); break;
      default: M().consume(e, sim); break;
    }
  }

  // ---------- expedition mods: each mod's render half (RY.ExpMods.render(id, {...})) ----------
  const M = () => RY.ExpMods;
  const pulper = (sim) => { const b = sim.exp && sim.exp.boss; return !!b && (b.mod || 'pulper') === 'pulper'; };
  // the mod boss's render half, or null for the Pulper (drawn here)
  const bossView = (sim) => { const b = sim.exp.boss; return b && !pulper(sim) ? M().view(b.mod) || {} : null; };
  function eachView(sim, fn) {
    const ex = sim.exp;
    for (const m of ex.mods || []) { const r = M().view(m.id); if (r) fn(r, ex[m.key], m); }
  }

  // ---------- per-tick effects ----------
  function update(sim) {
    const ex = sim.exp;
    if (!ex) return;
    eachView(sim, (r, st) => r.update && r.update(sim, st));
    const bv = bossView(sim);
    if (bv) { if (bv.bossUpdate) bv.bossUpdate(sim, ex.boss); }
    const t = ex.clock;
    for (const g of ex.gates.concat(ex.carry)) {
      const st = HZ().gateState(g, t);
      if (st.s === 'fire' && t % 2 === 0) {
        const r = g.rects[(Math.random() * g.rects.length) | 0];
        if (r) embers(rnd(r.x0, r.x1), rnd(r.y0, r.y1), 1, 1.4);
      }
      if (st.s === 'charge' && t % 3 === 0 && !g.carry) dots(g.ex, g.ey, 1, '#ffd36a', 1.2, 10);
    }
    for (const b of ex.barrels) if (b.alive && b.fuse > 0) dots(b.x, b.y - 10, 1, '#ffd36a', 2, 8);
    for (const sl of ex.sl) if (Math.abs(sl.vel) > 0.6 && t % 8 === 0) dots((sl.cx + 0.5) * CELL + (sl.ax === 'x' ? sl.pos : 0), (sl.cy + 0.5) * CELL + (sl.ax === 'y' ? sl.pos : 0) + 18, 1, '#f3e8c9', 1.2, 10);
    const b = ex.boss;
    if (!b || bv) return;
    if (b.state === 'dying') {
      if (b.dieT % 4 === 0) smokes(FACE + rnd(-10, 160), rnd(100, 560), 1, 12, 8);
      if (b.dieT % 9 === 0) { const x = FACE + rnd(0, 150), y = rnd(80, 580); bloom(x, y, 60, 14); embers(x, y, 3, 3); }
      if (b.dieT % 14 === 0) shake(5);
    } else if (b.state === 'fight') {
      for (const v of b.vents) if (v.state === 'open' && t % 6 === 0) smokes(FACE - 12, rnd(v.y0, v.y1), 1, 6, 4);
      if (b.suck > 0 && t % 4 === 0) { const a = Math.random() * TAU, d = rnd(120, 300); P({ kind: 'dot', x: DR.x + Math.cos(a) * d, y: DR.y + Math.sin(a) * d, vx: -Math.cos(a) * 2.4, vy: -Math.sin(a) * 2.4, life: 40, max: 40, size: 1.8, color: 'rgba(243,232,201,0.85)', drag: 1.0 }); }
    }
  }

  // ---------- floor ----------
  const BELTDIR = { 2: [1, 0], 3: [-1, 0], 4: [0, 1], 5: [0, -1] };
  function drawFloor(ctx, sim) {
    const ex = sim.exp, fl = ex.floor, T = time();
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
      const v = fl[cy * COLS + cx];
      if (!v) continue;
      const x = cx * CELL, y = cy * CELL;
      if (v === 1) {
        const g = ctx.createLinearGradient(x, y, x + CELL, y + CELL);
        g.addColorStop(0, 'rgba(200,236,255,0.34)'); g.addColorStop(0.5, 'rgba(150,205,240,0.2)'); g.addColorStop(1, 'rgba(225,246,255,0.36)');
        ctx.fillStyle = g; ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1.2; ctx.beginPath();
        const o = (cx * 7 + cy * 13) % 11;
        ctx.moveTo(x + 4 + o, y + 30); ctx.lineTo(x + 18 + o * 0.5, y + 12); ctx.moveTo(x + 22, y + 34); ctx.lineTo(x + 34, y + 20); ctx.stroke();
        if (((T + cx * 5 + cy * 9) % 120) < 14) { ctx.fillStyle = 'rgba(255,255,255,0.8)'; const s = 3 - Math.abs(((T + cx * 5 + cy * 9) % 120) - 7) / 3; ctx.fillRect(x + 12 + o, y + 14, s, s); }
      } else {
        const d = BELTDIR[v];
        ctx.fillStyle = 'rgba(12,16,28,0.5)'; ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = 'rgba(243,232,201,0.16)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
        const horiz = d[0] !== 0;
        const sp = (ex.beltOn ? (ex.clock * EX.BELT) % 20 : 0);
        ctx.save(); ctx.beginPath(); ctx.rect(x + 2, y + 2, CELL - 4, CELL - 4); ctx.clip();
        ctx.strokeStyle = ex.beltOn ? 'rgba(255,196,96,0.8)' : 'rgba(255,196,96,0.28)'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        for (let k = -1; k < 3; k++) {
          const o = k * 20 + sp * (d[0] + d[1] > 0 ? 1 : -1) * 1;
          ctx.beginPath();
          if (horiz) { const px = x + o + (d[0] > 0 ? 0 : 20); ctx.moveTo(px - 6 * d[0], y + 11); ctx.lineTo(px + 2 * d[0], y + 20); ctx.lineTo(px - 6 * d[0], y + 29); }
          else { const py = y + o + (d[1] > 0 ? 0 : 20); ctx.moveTo(x + 11, py - 6 * d[1]); ctx.lineTo(x + 20, py + 2 * d[1]); ctx.lineTo(x + 29, py - 6 * d[1]); }
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    // slider tracks
    for (const sl of ex.sl) {
      const x0 = sl.cx * CELL, y0 = sl.cy * CELL, len = sl.len * CELL;
      ctx.fillStyle = 'rgba(8,12,24,0.42)'; rr(ctx, x0 + 2, y0 + 2, (sl.ax === 'x' ? len : 0) + CELL - 4, (sl.ax === 'y' ? len : 0) + CELL - 4, 6); ctx.fill();
      ctx.strokeStyle = 'rgba(243,232,201,0.25)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2; ctx.beginPath();
      if (sl.ax === 'x') { ctx.moveTo(x0 + 6, y0 + CELL / 2); ctx.lineTo(x0 + len + CELL - 6, y0 + CELL / 2); } else { ctx.moveTo(x0 + CELL / 2, y0 + 6); ctx.lineTo(x0 + CELL / 2, y0 + len + CELL - 6); }
      ctx.stroke(); ctx.setLineDash([]);
    }
    // gate lanes: faint warning tint
    for (const g of ex.gates.concat(ex.carry)) {
      const st = HZ().gateState(g, ex.clock);
      if (st.s !== 'charge') continue;
      const hot = st.next <= G.danger;
      for (const r of g.rects) {
        ctx.fillStyle = `rgba(${hot ? '255,70,50' : '255,170,60'},${0.04 + 0.1 * st.k})`; ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
      }
    }
    drawStrips(ctx, sim);
    eachView(sim, (r, st) => r.drawFloor && r.drawFloor(ctx, sim, st));
  }

  // the next room, seen through each opening: four slices of its first cells, getting darker outward
  function drawStrips(ctx, sim) {
    const ex = sim.exp, nx = ex.next, room = ex.room;
    if (!room.exit || !nx || (ex.shut && ex.shut.state === 'closed')) return;
    const D = sim.palette || RY.DISTRICTS[0], g = nx.pr.grid, side = room.exit.side;
    for (let i = 0; i < room.exit.n; i++) {
      for (let k = 0; k < 4; k++) {
        let x, y, w = 10, h = 10, v;
        if (side === 'R') { const r = room.exit.at + i; x = (COLS - 1) * CELL + k * 10; y = r * CELL; h = CELL; v = g[r][1 + k]; }
        else if (side === 'L') { const r = room.exit.at + i; x = 30 - k * 10; y = r * CELL; h = CELL; v = g[r][COLS - 2 - k]; }
        else if (side === 'B') { const c = room.exit.at + i; y = (ROWS - 1) * CELL + k * 10; x = c * CELL; w = CELL; v = g[1 + k][c]; }
        else { const c = room.exit.at + i; y = 30 - k * 10; x = c * CELL; w = CELL; v = g[ROWS - 2 - k][c]; }
        ctx.fillStyle = v === 1 || v === 2 ? D.wall : v === 3 ? '#0b0f1c' : D.floor2;
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = `rgba(6,9,18,${0.45 + 0.17 * k})`; ctx.fillRect(x, y, w, h);
      }
      // a soft lip so the opening reads as a doorway
      const r = room.exit.at + i;
      ctx.fillStyle = 'rgba(243,232,201,0.16)';
      if (side === 'R') ctx.fillRect((COLS - 1) * CELL, r * CELL, 2, CELL); else if (side === 'L') ctx.fillRect(CELL - 2, r * CELL, 2, CELL);
      else if (side === 'B') ctx.fillRect(r * CELL, (ROWS - 1) * CELL, CELL, 2); else ctx.fillRect(r * CELL, CELL - 2, CELL, 2);
    }
  }

  // ---------- shutters, proof blocks, sliders ----------
  function shutter(ctx, cells, side, k, o) {
    // k = how far it is closed (1 closed, 0 gone); folded paper pleats
    const vert = side === 'L' || side === 'R';
    for (const [cx, cy] of cells) {
      const x = cx * CELL, y = cy * CELL;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, CELL, CELL); ctx.clip();
      ctx.fillStyle = 'rgba(8,12,24,0.55)'; ctx.fillRect(x, y, CELL, CELL);
      const n = 5, len = CELL * k;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * len, b = ((i + 1) / n) * len, odd = i % 2;
        ctx.fillStyle = odd ? o.a : o.b;
        // pleats stack against the outer wall as it retracts
        if (vert) { const px = side === 'R' ? x + CELL - len + a : x + (CELL - len) * 0 + a; ctx.fillRect(side === 'R' ? px : px, y, Math.max(0, b - a), CELL); }
        else { const py = side === 'B' ? y + CELL - len + a : y + a; ctx.fillRect(x, py, CELL, Math.max(0, b - a)); }
        ctx.fillStyle = odd ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)';
        if (vert) ctx.fillRect((side === 'R' ? x + CELL - len : x) + a, y, 2, CELL); else ctx.fillRect(x, (side === 'B' ? y + CELL - len : y) + a, CELL, 2);
      }
      ctx.restore();
      ctx.strokeStyle = 'rgba(20,27,43,0.5)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 0.75, y + 0.75, CELL - 1.5, CELL - 1.5);
    }
    if (o.lamp) {
      const c = cells[(cells.length - 1) >> 1], lx = (c[0] + 0.5) * CELL, ly = (c[1] + 0.5) * CELL;
      ctx.fillStyle = o.lamp; ctx.beginPath(); ctx.arc(lx, ly, 4.5, 0, TAU); ctx.fill();
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = o.lamp.replace(')', ',0.35)').replace('rgb', 'rgba'); ctx.beginPath(); ctx.arc(lx, ly, 11 + 2 * Math.sin(time() * 0.2), 0, TAU); ctx.fill(); ctx.restore();
    }
  }

  function drawProof(ctx, sim) {
    const pf = sim.exp.proof;
    if (!pf) return;
    for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
      if (!pf[cy * COLS + cx]) continue;
      const x = cx * CELL, y = cy * CELL - 5;
      ctx.fillStyle = '#2b3042'; rr(ctx, x, y, CELL, CELL - 1, 4); ctx.fill();
      ctx.save(); rr(ctx, x + 2, y + 2, CELL - 4, CELL - 5, 3); ctx.clip();
      ctx.fillStyle = '#4a5068'; ctx.fillRect(x, y, CELL, CELL);
      ctx.strokeStyle = '#e8b923'; ctx.lineWidth = 5; ctx.beginPath();
      for (let k = -CELL; k < CELL * 2; k += 14) { ctx.moveTo(x + k, y + CELL); ctx.lineTo(x + k + CELL, y); }
      ctx.stroke(); ctx.restore();
      ctx.fillStyle = '#20243a'; rr(ctx, x + 9, y + 8, CELL - 18, CELL - 18, 3); ctx.fill();
      ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(x + 20, y + 12); ctx.lineTo(x + 28, y + 15); ctx.lineTo(x + 28, y + 23); ctx.lineTo(x + 20, y + 29); ctx.lineTo(x + 12, y + 23); ctx.lineTo(x + 12, y + 15); ctx.closePath(); ctx.stroke();
    }
  }

  function drawSliders(ctx, sim) {
    for (const sl of sim.exp.sl) {
      const r = HZ().slideRect(sl);
      ctx.fillStyle = 'rgba(8,12,24,0.4)'; rr(ctx, r.x0 + 3, r.y0 + 7, CELL, CELL, 4); ctx.fill();
      ctx.fillStyle = '#7d5a2a'; rr(ctx, r.x0, r.y0, CELL, CELL, 4); ctx.fill();
      ctx.fillStyle = '#e8b923'; rr(ctx, r.x0, r.y0 - 5, CELL, CELL - 1, 4); ctx.fill();
      ctx.save(); rr(ctx, r.x0 + 3, r.y0 - 2, CELL - 6, CELL - 7, 3); ctx.clip();
      ctx.fillStyle = '#3a3f52'; ctx.fillRect(r.x0, r.y0 - 5, CELL, CELL);
      ctx.strokeStyle = '#e8b923'; ctx.lineWidth = 5; ctx.beginPath();
      for (let k = -CELL; k < CELL * 2; k += 14) { ctx.moveTo(r.x0 + k, r.y0 + CELL); ctx.lineTo(r.x0 + k + CELL, r.y0 - 5); }
      ctx.stroke(); ctx.restore();
      // direction chevrons
      const d = Math.sign(sl.vel) || 1, cxm = r.x0 + CELL / 2, cym = r.y0 - 3 + CELL / 2 - 2;
      ctx.fillStyle = '#f3e8c9'; ctx.beginPath();
      if (sl.ax === 'x') { ctx.moveTo(cxm + 9 * d, cym); ctx.lineTo(cxm - 4 * d, cym - 8); ctx.lineTo(cxm - 4 * d, cym + 8); } else { ctx.moveTo(cxm, cym + 9 * d); ctx.lineTo(cxm - 8, cym - 4 * d); ctx.lineTo(cxm + 8, cym - 4 * d); }
      ctx.closePath(); ctx.fill();
    }
  }

  function drawBarrel(ctx, b) {
    const z = b.fall > 0 ? b.fall * 3.2 : 0, x = b.x, y = b.y - z, rad = EX.BARREL.r;
    ctx.fillStyle = `rgba(8,12,24,${0.36 - Math.min(0.2, z / 400)})`; ctx.beginPath(); ctx.ellipse(b.x + 2, b.y + 6, rad * (1 + z / 300), rad * 0.6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7d2a1c'; rr(ctx, x - rad, y - rad - 4, rad * 2, rad * 2 + 6, 6); ctx.fill();
    ctx.fillStyle = '#d4482e'; rr(ctx, x - rad + 1, y - rad - 6, rad * 2 - 2, rad * 2 + 2, 6); ctx.fill();
    ctx.fillStyle = '#f08a6c'; ctx.fillRect(x - rad + 3, y - rad - 3, 4, rad * 2 - 4);
    ctx.fillStyle = '#2a2f3d'; ctx.fillRect(x - rad + 1, y - 9, rad * 2 - 2, 3); ctx.fillRect(x - rad + 1, y + 3, rad * 2 - 2, 3);
    ctx.fillStyle = '#ffd36a'; ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x + 4, y - 1); ctx.lineTo(x + 1, y - 1); ctx.lineTo(x + 3, y + 2); ctx.lineTo(x - 4, y - 3); ctx.lineTo(x - 1, y - 3); ctx.closePath(); ctx.fill();
    if (b.fuse > 0 && Math.floor(time() / 2) % 2) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,200,90,0.6)'; ctx.beginPath(); ctx.arc(x, y - 4, rad + 5, 0, TAU); ctx.fill(); ctx.restore(); }
  }

  function pickupIcon(ctx, kind, c) {
    ctx.strokeStyle = '#1a2033'; ctx.fillStyle = '#1a2033'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (kind) {
      case 'triple': for (const a of [-0.55, 0, 0.55]) { ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(Math.sin(a) * 11, 6 - Math.cos(a) * 12); ctx.stroke(); ctx.beginPath(); ctx.arc(Math.sin(a) * 11, 6 - Math.cos(a) * 12, 1.8, 0, TAU); ctx.fill(); } break;
      case 'shield': ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(8, -5); ctx.lineTo(7, 3); ctx.lineTo(0, 9); ctx.lineTo(-7, 3); ctx.lineTo(-8, -5); ctx.closePath(); ctx.stroke(); break;
      case 'speed': for (const o of [-5, 3]) { ctx.beginPath(); ctx.moveTo(o - 3, -8); ctx.lineTo(o + 4, 0); ctx.lineTo(o - 3, 8); ctx.stroke(); } break;
      default: ctx.beginPath(); ctx.moveTo(-9, 6); ctx.lineTo(-2, -6); ctx.lineTo(3, 3); ctx.lineTo(9, -7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(4, -8); ctx.lineTo(9, -7); ctx.lineTo(8, -2); ctx.stroke();
    }
    void c;
  }
  function drawPickup(ctx, k) {
    const T = time(), bob = Math.sin(T * 0.08 + k.x) * 2.5, c = PU[k.kind];
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.ellipse(k.x + 2, k.y + 10, 11, 5, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(k.x, k.y - 4 + bob, 2, k.x, k.y - 4 + bob, 26);
    g.addColorStop(0, c + 'aa'); g.addColorStop(1, c + '00'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(k.x, k.y - 4 + bob, 26, 0, TAU); ctx.fill(); ctx.restore();
    ctx.save(); ctx.translate(k.x, k.y - 4 + bob);
    ctx.fillStyle = '#10161f'; ctx.beginPath(); ctx.arc(1, 2, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.arc(-4, -5, 6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.stroke();
    pickupIcon(ctx, k.kind, c);
    ctx.restore();
  }

  // ---------- emitters ----------
  function drawEmitter(ctx, g, clock) {
    const st = HZ().gateState(g, clock), T = time();
    const vertical = g.w === 'T' || g.w === 'B', inward = { L: [1, 0], R: [-1, 0], T: [0, 1], B: [0, -1] }[g.w];
    const hot = st.s === 'charge' && st.next <= G.danger, fire = st.s === 'fire';
    const x = g.ex, y = g.ey;
    if (g.carry) {
      // the real emitter is in the next room; only its iris shows in the opening
      const a = st.s === 'idle' ? 0.25 : 0.55 + 0.4 * st.k;
      ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#1a1f33'; ctx.beginPath(); ctx.arc(x, y, 12, 0, TAU); ctx.fill();
      ctx.fillStyle = fire ? '#fff' : hot ? '#ff5a3a' : '#ffb347'; ctx.beginPath(); ctx.arc(x, y, 3 + (fire ? 6 : 6 * (st.s === 'charge' ? st.k : 0)), 0, TAU); ctx.fill(); ctx.restore();
      ringTimer(ctx, x, y, 16, st, hot); return;
    }
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; rr(ctx, -17 + 2, -17 + 4, 34, 34, 8); ctx.fill();
    ctx.fillStyle = '#2a2f45'; rr(ctx, -17, -17, 34, 34, 8); ctx.fill();
    ctx.fillStyle = '#4b5270'; rr(ctx, -16, -19, 32, 32, 8); ctx.fill();
    ctx.strokeStyle = '#e8b923'; ctx.lineWidth = 2; rr(ctx, -13, -16, 26, 26, 6); ctx.stroke();
    // iris: six blades opening with the charge
    const open = fire ? 1 : st.s === 'charge' ? 0.18 + 0.7 * st.k : 0.14;
    ctx.fillStyle = '#10141f'; ctx.beginPath(); ctx.arc(0, -3, 11, 0, TAU); ctx.fill();
    const col = fire ? '#ffffff' : hot ? '#ff5a3a' : '#ffb347';
    ctx.save(); ctx.translate(0, -3);
    if (st.s !== 'idle') { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createRadialGradient(0, 0, 1, 0, 0, 12 + 22 * open); gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, 12 + 22 * open, 0, TAU); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 2 + 8 * open, 0, TAU); ctx.fill();
    ctx.rotate(st.s === 'charge' ? T * 0.05 * (1 + 4 * st.k) : fire ? T * 0.4 : 0.3);
    ctx.fillStyle = '#6b7396';
    for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(10.5, 0); ctx.lineTo(10.5 * Math.cos(0.5), 10.5 * Math.sin(0.5)); ctx.lineTo(2 + 8 * (1 - open), 6 * (1 - open) + 1); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    ctx.restore();
    ringTimer(ctx, x, y - 3, 23, st, hot);
    void vertical; void inward;
  }
  // the cycle as a ring: it fills towards the next shot and burns red inside the last stretch
  function ringTimer(ctx, x, y, r, st, hot) {
    const p = st.s === 'fire' ? 1 : (st.u - G.fire) / (G.cycle - G.fire);
    ctx.lineWidth = 3.2; ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(8,12,24,0.55)'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.strokeStyle = st.s === 'fire' ? '#ffffff' : hot ? '#ff5a3a' : st.s === 'charge' ? '#ffb347' : 'rgba(243,232,201,0.7)';
    ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(p, 0, 1)); ctx.stroke();
  }

  // ---------- beams ----------
  function lance(ctx, r, env, vertical, T, seed) {
    if (env <= 0) return;
    const w = vertical ? r.x1 - r.x0 : r.y1 - r.y0, len = vertical ? r.y1 - r.y0 : r.x1 - r.x0;
    const cxm = (r.x0 + r.x1) / 2, cym = (r.y0 + r.y1) / 2, pad = 26 * env;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath(); ctx.rect(r.x0 - (vertical ? pad : 0), r.y0 - (vertical ? 0 : pad), r.x1 - r.x0 + (vertical ? pad * 2 : 0), r.y1 - r.y0 + (vertical ? 0 : pad * 2)); ctx.clip();
    const grad = vertical ? ctx.createLinearGradient(r.x0 - pad, 0, r.x1 + pad, 0) : ctx.createLinearGradient(0, r.y0 - pad, 0, r.y1 + pad);
    const k0 = pad / (w + pad * 2), k1 = 1 - k0, a = env;
    grad.addColorStop(0, 'rgba(255,60,30,0)'); grad.addColorStop(k0 * 0.55, `rgba(255,70,40,${0.35 * a})`); grad.addColorStop(k0, `rgba(255,150,50,${0.7 * a})`);
    grad.addColorStop(0.3 + k0 * 0.2, `rgba(255,190,70,${0.85 * a})`); grad.addColorStop(0.5, `rgba(255,240,196,${0.95 * a})`); grad.addColorStop(0.7 - k0 * 0.2, `rgba(255,190,70,${0.85 * a})`); grad.addColorStop(k1, `rgba(255,150,50,${0.7 * a})`); grad.addColorStop(1 - k0 * 0.55, `rgba(255,70,40,${0.35 * a})`); grad.addColorStop(1, 'rgba(255,60,30,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(vertical ? r.x0 - pad : r.x0, vertical ? r.y0 : r.y0 - pad, vertical ? w + pad * 2 : len, vertical ? len : w + pad * 2);
    // white-hot core
    ctx.fillStyle = `rgba(255,255,255,${0.9 * a})`;
    if (vertical) ctx.fillRect(cxm - w * 0.1, r.y0, w * 0.2, len); else ctx.fillRect(r.x0, cym - w * 0.1, len, w * 0.2);
    // streaks running along the beam
    ctx.strokeStyle = `rgba(255,255,255,${0.45 * a})`; ctx.lineWidth = 1.5;
    for (let i = 0; i < 7; i++) {
      const o = ((T * (9 + i) + seed * 91 + i * 137) % (len + 120)) - 60, s = 60 + i * 12, off = ((i * 53 + seed * 7) % 100) / 100 - 0.5;
      ctx.beginPath();
      if (vertical) { ctx.moveTo(cxm + off * w * 0.7, r.y0 + o); ctx.lineTo(cxm + off * w * 0.7, r.y0 + o + s); } else { ctx.moveTo(r.x0 + o, cym + off * w * 0.7); ctx.lineTo(r.x0 + o + s, cym + off * w * 0.7); }
      ctx.stroke();
    }
    ctx.restore();
  }
  function warnLine(ctx, r, k, hot, T) {
    const vertical = r.x1 - r.x0 < r.y1 - r.y0, cxm = (r.x0 + r.x1) / 2, cym = (r.y0 + r.y1) / 2;
    ctx.save();
    const blink = hot ? 0.55 + 0.45 * Math.sin(T * 0.5) : 1;
    ctx.strokeStyle = hot ? `rgba(255,80,60,${(0.55 + 0.4 * k) * blink})` : `rgba(255,190,90,${0.12 + 0.55 * k})`;
    ctx.lineWidth = 2 + 2 * k; ctx.setLineDash([14, 10]); ctx.lineDashOffset = -T * (1 + 3 * k);
    ctx.beginPath(); if (vertical) { ctx.moveTo(cxm, r.y0); ctx.lineTo(cxm, r.y1); } else { ctx.moveTo(r.x0, cym); ctx.lineTo(r.x1, cym); }
    ctx.stroke(); ctx.setLineDash([]);
    // motes drawn into the emitter
    const len = vertical ? r.y1 - r.y0 : r.x1 - r.x0;
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const u = ((i / 12 + T * 0.006 * (0.6 + 2 * k)) % 1);
      const d = u * len, px = vertical ? cxm + Math.sin(i * 7 + T * 0.1) * 5 : r.x0 + d, py = vertical ? r.y0 + d : cym + Math.sin(i * 7 + T * 0.1) * 5;
      ctx.fillStyle = `rgba(255,${hot ? 120 : 200},90,${(0.15 + 0.6 * k) * (1 - u * 0.4)})`; ctx.beginPath(); ctx.arc(px, py, 2 + 1.6 * k, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function drawGateBeams(ctx, sim) {
    const ex = sim.exp, T = time();
    for (const g of ex.gates.concat(ex.carry)) {
      const st = HZ().gateState(g, ex.clock);
      if (st.s === 'charge') for (const r of g.rects) warnLine(ctx, r, st.k, st.next <= G.danger, T);
      else if (st.s === 'fire') {
        const u = st.u, env = Math.min(1, (u + 1) / 4) * Math.min(1, (G.fire - u) / 12);
        for (const r of g.rects) lance(ctx, r, env, r.x1 - r.x0 < r.y1 - r.y0, T, g.id);
        // splash where it ends
        for (const r of g.rects) {
          const vertical = r.x1 - r.x0 < r.y1 - r.y0, ex2 = vertical ? (r.x0 + r.x1) / 2 : (g.w === 'L' ? r.x1 : r.x0), ey2 = vertical ? (g.w === 'T' ? r.y1 : r.y0) : (r.y0 + r.y1) / 2;
          if ((vertical ? (g.w === 'T' ? r.y1 < H - 1 : r.y0 > 1) : (g.w === 'L' ? r.x1 < W - 1 : r.x0 > 1))) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,200,100,${0.5 * env})`; ctx.beginPath(); ctx.arc(ex2, ey2, 16 * env, 0, TAU); ctx.fill(); ctx.restore(); }
        }
      }
    }
  }

  // ---------- the Pulper ----------
  // card stock per variant: base/top/side faces, ink for drafting marks, tab for glued tabs, a/b panel sheets, acc for coral accents
  const BODY = {
    0: { base: '#b8884f', top: '#d3a56a', side: '#8a6035', ink: '#5b3d20', tab: '#c9a06a', a: '#eadbb4', b: '#e0cd9f', acc: '#e2674f' },
    1: { base: '#b9795c', top: '#d99a7c', side: '#8c4d38', ink: '#5e3326', tab: '#cf9274', a: '#f0dcc0', b: '#e6c9a8', acc: '#e8b923' },
    2: { base: '#8f9b78', top: '#b1bc98', side: '#66724f', ink: '#3f4a30', tab: '#a6b08a', a: '#e9e3c2', b: '#d9d6b0', acc: '#e2674f' }
  };
  const SCRAP = ['#f3e8c9', '#e2674f', '#d3a56a', '#fffaf0', '#f0c987'];
  const hs = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const MONO = '600 9px ui-monospace, Menlo, monospace';
  const ventHit = {};

  // static art is drawn once into an offscreen canvas and stamped; fn draws in world coordinates
  const layers = {};
  function stamp(ctx, key, ox, oy, w, h, fn) {
    let c = layers[key];
    if (!c && typeof document !== 'undefined') {
      c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext && c.getContext('2d');
      if (g) { g.translate(-ox, -oy); fn(g); layers[key] = c; } else c = null;
    }
    if (c) ctx.drawImage(c, ox, oy); else fn(ctx);
  }

  function pin(c, x, y, p) {
    c.fillStyle = p.side; c.beginPath(); c.arc(x, y, 3.8, 0, TAU); c.fill();
    c.fillStyle = '#e3c38c'; c.beginPath(); c.arc(x, y, 2.3, 0, TAU); c.fill();
    c.strokeStyle = p.ink; c.lineWidth = 0.9; c.beginPath(); c.moveTo(x - 1.7, y - 0.8); c.lineTo(x + 1.7, y + 0.8); c.stroke();
  }
  function hatch(c, x, y, w, h, step, col) {
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.strokeStyle = col; c.lineWidth = 1; c.beginPath();
    for (let i = -h; i < w; i += step) { c.moveTo(x + i, y + h); c.lineTo(x + i + h, y); }
    c.stroke(); c.restore();
  }
  function dimLine(c, x0, y0, x1, y1, txt, p) {
    c.strokeStyle = p.ink; c.globalAlpha = 0.6; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
    const nx = y1 - y0 === 0 ? 0 : 1, ny = y1 - y0 === 0 ? 1 : 0;
    for (const [ex, ey] of [[x0, y0], [x1, y1]]) { c.beginPath(); c.moveTo(ex - nx * 4, ey - ny * 4); c.lineTo(ex + nx * 4, ey + ny * 4); c.stroke(); }
    if (txt) { c.fillStyle = p.ink; c.font = MONO; c.textAlign = 'center'; c.fillText(txt, (x0 + x1) / 2, (y0 + y1) / 2 - 4); c.textAlign = 'left'; }
    c.globalAlpha = 1;
  }

  // corrugated card body: shadow, side + top faces, flute ribs, corrugated face edge, ruler ticks
  function bodyArt(c, p, x0, y0, bw, bh) {
    c.fillStyle = 'rgba(8,12,24,0.4)'; rr(c, x0 - 14, y0 + 10, bw + 14, bh, 10); c.fill();
    c.fillStyle = p.side; rr(c, x0 - 8, y0, bw + 8, bh, 10); c.fill();
    c.fillStyle = p.base; rr(c, x0 - 8, y0 - 6, bw + 8, bh - 4, 10); c.fill();
    c.save(); rr(c, x0 - 8, y0 - 6, bw + 8, bh - 4, 10); c.clip();
    for (let yy = y0 - 6; yy < y0 + bh; yy += 8) { c.fillStyle = 'rgba(255,240,200,0.11)'; c.fillRect(x0, yy, bw, 3); c.fillStyle = 'rgba(60,30,10,0.08)'; c.fillRect(x0, yy + 4, bw, 2); }
    c.fillStyle = '#e8d6a8'; c.fillRect(x0 - 8, y0 - 6, 18, bh);
    c.strokeStyle = '#a57a46'; c.lineWidth = 1.5; c.beginPath();
    for (let yy = y0 - 6; yy <= y0 + bh; yy += 2) { const xx = x0 + 1 + Math.sin(yy * 0.6) * 3.4; if (yy === y0 - 6) c.moveTo(xx, yy); else c.lineTo(xx, yy); }
    c.stroke();
    c.strokeStyle = p.side; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x0 - 6.5, y0 - 6); c.lineTo(x0 - 6.5, y0 + bh); c.moveTo(x0 + 8.5, y0 - 6); c.lineTo(x0 + 8.5, y0 + bh); c.stroke();
    c.restore();
    c.strokeStyle = p.top; c.lineWidth = 2; rr(c, x0 - 7, y0 - 5, bw + 6, bh - 6, 9); c.stroke();
    c.strokeStyle = p.ink; c.globalAlpha = 0.5; c.lineWidth = 1;
    for (let yy = y0 + 6; yy < y0 + bh - 10; yy += 10) { c.beginPath(); c.moveTo(W - 5, yy); c.lineTo(W - (yy % 50 === 6 ? 12 : 8), yy); c.stroke(); }
    c.save(); c.translate(W - 15, y0 + bh / 2); c.rotate(-Math.PI / 2); c.fillStyle = p.ink; c.font = MONO; c.textAlign = 'center'; c.fillText('THE PULPER  -  ASSEMBLY 04', 0, 0); c.restore();
    c.globalAlpha = 1;
  }

  // one sheet of card: fold facets, dashed score, split pins, glue tab, and a drafting mark that differs per sheet
  function panelArt(c, i, p, px, py, pw, ph) {
    const fx = px + pw / 2 + (i % 2 ? -18 : 18);
    c.fillStyle = 'rgba(8,12,24,0.3)'; rr(c, px + 2, py + 5, pw, ph, 6); c.fill();
    if (i < 3) {
      const tx = px + 34 + i * 40;
      c.fillStyle = p.tab; c.beginPath(); c.moveTo(tx, py + ph - 2); c.lineTo(tx + 28, py + ph - 2); c.lineTo(tx + 24, py + ph + 10); c.lineTo(tx + 4, py + ph + 10); c.closePath(); c.fill();
      hatch(c, tx + 4, py + ph, 20, 10, 4, 'rgba(70,40,15,0.45)');
    }
    c.fillStyle = i % 2 ? p.b : p.a; rr(c, px, py, pw, ph, 6); c.fill();
    c.save(); rr(c, px, py, pw, ph, 6); c.clip();
    c.fillStyle = 'rgba(90,60,20,0.09)'; c.fillRect(fx, py, px + pw - fx, ph);
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(px, py, pw, 4);
    c.fillStyle = 'rgba(90,60,30,0.2)'; c.fillRect(px, py + ph - 3, pw, 3);
    c.restore();
    c.strokeStyle = 'rgba(90,60,20,0.5)'; c.lineWidth = 1.4; c.setLineDash([8, 4]); c.beginPath(); c.moveTo(fx, py + 4); c.lineTo(fx, py + ph - 4); c.stroke(); c.setLineDash([]);
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1; c.beginPath(); c.moveTo(fx + 1.8, py + 4); c.lineTo(fx + 1.8, py + ph - 4); c.stroke();
    c.strokeStyle = 'rgba(110,70,30,0.42)'; c.lineWidth = 1.2; c.setLineDash([6, 5]); rr(c, px + 8, py + 8, pw - 16, ph - 16, 4); c.stroke(); c.setLineDash([]);
    for (const [qx, qy] of [[px + 10, py + 10], [px + pw - 10, py + 10], [px + 10, py + ph - 10], [px + pw - 10, py + ph - 10]]) pin(c, qx, qy, p);
    c.fillStyle = p.ink; c.strokeStyle = p.ink; c.font = MONO; c.lineWidth = 1;
    c.globalAlpha = 0.7;
    if (i === 0) {
      c.fillText('A-1  FEED', px + 24, py + 34); dimLine(c, px + 24, py + 52, px + 110, py + 52, '50', p);
      c.globalAlpha = 0.9; c.save(); c.translate(px + pw - 28, py + 16); c.rotate(0.7); c.fillStyle = p.acc; c.fillRect(-32, -8, 64, 16); c.fillStyle = 'rgba(255,255,255,0.35)';
      for (let q = -28; q < 28; q += 10) c.fillRect(q, -8, 4, 16);
      c.restore();
    } else if (i === 1) {
      c.fillText('PULP 7:1', px + 24, py + 34);
      c.beginPath(); c.arc(px + pw - 46, py + ph / 2, 8, 0, TAU); c.moveTo(px + pw - 46, py + ph / 2 - 13); c.lineTo(px + pw - 46, py + ph / 2 + 13); c.moveTo(px + pw - 59, py + ph / 2); c.lineTo(px + pw - 33, py + ph / 2); c.stroke();
      c.beginPath(); for (let q = 0; q <= 70; q += 2) { const yy = py + ph - 34 + Math.sin(q * 0.35) * 3; if (!q) c.moveTo(px + 24, yy); else c.lineTo(px + 24 + q, yy); } c.stroke();
    } else if (i === 2) {
      c.save(); c.translate(px + 120, py + 36); c.rotate(-0.1); c.strokeStyle = p.acc; c.fillStyle = p.acc; c.lineWidth = 2; c.globalAlpha = 0.85; rr(c, -34, -13, 68, 26, 3); c.stroke();
      c.font = '700 13px ui-monospace, Menlo, monospace'; c.textAlign = 'center'; c.fillText('SHRED', 0, 5); c.restore();
      c.textAlign = 'left'; c.strokeStyle = p.ink; c.globalAlpha = 0.6;
      c.beginPath(); for (let q = 0; q < 12; q++) { c.moveTo(px + 20 + q * 8, py + ph - 20); c.lineTo(px + 20 + q * 8, py + ph - (q % 4 ? 25 : 29)); } c.stroke();
    } else {
      hatch(c, px + 24, py + 28, 46, 26, 4, 'rgba(70,40,15,0.45)'); c.strokeRect(px + 24, py + 28, 46, 26);
      c.fillText('FIG. 4', px + 84, py + 46); dimLine(c, px + pw - 28, py + 26, px + pw - 28, py + ph - 26, '', p);
    }
    c.globalAlpha = 1;
  }

  // a panel torn along its fold: two facets swing apart on a fibre edge, a corner peels
  function tearPanel(ctx, p, i, k, px, py, pw, ph, key) {
    const e = ease(k), fx = px + pw / 2 + (i % 2 ? -18 : 18), cr = 26 * e, zz = [];
    for (let yy = 0; yy <= ph; yy += 14) zz.push([yy === 0 || yy + 14 > ph ? fx : fx + ((yy / 14) % 2 ? 4 : -4) + (hs(i * 13 + yy) - 0.5) * 5, py + yy]);
    const L = [[px, py + cr], [px + cr, py]].concat(zz, [[px, py + ph]]);
    const Rt = [[px + pw, py], [px + pw, py + ph - cr], [px + pw - cr, py + ph]].concat(zz.slice().reverse());
    const poly = (pts) => { ctx.beginPath(); pts.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };
    for (const side of [-1, 1]) {
      ctx.save(); ctx.globalAlpha = 1 - 0.2 * e;
      ctx.translate(side < 0 ? -14 * e : 20 * e, side < 0 ? 8 * e : -10 * e);
      ctx.translate(fx, py + ph); ctx.rotate(side * 0.17 * e); ctx.translate(-fx, -(py + ph));
      ctx.save(); poly(side < 0 ? L : Rt); ctx.clip(); stamp(ctx, key, px - 12, py - 12, pw + 28, ph + 34, (g) => panelArt(g, i, p, px, py, pw, ph)); ctx.restore();
      ctx.strokeStyle = '#fff6dc'; ctx.lineWidth = 2.4; ctx.beginPath(); zz.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
      if (cr > 1) {
        const cx0 = side < 0 ? px : px + pw, cy0 = side < 0 ? py : py + ph, sx = side < 0 ? 1 : -1;
        ctx.fillStyle = 'rgba(8,12,24,0.25)'; ctx.beginPath(); ctx.moveTo(cx0 + sx * cr, cy0 + 3); ctx.lineTo(cx0 + 3 * sx, cy0 + sx * cr); ctx.lineTo(cx0 + sx * cr + 3 * sx, cy0 + sx * cr + 3); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#fff2cf'; ctx.strokeStyle = 'rgba(90,60,30,0.6)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(cx0 + sx * cr, cy0); ctx.lineTo(cx0, cy0 + sx * cr); ctx.lineTo(cx0 + sx * cr, cy0 + sx * cr); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // card housing for a lance emitter; same iris colours as the room emitters
  function housing(ctx, x, y, w, h, p, st) {
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; rr(ctx, x + 2, y + 5, w, h, 6); ctx.fill();
    ctx.fillStyle = p.side; rr(ctx, x, y + 3, w, h, 6); ctx.fill();
    ctx.fillStyle = p.top; rr(ctx, x, y, w, h, 6); ctx.fill();
    const cx = x + w / 2, cy = y + h / 2;
    ctx.strokeStyle = 'rgba(60,30,10,0.4)'; ctx.lineWidth = 1; ctx.beginPath();
    ctx.moveTo(x + 2, y + 2); ctx.lineTo(cx - 8, cy - 8); ctx.moveTo(x + w - 2, y + 2); ctx.lineTo(cx + 8, cy - 8); ctx.moveTo(x + 2, y + h - 2); ctx.lineTo(cx - 8, cy + 8); ctx.moveTo(x + w - 2, y + h - 2); ctx.lineTo(cx + 8, cy + 8); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,220,0.6)'; ctx.setLineDash([3, 3]); rr(ctx, x + 3, y + 3, w - 6, h - 6, 4); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#f3e8c9'; ctx.beginPath(); ctx.arc(cx, cy, 10, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(90,60,30,0.6)'; ctx.beginPath(); ctx.arc(cx, cy, 10, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#1b0e07'; ctx.beginPath(); ctx.arc(cx, cy, 7, 0, TAU); ctx.fill();
    const col = st === 2 ? '#ffffff' : st === 1 ? '#ffb347' : '#6b3a1e';
    if (st) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const gg = ctx.createRadialGradient(cx, cy, 1, cx, cy, 16); gg.addColorStop(0, col); gg.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, 16, 0, TAU); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(cx, cy, st ? 4 : 2.6, 0, TAU); ctx.fill();
  }

  function tube(ctx, tx, y0, p, rec) {
    const ty = y0 - 14 + rec;
    ctx.fillStyle = 'rgba(8,12,24,0.32)'; rr(ctx, tx - 6, ty + 4, 18, 28, 4); ctx.fill();
    ctx.fillStyle = '#f3e8c9'; rr(ctx, tx - 9, ty, 18, 28, 4); ctx.fill();
    ctx.save(); rr(ctx, tx - 9, ty, 18, 28, 4); ctx.clip();
    ctx.fillStyle = '#fffaf0'; ctx.fillRect(tx - 9, ty, 5, 28); ctx.fillStyle = '#d3c192'; ctx.fillRect(tx + 3, ty, 6, 28);
    ctx.strokeStyle = 'rgba(110,70,30,0.6)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let q = 0; q < 6; q++) { ctx.moveTo(tx - 9, ty + 6 + q * 6); ctx.lineTo(tx + 9, ty + q * 6 - 3); }
    ctx.stroke();
    ctx.fillStyle = p.acc; ctx.fillRect(tx - 9, ty + 20, 18, 4);
    ctx.restore();
    ctx.fillStyle = p.side; ctx.beginPath(); ctx.ellipse(tx, ty + 1, 10, 4.4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8d6a8'; ctx.beginPath(); ctx.ellipse(tx, ty + 1, 8.4, 3.4, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1b0e07'; ctx.beginPath(); ctx.ellipse(tx, ty + 1.4, 6.2, 2.3, 0, 0, TAU); ctx.fill();
  }
  function puff(ctx, tx, y, u) {
    ctx.save(); ctx.globalAlpha = 1 - u;
    ctx.fillStyle = '#f3e8c9'; ctx.beginPath(); ctx.arc(tx, y - 6 - 12 * u, 5 + 12 * u, 0, TAU); ctx.fill();
    for (let j = 0; j < 7; j++) {
      const a = -Math.PI / 2 + (hs(tx + j) - 0.5) * 2.2, v = 10 + hs(j * 3 + tx) * 26;
      ctx.save(); ctx.translate(tx + Math.cos(a) * v * u, y - 4 + Math.sin(a) * v * u + 10 * u * u); ctx.rotate(u * 6 + j);
      ctx.fillStyle = SCRAP[j % 5]; ctx.fillRect(-3, -2, 6, 4); ctx.restore();
    }
    ctx.restore();
  }

  function drawBoss(ctx, sim) {
    const ex = sim.exp, b = ex.boss;
    if (!b) return;
    const T = time(), p = BODY[b.variant] || BODY[0], dying = b.state === 'dying' || b.state === 'dead';
    const wake = b.state === 'dormant' ? 0 : b.state === 'wake' ? ease(b.wakeT / 150) : 1;
    const d = b.dieT || 0;
    const sink = b.state === 'dead' ? 34 : b.state === 'dying' ? ease(clamp((d - 470) / 150, 0, 1)) * 34 : 0;
    const jit = b.state === 'dying' && d < 470 ? Math.sin(d * 1.7) * 1.6 : b.hitT > 0 ? Math.sin(T * 2.4) * 1.2 : 0;
    ctx.save(); ctx.translate(jit, sink * 0.35 + (jit ? jit * 0.4 : 0));
    const x0 = FACE, y0 = 40, bw = W - x0, bh = H - 80;
    stamp(ctx, 'body' + b.variant, x0 - 40, y0 - 30, bw + 40, bh + 60, (c) => bodyArt(c, p, x0, y0, bw, bh));
    // panels; torn ones tear along their fold and show the pulp inside
    const tears = dying ? [clamp((d - 470) / 60, 0, 1), clamp((d - 300) / 60, 0, 1), clamp((d - 380) / 60, 0, 1), clamp((d - 490) / 60, 0, 1)] : [0, 0, 0, 0];
    const px = x0 + 16, pw = bw - 40, ph = 126;
    for (let i = 0; i < 4; i++) {
      if (tears[i] <= 0) continue;
      const py = y0 + 8 + i * 138, e = ease(tears[i]);
      ctx.fillStyle = '#4a2210'; rr(ctx, px, py, pw, ph, 6); ctx.fill();
      const gg = ctx.createRadialGradient(px + pw / 2, py + ph / 2, 4, px + pw / 2, py + ph / 2, pw * 0.5); gg.addColorStop(0, `rgba(240,130,50,${0.9 * e})`); gg.addColorStop(1, 'rgba(240,130,50,0)');
      ctx.fillStyle = gg; rr(ctx, px, py, pw, ph, 6); ctx.fill();
    }
    for (let i = 0; i < 4; i++) {
      const py = y0 + 8 + i * 138, key = 'pan' + b.variant + i;
      if (tears[i] > 0) tearPanel(ctx, p, i, tears[i], px, py, pw, ph, key);
      else stamp(ctx, key, px - 12, py - 12, pw + 28, ph + 34, (c) => panelArt(c, i, p, px, py, pw, ph));
    }
    // mortar tubes along the roof: rolled paper, scraps puff out when they fire
    const rec = [0, 0, 0, 0, 0], fire = [-1, -1, -1, -1, -1];
    for (const m of sim.mortars) if (m.owner === 9000 && m.t < 22) { const i = Math.round((m.x - (FACE + 60)) / 30); if (i >= 0 && i < 5) { fire[i] = m.t / 22; rec[i] = m.t < 8 ? 3 * (1 - m.t / 8) : 0; } }
    for (let i = 0; i < 5; i++) tube(ctx, FACE + 60 + i * 30, y0, p, rec[i]);
    for (let i = 0; i < 5; i++) if (fire[i] >= 0) puff(ctx, FACE + 60 + i * 30, y0 - 12, fire[i]);
    // side Lance housings
    let st = b.shots.length ? 1 : 0;
    if (st) for (const sh of b.shots) for (const bm of HZ().shotBeams(sh)) if (bm.s === 'fire') st = 2;
    for (const py of [y0 + 14, y0 + bh - 24]) housing(ctx, x0 - 16, py - 12, 30, 30, p, st);
    for (const v of b.vents) drawVent(ctx, b, v, p, wake);
    drawDrum(ctx, b, p, wake, dying);
    ctx.restore();
    // face-mounted muzzle of the beams
    for (const sh of b.shots) for (const bm of HZ().shotBeams(sh)) {
      if (bm.vertical) { if (bm.s !== 'done') { housing(ctx, bm.ex - 18, 8, 36, 30, p, bm.s === 'fire' ? 2 : 1); muzzle(ctx, bm.ex, 30, bm); } }
      else muzzle(ctx, FACE - 4, bm.ey, bm);
    }
  }
  function muzzle(ctx, x, y, bm) {
    if (bm.s === 'done') return;
    const hot = bm.s === 'fire' || bm.k > 0.6;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const rad = bm.s === 'fire' ? 30 : 6 + 22 * bm.k, g = ctx.createRadialGradient(x, y, 1, x, y, rad);
    g.addColorStop(0, bm.s === 'fire' ? 'rgba(255,255,255,0.95)' : 'rgba(255,230,160,0.9)'); g.addColorStop(0.5, hot ? 'rgba(255,90,50,0.55)' : 'rgba(255,170,60,0.4)'); g.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, TAU); ctx.fill(); ctx.restore();
  }

  // vent: card flaps hinged top and bottom fold back to show the glowing pulp
  function drawVent(ctx, b, v, p, wake) {
    const x = FACE - 14, w = 28, y0 = v.y0, y1 = v.y1, h = y1 - y0, mid = (y0 + y1) / 2, T = time(), d = b.dieT || 0;
    const blow = b.state === 'dying' || b.state === 'dead' ? ease(clamp((d - [60, 140, 220][v.id]) / 20, 0, 1)) : 0;
    const k = Math.max(ease(v.k || 0), blow), open = v.state === 'open';
    const age = T - (ventHit[v.id] === undefined ? -99 : ventHit[v.id]), hit = age >= 0 && age < 14 ? 1 - age / 14 : 0;
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; rr(ctx, x - 5, y0 - 1, w + 10, h + 10, 6); ctx.fill();
    ctx.fillStyle = p.side; rr(ctx, x - 4, y0 - 1, w + 8, h + 6, 6); ctx.fill();
    ctx.fillStyle = p.top; rr(ctx, x - 4, y0 - 4, w + 8, h + 8, 6); ctx.fill();
    ctx.fillStyle = '#2b140a'; rr(ctx, x, y0, w, h, 3); ctx.fill();
    const gl = ctx.createLinearGradient(x, 0, x + w, 0);
    gl.addColorStop(0, '#3a1608'); gl.addColorStop(0.5, k > 0.02 ? `rgb(${Math.round(120 + 135 * k)},${Math.round(40 + 90 * k)},30)` : '#241410'); gl.addColorStop(1, '#2a120a');
    ctx.fillStyle = gl; rr(ctx, x, y0, w, h, 3); ctx.fill();
    if (k > 0.3) {
      ctx.fillStyle = 'rgba(255,205,120,0.75)';
      for (let i = 0; i < 5; i++) { const yy = y1 - ((T * 0.5 + i * 17) % h); ctx.beginPath(); ctx.arc(x + w / 2 + Math.sin(T * 0.07 + i * 2) * 8, yy, 1.6 + (i % 3) * 0.6, 0, TAU); ctx.fill(); }
    }
    if (k > 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g2 = ctx.createRadialGradient(x + 2, mid, 2, x + 2, mid, 60); g2.addColorStop(0, `rgba(255,170,60,${0.5 * k})`); g2.addColorStop(1, 'rgba(255,100,30,0)'); ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(x + 2, mid, 60, 0, TAU); ctx.fill(); ctx.restore(); }
    // flaps
    const crumple = hit > 0 || blow > 0;
    const cover = clamp((1 - k) * (h / 2) + (hit > 0 ? 4 + 12 * hit : 0) + (blow > 0 ? 3 : 0), 0, h / 2);
    const flap = (hy, dir) => {
      if (k > 0.08) { ctx.fillStyle = p.side; ctx.fillRect(x - 3, dir > 0 ? hy - 5 * k : hy, w + 6, 5 * k); }
      if (cover < 0.5) return;
      const e = hy + dir * cover, ins = 2.5;
      ctx.fillStyle = hit > 0.5 ? '#fff6dc' : '#e8d6a8';
      ctx.beginPath(); ctx.moveTo(x - 3, hy); ctx.lineTo(x + w + 3, hy);
      if (crumple) { for (let j = 0; j <= 5; j++) ctx.lineTo(x + w + 3 - ins - (w + 6 - ins * 2) * j / 5, e + dir * (j % 2 ? -3 : 2) + (hs(j + (T >> 1) + hy) - 0.5) * 3); }
      else { ctx.lineTo(x + w + 3 - ins, e); ctx.lineTo(x - 3 + ins, e); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(110,70,30,0.35)'; ctx.lineWidth = 1;
      if (crumple) { ctx.beginPath(); ctx.moveTo(x, hy + dir * 2); ctx.lineTo(x + w * 0.6, hy + dir * cover * 0.8); ctx.moveTo(x + w, hy + dir * 3); ctx.lineTo(x + w * 0.3, hy + dir * cover * 0.7); ctx.stroke(); }
      else {
        ctx.beginPath(); for (let yy = hy + dir * 6; dir > 0 ? yy < e - 3 : yy > e + 3; yy += dir * 7) { ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); } ctx.stroke();
        ctx.fillStyle = 'rgba(90,60,30,0.3)'; ctx.fillRect(x - 3 + ins, dir > 0 ? e - 3 : e, w + 6 - ins * 2, 3);
        ctx.fillStyle = 'rgba(8,12,24,0.3)'; ctx.fillRect(x - 3 + ins, dir > 0 ? e : e - 3 - 4, w + 6 - ins * 2, 4);
      }
      ctx.strokeStyle = 'rgba(70,40,15,0.75)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 3, hy); ctx.lineTo(x + w + 3, hy); ctx.stroke();
    };
    flap(y0, 1); flap(y1, -1);
    if (k < 0.5 && cover > h / 2 - 1) {
      ctx.save(); ctx.globalAlpha = 1 - 2 * k;
      ctx.strokeStyle = 'rgba(70,40,15,0.8)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x - 3, mid); ctx.lineTo(x + w + 3, mid); ctx.stroke();
      ctx.fillStyle = 'rgba(8,12,24,0.3)'; rr(ctx, x + w / 2 - 8, mid - 6, 16, 16, 3); ctx.fill();
      ctx.fillStyle = p.acc; rr(ctx, x + w / 2 - 8, mid - 8, 16, 16, 3); ctx.fill();
      ctx.fillStyle = '#2b140a'; rr(ctx, x + w / 2 - 5, mid - 1.5, 10, 3, 1.5); ctx.fill();
      ctx.strokeStyle = 'rgba(255,246,220,0.7)'; ctx.lineWidth = 1; ctx.setLineDash([2, 2]); rr(ctx, x + w / 2 - 6, mid - 6, 12, 12, 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }
    if (hit > 0) { ctx.fillStyle = `rgba(255,250,225,${0.65 * hit})`; rr(ctx, x - 4, y0 - 4, w + 8, h + 8, 6); ctx.fill(); }
    // chevrons pointing at an open vent; two punched dots for the damage it can still take
    if (open || v.state === 'opening') {
      ctx.fillStyle = `rgba(255,246,220,${0.6 + 0.4 * Math.sin(T * 0.3)})`; ctx.strokeStyle = 'rgba(60,30,10,0.8)'; ctx.lineWidth = 1.2;
      for (let i = 0; i < 2; i++) { const cy = mid - 6 + i * 12, ox = x - 14 - ((T >> 2) % 3) * 3; ctx.beginPath(); ctx.moveTo(ox, cy - 6); ctx.lineTo(ox + 10, cy); ctx.lineTo(ox, cy + 6); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
    for (let i = 0; i < EX.BOSS.cap; i++) {
      const lit = open && i >= v.taken, cy = mid - 6 + i * 12;
      ctx.fillStyle = lit ? '#fffaf0' : '#3a2410'; ctx.beginPath(); ctx.arc(x + w + 9, cy, 4.2, 0, TAU); ctx.fill();
      if (lit) { ctx.fillStyle = '#8be36a'; ctx.beginPath(); ctx.arc(x + w + 9, cy, 3, 0, TAU); ctx.fill(); }
    }
    void wake;
  }

  // zig-zag tooth, folded down its middle
  function tooth(ctx, cx, by, hw, ay, fl, fr) {
    ctx.fillStyle = fl; ctx.beginPath(); ctx.moveTo(cx - hw, by); ctx.lineTo(cx, ay); ctx.lineTo(cx, by); ctx.closePath(); ctx.fill();
    ctx.fillStyle = fr; ctx.beginPath(); ctx.moveTo(cx, by); ctx.lineTo(cx, ay); ctx.lineTo(cx + hw, by); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,30,10,0.65)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx - hw, by); ctx.lineTo(cx, ay); ctx.lineTo(cx + hw, by); ctx.stroke();
  }
  function scallop(ctx, x, y, r0, n, fill) {
    ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(x + r0, y);
    for (let i = 0; i < n; i++) { const am = (i + 0.5) / n * TAU, a1 = (i + 1) / n * TAU; ctx.quadraticCurveTo(x + Math.cos(am) * (r0 + 11), y + Math.sin(am) * (r0 + 11), x + Math.cos(a1) * r0, y + Math.sin(a1) * r0); }
    ctx.closePath(); ctx.fill();
  }
  // torn strips, curls and confetti streaming in towards the maw
  function scraps(ctx, x, y, r, T, sk) {
    for (let i = 0; i < 44; i++) {
      const s = i * 1.7 + 0.3, a0 = Math.PI + (hs(s) - 0.5) * 3.5, u = (T * 0.006 * (0.8 + hs(s + 1) * 0.6) * sk + hs(s + 2)) % 1;
      const dist = r + 12 + 320 * Math.pow(1 - u, 1.6), a = a0 + (1 - u) * 0.6;
      const al = clamp(u * 8, 0, 1) * clamp((dist - r - 8) / 18, 0, 1);
      if (al <= 0.02) continue;
      ctx.save(); ctx.translate(x + Math.cos(a) * dist, y + Math.sin(a) * dist); ctx.rotate(a + Math.PI + Math.sin(T * 0.15 + i) * 0.25); ctx.globalAlpha = al;
      const kind = i % 7 === 0 ? 2 : i % 4 === 3 ? 1 : 0, c = SCRAP[i % 5];
      if (kind === 0) {
        const L = 22 + hs(s + 3) * 20, wd = 6;
        ctx.fillStyle = c; ctx.strokeStyle = 'rgba(70,40,15,0.55)'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(-L / 2, -wd / 2); ctx.lineTo(L / 2, -wd / 2); ctx.lineTo(L / 2, wd / 2); ctx.lineTo(-L / 2, wd / 2); ctx.lineTo(-L / 2 + 3, wd * 0.15); ctx.lineTo(-L / 2, -wd * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (kind === 1) { ctx.rotate(T * 0.2 + i); ctx.fillStyle = c; ctx.fillRect(-3.5, -3, 7, 5.5); }
      else { ctx.strokeStyle = c; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, 5, 0.3, TAU * 0.8); ctx.stroke(); ctx.strokeStyle = 'rgba(70,40,15,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(0, 0, 6.2, 0.3, TAU * 0.8); ctx.stroke(); }
      ctx.restore();
    }
  }

  // intake: scalloped card collar round a slot, two counter-rolling card rollers whose folded teeth mesh in the middle
  function drawDrum(ctx, b, p, wake, dying) {
    const x = DR.x, y = DR.y - 3, r = DR.r, T = time(), d = b.dieT || 0, sucking = b.suck > 0 && !dying, s = 8, pitch = 15;
    if (sucking) scraps(ctx, x, DR.y, r, T, b.suck);
    ctx.fillStyle = 'rgba(8,12,24,0.42)'; ctx.beginPath(); ctx.arc(x + 4, y + 8, r + 12, 0, TAU); ctx.fill();
    scallop(ctx, x, y + 3, r + 4, 22, p.side);
    scallop(ctx, x, y, r + 4, 22, '#f3e8c9');
    ctx.lineWidth = 4; ctx.strokeStyle = p.acc; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -b.drum * 50; ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(90,60,30,0.7)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, r + 8, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#1b0e07'; ctx.beginPath(); ctx.arc(x, y, r - 2, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(x, y); ctx.beginPath(); ctx.arc(0, 0, r - 3, 0, TAU); ctx.clip();
    // pulp glow far down the slot
    const gw = ctx.createRadialGradient(0, 0, 1, 0, 0, 34); gw.addColorStop(0, `rgba(220,100,30,${dying ? 0.8 : sucking ? 0.55 : 0.3})`); gw.addColorStop(1, 'rgba(220,100,30,0)');
    ctx.fillStyle = gw; ctx.fillRect(-r, -r, r * 2, r * 2);
    const phase = b.drum * 4 + (dying ? Math.sin(d * 1.9) * 0.4 * clamp(d / 30, 0, 1) : 0);
    for (const side of [-1, 1]) {
      // roller body
      ctx.fillStyle = side < 0 ? '#a97a46' : '#9d713f'; ctx.fillRect(-r, side < 0 ? -r : s, r * 2, r - s);
      ctx.fillStyle = 'rgba(40,20,5,0.28)'; ctx.fillRect(-r, side < 0 ? -r : r - 12, r * 2, 12);
      ctx.fillStyle = 'rgba(255,240,200,0.14)'; ctx.fillRect(-r, side * 18 - 4, r * 2, 8);
      ctx.strokeStyle = 'rgba(60,30,10,0.18)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let q = s + 4; q < r; q += 5) { ctx.moveTo(-r, side * q); ctx.lineTo(r, side * q); }
      ctx.stroke();
      // scrolling zig-zag belt
      const off = (((side * b.drum * 9) % 12) + 12) % 12;
      for (let q = 0; q < r / 6 + 3; q++) { const cx = -r - 12 + q * 12 + off; tooth(ctx, cx, side * 32, 6, side * 23, q % 3 ? '#f3e8c9' : '#f08a6c', q % 3 ? '#d8c28f' : '#d4573e'); }
    }
    // paper being dragged into the slot
    const flow = dying ? d * 0.3 : T * (sucking ? 3.2 : 1.1);
    ctx.lineCap = 'butt';
    const paths = [[-r - 4, -14, -r * 0.45, -18, -4, -1, '#fffaf0'], [-r - 4, 13, -r * 0.5, 18, -6, 2, '#e2674f'], [-r - 4, 0, -r * 0.5, -3, 4, 0, '#f0c987']];
    paths.forEach((q, i) => {
      ctx.setLineDash([16, 22]); ctx.lineDashOffset = -(flow + i * 13);
      ctx.strokeStyle = 'rgba(30,12,4,0.45)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(q[0], q[1] + 1.5); ctx.quadraticCurveTo(q[2], q[3] + 1.5, q[4], q[5] + 1.5); ctx.stroke();
      ctx.strokeStyle = q[6]; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.quadraticCurveTo(q[2], q[3], q[4], q[5]); ctx.stroke();
    });
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
    // meshing teeth; pumping with the roller phase, shed when it jams
    const fly = [];
    for (const side of [-1, 1]) {
      for (let kx = 0; kx < Math.ceil(r * 2 / pitch) + 2; kx++) {
        const cx = -r - pitch / 2 + kx * pitch + (side > 0 ? pitch / 2 : 0), id = kx + (side > 0 ? 40 : 0);
        const len = 12 + 6.5 * Math.sin(phase + kx * 0.8 + (side > 0 ? 2.6 : 0)), ts = 70 + hs(id * 3.1) * 330;
        const fl = id % 3 ? '#f3e8c9' : '#f08a6c', fr = id % 3 ? '#d8c28f' : '#d4573e';
        if (dying && d > ts) { fly.push([cx, side * (s + 2), side, id, d - ts, fl, fr]); continue; }
        tooth(ctx, cx, side * (s + 2), pitch / 2 - 0.5, side * (s + 2 - len), fl, fr);
      }
    }
    if (dying && d > 100) {
      const a = clamp((d - 100) / 40, 0, 1); ctx.globalAlpha = a; ctx.fillStyle = '#f3e8c9'; ctx.strokeStyle = 'rgba(60,30,10,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); for (let j = 0; j < 9; j++) { const rad = 6 + hs(j + 20) * 6, an = j / 9 * TAU; if (!j) ctx.moveTo(Math.cos(an) * rad, Math.sin(an) * rad); else ctx.lineTo(Math.cos(an) * rad, Math.sin(an) * rad); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(4, 3); ctx.moveTo(-2, 5); ctx.lineTo(5, -3); ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(90,60,30,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r - 2, 0, TAU); ctx.stroke();
    if (dying && d > 180) {
      const g = clamp((d - 180) / 100, 0, 1);
      for (let j = 0; j < 4; j++) {
        const a = hs(j + 5) * TAU, c = Math.cos(a), sn = Math.sin(a); ctx.strokeStyle = '#fff6dc'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + c * (r - 2), y + sn * (r - 2));
        for (let q = 1; q <= 4; q++) { const rad = r - 2 + 3 * q * g; ctx.lineTo(x + c * rad - sn * (q % 2 ? 3 : -3), y + sn * rad + c * (q % 2 ? 3 : -3)); }
        ctx.stroke();
      }
    }
    for (const [cx, by, side, id, t, fl, fr] of fly) {
      if (t > 70) continue;
      const a = Math.atan2(by * side, cx) + (hs(id) - 0.5) * 1.4, v = 2.4 + hs(id + 1) * 2.2;
      ctx.save(); ctx.globalAlpha = 1 - t / 70; ctx.translate(x + cx + Math.cos(a) * v * t, y + by + Math.sin(a) * v * t + 0.02 * t * t); ctx.rotate(t * 0.25 * (hs(id + 2) < 0.5 ? -1 : 1));
      tooth(ctx, 0, 0, 7, -12 * side, fl, fr); ctx.restore();
    }
    void wake;
  }

  // shells in flight in the next room, rings, boss beams
  function drawBossAbove(ctx, sim) {
    const b = sim.exp.boss;
    if (!b) return;
    const T = time();
    for (const sh of b.shots) {
      for (const bm of HZ().shotBeams(sh)) {
        const r = bm.rect, vertical = !!bm.vertical;
        if (bm.s === 'charge') {
          const hot = bm.k > 0.6;
          ctx.fillStyle = `rgba(255,${hot ? 80 : 180},60,${0.04 + 0.1 * bm.k})`; ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
          warnLine(ctx, r, bm.k, hot, T);
        } else if (bm.s === 'fire') {
          const u = clamp(bm.k, 0, 1) * G.fire, env = Math.min(1, (u + 1) / 4) * Math.min(1, (G.fire - u) / 12);
          lance(ctx, r, Math.max(0.2, env), vertical, T, sh.id + (bm.id % 7));
        }
      }
      // the sweep's destination, so the player can read where it stops
      if (sh.kind === 'sweep' && sh.t < G.charge) { ctx.save(); ctx.strokeStyle = 'rgba(255,200,120,0.4)'; ctx.setLineDash([4, 8]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(60, sh.y1); ctx.lineTo(FACE, sh.y1); ctx.stroke(); ctx.restore(); }
    }
    // safe lane indicator between band beams
    for (const sh of b.shots) if (sh.kind === 'band' && sh.t < G.charge + 72 + G.fire) {
      ctx.save(); ctx.strokeStyle = 'rgba(139,227,106,0.55)'; ctx.setLineDash([10, 8]); ctx.lineWidth = 2; ctx.lineDashOffset = -T;
      for (const y of [sh.c - 64, sh.c + 64]) { ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(FACE, y); ctx.stroke(); }
      ctx.fillStyle = 'rgba(139,227,106,0.08)'; ctx.fillRect(40, sh.c - 64, FACE - 40, 128); ctx.restore();
    }
    for (const g of b.rings) {
      const a = clamp(1 - (g.r - 70) / 700, 0.25, 1);
      ctx.save(); ctx.lineWidth = EX.BOSS.ring.band; ctx.lineCap = 'butt';
      // draw the ring as arcs between the gaps
      const gaps = g.gaps.map((q) => ((q % TAU) + TAU) % TAU).sort((u, v) => u - v), hg = EX.BOSS.ring.gap / 2;
      for (let i = 0; i < gaps.length; i++) {
        const s = gaps[i] + hg, e = (i + 1 < gaps.length ? gaps[i + 1] : gaps[0] + TAU) - hg;
        ctx.strokeStyle = `rgba(255,120,60,${0.35 * a})`; ctx.lineWidth = EX.BOSS.ring.band + 10; ctx.beginPath(); ctx.arc(DR.x, DR.y, g.r, s, e); ctx.stroke();
        ctx.strokeStyle = `rgba(255,236,180,${0.95 * a})`; ctx.lineWidth = EX.BOSS.ring.band; ctx.beginPath(); ctx.arc(DR.x, DR.y, g.r, s, e); ctx.stroke();
        for (let q = 0; q < 14; q++) { const aa = s + (e - s) * (q + 0.5) / 14; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(DR.x + Math.cos(aa) * g.r, DR.y + Math.sin(aa) * g.r, 3, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
    }
  }

  // ---------- passes called from render.js ----------
  function drawWalls(ctx, sim) {
    const ex = sim.exp, D = sim.palette || RY.DISTRICTS[0];
    drawProof(ctx, sim);
    if (ex.back) shutter(ctx, ex.back.cells, ex.back.side, ease(clamp(ex.back.t / 30, 0, 1)), { a: '#7d8099', b: '#6b6e88', lamp: null });
    if (ex.shut) {
      const s = ex.shut, k = s.state === 'closed' ? 1 : s.state === 'opening' ? 1 - ease(s.t / 40) : 0;
      if (k > 0) shutter(ctx, s.cells, s.side, k, { a: '#f3e8c9', b: D.brk || '#e2674f', lamp: s.state === 'closed' ? 'rgb(255,80,60)' : 'rgb(120,230,110)' });
      else {
        for (const c of s.cells) { ctx.fillStyle = 'rgba(120,230,110,0.5)'; ctx.beginPath(); ctx.arc((c[0] + 0.5) * CELL, (c[1] + 0.5) * CELL, 4, 0, TAU); ctx.fill(); }
      }
    }
    drawSliders(ctx, sim);
    eachView(sim, (r, st) => r.drawWalls && r.drawWalls(ctx, sim, st));
    const bv = bossView(sim);
    if (bv) { if (bv.drawBoss) bv.drawBoss(ctx, sim, ex.boss); } else drawBoss(ctx, sim);
    for (const g of ex.gates.concat(ex.carry)) drawEmitter(ctx, g, ex.clock);
    for (const b of ex.barrels) if (b.alive) drawBarrel(ctx, b);
    for (const k of ex.pickups) if (!k.taken) drawPickup(ctx, k);
  }
  function drawAbove(ctx, sim) {
    drawGateBeams(ctx, sim);
    const bv = bossView(sim);
    if (bv) { if (bv.drawBossAbove) bv.drawBossAbove(ctx, sim, sim.exp.boss); } else drawBossAbove(ctx, sim);
    eachView(sim, (r, st) => r.drawAbove && r.drawAbove(ctx, sim, st));
  }
  // last world pass, over tanks, shells and particles: darkness, fog (sim.player is the local viewer, also on a co-op guest)
  function drawMask(ctx, sim) { eachView(sim, (r, st) => r.drawMask && r.drawMask(ctx, sim, st)); }
  // screen layer over the HUD strip, under banners
  function drawHud(ctx, sim) {
    eachView(sim, (r, st) => r.drawHud && r.drawHud(ctx, sim, st));
    const bv = bossView(sim);
    if (bv && bv.drawBossHud) bv.drawBossHud(ctx, sim, sim.exp.boss);
  }
  function reset() { for (const m of M().list()) { const r = M().view(m.id); if (r && r.reset) r.reset(); } }

  // timers for the HUD
  function timers(p) {
    const out = [];
    if (!p || !p.pu) return out;
    for (const k of ['triple', 'shield', 'speed', 'ric']) if (p.pu[k] > 0) out.push({ kind: k, name: PU_NAME[k], color: PU[k], f: p.pu[k] / EX.PICK.dur, s: p.pu[k] / 60 });
    return out;
  }

  RY.RenderExp = { consume, update, drawFloor, drawWalls, drawAbove, drawMask, drawHud, reset, timers, drawPickupIcon: drawPickup, PU, PU_NAME, fx: { dots, smokes, bloom, shock, embers, chunks, flash, scorch, shake } };
})();
