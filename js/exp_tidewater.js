(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL;
  const M = RY.ExpMods, S = () => RY.Sim, E = () => RY.Expedition, SBM = () => RY.Sailback;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const key = (cx, cy) => cy * COLS + cx;
  const cellOf = (v) => Math.floor(v / CELL);
  const px = (c) => (c + 0.5) * CELL;
  const rn = (v) => Math.round(v);

  // Tidewater Basin. Rows: c sand-plank (cracks under a tank, falls into the basin, washes back), w tide pool (a pit).
  // Room field `tide`: { saws: [{ rail: [[cx, cy], ...], speed, mode: 'bounce' | 'station', wait, ph, sw: [cx, cy] }], stk: [[cx, cy, sticker]], sleep }
  // (grid cells, border counted; rails run along axis-aligned runs of plain floor; `sleep` parks the saws until the boss calls them).
  const TD = {
    crack: 60, gone: 420, fill: 120,
    saw: { r: 15, touch: 0.6, wait: 40, warn: 60, sw: 12, swCool: 30, samples: 16, every: 6 },
    ai: { sand: 5, crack: 200, rail: 3, soon: 90, blade: 60, flee: 45, step: 50 },
    blastCrack: 0.8
  };
  const SAMPLE_T = TD.saw.samples * TD.saw.every;

  // ---------- saws: a blade on a polyline rail ----------
  function mkSaw(c, i) {
    const pts = c.rail.map(([cx, cy]) => [px(cx), px(cy)]), cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const cells = [];
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = c.rail[k - 1], [bx, by] = c.rail[k], n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
      for (let j = 0; j <= n; j++) { const q = key(ax + Math.sign(bx - ax) * j, ay + Math.sign(by - ay) * j); if (!cells.includes(q)) cells.push(q); }
    }
    const L = cum[cum.length - 1], mode = c.mode || 'bounce', v = c.speed || 1.5, wait = c.wait != null ? c.wait : TD.saw.wait;
    const sw = c.sw ? { x: px(c.sw[0]), y: px(c.sw[1]), cool: 0 } : null;
    return { i, pts, cum, L, cells, mode, v, wait, ph: c.ph || 0, sw, s: 0, dir: 1, waitT: mode === 'station' ? (c.first != null ? c.first : wait) : 0, x: pts[0][0], y: pts[0][1], fut: [], spin: 0, hits: 0 };
  }
  function xyAt(w, s) {
    s = Math.max(0, Math.min(w.L, s));
    let k = 1;
    while (k < w.cum.length - 1 && w.cum[k] < s) k++;
    const a = w.pts[k - 1], b = w.pts[k], seg = w.cum[k] - w.cum[k - 1] || 1, u = (s - w.cum[k - 1]) / seg;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  // bounce saws run a fixed timetable: out, wait, back, wait
  function bounceAt(w, clock) {
    const run = w.L / w.v, P = 2 * (run + w.wait), u = (((clock + w.ph * P) % P) + P) % P;
    if (u < run) return { s: u * w.v, dir: 1, waitT: 0 };
    if (u < run + w.wait) return { s: w.L, dir: -1, waitT: run + w.wait - u };
    if (u < 2 * run + w.wait) return { s: w.L - (u - run - w.wait) * w.v, dir: -1, waitT: 0 };
    return { s: 0, dir: 1, waitT: P - u };
  }
  // station saws park at each end for `wait` ticks; a shot on the switch sends them the other way (or off at once if parked)
  function stationStep(w, q) {
    if (q.waitT > 0) { q.waitT--; return; }
    q.s += q.dir * w.v;
    if (q.s >= w.L) { q.s = w.L; q.dir = -1; q.waitT = w.wait; }
    else if (q.s <= 0) { q.s = 0; q.dir = 1; q.waitT = w.wait; }
  }
  const sawLive = (st, w) => st.sawOn;
  function stepSaws(sim, st) {
    if (!st.sawOn) { for (const w of st.saws) { w.fut = []; } return; }
    st.sclock++;
    for (const w of st.saws) {
      if (w.sw && w.sw.cool > 0) w.sw.cool--;
      if (w.mode === 'bounce') Object.assign(w, bounceAt(w, st.sclock));
      else stationStep(w, w);
      [w.x, w.y] = xyAt(w, w.s);
      w.spin += w.waitT > 0 ? 0.05 : 0.45;
      // where the blade will be over the next SAMPLE_T ticks (telegraph and AI)
      w.fut.length = 0;
      if (w.mode === 'bounce') for (let j = 1; j <= TD.saw.samples; j++) { const q = bounceAt(w, st.sclock + j * TD.saw.every); w.fut.push(xyAt(w, q.s)); }
      else { const q = { s: w.s, dir: w.dir, waitT: w.waitT }; for (let j = 1; j <= SAMPLE_T; j++) { stationStep(w, q); if (j % TD.saw.every === 0) w.fut.push(xyAt(w, q.s)); } }
      if (w.mode === 'station' && w.waitT === TD.saw.warn) ev(sim, 'expTidewaterDepart', { i: w.i, x: rn(w.x), y: rn(w.y) });
    }
  }
  // a blade within d of (x, y) within `soon` ticks
  function bladeNear(st, x, y, d, soon) {
    if (!st || !st.sawOn) return false;
    for (const w of st.saws) {
      if (Math.hypot(w.x - x, w.y - y) < d + TD.saw.r) return true;
      for (let j = 0; j < w.fut.length && (j + 1) * TD.saw.every <= soon; j++) if (Math.hypot(w.fut[j][0] - x, w.fut[j][1] - y) < d + TD.saw.r) return true;
    }
    return false;
  }
  function flipSaw(sim, st, w, by) {
    if (!w.sw || w.sw.cool > 0) return false;
    w.sw.cool = TD.saw.swCool;
    if (w.waitT > 0) w.waitT = 0; else w.dir = -w.dir;
    ev(sim, 'expTidewaterSwitch', { i: w.i, x: rn(w.sw.x), y: rn(w.sw.y), dir: w.dir, by });
    return true;
  }

  // ---------- sand-planks ----------
  // kind: 1 sand-plank, 2 a patch broken by the boss (plain floor again once it washes back); state: 0 whole, 1 cracking, 2 gone
  function crack(sim, st, k, t) {
    st.state[k] = 1; st.tt[k] = TD.crack; st.live.add(k); st.cracks++;
    ev(sim, 'expTidewaterCrack', { k, x: rn(px(k % COLS)), y: rn(px((k / COLS) | 0)), team: t ? t.team : '' });
  }
  function dropTank(sim, st, t, k) {
    ev(sim, 'expTidewaterDrop', { x: rn(t.x), y: rn(t.y), id: t.id, team: t.team, color: t.def && t.def.color, hull: t.hull });
    st.falls.push({ team: t.team, type: t.type });
    M.hurt(sim, t, { cause: -42, shot: 'fall' + k + ':' + st.n });
    if (t.alive) { const f = landing(sim, st, t.x, t.y); t.x = f.x; t.y = f.y; t.vx = t.vy = 0; S().resolveWalls(sim, t); }
  }
  // where a tank that fell in is set down: the nearest firm floor (no sand, no blade about to pass), else any free floor
  function landing(sim, st, x, y) {
    const cx0 = cellOf(x), cy0 = cellOf(y);
    let best = null;
    for (let r = 1; r <= 8 && !best; r++) for (let cy = cy0 - r; cy <= cy0 + r; cy++) for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
      if (cx < 1 || cy < 1 || cx > COLS - 2 || cy > ROWS - 2 || S().blockCell(sim, cx, cy) || st.kind[key(cx, cy)] || bladeNear(st, px(cx), px(cy), 20, 60)) continue;
      const d = Math.hypot(px(cx) - x, px(cy) - y);
      if (!best || d < best.d) best = { x: px(cx), y: px(cy), d };
    }
    return best || S().nearestFree(sim, x, y);
  }
  function sink(sim, st, ks) {
    st.n++;
    const set = new Set(ks);
    for (const t of sim.tanks) if (t.alive && M.grounded(t) && !t.under && !t.bossBody && set.has(key(cellOf(t.x), cellOf(t.y)))) dropTank(sim, st, t, ks[0]);
    let drop = false;
    for (const m of sim.mines) if (m.alive && set.has(key(cellOf(m.x), cellOf(m.y)))) { m.alive = false; drop = true; ev(sim, 'expTidewaterSplash', { x: rn(m.x), y: rn(m.y) }); }
    if (drop) sim.mines = sim.mines.filter((m) => m.alive);
  }
  function fall(sim, st, k) {
    const cx = k % COLS, cy = (k / COLS) | 0;
    if (sim.grid[cy][cx] !== TT.FLOOR) { st.state[k] = 0; st.live.delete(k); return; }
    sim.grid[cy][cx] = TT.PIT; st.state[k] = 2; st.tt[k] = TD.gone;
    ev(sim, 'expTidewaterFall', { k, x: rn(px(cx)), y: rn(px(cy)) });
    sink(sim, st, [k]);
  }
  function fill(sim, st, k) {
    const cx = k % COLS, cy = (k / COLS) | 0;
    if (sim.grid[cy][cx] === TT.PIT) sim.grid[cy][cx] = TT.FLOOR;
    st.state[k] = 0; st.live.delete(k);
    if (st.kind[k] === 2) st.kind[k] = 0;
    ev(sim, 'expTidewaterFill', { k });
  }
  function stepTiles(sim, st) {
    for (const k of st.live) {
      if (--st.tt[k] > 0) continue;
      if (st.state[k] === 1) fall(sim, st, k); else if (st.state[k] === 2) fill(sim, st, k);
    }
  }
  // the boss breaks a whole patch where it surfaces
  function breakPatch(sim, st, x, y, r) {
    if (!st) return;
    const ks = [];
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.FLOOR || Math.hypot(px(cx) - x, px(cy) - y) > r) continue;
      const k = key(cx, cy);
      if (!st.kind[k]) st.kind[k] = 2;
      sim.grid[cy][cx] = TT.PIT; st.state[k] = 2; st.tt[k] = TD.gone; st.live.add(k); ks.push(k);
    }
    if (!ks.length) return;
    ev(sim, 'expTidewaterBreak', { ks, x: rn(x), y: rn(y) });
    sink(sim, st, ks);
  }
  // the tide comes in round the arena's edge: the outer ring of floor turns to sand-planks; out again: everything washes back
  const ring = (cx, cy) => cx === 1 || cy === 1 || cx === COLS - 2 || cy === ROWS - 2;
  function setTide(sim, st, on) {
    st.tide = on;
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      const k = key(cx, cy);
      if (on) { if (ring(cx, cy) && sim.grid[cy][cx] === TT.FLOOR && !st.kind[k]) { st.kind[k] = 1; st.ringK.push(k); } }
      else if (st.kind[k]) {
        if (st.state[k] === 2 && sim.grid[cy][cx] === TT.PIT) sim.grid[cy][cx] = TT.FLOOR;
        st.state[k] = 0; st.tt[k] = 0; st.live.delete(k);
        if (st.kind[k] === 2 || st.ringK.includes(k)) st.kind[k] = 0;
      }
    }
    if (!on) st.ringK = [];
  }
  function tideIn(sim, st) { setTide(sim, st, true); ev(sim, 'expTidewaterTide', { on: 1 }); }
  function tideOut(sim, st) { setTide(sim, st, false); st.sawOn = false; ev(sim, 'expTidewaterTide', { on: 0 }); }

  const living = (sim) => sim.players.filter((p) => p.alive);

  M.register({
    id: 'tidewater', field: 'tide', label: 'Crumbling floor and rail saws',
    howto: ['Tidewater', 'sand-planks crack under you and fall into the basin, then wash back; saws run their rails: shoot a lever to send one back'],
    symbols: { c: 'floor', w: 'pit' },

    parse(room, cells, err, pr) {
      const cfg = room.tide || {}, sand = new Set(cells.filter((c) => c.ch === 'c').map((c) => key(c.cx, c.cy)));
      const saws = cfg.saws || [];
      saws.forEach((s, i) => {
        if (!Array.isArray(s.rail) || s.rail.length < 2) { err(`saw ${i}: a rail needs two points`); return; }
        for (let k = 1; k < s.rail.length; k++) if (s.rail[k][0] !== s.rail[k - 1][0] && s.rail[k][1] !== s.rail[k - 1][1]) err(`saw ${i}: rail leg ${k} is not straight`);
        for (const c of mkSaw(s, i).cells) { const cx = c % COLS, cy = (c / COLS) | 0; if (cx < 1 || cy < 1 || cx > COLS - 2 || cy > ROWS - 2 || pr.grid[cy][cx] !== TT.FLOOR || sand.has(c)) err(`saw ${i}: rail cell ${cx},${cy} is not plain floor`); }
        if (!(s.speed > 0)) err(`saw ${i}: speed ${s.speed}`);
        if (s.mode && s.mode !== 'bounce' && s.mode !== 'station') err(`saw ${i}: mode ${s.mode}`);
        if (s.mode === 'station' && !s.sw) err(`saw ${i}: a station saw needs a switch`);
        if (s.sw && pr.grid[s.sw[1]][s.sw[0]] !== TT.FLOOR) err(`saw ${i}: switch at ${s.sw} is not on floor`);
      });
      for (const [cx, cy, id] of cfg.stk || []) {
        if (!RY.STICKERS.IDS.includes(id)) err(`sticker ${id}`);
        if (!pr.enemies.some((e) => e.cx === cx && e.cy === cy)) err(`sticker at ${cx},${cy}: no hostile there`);
      }
      return { cells, saws, stk: cfg.stk || [], sleep: !!cfg.sleep };
    },
    room(sim, cfg) {
      const N = COLS * ROWS, kind = new Uint8Array(N), pools = [];
      for (const c of cfg.cells) { if (c.ch === 'c') kind[key(c.cx, c.cy)] = 1; else pools.push(key(c.cx, c.cy)); }
      return { kind, state: new Uint8Array(N), tt: new Int16Array(N), live: new Set(), pools, ringK: [], saws: cfg.saws.map(mkSaw), sawOn: !cfg.sleep, sclock: 0, tide: false, stk: cfg.stk, stkDone: false, falls: [], cuts: [], n: 0, cracks: 0 };
    },

    // ---- every tick ----
    pre(sim, st) {
      if (!st.stkDone) {
        st.stkDone = true;
        for (const [cx, cy, id] of st.stk) { const t = sim.tanks.find((q) => q.alive && q.team === 'e' && cellOf(q.x) === cx && cellOf(q.y) === cy); if (t && RY.Stickers) RY.Stickers.give(sim, t, id); }
      }
      stepSaws(sim, st);
    },
    post(sim, st) {
      stepTiles(sim, st);
      if (!st.sawOn) return;
      for (const w of st.saws) {
        for (const t of sim.tanks) {
          if (!t.alive || t.bossBody || t.under || !M.grounded(t) || Math.hypot(t.x - w.x, t.y - w.y) >= TD.saw.r + t.r * TD.saw.touch) continue;
          if (M.hurt(sim, t, { cause: -41, shot: 'saw' + w.i + ':' + Math.floor(st.sclock / 90) })) { st.cuts.push({ team: t.team, type: t.type }); ev(sim, 'expTidewaterCut', { x: rn(t.x), y: rn(t.y), i: w.i, id: t.id, team: t.team }); }
        }
        let drop = false;
        for (const m of sim.mines) if (m.alive && Math.hypot(m.x - w.x, m.y - w.y) < TD.saw.r + 8) { m.alive = false; drop = true; ev(sim, 'expTidewaterSpark', { x: rn(m.x), y: rn(m.y) }); }
        if (drop) sim.mines = sim.mines.filter((m) => m.alive);
      }
    },
    onTank(sim, st, t, cx, cy) {
      if (t.under || t.bossBody) return;
      const k = key(cx, cy);
      if (st.kind[k] && st.state[k] === 0 && sim.grid[cy][cx] === TT.FLOOR) crack(sim, st, k, t);
    },
    // blades break shells; a shell on a lever flips its saw
    shellStep(sim, st, s) {
      if (!st.sawOn) return false;
      for (const w of st.saws) {
        if (Math.hypot(s.x - w.x, s.y - w.y) < TD.saw.r + (s.rad || 3)) { s.alive = false; ev(sim, 'expTidewaterSpark', { x: rn(s.x), y: rn(s.y) }); return true; }
        if (w.sw && Math.hypot(s.x - w.sw.x, s.y - w.sw.y) < TD.saw.sw + (s.rad || 3)) { if (flipSaw(sim, st, w, s.team)) { s.alive = false; ev(sim, 'shellHit', { x: s.x, y: s.y }); return true; } }
      }
      return false;
    },
    // blasts crack the sand-planks they reach
    blast(sim, st, x, y, radius) {
      for (let cy = cellOf(y - radius); cy <= cellOf(y + radius); cy++) for (let cx = cellOf(x - radius); cx <= cellOf(x + radius); cx++) {
        if (cx < 1 || cy < 1 || cx > COLS - 2 || cy > ROWS - 2) continue;
        const k = key(cx, cy);
        if (st.kind[k] === 1 && st.state[k] === 0 && sim.grid[cy][cx] === TT.FLOOR && Math.hypot(px(cx) - x, px(cy) - y) < radius * TD.blastCrack) crack(sim, st, k, null);
      }
    },

    // ---- AI: no stopping on sand, never onto a cracking plank, never into a blade's path ----
    penalty(sim, st, pen) {
      for (let k = 0; k < st.kind.length; k++) if (st.kind[k]) pen[k] += st.state[k] === 1 ? TD.ai.crack : TD.ai.sand;
      if (!st.sawOn) return;
      for (const w of st.saws) {
        for (const k of w.cells) pen[k] += TD.ai.rail;
        for (const [x, y] of [[w.x, w.y]].concat(w.fut)) { const k = key(cellOf(x), cellOf(y)); pen[k] += TD.ai.blade; }
      }
    },
    danger(sim, st, x, y, rad, soon) {
      const k = key(cellOf(x), cellOf(y));
      if (st.state[k] === 1 && st.tt[k] <= soon + 30) return true;
      return bladeNear(st, x, y, rad + 6, Math.min(soon, SAMPLE_T));
    },
    aiAdjust(sim, st, t, cmd) {
      if (t.under) return;
      const ai = t.ai, k = key(cellOf(t.x), cellOf(t.y));
      if (st.state[k] === 1 || bladeNear(st, t.x, t.y, t.r + 8, TD.ai.flee)) {
        if (!ai.tdEsc || --ai.tdEscT <= 0) { ai.tdEsc = E().escapeStep(sim, t, TD.ai.flee); ai.tdEscT = 6; }
        if (ai.tdEsc) { const dx = ai.tdEsc.x - t.x, dy = ai.tdEsc.y - t.y, l = Math.hypot(dx, dy) || 1; cmd.mx = dx / l; cmd.my = dy / l; cmd.speed = 1; }
        return;
      }
      ai.tdEsc = null;
      if (cmd.mx || cmd.my) {
        const l = Math.hypot(cmd.mx, cmd.my) || 1, ax = t.x + cmd.mx / l * (t.r + 14), ay = t.y + cmd.my / l * (t.r + 14), a = key(cellOf(ax), cellOf(ay));
        if ((a !== k && st.state[a] === 1) || bladeNear(st, ax, ay, t.r + 4, TD.ai.step)) { cmd.mx = 0; cmd.my = 0; }
      }
    },

    // ---- co-op: saws, the tide and every plank that is not whole; the guest's grid follows the events and the snapshot ----
    pack(sim, st) {
      const tiles = [];
      for (const k of st.live) tiles.push(k, st.kind[k] * 10 + st.state[k], st.tt[k]);
      return [st.sawOn ? 1 : 0, st.tide ? 1 : 0, st.saws.map((w) => [rn(w.s * 10), w.dir, rn(w.waitT), w.sw ? w.sw.cool : 0]), tiles, st.sclock];
    },
    unpack(sim, st, a, b, k, span, n) {
      if (!n) return;
      st.sawOn = !!n[0];
      if (!!n[1] !== st.tide) setTide(sim, st, !!n[1]);
      st.sclock = n[4];
      st.saws.forEach((w, i) => {
        const qa = a[2][i], qb = (b || a)[2][i], qn = n[2][i];
        if (!qn) return;
        const sa = qa[0] / 10, sbv = qb[0] / 10;
        w.s = Math.abs(sa - sbv) < 60 ? sa + (sbv - sa) * k : qn[0] / 10; w.dir = qn[1]; w.waitT = qn[2]; if (w.sw) w.sw.cool = qn[3];
        [w.x, w.y] = xyAt(w, w.s); w.spin += w.waitT > 0 ? 0.05 : 0.45;
        w.fut.length = 0;
        if (st.sawOn && w.mode === 'bounce') for (let j = 1; j <= TD.saw.samples; j++) w.fut.push(xyAt(w, bounceAt(w, st.sclock + j * TD.saw.every).s));
        else if (st.sawOn) { const q = { s: w.s, dir: w.dir, waitT: w.waitT }; for (let j = 1; j <= SAMPLE_T; j++) { stationStep(w, q); if (j % TD.saw.every === 0) w.fut.push(xyAt(w, q.s)); } }
      });
      const seen = new Set(), t = n[3];
      for (let i = 0; i + 2 < t.length; i += 3) {
        const q = t[i], kind = Math.floor(t[i + 1] / 10), state = t[i + 1] % 10, cx = q % COLS, cy = (q / COLS) | 0;
        seen.add(q); st.kind[q] = kind; st.state[q] = state; st.tt[q] = t[i + 2]; st.live.add(q);
        if (state === 2) sim.grid[cy][cx] = TT.PIT; else if (sim.grid[cy][cx] === TT.PIT) sim.grid[cy][cx] = TT.FLOOR;
      }
      for (const q of [...st.live]) if (!seen.has(q)) {
        const cx = q % COLS, cy = (q / COLS) | 0;
        if (st.state[q] === 2 && sim.grid[cy][cx] === TT.PIT) sim.grid[cy][cx] = TT.FLOOR;
        st.state[q] = 0; st.live.delete(q); if (st.kind[q] === 2) st.kind[q] = 0;
      }
    },
    apply(sim, st, e) {
      const at = (q) => [q % COLS, (q / COLS) | 0];
      if (e.type === 'expTidewaterFall') { const [cx, cy] = at(e.k); sim.grid[cy][cx] = TT.PIT; st.state[e.k] = 2; st.tt[e.k] = TD.gone; st.live.add(e.k); }
      else if (e.type === 'expTidewaterFill') { const [cx, cy] = at(e.k); if (sim.grid[cy][cx] === TT.PIT) sim.grid[cy][cx] = TT.FLOOR; st.state[e.k] = 0; st.live.delete(e.k); if (st.kind[e.k] === 2) st.kind[e.k] = 0; }
      else if (e.type === 'expTidewaterBreak') for (const q of e.ks) { const [cx, cy] = at(q); sim.grid[cy][cx] = TT.PIT; if (!st.kind[q]) st.kind[q] = 2; st.state[q] = 2; st.tt[q] = TD.gone; st.live.add(q); }
      else if (e.type === 'expTidewaterTide') { if (!!e.on !== st.tide) setTide(sim, st, !!e.on); if (!e.on) st.sawOn = false; }
      else if (e.type === 'expTidewaterSaws') st.sawOn = !!e.on;
    },

    // ---------- the boss: the Sailback (rules in js/boss_sailback.js), three barriers ----------
    boss: (function () {
      const START = { x: px(20), y: px(7) };
      const STATES = ['dormant', 'wake', 'fight', 'dying', 'dead'];
      const DMG = { shell: 1, blast: 3, power: 3, tank: 3, beam: 1, cone: 1, stun: 0 };
      const st = (sim) => sim.exp && sim.exp.tidewater;
      // its total health left, across the barriers (the art tears the sail by it)
      function sync(b) { const sb = b.sb; if (b.bars) sb.hp = b.hp + b.bars.slice(b.phase).reduce((a, v) => a + v, 0); }
      return {
        title: () => ({ name: 'The Sailback', sub: 'brute of the basin' }),
        label: () => 'THE SAILBACK',
        wake: 40,
        at: START,
        bar: { x0: 240, x1: W - 240 },
        // three barriers, a third of its health each (Director's Cut: three times as much, as the creature always had)
        phases: (cfg) => { const n = Math.round(RY.SB.HP * (cfg.dc ? RY.SB.DC_MULT : 1) / 3); return [{ hp: n, trans: 230 }, { hp: n, trans: 150 }, { hp: n }]; },
        init(sim, cfg) {
          cfg.dc = sim.mode === 'director';
          const n = Math.round(RY.SB.HP * (cfg.dc ? RY.SB.DC_MULT : 1) / 3);
          const b = { x: START.x, y: START.y, away: false, wakeT: 0, holdT: 0, foldAcc: 0, bones: [], mines: [], tideDone: false, strike: '' };
          b.sb = SBM().make(sim, {
            x: START.x, y: START.y, a: Math.PI, max: n * 3, seed: Math.floor(sim.rng() * 1e9),
            hooks: {
              damage: (s, sb, d, kind, x, y) => { E().hurtBoss(s, b, d, { x, y, id: kind }); sync(b); },
              blocked: () => b.state !== 'fight' || b.trans > 0,
              breach: (s, sb, x, y, r) => breakPatch(s, st(s), x, y, r)
            }
          });
          return b;
        },
        step(sim, b) {
          const sb = b.sb, ts = st(sim);
          if (b.state === 'wake' && b.wakeT < 40) b.wakeT++;
          b.mines = sim.mines.filter((m) => m.alive).map((m) => [m.x, m.y]);
          // Time Fold slows it with everything else
          b.foldAcc += sim.foldK || 1;
          for (let i = 0; i < 2 && b.foldAcc >= 1; i++) { b.foldAcc -= 1; SBM().step(sim, sb); }
          if (b.state === 'wake' && sb.state !== 'wake') b.state = 'fight';
          sync(b);
          b.x = sb.x; b.y = sb.y; b.away = sb.untouch || sb.sink > 0.5;
          // the transition beat lasts until the roar and the wade back to the middle are done
          if (b.trans > 0 && b.trans <= 2 && (sb.state === 'roar' || sb.state === 'wade') && b.holdT++ < 400) b.trans = 2;
          if (b.phase === 1 && b.trans > 0 && sb.state === 'wade' && ts && !ts.tide) tideIn(sim, ts);
          // an armed mine under its feet goes off
          if (!b.away && b.state === 'fight' && sb.G) {
            for (const m of sim.mines) if (m.alive && m.age >= C.MINE.arm && sb.G.chain.some((c) => Math.hypot(m.x - c.x, m.y - c.y) < c.r + 8)) S().x.detonateMine(sim, m);
          }
          if (b.state === 'dying') {
            if (sb.st >= 160 && !b.tideDone && ts) { b.tideDone = true; tideOut(sim, ts); }
            if (sb.state === 'dead') b.state = 'dead';
          }
          b.bones = sim.shells.filter((s) => s.bone && s.alive).map((s) => s.id);
          if (b.hitT > 0) b.hitT--;
        },
        phaseEnd(sim, b, phase) { b.holdT = 0; SBM().startRoar(sim, b.sb, phase + 1, phase === 1 ? 'wade' : 'sink'); },
        phaseStart(sim, b, phase) {
          const sb = b.sb, ts = st(sim);
          sb.phase = phase;
          if (phase === 2) { if (ts) { if (!ts.tide) tideIn(sim, ts); ts.sawOn = true; ev(sim, 'expTidewaterSaws', { on: 1 }); } sb.big = 0; sb.cool = Math.min(sb.cool, 50); }
          else if (!(sb.atk && sb.atk.k === 'dive')) SBM().begin(sim, sb, 'dive');
        },
        die(sim, b) { b.state = 'dying'; SBM().startDeath(sim, b.sb); },
        // the body (the forms, blasts and mines reach it here; shells go through shellHit)
        points(sim, b) {
          const sb = b.sb, open = sb.state !== 'roar' && sb.state !== 'wade' && sb.state !== 'wake' && sb.state !== 'dying' && sb.state !== 'dead';
          return sb.G ? sb.G.chain.map((c, i) => ({ id: i + 1, x: c.x, y: c.y, r: c.r, open })) : [];
        },
        damage: (kind) => (DMG[kind] != null ? DMG[kind] : 1),
        // one strike per attack kind per tick; a mine that went off this tick does RY.SB.MINE, anything else is capped
        hurt(sim, b, pt, dmg, kind) {
          const tag = sim.tick + kind;
          if (b.strike === tag) return 0;
          b.strike = tag;
          const mine = kind === 'blast' && sim.via && sim.via.k === 'mine' && sim.events.some((e) => e.type === 'explosion' && b.mines.some((m) => Math.abs(m[0] - e.x) < 1 && Math.abs(m[1] - e.y) < 1));
          return SBM().hurt(sim, b.sb, dmg, mine ? 'mine' : kind, sim.cause);
        },
        shellHit(sim, b, s, x, y, wall) { return !wall && b.state !== 'dormant' && SBM().shell(sim, b.sb, s); },
        // the burrowed and submerged forms cannot slip under its body
        body(sim, b, cx, cy) {
          const sb = b.sb;
          if (!sb.G || sb.sink > 0.5 || b.state === 'dead' || b.state === 'dormant') return false;
          return sb.G.chain.some((c) => Math.hypot(c.x - Math.max(cx * CELL, Math.min(c.x, cx * CELL + CELL)), c.y - Math.max(cy * CELL, Math.min(c.y, cy * CELL + CELL))) < c.r);
        },
        // the beam reaches a flying Dragon; the breach reaches the air and a submerged Reefjaw
        reach(sim, b, x, y, r, layer) {
          const sb = b.sb, SB = RY.SB;
          if (layer === 'air' && sb.beam && SBM().beamSegs(sb.beam).some((q) => SBM().segDist(x, y, q[0], q[1], q[2], q[3]) < SB.BEAM.lat + r)) return 'tdBeam' + (sb.atk ? sb.atk.n : 0);
          const q = sb.breachAt;
          if (q && sim.tick - q.t <= 2 && Math.hypot(x - q.x, y - q.y) < SB.DIVE.r + r) return 'tdBreach' + q.n;
          return null;
        },
        danger(sim, b, x, y, rad) {
          const A = b.sb.atk;
          return !!(A && A.k === 'dive' && A.tx != null && Math.hypot(x - A.tx, y - A.ty) < RY.SB.DIVE.r + rad);
        },
        pack: (b) => [STATES.indexOf(b.state), b.wakeT, b.hitT || 0, b.bones, SBM().pack(b.sb)],
        unpack(b, a) {
          b.state = STATES[a[0]]; b.wakeT = a[1]; b.hitT = a[2]; b.bones = a[3];
          SBM().unpack(b.sb, a[4]);
          b.x = b.sb.x; b.y = b.sb.y; b.away = b.sb.sink > 0.5;
        }
      };
    })()
  });

  const SAWS = {
    r0: [{ rail: [[3, 13], [22, 13]], speed: 1.2, wait: 50 }],
    r1: [{ rail: [[2, 4], [23, 4]], speed: 1.8, wait: 30 }, { rail: [[12, 11], [23, 11]], speed: 2.0, mode: 'station', wait: 200, sw: [11, 13] }],
    r2: [{ rail: [[3, 5], [22, 5]], speed: 2.0, mode: 'station', wait: 180, first: 90, sw: [2, 4] }, { rail: [[3, 10], [22, 10]], speed: 1.5, wait: 30, ph: 0.5 }],
    r3: [{ rail: [[2, 7], [23, 7]], speed: 1.7, wait: 20 }, { rail: [[11, 1], [11, 3]], speed: 1.0, wait: 30, ph: 0.25 }, { rail: [[11, 12], [11, 14]], speed: 1.0, wait: 30, ph: 0.75 }],
    r4: [{ rail: [[3, 5], [22, 5]], speed: 1.5, wait: 30 }, { rail: [[17, 2], [17, 13]], speed: 1.3, wait: 40, ph: 0.5 }]
  };

  RY.Rooms.add({
    id: 'tidewater', name: 'Tidewater Basin', blurb: 'The floor falls into the tide, saws run their rails, and the Sailback waits in the basin.', order: 100, mods: ['tidewater'], tags: ['Finale'],
    palette: { floor: '#a9b394', floor2: '#a1ac8c', line: 'rgba(30,84,86,0.12)', wall: '#8d6b4f', wallTop: '#b08b68', wallSide: '#5f4632', brk: '#b5653d', brkTop: '#d08454', brkSide: '#7e3e22' },
    rooms: [
      { name: 'Low Water', exit: { side: 'R', at: 6, n: 3 }, tide: { saws: SAWS.r0 }, rows: [
        '........ ........ ........',
        '...##... .....ww. ........',
        '...##... ..wwwwww ww......',
        '........ wwwccccw ww...N..',
        '........ wccccccc ccw.....',
        'P....... cccc..cc ccw.....',
        '........ cccc..cc cc......',
        '........ wccccccc ccw.%...',
        '........ wwwccccw ww......',
        '........ ..wwwwww ww......',
        '...2.... .....ww. ...##...',
        '........ ........ ........',
        '........ ........ ........',
        '........ ........ ........'] },
      { name: 'Saw Lane', exit: { side: 'B', at: 18, n: 3 }, tide: { saws: SAWS.r1 }, rows: [
        '........ ........ ........',
        '...##... ....##.. ....Z...',
        '...##... ....##.. ........',
        '........ ........ ........',
        '......cc ....cc.. ..cc....',
        '......cc ..&.cc.. ..cc....',
        '......cc ....cc.U ..cc....',
        '......cc ....cc.. ..cc....',
        '........ ........ ........',
        '....##.. ........ ........',
        '........ ........ ........',
        '....##.. ...H.... ........',
        '........ ........ cccc....',
        '........ ........ cccc....'] },
      { name: 'The Sluice', sealed: true, exit: { side: 'R', at: 6, n: 3 }, tide: { saws: SAWS.r2, stk: [[9, 13, 'bubble'], [20, 4, 'armoured']] }, rows: [
        '........ ........ ........',
        '..##.... ....##.. ....##..',
        '..##..I. ....##.. ........',
        '........ ........ ...R....',
        '........ ........ ........',
        'cccccccc cccc.ccc cccccccc',
        'cccccccc cccc.ccc cccccccc',
        'cccccccc cccc.ccc cccccccc',
        'cccccccc cccc.ccc cccccccc',
        '........ ........ ........',
        '..E..... ........ ........',
        '..##.... ....##.. ...Y##..',
        '..##.... A...##.. ....##..',
        '........ ........ ........'] },
      { name: 'Breakwater Run', exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'T', at: 7, th: 1, ph: 0 }, { w: 'T', at: 14, th: 1, ph: 150 }],
        tide: { saws: SAWS.r3, stk: [[23, 10, 'armoured'], [21, 13, 'volatile']] }, rows: [
        '........ ........ ........',
        '..wwww.. ...x.... wwww....',
        '..wwww.. ........ wwww..Q.',
        '........ ........ ........',
        '..cccc.. ##..cccc ..##....',
        '..cccc.. ##..cccc ..##....',
        '........ ........ ........',
        '........ ........ ........',
        '..cccc.. ##..cccc ..##....',
        '..cccc.. ##..cccc ..##..N.',
        '........ ........ ........',
        '..wwww.. ...x.... wwww....',
        '..wwww.& ........ wwwwA...',
        '........ ...%.... ........'] },
      { name: 'The Sailback', boss: { mod: 'tidewater' }, tide: { saws: SAWS.r4, sleep: true }, rows: [
        '........ ........ ........',
        '........ ........ ........',
        '......## ........ ........',
        '......## ........ ....bb..',
        '........ ........ ........',
        '........ ........ ........',
        '........ ......bb ........',
        '........ ......bb ........',
        '........ ........ ........',
        '........ ........ ...##...',
        '......## ........ ...##...',
        '......## ........ ........',
        '........ ........ ..bb....',
        '........ ........ ........'] }
    ]
  });

  RY.Tidewater = { TD, mkSaw, xyAt, bounceAt, bladeNear, flipSaw, crack, fall, fill, breakPatch, setTide, tideIn, tideOut, living, sawLive };
})();
