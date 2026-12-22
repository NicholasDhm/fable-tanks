(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, DC = RY.DC;
  const W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const S = () => RY.Sim, HZ = () => RY.Hazards, M = () => RY.ExpMods;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const OPP = { L: 'R', R: 'L', T: 'B', B: 'T' };
  const PICK = { 1: 'triple', 2: 'shield', 3: 'speed', 4: 'ric' };
  const BELTS = { '>': 2, '<': 3, v: 4, '^': 5 };
  const OFFSET = { R: [W, 0], L: [-W, 0], B: [0, H], T: [0, -H] };

  const defs = () => RY.Rooms.EXPEDITIONS;
  function openingCells(side, at, n) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(side === 'R' ? [COLS - 1, at + i] : side === 'L' ? [0, at + i] : side === 'B' ? [at + i, ROWS - 1] : [at + i, 0]);
    return out;
  }
  const entranceOf = (def, ri) => (ri > 0 && def.rooms[ri - 1].exit ? { side: OPP[def.rooms[ri - 1].exit.side], at: def.rooms[ri - 1].exit.at, n: def.rooms[ri - 1].exit.n } : null);

  const cache = new Map();
  // rows -> grid and overlays; cached per room, callers copy what they mutate
  function parseRoom(def, ri) {
    const key = def.id + ':' + ri;
    if (cache.has(key)) return cache.get(key);
    const room = def.rooms[ri], grid = [], proof = new Uint8Array(COLS * ROWS), floor = new Uint8Array(COLS * ROWS), syms = M().symbolsOf(def);
    const out = { room, grid, proof, floor, enemies: [], barrels: [], pickups: [], player: null, errors: [], cells: {}, mods: {} };
    if (room.rows.length !== ROWS) out.errors.push('rows ' + room.rows.length);
    for (let y = 0; y < ROWS; y++) {
      const row = [], src = room.rows[y] || '';
      if (src.length !== COLS) out.errors.push('row ' + y + ' width ' + src.length);
      for (let x = 0; x < COLS; x++) {
        const ch = src[x] || '#', i = y * COLS + x;
        let v = TT.FLOOR;
        if (ch === '#') v = TT.WALL;
        else if (ch === '=') { v = TT.WALL; proof[i] = 1; }
        else if (ch === 'b') v = TT.BREAK;
        else if (ch === 'o') v = TT.PIT;
        else if (ch === 'i') floor[i] = 1;
        else if (BELTS[ch]) floor[i] = BELTS[ch];
        else if (ch === 'x') out.barrels.push({ cx: x, cy: y });
        else if (ch >= '1' && ch <= '4') out.pickups.push({ cx: x, cy: y, kind: PICK[ch] });
        else if (ch === 'P') out.player = { cx: x, cy: y };
        else if (ch === 's') out.enemies.push({ type: 'sentry', cx: x, cy: y, unseen: true });
        else if (C.LEGEND[ch]) out.enemies.push({ type: C.LEGEND[ch], cx: x, cy: y });
        else if (syms[ch]) { v = syms[ch].symbolTiles[ch]; (out.cells[syms[ch].id] ||= []).push({ cx: x, cy: y, ch }); }
        else if (ch !== '.') out.errors.push('symbol ' + ch + ' at ' + x + ',' + y);
        row.push(v);
      }
      grid.push(row);
    }
    out.exit = room.exit ? Object.assign({ cells: openingCells(room.exit.side, room.exit.at, room.exit.n) }, room.exit) : null;
    const en = entranceOf(def, ri);
    out.enter = en ? Object.assign({ cells: openingCells(en.side, en.at, en.n) }, en) : null;
    for (const m of M().of(def)) {
      const err = (msg) => out.errors.push(m.id + ': ' + msg);
      out.mods[m.id] = m.parse ? m.parse(room, out.cells[m.id] || [], err, out) : room[m.field] || null;
    }
    const bc = M().bossCfg(def, room);
    if (bc) { const B = M().bossDef(bc.mod); if (!B) out.errors.push('boss ' + bc.mod + ' is not a registered boss'); else if (B.parse) B.parse(bc, (msg) => out.errors.push('boss ' + bc.mod + ': ' + msg), out); }
    cache.set(key, out);
    return out;
  }
  const isProofOf = (pr) => (cx, cy) => cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && pr.proof[cy * COLS + cx] === 1;

  // gates of the next room whose beam passes through the shared opening into this room (per row)
  function computeCarry(def, ri, isProof) {
    const room = def.rooms[ri], next = def.rooms[ri + 1];
    if (!room.exit || !next) return [];
    const npr = parseRoom(def, ri + 1), X = room.exit.side, out = [];
    (next.gates || []).forEach((g, i) => {
      if (g.w !== X) return;
      const th = g.th || 1;
      if (g.at < room.exit.at || g.at + th > room.exit.at + room.exit.n) return;
      const far = HZ().gateRects({ w: g.w, at: g.at, th }, isProofOf(npr));
      let run = null;
      const flush = () => { if (run) out.push(HZ().makeGate({ w: X, at: run.at, th: run.th, ph: g.ph }, (ri + 1) * 10 + i, isProof, true)); run = null; };
      far.forEach((r, k) => {
        const open = X === 'R' ? r.x0 === 0 : X === 'L' ? r.x1 === W : X === 'B' ? r.y0 === 0 : r.y1 === H;
        if (!open) { flush(); return; }
        if (run) run.th++; else run = { at: g.at + k, th: 1 };
      });
      flush();
    });
    return out;
  }

  // ---------- progress ----------
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(EX.KEY)) || {}; } catch (e) { return {}; }
  }
  function saveProgress(id, best, cleared, time) {
    try {
      const all = loadProgress(), cur = all[id] || { best: 0, cleared: false, time: 0 };
      cur.best = Math.max(cur.best, best);
      if (cleared) { cur.cleared = true; cur.time = cur.time ? Math.min(cur.time, time) : time; }
      all[id] = cur;
      localStorage.setItem(EX.KEY, JSON.stringify(all));
      return cur;
    } catch (e) { return null; }
  }

  // ---------- creation ----------
  function create(ei, opts) {
    opts = opts || {};
    const def = defs()[ei], pr = parseRoom(def, 0);
    const grid = pr.grid.map((r) => r.slice());
    const sim = S().create(0, { seed: opts.seed, mode: opts.mode, invulnerable: opts.invulnerable, players: opts.players, level: { grid, player: pr.player, enemies: [], name: def.rooms[0].name, district: 0 } });
    sim.exp = { ei, def, ri: -1, lives: EX.LIVES, clock: 0, ticks: 0, deaths: 0, best: 1, state: 'play', deadT: 0, slide: null, kills0: 0, startKills: 0, mods: M().of(def), hk: M().hooksOf(def), run: {}, runAt: {} };
    loadRoom(sim, 0, 'start');
    return sim;
  }

  // only: one co-op player to bring back; the others keep their state
  function resetPlayer(sim, only) {
    const D = DC;
    for (const p of only ? [only] : sim.players) {
      Object.assign(p, { alive: true, hp: 1, iframes: 0, vx: 0, vy: 0, z: 0, cool: 0, mineCool: 0, recoil: 0, form: 'tank', xfT: 0, xf: 0, armor: D.ARMOR, armorT: 0, cdMissile: 0, cdJump: 0, cdTele: 0, cdGrap: 0, jump: null, grap: null, teleT: 0, pu: undefined, exShot: null });
      if (p === sim.player) RY.Forms.init(sim, p);
    }
    sim.slowOn = false; sim.slowAcc = 0; sim.ring = null;
  }

  // co-op: nearest free floor beside the lead tank, clear of walls, tanks, barrels and sliders
  function placeBeside(sim, q, lead) {
    const ex = sim.exp, rr = q.r + 1, bar = ex ? ex.barrels : [];
    const free = (x, y) => {
      if (x < CELL + q.r || x > W - CELL - q.r || y < CELL + q.r || y > H - CELL - q.r) return false;
      for (let cy = Math.floor((y - rr) / CELL); cy <= Math.floor((y + rr) / CELL); cy++) for (let cx = Math.floor((x - rr) / CELL); cx <= Math.floor((x + rr) / CELL); cx++) if (sim.grid[cy][cx] !== TT.FLOOR) return false;
      for (const t of sim.tanks) if (t !== q && t.alive && Math.hypot(t.x - x, t.y - y) < t.r + q.r + 3) return false;
      for (const b of bar) if (b.alive && Math.hypot(b.x - x, b.y - y) < EX.BARREL.r + q.r + 3) return false;
      if (ex && overlapAt(sim, x, y, q.r + 4)) return false;
      return true;
    };
    const base = lead.hull + Math.PI / 2;
    for (let d = lead.r + q.r + 4; d <= 200; d += 6) {
      for (let k = 0; k < 18; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 9), x = lead.x + Math.cos(a) * d, y = lead.y + Math.sin(a) * d;
        if (free(x, y)) { q.x = x; q.y = y; return true; }
      }
    }
    q.x = lead.x; q.y = lead.y;
    return false;
  }

  function snapshot(sim) {
    const cp = new Map(sim.players.map((q) => [q, Object.assign({}, q)])), ex = Object.assign({}, sim.exp), pc = cp.get(sim.player);
    const tanks = sim.tanks.map((t) => cp.get(t) || t);
    return Object.assign({}, sim, { tanks, player: pc, players: sim.players.map((q) => cp.get(q)), exp: ex, shells: sim.shells.slice(), mines: sim.mines.slice(), mortars: [], events: [] });
  }

  function loadRoom(sim, ri, how, from) {
    const ex = sim.exp, def = ex.def, room = def.rooms[ri], pr = parseRoom(def, ri), p = sim.player, rng = sim.rng;
    const isProof = isProofOf(pr);
    sim.grid = pr.grid.map((r) => r.slice());
    sim.palette = def.palette; sim.district = 0; sim.mission = ri; sim.status = 'play'; sim.endTick = -1;
    sim.tanks = sim.players.slice(); sim.shells = []; sim.mines = []; sim.mortars = [];
    RY.Forms.room(sim);
    if (how !== 'enter') resetPlayer(sim); else for (const q of sim.players) if (!q.alive) resetPlayer(sim, q);
    const lead = (how === 'enter' && ex.exiter) || p;
    Object.assign(ex, { ri, room, proof: pr.proof, floor: pr.floor, beltOn: !room.boss, deadT: 0, downT: sim.players.map(() => 0), boss: null, bossHas: 0, pre: [], next: null, back: null, shut: null });
    ex.best = Math.max(ex.best, ri + 1);
    ex.gates = (room.gates || []).map((g, i) => HZ().makeGate(g, ri * 10 + i, isProof, false));
    ex.carry = computeCarry(def, ri, isProof);
    for (const m of ex.mods) {
      ex[m.key] = m.room ? m.room(sim, pr.mods[m.id], how) : null;
      if (!m.run) continue;
      if (how === 'start' || !(m.id in ex.run)) ex.run[m.id] = m.run(sim);
      else if (how === 'restart') ex.run[m.id] = JSON.parse(ex.runAt[m.id]);
      ex.runAt[m.id] = JSON.stringify(ex.run[m.id]);
    }
    ex.barrels = []; ex.pickups = [];
    for (const b of pr.barrels) HZ().addBarrel(sim, (b.cx + 0.5) * CELL, (b.cy + 0.5) * CELL, 0);
    for (const k of pr.pickups) ex.pickups.push({ x: (k.cx + 0.5) * CELL, y: (k.cy + 0.5) * CELL, kind: k.kind, taken: false });
    // player placement
    const en = pr.enter, keep = ex.preState || {};
    if (ri === 0 || !en) { lead.x = (pr.player.cx + 0.5) * CELL; lead.y = (pr.player.cy + 0.5) * CELL; }
    else {
      const lo = en.at * CELL + lead.r + 4, hi = (en.at + en.n) * CELL - lead.r - 4, mid = (en.at + en.n / 2) * CELL;
      const tv = room.arrive ? (room.arrive + 0.5) * CELL : how === 'enter' ? clamp(en.side === 'L' || en.side === 'R' ? lead.y : lead.x, lo, hi) : mid;
      const dpt = CELL + lead.r + 6;
      if (en.side === 'L') { lead.x = dpt; lead.y = tv; } else if (en.side === 'R') { lead.x = W - dpt; lead.y = tv; }
      else if (en.side === 'T') { lead.y = dpt; lead.x = tv; } else { lead.y = H - dpt; lead.x = tv; }
      lead.hull = en.side === 'L' ? 0 : en.side === 'R' ? Math.PI : en.side === 'T' ? Math.PI / 2 : -Math.PI / 2;
      lead.turret = lead.hull;
      lead.vx = lead.vy = 0;
    }
    if (p.pu && how === 'enter') { /* timers carry over */ }
    // the way back shuts
    if (en) {
      ex.back = { cells: en.cells, side: en.side, t: 0 };
      for (const [cx, cy] of en.cells) sim.grid[cy][cx] = TT.WALL;
    }
    // enemies
    for (const e of pr.enemies) {
      const t = S().addTank(sim, e.type, (e.cx + 0.5) * CELL, (e.cy + 0.5) * CELL, 'e');
      t.grace = C.GRACE; t.turret = t.hull = Math.atan2(p.y - t.y, p.x - t.x);
      if (e.unseen) {
        t.unseen = true;
        const k = keep[e.cx + ',' + e.cy];
        if (k && how === 'enter') { t.turret = k.turret; t.cool = k.cool; t.grace = Math.max(t.grace, 20); }
      }
    }
    ex.preState = {};
    ex.hostiles0 = pr.enemies.length;
    // sealed exit
    if (room.exit && room.sealed && pr.enemies.length) {
      ex.shut = { cells: pr.exit.cells, side: room.exit.side, state: 'closed', t: 0 };
      for (const [cx, cy] of pr.exit.cells) sim.grid[cy][cx] = TT.WALL;
    }
    // unseen shooters of the next room, simulated through the opening
    if (room.exit && def.rooms[ri + 1]) {
      const npr = parseRoom(def, ri + 1), off = OFFSET[room.exit.side];
      ex.next = { pr: npr, off, ri: ri + 1 };
      const midx = room.exit.side === 'R' ? W : room.exit.side === 'L' ? 0 : (room.exit.at + room.exit.n / 2) * CELL;
      const midy = room.exit.side === 'B' ? H : room.exit.side === 'T' ? 0 : (room.exit.at + room.exit.n / 2) * CELL;
      npr.enemies.filter((e) => e.unseen).forEach((e, i) => {
        const x = (e.cx + 0.5) * CELL, y = (e.cy + 0.5) * CELL;
        ex.pre.push({ cx: e.cx, cy: e.cy, x, y, turret: Math.atan2(midy - (y + off[1]), midx - (x + off[0])), cool: 80 + i * 40, glint: 0, shells: [], tid: -(100 + i), grace: C.GRACE, def: RY.TANKS.sentry });
      });
    }
    const bc = M().bossCfg(def, room);
    if (bc) {
      const B = M().bossDef(bc.mod);
      ex.boss = B.init(sim, bc);
      ex.boss.mod = bc.mod; ex.boss.state = 'dormant';
      ex.bossWake = B.wake != null ? B.wake : 40;
      const ph = typeof B.phases === 'function' ? B.phases(bc) : B.phases;
      if (ph) Object.assign(ex.boss, { bars: ph.map((q) => q.hp), beats: ph.map((q) => (q.trans != null ? q.trans : EX.BOSS_TRANS)), phase: 1, trans: 0, hp: ph[0].hp, max: ph[0].hp });
      ex.bossHas = B.solid || B.block || B.collide ? 1 : 0;
    }
    ex.solidOn = solidLive(sim);
    for (const q of sim.players) if (q !== lead) { q.hull = q.turret = lead.hull; q.vx = q.vy = 0; placeBeside(sim, q, lead); }
    ex.exiter = null;
    if (RY.Render && RY.Render.reset && how !== 'enter') { /* fx reset is the UI's call */ }
    ev(sim, 'expRoom', { ri, how });
  }

  function transition(sim, dir, who) {
    const ex = sim.exp, snap = snapshot(sim);
    ex.exiter = who || null;
    ex.best = Math.max(ex.best, ex.ri + 2);
    ex.preState = {};
    for (const q of ex.pre) ex.preState[q.cx + ',' + q.cy] = { turret: q.turret, cool: q.cool };
    loadRoom(sim, ex.ri + 1, 'enter');
    ex.slide = { dir, t: 0, dur: EX.SLIDE, snap };
    ev(sim, 'expSlide', { dir });
  }

  // ---------- hooks called from sim.js / ai.js ----------
  function pre(sim) {
    const ex = sim.exp;
    if (ex.slide) {
      if (++ex.slide.t >= ex.slide.dur) ex.slide = null;
      return true;
    }
    ex.clock++; ex.ticks++;
    ex.solidOn = solidLive(sim);
    if (ex.back && ex.back.t < 30) ex.back.t++;
    if (ex.shut && ex.shut.t < 40 && ex.shut.state === 'opening') { if (++ex.shut.t >= 40) ex.shut.state = 'open'; }
    const b = ex.boss, B = b && M().bossOf(b);
    if (b && b.state === 'dormant' && ex.bossWake > 0 && --ex.bossWake === 0) {
      b.state = 'wake';
      ev(sim, 'expBossWake', { x: B.at ? B.at.x : W / 2, y: B.at ? B.at.y : H / 2 });
    }
    const hk = ex.hk;
    for (const m of hk.pre) m.pre(sim, ex[m.key]);
    if (hk.onShell.length) for (const s of sim.shells) if (s.alive) for (const m of hk.onShell) m.onShell(sim, ex[m.key], s);
    if (b && b.state !== 'dormant') {
      if (b.tank) tankLink(sim, b, B);
      if (b.trans > 0 && --b.trans === 0) nextPhase(sim, b, B);
      B.step(sim, b);
      if (b.state === 'dead' && ex.state === 'play') win(sim);
    }
    stepPre(sim);
    return false;
  }

  function win(sim) {
    const ex = sim.exp;
    ex.state = 'complete'; sim.status = 'won'; sim.endTick = sim.tick;
    ev(sim, 'expComplete', {});
  }

  function post(sim) {
    const ex = sim.exp, p = sim.player;
    HZ().stepBelts(sim);
    HZ().stepBarrels(sim);
    HZ().stepGates(sim);
    HZ().stepPickups(sim);
    const hk = ex.hk;
    for (const m of hk.post) m.post(sim, ex[m.key]);
    if (hk.onTank.length) {
      for (const t of sim.tanks) {
        if (!M().grounded(t)) continue;
        const cx = Math.floor(t.x / CELL), cy = Math.floor(t.y / CELL);
        for (const m of hk.onTank) if (t.alive) m.onTank(sim, ex[m.key], t, cx, cy);
      }
    }
    for (const s of sim.shells) if (s.alive && (s.x < -2 || s.y < -2 || s.x > W + 2 || s.y > H + 2)) s.alive = false;
    sim.shells = sim.shells.filter((s) => s.alive);
    RY.Forms.expPost(sim, p);
    if (ex.shut && ex.shut.state === 'closed' && !hostiles(sim)) {
      ex.shut.state = 'opening'; ex.shut.t = 0;
      for (const [cx, cy] of ex.shut.cells) sim.grid[cy][cx] = TT.FLOOR;
      ev(sim, 'expShutter', { open: true });
    }
    // through an opening
    const ext = ex.room.exit;
    if (ext && !ex.slide && !(ex.shut && ex.shut.state === 'closed')) {
      for (const q of sim.players) {
        if (!q.alive) continue;
        const o = ext.side === 'R' ? q.x > W : ext.side === 'L' ? q.x < 0 : ext.side === 'B' ? q.y > H : q.y < 0;
        if (o) { transition(sim, ext.side, q); break; }
      }
    }
  }

  // ---------- mod dispatch called from sim.js, ai.js and the forms ----------
  // whether any dynamic solid is present this tick (shells test solidity many times per tick): a mod's idle(sim, state) can say it has none
  function solidLive(sim) {
    const ex = sim.exp;
    if (ex.bossHas) return true;
    for (const m of ex.hk.solid) if (!m.idle || !m.idle(sim, ex[m.key])) return true;
    return false;
  }
  function solidAt(sim, x, y) {
    const ex = sim.exp;
    for (const m of ex.hk.solid) if (m.solid(sim, ex[m.key], x, y)) return true;
    const b = ex.boss, B = ex.bossHas && M().bossOf(b);
    return !!(B && B.solid && b.state !== 'dormant' && B.solid(sim, b, x, y));
  }
  function blockAt(sim, cx, cy) {
    const ex = sim.exp;
    for (const m of ex.hk.block) if (m.block(sim, ex[m.key], cx, cy)) return true;
    const b = ex.boss, B = ex.bossHas && M().bossOf(b);
    return !!(B && B.block && b.state !== 'dormant' && B.block(sim, b, cx, cy));
  }
  function overlapAt(sim, x, y, r) {
    const ex = sim.exp;
    for (const m of ex.hk.overlap) if (m.overlap(sim, ex[m.key], x, y, r)) return true;
    return false;
  }
  function collide(sim, t) {
    const ex = sim.exp;
    for (const m of ex.hk.collide) m.collide(sim, ex[m.key], t);
    const b = ex.boss, B = ex.bossHas && M().bossOf(b);
    if (B && B.collide && b.state !== 'dormant' && t !== b.tank) B.collide(sim, b, t);
  }
  // push a body that just landed, surfaced or appeared out of every dynamic solid
  function eject(sim, t) { const ex = sim.exp; for (const m of ex.hk.eject) m.eject(sim, ex[m.key], t); }
  function slow(sim, t) {
    const ex = sim.exp;
    let k = 1;
    for (const m of ex.hk.speed) k *= m.speed(sim, ex[m.key], t);
    return k;
  }
  function traction(sim, t) {
    const ex = sim.exp;
    for (const m of ex.hk.traction) { const v = m.traction(sim, ex[m.key], t); if (v != null) return v; }
    return HZ().traction(sim, t);
  }
  function onKill(sim, t) { const ex = sim.exp; for (const m of ex.hk.killed) m.killed(sim, ex[m.key], t); }
  // cells the burrowed or submerged forms can neither pass nor break: the boss body and mod cells
  function under(sim, cx, cy) {
    const ex = sim.exp, b = ex.boss, B = b && M().bossOf(b);
    if (B && B.body && B.body(sim, b, cx, cy)) return true;
    for (const m of ex.hk.under) if (m.under(sim, ex[m.key], cx, cy)) return true;
    return false;
  }
  // what hits a body that is airborne ('air': a flying form) or below the floor ('under': submerged) at (x, y), `ahead` ticks from now: a shot key or null
  function reach(sim, x, y, r, layer, ahead) {
    const ex = sim.exp, HZ_ = HZ(), dt = ahead || 0;
    for (const g of ex.gates.concat(ex.carry)) {
      if (HZ_.gateState(g, ex.clock + dt).s !== 'fire') continue;
      for (const q of g.rects) if (HZ_.circleRect(q, x, y, r)) return HZ_.gateShot(g, ex.clock + dt);
    }
    const b = ex.boss, B = b && M().bossOf(b);
    if (B && B.reach) { const k = B.reach(sim, b, x, y, r, layer, dt); if (k) return k; }
    for (const m of ex.hk.reach) { const k = m.reach(sim, ex[m.key], x, y, r, layer, dt); if (k) return k; }
    return null;
  }
  // a beam from (x0, y0) is cut short where a mod says so; g gets x1, y1 and len shortened
  function clipBeam(sim, g) {
    const ex = sim.exp;
    if (!ex.hk.beamStop.length) return g;
    let k = 1;
    for (const m of ex.hk.beamStop) { const f = m.beamStop(sim, ex[m.key], g.x0, g.y0, g.x1, g.y1); if (f != null && f < k) k = Math.max(0, f); }
    if (k < 1) { g.x1 = g.x0 + (g.x1 - g.x0) * k; g.y1 = g.y0 + (g.y1 - g.y0) * k; g.len *= k; }
    return g;
  }

  // ---------- the boss's weak points ----------
  // open weak points of a fighting boss
  function bossPoints(sim) {
    const ex = sim.exp, b = ex && ex.boss, B = b && M().bossOf(b);
    if (!B || b.state !== 'fight' || b.trans > 0 || b.away) return [];
    return B.points(sim, b).filter((pt) => pt.open);
  }
  // what the player's seekers (Starfall darts) home on: boss.targets(), by default the open weak points; ids let a dart follow a moving one
  function bossTargets(sim) {
    const b = sim.exp && sim.exp.boss, B = b && M().bossOf(b);
    if (!B || !B.targets) return bossPoints(sim);
    return b.state === 'fight' && !(b.trans > 0) && !b.away ? B.targets(sim, b) : [];
  }
  // the player's control effects reach the boss here: 'pull' (Wyrm sinkhole, every tick, {x, y, r}), 'stun' (Reefjaw bellow, once, {x, y, r}),
  // 'grapple' (Colossus claw attached to a weak point, {x, y}); by default nothing beyond the damage strike() already dealt
  function bossAffect(sim, what, o) {
    const b = sim.exp && sim.exp.boss, B = b && M().bossOf(b);
    if (B && B.affect && b.state === 'fight' && !(b.trans > 0) && !b.away) B.affect(sim, b, what, o);
  }
  // every damage source reaches the boss here: test(pt) picks the open weak points the attack touches; kind sets the damage
  // (the boss's damage(kind)); o.hold marks a continuous attack (beam, breath, trail, contact), which lands once every boss.rate ticks
  function strike(sim, test, kind, o) {
    const ex = sim.exp, b = ex && ex.boss, B = b && M().bossOf(b);
    if (!B || b.state !== 'fight' || b.trans > 0 || b.away) return 0;
    if (o && o.hold && ex.clock % (B.rate || 20) !== 0) return 0;
    const dmg = B.damage ? B.damage(kind) : kind === 'stun' ? 0 : 1;
    if (!(dmg > 0)) return 0;
    let n = 0;
    for (const pt of B.points(sim, b)) {
      if (!pt.open || !test(pt)) continue;
      n += B.hurt ? B.hurt(sim, b, pt, dmg, kind) : hurtBoss(sim, b, dmg, pt);
      if (b.state !== 'fight' || b.trans > 0) break;
    }
    return n;
  }
  // the default: hit points, a flash, and the boss's die() at 0
  function hurtBoss(sim, b, dmg, pt) {
    const B = M().bossOf(b);
    b.hp = Math.max(0, b.hp - dmg); b.hitT = 14;
    const x = pt ? pt.x : b.x != null ? b.x : W / 2, y = pt ? pt.y : b.y != null ? b.y : H / 2;
    ev(sim, 'expBossHit', { x, y, hp: b.hp, dmg, pt: pt ? pt.id : 0 });
    if (b.hp > 0) return dmg;
    if (b.bars && b.phase < b.bars.length) {
      // a barrier broke: the transition beat (untouchable for beats[phase - 1] ticks) belongs to the mod's phaseEnd and step
      b.trans = Math.max(1, b.beats[b.phase - 1]);
      ev(sim, 'expBossBreak', { x, y, phase: b.phase, n: b.bars.length });
      if (B.phaseEnd) B.phaseEnd(sim, b, b.phase);
    } else if (B.die) B.die(sim, b);
    else b.state = 'dead';
    return dmg;
  }
  function nextPhase(sim, b, B) {
    b.phase++; b.hp = b.max = b.bars[b.phase - 1];
    ev(sim, 'expBossPhase', { phase: b.phase, n: b.bars.length, x: b.x != null ? b.x : W / 2, y: b.y != null ? b.y : H / 2 });
    if (B.phaseStart) B.phaseStart(sim, b, b.phase);
  }
  // a boss body built on a sim tank (b.tank): hits on that tank, from any source, become boss damage; the tank itself never dies
  function tankLink(sim, b, B) {
    const t = b.tank;
    if (b.state === 'dead') { t.alive = false; b.tank = null; return; }
    const lost = EX.BOSS_TANK_HP - t.hp;
    t.hp = EX.BOSS_TANK_HP; t.alive = true; t.bossBody = true;
    if (!sim.tanks.includes(t)) sim.tanks.push(t);
    if (lost > 0 && b.state === 'fight' && !(b.trans > 0) && !b.away) {
      const dmg = B.damage ? B.damage('tank', lost) : lost;
      if (dmg > 0) hurtBoss(sim, b, dmg, null);
    }
  }
  const strikeAt = (sim, x, y, radius, kind) => strike(sim, (pt) => M().ptDist(pt, x, y) < radius, kind);

  // the end boss of an expedition, as shown on cards, the boss bar and the end screens: { name, sub }
  function bossTitle(def) {
    const room = def.rooms.find((r) => r.boss), bc = room && M().bossCfg(def, room), B = bc && M().bossDef(bc.mod);
    return B && B.title ? B.title(bc) : { name: 'The Boss', sub: '' };
  }
  // co-op guest: an event from the host reaches the mirror's mods (`apply`), e.g. to change the mirror's grid
  function guestEvent(sim, e) {
    const ex = sim.exp, b = ex.boss, B = b && M().bossOf(b);
    for (const m of ex.mods) if (m.apply && e.type.startsWith(m.prefix)) m.apply(sim, ex[m.key], e);
    if (B && B.apply && (e.type.startsWith('expBoss') || e.type.startsWith(M().get(b.mod).prefix))) B.apply(sim, b, e);
  }

  const hostiles = (sim) => {
    let n = 0;
    for (const t of sim.tanks) if (t.team === 'e' && t.alive) n++;
    const b = sim.exp.boss;
    if (b && b.state !== 'dead' && b.state !== 'dormant') n++;
    return n;
  };

  function update(sim, input, input2) {
    const ex = sim.exp;
    if (ex.state === 'failed') { sim.events.length = 0; sim.tick++; return; }
    S().step(sim, sim.status === 'play' ? input : { mx: 0, my: 0 }, sim.status === 'play' ? input2 : { mx: 0, my: 0 });
    // co-op: a downed player comes back beside the partner after EX.REVIVE ticks while the partner lives
    if (sim.players.length > 1 && sim.status === 'play' && ex.state === 'play' && !ex.slide) {
      sim.players.forEach((q, i) => {
        if (q.alive) { ex.downT[i] = 0; return; }
        if (++ex.downT[i] < EX.REVIVE) return;
        const lead = sim.players.find((o) => o !== q && o.alive);
        ex.downT[i] = 0;
        resetPlayer(sim, q);
        q.iframes = RY.COOP.REVIVE_IFRAMES;
        placeBeside(sim, q, lead);
        ev(sim, 'coopRevive', { x: q.x, y: q.y, slot: q.slot || 0 });
      });
    }
    if (sim.status === 'lost' && ex.state === 'play' && !ex.slide) {
      if (++ex.deadT >= EX.DEATH) {
        ex.lives--; ex.deaths++;
        if (ex.lives <= 0) { ex.state = 'failed'; ev(sim, 'expFailed', {}); }
        else { loadRoom(sim, ex.ri, 'restart'); ev(sim, 'expRetry', {}); }
      }
    }
  }

  function clampTank(sim, t) {
    if (t.team === 'p') { t.x = clamp(t.x, -60, W + 60); t.y = clamp(t.y, -60, H + 60); return; }
    t.x = clamp(t.x, CELL + t.r, W - CELL - t.r); t.y = clamp(t.y, CELL + t.r, H - CELL - t.r);
  }
  function blastHooks(sim, x, y, radius, o) { const ex = sim.exp; for (const m of ex.hk.blast) m.blast(sim, ex[m.key], x, y, radius, o); }
  function onExplode(sim, x, y, radius, o) {
    HZ().chainBarrels(sim, x, y, radius);
    if (o.walls) strikeAt(sim, x, y, radius, 'blast');
    blastHooks(sim, x, y, radius, o);
  }
  function onBlast(sim, x, y, radius, o) {
    HZ().chainBarrels(sim, x, y, radius);
    strikeAt(sim, x, y, radius, 'blast');
    blastHooks(sim, x, y, radius, o || {});
  }
  // a shell meets a wall cell: the boss may take it (a vent in its face)
  function shellWall(sim, s, nx, ny) {
    const b = sim.exp.boss, B = b && M().bossOf(b);
    return !!(B && B.shellHit && B.shellHit(sim, b, s, nx, ny, true));
  }
  // every shell sub-step: barrels, the boss (by default its open weak points), then the mods
  function shellObj(sim, s) {
    if (HZ().shellBarrel(sim, s)) return true;
    const ex = sim.exp, b = ex.boss, B = b && M().bossOf(b);
    if (B) {
      if (B.shellHit) { if (B.shellHit(sim, b, s, s.x, s.y, false)) return true; }
      else if (b.state === 'fight' && strike(sim, (pt) => M().ptDist(pt, s.x, s.y) < (s.rad || 3), 'shell') > 0) { s.alive = false; ev(sim, 'shellHit', { x: s.x, y: s.y }); return true; }
    }
    for (const m of ex.hk.shellStep) if (m.shellStep(sim, ex[m.key], s)) return true;
    return !s.alive;
  }

  // ---------- unseen shooters ----------
  function solidNext(ex, x, y) {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return true;
    const v = ex.next.pr.grid[cy][cx];
    return v === TT.WALL || v === TT.BREAK;
  }
  function lineOfFire(sim, ex, mx, my, tx, ty) {
    const [ox, oy] = ex.next.off, d = Math.hypot(tx - mx, ty - my), n = Math.ceil(d / 5);
    let enteredCur = false;
    for (let i = 1; i < n; i++) {
      const x = mx + ((tx - mx) * i) / n, y = my + ((ty - my) * i) / n;
      if (x >= 0 && x < W && y >= 0 && y < H) { enteredCur = true; if (S().solidPx(sim, x, y)) return false; }
      else if (x - ox >= 0 && x - ox < W && y - oy >= 0 && y - oy < H) { if (solidNext(ex, x - ox, y - oy)) return false; }
      else return false;
    }
    return enteredCur;
  }
  function stepPre(sim) {
    const ex = sim.exp;
    if (!ex.pre.length) return;
    const [ox, oy] = ex.next.off;
    for (const q of ex.pre) {
      if (q.cool > 0) q.cool--;
      if (q.grace > 0) q.grace--;
      const mx = q.x + ox, my = q.y + oy, p = RY.AI.target(sim, { x: mx, y: my });
      let clear = false, want = q.turret;
      if (p.alive) { want = Math.atan2(p.y - my, p.x - mx); clear = lineOfFire(sim, ex, mx, my, p.x, p.y); }
      if (clear) q.turret = S().turnToward(q.turret, want, q.def.turn);
      if (q.glint > 0) {
        if (--q.glint === 0) {
          const a = q.turret + (sim.rng() * 2 - 1) * q.def.aimErr, reach = 18;
          q.shells.push({ x: mx + Math.cos(a) * reach, y: my + Math.sin(a) * reach, vx: Math.cos(a) * q.def.shellSpeed, vy: Math.sin(a) * q.def.shellSpeed });
          q.cool = q.def.cooldown;
        }
      } else if (clear && q.cool <= 0 && q.grace <= 0 && !q.shells.length && Math.abs(S().wrap(want - q.turret)) < 0.06) {
        q.glint = EX.UNSEEN.glint;
        const pt = crossing(mx, my, p.x, p.y);
        ev(sim, 'expGlint', { x: pt.x, y: pt.y, ang: q.turret });
      }
      for (const s of q.shells) {
        const sp = Math.hypot(s.vx, s.vy), n = Math.ceil(sp / 2.5);
        for (let i = 0; i < n && !s.dead; i++) {
          const nx = s.x + s.vx / n, ny = s.y + s.vy / n;
          if (nx >= 0 && nx < W && ny >= 0 && ny < H) {
            if (S().solidPx(sim, nx, ny)) { s.dead = true; break; }
            S().spawnShell(sim, { x: nx, y: ny, ang: Math.atan2(s.vy, s.vx), speed: sp, ric: q.def.ric, owner: q.tid, team: 'e', kind: q.def.fireKind }).unseen = true;
            s.dead = true; break;
          }
          if (solidNext(ex, nx - ox, ny - oy)) { s.dead = true; break; }
          s.x = nx; s.y = ny;
        }
      }
      q.shells = q.shells.filter((s) => !s.dead);
    }
  }
  // first point of the segment inside the current room
  function crossing(x0, y0, x1, y1) {
    const n = 200;
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, y = y0 + ((y1 - y0) * i) / n;
      if (x >= 0 && x < W && y >= 0 && y < H) return { x, y };
    }
    return { x: x1, y: y1 };
  }

  // ---------- AI ----------
  function addPenalty(sim, pen) {
    const ex = sim.exp;
    for (const m of ex.hk.penalty) m.penalty(sim, ex[m.key], pen);
    for (const g of ex.gates.concat(ex.carry)) {
      const st = HZ().gateState(g, ex.clock);
      const w = st.s === 'fire' || (st.s === 'charge' && st.next <= 100) ? 16 : 1.5;
      for (const i of g.cells) pen[i] += w;
    }
    const b = ex.boss, B = b && M().bossOf(b);
    if (B && B.penalty) B.penalty(sim, b, pen);
  }

  // is a body at (x, y) somewhere that hurts now or within `soon` ticks: a Lance line, the boss's or a mod's hazard
  function danger(sim, x, y, rad, soon) {
    if (HZ().inLine(sim, x, y, rad, soon)) return true;
    const ex = sim.exp, b = ex.boss, B = b && M().bossOf(b);
    if (B && B.danger && B.danger(sim, b, x, y, rad, soon)) return true;
    for (const m of ex.hk.danger) if (m.danger(sim, ex[m.key], x, y, rad, soon)) return true;
    return false;
  }

  // nearest cell outside any imminent line, as a first step direction
  function escapeStep(sim, t, soon) {
    const sc = Math.floor(t.x / CELL), sr = Math.floor(t.y / CELL), seen = new Map(), q = [[sc, sr, 0]];
    seen.set(sr * COLS + sc, null);
    while (q.length) {
      const [cx, cy, dist] = q.shift();
      if (dist > 0 && !danger(sim, (cx + 0.5) * CELL, (cy + 0.5) * CELL, t.r + 2, soon)) {
        let k = cy * COLS + cx, prev = seen.get(k);
        while (prev !== null && prev !== sr * COLS + sc) { k = prev; prev = seen.get(k); }
        return { x: ((k % COLS) + 0.5) * CELL, y: (((k / COLS) | 0) + 0.5) * CELL };
      }
      if (dist >= 7) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, k = ny * COLS + nx;
        if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1 || seen.has(k) || S().blockCell(sim, nx, ny)) continue;
        seen.set(k, cy * COLS + cx); q.push([nx, ny, dist + 1]);
      }
    }
    return null;
  }

  function aiAdjust(sim, t, cmd) {
    const ex = sim.exp, ai = t.ai, d = t.def;
    // low-skill tanks keep standing in a line that is about to fire; skilled ones leave
    if (danger(sim, t.x, t.y, t.r + 2, EX.GATE.danger)) {
      if (!(ai.lineUntil > ex.clock)) { ai.lineUntil = ex.clock + 200; ai.lineEsc = sim.rng() < clamp((d.dodge - 0.2) / 0.5, 0, 1); }
      if (ai.lineEsc) {
        if (!ai.esc || --ai.escT <= 0) { ai.esc = escapeStep(sim, t, EX.GATE.danger); ai.escT = 6; }
        if (ai.esc) {
          const dx = ai.esc.x - t.x, dy = ai.esc.y - t.y, l = Math.hypot(dx, dy) || 1;
          cmd.mx = dx / l; cmd.my = dy / l; cmd.speed = 1; cmd.fire = cmd.fire && false;
        }
      }
    } else ai.esc = null;
    // slick or belted floors: break a stall by repathing and nudging sideways
    if ((Math.abs(cmd.mx) + Math.abs(cmd.my)) > 0.1) {
      if (!ai.sk || ex.clock - ai.sk.t >= 45) {
        if (ai.sk && Math.hypot(t.x - ai.sk.x, t.y - ai.sk.y) < 5) { ai.path = null; ai.repath = 0; ai.nudge = { mx: -cmd.my, my: cmd.mx, t: 18 }; }
        ai.sk = { x: t.x, y: t.y, t: ex.clock };
      }
    }
    if (ai.nudge && ai.nudge.t-- > 0) { cmd.mx = ai.nudge.mx; cmd.my = ai.nudge.my; cmd.speed = 1; } else ai.nudge = null;
    for (const m of ex.hk.aiAdjust) m.aiAdjust(sim, ex[m.key], t, cmd);
  }

  RY.Expedition = {
    create, loadRoom, update, transition, placeBeside, parseRoom, openingCells, entranceOf, computeCarry, hostiles, snapshot, resetPlayer,
    loadProgress, saveProgress, defs,
    pre, post, win, clamp: clampTank, traction, slow, speedK: (t) => HZ().speedK(t), ricBonus: (t) => HZ().ricBonus(t),
    afterFire: (sim, t, a) => HZ().afterFire(sim, t, a), absorb: (sim, t) => HZ().absorb(sim, t),
    onExplode, onBlast, shellWall, shellObj, addPenalty, danger, escapeStep, aiAdjust, OFFSET, OPP,
    solidAt, blockAt, overlapAt, collide, eject, onKill, under, reach, clipBeam, bossPoints, bossTargets, bossAffect, strike, strikeAt, hurtBoss, bossTitle, guestEvent,
    bossOf: (sim) => (sim.exp && sim.exp.boss ? M().bossOf(sim.exp.boss) : null)
  };
})();
