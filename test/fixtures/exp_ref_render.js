(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const FX = () => RY.RenderExp.fx, R = () => RY.Render;
  const cells = (set, fn) => { for (const k of set) fn(k % COLS, (k / COLS) | 0); };

  // Render half of the reference mod: every layer the renderer offers, drawn as plainly as possible. All coordinates are world pixels.
  RY.ExpMods.render('ref', {
    consume(e) {
      if (e.type === 'expRefPop') FX().shake(e.up ? 2 : 0);
      else if (e.type === 'expRefPulse') FX().shock(e.x, e.y, 140, '#7fe3ff', 24);
      else if (e.type === 'expRefDown') { FX().bloom(e.x, e.y, 120, 30); FX().shake(10); }
      else if (e.type === 'expRefShift') for (const [cx, cy] of e.cells) FX().smokes((cx + 0.5) * CELL, (cy + 0.5) * CELL, 4, 10, 20);
      else if (e.type === 'expBossBreak' || e.type === 'expBossPhase') FX().shake(6);
    },
    update(sim, st) { if (st.up && sim.exp.clock % 20 === 0) cells(st.pops, (cx, cy) => FX().dots((cx + 0.5) * CELL, cy * CELL, 1, '#f3e8c9', 1, 10)); },
    drawFloor(ctx, sim, st) {
      const T = sim.exp.clock;
      ctx.fillStyle = 'rgba(20,24,18,0.7)'; cells(st.tar, (cx, cy) => ctx.fillRect(cx * CELL + 2, cy * CELL + 2, CELL - 4, CELL - 4));
      ctx.strokeStyle = 'rgba(160,230,255,0.5)'; ctx.lineWidth = 2;
      cells(st.fans, (cx, cy) => { const x = cx * CELL + ((T * 2) % CELL), y = (cy + 0.5) * CELL; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x, y); ctx.lineTo(x - 6, y + 6); ctx.stroke(); });
      ctx.strokeStyle = 'rgba(243,232,201,0.35)'; cells(st.pops, (cx, cy) => ctx.strokeRect(cx * CELL + 3, cy * CELL + 3, CELL - 6, CELL - 6));
    },
    drawWalls(ctx, sim, st) {
      if (!st.up) return;
      cells(st.pops, (cx, cy) => {
        ctx.fillStyle = sim.palette.wallSide; ctx.fillRect(cx * CELL, cy * CELL + 8, CELL, CELL - 8);
        ctx.fillStyle = sim.palette.wallTop; ctx.fillRect(cx * CELL, cy * CELL, CELL, CELL - 8);
      });
    },
    drawAbove() {},
    // darkness: the room goes dark except around each live player
    drawMask(ctx, sim, st) {
      if (!st.dark) return;
      ctx.save(); ctx.fillStyle = 'rgba(4,6,12,0.72)'; ctx.beginPath(); ctx.rect(0, 0, W, H);
      for (const p of sim.players) if (p.alive) { ctx.moveTo(p.x + 130, p.y); ctx.arc(p.x, p.y, 130, 0, TAU, true); }
      ctx.fill('evenodd'); ctx.restore();
    },
    drawHud(ctx, sim, st) {
      if (!st.pops.size) return;
      R().text(ctx, st.up ? 'WALLS UP' : 'WALLS DOWN', W - 16, C.HUD + 22, { size: 12, align: 'right', color: st.up ? '#ffb27a' : 'rgba(243,232,201,0.7)' });
    },
    reset() {},

    // the boss half: the Core's block, then the Eye on its face or the Orb wherever it is (the Hulk is a tank, drawn by the engine)
    drawBoss(ctx, sim, b) {
      ctx.fillStyle = '#3b4252'; ctx.fillRect(21 * CELL, 6 * CELL, 4 * CELL, 4 * CELL);
      if (b.form === 'eye' && !b.away) {
        ctx.fillStyle = b.open ? '#7fe3ff' : '#20283a'; ctx.beginPath(); ctx.arc(b.x, b.y, 16, 0, TAU); ctx.fill();
      } else if (b.form === 'orb') {
        ctx.globalAlpha = b.away ? 0.25 : 1;
        ctx.fillStyle = b.stun > 0 ? '#9aa7c0' : '#c86bff'; ctx.beginPath(); ctx.arc(b.x, b.y, 20, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (b.hitT > 0 && !b.away) { ctx.fillStyle = `rgba(255,255,255,${b.hitT / 14})`; ctx.beginPath(); ctx.arc(b.x, b.y, 18, 0, TAU); ctx.fill(); }
    },
    drawBossAbove(ctx, sim, b) {
      if (b.pulse > 0) { ctx.strokeStyle = `rgba(127,227,255,${b.pulse / 20})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(b.x, b.y, 140, 0, TAU); ctx.stroke(); }
      if (b.trans > 0) { ctx.strokeStyle = 'rgba(255,240,200,0.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(b.x, b.y, 30 + (b.trans % 30), 0, TAU); ctx.stroke(); }
    },
    bossUpdate(sim, b) { if (b.open && sim.exp.clock % 6 === 0) FX().dots(b.x, b.y, 1, '#7fe3ff', 1.5, 12); }
  });
})();
