(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TAU = Math.PI * 2;
  const E3 = RY.E3, N = E3.NEEDLE, BD = E3.BINDER, MS = E3.MASON, ML = E3.MOLE, TW = E3.TWINE;
  const E2 = RY.Enemies2, S = () => RY.Sim, AI = () => RY.AI;
  const TYPES = ['needle', 'binder', 'mason', 'mole', 'twine'], OWN = new Set(TYPES);
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lv = (t) => clamp(t.level || 1, 1, 3) - 1;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const players = (sim) => sim.players || [sim.player];
  const byId = (sim, id) => { if (!id) return null; for (const t of sim.tanks) if (t.id === id) return t; return null; };
  const cellOf = (v) => Math.floor(v / CELL);

  function segDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    const k = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
    return Math.hypot(ax + dx * k - px, ay + dy * k - py);
  }
  function segCross(ax, ay, bx, by, cx, cy, dx, dy) {
    const r = (bx - ax) * (dy - cy) - (by - ay) * (dx - cx);
    if (Math.abs(r) < 1e-9) return false;
    const u = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / r, v = ((cx - ax) * (by - ay) - (cy - ay) * (bx - ax)) / r;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1;
  }

  // the five types keep their run state here; it belongs to the grid it was built on (an expedition room change drops it)
  function state(sim) {
    let st = sim.e3;
    if (!st) st = sim.e3 = { wrecks: [], blocks: [], grid: sim.grid, keys: new Set() };
    if (st.grid !== sim.grid) { st.grid = sim.grid; st.wrecks.length = 0; st.blocks.length = 0; }
    return st;
  }

  // ---------- levels and init (composed onto Enemies2) ----------
  const UP = {
    needle: (d, l) => { d.ric = l === 2 ? 1 : 0; },
    binder: (d) => { d.shellSpeed = 0; }
  };
  const defFor0 = E2.defFor;
  E2.defFor = function (type, lvl) {
    const d = defFor0(type, lvl);
    if (UP[type] && !d.e3up) { d.e3up = true; UP[type](d, lvl - 1); }
    return d;
  };

  function init(sim, t) {
    state(sim);
    t.e3k = TYPES.indexOf(t.type) + 1;
    switch (t.type) {
      case 'needle': t.nd = { st: 'seek', k: 0, p: 0, a: t.turret, want: t.turret, goal: null, los: false, losT: 0, retry: 0, flash: 0, relocT: 0, pickT: 0, vx: 0, vy: 0, bank: false, bankT: 0, scanT: 0 }; break;
      case 'binder': t.bd = { left: BD.revives[lv(t)], w: 0, chan: false, k: 0, p: 0, spot: null, spotT: 0 }; break;
      case 'mason': t.ms = { cd: MS.first, tryT: 0 }; break;
      case 'mole': t.ml = { st: 'up', k: 0, p: 0, spot: null, pickT: 0, fired: 0 }; t.under = false; break;
      case 'twine': t.tw = { mate: 0, lead: true, spawned: false, solo: false, slack: false, live: false, losT: 0, berserk: false, ph: 0, frame: null, frameT: 0, goal: null, goalT: 0 }; break;
      default: break;
    }
  }
  const init0 = E2.init;
  E2.init = function (sim, t) { init0(sim, t); if (OWN.has(t.type)) init(sim, t); };

  // ---------- Needle ----------
  function vantage(sim, t, p, away) {
    let best = null, bs = 1e9;
    for (let i = 0; i < N.spots; i++) {
      const cx = 1 + ((sim.rng() * (COLS - 2)) | 0), cy = 1 + ((sim.rng() * (ROWS - 2)) | 0);
      if (S().blockCell(sim, cx, cy)) continue;
      const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL, d = Math.hypot(x - p.x, y - p.y), travel = Math.hypot(x - t.x, y - t.y);
      let sc = (d < N.keep[0] ? N.keep[0] - d : d > N.keep[1] ? d - N.keep[1] : 0) * 2 + travel * 0.4 + (away && travel < 120 ? 400 : 0);
      if (sc >= bs) continue;
      if (!S().lineClear(sim, x, y, p.x, p.y)) sc += 600;
      if (sc < bs) { bs = sc; best = { x, y }; }
    }
    return best || { x: t.x, y: t.y };
  }
  function leadAngle(t, n, p) {
    const T = (dist(t, p) / t.def.shellSpeed) * N.lead;
    return Math.atan2(p.y + n.vy * T - t.y, p.x + n.vx * T - t.x);
  }
  // the bank line nearest the last one that still ends on the target, or null when the target has left it
  function bankTrack(sim, t, p, a0) {
    let best = null, bs = 1e9;
    for (let i = -4; i <= 4; i++) {
      const a = a0 + i * 0.025, r = S().rayCast(sim, t, a, t.def.ric, 0, p);
      if (r.bounces < 1 || (r.hit !== p && r.closest > p.r + 4)) continue;
      const sc = Math.abs(i) + (r.hit === p ? 0 : 3);
      if (sc < bs) { bs = sc; best = a; }
    }
    return best;
  }
  function needleCharge(sim, t, bank, ang) {
    const n = t.nd;
    Object.assign(n, { st: 'charge', k: 0, p: 0, a: t.turret, want: ang, bank, bankT: N.bankEvery });
    sim.events.push({ type: 'e3needleCharge', id: t.id, x: t.x, y: t.y, dur: N.charge[lv(t)] / 60 });
  }
  function needleCancel(sim, t) {
    const n = t.nd;
    Object.assign(n, { st: 'seek', k: 0, p: 0, retry: N.retry, bank: false });
    sim.events.push({ type: 'e3needleCancel', id: t.id, x: t.x, y: t.y });
  }
  function needleShot(sim, t) {
    const n = t.nd, d = t.def, a = n.a, reach = t.r + 10;
    let x = t.x + Math.cos(a) * reach, y = t.y + Math.sin(a) * reach;
    if (S().solidPx(sim, x, y)) { x = t.x; y = t.y; }
    S().spawnShell(sim, { x, y, ang: a, speed: d.shellSpeed, ric: d.ric, owner: t.id, team: t.team, kind: 'needle', x2: { rad: N.rad, hard: t.level > 1 } });
    t.cool = d.cooldown; t.recoil = 1;
    sim.events.push({ type: 'fire', id: t.id, team: t.team, kind: 'needle', x, y, ang: a });
    Object.assign(n, { st: 'reloc', k: 0, p: 0, flash: N.flash, relocT: N.reloc, bank: false, pickT: 45 });
    n.goal = vantage(sim, t, AI().target(sim, t), true);
    t.ai.path = null;
  }
  function needleTick(sim, t, fk) {
    const n = t.nd, p = AI().target(sim, t), L = lv(t);
    if (n.pickT > 0) n.pickT -= fk;
    if (n.flash > 0) n.flash -= fk;
    if (n.retry > 0) n.retry -= fk;
    if ((n.losT -= fk) <= 0) { n.losT = N.losEvery; n.los = p.alive && S().lineClear(sim, t.x, t.y, p.x, p.y); }
    n.vx += (p.vx - n.vx) * 0.1 * fk; n.vy += (p.vy - n.vy) * 0.1 * fk;
    if (n.st === 'reloc') {
      if ((n.relocT -= fk) <= 0 || (n.goal && Math.hypot(n.goal.x - t.x, n.goal.y - t.y) < 10)) n.st = 'seek';
      return;
    }
    if (n.st === 'seek') {
      if (!p.alive || t.cool > 0 || t.grace > 0 || t.frozen || n.retry > 0 || dist(t, p) > N.reach || S().liveShells(sim, t) >= t.def.maxShells) return;
      if (n.los) { const a = leadAngle(t, n, p); if (Math.abs(wrap(a - t.turret)) < 0.15) needleCharge(sim, t, false, a); }
      else if (t.def.ric > 0 && (n.scanT -= fk) <= 0) {
        n.scanT = N.bankScan;
        const sol = AI().scanBank(sim, t, t.def.ric, p);
        if (sol && sol.bounces > 0) needleCharge(sim, t, true, sol.ang);
      }
      return;
    }
    if (!p.alive || t.frozen) { needleCancel(sim, t); return; }
    if (n.bank) {
      if ((n.bankT -= fk) <= 0) { n.bankT = N.bankEvery; const a = bankTrack(sim, t, p, n.want); if (a == null) { needleCancel(sim, t); return; } n.want = a; }
    } else {
      if (!n.los) { needleCancel(sim, t); return; }
      n.want = leadAngle(t, n, p);
    }
    n.a += clamp(wrap(n.want - n.a) * N.ease * fk, -N.turn * fk, N.turn * fk);
    t.turret = n.a;
    n.k += fk; n.p = Math.min(1, n.k / N.charge[L]);
    if (n.k >= N.charge[L]) needleShot(sim, t);
  }
  function needleAdj(sim, t, cmd) {
    const n = t.nd, p = AI().target(sim, t);
    cmd.e2 = true; cmd.fire = false;
    if (!p.alive) return;
    if (n.st === 'charge') { cmd.mx = 0; cmd.my = 0; cmd.aim = n.a; return; }
    const d = dist(t, p);
    if (!n.goal || (n.st === 'seek' && n.pickT <= 0 && (d < N.keep[0] * 0.8 || !n.los))) { n.goal = vantage(sim, t, p, false); n.pickT = 45; t.ai.path = null; }
    if (Math.hypot(n.goal.x - t.x, n.goal.y - t.y) > 8) AI().follow(sim, t, n.goal.x, n.goal.y, cmd, 1);
    else { cmd.mx = 0; cmd.my = 0; }
    if (t.ai.dodgeOn) { const v = AI().dodgeVec(sim, t); if (v) { cmd.mx = v.x; cmd.my = v.y; cmd.speed = 1; } }
    cmd.aim = Math.atan2(p.y - t.y, p.x - t.x);
  }
  // the shell's path from the muzzle along `ang`, with the Needle's ricochets, to a wall end or the first tank: [x0, y0, x1, y1, ...]
  function aimPath(sim, t, ang, ric) {
    const STEP = 4, pts = [];
    let dx = Math.cos(ang) * STEP, dy = Math.sin(ang) * STEP, x = t.x + Math.cos(ang) * (t.r + 10), y = t.y + Math.sin(ang) * (t.r + 10), b = 0;
    pts.push(x, y);
    for (let len = 0; len < N.reach;) {
      const nx = x + dx, ny = y + dy;
      if (S().solidPx(sim, nx, ny)) {
        pts.push(x, y);
        if (b >= ric) return pts;
        const sx = S().solidPx(sim, nx, y), sy = S().solidPx(sim, x, ny);
        if (sx && !sy) dx = -dx; else if (sy && !sx) dy = -dy; else { dx = -dx; dy = -dy; }
        b++; continue;
      }
      x = nx; y = ny; len += STEP;
      for (const o of sim.tanks) if (o.alive && o !== t && !o.under && (x - o.x) * (x - o.x) + (y - o.y) * (y - o.y) < o.r * o.r) { pts.push(x, y); return pts; }
    }
    pts.push(x, y);
    return pts;
  }

  // ---------- Binder ----------
  const revivable = (t) => t.team === 'e' && !t.def.boss && !t.def.expBoss && t.type !== 'mite' && t.type !== 'binder' && !t.clone;
  const wreckOf = (sim, id) => (sim.e3 && id ? sim.e3.wrecks.find((w) => w.id === id) : null) || null;
  function claim(sim, t) {
    const b = t.bd, cur = wreckOf(sim, b.w);
    if (cur) return cur;
    b.w = 0;
    let best = null, bd = 1e12;
    for (const w of sim.e3.wrecks) {
      if (w.by && w.by !== t.id) continue;
      const d = Math.hypot(w.x - t.x, w.y - t.y);
      if (d < bd) { bd = d; best = w; }
    }
    if (best) { best.by = t.id; b.w = best.id; }
    return best;
  }
  function hideSpot(sim, t, p) {
    let ally = null, ad = 1e12;
    for (const o of sim.tanks) {
      if (!o.alive || o.team !== 'e' || o === t || o.type === 'binder' || o.under) continue;
      const d = dist(o, t);
      if (d < ad) { ad = d; ally = o; }
    }
    if (ally && p.alive) {
      const d = dist(ally, p) || 1, k = ally.r + t.r + BD.cover, x = ally.x + ((ally.x - p.x) / d) * k, y = ally.y + ((ally.y - p.y) / d) * k;
      if (!S().blockCell(sim, cellOf(x), cellOf(y))) return { x, y };
    }
    let best = null, bs = -1e9;
    for (let i = 0; i < 10; i++) {
      const cx = 1 + ((sim.rng() * (COLS - 2)) | 0), cy = 1 + ((sim.rng() * (ROWS - 2)) | 0);
      if (S().blockCell(sim, cx, cy)) continue;
      const x = (cx + 0.5) * CELL, y = (cy + 0.5) * CELL, sc = Math.min(500, Math.hypot(x - p.x, y - p.y)) - Math.hypot(x - t.x, y - t.y) * 0.3 + (S().lineClear(sim, x, y, p.x, p.y) ? 0 : 400);
      if (sc > bs) { bs = sc; best = { x, y }; }
    }
    return best;
  }
  function binderAdj(sim, t, cmd) {
    const b = t.bd, p = AI().target(sim, t);
    cmd.e2 = true; cmd.fire = false;
    const w = b.left > 0 ? claim(sim, t) : null;
    if (b.chan) { cmd.mx = 0; cmd.my = 0; if (w) cmd.aim = Math.atan2(w.y - t.y, w.x - t.x); return; }
    let goal = null;
    if (w) {
      const d = p.alive ? Math.hypot(w.x - p.x, w.y - p.y) || 1 : 1, ux = p.alive ? (w.x - p.x) / d : 0, uy = p.alive ? (w.y - p.y) / d : 0;
      goal = { x: w.x + ux * BD.reach * 0.8, y: w.y + uy * BD.reach * 0.8 };
      if (S().blockCell(sim, cellOf(goal.x), cellOf(goal.y))) goal = { x: w.x, y: w.y };
    } else {
      if (!b.spot || b.spotT <= 0) { b.spot = p.alive ? hideSpot(sim, t, p) : null; b.spotT = BD.hide; }
      goal = b.spot;
    }
    if (goal && Math.hypot(goal.x - t.x, goal.y - t.y) > (w ? 6 : 12)) AI().follow(sim, t, goal.x, goal.y, cmd, 1);
    else { cmd.mx = 0; cmd.my = 0; }
    if (!w && t.ai.dodgeOn) { const v = AI().dodgeVec(sim, t); if (v) { cmd.mx = v.x; cmd.my = v.y; cmd.speed = 1; } }
    cmd.aim = w ? Math.atan2(w.y - t.y, w.x - t.x) : p.alive ? Math.atan2(p.y - t.y, p.x - t.x) : t.turret;
  }
  function glueBreak(sim, t) {
    const b = t.bd;
    if (b.chan) sim.events.push({ type: 'e3glueBreak', id: t.id, x: t.x, y: t.y });
    b.chan = false; b.k = 0; b.p = 0;
  }
  function revive(sim, w, binder) {
    const st = sim.e3, x = w.t, b = binder.bd;
    st.wrecks.splice(st.wrecks.indexOf(w), 1);
    b.chan = false; b.k = 0; b.p = 0; b.w = 0; b.left--;
    let px = w.x, py = w.y;
    if (S().blockCell(sim, cellOf(px), cellOf(py))) { const f = S().nearestFree(sim, px, py); px = f.x; py = f.y; }
    Object.assign(x, { alive: true, hp: 1, glued: (x.glued || 0) + 1, x: px, y: py, vx: 0, vy: 0, hull: w.hull, turret: w.turret, grace: 30, iframes: 0, recoil: 0, frozen: false, ai: {}, cmd: null, mineCool: 0, e3gone: false });
    x.cool = Math.round(x.def.cooldown * 0.5);
    delete x.heat; delete x.burnT; delete x.stk;
    if (x.def.e2) E2.init(sim, x);
    if (x.type === 'twine') { x.tw.spawned = true; x.tw.solo = true; berserk(x); }
    S().resolveWalls(sim, x);
    if (!sim.tanks.includes(x)) sim.tanks.push(x);
    sim.events.push({ type: 'e3revive', id: x.id, by: binder.id, x: x.x, y: x.y, tankType: x.type });
  }
  function binderTick(sim, t, fk) {
    const b = t.bd;
    if (b.spotT > 0) b.spotT -= fk;
    const w = wreckOf(sim, b.w);
    if (!w) { b.w = 0; if (b.chan) glueBreak(sim, t); return; }
    if (b.chan) {
      if (t.frozen || dist(t, w) > BD.reach + 22) { glueBreak(sim, t); return; }
      b.k += fk; b.p = Math.min(1, b.k / BD.channel[lv(t)]);
      if (b.k >= BD.channel[lv(t)]) revive(sim, w, t);
      return;
    }
    if (b.left > 0 && !t.frozen && t.grace <= 0 && dist(t, w) <= BD.reach + 12) {
      b.chan = true; b.k = 0; b.p = 0;
      sim.events.push({ type: 'e3glueStart', id: t.id, w: w.id, x: w.x, y: w.y });
    }
  }

  // ---------- Mason ----------
  function boxDist(px, py, cx, cy) {
    const x0 = cx * CELL, y0 = cy * CELL;
    return Math.hypot(px - clamp(px, x0, x0 + CELL), py - clamp(py, y0, y0 + CELL));
  }
  function okCell(sim, cx, cy) {
    if (cx < 1 || cy < 1 || cx > COLS - 2 || cy > ROWS - 2 || S().tileAt(sim, cx, cy) !== TT.FLOOR || S().blockCell(sim, cx, cy)) return false;
    for (const o of sim.tanks) if (o.alive && boxDist(o.x, o.y, cx, cy) < o.r + 8) return false;
    for (const m of sim.mines) if (m.alive && boxDist(m.x, m.y, cx, cy) < C.MINE.r + 6) return false;
    for (const l of sim.lobs || []) if (boxDist(l.tx, l.ty, cx, cy) < 14 || (l.bx != null && boxDist(l.bx, l.by, cx, cy) < 14)) return false;
    for (const m of sim.mortars) if (m.alive && boxDist(m.tx, m.ty, cx, cy) < 8) return false;
    for (const s of sim.shells) if (s.alive && boxDist(s.x, s.y, cx, cy) < 6) return false;
    for (const w of sim.e3.wrecks) if (boxDist(w.x, w.y, cx, cy) < 16) return false;
    return true;
  }
  // floor reachable from every living player over 4-neighbours; breakables count as passable, Mason blocks and `extra` do not
  function reachCount(sim, extra) {
    const blk = new Uint8Array(COLS * ROWS), seen = new Uint8Array(COLS * ROWS), q = [];
    for (const b of sim.e3.blocks) blk[b.cy * COLS + b.cx] = 1;
    for (const [cx, cy] of extra) blk[cy * COLS + cx] = 1;
    const pass = (cx, cy) => {
      if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS || blk[cy * COLS + cx]) return false;
      const v = S().tileAt(sim, cx, cy);
      return v === TT.BREAK || (v === TT.FLOOR && !S().blockCell(sim, cx, cy));
    };
    for (const p of players(sim)) {
      if (!p || !p.alive) continue;
      const k = cellOf(p.y) * COLS + cellOf(p.x);
      if (!seen[k]) { seen[k] = 1; q.push(k); }
    }
    let n = 0;
    for (let h = 0; h < q.length; h++) {
      const k = q[h], cx = k % COLS, cy = (k / COLS) | 0;
      n++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, nk = ny * COLS + nx;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || seen[nk] || !pass(nx, ny)) continue;
        seen[nk] = 1; q.push(nk);
      }
    }
    return { n, seen };
  }
  // a placement may only remove its own cells from what the players can reach
  function keepsPaths(sim, cells, base) {
    const after = reachCount(sim, cells);
    let own = 0;
    for (const [cx, cy] of cells) if (base.seen[cy * COLS + cx]) own++;
    if (after.n !== base.n - own) return false;
    for (const o of sim.tanks) if (o.alive && o.team === 'e' && base.seen[cellOf(o.y) * COLS + cellOf(o.x)] && !after.seen[cellOf(o.y) * COLS + cellOf(o.x)]) return false;
    return true;
  }
  // cells on the player's line of fire to the Mason or an ally, then cells across the player's lane
  function masonCandidates(sim, t, p) {
    const out = [], seen = new Set();
    const push = (x, y, ux, uy) => {
      const cx = cellOf(x), cy = cellOf(y), k = cy * COLS + cx;
      if (seen.has(k)) return;
      seen.add(k);
      out.push(Math.abs(uy) > Math.abs(ux) ? { cx, cy, px: 1, py: 0 } : { cx, cy, px: 0, py: 1 });
    };
    const hs = sim.tanks.filter((h) => h.alive && h.team === 'e' && !h.under).sort((a, b) => (a === t ? -1 : b === t ? 1 : dist(a, p) - dist(b, p))).slice(0, 3);
    for (const h of hs) {
      const d = dist(h, p);
      if (d < 150 || !S().lineClear(sim, p.x, p.y, h.x, h.y)) continue;
      const ux = (h.x - p.x) / d, uy = (h.y - p.y) / d;
      for (const f of [0.55, 0.4, 0.7]) { const s = clamp(d * f, 70, d - 60); push(p.x + ux * s, p.y + uy * s, ux, uy); }
    }
    const v = Math.hypot(p.vx, p.vy);
    if (v > 1) for (const s of [100, 140]) push(p.x + (p.vx / v) * s, p.y + (p.vy / v) * s, p.vx, p.vy);
    return out;
  }
  function lay(sim, t) {
    const st = sim.e3, L = lv(t), own = st.blocks.filter((b) => b.owner === t.id).length, room = MS.cap - own;
    if (room <= 0) return false;
    const want = Math.min(room, MS.cells[L]);
    let base = null;
    const ps = players(sim).filter((p) => p && p.alive).sort((a, b) => dist(a, t) - dist(b, t));
    for (const p of ps) {
      for (const c of masonCandidates(sim, t, p)) {
        if (!okCell(sim, c.cx, c.cy)) continue;
        const cells = [[c.cx, c.cy]];
        if (want > 1) {
          if (okCell(sim, c.cx + c.px, c.cy + c.py)) cells.push([c.cx + c.px, c.cy + c.py]);
          else if (okCell(sim, c.cx - c.px, c.cy - c.py)) cells.push([c.cx - c.px, c.cy - c.py]);
        }
        base = base || reachCount(sim, []);
        if (!keepsPaths(sim, cells, base)) {
          if (cells.length < 2) continue;
          cells.pop();
          if (!keepsPaths(sim, cells, base)) continue;
        }
        for (const [cx, cy] of cells) {
          sim.grid[cy][cx] = TT.BREAK;
          st.blocks.push({ id: sim.nextId++, cx, cy, hp: MS.hits[L], max: MS.hits[L], age: 0, life: MS.life, owner: t.id });
        }
        t.recoil = 1;
        sim.events.push({ type: 'e3block', id: t.id, x: t.x, y: t.y, cx: cells[0][0], cy: cells[0][1], n: cells.length, cx2: cells.length > 1 ? cells[1][0] : -1, cy2: cells.length > 1 ? cells[1][1] : -1 });
        return true;
      }
    }
    return false;
  }
  function masonTick(sim, t, fk) {
    const m = t.ms;
    if (m.cd > 0) m.cd -= fk;
    if ((m.tryT -= fk) > 0 || m.cd > 0 || t.grace > 0 || t.frozen) return;
    m.tryT = MS.every;
    if (lay(sim, t)) m.cd = MS.cd[lv(t)];
  }
  function shellWall(sim, s, nx, ny) {
    const st = sim.e3, cx = cellOf(nx), cy = cellOf(ny), i = st.blocks.findIndex((b) => b.cx === cx && b.cy === cy);
    if (i < 0) return false;
    const b = st.blocks[i];
    if (--b.hp <= 0) {
      st.blocks.splice(i, 1);
      if (sim.grid[cy][cx] === TT.BREAK) sim.grid[cy][cx] = TT.FLOOR;
      sim.events.push({ type: 'e3blockBreak', cx, cy, x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL, by: s.owner });
    } else sim.events.push({ type: 'e3blockHit', cx, cy, x: s.x, y: s.y, hp: b.hp, by: s.owner });
    if (s.echo) return false;
    s.alive = false;
    sim.events.push({ type: 'shellDie', x: s.x, y: s.y });
    if (s.burst) RY.Survival.burst(sim, s);
    if (s.k2) E2.shellEnd(sim, s);
    return true;
  }

  // ---------- Mole ----------
  function moleSpot(sim, t, p) {
    const v = Math.hypot(p.vx, p.vy), h = v > 0.5 ? Math.atan2(p.vy, p.vx) : p.hull || 0, R = ML.ring[lv(t)];
    const fits = (x, y) => {
      if (x < CELL + t.r || y < CELL + t.r || x > (COLS - 1) * CELL - t.r || y > (ROWS - 1) * CELL - t.r) return false;
      for (const [ox, oy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) if (S().blockCell(sim, cellOf(x + ox * t.r), cellOf(y + oy * t.r))) return false;
      for (const o of sim.tanks) if (o.alive && o !== t && Math.hypot(o.x - x, o.y - y) < o.r + t.r + 8) return false;
      return S().lineClear(sim, x, y, p.x, p.y);
    };
    for (const a of [Math.PI, Math.PI - 0.7, Math.PI + 0.7, Math.PI / 2, -Math.PI / 2, Math.PI - 1.4, Math.PI + 1.4]) {
      const d = R[0] + sim.rng() * (R[1] - R[0]), x = p.x + Math.cos(h + a) * d, y = p.y + Math.sin(h + a) * d;
      if (fits(x, y)) return { x, y };
    }
    for (let i = 0; i < 12; i++) {
      const a = sim.rng() * TAU, d = R[0] + sim.rng() * 140, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
      if (fits(x, y)) return { x, y };
    }
    return null;
  }
  function moleVolley(sim, t, p, n) {
    const d = t.def, base = Math.atan2(p.y - t.y, p.x - t.x) + (sim.rng() * 2 - 1) * d.aimErr, reach = t.r + 8;
    t.turret = base;
    let shot = 0;
    for (let i = 0; i < n; i++) {
      if (S().liveShells(sim, t) >= d.maxShells) break;
      const a = base + (n > 1 ? (i - (n - 1) / 2) * ML.spread : 0);
      let x = t.x + Math.cos(a) * reach, y = t.y + Math.sin(a) * reach;
      if (S().solidPx(sim, x, y)) { x = t.x; y = t.y; }
      S().spawnShell(sim, { x, y, ang: a, speed: d.shellSpeed, ric: d.ric, owner: t.id, team: t.team, kind: d.fireKind, x2: t.level > 1 ? { hard: true } : null });
      shot++;
    }
    if (!shot) return;
    t.recoil = 1;
    sim.events.push({ type: 'fire', id: t.id, team: t.team, kind: d.fireKind, x: t.x + Math.cos(base) * reach, y: t.y + Math.sin(base) * reach, ang: base, n: shot });
  }
  function moleTick(sim, t, fk) {
    const m = t.ml, p = AI().target(sim, t), L = lv(t);
    if (t.frozen) return;
    if (m.st === 'down') {
      t.under = true; delete t.heat; delete t.burnT;
      m.k += fk;
      if (p.alive && ((m.pickT -= fk) <= 0 || !m.spot)) { m.pickT = ML.repick; m.spot = moleSpot(sim, t, p) || m.spot; }
      const at = m.spot && Math.hypot(m.spot.x - t.x, m.spot.y - t.y) < 10, stuck = m.k >= ML.down[L] + ML.stuck && !S().blockCell(sim, cellOf(t.x), cellOf(t.y));
      if (m.k >= ML.down[L] && (at || stuck) && p.alive) {
        m.st = 'tele'; m.k = 0; m.p = 0;
        sim.events.push({ type: 'e3moleBulge', id: t.id, x: t.x, y: t.y, dur: ML.tele / 60 });
      }
      return;
    }
    if (m.st === 'tele') {
      m.k += fk; m.p = Math.min(1, m.k / ML.tele);
      if (m.k < ML.tele) return;
      t.under = false; m.st = 'up'; m.k = 0; m.p = 0; m.fired = 0;
      if (p.alive) t.turret = t.hull = Math.atan2(p.y - t.y, p.x - t.x);
      sim.events.push({ type: 'e3molePop', id: t.id, x: t.x, y: t.y });
      return;
    }
    if (m.st === 'up') {
      m.k += fk;
      if (m.fired < ML.volleys && m.k >= ML.first + m.fired * ML.gap && t.grace <= 0 && p.alive) {
        if (S().lineClear(sim, t.x, t.y, p.x, p.y)) moleVolley(sim, t, p, m.fired === 0 ? ML.fan[L] : 1);
        m.fired++;
      }
      if (m.k >= ML.up && t.grace <= 0) { m.st = 'sink'; m.k = 0; m.p = 0; sim.events.push({ type: 'e3moleSink', id: t.id, x: t.x, y: t.y }); }
      return;
    }
    m.k += fk; m.p = Math.min(1, m.k / ML.sink);
    if (m.k >= ML.sink) { m.st = 'down'; m.k = 0; m.p = 0; m.spot = null; t.under = true; t.ai.path = null; }
  }
  function moleAdj(sim, t, cmd) {
    const m = t.ml, p = AI().target(sim, t);
    cmd.e2 = true; cmd.fire = false; cmd.mine = false; cmd.mx = 0; cmd.my = 0;
    if (m.st === 'down' && m.spot) {
      if (Math.hypot(m.spot.x - t.x, m.spot.y - t.y) > 6) AI().follow(sim, t, m.spot.x, m.spot.y, cmd, ML.dig / t.def.speed);
      else { cmd.mx = 0; cmd.my = 0; }
    }
    cmd.aim = p.alive && m.st !== 'down' ? Math.atan2(p.y - t.y, p.x - t.x) : t.turret;
  }

  // ---------- Twine ----------
  const rage = new Map();
  function berserk(t) {
    const R = TW.rage, d0 = t.def;
    t.tw.berserk = true;
    if (!rage.has(d0)) rage.set(d0, Object.assign({}, d0, { speed: d0.speed * R.speed, cooldown: Math.round(d0.cooldown * R.reload), maxShells: R.shells, keep: R.keep, dodge: Math.min(0.9, d0.dodge + 0.2), berserk: true }));
    t.def = rage.get(d0);
    t.ai.path = null;
  }
  function spawnMate(sim, t) {
    const p = AI().target(sim, t), a = Math.atan2(p.y - t.y, p.x - t.x) + Math.PI / 2, L = TW.len[lv(t)];
    let spot = null;
    for (const off of [0.5 * L, 0.35 * L, 0.2 * L, t.r * 2 + 6]) {
      for (const sg of [1, -1]) {
        const x = t.x + Math.cos(a) * off * sg, y = t.y + Math.sin(a) * off * sg;
        if (x < CELL || y < CELL || x > (COLS - 1) * CELL || y > (ROWS - 1) * CELL || S().blockCell(sim, cellOf(x), cellOf(y)) || !S().lineClear(sim, t.x, t.y, x, y)) continue;
        spot = { x, y }; break;
      }
      if (spot) break;
    }
    if (!spot) spot = { x: t.x + 1, y: t.y };
    const m = S().addTank(sim, 'twine', spot.x, spot.y, t.team, t.level);
    Object.assign(m, { hull: t.hull, turret: t.turret, grace: t.grace, frozen: t.frozen, iframes: t.iframes });
    if (t.rise != null) m.rise = t.rise;
    Object.assign(m.tw, { lead: false, spawned: true, mate: t.id });
    t.tw.mate = m.id;
    S().resolveWalls(sim, m);
  }
  function nearestPlayer(sim, x, y) {
    let best = null, bd = 1e12;
    for (const p of players(sim)) { if (!p || !p.alive) continue; const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  function frame(sim, t, m) {
    const w = t.tw, mx = (t.x + m.x) / 2, my = (t.y + m.y) / 2, p = nearestPlayer(sim, mx, my);
    let nx = 0, ny = -1;
    if (p) { const d = Math.hypot(mx - p.x, my - p.y); if (d > 1) { nx = (mx - p.x) / d; ny = (my - p.y) / d; } }
    w.frame = { nx, ny, ux: -ny, uy: nx }; w.ph = 0; w.frameT = TW.pass;
  }
  function pairStep(sim, t, m, fk) {
    const w = t.tw, L = TW.len[lv(t)];
    const dx = m.x - t.x, dy = m.y - t.y, d = Math.hypot(dx, dy);
    if (d > L) {
      const wa = t.frozen ? 0 : 1, wb = m.frozen ? 0 : 1;
      if (wa + wb) {
        const o = (d - L) / (wa + wb) / d;
        t.x += dx * o * wa; t.y += dy * o * wa; m.x -= dx * o * wb; m.y -= dy * o * wb;
        S().resolveWalls(sim, t); S().resolveWalls(sim, m);
      }
    }
    if ((w.losT -= fk) <= 0) { w.losT = TW.losEvery; w.slack = !S().lineClear(sim, t.x, t.y, m.x, m.y); }
    w.live = !w.slack && t.grace <= 0 && m.grace <= 0 && !(t.rise < 1) && !(m.rise < 1);
    m.tw.slack = w.slack; m.tw.live = w.live;
    if (!w.frame || (w.frameT -= fk) <= 0) frame(sim, t, m);
    w.ph += (Math.PI / TW.pass) * fk;
    if (!w.live) return;
    for (const p of players(sim)) {
      if (!p || !p.alive || (p.e3wcd || 0) > 0 || S().untouchable(p) || S().busy(p)) continue;
      if (segDist(p.x, p.y, t.x, t.y, m.x, m.y) >= p.r + TW.pad) continue;
      p.e3wcd = TW.hitCd;
      sim.cause = t.id; sim.via = { k: 'wire' };
      sim.events.push({ type: 'e3wireHit', id: t.id, x: p.x, y: p.y });
      S().damageTank(sim, p, 1, 'wire');
    }
    if (TW.cut[lv(t)]) {
      for (const s of sim.shells) {
        if (!s.alive || s.team !== 'p' || !segCross(s.x, s.y, s.x + s.vx, s.y + s.vy, t.x, t.y, m.x, m.y)) continue;
        s.alive = false;
        sim.events.push({ type: 'e3wireCut', id: t.id, x: s.x, y: s.y });
      }
    }
  }
  function twineTick(sim, t, fk) {
    const w = t.tw;
    if (w.lead && !w.spawned) { w.spawned = true; spawnMate(sim, t); }
    if (w.goalT > 0) w.goalT -= fk;
    const m = byId(sim, w.mate);
    if (w.mate && (!m || !m.alive)) {
      w.mate = 0; w.solo = true; w.slack = false; w.live = false; berserk(t);
      sim.events.push({ type: 'e3snap', id: t.id, x: t.x, y: t.y, ox: m ? m.x : t.x, oy: m ? m.y : t.y });
      return;
    }
    if (m && w.lead) pairStep(sim, t, m, fk);
  }
  function twineAdj(sim, t, cmd) {
    const w = t.tw;
    cmd.e2 = true;
    if (!w.mate) return;
    const lead = w.lead ? t : byId(sim, w.mate), mate = w.lead ? byId(sim, w.mate) : t;
    if (!lead || !mate || !lead.tw.frame) return;
    if (!w.goal || w.goalT <= 0) {
      const p = nearestPlayer(sim, (lead.x + mate.x) / 2, (lead.y + mate.y) / 2);
      if (!p) return;
      const f = lead.tw.frame, s = TW.sweep * Math.cos(lead.tw.ph), dd = TW.len[lv(t)] * 0.42, sg = w.lead ? 1 : -1;
      const g = S().nearestFree(sim, clamp(p.x + f.nx * s + f.ux * dd * sg, CELL * 1.5, (COLS - 1.5) * CELL), clamp(p.y + f.ny * s + f.uy * dd * sg, CELL * 1.5, (ROWS - 1.5) * CELL));
      w.goal = { x: g.x, y: g.y }; w.goalT = 6;
    }
    if (Math.hypot(w.goal.x - t.x, w.goal.y - t.y) > 8) AI().follow(sim, t, w.goal.x, w.goal.y, cmd, 1);
    else { cmd.mx = 0; cmd.my = 0; }
    if (t.ai.dodgeOn) { const v = AI().dodgeVec(sim, t); if (v) { cmd.mx = v.x; cmd.my = v.y; cmd.speed = 1; } }
  }

  Object.assign(E2.ADJ, { needle: needleAdj, binder: binderAdj, mole: moleAdj, twine: twineAdj, mason: (sim, t, cmd) => { cmd.e2 = true; } });

  // ---------- deaths, wrecks, upkeep ----------
  function onDeath(sim, t) {
    const st = sim.e3;
    if (t.team === 'p') return;
    if (t.type === 'needle' && t.nd.st === 'charge') { t.nd.st = 'seek'; t.nd.p = 0; sim.events.push({ type: 'e3needleCancel', id: t.id, x: t.x, y: t.y }); }
    if (t.type === 'mole') t.under = false;
    if (t.type === 'binder') { glueBreak(sim, t); for (const w of st.wrecks) if (w.by === t.id) w.by = 0; }
    if (!revivable(t) || !sim.tanks.some((b) => b.alive && b.type === 'binder')) return;
    st.wrecks.push({ id: t.id, t, type: t.type, level: t.level || 1, x: t.x, y: t.y, hull: t.hull, turret: t.turret, ttl: BD.wreck, max: BD.wreck, by: 0 });
    sim.events.push({ type: 'e3wreck', id: t.id, x: t.x, y: t.y });
  }

  function tick(sim) {
    const st = state(sim), fk = sim.foldK || 1;
    for (const p of players(sim)) if (p && p.e3wcd > 0) p.e3wcd -= 1;
    for (const t of sim.tanks) {
      if (t.alive) { if (t.e3gone) t.e3gone = false; continue; }
      if (t.e3gone) continue;
      t.e3gone = true;
      onDeath(sim, t);
    }
    const n = sim.tanks.length;
    for (let i = 0; i < n; i++) {
      const t = sim.tanks[i];
      if (!t.alive || !t.e3k) continue;
      switch (t.type) {
        case 'needle': needleTick(sim, t, fk); break;
        case 'binder': binderTick(sim, t, fk); break;
        case 'mason': masonTick(sim, t, fk); break;
        case 'mole': moleTick(sim, t, fk); break;
        case 'twine': twineTick(sim, t, fk); break;
        default: break;
      }
    }
    if (st.blocks.length) {
      for (const b of st.blocks) {
        if (S().tileAt(sim, b.cx, b.cy) !== TT.BREAK) { b.dead = true; continue; }
        if ((b.age += fk) <= b.life) continue;
        b.dead = true;
        sim.grid[b.cy][b.cx] = TT.FLOOR;
        sim.events.push({ type: 'e3crumble', cx: b.cx, cy: b.cy, x: (b.cx + 0.5) * CELL, y: (b.cy + 0.5) * CELL });
      }
      st.blocks = st.blocks.filter((b) => !b.dead);
    }
    if (st.wrecks.length) {
      for (const w of st.wrecks) w.ttl -= fk;
      st.wrecks = st.wrecks.filter((w) => w.ttl > 0 && !w.t.alive);
    }
  }
  const tick0 = E2.tick;
  E2.tick = function (sim) { tick0(sim); if (sim.e3) tick(sim); };

  // a burrowed Mole is hit only by what comes up through the floor: the Wyrm erupting and the Reefjaw breaching
  function reachUnder(sim, t) {
    for (const p of players(sim)) {
      if (!p || !p.alive) continue;
      if (p.form === 'wyrm' && !p.bur && p.cdBur === RY.WY.BURROW.redive && dist(p, t) < RY.WY.ERUPT.r + t.r) return true;
      if (p.form === 'behemoth' && !p.bhSub && RY.BH && p.bhCdDive === RY.BH.SWIM.redive && dist(p, t) < RY.BH.BREACH.r + t.r) return true;
    }
    return false;
  }

  // ---------- co-op snapshot ----------
  const NS = ['seek', 'charge', 'reloc'], MST = ['down', 'tele', 'up', 'sink'];
  const r1 = (v) => Math.round(v * 10), r2 = (v) => Math.round(v * 100);
  function tankRow(t) {
    const g = t.glued || 0;
    switch (t.type) {
      case 'needle': { const n = t.nd; return [t.id, 1, g, NS.indexOf(n.st), r2(n.p), r2(n.a), n.flash > 0 ? 1 : 0, n.bank ? 1 : 0]; }
      case 'binder': { const b = t.bd; return [t.id, 2, g, b.chan ? b.w : 0, r2(b.p), b.left]; }
      case 'mole': { const m = t.ml; return [t.id, 4, g, MST.indexOf(m.st), r2(m.p)]; }
      case 'twine': { const w = t.tw; return [t.id, 5, g, w.mate || 0, (w.slack ? 1 : 0) | (w.berserk ? 2 : 0) | (w.live ? 4 : 0) | (w.lead ? 8 : 0)]; }
      default: return [t.id, t.e3k || 0, g];
    }
  }
  function snapOut(sim) {
    const st = sim.e3;
    if (!st) return 0;
    const tk = [], wr = [], bl = [];
    for (const t of sim.tanks) if (t.alive && (t.e3k || t.glued)) tk.push(tankRow(t));
    for (const w of st.wrecks) wr.push([w.id, w.type, r1(w.x), r1(w.y), r2(w.hull), w.level, Math.round(w.ttl), w.max]);
    for (const b of st.blocks) bl.push([b.cx, b.cy, b.hp, b.max, Math.round(b.age), b.life]);
    return tk.length || wr.length || bl.length ? [tk, wr, bl] : 0;
  }
  // guest side: fields on the mirrored tanks, the wrecks, and the blocks written into the mirror's grid
  function snapIn(mir, A, B, k, tobj) {
    const st = mir.e3 || (mir.e3 = { wrecks: [], blocks: [], grid: mir.grid, keys: new Set() });
    if (st.grid !== mir.grid) { st.grid = mir.grid; st.keys = new Set(); }
    const a = A || [[], [], []], b = B || a;
    const prev = new Map(a[0].map((r) => [r[0], r]));
    for (const r of b[0]) {
      const t = tobj.get(r[0]);
      if (!t) continue;
      const q = prev.get(r[0]) || r, mix = (i) => q[i] + (r[i] - q[i]) * k;
      t.glued = r[2]; t.e3k = r[1];
      if (r[1] === 1) t.nd = { st: NS[r[3]] || 'seek', p: mix(4) / 100, a: q[5] / 100 + wrap(r[5] / 100 - q[5] / 100) * k, flash: r[6], bank: !!r[7] };
      else if (r[1] === 2) t.bd = { w: r[3], chan: !!r[3], p: mix(4) / 100, left: r[5] };
      else if (r[1] === 4) { t.ml = { st: MST[r[3]] || 'up', p: mix(4) / 100 }; t.under = r[3] <= 1; }
      else if (r[1] === 5) t.tw = { mate: r[3], slack: !!(r[4] & 1), berserk: !!(r[4] & 2), live: !!(r[4] & 4), lead: !!(r[4] & 8) };
    }
    st.wrecks = a[1].map((w) => ({ id: w[0], type: w[1], x: w[2] / 10, y: w[3] / 10, hull: w[4] / 100, turret: w[4] / 100, level: w[5], ttl: w[6], max: w[7] }));
    const keys = new Set(), g = mir.grid;
    st.blocks = b[2].map((q) => ({ cx: q[0], cy: q[1], hp: q[2], max: q[3], age: q[4], life: q[5] }));
    for (const q of st.blocks) { const key = q.cy * COLS + q.cx; keys.add(key); if (g[q.cy] && g[q.cy][q.cx] === TT.FLOOR) g[q.cy][q.cx] = TT.BREAK; }
    for (const key of st.keys) if (!keys.has(key)) { const cx = key % COLS, cy = (key / COLS) | 0; if (g[cy][cx] === TT.BREAK) g[cy][cx] = TT.FLOOR; }
    st.keys = keys;
  }

  RY.Enemies3 = {
    TYPES, init, tick, onDeath, reachUnder, shellWall, aimPath, segDist, segCross, revive, lay, okCell, reachCount, keepsPaths, masonCandidates,
    moleSpot, vantage, needleCharge, needleCancel, berserk, spawnMate, snapOut, snapIn, state, revivable, wreckOf
  };
})();
