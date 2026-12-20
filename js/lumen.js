(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS;
  const LU = RY.LU, DC = RY.DC, LC = LU.LANCE, S = RY.Sim, X = S.x;
  const WPX = COLS * CELL, HPX = ROWS * CELL;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function segDist(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy;
    const k = l2 > 1e-9 ? clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1) : 0;
    return Math.hypot(px - (x0 + dx * k), py - (y0 + dy * k));
  }
  const ready = (p) => p.form === 'lumen' && p.lxT >= LU.XF_DUR;
  const foes = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'e');
  // a continuous attack on a boss lands once per boss.rate ticks; the beam reaches a weak point within BOSS_W of its centre (plus its r)
  const HOLD = { hold: true }, BOSS_W = 18;
  const killsTotal = (sim) => { let n = 0; for (const k in sim.kills) n += sim.kills[k]; return n; };
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));

  function hitsSolid(sim, x, y, r) {
    for (let cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) {
      for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
        if (!X.solidCell(sim, cx, cy)) continue;
        if (Math.hypot(clamp(x, cx * CELL, cx * CELL + CELL) - x, clamp(y, cy * CELL, cy * CELL + CELL) - y) < r) return true;
      }
    }
    return false;
  }

  function settleIfNeeded(sim, p) {
    if (S.tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) X.settle(sim, p);
  }

  function init(sim, p) {
    Object.assign(sim, { darts: [], fold: 0, foldN: 0, foldK: 1, foldTick: true, lumenWall: {}, lumenGlow: [] });
    Object.assign(p, { lxT: 0, lx: 0, en: LU.EN_MAX, lock: 0, chg: 0, beam: null, latch: false, cdBeam: 0, cdDash: 0, cdFold: 0, cdStar: 0, emptyT: 0, dash: null, trail: [], hover: false, killSeen: 0 });
  }

  function empty(sim, p) {
    if (p.emptyT > 0) return;
    p.emptyT = 24;
    ev(sim, 'lumenEmpty', { x: p.x, y: p.y });
  }

  function endBeam(sim, p, why) {
    if (!p.beam) return;
    ev(sim, 'lumenBeamEnd', { x: p.x, y: p.y, why, x0: p.beam.x0, y0: p.beam.y0, x1: p.beam.x1, y1: p.beam.y1 });
    p.beam = null; p.cdBeam = LC.cd; p.latch = true;
    sim.lumenGlow = []; sim.lumenWall = {};
  }
  function cancelLance(sim, p) {
    if (p.chg > 0) { p.chg = 0; ev(sim, 'lumenChargeCancel', { x: p.x, y: p.y }); }
    endBeam(sim, p, 'form');
  }

  function enter(sim, p, from) {
    p.en = LU.EN_MAX; p.hover = true; p.chg = 0; p.beam = null; p.latch = true; p.killSeen = killsTotal(sim);
    if (from === 'tank') { p.lxT = 1; ev(sim, 'lumenXf', { dir: 1, x: p.x, y: p.y }); }
    else { p.lxT = LU.XF_FROM_COL; ev(sim, 'lumenMorph', { to: 'lumen', from, x: p.x, y: p.y }); }
    p.lx = p.lxT / LU.XF_DUR;
  }

  function exit(sim, p, to) {
    cancelLance(sim, p);
    if (to === 'tank') {
      p.lxT = LU.XF_DUR - 1; p.lx = p.lxT / LU.XF_DUR;
      ev(sim, 'lumenXf', { dir: -1, x: p.x, y: p.y });
      return;
    }
    p.lxT = 0; p.lx = 0; p.hover = false; p.dash = null;
    settleIfNeeded(sim, p);
  }

  function collapse(sim, p) {
    cancelLance(sim, p);
    p.form = 'tank'; p.lxT = 0; p.lx = 0; p.hover = false; p.dash = null; p.morph = null; p.en = 0;
    p.lock = LU.LOCK; p.iframes = LU.IFRAMES;
    settleIfNeeded(sim, p);
    ev(sim, 'lumenCollapse', { x: p.x, y: p.y });
  }

  // an incoming hit on the formed Lumen: pay from energy, or collapse. True = the hit is consumed.
  function absorb(sim, p, src) {
    if (!ready(p)) return false;
    const cost = src === 'blast' ? LU.BLAST : LU.DEFLECT;
    if (p.en >= cost) {
      p.en -= cost; p.iframes = Math.max(p.iframes, 12);
      ev(sim, 'lumenAbsorb', { x: p.x, y: p.y, cost, src: src || 'shell' });
      return true;
    }
    collapse(sim, p);
    return true;
  }

  function auraDeflect(sim, p) {
    for (const s of sim.shells) {
      if (!s.alive || s.team !== 'e' || s.noSelf) continue;
      if (Math.hypot(s.x - p.x, s.y - p.y) >= LU.AURA_R) continue;
      if (p.en < LU.DEFLECT) break;
      p.en -= LU.DEFLECT;
      s.vx = -s.vx; s.vy = -s.vy; s.team = 'p'; s.owner = -1; s.noSelf = true; s.age = 0; s.bounces = 0; s.deflected = 0; s.ric = Math.max(1, s.ric);
      ev(sim, 'lumenDeflect', { x: s.x, y: s.y });
    }
  }

  // ---------- Lumen Lance ----------
  function beamGeom(p, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const x0 = clamp(p.x + c * LC.nose, CELL + 1, WPX - CELL - 1), y0 = clamp(p.y + s * LC.nose, CELL + 1, HPX - CELL - 1);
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
    ev(sim, 'lumenBoom', { x, y, size: boss ? 34 : 26 });
  }

  function applyBeam(sim, p) {
    const b = p.beam, G = beamGeom(p, b.ang), HW = LC.half;
    if (sim.exp) RY.Expedition.clipBeam(sim, G);
    Object.assign(b, G);
    const n = Math.max(1, Math.ceil(G.len / 8));
    for (const t of sim.tanks) {
      if (!t.alive || t.team !== 'e') continue;
      if (segDist(t.x, t.y, G.x0, G.y0, G.x1, G.y1) >= HW + t.r) { t.beamAcc = 0; continue; }
      if (t.def.boss) {
        t.beamAcc = (t.beamAcc || 0) + 1;
        if (t.beamAcc >= LC.boss) { t.beamAcc = 0; destroyTank(sim, t, true); }
      } else destroyTank(sim, t, false);
    }
    let hit = false;
    for (const s of sim.shells) {
      if (s.alive && segDist(s.x, s.y, G.x0, G.y0, G.x1, G.y1) < HW + 3) {
        s.alive = false; hit = true;
        ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'lumenBoom', { x: s.x, y: s.y, size: 12 });
      }
    }
    if (hit) sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines.slice()) {
      if (m.alive && segDist(m.x, m.y, G.x0, G.y0, G.x1, G.y1) < HW + C.MINE.r + 2) X.detonateMine(sim, m, p);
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
    const wall = sim.lumenWall, glow = [];
    for (const key of Object.keys(wall)) if (!seen.has(+key)) delete wall[key];
    for (const key of seen) {
      const cx = key % COLS, cy = (key / COLS) | 0, border = cx === 0 || cy === 0 || cx === COLS - 1 || cy === ROWS - 1;
      if (border) { glow.push({ cx, cy, k: 1, border: true }); continue; }
      if (sim.grid[cy][cx] === TT.BREAK) {
        sim.grid[cy][cx] = TT.FLOOR;
        ev(sim, 'wallBreak', { cx, cy }); ev(sim, 'lumenBoom', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, size: 30 });
        continue;
      }
      const w = (wall[key] || 0) + 1;
      if (w >= LC.wall) {
        delete wall[key]; sim.grid[cy][cx] = TT.FLOOR;
        ev(sim, 'wallBreak', { cx, cy }); ev(sim, 'lumenBoom', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, size: 34 }); ev(sim, 'lumenMelt', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });
      } else { wall[key] = w; glow.push({ cx, cy, k: w / LC.wall, border: false }); }
    }
    sim.lumenGlow = glow;
  }

  function lance(sim, p, inp, aimAng) {
    if (!inp.fire) p.latch = false;
    if (p.beam) {
      if (!inp.fire) { endBeam(sim, p, 'release'); return; }
      if (aimAng != null) p.beam.ang = S.turnToward(p.beam.ang, aimAng, LC.turn);
      p.turret = p.beam.ang; p.beam.t++;
      applyBeam(sim, p);
      p.en -= LC.drain;
      if (p.en <= 0) { p.en = 0; ev(sim, 'lumenEmpty', { x: p.x, y: p.y }); endBeam(sim, p, 'empty'); }
      return;
    }
    if (p.chg > 0) {
      if (!inp.fire) { p.chg = 0; ev(sim, 'lumenChargeCancel', { x: p.x, y: p.y }); return; }
      if (++p.chg >= LC.charge) {
        p.chg = 0;
        p.beam = { ang: aimAng != null ? aimAng : p.turret, t: 0, x0: p.x, y0: p.y, x1: p.x, y1: p.y, len: 0 };
        ev(sim, 'lumenBeamStart', { x: p.x, y: p.y, ang: p.beam.ang });
        applyBeam(sim, p);
      }
      return;
    }
    if (inp.fire && !p.latch && p.cdBeam <= 0) {
      if (p.en >= LC.min) { p.chg = 1; ev(sim, 'lumenCharge', { x: p.x, y: p.y }); }
      else { p.latch = true; empty(sim, p); }
    }
  }

  // ---------- Comet Dash ----------
  function tryDash(sim, p, inp) {
    const D = LU.DASH;
    if (p.cdDash > 0) return;
    if (p.en < D.cost) { empty(sim, p); return; }
    cancelLance(sim, p);
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my);
    const ang = l ? Math.atan2(my, mx) : p.turret;
    p.en -= D.cost; p.cdDash = D.cd;
    p.dash = { ang, t: 0, step: D.dist / D.dur };
    p.hull = ang;
    p.trail.push({ x: p.x, y: p.y, age: 0, start: true });
    ev(sim, 'lumenDash', { x: p.x, y: p.y, ang });
    stepDash(sim, p);
  }

  function stepDash(sim, p) {
    const d = p.dash, sub = 4, st = d.step / sub, c = Math.cos(d.ang), s = Math.sin(d.ang);
    let blocked = false;
    for (let i = 0; i < sub; i++) {
      const nx = p.x + c * st, ny = p.y + s * st;
      if (hitsSolid(sim, nx, ny, p.r)) { blocked = true; break; }
      p.x = nx; p.y = ny;
      p.trail.push({ x: p.x, y: p.y, age: 0 });
      for (const t of sim.tanks) {
        if (!t.alive || t.team !== 'e' || Math.hypot(t.x - p.x, t.y - p.y) >= p.r + t.r) continue;
        if (t.def.boss) S.damageTank(sim, t, 1); else destroyTank(sim, t, false);
      }
      if (sim.exp && !d.boss && RY.Expedition.strikeAt(sim, p.x, p.y, p.r, 'power')) d.boss = true;
    }
    p.vx = c; p.vy = s;
    if (blocked || ++d.t >= LU.DASH.dur) {
      p.dash = null;
      if (blocked) { p.vx = p.vy = 0; ev(sim, 'lumenDashStop', { x: p.x, y: p.y }); }
    }
  }

  function trailKills(sim, p) {
    const T = p.trail, R = LU.DASH.trailR;
    for (let i = T.length - 1; i >= 0; i--) { if (++T[i].age >= LU.DASH.trail) T.splice(i, 1); }
    if (T.length < 2) return;
    for (const t of sim.tanks) {
      if (!t.alive || t.team !== 'e') continue;
      for (let i = 1; i < T.length; i++) {
        if (T[i].start) continue;
        if (segDist(t.x, t.y, T[i - 1].x, T[i - 1].y, T[i].x, T[i].y) < R + t.r) { if (t.def.boss) S.damageTank(sim, t, 1); else destroyTank(sim, t, false); break; }
      }
    }
    let hit = false;
    for (const s of sim.shells) {
      if (!s.alive) continue;
      for (let i = 1; i < T.length; i++) {
        if (!T[i].start && segDist(s.x, s.y, T[i - 1].x, T[i - 1].y, T[i].x, T[i].y) < R + 3) { s.alive = false; hit = true; ev(sim, 'shellDie', { x: s.x, y: s.y }); break; }
      }
    }
    if (hit) sim.shells = sim.shells.filter((s) => s.alive);
    if (sim.exp) RY.Expedition.strike(sim, (pt) => { for (let i = 1; i < T.length; i++) if (!T[i].start && segDist(pt.x, pt.y, T[i - 1].x, T[i - 1].y, T[i].x, T[i].y) < R + pt.r) return true; return false; }, 'power', HOLD);
  }

  // ---------- Time Fold ----------
  function tryFold(sim, p) {
    const F = LU.FOLD;
    if (p.cdFold > 0 || sim.fold > 0) return;
    if (p.en < F.cost) { empty(sim, p); return; }
    p.en -= F.cost; p.cdFold = F.cd; sim.fold = F.dur; sim.foldN = 0;
    ev(sim, 'lumenFold', { x: p.x, y: p.y });
  }

  // ---------- Starfall ----------
  function tryStar(sim, p, aimAng) {
    const Z = LU.STAR;
    if (p.cdStar > 0) return;
    if (p.en < Z.cost) { empty(sim, p); return; }
    p.en -= Z.cost; p.cdStar = Z.cd;
    const list = foes(sim).concat(sim.exp ? RY.Expedition.bossTargets(sim).map((pt) => ({ x: pt.x, y: pt.y, alive: true, id: 0, bpt: pt.id })) : []).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
    const base = aimAng != null ? aimAng : p.turret;
    for (let i = 0; i < Z.n; i++) {
      const tgt = list.length ? list[i % list.length] : null, ang = base + (i - (Z.n - 1) / 2) * 0.34;
      sim.darts.push({ id: sim.nextId++, x: p.x, y: p.y, z: 14, ang, t: 0, tgt, tid: tgt ? tgt.id : 0, tx: tgt ? tgt.x : p.x, ty: tgt ? tgt.y : p.y, mode: tgt ? 'climb' : 'fizzle', speed: 4.5, side: i % 2 ? 1 : -1, alive: true, trail: [] });
    }
    ev(sim, 'lumenStar', { x: p.x, y: p.y, n: Z.n });
  }

  function stepDarts(sim, p) {
    const Z = LU.STAR;
    for (const d of sim.darts) {
      d.t++;
      if (d.mode === 'fizzle') {
        d.ang += 0.2 * d.side; d.speed = Math.max(1.2, d.speed * 0.985); d.z += 0.7;
        if (d.t > 50) { d.alive = false; ev(sim, 'lumenStarFizzle', { x: d.x, y: d.y }); }
      } else if (d.t < 24) {
        d.speed = 4.5 + d.t * 0.12; d.z = Math.min(46, d.z + 2); d.ang += d.side * 0.012;
      } else {
        if (d.tgt && d.tgt.bpt != null) { const q = RY.Expedition.bossTargets(sim).find((z) => z.id === d.tgt.bpt); if (q) { d.tgt.x = q.x; d.tgt.y = q.y; } }
        if (d.tgt && !d.tgt.alive) {
          let best = null, bd = 1e9;
          for (const t of sim.tanks) if (t.alive && t.team === 'e') { const q = Math.hypot(t.x - d.x, t.y - d.y); if (q < bd) { bd = q; best = t; } }
          d.tgt = best; if (best) d.tid = best.id;
        }
        if (d.tgt) { d.tx = d.tgt.x; d.ty = d.tgt.y; }
        d.ang = S.turnToward(d.ang, Math.atan2(d.ty - d.y, d.tx - d.x), Math.min(0.24, 0.07 + (d.t - 24) * 0.012));
        d.speed = Math.min(9, d.speed + 0.3); d.z -= d.z * 0.07;
        if (Math.hypot(d.tx - d.x, d.ty - d.y) < Math.max(10, d.speed)) {
          d.alive = false; d.x = d.tx; d.y = d.ty;
          ev(sim, 'lumenStarHit', { x: d.x, y: d.y });
          for (const t of sim.tanks) {
            if (!t.alive || t.team !== 'e' || Math.hypot(t.x - d.x, t.y - d.y) >= Z.blast + t.r * 0.3) continue;
            t.iframes = 0; S.damageTank(sim, t, 1);
          }
          if (sim.exp) RY.Expedition.strikeAt(sim, d.x, d.y, Z.blast, 'blast');
        }
      }
      if (d.alive) {
        d.x += Math.cos(d.ang) * d.speed; d.y += Math.sin(d.ang) * d.speed;
        d.trail.push({ x: d.x, y: d.y, z: d.z }); if (d.trail.length > 26) d.trail.shift();
        if (d.t > 300) d.alive = false;
      }
    }
    sim.darts = sim.darts.filter((d) => d.alive);
  }

  // ---------- per-tick hooks ----------
  // runs every real tick (also on ticks the world skips), before the player update
  function tick(sim, p) {
    if (p.lock > 0) p.lock--;
    if (p.cdBeam > 0) p.cdBeam--;
    if (p.cdDash > 0) p.cdDash--;
    if (p.cdFold > 0) p.cdFold--;
    if (p.cdStar > 0) p.cdStar--;
    if (p.emptyT > 0) p.emptyT--;
    if (p.form === 'lumen' && p.lxT < LU.XF_DUR) {
      p.lxT++;
      if (p.lxT === LU.XF_RING) {
        sim.ring = { x: p.x, y: p.y, t: 0 };
        ev(sim, 'lumenRing', { x: p.x, y: p.y, radius: DC.RING_R });
      }
    } else if (p.form === 'tank' && p.lxT > 0) {
      p.lxT = Math.max(0, p.lxT - LU.XF_BACK);
      if (p.lxT === 0) { p.hover = false; settleIfNeeded(sim, p); ev(sim, 'lumenFoldDone', { x: p.x, y: p.y }); }
    }
    p.lx = p.lxT / LU.XF_DUR;
    if (p.form === 'lumen' && p.lxT > 0 && p.lxT < LU.XF_SLOW) sim.slowOn = true;
    if (ready(p) && !p.beam) p.en = Math.min(LU.EN_MAX, p.en + LU.EN_REGEN);
    const k = killsTotal(sim);
    if (ready(p) && k > p.killSeen) p.en = Math.min(LU.EN_MAX, p.en + (k - p.killSeen) * LU.EN_KILL);
    p.killSeen = k;
    if (sim.fold > 0) {
      sim.fold--; sim.foldK = LU.FOLD.k; sim.foldN = (sim.foldN + 1) % 5; sim.foldTick = sim.foldN === 0;
      if (sim.fold === 0) { sim.foldK = 1; sim.foldTick = true; ev(sim, 'lumenFoldEnd', { x: p.x, y: p.y }); }
    }
    if (p.trail.length) trailKills(sim, p);
    if (sim.darts.length) stepDarts(sim, p);
  }

  // the Lumen's player update; replaces the tank/Colossus branch of updatePlayer
  function update(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my), aim = inp.ax != null;
    if (aim) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    if (p.dash) { stepDash(sim, p); return; }
    const anim = p.lxT < LU.XF_DUR;
    const sc = anim ? 0.5 : p.beam ? LU.SPEED * LC.slowFire : p.chg > 0 ? LU.SPEED * LC.slowCharge : LU.SPEED;
    X.drive(sim, p, l ? mx / l : 0, l ? my / l : 0, p.form === 'lumen' ? sc : 0.5);
    if (anim || p.form !== 'lumen') return;
    if (inp.formKey && RY.Forms.switchTo(sim, p, inp.formKey)) return;
    auraDeflect(sim, p);
    lance(sim, p, inp, aim ? p.turret : null);
    if (inp.space) tryDash(sim, p, inp);
    if (inp.secondary) tryFold(sim, p);
    if (inp.shift) tryStar(sim, p, aim ? p.turret : null);
  }

  const owns = (p) => p.form === 'lumen' || p.lxT > 0;

  // a clean world for a new Expedition room
  function room(sim) { sim.darts = []; sim.lumenGlow = []; sim.lumenWall = {}; }

  // the Lance reaches the boss's open weak points
  function expPost(sim, p) {
    const b = p.beam;
    if (!(p.alive && b && p.form === 'lumen')) return;
    RY.Expedition.strike(sim, (pt) => segDist(pt.x, pt.y, b.x0, b.y0, b.x1, b.y1) < BOSS_W + pt.r, 'beam', HOLD);
  }

  RY.Lumen = {
    init, tick, update, enter, exit, absorb, collapse, ready, beamGeom, segDist, room, expPost, owns,
    busy: (p) => p.lxT > 0 && p.lxT < LU.XF_DUR, untouchable: (p) => !!p.dash, canLeave: (sim, p) => !p.dash, lock: (p) => p.lock
  };
})();
