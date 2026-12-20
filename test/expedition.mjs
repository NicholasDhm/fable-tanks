import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
const ctx = vm.createContext({ console, Math, localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
for (const f of ['config', 'levels', 'ai', 'sim', 'lumen', 'rooms', 'hazards', 'expedition']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, E = RY.Expedition, HZ = RY.Hazards, C = RY.CFG, EX = RY.EX, DC = RY.DC, LU = RY.LU;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TT = C.TILE;
const EXPS = RY.Rooms.EXPEDITIONS, BO = EX.BOSS;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } };
const section = (t) => console.log('\n' + t);
const fin = Number.isFinite;

// a bare room for scenario tests: expedition 1, room 1, everything cleared
function arena(ei = 0, ri = 0, o = {}) {
  const sim = E.create(ei, Object.assign({ seed: 5 }, o));
  if (ri !== 0) E.loadRoom(sim, ri, 'restart');
  return sim;
}
function clearRoom(sim) {
  const ex = sim.exp;
  sim.tanks = [sim.player]; sim.shells = []; sim.mines = []; sim.mortars = [];
  ex.barrels = []; ex.pickups = []; ex.sl = []; ex.gates = []; ex.carry = []; ex.pre = [];
  if (ex.shut) { for (const [cx, cy] of ex.shut.cells) sim.grid[cy][cx] = TT.FLOOR; ex.shut = null; }
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) sim.grid[y][x] = TT.FLOOR;
  ex.floor = new Uint8Array(COLS * ROWS); ex.proof = new Uint8Array(COLS * ROWS);
  ex.beltOn = true;
  sim.status = 'play';
  return sim;
}
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const evCount = (sim, n, type, inp) => { let c = 0; for (let i = 0; i < n; i++) { E.update(sim, inp || {}); for (const e of sim.events) if (e.type === type) c++; } return c; };
const setClock = (sim, g, u) => { sim.exp.clock = ((u - g.ph) % 300 + 300) % 300; };
const gateOf = (def, sim, isProof) => HZ.makeGate(Object.assign({ th: 1, ph: 0 }, def), 77, isProof || (() => false), false);
const cellOf = (x, y) => [Math.floor(x / CELL), Math.floor(y / CELL)];
const tankAt = (sim, type, x, y, team) => { const t = S.addTank(sim, type, x, y, team || 'e'); t.frozen = true; t.grace = 999; return t; };

// ---------------------------------------------------------------- 1. rooms
section('1. rooms');
const windows = {}, forced = {};
const bfs = (grid, start, goalFn) => {
  const seen = new Set([start[1] * COLS + start[0]]), q = [start];
  while (q.length) {
    const [x, y] = q.pop();
    if (goalFn && goalFn(x, y)) return { seen, hit: [x, y] };
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = ny * COLS + nx;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || seen.has(k) || grid[ny][nx] !== TT.FLOOR) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  return { seen, hit: null };
};

// earliest-arrival search over (cell, time slot) with beams padded by `pad` ticks; true when the exit can be reached
function planner(grid, gates, start, goals, pad) {
  const SL = 3, NS = 100, N = COLS * ROWS, seen = new Uint8Array(N * NS);
  const lit = gates.map((g) => g.cells);
  const unsafe = (cell, t0, dur) => {
    for (let i = 0; i < gates.length; i++) {
      if (!lit[i].has(cell)) continue;
      const g = gates[i], L = dur + 2 * pad;
      if (L >= 252) return true;
      const u0 = (((t0 - pad + g.ph) % 300) + 300) % 300;
      if (u0 < 48 || u0 + L > 300) return true;
    }
    return false;
  };
  const q = [[start, 0, 0]];
  seen[start * NS] = 1;
  let head = 0;
  const goal = new Set(goals);
  const moves = [[1, 0, 7], [-1, 0, 7], [0, 1, 7], [0, -1, 7], [1, 1, 10], [1, -1, 10], [-1, 1, 10], [-1, -1, 10]];
  while (head < q.length) {
    const [cell, slot, t] = q[head++];
    if (goal.has(cell)) return true;
    const cx = cell % COLS, cy = (cell / COLS) | 0, t0 = slot * SL;
    if (!unsafe(cell, t0, SL)) {
      const ns = (slot + 1) % NS, k = cell * NS + ns;
      if (!seen[k]) { seen[k] = 1; q.push([cell, ns, t + 1]); }
    }
    for (const [dx, dy, d] of moves) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || grid[ny][nx] !== TT.FLOOR) continue;
      if (dx && dy && (grid[cy][nx] !== TT.FLOOR || grid[ny][cx] !== TT.FLOOR)) continue;
      const nc = ny * COLS + nx, dur = d * SL;
      if (unsafe(cell, t0, dur) || unsafe(nc, t0, dur)) continue;
      const ns = (slot + d) % NS, k = nc * NS + ns;
      if (!seen[k]) { seen[k] = 1; q.push([nc, ns, t + d]); }
    }
  }
  return false;
}

