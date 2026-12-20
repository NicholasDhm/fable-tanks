(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const M = RY.ExpMods, S = () => RY.Sim, E = () => RY.Expedition;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const key = (cx, cy) => cy * COLS + cx;
  const mid = (c) => (c + 0.5) * CELL;

  // Paperclip Foundry: magnet plates. Red pulls, blue pushes; every shell in a field bends, grounded tanks are dragged or shoved.
  // Rows: m / n floor plate on the cycle (starting red / blue), w / y the same set in a wall, r / c floor plate wired to the switches
  // (starting red / blue), z switch (a shell or a blast flips the wired plates), u crusher hopper (a pit: a tank pinned against its edge
  // by a field is drawn in), k riveted card block and h clip bin (walls the boss rips loose), j / g boss-wired floor plates.
  // Room field `foundry`: { period, off } ticks per polarity and the cycle's offset on entry.
  const MAG = { period: 360, warn: 54, R: 124, RW: 136, shell: 0.27, push: 0.36, tank: 0.95, enemyK: 0.72, pin: 36, swCool: 24, minPeriod: 120 };
  const PLATES = { m: ['cyc', 1, 0], n: ['cyc', -1, 0], w: ['cyc', 1, 1], y: ['cyc', -1, 1], r: ['wired', 1, 0], c: ['wired', -1, 0], j: ['boss', 1, 0], g: ['boss', -1, 0] };
  const SYMBOLS = { m: 'floor', n: 'floor', r: 'floor', c: 'floor', j: 'floor', g: 'floor', w: 'wall', y: 'wall', z: 'wall', k: 'wall', h: 'wall', u: 'pit' };

  // ---------------------------------------------------------------- the field
  function polOf(st, pl, ahead) {
    if (pl.kind === 'cyc') return Math.floor((st.cyc + (ahead || 0)) / st.period) % 2 ? -pl.pol0 : pl.pol0;
    if (pl.kind === 'wired') return pl.pol0 * st.sw;
    return pl.pol0 * st.bossPol;
  }
  const pols = (st, ahead) => st.plates.map((pl) => polOf(st, pl, ahead));
  // a shell's velocity after one tick at (x, y): a pull plate bends it at full speed; a push plate is a hill it slows on,
  // so a shell driven straight at one stops and comes back (never faster than it was fired)
  function bend(st, P, x, y, vx, vy, sp) {
    let ax = 0, ay = 0, px = 0, py = 0;
    for (let i = 0; i < st.plates.length; i++) {
      const pol = P[i];
      if (!pol) continue;
      const pl = st.plates[i], dx = pl.x - x, dy = pl.y - y, d = Math.hypot(dx, dy);
      if (d >= pl.R || d < 1) continue;
      if (pol > 0) { const f = MAG.shell * (1 - d / pl.R); ax += dx / d * f; ay += dy / d * f; }
      else { const f = MAG.push * (1 - d / pl.R); px -= dx / d * f; py -= dy / d * f; }
    }
    if (!ax && !ay && !px && !py) return null;
    vx += px; vy += py;
    const s1 = clamp(Math.hypot(vx, vy), 0.05, sp);
    vx += ax; vy += ay;
    const v = Math.hypot(vx, vy) || 1;
    return [vx * s1 / v, vy * s1 / v];
  }
  // the shove on a grounded tank at (x, y); k scales it (enemies are lighter on the throttle)
  function tankForce(st, P, x, y, k) {
    let fx = 0, fy = 0;
    for (let i = 0; i < st.plates.length; i++) {
      const pol = P[i];
      if (!pol) continue;
      const pl = st.plates[i], dx = pl.x - x, dy = pl.y - y, d = Math.hypot(dx, dy);
      if (d >= pl.R || d < 2) continue;
      let f = MAG.tank * (0.25 + 0.75 * (1 - d / pl.R)) * k;
      if (pol > 0) f = Math.min(f, d * 0.5);
      fx += dx / d * f * pol; fy += dy / d * f * pol;
    }
    return [fx, fy];
  }
  const inField = (st, x, y, pad) => st.plates.some((pl) => Math.hypot(pl.x - x, pl.y - y) < pl.R + (pad || 0));

  // ---------------------------------------------------------------- hoppers: pinned by a field against the edge, a tank is drawn in
  function hopperNear(st, x, y, r) {
    let best = null, bd = 1e9;
    for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      if (!st.hop.has(key(cx, cy))) continue;
      const px = clamp(x, cx * CELL, cx * CELL + CELL), py = clamp(y, cy * CELL, cy * CELL + CELL), d = Math.hypot(px - x, py - y);
      if (d < r && d < bd) { bd = d; best = { px, py, d, cx, cy }; }
    }
    return best;
  }
  function pinStep(sim, st, t, fx, fy) {
    const mag = Math.hypot(fx, fy);
    let pressed = false;
    if (mag > 0.12 && st.hop.size) {
      const h = hopperNear(st, t.x, t.y, t.r + 1.5);
      if (h) { const dx = h.px - t.x, dy = h.py - t.y; pressed = fx * dx + fy * dy > 0.3 * mag * (h.d || 1); }
    }
    let n = st.pin[t.id] || 0;
    n = pressed ? n + 1 : Math.max(0, n - 2);
    if (n >= MAG.pin) {
      n = 0;
      ev(sim, 'expFoundryCrush', { x: t.x, y: t.y, team: t.team });
      M.hurt(sim, t, { cause: -31, shot: 'hop' + t.id + '.' + sim.exp.clock });
      if (t.alive) { const l = mag || 1; M.push(sim, t, -fx / l * 10, -fy / l * 10); }
    }
    if (n) { st.pin[t.id] = n; st.pinDraw.push(Math.round(t.x), Math.round(t.y), n); } else delete st.pin[t.id];
  }

  // ---------------------------------------------------------------- the switch
  function flipSwitch(sim, st, i) {
    if (st.swT > 0 || !st.wired) return;
    st.sw = -st.sw; st.swT = MAG.swCool;
    const s = st.switches[i];
    ev(sim, 'expFoundrySwitch', { x: s.x, y: s.y, sw: st.sw, i });
  }

  // ---------------------------------------------------------------- AI: a shot the field would turn back on its shooter
  function selfShot(sim, st, t) {
    const d = t.def, a = t.turret, reach = t.r + 8, sp = d.shellSpeed || 4, B = bossOf(sim);
    let x = t.x + Math.cos(a) * reach, y = t.y + Math.sin(a) * reach, vx = Math.cos(a) * sp, vy = Math.sin(a) * sp;
    let ric = Math.min(3, d.ric === Infinity ? 3 : d.ric || 0);
    for (let i = 1; i < 170; i++) {
      const P = pols(st, i), v = bend(st, P, x, y, vx, vy, sp, t.id);
      if (v) { vx = v[0]; vy = v[1]; }
      if (B) { const v2 = headBend(sim, B, x, y, vx, vy, sp); if (v2) { if (v2 === 'eat') return false; vx = v2[0]; vy = v2[1]; } }
      for (let k = 0; k < 2; k++) {
        const nx = x + vx / 2, ny = y + vy / 2;
        if (S().solidPx(sim, nx, ny)) {
          if (ric-- <= 0) return false;
          const sx = S().solidPx(sim, nx, y), sy = S().solidPx(sim, x, ny);
          if (sx && !sy) vx = -vx; else if (sy && !sx) vy = -vy; else { vx = -vx; vy = -vy; }
          continue;
        }
        x = nx; y = ny;
      }
      for (const p of sim.players) if (p.alive && Math.hypot(p.x - x, p.y - y) < p.r + 4) return false;
      if (i > 12 && Math.hypot(t.x - x, t.y - y) < t.r + 6) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- the Lodestone (constants in px and ticks)
  const BZ = {
    railY: 24, L: 94, rest: 520, xMin: 150, xMax: 780, headR: 32, travel: 2.6,
    zoneR: 250, drag: 1.2, shellPull: 0.13, seekMax: 150, charge: 72, pull: 150, hot: 170,
    catchR: 122, orbitR: 64, orbitW: 0.055, catchT: 220, flipT: 66, flingGap: 7, ventT: 150, maxOrbit: 8, minVolley: 3, volleySpeed: 4.0,
    liftT: 32, flyT: 54, salvo: 3, throwGap: 46, reloadT: 170, impactR: 46,
    cab: { x: 880, y: 125, r: 12, nx: 0, ny: 1, arc: 55 * Math.PI / 180, bent: 0.35 },
    cap: 2, owner: 9000
  };
  const BSTATES = ['dormant', 'wake', 'fight', 'dying', 'dead'], MODES = ['drag', 'rev', 'storm'];
  const SUBS = ['seek', 'charge', 'pull', 'hot', 'catch', 'flip', 'fling', 'vent', 'salvo', 'reload', 'trans'];
  const headAt = (b) => ({ x: b.hx + Math.sin(b.sw) * BZ.L, y: BZ.railY + Math.cos(b.sw) * BZ.L - (b.lift || 0) });
  // the boss of the room, when it is this mod's and awake
  function bossOf(sim) {
    const b = sim.exp && sim.exp.boss;
    return b && b.mod === 'foundry' && b.state === 'fight' && !(b.trans > 0) ? b : null;
  }
  const pulling = (b) => b && b.mode === 'drag' && b.st === 'pull' && !(b.stun > 0);
  const catching = (b) => b && b.mode === 'rev' && b.st === 'catch' && !(b.stun > 0);
  // the capacitor only takes a shot that came round: off a wall, or bent by a plate's field
  const indirect = (s) => s.bounces > 0 || (s.fdBent || 0) >= BZ.cab.bent;
  const capOpen = (b) => b.mode === 'rev' && (b.st === 'flip' || b.st === 'fling' || b.st === 'vent');
  function headForce(b, t) {
    if (!pulling(b)) return null;
    const h = headAt(b), dx = h.x - t.x, dy = h.y - t.y, d = Math.hypot(dx, dy);
    if (d >= BZ.zoneR || d < 2) return null;
    const f = BZ.drag * (0.35 + 0.65 * (1 - d / BZ.zoneR)) * (t.team === 'p' ? 1 : MAG.enemyK);
    return [dx / d * Math.min(f, d * 0.5), dy / d * Math.min(f, d * 0.5)];
  }
  // a shell in the head's pull: bent into the head (and lost there)
  function headBend(sim, b, x, y, vx, vy, sp) {
    if (!pulling(b)) return null;
    const h = headAt(b), dx = h.x - x, dy = h.y - y, d = Math.hypot(dx, dy);
    if (d < BZ.headR + 4) return 'eat';
    if (d >= BZ.zoneR) return null;
    const w = BZ.shellPull * (0.3 + 0.7 * (1 - d / BZ.zoneR)), cur = Math.atan2(vy, vx);
    const a = cur + clamp(S().wrap(Math.atan2(dy, dx) - cur), -w, w);
    return [Math.cos(a) * sp, Math.sin(a) * sp];
  }
  function aimAt(sim, b) {
    const l = sim.players.filter((q) => q.alive);
    if (!l.length) return sim.player;
    if (l.length < 2) return l[0];
    return l[(b.aimN = (b.aimN || 0) + 1) % l.length];
  }
  const set = (b, st) => { b.st = st; b.k = 0; };
  const mst = (sim) => sim.exp.foundry;
  // cab and gantry legs: what the burrowed and submerged forms cannot pass
  const cabCell = (cx, cy) => (cy <= 2 && (cx <= 2 || cx >= 21)) || (cx >= 23 && cy <= 5) || (cx === 20 && cy === 3);

  function moveTrolley(b) {
    const want = clamp((b.tx - b.hx) * 0.06, -BZ.travel, BZ.travel), ax = clamp(want - b.vx, -0.12, 0.12);
    b.vx += ax;
    b.hx += b.vx;
    b.sv += -b.sw * 0.0105 - ax * 0.05;
    b.sv *= 0.985; b.sw = clamp(b.sw + b.sv, -0.5, 0.5);
  }

  function capture(sim, b, s, h) {
    s.fdOrb = { a: Math.atan2(s.y - h.y, s.x - h.x) };
    s.team = 'e'; s.owner = BZ.owner; s.ric = 1; s.bounces = 0; s.age = 0;
    ev(sim, 'expFoundryCatch', { x: s.x, y: s.y });
  }
  function orbitShells(sim, b, h) {
    let n = 0;
    for (const s of sim.shells) {
      if (!s.alive || !s.fdOrb) continue;
      n++;
      s.fdOrb.a += BZ.orbitW;
      const a = s.fdOrb.a;
      s.x = h.x + Math.cos(a) * BZ.orbitR; s.y = h.y + Math.sin(a) * BZ.orbitR;
      s.vx = -Math.sin(a) * 0.5; s.vy = Math.cos(a) * 0.5; s.age = 0;
    }
    return n;
  }
  function dropOrbit(sim) {
    for (const s of sim.shells) if (s.alive && s.fdOrb) { s.alive = false; ev(sim, 'shellDie', { x: s.x, y: s.y }); }
  }

  function stepDrag(sim, b, h) {
    b.k++;
    if (b.st === 'seek') {
      b.tx = clamp(aimAt(sim, b).x, BZ.xMin, BZ.xMax);
      if ((Math.abs(b.hx - b.tx) < 8 && Math.abs(b.vx) < 0.6) || b.k >= BZ.seekMax) { set(b, 'charge'); ev(sim, 'expFoundryCharge', { x: h.x, y: h.y }); }
    } else if (b.st === 'charge') {
      if (b.k >= BZ.charge) { set(b, 'pull'); b.cyc++; ev(sim, 'expFoundryPull', { x: h.x, y: h.y }); }
    } else if (b.st === 'pull') {
      for (const s of sim.shells) {
        if (!s.alive) continue;
        const v = headBend(sim, b, s.x, s.y, s.vx, s.vy, s.speed);
        if (v === 'eat') { s.alive = false; ev(sim, 'expFoundryEat', { x: s.x, y: s.y }); }
        else if (v) { s.vx = v[0]; s.vy = v[1]; }
      }
      // a hovering body over the crusher under the head is ground in
      const st = mst(sim);
      for (const p of sim.players) {
        if (!p.alive || !p.hover || S().untouchable(p)) continue;
        if (st.hop.has(key(Math.floor(p.x / CELL), Math.floor(p.y / CELL))) && Math.abs(p.x - h.x) < BZ.zoneR) {
          if (M.hurt(sim, p, { cause: -31, shot: 'crush' + b.cyc })) ev(sim, 'expFoundryCrush', { x: p.x, y: p.y, team: 'p' });
        }
      }
      if (b.k >= BZ.pull) { set(b, 'hot'); b.taken = 0; ev(sim, 'expFoundryHot', { x: h.x, y: h.y }); }
    } else if (b.st === 'hot') {
      if (b.k >= BZ.hot) { set(b, 'seek'); ev(sim, 'expFoundryCool', { x: h.x, y: h.y }); }
    }
  }

  function stepRev(sim, b, h) {
    b.k++;
    b.tx = BZ.rest;
    const st = mst(sim);
    const n = orbitShells(sim, b, h);
    if (b.st === 'catch') {
      st.bossPol = -1;
      let have = n;
      for (const s of sim.shells) {
        if (!s.alive || s.fdOrb || Math.hypot(s.x - h.x, s.y - h.y) >= BZ.catchR) continue;
        if (have < BZ.maxOrbit) { capture(sim, b, s, h); have++; } else { s.alive = false; ev(sim, 'expFoundryEat', { x: s.x, y: s.y }); }
      }
      if (b.k >= BZ.catchT) {
        set(b, 'flip'); b.taken = 0; st.bossPol = 1;
        const p = aimAt(sim, b);
        b.vol = { x: p.x + p.vx * 22, y: p.y + p.vy * 22 };
        for (let i = have; i < BZ.minVolley; i++) {
          const a = i * TAU / BZ.minVolley, s = S().spawnShell(sim, { x: h.x + Math.cos(a) * BZ.orbitR, y: h.y + Math.sin(a) * BZ.orbitR, ang: a, speed: BZ.volleySpeed, ric: 1, owner: BZ.owner, team: 'e' });
          s.fdOrb = { a }; s.dart = true;
        }
        ev(sim, 'expFoundryFlip', { x: h.x, y: h.y, tx: b.vol.x, ty: b.vol.y });
      }
    } else if (b.st === 'flip') {
      st.bossPol = 1;
      if (b.k >= BZ.flipT) { set(b, 'fling'); ev(sim, 'expFoundryFling', { x: h.x, y: h.y }); }
    } else if (b.st === 'fling') {
      st.bossPol = 1;
      if (b.k % BZ.flingGap === 1) {
        let best = null, bd = 1e9;
        for (const s of sim.shells) {
          if (!s.alive || !s.fdOrb) continue;
          const d = Math.hypot(s.x - b.vol.x, s.y - b.vol.y);
          if (d < bd) { bd = d; best = s; }
        }
        if (best) {
          const a = Math.atan2(b.vol.y - best.y, b.vol.x - best.x) + (sim.rng() * 2 - 1) * 0.07;
          best.fdOrb = null; best.speed = BZ.volleySpeed; best.vx = Math.cos(a) * BZ.volleySpeed; best.vy = Math.sin(a) * BZ.volleySpeed; best.age = 0;
          ev(sim, 'expFoundryThrowShell', { x: best.x, y: best.y, ang: a });
        } else set(b, 'vent');
      }
    } else if (b.st === 'vent') {
      st.bossPol = 1;
      if (b.k >= BZ.ventT) { set(b, 'catch'); ev(sim, 'expFoundryClose', { x: BZ.cab.x, y: BZ.cab.y }); }
    }
  }

  function pickSource(sim, b, h) {
    const st = mst(sim);
    let best = null, bd = 1e9;
    for (const set_ of [st.blocks, st.bins]) {
      for (const k of set_) {
        const cx = k % COLS, cy = (k / COLS) | 0, d = Math.abs(mid(cx) - h.x) + Math.abs(mid(cy) - h.y) * 0.6 + sim.rng() * 80;
        if (d < bd) { bd = d; best = { cx, cy, kind: set_ === st.blocks ? 0 : 1 }; }
      }
      if (best) return best;
    }
    return null;
  }
  function stepStorm(sim, b, h) {
    b.k++;
    const st = mst(sim);
    st.bossPol = Math.floor(b.t / 300) % 2 ? 1 : -1;
    if (b.st === 'salvo') {
      b.tx = clamp(aimAt(sim, b).x, BZ.xMin, BZ.xMax);
      if (b.n < BZ.salvo && b.k % BZ.throwGap === 1) {
        const src = pickSource(sim, b, h), p = aimAt(sim, b);
        const f = S().nearestFree(sim, clamp(p.x + p.vx * 30, 70, W - 70), clamp(p.y + p.vy * 30, 190, H - 70)) || { x: p.x, y: p.y };
        const th = { id: ++b.thId, t: 0, tx: Math.round(f.x), ty: Math.round(f.y), kind: src ? src.kind : 2, sx: src ? mid(src.cx) : h.x, sy: src ? mid(src.cy) : 70 };
        if (src) {
          sim.grid[src.cy][src.cx] = TT.FLOOR;
          (src.kind ? st.bins : st.blocks).delete(key(src.cx, src.cy));
          ev(sim, 'expFoundryRip', { cx: src.cx, cy: src.cy, kind: src.kind, x: th.sx, y: th.sy });
        } else ev(sim, 'expFoundryRip', { cx: -1, cy: -1, kind: 2, x: th.sx, y: th.sy });
        b.throws.push(th); b.n++;
      }
      if (b.n >= BZ.salvo && !b.throws.length) { set(b, 'reload'); b.taken = 0; ev(sim, 'expFoundryReload', { x: h.x, y: h.y }); }
    } else if (b.st === 'reload') {
      if (b.k >= BZ.reloadT) { set(b, 'salvo'); b.n = 0; ev(sim, 'expFoundryClose', { x: h.x, y: h.y }); }
    }
  }
  function stepThrows(sim, b, h) {
    for (const th of b.throws) {
      th.t++;
      if (th.t === BZ.liftT) ev(sim, 'expFoundryHurl', { x: h.x, y: h.y, tx: th.tx, ty: th.ty });
      if (th.t < BZ.liftT + BZ.flyT) continue;
      th.done = true;
      ev(sim, 'expFoundryLand', { x: th.tx, y: th.ty, kind: th.kind });
      for (const t of sim.tanks) {
        if (!t.alive || t.bossBody || !M.grounded(t)) continue;
        if (Math.hypot(t.x - th.tx, t.y - th.ty) < BZ.impactR + t.r * 0.4) M.hurt(sim, t, { cause: -32, shot: 'scrap' + th.id });
      }
    }
    b.throws = b.throws.filter((th) => !th.done);
  }
  // where a throw is in the air: lifted from its cell to the head, then a lob from the head to the target
  function throwPos(b, th) {
    const h = headAt(b);
    if (th.t < BZ.liftT) { const k = th.t / BZ.liftT, e = k * k * (3 - 2 * k); return { x: th.sx + (h.x - th.sx) * e, y: th.sy + (h.y + 10 - th.sy) * e, z: Math.sin(k * Math.PI) * 26, k: 0 }; }
    const k = (th.t - BZ.liftT) / BZ.flyT;
    return { x: h.x + (th.tx - h.x) * k, y: h.y + 10 + (th.ty - h.y - 10) * k, z: Math.sin(k * Math.PI) * 90, k };
  }

  function stepBoss(sim, b) {
    b.t++;
    if (b.hitT > 0) b.hitT--;
    const st = mst(sim);
    if (b.state === 'dead') return;
    if (b.state === 'wake') { b.wakeT = Math.min(90, b.wakeT + 1); moveTrolley(b); if (b.wakeT >= 90) { b.state = 'fight'; set(b, 'seek'); } return; }
    if (b.state === 'dying') {
      const d = ++b.dieT;
      if (d === 30) ev(sim, 'expFoundryDrop', { x: b.x, y: b.y });
      if (d === 70) ev(sim, 'expFoundryFold', { x: W / 2, y: 40 });
      if (d === 150) ev(sim, 'expFoundryFold', { x: W / 2, y: 40, last: 1 });
      if (d >= 210) b.state = 'dead';
      return;
    }
    if (b.state !== 'fight') return;
    // Time Fold slows the machine
    b.acc = (b.acc || 0) + (sim.foldK || 1);
    const ticks = Math.floor(b.acc);
    b.acc -= ticks;
    for (let n = 0; n < ticks; n++) {
      moveTrolley(b);
      const h = headAt(b);
      b.x = h.x; b.y = h.y;
      if (b.trans > 0) {
        b.tx = BZ.rest; st.bossPol = 0;
        if (b.mode === 'rev') orbitShells(sim, b, h);
        continue;
      }
      if (b.stun > 0) { b.stun--; if (b.mode === 'rev') orbitShells(sim, b, h); continue; }
      if (b.mode === 'drag') stepDrag(sim, b, h);
      else if (b.mode === 'rev') stepRev(sim, b, h);
      else stepStorm(sim, b, h);
    }
    if (b.throws.length) stepThrows(sim, b, headAt(b));
  }

  M.register({
    id: 'foundry', label: 'Magnets', howto: ['Magnets', 'red plates pull, blue push: shells bend in the field; the ring gauge flips them'],
    symbols: SYMBOLS,

    parse(room, cells, err) {
      const cfg = room.foundry || {};
      const period = cfg.period != null ? cfg.period : MAG.period;
      if (!(period >= MAG.minPeriod)) err(`period ${period} (at least ${MAG.minPeriod} ticks)`);
      const has = (chs) => cells.some((c) => chs.includes(c.ch));
      if (has('rc') && !has('z')) err('wired plates (r, c) without a switch (z)');
      if (has('z') && !has('rc')) err('a switch (z) with no wired plates (r, c)');
      if (has('jg') && !(room.boss && room.boss.mod === 'foundry')) err('boss plates (j, g) outside the Lodestone\'s room');
      return { period, off: cfg.off || 0, cells };
    },
    room(sim, cfg) {
      const st = { period: cfg.period, off: cfg.off, t0: sim.exp.clock, cyc: cfg.off, plates: [], hop: new Set(), switches: [], blocks: new Set(), bins: new Set(),
        sw: 1, swT: 0, bossPol: 0, pin: {}, pinDraw: [], pol: [], wired: false, flips: 0, held: 0 };
      for (const c of cfg.cells) {
        const P = PLATES[c.ch];
        if (P) st.plates.push({ i: st.plates.length, cx: c.cx, cy: c.cy, x: mid(c.cx), y: mid(c.cy), kind: P[0], pol0: P[1], wall: !!P[2], R: P[2] ? MAG.RW : MAG.R });
        else if (c.ch === 'u') st.hop.add(key(c.cx, c.cy));
        else if (c.ch === 'z') st.switches.push({ cx: c.cx, cy: c.cy, x: mid(c.cx), y: mid(c.cy) });
        else if (c.ch === 'k') st.blocks.add(key(c.cx, c.cy));
        else if (c.ch === 'h') st.bins.add(key(c.cx, c.cy));
      }
      st.wired = st.plates.some((pl) => pl.kind === 'wired');
      st.pol = pols(st, 0);
      return st;
    },

    pre(sim, st) {
      st.cyc = sim.exp.clock - st.t0 + st.off;
      if (st.swT > 0) st.swT--;
      const P = pols(st, 0);
      for (let i = 0; i < P.length; i++) {
        if (P[i] === st.pol[i]) continue;
        const pl = st.plates[i];
        if (pl.kind === 'cyc') st.flips++;
        ev(sim, 'expFoundryPole', { x: pl.x, y: pl.y, pol: P[i], i });
      }
      st.pol = P;
      if (st.plates.some((pl) => pl.kind === 'cyc') && st.cyc % st.period === st.period - MAG.warn) ev(sim, 'expFoundryWarn', {});
    },
    onShell(sim, st, s) {
      if (s.fdOrb) return;
      const v = bend(st, st.pol, s.x, s.y, s.vx, s.vy, s.speed);
      if (!v) return;
      s.fdBent = (s.fdBent || 0) + Math.abs(Math.atan2(s.vx * v[1] - s.vy * v[0], s.vx * v[0] + s.vy * v[1]));
      s.vx = v[0]; s.vy = v[1];
    },
    post(sim, st) {
      st.pinDraw = [];
      const b = bossOf(sim);
      for (const t of sim.tanks) {
        if (!t.alive || t.bossBody || S().untouchable(t)) continue;
        const g = !t.hover;
        const f = g ? tankForce(st, st.pol, t.x, t.y, t.team === 'p' ? 1 : MAG.enemyK) : [0, 0];
        const hf = b && headForce(b, t);
        if (hf) { f[0] += hf[0]; f[1] += hf[1]; }
        if (f[0] || f[1]) M.push(sim, t, f[0], f[1]);
        if (g && t.alive) pinStep(sim, st, t, f[0], f[1]);
      }
    },
    shellStep(sim, st, s) {
      if (!st.switches.length) return false;
      for (let i = 0; i < st.switches.length; i++) {
        const q = st.switches[i], px = clamp(s.x, q.cx * CELL, q.cx * CELL + CELL), py = clamp(s.y, q.cy * CELL, q.cy * CELL + CELL);
        if (Math.hypot(px - s.x, py - s.y) < 4 + (s.rad || 3) && s.fdSw !== i) { s.fdSw = i; flipSwitch(sim, st, i); }
      }
      return false;
    },
    blast(sim, st, x, y, radius) {
      st.switches.forEach((q, i) => { if (Math.hypot(q.x - x, q.y - y) < radius + 20) flipSwitch(sim, st, i); });
    },
    under: (sim, st, cx, cy) => st.hop.has(key(cx, cy)),

    penalty(sim, st, pen) {
      if (!st.plates.length) return;
      for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
        const x = mid(cx), y = mid(cy);
        let inPull = false, any = false;
        for (const pl of st.plates) {
          if (Math.hypot(pl.x - x, pl.y - y) >= pl.R) continue;
          any = true;
          if (pl.kind !== 'boss' || polOf(st, pl, 0) > 0) inPull = true;
        }
        if (!any) continue;
        pen[key(cx, cy)] += 1;
        if (inPull && st.hop.size && hopperNear(st, x, y, CELL * 1.2)) pen[key(cx, cy)] += 30;
      }
    },
    danger(sim, st, x, y, rad, soon) {
      if (!st.hop.size || !hopperNear(st, x, y, rad + 24)) return false;
      for (const pl of st.plates) {
        if (Math.hypot(pl.x - x, pl.y - y) >= pl.R) continue;
        if (polOf(st, pl, 0) > 0 || polOf(st, pl, soon) > 0) return true;
      }
      const b = bossOf(sim);
      return !!(b && b.mode === 'drag' && (b.st === 'charge' || b.st === 'pull') && Math.hypot(b.x - x, b.y - y) < BZ.zoneR);
    },
    aiAdjust(sim, st, t, cmd) {
      const n = st.pin[t.id];
      if (n > (t.def.dodge >= 0.25 ? 2 : 14)) {
        const h = hopperNear(st, t.x, t.y, t.r + 4);
        if (h) { const dx = t.x - h.px, dy = t.y - h.py, l = Math.hypot(dx, dy) || 1; cmd.mx = dx / l; cmd.my = dy / l; cmd.speed = 1; }
      }
      if (cmd.fire && t.cool <= 0 && (inField(st, t.x, t.y, 300) || bossOf(sim)) && selfShot(sim, st, t)) { cmd.fire = false; st.held++; }
    },

    pack(sim, st) {
      let bits = 0;
      for (let i = st.pol.length - 1; i >= 0; i--) bits = bits * 3 + (st.pol[i] > 0 ? 1 : st.pol[i] < 0 ? 2 : 0);
      return [st.cyc, bits, st.sw, st.bossPol, st.swT, st.flips].concat(st.pinDraw);
    },
    unpack(sim, st, a, b, k, span, n) {
      st.cyc = n[0]; st.sw = n[2]; st.bossPol = n[3]; st.swT = n[4]; st.flips = n[5]; st.pinDraw = n.slice(6);
      let bits = n[1];
      st.pol = st.plates.map(() => { const v = bits % 3; bits = (bits - v) / 3; return v === 1 ? 1 : v === 2 ? -1 : 0; });
    },
    apply(sim, st, e) {
      if (e.type === 'expFoundryRip' && e.cx >= 0) { sim.grid[e.cy][e.cx] = TT.FLOOR; st.blocks.delete(key(e.cx, e.cy)); st.bins.delete(key(e.cx, e.cy)); }
    },

    boss: {
      title: () => ({ name: 'The Lodestone', sub: 'magnet crane' }),
      wake: 40,
      at: { x: BZ.rest, y: BZ.railY + BZ.L },
      bar: { x0: 40, x1: W - 40 },
      phases: (cfg) => [{ hp: cfg.hp1 || 6, trans: 130 }, { hp: cfg.hp2 || 5, trans: 150 }, { hp: cfg.hp3 || 6 }],
      parse(cfg, err) { for (const k of ['hp1', 'hp2', 'hp3']) if (cfg[k] != null && !(cfg[k] > 0)) err(`${k} ${cfg[k]}`); },
      init: () => ({ t: 0, wakeT: 0, hx: BZ.rest, vx: 0, tx: BZ.rest, sw: 0, sv: 0, x: BZ.rest, y: BZ.railY + BZ.L, mode: 'drag', st: 'seek', k: 0, cyc: 0,
        taken: 0, stun: 0, throws: [], thId: 0, n: 0, vol: null, dieT: 0, hitT: 0 }),
      step: stepBoss,
      phaseEnd(sim, b, phase) {
        set(b, 'trans'); b.throws = []; b.stun = 0; mst(sim).bossPol = 0;
        ev(sim, 'expFoundryVent', { x: b.x, y: b.y, phase });
        if (phase === 2) {
          dropOrbit(sim);
          const p = sim.player, far = [[3, 13], [21, 13], [12, 13]].map(([cx, cy]) => ({ x: mid(cx), y: mid(cy) })).sort((a, c) => Math.hypot(c.x - p.x, c.y - p.y) - Math.hypot(a.x - p.x, a.y - p.y))[0];
          const f = S().nearestFree(sim, far.x, far.y), t = S().addTank(sim, 'rattler', f.x, f.y, 'e');
          t.grace = 90;
          ev(sim, 'expFoundryCall', { x: f.x, y: f.y });
        }
      },
      phaseStart(sim, b, phase) {
        b.mode = MODES[phase - 1]; b.taken = 0; b.n = 0;
        set(b, phase === 2 ? 'catch' : 'salvo');
        ev(sim, 'expFoundryArm', { x: b.x, y: b.y, phase });
      },
      points(sim, b) {
        const h = headAt(b);
        if (b.mode === 'drag') return [{ id: 1, x: h.x, y: h.y + 12, r: 22, open: b.st === 'hot' }];
        if (b.mode === 'rev') return [{ id: 2, x: BZ.cab.x, y: BZ.cab.y, r: BZ.cab.r, open: capOpen(b) }];
        return [{ id: 3, x: h.x, y: h.y + 6, r: 22, open: b.st === 'reload' }];
      },
      damage: (kind) => (kind === 'tank' || kind === 'stun' ? 0 : kind === 'blast' ? 2 : 1),
      // at most BZ.cap per opening
      hurt(sim, b, pt, dmg) {
        if (b.taken >= BZ.cap) { ev(sim, 'expFoundryClang', { x: pt.x, y: pt.y }); return 0; }
        const a = Math.min(dmg, BZ.cap - b.taken);
        b.taken += a;
        return E().hurtBoss(sim, b, a, pt);
      },
      // shells: the capacitor's front shield, the head's body; only the player's shells count
      shellHit(sim, b, s, x, y, wall) {
        if (wall || b.state === 'dormant' || b.state === 'dead' || s.fdOrb) return false;
        if (b.mode === 'rev' && Math.hypot(s.x - BZ.cab.x, s.y - BZ.cab.y) < BZ.cab.r + (s.rad || 3)) {
          // the angle between where the shell came from and the shield's facing
          const v = Math.hypot(s.vx, s.vy) || 1, front = Math.acos(clamp(-(s.vx * BZ.cab.nx + s.vy * BZ.cab.ny) / v, -1, 1));
          if (s.team === 'p' && front > BZ.cab.arc && indirect(s) && b.state === 'fight' && E().strike(sim, (pt) => pt.id === 2, 'shell') > 0) { s.alive = false; ev(sim, 'shellHit', { x: s.x, y: s.y }); return true; }
          s.alive = false; ev(sim, 'expFoundryClang', { x: s.x, y: s.y, shield: 1 });
          return true;
        }
        if (b.state === 'dying') return false;
        const h = headAt(b);
        if (Math.hypot(s.x - h.x, s.y - h.y) >= BZ.headR + (s.rad || 3)) return false;
        // the head's weak point faces the room: while it is open, a shell on the head lands on it
        if (s.team === 'p' && b.state === 'fight' && E().strike(sim, (pt) => pt.id !== 2, 'shell') > 0) { s.alive = false; ev(sim, 'shellHit', { x: s.x, y: s.y }); return true; }
        s.alive = false;
        ev(sim, pulling(b) ? 'expFoundryEat' : 'expFoundryClang', { x: s.x, y: s.y });
        return true;
      },
      die(sim, b) {
        b.state = 'dying'; b.dieT = 0; b.throws = []; mst(sim).bossPol = 0;
        dropOrbit(sim);
        for (const t of sim.tanks) if (t.alive && t.team === 'e' && !t.bossBody) { t.iframes = 0; S().damageTank(sim, t, 99); }
        ev(sim, 'expFoundryDown', { x: b.x, y: b.y });
      },
      // the Sinkhole and the grapple swing the head; the Bellow stuns the machine for a second
      affect(sim, b, what, o) {
        if (what === 'pull') b.sv += Math.sign(o.x - b.x) * 0.002;
        else if (what === 'grapple') b.sv += Math.sign(o.x - b.x || 1) * 0.03;
        else if (what === 'stun') b.stun = 60;
      },
      body: (sim, b, cx, cy) => cabCell(cx, cy),
      // the head's arc reaches a flying form close to it; a thrown block lands on one
      reach(sim, b, x, y, r, layer, ahead) {
        if (layer !== 'air' || b.state !== 'fight' || b.trans > 0) return null;
        if ((pulling(b) || catching(b)) && Math.hypot(x - b.x, y - b.y) < 90 + r) return 'arc' + b.cyc + b.mode;
        for (const th of b.throws) if (th.t + (ahead || 0) >= BZ.liftT + BZ.flyT - 1 && Math.hypot(x - th.tx, y - th.ty) < BZ.impactR + r) return 'scrap' + th.id;
        return null;
      },
      penalty(sim, b, pen) {
        if (b.state !== 'fight') return;
        for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
          const x = mid(cx), y = mid(cy);
          if (b.mode === 'drag' && (b.st === 'charge' || b.st === 'pull') && Math.hypot(x - b.x, y - b.y) < BZ.zoneR) pen[key(cx, cy)] += 25;
          if (b.mode === 'rev' && Math.hypot(x - b.x, y - b.y) < BZ.orbitR + 40) pen[key(cx, cy)] += 10;
          for (const th of b.throws) if (Math.hypot(x - th.tx, y - th.ty) < BZ.impactR + 20) pen[key(cx, cy)] += 40;
        }
      },
      danger(sim, b, x, y, rad, soon) {
        if (b.state !== 'fight' || b.trans > 0) return false;
        if (b.mode === 'drag' && (b.st === 'pull' || (b.st === 'charge' && b.k + soon >= BZ.charge)) && Math.hypot(x - b.x, y - b.y) < BZ.zoneR * 0.7 + rad) return true;
        for (const th of b.throws) if (Math.hypot(x - th.tx, y - th.ty) < BZ.impactR + rad) return true;
        return b.mode === 'rev' && Math.abs(Math.hypot(x - b.x, y - b.y) - BZ.orbitR) < rad + 6;
      },
      pack: (b) => [BSTATES.indexOf(b.state), MODES.indexOf(b.mode), SUBS.indexOf(b.st), b.k, Math.round(b.hx * 10), Math.round(b.sw * 1000), b.taken, b.wakeT, b.hitT || 0, b.dieT, b.stun, b.cyc,
        b.vol ? Math.round(b.vol.x) : -1, b.vol ? Math.round(b.vol.y) : -1, b.throws.map((q) => [q.id, q.t, q.tx, q.ty, Math.round(q.sx), Math.round(q.sy), q.kind]), b.t],
      unpack(b, a) {
        Object.assign(b, { state: BSTATES[a[0]], mode: MODES[a[1]], st: SUBS[a[2]], k: a[3], hx: a[4] / 10, sw: a[5] / 1000, taken: a[6], wakeT: a[7], hitT: a[8], dieT: a[9], stun: a[10], cyc: a[11],
          vol: a[12] >= 0 ? { x: a[12], y: a[13] } : null, throws: a[14].map((q) => ({ id: q[0], t: q[1], tx: q[2], ty: q[3], sx: q[4], sy: q[5], kind: q[6] })), t: a[15] });
        const h = headAt(b); b.x = h.x; b.y = h.y;
      }
    }
  });

  // shared with the render half and the tests
  RY.Foundry = { MAG, BZ, indirect, PLATES, polOf, pols, bend, tankForce, headAt, headForce, headBend, throwPos, capOpen, pulling, catching, selfShot, hopperNear, cabCell };

  const PAL = { floor: '#3b4249', floor2: '#40474f', line: 'rgba(170,205,235,0.10)', wall: '#c3c8cc', wallTop: '#e4e7e9', wallSide: '#8e959c', brk: '#c27a45', brkTop: '#de9c66', brkSide: '#8a4f26' };
  RY.Rooms.add({
    id: 'foundry', name: 'Paperclip Foundry', blurb: 'Red plates pull, blue plates push; bend your shots round the cover.', order: 50, mods: ['foundry'],
    palette: PAL,
    rooms: [
      // room 1: plates on the cycle, a wall magnet and a sentry you can only reach by bending a shot round its wall
      { name: 'Clip Yard', exit: { side: 'R', at: 6, n: 3 }, rows: [
        '........ ........ ........',
        '.hh..... ........ ......h.',
        '........ ...n.... ........',
        '........ ........ ..##....',
        '....#... ........ ..#S....',
        '....#... ......m. ..#.....',
        'P....... ........ ........',
        '........ ........ ........',
        '....#... ........ ..#.....',
        '....#... ..m..... ..#D....',
        '........ ........ ..##....',
        '........ ......n. ........',
        '.hh..... ........ ......h.',
        '........ ...w.... ........'] },
      // room 2: the field with enemies in it, a switch and its wired plates, the first hopper
      { name: 'Polarity Lane', exit: { side: 'B', at: 10, n: 3 }, rows: [
        '........ ........ ........',
        '........ ...y.... ........',
        '..##.... ........ ....##..',
        '........ ..r..... ........',
        '........ ........ ...T....',
        '.....n.. ...##... ........',
        '........ ...##... ...c....',
        '........ ........ ........',
        '..##.... ......m. ...M....',
        '........ ........ ........',
        '..uu.... ...E.... ...##...',
        '..uu..m. ........ ........',
        '........ ........ .....z..',
        '........ ........ ........'] },
      // room 3: sealed, hoppers in the middle with pull plates beside them
      { name: 'The Coil Pit', sealed: true, arrive: 11, exit: { side: 'R', at: 3, n: 3 }, rows: [
        '........ ........ ........',
        '........ ........ ........',
        '...h.... ........ ...G....',
        '........ ...m.... ........',
        '..B..... .uuuuuu. ........',
        '........ .uuuuuu. ....n...',
        '....m... ........ ........',
        '........ ........ ..##....',
        '..##.... ........ ..#E....',
        '........ .uuuuuu. ........',
        '...T.... .uuuuuu. ...m....',
        '........ ...n.... ........',
        '........ ........ ....h...',
        '........ ........ ........'] },
      // room 4: the hardest mix: a Lance Gate, belts, barrels, a switch bank and the field all at once
      { name: 'Press Line', arrive: 4, exit: { side: 'R', at: 10, n: 3 }, gates: [{ w: 'T', at: 15, th: 2, ph: 60 }], rows: [
        '........ ........ ........',
        '........ ...y.... ........',
        '........ ........ ...J....',
        '..r..... ........ ........',
        '#####>>> >>>>.... ..##....',
        '........ ........ ..#.....',
        '....u... .c...... ..#Z....',
        '....u... ........ ........',
        '...M.... ..x..... ....m...',
        '........ .xx..... ........',
        '..##.... ........ ...G....',
        '...n.... <<<<<<<< <<......',
        '..z..... ........ .....C..',
        '........ ...w.... ........'] },
      { name: 'The Lodestone', boss: { mod: 'foundry' }, rows: [
        '##uuuuuu uuuuuuuu uuuu####',
        '##uuuuuu uuuuuuuu uuuu####',
        '........ ........ ...#..##',
        '........ ........ ....j.##',
        '..h..... ........ ......##',
        '........ .kk..... ........',
        '....k... ........ ........',
        '....k... ...g.... ...kk...',
        '........ ........ ........',
        '........ ..kk.... ........',
        '........ ........ ....k...',
        '...kk... ......h. ....k...',
        '........ ........ ........',
        '..h..... ........ ........'] }
    ]
  });
})();
