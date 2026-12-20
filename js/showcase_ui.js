(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, LW = RY.LW, LH = RY.LH, HUD = C.HUD, TAU = Math.PI * 2, P = RY.PALETTE;
  const R = () => RY.Render, A = () => RY.Audio, I = () => RY.Input, SC = () => RY.Showcase;
  const api = () => RY.Main.coopApi;
  const INK = 'rgba(20,27,43,0.62)';
  const SFX_VOL = 0.34;

  // Tank Showcase pages: a list of every unit, and a unit page with a live scripted demo on the real sim.
  const ui = {
    page: 'list', pg: 0, sel: null, idx: 0, level: 1, demo: null, t: 0, hl: {}, px: -1, py: -1, lay: null, ents: [], key: {}, vol: null, leaving: false
  };

  // ---------- geometry ----------
  const CARD = { x: 30, y: 96, w: 980, h: 560 };
  const COL = { w: 296, gap: 22, x0: 54, top: 122, bottom: 598, row: 44, head: 26, n: 3 };
  const DEMO = { x: 54, y: 122, w: 620, h: 388 };

  // groups flow into columns: 'you' and the forms share the first, each hostile group starts a column; overflow continues in the next
  function layout(ents) {
    const cols = [], pages = [];
    let col = null;
    const open = (title, cont) => {
      const used = pages.length ? pages[pages.length - 1].length : 0;
      if (!pages.length || pages[pages.length - 1].length >= COL.n) pages.push([]);
      col = { y: COL.top, items: [] };
      pages[pages.length - 1].push(col);
      return col;
    };
    const fresh = () => { open(); };
    const groups = SC().GROUPS;
    let fresh0 = true;
    for (const g of groups) {
      const list = ents.map((e, i) => ({ e, i })).filter((q) => q.e.group === g.id);
      if (!list.length) continue;
      if (fresh0 || g.id === 'hostile' || g.id === 'sticker') { fresh(); fresh0 = false; }
      else if (col.y + COL.head + COL.row > COL.bottom) fresh();
      let title = g.title;
      for (let k = 0; k < list.length; k++) {
        if (title && col.y + COL.head + COL.row > COL.bottom) { fresh(); title = g.title; }
        if (title) { col.items.push({ head: title, y: col.y }); col.y += COL.head; title = null; }
        if (col.y + COL.row > COL.bottom) { fresh(); title = g.title; col.items.push({ head: title, y: col.y }); col.y += COL.head; title = null; }
        col.items.push({ idx: list[k].i, y: col.y }); col.y += COL.row;
      }
      col.y += 10;
    }
    const rows = [];
    pages.forEach((cs, pi) => cs.forEach((cc, ci) => cc.items.forEach((it) => { if (it.idx != null) rows.push({ idx: it.idx, pg: pi, col: ci, y: it.y, x: COL.x0 + ci * (COL.w + COL.gap), w: COL.w, h: COL.row - 4 }); })));
    return { pages, rows };
  }

  function rects() {
    if (ui.page === 'list') {
      const L = ui.lay, out = L.rows.filter((r) => r.pg === ui.pg).map((r) => ({ id: 'e' + r.idx, x: r.x, y: r.y, w: r.w, h: r.h }));
      out.push({ id: 'back', x: 54, y: 606, w: 120, h: 38 });
      if (L.pages.length > 1) out.push({ id: 'pgprev', x: 790, y: 606, w: 44, h: 38 }, { id: 'pgnext', x: 936, y: 606, w: 44, h: 38 });
      return out;
    }
    const out = [{ id: 'back', x: 54, y: 614, w: 110, h: 34 }, { id: 'prev', x: 176, y: 614, w: 44, h: 34 }, { id: 'next', x: 226, y: 614, w: 44, h: 34 }, { id: 'demo', x: DEMO.x, y: DEMO.y, w: DEMO.w, h: DEMO.h }];
    if (ents(ui.idx).kind === 'hostile') for (let l = 1; l <= 3; l++) out.push({ id: 'l' + l, x: 698 + (l - 1) * 98, y: LEVEL_Y, w: 90, h: 32 });
    return out;
  }
  const LEVEL_Y = 472;
  const ents = (i) => ui.ents[i];

  // ---------- lifecycle ----------
  function open() {
    A().init();
    ui.ents = SC().entries(); ui.lay = layout(ui.ents);
    ui.page = 'list'; ui.t = 0; ui.hl = {}; ui.px = I().mouse.x; ui.py = I().mouse.y; ui.demo = null; ui.leaving = false;
    if (ui.idx >= ui.ents.length) ui.idx = 0;
    ui.sel = 'e' + ui.idx; ui.pg = (ui.lay.rows.find((r) => r.idx === ui.idx) || { pg: 0 }).pg;
    ui.key = {}; ui.prevHook = I().onKey; I().onKey = hook;
    const bus = A().kit && A().kit.sfxBus;
    if (bus) { if (ui.vol == null) ui.vol = bus.gain.value; bus.gain.value = ui.vol * SFX_VOL / 0.9 * 0.9; }
    A().music('title'); A().setTread(0);
    I().clear();
  }

  // nothing survives the page: renderer state, the sim and the sound bus go back as they were
  function close() {
    const bus = A().kit && A().kit.sfxBus;
    if (bus && ui.vol != null) bus.gain.value = ui.vol;
    if (I().onKey === hook) I().onKey = ui.prevHook;
    ui.prevHook = null; ui.vol = null; ui.demo = null; ui.leaving = true;
    R().reset(); I().clear();
  }

  function leave() {
    A().sfx('ui'); ui.leaving = true;
    api().go('fade', () => { close(); api().enterMenu(); RY.Main.menu.sel = 'showcase'; });
  }

  function openUnit(i, keepLevel) {
    ui.idx = i; ui.page = 'unit'; ui.t = 0; ui.hl = {}; ui.sel = null; ui.px = I().mouse.x; ui.py = I().mouse.y;
    if (!keepLevel || ents(i).kind !== 'hostile') ui.level = 1;
    startDemo();
    I().clear();
  }
  function startDemo() { R().reset(); ui.demo = SC().demo(ents(ui.idx), ui.level); ui.hl = {}; }
  function backToList() {
    ui.page = 'list'; ui.t = 0; ui.hl = {}; ui.demo = null; R().reset();
    ui.sel = 'e' + ui.idx; ui.pg = (ui.lay.rows.find((r) => r.idx === ui.idx) || { pg: 0 }).pg;
    ui.px = I().mouse.x; ui.py = I().mouse.y; I().clear();
  }

  // ---------- audio: demo events play the normal effects on the quieter bus ----------
  function playAudio(events) {
    const a = A();
    for (const e of events) {
      switch (e.type) {
        case 'fire': a.sfx('fire', { kind: e.kind }); break;
        case 'explosion': a.sfx('explosion', { small: e.small }); break;
        case 'tankDestroyed': a.sfx('tankDestroyed'); break;
        case 'mineBeep': a.sfx('mineBeep', { urgency: e.urgency }); break;
        case 'transform': a.sfx(e.dir > 0 ? 'transform' : 'foldback'); break;
        case 'ricochet': case 'cancel': case 'mineLaid': case 'mortarLaunch': case 'mortarLand': case 'deflect': case 'wallBreak': case 'bossHit':
        case 'superMissile': case 'jump': case 'land': case 'teleport': case 'grappleFire': case 'pipLost': case 'pipGain': a.sfx(e.type); break;
        case 'grappleAttach': case 'crush': a.sfx('clank'); break;
        default: a.sfx(e.type, e); break;
      }
    }
  }

  // ---------- update ----------
  // digit taps ride on the key hook for the page's lifetime so a quick tap is never missed
  const hook = (code) => { if (/^Digit[123]$/.test(code)) ui.key[code] = true; if (ui.prevHook) ui.prevHook(code); };
  const edge = (code) => { const v = !!ui.key[code]; ui.key[code] = false; return v; };

  function update() {
    ui.t++;
    const m = I().mouse, rs = rects(), hit = rs.find((r) => m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h);
    const moved = m.x !== ui.px || m.y !== ui.py;
    if (moved) { if (hit && hit.id !== ui.sel && hit.id !== 'demo') { ui.sel = hit.id; A().sfx('tick'); } ui.px = m.x; ui.py = m.y; }
    if (ui.page === 'list') updateList(rs, hit); else updateUnit(rs, hit);
    for (const r of rs) ui.hl[r.id] = (ui.hl[r.id] || 0) + ((r.id === ui.sel ? 1 : 0) - (ui.hl[r.id] || 0)) * 0.28;
    A().music('title');
  }

  function flat() { return ui.lay.rows.map((r) => 'e' + r.idx); }
  function setSel(id) {
    if (id === ui.sel) return;
    ui.sel = id; A().sfx('tick');
    const r = ui.lay.rows.find((q) => 'e' + q.idx === id);
    if (r) { ui.pg = r.pg; ui.idx = r.idx; }
  }

  function updateList(rs, hit) {
    const L = ui.lay, ids = flat().concat(['back']), cur = ids.indexOf(ui.sel);
    if (I().take('up')) setSel(ids[(Math.max(0, cur) - 1 + ids.length) % ids.length]);
    if (I().take('down')) setSel(ids[(Math.max(0, cur) + 1) % ids.length]);
    const side = (d) => {
      const r = L.rows.find((q) => 'e' + q.idx === ui.sel);
      if (!r) return;
      const same = L.rows.filter((q) => q.pg === r.pg && q.col === r.col + d);
      if (!same.length) { if (d > 0 && L.pages.length > 1 && r.pg < L.pages.length - 1) { const nx = L.rows.filter((q) => q.pg === r.pg + 1 && q.col === 0); if (nx.length) setSel('e' + nx[0].idx); } return; }
      const k = L.rows.filter((q) => q.pg === r.pg && q.col === r.col).indexOf(r);
      setSel('e' + same[Math.min(k, same.length - 1)].idx);
    };
    if (I().take('left')) side(-1);
    if (I().take('right')) side(1);
    const click = I().take('click'), enter = I().take('enter');
    if (I().take('back')) { leave(); return; }
    const id = click ? (hit && hit.id) : enter ? ui.sel : null;
    if (!id) return;
    if (id === 'back') { leave(); return; }
    if (id === 'pgprev' || id === 'pgnext') { const n = Math.max(0, Math.min(L.pages.length - 1, ui.pg + (id === 'pgnext' ? 1 : -1))); if (n !== ui.pg) { ui.pg = n; A().sfx('tick'); } return; }
    if (id[0] === 'e') { A().sfx('ui'); ui.sel = id; openUnit(+id.slice(1)); }
  }

  function step(n) { const k = (ui.idx + n + ui.ents.length) % ui.ents.length; A().sfx('tick'); openUnit(k, true); }
  function setLevel(l) { if (ents(ui.idx).kind !== 'hostile' || l === ui.level || l < 1 || l > 3) return; ui.level = l; A().sfx('tick'); startDemo(); }

  function updateUnit(rs, hit) {
    const e = ents(ui.idx);
    if (I().take('left')) step(-1);
    if (I().take('right')) step(1);
    if (I().take('up')) setLevel(ui.level + 1);
    if (I().take('down')) setLevel(ui.level - 1);
    for (let l = 1; l <= 3; l++) if (edge('Digit' + l)) setLevel(l);
    const click = I().take('click'), enter = I().take('enter');
    if (I().take('back')) { A().sfx('ui'); backToList(); return; }
    if (!ui.demo) return;
    if (enter) { A().sfx('tick'); startDemo(); }
    if (click && hit) {
      if (hit.id === 'back') { A().sfx('ui'); backToList(); return; }
      if (hit.id === 'prev') { step(-1); return; }
      if (hit.id === 'next') { step(1); return; }
      if (hit.id[0] === 'l') { setLevel(+hit.id.slice(1)); }
      else if (hit.id === 'demo') { A().sfx('tick'); startDemo(); }
    }
    const d = ui.demo;
    if (!d) return;
    d.step();
    if (d.restarted) R().reset();
    else { R().consume(d.sim.events, d.sim); playAudio(d.sim.events); R().update(d.sim); }
  }

  // ---------- drawing helpers ----------
  const T = (ctx, s, x, y, o) => R().text(ctx, s, x, y, o);
  const rr = (ctx, x, y, w, h, r) => R().rr(ctx, x, y, w, h, r);

  function fit(ctx, s, maxW, size, weight) {
    ctx.font = `${weight || 'bold'} ${size}px "Trebuchet MS", Verdana, sans-serif`;
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 3 && ctx.measureText(s + '...').width > maxW) s = s.slice(0, -1);
    return s + '...';
  }
  function wrap(ctx, s, maxW, size, weight) {
    ctx.font = `${weight || 'normal'} ${size}px "Trebuchet MS", Verdana, sans-serif`;
    const words = String(s).split(' '), lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function card() {
    return (ctx) => {
      ctx.fillStyle = 'rgba(8,12,24,0.45)'; rr(ctx, CARD.x + 8, CARD.y + 10, CARD.w, CARD.h, 14); ctx.fill();
      ctx.fillStyle = P.paperDark; rr(ctx, CARD.x, CARD.y + 5, CARD.w, CARD.h, 14); ctx.fill();
      ctx.fillStyle = P.paper; rr(ctx, CARD.x, CARD.y, CARD.w, CARD.h, 14); ctx.fill();
      ctx.strokeStyle = 'rgba(20,27,43,0.18)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); rr(ctx, CARD.x + 10, CARD.y + 10, CARD.w - 20, CARD.h - 20, 9); ctx.stroke(); ctx.setLineDash([]);
    };
  }

  function backdrop(ctx) {
    ctx.fillStyle = '#18233a'; ctx.fillRect(0, 0, LW, LH);
    ctx.strokeStyle = 'rgba(190,208,240,0.06)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= LW; x += 40) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, LH); }
    for (let y = 0; y <= LH; y += 40) { ctx.moveTo(0, y + 0.5); ctx.lineTo(LW, y + 0.5); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.fillRect(0, 0, LW, LH);
    T(ctx, 'TANK SHOWCASE', LW / 2, 70, { size: 40, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.fillStyle = P.coral; rr(ctx, LW / 2 - 150, 80, 300, 7, 3); ctx.fill();
    card()(ctx);
  }

  function button(ctx, r, label, on) {
    const h = ui.hl[r.id] || 0;
    ctx.fillStyle = P.paperDark; rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = h > 0.5 ? P.coral : on ? P.ink : P.paper; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
    T(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 6, { size: 16, align: 'center', color: h > 0.5 || on ? P.paper : P.ink });
  }

  // a unit's picture, centred on (cx, cy) at scale k: the real renderer for tanks, the form's own art for forms
  function drawIcon(ctx, e, cx, cy, k, level, mode) {
    ctx.save(); ctx.translate(cx, cy);
    if (e.kind === 'form') {
      const f = RY.Forms.get(e.form);
      ctx.fillStyle = f.color; ctx.globalAlpha = 0.9; rr(ctx, -19 * k, -19 * k, 38 * k, 38 * k, 8 * k); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(20,27,43,0.35)'; ctx.lineWidth = 1.5; rr(ctx, -19 * k, -19 * k, 38 * k, 38 * k, 8 * k); ctx.stroke();
      ctx.scale(k * 1.15, k * 1.15);
      if (f.render.tabIcon) f.render.tabIcon(ctx, '#141b2b');
      else { ctx.fillStyle = '#141b2b'; ctx.fillText(f.keyLabel, 0, 5); }
    } else {
      const def = RY.TANKS[e.type], r = Math.min(def.r, 14) * 0.95;
      ctx.scale(k, k);
      R().drawTank(ctx, { x: 0, y: 0, r, hull: -0.3, turret: -0.5, def: Object.assign({}, level > 1 ? SC().defAt(e.type, level) : def, { hp: 1 }), type: e.type, recoil: 0, tread: mode || 0, hp: 1, maxHp: 0, alive: true, level: level || 1, vis: 1, id: 1, spin: 0.3, stk: e.sticker ? RY.Stickers.make(e.sticker) : undefined });
    }
    ctx.restore();
  }

  // ---------- list ----------
  function drawList(ctx) {
    const L = ui.lay, rs = rects();
    L.pages[ui.pg].forEach((col, ci) => {
      col.items.forEach((it) => {
        const x = COL.x0 + ci * (COL.w + COL.gap);
        if (it.head) { T(ctx, it.head, x + 4, it.y + 17, { size: 13, color: 'rgba(20,27,43,0.55)' }); ctx.fillStyle = 'rgba(20,27,43,0.18)'; ctx.fillRect(x + 4, it.y + 21, COL.w - 8, 1.5); return; }
        const r = rs.find((q) => q.id === 'e' + it.idx), e = ui.ents[it.idx], h = ui.hl[r.id] || 0;
        ctx.fillStyle = 'rgba(20,27,43,0.07)'; rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
        ctx.save(); ctx.globalAlpha = h; ctx.fillStyle = P.coral; rr(ctx, r.x - 3 * h, r.y, r.w + 6 * h, r.h, 8); ctx.fill(); ctx.restore();
        if (h > 0.5) { ctx.fillStyle = P.coralDark; ctx.beginPath(); ctx.moveTo(r.x - 12, r.y + r.h / 2 - 7); ctx.lineTo(r.x - 3, r.y + r.h / 2); ctx.lineTo(r.x - 12, r.y + r.h / 2 + 7); ctx.closePath(); ctx.fill(); }
        drawIcon(ctx, e, r.x + 24, r.y + r.h / 2, 0.92, 1, 0);
        const hot = h > 0.5, tw = r.w - 56 - (e.kind === 'form' ? 22 : 0);
        T(ctx, fit(ctx, e.name, tw, 16), r.x + 50, r.y + 17, { size: 16, color: hot ? P.paper : P.ink });
        T(ctx, fit(ctx, e.line, r.w - 58, 11.5, 'normal'), r.x + 50, r.y + 33, { size: 11.5, weight: 'normal', color: hot ? 'rgba(255,250,240,0.9)' : INK });
        if (e.kind === 'form') T(ctx, e.key, r.x + r.w - 12, r.y + 18, { size: 13, align: 'right', color: hot ? P.paper : P.coralDark });
      });
    });
    button(ctx, rs.find((q) => q.id === 'back'), 'Back');
    if (L.pages.length > 1) {
      button(ctx, rs.find((q) => q.id === 'pgprev'), '<'); button(ctx, rs.find((q) => q.id === 'pgnext'), '>');
      T(ctx, `page ${ui.pg + 1}/${L.pages.length}`, 885, 631, { size: 14, align: 'center', color: INK });
    }
    T(ctx, 'Arrows move  ·  Enter or click opens  ·  Esc back', 520, 631, { size: 13, align: 'center', color: 'rgba(20,27,43,0.5)', weight: 'normal' });
  }

  // ---------- unit page ----------
  function drawDemo(ctx, d) {
    const a = d.arena, s = Math.min(DEMO.w / a.w, DEMO.h / a.h), dw = a.w * s, dh = a.h * s, ox = DEMO.x + (DEMO.w - dw) / 2, oy = DEMO.y + (DEMO.h - dh) / 2;
    ctx.fillStyle = P.paperDark; rr(ctx, ox - 8, oy - 4, dw + 16, dh + 16, 12); ctx.fill();
    ctx.fillStyle = P.ink; rr(ctx, ox - 5, oy - 5, dw + 10, dh + 10, 9); ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.rect(ox, oy, dw, dh); ctx.clip();
    ctx.translate(ox, oy); ctx.scale(s, s); ctx.translate(0, -HUD);
    R().drawWorld(ctx, d.sim);
    ctx.restore();
    const f = d.fade();
    if (f > 0.01) { ctx.fillStyle = `rgba(15,21,34,${f})`; ctx.fillRect(ox, oy, dw, dh); }
    return { x: ox, y: oy, w: dw, h: dh };
  }

  function drawUnit(ctx) {
    const e = ents(ui.idx), d = ui.demo, rs = rects();
    if (d) {
      const box = drawDemo(ctx, d);
      // caption under the demo, with a thin loop clock
      ctx.fillStyle = 'rgba(20,27,43,0.08)'; rr(ctx, DEMO.x, 522, DEMO.w, 50, 10); ctx.fill();
      const cap = d.caption || '', lines = wrap(ctx, cap, DEMO.w - 28, 17, 'bold').slice(0, 2);
      lines.forEach((ln, i) => T(ctx, ln, DEMO.x + 14, 546 + i * 21 - (lines.length > 1 ? 7 : 0), { size: 17, color: P.ink }));
      const k = d.t / d.scen.loop;
      ctx.fillStyle = 'rgba(20,27,43,0.15)'; ctx.fillRect(DEMO.x + 14, 566, DEMO.w - 28, 2);
      ctx.fillStyle = P.coral; ctx.fillRect(DEMO.x + 14, 566, (DEMO.w - 28) * k, 2);
      if (e.kind === 'form') drawAbilityChips(ctx, e, d);
    }
    // right column
    const X = 698, W = 288;
    drawIcon(ctx, e, 952, 150, 1.5, ui.level, ui.demo ? ui.demo.t * 0.6 : 0);
    T(ctx, fit(ctx, e.name, 238, 30), X, 148, { size: 30, color: P.ink });
    const tag = e.kind === 'player' ? 'YOUR TANK' : e.kind === 'form' ? "DIRECTOR'S CUT FORM  ·  KEY " + e.key : e.kind === 'sticker' ? 'STICKER  ·  ON ANY HOSTILE' : 'HOSTILE';
    T(ctx, tag, X, 168, { size: 11.5, color: P.coralDark });
    let y = 192;
    for (const ln of wrap(ctx, e.line, W, 13.5, 'bold').slice(0, 2)) { T(ctx, ln, X, y, { size: 13.5, color: P.ink }); y += 17; }
    y += 8;
    T(ctx, e.kind === 'hostile' ? 'HOW IT WORKS / HOW TO BEAT IT' : 'HOW IT WORKS', X, y, { size: 11.5, color: 'rgba(20,27,43,0.55)' }); y += 7;
    ctx.fillStyle = 'rgba(20,27,43,0.18)'; ctx.fillRect(X, y, W, 1.5); y += 17;
    for (const h of e.how) for (const [i, ln] of wrap(ctx, h, W - 14, 12.5, 'normal').entries()) { if (!i) { ctx.fillStyle = P.coral; ctx.beginPath(); ctx.arc(X + 4, y - 4, 2.4, 0, TAU); ctx.fill(); } T(ctx, ln, X + 14, y, { size: 12.5, weight: 'normal', color: P.ink }); y += 16; }
    y += 8;
    T(ctx, e.kind === 'form' ? 'ABILITIES' : 'STATS', X, y, { size: 11.5, color: 'rgba(20,27,43,0.55)' }); y += 7;
    ctx.fillStyle = 'rgba(20,27,43,0.18)'; ctx.fillRect(X, y, W, 1.5); y += 16;
    if (e.kind === 'form') y = drawAbilityList(ctx, e, X, y, W);
    for (const [k, v] of SC().stats(e, ui.level)) {
      if (y > 630) break;
      T(ctx, k, X, y, { size: 12.5, weight: 'normal', color: INK }); T(ctx, v, X + W, y, { size: 12.5, align: 'right', color: P.ink }); y += 16;
    }
    if (e.kind === 'hostile') {
      for (let l = 1; l <= 3; l++) { const r = rs.find((q) => q.id === 'l' + l); button(ctx, r, 'Level ' + l, ui.level === l); }
      let ny = LEVEL_Y + 52;
      for (const n of SC().levelNotes(e, ui.level)) for (const ln of wrap(ctx, n, W - 10, 11.5, 'normal')) { if (ny > 656) break; T(ctx, ln, X + 8, ny, { size: 11.5, weight: 'normal', color: P.ink }); ny += 14; }
    }
    button(ctx, rs.find((q) => q.id === 'back'), 'Back');
    button(ctx, rs.find((q) => q.id === 'prev'), '<'); button(ctx, rs.find((q) => q.id === 'next'), '>');
    T(ctx, `${ui.idx + 1} / ${ui.ents.length}`, 284, 637, { size: 14, color: INK, align: 'left' });
    T(ctx, e.kind === 'hostile' ? '< >  units   Up/Down  level   Enter  restart   Esc  list' : '< >  units   Enter  restart   Esc  list', 366, 637, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.5)', align: 'left' });
  }

  // the form's registered slots with their own icons; the one in use lights up
  function slotsOf(e, d) { const f = RY.Forms.get(e.form); return f && f.hud.slots ? f.hud.slots(d.sim.player) : []; }
  function drawAbilityChips(ctx, e, d) {
    const f = RY.Forms.get(e.form), sl = slotsOf(e, d), n = sl.length;
    if (!n) return;
    const w = Math.min(150, (DEMO.w - (n - 1) * 8) / n), cap = d.caption || '';
    sl.forEach((s, i) => {
      const x = DEMO.x + i * (w + 8), y = 576, on = cap.indexOf(s.name + ' (') === 0;
      ctx.fillStyle = on ? f.color : 'rgba(20,27,43,0.08)'; rr(ctx, x, y, w, 30, 7); ctx.fill();
      ctx.save(); ctx.translate(x + 17, y + 15); ctx.scale(0.8, 0.8);
      const col = '#141b2b';
      if (!(f.render.icon && f.render.icon(ctx, s.icon, col) !== false)) { ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.stroke(); }
      ctx.restore();
      T(ctx, fit(ctx, s.name, w - 36, 11), x + 32, y + 13, { size: 11, color: P.ink });
      T(ctx, s.key, x + 32, y + 25, { size: 9.5, weight: 'normal', color: on ? P.ink : INK });
    });
  }
  function drawAbilityList(ctx, e, X, y, W) {
    const f = RY.Forms.get(e.form), lines = f && f.howto ? f.howto.lines.filter((l) => l[0]) : [];
    for (const [k, v] of lines) {
      const ls = wrap(ctx, v, W - 96, 12, 'normal');
      T(ctx, k, X, y, { size: 12, color: P.coralDark });
      ls.forEach((ln, i) => { T(ctx, ln, X + 96, y, { size: 12, weight: 'normal', color: P.ink }); y += 15; });
    }
    return y + 6;
  }

  function draw(ctx) {
    backdrop(ctx);
    const e = ui.ents[ui.idx];
    const ex = Math.min(1, ui.t / 14), k = 1 - Math.pow(1 - ex, 3);
    ctx.save(); ctx.globalAlpha = k; ctx.translate((1 - k) * 24, 0);
    if (ui.page === 'list') drawList(ctx); else if (e) drawUnit(ctx);
    ctx.restore();
  }

  RY.Menu.register({
    id: 'showcase', label: 'Tank Showcase', sub: 'Every tank and form, with a live demo', order: 60,
    enter: () => { A().init(); A().sfx('ui'); api().go('fade', () => { api().setState('showcase'); open(); }); }
  });

  RY.ShowcaseUI = { update, draw, open, close, ui, rects, layout, hideCursor: () => false };
})();
