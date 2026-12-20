// Paperclip Foundry: rooms, the magnet mod (cycle, telegraph, bending, drag, hoppers, switches), AI, the Lodestone's three barriers,
// every form against it, a scripted plain-tank clear of the whole expedition and a co-op round trip. Pure Node on index.html's scripts.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, EX = RY.EX, CN = RY.CoopNet, N = RY.Net, F = RY.Foundry;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL;
const EXPS = RY.Rooms.EXPEDITIONS, MAG = F.MAG, BZ = F.BZ;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, typeof inp === 'function' ? inp(i) : inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const ei = () => EXPS.findIndex((d) => d.id === 'foundry');
const DEF = () => EXPS[ei()];
const MOD = M.get('foundry'), BOSS = M.bossDef('foundry');
const mk = (o) => E.create(ei(), Object.assign({ seed: 7 }, o));
const room = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
const evs = (sim, n, inp) => { const out = []; for (let i = 0; i < n; i++) { E.update(sim, typeof inp === 'function' ? inp(i) : inp || {}); for (const e of sim.events) out.push(Object.assign({ at: i }, e)); } return out; };
// a cleared copy of a room: no enemies, no barrels, nothing moving but what the test adds
function bare(ri, o) {
  const sim = room(ri, Object.assign({ invulnerable: true }, o)), ex = sim.exp;
  sim.tanks = sim.players.slice(); sim.shells = []; sim.mines = []; ex.barrels = []; ex.gates = []; ex.carry = []; ex.pre = [];
  return sim;
}
// one plate of the given polarity, alone in an empty room 1
function lab(pol, o) {
  const sim = bare(0, o), st = sim.exp.foundry;
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) sim.grid[y][x] = TT.FLOOR;
  st.plates = [{ i: 0, cx: 13, cy: 8, x: px(13), y: px(8), kind: 'wired', pol0: pol, wall: false, R: MAG.R }];
  st.hop = new Set(); st.switches = []; st.wired = true; st.sw = 1; st.pol = [pol];
  sim.player.x = px(2); sim.player.y = px(13);
  return sim;
}

// hooks and layers, counted
const fired = {};
const wrap = (o, names, tag) => { for (const h of names) if (o && typeof o[h] === 'function') { const f = o[h]; fired[tag + h] = 0; o[h] = function (...a) { fired[tag + h]++; return f.apply(this, a); }; } };
wrap(MOD, ['parse', 'room', 'pre', 'onShell', 'post', 'shellStep', 'blast', 'under', 'penalty', 'danger', 'aiAdjust', 'pack', 'unpack', 'apply'], '');
wrap(BOSS, ['title', 'parse', 'init', 'step', 'phaseEnd', 'phaseStart', 'points', 'damage', 'hurt', 'shellHit', 'die', 'affect', 'body', 'collide', 'reach', 'penalty', 'danger', 'pack', 'unpack'], 'boss.');
const VIEW = M.view('foundry'), SOUND = M.sound('foundry');
wrap(VIEW, ['consume', 'update', 'drawFloor', 'drawWalls', 'drawAbove', 'drawHud', 'reset', 'drawBoss', 'drawBossAbove', 'bossUpdate'], 'view.');
wrap(SOUND, ['sfx', 'loops', 'bossLoops', 'bossStep'], 'sound.');
wrap(SOUND.music, ['step'], 'music.');

// ---------------------------------------------------------------- 1. registration
section('1. registration');
{
  const ids = EXPS.map((d) => d.id);
  ok(ei() >= 0 && DEF().order === 50 && ids.indexOf('foundry') > ids.indexOf('spire'), `order: ${ids}`);
  ok(M.of(DEF()).map((m) => m.id).join() === 'sliders,foundry', `mods: ${M.of(DEF()).map((m) => m.id)}`);
  ok(MOD.label === 'Magnets' && MOD.howto[0] === 'Magnets' && MOD.prefix === 'expFoundry', 'label, How to Play line and event prefix');
  ok(E.bossTitle(DEF()).name === 'The Lodestone' && RY.Expedition.UI.bossName(DEF()).startsWith('THE LODESTONE'), 'boss title');
  ok(DEF().rooms.map((r) => r.name).join() === 'Clip Yard,Polarity Lane,The Coil Pit,Press Line,The Lodestone', 'room names');
  ok(DEF().blurb && DEF().palette.floor && DEF().palette.wallTop, 'blurb and palette');
  ok(throws(() => M.register({ id: 'foundryx' }), /collides/), 'a mod id starting with foundry collides with the prefix');
}
say('fifth by order, its mods, tags, title and room names');

