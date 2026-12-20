// Carbon Copy Annex (js/exp_carbon*.js): rooms, portal pairs (shells, tanks, turning and swapping pairs, blocked exits, forms), state on
// restart and room change, the AI through the holes, the Carbon Twin's three barriers against the plain tank and every form, a scripted
// full run, render/audio layers and a co-op host/guest round trip. Pure Node on the stubbed DOM of test/coop_env.mjs.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, EX = RY.EX, CN = RY.CoopNet, N = RY.Net, CB = RY.Carbon;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TT = C.TILE;
const EXPS = RY.Rooms.EXPEDITIONS;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, typeof inp === 'function' ? inp(i) : inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const EI = EXPS.findIndex((d) => d.id === 'carbon'), DEF = EXPS[EI], MOD = M.get('carbon'), BOSS = M.bossDef('carbon');
const mk = (o) => E.create(EI, Object.assign({ seed: 7 }, o));
const room = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
// a room with no enemies: only the player and the holes
const bare = (ri, o) => { const sim = room(ri, Object.assign({ invulnerable: true }, o)); for (const t of sim.tanks) if (t.team === 'e') t.alive = false; sim.tanks = sim.players.slice(); if (sim.exp.shut) { for (const [cx, cy] of sim.exp.shut.cells) sim.grid[cy][cx] = TT.FLOOR; sim.exp.shut = null; } sim.exp.gates = []; sim.exp.carry = []; return sim; };
const holeOf = (st, ch, k) => st.holes.filter((h) => h.ch === ch)[k || 0];
const seen = (sim, type) => sim.events.filter((e) => e.type === type);

// every hook of the mod and its boss, counted
const fired = {};
const wrap = (o, names, tag) => { for (const h of names) if (typeof o[h] === 'function') { const f = o[h]; fired[tag + h] = 0; o[h] = function (...a) { fired[tag + h]++; return f.apply(this, a); }; } };
wrap(MOD, M.HOOKS.concat(['parse', 'room', 'run', 'pack', 'unpack', 'apply']), '');
wrap(BOSS, ['title', 'parse', 'init', 'step', 'phaseEnd', 'phaseStart', 'points', 'damage', 'die', 'affect', 'shellHit', 'reach', 'danger', 'pack', 'unpack', 'apply'], 'boss.');
const VIEW = M.view('carbon'), SOUND = M.sound('carbon');
wrap(VIEW, ['consume', 'update', 'drawFloor', 'drawWalls', 'drawAbove', 'drawHud', 'reset', 'drawBoss', 'drawBossAbove', 'bossUpdate'], 'view.');
wrap(SOUND, ['sfx', 'loops', 'bossStep'], 'sound.');
wrap(SOUND.music, ['step'], 'music.');

// ---------------------------------------------------------------- 1. registration and rooms
section('1. registration and rooms');
ok(EI >= 0 && DEF.order === 80 && DEF.mods.join() === 'carbon' && DEF.rooms.length === 5, `expedition registered: index ${EI}, order ${DEF.order}`);
ok(EXPS.map((d) => d.order).every((o, i, a) => !i || a[i - 1] <= o), 'expeditions stay sorted by order');
ok(RY.TANKS.carbontwin && RY.TANKS.carbontwin.expBoss === true && !RY.TANKS.carbontwin.boss, 'the Twin is an expBoss tank type (no Warden pips)');
ok(E.bossTitle(DEF).name === 'The Carbon Twin', 'boss title');
ok(MOD.label === 'Portal pairs' && MOD.howto.length === 2, 'card tag and How to Play line');
const bfsGrid = (grid, sx, sy) => {
  const seenK = new Set([sy * COLS + sx]), q = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || seenK.has(k) || grid[ny][nx] !== TT.FLOOR) continue;
      seenK.add(k); q.push([nx, ny]);
    }
  }
  return seenK;
};
for (let ri = 0; ri < 5; ri++) {
  const pr = E.parseRoom(DEF, ri);
  ok(pr.errors.length === 0, `room ${ri + 1} (${DEF.rooms[ri].name}): parse errors ${pr.errors}`);
  const sim = room(ri, { invulnerable: true }), st = sim.exp.carbon, p = sim.player;
  // a walkable route on the grid alone (no hole needed) from where the player stands to the exit; breakables count as walls
  const grid = sim.grid.map((r) => r.slice());
  if (sim.exp.shut) for (const [cx, cy] of sim.exp.shut.cells) grid[cy][cx] = TT.FLOOR;
  const reach = bfsGrid(grid, Math.floor(p.x / CELL), Math.floor(p.y / CELL));
  if (DEF.rooms[ri].exit) ok(pr.exit.cells.every(([cx, cy]) => reach.has(cy * COLS + cx)), `room ${ri + 1}: a walkable route from the entrance to the exit`);
  else { const open = []; for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (grid[y][x] === TT.FLOOR) open.push(y * COLS + x); ok(open.every((k) => reach.has(k)), `boss room: every floor cell reachable`); }
  ok(st.holes.length >= 4 && st.holes.every((h) => sim.grid[h.cy][h.cx] === TT.FLOOR && reach.has(h.cy * COLS + h.cx)), `room ${ri + 1}: ${st.holes.length} holes, all on reachable floor`);
  ok(st.holes.every((h) => Math.hypot(h.x - p.x, h.y - p.y) > 60), `room ${ri + 1}: no hole under the arrival point`);
  ok(sim.tanks.filter((t) => t.team === 'e' && !t.bossBody).every((t) => st.holes.every((h) => Math.hypot(h.x - t.x, h.y - t.y) > 30)), `room ${ri + 1}: no enemy starts on a hole`);
}
{
  const ens = (ri) => E.parseRoom(DEF, ri).enemies.map((e) => e.type);
  ok(ens(0).length <= 3 && ens(1).length >= 4 && ens(3).length >= 6 && DEF.rooms[2].sealed, `rosters escalate: ${[0, 1, 2, 3].map((r) => ens(r).length)}`);
  ok(['mirror', 'echo', 'janus', 'hound', 'mirage'].every((t) => [0, 1, 2, 3].some((r) => ens(r).includes(t))), 'Mirror, Echo, Janus, Hound and Mirage all appear');
  ok(DEF.rooms[2].carbon.turn === 'd' && DEF.rooms[3].carbon.swap && DEF.rooms[3].gates.length === 1, 'room 3 has a turning pair, room 4 swapping pairs and a Lance Gate');
  // the boss room is point-symmetric apart from its holes
  const g = room(4).grid;
  let sym = true;
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (g[y][x] !== g[ROWS - 1 - y][COLS - 1 - x]) sym = false;
  const hs = room(4).exp.carbon.holes, asym = hs.every((h) => !hs.some((q) => q.cx === COLS - 1 - h.cx && q.cy === ROWS - 1 - h.cy));
  ok(sym && asym, `boss room point-symmetric (${sym}), holes not (${asym})`);
}
{
  const strip = (rows) => rows.slice(1, -1).map((r) => r.slice(1, -1));
  const bad = { id: 'carbonbad', name: 'Bad', blurb: '', order: 999, mods: ['carbon'], palette: DEF.palette, rooms: [
    { name: 'a', exit: { side: 'R', at: 6, n: 3 }, carbon: { turn: 'g', swap: { pairs: 'ax', per: 50 } }, rows: strip(DEF.rooms[0].rows).map((r, i) => (i === 1 ? 'a' + r.slice(1) : r)) },
    { name: 'b', boss: { mod: 'carbon', hp1: -2 }, rows: strip(DEF.rooms[4].rows) }] };
  RY.Rooms.add(bad);
  const e0 = E.parseRoom(bad, 0).errors, e1 = E.parseRoom(bad, 1).errors;
  ok(e0.includes('carbon: hole a appears 3 times (holes come in pairs)') && e0.includes('carbon: turning pair g has no two holes') && e0.some((m) => /swap pairs "ax"/.test(m)) && e0.some((m) => /swap period 50/.test(m)), `bad room errors: ${e0}`);
  ok(e1.includes('boss carbon: hp1 -2'), `bad boss config: ${e1}`);
  RY.Rooms.remove('carbonbad');
}
say('five rooms parse clean, each has a walkable route, holes in pairs on reachable floor; config errors are reported');

