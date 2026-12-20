// Ticker Yard (expedition 7): the rooms, clock hands, turntables and the chime, AI around the hands, the Regulator's three barriers,
// every form against the boss, a scripted full clear with the plain tank and a co-op round trip. Pure Node, index.html's scripts.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, EX = RY.EX, CN = RY.CoopNet, N = RY.Net, T = RY.Ticker;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, TAU = Math.PI * 2, W = COLS * CELL;
const EXPS = RY.Rooms.EXPEDITIONS, K = T.TK, RG = T.RG;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const wrapPos = (a) => ((a % TAU) + TAU) % TAU;
const ei = EXPS.findIndex((d) => d.id === 'ticker'), DEF = EXPS[ei], MOD = M.get('ticker'), BOSS = M.bossDef('ticker');
const mk = (o) => E.create(ei, Object.assign({ seed: 7 }, o));
const room = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
const quiet = (sim) => { for (const t of sim.tanks) if (t.team === 'e') t.alive = false; sim.tanks = sim.players.slice(); return sim; };

// ---------------------------------------------------------------- 1. registration
section('1. registration');
ok(ei >= 0 && DEF.order === 70 && DEF.rooms.length === 5 && DEF.mods.join() === 'ticker', `registered at order 70 with 5 rooms (${DEF && DEF.order})`);
ok(EXPS.slice(0, 3).map((d) => d.id).join() === 'freight,detour,spire', 'the built-ins keep their places');
ok(MOD && MOD.label === 'Clock hands' && MOD.howto && MOD.howto.length === 2 && BOSS && E.bossTitle(DEF).name === 'The Regulator', 'mod label, How to Play line and boss title');
ok(['floor', 'floor2', 'line', 'wall', 'wallTop', 'wallSide', 'brk', 'brkTop', 'brkSide'].every((k) => typeof DEF.palette[k] === 'string'), 'palette complete');
ok(M.of(DEF).map((m) => m.id).join() === 'sliders,ticker', `mods: ${M.of(DEF).map((m) => m.id)}`);
say(`${DEF.name}: ${DEF.rooms.map((r) => r.name).join(' / ')}`);

// ---------------------------------------------------------------- 2. rooms
section('2. rooms');
function route(grid, from, goals) {
  const seen = new Set([from[1] * COLS + from[0]]), q = [from];
  while (q.length) {
    const [x, y] = q.shift();
    if (goals.some(([gx, gy]) => gx === x && gy === y)) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || seen.has(k) || grid[ny][nx] !== TT.FLOOR) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return false;
}
for (let r = 0; r < 5; r++) {
  const pr = E.parseRoom(DEF, r), rm = DEF.rooms[r], cfg = pr.mods.ticker;
  ok(pr.errors.length === 0, `room ${r + 1} ${rm.name}: errors ${pr.errors}`);
  const g = pr.grid.map((row) => row.slice());
  for (const c of pr.exit ? pr.exit.cells : []) g[c[1]][c[0]] = TT.FLOOR;
  const start = r === 0 ? [pr.player.cx, pr.player.cy] : pr.enter.cells[pr.enter.cells.length >> 1];
  if (pr.exit) ok(route(g, start, pr.exit.cells), `room ${r + 1}: a walkable route from the entrance to the exit`);
  // nobody starts inside a hand's reach, and the yard's hands never meet another hub's hand
  const hands = cfg.hands, sx = (start[0] + 0.5) * CELL, sy = (start[1] + 0.5) * CELL;
  ok(hands.every((h) => Math.hypot(sx - h.hx, sy - h.hy) > h.len + 30), `room ${r + 1}: the arrival is outside every hand`);
  ok(pr.enemies.every((e) => hands.every((h) => Math.hypot(px(e.cx) - h.hx, px(e.cy) - h.hy) > h.len + 14)), `room ${r + 1}: enemies start outside the hands`);
  for (let i = 0; i < hands.length; i++) for (let j = i + 1; j < hands.length; j++) ok(Math.hypot(hands[i].hx - hands[j].hx, hands[i].hy - hands[j].hy) > hands[i].len + hands[j].len + 8, `room ${r + 1}: hands ${i} and ${j} sweep apart`);
  ok(cfg.hubs.every((k) => pr.proof[k] === 1), `room ${r + 1}: hubs are steel`);
  say(`${rm.name}: ${hands.length} hands, ${cfg.tables.length} turntables, chime ${cfg.period / 60} s, ${pr.enemies.length} enemies (${pr.enemies.map((e) => e.type).join(' ')})${rm.sealed ? ', sealed' : ''}${rm.gates && rm.gates.length ? ', gate' : ''}`);
}
{
  const bad = JSON.parse(JSON.stringify(DEF));
  for (const rm of bad.rooms) rm.rows = rm.rows.slice(1, -1).map((r) => r.slice(1, -1));
  bad.id = 'tickerbad'; bad.order = 999;
  bad.rooms[0].ticker = { hands: [{ at: [4, 4], len: 9, speed: 99 }], tables: [{ at: [1, 1], r: 5 }], chime: 1, clock: [5, 5] };
  bad.rooms[4].boss = { mod: 'ticker', hp1: -2 };
  RY.Rooms.add(bad);
  const e0 = E.parseRoom(bad, 0).errors, e4 = E.parseRoom(bad, 4).errors;
  ok(['hand 0 is not on an h hub', 'hand 0 len', 'hand 0 speed', 'table 0 r', 'chime 1', 'clock 5,5', 'hub at 13,8 has no hand'].every((s) => e0.some((m) => m.includes(s))), `room errors: ${e0}`);
  ok(e4.some((m) => m.includes('hp1 -2')), `boss config errors: ${e4}`);
  RY.Rooms.remove('tickerbad');
}

