// Pop-up Gorge (expedition 'popup'): room parse and routes, the pop-up terrain rules and their telegraphs, state on restart and room
// change, enemy AI around the terrain, the Bookbinder's three barriers, every form against it, a bot clear and a co-op round trip.
// Pure Node: index.html's scripts in a stubbed DOM (test/coop_env.mjs).
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, CN = RY.CoopNet, N = RY.Net, PU = RY.Popup;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, POP = PU.POP, BK = PU.BK;
const EXPS = RY.Rooms.EXPEDITIONS;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const ei = EXPS.findIndex((d) => d.id === 'popup'), DEF = EXPS[ei], BOSS = M.bossDef('popup');
const mk = (o) => E.create(ei, Object.assign({ seed: 7 }, o));
const roomSim = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
const freeze = (sim) => { for (const t of sim.tanks) if (t.team === 'e') { t.frozen = true; t.grace = 1e9; } };
const groupOf = (st, id) => st.g.find((g) => g.id === id);
const shoot = (sim, x, y, ang, o) => S.spawnShell(sim, Object.assign({ x, y, ang, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' }, o));
const evs = (sim, type) => sim.events.filter((e) => e.type === type);

// ---------------------------------------------------------------- 1. registration, rooms and routes
section('1. registration, rooms and routes');
ok(ei >= 0 && DEF.order === 90 && DEF.rooms.length === 5 && DEF.rooms[4].boss, 'popup registered at order 90 with four rooms and a boss');
ok(EXPS.every((d, i) => i === 0 || d.order >= EXPS[i - 1].order), 'expeditions sorted by order');
ok(M.of(DEF).some((m) => m.id === 'popup'), 'the popup mod is attached');
ok(BOSS && E.bossTitle(DEF).name === 'The Bookbinder', 'boss title');
for (let r = 0; r < 5; r++) {
  const pr = E.parseRoom(DEF, r);
  ok(pr.errors.length === 0, `room ${r + 1} parses clean: ${pr.errors}`);
}
// a walkable route from the entrance to the exit, with every bridge unfolded and every panel flat
for (let r = 0; r < 4; r++) {
  const sim = roomSim(r), st = sim.exp.popup, room = sim.exp.room;
  const pass = (cx, cy) => { const v = sim.grid[cy][cx]; return v !== TT.WALL && v !== TT.BREAK && (v !== TT.PIT || !!PU.bridgeAt(st, cx, cy)); };
  const from = [Math.floor(sim.player.x / CELL), Math.floor(sim.player.y / CELL)];
  const seen = new Set([from[1] * COLS + from[0]]), q = [from];
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (nx < 1 || ny < 1 || nx > COLS - 2 || ny > ROWS - 2 || seen.has(k) || !pass(nx, ny)) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  const out = E.openingCells(room.exit.side, room.exit.at, room.exit.n).map(([x, y]) => [Math.min(COLS - 2, Math.max(1, x)), Math.min(ROWS - 2, Math.max(1, y))]);
  ok(out.some(([x, y]) => seen.has(y * COLS + x)), `room ${r + 1}: walkable route from the entrance to the exit`);
  const enemies = sim.tanks.filter((t) => t.team === 'e').length;
  ok(enemies >= 2 && st.g.some((g) => g.kind === 'b'), `room ${r + 1}: ${enemies} enemies and fold-out bridges`);
}
{
  const kinds = new Set();
  for (let r = 0; r < 4; r++) for (const t of roomSim(r).tanks) if (t.team === 'e') kinds.add(t.type);
  ok(['rocketeer', 'hound', 'skater', 'mirage', 'quartermaster', 'fable'].every((k) => kinds.has(k)), `top-tier roster: ${[...kinds]}`);
  ok(roomSim(3).tanks.some((t) => t.type === 'fable'), 'a Fable Tank in room 4');
}
// parse errors
{
  const strip = (rm) => rm.rows.slice(1, -1).map((r) => r.slice(1, -1));
  const base = DEF.rooms[0], bossRm = Object.assign({}, DEF.rooms[4], { rows: strip(DEF.rooms[4]) });
  let n = 0;
  const tryRoom = (patch) => {
    const id = 'pptmp' + ++n;
    const d = { id, name: 'Tmp', blurb: '', order: 99, mods: ['popup'], palette: DEF.palette, rooms: [Object.assign({}, base, { rows: strip(base) }, patch), bossRm] };
    RY.Rooms.add(d);
    const errs = E.parseRoom(EXPS[EXPS.findIndex((q) => q.id === id)], 0).errors;
    RY.Rooms.remove(id);
    return errs.join(' | ');
  };
  const P0 = base.popup;
  ok(/period/.test(tryRoom({ popup: Object.assign({}, P0, { walls: { 5: { per: 20 } } }) })), 'a period under 60 ticks');
  ok(/not a plain wall/.test(tryRoom({ popup: Object.assign({}, P0, { tabs: [{ at: [5, 5], f: 'B', link: 'r' }] }) })), 'a tab off a wall');
  ok(/against a wall/.test(tryRoom({ popup: Object.assign({}, P0, { tabs: [{ at: [7, 1], f: 'R', link: 'r' }] }) })), 'a tab facing a wall');
  ok(/not a switch group/.test(tryRoom({ popup: Object.assign({}, P0, { tabs: [{ at: [8, 1], f: 'B', link: 'q' }] }) })), 'a tab linked to a timed group');
  ok(/not a bridge symbol/.test(tryRoom({ popup: Object.assign({}, P0, { bridges: Object.assign({}, P0.bridges, { 5: { per: 300 } }) }) })), 'a wall symbol configured as a bridge');
  ok(/configured but not in the rows/.test(tryRoom({ popup: Object.assign({}, P0, { walls: Object.assign({}, P0.walls, { 9: { per: 300 } }) }) })), 'a configured group missing from the rows');
}
say('registered; five rooms parse clean, routes exist, roster is top tier; parse errors reported');

// ---------------------------------------------------------------- 2. pop-up walls
section('2. pop-up walls');
{
  // room 1: panel group 5 on a timer (per 300, up 150, ph 60); the tab indicator fills during the last POP.warn ticks
  const sim = roomSim(0), st = sim.exp.popup; freeze(sim);
  sim.invulnerable = true; sim.player.x = px(2); sim.player.y = px(12);
  const g = groupOf(st, '5');
  let rose = -1, warnAt = -1;
  for (let i = 0; i < 400 && rose < 0; i++) {
    step(sim, 1);
    if (!g.on && g.sn === POP.warn && warnAt < 0) warnAt = i;
    if (evs(sim, 'expPopupWall').some((e) => e.on)) rose = i;
  }
  ok(rose > 0 && warnAt >= 0 && rose - warnAt === POP.warn, `timer wall: telegraph ${POP.warn} ticks before it rises (warn at ${warnAt}, rose ${rose})`);
  const c0 = g.cells[0], cx = c0 % COLS, cy = (c0 / COLS) | 0;
  ok(S.blockCell(sim, cx, cy) && E.solidAt(sim, px(cx), px(cy)), 'a raised panel blocks tanks (blockCell, solid)');
  // shells: one fired at the raised panel dies on it
  const sh = shoot(sim, px(cx) - 70, px(cy), 0);
  step(sim, 25);
  ok(!sh.alive && sim.shells.filter((s) => s.alive).every((s) => s.x < px(cx)), 'a raised panel stops a shell');
  // beams stop at it
  const bm = E.clipBeam(sim, { x0: px(cx) - 100, y0: px(cy), x1: px(cx) + 100, y1: px(cy), len: 200 });
  ok(bm.len <= 100 - CELL / 2 + 8, `a beam stops at a raised panel: len ${bm.len}`);
  // flat again later: passable
  for (let i = 0; i < 400 && g.on; i++) step(sim, 1);
  ok(!g.on && !S.blockCell(sim, cx, cy), 'a flat panel is floor');
  // never rises under a tank: park the player on it until it should rise
  sim.player.x = px(cx); sim.player.y = px(cy);
  for (let i = 0; i < 400 && !g.jam; i++) step(sim, 1);
  ok(g.jam && !g.on && E.solidAt(sim, sim.player.x, sim.player.y) === false, 'a panel waits while a tank stands on it');
  sim.player.x = px(cx - 2);
  step(sim, 2);
  ok(g.on, 'and rises as soon as the tank has left');
  // a half-covered tank is pushed out as it rises
  for (let i = 0; i < 600 && g.on; i++) step(sim, 1);
  sim.player.x = cx * CELL - 6; sim.player.y = px(cy);
  for (let i = 0; i < 400 && !g.on; i++) step(sim, 1);
  ok(g.on && sim.player.x + sim.player.r <= cx * CELL + 0.5, `a half-covered tank is pushed out: x ${sim.player.x.toFixed(1)} r ${sim.player.r}`);
}
{
  // room 2: switch panel 6 (flat by default, up for its hold after its tab is shot, then down after a POP.warn countdown)
  const sim = roomSim(1), st = sim.exp.popup; freeze(sim);
  sim.invulnerable = true;
  const g = groupOf(st, '6'), tab = st.tabs.find((t) => st.g[t.link] === g);
  ok(g.mode === 'tab' && !g.on && PU.tabLive(sim, st, tab), 'switch panel: flat, its tab live');
  sim.player.x = tab.x + 80; sim.player.y = tab.y - 60;
  shoot(sim, tab.x, tab.y - 40, Math.PI / 2);
  let hitAt = -1, upAt = -1;
  for (let i = 0; i < 200 && upAt < 0; i++) { step(sim, 1); if (evs(sim, 'expPopupTab').length) hitAt = i; if (evs(sim, 'expPopupWall').some((e) => e.on)) upAt = i; }
  ok(hitAt >= 0 && upAt - hitAt === POP.tabDelay, `the tab moves its panel ${POP.tabDelay} ticks after the hit (${hitAt} -> ${upAt})`);
  ok(tab.cool > 0, 'the tab cools down');
  let downAt = -1;
  for (let i = 0; i < 1200 && downAt < 0; i++) { step(sim, 1); if (evs(sim, 'expPopupWall').some((e) => !e.on)) downAt = i; }
  ok(downAt > 0 && Math.abs(downAt - (g.hold + POP.warn)) <= 2, `held up ${g.hold} ticks, then a ${POP.warn}-tick countdown: ${downAt}`);
}
say('timer panels telegraph, block tanks/shells/beams, wait for a tank, push out half-covered tanks; switch panels follow their tab');

// ---------------------------------------------------------------- 3. bridges and tabs
section('3. fold-out bridges and switch tabs');
{
  const sim = roomSim(0), st = sim.exp.popup; freeze(sim);
  sim.invulnerable = true;
  const g = groupOf(st, 'r'), gi = st.g.indexOf(g), tab = st.tabs[0], c0 = g.cells[0], cx = c0 % COLS, cy = (c0 / COLS) | 0;
  const bev = (on) => evs(sim, 'expPopupBridge').some((e) => e.g === gi && e.on === on);
  ok(!g.on && sim.grid[cy][cx] === TT.PIT && S.blockCell(sim, cx, cy), 'a folded bridge is a pit');
  sim.player.x = px(5); sim.player.y = px(4);
  shoot(sim, tab.x - 60, tab.y + 20, Math.atan2(-20, 60));
  let hitAt = -1, openAt = -1;
  for (let i = 0; i < 80 && openAt < 0; i++) { step(sim, 1); if (evs(sim, 'expPopupTab').length) hitAt = i; if (bev(true)) openAt = i; }
  ok(hitAt >= 0 && openAt - hitAt === POP.open, `the tab unfolds its bridge ${POP.open} ticks after the hit`);
  ok(g.on && sim.grid[cy][cx] === TT.FLOOR && !S.blockCell(sim, cx, cy), 'an open bridge is floor');
  // a tank on the bridge when it folds falls; the fold has a visible countdown (sn) first
  const foe = sim.tanks.find((t) => t.team === 'e');
  foe.x = px(cx); foe.y = px(cy); foe.frozen = true;
  let foldAt = -1, cdSeen = 0;
  for (let i = 0; i < 1200 && foldAt < 0; i++) { step(sim, 1); if (g.on && g.sn <= POP.fold && g.sn > 0) cdSeen++; if (bev(false)) foldAt = i; }
  ok(foldAt > 0 && cdSeen >= POP.fold - 1, `a ${POP.fold}-tick countdown before the bridge folds (${cdSeen} ticks seen)`);
  ok(!foe.alive && st.falls.some((f) => f.team === 'e'), 'an enemy on a folding bridge falls');
  // a second shot on an open bridge folds it early (an enemy stranding the player)
  shoot(sim, tab.x - 60, tab.y + 20, Math.atan2(-20, 60));
  for (let i = 0; i < 100 && !g.on; i++) step(sim, 1);
  for (let i = 0; i < POP.tabCool + 2; i++) step(sim, 1);
  shoot(sim, tab.x - 60, tab.y + 20, Math.atan2(-20, 60));
  let folded = -1;
  for (let i = 0; i < 200 && folded < 0; i++) { step(sim, 1); if (!g.on) folded = i; }
  ok(folded > 0 && Math.abs(folded - POP.foldShot) <= 25, `shooting an open bridge's tab folds it after ${POP.foldShot} ticks: ${folded}`);
  // the player falls too: a life
  sim.invulnerable = false;
  for (let i = 0; i < 100 && !g.on; i++) { if (i === 0) shoot(sim, tab.x - 60, tab.y + 20, Math.atan2(-20, 60)); step(sim, 1); }
  sim.player.x = px(cx); sim.player.y = px(cy); sim.player.iframes = 0;
  const hp0 = sim.player.hp;
  PU.flip(sim, st, g, false);
  ok(st.falls.some((f) => f.team === 'p') && (sim.player.hp < hp0 || !sim.player.alive), 'the player on a folding bridge falls and is hurt');
  ok(sim.player.alive ? sim.grid[Math.floor(sim.player.y / CELL)][Math.floor(sim.player.x / CELL)] !== TT.PIT : true, 'a survivor is set down on solid ground');
}
{
  // room 4: a ricochet-only tab (no direct line from any floor cell; a one-bounce shot reaches it)
  const sim = roomSim(3), st = sim.exp.popup; freeze(sim);
  const tab = st.tabs.find((t) => t.ric);
  let direct = 0;
  for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) {
    if (sim.grid[cy][cx] !== TT.FLOOR || PU.wallAt(st, cx, cy)) continue;
    if (S.lineClear(sim, px(cx), px(cy), tab.x, tab.y)) direct++;
  }
  ok(tab && direct === 0, `ricochet-only tab: ${direct} direct lines`);
  let hit = false;
  for (let a = -Math.PI; a < Math.PI && !hit; a += 0.004) {
    const s2 = roomSim(3); freeze(s2); s2.invulnerable = true;
    s2.player.x = 360; s2.player.y = 200;
    shoot(s2, 360, 200, a, { ric: 1 });
    for (let i = 0; i < 200 && !hit; i++) { step(s2, 1); hit = evs(s2, 'expPopupTab').length > 0; }
  }
  ok(hit, 'a one-bounce shot trips the ricochet tab');
}
{
  // blasts and beams trip tabs; a beam stops at a raised panel
  const sim = roomSim(0), st = sim.exp.popup; freeze(sim);
  const tab = st.tabs[0];
  S.x.explode(sim, tab.x, tab.y + 20, 40, { dmg: 1, walls: false });
  ok(groupOf(st, 'r').cd > 0, 'a blast trips a tab');
  const s2 = roomSim(0), st2 = s2.exp.popup, t2 = st2.tabs[0];
  E.clipBeam(s2, { x0: t2.x - 200, y0: t2.y + 2, x1: t2.x + 20, y1: t2.y + 2, len: 220 });
  ok(groupOf(st2, 'r').cd > 0, 'a beam over a tab trips it');
}
say('bridges unfold and fold with countdowns, tanks on them fall; tabs: shells, ricochets, blasts and beams');

// ---------------------------------------------------------------- 4. state on restart and room change
section('4. state on restart and room change');
{
  const sim = roomSim(0), st = sim.exp.popup; freeze(sim);
  sim.invulnerable = true;
  const g = groupOf(st, 'r'), tab = st.tabs[0];
  shoot(sim, tab.x - 60, tab.y + 20, Math.atan2(-20, 60));
  step(sim, 30);
  ok(g.on && tab.cool > 0, 'changed: bridge r open, tab cooling');
  E.loadRoom(sim, 0, 'restart');
  const st2 = sim.exp.popup, g2 = groupOf(st2, 'r'), c0 = g2.cells[0];
  ok(st2 !== st && !g2.on && st2.tabs[0].cool === 0 && st2.aims.length === 0 && st2.falls.length === 0, 'restart rebuilds the room state');
  ok(sim.grid[(c0 / COLS) | 0][c0 % COLS] === TT.PIT, 'restart folds the bridge back in the grid');
  E.loadRoom(sim, 1, 'restart');
  const st3 = sim.exp.popup;
  ok(st3.g.map((q) => q.id).sort().join() === '6,q,r,t,y' && st3.tabs.length === 3, 'room 2 builds its own groups and tabs');
  E.loadRoom(sim, 4, 'restart');
  const st4 = sim.exp.popup;
  ok(st4.box.length === 4 && st4.g.filter((q) => q.kind === 'b').every((q) => q.on), 'boss room: four box sides, every deck and crossing starts unfolded');
  E.loadRoom(sim, 0, 'restart');
  ok(!sim.exp.boss && sim.exp.popup.box.length === 0, 'back to room 1: no boss, no box');
}
say('the room state is rebuilt on every load and restart');

// ---------------------------------------------------------------- 5. enemy AI
section('5. enemy AI around the terrain');
{
  // a wandering, invulnerable player; enemies hunt it across the gorge
  const stats = [];
  for (let r = 0; r < 4; r++) {
    let falls = 0, aims = 0, tabsE = 0, standRise = 0, rises = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const sim = E.create(ei, { seed: seed * 11 }); sim.invulnerable = true;
      if (r) E.loadRoom(sim, r, 'restart');
      const rng = S.mulberry32(seed);
      let goal = null;
      for (let i = 0; i < 2400; i++) {
        const p = sim.player;
        if (!goal || Math.hypot(goal.x - p.x, goal.y - p.y) < 20 || i % 300 === 0) {
          for (let k = 0; k < 40; k++) { const cx = 1 + Math.floor(rng() * (COLS - 2)), cy = 1 + Math.floor(rng() * (ROWS - 2)); if (!S.blockCell(sim, cx, cy)) { goal = { x: px(cx), y: px(cy) }; break; } }
        }
        const dx = goal.x - p.x, dy = goal.y - p.y, l = Math.hypot(dx, dy) || 1;
        E.update(sim, { mx: dx / l, my: dy / l });
        const st = sim.exp.popup;
        for (const e of sim.events) {
          if (e.type === 'expPopupFall' && e.team === 'e') falls++;
          if (e.type === 'expPopupAim') aims++;
          if (e.type === 'expPopupTab' && e.team === 'e') tabsE++;
          if (e.type === 'expPopupWall' && e.on) rises++;
        }
        for (const g of st.g) if (g.kind === 'w' && g.jam) for (const t of sim.tanks) if (t.alive && t.team === 'e' && g.set.has(Math.floor(t.y / CELL) * COLS + Math.floor(t.x / CELL))) standRise++;
        if (sim.exp.state !== 'play' || sim.exp.ri !== r) break;
      }
    }
    stats.push({ r: r + 1, falls, aims, tabsE, rises, standRise });
  }
  say('per room over 4 seeds x 40 s: ' + stats.map((s) => `r${s.r} falls ${s.falls} aims ${s.aims} enemy tab hits ${s.tabsE} rises ${s.rises} jam-ticks ${s.standRise}`).join('; '));
  ok(stats.every((s) => s.falls <= 2), 'enemies rarely walk off a folding bridge (at most 2 falls per room over 4 runs)');
  ok(stats.reduce((a, s) => a + s.falls, 0) <= 4, 'and at most 4 in all');
  ok(stats.every((s) => s.standRise <= 120), 'enemies do not loiter on panels about to rise');
  ok(stats.reduce((a, s) => a + s.aims, 0) >= 2, 'enemies aim at switch tabs');
}
{
  // the aim telegraph: an enemy stops and aims for POP.aim ticks before the tab shot; a player beside an open bridge is stranded
  let fired = 0, short = 0, stranded = 0;
  for (let seed = 1; seed <= 8 && fired < 3; seed++) {
    const sim = E.create(ei, { seed }); sim.invulnerable = true;
    E.loadRoom(sim, 1, 'restart');
    const st = sim.exp.popup, g = groupOf(st, 'r');
    const aimT = new Map(), done = new Set();
    for (let i = 0; i < 1500; i++) {
      if (!g.on && g.cd <= 0) { PU.flip(sim, st, g, true); g.hT = 0; }
      E.update(sim, {});
      sim.player.x = px(10); sim.player.y = px(11);
      for (const e of sim.events) {
        if (e.type === 'expPopupAim') aimT.set(e.id, i);
        if (e.type === 'expPopupTab' && e.team === 'e' && st.g[e.g] === g && e.to === false) stranded++;
      }
      for (const a of st.aims) if (a.fired && !done.has(a.tid + ':' + aimT.get(a.tid))) { done.add(a.tid + ':' + aimT.get(a.tid)); fired++; if (i - aimT.get(a.tid) < POP.aim) short++; }
    }
  }
  ok(fired >= 1 && short === 0, `aimed tab shots: ${fired}, each fired at least ${POP.aim} ticks after the aim began (short ${short})`);
  ok(stranded >= 1, `enemies fold the bridge beside the player: ${stranded}`);
}
{
  // AI path costs and danger: a bridge about to fold and a panel about to rise
  const sim = roomSim(0), st = sim.exp.popup;
  const g = groupOf(st, 'q'); if (!g.on) PU.flip(sim, st, g, true);
  g.mode = 'tab'; g.cd = 30; g.to = false; g.sn = 30;
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  const c0 = g.cells[0];
  ok(pen[c0] >= 50, `a bridge about to fold is expensive: ${pen[c0]}`);
  ok(E.danger(sim, px(c0 % COLS), px((c0 / COLS) | 0), 12, 20), 'and dangerous');
}
say('enemies keep off folding bridges and rising panels, and aim at switch tabs with a visible telegraph');

// ---------------------------------------------------------------- 6. the boss
section('6. the Bookbinder');
const bossRoom = (o) => { const sim = mk(Object.assign({ invulnerable: true }, o)); E.loadRoom(sim, 4, 'restart'); freeze(sim); return sim; };
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss;
  ok(b.mod === 'popup' && b.state === 'dormant' && b.bars.join() === '8,6,8', 'dormant, three barriers 8/6/8');
  let wake = -1;
  for (let i = 0; i < 80 && wake < 0; i++) { step(sim, 1); if (evs(sim, 'expBossWake').length) wake = i; }
  step(sim, BK.wake + 2);
  ok(wake >= 0 && b.state === 'fight', 'wakes and unfolds into the fight');
  const bar = env.drawn((c) => E.UI.drawBossBar(c, sim));
  ok(bar.includes('THE BOOKBINDER') && bar.includes('barrier 1 / 3'), `boss bar: ${bar}`);
  // barrier 1: the press telegraphs a lane (shadow + crease) for BK.slam.warn ticks, slams it, then exposes the screw
  sim.player.x = px(10); sim.player.y = px(5);
  let press = null, slam = null, open = -1;
  for (let i = 0; i < 400 && open < 0; i++) {
    step(sim, 1);
    for (const e of sim.events) { if (e.type === 'expPopupPress' && !press) press = { i, lane: e.lane }; if (e.type === 'expPopupSlam' && !slam) slam = { i, lane: e.lane }; if (e.type === 'expPopupScrew' && e.open) open = i; }
  }
  ok(press && slam && slam.i - press.i === BK.slam.warn - 1 && slam.lane === press.lane, `press telegraph ${press && slam && slam.i - press.i} ticks before the slam`);
  ok(press && press.lane === PU.laneOf(px(5)), 'the press picks the player\'s lane');
  ok(open > 0 && b.open && E.bossPoints(sim).length === 1 && E.bossPoints(sim)[0].id === 1, 'the screw is exposed after the slam');
  // a slam hurts a grounded player in its lane
  {
    const s2 = bossRoom({ invulnerable: false }); s2.exp.boss.state = 'fight'; s2.exp.bossWake = 0;
    s2.player.x = px(10); s2.player.y = px(5); s2.player.iframes = 0;
    const hp0 = s2.player.hp;
    let air = null;
    for (let i = 0; i < 400 && !evs(s2, 'expPopupSlam').length; i++) { step(s2, 1); s2.player.x = px(10); s2.player.y = px(5); s2.player.iframes = 0; }
    air = E.reach(s2, px(10), px(5), 12, 'air', 0);
    step(s2, 2);
    ok(s2.player.hp < hp0 || !s2.player.alive, 'a slam hurts the player in its lane');
    ok(typeof air === 'string' && air.startsWith('slam') && !E.reach(s2, px(10), px(12), 12, 'air', 0), `a slam reaches a flying form in its lane only (boss.reach: ${air})`);
  }
  // damage only through the open screw, at most BK.cap per opening
  const sp = E.bossPoints(sim)[0], hp0 = b.hp;
  for (let k = 0; k < 4; k++) { shoot(sim, sp.x - 80, sp.y, 0); step(sim, 25); }
  ok(hp0 - b.hp === BK.cap, `the open screw takes ${BK.cap} per opening: ${hp0 - b.hp}`);
  for (let i = 0; i < 300 && b.open; i++) step(sim, 1);
  const hp1 = b.hp; shoot(sim, sp.x - 80, sp.y, 0); step(sim, 25);
  ok(!b.open && b.hp === hp1, 'a closed screw takes nothing');
  // break barrier 1: the transition beat, then the box of panels around the player
  b.hp = 1; b.open = true; b.win = 0; sim.events.length = 0;
  E.strikeAt(sim, sp.x, sp.y, 30, 'blast');
  ok(b.trans === 170 && b.phase === 1 && E.strikeAt(sim, sp.x, sp.y, 30, 'blast') === 0, 'barrier 1 broke; the transition blocks damage');
  const st = ex.popup;
  ok(st.box.every((gi) => st.g[gi].cells.length > 0 && st.g[gi].cd > 0), 'the box of panels is scheduled around the player');
  step(sim, 171);
  ok(b.phase === 2 && b.hp === 6 && st.box.filter((gi) => st.g[gi].on).length >= 3, `phase 2: boxed in (${st.box.filter((gi) => st.g[gi].on).length} sides up)`);
  ok(sim.tanks.filter((t) => t.team === 'e' && t.alive && t.type === 'skater').length === 2, 'phase 2 calls two Skaters');
  freeze(sim);
  // a box tab folds its side down
  const side = st.g[st.box[3]], btab = st.tabs[st.boxTabs[3]];
  ok(PU.tabLive(sim, st, btab), 'box tabs are live on the raised sides');
  sim.player.x = btab.x - 60; sim.player.y = btab.y;
  shoot(sim, btab.x - 30, btab.y, 0);
  for (let i = 0; i < 60 && side.on; i++) step(sim, 1);
  ok(!side.on, 'shooting a box tab folds its side down');
  // the stitching head: thread lines (telegraph) for BK.head.warn ticks, then needles along the rows, then the head is open
  b.open = false; b.needles = []; b.hd = { st: 'move', t: 0, ty: b.hy };
  let thread = -1, needle = -1, hopen = -1;
  for (let i = 0; i < 600 && hopen < 0; i++) {
    step(sim, 1);
    for (const e of sim.events) { if (e.type === 'expPopupThread' && thread < 0) thread = i; if (e.type === 'expPopupNeedle' && needle < 0) needle = i; if (e.type === 'expPopupScrew' && e.head && e.open) hopen = i; }
  }
  ok(thread >= 0 && needle - thread === BK.head.warn, `thread telegraph ${needle - thread} ticks before the needles`);
  ok(hopen > needle && b.open && E.bossPoints(sim)[0].id === 2, 'the stitching head opens after the run');
  // damage only on the current barrier: the screw is no longer a target
  const hp2 = b.hp, pts = E.bossPoints(sim);
  ok(pts.length === 1 && pts[0].id === 2 && BOSS.points(sim, b).every((q) => q.id === 2), 'only the stitching head is a weak point in phase 2');
  const hp = pts[0];
  b.win = 0;
  ok(E.strikeAt(sim, hp.x, hp.y, 20, 'blast') === 1 && b.hp === hp2 - 1, 'the open head takes damage');
  // needles hurt a grounded player on their row
  {
    const s3 = bossRoom({ invulnerable: false }), b3 = s3.exp.boss;
    s3.exp.bossWake = 0; b3.state = 'fight'; b3.phase = 2; b3.hp = 6; b3.hy = px(9); b3.hd = { st: 'move', t: 99, ty: px(9) };
    s3.player.x = px(17); s3.player.y = px(9); s3.player.iframes = 0;
    const hp0b = s3.player.hp;
    for (let i = 0; i < 200 && s3.player.hp === hp0b && s3.player.alive; i++) { step(s3, 1); s3.player.x = px(17); s3.player.y = px(9); }
    ok(s3.player.hp < hp0b || !s3.player.alive, 'a needle hurts the player on its row');
  }
  // break barrier 2: the box drops, the deck folds away after a countdown, the crossings cycle
  b.hp = 1; b.open = true; b.win = 0;
  E.strikeAt(sim, hp.x, hp.y, 20, 'blast');
  ok(b.trans === 220 && st.box.every((gi) => !st.g[gi].on), 'barrier 2 broke: the box folds flat');
  const deck = groupOf(st, 'n');
  ok(deck.on && deck.cd === 190, 'the deck folds after a 190-tick countdown');
  step(sim, 221);
  ok(b.phase === 3 && !deck.on && sim.grid[(deck.cells[0] / COLS) | 0][deck.cells[0] % COLS] === TT.PIT, 'phase 3: the deck is gone, the gorge open');
  ok(['q', 'r', 't', 'y'].every((id) => groupOf(st, id).mode === 'timer'), 'the four crossings cycle on timers');
  ok(sim.tanks.some((t) => t.team === 'e' && t.alive && t.type === 'rocketeer'), 'phase 3 calls a Rocketeer');
  freeze(sim);
  // pages: slow homing, shootable; the heart opens when a volley is spent
  sim.player.x = px(3); sim.player.y = px(8);
  let pages = -1;
  for (let i = 0; i < 200 && pages < 0; i++) { step(sim, 1); if (evs(sim, 'expPopupPage').length) pages = i; }
  ok(pages >= 0 && b.pages.length >= 5, `a volley of ${b.pages.length} pages`);
  step(sim, 120);
  const pg = b.pages[0], d0 = Math.hypot(pg.x - sim.player.x, pg.y - sim.player.y);
  step(sim, 30);
  ok(Math.hypot(pg.x - sim.player.x, pg.y - sim.player.y) < d0, 'pages home on the player');
  shoot(sim, pg.x - 40, pg.y, 0);
  let tore = false;
  for (let i = 0; i < 20 && !tore; i++) { step(sim, 1); tore = evs(sim, 'expPopupTear').some((e) => e.why === 'shot'); }
  ok(tore, 'a shell tears a page');
  ok(!b.open && E.strikeAt(sim, BK.heart.x, BK.heart.y, 20, 'blast') === 0, 'the heart is shut while pages fly');
  for (const q of b.pages) q.alive = false;
  b.pages = [];
  step(sim, 2);
  ok(b.open && E.bossPoints(sim)[0].id === 3, 'volley spent: the heart opens');
  // win only on the last barrier
  b.hp = 1; b.win = 0; sim.events.length = 0;
  E.strikeAt(sim, BK.heart.x, BK.heart.y, 20, 'blast');
  ok(b.state === 'dying' && evs(sim, 'expPopupDown').length === 1, 'the last barrier: the press closes on itself');
  ok(ex.state === 'play', 'not won while it folds shut');
  for (let i = 0; i < BK.die + 40 && ex.state === 'play'; i++) step(sim, 1);
  ok(b.state === 'dead' && ex.state === 'complete' && sim.status === 'won', `won after the book folds shut: ${ex.state}`);
}
// every form, and a plain tank, damages the open weak point
{
  const step0 = BOSS.step;
  BOSS.step = (sim, b) => { b.open = true; b.win = 0; };
  const plan = [{ fire: true }, { primary: 'tap' }, { secondary: 'tap', secondaryHeld: true }, { space: 'tap', spaceHeld: 'half' }, { shift: 'tap', mine: 'tap' }, { fire: 'half' }];
  const sp = BOSS.points(null, { phase: 1, open: true })[0];
  for (const form of ['tank', 'colossus', 'lumen', 'wyrm', 'behemoth', 'dragon']) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, p = sim.player;
    b.state = 'fight'; sim.exp.bossWake = 0; b.hp = b.max = 1e6;
    for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    const kinds = {};
    const h0 = BOSS.hurt; BOSS.hurt = function (s, bb, pt, dmg, kind) { kinds[kind] = (kinds[kind] || 0) + 1; return h0.call(this, s, bb, pt, dmg, kind); };
    for (const keys of plan) {
      p.x = sp.x - 150; p.y = sp.y;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: sp.x, ay: sp.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    BOSS.hurt = h0;
    ok(p.form === form && b.hp < 1e6, `${form}: damaged the open screw ${JSON.stringify(kinds)}`);
  }
  BOSS.step = step0;
}
say('three barriers with their telegraphs and weak points, damage only on the open current one, transitions, every form, the win');

