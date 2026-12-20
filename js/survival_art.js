(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, SV = RY.SV, TAU = Math.PI * 2;
  const K = { ink: '#141b2b', coral: '#f26b3a', coralD: '#b8431d', cream: '#f3e8c9', creamD: '#cdbf96', teal: '#2fa3a0', tealL: '#6fb7a8', gold: '#e8b923', sky: '#9fb8e8' };
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const ease = (x) => 1 - Math.pow(1 - clamp01(x), 3);
  const hash = (i, s) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };
  const rr = (ctx, x, y, w, h, r) => RY.Render.rr(ctx, x, y, w, h, r);

  function st(ctx, w, col) { ctx.lineWidth = w; ctx.strokeStyle = col || K.ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; }
  function disc(ctx, x, y, r, fill, line) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) { st(ctx, 1.6, line); ctx.stroke(); } }
  function mine(ctx, x, y, r) {
    st(ctx, 1.6, K.ink);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.lineTo(x + Math.cos(a) * (r + 3), y + Math.sin(a) * (r + 3)); ctx.stroke(); }
    disc(ctx, x, y, r, '#2a2f3d', K.ink); disc(ctx, x, y, r * 0.4, K.coral);
  }
  function arrow(ctx, x0, y0, x1, y1, col, w) {
    const a = Math.atan2(y1 - y0, x1 - x0);
    st(ctx, w || 3, col); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x1 + Math.cos(a) * 5, y1 + Math.sin(a) * 5); ctx.lineTo(x1 + Math.cos(a + 2.5) * 6, y1 + Math.sin(a + 2.5) * 6); ctx.lineTo(x1 + Math.cos(a - 2.5) * 6, y1 + Math.sin(a - 2.5) * 6); ctx.closePath(); ctx.fill();
  }
  function shell(ctx, x, y, r) { disc(ctx, x, y, r, K.cream, K.ink); disc(ctx, x - r * 0.25, y - r * 0.25, r * 0.4, 'rgba(255,255,255,0.7)'); }

  // 17 upgrade glyphs drawn inside a +-14 box
  const ICONS = {
    ricochet(c) { c.fillStyle = K.ink; rr(c, -13, -14, 26, 5, 2); c.fill(); st(c, 3, K.coral); c.beginPath(); c.moveTo(-11, 12); c.lineTo(-1, -7); c.stroke(); arrow(c, -1, -7, 11, 8, K.coral, 3); },
    velocity(c) { st(c, 2.5, K.coral); for (const y of [-7, 0, 7]) { c.beginPath(); c.moveTo(-13, y); c.lineTo(-5 + (y ? 0 : 3), y); c.stroke(); } shell(c, 5, 0, 7); st(c, 2, K.teal); c.beginPath(); c.moveTo(11, -5); c.lineTo(14, 0); c.lineTo(11, 5); c.stroke(); },
    reload(c) { st(c, 3, K.teal); c.beginPath(); c.arc(0, 0, 10, 0.5, TAU - 1); c.stroke(); arrow(c, 4, -9.2, 9, -4, K.teal, 2); shell(c, 0, 0, 4); },
    magazine(c) { [[-10, K.gold], [-3, K.gold], [4, K.gold]].forEach(([x, col]) => { c.fillStyle = col; rr(c, x, -5, 7, 17, 3); c.fill(); st(c, 1.5, K.ink); rr(c, x, -5, 7, 17, 3); c.stroke(); c.fillStyle = K.coral; rr(c, x, -11, 7, 8, 3); c.fill(); c.stroke(); }); },
    twin(c) { for (const y of [-6, 6]) { c.fillStyle = K.ink; rr(c, -13, y - 3, 20, 6, 2); c.fill(); disc(c, 11, y, 3, K.coral, K.ink); } },
    pierce(c) { disc(c, 2, 0, 8, K.creamD, K.ink); disc(c, 2, 0, 3, K.ink); arrow(c, -13, 0, 13, 0, K.coral, 3); },
    burst(c) { st(c, 2.5, K.gold); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r0 = 5, r1 = i % 2 ? 10 : 13; c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke(); } disc(c, 0, 0, 4.5, K.coral, K.ink); },
    seeker(c) { st(c, 2.5, K.coral); c.setLineDash([4, 3]); c.beginPath(); c.moveTo(-12, 11); c.quadraticCurveTo(-12, -10, 5, -3); c.stroke(); c.setLineDash([]); disc(c, 7, -3, 6, null, K.ink); disc(c, 7, -3, 2, K.coral); st(c, 1.6, K.ink); c.beginPath(); c.moveTo(7, -12); c.lineTo(7, -9); c.moveTo(7, 3); c.lineTo(7, 6); c.stroke(); },
    blast(c) { st(c, 2.5, K.coral); c.setLineDash([4, 3]); c.beginPath(); c.arc(0, 0, 12, 0, TAU); c.stroke(); c.setLineDash([]); mine(c, 0, 0, 5.5); },
    mines(c) { mine(c, -3, 3, 7); c.fillStyle = K.ink; rr(c, 4, -13, 11, 11, 3); c.fill(); RY.Render.text(c, '+1', 9.5, -4.5, { size: 9, align: 'center', color: K.cream }); },
    cluster(c) { mine(c, -3, 3, 6); for (const [x, y] of [[8, -8], [10, 5], [-11, -9]]) mine(c, x, y, 3); },
    treads(c) { c.fillStyle = K.ink; rr(c, -12, -6, 24, 12, 6); c.fill(); st(c, 1.4, '#555c70'); for (let x = -8; x <= 8; x += 4) { c.beginPath(); c.moveTo(x, -5); c.lineTo(x, 5); c.stroke(); } st(c, 2.2, K.coral); c.beginPath(); c.moveTo(-13, -10); c.lineTo(-4, -10); c.moveTo(-13, 10); c.lineTo(-4, 10); c.stroke(); arrow(c, 3, -10, 12, -10, K.coral, 2); },
    shield(c) { c.beginPath(); c.moveTo(0, -13); c.lineTo(11, -8); c.lineTo(10, 3); c.quadraticCurveTo(7, 11, 0, 13); c.quadraticCurveTo(-7, 11, -10, 3); c.lineTo(-11, -8); c.closePath(); c.fillStyle = K.cream; c.fill(); c.fillStyle = K.creamD; c.beginPath(); c.moveTo(0, -13); c.lineTo(11, -8); c.lineTo(10, 3); c.quadraticCurveTo(7, 11, 0, 13); c.closePath(); c.fill(); st(c, 2, K.teal); c.beginPath(); c.moveTo(0, -13); c.lineTo(11, -8); c.lineTo(10, 3); c.quadraticCurveTo(7, 11, 0, 13); c.quadraticCurveTo(-7, 11, -10, 3); c.lineTo(-11, -8); c.closePath(); c.stroke(); st(c, 1.2, K.ink); c.beginPath(); c.moveTo(0, -13); c.lineTo(0, 13); c.stroke(); },
    wind(c) { c.beginPath(); c.moveTo(0, 12); c.bezierCurveTo(-18, 0, -10, -14, 0, -6); c.bezierCurveTo(10, -14, 18, 0, 0, 12); c.closePath(); c.fillStyle = K.coral; c.fill(); st(c, 1.8, K.ink); c.stroke(); st(c, 1.4, 'rgba(255,255,255,0.75)'); c.beginPath(); c.moveTo(-6, -5); c.quadraticCurveTo(-9, -2, -7, 1); c.stroke(); st(c, 1.4, K.ink); c.beginPath(); c.moveTo(0, -6); c.lineTo(0, 12); c.stroke(); },
    magnet(c) { st(c, 6, K.coral); c.beginPath(); c.moveTo(-8, -10); c.lineTo(-8, 1); c.arc(0, 1, 8, Math.PI, 0, true); c.lineTo(8, -10); c.stroke(); st(c, 6, K.cream); c.beginPath(); c.moveTo(-8, -10); c.lineTo(-8, -6); c.moveTo(8, -10); c.lineTo(8, -6); c.stroke(); st(c, 1.4, K.ink); for (const x of [-8, 8]) { c.beginPath(); c.moveTo(x - 3, -10); c.lineTo(x + 3, -10); c.stroke(); } },
    salvage(c) { c.beginPath(); c.moveTo(4, -14); c.lineTo(-8, 2); c.lineTo(-1, 2); c.lineTo(-4, 14); c.lineTo(9, -4); c.lineTo(2, -4); c.closePath(); c.fillStyle = K.gold; c.fill(); st(c, 1.8, K.ink); c.stroke(); },
    stock(c) { for (let i = 0; i < 3; i++) { c.save(); c.translate(-2 + i * 3, 4 - i * 6); c.rotate(-0.12 + i * 0.1); c.fillStyle = i === 2 ? K.cream : K.creamD; rr(c, -9, -5, 18, 11, 2); c.fill(); st(c, 1.4, K.ink); rr(c, -9, -5, 18, 11, 2); c.stroke(); c.restore(); } RY.Render.text(c, '+', 1, -4, { size: 13, align: 'center', color: K.coral }); }
  };

  function icon(ctx, id, x, y, size) {
    const f = ICONS[id];
    if (!f) return;
    ctx.save(); ctx.translate(x, y); ctx.scale(size / 30, size / 30); f(ctx); ctx.restore();
  }

  // arena preview straight from the survival grid
  function drawThumb(ctx, arena, x, y, cell) {
    const lv = RY.Survival.arenaLevel(arena), D = RY.DISTRICTS[lv.district], g = lv.grid;
    ctx.fillStyle = D.floor; ctx.fillRect(x, y, COLS * cell, ROWS * cell);
    ctx.fillStyle = D.floor2;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) if ((i + j) % 2) ctx.fillRect(x + i * cell, y + j * cell, cell, cell);
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const v = g[j][i], px = x + i * cell, py = y + j * cell;
      if (v === TT.WALL) { ctx.fillStyle = D.wallSide; ctx.fillRect(px, py, cell, cell); ctx.fillStyle = D.wallTop; ctx.fillRect(px, py, cell, cell - 1.5); }
      else if (v === TT.BREAK) { ctx.fillStyle = D.brkSide; ctx.fillRect(px, py, cell, cell); ctx.fillStyle = D.brk; ctx.fillRect(px, py, cell, cell - 1.5); }
      else if (v === TT.PIT) { ctx.fillStyle = '#0b0f1c'; ctx.fillRect(px, py, cell, cell); }
    }
    disc(ctx, x + (lv.player.cx + 0.5) * cell, y + (lv.player.cy + 0.5) * cell, cell * 0.9, K.coral, '#fffaf0');
  }

  function tornPts(id, r, n) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + id, rad = r * (0.7 + 0.55 * hash(i, id)) * (i % 2 ? 0.82 : 1.08);
      pts.push([Math.cos(a) * rad, Math.sin(a) * rad * 0.82]);
    }
    return pts;
  }
  function poly(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }

  function drawPortal(ctx, po, T) {
    if (po.x == null || po.t < 0) return;
    const k = clamp01(po.t / SV.PORTAL), e = ease(k), r = 6 + 25 * e, def = RY.TANKS[po.type], pulse = 0.5 + 0.5 * Math.sin(T * 0.28 + po.id);
    ctx.save(); ctx.translate(po.x, po.y);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 2.4);
    g.addColorStop(0, `rgba(255,244,214,${0.5 * k + 0.1})`); g.addColorStop(0.5, `rgba(255,190,120,${0.22 * k})`); g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 2.4, 0, TAU); ctx.fill(); ctx.restore();
    const pts = tornPts(po.id, r, 15);
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; ctx.save(); ctx.translate(2, 3); poly(ctx, pts); ctx.fill(); ctx.restore();
    const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    gl.addColorStop(0, '#fffbe8'); gl.addColorStop(0.55, '#ffd987'); gl.addColorStop(1, def.color);
    poly(ctx, pts); ctx.fillStyle = gl; ctx.fill();
    ctx.save(); poly(ctx, pts); ctx.clip();
    st(ctx, 1.5, `rgba(255,255,255,${0.35 + 0.3 * pulse})`);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + T * 0.01 + po.id; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.15, Math.sin(a) * r * 0.15); ctx.lineTo(Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2); ctx.stroke(); }
    ctx.restore();
    st(ctx, 3.2, K.cream); poly(ctx, pts); ctx.stroke();
    st(ctx, 1.2, K.creamD);
    ctx.save(); ctx.scale(1.12, 1.12); poly(ctx, pts); ctx.setLineDash([5, 4]); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    for (let i = 0; i < pts.length; i += 3) {
      const p = pts[i], d = Math.hypot(p[0], p[1]) || 1, ux = p[0] / d, uy = p[1] / d;
      ctx.fillStyle = K.cream; ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + ux * 7 - uy * 4, p[1] + uy * 7 + ux * 4); ctx.lineTo(p[0] + ux * 7 + uy * 4, p[1] + uy * 7 - ux * 4); ctx.closePath(); ctx.fill();
      st(ctx, 1, K.creamD); ctx.stroke();
    }
    ctx.restore();
  }

  // the arriving tank climbs out of the tear: clipped to a growing hole, scaling up
  function drawRising(ctx, t, drawTank) {
    const e = ease(t.rise), r = 10 + 34 * e;
    ctx.save(); ctx.translate(t.x, t.y); ctx.scale(0.55 + 0.45 * e, 0.55 + 0.45 * e); ctx.translate(-t.x, -t.y - (1 - e) * 6);
    if (t.rise < 0.92) { ctx.beginPath(); ctx.arc(t.x, t.y + 6, r, 0, TAU); ctx.clip(); }
    drawTank(ctx, t);
    ctx.restore();
  }

  function drawRimOver(ctx, t) {
    const e = ease(t.rise), r = 10 + 34 * e;
    ctx.save(); ctx.translate(t.x, t.y + 6);
    ctx.globalAlpha = 1 - clamp01((t.rise - 0.7) / 0.3);
    const pts = tornPts(t.id, r * 0.92, 15);
    st(ctx, 3, K.cream); poly(ctx, pts); ctx.stroke();
    ctx.restore();
  }

  function drawScrap(ctx, s, T) {
    const blink = s.life < 150 && Math.floor(T / 4) % 2 === 0 && s.life < 100 ? 0.3 : 1, bob = Math.sin((T + s.id * 7) * 0.1) * 2;
    ctx.save(); ctx.globalAlpha = blink * Math.min(1, s.age / 6);
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.ellipse(s.x + 1, s.y + 7, 7, 3, 0, 0, TAU); ctx.fill();
    ctx.translate(s.x, s.y - 3 + bob);
    if (s.kind === 'rapid') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 20); g.addColorStop(0, 'rgba(255,224,138,0.7)'); g.addColorStop(1, 'rgba(255,224,138,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 20, 0, TAU); ctx.fill(); ctx.restore();
      disc(ctx, 0, 0, 10, K.cream, K.ink); ctx.scale(0.55, 0.55); ICONS.salvage(ctx);
    } else {
      const col = RY.TANKS[s.type] ? RY.TANKS[s.type].color : K.coral, sc = 0.85 + Math.min(0.9, s.v / 140);
      ctx.rotate(s.rot + Math.sin(T * 0.05 + s.id) * 0.25); ctx.scale(sc, sc);
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(6, -7); ctx.lineTo(8, 4); ctx.lineTo(-5, 7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(6, -7); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(20,27,43,0.25)'; ctx.beginPath(); ctx.moveTo(8, 4); ctx.lineTo(-5, 7); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
      st(ctx, 1.2, K.ink); ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(6, -7); ctx.lineTo(8, 4); ctx.lineTo(-5, 7); ctx.closePath(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawRegrow(ctx, r, D, T) {
    const k = clamp01(r.t / SV.REGROW_T), x = r.cx * CELL, y = r.cy * CELL;
    ctx.save();
    st(ctx, 2, `rgba(240,138,108,${0.35 + 0.25 * Math.sin(T * 0.3)})`); ctx.setLineDash([6, 5]); rr(ctx, x + 2, y + 2, CELL - 4, CELL - 4, 4); ctx.stroke(); ctx.setLineDash([]);
    ctx.translate(x + CELL / 2, y + CELL / 2); const s = 0.25 + 0.75 * ease(k); ctx.scale(s, s); ctx.globalAlpha = 0.35 + 0.65 * k;
    ctx.fillStyle = D.brkSide; rr(ctx, -CELL / 2, -CELL / 2, CELL, CELL, 4); ctx.fill();
    ctx.fillStyle = D.brkTop; rr(ctx, -CELL / 2, -CELL / 2 - 5, CELL, CELL - 1, 4); ctx.fill();
    ctx.fillStyle = D.brk; rr(ctx, -CELL / 2 + 3, -CELL / 2 - 2, CELL - 6, CELL - 7, 3); ctx.fill();
    ctx.restore();
  }

  function drawShield(ctx, p, charges, T) {
    for (let i = 0; i < charges; i++) {
      const R = 24 + i * 6;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(T * (i ? -0.02 : 0.025));
      ctx.beginPath(); for (let j = 0; j < 6; j++) { const a = (j / 6) * TAU; ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); } ctx.closePath();
      ctx.fillStyle = 'rgba(159,184,232,0.12)'; ctx.fill();
      st(ctx, 3, 'rgba(8,12,24,0.35)'); ctx.stroke();
      st(ctx, 2, `rgba(${i ? '111,183,168' : '159,184,232'},${0.75 + 0.2 * Math.sin(T * 0.2 + i)})`); ctx.stroke();
      st(ctx, 1, 'rgba(255,255,255,0.6)'); ctx.beginPath(); for (let j = 0; j < 3; j++) { const a = (j / 6) * TAU; ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R); ctx.lineTo(Math.cos(a + Math.PI) * R, Math.sin(a + Math.PI) * R); } ctx.stroke();
      ctx.restore();
    }
  }

  RY.SurvivalArt = { K, icon, ICONS, drawThumb, drawPortal, drawRising, drawRimOver, drawScrap, drawRegrow, drawShield, ease, clamp01 };
})();