// ---------------------------------------------------------------- 3. hands
section('3. clock hands');
{
  const sim = quiet(room(0, { invulnerable: true })), st = sim.exp.ticker, h = st.hands[0], p = sim.player;
  p.x = px(2); p.y = px(7);
  ok(st.hands.length === 1 && st.tables.length === 1 && st.on && st.t === 720, 'room 1: one hand, one turntable, a 12 s chime');
  const a0 = h.a; step(sim, 60);
  ok(Math.abs((h.a - a0) - h.om * 60) < 1e-9 && Math.abs(h.om - 14 * Math.PI / 180 / 60) < 1e-9, `a constant sweep of 14 deg/s (${((h.a - a0) * 180 / Math.PI).toFixed(2)} deg in 1 s)`);
  // the arm is solid to shells, rays and beams; a shell swept onto is caught
  h.a = 0; h.om = 0;
  const mid = { x: h.hx + h.len * 0.6, y: h.hy };
  ok(S.solidPx(sim, mid.x, mid.y) && !S.solidPx(sim, mid.x, mid.y + h.w + 2), 'solid on the arm, floor beside it');
  const sh = S.spawnShell(sim, { x: mid.x, y: mid.y - 60, ang: Math.PI / 2, speed: 4, ric: 1, owner: p.id, team: 'p' });
  step(sim, 20);
  ok(sh.vy < 0 || !sh.alive, 'a shell bounces off the arm');
  const g = E.clipBeam(sim, { x0: mid.x, y0: mid.y - 100, x1: mid.x, y1: mid.y + 200, len: 300 });
  ok(g.y1 < mid.y && g.y1 > mid.y - h.w - 8, `beamStop cuts a beam at the arm (y1 ${g.y1.toFixed(1)})`);
  ok(E.under(sim, 13, 8) && !E.under(sim, 12, 8), 'the hub is solid below the floor');
  const s2 = S.spawnShell(sim, { x: mid.x, y: mid.y + 1, ang: 0, speed: 0.1, ric: 0, owner: p.id, team: 'p' });
  step(sim, 2);
  ok(!s2.alive && sim.events.length >= 0, 'a shell under the arm is caught');
  ok(E.reach(sim, mid.x, mid.y, 12, 'air', 0) === null, 'the yard\'s hands pass under a flying form');
  // a tank on open floor is shoved along, not crushed
  const d = S.addTank(sim, 'drifter', h.hx + 120, h.hy + h.w + 15, 'e'); d.frozen = true;
  h.om = 0.02;
  const y0 = d.y; step(sim, 20);
  ok(d.alive && d.y > y0 + 8 && st.crushes === 0, `the hand shoves a tank along (${(d.y - y0).toFixed(1)} px) without crushing it`);
  // co-op placement and eject
  h.om = 0; h.a = 0;
  ok(E.overlapAt(sim, mid.x, mid.y + 10, 13), 'overlap sees the arm');
  const q = { x: mid.x, y: mid.y + 3, r: 13, alive: true, vx: 0, vy: 0 };
  E.eject(sim, q);
  ok(T.capDist(h, h.a, q.x, q.y) >= h.w + 13 - 0.5, 'eject pushes a body off the arm');
}
// crushing: the pillar at (15,10) inside room 1's dial
{
  const sim = quiet(room(0)), st = sim.exp.ticker, h = st.hands[0], p = sim.player;
  p.x = px(2); p.y = px(3);
  const tank = S.addTank(sim, 'drifter', px(14) + 2, px(10), 'e'); tank.frozen = true;
  h.a = Math.atan2(tank.y - h.hy, tank.x - h.hx) + 0.45; h.om = -0.012; h.dir = -1; h.pinch = null; st.t = 1e6;
  ok(T.pinchOf(sim, st, h).has(10 * COLS + 14), 'the cell beside the pillar is a pinch cell for a counter-clockwise sweep');
  ok(E.danger(sim, tank.x, tank.y, 15, 60), 'and a danger as the hand approaches');
  let crush = null;
  for (let i = 0; i < 120 && !crush; i++) { step(sim, 1); crush = sim.events.find((e) => e.type === 'expTickerCrush'); }
  ok(crush && !tank.alive && st.crushedE === 1, 'a tank pinned against the pillar is crushed');
  // the player: one hit, or pushed out behind the hand when it survives
  const sim2 = quiet(room(0, { invulnerable: true })), st2 = sim2.exp.ticker, h2 = st2.hands[0], p2 = sim2.player;
  // a true corner: the pillar to the right and a block above, so the tank cannot slide off the face
  sim2.grid[9][14] = C.TILE.WALL;
  p2.x = px(14) + 2; p2.y = px(10);
  h2.a = Math.atan2(p2.y - h2.hy, p2.x - h2.hx) + 0.45; h2.om = -0.012; h2.dir = -1; st2.t = 1e6;
  let c2 = null;
  for (let i = 0; i < 120 && !c2; i++) { step(sim2, 1); c2 = sim2.events.find((e) => e.type === 'expTickerCrush'); }
  step(sim2, 2);
  ok(c2 && c2.team === 'p' && p2.alive && T.capDist(h2, h2.a, p2.x, p2.y) >= h2.w + p2.r - 0.5 && T.wallOverlap(sim2, p2) < 1, 'an invulnerable player is squeezed out behind the hand');
  const sim3 = quiet(room(0)), st3 = sim3.exp.ticker, h3 = st3.hands[0], p3 = sim3.player;
  sim3.grid[9][14] = C.TILE.WALL;
  p3.x = px(14) + 2; p3.y = px(10); p3.iframes = 0;
  h3.a = Math.atan2(p3.y - h3.hy, p3.x - h3.hx) + 0.45; h3.om = -0.012; h3.dir = -1; st3.t = 1e6;
  step(sim3, 120);
  ok(st3.crushes === 1 && (sim3.exp.deaths === 1 || sim3.status === 'lost'), `a plain tank caught in the pinch is lost (crushes ${st3.crushes}, deaths ${sim3.exp.deaths})`);
}
// the chime: telegraph window, the jump, turntables reversing, the event
{
  const sim = quiet(room(1, { invulnerable: true })), st = sim.exp.ticker, p = sim.player;
  p.x = px(2); p.y = px(7);
  const h = st.hands[1], tb = st.tables[0];
  ok(h.dir === -1 && tb.rev, 'room 2: the second hand turns counter-clockwise; its turntables reverse on the chime');
  st.t = 100;
  ok(Math.abs(T.angleAt(st, h, 100) - (h.a + h.om * 100 - K.step)) < 1e-9 && Math.abs(T.angleAt(st, h, 99) - (h.a + h.om * 99)) < 1e-9, 'angleAt includes the jump once the chime falls inside the look-ahead');
  ok(K.warn >= 90, `ghost hands and the red sector show ${K.warn} ticks ahead`);
  const tw0 = tb.tw;
  step(sim, 99);
  const a0 = h.a;
  let chime = null;
  step(sim, 1); chime = sim.events.find((e) => e.type === 'expTickerChime');
  ok(chime && chime.n === 1 && st.t === st.period && h.jump, 'the chime strikes on time and starts the jump');
  step(sim, K.jump);
  ok(Math.abs(wrapPos(a0 - h.a) - K.step) < 0.02 && !h.jump, `the hand jumped one step in its own direction (${(wrapPos(a0 - h.a) * 180 / Math.PI).toFixed(1)} deg)`);
  ok(tb.tw === -tw0, 'reversible turntables reverse');
  step(sim, 80);
  ok(Math.sign(tb.om) === Math.sign(-tw0), 'and ease round to the new direction');
}
// turntables carry position and heading
{
  const sim = quiet(room(0, { invulnerable: true })), st = sim.exp.ticker, tb = st.tables[0], p = sim.player;
  p.x = tb.x + 30; p.y = tb.y; p.hull = 0;
  step(sim, 30);
  const ang = Math.atan2(p.y - tb.y, p.x - tb.x), r = Math.hypot(p.x - tb.x, p.y - tb.y);
  ok(Math.abs(ang - tb.om * 30) < 0.03 && Math.abs(r - 30) < 1.5 && Math.abs(p.hull - tb.om * 30) < 0.02, `a tank on a turntable turns with it (${(ang * 180 / Math.PI).toFixed(1)} deg, r ${r.toFixed(1)}, hull ${(p.hull * 180 / Math.PI).toFixed(1)})`);
  p.x = tb.x + tb.r + 30; p.y = tb.y; const x0 = p.x;
  step(sim, 30);
  ok(Math.abs(p.x - x0) < 0.5, 'off the plate nothing moves');
}
say('hands sweep, block, shove and crush against walls; the chime jumps them and reverses turntables; turntables carry tanks');

