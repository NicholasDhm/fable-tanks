(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, LW = RY.LW, LH = RY.LH, HUD = C.HUD, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TAU = Math.PI * 2;
  const W = COLS * CELL, H = ROWS * CELL, P = RY.PALETTE;
  const R = () => RY.Render, A = () => RY.Audio, I = () => RY.Input, E = () => RY.Expedition, HZ = () => RY.Hazards, RX = () => RY.RenderExp;
  const api = () => RY.Main.coopApi;
  const ink = () => P.ink, dimInk = 'rgba(20,27,43,0.6)';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const ui = { page: 'select', sel: 0, form: 'tank', t: 0, hl: {}, px: -1, py: -1, sim: null, paused: false, banner: null, endT: 0, result: null, dangerT: 0, treadT: 0, slide: null, progress: {} };
  const defs = () => E().defs();

  // ---------- lifecycle ----------
  function open() {
    ui.page = 'select'; ui.t = 0; ui.hl = {}; ui.px = I().mouse.x; ui.py = I().mouse.y; ui.sim = null; ui.paused = false; ui.banner = null; ui.result = null; ui.slide = null;
    ui.progress = E().loadProgress();
    ui.sel = Math.max(0, Math.min(ui.sel, defs().length - 1));
    I().clear();
  }
  function formAudio(sim) {
    const pl = sim.player, on = sim.status === 'play' && pl.alive && !ui.paused;
    RY.Forms.audioFrame(A(), sim, on);
  }
  function toMenu() {
    ui.page = 'closing';
    A().sfx('ui'); A().music(null); A().setTread(0); A().expLoop({}); A().expScene(null); RY.Forms.silence(A());
    api().go('fade', () => { ui.sim = null; api().enterMenu(); RY.Main.menu.sel = 'expeditions'; });
  }
  function start(ei) {
    A().init(); A().sfx('ui');
    const form = ui.form;
    api().go('fade', () => {
      ui.sel = ei;
      ui.sim = E().create(ei, { mode: form === 'director' ? 'director' : 'campaign', seed: (Math.random() * 1e9) | 0 });
      R().reset();
      ui.page = 'intro'; ui.t = 0; ui.paused = false; ui.banner = null; ui.result = null; ui.endT = 0;
      A().music(null); A().setTread(0); A().jingle('intro');
      api().setState('exped'); I().clear();
    });
  }
  function save(cleared) {
    const ex = ui.sim.exp;
    ui.progress = E().saveProgress(ex.def.id, ex.best, cleared, Math.round(ex.ticks / 60)) ? E().loadProgress() : ui.progress;
  }

  // ---------- select screen ----------
  const CARD = { w: 296, h: 330, y: 140, gap: 22 }, PER = EX.PER_PAGE;
  const pageOf = (i) => Math.floor(i / PER);
  const pages = () => Math.ceil(defs().length / PER);
  // the cards of page p, centred when the page is not full
  function onPage(p) { const a = p * PER; return { a, b: Math.min(defs().length, a + PER) }; }
  function cardX(i) {
    const { a, b } = onPage(pageOf(i)), k = b - a;
    return LW / 2 - (k * CARD.w + (k - 1) * CARD.gap) / 2 + (i - a) * (CARD.w + CARD.gap);
  }
  // move the selection to card i; crossing to another page slides that page in from side d
  function choose(i, d) {
    const p0 = pageOf(ui.sel);
    ui.sel = i; A().sfx('tick');
    if (pageOf(i) !== p0) ui.slide = { from: p0, dir: d, t: 0 };
  }
  // the < > buttons: the same slot on the next or previous page
  function turn(d) {
    const np = pages(), p = (pageOf(ui.sel) + d + np) % np;
    choose(Math.min(defs().length - 1, p * PER + ui.sel % PER), d);
  }
  function rects() {
    if (ui.page !== 'select') {
      if (ui.page === 'result') return [{ id: 'again', x: 300, y: 384, w: 440, h: 44 }, { id: 'pick', x: 300, y: 436, w: 440, h: 44 }, { id: 'menu', x: 300, y: 488, w: 440, h: 44 }];
      return [];
    }
    const { a, b } = onPage(pageOf(ui.sel)), r = [];
    for (let i = a; i < b; i++) r.push({ id: 'c' + i, x: cardX(i), y: CARD.y, w: CARD.w, h: CARD.h });
    if (pages() > 1) r.push({ id: 'prev', x: 10, y: CARD.y + CARD.h / 2 - 30, w: 36, h: 60 }, { id: 'next', x: LW - 46, y: CARD.y + CARD.h / 2 - 30, w: 36, h: 60 });
    r.push({ id: 'tank', x: 372, y: 494, w: 140, h: 40 }, { id: 'director', x: 524, y: 494, w: 170, h: 40 }, { id: 'go', x: 400, y: 552, w: 240, h: 50 }, { id: 'back', x: 60, y: 606, w: 120, h: 40 });
    return r;
  }
  function pointer() {
    const rs = rects(), m = I().mouse;
    const hit = rs.find((r) => m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h);
    if (m.x !== ui.px || m.y !== ui.py) {
      if (hit && ui.page === 'select' && hit.id[0] === 'c' && +hit.id.slice(1) !== ui.sel) { ui.sel = +hit.id.slice(1); A().sfx('tick'); }
      if (hit && ui.page === 'result' && hit.id !== ui.rsel) { ui.rsel = hit.id; A().sfx('tick'); }
      ui.px = m.x; ui.py = m.y;
    }
    for (const r of rs) { const on = ui.page === 'result' ? r.id === ui.rsel : r.id === 'c' + ui.sel || (r.id === ui.form) || (hit && hit.id === r.id); ui.hl[r.id] = (ui.hl[r.id] || 0) + ((on ? 1 : 0) - (ui.hl[r.id] || 0)) * 0.28; }
    return hit;
  }

  function selectUpdate() {
    api().updateDemo(); A().music('title');
    const hit = pointer(), back = I().take('back');
    I().take('pause');
    const n = defs().length;
    if (ui.slide && ++ui.slide.t >= EX.PAGE_SLIDE) ui.slide = null;
    if (I().take('left')) choose((ui.sel + n - 1) % n, -1);
    if (I().take('right')) choose((ui.sel + 1) % n, 1);
    if (I().take('up') || I().take('down')) { ui.form = ui.form === 'tank' ? 'director' : 'tank'; A().sfx('tick'); }
    const click = I().take('click'), enter = I().take('enter');
    if (back) { toMenu(); return; }
    if (click && hit) {
      if (hit.id === 'back') { toMenu(); return; }
      if (hit.id === 'tank' || hit.id === 'director') { ui.form = hit.id; A().sfx('tick'); return; }
      if (hit.id === 'go') { start(ui.sel); return; }
      if (hit.id === 'prev' || hit.id === 'next') { turn(hit.id === 'prev' ? -1 : 1); return; }
      if (hit.id[0] === 'c') { const i = +hit.id.slice(1); if (i === ui.sel) start(i); else { ui.sel = i; A().sfx('tick'); } }
    } else if (enter) start(ui.sel);
  }

  // ---------- play ----------
  function dangerLevel(sim) {
    const b = sim.exp.boss;
    if (b && b.state === 'fight') return Math.min(1, 0.55 + 0.2 * ((b.phase || 1) - 1) + 0.1 * (1 - b.hp / b.max));
    let d = 0;
    for (const t of sim.tanks) if (t.team === 'e' && t.alive) d += C.DANGER[t.type] || 0.5;
    return Math.min(1, d / 3.2);
  }

  function loops(sim, on) {
    const ex = sim.exp, b = ex.boss;
    let charge = 0, beam = 0, grind = 0;
    for (const g of ex.gates.concat(ex.carry)) {
      const st = HZ().gateState(g, ex.clock);
      if (st.s === 'charge') charge = Math.max(charge, st.k); else if (st.s === 'fire') beam = 1;
    }
    for (const sl of ex.sl || []) if (Math.abs(sl.vel) > 0.6) grind = 1;
    let suck = 0;
    const B = b && RY.ExpMods.bossOf(b);
    if (B && B.loops) {
      const o = B.loops(sim, b);
      charge = Math.max(charge, o.charge || 0); if (o.beam) beam = 1; suck = o.suck || 0;
    }
    const alive = on != null ? on : sim.player.alive && ex.state === 'play' && !ui.paused;
    A().expLoop(alive ? { charge, beam, suck, grind } : {});
    A().expScene(sim, alive);
  }

  function playUpdate() {
    const sim = ui.sim, ex = sim.exp;
    I().take('back');
    if (I().take('pause')) { ui.paused = !ui.paused; A().sfx('ui'); if (ui.paused) A().setTread(0); }
    if (ui.paused) { A().expLoop({}); A().expScene(sim, false); formAudio(sim); if (I().take('quit')) toMenu(); return; }
    const input = I().playerInput();
    E().update(sim, ex.state === 'play' ? input : { mx: 0, my: 0 });
    for (const e of sim.events) {
      if (e.type === 'expRoom') {
        if (e.how === 'restart') R().reset();
        ui.banner = { t: 0, n: ex.ri + 1, name: ex.room.name, how: e.how };
        save(false);
      }
    }
    R().consume(sim.events, sim);
    api().playAudio(sim.events);
    for (const e of sim.events) if (e.type.startsWith('exp') && e.type !== 'expComplete') A().sfx(e.type, e);
    R().update(sim);
    if (ui.banner) ui.banner.t++;
    const b = ex.boss;
    A().music(b && b.state !== 'dormant' && b.state !== 'dead' ? 'boss' : 'game');
    if (--ui.dangerT <= 0) { ui.dangerT = 20; A().setDanger(dangerLevel(sim)); }
    if (--ui.treadT <= 0) { ui.treadT = 6; let sp = 0; for (const t of sim.tanks) if (t.alive) sp += Math.hypot(t.vx || 0, t.vy || 0) / 6; A().setTread(Math.min(1, sp)); }
    loops(sim);
    formAudio(sim);
    if (ex.state === 'complete' || ex.state === 'failed') {
      if (++ui.endT === 1) {
        A().music(null); A().setTread(0); A().expLoop({}); A().expScene(sim, false); RY.Forms.silence(A());
        if (ex.state === 'complete') { A().jingle('victory'); save(true); } else { A().jingle('gameover'); save(false); }
      }
      if (ui.endT >= (ex.state === 'complete' ? 150 : 80)) {
        ui.result = { won: ex.state === 'complete', ri: ex.best, time: ex.ticks / 60, deaths: ex.deaths, lives: ex.lives, form: ui.form };
        ui.page = 'result'; ui.t = 0; ui.hl = {}; ui.rsel = 'again'; ui.px = I().mouse.x; ui.py = I().mouse.y; I().clear();
      }
    }
  }

  function resultUpdate() {
    const sim = ui.sim;
    R().update(sim);
    const hit = pointer();
    I().take('pause');
    const ids = rects().map((r) => r.id);
    if (I().take('up')) { ui.rsel = ids[(ids.indexOf(ui.rsel) + ids.length - 1) % ids.length]; A().sfx('tick'); }
    if (I().take('down')) { ui.rsel = ids[(ids.indexOf(ui.rsel) + 1) % ids.length]; A().sfx('tick'); }
    const click = I().take('click'), enter = I().take('enter'), back = I().take('back');
    const act = click && hit ? hit.id : enter && ui.t > 30 ? ui.rsel : back ? 'pick' : null;
    if (!act) return;
    if (act === 'again') start(ui.sel);
    else if (act === 'pick') { A().sfx('ui'); api().go('fade', () => { open(); }); }
    else if (act === 'menu') toMenu();
  }

  function update() {
    ui.t++;
    if (ui.page === 'closing') return;
    if (ui.page === 'select') { selectUpdate(); return; }
    if (ui.page === 'intro') {
      R().update(ui.sim);
      if (ui.t >= 150 || (I().take('confirm') && ui.t > 25)) { ui.page = 'play'; ui.t = 0; ui.banner = { t: 0, n: 1, name: ui.sim.exp.room.name, how: 'start' }; A().music('game'); A().setDanger(dangerLevel(ui.sim)); I().clear(); }
      return;
    }
    if (ui.page === 'play') { playUpdate(); return; }
    if (ui.page === 'result') resultUpdate();
  }

  // ---------- drawing ----------
  const hint = (ctx, s, y) => R().text(ctx, s, LW / 2, y, { size: 14, align: 'center', color: 'rgba(243,232,201,0.65)', weight: 'normal' });

  // an `always` mod's tag shows when a room fills its field; the mods an expedition lists always show theirs, first
  const usesMod = (def, m) => (m.uses ? m.uses(def) : def.rooms.some((r) => { const v = r[m.field]; return Array.isArray(v) ? v.length > 0 : !!v; }));
  function tagsOf(def) {
    const rows = def.rooms.map((r) => r.rows.join('')).join(''), mods = RY.ExpMods.of(def);
    const t = mods.filter((m) => !m.always && m.label).map((m) => m.label);
    if (def.rooms.some((r) => r.gates && r.gates.length)) t.push('Lance Gates');
    if (rows.includes('i')) t.push('Ice');
    if (/[><v^]/.test(rows)) t.push('Conveyors');
    for (const m of mods) if (m.always && m.label && usesMod(def, m)) t.push(m.label);
    if (rows.includes('o')) t.push('Barrels');
    if (rows.includes('s')) t.push('Unseen turrets');
    if (def.rooms.some((r) => r.sealed)) t.push('Sealed rooms');
    return t.concat(def.tags || []);
  }

  function chain(ctx, x, y, n, cur, done, gap) {
    ctx.strokeStyle = 'rgba(20,27,43,0.3)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (n - 1) * gap, y); ctx.stroke();
    for (let i = 0; i < n; i++) {
      const cx = x + i * gap, boss = i === n - 1;
      ctx.fillStyle = i < done ? P.gold : P.paperDark; ctx.beginPath(); ctx.arc(cx, y, boss ? 10 : 8, 0, TAU); ctx.fill();
      ctx.strokeStyle = i === cur ? P.coral : 'rgba(20,27,43,0.4)'; ctx.lineWidth = i === cur ? 3 : 1.5; ctx.stroke();
      if (boss) { ctx.fillStyle = i < done ? P.ink : 'rgba(20,27,43,0.5)'; for (let k = 0; k < 6; k++) { const a = k * TAU / 6; ctx.fillRect(cx + Math.cos(a) * 5 - 1, y + Math.sin(a) * 5 - 1, 2, 2); } }
    }
  }

  // a chain of n rooms centred on mid; longer chains keep the width a five-room chain has at this gap
  function chainMid(ctx, mid, y, n, cur, done, gap) {
    const g = n > 5 ? gap * 4 / (n - 1) : gap;
    chain(ctx, mid - (n - 1) * g / 2, y, n, cur, done, g);
    return g;
  }
  const bossName = (def) => { const bt = E().bossTitle(def); return bt.sub ? `${bt.name.toUpperCase()}  ${bt.sub}` : bt.name.toUpperCase(); };

  function button(ctx, r, label, on, sub) {
    const h = ui.hl[r.id] || 0;
    ctx.fillStyle = P.paperDark; R().rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = on ? P.coral : h > 0.5 ? P.coral : P.paper; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
    const c = on || h > 0.5;
    R().text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + (sub ? 2 : 7), { size: 18, align: 'center', color: c ? P.paper : ink() });
    if (sub) R().text(ctx, sub, r.x + r.w / 2, r.y + r.h / 2 + 18, { size: 11, align: 'center', weight: 'normal', color: c ? 'rgba(255,250,240,0.85)' : dimInk });
  }

  function cards(ctx, p, dx) {
    const { a, b } = onPage(p);
    for (let i = a; i < b; i++) {
      const d = defs()[i];
      const x = cardX(i) + dx, y = CARD.y - 6 * (ui.hl['c' + i] || 0), pr = ui.progress[d.id] || { best: 0, cleared: false, time: 0 };
      api().card(x, y, CARD.w, CARD.h);
      const mid = x + CARD.w / 2, sel = i === ui.sel;
      if (sel) { ctx.strokeStyle = P.coral; ctx.lineWidth = 4; R().rr(ctx, x - 3, y - 3, CARD.w + 6, CARD.h + 6, 16); ctx.stroke(); }
      R().text(ctx, `EXPEDITION ${i + 1}`, mid, y + 40, { size: 13, align: 'center', color: dimInk });
      R().text(ctx, d.name, mid, y + 72, { size: d.name.length > 18 ? 21 : 24, align: 'center', color: ink() });
      // the floor colours of the expedition
      ctx.fillStyle = d.palette.floor; R().rr(ctx, mid - 60, y + 84, 120, 10, 5); ctx.fill();
      ctx.fillStyle = d.palette.wallTop; R().rr(ctx, mid - 60, y + 84, 36, 10, 5); ctx.fill();
      ctx.fillStyle = d.palette.brk; R().rr(ctx, mid + 24, y + 84, 36, 10, 5); ctx.fill();
      const lines = wrap(ctx, d.blurb, 236, 13);
      lines.forEach((l, k) => R().text(ctx, l, mid, y + 122 + k * 17, { size: 13, align: 'center', weight: 'normal', color: dimInk }));
      const tags = tagsOf(d);
      let tx = x + 22, ty = y + 178;
      for (const tg of tags) {
        ctx.font = 'bold 11px "Trebuchet MS", Verdana, sans-serif'; const tw = ctx.measureText(tg).width + 14;
        if (tx + tw > x + CARD.w - 20) { tx = x + 22; ty += 22; }
        ctx.fillStyle = 'rgba(20,27,43,0.1)'; R().rr(ctx, tx, ty, tw, 18, 9); ctx.fill();
        R().text(ctx, tg, tx + 7, ty + 13, { size: 11, color: ink() }); tx += tw + 6;
      }
      R().text(ctx, bossName(d), mid, y + 262, { size: 12, align: 'center', color: P.coralDark });
      const n = d.rooms.length;
      chainMid(ctx, mid, y + 285, n, pr.cleared ? -1 : Math.min(n - 1, pr.best), pr.cleared ? n : Math.max(0, pr.best - 1), 34);
      const st = pr.cleared ? `CLEARED  ${fmt(pr.time)}` : pr.best ? `best room ${Math.min(n, pr.best)} / ${n}` : 'not attempted';
      R().text(ctx, st, mid, y + 316, { size: 12, align: 'center', color: pr.cleared ? '#2c8a45' : dimInk });
    }
  }
  function arrow(ctx, r, d) {
    const h = ui.hl[r.id] || 0, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.fillStyle = h > 0.5 ? P.coral : 'rgba(243,232,201,0.16)'; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = P.paper; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(cx - 5 * d, cy - 12); ctx.lineTo(cx + 5 * d, cy); ctx.lineTo(cx - 5 * d, cy + 12); ctx.stroke();
  }

  function drawSelect(ctx) {
    R().drawWorld(ctx, api().demo);
    api().dim(0.62);
    R().text(ctx, 'EXPEDITIONS', LW / 2, 78, { size: 46, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.fillStyle = P.coral; R().rr(ctx, LW / 2 - 150, 90, 300, 7, 3); ctx.fill();
    const five = defs().every((d) => d.rooms.length === 5);
    R().text(ctx, five ? 'Five rooms, one machine at the end. Three lives per expedition.' : 'A chain of rooms, a boss at the end. Three lives per expedition.', LW / 2, 124, { size: 16, align: 'center', color: 'rgba(243,232,201,0.8)', weight: 'normal' });
    const e = api().ease(ui.t / 16), sl = ui.slide, k = sl ? api().ease(sl.t / EX.PAGE_SLIDE) : 1;
    ctx.save(); ctx.globalAlpha = e; ctx.translate(0, (1 - e) * 24);
    if (sl) cards(ctx, sl.from, -sl.dir * LW * k);
    cards(ctx, pageOf(ui.sel), sl ? sl.dir * LW * (1 - k) : 0);
    ctx.restore();
    const rs = rects();
    if (pages() > 1) {
      arrow(ctx, rs.find((r) => r.id === 'prev'), -1); arrow(ctx, rs.find((r) => r.id === 'next'), 1);
      R().text(ctx, `${ui.sel + 1} / ${defs().length}`, LW - 60, 486, { size: 13, align: 'right', color: 'rgba(243,232,201,0.75)' });
    }
    button(ctx, rs.find((r) => r.id === 'tank'), 'Tank', ui.form === 'tank');
    button(ctx, rs.find((r) => r.id === 'director'), "Director's Cut", ui.form === 'director');
    R().text(ctx, 'MODE', 372, 486, { size: 11, color: 'rgba(243,232,201,0.6)' });
    button(ctx, rs.find((r) => r.id === 'go'), 'Start expedition', false);
    button(ctx, rs.find((r) => r.id === 'back'), 'Back', false);
    hint(ctx, 'Left / Right choose  ·  Up / Down Tank or Director\'s Cut  ·  Enter start  ·  Esc back', 590 + 34);
  }

  function wrap(ctx, s, maxW, size) {
    ctx.font = `normal ${size}px "Trebuchet MS", Verdana, sans-serif`;
    const out = []; let line = '';
    for (const w of s.split(' ')) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    return out;
  }
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---- in-game HUD ----
  function drawHud(ctx, sim) {
    const ex = sim.exp, T = R().fx.time;
    ctx.fillStyle = '#10161f'; ctx.fillRect(0, 0, W, HUD);
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; ctx.fillRect(0, HUD - 2, W, 2);
    R().text(ctx, ex.def.name.toUpperCase(), 16, 30, { size: 14, color: P.paper });
    // chain strip
    const nr = ex.def.rooms.length, last = nr - 1;
    R().text(ctx, `ROOM ${ex.ri + 1}/${nr}`, 410, 29, { size: 13, color: 'rgba(243,232,201,0.8)' });
    const x0 = 500, gap = last > 4 ? 120 / last : 26, rr = Math.min(7, gap * 0.4), y = 24;
    ctx.strokeStyle = 'rgba(243,232,201,0.3)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + gap * last, y); ctx.stroke();
    ctx.strokeStyle = P.gold; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + gap * ex.ri, y); ctx.stroke();
    for (let i = 0; i < nr; i++) {
      const cx = x0 + i * gap, cur = i === ex.ri, done = i < ex.ri;
      ctx.fillStyle = done ? P.gold : cur ? P.coral : '#1a2133'; ctx.beginPath(); ctx.arc(cx, y, i === last ? rr + 2 : rr, 0, TAU); ctx.fill();
      ctx.strokeStyle = cur ? '#fffaf0' : 'rgba(243,232,201,0.5)'; ctx.lineWidth = cur ? 2.2 : 1.4; ctx.stroke();
      if (i === last) { ctx.fillStyle = cur ? '#fffaf0' : 'rgba(243,232,201,0.6)'; for (let k = 0; k < 6; k++) { const a = k * TAU / 6 + T * 0.02; ctx.fillRect(cx + Math.cos(a) * 4.4 - 1, y + Math.sin(a) * 4.4 - 1, 2, 2); } }
    }
    R().text(ctx, 'LIVES', 640, 29, { size: 13, color: 'rgba(243,232,201,0.55)' });
    for (let i = 0; i < EX.LIVES; i++) {
      const x = 698 + i * 24, lost = i >= ex.lives;
      ctx.globalAlpha = lost ? 0.28 : 1;
      ctx.fillStyle = P.coralDark; R().rr(ctx, x, 14, 18, 20, 4); ctx.fill();
      ctx.fillStyle = P.coral; R().rr(ctx, x + 3, 16, 12, 16, 3); ctx.fill();
      ctx.fillStyle = '#fffaf0'; ctx.fillRect(x + 8, 16, 2, 16);
      ctx.globalAlpha = 1;
    }
    R().text(ctx, 'HOSTILES', 782, 29, { size: 13, color: 'rgba(243,232,201,0.55)' });
    let n = 0; for (const t of sim.tanks) if (t.team === 'e' && t.alive && !t.bossBody) n++;
    const b = ex.boss; if (b && b.state !== 'dead' && b.state !== 'dormant') n++;
    R().text(ctx, String(n), 862, 31, { size: 24, color: ex.shut && ex.shut.state === 'closed' ? P.coral : P.gold });
    const mu = A().isMuted();
    R().text(ctx, mu ? 'MUTED (M)' : 'SOUND (M)', W - 14, 29, { size: 12, align: 'right', color: mu ? '#e2674f' : 'rgba(243,232,201,0.55)' });
    if (ui.form === 'director') R().drawDirectorHud(ctx, sim.player);
    RX().drawHud(ctx, sim);
  }

  function drawTimers(ctx, sim, p, x0) {
    const ts = RX().timers(p || sim.player);
    ts.forEach((t, i) => {
      const x = (x0 == null ? 22 : x0) + i * 92, y = LH - 30;
      ctx.fillStyle = 'rgba(10,14,26,0.7)'; R().rr(ctx, x - 14, y - 20, 88, 36, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(243,232,201,0.2)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 4, y - 2, 13, 0, TAU); ctx.stroke();
      ctx.strokeStyle = t.f < 0.25 && Math.floor(R().fx.time / 6) % 2 ? '#ff5a3a' : t.color; ctx.lineWidth = 3.4; ctx.beginPath(); ctx.arc(x + 4, y - 2, 13, -Math.PI / 2, -Math.PI / 2 + TAU * t.f); ctx.stroke();
      ctx.save(); ctx.translate(x + 4, y - 2); ctx.scale(0.5, 0.5);
      ctx.fillStyle = t.color; ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#1a2033'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (t.kind === 'triple') for (const a of [-0.55, 0, 0.55]) { ctx.beginPath(); ctx.moveTo(0, 6); ctx.lineTo(Math.sin(a) * 9, 6 - Math.cos(a) * 11); ctx.stroke(); }
      else if (t.kind === 'shield') { ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(7, -4); ctx.lineTo(6, 3); ctx.lineTo(0, 8); ctx.lineTo(-6, 3); ctx.lineTo(-7, -4); ctx.closePath(); ctx.stroke(); }
      else if (t.kind === 'speed') for (const o of [-4, 3]) { ctx.beginPath(); ctx.moveTo(o - 3, -7); ctx.lineTo(o + 3, 0); ctx.lineTo(o - 3, 7); ctx.stroke(); }
      else { ctx.beginPath(); ctx.moveTo(-8, 5); ctx.lineTo(-2, -5); ctx.lineTo(3, 3); ctx.lineTo(8, -6); ctx.stroke(); }
      ctx.restore();
      R().text(ctx, t.kind === 'shield' ? 'x1' : t.s.toFixed(1) + 's', x + 24, y + 3, { size: 14, color: P.paper });
    });
  }

  function drawBossBar(ctx, sim) {
    const b = sim.exp.boss;
    if (!b || b.state === 'dormant') return;
    const B = RY.ExpMods.bossOf(b), bar = B.bar || { x0: 40, x1: W - 40 }, w = Math.min(520, bar.x1 - bar.x0 - 24);
    const x = bar.x0 + (bar.x1 - bar.x0 - w) / 2, y = HUD + 6, hp = clamp(b.hp / b.max, 0, 1);
    const vis = b.state === 'wake' && b.wakeT != null ? clamp(b.wakeT / 40, 0, 1) : 1;
    const label = B.label ? B.label(b) : bossName(sim.exp.def);
    ctx.font = 'bold 12px "Trebuchet MS", Verdana, sans-serif';
    const lw = Math.max(150, ctx.measureText(label).width + 16);
    ctx.save(); ctx.globalAlpha = vis * (b.state === 'dead' ? 0.4 : 1);
    ctx.fillStyle = 'rgba(8,12,24,0.78)'; R().rr(ctx, x - 12, y - 4, w + 24, 44, 10); ctx.fill();
    ctx.fillStyle = '#c9a15a'; R().rr(ctx, x - 12, y - 4, lw, 16, 6); ctx.fill();
    R().text(ctx, label, x - 4, y + 9, { size: 12, color: '#1a1f33' });
    if (b.phase != null) R().text(ctx, b.bars ? `barrier ${b.phase} / ${b.bars.length}` : `phase ${b.phase}`, x + w + 8, y + 9, { size: 11, align: 'right', color: 'rgba(243,232,201,0.7)' });
    ctx.fillStyle = '#2a1410'; R().rr(ctx, x, y + 16, w, 16, 5); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#d8431f'); g.addColorStop(1, '#ff9a3a');
    ctx.fillStyle = g;
    if (b.bars) {
      // one segment per barrier, sized by its hit points: broken ones empty, the current one draining, the rest full
      const tot = b.bars.reduce((a, v) => a + v, 0);
      let sx = x;
      b.bars.forEach((v, i) => {
        const sw = w * v / tot, f = i < b.phase - 1 ? 0 : i > b.phase - 1 ? 1 : hp;
        if (f > 0) { ctx.fillStyle = g; R().rr(ctx, sx + 1, y + 16, Math.max(0, (sw - 2) * f), 16, 4); ctx.fill(); }
        if (i === b.phase - 1 && b.hitT > 0) { ctx.fillStyle = `rgba(255,255,255,${b.hitT / 20})`; R().rr(ctx, sx + 1, y + 16, Math.max(0, (sw - 2) * f), 16, 4); ctx.fill(); }
        if (i > 0) { ctx.fillStyle = 'rgba(243,232,201,0.8)'; ctx.fillRect(sx - 1, y + 14, 2, 20); }
        sx += sw;
      });
      if (b.trans > 0) { ctx.fillStyle = `rgba(255,240,200,${0.25 + 0.2 * Math.sin(b.trans * 0.4)})`; R().rr(ctx, x, y + 16, w, 16, 5); ctx.fill(); }
    } else {
      R().rr(ctx, x, y + 16, Math.max(0, w * hp), 16, 5); ctx.fill();
      if (b.hitT > 0) { ctx.fillStyle = `rgba(255,255,255,${b.hitT / 20})`; R().rr(ctx, x, y + 16, Math.max(0, w * hp), 16, 5); ctx.fill(); }
    }
    ctx.strokeStyle = 'rgba(243,232,201,0.8)'; ctx.lineWidth = 2;
    for (const f of B.marks || []) { ctx.beginPath(); ctx.moveTo(x + w * f, y + 14); ctx.lineTo(x + w * f, y + 34); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 1.5; R().rr(ctx, x, y + 16, w, 16, 5); ctx.stroke();
    ctx.restore();
  }

  function drawBanner(ctx, sim) {
    const bn = ui.banner;
    if (!bn || bn.t > 150) return;
    const a = Math.min(1, bn.t / 14) * Math.min(1, (150 - bn.t) / 30), ex = sim.exp, boss = ex.room.boss;
    ctx.save(); ctx.globalAlpha = a;
    const y = HUD + 232 + (1 - Math.min(1, bn.t / 14)) * -16;
    ctx.fillStyle = 'rgba(8,12,24,0.7)'; ctx.fillRect(0, y - 52, W, 108);
    ctx.fillStyle = boss ? '#ff7a3a' : P.coral; ctx.fillRect(0, y - 52, W, 4); ctx.fillRect(0, y + 52, W, 4);
    R().text(ctx, boss ? 'FINAL ROOM' : `ROOM ${bn.n} OF ${ex.def.rooms.length}`, W / 2, y - 14, { size: 15, align: 'center', color: 'rgba(243,232,201,0.7)' });
    R().text(ctx, ex.room.name.toUpperCase(), W / 2, y + 30, { size: 44, align: 'center', color: P.paper, shadow: boss ? '#a8412e' : P.coralDark, sd: 3 });
    if (bn.how === 'restart') R().text(ctx, `${ex.lives} ${ex.lives === 1 ? 'life' : 'lives'} left`, W / 2, y + 48, { size: 14, align: 'center', color: P.gold });
    ctx.restore();
  }

  function drawWorlds(ctx, sim) {
    const ex = sim.exp, sl = ex.slide;
    if (!sl) { R().drawWorld(ctx, sim); return; }
    const e = api().ease(sl.t / sl.dur), off = E().OFFSET[sl.dir];
    ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, H); ctx.clip();
    ctx.save(); ctx.translate(-off[0] * e, -off[1] * e); R().drawWorld(ctx, sl.snap, { noParts: true }); ctx.restore();
    ctx.save(); ctx.translate(off[0] * (1 - e), off[1] * (1 - e)); R().drawWorld(ctx, sim, { noParts: true }); ctx.restore();
    ctx.restore();
  }

  function drawPlayfield(ctx, sim) {
    drawWorlds(ctx, sim);
    drawHud(ctx, sim);
    drawBossBar(ctx, sim);
    drawTimers(ctx, sim);
    drawBanner(ctx, sim);
    const ex = sim.exp;
    if (sim.status === 'lost' && ex.state === 'play') {
      const k = clamp(ex.deadT / 40, 0, 1);
      ctx.fillStyle = `rgba(10,14,26,${0.5 * k})`; ctx.fillRect(0, HUD, W, H);
      R().text(ctx, 'TANK LOST', W / 2, HUD + 300, { size: 54, align: 'center', color: `rgba(243,232,201,${k})`, shadow: `rgba(168,65,46,${k})`, sd: 3 });
      R().text(ctx, ex.lives > 1 ? 'Restarting the room...' : 'That was the last tank.', W / 2, HUD + 338, { size: 18, align: 'center', color: `rgba(243,232,201,${k * 0.8})`, weight: 'normal' });
    }
  }

  function drawIntro(ctx, sim) {
    drawWorlds(ctx, sim); drawHud(ctx, sim); api().dim(0.55);
    const x = (1 - api().ease(ui.t / 24)) * 900, w = 560, h = 300, cx = LW / 2 - w / 2 + x, cy = 170, mid = cx + w / 2, ex = sim.exp;
    api().card(cx, cy, w, h);
    R().text(ctx, `EXPEDITION ${ex.ei + 1}`, mid, cy + 46, { size: 15, align: 'center', color: dimInk });
    R().text(ctx, ex.def.name, mid, cy + 100, { size: 40, align: 'center', color: ink(), shadow: P.coral, sd: 3 });
    R().text(ctx, ex.def.blurb, mid, cy + 134, { size: 15, align: 'center', color: dimInk, weight: 'normal' });
    const nr = ex.def.rooms.length, g = chainMid(ctx, mid, cy + 176, nr, 0, 0, 68);
    ex.def.rooms.forEach((r, i) => R().text(ctx, r.name, mid - (nr - 1) * g / 2 + i * g, cy + 206 + (nr > 5 ? (i % 2) * 12 : 0), { size: 9.5, align: 'center', color: i === nr - 1 ? P.coralDark : dimInk }));
    if (ui.form === 'director') R().text(ctx, "DIRECTOR'S CUT", mid, cy + 30, { size: 13, align: 'center', color: P.coralDark });
    R().text(ctx, 'LIVES', mid - 80, cy + 262, { size: 15, align: 'center', color: dimInk });
    api().lifeIcons(mid + 40, cy + 242, EX.LIVES);
  }

  function drawResult(ctx, sim) {
    drawWorlds(ctx, sim); drawHud(ctx, sim); api().dim(0.66);
    const r = ui.result, w = 600, h = 470, cx = LW / 2 - w / 2 + (1 - api().ease(ui.t / 22)) * 900, cy = 80, mid = cx + w / 2, ex = sim.exp, nr = ex.def.rooms.length;
    api().card(cx, cy, w, h);
    if (r.won) {
      R().text(ctx, 'EXPEDITION COMPLETE', mid, cy + 74, { size: 42, align: 'center', color: ink(), shadow: P.gold, sd: 3 });
      R().text(ctx, ex.def.name, mid, cy + 106, { size: 18, align: 'center', color: dimInk, weight: 'normal' });
      chainMid(ctx, mid, cy + 146, nr, -1, nr, 68);
      const bt = E().bossTitle(ex.def);
      const rows = [['TIME', fmt(r.time)], ['TANKS LOST', String(r.deaths)], ['LIVES LEFT', String(r.lives)], [bt.name.toUpperCase(), bt.sub ? 'destroyed (' + bt.sub + ')' : 'destroyed']];
      rows.forEach(([k, v], i) => { R().text(ctx, k, mid - 150, cy + 196 + i * 28, { size: 13, color: dimInk }); R().text(ctx, v, mid + 20, cy + 196 + i * 28, { size: 18, color: ink() }); });
      if (r.deaths === 0) { ctx.save(); ctx.translate(mid + 214, cy + 124); ctx.rotate(-0.16); ctx.strokeStyle = P.coral; ctx.lineWidth = 3; R().rr(ctx, -52, -22, 104, 44, 6); ctx.stroke(); R().text(ctx, 'NO LOSSES', 0, 6, { size: 16, align: 'center', color: P.coral }); ctx.restore(); }
    } else {
      R().text(ctx, 'EXPEDITION LOST', mid, cy + 74, { size: 44, align: 'center', color: ink(), shadow: P.coralDark, sd: 3 });
      R().text(ctx, ex.def.name, mid, cy + 106, { size: 18, align: 'center', color: dimInk, weight: 'normal' });
      chainMid(ctx, mid, cy + 146, nr, Math.min(nr - 1, r.ri - 1), Math.max(0, r.ri - 1), 68);
      R().text(ctx, `Furthest room: ${Math.min(nr, r.ri)} of ${nr}`, mid, cy + 200, { size: 20, align: 'center', color: ink() });
      R().text(ctx, `Time ${fmt(r.time)}`, mid, cy + 228, { size: 16, align: 'center', color: dimInk, weight: 'normal' });
    }
    const rs = rects();
    button(ctx, rs[0], 'Play again', ui.rsel === 'again'); button(ctx, rs[1], 'Choose expedition', ui.rsel === 'pick'); button(ctx, rs[2], 'Main menu', ui.rsel === 'menu');
  }

  function draw(ctx) {
    if (ui.page === 'select' || ui.page === 'closing' && !ui.sim) { drawSelect(ctx); return; }
    const sim = ui.sim;
    if (!sim) return;
    if (ui.page === 'intro') { drawIntro(ctx, sim); return; }
    if (ui.page === 'result') { drawResult(ctx, sim); return; }
    drawPlayfield(ctx, sim);
    if (!ui.paused && ui.page === 'play') R().drawCrosshair(ctx, sim.player, I().mouse.x, I().mouse.y);
    if (ui.paused) {
      api().dim(0.6);
      R().text(ctx, 'PAUSED', LW / 2, LH / 2, { size: 80, align: 'center', color: P.paper, shadow: P.coral, sd: 5 });
      R().text(ctx, 'P or Esc to resume', LW / 2, LH / 2 + 44, { size: 20, align: 'center', color: P.paper, weight: 'normal' });
      R().text(ctx, 'Q  Quit to menu', LW / 2, LH / 2 + 78, { size: 20, align: 'center', color: P.gold });
    }
  }

  RY.Expedition.UI = {
    open, update, draw,
    inPlay: () => ui.page === 'play' && !ui.paused,
    hideCursor: () => ui.page === 'play' && !ui.paused,
    blur() { if (ui.page === 'play') ui.paused = true; },
    get page() { return ui.page; }, get sim() { return ui.sim; }, get form() { return ui.form; }, get sel() { return ui.sel; }, get result() { return ui.result; },
    setForm(f) { ui.form = f; }, setSel(i) { ui.sel = i; }, start, ui,
    drawHud, drawBossBar, drawBanner, drawWorlds, drawTimers, fmt, chain, chainMid, bossName, dangerLevel, loops
  };

  // ---------- menu entry and How to Play ----------
  RY.Menu.register({
    id: 'expeditions', label: 'Expeditions', sub: 'Five rooms, hazards and the Pulper', order: 40,
    enter: () => { A().init(); A().sfx('ui'); api().go('fade', () => { api().setState('exped'); open(); }); },
    badge: () => { const p = E().loadProgress(), n = defs().filter((d) => p[d.id] && p[d.id].cleared).length; return n ? `cleared ${n} / ${defs().length}` : ''; }
  });

  RY.HowTo.register({ id: 'expeditions', title: 'Expeditions', order: 45, draw(c, x, y, w) {
    RY.HowTo.heading(c, 'EXPEDITIONS', x, y);
    const notes = [
      ['Openings', 'drive through; the way back shuts'], ['Sealed rooms', 'shuttered until every hostile is gone'],
      ['Lance Gates', '2 s charge (ring + line), 0.8 s beam'], ['Beam-proof', 'only striped steel stops a beam'],
      ['Hazards', 'barrels chain; ice, belts, sliders'],
      ['Pickups', '12 s: triple, shield, speed, ricochet'], ['The Pulper', 'hurt it only through an open vent']
    ].concat(RY.ExpMods.list().filter((m) => m.howto).map((m) => m.howto));
    notes.forEach(([k, v], i) => RY.HowTo.line(c, k, v, x, y + 36 + i * 19));
    const kinds = ['triple', 'shield', 'speed', 'ric'], k0 = x + w - 4 * 40 - 8;
    kinds.forEach((k, i) => RX().drawPickupIcon(c, { x: k0 + i * 40 + 14, y: y + 6, kind: k }));
    return 36 + notes.length * 19 + 6;
  } });
})();