EXPS.forEach((def, ei) => {
  ok(def.rooms.length === 5, `${def.id}: 5 rooms`);
  def.rooms.forEach((rm, ri) => {
    const tag = `${def.id}#${ri + 1} ${rm.name}`;
    const pr = E.parseRoom(def, ri);
    ok(pr.errors.length === 0, `${tag}: parse errors ${pr.errors}`);
    ok(rm.rows.length === ROWS && rm.rows.every((r) => r.length === COLS), `${tag}: 26x16`);
    const open = new Set();
    for (const o of [pr.exit, pr.enter]) if (o) for (const [cx, cy] of o.cells) open.add(cy * COLS + cx);
    let bad = 0;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (!(x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1)) continue;
      const wantOpen = open.has(y * COLS + x), isOpen = rm.rows[y][x] === '.';
      if (wantOpen !== isOpen) bad++;
    }
    ok(bad === 0, `${tag}: border walled except the declared openings (${bad} wrong)`);
    if (ri < 4) {
      const nx = E.parseRoom(def, ri + 1);
      ok(pr.exit && nx.enter && pr.exit.cells.length === nx.enter.cells.length && pr.exit.cells.every(([a, b], i) => nx.enter.cells[i][0] === (pr.exit.side === 'R' ? 0 : pr.exit.side === 'L' ? COLS - 1 : a) && nx.enter.cells[i][1] === (pr.exit.side === 'B' ? 0 : pr.exit.side === 'T' ? ROWS - 1 : b)), `${tag}: exit matches the next entrance`);
      ok(pr.exit.n >= 2 && pr.exit.n <= 3, `${tag}: opening 2-3 cells wide`);
    } else ok(!pr.exit && rm.boss, `${tag}: boss room has no exit`);
    ok((ri === 0) === !!pr.player, `${tag}: player spawn only in room 1`);
    const g = pr.grid;
    for (const e of pr.enemies) ok(g[e.cy][e.cx] === TT.FLOOR, `${tag}: ${e.type} spawn on floor`);
    for (const b of pr.barrels.concat(pr.pickups)) ok(g[b.cy][b.cx] === TT.FLOOR, `${tag}: item on floor`);
    // load it and look at the live objects
    const sim = arena(ei, ri);
    const ex = sim.exp, p = sim.player;
    const start = cellOf(p.x, p.y);
    ok(sim.grid[start[1]][start[0]] === TT.FLOOR, `${tag}: arrival cell is floor`);
    const grid0 = pr.grid;
    const exitCells = pr.exit ? pr.exit.cells.map(([cx, cy]) => cy * COLS + cx) : [];
    const r = bfs(grid0, start, null);
    if (exitCells.length) ok(exitCells.some((k) => r.seen.has(k)), `${tag}: entrance to exit route exists`);
    for (const e of pr.enemies) ok(r.seen.has(e.cy * COLS + e.cx), `${tag}: ${e.type} at ${e.cx},${e.cy} reachable`);
    if (rm.boss) ok(r.seen.has(7 * COLS + 10), `${tag}: arena reachable`);
    // gates
    const gates = ex.gates.concat(ex.carry);
    for (const gt of rm.gates) {
      const edge = gt.w === 'L' ? [0, gt.at] : gt.w === 'R' ? [COLS - 1, gt.at] : gt.w === 'T' ? [gt.at, 0] : [gt.at, ROWS - 1];
      const span = [];
      for (let k = 0; k < gt.th; k++) span.push(gt.w === 'L' || gt.w === 'R' ? [edge[0], edge[1] + k] : [edge[0] + k, edge[1]]);
      ok(span.every(([cx, cy]) => !open.has(cy * COLS + cx) && cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && rm.rows[cy][cx] === '#'), `${tag}: emitter sits on wall, clear of openings`);
    }
    ok(gates.every((q) => q.cells.size > 0), `${tag}: every gate lights cells`);
    if (gates.length) {
      const sc = start[1] * COLS + start[0];
      ok(gates.every((q) => !q.cells.has(sc)), `${tag}: arrival cell is outside every beam`);
      const goals = exitCells.length ? exitCells : [];
      if (goals.length) {
        let best = -1;
        for (let pad = 0; pad <= 120; pad += 3) { if (planner(grid0, gates, sc, goals, pad)) best = pad; else break; }
        windows[tag] = best;
        const solid = pr.grid.map((row, y) => row.map((v, x) => (gates.some((q) => q.cells.has(y * COLS + x)) ? TT.WALL : v)));
        const free = bfs(solid, start, null);
        forced[tag] = !exitCells.some((k) => free.seen.has(k));
        ok(forced[tag], `${tag}: the exit cannot be reached without crossing a beam line`);
        ok(best >= 15, `${tag}: crossing keeps a 0.25 s safety margin (margin ${best} ticks)`);
      }
    }
  });
});
console.log('  tightest Lance Gate window per room (beam-off time the route must use, with the margin it keeps either side):');
for (const [k, m] of Object.entries(windows)) console.log(`    ${k.padEnd(34)} ${((252 - 2 * m) / 60).toFixed(2)} s  (margin ${(m / 60).toFixed(2)} s each side)`);