// ---------------------------------------------------------------- 4. state
section('4. state');
{
  const sim = room(0, { seed: 3 }), ex = sim.exp, st0 = ex.ticker;
  step(sim, 200);
  const moved = st0.hands[0].a;
  sim.player.alive = false; sim.status = 'lost';
  step(sim, EX.DEATH + 2);
  ok(ex.lives === 2 && ex.ticker !== st0 && Math.abs(ex.ticker.hands[0].a - (200 - 90) * Math.PI / 180) < 0.05 && ex.ticker.n === 0, `restart: fresh hands at a0 (${ex.ticker.hands[0].a.toFixed(2)} vs ${moved.toFixed(2)}), chime reset`);
  for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
  E.transition(sim, 'R');
  ok(ex.ri === 1 && ex.ticker.hands.length === 2 && ex.ticker.tables.length === 2 && ex.ticker.t === 600, 'room change: room 2\'s hands, turntables and chime');
}

// ---------------------------------------------------------------- 5. AI
section('5. AI');
{
  // statistics: every ordinary room, enemies loose for 40 s around a parked invulnerable player
  let crushed = 0, held = 0, total = 0;
  for (let r = 0; r < 4; r++) for (const seed of [11, 12]) {
    const sim = room(r, { seed, invulnerable: true }), st = sim.exp.ticker;
    total += sim.tanks.filter((t) => t.team === 'e').length;
    for (let i = 0; i < 2400; i++) E.update(sim, { mx: 0, my: 0 });
    crushed += st.crushedE; held += st.held;
  }
  ok(crushed <= 2, `enemies crushed by hands: ${crushed} of ${total} over 8 x 40 s`);
  ok(held > 0, `enemies held fire into a crossing hand ${held} times`);
  // placed in a pinch ahead of the hand, a mobile enemy walks out
  let saved = 0;
  for (const type of ['hound', 'skater', 'rattler', 'janus', 'quartermaster']) {
    const sim = quiet(room(0, { invulnerable: true, seed: 5 })), st = sim.exp.ticker, h = st.hands[0];
    sim.player.x = px(2); sim.player.y = px(2);
    const t = S.addTank(sim, type, px(14) + 2, px(10), 'e'); t.grace = 0;
    h.a = Math.atan2(t.y - h.hy, t.x - h.hx) + 0.9; h.om = -0.007; h.dir = -1; h.pinch = null; st.t = 1e6;
    step(sim, 240);
    if (t.alive) saved++;
  }
  ok(saved >= 4, `enemies leave a pinch before it closes: ${saved}/5`);
  say(`AI: ${crushed} of ${total} enemies crushed over 8 x 40 s, fire held ${held} times, ${saved}/5 walk out of a pinch`);
  const sim = room(2, { seed: 9 }), pen = new Float64Array(COLS * ROWS);
  E.addPenalty(sim, pen);
  const h = sim.exp.ticker.hands[0], onArm = Math.floor((h.hy + Math.sin(h.a) * 80) / CELL) * COLS + Math.floor((h.hx + Math.cos(h.a) * 80) / CELL);
  ok(pen[onArm] >= K.pen.arm, `path cost on the arm: ${pen[onArm]}`);
  // a shot along an arm about to cross is held
  const sh = quiet(room(0, { seed: 2 })), st = sh.exp.ticker, hh = st.hands[0];
  const shooter = { x: hh.hx + 80, y: hh.hy - 120, r: 14 };
  hh.a = -Math.PI / 2 + 0.25; hh.om = -0.01;
  ok(T.shotBlocked(sh, st, shooter, Math.PI) && !T.shotBlocked(sh, st, shooter, 0), 'a shot into the hand\'s path is held, one away from it is not');
}

