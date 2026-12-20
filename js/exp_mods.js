(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TT = C.TILE;

  // Expedition mods: a signature mechanic (and optionally a boss) registered from its own file. See README, "Adding an expedition".
  const BUILTIN_CHARS = '.#=boi><v^x1234Ps ';
  const BUILTIN_EVENTS = ['expBarrel', 'expBarrelDrop', 'expBarrelLand', 'expBeamHit', 'expBossCharge', 'expBossHit', 'expBossBreak', 'expBossDying', 'expBossFire', 'expBossPhase', 'expBossWake', 'expClang', 'expCollapse',
    'expComplete', 'expDrum', 'expExpire', 'expFailed', 'expGateCharge', 'expGateFire', 'expGateTick', 'expGlint', 'expGrind', 'expPhase', 'expPickup', 'expRetry', 'expRing',
    'expRingHit', 'expRoom', 'expShield', 'expShutter', 'expSlide', 'expSpit', 'expTear', 'expVentBlow', 'expVentClose', 'expVentDeflect', 'expVentHit', 'expVentOpen'];
  const TILES = { floor: TT.FLOOR, wall: TT.WALL, break: TT.BREAK, pit: TT.PIT };
  const HOOKS = ['pre', 'post', 'onShell', 'onTank', 'shellStep', 'solid', 'collide', 'block', 'overlap', 'eject', 'speed', 'traction', 'blast', 'killed',
    'penalty', 'danger', 'aiAdjust', 'beamStop', 'under', 'reach'];

  const list = [], byId = new Map(), views = new Map(), sounds = new Map(), compiled = new Map();
  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  function taken(ch) { return BUILTIN_CHARS.includes(ch) || !!C.LEGEND[ch]; }

  function register(def) {
    if (!def || !/^[a-z][a-z0-9]*$/.test(def.id || '')) throw new Error(`expedition mod id "${def && def.id}" must be lowercase letters and digits`);
    if (byId.has(def.id)) throw new Error(`expedition mod "${def.id}" is already registered`);
    const prefix = 'exp' + cap(def.id);
    const clash = BUILTIN_EVENTS.find((n) => n.startsWith(prefix)) || list.find((m) => m.prefix.startsWith(prefix) || prefix.startsWith(m.prefix));
    if (clash) throw new Error(`expedition mod "${def.id}": event prefix ${prefix} collides with ${clash.prefix || clash}`);
    const symbols = {};
    for (const ch of Object.keys(def.symbols || {})) {
      if (ch.length !== 1 || taken(ch)) throw new Error(`expedition mod "${def.id}": row symbol "${ch}" is taken by the built-in parser`);
      const tile = TILES[def.symbols[ch]];
      if (tile == null) throw new Error(`expedition mod "${def.id}": symbol "${ch}" maps to unknown tile "${def.symbols[ch]}" (floor, wall, break or pit)`);
      symbols[ch] = tile;
    }
    const m = Object.assign({}, def, { prefix, key: def.key || def.id, field: def.field || def.id, symbolTiles: symbols });
    list.push(m); byId.set(m.id, m); compiled.clear();
    return m;
  }

  // the mods an expedition runs: every `always` mod, then the ones it lists, in that order
  function of(def) {
    const hit = compiled.get(def);
    if (hit) return hit.mods;
    const mods = list.filter((m) => m.always && !m.boss);
    for (const id of def.mods || []) {
      const m = byId.get(id);
      if (!m) throw new Error(`expedition "${def.id}" lists unknown mod "${id}"`);
      if (!mods.includes(m)) mods.push(m);
    }
    const hooks = {};
    for (const h of HOOKS) hooks[h] = mods.filter((m) => typeof m[h] === 'function');
    const syms = {};
    for (const m of mods) for (const ch of Object.keys(m.symbolTiles)) {
      if (syms[ch]) throw new Error(`expedition "${def.id}": mods "${syms[ch].id}" and "${m.id}" both claim row symbol "${ch}"`);
      syms[ch] = m;
    }
    compiled.set(def, { mods, hooks, syms });
    return mods;
  }
  const hooksOf = (def) => { of(def); return compiled.get(def).hooks; };
  const symbolsOf = (def) => { of(def); return compiled.get(def).syms; };

  // a boss room's boss: `boss: true` is the Pulper in the expedition's variant, `boss: { mod, ... }` a mod's boss
  function bossCfg(def, room) {
    if (!room.boss) return null;
    return room.boss === true ? { mod: 'pulper', variant: def.variant || 0 } : Object.assign({ mod: 'pulper', variant: def.variant || 0 }, room.boss);
  }
  const bossOf = (b) => { const m = byId.get((b && b.mod) || 'pulper'); return m && m.boss; };
  const bossDef = (id) => { const m = byId.get(id || 'pulper'); return m && m.boss; };

  // ---------- render and audio halves, registered from their own files ----------
  function render(id, r) { views.set(id, r); }
  function audio(id, a) { sounds.set(id, a); }
  const view = (id) => views.get(id);
  const sound = (id) => sounds.get(id);
  function routed(map, name) {
    for (const m of list) if (name.startsWith(m.prefix)) return map.get(m.id) || null;
    return null;
  }
  // events and sound names that start with a mod's prefix (`exp` + Id) go to that mod's render / audio half
  function consume(e, sim) { const r = routed(views, e.type); if (r && r.consume) r.consume(e, sim); return !!r; }
  function sfx(name, o) { const a = routed(sounds, name); if (a && a.sfx) a.sfx(name, o || {}); return !!a; }

  // ---------- helpers for mod code ----------
  // a tank standing on the floor: not hovering, flying, burrowed, submerged or mid-jump
  const grounded = (t) => t.alive && !t.hover && !RY.Sim.untouchable(t);
  // shove a tank, then let walls push back
  function push(sim, t, dx, dy) { t.x += dx; t.y += dy; RY.Sim.resolveWalls(sim, t); }
  // a hazard hits a tank: enemies are destroyed (or lose o.dmg), players lose one hit (forms pay their own cost) at most once per o.shot
  function hurt(sim, t, o) {
    o = o || {};
    if (!t.alive) return false;
    sim.cause = o.cause != null ? o.cause : -10;
    if (t.team === 'p') {
      if (t.iframes > 0 || RY.Sim.untouchable(t) || (o.shot != null && t.exShot === o.shot)) return false;
      if (o.shot != null) t.exShot = o.shot;
      RY.Sim.damageTank(sim, t, 1, 'blast');
      return true;
    }
    t.iframes = 0;
    RY.Sim.damageTank(sim, t, o.dmg || 99);
    return true;
  }
  // a boss body on the sim's tank entity (see Expedition tankLink): shells, mines, beams and forms hit it as they hit any hostile tank
  function bossTank(sim, b, type, x, y) {
    const t = RY.Sim.addTank(sim, type, x, y, 'e');
    t.hp = RY.EX.BOSS_TANK_HP; t.grace = 0; t.bossBody = true; b.tank = t;
    return t;
  }
  const segDist = (px, py, x0, y0, x1, y1) => {
    const dx = x1 - x0, dy = y1 - y0, l = dx * dx + dy * dy, k = l ? Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / l)) : 0;
    return Math.hypot(px - x0 - dx * k, py - y0 - dy * k);
  };
  // distance from a point to the surface of a boss weak point (0 or less inside)
  function ptDist(pt, x, y) {
    if (pt.rect) { const r = pt.rect; return Math.hypot(x - Math.max(r.x0, Math.min(x, r.x1)), y - Math.max(r.y0, Math.min(y, r.y1))); }
    const x0 = pt.x0 != null ? pt.x0 : pt.x, y0 = pt.y0 != null ? pt.y0 : pt.y, x1 = pt.x1 != null ? pt.x1 : pt.x, y1 = pt.y1 != null ? pt.y1 : pt.y;
    return segDist(x, y, x0, y0, x1, y1) - (pt.r || 0);
  }

  RY.ExpMods = {
    register, get: (id) => byId.get(id), list: () => list.slice(), of, hooksOf, symbolsOf, taken, HOOKS, BUILTIN_CHARS,
    bossCfg, bossOf, bossDef, render, audio, view, sound, consume, sfx,
    grounded, push, hurt, bossTank, segDist, ptDist
  };
})();
