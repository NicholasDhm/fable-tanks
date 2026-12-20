(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL;
  const SC = RY.Showcase, U = SC.util, S = () => RY.Sim, E = () => RY.Enemies2;
  const { pc, dist, lead, BOX } = U;

  // Scenarios for the player's tank and every hostile. The helper is the player's tank driven by `act`;
  // a hostile subject runs its real AI against it. Positions are cells of a 16x10 arena (cell centres via pc()).
  // `check(c, log, series)` lists [name, passed, detail] for the behaviour each demo exists to show.

  const add = (c, type, cx, cy, a, o) => {
    const t = S().addTank(c.sim, type, pc(cx), pc(cy), 'e', c.lvl || 1);
    t.grace = o && o.grace != null ? o.grace : 30; t.hull = t.turret = a || 0;
    return t;
  };
  const put = (t, cx, cy, a) => { t.x = pc(cx); t.y = pc(cy); if (a != null) t.hull = t.turret = a; };
  const dummy = (c, cx, cy, type) => { const t = S().addTank(c.sim, type || 'sentry', pc(cx), pc(cy), 'e'); t.frozen = true; t.grace = 99999; return t; };
  const evs = (log, type, f) => log.filter((e) => e.type === type && (!f || f(e)));
  const ok = (name, v, detail) => [name, !!v, detail === undefined ? '' : String(detail)];
  const SHELL = 4.8;

  // the point a shell fired from `from` at speed `sp` meets a target moving at (vx, vy), or null
  function intercept(from, t, vx, vy, sp) {
    const dx = t.x - from.x, dy = t.y - from.y, a = vx * vx + vy * vy - sp * sp, b = 2 * (dx * vx + dy * vy), cc = dx * dx + dy * dy;
    let tt = null;
    if (Math.abs(a) < 1e-9) tt = b ? -cc / b : null;
    else {
      const d = b * b - 4 * a * cc;
      if (d < 0) return null;
      const r1 = (-b - Math.sqrt(d)) / (2 * a), r2 = (-b + Math.sqrt(d)) / (2 * a);
      tt = Math.min(r1 > 0 ? r1 : 1e9, r2 > 0 ? r2 : 1e9);
      if (tt >= 1e9) return null;
    }
    return tt > 0 ? { x: t.x + vx * tt, y: t.y + vy * tt, t: tt } : null;
  }
  // can a straight shell from the helper reach tgt without touching another body or a wall
  function openLine(c, tgt, others) {
    const p = c.p;
    if (!S().lineClear(c.sim, p.x, p.y, tgt.x, tgt.y)) return false;
    const dx = tgt.x - p.x, dy = tgt.y - p.y, l2 = dx * dx + dy * dy || 1;
    for (const o of others) {
      if (!o || o === tgt || !o.alive) continue;
      const k = ((o.x - p.x) * dx + (o.y - p.y) * dy) / l2;
      if (k <= 0 || k >= 1) continue;
      if (Math.hypot(p.x + dx * k - o.x, p.y + dy * k - o.y) < o.r + 6) return false;
    }
    return true;
  }
  const hitsOnHelper = (c) => c.sim.events.filter((e) => e.type === 'shellHit' && Math.hypot(e.x - c.p.x, e.y - c.p.y) < c.p.r + 6).length;
  const mk = (c, tgt, k) => Object.assign({ mx: 0, my: 0 }, lead(c.p, tgt, SHELL, k));
  // a bank-shot angle (one bounce) from the helper that ends on tgt, or null
  function bankAngle(c, tgt) {
    let best = null;
    for (let i = 0; i < 360; i++) {
      const a = (i / 360) * Math.PI * 2 - Math.PI, r = S().rayCast(c.sim, c.p, a, 1, 0, tgt);
      if (r.hit === tgt && r.bounces === 1) { best = a; break; }
    }
    return best;
  }
  const sec = (s) => Math.round(s * 60);
  // the helper's evasive move: the soonest enemy shell (ricochets followed) that would reach it, else a mortar or mine underfoot
  function dodge(c) {
    const p = c.p, sim = c.sim;
    let best = null;
    for (const s of sim.shells) {
      if (s.team !== 'e' || s.ill) continue;
      const r = E().eta(sim, s, p, 50, 9);
      if (r && (!best || r.t < best.t)) best = Object.assign({ id: s.id }, r);
    }
    if (best) {
      const sp = Math.hypot(best.vx, best.vy) || 1;
      let side = best.id % 2 ? 1 : -1, ux = (-best.vy / sp) * side, uy = (best.vx / sp) * side;
      const free = (a, b) => S().tileAt(sim, Math.floor((p.x + a * 34) / CELL), Math.floor((p.y + b * 34) / CELL)) === 0;
      if (!free(ux, uy)) { ux = -ux; uy = -uy; }
      return { mx: ux, my: uy };
    }
    for (const m of sim.mortars) if (Math.hypot(m.tx - p.x, m.ty - p.y) < 78) return away(p, m.tx, m.ty);
    for (const l of sim.lobs || []) if (Math.hypot(l.tx - p.x, l.ty - p.y) < 78) return away(p, l.tx, l.ty);
    for (const m of sim.mines) if (m.team !== 'p' && Math.hypot(m.x - p.x, m.y - p.y) < 90) return away(p, m.x, m.y);
    return null;
  }
  function away(p, x, y) { const d = Math.hypot(p.x - x, p.y - y) || 1; return { mx: (p.x - x) / d, my: (p.y - y) / d }; }
  // a shot at the subject every `every` ticks from `from` on, when the line is open
  function shoot(c, inp, from, every, k, others) {
    const s = c.s;
    if (c.t < from || (c.t - from) % every || !s.alive || (c.d.gate && !c.d.gate(c))) return;
    if (openLine(c, s, others || [])) { Object.assign(inp, lead(c.p, s, SHELL, k == null ? 1 : k)); inp.fire = true; }
  }
  const mkAim = (c, tgt) => Object.assign(inp0(), lead(c.p, tgt, SHELL, 1));
  const inp0 = () => ({ mx: 0, my: 0 });
  const pathLen = (ser, key) => { let l = 0; for (let i = 1; i < ser.length; i++) l += Math.hypot(ser[i].x - ser[i - 1].x, ser[i].y - ser[i - 1].y); return l; };

  // ---------- generic practice range ----------
  SC.scenario('generic:hostile', {
    loop: 540, seed: 5, inv: true,
    setup(c) { put(c.p, 2, 4.5, 0); c.s = add(c, c.entry.type, 12, 4.5, Math.PI); },
    act(c) {
      c.s.iframes = 3;
      const inp = Object.assign(mk(c, c.s), dodge(c) || {});
      if (c.t % 70 === 30 && c.s.alive) inp.fire = true;
      return inp;
    },
    caps: [[0, 'No scripted demo for this type: target practice.'], [200, 'It cannot be destroyed here; watch how it moves and fires.']],
    check(c, log) { return [ok('subject alive', c.s.alive), ok('shots fired at it', evs(log, 'fire', (e) => e.team === 'p').length >= 3)]; }
  });

  // ---------- your tank ----------
  const YOU = [
    '################',
    '#..............#',
    '#..............#',
    '#....###.......#',
    '#....#.........#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '################'];
  SC.scenario('you', {
    loop: 840, seed: 11, rows: YOU, inv: true,
    setup(c) {
      put(c.p, 2.5, 7.5, 0);
      c.d.bank = dummy(c, 12.5, 2.5, 'drifter');
      c.d.mine = dummy(c, 12.5, 7.5, 'twin');
      c.d.sentry = add(c, 'sentry', 13, 4.8, Math.PI); c.d.sentry.frozen = true;
      c.d.ph = 'drive'; c.d.t0 = 0;
    },
    act(c) {
      const p = c.p, d = c.d, t = c.t, inp = { mx: 0, my: 0 }, since = t - d.t0, go = (ph) => { d.ph = ph; d.t0 = t; };
      if (d.ph === 'drive') {
        // drive a loop, the turret following a virtual mouse
        const wp = [[4.5, 7.5], [4.5, 5.5], [8.5, 5.5], [8.5, 7.5]], k = Math.min(3, Math.floor(t / 38));
        Object.assign(inp, U.toward(p, pc(wp[k][0]), pc(wp[k][1])));
        inp.ax = p.x + Math.cos(t * 0.045) * 120; inp.ay = p.y + Math.sin(t * 0.045) * 120;
        if (t >= 150) go('bank');
      } else if (d.ph === 'bank') {
        // bank a shot around the wall corner
        inp.ax = pc(4.5); inp.ay = pc(1.5);
        if (since < 40) Object.assign(inp, U.toward(p, pc(3.5), pc(2.5)));
        else {
          if (d.ang == null) d.ang = bankAngle(c, d.bank);
          if (d.ang != null) { inp.ax = p.x + Math.cos(d.ang) * 100; inp.ay = p.y + Math.sin(d.ang) * 100; if (since === 60) inp.fire = true; }
        }
        if (since > 170) go('mine');
      } else if (d.ph === 'mine') {
        // lay a mine beside the second dummy, back off, then shoot the mine
        const m = c.sim.mines[0], dm = d.mine, spot = [pc(10.6), pc(7.5)];
        if (!d.laid) {
          Object.assign(inp, U.toward(p, spot[0], spot[1], 4)); inp.ax = dm.x; inp.ay = dm.y;
          if (Math.hypot(p.x - spot[0], p.y - spot[1]) < 6) { inp.mine = true; d.laid = t; }
        } else if (p.x > pc(6.2) || t < d.laid + 20) { Object.assign(inp, U.toward(p, pc(5.5), pc(7.5))); inp.ax = dm.x; inp.ay = dm.y; }
        else if (m) { inp.ax = m.x; inp.ay = m.y; if (m.age > 75 && !d.shot2) { inp.fire = true; d.shot2 = t; } }
        if (d.shot2 && t > d.shot2 + 70) go('cancel');
      } else {
        // shell against shell
        d.sentry.frozen = false;
        Object.assign(inp, U.toward(p, pc(8.5), pc(4.8), 4));
        const sh = c.sim.shells.find((s) => s.team === 'e');
        if (sh) {
          const ic = intercept(p, sh, sh.vx, sh.vy, SHELL);
          if (ic) { inp.ax = ic.x; inp.ay = ic.y; if (!d.shot && ic.t < 80) { inp.fire = true; d.shot = true; } }
        } else { inp.ax = d.sentry.x; inp.ay = d.sentry.y; }
      }
      return inp;
    },
    caps: [[0, 'Drive with WASD (or arrows); the turret follows the mouse.'], (c) => (c.d.ph === 'bank' ? 'Shells bounce once: bank a shot around the corner.' : ''), (c) => (c.d.ph === 'mine' ? (c.d.laid ? 'A shell sets the mine off from a safe distance.' : 'Space or right click lays a mine.') : ''), (c) => (c.d.ph === 'cancel' ? 'Your shell cancels an enemy shell it meets.' : '')],
    check(c, log) {
      const kill = evs(log, 'tankDestroyed', (e) => e.tankType === 'drifter')[0], mkill = evs(log, 'tankDestroyed', (e) => e.tankType === 'twin')[0];
      return [
        ok('ricochet kill', kill && kill.via === 'shell' && kill.b >= 1, kill && kill.b),
        ok('mine laid by the player', evs(log, 'mineLaid').length >= 1),
        ok('mine detonated and killed', mkill && mkill.via === 'mine'),
        ok('shell cancelled by a shell', evs(log, 'cancel').length >= 1)
      ];
    }
  });

  // ---------- Sentry ----------
  SC.scenario('t:sentry', {
    loop: 660, seed: 4, inv: true,
    setup(c) { put(c.p, 2, 7.5, 0); c.s = add(c, 'sentry', 13, 3, Math.PI); c.d.x0 = c.s.x; c.d.y0 = c.s.y; },
    act(c) {
      const s = c.s, inp = { mx: 0, my: Math.floor(c.t / 70) % 2 ? 1 : -1, ax: s.x, ay: s.y };
      const dv = dodge(c); if (dv) Object.assign(inp, dv);
      if (c.t >= 420 && s.alive) { inp.mx = 0; inp.my = 0; shoot(c, inp, 420, 25, 1); }
      return inp;
    },
    caps: [[0, 'A Sentry never moves; its turret turns slowly to follow you.'], [200, 'Slow shells: the tank simply drives out of the way.'], [390, 'One shell of yours is enough.']],
    sample(c) { return { x: c.s.x, y: c.s.y, alive: c.s.alive, hit: hitsOnHelper(c) }; },
    check(c, log, ser) {
      const fires = evs(log, 'fire', (e) => e.id === c.s.id);
      return [ok('did not move', ser.every((q) => Math.hypot(q.x - c.d.x0, q.y - c.d.y0) < 0.5)), ok('fired twice or more', fires.length >= 2, fires.length), ok('destroyed at the end', !c.s.alive), ok('helper not hit', ser.every((q) => !q.hit))];
    }
  });

  // ---------- Drifter ----------
  const PILLARS = [
    '################',
    '#..............#',
    '#..............#',
    '#....#....#....#',
    '#..............#',
    '#..............#',
    '#....#....#....#',
    '#..............#',
    '#..............#',
    '################'];
  SC.scenario('t:drifter', {
    loop: 780, seed: 4, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 2.5, 7.5, 0); c.s = add(c, 'drifter', 12, 2.5, Math.PI); },
    act(c) {
      const inp = Object.assign(mkAim(c, c.s), dodge(c) || {});
      shoot(c, inp, 560, 18);
      return inp;
    },
    caps: [[0, 'The Drifter wanders between random spots of the yard.'], [180, 'It fires whenever it sees you.'], [540, 'Shoot first: it is a single hit.']],
    sample(c) { return { x: c.s.x, y: c.s.y, hit: hitsOnHelper(c) }; },
    check(c, log, ser) { return [ok('wandered', pathLen(ser) > 240, Math.round(pathLen(ser))), ok('fired', evs(log, 'fire', (e) => e.id === c.s.id).length >= 1), ok('shot at', evs(log, 'fire', (e) => e.team === 'p').length >= 1)]; }
  });

  // ---------- Twin ----------
  SC.scenario('t:twin', {
    loop: 660, seed: 6, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'twin', 12.5, 4.5, Math.PI); },
    act(c) {
      const inp = Object.assign(mkAim(c, c.s), dodge(c) || {});
      shoot(c, inp, 450, 20);
      return inp;
    },
    caps: [[0, 'A Twin chases you and keeps its distance.'], [100, 'Every volley is two fast shells side by side.'], [420, 'Neither ricochets, so one clean shot ends it.']],
    check(c, log) {
      const sp = evs(log, 'spawn', (e) => e.owner === c.s.id), pairs = sp.filter((e, i) => sp.some((o, j) => j !== i && o.t === e.t));
      return [ok('paired volley', pairs.length >= 2, pairs.length)];
    }
  });

  // ---------- Sapper ----------
  SC.scenario('t:sapper', {
    loop: 780, seed: 2, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'sapper', 12.5, 4.5, Math.PI); },
    act(c) {
      const t = c.t, inp = mkAim(c, c.s);
      if (t < 480) { const k = Math.floor(t / 100) % 4, w = [[2.5, 4.5], [2.5, 1.5], [7.5, 1.5], [7.5, 8.5]][k]; Object.assign(inp, U.toward(c.p, pc(w[0]), pc(w[1]))); }
      Object.assign(inp, dodge(c) || {});
      if (t >= 520) {
        const m = c.sim.mines.find((q) => q.owner === c.s.id && q.age > 70);
        if (m) { inp.ax = m.x; inp.ay = m.y; if (t % 30 === 0 && S().lineClear(c.sim, c.p.x, c.p.y, m.x, m.y)) inp.fire = true; }
      }
      return inp;
    },
    caps: [[0, 'The Sapper is fast and lays mines along its routes.'], [200, 'Mines arm after a second and blow up whatever is near.'], [520, 'A shell sets a mine off from afar.']],
    check(c, log) { return [ok('mines laid', evs(log, 'mineLaid').length >= 2, evs(log, 'mineLaid').length), ok('a mine went off', evs(log, 'explosion').length >= 1)]; }
  });

  // ---------- Lobber ----------
  const WALLED = [
    '################',
    '#......#.......#',
    '#......#.......#',
    '#......#.......#',
    '#......#.......#',
    '#......#.......#',
    '#......#.......#',
    '#..............#',
    '#..............#',
    '################'];
  SC.scenario('t:lobber', {
    loop: 720, seed: 2, rows: WALLED, inv: true,
    setup(c) { put(c.p, 3, 3.5, 0); c.s = add(c, 'lobber', 12, 3.5, Math.PI); },
    act(c) {
      const inp = mkAim(c, c.s), t = c.t;
      inp.mx = Math.sin(t * 0.02) * 0.6; inp.my = Math.cos(t * 0.017);
      Object.assign(inp, dodge(c) || {});
      inp.ax = c.s.x; inp.ay = c.s.y;
      return inp;
    },
    caps: [[0, 'A wall stands between them: no line of sight.'], [60, 'The Lobber lobs mortar shells over the wall.'], [300, 'A ring shows where each one will land.']],
    check(c, log) {
      const ln = evs(log, 'mortarLaunch'), over = ln.filter((e) => !S().lineClear(c.sim, e.x, e.y, e.tx, e.ty)), land = evs(log, 'mortarLand');
      return [ok('mortars launched', ln.length >= 2, ln.length), ok('one flew over the wall', over.length >= 1, over.length), ok('landed', land.length >= 1)];
    }
  });

  // ---------- Mirror ----------
  const BLOCK = [
    '################',
    '#..............#',
    '#..............#',
    '#...######.....#',
    '#...######.....#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '################'];
  SC.scenario('t:mirror', {
    loop: 600, seed: 9, rows: BLOCK,
    setup(c) { put(c.p, 2.5, 2.5, 0); c.s = add(c, 'mirror', 12.5, 7.5, Math.PI); },
    act(c) { return { mx: 0, my: 0, ax: c.s.x, ay: c.s.y }; },
    caps: [[0, 'The Mirror has no line of sight to you.'], [60, 'It searches for a bank shot off the walls...'], [250, '...and its shell ricochets right into the target.']],
    check(c, log) {
      const k = evs(log, 'tankDestroyed', (e) => e.team === 'p')[0], g = evs(log, 'spawn', (e) => e.owner === c.s.id);
      return [ok('fired', g.length >= 1), ok('kill came after a bounce', k && k.via === 'shell' && k.b >= 1, k && k.b)];
    }
  });

  // ---------- Bulwark ----------
  SC.scenario('t:bulwark', {
    loop: 720, seed: 3, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'bulwark', 12.5, 4.5, Math.PI); },
    act(c) {
      const t = c.t, inp = mkAim(c, c.s), d = c.d;
      Object.assign(inp, dodge(c) || {});
      if (t >= 70 && !d.defl && t % 25 === 0 && openLine(c, c.s, [])) inp.fire = true;
      if (c.sim.events.some((e) => e.type === 'deflect')) d.defl = t;
      if (d.defl && t > d.defl + 40 && c.s.alive && t % 6 === 0) {
        const a = bankAngle(c, c.s);
        if (a != null && c.p.cool <= 0) { inp.ax = c.p.x + Math.cos(a) * 100; inp.ay = c.p.y + Math.sin(a) * 100; inp.fire = true; }
      }
      return inp;
    },
    caps: [[0, 'The Bulwark carries a shield on its front.'], [90, 'Shells from the front bounce off it...'], [200, '...a ricochet gets past the shield.']],
    check(c, log) {
      const k = evs(log, 'tankDestroyed', (e) => e.tankType === 'bulwark')[0];
      return [ok('deflected a direct shell', evs(log, 'deflect').length >= 1), ok('killed by a ricochet', k && k.b >= 1, k && k.b)];
    }
  });

  // ---------- Charger ----------
  SC.scenario('t:charger', {
    loop: 540, seed: 5, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'charger', 13, 4.5, Math.PI); c.d.x0 = c.s.x; },
    act(c) {
      const inp = mkAim(c, c.s), s = c.s, p = c.p;
      Object.assign(inp, dodge(c) || {});
      const d = dist(p, s);
      if (c.t > 100 && d < 170 && !c.d.side) c.d.side = p.y < pc(4.5) ? 1 : -1;
      if (c.d.side && c.t < (c.d.t0 || (c.d.t0 = c.t)) + 40) { inp.mx = 0; inp.my = c.d.side; }
      if (c.sim.events.some((e) => e.type === 'fire' && e.id === s.id) && c.d.fanT == null) c.d.fanT = c.t;
      if (s.alive && c.d.fanT != null && c.t > c.d.fanT + 50 && openLine(c, s, [])) { if (c.t % 20 === 0) inp.fire = true; }
      return inp;
    },
    caps: [[0, 'A Charger rushes straight at you.'], [70, 'Close in, it fires a fan of three shells.'], [200, 'Sidestep the fan and shoot.']],
    check(c, log) {
      const fan = evs(log, 'fire', (e) => e.id === c.s.id && e.kind === 'fan');
      return [ok('fan volley fired at close range', fan.length >= 1, fan.length), ok('destroyed', !c.s.alive)];
    }
  });

  // ---------- Splitter ----------
  SC.scenario('t:splitter', {
    loop: 780, seed: 3, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'splitter', 12.5, 4.5, Math.PI); },
    act(c) {
      const inp = Object.assign(mkAim(c, c.s), dodge(c) || {});
      if (c.s.alive) shoot(c, inp, 120, 40);
      else {
        const m = c.sim.tanks.filter((t) => t.alive && t.type === 'mite').sort((a, b) => dist(a, c.p) - dist(b, c.p))[0];
        if (m) { Object.assign(inp, lead(c.p, m, SHELL, 1), dodge(c) || {}); if (c.t % 28 === 0 && openLine(c, m, [])) inp.fire = true; }
      }
      return inp;
    },
    caps: [[0, 'A Splitter looks like a plain chaser...'], [120, 'Destroy it and it splits into two Mites.'], (c) => (c.sim.tanks.some((t) => t.type === 'mite' && t.alive) ? 'Mites are small, quick and have a shell each.' : '')],
    check(c, log) {
      const sp = evs(log, 'split'), mites = c.sim.tanks.filter((t) => t.type === 'mite');
      return [ok('split event', sp.length === 1), ok('two mites', mites.length === 2, mites.length), ok('splitter was destroyed first', evs(log, 'tankDestroyed')[0].tankType === 'splitter')];
    }
  });

  // ---------- Warden ----------
  SC.scenario('t:warden', {
    loop: 840, seed: 6, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 2.5, 7.5, 0); c.s = add(c, 'warden', 12.5, 3, Math.PI); },
    act(c) {
      const inp = Object.assign(mkAim(c, c.s), dodge(c) || {});
      if (c.t >= 150 && c.s.alive && c.t % 12 === 0 && openLine(c, c.s, [])) inp.fire = true;
      return inp;
    },
    caps: [[0, 'The Warden is a boss: three hit points shown as pips.'], [120, 'Fast shells that bank off walls, and it lays mines.'], [330, 'Every hit knocks a pip off.']],
    check(c, log) {
      return [ok('fired', evs(log, 'fire', (e) => e.id === c.s.id).length >= 3), ok('laid a mine', evs(log, 'mineLaid').length >= 1), ok('hit points lost', evs(log, 'bossHit').length >= 1 || !c.s.alive)];
    }
  });

  // ---------- Echo ----------
  SC.scenario('t:echo', {
    loop: 840, seed: 6, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 7.5, 4.5, 0); c.s = add(c, 'echo', 13, 7.5, Math.PI); },
    act(c) {
      const inp = Object.assign(mkAim(c, c.s), dodge(c) || {}), d = c.d, p = c.p;
      const sh = c.sim.shells.find((s) => s.echo && s.bounces >= 6 && s.age > 0);
      if (sh && p.cool <= 0 && c.t >= (d.next || 0)) {
        const ic = intercept(p, sh, sh.vx, sh.vy, SHELL);
        if (ic && ic.t < 90 && ic.x > 60 && ic.x < 580 && ic.y > 60 && ic.y < 340 && S().lineClear(c.sim, p.x, p.y, ic.x, ic.y)) { inp.ax = ic.x; inp.ay = ic.y; inp.fire = true; d.next = c.t + 40; }
      }
      return inp;
    },
    caps: [[0, 'An Echo fires a halo shell.'], [140, 'It never stops ricocheting around the room...'], [(c) => c.sim.shells.some((s) => s.echo && s.bounces >= 6) ? (c.lvl > 1 ? 'Hardened shell: yours cannot cancel it.' : 'Six bounces and counting: only another shell can stop it.') : '']],
    check(c, log) {
      const g = evs(log, 'gone', (e) => e.kind === 'echo');
      return [ok('shell bounced six or more times', g.some((e) => e.bounces >= 6), Math.max(0, ...g.map((e) => e.bounces))), c.lvl > 1 ? ok('hardened shell is not cancelled', !g.some((e) => e.cancel)) : ok('cancelled by a shell', g.some((e) => e.cancel && e.bounces >= 6))];
    }
  });

  // ---------- Phantom ----------
  SC.scenario('t:phantom', {
    loop: 840, seed: 3, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 2.5, 7.5, 0); c.s = add(c, 'phantom', 12.5, 2.5, Math.PI); c.s.reveal = 0; },
    act(c) {
      const t = c.t, p = c.p, inp = mkAim(c, c.s);
      if (t < 520) { const w = [[2.5, 7.5], [2.5, 4.5], [6.5, 4.5], [6.5, 8], [9.5, 4.5]][Math.floor(t / 100) % 5]; Object.assign(inp, U.toward(p, pc(w[0]), pc(w[1]))); }
      Object.assign(inp, dodge(c) || {});
      if (t >= 560 && c.s.alive && t % 25 === 0 && openLine(c, c.s, [])) inp.fire = true;
      return inp;
    },
    caps: [[0, 'The Phantom is invisible; only its tread marks show where it goes.'], [190, 'It flickers into view every few seconds...'], [(c) => c.s.vis > 0.7 ? '...and whenever it fires.' : ''], [560, 'It can still be hit while hidden.']],
    sample(c) { return { x: c.s.x, y: c.s.y, vis: c.s.vis, alive: c.s.alive, hit: hitsOnHelper(c) }; },
    check(c, log, ser) {
      const live = ser.filter((q) => q.alive), hidden = live.filter((q) => q.vis < 0.3).length / live.length, fires = evs(log, 'fire', (e) => e.id === c.s.id);
      const shown = fires.filter((f) => ser.some((q) => q.t >= f.t && q.t <= f.t + 14 && q.vis > 0.8)).length;
      return [ok('hidden most of the time', hidden > 0.5, hidden.toFixed(2)), ok('moved (tread marks)', pathLen(ser) > 200, Math.round(pathLen(ser))), ok('revealed when firing', fires.length >= 1 && shown >= 1, shown + '/' + fires.length), ok('flickered into view', ser.some((q) => q.vis > 0.8))];
    }
  });

  // ---------- Rocketeer ----------
  SC.scenario('t:rocketeer', {
    loop: 780, seed: 5, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 1, 4.5, 0); c.s = add(c, 'rocketeer', 12.5, 4.5, Math.PI); c.d.dm = dummy(c, 1, 3.5, 'drifter'); },
    act(c) {
      const d = c.d, p = c.p, inp = mkAim(c, c.s);
      // wait against the wall beside the dummy, then step down out of the rocket's line once it is in the air
      if (d.out == null && c.sim.shells.some((s) => s.kind === 'rocket')) d.out = c.t;
      if (d.out == null || c.t < d.out + 6) return inp;
      if (c.t < d.out + 60) { Object.assign(inp, U.toward(p, pc(2.5), pc(7.5))); return inp; }
      Object.assign(inp, dodge(c) || {});
      shoot(c, inp, 430, 24);
      return inp;
    },
    caps: [[0, 'A tank waits against the wall beside a parked one...'], [(c) => (c.d.out != null ? 'The Rocketeer fires; the tank steps out of its line.' : '')], [(c) => (c.d.boom ? 'The rocket bursts on the wall: the blast catches the tank beside it.' : '')], [430, 'Its reload is long: shoot back now.']],
    sample(c) { if (c.sim.events.some((e) => e.type === 'e2rocketBoom')) c.d.boom = true; return { hit: hitsOnHelper(c), dm: c.d.dm.alive }; },
    check(c, log) {
      const r = evs(log, 'spawn', (e) => e.owner === c.s.id && e.kind === 'rocket'), bm = evs(log, 'e2rocketBoom'), k = evs(log, 'tankDestroyed', (e) => e.tankType === 'drifter')[0];
      const wallBoom = bm.find((e) => S().solidPx(c.sim, e.x - 4, e.y) || S().solidPx(c.sim, e.x + 4, e.y) || S().solidPx(c.sim, e.x, e.y - 4) || S().solidPx(c.sim, e.x, e.y + 4));
      return [ok('rockets fired', r.length >= 2, r.length), ok('long reload', r.length < 2 || r[1].t - r[0].t >= c.s.def.cooldown * 0.9),
        ok('rocket burst on a wall', !!wallBoom, bm.length), ok('blast caught the tank at the wall', k && wallBoom && k.t === wallBoom.t && k.via === null, k && k.t), ok('no wall broke', !evs(log, 'wallBreak').length), ok('destroyed', !c.s.alive)];
    }
  });

  // ---------- Rattler ----------
  SC.scenario('t:rattler', {
    loop: 780, seed: 5, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'rattler', 12.5, 4.5, Math.PI); },
    act(c) {
      const inp = mkAim(c, c.s), s = c.s, rt = s.rt;
      if (!(rt && rt.st === 'burst')) Object.assign(inp, dodge(c) || {});
      if (rt && rt.st === 'burst' && c.t % 8 === 0) { inp.ax = s.x; inp.ay = s.y; inp.fire = true; }
      if (c.t >= 560 && c.s.alive) shoot(c, inp, 560, 30);
      return inp;
    },
    caps: [[0, 'The Rattler spins its barrel up first...'], [(c) => c.s.rt && c.s.rt.st === 'burst' ? '...then sprays a burst of small bullets.' : ''], [(c) => c.s.rt && c.s.rt.st === 'burst' ? 'Any shell of yours cancels the bullets it meets.' : '']],
    check(c, log) {
      const b = evs(log, 'spawn', (e) => e.owner === c.s.id && e.kind === 'bullet'), bursts = [];
      for (const e of b) { const l = bursts[bursts.length - 1]; if (l && e.t - l.last <= 6) { l.n++; l.last = e.t; } else bursts.push({ n: 1, last: e.t }); }
      const [lo, hi] = Array.isArray(c.s.def.burst) ? c.s.def.burst : RY.E2.RATTLER.burst;
      const cut = evs(log, 'gone', (e) => e.kind === 'bullet' && !e.hit && !e.cancel && log.some((q) => q.type === 'spawn' && q.owner === c.p.id && q.t <= e.t && Math.hypot(q.x - e.x, q.y - e.y) < 600)).length;
      return [ok('burst of the configured size', bursts.length >= 1 && bursts.some((q) => q.n >= lo && q.n <= hi), bursts.map((q) => q.n)), ok('shell cancelled bullets', evs(log, 'shellDie').length >= 1 || cut >= 1)];
    }
  });

  // ---------- Janus ----------
  SC.scenario('t:janus', {
    loop: 780, seed: 3, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 3.5, 4.5, 0); c.s = add(c, 'janus', 13.5, 4.5, Math.PI); },
    act(c) {
      const inp = mkAim(c, c.s), t = c.t, s = c.s, p = c.p;
      if (!s.alive || s.cool > 0 || s.grace > 0) c.d.hold = false;
      else { const v = E().janusVolley(c.sim, s, s.turret); c.d.hold = (v.front.hit === p || v.front.closest < p.r + 25) && !v.safe; }
      inp.mx = 0; inp.my = Math.sin(t * 0.012) * 0.8;
      Object.assign(inp, dodge(c) || {});
      shoot(c, inp, 600, 30);
      return inp;
    },
    caps: [[0, 'A Janus fires forward and backward at once.'], [(c) => c.d.hold ? 'With a wall at its back it holds fire: the rear shot would return.' : '']],
    sample(c) { return { unsafe: !!c.d.hold }; },
    check(c, log, ser) {
      const f = evs(log, 'spawn', (e) => e.owner === c.s.id), by = {};
      for (const e of f) (by[e.t] ||= []).push(e.ang);
      const both = Object.values(by).filter((a) => a.length === 2 && Math.abs(Math.abs(S().wrap(a[0] - a[1])) - Math.PI) < 0.05).length;
      return [ok('fired both ways at once', both >= 1, both), ok('withheld an unsafe volley', ser.filter((q) => q.unsafe).length >= 1, ser.filter((q) => q.unsafe).length)];
    }
  });

  // ---------- Hound ----------
  const PILLAR1 = [
    '################',
    '#..............#',
    '#..............#',
    '#.......#......#',
    '#.......#......#',
    '#.......#......#',
    '#..............#',
    '#..............#',
    '#..............#',
    '################'];
  SC.scenario('t:hound', {
    loop: 780, seed: 2, rows: PILLAR1, inv: true,
    setup(c) { put(c.p, 2.5, 7.5, 0); c.s = add(c, 'hound', 13.5, 4.5, Math.PI); },
    act(c) {
      const t = c.t, p = c.p, inp = mkAim(c, c.s);
      inp.mx = 0; inp.my = Math.floor(t / 90) % 2 ? 1 : -1;
      const m = c.sim.shells.find((s) => s.homing);
      if (m && dist(m, p) < 230 && p.cool <= 0 && S().lineClear(c.sim, p.x, p.y, m.x, m.y) && t >= (c.d.next || 0)) {
        const ic = intercept(p, m, m.vx, m.vy, SHELL);
        if (ic && ic.t < 60) { inp.ax = ic.x; inp.ay = ic.y; inp.fire = true; c.d.next = t + 60; }
      }
      return inp;
    },
    caps: [[0, 'The Hound has no clear shot, so it fires a homing missile.'], [(c) => c.sim.shells.some((s) => s.homing) ? 'The missile curves after a moving target...' : ''], [(c) => c.sim.shells.some((s) => s.homing && dist(s, c.p) < 230) ? '...but a shell of yours shoots it down.' : '']],
    check(c, log) {
      const m = evs(log, 'gone', (e) => e.kind === 'missile');
      return [ok('missile turned 0.8 rad or more', m.some((e) => e.turn >= 0.8), Math.max(0, ...m.map((e) => e.turn)).toFixed(2)), ok('missile ended without hitting the tank', m.length >= 1 && m.every((e) => !e.hit))];
    }
  });

  // ---------- Skater ----------
  SC.scenario('t:skater', {
    loop: 600, seed: 55, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'skater', 11.5, 4.5, Math.PI); c.d.gate = (cc) => cc.s.charges === 0 || (cc.s.dashT === 0 && cc.s.x > 170 && cc.s.x < 470 && cc.s.y > 140 && cc.s.y < 240); },
    act(c) {
      const inp = Object.assign(mkAim(c, c.s), dodge(c) || {});
      shoot(c, inp, 50, 25, 1);
      return inp;
    },
    caps: [[0, 'A basic tank shoots straight at the Skater.'], [(c) => c.s.alive && c.s.dashT > 0 ? 'It dashes aside, once per charge.' : ''], [(c) => c.s.alive && c.s.charges === 0 ? 'No charges left: the next shell hits.' : '']],
    sample(c) { return { charges: c.s.charges, alive: c.s.alive, hit: hitsOnHelper(c) }; },
    check(c, log, ser) {
      const dash = evs(log, 'e2dash'), k = evs(log, 'tankDestroyed')[0], max = c.s.maxCharges;
      return [ok('dashed as many times as it has charges', dash.length >= Math.min(2, max) && dash.length === max, dash.length + '/' + max), ok('hit only after the charges ran out', k && dash.length === max && k.t > dash[dash.length - 1].t && ser.find((q) => q.t === k.t - 1).charges === 0)];
    }
  });

  // ---------- Mirage ----------
  SC.scenario('t:mirage', {
    loop: 600, seed: 2, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'mirage', 11.5, 4.5, Math.PI); },
    act(c) {
      const s = c.s, inp = Object.assign(mkAim(c, s), dodge(c) || {}), cl = s.cl || [];
      const clone = cl.find((q) => q.alive);
      if (c.t >= 90 && c.t % 30 === 0) {
        if (clone && !c.d.clone) { if (openLine(c, clone, [s, ...cl])) { Object.assign(inp, lead(c.p, clone, SHELL, 1)); inp.fire = true; } }
        if (c.d.clone && c.t >= 240 && s.alive && openLine(c, s, cl)) { Object.assign(inp, lead(c.p, s, SHELL, 1)); inp.fire = true; }
      }
      return inp;
    },
    caps: [[0, 'A Mirage splits into decoys that fire harmless shells.'], [190, 'A hit on a clone removes only that clone.'], [385, 'A hit on the real tank removes them all.']],
    sample(c) { if (c.sim.events.some((e) => e.type === 'e2cloneDie')) c.d.clone = true; return { clones: (c.s.cl || []).length, alive: c.s.alive }; },
    check(c, log, ser) {
      const cd = evs(log, 'e2cloneDie'), kill = evs(log, 'tankDestroyed')[0], first = cd[0];
      return [ok('split into clones', evs(log, 'e2split').length >= 1), ok('a clone died while the real one lived', first && (!kill || first.t < kill.t)), ok('real kill removed every clone', kill && kill.tankType === 'mirage' && ser.find((q) => q.t === kill.t).clones === 0)];
    }
  });

  // ---------- Tosser ----------
  SC.scenario('t:tosser', {
    loop: 780, seed: 6, rows: PILLARS, inv: true,
    setup(c) { put(c.p, 2.5, 4.5, 0); c.s = add(c, 'tosser', 12.5, 4.5, Math.PI); },
    act(c) {
      const t = c.t, p = c.p, inp = mkAim(c, c.s);
      const w = [[2.5, 4.5], [2.5, 1.5], [6.5, 1.5], [6.5, 8], [2.5, 8]][Math.floor(t / 110) % 5];
      Object.assign(inp, U.toward(p, pc(w[0]), pc(w[1])), dodge(c) || {});
      if (t >= 520) {
        const m = c.sim.mines.find((q) => q.lobbed && q.age > 70 && S().lineClear(c.sim, p.x, p.y, q.x, q.y));
        if (m) { inp.ax = m.x; inp.ay = m.y; if (t % 24 === 0) inp.fire = true; }
      }
      return inp;
    },
    caps: [[0, (c) => (c.lvl === 3 ? 'An elite Tosser throws three mines at once.' : 'The Tosser lobs mines to where you are heading.')],
      [(c) => (c.sim.lobs || []).length ? (c.lvl > 1 ? 'Two marks: where it lands first, and where it bounces to.' : 'A marker shows where the mine will land.') : ''],
      [(c) => c.sim.mines.some((m) => m.lobbed && m.age > 60) ? (c.lvl > 1 ? 'It hops along your path and arms on the second mark.' : 'It arms after a second and waits.') : ''], [520, 'A shell sets it off from afar.']],
    sample(c) { const L = c.sim.lobs || []; return { armed: c.sim.mines.filter((m) => m.lobbed && m.age >= 60).length, lobs: L.length, two: L.filter((l) => l.bx != null).length }; },
    check(c, log, ser) {
      const out = [ok('mines lobbed', evs(log, 'e2lob').length >= 2, evs(log, 'e2lob').length), ok('mine landed', evs(log, 'e2lobLand').length >= 1), ok('landed mine armed', ser.some((q) => q.armed > 0)), ok('marker shown in flight', ser.some((q) => q.lobs > 0))];
      if (c.lvl > 1) {
        const hops = evs(log, 'e2lobHop'), land = evs(log, 'e2lobLand');
        out.push(ok('bounced, landing on the second mark', hops.length >= 1 && hops.filter((h) => h.t + RY.E2.TOSSER.hop < c.demo.scen.loop - 1).every((h) => land.some((q) => q.t > h.t && Math.hypot(q.x - h.tx, q.y - h.ty) < 0.01)), hops.length), ok('both marks shown in flight', ser.some((q) => q.two > 0)));
      }
      if (c.lvl === 3) out.push(ok('three mines in one throw', evs(log, 'e2lob', (e) => e.n === 3).length >= 1 && ser.some((q) => q.lobs >= 3), Math.max(...ser.map((q) => q.lobs))));
      return out;
    }
  });

  // ---------- Quartermaster ----------
  const CHOKE = [
    '################',
    '#......#.......#',
    '#......#.......#',
    '#......#.......#',
    '#..............#',
    '#..............#',
    '#......#.......#',
    '#......#.......#',
    '#......#.......#',
    '################'];
  SC.scenario('t:quartermaster', {
    loop: 840, seed: 2, rows: CHOKE, inv: true,
    setup(c) { put(c.p, 3, 4.5, 0); c.s = add(c, 'quartermaster', 12, 4.5, Math.PI); },
    act(c) {
      const t = c.t, inp = mkAim(c, c.s);
      const w = [[3, 4.5], [3, 1.5], [3, 8], [10.5, 4.5]][Math.floor(t / 130) % 4];
      Object.assign(inp, U.toward(c.p, pc(w[0]), pc(w[1])), dodge(c) || {});
      shoot(c, inp, 620, 36);
      return inp;
    },
    caps: [[0, 'The Quartermaster shoots...'], [(c) => c.sim.mines.some((m) => m.owner === c.s.id) ? '...and lays mines at chokepoints.' : ''], [620, 'It keeps clear of its own mines.']],
    check(c, log) { const m = evs(log, 'mineLaid', (e) => true).length; return [ok('laid mines', m >= 1, m), ok('fired', evs(log, 'fire', (e) => e.id === c.s.id).length >= 2)]; }
  });

  // ---------- Fable Tank ----------
  const CUT = 330;
  SC.scenario('t:fable', {
    loop: 600, seed: 3, inv: true, cuts: [CUT],
    setup(c) { put(c.p, 2, 4.5, 0); c.s = add(c, 'fable', 9.5, 4.5, Math.PI); c.d.v = 0; },
    act(c) {
      const s = c.s, p = c.p, d = c.d, inp = mkAim(c, s);
      if (c.t === CUT) {
        // second beat: it sits in a corner of the yard, you stand a few cells out
        c.sim.shells.length = 0;
        put(s, 14, 1, Math.PI); put(p, 11.4, 3.6, 0); s.vx = s.vy = p.vx = p.vy = 0; s.ai = {}; s.cool = s.def.cooldown; p.cool = 0;
      }
      if (!s.alive) return Object.assign(inp, dodge(c) || {});
      if (c.t < CUT) {
        // single aimed shots from range: each one is read and slipped
        Object.assign(inp, dodge(c) || {});
        if (c.t >= 30 && c.t % 32 === 4 && openLine(c, s, [])) inp.fire = true;
      } else {
        // a quick five-shell volley fanned over the corner
        Object.assign(inp, lead(p, s, SHELL, 0.5));
        if (d.v < 5 && p.cool <= 0 && openLine(c, s, [])) { inp.fire = true; d.v++; }
      }
      return inp;
    },
    caps: [[0, 'The Fable Tank reads every shell, ricochets included...'], [60, '...and drives where none of them will reach it.'], [CUT, 'Pinned in a corner...'], [CUT + 30, '...a quick volley leaves it nowhere to go.']],
    sample(c) { return { x: c.s.x, y: c.s.y, alive: c.s.alive }; },
    check(c, log, ser) {
      const shots = evs(log, 'fire', (e) => e.team === 'p'), k = evs(log, 'tankDestroyed', (e) => e.tankType === 'fable')[0], open = shots.filter((e) => e.t < CUT).length, vol = shots.filter((e) => e.t >= CUT && (!k || e.t <= k.t)).length;
      return [ok('read single shots and survived them', open >= 6 && ser.find((q) => q.t === CUT - 1).alive, open),
        ok('fired back', evs(log, 'fire', (e) => e.id === c.s.id).length >= 1), ok('destroyed by the volley in the corner', k && k.t > CUT && k.x > pc(12) && k.y < pc(3) && vol <= 5, k && vol)];
    }
  });
  // ---------- stickers: the sticker rides on a plain tank (the Drifter); a frozen subject stands in the line of fire ----------
  const stick = (c, t, id) => { RY.Stickers.give(c.sim, t, id); return t; };
  const still = (c, cx, cy, id) => stick(c, dummy(c, cx, cy, 'drifter'), id);

  SC.scenario('k:armoured', {
    loop: 600, seed: 8, inv: true,
    setup(c) { put(c.p, 2, 4.5, 0); c.s = still(c, 12, 4.5, 'armoured'); c.s.hull = c.s.turret = Math.PI; },
    act(c) { const inp = mk(c, c.s); if ((c.t === 40 || c.t === 250) && c.s.alive) inp.fire = true; return inp; },
    caps: [[0, 'A steel plate is stuck on this tank.'], [40, 'The first shell...'], [150, '...knocks the plate off. The tank itself is untouched.'], [250, 'The second shell...'], [340, '...destroys it. The plate never returns.']],
    sample(c) { return { alive: c.s.alive, on: c.s.stk.on }; },
    check(c, log, ser) {
      const pl = evs(log, 'stkPlate'), k = evs(log, 'tankDestroyed')[0];
      return [ok('first hit knocks the plate off', pl.length === 1 && ser.find((q) => q.t === pl[0].t).on === 0),
        ok('tank survives that hit', pl[0] && ser.find((q) => q.t === pl[0].t + 20).alive),
        ok('second hit destroys it', k && pl[0] && k.t > pl[0].t + 60 && evs(log, 'tankDestroyed').length === 1)];
    }
  });

  SC.scenario('k:bubble', {
    loop: 840, seed: 8, inv: true,
    setup(c) { put(c.p, 2, 4.5, 0); c.s = still(c, 12, 4.5, 'bubble'); c.s.hull = c.s.turret = Math.PI; },
    act(c) {
      const inp = mk(c, c.s), d = c.d, st = c.s.stk;
      if (!st.on && d.pop == null) d.pop = c.t;
      if (d.pop != null && st.on && d.again == null) d.again = c.t + 40;
      if (c.t === 40 || c.t === d.again) inp.fire = true;
      return inp;
    },
    caps: [[0, 'A soap bubble shields this tank.'], [40, 'A shell pops it...'], [150, '...and the tank is unharmed. The bubble re-forms after 8 seconds without a hit.'], [560, 'It is back.'], (c) => (c.d.again != null && c.t >= c.d.again ? 'The next shell pops it again.' : '')],
    sample(c) { return { alive: c.s.alive, on: c.s.stk.on }; },
    check(c, log, ser) {
      const pop = evs(log, 'stkPop'), form = evs(log, 'stkForm');
      return [ok('a shell pops the bubble', pop.length >= 1 && ser.find((q) => q.t === pop[0].t).on === 0),
        ok('it re-forms after 8 s', form.length === 1 && form[0].t - pop[0].t >= 478 && form[0].t - pop[0].t <= 482, form[0] && form[0].t - pop[0].t),
        ok('it pops again, nothing dies', pop.length === 2 && pop[1].t > form[0].t && evs(log, 'tankDestroyed').length === 0 && c.s.alive)];
    }
  });

  const VOLROWS = ['################', '#..............#', '#..............#', '#.........bbb..#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '################'];
  SC.scenario('k:volatile', {
    loop: 480, seed: 8, rows: VOLROWS, inv: true,
    setup(c) {
      put(c.p, 2, 4.2, 0);
      c.d.a = still(c, 10, 4.2, 'volatile'); c.d.b = still(c, 11.2, 4.2, 'volatile'); c.d.c = still(c, 12.4, 4.2, 'swift');
      c.d.a.hull = c.d.a.turret = Math.PI;
    },
    act(c) { const inp = mk(c, c.d.a); if (c.t === 50) inp.fire = true; return inp; },
    caps: [[0, 'Two Volatile tanks and a plain one stand together.'], [50, 'One shell...'], (c) => (c.d.a.alive ? '' : 'A fuse flashes for a fifth of a second, then it blasts.'), (c) => (c.d.b.alive ? '' : 'The blast sets off the next Volatile tank, and hits the plain one.'), [260, 'The walls beside the blasts stay standing.']],
    sample(c) { return { n: c.sim.tanks.filter((t) => t.alive && t.team === 'e').length }; },
    check(c, log) {
      const kills = evs(log, 'tankDestroyed'), ex = evs(log, 'explosion'), T = RY.CFG.TILE;
      return [ok('three tanks die from one shell', kills.length === 3, kills.length),
        ok('each blast follows its kill by the warning', kills.length === 3 && ex.length === 2 && ex[0].t - kills[0].t === RY.STICKERS.VOLATILE.warn && ex[1].t - kills[1].t === RY.STICKERS.VOLATILE.warn, ex.map((e) => e.t)),
        ok('the chain kills in order', kills.length === 3 && kills[0].t < kills[1].t && kills[1].t < kills[2].t),
        ok('walls stay up', [10, 11, 12].every((x) => c.sim.grid[3][x] === T.BREAK) && evs(log, 'wallBreak').length === 0)];
    }
  });

  SC.scenario('k:swift', {
    loop: 420, seed: 8, inv: true,
    setup(c) {
      put(c.p, 14, 4.75, Math.PI);
      c.d.plain = add(c, 'twin', 1.5, 2.5, 0, { grace: 99999 }); c.d.fast = stick(c, add(c, 'twin', 1.5, 7, 0, { grace: 99999 }), 'swift');
    },
    act(c) { return { mx: 0, my: 0, ax: c.d.plain.x, ay: c.d.plain.y }; },
    caps: [[0, 'Two identical Twins chase you. The lower one is Swift.'], [100, 'It drives 30% faster, and nothing else about it changes.']],
    sample(c) { return { p: c.d.plain.x - pc(1.5), f: c.d.fast.x - pc(1.5) }; },
    check(c, log, ser) {
      const q = ser.find((r) => r.t === 100), k = q.f / q.p;
      return [ok('Swift covers 30% more ground', k > 1.25 && k < 1.35, k.toFixed(3)), ok('it arrives first', ser.find((r) => r.f >= 300).t < ser.find((r) => r.p >= 300).t)];
    }
  });

  SC.scenario('k:rapid', {
    loop: 720, seed: 8, inv: true,
    setup(c) {
      put(c.p, 9, 4.75, Math.PI);
      for (const [k, cy, id] of [['plain', 2.5, null], ['fast', 7, 'rapid']]) {
        const t = add(c, 'twin', 4, cy, Math.atan2(pc(4.75) - pc(cy), pc(9) - pc(4)));
        t.def = Object.assign({}, t.def, { speed: 0 });
        if (id) stick(c, t, id);
        c.d[k] = t;
      }
    },
    act(c) { return { mx: 0, my: 0, ax: c.d.plain.x, ay: c.d.plain.y }; },
    caps: [[0, 'Two identical Twins, held still. The lower one is Rapid.'], [200, 'Its reload runs 30% quicker, so it fires more often.']],
    sample(c) { return { n: c.sim.tick }; },
    check(c, log) {
      const n = (t) => evs(log, 'fire', (e) => e.id === t.id).length, a = n(c.d.plain), b = n(c.d.fast);
      return [ok('both tanks fire', a >= 4, a), ok('Rapid fires about 30% more often', b >= a + 2 && b <= a * 1.5, a + ' vs ' + b)];
    }
  });
})();
