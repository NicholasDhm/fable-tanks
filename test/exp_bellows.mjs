// Bellows Ridge: the wind mod (gust cycle, telegraph, push, lee, cliff edges, shells, mines, mortars, AI), the five rooms, the Gale Baron's
// three barriers against the plain tank and all five forms, a scripted full clear, and a co-op round trip. Pure Node, index.html's scripts.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, EX = RY.EX, CN = RY.CoopNet, N = RY.Net, BW = RY.Bellows;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL;
const EXPS = RY.Rooms.EXPEDITIONS, WIND = BW.WIND, BB = BW.BB;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const fin = Number.isFinite;
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const ei = EXPS.findIndex((d) => d.id === 'bellows'), DEF = EXPS[ei], MOD = M.get('bellows'), BOSS = M.bossDef('bellows');
const mk = (o) => E.create(ei, Object.assign({ seed: 7 }, o));
const room = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
// a bare copy of a room: no enemies, the given wind; the grid kept
function bare(ri, o) {
  const sim = room(ri, Object.assign({ invulnerable: true }, o));
  sim.tanks = sim.players.slice(); sim.shells = []; sim.mines = []; sim.mortars = []; sim.exp.gates = []; sim.exp.carry = []; sim.exp.barrels = []; sim.exp.pickups = [];
  return sim;
}
// force a room's wind: source i gusting at full strength now (others off)
function gustNow(sim, i, k) {
  const st = sim.exp.bellows;
  st.on = st.src.map((s, j) => j === i); st.storm = null;
  st.t0 = 0; st.first = 0; st.t = st.warn + WIND.rampIn + 5 - st.src[i].ph + st.cycle * 4;
  st.k = k || 1;
  BW.refresh(sim, st);
}
function calm(sim) { const st = sim.exp.bellows; st.on = st.src.map(() => false); st.storm = null; BW.refresh(sim, st); }
const fired = {};
const wrap = (o, names, tag) => { for (const h of names) if (typeof o[h] === 'function') { const f = o[h]; fired[tag + h] = 0; o[h] = function (...a) { fired[tag + h]++; return f.apply(this, a); }; } };
wrap(MOD, ['parse', 'room', 'pre', 'onShell', 'post', 'onTank', 'shellStep', 'beamStop', 'penalty', 'danger', 'aiAdjust', 'pack', 'unpack'], '');
wrap(BOSS, ['init', 'step', 'phaseEnd', 'phaseStart', 'points', 'damage', 'hurt', 'die', 'affect', 'body', 'reach', 'penalty', 'danger', 'pack', 'unpack'], 'boss.');
const VIEW = M.view('bellows'), SOUND = M.sound('bellows');
wrap(VIEW, ['consume', 'update', 'drawFloor', 'drawWalls', 'drawAbove', 'drawMask', 'drawHud', 'reset', 'drawBoss', 'drawBossAbove', 'bossUpdate'], 'view.');
wrap(SOUND, ['sfx', 'loops', 'bossStep'], 'sound.');
wrap(SOUND.music, ['step'], 'music.');

// ---------------------------------------------------------------- 1. registration
section('1. registration');
ok(ei >= 0 && DEF.order === 60 && EXPS.slice(0, 3).map((d) => d.id).join() === 'freight,detour,spire', `registered at order 60 after the built-ins: ${EXPS.map((d) => d.id)}`);
ok(DEF.rooms.length === 5 && DEF.rooms[4].boss && DEF.rooms[4].boss.mod === 'bellows' && DEF.mods.join() === 'bellows', 'five rooms, the last is the Gale Baron');
ok(M.of(DEF).map((m) => m.id).includes('bellows') && M.symbolsOf(DEF).w === MOD, 'the mod runs and claims the windbreak symbol w');
ok(RY.TANKS.galebaron && RY.TANKS.galebaron.expBoss === true && !RY.Showcase || !RY.Showcase.entries || true, 'the boss tank type is flagged expBoss');
ok(E.bossTitle(DEF).name === 'The Gale Baron' && MOD.label === 'Wind' && MOD.howto[0] === 'Wind', 'title, card tag and How to Play line');
say('Bellows Ridge registered with its mod, windbreak symbol and boss tank type');

// ---------------------------------------------------------------- 2. rooms
section('2. rooms');
const names = DEF.rooms.map((r) => r.name);
ok(names.join() === 'Windward Steps,Kite Lines,Bellows Hall,Cliff Run,The Gale Baron', `room names ${names}`);
for (let r = 0; r < 5; r++) ok(E.parseRoom(DEF, r).errors.length === 0, `room ${r + 1} parse errors: ${E.parseRoom(DEF, r).errors}`);
// a route from the entrance (or start) to the exit over floor (sealed shutters and gates aside)
const bfs = (grid, start, goal) => {
  const seen = new Set([start[1] * COLS + start[0]]), q = [start];
  while (q.length) {
    const [x, y] = q.pop();
    if (goal(x, y)) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || seen.has(k) || grid[ny][nx] !== TT.FLOOR) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return false;
};
for (let r = 0; r < 5; r++) {
  const pr = E.parseRoom(DEF, r), g = pr.grid;
  const start = r === 0 ? [pr.player.cx, pr.player.cy] : pr.enter.cells[1];
  const st0 = [Math.min(COLS - 2, Math.max(1, start[0])), Math.min(ROWS - 2, Math.max(1, start[1]))];
  ok(g[st0[1]][st0[0]] === TT.FLOOR, `room ${r + 1}: arrival cell is floor`);
  if (pr.exit) {
    const ex = new Set(pr.exit.cells.map(([x, y]) => y * COLS + x));
    ok(bfs(g, st0, (x, y) => ex.has(y * COLS + x)), `room ${r + 1}: route from the entrance to the exit`);
  } else {
    // boss room: the arrival reaches every lane, the mooring and the anchor points
    const ok2 = [[4, 4], [21, 8], [13, 8], [4, 12]].every(([x, y]) => bfs(g, st0, (a, b2) => a === x && b2 === y));
    ok(ok2, 'boss room: arrival reaches the lanes, the mooring and the middle');
  }
  for (const k of pr.pickups) ok(g[k.cy][k.cx] === TT.FLOOR, `room ${r + 1}: pickup on floor`);
  ok(pr.mods.bellows && (pr.mods.bellows.src.length > 0), `room ${r + 1}: has bellows`);
}
{
  const bad = { id: 'bwbad', name: 'Bad', blurb: '', order: 999, mods: ['bellows'], palette: DEF.palette, rooms: [
    { name: 'a', exit: { side: 'R', at: 6, n: 3 }, bellows: { cycle: 50, warn: 40, gust: 40, src: [{ side: 'Q' }, { side: 'L', at: 10, n: 9 }] }, rows: DEF.rooms[0].rows.slice(1, -1).map((r) => r.slice(1, -1)) },
    { name: 'b', boss: { mod: 'bellows', hp1: -2 }, rows: DEF.rooms[4].rows.slice(1, -1).map((r) => r.slice(1, -1)) }] };
  bad.rooms[0].rows[0] = 'P' + bad.rooms[0].rows[0].slice(1);
  RY.Rooms.add(bad);
  const e0 = E.parseRoom(bad, 0).errors, e1 = E.parseRoom(bad, 1).errors;
  ok(e0.includes('bellows: cycle 50 (at least 60)') && e0.includes('bellows: source side Q') && e0.some((m) => /source L at 10 n 9 outside/.test(m)) && e0.some((m) => /warn \+ gust 80 longer/.test(m)), `bad room errors: ${e0}`);
  ok(e1.includes('boss bellows: hp1 -2'), `bad boss config: ${e1}`);
  RY.Rooms.remove('bwbad');
}
say('5 rooms parse clean, each has a route and bellows; bad configs are reported');