// ---------------------------------------------------------------- 2. rooms
section('2. rooms');
{
  const def = DEF();
  for (let r = 0; r < 5; r++) ok(E.parseRoom(def, r).errors.length === 0, `room ${r + 1}: ${E.parseRoom(def, r).errors}`);
  const walk = (g, x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && g[y][x] === TT.FLOOR;
  for (let r = 0; r < 4; r++) {
    const pr = E.parseRoom(def, r), g = pr.grid;
    const start = r === 0 ? [pr.player.cx, pr.player.cy] : pr.enter.cells[1].slice();
    if (r > 0) { const s = pr.enter.side; start[0] += s === 'L' ? 1 : s === 'R' ? -1 : 0; start[1] += s === 'T' ? 1 : s === 'B' ? -1 : 0; }
    const seen = new Set([start[1] * COLS + start[0]]), q = [start];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = ny * COLS + nx; if (!seen.has(k) && walk(g, nx, ny)) { seen.add(k); q.push([nx, ny]); } } }
    ok(walk(g, start[0], start[1]) && pr.exit.cells.every(([x, y]) => seen.has(y * COLS + x)), `room ${r + 1}: a walkable route from the entrance to every exit cell`);
    let floor = 0; for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (g[y][x] === TT.FLOOR) floor++;
    ok(seen.size >= floor * 0.9, `room ${r + 1}: most of the floor is connected (${seen.size}/${floor})`);
  }
  {
    const pr = E.parseRoom(def, 4), g = pr.grid, s = [1, 11], seen = new Set([s[1] * COLS + s[0]]), q = [s];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = ny * COLS + nx; if (!seen.has(k) && walk(g, nx, ny)) { seen.add(k); q.push([nx, ny]); } } }
    let floor = 0; for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) if (g[y][x] === TT.FLOOR) floor++;
    ok(seen.size >= floor, `boss room: the whole floor is one area (${seen.size}/${floor})`);
  }
  // each room uses the mechanic its own way
  const sts = [0, 1, 2, 3, 4].map((r) => room(r).exp.foundry);
  ok(sts[0].plates.length >= 4 && sts[0].plates.some((p) => p.wall) && !sts[0].hop.size && !sts[0].switches.length, 'Clip Yard: cycling floor and wall plates only, no hopper');
  ok(sts[1].switches.length === 1 && sts[1].plates.filter((p) => p.kind === 'wired').length === 2 && sts[1].hop.size === 4, 'Polarity Lane: a switch, two wired plates and the first hopper');
  ok(DEF().rooms[2].sealed && sts[2].hop.size === 24 && sts[2].plates.length >= 5, 'The Coil Pit: sealed, hoppers with plates beside them');
  ok(DEF().rooms[3].gates.length === 1 && sts[3].switches.length === 1 && E.parseRoom(def, 3).barrels.length === 3 && [...E.parseRoom(def, 3).floor].some((v) => v >= 2), 'Press Line: a Lance Gate, belts, barrels, a switch bank');
  ok(sts[4].plates.every((p) => p.kind === 'boss') && sts[4].blocks.size >= 10 && sts[4].bins.size >= 3 && sts[4].hop.size === 36, 'The Lodestone: boss plates, card blocks, clip bins, the crusher');
  const roster = [0, 1, 2, 3, 4].map((r) => E.parseRoom(def, r).enemies.map((e) => e.type).join());
  ok(/mirror/.test(roster[1]) && /echo/.test(roster[1]) && /rattler/.test(roster[2]) && /janus/.test(roster[3]) && /skater/.test(roster[3]), `rosters: ${roster.join(' | ')}`);
  // bad config
  const strip = (rows) => rows.slice(1, -1).map((r) => r.slice(1, -1));
  const bad = { id: 'foundrybad', name: 'Bad', blurb: '', order: 999, mods: ['foundry'], palette: def.palette, rooms: [
    { name: 'a', exit: { side: 'R', at: 6, n: 3 }, foundry: { period: 50 }, rows: strip(def.rooms[0].rows).map((r, i) => (i === 3 ? 'r' + r.slice(1) : i === 4 ? 'j' + r.slice(1) : r)) },
    { name: 'b', exit: { side: 'R', at: 6, n: 3 }, rows: strip(def.rooms[0].rows).map((r, i) => (i === 3 ? 'z' + r.slice(1) : r)) },
    { name: 'c', boss: { mod: 'foundry', hp1: -1 }, rows: strip(def.rooms[4].rows) }] };
  RY.Rooms.add(bad);
  const e0 = E.parseRoom(bad, 0).errors, e1 = E.parseRoom(bad, 1).errors, e2 = E.parseRoom(bad, 2).errors;
  ok(e0.includes('foundry: period 50 (at least 120 ticks)') && e0.includes('foundry: wired plates (r, c) without a switch (z)') && e0.some((m) => /boss plates/.test(m)), `bad room 1: ${e0}`);
  ok(e1.includes('foundry: a switch (z) with no wired plates (r, c)'), `bad room 2: ${e1}`);
  ok(e2.includes('boss foundry: hp1 -1'), `bad boss: ${e2}`);
  RY.Rooms.remove('foundrybad');
}
say('rooms parse, routes connect, each room escalates the magnets, config errors are reported');

