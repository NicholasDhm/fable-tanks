(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS;
  const WPX = COLS * CELL, HPX = ROWS * CELL, TAU = Math.PI * 2;

  // the Dragon (key J): ticks at 60/s, distances in px
  const DG = RY.DG = {
    XF_DUR: 84, XF_SLOW: 30, XF_FLAME: 50, XF_RING: 54, XF_BACK: 3, XF_FROM: 36, SPEED: 1.15,
    EMBERS: 4, HIT_IFRAMES: 42, REGROW: 300, LOCK: 360, IFRAMES: 90,
    BURN: 180, BURN_TICK: 30, FADE: 24, STRIPS: 8, IGNITE: 60,
    SHOT: { cd: 36, speed: 7, hw: 16, patch: 20, piece: 22, lag: 30, mouth: 108, range: 1400, boss: 2 },
    BREATH: { max: 240, refill: 180, min: 0.15, rays: 41, h0: 20, flare: 0.1, len: 1250, grow: 14, turn: (140 * Math.PI / 180) / 60, slow: 0.6, mouth: 108, step: 4, scorch: 6 },
    FLY: { rise: 24, land: 18, fast: 1.5, stam: 360, refill: 240, min: 0.2, gust: 80, gustPush: 36, drop: 24, dropR: 56, dropHit: 24, hover: 38 },
    SLAM: { r: 64, dmg: 2 },
    GUARD: { max: 120, cd: 300, slow: 0.3, r: 36 }
  };
  const BR = DG.BREATH, FL = DG.FLY, SH = DG.SHOT, GD = DG.GUARD;
  const DC = RY.DC, S = RY.Sim, X = S.x;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));

  function segDist(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const k = l2 > 1e-9 ? clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - (x0 + dx * k), py - (y0 + dy * k));
  }
  const ready = (p) => p.form === 'dragon' && p.dgT >= DG.XF_DUR;
  const flying = (p) => p.form === 'dragon' && p.dgFl > 0;
  const foes = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'e');
  const settleIfNeeded = (sim, p) => { if (S.tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) X.settle(sim, p); };

  // ---------- state ----------
  function init(sim, p) {
    Object.assign(sim, { dgFires: [], dgBalls: [], dgDrops: [], dgG: 0, dgGroups: [], dgCut: new Set() });
    Object.assign(p, {
      dgT: 0, dg: 0, dgEm: DG.EMBERS, dgEmT: 0, dgLock: 0, dgCdShot: 0, dgCdGuard: 0,
      dgBr: BR.max, dgBrOn: false, dgBrAng: 0, dgBrLatch: false, dgCone: null, dgBrT: 0,
      dgFl: 0, dgFlT: 0, dgFz: 0, dgStam: FL.stam, dgGd: 0, dgEmptyT: 0, dgExp: false
    });
  }

  function enter(sim, p, from) {
    settleIfNeeded(sim, p);
    Object.assign(p, { dgEm: DG.EMBERS, dgEmT: 0, dgBr: BR.max, dgStam: FL.stam, dgBrOn: false, dgBrLatch: true, dgCone: null, dgFl: 0, dgFlT: 0, dgFz: 0, dgGd: 0, dgCdGuard: 0, dgCdShot: 0 });
    p.vx = p.vy = 0;
    if (from === 'tank') { p.dgT = 1; ev(sim, 'dragonXf', { dir: 1, x: p.x, y: p.y }); }
    else { p.dgT = DG.XF_DUR - DG.XF_FROM; ev(sim, 'dragonMorph', { to: 'dragon', from, x: p.x, y: p.y }); }
    p.dg = p.dgT / DG.XF_DUR;
  }

  function stopAttacks(sim, p) {
    if (p.dgBrOn) endBreath(sim, p, 'form');
    p.dgGd = 0;
  }

  function exit(sim, p, to) {
    stopAttacks(sim, p);
    p.dgFl = 0; p.dgFlT = 0; p.dgFz = 0; p.dgCone = null;
    if (to === 'tank') {
      p.dgT = DG.XF_DUR - 1; p.dg = p.dgT / DG.XF_DUR;
      ev(sim, 'dragonXf', { dir: -1, x: p.x, y: p.y });
    } else { p.dgT = 0; p.dg = 0; }
    settleIfNeeded(sim, p);
  }

  function collapse(sim, p) {
    stopAttacks(sim, p);
    p.form = 'tank'; p.dgT = 0; p.dg = 0; p.dgFl = 0; p.dgFz = 0; p.dgFlT = 0; p.dgCone = null; p.morph = null; p.dgEm = 0;
    p.dgLock = DG.LOCK; p.iframes = DG.IFRAMES;
    settleIfNeeded(sim, p);
    ev(sim, 'dragonCollapse', { x: p.x, y: p.y, hull: p.hull });
  }

  // an incoming hit on the formed Dragon. True = the hit is consumed.
  function hit(sim, p, src) {
    if (!ready(p)) return false;
    if (p.dgGd > 0 || p.dgFl === 3) return true;
    if (flying(p)) {
      const c = sim.cause;
      const hurt = src === 'blast' && (c === -2 || c === -6 || (c > 0 && !(sim.via && sim.via.k === 'mine')));
      if (!hurt) return true;
    }
    p.dgEm--; p.iframes = Math.max(p.iframes, DG.HIT_IFRAMES);
    if (p.dgEm <= 0) { collapse(sim, p); return true; }
    ev(sim, 'dragonEmber', { kind: 'lost', x: p.x, y: p.y, em: p.dgEm });
    return true;
  }

  // ---------- fire on the floor and on wall faces ----------
  function newGroup(sim) {
    const ids = sim.dgGroups;
    while (ids.length >= DG.STRIPS) {
      const old = ids.shift();
      sim.dgCut.add(old);
      for (const f of sim.dgFires) if (f.g === old) { f.cut = true; f.end = Math.min(f.end, sim.tick + DG.FADE); }
    }
    ids.push(++sim.dgG);
    return sim.dgG;
  }

  function addPrim(sim, g, kind, x0, y0, x1, y1, hw, extra) {
    const cut = sim.dgCut.has(g), f = Object.assign({ g, kind, x0, y0, x1, y1, hw, t0: sim.tick, end: sim.tick + (cut ? DG.FADE : DG.BURN), cut }, extra);
    sim.dgFires.push(f);
    return f;
  }

  function stepFires(sim, p) {
    const F = sim.dgFires;
    if (!F.length && !sim.dgGroups.length) return;
    let gone = null;
    for (const f of F) if (sim.tick >= f.end) (gone ||= []).push(f);
    if (gone) {
      sim.dgFires = sim.dgFires.filter((f) => sim.tick < f.end);
      ev(sim, 'dragonBurnOut', { segs: gone.map((f) => ({ kind: f.kind, x0: f.x0, y0: f.y0, x1: f.x1, y1: f.y1, hw: f.hw })) });
    }
    const live = sim.dgFires;
    if (sim.dgGroups.length) sim.dgGroups = sim.dgGroups.filter((g) => live.some((f) => f.g === g) || sim.dgBalls.some((b) => b.g === g) || sim.dgDrops.some((q) => q.g === g));
    if (!live.length) { for (const t of sim.tanks) t.dgFireCd = 0; return; }
    const near = (x, y, pad) => { for (const f of live) if (segDist(x, y, f.x0, f.y0, f.x1, f.y1) < f.hw + pad) return true; return false; };
    for (const t of sim.tanks) {
      if (!t.alive || t.team !== 'e') continue;
      if (!near(t.x, t.y, t.r * 0.8)) { t.dgFireCd = 0; continue; }
      if ((t.dgFireCd || 0) > 0 && --t.dgFireCd > 0) continue;
      t.dgFireCd = DG.BURN_TICK;
      burn(sim, p, t, 1);
    }
    let any = false;
    for (const s of sim.shells) if (s.alive && near(s.x, s.y, 3)) { s.alive = false; any = true; ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'dragonSizzle', { x: s.x, y: s.y }); }
    if (any) sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines.slice()) if (m.alive && near(m.x, m.y, C.MINE.r)) X.detonateMine(sim, m, p);
    sim.mines = sim.mines.filter((m) => m.alive);
  }

  function burn(sim, p, t, dmg) {
    t.iframes = 0; sim.cause = p.id;
    S.damageTank(sim, t, dmg);
    ev(sim, 'dragonBurnHit', { x: t.x, y: t.y });
  }

  // ---------- ignition: the breath sets a tank alight; the burn runs to the end, then costs 1 hit ----------
  function ignite(sim, t) {
    t.burnT = 0; t.heat = 0.001;
    ev(sim, 'dragonIgnite', { id: t.id, x: t.x, y: t.y });
  }

  function stepBurns(sim, p) {
    for (const t of sim.tanks) {
      if (!(t.heat > 0)) { if (t.heat !== undefined) delete t.heat; continue; }
      if (!t.alive) { delete t.heat; delete t.burnT; continue; }
      if (++t.burnT < DG.IGNITE) { t.heat = t.burnT / DG.IGNITE; continue; }
      t.heat = 1;
      burn(sim, p, t, 1);
      ev(sim, 'dragonBurnDone', { id: t.id, x: t.x, y: t.y, dead: !t.alive });
      if (t.alive && p.dgBrOn && t.dgFlameT === sim.tick - 1) ignite(sim, t);
      else if (t.alive) { delete t.heat; delete t.burnT; }
      else delete t.burnT;
    }
  }

  // ---------- Fire Shot ----------
  function launchBall(sim, p, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    let x = p.x + c * SH.mouth, y = p.y + s * SH.mouth;
    if (S.solidPx(sim, x, y)) { x = p.x; y = p.y; }
    const b = { id: sim.nextId++, x, y, lx: x, ly: y, ang, vx: c * SH.speed, vy: s * SH.speed, g: newGroup(sim), run: 0, alive: true, t: 0 };
    sim.dgBalls.push(b);
    p.dgCdShot = SH.cd; p.recoil = 1;
    ev(sim, 'dragonShot', { x, y, ang });
  }

  function wallFace(sim, b, nx, ny) {
    const pcx = Math.floor(b.x / CELL), pcy = Math.floor(b.y / CELL), wcx = Math.floor(nx / CELL), wcy = Math.floor(ny / CELL);
    let dx = wcx - pcx, dy = wcy - pcy;
    if (dx && dy) { if (Math.abs(b.vx) >= Math.abs(b.vy)) dy = 0; else dx = 0; }
    if (!dx && !dy) { if (Math.abs(b.vx) >= Math.abs(b.vy)) dx = Math.sign(b.vx) || 1; else dy = Math.sign(b.vy) || 1; }
    return { cx: dx ? pcx + dx : wcx, cy: dy ? pcy + dy : wcy, dx, dy };
  }

  function burst(sim, p, b, wall, nx, ny) {
    const x = b.x, y = b.y;
    if (b.run > 0) addPrim(sim, b.g, 'path', b.lx, b.ly, x, y, SH.hw);
    addPrim(sim, b.g, 'patch', x, y, x, y, SH.patch);
    let face = null;
    if (wall) {
      const f = wallFace(sim, b, nx, ny), cx = f.cx, cy = f.cy;
      let o;
      if (f.dx) { const xf = f.dx > 0 ? cx * CELL : cx * CELL + CELL, ox = xf - f.dx * 5; o = addPrim(sim, b.g, 'wall', ox, cy * CELL + 2, ox, cy * CELL + CELL - 2, 7, { cx, cy, face: f.dx > 0 ? 'L' : 'R' }); }
      else { const yf = f.dy > 0 ? cy * CELL : cy * CELL + CELL, oy = yf - f.dy * 5; o = addPrim(sim, b.g, 'wall', cx * CELL + 2, oy, cx * CELL + CELL - 2, oy, 7, { cx, cy, face: f.dy > 0 ? 'T' : 'B' }); }
      face = { cx, cy, face: o.face };
    }
    ev(sim, 'dragonBurst', { x, y, wall: !!wall, face, ang: b.ang });
    b.alive = false;
  }

  function stepBalls(sim, p) {
    for (const b of sim.dgBalls) {
      b.t++;
      for (let i = 0; i < 2 && b.alive; i++) {
        const nx = b.x + b.vx / 2, ny = b.y + b.vy / 2;
        if (S.solidPx(sim, nx, ny) || nx < 0 || ny < 0 || nx > WPX || ny > HPX) { burst(sim, p, b, true, nx, ny); break; }
        b.x = nx; b.y = ny; b.run += SH.speed / 2;
        let victim = null;
        for (const t of sim.tanks) if (t.alive && t.team === 'e' && Math.hypot(t.x - b.x, t.y - b.y) < t.r + 4) { victim = t; break; }
        if (victim) {
          smite(sim, p, victim);
          burst(sim, p, b, false);
          break;
        }
        if (b.run >= SH.piece + SH.lag) {
          const ux = Math.cos(b.ang), uy = Math.sin(b.ang), ex = b.x - ux * SH.lag, ey = b.y - uy * SH.lag;
          addPrim(sim, b.g, 'path', b.lx, b.ly, ex, ey, SH.hw); b.lx = ex; b.ly = ey; b.run = SH.lag;
        }
      }
      if (b.alive && b.t * SH.speed > SH.range) b.alive = false;
    }
    if (sim.dgBalls.some((b) => !b.alive)) sim.dgBalls = sim.dgBalls.filter((b) => b.alive);
  }

  function smite(sim, p, t) {
    t.iframes = 0; sim.cause = p.id;
    t.dgFireCd = DG.BURN_TICK;
    S.damageTank(sim, t, t.def.boss ? SH.boss : 99);
    ev(sim, 'dragonBoom', { x: t.x, y: t.y, size: t.def.boss ? 34 : 26 });
  }

  // ---------- dive-bomb fire drop ----------
  function launchDrop(sim, p, inp) {
    const tx = clamp(inp.ax, CELL, WPX - CELL), ty = clamp(inp.ay, CELL, HPX - CELL);
    sim.dgDrops.push({ sx: p.x, sy: p.y, x: tx, y: ty, t: 0, g: newGroup(sim) });
    p.dgCdShot = SH.cd; p.recoil = 1;
    ev(sim, 'dragonDrop', { x: p.x, y: p.y, tx, ty });
  }

  function stepDrops(sim, p) {
    for (const d of sim.dgDrops) {
      if (++d.t < FL.drop) continue;
      d.done = true;
      addPrim(sim, d.g, 'patch', d.x, d.y, d.x, d.y, FL.dropR, { drop: true });
      for (const t of foes(sim)) if (Math.hypot(t.x - d.x, t.y - d.y) < t.r + FL.dropHit) smite(sim, p, t);
      ev(sim, 'dragonDropHit', { x: d.x, y: d.y, r: FL.dropR });
    }
    if (sim.dgDrops.some((d) => d.done)) sim.dgDrops = sim.dgDrops.filter((d) => !d.done);
  }

  // ---------- Fire Breath ----------
  // A fan of rays from the mouth; each stops at the first wall cell, so the flame fills only what the rays reach.
  function castCone(sim, ox, oy, ang, air, out, max) {
    const N = BR.rays, c = Math.cos(ang), s = Math.sin(ang), th = Math.atan(BR.flare);
    const cone = out || { len: new Float32Array(N), ex: new Float32Array(N), ey: new Float32Array(N), nx: new Float32Array(N), ny: new Float32Array(N), hit: new Int16Array(N), brk: new Int16Array(N) };
    cone.ox = ox; cone.oy = oy; cone.ang = ang; cone.c = c; cone.s = s; cone.n = N; cone.air = !!air;
    const ocx = Math.floor(ox / CELL), ocy = Math.floor(oy / CELL), lim = 120, far = max == null ? BR.len : Math.min(BR.len, max);
    let reach = 0;
    for (let i = 0; i < N; i++) {
      const u = -1 + 2 * i / (N - 1), sx = ox - s * u * BR.h0, sy = oy + c * u * BR.h0, a = ang + u * th, dx = Math.cos(a) * BR.step, dy = Math.sin(a) * BR.step;
      let x = sx, y = sy, d = 0, blocked = 0, brk = -1, wcx = 0, wcy = 0;
      while (d < far) {
        const nx = x + dx, ny = y + dy;
        if (nx < -lim || ny < -lim || nx > WPX + lim || ny > HPX + lim) break;
        const cx = Math.floor(nx / CELL), cy = Math.floor(ny / CELL);
        if (!(air && cx === ocx && cy === ocy) && S.solidPx(sim, nx, ny)) { blocked = 1; wcx = cx; wcy = cy; break; }
        x = nx; y = ny; d += BR.step;
      }
      cone.len[i] = d; cone.ex[i] = x; cone.ey[i] = y; cone.hit[i] = blocked;
      if (blocked) {
        const qx = clamp(x, wcx * CELL, wcx * CELL + CELL), qy = clamp(y, wcy * CELL, wcy * CELL + CELL);
        let nx = x - qx, ny = y - qy, l = Math.hypot(nx, ny);
        if (l < 1e-6) { nx = -Math.cos(a); ny = -Math.sin(a); l = 1; }
        cone.nx[i] = nx / l; cone.ny[i] = ny / l;
        brk = wcx >= 0 && wcy >= 0 && wcx < COLS && wcy < ROWS && sim.grid[wcy][wcx] === TT.BREAK ? wcy * COLS + wcx : -1;
      } else { cone.nx[i] = 0; cone.ny[i] = 0; }
      cone.brk[i] = brk;
      if (d > reach) reach = d;
    }
    cone.reach = reach;
    return cone;
  }

  // is a circle at (x, y) inside the flame the cone's rays reach?
  function inCone(cone, x, y, r) {
    const dx = x - cone.ox, dy = y - cone.oy, along = dx * cone.c + dy * cone.s, side = -dx * cone.s + dy * cone.c;
    if (along < -r) return false;
    const h = BR.h0 + BR.flare * Math.max(0, along), N = cone.n, rr = r * 0.5;
    const u0 = (side - rr) / h, u1 = (side + rr) / h;
    if (u1 < -1 || u0 > 1) return false;
    const i0 = clamp(Math.floor((u0 + 1) / 2 * (N - 1)), 0, N - 1), i1 = clamp(Math.ceil((u1 + 1) / 2 * (N - 1)), 0, N - 1);
    for (let i = i0; i <= i1; i++) if (cone.len[i] >= along - rr) return true;
    return false;
  }

  function mouth(sim, p, ang, air) {
    const c = Math.cos(ang), s = Math.sin(ang);
    if (air) return { x: p.x + c * 8, y: p.y + s * 8 };
    let d = 0;
    while (d < BR.mouth && !S.solidPx(sim, p.x + c * (d + 4), p.y + s * (d + 4))) d += 4;
    return { x: p.x + c * d, y: p.y + s * d };
  }

  function endBreath(sim, p, why) {
    if (!p.dgBrOn) return;
    p.dgBrOn = false; p.dgCone = null;
    if (why === 'empty') { p.dgBrLatch = true; ev(sim, 'dragonEmpty', { x: p.x, y: p.y }); }
    ev(sim, 'dragonBreathEnd', { x: p.x, y: p.y, why });
  }

  function empty(sim, p) {
    if (p.dgEmptyT > 0) return;
    p.dgEmptyT = 24;
    ev(sim, 'dragonEmpty', { x: p.x, y: p.y });
  }

  function breathe(sim, p, inp, aimAng) {
    const held = !!inp.secondaryHeld;
    if (!held) p.dgBrLatch = false;
    if (p.dgBrOn) {
      if (!held) { endBreath(sim, p, 'release'); return; }
      if (aimAng != null) p.dgBrAng = S.turnToward(p.dgBrAng, aimAng, BR.turn);
    } else if (held && !p.dgBrLatch && p.dgGd === 0) {
      if (p.dgBr >= BR.max * BR.min) { p.dgBrOn = true; p.dgBrAng = aimAng != null ? aimAng : p.turret; p.dgBrT = 0; ev(sim, 'dragonBreathStart', { x: p.x, y: p.y, ang: p.dgBrAng }); }
      else { p.dgBrLatch = true; empty(sim, p); }
    }
    if (!p.dgBrOn) return;
    p.turret = p.dgBrAng; p.dgBrT++;
    p.dgBr -= 1;
    const air = p.dgFl > 0, m = mouth(sim, p, p.dgBrAng, air);
    const cone = p.dgCone = castCone(sim, m.x, m.y, p.dgBrAng, air, p.dgCone, p.dgBrT * BR.grow);
    for (const t of foes(sim)) {
      if (!inCone(cone, t.x, t.y, t.r)) continue;
      t.dgFlameT = sim.tick;
      if (!(t.heat > 0)) ignite(sim, t);
    }
    let any = false;
    for (const s of sim.shells) if (s.alive && inCone(cone, s.x, s.y, 3)) { s.alive = false; any = true; ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'dragonSizzle', { x: s.x, y: s.y }); }
    if (any) sim.shells = sim.shells.filter((s) => s.alive);
    for (const mi of sim.mines.slice()) if (mi.alive && inCone(cone, mi.x, mi.y, C.MINE.r)) X.detonateMine(sim, mi, p);
    sim.mines = sim.mines.filter((mi) => mi.alive);
    if (p.dgBrT % BR.scorch === 1) {
      const cells = [];
      for (let i = 0; i < cone.n; i++) if (cone.brk[i] >= 0 && cells.indexOf(cone.brk[i]) < 0) cells.push(cone.brk[i]);
      if (cells.length) ev(sim, 'dragonScorch', { cells });
    }
    if (p.dgBr <= 0) { p.dgBr = 0; endBreath(sim, p, 'empty'); }
  }

  // ---------- flight ----------
  function takeoff(sim, p) {
    if (p.dgStam < FL.stam * FL.min) { empty(sim, p); return; }
    p.dgFl = 1; p.dgFlT = 0;
    for (const s of sim.shells) {
      const dx = s.x - p.x, dy = s.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d >= FL.gust || !s.alive) continue;
      s.vx = dx / d * s.speed; s.vy = dy / d * s.speed;
    }
    for (const m of sim.mines) {
      const dx = m.x - p.x, dy = m.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d >= FL.gust || !m.alive) continue;
      const nx = m.x + dx / d * FL.gustPush, ny = m.y + dy / d * FL.gustPush;
      if (!S.solidPx(sim, nx, ny)) { m.x = nx; m.y = ny; }
    }
    ev(sim, 'dragonTakeoff', { x: p.x, y: p.y, r: FL.gust });
  }

  function startLanding(sim, p, why) {
    if (p.dgFl !== 2 && p.dgFl !== 1) return;
    p.dgFl = 3; p.dgFlT = 0;
    ev(sim, 'dragonLanding', { x: p.x, y: p.y, why });
  }

  function slam(sim, p) {
    p.dgFl = 0; p.dgFlT = 0; p.dgFz = 0; p.vx *= 0.3; p.vy *= 0.3;
    if (S.tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) X.settle(sim, p); else X.resolveWalls(sim, p);
    ev(sim, 'dragonLand', { x: p.x, y: p.y, r: DG.SLAM.r });
    X.abilityBlast(sim, p.x, p.y, DG.SLAM.r, { dmg: DG.SLAM.dmg, shells: false });
  }

  function stepFlight(sim, p) {
    if (p.dgFl === 1) {
      p.dgFlT++; p.dgFz = clamp(p.dgFlT / FL.rise, 0, 1);
      p.dgStam--;
      if (p.dgFlT >= FL.rise) { p.dgFl = 2; p.dgFlT = 0; p.dgFz = 1; }
    } else if (p.dgFl === 2) {
      p.dgFlT++; p.dgFz = 1;
      if (--p.dgStam <= 0) { p.dgStam = 0; ev(sim, 'dragonEmpty', { x: p.x, y: p.y }); startLanding(sim, p, 'stamina'); }
    } else if (p.dgFl === 3) {
      p.dgFlT++; p.dgFz = clamp(1 - p.dgFlT / FL.land, 0, 1);
      if (p.dgFlT >= FL.land) slam(sim, p);
    }
  }

  function fly(sim, p, dx, dy, scale) {
    const sp = p.def.speed * scale * (p.pu ? RY.Expedition.speedK(p) : 1);
    p.vx += (dx * sp - p.vx) * 0.3; p.vy += (dy * sp - p.vy) * 0.3;
    if (!dx && !dy && Math.abs(p.vx) + Math.abs(p.vy) < 0.05) p.vx = p.vy = 0;
    const ox = p.x, oy = p.y;
    p.x += p.vx; p.y += p.vy;
    if (sim.exp) RY.Expedition.clamp(sim, p);
    else { p.x = clamp(p.x, p.r, WPX - p.r); p.y = clamp(p.y, p.r, HPX - p.r); }
    p.tread += Math.hypot(p.x - ox, p.y - oy);
    if (dx || dy) p.hull = S.turnToward(p.hull, Math.atan2(dy, dx), 0.17);
  }

  // ---------- Wing Guard ----------
  function guard(sim, p, inp) {
    const want = inp.shiftHeld != null ? !!inp.shiftHeld : !!inp.shift;
    if (p.dgGd > 0) {
      if (!want || p.dgGd >= GD.max) { p.dgGd = 0; p.dgCdGuard = GD.cd; ev(sim, 'dragonGuard', { on: false, x: p.x, y: p.y }); return false; }
      p.dgGd++;
      let any = false;
      for (const s of sim.shells) {
        if (!s.alive || s.team === 'p' || Math.hypot(s.x - p.x, s.y - p.y) >= GD.r) continue;
        s.alive = false; any = true;
        ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'dragonDeflect', { x: s.x, y: s.y, ang: Math.atan2(s.y - p.y, s.x - p.x) });
      }
      if (any) sim.shells = sim.shells.filter((s) => s.alive);
      return true;
    }
    if (inp.shift && p.dgCdGuard <= 0 && p.dgFl === 0 && !p.dgBrOn) {
      p.dgGd = 1; ev(sim, 'dragonGuard', { on: true, x: p.x, y: p.y });
      return true;
    }
    return false;
  }

  // ---------- per-tick hooks ----------
  // pieces of the world that hurt even a flying Dragon: Lance Gate beams, the Pulper's beams, a mortar landing now
  function exposed(sim, p) {
    for (const m of sim.mortars) {
      if (m.alive && m.t + (sim.foldK || 1) >= m.dur && Math.hypot(m.tx - p.x, m.ty - p.y) < C.MORTAR_BLAST + p.r * 0.3 + 3) return true;
    }
    const ex = sim.exp, HZ = RY.Hazards;
    if (!ex || !HZ) return false;
    const rad = p.r + 3;
    for (const g of ex.gates.concat(ex.carry)) {
      if (HZ.gateState(g, ex.clock + 1).s !== 'fire') continue;
      for (const r of g.rects) if (HZ.circleRect(r, p.x, p.y, rad)) return true;
    }
    const b = ex.boss;
    if (b && b.shots) for (const sh of b.shots) for (const bm of HZ.shotBeams(sh)) if (bm.s === 'fire' && HZ.circleRect(bm.rect, p.x, p.y, rad)) return true;
    return false;
  }

  function tick(sim, p) {
    if (p.dgLock > 0) p.dgLock--;
    if (p.dgCdShot > 0) p.dgCdShot--;
    if (p.dgCdGuard > 0) p.dgCdGuard--;
    if (p.dgEmptyT > 0) p.dgEmptyT--;
    if (p.form === 'dragon' && p.dgT < DG.XF_DUR) {
      p.dgT++;
      if (p.dgT === DG.XF_FLAME) ev(sim, 'dragonFlame', { x: p.x, y: p.y });
      if (p.dgT === DG.XF_RING) {
        sim.ring = { x: p.x, y: p.y, t: 0 };
        ev(sim, 'dragonRing', { x: p.x, y: p.y, radius: DC.RING_R });
      }
    } else if (p.form === 'tank' && p.dgT > 0) {
      p.dgT = Math.max(0, p.dgT - DG.XF_BACK);
      if (p.dgT === 0) ev(sim, 'dragonFoldDone', { x: p.x, y: p.y });
    }
    p.dg = p.dgT / DG.XF_DUR;
    if (p.form === 'dragon' && p.dgT > 0 && p.dgT < DG.XF_SLOW) sim.slowOn = true;
    if (ready(p) && p.dgEm < DG.EMBERS) {
      if (++p.dgEmT >= DG.REGROW) { p.dgEm++; p.dgEmT = 0; ev(sim, 'dragonEmber', { kind: 'gain', x: p.x, y: p.y, em: p.dgEm }); }
    } else p.dgEmT = 0;
    if (!p.dgBrOn) p.dgBr = Math.min(BR.max, p.dgBr + BR.max / BR.refill);
    if (p.form === 'dragon' && p.dgFl > 0) { stepFlight(sim, p); p.dgExp = exposed(sim, p); }
    else { p.dgExp = false; p.dgStam = Math.min(FL.stam, p.dgStam + FL.stam / FL.refill); }
    if (sim.dgBalls.length) stepBalls(sim, p);
    if (sim.dgDrops.length) stepDrops(sim, p);
    stepFires(sim, p);
    stepBurns(sim, p);
  }

  // the Dragon's player update; replaces the tank/Colossus branch of updatePlayer
  function update(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my), aim = inp.ax != null;
    if (aim && !p.dgBrOn) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    const anim = p.dgT < DG.XF_DUR, form = p.form === 'dragon';
    let sc = form && !anim ? DG.SPEED : 0.5;
    if (form && !anim) {
      if (p.dgFl > 0) sc *= FL.fast;
      if (p.dgBrOn) sc *= BR.slow;
      if (p.dgGd > 0) sc = DG.SPEED * GD.slow;
    }
    const dx = l ? mx / l : 0, dy = l ? my / l : 0;
    if (form && p.dgFl > 0) fly(sim, p, dx, dy, sc); else X.drive(sim, p, dx, dy, sc);
    if (anim || !form) return;
    if (inp.formKey && RY.Forms.switchTo(sim, p, inp.formKey)) return;
    const aimAng = aim ? Math.atan2(inp.ay - p.y, inp.ax - p.x) : null;
    if (guard(sim, p, inp)) return;
    if (inp.space && (p.dgFl === 0 || p.dgFl === 2)) { if (p.dgFl === 0) takeoff(sim, p); else startLanding(sim, p, 'space'); }
    if (p.dgFl !== 3 || p.dgBrOn) breathe(sim, p, inp, aimAng);
    if (inp.primary && p.dgCdShot <= 0 && p.dgFl !== 3) {
      if (p.dgFl > 0) { if (aim) launchDrop(sim, p, inp); } else launchBall(sim, p, aimAng != null ? aimAng : p.turret);
    }
  }

  const owns = (p) => p.form === 'dragon' || p.dgT > 0;

  function room(sim) { sim.dgFires = []; sim.dgBalls = []; sim.dgDrops = []; sim.dgGroups = []; sim.dgCut = new Set(); }

  // the breath reaches the Pulper's open vents
  function expPost(sim, p) {
    const ex = sim.exp, b = ex.boss;
    if (!(b && b.state === 'fight' && p.alive && p.dgBrOn && p.dgCone && ex.clock % 20 === 0)) return;
    const HZ = RY.Hazards, B = RY.EX.BOSS;
    for (const v of b.vents) {
      const m = HZ.ventMid(v);
      if (v.state === 'open' && inCone(p.dgCone, B.face, m, 14)) HZ.hitVent(sim, v, B.mine);
    }
  }

  RY.Dragon = {
    init, tick, update, enter, exit, hit, collapse, ready, flying, owns, room, expPost, castCone, inCone, mouth, segDist,
    busy: (p) => p.dgT > 0 && p.dgT < DG.XF_DUR,
    untouchable: (p) => p.form === 'dragon' && p.dgFl > 0 && !p.dgExp,
    canLeave: (sim, p) => p.dgFl !== 1 && p.dgFl !== 3,
    lock: (p) => p.dgLock
  };
})();
