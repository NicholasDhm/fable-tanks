(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TAU = Math.PI * 2;
  const S = () => RY.Sim;

  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

  function minePenalty(sim) {
    if (!sim.mines.length && !sim.exp) return null;
    const pen = new Float32Array(COLS * ROWS);
    if (sim.exp) RY.Expedition.addPenalty(sim, pen);
    for (const m of sim.mines) {
      if (!m.alive) continue;
      for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) {
        if (Math.hypot((cx + 0.5) * CELL - m.x, (cy + 0.5) * CELL - m.y) < C.MINE.blast + 12) pen[cy * COLS + cx] += 10;
      }
    }
    return pen;
  }

  // 8-way A* over floor cells; returns waypoints (cell centres) excluding the start cell.
  // If the goal is unreachable the path leads to the explored cell closest to it.
  function astar(sim, sc, sr, gc, gr) {
    const N = COLS * ROWS, g = new Float32Array(N).fill(1e9), f = new Float32Array(N), prev = new Int16Array(N).fill(-1);
    const closed = new Uint8Array(N), pen = minePenalty(sim);
    const h = (c, r) => { const dx = Math.abs(c - gc), dy = Math.abs(r - gr); return dx + dy - 0.586 * Math.min(dx, dy); };
    const s = sr * COLS + sc, goal = gr * COLS + gc;
    g[s] = 0; f[s] = h(sc, sr);
    const open = [s];
    let best = s, bestH = h(sc, sr);
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]]) bi = i;
      const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === goal) { best = cur; break; }
      const cc = cur % COLS, cr = (cur / COLS) | 0;
      const hh = h(cc, cr);
      if (hh < bestH) { bestH = hh; best = cur; }
      for (const [dx, dy, w] of DIRS) {
        const nc = cc + dx, nr = cr + dy;
        if (nc < 1 || nr < 1 || nc >= COLS - 1 || nr >= ROWS - 1 || S().blockCell(sim, nc, nr)) continue;
        if (dx && dy && (S().blockCell(sim, cc + dx, cr) || S().blockCell(sim, cc, cr + dy))) continue;
        const ni = nr * COLS + nc;
        if (closed[ni]) continue;
        const ng = g[cur] + w + (pen ? pen[ni] : 0);
        if (ng < g[ni]) { g[ni] = ng; prev[ni] = cur; f[ni] = ng + h(nc, nr); open.push(ni); }
      }
    }
    const path = [];
    for (let c = best; c !== s && c >= 0; c = prev[c]) path.push({ x: ((c % COLS) + 0.5) * CELL, y: (((c / COLS) | 0) + 0.5) * CELL });
    return path.reverse();
  }

  // nearest living player; sim.player when it is the only one
  function target(sim, t) {
    if (sim.mim) return RY.Mimic.target(sim, t);
    const ps = sim.players;
    if (!ps || ps.length < 2) return sim.player;
    let best = null, bd = 1e12;
    for (const p of ps) {
      if (!p.alive) continue;
      const d = (p.x - t.x) * (p.x - t.x) + (p.y - t.y) * (p.y - t.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best || sim.player;
  }

  function scanBank(sim, t, ric, tgt) {
    const p = tgt || sim.player, N = 120, off = TAU / N;
    let best = null, bestScore = 1e9;
    for (let i = 0; i < N; i++) {
      const a = i * off - Math.PI;
      const r = S().rayCast(sim, t, a, ric, 0, p);
      if (r.closest > 46) continue;
      for (let k = -6; k <= 6; k++) {
        const aa = a + (k * off) / 6, rr = k === 0 ? r : S().rayCast(sim, t, aa, ric, 0, p);
        if (rr.hit !== p) continue;
        const score = Math.abs(S().wrap(aa - t.turret)) + rr.bounces * 0.5;
        if (score < bestScore) { bestScore = score; best = { ang: aa, bounces: rr.bounces }; }
      }
    }
    return best;
  }

  // Does a shot along the turret's current heading end up near the target before hitting itself or an ally? Any player is a valid hit.
  function shotOk(sim, t, ang, tol, tgt) {
    const r = S().rayCast(sim, t, ang, t.def.ric, 0, tgt);
    if (r.hit) return r.hit.team !== t.team;
    return r.closest < tol;
  }

  function follow(sim, t, gx, gy, cmd, scale) {
    const ai = t.ai, gc = Math.floor(gx / CELL), gr = Math.floor(gy / CELL);
    if (!ai.path || --ai.repath <= 0 || ai.gc !== gc || ai.gr !== gr) {
      ai.path = astar(sim, Math.floor(t.x / CELL), Math.floor(t.y / CELL), gc, gr);
      ai.repath = 18 + ((sim.rng() * 10) | 0); ai.gc = gc; ai.gr = gr;
    }
    while (ai.path.length && Math.hypot(ai.path[0].x - t.x, ai.path[0].y - t.y) < 10) ai.path.shift();
    const tx = ai.path.length ? ai.path[0].x : gx, ty = ai.path.length ? ai.path[0].y : gy;
    const d = Math.hypot(tx - t.x, ty - t.y) || 1;
    cmd.mx = (tx - t.x) / d; cmd.my = (ty - t.y) / d; cmd.speed = scale || 1;
  }

  function strafe(sim, t, cmd, dx, dy, dist, hold) {
    const ai = t.ai;
    if (--ai.strafeT <= 0) { ai.strafe = -ai.strafe; ai.strafeT = 50 + sim.rng() * 80; }
    let ux = dx / (dist || 1), uy = dy / (dist || 1);
    let mx = -uy * ai.strafe, my = ux * ai.strafe;
    if (S().tileAt(sim, Math.floor((t.x + mx * (t.r + 12)) / CELL), Math.floor((t.y + my * (t.r + 12)) / CELL)) !== 0) { ai.strafe = -ai.strafe; mx = -mx; my = -my; }
    const radial = hold != null ? Math.max(-1, Math.min(1, (dist - hold) / 60)) : 0;
    mx += ux * radial * 0.8; my += uy * radial * 0.8;
    const l = Math.hypot(mx, my) || 1;
    cmd.mx = mx / l; cmd.my = my / l; cmd.speed = 0.8;
  }

  function randomFreeCell(sim, t, maxCells) {
    const tc = Math.floor(t.x / CELL), tr = Math.floor(t.y / CELL);
    for (let k = 0; k < 14; k++) {
      const c = tc + Math.round((sim.rng() * 2 - 1) * maxCells), r = tr + Math.round((sim.rng() * 2 - 1) * maxCells);
      if (c < 1 || r < 1 || c >= COLS - 1 || r >= ROWS - 1 || S().blockCell(sim, c, r)) continue;
      if (Math.abs(c - tc) + Math.abs(r - tr) < 3) continue;
      return { x: (c + 0.5) * CELL, y: (r + 0.5) * CELL };
    }
    return null;
  }

  function dodgeVec(sim, t) {
    let best = null, bestT = 1e9;
    for (const s of sim.shells) {
      if (!s.alive || (s.owner === t.id && s.age < 30)) continue;
      const rx = t.x - s.x, ry = t.y - s.y, sp2 = s.vx * s.vx + s.vy * s.vy;
      const tt = (rx * s.vx + ry * s.vy) / sp2;
      if (tt < 0 || tt > 45 || tt >= bestT) continue;
      const cx = s.x + s.vx * tt - t.x, cy = s.y + s.vy * tt - t.y;
      if (Math.hypot(cx, cy) > t.r + 12) continue;
      const sp = Math.sqrt(sp2), px = -s.vy / sp, py = s.vx / sp;
      let side = Math.sign(rx * px + ry * py) || (sim.rng() < 0.5 ? 1 : -1);
      best = { x: px * side, y: py * side }; bestT = tt;
    }
    if (!best) return null;
    const free = (v) => S().tileAt(sim, Math.floor((t.x + v.x * (t.r + 10)) / CELL), Math.floor((t.y + v.y * (t.r + 10)) / CELL)) === 0;
    if (!free(best)) { best = { x: -best.x, y: -best.y }; if (!free(best)) return null; }
    return best;
  }

  function nearestMine(sim, t, range) {
    let best = null, bd = range;
    for (const m of sim.mines) {
      if (!m.alive) continue;
      const d = Math.hypot(m.x - t.x, m.y - t.y);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  function think(sim, t) {
    const d = t.def, ai = t.ai, p = target(sim, t), rng = sim.rng;
    const cmd = { mx: 0, my: 0, aim: t.turret, fire: false, mine: false, mortar: null, speed: 1 };
    if (!ai.init) {
      Object.assign(ai, { init: true, n: 0, base: t.turret, strafe: rng() < 0.5 ? 1 : -1, strafeT: 60 + rng() * 60, path: null, repath: 0,
        scanT: (rng() * 10) | 0, noSol: 0, sol: null, dodgeT: 0, dodgeOn: false, mineT: 120 + rng() * 120, los: false, losT: (rng() * 5) | 0, pg: null, patrolT: 0 });
    }
    ai.n++;
    if (ai.tid != null && ai.tid !== p.id) ai.losT = 0;
    ai.tid = p.id;
    if (!p.alive) { if (!d.speed) cmd.aim = ai.base + Math.sin(ai.n * 0.02); return cmd; }

    const dx = p.x - t.x, dy = p.y - t.y, dist = Math.hypot(dx, dy);
    if (--ai.losT <= 0) { ai.losT = 5; ai.los = S().lineClear(sim, t.x, t.y, p.x, p.y); }
    const los = ai.los;
    const tl = d.lead ? (dist / d.shellSpeed) * d.lead : 0;
    const direct = Math.atan2(p.y + p.vy * tl - t.y, p.x + p.vx * tl - t.x);
    const armed = t.grace <= 0;

    // movement
    switch (d.move) {
      case 'chase':
      case 'sapper':
        if (los && dist < d.keep) strafe(sim, t, cmd, dx, dy, dist, d.keep * 0.8);
        else follow(sim, t, p.x, p.y, cmd, 1);
        if (d.move === 'sapper') {
          if (--ai.mineT <= 0 && armed && dist < 520 && S().liveMines(sim, t) < d.maxMines) {
            let near = false;
            for (const m of sim.mines) if (m.alive && m.owner === t.id && Math.hypot(m.x - t.x, m.y - t.y) < 110) near = true;
            if (!near) { cmd.mine = true; ai.mineT = 110 + rng() * 120; } else ai.mineT = 20;
          }
        }
        if (d.boss && --ai.mineT <= 0 && armed && dist < 380 && S().liveMines(sim, t) < d.maxMines) { cmd.mine = true; ai.mineT = 280 + rng() * 120; }
        break;
      case 'patrol': {
        if (!ai.pg || --ai.patrolT <= 0 || Math.hypot(ai.pg.x - t.x, ai.pg.y - t.y) < 24) { ai.pg = randomFreeCell(sim, t, 8); ai.patrolT = 300; ai.path = null; }
        if (ai.pg) follow(sim, t, ai.pg.x, ai.pg.y, cmd, 1);
        break;
      }
      case 'kite':
        if (dist < d.keepMin) {
          if (!ai.pg || --ai.patrolT <= 0 || Math.hypot(ai.pg.x - t.x, ai.pg.y - t.y) < 24) {
            let bestC = null, bestD = dist;
            for (let k = 0; k < 10; k++) {
              const c = randomFreeCell(sim, t, 6);
              if (c && Math.hypot(c.x - p.x, c.y - p.y) > bestD) { bestD = Math.hypot(c.x - p.x, c.y - p.y); bestC = c; }
            }
            ai.pg = bestC; ai.patrolT = 45; ai.path = null;
          }
          if (ai.pg) follow(sim, t, ai.pg.x, ai.pg.y, cmd, 1);
        } else if (dist > d.keepMax) follow(sim, t, p.x, p.y, cmd, 1);
        else strafe(sim, t, cmd, dx, dy, dist, null);
        break;
      case 'mirror':
        if (ai.reloc) {
          follow(sim, t, ai.reloc.x, ai.reloc.y, cmd, 1);
          if (Math.hypot(ai.reloc.x - t.x, ai.reloc.y - t.y) < 20 || --ai.relocT <= 0) { ai.reloc = null; ai.noSol = 0; }
        } else if (ai.noSol > 300) { ai.reloc = randomFreeCell(sim, t, 5); ai.relocT = 200; ai.path = null; ai.noSol = 0; }
        break;
      default: break;
    }

    // aim and fire
    if (d.fire === 'mortar') {
      cmd.aim = Math.atan2(p.y + p.vy * C.MORTAR_FLIGHT * 0.5 - t.y, p.x + p.vx * C.MORTAR_FLIGHT * 0.5 - t.x);
      if (armed && dist > 110 && dist < 560) cmd.mortar = { x: p.x + p.vx * C.MORTAR_FLIGHT * 0.5, y: p.y + p.vy * C.MORTAR_FLIGHT * 0.5 };
    } else {
      let want = null;
      if (los && (d.burst !== 'fan' || dist < d.fanRange)) want = direct;
      else if (d.bank) {
        if (--ai.scanT <= 0) { ai.scanT = d.scan || 30; ai.sol = scanBank(sim, t, d.ric, p); }
        if (ai.sol) { want = ai.sol.ang; ai.noSol = 0; } else ai.noSol++;
      }
      if (want !== null) {
        cmd.aim = want;
        if (armed && t.cool <= 0 && Math.abs(S().wrap(want - t.turret)) < 0.07 && shotOk(sim, t, t.turret, p.r + 3 + (d.lead ? 22 : 0), p)) cmd.fire = true;
      } else if (!d.speed || d.move === 'mirror') cmd.aim = ai.base + Math.sin(ai.n * (d.speed ? 0.02 : 0.012)) * 1.1;
      else cmd.aim = (cmd.mx || cmd.my) ? Math.atan2(cmd.my, cmd.mx) : direct;
    }

    if (d.speed > 0) {
      // dodge incoming shells (reaction rolled every 12 ticks, scaled by dodge skill)
      if (--ai.dodgeT <= 0) { ai.dodgeT = 12; ai.dodgeOn = rng() < d.dodge; }
      if (ai.dodgeOn) {
        const v = dodgeVec(sim, t);
        if (v) { cmd.mx = v.x; cmd.my = v.y; cmd.speed = 1; }
      }
      // stay out of mine blast radii
      const m = nearestMine(sim, t, C.MINE.blast - 5);
      if (m) {
        let ax = t.x - m.x, ay = t.y - m.y, l = Math.hypot(ax, ay);
        if (l < 4) { ax = -Math.cos(t.hull); ay = -Math.sin(t.hull); l = 1; }
        cmd.mx = ax / l; cmd.my = ay / l; cmd.speed = 1;
      }
      if (sim.exp) RY.Expedition.aiAdjust(sim, t, cmd);
    }
    return cmd;
  }

  RY.AI = { think, astar, scanBank, shotOk, target, follow, strafe, dodgeVec, randomFreeCell, nearestMine };
})();
