(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, SV = RY.SV, TAU = Math.PI * 2;
  const S = () => RY.Sim;
  const WARDEN_COST = 30;

  // Legend as in levels.js: # wall, b breakable, o pit, . floor, P player start. Interior 24x14 in three groups of 8.
  const SRC = [
    { id: 'plaza', name: 'Paper Plaza', district: 0, blurb: 'Open floor, scattered cover', rows: [
      '........ ........ ........',
      '..##.... .......# ....##..',
      '..#..... ...#.... .....#..',
      '........ ........ ........',
      '.....#.. ........ ..#.....',
      '........ ..##.... ........',
      '#....... ..##.... .......#',
      '#....... ....##.. .......#',
      '........ ....##.. ........',
      '.....#.. ........ ..#.....',
      '........ ........ ........',
      '..#..... ....#... .....#..',
      '..##.... #....... ....##..',
      '........ ....P... ........'] },
    { id: 'lake', name: 'Lake Ring', district: 1, blurb: 'A ring around a pit lake', rows: [
      '........ ........ ........',
      '........ #..#.... ........',
      '..#..... ........ .....#..',
      '......oo oooooooo oo......',
      '.....ooo oooooooo ooo.....',
      '..#..ooo oooooooo ooo.....',
      '...#.ooo oo####oo ooo.....',
      '.....ooo oo####oo ooo.#...',
      '.....ooo oooooooo ooo.....',
      '.....ooo oooooooo ooo.....',
      '......oo oooooooo oo......',
      '..#..... ........ .....#..',
      '........ ....#..# ........',
      '........ ....P... ........'] },
    { id: 'cross', name: 'Crossroads', district: 3, blurb: 'Cross-shaped corridors, corner rooms', rows: [
      '######## ##....## ########',
      '##...... ##....## ......##',
      '##..#... ........ ...#..##',
      '##...... ##....## ......##',
      '######## ##....## ########',
      '..#..... ........ .....#..',
      '........ ...##... ........',
      '.....P.. ...##... ........',
      '..#..... ........ .....#..',
      '######## ##....## ########',
      '##...... ##....## ......##',
      '##..#... ........ ...#..##',
      '##...... ##....## ......##',
      '######## ##....## ########'] },
    { id: 'garden', name: 'Breakable Garden', district: 2, blurb: 'Paper hedges that grow back', rows: [
      '........ ........ ........',
      '..bb..bb ..bb..bb ..bb..bb',
      '........ ........ ........',
      '........ ...#.... ........',
      '#.bb..bb ..bb..bb ..bb..bb',
      '#....... ........ ........',
      '.......# #....... ........',
      '..bb..bb ......b# #.bb..bb',
      '........ ........ .......#',
      '........ ........ .......#',
      '..bb..bb ..bb#.bb ..bb..bb',
      '........ ........ ........',
      '........ ........ ........',
      '........ ....P... ........'] }
  ];
  const WALL_ROW = '#'.repeat(COLS);
  const ARENAS = SRC.map((a, i) => ({ index: i, id: a.id, name: a.name, blurb: a.blurb, district: a.district, rows: [WALL_ROW].concat(a.rows.map((r) => '#' + r.replace(/ /g, '') + '#'), [WALL_ROW]) }));

  function parseArena(i) {
    const a = ARENAS[i], grid = [];
    let player = null;
    const breakables = [];
    a.rows.forEach((row, y) => {
      grid.push([...row].map((ch, x) => {
        if (ch === '#') return TT.WALL;
        if (ch === 'b') { breakables.push({ cx: x, cy: y }); return TT.BREAK; }
        if (ch === 'o') return TT.PIT;
        if (ch === 'P') player = { cx: x, cy: y };
        return TT.FLOOR;
      }));
    });
    return { grid, player, enemies: [], name: a.name, district: a.district, breakables };
  }

  // floor cells reachable from (sx, sy) over 4-neighbours; breakables and pits block
  function reach(grid, sx, sy) {
    const seen = new Set([sy * COLS + sx]), q = [[sx, sy]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
        if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1 || seen.has(k) || grid[ny][nx] !== TT.FLOOR) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    return seen;
  }

  function validateArena(i) {
    const errs = [], a = ARENAS[i], lv = parseArena(i), g = lv.grid;
    if (a.rows.length !== ROWS || a.rows.some((r) => r.length !== COLS)) errs.push('size');
    for (let x = 0; x < COLS; x++) if (g[0][x] !== TT.WALL || g[ROWS - 1][x] !== TT.WALL) errs.push('border row');
    for (let y = 0; y < ROWS; y++) if (g[y][0] !== TT.WALL || g[y][COLS - 1] !== TT.WALL) errs.push('border col');
    if (!lv.player) { errs.push('no player'); return errs; }
    const seen = reach(g, lv.player.cx, lv.player.cy);
    let floor = 0;
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (g[y][x] === TT.FLOOR) { floor++; if (!seen.has(y * COLS + x)) errs.push(`unreachable ${x},${y}`); }
    const far = [...seen].filter((k) => Math.hypot(((k % COLS) - lv.player.cx) * CELL, (((k / COLS) | 0) - lv.player.cy) * CELL) >= SV.MIN_DIST).length;
    if (far < 40) errs.push('too little portal space: ' + far);
    return errs;
  }

  // ---------- waves ----------
  const COST = { sentry: 2, drifter: 3, twin: 5, sapper: 5, lobber: 6, mirror: 7, bulwark: 8, charger: 7, splitter: 8, echo: 8, phantom: 8, rocketeer: 7, rattler: 8, janus: 9, hound: 9, skater: 8, mirage: 10, tosser: 8, quartermaster: 9, fable: 11, needle: 9, mason: 8, mole: 9, twine: 10, binder: 7, warden: WARDEN_COST };
  const UNLOCK = { sentry: 1, drifter: 1, twin: 4, sapper: 5, lobber: 6, mirror: 8, bulwark: 9, charger: 10, splitter: 12, echo: 13, phantom: 14, rocketeer: 15, rattler: 16, janus: 17, hound: 18, skater: 19, mirage: 20, tosser: 21, quartermaster: 22, fable: 24, needle: 25, mason: 26, mole: 27, twine: 28, binder: 29 };
  const SCRAP = { sentry: 10, drifter: 15, twin: 25, sapper: 25, lobber: 30, mirror: 35, bulwark: 40, charger: 35, splitter: 30, mite: 5, echo: 45, phantom: 40, rocketeer: 40, rattler: 40, janus: 45, hound: 45, skater: 40, mirage: 55, tosser: 40, quartermaster: 45, fable: 60, needle: 45, mason: 40, mole: 45, twine: 30, binder: 40, warden: 150 };
  const TINY = ['sentry', 'drifter'];

  const budget = (w) => Math.round(6 + 4 * w + 0.2 * w * w);
  const wardens = (w) => (w % 5 === 0 ? (w >= 15 ? 2 : 1) : 0);
  const unlocked = (w) => Object.keys(UNLOCK).filter((t) => UNLOCK[t] <= w);
  const cap = (w, k) => Math.round(Math.min(14, 4 + (w >> 1)) * (k || 1));

  function mulberry32(a) { return S().mulberry32(a); }
  function mix(a, b, c) {
    let h = ((a ^ 0x9E3779B9) >>> 0), x = b | 0, y = c | 0;
    h = Math.imul(h ^ x, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h ^ y, 0xC2B2AE35); h ^= h >>> 16; h = Math.imul(h ^ (x * 31 + 7), 0x27D4EB2F);
    return (h ^ (h >>> 15)) >>> 0;
  }

  // composition of one wave, a pure function of (seed, wave)
  function plan(seed, w, k) {
    const rng = mulberry32(mix(seed, w, 1)), B = k > 1 ? Math.round(budget(w) * k) : budget(w), nW = wardens(w);
    const list = [], skl = [];
    // stickers roll from their own stream (and only from SK.from on), so the type mix of earlier waves is unchanged
    const SK = RY.STICKERS.SURVIVAL, srng = mulberry32(mix(seed, w, 777)), pSk = w >= SK.from ? Math.min(SK.max, SK.base + SK.step * (w - SK.from)) : 0;
    for (let i = 0; i < nW; i++) { list.push('warden'); skl.push(null); }
    let left = nW ? Math.max(Math.round(B * 0.3), B - nW * WARDEN_COST) : B;
    const pool = unlocked(w), escort = left;
    const weight = (t) => (w - UNLOCK[t] < 2 && UNLOCK[t] > 1 ? 1.6 : 1) * (TINY.includes(t) ? (w >= 8 ? 0.35 : 1) : 1);
    for (;;) {
      const ok = pool.filter((t) => COST[t] <= left);
      if (!ok.length) break;
      let tot = 0; for (const t of ok) tot += weight(t);
      let r = rng() * tot, pick = ok[ok.length - 1];
      for (const t of ok) { r -= weight(t); if (r <= 0) { pick = t; break; } }
      list.push(pick); left -= COST[pick];
      let sk = null;
      if (pSk && srng() < pSk && left >= SK.cost) { sk = RY.Stickers.pick(srng(), pick); left -= SK.cost; }
      skl.push(sk);
    }
    const foes = list.filter((t) => t !== 'warden'), fsk = skl.slice(nW);
    for (let i = foes.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [foes[i], foes[j]] = [foes[j], foes[i]]; [fsk[i], fsk[j]] = [fsk[j], fsk[i]]; }
    const order = list.filter((t) => t === 'warden').concat(foes), stk = skl.slice(0, nW).concat(fsk);
    // tank levels come from their own stream so the type mix above is unchanged
    const lrng = mulberry32(mix(seed, w, 555)), p2 = Math.max(0, Math.min(0.55, (w - 13) * 0.06)), p3 = Math.max(0, Math.min(0.4, (w - 19) * 0.05));
    const lvl = order.map((t) => { const r = lrng(); return t === 'warden' ? (w >= 30 ? 3 : w >= 20 ? 2 : 1) : r < p3 ? 3 : r < p3 + p2 ? 2 : 1; });
    const groups = [], maxG = Math.min(4, 2 + (w >> 2));
    for (let i = 0; i < order.length;) {
      const n = Math.min(order.length - i, 1 + ((rng() * maxG) | 0));
      const g = { types: order.slice(i, i + n), lvls: lvl.slice(i, i + n), delay: groups.length ? Math.round(70 + rng() * 130) : 0 };
      if (pSk) g.stks = stk.slice(i, i + n);
      groups.push(g);
      i += n;
    }
    const out = { wave: w, budget: B, wardens: nW, escort, spent: list.reduce((a, t) => a + COST[t], 0) + stk.filter(Boolean).length * (pSk ? SK.cost : 0), list: order, levels: lvl, groups };
    if (pSk) out.stickers = stk;
    return out;
  }

  // ---------- upgrades ----------
  const BURST_R = [0, 40, 52, 64];
  const UPGRADES = [
    { id: 'ricochet', name: 'Extra Ricochet', text: 'Shells bounce one more time.', max: 4, weight: 10 },
    { id: 'velocity', name: 'Swift Shells', text: 'Shells fly 18% faster.', max: 3, weight: 10 },
    { id: 'reload', name: 'Quick Reload', text: 'Fire 15% sooner after a shot.', max: 3, weight: 10 },
    { id: 'magazine', name: 'Deep Magazine', text: 'One more shell on the field.', max: 4, weight: 8 },
    { id: 'twin', name: 'Twin Barrel', text: 'Fires two parallel shells.', max: 1, weight: 4 },
    { id: 'pierce', name: 'Piercing Shells', text: 'Shells pass through a tank.', max: 2, weight: 4 },
    { id: 'burst', name: 'Burst Finale', text: 'Spent shells pop in a blast.', max: 3, weight: 5 },
    { id: 'seeker', name: 'Seeker Rounds', text: 'Bounced shells curve to foes.', max: 3, weight: 5 },
    { id: 'blast', name: 'Bigger Blast', text: 'Mine blast radius +25%.', max: 3, weight: 7 },
    { id: 'mines', name: 'Extra Mine', text: 'Carry one more mine.', max: 3, weight: 8 },
    { id: 'cluster', name: 'Cluster Mines', text: 'Mines throw out 3 mini-mines.', max: 1, weight: 3 },
    { id: 'treads', name: 'Fast Treads', text: 'Drive 10% faster.', max: 3, weight: 9 },
    { id: 'shield', name: 'Paper Shield', text: 'Absorbs one hit each wave.', max: 2, weight: 5 },
    { id: 'wind', name: 'Second Wind', text: 'Survive one fatal hit, once.', max: 1, weight: 2 },
    { id: 'magnet', name: 'Scrap Magnet', text: 'Scraps fly to you from afar.', max: 3, weight: 8 },
    { id: 'salvage', name: 'Salvage', text: 'Every 10th kill drops rapid fire.', max: 2, weight: 5 },
    { id: 'stock', name: 'Heavy Stock', text: 'Scraps are worth 25% more.', max: 3, weight: 6 }
  ];
  const UP = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
  const rarity = (u) => (u.weight >= 8 ? 'common' : u.weight >= 4 ? 'uncommon' : 'rare');
  const salvageEvery = (lv) => (lv >= 2 ? 7 : 10);

  function offer(seed, wave, up, n) {
    const rng = mulberry32(mix(seed, wave, 77));
    const pool = UPGRADES.filter((u) => (up[u.id] || 0) < u.max), out = [];
    while (out.length < (n || 3) && pool.length) {
      let tot = 0; for (const u of pool) tot += u.weight;
      let r = rng() * tot, i = pool.length - 1;
      for (let k = 0; k < pool.length; k++) { r -= pool[k].weight; if (r <= 0) { i = k; break; } }
      out.push(pool.splice(i, 1)[0].id);
    }
    return out;
  }

  // per-player run state: sim.sv itself when solo, sv.pl[slot] in co-op
  const mkPl = () => ({ up: {}, picked: [], score: 0, killN: 0, combo: 0, comboT: 0, bestCombo: 0, tags: { bank: 0, mined: 0 }, shield: 0, windUsed: false, rapidT: 0, rapidOn: false, kills: {}, spent: 0 });
  const pst = (sim, p) => (sim.sv.pl ? sim.sv.pl[p.slot || 0] : sim.sv);
  const gain = (sv, st, v) => { st.score += v; if (st !== sv) sv.score += v; };
  // the living player closest to a point; sim.player when solo
  function nearest(sim, x, y) {
    let best = sim.player, bd = 1e12;
    if (sim.players.length > 1) for (const q of sim.players) { if (!q.alive) continue; const d = (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; best = q; } }
    return best;
  }

  // derived player stats; the base tank definition stays untouched
  function applyStats(sim, p) {
    p = p || sim.player;
    const sv = sim.sv, st = pst(sim, p), L = st.up, b = p.slot ? RY.TANKS.player2 : RY.TANKS.player, rapid = st.rapidT > 0;
    st.rapidOn = rapid;
    p.def = Object.assign({}, b, {
      ric: b.ric + (L.ricochet || 0),
      shellSpeed: Math.round(b.shellSpeed * (1 + 0.18 * (L.velocity || 0)) * 100) / 100,
      cooldown: Math.max(3, Math.round(b.cooldown * Math.pow(0.85, L.reload || 0) * (rapid ? SV.RAPID_K : 1))),
      maxShells: b.maxShells + (L.magazine || 0),
      burst: L.twin ? 'twin' : b.burst,
      maxMines: b.maxMines + (L.mines || 0),
      speed: b.speed * (1 + 0.1 * (L.treads || 0))
    });
  }

  const magnetR = (sv) => SV.MAGNET_R + SV.MAGNET_PER * (sv.up.magnet || 0);
  const comboMult = (sv) => 1 + SV.COMBO_STEP * Math.min(sv.combo, SV.COMBO_MAX);
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const hostiles = (sim) => { let n = 0; for (const t of sim.tanks) if (t.team === 'e' && t.alive) n++; return n; };

  // ---------- run state ----------
  function init(sim, o) {
    const lv = RY.Survival.arenaLevel(o.arena), P = lv.player;
    const sv = sim.sv = {
      arena: o.arena, seed: o.seed >>> 0, wave: 0, cleared: 0, phase: 'breather', t: 0,
      up: {}, offers: null, picked: [], score: 0, killN: 0, combo: 0, comboT: 0, bestCombo: 0, scraps: [], portals: [], queue: [], groupT: 0,
      plan: null, rapidT: 0, rapidOn: false, shield: 0, windUsed: false, hitUsed: false, flawless: 0, regrow: [], breakables: lv.breakables,
      rngSpawn: mulberry32(mix(o.seed >>> 0, 0, 9)), tags: { bank: 0, mined: 0 }, cells: [], bonus: 0, spawned: 0,
      coop: !!o.coop, pl: o.coop ? [mkPl(), mkPl()] : null
    };
    const seen = reach(sim.grid, P.cx, P.cy);
    const open = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].every(([dx, dy]) => sim.grid[y + dy][x + dx] === TT.FLOOR);
    const all = [...seen].map((k) => ({ cx: k % COLS, cy: (k / COLS) | 0 }));
    const roomy = all.filter((c) => open(c.cx, c.cy));
    sv.cells = roomy.length >= 40 ? roomy : all;
    sim.player.hull = sim.player.turret = 0;
    applyStats(sim);
    startWave(sim, 1);
  }

  function startWave(sim, w) {
    const sv = sim.sv;
    sv.wave = w; sv.phase = 'breather'; sv.t = 0; sv.hitUsed = false; sv.offers = null;
    for (const st of sv.pl || [sv]) st.shield = st.up.shield || 0;
    sv.plan = plan(sv.seed, w, sv.coop ? RY.COOP.SV_SCALE : 1);
    sv.queue = sv.plan.groups.map((g) => ({ types: g.types.slice(), lvls: g.lvls.slice(), stks: g.stks ? g.stks.slice() : null, delay: g.delay }));
    sv.groupT = 0; sv.portals.length = 0;
    if (w % SV.REGROW_EVERY === 0) {
      for (const b of sv.breakables) if (sim.grid[b.cy][b.cx] === TT.FLOOR && !sv.regrow.some((r) => r.cx === b.cx && r.cy === b.cy)) sv.regrow.push({ cx: b.cx, cy: b.cy, t: 0 });
    }
    ev(sim, 'svWave', { wave: w, boss: sv.plan.wardens });
  }

  // a free floor cell at least MIN_DIST from the player, away from other portals and tanks; null only if the arena is cramped
  function pickSpot(sim, rng) {
    const sv = sim.sv, r = rng || sv.rngSpawn, alive = sim.players.filter((q) => q.alive), ps = alive.length ? alive : [sim.player];
    const near = (x, y, min) => ps.some((q) => Math.hypot(x - q.x, y - q.y) < min);
    const good = (min) => sv.cells.filter((c) => {
      const x = (c.cx + 0.5) * CELL, y = (c.cy + 0.5) * CELL;
      if (near(x, y, min)) return false;
      for (const q of sv.portals) if (q.x != null && Math.hypot(q.x - x, q.y - y) < CELL * 1.6) return false;
      for (const t of sim.tanks) if (t.alive && Math.hypot(t.x - x, t.y - y) < CELL * 1.2) return false;
      return true;
    });
    let c = good(SV.MIN_DIST);
    if (!c.length) c = sv.cells.filter((k) => !near((k.cx + 0.5) * CELL, (k.cy + 0.5) * CELL, SV.MIN_DIST));
    if (!c.length) return null;
    const k = c[(r() * c.length) | 0];
    return { x: (k.cx + 0.5) * CELL, y: (k.cy + 0.5) * CELL, cx: k.cx, cy: k.cy };
  }

  function spawnEnemy(sim, po) {
    const t = S().addTank(sim, po.type, po.x, po.y, 'e', po.lvl), p = nearest(sim, po.x, po.y);
    t.hull = t.turret = Math.atan2(p.y - t.y, p.x - t.x);
    t.rise = 0; t.frozen = true; t.grace = C.GRACE + SV.RISE; t.iframes = SV.RISE;
    if (po.stk) RY.Stickers.give(sim, t, po.stk);
    sim.sv.spawned++;
    ev(sim, 'svOpen', { x: po.x, y: po.y, kind: po.type, id: t.id });
  }

  function stepPortals(sim) {
    const sv = sim.sv;
    for (const po of sv.portals) {
      po.t++;
      if (po.t === 0) {
        const s = pickSpot(sim);
        if (!s) { po.dead = true; continue; }
        po.x = s.x; po.y = s.y;
        const pq = nearest(sim, po.x, po.y);
        ev(sim, 'svPortal', { x: po.x, y: po.y, kind: po.type, px: pq.x, py: pq.y });
      } else if (po.t >= SV.PORTAL && po.x != null && !po.dead) { po.dead = true; spawnEnemy(sim, po); }
    }
    sv.portals = sv.portals.filter((q) => !q.dead);
    for (const t of sim.tanks) {
      if (t.rise == null || t.rise >= 1) continue;
      t.rise = Math.min(1, t.rise + 1 / SV.RISE);
      if (t.rise >= 1) t.frozen = false;
    }
  }

  function stepRegrow(sim) {
    const sv = sim.sv;
    for (const r of sv.regrow) {
      r.t++;
      if (r.t < SV.REGROW_T) continue;
      const x = (r.cx + 0.5) * CELL, y = (r.cy + 0.5) * CELL;
      if (sim.tanks.some((t) => t.alive && Math.abs(t.x - x) < CELL / 2 + t.r && Math.abs(t.y - y) < CELL / 2 + t.r)) continue;
      sim.grid[r.cy][r.cx] = TT.BREAK; r.done = true;
      ev(sim, 'svRegrow', { cx: r.cx, cy: r.cy });
    }
    sv.regrow = sv.regrow.filter((r) => !r.done);
  }

  // a scrap flies to and is collected by the nearest living player; the points go to whoever earned it (the killer)
  function stepScraps(sim) {
    const sv = sim.sv;
    for (const s of sv.scraps) {
      s.life--; s.age++;
      const p = nearest(sim, s.x, s.y);
      if (!p.alive) continue;
      const st = pst(sim, p), mr = magnetR(st), own = sv.pl ? sv.pl[s.by || 0] : sv;
      const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
      if (d <= SV.PICK_R) {
        s.life = 0;
        if (s.kind === 'rapid') { st.rapidT = SV.RAPID_T; applyStats(sim, p); ev(sim, 'svRapid', { x: s.x, y: s.y }); }
        else { gain(sv, own, s.v); ev(sim, 'svScrap', sv.pl ? { x: s.x, y: s.y, v: s.v, k: own.combo, by: s.by || 0 } : { x: s.x, y: s.y, v: s.v, k: sv.combo }); }
      } else if (d < mr) {
        const sp = 1.4 + 4.2 * (1 - d / mr);
        s.x += (dx / d) * sp; s.y += (dy / d) * sp;
      }
    }
    sv.scraps = sv.scraps.filter((s) => s.life > 0);
  }

  function stepSeekers(sim) {
    for (const s of sim.shells) {
      if (!s.alive || !s.seek || s.bounces < 1) continue;
      let best = null, bd = 1e12;
      for (const t of sim.tanks) {
        if (!t.alive || t.team !== 'e') continue;
        const d = (t.x - s.x) * (t.x - s.x) + (t.y - s.y) * (t.y - s.y);
        if (d < bd) { bd = d; best = t; }
      }
      if (!best) continue;
      const a = Math.atan2(s.vy, s.vx), want = Math.atan2(best.y - s.y, best.x - s.x);
      const na = S().turnToward(a, want, 0.01 * s.seek);
      s.vx = Math.cos(na) * s.speed; s.vy = Math.sin(na) * s.speed;
    }
  }

  function pre(sim) {
    const sv = sim.sv;
    if (sim.status !== 'play' || sv.phase === 'cards') return;
    if (!sim.players.some((q) => q.alive)) { sv.phase = 'dead'; return; }
    sv.t++;
    for (const q of sim.players) {
      const st = pst(sim, q);
      if (st.rapidT > 0) st.rapidT--;
      if ((st.rapidT > 0) !== st.rapidOn) applyStats(sim, q);
      if (st.comboT > 0 && --st.comboT === 0) { if (st.combo >= 2) ev(sim, 'svComboBreak', { n: st.combo }); st.combo = 0; }
      if (sv.pl && !q.alive) sv.hitUsed = true;
    }
    stepSeekers(sim);
    stepScraps(sim);
    stepRegrow(sim);
    stepPortals(sim);
    if (sv.phase === 'breather') { if (sv.t >= SV.BREATHER) { sv.phase = 'active'; sv.t = 0; } }
    else if (sv.phase === 'active') {
      if (sv.queue.length && --sv.groupT <= 0 && hostiles(sim) + sv.portals.length < cap(sv.wave, sv.coop ? RY.COOP.SV_SCALE : 1)) {
        const g = sv.queue.shift();
        g.types.forEach((type, k) => sv.portals.push({ id: sim.nextId++, type, lvl: g.lvls[k], stk: g.stks ? g.stks[k] : null, t: -1 - k * SV.PORTAL_GAP, x: null, y: null }));
        sv.groupT = sv.queue.length ? sv.queue[0].delay : 0;
      }
      if (!sv.queue.length && !sv.portals.length && !hostiles(sim) && !RY.Stickers.pending(sim)) clearWave(sim);
    } else if (sv.phase === 'clear') {
      if (sv.t >= SV.CLEAR_T) { sv.phase = 'cards'; sv.offers = offer(sv.seed, sv.wave, sv.up); ev(sim, 'svCards', { wave: sv.wave }); }
    }
  }

  function clearWave(sim) {
    const sv = sim.sv, w = sv.wave, flawless = !sv.hitUsed;
    const bonus = SV.CLEAR_PER * w, fl = flawless ? SV.FLAWLESS_BASE + SV.FLAWLESS_PER * w : 0;
    sv.score += bonus + fl; sv.bonus += bonus + fl; sv.cleared = w; if (flawless) sv.flawless++;
    sim.mines = []; sim.shells = []; sim.mortars = [];
    sv.phase = 'clear'; sv.t = 0;
    ev(sim, 'svClear', { wave: w, bonus, flawless: fl, x: sim.player.x, y: sim.player.y });
  }

  // choose card idx of the current offer, then begin the next wave
  function pick(sim, idx) {
    const sv = sim.sv;
    if (sv.phase !== 'cards' || !sv.offers || idx < 0 || idx >= sv.offers.length) return false;
    const id = sv.offers[idx];
    sv.up[id] = (sv.up[id] || 0) + 1; sv.picked.push(id);
    applyStats(sim);
    startWave(sim, sv.wave + 1);
    return true;
  }

  // ---------- hooks called from sim.js ----------
  function tagShell(sim, s) {
    const p = sim.players.find((q) => q.id === s.owner);
    if (!p) return;
    const L = pst(sim, p).up;
    if (L.pierce) s.pierce = L.pierce;
    if (L.burst) s.burst = BURST_R[L.burst];
    if (L.seeker) s.seek = L.seeker;
  }

  function burst(sim, s) {
    const p = sim.players.find((q) => q.id === s.owner) || sim.player;
    sim.cause = p.id; sim.via = { k: 'burst' };
    S().x.explode(sim, s.x, s.y, s.burst, { dmg: 1, walls: false, small: true, immune: p });
  }

  function tagMine(sim, m) {
    const L = pst(sim, sim.players.find((q) => q.id === m.owner) || sim.player).up;
    if (L.blast) m.blast = Math.round(C.MINE.blast * (1 + 0.25 * L.blast));
    if (L.cluster) m.cluster = true;
  }

  function cluster(sim, m) {
    const base = (m.id * 2.399) % TAU;
    for (let i = 0; i < 3; i++) {
      const a = base + (i * TAU) / 3;
      let d = 64, x = m.x, y = m.y;
      for (; d > 0; d -= 8) {
        x = m.x + Math.cos(a) * d; y = m.y + Math.sin(a) * d;
        if (S().tileAt(sim, Math.floor((x - 9) / CELL), Math.floor((y - 9) / CELL)) === TT.FLOOR && S().tileAt(sim, Math.floor((x + 9) / CELL), Math.floor((y + 9) / CELL)) === TT.FLOOR) break;
      }
      if (d <= 0) { x = m.x; y = m.y; }
      sim.mines.push({ id: sim.nextId++, x, y, owner: m.owner, team: m.team, age: 300, alive: true, nextBeep: 300, mini: true, blast: 46 });
    }
    ev(sim, 'svCluster', { x: m.x, y: m.y });
  }

  // returns true when a hit on the player is absorbed
  function absorb(sim, p) {
    const sv = sim.sv, st = pst(sim, p);
    if (st.shield > 0) {
      st.shield--; sv.hitUsed = true; p.iframes = 45;
      ev(sim, 'svShield', { x: p.x, y: p.y, left: st.shield });
      return true;
    }
    if (st.up.wind && !st.windUsed) {
      st.windUsed = true; sv.hitUsed = true; p.iframes = 120;
      const R = 170;
      ev(sim, 'svWind', { x: p.x, y: p.y, radius: R });
      sim.cause = p.id; sim.via = { k: 'wave' };
      for (const t of sim.tanks) {
        if (!t.alive || t.team !== 'e' || Math.hypot(t.x - p.x, t.y - p.y) > R) continue;
        t.iframes = 0; S().damageTank(sim, t, t.def.boss ? 1 : 99);
      }
      for (const s of sim.shells) if (s.alive && Math.hypot(s.x - p.x, s.y - p.y) < R) s.alive = false;
      sim.shells = sim.shells.filter((s) => s.alive);
      return true;
    }
    return false;
  }

  function onKill(sim, t) {
    const sv = sim.sv, via = sim.via, by = sim.players.find((q) => q.id === sim.cause), mine = !!by, p = by || nearest(sim, t.x, t.y), st = pst(sim, p);
    st.killN++;
    const mult = comboMult(st), L = st.up;
    const base = (SCRAP[t.type] || 10) * RY.Stickers.scrapK(t);
    const sc = { id: sim.nextId++, x: t.x, y: t.y, v: Math.round(base * mult * (1 + 0.25 * (L.stock || 0))), kind: 'scrap', life: SV.SCRAP_LIFE, max: SV.SCRAP_LIFE, age: 0, type: t.type, rot: (t.id * 1.7) % TAU };
    if (sv.pl) { sc.by = p.slot || 0; st.kills[t.type] = (st.kills[t.type] || 0) + 1; }
    sv.scraps.push(sc);
    let tag = null;
    if (mine && via) {
      if (via.k === 'shell' && via.b > 0) tag = { text: 'BANK SHOT', pts: SV.BANK_BONUS, key: 'bank' };
      else if (via.k === 'mine') tag = { text: 'MINED', pts: SV.MINE_BONUS, key: 'mined' };
    }
    if (tag) {
      const pts = Math.round(tag.pts * mult);
      gain(sv, st, pts); st.tags[tag.key]++;
      ev(sim, 'svTag', { x: t.x, y: t.y, text: tag.text, pts });
    }
    st.combo++; st.comboT = SV.COMBO_T;
    if (st.combo > st.bestCombo) st.bestCombo = st.combo;
    if (st.combo >= 2) ev(sim, 'svCombo', { n: st.combo, x: t.x, y: t.y });
    if (L.salvage && st.killN % salvageEvery(L.salvage) === 0) {
      sv.scraps.push({ id: sim.nextId++, x: t.x + 14, y: t.y - 10, v: 0, kind: 'rapid', life: SV.SCRAP_LIFE, max: SV.SCRAP_LIFE, age: 0, rot: 0 });
      ev(sim, 'svDrop', { x: t.x + 14, y: t.y - 10 });
    }
  }

  // ---------- results and leaderboard ----------
  function summary(sim) {
    const sv = sim.sv, k = {}, total = { n: 0 };
    for (const t in sim.kills) { k[t] = sim.kills[t]; total.n += sim.kills[t]; }
    const out = { arena: sv.arena, seed: sv.seed, score: sv.score, wave: sv.wave, cleared: sv.cleared, kills: k, killTotal: total.n, bestCombo: sv.bestCombo, upgrades: Object.assign({}, sv.up), picked: sv.picked.slice(), tags: Object.assign({}, sv.tags), flawless: sv.flawless };
    if (sv.pl) {
      out.coop = true; out.bonus = sv.bonus;
      out.pl = sv.pl.map((st) => ({ score: st.score, kills: Object.assign({}, st.kills), killTotal: Object.values(st.kills).reduce((a, b) => a + b, 0), bestCombo: st.bestCombo, upgrades: Object.assign({}, st.up), picked: st.picked.slice(), tags: Object.assign({}, st.tags) }));
      out.bestCombo = Math.max(...out.pl.map((q) => q.bestCombo));
    }
    return out;
  }

  const dateStr = (d) => `${d.getFullYear()}-${String((d.getMonth() + 1)).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const Board = {
    key: (arena, co) => (co ? 'ry_svco_' : 'ry_sv_') + ARENAS[arena].id,
    load(store, arena, co) {
      try {
        const l = JSON.parse(store.getItem(Board.key(arena, co)));
        return Array.isArray(l) ? l.filter((e) => e && typeof e.score === 'number').slice(0, SV.BEST_N) : [];
      } catch (e) { return []; }
    },
    insert(list, e) {
      const all = list.map((x, i) => ({ x, i })).concat({ x: e, i: list.length });
      all.sort((a, b) => b.x.score - a.x.score || a.i - b.i);
      const out = all.map((q) => q.x).slice(0, SV.BEST_N);
      return { list: out, rank: out.indexOf(e) };
    },
    record(store, arena, e, co) {
      const old = Board.load(store, arena, co), top = old.length ? old[0].score : 0;
      const r = Board.insert(old, e);
      try { store.setItem(Board.key(arena, co), JSON.stringify(r.list)); } catch (x) { /* storage unavailable */ }
      return { list: r.list, rank: r.rank, newBest: r.rank === 0 && e.score > top };
    },
    best(store, arena, co) { const l = Board.load(store, arena, co); return l.length ? l[0].score : 0; },
    entry(sim, date) {
      const s = summary(sim), e = { score: s.score, wave: s.wave, date: date || dateStr(new Date()) };
      if (s.pl) e.p = s.pl.map((q) => q.score);
      return e;
    }
  };

  function create(arena, seed, o) {
    o = o || {};
    seed = (seed != null ? seed : (Math.random() * 4294967296)) >>> 0;
    const lv = parseArena(arena);
    const sim = S().create(0, { seed, level: lv, invulnerable: !!o.invulnerable, players: o.coop ? 2 : 1, survival: { arena, seed, coop: !!o.coop } });
    if (o.coop) for (const p of sim.players) { p.hull = p.turret = 0; applyStats(sim, p); }
    return sim;
  }

  RY.Survival = {
    ARENAS, UPGRADES, UP, COST, UNLOCK, SCRAP, BURST_R, Board,
    arenaLevel: parseArena, validateArena, reach, create, init, plan, budget, wardens, unlocked, cap, offer, pick, mix, rarity, salvageEvery,
    applyStats, startWave, pickSpot, comboMult, magnetR, summary, dateStr, hostiles, mkPl, pst, nearest, gain,
    pre, tagShell, burst, tagMine, cluster, absorb, onKill
  };
})();
