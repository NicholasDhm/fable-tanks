(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const W = COLS * CELL, H = ROWS * CELL;
  const R = () => RY.Render, SBM = () => RY.Sailback, ART = () => RY.SailbackArt;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sst = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const fxp = () => R().fx.parts;
  const TEAL = ['#18565f', '#24737a', '#3f9593', '#0f3a42'], SAILC = ['#d9602b', '#f08a3e', '#f6b566', '#a9401b'], BONEC = ['#f1e5c3', '#b5a273', '#f3e8c9'];
  const MAX_REMAINS = 140;

  // ---------- small effect helpers ----------
  function shake(v) { R().shakeTo(v); }
  function ring(x, y, size, col, life, delay) { fxp().push({ kind: 'shock', x, y, size, col, life, max: life, delay: delay || 0 }); }
  function bloom(x, y, size, life) { fxp().push({ kind: 'bloom', x, y, size, life, max: life, delay: 0 }); }
  function dots(x, y, n, color, speed, life) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; fxp().push({ kind: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: rnd(1.2, 2.6), color, drag: 0.9 }); } }
  function scraps(x, y, n, speed, cols, big) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.3, 1) * speed; fxp().push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(40, 90), max: 90, size: rnd(4, 8) * (big || 1), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: pick(cols), drag: 0.94 }); } }
  function dust(x, y, n, speed, size) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; fxp().push({ kind: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(26, 44), max: 44, size: rnd(5, 9) * (size || 1), drag: 0.93 }); } }
  function chunks(x, y, n, speed, cols) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.35, 1) * speed; fxp().push({ kind: 'chunk', x, y, z: rnd(2, 10), vz: rnd(2.5, 7.5), g: 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(46, 84), max: 84, size: rnd(4, 9), rot: Math.random() * TAU, vr: rnd(-0.4, 0.4), color: pick(cols), drag: 0.975 }); } }

  const fxOf = (sb) => sb.fx || (sb.fx = { ripples: [], remains: [], dust: 0, lastFoot: 0, bars: 0, hitT: 0, drops: [], scars: 0 });

  // ---------- events ----------
  function consume(e, sim) {
    const sb = sim.sb, f = sb && fxOf(sb);
    switch (e.type) {
      case 'sbFoot':
        f.ripples.push({ x: e.x, y: e.y, t: 0, r: e.r });
        dust(e.x, e.y, 9, 2.6, 1.3); ring(e.x, e.y, e.r, '243,232,201', 18); ring(e.x, e.y, e.r * 0.6, '255,150,90', 14, 2); chunks(e.x, e.y, 4, 3, ['#cdbf96', '#f3e8c9']);
        shake(7); break;
      case 'sbTink': dots(e.x, e.y, 9, '#fff6d8', 3.8, 12); dots(e.x, e.y, 4, '#53f0d8', 2.4, 14); fxp().push({ kind: 'flash', x: e.x, y: e.y, life: 5, max: 5, size: 9 }); break;
      case 'sbHit':
        if (e.kind === 'sail') { scraps(e.x, e.y, 14, 4.2, SAILC); dots(e.x, e.y, 8, '#ffcf8a', 3.4, 16); shake(6); }
        else if (e.kind === 'mouth') { bloom(e.x, e.y, 60, 12); scraps(e.x, e.y, 12, 4.5, ['#ffe08a', '#fff3c4', '#f26b3a']); ring(e.x, e.y, 40, '255,224,138', 14); shake(10); }
        else if (e.kind === 'mine') { scraps(e.x, e.y, 18, 6, TEAL.concat(BONEC)); shake(14); }
        else { dots(e.x, e.y, 10, '#e8b923', 4, 16); shake(6); }
        f.hitT = 14; break;
      case 'sbTear': scraps(e.x, e.y, 10, 3, SAILC); break;
      case 'sbStagger': ring(e.x, e.y, 160, '255,224,138', 24); dust(e.x, e.y, 20, 4, 1.6); shake(16); break;
      case 'sbClubSwing': ring(e.x, e.y, 54, '243,232,201', 12); break;
      case 'sbClubImpact': dust(e.x, e.y, 14, 3.4, 1.4); chunks(e.x, e.y, 6, 4, BONEC); shake(10); break;
      case 'sbClubHit': scraps(e.x, e.y, 16, 6, ['#f26b3a', '#f3e8c9', '#53f0d8']); shake(8); break;
      case 'sbRingHit': case 'sbBodyHit': case 'sbBeamHit': scraps(e.x, e.y, 12, 5, ['#f26b3a', '#f3e8c9', '#53f0d8']); break;
      case 'sbSpit': ring(e.x, e.y, 28, '241,229,195', 12); dots(e.x, e.y, 10, '#f1e5c3', 3.4, 14); shake(4); break;
      case 'sbBeam': shake(8); break;
      case 'sbDive': ring(e.x, e.y, 90, '63,149,147', 26); ring(e.x, e.y, 60, '243,232,201', 20, 4); dust(e.x, e.y, 14, 2.6, 1.2); shake(8); break;
      case 'sbRipple': break;
      case 'sbBreach': {
        ring(e.x, e.y, e.r * 1.1, '255,240,200', 26); ring(e.x, e.y, e.r * 0.7, '83,240,216', 22, 3); ring(e.x, e.y, e.r * 1.5, '243,232,201', 24, 6);
        bloom(e.x, e.y, 110, 16); scraps(e.x, e.y, 44, 8, TEAL.concat(SAILC, BONEC)); chunks(e.x, e.y, 14, 6, TEAL.concat(BONEC)); dust(e.x, e.y, 20, 4, 1.6);
        shake(22); R().fx.flash = Math.max(R().fx.flash, 0.25); break;
      }
      case 'sbPhase': f.phaseT = 0; break;
      case 'sbRoarWind': break;
      case 'sbRoar':
        ring(e.x, e.y, e.r, '255,240,200', 30); ring(e.x, e.y, e.r * 0.75, '255,150,90', 26, 4); ring(e.x, e.y, e.r * 0.5, '243,232,201', 22, 8);
        bloom(e.x, e.y, 120, 14); scraps(e.x, e.y, 30, 9, TEAL.concat(SAILC)); shake(24); R().fx.flash = Math.max(R().fx.flash, 0.3); break;
      case 'sbDrop': ring(e.x, e.y, 34, '255,230,170', 16); dust(e.x, e.y, 8, 2.2); scraps(e.x, e.y, 8, 3, ['#c8e66a', '#f3e8c9']); break;
      case 'sbSmash': dust(e.x, e.y, 6, 2.4, 1.3); break;
      case 'sbRespawn': ring(e.x, e.y, 46, '83,240,216', 18); scraps(e.x, e.y, 10, 3.4, ['#f26b3a', '#f3e8c9', '#53f0d8']); break;
      case 'sbDeath': deathFx(e, sb, f); break;
      default: break;
    }
  }

  function deathFx(e, sb, f) {
    const x = e.x, y = e.y;
    if (e.stage === 0) { shake(18); ring(x, y, 200, '255,224,138', 28); }
    else if (e.stage === 1) { shake(16); dust(x, y, 24, 5, 1.8); scraps(x, y, 20, 6, TEAL); }
    else if (e.stage === 2) { shake(20); const G = sb.G; if (G) for (const q of G.sail) scraps(q[1][0], q[1][1], 6, 4, SAILC, 1.3); bloom(x, y - 20, 140, 18); }
    else if (e.stage === 3) {
      shake(30); R().fx.flash = Math.max(R().fx.flash, 0.5);
      for (let k = 0; k < 4; k++) ring(x, y, 180 + k * 60, k % 2 ? '255,224,138' : '243,232,201', 30, k * 4);
      scraps(x, y, 120, 11, TEAL.concat(SAILC, BONEC), 1.5); chunks(x, y, 30, 9, TEAL.concat(BONEC)); dust(x, y, 36, 5, 2);
      for (const c of RY.PALETTE.confetti) scraps(x, y, 14, 13, [c]);
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * TAU, d = Math.random() * 120 + 10, big = i % 9 === 0;
        f.remains.push({ x: x + Math.cos(a) * d * 1.3, y: y + Math.sin(a) * d * 0.8, rot: Math.random() * TAU, s: big ? rnd(9, 15) : rnd(4, 9), c: big ? pick(BONEC) : pick(TEAL.concat(SAILC)), big });
      }
      if (f.remains.length > MAX_REMAINS) f.remains.length = MAX_REMAINS;
    } else if (e.stage === 4) { shake(10); }
  }

  // ---------- per-tick effects ----------
  function update(sim) {
    const sb = sim.sb;
    if (!sb) return;
    const f = fxOf(sb);
    for (const r of f.ripples) r.t++;
    f.ripples = f.ripples.filter((r) => r.t < 40);
    if (f.hitT > 0) f.hitT--;
    if (f.phaseT != null) f.phaseT++;
    if (sb.state === 'dying' && sb.st % 3 === 0 && sb.G) {
      const c = sb.G.chain[(sb.st / 3 | 0) % sb.G.chain.length];
      scraps(c.x + rnd(-c.r, c.r) * 0.5, c.y + rnd(-c.r, c.r) * 0.5, 2, 2.6, TEAL.concat(SAILC));
      if (sb.st % 12 === 0) dust(c.x, c.y, 3, 2.4, 1.2);
    }
    if (sb.sink > 0.4 && sb.state === 'atk' && sim.tick % 5 === 0) ring(sb.x, sb.y, 40, '63,149,147', 18);
    if (sb.beam && sim.tick % 2 === 0) {
      const b = sb.beam, d = Math.random() * b.len;
      fxp().push({ kind: 'ember', x: b.x + Math.cos(b.a) * d, y: b.y + Math.sin(b.a) * d, z: rnd(0, 6), vz: rnd(1, 3), g: 0.1, vx: rnd(-1, 1), vy: rnd(-1, 1), life: 30, max: 30, size: rnd(1.4, 2.6), color: pick(['#ffe08a', '#53f0d8', '#fff3c4']), drag: 0.96 });
      fxp().push({ kind: 'ember', x: b.x + Math.cos(b.a) * b.len, y: b.y + Math.sin(b.a) * b.len, z: 0, vz: rnd(2, 5), g: 0.2, vx: rnd(-2, 2), vy: rnd(-2, 2), life: 26, max: 26, size: rnd(1.6, 3), color: '#ffe08a', drag: 0.95 });
    }
  }

  // ---------- drawing the creature ----------
  const warmTint = (ph) => (ph - 1) * 0.045;
  function sprite(ctx, sb, sim, o) {
    const T = sim.tick, flinch = o.flinch ? Math.sin(T * 1.9) * 2.2 * o.flinch : 0, bob = Math.sin(sb.walk * TAU * 2) * 1.6;
    ctx.save(); ctx.translate(sb.x + flinch, sb.y + bob * (1 - sb.sink)); ctx.rotate(sb.a);
    ART().draw(ctx, SBM().pose(sb, T));
    ctx.restore();
  }
  function shadowOf(ctx, sb, sim) {
    const c = Math.cos(-sb.a), s = Math.sin(-sb.a), wx = 15, wy = 27;
    ctx.save(); ctx.translate(sb.x, sb.y); ctx.rotate(sb.a);
    ART().shadow(ctx, Object.assign(SBM().pose(sb, sim.tick), { shx: wx * c - wy * s, shy: wx * s + wy * c }));
    ctx.restore();
  }

  // dashed hazard fill used by every floor telegraph
  function hazard(ctx, path, a, edge) {
    ctx.save(); path(); ctx.fillStyle = `rgba(242,107,58,${0.14 + 0.2 * a})`; ctx.fill();
    ctx.clip(); ctx.strokeStyle = `rgba(255,214,150,${0.1 + 0.22 * a})`; ctx.lineWidth = 3;
    ctx.beginPath(); for (let k = -W; k < W * 2; k += 16) { ctx.moveTo(k, 0); ctx.lineTo(k + H, H); } ctx.stroke(); ctx.restore();
    path(); ctx.setLineDash([9, 7]); ctx.strokeStyle = edge || `rgba(255,236,190,${0.55 + 0.4 * a})`; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
  }
  const circPath = (ctx, x, y, r) => () => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); };

  function drawFloor(ctx, sim) {
    const sb = sim.sb;
    if (!sb) return;
    const f = fxOf(sb), T = sim.tick, G = sb.G;
    // footfall ripples in the floor grid
    for (const r of f.ripples) {
      const k = r.t / 40, rad = r.r * (0.35 + 1.15 * k), a = 1 - k;
      ctx.strokeStyle = `rgba(190,208,240,${0.4 * a})`; ctx.lineWidth = 3 * a + 1; ctx.beginPath(); ctx.arc(r.x, r.y, rad, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(243,232,201,${0.25 * a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(r.x, r.y, rad * 0.7, 0, TAU); ctx.stroke();
    }
    drawRemains(ctx, f);
    if (sb.state === 'dead') return;
    // shadow (a diving body leaves only the long shadow and the fin)
    if (sb.sink < 0.96) shadowOf(ctx, sb, sim);
    if (sb.sink > 0.05) drawPaperWater(ctx, sb, sim);
    // stomp preview of the fore foot about to land
    if (sb.state === 'walk' && sb.mv != null && T - sb.mv <= 2 && !sb.over) {
      const side = sb.walk % 1 >= 0.25 && sb.walk % 1 < 0.75 ? 1 : -1, tgt = side > 0 ? 0.75 : 0.25, rem = (((tgt - sb.walk) % 1) + 1) % 1, adv = rem * 4 * SBM().SB.STRIDE[sb.phase - 1];
      const ghost = Object.assign({}, sb, { x: sb.x + Math.cos(sb.a) * adv, y: sb.y + Math.sin(sb.a) * adv, walk: tgt });
      const fo = SBM().worldGeom(ghost, T).feet.find((q) => q.fore && q.side === side), prog = 1 - rem * 2;
      if (fo) {
        hazard(ctx, circPath(ctx, fo.x, fo.y, SBM().SB.RING), clamp01(prog));
        ctx.fillStyle = `rgba(255,214,150,${0.25 + 0.5 * clamp01(prog)})`; ctx.beginPath(); ctx.arc(fo.x, fo.y, 14 + 6 * (1 - clamp01(prog)), 0, TAU); ctx.fill();
      }
    }
    const A = sb.atk;
    if (A && A.k === 'club') {
      const C = SBM().SB.CLUB, a = sst(0, C.wind, A.t), live = A.t > C.wind && A.t <= C.wind + C.swing;
      hazard(ctx, () => { ctx.beginPath(); for (const c of A.path) { ctx.moveTo(c.x + c.r, c.y); ctx.arc(c.x, c.y, c.r, 0, TAU); } for (let i = 0; i < A.path.length - 1; i++) { const p = A.path[i], q = A.path[i + 1], n = Math.atan2(q.y - p.y, q.x - p.x) + Math.PI / 2, r = p.r; ctx.moveTo(p.x + Math.cos(n) * r, p.y + Math.sin(n) * r); ctx.lineTo(q.x + Math.cos(n) * r, q.y + Math.sin(n) * r); ctx.lineTo(q.x - Math.cos(n) * r, q.y - Math.sin(n) * r); ctx.lineTo(p.x - Math.cos(n) * r, p.y - Math.sin(n) * r); ctx.closePath(); } }, live ? 1 : a * 0.8);
      const e = A.path[A.path.length - 1], b = A.path[A.path.length - 3];
      const ang = Math.atan2(e.y - b.y, e.x - b.x);
      ctx.fillStyle = `rgba(255,236,190,${0.5 + 0.4 * a})`; ctx.beginPath(); ctx.moveTo(e.x + Math.cos(ang) * 30, e.y + Math.sin(ang) * 30); ctx.lineTo(e.x + Math.cos(ang + 2.3) * 22, e.y + Math.sin(ang + 2.3) * 22); ctx.lineTo(e.x + Math.cos(ang - 2.3) * 22, e.y + Math.sin(ang - 2.3) * 22); ctx.closePath(); ctx.fill();
    }
    if (A && A.k === 'spit' && G) {
      const Sp = SBM().SB.SPIT, n = Sp.n[sb.phase - 1], a = sst(0, Sp.wind, A.t), m = G.mouth;
      if (A.t < Sp.wind + 4) for (let i = 0; i < n; i++) {
        const ang = m.a + (i - (n - 1) / 2) * Sp.spread;
        ctx.strokeStyle = `rgba(255,236,190,${0.25 + 0.6 * a})`; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]); ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + Math.cos(ang) * 360, m.y + Math.sin(ang) * 360); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = `rgba(241,229,195,${0.4 + 0.5 * a})`; ctx.beginPath(); ctx.arc(m.x + Math.cos(ang) * 70, m.y + Math.sin(ang) * 70, 4, 0, TAU); ctx.fill();
      }
    }
    if (A && A.k === 'beam' && G) drawBeamTelegraph(ctx, sb, sim, A);
    if (A && A.k === 'dive' && (A.stage === 'ripple' || A.stage === 'surf') && A.tx != null) {
      const D = SBM().SB.DIVE, k = A.stage === 'ripple' ? (A.t - A.t1) / D.ripple : 1;
      if (A.stage === 'ripple') {
        hazard(ctx, circPath(ctx, A.tx, A.ty, D.r), k);
        ctx.fillStyle = `rgba(255,214,150,${0.15 + 0.4 * k})`; ctx.beginPath(); ctx.arc(A.tx, A.ty, D.r * k, 0, TAU); ctx.fill();
        for (let i = 0; i < 3; i++) { const q = (k * 1.8 + i / 3) % 1; ctx.strokeStyle = `rgba(243,232,201,${0.6 * (1 - q)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(A.tx, A.ty, D.r * q, 0, TAU); ctx.stroke(); }
      }
    }
    if (sb.state === 'roar' && sb.st < SBM().SB.ROAR.wind + 4) {
      const Rr = SBM().SB.ROAR, k = sb.st / Rr.wind;
      ctx.strokeStyle = `rgba(255,214,150,${0.35 + 0.5 * k})`; ctx.lineWidth = 3 + 4 * k; ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.arc(sb.x, sb.y, Rr.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      for (let i = 0; i < 3; i++) { const q = (k * 1.6 + i / 3) % 1; ctx.strokeStyle = `rgba(242,107,58,${0.5 * (1 - q)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(sb.x, sb.y, Rr.r * (1 - q), 0, TAU); ctx.stroke(); }
      ctx.fillStyle = `rgba(242,107,58,${0.05 + 0.1 * k})`; ctx.beginPath(); ctx.arc(sb.x, sb.y, Rr.r, 0, TAU); ctx.fill();
    }
    if (sb.wave) {
      const w = sb.wave, a = 1 - w.t / 18;
      ctx.strokeStyle = `rgba(255,240,200,${a})`; ctx.lineWidth = 10 * a + 2; ctx.beginPath(); ctx.arc(w.x, w.y, w.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(242,107,58,${a * 0.7})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(w.x, w.y, w.r * 0.9, 0, TAU); ctx.stroke();
    }
  }

  function drawBeamTelegraph(ctx, sb, sim, A) {
    const B = SBM().SB.BEAM, G = sb.G, m = G.mouth;
    if (A.t < B.aim || A.t > B.charge + 4) return;
    const k = sst(B.aim, B.charge, A.t), len = SBM().ray(sim, m.x, m.y, m.a), S0 = B.sweep[sb.phase - 1];
    const dir = A.dir, a1 = m.a + dir * S0;
    // sweep wedge
    ctx.save();
    ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.arc(m.x, m.y, Math.min(len + 80, 760), m.a, a1, dir < 0); ctx.closePath();
    ctx.fillStyle = `rgba(242,107,58,${0.05 + 0.08 * k})`; ctx.fill(); ctx.setLineDash([8, 8]); ctx.strokeStyle = `rgba(255,214,150,${0.2 + 0.3 * k})`; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
    ctx.strokeStyle = `rgba(255,236,190,${0.4 + 0.55 * k})`; ctx.lineWidth = 2 + 2 * k; ctx.setLineDash([14, 8]); ctx.lineDashOffset = -sim.tick * 1.5;
    ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x + Math.cos(m.a) * len, m.y + Math.sin(m.a) * len); ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    ctx.fillStyle = `rgba(255,246,214,${0.5 + 0.5 * k})`; ctx.beginPath(); ctx.arc(m.x + Math.cos(m.a) * len, m.y + Math.sin(m.a) * len, 6 + 5 * k, 0, TAU); ctx.fill();
  }

  // the diving body: a long shadow, the sail tip cutting the surface like a fin, paper ripples
  function drawPaperWater(ctx, sb, sim) {
    const k = sb.sink, c = Math.cos(sb.a), s = Math.sin(sb.a), T = sim.tick;
    ctx.save(); ctx.translate(sb.x, sb.y); ctx.rotate(sb.a);
    ctx.fillStyle = `rgba(4,12,20,${0.5 * k})`; ctx.beginPath(); ctx.ellipse(-8, 0, 150 * (0.6 + 0.4 * k), 46 * (0.6 + 0.4 * k), 0, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(4,12,20,${0.4 * k})`; ctx.beginPath(); ctx.ellipse(-120, 0, 60, 14, 0, 0, TAU); ctx.fill();
    for (let i = 0; i < 3; i++) {
      const q = ((T * 0.02 + i / 3) % 1);
      ctx.strokeStyle = `rgba(190,230,225,${0.55 * k * (1 - q)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, 0, 60 + q * 120, 30 + q * 60, 0, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    if (k > 0.4) {
      // fin: a coral triangle with a cream edge, leaning along the fixed height direction
      const up = SBM().SB.WUP, h = 30 * Math.min(1, (k - 0.4) * 3), bx = sb.x + c * 8, by = sb.y + s * 8, fl = 48;
      ctx.save();
      for (let i = 1; i <= 4; i++) { ctx.strokeStyle = `rgba(243,232,201,${0.5 * (1 - i / 5) * k})`; ctx.lineWidth = 2; ctx.beginPath(); const bk = i * 26; ctx.moveTo(bx - c * bk + s * (10 + i * 7), by - s * bk - c * (10 + i * 7)); ctx.lineTo(bx - c * (bk - 16) , by - s * (bk - 16)); ctx.lineTo(bx - c * bk - s * (10 + i * 7), by - s * bk + c * (10 + i * 7)); ctx.stroke(); }
      const p0 = [bx - c * fl * 0.5, by - s * fl * 0.5], p1 = [bx + c * fl * 0.5, by + s * fl * 0.5], tip = [bx - c * 4 + up[0] * h, by - s * 4 + up[1] * h];
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(tip[0], tip[1]); ctx.lineTo(p1[0], p1[1]); ctx.closePath();
      ctx.fillStyle = '#d9602b'; ctx.fill(); ctx.strokeStyle = '#f3e8c9'; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(tip[0], tip[1]); ctx.lineTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2); ctx.closePath(); ctx.fillStyle = '#f08a3e'; ctx.fill();
      ctx.restore();
    }
  }

  function drawRemains(ctx, f) {
    for (const r of f.remains) {
      ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot);
      ctx.fillStyle = 'rgba(6,10,22,0.3)'; ctx.fillRect(-r.s * 0.5 + 2, -r.s * 0.35 + 3, r.s, r.s * 0.7);
      ctx.fillStyle = r.c; ctx.beginPath();
      if (r.big) { ctx.moveTo(-r.s, -r.s * 0.3); ctx.lineTo(r.s * 0.8, -r.s * 0.5); ctx.lineTo(r.s, r.s * 0.3); ctx.lineTo(-r.s * 0.4, r.s * 0.6); } else { ctx.moveTo(-r.s * 0.6, -r.s * 0.4); ctx.lineTo(r.s * 0.7, -r.s * 0.1); ctx.lineTo(r.s * 0.1, r.s * 0.5); }
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(243,232,201,0.55)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    }
  }

  function drawBeam(ctx, sb, sim) {
    const b = sb.beam;
    if (!b) return;
    const T = sim.tick, len = b.len, ca = Math.cos(b.a), sa = Math.sin(b.a), pulse = 1 + 0.08 * Math.sin(T * 0.9), fade = sst(0, 8, sb.atk ? sb.atk.t - SBM().SB.BEAM.charge : 99);
    ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const L = len + 4;
    for (const [w, col] of [[46 * pulse, `rgba(83,240,216,${0.16 * fade})`], [32 * pulse, `rgba(83,240,216,${0.4 * fade})`], [20, `rgba(190,255,240,${0.7 * fade})`], [11, `rgba(255,210,120,${0.95 * fade})`], [4.5, `rgba(255,252,236,${fade})`]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.stroke();
    }
    for (let i = 0; i < 9; i++) { const x = ((i * 120 - T * 14) % (L + 60) + L + 60) % (L + 60); if (x > L) continue; ctx.strokeStyle = `rgba(255,244,214,${0.45 * fade})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(x, 0, 4, 18 * pulse, 0, 0, TAU); ctx.stroke(); }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 48); g.addColorStop(0, `rgba(255,248,220,${0.95 * fade})`); g.addColorStop(0.4, `rgba(255,190,90,${0.6 * fade})`); g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 48, 0, TAU); ctx.fill();
    const g2 = ctx.createRadialGradient(L, 0, 0, L, 0, 36); g2.addColorStop(0, `rgba(255,248,220,${0.9 * fade})`); g2.addColorStop(1, 'rgba(83,240,216,0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(L, 0, 36, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawStars(ctx, sb, sim) {
    const G = sb.G; if (!G) return;
    const h = G.head, T = sim.tick;
    for (let i = 0; i < 5; i++) {
      const a = T * 0.07 + i * TAU / 5, x = h.x + Math.cos(a) * 46, y = h.y - 54 + Math.sin(a) * 12;
      ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.1 + i); ctx.fillStyle = '#ffe08a'; ctx.strokeStyle = '#3a2a10'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let k = 0; k < 8; k++) { const r = k % 2 ? 4 : 9, an = k * Math.PI / 4; ctx.lineTo(Math.cos(an) * r, Math.sin(an) * r); }
      ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
    }
  }

  function drawAbove(ctx, sim) {
    const sb = sim.sb;
    if (!sb) return;
    const f = fxOf(sb);
    for (const s of sim.shells) if (s.bone) drawShard(ctx, s, sim.tick);
    if (sb.state !== 'dead' && sb.sink < 0.97) {
      const flinch = f.hitT > 0 ? f.hitT / 14 : 0;
      if (sb.state === 'dying' && sb.st > 160) { ctx.save(); ctx.globalAlpha = 1; }
      else ctx.save();
      sprite(ctx, sb, sim, { flinch });
      ctx.restore();
    }
    drawBeam(ctx, sb, sim);
    if (sb.state === 'stagger') drawStars(ctx, sb, sim);
    const wt = warmTint(sb.phase);
    if (wt > 0 && sb.rules) { ctx.fillStyle = `rgba(255,110,40,${wt})`; ctx.fillRect(0, 0, W, H); }
  }

  function drawShard(ctx, s, T) {
    const a = Math.atan2(s.vy, s.vx);
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.moveTo(10, 4); ctx.lineTo(-7, 7); ctx.lineTo(-5, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#f1e5c3'; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-6, -5.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5.5); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#8c7a4a'; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = '#b5a273'; ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-3, 0); ctx.lineTo(-6, 5.5); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  // ---------- boss bar (the look of the Pulper bar) ----------
  function drawBar(ctx, sim) {
    const sb = sim.sb;
    if (!sb || sb.state === 'wake' && false) return;
    const w = 560, x = (W - w) / 2, y = HUD + 6, hp = sb.max ? clamp01(sb.hp / sb.max) : 0, f = fxOf(sb);
    ctx.save(); ctx.globalAlpha = sb.state === 'dead' ? 0.4 : 1;
    ctx.fillStyle = 'rgba(8,12,24,0.78)'; R().rr(ctx, x - 12, y - 4, w + 24, 44, 10); ctx.fill();
    ctx.fillStyle = '#c9a15a'; R().rr(ctx, x - 12, y - 4, 150, 16, 6); ctx.fill();
    R().text(ctx, 'THE SAILBACK', x - 4, y + 9, { size: 12, color: '#1a1f33' });
    R().text(ctx, sb.state === 'stagger' ? 'STAGGERED  x2 damage' : `phase ${sb.phase}`, x + w + 8, y + 9, { size: 11, align: 'right', color: sb.state === 'stagger' ? '#ffe08a' : 'rgba(243,232,201,0.7)' });
    ctx.fillStyle = '#10222a'; R().rr(ctx, x, y + 16, w, 16, 5); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#d8431f'); g.addColorStop(1, '#ff9a3a');
    ctx.fillStyle = g; R().rr(ctx, x, y + 16, Math.max(0, w * hp), 16, 5); ctx.fill();
    if (f.hitT > 0) { ctx.fillStyle = `rgba(255,255,255,${f.hitT / 20})`; R().rr(ctx, x, y + 16, Math.max(0, w * hp), 16, 5); ctx.fill(); }
    ctx.strokeStyle = 'rgba(243,232,201,0.8)'; ctx.lineWidth = 2;
    for (const k of [1 / 3, 2 / 3]) { ctx.beginPath(); ctx.moveTo(x + w * k, y + 14); ctx.lineTo(x + w * k, y + 34); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 1.5; R().rr(ctx, x, y + 16, w, 16, 5); ctx.stroke();
    ctx.restore();
    if (sb.rules && SBM().mouthOpen(sb) && sb.state === 'atk') R().text(ctx, 'MOUTH OPEN: shoot it', W / 2, y + 56, { size: 14, align: 'center', color: '#ffe08a', shadow: 'rgba(8,12,24,0.8)', sd: 2 });
  }

  // the creature at any spot (menu cards, how to play)
  function drawIcon(ctx, x, y, scale, o) {
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
    const oo = Object.assign({ walk: 0.25, T: 0, up: [-0.16, -0.7], rot: 0 }, o || {});
    ART().shadow(ctx, oo); ART().draw(ctx, oo);
    ctx.restore();
  }

  RY.RenderSB = { consume, update, drawFloor, drawAbove, drawBar, drawIcon };
})();
