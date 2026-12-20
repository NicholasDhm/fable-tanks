(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const M = RY.ExpMods, X = () => RY.Sim, E = () => RY.Expedition;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const turn = (a, b, r) => { const d = wrap(b - a); return Math.abs(d) <= r ? b : a + Math.sign(d) * r; };
  const ease = (k) => k * k * (3 - 2 * k);

  // Bellows Ridge: wind. Wall bellows blow gusts across the room on a visible cycle (warn: the bellows fill and the socks lift; gust: the wind
  // pushes grounded tanks, bends shells and mortars, slides mines). Walls make a lee downwind of them. Pits are cliff edges: a tank pinned
  // against a downwind edge by a gust teeters and goes over.
  // Room field `bellows`: { cycle, warn, gust, first, k, src: [{ side: 'L'|'R'|'T'|'B', at, n, ph }], boss } (ticks; at/n in border cells).
  const WIND = {
    cycle: 480, warn: 90, gust: 210, first: 120, rampIn: 18, rampOut: 30,
    push: 0.8, air: 1.5, shell: 0.011, shellMax: 1.3, shellMin: 0.55, mine: 0.35, mortar: 0.45,
    lee: 120, fade: 40, step: 10, teeter: 40, decay: 3, touch: 2, press: 0.35, edge: 52, brace: 0.6,
    penHot: 12, penCold: 2, hot: 150
  };
  const DIR = { L: [1, 0], R: [-1, 0], T: [0, 1], B: [0, -1] };
  const SIDES = ['L', 'R', 'T', 'B'];
  const tileAt = (sim, x, y) => X().tileAt(sim, Math.floor(x / CELL), Math.floor(y / CELL));
  const isPit = (sim, x, y) => tileAt(sim, x, y) === TT.PIT;
  const inside = (x, y) => x >= CELL && x < W - CELL && y >= CELL && y < H - CELL;

  // ---------- the gust schedule ----------
  // state of source i at room tick T: s 'off' | 'lull' | 'warn' | 'gust', k the gust strength 0..1, w the warning progress, toGust ticks to the gust
  const OFF = { s: 'off', k: 0, w: 0, toGust: 1e9 };
  function srcState(st, i, T) {
    if (!st.on[i]) return OFF;
    const s = st.src[i], u = (T == null ? st.t : T) - st.t0 - st.first - s.ph;
    if (u < 0) return { s: 'lull', k: 0, w: 0, toGust: -u + st.warn };
    const m = u % st.cycle;
    if (m < st.warn) return { s: 'warn', k: 0, w: m / st.warn, toGust: st.warn - m };
    const g = m - st.warn;
    if (g < st.gust) return { s: 'gust', k: Math.min(1, g / WIND.rampIn, (st.gust - g) / WIND.rampOut), w: 1, toGust: 0, g };
    return { s: 'lull', k: 0, w: 0, toGust: st.cycle - m + st.warn };
  }
  // the winds blowing now: [{ dx, dy, k, src }] (src null for the storm)
  function refresh(sim, st) {
    const act = [];
    for (let i = 0; i < st.src.length; i++) {
      const q = srcState(st, i);
      if (q.s === 'gust' && q.k > 0) act.push({ dx: st.src[i].dx, dy: st.src[i].dy, k: q.k * st.k, src: st.src[i] });
    }
    if (st.storm && st.storm.k > 0) act.push({ dx: Math.cos(st.storm.a), dy: Math.sin(st.storm.a), k: st.storm.k, src: null });
    st.act = act;
  }
  const inBand = (s, x, y) => !s || (s.dy === 0 ? y >= s.lo && y < s.hi : x >= s.lo && x < s.hi);
  // 1 in the open wind, 0 in the lee of a wall within WIND.lee upwind (the boss hull counts too), fading back over WIND.fade
  function shelter(sim, st, x, y, dx, dy) {
    const hull = st.hull;
    for (let d = WIND.step; d <= WIND.lee + WIND.fade; d += WIND.step) {
      const px = x - dx * d, py = y - dy * d;
      if (!inside(px, py)) return 1;
      const v = tileAt(sim, px, py);
      if (v === TT.WALL || v === TT.BREAK || (hull && Math.hypot(px - hull.x, py - hull.y) < hull.r)) return d <= WIND.lee ? 0 : (d - WIND.lee) / WIND.fade;
    }
    return 1;
  }
  const scratch = { x: 0, y: 0 };
  function windAt(sim, st, x, y, out) {
    out = out || scratch; out.x = 0; out.y = 0;
    if (!st || !st.act.length) return out;
    for (const a of st.act) {
      if (!inBand(a.src, x, y)) continue;
      const sh = shelter(sim, st, x, y, a.dx, a.dy);
      if (sh <= 0) continue;
      out.x += a.dx * a.k * sh; out.y += a.dy * a.k * sh;
    }
    return out;
  }
  // is there a cliff edge (pit) within `reach` px downwind of (x, y), along the line or a tank's width beside it
  function pitDown(sim, x, y, dx, dy, reach, half) {
    const nx = -dy, ny = dx, h = half || 0;
    for (let d = 0; d <= reach; d += 8) {
      const bx = x + dx * d, by = y + dy * d;
      if (isPit(sim, bx, by) || (h && (isPit(sim, bx + nx * h, by + ny * h) || isPit(sim, bx - nx * h, by - ny * h)))) return true;
    }
    return false;
  }
  // a pit cell the tank touches on its downwind side: the unit vector toward it, or null
  function pressing(sim, t, wx, wy) {
    const l = Math.hypot(wx, wy); if (l < 1e-6) return null;
    const ux = wx / l, uy = wy / l, rr = t.r + WIND.touch;
    let best = null, bd = -1;
    for (let cy = Math.floor((t.y - rr) / CELL); cy <= Math.floor((t.y + rr) / CELL); cy++) for (let cx = Math.floor((t.x - rr) / CELL); cx <= Math.floor((t.x + rr) / CELL); cx++) {
      if (X().tileAt(sim, cx, cy) !== TT.PIT) continue;
      const px = clamp(t.x, cx * CELL, cx * CELL + CELL), py = clamp(t.y, cy * CELL, cy * CELL + CELL), d = Math.hypot(px - t.x, py - t.y);
      if (d > rr || d < 1e-6) continue;
      const dot = ((px - t.x) * ux + (py - t.y) * uy) / d;
      if (dot > WIND.press && dot > bd) { bd = dot; best = { x: (px - t.x) / d, y: (py - t.y) / d }; }
    }
    return best;
  }

  // a tank goes over the edge: enemies are lost, players lose a hit (a form that survives, or an invulnerable player, is set back on firm ground)
  function fall(sim, st, t, n) {
    ev(sim, 'expBellowsFall', { x: Math.round(t.x), y: Math.round(t.y), dx: n.x, dy: n.y, team: t.team, r: t.r, ty: t.type, hull: t.hull });
    st.falls++; t.bwTee = 0;
    if (t.team === 'e') { t.x += n.x * (t.r + 6); t.y += n.y * (t.r + 6); M.hurt(sim, t, { cause: -31 }); return; }
    M.hurt(sim, t, { cause: -31, shot: 'fall' + st.t });
    if (!t.alive) return;
    const bx = t.x - n.x * 34, by = t.y - n.y * 34, f = X().nearestFree(sim, bx, by);
    if (f) { t.x = f.x; t.y = f.y; X().resolveWalls(sim, t); }
    t.vx = t.vy = 0; t.iframes = Math.max(t.iframes, 40);
  }
  const airborne = (p) => (p.form === 'lumen' && p.hover && !p.dash) || (p.form === 'dragon' && p.dgFl > 0 && !p.dgExp);

  // ---------- AI: path costs near downwind edges ----------
  function edgePen(sim, st) {
    const hot = [];
    for (let i = 0; i < st.src.length; i++) { const q = srcState(st, i); if (q.s !== 'off') hot.push([st.src[i], q.s === 'gust' || q.toGust < WIND.hot]); }
    const sa = st.storm ? Math.round(st.storm.a / (TAU / 16)) : null;
    const key = hot.map((h) => h[1] ? 1 : 0).join('') + '|' + sa + '|' + st.sig;
    if (st.pen && st.pen.key === key) return st.pen.arr;
    const arr = new Float32Array(COLS * ROWS);
    const winds = hot.map(([s, h]) => [s.dx, s.dy, s, h ? WIND.penHot : WIND.penCold]);
    if (st.storm) winds.push([Math.cos(st.storm.a), Math.sin(st.storm.a), null, WIND.penHot]);
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.FLOOR) continue;
      const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
      for (const [dx, dy, s, w] of winds) if (inBand(s, x, y) && pitDown(sim, x, y, dx, dy, 34, 10) && shelter(sim, st, x, y, dx, dy) > 0.3) arr[cy * COLS + cx] += w;
    }
    st.pen = { key, arr };
    return arr;
  }
  const gridSig = (sim) => { let n = 0; for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) { const v = sim.grid[y][x]; if (v === TT.WALL || v === TT.BREAK) n += 1 + x * 3 + y * 101; } return n; };

  M.register({
    id: 'bellows', label: 'Wind', howto: ['Wind', 'bellows gust after the socks lift; walls give a lee; a gust can carry you over a cliff edge'],
    symbols: { w: 'wall' },

    parse(room, cells, err) {
      const cfg = room.bellows || {}, src = [];
      const num = (k, d, lo) => { const v = cfg[k] != null ? cfg[k] : d; if (!(v >= lo)) err(`${k} ${v} (at least ${lo})`); return v; };
      const cycle = num('cycle', WIND.cycle, 60), warn = num('warn', WIND.warn, 30), gust = num('gust', WIND.gust, 30);
      if (warn + gust > cycle) err(`warn + gust ${warn + gust} longer than the cycle ${cycle}`);
      for (const s of cfg.src || []) {
        if (!DIR[s.side]) { err(`source side ${s.side}`); continue; }
        const span = s.side === 'L' || s.side === 'R' ? ROWS : COLS, at = s.at != null ? s.at : 1, n = s.n != null ? s.n : span - 2;
        if (at < 1 || at + n > span - 1 || n < 1) err(`source ${s.side} at ${at} n ${n} outside the wall`);
        src.push({ side: s.side, at, n, ph: s.ph || 0 });
      }
      if (!room.boss && !src.length && cells.length) err('windbreaks but no bellows');
      return { cycle, warn, gust, first: cfg.first != null ? cfg.first : WIND.first, k: cfg.k || 1, src, boss: !!cfg.boss, breaks: cells.map((c) => [c.cx, c.cy]) };
    },
    room(sim, cfg) {
      const src = cfg.src.map((s) => {
        const [dx, dy] = DIR[s.side];
        return Object.assign({}, s, { dx, dy, lo: s.at * CELL, hi: (s.at + s.n) * CELL });
      });
      const st = { cfg, t: 0, t0: 0, first: cfg.first, cycle: cfg.cycle, warn: cfg.warn, gust: cfg.gust, k: cfg.k, src, on: src.map(() => !cfg.boss),
        storm: null, hull: null, act: [], falls: 0, tees: [], breaks: cfg.breaks, sig: gridSig(sim), pen: null };
      refresh(sim, st);
      return st;
    },

    // ---------- every tick ----------
    pre(sim, st) {
      st.t++;
      st.sig = gridSig(sim);
      const b = sim.exp.boss;
      if (b && b.mod === 'bellows') {
        // the anchored hull is a windbreak; in the storm a hit on the hull is only a clang (the winch is the weak point)
        st.hull = b.phase === 3 && b.state === 'fight' && !(b.trans > 0) ? { x: b.x, y: b.y, r: 34 } : null;
        if (b.tank && b.state === 'fight' && b.phase === 3 && !(b.trans > 0) && b.tank.hp < EX.BOSS_TANK_HP) { b.tank.hp = EX.BOSS_TANK_HP; ev(sim, 'expBellowsClang', { x: Math.round(b.x), y: Math.round(b.y) }); }
      }
      for (let i = 0; i < st.src.length; i++) {
        const q = srcState(st, i), p = srcState(st, i, st.t - 1);
        if (q.s === 'warn' && p.s !== 'warn') ev(sim, 'expBellowsWarn', { side: st.src[i].side, i });
        if (q.s === 'gust' && p.s !== 'gust') ev(sim, 'expBellowsGust', { side: st.src[i].side, i });
      }
      refresh(sim, st);
    },
    onShell(sim, st, s) {
      if (!st.act.length) return;
      const w = windAt(sim, st, s.x, s.y);
      if (Math.abs(w.x) + Math.abs(w.y) < 0.01) return;
      s.vx += w.x * WIND.shell; s.vy += w.y * WIND.shell;
      const v = Math.hypot(s.vx, s.vy), base = s.speed || v, k = clamp(v, base * WIND.shellMin, base * WIND.shellMax) / (v || 1);
      s.vx *= k; s.vy *= k;
    },
    post(sim, st) {
      st.tees.length = 0;
      for (const t of sim.tanks) if (t.bwTee > 0) t.bwTee = Math.max(0, t.bwTee - WIND.decay);
      if (!st.act.length) return;
      // flying and hovering forms ride the wind harder (pits do not matter to them); burrowed and submerged ones feel nothing
      for (const p of sim.players) {
        if (!p.alive || !airborne(p)) continue;
        const w = windAt(sim, st, p.x, p.y), k = WIND.push * WIND.air;
        if (p.form === 'dragon') { p.x = clamp(p.x + w.x * k, CELL + p.r, W - CELL - p.r); p.y = clamp(p.y + w.y * k, CELL + p.r, H - CELL - p.r); }
        else M.push(sim, p, w.x * k, w.y * k);
      }
      // mines slide and drop off edges; mortar shells drift (their markers move with them)
      for (const m of sim.mines) {
        if (!m.alive) continue;
        const w = windAt(sim, st, m.x, m.y);
        if (Math.abs(w.x) + Math.abs(w.y) < 0.02) continue;
        const nx = m.x + w.x * WIND.mine, ny = m.y + w.y * WIND.mine, v = tileAt(sim, nx, ny);
        if (v === TT.WALL || v === TT.BREAK || !inside(nx, ny)) continue;
        m.x = nx; m.y = ny;
        if (v === TT.PIT) { m.alive = false; ev(sim, 'expBellowsMine', { x: Math.round(m.x), y: Math.round(m.y) }); }
      }
      for (const m of sim.mortars) {
        if (!m.alive) continue;
        const w = windAt(sim, st, m.tx, m.ty);
        m.tx = clamp(m.tx + w.x * WIND.mortar, CELL + 4, W - CELL - 4); m.ty = clamp(m.ty + w.y * WIND.mortar, CELL + 4, H - CELL - 4);
      }
    },
    onTank(sim, st, t) {
      if (!st.act.length || t.def.speed === 0 || t.bossBody) return;
      const w = windAt(sim, st, t.x, t.y), l = Math.hypot(w.x, w.y);
      if (l < 0.02) return;
      M.push(sim, t, w.x * WIND.push, w.y * WIND.push);
      const n = t.alive && pressing(sim, t, w.x, w.y);
      if (!n) return;
      t.bwTee = (t.bwTee || 0) + WIND.decay + l;
      if (st.tees.length < 12) st.tees.push(t.x, t.y, n.x, n.y, t.bwTee / WIND.teeter);
      if (t.bwTee >= WIND.teeter) fall(sim, st, t, n);
    },
    // the Gale Baron's kite turns player shells
    shellStep(sim, st, s) {
      const b = sim.exp.boss;
      if (!b || b.mod !== 'bellows' || s.team !== 'p') return false;
      return kiteDeflect(sim, b, s);
    },
    beamStop(sim, st, x0, y0, x1, y1) {
      const b = sim.exp.boss, k = b && b.mod === 'bellows' && kiteSeg(b);
      if (!k) return null;
      return segCross(x0, y0, x1, y1, k.x0, k.y0, k.x1, k.y1);
    },

    // ---------- AI ----------
    penalty(sim, st, pen) { const a = edgePen(sim, st); for (let i = 0; i < a.length; i++) pen[i] += a[i]; },
    danger(sim, st, x, y, rad, soon) {
      for (let i = 0; i < st.src.length; i++) {
        const q = srcState(st, i), s = st.src[i];
        if (q.s === 'off' || (q.s !== 'gust' && q.toGust > soon) || !inBand(s, x, y)) continue;
        if (pitDown(sim, x, y, s.dx, s.dy, rad + WIND.edge, rad * 0.6) && shelter(sim, st, x, y, s.dx, s.dy) > 0.35) return true;
      }
      if (st.storm && st.storm.k > 0) {
        for (const a of [st.storm.a, st.storm.a + st.storm.rate * soon]) {
          const dx = Math.cos(a), dy = Math.sin(a);
          if (pitDown(sim, x, y, dx, dy, rad + WIND.edge, rad * 0.6) && shelter(sim, st, x, y, dx, dy) > 0.35) return true;
        }
      }
      return false;
    },
    aiAdjust(sim, st, t, cmd) {
      if (!st.act.length || t.bossBody) return;
      const w = windAt(sim, st, t.x, t.y), l = Math.hypot(w.x, w.y);
      if (l > 0.05) {
        // brace: lean into the wind, and straight upwind when a downwind edge is close
        const ux = w.x / l, uy = w.y / l;
        if (t.bwTee > 0 || pitDown(sim, t.x, t.y, ux, uy, t.r + 30, t.r * 0.6)) { cmd.mx = -ux; cmd.my = -uy; cmd.speed = 1; }
        else {
          const mx = cmd.mx - w.x * WIND.brace, my = cmd.my - w.y * WIND.brace, m = Math.hypot(mx, my);
          if (m > 1) { cmd.mx = mx / m; cmd.my = my / m; } else { cmd.mx = mx; cmd.my = my; }
          cmd.speed = Math.max(cmd.speed || 1, 0.8);
        }
      }
      // aim off for the crosswind (roughly), and lob mortars upwind of the target
      const p = RY.AI.target(sim, t), d = t.def;
      if (!p || !p.alive) return;
      if (cmd.mortar) {
        const q = windAt(sim, st, cmd.mortar.x, cmd.mortar.y, { x: 0, y: 0 });
        cmd.mortar.x -= q.x * WIND.mortar * C.MORTAR_FLIGHT * 0.8; cmd.mortar.y -= q.y * WIND.mortar * C.MORTAR_FLIGHT * 0.8;
        return;
      }
      if (d.fire === 'mortar' || !d.shellSpeed || !(t.ai && t.ai.los)) return;
      const dist = Math.hypot(p.x - t.x, p.y - t.y), direct = Math.atan2(p.y - t.y, p.x - t.x);
      if (dist < 60 || Math.abs(wrap(cmd.aim - direct)) > 0.25) return;
      const q = windAt(sim, st, (t.x + p.x) / 2, (t.y + p.y) / 2, { x: 0, y: 0 });
      const c = -q.x * Math.sin(direct) + q.y * Math.cos(direct), T = dist / d.shellSpeed, drift = 0.5 * WIND.shell * c * T * T * 0.9;
      if (Math.abs(drift) < 1) return;
      cmd.aim = wrap(cmd.aim - Math.atan2(drift, dist));
      if (!cmd.fire && t.cool <= 0 && t.grace <= 0 && !d.bank && Math.abs(wrap(cmd.aim - t.turret)) < 0.07) cmd.fire = true;
    },

    // ---------- co-op ----------
    pack(sim, st) {
      const on = st.on.reduce((a, v, i) => a | (v ? 1 << i : 0), 0);
      const out = [st.t, st.t0, st.first, on, st.storm ? Math.round(st.storm.a * 1000) : -99999, st.storm ? Math.round(st.storm.k * 100) : 0, st.hull ? Math.round(st.hull.x) : -1, st.hull ? Math.round(st.hull.y) : -1, st.falls];
      for (let i = 0; i < st.tees.length; i += 5) out.push(Math.round(st.tees[i]), Math.round(st.tees[i + 1]), Math.round(st.tees[i + 2] * 100), Math.round(st.tees[i + 3] * 100), Math.round(st.tees[i + 4] * 100));
      return out;
    },
    unpack(sim, st, a, b, k, span, n) {
      st.t = n[0]; st.t0 = n[1]; st.first = n[2];
      st.on = st.src.map((s, i) => !!(n[3] & (1 << i)));
      st.storm = n[4] === -99999 ? null : { a: n[4] / 1000, k: n[5] / 100, rate: 0 };
      if (st.storm && a && b && a[4] !== -99999 && b[4] !== -99999) st.storm.a = (a[4] + wrap(b[4] / 1000 - a[4] / 1000) * 1000 * k) / 1000;
      st.hull = n[6] >= 0 ? { x: n[6], y: n[7], r: 34 } : null;
      st.falls = n[8];
      st.tees = [];
      for (let i = 9; i + 4 < n.length; i += 5) st.tees.push(n[i], n[i + 1], n[i + 2] / 100, n[i + 3] / 100, n[i + 4] / 100);
      refresh(sim, st);
    },

    boss: null
  });

  // ================================================================ the Gale Baron
  // A sail-rigged boss tank (RY.TANKS.galebaron, a frozen sim tank the boss steers). Barrier 1: it runs before each gust along a lane,
  // firing broadsides, with two escorts; any hull hit counts. Barrier 2: moored at the east end behind a tethered kite shield that turns
  // player shells; the kite swings with the north and south gusts, so the hull opens on the windward side. Barrier 3: anchored mid-arena
  // in a storm whose wind turns steadily; mortar salvos land on marked circles; only the bow winch takes damage, while it hauls the anchor.
  const BB = {
    r: 28, lanes: [160, 320, 480], xl: 170, xr: 870, run: 3.2, slow: 0.7, lull: 0.9, turn: 0.06,
    moor: { x: 860, y: 320 }, wake: 90, anchors: [[520, 320], [440, 320], [520, 280], [600, 320], [520, 360]],
    ports: 30, side: 32, gun: 46, gunEvery: [120, 130, 150], gunWarn: 30, shell: 3.4, gunShell: 4.2,
    kite: { len: 88, half: 48, turn: 0.025, aim: 0.01, swing: 0.75, clamp: 0.95 }, flank: 110, flankEvery: 170,
    moorT: 300, crank: 24, cap: 2, haul: 140, mortarEvery: 170, winch: 44, winchR: 13, storm: { rate: 0.0045, k: 0.72 },
    escorts: [[['charger', 20, 3], ['skater', 20, 12]], [['lobber', 8, 3], ['tosser', 8, 12]]],
    dieT: 170
  };
  const STATES = ['dormant', 'wake', 'fight', 'dying', 'dead'], MODES = ['ride', 'retreat', 'kite', 'sail', 'storm'];
  const ST = (sim) => sim.exp.bellows;
  const players = (sim) => sim.players.filter((p) => p.alive);
  function nearest(sim, x, y) { let best = null, bd = 1e12; for (const p of players(sim)) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } } return best; }
  // the dominant source for the run: the one warning or gusting, else the next one due
  function lead(st) {
    let best = null;
    for (let i = 0; i < st.src.length; i++) {
      const q = srcState(st, i);
      if (q.s === 'off') continue;
      const rank = q.s === 'gust' ? -1 : q.toGust;
      if (!best || rank < best.rank) best = { rank, q, s: st.src[i] };
    }
    return best;
  }
  function kiteSeg(b) {
    if (b.mode !== 'kite' || b.state !== 'fight' || b.trans > 0 || !(b.kiteT >= 30)) return null;
    const cx = b.x + Math.cos(b.ka) * BB.kite.len, cy = b.y + Math.sin(b.ka) * BB.kite.len, px = -Math.sin(b.ka), py = Math.cos(b.ka);
    return { cx, cy, nx: Math.cos(b.ka), ny: Math.sin(b.ka), x0: cx - px * BB.kite.half, y0: cy - py * BB.kite.half, x1: cx + px * BB.kite.half, y1: cy + py * BB.kite.half };
  }
  function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
    const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
  }
  function kiteDeflect(sim, b, s) {
    const k = kiteSeg(b);
    if (!k || M.segDist(s.x, s.y, k.x0, k.y0, k.x1, k.y1) > 5 + (s.rad || 3)) return false;
    // the face toward the shell
    let nx = k.nx, ny = k.ny;
    if ((s.x - k.cx) * nx + (s.y - k.cy) * ny < 0) { nx = -nx; ny = -ny; }
    const dot = s.vx * nx + s.vy * ny;
    if (dot >= 0) return false;
    s.vx -= 2 * dot * nx; s.vy -= 2 * dot * ny;
    const off = M.segDist(s.x, s.y, k.x0, k.y0, k.x1, k.y1);
    s.x += nx * (7 + (s.rad || 3) - off); s.y += ny * (7 + (s.rad || 3) - off);
    s.deflected = (s.deflected || 0) + 1;
    b.kiteHit = 12;
    ev(sim, 'expBellowsKite', { x: Math.round(s.x), y: Math.round(s.y) });
    if (s.deflected > 3) s.alive = false;
    return true;
  }
  const winchAt = (b) => ({ x: b.x + Math.cos(b.hd) * BB.winch, y: b.y + Math.sin(b.hd) * BB.winch });
  function fireShell(sim, b, x, y, ang, speed, ric) {
    const t = b.tank;
    X().spawnShell(sim, { x, y, ang, speed, ric, owner: t ? t.id : -60, team: 'e', kind: 'basic' });
    ev(sim, 'fire', { id: t ? t.id : -60, team: 'e', kind: 'basic', x, y, ang });
  }
  // the deck gun aims at the nearest player, allowing for the wind on the way (roughly, as its gunners would)
  function gunAim(sim, b) {
    const p = nearest(sim, b.x, b.y);
    if (!p) return b.gun;
    const d = Math.hypot(p.x - b.x, p.y - b.y), a = Math.atan2(p.y - b.y, p.x - b.x), st = ST(sim);
    const q = windAt(sim, st, (b.x + p.x) / 2, (b.y + p.y) / 2, { x: 0, y: 0 }), c = -q.x * Math.sin(a) + q.y * Math.cos(a), T = d / BB.gunShell;
    return wrap(a - Math.atan2(0.5 * WIND.shell * c * T * T * 0.85, d));
  }
  function broadside(sim, b) {
    const ux = Math.cos(b.hd), uy = Math.sin(b.hd);
    for (const sg of [-1, 1]) for (const o of [-24, 0, 24]) {
      const a = b.hd + sg * Math.PI / 2, x = b.x + ux * o + Math.cos(a) * BB.side, y = b.y + uy * o + Math.sin(a) * BB.side;
      fireShell(sim, b, x, y, a, BB.shell, 0);
    }
    ev(sim, 'expBellowsBroadside', { x: Math.round(b.x), y: Math.round(b.y), hd: b.hd });
  }
  function spawnEscorts(sim, b, set) {
    for (const [type, cx, cy] of BB.escorts[set]) {
      const f = X().nearestFree(sim, (cx + 0.5) * CELL, (cy + 0.5) * CELL), t = X().addTank(sim, type, f.x, f.y, 'e');
      t.grace = 50; t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x); t.escort = 1;
      ev(sim, 'expBellowsEscort', { x: Math.round(t.x), y: Math.round(t.y) });
    }
  }
  function blowEscorts(sim, b) {
    for (const t of sim.tanks) {
      if (!t.alive || t.team !== 'e' || t.bossBody) continue;
      ev(sim, 'expBellowsBlown', { x: Math.round(t.x), y: Math.round(t.y), ty: t.type, r: t.r, hull: t.hull, dx: t.x < W / 2 ? -1 : 1, dy: 0 });
      t.alive = false;
    }
  }
  function setWind(sim, on, first) {
    const st = ST(sim);
    if (!st) return;
    st.on = st.src.map((s, i) => on.includes(i)); st.t0 = st.t; st.first = first;
    st.storm = null; st.pen = null;
    refresh(sim, st);
  }
  function syncTank(b, vx, vy) {
    const t = b.tank;
    if (!t) return;
    t.x = b.x; t.y = b.y; t.hull = b.hd; t.turret = b.gun; t.vx = vx || 0; t.vy = vy || 0; t.frozen = true; t.grace = Math.max(t.grace, 2);
  }

  const BOSS = {
    title: () => ({ name: 'The Gale Baron', sub: 'a land-ship under sail' }),
    wake: 50,
    at: { x: BB.moor.x, y: BB.moor.y },
    bar: { x0: 40, x1: W - 40 },
    phases: (cfg) => [{ hp: cfg.hp1 || 10, trans: 160 }, { hp: cfg.hp2 || 7, trans: 170 }, { hp: cfg.hp3 || 6 }],
    parse(cfg, err) { for (const k of ['hp1', 'hp2', 'hp3']) if (cfg[k] != null && !(cfg[k] > 0)) err(`${k} ${cfg[k]}`); },
    init(sim) {
      const b = { t: 0, clk: 0, wakeT: 0, x: BB.moor.x, y: BB.moor.y, hd: Math.PI, gun: Math.PI, sp: 0, mode: 'ride', started: false, vents: [],
        sail: 0, ports: 0, gunT: 0, glint: 0, ka: Math.PI, kb: Math.PI, kiteT: 0, kiteHit: 0, winch: false, haul: null, moorT: 0, ai: 0,
        mortarT: 60, flankT: 0, stun: 0, dieT: 0, hitT: 0, from: null, snap: null, rides: 0, hp: 0, lane: 1 };
      const t = M.bossTank(sim, b, 'galebaron', b.x, b.y);
      t.frozen = true; t.hull = t.turret = Math.PI;
      return b;
    },
    step(sim, b) {
      b.t++;
      if (b.hitT > 0) b.hitT--;
      if (b.kiteHit > 0) b.kiteHit--;
      if (b.state === 'dormant') { syncTank(b); return; }
      if (b.state === 'wake') { b.sail = Math.min(1, b.sail + 1 / 60); if (++b.wakeT >= BB.wake) b.state = 'fight'; syncTank(b); return; }
      if (b.state === 'dying') { dying(sim, b); return; }
      if (b.state !== 'fight') return;
      if (!b.started) { b.started = true; b.wakeT = BB.wake; spawnEscorts(sim, b, 0); setWind(sim, [0, 1], 60); }
      const dt = sim.foldK || 1;
      if (b.trans > 0) { transition(sim, b); return; }
      if (b.stun > 0) { b.stun -= dt; syncTank(b); return; }
      if (b.mode === 'ride') ride(sim, b, dt);
      else if (b.mode === 'kite') kite(sim, b, dt);
      else if (b.mode === 'storm') storm(sim, b, dt);
    },
    phaseEnd(sim, b, phase) {
      b.from = { x: b.x, y: b.y, hd: b.hd }; b.ports = 0; b.glint = 0; b.sp = 0; b.winch = false; b.haul = null;
      setWind(sim, [], 0);
      if (phase === 1) {
        b.mode = 'retreat'; b.to = { x: BB.moor.x, y: BB.moor.y, hd: Math.PI };
        blowEscorts(sim, b);
        ev(sim, 'expBellowsLuff', { x: Math.round(b.x), y: Math.round(b.y) });
      } else {
        const k = kiteSeg(Object.assign({}, b, { trans: 0, state: 'fight' }));
        b.snap = k ? { x: k.cx, y: k.cy, a: b.ka, t: 0 } : { x: b.x - 80, y: b.y, a: b.ka, t: 0 };
        b.mode = 'sail'; b.to = { x: BB.anchors[0][0], y: BB.anchors[0][1], hd: Math.PI };
        ev(sim, 'expBellowsSnap', { x: Math.round(b.snap.x), y: Math.round(b.snap.y), a: b.ka });
      }
    },
    phaseStart(sim, b, phase) {
      b.t = 0;
      if (phase === 2) {
        b.mode = 'kite'; b.kiteT = 0; b.ka = b.kb = Math.PI; b.gunT = 0; b.flankT = 0;
        spawnEscorts(sim, b, 1);
        setWind(sim, [2, 3], 60);
        ev(sim, 'expBellowsKiteUp', { x: Math.round(b.x), y: Math.round(b.y) });
      } else {
        b.mode = 'storm'; b.ai = 0; b.moorT = 0; b.mortarT = 90; b.gunT = 0;
        setWind(sim, [], 0);
        const st = ST(sim);
        if (st) { st.storm = { a: Math.PI / 2, rate: BB.storm.rate, k: BB.storm.k }; refresh(sim, st); }
        ev(sim, 'expBellowsAnchor', { x: Math.round(b.x), y: Math.round(b.y) });
      }
    },
    points(sim, b) {
      if (b.mode !== 'storm') return [];
      const w = winchAt(b);
      return [{ id: 'winch', x: w.x, y: w.y, r: BB.winchR, open: !!b.winch }];
    },
    damage: (kind, n) => (kind === 'tank' ? Math.min(n, 1) : 1),
    // the deck gun fires over the bow winch: only player shells strike it
    shellHit(sim, b, s, x, y, wall) {
      if (wall || s.team !== 'p' || b.state !== 'fight') return false;
      if (E().strike(sim, (pt) => M.ptDist(pt, s.x, s.y) < (s.rad || 3), 'shell') <= 0) return false;
      s.alive = false; ev(sim, 'shellHit', { x: s.x, y: s.y });
      return true;
    },
    // the winch takes at most BB.cap hits per haul, then jams shut until the next one
    hurt(sim, b, pt, dmg, kind) {
      if (b.haul && b.haul.hits >= BB.cap) return 0;
      b.hits = b.hits || {}; b.hits[kind] = (b.hits[kind] || 0) + 1;
      const n = E().hurtBoss(sim, b, Math.min(dmg, b.haul ? BB.cap - b.haul.hits : dmg), pt);
      if (b.haul && (b.haul.hits += n) >= BB.cap && b.state === 'fight') { b.winch = false; ev(sim, 'expBellowsJam', { x: Math.round(pt.x), y: Math.round(pt.y) }); }
      return n;
    },
    die(sim, b) {
      b.state = 'dying'; b.dieT = 0; b.winch = false; b.haul = null;
      const st = ST(sim);
      if (st) { st.storm = null; st.on = st.src.map(() => false); refresh(sim, st); }
      blowEscorts(sim, b);
      for (const m of sim.mortars) m.alive = false;
      ev(sim, 'expBellowsTear', { x: Math.round(b.x), y: Math.round(b.y), hd: b.hd });
    },
    affect(sim, b, what) { if (what === 'stun') b.stun = 70; },
    body: (sim, b, cx, cy) => b.mode === 'storm' && b.state === 'fight' && Math.hypot((cx + 0.5) * CELL - b.x, (cy + 0.5) * CELL - b.y) < 36,
    reach(sim, b, x, y, r, layer) {
      // the Baron's ram reaches a low-flying Dragon too
      if (layer !== 'air' || b.mode !== 'ride' || b.sp < 1.4 || b.state !== 'fight') return null;
      return Math.hypot(x - b.x, y - b.y) < BB.r + r + 6 ? 'ram' + b.rides : null;
    },
    penalty(sim, b, pen) {
      if (b.state !== 'fight') return;
      for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
        const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL;
        if (Math.hypot(x - b.x, y - b.y) < 70) pen[cy * COLS + cx] += 8;
        if (b.mode === 'ride' && Math.abs(y - b.y) < 44) pen[cy * COLS + cx] += 3;
      }
    },
    danger(sim, b, x, y, rad) {
      if (b.state !== 'fight' || b.mode !== 'ride') return false;
      const st = ST(sim), L = st && lead(st);
      if (!L || L.q.s === 'lull') return false;
      return Math.abs(y - b.y) < 36 + rad && (x - b.x) * L.s.dx > -20;
    },
    pack: (b) => [STATES.indexOf(b.state), b.t, Math.round(b.x), Math.round(b.y), Math.round(b.hd * 100), Math.round(b.gun * 100), Math.round(b.sail * 100), Math.round(b.sp * 10),
      MODES.indexOf(b.mode), Math.round(b.ka * 100), b.kiteT, b.winch ? 1 : 0, Math.round(b.ports), Math.round(b.glint), b.dieT, b.wakeT, b.hitT || 0, b.kiteHit || 0, b.hp,
      b.snap ? Math.round(b.snap.x) : -1, b.snap ? Math.round(b.snap.y) : -1, b.snap ? Math.round(b.snap.a * 100) : 0, b.snap ? b.snap.t : 0, b.haul ? Math.round(b.haul.k * 100) : -1, Math.round(b.stun)],
    unpack(b, a) {
      Object.assign(b, { state: STATES[a[0]], t: a[1], x: a[2], y: a[3], hd: a[4] / 100, gun: a[5] / 100, sail: a[6] / 100, sp: a[7] / 10, mode: MODES[a[8]], ka: a[9] / 100, kiteT: a[10],
        winch: !!a[11], ports: a[12], glint: a[13], dieT: a[14], wakeT: a[15], hitT: a[16], kiteHit: a[17], hp: a[18], stun: a[24] });
      b.snap = a[19] >= 0 ? { x: a[19], y: a[20], a: a[21] / 100, t: a[22] } : null;
      b.haul = a[23] >= 0 ? { k: a[23] / 100 } : null;
    }
  };

  // ---- barrier 1: running before the wind
  function ride(sim, b, dt) {
    const st = ST(sim), L = st && lead(st);
    let vx = 0, vy = 0;
    if (L && (L.q.s === 'warn' || L.q.s === 'gust')) {
      const want = L.s.dx > 0 ? 0 : Math.PI;
      b.hd = turn(b.hd, want, BB.turn * dt);
      b.sail = Math.min(1, b.sail + 0.03 * dt);
      if (L.q.s === 'gust') {
        const stop = L.s.dx > 0 ? BB.xr : BB.xl, aligned = Math.abs(wrap(b.hd - want)) < 0.3;
        const target = aligned && Math.abs(stop - b.x) > 2 ? BB.run * Math.max(0.35, L.q.k) : 0;
        b.sp += (target - b.sp) * 0.08 * dt;
        const nx = b.x + L.s.dx * b.sp * dt;
        vx = L.s.dx * b.sp;
        b.x = L.s.dx > 0 ? Math.min(stop, nx) : Math.max(stop, nx);
        if (L.q.g === 1) b.rides++;
        if ((L.q.g >= 40 && L.q.g < 41 + dt) || (L.q.g >= 130 && L.q.g < 131 + dt)) { if (b.sp > 1 && !b.ports) { b.ports = BB.ports; ev(sim, 'expBellowsPorts', { x: Math.round(b.x), y: Math.round(b.y) }); } }
      } else b.sp *= 0.9;
    } else {
      // the lull: slow; at either end it shifts to the lane of the nearest player, mid-run it creeps on
      b.sail = Math.max(0.15, b.sail - 0.02 * dt);
      const p = nearest(sim, b.x, b.y), atEnd = Math.abs(b.x - BB.xl) < 6 || Math.abs(b.x - BB.xr) < 6;
      b.sp *= 0.9;
      if (atEnd && p) {
        let lane = BB.lanes[0];
        for (const y of BB.lanes) if (Math.abs(y - p.y) < Math.abs(lane - p.y)) lane = y;
        if (Math.abs(lane - b.y) > 1) {
          const dir = Math.sign(lane - b.y);
          b.hd = turn(b.hd, dir * Math.PI / 2, BB.turn * dt);
          if (Math.abs(wrap(b.hd - dir * Math.PI / 2)) < 0.4) { b.y += dir * Math.min(BB.lull * dt, Math.abs(lane - b.y)); vy = dir * BB.lull; }
        }
      } else if (!atEnd) {
        const dir = Math.cos(b.hd) >= 0 ? 1 : -1, stop = dir > 0 ? BB.xr : BB.xl;
        b.x = dir > 0 ? Math.min(stop, b.x + BB.slow * dt) : Math.max(stop, b.x - BB.slow * dt); vx = dir * BB.slow;
      }
      deckGun(sim, b, dt, 0);
    }
    if (b.ports > 0 && (b.ports -= dt) <= 0) { b.ports = 0; broadside(sim, b); }
    // the ram: a fast hull runs over whoever is in its lane
    if (b.sp > 1.4) for (const p of players(sim)) {
      if (!M.grounded(p)) continue;
      const ux = Math.cos(b.hd), uy = Math.sin(b.hd);
      if (M.segDist(p.x, p.y, b.x - ux * 30, b.y - uy * 30, b.x + ux * 30, b.y + uy * 30) < 26 + p.r) M.hurt(sim, p, { cause: -32, shot: 'ram' + b.rides });
    }
    b.gun = turn(b.gun, b.glint > 0 ? b.gunWant : b.hd, 0.05 * dt);
    syncTank(b, vx, vy);
  }
  function deckGun(sim, b, dt, ph) {
    b.gunT += dt;
    const every = BB.gunEvery[ph];
    if (b.gunT >= every - BB.gunWarn && !b.glint) { b.glint = BB.gunWarn; b.gunWant = gunAim(sim, b); ev(sim, 'expBellowsGlint', { x: Math.round(b.x), y: Math.round(b.y) }); }
    if (b.glint > 0) {
      b.gunWant = turn(b.gunWant, gunAim(sim, b), 0.02 * dt);
      b.gun = turn(b.gun, b.gunWant, 0.08 * dt);
      if ((b.glint -= dt) <= 0) {
        b.glint = 0; b.gunT = 0;
        if (players(sim).length) fireShell(sim, b, b.x + Math.cos(b.gun) * BB.gun, b.y + Math.sin(b.gun) * BB.gun, b.gun, BB.gunShell, 1);
      }
    }
  }
  // ---- barrier 2: the kite shield
  function kite(sim, b, dt) {
    const st = ST(sim), p = nearest(sim, b.x, b.y);
    b.kiteT = Math.min(60, b.kiteT + dt);
    b.sail = Math.max(0.3, b.sail - 0.01 * dt);
    b.hd = turn(b.hd, Math.PI, 0.02 * dt);
    if (p) { const want = Math.PI + clamp(wrap(Math.atan2(p.y - b.y, p.x - b.x) - Math.PI), -BB.kite.clamp, BB.kite.clamp); b.kb = turn(b.kb, want, BB.kite.aim * dt); }
    let wx = 0, wy = 0;
    if (st) for (const a of st.act) { wx += a.dx * a.k; wy += a.dy * a.k; }
    const vx = Math.cos(b.kb) + wx * BB.kite.swing, vy = Math.sin(b.kb) + wy * BB.kite.swing;
    b.ka = turn(b.ka, Math.atan2(vy, vx), BB.kite.turn * dt);
    deckGun(sim, b, dt, 1);
    // a player on the flank draws a broadside (north and south of the moored hull)
    b.flankT += dt;
    const flank = players(sim).some((q) => Math.abs(q.x - b.x) < BB.flank && Math.abs(q.y - b.y) < 300);
    if (flank && b.flankT >= BB.flankEvery && !b.ports) { b.flankT = 0; b.ports = BB.ports; ev(sim, 'expBellowsPorts', { x: Math.round(b.x), y: Math.round(b.y) }); }
    if (b.ports > 0 && (b.ports -= dt) <= 0) { b.ports = 0; broadside(sim, b); }
    b.y = BB.moor.y + Math.sin(b.t * 0.03) * 3;
    syncTank(b);
  }
  // ---- barrier 3: the storm
  function storm(sim, b, dt) {
    const st = ST(sim);
    if (st && st.storm) { st.storm.a = wrap(st.storm.a + st.storm.rate * dt); st.storm.k = BB.storm.k * (0.85 + 0.15 * Math.sin(b.t * 0.021)); }
    b.sail = 0.2;
    if (!b.haul) {
      b.moorT += dt;
      if (b.moorT >= BB.moorT) {
        b.ai = (b.ai + 1) % BB.anchors.length;
        if (b.ai === 0) b.ai = 1;
        const [tx, ty] = BB.anchors[b.ai];
        b.haul = { x0: b.x, y0: b.y, x1: tx, y1: ty, k: 0, t: 0, hits: 0, want: Math.atan2(ty - b.y, tx - b.x) };
        b.winch = true; b.moorT = 0;
        ev(sim, 'expBellowsCrank', { x: Math.round(b.x), y: Math.round(b.y) });
      }
    } else {
      const h = b.haul;
      h.t += dt;
      b.hd = turn(b.hd, h.want, 0.07 * dt);
      if (h.t > BB.crank) {
        h.k = Math.min(1, (h.t - BB.crank) / BB.haul);
        const e = ease(h.k);
        b.x = h.x0 + (h.x1 - h.x0) * e; b.y = h.y0 + (h.y1 - h.y0) * e;
      }
      if (h.t >= BB.crank + BB.haul + 10) { b.haul = null; b.winch = false; ev(sim, 'expBellowsAnchor', { x: Math.round(b.x), y: Math.round(b.y) }); }
    }
    // mortar salvos on marked circles
    b.mortarT -= dt;
    if (b.mortarT <= 0 && b.tank) {
      b.mortarT = BB.mortarEvery;
      const n = b.hp <= Math.ceil(b.max / 2) ? 3 : 2;
      for (const p of players(sim)) for (let i = 0; i < n; i++) {
        const a = sim.rng() * TAU, d = i === 0 ? 0 : 50 + sim.rng() * 40;
        const tx = clamp(p.x + p.vx * 24 + Math.cos(a) * d, CELL + 4, W - CELL - 4), ty = clamp(p.y + p.vy * 24 + Math.sin(a) * d, CELL + 4, H - CELL - 4);
        sim.mortars.push({ x: b.x, y: b.y, tx, ty, t: 0, dur: C.MORTAR_FLIGHT, owner: b.tank.id, team: 'e', alive: true });
      }
      ev(sim, 'mortarLaunch', { x: b.x, y: b.y, tx: b.x, ty: b.y });
      ev(sim, 'expBellowsMortar', { x: Math.round(b.x), y: Math.round(b.y), n });
    }
    deckGun(sim, b, dt, 2);
    if (b.glint <= 0) b.gun = turn(b.gun, b.hd, 0.03 * dt);
    syncTank(b);
  }
  // ---- transitions: untouchable, the Baron reacts and moves to its next station
  function transition(sim, b) {
    const total = b.beats[b.phase - 1], k = 1 - b.trans / total, f = b.from, to = b.to;
    if (!f || !to) { syncTank(b); return; }
    const m = ease(clamp((k - 0.2) / 0.7, 0, 1));
    const nx = f.x + (to.x - f.x) * m, ny = f.y + (to.y - f.y) * m;
    if (Math.hypot(nx - b.x, ny - b.y) > 0.3 && k < 0.85) b.hd = turn(b.hd, Math.atan2(ny - b.y, nx - b.x), 0.08);
    else b.hd = turn(b.hd, to.hd, 0.05);
    b.x = nx; b.y = ny;
    if (b.mode === 'retreat') b.sail = Math.max(0.1, b.sail - 0.02);
    if (b.mode === 'sail') { b.sail = Math.min(0.6, b.sail + 0.02); if (b.snap) b.snap.t++; }
    syncTank(b);
  }
  function dying(sim, b) {
    b.dieT++;
    if (b.dieT === 60) ev(sim, 'expBellowsCapsize', { x: Math.round(b.x), y: Math.round(b.y), hd: b.hd });
    if (b.dieT >= BB.dieT) { b.state = 'dead'; ev(sim, 'expBellowsDown', { x: Math.round(b.x), y: Math.round(b.y) }); }
    syncTank(b);
  }

  M.get('bellows').boss = BOSS;
  RY.TANKS.galebaron = Object.assign({}, RY.TANKS.warden, { name: 'Gale Baron', r: BB.r, hp: 1, speed: 0, turn: 0, color: '#2f5f6b', dark: '#173640', boss: false, expBoss: true, move: 'static', maxMines: 0, maxShells: 99 });
  C.DANGER.galebaron = 2;

  RY.Bellows = { WIND, BB, srcState, windAt, shelter, refresh, pitDown, lead, kiteSeg, winchAt, inBand };

  // ================================================================ the expedition
  const R = (cycle, src, o) => Object.assign({ cycle, src }, o || {});
  RY.Rooms.add({
    id: 'bellows', name: 'Bellows Ridge', blurb: 'Gusts from the wall bellows push you toward the cliffs; ride the lee.', order: 60, mods: ['bellows'],
    palette: { floor: '#34535b', floor2: '#395a62', line: 'rgba(205,240,240,0.07)', wall: '#dccfb0', wallTop: '#f4ead2', wallSide: '#b3a482', brk: '#e0715a', brkTop: '#f2937b', brkSide: '#a3452f' },
    rooms: [
      { name: 'Windward Steps', exit: { side: 'R', at: 4, n: 3 }, bellows: R(480, [{ side: 'T' }], { first: 150 }), rows: [
        '........ ........ ........',
        '........ ........ ........',
        '..ww.... ........ ........',
        '........ ..ww.... ....S...',
        'P....... ........ ........',
        '........ ........ ..ww....',
        '....ww.. ........ ........',
        '........ ....D... ........',
        '........ ..ww.... ...ww...',
        '........ ........ ........',
        '........ ......oo o.......',
        'ooo..... ...ooooo oo....oo',
        'oooooooo oooooooo oooooooo',
        'oooooooo oooooooo oooooooo'] },
      { name: 'Kite Lines', exit: { side: 'R', at: 9, n: 3 }, bellows: R(600, [{ side: 'L', ph: 0 }, { side: 'R', ph: 300 }], { gust: 210, first: 120 }), rows: [
        '........ ...oo... ......oo',
        '........ ...oo... ......oo',
        '..ww.... ...oo... ..L...oo',
        '........ ........ ......oo',
        '........ ........ ....w.oo',
        '.....w.. ...ww... ....w..o',
        '.....w.. ........ ........',
        'o....... ..Z..... ....T...',
        'oo...... ........ ........',
        'oo..w... ...ww... ..w.....',
        'oo..w... ...oo... ..w.....',
        'oo...... ...oo... ......C.',
        'ooo..2.. ...oo... ........',
        'oooo.... ...oooo. ........'] },
      { name: 'Bellows Hall', sealed: true, exit: { side: 'R', at: 3, n: 3 }, bellows: R(660, [{ side: 'T', ph: 0 }, { side: 'R', ph: 220 }, { side: 'B', ph: 440 }], { gust: 180, first: 100 }), rows: [
        'oooooo.. ........ ..oooooo',
        'oo...... ...R.... ......oo',
        'o....... ........ ........',
        '...www.. ..oooo.. ..www...',
        '........ ..oooo.. ........',
        '..V..... ........ .....Z..',
        '.....w.. ........ ..w.....',
        '.....w.. ...4.... ..w.....',
        '........ ........ ........',
        '........ ..oooo.. ...B....',
        '...www.. ..oooo.. .www....',
        'o....C.. ........ .......o',
        'oo...... ........ ......oo',
        'oooooo.. oooooooo ..oooooo'] },
      { name: 'Cliff Run', exit: { side: 'B', at: 11, n: 3 }, gates: [{ w: 'T', at: 17, th: 2, ph: 150 }], bellows: R(660, [{ side: 'L', ph: 0 }, { side: 'T', at: 1, n: 16, ph: 330 }], { gust: 200, first: 90 }), rows: [
        '........ ........ ......oo',
        '........ ....H... ......oo',
        '..iii... ........ ......oo',
        '..iii... ..ww.... ...R..oo',
        '........ ........ ......oo',
        '....ww.. ........ .iii...o',
        '........ ...x.... .iii....',
        '..C..... ........ ........',
        '........ ..ww.... ..ww...L',
        'ooo..... ........ ........',
        'oooo..w. ....iii. ...Z..oo',
        'ooooo.w. ....iii. ...x..oo',
        'oooooo.. ........ .....ooo',
        'ooooooo. ........ ...ooooo'] },
      { name: 'The Gale Baron', boss: { mod: 'bellows' }, bellows: R(600, [{ side: 'L', ph: 300 }, { side: 'R', ph: 0 }, { side: 'T', at: 14, n: 10, ph: 0 }, { side: 'B', at: 14, n: 10, ph: 300 }], { gust: 220, boss: true }), rows: [
        'ooooooo. ........ .ooooooo',
        'o....... ........ .......o',
        '........ ........ ........',
        '........ ........ ........',
        '.....ww. ........ ww......',
        '.....ww. ........ ww......',
        'o....... ........ .......o',
        'o....... ........ .......o',
        '.....ww. ........ ww......',
        '.....ww. ........ ww......',
        '........ ........ ........',
        '........ ........ ........',
        'o..2.... ........ .......o',
        'oooooo.. ..oooo.. ..oooooo'] }
    ]
  });
})();