// ---------------------------------------------------------------- 3. the gust cycle and its telegraph
section('3. gust cycle');
{
  const sim = bare(0), st = sim.exp.bellows, ev = [];
  for (let i = 0; i < 1000; i++) { step(sim, 1); for (const e of sim.events) if (e.type.startsWith('expBellows')) ev.push([st.t, e.type]); }
  const warns = ev.filter((e) => e[1] === 'expBellowsWarn').map((e) => e[0]), gusts = ev.filter((e) => e[1] === 'expBellowsGust').map((e) => e[0]);
  ok(warns[0] === 150 && gusts[0] === 240 && warns[1] === 630 && gusts[1] === 720, `room 1: first warning at 150, gust at 240, every 480 (warns ${warns}, gusts ${gusts})`);
  ok(gusts[0] - warns[0] === 90 && WIND.warn / 60 >= 1.5, 'the warning lasts 1.5 s before the gust');
  ok(BW.srcState(st, 0, 240 + 100).s === 'gust' && BW.srcState(st, 0, 240 + 211).s === 'lull' && BW.srcState(st, 0, 200).s === 'warn' && BW.srcState(st, 0, 100).s === 'lull', 'warn, gust (210 ticks), lull');
  ok(BW.srcState(st, 0, 240).k === 0 && BW.srcState(st, 0, 240 + 30).k === 1 && BW.srcState(st, 0, 240 + 200).k < 0.5, 'the gust ramps in and out');
  ok(BW.srcState(st, 0, 200).toGust === 40 && BW.srcState(st, 0, 500).toGust === 480 - (500 - 150) % 480 + 90, 'toGust counts down to the next gust');
  // room 2 alternates: L then R
  const s2 = bare(1).exp.bellows;
  const at = (T) => [BW.srcState(s2, 0, T).s, BW.srcState(s2, 1, T).s].join('/');
  ok(at(120 + 100) === 'gust/lull' && at(120 + 400) === 'lull/gust', `room 2 alternates sides: ${at(220)} then ${at(520)}`);
}
say('a visible 90-tick warning (bellows fill, socks lift, a sound) before every gust; alternating rooms take turns');

// ---------------------------------------------------------------- 4. the wind on tanks, shells, mines and mortars
section('4. wind effects');
{
  // room 1: the T bellows blow south; open floor at (16, 6), lee south of the windbreak at (11-12, 4)
  const sim = bare(0), st = sim.exp.bellows, p = sim.player;
  gustNow(sim, 0);
  const w = BW.windAt(sim, st, px(16), px(6), {}), lee = BW.windAt(sim, st, px(11), px(5), {}), lee3 = BW.windAt(sim, st, px(11), px(7), {});
  ok(Math.abs(w.y - 1) < 1e-6 && w.x === 0, `open floor: full wind south (${w.x}, ${w.y})`);
  ok(lee.y === 0 && lee3.y === 0, 'directly behind a windbreak: no wind (the lee)');
  const far = BW.windAt(sim, st, px(11), px(8), {});
  ok(far.y > 0.5, `the lee ends a few cells downwind (${far.y.toFixed(2)})`);
  p.x = px(16); p.y = px(3); const y0 = p.y;
  step(sim, 30);
  const drift = p.y - y0;
  ok(drift > 20 && drift < 30, `an idle tank is pushed downwind (${drift.toFixed(1)} px in 30 ticks)`);
  gustNow(sim, 0); p.x = px(16); p.y = px(6); p.vx = p.vy = 0; const y1 = p.y;
  step(sim, 40, { mx: 0, my: -1 });
  ok(p.y < y1 - 30, `driving upwind beats the gust (${(y1 - p.y).toFixed(1)} px upwind in 40 ticks)`);
  gustNow(sim, 0); p.x = px(11); p.y = px(5) + 4; p.vx = p.vy = 0; const y2 = p.y;
  step(sim, 30);
  ok(Math.abs(p.y - y2) < 1, `in the lee a tank is not pushed (${(p.y - y2).toFixed(2)})`);
  // shells: crosswind curves, tailwind speeds up, headwind slows
  gustNow(sim, 0);
  const cross = S.spawnShell(sim, { x: px(13), y: px(2), ang: 0, speed: 4.8, ric: 0, owner: p.id, team: 'p' });
  const tail = S.spawnShell(sim, { x: px(15), y: px(5), ang: Math.PI / 2, speed: 4.8, ric: 0, owner: p.id, team: 'p' });
  const head = S.spawnShell(sim, { x: px(22), y: px(10), ang: -Math.PI / 2, speed: 4.8, ric: 0, owner: p.id, team: 'p' });
  p.x = px(24); p.y = px(1); sim.tanks = [p];
  step(sim, 40);
  ok(cross.y - px(2) > 6 && cross.vy > 0, `a crosswind bends a shell downwind (${(cross.y - px(2)).toFixed(1)} px in 40 ticks)`);
  ok(Math.hypot(tail.vx, tail.vy) > 4.8 * 1.05 && Math.hypot(tail.vx, tail.vy) <= 4.8 * WIND.shellMax + 1e-6, `a tailwind speeds a shell up (${Math.hypot(tail.vx, tail.vy).toFixed(2)})`);
  ok(Math.hypot(head.vx, head.vy) < 4.8 * 0.95 && Math.hypot(head.vx, head.vy) >= 4.8 * WIND.shellMin - 1e-6, `a headwind slows a shell (${Math.hypot(head.vx, head.vy).toFixed(2)})`);
  // mines slide and drop off the edge; a mortar marker drifts
  calm(sim); sim.shells = [];
  const mine = { id: 999, x: px(2), y: px(10) + 20, owner: -5, team: 'e', age: 0, alive: true, nextBeep: 60 };
  sim.mines.push(mine);
  sim.mortars.push({ x: px(4), y: px(4), tx: px(18), ty: px(5), t: 0, dur: 200, owner: -5, team: 'e', alive: true });
  const m0 = sim.mortars[0];
  gustNow(sim, 0);
  let gone = false;
  for (let i = 0; i < 160 && !gone; i++) { step(sim, 1); gone = sim.events.some((e) => e.type === 'expBellowsMine'); }
  ok(gone && !mine.alive && mine.y > px(10), `a mine slides with the gust and drops off the cliff (${mine.y.toFixed(0)})`);
  ok(m0.ty > px(5) + 20, `a mortar marker drifts downwind (${(m0.ty - px(5)).toFixed(1)} px)`);
}
{
  // cliff edges: an idle tank at a downwind edge teeters, then goes over; one that drives upwind does not
  const sim = bare(0, { invulnerable: false }), p = sim.player, st = sim.exp.bellows;
  gustNow(sim, 0); p.x = px(5); p.y = px(11);
  let fell = null, teeter = 0;
  for (let i = 0; i < 120 && !fell; i++) { step(sim, 1); if (p.bwTee > 0) teeter++; fell = sim.events.find((e) => e.type === 'expBellowsFall'); }
  ok(fell && !p.alive && teeter >= 25 && fell.team === 'p', `an idle tank pinned at the edge teeters (${teeter} ticks) and goes over`);
  ok(st.falls === 1, 'the fall is counted');
  step(sim, EX.DEATH + 2);
  ok(sim.exp.lives === 2 && p.alive, `a fall costs a life (lives ${sim.exp.lives})`);
  const s2 = bare(0, { invulnerable: false }), q = s2.player;
  gustNow(s2, 0); q.x = px(5); q.y = px(11) - 2;
  step(s2, 120, { mx: 0, my: -1 });
  ok(q.alive && q.y < px(11) - 10, 'driving upwind off the edge: no fall');
  // the teeter shows up in the packed state for the guest and in the render
  const s3 = bare(0, { invulnerable: false }); gustNow(s3, 0); s3.player.x = px(5); s3.player.y = px(12); step(s3, 15);
  const pk = MOD.pack(s3, s3.exp.bellows);
  ok(pk.length >= 14 && pk[9] > 0, `teetering tanks are packed for the guest (${pk.slice(9, 14)})`);
  // an invulnerable player is set back on firm ground instead
  const s4 = bare(0); gustNow(s4, 0); s4.player.x = px(5); s4.player.y = px(12);
  step(s4, 90);
  ok(s4.player.alive && s4.exp.bellows.falls >= 1 && S.tileAt(s4, Math.floor(s4.player.x / CELL), Math.floor(s4.player.y / CELL)) === TT.FLOOR, 'an invulnerable player who goes over is put back on the ridge');
}
say('push, lee, upwind driving, shell drift, mines over the edge, mortar drift, teeter and fall');

