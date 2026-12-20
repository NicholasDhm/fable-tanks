(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, DC = RY.DC;
  const W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const S = () => RY.Sim, HZ = () => RY.Hazards;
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
    const room = def.rooms[ri], grid = [], proof = new Uint8Array(COLS * ROWS), floor = new Uint8Array(COLS * ROWS);
    const out = { room, grid, proof, floor, enemies: [], barrels: [], pickups: [], player: null, errors: [] };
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
        else if (ch !== '.') out.errors.push('symbol ' + ch + ' at ' + x + ',' + y);
        row.push(v);
      }
      grid.push(row);
    }
    out.exit = room.exit ? Object.assign({ cells: openingCells(room.exit.side, room.exit.at, room.exit.n) }, room.exit) : null;
    const en = entranceOf(def, ri);
    out.enter = en ? Object.assign({ cells: openingCells(en.side, en.at, en.n) }, en) : null;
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
    const sim = S().create(0, { seed: opts.seed, mode: opts.mode, invulnerable: opts.invulnerable, level: { grid, player: pr.player, enemies: [], name: def.rooms[0].name, district: 0 } });
    sim.exp = { ei, def, ri: -1, lives: EX.LIVES, clock: 0, ticks: 0, deaths: 0, best: 1, state: 'play', deadT: 0, slide: null, kills0: 0, startKills: 0 };
    loadRoom(sim, 0, 'start');
    return sim;
  }

  function resetPlayer(sim) {
    const p = sim.player, D = DC;
    Object.assign(p, { alive: true, hp: 1, iframes: 0, vx: 0, vy: 0, z: 0, cool: 0, mineCool: 0, recoil: 0, form: 'tank', xfT: 0, xf: 0, armor: D.ARMOR, armorT: 0, cdMissile: 0, cdJump: 0, cdTele: 0, cdGrap: 0, jump: null, grap: null, teleT: 0, pu: undefined, exShot: null });
    if (RY.Lumen) RY.Lumen.init(sim, p);
    if (RY.Wyrm) RY.Wyrm.init(sim, p);
    sim.slowOn = false; sim.slowAcc = 0; sim.ring = null;
  }

  function snapshot(sim) {
    const pc = Object.assign({}, sim.player), ex = Object.assign({}, sim.exp);
    const tanks = sim.tanks.map((t) => (t === sim.player ? pc : t));
    return Object.assign({}, sim, { tanks, player: pc, exp: ex, shells: sim.shells.slice(), mines: sim.mines.slice(), mortars: [], events: [] });
  }

  function loadRoom(sim, ri, how, from) {
    const ex = sim.exp, def = ex.def, room = def.rooms[ri], pr = parseRoom(def, ri), p = sim.player, rng = sim.rng;
    const isProof = isProofOf(pr);
    sim.grid = pr.grid.map((r) => r.slice());
    sim.palette = def.palette; sim.district = 0; sim.mission = ri; sim.status = 'play'; sim.endTick = -1;
    sim.tanks = [p]; sim.shells = []; sim.mines = []; sim.mortars = []; sim.darts = []; sim.lumenGlow = []; sim.lumenWall = {}; sim.globs = []; sim.pools = []; sim.holes = [];
    if (how !== 'enter') resetPlayer(sim);
    Object.assign(ex, { ri, room, proof: pr.proof, floor: pr.floor, beltOn: !room.boss, deadT: 0, boss: null, pre: [], next: null, back: null, shut: null });
    ex.best = Math.max(ex.best, ri + 1);
    ex.gates = (room.gates || []).map((g, i) => HZ().makeGate(g, ri * 10 + i, isProof, false));
    ex.carry = computeCarry(def, ri, isProof);
    ex.sl = (room.sliders || []).map((s) => HZ().makeSlider(s, ex.clock));
    ex.barrels = []; ex.pickups = [];
    for (const b of pr.barrels) HZ().addBarrel(sim, (b.cx + 0.5) * CELL, (b.cy + 0.5) * CELL, 0);
    for (const k of pr.pickups) ex.pickups.push({ x: (k.cx + 0.5) * CELL, y: (k.cy + 0.5) * CELL, kind: k.kind, taken: false });
    // player placement
    const en = pr.enter, keep = ex.preState || {};
    if (ri === 0 || !en) { p.x = (pr.player.cx + 0.5) * CELL; p.y = (pr.player.cy + 0.5) * CELL; }
    else {
      const lo = en.at * CELL + p.r + 4, hi = (en.at + en.n) * CELL - p.r - 4, mid = (en.at + en.n / 2) * CELL;
      const tv = room.arrive ? (room.arrive + 0.5) * CELL : how === 'enter' ? clamp(en.side === 'L' || en.side === 'R' ? p.y : p.x, lo, hi) : mid;
      const dpt = CELL + p.r + 6;
      if (en.side === 'L') { p.x = dpt; p.y = tv; } else if (en.side === 'R') { p.x = W - dpt; p.y = tv; }
      else if (en.side === 'T') { p.y = dpt; p.x = tv; } else { p.y = H - dpt; p.x = tv; }
      p.hull = en.side === 'L' ? 0 : en.side === 'R' ? Math.PI : en.side === 'T' ? Math.PI / 2 : -Math.PI / 2;
      p.turret = p.hull;
      p.vx = p.vy = 0;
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
    if (room.boss) {
      ex.boss = HZ().bossInit(def.variant);
      ex.boss.state = 'dormant';
      ex.bossWake = 40;
    }
    if (RY.Render && RY.Render.reset && how !== 'enter') { /* fx reset is the UI's call */ }
    ev(sim, 'expRoom', { ri, how });
  }

  function transition(sim, dir) {
    const ex = sim.exp, snap = snapshot(sim);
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
    if (ex.back && ex.back.t < 30) ex.back.t++;
    if (ex.shut && ex.shut.t < 40 && ex.shut.state === 'opening') { if (++ex.shut.t >= 40) ex.shut.state = 'open'; }
    if (ex.boss && ex.boss.state === 'dormant' && ex.bossWake > 0 && --ex.bossWake === 0) {
      ex.boss.state = 'wake';
      ev(sim, 'expBossWake', { x: EX.BOSS.face, y: 320 });
    }
    HZ().stepSliders(sim);
    HZ().stepBoss(sim);
    stepPre(sim);
    return false;
  }

  function post(sim) {
    const ex = sim.exp, p = sim.player;
    HZ().stepBelts(sim);
    HZ().stepBarrels(sim);
    HZ().stepGates(sim);
    HZ().stepPickups(sim);
    for (const s of sim.shells) if (s.alive && (s.x < -2 || s.y < -2 || s.x > W + 2 || s.y > H + 2)) s.alive = false;
    sim.shells = sim.shells.filter((s) => s.alive);
    const b = ex.boss;
    if (b && b.state === 'fight' && p.alive && p.beam && p.form === 'lumen' && ex.clock % 20 === 0) {
      for (const v of b.vents) {
        if (v.state === 'open' && RY.Lumen.segDist(EX.BOSS.face, HZ().ventMid(v), p.beam.x0, p.beam.y0, p.beam.x1, p.beam.y1) < 24) HZ().hitVent(sim, v, EX.BOSS.mine);
      }
    }
    if (ex.shut && ex.shut.state === 'closed' && !hostiles(sim)) {
      ex.shut.state = 'opening'; ex.shut.t = 0;
      for (const [cx, cy] of ex.shut.cells) sim.grid[cy][cx] = TT.FLOOR;
      ev(sim, 'expShutter', { open: true });
    }
    // through an opening
    const ext = ex.room.exit;
    if (ext && p.alive && !ex.slide && !(ex.shut && ex.shut.state === 'closed')) {
      const o = ext.side === 'R' ? p.x > W : ext.side === 'L' ? p.x < 0 : ext.side === 'B' ? p.y > H : p.y < 0;
      if (o) transition(sim, ext.side);
    }
  }

  const hostiles = (sim) => {
    let n = 0;
    for (const t of sim.tanks) if (t.team === 'e' && t.alive) n++;
    const b = sim.exp.boss;
    if (b && b.state !== 'dead' && b.state !== 'dormant') n++;
    return n;
  };

  function update(sim, input) {
    const ex = sim.exp;
    if (ex.state === 'failed') { sim.events.length = 0; sim.tick++; return; }
    S().step(sim, sim.status === 'play' ? input : { mx: 0, my: 0 });
    if (sim.status === 'lost' && ex.state === 'play' && !ex.slide) {
      if (++ex.deadT >= EX.DEATH) {
        ex.lives--; ex.deaths++;
        if (ex.lives <= 0) { ex.state = 'failed'; ev(sim, 'expFailed', {}); }
        else { loadRoom(sim, ex.ri, 'restart'); ev(sim, 'expRetry', {}); }
      }
    }
  }

  function slideSolid(sim, x, y) { return HZ().slideSolid(sim, x, y); }
  function clampTank(sim, t) {
    if (t.team === 'p') { t.x = clamp(t.x, -60, W + 60); t.y = clamp(t.y, -60, H + 60); return; }
    t.x = clamp(t.x, CELL + t.r, W - CELL - t.r); t.y = clamp(t.y, CELL + t.r, H - CELL - t.r);
  }
  function onExplode(sim, x, y, radius, o) {
    HZ().chainBarrels(sim, x, y, radius);
    if (o.walls) HZ().blastVent(sim, x, y, radius, EX.BOSS.mine);
  }
  function onBlast(sim, x, y, radius) {
    HZ().chainBarrels(sim, x, y, radius);
    HZ().blastVent(sim, x, y, radius, EX.BOSS.mine);
  }
  function shellWall(sim, s, nx, ny) { return HZ().shellVent(sim, s, nx, ny); }
  function shellObj(sim, s) {
    if (HZ().shellBarrel(sim, s)) return true;
    const b = sim.exp.boss;
    if (b && b.state !== 'dormant' && b.state !== 'dead' && Math.hypot(s.x - EX.BOSS.drum.x, s.y - EX.BOSS.drum.y) < EX.BOSS.drum.r) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); return true; }
    return false;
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
    const ex = sim.exp, p = sim.player;
    if (!ex.pre.length) return;
    const [ox, oy] = ex.next.off;
    for (const q of ex.pre) {
      if (q.cool > 0) q.cool--;
      if (q.grace > 0) q.grace--;
      const mx = q.x + ox, my = q.y + oy;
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
    for (const sl of ex.sl) {
      const far = sl.ax === 'x' ? [sl.cx + sl.len, sl.cy] : [sl.cx, sl.cy + sl.len];
      for (let cy = Math.min(sl.cy, far[1]); cy <= Math.max(sl.cy, far[1]); cy++) for (let cx = Math.min(sl.cx, far[0]); cx <= Math.max(sl.cx, far[0]); cx++) pen[cy * COLS + cx] += 5;
      const r = HZ().slideRect(sl);
      for (let cy = Math.floor(r.y0 / CELL); cy <= Math.floor((r.y1 - 1) / CELL); cy++) for (let cx = Math.floor(r.x0 / CELL); cx <= Math.floor((r.x1 - 1) / CELL); cx++) pen[cy * COLS + cx] += 8;
    }
    for (const g of ex.gates.concat(ex.carry)) {
      const st = HZ().gateState(g, ex.clock);
      const w = st.s === 'fire' || (st.s === 'charge' && st.next <= 100) ? 16 : 1.5;
      for (const i of g.cells) pen[i] += w;
    }
    const b = ex.boss;
    if (b) for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (Math.hypot((cx + 0.5) * CELL - EX.BOSS.drum.x, (cy + 0.5) * CELL - EX.BOSS.drum.y) < 110) pen[cy * COLS + cx] += 30;
  }

  // nearest cell outside any imminent line, as a first step direction
  function escapeStep(sim, t, soon) {
    const sc = Math.floor(t.x / CELL), sr = Math.floor(t.y / CELL), seen = new Map(), q = [[sc, sr, 0]];
    seen.set(sr * COLS + sc, null);
    while (q.length) {
      const [cx, cy, dist] = q.shift();
      if (dist > 0 && !HZ().inLine(sim, (cx + 0.5) * CELL, (cy + 0.5) * CELL, t.r + 2, soon)) {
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
    if (HZ().inLine(sim, t.x, t.y, t.r + 2, EX.GATE.danger)) {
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
  }

  RY.Expedition = {
    create, loadRoom, update, transition, parseRoom, openingCells, entranceOf, computeCarry, hostiles, snapshot, resetPlayer,
    loadProgress, saveProgress, defs,
    pre, post, slideSolid, clamp: clampTank, traction: (sim, t) => HZ().traction(sim, t), speedK: (t) => HZ().speedK(t), ricBonus: (t) => HZ().ricBonus(t),
    afterFire: (sim, t, a) => HZ().afterFire(sim, t, a), absorb: (sim, t) => HZ().absorb(sim, t),
    onExplode, onBlast, shellWall, shellObj, addPenalty, aiAdjust, OFFSET, OPP
  };
})();
