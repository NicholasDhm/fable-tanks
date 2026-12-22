(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, LW = RY.LW, LH = RY.LH, HUD = C.HUD, W = C.COLS * C.CELL, P = RY.PALETTE, SKY = RY.TANKS.player2.color;
  const R = () => RY.Render, A = () => RY.Audio, I = () => RY.Input, V = () => RY.Survival, SU = () => RY.SurvivalUI, EU = () => RY.Expedition.UI, ART = () => RY.SurvivalArt;
  const H = () => RY.Coop.h, api = () => RY.Main.coopApi;
  const dim = 'rgba(20,27,43,0.55)';
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const T = (ctx, s, x, y, o) => R().text(ctx, s, x, y, o);

  const st = { digit: 0, sel: 0, shopT: 0, endT: 0 };
  const slotOf = (s) => (s.role === 'host' ? 0 : 1);
  const players = (s, w) => (s.role === 'host' ? w.players : [s.tobj.get(s.pids[0]), s.tobj.get(s.pids[1])]);

  function key(code) {
    const m = /^(?:Digit|Numpad)([1-3])$/.exec(code || '');
    if (m) st.digit = +m[1];
  }

  // ---------- events ----------
  function events(ui, s, evs, w) {
    if (s.kind === 'campaign') return;
    if (s.kind === 'exp') {
      const eu = EU().ui;
      for (const e of evs) {
        if (e.type === 'expRoom') {
          if (e.how === 'restart') R().reset();
          eu.banner = { t: 0, n: w.exp.ri + 1, name: w.exp.room.name, how: e.how };
        } else if (e.type.startsWith('exp') && e.type !== 'expComplete') A().sfx(e.type, e);
      }
    } else { SU().ui.seen = 0; SU().consume({ events: evs }); }
    for (const e of evs) {
      if (e.type === 'coopRevive') {
        R().fx.parts.push({ kind: 'shock', x: e.x, y: e.y, size: 50, col: e.slot ? '159,211,245' : '249,160,122', life: 24, max: 24, delay: 0 });
        A().sfx('svShield');
      } else if (e.type === 'svPick') A().sfx('svCardPick');
    }
  }

  // ---------- per-frame ----------
  function notes(ui, s, w) {
    for (const n of s.takeNotes()) {
      switch (n.type) {
        case 'run':
          R().reset(); A().music(null); A().setTread(0); A().expLoop({}); RY.Forms.silence(A()); A().jingle('intro');
          ui.phaseT = 0; st.sel = 0; st.shopT = 0; st.endT = 0;
          Object.assign(SU().ui, { banner: null, clearInfo: null, pops: [], seen: 0, pulse: 0 });
          EU().ui.banner = null;
          break;
        case 'phase':
          ui.phaseT = 0;
          if (n.name === 'play') {
            A().music('game'); I().clear();
            if (s.kind === 'exp' && w) EU().ui.banner = { t: 0, n: 1, name: w.exp.room.name, how: 'start' };
          }
          if (n.name === 'victory') A().jingle('victory');
          break;
        case 'end': A().music(null); A().setTread(0); A().expLoop({}); A().jingle(s.kind === 'sv' ? 'dead' : n.status === 'won' ? 'victory' : 'gameover'); break;
        case 'shop': st.sel = 0; st.shopT = 0; I().clear(); if (n.on) A().sfx('svCardFlip', { i: 1 }); break;
        case 'pause': A().sfx('ui'); if (n.on) { A().setTread(0); A().expLoop({}); } break;
        case 'partnerLeft': ui.toast = { text: 'Partner disconnected. Playing solo.', t: 300 }; A().sfx('deny'); break;
        case 'lobby':
          A().music(null); A().setTread(0); A().expLoop({}); R().reset();
          H().page(s.role === 'host' ? 'host' : 'join', s.role === 'host' ? 'start' : 'connect');
          ui.err = ''; I().clear();
          break;
        default: break;
      }
    }
  }

  function frame(ui, s, w, f) {
    notes(ui, s, w);
    if (ui.page !== 'game') return;
    if (!w) return;
    if (s.kind === 'exp') {
      const e = EU().ui, ex = w.exp, b = ex.boss, live = s.phase === 'play' && !s.paused;
      if (e.banner) e.banner.t++;
      if (live) A().music(b && b.state !== 'dormant' && b.state !== 'dead' ? 'boss' : 'game');
      EU().loops(w, live && ex.state === 'play' && !ex.slide && players(s, w).some((t) => t && t.alive));
    } else {
      const u = SU().ui, sv = w.sv;
      SU().popsUpdate();
      if (u.pulse > 0) u.pulse--;
      if (u.banner && ++u.banner.t > 200) u.banner = null;
      if (u.clearInfo) u.clearInfo.t++;
      if (s.shop && s.phase === 'play' && !s.paused) { st.shopT++; shopInput(s, f); } else { st.digit = 0; }
      if (!sv.wave) u.banner = null;
    }
  }

  const cardRect = (i) => ({ x: SU().cardX(i), y: SU().CARD.y, w: SU().CARD.w, h: SU().CARD.h });

  function shopInput(s, f) {
    const sh = s.shop, slot = slotOf(s), offers = sh.offers[slot] || [], n = offers.length;
    const digit = st.digit; st.digit = 0;
    if (!n || sh.ready[slot]) { I().take('left'); I().take('right'); return; }
    if (I().take('left')) { st.sel = (st.sel + n - 1) % n; A().sfx('tick'); }
    if (I().take('right')) { st.sel = (st.sel + 1) % n; A().sfx('tick'); }
    const m = I().mouse;
    let hit = -1;
    for (let i = 0; i < n; i++) { const r = cardRect(i); if (m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h) hit = i; }
    let idx = -1;
    if (digit && digit <= n) idx = digit - 1; else if (f.click && hit >= 0) idx = hit; else if (f.enter) idx = st.sel;
    if (idx >= 0 && st.shopT > 20) { st.sel = idx; A().sfx('svCardPick'); if (s.role === 'host') s.shopPick(0, idx); else s.pick(idx); }
  }

  // ---------- drawing ----------
  function strip(ctx, s, w) { ctx.save(); ctx.translate(0, 38); H().coopHud(ctx, s, w); ctx.restore(); }

  function tags(ctx, s, w) {
    players(s, w).forEach((t, i) => { if (t && t.alive) H().tag(ctx, t, 'P' + (i + 1), i ? SKY : P.coral); });
  }

  function spectate(ctx, s, w, sub) {
    const own = H().ownTank();
    if ((!own || !own.alive) && s.phase === 'play' && !s.paused) H().banner(ctx, 'DESTROYED  ·  spectating', sub);
  }

  function draw(ctx, ui, s, w) {
    if (s.kind === 'exp') drawExp(ctx, s, w); else drawSv(ctx, s, w);
    H().overlays(ctx, s);
  }

  // ----- Expeditions -----
  function drawExp(ctx, s, w) {
    const eu = EU(), e = eu.ui, ex = w.exp, ph = s.phase, form = e.form;
    e.form = 'tank';
    try {
      eu.drawWorlds(ctx, w);
      const ps = players(s, w);
      if ((ph === 'play' || ph === 'intro') && !ex.slide) tags(ctx, s, w);
      eu.drawHud(ctx, w);
      strip(ctx, s, w);
      if (ph === 'intro') { expIntro(ctx, s, w); return; }
      if (ph === 'victory' || ph === 'gameover') { api().dim(0.66); expEnd(ctx, s, w); return; }
      eu.drawBossBar(ctx, w);
      const own = H().ownTank(), me = slotOf(s);
      if (ps[me]) eu.drawTimers(ctx, w, ps[me], 22);
      if (ps[1 - me]) eu.drawTimers(ctx, w, ps[1 - me], W - 4 * 92 + 8);
      eu.drawBanner(ctx, w);
      if (ex.deadT > 0 && ex.state === 'play') {
        const k = clamp(ex.deadT / 40, 0, 1);
        ctx.fillStyle = `rgba(10,14,26,${0.5 * k})`; ctx.fillRect(0, HUD, W, LH - HUD);
        T(ctx, 'BOTH TANKS LOST', W / 2, HUD + 300, { size: 54, align: 'center', color: `rgba(243,232,201,${k})`, shadow: `rgba(168,65,46,${k})`, sd: 3 });
        T(ctx, ex.lives > 1 ? 'Restarting the room...' : 'That was the last tank.', W / 2, HUD + 338, { size: 18, align: 'center', color: `rgba(243,232,201,${k * 0.8})`, weight: 'normal' });
      } else spectate(ctx, s, w, `Back in ${Math.max(1, Math.ceil((EX.REVIVE - ((ex.downT || [])[me] || 0)) / 60))} s`);
      if (ph === 'play' && !s.paused && !ex.slide && own && own.alive) R().drawCrosshair(ctx, own, I().mouse.x, I().mouse.y);
    } finally { e.form = form; }
  }

  function expIntro(ctx, s, w) {
    const ex = w.exp, ui = RY.Coop.ui, t = ui.phaseT;
    api().dim(0.55);
    const x = (1 - api().ease(t / 24)) * 900, cw = 560, ch = 310, cx = LW / 2 - cw / 2 + x, cy = 170, mid = cx + cw / 2;
    api().card(cx, cy, cw, ch);
    T(ctx, `CO-OP EXPEDITION ${ex.ei + 1}`, mid, cy + 46, { size: 15, align: 'center', color: dim });
    T(ctx, ex.def.name, mid, cy + 100, { size: 40, align: 'center', color: P.ink, shadow: P.coral, sd: 3 });
    T(ctx, ex.def.blurb, mid, cy + 134, { size: 15, align: 'center', color: dim, weight: 'normal' });
    const nr = ex.def.rooms.length, g = EU().chainMid(ctx, mid, cy + 176, nr, 0, 0, 68);
    ex.def.rooms.forEach((r, i) => T(ctx, r.name, mid - (nr - 1) * g / 2 + i * g, cy + 206 + (nr > 5 ? (i % 2) * 12 : 0), { size: 9.5, align: 'center', color: i === nr - 1 ? P.coralDark : dim }));
    T(ctx, 'SHARED LIVES', mid - 80, cy + 262, { size: 15, align: 'center', color: dim });
    api().lifeIcons(mid + 40, cy + 242, s.lives || ex.lives);
    T(ctx, 'Either tank through the exit moves you both on.', mid, cy + 292, { size: 12, align: 'center', color: dim, weight: 'normal' });
    if (s.role === 'guest' && t > 25) T(ctx, 'Waiting for host' + H().dots(), mid, cy + ch + 30, { size: 16, align: 'center', color: P.paper, weight: 'normal' });
  }

  // a stat row: label, P1 value, P2 value on one baseline
  function table(ctx, x, y, cols, rows) {
    [[P.coral, 'P1'], [SKY, 'P2']].forEach(([col, lab], i) => {
      ctx.fillStyle = col; R().rr(ctx, cols[i] - 15, y - 15, 30, 20, 5); ctx.fill();
      T(ctx, lab, cols[i], y, { size: 12, align: 'center', color: P.white });
    });
    rows.forEach(([k, a, b], i) => {
      const ry = y + 30 + i * 28;
      T(ctx, k, x, ry, { size: 13, color: dim });
      T(ctx, String(a), cols[0], ry, { size: 20, align: 'center', color: P.ink });
      T(ctx, String(b), cols[1], ry, { size: 20, align: 'center', color: P.ink });
    });
    return y + 30 + rows.length * 28;
  }

  function expEnd(ctx, s, w) {
    const info = s.info || {}, res = info.res || {}, ui = RY.Coop.ui, ex = w.exp, won = !!res.won, mid = LW / 2;
    const cw = 640, ch = 500, x = mid - cw / 2 + (1 - api().ease(ui.phaseT / 22)) * 900, y = 70, m = x + cw / 2;
    api().card(x, y, cw, ch);
    T(ctx, won ? 'EXPEDITION COMPLETE' : 'EXPEDITION LOST', m, y + 66, { size: won ? 42 : 44, align: 'center', color: P.ink, shadow: won ? P.gold : P.coralDark, sd: 3 });
    T(ctx, `${res.name || ex.def.name}  ·  co-op`, m, y + 98, { size: 18, align: 'center', color: dim, weight: 'normal' });
    const nr = res.rooms || ex.def.rooms.length;
    EU().chainMid(ctx, m, y + 136, nr, won ? -1 : Math.min(nr - 1, (res.ri || 1) - 1), won ? nr : Math.max(0, (res.ri || 1) - 1), 68);
    const team = won
      ? [['TIME', EU().fmt((res.ticks || 0) / 60)], ['TANKS LOST', String(res.deaths || 0)], ['LIVES LEFT', String(info.lives != null ? info.lives : 0)], [(res.bossName || RY.Expedition.bossTitle(ex.def).name).toUpperCase(), 'destroyed']]
      : [['FURTHEST ROOM', `${Math.min(nr, res.ri || 1)} of ${nr}`], ['TIME', EU().fmt((res.ticks || 0) / 60)], ['TANKS LOST', String(res.deaths || 0)]];
    team.forEach(([k, v], i) => { T(ctx, k, m - 250, y + 196 + i * 26, { size: 13, color: dim }); T(ctx, v, m - 90, y + 196 + i * 26, { size: 18, color: P.ink }); });
    const ty = y + 196 + team.length * 26 + 34, pk = info.pk || [0, 0];
    table(ctx, m - 250, ty, [m - 40, m + 60], [['KILLS', pk[0], pk[1]], ['TANKS LOST', (res.downs || [0, 0])[0], (res.downs || [0, 0])[1]], ['PICKUPS', (res.pickups || [0, 0])[0], (res.pickups || [0, 0])[1]]]);
    if (ui.phaseT > 40 && ((ui.phaseT / 30) | 0) % 2 === 0) T(ctx, s.role === 'guest' ? 'Waiting for host' + H().dots() : 'Click or Enter to return to the lobby', m, y + ch - 20, { size: 14, align: 'center', color: dim, weight: 'normal' });
  }

  // ----- Survival -----
  function drawSv(ctx, s, w) {
    const sv = w.sv, ph = s.phase, ui = RY.Coop.ui;
    R().drawWorld(ctx, w);
    svHud(ctx, s, w);
    strip(ctx, s, w);
    if ((ph === 'play' || ph === 'intro') && !s.shop) tags(ctx, s, w);
    SU().drawPops(ctx);
    SU().drawBanners(ctx, w);
    if (ph === 'intro') { svIntro(ctx, s, w); return; }
    if (ph === 'over') { api().dim(0.72); svEnd(ctx, s, w); return; }
    const me = slotOf(s), mst = sv.pl[me];
    if (mst.rapidT > 0) { ctx.fillStyle = 'rgba(232,185,35,0.9)'; R().rr(ctx, LW / 2 - 60, HUD + 8, 120 * clamp(mst.rapidT / RY.SV.RAPID_T, 0, 1), 5, 2); ctx.fill(); T(ctx, 'RAPID FIRE', LW / 2, HUD + 28, { size: 11, align: 'center', color: '#ffe08a' }); }
    if (s.shop) { drawShop(ctx, s, w); return; }
    if (sv.phase === 'dead' || w.status === 'lost') {
      const a = clamp(st.endT++ / 40, 0, 1);
      ctx.fillStyle = `rgba(10,14,26,${0.5 * a})`; ctx.fillRect(0, 0, LW, LH);
      ctx.save(); ctx.globalAlpha = a; T(ctx, 'BOTH DESTROYED', LW / 2, LH / 2 - 10, { size: 64, align: 'center', color: P.paper, shadow: P.coralDark, sd: 5 }); ctx.restore();
    } else { st.endT = 0; spectate(ctx, s, w, 'Back at the next wave'); }
    const own = H().ownTank();
    if (ph === 'play' && !s.paused && own && own.alive && sv.phase !== 'dead') R().drawCrosshair(ctx, own, I().mouse.x, I().mouse.y);
  }

  function svHud(ctx, s, w) {
    const sv = w.sv, u = SU().ui;
    ctx.fillStyle = '#10161f'; ctx.fillRect(0, 0, W, HUD);
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; ctx.fillRect(0, HUD - 2, W, 2);
    T(ctx, 'WAVE ' + String(sv.wave).padStart(2, '0'), 18, 31, { size: 22, color: P.paper });
    T(ctx, 'TEAM SCORE', 130, 20, { size: 10, color: 'rgba(243,232,201,0.5)' });
    T(ctx, num(sv.score), 130, 40, { size: 22, color: P.gold });
    sv.pl.forEach((q, i) => {
      const x0 = 262 + i * 160, mult = V().comboMult(q);
      H().chip(ctx, x0, 'P' + (i + 1), i ? SKY : P.coral, 'alive');
      T(ctx, 'SCRAPS', x0 + 38, 20, { size: 10, color: 'rgba(243,232,201,0.5)' });
      T(ctx, num(q.score), x0 + 38, 40, { size: 18, color: P.paper });
      T(ctx, 'x' + mult.toFixed(2), x0 + 100, 31, { size: 15, color: q.combo ? P.coral : 'rgba(243,232,201,0.4)' });
      ctx.fillStyle = 'rgba(243,232,201,0.14)'; R().rr(ctx, x0 + 100, 36, 44, 5, 2); ctx.fill();
      if (q.comboT > 0) { ctx.fillStyle = P.coral; R().rr(ctx, x0 + 100, 36, Math.max(4, 44 * (q.comboT / RY.SV.COMBO_T)), 5, 2); ctx.fill(); }
    });
    T(ctx, 'HOSTILES', 600, 20, { size: 10, color: 'rgba(243,232,201,0.5)' });
    T(ctx, String(V().hostiles(w) + sv.portals.length + (sv.queueN != null ? sv.queueN : sv.queue.reduce((a, g) => a + g.types.length, 0))), 600, 41, { size: 22, color: P.gold });
    sv.pl.forEach((q, i) => SU().upgradeStrip(ctx, q, 690, 14 + i * 22, 18, false));
  }

  function svIntro(ctx, s, w) {
    const sv = w.sv, ui = RY.Coop.ui, t = ui.phaseT, a = V().ARENAS[sv.arena];
    api().dim(0.55);
    const x = (1 - api().ease(t / 24)) * 900, cw = 540, ch = 260, cx = LW / 2 - cw / 2 + x, cy = 190, mid = cx + cw / 2;
    api().card(cx, cy, cw, ch);
    T(ctx, 'CO-OP SURVIVAL', mid, cy + 46, { size: 15, align: 'center', color: dim });
    T(ctx, a.name, mid, cy + 104, { size: 46, align: 'center', color: P.ink, shadow: P.coral, sd: 3 });
    T(ctx, a.blurb, mid, cy + 138, { size: 15, align: 'center', color: dim, weight: 'normal' });
    T(ctx, `Waves are ${Math.round((RY.COOP.SV_SCALE - 1) * 100)}% bigger for two`, mid, cy + 178, { size: 17, align: 'center', color: P.coralDark });
    T(ctx, 'Scraps and combo are yours. Both of you pick an upgrade between waves.', mid, cy + 214, { size: 12, align: 'center', color: dim, weight: 'normal' });
    if (s.role === 'guest' && t > 25) T(ctx, 'Waiting for host' + H().dots(), mid, cy + ch + 30, { size: 16, align: 'center', color: P.paper, weight: 'normal' });
  }

  function upOf(s, slot) { return s.role === 'host' ? s.sim.sv.pl[slot].up : (s.shop.up && s.shop.up[slot]) || {}; }

  function drawShop(ctx, s, w) {
    const sh = s.shop, sv = w.sv, me = slotOf(s), offers = sh.offers[me] || [], other = sh.offers[1 - me] || [];
    api().dim(0.66);
    T(ctx, 'WAVE ' + sh.wave + ' CLEARED', LW / 2, 84, { size: 30, align: 'center', color: P.paper, shadow: P.coral, sd: 3 });
    T(ctx, sh.ready[me] ? 'Upgrade taken' : 'Choose your upgrade', LW / 2, 118, { size: 18, align: 'center', color: 'rgba(243,232,201,0.8)', weight: 'normal' });
    const secs = Math.max(0, Math.ceil(sh.left / 60));
    ctx.fillStyle = 'rgba(10,14,26,0.7)'; R().rr(ctx, LW - 250, 112, 210, 58, 12); ctx.fill();
    T(ctx, 'NEXT WAVE IN', LW - 145, 132, { size: 11, align: 'center', color: 'rgba(243,232,201,0.6)' });
    T(ctx, `${secs}s`, LW - 145, 162, { size: 30, align: 'center', color: secs <= 5 ? P.coral : P.gold });
    const mine = upOf(s, me), pk = sh.pick[me];
    offers.forEach((id, i) => {
      const r = cardRect(i), sel = pk >= 0 ? pk === i : st.sel === i, picked = pk === i, offPick = pk >= 0 && !picked;
      SU().drawCard(ctx, id, r.x, r.y, r.w, r.h, { sx: 1, sc: 1 + (picked ? 0.1 : sel && !sh.ready[me] ? 0.05 : 0), dy: sel && !offPick ? -8 : offPick ? 22 : 0, rot: 0, sel, n: i + 1, lv: (mine[id] || 0) - (picked ? 1 : 0) });
      if (offPick) { ctx.fillStyle = 'rgba(10,14,26,0.6)'; R().rr(ctx, r.x, r.y + 22, r.w, r.h, 12); ctx.fill(); }
    });
    if (!offers.length) T(ctx, 'Nothing to pick this wave', LW / 2, CARD_MID, { size: 20, align: 'center', color: P.paper });
    T(ctx, sh.ready[me] ? 'Waiting for your partner, or the countdown' : '1 / 2 / 3  or  arrows + Enter  or  click', LW / 2, SU().CARD.y + SU().CARD.h + 48, { size: 14, align: 'center', color: 'rgba(243,232,201,0.65)', weight: 'normal' });
    // status chips for both players and what the partner is looking at
    [0, 1].forEach((i) => {
      const x = LW / 2 + (i ? 40 : -240), done = sh.ready[i];
      ctx.fillStyle = i ? SKY : P.coral; R().rr(ctx, x, 550, 30, 20, 5); ctx.fill();
      T(ctx, 'P' + (i + 1), x + 15, 565, { size: 12, align: 'center', color: P.white });
      T(ctx, done ? (i === me ? 'picked' : 'ready') : 'choosing...', x + 40, 565, { size: 14, color: done ? '#9fd9c4' : 'rgba(243,232,201,0.7)', weight: 'normal' });
    });
    const on = other.length ? other : [];
    T(ctx, partnerLabel(me), LW / 2 - 240, 600, { size: 11, color: 'rgba(243,232,201,0.5)' });
    on.forEach((id, i) => {
      const cx = LW / 2 - 100 + i * 34, took = sh.pick[1 - me] === i;
      ctx.fillStyle = took ? P.coral : P.paper; R().rr(ctx, cx - 14, 586, 28, 28, 5); ctx.fill();
      ART().icon(ctx, id, cx, 600, 22);
    });
    const ups = Object.keys(mine);
    if (ups.length) { T(ctx, 'YOUR UPGRADES', LW / 2 + 190, 596, { size: 11, align: 'center', color: 'rgba(243,232,201,0.5)' }); SU().upgradeStrip(ctx, { up: mine }, LW / 2 + 190, 624, 24, true); }
  }
  const CARD_MID = 320;
  const partnerLabel = (me) => `P${2 - me} OFFER`;

  function svEnd(ctx, s, w) {
    const info = s.info || {}, res = info.res || {}, rec = s.rec, ui = RY.Coop.ui, a = V().ARENAS[res.arena != null ? res.arena : w.sv.arena];
    const x = 90, y = 40, cw = 860, ch = 590, mid = x + 330;
    api().card(x, y, cw, ch);
    T(ctx, rec && rec.newBest ? 'NEW CO-OP BEST' : 'RUN OVER', LW / 2, y + 62, { size: 40, align: 'center', color: P.ink, shadow: rec && rec.newBest ? P.gold : P.coral, sd: 3 });
    T(ctx, `${a.name}  ·  both tanks down on wave ${res.wave}`, LW / 2, y + 92, { size: 16, align: 'center', color: dim, weight: 'normal' });
    const team = [['WAVE REACHED', String(res.wave)], ['WAVES CLEARED', String(res.cleared)], ['TEAM SCORE', num(res.score || 0)]];
    team.forEach(([k, v], i) => { T(ctx, k, x + 40, y + 140 + i * 30, { size: 13, color: dim }); T(ctx, v, x + 190, y + 140 + i * 30, { size: i === 2 ? 24 : 18, color: i === 2 ? P.coralDark : P.ink }); });
    const pl = res.pl || [{}, {}], dn = res.downs || [0, 0];
    table(ctx, x + 40, y + 270, [x + 220, x + 300], [
      ['KILLS', pl[0].killTotal || 0, pl[1].killTotal || 0], ['SCRAPS', num(pl[0].score || 0), num(pl[1].score || 0)],
      ['LONGEST COMBO', pl[0].bestCombo || 0, pl[1].bestCombo || 0], ['TANKS LOST', dn[0], dn[1]]]);
    T(ctx, 'UPGRADES TAKEN', x + 40, y + 440, { size: 12, color: dim });
    [0, 1].forEach((i) => {
      const ups = V().UPGRADES.filter((u) => (pl[i].upgrades || {})[u.id]);
      T(ctx, 'P' + (i + 1), x + 40, y + 478 + i * 40, { size: 12, color: i ? '#4b9fd0' : P.coralDark });
      ups.forEach((u, k) => {
        const cx = x + 82 + k * 32, cy = y + 472 + i * 40;
        ctx.fillStyle = 'rgba(20,27,43,0.08)'; R().rr(ctx, cx - 13, cy - 13, 26, 26, 5); ctx.fill();
        ART().icon(ctx, u.id, cx, cy, 22);
      });
    });
    T(ctx, 'TOP 5  ·  ' + a.name.toUpperCase() + '  ·  CO-OP', x + 480, y + 122, { size: 13, color: dim });
    SU().boardRows(ctx, rec ? rec.list : [], x + 480, y + 134, 340, rec ? rec.rank : -1);
    if (rec && rec.rank < 0) T(ctx, 'Not in the top 5', x + 480, y + 282, { size: 13, color: dim, weight: 'normal' });
    if (ui.phaseT > 40 && ((ui.phaseT / 30) | 0) % 2 === 0) T(ctx, s.role === 'guest' ? 'Waiting for host' + H().dots() : 'Click or Enter to return to the lobby', LW / 2, y + ch - 18, { size: 14, align: 'center', color: dim, weight: 'normal' });
  }

  RY.CoopUIModes = { key, events, frame, draw };
})();
