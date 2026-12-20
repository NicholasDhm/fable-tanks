(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, E = RY.E2, F = E.FABLE, M = C.MINE, TAU = Math.PI * 2;
  const S = () => RY.Sim;

  // The Fable Tank: every shell is traced along its remaining ricochets with the sim's own wall rule, then candidate
  // moves are flown with the tank's real speed and collision against those traces; the first never-hit move wins.
  // Traces are shared by every Fable Tank in the same tick (keyed on the tick and the shell count, which only grows mid-tick).
  const memo = new WeakMap();

  function trace(sim, s, H, mines, blasts) {
    const xs = new Float32Array(H + 1), ys = new Float32Array(H + 1), n = Math.ceil(s.speed / 2.5), sp = S().solidPx;
    let x = s.x, y = s.y, vx = s.vx, vy = s.vy, ric = s.ric, fb = s.bounces > 0 ? 0 : 1e9, end = H;
    xs[0] = x; ys[0] = y;
    for (let k = 1; k <= H; k++) {
      if (s.life != null && s.age + k - 1 >= s.life) { end = k - 1; break; }
      let dead = false;
      for (let i = 0; i < n && !dead; i++) {
        const nx = x + vx / n, ny = y + vy / n;
        if (sp(sim, nx, ny)) {
          if (ric <= 0) { dead = true; break; }
          const sx = sp(sim, nx, y), sy = sp(sim, x, ny);
          if (sx && !sy) vx = -vx; else if (sy && !sx) vy = -vy; else { vx = -vx; vy = -vy; }
          ric--; if (fb > k) fb = k;
          continue;
        }
        x = nx; y = ny;
        for (const m of mines) {
          if ((x - m.x) * (x - m.x) + (y - m.y) * (y - m.y) >= (M.r + 3) * (M.r + 3)) continue;
          blasts.push({ k, x: m.x, y: m.y, R: m.blast || M.blast });
          if (!s.echo) dead = true;
          break;
        }
      }
      xs[k] = x; ys[k] = y;
      if (dead) { end = k; if (s.boom) blasts.push({ k, x, y, R: s.boom }); break; }
    }
    return { xs, ys, end, fb, rad: s.rad || 3, owner: s.owner, age: s.age, sp: s.speed };
  }

  function field(sim) {
    const H = F.horizon, key = sim.tick * 4096 + sim.shells.length;
    const m0 = memo.get(sim);
    if (m0 && m0.key === key) return m0;
    const mines = sim.mines.filter((m) => m.alive), blasts = [], paths = [];
    for (const s of sim.shells) if (s.alive && !s.ill) paths.push(trace(sim, s, H, mines, blasts));
    for (const m of mines) { const k = Math.ceil(M.fuse - m.age); if (k >= 1 && k <= H) blasts.push({ k, x: m.x, y: m.y, R: m.blast || M.blast }); }
    for (const m of sim.mortars) { const k = Math.ceil(m.dur - m.t); if (m.alive && k >= 1 && k <= H) blasts.push({ k, x: m.tx, y: m.ty, R: C.MORTAR_BLAST }); }
    const f = { key, paths, blasts, mines };
    memo.set(sim, f);
    return f;
  }

  function segDist2(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let k = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    const ex = ax + dx * k - px, ey = ay + dy * k - py;
    return ex * ex + ey * ey;
  }

  // the threats that could reach t at all within the horizon, given its top speed
  function relevant(t, f) {
    const H = F.horizon, reach = t.def.speed * 1.05, paths = [], blasts = [], trig = [];
    for (const p of f.paths) {
      const rr = t.r + p.rad + F.margin + p.sp;
      for (let k = 1; k <= p.end; k++) {
        const d = rr + reach * k, dx = p.xs[k] - t.x, dy = p.ys[k] - t.y;
        if (dx * dx + dy * dy < d * d) { paths.push(p); break; }
      }
    }
    for (const b of f.blasts) if (Math.hypot(b.x - t.x, b.y - t.y) < b.R + t.r * 0.3 + F.margin + reach * b.k) blasts.push(b);
    for (const m of f.mines) {
      if (m.team === t.team) continue;
      const k0 = Math.max(1, Math.ceil(M.arm - m.age));
      if (Math.hypot(m.x - t.x, m.y - t.y) < M.trigger + F.margin + reach * H) trig.push({ x: m.x, y: m.y, k0 });
    }
    return { paths, blasts, trig };
  }

  // flies one candidate: heading (dx, dy) at `scale` for `hold` ticks, then stopping. Returns the first tick it is hit (or H + 1)
  // and where it is after `look` ticks
  function fly(sim, t, th, c, others, look) {
    const H = F.horizon, sp = t.def.speed * c.scale, rr = t.r * 0.3 + F.margin, q = { x: t.x, y: t.y, r: t.r, vx: t.vx, vy: t.vy };
    let lx = t.x, ly = t.y, soft = 0, ghost = 0;
    for (let k = 1; k <= H; k++) {
      const go = k <= c.hold, dx = go ? c.dx : 0, dy = go ? c.dy : 0;
      q.vx += (dx * sp - q.vx) * 0.3; q.vy += (dy * sp - q.vy) * 0.3;
      if (!dx && !dy && Math.abs(q.vx) + Math.abs(q.vy) < 0.05) q.vx = q.vy = 0;
      q.x += q.vx; q.y += q.vy;
      S().resolveWalls(sim, q);
      for (const o of others) {
        let ex = q.x - o.x, ey = q.y - o.y;
        const min = q.r + o.r, d2 = ex * ex + ey * ey;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2) || 1; if (d2 < 1e-6) { ex = 1; ey = 0; }
        q.x = o.x + (ex / d) * min; q.y = o.y + (ey / d) * min;
        S().resolveWalls(sim, q);
      }
      if (k === look) { lx = q.x; ly = q.y; }
      for (const p of th.paths) {
        if (k > p.end || (p.owner === t.id && p.age + k - 1 < 8 && k < p.fb)) continue;
        const r = t.r + p.rad + F.margin;
        if (segDist2(q.x, q.y, p.xs[k - 1], p.ys[k - 1], p.xs[k], p.ys[k]) < r * r) return { k, lx, ly, soft };
      }
      for (const b of th.blasts) if (b.k === k && Math.hypot(q.x - b.x, q.y - b.y) < b.R + rr) return { k, lx, ly, soft };
      for (const m of th.trig) if (k >= m.k0 && Math.hypot(q.x - m.x, q.y - m.y) < M.trigger + F.margin) return { k, lx, ly, soft };
      if (!ghost) for (const p of th.ghost) {
        if (k > p.end) continue;
        const r = t.r + p.rad + F.margin;
        if (segDist2(q.x, q.y, p.xs[k - 1], p.ys[k - 1], p.xs[k], p.ys[k]) < r * r) { ghost = 2 - k / H; break; }
      }
    }
    for (const m of sim.mines) if (m.alive && Math.hypot(lx - m.x, ly - m.y) < (m.blast || M.blast) + t.r) soft = 1;
    return { k: H + 1, lx, ly, soft: soft * 1.5 + ghost * 2 };
  }

  function candidates(t, cmd) {
    const H = F.horizon, il = Math.hypot(cmd.mx, cmd.my), ix = il ? cmd.mx / il : 0, iy = il ? cmd.my / il : 0, prev = t.ai.fab, out = [];
    const bonus = (dx, dy, hold) => (prev && !prev.intent && Math.abs(prev.dx - dx) < 1e-6 && Math.abs(prev.dy - dy) < 1e-6 && (hold === H) === (prev.left === Infinity) ? 0.6 : 0);
    if (il) out.push({ dx: ix, dy: iy, scale: cmd.speed || 1, hold: H, pref: 2 });
    out.push({ dx: 0, dy: 0, scale: 1, hold: 0, pref: il ? -0.3 : 2 });
    if (prev && !prev.intent && prev.left > 0 && prev.left < H) out.push({ dx: prev.dx, dy: prev.dy, scale: 1, hold: prev.left, pref: 0.6 + (il ? prev.dx * ix + prev.dy * iy : 0) });
    for (let i = 0; i < F.dirs; i++) {
      const a = (i / F.dirs) * TAU, dx = Math.cos(a), dy = Math.sin(a), al = il ? dx * ix + dy * iy : 0;
      out.push({ dx, dy, scale: 1, hold: H, pref: al + bonus(dx, dy, H) });
      out.push({ dx, dy, scale: 1, hold: F.hold, pref: al - 0.1 + bonus(dx, dy, F.hold) });
    }
    return out.sort((a, b) => b.pref - a.pref);
  }

  // a shot each nearby opponent could fire at t right now: keeping clear of those keeps it out of point-blank range
  function latent(sim, t) {
    const out = [];
    for (const p of sim.players || [sim.player]) {
      if (!p || !p.alive || p.team === t.team) continue;
      const d = Math.hypot(t.x - p.x, t.y - p.y);
      if (d > F.latent) continue;
      const a = Math.atan2(t.y - p.y, t.x - p.x), reach = p.r + 8, x = p.x + Math.cos(a) * reach, y = p.y + Math.sin(a) * reach;
      if (S().solidPx(sim, x, y)) continue;
      out.push(trace(sim, { x, y, vx: Math.cos(a) * p.def.shellSpeed, vy: Math.sin(a) * p.def.shellSpeed, speed: p.def.shellSpeed, ric: p.def.ric, bounces: 0, age: 0, owner: p.id }, F.horizon, [], []));
    }
    return out;
  }

  function plan(sim, t, cmd) {
    const f = field(sim), th = relevant(t, f) || { paths: [], blasts: [], trig: [] };
    th.ghost = latent(sim, t);
    if (!th.paths.length && !th.blasts.length && !th.trig.length && !th.ghost.length) return null;
    const others = sim.tanks.filter((o) => o !== t && o.alive && Math.hypot(o.x - t.x, o.y - t.y) < 240);
    let best = null, bestScore = -1e9, worst = null;
    for (const c of candidates(t, cmd)) {
      if (best && c.pref <= bestScore) break;
      const r = fly(sim, t, th, c, others, 24);
      if (r.k > F.horizon) {
        const sc = c.pref - r.soft;
        if (sc > bestScore) { bestScore = sc; best = { c, r }; }
      } else if (!worst || r.k > worst.r.k) worst = { c, r };
    }
    return best || worst;
  }

  function adj(sim, t, cmd) {
    const ai = t.ai;
    cmd.e2 = true;
    ai.fabN = (ai.fabN || 0) + 1;
    if (ai.fabN % F.every && ai.fab) {
      const pv = ai.fab;
      if (pv.intent) return;
      if (pv.left > 0) { cmd.mx = pv.dx; cmd.my = pv.dy; cmd.speed = pv.scale; } else { cmd.mx = 0; cmd.my = 0; }
      pv.left--;
      return;
    }
    const ch = plan(sim, t, cmd);
    if (!ch) { ai.fab = null; t.read = null; return; }
    const c = ch.c;
    ai.fab = { dx: c.dx, dy: c.dy, scale: c.scale, left: c.hold >= F.horizon ? Infinity : c.hold - 1, k: ch.r.k, intent: c.pref === 2 };
    if (c.hold > 0) { cmd.mx = c.dx; cmd.my = c.dy; cmd.speed = c.scale; } else { cmd.mx = 0; cmd.my = 0; }
    t.read = !ai.fab.intent ? { x: ch.r.lx, y: ch.r.ly, safe: ch.r.k > F.horizon } : null;
  }

  RY.Enemies2.ADJ.fable = adj;
  RY.Fable = { field, trace, plan, relevant, fly };
})();