if (process.argv.includes('--rooms')) { console.log(`\nchecks ${checks}, failures ${failures}`); process.exit(failures ? 1 : 0); }

// ---------------------------------------------------------------- 2. rooms that continue
section('2. transitions, sealed rooms, lives');
{
  const sim = arena(0, 0);
  const ex = sim.exp, p = sim.player;
  ok(ex.ri === 0 && ex.lives === 3, 'starts in room 1 with 3 lives');
  clearRoom(sim);
  p.x = W - 50; p.y = 7 * CELL + 20;
  const y0 = p.y;
  const shell = S.spawnShell(sim, { x: W - 30, y: 7 * CELL + 5, ang: 0, speed: 4.8, ric: 3, owner: 99, team: 'e' });
  let slid = false;
  for (let i = 0; i < 40 && ex.ri === 0; i++) E.update(sim, { mx: 1, my: 0 });
  ok(ex.ri === 1, 'driving through the opening enters room 2');
  ok(Math.abs(sim.player.y - y0) < 4 && sim.player.x > CELL && sim.player.x < 2 * CELL + 10, `player arrives just inside the matching opening (${sim.player.x | 0},${sim.player.y | 0})`);
  ok(ex.slide && ex.slide.dur === 30 && ex.slide.dir === 'R', 'a 0.5 s scroll in the direction of travel starts');
  ok(!sim.shells.includes(shell) && sim.shells.length === 0, 'shells leave the room through the opening');
  const x0 = sim.player.x;
  step(sim, 50, { mx: 1, my: 0 });
  ok(!ex.slide && sim.player.x > x0 + 20, 'the scroll ends and play resumes');
  ok(ex.back.cells.every(([cx, cy]) => sim.grid[cy][cx] === TT.WALL), 'the way back shuts behind the player');
  step(sim, 200, { mx: -1, my: 0 });
  ok(sim.player.x > CELL + 6 && ex.ri === 1, 'the way back cannot be used');
  ok(ex.best === 2, 'best room reached is tracked');
}
{
  // sealed room: exit stays shut until every hostile is down
  const sim = arena(0, 2), ex = sim.exp, p = sim.player;
  ok(ex.shut && ex.shut.state === 'closed' && ex.shut.cells.every(([cx, cy]) => sim.grid[cy][cx] === TT.WALL), 'sealed room starts with the shutter down');
  p.x = W - 60; p.y = 7.5 * CELL; sim.invulnerable = true;
  for (const t of sim.tanks) if (t.team === 'e') t.frozen = true;
  step(sim, 60, { mx: 1, my: 0 });
  ok(ex.ri === 2, 'a closed shutter holds the player in');
  const foes = sim.tanks.filter((t) => t.team === 'e');
  foes.slice(0, -1).forEach((t) => { t.alive = false; });
  step(sim, 5);
  ok(ex.shut.state === 'closed', 'one hostile left keeps the shutter shut');
  foes[foes.length - 1].alive = false;
  let opened = 0;
  for (let i = 0; i < 5; i++) { E.update(sim, {}); for (const e of sim.events) if (e.type === 'expShutter' && e.open) opened++; }
  ok(opened === 1 && ex.shut.state !== 'closed', 'the shutter folds away once all hostiles are destroyed');
  step(sim, 60, { mx: 1, my: 0 });
  ok(ex.ri === 3, 'then the room can be left');
}
{
  // death restarts the room, costs a life, resets its enemies
  const sim = arena(0, 1), ex = sim.exp;
  const n0 = sim.tanks.filter((t) => t.team === 'e').length;
  sim.tanks.filter((t) => t.team === 'e').forEach((t) => { t.alive = false; });
  sim.player.x = 300; sim.player.y = 300;
  S.damageTank(sim, sim.player, 1);
  ok(!sim.player.alive, 'the player dies');
  step(sim, EX.DEATH + 3);
  ok(ex.lives === 2 && ex.ri === 1 && sim.player.alive && sim.status === 'play', 'death restarts the current room with one life fewer');
  ok(sim.tanks.filter((t) => t.team === 'e' && t.alive).length === n0, 'its enemies are back');
  ok(sim.player.x < 100, 'the player is back at the entrance');
  for (let k = 0; k < 2; k++) { S.damageTank(sim, sim.player, 1); step(sim, EX.DEATH + 3); }
  ok(ex.lives === 0 && ex.state === 'failed', '0 lives ends the expedition');
  const prog = E.saveProgress('test_x', 3, false, 0);
  ok(prog && prog.best === 3, 'progress is saved per expedition');
}