// ---------------------------------------------------------------- 7. bot clear
section('7. bot clear');
function makeBot() {
  const DIRV = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
  const m = { path: [], goal: null, through: false, ri: -1, t: 0 };
  const cell = (v) => Math.floor(v / CELL);
  function reach(sim, from) {
    const seen = new Map(), q = [from]; seen.set(from[1] * COLS + from[0], 0);
    while (q.length) {
      const [x, y] = q.shift(), d = seen.get(y * COLS + x);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
        if (nx < 1 || ny < 1 || nx >= COLS - 1 || ny >= ROWS - 1 || seen.has(k) || S.blockCell(sim, nx, ny)) continue;
        seen.set(k, d + 1); q.push([nx, ny]);
      }
    }
    return seen;
  }
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, st = ex.popup, inp = { mx: 0, my: 0 };
    m.t++;
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e');
    const b = ex.boss, room = ex.room, pc = [cell(p.x), cell(p.y)];
    let goal = null, aim = null, fire = false;
    const fireAt = (x, y) => { aim = [x, y]; fire = S.lineClear(sim, p.x, p.y, x, y); };
    if (b && b.state === 'fight') {
      if (b.phase === 1) {
        const busy = new Set(b.slams.map((s) => s.lane));
        let best = null;
        for (let L = 0; L < BK.lanes.length; L++) { if (busy.has(L)) continue; const y = (BK.lanes[L][0] + BK.lanes[L][1] + 1) / 2, d = Math.abs(y - pc[1]); if (!best || d < best.d) best = { y, d }; }
        if (best) goal = [17, Math.floor(best.y)];
        if (b.open && b.trans <= 0) { const s = BK.screw; fireAt(s.x, Math.max(s.y0, Math.min(s.y1, p.y))); if (!fire) fireAt(s.x, (s.y0 + s.y1) / 2); }
      } else if (b.phase === 2) {
        const right = st.g[st.box[3]], tab = st.tabs[st.boxTabs[3]];
        if (right.on && PU.tabLive(sim, st, tab)) fireAt(tab.x, tab.y);
        else if (b.open) fireAt(BK.head.x, b.hy);
        const ny = b.needles.filter((q) => q.st < 2).map((q) => cell(q.y));
        let gy = pc[1];
        if (ny.includes(gy)) { for (const o of [1, -1, 2, -2, 3, -3]) if (!ny.includes(gy + o) && gy + o >= 1 && gy + o <= 14 && !S.blockCell(sim, pc[0], gy + o)) { gy += o; break; } }
        else if (b.open || !right.on) gy = Math.max(1, Math.min(14, cell(b.hy)));
        goal = [pc[0], gy];
      } else {
        const pg = b.pages.filter((q) => q.t > 0).sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y))[0];
        if (b.open) fireAt(BK.heart.x, BK.heart.y);
        else if (pg) fireAt(pg.x, pg.y);
        goal = [pc[0] < 7 ? 4 : pc[0] < 14 ? 11 : 17, 9];
      }
    } else if (b && b.trans > 0 && b.phase === 2) goal = [pc[0] < 7 ? 3 : pc[0] < 14 ? 11 : 18, pc[1]];
    if (!aim && foes.length) {
      foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
      const f = foes[0];
      if (S.lineClear(sim, p.x, p.y, f.x, f.y)) fireAt(f.x, f.y);
      if (!goal && (ex.shut || b)) goal = [cell(f.x), cell(f.y)];
    }
    if (!goal && room.exit) {
      const cs = E.openingCells(room.exit.side, room.exit.at, room.exit.n), c = cs[cs.length >> 1], dv = DIRV[room.exit.side];
      const g = [Math.min(COLS - 2, Math.max(1, c[0])), Math.min(ROWS - 2, Math.max(1, c[1]))];
      const gx = px(g[0]), gy = px(g[1]);
      if (Math.hypot(p.x - gx, p.y - gy) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; if (aim) { inp.ax = aim[0]; inp.ay = aim[1]; inp.fire = fire; } return inp; }
      const r = reach(sim, pc);
      if (r.has(g[1] * COLS + g[0])) goal = g;
      else {
        let best = null;
        st.tabs.forEach((t) => {
          const gr = st.g[t.link];
          if (t.ric || t.host >= 0 || gr.kind !== 'b' || gr.on || gr.cd > 0 || !PU.tabLive(sim, st, t)) return;
          for (const [k, d] of r) { const x = px(k % COLS), y = px(Math.floor(k / COLS)); if (Math.hypot(x - t.x, y - t.y) < 420 && S.lineClear(sim, x, y, t.x, t.y) && (!best || d < best.d)) best = { d, x, y, t }; }
        });
        if (best) {
          goal = [cell(best.x), cell(best.y)];
          if (Math.hypot(best.x - p.x, best.y - p.y) < 22 && !aim) { aim = [best.t.x, best.t.y]; fire = S.lineClear(sim, p.x, p.y, best.t.x, best.t.y); }
        } else goal = g;
      }
    }
    if (goal) {
      if (!m.goal || m.goal[0] !== goal[0] || m.goal[1] !== goal[1] || ex.ticks % 12 === 0) { m.goal = goal; m.path = RY.AI.astar(sim, pc[0], pc[1], goal[0], goal[1]); }
      while (m.path.length > 1 && Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 16) m.path.shift();
      const w = m.path[0];
      if (w && Math.hypot(w.x - p.x, w.y - p.y) > 6) {
        // wait at the edge rather than step onto a bridge that is about to fold
        const nb = PU.bridgeAt(st, cell(w.x), cell(w.y));
        const risky = nb && nb.on && nb.sn < 200 && PU.nextOn(sim, nb) === false && !PU.bridgeAt(st, pc[0], pc[1]);
        if (!risky) { const dx = w.x - p.x, dy = w.y - p.y, l = Math.hypot(dx, dy); inp.mx = dx / l; inp.my = dy / l; }
      }
    }
    if (aim) { inp.ax = aim[0]; inp.ay = aim[1]; inp.fire = fire && m.t % 8 === 0; }
    return inp;
  };
}
{
  for (const seed of [1, 2]) {
    const sim = E.create(ei, { seed }); sim.invulnerable = true;
    const bot = makeBot(), rooms = [];
    let t = 0, rt = 0, last = 0, fail = '';
    while (sim.exp.state === 'play' && t < 40000) {
      E.update(sim, bot(sim)); t++; rt++;
      if (sim.exp.ri !== last) { rooms.push(rt); last = sim.exp.ri; rt = 0; }
      if (rt > (sim.exp.ri === 4 ? 20000 : 6000)) { fail = `stuck in room ${sim.exp.ri + 1}`; break; }
    }
    ok(sim.exp.state === 'complete' && sim.status === 'won' && !fail, `seed ${seed}: bot cleared all five rooms (${rooms.join('/')}/${rt} ticks) ${fail}`);
  }
}
say('a scripted player clears the expedition: tabs for bridges, lanes, box tabs, needles, pages and the heart');

