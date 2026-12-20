(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const G = typeof window !== 'undefined' ? window : globalThis;
  const C = RY.CFG, LW = RY.LW, LH = RY.LH, HUD = C.HUD, TAU = Math.PI * 2, TOTAL = RY.LEVELS.length;
  const P = RY.PALETTE, SKY = RY.TANKS.player2.color, SKYD = RY.TANKS.player2.dark;
  const R = () => RY.Render, A = () => RY.Audio, I = () => RY.Input, N = () => RY.Net, CN = () => RY.CoopNet;
  const api = () => RY.Main.coopApi;
  const nowMs = () => (G.performance && G.performance.now ? G.performance.now() : Date.now());

  const ui = { page: 'lobby', sel: 'host', t: 0, hl: {}, px: -1, py: -1, status: '', err: '', code: '', typed: '', ctl: null, sess: null, link: null, toast: null, phaseT: 0, hb: 0, dangerT: 0, treadT: 0, connectedAt: 0, startedAt: 0 };

  // ---------- lifecycle ----------
  function page(name, sel) { ui.page = name; ui.sel = sel; ui.hl = {}; ui.px = I().mouse.x; ui.py = I().mouse.y; }
  function open() { teardown(); page('lobby', 'host'); ui.err = ''; ui.t = 0; I().clear(); }

  function teardown() {
    if (ui.ctl) ui.ctl.cancel();
    if (ui.sess && ui.sess.connected) ui.sess.leave();
    else if (ui.link && ui.link.open) ui.link.close();
    clearInterval(ui.hb);
    ui.ctl = null; ui.sess = null; ui.link = null; ui.hb = 0; ui.toast = null;
  }

  function toMenu(notice) {
    teardown();
    ui.page = 'closing';
    A().sfx('ui'); A().music(null); A().setTread(0);
    api().go('fade', () => { api().enterMenu(); RY.Main.menu.sel = 'coop'; if (notice) api().notify(notice); });
  }

  function attach(link) {
    ui.link = link;
    ui.connectedAt = nowMs();
    const role = ui.page === 'host' ? 'host' : 'guest';
    ui.sess = role === 'host' ? new (CN().Host)(link, { code: ui.code, best: api().bests.campaign, clock: nowMs }) : new (CN().Guest)(link, { clock: nowMs });
    if (role === 'host') ui.sess.choose(Math.max(0, api().bests.campaign - 1));
    ui.hb = setInterval(() => { if (ui.sess) ui.sess.heartbeat(nowMs()); }, 1000);
    A().sfx('ui');
  }

  function startHosting(err) {
    teardown();
    page('host', 'start'); ui.err = err || ''; ui.status = 'registering'; ui.code = ''; ui.t = 0;
    ui.ctl = N().host({
      status: (s, code) => { ui.status = s; ui.code = code || ui.code; },
      ready: (link) => { ui.ctl = null; ui.status = 'connected'; attach(link); },
      fail: (msg) => { ui.ctl = null; ui.status = 'failed'; ui.err = msg; }
    });
  }

  function startJoin() {
    if (ui.typed.length !== 6 || ui.ctl || ui.sess) { A().sfx('deny'); return; }
    ui.err = ''; ui.status = 'signal'; ui.code = ui.typed;
    ui.startedAt = nowMs();
    ui.ctl = N().join(ui.typed, {
      status: (s) => { ui.status = s; },
      ready: (link) => { ui.ctl = null; ui.status = 'connected'; ui.joinMs = Math.round(nowMs() - ui.startedAt); attach(link); },
      fail: (msg) => { ui.ctl = null; ui.status = ''; ui.err = msg; A().sfx('deny'); }
    });
    A().sfx('ui');
  }

  // ---------- keys / paste for the code entry ----------
  function onKey(code) {
    if (ui.page === 'game' && RY.CoopUIModes) RY.CoopUIModes.key(code);
    if (ui.page !== 'join' || ui.ctl || ui.sess) return;
    const m = /^Key([A-Z])$/.exec(code);
    if (m) { I().clear(); if (N().ALPHA.includes(m[1]) && ui.typed.length < 6) { ui.typed += m[1]; ui.err = ''; A().sfx('tick'); } else A().sfx('deny'); return; }
    if (code === 'Backspace') { I().clear(); ui.typed = ui.typed.slice(0, -1); ui.err = ''; }
  }
  if (G.addEventListener) G.addEventListener('paste', (e) => {
    if (!RY.Main || RY.Main.state !== 'coop' || ui.page !== 'join' || ui.ctl || ui.sess) return;
    const s = e.clipboardData && e.clipboardData.getData ? e.clipboardData.getData('text') : '';
    const c = N().cleanCode(s);
    if (c) { ui.typed = c; ui.err = ''; if (e.preventDefault) e.preventDefault(); }
  });
  if (G.document && G.document.addEventListener) G.document.addEventListener('visibilitychange', () => {
    const s = ui.sess;
    if (!G.document.hidden || ui.page !== 'game' || !s || s.paused) return;
    if (s.role === 'host') s.setPause(true, 1, 'tab hidden'); else s.requestPause(true, 'tab hidden');
  });

  // ---------- update ----------
  function rects() {
    switch (ui.page) {
      case 'lobby': return [{ id: 'host', x: 300, y: 250, w: 440, h: 56 }, { id: 'join', x: 300, y: 318, w: 440, h: 56 }, { id: 'back', x: 460, y: 430, w: 120, h: 40 }];
      case 'host': return ui.sess ? [{ id: 'prev', x: 330, y: 398, w: 44, h: 44 }, { id: 'next', x: 666, y: 398, w: 44, h: 44 }, { id: 'start', x: 430, y: 470, w: 180, h: 44 }, { id: 'campaign', x: 287, y: 338, w: 150, h: 34 }, { id: 'exp', x: 445, y: 338, w: 150, h: 34 }, { id: 'sv', x: 603, y: 338, w: 150, h: 34 }] : [];
      case 'join': return ui.sess || ui.ctl ? [] : [{ id: 'connect', x: 430, y: 430, w: 180, h: 46 }];
      default: return [];
    }
  }

  function menuInput() {
    const rs = rects(), m = I().mouse;
    const hit = rs.find((r) => m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h);
    if (m.x !== ui.px || m.y !== ui.py) { if (hit && hit.id !== ui.sel) { ui.sel = hit.id; A().sfx('tick'); } ui.px = m.x; ui.py = m.y; }
    const ids = rs.map((r) => r.id);
    if (ui.page === 'lobby') {
      if (I().take('up') || I().take('down')) { ui.sel = ui.sel === 'host' ? 'join' : 'host'; A().sfx('tick'); }
    } else if (ui.page === 'host' && ui.sess) {
      const h = ui.sess, ms = ['campaign', 'exp', 'sv'], d = (I().take('down') ? 1 : 0) - (I().take('up') ? 1 : 0);
      if (d) { h.setMode(ms[(ms.indexOf(h.mode) + d + 3) % 3]); A().sfx('tick'); }
    }
    const click = I().take('click'), enter = I().take('enter');
    for (const r of rs) ui.hl[r.id] = (ui.hl[r.id] || 0) + ((r.id === ui.sel ? 1 : 0) - (ui.hl[r.id] || 0)) * 0.28;
    if (click && hit) return hit.id;
    if (enter) return ui.page === 'lobby' ? (ids.includes(ui.sel) ? ui.sel : 'host') : ui.page === 'host' ? 'start' : 'connect';
    return null;
  }

  function update() {
    ui.t++;
    if (ui.toast && --ui.toast.t <= 0) ui.toast = null;
    if (ui.page === 'closing') return;
    if (ui.page === 'game') { gameUpdate(); return; }
    api().updateDemo(); A().music('title');
    const back = I().take('back');
    I().take('pause');
    if (ui.sess) {
      ui.sess.heartbeat(nowMs());
      if (ui.sess.over || !ui.sess.connected) {
        const s = ui.sess; ui.sess = null; ui.link = null; clearInterval(ui.hb);
        if (ui.page === 'host') { startHosting(s.over === 'version' ? 'Your partner runs a different version of the game. Both players should reload the page.' : 'Your partner left. Share the new code.'); return; }
        ui.status = ''; ui.err = s.over === 'version' ? 'The host runs a different version of the game. Both players should reload the page.' : 'The host left the game.';
      } else if (ui.sess.notes.some((n) => n.type === 'mission' || n.type === 'run')) { enterGame(); return; }
    }
    if (back) {
      A().sfx('ui');
      if (ui.page === 'lobby') { toMenu(); return; }
      teardown(); page('lobby', 'host'); ui.err = '';
      return;
    }
    const act = menuInput();
    if (ui.page === 'lobby') {
      if (act === 'host') { A().sfx('ui'); startHosting(); } else if (act === 'join') { A().sfx('ui'); page('join', 'connect'); ui.typed = ''; ui.err = ''; ui.status = ''; } else if (act === 'back') toMenu();
    } else if (ui.page === 'host' && ui.sess) {
      const h = ui.sess;
      if (I().take('left') || act === 'prev') { h.choose(h.cur() - 1); A().sfx('tick'); }
      if (I().take('right') || act === 'next') { h.choose(h.cur() + 1); A().sfx('tick'); }
      if (act === 'campaign' || act === 'exp' || act === 'sv') { h.setMode(act); A().sfx('tick'); }
      if (act === 'start') { A().init(); A().sfx('ui'); if (h.startRun()) enterGame(); else A().sfx('deny'); }
    } else if (ui.page === 'join') {
      if (act === 'connect') startJoin();
    }
  }

  function enterGame() {
    ui.page = 'game'; ui.phaseT = 0; I().clear();
    if (ui.sess) { try { ui.sess.store = G.localStorage || null; } catch (e) { ui.sess.store = null; } }
  }

  function world() { const s = ui.sess; return s ? (s.role === 'host' ? s.sim : s.mirror) : null; }
  function ownTank() {
    const s = ui.sess, w = world();
    if (!w) return null;
    if (s.role === 'host') return w.players[0];
    const t = s.tobj.get(s.ownId());
    return t && t.alive ? t : null;
  }
  function hostiles(w) { let n = 0; for (const t of w.tanks) if (t.team === 'e' && t.alive) n++; return n; }

  function notes(s) {
    for (const n of s.takeNotes()) {
      switch (n.type) {
        case 'mission': R().reset(); A().music(null); A().setTread(0); RY.Forms.silence(A()); A().jingle('intro'); ui.phaseT = 0; break;
        case 'phase':
          ui.phaseT = 0;
          if (n.name === 'play') { A().music('game'); I().clear(); }
          if (n.name === 'victory') A().jingle('victory');
          break;
        case 'end': A().music(null); A().setTread(0); A().jingle(n.status === 'won' ? 'clear' : n.lives <= 0 ? 'gameover' : 'dead'); break;
        case 'pause': A().sfx('ui'); if (n.on) A().setTread(0); break;
        case 'partnerLeft': ui.toast = { text: 'Partner disconnected. Playing solo.', t: 300 }; A().sfx('deny'); break;
        default: break;
      }
    }
  }

  function gameUpdate() {
    const s = ui.sess, now = nowMs();
    ui.phaseT++;
    const pauseKey = I().take('pause');
    I().take('back');
    if (s.paused && I().take('quit')) { if (s.role === 'host') s.quit(); else s.leave(); toMenu('Co-op session ended.'); return; }
    if (pauseKey && (s.phase === 'play' || s.phase === 'intro')) { if (s.role === 'host') s.setPause(!s.paused, 1, ''); else s.requestPause(!s.paused, ''); }
    const click = I().take('click'), enter = I().take('enter'), mine = I().take('mine');
    I().take('space'); I().take('secondary'); I().take('shift'); I().takeForm(); I().take('quit');
    const ax = I().axis(), m = I().mouse;
    const inp = { mx: ax.x, my: ax.y, ax: m.x, ay: m.y - HUD, fire: I().firing(), click, mine };
    let evs = [];
    if (s.role === 'host') {
      if (s.tick(now, inp, enter || click)) evs = s.sim.events;
    } else evs = s.tick(now, inp);
    const w = world(), modes = s.kind !== 'campaign' || s.notes.some((n) => n.type === 'lobby');
    if (w) {
      if (evs.length) { R().consume(evs, w); api().playAudio(evs); if (modes) RY.CoopUIModes.events(ui, s, evs, w); }
      R().update(w);
      if (--ui.dangerT <= 0) { ui.dangerT = 20; let d = 0; for (const t of w.tanks) if (t.team === 'e' && t.alive) d += C.DANGER[t.type] || 0.5; A().setDanger(Math.min(1, d / 3.2)); }
      if (--ui.treadT <= 0) { ui.treadT = 6; let sp = 0; if (s.phase === 'play' && !s.paused) for (const t of w.tanks) if (t.alive) sp += Math.hypot(t.vx || 0, t.vy || 0) / 6; A().setTread(Math.min(1, sp)); }
    }
    if (modes) { RY.CoopUIModes.frame(ui, s, w, { click, enter, inp }); if (ui.page !== 'game') return; } else notes(s);
    if (s.phase === 'clear' && ui.phaseT === 70 && s.info && s.info.info && s.info.info.extra) A().jingle('extraLife');
    if (s.over) {
      const msg = { end: null, quit: null, partner: s.role === 'host' ? 'Your partner ended the co-op session.' : 'The host ended the co-op session.', lost: 'Lost the connection to the host.', version: 'The host runs a different version of the game.' }[s.over];
      toMenu(msg);
    }
  }

  // ---------- drawing ----------
  const ink = () => P.ink, dimInk = 'rgba(20,27,43,0.6)';
  function header(ctx) {
    R().drawWorld(ctx, api().demo);
    api().dim(0.62);
    R().text(ctx, 'FABLE TANKS', LW / 2, 70, { size: 46, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.fillStyle = P.coral; R().rr(ctx, LW / 2 - 150, 80, 300, 7, 3); ctx.fill();
  }

  function row(ctx, r, label, sub) {
    const h = ui.hl[r.id] || 0;
    ctx.fillStyle = 'rgba(20,27,43,0.07)'; R().rr(ctx, r.x, r.y, r.w, r.h, 9); ctx.fill();
    ctx.save(); ctx.globalAlpha = h; ctx.fillStyle = P.coral; R().rr(ctx, r.x - 6 * h, r.y, r.w + 12 * h, r.h, 9); ctx.fill(); ctx.restore();
    const c = h > 0.5;
    R().text(ctx, label, r.x + 22, r.y + 25, { size: 22, color: c ? P.paper : ink() });
    R().text(ctx, sub, r.x + 22, r.y + 45, { size: 13, weight: 'normal', color: c ? 'rgba(255,250,240,0.85)' : dimInk });
  }

  function button(ctx, r, label, enabled) {
    const h = enabled === false ? 0 : ui.hl[r.id] || 0;
    ctx.fillStyle = P.paperDark; R().rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = h > 0.5 ? P.coral : P.paper; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
    R().text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 7, { size: 18, align: 'center', color: enabled === false ? 'rgba(20,27,43,0.35)' : h > 0.5 ? P.paper : ink() });
  }

  function codeBoxes(ctx, s, y, caret) {
    const w = 56, gap = 10, x0 = LW / 2 - (6 * w + 5 * gap) / 2;
    for (let i = 0; i < 6; i++) {
      const x = x0 + i * (w + gap), ch = s[i] || '';
      ctx.fillStyle = P.paperDark; R().rr(ctx, x, y + 4, w, 64, 8); ctx.fill();
      ctx.fillStyle = P.white; R().rr(ctx, x, y, w, 64, 8); ctx.fill();
      ctx.strokeStyle = caret && i === s.length ? P.coral : 'rgba(20,27,43,0.25)'; ctx.lineWidth = caret && i === s.length ? 3 : 1.5; R().rr(ctx, x, y, w, 64, 8); ctx.stroke();
      if (ch) R().text(ctx, ch, x + w / 2, y + 46, { size: 38, align: 'center', color: ink() });
      else if (caret && i === s.length && ((ui.t / 30) | 0) % 2 === 0) { ctx.fillStyle = P.coral; ctx.fillRect(x + w / 2 - 1.5, y + 14, 3, 36); }
    }
  }

  const dots = () => '.'.repeat(1 + (((ui.t / 20) | 0) % 3));
  function wrapText(ctx, s, x, y, maxW, o) {
    ctx.font = `${o.weight || 'bold'} ${o.size}px "Trebuchet MS", Verdana, sans-serif`;
    const words = s.split(' '), lines = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => R().text(ctx, l, x, y + i * (o.size + 6), o));
  }

  const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
  // what the host's choice reads as in each mode: list length, headline, detail and the guest's one-line version
  function lobbyPick(mode, i) {
    if (mode === 'exp') {
      const d = RY.Expedition.defs()[i] || RY.Expedition.defs()[0], bt = RY.Expedition.bossTitle(d), n = d.rooms.length;
      const boss = bt.name.replace(/^The /, 'the ') + (bt.sub ? ' ' + bt.sub : '');
      return { n: RY.Expedition.defs().length, title: `${i + 1}  ·  ${d.name}`, sub: `${NUM[n] || n} rooms and ${boss}. Three shared lives.`, line: `Expedition ${i + 1}: ${d.name}` };
    }
    if (mode === 'sv') { const a = RY.Survival.ARENAS[i] || RY.Survival.ARENAS[0], st = storeOf(), b = st ? RY.Survival.Board.best(st, a.index, true) : 0; return { n: RY.Survival.ARENAS.length, title: a.name, sub: a.blurb + (b ? `  ·  co-op best ${b}` : ''), line: `Survival, arena ${a.name}` }; }
    const lv = RY.LEVELS[i] || RY.LEVELS[0];
    return { n: TOTAL, title: `${i + 1}  ·  ${lv.name}`, sub: '', line: `mission ${i + 1}: ${lv.name}` };
  }
  function storeOf() { try { return G.localStorage || null; } catch (e) { return null; } }
  function modeButton(ctx, r, label, on) {
    ctx.fillStyle = on ? P.coral : 'rgba(20,27,43,0.08)'; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    if (!on) { ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; R().rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke(); }
    R().text(ctx, label, r.x + r.w / 2, r.y + 23, { size: 16, align: 'center', color: on ? P.paper : ink() });
  }

  function drawLobby(ctx) {
    header(ctx);
    api().card(250, 150, 540, 350);
    R().text(ctx, 'CO-OP ONLINE', LW / 2, 196, { size: 16, align: 'center', color: 'rgba(20,27,43,0.5)' });
    R().text(ctx, 'Two players on two computers: Campaign, Expeditions or Survival.', LW / 2, 226, { size: 14, align: 'center', weight: 'normal', color: dimInk });
    const rs = rects();
    row(ctx, rs[0], 'Host game', 'Get a room code to share with your partner');
    row(ctx, rs[1], 'Join game', "Type your partner's room code");
    button(ctx, rs[2], 'Back');
    R().text(ctx, 'Both players open the game page. Some strict networks block direct connections.', LW / 2, 540, { size: 14, align: 'center', weight: 'normal', color: 'rgba(243,232,201,0.7)' });
    R().text(ctx, 'Up / Down + Enter, or mouse  ·  Esc back', LW / 2, 566, { size: 14, align: 'center', weight: 'normal', color: 'rgba(243,232,201,0.55)' });
  }

  function drawHost(ctx) {
    header(ctx);
    api().card(250, 130, 540, 440);
    R().text(ctx, 'HOST GAME', LW / 2, 174, { size: 16, align: 'center', color: 'rgba(20,27,43,0.5)' });
    R().text(ctx, 'ROOM CODE', LW / 2, 210, { size: 13, align: 'center', color: dimInk });
    if (ui.code && ui.status !== 'failed') codeBoxes(ctx, ui.code, 222, false);
    const h = ui.sess, mid = LW / 2;
    let line = '', col = P.coralDark;
    if (ui.status === 'failed') { line = ''; }
    else if (h) { line = 'Partner connected'; col = '#2f7d6f'; }
    else if (ui.status === 'registering') line = 'Contacting the matchmaking server' + dots();
    else if (ui.status === 'connecting') line = 'Partner connecting' + dots();
    else line = 'Waiting for partner' + dots();
    if (line) R().text(ctx, line, mid, h ? 322 : 330, { size: h ? 18 : 20, align: 'center', color: col });
    if (ui.err) wrapText(ctx, ui.err, mid, ui.status === 'failed' ? 240 : 358, 470, { size: 14, align: 'center', color: P.coralDark, weight: 'normal' });
    if (!h) {
      if (ui.status !== 'failed') R().text(ctx, 'Share this code. Your partner picks Join game and types it.', mid, 392, { size: 14, align: 'center', weight: 'normal', color: dimInk });
      R().text(ctx, 'Esc  cancel', mid, 540, { size: 14, align: 'center', weight: 'normal', color: dimInk });
      return;
    }
    const rs = rects(), cur = h.cur(), pick = lobbyPick(h.mode, cur);
    for (const id of ['campaign', 'exp', 'sv']) modeButton(ctx, rs.find((r) => r.id === id), { campaign: 'Campaign', exp: 'Expedition', sv: 'Survival' }[id], h.mode === id);
    R().text(ctx, { campaign: 'STARTING MISSION', exp: 'EXPEDITION', sv: 'ARENA' }[h.mode], mid, 392, { size: 12, align: 'center', color: dimInk });
    button(ctx, rs[0], '<', cur > 0); button(ctx, rs[1], '>', cur < pick.n - 1);
    R().text(ctx, pick.title, mid, 424, { size: 22, align: 'center', color: ink() });
    R().text(ctx, pick.sub, mid, 450, { size: 13, align: 'center', weight: 'normal', color: dimInk });
    button(ctx, rs[2], 'Start');
    R().text(ctx, { campaign: `Missions up to your Campaign best (${h.best})`, exp: 'Any expedition, plain tanks', sv: 'Any arena, its own co-op leaderboard' }[h.mode], mid, 530, { size: 13, align: 'center', weight: 'normal', color: dimInk });
    R().text(ctx, 'Up / Down mode  ·  Left / Right choose  ·  Enter start  ·  Esc leave', mid, 552, { size: 12, align: 'center', weight: 'normal', color: dimInk });
  }

  function drawJoin(ctx) {
    header(ctx);
    api().card(250, 130, 540, 440);
    const mid = LW / 2, g = ui.sess;
    R().text(ctx, 'JOIN GAME', mid, 174, { size: 16, align: 'center', color: 'rgba(20,27,43,0.5)' });
    R().text(ctx, 'ROOM CODE', mid, 210, { size: 13, align: 'center', color: dimInk });
    codeBoxes(ctx, ui.typed, 222, !ui.ctl && !g);
    if (g) {
      R().text(ctx, 'Connected to the host', mid, 330, { size: 20, align: 'center', color: '#2f7d6f' });
      R().text(ctx, 'Waiting for the host to start' + dots(), mid, 366, { size: 16, align: 'center', color: ink(), weight: 'normal' });
      R().text(ctx, `Host has picked ${lobbyPick(g.hostMode, g.hostSel).line}`, mid, 396, { size: 14, align: 'center', color: dimInk, weight: 'normal' });
    } else if (ui.ctl) {
      R().text(ctx, (ui.status === 'connecting' ? 'Connecting to the host' : 'Looking for the room') + dots(), mid, 330, { size: 20, align: 'center', color: P.coralDark });
    } else {
      if (ui.err) wrapText(ctx, ui.err, mid, 324, 470, { size: 15, align: 'center', color: P.coralDark });
      else R().text(ctx, 'Type or paste the 6-letter code from your partner.', mid, 330, { size: 15, align: 'center', weight: 'normal', color: dimInk });
      button(ctx, rects()[0], 'Connect', ui.typed.length === 6);
    }
    R().text(ctx, g ? 'Esc  leave' : 'Enter  connect  ·  Backspace  delete  ·  Esc  back', mid, 540, { size: 14, align: 'center', weight: 'normal', color: dimInk });
  }

  function tag(ctx, t, label, col) {
    const fx = R().fx, x = t.x + fx.sx, y = t.y + HUD + fx.sy - t.r - 20;
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; R().rr(ctx, x - 13, y - 7, 28, 17, 5); ctx.fill();
    ctx.fillStyle = col; R().rr(ctx, x - 14, y - 9, 28, 17, 5); ctx.fill();
    R().text(ctx, label, x, y + 4, { size: 11, align: 'center', color: P.white });
  }

  function chip(ctx, x, label, col, state) {
    ctx.fillStyle = state === 'alive' ? col : 'rgba(243,232,201,0.08)'; R().rr(ctx, x, 13, 30, 22, 5); ctx.fill();
    if (state !== 'alive') { ctx.strokeStyle = col; ctx.lineWidth = 1.5; if (state === 'gone') ctx.setLineDash([3, 3]); R().rr(ctx, x, 13, 30, 22, 5); ctx.stroke(); ctx.setLineDash([]); }
    R().text(ctx, label, x + 15, 29, { size: 12, align: 'center', color: state === 'alive' ? P.white : 'rgba(243,232,201,0.55)' });
    if (state === 'down') { ctx.strokeStyle = '#e2674f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 4, 31); ctx.lineTo(x + 26, 17); ctx.stroke(); }
  }

  function coopHud(ctx, s, w) {
    ctx.fillStyle = P.coral; R().rr(ctx, 262, 12, 150, 24, 5); ctx.fill();
    ctx.fillStyle = P.paper; R().rr(ctx, 264, 14, 146, 20, 4); ctx.fill();
    R().text(ctx, 'CO-OP', 292, 29, { size: 12, align: 'center', color: P.coralDark });
    R().text(ctx, s.code || ui.code, 362, 29, { size: 13, align: 'center', color: P.ink });
    const st = (i) => {
      if (i === 1 && !s.connected) return 'gone';
      const t = s.role === 'host' ? w.players[i] : s.tobj.get(s.pids[i]);
      if (s.role === 'host' && !t) return 'gone';
      return t && t.alive ? 'alive' : 'down';
    };
    chip(ctx, 820, 'P1', P.coral, s.role === 'guest' && !s.connected ? 'gone' : st(0));
    chip(ctx, 854, 'P2', SKY, st(1));
    const ms = s.connected ? Math.round(s.rtt) : null;
    R().text(ctx, ms == null ? 'offline' : `${ms} ms`, 890, 29, { size: 12, color: ms == null ? '#e2674f' : 'rgba(243,232,201,0.7)', weight: 'normal' });
  }

  function banner(ctx, text, sub) {
    const y = HUD + 22, w = 520;
    ctx.fillStyle = 'rgba(10,14,26,0.72)'; R().rr(ctx, LW / 2 - w / 2, y, w, sub ? 58 : 40, 10); ctx.fill();
    R().text(ctx, text, LW / 2, y + 27, { size: 19, align: 'center', color: P.paper });
    if (sub) R().text(ctx, sub, LW / 2, y + 48, { size: 13, align: 'center', color: 'rgba(243,232,201,0.7)', weight: 'normal' });
  }

  function who(n) { return n === 1 ? 'P1 (host)' : 'P2'; }

  function drawGame(ctx) {
    const s = ui.sess, w = world();
    if (!w) { header(ctx); R().text(ctx, 'Waiting for the host' + dots(), LW / 2, LH / 2, { size: 26, align: 'center', color: P.paper }); return; }
    if (s.kind !== 'campaign') { RY.CoopUIModes.draw(ctx, ui, s, w); return; }
    const ease = api().ease, mid = LW / 2, lv = RY.LEVELS[s.mission];
    R().drawWorld(ctx, w);
    const ps = s.role === 'host' ? w.players : [s.tobj.get(s.pids[0]), s.tobj.get(s.pids[1])];
    ps.forEach((t, i) => { if (t && t.alive) tag(ctx, t, 'P' + (i + 1), i ? SKY : P.coral); });
    R().drawHud(ctx, { mission: s.mission + 1, lives: s.lives, hostiles: hostiles(w), muted: A().isMuted(), district: RY.DISTRICTS[lv.district].name, p: null });
    coopHud(ctx, s, w);
    const guest = s.role === 'guest', ph = s.phase, t = ui.phaseT;
    const status = s.role === 'host' ? s.sim.status : w.status;
    if (ph === 'play' || ph === 'intro') {
      const own = ownTank();
      if (ph === 'play' && !s.paused) {
        if (own && own.alive) R().drawCrosshair(ctx, own, I().mouse.x, I().mouse.y);
        if ((!own || !own.alive) && status === 'play') banner(ctx, 'DESTROYED  ·  waiting for partner', 'You are back for the next mission');
      }
    }
    if (ph === 'intro') {
      api().dim(0.55);
      const x = (1 - ease(t / 24)) * 900, cw = 520, ch = 270, cx = mid - cw / 2 + x, cy = 190, m2 = cx + cw / 2;
      api().card(cx, cy, cw, ch);
      R().text(ctx, RY.DISTRICTS[lv.district].name.toUpperCase(), m2, cy + 52, { size: 15, align: 'center', color: 'rgba(20,27,43,0.55)' });
      R().text(ctx, 'CO-OP', m2, cy + 34, { size: 13, align: 'center', color: SKYD });
      R().text(ctx, `MISSION ${s.mission + 1}`, m2, cy + 112, { size: 58, align: 'center', color: P.ink, shadow: P.coral, sd: 3 });
      R().text(ctx, lv.name, m2, cy + 146, { size: 20, align: 'center', color: 'rgba(20,27,43,0.7)', weight: 'normal' });
      R().text(ctx, `HOSTILES: ${hostiles(w)}`, m2, cy + 192, { size: 24, align: 'center', color: P.coralDark });
      R().text(ctx, 'SHARED LIVES', m2 - 96, cy + 235, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)' });
      api().lifeIcons(m2 + 40, cy + 215, s.lives);
      if (guest && t > 25) R().text(ctx, 'Waiting for host' + dots(), m2, cy + ch + 30, { size: 16, align: 'center', color: P.paper, weight: 'normal' });
    }
    if (ph === 'clear' && s.info && s.info.info) {
      const ci = s.info.info;
      api().dim(0.5);
      const x = (1 - ease(t / 22)) * 900, cw = 560, ch = 350, cx = mid - cw / 2 + x, cy = 140, m2 = cx + cw / 2;
      api().card(cx, cy, cw, ch);
      R().text(ctx, 'MISSION CLEAR', m2, cy + 82, { size: 52, align: 'center', color: P.ink, shadow: P.gold, sd: 3 });
      R().text(ctx, `Mission ${ci.mission + 1}: ${RY.LEVELS[ci.mission].name}`, m2, cy + 114, { size: 17, align: 'center', color: 'rgba(20,27,43,0.65)', weight: 'normal' });
      R().text(ctx, 'HOSTILES DESTROYED', m2, cy + 160, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)' });
      api().drawTally(ci.kills, m2, cy + 185);
      perPlayer(ctx, m2, cy + 268, ci.mk);
      if (ci.extra) {
        const pop = ease((t - 60) / 18), sc = 0.6 + pop * 0.5;
        ctx.save(); ctx.translate(m2 + 200, cy + 60); ctx.scale(sc, sc); ctx.globalAlpha = Math.max(0, Math.min(1, pop));
        R().text(ctx, '+1', 0, 0, { size: 54, align: 'center', color: P.coral, shadow: P.ink, sd: 3 });
        R().text(ctx, 'LIFE', 0, 22, { size: 16, align: 'center', color: P.ink });
        ctx.restore();
      }
      if (t > 40 && ((t / 30) | 0) % 2 === 0) R().text(ctx, guest ? 'Waiting for host' + dots() : 'Click or Enter to continue', m2, cy + ch - 22, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)', weight: 'normal' });
    }
    if (ph === 'gameover' || ph === 'victory') {
      const vic = ph === 'victory', info = s.info || {};
      api().dim(0.72);
      R().text(ctx, vic ? 'VICTORY' : 'GAME OVER', mid, 190, { size: 84, align: 'center', color: P.paper, shadow: vic ? P.gold : P.coralDark, sd: 5 });
      R().text(ctx, vic ? `All ${TOTAL} missions cleared together.` : 'The yard claims both tanks.', mid, 242, { size: 22, align: 'center', color: P.paper, weight: 'normal' });
      const tx = api().tallyExtra(info.kills || {}), cw = 640, ch = 260 + tx, x = mid - cw / 2, y = 280 - tx / 2;
      api().card(x, y, cw, ch);
      R().text(ctx, `MISSIONS CLEARED: ${info.cleared || 0} / ${TOTAL}`, mid, y + 52, { size: 24, align: 'center', color: P.ink });
      R().text(ctx, 'HOSTILES DESTROYED', mid, y + 88, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)' });
      api().drawTally(info.kills || {}, mid, y + 112, cw - 70);
      perPlayer(ctx, mid, y + 196 + tx, info.pk || [0, 0]);
      if (t > 40 && ((t / 30) | 0) % 2 === 0) R().text(ctx, guest ? 'Waiting for host' + dots() : 'Click or Enter to return to the menu', mid, y + ch - 18, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)', weight: 'normal' });
    }
    overlays(ctx, s);
  }

  function overlays(ctx, s) {
    const mid = LW / 2, ph = s.phase;
    if (s.paused && (ph === 'play' || ph === 'intro')) {
      api().dim(0.6);
      R().text(ctx, 'PAUSED', mid, LH / 2 - 10, { size: 80, align: 'center', color: P.paper, shadow: P.coral, sd: 5 });
      const mine = (s.role === 'host' ? 1 : 2) === s.pausedBy;
      R().text(ctx, `Paused by ${mine ? 'you' : who(s.pausedBy)}${s.pauseWhy ? ' (' + s.pauseWhy + ')' : ''}`, mid, LH / 2 + 30, { size: 18, align: 'center', color: s.pausedBy === 1 ? '#f9a07a' : '#9fd3f5' });
      R().text(ctx, 'P or Esc to resume (either player)', mid, LH / 2 + 64, { size: 20, align: 'center', color: P.paper, weight: 'normal' });
      R().text(ctx, 'Q  End the session for both', mid, LH / 2 + 98, { size: 20, align: 'center', color: P.gold });
    }
    if (ui.toast) {
      const a = Math.min(1, ui.toast.t / 30);
      ctx.save(); ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(10,14,26,0.85)'; R().rr(ctx, mid - 220, LH - 70, 440, 40, 10); ctx.fill();
      R().text(ctx, ui.toast.text, mid, LH - 44, { size: 17, align: 'center', color: P.coral });
      ctx.restore();
    }
  }

  function perPlayer(ctx, x, y, k) {
    k = k || [0, 0];
    [[P.coral, 'P1', k[0]], [SKY, 'P2', k[1]]].forEach(([col, lab, n], i) => {
      const cx = x + (i ? 50 : -110);
      ctx.fillStyle = col; R().rr(ctx, cx, y - 15, 30, 20, 5); ctx.fill();
      R().text(ctx, lab, cx + 15, y, { size: 12, align: 'center', color: P.white });
      R().text(ctx, `${n} kill${n === 1 ? '' : 's'}`, cx + 38, y, { size: 15, color: P.ink });
    });
  }

  function draw(ctx) {
    switch (ui.page) {
      case 'lobby': drawLobby(ctx); break;
      case 'host': drawHost(ctx); break;
      case 'join': drawJoin(ctx); break;
      case 'game': drawGame(ctx); break;
      default: R().drawWorld(ctx, api().demo); api().dim(0.62); break;
    }
  }

  function inPlay() { const s = ui.sess; return ui.page === 'game' && !!s && s.phase === 'play' && !s.paused; }
  const shopOpen = () => !!(ui.sess && ui.sess.shop);

  function debug() {
    const s = ui.sess, w = world();
    const pos = (t) => (t ? { id: t.id, x: Math.round(t.x * 10) / 10, y: Math.round(t.y * 10) / 10, alive: t.alive } : null);
    return {
      page: ui.page, status: ui.status, err: ui.err, code: ui.code, typed: ui.typed, role: s ? s.role : null, connected: !!(s && s.connected),
      phase: s ? s.phase : null, paused: s ? s.paused : null, mission: s ? s.mission : null, lives: s ? s.lives : null, cleared: s ? s.cleared : null, rtt: s ? s.rtt : null, rttLast: s ? s.rttLast : null,
      joinMs: ui.joinMs || null, snapCount: s && s.snapCount, gstats: s && s.stats, link: ui.link && ui.link.stats, tick: w ? w.tick : null, simStatus: w ? w.status : null,
      tanks: w ? w.tanks.filter((t) => t.alive).map((t) => ({ id: t.id, type: t.def === RY.TANKS.player2 ? 'player2' : t.type, x: Math.round(t.x), y: Math.round(t.y) })) : [],
      shells: w ? w.shells.map((q) => ({ id: q.id, team: q.team, owner: q.owner || 0, x: Math.round(q.x), y: Math.round(q.y) })) : [],
      players: s && w ? (s.role === 'host' ? w.players.map(pos) : [pos(s.tobj.get(s.pids[0])), pos(s.tobj.get(s.pids[1]))]) : [],
      pk: s && s.role === 'host' ? s.pk : s && s.info ? s.info.pk : null, kind: s ? s.kind : null, mode: s ? s.mode || s.hostMode : null, shop: s && s.shop ? { left: s.shop.left, ready: s.shop.ready } : null
    };
  }

  RY.Coop = {
    open, update, draw, onKey, inPlay, debug, rects, get ui() { return ui; }, hideCursor: () => inPlay() && !shopOpen(),
    // shared with coopui_modes.js
    h: { page, world, ownTank, hostiles, tag, chip, banner, button, row, wrapText, perPlayer, who, header, dots, toMenu, coopHud, overlays, enterGame, startHosting }
  };
})();