// ---------------------------------------------------------------- 6. the Regulator
section('6. the Regulator');
const bossRoom = (o) => { const sim = room(4, Object.assign({ invulnerable: true }, o)); sim.player.x = px(3); sim.player.y = px(7); return sim; };
const fight = (sim) => { for (let i = 0; i < 200 && sim.exp.boss.state !== 'fight'; i++) step(sim, 1); return sim.exp.boss; };
const bolts = (sim) => sim.events.filter((e) => e.type === 'expTickerBolt').length;
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss, st = ex.ticker;
  ok(b.mod === 'ticker' && b.state === 'dormant' && b.bars.join() === '7,8,8' && b.phase === 1, `dormant, barriers ${b.bars}`);
  ok(st.hands.length === 1 && st.hands[0].boss && st.hands[0].lift === 1 && !st.on, 'the minute hand waits lifted, the chime silent');
  fight(sim);
  ok(b.state === 'fight' && st.hands[0].lift === 0 && st.on && st.period === RG.period[0], 'awake: the hand lowers onto the dial, the chime runs');
  const bar = env.drawn((c) => RY.Expedition.UI.drawBossBar(c, sim));
  ok(bar.includes('THE REGULATOR') && bar.includes('barrier 1 / 3'), `boss bar ${bar}`);
  // the minute hand fires a bolt from each numeral it passes
  let n = 0;
  for (let i = 0; i < 400; i++) { step(sim, 1); n += bolts(sim); }
  const exp = Math.floor(400 * RG.om1 / (TAU / 12));
  ok(n >= exp && n <= exp + 3, `bolts from passed numerals: ${n} in 400 ticks (about ${exp})`);
  // closed doors: no damage; the chime opens them
  ok(b.doors === 0 && E.bossPoints(sim).length === 0, 'doors shut, no open weak point');
  ok(E.strikeAt(sim, 799, 470, 30, 'blast') === 0 && b.hp === 7, 'a blast on the shut doors does nothing');
  st.t = 1; step(sim, 1);
  ok(b.doorT === RG.doorOpen, 'the chime opens the case doors');
  step(sim, 14);
  ok(b.doors > 0.8 && E.bossPoints(sim).length === 1, 'doors open: the pendulum window is the weak point');
  S.spawnShell(sim, { x: 740, y: 470, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  let hit = null;
  for (let i = 0; i < 30 && !hit; i++) { step(sim, 1); hit = sim.events.find((e) => e.type === 'expBossHit'); }
  ok(hit && b.hp === 6 && hit.pt === 1, `a shell through the open doors: hp ${b.hp}`);
  step(sim, RG.doorOpen);
  ok(b.doors === 0, 'the doors close again');
  ok(E.under(sim, 21, 7) && !E.under(sim, 18, 7), 'the case is solid below the floor');
  const g = E.clipBeam(sim, { x0: 700, y0: 470, x1: 1000, y1: 470, len: 300 });
  ok(g.x1 <= 800, 'a beam stops at the case');
  ok(E.reach(sim, st.hands[0].hx + Math.cos(st.hands[0].a) * 100, st.hands[0].hy + Math.sin(st.hands[0].a) * 100, 10, 'air', 0), 'the great hand strikes a flying form');
}
// barriers and transitions
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss, st = ex.ticker, breaks = [], starts = [];
  fight(sim);
  const note = () => { for (const e of sim.events) { if (e.type === 'expBossBreak') breaks.push(e.phase); if (e.type === 'expBossPhase') starts.push(e.phase); } };
  const tick = (n) => { for (let i = 0; i < n; i++) { step(sim, 1); note(); } };
  b.doors = 1; b.doorT = 100; b.hp = 1;
  sim.events.length = 0; E.strikeAt(sim, 799, 470, 30, 'blast'); note();
  ok(b.hp === 0 && b.trans === 170 && breaks.join() === '1' && !st.on, 'barrier 1 breaks: 2 damage on 1 hp does not carry, the chime stops');
  tick(20);
  ok(E.strikeAt(sim, 799, 470, 30, 'blast') === 0 && E.bossPoints(sim).length === 0, 'the transition blocks damage');
  ok(st.hands[0].lift > 0.5 && !T.solidHand(st.hands[0]), 'the hand lifts off the dial');
  tick(100);
  ok(st.hands.length === 2 && st.hands[1].role === 'second', 'a second hand joins during the rewind');
  tick(50);
  ok(b.phase === 2 && b.hp === 8 && starts.join() === '2' && st.on, 'barrier 2 begins');
  ok(st.hands.every((h) => T.solidHand(h) && Math.abs(wrapPos(h.a + Math.PI / 2 + 1e-9) - 1e-9) < 0.05), 'both hands set down at twelve');
  ok(st.hands[0].om > 0 && st.hands[1].om < 0 && Math.abs(st.hands[1].om) > st.hands[0].om, 'the second hand is faster and turns the other way');
  ok(b.doors < 0.05 && E.bossPoints(sim).length <= 1, 'the doors stay shut');
  // escapement open between ticks only
  b.t = 60 * 30; tick(1);
  ok(!T.escOpen(b) && E.bossPoints(sim).length === 0, 'the escapement is locked on the tick');
  b.t = 60 * 30 + RG.lock; tick(1);
  ok(T.escOpen(b) && E.bossPoints(sim)[0].id === 2, 'and open between ticks');
  // the scissor between the hands is a danger, the opening gap is safe
  const h1 = st.hands[0], h2 = st.hands[1];
  h1.a = 0; h2.a = 0.5; st.t = 1e6;
  ok(E.danger(sim, h1.hx + Math.cos(0.25) * 100, h1.hy + Math.sin(0.25) * 100, 14, 60), 'the closing gap between the hands is a danger');
  ok(!E.danger(sim, h1.hx + Math.cos(3) * 100, h1.hy + Math.sin(3) * 100, 14, 60), 'the opening gap is safe');
  // a cuckoo tank on each chime, at most two
  st.t = 1; tick(1 + RG.hatch.warn + 1);
  const foes = () => sim.tanks.filter((t) => t.alive && t.team === 'e').length;
  ok(foes() === 1, `the cuckoo hatch released a tank (${foes()})`);
  for (let k = 0; k < 3; k++) { st.t = 1; tick(RG.hatch.warn + 2); }
  ok(foes() === 2, `at most two cuckoo tanks (${foes()})`);
  for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
  b.hp = 1; b.t = 60 * 40 + 30;
  sim.events.length = 0; E.strikeAt(sim, RG.esc.x, RG.esc.y, 10, 'shell'); note();
  ok(breaks.join() === '1,2' && b.trans === 190, 'barrier 2 breaks');
  tick(190);
  ok(b.phase === 3 && b.hp === 8 && b.free === 1 && starts.join() === '2,3', 'barrier 3: the pendulum swings free');
  ok(st.tables.every((tb) => Math.abs(tb.tw) === RG.tables) && st.hands.every((h) => h.steps === 2), 'turntables start, hands skip two steps');
  ok(Math.abs(st.hands[0].om - RG.om1 * RG.fast3) < 1e-9, 'and run faster');
  const tw = st.tables.map((tb) => tb.tw);
  st.t = 1; tick(1);
  ok(st.tables.every((tb, i) => tb.tw === -tw[i]), 'every turntable reverses on the chime');
  const p0 = E.bossPoints(sim)[0]; tick(10); const p1 = E.bossPoints(sim)[0];
  ok(p0 && p1 && p0.id === 3 && Math.hypot(p1.x - p0.x, p1.y - p0.y) > 10, 'the bob is the weak point and moves');
  // the bob hurts a grounded player and reaches a flying one
  sim.invulnerable = false;
  const bob = T.bobAt(b), pl = sim.player; pl.x = bob.x; pl.y = bob.y + 2; pl.iframes = 0;
  tick(2);
  ok(!pl.alive || sim.status === 'lost' || sim.events.some((e) => e.type === 'expTickerBob'), 'the swinging bob strikes a grounded tank');
  sim.invulnerable = true; pl.alive = true; sim.status = 'play'; pl.x = px(3); pl.y = px(12);
  const q = T.bobAt(b);
  ok(E.reach(sim, q.x, q.y, 10, 'air', 0) && E.danger(sim, q.x, q.y, 14, 20), 'the bob reaches a flying form and is a danger to enemies');
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  ok(pen[Math.floor(q.y / CELL) * COLS + Math.floor(q.x / CELL)] >= 20, 'its arc costs path weight');
  // the Bellow stalls the escapement
  E.bossAffect(sim, 'stun', { x: 800, y: 300, r: 200 }); tick(1);
  const a0 = st.hands[0].a, c0 = st.t; tick(10);
  ok(b.stun > 0 && Math.abs(st.hands[0].a - a0) < 1e-9 && st.t === c0, `a stun stalls the hands and the chime (${b.stun} ${st.hands[0].a - a0} ${st.t - c0})`);
  tick(80);
  b.hp = 1; sim.events.length = 0; E.strikeAt(sim, T.bobAt(b).x, T.bobAt(b).y, 10, 'shell'); note();
  ok(b.state === 'dying' && sim.events.some((e) => e.type === 'expTickerSpring'), 'the last barrier: the mainspring lets go');
  tick(1);
  ok(ex.state === 'play', 'the run is not won while the clock falls apart');
  tick(RG.die + 2);
  ok(b.state === 'dead' && ex.state === 'complete' && sim.status === 'won', `won after the collapse: ${ex.state}`);
  ok(st.hands.every((h) => h.fall >= 1), 'the hands fell');
}
// every form, and the plain tank, damages the Regulator through strike()
{
  const pts0 = BOSS.points, step0 = BOSS.step, hurt0 = BOSS.hurt;
  BOSS.points = () => [{ id: 2, x: RG.esc.x, y: RG.esc.y, r: RG.esc.r, open: true }];
  BOSS.step = () => {};
  const plan = [['fire', { fire: true }], ['primary', { primary: 'tap' }], ['secondary', { secondary: 'tap', secondaryHeld: true }], ['space', { space: 'tap', spaceHeld: 'half' }], ['shift', { shift: 'tap', mine: 'tap' }], ['burst', { fire: 'half' }]];
  const want = { tank: ['shell'], colossus: ['blast', 'power'], lumen: ['beam', 'power'], wyrm: ['power'], behemoth: ['beam'], dragon: ['power', 'cone'] };
  for (const form of Object.keys(want)) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, p = sim.player, hits = {};
    BOSS.hurt = (s, bb, pt, dmg, kind) => { hits[kind] = (hits[kind] || 0) + 1; return E.hurtBoss(s, bb, dmg, pt); };
    b.state = 'fight'; b.hp = b.max = 1e6;
    for (const h of sim.exp.ticker.hands) h.lift = 1;
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    for (const [, keys] of plan) {
      p.x = form === 'dragon' ? 560 : 690; p.y = 300;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: RG.esc.x, ay: RG.esc.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    ok(p.form === form && want[form].every((k) => hits[k] > 0), `${form}: ${JSON.stringify(hits)}, expected ${want[form]}`);
  }
  BOSS.points = pts0; BOSS.step = step0; if (hurt0) BOSS.hurt = hurt0; else delete BOSS.hurt;
}
say('three barriers with their own weak points and transitions, the cuckoo, the bob, the stall, the win; six forms');