// ---------------------------------------------------------------- 8. render and audio
section('8. render and audio');
{
  let errs = 0;
  for (let r = 0; r < 5; r++) {
    const sim = roomSim(r); sim.invulnerable = true;
    try {
      for (let i = 0; i < 300; i++) { E.update(sim, {}); if (i % 50 === 0) { RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); RY.RenderExp.drawHud(env.ctx, sim); } RY.Audio.expScene(sim, true); }
      if (sim.exp.boss) for (const ph of [1, 2, 3]) { const b = sim.exp.boss; b.phase = ph; b.state = 'fight'; b.open = true; RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); }
    } catch (e) { errs++; console.log('   ', r, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
  ok(errs === 0, 'every room and every boss phase draws and sounds without errors');
  ok(RY.PopupRender && typeof RY.PopupRender === 'object', 'renderer registered');
}
say('render and audio layers run');

// ---------------------------------------------------------------- 9. co-op round trip
section('9. co-op');
{
  const vt = env.vt, rng = S.mulberry32(3);
  const lb = N.loopback({ latency: 60, jitter: 10, loss: 0, rng });
  vt.now = 0; vt.timers.length = 0;
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  const host = new CN.Host(lb.a, { code: 'TESTCD', best: RY.LEVELS.length, seed: 5, store: store() });
  const guest = new CN.Guest(lb.b, { store: store() });
  const seen = [];
  let tH = 0, tG = 5.3, confirm = false, watch = null;
  const run = (ms, cond) => {
    const end = Math.max(tH, tG) + ms;
    while (Math.min(tH, tG) < end) {
      if (cond && cond()) return true;
      if (tH <= tG) { vt.now = tH; lb.pump(tH); env.runTimers(); host.tick(tH, { mx: 0, my: 0 }, confirm && host.phase === 'intro' && host.phaseT > 30); host.takeNotes(); tH += 1000 / 60; }
      else { vt.now = tG; lb.pump(tG); env.runTimers(); for (const e of guest.tick(tG, { mx: 0, my: 0 })) seen.push(e); guest.takeNotes(); if (watch) watch(); tG += 1000 / 60 * 1.004; }
    }
    return cond ? cond() : true;
  };
  run(1500, () => guest.version === CN.VERSION);
  host.setMode('exp'); host.choose(ei); run(600);
  host.invulnerable = true; host.startRun(); confirm = true;
  ok(run(6000, () => host.phase === 'play' && guest.phase === 'play'), 'co-op run started');
  const hx = () => host.sim.exp, gx = () => guest.mirror.exp;
  ok(gx().popup && gx().popup.g.length === hx().popup.g.length && gx().popup.tabs.length === 1, 'the mirror builds the room state');
  const same = () => hx().popup.g.every((g, i) => gx().popup.g[i].on === g.on) && hx().popup.g.filter((g) => g.kind === 'b').every((g) => g.cells.every((k) => guest.mirror.grid[(k / COLS) | 0][k % COLS] === host.sim.grid[(k / COLS) | 0][k % COLS]));
  const flips0 = hx().popup.g.reduce((a, g) => a + g.n, 0);
  ok(run(9000, () => hx().popup.g.reduce((a, g) => a + g.n, 0) >= flips0 + 2 && same()), 'panels and bridges move on the guest, its grid follows the bridges');
  ok(seen.some((e) => e.type === 'expPopupWall' || e.type === 'expPopupBridge'), 'mod events reach the guest');
  // into the boss room
  // through the four rooms' exits
  for (let r = 0; r < 4; r++) {
    for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(host.sim, t, 99);
    run(300);
    const x = hx().room.exit, mid = (x.at + x.n / 2) * CELL;
    run(3000, () => { if (hx().ri === r && !hx().slide) Object.assign(host.sim.players[0], x.side === 'R' ? { x: COLS * CELL + 6, y: mid } : { x: mid, y: ROWS * CELL + 6 }); return hx().ri === r + 1 && guest.xr.ri === r + 1 && !guest.slideT; });
  }
  ok(hx().ri === 4 && guest.xr.ri === 4 && gx().popup && gx().popup.box.length === 4, `both in the boss room: host ${hx().ri} guest ${guest.xr.ri}`);
  run(4000, () => hx().boss.state === 'fight' && gx().boss && gx().boss.state === 'fight');
  ok(gx().boss.mod === 'popup' && gx().boss.state === 'fight', `boss state on the guest: ${gx().boss && gx().boss.state}`);
  ok(run(4000, () => gx().boss.slams.length > 0), 'press slams reach the guest');
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '')); };
  const hb = hx().boss;
  const breakBar = () => { hb.hp = 1; hb.open = true; hb.openT = 600; hb.win = 0; hb.pages = []; const pt = E.bossPoints(host.sim)[0]; S.spawnShell(host.sim, { x: pt.x - 60, y: pt.y, ang: 0, speed: 4.8, ric: 0, owner: host.sim.player.id, team: 'p' }); };
  breakBar();
  ok(run(5000, () => gx().boss.phase === 2 && gx().boss.trans === 0) && gs.has('1t'), `guest phases ${[...gs]}`);
  const boxSame = () => hx().popup.box.every((gi, i) => gx().popup.g[gi].cells.join() === hx().popup.g[gi].cells.join() && gx().popup.g[gi].on === hx().popup.g[gi].on);
  ok(run(2000, boxSame), 'the box of panels reaches the guest (expPopupBox)');
  run(3000, () => hb.hd.st === 'open');
  breakBar();
  ok(run(6000, () => gx().boss.phase === 3 && gx().boss.trans === 0) && gs.has('2t'), `guest phase 3: ${[...gs]}`);
  const deck = hx().popup.g.find((g) => g.id === 'n'), dc = deck.cells[0];
  ok(!deck.on && guest.mirror.grid[(dc / COLS) | 0][dc % COLS] === TT.PIT, 'the folded deck is a pit on the guest');
  ok(run(4000, () => gx().boss.pages.length > 0), 'pages reach the guest');
  hb.pages = []; run(200);
  breakBar(); hb.stun = 9999;
  ok(run(8000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Bookbinder', `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName })}`);
  ok(['expBossHit', 'expBossBreak', 'expBossPhase', 'expPopupPress', 'expPopupBox', 'expPopupDeck', 'expPopupDown'].every((t) => seen.some((e) => e.type === t)), `boss events reached the guest: ${[...new Set(seen.map((e) => e.type))].filter((t) => t.startsWith('exp'))}`);
}
say('room state, bridges, the box, boss phases and the end reach the guest');

console.log(failures ? `\nEXP POPUP FAILED (${failures} of ${checks} checks)` : `\nEXP POPUP PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
