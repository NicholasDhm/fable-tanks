(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TAU = Math.PI * 2;
  const S = RY.Sim, X = S.x, E2 = () => RY.Enemies2, E3 = () => RY.Enemies3, EXP = () => RY.Expedition;
  const HOLD = { hold: true };

  // the Mimic (key T): ticks at 60/s, distances in px
  const MM = RY.MM = {
    XF_DUR: 48, XF_SLOW: 20, XF_RING: 34, XF_BACK: 2, XF_FROM: 24, SWAP: 36, HUB: 16,
    PIPS: 3, PIP_REGEN: 300, HIT_IFRAMES: 40, LOCK: 360, IFRAMES: 90, START: 'twin',
    WHEEL: { x: 520, y: 290, r: 214, dead: 60, move: 10, slow: 0.12 },
    ALLIES: 4,
    MITES: { cd: 480 },
    ECHO: { life: 720 },
    PHANTOM: { reveal: 42, near: 80 },
    RATTLER: { spin: 24, gap: 4 },
    NEEDLE: { charge: 40, pierce: 1 },
    SKATER: { charges: 3, recharge: 90, iframes: 10 },
    MIRAGE: { n: 2, life: 600, cd: 720, lure: 0.55 },
    TOSSER: { range: 420 },
    BINDER: { reach: 95, drop: 125, channel: 60, wreck: 900, cd: 120 },
    MASON: { reach: 260, cap: 3, cd: 40, life: 480 },
    MOLE: { speed: 1.5, max: 240, min: 12, cd: 120 },
    TWINE: { len: 280, life: 600, cd: 90, rehit: 40, pad: 2 }
  };

  // every shape on the wheel, clockwise from the top: weapon and ability names for the HUD, a line for the wheel,
  // and what the player's copy changes on the hostile's def (hostiles reload far too slowly to be fun to drive)
  const SHAPES = [
    ['twin', 'TWIN SHOT', 'MINE', 'Two fast parallel shells.', { speed: 2.3, cooldown: 16, maxShells: 8 }],
    ['sapper', 'SHELL', 'MINES x4', 'Fast hull, four mines at once.', { speed: 2.9, cooldown: 18, maxShells: 4, maxMines: 4 }],
    ['lobber', 'MORTAR', 'MINE', 'Mortar on the cursor, over walls.', { speed: 2, cooldown: 75 }],
    ['mirror', 'BANK SHOT', 'MINE', 'Three ricochets; the path is drawn.', { speed: 2.1, cooldown: 18, maxShells: 4 }],
    ['bulwark', 'SHELL', 'MINE', 'The front shield deflects direct shells.', { speed: 1.9, cooldown: 18, maxShells: 4 }],
    ['charger', 'SHELL FAN', 'MINE', 'The fastest hull, three-shell fan.', { speed: 3.1, cooldown: 24, maxShells: 9 }],
    ['splitter', 'SHELL', 'MITES', 'Splits off two Mites that fight for you.', { speed: 2.1, cooldown: 16, maxShells: 4 }],
    ['warden', 'HEAVY SHELL', 'MINE', 'Very fast shells, two ricochets.', { speed: 1.9, cooldown: 20, maxShells: 5 }],
    ['echo', 'ECHO SHELL', 'MINE', 'Shells that ricochet for 12 s and spare you.', { speed: 2, cooldown: 24, maxShells: 3 }],
    ['phantom', 'SHELL', 'MINE', 'Unseen until you fire or get close.', { speed: 2.2, cooldown: 30, maxShells: 3 }],
    ['rocketeer', 'ROCKET', 'MINE', 'A rocket that bursts on anything.', { speed: 1.9, cooldown: 60, maxShells: 2 }],
    ['rattler', 'MINIGUN', 'MINE', 'Hold to spin up and spray bullets.', { speed: 2.1, cooldown: 10 }],
    ['janus', 'TWO-WAY', 'MINE', 'Every shot also leaves out the back.', { speed: 2.1, cooldown: 20, maxShells: 6 }],
    ['hound', 'MISSILE', 'MINE', 'Homing missiles.', { speed: 2, cooldown: 50, maxShells: 2 }],
    ['skater', 'SHELL', 'DASH', 'Three dashes that slip past shells.', { speed: 2.3, cooldown: 16, maxShells: 4 }],
    ['mirage', 'SHELL', 'DECOYS', 'Two decoys draw the enemy fire.', { speed: 2.1, cooldown: 18, maxShells: 4 }],
    ['tosser', 'MINE LOB', 'MINE', 'Lobs mines onto the cursor.', { speed: 2, cooldown: 40, maxMines: 4 }],
    ['quartermaster', 'SHELL', 'MINES x6', 'Six mines at once.', { speed: 1.9, cooldown: 18, maxShells: 4, maxMines: 6 }],
    ['needle', 'SNIPE', 'MINE', 'Hold to charge; pierces one tank.', { speed: 2, cooldown: 40, maxShells: 2, ric: 1 }],
    ['binder', 'SHELL', 'REVIVE', 'Glues a wreck back together as an ally.', { speed: 2.2, cooldown: 18, maxShells: 3, shellSpeed: 4.4, ric: 1, fireKind: 'player' }],
    ['mason', 'SHELL', 'BLOCK', 'Puts a paper block on the cursor.', { speed: 2, cooldown: 18, maxShells: 4 }],
    ['mole', 'SHELL', 'BURROW', 'Digs under shells, mines and tanks.', { speed: 2.2, cooldown: 18, maxShells: 4 }],
    ['twine', 'SHELL', 'WIRE', 'Drops a bobbin; the wire cuts tanks.', { speed: 2.2, cooldown: 18, maxShells: 4 }]
  ].map(([type, weapon, ability, line, over]) => ({ type, weapon, ability, line, def: Object.assign({}, RY.TANKS[type], { turn: 0, aimErr: 0, hp: 1, boss: false, splits: false, maxMines: 2 }, over) }));
  const byType = {};
  for (const s of SHAPES) byType[s.type] = s;

  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const ready = (p) => p.form === 'mimic' && p.mmT >= MM.XF_DUR;
  const owns = (p) => !!p && (p.form === 'mimic' || p.mmT > 0);
  const is = (p, type) => ready(p) && p.mmType === type;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const foes = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.under);
  const allies = (sim) => sim.tanks.filter((t) => t.alive && t.mmAlly);
  const hidden = (p) => p.under || (is(p, 'phantom') && p.mmReveal <= 0);

  function init(sim, p) {
    sim.mim = null; sim.slowK = 0;
    Object.assign(p, { def: p.slot === 1 ? RY.TANKS.player2 : RY.TANKS.player, mmT: 0, mmType: MM.START, mmPips: 0, mmPipT: 0, mmLock: 0, mmSwap: 0, mmFrom: null, mmWheel: null, mmCds: {}, mmCharges: MM.SKATER.charges, mmChargeT: 0, mmReveal: 0, mmVis: 1, under: false });
    rest(p);
  }
  // drops whatever the current shape was in the middle of
  function rest(p) { p.mmSpin = 0; p.mmDash = null; p.mmDig = 0; p.mmPost = null; p.nd = null; p.bd = null; p.mmSplit = false; }
  // created on the first transformation, so sims that never use the Mimic run exactly as before
  function world(sim) {
    if (sim.mim) return;
    sim.mim = { wrecks: [], ghost: null };
    for (const t of sim.tanks) if (!t.alive) t.mmDead = true;  // only fresh wrecks can be glued
  }
  function room(sim) {
    const p = sim.player;
    if (sim.mim) sim.mim = { wrecks: [], ghost: null };
    if (p && p.mmCds) { p.under = false; p.mmWheel = null; sim.slowK = 0; rest(p); }
  }

  // ---------- transformations ----------
  function enter(sim, p, from) {
    world(sim); rest(p);
    if (S.tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) X.settle(sim, p);
    p.def = byType[p.mmType].def; p.mmPips = MM.PIPS; p.mmPipT = 0; p.cool = Math.max(p.cool, 10);
    p.mmT = from === 'tank' ? 1 : MM.XF_FROM;
    ev(sim, 'mimicXf', { dir: 1, x: p.x, y: p.y, from, shape: p.mmType });
  }
  function leave(sim, p) {
    rest(p); p.under = false; p.mmWheel = null; sim.slowK = 0; p.def = RY.TANKS.player; p.mmSwap = 0;
  }
  function exit(sim, p, to) {
    leave(sim, p);
    p.mmT = to === 'tank' ? MM.XF_DUR - 1 : 0;
    if (to === 'tank') ev(sim, 'mimicXf', { dir: -1, x: p.x, y: p.y, shape: p.mmType });
  }
  function collapse(sim, p) {
    leave(sim, p);
    p.form = 'tank'; p.mmT = 0; p.morph = null; p.mmLock = MM.LOCK; p.iframes = MM.IFRAMES; p.vx = p.vy = 0;
    ev(sim, 'mimicCollapse', { x: p.x, y: p.y, shape: p.mmType });
  }
  function swap(sim, p, type) {
    if (!byType[type] || type === p.mmType) return false;
    const from = p.mmType;
    rest(p);
    p.mmFrom = from; p.mmType = type; p.def = byType[type].def; p.mmSwap = MM.SWAP; p.mmReveal = MM.PHANTOM.reveal; p.cool = Math.max(p.cool, 10);
    ev(sim, 'mimicSwap', { x: p.x, y: p.y, from, shape: type });
    return true;
  }

  // an incoming hit on the formed Mimic. True = consumed.
  function hit(sim, p) {
    if (!ready(p)) return false;
    p.mmPips--; p.mmPipT = 0; p.iframes = MM.HIT_IFRAMES;
    if (p.mmPips <= 0) { collapse(sim, p); return true; }
    ev(sim, 'mimicPip', { x: p.x, y: p.y, pips: p.mmPips });
    if (p.mmType === 'splitter') p.mmSplit = true;  // next tick: the blast that hit is still going through the tanks
    return true;
  }

  // ---------- the wheel ----------
  function pick(ax, ay) {
    const W = MM.WHEEL, dx = ax - W.x, dy = ay - W.y;
    if (Math.hypot(dx, dy) < W.dead) return null;
    const n = SHAPES.length, i = Math.round((Math.atan2(dy, dx) + Math.PI / 2) / (TAU / n));
    return SHAPES[((i % n) + n) % n].type;
  }
  // where a shape sits on the wheel, in world px
  function spot(i, r) {
    const a = -Math.PI / 2 + (i / SHAPES.length) * TAU, d = r || MM.WHEEL.r;
    return { x: MM.WHEEL.x + Math.cos(a) * d, y: MM.WHEEL.y + Math.sin(a) * d };
  }
  // runs on every real tick, so the wheel answers at full speed while the world crawls; letting go picks
  function wheel(sim, p, inp) {
    const w = p.mmWheel, can = ready(p) && p.alive && !p.under && sim.status === 'play' && !(sim.exp && sim.exp.slide), aim = inp.ax != null;
    if (!w) {
      if (!inp.wheel || !can) return;
      p.mmWheel = { x: aim ? inp.ax : null, y: aim ? inp.ay : null, moved: false, sel: null, t: 0 };
      p.mmSpin = 0; p.nd = null;
      ev(sim, 'mimicWheel', { open: true });
      return;
    }
    w.t++;
    if (!can) { p.mmWheel = null; return; }
    if (!inp.wheel) {
      p.mmWheel = null;
      if (!w.sel || !swap(sim, p, w.sel)) ev(sim, 'mimicWheel', { open: false });
      return;
    }
    if (!aim) return;
    // the cursor already points somewhere when the wheel opens: only a deliberate move selects
    if (w.x == null) { w.x = inp.ax; w.y = inp.ay; }
    if (!w.moved && Math.hypot(inp.ax - w.x, inp.ay - w.y) > MM.WHEEL.move) w.moved = true;
    if (!w.moved) return;
    const sel = pick(inp.ax, inp.ay);
    if (sel !== w.sel) { w.sel = sel; if (sel) ev(sim, 'mimicTick', {}); }
  }

  // ---------- who aims at whom (AI.target asks here first once the Mimic has been used) ----------
  function nearest(list, t) {
    let best = null, bd = 1e12;
    for (const o of list) { const d = dist(o, t); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  // allies and the player's homing shells seek hostiles; hostiles take the nearest of the player, allies and decoys
  function target(sim, t) {
    const p = sim.player;
    if (!sim.mim) return null;
    if (t.team === 'p') return nearest(foes(sim), t) || { x: t.x, y: t.y, vx: 0, vy: 0, r: 13, hull: 0, id: 0, alive: false };
    let best = p, bd = p.alive ? dist(p, t) : 1e12;
    if (p.alive && sim.mim.ghost && hidden(p) && bd > MM.PHANTOM.near) { best = sim.mim.ghost; bd = dist(best, t); }
    for (const a of sim.tanks) {
      if (!a.mmAlly || !a.alive) continue;
      const d = dist(a, t) * (a.ill ? MM.MIRAGE.lure : 1);
      if (d < bd) { bd = d; best = a; }
    }
    return best;
  }

  // what makes a special shell special, for those that leave through the ordinary firing code
  function dress(s) {
    const E = RY.E2, N = RY.E3.NEEDLE;
    const x = { bullet: { bullet: true, rad: E.RATTLER.rad, life: E.RATTLER.life }, needle: { rad: N.rad }, rocket: { rad: E.ROCKET.rad, boom: E.ROCKET.boom },
      missile: { homing: true, turn: E.HOUND.turn[0], boom: E.HOUND.boom, rad: E.HOUND.rad, life: E.HOUND.life }, echo: { echo: true, ric: Infinity } }[s.kind];
    if (x) { Object.assign(s, x); s.k2 = true; }
  }
  // every shell the player's side fires once the Mimic has been used
  function tagShell(sim, s) {
    const p = sim.player;
    if (!s.k2) dress(s);
    if (s.owner !== p.id) { s.noSelf = s.safe = true; return; }
    if (p.form !== 'mimic') return;
    s.safe = true;
    if (s.kind === 'echo') { s.noSelf = true; s.life = MM.ECHO.life; }
    else if (s.kind === 'needle') { s.noSelf = true; s.pierce = MM.NEEDLE.pierce; }
  }

  // the player, when the blast is an ally's doing
  const spared = (sim, owner) => (sim.mim && sim.tanks.some((t) => t.mmAlly && t.id === owner) ? sim.player : undefined);

  // ---------- allies: Mites, revived tanks, decoys ----------
  // revived tanks run the ordinary AI: the types that hostiles steer by special rules chase and shoot instead
  const REVIVED = {
    splitter: { splits: false }, rattler: { cooldown: 10, maxShells: 12, aimErr: 0.08 }, tosser: { maxMines: 3 },
    needle: { move: 'chase', keep: 300, cooldown: 150 }, mole: { move: 'chase', keep: 200, cooldown: 110 }
  };
  // an allied Tosser lobs mines where the ordinary AI would call a mortar
  function allyLob(sim, t, at) {
    if (minesOut(sim, t) >= t.def.maxMines) return;
    const f = S.nearestFree(sim, at.x, at.y);
    sim.e2 = true;
    E2().lobMine(sim, t, { x: f.x, y: f.y });
  }
  function ally(sim, type, x, y, o) {
    const t = S.addTank(sim, type, x, y, 'p', o && o.level);
    Object.assign(t, { mmAlly: true, grace: 20 }, o);
    S.resolveWalls(sim, t);
    return t;
  }
  function mites(sim, p) {
    const room = MM.ALLIES - allies(sim).length;
    if (room <= 0) return false;
    const a = p.hull + Math.PI / 2;
    for (const sg of [-1, 1].slice(0, room)) ally(sim, 'mite', p.x + Math.cos(a) * 24 * sg, p.y + Math.sin(a) * 24 * sg, { hull: p.hull, turret: p.turret });
    ev(sim, 'mimicMites', { x: p.x, y: p.y });
    return true;
  }
  function decoys(sim, p) {
    for (const t of allies(sim)) if (t.ill) poof(sim, t);
    const a = p.turret + Math.PI / 2;
    for (let i = 0; i < MM.MIRAGE.n; i++) {
      const sg = i % 2 ? 1 : -1;
      ally(sim, 'mirage', p.x + Math.cos(a) * 32 * sg, p.y + Math.sin(a) * 32 * sg, { hull: p.hull, turret: p.turret, ill: true, ttl: MM.MIRAGE.life });
    }
    ev(sim, 'mimicDecoys', { x: p.x, y: p.y });
    return true;
  }
  function poof(sim, t) { t.alive = false; ev(sim, 'mimicPoof', { x: t.x, y: t.y }); }

  // ---------- wrecks for the Binder ----------
  const revivable = (t) => !t.def.boss && !t.def.expBoss && !t.bossBody && t.type !== 'mite' && t.type !== 'binder';
  function trackWrecks(sim) {
    const m = sim.mim;
    for (const t of sim.tanks) {
      if (t.team !== 'e') continue;
      if (t.alive) { if (t.mmDead) { t.mmDead = false; m.wrecks = m.wrecks.filter((w) => w.id !== t.id); } continue; }
      if (t.mmDead) continue;
      t.mmDead = true;
      if (revivable(t)) m.wrecks.push({ id: t.id, type: t.type, level: t.level || 1, x: t.x, y: t.y, hull: t.hull, turret: t.turret, ttl: MM.BINDER.wreck });
    }
    for (const w of m.wrecks) w.ttl--;
    m.wrecks = m.wrecks.filter((w) => w.ttl > 0);
  }
  const nearWreck = (sim, p) => { const w = nearest(sim.mim.wrecks, p); return w && dist(w, p) <= MM.BINDER.reach ? w : null; };
  function stepRevive(sim, p) {
    const b = p.bd, w = sim.mim.wrecks.find((q) => q.id === b.w);
    if (!w || dist(w, p) > MM.BINDER.drop) { p.bd = null; ev(sim, 'mimicGlueBreak', { x: p.x, y: p.y }); return; }
    b.p = Math.min(1, ++b.k / MM.BINDER.channel);
    if (b.k < MM.BINDER.channel) return;
    p.bd = null; p.mmCds.binder = MM.BINDER.cd;
    sim.mim.wrecks = sim.mim.wrecks.filter((q) => q !== w);
    if (sim.e3) sim.e3.wrecks = sim.e3.wrecks.filter((q) => q.id !== w.id);
    const f = S.nearestFree(sim, w.x, w.y);
    const t = ally(sim, w.type, f.x, f.y, { hull: w.hull, turret: w.turret, level: w.level, glued: 1 });
    if (REVIVED[w.type]) t.def = Object.assign({}, t.def, REVIVED[w.type]);
    ev(sim, 'mimicRevive', { x: t.x, y: t.y, shape: w.type });
  }

  // ---------- weapons ----------
  // the shared firing code reads the tank's type
  function as(p, fn) { const t = p.type; p.type = p.mmType; try { return fn(); } finally { p.type = t; } }
  function muzzle(sim, p, a, reach) {
    const x = p.x + Math.cos(a) * reach, y = p.y + Math.sin(a) * reach;
    return S.solidPx(sim, x, y) ? { x: p.x, y: p.y } : { x, y };
  }
  function shoot(sim, p, kind, a, reach, x2) {
    const m = muzzle(sim, p, a, reach), d = p.def;
    S.spawnShell(sim, { x: m.x, y: m.y, ang: a, speed: d.shellSpeed, ric: d.ric + (p.pu ? EXP().ricBonus(p) : 0), owner: p.id, team: p.team, kind, x2 });
    if (p.pu) EXP().afterFire(sim, p, a);
    ev(sim, 'fire', { id: p.id, team: p.team, kind, x: m.x, y: m.y, ang: a });
  }
  function minigun(sim, p, inp) {
    const R = MM.RATTLER, B = RY.E2.RATTLER;
    p.mmSpin = inp.fire ? Math.min(1, p.mmSpin + 1 / R.spin) : Math.max(0, p.mmSpin - 0.05);
    if (!inp.fire || p.mmSpin < 1 || p.cool > 0 || S.liveShells(sim, p) >= p.def.maxShells) return;
    p.cool = R.gap; p.recoil = 0.6;
    shoot(sim, p, 'bullet', p.turret + (sim.rng() * 2 - 1) * B.spread, p.r + 8, { bullet: true, rad: B.rad, life: B.life });
  }
  function snipe(sim, p, inp) {
    if (p.nd && p.nd.flash > 0) { if (--p.nd.flash <= 0) p.nd = null; return; }
    if (!inp.fire || p.cool > 0 || S.liveShells(sim, p) >= p.def.maxShells) { p.nd = null; return; }
    const n = p.nd || (p.nd = { st: 'charge', k: 0, p: 0, flash: 0, a: p.turret }), N = MM.NEEDLE;
    if (n.k === 0) ev(sim, 'mimicCharge', { x: p.x, y: p.y, dur: N.charge / 60 });
    n.a = p.turret; n.p = Math.min(1, ++n.k / N.charge);
    if (n.k < N.charge) return;
    p.cool = p.def.cooldown; p.recoil = 1; n.st = 'shot'; n.flash = RY.E3.NEEDLE.flash;
    shoot(sim, p, 'needle', p.turret, p.r + 10, { rad: RY.E3.NEEDLE.rad });
  }
  function minesOut(sim, p) { let n = S.liveMines(sim, p); for (const l of sim.lobs || []) if (l.alive && l.owner === p.id) n++; return n; }
  function lob(sim, p, inp) {
    if (minesOut(sim, p) >= p.def.maxMines) return;
    const d = Math.hypot(inp.ax - p.x, inp.ay - p.y) || 1, k = Math.min(1, MM.TOSSER.range / d);
    const f = S.nearestFree(sim, p.x + (inp.ax - p.x) * k, p.y + (inp.ay - p.y) * k);
    sim.e2 = true;
    E2().lobMine(sim, p, { x: f.x, y: f.y });
  }
  function weapon(sim, p, inp) {
    switch (p.mmType) {
      case 'rattler': minigun(sim, p, inp); return;
      case 'needle': snipe(sim, p, inp); return;
      default: break;
    }
    if (!inp.fire || p.cool > 0) return;
    if (p.mmType === 'lobber') { if (inp.ax != null) S.launchMortar(sim, p, inp.ax, inp.ay); return; }
    if (p.mmType === 'tosser') { if (inp.ax != null) lob(sim, p, inp); return; }
    if (as(p, () => S.fireWeapon(sim, p, p.turret)) && p.mmType === 'phantom') p.mmReveal = MM.PHANTOM.reveal;
  }

  // ---------- abilities (Space or right click) ----------
  function dash(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my);
    if (p.mmCharges <= 0 || p.mmDash) return;
    const x = l ? mx / l : Math.cos(p.hull), y = l ? my / l : Math.sin(p.hull);
    p.mmCharges--; p.mmDash = { x, y, t: RY.E2.SKATER.dashT };
    p.iframes = Math.max(p.iframes, MM.SKATER.iframes);
    ev(sim, 'e2dash', { id: p.id, x: p.x, y: p.y, dx: x, dy: y });
  }
  function block(sim, p, inp) {
    const B = MM.MASON, st = E3().state(sim), cx = Math.floor(inp.ax / CELL), cy = Math.floor(inp.ay / CELL);
    if (st.blocks.filter((b) => b.owner === p.id).length >= B.cap || Math.hypot((cx + 0.5) * CELL - p.x, (cy + 0.5) * CELL - p.y) > B.reach || !E3().okCell(sim, cx, cy)) { ev(sim, 'mimicNo', { x: inp.ax, y: inp.ay }); return; }
    sim.e2 = true;
    sim.grid[cy][cx] = TT.BREAK;
    st.blocks.push({ id: sim.nextId++, cx, cy, hp: 1, max: 1, age: 0, life: B.life, owner: p.id });
    p.mmCds.mason = B.cd; p.recoil = 1;
    ev(sim, 'e3block', { id: p.id, x: p.x, y: p.y, cx, cy, n: 1, cx2: -1, cy2: -1 });
  }
  function dig(sim, p) { p.under = true; p.mmDig = 0; ev(sim, 'mimicDig', { x: p.x, y: p.y }); }
  function surface(sim, p) {
    p.under = false; p.mmDig = 0; p.mmCds.mole = MM.MOLE.cd;
    if (sim.exp) EXP().eject(sim, p);
    X.settle(sim, p);
    ev(sim, 'mimicSurface', { x: p.x, y: p.y });
  }
  function ability(sim, p, inp) {
    const cd = p.mmCds[p.mmType] || 0;
    switch (p.mmType) {
      case 'skater': dash(sim, p, inp); return;
      case 'splitter': if (cd <= 0 && mites(sim, p)) p.mmCds.splitter = MM.MITES.cd; return;
      case 'mirage': if (cd <= 0 && decoys(sim, p)) p.mmCds.mirage = MM.MIRAGE.cd; return;
      case 'mason': if (cd <= 0 && inp.ax != null) block(sim, p, inp); return;
      case 'mole': if (cd <= 0) dig(sim, p); return;
      case 'twine':
        if (cd > 0) return;
        p.mmPost = { x: p.x, y: p.y, t: MM.TWINE.life, live: false }; p.mmCds.twine = MM.TWINE.cd;
        ev(sim, 'mimicPost', { x: p.x, y: p.y });
        return;
      case 'binder': {
        const w = cd <= 0 && !p.bd && allies(sim).length < MM.ALLIES ? nearWreck(sim, p) : null;
        if (w) { p.bd = { w: w.id, k: 0, p: 0 }; ev(sim, 'mimicGlue', { x: w.x, y: w.y }); } else if (!p.bd) ev(sim, 'mimicNo', { x: p.x, y: p.y });
        return;
      }
      default: if (p.mineCool <= 0) S.layMine(sim, p);
    }
  }

  // ---------- the wire ----------
  function stepWire(sim, p) {
    const w = p.mmPost, T = MM.TWINE;
    if (--w.t <= 0 || dist(w, p) > T.len) { p.mmPost = null; ev(sim, 'mimicSnap', { x: w.x, y: w.y, ox: p.x, oy: p.y }); return; }
    w.live = dist(w, p) > p.r && S.lineClear(sim, w.x, w.y, p.x, p.y);
    if (!w.live) return;
    for (const t of foes(sim)) {
      if ((t.mmWire || 0) > sim.tick || t.grace > 0 || E3().segDist(t.x, t.y, w.x, w.y, p.x, p.y) >= t.r + T.pad) continue;
      t.mmWire = sim.tick + T.rehit;
      sim.cause = p.id; sim.via = { k: 'wire' };
      ev(sim, 'mimicWire', { x: t.x, y: t.y });
      S.damageTank(sim, t, 1, 'wire');
    }
    if (sim.exp) {
      const n = Math.max(1, Math.ceil(dist(w, p) / 8));
      EXP().strike(sim, (pt) => { for (let i = 0; i <= n; i++) if (RY.ExpMods.ptDist(pt, w.x + (p.x - w.x) * i / n, w.y + (p.y - w.y) * i / n) < T.pad + 4) return true; return false; }, 'power', HOLD);
    }
  }

  // ---------- per-tick hooks ----------
  // runs every real tick (also on ticks the world skips), before the player update
  function tick(sim, p, inp) {
    if (p.mmLock > 0) p.mmLock--;
    if (p.form === 'mimic' && p.mmT < MM.XF_DUR) {
      p.mmT++;
      if (p.mmT < MM.XF_SLOW) sim.slowOn = true;
      if (p.mmT === MM.XF_RING) { sim.ring = { x: p.x, y: p.y, t: 0 }; ev(sim, 'mimicRing', { x: p.x, y: p.y, radius: RY.DC.RING_R }); }
    } else if (p.form !== 'mimic' && p.mmT > 0) {
      p.mmT = Math.max(0, p.mmT - MM.XF_BACK);
      if (p.mmT === 0) ev(sim, 'mimicFoldDone', { x: p.x, y: p.y });
    }
    if (!sim.mim) return;
    if (p.mmSwap > 0) p.mmSwap--;
    wheel(sim, p, inp || {});
    sim.slowK = p.mmWheel ? MM.WHEEL.slow : 0;
    if (p.mmWheel) { sim.slowOn = true; return; }
    for (const k in p.mmCds) if (p.mmCds[k] > 0) p.mmCds[k]--;
    if (p.mmCharges < MM.SKATER.charges && ++p.mmChargeT >= MM.SKATER.recharge) { p.mmCharges++; p.mmChargeT = 0; }
    if (p.mmReveal > 0) p.mmReveal--;
    p.mmVis += ((is(p, 'phantom') && p.mmReveal <= 0 ? 0.42 : 1) - p.mmVis) * 0.15;
    if (ready(p) && p.alive && p.mmPips < MM.PIPS && ++p.mmPipT >= MM.PIP_REGEN) { p.mmPipT = 0; p.mmPips++; ev(sim, 'mimicMend', { x: p.x, y: p.y, pips: p.mmPips }); }
    if (!sim.mim.ghost || !hidden(p)) sim.mim.ghost = { x: p.x, y: p.y, vx: 0, vy: 0, r: p.r, hull: p.hull, id: p.id, team: 'p', def: p.def, alive: true };
    trackWrecks(sim);
    for (const t of sim.tanks) if (t.alive && t.ttl > 0 && --t.ttl === 0) poof(sim, t);
  }

  function update(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my), dx = l ? mx / l : 0, dy = l ? my / l : 0;
    if (inp.ax != null && !p.mmWheel) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    if (!ready(p)) { X.drive(sim, p, dx, dy, 0.5); return; }
    if (inp.formKey && !p.mmWheel && RY.Forms.switchTo(sim, p, inp.formKey)) return;
    if (p.mmSplit) { p.mmSplit = false; mites(sim, p); }
    const act = !p.mmWheel && (inp.space || inp.secondary);
    if (p.under) {
      X.drive(sim, p, dx, dy, MM.MOLE.speed);
      if (++p.mmDig >= MM.MOLE.max || (act && p.mmDig >= MM.MOLE.min)) surface(sim, p);
      return;
    }
    if (p.mmDash) {
      X.drive(sim, p, p.mmDash.x, p.mmDash.y, RY.E2.SKATER.dashSpeed);
      if (--p.mmDash.t <= 0) p.mmDash = null;
    } else X.drive(sim, p, dx, dy, p.nd ? 0.4 : p.mmSpin > 0.2 ? 0.65 : 1);
    if (p.mmPost) stepWire(sim, p);
    if (p.bd) stepRevive(sim, p);
    if (p.mmWheel) return;
    weapon(sim, p, inp);
    if (act) ability(sim, p, inp);
  }

  // share of the ability's cooldown left, for the HUD
  function abilityCd(p) {
    const cd = p.mmCds[p.mmType] || 0, max = { splitter: MM.MITES.cd, mirage: MM.MIRAGE.cd, mason: MM.MASON.cd, mole: MM.MOLE.cd, twine: MM.TWINE.cd, binder: MM.BINDER.cd }[p.mmType];
    if (p.mmType === 'skater') return p.mmCharges > 0 ? 0 : 1 - p.mmChargeT / MM.SKATER.recharge;
    return max ? cd / max : 0;
  }

  RY.Mimic = {
    SHAPES, shape: (type) => byType[type] || null, init, room, enter, exit, hit, tick, update, owns, ready, swap, pick, spot, target, tagShell, spared, allyLob, hidden, allies, abilityCd, nearWreck,
    busy: (p) => p.mmT > 0 && p.mmT < MM.XF_DUR, untouchable: (p) => p.form === 'mimic' && !!p.under, canLeave: (sim, p) => !p.under, lock: (p) => p.mmLock
  };
})();