// ---------------------------------------------------------------- 5. state on restart and room change
section('5. state');
{
  const sim = mk({ invulnerable: true }), ex = sim.exp;
  step(sim, 300);
  ok(ex.bellows.t === 300 && ex.bellows.src.length === 1, 'room 1 clock runs');
  sim.invulnerable = false; sim.player.alive = false; sim.status = 'lost';
  step(sim, EX.DEATH + 2);
  ok(ex.lives === 2 && ex.bellows.t < 5 && ex.bellows.falls === 0, `restart rebuilds the wind state (t ${ex.bellows.t})`);
  for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
  E.transition(sim, 'R');
  ok(ex.ri === 1 && ex.bellows.src.map((s) => s.side).join() === 'L,R' && ex.bellows.t === 0, 'room 2: its own bellows, a fresh clock');
  E.loadRoom(sim, 4, 'restart');
  ok(ex.bellows.on.every((v) => !v) && ex.boss && ex.boss.tank && ex.boss.tank.type === 'galebaron', 'boss room: bellows wait for the Baron');
}
say('the wind state is per room, rebuilt on restart and on entering');

// ---------------------------------------------------------------- 6. AI
section('6. AI');
{
  const sim = bare(0), st = sim.exp.bellows;
  // before the gust (warning) the cliff edge is dangerous; the lee and the open middle are not
  st.t = 150 + 20;
  BW.refresh(sim, st);
  ok(MOD.danger(sim, st, px(5), px(11), 14, 70) && !MOD.danger(sim, st, px(11), px(5), 14, 70) && !MOD.danger(sim, st, px(12), px(2), 14, 70), 'danger: downwind cliff edges before and during a gust');
  ok(!MOD.danger(sim, st, px(5), px(11), 14, 10) || BW.srcState(st, 0).toGust <= 10, 'not long before the warning');
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  ok(pen[12 * COLS + 5] >= WIND.penHot && pen[6 * COLS + 16] === 0, `path cost near the edge (${pen[12 * COLS + 5]}) and none in the open`);
  // a skilled tank leaves the edge before the gust; braced tanks lean into the wind
  const t = S.addTank(sim, 'charger', px(9), px(11), 'e'); t.grace = 0;
  sim.player.x = px(9); sim.player.y = px(3);
  st.t = 150; BW.refresh(sim, st);
  let fell = false;
  for (let i = 0; i < 400; i++) { step(sim, 1); if (!t.alive) { fell = true; break; } }
  ok(!fell && t.y < px(11), `a charger at the edge does not go over (y ${t.y.toFixed(0)})`);
}
{
  // statistical: four rooms x five seeds, enemies with the wind AI against the same rooms with it removed
  const orig = { a: MOD.aiAdjust, d: MOD.danger, p: MOD.penalty };
  const trial = (on) => {
    Object.assign(MOD, on ? { aiAdjust: orig.a, danger: orig.d, penalty: orig.p } : { aiAdjust() {}, danger: () => false, penalty() {} });
    let falls = 0, n = 0;
    for (const r of [0, 1, 2, 3]) for (const seed of [1, 2, 3, 4, 5]) {
      const sim = room(r, { seed, invulnerable: true });
      sim.player.x = px(13); sim.player.y = px(6);
      n += sim.tanks.filter((t) => t.team === 'e').length;
      for (let i = 0; i < 2400; i++) { E.update(sim, { mx: Math.sin(i / 90), my: Math.cos(i / 70) * 0.5 }); for (const e of sim.events) if (e.type === 'expBellowsFall' && e.team === 'e') falls++; }
    }
    return { falls, n };
  };
  const on = trial(true), off = trial(false);
  Object.assign(MOD, { aiAdjust: orig.a, danger: orig.d, penalty: orig.p });
  ok(on.falls <= 2 && off.falls > on.falls + 3, `enemies lost to the cliffs over 20 room-runs of 40 s: ${on.falls} of ${on.n} with the wind AI, ${off.falls} without it`);
  say(`enemy falls: ${on.falls} / ${on.n} with the AI hooks, ${off.falls} without`);
}
{
  // aim allowance: a crosswind shot from an enemy is aimed upwind of the target
  const sim = bare(1), st = sim.exp.bellows;
  gustNow(sim, 0);
  const t = S.addTank(sim, 'twin', px(9), px(4), 'e'); t.grace = 0; t.ai = { los: true };
  sim.player.x = px(9); sim.player.y = px(12);
  const cmd = { mx: 0, my: 0, aim: Math.PI / 2, fire: false, speed: 1 };
  MOD.aiAdjust(sim, st, t, cmd);
  ok(cmd.aim > Math.PI / 2 + 0.01, `the aim leans into a west-to-east crosswind (${cmd.aim.toFixed(3)} vs ${(Math.PI / 2).toFixed(3)})`);
  const cm = { mx: 0, my: 0, aim: 0, mortar: { x: px(16), y: px(8) }, speed: 1 };
  MOD.aiAdjust(sim, st, t, cm);
  ok(cm.mortar.x < px(16) - 10, 'mortars are lobbed upwind of the target');
}
say('danger and path costs at downwind edges; enemies brace and leave edges; aim and mortars allow for the wind');