// ---------------------------------------------------------------- 7. render and audio
section('7. render and audio');
{
  RY.Audio.init();
  const VIEW = M.view('ticker'), SOUND = M.sound('ticker'), seen = {};
  for (const k of ['consume', 'update', 'drawFloor', 'drawWalls', 'drawAbove', 'drawHud', 'drawBoss', 'drawBossAbove', 'bossUpdate']) { const f = VIEW[k]; VIEW[k] = function (...a) { seen[k] = (seen[k] || 0) + 1; return f.apply(this, a); }; }
  for (const r of [0, 4]) {
    const sim = room(r);
    if (r === 4) fight(sim);
    sim.exp.ticker.t = 50; step(sim, 60);
    for (const e of sim.events) RY.RenderExp.consume(e, sim);
    RY.RenderExp.consume({ type: 'expTickerChime', n: 1, x: 500, y: 20 }, sim);
    RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); RY.RenderExp.drawHud(env.ctx, sim);
    RY.Audio.expScene(sim, true); RY.Audio.expStep({ root: 48, stab: [60, 64, 67] }, 4, 0, 0, 'game'); RY.Audio.bossStep(env.ctx, { root: 48, stab: [60, 64, 67] }, 0, 0, 0);
  }
  ok(Object.keys(seen).length === 9, `render layers reached: ${Object.keys(seen)}`);
  const names = ['expTickerChime', 'expTickerCrush', 'expTickerBolt', 'expTickerDoors', 'expTickerSlam', 'expTickerCuckoo', 'expTickerSpring', 'expTickerFall', 'expTickerCollapse'];
  ok(names.every((n) => M.sfx(n, { open: true, n: 2 })), 'every sound routes to the mod');
  const sim = room(0);
  const texts = env.drawn((c) => RY.Expedition.UI.drawHud(c, sim));
  ok(texts.some((s) => /^CHIME \d+$/.test(s)), `HUD chime countdown: ${texts.filter((s) => /CHIME/.test(s))}`);
  for (const r of [0, 1, 2, 3, 4]) { const s = room(r); for (let i = 0; i < 5; i++) { step(s, 30); RY.Render.drawWorld(env.ctx, s); } }
  ok(true, 'every room draws');
  RY.Render.reset();
}

