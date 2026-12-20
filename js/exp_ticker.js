(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2, TT = C.TILE;
  const M = RY.ExpMods, X = () => RY.Sim, E = () => RY.Expedition;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (k) => k * k * (3 - 2 * k);
  const wrapPos = (a) => ((a % TAU) + TAU) % TAU;
  const wrapPi = (a) => wrapPos(a + Math.PI) - Math.PI;
  const key = (cx, cy) => cy * COLS + cx;
  const px = (c) => (c + 0.5) * CELL;
  const DEG = Math.PI / 180;

  // Ticker Yard: clock hands and turntables, and the chime that drives both.
  // A hand is a capsule from its hub (an `h` wall cell) to its tip, `w` px either side of the line; it sweeps at a constant rate,
  // blocks shells and beams, shoves tanks along and crushes one it cannot shove (against a wall or another hand).
  // A turntable carries whatever stands on it around its centre (position and heading). Every `period` ticks the yard chimes:
  // each hand jumps one step (30 degrees) in its own direction and turntables marked `rev` reverse.
  // Room field `ticker`: { hands: [{ at: [cx, cy], len (cells), speed (deg/s, + is clockwise), a0 (deg from twelve) }],
  //   tables: [{ at: [cx, cy], r (cells), speed (deg/s), rev }], chime (s), clock: [cx, cy] (border cell with the wall clock) }
  const TK = {
    w: 7, bossW: 9, step: Math.PI / 6, jump: 16, warn: 120, look: 70, crush: 3, chime: 600, tableAcc: 0.0008,
    pen: { arm: 40, sweep: 8, pinch: 36, chime: 14, scissor: 30 }, reach: 60, pinchArc: 92, flee: 50, hold: [0, 12, 24], holdLen: 280
  };
  const SYM = { h: 'wall', g: 'wall' };
  const RG_FACE = 800;

  // ---------- geometry ----------
  const tipOf = (h, a) => ({ x: h.hx + Math.cos(a) * h.len, y: h.hy + Math.sin(a) * h.len });
  const solidHand = (h) => !(h.lift > 0) && !h.fall;
  function capDist(h, a, x, y) { const t = tipOf(h, a); return M.segDist(x, y, h.hx, h.hy, t.x, t.y); }
  // the hand's angle `k` ticks from now: its own sweep plus a jump in flight or one the chime will start before then
  function angleAt(st, h, k) {
    const om = h.om * (h.k == null ? 1 : h.k);
    if (h.jump) { const left = Math.max(0, TK.jump - h.jump.t); return h.jump.a1 + om * Math.max(0, k - left); }
    let a = h.a + om * k;
    if (st.on && st.t <= k && !(h.lift > 0)) a += h.dir * TK.step * (h.steps || 1);
    return a;
  }
  // the ground the hand covers between now and `k` ticks from now holds (x, y) (within rad)
  function sweeps(st, h, x, y, rad, k) {
    const dx = x - h.hx, dy = y - h.hy, r = Math.hypot(dx, dy);
    if (r > h.len + rad + h.w || r < 1) return false;
    const span = (angleAt(st, h, k) - h.a) * h.dir, half = Math.asin(Math.min(1, (rad + h.w) / r));
    const d = wrapPos((Math.atan2(dy, dx) - h.a) * h.dir);
    return d <= Math.max(0, span) + half || d >= TAU - half;
  }
  function blockedNear(sim, st, x, y, r) {
    for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return true;
      if (sim.grid[cy][cx] === TT.FLOOR) continue;
      if (Math.hypot(x - clamp(x, cx * CELL, cx * CELL + CELL), y - clamp(y, cy * CELL, cy * CELL + CELL)) < r) return true;
    }
    return false;
  }
  // pinch cells of a hand turning in direction `dir`: floor the hand would shove a tank along into a wall before it slips past
  function pinchMap(sim, st, h, dir) {
    const out = new Set(), R = 14;
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.FLOOR) continue;
      const x = px(cx), y = px(cy), r = Math.hypot(x - h.hx, y - h.hy);
      if (r > h.len - 6 || r < CELL * 0.6) continue;
      const a0 = Math.atan2(y - h.hy, x - h.hx), da = 4 / r;
      for (let s = 0; s * 4 <= TK.pinchArc; s++) {
        const a = a0 + dir * da * s;
        if (blockedNear(sim, st, h.hx + Math.cos(a) * r, h.hy + Math.sin(a) * r, R)) { out.add(key(cx, cy)); break; }
      }
    }
    return out;
  }
  function pinchOf(sim, st, h) {
    const d = h.dir > 0 ? 'p' : 'n';
    if (!h.pinch) h.pinch = {};
    if (!h.pinch[d]) h.pinch[d] = pinchMap(sim, st, h, h.dir);
    return h.pinch[d];
  }
  // two hands on one hub: the gap from `h` (in its direction) to `g` and how fast it closes (rad per tick, negative = closing)
  // the gap from h round to g in h's direction, k ticks on; not wrapped, so a gap that closes reads <= 0
  function scissor(st, h, g, k) {
    return wrapPos((g.a - h.a) * h.dir) + ((angleAt(st, g, k) - g.a) - (angleAt(st, h, k) - h.a)) * h.dir;
  }
  function inScissor(st, h, g, x, y, rad, k) {
    const r = Math.hypot(x - h.hx, y - h.hy), lim = Math.min(h.len, g.len);
    if (r > lim + rad || r < 1) return false;
    const gap0 = wrapPos((g.a - h.a) * h.dir), d = wrapPos((Math.atan2(y - h.hy, x - h.hx) - h.a) * h.dir);
    if (d > gap0) return false;
    const gapK = scissor(st, h, g, k);
    if (!(gapK < gap0)) return false;
    return Math.max(0, gapK) * r < 2 * (rad + h.w) + 6;
  }

  function makeHand(id, d, o) {
    const om = (d.speed || 0) * DEG / 60;
    return Object.assign({ id, hx: d.hx, hy: d.hy, len: d.len, w: d.w || TK.w, a: d.a, om, dir: d.dir || Math.sign(om) || 1, k: 1, lift: 0, jump: null, steps: 1, boss: false, da: 0, pinch: null }, o || {});
  }
  function makeTable(id, d) {
    const om = (d.speed || 0) * DEG / 60;
    return { id, x: px(d.at[0]), y: px(d.at[1]), r: d.r * CELL, om, tw: om, rev: !!d.rev, rot: 0 };
  }

  // ---------- pushing and crushing ----------
  function nearest(h, x, y) {
    const t = tipOf(h, h.a), dx = t.x - h.hx, dy = t.y - h.hy, l = dx * dx + dy * dy;
    const k = l ? clamp(((x - h.hx) * dx + (y - h.hy) * dy) / l, 0, 1) : 0;
    return { x: h.hx + dx * k, y: h.hy + dy * k };
  }
  // out of one hand along the shortest way; with the centre on the line, the way the hand is going
  function shoveOut(h, t, extra) {
    const min = t.r + h.w, q = nearest(h, t.x, t.y);
    let nx = t.x - q.x, ny = t.y - q.y, d = Math.hypot(nx, ny);
    if (d >= min) return null;
    if (d < 1e-6) { const s = Math.sign(h.da) || h.dir; nx = -Math.sin(h.a) * s; ny = Math.cos(h.a) * s; d = 1; } else { nx /= d; ny /= d; }
    t.x = q.x + nx * (min + (extra || 0.05)); t.y = q.y + ny * (min + (extra || 0.05));
    return { q, nx, ny, min };
  }
  function wallOverlap(sim, t) {
    let worst = 0;
    for (let cy = Math.floor((t.y - t.r) / CELL); cy <= Math.floor((t.y + t.r) / CELL); cy++) for (let cx = Math.floor((t.x - t.r) / CELL); cx <= Math.floor((t.x + t.r) / CELL); cx++) {
      if (!(t.hover ? X().x.solidCell(sim, cx, cy) : X().blockCell(sim, cx, cy))) continue;
      const d = Math.hypot(t.x - clamp(t.x, cx * CELL, cx * CELL + CELL), t.y - clamp(t.y, cy * CELL, cy * CELL + CELL));
      worst = Math.max(worst, t.r - d);
    }
    return worst;
  }
  function handOverlap(st, t) {
    let worst = 0, who = null;
    for (const h of st.hands) {
      if (!solidHand(h)) continue;
      const o = t.r + h.w - capDist(h, h.a, t.x, t.y);
      if (o > worst) { worst = o; who = h; }
    }
    return { o: worst, h: who };
  }
  function crush(sim, st, t, h, how) {
    st.crushes++;
    ev(sim, 'expTickerCrush', { x: t.x, y: t.y, team: t.team, hand: h.id });
    if (t.team === 'p') {
      M.hurt(sim, t, { cause: -10, shot: 'tk' + h.id + '.' + Math.floor(sim.exp.clock / 45) });
      // a survivor (a form, a shield, invulnerable) is squeezed out behind the hand
      if (t.alive && how) { t.x = how.q.x - how.nx * (how.min + 1); t.y = how.q.y - how.ny * (how.min + 1); X().resolveWalls(sim, t); }
    } else { st.crushedE++; M.hurt(sim, t, { cause: -10 }); }
  }
  function pushTanks(sim, st) {
    for (const t of sim.tanks) {
      if (!t.alive || X().untouchable(t)) continue;
      let how = null, by = null;
      for (const h of st.hands) {
        if (!solidHand(h)) continue;
        const r = shoveOut(h, t);
        if (r) { how = r; by = h; }
      }
      if (!by) continue;
      X().resolveWalls(sim, t);
      if (wallOverlap(sim, t) > TK.crush || handOverlap(st, t).o > TK.crush) crush(sim, st, t, by, how);
    }
  }

  // ---------- the chime ----------
  function strike(sim, st) {
    st.n++; st.t = st.period;
    for (const h of st.hands) if (!(h.lift > 0) && !h.fall && h.steps > 0) h.jump = { a0: h.a, a1: h.a + h.dir * TK.step * h.steps, t: 0 };
    for (const tb of st.tables) if (tb.rev) tb.tw = -tb.tw;
    const c = st.clock;
    ev(sim, 'expTickerChime', { n: st.n, x: c ? px(c[0]) : W / 2, y: c ? px(c[1]) : 20 });
  }
  function turnHands(sim, st) {
    let moved = false;
    for (const h of st.hands) {
      const a0 = h.a;
      if (h.jump) {
        const j = h.jump;
        if (h.k !== 0) j.t++; h.a = j.a0 + (j.a1 - j.a0) * ease(Math.min(1, j.t / TK.jump));
        if (j.t >= TK.jump) { h.a = j.a1; h.jump = null; }
      } else h.a += h.om * (h.k == null ? 1 : h.k);
      if (Math.abs(h.a) > 40) { const w = wrapPos(h.a) - h.a; h.a += w; if (h.jump) { h.jump.a0 += w; h.jump.a1 += w; } }
      h.da = wrapPi(h.a - a0);
      if (h.da !== 0) moved = true;
    }
    return moved;
  }

  // ---------- AI ----------
  function danger(sim, st, x, y, rad, soon) {
    const hs = st.hands, cell = key(Math.floor(x / CELL), Math.floor(y / CELL));
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i];
      if (!solidHand(h)) continue;
      if (sweeps(st, h, x, y, rad, soon) && pinchOf(sim, st, h).has(cell)) return true;
      for (let j = 0; j < hs.length; j++) {
        const g = hs[j];
        if (j !== i && solidHand(g) && g.hx === h.hx && g.hy === h.hy && inScissor(st, h, g, x, y, rad, soon)) return true;
      }
    }
    return false;
  }
  function penalty(sim, st, pen) {
    for (const h of st.hands) {
      if (!solidHand(h)) continue;
      const om = Math.abs(h.om * (h.k == null ? 1 : h.k)), pin = pinchOf(sim, st, h);
      const c0 = Math.max(1, Math.floor((h.hx - h.len - 24) / CELL)), c1 = Math.min(COLS - 2, Math.floor((h.hx + h.len + 24) / CELL));
      const r0 = Math.max(1, Math.floor((h.hy - h.len - 24) / CELL)), r1 = Math.min(ROWS - 2, Math.floor((h.hy + h.len + 24) / CELL));
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
        const x = px(cx), y = px(cy), r = Math.hypot(x - h.hx, y - h.hy);
        if (r > h.len + 24 || r < 1) continue;
        const i = key(cx, cy), half = Math.asin(Math.min(1, (h.w + 20) / r)), d = wrapPos((Math.atan2(y - h.hy, x - h.hx) - h.a) * h.dir);
        if (d < half || d > TAU - half) { pen[i] += TK.pen.arm; continue; }
        const soonA = om * 90 + (st.on && st.t < 90 ? TK.step * h.steps : 0);
        if (d < soonA + half) pen[i] += TK.pen.sweep + (pin.has(i) ? TK.pen.pinch : 0) + (st.on && st.t < 90 ? TK.pen.chime : 0);
      }
    }
    for (let i = 0; i < st.hands.length; i++) for (let j = 0; j < st.hands.length; j++) {
      const h = st.hands[i], g = st.hands[j];
      if (i === j || !solidHand(h) || !solidHand(g) || g.hx !== h.hx || g.hy !== h.hy) continue;
      const lim = Math.min(h.len, g.len);
      for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) if (Math.hypot(px(cx) - h.hx, px(cy) - h.hy) < lim && inScissor(st, h, g, px(cx), px(cy), 16, 120)) pen[key(cx, cy)] += TK.pen.scissor;
    }
  }
  // a shot along `a` from t: does a hand sit across it now, or will it within the shell's flight
  function shotBlocked(sim, st, t, a) {
    const c = Math.cos(a), s = Math.sin(a);
    for (const h of st.hands) {
      if (!solidHand(h)) continue;
      if (Math.hypot(t.x - h.hx, t.y - h.hy) > h.len + TK.holdLen + 20) continue;
      for (const k of TK.hold) {
        const ak = angleAt(st, h, k), tip = tipOf(h, ak);
        for (let l = t.r + 8; l <= TK.holdLen; l += 12) if (M.segDist(t.x + c * l, t.y + s * l, h.hx, h.hy, tip.x, tip.y) < h.w + 4) return true;
      }
    }
    return false;
  }
  function aiAdjust(sim, st, t, cmd) {
    if (!st.hands.length) return;
    const ai = t.ai;
    if (danger(sim, st, t.x, t.y, t.r + 2, TK.flee)) {
      if (!ai.tkEsc || --ai.tkEscT <= 0) { ai.tkEsc = E().escapeStep(sim, t, TK.flee); ai.tkEscT = 6; }
      if (ai.tkEsc) { const dx = ai.tkEsc.x - t.x, dy = ai.tkEsc.y - t.y, l = Math.hypot(dx, dy) || 1; cmd.mx = dx / l; cmd.my = dy / l; cmd.speed = 1; }
    } else ai.tkEsc = null;
    if (cmd.fire && shotBlocked(sim, st, t, t.turret)) { cmd.fire = false; st.held++; }
  }

  // ---------- room data ----------
  function parse(room, cells, err, pr) {
    const cfg = room.ticker || {}, hubs = cells.filter((c) => c.ch === 'h'), gears = cells.filter((c) => c.ch === 'g');
    const isHub = (at) => Array.isArray(at) && hubs.some((c) => c.cx === at[0] && c.cy === at[1]);
    const hands = (cfg.hands || []).map((d, i) => {
      if (!isHub(d.at)) err(`hand ${i} is not on an h hub (${d.at})`);
      if (!(d.len >= 1.5 && d.len <= 7)) err(`hand ${i} len ${d.len} (1.5 to 7 cells)`);
      if (!(Math.abs(d.speed || 0) <= 60)) err(`hand ${i} speed ${d.speed} (at most 60 deg/s)`);
      return { hx: px(d.at ? d.at[0] : 1), hy: px(d.at ? d.at[1] : 1), len: (d.len || 2) * CELL, a: ((d.a0 || 0) - 90) * DEG, speed: d.speed || 0, w: d.w };
    });
    const tables = (cfg.tables || []).map((d, i) => {
      if (!Array.isArray(d.at) || pr.grid[d.at[1]] == null || pr.grid[d.at[1]][d.at[0]] !== TT.FLOOR) err(`table ${i} centre is not floor (${d.at})`);
      if (!(d.r >= 1 && d.r <= 3)) err(`table ${i} r ${d.r} (1 to 3 cells)`);
      return { at: d.at || [1, 1], r: d.r || 1, speed: d.speed || 0, rev: !!d.rev };
    });
    for (const c of hubs) {
      pr.proof[key(c.cx, c.cy)] = 1;
      if (!room.boss && !hands.some((q) => q.hx === px(c.cx) && q.hy === px(c.cy))) err(`hub at ${c.cx},${c.cy} has no hand`);
    }
    const chime = cfg.chime != null ? cfg.chime : TK.chime / 60;
    if (!(chime >= 3)) err(`chime ${chime} s (at least 3)`);
    const clock = cfg.clock || null;
    if (clock && !(clock[0] === 0 || clock[1] === 0 || clock[0] === COLS - 1 || clock[1] === ROWS - 1)) err(`clock ${clock} is not on the border`);
    return { hands, tables, period: Math.round(chime * 60), clock, hubs: hubs.map((c) => key(c.cx, c.cy)), gears: gears.map((c) => [c.cx, c.cy]) };
  }
  function room(sim, cfg) {
    const st = {
      hands: cfg.hands.map((d, i) => makeHand(i, d)), tables: cfg.tables.map((d, i) => makeTable(i, d)),
      period: cfg.period, t: cfg.period, n: 0, on: cfg.hands.length + cfg.tables.length > 0, clock: cfg.clock,
      hubs: new Set(cfg.hubs), gears: cfg.gears, crushes: 0, crushedE: 0, held: 0, nextId: cfg.hands.length
    };
    return st;
  }

  M.register({
    id: 'ticker', label: 'Clock hands', howto: ['Clock hands', 'sweep the floor and crush against walls; turntables turn you; the chime jumps them'],
    symbols: SYM, parse, room,

    pre(sim, st) {
      if (st.on && --st.t <= 0) strike(sim, st);
      for (const tb of st.tables) { tb.om += clamp(tb.tw - tb.om, -TK.tableAcc, TK.tableAcc); tb.rot += tb.om; }
      if (turnHands(sim, st)) pushTanks(sim, st);
    },
    // a shell the hand swept onto is caught under it
    onShell(sim, st, s) {
      for (const h of st.hands) if (solidHand(h) && capDist(h, h.a, s.x, s.y) < h.w - 1) { s.alive = false; ev(sim, 'expTickerSpark', { x: s.x, y: s.y }); return; }
    },
    onTank(sim, st, t) {
      for (const tb of st.tables) {
        if (!tb.om) continue;
        const dx = t.x - tb.x, dy = t.y - tb.y;
        if (dx * dx + dy * dy >= tb.r * tb.r) continue;
        const c = Math.cos(tb.om), s = Math.sin(tb.om);
        M.push(sim, t, tb.x + dx * c - dy * s - t.x, tb.y + dx * s + dy * c - t.y);
        t.hull += tb.om; t.turret += tb.om;
      }
    },
    post(sim, st) {
      if (!st.tables.length) return;
      for (const m of sim.mines) {
        if (!m.alive) continue;
        for (const tb of st.tables) {
          const dx = m.x - tb.x, dy = m.y - tb.y;
          if (!tb.om || dx * dx + dy * dy >= tb.r * tb.r) continue;
          const c = Math.cos(tb.om), s = Math.sin(tb.om);
          m.x = tb.x + dx * c - dy * s; m.y = tb.y + dx * s + dy * c;
        }
      }
    },
    idle: (sim, st) => !st.hands.some(solidHand),
    solid(sim, st, x, y) {
      for (const h of st.hands) if (solidHand(h) && capDist(h, h.a, x, y) < h.w) return true;
      return false;
    },
    overlap(sim, st, x, y, r) {
      for (const h of st.hands) if (solidHand(h) && capDist(h, h.a, x, y) < h.w + r) return true;
      return false;
    },
    collide(sim, st, t) {
      if (!t.alive || X().untouchable(t)) return;
      for (const h of st.hands) if (solidHand(h)) shoveOut(h, t);
    },
    eject(sim, st, t) {
      let n = 0;
      for (const h of st.hands) if (solidHand(h) && shoveOut(h, t, 1)) n++;
      if (n) X().resolveWalls(sim, t);
    },
    under: (sim, st, cx, cy) => st.hubs.has(key(cx, cy)),
    beamStop(sim, st, x0, y0, x1, y1) {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6), cased = sim.exp.boss && sim.exp.boss.mod === 'ticker';
      for (let i = 1; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n;
        if (st.hubs.has(key(Math.floor(x / CELL), Math.floor(y / CELL))) || (cased && x >= RG_FACE)) return (i - 1) / n;
        for (const h of st.hands) if (solidHand(h) && capDist(h, h.a, x, y) < h.w) return (i - 1) / n;
      }
      return null;
    },
    // the great hands of the Regulator stand tall enough to strike a flying form; the yard's hands pass under it
    reach(sim, st, x, y, r, layer, ahead) {
      if (layer !== 'air') return null;
      for (const h of st.hands) if (h.boss && solidHand(h) && capDist(h, angleAt(st, h, ahead), x, y) < h.w + r) return 'tkh' + h.id + '.' + Math.floor((sim.exp.clock + ahead) / TK.reach);
      return null;
    },
    penalty, danger, aiAdjust,

    pack(sim, st) {
      const a = [st.t, st.period, st.n, st.on ? 1 : 0, st.hands.length];
      for (const h of st.hands) a.push(Math.round(h.hx), Math.round(h.hy), Math.round(h.len), Math.round(wrapPos(h.a) * 1000), Math.round((h.lift || 0) * 100), (h.boss ? 1 : 0) + (h.dir > 0 ? 2 : 0) + (h.fall ? 4 : 0) + h.w * 8, Math.round(h.om * h.k * 1e5), h.steps, h.id);
      a.push(st.tables.length);
      for (const tb of st.tables) a.push(Math.round(wrapPos(tb.rot) * 1000), Math.round(tb.om * 1e5), Math.round(tb.tw * 1e5));
      return a;
    },
    unpack(sim, st, a, b, k, span, n) {
      st.t = n[0]; st.period = n[1]; st.n = n[2]; st.on = !!n[3];
      const nh = n[4], hb = b && b[4] === nh ? b : null, ha = a[4] === nh ? a : n;
      if (st.hands.length !== nh) st.hands.length = 0;
      for (let i = 0; i < nh; i++) {
        const o = 5 + i * 9, f = n[o + 5];
        let h = st.hands[i];
        if (!h || h.id !== n[o + 8] || h.hx !== n[o] || h.hy !== n[o + 1] || h.len !== n[o + 2]) h = st.hands[i] = makeHand(n[o + 8], { hx: n[o], hy: n[o + 1], len: n[o + 2], a: 0 });
        const a0 = ha[o + 3] / 1000, a1 = hb ? hb[o + 3] / 1000 : a0;
        h.a = a0 + wrapPi(a1 - a0) * k;
        h.lift = (ha[o + 4] + ((hb ? hb[o + 4] : ha[o + 4]) - ha[o + 4]) * k) / 100;
        h.boss = !!(f & 1); h.dir = f & 2 ? 1 : -1; h.fall = !!(f & 4); h.w = f >> 3; h.om = n[o + 6] / 1e5; h.k = 1; h.steps = n[o + 7];
      }
      const t0 = 5 + nh * 9, nt = n[t0];
      for (let i = 0; i < nt && i < st.tables.length; i++) {
        const o = t0 + 1 + i * 3, tb = st.tables[i], r0 = (a[o] != null ? a[o] : n[o]) / 1000, r1 = (b && b[o] != null ? b[o] : n[o]) / 1000;
        tb.rot = r0 + wrapPi(r1 - r0) * k; tb.om = n[o + 1] / 1e5; tb.tw = n[o + 2] / 1e5;
      }
    },
    apply() {},

    boss: null
  });

  // ---------- The Regulator ----------
  // A great clock filling the right of the boss room (cols 20-24). Barrier 1: one long minute hand from the arena's hub, the numerals it
  // passes fire bolts; the pendulum bob behind the case doors is the weak point, the doors open on each chime.
  // Barrier 2: the doors slam, the hand lifts and rewinds to twelve, a second faster hand turning the other way joins it; the gaps between
  // the hands are the safe ground, a cuckoo hatch releases a tank on each chime; the escapement wheel beside the face is open between ticks.
  // Barrier 3: overwound: the turntables start and reverse on every chime, the hands speed up and skip two steps, the pendulum swings free
  // across the lower arena and is itself the weak point.
  const RG = {
    hub: [10, 7], face: 800, len1: 216, len2: 164, om1: 0.0058, om2: -0.0118, fast3: 1.6,
    period: [540, 480, 420], doorOpen: 250, doorRate: 1 / 12,
    nums: 240, numWarn: 0.42, bolt: { speed: 3.7, ric: 0 },
    pend: { x: 420, y: 40, len: 440, amp: 0.86, per: 300, r: 24 },
    window: { x0: 792, y0: 392, x1: 806, y1: 552 }, esc: { x: 806, y: 300, r: 20 }, tick: 60, lock: 20,
    hatch: { x: 779, y: 100, warn: 54 }, cuckoo: ['skater', 'hound', 'rattler', 'janus'], maxFoes: 2,
    tables: 0.0115, die: 280, wake: 90
  };
  const BOSS_OWNER = () => (RY.Hazards ? RY.Hazards.BOSS_OWNER : -7);
  const HUB = { x: px(RG.hub[0]), y: px(RG.hub[1]) };
  const STATES = ['dormant', 'wake', 'fight', 'dying', 'dead'];
  const tk = (sim) => sim.exp.ticker;
  const pendAng = (ph) => Math.PI / 2 + RG.pend.amp * Math.sin(ph);
  function bobAt(b, dph) {
    const a = pendAng(b.ph + (dph || 0));
    return { x: RG.pend.x + Math.cos(a) * RG.pend.len, y: RG.pend.y + Math.sin(a) * RG.pend.len };
  }
  // one bite per tick: a hit locks the wheel until the next tick
  const escOpen = (b) => b.t % RG.tick >= RG.lock && b.escHit !== Math.floor(b.t / RG.tick);
  const numAng = (i) => -Math.PI / 2 + i * TAU / 12;
  const numPos = (i) => ({ x: HUB.x + Math.cos(numAng(i)) * RG.nums, y: HUB.y + Math.sin(numAng(i)) * RG.nums });
  function aim(sim, b) {
    const l = sim.players.filter((q) => q.alive);
    if (!l.length) return sim.player;
    return l.length < 2 ? l[0] : l[(b.aimN = (b.aimN || 0) + 1) % l.length];
  }
  function bolt(sim, b, i) {
    const p = numPos(i), q = aim(sim, b);
    const ang = Math.atan2(q.y + (q.vy || 0) * 14 - p.y, q.x + (q.vx || 0) * 14 - p.x);
    X().spawnShell(sim, { x: p.x, y: p.y, ang, speed: RG.bolt.speed, ric: RG.bolt.ric, owner: BOSS_OWNER(), team: 'e' });
    ev(sim, 'expTickerBolt', { x: p.x, y: p.y, i, ang });
  }
  function bossHands(sim) { return tk(sim).hands.filter((h) => h.boss); }
  function cuckoo(sim, b) {
    const live = sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.bossBody).length;
    if (live >= RG.maxFoes) return;
    const type = RG.cuckoo[b.cuckooN++ % RG.cuckoo.length];
    const t = X().addTank(sim, type, RG.hatch.x, RG.hatch.y, 'e');
    t.grace = 50; t.hull = t.turret = Math.PI; t.vx = -1.6;
    ev(sim, 'expTickerCuckoo', { x: RG.hatch.x + 14, y: RG.hatch.y, type });
  }
  function pendHurt(sim, b) {
    const q = bobAt(b), key = 'tkb' + Math.floor(b.t / 40);
    for (const t of sim.tanks) {
      if (!t.alive || !M.grounded(t) || Math.hypot(t.x - q.x, t.y - q.y) >= RG.pend.r + t.r) continue;
      if (t.team === 'p') { if (M.hurt(sim, t, { cause: -10, shot: key })) ev(sim, 'expTickerBob', { x: t.x, y: t.y }); }
      else M.hurt(sim, t, { cause: -10 });
    }
  }

  const BOSS = {
    title: () => ({ name: 'The Regulator', sub: 'great clock of the counting yard' }),
    label: () => 'THE REGULATOR',
    wake: 40, at: { x: RG.face, y: 300 }, bar: { x0: 40, x1: RG.face },
    phases: (cfg) => [{ hp: cfg.hp1 || 7, trans: 170 }, { hp: cfg.hp2 || 8, trans: 190 }, { hp: cfg.hp3 || 8 }],
    parse(cfg, err, pr) {
      for (const k of ['hp1', 'hp2', 'hp3']) if (cfg[k] != null && !(cfg[k] > 0)) err(`${k} ${cfg[k]}`);
      const c = pr && pr.cells && pr.cells.ticker;
      if (pr && !(c && c.some((q) => q.ch === 'h' && q.cx === RG.hub[0] && q.cy === RG.hub[1]))) err(`no h hub at ${RG.hub}`);
      if (pr) for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 20; cx < COLS - 1; cx++) if (pr.grid[cy][cx] !== TT.WALL) { err(`the case (columns 20-24) must be wall at ${cx},${cy}`); return; }
    },
    init(sim) {
      const st = tk(sim);
      st.on = false; st.period = RG.period[0]; st.t = st.period; st.clock = null;
      for (const tb of st.tables) { tb.om = tb.tw = 0; tb.rev = true; }
      const h = makeHand(st.nextId++, { hx: HUB.x, hy: HUB.y, len: RG.len1, a: -Math.PI / 2, w: TK.bossW }, { boss: true, lift: 1, om: 0, dir: 1, role: 'minute' });
      st.hands.push(h);
      return { t: 0, wakeT: 0, hitT: 0, x: RG.face, y: 300, doors: 0, doorT: 0, lastN: 0, ph: 0, free: 0, stun: 0, hatch: 0, hatchT: 0, cuckooN: 0, dieT: 0, aimN: 0, rew: null, prevA: -Math.PI / 2, crack: 0 };
    },
    step(sim, b) {
      const st = tk(sim), fk = sim.foldK || 1, hs = bossHands(sim);
      b.t++;
      if (b.hitT > 0) b.hitT--;
      if (b.state === 'wake') {
        b.wakeT++;
        for (const h of hs) h.lift = Math.max(0, 1 - Math.max(0, b.wakeT - 30) / 50);
        if (b.wakeT >= RG.wake) { b.state = 'fight'; st.on = true; st.t = st.period; b.lastN = st.n; for (const h of hs) { h.lift = 0; h.om = RG.om1; } }
        return;
      }
      if (b.state === 'dying') { dying(sim, b, st); return; }
      if (b.state !== 'fight') return;
      const k = b.stun > 0 ? 0 : fk;
      if (b.stun > 0) { b.stun--; if (st.on) st.t++; }
      for (const h of hs) h.k = k;
      // the doors follow their timer; in barrier 3 they stand open
      const want = b.phase === 3 ? 1 : b.doorT > 0 ? 1 : 0;
      if (b.doorT > 0 && !(b.trans > 0)) { b.doorT--; if (b.doorT === 0) ev(sim, 'expTickerDoors', { open: false, x: RG.face, y: 470 }); }
      b.doors = clamp(b.doors + Math.sign(want - b.doors) * RG.doorRate * (b.trans > 0 && b.phase === 1 ? 3 : 1), 0, 1);
      if (b.phase === 3 || b.free > 0) { b.ph += TAU / RG.pend.per * k; }
      else b.ph += TAU / 150;
      if (b.trans > 0) { transition(sim, b, st, hs); b.lastN = st.n; return; }
      const chimed = st.n !== b.lastN;
      b.lastN = st.n;
      if (b.phase === 1) {
        if (chimed) { b.doorT = RG.doorOpen; ev(sim, 'expTickerDoors', { open: true, x: RG.face, y: 470 }); }
        // a numeral the minute hand passes fires
        const h = hs[0];
        if (h) {
          for (let i = 0; i < 12; i++) {
            const d0 = wrapPos(numAng(i) - b.prevA), d1 = wrapPos(numAng(i) - h.a);
            if (d0 < Math.PI && d1 > Math.PI && d0 > 0) bolt(sim, b, i);
          }
          b.prevA = h.a;
        }
      } else {
        if (chimed) { b.hatchT = RG.hatch.warn; ev(sim, 'expTickerHatch', { x: RG.face, y: RG.hatch.y }); }
        if (b.hatchT > 0 && --b.hatchT === 0) cuckoo(sim, b);
        if (b.phase === 2 && b.t % RG.tick === 0) ev(sim, 'expTickerTick', { x: RG.esc.x, y: RG.esc.y });
        if (b.phase === 2 && b.hp < b.lastHp) b.escHit = Math.floor(b.t / RG.tick);
        b.lastHp = b.hp;
        if (b.phase === 3) pendHurt(sim, b);
      }
      b.hatch = clamp(b.hatch + (b.hatchT > 0 ? 0.06 : -0.04), 0, 1);
    },
    phaseEnd(sim, b, phase) {
      const st = tk(sim), hs = bossHands(sim);
      st.on = false; b.doorT = 0; b.hatchT = 0; b.stun = 0;
      sim.shells = sim.shells.filter((s) => s.owner !== BOSS_OWNER());
      b.rew = { n: b.trans, hands: hs.map((h) => ({ h, a0: h.a })) };
      for (const h of hs) { h.jump = null; h.om = 0; }
      ev(sim, phase === 1 ? 'expTickerSlam' : 'expTickerOverwind', { x: RG.face, y: 300, phase });
    },
    phaseStart(sim, b, phase) {
      const st = tk(sim);
      let hs = bossHands(sim);
      b.rew = null;
      st.on = true; st.period = RG.period[phase - 1]; st.t = st.period; b.lastN = st.n;
      if (phase === 2) {
        hs[0].a = -Math.PI / 2; hs[0].om = RG.om1; hs[0].dir = 1;
        if (hs.length < 2) st.hands.push(makeHand(st.nextId++, { hx: HUB.x, hy: HUB.y, len: RG.len2, a: -Math.PI / 2, w: TK.bossW }, { boss: true, om: 0, dir: -1, role: 'second' }));
        hs = bossHands(sim);
        hs[1].a = -Math.PI / 2; hs[1].om = RG.om2; hs[1].dir = -1;
      } else {
        hs[0].om = RG.om1 * RG.fast3; hs[1].om = RG.om2 * RG.fast3;
        for (const tb of st.tables) { tb.tw = (tb.id % 2 ? -1 : 1) * RG.tables; tb.rev = true; }
        b.free = 1;
      }
      for (const h of hs) { h.lift = 0; h.pinch = null; h.steps = phase === 3 ? 2 : 1; }
      for (const t of sim.tanks) if (t.alive) E().eject(sim, t);
    },
    points(sim, b) {
      if (b.phase === 1) return [{ id: 1, rect: RG.window, x: (RG.window.x0 + RG.window.x1) / 2, y: (RG.window.y0 + RG.window.y1) / 2, r: 0, open: b.doors > 0.8 }];
      if (b.phase === 2) return [{ id: 2, x: RG.esc.x, y: RG.esc.y, r: RG.esc.r, open: escOpen(b) }];
      const q = bobAt(b);
      return [{ id: 3, x: q.x, y: q.y, r: RG.pend.r, open: b.free >= 1 }];
    },
    damage: (kind, n) => (kind === 'stun' ? 0 : kind === 'blast' ? 2 : 1),
    die(sim, b) {
      const st = tk(sim);
      b.state = 'dying'; b.dieT = 0; st.on = false;
      sim.shells = sim.shells.filter((s) => s.owner !== BOSS_OWNER());
      for (const t of sim.tanks) if (t.alive && t.team === 'e') { t.iframes = 0; X().damageTank(sim, t, 99); }
      for (const h of bossHands(sim)) { h.jump = null; h.spin = (h.dir > 0 ? 1 : -1) * 0.32; h.lift = 0.2; }
      for (const tb of st.tables) tb.tw = 0;
      ev(sim, 'expTickerSpring', { x: RG.face + 100, y: 300 });
    },
    // the Bellow stalls the escapement: hands and pendulum stop for a moment
    affect(sim, b, what) { if (what === 'stun') { b.stun = 75; ev(sim, 'expTickerStall', { x: RG.face, y: 300 }); } },
    body: (sim, b, cx, cy) => cx >= 20 && cx < COLS - 1 && cy >= 1 && cy < ROWS - 1,
    reach(sim, b, x, y, r, layer, ahead) {
      if (layer !== 'air' || b.phase !== 3 || !(b.free >= 1) || b.state !== 'fight' || b.trans > 0) return null;
      const q = bobAt(b, TAU / RG.pend.per * (ahead || 0));
      return Math.hypot(q.x - x, q.y - y) < RG.pend.r + r ? 'tkb' + Math.floor(b.t / 40) : null;
    },
    penalty(sim, b, pen) {
      if (b.phase !== 3 || b.state !== 'fight') return;
      for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < 20; cx++) {
        const x = px(cx), y = px(cy), d = Math.hypot(x - RG.pend.x, y - RG.pend.y), a = Math.atan2(y - RG.pend.y, x - RG.pend.x) - Math.PI / 2;
        if (Math.abs(d - RG.pend.len) < RG.pend.r + 24 && Math.abs(a) < RG.pend.amp + 0.08) pen[key(cx, cy)] += 22;
      }
    },
    danger(sim, b, x, y, rad, soon) {
      if (b.phase !== 3 || b.state !== 'fight' || !(b.free >= 1)) return false;
      for (let k = 0; k <= soon; k += 4) { const q = bobAt(b, TAU / RG.pend.per * k); if (Math.hypot(q.x - x, q.y - y) < RG.pend.r + rad) return true; }
      return false;
    },
    pack: (b) => [STATES.indexOf(b.state), b.t, b.hp, b.wakeT, Math.round(b.doors * 100), b.doorT, Math.round(wrapPos(b.ph) * 1000), Math.round(b.free * 100), b.stun, b.hitT || 0, b.dieT, Math.round(b.hatch * 100), b.hatchT, b.cuckooN],
    unpack(b, a) {
      Object.assign(b, { state: STATES[a[0]], t: a[1], hp: a[2], wakeT: a[3], doors: a[4] / 100, doorT: a[5], ph: a[6] / 1000, free: a[7] / 100, stun: a[8], hitT: a[9], dieT: a[10], hatch: a[11] / 100, hatchT: a[12], cuckooN: a[13] });
    },
    apply() {}
  };

  // the beat between barriers: hands lift off the dial, spin back to twelve (barrier 2) or wind up (barrier 3), then settle
  function transition(sim, b, st, hs) {
    const R = b.rew, n = R ? R.n : 1, u = 1 - b.trans / n;
    const lift = u < 0.18 ? u / 0.18 : u > 0.8 ? Math.max(0, (1 - u) / 0.2) : 1;
    if (b.phase === 1) {
      // rewind: back to twelve, the long way round against the sweep
      for (const r of R ? R.hands : []) {
        const back = wrapPos(r.a0 + Math.PI / 2) + TAU;
        r.h.lift = lift; r.h.a = r.a0 - back * ease(clamp((u - 0.15) / 0.6, 0, 1));
      }
      if (u > 0.62 && hs.length < 2) {
        const h2 = makeHand(st.nextId++, { hx: HUB.x, hy: HUB.y, len: RG.len2, a: -Math.PI / 2, w: TK.bossW }, { boss: true, lift: 1, om: 0, dir: -1, role: 'second' });
        st.hands.push(h2); ev(sim, 'expTickerSecond', { x: HUB.x, y: HUB.y });
      }
      for (const h of hs) if (h.role === 'second') h.lift = lift;
    } else {
      // overwind: the hands whirl forward, the pendulum tears loose and drops out of the case
      for (const r of R ? R.hands : []) { r.h.lift = lift; r.h.a = r.a0 + r.h.dir * TAU * 2 * ease(clamp((u - 0.1) / 0.75, 0, 1)); }
      b.free = ease(clamp((u - 0.3) / 0.6, 0, 1));
      if (Math.abs(u - 0.3) < 0.5 / n) ev(sim, 'expTickerTear', { x: RG.face + 100, y: 460 });
    }
  }

  function dying(sim, b, st) {
    const d = ++b.dieT, hs = bossHands(sim);
    for (const h of hs) {
      if (h.fall) { h.fall = Math.min(1, h.fall + 1 / 24); continue; }
      h.a += h.spin; h.spin *= 0.985; h.lift = Math.min(1, h.lift + 0.02);
      if (d === 110 + h.id % 2 * 22) { h.fall = 0.01; ev(sim, 'expTickerFall', { x: h.hx + Math.cos(h.a) * h.len * 0.5, y: h.hy + Math.sin(h.a) * h.len * 0.5 }); }
    }
    b.ph += TAU / RG.pend.per * Math.max(0, 1 - d / 150);
    if (d === 60 || d === 150) ev(sim, 'expTickerBurst', { x: RG.face + 100, y: d === 60 ? 190 : 450 });
    if (d === 200) ev(sim, 'expTickerCollapse', { x: RG.face + 100, y: 320 });
    if (d >= RG.die) b.state = 'dead';
  }

  M.get('ticker').boss = BOSS;

  RY.Ticker = { TK, RG, angleAt, scissor, sweeps, pinchOf, inScissor, capDist, tipOf, solidHand, danger, strike, makeHand, shotBlocked, bobAt, escOpen, numPos, numAng, HUB, wallOverlap };

  // ---------- the expedition ----------
  RY.Rooms.add({
    id: 'ticker', name: 'Ticker Yard', blurb: 'Sweeping clock hands, turning floors and the great Regulator.', order: 70, mods: ['ticker'], tags: ['Hard'],
    palette: { floor: '#24402f', floor2: '#284634', line: 'rgba(214,236,196,0.08)', wall: '#7b4a30', wallTop: '#9c6441', wallSide: '#4b2a1a', brk: '#dccb9e', brkTop: '#f0e3bf', brkSide: '#a6926a' },
    rooms: [
      { name: 'Counting Floor', exit: { side: 'R', at: 6, n: 3 },
        ticker: { hands: [{ at: [13, 8], len: 4.2, speed: 14, a0: 200 }], tables: [{ at: [6, 11], r: 1.5, speed: 30 }], chime: 12, clock: [13, 0] }, rows: [
        '........ ........ ........',
        '.gg..... ........ .....gg.',
        '........ ........ ........',
        '........ ........ ....G...',
        '........ ........ ........',
        '........ ........ ..##....',
        '.P...... ........ ........',
        '........ ....h... ........',
        '........ ........ ........',
        '........ ......#. ..##....',
        '........ ........ ........',
        '........ ........ ....J...',
        '.gg..... ........ .....gg.',
        '........ ........ ........'] },
      { name: 'Ledger Lanes', exit: { side: 'B', at: 10, n: 3 },
        ticker: { hands: [{ at: [8, 4], len: 3.5, speed: 20, a0: 90 }, { at: [18, 10], len: 4, speed: -16, a0: 300 }], tables: [{ at: [13, 4], r: 1.4, speed: -36, rev: true }, { at: [11, 12], r: 1.5, speed: 32, rev: true }], chime: 10, clock: [12, 0] }, rows: [
        '........ ........ ........',
        '........ ........ .....H..',
        '........ ........ ........',
        '.......h ........ ........',
        '........ ........ ....gg..',
        '........ .#...... ........',
        '........ ........ ........',
        '........ .....Z.. ........',
        'gg...... ........ ........',
        '........ ........ .h......',
        '........ ........ ........',
        '...G.... ........ ........',
        '........ .......# ........',
        '........ ........ .....J..'] },
      { name: 'Escapement Hall', sealed: true, exit: { side: 'R', at: 9, n: 3 },
        ticker: { hands: [{ at: [13, 8], len: 5, speed: 15, a0: 135 }, { at: [5, 11], len: 3, speed: -24, a0: 0 }, { at: [21, 4], len: 3, speed: 28, a0: 180 }], tables: [{ at: [18, 13], r: 1.5, speed: 34, rev: true }, { at: [4, 4], r: 1.4, speed: -30, rev: true }], chime: 9, clock: [8, 0] }, rows: [
        '........ ........ ........',
        '..J..... ........ ........',
        '........ ........ ........',
        '........ ........ ....h...',
        '........ ..#..... ........',
        'gg...... ........ ........',
        '........ ........ ........',
        '........ ....h... ........',
        '........ ........ .......H',
        '........ .......# ........',
        '....h... ........ ........',
        '........ ........ ........',
        '........ ........ ........',
        '.......G ....Z... .......Q'] },
      { name: 'Mainspring Gallery', exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'T', at: 10, th: 1, ph: 60 }],
        ticker: { hands: [{ at: [7, 5], len: 3.5, speed: 20, a0: 45 }, { at: [13, 11], len: 4, speed: -18, a0: 270 }, { at: [18, 5], len: 3.5, speed: 26, a0: 200 }], tables: [{ at: [4, 13], r: 1.5, speed: 30, rev: true }, { at: [22, 12], r: 1.5, speed: -34, rev: true }], chime: 8, clock: [16, 0] }, rows: [
        '........ ........ ........',
        '........ ....Z... ........',
        '........ ........ ........',
        '...gg... ........ ...gg...',
        '......h. ........ .h......',
        '........ ........ ......Q.',
        '........ ..x..... ........',
        '........ ........ ....G...',
        '.....#.. ........ ......#.',
        '........ ........ ........',
        '........ ....h... ........',
        '........ ........ ...J....',
        '........ x....... ..x.....',
        '......R. ........ .....H..'] },
      { name: 'The Regulator', boss: { mod: 'ticker' },
        ticker: { tables: [{ at: [3, 3], r: 1.5, speed: 0, rev: true }, { at: [3, 13], r: 1.5, speed: 0, rev: true }, { at: [17, 13], r: 1.4, speed: 0, rev: true }] }, rows: [
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ .h...... ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####',
        '........ ........ ...#####'] }
    ]
  });
})();
