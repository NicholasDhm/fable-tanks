(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS;
  const DC = RY.DC;
  const WPX = COLS * CELL, HPX = ROWS * CELL, TAU = Math.PI * 2;

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const turnToward = (a, b, rate) => { const d = wrap(b - a); return Math.abs(d) <= rate ? b : a + Math.sign(d) * rate; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function tileAt(sim, cx, cy) {
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return sim.exp && sim.grid[clamp(cy, 0, ROWS - 1)][clamp(cx, 0, COLS - 1)] === TT.FLOOR ? TT.FLOOR : TT.WALL;
    return sim.grid[cy][cx];
  }
  // shells are stopped by walls and breakables only
  function solidPx(sim, x, y) {
    const t = tileAt(sim, Math.floor(x / CELL), Math.floor(y / CELL));
    return t === TT.WALL || t === TT.BREAK || (sim.exp && sim.exp.solidOn && RY.Expedition.solidAt(sim, x, y));
  }
  function blockCell(sim, cx, cy) { return tileAt(sim, cx, cy) !== TT.FLOOR || (sim.exp && (sim.exp.hk.block.length > 0 || sim.exp.bossHas > 0) && RY.Expedition.blockAt(sim, cx, cy)); }
  function solidCell(sim, cx, cy) { const v = tileAt(sim, cx, cy); return v === TT.WALL || v === TT.BREAK; }

  const busy = (p) => (p.xfT > 0 && p.xfT < DC.XF_DUR) || RY.Forms.busy(p);
  const active = (sim, p) => sim.mode === 'director' && p.form === 'colossus' && p.xfT >= DC.XF_DUR;
  const untouchable = (p) => !!(p.jump || (p.grap && p.grap.state === 'reel') || RY.Forms.untouchable(p));

  // nearest interior floor cell to a point; the point itself when its cell is floor
  function nearestFree(sim, x, y) {
    const cx = clamp(Math.floor(x / CELL), 0, COLS - 1), cy = clamp(Math.floor(y / CELL), 0, ROWS - 1);
    if (tileAt(sim, cx, cy) === TT.FLOOR) return { x: clamp(x, CELL, WPX - CELL), y: clamp(y, CELL, HPX - CELL), cx, cy };
    let best = null, bd = 1e12;
    for (let j = 1; j < ROWS - 1; j++) for (let i = 1; i < COLS - 1; i++) {
      if (sim.grid[j][i] !== TT.FLOOR) continue;
      const d = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y);
      if (d < bd) { bd = d; best = { x: (i + 0.5) * CELL, y: (j + 0.5) * CELL, cx: i, cy: j }; }
    }
    return best;
  }

  function settle(sim, p) {
    const f = nearestFree(sim, p.x, p.y);
    p.x = f.x; p.y = f.y;
    resolveWalls(sim, p);
    if (tileAt(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL)) !== TT.FLOOR) { p.x = (f.cx + 0.5) * CELL; p.y = (f.cy + 0.5) * CELL; }
  }

  function create(mi, opts) {
    opts = opts || {};
    const lv = opts.level || RY.parseLevel(mi);
    const seed = opts.seed != null ? opts.seed : (Math.random() * 4294967296) >>> 0;
    const sim = {
      mission: mi, tick: 0, rng: mulberry32(seed), grid: lv.grid, district: lv.district,
      tanks: [], shells: [], mines: [], mortars: [], events: [], status: 'play', endTick: -1,
      nextId: 1, invulnerable: !!opts.invulnerable, kills: {}, W: WPX, H: HPX,
      mode: opts.mode === 'director' ? 'director' : 'campaign', slowAcc: 0, slowOn: false, ring: null
    };
    sim.player = addTank(sim, 'player', (lv.player.cx + 0.5) * CELL, (lv.player.cy + 0.5) * CELL, 'p');
    Object.assign(sim.player, { form: 'tank', xfT: 0, xf: 0, armor: DC.ARMOR, armorT: 0, cdMissile: 0, cdJump: 0, cdTele: 0, cdGrap: 0, jump: null, grap: null, teleT: 0 });
    RY.Forms.init(sim, sim.player);
    sim.players = [sim.player];
    if (opts.survival && RY.Survival) RY.Survival.init(sim, opts.survival);
    if (opts.players === 2) {
      const c = spawnBeside(lv), p2 = addTank(sim, 'player', (c.cx + 0.5) * CELL, (c.cy + 0.5) * CELL, 'p');
      p2.def = RY.TANKS.player2; p2.slot = 1;
      Object.assign(p2, { form: 'tank', xfT: 0, xf: 0, armor: DC.ARMOR, armorT: 0, cdMissile: 0, cdJump: 0, cdTele: 0, cdGrap: 0, jump: null, grap: null, teleT: 0 });
      sim.players.push(p2);
    }
    for (const e of lv.enemies) {
      const t = addTank(sim, e.type, (e.cx + 0.5) * CELL, (e.cy + 0.5) * CELL, 'e', e.level);
      t.grace = C.GRACE;
      t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
      if (e.stk && RY.Stickers) RY.Stickers.give(sim, t, e.stk);
    }
    return sim;
  }

  // co-op: nearest floor cell to the level's player spawn that is reachable from it and holds no spawn
  function spawnBeside(lv) {
    const g = lv.grid, P = lv.player, taken = new Set(lv.enemies.map((e) => e.cy * COLS + e.cx));
    const seen = new Set([P.cy * COLS + P.cx]), q = [[P.cx, P.cy]];
    while (q.length) {
      const [x, y] = q.shift();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
        if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1 || seen.has(k) || g[ny][nx] !== TT.FLOOR) continue;
        seen.add(k); q.push([nx, ny]);
      }
    }
    let best = null, bd = 1e9;
    for (let r = 1; r < 6 && !best; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const cx = P.cx + dx, cy = P.cy + dy, k = cy * COLS + cx, d = dx * dx + dy * dy - (dx > 0 ? 0.2 : dx < 0 ? 0.1 : 0) - (dy > 0 ? 0.01 : 0);
        if (!seen.has(k) || taken.has(k) || d >= bd) continue;
        bd = d; best = { cx, cy };
      }
    }
    return best || { cx: P.cx, cy: P.cy };
  }

  function addTank(sim, type, x, y, team, level) {
    const E = RY.Enemies2, lvl = level > 1 ? level : 1;
    const def = lvl > 1 && E ? E.defFor(type, lvl) : RY.TANKS[type];
    const t = {
      id: sim.nextId++, type, def, team, x, y, r: def.r, vx: 0, vy: 0, hull: 0, turret: 0, cool: 0,
      hp: def.hp, maxHp: def.hp, alive: true, z: 0, grace: 0, recoil: 0, iframes: 0, mineCool: 0, tread: 0, frozen: false, ai: {}, level: lvl
    };
    sim.tanks.push(t);
    if (E && team === 'e' && (def.e2 || lvl > 1)) E.init(sim, t);
    return t;
  }

  function resolveWalls(sim, t) {
    for (let pass = 0; pass < 2; pass++) {
      const cx0 = Math.floor((t.x - t.r) / CELL), cx1 = Math.floor((t.x + t.r) / CELL);
      const cy0 = Math.floor((t.y - t.r) / CELL), cy1 = Math.floor((t.y + t.r) / CELL);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          if (!(t.hover ? solidCell(sim, cx, cy) : blockCell(sim, cx, cy))) continue;
          const px = clamp(t.x, cx * CELL, cx * CELL + CELL), py = clamp(t.y, cy * CELL, cy * CELL + CELL);
          let dx = t.x - px, dy = t.y - py;
          const d = Math.hypot(dx, dy);
          if (d >= t.r) continue;
          if (d > 1e-6) { const k = (t.r - d) / d; t.x += dx * k; t.y += dy * k; }
          else {
            const l = t.x - cx * CELL, r = cx * CELL + CELL - t.x, u = t.y - cy * CELL, b = cy * CELL + CELL - t.y;
            const m = Math.min(l, r, u, b);
            if (m === l) t.x = cx * CELL - t.r; else if (m === r) t.x = cx * CELL + CELL + t.r;
            else if (m === u) t.y = cy * CELL - t.r; else t.y = cy * CELL + CELL + t.r;
          }
        }
      }
    }
    if (sim.exp) { if (sim.exp.hk.collide.length || sim.exp.bossHas) RY.Expedition.collide(sim, t); RY.Expedition.clamp(sim, t); return; }
    t.x = clamp(t.x, t.r, WPX - t.r); t.y = clamp(t.y, t.r, HPX - t.r);
  }

  function drive(sim, t, dx, dy, scale) {
    const sp = t.def.speed * (scale == null ? 1 : scale) * (t.pu ? RY.Expedition.speedK(t) : 1) * (sim.exp && sim.exp.hk.speed.length ? RY.Expedition.slow(sim, t) : 1) * (t.stk ? RY.Stickers.speedK(t) : 1);
    if (t.def.speed === 0) return;
    const tr = sim.exp ? RY.Expedition.traction(sim, t) : 0.3;
    t.vx += (dx * sp - t.vx) * tr; t.vy += (dy * sp - t.vy) * tr;
    if (!dx && !dy && Math.abs(t.vx) + Math.abs(t.vy) < 0.05) t.vx = t.vy = 0;
    const ox = t.x, oy = t.y;
    t.x += t.vx; t.y += t.vy;
    resolveWalls(sim, t);
    t.tread += Math.hypot(t.x - ox, t.y - oy);
    if (dx || dy) t.hull = turnToward(t.hull, Math.atan2(dy, dx), 0.17);
  }

  function separateTanks(sim) {
    const ts = sim.tanks;
    for (let i = 0; i < ts.length; i++) {
      const a = ts[i]; if (!a.alive || a.under || (a === sim.player && untouchable(a))) continue;
      for (let j = i + 1; j < ts.length; j++) {
        const b = ts[j]; if (!b.alive || b.under || (b === sim.player && untouchable(b))) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        const min = a.r + b.r, d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
        const wa = a.def.speed === 0 ? 0 : 1, wb = b.def.speed === 0 ? 0 : 1;
        if (!wa && !wb) continue;
        const o = (min - d) / (wa + wb), nx = dx / d, ny = dy / d;
        a.x -= nx * o * wa; a.y -= ny * o * wa; b.x += nx * o * wb; b.y += ny * o * wb;
        resolveWalls(sim, a); resolveWalls(sim, b);
      }
    }
  }

  function liveShells(sim, t) {
    let n = 0;
    for (const s of sim.shells) if (s.alive && s.owner === t.id) n++;
    return n;
  }
  function liveMines(sim, t) {
    let n = 0;
    for (const m of sim.mines) if (m.alive && m.owner === t.id && !m.mini) n++;
    return n;
  }

  function spawnShell(sim, o) {
    const s = {
      id: sim.nextId++, x: o.x, y: o.y, vx: Math.cos(o.ang) * o.speed, vy: Math.sin(o.ang) * o.speed, speed: o.speed,
      ric: o.ric, bounces: 0, owner: o.owner, team: o.team, age: 0, alive: true, kind: o.kind || 'basic', deflected: 0
    };
    if (o.x2) { Object.assign(s, o.x2); s.k2 = true; }
    sim.shells.push(s);
    if (sim.sv && o.team === 'p') RY.Survival.tagShell(sim, s);
    if (sim.mim && o.team === 'p') RY.Mimic.tagShell(sim, s);
    return s;
  }

  function fireWeapon(sim, t, ang) {
    const d = t.def;
    if (d.e2fire) return RY.Enemies2.fire(sim, t, ang);
    const n = d.burst === 'twin' ? 2 : d.burst === 'fan' ? 3 : 1;
    if (liveShells(sim, t) + n > d.maxShells) return false;
    t.cool = d.cooldown; t.recoil = 1;
    const a = ang + (d.aimErr ? (sim.rng() * 2 - 1) * d.aimErr : 0);
    const angs = n === 3 ? [a - 0.22, a, a + 0.22] : [a, a];
    const reach = t.r + 8;
    for (let i = 0; i < n; i++) {
      const aa = angs[i], off = n === 2 ? (i ? 5 : -5) : 0;
      const px = -Math.sin(a) * off, py = Math.cos(a) * off;
      let x = t.x + Math.cos(aa) * reach + px, y = t.y + Math.sin(aa) * reach + py;
      if (solidPx(sim, x, y)) { x = t.x; y = t.y; }
      spawnShell(sim, { x, y, ang: aa, speed: d.shellSpeed, ric: d.ric + (t.pu ? RY.Expedition.ricBonus(t) : 0), owner: t.id, team: t.team, kind: d.fireKind, x2: t.ill ? { ill: true } : t.level > 1 ? { hard: true } : null });
    }
    if (t.pu) RY.Expedition.afterFire(sim, t, a);
    sim.events.push({ type: 'fire', id: t.id, team: t.team, kind: d.fireKind, x: t.x + Math.cos(a) * reach, y: t.y + Math.sin(a) * reach, ang: a });
    return true;
  }

  function launchMortar(sim, t, tx, ty) {
    if (sim.mortars.some((m) => m.alive && m.owner === t.id)) return false;
    tx = clamp(tx, CELL + 4, WPX - CELL - 4); ty = clamp(ty, CELL + 4, HPX - CELL - 4);
    t.cool = t.def.cooldown; t.recoil = 1;
    sim.mortars.push({ x: t.x, y: t.y, tx, ty, t: 0, dur: C.MORTAR_FLIGHT, owner: t.id, team: t.team, alive: true });
    sim.events.push({ type: 'mortarLaunch', x: t.x, y: t.y, tx, ty });
    return true;
  }

  function layMine(sim, t) {
    if (liveMines(sim, t) >= (t.def.maxMines || 0)) return false;
    t.mineCool = 25;
    const m = { id: sim.nextId++, x: t.x, y: t.y, owner: t.id, team: t.team, age: 0, alive: true, nextBeep: C.MINE.arm };
    sim.mines.push(m);
    if (sim.sv && t.team === 'p') RY.Survival.tagMine(sim, m);
    sim.events.push({ type: 'mineLaid', x: t.x, y: t.y });
    return true;
  }

  function spawnMites(sim, t) {
    const a = t.hull + Math.PI / 2;
    for (const sgn of [-1, 1]) {
      const m = addTank(sim, 'mite', t.x + Math.cos(a) * 12 * sgn, t.y + Math.sin(a) * 12 * sgn, 'e');
      m.grace = 40; m.hull = m.turret = t.hull;
      m.vx = Math.cos(a) * 2 * sgn; m.vy = Math.sin(a) * 2 * sgn;
      resolveWalls(sim, m);
    }
    sim.events.push({ type: 'split', x: t.x, y: t.y });
  }

  function damageTank(sim, t, dmg, src) {
    if (!t.alive || t.iframes > 0) return;
    if (t.under && !RY.Enemies3.reachUnder(sim, t)) return;
    if (t.team === 'p') {
      if (sim.invulnerable || untouchable(t) || busy(t)) return;
      if (sim.sv && RY.Survival.absorb(sim, t)) return;
      if (t.pu && RY.Expedition.absorb(sim, t)) return;
      if (RY.Forms.absorb(sim, t, src)) return;
      if (active(sim, t)) {
        t.armor--; t.iframes = DC.HIT_IFRAMES;
        if (t.armor > 0) { sim.events.push({ type: 'pipLost', x: t.x, y: t.y, armor: t.armor }); return; }
      }
    }
    if (t.stk && RY.Stickers.absorb(sim, t)) return;
    t.hp -= dmg;
    if (t.hp > 0) {
      t.iframes = 30;
      sim.events.push({ type: 'bossHit', id: t.id, x: t.x, y: t.y, hp: t.hp });
      return;
    }
    t.alive = false;
    if (t.team === 'e' && !t.glued) sim.kills[t.type] = (sim.kills[t.type] || 0) + 1;
    sim.events.push({ type: 'tankDestroyed', id: t.id, tankType: t.type, team: t.team, x: t.x, y: t.y, boss: !!t.def.boss, color: t.def.color, by: sim.cause || 0, again: !!t.glued });
    if (sim.sv && t.team === 'e' && !t.glued) RY.Survival.onKill(sim, t);
    if (t.def.splits) spawnMites(sim, t);
    if (t.e2) RY.Enemies2.onDeath(sim, t);
    if (t.stk) RY.Stickers.onDeath(sim, t);
    if (sim.exp && sim.exp.hk.killed.length) RY.Expedition.onKill(sim, t);
  }

  function explode(sim, x, y, radius, o) {
    sim.events.push({ type: o.fx || 'explosion', x, y, radius, small: !!o.small });
    if (sim.exp) RY.Expedition.onExplode(sim, x, y, radius, o);
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      if (t === o.immune) continue;
      if (Math.hypot(t.x - x, t.y - y) < radius + t.r * 0.3 || (t === sim.player && RY.Forms.blastHit(sim, t, x, y, radius))) damageTank(sim, t, o.dmg, 'blast');
    }
    if (sim.clones && sim.clones.length) RY.Enemies2.blastClones(sim, x, y, radius);
    if (o.walls) {
      for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
        if (sim.grid[cy][cx] !== TT.BREAK) continue;
        if (Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) < radius + 8) {
          sim.grid[cy][cx] = TT.FLOOR;
          sim.events.push({ type: 'wallBreak', cx, cy });
        }
      }
      for (const m of sim.mines) if (m.alive && Math.hypot(m.x - x, m.y - y) < radius) detonateMine(sim, m, o.immune);
    }
  }

  function detonateMine(sim, m, immune) {
    if (!m.alive) return;
    m.alive = false;
    sim.cause = m.owner; sim.via = { k: 'mine' };
    explode(sim, m.x, m.y, m.blast || C.MINE.blast, { dmg: 2, walls: true, immune: immune || RY.Mimic?.spared(sim, m.owner) });
    if (m.cluster) RY.Survival.cluster(sim, m);
  }

  function shieldCovers(t, x, y) {
    return Math.abs(wrap(Math.atan2(y - t.y, x - t.x) - t.turret)) < t.def.shield;
  }

  function updateShells(sim) {
    for (const s of sim.shells) {
      if (!s.alive) continue;
      const fk = s.team === 'e' ? (sim.foldK || 1) : 1;
      if (s.k2 && RY.Enemies2.preShell(sim, s, fk) === false) continue;
      const n = Math.ceil(s.speed / 2.5);
      for (let i = 0; i < n && s.alive; i++) {
        const nx = s.x + s.vx * fk / n, ny = s.y + s.vy * fk / n;
        if (solidPx(sim, nx, ny)) {
          if (sim.e3 && sim.e3.blocks.length && RY.Enemies3.shellWall(sim, s, nx, ny)) break;
          if (sim.exp && RY.Expedition.shellWall(sim, s, nx, ny)) break;
          if (s.ric <= 0) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); if (s.burst) RY.Survival.burst(sim, s); if (s.k2) RY.Enemies2.shellEnd(sim, s); break; }
          const sx = solidPx(sim, nx, s.y), sy = solidPx(sim, s.x, ny);
          if (sx && !sy) s.vx = -s.vx; else if (sy && !sx) s.vy = -s.vy; else { s.vx = -s.vx; s.vy = -s.vy; }
          s.ric--; s.bounces++;
          sim.events.push({ type: 'ricochet', x: s.x, y: s.y });
          continue;
        }
        s.x = nx; s.y = ny;
        for (const t of sim.tanks) {
          if (!t.alive || t.under || (t === sim.player && (untouchable(t) || s.noSelf))) continue;
          if (t.id === s.owner && s.age < 8 && s.bounces === 0) continue;
          if ((s.skip && s.skip.has(t.id)) || (t.mmAlly && s.team === 'p')) continue;
          const dx = s.x - t.x, dy = s.y - t.y, rr = t.r + (s.rad || 3);
          if (dx * dx + dy * dy >= rr * rr) continue;
          if (s.k2 && RY.Enemies2.shellTouch(sim, s, t)) break;
          if (t.def.shield && s.bounces === 0 && shieldCovers(t, s.x, s.y)) {
            const d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, dot = s.vx * ux + s.vy * uy;
            if (dot >= 0) continue;
            s.vx -= 2 * dot * ux; s.vy -= 2 * dot * uy;
            s.x = t.x + ux * (rr + 1); s.y = t.y + uy * (rr + 1);
            s.deflected++;
            sim.events.push({ type: 'deflect', x: s.x, y: s.y });
            if (solidPx(sim, s.x, s.y) || s.deflected > 3) s.alive = false;
            break;
          }
          sim.events.push({ type: 'shellHit', x: s.x, y: s.y });
          sim.cause = s.owner; sim.via = { k: 'shell', b: s.bounces };
          damageTank(sim, t, 1, 'shell');
          if (s.pierce > 0) { s.pierce--; (s.skip ||= new Set()).add(t.id); continue; }
          s.alive = false;
          break;
        }
        if (s.alive && sim.clones && sim.clones.length && RY.Enemies2.shellClone(sim, s)) break;
        if (s.alive && RY.Forms.shellHit(sim, s)) break;
        if (!s.alive) break;
        for (const m of sim.mines) {
          if (m.alive && !s.ill && Math.hypot(m.x - s.x, m.y - s.y) < C.MINE.r + 3) { if (!s.echo) s.alive = false; detonateMine(sim, m); break; }
        }
        if (s.alive && sim.exp && RY.Expedition.shellObj(sim, s)) break;
      }
      s.age += fk;
      if (s.age > 900 && !s.echo) s.alive = false;
    }
    const sh = sim.shells;
    for (let i = 0; i < sh.length; i++) {
      const a = sh[i]; if (!a.alive) continue;
      for (let j = i + 1; j < sh.length; j++) {
        const b = sh[j]; if (!b.alive || (a.bone && b.bone) || (a.safe && b.safe)) continue;
        if (Math.hypot(a.x - b.x, a.y - b.y) < 8 + (a.rad ? a.rad - 3 : 0) + (b.rad ? b.rad - 3 : 0)) {
          if ((a.k2 || b.k2) && RY.Enemies2.clash(sim, a, b)) { if (!a.alive) break; continue; }
          a.alive = b.alive = false;
          sim.events.push({ type: 'cancel', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          break;
        }
      }
    }
    sim.shells = sh.filter((s) => s.alive);
  }

  function updateMortars(sim) {
    for (const m of sim.mortars) {
      if (!m.alive) continue;
      if ((m.t += (sim.foldK || 1)) >= m.dur) {
        m.alive = false;
        sim.events.push({ type: 'mortarLand', x: m.tx, y: m.ty });
        sim.cause = m.owner; sim.via = null;
        explode(sim, m.tx, m.ty, C.MORTAR_BLAST, { dmg: 1, walls: false, small: true, immune: RY.Mimic?.spared(sim, m.owner) });
      }
    }
    sim.mortars = sim.mortars.filter((m) => m.alive);
  }

  function updateMines(sim) {
    const M = C.MINE;
    for (const m of sim.mines.slice()) {
      if (!m.alive) continue;
      m.age += (sim.foldK || 1);
      if (m.age >= M.fuse) { detonateMine(sim, m); continue; }
      if (m.age < M.arm) continue;
      if (m.age >= m.nextBeep) {
        const rem = M.fuse - m.age;
        m.nextBeep = m.age + clamp(Math.round(rem * 0.12), 5, 40);
        sim.events.push({ type: 'mineBeep', x: m.x, y: m.y, urgency: 1 - rem / M.fuse });
      }
      for (const t of sim.tanks) {
        if (t.alive && t.team !== m.team && !t.under && !(t === sim.player && untouchable(t)) && Math.hypot(t.x - m.x, t.y - m.y) < M.trigger) { detonateMine(sim, m); break; }
      }
    }
    sim.mines = sim.mines.filter((m) => m.alive);
  }

  function tickTimers(t) {
    if (t.cool > 0) { t.cool--; if (t.stk && t.cool > 0 && RY.Stickers.rapid(t)) t.cool--; }
    if (t.grace > 0) t.grace--;
    if (t.mineCool > 0) t.mineCool--;
    if (t.iframes > 0) t.iframes--;
    t.recoil *= 0.82;
  }

  // ---------- Director's Cut ----------
  function abilityBlast(sim, x, y, radius, o) {
    const p = sim.player;
    if (sim.exp) RY.Expedition.onBlast(sim, x, y, radius, o);
    for (const t of sim.tanks) {
      if (!t.alive || t === p) continue;
      if (Math.hypot(t.x - x, t.y - y) < radius + t.r * 0.3) damageTank(sim, t, o.dmg);
    }
    if (o.shells) {
      for (const s of sim.shells) if (s.alive && Math.hypot(s.x - x, s.y - y) < radius) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); }
      sim.shells = sim.shells.filter((s) => s.alive);
    }
    for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
      if (sim.grid[cy][cx] !== TT.BREAK) continue;
      if (Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) < radius + 8) {
        sim.grid[cy][cx] = TT.FLOOR;
        sim.events.push({ type: 'wallBreak', cx, cy });
      }
    }
    for (const m of sim.mines) if (m.alive && Math.hypot(m.x - x, m.y - y) < radius) detonateMine(sim, m, p);
    if (sim.clones && sim.clones.length) RY.Enemies2.blastClones(sim, x, y, radius);
  }

  function crush(sim, t) {
    t.iframes = 0;
    sim.events.push({ type: 'crush', x: t.x, y: t.y });
    damageTank(sim, t, 99);
  }

  // runs every real tick, including ticks the world skips during the slow-motion unfold
  function directorTick(sim, p) {
    if (p.form === 'colossus' && p.xfT < DC.XF_DUR) p.xfT++;
    else if (p.form === 'tank' && p.xfT > 0) {
      p.xfT = Math.max(0, p.xfT - DC.XF_BACK);
      if (p.xfT === 0) sim.events.push({ type: 'foldDone' });
    }
    p.xf = p.xfT / DC.XF_DUR;
    sim.slowOn = p.form === 'colossus' && p.xfT > 0 && p.xfT < DC.XF_SLOW;
    if (p.form === 'colossus' && p.xfT === DC.XF_RING) {
      sim.ring = { x: p.x, y: p.y, t: 0 };
      sim.events.push({ type: 'shockRing', x: p.x, y: p.y, radius: DC.RING_R });
    }
    if (sim.ring) {
      const g = sim.ring, rad = DC.RING_R * Math.min(1, ++g.t / 10);
      for (const s of sim.shells) if (s.alive && Math.hypot(s.x - g.x, s.y - g.y) < rad) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); }
      sim.shells = sim.shells.filter((s) => s.alive);
      if (g.t >= 10) sim.ring = null;
    }
    if (p.cdMissile > 0) p.cdMissile--;
    if (p.cdJump > 0) p.cdJump--;
    if (p.cdTele > 0) p.cdTele--;
    if (p.cdGrap > 0) p.cdGrap--;
    if (p.teleT > 0) p.teleT--;
    if (active(sim, p) && p.armor < DC.ARMOR) {
      if (++p.armorT >= DC.ARMOR_REGEN) { p.armor++; p.armorT = 0; sim.events.push({ type: 'pipGain', x: p.x, y: p.y, armor: p.armor }); }
    } else p.armorT = 0;
  }

  // the Colossus is registered as a form (colossus.js) but lives here: these are its enter/exit hooks
  function colossusEnter(sim, p, from) {
    p.armor = DC.ARMOR; p.armorT = 0;
    if (from === 'tank') { p.xfT = 1; sim.events.push({ type: 'transform', dir: 1, x: p.x, y: p.y }); }
    else { p.xfT = DC.XF_DUR - DC.XF_FROM; p.xf = p.xfT / DC.XF_DUR; sim.events.push({ type: 'colossusMorph', from, x: p.x, y: p.y }); }
  }

  function colossusExit(sim, p, to) {
    p.grap = null;
    if (to === 'tank') { p.xfT = DC.XF_DUR - 1; sim.events.push({ type: 'transform', dir: -1, x: p.x, y: p.y }); }
    else { p.xfT = 0; p.xf = 0; p.jump = null; }
  }

  function superMissile(sim, p, inp) {
    const M = DC.MISSILE, tx = clamp(inp.ax, 0, WPX), ty = clamp(inp.ay, 0, HPX);
    p.cdMissile = M.cd; p.recoil = 1;
    sim.events.push({ type: 'superMissile', x: tx, y: ty, sx: p.x, sy: p.y, ang: p.turret, radius: M.radius });
    abilityBlast(sim, tx, ty, M.radius, { dmg: M.dmg, shells: true });
  }

  function startJump(sim, p, inp) {
    const J = DC.JUMP;
    let dx = inp.mx || 0, dy = inp.my || 0, l = Math.hypot(dx, dy);
    if (!l) { const v = Math.hypot(p.vx, p.vy); if (v > 0.8) { dx = p.vx; dy = p.vy; l = v; } }
    const ex = l ? clamp(p.x + (dx / l) * J.dist, CELL, WPX - CELL) : p.x, ey = l ? clamp(p.y + (dy / l) * J.dist, CELL, HPX - CELL) : p.y;
    p.jump = { t: 0, sx: p.x, sy: p.y, ex, ey };
    if (l) p.hull = Math.atan2(dy, dx);
    sim.events.push({ type: 'jump', x: p.x, y: p.y, ex, ey });
  }

  function stepJump(sim, p) {
    const J = DC.JUMP, j = p.jump, k = ++j.t / J.dur;
    p.vx = (j.ex - j.sx) / J.dur; p.vy = (j.ey - j.sy) / J.dur;
    p.x = j.sx + (j.ex - j.sx) * Math.min(1, k); p.y = j.sy + (j.ey - j.sy) * Math.min(1, k);
    p.z = Math.sin(Math.min(1, k) * Math.PI) * J.height;
    if (j.t < J.dur) return;
    p.jump = null; p.z = 0; p.vx = p.vy = 0; p.x = j.ex; p.y = j.ey;
    settle(sim, p);
    p.cdJump = J.cd;
    sim.events.push({ type: 'land', x: p.x, y: p.y, radius: J.radius });
    abilityBlast(sim, p.x, p.y, J.radius, { dmg: 2, shells: false });
  }

  function teleport(sim, p, inp) {
    const T = DC.TELE, fx = p.x, fy = p.y;
    p.x = clamp(inp.ax, 0, WPX); p.y = clamp(inp.ay, 0, HPX);
    settle(sim, p);
    p.vx = p.vy = 0; p.cdTele = T.cd; p.teleT = T.anim; p.grap = null;
    p.iframes = Math.max(p.iframes, T.grace);
    sim.events.push({ type: 'teleport', fx, fy, x: p.x, y: p.y, hull: p.hull });
  }

  function startGrapple(sim, p, inp) {
    const G = DC.GRAPPLE, ang = Math.atan2(inp.ay - p.y, inp.ax - p.x), ux = Math.cos(ang), uy = Math.sin(ang);
    let len = G.range, hit = null, tank = null;
    const pts = sim.exp ? RY.Expedition.bossPoints(sim) : [];
    for (let d = 4; d <= G.range; d += 4) {
      const x = p.x + ux * d, y = p.y + uy * d;
      if (pts.length && pts.some((pt) => RY.ExpMods.ptDist(pt, x, y) < 4)) { len = d; hit = 'boss'; break; }
      if (solidPx(sim, x, y)) { len = d; hit = 'wall'; break; }
      for (const t of sim.tanks) if (t.alive && t.team === 'e' && !t.under && Math.hypot(t.x - x, t.y - y) < t.r) { tank = t; break; }
      if (tank) { len = d; hit = 'tank'; break; }
    }
    p.cdGrap = G.cd;
    p.grap = { state: 'out', ang, hitLen: len, hit, tank, x: p.x, y: p.y, sx: p.x, sy: p.y, len: 0, ax: p.x + ux * len, ay: p.y + uy * len, reelT: 0 };
    p.turret = ang;
    sim.events.push({ type: 'grappleFire', x: p.x, y: p.y, ang });
  }

  function stepClaw(sim, p) {
    const g = p.grap, G = DC.GRAPPLE;
    if (g.state === 'out') {
      g.len = Math.min(g.hitLen, g.len + G.out);
      g.x = g.sx + Math.cos(g.ang) * g.len; g.y = g.sy + Math.sin(g.ang) * g.len;
      if (g.len < g.hitLen) return;
      if (g.hit) {
        g.state = 'reel'; sim.events.push({ type: 'grappleAttach', x: g.x, y: g.y, kind: g.hit === 'boss' ? 'wall' : g.hit });
        if (g.hit === 'boss') { RY.Expedition.strikeAt(sim, g.x, g.y, 8, 'power'); RY.Expedition.bossAffect(sim, 'grapple', { x: g.x, y: g.y }); }
      }
      else { g.state = 'retract'; sim.events.push({ type: 'grappleMiss', x: g.x, y: g.y }); }
    } else if (g.state === 'retract') {
      const dx = p.x - g.x, dy = p.y - g.y, d = Math.hypot(dx, dy);
      if (d <= G.retract) { p.grap = null; sim.events.push({ type: 'grappleDone', x: p.x, y: p.y }); return; }
      g.x += (dx / d) * G.retract; g.y += (dy / d) * G.retract;
    }
  }

  function stepReel(sim, p) {
    const g = p.grap, G = DC.GRAPPLE;
    let tx = g.ax, ty = g.ay, stop = p.r + 3, anchored = g.hit === 'tank' && g.tank;
    if (anchored && g.tank.alive) { tx = g.tank.x; ty = g.tank.y; g.ax = tx; g.ay = ty; g.x = tx; g.y = ty; stop = p.r + g.tank.r + 4; }
    else if (anchored) { g.hit = 'wall'; anchored = false; }
    const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
    g.reelT++;
    const move = Math.max(0, Math.min(G.reel, d - stop));
    if (d > 1e-6) { p.x += (dx / d) * move; p.y += (dy / d) * move; p.hull = Math.atan2(dy, dx); }
    p.vx = d > 1e-6 ? (dx / d) * move : 0; p.vy = d > 1e-6 ? (dy / d) * move : 0;
    p.z = 14;
    for (const t of sim.tanks) {
      if (t.alive && t.team === 'e' && !t.under && Math.hypot(t.x - p.x, t.y - p.y) < p.r + t.r + 6) crush(sim, t);
    }
    if (d - move > stop + 0.5 && g.reelT < 90) return;
    p.grap = null; p.z = 0; p.vx = p.vy = 0;
    settle(sim, p);
    sim.events.push({ type: 'grappleDone', x: p.x, y: p.y });
  }

  function updatePlayer(sim, p, inp) {
    tickTimers(p);
    const dir = sim.mode === 'director';
    if (dir && RY.Forms.update(sim, p, inp)) return;
    if (dir) {
      if (p.jump) { stepJump(sim, p); return; }
      if (p.grap && p.grap.state === 'reel') { stepReel(sim, p); return; }
    }
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my);
    const sc = !dir ? 1 : busy(p) ? 0.5 : active(sim, p) ? DC.SPEED : 1;
    drive(sim, p, l ? mx / l : 0, l ? my / l : 0, sc);
    if (inp.ax != null) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    if (!dir) {
      if (inp.fire && p.cool <= 0) fireWeapon(sim, p, p.turret);
      if (inp.mine && p.mineCool <= 0) layMine(sim, p);
      return;
    }
    if (busy(p)) return;
    if (inp.formKey && RY.Forms.switchTo(sim, p, inp.formKey)) return;
    if (!active(sim, p)) {
      if (inp.fire && p.cool <= 0) fireWeapon(sim, p, p.turret);
      if (inp.mine && p.mineCool <= 0) layMine(sim, p);
      return;
    }
    const aim = inp.ax != null;
    if (p.grap) stepClaw(sim, p);
    if (aim && inp.fire && p.cdMissile <= 0) superMissile(sim, p, inp);
    if (inp.space && p.cdJump <= 0 && !p.grap) { startJump(sim, p, inp); return; }
    if (aim && inp.secondary && p.cdTele <= 0) teleport(sim, p, inp);
    if (aim && inp.shift && p.cdGrap <= 0 && !p.grap) startGrapple(sim, p, inp);
  }

  function updateEnemy(sim, t) {
    const fk = sim.foldK || 1;
    if (fk < 1 && !sim.foldTick) { if (t.cmd) drive(sim, t, t.cmd.mx, t.cmd.my, (t.cmd.speed || 1) * fk); return; }
    tickTimers(t);
    const cmd = t.frozen ? { mx: 0, my: 0, aim: t.turret } : t.e2 ? RY.Enemies2.think(sim, t) : RY.AI.think(sim, t);
    t.cmd = cmd;
    if (t.def.turn) t.turret = turnToward(t.turret, cmd.aim, t.def.turn);
    drive(sim, t, cmd.mx, cmd.my, fk < 1 ? (cmd.speed || 1) * fk : cmd.speed);
    if (t.grace > 0 || t.frozen) return;
    if (cmd.fire && t.cool <= 0) fireWeapon(sim, t, t.turret);
    if (cmd.mortar && t.cool <= 0 && Math.abs(wrap(cmd.aim - t.turret)) < 0.35) {
      const e = 24;
      if (t.mmAlly && t.type === 'tosser') RY.Mimic.allyLob(sim, t, cmd.mortar);
      else launchMortar(sim, t, cmd.mortar.x + (sim.rng() * 2 - 1) * e, cmd.mortar.y + (sim.rng() * 2 - 1) * e);
    }
    if (cmd.mine && t.mineCool <= 0) layMine(sim, t);
    if (cmd.e2) RY.Enemies2.act(sim, t, cmd);
  }

  function step(sim, input, input2) {
    sim.events.length = 0;
    sim.tick++;
    const p = sim.player;
    if (sim.sv) RY.Survival.pre(sim);
    if (sim.mode === 'director') {
      directorTick(sim, p);
      RY.Forms.tick(sim, p, input);
      if (sim.slowOn && (sim.slowAcc += sim.slowK || DC.SLOW) < 1) return;
      if (sim.slowOn) sim.slowAcc -= 1;
    }
    if (sim.exp && RY.Expedition.pre(sim)) return;
    if (p.alive) updatePlayer(sim, p, input || {});
    const p2 = sim.players && sim.players[1];
    if (p2 && p2.alive) updatePlayer(sim, p2, input2 || {});
    const n = sim.tanks.length;
    for (let i = 0; i < n; i++) {
      const t = sim.tanks[i];
      if (t.alive && t !== p && t !== p2) updateEnemy(sim, t);
    }
    if (sim.e2) RY.Enemies2.tick(sim);
    separateTanks(sim);
    updateShells(sim);
    updateMortars(sim);
    updateMines(sim);
    if (sim.stk) RY.Stickers.tick(sim);
    if (sim.exp) RY.Expedition.post(sim);
    if (sim.status === 'play') {
      if (!p.alive && !(p2 && p2.alive)) { sim.status = 'lost'; sim.endTick = sim.tick; }
      else if (!sim.sv && !sim.exp && !sim.tanks.some((t) => t.team === 'e' && t.alive)) { sim.status = 'won'; sim.endTick = sim.tick; }
    }
  }

  function lineClear(sim, x1, y1, x2, y2) {
    const d = Math.hypot(x2 - x1, y2 - y1), n = Math.ceil(d / 6);
    for (let i = 1; i < n; i++) {
      const k = i / n;
      if (solidPx(sim, x1 + (x2 - x1) * k, y1 + (y2 - y1) * k)) return false;
    }
    return true;
  }

  // Predicts a shell's path including ricochets. `closest` = nearest approach to the target (default: the player) before the path ends.
  function rayCast(sim, shooter, ang, ric, maxLen, target) {
    maxLen = maxLen || 1500;
    const STEP = 4, p = target || sim.player;
    let dx = Math.cos(ang) * STEP, dy = Math.sin(ang) * STEP;
    let x = shooter.x + dx * ((shooter.r + 8) / STEP), y = shooter.y + dy * ((shooter.r + 8) / STEP);
    if (solidPx(sim, x, y)) { x = shooter.x; y = shooter.y; }
    let b = 0, len = 0, closest = 1e9;
    const ts = sim.tanks;
    while (len < maxLen) {
      const nx = x + dx, ny = y + dy;
      if (solidPx(sim, nx, ny)) {
        if (b >= ric) return { hit: null, bounces: b, closest, len };
        const sx = solidPx(sim, nx, y), sy = solidPx(sim, x, ny);
        if (sx && !sy) dx = -dx; else if (sy && !sx) dy = -dy; else { dx = -dx; dy = -dy; }
        b++;
        continue;
      }
      x = nx; y = ny; len += STEP;
      if (p.alive) { const dd = Math.hypot(p.x - x, p.y - y); if (dd < closest) closest = dd; }
      for (let i = 0; i < ts.length; i++) {
        const t = ts[i];
        if (!t.alive || t.under || (t === shooter && b === 0 && len < 40)) continue;
        const ex = x - t.x, ey = y - t.y, rr = t.r + 3;
        if (ex * ex + ey * ey >= rr * rr) continue;
        if (t.def.shield && b === 0 && shieldCovers(t, x, y)) return { hit: null, deflect: true, bounces: b, closest, len };
        return { hit: t, bounces: b, closest, len };
      }
    }
    return { hit: null, bounces: b, closest, len };
  }

  RY.Sim = {
    create, step, addTank, spawnShell, fireWeapon, layMine, launchMortar, rayCast, lineClear, solidPx, tileAt, blockCell,
    wrap, turnToward, shieldCovers, nearestFree, busy, active, untouchable, liveShells, liveMines, mulberry32, damageTank, TAU, WPX, HPX,
    drive, resolveWalls, spawnBeside
  };
  RY.Sim.x = { resolveWalls, settle, drive, detonateMine, solidCell, tickTimers, explode, abilityBlast, untouchable, colossusEnter, colossusExit };
})();
