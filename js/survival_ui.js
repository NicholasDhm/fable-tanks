(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const G = typeof window !== 'undefined' ? window : globalThis;
  const C = RY.CFG, LW = RY.LW, LH = RY.LH, HUD = C.HUD, TAU = Math.PI * 2, SV = RY.SV, P = RY.PALETTE;
  const R = () => RY.Render, A = () => RY.Audio, I = () => RY.Input, V = () => RY.Survival, ART = () => RY.SurvivalArt;
  const api = () => RY.Main.coopApi;
  const dim = 'rgba(20,27,43,0.55)';
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  const ui = { page: 'select', sel: 'a0', arena: 0, t: 0, hl: {}, px: -1, py: -1, sim: null, paused: false, pops: [], cards: null, banner: null, clearInfo: null, endT: 0, pulse: 0, seen: 0, dangerT: 0, treadT: 0, res: null, digit: 0 };

  function store() { try { return G.localStorage || null; } catch (e) { return null; } }
  const bestOf = (i) => { const s = store(); return s ? V().Board.best(s, i) : 0; };
  const boardOf = (i) => { const s = store(); return s ? V().Board.load(s, i) : []; };

  // ---------- lifecycle ----------
  function page(name, sel) { ui.page = name; ui.sel = sel; ui.hl = {}; ui.t = 0; ui.px = I().mouse.x; ui.py = I().mouse.y; I().clear(); }
  function open() { ui.sim = null; ui.paused = false; page('select', 'a' + ui.arena); A().music('title'); A().setTread(0); }

  function toMenu() {
    A().sfx('ui'); A().music(null); A().setTread(0);
    ui.leaving = true;
    api().go('fade', () => { ui.leaving = false; ui.sim = null; ui.paused = false; api().enterMenu(); RY.Main.menu.sel = 'survival'; });
  }

  function begin(arena, seed) {
    ui.arena = arena;
    ui.sim = V().create(arena, seed);
    R().reset();
    Object.assign(ui, { page: 'game', paused: false, pops: [], cards: null, banner: null, clearInfo: null, endT: 0, pulse: 0, seen: 0, res: null, hl: {}, t: 0 });
    I().clear();
    A().music('game'); A().setDanger(0.12); A().setTread(0);
    consume(ui.sim);
  }

  function startRun(arena) { A().init(); A().sfx('ui'); api().go('slide', () => begin(arena)); }

  function finish() {
    const sim = ui.sim, s = store(), e = V().Board.entry(sim);
    const rec = s ? V().Board.record(s, ui.arena, e) : { list: [e], rank: 0, newBest: e.score > 0 };
    ui.res = Object.assign(V().summary(sim), { rank: rec.rank, newBest: rec.newBest, list: rec.list, entry: e });
    page('results', 'retry');
    A().music(null);
    if (rec.newBest) A().sfx('svBest');
  }

  // ---------- events ----------
  function pop(x, y, text, col, size, life) { ui.pops.push({ x, y, text, col, size: size || 15, t: 0, max: life || 54 }); if (ui.pops.length > 40) ui.pops.shift(); }

  function burst(x, y, n, cols, speed) {
    const fx = R().fx;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = (0.3 + Math.random() * 0.7) * speed;
      fx.parts.push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 30 + Math.random() * 30, max: 60, size: 3 + Math.random() * 3, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.4, color: cols[(Math.random() * cols.length) | 0], drag: 0.93 });
    }
  }
  const ring = (x, y, size, col, life) => R().fx.parts.push({ kind: 'shock', x, y, size, col, life, max: life, delay: 0 });

  function consume(sim) {
    const evs = sim.events;
    for (let i = ui.seen; i < evs.length; i++) {
      const e = evs[i], a = A();
      switch (e.type) {
        case 'svPortal': a.sfx('svPortal'); break;
        case 'svOpen': a.sfx('svOpen'); burst(e.x, e.y, 16, ['#f3e8c9', '#ffd987', RY.TANKS[e.kind].color], 4.5); ring(e.x, e.y, 46, '255,230,170', 18); R().fx.parts.push({ kind: 'flash', x: e.x, y: e.y, life: 8, max: 8, size: 26 }); break;
        case 'svScrap': a.sfx('svScrap', e); pop(e.x, e.y - 10, '+' + e.v, '#ffe08a', 14, 40); break;
        case 'svCombo': a.sfx('svCombo', e); ui.pulse = 14; break;
        case 'svComboBreak': a.sfx('svComboBreak'); break;
        case 'svTag': a.sfx('svTag'); pop(e.x, e.y - 24, e.text + ' +' + e.pts, '#53f0d8', 15, 70); break;
        case 'svWave': ui.banner = { t: 0, wave: e.wave, boss: e.boss }; ui.clearInfo = null; a.sfx('svWave', { boss: e.boss > 0 }); break;
        case 'svClear': ui.clearInfo = { t: 0, wave: e.wave, bonus: e.bonus, flawless: e.flawless }; a.sfx('svClear'); break;
        case 'svCards': ui.cards = { t: 0, sel: 0, picked: -1, pt: 0, flips: 0 }; break;
        case 'svShield': a.sfx('svShield'); ring(e.x, e.y, 54, '159,184,232', 20); burst(e.x, e.y, 14, ['#9fb8e8', '#f3e8c9'], 4); R().shakeTo(5); break;
        case 'svWind': a.sfx('svWind'); ring(e.x, e.y, e.radius, '255,240,200', 28); ring(e.x, e.y, e.radius * 0.7, '111,183,168', 22); burst(e.x, e.y, 40, ['#f26b3a', '#f3e8c9', '#e8b923'], 8); R().shakeTo(14); break;
        case 'svRapid': a.sfx('svRapid'); pop(e.x, e.y - 18, 'RAPID FIRE', '#ffe08a', 15, 70); break;
        case 'svDrop': a.sfx('svDrop'); break;
        case 'svRegrow': a.sfx('svRegrow'); burst((e.cx + 0.5) * C.CELL, (e.cy + 0.5) * C.CELL, 6, ['#e2674f', '#f08a6c', '#f3e8c9'], 2.4); break;
        case 'svCluster': a.sfx('svCluster'); break;
        default: break;
      }
    }
    ui.seen = evs.length;
  }

  function danger(sim) {
    let d = 0;
    for (const t of sim.tanks) if (t.team === 'e' && t.alive) d += C.DANGER[t.type] || 0.5;
    return Math.min(1, 0.1 + Math.min(0.35, sim.sv.wave * 0.02) + d / 4.5);
  }

  // ---------- keys ----------
  if (G.addEventListener) {
    G.addEventListener('keydown', (e) => {
      const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code || '');
      if (m && !e.repeat) ui.digit = +m[1];
    });
    G.addEventListener('blur', () => { if (RY.Main && RY.Main.state === 'survival' && ui.page === 'game' && ui.sim && ui.sim.status === 'play') ui.paused = true; });
  }

  // ---------- rects ----------
  const TILE = { x0: 50, y: 106, w: 220, h: 226, gap: 20 };
  const CARD = { w: 216, h: 300, gap: 32, y: 176 };
  const cardX = (i) => (LW - (3 * CARD.w + 2 * CARD.gap)) / 2 + i * (CARD.w + CARD.gap);

  function rects() {
    if (ui.page === 'select') {
      const r = V().ARENAS.map((a, i) => ({ id: 'a' + i, x: TILE.x0 + i * (TILE.w + TILE.gap), y: TILE.y, w: TILE.w, h: TILE.h }));
      r.push({ id: 'back', x: 50, y: 604, w: 120, h: 44 });
      return r;
    }
    if (ui.page === 'results') return [{ id: 'retry', x: 120, y: 566, w: 230, h: 46 }, { id: 'arena', x: 405, y: 566, w: 230, h: 46 }, { id: 'menu', x: 690, y: 566, w: 230, h: 46 }];
    if (ui.page === 'game' && ui.cards && !ui.paused) return [0, 1, 2].filter((i) => ui.sim.sv.offers[i]).map((i) => ({ id: 'c' + i, x: cardX(i), y: CARD.y, w: CARD.w, h: CARD.h }));
    return [];
  }

  function pointer(rs) {
    const m = I().mouse, hit = rs.find((r) => m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h);
    if (m.x !== ui.px || m.y !== ui.py) { if (hit && hit.id !== ui.sel) { ui.sel = hit.id; A().sfx('tick'); } ui.px = m.x; ui.py = m.y; }
    return hit;
  }
  function glow(rs) { for (const r of rs) ui.hl[r.id] = (ui.hl[r.id] || 0) + ((r.id === ui.sel ? 1 : 0) - (ui.hl[r.id] || 0)) * 0.28; }

  // ---------- update ----------
  function updateSelect() {
    const rs = rects(), hit = pointer(rs);
    const n = V().ARENAS.length, cur = ui.sel.startsWith('a') ? +ui.sel.slice(1) : -1;
    if (I().take('left') && cur >= 0) { ui.sel = 'a' + ((cur + n - 1) % n); A().sfx('tick'); }
    if (I().take('right') && cur >= 0) { ui.sel = 'a' + ((cur + 1) % n); A().sfx('tick'); }
    if (I().take('up') || I().take('down')) { ui.sel = cur >= 0 ? 'back' : 'a' + ui.arena; A().sfx('tick'); }
    if (ui.sel[0] === 'a') ui.arena = +ui.sel.slice(1);
    const click = I().take('click'), enter = I().take('enter');
    if (I().take('back')) { toMenu(); return; }
    glow(rs);
    const id = click ? hit && hit.id : enter ? ui.sel : null;
    if (!id) return;
    if (id === 'back') toMenu(); else startRun(+id.slice(1));
  }

  function updateResults() {
    const rs = rects(), hit = pointer(rs), ids = rs.map((r) => r.id);
    if (I().take('left')) { ui.sel = ids[(ids.indexOf(ui.sel) + ids.length - 1) % ids.length]; A().sfx('tick'); }
    if (I().take('right')) { ui.sel = ids[(ids.indexOf(ui.sel) + 1) % ids.length]; A().sfx('tick'); }
    const click = I().take('click'), enter = I().take('enter');
    if (I().take('back')) { toMenu(); return; }
    glow(rs);
    const id = click ? hit && hit.id : enter && ui.t > 30 ? ui.sel : null;
    if (id === 'retry') startRun(ui.arena);
    else if (id === 'arena') { A().sfx('ui'); api().go('fade', () => open()); } else if (id === 'menu') toMenu();
  }

  function updateCards(sim) {
    const c = ui.cards, sv = sim.sv, n = sv.offers.length;
    c.t++;
    const rs = rects(), hit = pointer(rs);
    for (let i = 0; i < n; i++) if (c.t === 8 + i * 8) A().sfx('svCardFlip', { i });
    glow(rs);
    if (c.picked >= 0) {
      if (++c.pt >= 24) {
        const idx = c.picked;
        ui.seen = sim.events.length;
        V().pick(sim, idx); ui.cards = null; ui.pops = [];
        consume(sim);
        I().clear(); A().setDanger(danger(sim));
      }
      return;
    }
    const click = I().take('click'), enter = I().take('enter');
    I().take('up'); I().take('down');
    if (I().take('left')) { c.sel = (c.sel + n - 1) % n; ui.sel = 'c' + c.sel; A().sfx('tick'); }
    if (I().take('right')) { c.sel = (c.sel + 1) % n; ui.sel = 'c' + c.sel; A().sfx('tick'); }
    if (hit && /^c\d$/.test(ui.sel)) c.sel = +ui.sel.slice(1);
    const digit = ui.digit; ui.digit = 0;
    if (c.t < 40) return;
    let pickIdx = -1;
    if (digit && digit <= n) pickIdx = digit - 1;
    else if (click && hit) pickIdx = +hit.id.slice(1);
    else if (enter) pickIdx = c.sel;
    if (pickIdx >= 0) { c.sel = pickIdx; c.picked = pickIdx; c.pt = 0; A().sfx('svCardPick'); }
  }

  function updateGame() {
    const sim = ui.sim, sv = sim.sv;
    if (I().take('pause') && sim.status === 'play') { ui.paused = !ui.paused; A().sfx('ui'); if (ui.paused) A().setTread(0); }
    I().take('back');
    if (ui.paused) { if (I().take('quit')) toMenu(); return; }
    if (sv.phase === 'cards' && ui.cards) { updateCards(sim); R().update(sim); popsUpdate(); return; }
    const ax = I().axis(), m = I().mouse;
    I().take('click'); I().take('confirm');
    const input = { mx: ax.x, my: ax.y, ax: m.x, ay: m.y - HUD, fire: I().firing(), mine: I().take('mine') };
    RY.Sim.step(sim, sim.status === 'play' ? input : { mx: 0, my: 0 });
    ui.seen = 0; consume(sim);
    api().playAudio(sim.events);
    R().consume(sim.events, sim);
    R().update(sim);
    popsUpdate();
    if (ui.pulse > 0) ui.pulse--;
    if (ui.banner && ++ui.banner.t > 200) ui.banner = null;
    if (ui.clearInfo) ui.clearInfo.t++;
    if (--ui.dangerT <= 0) { ui.dangerT = 20; A().setDanger(danger(sim)); }
    if (--ui.treadT <= 0) {
      ui.treadT = 6;
      let sp = 0;
      for (const t of sim.tanks) if (t.alive) sp += Math.hypot(t.vx, t.vy) / 6;
      A().setTread(Math.min(1, sp));
    }
    if (sim.status === 'lost') {
      if (++ui.endT === 1) { A().music(null); A().setTread(0); A().jingle('dead'); }
      if (ui.endT >= 110) finish();
    }
  }

  function popsUpdate() { for (const p of ui.pops) p.t++; ui.pops = ui.pops.filter((p) => p.t < p.max); }

  function update() {
    if (ui.leaving) return;
    ui.t++;
    if (ui.page === 'select') { api().updateDemo(); A().music('title'); updateSelect(); }
    else if (ui.page === 'results') { api().updateDemo(); updateResults(); }
    else updateGame();
  }

  // ---------- drawing ----------
  const T = (ctx, s, x, y, o) => R().text(ctx, s, x, y, o);
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);
  const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  function header(ctx, title, sub) {
    R().drawWorld(ctx, api().demo); api().dim(0.62);
    T(ctx, 'FABLE TANKS', LW / 2, 62, { size: 40, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.fillStyle = P.coral; rr(ctx, LW / 2 - 130, 72, 260, 6, 3); ctx.fill();
    if (title) T(ctx, title, LW / 2, 98, { size: 15, align: 'center', color: 'rgba(243,232,201,0.7)' });
    if (sub) T(ctx, sub, LW / 2, 118, { size: 12, align: 'center', color: 'rgba(243,232,201,0.55)', weight: 'normal' });
  }

  function button(ctx, r, label) {
    const h = ui.hl[r.id] || 0;
    ctx.fillStyle = P.paperDark; rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = h > 0.5 ? P.coral : P.paper; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
    T(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 7, { size: 18, align: 'center', color: h > 0.5 ? P.paper : P.ink });
  }

  function boardRows(ctx, list, x, y, w, hi) {
    for (let i = 0; i < SV.BEST_N; i++) {
      const e = list[i], ry = y + i * 26;
      ctx.fillStyle = i === hi ? 'rgba(242,107,58,0.28)' : i % 2 ? 'rgba(20,27,43,0.04)' : 'rgba(20,27,43,0.09)'; rr(ctx, x, ry, w, 24, 6); ctx.fill();
      T(ctx, String(i + 1), x + 14, ry + 17, { size: 14, color: i === hi ? P.coralDark : dim });
      if (e) {
        T(ctx, num(e.score), x + 58, ry + 17, { size: 15, color: P.ink });
        T(ctx, 'wave ' + e.wave, x + w * 0.52, ry + 17, { size: 13, weight: 'normal', color: dim });
        T(ctx, e.date, x + w - 10, ry + 17, { size: 13, weight: 'normal', align: 'right', color: dim });
      } else T(ctx, '-', x + 58, ry + 17, { size: 14, color: 'rgba(20,27,43,0.25)' });
    }
  }

  function drawSelect(ctx) {
    header(ctx, 'SURVIVAL  -  endless waves, one life, choose an arena');
    const rs = rects();
    for (const r of rs) {
      if (r.id === 'back') { button(ctx, r, 'Back'); continue; }
      const i = +r.id.slice(1), a = V().ARENAS[i], h = ui.hl[r.id] || 0, lift = -6 * h;
      ctx.save(); ctx.translate(0, lift);
      ctx.fillStyle = 'rgba(8,12,24,0.45)'; rr(ctx, r.x + 6, r.y + 9, r.w, r.h, 12); ctx.fill();
      ctx.fillStyle = P.paperDark; rr(ctx, r.x, r.y + 4, r.w, r.h, 12); ctx.fill();
      ctx.fillStyle = P.paper; rr(ctx, r.x, r.y, r.w, r.h, 12); ctx.fill();
      if (h > 0.05) { ctx.strokeStyle = `rgba(242,107,58,${h})`; ctx.lineWidth = 4; rr(ctx, r.x, r.y, r.w, r.h, 12); ctx.stroke(); }
      ctx.save(); rr(ctx, r.x + 12, r.y + 12, 196, 120, 6); ctx.clip(); ART().drawThumb(ctx, i, r.x + 12 - 0.5, r.y + 12 - 0.5, 7.6); ctx.restore();
      ctx.strokeStyle = 'rgba(20,27,43,0.3)'; ctx.lineWidth = 1.5; rr(ctx, r.x + 12, r.y + 12, 196, 120, 6); ctx.stroke();
      T(ctx, a.name, r.x + 12, r.y + 160, { size: 18, color: P.ink });
      T(ctx, a.blurb, r.x + 12, r.y + 180, { size: 12, weight: 'normal', color: dim });
      const b = bestOf(i);
      T(ctx, 'BEST', r.x + 12, r.y + 212, { size: 11, color: dim });
      T(ctx, b ? num(b) : '-', r.x + 56, r.y + 212, { size: 17, color: b ? P.coralDark : 'rgba(20,27,43,0.3)' });
      ctx.restore();
    }
    const cur = ui.arena, list = boardOf(cur);
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; rr(ctx, 338, 356, 420, 216, 12); ctx.fill();
    ctx.fillStyle = P.paper; rr(ctx, 332, 350, 420, 216, 12); ctx.fill();
    T(ctx, 'TOP 5  -  ' + V().ARENAS[cur].name.toUpperCase(), 346, 376, { size: 13, color: dim });
    boardRows(ctx, list, 346, 388, 392, -1);
    T(ctx, 'Left / Right choose  -  Enter or click start  -  Esc back', LW / 2, 676, { size: 13, align: 'center', color: 'rgba(243,232,201,0.6)', weight: 'normal' });
  }

  // paper card with an icon, name, rarity and one line of text
  function drawCard(ctx, id, x, y, w, h, o) {
    const u = V().UP[id], lv = o.lv != null ? o.lv : (ui.sim.sv.up[id] || 0), sel = o.sel;
    ctx.save(); ctx.translate(x + w / 2, y + h / 2 + o.dy); ctx.rotate(o.rot); ctx.scale(o.sx, o.sc);
    ctx.translate(-w / 2, -h / 2);
    ctx.fillStyle = 'rgba(8,12,24,0.5)'; rr(ctx, 7, 11, w, h, 12); ctx.fill();
    ctx.fillStyle = P.paperDark; rr(ctx, 0, 5, w, h, 12); ctx.fill();
    ctx.fillStyle = P.paper; rr(ctx, 0, 0, w, h, 12); ctx.fill();
    if (o.back) {
      ctx.fillStyle = P.coral; rr(ctx, 12, 12, w - 24, h - 24, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); rr(ctx, 20, 20, w - 40, h - 40, 6); ctx.stroke(); ctx.setLineDash([]);
      for (let i = 0; i < 5; i++) { ctx.strokeStyle = 'rgba(243,232,201,0.35)'; ctx.beginPath(); ctx.moveTo(24, 50 + i * 46); ctx.lineTo(w - 24, 80 + i * 46 - 30); ctx.stroke(); }
      T(ctx, '?', w / 2, h / 2 + 24, { size: 80, align: 'center', color: P.paper });
      ctx.restore(); return;
    }
    const rare = V().rarity(u), rc = rare === 'rare' ? '#e8b923' : rare === 'uncommon' ? '#6fb7a8' : '#9fb8e8';
    ctx.strokeStyle = sel ? P.coral : 'rgba(20,27,43,0.2)'; ctx.lineWidth = sel ? 4 : 2; ctx.setLineDash(sel ? [] : [8, 6]); rr(ctx, 9, 9, w - 18, h - 18, 8); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = rc; rr(ctx, w / 2 - 38, 20, 76, 18, 9); ctx.fill();
    T(ctx, rare.toUpperCase(), w / 2, 33, { size: 11, align: 'center', color: P.ink });
    ctx.fillStyle = 'rgba(20,27,43,0.08)'; ctx.beginPath(); ctx.arc(w / 2, 100, 46, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.18)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(w / 2, 100, 46, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ART().icon(ctx, id, w / 2, 100, 70);
    T(ctx, u.name, w / 2, 178, { size: 19, align: 'center', color: P.ink });
    wrap(ctx, u.text, w / 2, 204, w - 40, { size: 14, align: 'center', color: dim, weight: 'normal' });
    // level pips: taken ones filled, the new one highlighted
    const pipW = 16, x0 = w / 2 - (u.max * pipW) / 2;
    for (let i = 0; i < u.max; i++) {
      const px = x0 + i * pipW + pipW / 2;
      ctx.beginPath(); ctx.arc(px, 262, 5, 0, TAU);
      if (i < lv) { ctx.fillStyle = P.ink; ctx.fill(); } else if (i === lv) { ctx.fillStyle = P.coral; ctx.fill(); } else { ctx.strokeStyle = 'rgba(20,27,43,0.35)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    }
    T(ctx, lv ? `LEVEL ${lv} > ${lv + 1}` : 'NEW', w / 2, 284, { size: 11, align: 'center', color: lv ? P.coralDark : P.teal });
    T(ctx, String(o.n), 22, 40, { size: 20, color: 'rgba(20,27,43,0.5)' });
    ctx.restore();
  }

  function wrap(ctx, s, x, y, maxW, o) {
    ctx.font = `${o.weight || 'bold'} ${o.size}px "Trebuchet MS", Verdana, sans-serif`;
    const words = s.split(' '), lines = [];
    let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur);
    lines.forEach((l, i) => T(ctx, l, x, y + i * (o.size + 4), o));
  }

  function drawCards(ctx, sim) {
    const c = ui.cards, sv = sim.sv;
    api().dim(0.66);
    T(ctx, 'WAVE ' + sv.wave + ' CLEARED', LW / 2, 84, { size: 30, align: 'center', color: P.paper, shadow: P.coral, sd: 3 });
    T(ctx, 'Choose an upgrade', LW / 2, 118, { size: 18, align: 'center', color: 'rgba(243,232,201,0.8)', weight: 'normal' });
    sv.offers.forEach((id, i) => {
      const k = clamp01((c.t - 6 - i * 8) / 14), sx = Math.max(0.02, Math.abs(Math.cos(k * Math.PI)));
      const sel = c.sel === i, picked = c.picked === i, other = c.picked >= 0 && !picked;
      const pk = c.picked >= 0 ? clamp01(c.pt / 20) : 0;
      drawCard(ctx, id, cardX(i), CARD.y, CARD.w, CARD.h, { back: k < 0.5, sx, sc: 1 + (picked ? 0.12 * pk : sel && c.t >= 40 ? 0.05 : 0), dy: (sel && c.t >= 40 ? -8 : 0) - (picked ? 10 * pk : 0) + (other ? 24 * pk : 0), rot: (i - 1) * 0.03 * (1 - k) + (sel ? 0 : (i - 1) * 0.012), sel, n: i + 1 });
      if (other) { ctx.fillStyle = `rgba(10,14,26,${0.6 * pk})`; rr(ctx, cardX(i), CARD.y + 24 * pk, CARD.w, CARD.h, 12); ctx.fill(); }
    });
    T(ctx, '1 / 2 / 3  or  arrows + Enter  or  click', LW / 2, CARD.y + CARD.h + 52, { size: 14, align: 'center', color: 'rgba(243,232,201,0.65)', weight: 'normal' });
    const taken = Object.keys(sv.up);
    if (taken.length) { T(ctx, 'YOUR UPGRADES', LW / 2, CARD.y + CARD.h + 84, { size: 11, align: 'center', color: 'rgba(243,232,201,0.5)' }); upgradeStrip(ctx, sv, LW / 2, CARD.y + CARD.h + 106, 28, true); }
  }

  function upgradeStrip(ctx, sv, cx, y, size, centered) {
    const ids = V().UPGRADES.map((u) => u.id).filter((id) => sv.up[id]), gap = size + 6;
    let x = centered ? cx - (ids.length * gap) / 2 + gap / 2 : cx;
    for (const id of ids) {
      ctx.fillStyle = P.paper; rr(ctx, x - size / 2, y - size / 2, size, size, 5); ctx.fill();
      ART().icon(ctx, id, x, y, size * 0.8);
      if (sv.up[id] > 1) {
        ctx.fillStyle = P.coral; ctx.beginPath(); ctx.arc(x + size / 2 - 1, y + size / 2 - 1, 7, 0, TAU); ctx.fill();
        T(ctx, String(sv.up[id]), x + size / 2 - 1, y + size / 2 + 3, { size: 10, align: 'center', color: P.white });
      }
      x += gap;
    }
  }

  function drawHud(ctx, sim) {
    const sv = sim.sv, W = C.COLS * C.CELL;
    ctx.fillStyle = '#10161f'; ctx.fillRect(0, 0, W, HUD);
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; ctx.fillRect(0, HUD - 2, W, 2);
    T(ctx, 'WAVE ' + String(sv.wave).padStart(2, '0'), 18, 31, { size: 22, color: P.paper });
    T(ctx, 'SCORE', 138, 20, { size: 10, color: 'rgba(243,232,201,0.5)' });
    T(ctx, num(sv.score), 138, 40, { size: 22, color: P.gold });
    const mult = V().comboMult(sv), pulse = ui.pulse > 0 ? 1 + ui.pulse * 0.02 : 1;
    T(ctx, 'COMBO', 262, 20, { size: 10, color: 'rgba(243,232,201,0.5)' });
    ctx.save(); ctx.translate(262, 41); ctx.scale(pulse, pulse); T(ctx, 'x' + mult.toFixed(2), 0, 0, { size: 17, color: sv.combo ? P.coral : 'rgba(243,232,201,0.4)' }); ctx.restore();
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; rr(ctx, 318, 29, 84, 8, 4); ctx.fill();
    if (sv.comboT > 0) { ctx.fillStyle = P.coral; rr(ctx, 318, 29, Math.max(6, 84 * (sv.comboT / SV.COMBO_T)), 8, 4); ctx.fill(); }
    T(ctx, 'HOSTILES', 428, 20, { size: 10, color: 'rgba(243,232,201,0.5)' });
    T(ctx, String(V().hostiles(sim) + sv.portals.length + sv.queue.reduce((a, g) => a + g.types.length, 0)), 428, 41, { size: 22, color: P.gold });
    upgradeStrip(ctx, sv, 522, 24, 24, false);
  }

  function banner(ctx, y, h, text, sub, col, k) {
    const a = clamp01(k < 0.12 ? k / 0.12 : k > 0.86 ? (1 - k) / 0.14 : 1), x = (1 - ART().ease(clamp01(k / 0.14))) * -LW + (k > 0.86 ? (k - 0.86) / 0.14 * LW : 0);
    ctx.save(); ctx.translate(x, 0); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; ctx.fillRect(0, y + 8, LW, h);
    ctx.fillStyle = P.paperDark; ctx.fillRect(0, y + 4, LW, h);
    ctx.fillStyle = P.paper; ctx.fillRect(0, y, LW, h);
    ctx.fillStyle = col; ctx.fillRect(0, y, LW, 6); ctx.fillRect(0, y + h - 6, LW, 6);
    T(ctx, text, LW / 2, y + h / 2 + 12, { size: 60, align: 'center', color: P.ink, shadow: col, sd: 3 });
    if (sub) T(ctx, sub, LW / 2, y + h - 15, { size: 16, align: 'center', color: dim });
    ctx.restore();
  }

  function drawBanners(ctx, sim) {
    const sv = sim.sv;
    if (ui.banner && sv.phase === 'breather') {
      const k = ui.banner.t / (SV.BREATHER + 12), boss = sv.plan.wardens;
      banner(ctx, 150, 104, 'WAVE ' + ui.banner.wave, boss ? (boss > 1 ? 'TWO WARDENS INCOMING' : 'A WARDEN INCOMING') : `${sv.plan.list.length} hostiles through the tears`, boss ? '#3c3f48' : P.coral, clamp01(k));
      ctx.fillStyle = 'rgba(243,232,201,0.3)'; rr(ctx, LW / 2 - 150, 272, 300, 6, 3); ctx.fill();
      ctx.fillStyle = P.coral; rr(ctx, LW / 2 - 150, 272, Math.max(6, 300 * (1 - sv.t / SV.BREATHER)), 6, 3); ctx.fill();
    }
    if (sv.phase === 'clear' && ui.clearInfo) {
      const ci = ui.clearInfo, k = ci.t / SV.CLEAR_T;
      banner(ctx, 170, 104, 'WAVE CLEAR', `+${num(ci.bonus)} wave bonus` + (ci.flawless ? `   +${num(ci.flawless)} FLAWLESS` : ''), ci.flawless ? P.gold : P.coral, clamp01(k));
    }
  }

  function drawPops(ctx) {
    const fx = R().fx;
    for (const p of ui.pops) {
      const k = p.t / p.max, a = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      ctx.save(); ctx.globalAlpha = a;
      T(ctx, p.text, p.x + fx.sx, p.y + HUD + fx.sy - p.t * 0.5, { size: p.size, align: 'center', color: p.col, shadow: 'rgba(8,12,24,0.8)', sd: 2 });
      ctx.restore();
    }
  }

  function drawGame(ctx) {
    const sim = ui.sim, sv = sim.sv;
    R().drawWorld(ctx, sim);
    drawHud(ctx, sim);
    drawPops(ctx);
    drawBanners(ctx, sim);
    if (sv.rapidT > 0) { ctx.fillStyle = 'rgba(232,185,35,0.9)'; rr(ctx, LW / 2 - 60, HUD + 8, 120 * (sv.rapidT / SV.RAPID_T), 5, 2); ctx.fill(); T(ctx, 'RAPID FIRE', LW / 2, HUD + 28, { size: 11, align: 'center', color: '#ffe08a' }); }
    if (ui.cards && sv.phase === 'cards') drawCards(ctx, sim);
    else if (sim.status === 'play' && !ui.paused) R().drawCrosshair(ctx, sim.player, I().mouse.x, I().mouse.y);
    if (sim.status === 'lost') {
      const a = clamp01(ui.endT / 40);
      ctx.fillStyle = `rgba(10,14,26,${0.5 * a})`; ctx.fillRect(0, 0, LW, LH);
      ctx.save(); ctx.globalAlpha = a; T(ctx, 'DESTROYED', LW / 2, LH / 2 - 10, { size: 72, align: 'center', color: P.paper, shadow: P.coralDark, sd: 5 }); ctx.restore();
    }
    if (ui.paused) {
      api().dim(0.6);
      T(ctx, 'PAUSED', LW / 2, LH / 2, { size: 80, align: 'center', color: P.paper, shadow: P.coral, sd: 5 });
      T(ctx, 'P or Esc to resume', LW / 2, LH / 2 + 44, { size: 20, align: 'center', color: P.paper, weight: 'normal' });
      T(ctx, 'Q  Quit to menu', LW / 2, LH / 2 + 78, { size: 20, align: 'center', color: P.gold });
    }
  }

  function drawResults(ctx) {
    const sim = ui.sim, res = ui.res, a = V().ARENAS[ui.arena];
    if (sim) R().drawWorld(ctx, sim); else R().drawWorld(ctx, api().demo);
    api().dim(0.72);
    const x = 60, y = 40, w = 920, h = 600;
    api().card(x, y, w, h);
    T(ctx, res.newBest ? 'NEW PERSONAL BEST' : 'RUN OVER', LW / 2, y + 62, { size: 40, align: 'center', color: P.ink, shadow: res.newBest ? P.gold : P.coral, sd: 3 });
    T(ctx, `${a.name}  -  destroyed on wave ${res.wave}`, LW / 2, y + 92, { size: 16, align: 'center', color: dim, weight: 'normal' });
    const lines = [['WAVES SURVIVED', String(res.cleared)], ['SCORE', num(res.score)], ['BEST COMBO', 'x' + V().comboMult({ combo: res.bestCombo }).toFixed(2) + `  (${res.bestCombo} kills)`], ['KILLS', String(res.killTotal)], ['BANK SHOTS / MINED', `${res.tags.bank} / ${res.tags.mined}`], ['FLAWLESS WAVES', String(res.flawless)]];
    lines.forEach(([k, v], i) => { T(ctx, k, x + 40, y + 140 + i * 30, { size: 13, color: dim }); T(ctx, v, x + 250, y + 140 + i * 30, { size: i === 1 ? 24 : 18, color: i === 1 ? P.coralDark : P.ink }); });
    T(ctx, 'SEED', x + 40, y + 140 + 6 * 30, { size: 13, color: dim });
    T(ctx, String(res.seed), x + 250, y + 140 + 6 * 30, { size: 16, color: P.ink });
    T(ctx, 'HOSTILES DESTROYED', x + 40, y + 360, { size: 12, color: dim });
    const types = Object.keys(res.kills);
    types.forEach((tp, i) => {
      const def = RY.TANKS[tp], cx = x + 62 + (i % 5) * 76, cy = y + 392 + ((i / 5) | 0) * 52;
      R().drawTank(ctx, { x: cx, y: cy, r: Math.min(def.r, 14) * 0.85, hull: 0, turret: -0.4, def, type: tp, recoil: 0, tread: 0, hp: def.hp, maxHp: def.hp, alive: true }, true);
      T(ctx, 'x' + res.kills[tp], cx + 22, cy + 5, { size: 15, color: P.ink });
    });
    if (!types.length) T(ctx, 'none', x + 40, y + 396, { size: 14, color: 'rgba(20,27,43,0.4)', weight: 'normal' });
    T(ctx, 'UPGRADES TAKEN', x + 40, y + 480, { size: 12, color: dim });
    const ups = V().UPGRADES.filter((u) => res.upgrades[u.id]);
    ups.forEach((u, i) => {
      const cx = x + 58 + (i % 9) * 38, cy = y + 508 + ((i / 9) | 0) * 36;
      ctx.fillStyle = 'rgba(20,27,43,0.08)'; rr(ctx, cx - 16, cy - 16, 32, 32, 6); ctx.fill();
      ART().icon(ctx, u.id, cx, cy, 26);
      if (res.upgrades[u.id] > 1) { ctx.fillStyle = P.coral; ctx.beginPath(); ctx.arc(cx + 13, cy + 13, 7, 0, TAU); ctx.fill(); T(ctx, String(res.upgrades[u.id]), cx + 13, cy + 17, { size: 10, align: 'center', color: P.white }); }
    });
    if (!ups.length) T(ctx, 'none', x + 40, y + 512, { size: 14, color: 'rgba(20,27,43,0.4)', weight: 'normal' });
    T(ctx, 'TOP 5  -  ' + a.name.toUpperCase(), x + 520, y + 140, { size: 13, color: dim });
    boardRows(ctx, res.list, x + 520, y + 154, 360, res.rank);
    if (res.rank < 0) T(ctx, 'Not in the top 5', x + 520, y + 304, { size: 13, color: dim, weight: 'normal' });
    const rs = rects();
    button(ctx, rs[0], 'Retry'); button(ctx, rs[1], 'Change arena'); button(ctx, rs[2], 'Menu');
  }

  function draw(ctx) {
    if (ui.page === 'select') drawSelect(ctx);
    else if (ui.page === 'results') drawResults(ctx);
    else if (ui.sim) drawGame(ctx);
  }

  // ---------- render hooks (called from render.js drawWorld) ----------
  function drawFloor(ctx, sim, D) {
    const sv = sim.sv, t = R().fx.time;
    for (const r of sv.regrow) ART().drawRegrow(ctx, r, D, t);
    for (const s of sv.scraps) ART().drawScrap(ctx, s, t);
    for (const po of sv.portals) ART().drawPortal(ctx, po, t);
  }
  function drawAbove(ctx, sim) {
    const sv = sim.sv, t = R().fx.time;
    for (const e of sim.tanks) if (e.alive && e.rise < 1) ART().drawRimOver(ctx, e);
    for (const q of sim.players) { const st = sv.pl ? sv.pl[q.slot || 0] : sv; if (st.shield > 0 && q.alive) ART().drawShield(ctx, q, st.shield, t); }
  }

  // ---------- registrations ----------
  RY.Menu.register({
    id: 'survival', label: 'Survival', sub: 'Endless waves, one life', order: 50,
    enter: () => { A().init(); A().sfx('ui'); api().go('fade', () => { api().setState('survival'); open(); }); },
    badge: () => { let b = 0; for (let i = 0; i < V().ARENAS.length; i++) b = Math.max(b, bestOf(i)); return b ? 'best ' + num(b) : ''; }
  });

  RY.HowTo.register({
    id: 'survival', title: 'Survival', order: 50,
    draw(c, x, y, w) {
      const H = RY.HowTo;
      H.heading(c, 'SURVIVAL  -  endless waves, one life', x, y);
      [['Arenas', 'four, with a top 5 each'], ['Portals', 'torn paper; enemies climb out'], ['Scraps', 'drive over them to score'], ['Combo', 'quick kills raise the multiplier'], ['Cards', 'pick 1 of 3 after each wave (1/2/3)']].forEach((l, i) => H.line(c, l[0], l[1], x, y + 36 + i * 19));
      H.note(c, 'BANK SHOT (ricochet kill) and MINED (mine kill) pay a bonus.', x, y + 144);
      H.note(c, 'Flawless waves pay more. Breakable walls regrow every 3rd wave.', x, y + 161);
      ART().icon(c, 'shield', x + w - 30, y + 60, 44);
      return 176;
    }
  });

  RY.SurvivalUI = {
    update, draw, drawFloor, drawAbove, open, begin, ui, rects, consume, bestOf, drawBanners, drawPops, popsUpdate, drawCard, upgradeStrip, boardRows, CARD, cardX, num,
    inPlay: () => ui.page === 'game' && !!ui.sim && !ui.paused && ui.sim.sv.phase !== 'cards' && ui.sim.status === 'play',
    hideCursor: () => ui.page === 'game' && !!ui.sim && !ui.paused && ui.sim.status === 'play' && ui.sim.sv.phase !== 'cards',
    get sim() { return ui.sim; }
  };
})();