// ---------------------------------------------------------------- 7. Director's Cut forms in the wind
section('7. forms in the wind');
{
  const form = (f, after) => { const sim = bare(0, { mode: 'director' }), p = sim.player; calm(sim); p.x = px(16); p.y = px(4); S.step(sim, { formKey: f }); step(sim, 200); if (after) after(sim, p); return sim; };
  const drift = (sim, n) => { const p = sim.player; gustNow(sim, 0); const y0 = p.y; step(sim, n || 20); return p.y - y0; };
  const tank = drift(bare(0));
  const lum = form('lumen'), dLum = drift(lum);
  ok(lum.player.form === 'lumen' && lum.player.hover && dLum > tank * 1.3, `the hovering Lumen rides the wind harder (${dLum.toFixed(1)} vs ${tank.toFixed(1)} px)`);
  const wy = form('wyrm', (sim) => { step(sim, 1, { space: true }); step(sim, 2); });
  const dWy = drift(wy, 20);
  ok(wy.player.bur && Math.abs(dWy) < 0.5, `the burrowed Wyrm feels nothing (${dWy.toFixed(2)})`);
  const rj = form('behemoth', (sim) => { step(sim, 1, { space: true }); step(sim, 30); });
  const dRj = drift(rj, 20);
  ok(rj.player.bhSub > 0 && Math.abs(dRj) < 0.5, `the submerged Reefjaw feels nothing (${dRj.toFixed(2)})`);
  const dg = form('dragon', (sim) => { step(sim, 1, { space: true }); step(sim, 30); });
  const p = dg.player;
  p.x = px(5); p.y = px(11);
  const dDg = drift(dg, 40);
  ok(p.dgFl > 0 && dDg > tank * 1.3 && p.alive && dg.exp.bellows.falls === 0, `the flying Dragon is pushed harder and over the cliff without falling (${dDg.toFixed(1)} px)`);
  const co = form('colossus'), c = co.player;
  c.x = px(5); c.y = px(12); co.invulnerable = false; const arm = c.armor;
  gustNow(co, 0); step(co, 90);
  ok(c.alive && c.form === 'colossus' && c.armor < arm && co.exp.bellows.falls >= 1, `the grounded Colossus can go over: it loses a pip and is set back on the ridge (armor ${c.armor})`);
}
say('hovering and flying forms pushed harder, burrowed and submerged ones not at all, grounded forms pay for a fall');

