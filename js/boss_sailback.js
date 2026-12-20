(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TAU = Math.PI * 2;
  const W = COLS * CELL, H = ROWS * CELL;
  const S = () => RY.Sim, ART = () => RY.SailbackArt;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const clamp01 = (v) => clamp(v, 0, 1);
  const lerp = (a, b, k) => a + (b - a) * k;
  const sst = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const turn = (a, b, r) => { const d = wrap(b - a); return Math.abs(d) <= r ? b : a + Math.sign(d) * r; };

  // The Sailback: rules of the creature. It lives as the room-5 boss of Tidewater Basin (js/exp_tidewater.js drives it through
  // `hooks`: damage, blocked, breach). Ticks at 60/s, distances in px.
  const SB = RY.SB = {
    HP: 36, DC_MULT: 3, CAP: 3, ABILITY_BUDGET: 4, SAIL: 1, MOUTH: 3, MINE: 3, STAGGER_HITS: 3, STAGGER: 180,
    WUP: [-0.16, -0.7], STRIDE: [15, 17, 19], HALF: 48, FLARE: 9, MOUTH_R: 17, RING: 72, RING_GROW: 10, NAV: 46, REST: 0.25,
    SPEED_MUL: 1, COOL: [150, 130, 110], BIG_CD: 420, CHAIN_GAP: 60, WAKE: 90, CONTACT: 0.8,
    CLUB: { wind: 66, swing: 14, rec: 40, arc: 1.7, r: 22 },
    SPIT: { wind: 54, lock: 34, rec: 36, n: [5, 7, 7], speed: 2.1, spread: 0.2, rad: 5, open: 24, gape: 30 },
    BEAM: { charge: 78, aim: 24, lock: 66, fire: 150, rec: 40, sweep: [Math.PI / 3, Math.PI / 3, Math.PI / 2], half: 12, lat: 12, share: 0.38 },
    DIVE: { sink: 40, travel: 150, near: 220, ripple: 60, r: 80, surf: 30, speed: 2.6, rec: 40 },
    ROAR: { wind: 60, total: 100, r: 340, push: 7, adds: 3, grace: 40 },
    WADE: { speed: 2.4, r: 50, sink: 0.25 },
    DEATH: 230,
    // shells and kills are credited to this id; events start with EV (routed to the Tidewater Basin mod)
    ID: -77, EV: 'expTidewaterSb'
  };

  // ---------- world shapes ----------
  const toW = (sb) => { const c = Math.cos(sb.a), s = Math.sin(sb.a); return (x, y) => [sb.x + x * c - y * s, sb.y + x * s + y * c]; };
  function pose(sb, tick, over) {
    const c = Math.cos(-sb.a), s = Math.sin(-sb.a), W0 = SB.WUP;
    const o = { T: tick || 0, walk: sb.walk, tail: sb.tail, jaw: sb.jaw, glow: sb.glow, neck: sb.neck, sink: sb.sink, rot: sb.a, up: [W0[0] * c - W0[1] * s, W0[0] * s + W0[1] * c], stride: SB.STRIDE[sb.phase - 1], lift: 2.2, torn: sb.torn, lit: sb.lit, flash: sb.flash };
    return over ? Object.assign(o, over) : o;
  }
  // everything in world coordinates
  function worldGeom(sb, tick, over) {
    const g = ART().geom(pose(sb, tick, over)), w = toW(sb);
    const pt = (q) => w(q.x, q.y), circ = (q) => { const p = pt(q); return { x: p[0], y: p[1], r: q.r, k: q.k }; };
    const m = g.mouth, mp = w(m.x, m.y);
    return {
      chain: g.chain.map(circ), limbs: g.limbs.map(circ), club: Object.assign(circ(g.club), { a: g.club.a + sb.a }),
      feet: g.feet.map((f) => { const p = w(f.x, f.y); return { x: p[0], y: p[1], up: f.up, fore: f.fore, side: f.side }; }),
      sail: g.sail.map((q) => q.map((p) => w(p[0], p[1]))), mouth: { x: mp[0], y: mp[1], a: m.a + sb.a }, head: { x: w(g.head.x, g.head.y)[0], y: w(g.head.x, g.head.y)[1], a: g.head.a + sb.a }
    };
  }
  function inPoly(poly, x, y) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) r = !r;
    }
    return r;
  }
  // the pleats flare a little past their drawn outline, so a shell grazing the edge still counts
  function onSail(poly, x, y) {
    if (Math.abs(x - poly[0][0]) > 75 || Math.abs(y - poly[0][1]) > 75) return false;
    if (inPoly(poly, x, y)) return true;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, k = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / l2, 0, 1);
      if (Math.hypot(x - a[0] - dx * k, y - a[1] - dy * k) < SB.FLARE) return true;
    }
    return false;
  }
  const refresh = (sim, sb) => (sb.G = worldGeom(sb, sim.tick));
  // the jaw gapes during the beam (late in the charge and while it fires), during the stagger and through the spit's rear-up
  function mouthOpen(sb) {
    const A = sb.atk;
    if (sb.state === 'stagger') return sb.jaw > 0.5;
    if (sb.state !== 'atk' || !A) return false;
    if (A.k === 'beam') return sb.jaw > 0.5 && A.t >= 36 && A.t < SB.BEAM.charge + SB.BEAM.fire + 10;
    if (A.k === 'spit') return A.t >= SB.SPIT.open && A.t < SB.SPIT.wind + 8;
    return false;
  }

  // ---------- creation ----------
  // state for one fight; o.hooks: { damage(sim, sb, d, kind, x, y) -> dealt, blocked(sim, sb), breach(sim, sb, x, y, r) }
  function make(sim, o) {
    o = o || {};
    const max = o.max || SB.HP, x = o.x != null ? o.x : W * 0.8, y = o.y != null ? o.y : H / 2;
    const sb = {
      max, hp: max, phase: 1, state: 'wake', st: 0, atk: null, cool: SB.WAKE, big: 200, last: '', x, y, a: o.a != null ? o.a : Math.PI, T: sim.tick,
      walk: SB.REST, tail: 0, neck: 0, jaw: 0, glow: 0, lit: 0, sink: 0, flash: 0, torn: new Array(ART().pleats).fill(false), tornN: 0, stagger: 0, mouthHits: 0,
      rings: [], beam: null, wave: null, G: null, path: null, pathT: 0, stuckT: 0, backT: 0, goalT: 0, mark: { x, y, t: 0 }, goal: null, untouch: false, moving: false,
      dieT: 0, rng: S().mulberry32((o.seed != null ? o.seed : sim.tick + 99) ^ 0x5A11), nav: buildNav(sim), maxStuck: 0, still: 0, over: false,
      focus: 0, focusT: -1e9, after: null, atkN: 0, breachN: 0, breachAt: null, abLog: [], hooks: o.hooks || null
    };
    refresh(sim, sb);
    return sb;
  }

  // ---------- navigation: 20 px grid, solid walls inflated by the body radius ----------
  const NG = 20, NX = W / NG, NY = H / NG;
  function buildNav(sim) {
    const blocked = new Uint8Array(NX * NY), R = SB.NAV;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const x = (i + 0.5) * NG, y = (j + 0.5) * NG;
      let bad = false;
      for (let cy = Math.max(0, Math.floor((y - R) / CELL)); cy <= Math.min(ROWS - 1, Math.floor((y + R) / CELL)) && !bad; cy++) {
        for (let cx = Math.max(0, Math.floor((x - R) / CELL)); cx <= Math.min(COLS - 1, Math.floor((x + R) / CELL)); cx++) {
          if (sim.grid[cy][cx] !== TT.WALL) continue;
          const dx = x - clamp(x, cx * CELL, cx * CELL + CELL), dy = y - clamp(y, cy * CELL, cy * CELL + CELL);
          if (dx * dx + dy * dy < R * R) { bad = true; break; }
        }
      }
      blocked[j * NX + i] = bad ? 1 : 0;
    }
    return blocked;
  }
  function findPath(sb, tx, ty) {
    const B = sb.nav, ci = (v) => clamp(Math.floor(v / NG), 0, NX - 1), cj = (v) => clamp(Math.floor(v / NG), 0, NY - 1);
    const si = ci(sb.x), sj = cj(sb.y);
    let gi = ci(tx), gj = cj(ty);
    if (B[gj * NX + gi]) {
      let best = 1e9;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (!B[j * NX + i]) { const d = (i - gi) ** 2 + (j - gj) ** 2; if (d < best) { best = d; var bi = i, bj = j; } }
      gi = bi; gj = bj;
    }
    const prev = new Int32Array(NX * NY).fill(-2), q = [sj * NX + si];
    prev[sj * NX + si] = -1;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], i = c % NX, j = (c / NX) | 0;
      if (i === gi && j === gj) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const ni = i + dx, nj = j + dy;
        if (ni < 0 || nj < 0 || ni >= NX || nj >= NY) continue;
        const n = nj * NX + ni;
        if (prev[n] !== -2 || B[n]) continue;
        if (dx && dy && (B[j * NX + ni] || B[nj * NX + i])) continue;
        prev[n] = c; q.push(n);
      }
    }
    const g = gj * NX + gi;
    if (prev[g] === -2) return null;
    const out = [];
    for (let c = g; c >= 0; c = prev[c]) out.push([(c % NX + 0.5) * NG, (((c / NX) | 0) + 0.5) * NG]);
    return out.reverse();
  }

  // ---------- targets: the player that hurt it last (for 6 s), otherwise the nearest ----------
  const players = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'p');
  // whom it hunts: a real player (either one in co-op), never another tank on the player team
  function target(sim, sb) {
    const ps = (sim.players || [sim.player]).filter((t) => t && t.alive);
    if (sb.focus && sim.tick - sb.focusT < 360) { const f = ps.find((t) => t.id === sb.focus); if (f) return f; }
    let best = null, bd = 1e9;
    for (const t of ps) { const d = Math.hypot(t.x - sb.x, t.y - sb.y); if (d < bd) { bd = d; best = t; } }
    return best || { x: W / 2, y: H / 2, r: 13, vx: 0, vy: 0 };
  }
  const isFoe = (t) => t.alive && t.team === 'p';
  const kill = (sim, t, src) => { if (!isFoe(t)) return; sim.cause = SB.ID; sim.via = null; S().damageTank(sim, t, 99, src || 'blast'); };

  // ---------- damage ----------
  // sb* event names are routed to the expedition mod as expTidewaterSb*
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type: type.startsWith('sb') ? SB.EV + type.slice(2) : type }, o));
  function tear(sim, sb, n) {
    for (let k = 0; k < n && sb.tornN < sb.torn.length - 3; k++) {
      let i = Math.floor(sb.rng() * sb.torn.length), g = 0;
      while (sb.torn[i] && g++ < 30) i = (i + 1) % sb.torn.length;
      if (!sb.torn[i]) { sb.torn[i] = true; sb.tornN++; ev(sim, 'sbTear', { idx: i, x: sb.G.sail[i][1][0], y: sb.G.sail[i][1][1] }); }
    }
  }
  const blocked = (sim, sb) => sb.state === 'dying' || sb.state === 'dead' || sb.state === 'roar' || sb.state === 'wake' || sb.state === 'wade' || sb.untouch || !!(sb.hooks && sb.hooks.blocked && sb.hooks.blocked(sim, sb));
  function applyDamage(sim, sb, base, kind, x, y, idx, who) {
    if (blocked(sim, sb)) return 0;
    const stag = sb.state === 'stagger', d = stag ? base * 2 || 1 : base;
    if (d <= 0) return 0;
    if (who != null && who > 0) { sb.focus = who; sb.focusT = sim.tick; }
    sb.flash = 1;
    if (kind === 'sail' && idx != null && !sb.torn[idx]) { sb.torn[idx] = true; sb.tornN++; ev(sim, 'sbTear', { idx, x, y }); }
    if (sb.hooks && sb.hooks.damage) sb.hooks.damage(sim, sb, d, kind, x, y);
    else { sb.hp = Math.max(0, sb.hp - d); if (sb.hp <= 0) startDeath(sim, sb); }
    ev(sim, 'sbHit', { kind, x, y, dmg: d, hp: sb.hp, max: sb.max, idx, stagger: stag });
    const want = Math.floor((1 - sb.hp / sb.max) * 8) + (kind === 'sail' ? 1 : 0);
    if (sb.tornN < want) tear(sim, sb, want - sb.tornN);
    return d;
  }

  // the forms, blasts and mines (the expedition's strike path): a mine does SB.MINE; anything else at most CAP per hit and ABILITY_BUDGET per second in total
  function hurt(sim, sb, dmg, kind, who) {
    if (kind === 'mine') return applyDamage(sim, sb, SB.MINE, 'mine', sb.x, sb.y, null, who);
    sb.abLog = sb.abLog.filter((q) => sim.tick - q[0] < 60);
    const used = sb.abLog.reduce((a, q) => a + q[1], 0), d = Math.min(dmg, SB.CAP, SB.ABILITY_BUDGET - used);
    if (d <= 0) return 0;
    const got = applyDamage(sim, sb, d, 'ability', sb.x, sb.y, null, who);
    if (got) sb.abLog.push([sim.tick, d]);
    return got;
  }

  // a player shell against the body: true when the shell is used up. The hide bounces shells; while the boss cannot be hurt
  // (a roar, a transition, its last moments) the sail and the mouth bounce them too.
  function shell(sim, sb, s) {
    if (!sb || s.team !== 'p' || !sb.G || sb.untouch || sb.state === 'dead') return false;
    const G = sb.G, x = s.x, y = s.y, shut = blocked(sim, sb);
    if (!shut && mouthOpen(sb) && Math.hypot(x - G.mouth.x, y - G.mouth.y) < SB.MOUTH_R) {
      s.alive = false;
      applyDamage(sim, sb, SB.MOUTH, 'mouth', x, y, null, s.owner);
      if (sb.state === 'atk' && sb.atk.k === 'beam' && ++sb.mouthHits >= SB.STAGGER_HITS) startStagger(sim, sb);
      else if (sb.state === 'stagger') sb.mouthHits = 0;
      return true;
    }
    if (!shut) for (let i = 0; i < G.sail.length; i++) {
      if (!onSail(G.sail[i], x, y)) continue;
      s.alive = false; sim.events.push({ type: 'shellDie', x, y });
      applyDamage(sim, sb, SB.SAIL, 'sail', x, y, i, s.owner);
      return true;
    }
    for (const c of G.chain.concat(G.limbs, [G.club])) {
      const dx = x - c.x, dy = y - c.y, d = Math.hypot(dx, dy);
      if (d >= c.r + 2) continue;
      if (sb.state === 'stagger' && !shut) { s.alive = false; applyDamage(sim, sb, 0.5, 'hide', x, y, null, s.owner); return true; }
      const nx = dx / (d || 1), ny = dy / (d || 1), dot = s.vx * nx + s.vy * ny;
      if (dot < 0) { s.vx -= 2 * dot * nx; s.vy -= 2 * dot * ny; }
      s.x = c.x + nx * (c.r + 4); s.y = c.y + ny * (c.r + 4);
      s.noSelf = true; if (++s.deflected > 2) s.alive = false;
      ev(sim, 'sbTink', { x, y, a: Math.atan2(ny, nx) });
      return false;
    }
    return false;
  }

  // ---------- states ----------
  function startStagger(sim, sb) {
    cancelAtk(sim, sb);
    sb.state = 'stagger'; sb.st = 0; sb.stagger = SB.STAGGER; sb.mouthHits = 0; sb.cool = 120;
    ev(sim, 'sbStagger', { x: sb.x, y: sb.y });
  }
  function cancelAtk(sim, sb) {
    if (sb.atk && sb.atk.k === 'beam' && sb.beam) ev(sim, 'sbBeamEnd', {});
    sb.atk = null; sb.beam = null; sb.untouch = false; sb.sink = Math.min(sb.sink, 0);
  }
  // a barrier broke: it roars, then `after` ('wade' back to the middle, 'sink' under the floor, or null)
  function startRoar(sim, sb, ph, after) {
    cancelAtk(sim, sb);
    sb.phase = ph; sb.state = 'roar'; sb.st = 0; sb.cool = 100; sb.big = 240; sb.stagger = 0; sb.after = after || null;
    tear(sim, sb, 2);
    ev(sim, 'sbPhase', { phase: ph, x: sb.x, y: sb.y });
  }
  function startDeath(sim, sb) {
    const under = sb.sink > 0.3;
    cancelAtk(sim, sb);
    sb.state = 'dying'; sb.st = 0; sb.hp = 0; sb.untouch = false;
    ev(sim, 'sbDeath', { stage: 0, x: sb.x, y: sb.y });
    // the last breach: it heaves up out of the floor where it is (no damage)
    ev(sim, 'sbBreach', { x: sb.x, y: sb.y, r: SB.DIVE.r, last: true, under });
  }

  function foot(sb, side) { const f = sb.G.feet.find((q) => q.fore && q.side === side); return f; }

  // ---------- movement ----------
  function easeRest(sb) {
    const r = Math.round((sb.walk - SB.REST) * 2) / 2 + SB.REST, d = r - sb.walk;
    sb.walk += clamp(d, -0.012, 0.012);
  }
  function breakCell(sim, sb, cx, cy) {
    sim.grid[cy][cx] = TT.FLOOR;
    ev(sim, 'wallBreak', { cx, cy }); ev(sim, 'sbSmash', { x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });
  }
  // push the body out of solid cells, smash breakables
  function collide(sim, sb, smash) {
    for (let pass = 0; pass < 4; pass++) {
      const G = pass ? worldGeom(sb, sim.tick) : sb.G || worldGeom(sb, sim.tick);
      let px = 0, py = 0, n = 0;
      for (const c of G.chain.concat([G.club])) {
        for (let cy = Math.max(0, Math.floor((c.y - c.r) / CELL)); cy <= Math.min(ROWS - 1, Math.floor((c.y + c.r) / CELL)); cy++) {
          for (let cx = Math.max(0, Math.floor((c.x - c.r) / CELL)); cx <= Math.min(COLS - 1, Math.floor((c.x + c.r) / CELL)); cx++) {
            const v = sim.grid[cy][cx];
            if (v !== TT.WALL && v !== TT.BREAK) continue;
            const qx = clamp(c.x, cx * CELL, cx * CELL + CELL), qy = clamp(c.y, cy * CELL, cy * CELL + CELL), dx = c.x - qx, dy = c.y - qy, d = Math.hypot(dx, dy);
            if (d >= c.r) continue;
            if (v === TT.BREAK) { if (smash) breakCell(sim, sb, cx, cy); continue; }
            if (d > 1e-6) { px += (dx / d) * (c.r - d); py += (dy / d) * (c.r - d); } else { px += cx * CELL + CELL / 2 < c.x ? c.r : -c.r; }
            n++;
          }
        }
      }
      if (!n) break;
      sb.x += px / Math.max(1, n * 0.6); sb.y += py / Math.max(1, n * 0.6);
    }
    sb.x = clamp(sb.x, 50, W - 50); sb.y = clamp(sb.y, 50, H - 50);
  }

  function steer(sim, sb, tx, ty, mul) {
    const sp = SB.STRIDE[sb.phase - 1] * 2 / SB.HALF * (mul == null ? 1 : mul) * SB.SPEED_MUL;
    if (--sb.pathT <= 0 || !sb.path) { sb.pathT = 20; sb.path = findPath(sb, tx, ty); }
    let wx = tx, wy = ty;
    if (sb.path) {
      let k = 0;
      while (k < sb.path.length - 1 && Math.hypot(sb.path[k][0] - sb.x, sb.path[k][1] - sb.y) < 36) k++;
      wx = sb.path[k][0]; wy = sb.path[k][1];
    }
    const want = Math.atan2(wy - sb.y, wx - sb.x), diff = Math.abs(wrap(want - sb.a));
    sb.a = turn(sb.a, want, 0.016 + 0.004 * (sb.phase - 1));
    return sp * clamp(1.1 - diff / 1.1, 0.08, 1);
  }
  // quiet: no footfalls (wading through the tide)
  function advance(sim, sb, v, dir, quiet) {
    const ox = sb.x, oy = sb.y;
    if (dir > 0 && v > 0.05) sb.mv = sim.tick;
    sb.x += Math.cos(sb.a) * v * dir; sb.y += Math.sin(sb.a) * v * dir;
    const pw = sb.walk;
    sb.walk += (v * dir) / (4 * SB.STRIDE[sb.phase - 1]);
    sb.G = worldGeom(sb, sim.tick);
    collide(sim, sb, true);
    const moved = Math.hypot(sb.x - ox, sb.y - oy);
    if (dir > 0 && moved < v * 0.25) sb.walk = pw + (sb.walk - pw) * (moved / Math.max(1e-6, v));
    if (quiet) return;
    // footfalls: the fore foot that just planted
    for (const ph of [0.25, 0.75]) {
      const a = Math.floor(pw - ph), b = Math.floor(sb.walk - ph);
      if (b > a && dir > 0) { sb.G = worldGeom(sb, sim.tick); footfall(sim, sb, ph < 0.5 ? -1 : 1); }
    }
  }
  function footfall(sim, sb, side) {
    const f = foot(sb, side);
    sb.rings.push({ x: f.x, y: f.y, r: 0, max: SB.RING, t: 0, hit: new Set(), shells: new Set() });
    ev(sim, 'sbFoot', { x: f.x, y: f.y, r: SB.RING, side });
    sb.stepSide = side;
  }

  // ---------- attacks ----------
  // what each barrier fights with: 1 on the sand (club, spit), 2 the beam (beam, spit), 3 the deep (dive, club)
  const phaseIdx = (sb) => sb.phase - 1;
  function localOf(sb, p) { const dx = p.x - sb.x, dy = p.y - sb.y, c = Math.cos(-sb.a), s = Math.sin(-sb.a); return [dx * c - dy * s, dx * s + dy * c]; }

  function chooseAttack(sim, sb) {
    const p = target(sim, sb), d = Math.hypot(p.x - sb.x, p.y - sb.y), lp = localOf(sb, p), behind = lp[0] < 30 && Math.hypot(lp[0] + 30, lp[1]) < 250, ph = sb.phase;
    const opts = [];
    if (behind && ph !== 2) opts.push(['club', 6]);
    if (ph <= 2) {
      if (d > 160) opts.push(['spit', d > 300 ? 3 : 2]);
      if (d < 200 && !behind) opts.push(['spit', 1.5]);
    }
    if (ph === 2 && sb.big <= 0 && d > 150) opts.push(['beam', 5]);
    if (ph === 3 && sb.big <= 0) opts.push(['dive', 6]);
    opts.push(['walk', 0.7]);
    let tot = 0;
    for (const o of opts) { if (o[0] === sb.last && o[0] !== 'walk') o[1] *= 0.25; tot += o[1]; }
    let r = sb.rng() * tot;
    for (const o of opts) { r -= o[1]; if (r <= 0) return o[0]; }
    return 'walk';
  }

  const swingTail = (A, u) => { const g = SB.CLUB.arc; return u <= 0 ? -A.side * g : -A.side * g + A.side * 2 * g * u; };
  // the club's sweep, sampled on the current pose: the floor telegraph and the hit test follow it
  function clubPath(sb, A, tick) {
    const save = sb.tail, out = [];
    for (let i = 0; i <= 14; i++) { sb.tail = swingTail(A, i / 14); out.push(worldGeom(sb, tick).club); }
    sb.tail = save;
    return out;
  }
  function beginAtk(sim, sb, k) {
    sb.last = k; sb.state = 'atk'; sb.st = 0; sb.atkN++;
    const A = sb.atk = { k, t: 0, hit: new Set(), n: sb.atkN };
    const p = target(sim, sb);
    if (k === 'club') {
      const lp = localOf(sb, p);
      A.side = lp[1] >= 0 ? 1 : -1;
      ev(sim, 'sbClubWind', { x: sb.x, y: sb.y });
      A.path = clubPath(sb, A, sim.tick); A.prevTail = swingTail(A, 0);
    } else if (k === 'spit') {
      A.aim = Math.atan2(p.y - sb.y, p.x - sb.x);
    } else if (k === 'beam') {
      sb.mouthHits = 0; sb.big = SB.BIG_CD; A.dir = sb.rng() < 0.5 ? -1 : 1;
      ev(sim, 'sbCharge', { x: sb.x, y: sb.y });
    } else if (k === 'dive') {
      sb.big = SB.BIG_CD - 60;
      ev(sim, 'sbDive', { x: sb.x, y: sb.y });
    }
  }

  function endAtk(sim, sb) {
    sb.atk = null; sb.state = 'walk'; sb.st = 0; sb.untouch = false; sb.beam = null;
    sb.cool = SB.COOL[phaseIdx(sb)] + Math.floor(sb.rng() * 40);
    sb.glow = 0; sb.lit = 0; sb.jaw = 0; sb.neck = 0; sb.tail = 0;
  }

  function stepAtk(sim, sb) {
    const A = sb.atk, p = target(sim, sb);
    A.t++;
    const aimAt = (rate) => { sb.a = turn(sb.a, Math.atan2(p.y - sb.y, p.x - sb.x), rate); };
    if (A.k === 'club') {
      const C = SB.CLUB, t = A.t;
      easeRest(sb);
      if (t <= C.wind) { sb.tail = lerp(sb.tail, -A.side * SB.CLUB.arc, 0.14); }
      else if (t <= C.wind + C.swing) {
        const u = (t - C.wind) / C.swing, nt = swingTail(A, u);
        for (let i = 1; i <= 3; i++) {
          sb.tail = lerp(A.prevTail, nt, i / 3);
          const c = worldGeom(sb, sim.tick).club;
          clubHit(sim, sb, A, c);
        }
        A.prevTail = nt;
        if (t === C.wind + 1) ev(sim, 'sbClubSwing', { x: sb.G.club.x, y: sb.G.club.y });
        if (t === C.wind + C.swing) ev(sim, 'sbClubImpact', { x: sb.G.club.x, y: sb.G.club.y });
      } else sb.tail = lerp(sb.tail, 0, 0.08);
      if (t >= C.wind + C.swing + C.rec) endAtk(sim, sb);
    } else if (A.k === 'spit') {
      const Sp = SB.SPIT, t = A.t;
      easeRest(sb);
      if (t < Sp.lock) { aimAt(0.03); A.aim = sb.a; }
      sb.jaw = sst(0, Sp.gape, t) * 0.7; sb.neck = -Math.sin(Math.min(1, t / Sp.wind) * Math.PI) * 0.3; sb.glow = sst(10, Sp.wind, t) * 0.5;
      if (t === Sp.wind) {
        const G = worldGeom(sb, sim.tick), n = Sp.n[phaseIdx(sb)], ang = G.mouth.a;
        for (let i = 0; i < n; i++) { const sh = S().spawnShell(sim, { x: G.mouth.x, y: G.mouth.y, ang: ang + (i - (n - 1) / 2) * Sp.spread, speed: Sp.speed, ric: 0, owner: SB.ID, team: 'e', kind: 'bone' }); sh.rad = Sp.rad; sh.bone = true; }
        ev(sim, 'sbSpit', { x: G.mouth.x, y: G.mouth.y, n, ang });
      }
      if (t > Sp.wind) { sb.jaw *= 0.9; sb.glow *= 0.9; sb.neck *= 0.9; }
      if (t >= Sp.wind + Sp.rec) endAtk(sim, sb);
    } else if (A.k === 'beam') stepBeam(sim, sb, A, p, aimAt);
    else if (A.k === 'dive') stepDive(sim, sb, A, p);
  }

  function clubHit(sim, sb, A, c) {
    for (const t of sim.tanks) {
      if (!t.alive || A.hit.has(t.id) || t.team !== 'p') continue;
      if (Math.hypot(t.x - c.x, t.y - c.y) < c.r + t.r * SB.CONTACT) { A.hit.add(t.id); ev(sim, 'sbClubHit', { x: t.x, y: t.y }); kill(sim, t, 'blast'); }
    }
    for (const s of sim.shells) if (s.alive && Math.hypot(s.x - c.x, s.y - c.y) < c.r + 4) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); }
    for (let cy = Math.max(1, Math.floor((c.y - c.r) / CELL)); cy <= Math.min(ROWS - 2, Math.floor((c.y + c.r) / CELL)); cy++) {
      for (let cx = Math.max(1, Math.floor((c.x - c.r) / CELL)); cx <= Math.min(COLS - 2, Math.floor((c.x + c.r) / CELL)); cx++) {
        if (sim.grid[cy][cx] !== TT.BREAK) continue;
        const qx = clamp(c.x, cx * CELL, cx * CELL + CELL), qy = clamp(c.y, cy * CELL, cy * CELL + CELL);
        if (Math.hypot(c.x - qx, c.y - qy) < c.r) breakCell(sim, sb, cx, cy);
      }
    }
  }

  // ----- sail beam -----
  function castRay(sim, x0, y0, ang, breakWalls, sb) {
    const c = Math.cos(ang), s = Math.sin(ang);
    let len = 0;
    for (; len < 1500; len += 5) {
      const x = x0 + c * len, y = y0 + s * len, cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) break;
      const v = sim.grid[cy][cx];
      if (v === TT.WALL) break;
      if (v === TT.BREAK && breakWalls) breakCell(sim, sb, cx, cy);
    }
    return len;
  }
  function stepBeam(sim, sb, A, p, aimAt) {
    const B = SB.BEAM, t = A.t, ph = phaseIdx(sb), total = B.charge + B.fire;
    easeRest(sb);
    if (t <= B.charge) {
      if (t < B.lock) { aimAt(0.03); A.base = sb.a; }
      sb.lit = sst(0, 60, t); sb.glow = sst(6, B.charge, t); sb.jaw = sst(30, B.charge, t);
      sb.neck = 0;
      A.start = null;
    }
    if (t > B.charge && t <= total) {
      const u = (t - B.charge) / B.fire, S0 = B.sweep[ph];
      if (A.start == null) { A.start = A.base + sb.neck * 0.55; ev(sim, 'sbBeam', { x: sb.x, y: sb.y }); }
      const off = A.dir * S0 * u, aim = A.start + off;
      const share = Math.max(B.share, 1 - 0.46 / S0);
      sb.a = A.base + A.dir * S0 * u * share; sb.neck = clamp((aim - sb.a) / 0.55, -1, 1);
      sb.lit = 1; sb.glow = 1; sb.jaw = 1;
      sb.G = worldGeom(sb, sim.tick);
      const M = sb.G.mouth, ang = M.a, nx = -Math.sin(ang), ny = Math.cos(ang), lens = [];
      for (const lat of [-B.lat, 0, B.lat]) lens.push(castRay(sim, M.x + nx * lat, M.y + ny * lat, ang, true, sb));
      sb.beam = { x: M.x, y: M.y, a: ang, len: lens[1], lens, half: B.half };
      beamHit(sim, sb, M, ang, lens, nx, ny);
    } else if (t > total) {
      sb.beam = null; sb.lit = Math.max(0, sb.lit - 0.04); sb.glow *= 0.9; sb.jaw *= 0.9; sb.neck *= 0.9;
      if (t === total + 1) ev(sim, 'sbBeamEnd', {});
    }
    if (t >= total + B.rec) endAtk(sim, sb);
  }
  const segDist = (px, py, x0, y0, x1, y1) => { const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, k = clamp(((px - x0) * dx + (py - y0) * dy) / l2, 0, 1); return Math.hypot(px - x0 - dx * k, py - y0 - dy * k); };
  // the three lanes of the beam as segments [x0, y0, x1, y1]
  function beamSegs(b) {
    const c = Math.cos(b.a), s = Math.sin(b.a), nx = -s, ny = c, lat = [-SB.BEAM.lat, 0, SB.BEAM.lat];
    return b.lens.map((L, i) => [b.x + nx * lat[i], b.y + ny * lat[i], b.x + nx * lat[i] + c * L, b.y + ny * lat[i] + s * L]);
  }
  function beamHit(sim, sb, M, ang, lens) {
    const seg = beamSegs({ x: M.x, y: M.y, a: ang, lens });
    for (const t of sim.tanks) {
      if (!t.alive || t.team !== 'p') continue;
      if (seg.some((q) => segDist(t.x, t.y, q[0], q[1], q[2], q[3]) < SB.BEAM.lat + t.r * 0.45)) { ev(sim, 'sbBeamHit', { x: t.x, y: t.y }); kill(sim, t, 'beam'); }
    }
    for (const sh of sim.shells) if (sh.alive && seg.some((q) => segDist(sh.x, sh.y, q[0], q[1], q[2], q[3]) < SB.BEAM.half + 3)) { sh.alive = false; sim.events.push({ type: 'shellDie', x: sh.x, y: sh.y }); }
  }

  // ----- dive and breach -----
  function stepDive(sim, sb, A, p) {
    const D = SB.DIVE, t = A.t;
    easeRest(sb);
    if (!A.stage) {
      sb.sink = Math.max(sb.sink, sst(0, D.sink, t)); sb.untouch = t > 8;
      if (t >= D.sink) { A.stage = 'travel'; A.t0 = t; }
    } else if (A.stage === 'travel') {
      const d = Math.hypot(p.x - sb.x, p.y - sb.y);
      sb.sink = 1;
      sb.a = turn(sb.a, Math.atan2(p.y - sb.y, p.x - sb.x), 0.05);
      sb.x += Math.cos(sb.a) * D.speed * (1 + 0.1 * (sb.phase - 1)); sb.y += Math.sin(sb.a) * D.speed * (1 + 0.1 * (sb.phase - 1));
      sb.x = clamp(sb.x, 60, W - 60); sb.y = clamp(sb.y, 60, H - 60);
      sb.walk += 0.004;
      if (d < D.near || t - A.t0 > D.travel) {
        const f = S().nearestFree(sim, p.x, p.y);
        A.tx = f.x; A.ty = f.y; A.stage = 'ripple'; A.t1 = t;
        ev(sim, 'sbRipple', { x: A.tx, y: A.ty, r: D.r });
      }
    } else if (A.stage === 'ripple') {
      sb.sink = 1;
      sb.x = lerp(sb.x, A.tx, 0.06); sb.y = lerp(sb.y, A.ty, 0.06);
      sb.a = turn(sb.a, Math.atan2(A.ty - sb.y, A.tx - sb.x), 0.05);
      if (t - A.t1 >= D.ripple) {
        sb.x = A.tx; sb.y = A.ty; A.stage = 'surf'; A.t2 = t;
        const q = target(sim, sb);
        sb.a = turn(sb.a, Math.atan2(q.y - sb.y, q.x - sb.x), 1);
        breach(sim, sb, A);
      }
    } else if (A.stage === 'surf') {
      sb.sink = 1 - sst(0, D.surf, t - A.t2);
      if (t - A.t2 > 12) sb.untouch = false;
      if (t - A.t2 >= D.surf + D.rec) { sb.sink = 0; endAtk(sim, sb); }
    }
  }
  function breach(sim, sb, A) {
    const D = SB.DIVE, x = A.tx, y = A.ty;
    sb.breachN++; sb.breachAt = { x, y, t: sim.tick, n: sb.breachN };
    ev(sim, 'sbBreach', { x, y, r: D.r });
    for (const t of sim.tanks) if (t.alive && t.team === 'p' && Math.hypot(t.x - x, t.y - y) < D.r + t.r * 0.3) kill(sim, t, 'blast');
    for (const s of sim.shells) if (s.alive && Math.hypot(s.x - x, s.y - y) < D.r + 20) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); }
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] === TT.BREAK && Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) < D.r + 20) breakCell(sim, sb, cx, cy);
    }
    if (sb.hooks && sb.hooks.breach) sb.hooks.breach(sim, sb, x, y, D.r);
    sb.G = worldGeom(sb, sim.tick); collide(sim, sb, true);
  }

  // ----- roar -----
  function stepRoar(sim, sb) {
    const R = SB.ROAR, t = sb.st;
    easeRest(sb);
    sb.jaw = sst(0, 40, t) * 0.9 * (t > R.wind + 20 ? Math.max(0, 1 - (t - R.wind - 20) / 20) : 1);
    sb.neck = -0.5 * Math.sin(clamp01(t / R.total) * Math.PI); sb.glow = sst(10, R.wind, t) * (t > R.wind ? 1 - (t - R.wind) / 40 : 1);
    if (t === 1) ev(sim, 'sbRoarWind', { x: sb.x, y: sb.y, r: R.r });
    if (t === R.wind) {
      sb.wave = { x: sb.x, y: sb.y, r: 0, t: 0 };
      ev(sim, 'sbRoar', { x: sb.x, y: sb.y, r: R.r, phase: sb.phase });
      for (const q of players(sim)) { q.sbPush = 14; }
      for (let i = 0; i < R.adds; i++) {
        const f = freeSpot(sim, sb);
        if (!f) continue;
        const m = S().addTank(sim, 'mite', f.x, f.y, 'e');
        m.grace = R.grace; m.hull = m.turret = Math.atan2(sb.y - f.y, sb.x - f.x) + Math.PI; m.sbAdd = true;
        ev(sim, 'sbDrop', { x: f.x, y: f.y });
      }
    }
    if (t >= R.total) {
      sb.neck = 0; sb.jaw = 0; sb.glow = 0; sb.st = 0;
      if (sb.after === 'wade') { sb.state = 'wade'; sb.path = null; }
      else if (sb.after === 'sink') beginAtk(sim, sb, 'dive');
      else sb.state = 'walk';
      sb.after = null;
    }
  }
  function freeSpot(sim, sb) {
    const p = target(sim, sb);
    for (let k = 0; k < 40; k++) {
      const x = (1.5 + sb.rng() * (COLS - 3)) * CELL, y = (1.5 + sb.rng() * (ROWS - 3)) * CELL;
      if (sim.grid[Math.floor(y / CELL)][Math.floor(x / CELL)] !== TT.FLOOR) continue;
      if (Math.hypot(x - p.x, y - p.y) < 160 || Math.hypot(x - sb.x, y - sb.y) < 150) continue;
      return { x, y };
    }
    return null;
  }

  // ----- wade: back to the middle of the basin, low in the water, no stomps -----
  function stepWade(sim, sb) {
    sb.st++;
    const tx = W / 2, ty = H / 2, Wd = SB.WADE;
    sb.sink = lerp(sb.sink, Wd.sink, 0.08);
    const v = steer(sim, sb, tx, ty, Wd.speed / (SB.STRIDE[sb.phase - 1] * 2 / SB.HALF));
    advance(sim, sb, v, 1, true);
    if (Math.hypot(sb.x - tx, sb.y - ty) < Wd.r || sb.st > 400) { sb.state = 'walk'; sb.st = 0; sb.cool = 40; sb.path = null; }
  }

  function stepWave(sim, sb) {
    const w = sb.wave;
    if (!w) return;
    w.t++; w.r = SB.ROAR.r * clamp01(w.t / 16);
    for (const s of sim.shells) if (s.alive && Math.hypot(s.x - w.x, s.y - w.y) < w.r + 10) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); }
    if (w.t >= 18) sb.wave = null;
  }
  function pushPlayers(sim, sb) {
    for (const q of players(sim)) {
      if (!q.sbPush || q.sbPush <= 0) continue;
      q.sbPush--;
      if (S().untouchable(q)) continue;
      const dx = q.x - sb.x, dy = q.y - sb.y, d = Math.hypot(dx, dy) || 1;
      q.x += (dx / d) * SB.ROAR.push * (q.sbPush / 14 + 0.3); q.y += (dy / d) * SB.ROAR.push * (q.sbPush / 14 + 0.3);
      S().resolveWalls(sim, q);
    }
  }

  // ----- death: it staggers, rolls onto its side, the sail tears away and it sinks -----
  function stepDying(sim, sb) {
    const t = ++sb.st;
    easeRest(sb);
    if (t === 60) ev(sim, 'sbDeath', { stage: 1, x: sb.x, y: sb.y });
    if (t === 110) { for (let i = 0; i < sb.torn.length; i++) if (!sb.torn[i]) { sb.torn[i] = true; sb.tornN++; } ev(sim, 'sbDeath', { stage: 2, x: sb.x, y: sb.y }); }
    if (t === 160) ev(sim, 'sbDeath', { stage: 3, x: sb.x, y: sb.y });
    if (t > 60 && t < 200) sb.a += 0.011 * Math.sin(clamp01((t - 60) / 140) * Math.PI);
    sb.sink = sst(160, 215, t) * 0.97; sb.jaw = 0.5 + 0.4 * Math.sin(t * 0.2) * (t < 160 ? 1 : 0); sb.tail = Math.sin(t * 0.09) * 0.5 * (t < 160 ? 1 : 0.2); sb.neck = sst(0, 150, t) * 0.8;
    if (t >= SB.DEATH) { sb.state = 'dead'; sb.sink = 1; sb.untouch = true; ev(sim, 'sbDeath', { stage: 4, x: sb.x, y: sb.y }); }
  }

  // ---------- main step ----------
  function step(sim, sb) {
    if (!sb) return;
    sb.flash *= 0.86; sb.T = sim.tick;
    sb.over = sim.status !== 'play';
    if (!sb.G) refresh(sim, sb);
    if (sb.state !== 'dead') {
      if (sb.state === 'wake') { easeRest(sb); if (++sb.st >= SB.WAKE) { sb.state = 'walk'; sb.st = 0; } }
      else if (sb.state === 'dying') stepDying(sim, sb);
      else if (sb.over) { easeRest(sb); sb.beam = null; if (sb.atk) cancelAtk(sim, sb); if (sb.state !== 'roar' && sb.state !== 'wade') sb.state = 'walk'; sb.sink = 0; }
      else if (sb.state === 'roar') { sb.st++; stepRoar(sim, sb); }
      else if (sb.state === 'wade') stepWade(sim, sb);
      else if (sb.state === 'stagger') {
        sb.st++; easeRest(sb);
        sb.neck = lerp(sb.neck, 0.9, 0.08); sb.jaw = lerp(sb.jaw, 0.7, 0.1); sb.tail = lerp(sb.tail, 0.35 * Math.sin(sb.st * 0.05), 0.1); sb.glow *= 0.9; sb.lit *= 0.92;
        if (--sb.stagger <= 0) { sb.state = 'walk'; sb.st = 0; sb.neck = 0; sb.jaw = 0; sb.cool = 90; }
      } else if (sb.state === 'atk') stepAtk(sim, sb);
      else if (sb.state === 'walk') { if (sb.sink > 0 && !sb.atk) sb.sink = Math.max(0, sb.sink - 0.02); stepWalk(sim, sb); }
      if (sb.big > 0 && sb.state !== 'atk') sb.big--;
    }
    // feet, rings, wave, contact
    sb.G = worldGeom(sb, sim.tick);
    if (sb.state !== 'dead' && sb.state !== 'atk') { collide(sim, sb, true); sb.G = worldGeom(sb, sim.tick); }
    else if (sb.atk && sb.atk.k === 'club') { collide(sim, sb, true); sb.G = worldGeom(sb, sim.tick); }
    stepRings(sim, sb);
    stepWave(sim, sb);
    pushPlayers(sim, sb);
    contact(sim, sb);
    sb.moving = sb.mv != null && sim.tick - sb.mv <= 2;
    // stuck tracking: how long the body failed to move while it wanted to
    if ((sb.state === 'walk' && sb.wants) || (sb.atk && sb.atk.stage === 'travel')) {
      if (++sb.mark.t >= 30) { sb.still = Math.hypot(sb.x - sb.mark.x, sb.y - sb.mark.y) < 4 ? sb.still + 30 : 0; sb.mark.x = sb.x; sb.mark.y = sb.y; sb.mark.t = 0; sb.maxStuck = Math.max(sb.maxStuck, sb.still); }
    } else { sb.still = 0; sb.mark.x = sb.x; sb.mark.y = sb.y; sb.mark.t = 0; }
  }

  function stepWalk(sim, sb) {
    sb.st++;
    const p = target(sim, sb), d = Math.hypot(p.x - sb.x, p.y - sb.y);
    if (sb.backT > 0) {
      sb.backT--;
      advance(sim, sb, 0.5, -1);
      if (sb.backT === 0) { sb.path = null; sb.goal = { x: (2 + sb.rng() * (COLS - 4)) * CELL, y: (2 + sb.rng() * (ROWS - 4)) * CELL }; sb.goalT = 120; sb.stuckT = 0; }
      return;
    }
    if (sb.goalT > 0) { sb.goalT--; if (sb.goalT === 0) { sb.goal = null; sb.path = null; } }
    const tx = sb.goal ? sb.goal.x : p.x, ty = sb.goal ? sb.goal.y : p.y;
    sb.wants = d > 150 || !!sb.goal;
    if (sb.wants) { const v = steer(sim, sb, tx, ty, 1); advance(sim, sb, v, 1); } else easeRest(sb);
    // stuck: it wants to move but does not
    if (sb.wants && sb.still >= 90) { sb.backT = 50; sb.still = 0; sb.mark.t = 0; sb.path = null; ev(sim, 'sbSmash', { x: sb.x, y: sb.y }); }
    if (sb.cool > 0) { sb.cool--; return; }
    const k = chooseAttack(sim, sb);
    if (k === 'walk') { sb.cool = 90; return; }
    beginAtk(sim, sb, k);
  }

  function stepRings(sim, sb) {
    for (const r of sb.rings) {
      r.t++; r.r = r.max * clamp01(r.t / SB.RING_GROW);
      for (const t of sim.tanks) {
        if (!t.alive || r.hit.has(t.id) || t.team !== 'p') continue;
        if (Math.hypot(t.x - r.x, t.y - r.y) < r.r + t.r * 0.3) { r.hit.add(t.id); ev(sim, 'sbRingHit', { x: t.x, y: t.y }); kill(sim, t, 'blast'); }
      }
      for (const s of sim.shells) {
        if (!s.alive || r.shells.has(s) || s.owner === SB.ID) continue;
        const dx = s.x - r.x, dy = s.y - r.y, d = Math.hypot(dx, dy);
        if (d < r.r + 6) { r.shells.add(s); if (s.team === 'p') s.noSelf = true; const sp = Math.hypot(s.vx, s.vy) || 1; s.vx = (dx / (d || 1)) * sp; s.vy = (dy / (d || 1)) * sp; }
      }
    }
    sb.rings = sb.rings.filter((r) => r.t < SB.RING_GROW + 14);
  }

  function contact(sim, sb) {
    if (sb.untouch || sb.state === 'dead' || sb.state === 'dying' || sb.sink > 0.3) return;
    const G = sb.G, cs = G.chain.concat(G.limbs, [G.club]);
    for (const t of sim.tanks) {
      if (!isFoe(t)) continue;
      for (const c of cs) if (Math.hypot(t.x - c.x, t.y - c.y) < c.r + t.r * SB.CONTACT) { ev(sim, 'sbBodyHit', { x: t.x, y: t.y }); kill(sim, t, 'blast'); break; }
    }
  }

  // ---------- co-op: what the guest needs to draw it ----------
  const STATES = ['wake', 'walk', 'atk', 'roar', 'wade', 'stagger', 'dying', 'dead'], KINDS = ['', 'club', 'spit', 'beam', 'dive'], STAGES = ['', 'travel', 'ripple', 'surf'];
  const rn = (v, k) => Math.round(v * k);
  function pack(sb) {
    const A = sb.atk, b = sb.beam, w = sb.wave;
    let torn = 0;
    sb.torn.forEach((v, i) => { if (v) torn |= 1 << i; });
    return [STATES.indexOf(sb.state), sb.st, rn(sb.x, 10), rn(sb.y, 10), rn(sb.a, 1000), rn(sb.walk, 1000), rn(sb.tail, 1000), rn(sb.neck, 1000),
      rn(sb.jaw, 100), rn(sb.glow, 100), rn(sb.lit, 100), rn(sb.sink, 100), rn(sb.flash, 100), sb.phase, torn, sb.stagger, sb.moving ? 1 : 0, sb.T, rn(sb.hp, 10), sb.max,
      A ? [KINDS.indexOf(A.k), A.t, A.n, STAGES.indexOf(A.stage || ''), A.tx != null ? rn(A.tx, 1) : -1, A.ty != null ? rn(A.ty, 1) : -1, A.side || 0, A.dir || 0, A.base != null ? rn(A.base, 1000) : 0, A.t1 || 0] : 0,
      b ? [rn(b.x, 1), rn(b.y, 1), rn(b.a, 1000), b.lens.map((v) => rn(v, 1))] : 0,
      w ? [rn(w.x, 1), rn(w.y, 1), w.t] : 0];
  }
  function unpack(sb, a) {
    sb.state = STATES[a[0]]; sb.st = a[1]; sb.x = a[2] / 10; sb.y = a[3] / 10; sb.a = a[4] / 1000; sb.walk = a[5] / 1000; sb.tail = a[6] / 1000; sb.neck = a[7] / 1000;
    sb.jaw = a[8] / 100; sb.glow = a[9] / 100; sb.lit = a[10] / 100; sb.sink = a[11] / 100; sb.flash = a[12] / 100; sb.phase = a[13];
    sb.tornN = 0; for (let i = 0; i < sb.torn.length; i++) { sb.torn[i] = !!(a[14] & (1 << i)); if (sb.torn[i]) sb.tornN++; }
    sb.stagger = a[15]; sb.moving = !!a[16]; sb.T = a[17]; sb.hp = a[18] / 10; sb.max = a[19];
    sb.untouch = sb.sink > 0.5;
    const q = a[20];
    if (!q) sb.atk = null;
    else {
      const k = KINDS[q[0]];
      if (!sb.atk || sb.atk.n !== q[2]) sb.atk = { k, n: q[2], t: q[1], hit: new Set() };
      const A = sb.atk;
      Object.assign(A, { t: q[1], stage: STAGES[q[3]] || undefined, tx: q[4] >= 0 ? q[4] : null, ty: q[5] >= 0 ? q[5] : null, side: q[6], dir: q[7], base: q[8] / 1000, t1: q[9] });
      if (k === 'club' && !A.path) A.path = clubPath(sb, A, sb.T);
    }
    sb.beam = a[21] ? { x: a[21][0], y: a[21][1], a: a[21][2] / 1000, lens: a[21][3], len: a[21][3][1], half: SB.BEAM.half } : null;
    sb.wave = a[22] ? { x: a[22][0], y: a[22][1], t: a[22][2], r: SB.ROAR.r * clamp01(a[22][2] / 16) } : null;
    sb.G = worldGeom(sb, sb.T);
  }

  const ray = (sim, x, y, a) => castRay(sim, x, y, a, false);
  RY.Sailback = { SB, make, step, hurt, shell, worldGeom, pose, refresh, mouthOpen, begin: beginAtk, startStagger, startRoar, startDeath, findPath, buildNav, onSail, ray, beamSegs, segDist, target, pack, unpack, STATES };
})();
