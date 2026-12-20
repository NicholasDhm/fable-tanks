(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const R = () => RY.Render;
  const INK = '#141b2b', CREAM = '#f3e8c9', CORAL_D = '#b8431d';

  // one row along the bottom: a tab per registered form, the current form's ability slots, then its gauges
  const TW = 44, TG = 6, SW = 60, SG = 8, GAP = 16, PAD = 10, BH = 46, GW = 140;

  // pure geometry; the tabs sit at a fixed spot (sized for the form with the most slots) so they do not jump when the form changes
  function layout(nTabs, nSlots, maxSlots, W, H, gaugeMax, gaugeNow) {
    const tabsW = nTabs * TW + Math.max(0, nTabs - 1) * TG, slotsW = (n) => n * SW + Math.max(0, n - 1) * SG;
    const full = tabsW + (maxSlots ? GAP + slotsW(maxSlots) : 0) + (gaugeMax ? GAP + GW : 0), x0 = Math.round((W - full) / 2), y0 = H - 54;
    const tabs = [], slots = [];
    for (let i = 0; i < nTabs; i++) tabs.push({ x: x0 + i * (TW + TG), y: y0, w: TW, h: BH });
    const sx = x0 + tabsW + GAP;
    for (let i = 0; i < nSlots; i++) slots.push({ x: sx + i * (SW + SG), y: y0, w: SW, h: BH });
    let right = nSlots ? sx + slotsW(nSlots) : x0 + tabsW, gauge = null;
    if (gaugeNow) { gauge = { x: right + GAP, y: y0, w: GW, h: BH }; right = gauge.x + GW; }
    return { panel: { x: x0 - PAD, y: y0 - 8, w: right - x0 + PAD * 2, h: 58 }, tabs, slots, gauge };
  }

  function drawTab(ctx, f, p, r, cur) {
    const rr = R().rr, lock = RY.Forms.lock(f.id, p), locked = lock > 0, cx = r.x + r.w / 2;
    ctx.fillStyle = cur ? f.color : locked ? 'rgba(243,232,201,0.28)' : CREAM; rr(ctx, r.x, r.y, r.w, r.h, 6); ctx.fill();
    if (cur) { ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.5; rr(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 5); ctx.stroke(); }
    ctx.save(); ctx.translate(cx, r.y + 17);
    if (f.render.tabIcon) f.render.tabIcon(ctx, cur ? INK : locked ? 'rgba(184,67,29,0.5)' : CORAL_D);
    ctx.restore();
    if (locked && f.lockMax) {
      const k = Math.min(1, lock / f.lockMax);
      ctx.save(); ctx.translate(cx, r.y + 17); ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#e2674f'; ctx.beginPath(); ctx.arc(0, 0, 14, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke();
      ctx.restore();
    }
    R().text(ctx, f.keyLabel, cx, r.y + 41, { size: 11, align: 'center', color: cur ? INK : locked ? 'rgba(20,27,43,0.5)' : INK });
  }

  function drawSlot(ctx, f, sl, r) {
    const R_ = R(), rr = R_.rr, usable = sl.on && sl.ok !== false, ready = usable && sl.cd <= 0, cx = r.x + r.w / 2, ic = f.hud.iconColor || CORAL_D;
    ctx.fillStyle = usable ? CREAM : 'rgba(243,232,201,0.28)'; rr(ctx, r.x, r.y, r.w, r.h, 6); ctx.fill();
    if (usable && f.hud.tint) { ctx.fillStyle = f.hud.tint; rr(ctx, r.x, r.y, r.w, r.h, 6); ctx.fill(); }
    if (ready || sl.active) { ctx.strokeStyle = sl.active ? sl.activeColor || f.color : f.color; ctx.lineWidth = 2; rr(ctx, r.x, r.y, r.w, r.h, 6); ctx.stroke(); }
    ctx.save(); ctx.translate(cx, r.y + 17);
    const col = usable ? ic : 'rgba(184,67,29,0.5)';
    if (!(f.render.icon && f.render.icon(ctx, sl.icon, col) !== false)) { ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(-8, 7); ctx.lineTo(4, -4); ctx.stroke(); ctx.beginPath(); ctx.arc(6, -6, 4, 0.6, 5.2); ctx.stroke(); }
    ctx.restore();
    if (sl.cd > 0 && sl.on) {
      ctx.save(); rr(ctx, r.x, r.y, r.w, r.h, 6); ctx.clip(); ctx.fillStyle = 'rgba(20,27,43,0.62)';
      ctx.beginPath(); ctx.moveTo(cx, r.y + 23); ctx.arc(cx, r.y + 23, 50, -Math.PI / 2, -Math.PI / 2 - TAU * Math.min(1, sl.cd), true); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    R_.text(ctx, sl.name, cx, r.y + 41, { size: sl.name.length > 8 ? 8.5 : 9.5, align: 'center', color: usable ? INK : 'rgba(20,27,43,0.5)' });
    R_.text(ctx, sl.key, cx, r.y - 1, { size: 9.5, align: 'center', color: CREAM, shadow: 'rgba(8,12,24,0.8)', sd: 1 });
    if (sl.cost) {
      const x = r.x + r.w;
      ctx.fillStyle = usable ? f.hud.costColor || f.color : 'rgba(106,69,200,0.45)'; ctx.beginPath(); ctx.moveTo(x - 17, r.y + 7); ctx.lineTo(x - 13, r.y + 3); ctx.lineTo(x - 9, r.y + 7); ctx.lineTo(x - 13, r.y + 11); ctx.closePath(); ctx.fill();
      R_.text(ctx, String(sl.cost), x - 7, r.y + 11, { size: 9, color: usable ? ic : 'rgba(58,42,138,0.5)' });
    }
  }

  function draw(ctx, p) {
    const forms = RY.Forms.list();
    if (!forms.length) return;
    const W = COLS * CELL, H = ROWS * CELL + HUD, cur = RY.Forms.get(p.form);
    const slots = cur && cur.hud.slots ? cur.hud.slots(p) : [];
    const maxSlots = forms.reduce((m, f) => Math.max(m, f.hud.slots ? f.hud.slots(p).length : 0), 0);
    const hasGauge = (f) => !!f.render.gauges, gauges = cur && hasGauge(cur);
    const L = layout(forms.length, slots.length, maxSlots, W, H, forms.some(hasGauge), gauges);
    ctx.save();
    if (p.alive && p.y + HUD > L.panel.y - 58 && p.x > L.panel.x - 40 && p.x < L.panel.x + L.panel.w + 40) ctx.globalAlpha = 0.25;
    ctx.fillStyle = 'rgba(10,14,26,0.62)'; R().rr(ctx, L.panel.x, L.panel.y, L.panel.w, L.panel.h, 10); ctx.fill();
    forms.forEach((f, i) => drawTab(ctx, f, p, L.tabs[i], f === cur));
    slots.forEach((sl, i) => drawSlot(ctx, cur, sl, L.slots[i]));
    if (L.gauge) {
      // a form's gauges are laid out for the top bar (they start near x 812, y 9); shift them into the dock
      ctx.strokeStyle = 'rgba(243,232,201,0.2)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(L.gauge.x - GAP / 2, L.gauge.y + 2); ctx.lineTo(L.gauge.x - GAP / 2, L.gauge.y + BH - 2); ctx.stroke();
      ctx.save(); ctx.translate(L.gauge.x - 812, L.gauge.y + 3); cur.render.gauges(ctx, p); ctx.restore();
    }
    ctx.restore();
  }

  RY.FormsHud = { layout, draw, TW, SW, GW };
})();
