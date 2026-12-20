(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const M = RY.ExpMods, S = () => RY.Sim, E = () => RY.Expedition;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

  // Pop-up Gorge: pop-up terrain. Rows: digits 5-9 and u, w are pop-up wall panels (one group per symbol, floor while flat),
  // q r t y j k n are fold-out card bridges over the gorge (one group per symbol, a pit while folded), g is the gorge itself.
  // Room field `popup`: { walls: { <sym>: { per, up, ph } | { tab: true, up, hold } }, bridges: { <sym>: { per, open, ph } | { tab: true, hold } | { deck: true } },
  //   tabs: [{ at: [cx, cy], f: 'L'|'R'|'T'|'B', link: <sym>, ric }] } with tab cells in grid coordinates (border counted).
  // A timed group fills its tab indicator for POP.warn ticks before it moves; a switch tab moves its group POP.tabDelay ticks after it is shot.
  // Panels never rise under a tank (they wait), and push half-covered tanks aside; a bridge folds after a visible countdown and a tank still on it falls.
  const POP = {
    warn: 72, tabDelay: 36, tabCool: 50, tabR: 11, tabOut: 6, open: 8, fold: 120, foldShot: 66, hold: 480,
    aim: 48, aimCd: 420, aimLate: 90, aimRange: 560, near: 1.6, wallNear: 3.2, flee: 170, step: 230, wallFlee: 80, wallStep: 100
  };
  const WALL_SYMS = '56789uw', BRIDGE_SYMS = 'qrtyjkn';
  const FACES = { L: [-1, 0], R: [1, 0], T: [0, -1], B: [0, 1] };

  const key = (cx, cy) => cy * COLS + cx;
  const cxOf = (k) => k % COLS, cyOf = (k) => (k / COLS) | 0;
  const cellOfPx = (v) => Math.floor(v / CELL);
  const circleCell = (cx, cy, x, y, r) => Math.hypot(x - clamp(x, cx * CELL, cx * CELL + CELL), y - clamp(y, cy * CELL, cy * CELL + CELL)) < r;

  // ---------- groups ----------
  function cyc(g, clock) {
    const c = ((clock + g.ph) % g.per + g.per) % g.per;
    return c < g.len ? { on: true, until: g.len - c } : { on: false, until: g.per - c };
  }
  // ticks until the group next moves (Infinity when nothing is scheduled)
  function soon(sim, g) {
    if (g.want != null) return 0;
    if (g.mode === 'timer') return cyc(g, sim.exp.clock).until;
    if (g.cd > 0) return g.cd;
    if (g.hT > 0) return g.hT + (g.kind === 'b' ? POP.fold : POP.warn);
    return Infinity;
  }
  // the state the group is heading for next
  function nextOn(sim, g) { return g.want != null ? g.want : g.cd > 0 ? g.to : !g.on; }
  function schedule(g, to, cd) { g.to = to; g.cd = Math.max(1, Math.round(cd)); g.hT = 0; }

  function makeGroup(kind, id, cells, c, boss) {
    c = c || {};
    const g = { kind, id, cells: cells.slice(), set: new Set(cells), mode: 'timer', per: c.per || (kind === 'w' ? 300 : 480), ph: c.ph || 0, len: 0, hold: c.hold || 0,
      def: false, on: false, cd: 0, to: null, hT: 0, want: null, jam: 0, n: 0, sn: Infinity, deck: !!c.deck };
    g.len = kind === 'w' ? (c.up != null && typeof c.up === 'number' ? c.up : g.per / 2) : (c.open != null ? c.open : g.per / 2);
    if (boss) { g.mode = 'boss'; g.def = kind === 'b'; }
    else if (c.tab) { g.mode = 'tab'; g.def = kind === 'w' ? !!c.up : false; if (kind === 'b' && !g.hold) g.hold = POP.hold; }
    else if (c.deck) { g.mode = 'boss'; g.def = true; }
    g.on = g.def;
    g.x = cells.length ? cells.reduce((a, k) => a + (cxOf(k) + 0.5) * CELL, 0) / cells.length : 0;
    g.y = cells.length ? cells.reduce((a, k) => a + (cyOf(k) + 0.5) * CELL, 0) / cells.length : 0;
    return g;
  }
  function tabPoint(t) {
    const [dx, dy] = FACES[t.f];
    t.x = (t.cx + 0.5) * CELL + dx * (CELL / 2 + POP.tabOut);
    t.y = (t.cy + 0.5) * CELL + dy * (CELL / 2 + POP.tabOut);
    return t;
  }
  function index(st) {
    st.wAt.fill(0); st.bAt.fill(0);
    st.g.forEach((g, i) => { for (const k of g.cells) (g.kind === 'w' ? st.wAt : st.bAt)[k] = i + 1; });
  }
  const wallAt = (st, cx, cy) => { if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return null; const i = st.wAt[key(cx, cy)]; return i ? st.g[i - 1] : null; };
  const bridgeAt = (st, cx, cy) => { if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return null; const i = st.bAt[key(cx, cy)]; return i ? st.g[i - 1] : null; };
  const upAt = (st, cx, cy) => { const g = wallAt(st, cx, cy); return !!(g && g.on); };
  function touchesUp(st, x, y, r) {
    if (!st.upN) return false;
    for (let cy = cellOfPx(y - r); cy <= cellOfPx(y + r); cy++) for (let cx = cellOfPx(x - r); cx <= cellOfPx(x + r); cx++) if (upAt(st, cx, cy) && circleCell(cx, cy, x, y, r)) return true;
    return false;
  }
  // push a body out of every raised panel it overlaps
  function pushOut(sim, st, t) {
    if (!st.upN) return;
    for (let cy = cellOfPx(t.y - t.r); cy <= cellOfPx(t.y + t.r); cy++) for (let cx = cellOfPx(t.x - t.r); cx <= cellOfPx(t.x + t.r); cx++) {
      if (!upAt(st, cx, cy) || !circleCell(cx, cy, t.x, t.y, t.r)) continue;
      const px = clamp(t.x, cx * CELL, cx * CELL + CELL), py = clamp(t.y, cy * CELL, cy * CELL + CELL);
      const dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy);
      if (d > 1e-6) { t.x += dx / d * (t.r - d + 0.05); t.y += dy / d * (t.r - d + 0.05); }
      else {
        const l = t.x - cx * CELL, rr = cx * CELL + CELL - t.x, u = t.y - cy * CELL, b = cy * CELL + CELL - t.y, m = Math.min(l, rr, u, b);
        if (m === l) t.x = cx * CELL - t.r; else if (m === rr) t.x = cx * CELL + CELL + t.r; else if (m === u) t.y = cy * CELL - t.r; else t.y = cy * CELL + CELL + t.r;
      }
      if (t.team) S().resolveWalls(sim, t);
    }
  }
  const centerIn = (g, t) => g.set.has(key(cellOfPx(t.x), cellOfPx(t.y)));
  function setBridgeGrid(sim, g) { for (const k of g.cells) sim.grid[cyOf(k)][cxOf(k)] = g.on ? TT.FLOOR : TT.PIT; }

  // move a group now; a panel that would rise under a tank waits (false)
  function flip(sim, st, g, on) {
    const gi = st.g.indexOf(g);
    if (g.kind === 'w') {
      if (on) {
        for (const t of sim.tanks) if (t.alive && !S().untouchable(t) && centerIn(g, t)) { g.jam = 1; return false; }
        g.on = true; g.jam = 0; st.upN++;
        for (const t of sim.tanks) if (t.alive && !S().untouchable(t)) pushOut(sim, st, t);
      } else { g.on = false; g.jam = 0; st.upN = Math.max(0, st.upN - 1); }
    } else {
      g.on = on;
      setBridgeGrid(sim, g);
      if (!on) {
        for (const t of sim.tanks) if (M.grounded(t) && centerIn(g, t)) fall(sim, st, t, g, gi);
        let drop = false;
        for (const m of sim.mines) if (m.alive && g.set.has(key(cellOfPx(m.x), cellOfPx(m.y)))) { m.alive = false; drop = true; ev(sim, 'expPopupDrop', { x: m.x, y: m.y }); }
        if (drop) sim.mines = sim.mines.filter((m) => m.alive);
      }
    }
    g.n++; g.want = null;
    if (g.mode === 'tab' && g.hold && on !== g.def) g.hT = g.hold;
    ev(sim, g.kind === 'w' ? 'expPopupWall' : 'expPopupBridge', { g: gi, on, x: Math.round(g.x), y: Math.round(g.y) });
    return true;
  }
  function fall(sim, st, t, g, gi) {
    ev(sim, 'expPopupFall', { x: Math.round(t.x), y: Math.round(t.y), id: t.id, team: t.team, hull: t.hull, color: t.def && t.def.color });
    st.falls.push({ team: t.team, type: t.type });
    M.hurt(sim, t, { cause: -31, shot: 'fall' + gi + ':' + g.n });
    if (t.alive) { const f = S().nearestFree(sim, t.x, t.y); t.x = f.x; t.y = f.y; t.vx = t.vy = 0; S().resolveWalls(sim, t); }
  }

  function stepGroup(sim, st, g) {
    if (g.mode === 'timer') {
      const c = cyc(g, sim.exp.clock);
      g.want = c.on !== g.on ? c.on : null;
    } else {
      if (g.hT > 0 && --g.hT === 0) schedule(g, g.def, g.kind === 'b' ? POP.fold : POP.warn);
      if (g.cd > 0 && --g.cd === 0) { g.want = g.to; g.to = null; }
    }
    if (g.want != null) { if (g.want === g.on) g.want = null; else flip(sim, st, g, g.want); }
    g.sn = soon(sim, g);
  }

  // ---------- switch tabs ----------
  function tabLive(sim, st, t) {
    if (!t.on) return false;
    if (t.host >= 0) return st.g[t.host].on;
    const v = sim.grid[t.cy] && sim.grid[t.cy][t.cx];
    return v === TT.WALL || v === TT.BREAK;
  }
  function trigger(sim, st, t, team) {
    if (t.cool > 0 || !tabLive(sim, st, t)) return false;
    const g = st.g[t.link], idx = st.tabs.indexOf(t);
    t.cool = POP.tabCool;
    if (g.kind === 'w') { if (g.cd > 0 || g.want != null) return false; schedule(g, !g.on, POP.tabDelay); }
    else if (!g.on) { if (g.cd > 0) return false; schedule(g, true, POP.open); }
    else if (!(g.cd > 0 && g.to === false && g.cd <= POP.foldShot)) schedule(g, false, POP.foldShot);
    g.sn = soon(sim, g);
    ev(sim, 'expPopupTab', { i: idx, x: Math.round(t.x), y: Math.round(t.y), team: team || '', g: t.link, to: g.to });
    return true;
  }

  // ---------- the boss arena: the box of panels (four sides, one tab each on its inner face) ----------
  function installBox(st, sides, tabs) {
    st.box.forEach((gi, i) => {
      const g = st.g[gi], cells = sides[i] || [];
      g.cells = cells.slice(); g.set = new Set(cells); g.on = false; g.cd = 0; g.to = null; g.want = null; g.jam = 0; g.hT = 0;
      g.x = cells.length ? cells.reduce((a, k) => a + (cxOf(k) + 0.5) * CELL, 0) / cells.length : 0;
      g.y = cells.length ? cells.reduce((a, k) => a + (cyOf(k) + 0.5) * CELL, 0) / cells.length : 0;
      const t = st.tabs[st.boxTabs[i]], q = tabs[i];
      if (q) { Object.assign(t, { cx: q[0], cy: q[1], f: q[2], on: true, cool: 0 }); tabPoint(t); } else t.on = false;
    });
    st.upN = st.g.filter((g) => g.kind === 'w' && g.on).length;
    index(st);
  }

  // ---------- AI ----------
  const shooter = (t) => t.def && t.def.shellSpeed > 0 && t.def.fire !== 'mortar' && !['hound', 'tosser', 'lobber'].includes(t.type);
  function worth(sim, st, tab) {
    const g = st.g[tab.link];
    if (g.mode !== 'tab' || g.cd > 0 || g.want != null) return false;
    for (const p of sim.players) {
      if (!p.alive || !M.grounded(p)) continue;
      let d = 1e9;
      for (const k of g.cells) d = Math.min(d, Math.hypot((cxOf(k) + 0.5) * CELL - p.x, (cyOf(k) + 0.5) * CELL - p.y) / CELL);
      if (g.kind === 'b' && g.on && d < POP.near) return true;
      if (g.kind === 'w' && !g.on && d < POP.wallNear && !centerIn(g, p)) return true;
    }
    return false;
  }
  function aimAdjust(sim, st, t, cmd) {
    const ai = t.ai, clock = sim.exp.clock;
    let a = st.aims.find((q) => q.tid === t.id);
    if (a) {
      const tab = st.tabs[a.tab];
      if (a.fired) { if (t.cool > 0 || ++a.t > POP.aim + POP.aimLate) { st.aims.splice(st.aims.indexOf(a), 1); ai.popNext = clock + POP.aimCd; } return; }
      if (!tabLive(sim, st, tab) || !worth(sim, st, tab) || a.t > POP.aim + POP.aimLate) { st.aims.splice(st.aims.indexOf(a), 1); ai.popNext = clock + POP.aimCd / 2; return; }
      const ang = Math.atan2(tab.y - t.y, tab.x - t.x);
      cmd.aim = ang; cmd.fire = false; cmd.mx = 0; cmd.my = 0; cmd.mine = false;
      a.t++;
      if (a.t >= POP.aim && t.cool <= 0 && Math.abs(wrap(ang - t.turret)) < 0.05 && S().liveShells(sim, t) < t.def.maxShells) { cmd.fire = true; a.fired = true; a.t = 0; }
      return;
    }
    // only real tanks of the room (not decoys or projections the AI also drives)
    if (!shooter(t) || t.grace > 0 || st.aims.length || clock < (ai.popNext || 0) || !sim.tanks.includes(t)) return;
    let best = null, bd = POP.aimRange;
    st.tabs.forEach((tab, i) => {
      if (tab.host >= 0 || !tabLive(sim, st, tab) || tab.cool > 0) return;
      const d = Math.hypot(tab.x - t.x, tab.y - t.y);
      if (d >= bd || !worth(sim, st, tab) || !S().lineClear(sim, t.x, t.y, tab.x, tab.y)) return;
      bd = d; best = i;
    });
    if (best == null) { ai.popNext = clock + 20; return; }
    st.aims.push({ tid: t.id, tab: best, t: 0, fired: false });
    ev(sim, 'expPopupAim', { id: t.id, i: best, x: Math.round(t.x), y: Math.round(t.y) });
  }

  // ---------- the mod ----------
  const mod = {
    id: 'popup', label: 'Pop-up terrain', howto: ['Pop-up terrain', 'panels stand up into walls and bridges fold away: watch the tabs fill; shoot switch tabs to move them'],
    symbols: { 5: 'floor', 6: 'floor', 7: 'floor', 8: 'floor', 9: 'floor', u: 'floor', w: 'floor', q: 'pit', r: 'pit', t: 'pit', y: 'pit', j: 'pit', k: 'pit', n: 'pit', g: 'pit' },

    parse(room, cells, err, pr) {
      const cfg = room.popup || {}, boss = !!room.boss, groups = {};
      for (const c of cells) if (c.ch !== 'g') (groups[c.ch] ||= []).push(key(c.cx, c.cy));
      const walls = cfg.walls || {}, bridges = cfg.bridges || {};
      for (const s of Object.keys(walls)) if (!WALL_SYMS.includes(s)) err(`walls.${s} is not a panel symbol`);
      for (const s of Object.keys(bridges)) if (!BRIDGE_SYMS.includes(s)) err(`bridges.${s} is not a bridge symbol`);
      for (const s of Object.keys(groups)) {
        const c = (WALL_SYMS.includes(s) ? walls : bridges)[s] || {};
        if (boss && WALL_SYMS.includes(s)) err(`panel ${s} in the boss room (the boss raises its own)`);
        if (!c.tab && !c.deck && !(c.per == null || c.per >= 60)) err(`${s}: period ${c.per} (at least 60 ticks)`);
        if (WALL_SYMS.includes(s) && c.up != null && !c.tab && !(c.up > 0 && c.up < (c.per || 300))) err(`${s}: up ${c.up} outside the period`);
      }
      for (const s of Object.keys(Object.assign({}, walls, bridges))) if (!groups[s]) err(`${s} is configured but not in the rows`);
      const tabs = (cfg.tabs || []).map((t, i) => {
        const [cx, cy] = t.at || [], d = FACES[t.f];
        if (!d) { err(`tab ${i}: face ${t.f}`); return null; }
        const v = pr.grid[cy] && pr.grid[cy][cx];
        if (v !== TT.WALL || pr.proof[key(cx, cy)]) err(`tab ${i}: ${cx},${cy} is not a plain wall`);
        const fv = pr.grid[cy + d[1]] && pr.grid[cy + d[1]][cx + d[0]];
        if (fv == null || fv === TT.WALL || fv === TT.BREAK) err(`tab ${i}: its face ${t.f} is against a wall`);
        if (!groups[t.link]) err(`tab ${i}: links ${t.link}, not in the rows`);
        else if (!(((WALL_SYMS.includes(t.link) ? walls : bridges)[t.link] || {}).tab)) err(`tab ${i}: ${t.link} is not a switch group`);
        return { cx, cy, f: t.f, link: t.link, ric: !!t.ric };
      }).filter(Boolean);
      const occupied = (cx, cy) => groups && Object.values(groups).some((ks) => ks.includes(key(cx, cy)));
      for (const e of pr.enemies) if (occupied(e.cx, e.cy)) err(`enemy at ${e.cx},${e.cy} on a panel or bridge`);
      for (const p of pr.pickups) if (occupied(p.cx, p.cy)) err(`pickup at ${p.cx},${p.cy} on a panel or bridge`);
      if (pr.player && occupied(pr.player.cx, pr.player.cy)) err('player start on a panel or bridge');
      const out = { boss, walls, bridges, groups, tabs };
      return Object.keys(groups).length || tabs.length || boss ? out : null;
    },
    room(sim, cfg) {
      if (!cfg) return null;
      const st = { g: [], tabs: [], wAt: new Int16Array(COLS * ROWS), bAt: new Int16Array(COLS * ROWS), upN: 0, aims: [], falls: [], box: [], boxTabs: [], boss: cfg.boss };
      const ids = {};
      for (const s of Object.keys(cfg.groups).sort()) {
        const kind = WALL_SYMS.includes(s) ? 'w' : 'b';
        ids[s] = st.g.length;
        st.g.push(makeGroup(kind, s, cfg.groups[s], (kind === 'w' ? cfg.walls : cfg.bridges)[s], cfg.boss));
      }
      for (const t of cfg.tabs) st.tabs.push(tabPoint({ cx: t.cx, cy: t.cy, f: t.f, link: ids[t.link], host: -1, ric: t.ric, on: true, cool: 0 }));
      if (cfg.boss) for (let i = 0; i < 4; i++) {
        st.box.push(st.g.length); st.g.push(makeGroup('w', 'box' + i, [], {}, true));
        st.boxTabs.push(st.tabs.length); st.tabs.push(tabPoint({ cx: 1, cy: 1, f: 'R', link: st.box[i], host: st.box[i], ric: false, on: false, cool: 0 }));
      }
      for (const g of st.g) {
        if (g.mode === 'timer') g.on = cyc(g, sim.exp.clock).on;
        if (g.kind === 'b') setBridgeGrid(sim, g);
        g.sn = soon(sim, g);
      }
      st.upN = st.g.filter((g) => g.kind === 'w' && g.on).length;
      index(st);
      return st;
    },

    // ---- every tick ----
    idle: (sim, st) => !st || st.upN === 0,
    pre(sim, st) {
      if (!st) return;
      for (const t of st.tabs) if (t.cool > 0) t.cool--;
      if (st.aims.length) st.aims = st.aims.filter((a) => sim.tanks.some((t) => t.id === a.tid && t.alive));
      for (const g of st.g) stepGroup(sim, st, g);
    },
    shellStep(sim, st, s) {
      if (!st) return false;
      for (const t of st.tabs) {
        if (t.cool > 0 || Math.hypot(s.x - t.x, s.y - t.y) > POP.tabR + (s.rad || 3) || !tabLive(sim, st, t)) continue;
        trigger(sim, st, t, s.team);
        s.alive = false;
        ev(sim, 'shellDie', { x: s.x, y: s.y });
        return true;
      }
      return false;
    },

    // ---- dynamic solidity: raised panels are walls ----
    solid: (sim, st, x, y) => !!st && st.upN > 0 && upAt(st, cellOfPx(x), cellOfPx(y)),
    block: (sim, st, cx, cy) => !!st && st.upN > 0 && upAt(st, cx, cy),
    overlap: (sim, st, x, y, r) => !!st && touchesUp(st, x, y, r),
    eject(sim, st, t) { if (st) pushOut(sim, st, t); },
    under: (sim, st, cx, cy) => !!st && upAt(st, cx, cy),
    blast(sim, st, x, y, radius) {
      if (!st) return;
      for (const t of st.tabs) if (Math.hypot(t.x - x, t.y - y) < radius + 6) trigger(sim, st, t, 'blast');
    },
    // beams stop at a raised panel; a beam that sweeps over a switch tab trips it
    beamStop(sim, st, x0, y0, x1, y1) {
      if (!st) return null;
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
      let stop = null;
      if (st.upN) for (let i = 1; i <= n; i++) if (upAt(st, cellOfPx(x0 + (x1 - x0) * i / n), cellOfPx(y0 + (y1 - y0) * i / n))) { stop = (i - 1) / n; break; }
      const k = stop == null ? 1 : stop, ex = x0 + (x1 - x0) * k, ey = y0 + (y1 - y0) * k;
      for (const t of st.tabs) if (t.cool <= 0 && M.segDist(t.x, t.y, x0, y0, ex, ey) < POP.tabR + 4) trigger(sim, st, t, 'p');
      return stop;
    },

    // ---- AI: a panel about to rise, a bridge about to fold ----
    penalty(sim, st, pen) {
      if (!st) return;
      for (const g of st.g) {
        if (!g.cells.length) continue;
        let w = 0;
        if (g.kind === 'w' && (!g.on || g.want === true)) w = g.sn < 150 ? 30 : 2;
        else if (g.kind === 'b' && g.on) w = g.sn < 260 && nextOn(sim, g) === false ? 80 : 3;
        if (w) for (const k of g.cells) pen[k] += w;
      }
    },
    danger(sim, st, x, y, rad, soonT) {
      if (!st) return false;
      const cx = cellOfPx(x), cy = cellOfPx(y), w = wallAt(st, cx, cy), b = bridgeAt(st, cx, cy);
      if (w && !w.on && w.sn <= soonT + 10 && nextOn(sim, w) === true) return true;
      if (b && b.on && b.sn <= soonT + 40 && nextOn(sim, b) === false) return true;
      return false;
    },
    aiAdjust(sim, st, t, cmd) {
      if (!st) return;
      const ai = t.ai, cx = cellOfPx(t.x), cy = cellOfPx(t.y), b = bridgeAt(st, cx, cy), w = wallAt(st, cx, cy);
      const risky = (g, wall, lim) => g && (wall ? !g.on : g.on) && g.sn < lim && nextOn(sim, g) === wall;
      // leave a bridge about to fold or a panel about to stand up
      if (risky(b, false, POP.flee) || risky(w, true, POP.wallFlee)) {
        if (!ai.popEsc || --ai.popEscT <= 0) { ai.popEsc = E().escapeStep(sim, t, POP.flee); ai.popEscT = 6; }
        if (ai.popEsc) { const dx = ai.popEsc.x - t.x, dy = ai.popEsc.y - t.y, l = Math.hypot(dx, dy) || 1; cmd.mx = dx / l; cmd.my = dy / l; cmd.speed = 1; }
        const a = st.aims.find((q) => q.tid === t.id);
        if (a) st.aims.splice(st.aims.indexOf(a), 1);
        return;
      }
      ai.popEsc = null;
      // never step onto one
      if (cmd.mx || cmd.my) {
        const l = Math.hypot(cmd.mx, cmd.my) || 1, ax = cellOfPx(t.x + cmd.mx / l * (t.r + 14)), ay = cellOfPx(t.y + cmd.my / l * (t.r + 14));
        if (ax !== cx || ay !== cy) {
          const nb = bridgeAt(st, ax, ay), nw = wallAt(st, ax, ay);
          if ((nb && nb !== b && risky(nb, false, POP.step)) || (nw && nw !== w && risky(nw, true, POP.wallStep))) { cmd.mx = 0; cmd.my = 0; }
        }
      }
      aimAdjust(sim, st, t, cmd);
    },

    // ---- co-op: the host packs group state, tab cooldowns and enemy aims; the guest mirrors them (bridges also change its grid) ----
    pack(sim, st) {
      if (!st) return null;
      const g = [], t = [], a = [];
      for (const q of st.g) g.push((q.on ? 1 : 0) | (q.jam ? 2 : 0) | (nextOn(sim, q) ? 4 : 0), Math.min(999, q.sn));
      for (const q of st.tabs) t.push(q.cool);
      for (const q of st.aims) a.push(q.tid, q.tab, q.t, q.fired ? 1 : 0);
      return [g, t, a];
    },
    unpack(sim, st, a, b, k, span, n) {
      if (!st || !n) return;
      st.g.forEach((q, i) => {
        const f = n[0][i * 2], on = !!(f & 1);
        if (f == null) return;
        if (on !== q.on) { q.on = on; if (q.kind === 'b') setBridgeGrid(sim, q); }
        q.jam = f & 2 ? 1 : 0; q.sn = n[0][i * 2 + 1] >= 999 ? Infinity : n[0][i * 2 + 1];
        q.cd = q.sn < Infinity && q.sn > 0 ? q.sn : 0; q.to = f & 4 ? true : false; q.want = null; q.hT = 0;
      });
      st.tabs.forEach((q, i) => { if (n[1][i] != null) q.cool = n[1][i]; });
      st.aims = [];
      for (let i = 0; i + 3 < n[2].length; i += 4) st.aims.push({ tid: n[2][i], tab: n[2][i + 1], t: n[2][i + 2], fired: !!n[2][i + 3] });
      st.upN = st.g.filter((q) => q.kind === 'w' && q.on).length;
    },
    apply(sim, st, e) {
      if (!st) return;
      if (e.type === 'expPopupBridge') { const g = st.g[e.g]; if (g) { g.on = e.on; setBridgeGrid(sim, g); } }
      else if (e.type === 'expPopupWall') { const g = st.g[e.g]; if (g) g.on = e.on; st.upN = st.g.filter((q) => q.kind === 'w' && q.on).length; }
      else if (e.type === 'expPopupBox') installBox(st, e.c, e.t);
    }
  };

  // ---------- the boss: The Bookbinder, a book press built into the east wall ----------
  const FACE = 21 * CELL;
  const BK = {
    face: FACE,
    lanes: [[1, 3], [4, 6], [7, 8], [9, 11], [12, 14]],
    slam: { warn: 84, hit: 10, hold: 22, lift: 64, open: 156, gap: 44, next: 214, nextHard: 190 },
    screw: { x: FACE - 9, y0: 3 * CELL + 8, y1: 8 * CELL - 8, r: 10 },
    head: { x: FACE - 15, r: 13, speed: 4.2, minMove: 36, warn: 66, run: 15, open: 168, rows: [0, -2, 2], top: 1.5 * CELL, rebind: 2 },
    needle: { half: 13 },
    page: { speed: 1.6, turn: 0.034, life: 560, r: 11, launch: 14, spread: 0.5, first: 70, gap: 60 },
    heart: { x: FACE - 18, y: 10.5 * CELL, r: 18, open: 210 },
    box: 7, cap: 2, die: 170, wake: 70
  };
  const STATES = ['dormant', 'wake', 'fight', 'dying', 'dead'], HEAD = ['move', 'warn', 'run', 'open'];
  const laneOf = (y) => { const cy = cellOfPx(y); return Math.max(0, BK.lanes.findIndex(([a, b]) => cy >= a && cy <= b)); };
  const laneBand = (L) => ({ y0: BK.lanes[L][0] * CELL, y1: (BK.lanes[L][1] + 1) * CELL });
  const living = (sim) => sim.players.filter((p) => p.alive);
  function target(sim, b) {
    const ps = living(sim);
    if (!ps.length) return sim.player;
    b.pick = (b.pick || 0) + 1;
    return ps[b.pick % ps.length];
  }
  const nearestP = (sim, x, y) => { let best = null, bd = 1e9; for (const p of sim.players) { if (!p.alive) continue; const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } } return best; };
  const pop = (sim) => sim.exp.popup;

  // phase 1: the press
  function startSlam(sim, b, L, delay) {
    b.slamId++;
    b.slams.push({ lane: L, t: -(delay || 0), id: b.slamId });
  }
  function stepPress(sim, b) {
    const P = BK.slam;
    if (--b.next <= 0) {
      const p = target(sim, b), L = laneOf(p.y);
      startSlam(sim, b, L, 0);
      if (b.hp <= Math.ceil(b.max / 2)) {
        // a second lane: where the player would dodge to
        const dir = p.vy > 0.3 ? 1 : p.vy < -0.3 ? -1 : (b.slamId % 2 ? 1 : -1), n = BK.lanes.length;
        startSlam(sim, b, L + dir >= 0 && L + dir < n ? L + dir : L - dir, P.gap);
      }
      b.next = b.hp <= Math.ceil(b.max / 2) ? P.nextHard : P.next;
    }
    for (const s of b.slams) {
      s.t++;
      if (s.t === 1) ev(sim, 'expPopupPress', { lane: s.lane, warn: P.warn, x: FACE / 2, y: (laneBand(s.lane).y0 + laneBand(s.lane).y1) / 2 });
      if (s.t === P.warn) { ev(sim, 'expPopupSlam', { lane: s.lane, x: FACE / 2, y: (laneBand(s.lane).y0 + laneBand(s.lane).y1) / 2 }); }
      if (s.t >= P.warn && s.t < P.warn + P.hit) {
        const band = laneBand(s.lane);
        for (const t of sim.tanks) {
          if (!M.grounded(t) || t.bossBody || t.x > FACE) continue;
          if (t.y + t.r * 0.45 > band.y0 && t.y - t.r * 0.45 < band.y1) M.hurt(sim, t, { cause: -32, shot: 'slam' + s.id });
        }
      }
      if (s.t === P.warn + P.hold) {
        // every lift opens a fresh window on the screw
        if (!b.open) ev(sim, 'expPopupScrew', { open: true, x: BK.screw.x, y: (BK.screw.y0 + BK.screw.y1) / 2 });
        b.open = true; b.win = 0; b.openT = P.open;
      }
    }
    b.slams = b.slams.filter((s) => s.t < P.warn + P.hold + P.lift);
    if (b.open && --b.openT <= 0) { b.open = false; ev(sim, 'expPopupScrew', { open: false, x: BK.screw.x, y: (BK.screw.y0 + BK.screw.y1) / 2 }); }
  }

  // phase 2: bound in
  function boxAround(sim, st, p) {
    const n = BK.box, cx = clamp(cellOfPx(p.x), 1, 20), cy = clamp(cellOfPx(p.y), 1, 14);
    const x0 = clamp(cx - 3, 1, 21 - n), y0 = clamp(cy - 3, 1, 15 - n), x1 = x0 + n - 1, y1 = y0 + n - 1;
    const free = (x, y) => sim.grid[y][x] !== TT.WALL && sim.grid[y][x] !== TT.BREAK;
    const sides = [[], [], [], []];
    for (let x = x0; x <= x1; x++) { if (free(x, y0)) sides[0].push(key(x, y0)); if (free(x, y1)) sides[1].push(key(x, y1)); }
    for (let y = y0 + 1; y < y1; y++) { if (free(x0, y)) sides[2].push(key(x0, y)); if (free(x1, y)) sides[3].push(key(x1, y)); }
    const mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
    const tabs = [free(mx, y0) ? [mx, y0, 'B'] : null, free(mx, y1) ? [mx, y1, 'T'] : null, free(x0, my) ? [x0, my, 'R'] : null, free(x1, my) ? [x1, my, 'L'] : null];
    return { sides, tabs, x0, y0, x1, y1 };
  }
  function raiseBox(sim, b, p, cd) {
    const st = pop(sim);
    dropBox(sim, b);
    const bx = boxAround(sim, st, p);
    installBox(st, bx.sides, bx.tabs);
    for (const gi of st.box) { const g = st.g[gi]; if (g.cells.length) schedule(g, true, cd); g.sn = soon(sim, g); }
    b.boxAt = [bx.x0, bx.y0, bx.x1, bx.y1];
    ev(sim, 'expPopupBox', { c: bx.sides, t: bx.tabs, x: Math.round((bx.x0 + bx.x1 + 1) / 2 * CELL), y: Math.round((bx.y0 + bx.y1 + 1) / 2 * CELL), cd });
  }
  function dropBox(sim, b) {
    const st = pop(sim);
    for (const gi of st.box) { const g = st.g[gi]; g.cd = 0; g.to = null; g.want = null; if (g.on) flip(sim, st, g, false); }
  }
  function stepHead(sim, b) {
    const HD = BK.head, hd = b.hd;
    hd.t++;
    if (hd.st === 'move') {
      const dy = hd.ty - b.hy;
      b.hy += clamp(dy, -HD.speed, HD.speed);
      if (Math.abs(dy) < 1 && hd.t >= HD.minMove) {
        hd.st = 'warn'; hd.t = 0;
        const base = cellOfPx(b.hy);
        b.needles = HD.rows.map((o) => base + o).filter((r) => r >= 1 && r <= 14).map((r) => ({ y: (r + 0.5) * CELL, x: FACE - 6, st: 0, t: 0, id: ++b.needleId }));
        ev(sim, 'expPopupThread', { x: FACE, y: Math.round(b.hy), rows: b.needles.map((q) => q.y) });
      }
    } else if (hd.st === 'warn') {
      if (hd.t >= HD.warn) { hd.st = 'run'; hd.t = 0; for (const q of b.needles) q.st = 1; ev(sim, 'expPopupNeedle', { x: FACE, y: Math.round(b.hy) }); }
    } else if (hd.st === 'run') {
      let live = 0;
      for (const q of b.needles) {
        if (q.st !== 1) continue;
        live++;
        for (let s = 0; s < HD.run; s += 3) {
          q.x -= 3;
          if (q.x < CELL || S().solidPx(sim, q.x, q.y)) { q.st = 2; q.t = 0; ev(sim, 'expPopupStitch', { x: Math.round(q.x), y: Math.round(q.y) }); break; }
          for (const t of sim.tanks) {
            if (!M.grounded(t) || t.bossBody || Math.abs(t.y - q.y) > t.r + BK.needle.half - 6 || Math.abs(t.x - q.x) > t.r) continue;
            M.hurt(sim, t, { cause: -33, shot: 'needle' + q.id });
          }
        }
      }
      for (const q of b.needles) if (q.st === 2) q.t++;
      if (!live) {
        hd.st = 'open'; hd.t = 0; b.open = true; b.win = 0; b.openT = HD.open;
        ev(sim, 'expPopupScrew', { open: true, head: true, x: HD.x, y: Math.round(b.hy) });
      }
    } else if (hd.st === 'open') {
      for (const q of b.needles) q.t++;
      if (--b.openT <= 0 || !b.open) {
        b.open = false; b.needles = [];
        ev(sim, 'expPopupScrew', { open: false, head: true, x: HD.x, y: Math.round(b.hy) });
        hd.st = 'move'; hd.t = 0; b.cycles++;
        const p = target(sim, b);
        hd.ty = clamp((cellOfPx(p.y) + 0.5) * CELL, 1.5 * CELL, 14.5 * CELL);
        if (b.cycles % HD.rebind === 0) raiseBox(sim, b, p, POP.warn);
      }
    }
  }

  // phase 3: loose leaves
  function launchPages(sim, b) {
    const n = b.hp <= 3 ? 7 : b.hp <= 6 ? 6 : 5;
    b.vol++;
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i - (n - 1) / 2) * BK.page.spread;
      b.pages.push({ id: ++b.pageId, x: BK.heart.x - 10, y: BK.heart.y, ang: a, t: -i * BK.page.launch, vol: b.vol, alive: true });
    }
    ev(sim, 'expPopupPage', { x: BK.heart.x, y: BK.heart.y, n });
  }
  function killPage(sim, q, why) { q.alive = false; ev(sim, 'expPopupTear', { x: Math.round(q.x), y: Math.round(q.y), why }); }
  function stepPages(sim, b) {
    const PG = BK.page;
    for (const q of b.pages) {
      if (!q.alive) continue;
      if (q.t++ < 0) continue;
      const p = nearestP(sim, q.x, q.y);
      if (p && q.t > 24) {
        const want = Math.atan2(p.y - q.y, p.x - q.x), d = wrap(want - q.ang);
        q.ang += clamp(d, -PG.turn, PG.turn);
      }
      const sp = q.t < 24 ? PG.speed * 1.6 : PG.speed;
      q.x += Math.cos(q.ang) * sp; q.y += Math.sin(q.ang) * sp;
      if (q.t > 20 && (S().solidPx(sim, q.x, q.y) || q.x < CELL || q.y < CELL || q.x > FACE || q.y > H - CELL)) { killPage(sim, q, 'wall'); continue; }
      if (q.t > PG.life) { killPage(sim, q, 'spent'); continue; }
      for (const t of sim.players) {
        if (!t.alive || S().untouchable(t) && !t.hover || Math.hypot(t.x - q.x, t.y - q.y) > t.r + PG.r) continue;
        M.hurt(sim, t, { cause: -34, shot: 'page' + q.id });
        killPage(sim, q, 'hit');
        break;
      }
    }
    b.pages = b.pages.filter((q) => q.alive);
  }
  function stepLeaves(sim, b) {
    stepPages(sim, b);
    if (b.open) {
      if (--b.openT <= 0) { b.open = false; b.next = BK.page.gap; ev(sim, 'expPopupHeart', { open: false, x: BK.heart.x, y: BK.heart.y }); }
      return;
    }
    if (b.pages.length) return;
    // a volley is spent: the book's heart opens
    if (b.vol > b.spent) {
      b.spent = b.vol; b.open = true; b.win = 0; b.openT = BK.heart.open;
      ev(sim, 'expPopupHeart', { open: true, x: BK.heart.x, y: BK.heart.y });
      return;
    }
    if (--b.next <= 0) launchPages(sim, b);
  }

  function bossTick(sim, b) {
    if (b.stun > 0) { b.stun--; return; }
    if (b.phase === 1) stepPress(sim, b);
    else if (b.phase === 2) stepHead(sim, b);
    else stepLeaves(sim, b);
  }

  mod.boss = {
    title: () => ({ name: 'The Bookbinder', sub: '' }),
    wake: 50,
    at: { x: FACE + 60, y: 8 * CELL },
    bar: { x0: 40, x1: FACE },
    phases: (cfg) => [{ hp: cfg.hp1 || 8, trans: 170 }, { hp: cfg.hp2 || 6, trans: 220 }, { hp: cfg.hp3 || 8 }],
    parse(cfg, err) { for (const k of ['hp1', 'hp2', 'hp3']) if (cfg[k] != null && !(cfg[k] > 0)) err(`${k} ${cfg[k]}`); },
    init: () => ({
      t: 0, wakeT: 0, acc: 0, hitT: 0, dieT: 0, stun: 0, pick: 0, open: false, openT: 0, win: 0, x: FACE + 60, y: 8 * CELL,
      slams: [], slamId: 0, next: 60, hy: 6 * CELL, hd: { st: 'move', t: 0, ty: 8 * CELL }, needles: [], needleId: 0, cycles: 0, boxAt: null,
      pages: [], pageId: 0, vol: 0, spent: 0, rewind: 0, deckT: 0, called: 0
    }),
    step(sim, b) {
      b.t++;
      if (b.hitT > 0) b.hitT--;
      if (b.rewind > 0) b.rewind--;
      if (b.deckT > 0) b.deckT--;
      if (b.state === 'wake') { if (++b.wakeT >= BK.wake) b.state = 'fight'; return; }
      if (b.state === 'dying') { if (++b.dieT >= BK.die) b.state = 'dead'; return; }
      if (b.state !== 'fight') return;
      if (b.trans > 0) {
        // the beat after a broken barrier: needles and pages that are already out still finish
        if (b.phase === 2 && b.needles.length) for (const q of b.needles) q.t++;
        return;
      }
      b.acc += sim.foldK || 1;
      while (b.acc >= 1) { b.acc -= 1; bossTick(sim, b); }
    },
    phaseEnd(sim, b, phase) {
      const st = pop(sim);
      b.open = false; b.openT = 0; b.stun = 0;
      ev(sim, 'expPopupRewind', { phase, x: FACE + 40, y: 4 * CELL });
      if (phase === 1) {
        // the screw rewinds, the plates fold back, and the panels fold up around the player as the beat ends
        b.slams = []; b.rewind = 170;
        raiseBox(sim, b, target(sim, b), 150);
      } else {
        // the box folds flat, the head retracts, and the whole deck over the gorge folds away after a countdown
        b.needles = []; b.hd = { st: 'move', t: 0, ty: BK.head.top }; b.rewind = 220;
        dropBox(sim, b);
        for (const g of st.g) if (g.kind === 'b' && g.on) { g.mode = 'boss'; schedule(g, false, 190); g.sn = soon(sim, g); }
        b.deckT = 190;
        ev(sim, 'expPopupDeck', { t: 190, x: FACE / 2, y: H / 2 });
      }
    },
    phaseStart(sim, b, phase) {
      const st = pop(sim);
      b.open = false; b.t = 0;
      if (phase === 2) {
        b.hy = 6 * CELL; b.cycles = 0;
        const p = target(sim, b);
        b.hd = { st: 'move', t: 0, ty: clamp((cellOfPx(p.y) + 0.5) * CELL, 1.5 * CELL, 14.5 * CELL) };
        call(sim, b, [['skater', 2, 2], ['skater', 2, 13]]);
      } else if (phase === 3) {
        // the crossings unfold and fold on their own cycles; the deck stays away
        for (const g of st.g) if (g.kind === 'b' && !g.deck) { g.mode = 'timer'; g.sn = soon(sim, g); }
        b.next = BK.page.first; b.pages = []; b.vol = 0; b.spent = 0;
        call(sim, b, [['rocketeer', 3, 7]]);
      }
    },
    points(sim, b) {
      if (b.phase === 1) { const s = BK.screw; return [{ id: 1, x: s.x, y: (s.y0 + s.y1) / 2, x0: s.x, y0: s.y0, x1: s.x, y1: s.y1, r: s.r, open: b.open }]; }
      if (b.phase === 2) return [{ id: 2, x: BK.head.x, y: b.hy, r: BK.head.r, open: b.open }];
      return [{ id: 3, x: BK.heart.x, y: BK.heart.y, r: BK.heart.r, open: b.open }];
    },
    damage: (kind) => (kind === 'stun' || kind === 'tank' ? 0 : 1),
    // at most BK.cap hit points per opening, from any source
    hurt(sim, b, pt, dmg, kind) {
      if (b.win >= BK.cap) return 0;
      b.win++;
      const n = E().hurtBoss(sim, b, dmg, pt);
      if (b.win >= BK.cap && b.state === 'fight' && !(b.trans > 0)) b.openT = Math.min(b.openT, 24);
      return n;
    },
    die(sim, b) {
      b.state = 'dying'; b.dieT = 0; b.open = false; b.pages = []; b.needles = []; b.slams = [];
      ev(sim, 'expPopupDown', { x: FACE + 60, y: 8 * CELL });
    },
    affect(sim, b, what) { if (what === 'stun') b.stun = Math.max(b.stun, 60); },
    body: (sim, b, cx) => cx >= 21,
    // the press plates come down from above and the pages fly: both reach a flying form
    reach(sim, b, x, y, r, layer, ahead) {
      if (layer !== 'air' || b.state !== 'fight') return null;
      for (const s of b.slams) {
        const t = s.t + (ahead || 0), band = laneBand(s.lane);
        if (t >= BK.slam.warn && t < BK.slam.warn + BK.slam.hit && x < FACE && y + r > band.y0 && y - r < band.y1) return 'slam' + s.id;
      }
      for (const q of b.pages) if (q.t >= 0 && Math.hypot(q.x - x, q.y - y) < r + BK.page.r) return 'page' + q.id;
      return null;
    },
    penalty(sim, b, pen) {
      for (const s of b.slams) {
        const [a, c] = BK.lanes[s.lane];
        for (let cy = a; cy <= c; cy++) for (let cx = 1; cx < 21; cx++) pen[cy * COLS + cx] += 25;
      }
      for (const q of b.needles) if (q.st < 2) { const cy = cellOfPx(q.y); for (let cx = 1; cx < 21; cx++) pen[cy * COLS + cx] += 20; }
    },
    danger(sim, b, x, y, rad, soonT) {
      if (b.state !== 'fight') return false;
      for (const s of b.slams) { const band = laneBand(s.lane); if (s.t + soonT >= BK.slam.warn && s.t < BK.slam.warn + BK.slam.hit && y + rad > band.y0 && y - rad < band.y1) return true; }
      for (const q of b.needles) if (q.st < 2 && Math.abs(q.y - y) < BK.needle.half + rad) return true;
      for (const q of b.pages) if (Math.hypot(q.x - x, q.y - y) < 50 + rad) return true;
      return false;
    },
    pack: (b) => [STATES.indexOf(b.state), b.t, b.hp, b.wakeT, b.hitT || 0, b.dieT, b.open ? 1 : 0, b.openT, b.win, Math.round(b.hy), b.stun, b.rewind, b.deckT, HEAD.indexOf(b.hd.st), b.hd.t,
      b.slams.map((s) => [s.lane, s.t, s.id]), b.needles.map((q) => [Math.round(q.y), Math.round(q.x), q.st, q.t, q.id]),
      b.pages.map((q) => [q.id, Math.round(q.x), Math.round(q.y), Math.round(q.ang * 100), q.t]), b.boxAt || 0],
    unpack(b, a) {
      Object.assign(b, { state: STATES[a[0]], t: a[1], hp: a[2], wakeT: a[3], hitT: a[4], dieT: a[5], open: !!a[6], openT: a[7], win: a[8], hy: a[9], stun: a[10], rewind: a[11], deckT: a[12] });
      b.hd = { st: HEAD[a[13]], t: a[14], ty: b.hy };
      b.slams = a[15].map((q) => ({ lane: q[0], t: q[1], id: q[2] }));
      b.needles = a[16].map((q) => ({ y: q[0], x: q[1], st: q[2], t: q[3], id: q[4] }));
      b.pages = a[17].map((q) => ({ id: q[0], x: q[1], y: q[2], ang: q[3] / 100, t: q[4], alive: true }));
      b.boxAt = a[18] || null;
    }
  };
  function call(sim, b, list) {
    for (const [type, cx, cy] of list) {
      const f = S().nearestFree(sim, (cx + 0.5) * CELL, (cy + 0.5) * CELL);
      const t = S().addTank(sim, type, f.x, f.y, 'e');
      t.grace = 90; t.turret = t.hull = 0;
      b.called++;
      ev(sim, 'expPopupCall', { x: Math.round(f.x), y: Math.round(f.y), type });
    }
  }
  // pages are shot down by any shell, blast or beam
  const baseShell = mod.shellStep, baseBlast = mod.blast, baseBeam = mod.beamStop;
  const bossOf = (sim) => { const b = sim.exp.boss; return b && b.mod === 'popup' && b.state === 'fight' ? b : null; };
  mod.shellStep = function (sim, st, s) {
    const b = bossOf(sim);
    if (b && b.pages.length && s.team === 'p') for (const q of b.pages) {
      if (q.t < 0 || Math.hypot(q.x - s.x, q.y - s.y) > BK.page.r + (s.rad || 3)) continue;
      killPage(sim, q, 'shot'); s.alive = false; b.pages = b.pages.filter((p) => p.alive);
      return true;
    }
    return baseShell(sim, st, s);
  };
  mod.blast = function (sim, st, x, y, radius) {
    const b = bossOf(sim);
    if (b) { for (const q of b.pages) if (q.t >= 0 && Math.hypot(q.x - x, q.y - y) < radius + BK.page.r) killPage(sim, q, 'blast'); b.pages = b.pages.filter((p) => p.alive); }
    baseBlast(sim, st, x, y, radius);
  };
  mod.beamStop = function (sim, st, x0, y0, x1, y1) {
    const b = bossOf(sim);
    let stop = baseBeam(sim, st, x0, y0, x1, y1);
    // the machine face stops a beam (it is not melted)
    if (b || (sim.exp.boss && sim.exp.boss.mod === 'popup')) {
      if (x1 > FACE && x0 < FACE) { const f = (FACE - x0) / (x1 - x0); if (stop == null || f < stop) stop = f; }
    }
    if (b && b.pages.length) {
      const k = stop == null ? 1 : stop, ex = x0 + (x1 - x0) * k, ey = y0 + (y1 - y0) * k;
      for (const q of b.pages) if (q.t >= 0 && M.segDist(q.x, q.y, x0, y0, ex, ey) < BK.page.r + 14) killPage(sim, q, 'beam');
      b.pages = b.pages.filter((p) => p.alive);
    }
    return stop;
  };

  M.register(mod);

  RY.Popup = { POP, BK, cyc, soon, nextOn, flip, trigger, tabLive, installBox, boxAround, raiseBox, dropBox, laneBand, laneOf, wallAt, bridgeAt, upAt, worth, WALL_SYMS, BRIDGE_SYMS, FACE };

  // ---------- the expedition ----------
  RY.Rooms.add({
    id: 'popup', name: 'Pop-up Gorge', blurb: 'A storybook gorge: walls stand up, bridges fold away and enemies shoot the switches.', order: 90, mods: ['popup'],
    palette: { floor: '#c9a35a', floor2: '#c29b52', line: 'rgba(92,64,24,0.11)', wall: '#7f9a52', wallTop: '#a3bd6c', wallSide: '#5b7338', brk: '#d9874a', brkTop: '#eba768', brkSide: '#a35a2a' },
    rooms: [
      { name: 'First Fold', exit: { side: 'R', at: 6, n: 3 },
        popup: { walls: { 5: { per: 300, up: 150, ph: 60 } }, bridges: { q: { per: 600, open: 330, ph: 0 }, r: { tab: true, hold: 540 } }, tabs: [{ at: [8, 1], f: 'B', link: 'r' }] },
        rows: [
          '......## ..gg.... ........',
          '........ ..rr.... ........',
          '........ ..rr.... ...I....',
          '.....5.. ..gg.... ........',
          '.....5.. ..gg.... .##.....',
          '.....5.. ..qq.... .##.....',
          'P....5.. ..qq.... ........',
          '.....5.. ..qq.... ........',
          '.....5.. ..gg.... .##.....',
          '........ ..gg.... .##.....',
          '.##..... ..gg.... ....Z...',
          '.##..... ..gg.... ........',
          '........ ..gg.... ........',
          '........ ..gg.... ........'] },
      { name: 'Switchback Ledges', exit: { side: 'B', at: 19, n: 3 },
        popup: {
          walls: { 6: { tab: true, up: false, hold: 600 } },
          bridges: { q: { per: 480, open: 260, ph: 0 }, r: { tab: true, hold: 480 }, t: { tab: true, hold: 420 }, y: { per: 480, open: 260, ph: 240 } },
          tabs: [{ at: [5, 11], f: 'R', link: 'r' }, { at: [14, 4], f: 'R', link: 't' }, { at: [12, 13], f: 'T', link: '6' }] },
        rows: [
          '.......g g.......g g......',
          '.......q q.......g g...H..',
          '.......q q...##..g g......',
          '...##..g g...##..t t......',
          '...#...g g.......t t......',
          '.......g g..6....g g..##..',
          '.......g g..6....g g..#...',
          '.......g g..6....g g......',
          '.......g g..6..R.g g......',
          '...#...g g..6....g g......',
          '...##..r r.......g g..Z...',
          '.......r r.......y y......',
          '.......g g..##...y y..I...',
          '.......g g.......g g......'] },
      { name: 'The Bindery Pit', sealed: true, exit: { side: 'R', at: 10, n: 3 },
        popup: {
          walls: { 5: { per: 360, up: 200, ph: 0 }, 6: { per: 360, up: 200, ph: 180 } },
          bridges: { q: { per: 480, open: 260, ph: 0 }, t: { per: 480, open: 260, ph: 120 }, y: { per: 480, open: 260, ph: 240 }, r: { per: 480, open: 260, ph: 360 } } },
        rows: [
          '........ ........ ........',
          '..##.... ........ ....##..',
          '..#..... ........ .....#..',
          '......gg ggqqgggg gg......',
          '......gg ggqqgggg gg......',
          '......gg .5....5. gg......',
          '......rr ..I..... tt......',
          '......rr ...6.6.. tt......',
          '......gg .5..Q.5. gg......',
          '......gg ggggyygg gg......',
          '......gg ggggyygg gg......',
          '..#..... ........ .....#..',
          '..##.... ...R.... ....##..',
          '........ ........ ...H....'] },
      { name: 'Gorge Run', exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'B', at: 11, th: 1, ph: 150 }],
        popup: {
          walls: { 6: { tab: true, up: false, hold: 540 }, 7: { per: 300, up: 150, ph: 90 } },
          bridges: { q: { per: 540, open: 300, ph: 0 }, r: { per: 540, open: 300, ph: 270 }, t: { tab: true, hold: 600 }, y: { tab: true, hold: 420 } },
          tabs: [{ at: [14, 2], f: 'T', link: 't', ric: true }, { at: [13, 9], f: 'R', link: 'y' }, { at: [3, 7], f: 'R', link: '6' }] },
        rows: [
          'gggggggg gggggggg gggggggg',
          'gggggggg gggg#### gggggggg',
          '.......g g.......g g......',
          '..R....g g....6..g g....Z.',
          '.......g g....6..g g......',
          '.......q q....6..t t..A...',
          '..#....q q.......t t......',
          '..#....g g..##...g g......',
          '.......g g..##...g g......',
          '.......r r.......g g..#...',
          '.......r r...7...y y......',
          '.2.....g g...7...y y..H...',
          '.......g g...7...g g......',
          '.......g g.......g g..xx..'] },
      { name: 'The Bookbinder', boss: { mod: 'popup' },
        popup: { bridges: { q: { per: 480, open: 300, ph: 0 }, r: { per: 480, open: 300, ph: 240 }, t: { per: 480, open: 300, ph: 120 }, y: { per: 480, open: 300, ph: 360 }, n: { deck: true } } },
        rows: [
          '......nn .....nn. ....====',
          '......qq .....tt. ....====',
          '......qq .....tt. ....====',
          '..#...nn .....nn. .#..====',
          '......nn .....nn. ....====',
          '......nn .....nn. ....====',
          '......nn .....nn. ....====',
          '......nn .....nn. ....====',
          '......nn .....nn. ....====',
          '......nn .....nn. ....====',
          '..#...nn .....nn. .#..====',
          '......rr .....yy. ....====',
          '......rr .....yy. ....====',
          '......nn .....nn. ....===='] }
    ]
  });
})();
