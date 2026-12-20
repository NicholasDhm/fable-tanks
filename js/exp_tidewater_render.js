(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render, TW = () => RY.Tidewater, RSB = () => RY.RenderSB;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const time = () => R().fx.time;
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

  // Render half of Tidewater Basin: wet sand-and-teal paper floor with a moving sheen, barnacled driftwood-card walls, tide pools,
  // sand-planks that crack, fall into the water and wash back (a filling outline), rusted rails with the blade's path glowing ahead,
  // brass levers, and the Sailback drawn by js/render_sailback.js.
  const K = {
    sand: '#cdbb8a', sandL: '#e2d2a2', sandD: '#a8955f', seam: 'rgba(80,60,30,0.45)', water: '#2f7f86', waterD: '#1d5960', foam: 'rgba(230,250,240,',
    rust: '#8a4a26', rustL: '#b8693a', rustD: '#5a2e18', steel: '#c9d2d4', steelD: '#7d898c', brass: '#c99a3e', brassL: '#f1d27a', hot: '255,90,60', barn: '#e9e3cf', barnD: '#9d9682'
  };
  const at = (k) => [k % COLS, (k / COLS) | 0];

  // ---------- offscreen grain ----------
  let grain = null;
  function grainLayer() {
    if (grain !== null) return grain;
    grain = false;
    if (typeof document === 'undefined' || !document.createElement) return grain;
    const c = document.createElement('canvas');
    if (!c || !c.getContext) return grain;
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    if (!g) return grain;
    for (let i = 0; i < 700; i++) {
      const x = hash(i, 1) * W, y = hash(i, 2) * H;
      g.fillStyle = i % 4 ? 'rgba(250,240,200,0.07)' : 'rgba(20,70,70,0.08)';
      g.fillRect(x, y, 1 + hash(i, 3) * 2, 1 + hash(i, 4) * 1.5);
    }
    // ripple marks left by the tide
    g.strokeStyle = 'rgba(40,90,90,0.07)'; g.lineWidth = 2;
    for (let y = 30; y < H; y += 26) { g.beginPath(); for (let x = 0; x <= W; x += 20) g.lineTo(x, y + Math.sin(x * 0.03 + y) * 4); g.stroke(); }
    grain = c;
    return grain;
  }

  function water(ctx, x, y, k, T) {
    const g = ctx.createLinearGradient(x, y, x, y + CELL);
    g.addColorStop(0, K.water); g.addColorStop(1, K.waterD);
    ctx.fillStyle = g; ctx.fillRect(x, y, CELL, CELL);
    ctx.strokeStyle = K.foam + '0.22)'; ctx.lineWidth = 1.2;
    for (let j = 0; j < 2; j++) {
      const o = ((T * 0.4 + hash(k, j) * 40) % CELL);
      ctx.beginPath(); ctx.moveTo(x + 4, y + o); ctx.quadraticCurveTo(x + CELL / 2, y + o - 3, x + CELL - 4, y + o); ctx.stroke();
    }
  }
  function plank(ctx, x, y, k, crackK, T) {
    const j = crackK > 0 ? (Math.sin(T * 1.7 + k) * crackK * 1.2) : 0;
    ctx.save(); ctx.translate(j, 0);
    ctx.fillStyle = 'rgba(30,50,40,0.25)'; ctx.fillRect(x + 1, y + 3, CELL - 2, CELL - 2);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i === 1 ? K.sand : (hash(k, i) > 0.5 ? K.sandL : '#d7c695');
      ctx.fillRect(x + 1, y + 1 + i * 13, CELL - 2, 12);
      ctx.fillStyle = K.seam; ctx.fillRect(x + 1, y + 12 + i * 13, CELL - 2, 1);
    }
    ctx.fillStyle = K.rustD;
    for (const [ox, oy] of [[5, 6], [CELL - 6, 6], [5, CELL - 7], [CELL - 6, CELL - 7]]) ctx.fillRect(x + ox - 1, y + oy - 1, 2, 2);
    if (crackK > 0) {
      // cracks spread from the middle as the plank gives
      ctx.strokeStyle = `rgba(60,35,15,${0.5 + 0.5 * crackK})`; ctx.lineWidth = 1.4;
      const n = 2 + Math.floor(crackK * 5), cx = x + CELL / 2, cy = y + CELL / 2;
      for (let i = 0; i < n; i++) {
        const a = hash(k, i + 9) * TAU, l = (8 + hash(k, i + 20) * 12) * (0.4 + crackK * 0.6);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a + 0.3) * l * 0.5, cy + Math.sin(a + 0.3) * l * 0.5); ctx.lineTo(cx + Math.cos(a) * l, cy + Math.sin(a) * l); ctx.stroke();
      }
      ctx.fillStyle = `rgba(${K.hot},${0.12 * crackK})`; ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
    }
    ctx.restore();
  }
  // a gone plank refills: its outline traces round as the sand washes back
  function fillOutline(ctx, x, y, k) {
    const per = 4 * (CELL - 6), d = per * clamp(k, 0, 1);
    ctx.save(); ctx.strokeStyle = 'rgba(240,226,180,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([5, 3]);
    ctx.beginPath(); ctx.moveTo(x + 3, y + 3);
    const pts = [[x + CELL - 3, y + 3], [x + CELL - 3, y + CELL - 3], [x + 3, y + CELL - 3], [x + 3, y + 3]];
    let left = d, px = x + 3, py = y + 3;
    for (const [qx, qy] of pts) {
      const l = Math.hypot(qx - px, qy - py);
      if (left >= l) { ctx.lineTo(qx, qy); left -= l; px = qx; py = qy; }
      else { ctx.lineTo(px + (qx - px) * left / l, py + (qy - py) * left / l); break; }
    }
    ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = `rgba(205,187,138,${0.35 * k})`; ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
    ctx.restore();
  }

  function rail(ctx, w, on) {
    const p = w.pts;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(20,30,30,0.3)'; ctx.lineWidth = 12; ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y + 2) : ctx.moveTo(x, y + 2))); ctx.stroke();
    // sleepers
    for (let k = 1; k < p.length; k++) {
      const [ax, ay] = p[k - 1], [bx, by] = p[k], l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / (l || 1), ny = (bx - ax) / (l || 1);
      for (let s = 0; s <= l; s += 12) {
        const x = ax + (bx - ax) * s / (l || 1), y = ay + (by - ay) * s / (l || 1);
        ctx.strokeStyle = '#6b4a30'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - nx * 9, y - ny * 9); ctx.lineTo(x + nx * 9, y + ny * 9); ctx.stroke();
      }
    }
    for (const off of [-5, 5]) {
      ctx.strokeStyle = on ? K.rustL : K.rust; ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let k = 0; k < p.length; k++) {
        const a = p[Math.max(0, k - 1)], b = p[Math.min(p.length - 1, k + (k ? 0 : 1))], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
        const x = p[k][0] + nx * off, y = p[k][1] + ny * off;
        if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    // end stops
    for (const [x, y] of [p[0], p[p.length - 1]]) { ctx.fillStyle = K.rustD; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  // the blade's coming path: bright where it will be soon, fading further out
  function path(ctx, w) {
    if (!w.fut.length) return;
    ctx.save();
    for (let j = w.fut.length - 1; j >= 0; j--) {
      const [x, y] = w.fut[j], a = 0.5 * (1 - j / w.fut.length);
      ctx.fillStyle = `rgba(${K.hot},${a})`; ctx.beginPath(); ctx.arc(x, y, 6 + 6 * (1 - j / w.fut.length), 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
  function station(ctx, w) {
    if (w.mode !== 'station' || w.waitT <= 0) return;
    const k = clamp(w.waitT / w.wait, 0, 1), hot = w.waitT <= TW().TD.saw.warn;
    ctx.save();
    ctx.strokeStyle = hot ? `rgba(${K.hot},0.9)` : 'rgba(240,226,180,0.7)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(w.x, w.y, 22, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
    // which way it goes next
    const q = TW().xyAt(w, w.s + w.dir * 30), dx = q[0] - w.x, dy = q[1] - w.y, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    const bx = w.x + ux * 30, by = w.y + uy * 30;
    ctx.fillStyle = hot ? `rgba(${K.hot},0.95)` : 'rgba(240,226,180,0.85)';
    ctx.beginPath(); ctx.moveTo(bx + ux * 8, by + uy * 8); ctx.lineTo(bx - uy * 6, by + ux * 6); ctx.lineTo(bx + uy * 6, by - ux * 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function lever(ctx, w, T) {
    const s = w.sw;
    if (!s) return;
    ctx.save(); ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(20,30,30,0.35)'; ctx.beginPath(); ctx.ellipse(0, 3, 13, 8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = K.brass; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill();
    ctx.fillStyle = K.brassL; ctx.beginPath(); ctx.arc(-2, -2, 6, 0, TAU); ctx.fill();
    ctx.rotate(w.dir > 0 ? -0.6 : 0.6);
    ctx.strokeStyle = '#3a2a14'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -15); ctx.stroke();
    ctx.fillStyle = s.cool > 0 ? '#ff8a5a' : '#d0432a'; ctx.beginPath(); ctx.arc(0, -15, 4, 0, TAU); ctx.fill();
    ctx.restore();
    if (s.cool <= 0 && w.waitT > 0) { ctx.strokeStyle = `rgba(241,210,122,${0.4 + 0.3 * Math.sin(T * 0.15)})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(s.x, s.y, 16, 0, TAU); ctx.stroke(); }
  }
  function blade(ctx, w, on) {
    const r = TW().TD.saw.r;
    ctx.save(); ctx.translate(w.x, w.y);
    ctx.fillStyle = 'rgba(10,20,20,0.35)'; ctx.beginPath(); ctx.arc(2, 3, r + 2, 0, TAU); ctx.fill();
    ctx.rotate(w.spin);
    ctx.fillStyle = on ? K.steel : K.steelD; ctx.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, rr = i % 2 ? r : r + 4; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#4c5658'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = K.rust; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r - 4, 0.2, 1.4); ctx.stroke();
    ctx.restore();
    if (on && w.waitT <= 0) { ctx.strokeStyle = 'rgba(255,240,200,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(w.x, w.y, r + 7, w.spin, w.spin + 1.2); ctx.stroke(); }
  }

  const falls = [];
  let flood = 0, floodOn = 0;
  RY.ExpMods.render('tidewater', {
    consume(e, sim) {
      const fx = FX();
      if (e.type.startsWith('expTidewaterSb')) { const b = sim.exp && sim.exp.boss; if (b && b.sb) RSB().consume(e, sim, b.sb); return; }
      switch (e.type) {
        case 'expTidewaterCrack': fx.dots(e.x, e.y, 5, '#e2d2a2', 1.4, 14); break;
        case 'expTidewaterFall': fx.chunks(e.x, e.y, 6, 2.2, ['#cdbb8a', '#e2d2a2', '#a8955f']); fx.dots(e.x, e.y, 10, '#d8f4ee', 2.4, 18); break;
        case 'expTidewaterBreak': fx.shake(6); for (const k of e.ks) { const [cx, cy] = at(k); fx.chunks((cx + 0.5) * CELL, (cy + 0.5) * CELL, 2, 2.4, ['#cdbb8a', '#a8955f']); } fx.shock(e.x, e.y, 90, '216,244,238', 20); break;
        case 'expTidewaterFill': { const [cx, cy] = at(e.k); fx.dots((cx + 0.5) * CELL, (cy + 0.5) * CELL, 4, '#e2d2a2', 1, 12); break; }
        case 'expTidewaterDrop': falls.push({ x: e.x, y: e.y, color: e.color || '#e2674f', t: 0 }); fx.dots(e.x, e.y, 12, '#d8f4ee', 2.6, 20); break;
        case 'expTidewaterSplash': fx.dots(e.x, e.y, 6, '#d8f4ee', 1.6, 14); break;
        case 'expTidewaterCut': fx.shake(5); fx.dots(e.x, e.y, 16, '#ffd36a', 4, 16); fx.flash(e.x, e.y, 22); break;
        case 'expTidewaterSpark': fx.dots(e.x, e.y, 8, '#ffe08a', 3.4, 10); break;
        case 'expTidewaterSwitch': fx.flash(e.x, e.y, 16); fx.dots(e.x, e.y, 6, '#f1d27a', 1.8, 12); break;
        case 'expTidewaterDepart': fx.dots(e.x, e.y, 4, '#ff8a5a', 1.4, 10); break;
        case 'expTidewaterTide': flood = 1; floodOn = e.on ? 1 : 0; fx.shake(e.on ? 5 : 3); break;
        case 'expTidewaterSaws': fx.shake(3); break;
        case 'expBossBreak': fx.shake(10); fx.bloom(e.x, e.y, 120, 26); fx.chunks(e.x, e.y, 14, 3.4, ['#e9d99a', '#2f7f86', '#d8f4ee']); { const b = sim.exp && sim.exp.boss; if (b && b.sb) RSB().consume(e, sim, b.sb); } break;
        case 'expBossPhase': { const b = sim.exp && sim.exp.boss; if (b && b.sb) RSB().consume(e, sim, b.sb); } break;
        default: break;
      }
    },
    update(sim, st) {
      for (const f of falls) f.t++;
      while (falls.length && falls[0].t > 50) falls.shift();
      if (flood > 0) {
        if (floodOn) for (let i = 0; i < 3; i++) { const s = Math.floor(Math.random() * 4), u = Math.random(); FX().dots(s < 2 ? CELL * 1.5 + u * (W - 3 * CELL) : (s === 2 ? CELL * 1.5 : W - CELL * 1.5), s === 0 ? CELL * 1.5 : s === 1 ? H - CELL * 1.5 : CELL * 1.5 + u * (H - 3 * CELL), 1, '#d8f4ee', 1.4, 18); }
        flood = Math.max(0, flood - 1 / 90);
      }
      if (st && st.sawOn && sim.exp.clock % 3 === 0) for (const w of st.saws) if (w.waitT <= 0) FX().dots(w.x, w.y, 1, '#ffe08a', 2.4, 8);
    },
    drawFloor(ctx, sim, st) {
      if (!st) return;
      const T = time(), TD = TW().TD, g = grainLayer();
      if (g) ctx.drawImage(g, 0, 0);
      // a wet sheen sweeping slowly across the basin
      ctx.save();
      const sx = ((T * 1.2) % (W + 600)) - 300, sh = ctx.createLinearGradient(sx - 160, 0, sx + 160, H);
      sh.addColorStop(0, 'rgba(220,250,245,0)'); sh.addColorStop(0.5, 'rgba(220,250,245,0.07)'); sh.addColorStop(1, 'rgba(220,250,245,0)');
      ctx.fillStyle = sh; ctx.fillRect(0, 0, W, H);
      ctx.restore();
      // tide pools and fallen planks are water
      for (const k of st.pools) { const [cx, cy] = at(k); if (sim.grid[cy][cx] === TT.PIT) water(ctx, cx * CELL, cy * CELL, k, T); }
      for (let k = 0; k < st.kind.length; k++) {
        if (!st.kind[k]) continue;
        const [cx, cy] = at(k), x = cx * CELL, y = cy * CELL;
        if (st.state[k] === 2) { water(ctx, x, y, k, T); if (st.tt[k] <= TD.fill) fillOutline(ctx, x, y, 1 - st.tt[k] / TD.fill); }
        else if (st.kind[k] === 1) plank(ctx, x, y, k, st.state[k] === 1 ? 1 - st.tt[k] / TD.crack : 0, T);
      }
      // the tide's edge foam while it comes in
      if (st.tide) {
        ctx.save(); ctx.strokeStyle = K.foam + (0.25 + 0.15 * Math.sin(T * 0.06)) + ')'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -T * 0.5;
        ctx.strokeRect(CELL * 2 + 2, CELL * 2 + 2, W - CELL * 4 - 4, H - CELL * 4 - 4); ctx.setLineDash([]); ctx.restore();
      }
      for (const w of st.saws) rail(ctx, w, st.sawOn);
      if (st.sawOn) for (const w of st.saws) path(ctx, w);
      for (const w of st.saws) lever(ctx, w, T);
      for (const f of falls) {
        const k = f.t / 50;
        ctx.save(); ctx.globalAlpha = 1 - k; ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(f.x, f.y, 14 * (1 - k * 0.8), 0, TAU); ctx.fill();
        ctx.strokeStyle = K.foam + '0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(f.x, f.y, 10 + k * 26, 0, TAU); ctx.stroke(); ctx.restore();
      }
      if (flood > 0) { ctx.fillStyle = `rgba(47,127,134,${0.18 * flood})`; ctx.fillRect(0, 0, W, H); }
    },
    // barnacles crusted along the driftwood walls
    drawWalls(ctx, sim) {
      for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
        if (sim.grid[cy][cx] !== TT.WALL) continue;
        const n = Math.floor(hash(cx, cy) * 3);
        for (let i = 0; i < n; i++) {
          const x = cx * CELL + 6 + hash(cx + i, cy * 3) * (CELL - 12), y = cy * CELL + 4 + hash(cx * 5, cy + i) * 12, r = 2 + hash(i, cx + cy) * 2.5;
          ctx.fillStyle = K.barnD; ctx.beginPath(); ctx.arc(x, y + 1, r + 0.8, 0, TAU); ctx.fill();
          ctx.fillStyle = K.barn; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
          ctx.fillStyle = '#5a5246'; ctx.beginPath(); ctx.arc(x, y, r * 0.35, 0, TAU); ctx.fill();
        }
      }
    },
    drawAbove(ctx, sim, st) {
      if (!st) return;
      for (const w of st.saws) { blade(ctx, w, st.sawOn); if (st.sawOn) station(ctx, w); }
    },
    reset() { falls.length = 0; flood = 0; },

    // ---------- the boss: js/render_sailback.js draws the creature ----------
    drawBoss(ctx, sim, b) { if (b.sb) RSB().drawFloor(ctx, sim, b.sb); },
    drawBossAbove(ctx, sim, b) { if (b.sb) RSB().drawAbove(ctx, sim, b.sb, b.bones); },
    bossUpdate(sim, b) { if (b.sb) RSB().update(sim, b.sb); }
  });
})();