// ---------------------------------------------------------------- 3. the magnets
section('3. the magnets');
{
  // the cycle: plates flip every period; a warning (flicker and sound) comes MAG.warn ticks before
  const sim = bare(0), st = sim.exp.foundry, pl = st.plates.find((q) => q.kind === 'cyc'), i = pl.i;
  ok(st.period === 360 && st.cyc === 0 && st.pol[i] === pl.pol0, 'room 1 starts each plate at its own polarity');
  const out = evs(sim, 760);
  const warns = out.filter((e) => e.type === 'expFoundryWarn').map((e) => e.at), flips = out.filter((e) => e.type === 'expFoundryPole' && e.i === i).map((e) => e.at);
  ok(flips.length === 2 && flips[1] - flips[0] === 360, `flips every 360 ticks: ${flips}`);
  ok(warns.length === 2 && warns.every((w, k) => flips[k] - w === MAG.warn), `warning ${MAG.warn} ticks before each flip: warns ${warns}, flips ${flips}`);
  ok(st.pol[i] === pl.pol0 && st.flips >= 2 * st.plates.filter((q) => q.kind === 'cyc').length, 'back to its start after two flips');
  const n = out.filter((e) => e.type === 'expFoundryPole' && e.at === flips[0]).length;
  ok(n === st.plates.filter((q) => q.kind === 'cyc').length, `every cycling plate flips together (${n})`);
}
{
  // shells: a pull plate bends a passing shell toward it, a push plate turns a head-on shell back
  const s1 = lab(1), sh = S.spawnShell(s1, { x: px(7), y: px(8) + 40, ang: 0, speed: 4.8, ric: 0, owner: s1.player.id, team: 'p' });
  step(s1, 50);
  ok(sh.alive && sh.vy < -1 && sh.fdBent > 0.3, `a pull plate bends a passing shell toward it (vy ${sh.vy.toFixed(2)}, bent ${sh.fdBent.toFixed(2)})`);
  const s2 = lab(-1), sh2 = S.spawnShell(s2, { x: px(8), y: px(8), ang: 0, speed: 4.8, ric: 0, owner: 77, team: 'e' });
  let minD = 1e9;
  for (let k = 0; k < 120; k++) { step(s2, 1); minD = Math.min(minD, Math.hypot(sh2.x - px(13), sh2.y - px(8))); }
  ok(sh2.alive && sh2.vx < -4 && sh2.x < px(10) && minD > 20, `a push plate throws a head-on shell back (vx ${sh2.vx.toFixed(2)}, closest ${minD.toFixed(0)} px)`);
  ok(Math.hypot(sh2.vx, sh2.vy) <= 4.8 + 1e-9, 'never faster than it was fired');
  // sub-step safety: a pulled shell keeps its speed
  ok(Math.abs(Math.hypot(sh.vx, sh.vy) - 4.8) < 1e-6, 'a pull plate keeps the speed');
}
{
  // tanks: dragged by a pull plate, shoved by a push plate, both resistible
  const s1 = lab(1), p = s1.player; p.x = px(13) - 90; p.y = px(8);
  step(s1, 40);
  ok(Math.hypot(p.x - px(13), p.y - px(8)) < 75, `a pull plate drags an idle tank in (${Math.hypot(p.x - px(13), p.y - px(8)).toFixed(0)} px)`);
  p.x = px(13) - 30; p.y = px(8);
  step(s1, 90, { mx: -1, my: 0 });
  ok(p.x < px(13) - MAG.R, `driving away escapes the pull (x ${p.x.toFixed(0)})`);
  const s2 = lab(-1), q = s2.player; q.x = px(13) - 40; q.y = px(8);
  step(s2, 40);
  ok(Math.hypot(q.x - px(13), q.y - px(8)) > 60, `a push plate shoves an idle tank out (${Math.hypot(q.x - px(13), q.y - px(8)).toFixed(0)} px)`);
  q.x = px(13) - 110; q.y = px(8);
  step(s2, 50, { mx: 1, my: 0 });
  ok(q.x > px(13) - 60, `driving in against the push works (x ${q.x.toFixed(0)})`);
  // a burrowed Wyrm and a submerged Reefjaw are not moved
  const s3 = lab(1, { mode: 'director' }), w = s3.player; w.x = px(13) - 80; w.y = px(8); w.bur = true;
  const wf = w.form; w.form = 'wyrm';
  E.post(s3);
  ok(w.x === px(13) - 80, 'an untouchable (burrowed) body is not dragged');
  w.bur = false; w.form = wf;
}
{
  // hoppers: pinned against the edge by a field for MAG.pin ticks, a tank is drawn in; driving off breaks the pin
  const sim = lab(1, { invulnerable: false }), st = sim.exp.foundry, p = sim.player;
  for (const [x, y] of [[12, 7], [13, 7], [14, 7]]) { sim.grid[y][x] = TT.PIT; st.hop.add(y * COLS + x); }
  st.plates[0].cy = 6; st.plates[0].y = px(6);
  const t = S.addTank(sim, 'mirror', px(13), px(8) + 2, 'e'); t.frozen = true; t.grace = 999;
  p.x = px(3); p.y = px(13);
  const out = evs(sim, MAG.pin + 20);
  const crush = out.find((e) => e.type === 'expFoundryCrush');
  ok(crush && crush.team === 'e' && !t.alive && crush.at >= MAG.pin - 4, `a tank pinned against the hopper is drawn in after ${crush && crush.at} ticks`);
  ok(E.under(sim, 13, 7) && !E.under(sim, 13, 9), 'hoppers stop burrowed and submerged forms');
  // the player: idle is crushed, driving away is not
  const a = lab(1, { invulnerable: false }), sa = a.exp.foundry, pa = a.player;
  for (const [x, y] of [[12, 7], [13, 7], [14, 7]]) { a.grid[y][x] = TT.PIT; sa.hop.add(y * COLS + x); }
  sa.plates[0].cy = 6; sa.plates[0].y = px(6);
  pa.x = px(13); pa.y = px(8) + 2;
  step(a, 18);
  ok((sa.pin[pa.id] || 0) > 0 && sa.pinDraw.length === 3, 'the pin is counted and drawn');
  step(a, MAG.pin + 10);
  ok(!pa.alive, 'an idle player pinned against the hopper is lost');
  const b = lab(1, { invulnerable: false }), sb = b.exp.foundry, pb = b.player;
  for (const [x, y] of [[12, 7], [13, 7], [14, 7]]) { b.grid[y][x] = TT.PIT; sb.hop.add(y * COLS + x); }
  sb.plates[0].cy = 6; sb.plates[0].y = px(6);
  pb.x = px(13); pb.y = px(8) + 2;
  step(b, 10); step(b, 60, { mx: 0, my: 1 });
  ok(pb.alive && !sb.pin[pb.id] && pb.y > px(9), 'a player who drives off the edge is fine');
}
{
  // the switch: a shell or a blast flips the wired plates
  const sim = bare(1), st = sim.exp.foundry, q = st.switches[0], wired = st.plates.filter((p) => p.kind === 'wired');
  const before = wired.map((p) => st.pol[p.i]).join();
  S.spawnShell(sim, { x: q.x - 70, y: q.y, ang: 0, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' });
  const out = evs(sim, 30);
  ok(out.some((e) => e.type === 'expFoundrySwitch') && st.sw === -1 && wired.map((p) => st.pol[p.i]).join() === before.split(',').map((v) => -v).join(), `a shell on the switch flips the wired plates (${before} -> ${wired.map((p) => st.pol[p.i])})`);
  step(sim, 30);
  S.x.explode(sim, q.x - 30, q.y, 60, { dmg: 1, walls: false });
  step(sim, 1);
  ok(st.sw === 1, 'a blast beside the switch flips it back');
}
{
  // room state: rebuilt on a restart and a room change
  const sim = room(1, { invulnerable: false }), ex = sim.exp;
  ex.foundry.sw = -1; ex.foundry.pin[99] = 5;
  sim.player.alive = false; sim.status = 'lost';
  step(sim, EX.DEATH + 2);
  ok(ex.lives === 2 && ex.ri === 1 && ex.foundry.sw === 1 && !ex.foundry.pin[99] && ex.foundry.cyc < 5, `restart: fresh room state (sw ${ex.foundry.sw}, cyc ${ex.foundry.cyc})`);
  for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
  step(sim, 200);
  E.transition(sim, 'B');
  ok(ex.ri === 2 && ex.foundry.hop.size === 24 && ex.foundry.cyc === 0 && !ex.foundry.switches.length, 'room change: the next room\'s plates, hoppers and a fresh cycle');
}
say('cycle and warning, bending, drag, hoppers, switch, restart and room change');

// ---------------------------------------------------------------- 4. AI
section('4. AI');
{
  // a shot the field would turn back on its shooter is held
  const sim = lab(-1), st = sim.exp.foundry;
  const t = S.addTank(sim, 'drifter', px(13) - 150, px(8), 'e'); t.turret = 0; t.grace = 0; t.cool = 0;
  ok(F.selfShot(sim, st, t), 'selfShot: straight at a push plate comes back');
  t.turret = Math.PI; ok(!F.selfShot(sim, st, t), 'selfShot: away from it does not');
  t.turret = 0;
  const cmd = { mx: 0, my: 0, aim: 0, fire: true, speed: 1 };
  MOD.aiAdjust(sim, st, t, cmd);
  ok(!cmd.fire && st.held === 1, 'aiAdjust holds that shot');
  // pinned: it drives off the edge
  for (const [x, y] of [[12, 7], [13, 7], [14, 7]]) { sim.grid[y][x] = TT.PIT; st.hop.add(y * COLS + x); }
  const u = S.addTank(sim, 'twin', px(13), px(8) - 6, 'e');
  st.pin[u.id] = 20;
  const c2 = { mx: 0, my: -1, aim: 0, fire: false, speed: 1 };
  MOD.aiAdjust(sim, st, u, c2);
  ok(c2.my > 0.9, 'a pinned tank drives away from the hopper');
  // danger and penalty: the hopper's edge inside a pulling field
  st.plates[0].cy = 6; st.plates[0].y = px(6); st.plates[0].pol0 = 1; st.pol = [1];
  ok(E.danger(sim, px(13), px(8), 16, 0) && !E.danger(sim, px(3), px(12), 16, 0), 'danger: a pull field by a hopper, not open floor');
  st.sw = -1; st.pol = [-1];
  ok(!E.danger(sim, px(13), px(8), 16, 0), 'danger: not while the plate pushes');
  st.sw = 1; st.pol = [1];
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  ok(pen[8 * COLS + 13] >= 30 && pen[12 * COLS + 3] < 1, 'penalty: hopper edges in a field');
}
{
  // statistics: with an idle invulnerable player, enemies in rooms 2-4 do not die to the magnets more than to each other without them
  let crush = 0, withF = 0, without = 0, held = 0;
  for (const off of [false, true]) for (let r = 1; r < 4; r++) for (let seed = 1; seed <= 4; seed++) {
    const sim = room(r, { seed, invulnerable: true });
    if (off) { sim.exp.foundry.plates = []; sim.exp.foundry.pol = []; }
    for (let i = 0; i < 1500; i++) {
      E.update(sim, { mx: 0, my: 0 });
      for (const e of sim.events) {
        if (e.type === 'expFoundryCrush' && e.team === 'e') crush++;
        if (e.type === 'tankDestroyed' && e.team === 'e') { if (off) without++; else withF++; }
      }
    }
    held += sim.exp.foundry.held;
  }
  say(`enemy losses over 12 runs: ${withF} with the field (${crush} in hoppers), ${without} without it; ${held} shots held`);
  ok(crush <= 2, `enemies rarely end up in a hopper (${crush})`);
  ok(withF <= without * 1.5 + 3, `the field does not cost enemies much more than friendly fire (${withF} vs ${without})`);
  ok(held > 0 && fired.danger > 0 && fired.penalty > 0 && fired.aiAdjust > 0, `AI hooks used: danger ${fired.danger}, penalty ${fired.penalty}, aiAdjust ${fired.aiAdjust}`);
}
say('held shots, pinned escape, danger, penalty, enemy loss statistics');

// ---------------------------------------------------------------- 5. render and audio
section('5. render and audio');
{
  RY.Audio.init();
  const ctx = env.ctx;
  for (let r = 0; r < 5; r++) {
    const sim = room(r); step(sim, 30);
    RY.RenderExp.update(sim); RY.Render.drawWorld(ctx, sim); RY.RenderExp.drawHud(ctx, sim);
    RY.Audio.expScene(sim, true); RY.Audio.expStep({ root: 48, stab: [60, 64, 67] }, 2, 1, 0, 'game');
  }
  const names = ['Pole', 'Warn', 'Switch', 'Crush', 'Charge', 'Pull', 'Hot', 'Cool', 'Eat', 'Clang', 'Catch', 'Flip', 'Fling', 'ThrowShell', 'Close', 'Rip', 'Hurl', 'Land', 'Reload', 'Vent', 'Arm', 'Call', 'Down', 'Drop', 'Fold'];
  const sim = room(4);
  RY.Audio.expScene(sim, true); RY.Audio.bossStep(env.ctx, { root: 48, stab: [60, 64, 67] }, 0, 0, 0);
  let routed = 0;
  for (const n of names) { const e = { type: 'expFoundry' + n, x: 100, y: 100, cx: 3, cy: 6, pol: 1, i: 0, kind: 0, phase: 2, sw: 1 }; if (M.consume(e, sim) && M.sfx(e.type, e)) routed++; }
  ok(routed === names.length, `every event routes to the render and audio halves (${routed}/${names.length})`);
  RY.Render.reset();
  const t = env.drawn((c) => RY.Expedition.UI.drawHud(c, room(0)));
  ok(t.includes('ROOM 1/5'), 'HUD drawn');
}
say('every room drawn, every event consumed and sounded');

// ---------------------------------------------------------------- 6. the Lodestone
section('6. the Lodestone');
const bossRoom = (o) => { const sim = room(4, Object.assign({ invulnerable: true }, o)); for (const t of sim.tanks) if (t.team === 'e') t.alive = false; sim.tanks = sim.players.slice(); return sim; };
const toFight = (sim) => { for (let i = 0; i < 400 && sim.exp.boss.state !== 'fight'; i++) step(sim, 1); };
const shoot = (sim, x, y, ang, o) => S.spawnShell(sim, Object.assign({ x, y, ang, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' }, o));
const until = (sim, fn, n, inp) => { for (let i = 0; i < n; i++) { if (fn()) return true; step(sim, 1, inp); } return fn(); };
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss, p = sim.player;
  ok(b.mod === 'foundry' && b.state === 'dormant' && b.bars.join() === '6,5,6' && b.phase === 1, 'dormant, three barriers 6 / 5 / 6');
  const out = evs(sim, 45);
  ok(out.some((e) => e.type === 'expBossWake') && b.state === 'wake', 'wakes');
  toFight(sim);
  ok(b.state === 'fight' && b.mode === 'drag' && b.st === 'seek', 'fights: the drag');
  const bar = env.drawn((c) => RY.Expedition.UI.drawBossBar(c, sim));
  ok(String(bar).includes('THE LODESTONE') && String(bar).includes('barrier 1 / 3'), `boss bar: ${bar}`);
  // barrier 1: the head follows the player, telegraphs, drags, eats shells, then overheats
  p.x = px(6); p.y = px(9);
  ok(until(sim, () => b.st === 'charge', 300), 'seek -> charge');
  ok(Math.abs(b.hx - p.x) < 24, `the head travelled over the player (${b.hx.toFixed(0)})`);
  ok(E.danger(sim, b.x, b.y + 60, 14, BZ.charge), 'the coming pull is danger to the AI');
  const k0 = b.k; until(sim, () => b.st === 'pull', 200);
  ok(b.k === 0 && b.st === 'pull' && k0 < BZ.charge, `charge lasts ${BZ.charge} ticks, then the pull`);
  p.x = b.x + 20; p.y = b.y + 160;
  const y0 = p.y; step(sim, 20);
  ok(p.y < y0 - 10, `the pull drags the player toward the crusher (${(y0 - p.y).toFixed(0)} px in 20 ticks)`);
  p.x = b.x + 20; p.y = b.y + 160; step(sim, 20, { mx: 0, my: 1 });
  ok(p.y > b.y + 160, 'driving away resists it');
  // a tank at the hopper's edge under the head is drawn in
  const t = S.addTank(sim, 'drifter', b.x, px(3) + 15, 'e'); t.frozen = true; t.grace = 999;
  const sh = shoot(sim, b.x + 160, b.y + 120, Math.PI + 0.2);
  const out2 = evs(sim, 80), out3 = out2;
  ok(!sh.alive && out2.some((e) => e.type === 'expFoundryEat') && b.hp === 6, `[${b.st} ${sh.alive} ${sh.x|0},${sh.y|0} hp ${b.hp} ${out2.map((e) => e.type).filter((t) => /Foundry|Boss/.test(t))}] a shell in the pull curves into the head and is lost`);
  ok(!t.alive && out3.some((e) => e.type === 'expFoundryCrush'), `[${b.st} ${t.alive} ${t.x|0},${t.y|0} b ${b.x|0},${b.y|0}] ` + 'the drag pins a tank on the crusher and it is drawn in');
  ok(until(sim, () => b.st === 'hot', 200) && E.bossPoints(sim).length === 1, 'the coil pack opens when it overheats');
  // the coil pack: two hits per opening
  const h = F.headAt(b);
  for (let k = 0; k < 3; k++) { shoot(sim, h.x, h.y + 90, -Math.PI / 2, { ric: 0 }); step(sim, 25); }
  ok(b.hp === 4 && b.taken === 2, `two hits per overheat, the third clangs (hp ${b.hp})`);
  ok(until(sim, () => b.st === 'seek', 300) && E.bossPoints(sim).length === 0, 'closed again');
  // the plates stay dark in barrier 1
  ok(ex.foundry.bossPol === 0 && ex.foundry.pol.every((v) => v === 0), 'boss plates dark in barrier 1');
  // break barrier 1
  b.hp = 1; until(sim, () => b.st === 'hot', 600);
  const hh = F.headAt(b); shoot(sim, hh.x, hh.y + 90, -Math.PI / 2, { ric: 0 });
  const out4 = evs(sim, 30);
  ok(out4.some((e) => e.type === 'expBossBreak' && e.phase === 1) && b.trans > 0 && b.st === 'trans', 'barrier 1 breaks: the transition');
  ok(E.strikeAt(sim, b.x, b.y, 80, 'blast') === 0 && E.bossPoints(sim).length === 0, 'untouchable during the transition');
  step(sim, 100);
  ok(Math.abs(b.hx - BZ.rest) < 30, `the head returns to rest (${b.hx.toFixed(0)})`);
  ok(until(sim, () => b.phase === 2, 100) && b.mode === 'rev' && b.st === 'catch' && b.hp === 5, 'barrier 2: reversal');

  // barrier 2: shells are caught in an orbit and flung back at the player in a telegraphed volley
  p.x = px(12); p.y = px(12);
  const s1 = shoot(sim, BZ.rest, b.y + 200, -Math.PI / 2, { ric: 0 });
  step(sim, 40);
  ok(s1.alive && s1.fdOrb && s1.team === 'e' && Math.abs(Math.hypot(s1.x - b.x, s1.y - b.y) - BZ.orbitR) < 6, 'a player shell near the head is caught in the orbit and turned');
  ok(E.danger(sim, b.x + BZ.orbitR, b.y, 10, 0), 'the orbit ring is danger');
  ok(E.bossPoints(sim).length === 0, 'capacitor closed while catching');
  ok(until(sim, () => b.st === 'flip', 300), 'catch -> flip');
  ok(b.vol && Math.hypot(b.vol.x - p.x, b.vol.y - p.y) < 40 && sim.shells.filter((s) => s.fdOrb).length >= BZ.minVolley, `the volley aims at the player (${b.vol && b.vol.x.toFixed(0)},${b.vol && b.vol.y.toFixed(0)}) with at least ${BZ.minVolley} shells`);
  ok(ex.foundry.bossPol === 1 && E.bossPoints(sim).length === 1, `[${ex.foundry.bossPol} ${E.bossPoints(sim).length} ${b.st} ${b.k}] ` + 'the flip window: the room\'s plates flip, the capacitor vents');
  ok(until(sim, () => b.st === 'fling', 100), 'telegraph then fling');
  step(sim, 6);
  const flung = sim.shells.filter((s) => !s.fdOrb && s.team === 'e');
  ok(flung.length >= 1 && flung.every((s) => { const a = Math.atan2(s.vy, s.vx), w = Math.atan2(b.vol.y - s.y, b.vol.x - s.x); return Math.abs(S.wrap(a - w)) < 0.2; }), `flung shells fly at the target (${flung.length})`);
  // the capacitor: the shield takes a direct shot; a ricochet or a bent shot gets in
  const cab = BZ.cab;
  const front = shoot(sim, cab.x, cab.y + 70, -Math.PI / 2, { ric: 0 });
  const o5 = evs(sim, 20);
  ok(!front.alive && b.hp === 5 && o5.some((e) => e.type === 'expFoundryClang'), 'a direct shot from the front clangs off the shield');
  const side = shoot(sim, cab.x - 40, cab.y + 2, 0, { ric: 0 }); side.bounces = 1;
  step(sim, 15);
  ok(!side.alive && b.hp === 4, `a ricochet from the side reaches the capacitor (hp ${b.hp})`);
  const flat = shoot(sim, cab.x - 40, cab.y + 2, 0, { ric: 0 });
  step(sim, 15);
  ok(!flat.alive && b.hp === 4, 'the same line without a bounce or a bend is refused');
  ok(BOSS.shellHit && F.indirect({ bounces: 0, fdBent: 0.5 }) && !F.indirect({ bounces: 0, fdBent: 0.1 }), 'a shell bent 0.35 rad or more counts as indirect');
  // a real curved shot: find one from the floor with the flip-window plates and fire it
  b.taken = 0;
  const st = ex.foundry;
  const curved = (() => {
    for (let cy = 4; cy <= 13; cy++) for (let cx = 12; cx <= 22; cx++) {
      if (sim.grid[cy][cx] !== TT.FLOOR) continue;
      for (let d = 0; d < 360; d += 1) {
        const a = d * Math.PI / 180;
        let x = px(cx), y = px(cy), vx = Math.cos(a) * 4.8, vy = Math.sin(a) * 4.8, bent = 0, hit = null;
        for (let i = 0; i < 260 && !hit; i++) {
          const v = F.bend(st, st.pol, x, y, vx, vy, 4.8);
          if (v) { bent += Math.abs(Math.atan2(vx * v[1] - vy * v[0], vx * v[0] + vy * v[1])); vx = v[0]; vy = v[1]; }
          x += vx; y += vy;
          if (S.solidPx(sim, x, y) || Math.hypot(x - b.x, y - b.y) < 50) break;
          if (Math.hypot(x - cab.x, y - cab.y) < cab.r + 2) hit = { bent, front: Math.acos(Math.max(-1, Math.min(1, -(vx * cab.nx + vy * cab.ny) / 4.8))) };
        }
        if (hit && hit.bent > 0.6 && hit.front > cab.arc + 0.05) return { x: px(cx), y: px(cy), a };
      }
    }
    return null;
  })();
  ok(!!curved, 'a curved route into the capacitor exists from the floor');
  if (curved) {
    if (b.st === 'catch') until(sim, () => b.st === 'flip', 300);
    b.k = 0;
    sim.shells = [];
    const hp0 = b.hp, cs = shoot(sim, curved.x, curved.y, curved.a, { ric: 0 });
    step(sim, 90);
    ok(b.hp === hp0 - 1 && cs.fdBent > 0.35 && cs.bounces === 0, `a shell bent by the room's plate into the capacitor counts (hp ${hp0} -> ${b.hp}, bent ${cs.fdBent && cs.fdBent.toFixed(2)})`);
  }
  // break barrier 2: a Rattler is called in
  b.hp = 1; b.taken = 0; if (!F.capOpen(b)) until(sim, () => F.capOpen(b), 400);
  const o6 = []; const hs = shoot(sim, cab.x - 40, cab.y + 2, 0, { ric: 0 }); hs.bounces = 1;
  for (let i = 0; i < 20; i++) { step(sim, 1); o6.push(...sim.events); }
  ok(o6.some((e) => e.type === 'expBossBreak' && e.phase === 2) && sim.tanks.some((t) => t.type === 'rattler' && t.alive) && !sim.shells.some((s) => s.fdOrb), 'barrier 2 breaks: the orbit drops, a Rattler is called in');
  for (const t of sim.tanks) if (t.type === 'rattler') t.alive = false;
  const blocks0 = st.blocks.size, o7 = [];
  p.x = px(10); p.y = px(12);
  ok(until(sim, () => { o7.push(...sim.events); return b.phase === 3 && b.st === 'salvo' && b.throws.length > 0; }, 300) && b.mode === 'storm' && b.hp === 6, 'barrier 3: the scrap storm');

  // barrier 3: blocks ripped from the arena land on telegraphed circles; the core opens while it reloads
  const rip = o7.find((e) => e.type === 'expFoundryRip');
  ok(rip && rip.cx >= 0 && sim.grid[rip.cy][rip.cx] === TT.FLOOR && st.blocks.size === blocks0 - 1, 'a card block is ripped out of the floor plan');
  ok(b.throws.length >= 1 && Math.hypot(b.throws[0].tx - p.x, b.throws[0].ty - p.y) < 60 && E.danger(sim, b.throws[0].tx, b.throws[0].ty, 14, 0), 'its impact circle is marked near the player and is danger');
  const tgt = b.throws[0], victim = S.addTank(sim, 'twin', tgt.tx, tgt.ty, 'e'); victim.frozen = true; victim.grace = 999;
  ok(E.reach(sim, tgt.tx, tgt.ty, 12, 'air', BZ.liftT + BZ.flyT) && !E.reach(sim, tgt.tx, tgt.ty, 12, 'under', 0), 'a landing block reaches a flying form, not a submerged one');
  const o8 = evs(sim, BZ.liftT + BZ.flyT);
  ok(o8.some((e) => e.type === 'expFoundryLand') && !victim.alive, 'it lands and crushes what is under the circle');
  ok(until(sim, () => b.st === 'reload', 400) && E.bossPoints(sim).length === 1 && E.bossPoints(sim)[0].id === 3, 'the core opens while it reloads');
  const hc = F.headAt(b); shoot(sim, hc.x, hc.y + 90, -Math.PI / 2, { ric: 0 }); step(sim, 25);
  ok(b.hp === 5, `a shell into the open core (hp ${b.hp})`);
  // the last barrier: the head drops, the gantry folds, the run is won
  b.hp = 1; b.taken = 0;
  const o9 = [];
  shoot(sim, hc.x, hc.y + 90, -Math.PI / 2, { ric: 0 });
  for (let i = 0; i < 30; i++) { step(sim, 1); o9.push(...sim.events); }
  ok(b.state === 'dying' && o9.some((e) => e.type === 'expFoundryDown') && ex.state === 'play', 'the last barrier: the Lodestone goes down');
  const o10 = []; for (let i = 0; i < 260; i++) { step(sim, 1); o10.push(...sim.events); }
  ok(['expFoundryDrop', 'expFoundryFold', 'expComplete'].every((t2) => o10.some((e) => e.type === t2)) && b.state === 'dead' && ex.state === 'complete' && sim.status === 'won', `head drops, gantry folds, won: ${ex.state}`);
}
{
  // the body, reach, the forms' control effects
  const sim = bossRoom(), b = sim.exp.boss; toFight(sim);
  ok(E.under(sim, 22, 1) && E.under(sim, 24, 4) && E.under(sim, 10, 1) && !E.under(sim, 10, 8), 'the cab, its column and the crusher stop burrowed and submerged forms');
  until(sim, () => b.st === 'pull', 400);
  ok(E.reach(sim, b.x, b.y + 40, 10, 'air', 0) && !E.reach(sim, b.x, b.y + 200, 10, 'air', 0), 'the pulling head\'s arc reaches a flying form close to it');
  const sv = b.sv; E.bossAffect(sim, 'grapple', { x: b.x + 10, y: b.y }); ok(b.sv !== sv, 'the grapple swings the head');
  E.bossAffect(sim, 'stun', { x: b.x, y: b.y, r: 100 }); ok(b.stun === 60 && !F.pulling(b), 'the Bellow stuns it (the pull lets go)');
  E.bossAffect(sim, 'pull', { x: b.x - 50, y: b.y, r: 100 }); ok(fired['boss.affect'] >= 3, 'the Sinkhole tugs it');
  const pen = new Float64Array(COLS * ROWS); b.stun = 0; E.addPenalty(sim, pen);
  ok(pen[Math.floor((b.y + 80) / CELL) * COLS + Math.floor(b.x / CELL)] >= 25, 'penalty under the pull');
  // a hovering Lumen over the crusher during the pull is ground in
  const s2 = bossRoom({ mode: 'director', invulnerable: false }), b2 = s2.exp.boss, p2 = s2.player; toFight(s2);
  until(s2, () => b2.st === 'pull', 400);
  p2.hover = true; p2.x = b2.x + 40; p2.y = px(2);
  const o = evs(s2, 4);
  ok(o.some((e) => e.type === 'expFoundryCrush') || !p2.alive || p2.hp < 1, 'a hovering body over the crusher under the pull takes a hit');
  p2.hover = false;
}
// every form and the plain tank hurt it through strike()
{
  const step0 = BOSS.step, cap0 = BZ.cap;
  BOSS.step = (sim, b) => { b.mode = 'storm'; b.st = 'reload'; b.k = 20; b.taken = 0; const h = F.headAt(b); b.x = h.x; b.y = h.y; };
  BZ.cap = 1e9;
  const plan = [['fire', { fire: true }], ['primary', { primary: 'tap' }], ['secondary', { secondary: 'tap', secondaryHeld: true }], ['space', { space: 'tap', spaceHeld: 'half' }], ['shift', { shift: 'tap', mine: 'tap' }], ['burst', { fire: 'half' }]];
  const want = { tank: ['shell'], colossus: ['blast', 'power'], lumen: ['beam'], wyrm: ['power'], behemoth: ['beam'], dragon: ['power'] };
  const hurt0 = BOSS.hurt;
  for (const form of Object.keys(want)) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, p = sim.player;
    b.state = 'fight'; b.hp = b.max = 1e6; const hits = {};
    BOSS.hurt = function (s, bb, pt, dmg, kind) { hits[kind] = (hits[kind] || 0) + 1; return hurt0.call(this, s, bb, pt, dmg, kind); };
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    const tx = BZ.rest, ty = BZ.railY + BZ.L;
    for (const [, keys] of plan) {
      p.x = tx - 60; p.y = ty + 110;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: tx, ay: ty, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    BOSS.hurt = hurt0;
    ok(p.form === form && want[form].every((k) => hits[k] > 0), `${form}: hurt the open core with ${JSON.stringify(hits)}, expected ${want[form]}`);
  }
  BOSS.step = step0; BZ.cap = cap0;
}
// the cap per opening: no form can empty a barrier in one window
{
  const sim = bossRoom({ mode: 'director' }), b = sim.exp.boss; toFight(sim);
  until(sim, () => b.st === 'hot', 600);
  let n = 0; for (let i = 0; i < 6; i++) n += E.strikeAt(sim, b.x, b.y - 30, 90, 'blast');
  ok(n === 2 && b.hp === 4, `six blasts in one opening take ${n} (cap ${BZ.cap})`);
}
say('three barriers with their mechanics, weak points, cap, transitions, the defeat; every form; reach, body, affect');

// ---------------------------------------------------------------- 7. a scripted plain tank clears the expedition
section('7. scripted run');
// a shell from (x, y) at angle a: the field, the head's pull, walls (one bounce); returns what it reaches first
function trace(sim, x, y, a, target) {
  const st = sim.exp.foundry, b = sim.exp.boss && sim.exp.boss.state === 'fight' ? sim.exp.boss : null, sp = 4.8;
  let vx = Math.cos(a) * sp, vy = Math.sin(a) * sp, ric = 1, bent = 0, bounces = 0;
  x += Math.cos(a) * 21; y += Math.sin(a) * 21;
  for (let i = 0; i < 200; i++) {
    const v = F.bend(st, st.pol, x, y, vx, vy, sp);
    if (v) { bent += Math.abs(Math.atan2(vx * v[1] - vy * v[0], vx * v[0] + vy * v[1])); vx = v[0]; vy = v[1]; }
    if (b) { const v2 = F.headBend(sim, b, x, y, vx, vy, sp); if (v2 === 'eat') return false; if (v2) { vx = v2[0]; vy = v2[1]; } }
    for (let k = 0; k < 2; k++) {
      const nx = x + vx / 2, ny = y + vy / 2;
      if (S.solidPx(sim, nx, ny)) {
        if (ric-- <= 0) return false;
        bounces++;
        const sx = S.solidPx(sim, nx, y), sy = S.solidPx(sim, x, ny);
        if (sx && !sy) vx = -vx; else if (sy && !sx) vy = -vy; else { vx = -vx; vy = -vy; }
        continue;
      }
      x = nx; y = ny;
      if (target(x, y, vx, vy, bent, bounces)) return true;
      if (b && b.mode === 'rev' && Math.hypot(x - b.x, y - b.y) < BZ.headR + 40) return false;
    }
  }
  return false;
}
function makeBot() {
  const m = { path: [], goal: null, ri: -1, through: false, sol: null, solT: 0, vant: 0, vantT: 0 };
  const VANT = [[13, 6], [18, 6], [8, 6], [20, 9], [15, 9], [17, 4], [11, 11], [19, 12]];
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, inp = { mx: 0, my: 0 };
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; m.sol = null; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.bossBody);
    const b = ex.boss, rm = ex.room;
    let goal = null;
    // aim: search the angle whose bent path reaches a target
    if (--m.solT <= 0) {
      m.solT = 5; m.sol = null;
      const pts = b ? E.bossPoints(sim) : [];
      const tests = pts.map((pt) => (x, y, vx, vy, bent, bounces) => {
        if (M.ptDist(pt, x, y) >= 2) return false;
        if (pt.id !== 2) return true;
        const front = Math.acos(Math.max(-1, Math.min(1, -(vx * BZ.cab.nx + vy * BZ.cab.ny) / (Math.hypot(vx, vy) || 1))));
        return front > BZ.cab.arc + 0.05 && (bounces > 0 || bent > BZ.cab.bent + 0.1);
      });
      for (const f of foes.slice().sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y)).slice(0, 2)) tests.push((x, y) => Math.hypot(x - f.x, y - f.y) < f.r + 2);
      for (const test of tests) {
        for (let d = 0; d < 180 && m.sol == null; d++) { const a = d * TAU2; if (trace(sim, p.x, p.y, a, test)) m.sol = a; }
        if (m.sol != null) break;
      }
    }
    if (b && b.state === 'fight') {
      const h = F.headAt(b);
      // keep out of the pull; otherwise go to a vantage point, a new one every few seconds
      if (b.mode === 'drag' && (b.st === 'charge' || b.st === 'pull') && Math.hypot(p.x - h.x, p.y - h.y) < BZ.zoneR + 20) goal = [Math.max(1, Math.min(24, Math.floor(p.x / CELL))), 13];
      else {
        if (m.sol == null && --m.vantT <= 0) { m.vant = (m.vant + 1) % VANT.length; m.vantT = 150; }
        if (m.sol == null) goal = VANT[m.vant];
      }
    }
    if (!b && foes.length && m.sol == null) {
      const f = foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y))[0];
      if (ex.shut || Math.hypot(f.x - p.x, f.y - p.y) < 500) goal = [Math.min(COLS - 2, Math.max(1, Math.floor(f.x / CELL))), Math.min(ROWS - 2, Math.max(1, Math.floor(f.y / CELL)))];
    }
    if (!goal && !b && rm.exit && !(ex.shut && ex.shut.state === 'closed')) {
      const cs = E.openingCells(rm.exit.side, rm.exit.at, rm.exit.n), c = cs[cs.length >> 1], dv = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] }[rm.exit.side];
      goal = [Math.min(COLS - 2, Math.max(1, c[0])), Math.min(ROWS - 2, Math.max(1, c[1]))];
      if (Math.hypot(p.x - px(goal[0]), p.y - px(goal[1])) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; return inp; }
    }
    if (goal) {
      if (!m.goal || m.goal[0] !== goal[0] || m.goal[1] !== goal[1] || ex.ticks % 12 === 0) { m.goal = goal; m.path = RY.AI.astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), goal[0], goal[1]); }
      while (m.path.length > 1 && Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 16) m.path.shift();
      const w = m.path[0];
      if (w && Math.hypot(w.x - p.x, w.y - p.y) > 6) { const dx = w.x - p.x, dy = w.y - p.y, l = Math.hypot(dx, dy); inp.mx = dx / l; inp.my = dy / l; }
    }
    if (m.sol != null) { inp.ax = p.x + Math.cos(m.sol) * 200; inp.ay = p.y + Math.sin(m.sol) * 200; inp.fire = true; }
    return inp;
  };
}
const TAU2 = Math.PI * 2 / 180;
{
  const sim = mk({ seed: 31, invulnerable: true }), bot = makeBot(), ticks = [];
  let rt = 0, last = 0, fail = '';
  for (let t = 0; t < 60000 && sim.exp.state === 'play'; t++) {
    E.update(sim, bot(sim)); rt++;
    if (sim.exp.ri !== last) { ticks.push(rt); last = sim.exp.ri; rt = 0; }
    if (rt > (sim.exp.ri === 4 ? 30000 : 6000)) { fail = `stuck in room ${sim.exp.ri + 1}`; break; }
  }
  say(`plain tank: ${fail || sim.exp.state}; room ticks ${ticks.join('/')} boss ${rt}`);
  ok(!fail && sim.exp.state === 'complete' && sim.status === 'won', `a scripted plain tank clears all five rooms and the Lodestone (${fail || sim.exp.state})`);
  ok(rt / 60 >= 60 && rt / 60 <= 300, `the boss fight lasts ${(rt / 60).toFixed(0)} s for the bot`);
}
say('the plain tank, with the bent-path aim search, clears the expedition');

