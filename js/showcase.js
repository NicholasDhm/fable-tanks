(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, TAU = Math.PI * 2;
  const S = () => RY.Sim, AI = () => RY.AI, E2 = () => RY.Enemies2;

  // Tank Showcase, logic side: the unit list, the stats read from config, and the demo runtime.
  // A demo is a short scripted scenario on the real sim: `act(c)` returns the helper tank's input each tick,
  // everything else (the subject's behaviour) is the real AI. Pure logic, no drawing: showcase_ui.js draws it.

  const SCEN = {};
  const scenario = (id, def) => { SCEN[id] = def; };
  const SKIP = new Set(['player', 'player2', 'mite']);
  const FADE = 22;

  // ---------- texts ----------
  const TEXT = {
    you: ['Five shells at once; ricochets and mines.', ['Drive with WASD, aim with the mouse, click to fire.', 'A shell bounces once off a wall: bank shots around cover.', 'Space or right click lays a mine; it arms after a second and hurts you too.', 'A shell of yours cancels any shell it meets.']],
    sentry: ['Stationary turret with slow shells.', ['It never moves; the turret turns slowly to follow you.', 'Its shells are slow: sidestep them, then shoot back.']],
    drifter: ['Patrols the yard and fires on sight.', ['It wanders between random spots and shoots when it sees you.', 'Stay behind walls, then lean out and shoot first.']],
    twin: ['Chases you; two shells side by side.', ['Its shells do not ricochet but come in a pair.', 'Break line of sight, or dodge well clear of both.']],
    sapper: ['Fast tank that lays mines on its routes.', ['Mines arm after one second and blow up anything near them.', 'Shoot a mine from a distance to set it off.']],
    lobber: ['Lobs mortar shells over walls.', ['Walls do not stop a mortar; a ring shows where it lands.', 'Step off the ring, then close in.']],
    mirror: ['Banks shots round corners.', ['Three ricochets and a very steady aim.', 'Cover is not safe from a banked shot: keep moving.']],
    bulwark: ['A frontal shield deflects direct shells.', ['Shells from the front bounce off.', 'Hit it from the side or rear, with a ricochet, or with a mine.']],
    charger: ['Very fast; 3-shell fan up close.', ['It rushes straight at you.', 'Keep away, or sidestep the fan and shoot while it reloads.']],
    splitter: ['Splits into two Mites when destroyed.', ['Each Mite is small, quick and has its own shell.', 'Shoot the Splitter from range so the Mites start far away.']],
    warden: ['Boss: three hits, mines, fast shells.', ['Its shells are fast and bank off walls; it lays mines.', 'Its hit points show as pips above it. Keep moving and land three hits.']],
    echo: ['Its halo shell ricochets for ever.', ['Only a tank or another shell stops it, and it can return for its owner.', 'Shoot the shell down before it comes round again.']],
    phantom: ['Invisible apart from its tread marks.', ['It shows itself for a moment every few seconds, and whenever it fires.', 'Follow the marks and shoot where it is going. It can be hit while hidden.']],
    rocketeer: ['Fast rocket that bursts where it hits.', ['The rocket does not ricochet; on any impact it bursts about one cell around, walls unharmed.', 'Do not wait against a wall in its line: step well clear, then shoot while it reloads.']],
    rattler: ['Spins up, then sprays bullets.', ['The spin-up gives you about half a second of warning.', 'Any shell of yours cancels a bullet. Stay behind cover during the burst.']],
    janus: ['Fires front and back at once.', ['It holds fire when the rear shot would come back at it.', 'Stand where only one barrel can reach you.']],
    hound: ['Homing missile with a limited turn.', ['The missile curves after you but cannot turn sharply.', 'Shoot it down, put a wall between you, or out-turn it.']],
    skater: ['Dashes out of the way of a shell.', ['It has a limited number of dashes; one returns every 4 seconds.', 'Fire repeatedly until the dashes run out.']],
    mirage: ['Splits into harmless decoys.', ['A hit on a clone removes only that clone.', 'A hit on the real one removes them all.']],
    tosser: ['Lobs mines that land near your path.', ['A marker shows where the mine will land; it arms after a second.', 'Level 2 mines bounce once to a second marked spot; level 3 throws three at once.', 'Stay clear of every mark while the mines are in the air.']],
    quartermaster: ['Shoots and lays mines at chokepoints.', ['It keeps clear of its own mines.', 'Do not squeeze through gaps it has just passed.']],
    fable: ['Reads every shell and slips between them.', ['It traces each shell along its ricochets and drives where none will reach it.', 'Its own gun is an ordinary one-ricochet shell.', 'Pin it in a corner and fire a quick volley: with nowhere left to go, it falls.']],
    colossus: ['Armoured giant: missile, jump, grapple.', ['Three armour pips regrow over time.', 'Its missile and shockwave never hurt you.']],
    lumen: ['A bird of light: lance, dash, starfall.', ['Energy powers every ability and empties quickly.', 'Its aura deflects shells while the energy lasts.']],
    wyrm: ['Paper serpent: whip, burrow, sinkhole.', ['Eight body segments are its health.', 'Burrowed, it passes under walls and cannot be hit.']],
    behemoth: ['Deep-sea beast: beam, dive and bellow.', ['Five coral trees on its back are its health.', 'Under water it is quick and cannot be hit.']],
    dragon: ['Fireball, breath, flight and wing guard.', ['Four embers are its health.', 'Fire burns for three seconds and never breaks walls.']],
    mimic: ['Turns into any hostile with an ability.', ['Hold Tab for the wheel; time crawls while it is open.', 'Three pips are its health, shared by every shape.']]
  };

  const isForm = (e) => e.kind === 'form';
  const hostileTypes = () => {
    const keys = Object.keys(RY.TANKS).filter((k) => !SKIP.has(k) && !RY.TANKS[k].expBoss), lg = Object.values(C.LEGEND);
    const first = lg.filter((k) => keys.includes(k)), rest = keys.filter((k) => !first.includes(k)).sort((a, b) => (RY.TANKS[a].tier || 0) - (RY.TANKS[b].tier || 0));
    return first.concat(rest);
  };

  const GROUPS = [
    { id: 'you', title: 'YOUR TANK' },
    { id: 'form', title: "DIRECTOR'S CUT FORMS" },
    { id: 'hostile', title: 'HOSTILES' },
    { id: 'sticker', title: 'STICKERS' }
  ];

  function formEntry(f) {
    const tx = TEXT[f.id], lines = f.howto && f.howto.lines ? f.howto.lines : [];
    const keyed = lines.filter((l) => l[0]), notes = lines.filter((l) => !l[0]).map((l) => l[1]);
    return {
      id: 'f:' + f.id, kind: 'form', group: 'form', form: f.id, name: f.name, key: f.keyLabel, color: f.color,
      line: tx ? tx[0] : keyed.length ? keyed[0][1] : f.name + ' form.', how: tx ? tx[1] : notes.slice(0, 3)
    };
  }
  function hostileEntry(type) {
    const d = RY.TANKS[type], tx = TEXT[type];
    const tr = d.move === 'static' ? 'stationary' : d.move === 'patrol' ? 'patrols' : d.move === 'kite' ? 'keeps its distance' : 'chases you';
    return {
      id: 't:' + type, kind: 'hostile', group: 'hostile', type, name: d.name || type, color: d.color,
      line: tx ? tx[0] : `${tr[0].toUpperCase() + tr.slice(1)}; shells at ${(d.shellSpeed * 60 / CELL).toFixed(1)} cells/s.`,
      how: tx ? tx[1] : [`It ${tr} and fires ${d.maxShells > 1 ? 'up to ' + d.maxShells + ' shells' : 'one shell'} at a time.`, 'Test it on the practice range.']
    };
  }
  function entries() {
    const out = [{ id: 'you', kind: 'player', group: 'you', type: 'player', name: 'Your tank', color: RY.TANKS.player.color, line: TEXT.you[0], how: TEXT.you[1] }];
    for (const f of RY.Forms.list()) out.push(formEntry(f));
    for (const t of hostileTypes()) out.push(hostileEntry(t));
    if (RY.Stickers) out.push(...RY.Stickers.showcaseEntries());
    return out;
  }
  const entry = (id) => entries().find((e) => e.id === id) || null;

  // ---------- stats read from config ----------
  const secs = (ticks) => (ticks / 60).toFixed(ticks % 6 === 0 ? 1 : 2).replace(/\.?0+$/, '') + ' s';
  const cps = (v) => (v * 60 / CELL).toFixed(1) + ' cells/s';
  function defAt(type, lvl) { return lvl > 1 ? E2().defFor(type, lvl) : RY.TANKS[type]; }
  function burstText(d) {
    if (Array.isArray(d.burst)) return d.burst[0] + '-' + d.burst[1] + ' bullets';
    return d.burst === 'twin' ? 'two parallel shells' : d.burst === 'fan' ? 'three-shell fan' : 'single shell';
  }
  function stats(e, lvl) {
    if (isForm(e)) {
      const f = RY.Forms.get(e.form), cf = f.config || {}, out = [['Key', f.keyLabel]];
      if (typeof cf.XF_DUR === 'number') out.push(['Transformation', secs(cf.XF_DUR)]);
      if (f.lockMax) out.push(['Lockout when broken', secs(f.lockMax)]);
      const sl = formSlots(f);
      if (sl.length) out.push(['Abilities', String(sl.length)]);
      return out;
    }
    if (e.kind === 'sticker') return RY.Stickers.stats(e.sticker);
    const d = defAt(e.type, lvl || 1), out = [['Health', d.hp > 1 ? d.hp + ' hits' : '1 hit']];
    out.push(['Speed', d.speed ? cps(d.speed) : 'stationary']);
    out.push(['Shell speed', cps(d.shellSpeed)]);
    out.push(['Ricochets', d.fireKind === 'echo' || d.ric === Infinity ? 'endless' : String(d.ric)]);
    out.push(['Reload', secs(d.cooldown)]);
    out.push(['Shells at once', String(d.maxShells)]);
    if (d.maxMines) out.push(['Mines', String(d.maxMines)]);
    if (d.burst && d.burst !== 'single') out.push(['Volley', burstText(d)]);
    if (d.charges) out.push(['Dashes', String(d.charges)]);
    if (d.clones) out.push(['Clones', String(d.clones)]);
    if (d.shield) out.push(['Shield arc', Math.round(d.shield * 2 * 180 / Math.PI) + ' deg']);
    return out;
  }
  const PRETTY = { cooldown: 'Reload', shellSpeed: 'Shell speed', ric: 'Ricochets', aimErr: 'Aim error', dodge: 'Dodging', lead: 'Aim lead', maxShells: 'Shells at once', maxMines: 'Mines', charges: 'Dash charges', clones: 'Clones', burst: 'Burst' };
  const fmtv = (k, v) => (k === 'cooldown' ? secs(v) : k === 'shellSpeed' ? cps(v) : k === 'dodge' || k === 'lead' ? Math.round(v * 100) + '%' : k === 'aimErr' ? v.toFixed(3) : Array.isArray(v) ? v[0] + '-' + v[1] : String(v));
  // what a level adds over the one before it, from the defs themselves
  function levelNotes(e, lvl) {
    if (isForm(e) || e.kind === 'player' || e.kind === 'sticker') return [];
    if (lvl <= 1) return ['Plain hull. The baseline every other level builds on.'];
    const a = defAt(e.type, lvl - 1), b = defAt(e.type, lvl), out = [];
    if (lvl === 2) out.push('Brass trim and one chevron; hardened shells your shells cannot cancel.');
    else out.push('Gold trim and two chevrons.');
    for (const k of Object.keys(PRETTY)) {
      if (JSON.stringify(a[k]) === JSON.stringify(b[k]) || a[k] === undefined && b[k] === undefined) continue;
      out.push(PRETTY[k] + ': ' + fmtv(k, a[k] === undefined ? 0 : a[k]) + ' to ' + fmtv(k, b[k]));
    }
    if (LVX[e.type]) out.push(...LVX[e.type](lvl, a, b));
    return out;
  }
  // what a level changes that is not a plain stat
  const LVX = {
    tosser: (l, a, b) => [b.fan > (a.fan || 1) ? `Throws a fan of ${b.fan} mines across your path, each bouncing once.` : '', b.bounce && !a.bounce ? 'Each mine bounces once: it lands on the first mark, hops along your path and arms on the second. Both marks show while it flies.' : ''].filter(Boolean),
    fable: () => ['Its dodging is already exact prediction, so the level dodging bonus does not apply.']
  };

  // ---------- forms: registered ability slots ----------
  function formSlots(f, sim) {
    if (!f.hud || !f.hud.slots) return [];
    const probe = sim && sim.player ? sim.player : null;
    let p = probe;
    if (!p) { const s = S().create(0, { seed: 1, mode: 'director' }); p = s.player; }
    try { return f.hud.slots(p).map((s) => ({ key: s.key, name: s.name, icon: s.icon })); } catch (err) { return []; }
  }

  // ---------- arenas and helpers ----------
  const pc = (c) => (c + 0.5) * CELL;
  function makeLevel(rows, district) {
    const T = C.TILE, grid = []; let pl = { cx: 1, cy: 1 };
    for (let y = 0; y < C.ROWS; y++) {
      const r = [];
      for (let x = 0; x < C.COLS; x++) {
        const ch = (rows[y] || '')[x];
        if (ch === 'P') pl = { cx: x, cy: y };
        r.push(ch === undefined || ch === '#' ? T.WALL : ch === 'b' ? T.BREAK : ch === 'o' ? T.PIT : T.FLOOR);
      }
      grid.push(r);
    }
    return { grid, player: pl, enemies: [], name: 'showcase', district: district || 0 };
  }
  const BOX = ['################', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '#..............#', '################'];

  const wrap = (a) => S().wrap(a);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const ang = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  // aim point at a moving target, leading by the shell's flight time (k = 0..1 of the full lead)
  function lead(from, tgt, speed, k) {
    const tt = (dist(from, tgt) / speed) * (k == null ? 1 : k);
    return { ax: tgt.x + tgt.vx * tt, ay: tgt.y + tgt.vy * tt };
  }
  const toward = (from, x, y, sp) => { const d = Math.hypot(x - from.x, y - from.y); return d < (sp || 3) ? { mx: 0, my: 0 } : { mx: (x - from.x) / d, my: (y - from.y) / d }; };
  // the helper's evasive move, or null when nothing threatens it
  const dodge = (c) => { const v = AI().dodgeVec(c.sim, c.p); return v ? { mx: v.x, my: v.y } : null; };

  // ---------- gesture scripts (inputs built the way RY.Input.playerInput builds them) ----------
  // step = { at, len, btn: 'click'|'rclick'|'space'|'shift'|'key', form?, aim: [x, y] | fn(c), move: [mx, my] }
  function gesture(steps, c, base) {
    const t = c.t, inp = Object.assign({ mx: 0, my: 0 }, base);
    for (const s of steps) {
      if (t < s.at || t >= s.at + (s.len || 1)) continue;
      const first = t === s.at, aim = typeof s.aim === 'function' ? s.aim(c) : s.aim;
      if (aim) { inp.ax = aim[0]; inp.ay = aim[1]; }
      const mv = typeof s.move === 'function' ? s.move(c) : s.move;
      if (mv) { inp.mx = mv[0]; inp.my = mv[1]; }
      switch (s.btn) {
        case 'click': inp.fire = true; if (first) inp.primary = true; break;
        case 'rclick': inp.secondaryHeld = true; if (first) { inp.secondary = true; inp.mine = true; } break;
        case 'space': inp.spaceHeld = true; if (first) { inp.space = true; inp.mine = true; } break;
        case 'shift': inp.shiftHeld = true; if (first) inp.shift = true; break;
        case 'tab': inp.wheel = true; break;
        case 'key': if (first) inp.formKey = s.form; break;
        default: break;
      }
    }
    return inp;
  }

  // ---------- demo runtime ----------
  function Demo(e, lvl, o) {
    this.entry = e; this.level = lvl || 1; this.opts = o || {};
    const def = SCEN[this.opts.scen || scenId(e)] || SCEN[genericId(e)];
    this.scen = typeof def === 'function' ? def(e, this.level) : def;
    this.loops = 0; this.restarted = false;
    this.start();
  }
  function scenId(e) { return e.kind === 'player' ? 'you' : e.kind === 'form' ? 'f:' + e.form : e.kind === 'sticker' ? 'k:' + e.sticker : 't:' + e.type; }
  function genericId(e) { return e.kind === 'form' ? 'generic:form' : 'generic:hostile'; }

  Demo.prototype.start = function () {
    const sc = this.scen, lv = makeLevel(sc.rows || BOX, sc.district), seed = sc.seed != null ? sc.seed : 7;
    const sim = S().create(0, { level: lv, seed, mode: sc.mode || 'campaign', invulnerable: !!sc.inv });
    sim.tanks.length = 1; sim.shells.length = 0;
    this.sim = sim; this.t = 0; this.log = []; this.series = []; this.tr = new Map(); this.events = sim.events;
    this.c = { sim, p: sim.player, s: null, t: 0, lvl: this.level, entry: this.entry, d: {}, demo: this };
    this.arena = { w: (sc.rows || BOX)[0].length * CELL, h: (sc.rows || BOX).length * CELL };
    sc.setup(this.c);
    this.caption = '';
    this.updateCaption();
  };
  // caption entries: [tick, text | fn(c)] or a bare fn; the latest entry that has text wins
  Demo.prototype.updateCaption = function () {
    let cur = '';
    for (let k of this.scen.caps || []) {
      if (typeof k === 'function') k = [0, k];
      else if (typeof k[0] === 'function') k = [0, k[0]];
      if (this.t < k[0]) continue;
      const v = typeof k[1] === 'function' ? k[1](this.c) : k[1];
      if (v) cur = v;
    }
    this.caption = cur;
  };
  // also dips around each `cuts` tick, where a scenario moves its units for a second beat
  Demo.prototype.fade = function () {
    const L = this.scen.loop, t = this.t;
    let f = t < FADE ? 1 - t / FADE : t > L - FADE ? (t - (L - FADE)) / FADE : 0;
    for (const k of this.scen.cuts || []) f = Math.max(f, 1 - Math.abs(t - k) / (FADE / 2));
    return f;
  };
  Demo.prototype.step = function () {
    const sc = this.scen, c = this.c, sim = this.sim;
    this.restarted = false;
    c.t = this.t;
    const inp = sc.act(c) || {};
    S().step(sim, inp);
    this.record();
    if (sc.sample && this.opts.record) { const v = sc.sample(c); if (v) { v.t = this.t; this.series.push(v); } }
    this.t++;
    if (this.t >= sc.loop) { this.loops++; this.finished = { log: this.log, series: this.series, c }; this.start(); this.restarted = true; return; }
    this.updateCaption();
  };
  const scalar = (v) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
  Demo.prototype.record = function () {
    const sim = this.sim, log = this.log, t = this.t, tr = this.tr;
    for (const e of sim.events) {
      const o = {};
      for (const k in e) if (scalar(e[k])) o[k] = e[k];
      o.t = t;
      if (e.type === 'tankDestroyed' || e.type === 'shellHit') { o.via = sim.via ? sim.via.k : null; o.b = sim.via && sim.via.b != null ? sim.via.b : null; o.cause = sim.cause || 0; }
      log.push(o);
    }
    const seen = new Set();
    for (const s of sim.shells) {
      seen.add(s.id);
      let r = tr.get(s.id);
      const a = Math.atan2(s.vy, s.vx);
      if (!r) {
        r = { id: s.id, owner: s.owner, kind: s.kind, born: t, a, turn: 0, bounces: 0, x: s.x, y: s.y };
        tr.set(s.id, r);
        log.push({ t, type: 'spawn', id: s.id, owner: s.owner, kind: s.kind, x: s.x, y: s.y, ang: a, hard: !!s.hard, echo: !!s.echo, ill: !!s.ill });
      } else if (s.bounces === r.bounces) r.turn += Math.abs(wrap(a - r.a));
      r.a = a; r.bounces = s.bounces; r.x = s.x; r.y = s.y; r.vx = s.vx; r.vy = s.vy;
    }
    for (const [id, r] of tr) {
      if (seen.has(id)) continue;
      tr.delete(id);
      const near = (type) => sim.events.some((e) => e.type === type && Math.hypot(e.x - r.x, e.y - r.y) < 18);
      log.push({ t, type: 'gone', id, owner: r.owner, kind: r.kind, born: r.born, bounces: r.bounces, turn: r.turn, x: r.x, y: r.y, cancel: near('cancel'), hit: near('shellHit'), wall: !near('cancel') && !near('shellHit') && !near('explosion') });
    }
  };

  function demo(e, lvl, o) { return new Demo(e, lvl, o); }

  // run a demo headless for n loops, returning each loop's { log, series, c }
  function runLoops(e, lvl, n, o) {
    const d = new Demo(e, lvl, Object.assign({ record: true }, o)), out = [];
    while (out.length < n) { d.step(); if (d.restarted) out.push(d.finished); }
    return out;
  }

  RY.Showcase = {
    GROUPS, FADE, entries, entry, stats, levelNotes, formSlots, defAt, demo, runLoops, scenario, scenarios: SCEN,
    util: { pc, makeLevel, BOX, dist, ang, lead, toward, dodge, gesture, wrap, TEXT, secs }
  };
})();
