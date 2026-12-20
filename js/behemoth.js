(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS;
  const LU = RY.LU, LC = LU.LANCE, DC = RY.DC, S = RY.Sim, X = S.x;
  const WPX = COLS * CELL, HPX = ROWS * CELL;

  // the Behemoth (key B): ticks at 60/s, distances in px, speeds as multiples of the tank's
  const BH = RY.BH = {
    XF_DUR: 96, XF_SLOW: 36, XF_RING: 62, XF_BACK: 3, XF_FROM: 52, LOCK: 360, IFRAMES: 90,
    PLATES: 5, HIT_IFRAMES: 42, REGROW: 360,
    SPEED: 0.46, ACCEL: 0.075, TURN: 0.045, FIRE_SPEED: 0.25, FIRE_TURN: 0.02, STRIDE: 34, RECOIL: 1.4, NOSE: 138,
    SWIM: { speed: 1.7, accel: 0.12, turn: 0.1, dive: 24, rise: 18, breath: 300, refill: 240, min: 40, redive: 30 },
    BREACH: { r: 68, shells: 100, dmg: 2, foot: 44, barrelGuard: 40 },
    BELLOW: { r: 200, dur: 30, stun: 150, boss: 60, cd: 420, wall: 60 }
  };
  const SW = BH.SWIM, BR = BH.BREACH, BL = BH.BELLOW;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function segDist(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const k = l2 > 1e-9 ? clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - (x0 + dx * k), py - (y0 + dy * k));
  }
  const ready = (p) => p.form === 'behemoth' && p.bhT >= BH.XF_DUR;
  const owns = (p) => !!p && (p.form === 'behemoth' || p.bhT > 0);
  const foes = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'e');
  const killsTotal = (sim) => { let n = 0; for (const k in sim.kills) n += sim.kills[k]; return n; };
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const hurt = (sim, t, dmg) => { t.iframes = 0; S.damageTank(sim, t, dmg); };

  function settleIfNeeded(sim, p) {
    if (S.tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) X.settle(sim, p);
  }

  function init(sim, p) {
    Object.assign(sim, { bhGlow: [], bhWall: {} });
    Object.assign(p, {
      bhT: 0, bhX: 0, bhPl: BH.PLATES, bhRegT: 0, bhLock: 0, bhEn: LU.EN_MAX, bhChg: 0, bhBeam: null, bhLatch: false, bhCdBeam: 0, bhCdBel: 0, bhCdDive: 0, bhEmptyT: 0,
      bhSub: 0, bhSubT: 0, bhBreath: SW.breath, bhBel: null, bhKill: 0, bhStride: 0, bhSide: 0
    });
  }

  function empty(sim, p, what) {
    if (p.bhEmptyT > 0) return;
    p.bhEmptyT = 24;
    ev(sim, 'behemothEmpty', { x: p.x, y: p.y, what });
  }

  // ---------- transformations ----------
  function reset(p) {
    p.bhChg = 0; p.bhBeam = null; p.bhSub = 0; p.bhSubT = 0; p.bhBel = null; p.hover = false;
  }

  function enter(sim, p, from) {
    settleIfNeeded(sim, p);
    reset(p);
    Object.assign(p, { bhPl: BH.PLATES, bhRegT: 0, bhEn: LU.EN_MAX, bhBreath: SW.breath, bhLatch: true, bhKill: killsTotal(sim), bhStride: 0 });
    p.vx = p.vy = 0;
    if (from === 'tank') { p.bhT = 1; ev(sim, 'behemothXf', { dir: 1, x: p.x, y: p.y }); }
    else { p.bhT = BH.XF_FROM; ev(sim, 'behemothMorph', { to: 'behemoth', from, x: p.x, y: p.y }); }
    p.bhX = p.bhT / BH.XF_DUR;
  }

  function exit(sim, p, to) {
    cancelBeam(sim, p);
    reset(p);
    if (to === 'tank') { p.bhT = BH.XF_DUR - 1; p.bhX = p.bhT / BH.XF_DUR; ev(sim, 'behemothXf', { dir: -1, x: p.x, y: p.y }); return; }
    p.bhT = 0; p.bhX = 0;
  }

  function collapse(sim, p) {
    cancelBeam(sim, p);
    const was = p.bhSub;
    reset(p);
    p.form = 'tank'; p.bhT = 0; p.bhX = 0; p.morph = null; p.bhEn = 0;
    p.bhLock = BH.LOCK; p.iframes = BH.IFRAMES; p.vx = p.vy = 0;
    settleIfNeeded(sim, p);
    ev(sim, 'behemothCollapse', { x: p.x, y: p.y, hull: p.hull, sub: was });
  }

  function loseHit(sim, p, src) {
    p.bhPl--; p.iframes = BH.HIT_IFRAMES;
    ev(sim, 'behemothPlate', { kind: 'lost', x: p.x, y: p.y, hull: p.hull, plates: p.bhPl, src: src || 'shell' });
    if (p.bhPl <= 0) collapse(sim, p);
  }

  // an incoming hit on the formed Behemoth: one plate, or the form collapses at none. True = the hit is consumed.
  function hit(sim, p, src) {
    if (!ready(p)) return false;
    loseHit(sim, p, src);
    return true;
  }

  // ---------- Tide Beam (the Lumen's rules, the Behemoth's own code), leaving the mouth ----------
  function endBeam(sim, p, why) {
    if (!p.bhBeam) return;
    const b = p.bhBeam;
    ev(sim, 'behemothBeamEnd', { x: p.x, y: p.y, why, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 });
    p.bhBeam = null; p.bhCdBeam = LC.cd; p.bhLatch = true;
    sim.bhGlow = []; sim.bhWall = {};
  }
  function cancelBeam(sim, p) {
    if (p.bhChg > 0) { p.bhChg = 0; ev(sim, 'behemothChargeCancel', { x: p.x, y: p.y }); }
    endBeam(sim, p, 'form');
  }

  function beamGeom(p, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const x0 = clamp(p.x + c * BH.NOSE, CELL + 1, WPX - CELL - 1), y0 = clamp(p.y + s * BH.NOSE, CELL + 1, HPX - CELL - 1);
    const tx = c > 1e-9 ? (WPX - CELL - x0) / c : c < -1e-9 ? (CELL - x0) / c : Infinity;
    const ty = s > 1e-9 ? (HPX - CELL - y0) / s : s < -1e-9 ? (CELL - y0) / s : Infinity;
    const len = Math.min(tx, ty) + 5;
    return { x0, y0, x1: x0 + c * len, y1: y0 + s * len, len };
  }

  function destroyTank(sim, t, boss) {
    if (!t.alive) return;
    const x = t.x, y = t.y;
    t.iframes = 0;
    S.damageTank(sim, t, boss ? 1 : 99);
    ev(sim, 'behemothBoom', { x, y, size: boss ? 34 : 26 });
  }

  function applyBeam(sim, p) {
    const b = p.bhBeam, G = beamGeom(p, b.ang), HW = LC.half;
    Object.assign(b, G);
    const n = Math.max(1, Math.ceil(G.len / 8));
    const bx = p.x, by = p.y;  // tanks, shells and mines between the body and the mouth are caught too
    for (const t of sim.tanks) {
      if (!t.alive || t.team !== 'e') continue;
      if (segDist(t.x, t.y, bx, by, G.x1, G.y1) >= HW + t.r) { t.bhBeamAcc = 0; continue; }
      if (t.def.boss) {
        t.bhBeamAcc = (t.bhBeamAcc || 0) + 1;
        if (t.bhBeamAcc >= LC.boss) { t.bhBeamAcc = 0; destroyTank(sim, t, true); }
      } else destroyTank(sim, t, false);
    }
    let hitAny = false;
    for (const s of sim.shells) {
      if (s.alive && segDist(s.x, s.y, bx, by, G.x1, G.y1) < HW + 3) {
        s.alive = false; hitAny = true;
        ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'behemothBoom', { x: s.x, y: s.y, size: 12 });
      }
    }
    if (hitAny) sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines.slice()) {
      if (m.alive && segDist(m.x, m.y, bx, by, G.x1, G.y1) < HW + C.MINE.r + 2) X.detonateMine(sim, m, p);
    }
    sim.mines = sim.mines.filter((m) => m.alive);
    const seen = new Set();
    for (let i = 0; i <= n; i++) {
      const sx = G.x0 + (G.x1 - G.x0) * i / n, sy = G.y0 + (G.y1 - G.y0) * i / n;
      for (let cy = Math.max(0, Math.floor((sy - HW) / CELL)); cy <= Math.min(ROWS - 1, Math.floor((sy + HW) / CELL)); cy++) {
        for (let cx = Math.max(0, Math.floor((sx - HW) / CELL)); cx <= Math.min(COLS - 1, Math.floor((sx + HW) / CELL)); cx++) {
          if (!X.solidCell(sim, cx, cy)) continue;
          if (Math.hypot(clamp(sx, cx * CELL, cx * CELL + CELL) - sx, clamp(sy, cy * CELL, cy * CELL + CELL) - sy) <= HW) seen.add(cy * COLS + cx);
        }
      }
    }
    const wall = sim.bhWall, glow = [];
    for (const key of Object.keys(wall)) if (!seen.has(+key)) delete wall[key];
    for (const key of seen) {
      const cx = key % COLS, cy = (key / COLS) | 0, border = cx === 0 || cy === 0 || cx === COLS - 1 || cy === ROWS - 1;
      if (border) { glow.push({ cx, cy, k: 1, border: true }); continue; }
      if (sim.grid[cy][cx] === TT.BREAK) {
        sim.grid[cy][cx] = TT.FLOOR;
        ev(sim, 'wallBreak', { cx, cy }); ev(sim, 'behemothBoom', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, size: 30, cx, cy });
        continue;
      }
      const w = (wall[key] || 0) + 1;
      if (w >= LC.wall) {
        delete wall[key]; sim.grid[cy][cx] = TT.FLOOR;
        ev(sim, 'wallBreak', { cx, cy }); ev(sim, 'behemothBoom', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, size: 34, cx, cy }); ev(sim, 'behemothMelt', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, cx, cy });
      } else { wall[key] = w; glow.push({ cx, cy, k: w / LC.wall, border: false }); }
    }
    sim.bhGlow = glow;
  }

  function beamStep(sim, p, inp, aimAng) {
    if (!inp.fire) p.bhLatch = false;
    if (p.bhBeam) {
      if (!inp.fire) { endBeam(sim, p, 'release'); return; }
      if (aimAng != null) p.bhBeam.ang = S.turnToward(p.bhBeam.ang, aimAng, LC.turn);
      p.turret = p.bhBeam.ang; p.bhBeam.t++;
      applyBeam(sim, p);
      p.bhEn -= LC.drain;
      if (p.bhEn <= 0) { p.bhEn = 0; ev(sim, 'behemothEmpty', { x: p.x, y: p.y, what: 'beam' }); endBeam(sim, p, 'empty'); }
      return;
    }
    if (p.bhChg > 0) {
      if (!inp.fire) { p.bhChg = 0; ev(sim, 'behemothChargeCancel', { x: p.x, y: p.y }); return; }
      if (++p.bhChg >= LC.charge) {
        p.bhChg = 0;
        p.bhBeam = { ang: aimAng != null ? aimAng : p.turret, t: 0, x0: p.x, y0: p.y, x1: p.x, y1: p.y, len: 0 };
        p.vx -= Math.cos(p.bhBeam.ang) * BH.RECOIL; p.vy -= Math.sin(p.bhBeam.ang) * BH.RECOIL;
        ev(sim, 'behemothBeamStart', { x: p.x, y: p.y, ang: p.bhBeam.ang });
        applyBeam(sim, p);
      }
      return;
    }
    if (inp.fire && !p.bhLatch && p.bhCdBeam <= 0) {
      if (p.bhEn >= LC.min) { p.bhChg = 1; ev(sim, 'behemothCharge', { x: p.x, y: p.y }); }
      else { p.bhLatch = true; empty(sim, p, 'beam'); }
    }
  }

  // ---------- movement ----------
  function walk(sim, p, dx, dy, scale, accel, turn, face) {
    const sp = p.def.speed * scale * (p.pu ? RY.Expedition.speedK(p) : 1);
    const a = accel * (sim.exp && !p.hover ? RY.Expedition.traction(sim, p) / 0.3 : 1);
    p.vx += (dx * sp - p.vx) * a; p.vy += (dy * sp - p.vy) * a;
    if (!dx && !dy && Math.abs(p.vx) + Math.abs(p.vy) < 0.03) p.vx = p.vy = 0;
    const ox = p.x, oy = p.y;
    p.x += p.vx; p.y += p.vy;
    if (p.bhSub) resolveSub(sim, p); else X.resolveWalls(sim, p);
    const moved = Math.hypot(p.x - ox, p.y - oy);
    p.tread += moved;
    if (face != null) p.hull = S.turnToward(p.hull, face, turn);
    else if (dx || dy) p.hull = S.turnToward(p.hull, Math.atan2(dy, dx), turn);
    return moved;
  }

  // submerged, only the outer ring and (in an Expedition's boss room) the boss face still block: every other wall,
  // sliding wall, barrel, belt and ice is passed under. The ring holds the exits, shutters and the door that shuts behind you.
  function subBlocked(sim, cx, cy) {
    if (!X.solidCell(sim, cx, cy)) return false;
    if (cx <= 0 || cy <= 0 || cx >= COLS - 1 || cy >= ROWS - 1) return true;
    return !!(sim.exp && sim.exp.boss && cx * CELL >= RY.EX.BOSS.face);
  }

  function resolveSub(sim, p) {
    for (let pass = 0; pass < 2; pass++) {
      const cx0 = Math.floor((p.x - p.r) / CELL), cx1 = Math.floor((p.x + p.r) / CELL);
      const cy0 = Math.floor((p.y - p.r) / CELL), cy1 = Math.floor((p.y + p.r) / CELL);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        if (!subBlocked(sim, cx, cy)) continue;
        const qx = clamp(p.x, cx * CELL, cx * CELL + CELL), qy = clamp(p.y, cy * CELL, cy * CELL + CELL);
        const dx = p.x - qx, dy = p.y - qy, d = Math.hypot(dx, dy);
        if (d >= p.r) continue;
        if (d > 1e-6) { const k = (p.r - d) / d; p.x += dx * k; p.y += dy * k; }
        else {
          const l = p.x - cx * CELL, r = cx * CELL + CELL - p.x, u = p.y - cy * CELL, b = cy * CELL + CELL - p.y, m = Math.min(l, r, u, b);
          if (m === l) p.x = cx * CELL - p.r; else if (m === r) p.x = cx * CELL + CELL + p.r;
          else if (m === u) p.y = cy * CELL - p.r; else p.y = cy * CELL + CELL + p.r;
        }
      }
    }
    if (sim.exp) RY.Expedition.clamp(sim, p);
    else { p.x = clamp(p.x, p.r, WPX - p.r); p.y = clamp(p.y, p.r, HPX - p.r); }
  }

  // sliding walls cannot be broken: surfacing inside one pushes out the short way
  function pushOutSliders(sim, p) {
    if (!sim.exp || !sim.exp.sl.length) return;
    const HZ = RY.Hazards;
    for (const sl of sim.exp.sl) {
      const r = HZ.slideRect(sl);
      if (!HZ.circleRect(r, p.x, p.y, p.r)) continue;
      const px = clamp(p.x, r.x0, r.x1), py = clamp(p.y, r.y0, r.y1), dx = p.x - px, dy = p.y - py, d = Math.hypot(dx, dy);
      if (d > 1e-6) { p.x += dx / d * (p.r - d); p.y += dy / d * (p.r - d); }
      else {
        const l = p.x - r.x0, rr = r.x1 - p.x, u = p.y - r.y0, b = r.y1 - p.y, m = Math.min(l, rr, u, b);
        if (m === l) p.x = r.x0 - p.r; else if (m === rr) p.x = r.x1 + p.r; else if (m === u) p.y = r.y0 - p.r; else p.y = r.y1 + p.r;
      }
      X.resolveWalls(sim, p);
    }
  }

  // ---------- Submerge and Breach ----------
  function dive(sim, p) {
    cancelBeam(sim, p);
    p.bhSub = 1; p.bhSubT = 0; p.hover = true;
    ev(sim, 'behemothDive', { x: p.x, y: p.y, hull: p.hull });
  }

  function rise(sim, p, why) {
    p.bhSub = 3; p.bhSubT = 0;
    ev(sim, 'behemothRise', { x: p.x, y: p.y, why });
  }

  function landingSpot(sim, p) {
    p.hover = false;
    settleIfNeeded(sim, p);
    for (const t of foes(sim)) {
      const min = p.r + t.r, dx = p.x - t.x, dy = p.y - t.y, d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d > 1e-6) { p.x = t.x + dx / d * (min + 1); p.y = t.y + dy / d * (min + 1); } else p.x = t.x + min + 1;
    }
    X.resolveWalls(sim, p);
    pushOutSliders(sim, p);
    settleIfNeeded(sim, p);
  }

  // every interior wall cell under the rising Behemoth goes; the border, steel, the boss face, pits and sliders stay
  function crushFootprint(sim, p) {
    const R = BR.foot, x = p.x, y = p.y;
    for (let cy = Math.max(1, Math.floor((y - R) / CELL)); cy <= Math.min(ROWS - 2, Math.floor((y + R) / CELL)); cy++) {
      for (let cx = Math.max(1, Math.floor((x - R) / CELL)); cx <= Math.min(COLS - 2, Math.floor((x + R) / CELL)); cx++) {
        const v = sim.grid[cy][cx];
        if (v !== TT.WALL && v !== TT.BREAK) continue;
        if (Math.hypot(clamp(x, cx * CELL, cx * CELL + CELL) - x, clamp(y, cy * CELL, cy * CELL + CELL) - y) >= R) continue;
        if (sim.exp && ((sim.exp.boss && cx * CELL >= RY.EX.BOSS.face) || sim.exp.proof[cy * COLS + cx])) continue;
        sim.grid[cy][cx] = TT.FLOOR;
        ev(sim, 'wallBreak', { cx, cy });
        ev(sim, 'bhWallBreak', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, cx, cy, breakable: v === TT.BREAK });
      }
    }
  }

  function breach(sim, p, why) {
    const x = p.x, y = p.y;
    let kills = 0, mines = 0, walls = 0, shells = 0, boss = 0;
    for (const t of foes(sim)) {
      if (Math.hypot(t.x - x, t.y - y) >= BR.r) continue;
      if (t.def.boss) { hurt(sim, t, BR.dmg); boss++; } else { hurt(sim, t, 99); if (!t.alive) kills++; }
    }
    for (const m of sim.mines.slice()) if (m.alive && Math.hypot(m.x - x, m.y - y) < BR.r) { X.detonateMine(sim, m, p); mines++; }
    sim.mines = sim.mines.filter((m) => m.alive);
    for (const s of sim.shells) {
      if (s.alive && s.team !== 'p' && Math.hypot(s.x - x, s.y - y) < BR.shells) { s.alive = false; shells++; ev(sim, 'shellDie', { x: s.x, y: s.y }); }
    }
    sim.shells = sim.shells.filter((s) => s.alive);
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.BREAK) continue;
      if (Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) < BR.r) { sim.grid[cy][cx] = TT.FLOOR; walls++; ev(sim, 'wallBreak', { cx, cy }); }
    }
    if (sim.exp) RY.Expedition.onBlast(sim, x, y, BR.r, {});
    ev(sim, 'behemothBreach', { x, y, radius: BR.r, kills, mines, walls, shells, boss, why });
  }

  function surface(sim, p, why) {
    p.bhSub = 0; p.bhSubT = 0; p.bhCdDive = SW.redive; p.vx *= 0.3; p.vy *= 0.3;
    crushFootprint(sim, p);
    landingSpot(sim, p);
    // barrels the breach sets off must not cost a plate
    if (sim.exp && sim.exp.barrels.some((b) => b.alive && Math.hypot(b.x - p.x, b.y - p.y) < BR.r + RY.EX.BARREL.r)) p.iframes = Math.max(p.iframes, BR.barrelGuard);
    breach(sim, p, why);
  }

  function stepSub(sim, p, dx, dy, inp) {
    p.bhSubT++;
    const k = p.bhSub === 1 ? p.bhSubT / SW.dive : p.bhSub === 3 ? 1 - p.bhSubT / SW.rise : 1;
    const scale = BH.SPEED + (SW.speed - BH.SPEED) * clamp(k, 0, 1);
    walk(sim, p, dx, dy, scale, SW.accel, SW.turn);
    if (p.bhSub === 1 && p.bhSubT >= SW.dive) { p.bhSub = 2; p.bhSubT = 0; }
    else if (p.bhSub === 2) {
      if (inp.space) rise(sim, p, 'space');
      else if (p.bhBreath <= 0) { empty(sim, p, 'breath'); rise(sim, p, 'breath'); }
    } else if (p.bhSub === 3 && p.bhSubT >= SW.rise) surface(sim, p, p.bhBreath <= 0 ? 'breath' : 'space');
  }

  // ---------- Bellow ----------
  function stun(sim, t, dur) {
    if (!t.bhFz) { t.bhFz = true; t.bhWasFrozen = t.frozen; }
    t.frozen = true; t.vx = t.vy = 0; t.bhStun = Math.max(t.bhStun || 0, dur);
    ev(sim, 'behemothStun', { x: t.x, y: t.y, id: t.id, dur: t.bhStun, boss: !!t.def.boss });
  }

  function tryBellow(sim, p) {
    if (p.bhCdBel > 0) return;
    cancelBeam(sim, p);
    p.bhCdBel = BL.cd;
    p.bhBel = { t: 0, x: p.x, y: p.y, seen: new Set(), cracked: new Set() };
    ev(sim, 'behemothBellow', { x: p.x, y: p.y, radius: BL.r, hull: p.hull });
  }

  function stepBellow(sim, p) {
    const w = p.bhBel;
    if (!w) return;
    const r = BL.r * Math.min(1, ++w.t / BL.dur);
    for (const t of foes(sim)) {
      if (w.seen.has(t.id) || Math.hypot(t.x - w.x, t.y - w.y) > r) continue;
      w.seen.add(t.id);
      stun(sim, t, t.def.boss ? BL.boss : BL.stun);
    }
    let gone = false;
    for (const s of sim.shells) {
      if (s.alive && s.team !== 'p' && Math.hypot(s.x - w.x, s.y - w.y) <= r) { s.alive = false; gone = true; ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'behemothShatter', { x: s.x, y: s.y }); }
    }
    if (gone) sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines.slice()) if (m.alive && Math.hypot(m.x - w.x, m.y - w.y) <= r) X.detonateMine(sim, m, p);
    sim.mines = sim.mines.filter((m) => m.alive);
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.BREAK) continue;
      const d = Math.hypot((cx + 0.5) * CELL - w.x, (cy + 0.5) * CELL - w.y);
      if (d > r) continue;
      if (d < BL.wall) { sim.grid[cy][cx] = TT.FLOOR; ev(sim, 'wallBreak', { cx, cy }); }
      else if (!w.cracked.has(cy * COLS + cx)) { w.cracked.add(cy * COLS + cx); ev(sim, 'behemothCrack', { cx, cy }); }
    }
    if (w.t >= BL.dur) p.bhBel = null;
  }

  function stepStuns(sim) {
    for (const t of sim.tanks) {
      if (!(t.bhStun > 0)) continue;
      if (--t.bhStun > 0) continue;
      if (t.bhFz) { t.frozen = !!t.bhWasFrozen; t.bhFz = false; }
    }
  }

  // ---------- per-tick hooks ----------
  // runs every real tick (also on ticks the world skips), before the player update
  function tick(sim, p) {
    if (p.bhLock > 0) p.bhLock--;
    if (p.bhCdBeam > 0) p.bhCdBeam--;
    if (p.bhCdBel > 0) p.bhCdBel--;
    if (p.bhCdDive > 0) p.bhCdDive--;
    if (p.bhEmptyT > 0) p.bhEmptyT--;
    if (p.form === 'behemoth' && p.bhT < BH.XF_DUR) {
      p.bhT++;
      if (p.bhT === BH.XF_RING) {
        sim.ring = { x: p.x, y: p.y, t: 0 };
        ev(sim, 'behemothRing', { x: p.x, y: p.y, radius: DC.RING_R, hull: p.hull });
      }
    } else if (p.form === 'tank' && p.bhT > 0) {
      p.bhT = Math.max(0, p.bhT - BH.XF_BACK);
      if (p.bhT === 0) ev(sim, 'behemothFoldDone', { x: p.x, y: p.y });
    }
    p.bhX = p.bhT / BH.XF_DUR;
    if (p.form === 'behemoth' && p.bhT > 0 && p.bhT < BH.XF_SLOW) sim.slowOn = true;
    if (ready(p) && p.alive) {
      if (!p.bhBeam) p.bhEn = Math.min(LU.EN_MAX, p.bhEn + LU.EN_REGEN);
      const k = killsTotal(sim);
      if (k > p.bhKill) p.bhEn = Math.min(LU.EN_MAX, p.bhEn + (k - p.bhKill) * LU.EN_KILL);
      p.bhKill = k;
      p.bhBreath = p.bhSub ? Math.max(0, p.bhBreath - 1) : Math.min(SW.breath, p.bhBreath + SW.breath / SW.refill);
      if (p.bhPl < BH.PLATES) {
        if (++p.bhRegT >= BH.REGROW) { p.bhRegT = 0; p.bhPl++; ev(sim, 'behemothPlate', { kind: 'grow', x: p.x, y: p.y, hull: p.hull, plates: p.bhPl }); }
      } else p.bhRegT = 0;
    } else if (!p.bhSub) p.bhBreath = SW.breath;
    stepStuns(sim);
    stepBellow(sim, p);
  }

  // the Behemoth's player update; replaces the tank/Colossus branch of updatePlayer
  function update(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my), aim = inp.ax != null;
    const dx = l ? mx / l : 0, dy = l ? my / l : 0;
    if (aim) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    if (p.form !== 'behemoth' || p.bhT < BH.XF_DUR) { walk(sim, p, 0, 0, 0, 0.2, 0); return; }
    if (!p.bhSub && inp.formKey && RY.Forms.switchTo(sim, p, inp.formKey)) return;
    if (p.bhSub) { stepSub(sim, p, dx, dy, inp); return; }
    const firing = !!(p.bhBeam || p.bhChg > 0);
    const moved = walk(sim, p, dx, dy, firing ? Math.min(BH.SPEED, BH.FIRE_SPEED) : BH.SPEED, BH.ACCEL, firing ? BH.FIRE_TURN : BH.TURN, firing ? p.turret : null);
    if (moved > 0.12 && (p.bhStride += moved) >= BH.STRIDE) {
      p.bhStride -= BH.STRIDE; p.bhSide = (p.bhSide + 1) % 4;
      ev(sim, 'behemothStep', { x: p.x, y: p.y, side: p.bhSide, hull: p.hull });
    }
    beamStep(sim, p, inp, aim ? p.turret : null);
    if (inp.secondary) tryBellow(sim, p);
    if (inp.space) {
      if (p.bhCdDive > 0) return;
      if (p.bhBreath < SW.min) { empty(sim, p, 'breath'); return; }
      dive(sim, p);
    }
  }

  // a clean world for a new Expedition room
  function room(sim) { sim.bhGlow = []; sim.bhWall = {}; }

  // the beam reaches the Pulper's open vents; Lance Gates hit the Behemoth even under the surface
  function expPost(sim, p) {
    const ex = sim.exp, b = ex.boss, HZ = RY.Hazards;
    if (b && b.state === 'fight' && p.alive && p.bhBeam && ready(p) && ex.clock % 20 === 0) {
      const B = RY.EX.BOSS;
      for (const v of b.vents) {
        if (v.state === 'open' && segDist(B.face, HZ.ventMid(v), p.bhBeam.x0, p.bhBeam.y0, p.bhBeam.x1, p.bhBeam.y1) < 24) HZ.hitVent(sim, v, B.mine);
      }
    }
    if (!(p.alive && ready(p) && p.bhSub && p.iframes <= 0 && !sim.invulnerable)) return;
    for (const g of ex.gates.concat(ex.carry)) {
      if (HZ.gateState(g, ex.clock).s !== 'fire') continue;
      const shot = HZ.gateShot(g, ex.clock);
      if (p.exShot === shot || !g.rects.some((r) => HZ.circleRect(r, p.x, p.y, p.r))) continue;
      p.exShot = shot;
      ev(sim, 'expBeamHit', { x: p.x, y: p.y });
      hit(sim, p, 'blast');
      return;
    }
  }

  RY.Behemoth = {
    init, tick, update, enter, exit, hit, ready, owns, beamGeom, segDist, room, expPost, collapse,
    busy: (p) => p.bhT > 0 && p.bhT < BH.XF_DUR, untouchable: (p) => p.bhSub > 0, canLeave: (sim, p) => !p.bhSub, lock: (p) => p.bhLock
  };
})();