// ---------------------------------------------------------------- 8. scripted clear with the plain tank
section('8. scripted clear');
const DIRV = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
function makeBot() {
  const m = { path: [], goal: null };
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, inp = { mx: 0, my: 0 };
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e');
    const b = ex.boss, rm = ex.room;
    let goal = null, aimAt = null, shoot = false;
    if (b && b.state === 'fight') {
      const spot = b.phase === 2 ? [18, 8] : [19, 11];
      goal = spot;
      const pts = E.bossPoints(sim);
      if (pts.length) {
        let tx = pts[0].x, ty = pts[0].y;
        if (!pts[0].rect) tx = Math.min(tx, 796);
        if (pts[0].rect) { tx = 798; ty = Math.max(400, Math.min(545, p.y)); }
        if (b.phase === 3) { let q = T.bobAt(b); for (let k = 0; k < 3; k++) { const tt = Math.hypot(q.x - p.x, q.y - p.y) / p.def.shellSpeed; q = T.bobAt(b, TAU / RG.pend.per * tt); } tx = q.x; ty = q.y; }
        if (S.lineClear(sim, p.x, p.y, tx, ty) && Math.hypot(tx - p.x, ty - p.y) < 420) { aimAt = [tx, ty]; shoot = true; }
      }
    }
    if (!aimAt && foes.length) {
      foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
      const f = foes[0], d = Math.hypot(f.x - p.x, f.y - p.y);
      if (!goal && (ex.shut || b) && !(S.lineClear(sim, p.x, p.y, f.x, f.y) && d < 420)) goal = [Math.min(COLS - 2, Math.max(1, Math.floor(f.x / CELL))), Math.min(ROWS - 2, Math.max(1, Math.floor(f.y / CELL)))];
      if (d < 520) { aimAt = [f.x, f.y]; shoot = true; }
    }
    if (!goal && rm.exit) {
      const cs = E.openingCells(rm.exit.side, rm.exit.at, rm.exit.n), c = cs[cs.length >> 1], dv = DIRV[rm.exit.side];
      goal = [Math.min(COLS - 2, Math.max(1, c[0] - (c[0] === COLS - 1 ? 1 : 0) + (c[0] === 0 ? 1 : 0))), Math.min(ROWS - 2, Math.max(1, c[1] - (c[1] === ROWS - 1 ? 1 : 0) + (c[1] === 0 ? 1 : 0)))];
      const gx = (goal[0] + 0.5) * CELL, gy = (goal[1] + 0.5) * CELL;
      if (Math.hypot(p.x - gx, p.y - gy) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; }
      if (m.through) { if (aimAt) { inp.ax = aimAt[0]; inp.ay = aimAt[1]; inp.fire = shoot; } return inp; }
    } else m.through = false;
    if (goal) {
      if (!m.goal || m.goal[0] !== goal[0] || m.goal[1] !== goal[1] || ex.ticks % 12 === 0) { m.goal = goal; m.path = RY.AI.astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), goal[0], goal[1]); }
      while (m.path.length > 1 && Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 16) m.path.shift();
      const w = m.path[0];
      if (w && Math.hypot(w.x - p.x, w.y - p.y) > 6) { const dx = w.x - p.x, dy = w.y - p.y, l = Math.hypot(dx, dy); inp.mx = dx / l; inp.my = dy / l; }
    }
    if (aimAt) { inp.ax = aimAt[0]; inp.ay = aimAt[1]; inp.fire = shoot; }
    return inp;
  };
}
{
  const sim = mk({ seed: 41, invulnerable: true }), bot = makeBot(), rooms = [];
  let lastRi = 0, rt = 0, t = 0, fail = '', phaseT = [0, 0, 0, 0];
  while (sim.exp.state === 'play' && sim.status !== 'won' && t < 60000) {
    E.update(sim, bot(sim)); t++; rt++;
    if (sim.exp.boss && sim.exp.boss.state === 'fight') phaseT[sim.exp.boss.phase]++;
    if (sim.exp.ri !== lastRi) { rooms.push(rt); lastRi = sim.exp.ri; rt = 0; }
    if (rt > (sim.exp.ri === 4 ? 25000 : 6000)) { fail = `stuck in room ${sim.exp.ri + 1}`; break; }
  }
  const secs = rt / 60;
  say(`plain tank bot: ${fail || 'complete'}; room ticks ${rooms.join('/')}, boss ${rt} (${secs.toFixed(0)} s; barriers ${phaseT.slice(1).map((v) => (v / 60).toFixed(0) + ' s').join(', ')}), crushes taken ${sim.exp.ticker.crushes}`);
  ok(!fail && sim.exp.state === 'complete' && sim.status === 'won', `the scripted plain tank clears all five rooms ${fail}`);
  ok(secs > 25 && secs < 300, `the invulnerable bot's boss fight lasts ${secs.toFixed(0)} s`);
  ok(sim.exp.best === 5, 'best room 5');
}
{
  // vulnerable bot: finite state and always on valid floor
  let bad = 0;
  for (let ri = 0; ri < 5; ri++) {
    const sim = mk({ seed: 60 + ri }); if (ri) E.loadRoom(sim, ri, 'restart');
    const bot = makeBot(); let msg = '';
    for (let t = 0; t < 2400 && !msg; t++) {
      if (sim.exp.state === 'failed') { sim.exp.lives = 3; sim.exp.state = 'play'; E.loadRoom(sim, sim.exp.ri, 'restart'); }
      if (sim.exp.state === 'complete') break;
      E.update(sim, bot(sim));
      const p = sim.player;
      for (const q of sim.tanks) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) msg = 'tank not finite';
      if (p.alive && !sim.exp.slide) { const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL); const tl = cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? TT.FLOOR : sim.grid[cy][cx]; if (tl === TT.WALL || tl === TT.PIT) msg = `player inside tile ${tl} at ${cx},${cy}`; }
    }
    if (msg) { bad++; console.log(`  FAIL: room ${ri + 1}: ${msg}`); }
  }
  ok(bad === 0, 'a vulnerable bot for 40 s per room: finite state, always on floor');
}

