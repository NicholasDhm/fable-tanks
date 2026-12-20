(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE;
  const W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const G = EX.GATE, BO = EX.BOSS, FACE = BO.face, DR = BO.drum;
  const S = () => RY.Sim, X = () => RY.Sim.x;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, k) => a + (b - a) * k;
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const circleRect = (r, x, y, rad) => Math.hypot(x - clamp(x, r.x0, r.x1), y - clamp(y, r.y0, r.y1)) < rad;
  const inRect = (r, x, y, pad) => x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad;
  const BOSS_OWNER = 9000;

  // ---------- Lance Gates ----------
  function gateState(g, clock) {
    const u = (clock + g.ph) % G.cycle, c0 = G.cycle - G.charge;
    if (u >= c0) return { s: 'charge', k: (u - c0) / G.charge, u, next: G.cycle - u };
    if (u < G.fire) return { s: 'fire', k: u / G.fire, u, next: 0 };
    return { s: 'idle', k: (u - G.fire) / (c0 - G.fire), u, next: G.cycle - u };
  }
  const gateShot = (g, clock) => g.id + ':' + Math.floor((clock + g.ph) / G.cycle);

  // beam rectangles of a gate; isProof(cx, cy) marks beam-proof cover. Ordinary walls do not stop a beam.
  function gateRects(g, isProof) {
    const rects = [];
    for (let i = 0; i < g.th; i++) {
      if (g.w === 'L' || g.w === 'R') {
        const cy = g.at + i;
        let x0 = 0, x1 = W;
        if (g.w === 'L') { for (let cx = 1; cx < COLS - 1; cx++) if (isProof(cx, cy)) { x1 = cx * CELL; break; } }
        else { for (let cx = COLS - 2; cx >= 1; cx--) if (isProof(cx, cy)) { x0 = (cx + 1) * CELL; break; } }
        rects.push({ x0, y0: cy * CELL, x1, y1: (cy + 1) * CELL });
      } else {
        const cx = g.at + i;
        let y0 = 0, y1 = H;
        if (g.w === 'T') { for (let cy = 1; cy < ROWS - 1; cy++) if (isProof(cx, cy)) { y1 = cy * CELL; break; } }
        else { for (let cy = ROWS - 2; cy >= 1; cy--) if (isProof(cx, cy)) { y0 = (cy + 1) * CELL; break; } }
        rects.push({ x0: cx * CELL, y0, x1: (cx + 1) * CELL, y1 });
      }
    }
    return rects;
  }
  function rectCells(rects) {
    const set = new Set();
    for (const r of rects) {
      for (let cy = Math.max(0, Math.floor(r.y0 / CELL)); cy <= Math.min(ROWS - 1, Math.floor((r.y1 - 1) / CELL)); cy++) {
        for (let cx = Math.max(0, Math.floor(r.x0 / CELL)); cx <= Math.min(COLS - 1, Math.floor((r.x1 - 1) / CELL)); cx++) {
          if (r.x0 < (cx + 1) * CELL && r.x1 > cx * CELL && r.y0 < (cy + 1) * CELL && r.y1 > cy * CELL) set.add(cy * COLS + cx);
        }
      }
    }
    return set;
  }
  function makeGate(def, id, isProof, carry) {
    const g = { id, w: def.w, at: def.at, th: def.th || 1, ph: def.ph || 0, carry: !!carry };
    g.rects = gateRects(g, isProof);
    g.cells = rectCells(g.rects);
    const mid = g.at + g.th / 2;
    g.ex = g.w === 'L' ? CELL / 2 : g.w === 'R' ? W - CELL / 2 : mid * CELL;
    g.ey = g.w === 'T' ? CELL / 2 : g.w === 'B' ? H - CELL / 2 : mid * CELL;
    return g;
  }

  // damages everything a beam touches; the player once per shot
  function beamHit(sim, rects, shot, cause) {
    const xs = X();
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      let hit = false;
      for (const r of rects) if (circleRect(r, t.x, t.y, t.r)) { hit = true; break; }
      if (!hit) continue;
      sim.cause = cause;
      if (t.team === 'p') {
        if (t.exShot === shot || t.iframes > 0 || xs.untouchable(t)) continue;
        t.exShot = shot;
        ev(sim, 'expBeamHit', { x: t.x, y: t.y });
        S().damageTank(sim, t, 1, 'blast');
      } else { t.iframes = 0; ev(sim, 'expBeamHit', { x: t.x, y: t.y }); S().damageTank(sim, t, 99); }
    }
    let gone = false;
    for (const s of sim.shells) {
      if (!s.alive) continue;
      for (const r of rects) if (inRect(r, s.x, s.y, 3)) { s.alive = false; gone = true; ev(sim, 'shellDie', { x: s.x, y: s.y }); break; }
    }
    if (gone) sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines.slice()) {
      if (!m.alive) continue;
      for (const r of rects) if (circleRect(r, m.x, m.y, C.MINE.r + 2)) { xs.detonateMine(sim, m); break; }
    }
    sim.mines = sim.mines.filter((m) => m.alive);
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.BREAK) continue;
      const cr = { x0: cx * CELL, y0: cy * CELL, x1: (cx + 1) * CELL, y1: (cy + 1) * CELL };
      for (const r of rects) {
        if (r.x0 < cr.x1 && r.x1 > cr.x0 && r.y0 < cr.y1 && r.y1 > cr.y0) { sim.grid[cy][cx] = TT.FLOOR; ev(sim, 'wallBreak', { cx, cy }); break; }
      }
    }
    for (const b of sim.exp.barrels) {
      if (!b.alive || b.fall > 0) continue;
      for (const r of rects) if (circleRect(r, b.x, b.y, EX.BARREL.r)) { boomBarrel(sim, b); break; }
    }
  }

  function stepGates(sim) {
    const ex = sim.exp, clock = ex.clock;
    for (const g of ex.gates.concat(ex.carry)) {
      const st = gateState(g, clock);
      if (st.u === G.cycle - G.charge) ev(sim, 'expGateCharge', { x: g.ex, y: g.ey, carry: g.carry, w: g.w });
      if (st.s === 'fire') {
        if (st.u === 0) ev(sim, 'expGateFire', { x: g.ex, y: g.ey, carry: g.carry, w: g.w, id: g.id });
        beamHit(sim, g.rects, gateShot(g, clock), -2);
      }
      if (st.u === G.fire) ev(sim, 'expGateTick', { x: g.ex, y: g.ey, carry: g.carry });
    }
  }

  // is a body at (x, y) in a lit line that fires within `soon` ticks (or is firing)?
  function inLine(sim, x, y, rad, soon) {
    const ex = sim.exp;
    for (const g of ex.gates.concat(ex.carry)) {
      const st = gateState(g, ex.clock);
      if (!(st.s === 'fire' || (st.s === 'charge' && st.next <= soon))) continue;
      for (const r of g.rects) if (circleRect(r, x, y, rad)) return true;
    }
    return false;
  }

  // ---------- barrels ----------
  function addBarrel(sim, x, y, drop) {
    const b = { id: sim.nextId++, x, y, alive: true, fuse: -1, fall: drop || 0 };
    sim.exp.barrels.push(b);
    return b;
  }
  function boomBarrel(sim, b) {
    if (!b.alive) return;
    b.alive = false;
    ev(sim, 'expBarrel', { x: b.x, y: b.y });
    sim.cause = -3;
    X().explode(sim, b.x, b.y, EX.BARREL.blast, { dmg: 2, walls: true, barrel: true });
  }
  function stepBarrels(sim) {
    const ex = sim.exp;
    for (const b of ex.barrels) {
      if (!b.alive) continue;
      if (b.fall > 0) { if (--b.fall === 0) ev(sim, 'expBarrelLand', { x: b.x, y: b.y }); continue; }
      if (b.fuse > 0 && --b.fuse === 0) boomBarrel(sim, b);
    }
    for (const b of ex.barrels.filter((q) => q.alive && q.fall === 0)) {
      for (const t of sim.tanks) {
        if (!t.alive || X().untouchable(t) || t.hover) continue;
        const dx = t.x - b.x, dy = t.y - b.y, d = Math.hypot(dx, dy), min = t.r + EX.BARREL.r;
        if (d < min && d > 1e-6) { t.x += (dx / d) * (min - d); t.y += (dy / d) * (min - d); X().resolveWalls(sim, t); }
      }
    }
    ex.barrels = ex.barrels.filter((b) => b.alive);
  }
  // shells set barrels off
  function shellBarrel(sim, s) {
    for (const b of sim.exp.barrels) {
      if (b.alive && b.fall === 0 && Math.hypot(b.x - s.x, b.y - s.y) < EX.BARREL.r + 3) {
        s.alive = false; ev(sim, 'shellHit', { x: s.x, y: s.y }); boomBarrel(sim, b); return true;
      }
    }
    return false;
  }
  function chainBarrels(sim, x, y, radius) {
    for (const b of sim.exp.barrels) {
      if (b.alive && b.fall === 0 && b.fuse < 0 && Math.hypot(b.x - x, b.y - y) < radius + EX.BARREL.r) b.fuse = EX.BARREL.chain;
    }
  }

  // ---------- floors ----------
  const BELT = { 2: [1, 0], 3: [-1, 0], 4: [0, 1], 5: [0, -1] };
  function floorAt(sim, x, y) {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    return cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? 0 : sim.exp.floor[cy * COLS + cx];
  }
  function traction(sim, t) {
    return t.hover || floorAt(sim, t.x, t.y) !== 1 ? 0.3 : EX.ICE;
  }
  function stepBelts(sim) {
    const ex = sim.exp;
    if (!ex.beltOn) return;
    for (const t of sim.tanks) {
      if (!t.alive || t.hover || X().untouchable(t)) continue;
      const b = BELT[floorAt(sim, t.x, t.y)];
      if (!b) continue;
      t.x += b[0] * EX.BELT; t.y += b[1] * EX.BELT;
      X().resolveWalls(sim, t);
    }
    for (const m of sim.mines) {
      const b = BELT[floorAt(sim, m.x, m.y)];
      if (!b || !m.alive) continue;
      const nx = m.x + b[0] * EX.BELT, ny = m.y + b[1] * EX.BELT;
      if (!S().solidPx(sim, nx + b[0] * 8, ny + b[1] * 8)) { m.x = nx; m.y = ny; }
    }
  }

  // ---------- sliding walls ----------
  function slideTarget(sl, clock) {
    const u = ((clock + sl.ph) % sl.per) / sl.per, d = EX.SLIDER.dwell;
    let s = u < 0.5 ? u * 2 : 2 - u * 2;
    s = clamp((s - d) / (1 - 2 * d), 0, 1);
    return s * s * (3 - 2 * s) * sl.len * CELL;
  }
  function slideRect(sl) {
    const x0 = sl.cx * CELL + (sl.ax === 'x' ? sl.pos : 0), y0 = sl.cy * CELL + (sl.ax === 'y' ? sl.pos : 0);
    return { x0, y0, x1: x0 + CELL, y1: y0 + CELL };
  }
  function makeSlider(def, clock) {
    const sl = { cx: def.cx, cy: def.cy, ax: def.ax || 'x', len: def.len, per: def.per || 360, ph: def.ph || 0, pos: 0, vel: 0 };
    sl.pos = slideTarget(sl, clock);
    return sl;
  }
  function slideSolid(sim, x, y) {
    for (const sl of sim.exp.sl) if (inRect(slideRect(sl), x, y, 0)) return true;
    return false;
  }
  function pushOut(sl, r, t, dir) {
    const lat0 = sl.ax === 'x' ? r.y0 : r.x0, lat1 = sl.ax === 'x' ? r.y1 : r.x1, lc = sl.ax === 'x' ? t.y : t.x;
    if (lc >= lat0 && lc <= lat1) {
      if (sl.ax === 'x') t.x = dir > 0 ? r.x1 + t.r + 0.05 : r.x0 - t.r - 0.05;
      else t.y = dir > 0 ? r.y1 + t.r + 0.05 : r.y0 - t.r - 0.05;
    } else if (sl.ax === 'x') t.y = lc < lat0 ? r.y0 - t.r - 0.05 : r.y1 + t.r + 0.05;
    else t.x = lc < lat0 ? r.x0 - t.r - 0.05 : r.x1 + t.r + 0.05;
  }
  function trySlide(sim, sl, pos) {
    const old = sl.pos, dir = Math.sign(pos - old);
    if (!dir) return true;
    sl.pos = pos;
    const r = slideRect(sl), moved = [];
    for (const t of sim.tanks) {
      if (!t.alive || X().untouchable(t) || !circleRect(r, t.x, t.y, t.r)) continue;
      moved.push([t, t.x, t.y]);
      pushOut(sl, r, t, dir);
      X().resolveWalls(sim, t);
      if (circleRect(r, t.x, t.y, t.r - 0.6)) {
        for (const [q, x, y] of moved) { q.x = x; q.y = y; }
        sl.pos = old;
        return false;
      }
    }
    return true;
  }
  // static contact: tanks driving into a block are shoved out by the shortest way
  function shoveFromSliders(sim) {
    for (const sl of sim.exp.sl) {
      const r = slideRect(sl);
      for (const t of sim.tanks) {
        if (!t.alive || X().untouchable(t)) continue;
        const px = clamp(t.x, r.x0, r.x1), py = clamp(t.y, r.y0, r.y1);
        let dx = t.x - px, dy = t.y - py, d = Math.hypot(dx, dy);
        if (d >= t.r) continue;
        if (d > 1e-6) { t.x += (dx / d) * (t.r - d); t.y += (dy / d) * (t.r - d); }
        else {
          const l = t.x - r.x0, rr = r.x1 - t.x, u = t.y - r.y0, b = r.y1 - t.y, m = Math.min(l, rr, u, b);
          if (m === l) t.x = r.x0 - t.r; else if (m === rr) t.x = r.x1 + t.r; else if (m === u) t.y = r.y0 - t.r; else t.y = r.y1 + t.r;
        }
        X().resolveWalls(sim, t);
      }
    }
  }
  function stepSliders(sim) {
    const ex = sim.exp;
    for (const sl of ex.sl) {
      const want = slideTarget(sl, ex.clock), step = clamp(want - sl.pos, -EX.SLIDER.speed, EX.SLIDER.speed);
      const before = sl.pos;
      trySlide(sim, sl, sl.pos + step);
      sl.vel = sl.pos - before;
      if (Math.abs(sl.vel) > 0.2 && ex.clock % 40 === 0) ev(sim, 'expGrind', { x: (sl.cx + 0.5) * CELL + (sl.ax === 'x' ? sl.pos : 0), y: (sl.cy + 0.5) * CELL + (sl.ax === 'y' ? sl.pos : 0) });
    }
    shoveFromSliders(sim);
  }

  // ---------- pickups ----------
  const KINDS = ['triple', 'shield', 'speed', 'ric'];
  // the first player to reach a pickup gets it; none is shared
  function stepPickups(sim) {
    const ex = sim.exp;
    for (const p of sim.players) {
      if (p.alive) {
        for (const k of ex.pickups) {
          if (k.taken || Math.hypot(k.x - p.x, k.y - p.y) > EX.PICK.r + p.r) continue;
          k.taken = true;
          p.pu = p.pu || { triple: 0, shield: 0, speed: 0, ric: 0 };
          p.pu[k.kind] = EX.PICK.dur;
          ev(sim, 'expPickup', { x: k.x, y: k.y, kind: k.kind });
        }
        ex.pickups = ex.pickups.filter((k) => !k.taken);
      }
      if (p.pu) {
        for (const kd of KINDS) {
          if (p.pu[kd] > 0 && --p.pu[kd] === 0) ev(sim, 'expExpire', { x: p.x, y: p.y, kind: kd });
        }
      }
    }
  }
  function absorb(sim, t) {
    if (!(t.pu.shield > 0)) return false;
    t.pu.shield = 0; t.iframes = Math.max(t.iframes, 30);
    ev(sim, 'expShield', { x: t.x, y: t.y });
    ev(sim, 'expExpire', { x: t.x, y: t.y, kind: 'shield' });
    return true;
  }
  const speedK = (t) => (t.pu.speed > 0 ? EX.PICK.speed : 1);
  const ricBonus = (t) => (t.pu.ric > 0 ? EX.PICK.ric : 0);
  function afterFire(sim, t, a) {
    if (!(t.pu.triple > 0)) return;
    const d = t.def, reach = t.r + 8;
    for (const off of [-0.24, 0.24]) {
      const aa = a + off, side = off < 0 ? -10 : 10;
      let x = t.x + Math.cos(a) * reach - Math.sin(a) * side, y = t.y + Math.sin(a) * reach + Math.cos(a) * side;
      if (S().solidPx(sim, x, y)) { x = t.x; y = t.y; }
      S().spawnShell(sim, { x, y, ang: aa, speed: d.shellSpeed, ric: d.ric + ricBonus(t), owner: t.id, team: t.team, kind: d.fireKind });
    }
  }

  // ---------- the Pulper ----------
  const ventRect = (v) => ({ x0: FACE - 6, x1: FACE + 6, y0: v.y0, y1: v.y1 });
  const ventMid = (v) => (v.y0 + v.y1) / 2;

  function bossInit(variant) {
    const v = BO.variants[variant] || BO.variants[0];
    return {
      variant: variant, v, hp: v.hp, max: v.hp, phase: 1, state: 'dormant', t: 0, wakeT: 0, stagger: 0, flash: 0, dieT: 0,
      vents: BO.vents.map((d) => ({ id: d.id, y0: d.y0, y1: d.y1, state: 'closed', k: 0, t: 0, taken: 0 })),
      ventT: 100, lastVent: -1, shots: [], rings: [], shotId: 0, mortarT: 260, beamT: 320, miteT: 420, barrelT: 360, ringT: 120, roofT: 300, bandT: 300,
      drum: 0, lane: 300, hitT: 0, beltOn: false
    };
  }
  const bossAlive = (b) => b && b.hp > 0;
  const bossPhase = (b) => (b.hp <= b.max / 3 ? 3 : b.hp <= (b.max * 2) / 3 ? 2 : 1);

  function ventsOpenCount(b) { return b.vents.filter((v) => v.state === 'open').length; }

  // damage into an open vent; at most BO.cap per opening
  function hitVent(sim, v, dmg) {
    const b = sim.exp.boss;
    if (!b || b.state !== 'fight' || v.state !== 'open') return 0;
    const a = Math.min(dmg, BO.cap - v.taken);
    if (a <= 0) { ev(sim, 'expVentDeflect', { x: FACE, y: ventMid(v) }); return 0; }
    v.taken += a; b.hp = Math.max(0, b.hp - a); b.hitT = 14;
    ev(sim, 'expVentHit', { x: FACE - 6, y: ventMid(v), dmg: a, hp: b.hp, vent: v.id });
    if (b.hp <= 0) bossDie(sim);
    return a;
  }
  function shellVent(sim, s, nx, ny) {
    const b = sim.exp.boss;
    if (!b || nx < FACE - 1) return false;
    for (const v of b.vents) {
      if (ny >= v.y0 && ny <= v.y1) {
        if (v.state === 'open' && b.state === 'fight') { s.alive = false; hitVent(sim, v, BO.shot); return true; }
        ev(sim, 'expClang', { x: FACE - 4, y: ny });
        return false;
      }
    }
    return false;
  }
  // blasts (mines, barrels, powered attacks) reaching an open vent
  function blastVent(sim, x, y, radius, dmg) {
    const b = sim.exp.boss;
    if (!b || b.state !== 'fight') return;
    for (const v of b.vents) {
      if (v.state !== 'open') continue;
      if (Math.hypot(x - FACE, y - clamp(y, v.y0, v.y1)) < radius + 6) hitVent(sim, v, dmg);
    }
  }

  // the player a boss attack aims at: the only one, or the living ones in turn
  function aim(sim) {
    if (sim.players.length < 2) return sim.player;
    const l = sim.players.filter((q) => q.alive), b = sim.exp.boss;
    return l.length ? l[(b.aimN = (b.aimN || 0) + 1) % l.length] : sim.player;
  }
  function launchMortars(sim, n) {
    const b = sim.exp.boss, rng = sim.rng;
    for (let i = 0; i < n; i++) {
      const ox = FACE + 60 + i * 30, oy = 52, p = aim(sim);
      let tx = p.x + (p.alive ? p.vx * 28 : 0), ty = p.y + (p.alive ? p.vy * 28 : 0);
      if (i > 0) { tx += (rng() * 2 - 1) * (n > 3 ? 120 : 80); ty += (rng() * 2 - 1) * (n > 3 ? 120 : 80); }
      tx = clamp(tx, 70, FACE - 50); ty = clamp(ty, 70, H - 70);
      sim.mortars.push({ x: ox, y: oy, tx, ty, t: 0, dur: C.MORTAR_FLIGHT + i * 8, owner: BOSS_OWNER, team: 'e', alive: true });
      ev(sim, 'mortarLaunch', { x: ox, y: oy, tx, ty });
    }
  }
  function spitMite(sim) {
    const b = sim.exp.boss;
    const y = [140, 360, 480][(sim.rng() * 3) | 0] + 0;
    const live = sim.tanks.filter((t) => t.alive && t.team === 'e').length;
    if (live >= 3) return;
    const t = S().addTank(sim, 'mite', FACE - 44, y, 'e');
    t.grace = 40; t.hull = t.turret = Math.PI; t.vx = -3;
    ev(sim, 'expSpit', { x: FACE - 20, y });
  }
  function newShot(b, kind, o) { return Object.assign({ id: ++b.shotId, kind, t: 0 }, o); }

  const CH = G.charge, FI = G.fire;
  // sub-beams of a boss shot: rect, state and progress
  function shotBeams(sh) {
    const out = [], st = (t0, dur) => (sh.t < t0 ? 'charge' : sh.t < t0 + dur ? 'fire' : 'done');
    const prog = (t0, dur) => (sh.t < t0 ? clamp(sh.t / t0, 0, 1) : clamp((sh.t - t0) / dur, 0, 1));
    if (sh.kind === 'sweep') {
      const k = prog(CH, FI), y = lerp(sh.y0, sh.y1, sh.t < CH ? 0 : k);
      out.push({ s: st(CH, FI), k: sh.t < CH ? sh.t / CH : k, rect: { x0: 40, y0: y - 26, x1: FACE, y1: y + 26 }, ey: y, mark: sh.y1, id: sh.id });
    } else if (sh.kind === 'band') {
      const top = { x0: 40, y0: 40, x1: FACE, y1: sh.c - 64 }, bot = { x0: 40, y0: sh.c + 64, x1: FACE, y1: H - 40 };
      out.push({ s: st(CH, FI), k: sh.t < CH ? sh.t / CH : prog(CH, FI), rect: top, ey: 100, id: sh.id * 10 + 1 });
      out.push({ s: st(CH + 72, FI), k: sh.t < CH + 72 ? Math.min(1, sh.t / CH) : prog(CH + 72, FI), rect: bot, ey: H - 100, id: sh.id * 10 + 2 });
    } else if (sh.kind === 'col') {
      out.push({ s: st(CH, FI), k: sh.t < CH ? sh.t / CH : prog(CH, FI), rect: { x0: sh.x - 22, y0: 40, x1: sh.x + 22, y1: H - 40 }, ex: sh.x, vertical: true, id: sh.id });
    }
    return out;
  }
  const shotEnd = (sh) => (sh.kind === 'band' ? CH + 72 + FI : CH + FI);

  function bossDie(sim) {
    const b = sim.exp.boss;
    if (b.state === 'dying' || b.state === 'dead') return;
    b.state = 'dying'; b.dieT = 0; b.shots = []; b.rings = [];
    for (const v of b.vents) { v.state = 'closed'; v.k = 0; }
    sim.mortars = sim.mortars.filter((m) => m.owner !== BOSS_OWNER);
    for (const t of sim.tanks) if (t.alive && t.team === 'e') { t.iframes = 0; S().damageTank(sim, t, 99); }
    ev(sim, 'expBossDying', { x: FACE, y: 320 });
  }

  function suction(sim, b) {
    const sk = (b.v.id === 'drum' ? 1.5 : 1) * (0.78 + 0.22 * Math.sin(b.t * 0.031));
    for (const t of sim.tanks) {
      if (!t.alive || X().untouchable(t)) continue;
      const dx = DR.x - t.x, dy = DR.y - t.y, d = Math.hypot(dx, dy) || 1;
      const pull = sk * (0.3 + 0.95 * clamp(1 - d / 640, 0, 1)) * (t.team === 'p' ? 1 : 0.6);
      t.x += (dx / d) * pull; t.y += (dy / d) * pull;
      X().resolveWalls(sim, t);
    }
    for (const s of sim.shells) {
      const dx = DR.x - s.x, dy = DR.y - s.y, d = Math.hypot(dx, dy) || 1;
      const a = 0.11 * sk * (0.5 + clamp(1 - d / 700, 0, 1));
      s.vx += (dx / d) * a; s.vy += (dy / d) * a;
      const v = Math.hypot(s.vx, s.vy) || 1;
      s.vx *= s.speed / v; s.vy *= s.speed / v;
    }
    return sk;
  }

  function drumKill(sim, b) {
    for (const t of sim.tanks) {
      if (!t.alive || X().untouchable(t)) continue;
      if (Math.hypot(t.x - DR.x, t.y - DR.y) >= DR.r + t.r * 0.55) continue;
      if (t.team === 'p' && sim.invulnerable) continue;
      t.alive = false; t.hp = 0;
      if (t.team === 'e') sim.kills[t.type] = (sim.kills[t.type] || 0) + 1;
      ev(sim, 'expDrum', { x: t.x, y: t.y });
      ev(sim, 'tankDestroyed', { id: t.id, tankType: t.type, team: t.team, x: t.x, y: t.y, boss: false, color: t.def.color, by: -4 });
    }
  }

  function stepRings(sim, b) {
    const R0 = BO.ring;
    for (const g of b.rings) {
      g.r += R0.speed;
      for (const t of sim.tanks) {
        if (!t.alive || X().untouchable(t)) continue;
        const dx = t.x - DR.x, dy = t.y - DR.y, d = Math.hypot(dx, dy);
        if (Math.abs(d - g.r) >= R0.band / 2 + t.r * 0.7) continue;
        const a = Math.atan2(dy, dx);
        if (g.gaps.some((q) => Math.abs(wrap(a - q)) < R0.gap / 2)) continue;
        if (t.team === 'p') {
          if ((g.hits || (g.hits = {}))[t.id]) continue;
          g.hits[t.id] = g.hit = true; sim.cause = -5;
          ev(sim, 'expRingHit', { x: t.x, y: t.y });
          S().damageTank(sim, t, 1, 'blast');
        } else { sim.cause = -5; t.iframes = 0; S().damageTank(sim, t, 99); }
      }
    }
    b.rings = b.rings.filter((g) => g.r < 900);
  }
  // two gaps in the left half-plane, one above and one below the drum's axis
  function spawnRing(sim, b) {
    const rng = sim.rng, span = Math.PI / 2 - 0.6;
    const below = Math.PI / 2 + 0.5 + rng() * span, above = -(Math.PI / 2 + 0.5 + rng() * span);
    b.rings.push({ r: BO.ring.r0, gaps: [below, above], hit: false, id: ++b.shotId });
    ev(sim, 'expRing', { x: DR.x, y: DR.y });
  }

  function dropBarrel(sim, b) {
    const live = sim.exp.barrels.filter((q) => q.alive).length;
    if (live >= 3) return;
    const open = b.vents.find((v) => v.state === 'open' || v.state === 'opening');
    const v = open || b.vents[(sim.rng() * 3) | 0];
    const x = FACE - 70 - sim.rng() * 40, y = clamp(ventMid(v) + (sim.rng() * 2 - 1) * 40, 80, H - 80);
    addBarrel(sim, x, y, 40);
    ev(sim, 'expBarrelDrop', { x, y });
  }

  function stepBoss(sim) {
    const ex = sim.exp, b = ex.boss;
    if (!b || b.state === 'dormant') return;
    b.t++;
    if (b.hitT > 0) b.hitT--;
    if (b.state === 'dead') return;
    if (b.state === 'wake') {
      if (++b.wakeT >= 150) { b.state = 'fight'; }
      return;
    }
    if (b.state === 'dying') {
      const d = ++b.dieT;
      for (const [i, at] of [[0, 60], [1, 140], [2, 220]]) if (d === at) ev(sim, 'expVentBlow', { x: FACE, y: ventMid(b.vents[i]), i });
      if (d === 300 || d === 380) ev(sim, 'expTear', { n: d === 300 ? 1 : 2 });
      if (d === 470) ev(sim, 'expCollapse', { x: FACE + 100, y: 320 });
      if (d >= 620) b.state = 'dead';
      return;
    }
    b.drum += 0.06 * (b.phase >= 2 ? (b.v.id === 'drum' ? 2.2 : 1.4) : 0.5);
    const np = bossPhase(b);
    if (np > b.phase) {
      b.phase = np; b.stagger = 110; b.shots = []; b.rings = [];
      sim.mortars = sim.mortars.filter((m) => m.owner !== BOSS_OWNER);
      for (const v of b.vents) if (v.state !== 'closed') v.state = 'closing';
      b.ventT = 130; b.beamT = 260; b.bandT = 300; b.mortarT = 220; b.ringT = 150; b.roofT = 300; b.miteT = 300; b.barrelT = 240;
      b.beltOn = np >= 2; ex.beltOn = ex.beltOn || b.beltOn;
      ev(sim, 'expPhase', { phase: np, x: FACE, y: 320 });
    }
    // vents: one at a time
    const open = b.vents.some((v) => v.state !== 'closed');
    const openDur = b.phase === 3 ? 120 : 180, gap = b.phase === 3 ? 34 : b.phase === 2 ? 56 : 70;
    for (const v of b.vents) {
      if (v.state === 'opening') { v.k = Math.min(1, v.k + 1 / 14); if (v.k >= 1) { v.state = 'open'; v.t = 0; } }
      else if (v.state === 'open') { if (++v.t >= openDur || b.stagger > 0) { v.state = 'closing'; ev(sim, 'expVentClose', { x: FACE, y: ventMid(v) }); } }
      else if (v.state === 'closing') { v.k = Math.max(0, v.k - 1 / 14); if (v.k <= 0) { v.state = 'closed'; b.ventT = gap; } }
    }
    if (b.stagger > 0) { b.stagger--; return; }
    if (!open && --b.ventT <= 0) {
      let i = (sim.rng() * 3) | 0;
      if (i === b.lastVent) i = (i + 1) % 3;
      const v = b.vents[i]; b.lastVent = i; v.state = 'opening'; v.taken = 0; v.t = 0;
      ev(sim, 'expVentOpen', { x: FACE, y: ventMid(v), i });
    }
    // attacks
    if (--b.mortarT <= 0) {
      launchMortars(sim, b.v.id === 'salvo' ? 5 : 3);
      b.mortarT = b.phase === 1 ? 330 : b.phase === 2 ? 400 : 460;
    }
    if (b.phase === 1) {
      if (--b.beamT <= 0 && !b.shots.length) {
        const p = aim(sim), y0 = clamp(p.y, 90, H - 90), y1 = clamp(y0 + (p.y < 320 ? 150 : -150), 70, H - 70);
        b.shots.push(newShot(b, 'sweep', { y0, y1 })); b.beamT = 640;
        ev(sim, 'expBossCharge', { kind: 'sweep' });
      }
    } else if (--b.bandT <= 0 && !b.shots.length) {
      const c = clamp(b.lane + (sim.rng() * 2 - 1) * 170, 200, 440);
      b.shots.push(newShot(b, 'band', { c, c0: b.lane })); b.lane = c; b.bandT = 560;
      ev(sim, 'expBossCharge', { kind: 'band' });
    }
    if (b.v.id === 'roof' && b.phase >= 2 && --b.roofT <= 0) {
      b.shots.push(newShot(b, 'col', { x: clamp(aim(sim).x, 90, FACE - 70) })); b.roofT = 500;
      ev(sim, 'expBossCharge', { kind: 'col' });
    }
    if (--b.miteT <= 0) { spitMite(sim); b.miteT = b.phase === 1 ? 480 : 600; }
    b.suck = b.phase >= 2 ? suction(sim, b) : 0;
    if (b.phase === 3) {
      if (--b.ringT <= 0) { spawnRing(sim, b); b.ringT = 170; }
      if (--b.barrelT <= 0) { dropBarrel(sim, b); b.barrelT = 420; }
    }
    stepRings(sim, b);
    drumKill(sim, b);
    for (const sh of b.shots) {
      sh.t++;
      const beams = shotBeams(sh);
      for (const bm of beams) {
        if (bm.s === 'fire') beamHit(sim, [bm.rect], 'boss' + bm.id, -6);
      }
      if (sh.t === CH) ev(sim, 'expBossFire', { kind: sh.kind });
      if (sh.kind === 'band' && sh.t === CH + 72) ev(sim, 'expBossFire', { kind: sh.kind });
    }
    b.shots = b.shots.filter((sh) => sh.t < shotEnd(sh));
  }

  // sliding walls run on the expedition-mod API: rooms list them in `sliders`, the state lives in sim.exp.sl
  const r1 = (v) => Math.round(v * 10);
  RY.ExpMods.register({
    id: 'sliders', always: true, key: 'sl', label: 'Sliding walls',
    parse(room, cells, err) {
      const list = room.sliders || [];
      list.forEach((d, i) => {
        if (!(d.cx >= 1 && d.cy >= 1 && d.cx < COLS - 1 && d.cy < ROWS - 1)) err(`slider ${i} starts outside the room`);
        if (d.ax && d.ax !== 'x' && d.ax !== 'y') err(`slider ${i} axis ${d.ax}`);
        if (!(d.len >= 0)) err(`slider ${i} len ${d.len}`);
      });
      return list;
    },
    room: (sim, list) => list.map((d) => makeSlider(d, sim.exp.clock)),
    idle: (sim, sl) => sl.length === 0,
    pre: (sim) => stepSliders(sim),
    solid: (sim, sl, x, y) => sl.length > 0 && slideSolid(sim, x, y),
    overlap: (sim, sl, x, y, r) => sl.some((q) => circleRect(slideRect(q), x, y, r)),
    eject(sim, sl, p) {
      for (const q of sl) {
        const r = slideRect(q);
        if (!circleRect(r, p.x, p.y, p.r)) continue;
        const px = clamp(p.x, r.x0, r.x1), py = clamp(p.y, r.y0, r.y1), dx = p.x - px, dy = p.y - py, d = Math.hypot(dx, dy);
        if (d > 1e-6) { p.x += dx / d * (p.r - d); p.y += dy / d * (p.r - d); }
        else {
          const l = p.x - r.x0, rr = r.x1 - p.x, u = p.y - r.y0, b = r.y1 - p.y, m = Math.min(l, rr, u, b);
          if (m === l) p.x = r.x0 - p.r; else if (m === rr) p.x = r.x1 + p.r; else if (m === u) p.y = r.y0 - p.r; else p.y = r.y1 + p.r;
        }
        X().resolveWalls(sim, p);
      }
    },
    penalty(sim, sls, pen) {
      for (const sl of sls) {
        const far = sl.ax === 'x' ? [sl.cx + sl.len, sl.cy] : [sl.cx, sl.cy + sl.len];
        for (let cy = Math.min(sl.cy, far[1]); cy <= Math.max(sl.cy, far[1]); cy++) for (let cx = Math.min(sl.cx, far[0]); cx <= Math.max(sl.cx, far[0]); cx++) pen[cy * COLS + cx] += 5;
        const r = slideRect(sl);
        for (let cy = Math.floor(r.y0 / CELL); cy <= Math.floor((r.y1 - 1) / CELL); cy++) for (let cx = Math.floor(r.x0 / CELL); cx <= Math.floor((r.x1 - 1) / CELL); cx++) pen[cy * COLS + cx] += 8;
      }
    },
    pack: (sim, sl) => sl.map((q) => r1(q.pos)),
    unpack(sim, sl, a, b, k, span) {
      sl.forEach((q, i) => { const u = a[i], v = b && b[i] != null ? b[i] : u; q.pos = lerp(u, v, k) / 10; q.vel = (v - u) / 10 / span; });
    }
  });

  // ---------- the Pulper behind the boss interface ----------
  const BS = ['dormant', 'wake', 'fight', 'dying', 'dead'], VS = ['closed', 'opening', 'open', 'closing'], SK = ['sweep', 'band', 'col'];
  const r2 = (v) => Math.round(v * 100);
  function bossOut(b) {
    return [BS.indexOf(b.state), b.t, b.hp, b.phase, b.hitT || 0, b.wakeT, b.dieT, r2(b.drum), Math.round(b.lane), r2(b.suck || 0), b.stagger,
      b.vents.map((v) => [VS.indexOf(v.state), r2(v.k), v.t, v.taken]),
      b.shots.map((q) => (q.kind === 'sweep' ? [q.id, 0, q.t, Math.round(q.y0), Math.round(q.y1)] : q.kind === 'band' ? [q.id, 1, q.t, Math.round(q.c), Math.round(q.c0)] : [q.id, 2, q.t, Math.round(q.x), 0])),
      b.rings.map((g) => [r1(g.r), r2(g.gaps[0]), r2(g.gaps[1]), g.id, g.hit ? 1 : 0]), b.shotId];
  }
  function bossIn(b, a) {
    Object.assign(b, { state: BS[a[0]], t: a[1], hp: a[2], phase: a[3], hitT: a[4], wakeT: a[5], dieT: a[6], drum: a[7] / 100, lane: a[8], suck: a[9] / 100, stagger: a[10], shotId: a[14] });
    a[11].forEach((q, i) => { const v = b.vents[i]; v.state = VS[q[0]]; v.k = q[1] / 100; v.t = q[2]; v.taken = q[3]; });
    b.shots = a[12].map((q) => Object.assign({ id: q[0], kind: SK[q[1]], t: q[2] }, q[1] === 0 ? { y0: q[3], y1: q[4] } : q[1] === 1 ? { c: q[3], c0: q[4] } : { x: q[3] }));
    b.rings = a[13].map((q) => ({ r: q[0] / 10, gaps: [q[1] / 100, q[2] / 100], id: q[3], hit: !!q[4] }));
  }
  RY.ExpMods.register({
    id: 'pulper',
    boss: {
      title: (cfg) => ({ name: 'The Pulper', sub: (BO.variants[cfg.variant] || BO.variants[0]).name }),
      label: (b) => `THE PULPER  ${b.v.name}`,
      init: (sim, cfg) => bossInit(cfg.variant),
      at: { x: FACE, y: 320 }, bar: { x0: 40, x1: FACE }, marks: [1 / 3, 2 / 3],
      step: (sim) => stepBoss(sim),
      points: (sim, b) => b.vents.map((v) => ({ id: v.id, x: FACE, y: ventMid(v), r: 6, x0: FACE, y0: v.y0, x1: FACE, y1: v.y1, open: v.state === 'open', v })),
      damage: (kind) => (kind === 'shell' ? BO.shot : kind === 'stun' ? 0 : BO.mine),
      hurt: (sim, b, pt, dmg) => hitVent(sim, pt.v, dmg),
      // shells hit a vent where they meet the face; the drum swallows them in flight
      shellHit(sim, b, s, nx, ny, wall) {
        if (wall) return shellVent(sim, s, nx, ny);
        if (b.state !== 'dormant' && b.state !== 'dead' && Math.hypot(s.x - DR.x, s.y - DR.y) < DR.r) { s.alive = false; ev(sim, 'shellDie', { x: s.x, y: s.y }); return true; }
        return false;
      },
      body: (sim, b, cx) => cx * CELL >= FACE,
      reach(sim, b, x, y, r, layer) {
        if (layer !== 'air' || !b.shots) return null;
        for (const sh of b.shots) for (const bm of shotBeams(sh)) if (bm.s === 'fire' && circleRect(bm.rect, x, y, r)) return 'boss' + bm.id;
        return null;
      },
      penalty(sim, b, pen) {
        for (let cy = 0; cy < ROWS; cy++) for (let cx = 0; cx < COLS; cx++) if (Math.hypot((cx + 0.5) * CELL - DR.x, (cy + 0.5) * CELL - DR.y) < 110) pen[cy * COLS + cx] += 30;
      },
      loops(sim, b) {
        let charge = 0, beam = 0;
        for (const sh of b.shots) for (const bm of shotBeams(sh)) { if (bm.s === 'charge') charge = Math.max(charge, bm.k); else if (bm.s === 'fire') beam = 1; }
        return { charge, beam, suck: b.state === 'fight' && b.suck > 0 ? Math.min(1, b.suck * 0.75) : 0 };
      },
      pack: bossOut, unpack: bossIn
    }
  });

  RY.Hazards = {
    BOSS_OWNER, gateState, gateShot, gateRects, rectCells, makeGate, beamHit, stepGates, inLine,
    addBarrel, boomBarrel, stepBarrels, shellBarrel, chainBarrels,
    floorAt, traction, stepBelts,
    slideTarget, slideRect, makeSlider, slideSolid, stepSliders, trySlide,
    KINDS, stepPickups, absorb, speedK, ricBonus, afterFire,
    bossInit, bossPhase, hitVent, shellVent, blastVent, stepBoss, shotBeams, shotEnd, ventMid, ventRect, bossDie, ventsOpenCount, bossAlive,
    circleRect, inRect, bossOut, bossIn
  };
})();
