(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const G = typeof window !== 'undefined' ? window : globalThis;
  const C = RY.CFG, LW = RY.LW, LH = RY.LH, HUD = C.HUD, W = C.COLS * C.CELL, TAU = Math.PI * 2, P = RY.PALETTE;
  const R = () => RY.Render, A = () => RY.Audio, I = () => RY.Input, SBM = () => RY.Sailback;
  const api = () => RY.Main.coopApi;
  const dim = 'rgba(20,27,43,0.6)';
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  const ui = { page: 'brief', mode: 'campaign', sel: 'go', t: 0, hl: {}, px: -1, py: -1, sim: null, paused: false, banner: 0, endT: 0, res: null, dangerT: 0, treadT: 0, rsel: 'retry', leaving: false };

  function store() { try { return G.localStorage || null; } catch (e) { return null; } }
  const bestOf = (m) => { const s = store(); return s ? SBM().Best.load(s, m) : 0; };
  const fmt = (ticks) => { const s = Math.floor(ticks / 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}.${String(Math.floor((ticks % 60) / 6)).padStart(1, '0')}`; };

  // ---------- lifecycle ----------
  function page(name, sel) { ui.page = name; ui.sel = sel; ui.hl = {}; ui.t = 0; ui.px = I().mouse.x; ui.py = I().mouse.y; I().clear(); }
  function open() { ui.sim = null; ui.paused = false; ui.leaving = false; page('brief', 'go'); A().music('title'); A().setTread(0); }
  function audioOff() { A().sbMusic = false; if (A().sbLoop) A().sbLoop({}); RY.Forms.silence(A()); A().setTread(0); }
  function toMenu() {
    if (ui.leaving) return;
    A().sfx('ui'); A().music(null); audioOff();
    ui.leaving = true;
    api().go('fade', () => { ui.leaving = false; ui.sim = null; ui.paused = false; api().enterMenu(); RY.Main.menu.sel = 'boss'; });
  }
  function begin() {
    ui.sim = SBM().create({ mode: ui.mode });
    R().reset();
    Object.assign(ui, { paused: false, banner: 0, endT: 0, res: null, dangerT: 0, treadT: 0 });
    page('game', null);
    A().sbMusic = true; A().sbPhase = 1; A().music('boss'); A().setDanger(0.5); A().setTread(0);
  }
  function startRun() { A().init(); A().sfx('ui'); if (ui.leaving) return; api().go('slide', begin); }

  function finish(won) {
    const sim = ui.sim, sb = sim.sb, s = store();
    ui.res = { won, mode: ui.mode, time: sb.time, lost: sb.deaths, hpLeft: sb.hp / sb.max, best: 0, newBest: false };
    if (won) {
      const r = s ? SBM().Best.record(s, ui.mode, sb.time) : { best: sb.time, newBest: true };
      ui.res.best = r.best; ui.res.newBest = r.newBest;
      A().jingle('victory');
    } else A().jingle('gameover');
    audioOff(); A().music(null);
    page('result', 'retry');
  }

  // ---------- rects and pointer ----------
  function rects() {
    if (ui.page === 'brief') return [{ id: 'campaign', x: 520, y: 372, w: 180, h: 44 }, { id: 'director', x: 712, y: 372, w: 212, h: 44 }, { id: 'go', x: 520, y: 440, w: 404, h: 56 }, { id: 'back', x: 70, y: 606, w: 120, h: 40 }];
    if (ui.page === 'result') return [{ id: 'retry', x: 300, y: 466, w: 210, h: 48 }, { id: 'menu', x: 530, y: 466, w: 210, h: 48 }];
    return [];
  }
  function pointer(rs) {
    const m = I().mouse, hit = rs.find((r) => m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h);
    if (m.x !== ui.px || m.y !== ui.py) { if (hit && hit.id !== ui.sel && hit.id !== 'campaign' && hit.id !== 'director') { ui.sel = hit.id; A().sfx('tick'); } ui.px = m.x; ui.py = m.y; }
    return hit;
  }
  function glow(rs) { for (const r of rs) { const on = r.id === ui.sel || (ui.page === 'brief' && r.id === ui.mode); ui.hl[r.id] = (ui.hl[r.id] || 0) + ((on ? 1 : 0) - (ui.hl[r.id] || 0)) * 0.28; } }

  function setMode(m) { if (ui.mode !== m) { ui.mode = m; A().sfx('tick'); } }

  function updateBrief() {
    api().updateDemo(); A().music('title');
    const rs = rects(), hit = pointer(rs);
    if (I().take('left')) setMode('campaign');
    if (I().take('right')) setMode('director');
    if (I().take('up') || I().take('down')) { ui.sel = ui.sel === 'go' ? 'back' : 'go'; A().sfx('tick'); }
    I().take('pause');
    const click = I().take('click'), enter = I().take('enter');
    if (I().take('back')) { toMenu(); return; }
    glow(rs);
    if (click && hit) {
      if (hit.id === 'campaign' || hit.id === 'director') { setMode(hit.id); return; }
      ui.sel = hit.id;
      if (hit.id === 'back') toMenu(); else startRun();
    } else if (enter) { if (ui.sel === 'back') toMenu(); else startRun(); }
  }

  function updateResult() {
    R().update(ui.sim);
    if (ui.res.won && ui.t % 3 === 0) {
      R().fx.parts.push({ kind: 'rect', x: Math.random() * W, y: 0, vx: (Math.random() - 0.5) * 1.2, vy: 1.2 + Math.random() * 1.8, life: 360, max: 360, size: 4 + Math.random() * 4, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.3, color: P.confetti[(Math.random() * P.confetti.length) | 0], drag: 1 });
    }
    const rs = rects(), hit = pointer(rs);
    if (I().take('left') || I().take('right') || I().take('up') || I().take('down')) { ui.sel = ui.sel === 'retry' ? 'menu' : 'retry'; A().sfx('tick'); }
    I().take('pause');
    const click = I().take('click'), enter = I().take('enter');
    if (I().take('back')) { toMenu(); return; }
    glow(rs);
    const id = click ? hit && hit.id : enter && ui.t > 30 ? ui.sel : null;
    if (id === 'retry') startRun(); else if (id === 'menu') toMenu();
  }

  function danger(sim) { const sb = sim.sb; return Math.min(1, 0.45 + 0.15 * (sb.phase - 1) + (sb.state === 'atk' ? 0.12 : 0)); }

  function updateGame() {
    const sim = ui.sim, sb = sim.sb;
    if (I().take('pause') && sim.status === 'play') { ui.paused = !ui.paused; A().sfx('ui'); if (ui.paused) { A().setTread(0); if (A().sbLoop) A().sbLoop({}); } }
    I().take('back');
    if (ui.paused) { RY.Forms.quiet(); if (I().take('quit')) toMenu(); return; }
    I().take('click'); I().take('confirm');
    ui.banner++;
    const input = I().playerInput();
    RY.Sim.step(sim, sim.status === 'play' ? input : { mx: 0, my: 0 });
    R().consume(sim.events, sim);
    api().playAudio(sim.events);
    R().update(sim);
    A().sbPhase = sb.phase;
    if (--ui.dangerT <= 0) { ui.dangerT = 20; A().setDanger(danger(sim)); }
    if (--ui.treadT <= 0) { ui.treadT = 6; let sp = 0; for (const t of sim.tanks) if (t.alive && !t.sb) sp += Math.hypot(t.vx, t.vy) / 6; A().setTread(Math.min(1, sp)); }
    if (A().sbLoop) {
      const a = sb.atk, B = SBM().SB.BEAM, on = sim.status === 'play';
      A().sbLoop(on && sb.state === 'atk' && a && a.k === 'beam' ? { charge: a.t <= B.charge ? clamp01(a.t / B.charge) : 0, beam: sb.beam ? 1 : 0 } : {});
    }
    RY.Forms.audioFrame(A(), sim, sim.status === 'play' && sim.player.alive);
    if (sim.status !== 'play') {
      if (++ui.endT === 1) { A().music(null); A().setTread(0); if (A().sbLoop) A().sbLoop({}); RY.Forms.silence(A()); if (sim.status === 'lost') A().jingle('dead'); }
      if (ui.endT >= (sim.status === 'won' ? 150 : 110)) finish(sim.status === 'won');
    }
  }

  function update() {
    if (ui.leaving) { if (ui.sim && ui.page !== 'brief') R().update(ui.sim); return; }
    ui.t++;
    if (ui.page === 'brief') updateBrief(); else if (ui.page === 'result') updateResult(); else updateGame();
  }

  if (G.addEventListener) G.addEventListener('blur', () => { if (RY.Main && RY.Main.state === 'boss' && ui.page === 'game' && ui.sim && ui.sim.status === 'play') ui.paused = true; });

  // ---------- drawing ----------
  const T = (ctx, s, x, y, o) => R().text(ctx, s, x, y, o);
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);

  function button(ctx, r, label, on, sub) {
    const h = ui.hl[r.id] || 0, hot = on || h > 0.5;
    ctx.fillStyle = P.paperDark; rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = hot ? P.coral : P.paper; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
    if (ui.sel === r.id && ui.page === 'brief' && r.id !== 'campaign' && r.id !== 'director') { ctx.strokeStyle = P.ink; ctx.lineWidth = 2.5; rr(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, 10); ctx.stroke(); }
    T(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + (sub ? 2 : 7), { size: r.h > 50 ? 22 : 18, align: 'center', color: hot ? P.paper : P.ink });
    if (sub) T(ctx, sub, r.x + r.w / 2, r.y + r.h / 2 + 17, { size: 11, align: 'center', weight: 'normal', color: hot ? 'rgba(255,250,240,0.85)' : dim });
  }

  function header(ctx) {
    R().drawWorld(ctx, api().demo); api().dim(0.66);
    T(ctx, 'FABLE TANKS', LW / 2, 62, { size: 40, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.fillStyle = P.coral; rr(ctx, LW / 2 - 130, 72, 260, 6, 3); ctx.fill();
  }

  function drawBrief(ctx) {
    header(ctx);
    const e = api().ease(ui.t / 16);
    ctx.save(); ctx.globalAlpha = e; ctx.translate(0, (1 - e) * 24);
    api().card(70, 104, 900, 480);
    // the boss, true to its walking pose, on a patch of floor
    ctx.save(); ctx.beginPath(); rr(ctx, 90, 124, 400, 440, 10); ctx.clip();
    ctx.fillStyle = '#26344f'; ctx.fillRect(90, 124, 400, 440);
    ctx.strokeStyle = 'rgba(190,208,240,0.09)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 90; x < 490; x += 20) { ctx.moveTo(x + 0.5, 124); ctx.lineTo(x + 0.5, 564); }
    for (let y = 124; y < 564; y += 20) { ctx.moveTo(90, y + 0.5); ctx.lineTo(490, y + 0.5); }
    ctx.stroke();
    const walk = (ui.t * 0.0055) % 1;
    RY.RenderSB.drawIcon(ctx, 292 - 4, 330, 1.28, { walk, T: ui.t, stride: 15, lift: 2.2, tail: Math.sin(ui.t * 0.03) * 0.35, neck: Math.sin(ui.t * 0.02) * 0.25 });
    ctx.restore();
    ctx.strokeStyle = 'rgba(20,27,43,0.3)'; ctx.lineWidth = 2; rr(ctx, 90, 124, 400, 440, 10); ctx.stroke();
    T(ctx, 'BOSS FIGHT', 520, 150, { size: 13, color: dim });
    T(ctx, 'THE SAILBACK', 520, 196, { size: 44, color: P.ink, shadow: P.coral, sd: 3 });
    T(ctx, 'A stocky deep-teal brute with a pleated sail and a bone club.', 520, 226, { size: 14, weight: 'normal', color: dim });
    T(ctx, 'Shells bounce off its hide. Shoot the sail and the open mouth.', 520, 262, { size: 16, color: P.coralDark });
    const chips = [['HIDE', 'bounces', '#3f9593'], ['SAIL', '1 damage', '#d9602b'], ['MOUTH', '3 damage', '#e8b923']];
    chips.forEach(([a, b, col], i) => {
      const x = 520 + i * 136; ctx.fillStyle = 'rgba(20,27,43,0.08)'; rr(ctx, x, 280, 128, 46, 8); ctx.fill();
      ctx.fillStyle = col; rr(ctx, x + 8, 290, 8, 26, 3); ctx.fill();
      T(ctx, a, x + 24, 303, { size: 14, color: P.ink }); T(ctx, b, x + 24, 319, { size: 12, weight: 'normal', color: dim });
    });
    T(ctx, 'Three mouth hits during its beam stagger it for 3 s.', 520, 352, { size: 13, weight: 'normal', color: dim });
    const rs = rects();
    button(ctx, rs[0], 'Campaign', ui.mode === 'campaign'); button(ctx, rs[1], "Director's Cut", ui.mode === 'director');
    T(ctx, 'MODE', 520, 366, { size: 11, color: 'rgba(20,27,43,0.5)' });
    button(ctx, rs[2], 'Fight', false);
    const b = bestOf(ui.mode);
    T(ctx, `BEST TIME  ${b ? fmt(b) : '-'}`, 520, 528, { size: 17, color: b ? '#2c8a45' : dim });
    T(ctx, ui.mode === 'director' ? "Forms (F G H B J) allowed. The boss has about 3x health." : 'Plain tank. 3 lives. Mines do 3 damage under its body.', 520, 552, { size: 13, weight: 'normal', color: dim });
    ctx.restore();
    button(ctx, rs[3], 'Back', false);
    T(ctx, 'Left / Right mode  ·  Enter fight  ·  Esc back', LW / 2, 634, { size: 14, align: 'center', color: 'rgba(243,232,201,0.65)', weight: 'normal' });
  }

  function drawHud(ctx, sim) {
    const sb = sim.sb;
    ctx.fillStyle = '#10161f'; ctx.fillRect(0, 0, W, HUD);
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; ctx.fillRect(0, HUD - 2, W, 2);
    T(ctx, 'THE SAILBACK', 16, 30, { size: 18, color: P.paper });
    T(ctx, ui.mode === 'director' ? "DIRECTOR'S CUT" : 'CAMPAIGN', 190, 29, { size: 12, color: 'rgba(243,232,201,0.55)', weight: 'normal' });
    T(ctx, 'LIVES', 440, 29, { size: 13, color: 'rgba(243,232,201,0.55)' });
    for (let i = 0; i < RY.SB.LIVES; i++) {
      const x = 498 + i * 24, lost = i >= sb.lives;
      ctx.globalAlpha = lost ? 0.28 : 1;
      ctx.fillStyle = P.coralDark; rr(ctx, x, 14, 18, 20, 4); ctx.fill();
      ctx.fillStyle = P.coral; rr(ctx, x + 3, 16, 12, 16, 3); ctx.fill();
      ctx.fillStyle = '#fffaf0'; ctx.fillRect(x + 8, 16, 2, 16);
      ctx.globalAlpha = 1;
    }
    T(ctx, 'TIME', 620, 29, { size: 13, color: 'rgba(243,232,201,0.55)' });
    T(ctx, fmt(sb.time), 668, 31, { size: 22, color: P.gold });
    const mu = A().isMuted();
    T(ctx, mu ? 'MUTED (M)' : 'SOUND (M)', W - 14, 29, { size: 12, align: 'right', color: mu ? '#e2674f' : 'rgba(243,232,201,0.55)' });
    if (ui.mode === 'director') R().drawDirectorHud(ctx, sim.player);
  }

  function drawGame(ctx) {
    const sim = ui.sim;
    R().drawWorld(ctx, sim); drawHud(ctx, sim);
    RY.RenderSB.drawBar(ctx, sim);
    const sb = sim.sb;
    if (ui.banner < 170 && sb.state === 'wake') {
      const k = Math.min(1, ui.banner / 14) * Math.min(1, (170 - ui.banner) / 30);
      ctx.save(); ctx.globalAlpha = k;
      ctx.fillStyle = 'rgba(8,12,24,0.7)'; ctx.fillRect(0, HUD + 232, W, 100);
      ctx.fillStyle = P.coral; ctx.fillRect(0, HUD + 232, W, 4); ctx.fillRect(0, HUD + 328, W, 4);
      T(ctx, 'BOSS FIGHT', W / 2, HUD + 262, { size: 15, align: 'center', color: 'rgba(243,232,201,0.7)' });
      T(ctx, 'THE SAILBACK', W / 2, HUD + 312, { size: 46, align: 'center', color: P.paper, shadow: P.coralDark, sd: 3 });
      ctx.restore();
    }
    if (sb.respawnT > 0 && sim.status === 'play') T(ctx, `${sb.lives} ${sb.lives === 1 ? 'life' : 'lives'} left`, W / 2, HUD + 340, { size: 22, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.8)', sd: 2 });
    if (ui.paused) {
      api().dim(0.6);
      T(ctx, 'PAUSED', LW / 2, LH / 2, { size: 80, align: 'center', color: P.paper, shadow: P.coral, sd: 5 });
      T(ctx, 'P or Esc to resume', LW / 2, LH / 2 + 44, { size: 20, align: 'center', color: P.paper, weight: 'normal' });
      T(ctx, 'Q  Quit to menu', LW / 2, LH / 2 + 78, { size: 20, align: 'center', color: P.gold });
    } else if (sim.status === 'play') R().drawCrosshair(ctx, sim.player, I().mouse.x, I().mouse.y);
  }

  function drawResult(ctx) {
    const sim = ui.sim, res = ui.res;
    R().drawWorld(ctx, sim); drawHud(ctx, sim); api().dim(res.won ? 0.5 : 0.7);
    const w = 560, h = 330, x = LW / 2 - w / 2, y = 150, e = api().ease(ui.t / 18);
    ctx.save(); ctx.translate((1 - e) * 700, 0);
    api().card(x, y, w, h);
    T(ctx, res.won ? 'SAILBACK DOWN' : 'DEFEATED', LW / 2, y + 74, { size: 50, align: 'center', color: P.ink, shadow: res.won ? P.gold : P.coral, sd: 3 });
    T(ctx, res.mode === 'director' ? "Director's Cut" : 'Campaign', LW / 2, y + 102, { size: 15, align: 'center', color: dim, weight: 'normal' });
    const rows = res.won
      ? [['TIME', fmt(res.time)], ['TANKS LOST', String(res.lost)], ['BEST TIME', fmt(res.best) + (res.newBest ? '   NEW BEST' : '')]]
      : [['TIME', fmt(res.time)], ['THE SAILBACK HAD', Math.round(res.hpLeft * 100) + '% health'], ['TANKS LOST', String(res.lost)]];
    rows.forEach(([k, v], i) => { T(ctx, k, x + 90, y + 160 + i * 36, { size: 14, color: dim }); T(ctx, v, x + 290, y + 162 + i * 36, { size: 22, color: i === 2 && res.newBest ? '#2c8a45' : P.ink }); });
    ctx.restore();
    const rs = rects();
    ctx.save(); ctx.translate((1 - e) * 700, 0); button(ctx, rs[0], 'Retry', false); button(ctx, rs[1], 'Menu', false); ctx.restore();
  }

  function draw(ctx) {
    if (ui.page === 'brief') drawBrief(ctx);
    else if (ui.page === 'result' && ui.sim) drawResult(ctx);
    else if (ui.sim) drawGame(ctx);
  }

  // ---------- registrations ----------
  RY.Menu.register({
    id: 'boss', label: 'Boss Fight', sub: 'The Sailback', order: 60,
    enter: () => { A().init(); A().sfx('ui'); api().go('fade', () => { api().setState('boss'); open(); }); },
    badge: () => { const b = Math.min(...['campaign', 'director'].map(bestOf).filter(Boolean), Infinity); return b < Infinity ? 'best ' + fmt(b) : ''; }
  });

  RY.HowTo.register({
    id: 'boss', title: 'Boss Fight', order: 55,
    draw(c, x, y, w) {
      const H = RY.HowTo;
      H.heading(c, 'BOSS FIGHT  -  THE SAILBACK', x, y);
      [['Hide', 'shells bounce off with a tink'], ['Sail', '1 damage; a pleat tears'], ['Open mouth', '3 damage; 3 hits stagger it'], ['Mine under it', '3 damage'], ['Phases', 'three, with a roar and 3 Mites']].forEach((l, i) => H.line(c, l[0], l[1], x, y + 36 + i * 19));
      H.note(c, 'Stagger: 3 s, double damage. Hide behind solid pillars from the beam.', x, y + 144);
      H.note(c, 'Stomps, club, bone fan, beam, dive: each is drawn on the floor first.', x, y + 161);
      H.note(c, "3 lives. Director's Cut lets you use the forms; the boss has about 3x health.", x, y + 178);
      return 194;
    }
  });

  RY.BossUI = {
    update, draw, open, begin, ui, rects, bestOf, fmt,
    inPlay: () => ui.page === 'game' && !!ui.sim && !ui.paused && ui.sim.status === 'play',
    hideCursor: () => ui.page === 'game' && !!ui.sim && !ui.paused && ui.sim.status === 'play',
    get sim() { return ui.sim; }
  };
})();