// ---------------------------------------------------------------- 9. co-op round trip
section('9. co-op');
{
  const vt = env.vt, rng = S.mulberry32(3);
  const lb = N.loopback({ latency: 60, jitter: 10, loss: 0, rng });
  vt.now = 0; vt.timers.length = 0;
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
  const host = new CN.Host(lb.a, { code: 'TICKER', best: RY.LEVELS.length, seed: 5, store: store() });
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
  ok(gx().ticker && gx().ticker.hands.length === 1 && gx().ticker.tables.length === 1, 'the mirror builds the room state');
  hx().ticker.t = 30;
  ok(run(3000, () => hx().ticker.n >= 1 && gx().ticker.n === hx().ticker.n), `chime count on the guest: ${gx().ticker.n}/${hx().ticker.n}`);
  run(600);
  const da = Math.abs(((gx().ticker.hands[0].a - hx().ticker.hands[0].a + Math.PI) % TAU + TAU) % TAU - Math.PI);
  ok(da < 0.08, `the hand's angle on the guest (off by ${da.toFixed(3)})`);
  const dr = Math.abs(((gx().ticker.tables[0].rot - hx().ticker.tables[0].rot + Math.PI) % TAU + TAU) % TAU - Math.PI);
  ok(dr < 0.1, `turntable rotation mirrored (off by ${dr.toFixed(3)})`);
  ok(seen.some((e) => e.type === 'expTickerChime'), 'the chime event reaches the guest');
  // straight to the Regulator
  E.loadRoom(host.sim, 4, 'restart'); host.roomChange('restart');
  ok(run(4000, () => gx().boss && gx().boss.mod === 'ticker' && hx().boss.state === 'fight' && gx().boss.state === 'fight'), `boss on the guest: ${gx().boss && gx().boss.state}`);
  hx().boss.hp = 3;
  run(1500, () => gx().boss.hp === 3);
  ok(gx().boss.hp === 3 && gx().ticker.hands.length === 1 && gx().ticker.hands[0].boss, 'boss pack/unpack and its hand');
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '')); };
  const hb = hx().boss;
  // hits are shells fired inside a host tick, so their events go out with that tick
  const shoot = (x, y, ang) => S.spawnShell(host.sim, { x, y, ang, speed: 4, ric: 0, owner: host.sim.player.id, team: 'p' });
  hb.doors = 1; hb.doorT = 200; hb.hp = 1; shoot(770, 470, 0);
  ok(run(6000, () => gx().boss.phase === 2 && gx().boss.trans === 0 && gx().ticker.hands.length === 2) && gs.has('1t'), `guest phases ${[...gs]}`);
  hb.hp = 1; hb.lastHp = 1; hb.t = 60 * 50 + 21; shoot(770, 300, 0);
  ok(run(6000, () => gx().boss.phase === 3 && gx().boss.trans === 0 && gx().boss.free === 1) && gs.has('2t'), `guest phase 3: ${[...gs]}`);
  ok(run(3000, () => gx().ticker.tables.some((tb) => Math.abs(tb.om) > 0.001)), 'the guest\'s turntables turn');
  hb.hp = 1; const q = T.bobAt(hb, TAU / RG.pend.per); shoot(q.x, q.y, 0);
  ok(run(9000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Regulator' && res.rooms === 5, `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName, rooms: res.rooms })}`);
  ok(['expBossBreak', 'expBossPhase', 'expTickerSlam', 'expTickerOverwind', 'expTickerSpring'].every((t) => seen.some((e) => e.type === t)), `boss events on the guest: ${[...new Set(seen.map((e) => e.type))].filter((t) => /Ticker|Boss/.test(t))}`);
}

console.log(failures ? `\nEXP TICKER FAILED (${failures} of ${checks} checks)` : `\nEXP TICKER PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
