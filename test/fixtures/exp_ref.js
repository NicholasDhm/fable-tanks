(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL;
  const M = RY.ExpMods, X = () => RY.Sim;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));

  // Reference expedition mod: test-only, never in index.html. It exercises every hook once, plainly, so a new expedition can copy its shape.
  // Rows: u pop-up wall (floor while down), f fan floor (pushes tanks and shells right), k tar (slow, grippy).
  // Room field `ref`: { period } ticks per pop-up cycle (walls are up for the first half), { dark } for the darkness mask.
  const REF = { period: 240, fan: 0.6, shellFan: 0.08, tar: 0.5, grip: 0.6, down: 120, pen: 20 };
  const STATES = ['dormant', 'wake', 'fight', 'dying', 'dead'], FORMS = ['eye', 'hulk', 'orb'];
  const ORB = { r: 20, cx: 13 * CELL, cy: 8 * CELL, rx: 260, ry: 160, speed: 0.012, lap: 524, pillars: [[8, 4], [8, 11]] };
  const BOSS = { open: 90, cycle: 180, pulse: 240, pulseT: 20, pulseR: 140, core: { x: 21, y0: 6, y1: 9 }, eye: { x: 21 * CELL - 18, y: 8 * CELL, r: 16 } };

  const key = (cx, cy) => cy * COLS + cx;
  const px = (c) => (c + 0.5) * CELL;
  const upAt = (st, cx, cy) => st.up && st.pops.has(key(cx, cy));
  const cellOfPx = (v) => Math.floor(v / CELL);
  const circleCell = (cx, cy, x, y, r) => Math.hypot(x - Math.max(cx * CELL, Math.min(x, cx * CELL + CELL)), y - Math.max(cy * CELL, Math.min(y, cy * CELL + CELL))) < r;
  function touchesUp(st, x, y, r) {
    if (!st.up) return false;
    for (let cy = cellOfPx(y - r); cy <= cellOfPx(y + r); cy++) for (let cx = cellOfPx(x - r); cx <= cellOfPx(x + r); cx++) if (upAt(st, cx, cy) && circleCell(cx, cy, x, y, r)) return true;
    return false;
  }
  function pushOut(sim, st, t) {
    for (const k of st.pops) {
      const cx = k % COLS, cy = (k / COLS) | 0;
      if (!st.up || !circleCell(cx, cy, t.x, t.y, t.r)) continue;
      const px = Math.max(cx * CELL, Math.min(t.x, cx * CELL + CELL)), py = Math.max(cy * CELL, Math.min(t.y, cy * CELL + CELL));
      const dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy);
      if (d > 1e-6) M.push(sim, t, dx / d * (t.r - d), dy / d * (t.r - d)); else M.push(sim, t, -(t.x - cx * CELL) - t.r, 0);
    }
  }

  M.register({
    id: 'ref', label: 'Pop-up walls', howto: ['Pop-up walls', 'rise every 2 s; a blast drops them'],
    symbols: { u: 'floor', f: 'floor', k: 'floor' },

    // ---- room state: parse once per room (cached), build fresh on every load and restart ----
    parse(room, cells, err) {
      const cfg = room.ref || {};
      const period = cfg.period != null ? cfg.period : REF.period;
      if (!(period >= 20)) err(`period ${period} (at least 20 ticks)`);
      if (cells.some((c) => c.ch === 'u') && room.boss) err('pop-up walls in the boss room');
      return { period, dark: !!cfg.dark, cells };
    },
    room(sim, cfg) {
      const pops = new Set(), fans = new Set(), tar = new Set();
      for (const c of cfg.cells) (c.ch === 'u' ? pops : c.ch === 'f' ? fans : tar).add(key(c.cx, c.cy));
      return { period: cfg.period, dark: cfg.dark, pops, fans, tar, up: false, down: 0, flips: 0, bumps: 0, seen: 0 };
    },
    // per-run state: survives room changes, restored to its room-entry value on a restart
    run: () => ({ kills: 0 }),

    // ---- every tick ----
    pre(sim, st) {
      if (st.down > 0) st.down--;
      const up = st.pops.size > 0 && st.down === 0 && sim.exp.clock % st.period < st.period / 2;
      if (up !== st.up) {
        st.up = up; st.flips++;
        ev(sim, 'expRefPop', { up });
        if (up) for (const t of sim.tanks) if (t.alive && M.grounded(t)) pushOut(sim, st, t);
      }
    },
    post(sim, st) { if (st.up) st.seen++; },
    onShell(sim, st, s) {
      if (!st.fans.has(key(cellOfPx(s.x), cellOfPx(s.y)))) return;
      const sp = Math.hypot(s.vx, s.vy);
      s.vx += REF.shellFan * sp; const k = sp / (Math.hypot(s.vx, s.vy) || 1); s.vx *= k; s.vy *= k;
    },
    onTank(sim, st, t, cx, cy) { if (st.fans.has(key(cx, cy))) M.push(sim, t, REF.fan, 0); },
    shellStep(sim, st, s) { return false; },

    // ---- dynamic solidity ----
    solid: (sim, st, x, y) => upAt(st, cellOfPx(x), cellOfPx(y)),
    block: (sim, st, cx, cy) => upAt(st, cx, cy),
    overlap: (sim, st, x, y, r) => touchesUp(st, x, y, r),
    collide(sim, st, t) { if (touchesUp(st, t.x, t.y, t.r + 1)) st.bumps++; },
    eject: (sim, st, t) => pushOut(sim, st, t),
    under: (sim, st, cx, cy) => upAt(st, cx, cy),

    // ---- floor ----
    speed: (sim, st, t) => (st.tar.has(key(cellOfPx(t.x), cellOfPx(t.y))) ? REF.tar : 1),
    traction: (sim, st, t) => (st.tar.has(key(cellOfPx(t.x), cellOfPx(t.y))) ? REF.grip : null),

    // ---- damage and the world ----
    blast(sim, st, x, y, radius) {
      for (const k of st.pops) if (circleCell(k % COLS, (k / COLS) | 0, x, y, radius)) { st.down = REF.down; return; }
    },
    killed(sim, st, t) { if (t.team === 'e') sim.exp.run.ref.kills++; },
    beamStop(sim, st, x0, y0, x1, y1) {
      if (!st.up) return null;
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
      for (let i = 1; i <= n; i++) if (upAt(st, cellOfPx(x0 + (x1 - x0) * i / n), cellOfPx(y0 + (y1 - y0) * i / n))) return (i - 1) / n;
      return null;
    },
    reach(sim, st, x, y, r, layer, ahead) {
      if (layer !== 'air') return null;
      const up = st.pops.size > 0 && st.down === 0 && (sim.exp.clock + ahead) % st.period < st.period / 2;
      return up && st.fans.has(key(cellOfPx(x), cellOfPx(y))) ? 'ref' + Math.floor((sim.exp.clock + ahead) / st.period) : null;
    },

    // ---- AI ----
    penalty(sim, st, pen) { for (const k of st.pops) pen[k] += REF.pen; },
    danger(sim, st, x, y, rad, soon) {
      if (!st.pops.has(key(cellOfPx(x), cellOfPx(y)))) return false;
      const c = sim.exp.clock % st.period;
      return st.up || c + soon >= st.period;
    },
    aiAdjust(sim, st, t, cmd) { if (st.tar.has(key(cellOfPx(t.x), cellOfPx(t.y)))) cmd.speed = 1; },

    // ---- co-op: the host packs, the guest's mirror unpacks between two snapshots (a, b) at k ----
    pack: (sim, st) => [st.up ? 1 : 0, st.down, st.flips],
    unpack(sim, st, a, b, k, span, n) { st.up = !!n[0]; st.down = n[1]; st.flips = n[2]; },
    // events from the host reach the mirror's mod state here
    apply(sim, st, e) { if (e.type === 'expRefPop') st.lastPop = e.up; },

    // ---- the boss, three barriers: the Eye (a fixed installation), the Hulk (a super tank on the sim's tank entity), the Orb (a creature that dives) ----
    boss: {
      title: () => ({ name: 'The Core', sub: '' }),
      wake: 30,
      at: { x: BOSS.eye.x, y: BOSS.eye.y },
      bar: { x0: 40, x1: W - 40 },
      // one entry per barrier: its hit points and the length of the transition beat after it breaks (EX.BOSS_TRANS by default)
      phases: (cfg) => [{ hp: cfg.hp || 4, trans: 90 }, { hp: 3, trans: 90 }, { hp: 4 }],
      parse(cfg, err) { if (cfg.hp != null && !(cfg.hp > 0)) err(`hp ${cfg.hp}`); },
      init: () => ({ t: 0, wakeT: 0, open: false, pulse: 0, shot: 0, hits: {}, x: BOSS.eye.x, y: BOSS.eye.y, away: false, stun: 0, form: 'eye' }),
      step(sim, b) {
        b.t++;
        if (b.hitT > 0) b.hitT--;
        if (b.state === 'wake') { if (++b.wakeT >= 60) b.state = 'fight'; return; }
        if (b.state !== 'fight' || b.trans > 0) return;
        if (b.form === 'eye') {
          const open = b.t % BOSS.cycle < BOSS.open;
          if (open !== b.open) { b.open = open; ev(sim, 'expRefEye', { open }); }
          if (b.t % BOSS.pulse === 0) { b.pulse = BOSS.pulseT; b.shot++; ev(sim, 'expRefPulse', { x: b.x, y: b.y }); }
          if (b.pulse > 0) {
            b.pulse--;
            for (const t of sim.players) if (t.alive && M.grounded(t) && Math.hypot(t.x - b.x, t.y - b.y) < BOSS.pulseR) M.hurt(sim, t, { cause: -20, shot: 'core' + b.shot });
          }
        } else if (b.form === 'hulk') {
          if (b.tank) { b.x = b.tank.x; b.y = b.tank.y; }
        } else if (b.form === 'orb') {
          if (b.stun > 0) { b.stun--; return; }
          // circles the room centre, dives for the last quarter of every lap
          const a = b.t * ORB.speed;
          b.x = ORB.cx + Math.cos(a) * ORB.rx; b.y = ORB.cy + Math.sin(a) * ORB.ry;
          const away = b.t % ORB.lap >= ORB.lap * 0.75;
          if (away !== b.away) { b.away = away; ev(sim, 'expRefDive', { x: b.x, y: b.y, away }); }
          if (!b.away) for (const t of sim.players) if (t.alive && M.grounded(t) && Math.hypot(t.x - b.x, t.y - b.y) < ORB.r + t.r) M.hurt(sim, t, { cause: -20, shot: 'orb' + Math.floor(b.t / 60) });
        }
      },
      // a barrier broke: the boss sinks into its core (untouchable), pillars rise, a drifter comes in, then the next form starts
      phaseEnd(sim, b, phase) {
        b.away = true; b.open = false; b.pulse = 0;
        if (b.tank) { b.tank.alive = false; b.tank = null; }
        if (phase === 1) {
          for (const [cx, cy] of ORB.pillars) sim.grid[cy][cx] = C.TILE.WALL;
          ev(sim, 'expRefShift', { cells: ORB.pillars });
          const t = X().addTank(sim, 'drifter', px(2), px(2), 'e'); t.grace = 60;
        }
        b.x = BOSS.eye.x; b.y = BOSS.eye.y;
      },
      phaseStart(sim, b, phase) {
        b.away = false; b.t = 0;
        if (phase === 2) { b.form = 'hulk'; M.bossTank(sim, b, 'refhulk', ORB.cx, ORB.cy); }
        else { b.form = 'orb'; b.x = ORB.cx + ORB.rx; b.y = ORB.cy; }
      },
      // the Eye and the Orb are weak points; the Hulk has none (any hit on its tank counts, see damage('tank'))
      points: (sim, b) => (b.form === 'eye' ? [{ id: 1, x: BOSS.eye.x, y: BOSS.eye.y, r: BOSS.eye.r, open: b.open }] : b.form === 'orb' ? [{ id: 2, x: b.x, y: b.y, r: ORB.r, open: true }] : []),
      damage: (kind, n) => (kind === 'tank' ? Math.min(n, 1) : kind === 'shell' || kind === 'blast' ? 2 : 1),
      hurt(sim, b, pt, dmg, kind) { b.hits[kind] = (b.hits[kind] || 0) + 1; return RY.Expedition.hurtBoss(sim, b, dmg, pt); },
      die(sim, b) { b.state = 'dead'; ev(sim, 'expRefDown', { x: b.x, y: b.y }); },
      // the Sinkhole drags the Orb, the Bellow stuns it; the Hulk gets the defaults of any boss tank
      affect(sim, b, what, o) {
        b.affected = (b.affected || '') + what[0];
        if (b.form !== 'orb') return;
        if (what === 'pull') { const d = Math.hypot(o.x - b.x, o.y - b.y) || 1; b.x += (o.x - b.x) / d * 1.5; b.y += (o.y - b.y) / d * 1.5; }
        else if (what === 'stun') b.stun = 60;
      },
      body: (sim, b, cx, cy) => cx >= BOSS.core.x && cy >= BOSS.core.y0 && cy <= BOSS.core.y1,
      collide(sim, b, t) {
        if (b.form !== 'orb' || b.away) return;
        const dx = t.x - b.x, dy = t.y - b.y, d = Math.hypot(dx, dy), min = ORB.r + t.r;
        if (d < min && d > 1e-6) { t.x = b.x + dx / d * min; t.y = b.y + dy / d * min; }
      },
      // the pulse also reaches a flying or submerged form
      reach(sim, b, x, y, r) { return b.pulse > 0 && Math.hypot(x - b.x, y - b.y) < BOSS.pulseR + r ? 'core' + b.shot : null; },
      penalty(sim, b, pen) { for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (Math.hypot(px(cx) - BOSS.eye.x, px(cy) - BOSS.eye.y) < BOSS.pulseR) pen[key(cx, cy)] += 10; },
      danger: (sim, b, x, y, rad, soon) => b.form === 'eye' && (b.pulse > 0 || (b.t + soon) % BOSS.pulse < soon) && Math.hypot(x - b.x, y - b.y) < BOSS.pulseR + rad,
      // co-op: the framework sends phase and transition itself; this is everything else the guest draws
      pack: (b) => [STATES.indexOf(b.state), b.t, b.hp, b.open ? 1 : 0, b.pulse, b.wakeT, b.hitT || 0, FORMS.indexOf(b.form), Math.round(b.x), Math.round(b.y), b.away ? 1 : 0],
      unpack(b, a) { Object.assign(b, { state: STATES[a[0]], t: a[1], hp: a[2], open: !!a[3], pulse: a[4], wakeT: a[5], hitT: a[6], form: FORMS[a[7]], x: a[8], y: a[9], away: !!a[10] }); },
      // the guest's grid changes with the arena
      apply(sim, b, e) { if (e.type === 'expRefShift') for (const [cx, cy] of e.cells) sim.grid[cy][cx] = C.TILE.WALL; }
    }
  });

  RY.TANKS.refhulk = Object.assign({}, RY.TANKS.warden, { name: 'Hulk', r: 24, color: '#5b6478', dark: '#2c3140', speed: 1.1 });

  RY.Rooms.add({
    id: 'ref', name: 'Reference Yard', blurb: 'Pop-up walls, a fan, tar and the Core.', order: 900, mods: ['ref'], tags: ['Test only'],
    palette: { floor: '#2d3a33', floor2: '#33413a', line: 'rgba(200,240,210,0.075)', wall: '#d9c9a0', wallTop: '#f3e8c9', wallSide: '#b9a77a', brk: '#e2674f', brkTop: '#f08a6c', brkSide: '#a8412e' },
    rooms: [
      { name: 'Pop Yard', exit: { side: 'R', at: 6, n: 3 }, ref: { period: 240, dark: true }, rows: [
        '........ ........ ........',
        '........ ........ ........',
        '........ ..u..... ........',
        '........ ..u..... ...S....',
        '........ ..u..... ........',
        '........ ........ ........',
        'P....fff fff..... ........',
        '........ ........ ........',
        '...kkkk. ........ ........',
        '...kkkk. ..u..... ........',
        '........ ..u..... ........',
        '........ ..u..... ........',
        '........ ........ ........',
        '........ ........ ........'] },
      { name: 'The Core', boss: { mod: 'ref' }, rows: [
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ....####',
        '........ ........ ....####',
        '........ ........ ....####',
        '........ ........ ....####',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........'] }
    ]
  });
})();
