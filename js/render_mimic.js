(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, HUD = C.HUD, TAU = Math.PI * 2, MM = RY.MM, M = RY.Mimic;
  const R = RY.Render, fx = R.fx, rr = R.rr, RE3 = RY.RenderE3;
  const CORAL = '#f26b3a', CREAM = '#f3e8c9', INK = '#141b2b', GOLD = '#ffd54a', ROSE = '#ff5fa2', PAPER = ['#ff5fa2', '#f3e8c9', '#ffd54a', '#6fd3c7', '#9a7cf2'];
  const rnd = (a, b) => a + Math.random() * (b - a);

  // a drawable tank of the given shape: `o` gives position and angles
  function model(type, o) {
    const def = M.shape(type).def, r = o.r || Math.min(def.r, 14);
    const t = Object.assign({ x: 0, y: 0, hull: 0, turret: 0, tread: 0, recoil: 0, alive: true, hp: 1, maxHp: 1, id: 1 }, o, { type, def, r, level: 1, vis: o.vis == null ? 1 : o.vis, heat: 0, stk: null, spin: o.mmSpin || 0, under: false });
    if (type === 'mole') t.ml = { st: 'up', p: 0 };
    if (type === 'skater') t.charges = t.maxCharges = MM.SKATER.charges;
    return t;
  }

  function burst(x, y, n, cols, sp, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(sp * 0.3, sp);
      fx.parts.push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(life * 0.6, life), max: life, size: rnd(2.4, 5), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: cols[i % cols.length], drag: 0.92 });
    }
  }
  const shock = (x, y, size, col, life) => fx.parts.push({ kind: 'shock', x, y, size, col, life, max: life, delay: 0 });
  const colorOf = (type) => (M.shape(type) ? M.shape(type).def.color : ROSE);
  const DIRT = ['#6b4a33', '#94704f', '#3e2a1c'];

  function consume(e) {
    switch (e.type) {
      case 'mimicXf': burst(e.x, e.y, 8, PAPER, 3.4, 34); shock(e.x, e.y, e.dir > 0 ? 40 : 56, '255,95,162', 18); break;
      case 'mimicRing': shock(e.x, e.y, e.radius, '255,170,205', 20); burst(e.x, e.y, 20, PAPER, 5, 36); fx.shake = Math.max(fx.shake, 5); break;
      case 'mimicSwap': burst(e.x, e.y, 8, [colorOf(e.from), colorOf(e.shape)], 3.2, 30); break;
      case 'mimicCollapse': burst(e.x, e.y, 34, PAPER.concat(colorOf(e.shape)), 5.5, 46); shock(e.x, e.y, 70, '255,95,162', 20); fx.shake = Math.max(fx.shake, 9); fx.flash = Math.max(fx.flash, 0.2); break;
      case 'mimicPip':
        burst(e.x, e.y, 14, PAPER, 4, 24); shock(e.x, e.y, 48, '255,95,162', 14); fx.shake = Math.max(fx.shake, 6); fx.flash = Math.max(fx.flash, 0.16); break;
      case 'mimicMend': shock(e.x, e.y, 26, '255,170,205', 14); break;
      case 'mimicDeny': shock(e.x, e.y, 24, '226,103,79', 12); break;
      case 'mimicMites': burst(e.x, e.y, 14, ['#a8cc3c', '#c8e66a', CREAM], 4, 28); break;
      case 'mimicDecoys': burst(e.x, e.y, 18, ['#f2a9c4', '#a8e8ec'], 3.4, 34); shock(e.x, e.y, 50, '255,200,230', 18); break;
      case 'mimicPoof': burst(e.x, e.y, 12, ['#f7f1de', '#f2a9c4'], 2.6, 36); break;
      case 'mimicGlue': shock(e.x, e.y, 28, '242,182,50', 14); break;
      case 'mimicGlueBreak': burst(e.x, e.y, 6, ['#f2b632'], 2.4, 18); break;
      case 'mimicRevive': burst(e.x, e.y, 16, ['#f2b632', '#fff3cf', CREAM], 3, 34); shock(e.x, e.y, 42, '255,214,120', 18); break;
      case 'mimicDig': burst(e.x, e.y, 12, DIRT, 2.2, 28); break;
      case 'mimicSurface': burst(e.x, e.y, 18, DIRT, 3.4, 34); shock(e.x, e.y, 44, '170,130,90', 16); fx.shake = Math.max(fx.shake, 3); break;
      case 'mimicPost': shock(e.x, e.y, 26, '154,124,242', 14); break;
      case 'mimicSnap': burst(e.x, e.y, 10, ['#9a7cf2', '#f1d27a'], 2.4, 22); break;
      case 'mimicWire': burst(e.x, e.y, 8, ['#f1d27a', '#ffffff'], 3, 16); break;
      case 'mimicNo': shock(e.x, e.y, 14, '226,103,79', 10); break;
      default: break;
    }
  }

  function ring(ctx, x, y, r, color) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke(); }

  function drawFloor(ctx, sim) {
    const p = sim.player;
    if (!sim.mim) return;
    for (const t of sim.tanks) if (t.alive && t.mmAlly) pip(ctx, t.x, t.y - t.r - 15, true);
    if (!p.alive || !M.ready(p)) return;
    const w = p.mmPost;
    if (p.mmType === 'binder') {
      const near = p.bd ? null : M.nearWreck(sim, p);
      for (const q of sim.mim.wrecks) {
        RE3.wreck(ctx, q, sim);
        if (q === near) { ring(ctx, q.x, q.y, 26, GOLD); R.text(ctx, 'SPACE', q.x, q.y - 30, { size: 10, align: 'center', color: GOLD, shadow: 'rgba(8,12,24,0.8)', sd: 1 }); }
        if (p.bd && p.bd.w === q.id) RE3.glueThread(ctx, p, q);
      }
    }
    if (p.nd) RE3.aimLine(ctx, sim, p);
    if (p.mmType === 'mirror') path(ctx, sim, p);
    if (w) {
      ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.ellipse(w.x + 2, w.y + 4, 10, 8, 0, 0, TAU); ctx.fill();
      if (w.t < 90 && fx.time % 10 < 4) ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#e9dcc0'; ctx.beginPath(); ctx.arc(w.x, w.y, 9, 0, TAU); ctx.fill(); ctx.strokeStyle = '#46309a'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.fillStyle = '#9a7cf2'; ctx.beginPath(); ctx.arc(w.x, w.y, 6, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    }
  }

  // the Mirror's shot, every bounce included
  function path(ctx, sim, p) {
    const pts = RY.Enemies3.aimPath(sim, p, p.turret, p.def.ric);
    ctx.save(); ctx.setLineDash([3, 6]); ctx.lineWidth = 1.5;
    for (let i = 0; i + 3 < pts.length; i += 2) { ctx.strokeStyle = `rgba(200,235,255,${Math.max(0.15, 0.6 - i * 0.07)})`; ctx.beginPath(); ctx.moveTo(pts[i], pts[i + 1]); ctx.lineTo(pts[i + 2], pts[i + 3]); ctx.stroke(); }
    ctx.restore();
  }

  function drawWire(ctx, p) {
    const w = p.mmPost, l = Math.hypot(p.x - w.x, p.y - w.y) || 1, k = l / MM.TWINE.len;
    ctx.save(); ctx.lineCap = 'round';
    if (!w.live) { ctx.strokeStyle = 'rgba(200,190,170,0.5)'; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]); }
    else { ctx.strokeStyle = k > 0.85 ? '#e2674f' : '#7a4fc8'; ctx.lineWidth = 3.2; }
    ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    if (w.live) { ctx.strokeStyle = '#f1d27a'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.lineDashOffset = -fx.time * 0.8; ctx.beginPath(); ctx.moveTo(w.x, w.y); ctx.lineTo(p.x, p.y); ctx.stroke(); }
    ctx.restore();
  }

  function pip(ctx, x, y, on) {
    ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 4.5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 4.5, y); ctx.closePath();
    ctx.fillStyle = on ? ROSE : 'rgba(20,27,43,0.55)'; ctx.fill(); ctx.strokeStyle = on ? '#ffe3ef' : 'rgba(255,95,162,0.45)'; ctx.lineWidth = 1.3; ctx.stroke();
  }
  function pips(ctx, p) { for (let i = 0; i < MM.PIPS; i++) pip(ctx, p.x + (i - 1) * 12, p.y - p.r - 15, i < p.mmPips); }

  function shapeAt(ctx, p, type, sx, sy, alpha) {
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(p.x, p.y); ctx.scale(sx, sy); ctx.translate(-p.x, -p.y);
    R.drawTank(ctx, model(type, Object.assign({}, p, { r: p.r })));
    ctx.restore();
  }

  // one tank flowing into another; `a` and `b` are drawable tanks at the same spot
  function flow(ctx, a, b, k) {
    const at = (t) => (c) => R.drawTank(c, Object.assign({}, t, { x: 0, y: 0, noShadow: true, stk: null }));
    ctx.fillStyle = RY.PALETTE.shadow; ctx.beginPath(); ctx.ellipse(b.x + 4, b.y + 6, b.r * 1.3, b.r * 1.05, b.hull, 0, TAU); ctx.fill();
    if (!RY.Morph.draw(ctx, b.x, b.y, at(a), at(b), k, b.hull + Math.PI, ROSE)) R.drawTank(ctx, k < 0.5 ? a : b);
  }
  const plain = (p) => Object.assign({}, p, { type: 'player', def: RY.TANKS.player, heat: 0 });
  const formed = (p, type) => model(type, Object.assign({}, p, { r: p.r }));

  function drawPlayer(ctx, p) {
    const k = p.mmT / MM.XF_DUR;
    if (k < 1) { flow(ctx, plain(p), formed(p, p.mmType), k); return; }
    if (p.mmPost) drawWire(ctx, p);
    if (p.under) {
      RE3.mound(ctx, Object.assign({}, p, { ml: { st: 'down', p: 0 } }));
      ctx.strokeStyle = GOLD; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 13, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.mmDig / MM.MOLE.max)); ctx.stroke();
    } else {
      if (p.iframes > 0 && !p.mmDash && fx.time % 6 < 2) ctx.globalAlpha = 0.45;
      if (p.mmSwap > 0 && p.mmFrom) flow(ctx, formed(p, p.mmFrom), formed(p, p.mmType), 1 - p.mmSwap / MM.SWAP);
      else shapeAt(ctx, p, p.mmType, 1, 1, p.mmType === 'phantom' ? p.mmVis : 1);
      ctx.globalAlpha = 1;
    }
    pips(ctx, p);
  }

  function drawLeaving(ctx, p, k) { shapeAt(ctx, p, p.mmType, 1 - k * 0.9, 1 + k * 0.3, 1 - k); }

  function reticle(ctx, p, mx, my) {
    if (!M.ready(p)) return false;
    if (p.mmWheel) return true;
    if (p.mmType === 'lobber') {
      ctx.save(); ctx.strokeStyle = 'rgba(217,150,255,0.7)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(mx, my, C.MORTAR_BLAST, 0, TAU); ctx.stroke(); ctx.restore();
    } else if (p.mmType === 'mason') {
      const cx = Math.floor(mx / C.CELL), cy = Math.floor((my - HUD) / C.CELL), ok = Math.hypot((cx + 0.5) * C.CELL - p.x, (cy + 0.5) * C.CELL - p.y) <= MM.MASON.reach;
      ctx.save(); ctx.strokeStyle = ok ? 'rgba(243,232,201,0.8)' : 'rgba(226,103,79,0.6)'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 4]); ctx.strokeRect(cx * C.CELL + 1, cy * C.CELL + HUD + 1, C.CELL - 2, C.CELL - 2); ctx.restore();
    }
    return false;
  }

  // ---------- the wheel (screen space, over the world) ----------
  function drawScreen(ctx, sim) {
    const p = sim.player, w = p && p.mmWheel;
    if (!w || !p.alive) return;
    const W = MM.WHEEL, n = M.SHAPES.length, cur = p.mmType, sel = w.sel || cur, s = M.shape(sel), a0 = Math.min(1, (w.t + 2) / 8);
    ctx.save(); ctx.globalAlpha = a0;
    ctx.fillStyle = 'rgba(10,14,26,0.62)'; ctx.fillRect(0, HUD, RY.LW, RY.LH - HUD);
    ctx.translate(0, HUD);
    if (w.sel) {
      const i = M.SHAPES.findIndex((q) => q.type === w.sel), a = -Math.PI / 2 + (i / n) * TAU, h = Math.PI / n;
      ctx.fillStyle = 'rgba(255,213,74,0.2)'; ctx.beginPath(); ctx.arc(W.x, W.y, W.r + 34, a - h, a + h); ctx.arc(W.x, W.y, 128, a + h, a - h, true); ctx.closePath(); ctx.fill();
    }
    M.SHAPES.forEach((q, i) => {
      const on = q.type === sel, at = M.spot(i, W.r + (on ? 6 : 0)), rad = on ? 32 : 25;
      ctx.fillStyle = 'rgba(8,12,24,0.45)'; ctx.beginPath(); ctx.arc(at.x + 2, at.y + 4, rad, 0, TAU); ctx.fill();
      ctx.fillStyle = on ? '#fffaf0' : '#cdbf96'; ctx.beginPath(); ctx.arc(at.x, at.y, rad, 0, TAU); ctx.fill();
      ctx.strokeStyle = on ? CORAL : q.type === cur ? ROSE : 'rgba(20,27,43,0.35)'; ctx.lineWidth = on ? 4 : q.type === cur ? 3 : 1.5; ctx.stroke();
      R.drawTank(ctx, model(q.type, { x: at.x, y: at.y, r: on ? 14 : 11, hull: -0.5, turret: -0.5 }));
    });
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; ctx.beginPath(); ctx.arc(W.x + 4, W.y + 6, 124, 0, TAU); ctx.fill();
    ctx.fillStyle = CREAM; ctx.beginPath(); ctx.arc(W.x, W.y, 124, 0, TAU); ctx.fill(); ctx.strokeStyle = s.def.color; ctx.lineWidth = 5; ctx.stroke();
    preview(ctx, sel, w.t);
    R.text(ctx, s.def.name.toUpperCase(), W.x, W.y - 8, { size: 21, align: 'center', color: INK });
    R.text(ctx, 'Click: ' + s.weapon, W.x, W.y + 15, { size: 13, align: 'center', color: '#b8431d' });
    R.text(ctx, 'Space: ' + s.ability, W.x, W.y + 34, { size: 13, align: 'center', color: '#b8431d' });
    lines(s.line, 30).forEach((t, i) => R.text(ctx, t, W.x, W.y + 57 + i * 15, { size: 12, align: 'center', weight: 'normal', color: 'rgba(20,27,43,0.75)' }));
    R.text(ctx, w.sel && w.sel !== cur ? 'release Tab to morph' : 'point at a tank', W.x, W.y + 100, { size: 11, align: 'center', weight: 'normal', color: 'rgba(20,27,43,0.55)' });
    ctx.restore();
  }
  // the tank in the hub flows from one pointed-at shape to the next
  const hub = { from: null, to: null, t: 0, last: -1 };
  function preview(ctx, sel, t) {
    if (t < hub.last || !hub.to) { hub.from = null; hub.to = sel; }
    if (sel !== hub.to) { hub.from = hub.to; hub.to = sel; hub.t = t; }
    hub.last = t;
    const at = (type) => model(type, { x: MM.WHEEL.x, y: MM.WHEEL.y - 62, r: 20, hull: -0.5, turret: -0.5 }), k = (t - hub.t) / MM.HUB;
    if (hub.from && k < 1) flow(ctx, at(hub.from), at(sel), k); else R.drawTank(ctx, at(sel));
  }
  function lines(str, max) {
    const out = ['']; for (const w of str.split(' ')) { const l = out[out.length - 1]; if (l && (l + ' ' + w).length > max) out.push(w); else out[out.length - 1] = l ? l + ' ' + w : w; }
    return out;
  }

  // ---------- HUD ----------
  function slots(p) {
    const s = M.shape(p.mmType) || M.SHAPES[0], on = M.ready(p) && !p.mmWheel;
    return [
      { key: 'CLICK', name: s.weapon, icon: 'gun', on: on && !p.under, cd: Math.min(1, Math.max(0, p.cool || 0) / Math.max(1, s.def.cooldown)) },
      { key: 'SPACE', name: s.ability, icon: 'ability', on, cd: M.abilityCd(p), active: !!p.under || !!p.mmPost || !!p.bd },
      { key: 'HOLD TAB', name: 'MORPH', icon: 'wheel', on: M.ready(p) && !p.under, cd: 0, active: !!p.mmWheel }
    ];
  }
  function mask(ctx, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-9, -6); ctx.quadraticCurveTo(0, -10, 9, -6); ctx.quadraticCurveTo(9, 6, 0, 9); ctx.quadraticCurveTo(-9, 6, -9, -6); ctx.closePath(); ctx.stroke();
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 3.8, -1.5, 2.2, 1.5, s * 0.3, 0, TAU); ctx.fill(); }
  }
  function icon(ctx, name, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round';
    if (name === 'gun') { ctx.beginPath(); ctx.arc(-3, 0, 5, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(9, 0); ctx.stroke(); }
    else if (name === 'ability') { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * TAU / 10, r = i % 2 ? 3.4 : 8.5; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
    else if (name === 'wheel') { for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.beginPath(); ctx.arc(Math.cos(a) * 7, Math.sin(a) * 7, 1.8, 0, TAU); ctx.fill(); } }
    else return false;
    return true;
  }
  function gauges(ctx, p) {
    if (!owns(p)) return;
    const s = M.shape(p.mmType), x = 812;
    R.text(ctx, s.def.name.toUpperCase(), x, 20, { size: 12, color: CREAM });
    for (let i = 0; i < MM.PIPS; i++) {
      const px = x + 8 + i * 18, on = i < p.mmPips;
      ctx.beginPath(); ctx.moveTo(px, 27); ctx.lineTo(px + 6, 33); ctx.lineTo(px, 39); ctx.lineTo(px - 6, 33); ctx.closePath();
      ctx.fillStyle = on ? ROSE : 'rgba(243,232,201,0.1)'; ctx.fill(); ctx.strokeStyle = on ? '#ffe3ef' : 'rgba(255,95,162,0.45)'; ctx.lineWidth = 1.3; ctx.stroke();
    }
    if (p.mmType === 'skater') for (let i = 0; i < MM.SKATER.charges; i++) { ctx.fillStyle = i < p.mmCharges ? '#f7e04a' : 'rgba(243,232,201,0.15)'; rr(ctx, x + 66 + i * 18, 29, 14, 8, 3); ctx.fill(); }
  }
  const owns = M.owns;

  function howtoArt(ctx) {
    ['needle', 'mirage', 'bulwark', 'hound', 'skater'].forEach((t, i) => { const a = -Math.PI / 2 + i * TAU / 5; R.drawTank(ctx, model(t, { x: Math.cos(a) * 31, y: Math.sin(a) * 31, r: 9, hull: a, turret: a })); });
    mask(ctx, '#b8431d');
  }

  RY.RenderMimic = { consume, owns, drawFloor, drawPlayer, drawLeaving, drawScreen, reticle, gauges, slots, icon, tabIcon: mask, howtoArt, model, noMarks: () => false };
})();