// ---------------------------------------------------------------- 3. unseen shooters
section('3. unseen shooters');
{
  const sim = arena(0, 1), ex = sim.exp, p = sim.player;
  ok(ex.pre.length === 1 && ex.pre[0].cx === 5 && ex.pre[0].cy === 7, 'the next room\'s flagged sentry is simulated');
  sim.tanks.filter((t) => t.team === 'e').forEach((t) => { t.alive = false; });
  ex.gates = []; ex.carry = [];
  p.x = W - 140; p.y = 7 * CELL + 20; sim.invulnerable = true;
  let glints = 0, first = null, seenInRoom = 0;
  for (let i = 0; i < 700; i++) {
    E.update(sim, {});
    for (const e of sim.events) if (e.type === 'expGlint') glints++;
    for (const s of sim.shells) if (s.unseen && !first) first = { x: s.x, y: s.y, vx: s.vx, vy: s.vy, owner: s.owner, tick: i };
  }
  ok(glints >= 2, `muzzle glints warn before shots (${glints})`);
  ok(first && first.x > W - 14 && Math.abs(first.vx) > 2 && first.vx < 0, `a shell emerges from the doorway heading in (${first && first.x | 0})`);
  ok(first && first.y > 6 * CELL && first.y < 9 * CELL && first.owner < 0, 'it comes from the sentry\'s line, not from nowhere');
  // arrival: the same sentry stands where the shots came from
  p.x = W + 5; step(sim, 1, { mx: 1, my: 0 });
  const t = sim.tanks.find((q) => q.unseen && q.alive);
  ok(ex.ri === 2 && t && t.type === 'sentry' && Math.abs(t.x - 5.5 * CELL) < 1 && Math.abs(t.y - 7.5 * CELL) < 1, 'entering the next room, that sentry is there at the shot origin');
  ok(t && Math.abs(S.wrap(t.turret - Math.PI)) < 1.2, 'and still faces the way it was shooting');
}
{
  // a closed shutter blocks the line of fire
  const sim = arena(0, 1), ex = sim.exp, p = sim.player;
  sim.tanks.filter((t) => t.team === 'e').forEach((t) => { t.alive = false; });
  ex.gates = [];
  for (const [cx, cy] of E.parseRoom(ex.def, 1).exit.cells) sim.grid[cy][cx] = TT.WALL;
  p.x = W - 140; p.y = 7 * CELL + 20; sim.invulnerable = true;
  let g = 0; for (let i = 0; i < 400; i++) { E.update(sim, {}); for (const e of sim.events) if (e.type === 'expGlint') g++; }
  ok(g === 0, 'no glints through a closed opening');
}

