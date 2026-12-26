(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, E = RY.E2, CELL = C.CELL, TAU = Math.PI * 2;
  const S = () => RY.Sim, AI = () => RY.AI;
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lvIdx = (t) => (t.level || 1) - 1;

  // ---------- levels ----------
  // type-specific extras applied to the level-2/3 copy of a def (index 1 or 2)
  const UP = {
    echo: (d, l) => { if (l === 2) d.maxShells = 3; },
    hound: (d, l) => { if (l === 2) d.maxShells = 2; },
    rattler: (d, l) => { d.burst = l === 2 ? E.RATTLER.burst3 : E.RATTLER.burst; },
    skater: (d, l) => { d.charges = E.SKATER.charges[l]; },
    mirage: (d, l) => { d.clones = E.MIRAGE.clones[l]; },
    quartermaster: (d, l) => { d.maxMines = E.QM.mines[l]; },
    tosser: (d, l) => { d.maxMines = E.TOSSER.mines[l]; d.bounce = E.TOSSER.bounce[l]; d.fan = E.TOSSER.fan[l]; },
    fable: (d) => { d.dodge = RY.TANKS.fable.dodge; }
  };
  const cache = {};
  function defFor(type, lvl) {
    const key = type + lvl;
    if (cache[key]) return cache[key];
    const base = RY.TANKS[type], l = lvl - 1, K = E.LEVEL, d = Object.assign({}, base);
    d.cooldown = Math.round(base.cooldown * K.reload[l]);
    d.lvl = lvl;
    if (l === 2) {
      d.shellSpeed = base.shellSpeed * K.speedK[l];
      if (base.ric > 0) d.ric = base.ric + 1;
      d.aimErr = base.aimErr * K.aimK[l];
      d.dodge = Math.min(0.95, base.dodge + K.dodgeAdd[l]);
      if (base.lead) d.lead = Math.min(1, base.lead + 0.15);
    }
    if (UP[type]) UP[type](d, l);
    return (cache[key] = d);
  }
  // tank init, called from addTank for new types and any level > 1
  function init(sim, t) {
    sim.e2 = true;
    t.e2 = !!t.def.e2;
    if (!t.e2) return;
    t.vis = t.type === 'phantom' ? 0 : 1; t.reveal = 0; t.nextReveal = 150 + (t.id % 7) * 22;
    t.maxCharges = t.def.charges || (t.type === 'skater' ? E.SKATER.charges[0] : 0); t.charges = t.maxCharges; t.chargeT = 0; t.dashT = 0; t.dash = null; t.spin = 0; t.rt = null;
    t.cl = []; t.cloned = false; t.resplit = false; t.splitT = 0;
  }

  // ---------- shell flight prediction ----------
  // ticks until a shell starts to overlap tank t (bounces followed, up to 6), or null within the horizon
  function eta(sim, s, t, horizon, rad) {
    let x = s.x, y = s.y, vx = s.vx, vy = s.vy, ric = Math.min(s.ric, 6);
    const n = Math.ceil(Math.hypot(vx, vy) / 2.5), sp = S().solidPx, rr = t.r + (rad != null ? rad : 3);
    for (let k = 1; k <= horizon; k++) {
      for (let i = 0; i < n; i++) {
        const nx = x + vx / n, ny = y + vy / n;
        if (sp(sim, nx, ny)) {
          if (ric <= 0) return null;
          const sx = sp(sim, nx, y), sy = sp(sim, x, ny);
          if (sx && !sy) vx = -vx; else if (sy && !sx) vy = -vy; else { vx = -vx; vy = -vy; }
          ric--; continue;
        }
        x = nx; y = ny;
        if ((x - t.x) * (x - t.x) + (y - t.y) * (y - t.y) < rr * rr) return { t: k, vx, vy };
      }
    }
    return null;
  }

  function freeDir(sim, t, ux, uy, dist) {
    const c = (k) => S().tileAt(sim, Math.floor((t.x + ux * k) / CELL), Math.floor((t.y + uy * k) / CELL)) === 0;
    return c(dist) && c(dist * 0.5);
  }

  // ---------- per-type think adjustments ----------
  function echoAdj(sim, t, cmd) {
    cmd.e2 = true;
    let worst = null;
    for (const s of sim.shells) {
      if (!s.alive || s.owner !== t.id) continue;
      const r = eta(sim, s, t, 90, 6);
      if (r && (!worst || r.t < worst.t)) worst = r;
    }
    if (!worst) return;
    const sp = Math.hypot(worst.vx, worst.vy) || 1;
    let side = sim.rng() < 0.5 ? 1 : -1, ux = (-worst.vy / sp) * side, uy = (worst.vx / sp) * side;
    if (!freeDir(sim, t, ux, uy, t.r + 14)) { ux = -ux; uy = -uy; }
    cmd.mx = ux; cmd.my = uy; cmd.speed = 1;
  }

  function phantomAdj(sim, t, cmd) { cmd.e2 = true; }

  function rattlerAdj(sim, t, cmd) {
    const p = AI().target(sim, t), R = E.RATTLER, rt = t.rt || (t.rt = { st: 'idle', k: 0, n: 0 });
    cmd.e2 = true;
    const ready = cmd.fire;
    cmd.fire = false;
    if (rt.st === 'idle') {
      t.spin = Math.max(0, t.spin - 0.05);
      if (ready && p.alive) { rt.st = 'spin'; rt.k = R.spin; }
      return;
    }
    const dx = p.x - t.x, dy = p.y - t.y;
    AI().strafe(sim, t, cmd, dx, dy, Math.hypot(dx, dy), t.def.keep);
    cmd.speed = rt.st === 'spin' ? 0.5 : 0.8;
    cmd.aim = Math.atan2(dy, dx);
    if (rt.st === 'spin') {
      t.spin = Math.min(1, 1 - rt.k / R.spin);
      if (--rt.k <= 0) { rt.st = 'burst'; rt.k = 0; const b = Array.isArray(t.def.burst) ? t.def.burst : R.burst; rt.n = b[0] + Math.floor(sim.rng() * (b[1] - b[0] + 1)); }
    }
  }

  function janusVolley(sim, t, ang) {
    const d = t.def, tg = AI().target(sim, t), w = (d.aimErr || 0) + 0.03;
    const a = S().rayCast(sim, t, ang, d.ric, 0, tg), b = S().rayCast(sim, t, ang + Math.PI, d.ric, 0, tg);
    const bad = (r) => r.hit && r.hit.team === 'e';
    let safe = !bad(a) && !bad(b) && !a.deflect;
    // shots spread by the aim error: a grazing return that the centre ray misses still counts
    for (let i = 0; safe && i < 4; i++) {
      const o = (i & 1 ? w : -w) * (i < 2 ? 1 : 0.5), r = S().rayCast(sim, t, ang + o, d.ric, 0, tg), q = S().rayCast(sim, t, ang + o + Math.PI, d.ric, 0, tg);
      if (bad(r) || bad(q)) safe = false;
    }
    return { front: a, back: b, safe };
  }
  // would the volley fire right now? Returns { fire, safe, misjudged }
  function janusDecide(sim, t) {
    const ai = t.ai, v = janusVolley(sim, t, t.turret), err = E.JANUS.err[lvIdx(t)];
    if (ai.jRoll == null) ai.jRoll = sim.rng() < err;
    const p = AI().target(sim, t);
    const hits = v.front.hit === p || v.front.closest < p.r + 3 + 22;
    return { fire: hits && (v.safe || ai.jRoll), safe: v.safe, misjudged: hits && !v.safe && ai.jRoll, hits };
  }
  function janusAdj(sim, t, cmd) {
    const ai = t.ai, p = AI().target(sim, t);
    cmd.e2 = true;
    if (!p.alive) return;
    if (ai.jMove > 0) {
      ai.jMove--;
      const dx = ai.jGo.x - t.x, dy = ai.jGo.y - t.y, l = Math.hypot(dx, dy) || 1;
      if (l > 6) { cmd.mx = dx / l; cmd.my = dy / l; cmd.speed = 1; } else ai.jMove = 0;
    }
    if (!cmd.fire) return;
    const dec = janusDecide(sim, t);
    if (dec.fire) return;
    cmd.fire = false;
    if (!(ai.jMove > 0) && t.cool <= 0 && (ai.jSearch = (ai.jSearch || 0) - 1) <= 0) {
      ai.jSearch = 20;
      const ox = t.x, oy = t.y;
      let best = null, bs = 1e9;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU, nx = ox + Math.cos(a) * 44, ny = oy + Math.sin(a) * 44;
        if (S().tileAt(sim, Math.floor(nx / CELL), Math.floor(ny / CELL)) !== 0) continue;
        t.x = nx; t.y = ny;
        const aim = Math.atan2(p.y - ny, p.x - nx), v = janusVolley(sim, t, aim);
        const good = v.safe && (v.front.hit === p || v.front.closest < p.r + 25) && S().lineClear(sim, nx, ny, p.x, p.y);
        t.x = ox; t.y = oy;
        if (good) { const sc = Math.abs(wrap(aim - t.turret)); if (sc < bs) { bs = sc; best = { x: nx, y: ny }; } }
      }
      if (best) { ai.jGo = best; ai.jMove = 40; }
    }
  }

  function houndAdj(sim, t, cmd) {
    const p = AI().target(sim, t);
    cmd.e2 = true;
    if (!p.alive || cmd.fire || t.cool > 0 || t.grace > 0) return;
    const dx = p.x - t.x, dy = p.y - t.y, dist = Math.hypot(dx, dy);
    if (!t.ai.los && dist < 460) {
      const a = Math.atan2(dy, dx);
      cmd.aim = a;
      if (Math.abs(wrap(a - t.turret)) < 0.12 && S().liveShells(sim, t) < t.def.maxShells) cmd.fire = true;
    }
  }

  function skaterAdj(sim, t, cmd) {
    const K = E.SKATER;
    cmd.e2 = true;
    if (t.dashT > 0) { t.dashT--; cmd.mx = t.dash.x; cmd.my = t.dash.y; cmd.speed = K.dashSpeed; return; }
    if (t.charges <= 0) return;
    let best = null;
    for (const s of sim.shells) {
      if (!s.alive || s.team !== 'p') continue;
      const r = eta(sim, s, t, K.warn, 3);
      if (r && r.t >= 2 && (!best || r.t < best.t)) best = r;
    }
    if (!best) return;
    const sp = Math.hypot(best.vx, best.vy) || 1, px = -best.vy / sp, py = best.vx / sp;
    let side = sim.rng() < 0.5 ? 1 : -1;
    if (!freeDir(sim, t, px * side, py * side, 40)) side = -side;
    if (!freeDir(sim, t, px * side, py * side, 40)) return;
    t.dash = { x: px * side, y: py * side }; t.dashT = K.dashT; t.charges--;
    if (t.chargeT <= 0) t.chargeT = K.recharge;
    sim.events.push({ type: 'e2dash', id: t.id, x: t.x, y: t.y, dx: t.dash.x, dy: t.dash.y });
    cmd.mx = t.dash.x; cmd.my = t.dash.y; cmd.speed = K.dashSpeed;
  }

  function landing(sim, t, p) {
    const flight = E.TOSSER.flight, v = Math.hypot(p.vx, p.vy);
    let x, y;
    if (v > 0.6) { x = p.x + p.vx * flight * 0.9; y = p.y + p.vy * flight * 0.9; }
    else {
      const path = AI().astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(t.x / CELL), Math.floor(t.y / CELL));
      const w = path[Math.min(2, path.length - 1)];
      x = w ? w.x : p.x; y = w ? w.y : p.y;
    }
    x += (sim.rng() * 2 - 1) * 14; y += (sim.rng() * 2 - 1) * 14;
    const f = S().nearestFree(sim, x, y);
    // the player's heading (or the throw line when standing still): bounces continue along it, fans spread across it
    const ux = v > 0.6 ? p.vx / v : f.x - t.x, uy = v > 0.6 ? p.vy / v : f.y - t.y, ul = Math.hypot(ux, uy) || 1;
    return { x: f.x, y: f.y, ux: ux / ul, uy: uy / ul };
  }
  function lobsAlive(sim, t) { let n = 0; for (const l of sim.lobs || []) if (l.alive && l.owner === t.id) n++; return n; }
  function tosserAdj(sim, t, cmd) {
    const p = AI().target(sim, t);
    cmd.e2 = true;
    if (!cmd.mortar || !p.alive) { cmd.mortar = null; return; }
    cmd.mortar = null;
    if (t.cool > 0 || S().liveMines(sim, t) + lobsAlive(sim, t) + (t.def.fan || 1) > t.def.maxMines) return;
    const l = landing(sim, t, p);
    if (Math.hypot(l.x - t.x, l.y - t.y) < E.TOSSER.minRange) return;
    cmd.lob = l; cmd.aim = Math.atan2(l.y - t.y, l.x - t.x);
  }

  function qmAdj(sim, t, cmd) {
    const ai = t.ai, p = AI().target(sim, t);
    cmd.e2 = true;
    if (!p.alive) return;
    if (--ai.qmT > 0 || ai.qmT === undefined) { if (ai.qmT === undefined) ai.qmT = 30 + ((sim.rng() * 40) | 0); return; }
    ai.qmT = 20;
    if (t.grace > 0 || t.mineCool > 0 || S().liveMines(sim, t) >= t.def.maxMines) return;
    const dist = Math.hypot(p.x - t.x, p.y - t.y);
    if (dist < 130 || dist > 580) return;
    for (const m of sim.mines) if (m.alive && Math.hypot(m.x - t.x, m.y - t.y) < E.QM.spacing) return;
    const cx = Math.floor(t.x / CELL), cy = Math.floor(t.y / CELL);
    let walls = 0, side = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (!i && !j) continue;
      if (S().blockCell(sim, cx + i, cy + j)) { walls++; if (!i || !j) side++; }
    }
    const toT = (t.x - p.x) * p.vx + (t.y - p.y) * p.vy;
    let score = Math.min(3, walls * 0.6 + side * 0.4);
    if (toT > 0 && Math.hypot(p.vx, p.vy) > 0.8) score += 1.6;
    if (!ai.los) score += 1;
    ai.qmDry = (ai.qmDry || 0) + 1;
    if (score >= 2.6 || ai.qmDry > 14) { cmd.mine = true; ai.qmDry = 0; }
  }

  const ADJ = { echo: echoAdj, phantom: phantomAdj, rattler: rattlerAdj, janus: janusAdj, hound: houndAdj, skater: skaterAdj, tosser: tosserAdj, quartermaster: qmAdj };

  function think(sim, t) {
    const cmd = AI().think(sim, t), f = ADJ[t.type];
    if (f) f(sim, t, cmd);
    return cmd;
  }

  // ---------- acting (runs after movement and the ordinary fire/mine handling) ----------
  function bullet(sim, t) {
    const R = E.RATTLER, a = t.turret + (sim.rng() * 2 - 1) * R.spread, reach = t.r + 8;
    let x = t.x + Math.cos(a) * reach, y = t.y + Math.sin(a) * reach;
    if (S().solidPx(sim, x, y)) { x = t.x; y = t.y; }
    S().spawnShell(sim, { x, y, ang: a, speed: t.def.shellSpeed, ric: 0, owner: t.id, team: t.team, kind: 'bullet', x2: { bullet: true, rad: R.rad, life: R.life, hard: t.level > 1 } });
    t.recoil = 0.6;
    sim.events.push({ type: 'fire', id: t.id, team: t.team, kind: 'bullet', x, y, ang: a });
  }

  // one throw: a fan of `def.fan` mines across the player's heading, each hopping once along it when `def.bounce` is set
  function lobMine(sim, t, l) {
    const K = E.TOSSER, d = t.def, n = d.fan || 1, ux = l.ux || 0, uy = l.uy || 0;
    t.cool = d.cooldown; t.recoil = 1;
    sim.lobs || (sim.lobs = []);
    for (let i = 0; i < n; i++) {
      const o = n > 1 ? (i - (n - 1) / 2) * K.spread : 0, a = n > 1 ? S().nearestFree(sim, l.x - uy * o, l.y + ux * o) : l;
      const lob = { id: sim.nextId++, x: t.x, y: t.y, tx: a.x, ty: a.y, t: 0, dur: K.flight, owner: t.id, team: t.team, alive: true, hop: 0 };
      if (d.bounce && (ux || uy)) { const b = S().nearestFree(sim, a.x + ux * K.hopDist, a.y + uy * K.hopDist); lob.bx = b.x; lob.by = b.y; }
      sim.lobs.push(lob);
    }
    sim.events.push({ type: 'e2lob', x: t.x, y: t.y, tx: l.x, ty: l.y, dur: K.flight, n });
  }

  function act(sim, t, cmd) {
    if (t.recoil === 1 && (t.type === 'phantom')) t.reveal = Math.max(t.reveal, E.PHANTOM.revealFire);
    if (t.recoil === 1 && t.type === 'janus') t.ai.jRoll = null;
    if (t.type === 'rattler' && t.rt) {
      const rt = t.rt;
      if (rt.st === 'burst' && --rt.k <= 0) {
        bullet(sim, t); rt.k = E.RATTLER.gap;
        if (--rt.n <= 0) { rt.st = 'idle'; t.cool = t.def.cooldown; }
      }
    }
    if (t.type === 'tosser' && cmd.lob && t.cool <= 0 && Math.abs(wrap(cmd.aim - t.turret)) < 0.35) lobMine(sim, t, cmd.lob);
  }

  // ---------- firing (def.e2fire types) ----------
  function fire(sim, t, ang) {
    const d = t.def, n = t.type === 'janus' ? 2 : 1, hard = t.level > 1;
    if (S().liveShells(sim, t) + n > d.maxShells) return false;
    t.cool = d.cooldown; t.recoil = 1;
    const a = ang + (d.aimErr ? (sim.rng() * 2 - 1) * d.aimErr : 0), reach = t.r + 8;
    for (let i = 0; i < n; i++) {
      const aa = a + i * Math.PI;
      let x = t.x + Math.cos(aa) * reach, y = t.y + Math.sin(aa) * reach;
      if (S().solidPx(sim, x, y)) { x = t.x; y = t.y; }
      const o = { x, y, ang: aa, speed: d.shellSpeed, ric: d.ric + (t.pu ? RY.Expedition.ricBonus(t) : 0), owner: t.id, team: t.team, kind: d.fireKind, x2: hard ? { hard } : null };
      if (t.type === 'echo') { o.ric = Infinity; o.x2 = { echo: true, hard }; }
      else if (t.type === 'rocketeer') o.x2 = { rad: E.ROCKET.rad, boom: E.ROCKET.boom, hard };
      else if (t.type === 'hound') o.x2 = { homing: true, turn: E.HOUND.turn[lvIdx(t)], boom: E.HOUND.boom, rad: E.HOUND.rad, life: E.HOUND.life, hard };
      S().spawnShell(sim, o);
    }
    if (t.pu) RY.Expedition.afterFire(sim, t, a);
    sim.events.push({ type: 'fire', id: t.id, team: t.team, kind: d.fireKind, x: t.x + Math.cos(a) * reach, y: t.y + Math.sin(a) * reach, ang: a });
    return true;
  }

  // ---------- shell hooks ----------
  function boom(sim, s) {
    s.alive = false;
    sim.cause = s.owner; sim.via = null;
    S().x.explode(sim, s.x, s.y, s.boom, { dmg: 1, walls: false, small: true, fx: s.kind === 'rocket' ? 'e2rocketBoom' : null, immune: s.safe ? sim.player : undefined });
  }
  function preShell(sim, s, fk) {
    if (s.life != null && s.age >= s.life) { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); return false; }
    if (s.homing) {
      const p = AI().target(sim, s);
      if (p && p.alive) {
        const ang = Math.atan2(s.vy, s.vx), want = Math.atan2(p.y - s.y, p.x - s.x), r = s.turn * fk;
        const na = ang + clamp(wrap(want - ang), -r, r);
        s.vx = Math.cos(na) * s.speed; s.vy = Math.sin(na) * s.speed;
      }
    }
    return true;
  }
  function shellTouch(sim, s, t) {
    if (s.ill) { s.alive = false; sim.events.push({ type: 'e2pop', x: s.x, y: s.y }); return true; }
    if (s.boom) { boom(sim, s); return true; }
    return false;
  }
  function shellEnd(sim, s) { if (s.boom) boom(sim, s); }
  // returns true when the collision is fully handled here; false leaves the default (both destroyed)
  function clash(sim, a, b) {
    if (a.ill || b.ill) return true;
    const ev = (s) => { s.alive = false; sim.events.push({ type: 'shellDie', x: s.x, y: s.y }); };
    if (a.team !== b.team && !!a.hard !== !!b.hard) { ev(a.hard ? b : a); return true; }
    if (a.bullet || b.bullet) {
      if (a.echo || b.echo) return false;
      if (a.bullet && b.bullet) return true;
      ev(a.bullet ? a : b); return true;
    }
    if (a.kind === 'rocket' || b.kind === 'rocket') {
      sim.events.push({ type: 'cancel', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      for (const s of [a, b]) { if (s.kind === 'rocket') boom(sim, s); else s.alive = false; }
      return true;
    }
    return false;
  }

  // ---------- Mirage clones ----------
  function spawnClones(sim, t, n) {
    const p = AI().target(sim, t), base = Math.atan2(p.y - t.y, p.x - t.x) + Math.PI / 2;
    sim.clones || (sim.clones = []);
    for (let i = 0; i < n; i++) {
      const a = base + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0), off = 30 + (i >> 1) * 8;
      const c = {
        id: sim.nextId++, type: t.type, def: t.def, team: 'e', owner: t.id, clone: true, level: t.level, x: t.x + Math.cos(a) * off, y: t.y + Math.sin(a) * off, r: t.r,
        vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, hull: t.hull, turret: t.turret, cool: 20 + ((sim.rng() * 60) | 0), hp: 1, alive: true, z: 0, grace: t.grace, recoil: 0, iframes: 0, mineCool: 0, tread: 0, ai: {}
      };
      S().resolveWalls(sim, c);
      sim.clones.push(c); t.cl.push(c);
    }
    sim.events.push({ type: 'e2split', id: t.id, x: t.x, y: t.y });
  }
  function killClone(sim, c, quiet) {
    if (!c.alive) return;
    c.alive = false;
    const r = sim.clones.indexOf(c);
    if (r >= 0) sim.clones.splice(r, 1);
    const real = sim.tanks.find((q) => q.id === c.owner);
    if (real && real.cl) real.cl = real.cl.filter((q) => q !== c);
    sim.events.push({ type: 'e2cloneDie', id: c.id, x: c.x, y: c.y, hull: c.hull, quiet: !!quiet });
  }
  function blastClones(sim, x, y, radius) {
    for (const c of sim.clones.slice()) if (Math.hypot(c.x - x, c.y - y) < radius + c.r * 0.3) killClone(sim, c);
  }
  function shellClone(sim, s) {
    if (s.team !== 'p' || s.ill) return false;
    for (const c of sim.clones) {
      if (!c.alive || Math.hypot(s.x - c.x, s.y - c.y) >= c.r + (s.rad || 3)) continue;
      sim.events.push({ type: 'shellHit', x: s.x, y: s.y });
      killClone(sim, c); s.alive = false;
      return true;
    }
    return false;
  }
  function cloneFire(sim, c) {
    const d = c.def;
    if (S().liveShells(sim, c) + 1 > d.maxShells) return;
    c.cool = d.cooldown; c.recoil = 1;
    const a = c.turret + (d.aimErr ? (sim.rng() * 2 - 1) * d.aimErr : 0), reach = c.r + 8;
    let x = c.x + Math.cos(a) * reach, y = c.y + Math.sin(a) * reach;
    if (S().solidPx(sim, x, y)) { x = c.x; y = c.y; }
    S().spawnShell(sim, { x, y, ang: a, speed: d.shellSpeed, ric: d.ric, owner: c.id, team: 'e', kind: d.fireKind, x2: { ill: true, hard: c.level > 1 } });
    sim.events.push({ type: 'fire', id: c.id, team: 'e', kind: d.fireKind, x, y, ang: a });
  }
  function stepClone(sim, c) {
    const fk = sim.foldK || 1;
    if (fk < 1 && !sim.foldTick) { if (c.cmd) S().drive(sim, c, c.cmd.mx, c.cmd.my, (c.cmd.speed || 1) * fk); return; }
    S().x.tickTimers(c);
    const cmd = AI().think(sim, c);
    c.cmd = cmd;
    c.turret = S().turnToward(c.turret, cmd.aim, c.def.turn);
    S().drive(sim, c, cmd.mx, cmd.my, fk < 1 ? (cmd.speed || 1) * fk : cmd.speed);
    if (c.grace > 0) return;
    if (cmd.fire && c.cool <= 0) cloneFire(sim, c);
  }
  function separateClones(sim, real) {
    const group = [real].concat(real.cl);
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      const a = group[i], b = group[j];
      let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
      const min = a.r + b.r;
      if (d >= min) continue;
      if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
      const o = (min - d) / 2;
      if (a !== real) { a.x -= (dx / d) * o; a.y -= (dy / d) * o; S().resolveWalls(sim, a); }
      if (b !== real) { b.x += (dx / d) * o; b.y += (dy / d) * o; S().resolveWalls(sim, b); }
    }
  }

  function onDeath(sim, t) {
    if (t.type !== 'mirage' || !t.cl) return;
    const ids = new Set(t.cl.map((c) => c.id));
    for (const c of t.cl.slice()) killClone(sim, c);
    for (const s of sim.shells) if (s.alive && s.ill && ids.has(s.owner)) s.alive = false;
  }

  // ---------- per-tick upkeep ----------
  function tick(sim) {
    const K = E.PHANTOM;
    for (const t of sim.tanks) {
      if (!t.alive || !t.e2) continue;
      if (t.type === 'phantom') {
        const p = AI().target(sim, t);
        if (--t.nextReveal <= 0) { t.reveal = Math.max(t.reveal, K.revealFor); t.nextReveal = K.revealEvery; }
        if (t.reveal > 0) t.reveal--;
        const near = p.alive && Math.hypot(p.x - t.x, p.y - t.y) < K.near;
        t.vis += ((t.reveal > 0 ? 1 : near ? K.nearVis : 0) - t.vis) * K.fade;
      } else if (t.type === 'skater') {
        if (t.charges < t.maxCharges && --t.chargeT <= 0) { t.charges++; t.chargeT = t.charges < t.maxCharges ? E.SKATER.recharge : 0; sim.events.push({ type: 'e2charge', id: t.id, x: t.x, y: t.y }); }
      } else if (t.type === 'mirage') {
        if (t.frozen) continue;
        if (!t.cloned) { t.cloned = true; spawnClones(sim, t, t.def.clones || E.MIRAGE.clones[0]); }
        else if (t.cl.length === 0 && !t.resplit) { if (++t.splitT >= E.MIRAGE.resplit) { t.resplit = true; spawnClones(sim, t, t.def.clones || E.MIRAGE.clones[0]); } }
        else t.splitT = 0;
      }
    }
    if (sim.clones && sim.clones.length) {
      for (const c of sim.clones.slice()) stepClone(sim, c);
      for (const t of sim.tanks) if (t.alive && t.type === 'mirage' && t.cl && t.cl.length) separateClones(sim, t);
    }
    if (sim.lobs && sim.lobs.length) {
      const fk = sim.foldK || 1;
      for (const l of sim.lobs) {
        if ((l.t += fk) < l.dur) continue;
        if (l.bx != null) {
          sim.events.push({ type: 'e2lobHop', x: l.tx, y: l.ty, tx: l.bx, ty: l.by });
          Object.assign(l, { x: l.tx, y: l.ty, tx: l.bx, ty: l.by, bx: null, by: null, t: 0, dur: E.TOSSER.hop, hop: 1 });
          continue;
        }
        l.alive = false;
        sim.mines.push({ id: sim.nextId++, x: l.tx, y: l.ty, owner: l.owner, team: l.team, age: 0, alive: true, nextBeep: C.MINE.arm, lobbed: true });
        sim.events.push({ type: 'e2lobLand', x: l.tx, y: l.ty });
      }
      sim.lobs = sim.lobs.filter((l) => l.alive);
    }
    if (sim.status === 'won' && !sim.e2won) {
      sim.e2won = true;
      for (const s of sim.shells) if (s.team === 'e') s.alive = false;
      sim.lobs = [];
      if (sim.clones) sim.clones.length = 0;
    }
  }

  // ---------- co-op snapshot helpers ----------
  const SK = ['echo', 'rocket', 'bullet', 'missile', 'needle'];
  function shellOut(s) { return [SK.indexOf(s.kind) + 1, (s.hard ? 1 : 0) | (s.ill ? 2 : 0), s.bounces || 0]; }
  function shellIn(a) {
    const o = { kind: a[0] ? SK[a[0] - 1] : 'basic', bounces: a[2], hard: !!(a[1] & 1), ill: !!(a[1] & 2) };
    if (a[0] || o.hard || o.ill) o.k2 = true;
    o.echo = o.kind === 'echo'; o.rad = o.kind === 'rocket' ? E.ROCKET.rad : o.kind === 'bullet' ? E.RATTLER.rad : o.kind === 'missile' ? E.HOUND.rad : 0;
    return o;
  }
  function auxOut(t) {
    if (t.type === 'rattler') return Math.round((t.spin || 0) * 100);
    if (t.type === 'skater') return (t.dashT > 0 ? 1 : 0) + (t.charges || 0) * 2;
    return 0;
  }
  function auxIn(t, v) {
    if (t.type === 'rattler') t.spin = v / 100;
    else if (t.type === 'skater') { t.dashT = v & 1 ? 1 : 0; t.charges = v >> 1; }
  }
  const visible = (t) => (t.vis == null ? 1 : t.vis);

  RY.Enemies2 = {
    defFor, init, think, act, tick, fire, preShell, shellTouch, shellEnd, shellClone, clash, blastClones, onDeath, eta, janusVolley, janusDecide,
    shellOut, shellIn, auxOut, auxIn, visible, killClone, spawnClones, lobMine, landing, boom, ADJ
  };
})();
