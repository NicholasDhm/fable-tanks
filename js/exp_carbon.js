(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TAU = Math.PI * 2;
  const M = RY.ExpMods, S = () => RY.Sim;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

  // Carbon Copy Annex: punched holes in the floor, linked in pairs by colour and symbol (the row letter).
  // A grounded tank or any shell that enters a hole leaves its partner with the same heading and speed (a turning pair adds a quarter turn
  // clockwise); a body cannot re-enter the hole it came out of until it has left it, and a tank needs free floor at the exit.
  // Room field `carbon`: { turn: 'd' (letters of turning pairs), swap: { pairs: 'ce', per, ph } (two pairs that trade partners every `per` ticks) }.
  const CP = { tankIn: 13, shellIn: 9, cool: 24, jam: 12, per: 300, warn: 90, pen: 3, aimN: 8, routeN: 30, range: 680, maxWarps: 4 };
  const LETTERS = 'acdefgh';

  const key = (cx, cy) => cy * COLS + cx;
  const d2 = (ax, ay, bx, by) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);
  const rot = (x, y, q) => (q ? [-y, x] : [x, y]);

  // ---------- links ----------
  function setLinks(st, links) {
    st.links = links;
    st.partner = st.holes.map(() => -1); st.lch = st.holes.map((h) => h.ch);
    for (const [i, j, ch] of links) { st.partner[i] = j; st.partner[j] = i; st.lch[i] = st.lch[j] = ch; }
  }
  // the two pairs of a swap group: mode 0 links each letter with itself, mode 1 crosses them
  function swapLinks(st, mode) {
    const g = st.swap, links = st.links.filter(([i]) => !g.idx.includes(i));
    const [p0, p1, q0, q1] = g.idx;
    if (mode === 0) links.push([p0, p1, g.pairs[0]], [q0, q1, g.pairs[1]]);
    else links.push([p0, q1, g.pairs[0]], [p1, q0, g.pairs[1]]);
    setLinks(st, links);
  }
  // the boss re-links every hole at random (deterministic on the sim's rng); colours follow the letters in order
  function relink(sim, st) {
    const n = st.holes.length;
    if (n < 4) return;
    const old = st.partner.slice();
    let idx = null;
    for (let tries = 0; tries < 8; tries++) {
      idx = st.holes.map((h, i) => i);
      for (let i = n - 1; i > 0; i--) { const j = (sim.rng() * (i + 1)) | 0; [idx[i], idx[j]] = [idx[j], idx[i]]; }
      let same = 0;
      for (let k = 0; k + 1 < n; k += 2) if (old[idx[k]] === idx[k + 1]) same++;
      if (same === 0) break;
    }
    const links = [];
    for (let k = 0; k + 1 < n; k += 2) links.push([idx[k], idx[k + 1], LETTERS[k >> 1]]);
    setLinks(st, links);
    st.flips++;
    ev(sim, 'expCarbonLink', { links: links.map((l) => [l[0], l[1], LETTERS.indexOf(l[2])]) });
  }
  const turns = (st, i) => st.turn.includes(st.lch[i]);

  // where a body that entered hole h at (x, y) with velocity (vx, vy) comes out: the partner, point-reflected offset (it passes through)
  function exitOf(st, h, x, y, vx, vy) {
    const j = st.partner[h.i];
    if (j < 0) return null;
    const o = st.holes[j], q = turns(st, h.i);
    const [ox, oy] = rot(h.x - x, h.y - y, q), [nvx, nvy] = rot(vx, vy, q);
    return { j, o, x: o.x + ox, y: o.y + oy, vx: nvx, vy: nvy, q };
  }

  // ---------- a shell's path with portals and ricochets (aim line, AI, the boss) ----------
  function trace(sim, st, sx, sy, ang, ric, o) {
    o = o || {};
    const STEP = 4, max = o.max || 1400, segs = [], holes = st ? st.holes : [];
    let dx = Math.cos(ang) * STEP, dy = Math.sin(ang) * STEP, x = sx, y = sy, x0 = x, y0 = y, b = 0, len = 0, warps = 0, lock = -1, fresh = 0;
    const R2 = CP.shellIn * CP.shellIn;
    while (len < max) {
      const nx = x + dx, ny = y + dy;
      if (S().solidPx(sim, nx, ny)) {
        segs.push([x0, y0, x, y]); x0 = x; y0 = y;
        if (b >= ric) return { segs, hit: null, warps, bounces: b, x, y };
        const ax = S().solidPx(sim, nx, y), ay = S().solidPx(sim, x, ny);
        if (ax && !ay) dx = -dx; else if (ay && !ax) dy = -dy; else { dx = -dx; dy = -dy; }
        b++; fresh = 0;
        continue;
      }
      x = nx; y = ny; len += STEP; fresh += STEP;
      if (lock >= 0) { const L = holes[lock]; if (d2(x, y, L.x, L.y) > (CP.shellIn + 4) * (CP.shellIn + 4)) lock = -1; }
      else {
        for (const h of holes) {
          if (d2(x, y, h.x, h.y) >= R2) continue;
          const e = exitOf(st, h, x, y, dx, dy);
          if (!e) break;
          segs.push([x0, y0, h.x, h.y]);
          x = e.x; y = e.y; dx = e.vx; dy = e.vy; x0 = e.o.x; y0 = e.o.y; lock = e.j; warps++; fresh = 0;
          if (warps > CP.maxWarps) return { segs, hit: null, warps, bounces: b, x, y };
          break;
        }
      }
      if (o.tanks) {
        for (const t of sim.tanks) {
          if (!t.alive || (t === o.shooter && b === 0 && warps === 0 && len < 40)) continue;
          const rr = t.r + 3;
          if (d2(x, y, t.x, t.y) < rr * rr) { segs.push([x0, y0, x, y]); return { segs, hit: t, warps, bounces: b, x, y }; }
        }
      }
      if (o.at && d2(x, y, o.at.x, o.at.y) < o.at.r * o.at.r) { segs.push([x0, y0, x, y]); return { segs, hit: o.at, warps, bounces: b, x, y }; }
    }
    segs.push([x0, y0, x, y]);
    return { segs, hit: null, warps, bounces: b, x, y };
  }

  // an angle for `t` that reaches `p` through a hole (straight in, out of its partner), or null
  function portalAim(sim, st, t, p, ric) {
    let best = null, bd = 1e9;
    for (const h of st.holes) {
      const j = st.partner[h.i];
      if (j < 0) continue;
      const dd = Math.hypot(h.x - t.x, h.y - t.y);
      if (dd < 30 || dd > CP.range) continue;
      const ang = Math.atan2(h.y - t.y, h.x - t.x), out = ang + (turns(st, h.i) ? Math.PI / 2 : 0), o = st.holes[j];
      if (Math.abs(wrap(Math.atan2(p.y - o.y, p.x - o.x) - out)) > 0.6) continue;
      if (!S().lineClear(sim, t.x, t.y, h.x, h.y)) continue;
      const r = trace(sim, st, t.x + Math.cos(ang) * (t.r + 8), t.y + Math.sin(ang) * (t.r + 8), ang, ric != null ? ric : 0, { tanks: true, shooter: t, max: 1100 });
      if (!r.hit || r.hit !== p || r.warps < 1) continue;
      const cost = dd + Math.hypot(p.x - o.x, p.y - o.y);
      if (cost < bd) { bd = cost; best = ang; }
    }
    return best;
  }

  // grid distances from a cell over walkable floor (4-way)
  function bfs(sim, cx, cy) {
    const dist = new Int16Array(COLS * ROWS).fill(-1), q = [key(cx, cy)];
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return dist;
    dist[q[0]] = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const k = q[qi], x = k % COLS, y = (k / COLS) | 0;
      for (const [ddx, ddy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + ddx, ny = y + ddy;
        if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1) continue;
        const nk = key(nx, ny);
        if (dist[nk] >= 0 || S().blockCell(sim, nx, ny)) continue;
        dist[nk] = dist[k] + 1; q.push(nk);
      }
    }
    return dist;
  }
  // the hole to drive into when it is a clearly shorter way to `p` than walking (or the only way), else -1
  function routeVia(sim, st, t, p) {
    const cell = (q) => key(Math.floor(q.x / CELL), Math.floor(q.y / CELL));
    const dT = bfs(sim, Math.floor(t.x / CELL), Math.floor(t.y / CELL)), dP = bfs(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL));
    const direct = dT[cell(p)];
    let best = -1, bv = 1e9;
    for (const h of st.holes) {
      const j = st.partner[h.i];
      if (j < 0) continue;
      const a = dT[cell(h)], b = dP[cell(st.holes[j])];
      if (a < 0 || b < 0) continue;
      const via = a + b + 1;
      if ((direct < 0 || via + 4 < direct) && via < bv) { bv = via; best = h.i; }
    }
    return best;
  }

  // is the exit circle on free floor, clear of other tanks
  function exitFree(sim, t, x, y) {
    if (x < CELL + t.r || y < CELL + t.r || x > W - CELL - t.r || y > H - CELL - t.r) return false;
    for (let cy = Math.floor((y - t.r) / CELL); cy <= Math.floor((y + t.r) / CELL); cy++)
      for (let cx = Math.floor((x - t.r) / CELL); cx <= Math.floor((x + t.r) / CELL); cx++) if (S().blockCell(sim, cx, cy)) return false;
    for (const q of sim.tanks) if (q !== t && q.alive && d2(q.x, q.y, x, y) < (q.r + t.r + 2) * (q.r + t.r + 2)) return false;
    return true;
  }
  // which bodies travel: grounded ones (onTank only sees those); the Wyrm's chained body does not, nor a Colossus mid-jump or reeling,
  // nor the boss tank unless its barrier fights through the holes
  function travels(sim, t) {
    if (t.form === 'wyrm' || t.jump || t.grap) return false;
    if (t.bossBody) { const b = sim.exp.boss; return !!(b && b.travel); }
    return true;
  }

  function warpTank(sim, st, t, h) {
    const e = exitOf(st, h, t.x, t.y, t.vx, t.vy), clock = sim.exp.clock;
    if (!e) return false;
    if (!exitFree(sim, t, e.x, e.y)) {
      t.cpT = clock + CP.jam;
      if (!(clock - (t.cpJam || -99) < 40)) ev(sim, 'expCarbonJam', { x: e.o.x, y: e.o.y, i: e.j });
      t.cpJam = clock;
      return false;
    }
    const fx = t.x, fy = t.y;
    t.x = e.x; t.y = e.y; t.vx = e.vx; t.vy = e.vy;
    if (e.q) { t.hull += Math.PI / 2; if (t.team !== 'p') t.turret += Math.PI / 2; }
    t.cpL = e.j; t.cpT = clock + CP.cool;
    S().resolveWalls(sim, t);
    if (t.ai) { t.ai.path = null; t.ai.repath = 0; t.ai.cpGoal = -1; t.ai.cpRouteT = 20; }
    st.travels++;
    if (t.team === 'p' && sim.exp.run.carbon) sim.exp.run.carbon.warps++;
    ev(sim, 'expCarbonWarp', { x: fx, y: fy, x2: t.x, y2: t.y, i: h.i, j: e.j, id: t.id, team: t.team, q: e.q ? 1 : 0 });
    return true;
  }

  M.register({
    id: 'carbon', label: 'Portal pairs',
    howto: ['Portal pairs', 'a tank or shell entering a punched hole leaves its partner (same colour and symbol) with its heading; arrow holes turn it a quarter; some pairs trade partners on a cycle'],
    symbols: { a: 'floor', c: 'floor', d: 'floor', e: 'floor', f: 'floor', g: 'floor', h: 'floor' },

    parse(room, cells, err) {
      const cfg = room.carbon || {}, by = {};
      for (const c of cells) (by[c.ch] ||= []).push(c);
      for (const ch of Object.keys(by)) if (by[ch].length !== 2) err(`hole ${ch} appears ${by[ch].length} times (holes come in pairs)`);
      const turn = cfg.turn || '';
      for (const ch of turn) if (!by[ch] || by[ch].length !== 2) err(`turning pair ${ch} has no two holes`);
      let swap = null;
      if (cfg.swap) {
        const ps = cfg.swap.pairs || '', per = cfg.swap.per || CP.per;
        if (ps.length !== 2 || ps.split('').some((ch) => !by[ch] || by[ch].length !== 2)) err(`swap pairs "${ps}" must name two pairs`);
        else if (ps.split('').some((ch) => turn.includes(ch))) err(`swap pair ${ps} cannot also turn`);
        if (!(per >= 120)) err(`swap period ${per} (at least 120 ticks)`);
        swap = { pairs: ps, per, ph: cfg.swap.ph || 0 };
      }
      return { holes: cells.filter((c) => by[c.ch].length === 2).map((c) => ({ ch: c.ch, cx: c.cx, cy: c.cy })), turn, swap };
    },
    room(sim, cfg) {
      const holes = cfg.holes.map((h, i) => ({ i, ch: h.ch, cx: h.cx, cy: h.cy, x: (h.cx + 0.5) * CELL, y: (h.cy + 0.5) * CELL }));
      const st = { holes, turn: cfg.turn, swap: null, mode: 0, toSwap: 0, flips: 0, travels: 0, shells: 0, links: [], partner: [], lch: [] };
      const links = [];
      for (const ch of LETTERS) { const two = holes.filter((h) => h.ch === ch); if (two.length === 2) links.push([two[0].i, two[1].i, ch]); }
      setLinks(st, links);
      if (cfg.swap) {
        const [a, b] = cfg.swap.pairs.split(''), A = holes.filter((h) => h.ch === a), B = holes.filter((h) => h.ch === b);
        st.swap = { pairs: cfg.swap.pairs, per: cfg.swap.per, ph: cfg.swap.ph, idx: [A[0].i, A[1].i, B[0].i, B[1].i] };
        const c = sim.exp.clock + cfg.swap.ph;
        st.mode = Math.floor(c / cfg.swap.per) % 2;
        st.toSwap = cfg.swap.per - (c % cfg.swap.per);
        swapLinks(st, st.mode);
      }
      return st;
    },
    run: () => ({ warps: 0 }),

    pre(sim, st) {
      const g = st.swap;
      if (!g) return;
      const c = sim.exp.clock + g.ph, mode = Math.floor(c / g.per) % 2;
      st.toSwap = g.per - (c % g.per);
      if (st.toSwap === CP.warn) ev(sim, 'expCarbonWarn', { idx: g.idx });
      if (mode !== st.mode) {
        st.mode = mode; st.flips++;
        swapLinks(st, mode);
        ev(sim, 'expCarbonSwap', { mode, idx: g.idx });
      }
    },
    // shells, every sub-step: in through a hole, out of its partner, ricochets kept
    shellStep(sim, st, s) {
      if (!st.holes.length) return false;
      if (s.cpL != null) {
        const L = st.holes[s.cpL];
        if (d2(s.x, s.y, L.x, L.y) <= (CP.shellIn + 4) * (CP.shellIn + 4)) return false;
        s.cpL = null;
      }
      const R2 = CP.shellIn * CP.shellIn;
      for (const h of st.holes) {
        if (d2(s.x, s.y, h.x, h.y) >= R2) continue;
        const e = exitOf(st, h, s.x, s.y, s.vx, s.vy);
        if (!e) return false;
        const fx = s.x, fy = s.y;
        s.x = e.x; s.y = e.y; s.vx = e.vx; s.vy = e.vy; s.cpL = e.j; s.cpN = (s.cpN || 0) + 1;
        if (s.ang != null) s.ang = Math.atan2(s.vy, s.vx);
        st.shells++;
        ev(sim, 'expCarbonShell', { x: fx, y: fy, x2: s.x, y2: s.y, i: h.i, j: e.j, team: s.team });
        return false;
      }
      return false;
    },
    // tanks, every tick
    onTank(sim, st, t) {
      if (!st.holes.length) return;
      const clock = sim.exp.clock;
      if (t.cpL != null) {
        const L = st.holes[t.cpL];
        if (L && d2(t.x, t.y, L.x, L.y) <= (CP.tankIn + 6) * (CP.tankIn + 6)) return;
        t.cpL = null;
      }
      if (t.cpT > clock || !travels(sim, t)) return;
      const R2 = CP.tankIn * CP.tankIn;
      for (const h of st.holes) if (d2(t.x, t.y, h.x, h.y) < R2) { warpTank(sim, st, t, h); return; }
    },

    // ---- AI: holes cost a little (no accidental trips); aim and chase through them on purpose ----
    penalty(sim, st, pen) { for (const h of st.holes) pen[key(h.cx, h.cy)] += CP.pen; },
    aiAdjust(sim, st, t, cmd) {
      if (!st.holes.length) return;
      const ai = t.ai, d = t.def, p = RY.AI.target(sim, t);
      if (!p || !p.alive) return;
      // shoot: no line of sight, no bank solution of its own: a straight shot into a hole whose partner looks at the player
      if (!ai.los && d.fire !== 'mortar' && !(d.bank && ai.sol)) {
        if (!(ai.cpAimT > 0)) { ai.cpAimT = CP.aimN; ai.cpAim = portalAim(sim, st, t, p, d.ric); } else ai.cpAimT--;
        if (ai.cpAim != null && !cmd.fire) {
          cmd.aim = ai.cpAim;
          if (t.grace <= 0 && t.cool <= 0 && Math.abs(wrap(ai.cpAim - t.turret)) < 0.06) { cmd.fire = true; ai.cpShots = (ai.cpShots || 0) + 1; }
          if (d.speed > 0) cmd.speed = Math.min(cmd.speed || 1, 0.5);
        }
      } else ai.cpAim = null;
      // never fire a shot that comes back out of a hole into itself
      if (cmd.fire) {
        const r = trace(sim, st, t.x + Math.cos(t.turret) * (t.r + 8), t.y + Math.sin(t.turret) * (t.r + 8), t.turret, d.ric, { tanks: true, shooter: t, max: 1100 });
        if (r.hit === t && r.warps > 0) { cmd.fire = false; ai.cpHeld = (ai.cpHeld || 0) + 1; }
      }
      // chase: when a hole is clearly the shorter way to the player, drive into it
      if ((d.move === 'chase' || d.move === 'sapper') && d.speed > 0 && !ai.esc && !ai.nudge) {
        if (!(--ai.cpRouteT > 0)) { ai.cpRouteT = CP.routeN; ai.cpGoal = routeVia(sim, st, t, p); }
        if (ai.cpGoal >= 0 && !(ai.los && Math.hypot(p.x - t.x, p.y - t.y) < (d.keep || 0) + 60)) {
          if (ai.dodgeOn && RY.AI.dodgeVec(sim, t)) return;
          if (RY.AI.nearestMine(sim, t, C.MINE.blast - 5)) return;
          const h = st.holes[ai.cpGoal];
          RY.AI.follow(sim, t, h.x, h.y, cmd, 1);
          ai.cpChase = (ai.cpChase || 0) + 1;
        }
      }
    },

    // ---- co-op: links, swap mode and countdown; the travels themselves are just positions ----
    pack: (sim, st) => [st.mode, st.toSwap, st.flips, st.holes.length].concat(st.partner, st.lch.map((ch) => LETTERS.indexOf(ch))),
    unpack(sim, st, a, b, k, span, n) {
      st.mode = n[0]; st.toSwap = n[1]; st.flips = n[2];
      const N = n[3];
      if (N !== st.holes.length) return;
      for (let i = 0; i < N; i++) { st.partner[i] = n[4 + i]; st.lch[i] = LETTERS[n[4 + N + i]] || st.holes[i].ch; }
    },
    apply(sim, st, e) { if (e.type === 'expCarbonSwap' || e.type === 'expCarbonLink') st.lastFlip = e.type; },

    boss: makeBoss()
  });

  // ================================================================== the Carbon Twin
  // A super tank on the sim's tank entity (RY.ExpMods.bossTank). Barrier 1, the copy: it mirrors the marked player through the arena's centre
  // and answers every shell with a copy along the mirrored line; the room is point-symmetric, the holes are not. Barrier 2, duplicate: a bold
  // Twin (the real one, stamped) and a faint carbon blank fight through the holes and trade places. Barrier 3, transposition: a stamp ring
  // closes on the Twin and the player and swaps them (and re-links the holes); hull hits only count in the window after a swap.
  function makeBoss() {
    const B = {
      r: 22, home: { x: W / 2, y: 230 }, delay: 24, quiet: 300, glint: 30, follow: 3.0, ret: 24, iframes: 40,
      trade: 360, tradeTel: 50, ghostCd: 150, ghostGlint: 24, ghostSpeed: 1.5,
      stampPer: 330, stampTel: 80, window: 180, first: 150
    };
    const STATES = ['dormant', 'wake', 'fight', 'dead'], SUBS = ['copy', 'smear', 'duo', 'merge', 'trans'];
    const st = (sim) => sim.exp.carbon;
    const marked = (sim, b) => { const ps = sim.players || [sim.player]; return ps[b.mark] || sim.player; };
    function remark(sim, b, first) {
      const ps = sim.players || [sim.player], n = ps.length;
      for (let k = first ? 0 : 1; k <= n; k++) { const i = (b.mark + k) % n; if (ps[i] && ps[i].alive) { b.mark = i; return; } }
    }
    function fire(sim, b, from, ang, o) {
      const t = b.tank;
      const reach = from.r + (o.reach || 8);
      let x = from.x + Math.cos(ang) * reach, y = from.y + Math.sin(ang) * reach;
      if (S().solidPx(sim, x, y)) { x = from.x; y = from.y; }
      const s = S().spawnShell(sim, { x, y, ang, speed: o.speed || 4.8, ric: o.ric != null ? o.ric : 1, owner: o.owner != null ? o.owner : t.id, team: 'e', kind: 'boss' });
      s.carbon = o.kind || 'copy'; s.skip = new Set([t.id]);
      if (from === t) t.recoil = 1;
      return s;
    }
    function aimAt(sim, b, from, p) {
      const direct = Math.atan2(p.y - from.y, p.x - from.x);
      if (S().lineClear(sim, from.x, from.y, p.x, p.y)) return direct;
      const via = portalAim(sim, st(sim), from, p, 1);
      return via != null ? via : direct;
    }
    function moveToward(sim, t, x, y, sp) {
      const dx = x - t.x, dy = y - t.y, d = Math.hypot(dx, dy);
      if (d > 0.01) { const k = Math.min(1, sp / d); t.x += dx * k; t.y += dy * k; t.tread = (t.tread || 0) + Math.min(d, sp); }
      t.vx = t.vy = 0;
      S().resolveWalls(sim, t);
    }

    return {
      title: () => ({ name: 'The Carbon Twin', sub: 'mirror-copy tank' }),
      wake: 40,
      at: { x: W / 2, y: H / 2 },
      bar: { x0: 40, x1: W - 40 },
      phases: (cfg) => [{ hp: cfg.hp1 || 6, trans: 120 }, { hp: cfg.hp2 || 6, trans: 120 }, { hp: cfg.hp3 || 5 }],
      parse(cfg, err) { for (const k of ['hp1', 'hp2', 'hp3']) if (cfg[k] != null && !(cfg[k] > 0)) err(`${k} ${cfg[k]}`); },
      init(sim) {
        const b = { t: 0, wakeT: 0, x: W / 2, y: H / 2, sub: 'copy', mark: 0, q: [], quietT: 0, glint: 0, ret: 0, gx: 0, gy: 0, gh: 0, gt: 0, gcd: B.ghostCd, gg: 0,
          tradeT: B.trade, tel: 0, win: 0, next: B.first, n: 0, travel: false, away: false, stun: 0, fa: 0, hits: 0, deflects: 0, copies: 0, swaps: 0, trades: 0, ghostShots: 0, gai: {} };
        remark(sim, b, true);
        const p = marked(sim, b), t = M.bossTank(sim, b, 'carbontwin', W - p.x, H - p.y);
        t.frozen = true; t.grace = 0; t.hull = p.hull + Math.PI; t.turret = p.turret + Math.PI;
        S().resolveWalls(sim, t);
        b.x = t.x; b.y = t.y;
        return b;
      },
      step(sim, b) {
        b.t++;
        if (b.hitT > 0) b.hitT--;
        const t = b.tank;
        if (b.state === 'wake') { if (++b.wakeT >= 60) b.state = 'fight'; if (t) { b.x = t.x; b.y = t.y; } return; }
        if (b.state !== 'fight' || !t) return;
        // Time Fold slows the Twin with everything else
        const fk = sim.foldK || 1;
        if (fk < 1) { b.fa += fk; if (b.fa < 1) return; b.fa -= 1; }
        if (b.stun > 0) { b.stun--; t.frozen = true; b.x = t.x; b.y = t.y; return; }
        // its own shells never hit it; a hit is answered by a stamped fan and opens a short armour window (a second hit inside it is refunded,
        // so contact attacks that land every tick count once)
        for (const s of sim.shells) if (s.owner === t.id && !s.skip) s.skip = new Set([t.id]);
        const clk = sim.exp.clock;
        if (b.hpPh === b.phase && b.hp < b.hpSeen && !(b.trans > 0)) {
          if (clk - b.hitAt < B.iframes) b.hp = b.hpSeen;
          else { b.hitAt = clk; b.hits++; b.ret = B.ret; t.iframes = Math.max(t.iframes, B.iframes); ev(sim, 'expCarbonGlint', { x: t.x, y: t.y, ang: t.turret, ret: 1 }); }
        } else if (t.iframes === 30 && b.away) { b.deflects++; t.iframes = B.iframes; ev(sim, 'expCarbonDeflect', { x: t.x, y: t.y }); }
        b.hpSeen = b.hp; b.hpPh = b.phase;
        const p = marked(sim, b);
        if (!p.alive) remark(sim, b, false);
        if (b.ret > 0 && --b.ret === 0 && p.alive) {
          const a = Math.atan2(p.y - t.y, p.x - t.x);
          // spread wide enough at the muzzle that the three never cancel each other
          for (const da of [-0.32, 0, 0.32]) fire(sim, b, t, a + da, { kind: 'fan', ric: 0, reach: 16 });
          ev(sim, 'expCarbonFan', { x: t.x, y: t.y, ang: a });
        }
        if (b.trans > 0) {
          // the transition: it smears back to the reset point above the pillar; the blank folds into it
          moveToward(sim, t, B.home.x, B.home.y, 3.2);
          if (b.sub === 'merge') { b.gx += (t.x - b.gx) * 0.08; b.gy += (t.y - b.gy) * 0.08; }
          b.x = t.x; b.y = t.y;
          return;
        }
        if (b.sub === 'copy') stepCopy(sim, b, t, p);
        else if (b.sub === 'duo') stepDuo(sim, b, t, p);
        else if (b.sub === 'trans') stepTrans(sim, b, t, p);
        b.x = t.x; b.y = t.y;
      },
      phaseEnd(sim, b, phase) {
        const t = b.tank;
        b.q = []; b.glint = 0; b.ret = 0; b.travel = false; b.tel = 0; b.win = 0; b.away = false;
        if (t) { t.frozen = true; t.ai = {}; t.cpL = null; }
        b.sub = phase === 1 ? 'smear' : 'merge';
        if (phase === 2) relink(sim, st(sim));
        ev(sim, 'expCarbonSmear', { x: b.x, y: b.y, phase });
      },
      phaseStart(sim, b, phase) {
        const t = b.tank;
        remark(sim, b, false);
        b.t = 0; b.travel = true;
        if (phase === 2) {
          b.sub = 'duo'; b.tradeT = B.trade; b.gcd = B.ghostCd; b.gai = {};
          const flip = sim.rng() < 0.5;
          t.x = B.home.x; t.y = flip ? H - B.home.y : B.home.y;
          b.gx = W - t.x; b.gy = H - t.y; b.gh = t.hull + Math.PI; b.gt = b.gh;
          t.frozen = false; t.ai = {}; t.grace = 30;
          ev(sim, 'expCarbonSplit', { x: t.x, y: t.y, gx: b.gx, gy: b.gy });
        } else {
          b.sub = 'trans'; b.next = B.first; b.away = true;
          t.def = Object.assign({}, RY.TANKS.carbontwin, { speed: 2.1, cooldown: 55, dodge: 0.7, keep: 200 });
          t.frozen = false; t.ai = {}; t.grace = 30;
        }
      },
      points: () => [],
      damage: (kind, n) => (kind === 'tank' ? Math.min(n, 1) : 0),
      die(sim, b) { b.state = 'dead'; b.away = false; ev(sim, 'expCarbonDown', { x: b.x, y: b.y }); },
      affect(sim, b, what) { if (what === 'stun') b.stun = 60; },
      // player shells that meet the faint blank are blotted out (it takes no damage)
      shellHit(sim, b, s, x, y, wall) {
        if (wall || b.sub !== 'duo' || b.trans > 0 || s.team !== 'p') return false;
        if (d2(x, y, b.gx, b.gy) >= (B.r + 3) * (B.r + 3)) return false;
        s.alive = false;
        ev(sim, 'expCarbonBlank', { x, y });
        return true;
      },
      // the stamp also lands on a flying or submerged player
      reach(sim, b, x, y, r, layer, ahead) {
        if (b.sub !== 'trans' || !(b.tel > 0) || b.tel > (ahead || 0) + 1) return null;
        const p = marked(sim, b);
        return Math.hypot(x - p.x, y - p.y) < 50 + r ? 'cstamp' + b.n : null;
      },
      danger: (sim, b, x, y, rad, soon) => b.sub === 'trans' && b.tel > 0 && b.tel <= soon && Math.hypot(x - b.x, y - b.y) < 60 + rad,
      pack: (b) => [STATES.indexOf(b.state), b.t, b.hp, Math.round(b.x), Math.round(b.y), Math.round(b.gx), Math.round(b.gy), Math.round(b.gh * 100), b.mark, SUBS.indexOf(b.sub),
        b.tel, b.win, b.tradeT, b.glint, b.ret, b.away ? 1 : 0, b.wakeT, b.hitT || 0, b.gg, b.n, b.stun],
      unpack(b, a) {
        Object.assign(b, { state: STATES[a[0]], t: a[1], hp: a[2], x: a[3], y: a[4], gx: a[5], gy: a[6], gh: a[7] / 100, mark: a[8], sub: SUBS[a[9]],
          tel: a[10], win: a[11], tradeT: a[12], glint: a[13], ret: a[14], away: !!a[15], wakeT: a[16], hitT: a[17], gg: a[18], n: a[19], stun: a[20] });
      },
      apply(sim, b, e) {
        const s = sim.exp.carbon;
        if (e.type === 'expCarbonLink' && s) setLinks(s, e.links.map((l) => [l[0], l[1], LETTERS[l[2]]]));
      }
    };

    // ---- barrier 1: the copy ----
    function stepCopy(sim, b, t, p) {
      t.frozen = true;
      if (p.alive) {
        moveToward(sim, t, W - p.x, H - p.y, B.follow);
        t.hull = p.hull + Math.PI; t.turret = p.turret + Math.PI;
      }
      // every new shell of the marked player is answered from the Twin along the mirrored line, a moment later
      let fired = false;
      for (const s of sim.shells) {
        if (s.team !== 'p' || s.owner !== p.id || s.cpSeen) continue;
        s.cpSeen = 1;
        if (s.age > 3) continue;
        b.q.push({ at: b.t + B.delay, ang: Math.atan2(s.vy, s.vx) + Math.PI, sp: Math.hypot(s.vx, s.vy), ric: s.ric });
        fired = true;
      }
      if (fired) b.quietT = 0; else b.quietT++;
      while (b.q.length && b.q[0].at <= b.t) {
        const c = b.q.shift();
        fire(sim, b, t, c.ang, { speed: c.sp, ric: c.ric });
        b.copies++;
        ev(sim, 'expCarbonCopy', { x: t.x, y: t.y, ang: c.ang });
      }
      // a player who never shoots gets a stamped shot after a glint
      if (b.glint > 0) {
        if (--b.glint === 0 && p.alive) { const a = aimAt(sim, b, t, p); fire(sim, b, t, a, { kind: 'stamp' }); ev(sim, 'expCarbonCopy', { x: t.x, y: t.y, ang: a, quiet: 1 }); }
      } else if (b.quietT >= B.quiet) { b.quietT = 0; b.glint = B.glint; ev(sim, 'expCarbonGlint', { x: t.x, y: t.y, ang: t.turret }); }
    }

    // ---- barrier 2: duplicate ----
    function stepDuo(sim, b, t, p) {
      // the faint blank: keeps its distance from the player, fires through the holes after a glint
      if (p.alive) {
        const g = { x: b.gx, y: b.gy, r: B.r, team: 'e', hover: false, ai: b.gai, def: { speed: B.ghostSpeed } }, dist = Math.hypot(p.x - g.x, p.y - g.y), cmd = { mx: 0, my: 0, speed: 1 };
        if (dist > 260) RY.AI.follow(sim, g, p.x, p.y, cmd, 1);
        else if (dist < 170) { cmd.mx = (g.x - p.x) / (dist || 1); cmd.my = (g.y - p.y) / (dist || 1); }
        g.x += cmd.mx * B.ghostSpeed; g.y += cmd.my * B.ghostSpeed;
        S().resolveWalls(sim, g);
        b.gx = g.x; b.gy = g.y;
        if (b.t % 6 === 0 || b.gw == null) b.gw = aimAt(sim, b, g, p);
        const want = b.gw;
        b.gt = S().turnToward(b.gt, want, 0.06);
        if (cmd.mx || cmd.my) b.gh = S().turnToward(b.gh, Math.atan2(cmd.my, cmd.mx), 0.12);
        if (b.gg > 0) {
          if (--b.gg === 0) {
            const s = fire(sim, b, g, b.gt, { kind: 'blank', owner: -900 });
            s.skip = new Set([t.id]);
            b.ghostShots++;
            ev(sim, 'expCarbonCopy', { x: g.x, y: g.y, ang: b.gt, ghost: 1 });
          }
        } else if (--b.gcd <= 0 && Math.abs(wrap(want - b.gt)) < 0.12) { b.gcd = B.ghostCd; b.gg = B.ghostGlint; ev(sim, 'expCarbonGlint', { x: g.x, y: g.y, ang: b.gt, ghost: 1 }); }
      }
      // every few seconds the two trade places, after a linked shimmer
      if (--b.tradeT === B.tradeTel) ev(sim, 'expCarbonTradeWarn', { x: t.x, y: t.y, gx: b.gx, gy: b.gy });
      if (b.tradeT <= 0) {
        b.tradeT = B.trade;
        const x = t.x, y = t.y;
        t.x = b.gx; t.y = b.gy; b.gx = x; b.gy = y;
        S().resolveWalls(sim, t);
        if (t.ai) { t.ai.path = null; t.ai.repath = 0; }
        b.trades++;
        ev(sim, 'expCarbonTrade', { x: t.x, y: t.y, gx: b.gx, gy: b.gy });
      }
    }

    // ---- barrier 3: transposition ----
    function stepTrans(sim, b, t, p) {
      if (b.win > 0) { if (--b.win === 0) { b.away = true; ev(sim, 'expCarbonSeal', { x: t.x, y: t.y }); } return; }
      if (b.tel > 0) {
        if (--b.tel > 0) return;
        b.n++;
        if (p.alive && M.grounded(p) && p.form !== 'wyrm') {
          const px = p.x, py = p.y;
          p.x = t.x; p.y = t.y; p.vx = p.vy = 0;
          t.x = px; t.y = py;
          S().resolveWalls(sim, p); S().resolveWalls(sim, t);
          if (t.ai) { t.ai.path = null; t.ai.repath = 0; }
          b.swaps++;
          ev(sim, 'expCarbonTranspose', { x: t.x, y: t.y, px: p.x, py: p.y });
        } else {
          // a body the swap cannot carry (flying, hovering, submerged, the Wyrm) takes the stamp where it is
          if (p.alive) M.hurt(sim, p, { cause: -20, shot: 'cstamp' + b.n });
          ev(sim, 'expCarbonStampHit', { x: p.x, y: p.y });
        }
        relink(sim, st(sim));
        b.win = B.window; b.away = false; b.next = B.stampPer;
        return;
      }
      if (--b.next <= 0 && p.alive) { b.tel = B.stampTel; ev(sim, 'expCarbonRing', { x: t.x, y: t.y, px: p.x, py: p.y }); }
    }
  }

  // the boss tank type: kept out of the Tank Showcase and off the Warden's hit pips
  RY.TANKS.carbontwin = Object.assign({}, RY.TANKS.player, {
    name: 'Carbon Twin', color: '#2c3170', dark: '#141742', r: 22, hp: 1, speed: 1.6, turn: 0.06, shellSpeed: 4.8, ric: 1, cooldown: 70, maxShells: 3, maxMines: 0,
    aimErr: 0.03, lead: 0.4, dodge: 0.5, move: 'chase', keep: 240, bank: true, scan: 24, fireKind: 'boss', burst: 'single', fire: 'direct', tier: 6, expBoss: true
  });

  // ================================================================== the expedition
  // the boss room is point-symmetric through the arena's centre (rows k and 13 - k mirrored); the holes are placed asymmetrically on top
  const mirrorRows = (top) => top.concat(top.slice().reverse().map((r) => r.split('').reverse().join('')));
  const put = (rows, list) => {
    const out = rows.slice();
    for (const [ch, k, c] of list) { const r = out[k], idx = c + (c >= 8) + (c >= 16); out[k] = r.slice(0, idx) + ch + r.slice(idx + 1); }
    return out;
  };
  const BOSS_ROWS = put(mirrorRows([
    '........ ........ ........',
    '........ ........ ........',
    '..##.... ....#... ........',
    '..#..... ....#... .....#..',
    '........ ........ .....#..',
    '........ ........ ........',
    '......#. ...##... ........']), [['a', 1, 5], ['a', 12, 14], ['c', 4, 20], ['c', 8, 3], ['d', 5, 10], ['d', 10, 19]]);

  RY.Rooms.add({
    id: 'carbon', name: 'Carbon Copy Annex', blurb: 'Punched holes link in pairs; the Twin answers every shot you fire.', order: 80, mods: ['carbon'], tags: ['Hard'],
    palette: { floor: '#23274d', floor2: '#262b54', line: 'rgba(150,170,255,0.06)', wall: '#efe7cf', wallTop: '#fbf6e6', wallSide: '#c8bd9b', brk: '#c9473f', brkTop: '#e0675c', brkSide: '#8e2b26' },
    rooms: [
      { name: 'Intake Tray', exit: { side: 'R', at: 6, n: 3 }, rows: [
        '........ .#...... ........',
        '........ .#...... ........',
        '........ .#...... ........',
        '...a.... .#...a.. .....S..',
        '........ .#...... ........',
        '........ .#...... ..##....',
        'P....... .#...... ..##....',
        '........ .#...... ........',
        '........ .#...... ........',
        '.....c.. .#...c.. ........',
        '........ .#...... ......D.',
        '........ .#...... ........',
        '........ ........ ........',
        '........ ........ ........'] },
      { name: 'Collation Room', exit: { side: 'R', at: 10, n: 3 }, rows: [
        '........ ........ ........',
        '..a..... ...#.... ...M....',
        '........ ...#.... ........',
        '######.. ...#.... ..######',
        '........ ...#.... ........',
        '........ ........ ...c....',
        '........ ...a.... .....J..',
        '........ ........ ........',
        '..##.... ...#.... ..######',
        '..##.... ...#.... ........',
        '........ ...#.... ...E....',
        '..c..... ...#.... ........',
        '........ ...#.... ..D.....',
        '........ ........ ........'] },
      { name: 'Quarter Turn', sealed: true, exit: { side: 'R', at: 3, n: 3 }, carbon: { turn: 'd' }, rows: [
        '........ ........ ........',
        '........ ........ ....H...',
        '...d.... ........ ........',
        '........ ..####.. ........',
        '..####.. ..#..#.. .....M..',
        '........ ..#..#.. ........',
        '........ ....a... ...##...',
        '........ ........ ...##...',
        '........ ..#..#.. ........',
        '........ ..#..#.. ..I.....',
        '........ ..####.. ........',
        '..a..... ........ ....d...',
        '........ ........ ..Z.....',
        '........ ...B.... ........'] },
      { name: 'Night Shift', exit: { side: 'R', at: 10, n: 3 }, carbon: { swap: { pairs: 'ce', per: 300, ph: 120 } }, gates: [{ w: 'T', at: 17, th: 1, ph: 100 }], rows: [
        '........ ........ ........',
        '........ ..c..... ....R...',
        '........ ........ ........',
        '...>>>>e ...##... ..####..',
        '........ ...##... ........',
        '..####.. ........ ...E....',
        '........ ..M..... ........',
        '........ ........ ..##....',
        '....e... ...##... ..##..J.',
        '........ ...##... ........',
        '..x..... ........ ........',
        '........ ....c... ...Q....',
        '....bb.. ........ ........',
        '........ ...Z.... ........'] },
      { name: 'Master Copy', boss: { mod: 'carbon' }, rows: BOSS_ROWS }
    ]
  });

  RY.Carbon = { CP, trace, portalAim, routeVia, exitOf, relink, setLinks, LETTERS };
})();