// ---------------------------------------------------------------- 4. Lance Gates
section('4. Lance Gates');
{
  const g = HZ.makeGate({ w: 'L', at: 7, th: 1, ph: 0 }, 1, () => false, false), g2 = HZ.makeGate({ w: 'T', at: 10, th: 2, ph: 100 }, 2, () => false, false);
  let charge = 0, fire = 0, idle = 0, fires = [], ch2 = [];
  let prevS = 'idle';
  for (let t = 0; t < 900; t++) {
    const s = HZ.gateState(g, t).s; if (s === 'charge') charge++; else if (s === 'fire') fire++; else idle++;
    if (s === 'fire' && prevS !== 'fire') fires.push(t); prevS = s;
  }
  ok(fires.join() === '0,300,600', `fires every 5 s: ${fires}`);
  ok(charge === 360 && fire === 144 && idle === 396, `2 s charge (${charge / 3}), 48-tick beam (${fire / 3}) per cycle`);
  let f2 = []; prevS = 'idle';
  for (let t = 0; t < 700; t++) { const s = HZ.gateState(g2, t).s; if (s === 'fire' && prevS !== 'fire') f2.push(t); prevS = s; }
  ok(f2.join() === '200,500', `phase offsets are respected: ${f2}`);
  ok(g.rects.length === 1 && g.rects[0].x0 === 0 && g.rects[0].x1 === W && g.rects[0].y1 - g.rects[0].y0 === CELL, 'a row beam spans wall to wall, one cell thick');
  ok(g2.rects.length === 2 && g2.rects.every((r) => r.y0 === 0 && r.y1 === H) && g2.rects[1].x1 - g2.rects[0].x0 === 2 * CELL, 'a column beam spans floor to ceiling, two cells thick');
}
{
  // damage to everything in the line
  const sim = clearRoom(arena(0, 0));
  const ex = sim.exp;
  sim.grid[7][10] = TT.BREAK;
  const g = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false);
  ex.gates = [g];
  const y = 5.5 * CELL;
  const pl = sim.player; pl.x = 100; pl.y = y;
  const enemy = tankAt(sim, 'twin', 300, y), boss = tankAt(sim, 'warden', 500, y);
  const safe = tankAt(sim, 'twin', 300, 8.5 * CELL);
  const mine = { id: 900, x: 700, y, owner: 1, team: 'e', age: 0, alive: true, nextBeep: 999 }; sim.mines.push(mine);
  const sh = S.spawnShell(sim, { x: 900, y: y + 3, ang: Math.PI / 2, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  sim.grid[5][12] = TT.BREAK;
  ex.barrels.push({ id: 901, x: 600, y, alive: true, fuse: -1, fall: 0 });
  setClock(sim, g, 270);
  for (let i = 0; i < 12; i++) E.update(sim, {});
  ok(pl.alive, 'the player is safe while the beam is only charging');
  step(sim, 40);
  ok(!pl.alive, 'the beam destroys the normal tank');
  ok(!enemy.alive && !boss.alive, 'enemy tanks (even the Warden) are destroyed');
  ok(safe.alive, 'a tank outside the line is untouched');
  ok(!mine.alive, 'mines detonate');
  ok(!sh.alive, 'shells are removed');
  ok(sim.grid[5][12] === TT.FLOOR, 'breakable walls in the line are removed');
  ok(!ex.barrels.length || ex.barrels.every((b) => !b.alive), 'barrels in the line explode');
  step(sim, 60);
  ok(sim.grid[7][10] === TT.BREAK, 'breakables outside the line stay');
}
{
  // blocked only by beam-proof cover
  const sim = clearRoom(arena(0, 0)), ex = sim.exp;
  const y = 5.5 * CELL;
  const proof = (cx, cy) => cx === 8 && cy === 5;
  sim.grid[5][8] = TT.WALL; ex.proof[5 * COLS + 8] = 1;
  sim.grid[5][14] = TT.WALL;
  const g = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, proof, false);
  ex.gates = [g];
  ok(g.rects[0].x1 === 8 * CELL, 'a beam-proof block ends the beam');
  const behind = tankAt(sim, 'twin', 12 * CELL, y), before = tankAt(sim, 'twin', 4 * CELL, y), pl = sim.player; pl.x = 300; pl.y = 8 * CELL; sim.invulnerable = true;
  setClock(sim, g, 296);
  step(sim, 14);
  ok(before.alive === false && behind.alive, 'cover behind a beam-proof block is safe');
  // an ordinary wall does not stop it
  const g2 = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 6, (cx, cy) => false, false);
  ex.gates = [g2]; ok(g2.rects[0].x1 === W, 'ordinary walls do not block');
  const behind2 = tankAt(sim, 'twin', 18 * CELL, y);
  setClock(sim, g2, 296); step(sim, 14);
  ok(!behind2.alive, 'a tank beyond an ordinary wall is still destroyed');
}
{
  // cross-room beam from the next room
  const sim = arena(1, 2), ex = sim.exp;
  ok(ex.carry.length === 1 && ex.carry[0].carry && ex.carry[0].at === 3 && ex.carry[0].th === 2, 'the next room\'s gate beam reaches this room through the opening (rows 3-4)');
  const g = ex.carry[0];
  ok(g.rects.length === 2 && g.rects[0].x0 === 0 && g.rects[0].x1 === W, 'it crosses the whole room');
  clearRoom(sim); ex.carry = [g];
  sim.player.x = 300; sim.player.y = 5.5 * CELL; sim.invulnerable = true;
  const hit = tankAt(sim, 'twin', 400, 3.5 * CELL), miss = tankAt(sim, 'twin', 400, 5.5 * CELL);
  let warn = 0;
  for (let i = 0; i < 301; i++) { setClock(sim, g, 180); break; }
  for (let i = 0; i < 125; i++) { E.update(sim, {}); if (HZ.gateState(g, ex.clock).s === 'charge') warn++; }
  ok(warn >= 100, 'its warning line is visible in this room during charge');
  ok(!hit.alive && miss.alive, 'the carried beam kills in rows 3-4 only');
}
{
  // powered forms pay their damage cost
  const sim = clearRoom(arena(0, 0, { mode: 'director' })), ex = sim.exp, p = sim.player;
  const g = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false); ex.gates = [g];
  p.x = 300; p.y = 5.5 * CELL;
  p.form = 'colossus'; p.xfT = DC.XF_DUR; p.xf = 1; p.armor = 3;
  setClock(sim, g, 290); step(sim, 70);
  ok(p.alive && p.armor === 2, `Colossus loses one armour pip per shot (armor ${p.armor})`);
  const sim2 = clearRoom(arena(0, 0, { mode: 'director' })), p2 = sim2.player;
  const g2 = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false); sim2.exp.gates = [g2];
  p2.x = 300; p2.y = 5.5 * CELL; p2.form = 'lumen'; p2.lxT = LU.XF_DUR; p2.lx = 1; p2.hover = true; p2.en = 100;
  setClock(sim2, g2, 290);
  let minEn = 100; for (let i = 0; i < 70; i++) { E.update(sim2, {}); minEn = Math.min(minEn, p2.en); }
  ok(p2.alive && p2.form === 'lumen' && Math.abs(minEn - 60) < 3, `the Lumen pays 40 energy (${minEn.toFixed(1)})`);
  const sim3 = clearRoom(arena(0, 0, { mode: 'director' })), p3 = sim3.player;
  const g3 = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false); sim3.exp.gates = [g3];
  p3.x = 300; p3.y = 5.5 * CELL; p3.form = 'lumen'; p3.lxT = LU.XF_DUR; p3.lx = 1; p3.hover = true; p3.en = 10;
  setClock(sim3, g3, 290); step(sim3, 70);
  ok(p3.alive && p3.form === 'tank', 'a drained Lumen collapses back to the tank instead of dying');
  // a jump over the beam is untouchable
  const sim4 = clearRoom(arena(0, 0, { mode: 'director' })), p4 = sim4.player;
  const g4 = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false); sim4.exp.gates = [g4];
  p4.x = 300; p4.y = 5.5 * CELL; p4.jump = { t: 0, sx: 300, sy: p4.y, ex: 300, ey: p4.y }; p4.z = 10;
  setClock(sim4, g4, 297); step(sim4, 2);
  ok(p4.alive, 'an airborne Colossus passes over the beam');
}