// ---------------------------------------------------------------- 2. the mechanic
section('2. portal pairs');
{
  // a shell straight through: same speed and heading, ricochets kept, one trip
  const sim = bare(0), st = sim.exp.carbon, A = holeOf(st, 'a', 0), B = holeOf(st, 'a', 1);
  const s = S.spawnShell(sim, { x: A.x - 40, y: A.y + 2, ang: 0, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' });
  let ev1 = null;
  for (let i = 0; i < 12 && !ev1; i++) { step(sim, 1); ev1 = seen(sim, 'expCarbonShell')[0]; }
  ok(ev1 && Math.abs(s.x - B.x) < 12 && Math.abs(s.y - B.y) < 12 && s.vx > 4.7 && Math.abs(s.vy) < 0.01 && s.ric === 1, `shell out of the partner (${s.x.toFixed(1)}, ${s.y.toFixed(1)}), v (${s.vx.toFixed(2)}, ${s.vy.toFixed(2)}), ric ${s.ric}`);
  ok(s.y < B.y, 'the offset passes through (point-reflected: in below the centre, out above it)');
  step(sim, 30);
  ok(s.alive && s.x > B.x + 100 && s.cpN === 1 && st.shells === 1, `one trip, the shell keeps going (x ${s.x.toFixed(0)}, trips ${s.cpN})`);
  // a ricochet that has already bounced keeps its remaining bounce count
  const s2 = S.spawnShell(sim, { x: A.x - 40, y: A.y, ang: 0, speed: 4.8, ric: 3, owner: sim.player.id, team: 'p' });
  s2.ric = 2; step(sim, 12);
  ok(s2.cpN === 1 && s2.ric === 2, 'remaining ricochets survive the trip');
  // the copy shell trace agrees with the sim
  const tr = CB.trace(sim, st, A.x - 40, A.y, 0, 0, { max: 1200 });
  ok(tr.warps === 1 && Math.abs(tr.segs[1][1] - B.y) < 1, 'trace() follows the same rule');
}
{
  // a turning pair: a quarter turn clockwise out of either hole
  const sim = bare(2), st = sim.exp.carbon, D0 = holeOf(st, 'd', 0), D1 = holeOf(st, 'd', 1);
  const s = S.spawnShell(sim, { x: D0.x - 40, y: D0.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  step(sim, 10);
  ok(s.cpN === 1 && Math.abs(s.vx) < 0.01 && s.vy > 4.7 && Math.abs(s.x - D1.x) < 12, `turning pair: east in, south out (v ${s.vx.toFixed(2)}, ${s.vy.toFixed(2)})`);
  const p = sim.player; p.x = D1.x; p.y = D1.y - 40; p.hull = Math.PI / 2;
  step(sim, 30, { mx: 0, my: 1 });
  ok(Math.hypot(p.x - D0.x, p.y - D0.y) < 60 && p.x < D0.x, `a tank driving south into the other hole comes out heading west (${p.x.toFixed(0)}, ${p.y.toFixed(0)}, hull ${p.hull.toFixed(2)})`);
}
{
  // a tank: travels with its velocity, needs free floor at the exit, does not ping-pong
  const sim = bare(0), st = sim.exp.carbon, p = sim.player, C0 = holeOf(st, 'c', 0), C1 = holeOf(st, 'c', 1);
  p.x = C0.x - 40; p.y = C0.y; p.hull = 0;
  let w = null;
  for (let i = 0; i < 40 && !w; i++) { step(sim, 1, { mx: 1, my: 0 }); w = seen(sim, 'expCarbonWarp')[0]; }
  ok(w && Math.hypot(p.x - C1.x, p.y - C1.y) < 16 && p.vx > 1.5 && w.team === 'p', `the tank leaves the partner moving (${p.x.toFixed(0)}, v ${p.vx.toFixed(2)})`);
  ok(sim.exp.run.carbon.warps === 1, 'the run counts the player\'s trips');
  step(sim, 60);
  ok(st.travels === 1, `parked on the exit: no trip back (${st.travels})`);
  p.x = C1.x; p.y = C1.y; p.cpL = null; p.cpT = 0;
  // stand on a hole whose partner is occupied: blocked, the exit flashes
  const q = S.addTank(sim, 'sentry', C0.x, C0.y, 'e'); q.frozen = true; q.grace = 999;
  let jam = 0;
  for (let i = 0; i < 40; i++) { step(sim, 1); jam += seen(sim, 'expCarbonJam').length; }
  ok(st.travels === 1 && jam >= 1 && Math.hypot(p.x - C1.x, p.y - C1.y) < 3, `occupied exit: the tank stays (${jam} jam events)`);
  q.alive = false; step(sim, 20);
  ok(st.travels === 2 && Math.hypot(p.x - C0.x, p.y - C0.y) < 16, 'exit free again: it travels');
  // a mine never travels
  const m = { id: 999, x: C1.x, y: C1.y, owner: p.id, team: 'p', age: 0, alive: true, nextBeep: 60 }; sim.mines.push(m);
  step(sim, 5);
  ok(m.x === C1.x && m.y === C1.y, 'mines stay where they lie');
}
{
  // enemies travel too; the boss tank only while its barrier fights through the holes
  const sim = bare(0), st = sim.exp.carbon, A = holeOf(st, 'a', 0), B = holeOf(st, 'a', 1);
  const e = S.addTank(sim, 'drifter', A.x, A.y, 'e'); e.frozen = true; e.grace = 999;
  step(sim, 2);
  ok(Math.hypot(e.x - B.x, e.y - B.y) < 16, 'an enemy tank on a hole travels');
}
{
  // swapping pairs: a visible cycle, a warning at 90 ticks, partners change at the period
  const sim = bare(3), st = sim.exp.carbon, g = st.swap, ex = sim.exp;
  ok(g && g.per === 300 && g.idx.length === 4, 'room 4 has a swap group');
  ex.clock = 300 * 4 - g.ph - 95; step(sim, 1);
  const before = st.partner.slice(), m0 = st.mode;
  let warn = -1, swap = -1;
  for (let i = 0; i < 100; i++) { step(sim, 1); if (seen(sim, 'expCarbonWarn').length) warn = i; if (seen(sim, 'expCarbonSwap').length) swap = i; }
  ok(warn >= 0 && swap - warn === 90, `warning ${swap - warn} ticks before the swap`);
  ok(st.mode !== m0 && g.idx.every((i) => st.partner[i] !== before[i] && g.idx.includes(st.partner[i])), `partners crossed: ${before} -> ${st.partner}`);
  ok(g.idx.every((i) => st.lch[i] === st.lch[st.partner[i]]) && st.lch[g.idx[0]] !== st.lch[g.idx[1]] || st.partner[g.idx[0]] === g.idx[1], 'each link shares one colour');
  // a shell into the first hole now leaves from its new partner
  const A = st.holes[g.idx[0]], to = st.holes[st.partner[A.i]], s = S.spawnShell(sim, { x: A.x, y: A.y - 40, ang: Math.PI / 2, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  step(sim, 10);
  ok(Math.hypot(s.x - to.x, s.y - to.y) < 30 && to.i !== before[A.i], 'a shell follows the new link');
}
{
  // Director's Cut: grounded bodies travel (the Colossus on foot), hovering, flying, burrowed, submerged and the Wyrm's chain do not
  const trip = (form, setup) => {
    const sim = bare(0, { mode: 'director' }), st = sim.exp.carbon, p = sim.player, C0 = holeOf(st, 'c', 0);
    p.x = C0.x - 160; p.y = C0.y;
    if (form) { step(sim, 1, { formKey: form }); step(sim, 160); }
    if (setup) setup(sim, p);
    p.x = C0.x - 60; p.y = C0.y;
    step(sim, 70, { mx: 1, my: 0, ax: p.x + 200, ay: p.y });
    return { travelled: st.travels > 0, p };
  };
  ok(trip(null).travelled, 'plain tank in Director\'s Cut travels');
  ok(trip('colossus').travelled, 'the Colossus on foot travels');
  ok(!trip('lumen').travelled, 'the hovering Lumen passes over');
  ok(!trip('wyrm').travelled, 'the Wyrm does not travel (its chained body follows its path)');
  ok(!trip('dragon', (sim) => step(sim, 1, { space: true, spaceHeld: true })).travelled, 'the flying Dragon passes over');
  ok(!trip('behemoth', (sim) => step(sim, 1, { space: true, spaceHeld: true })).travelled, 'the submerged Reefjaw passes under');
  ok(trip('dragon').travelled, 'the Dragon on foot travels');
}
say('shells and tanks travel with heading and speed, turning and swapping pairs, blocked exits, mines stay, forms by the grounded rule');

// ---------------------------------------------------------------- 3. state
section('3. state on restart and room change');
{
  const sim = mk(), ex = sim.exp, p = sim.player;
  ok(ex.carbon && ex.carbon.holes.length === 4 && ex.run.carbon.warps === 0, 'room state from the rows, run state from run()');
  const C0 = holeOf(ex.carbon, 'c', 0); p.x = C0.x - 30; p.y = C0.y; step(sim, 30, { mx: 1, my: 0 });
  ok(ex.run.carbon.warps === 1 && ex.carbon.travels === 1, 'a trip counted');
  for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
  E.transition(sim, 'R');
  ok(ex.ri === 1 && ex.carbon.travels === 0 && ex.carbon.holes.length === 4 && ex.run.carbon.warps === 1, 'room change: fresh room state, run state carried');
  ex.run.carbon.warps = 9; ex.carbon.flips = 5;
  p.alive = false; sim.status = 'lost'; step(sim, EX.DEATH + EX.SLIDE + 4);
  ok(ex.ri === 1 && ex.lives === 2 && ex.run.carbon.warps === 1 && ex.carbon.flips === 0, `restart: run state back to its entry value (${ex.run.carbon.warps})`);
  E.loadRoom(sim, 3, 'restart');
  ok(ex.carbon.swap && ex.carbon.partner.every((j) => j >= 0), 'the swap room builds its links on load');
  ok(mk().exp.run.carbon.warps === 0, 'a new run starts at zero');
}
say('room state rebuilt per load, run state carried and restored');

// ---------------------------------------------------------------- 4. AI
section('4. AI through the holes');
{
  // a sentry with no line of sight shoots through a hole at a player it can see through the partner
  const sim = bare(0, { invulnerable: false }), st = sim.exp.carbon, p = sim.player, A = holeOf(st, 'a', 0), B = holeOf(st, 'a', 1);
  // (aiAdjust reaches moving tanks only, so a drifter held in place stands in for a turret)
  const t = S.addTank(sim, 'drifter', B.x + 240, B.y, 'e'); t.grace = 0;
  p.x = A.x - 120; p.y = A.y;
  ok(!S.lineClear(sim, t.x, t.y, p.x, p.y), 'no direct line of sight');
  let shots = 0;
  for (let i = 0; i < 600 && p.alive; i++) { t.x = B.x + 240; t.y = B.y; t.vx = t.vy = 0; p.x = A.x - 120; p.y = A.y; step(sim, 1, { ax: p.x + 50, ay: p.y }); shots += seen(sim, 'expCarbonShell').filter((e) => e.team === 'e').length; }
  ok(shots >= 1 && t.ai.cpShots >= 1, `the enemy fired through the pair (${t.ai.cpShots} portal shots, ${shots} trips)`);
  ok(!p.alive, 'and the shot arrives');
}
{
  // a chaser that would have to walk the long way round drives into the hole instead
  const sim = bare(0), st = sim.exp.carbon, p = sim.player, C0 = holeOf(st, 'c', 0), C1 = holeOf(st, 'c', 1);
  p.x = C0.x - 80; p.y = C0.y - 80;
  const t = S.addTank(sim, 'charger', C1.x + 80, C1.y + 40, 'e'); t.grace = 999;
  let trip = false;
  for (let i = 0; i < 600 && !trip; i++) { step(sim, 1); trip = seen(sim, 'expCarbonWarp').some((e) => e.id === t.id); }
  ok(trip && t.ai.cpChase > 0, `the charger took the hole (${trip}, chase ticks ${t.ai.cpChase})`);
}
{
  // a shot that would come back out of a hole into the shooter is held
  const sim = bare(2), st = sim.exp.carbon, D0 = holeOf(st, 'd', 0);
  const t = S.addTank(sim, 'sentry', D0.x - 80, D0.y, 'e'); t.turret = 0; t.ai = { init: true, los: true, n: 0 };
  const cmd = { mx: 0, my: 0, aim: 0, fire: true, speed: 1 };
  const r = CB.trace(sim, st, t.x + 22, t.y, 0, t.def.ric, { tanks: true, shooter: t });
  MOD.aiAdjust(sim, st, t, cmd);
  ok(r.hit === t ? !cmd.fire && t.ai.cpHeld === 1 : cmd.fire, `self-hit check agrees with the trace (hit self ${r.hit === t}, fire ${cmd.fire})`);
}
{
  // statistics: enemies in rooms 2-4 for 40 s against a still, invulnerable player, with and without the holes: the holes must not make
  // enemies die to enemy fire much more often than the (already frequent) friendly fire of Mirrors and Echoes does
  const stats = (holes) => {
  let selfKills = 0, kills = 0, trips = 0, portalShots = 0;
  for (const ri of [1, 2, 3]) for (const seed of [1, 2]) {
    const sim = room(ri, { seed, invulnerable: true });
    if (!holes) sim.exp.carbon.holes = [];
    const ids = new Set(sim.tanks.filter((t) => t.team === 'e').map((t) => t.id));
    for (let i = 0; i < 2400; i++) {
      E.update(sim, { ax: sim.player.x + 100, ay: sim.player.y });
      for (const e of sim.events) {
        if (e.type === 'tankDestroyed' && e.team === 'e') { kills++; if (ids.has(e.by)) selfKills++; }
        if (e.type === 'expCarbonWarp' && e.team === 'e') trips++;
      }
    }
    for (const t of sim.tanks) portalShots += (t.ai && t.ai.cpShots) || 0;
  }
  return { selfKills, kills, trips, portalShots };
  };
  const on = stats(true), off = stats(false);
  ok(on.selfKills <= off.selfKills * 1.5 + 2, `enemies killed by enemy shells in 6 x 40 s: ${on.selfKills} with holes, ${off.selfKills} without`);
  ok(on.portalShots > 0, `enemies fired through holes ${on.portalShots} times, travelled ${on.trips} times`);
}
{
  const pen = new Float32Array(COLS * ROWS), sim = room(1); E.addPenalty(sim, pen);
  ok(sim.exp.carbon.holes.every((h) => pen[h.cy * COLS + h.cx] >= 3), 'AI path penalty on holes');
}
say('enemies shoot and chase through the holes, hold self-hitting shots, rarely die to their own fire');

// ---------------------------------------------------------------- 5. the Carbon Twin
section('5. the Carbon Twin');
const bossRoom = (o) => { const sim = room(4, Object.assign({ invulnerable: true }, o)); return sim; };
const fight = (sim) => { const b = sim.exp.boss; for (let i = 0; i < 200 && b.state !== 'fight'; i++) step(sim, 1); return b; };
const twin = (sim) => sim.exp.boss.tank;
const hit = (sim) => { const t = twin(sim); t.iframes = 0; S.damageTank(sim, t, 1); step(sim, 1); };
const skipTo = (sim, phase) => {
  const b = sim.exp.boss;
  while (b.phase < phase) { b.hp = 1; sim.exp.boss.hitAt = -999; hit(sim); step(sim, b.beats[b.phase - 1] + 2); }
  return b;
};
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss, p = sim.player, t = twin(sim);
  ok(b.state === 'dormant' && b.bars.join() === '6,6,5' && t && t.type === 'carbontwin' && t.bossBody, 'dormant, three barriers 6/6/5, a boss tank');
  ok(Math.hypot(t.x - (W - p.x), t.y - (H - p.y)) < 8, 'it starts at the player\'s mirror point');
  fight(sim);
  ok(b.state === 'fight', 'wake then fight');
  // barrier 1: point-mirrored movement
  p.x = 300; p.y = 160; step(sim, 200, { ax: 300, ay: 400 });
  ok(Math.hypot(t.x - (W - p.x), t.y - (H - p.y)) < 3 && Math.abs(S.wrap(t.turret - p.turret - Math.PI)) < 0.01, `mirrors the player: twin (${t.x.toFixed(0)}, ${t.y.toFixed(0)}), player (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
  // every shell answered along the mirrored line, a moment later
  const a = 0.7; S.fireWeapon(sim, p, a);
  let copy = null, k = 0;
  for (; k < 30 && !copy; k++) { step(sim, 1, { ax: 300, ay: 400 }); copy = seen(sim, 'expCarbonCopy')[0]; }
  const cs = sim.shells.find((s) => s.carbon === 'copy');
  ok(copy && k >= 23 && k <= 27 && cs && Math.abs(S.wrap(Math.atan2(cs.vy, cs.vx) - a - Math.PI)) < 0.01 && cs.ric === 1, `a copy after ${k} ticks along the mirrored angle`);
  ok(cs.team === 'e' && cs.skip.has(t.id), 'copies are hostile and never hit the Twin');
  // a straight line between the player and its mirror image always crosses the centre: the pillar stands there
  let blocked = 0;
  for (let i = 0; i < 200; i++) { const x = 60 + ((i * 97) % 920), y = 60 + ((i * 57) % 520); if (!S.blockCell(sim, Math.floor(x / CELL), Math.floor(y / CELL)) && !S.lineClear(sim, x, y, W - x, H - y)) blocked++; else if (!S.blockCell(sim, Math.floor(x / CELL), Math.floor(y / CELL))) say(`clear line from ${x},${y}`); }
  ok(blocked > 100, `no straight shot at the mirror point (${blocked} sampled spots blocked)`);
  // a player who never fires gets a stamped shot after a glint
  sim.shells = []; b.quietT = 299;
  let gl = false, st2 = false;
  for (let i = 0; i < 40; i++) { step(sim, 1, { ax: 300, ay: 400 }); if (seen(sim, 'expCarbonGlint').length) gl = i; if (sim.shells.some((s) => s.carbon === 'stamp')) st2 = st2 || i; }
  ok(gl !== false && st2 !== false && st2 - gl === 30, `quiet player: glint, then a shot 30 ticks later (${gl}, ${st2})`);
  // hull hits count; a second hit inside the armour window is refunded; each hit is answered by a fan
  hit(sim);
  ok(b.hp === 5 && b.ret > 0, `a hull hit: hp ${b.hp}, answering fan in ${b.ret}`);
  hit(sim);
  ok(b.hp === 5, `a second hit within 40 ticks is refunded (hp ${b.hp})`);
  let fan = 0; for (let i = 0; i < 30; i++) { step(sim, 1); fan += seen(sim, 'expCarbonFan').length; }
  ok(fan === 1 && sim.shells.filter((s) => s.carbon === 'fan').length >= 2, 'the fan answers');
  ok(E.strikeAt(sim, t.x, t.y, 40, 'blast') === 0 && E.bossPoints(sim).length === 0, 'no weak points besides the hull');
  ok(BOSS.damage('tank', 99) === 1, 'any hull hit (a swallow, a crush) is worth 1');
}
{
  // a ricochet the copy cannot mirror: the bot's search finds one and lands it
  const sim = bossRoom(), b = fight(sim), p = sim.player, st = sim.exp.carbon, t = twin(sim);
  p.x = 140; p.y = 500; step(sim, 220, { ax: 520, ay: 320 });
  let ang = null;
  for (let i = 0; i < 720 && ang == null; i++) {
    const a = i * Math.PI * 2 / 720, r = CB.trace(sim, st, p.x + Math.cos(a) * 21, p.y + Math.sin(a) * 21, a, 1, { tanks: true, shooter: p });
    if (r.hit === t && (r.bounces > 0 || r.warps > 0)) ang = a;
  }
  ok(ang != null, 'a bank or portal shot exists from a standing spot');
  const hp0 = b.hp;
  S.fireWeapon(sim, p, ang);
  for (let i = 0; i < 200 && b.hp === hp0; i++) step(sim, 1, { ax: p.x + Math.cos(ang) * 100, ay: p.y + Math.sin(ang) * 100 });
  ok(b.hp === hp0 - 1, `the bank shot hits (hp ${hp0} -> ${b.hp})`);
}
{
  // transitions and barriers 2 and 3
  const sim = bossRoom(), ex = sim.exp, b = fight(sim), p = sim.player, st = ex.carbon, t = twin(sim);
  const evs = [];
  const tick = (n, inp) => { for (let i = 0; i < n; i++) { step(sim, 1, inp); for (const e of sim.events) evs.push(e.type); } };
  const hit = () => { t.iframes = 0; S.damageTank(sim, t, 1); tick(1); };
  b.hp = 1; b.hitAt = -999; t.iframes = 0; S.damageTank(sim, t, 1); tick(1);
  ok(b.trans === 119 && b.sub === 'smear' && evs.includes('expBossBreak') && evs.includes('expCarbonSmear'), `barrier 1 broke: smear (${b.sub}, ${b.trans})`);
  t.iframes = 0; S.damageTank(sim, t, 1); tick(1);
  ok(b.hp === 0 && b.phase === 1, 'the transition ignores hits');
  tick(118);
  ok(b.phase === 2 && b.sub === 'duo' && b.hp === 6 && !t.frozen && b.travel && evs.includes('expCarbonSplit'), `barrier 2: duplicate (${b.sub})`);
  ok(Math.hypot(t.x - W / 2, t.y - (H / 2 + (t.y > H / 2 ? 90 : -90))) < 4 && Math.hypot(b.gx - (W - t.x), b.gy - (H - t.y)) < 4, 'it returned to the reset point above or below the pillar and split');
  // the faint one blots out shells and takes no damage
  const s = S.spawnShell(sim, { x: b.gx - 60, y: b.gy, ang: 0, speed: 4.8, ric: 0, owner: p.id, team: 'p' });
  const gx = b.gx, gy = b.gy, hp0 = b.hp;
  let blank = 0; for (let i = 0; i < 20; i++) { b.gx = gx; b.gy = gy; tick(1); blank += sim.events.filter((e) => e.type === 'expCarbonBlank').length; }
  ok(!s.alive && blank === 1 && b.hp === hp0, 'a shell on the faint Twin is blotted out, no damage');
  hit();
  ok(b.hp === hp0 - 1, 'the stamped real one takes hull hits');
  // the faint Twin fires (after a glint); they trade places on a cycle with a telegraph
  b.gcd = 1; let gshot = 0; for (let i = 0; i < 90; i++) { tick(1); gshot = b.ghostShots; }
  b.tradeT = 52; const tx = t.x, ty = t.y, g0 = [b.gx, b.gy]; let warnAt = -1, tradeAt = -1;
  for (let i = 0; i < 60; i++) { tick(1); if (sim.events.some((e) => e.type === 'expCarbonTradeWarn')) warnAt = i; if (sim.events.some((e) => e.type === 'expCarbonTrade')) tradeAt = i; }
  ok(tradeAt - warnAt === 50 && b.trades === 1, `trade telegraphed ${tradeAt - warnAt} ticks ahead`);
  ok(gshot >= 1 || b.ghostShots >= 1, `the faint Twin fires (${b.ghostShots})`);
  // barrier 2 breaks: the blank folds in, the holes re-link
  const links0 = st.partner.join();
  b.hp = 1; b.hitAt = -999; hit();
  ok(b.sub === 'merge' && b.trans > 0 && st.partner.join() !== links0 && evs.includes('expCarbonLink'), 'barrier 2 broke: merge, holes re-linked');
  tick(125);
  ok(b.phase === 3 && b.sub === 'trans' && b.away && b.hp === 5 && t.def.speed > RY.TANKS.carbontwin.speed, `barrier 3: transposition, faster, sealed (${b.away})`);
  // sealed: hull hits glance off
  t.iframes = 0; S.damageTank(sim, t, 1); tick(1);
  ok(b.hp === 5 && b.deflects >= 1, `a hit while sealed deflects (hp ${b.hp})`);
  // the stamp: a ring closes for 80 ticks, then the Twin and the player swap places, the holes re-link, a window opens
  b.next = 1; t.frozen = true; p.x = 330; p.y = 100; t.x = 800; t.y = 480;
  let ringAt = -1, swapAt = -1; const l1 = st.partner.join();
  for (let i = 0; i < 100 && swapAt < 0; i++) { tick(1, { ax: 300, ay: 300 }); if (sim.events.some((e) => e.type === 'expCarbonRing')) ringAt = i; if (sim.events.some((e) => e.type === 'expCarbonTranspose')) swapAt = i; }
  ok(ringAt >= 0 && swapAt - ringAt === 80, `stamp ring ${swapAt - ringAt} ticks before the swap`);
  ok(Math.hypot(p.x - 800, p.y - 480) < 10 && Math.hypot(t.x - 330, t.y - 100) < 12, `swapped: player (${p.x.toFixed(0)}, ${p.y.toFixed(0)}), Twin (${t.x.toFixed(0)}, ${t.y.toFixed(0)})`);
  ok(st.partner.join() !== l1 && !b.away && b.win === 180, 'holes re-linked, the window opens');
  hit();
  ok(b.hp === 4, `a hull hit in the window counts (hp ${b.hp})`);
  tick(181);
  ok(b.away && b.win === 0, 'the window closes again');
  // a flying player is stamped where it is (reach), not swapped
  ok(BOSS.reach(sim, b, p.x, p.y, 10, 'air', 0) === null, 'no stamp shot outside the telegraph');
  b.tel = 1; ok(BOSS.reach(sim, b, p.x, p.y, 10, 'air', 0) === 'cstamp' + b.n, 'the closing stamp reaches a flying form');
  b.tel = 0;
  // the last barrier: the run is won
  b.next = 1; for (let i = 0; i < 100 && b.away; i++) tick(1);
  b.hp = 1; b.hitAt = -999; hit(); tick(1);
  ok(b.state === 'dead' && ex.state === 'complete' && sim.status === 'won' && evs.includes('expCarbonDown') && !t.alive, `won after the last barrier (${ex.state})`);
}
{
  // co-op marking: barrier 1 mirrors the marked player; each barrier re-marks the other one
  const sim = bossRoom({ players: 2 }), b = fight(sim), [p1, p2] = sim.players, t = twin(sim);
  ok(sim.players.length === 2 && b.mark === 0, 'marked on player 1');
  p1.x = 200; p1.y = 200; p2.x = 300; p2.y = 500; step(sim, 200);
  ok(Math.hypot(t.x - (W - 200), t.y - (H - 200)) < 3, 'mirrors player 1');
  b.hp = 1; b.hitAt = -999; hit(sim); step(sim, 121);
  ok(b.phase === 2 && b.mark === 1, `re-marked on player 2 at the next barrier (${b.mark})`);
  p2.alive = false; step(sim, 2);
  ok(b.mark === 0, 'a downed mark passes to the other player');
}
{
  // Time Fold slows it; the Bellow stuns it
  const sim = bossRoom(), b = fight(sim), p = sim.player, t = twin(sim);
  p.x = 200; p.y = 200; step(sim, 200);
  p.x = 600; p.y = 520; sim.foldK = 0.2; const x0 = t.x; step(sim, 10); sim.foldK = 1;
  ok(Math.abs(t.x - x0) <= 7, `Time Fold slows the mirror (${Math.abs(t.x - x0).toFixed(1)} px in 10 ticks)`);
  E.bossAffect(sim, 'stun', { x: t.x, y: t.y, r: 200 });
  ok(b.stun === 60, 'the Bellow stuns it');
}
// the plain tank and every form damage it (through its hull, the boss tank)
{
  const plan = [['fire', { fire: true }], ['primary', { primary: 'tap' }], ['secondary', { secondary: 'tap', secondaryHeld: true }], ['space', { space: 'tap', spaceHeld: 'half' }], ['shift', { shift: 'tap', mine: 'tap' }], ['burst', { fire: 'half' }]];
  for (const form of ['tank', 'colossus', 'lumen', 'wyrm', 'behemoth', 'dragon']) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = fight(sim), p = sim.player, t = twin(sim);
    b.bars = [1e6, 1e6, 1e6]; b.hp = b.max = 1e6;
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    let hits = 0;
    const stepB = BOSS.step;
    BOSS.step = (s2, bb) => { bb.t++; if (bb.hpSeen != null && bb.hp < bb.hpSeen) hits += bb.hpSeen - bb.hp; bb.hpSeen = bb.hp; bb.hpPh = bb.phase; t.frozen = true; t.x = 700; t.y = 320; };
    for (const [, keys] of plan) {
      for (let k = 0; k < 250; k++) {
        if (k % 50 === 0) { p.x = 560; p.y = 320; }
        const inp = { ax: t.x, ay: t.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    BOSS.step = stepB;
    ok(p.form === form && hits > 0, `${form}: damages the Twin (${hits} hits)`);
  }
}
say('three barriers: the copy, duplicate, transposition; transitions; co-op marking; every form and the plain tank can hurt it');

// ---------------------------------------------------------------- 6. render and audio
section('6. render and audio');
{
  RY.Audio.init();
  const ctx = env.ctx;
  for (const ri of [0, 3, 4]) {
    const sim = room(ri);
    step(sim, 140, { ax: 300, ay: 300 });
    for (const e of [{ type: 'expCarbonWarp', x: 100, y: 100, x2: 300, y2: 300, i: 0, j: 1, team: 'p' }, { type: 'expCarbonJam', x: 100, y: 100 }, { type: 'expCarbonSwap', mode: 1, idx: [] }, { type: 'expCarbonDown', x: 500, y: 300 }]) M.consume(e, sim);
    RY.RenderExp.update(sim); RY.Render.drawWorld(ctx, sim); RY.RenderExp.drawHud(ctx, sim);
    RY.Audio.expScene(sim, true); RY.Audio.expStep({ root: 48, stab: [60, 64, 67] }, 3, 1, 0, 'game');
    if (sim.exp.boss) { RY.Audio.bossStep(ctx, { root: 48, stab: [60, 64, 67] }, 4, 0, 0); }
  }
  for (const n of ['expCarbonShell', 'expCarbonWarp', 'expCarbonCopy', 'expCarbonRing', 'expCarbonTranspose', 'expCarbonDown', 'expBossBreak']) M.sfx(n, {});
  RY.Render.reset();
  const want = ['view.consume', 'view.update', 'view.drawFloor', 'view.drawWalls', 'view.drawAbove', 'view.drawHud', 'view.reset', 'view.drawBoss', 'view.drawBossAbove', 'view.bossUpdate', 'sound.sfx', 'sound.loops', 'music.step', 'sound.bossStep'];
  ok(want.every((k) => fired[k] > 0), `render/audio layers never called: ${want.filter((k) => !fired[k])}`);
  const UI = RY.Expedition.UI;
  UI.open(); UI.setSel(EI);
  const t = env.drawn((c) => UI.draw(c));
  ok(['Carbon Copy Annex', 'THE CARBON TWIN', 'Portal pairs'].every((s) => t.some((q) => q.includes(s))), `select card: ${t.filter((s) => /Carbon|CARBON|Portal/.test(s))}`);
  const how = env.drawn((c) => RY.HowTo.sections().find((q) => q.id === 'expeditions').draw(c, 40, 100, 900));
  ok(how.includes('Portal pairs'), 'How to Play line');
}
say('render layers, HUD, sfx, loops, music layer and boss arrangement reached; card and How to Play text');

// ---------------------------------------------------------------- 7. a scripted full run with the plain tank
section('7. scripted run');
const DIRV = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
function makeBot() {
  const m = { path: [], ri: -1, through: false, goal: null, wait: 0, sol: null, solT: 0, spot: null };
  const search = (sim, p, target, needBank) => {
    const st = sim.exp.carbon;
    let best = null;
    for (let i = 0; i < 360; i++) {
      const a = i * Math.PI / 180, r = CB.trace(sim, st, p.x + Math.cos(a) * 21, p.y + Math.sin(a) * 21, a, 1, { tanks: true, shooter: p, max: 1300 });
      if (r.hit !== target) continue;
      if (needBank && !(r.bounces > 0 || r.warps > 0)) continue;
      const score = r.bounces + r.warps * 0.5;
      if (!best || score < best.score) best = { a, score };
    }
    return best;
  };
  const walk = (sim, p, goal, inp) => {
    if (!m.goal || m.goal[0] !== goal[0] || m.goal[1] !== goal[1] || sim.exp.ticks % 12 === 0) { m.goal = goal; m.path = RY.AI.astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), goal[0], goal[1]); }
    while (m.path.length > 1 && Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 16) m.path.shift();
    const w = m.path[0];
    if (w && Math.hypot(w.x - p.x, w.y - p.y) > 6) { const dx = w.x - p.x, dy = w.y - p.y, l = Math.hypot(dx, dy); inp.mx = dx / l; inp.my = dy / l; }
  };
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, inp = { mx: 0, my: 0, ax: p.x + 100, ay: p.y };
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; m.sol = null; m.spot = null; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const b = ex.boss;
    if (b) {
      const t = b.tank;
      if (!t || b.state !== 'fight' || b.trans > 0) return inp;
      // barrier 1: stand still (the Twin settles at the mirror point), then a bank or portal shot; move when there is none
      if (b.sub === 'copy') {
        const settled = m.tx != null && Math.hypot(t.x - m.tx, t.y - m.ty) < 0.5;
        m.tx = t.x; m.ty = t.y;
        if (m.spot) { walk(sim, p, m.spot, inp); if (Math.hypot(p.x - px(m.spot[0]), p.y - px(m.spot[1])) < 10 || --m.spotT <= 0) m.spot = null; return inp; }
        if (!settled) return inp;
        if (--m.solT <= 0) { m.solT = 20; m.sol = search(sim, p, t, true); if (!m.sol) { m.spot = [2 + ((sim.rng() * 21) | 0), 2 + ((sim.rng() * 11) | 0)]; m.spotT = 240; if (S.blockCell(sim, m.spot[0], m.spot[1])) m.spot = null; } }
        if (m.sol) { inp.ax = p.x + Math.cos(m.sol.a) * 100; inp.ay = p.y + Math.sin(m.sol.a) * 100; inp.fire = Math.abs(S.wrap(p.turret - m.sol.a)) < 0.01 && p.cool <= 0 && t.iframes <= 0; }
        return inp;
      }
      // barriers 2 and 3: any shot at the real Twin (in 3 only while stamped), closing in when there is none
      if (b.sub === 'trans' && b.away) { walk(sim, p, [Math.floor(t.x / CELL), Math.floor(t.y / CELL)], inp); inp.mx *= 0.3; inp.my *= 0.3; return inp; }
      if (--m.solT <= 0) { m.solT = 6; m.sol = search(sim, p, t, false); }
      if (m.sol) { inp.ax = p.x + Math.cos(m.sol.a) * 100; inp.ay = p.y + Math.sin(m.sol.a) * 100; inp.fire = p.cool <= 0; }
      else walk(sim, p, [Math.floor(t.x / CELL), Math.floor(t.y / CELL)], inp);
      return inp;
    }
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e');
    let aimAt = null;
    if (foes.length) {
      foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
      const f = foes[0];
      if (S.lineClear(sim, p.x, p.y, f.x, f.y) && Math.hypot(f.x - p.x, f.y - p.y) < 560) aimAt = [f.x, f.y];
      else if (ex.shut && ex.shut.state === 'closed') { if (--m.solT <= 0) { m.solT = 15; m.sol = search(sim, p, f, false); } if (m.sol) aimAt = [p.x + Math.cos(m.sol.a) * 100, p.y + Math.sin(m.sol.a) * 100]; }
      if (ex.shut && ex.shut.state === 'closed' && !aimAt) walk(sim, p, [Math.floor(f.x / CELL), Math.floor(f.y / CELL)], inp);
    }
    if (aimAt) { inp.ax = aimAt[0]; inp.ay = aimAt[1]; inp.fire = true; }
    if (ex.shut && ex.shut.state === 'closed') return inp;
    const ext = ex.room.exit, cs = E.openingCells(ext.side, ext.at, ext.n), c = cs[cs.length >> 1], dv = DIRV[ext.side];
    const goal = [Math.min(COLS - 2, Math.max(1, c[0] - (c[0] === COLS - 1 ? 1 : 0) + (c[0] === 0 ? 1 : 0))), Math.min(ROWS - 2, Math.max(1, c[1] - (c[1] === ROWS - 1 ? 1 : 0) + (c[1] === 0 ? 1 : 0)))];
    if (Math.hypot(p.x - px(goal[0]), p.y - px(goal[1])) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; return inp; }
    walk(sim, p, goal, inp);
    return inp;
  };
}
{
  const sim = mk({ seed: 31, invulnerable: true }), bot = makeBot(), rooms = [];
  let last = 0, rt = 0, t = 0, fail = '';
  const ex = sim.exp;
  while (ex.state === 'play' && t < 60000) {
    E.update(sim, bot(sim)); t++; rt++;
    if (ex.ri !== last) { rooms.push(rt); last = ex.ri; rt = 0; }
    if (rt > (ex.ri === 4 ? 36000 : 6000)) { fail = `stuck in room ${ex.ri + 1} (phase ${ex.boss && ex.boss.phase}, hp ${ex.boss && ex.boss.hp}; player ${(sim.player.x / CELL) | 0},${(sim.player.y / CELL) | 0}; foes ${sim.tanks.filter((q) => q.alive && q.team === 'e').map((q) => q.type + '@' + ((q.x / CELL) | 0) + ',' + ((q.y / CELL) | 0))})`; break; }
  }
  say(`scripted run: ${fail || 'complete'}; room ticks ${rooms.join('/')}, boss ${rt} ticks (${(rt / 60).toFixed(0)} s)`);
  ok(!fail && ex.state === 'complete' && sim.status === 'won', `the invulnerable plain-tank bot clears all five rooms ${fail}`);
}
{
  // vulnerable bot for 60 s per room: finite state, never inside a wall
  let bad = 0, deaths = 0;
  for (let ri = 0; ri < 5; ri++) {
    const sim = room(ri, { seed: 70 + ri }), bot = makeBot();
    let msg = '';
    for (let t = 0; t < 3600 && !msg; t++) {
      if (sim.exp.state === 'failed') { sim.exp.lives = 3; sim.exp.state = 'play'; E.loadRoom(sim, sim.exp.ri, 'restart'); }
      if (sim.exp.state === 'complete') break;
      E.update(sim, bot(sim));
      const p = sim.player;
      if (![p.x, p.y, p.vx, p.vy].every(Number.isFinite)) msg = 'player not finite';
      for (const q of sim.tanks) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) msg = 'tank not finite';
      for (const q of sim.shells) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) msg = 'shell not finite';
      if (p.alive && !sim.exp.slide) { const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL); const tl = cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? TT.FLOOR : sim.grid[cy][cx]; if (tl === TT.WALL || tl === TT.PIT) msg = `player inside tile ${tl} at ${cx},${cy}`; }
    }
    deaths += sim.exp.deaths;
    if (msg) { bad++; say(`FAIL room ${ri + 1}: ${msg}`); }
  }
  ok(bad === 0, `5 rooms x 60 s with a vulnerable bot: finite, on floor (${deaths} deaths)`);
}

// ---------------------------------------------------------------- 8. co-op round trip
section('8. co-op');
{
  const vt = env.vt, rng = S.mulberry32(3);
  const lb = N.loopback({ latency: 60, jitter: 10, loss: 0, rng });
  vt.now = 0; vt.timers.length = 0;
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  const host = new CN.Host(lb.a, { code: 'TESTCD', best: RY.LEVELS.length, seed: 5, store: store() });
  const guest = new CN.Guest(lb.b, { store: store() });
  const seenG = [];
  let tH = 0, tG = 5.3, confirm = false;
  const run = (ms, cond) => {
    const end = Math.max(tH, tG) + ms;
    while (Math.min(tH, tG) < end) {
      if (cond && cond()) return true;
      if (tH <= tG) { vt.now = tH; lb.pump(tH); env.runTimers(); host.tick(tH, { mx: 0, my: 0 }, confirm && host.phase === 'intro' && host.phaseT > 30); host.takeNotes(); tH += 1000 / 60; }
      else { vt.now = tG; lb.pump(tG); env.runTimers(); for (const e of guest.tick(tG, { mx: 0, my: 0 })) seenG.push(e); guest.takeNotes(); tG += 1000 / 60 * 1.004; }
    }
    return cond ? cond() : true;
  };
  run(1500, () => guest.version === CN.VERSION);
  host.setMode('exp'); host.choose(EI); run(600);
  host.invulnerable = true; host.startRun(); confirm = true;
  ok(run(6000, () => host.phase === 'play' && guest.phase === 'play'), 'co-op run started');
  const hx = () => host.sim.exp, gx = () => guest.mirror.exp;
  ok(gx().carbon && gx().carbon.holes.length === 4, 'the mirror builds the holes');
  // a trip on the host shows on the guest as a position
  const hp = host.sim.players[0], C0 = holeOf(hx().carbon, 'c', 0), C1 = holeOf(hx().carbon, 'c', 1);
  hp.x = C0.x; hp.y = C0.y;
  ok(run(1500, () => seenG.some((e) => e.type === 'expCarbonWarp')), 'the trip event reaches the guest');
  // into room 4: the swap group's links follow on the guest
  // drive through each exit (all exits are on the right)
  const through = (ri) => {
    for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(host.sim, t, 99);
    run(800);
    const ext = DEF.rooms[ri].exit, q = host.sim.players[0];
    q.x = W + 6; q.y = (ext.at + ext.n / 2) * CELL;
    return run(3000, () => hx().ri === ri + 1 && guest.xr.ri === ri + 1 && !guest.slideT);
  };
  for (const ri of [0, 1, 2]) through(ri);
  ok(run(3000, () => hx().ri === 3 && guest.xr.ri === 3 && gx().carbon && gx().carbon.swap), `both in room 4 (${hx().ri}, ${guest.xr.ri})`);
  hx().clock = 300 * 6 - hx().carbon.swap.ph - 40;
  ok(run(3000, () => hx().carbon.flips >= 1 && gx().carbon.mode === hx().carbon.mode && gx().carbon.partner.join() === hx().carbon.partner.join()), `swapped links on the guest: ${gx().carbon.partner} vs ${hx().carbon.partner}`);
  // the boss room: phases, the faint Twin and the re-linked holes reach the guest
  ok(through(3), 'both in the boss room');
  run(4000, () => hx().boss.state === 'fight' && gx().boss && gx().boss.state === 'fight');
  ok(gx().boss.mod === 'carbon' && gx().boss.sub === 'copy', `boss on the guest: ${gx().boss.sub}`);
  ok(guest.tobj && [...guest.tobj.values()].some((t) => t.type === 'carbontwin'), 'the Twin tank reaches the guest');
  const hb = hx().boss;
  hb.hp = 1; hb.hitAt = -999; hb.tank.iframes = 0; S.damageTank(host.sim, hb.tank, 1);
  ok(run(4000, () => gx().boss.phase === 2 && gx().boss.sub === 'duo' && Math.abs(gx().boss.gx - hb.gx) < 40), `guest sees duplicate with the faint Twin (${gx().boss.sub})`);
  hb.hp = 1; hb.hitAt = -999; hb.tank.iframes = 0; S.damageTank(host.sim, hb.tank, 1);
  ok(run(4000, () => gx().boss.phase === 3 && gx().carbon.partner.join() === hx().carbon.partner.join()), 'phase 3 and the re-linked holes on the guest');
  hb.hp = 1; hb.hitAt = -999; hb.away = false; hb.win = 100; hb.tank.iframes = 0; S.damageTank(host.sim, hb.tank, 1);
  ok(run(6000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Carbon Twin' && res.rooms === 5, `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName, rooms: res.rooms })}`);
  ok(['expBossBreak', 'expCarbonSplit', 'expCarbonLink', 'expCarbonDown'].every((t) => seenG.some((e) => e.type === t)), `events on the guest: ${[...new Set(seenG.map((e) => e.type).filter((t) => t.startsWith('exp')))]}`);
}
say('holes, trips, swaps, the boss, the faint Twin and re-links reach the guest');

// ---------------------------------------------------------------- coverage
section('9. coverage');
const never = Object.keys(fired).filter((k) => !fired[k]);
ok(never.length === 0, `never called: ${never}`);
say(`${Object.keys(fired).length} hooks and layers called`);

console.log(failures ? `\nEXP CARBON FAILED (${failures} of ${checks} checks)` : `\nEXP CARBON PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