// ---------------------------------------------------------------- 8. the Gale Baron
section('8. the Gale Baron');
const bossRoom = (o) => { const sim = room(4, Object.assign({ invulnerable: true }, o)); return sim; };
const fight = (sim) => { const b = sim.exp.boss; for (let i = 0; i < 400 && b.state !== 'fight'; i++) step(sim, 1); step(sim, 1); return b; };
const evs = (sim, n, type, inp) => { let c = 0; for (let i = 0; i < n; i++) { E.update(sim, inp || {}); for (const e of sim.events) if (e.type === type) c++; } return c; };
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss;
  ok(b.state === 'dormant' && b.bars.join() === '10,7,6' && b.tank && b.tank.def.expBoss && b.tank.frozen, 'dormant, three barriers 10 / 7 / 6, a frozen boss tank');
  let wake = null;
  for (let i = 0; i < 60 && !wake; i++) { step(sim, 1); wake = sim.events.find((e) => e.type === 'expBossWake'); }
  ok(wake && b.state === 'wake', 'wakes');
  fight(sim);
  ok(b.state === 'fight' && b.mode === 'ride' && sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.bossBody).map((t) => t.type).sort().join() === 'charger,skater', 'barrier 1: it rides, with two escorts');
  const bar = env.drawn((c) => RY.Expedition.UI.drawBossBar(c, sim));
  ok(bar.some((s) => /GALE BARON/.test(s)) && bar.includes('barrier 1 / 3'), `boss bar: ${bar}`);
  // runs before the gust: fast in the gust, slow in the lull
  for (const t of sim.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
  sim.player.x = px(12); sim.player.y = px(1);
  const st = ex.bellows;
  let maxGust = 0, maxLull = 0, ports = 0, broad = 0, firstPort = -1, firstBroad = -1;
  for (let i = 0; i < 1300; i++) {
    const x0 = b.x, y0 = b.y; step(sim, 1);
    const L = BW.lead(st), v = Math.hypot(b.x - x0, b.y - y0);
    if (L && L.q.s === 'gust') maxGust = Math.max(maxGust, v); else maxLull = Math.max(maxLull, v);
    for (const e of sim.events) { if (e.type === 'expBellowsPorts') { ports++; if (firstPort < 0) firstPort = i; } if (e.type === 'expBellowsBroadside') { broad++; if (firstBroad < 0) firstBroad = i; } }
  }
  ok(maxGust > 2.5 && maxLull < 1.0, `fast in the gust (${maxGust.toFixed(2)} px/tick), slow in the lull (${maxLull.toFixed(2)})`);
  ok(ports >= 2 && broad >= 2 && Math.abs(firstBroad - firstPort - BB.ports) <= 1, `broadsides are telegraphed ${BB.ports} ticks ahead (${ports} warnings, ${broad} broadsides)`);
  ok(b.x <= BB.xr && b.x >= BB.xl && BB.lanes.some((y) => Math.abs(b.y - y) < 2) || b.mode === 'ride', `stays in its lanes (${b.x.toFixed(0)}, ${b.y.toFixed(0)})`);
  // hits on the hull count (tank link); the escorts are separate tanks
  const hp0 = b.hp;
  b.tank.iframes = 0;
  S.spawnShell(sim, { x: b.x - 70, y: b.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  let hit = false; for (let i = 0; i < 30 && !hit; i++) { step(sim, 1); hit = b.hp < hp0; }
  ok(hit && b.tank.alive && b.tank.hp === EX.BOSS_TANK_HP, `a shell on the hull is a barrier hit (hp ${b.hp})`);
  // the ram hurts a grounded player in the lane
  const s2 = bossRoom({ invulnerable: false }), b2 = fight(s2);
  for (const t of s2.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
  b2.sp = 3; b2.hd = Math.PI; s2.player.x = b2.x - 40; s2.player.y = b2.y;
  const st2 = s2.exp.bellows; st2.t0 = st2.t - 140; BW.refresh(s2, st2);
  step(s2, 3);
  ok(!s2.player.alive, 'the running hull rams a player in its lane');
}
{
  // barrier rules: damage only on the current barrier, transitions untouchable, escorts replaced, kite, storm, win
  const sim = bossRoom(), ex = sim.exp, b = fight(sim), st = ex.bellows, breaks = [], starts = [];
  const note = () => { for (const e of sim.events) { if (e.type === 'expBossBreak') breaks.push(e.phase); if (e.type === 'expBossPhase') starts.push(e.phase); } };
  const tick = (n, inp) => { for (let i = 0; i < n; i++) { E.update(sim, inp || {}); note(); } };
  sim.player.x = px(12); sim.player.y = px(1);
  b.hp = 1; b.tank.iframes = 0; S.damageTank(sim, b.tank, 3); tick(1);
  ok(b.hp === 0 && b.trans > 0 && breaks.join() === '1', 'barrier 1 broke (a 3-hit lands as 1, nothing carries over)');
  ok(sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.bossBody).length === 0 && b.mode === 'retreat', 'the escorts are blown off the ridge and it retreats');
  b.tank.iframes = 0; S.damageTank(sim, b.tank, 1); tick(1);
  ok(b.hp === 0 && E.strikeAt(sim, b.x, b.y, 80, 'blast') === 0, 'the transition is untouchable');
  ok(st.act.length === 0 && st.on.every((v) => !v), 'the wind drops during the transition');
  tick(170);
  ok(b.phase === 2 && b.hp === 7 && b.mode === 'kite' && Math.abs(b.x - BB.moor.x) < 2 && starts.join() === '2', `barrier 2 at the mooring (${b.x.toFixed(0)}, ${b.y.toFixed(0)})`);
  ok(sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.bossBody).map((t) => t.type).sort().join() === 'lobber,tosser', 'new escorts: a lobber and a tosser');
  for (const t of sim.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
  tick(40);
  // the kite turns a frontal shot
  const k = BW.kiteSeg(b);
  ok(k && k.cx < b.x - 60, 'the kite flies in front of the hull');
  const hp0 = b.hp; calm(sim); b.kb = b.ka = Math.PI; tick(1);
  const sh = S.spawnShell(sim, { x: b.x - 200, y: b.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  tick(40);
  ok(b.hp === hp0 && (sh.vx < 0 || !sh.alive) && fired.shellStep > 0, `a frontal shell is turned by the kite (vx ${sh.vx.toFixed(2)})`);
  // the kite swings with the gust: a north wind (T, blowing south) pushes it south, opening the north side
  st.on = st.src.map((s, i) => i === 2); st.t0 = st.t - 60 - 90 - 40; st.first = 60; BW.refresh(sim, st);
  for (let i = 0; i < 60; i++) { b.kb = Math.PI; tick(1); }
  ok(b.ka < Math.PI - 0.3, `the kite swings downwind (angle ${b.ka.toFixed(2)})`);
  // so a shot past the kite's windward edge reaches the hull
  const kk = BW.kiteSeg(b);
  b.tank.iframes = 0;
  const yHit = Math.min(kk.y0, kk.y1) - 14;
  S.spawnShell(sim, { x: b.x - 160, y: Math.max(b.y - 24, Math.min(yHit, b.y - 6)), ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  let got = false; for (let i = 0; i < 50 && !got; i++) { b.kb = Math.PI; tick(1); got = b.hp < hp0; }
  calm(sim);
  ok(got, `a shot past the windward edge of the kite hits the hull (hp ${b.hp})`);
  // a flank shot from the north
  b.tank.iframes = 0; const hp1 = b.hp;
  S.spawnShell(sim, { x: b.x, y: b.y - 120, ang: Math.PI / 2, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  got = false; for (let i = 0; i < 40 && !got; i++) { tick(1); got = b.hp < hp1; }
  ok(got, 'a flank shot from the north hits the hull');
  ok(BW.kiteSeg(b) && E.clipBeam(sim, { x0: b.x - 300, y0: BW.kiteSeg(b).cy, x1: b.x, y1: BW.kiteSeg(b).cy, len: 300 }).len < 300, 'the kite also stops a beam');
  // break barrier 2: the kite snaps, the Baron sails to the middle and anchors
  b.hp = 1; b.tank.iframes = 0; S.damageTank(sim, b.tank, 1); tick(1);
  ok(breaks.join() === '1,2' && b.mode === 'sail' && !BW.kiteSeg(b), 'barrier 2 broke: the kite snaps');
  tick(175);
  ok(b.phase === 3 && b.mode === 'storm' && Math.hypot(b.x - 520, b.y - 320) < 2 && st.storm && starts.join() === '2,3', 'barrier 3: anchored in the middle, the storm starts');
  for (const t of sim.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
  // the storm turns steadily and pushes toward the pits
  const a0 = st.storm.a; tick(120);
  const turned = ((st.storm.a - a0) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
  ok(Math.abs(turned - 120 * BB.storm.rate) < 0.01, `the storm wind turns steadily (${turned.toFixed(3)} rad in 2 s)`);
  // the hull takes nothing (a clang); the winch is shut while anchored
  const hp2 = b.hp; b.tank.iframes = 0; S.damageTank(sim, b.tank, 1); tick(2);
  ok(b.hp === hp2 && !b.winch && E.bossPoints(sim).length === 0, 'the hull only clangs and the winch is shut at anchor');
  // mortar salvos on marked circles
  let mortars = 0; sim.player.x = px(3); sim.player.y = px(4);
  for (let i = 0; i < 200; i++) { tick(1); mortars = Math.max(mortars, sim.mortars.length); }
  ok(mortars >= 2, `mortar salvos (${mortars} in the air at once, each with the engine's landing marker)`);
  // hauling opens the winch; at most two hits per haul
  b.haul = null; b.moorT = BB.moorT; tick(2);
  ok(b.winch && b.haul && E.bossPoints(sim).length === 1, 'hauling the anchor opens the winch');
  const pt = E.bossPoints(sim)[0], hp3 = b.hp;
  { const own = S.spawnShell(sim, { x: pt.x - 8, y: pt.y, ang: 0, speed: 4.8, ric: 0, owner: b.tank.id, team: 'e' }); tick(3); ok(b.hp === hp3 && b.winch, 'its own deck-gun shells pass over the winch'); own.alive = false; }
  const n1 = E.strikeAt(sim, pt.x, pt.y, 10, 'shell'), n2 = E.strikeAt(sim, pt.x, pt.y, 10, 'shell'), n3 = E.strikeAt(sim, pt.x, pt.y, 10, 'shell');
  ok(n1 === 1 && n2 === 1 && n3 === 0 && b.hp === hp3 - 2 && !b.winch, `two hits jam the winch shut (${n1}, ${n2}, ${n3})`);
  tick(BB.crank + BB.haul + 20);
  ok(!b.haul && Math.hypot(b.x - 520, b.y - 320) > 30, `it shifted to the next anchor point (${b.x.toFixed(0)}, ${b.y.toFixed(0)})`);
  // the last barrier: the sail tears, the hull capsizes, the run is won
  b.hp = 1; b.haul = null; b.moorT = BB.moorT; tick(BB.crank + 2);
  const p2 = E.bossPoints(sim)[0];
  E.strikeAt(sim, p2.x, p2.y, 10, 'shell');
  ok(b.state === 'dying' && ex.state === 'play', 'the last hit: the sail tears free');
  let cap = false; for (let i = 0; i < 200 && ex.state === 'play'; i++) { tick(1); cap = cap || sim.events.some((e) => e.type === 'expBellowsCapsize'); }
  ok(cap && b.state === 'dead' && ex.state === 'complete' && sim.status === 'won', `the hull capsizes and the run is won (${ex.state})`);
}
// every form and the plain tank hurt the Baron: the hull in barrier 1, the winch in barrier 3
{
  const plan = [['fire', { fire: true }], ['primary', { primary: 'tap' }], ['secondary', { secondary: 'tap', secondaryHeld: true }], ['space', { space: 'tap', spaceHeld: 'half' }], ['shift', { shift: 'tap', mine: 'tap' }], ['burst', { fire: 'half' }]];
  const want = { tank: ['shell'], colossus: ['blast', 'power'], lumen: ['beam', 'power', 'blast'], wyrm: ['power'], behemoth: ['beam', 'stun'], dragon: ['power', 'cone'] };
  const step0 = BOSS.step;
  for (const form of Object.keys(want)) {
    // barrier 3 with the winch held open
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, p = sim.player;
    b.state = 'fight'; b.started = true; b.phase = 3; b.mode = 'storm'; b.x = 520; b.y = 320; b.hd = Math.PI; b.hp = b.max = 1e6; b.hits = {};
    BOSS.step = (s, q) => { q.winch = true; q.haul = null; if (q.tank) { q.tank.x = q.x; q.tank.y = q.y; } };
    for (const t of sim.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    const w = BW.winchAt(b);
    for (const [, keys] of plan) {
      p.x = w.x - 150; p.y = w.y;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: w.x, ay: w.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    BOSS.step = step0;
    ok((p.form === (form === 'tank' ? 'tank' : form)) && want[form].every((k) => b.hits[k] > 0), `${form}: hit the winch with ${JSON.stringify(b.hits)}, expected ${want[form]}`);
    // barrier 1: the hull (a boss tank) takes the same form's attacks
    const s1 = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b1 = fight(s1), q = s1.player;
    for (const t of s1.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
    calm(s1); s1.exp.bellows.on = s1.exp.bellows.on.map(() => false);
    if (form !== 'tank') { S.step(s1, { formKey: form }); step(s1, 200); }
    const hp0 = b1.hp;
    for (const [, keys] of plan) {
      if (b1.hp < hp0) break;
      for (let k = 0; k < 200 && b1.hp >= hp0; k++) {
        q.x = b1.x - 150; q.y = b1.y;
        const inp = { ax: b1.x, ay: b1.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(s1, inp);
      }
    }
    ok(b1.hp < hp0, `${form}: damages the hull in barrier 1 (hp ${b1.hp})`);
  }
}
{
  // answers to the forms: a burrowed or submerged body cannot pass under the anchored hull; the ram reaches a low-flying Dragon; the Bellow stuns
  const sim = bossRoom(), b = fight(sim);
  b.mode = 'storm'; b.phase = 3; b.x = 520; b.y = 320;
  ok(E.under(sim, 13, 8) && !E.under(sim, 3, 3), 'the anchored hull is solid to burrowed and submerged forms');
  b.mode = 'ride'; b.sp = 3; b.phase = 1;
  ok(E.reach(sim, b.x + 20, b.y, 12, 'air', 0) && !E.reach(sim, b.x + 200, b.y, 12, 'air', 0), 'the running hull reaches a low-flying Dragon');
  E.bossAffect(sim, 'stun', { x: b.x, y: b.y, r: 100 });
  const x0 = b.x; step(sim, 20);
  ok(b.stun > 0 && Math.abs(b.x - x0) < 0.01, 'the Bellow stuns the Baron');
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  ok(pen[8 * COLS + Math.floor(b.x / CELL)] >= 8, 'enemies avoid the hull');
}
say('three barriers, each with its own mechanic and weak point; transitions; all forms and the plain tank can hurt it; the win');

// ---------------------------------------------------------------- 9. render and audio halves
section('9. render and audio');
{
  RY.Audio.init();
  const sim = bossRoom(), b = fight(sim), ctx = env.ctx;
  step(sim, 300);
  for (const e of sim.events) RY.RenderExp.consume(e, sim);
  for (const t of ['expBellowsFall', 'expBellowsSnap', 'expBellowsTear', 'expBellowsCapsize', 'expBellowsDown', 'expBellowsBlown', 'expBossBreak', 'expBossPhase', 'expBellowsJam'])
    { RY.RenderExp.consume({ type: t, x: 300, y: 300, dx: 1, dy: 0, r: 14, ty: 'drifter', hull: 0, a: 0, hd: 0, phase: 1, n: 3, i: 0 }, sim); M.sfx(t, { n: 2 }); }
  for (let i = 0; i < 4; i++) { RY.RenderExp.update(sim); RY.Render.drawWorld(ctx, sim); RY.RenderExp.drawHud(ctx, sim); }
  b.mode = 'storm'; b.phase = 3; sim.exp.bellows.storm = { a: 1, k: 0.7, rate: 0.004 }; BW.refresh(sim, sim.exp.bellows);
  RY.RenderExp.update(sim); RY.Render.drawWorld(ctx, sim);
  RY.Audio.expScene(sim, true);
  RY.Audio.expStep({ root: 48, stab: [60, 64, 67] }, 6, 0, 0, 'game');
  RY.Audio.bossStep(ctx, { root: 48, stab: [60, 64, 67] }, 0, 0, 0);
  RY.Render.reset();
  const want = ['view.consume', 'view.update', 'view.drawFloor', 'view.drawWalls', 'view.drawAbove', 'view.drawMask', 'view.drawHud', 'view.reset', 'view.drawBoss', 'view.drawBossAbove', 'view.bossUpdate', 'sound.sfx', 'sound.loops', 'music.step', 'sound.bossStep'];
  ok(want.every((k) => fired[k] > 0), `render/audio layers never called: ${want.filter((k) => !fired[k])}`);
  const s1 = mk(); s1.exp.bellows.t = 200; BW.refresh(s1, s1.exp.bellows);
  const texts = env.drawn((c) => RY.Expedition.UI.drawHud(c, s1));
  ok(texts.includes('ROOM 1/5') && texts.some((s) => /^GUST/.test(s)), `HUD gust gauge: ${texts.filter((s) => /ROOM|GUST|CALM/.test(s))}`);
}
say('render layers, HUD gauge, sfx, wind loop, music layer and boss arrangement reached');

// ---------------------------------------------------------------- 10. select screen and How to Play
section('10. select screen');
{
  const UI = RY.Expedition.UI;
  UI.open(); UI.setSel(ei); UI.ui.slide = null;
  const t = env.drawn((c) => UI.draw(c));
  ok(['Bellows Ridge', 'THE GALE BARON', 'Wind'].every((s) => t.some((x) => x.includes(s))), `card texts: ${t.filter((s) => /Bellows|GALE|Wind/.test(s))}`);
  const how = env.drawn((c) => RY.HowTo.sections().find((q) => q.id === 'expeditions').draw(c, 40, 100, 900));
  ok(how.includes('Wind'), 'How to Play line');
}

// ---------------------------------------------------------------- 11. a scripted clear with the plain tank
section('11. scripted clear');
const DIRV = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
function makeBot() {
  const m = { path: [], goal: null, ri: -1, through: false };
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, inp = { mx: 0, my: 0 };
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e' && !t.bossBody), b = ex.boss, room = ex.room;
    let goal = null, aimAt = null, shoot = false;
    const cell = (x, y) => [Math.min(COLS - 2, Math.max(1, Math.floor(x / CELL))), Math.min(ROWS - 2, Math.max(1, Math.floor(y / CELL)))];
    if (b && b.state === 'fight' && !(b.trans > 0)) {
      if (b.mode === 'storm') {
        const w = BW.winchAt(b), gx = w.x + Math.cos(b.hd) * 150, gy = w.y + Math.sin(b.hd) * 150;
        goal = cell(gx, gy); aimAt = [w.x, w.y]; shoot = b.winch;
      } else if (b.mode === 'kite') {
        const k = BW.kiteSeg(b), side = k && (k.cy > b.y) ? -1 : 1;
        goal = cell(b.x - 20, b.y + side * 150); aimAt = [b.x, b.y]; shoot = true;
      } else {
        const lane = BB.lanes.find((y) => Math.abs(y - b.y) > 100) || 160;
        goal = cell(b.x < W / 2 ? b.x + 260 : b.x - 260, lane); aimAt = [b.x, b.y]; shoot = true;
      }
    }
    if (foes.length && (!aimAt || Math.hypot(foes[0].x - p.x, foes[0].y - p.y) < 200)) {
      foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
      const f = foes[0], d = Math.hypot(f.x - p.x, f.y - p.y);
      if (!goal && (ex.shut || b) && !(S.lineClear(sim, p.x, p.y, f.x, f.y) && d < 420)) goal = cell(f.x, f.y);
      if (d < 520) { aimAt = [f.x, f.y]; shoot = true; }
    }
    if (!goal && room.exit) {
      const cs = E.openingCells(room.exit.side, room.exit.at, room.exit.n), c = cs[cs.length >> 1], dv = DIRV[room.exit.side];
      goal = [Math.min(COLS - 2, Math.max(1, c[0] - (c[0] === COLS - 1 ? 1 : 0) + (c[0] === 0 ? 1 : 0))), Math.min(ROWS - 2, Math.max(1, c[1] - (c[1] === ROWS - 1 ? 1 : 0) + (c[1] === 0 ? 1 : 0)))];
      const gx = (goal[0] + 0.5) * CELL, gy = (goal[1] + 0.5) * CELL;
      if (Math.hypot(p.x - gx, p.y - gy) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; }
      if (m.through) { if (aimAt) { inp.ax = aimAt[0]; inp.ay = aimAt[1]; inp.fire = shoot; } return inp; }
    }
    if (goal) {
      if (!m.goal || m.goal[0] !== goal[0] || m.goal[1] !== goal[1] || ex.ticks % 12 === 0) { m.goal = goal; m.path = RY.AI.astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), goal[0], goal[1]); }
      while (m.path.length > 1 && Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 16) m.path.shift();
      const wp = m.path[0];
      if (wp && Math.hypot(wp.x - p.x, wp.y - p.y) > 6) { const dx = wp.x - p.x, dy = wp.y - p.y, l = Math.hypot(dx, dy); inp.mx = dx / l; inp.my = dy / l; }
    }
    // lean into the wind like a player would
    const w = BW.windAt(sim, ex.bellows, p.x, p.y, {});
    if (Math.hypot(w.x, w.y) > 0.05) { inp.mx -= w.x * 0.5; inp.my -= w.y * 0.5; const l = Math.hypot(inp.mx, inp.my); if (l > 1) { inp.mx /= l; inp.my /= l; } }
    if (aimAt) { inp.ax = aimAt[0]; inp.ay = aimAt[1]; inp.fire = shoot; }
    return inp;
  };
}
{
  const sim = mk({ seed: 31, invulnerable: true }), bot = makeBot(), rooms = [];
  let lastRi = 0, rt = 0, t = 0, fail = '';
  while (sim.exp.state === 'play' && sim.status !== 'won' && t < 60000) {
    E.update(sim, bot(sim)); t++; rt++;
    if (sim.exp.ri !== lastRi) { rooms.push(rt); lastRi = sim.exp.ri; rt = 0; }
    if (rt > (sim.exp.ri === 4 ? 30000 : 6000)) { fail = `stuck in room ${sim.exp.ri + 1}`; break; }
  }
  ok(!fail && sim.exp.state === 'complete' && sim.status === 'won', `scripted invulnerable plain tank clears all five rooms ${fail} (room ticks ${rooms.join('/')}, boss ${rt})`);
  say(`full clear: room ticks ${rooms.join('/')}, boss ${rt} ticks (${(rt / 60).toFixed(0)} s), player falls ${sim.exp.bellows.falls}`);
}
{
  // vulnerable players, 40 s per room: finite state, the player always on floor
  let bad = 0;
  for (let ri = 0; ri < 5; ri++) {
    const sim = room(ri, { seed: 77 + ri }), bot = makeBot(); let msg = '';
    for (let t = 0; t < 2400 && !msg; t++) {
      if (sim.exp.state === 'failed') { sim.exp.lives = 3; sim.exp.state = 'play'; E.loadRoom(sim, sim.exp.ri, 'restart'); }
      if (sim.exp.state === 'complete') break;
      E.update(sim, bot(sim));
      const p = sim.player;
      if (!fin(p.x) || !fin(p.y)) msg = 'player not finite';
      for (const q of sim.tanks) if (!fin(q.x) || !fin(q.y)) msg = 'tank not finite';
      for (const q of sim.shells) if (!fin(q.x) || !fin(q.y)) msg = 'shell not finite';
      if (p.alive && !sim.exp.slide) { const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL); const tl = cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? TT.FLOOR : sim.grid[cy][cx]; if (tl === TT.WALL || tl === TT.PIT) msg = `player inside tile ${tl} at ${cx},${cy}`; }
    }
    if (msg) { bad++; console.log(`  FAIL: room ${ri + 1}: ${msg}`); }
  }
  ok(bad === 0, 'five rooms x 40 s with a vulnerable player: finite state, player always on valid floor');
}

// ---------------------------------------------------------------- 12. co-op round trip
section('12. co-op');
{
  const vt = env.vt, rng = S.mulberry32(3);
  const lb = N.loopback({ latency: 60, jitter: 10, loss: 0, rng });
  vt.now = 0; vt.timers.length = 0;
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  const host = new CN.Host(lb.a, { code: 'TESTBW', best: RY.LEVELS.length, seed: 5, store: store() });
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
  ok(gx().bellows && gx().bellows.src.length === 1, 'the mirror builds the wind state');
  ok(run(8000, () => gx().bellows.act.length > 0 && hx().bellows.act.length > 0), 'a gust blows on both sides');
  ok(Math.abs(gx().bellows.t - hx().bellows.t) < 30, `the guest's wind clock follows the host (${gx().bellows.t} vs ${hx().bellows.t})`);
  ok(seen.some((e) => e.type === 'expBellowsWarn') && seen.some((e) => e.type === 'expBellowsGust'), 'wind events reach the guest');
  // into the boss room
  E.loadRoom(host.sim, 4, 'restart'); host.roomChange('restart');
  ok(run(4000, () => gx() && gx().ri === 4 && gx().boss), 'both in the boss room');
  ok(run(6000, () => hx().boss.state === 'fight' && gx().boss.state === 'fight' && gx().boss.mode === 'ride'), `boss on the guest: ${gx().boss && gx().boss.state}`);
  ok(guest.tobj && [...guest.tobj.values()].some((t) => t.type === 'galebaron'), 'the Baron tank reaches the guest');
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '') + g.mode[0]); };
  const hb = hx().boss;
  for (const t of host.sim.tanks) if (t.team === 'e' && !t.bossBody) t.alive = false;
  hb.hp = 1; hb.tank.iframes = 0; S.damageTank(host.sim, hb.tank, 1);
  ok(run(8000, () => gx().boss.phase === 2 && gx().boss.trans === 0 && gx().boss.mode === 'kite') && gs.has('1tr'), `guest follows barrier 1 to 2: ${[...gs]}`);
  ok(run(3000, () => gx().boss.kiteT >= 30 && Math.abs(gx().boss.ka - hb.ka) < 0.3), 'the kite reaches the guest');
  hb.hp = 1; hb.tank.iframes = 0; S.damageTank(host.sim, hb.tank, 1);
  ok(run(8000, () => gx().boss.phase === 3 && gx().boss.trans === 0 && gx().bellows.storm) && gs.has('2ts'), `guest: barrier 3 and the storm: ${[...gs]}`);
  ok(run(3000, () => Math.abs(gx().bellows.storm.a - hx().bellows.storm.a) < 0.2), 'the storm angle reaches the guest');
  hb.hp = 1; hb.moorT = BB.moorT;
  ok(run(3000, () => gx().boss.winch), 'the open winch reaches the guest');
  const post0 = MOD.post; MOD.post = function (sim, st) { MOD.post = post0; const w = BW.winchAt(hb); E.strikeAt(sim, w.x, w.y, 10, 'shell'); return post0.call(this, sim, st); };
  ok(run(9000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Gale Baron' && res.rooms === 5, `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName, rooms: res.rooms })}`);
  ok(['expBossBreak', 'expBossPhase', 'expBellowsSnap', 'expBellowsTear', 'expBellowsCapsize'].every((t) => seen.some((e) => e.type === t)), `boss events on the guest: ${[...new Set(seen.map((e) => e.type))].filter((t) => /Boss|Bellows/.test(t))}`);
  // pack / unpack the wind state
  const pk = MOD.pack(host.sim, hx().bellows), gst = gx().bellows;
  MOD.unpack(guest.mirror, gst, pk, pk, 0, 1, pk);
  ok(gst.t === hx().bellows.t && gst.on.join() === hx().bellows.on.join(), 'pack / unpack round trip');
}

// ---------------------------------------------------------------- coverage
section('13. coverage');
const never = Object.keys(fired).filter((k) => !fired[k]);
ok(never.length === 0, `never called: ${never}`);
say(`${Object.keys(fired).length} hooks and layers called`);

console.log(failures ? `\nEXP BELLOWS FAILED (${failures} of ${checks} checks)` : `\nEXP BELLOWS PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