// ---------------------------------------------------------------- 5. barrels, ice, belts, sliders, pickups
section('5. floor and object hazards');
{
  const sim = clearRoom(arena(0, 0)), ex = sim.exp;
  const y = 8.5 * CELL;
  for (let i = 0; i < 3; i++) HZ.addBarrel(sim, 10 * CELL + i * 58, y, 0);
  HZ.addBarrel(sim, 10 * CELL, y + 2 * CELL, 0);
  const victim = tankAt(sim, 'twin', 10 * CELL + 3 * 58 + 20, y);
  const far = tankAt(sim, 'twin', 4 * CELL, 2.5 * CELL);
  sim.grid[8][10] = TT.BREAK; sim.grid[9][12] = TT.BREAK;
  sim.player.x = 3 * CELL; sim.player.y = 12.5 * CELL;
  S.spawnShell(sim, { x: 6 * CELL, y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  let booms = 0, firstAt = -1, lastAt = -1;
  for (let i = 0; i < 120; i++) { E.update(sim, {}); for (const e of sim.events) if (e.type === 'expBarrel') { booms++; if (firstAt < 0) firstAt = i; lastAt = i; } }
  ok(booms === 4, `a shot barrel chain-reacts through all barrels in reach (${booms}/4)`);
  ok(lastAt - firstAt >= 4, 'the chain unfolds over time, not in one tick');
  ok(!victim.alive && far.alive, 'the blast destroys tanks nearby only');
  ok(sim.grid[8][10] === TT.FLOOR, 'the blast removes breakable walls');
  ok(ex.barrels.length === 0, 'spent barrels are gone');
}
{
  // ice: coasting distance
  const run = (ice) => {
    const sim = clearRoom(arena(0, 0)), p = sim.player;
    if (ice) ex_floor(sim, 1);
    p.x = 200; p.y = 300; sim.invulnerable = true;
    step(sim, 40, { mx: 1, my: 0 });
    const x1 = p.x; let n = 0;
    while ((Math.abs(p.vx) > 0.06) && n < 400) { E.update(sim, {}); n++; }
    return { dist: p.x - x1, n };
  };
  function ex_floor(sim, v) { sim.exp.floor.fill(v); }
  const a = run(false), b = run(true);
  ok(b.dist > a.dist * 3, `ice multiplies the coasting distance (${a.dist.toFixed(1)} -> ${b.dist.toFixed(1)} px)`);
  // shells unaffected
  const sim = clearRoom(arena(0, 0)); sim.exp.floor.fill(1);
  const sh = S.spawnShell(sim, { x: 200, y: 300, ang: 0, speed: 4.8, ric: 0, owner: 99, team: 'e' });
  step(sim, 10);
  ok(Math.abs(sh.x - 248) < 1, 'shells ignore ice');
}
{
  const sim = clearRoom(arena(0, 0)), ex = sim.exp, p = sim.player;
  for (let x = 4; x < 20; x++) ex.floor[8 * COLS + x] = 2;
  const t = tankAt(sim, 'sentry', 10 * CELL, 8.5 * CELL); t.def = Object.assign({}, t.def, { speed: 0 });
  const mine = { id: 55, x: 10 * CELL, y: 8.5 * CELL, owner: 9, team: 'e', age: 0, alive: true, nextBeep: 99999 }; sim.mines.push(mine);
  const tx = t.x, mx = mine.x;
  p.x = 3 * CELL; p.y = 3 * CELL; sim.invulnerable = true;
  step(sim, 60);
  ok(Math.abs(t.x - tx - 60 * EX.BELT) < 4 && Math.abs(t.y - 8.5 * CELL) < 1, `a conveyor carries tanks (${(t.x - tx).toFixed(1)} px in 1 s)`);
  ok(Math.abs(mine.x - mx - 60 * EX.BELT) < 4, 'and mines');
  const off = tankAt(sim, 'sentry', 10 * CELL, 12.5 * CELL); const oy = off.x; step(sim, 30);
  ok(off.x === oy, 'tanks off the belt do not move');
}
{
  // sliding walls
  const sim = clearRoom(arena(0, 0)), ex = sim.exp, p = sim.player;
  p.x = 3 * CELL; p.y = 3 * CELL; sim.invulnerable = true;
  const sl = HZ.makeSlider({ cx: 8, cy: 8, ax: 'x', len: 4, per: 360, ph: 0 }, ex.clock);
  ex.sl = [sl];
  let maxErr = 0, minPos = 1e9, maxPos = -1e9;
  for (let i = 0; i < 800; i++) { E.update(sim, {}); maxErr = Math.max(maxErr, Math.abs(sl.pos - HZ.slideTarget(sl, ex.clock))); minPos = Math.min(minPos, sl.pos); maxPos = Math.max(maxPos, sl.pos); }
  ok(maxErr < 2.6 && maxPos > 3.9 * CELL && minPos < 1, `blocks follow their timetable (max error ${maxErr.toFixed(2)} px, travel ${(maxPos - minPos) / CELL} cells)`);
  // pushing
  sl.pos = 0; ex.clock = 0; const t = tankAt(sim, 'twin', 8 * CELL + CELL + 18, 8.5 * CELL);
  for (let i = 0; i < 100; i++) E.update(sim, {});
  const r = HZ.slideRect(sl);
  ok(t.alive && t.x > r.x1 + t.r - 1, `a tank in the path is shoved ahead (${t.x.toFixed(0)} > ${(r.x1 + t.r).toFixed(0)})`);
  // trapped: wall behind the tank, the block waits and nothing is crushed
  const sim2 = clearRoom(arena(0, 0)), ex2 = sim2.exp; sim2.player.x = 3 * CELL; sim2.player.y = 3 * CELL; sim2.invulnerable = true;
  const s2 = HZ.makeSlider({ cx: 8, cy: 8, ax: 'x', len: 4, per: 360, ph: 0 }, 0); ex2.sl = [s2];
  sim2.grid[8][11] = TT.WALL; sim2.grid[7][11] = TT.WALL; sim2.grid[9][11] = TT.WALL;
  const t2 = tankAt(sim2, 'twin', 10.5 * CELL, 8.5 * CELL);
  let maxPos2 = 0, bad = 0;
  for (let i = 0; i < 400; i++) { E.update(sim2, {}); maxPos2 = Math.max(maxPos2, s2.pos); const rr = HZ.slideRect(s2); if (Math.hypot(t2.x - Math.min(Math.max(t2.x, rr.x0), rr.x1), t2.y - Math.min(Math.max(t2.y, rr.y0), rr.y1)) < t2.r - 1) bad++; }
  ok(t2.alive && bad === 0, 'a fully trapped tank is never crushed or overlapped');
  ok(maxPos2 < 3 * CELL, `the block waits instead (stopped at ${(maxPos2 / CELL).toFixed(1)} cells)`);
  // shells bounce
  const sim3 = clearRoom(arena(0, 0)); sim3.player.x = 3 * CELL; sim3.player.y = 3 * CELL; sim3.invulnerable = true;
  const s3 = HZ.makeSlider({ cx: 12, cy: 8, ax: 'y', len: 0, per: 360, ph: 0 }, 0); sim3.exp.sl = [s3]; s3.len = 0;
  const sh = S.spawnShell(sim3, { x: 9 * CELL, y: 8.5 * CELL, ang: 0, speed: 4.8, ric: 1, owner: 99, team: 'e' });
  step(sim3, 40);
  ok(sh.vx < 0 && sh.alive, 'sliding walls bounce shells');
  const sim4 = clearRoom(arena(0, 0)); sim4.exp.sl = [HZ.makeSlider({ cx: 12, cy: 8, ax: 'y', len: 0, per: 360, ph: 0 }, 0)]; sim4.player.x = 3 * CELL; sim4.player.y = 3 * CELL; sim4.invulnerable = true;
  const sh4 = S.spawnShell(sim4, { x: 9 * CELL, y: 8.5 * CELL, ang: 0, speed: 4.8, ric: 0, owner: 99, team: 'e' });
  step(sim4, 40); ok(!sh4.alive, 'and stop shells without ricochets');
}
{
  // pickups
  const mk = () => { const sim = clearRoom(arena(0, 0)); sim.exp.pickups.push({ x: sim.player.x + 8, y: sim.player.y, kind: null, taken: false }); return sim; };
  const take = (kind) => { const sim = mk(); sim.exp.pickups[0].kind = kind; step(sim, 2); return sim; };
  for (const k of ['triple', 'shield', 'speed', 'ric']) { const sim = take(k); ok(sim.player.pu && sim.player.pu[k] > 600 && sim.exp.pickups.length === 0, `${k}: collected, timer ~12 s`); }
  { // triple
    const sim = take('triple'), p = sim.player; p.x = 200; p.y = 300; p.cool = 0;
    E.update(sim, { fire: true, ax: 600, ay: 300 });
    ok(sim.shells.filter((s) => s.owner === p.id).length === 3, 'triple shot fires three shells');
    for (let i = 0; i < 721; i++) E.update(sim, {});
    ok(p.pu.triple === 0, 'triple expires');
    p.cool = 0; sim.shells = []; E.update(sim, { fire: true, ax: 600, ay: 300 });
    ok(sim.shells.length === 1, 'and the shot is single again');
  }
  { // shield
    const sim = take('shield'), p = sim.player; p.x = 200; p.y = 300;
    S.spawnShell(sim, { x: p.x + 12, y: p.y, ang: Math.PI, speed: 4.8, ric: 0, owner: 99, team: 'e' }); step(sim, 3);
    ok(p.alive && p.pu.shield === 0, 'a shield absorbs exactly one hit');
    step(sim, 40);
    S.spawnShell(sim, { x: p.x + 12, y: p.y, ang: Math.PI, speed: 4.8, ric: 0, owner: 99, team: 'e' }); step(sim, 10);
    ok(!p.alive, 'the next hit kills');
    const sim2 = take('shield'); const q = sim2.player; q.x = 300; q.y = 300;
    for (let i = 0; i < 721; i++) E.update(sim2, {});
    ok(q.pu.shield === 0, 'an unused shield expires after 12 s');
  }
  { // speed
    const rate = (k) => { const sim = k ? take(k) : clearRoom(arena(0, 0)); const p = sim.player; p.x = 100; p.y = 300; step(sim, 30, { mx: 1, my: 0 }); const a = p.x; step(sim, 30, { mx: 1, my: 0 }); return p.x - a; };
    const slow = rate(null), fast = rate('speed');
    ok(Math.abs(fast / slow - EX.PICK.speed) < 0.06, `speed boost x${(fast / slow).toFixed(2)}`);
  }
  { // extra ricochet
    const sim = take('ric'), p = sim.player; p.x = 200; p.y = 300; p.cool = 0;
    E.update(sim, { fire: true, ax: 600, ay: 300 });
    const sh = sim.shells.find((s) => s.owner === p.id);
    ok(sh && sh.ric === 1 + EX.PICK.ric, `extra ricochet (${sh && sh.ric})`);
    let exp = 0; for (let i = 0; i < 730; i++) { E.update(sim, {}); for (const e of sim.events) if (e.type === 'expExpire') exp++; }
    ok(exp === 1 && p.pu.ric === 0, 'expiry is announced once');
  }
}

console.log(`\nchecks ${checks}, failures ${failures}`);
if (process.argv.includes('--part')) process.exit(failures ? 1 : 0);