// ---------------------------------------------------------------- 8. co-op round trip
section('8. co-op');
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
  host.setMode('exp'); host.choose(ei()); run(600);
  host.invulnerable = true; host.startRun(); confirm = true;
  ok(run(6000, () => host.phase === 'play' && guest.phase === 'play'), 'co-op run started');
  const hx = () => host.sim.exp, gx = () => guest.mirror.exp;
  ok(gx().foundry && gx().foundry.plates.length === hx().foundry.plates.length, 'the mirror builds the plates');
  ok(run(9000, () => hx().foundry.flips >= 4 && gx().foundry.flips === hx().foundry.flips && gx().foundry.pol.join() === hx().foundry.pol.join()), `polarity on the guest: host ${hx().foundry.pol} guest ${gx().foundry.pol}`);
  run(600);
  ok(seen.some((e) => e.type === 'expFoundryPole'), 'mod events reach the guest');
  // walk the rooms: clear and step through each exit
  for (let r = 0; r < 4; r++) {
    for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(host.sim, t, 99);
    run(800);
    const ext = hx().room.exit, mid = (ext.at + ext.n / 2) * CELL;
    const pt = ext.side === 'R' ? { x: W + 6, y: mid } : ext.side === 'B' ? { x: mid, y: H + 6 } : ext.side === 'L' ? { x: -6, y: mid } : { x: mid, y: -6 };
    Object.assign(host.sim.players[0], pt);
    ok(run(3000, () => hx().ri === r + 1 && guest.xr.ri === r + 1 && !guest.slideT), `both into room ${r + 2}`);
  }
  // the switch room was crossed; now the boss
  run(4000, () => hx().boss.state === 'fight' && gx().boss && gx().boss.state === 'fight');
  ok(gx().boss.mod === 'foundry' && gx().boss.state === 'fight', `boss on the guest: ${gx().boss && gx().boss.state}`);
  run(12000, () => hx().boss.st === 'pull' && gx().boss.st === 'pull');
  ok(gx().boss.st === 'pull' && Math.abs(gx().boss.hx - hx().boss.hx) < 40, `boss pack/unpack: ${gx().boss.st} at ${gx().boss.hx.toFixed(0)} / ${hx().boss.hx.toFixed(0)}`);
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '')); };
  // between ticks, so the events this raises are handed to the host's outbox the way a step would
  const breakIt = () => { const b = hx().boss, n0 = host.sim.events.length; if (b.state === 'fight' && !(b.trans > 0)) E.hurtBoss(host.sim, b, b.hp, null); host.emitEvents(host.sim.events.slice(n0)); };
  breakIt();
  ok(run(4000, () => gx().boss.phase === 2 && gx().boss.mode === 'rev' && gx().boss.trans === 0) && gs.has('1t'), `guest phase 2: ${[...gs]}`);
  ok(run(5000, () => gx().foundry.bossPol === hx().foundry.bossPol && hx().foundry.bossPol === 1), 'the boss plates flip on the guest too');
  breakIt();
  ok(run(5000, () => gx().boss.phase === 3 && gx().boss.trans === 0) && gs.has('2t'), `guest phase 3: ${[...gs]}`);
  ok(run(5000, () => seen.some((e) => e.type === 'expFoundryRip' && e.cx >= 0)), 'a rip reaches the guest');
  const rip = seen.find((e) => e.type === 'expFoundryRip' && e.cx >= 0);
  ok(rip && guest.mirror.grid[rip.cy][rip.cx] === TT.FLOOR && !gx().foundry.blocks.has(rip.cy * COLS + rip.cx), 'the guest grid loses the ripped block (apply)');
  ok(run(3000, () => gx().boss.throws.length > 0), 'thrown blocks are drawn on the guest');
  breakIt();
  ok(run(9000, () => host.phase === 'victory' && guest.phase === 'victory'), `won on both sides: ${host.phase} ${guest.phase}`);
  run(1000);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Lodestone' && res.rooms === 5, `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName, rooms: res.rooms })}`);
  const miss = ['expBossBreak', 'expBossPhase', 'expFoundryDown', 'expFoundryDrop'].filter((t) => !seen.some((e) => e.type === t));
  ok(!miss.length, `boss events reached the guest (missing: ${miss})`);
}
say('plates, polarity, boss state, the rip and the end reach the guest');

// ---------------------------------------------------------------- 9. coverage
section('9. coverage');
{
  const never = Object.keys(fired).filter((k) => !fired[k]);
  ok(never.length === 0, `never called: ${never}`);
  say(`${Object.keys(fired).length} hooks and layers called`);
}

console.log(failures ? `\nEXP FOUNDRY FAILED (${failures} of ${checks} checks)` : `\nEXP FOUNDRY PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
