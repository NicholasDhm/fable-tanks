(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TT = C.TILE, TAU = Math.PI * 2;
  const M = RY.ExpMods, S = () => RY.Sim, E = () => RY.Expedition, AI = () => RY.AI;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const hyp = Math.hypot;
  const key = (cx, cy) => cy * COLS + cx;
  const cellOf = (v) => Math.floor(v / CELL);
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

  // Inkwell Flats: darkness and lanterns. The room is dark except each player's lantern, live shells, flashes and the lantern posts,
  // which a shell (or a blast or a beam) lights for a while. Darkness is drawn only; the sim keeps it fair through aiAdjust: a hostile
  // fires only at a player it could see (lit ground, hearing range, a recent muzzle flash or an ink trail), otherwise it patrols.
  // Ink puddles slow tanks and mark them with a tread trail for a few seconds (marked tanks are seen by both sides).
  // Rows: n ink puddle (floor), l lantern post (floor under a small solid post). Room field `inkwell`: { dark, postDur }.
  const INK = {
    lant: 116, snuff: 54, lumen: 168, blot: 44, lantRate: 1.6,
    hear: 84, fired: 50, memory: 170, patrol: 0.6, repath: 30,
    post: { r: 150, body: 11, touch: 5, dur: 900, boss: 540 },
    mark: 180, slow: 0.55, pen: 2.5,
    flare: { muzzle: 58, muzzleT: 14, blastK: 2, blastMin: 90, blastT: 40, max: 14 }
  };

  // ---------- light: what a player's lantern, the posts and the flares light ----------
  function lantR(sim, st, p) {
    let r = (p.form === 'lumen' ? INK.lumen : INK.lant) * st.lant / INK.lant;
    if (st.dim[p.id] > 0) r = Math.min(r, INK.blot);
    return r;
  }
  // lit ground at (x, y); `skip` leaves one player's own lantern out (a lantern lights its tank, it does not make it seen from afar)
  function litAt(sim, st, x, y, skip) {
    if (!st.dark || st.dawn >= 1) return true;
    for (const q of st.posts) if (q.lit > 0 && hyp(q.x - x, q.y - y) < INK.post.r) return true;
    for (const f of st.flares) if (hyp(f.x - x, f.y - y) < f.r * f.t / f.max) return true;
    for (const p of sim.players) if (p !== skip && p.alive && hyp(p.x - x, p.y - y) < lantR(sim, st, p)) return true;
    return false;
  }
  // could hostile t see player p: close enough to hear, inside p's lantern light, p on lit ground, p just fired, or p is trailing ink
  function sees(sim, st, t, p) {
    if (!p || !p.alive) return false;
    if (!st.dark || st.dawn > 0.5) return true;
    const d = hyp(p.x - t.x, p.y - t.y);
    if (d < INK.hear || st.marks[p.id] > 0) return true;
    if (st.fired[p.id] != null && sim.exp.clock - st.fired[p.id] < INK.fired) return true;
    return (d < lantR(sim, st, p) || litAt(sim, st, p.x, p.y, p)) && S().lineClear(sim, t.x, t.y, p.x, p.y);
  }
  const inkAt = (st, cx, cy) => st.ink.has(key(cx, cy)) || !!(st.flood && st.flood.wet && st.flood.cells.has(key(cx, cy)));
  function addFlare(st, x, y, r, t) {
    st.flares.push({ x, y, r, t, max: t });
    if (st.flares.length > INK.flare.max) st.flares.shift();
  }
  function light(sim, st, q) {
    const was = q.lit > 0;
    q.lit = q.max = st.dur;
    if (!was) { st.lights++; ev(sim, 'expInkwellLight', { i: q.i, x: q.x, y: q.y }); }
  }
  function pushOut(st, t) {
    const min0 = INK.post.body + (t.r || 12);
    for (const q of st.posts) {
      let dx = t.x - q.x, dy = t.y - q.y, d = hyp(dx, dy);
      if (d >= min0) continue;
      if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
      t.x = q.x + dx / d * min0; t.y = q.y + dy / d * min0;
    }
  }
  // a tank's own path, kept apart from the AI's chase path so the two goals do not repath each other every tick
  function goTo(sim, t, gx, gy, cmd, sp) {
    const ai = t.ai, gc = cellOf(gx), gr = cellOf(gy);
    if (!ai.inkPath || --ai.inkRe <= 0 || ai.inkGc !== gc || ai.inkGr !== gr) {
      ai.inkPath = AI().astar(sim, cellOf(t.x), cellOf(t.y), gc, gr); ai.inkRe = INK.repath; ai.inkGc = gc; ai.inkGr = gr;
    }
    while (ai.inkPath.length && hyp(ai.inkPath[0].x - t.x, ai.inkPath[0].y - t.y) < 10) ai.inkPath.shift();
    const w = ai.inkPath[0] || { x: gx, y: gy }, dx = w.x - t.x, dy = w.y - t.y, d = hyp(dx, dy);
    if (d < 4) { cmd.mx = cmd.my = 0; return; }
    cmd.mx = dx / d; cmd.my = dy / d; cmd.speed = sp;
  }

  // ---------- the boss: The Gloam, a deep-ink angler ----------
  const BOSS = {
    body: 30, gulp: 26, lure: 13, eye: 13, maw: 17,
    lurk: { x: 21.5 * CELL, y: 8 * CELL }, centre: { x: 13 * CELL, y: 8 * CELL },
    wakeT: 100, air: 50,
    p1: { lurk: 110, aim: 72, lock: 26, speed: 9, maxLen: 620, over: 70, recover: 130, slam: 40, ret: 2.6, near: 150 },
    p2: { speed: 1.7, ring: [180, 250], shade: 105, every: 140, aim: 56, lock: 26, hit: 12, len: 330, tr: 13, caught: 150, flee: 1.0, start: 90 },
    p3: { aim: 56, lock: 26, aimInk: 38, lockInk: 22, maw: 90, spit: 64, blot: 54, dim: 300, gap: 40, warn: 100, flood: 280, ebb: 40, start: 80 }
  };
  // flood lanes of the third barrier, in grid cells: [axis, from, to] (rows for 'y', columns for 'x')
  const PATS = [
    [['y', 1, 2], ['y', 6, 7], ['y', 12, 13]],
    [['x', 2, 4], ['x', 10, 11], ['x', 19, 21]],
    [['y', 3, 4], ['y', 9, 10]],
    [['x', 6, 8], ['x', 14, 16], ['x', 22, 24]]
  ];
  const FS = ['warn', 'wet', 'ebb'];
  function floodCells(sim, pat) {
    const out = new Set();
    for (const [ax, a, b] of PATS[pat]) for (let v = a; v <= b; v++) {
      for (let u = 1; u < (ax === 'y' ? COLS - 1 : ROWS - 1); u++) {
        const cx = ax === 'y' ? u : v, cy = ax === 'y' ? v : u;
        if (sim.grid[cy] && sim.grid[cy][cx] === TT.FLOOR) out.add(key(cx, cy));
      }
    }
    return out;
  }
  const STATES = ['dormant', 'wake', 'fight', 'dying', 'dead'];
  const MODES = ['rise', 'lurk', 'aim', 'lunge', 'recover', 'return', 'stalk', 'caught', 'shriek', 'surface', 'centre'];
  const headPos = (b, d) => ({ x: b.x + Math.cos(b.ang) * d, y: b.y + Math.sin(b.ang) * d });
  // the lure bulb: swaying ahead of the jaw, or hanging where it dropped after a lunge (b.lp)
  function lurePos(b) {
    if (b.mode === 'recover' && b.lp) return { x: b.lp.x + Math.sin(b.t * 0.05) * 2, y: b.lp.y };
    const h = headPos(b, 24), a = b.ang + Math.sin(b.sway || 0) * 0.35 * (b.mode === 'aim' ? 0.3 : 1);
    return { x: h.x + Math.cos(a) * 34, y: h.y + Math.sin(a) * 34 };
  }
  const stOf = (sim) => sim.exp.inkwell;
  const byId = (sim, id) => sim.players.find((p) => p.id === id && p.alive) || null;
  function pickTarget(sim, b) {
    const ps = sim.players.filter((p) => p.alive);
    return ps.length ? ps[(b.shot || 0) % ps.length] : null;
  }
  function turnTo(b, x, y, rate) { b.ang += Math.max(-rate, Math.min(rate, wrap(Math.atan2(y - b.y, x - b.x) - b.ang))); }
  function moveTo(b, x, y, sp, face) {
    const dx = x - b.x, dy = y - b.y, d = hyp(dx, dy);
    if (d < 1e-3) return 0;
    const s = Math.min(sp, d);
    b.x += dx / d * s; b.y += dy / d * s;
    if (face !== false && d > 2) turnTo(b, x, y, 0.06);
    return d - s;
  }
  // grounded players inside a radius or a capsule lose one hit, once per attack key; flying and submerged forms meet the attack through reach()
  function bite(sim, b, k, r) {
    for (const p of sim.players) if (p.alive && M.grounded(p) && hyp(p.x - b.x, p.y - b.y) < r + p.r) M.hurt(sim, p, { cause: -30, shot: k });
  }
  function lash(sim, T) {
    for (const p of sim.players) if (p.alive && M.grounded(p) && M.segDist(p.x, p.y, T.x0, T.y0, T.x1, T.y1) < BOSS.p2.tr + p.r) M.hurt(sim, p, { cause: -30, shot: T.key });
  }
  // first solid point along a line, as a fraction
  function clip(sim, x0, y0, x1, y1) {
    const n = Math.ceil(hyp(x1 - x0, y1 - y0) / 8);
    for (let i = 1; i <= n; i++) if (S().solidPx(sim, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return (i - 1) / n;
    return 1;
  }

  // a tendril: aims (tracks, then locks), lashes along the line for a few ticks
  function startTendril(sim, b, inked) {
    const tg = pickTarget(sim, b);
    if (!tg) return;
    const P = b.phase === 3 ? BOSS.p3 : BOSS.p2, aim = inked ? P.aimInk : P.aim, lock = inked ? P.lockInk : P.lock;
    b.shot++;
    b.tend = { tid: tg.id, t: 0, aim, lock, tx: tg.x, ty: tg.y, x0: b.x, y0: b.y, x1: tg.x, y1: tg.y, key: 'gt' + b.shot, fast: inked ? 1 : 0 };
    aimTendril(sim, b);
    ev(sim, 'expInkwellCoil', { x: b.x, y: b.y, fast: inked ? 1 : 0 });
  }
  function aimTendril(sim, b) {
    const T = b.tend, dx = T.tx - b.x, dy = T.ty - b.y, d = hyp(dx, dy) || 1, ux = dx / d, uy = dy / d;
    T.x0 = b.x + ux * (BOSS.body - 6); T.y0 = b.y + uy * (BOSS.body - 6);
    const len = Math.min(BOSS.p2.len, d + 40), x1 = T.x0 + ux * len, y1 = T.y0 + uy * len, k = clip(sim, T.x0, T.y0, x1, y1);
    T.x1 = T.x0 + (x1 - T.x0) * k; T.y1 = T.y0 + (y1 - T.y0) * k;
  }
  // returns true while the tendril is busy
  function stepTendril(sim, b) {
    const T = b.tend;
    if (!T) return false;
    T.t++;
    if (T.t <= T.aim - T.lock) { const tg = byId(sim, T.tid); if (tg) { T.tx = tg.x; T.ty = tg.y; } aimTendril(sim, b); }
    else if (T.t === T.aim - T.lock + 1) { aimTendril(sim, b); ev(sim, 'expInkwellLock', { x: T.x1, y: T.y1 }); }
    if (T.t === T.aim + 1) ev(sim, 'expInkwellLash', { x0: T.x0, y0: T.y0, x1: T.x1, y1: T.y1 });
    if (T.t > T.aim) lash(sim, T);
    turnTo(b, T.tx, T.ty, 0.08);
    if (T.t >= T.aim + BOSS.p2.hit) { b.tend = null; return false; }
    return true;
  }

  // a dark point on a ring around the target, away from every lit circle; it likes to lurk in the shadow of an unlit post (the player's
  // chance: shoot that post), otherwise the nearest point wins
  function darkPoint(sim, st, b) {
    const tg = pickTarget(sim, b), P = BOSS.p2;
    if (!tg) return null;
    let best = null, bd = 1e9;
    for (let k = 0; k < 18; k++) {
      const a = sim.rng() * TAU, r = P.ring[0] + sim.rng() * (P.ring[1] - P.ring[0]);
      const x = tg.x + Math.cos(a) * r, y = tg.y + Math.sin(a) * r;
      if (x < CELL * 1.6 || y < CELL * 1.6 || x > W - CELL * 1.6 || y > H - CELL * 1.6) continue;
      if (lightIn(sim, st, x, y, 26)) continue;
      let d = hyp(x - b.x, y - b.y);
      for (const q of st.posts) if (q.lit <= 0 && hyp(q.x - x, q.y - y) < BOSS.p2.shade) { d -= 160; break; }
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }
  // is the boss's body on lit ground: a lit post, a flare or a player's lantern (margin m in px)
  function lightIn(sim, st, x, y, m) {
    for (const q of st.posts) if (q.lit > 0 && hyp(q.x - x, q.y - y) < INK.post.r + m) return true;
    for (const f of st.flares) if (hyp(f.x - x, f.y - y) < f.r * f.t / f.max + m) return true;
    for (const p of sim.players) if (p.alive && hyp(p.x - x, p.y - y) < lantR(sim, st, p) + m) return true;
    return false;
  }

  function phase1(sim, b, st) {
    const P = BOSS.p1;
    b.mt++;
    switch (b.mode) {
      case 'lurk': {
        moveTo(b, BOSS.lurk.x + Math.cos(b.t * 0.013) * 40, BOSS.lurk.y + Math.sin(b.t * 0.021) * 70, 1.2);
        b.lureB += (0.35 - b.lureB) * 0.05;
        const tg = pickTarget(sim, b);
        if (tg && (b.mt >= P.lurk || hyp(tg.x - b.x, tg.y - b.y) < P.near)) {
          b.mode = 'aim'; b.mt = 0; b.tid = tg.id; b.lx = tg.x; b.ly = tg.y;
          ev(sim, 'expInkwellAim', { x: b.x, y: b.y });
        }
        break;
      }
      case 'aim': {
        const tg = byId(sim, b.tid);
        if (b.mt <= P.aim - P.lock && tg) { b.lx = tg.x; b.ly = tg.y; }
        if (b.mt === P.aim - P.lock) ev(sim, 'expInkwellLock', { x: b.lx, y: b.ly });
        turnTo(b, b.lx, b.ly, 0.09);
        b.lureB += (1 - b.lureB) * 0.08;
        if (b.mt >= P.aim) {
          const dx = b.lx - b.x, dy = b.ly - b.y, d = hyp(dx, dy) || 1;
          b.ang = Math.atan2(dy, dx);
          b.lunge = { ux: dx / d, uy: dy / d, left: Math.min(P.maxLen, d + P.over), x0: b.x, y0: b.y };
          b.mode = 'lunge'; b.mt = 0; b.shot++;
          ev(sim, 'expInkwellLunge', { x: b.x, y: b.y, ang: b.ang });
        }
        break;
      }
      case 'lunge': {
        const L = b.lunge, sp = Math.min(P.speed, L.left), nx = b.x + L.ux * sp, ny = b.y + L.uy * sp;
        const hx = nx + L.ux * (BOSS.body - 4), hy = ny + L.uy * (BOSS.body - 4);
        if (S().solidPx(sim, hx, hy)) { endLunge(sim, b, true); break; }
        b.x = nx; b.y = ny; L.left -= sp;
        bite(sim, b, 'gl' + b.shot, BOSS.body + 4);
        if (L.left <= 0) endLunge(sim, b, false);
        break;
      }
      case 'recover':
        b.lureB += (0.9 - b.lureB) * 0.1;
        if (b.mt >= P.recover + (b.slam ? P.slam : 0)) { b.mode = 'return'; b.mt = 0; b.slam = 0; b.lp = null; }
        break;
      case 'return':
        b.lureB += (0.35 - b.lureB) * 0.05;
        if (moveTo(b, BOSS.lurk.x, BOSS.lurk.y, P.ret) < 4) { b.mode = 'lurk'; b.mt = 0; }
        break;
      default: b.mode = 'lurk'; b.mt = 0;
    }
  }
  // the lure drops ahead of the jaw (or behind the head when the jaw is against a wall) and stays there for the window
  function endLunge(sim, b, slam) {
    b.mode = 'recover'; b.mt = 0; b.slam = slam ? 1 : 0;
    const f = headPos(b, 58);
    const open = !S().solidPx(sim, f.x, f.y) && !S().solidPx(sim, f.x, f.y - BOSS.lure) && f.x > CELL && f.y > CELL && f.x < W - CELL && f.y < H - CELL;
    b.lp = open ? f : headPos(b, -44);
    ev(sim, slam ? 'expInkwellSlam' : 'expInkwellSettle', { x: b.x, y: b.y });
  }

  function phase2(sim, b, st) {
    const P = BOSS.p2;
    b.mt++;
    b.eye = lightIn(sim, st, b.x, b.y, 0);
    b.lureB += (0.12 - b.lureB) * 0.05;
    if (b.mode === 'caught') {
      // dazzled: crawls away from the light; attacks wait
      let fx = 0, fy = 0;
      for (const q of st.posts) if (q.lit > 0) { const d = hyp(b.x - q.x, b.y - q.y) || 1; if (d < INK.post.r + 30) { fx += (b.x - q.x) / d; fy += (b.y - q.y) / d; } }
      for (const p of sim.players) if (p.alive) { const d = hyp(b.x - p.x, b.y - p.y) || 1; if (d < 160) { fx += (b.x - p.x) / d; fy += (b.y - p.y) / d; } }
      const l = hyp(fx, fy);
      if (l > 0.01) moveTo(b, b.x + fx / l * 20, b.y + fy / l * 20, P.flee * (b.mt > P.caught ? 1.7 : 1), false);
      keepIn(b);
      if (b.mt >= P.caught && !b.eye) { b.mode = 'stalk'; b.mt = 0; b.cool = 60; b.wp = null; }
      return;
    }
    if (b.eye) {
      b.tend = null; b.mode = 'caught'; b.mt = 0;
      ev(sim, 'expInkwellCaught', { x: b.x, y: b.y });
      return;
    }
    if (!b.wp || --b.wpT <= 0 || hyp(b.wp.x - b.x, b.wp.y - b.y) < 8) { b.wp = darkPoint(sim, st, b); b.wpT = 90; }
    if (b.wp && !b.tend) moveTo(b, b.wp.x, b.wp.y, P.speed);
    else if (b.wp) moveTo(b, b.wp.x, b.wp.y, P.speed * 0.35, false);
    keepIn(b);
    if (stepTendril(sim, b)) return;
    if (--b.cool <= 0) { startTendril(sim, b, false); b.cool = P.every; }
  }
  const keepIn = (b) => { b.x = Math.max(CELL + 24, Math.min(W - CELL - 24, b.x)); b.y = Math.max(CELL + 24, Math.min(H - CELL - 24, b.y)); };

  function phase3(sim, b, st) {
    const P = BOSS.p3, F = st.flood;
    b.mt++;
    moveTo(b, BOSS.centre.x + Math.cos(b.t * 0.01) * 36, BOSS.centre.y + Math.sin(b.t * 0.014) * 24, 0.8, false);
    b.lureB += (0.5 - b.lureB) * 0.05;
    if (F) {
      F.t++;
      if (F.s === 'warn' && F.t >= P.warn) { F.s = 'wet'; F.t = 0; ev(sim, 'expInkwellFlood', { pat: F.pat }); }
      else if (F.s === 'wet' && F.t >= P.flood) { F.s = 'ebb'; F.t = 0; }
      else if (F.s === 'ebb' && F.t >= P.ebb) { F.pat = (F.pat + 1) % PATS.length; F.cells = floodCells(sim, F.pat); F.s = 'warn'; F.t = 0; ev(sim, 'expInkwellWarn', { pat: F.pat }); }
      F.wet = F.s === 'wet';
    }
    stepBlobs(sim, b, st);
    if (b.maw > 0) b.maw--;
    if (b.tend) { if (!stepTendril(sim, b)) b.maw = P.maw; return; }
    const tg = pickTarget(sim, b);
    if (tg) turnTo(b, tg.x, tg.y, 0.04);
    if (b.maw > 0 || --b.cool > 0 || !tg) return;
    b.cool = P.gap;
    if (b.atk++ % 2 === 0) spit(sim, b, st, tg);
    else startTendril(sim, b, inkAt(st, cellOf(tg.x), cellOf(tg.y)) || st.marks[tg.id] > 0);
  }
  function spit(sim, b, st, tg) {
    const P = BOSS.p3, lit = st.posts.filter((q) => q.lit > 0);
    let x = tg.x + (tg.vx || 0) * 24, y = tg.y + (tg.vy || 0) * 24;
    if (lit.length && sim.rng() < 0.6) { lit.sort((a, c) => hyp(a.x - tg.x, a.y - tg.y) - hyp(c.x - tg.x, c.y - tg.y)); x = lit[0].x; y = lit[0].y; }
    const f = S().nearestFree(sim, x, y) || { x, y }, h = headPos(b, 30);
    b.blobs.push({ x0: h.x, y0: h.y, x1: f.x, y1: f.y, t: 0, dur: P.spit });
    b.maw = P.maw;
    ev(sim, 'expInkwellSpit', { x: h.x, y: h.y, tx: f.x, ty: f.y });
  }
  function stepBlobs(sim, b, st) {
    const P = BOSS.p3;
    for (const o of b.blobs) {
      if (++o.t < o.dur) continue;
      o.done = true;
      for (const q of st.posts) if (q.lit > 0 && hyp(q.x - o.x1, q.y - o.y1) < P.blot + INK.post.body) { q.lit = 0; ev(sim, 'expInkwellSnuff', { i: q.i, x: q.x, y: q.y }); }
      for (const p of sim.players) if (p.alive && M.grounded(p) && hyp(p.x - o.x1, p.y - o.y1) < P.blot + p.r) { st.dim[p.id] = P.dim; st.marks[p.id] = INK.mark; }
      ev(sim, 'expInkwellBlot', { x: o.x1, y: o.y1 });
    }
    b.blobs = b.blobs.filter((o) => !o.done);
  }

  // the transition beats: barrier 1 broke (shriek, lights out, back into the dark), barrier 2 broke (back to the centre, the ink rises)
  function beat(sim, b, st) {
    b.mt++;
    stepBlobs(sim, b, st);
    if (b.mode === 'shriek') {
      if (b.mt < 50) { b.ang += Math.sin(b.mt * 0.6) * 0.08; return; }
      moveTo(b, BOSS.lurk.x, BOSS.lurk.y, 3);
    } else if (b.mode === 'surface') {
      moveTo(b, BOSS.centre.x, BOSS.centre.y, 2.4);
      b.lureB += (0.5 - b.lureB) * 0.04;
    }
  }

  function dying(sim, b, st) {
    b.dieT++;
    st.dawn = Math.min(1, b.dieT / 150);
    if (st.flood) { st.flood.s = 'ebb'; st.flood.wet = false; st.flood.t = Math.min(st.flood.t + 1, BOSS.p3.ebb); }
    // the lights come back up one post at a time
    st.posts.forEach((q, i) => { if (b.dieT === 30 + i * 12) light(sim, st, q); });
    b.ang += Math.sin(b.dieT * 0.4) * 0.05 * (1 - b.dieT / 200);
    if (b.dieT >= 200) { b.state = 'dead'; ev(sim, 'expInkwellGone', { x: b.x, y: b.y }); }
  }

  function tick(sim, b) {
    const st = stOf(sim);
    b.t++; b.sway += 0.035;
    if (b.hitT > 0) b.hitT--;
    if (b.state === 'wake') {
      b.wakeT++;
      b.lureB = Math.min(0.6, b.wakeT / 120);
      if (b.wakeT >= BOSS.wakeT) { b.state = 'fight'; b.mode = 'lurk'; b.mt = 0; }
      return;
    }
    if (b.state === 'dying') { dying(sim, b, st); return; }
    if (b.state !== 'fight') return;
    if (b.trans > 0) { beat(sim, b, st); return; }
    if (b.stun > 0) {
      b.stun--;
      if (b.phase === 2) b.eye = lightIn(sim, st, b.x, b.y, 0);
      if (b.phase === 3) { stepBlobs(sim, b, st); if (b.maw > 0) b.maw--; }
      return;
    }
    if (b.phase === 1) phase1(sim, b, st); else if (b.phase === 2) phase2(sim, b, st); else phase3(sim, b, st);
  }

  M.register({
    id: 'inkwell', label: 'Darkness', howto: ['Darkness', 'shoot lantern posts alight; hostiles in the dark only fire at what they can see; ink spills slow you and leave tracks'],
    symbols: { n: 'floor', l: 'floor' },

    parse(room, cells, err) {
      const cfg = room.inkwell || {}, ink = [], posts = [];
      for (const c of cells) {
        if (c.cx < 1 || c.cy < 1 || c.cx > COLS - 2 || c.cy > ROWS - 2) err(`${c.ch} on the border at ${c.cx},${c.cy}`);
        if (c.ch === 'n') ink.push(key(c.cx, c.cy)); else posts.push({ cx: c.cx, cy: c.cy });
      }
      const dur = cfg.postDur != null ? cfg.postDur : room.boss ? INK.post.boss : INK.post.dur;
      if (!(dur >= 60)) err(`postDur ${dur} (at least 60 ticks)`);
      return { ink, posts, dur, dark: cfg.dark !== false };
    },
    room(sim, cfg) {
      const posts = cfg.posts.map((q, i) => ({ i, cx: q.cx, cy: q.cy, x: (q.cx + 0.5) * CELL, y: (q.cy + 0.5) * CELL, lit: 0, max: cfg.dur }));
      return {
        dark: cfg.dark, dur: cfg.dur, ink: new Set(cfg.ink), posts, postAt: new Set(posts.map((q) => key(q.cx, q.cy))),
        flares: [], marks: {}, dim: {}, fired: {}, lant: INK.lant, lantGoal: INK.lant, dawn: 0, flood: null, lights: 0
      };
    },

    pre(sim, st) {
      for (const q of st.posts) if (q.lit > 0 && --q.lit === 0) ev(sim, 'expInkwellOut', { i: q.i, x: q.x, y: q.y });
      for (const f of st.flares) f.t--;
      if (st.flares.length) st.flares = st.flares.filter((f) => f.t > 0);
      for (const k in st.marks) if (--st.marks[k] <= 0) delete st.marks[k];
      for (const k in st.dim) if (--st.dim[k] <= 0) delete st.dim[k];
      if (st.lant !== st.lantGoal) st.lant += Math.max(-INK.lantRate, Math.min(INK.lantRate, st.lantGoal - st.lant));
    },
    // muzzle flashes light the dark for a moment, and a player who fired is seen for a moment
    post(sim, st) {
      for (const e of sim.events) {
        if (e.type !== 'fire') continue;
        addFlare(st, e.x, e.y, INK.flare.muzzle, INK.flare.muzzleT);
        if (e.team === 'p') st.fired[e.id] = sim.exp.clock;
      }
    },
    onTank(sim, st, t, cx, cy) { if (inkAt(st, cx, cy)) st.marks[t.id] = INK.mark; },
    speed: (sim, st, t) => (M.grounded(t) && inkAt(st, cellOf(t.x), cellOf(t.y)) ? INK.slow : 1),
    shellStep(sim, st, s) {
      for (const q of st.posts) if (hyp(s.x - q.x, s.y - q.y) < INK.post.body + INK.post.touch) light(sim, st, q);
      return false;
    },

    // the posts: a small round solid on a floor cell
    idle: (sim, st) => st.posts.length === 0,
    solid(sim, st, x, y) {
      for (const q of st.posts) if (Math.abs(q.x - x) < INK.post.body && Math.abs(q.y - y) < INK.post.body && hyp(q.x - x, q.y - y) < INK.post.body) return true;
      return false;
    },
    block: (sim, st, cx, cy) => st.postAt.has(key(cx, cy)),
    overlap(sim, st, x, y, r) { for (const q of st.posts) if (hyp(q.x - x, q.y - y) < INK.post.body + r) return true; return false; },
    collide: (sim, st, t) => pushOut(st, t),
    eject: (sim, st, t) => pushOut(st, t),
    blast(sim, st, x, y, radius) {
      addFlare(st, x, y, Math.max(INK.flare.blastMin, radius * INK.flare.blastK), INK.flare.blastT);
      for (const q of st.posts) if (hyp(q.x - x, q.y - y) < radius + INK.post.body) light(sim, st, q);
    },
    // Lumen and Reefjaw beams stop at a post and light it
    beamStop(sim, st, x0, y0, x1, y1) {
      const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, l = Math.sqrt(l2);
      if (l < 1) return null;
      let best = null, hit = null;
      for (const q of st.posts) {
        const u = ((q.x - x0) * dx + (q.y - y0) * dy) / l2;
        if (u < 0 || u > 1) continue;
        const d = hyp(x0 + dx * u - q.x, y0 + dy * u - q.y);
        if (d >= INK.post.body) continue;
        const f = Math.max(0, u - Math.sqrt(INK.post.body * INK.post.body - d * d) / l);
        if (best == null || f < best) { best = f; hit = q; }
      }
      if (hit) light(sim, st, hit);
      return best;
    },

    penalty(sim, st, pen) {
      for (const k of st.ink) pen[k] += INK.pen;
      if (st.flood && st.flood.s !== 'ebb') for (const k of st.flood.cells) pen[k] += 4;
    },
    aiAdjust(sim, st, t, cmd) {
      if (!st.dark || st.dawn > 0.5) return;
      const ai = t.ai, p = AI().target(sim, t);
      if (sees(sim, st, t, p)) { ai.inkSeen = { x: p.x, y: p.y, at: sim.exp.clock }; ai.inkPg = null; return; }
      cmd.fire = false; cmd.mortar = null; cmd.mine = false;
      for (const q of sim.players) if (q !== p && sees(sim, st, t, q)) { ai.inkSeen = { x: q.x, y: q.y, at: sim.exp.clock }; cmd.aim = Math.atan2(q.y - t.y, q.x - t.x); return; }
      // keep an escape from a firing line and a live dodge; otherwise investigate the last sighting, then patrol
      if (ai.esc || (ai.dodgeOn && AI().dodgeVec(sim, t))) return;
      const mem = ai.inkSeen && sim.exp.clock - ai.inkSeen.at < INK.memory ? ai.inkSeen : null;
      if (mem && hyp(mem.x - t.x, mem.y - t.y) > 26) goTo(sim, t, mem.x, mem.y, cmd, 0.85);
      else {
        ai.inkSeen = null;
        if (!ai.inkPg || --ai.inkPgT <= 0 || hyp(ai.inkPg.x - t.x, ai.inkPg.y - t.y) < 22) { ai.inkPg = AI().randomFreeCell(sim, t, 5); ai.inkPgT = 260; }
        if (ai.inkPg) goTo(sim, t, ai.inkPg.x, ai.inkPg.y, cmd, INK.patrol); else { cmd.mx = cmd.my = 0; }
      }
      if (cmd.mx || cmd.my) cmd.aim = Math.atan2(cmd.my, cmd.mx);
    },

    // co-op: posts, flares, marks, blots, the lantern size, the dawn and the flood lanes
    pack(sim, st) {
      const a = [Math.round(st.lant), Math.round(st.dawn * 100), st.posts.length];
      for (const q of st.posts) a.push(Math.ceil(q.lit / 4), Math.ceil(q.max / 4));
      a.push(st.flares.length);
      for (const f of st.flares) a.push(Math.round(f.x), Math.round(f.y), Math.round(f.r), f.t, f.max);
      for (const o of [st.marks, st.dim]) { const ks = Object.keys(o); a.push(ks.length); for (const k of ks) a.push(+k, o[k]); }
      const F = st.flood;
      a.push(F ? F.pat : -1, F ? FS.indexOf(F.s) : 0, F ? F.t : 0);
      return a;
    },
    unpack(sim, st, a, b, k, span, n) {
      let i = 0;
      st.lant = n[i++]; st.dawn = n[i++] / 100;
      const np = n[i++];
      for (let j = 0; j < np; j++) { const q = st.posts[j], lit = n[i++] * 4, mx = n[i++] * 4; if (q) { q.lit = lit; q.max = mx || q.max; } }
      const nf = n[i++]; st.flares = [];
      for (let j = 0; j < nf; j++) { st.flares.push({ x: n[i], y: n[i + 1], r: n[i + 2], t: n[i + 3], max: n[i + 4] }); i += 5; }
      for (const f of ['marks', 'dim']) { const nk = n[i++], o = {}; for (let j = 0; j < nk; j++) { o[n[i]] = n[i + 1]; i += 2; } st[f] = o; }
      const pat = n[i++], s = n[i++], t = n[i++];
      if (pat < 0) st.flood = null;
      else {
        if (!st.flood || st.flood.pat !== pat) st.flood = { pat, cells: floodCells(sim, pat) };
        Object.assign(st.flood, { s: FS[s], t, wet: FS[s] === 'wet' });
      }
    },

    boss: {
      title: () => ({ name: 'The Gloam', sub: 'deep-ink angler' }),
      wake: 50,
      at: { x: BOSS.lurk.x, y: BOSS.lurk.y },
      phases: (cfg) => { const hp = cfg.hp || [6, 6, 8]; return [{ hp: hp[0], trans: 150 }, { hp: hp[1], trans: 170 }, { hp: hp[2] }]; },
      parse(cfg, err) { if (cfg.hp != null && !(Array.isArray(cfg.hp) && cfg.hp.length === 3 && cfg.hp.every((v) => v > 0))) err(`hp ${JSON.stringify(cfg.hp)} (three positive numbers)`); },
      init: () => ({ t: 0, sway: 0, wakeT: 0, x: BOSS.lurk.x, y: BOSS.lurk.y, ang: Math.PI, mode: 'rise', mt: 0, lureB: 0, hitT: 0, stun: 0, acc: 0,
        shot: 0, tid: 0, lx: BOSS.lurk.x, ly: BOSS.lurk.y, lunge: null, lp: null, slam: 0, eye: false, tend: null, wp: null, wpT: 0, cool: 0,
        maw: 0, blobs: [], atk: 0, dieT: 0 }),
      // Time Fold slows it: whole ticks at sim.foldK
      step(sim, b) {
        b.acc += sim.foldK || 1;
        while (b.acc >= 1 && b.state !== 'dead') { b.acc -= 1; tick(sim, b); }
      },
      phaseEnd(sim, b, phase) {
        const st = stOf(sim);
        b.tend = null; b.maw = 0; b.stun = 0; b.eye = false; b.lunge = null; b.lp = null; b.mt = 0;
        for (const q of st.posts) q.lit = 0;
        if (phase === 1) { b.mode = 'shriek'; st.lantGoal = INK.snuff; ev(sim, 'expInkwellShriek', { x: b.x, y: b.y }); }
        else { b.mode = 'surface'; st.lantGoal = INK.lant; ev(sim, 'expInkwellRise', { x: b.x, y: b.y }); }
      },
      phaseStart(sim, b, phase) {
        const st = stOf(sim);
        b.mt = 0; b.blobs = [];
        if (phase === 2) { b.mode = 'stalk'; b.cool = BOSS.p2.start; b.wp = null; }
        else { b.mode = 'centre'; b.cool = BOSS.p3.start; b.atk = 0; st.flood = { pat: 0, s: 'warn', t: 0, cells: floodCells(sim, 0), wet: false }; ev(sim, 'expInkwellWarn', { pat: 0 }); }
      },
      // barrier 1: the lure bulb after a lunge; barrier 2: the eye, only on lit ground; barrier 3: the open maw between attacks
      points(sim, b) {
        if (b.phase === 1) { const q = lurePos(b); return [{ id: 1, x: q.x, y: q.y, r: BOSS.lure, open: b.mode === 'recover' }]; }
        if (b.phase === 2) { const q = headPos(b, 14); return [{ id: 2, x: q.x, y: q.y, r: BOSS.eye, open: !!b.eye }]; }
        const q = headPos(b, 30); return [{ id: 3, x: q.x, y: q.y, r: BOSS.maw, open: b.maw > 0 }];
      },
      damage: (kind, n) => (kind === 'stun' ? 0 : kind === 'tank' ? Math.min(n, 1) : kind === 'blast' || kind === 'power' ? 2 : 1),
      die(sim, b) {
        const st = stOf(sim);
        b.state = 'dying'; b.dieT = 0; b.tend = null; b.blobs = []; b.maw = 0; b.eye = false;
        st.lantGoal = INK.lant;
        ev(sim, 'expInkwellDown', { x: b.x, y: b.y });
      },
      // shells: an open weak point takes them; the inky body swallows the rest
      shellHit(sim, b, s, x, y, wall) {
        if (wall || b.state === 'dormant' || b.state === 'dead') return false;
        if (b.state === 'fight' && E().strike(sim, (pt) => M.ptDist(pt, x, y) < (s.rad || 3), 'shell') > 0) { s.alive = false; ev(sim, 'shellHit', { x, y }); return true; }
        if (b.state === 'dying' || (b.state === 'wake' && b.wakeT < 40)) return false;
        if (hyp(x - b.x, y - b.y) < BOSS.gulp) { s.alive = false; ev(sim, 'expInkwellSplash', { x, y }); return true; }
        return false;
      },
      affect(sim, b, what, o) {
        if (what === 'pull' && b.mode !== 'lunge') { const d = hyp(o.x - b.x, o.y - b.y) || 1; b.x += (o.x - b.x) / d * 1.2; b.y += (o.y - b.y) / d * 1.2; keepIn(b); }
        else if (what === 'stun') { b.stun = 70; b.tend = null; if (b.mode === 'lunge' || b.mode === 'aim') endLunge(sim, b, true); }
        else if (what === 'grapple') b.stun = Math.max(b.stun, 24);
      },
      // a burrowed or submerged form cannot pass under the body
      body(sim, b, cx, cy) {
        if (b.state !== 'fight' && b.state !== 'wake') return false;
        const x = Math.max(cx * CELL, Math.min(b.x, cx * CELL + CELL)), y = Math.max(cy * CELL, Math.min(b.y, cy * CELL + CELL));
        return hyp(b.x - x, b.y - y) < BOSS.body - 6;
      },
      collide(sim, b, t) {
        if (!M.grounded(t) || (b.state !== 'fight' && !(b.state === 'wake' && b.wakeT > 40))) return;
        let dx = t.x - b.x, dy = t.y - b.y, d = hyp(dx, dy);
        const min = BOSS.body + t.r;
        if (d >= min) return;
        if (d < 1e-6) { dx = -1; dy = 0; d = 1; }
        t.x = b.x + dx / d * min; t.y = b.y + dy / d * min;
      },
      // what reaches a flying or submerged form: the lunge, a lashing tendril, and a snap of the jaws at anything above or below the body
      reach(sim, b, x, y, r) {
        if (b.state !== 'fight' || b.trans > 0) return null;
        if (b.mode === 'lunge' && hyp(x - b.x, y - b.y) < BOSS.body + 4 + r) return 'gl' + b.shot;
        const T = b.tend;
        if (T && T.t > T.aim && M.segDist(x, y, T.x0, T.y0, T.x1, T.y1) < BOSS.p2.tr + r) return T.key;
        if (hyp(x - b.x, y - b.y) < BOSS.body + r + 6) return 'gb' + Math.floor(b.t / BOSS.air);
        return null;
      },
      danger(sim, b, x, y, rad) {
        if (b.state !== 'fight') return false;
        if ((b.mode === 'aim' || b.mode === 'lunge') && M.segDist(x, y, b.x, b.y, b.lx, b.ly) < BOSS.body + rad) return true;
        const T = b.tend;
        return !!(T && M.segDist(x, y, T.x0, T.y0, T.x1, T.y1) < BOSS.p2.tr + rad);
      },
      pack(b) {
        const T = b.tend, a = [STATES.indexOf(b.state), MODES.indexOf(b.mode), b.hp, Math.round(b.x), Math.round(b.y), Math.round(b.ang * 100), b.t, b.wakeT, b.hitT || 0,
          Math.round(b.lureB * 100), b.maw, b.dieT, b.stun, b.mt, b.eye ? 1 : 0, Math.round(b.lx), Math.round(b.ly), b.lp ? 1 : 0, b.lp ? Math.round(b.lp.x) : 0, b.lp ? Math.round(b.lp.y) : 0, b.slam];
        if (T) a.push(1, Math.round(T.x0), Math.round(T.y0), Math.round(T.x1), Math.round(T.y1), T.t, T.aim, T.lock, T.fast); else a.push(0);
        a.push(b.blobs.length);
        for (const o of b.blobs) a.push(Math.round(o.x0), Math.round(o.y0), Math.round(o.x1), Math.round(o.y1), o.t, o.dur);
        return a;
      },
      unpack(b, a) {
        const h = a.slice(2);
        Object.assign(b, { state: STATES[a[0]], mode: MODES[a[1]], hp: h[0], x: h[1], y: h[2], ang: h[3] / 100, t: h[4], sway: h[4] * 0.035, wakeT: h[5], hitT: h[6], lureB: h[7] / 100,
          maw: h[8], dieT: h[9], stun: h[10], mt: h[11], eye: !!h[12], lx: h[13], ly: h[14], lp: h[15] ? { x: h[16], y: h[17] } : null, slam: h[18] });
        let i = 21;
        if (a[i++]) { b.tend = { x0: a[i], y0: a[i + 1], x1: a[i + 2], y1: a[i + 3], t: a[i + 4], aim: a[i + 5], lock: a[i + 6], fast: a[i + 7] }; i += 8; } else b.tend = null;
        const nb = a[i++]; b.blobs = [];
        for (let j = 0; j < nb; j++) { b.blobs.push({ x0: a[i], y0: a[i + 1], x1: a[i + 2], y1: a[i + 3], t: a[i + 4], dur: a[i + 5] }); i += 6; }
      }
    }
  });

  RY.Inkwell = { INK, BOSS, PATS, litAt, sees, lantR, inkAt, lurePos, headPos, floodCells, lightIn };

  RY.Rooms.add({
    id: 'inkwell', name: 'Inkwell Flats', blurb: 'A night-shift ink works in the dark: shoot the lanterns alight, mind the spills.', order: 40, mods: ['inkwell'],
    palette: { floor: '#0e1526', floor2: '#111a2e', line: 'rgba(120,150,220,0.06)', wall: '#d8d1bb', wallTop: '#ede6d0', wallSide: '#8e866f', brk: '#c4909b', brkTop: '#dbaab4', brkSide: '#8a5864' },
    rooms: [
      { name: 'Night Shift', exit: { side: 'R', at: 6, n: 3 }, rows: [
        '........ ........ ........',
        '..##.... ........ ....##..',
        '..#..... ..l..... .....#..',
        '........ ........ ........',
        '....l... ...nnn.. ........',
        '........ ..nnnnn. ...D....',
        'P....... ..nnnnn. ........',
        '........ ...nnn.. ......l.',
        '........ ........ ........',
        '....l... ........ ..D.....',
        '........ ..##.... ........',
        '..#..... ........ .l...#..',
        '..##.... ........ ....##..',
        '........ ........ ........'] },
      { name: 'Blotting Hall', exit: { side: 'B', at: 11, n: 3 }, rows: [
        '........ ........ ........',
        '.l...... ..####.. ......l.',
        '........ ........ ........',
        '...nnnn. ........ ...T....',
        '...nnnn. ...l.... ........',
        '........ ........ ..##....',
        '..#..... ..nnnn.. ..##....',
        '..#..... ..nnnn.. ........',
        '........ ........ ...X....',
        '........ ....l... ........',
        '.....D.. ........ .nnnn...',
        '..####.. ........ .nnnnM..',
        '........ ........ ........',
        '..4..... ........ ........'] },
      { name: 'Tap Room', sealed: true, exit: { side: 'R', at: 9, n: 3 }, rows: [
        '........ ........ ........',
        '........ ........ ........',
        '..l..... ........ .....l..',
        '....###. ........ .###....',
        '........ ........ ........',
        '.B...... ...nn... ......C.',
        '......l. ..nnnn.. .l......',
        '........ ..nnnn.. ........',
        '........ ...nn... ........',
        '.G...... ........ ......D.',
        '....###. ........ .###....',
        '..l..... ........ .....l..',
        '........ ...Z.... ........',
        '..2..... ........ ........'] },
      { name: 'Press Line', exit: { side: 'R', at: 6, n: 3 }, gates: [{ w: 'T', at: 8, th: 2, ph: 0 }, { w: 'T', at: 17, th: 1, ph: 150 }], rows: [
        '........ ........ ........',
        '..l..... ........ ...l....',
        '........ ........ ........',
        '....x... ..>>>>>> ....M...',
        '........ ........ ........',
        '.###.... ..nnn... ..###...',
        '........ ..nnn..l ........',
        '........ ..nnn... ....L...',
        '........ ........ ........',
        '.....b.. ....F... ........',
        '........ ........ ..x.....',
        '...l.... .<<<<<<. ....T...',
        '........ ........ .....C..',
        '........ ...nnnn. ........'] },
      { name: 'The Gloam', boss: { mod: 'inkwell' }, rows: [
        '........ ........ ........',
        '.2...... ....l... ........',
        '...l.... ........ ....l...',
        '........ ........ ........',
        '........ #......# ........',
        '........ ........ ........',
        '........ ........ ........',
        '.......l ........ .l......',
        '........ ........ ........',
        '........ ........ ........',
        '........ #......# ........',
        '........ ........ ........',
        '.1.l.... ........ ....l...',
        '........ ....l... ........'] }
    ]
  });
})();
