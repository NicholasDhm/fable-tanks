(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, LW = RY.LW, LH = RY.LH, HUD = C.HUD, TAU = Math.PI * 2;
  const R = RY.Render, A = RY.Audio, I = RY.Input, S = RY.Sim, P = RY.PALETTE;
  const STEP_MS = 1000 / 60;
  const TOTAL = RY.LEVELS.length;

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  let k = 1;

  function fit() {
    const dpr = window.devicePixelRatio || 1;
    const s = Math.min(window.innerWidth / LW, window.innerHeight / LH);
    const cw = Math.max(1, Math.floor(LW * s)), ch = Math.max(1, Math.floor(LH * s));
    canvas.style.width = cw + 'px'; canvas.style.height = ch + 'px';
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    k = canvas.width / LW;
  }

  const BEST_KEY = { campaign: 'ry_best', director: 'ry_best_dc' };
  function loadBest(mode) { try { return parseInt(localStorage.getItem(BEST_KEY[mode]), 10) || 0; } catch (e) { return 0; } }
  function saveBest(mode, n) { try { localStorage.setItem(BEST_KEY[mode], String(n)); } catch (e) { /* ignore */ } }

  let state = 'title', stateT = 0, paused = false, sim = null, trans = null, endT = 0, endDone = false, lostDone = false, hitStop = 0;
  let game = newGame('campaign'), bests = { campaign: loadBest('campaign'), director: loadBest('director') }, acc = 0, last = 0, demo = null, dangerT = 0, treadT = 0;
  let clearInfo = null;
  const menu = { page: 'main', sel: 'campaign', mode: 'campaign', t: 0, px: -1, py: -1, hl: {}, hp: 0, mp: 0 };

  let notice = null, picker = null;

  function loadTrackFile(f) {
    if (!f || !(/^audio\//.test(f.type) || /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba)$/i.test(f.name || ''))) { notice = { text: 'Could not play that file', t: 240 }; return; }
    A.setTrack(f, f.name, true);
  }

  function pickTrack() {
    if (!picker) {
      picker = document.createElement('input');
      picker.type = 'file'; picker.accept = 'audio/*'; picker.style.display = 'none';
      picker.addEventListener('change', () => { loadTrackFile(picker.files && picker.files[0]); picker.value = ''; });
    }
    picker.click();
  }

  function trackLabel() {
    const n = A.trackName();
    if (!n) return null;
    return '\u266A ' + (n.length > 30 ? n.slice(0, 27) + '...' : n);
  }

  function newGame(mode) { return { mission: 0, lives: C.LIVES, cleared: 0, kills: {}, extra: false, mode: mode || 'campaign' }; }

  function go(kind, mid) { trans = { kind, t: 0, dur: 16, phase: 0, mid }; }
  function setState(s) { state = s; stateT = 0; }

  function hostiles(s) { let n = 0; for (const t of s.tanks) if (t.team === 'e' && t.alive) n++; return n; }

  function beginMission(i, withTransition, kind) {
    const start = () => {
      game.mission = i;
      sim = S.create(i, { mode: game.mode });
      R.reset();
      endT = 0; endDone = false; lostDone = false; hitStop = 0;
      if (i + 1 > bests[game.mode]) { bests[game.mode] = i + 1; saveBest(game.mode, bests[game.mode]); }
      setState('intro');
      A.music(null);
      A.setTread(0);
      A.setPower(false); A.setLumen(false); A.lumenLoop(0, 0); A.setWyrm(false);
      A.jingle('intro');
    };
    if (withTransition) go(kind || 'slide', start); else start();
  }

  function makeDemo() {
    demo = S.create(0, { seed: 7 });
    demo.tanks.length = 0; demo.player = null;
    const lanes = [['twin', 100, 100, 940, 0.011], ['player', 170, 120, 900, 0.008], ['bulwark', 320, 100, 700, 0.006], ['charger', 500, 80, 960, 0.013], ['warden', 580, 160, 880, 0.007]];
    lanes.forEach((l, i) => { const t = S.addTank(demo, l[0], l[2], l[1], i === 1 ? 'p' : 'e'); t.frozen = true; t.lane = l; t.ph = i * 1.7; });
    const s = S.addTank(demo, 'sentry', 950, 320, 'e'); s.frozen = true; s.turret = Math.PI;
    const lo = S.addTank(demo, 'lobber', 140, 420, 'e'); lo.frozen = true;
    demo.player = demo.tanks[1];
  }

  function updateDemo() {
    const t0 = stateT;
    for (const t of demo.tanks) {
      t.iframes = 999;
      if (t.lane) {
        const [, y, x0, x1, w] = t.lane, ox = t.x;
        const u = (Math.sin(t0 * w + t.ph) + 1) / 2;
        t.x = x0 + (x1 - x0) * u; t.y = y;
        t.hull = Math.cos(t0 * w + t.ph) >= 0 ? 0 : Math.PI;
        t.tread += Math.abs(t.x - ox);
        t.turret = t.hull + Math.sin(t0 * 0.02 + t.ph) * 0.8;
      } else t.turret += Math.sin(t0 * 0.01 + t.id) * 0.01;
    }
    if (t0 % 110 === 50) { const c = demo.tanks[(t0 / 110 | 0) % demo.tanks.length]; if (c) { c.cool = 0; S.fireWeapon(demo, c, c.turret); } }
    S.step(demo, {});
    for (const t of demo.tanks) t.frozen = true;
    R.consume(demo.events, demo);
    R.update(demo);
  }

  function playAudio(events) {
    for (const e of events) {
      switch (e.type) {
        case 'fire': A.sfx('fire', { kind: e.kind }); break;
        case 'ricochet': A.sfx('ricochet'); break;
        case 'cancel': A.sfx('cancel'); break;
        case 'explosion': A.sfx('explosion', { small: e.small }); break;
        case 'tankDestroyed':
          A.sfx('tankDestroyed');
          if (e.team === 'e') game.kills[e.tankType] = (game.kills[e.tankType] || 0) + 1;
          break;
        case 'mineLaid': A.sfx('mineLaid'); break;
        case 'mineBeep': A.sfx('mineBeep', { urgency: e.urgency }); break;
        case 'mortarLaunch': A.sfx('mortarLaunch'); break;
        case 'mortarLand': A.sfx('mortarLand'); break;
        case 'deflect': A.sfx('deflect'); break;
        case 'wallBreak': A.sfx('wallBreak'); break;
        case 'bossHit': A.sfx('bossHit'); break;
        case 'transform': A.sfx(e.dir > 0 ? 'transform' : 'foldback'); break;
        case 'superMissile': A.sfx('superMissile'); hitStop = 3; break;
        case 'jump': A.sfx('jump'); break;
        case 'land': A.sfx('land'); break;
        case 'teleport': A.sfx('teleport'); break;
        case 'grappleFire': A.sfx('grappleFire'); break;
        case 'grappleAttach': case 'crush': A.sfx('clank'); break;
        case 'pipLost': A.sfx('pipLost'); break;
        case 'pipGain': A.sfx('pipGain'); break;
        case 'lumenXf': A.sfx('lumenXf', { dir: e.dir }); break;
        case 'lumenBeamStart': A.sfx('lumenBeamStart'); hitStop = 2; break;
        default: if (e.type.startsWith('lumen') || e.type.startsWith('wyrm') || e.type.startsWith('e2')) A.sfx(e.type, e); break;
      }
    }
  }

  function dangerLevel() {
    let d = 0;
    for (const t of sim.tanks) if (t.team === 'e' && t.alive) d += C.DANGER[t.type] || 0.5;
    return Math.min(1, d / 3.2);
  }

  function updatePlay() {
    if (I.take('pause')) { paused = !paused; A.sfx('ui'); if (paused) A.setTread(0); }
    if (paused) {
      A.lumenLoop(0, 0);
      if (I.take('quit')) quitToMenu();
      return;
    }
    const ax = I.axis(), m = I.mouse;
    if (hitStop > 0) { hitStop--; return; }
    const input = { mx: ax.x, my: ax.y, ax: m.x, ay: m.y - HUD, fire: I.firing(), mine: I.take('mine'), jump: I.take('jump'), tele: I.take('tele'), grapple: I.take('grapple'), xf: I.take('xf'), lumen: I.take('lumen'), wyrm: I.take('wyrm'), dig: I.down('Space') };
    S.step(sim, sim.status === 'play' ? input : { mx: 0, my: 0 });
    R.consume(sim.events, sim);
    playAudio(sim.events);
    R.update(sim);
    const pl = sim.player;
    A.setPower(sim.status === 'play' && pl.alive && pl.form === 'colossus');
    A.setLumen(sim.status === 'play' && pl.alive && pl.form === 'lumen');
    A.setWyrm(sim.status === 'play' && pl.alive && pl.form === 'wyrm');
    A.wyrmLoop(pl.alive && pl.bur ? 1 : 0, sim.pools ? Math.min(1, sim.pools.length / 2) : 0, sim.holes ? Math.min(1, sim.holes.length) : 0);
    A.lumenLoop(pl.alive && pl.chg > 0 ? pl.chg / RY.LU.LANCE.charge : 0, pl.alive && pl.beam ? 1 : 0);
    if (pl.grap && pl.grap.state === 'reel') A.sfx('reel', { k: Math.min(1, pl.grap.reelT / 40) });

    if (--dangerT <= 0) { dangerT = 20; A.setDanger(dangerLevel()); }
    if (--treadT <= 0) {
      treadT = 6;
      let sp = 0;
      for (const t of sim.tanks) if (t.alive) sp += Math.hypot(t.vx, t.vy) / 6;
      A.setTread(Math.min(1, sp));
    }

    if (sim.status === 'play') return;
    endT++;
    if (endT === 1) {
      A.music(null); A.setTread(0); A.setPower(false); A.setLumen(false); A.lumenLoop(0, 0); A.setWyrm(false);
      if (sim.status === 'won') {
        game.cleared++; game.extra = false;
        if (game.cleared % C.EXTRA_LIFE_EVERY === 0) { game.lives++; game.extra = true; }
        clearInfo = { kills: Object.assign({}, sim.kills), extra: game.extra, mission: game.mission };
        A.jingle('clear');
      } else {
        game.lives--;
        A.jingle(game.lives <= 0 ? 'gameover' : 'dead');
      }
    }
    if (endT >= 100 && !endDone) {
      endDone = true;
      if (sim.status === 'won') {
        if (game.mission + 1 >= TOTAL) go('fade', () => { setState('victory'); A.jingle('victory'); });
        else go('slide', () => { setState('clear'); });
      } else if (game.lives <= 0) go('fade', () => { setState('gameover'); });
      else beginMission(game.mission, true, 'fade');
    }
  }

  function update() {
    A.syncTrack(((state === 'play' && !paused) || (state === 'coop' && RY.Coop.inPlay()) || (state === 'survival' && RY.SurvivalUI.inPlay()) || (state === 'exped' && RY.Expedition.UI.inPlay())) && !trans);
    if (notice && --notice.t <= 0) notice = null;
    const confirm = I.take('confirm');
    if (I.take('mute')) A.toggleMute();
    if (I.take('blur')) { if (state === 'play') paused = true; else if (state === 'exped') RY.Expedition.UI.blur(); }
    if (trans) {
      trans.t++;
      if (trans.t >= trans.dur) {
        if (trans.phase === 0) { trans.mid(); trans.phase = 1; trans.t = 0; } else trans = null;
      }
      if (state === 'menu') I.clear();
      if (state === 'title' || state === 'gameover' || state === 'victory' || state === 'menu') stateT++;
      if (state === 'victory') confettiRain();
      if (state === 'title' || state === 'menu') updateDemo();
      return;
    }
    stateT++;
    switch (state) {
      case 'title':
        updateDemo();
        if (confirm) { A.init(); A.sfx('ui'); go('fade', () => enterMenu()); }
        else A.music('title');
        break;
      case 'menu':
        updateDemo(); A.music('title'); updateMenu();
        break;
      case 'intro':
        R.update(sim);
        if (stateT >= 150 || (confirm && stateT > 25)) { setState('play'); paused = false; A.music('game'); A.setDanger(dangerLevel()); I.clear(); }
        break;
      case 'play': updatePlay(); break;
      case 'coop': RY.Coop.update(); break;
      case 'survival': RY.SurvivalUI.update(); break;
      case 'exped': RY.Expedition.UI.update(); break;
      case 'clear':
        R.update(sim);
        if (stateT === 70 && clearInfo && clearInfo.extra) A.jingle('extraLife');
        if ((confirm && stateT > 40) || stateT > 420) { A.sfx('ui'); beginMission(game.mission + 1, true, 'slide'); }
        break;
      case 'gameover':
        R.update(sim);
        if (confirm && stateT > 40) { A.sfx('ui'); go('fade', () => enterMenu()); }
        break;
      case 'victory':
        confettiRain(); R.update(sim);
        if (confirm && stateT > 60) { A.sfx('ui'); go('fade', () => enterMenu()); }
        break;
      default: break;
    }
  }

  function confettiRain() {
    if (stateT % 3) return;
    const x = Math.random() * LW;
    R.fx.parts.push({ kind: 'rect', x, y: 0, vx: (Math.random() - 0.5) * 1.2, vy: 1.2 + Math.random() * 1.8, life: 360, max: 360, size: 4 + Math.random() * 4, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 0.3, color: P.confetti[(Math.random() * P.confetti.length) | 0], drag: 1 });
  }

  // ---------- menu ----------
  const Menu = RY.Menu, HowTo = RY.HowTo;
  const best = (m) => () => (bests[m] ? `best ${bests[m]} / ${TOTAL}` : '');
  Menu.register({ id: 'campaign', label: 'Campaign', sub: `The full yard, ${TOTAL} missions`, order: 10, enter: () => startRun('campaign', 0), badge: best('campaign') });
  Menu.register({ id: 'director', label: "Director's Cut", sub: 'Same yard, three paper forms', order: 20, enter: () => startRun('director', 0), badge: best('director') });
  Menu.register({ id: 'coop', label: 'Co-op Online', sub: 'Campaign for two, on two computers', order: 30, enter: () => { A.init(); A.sfx('ui'); go('fade', () => { setState('coop'); RY.Coop.open(); }); } });
  Menu.register({ id: 'missions', label: 'Mission Select', sub: 'Replay any mission you have reached', order: 80, enter: () => { A.sfx('ui'); setPage('missions'); } });
  Menu.register({ id: 'howto', label: 'How to Play', sub: 'Controls and hostiles', order: 90, enter: () => { A.sfx('ui'); setPage('howto'); } });
  Menu.register({ id: 'sound', label: 'Sound', sub: 'Mute and custom music', order: 100, enter: () => { A.sfx('ui'); setPage('sound'); } });
  const ENEMY_INFO = [
    ['sentry', 'Sentry', 'Stationary turret, slow shells.'], ['drifter', 'Drifter', 'Patrols the yard, fires on sight.'],
    ['twin', 'Twin', 'Chases; two fast parallel shells.'], ['sapper', 'Sapper', 'Fast; lays mines on its routes.'],
    ['lobber', 'Lobber', 'Keeps away, lobs mortars over walls.'], ['mirror', 'Mirror', 'Banks shots off walls (3 ricochets).'],
    ['bulwark', 'Bulwark', 'Frontal shield: hit its side or use a mine.'], ['charger', 'Charger', 'Very fast, short-range 3-shell fan.'],
    ['splitter', 'Splitter', 'Splits into two Mites when destroyed.'], ['warden', 'Warden', 'Boss: 3 hit points, mines, fast shells.']
  ];

  // rows keep the 6-item look; more items shrink the pitch so the card still ends above the hint lines
  function mainGeom() { const step = Math.min(60, Math.floor(360 / Math.max(1, Menu.items().length))); return { step, h: step - 6 }; }

  const HT = { x0: [62, 540], w: [450, 440], top: 120, bottom: 604 };
  let htCache = null;
  function howtoLayout() {
    if (htCache && htCache.v === HowTo.version) return htCache;
    const pages = [[]];
    let col = 0, y = HT.top;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, 0, 0); ctx.clip();
    for (const sec of HowTo.sections()) {
      const h = Math.ceil(sec.draw(ctx, HT.x0[col], y, HT.w[col]) || 0);
      if (y + h > HT.bottom && y > HT.top) {
        if (col === 0) { col = 1; y = HT.top; } else { pages.push([]); col = 0; y = HT.top; }
      }
      pages[pages.length - 1].push({ sec, col, y });
      y += h;
    }
    ctx.restore();
    return (htCache = { v: HowTo.version, pages });
  }

  function menuRects() {
    switch (menu.page) {
      case 'main': { const g = mainGeom(); return Menu.items().map((it, i) => ({ id: it.id, x: 300, y: 196 + i * g.step, w: 440, h: g.h })); }
      case 'sound': return [{ id: 'mute', x: 300, y: 236, w: 440, h: 56 }, { id: 'load', x: 300, y: 304, w: 440, h: 56 }, { id: 'clear', x: 300, y: 372, w: 440, h: 56 }, { id: 'back', x: 300, y: 482, w: 440, h: 46 }];
      case 'howto': {
        const r = [{ id: 'back', x: 60, y: 610, w: 120, h: 38 }];
        if (howtoLayout().pages.length > 1) r.push({ id: 'prev', x: 800, y: 610, w: 44, h: 38 }, { id: 'next', x: 946, y: 610, w: 44, h: 38 });
        return r;
      }
      default: {
        const r = [{ id: 'tog:campaign', x: 400, y: 112, w: 120, h: 38 }, { id: 'tog:director', x: 524, y: 112, w: 150, h: 38 }];
        if (PAGES > 1) for (let g = 0; g < PAGES; g++) r.push({ id: 'pg:' + g, x: 700 + g * 152, y: 112, w: 144, h: 38 });
        const rows = pageRows(menu.mp), pitch = Math.floor(920 / Math.max(...rows.map((q) => q.length)));
        rows.forEach((row, ri) => row.forEach((i, ci) => r.push({ id: 'm' + i, x: 58 + ci * pitch, y: 196 + ri * 100, w: pitch - 8, h: 62 })));
        r.push({ id: 'back', x: 58, y: 606, w: 120, h: 38 });
        return r;
      }
    }
  }

  function unlocked(mode, i) { return i < Math.max(1, bests[mode]); }

  // Mission Select shows four districts per page; each district is one row
  const PAGES = Math.ceil(RY.DISTRICTS.length / 4);
  const distRows = RY.DISTRICTS.map((_, d) => RY.LEVELS.filter((l) => l.district === d).map((l) => l.index));
  const pageRows = (pg) => distRows.slice(pg * 4, pg * 4 + 4);
  const pageOf = (i) => Math.floor(RY.LEVELS[i].district / 4);

  function setPage(page, sel) {
    menu.page = page; menu.t = 0; menu.hl = {}; menu.hp = 0; menu.px = I.mouse.x; menu.py = I.mouse.y;
    menu.sel = sel || (page === 'main' ? 'campaign' : page === 'sound' ? 'mute' : page === 'howto' ? 'back' : 'm' + Math.max(0, Math.min(TOTAL - 1, bests[menu.mode] - 1)));
    if (page === 'missions') { menu.mode = menu.mode || 'campaign'; if (!sel) menu.mp = pageOf(Math.max(0, Math.min(TOTAL - 1, bests[menu.mode] - 1))); }
  }

  function howtoPage(d) {
    const n = howtoLayout().pages.length, p = Math.max(0, Math.min(n - 1, menu.hp + d));
    if (p !== menu.hp) { menu.hp = p; A.sfx('tick'); }
  }

  function enterMenu() {
    paused = false; setState('menu'); I.clear();
    menu.page = 'main'; menu.sel = 'campaign'; menu.t = 0; menu.hl = {}; menu.px = I.mouse.x; menu.py = I.mouse.y;
    A.music('title'); A.setTread(0); A.setPower(false); A.setLumen(false); A.lumenLoop(0, 0);
  }

  function quitToMenu() {
    A.sfx('ui');
    go('fade', () => { sim = null; enterMenu(); });
  }

  function startRun(mode, i) {
    A.init(); A.sfx('ui');
    game = newGame(mode);
    beginMission(i, true, 'slide');
  }

  function menuBack() {
    A.sfx('ui');
    if (menu.page === 'main') { go('fade', () => { setState('title'); I.clear(); }); return; }
    const from = menu.page;
    setPage('main', from === 'missions' ? 'missions' : from);
  }

  function activate(id) {
    if (menu.page === 'main') { const it = Menu.get(id); if (it) it.enter(); return; }
    if (id === 'prev' || id === 'next') { howtoPage(id === 'next' ? 1 : -1); return; }
    if (id === 'back') { menuBack(); return; }
    if (id === 'mute') { A.toggleMute(); A.sfx('ui'); return; }
    if (id === 'load') { A.sfx('ui'); pickTrack(); return; }
    if (id === 'clear') { A.sfx('ui'); A.clearTrack(); return; }
    if (id.startsWith('tog:')) { const m = id.slice(4); if (menu.mode !== m) { menu.mode = m; A.sfx('ui'); } menu.sel = id; return; }
    if (id.startsWith('pg:')) { const g = +id.slice(3); if (menu.mp !== g) { menu.mp = g; A.sfx('ui'); } menu.sel = id; return; }
    if (id[0] === 'm') {
      const i = +id.slice(1);
      if (unlocked(menu.mode, i)) startRun(menu.mode, i); else A.sfx('deny');
    }
  }

  function navigate(rects, dx, dy) {
    const ids = rects.map((r) => r.id), cur = ids.indexOf(menu.sel);
    let next = menu.sel;
    if (menu.page === 'missions') {
      const rows = pageRows(menu.mp), top = ['tog:campaign', 'tog:director'].concat(PAGES > 1 ? Array.from({ length: PAGES }, (_, g) => 'pg:' + g) : []);
      if (top.includes(menu.sel)) {
        if (dx) { next = top[Math.max(0, Math.min(top.length - 1, top.indexOf(menu.sel) + dx))]; if (next.startsWith('tog:')) menu.mode = next.slice(4); }
        else if (dy > 0) next = 'm' + rows[0][0];
      } else if (menu.sel === 'back') {
        if (dy < 0) next = 'm' + rows[rows.length - 1][0]; else if (dx > 0) next = 'back';
      } else {
        const i = +menu.sel.slice(1);
        let rw = rows.findIndex((q) => q.includes(i)), c = rows[rw].indexOf(i);
        if (dx) next = 'm' + rows[rw][(c + dx + rows[rw].length) % rows[rw].length];
        else if (dy < 0) next = rw === 0 ? 'tog:' + menu.mode : 'm' + rows[rw - 1][Math.min(c, rows[rw - 1].length - 1)];
        else next = rw === rows.length - 1 ? 'back' : 'm' + rows[rw + 1][Math.min(c, rows[rw + 1].length - 1)];
      }
    } else if (menu.page === 'howto' && dx) { howtoPage(dx); return; }
    else if (dy) next = ids[(cur + dy + ids.length) % ids.length];
    if (next !== menu.sel) { menu.sel = next; A.sfx('tick'); }
  }

  function updateMenu() {
    menu.t++;
    const rects = menuRects(), m = I.mouse;
    const hit = rects.find((r) => m.x >= r.x && m.x < r.x + r.w && m.y >= r.y && m.y < r.y + r.h);
    if (m.x !== menu.px || m.y !== menu.py) {
      if (hit && hit.id !== menu.sel) { menu.sel = hit.id; A.sfx('tick'); }
      menu.px = m.x; menu.py = m.y;
    }
    if (I.take('up')) navigate(rects, 0, -1);
    if (I.take('down')) navigate(rects, 0, 1);
    if (I.take('left')) navigate(rects, -1, 0);
    if (I.take('right')) navigate(rects, 1, 0);
    const click = I.take('click'), enter = I.take('enter');
    if (I.take('back')) { menuBack(); return; }
    if (click) { if (hit) { menu.sel = hit.id; activate(hit.id); } }
    else if (enter) activate(menu.sel);
    for (const r of rects) menu.hl[r.id] = (menu.hl[r.id] || 0) + ((r.id === menu.sel ? 1 : 0) - (menu.hl[r.id] || 0)) * 0.28;
  }

  // ---------- drawing ----------
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

  function dim(a) { ctx.fillStyle = `rgba(10,14,26,${a})`; ctx.fillRect(0, 0, LW, LH); }

  function card(x, y, w, h) {
    ctx.fillStyle = 'rgba(8,12,24,0.45)'; R.rr(ctx, x + 8, y + 10, w, h, 14); ctx.fill();
    ctx.fillStyle = P.paperDark; R.rr(ctx, x, y + 5, w, h, 14); ctx.fill();
    ctx.fillStyle = P.paper; R.rr(ctx, x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.18)'; ctx.lineWidth = 2; ctx.setLineDash([8, 6]); R.rr(ctx, x + 10, y + 10, w - 20, h - 20, 9); ctx.stroke(); ctx.setLineDash([]);
  }

  function lifeIcons(cx, y, n) {
    const w = Math.min(n, 9) * 26;
    for (let i = 0; i < Math.min(n, 9); i++) {
      const x = cx - w / 2 + i * 26;
      ctx.fillStyle = P.coralDark; R.rr(ctx, x, y, 20, 22, 4); ctx.fill();
      ctx.fillStyle = P.coral; R.rr(ctx, x + 3, y + 2, 14, 18, 3); ctx.fill();
      ctx.fillStyle = '#fffaf0'; ctx.fillRect(x + 9, y + 2, 2, 18);
    }
  }

  function drawIntro() {
    R.drawWorld(ctx, sim); R.drawHud(ctx, hudInfo()); dim(0.55);
    const x = (1 - ease(stateT / 24)) * 900, w = 520, h = 270, cx = LW / 2 - w / 2 + x, cy = 190;
    card(cx, cy, w, h);
    const mid = cx + w / 2, lv = RY.LEVELS[game.mission];
    R.text(ctx, RY.DISTRICTS[lv.district].name.toUpperCase(), mid, cy + 52, { size: 15, align: 'center', color: 'rgba(20,27,43,0.55)' });
    R.text(ctx, `MISSION ${game.mission + 1}`, mid, cy + 112, { size: 58, align: 'center', color: P.ink, shadow: P.coral, sd: 3 });
    if (game.mode === 'director') R.text(ctx, "DIRECTOR'S CUT", mid, cy + 34, { size: 13, align: 'center', color: P.coralDark });
    R.text(ctx, lv.name, mid, cy + 146, { size: 20, align: 'center', color: 'rgba(20,27,43,0.7)', weight: 'normal' });
    R.text(ctx, `HOSTILES: ${hostiles(sim)}`, mid, cy + 192, { size: 24, align: 'center', color: P.coralDark });
    R.text(ctx, 'LIVES', mid - 80, cy + 235, { size: 15, align: 'center', color: 'rgba(20,27,43,0.55)' });
    lifeIcons(mid + 40, cy + 215, game.lives);
  }

  // up to TALLY_ROW types per line; returns the extra height used by additional lines
  const TALLY_ROW = 11, TALLY_LINE = 52;
  const tallyExtra = (kills) => Math.max(0, Math.ceil(Object.keys(kills).length / TALLY_ROW) - 1) * TALLY_LINE;
  function drawTally(kills, cx, y, maxW) {
    const all = Object.keys(kills);
    if (!all.length) { R.text(ctx, 'No hostiles recorded', cx, y + 10, { size: 16, align: 'center', color: 'rgba(20,27,43,0.5)', weight: 'normal' }); return 0; }
    const lines = Math.ceil(all.length / TALLY_ROW), per = Math.ceil(all.length / lines);
    for (let ln = 0; ln < lines; ln++) {
      const types = all.slice(ln * per, ln * per + per), yy = y + ln * TALLY_LINE;
      const gap = Math.min(78, (maxW || 500) / types.length), x0 = cx - ((types.length - 1) * gap) / 2, k = Math.min(1, gap / 56);
      types.forEach((tp, i) => {
        const def = RY.TANKS[tp], x = x0 + i * gap;
        R.drawTank(ctx, { x, y: yy + 6, r: Math.min(def.r, 14) * 0.95 * k, hull: 0, turret: -0.4, def, type: tp, recoil: 0, tread: 0, hp: def.hp, maxHp: def.hp, alive: true, level: 1 }, true);
        R.text(ctx, `x${kills[tp]}`, x, yy + 42, { size: Math.round(17 * Math.max(k, 0.8)), align: 'center', color: P.ink });
      });
    }
    return tallyExtra(kills);
  }

  function drawClear() {
    R.drawWorld(ctx, sim); R.drawHud(ctx, hudInfo()); dim(0.5);
    const x = (1 - ease(stateT / 22)) * 900, w = 560, h = 330, cx = LW / 2 - w / 2 + x, cy = 150, mid = cx + w / 2;
    card(cx, cy, w, h);
    R.text(ctx, 'MISSION CLEAR', mid, cy + 82, { size: 52, align: 'center', color: P.ink, shadow: P.gold, sd: 3 });
    R.text(ctx, `Mission ${clearInfo.mission + 1}: ${RY.LEVELS[clearInfo.mission].name}`, mid, cy + 114, { size: 17, align: 'center', color: 'rgba(20,27,43,0.65)', weight: 'normal' });
    R.text(ctx, 'HOSTILES DESTROYED', mid, cy + 160, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)' });
    drawTally(clearInfo.kills, mid, cy + 185);
    if (clearInfo.extra) {
      const pop = ease((stateT - 60) / 18), sc = 0.6 + pop * 0.5 + (stateT > 78 ? Math.sin((stateT - 78) * 0.2) * 0.04 : 0);
      ctx.save(); ctx.translate(mid + 200, cy + 60); ctx.scale(sc, sc); ctx.globalAlpha = Math.min(1, pop);
      R.text(ctx, '+1', 0, 0, { size: 54, align: 'center', color: P.coral, shadow: P.ink, sd: 3 });
      R.text(ctx, 'LIFE', 0, 22, { size: 16, align: 'center', color: P.ink });
      ctx.restore();
    }
    if (stateT > 40 && ((stateT / 30) | 0) % 2 === 0) R.text(ctx, 'Click or Enter to continue', mid, cy + h - 22, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)', weight: 'normal' });
  }

  function drawEndScreen(title, color, sub) {
    if (sim) { R.drawWorld(ctx, sim); }
    dim(0.72);
    R.text(ctx, title, LW / 2, 200, { size: 84, align: 'center', color: P.paper, shadow: color, sd: 5 });
    R.text(ctx, sub, LW / 2, 252, { size: 22, align: 'center', color: P.paper, weight: 'normal' });
    const w = 640, ex = tallyExtra(game.kills), h = 220 + ex, x = LW / 2 - w / 2, y = 290 - ex / 2;
    card(x, y, w, h);
    R.text(ctx, `MISSIONS CLEARED: ${game.cleared} / ${TOTAL}`, LW / 2, y + 52, { size: 24, align: 'center', color: P.ink });
    R.text(ctx, 'HOSTILES DESTROYED', LW / 2, y + 88, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)' });
    drawTally(game.kills, LW / 2, y + 112, w - 70);
    if (stateT > 40 && ((stateT / 30) | 0) % 2 === 0) R.text(ctx, 'Click or Enter to return to the menu', LW / 2, y + h - 22, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)', weight: 'normal' });
  }

  function menuRow(r, label, sub, right) {
    const h = menu.hl[r.id] || 0, sc = Math.min(1, r.h / 54), showSub = sub && r.h >= 42;
    const ls = Math.round(22 * Math.max(sc, 0.78)), ss = Math.round(13 * sc), ty = showSub ? r.y + Math.round(r.h * 0.46) : r.y + r.h / 2 + Math.round(ls * 0.36), sy = r.y + Math.round(r.h * 0.83);
    ctx.fillStyle = 'rgba(20,27,43,0.07)'; R.rr(ctx, r.x, r.y, r.w, r.h, 9); ctx.fill();
    ctx.save(); ctx.globalAlpha = h; ctx.fillStyle = P.coral; R.rr(ctx, r.x - 6 * h, r.y, r.w + 12 * h, r.h, 9); ctx.fill();
    ctx.fillStyle = P.coralDark; ctx.beginPath(); ctx.moveTo(r.x - 22, r.y + r.h / 2 - 9); ctx.lineTo(r.x - 8, r.y + r.h / 2); ctx.lineTo(r.x - 22, r.y + r.h / 2 + 9); ctx.closePath(); ctx.fill();
    ctx.restore();
    R.text(ctx, label, r.x + 22, ty, { size: ls, color: P.ink });
    if (showSub) R.text(ctx, sub, r.x + 22, sy, { size: ss, weight: 'normal', color: 'rgba(20,27,43,0.6)' });
    if (h > 0.02) {
      ctx.save(); ctx.globalAlpha = h;
      R.text(ctx, label, r.x + 22, ty, { size: ls, color: P.paper });
      if (showSub) R.text(ctx, sub, r.x + 22, sy, { size: ss, weight: 'normal', color: 'rgba(255,250,240,0.85)' });
      ctx.restore();
    }
    if (right) R.text(ctx, right, r.x + r.w - 20, ty, { size: Math.round(15 * Math.max(sc, 0.8)), align: 'right', color: h > 0.5 ? P.paper : P.coralDark });
  }

  function menuButton(r, label) {
    const h = menu.hl[r.id] || 0;
    ctx.fillStyle = P.paperDark; R.rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
    ctx.fillStyle = h > 0.5 ? P.coral : P.paper; R.rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
    ctx.strokeStyle = 'rgba(20,27,43,0.25)'; ctx.lineWidth = 1.5; R.rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
    R.text(ctx, label, r.x + r.w / 2, r.y + r.h / 2 + 7, { size: 18, align: 'center', color: h > 0.5 ? P.paper : P.ink });
  }

  function fitText(s, maxW, size) {
    ctx.font = `bold ${size}px "Trebuchet MS", Verdana, sans-serif`;
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 3 && ctx.measureText(s + '...').width > maxW) s = s.slice(0, -1);
    return s + '...';
  }

  function drawMenuMain(rects) {
    card(250, 150, 540, 418);
    R.text(ctx, 'MENU', LW / 2, 184, { size: 16, align: 'center', color: 'rgba(20,27,43,0.5)' });
    const items = Menu.items();
    rects.forEach((r, i) => menuRow(r, items[i].label, items[i].sub, items[i].badge ? items[i].badge() : ''));
  }

  function drawMenuSound(rects) {
    card(250, 150, 540, 420);
    R.text(ctx, 'SOUND', LW / 2, 196, { size: 16, align: 'center', color: 'rgba(20,27,43,0.5)' });
    const m = A.isMuted();
    menuRow(rects[0], m ? 'Sound: OFF' : 'Sound: ON', 'Mute all sound (M)', '');
    const sw = rects[0], on = !m;
    ctx.fillStyle = on ? '#6fb7a8' : 'rgba(20,27,43,0.35)'; R.rr(ctx, sw.x + sw.w - 74, sw.y + 15, 52, 26, 13); ctx.fill();
    ctx.fillStyle = P.white; ctx.beginPath(); ctx.arc(sw.x + sw.w - (on ? 35 : 61), sw.y + 28, 10, 0, TAU); ctx.fill();
    menuRow(rects[1], 'Load music file', 'Your own track for missions (L, or drop a file)', '');
    menuRow(rects[2], 'Use built-in music', 'Clear the custom track (K)', '');
    menuButton(rects[3], 'Back');
    const lab = trackLabel();
    R.text(ctx, lab ? 'Playing in missions: ' + lab.slice(2) : 'Music: built-in', LW / 2, 452, { size: 15, align: 'center', color: lab ? P.coralDark : 'rgba(20,27,43,0.55)', weight: 'normal' });
  }

  function drawMenuMissions(rects) {
    card(30, 96, 980, 560);
    for (const id of ['tog:campaign', 'tog:director']) {
      const r = rects.find((q) => q.id === id), on = menu.mode === id.slice(4), h = menu.hl[id] || 0;
      ctx.fillStyle = on ? P.coral : 'rgba(20,27,43,0.1)'; R.rr(ctx, r.x, r.y, r.w, r.h, 10); ctx.fill();
      if (h > 0.4) { ctx.strokeStyle = P.ink; ctx.lineWidth = 2.5; R.rr(ctx, r.x, r.y, r.w, r.h, 10); ctx.stroke(); }
      R.text(ctx, id === 'tog:campaign' ? 'Campaign' : "Director's Cut", r.x + r.w / 2, r.y + 26, { size: 17, align: 'center', color: on ? P.paper : P.ink });
    }
    R.text(ctx, 'MODE', 380, 138, { size: 13, align: 'right', color: 'rgba(20,27,43,0.5)' });
    R.text(ctx, `Reached ${bests[menu.mode]} / ${TOTAL}`, 62, 138, { size: 13, align: 'left', color: 'rgba(20,27,43,0.55)' });
    for (let g = 0; g < PAGES && PAGES > 1; g++) {
      const r = rects.find((q) => q.id === 'pg:' + g), on = menu.mp === g, h = menu.hl[r.id] || 0;
      ctx.fillStyle = on ? P.ink : 'rgba(20,27,43,0.1)'; R.rr(ctx, r.x, r.y, r.w, r.h, 10); ctx.fill();
      if (h > 0.4) { ctx.strokeStyle = P.coral; ctx.lineWidth = 2.5; R.rr(ctx, r.x, r.y, r.w, r.h, 10); ctx.stroke(); }
      R.text(ctx, `Districts ${g * 4 + 1}-${Math.min(RY.DISTRICTS.length, g * 4 + 4)}`, r.x + r.w / 2, r.y + 25, { size: 15, align: 'center', color: on ? P.paper : P.ink });
    }
    pageRows(menu.mp).forEach((row, ri) => R.text(ctx, `${RY.DISTRICTS[menu.mp * 4 + ri].name.toUpperCase()}  ·  ${row[0] + 1}-${row[row.length - 1] + 1}`, 62, 190 + ri * 100, { size: 13, color: 'rgba(20,27,43,0.55)' }));
    for (const r of rects) {
      if (r.id[0] !== 'm') continue;
      const i = +r.id.slice(1), open = unlocked(menu.mode, i), h = menu.hl[r.id] || 0, cleared = i + 1 < bests[menu.mode];
      ctx.fillStyle = P.paperDark; R.rr(ctx, r.x, r.y + 3, r.w, r.h, 8); ctx.fill();
      ctx.fillStyle = open ? mixHL(h) : 'rgba(150,140,115,0.65)'; R.rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.fill();
      ctx.strokeStyle = h > 0.4 ? P.ink : 'rgba(20,27,43,0.22)'; ctx.lineWidth = h > 0.4 ? 3 : 1.5; R.rr(ctx, r.x, r.y, r.w, r.h, 8); ctx.stroke();
      const lv = RY.LEVELS[i], dark = open && h > 0.55;
      R.text(ctx, String(i + 1), r.x + 12, r.y + 34, { size: 30, color: open ? (dark ? P.paper : P.ink) : 'rgba(20,27,43,0.3)' });
      if (open) R.text(ctx, fitText(lv.name, r.w - 20, 12), r.x + 12, r.y + 54, { size: 12, color: dark ? P.paper : 'rgba(20,27,43,0.75)' });
      if (open && lv.rows.join('').includes('W')) R.text(ctx, 'BOSS', r.x + r.w - 10, r.y + 22, { size: 11, align: 'right', color: dark ? P.gold : P.coralDark });
      else if (open && cleared) R.text(ctx, 'cleared', r.x + r.w - 10, r.y + 22, { size: 11, align: 'right', weight: 'normal', color: dark ? 'rgba(255,250,240,0.8)' : 'rgba(20,27,43,0.5)' });
      if (!open) {
        const lx = r.x + r.w - 22, ly = r.y + 24;
        ctx.strokeStyle = 'rgba(20,27,43,0.4)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(lx, ly - 4, 6, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = 'rgba(20,27,43,0.4)'; R.rr(ctx, lx - 9, ly - 4, 18, 14, 3); ctx.fill();
      }
    }
    menuButton(rects.find((q) => q.id === 'back'), 'Back');
    R.text(ctx, 'Arrows move  ·  Enter start  ·  Esc back', 990, 632, { size: 13, align: 'right', color: 'rgba(20,27,43,0.5)', weight: 'normal' });
  }
  function mixHL(h) { return `rgb(${Math.round(243 + (242 - 243) * h)},${Math.round(232 + (107 - 232) * h)},${Math.round(201 + (58 - 201) * h)})`; }

  function drawMenuHowTo(rects) {
    card(30, 96, 980, 560);
    const lay = howtoLayout(), pg = Math.min(menu.hp, lay.pages.length - 1);
    for (const e of lay.pages[pg]) e.sec.draw(ctx, HT.x0[e.col], e.y, HT.w[e.col]);
    menuButton(rects[0], 'Back');
    if (lay.pages.length > 1) {
      menuButton(rects.find((q) => q.id === 'prev'), '<'); menuButton(rects.find((q) => q.id === 'next'), '>');
      R.text(ctx, `page ${pg + 1}/${lay.pages.length}`, 895, 635, { size: 14, align: 'center', color: 'rgba(20,27,43,0.55)' });
    }
  }

  const lineOf = (x, y) => (l, i) => HowTo.line(ctx, l[0], l[1], x, y + 36 + i * 19);
  HowTo.register({ id: 'controls', title: 'Campaign', order: 10, draw(c, x, y) {
    HowTo.heading(c, 'CAMPAIGN', x, y);
    [['WASD / Arrows', 'drive'], ['Mouse', 'aim'], ['Click', 'fire (1 ricochet)'], ['Space / R-click', 'drop a mine'], ['P / Esc', 'pause (Q quits to menu)']].forEach(lineOf(x, y));
    return 124;
  } });
  HowTo.register({ id: 'colossus', title: "Director's Cut: Colossus", order: 20, draw(c, x, y, w) {
    HowTo.heading(c, "DIRECTOR'S CUT  -  F: the Colossus", x, y);
    [['Click', 'Super Missile, instant'], ['Space', 'Jump, shockwave on landing'], ['Right-click', 'Teleport to the cursor'], ['Shift / E', 'Grapple: reel to a wall or tank']].forEach(lineOf(x, y));
    c.save(); c.translate(x + w - 56, y + 64); c.scale(0.62, 0.62);
    R.drawColossus(c, { x: 0, y: 0, hull: -0.35, turret: -0.5, tread: 0, vx: 0, vy: 0, recoil: 0, z: 0, xf: 1, iframes: 0, armor: 3 }, { xf: 1 });
    c.restore();
    return 110;
  } });
  HowTo.register({ id: 'lumen', title: "Director's Cut: Lumen", order: 30, draw(c, x, y, w) {
    HowTo.heading(c, "DIRECTOR'S CUT  -  G: the Lumen", x, y);
    [['Hold click', 'Lumen Lance: charge, then sweep a beam'], ['Space', 'Comet Dash, burning trail'], ['Right-click', 'Time Fold: enemies at 20% speed'], ['Shift / E', 'Starfall: 8 homing darts']].forEach(lineOf(x, y));
    ['Energy: aura deflects a shell for 12, a blast costs 40, the beam drains 22/s.', 'Empty energy collapses the form (6 s lockout). +10 per kill, 14/s regen.', 'Colossus: 3 armour pips that regrow. Mines arm after 1 s, kill anything in 2 cells, you too.']
      .forEach((t, i) => HowTo.note(c, t, x, y + 116 + i * 17));
    if (RY.RenderLumen) {
      const o = { T: R.fx.time, ang: -0.3, bank: 0, spd: 0, body: 1, wing: 1, rib: 1, core: 1, alpha: 1, charge: 0, fire: 0 };
      c.save(); c.translate(x + w - 22, y + 62); c.scale(0.5, 0.5); RY.RenderLumen.drawRibbons(c, o); RY.RenderLumen.drawBird(c, 0, 0, o); c.restore();
    }
    return 160;
  } });
  if (RY.Wyrm && RY.Wyrm.howto) HowTo.register({ id: 'wyrm', title: "Director's Cut: Wyrm", order: 35, draw(c, x, y) {
    const h = RY.Wyrm.howto, keyed = h.lines.filter((l) => l[0]), notes = h.lines.filter((l) => !l[0]), ny = y + 36 + keyed.length * 19 + 6;
    HowTo.heading(c, h.title, x, y);
    keyed.forEach(lineOf(x, y));
    notes.forEach((l, i) => HowTo.note(c, l[1], x, ny + i * 17));
    return ny - y + notes.length * 17 + 8;
  } });
  HowTo.register({ id: 'coop', title: 'Co-op Online', order: 40, draw(c, x, y) {
    HowTo.heading(c, 'CO-OP ONLINE', x, y);
    ['Host gets a 6-letter room code; partner picks Join and types it.', 'Same controls, shared lives; a mission fails only when both tanks', 'are down. Friendly fire is on. Both players open the game page.']
      .forEach((t, i) => R.text(c, t, x, y + 36 + i * 18, { size: 13, weight: 'normal', color: P.ink }));
    return 86;
  } });
  HowTo.register({ id: 'hostiles', title: 'Hostiles', order: 90, draw(c, x, y) {
    HowTo.heading(c, 'HOSTILES', x, y);
    ENEMY_INFO.forEach(([tp, nm, ds], i) => {
      const ry = y + 26 + i * 44, def = RY.TANKS[tp];
      R.drawTank(c, { x: x + 28, y: ry + 14, r: Math.min(def.r, 14) * 0.95, hull: 0, turret: -0.35, def, type: tp, recoil: 0, tread: 0, hp: def.hp, maxHp: def.hp, alive: true }, true);
      R.text(c, nm, x + 64, ry + 12, { size: 16, color: P.ink });
      R.text(c, ds, x + 64, ry + 31, { size: 13, weight: 'normal', color: 'rgba(20,27,43,0.62)' });
    });
    return 26 + ENEMY_INFO.length * 44;
  } });

  function drawMenu() {
    R.drawWorld(ctx, demo);
    dim(0.62);
    R.text(ctx, 'FABLE TANKS', LW / 2, 70, { size: 46, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.fillStyle = P.coral; R.rr(ctx, LW / 2 - 150, 80, 300, 7, 3); ctx.fill();
    const e = ease(menu.t / 16), rects = menuRects();
    ctx.save(); ctx.globalAlpha = e; ctx.translate((1 - e) * 40, 0);
    if (menu.page === 'main') drawMenuMain(rects); else if (menu.page === 'sound') drawMenuSound(rects);
    else if (menu.page === 'howto') drawMenuHowTo(rects); else drawMenuMissions(rects);
    ctx.restore();
    if (menu.page === 'main') R.text(ctx, 'Up / Down + Enter, or mouse  ·  Esc back  ·  M mute', LW / 2, 590, { size: 14, align: 'center', color: 'rgba(243,232,201,0.65)', weight: 'normal' });
    if (menu.page === 'main' || menu.page === 'sound') drawTrackInfo(menu.page === 'main' ? 622 : 620);
  }

  function drawTitle() {
    R.drawWorld(ctx, demo);
    ctx.fillStyle = 'rgba(10,14,26,0.55)'; ctx.fillRect(0, 0, LW, LH);
    const bob = Math.sin(stateT * 0.03) * 4;
    ctx.save(); ctx.translate(LW / 2, 200 + bob);
    ctx.fillStyle = P.coral; R.rr(ctx, -330, 52, 660, 12, 6); ctx.fill();
    R.text(ctx, 'FABLE', 0, -10, { size: 110, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 6 });
    R.text(ctx, 'TANKS', 0, 56, { size: 62, align: 'center', color: P.coral, shadow: 'rgba(8,12,24,0.7)', sd: 4 });
    ctx.restore();
    R.text(ctx, 'a paper-craft tank arena', LW / 2, 305, { size: 20, align: 'center', color: 'rgba(243,232,201,0.8)', weight: 'normal' });
    if (((stateT / 35) | 0) % 2 === 0) R.text(ctx, 'Click to start', LW / 2, 410, { size: 36, align: 'center', color: P.paper, shadow: 'rgba(8,12,24,0.7)', sd: 3 });
    R.text(ctx, bests.campaign || bests.director ? `Best mission reached: Campaign ${bests.campaign} / ${TOTAL}  ·  Director's Cut ${bests.director} / ${TOTAL}` : 'No missions played yet', LW / 2, 460, { size: 18, align: 'center', color: P.gold });
    R.text(ctx, 'Click to open the menu', LW / 2, 600, { size: 15, align: 'center', color: 'rgba(243,232,201,0.7)', weight: 'normal' });
    drawTrackInfo(626);
  }

  function drawTrackInfo(y) {
    const lab = trackLabel();
    R.text(ctx, 'L load your own music \u00B7 K built-in music', LW / 2, y, { size: 14, align: 'center', color: 'rgba(243,232,201,0.6)', weight: 'normal' });
    if (lab) R.text(ctx, lab, LW / 2, y + 22, { size: 15, align: 'center', color: P.gold, weight: 'normal' });
  }

  function hudInfo() {
    return { mission: game.mission + 1, lives: game.lives, hostiles: sim ? hostiles(sim) : 0, muted: A.isMuted(), district: RY.DISTRICTS[RY.LEVELS[game.mission].district].name, p: game.mode === 'director' && sim ? sim.player : null };
  }

  function drawPlay() {
    R.drawWorld(ctx, sim);
    R.drawHud(ctx, hudInfo());
    if (!paused) R.drawCrosshair(ctx, sim.player, I.mouse.x, I.mouse.y);
    else {
      dim(0.6);
      R.text(ctx, 'PAUSED', LW / 2, LH / 2, { size: 80, align: 'center', color: P.paper, shadow: P.coral, sd: 5 });
      R.text(ctx, 'P or Esc to resume', LW / 2, LH / 2 + 44, { size: 20, align: 'center', color: P.paper, weight: 'normal' });
      R.text(ctx, 'Q  Quit to menu', LW / 2, LH / 2 + 78, { size: 20, align: 'center', color: P.gold });
      drawTrackInfo(LH / 2 + 126);
    }
  }

  function drawTrans() {
    if (!trans) return;
    const p = trans.t / trans.dur;
    if (trans.kind === 'fade') {
      ctx.fillStyle = `rgba(16,22,31,${trans.phase === 0 ? p : 1 - p})`; ctx.fillRect(0, 0, LW, LH);
    } else {
      const e = ease(p), edge = trans.phase === 0 ? e * LW : LW, start = trans.phase === 0 ? 0 : e * LW;
      ctx.fillStyle = P.paper; ctx.fillRect(start, 0, edge - start, LH);
      ctx.fillStyle = P.coral; ctx.fillRect(trans.phase === 0 ? edge - 14 : start, 0, 14, LH);
    }
  }

  function render() {
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.fillStyle = '#0f1522'; ctx.fillRect(0, 0, LW, LH);
    switch (state) {
      case 'title': drawTitle(); break;
      case 'menu': drawMenu(); break;
      case 'intro': drawIntro(); break;
      case 'play': drawPlay(); break;
      case 'coop': RY.Coop.draw(ctx); break;
      case 'survival': RY.SurvivalUI.draw(ctx); break;
      case 'exped': RY.Expedition.UI.draw(ctx); break;
      case 'clear': drawClear(); break;
      case 'gameover': drawEndScreen('GAME OVER', P.coralDark, 'The yard claims another tank.'); break;
      case 'victory': drawEndScreen('VICTORY', P.gold, `All ${TOTAL} missions cleared.`); break;
      default: break;
    }
    drawTrans();
    if (notice) R.text(ctx, notice.text, LW / 2, LH - 24, { size: 18, align: 'center', color: P.coral, shadow: 'rgba(8,12,24,0.8)', sd: 2 });
    canvas.style.cursor = (state === 'play' && !paused) || (state === 'coop' && RY.Coop.hideCursor()) || (state === 'survival' && RY.SurvivalUI.hideCursor()) || (state === 'exped' && RY.Expedition.UI.hideCursor()) ? 'none' : 'default';
  }

  function frame(ts) {
    window.requestAnimationFrame(frame);
    if (!last) last = ts;
    acc += Math.min(100, ts - last); last = ts;
    let n = 0;
    while (acc >= STEP_MS && n < 5) { update(); acc -= STEP_MS; n++; }
    if (n === 5) acc = 0;
    render();
  }

  function start() {
    fit();
    window.addEventListener('resize', fit);
    I.attach(canvas);
    I.onKey = (code) => {
      if (state === 'coop') { RY.Coop.onKey(code); return; }
      if (state !== 'title' && !(state === 'menu' && menu.page === 'sound') && !(state === 'play' && paused)) return;
      if (code === 'KeyL') pickTrack();
      else if (code === 'KeyK') A.clearTrack();
    };
    A.onTrackFail = () => { notice = { text: 'Could not play that file', t: 240 }; };
    window.addEventListener('dragover', (e) => { if (e.preventDefault) e.preventDefault(); });
    window.addEventListener('drop', (e) => {
      if (e.preventDefault) e.preventDefault();
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadTrackFile(f);
    });
    A.restoreTrack();
    makeDemo();
    window.requestAnimationFrame(frame);
  }

  const coopApi = {
    go, setState, enterMenu, card, dim, ease, lifeIcons, drawTally, tallyExtra, playAudio, updateDemo,
    notify(text) { notice = { text, t: 300 }; }, get demo() { return demo; }, get bests() { return bests; }
  };
  RY.Main = { start, coopApi, rects: menuRects, get menu() { return menu; }, get bests() { return bests; }, get state() { return state; }, get game() { return game; }, get paused() { return paused; }, get sim() { return sim; } };
  start();
})();
