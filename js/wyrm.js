(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS;
  const WY = RY.WY, DC = RY.DC, S = RY.Sim, X = S.x, BR = WY.BURROW, SP = WY.SPIT, WH = WY.WHIP, HO = WY.HOLE;
  const WPX = COLS * CELL, HPX = ROWS * CELL, TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const ready = (p) => p.form === 'wyrm' && p.wxT >= WY.XF_DUR;
  const owns = (p) => !!p && (p.form === 'wyrm' || p.wxT > 0);
  const foes = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'e');
  const bodyLen = (p) => p.seg * WY.SP;

  function init(sim, p) {
    Object.assign(sim, { globs: [], pools: [], holes: [] });
    Object.assign(p, { wxT: 0, wx: 0, seg: WY.SEGS, regT: 0, breath: BR.breath, bur: false, digLatch: false, cdBur: 0, cdSpit: 0, cdWhip: 0, cdHole: 0, pass: 0, whip: null, wlock: 0, path: [], plen: 0, segs: [], wmorph: null, px: p.x, py: p.y });
  }

  // ---------- body: follow-the-leader along the head's own path ----------
  function walk(p, ss) {
    const out = [], P = p.path;
    let cx = p.x, cy = p.y, acc = 0, j = P.length - 1, k = 0, ang = p.hull;
    while (k < ss.length) {
      if (j < 0) { out.push({ x: cx, y: cy, ang }); k++; continue; }
      const q = P[j], d = Math.hypot(q.x - cx, q.y - cy);
      if (d < 1e-6) { j--; continue; }
      ang = Math.atan2(cy - q.y, cx - q.x);
      while (k < ss.length && acc + d >= ss[k]) {
        const u = (ss[k] - acc) / d;
        out.push({ x: cx + (q.x - cx) * u, y: cy + (q.y - cy) * u, ang }); k++;
      }
      acc += d; cx = q.x; cy = q.y; j--;
    }
    return out;
  }

  function layout(p) {
    const ss = [];
    for (let i = 1; i <= p.seg; i++) ss.push(i * WY.SP);
    p.segs = walk(p, ss);
  }

  function pathAdd(p) {
    const P = p.path, l = P[P.length - 1];
    const d = l ? Math.hypot(p.x - l.x, p.y - l.y) : 99;
    if (d < 2) return;
    P.push({ x: p.x, y: p.y }); p.plen += l ? d : 0;
    const lim = (WY.SEGS + 1) * WY.SP + 40;
    while (P.length > 2 && p.plen - Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y) > lim) {
      p.plen -= Math.hypot(P[1].x - P[0].x, P[1].y - P[0].y); P.shift();
    }
  }

  // lay the freshly unfolded body out along the freest direction behind the head
  function layTail(sim, p) {
    const total = (WY.SEGS + 1) * WY.SP + 30, back = p.hull + Math.PI;
    let best = back, bs = -1e9;
    for (let k = 0; k < 16; k++) {
      const a = k * TAU / 16;
      let free = 0;
      while (free < total) {
        const x = p.x + Math.cos(a) * (free + 4), y = p.y + Math.sin(a) * (free + 4);
        if (S.solidPx(sim, x, y) || X.solidCell(sim, Math.floor(x / CELL), Math.floor(y / CELL)) || x < CELL || y < CELL || x > WPX - CELL || y > HPX - CELL) break;
        free += 4;
      }
      const sc = Math.min(free, total) - 0.2 * total * Math.abs(S.wrap(a - back)) / Math.PI;
      if (sc > bs) { bs = sc; best = a; }
    }
    const c = Math.cos(best), s = Math.sin(best);
    p.path = []; p.plen = 0;
    for (let d = total; d > 0; d -= 2) p.path.push({ x: p.x + c * d, y: p.y + s * d });
    p.plen = total - 2;
    layout(p);
  }

  // ---------- transformations ----------
  function settleIfNeeded(sim, p) {
    if (S.tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) X.settle(sim, p);
  }

  function begin(sim, p, from) {
    if (from === 'lumen') {
      p.chg = 0; p.beam = null; p.dash = null; p.hover = false; p.lxT = 0; p.lx = 0; sim.lumenGlow = []; sim.lumenWall = {};
    } else if (from === 'colossus') {
      p.xfT = 0; p.xf = 0; p.grap = null; p.jump = null;
    }
    settleIfNeeded(sim, p);
    Object.assign(p, { form: 'wyrm', seg: WY.SEGS, regT: 0, breath: BR.breath, bur: false, digLatch: true, pass: 0, whip: null, px: p.x, py: p.y });
    p.vx = p.vy = 0;
    layTail(sim, p);
    if (from === 'tank') { p.wxT = 1; p.wmorph = null; ev(sim, 'wyrmXf', { dir: 1, x: p.x, y: p.y }); }
    else { p.wxT = WY.XF_FROM; p.wmorph = { from, t: 0, dur: 20 }; ev(sim, 'wyrmMorph', { to: 'wyrm', from, x: p.x, y: p.y }); }
    p.wx = p.wxT / WY.XF_DUR;
  }

  function leave(sim, p) {
    p.bur = false; p.whip = null; p.wxT = 0; p.wx = 0;
    p.wmorph = { from: 'wyrm', t: 0, dur: 20 };
  }

  function toColossus(sim, p) {
    p.form = 'colossus'; p.xfT = DC.XF_DUR - 30; p.xf = p.xfT / DC.XF_DUR; p.armor = DC.ARMOR; p.armorT = 0;
    leave(sim, p);
    ev(sim, 'wyrmMorph', { to: 'colossus', x: p.x, y: p.y });
  }

  function toLumen(sim, p) {
    const n = sim.events.length;
    RY.Lumen.toggle(sim, p);
    if (p.form !== 'lumen') return;
    p.lxT = RY.LU.XF_FROM_COL; p.lx = p.lxT / RY.LU.XF_DUR;
    for (let i = n; i < sim.events.length; i++) if (sim.events[i].type === 'lumenXf') { sim.events[i].type = 'lumenMorph'; sim.events[i].to = 'lumen'; }
    leave(sim, p);
  }

  function foldBack(sim, p) {
    p.form = 'tank'; p.wxT = WY.XF_DUR - 1; p.wx = p.wxT / WY.XF_DUR; p.whip = null; p.bur = false;
    ev(sim, 'wyrmXf', { dir: -1, x: p.x, y: p.y });
  }

  function collapse(sim, p) {
    ev(sim, 'wyrmCollapse', { x: p.x, y: p.y, hull: p.hull, segs: p.segs.map((s) => ({ x: s.x, y: s.y, ang: s.ang })) });
    p.form = 'tank'; p.wxT = 0; p.wx = 0; p.bur = false; p.whip = null; p.wmorph = null; p.seg = 0;
    p.wlock = WY.LOCK; p.iframes = WY.IFRAMES; p.vx = p.vy = 0;
    settleIfNeeded(sim, p);
  }

  function loseSeg(sim, p) {
    const s = p.segs[p.seg - 1] || p;
    p.seg--; p.iframes = WY.HIT_IFRAMES;
    layout(p);
    ev(sim, 'wyrmSeg', { kind: 'lost', x: s.x, y: s.y, ang: s.ang != null ? s.ang : p.hull, seg: p.seg });
  }

  function grow(sim, p, why) {
    if (p.seg >= WY.SEGS) return;
    p.seg++; layout(p);
    const s = p.segs[p.seg - 1];
    ev(sim, 'wyrmSeg', { kind: 'grow', why, x: s.x, y: s.y, ang: s.ang, seg: p.seg });
  }

  // an incoming hit on the formed Wyrm. True = consumed.
  function hit(sim, p) {
    if (!ready(p)) return false;
    if (p.seg > 0) loseSeg(sim, p); else collapse(sim, p);
    return true;
  }

  function shellHit(sim, s) {
    const p = sim.player;
    if (s.team === 'p' || !ready(p) || p.bur || !p.alive || p.iframes > 0 || sim.invulnerable) return false;
    for (const g of p.segs) {
      if (Math.hypot(s.x - g.x, s.y - g.y) >= WY.SEG_R + 3) continue;
      s.alive = false;
      ev(sim, 'shellHit', { x: s.x, y: s.y });
      S.damageTank(sim, p, 1, 'shell');
      return true;
    }
    return false;
  }

  function nearBody(sim, p, x, y, radius) {
    if (!ready(p) || p.bur) return false;
    for (const g of p.segs) if (Math.hypot(g.x - x, g.y - y) < radius + WY.SEG_R * 0.3) return true;
    return false;
  }

  const hurt = (sim, t, dmg) => { t.iframes = 0; S.damageTank(sim, t, dmg); };
  function slay(sim, p, t, regrow) {
    hurt(sim, t, 99);
    if (regrow && !t.alive) grow(sim, p, 'kill');
  }

  // ---------- Constrict ----------
  function segInt(ax, ay, bx, by, cx, cy, dx, dy) {
    const r1x = bx - ax, r1y = by - ay, r2x = dx - cx, r2y = dy - cy, den = r1x * r2y - r1y * r2x;
    if (Math.abs(den) < 1e-9) return null;
    const t = ((cx - ax) * r2y - (cy - ay) * r2x) / den, u = ((cx - ax) * r1y - (cy - ay) * r1x) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { x: ax + r1x * t, y: ay + r1y * t };
  }
  function inPoly(poly, x, y) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }

  function findLoop(p) {
    const P = p.path, n = P.length, lim = bodyLen(p) + WY.SP * 0.5;
    if (Math.hypot(p.x - p.px, p.y - p.py) < 0.2) return null;
    let acc = 0;
    for (let i = n - 1; i >= 0; i--) {
      const ax = i === n - 1 ? p.x : P[i + 1].x, ay = i === n - 1 ? p.y : P[i + 1].y, d = Math.hypot(ax - P[i].x, ay - P[i].y);
      if (acc > lim) break;
      if (acc + d >= WY.LOOP_MIN) {
        const x = segInt(p.px, p.py, p.x, p.y, P[i].x, P[i].y, ax, ay);
        if (x) {
          const poly = [[x.x, x.y]];
          for (let j = i + 1; j < n; j++) poly.push([P[j].x, P[j].y]);
          poly.push([p.x, p.y]);
          return { x: x.x, y: x.y, poly };
        }
      }
      acc += d;
    }
    return null;
  }

  function constrict(sim, p, lp) {
    const poly = lp.poly;
    let cx = 0, cy = 0, area = 0;
    for (const q of poly) { cx += q[0]; cy += q[1]; }
    cx /= poly.length; cy /= poly.length;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) area += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
    area = Math.abs(area) / 2;
    let kills = 0, shells = 0, mines = 0, walls = 0, boss = 0;
    for (const t of foes(sim)) {
      if (!inPoly(poly, t.x, t.y)) continue;
      if (t.def.boss) { hurt(sim, t, 2); boss++; } else { slay(sim, p, t, true); if (!t.alive) kills++; }
    }
    for (const s of sim.shells) {
      if (s.alive && s.team !== 'p' && inPoly(poly, s.x, s.y)) { s.alive = false; shells++; ev(sim, 'shellDie', { x: s.x, y: s.y }); }
    }
    sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines) if (m.alive && inPoly(poly, m.x, m.y)) { m.alive = false; mines++; }
    sim.mines = sim.mines.filter((m) => m.alive);
    for (let cy2 = 1; cy2 < ROWS - 1; cy2++) for (let cx2 = 1; cx2 < COLS - 1; cx2++) {
      if (sim.grid[cy2][cx2] === TT.BREAK && inPoly(poly, (cx2 + 0.5) * CELL, (cy2 + 0.5) * CELL)) { sim.grid[cy2][cx2] = TT.FLOOR; walls++; ev(sim, 'wallBreak', { cx: cx2, cy: cy2 }); }
    }
    p.pass = WY.PASS;
    const step = Math.max(1, Math.ceil(poly.length / 90));
    ev(sim, 'wyrmConstrict', { x: cx, y: cy, area, kills, shells, mines, walls, boss, poly: poly.filter((q, i) => i % step === 0 || i === poly.length - 1).map((q) => [q[0], q[1]]) });
  }

  // nearest body segment that would close a loop if the head touched it
  function loopTarget(p) {
    if (!ready(p) || p.bur || p.pass > 0) return null;
    let best = null, bd = 80;
    for (let i = 0; i < p.segs.length; i++) {
      if ((i + 1) * WY.SP < WY.LOOP_MIN) continue;
      const g = p.segs[i], d = Math.hypot(g.x - p.x, g.y - p.y);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }

  // ---------- Burrow ----------
  function dive(sim, p) {
    p.bur = true; p.whip = null;
    ev(sim, 'wyrmDive', { x: p.x, y: p.y });
  }

  function surface(sim, p, why) {
    p.bur = false; p.cdBur = BR.redive; p.vx *= 0.3; p.vy *= 0.3;
    if (why === 'breath') p.digLatch = true;
    X.settle(sim, p);
    p.px = p.x; p.py = p.y;
    pathAdd(p); layout(p);
    erupt(sim, p, why);
  }

  function erupt(sim, p, why) {
    const E = WY.ERUPT;
    let kills = 0;
    for (const t of foes(sim)) {
      if (Math.hypot(t.x - p.x, t.y - p.y) >= E.r + t.r * 0.3) continue;
      if (t.def.boss) hurt(sim, t, E.dmg); else { slay(sim, p, t, true); if (!t.alive) kills++; }
    }
    let mines = 0;
    for (const m of sim.mines) if (m.alive && Math.hypot(m.x - p.x, m.y - p.y) < E.r) { m.alive = false; mines++; }
    sim.mines = sim.mines.filter((m) => m.alive);
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.BREAK) continue;
      if (Math.hypot((cx + 0.5) * CELL - p.x, (cy + 0.5) * CELL - p.y) < E.r + 8) { sim.grid[cy][cx] = TT.FLOOR; ev(sim, 'wallBreak', { cx, cy }); }
    }
    ev(sim, 'wyrmErupt', { x: p.x, y: p.y, radius: E.r, kills, mines, why });
  }

  function driveFree(p, dx, dy, scale) {
    const sp = p.def.speed * scale;
    p.vx += (dx * sp - p.vx) * 0.3; p.vy += (dy * sp - p.vy) * 0.3;
    if (!dx && !dy && Math.abs(p.vx) + Math.abs(p.vy) < 0.05) p.vx = p.vy = 0;
    const ox = p.x, oy = p.y;
    p.x = clamp(p.x + p.vx, CELL + p.r, WPX - CELL - p.r); p.y = clamp(p.y + p.vy, CELL + p.r, HPX - CELL - p.r);
    p.tread += Math.hypot(p.x - ox, p.y - oy);
    if (dx || dy) p.hull = S.turnToward(p.hull, Math.atan2(dy, dx), 0.17);
  }

  // ---------- body contact ----------
  function contact(sim, p) {
    for (const t of foes(sim)) {
      let hitIt = Math.hypot(t.x - p.x, t.y - p.y) < p.r + t.r + 2;
      if (!hitIt) for (const g of p.segs) if (Math.hypot(t.x - g.x, t.y - g.y) < WY.SEG_R + t.r) { hitIt = true; break; }
      if (!hitIt) { t.wyC = 0; continue; }
      if (t.def.boss) {
        if ((t.wyC = (t.wyC || 0) + 1) >= WY.CONTACT_BOSS) { t.wyC = 0; hurt(sim, t, 1); ev(sim, 'wyrmGrind', { x: t.x, y: t.y }); }
      } else {
        ev(sim, 'wyrmCrush', { x: t.x, y: t.y });
        slay(sim, p, t, true);
      }
    }
  }

  // ---------- Ember Spit ----------
  function clampTarget(sim, ax, ay) {
    const x = clamp(ax, CELL + 6, WPX - CELL - 6), y = clamp(ay, CELL + 6, HPX - CELL - 6);
    if (X.solidCell(sim, Math.floor(x / CELL), Math.floor(y / CELL))) { const f = S.nearestFree(sim, x, y); return { x: f.x, y: f.y }; }
    return { x, y };
  }

  function spit(sim, p, inp) {
    const T = clampTarget(sim, inp.ax, inp.ay), a = Math.atan2(T.y - p.y, T.x - p.x);
    p.cdSpit = SP.cd; p.recoil = 1;
    const x0 = p.x + Math.cos(a) * 22, y0 = p.y + Math.sin(a) * 22;
    sim.globs.push({ id: sim.nextId++, x0, y0, x1: T.x, y1: T.y, x: x0, y: y0, z: 0, t: 0, dur: SP.flight });
    ev(sim, 'wyrmSpit', { x: x0, y: y0, tx: T.x, ty: T.y, ang: a });
  }

  // ---------- Tail Whip ----------
  function startWhip(sim, p, inp) {
    const a0 = inp.ax != null ? Math.atan2(inp.ay - p.y, inp.ax - p.x) : p.hull;
    p.cdWhip = WH.cd;
    p.whip = { t: 0, a0, hit: new Set() };
    ev(sim, 'wyrmWhip', { x: p.x, y: p.y, a0 });
  }

  function stepWhip(sim, p) {
    const w = p.whip, k = Math.min(1, ++w.t / WH.dur);
    const rel = (x, y) => { let a = Math.atan2(y - p.y, x - p.x) - w.a0; a %= TAU; if (a < 0) a += TAU; return a / TAU; };
    for (const t of foes(sim)) {
      if (w.hit.has(t.id) || Math.hypot(t.x - p.x, t.y - p.y) >= WH.r + t.r * 0.3 || rel(t.x, t.y) > k) continue;
      w.hit.add(t.id);
      if (t.def.boss) hurt(sim, t, 1); else hurt(sim, t, 99);
      ev(sim, 'wyrmWhipHit', { x: t.x, y: t.y });
    }
    let gone = false;
    for (const s of sim.shells) {
      if (!s.alive || s.team === 'p' || Math.hypot(s.x - p.x, s.y - p.y) >= WH.r || rel(s.x, s.y) > k) continue;
      s.alive = false; gone = true; ev(sim, 'shellDie', { x: s.x, y: s.y });
    }
    if (gone) sim.shells = sim.shells.filter((s) => s.alive);
    for (const m of sim.mines) {
      if (!m.alive || m.fling || Math.hypot(m.x - p.x, m.y - p.y) >= WH.r || rel(m.x, m.y) > k) continue;
      const d = Math.hypot(m.x - p.x, m.y - p.y) || 1;
      m.fling = { vx: (m.x - p.x) / d * WH.fling, vy: (m.y - p.y) / d * WH.fling, t: 0 };
      m.age = Math.max(m.age, C.MINE.fuse - WH.fuse);
      ev(sim, 'wyrmFling', { x: m.x, y: m.y });
    }
    if (w.t >= WH.dur) p.whip = null;
  }

  // ---------- Sinkhole ----------
  function openHole(sim, p, inp) {
    const T = clampTarget(sim, inp.ax, inp.ay);
    p.cdHole = HO.cd;
    sim.holes.push({ id: sim.nextId++, x: T.x, y: T.y, t: 0, dur: HO.dur });
    ev(sim, 'wyrmHole', { x: T.x, y: T.y, radius: HO.r });
  }

  // ---------- world objects: spit globs, ember pools, sinkholes, flung mines (real ticks) ----------
  function stepObjects(sim, p) {
    for (const g of sim.globs) {
      const k = Math.min(1, ++g.t / g.dur);
      g.x = g.x0 + (g.x1 - g.x0) * k; g.y = g.y0 + (g.y1 - g.y0) * k; g.z = Math.sin(k * Math.PI) * SP.height;
      if (g.t >= g.dur) {
        g.dead = true;
        sim.pools.push({ id: sim.nextId++, x: g.x1, y: g.y1, t: 0, life: SP.life });
        while (sim.pools.length > SP.max) { const o = sim.pools.shift(); ev(sim, 'wyrmPoolOut', { x: o.x, y: o.y }); }
        ev(sim, 'wyrmSpitLand', { x: g.x1, y: g.y1, radius: SP.r });
      }
    }
    if (sim.globs.length) sim.globs = sim.globs.filter((g) => !g.dead);

    if (sim.pools.length) {
      const inside = new Set();
      for (const o of sim.pools) {
        o.t++;
        for (const t of sim.tanks) {
          if (!t.alive || t.team !== 'e' || inside.has(t.id) || Math.hypot(t.x - o.x, t.y - o.y) >= SP.r) continue;
          inside.add(t.id);
          t.emberT = (t.emberT || 0) + 1;
          if (t.def.boss) { if (t.emberT >= SP.boss) { t.emberT = 0; hurt(sim, t, 1); ev(sim, 'wyrmBurn', { x: t.x, y: t.y }); } }
          else if (t.emberT >= SP.burn) { hurt(sim, t, 99); ev(sim, 'wyrmBurn', { x: t.x, y: t.y }); }
        }
        let gone = false;
        for (const s of sim.shells) {
          if (!s.alive || s.team === 'p' || Math.hypot(s.x - o.x, s.y - o.y) >= SP.r) continue;
          s.alive = false; gone = true; ev(sim, 'shellDie', { x: s.x, y: s.y }); ev(sim, 'wyrmBurnShell', { x: s.x, y: s.y });
        }
        if (gone) sim.shells = sim.shells.filter((s) => s.alive);
      }
      for (const t of sim.tanks) if (t.emberT && !inside.has(t.id)) t.emberT = 0;
      for (let i = sim.pools.length - 1; i >= 0; i--) if (sim.pools[i].t >= sim.pools[i].life) { ev(sim, 'wyrmPoolOut', { x: sim.pools[i].x, y: sim.pools[i].y }); sim.pools.splice(i, 1); }
    }

    for (const h of sim.holes) {
      h.t++;
      const pull = (e, rr, swallow) => {
        const dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy);
        if (d >= HO.r) return 2;
        if (d < swallow) return 1;
        const f = 0.9 + 2.4 * (1 - d / HO.r);
        e.x += dx / d * Math.min(f, d); e.y += dy / d * Math.min(f, d);
        return 0;
      };
      for (const t of sim.tanks) {
        if (!t.alive || t.team !== 'e') continue;
        if (t.def.boss) {
          const d = Math.hypot(h.x - t.x, h.y - t.y);
          if (d >= HO.r) { t.holeT = 0; continue; }
          if (d > 8) { const f = 0.9 + 2.4 * (1 - d / HO.r); t.x += (h.x - t.x) / d * Math.min(f, d - 8); t.y += (h.y - t.y) / d * Math.min(f, d - 8); X.resolveWalls(sim, t); }
          if ((t.holeT = (t.holeT || 0) + 1) >= HO.boss) { t.holeT = 0; hurt(sim, t, 1); ev(sim, 'wyrmGrind', { x: t.x, y: t.y }); }
          continue;
        }
        const r = pull(t, t.r, HO.swallow);
        if (r === 0) X.resolveWalls(sim, t);
        else if (r === 1) { hurt(sim, t, 99); ev(sim, 'wyrmSwallow', { x: t.x, y: t.y }); }
      }
      let gone = false;
      for (const s of sim.shells) {
        if (!s.alive || s.team === 'p') continue;
        const r = pull(s, 3, 9);
        if (r === 1) { s.alive = false; gone = true; ev(sim, 'wyrmSwallow', { x: s.x, y: s.y, small: true }); }
      }
      if (gone) sim.shells = sim.shells.filter((s) => s.alive);
      for (const m of sim.mines) {
        if (!m.alive || m.team === 'p') continue;
        const r = pull(m, C.MINE.r, 9);
        if (r === 1) { m.alive = false; ev(sim, 'wyrmSwallow', { x: m.x, y: m.y, small: true }); }
      }
      sim.mines = sim.mines.filter((m) => m.alive);
      if (h.t >= h.dur) { h.dead = true; ev(sim, 'wyrmHoleClose', { x: h.x, y: h.y, radius: HO.r }); }
    }
    if (sim.holes.length) sim.holes = sim.holes.filter((h) => !h.dead);

    for (const m of sim.mines) {
      if (!m.fling) continue;
      const f = m.fling;
      if (f.t++ < 28 && !S.solidPx(sim, m.x + f.vx, m.y + f.vy)) { m.x += f.vx; m.y += f.vy; f.vx *= 0.93; f.vy *= 0.93; }
    }
  }

  // ---------- per-tick hooks ----------
  // runs every real tick (also on ticks the world skips), before the player update
  function tick(sim, p) {
    if (p.cdSpit > 0) p.cdSpit--;
    if (p.cdWhip > 0) p.cdWhip--;
    if (p.cdHole > 0) p.cdHole--;
    if (p.cdBur > 0) p.cdBur--;
    if (p.wlock > 0) p.wlock--;
    if (p.pass > 0) p.pass--;
    if (p.form === 'wyrm' && p.wxT < WY.XF_DUR) {
      p.wxT++;
      if (p.wxT === WY.XF_RING) {
        sim.ring = { x: p.x, y: p.y, t: 0 };
        ev(sim, 'wyrmRing', { x: p.x, y: p.y, radius: DC.RING_R });
      }
    } else if (p.form === 'tank' && p.wxT > 0) {
      p.wxT = Math.max(0, p.wxT - WY.XF_BACK);
      if (p.wxT === 0) ev(sim, 'wyrmFoldDone', { x: p.x, y: p.y });
    }
    p.wx = p.wxT / WY.XF_DUR;
    if (p.form === 'wyrm' && p.wxT > 0 && p.wxT < WY.XF_SLOW) sim.slowOn = true;
    if (p.wmorph && ++p.wmorph.t >= p.wmorph.dur) p.wmorph = null;
    if (ready(p) && p.alive) {
      p.breath = p.bur ? Math.max(0, p.breath - 1) : Math.min(BR.breath, p.breath + BR.breath / BR.refill);
      if (p.seg < WY.SEGS) { if (++p.regT >= WY.REGROW) { p.regT = 0; grow(sim, p, 'time'); } } else p.regT = 0;
    } else if (!p.bur) p.breath = BR.breath;
    stepObjects(sim, p);
  }

  // true when the Wyrm owns this tick of the player update (also starts the transformation on H)
  function pre(sim, p, inp) {
    if (p !== sim.player || sim.players.length > 1) return false;
    if (p.form === 'wyrm' || p.wxT > 0) { update(sim, p, inp); return true; }
    if (!inp.wyrm) return false;
    if (S.busy(p) || p.jump || p.grap || p.dash) return false;
    if (p.form === 'lumen' && !RY.Lumen.ready(p)) return false;
    if (p.wlock > 0) { ev(sim, 'wyrmDeny', { x: p.x, y: p.y, lock: p.wlock }); return true; }
    begin(sim, p, p.form);
    return true;
  }

  function update(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my), aim = inp.ax != null;
    const dx = l ? mx / l : 0, dy = l ? my / l : 0;
    p.px = p.x; p.py = p.y;
    if (aim) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    const anim = p.wxT < WY.XF_DUR;
    if (p.form !== 'wyrm' || anim) {
      X.drive(sim, p, dx, dy, 0.5);
      if (p.form === 'wyrm') { pathAdd(p); layout(p); }
      return;
    }
    if (!p.bur) {
      if (inp.wyrm) { foldBack(sim, p); return; }
      if (inp.xf) { toColossus(sim, p); return; }
      if (inp.lumen && RY.Lumen) { toLumen(sim, p); if (p.form !== 'wyrm') return; }
    }
    if (!inp.dig) p.digLatch = false;
    if (p.bur) {
      driveFree(p, dx, dy, WY.SPEED * BR.speed);
      if (!inp.dig) surface(sim, p, 'release');
      else if (p.breath <= 0) surface(sim, p, 'breath');
      else { pathAdd(p); layout(p); }
      return;
    }
    X.drive(sim, p, dx, dy, WY.SPEED);
    if (inp.dig && !p.digLatch && p.breath >= BR.min && p.cdBur <= 0) { dive(sim, p); pathAdd(p); layout(p); return; }
    const lp = p.pass <= 0 ? findLoop(p) : null;
    pathAdd(p); layout(p);
    if (lp) constrict(sim, p, lp);
    contact(sim, p);
    if (p.whip) stepWhip(sim, p);
    if (aim && inp.fire && p.cdSpit <= 0) spit(sim, p, inp);
    if (inp.tele && p.cdWhip <= 0 && !p.whip) startWhip(sim, p, inp);
    if (aim && inp.grapple && p.cdHole <= 0) openHole(sim, p, inp);
  }

  const howto = {
    title: "DIRECTOR'S CUT  -  H: the Wyrm",
    lines: [
      ['Passive', 'Constrict: cross your own body to snap the loop shut'],
      ['Hold Space', 'Burrow: untouchable, under walls, +40% speed; erupts on surfacing'],
      ['Click', 'Ember Spit: arcing glob, burning pool for 4 s'],
      ['Right-click', 'Tail Whip: 360 deg sweep, clears shells, flings mines'],
      ['Shift / E', 'Sinkhole: drags and swallows enemies at the cursor'],
      ['', 'Health is 8 body segments: a hit removes the last, one regrows every 3 s and per kill.'],
      ['', 'Touching the body crushes tanks. Head only and a hit folds you back (6 s lockout).']
    ]
  };

  RY.Wyrm = { init, tick, update, pre, hit, shellHit, nearBody, ready, owns, walk, loopTarget, findLoop, howto };
})();
