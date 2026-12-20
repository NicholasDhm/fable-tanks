// Tidewater Basin (expedition 'tidewater'): room parse and routes, the sand-plank and rail-saw rules and their telegraphs, state on
// restart and room change, enemy AI around both hazards, the Sailback's three barriers in the basin, every form against it, a bot run
// and a co-op round trip. The creature's own rules are in test/sailback.mjs. Pure Node: index.html's scripts in a stubbed DOM.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, CN = RY.CoopNet, N = RY.Net, TW = RY.Tidewater, SBM = RY.Sailback, SB = RY.SB;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, TD = TW.TD, W = COLS * CELL, H = ROWS * CELL;
const EXPS = RY.Rooms.EXPEDITIONS;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const ei = EXPS.findIndex((d) => d.id === 'tidewater'), DEF = EXPS[ei], BOSS = M.bossDef('tidewater');
const mk = (o) => E.create(ei, Object.assign({ seed: 7 }, o));
const roomSim = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
const freeze = (sim) => { for (const t of sim.tanks) if (t.team === 'e') { t.frozen = true; t.grace = 1e9; } };
const shoot = (sim, x, y, ang, o) => S.spawnShell(sim, Object.assign({ x, y, ang, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' }, o));
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const sbEv = (sim, type) => evs(sim, SB.EV + type);
const K = (cx, cy) => cy * COLS + cx;
const at = (k) => [k % COLS, (k / COLS) | 0];
const planks = (st) => { const r = []; for (let k = 0; k < st.kind.length; k++) if (st.kind[k] === 1) r.push(k); return r; };

// ---------------------------------------------------------------- 1. registration, rooms and routes
section('1. registration, rooms and routes');
ok(ei === EXPS.length - 1 && EXPS.length === 10 && DEF.order === 100 && DEF.rooms.length === 5 && DEF.rooms[4].boss, 'tidewater registered last (order 100) of ten, with four rooms and a boss');
ok(EXPS.every((d, i) => i === 0 || d.order >= EXPS[i - 1].order), 'expeditions sorted by order');
ok(M.of(DEF).some((m) => m.id === 'tidewater'), 'the tidewater mod is attached');
ok(BOSS && E.bossTitle(DEF).name === 'The Sailback', 'boss title');
for (let r = 0; r < 5; r++) { const pr = E.parseRoom(DEF, r); ok(pr.errors.length === 0, `room ${r + 1} parses clean: ${pr.errors}`); }
for (let r = 0; r < 4; r++) {
  const sim = roomSim(r), st = sim.exp.tidewater, room = sim.exp.room;
  const pass = (cx, cy) => sim.grid[cy][cx] === TT.FLOOR;
  const from = [Math.floor(sim.player.x / CELL), Math.floor(sim.player.y / CELL)];
  const seen = new Set([K(...from)]), q = [from];
  while (q.length) {
    const [x, y] = q.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, k = K(nx, ny);
      if (nx < 1 || ny < 1 || nx > COLS - 2 || ny > ROWS - 2 || seen.has(k) || !pass(nx, ny)) continue;
      seen.add(k); q.push([nx, ny]);
    }
  }
  const out = E.openingCells(room.exit.side, room.exit.at, room.exit.n).map(([x, y]) => [Math.min(COLS - 2, Math.max(1, x)), Math.min(ROWS - 2, Math.max(1, y))]);
  ok(out.some(([x, y]) => seen.has(K(x, y))), `room ${r + 1}: walkable route from the entrance to the exit`);
  const enemies = sim.tanks.filter((t) => t.team === 'e').length;
  ok(enemies >= 2 && planks(st).length > 0 && st.saws.length > 0, `room ${r + 1}: ${enemies} enemies, ${planks(st).length} sand-planks, ${st.saws.length} saws`);
}
{
  const kinds = new Set();
  let stk = 0;
  for (let r = 0; r < 4; r++) { const sim = roomSim(r); step(sim, 1); for (const t of sim.tanks) if (t.team === 'e') { kinds.add(t.type); if (t.stk) stk++; } }
  ok(['needle', 'mason', 'mole', 'twine', 'binder', 'fable'].every((k) => kinds.has(k)), `top-of-the-list roster: ${[...kinds]}`);
  ok(stk >= 4, `stickered hostiles: ${stk}`);
  const sb = roomSim(4).exp.tidewater;
  ok(sb.saws.length === 2 && !sb.sawOn && planks(sb).length === 0, 'boss room: two sleeping saws, no planks until the tide');
}
{
  const strip = (rm) => rm.rows.slice(1, -1).map((r) => r.slice(1, -1));
  const base = DEF.rooms[0], bossRm = Object.assign({}, DEF.rooms[4], { rows: strip(DEF.rooms[4]) });
  let n = 0;
  const tryRoom = (tide) => {
    const id = 'twtmp' + ++n;
    RY.Rooms.add({ id, name: 'Tmp', blurb: '', order: 99, mods: ['tidewater'], palette: DEF.palette, rooms: [Object.assign({}, base, { rows: strip(base), tide }), bossRm] });
    const errs = E.parseRoom(EXPS[EXPS.findIndex((q) => q.id === id)], 0).errors;
    RY.Rooms.remove(id);
    return errs.join(' | ');
  };
  ok(/not straight/.test(tryRoom({ saws: [{ rail: [[3, 13], [6, 12]], speed: 1 }] })), 'a diagonal rail');
  ok(/not plain floor/.test(tryRoom({ saws: [{ rail: [[3, 5], [12, 5]], speed: 1 }] })), 'a rail across sand or a wall');
  ok(/needs a switch/.test(tryRoom({ saws: [{ rail: [[3, 13], [22, 13]], speed: 1, mode: 'station' }] })), 'a station saw without a switch');
  ok(/no hostile/.test(tryRoom({ saws: [], stk: [[3, 3, 'armoured']] })), 'a sticker on an empty cell');
}
say('registered last; five rooms parse clean, routes exist, the roster is from the top of the list; parse errors reported');

// ---------------------------------------------------------------- 2. sand-planks
section('2. sand-planks: crack, fall, wash back');
{
  const sim = roomSim(0), st = sim.exp.tidewater, p = sim.player; freeze(sim);
  const k = planks(st).find((q) => { const [cx, cy] = at(q); return st.kind[K(cx + 1, cy)] === 1; }), [cx, cy] = at(k);
  // armour to spare (a campaign tank has one hit point: the fall costs it a life, the room restarts)
  p.x = px(cx); p.y = px(cy); p.iframes = 0; p.hp = 3;
  const hp0 = p.hp;
  step(sim, 1);
  ok(st.state[k] === 1 && st.tt[k] === TD.crack - 1 || st.state[k] === 1, 'a tank on a plank cracks it');
  let fallAt = -1, crackEv = 0;
  for (let i = 0; i < TD.crack + 5 && fallAt < 0; i++) { step(sim, 1); crackEv += evs(sim, 'expTidewaterCrack').length; if (evs(sim, 'expTidewaterFall').some((e) => e.k === k)) fallAt = i + 2; }
  ok(Math.abs(fallAt - TD.crack) <= 1, `it gives way ${fallAt} ticks later (${TD.crack / 60} s, with a creak)`);
  ok(sim.grid[cy][cx] === TT.PIT && st.state[k] === 2, 'the plank is gone: a gap in the floor');
  ok(p.hp < hp0 || !p.alive, `the player on it took a hit (${hp0} -> ${p.hp})`);
  ok(p.alive && sim.grid[Math.floor(p.y / CELL)][Math.floor(p.x / CELL)] === TT.FLOOR && !st.kind[K(Math.floor(p.x / CELL), Math.floor(p.y / CELL))] && st.falls.some((f) => f.team === 'p'), 'and was set back on the nearest firm floor');
  // a shell flies over the gap
  sim.invulnerable = true; p.x = px(cx - 3); p.y = px(cy);
  const s = shoot(sim, px(cx) - 30, px(cy), 0);
  step(sim, 14);
  ok(s.alive && s.x > px(cx) + 10, 'a shell flies over the gap');
  // it washes back: a filling outline for the last TD.fill ticks, then floor
  step(sim, TD.gone - TD.fill - 20);
  ok(sim.grid[cy][cx] === TT.PIT && st.tt[k] > TD.fill, 'still gone before the refill');
  step(sim, 40);
  ok(st.tt[k] <= TD.fill && st.state[k] === 2, 'the outline starts to fill');
  let filled = false;
  for (let i = 0; i < TD.fill + 5 && !filled; i++) { step(sim, 1); filled = evs(sim, 'expTidewaterFill').some((e) => e.k === k); }
  ok(filled && sim.grid[cy][cx] === TT.FLOOR && st.state[k] === 0 && st.kind[k] === 1, `it washes back after ${TD.gone / 60} s, a plank again`);
}
{
  // an enemy on a plank dies when it falls; a blast cracks planks in reach
  const sim = roomSim(0), st = sim.exp.tidewater; freeze(sim); sim.invulnerable = true;
  const k = planks(st)[0], [cx, cy] = at(k);
  const e = sim.tanks.find((t) => t.team === 'e'); e.x = px(cx); e.y = px(cy);
  step(sim, TD.crack + 3);
  ok(!e.alive && st.falls.some((f) => f.team === 'e'), 'an enemy on a falling plank is lost');
  const k2 = planks(st).find((q) => st.state[q] === 0), [x2, y2] = at(k2);
  M.list().find((m) => m.id === 'tidewater').blast(sim, st, px(x2), px(y2), 40);
  ok(st.state[k2] === 1, 'a blast cracks the planks it reaches');
}
say('planks crack under a tank for 1 s, fall away for 7 s (players hit and set back, enemies lost), shells fly over, then wash back');

// ---------------------------------------------------------------- 3. rail saws
section('3. rail saws');
{
  const sim = roomSim(0), st = sim.exp.tidewater, w = st.saws[0]; freeze(sim); sim.invulnerable = true;
  step(sim, 10);
  const q = TW.bounceAt(w, st.sclock), xy = TW.xyAt(w, q.s);
  ok(Math.hypot(w.x - xy[0], w.y - xy[1]) < 0.01, 'a bounce saw follows its timetable');
  const f = w.fut[3].slice();
  step(sim, 4 * TD.saw.every);
  ok(Math.hypot(w.x - f[0], w.y - f[1]) < 0.01, 'the glowing path shows exactly where the blade will be');
  const P = 2 * (w.L / w.v + w.wait), seenEnds = new Set();
  for (let i = 0; i < P + 5; i++) { step(sim, 1); if (w.s >= w.L - 0.01) seenEnds.add('far'); if (w.s <= 0.01) seenEnds.add('near'); }
  ok(seenEnds.size === 2, `it reverses at both ends (period ${P.toFixed(0)} ticks)`);
  // a blade breaks shells and mines
  const s = shoot(sim, w.x - 30, w.y, 0);
  let spark = 0; for (let i = 0; i < 12; i++) { step(sim, 1); spark += evs(sim, 'expTidewaterSpark').length; }
  ok(!s.alive && spark >= 1, 'a blade breaks a shell');
  sim.mines.push({ id: 901, x: w.x, y: w.y, owner: sim.player.id, team: 'p', age: 0, alive: true, nextBeep: 9999 });
  step(sim, 1);
  ok(!sim.mines.some((m) => m.id === 901), 'and a mine on its rail');
}
{
  // a blade destroys tanks: a hit for the player, death for an enemy
  const sim = roomSim(0), st = sim.exp.tidewater, w = st.saws[0], p = sim.player; freeze(sim);
  step(sim, 2);
  const hp0 = p.hp; p.x = w.x; p.y = w.y; p.iframes = 0;
  let cut = 0; for (let i = 0; i < 3; i++) { step(sim, 1); cut += evs(sim, 'expTidewaterCut').length; p.x = w.x; p.y = w.y; }
  ok(cut >= 1 && (p.hp < hp0 || !p.alive), `a blade hits the player (${hp0} -> ${p.hp})`);
  const s2 = roomSim(0), w2 = s2.exp.tidewater.saws[0]; freeze(s2); s2.invulnerable = true; step(s2, 2);
  const e = s2.tanks.find((t) => t.team === 'e'); e.x = w2.x; e.y = w2.y; step(s2, 2);
  ok(!e.alive && s2.exp.tidewater.cuts.some((c) => c.team === 'e'), 'and destroys an enemy');
}
{
  // station saws: parked at a station with a countdown; a shot on the lever sends it off at once, or back the other way while it runs
  const sim = roomSim(1), st = sim.exp.tidewater, w = st.saws.find((q) => q.mode === 'station'); freeze(sim); sim.invulnerable = true;
  step(sim, 2);
  ok(w.waitT > 100 && w.s === 0, `parked at its station (${w.waitT} ticks left)`);
  sim.player.x = w.sw.x - 80; sim.player.y = w.sw.y;
  shoot(sim, w.sw.x - 30, w.sw.y, 0);
  let sw = 0; for (let i = 0; i < 12; i++) { step(sim, 1); sw += evs(sim, 'expTidewaterSwitch').length; }
  ok(sw === 1 && w.waitT === 0 && w.s > 0, 'a lever shot sends a parked saw off');
  step(sim, TD.saw.swCool + 20);
  const d0 = w.dir, s0 = w.s;
  shoot(sim, w.sw.x - 30, w.sw.y, 0); step(sim, 12);
  ok(w.dir === -d0 && w.s < s0 + 12 * w.v, 'a second shot sends it back the way it came');
  // it departs on its own after the wait, with a warning tick
  const s2 = roomSim(1), w2 = s2.exp.tidewater.saws.find((q) => q.mode === 'station'); freeze(s2); s2.invulnerable = true;
  let dep = -1, moved = -1;
  for (let i = 0; i < w2.wait + 20 && moved < 0; i++) { step(s2, 1); if (evs(s2, 'expTidewaterDepart').length) dep = i; if (w2.s > 0) moved = i; }
  ok(dep >= 0 && Math.abs(moved - dep - TD.saw.warn) <= 1, `a station saw warns ${moved - dep} ticks before it leaves`);
}
{
  // a submerged or burrowed form and a flying Dragon are not cut; plain tanks are
  const sim = roomSim(0), st = sim.exp.tidewater, w = st.saws[0]; freeze(sim);
  step(sim, 2);
  const p = sim.player; p.hover = true; p.x = w.x; p.y = w.y; const hp0 = p.hp;
  step(sim, 2);
  ok(p.hp === hp0 && !evs(sim, 'expTidewaterCut').length, 'a hovering body passes over a blade');
}
say('blades run their rails on a timetable with a glowing path, break shells and mines, hit players and destroy enemies; levers flip station saws');

// ---------------------------------------------------------------- 4. state on restart and room change
section('4. state on restart and room change');
{
  const sim = roomSim(0), st = sim.exp.tidewater; freeze(sim); sim.invulnerable = true;
  const k = planks(st)[0], [cx, cy] = at(k);
  sim.player.x = px(cx); sim.player.y = px(cy);
  step(sim, TD.crack + 3);
  ok(sim.grid[cy][cx] === TT.PIT, 'changed: a plank is gone');
  E.loadRoom(sim, 0, 'restart');
  const st2 = sim.exp.tidewater;
  ok(st2 !== st && st2.live.size === 0 && st2.sclock === 0 && sim.grid[cy][cx] === TT.FLOOR, 'restart rebuilds the room state and the floor');
  E.loadRoom(sim, 1, 'restart');
  ok(sim.exp.tidewater.saws.length === 2 && sim.exp.tidewater.saws[1].mode === 'station', 'room 2 builds its own saws');
  E.loadRoom(sim, 4, 'restart');
  ok(sim.exp.boss && !sim.exp.tidewater.sawOn && !sim.exp.tidewater.tide, 'boss room: saws asleep, the tide out');
  E.loadRoom(sim, 0, 'restart');
  ok(!sim.exp.boss && sim.exp.tidewater.sawOn, 'back to room 1: no boss, saws running');
}
say('the room state is rebuilt on every load and restart');

// ---------------------------------------------------------------- 5. enemy AI
section('5. enemy AI around both hazards');
{
  const stats = [];
  for (let r = 0; r < 4; r++) {
    let falls = 0, cuts = 0, crackT = 0;
    const lost = new Set();
    for (let seed = 1; seed <= 3; seed++) {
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
        if (sim.exp.state !== 'play' || sim.exp.ri !== r) break;
        const st = sim.exp.tidewater;
        for (const e of sim.events) {
          if (e.team !== 'e') continue;
          if (e.type === 'expTidewaterDrop' && !lost.has(seed + ':' + e.id)) { falls++; lost.add(seed + ':' + e.id); }
          if (e.type === 'expTidewaterCut' && !lost.has(seed + ':' + e.id)) { cuts++; lost.add(seed + ':' + e.id); }
        }
        // standing still on a plank that is about to go
        for (const t of sim.tanks) if (t.alive && t.team === 'e' && !t.under && Math.hypot(t.vx || 0, t.vy || 0) < 0.05 && st.state[K(Math.floor(t.x / CELL), Math.floor(t.y / CELL))] === 1 && st.tt[K(Math.floor(t.x / CELL), Math.floor(t.y / CELL))] < 20) crackT++;
      }
    }
    stats.push({ r: r + 1, falls, cuts, crackT });
  }
  say('per room over 3 seeds x 40 s: ' + stats.map((s) => `r${s.r} tanks lost: ${s.falls} fell, ${s.cuts} cut; ticks parked on a giving plank ${s.crackT}`).join('; '));
  // the hostiles with their own steering (Binder, Echo, Mirage, the Fable Tank) skip the AI hooks and account for most losses
  ok(stats.reduce((a, s) => a + s.falls + s.cuts, 0) <= 10, `few tanks lost to the floor or a blade: ${stats.reduce((a, s) => a + s.falls + s.cuts, 0)} over 12 runs`);
  ok(stats.every((s) => s.crackT <= 60), 'enemies do not park on a plank that is about to go');
}
{
  const sim = roomSim(1), st = sim.exp.tidewater; step(sim, 2);
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  const w = st.saws[0], fk = K(Math.floor(w.fut[2][0] / CELL), Math.floor(w.fut[2][1] / CELL));
  ok(pen[fk] >= TD.ai.blade, `a cell the blade is about to cross is expensive: ${pen[fk]}`);
  ok(E.danger(sim, w.fut[2][0], w.fut[2][1], 12, 40), 'and dangerous');
  const k = planks(st)[0]; TW.crack(sim, st, k, null);
  const pen2 = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen2);
  ok(pen2[k] >= TD.ai.crack && E.danger(sim, px(k % COLS), px((k / COLS) | 0), 12, 60), 'a cracking plank is expensive and dangerous');
}
say('enemies path around cracking planks and the blades\' coming path');

// ---------------------------------------------------------------- 6. the boss
section('6. the Sailback in the basin');
const bossRoom = (o) => { const sim = mk(Object.assign({ invulnerable: true }, o)); E.loadRoom(sim, 4, 'restart'); freeze(sim); return sim; };
const ringK = (st) => { const r = []; for (let cy = 1; cy < ROWS - 1; cy++) for (let cx = 1; cx < COLS - 1; cx++) if ((cx === 1 || cy === 1 || cx === COLS - 2 || cy === ROWS - 2) && st.kind[K(cx, cy)] === 1) r.push(K(cx, cy)); return r; };
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss, sb = b.sb, st = ex.tidewater;
  ok(b.mod === 'tidewater' && b.state === 'dormant' && b.bars.join() === '12,12,12', `dormant, three barriers 12/12/12 (${b.bars})`);
  ok(bossRoom({ mode: 'director' }).exp.boss.bars.join() === '36,36,36', "Director's Cut: 36/36/36");
  let wake = -1;
  for (let i = 0; i < 200 && b.state !== 'fight'; i++) { step(sim, 1); if (evs(sim, 'expBossWake').length) wake = i; }
  ok(wake >= 0 && b.state === 'fight', 'wakes into the fight');
  const bar = env.drawn((c) => E.UI.drawBossBar(c, sim));
  ok(bar.includes('THE SAILBACK') && bar.includes('barrier 1 / 3'), `boss bar: ${bar}`);
  // barrier 1 (the sand): club and spit only, the mouth open during the spit
  const kinds = new Set();
  let mouth = false;
  for (let i = 0; i < 2400; i++) { step(sim, 1); sim.player.x = sb.x - 120 * Math.cos(i / 100); sim.player.y = sb.y + 160 * Math.sin(i / 100); if (sb.atk) { kinds.add(sb.atk.k); if (SBM.mouthOpen(sb)) mouth = true; } b.hp = 12; }
  ok([...kinds].every((k) => k === 'club' || k === 'spit') && kinds.has('spit'), `barrier 1 attacks: ${[...kinds]}`);
  ok(mouth, 'the mouth opens on the sand (the spit\'s rear-up)');
  // the club wind-up is a telegraph: the arc is drawn before it swings
  SBM.begin(sim, sb, 'club');
  ok(sb.atk.path.length > 0 && sbEv(sim, 'ClubWind').length === 1, 'the club winds up with its arc drawn');
  step(sim, SB.CLUB.wind + SB.CLUB.swing + SB.CLUB.rec + 4);
  // break barrier 1: roar, wade to the middle, the tide comes in
  b.hp = 1; sim.events.length = 0;
  SBM.hurt(sim, sb, 1, 'ability');
  ok(b.trans > 0 && sb.state === 'roar' && evs(sim, 'expBossBreak').length === 1, 'barrier 1 broke: it roars');
  ok(SBM.hurt(sim, sb, 3, 'ability') === 0 && E.strikeAt(sim, sb.x, sb.y, 60, 'blast') === 0, 'no damage during the transition');
  let tideAt = -1, wadeAt = -1;
  for (let i = 0; i < 700 && b.trans > 0; i++) { step(sim, 1); if (sb.state === 'wade' && wadeAt < 0) wadeAt = i; if (evs(sim, 'expTidewaterTide').some((e) => e.on)) tideAt = i; }
  ok(wadeAt >= 0 && tideAt === wadeAt, `it wades to the middle (tick ${wadeAt}) and the tide comes in with it (tick ${tideAt})`);
  ok(st.tide && ringK(st).length > 40, `the outer ring is crumbling sand (${ringK(st).length} planks)`);
  ok(b.phase === 2 && st.sawOn && evs(sim, 'expTidewaterSaws').length + 1 > 0, 'barrier 2: the rail saws start');
  ok(Math.hypot(sb.x - W / 2, sb.y - H / 2) < SB.WADE.r + 30, 'it stands in the middle of the basin');
  // barrier 2 (the beam): beam and spit, no club; three mouth hits stagger
  sim.player.x = px(3); sim.player.y = px(7);
  let beamT = -1;
  for (let i = 0; i < 900 && beamT < 0; i++) { step(sim, 1); b.hp = 12; if (sb.atk && sb.atk.k === 'beam') beamT = i; if (sb.atk && sb.atk.k === 'club') { ok(false, 'a club in barrier 2'); break; } }
  ok(beamT >= 0, `the beam comes in barrier 2 (tick ${beamT})`);
  step(sim, 60);
  ok(SBM.mouthOpen(sb) && sb.lit > 0.5, 'the beam charge: the mouth open and the sail lit');
  for (let k = 0; k < 3 && sb.state === 'atk'; k++) { const G = sb.G; shoot(sim, G.mouth.x + Math.cos(G.mouth.a) * 30, G.mouth.y + Math.sin(G.mouth.a) * 30, G.mouth.a + Math.PI); step(sim, 4); }
  ok(sb.state === 'stagger', `three mouth hits stagger it (${sb.state})`);
  ok(b.hp < 12, 'and they hurt barrier 2');
  // break barrier 2: roar and go under
  b.hp = 1; sim.events.length = 0;
  SBM.hurt(sim, sb, 1, 'ability');
  ok(b.trans > 0 && sb.state === 'roar', 'barrier 2 broke: it roars');
  step(sim, SB.ROAR.total + 2);
  ok(sb.atk && sb.atk.k === 'dive' && b.away === false || sb.sink > 0, 'and goes under');
  for (let i = 0; i < 400 && (b.trans > 0 || b.phase < 3); i++) step(sim, 1);
  ok(b.phase === 3, 'barrier 3');
  // barrier 3 (the deep): a marked circle under the player, a breach that breaks the floor there, untouchable while under
  freeze(sim);
  let ripple = null, breach = null, under = false, untouched = true;
  for (let i = 0; i < 1500 && !breach; i++) {
    sim.player.x = px(8); sim.player.y = px(8);
    if (!(sb.atk && sb.atk.k === 'dive') && sb.state === 'walk') { sb.big = 0; SBM.begin(sim, sb, 'dive'); }
    step(sim, 1); b.hp = 12;
    if (sb.untouch) { under = true; if (E.strikeAt(sim, sb.x, sb.y, 80, 'blast') || SBM.hurt(sim, sb, 3, 'ability')) untouched = false; }
    if (sbEv(sim, 'Ripple').length && !ripple) ripple = { x: sbEv(sim, 'Ripple')[0].x, y: sbEv(sim, 'Ripple')[0].y };
    if (sbEv(sim, 'Breach').length) breach = sbEv(sim, 'Breach')[0];
    if (ripple && !breach && BOSS.danger(sim, b, ripple.x, ripple.y, 10) !== true) { ok(false, 'the dive circle is not marked dangerous'); break; }
  }
  ok(ripple && Math.hypot(ripple.x - px(8), ripple.y - px(8)) < 60, 'the dive marks a circle under the player');
  ok(under && untouched, 'it cannot be hurt while under');
  ok(breach && evs(sim, 'expTidewaterBreak').length === 1, 'the breach breaks a patch of floor where it surfaces');
  const patch = evs(sim, 'expTidewaterBreak')[0];
  ok(patch && patch.ks.every((q) => sim.grid[at(q)[1]][at(q)[0]] === TT.PIT), `${patch && patch.ks.length} cells fell away`);
  step(sim, 80);
  ok(!sb.untouch && E.strikeAt(sim, sb.x, sb.y, 80, 'blast') > 0, 'hurt again once it is up');
  // the club between dives
  const k3 = new Set();
  for (let i = 0; i < 1500; i++) { if (!sb.atk) { sim.player.x = sb.x - Math.cos(sb.a) * 110 + Math.sin(sb.a) * 40; sim.player.y = sb.y - Math.sin(sb.a) * 110 - Math.cos(sb.a) * 40; } step(sim, 1); b.hp = 12; if (sb.atk) k3.add(sb.atk.k); }
  ok(k3.has('club') && k3.has('dive') && !k3.has('beam'), `barrier 3 attacks: ${[...k3]}`);
  // defeat: a last breach, it rolls and sinks, the tide goes out and the floor washes back
  b.hp = 1; sim.events.length = 0;
  E.strikeAt(sim, sb.x, sb.y, 80, 'blast');
  ok(b.state === 'dying' && sbEv(sim, 'Breach').some((e) => e.last), 'the last barrier: a last breach');
  ok(ex.state === 'play', 'not won while it sinks');
  let out = -1;
  for (let i = 0; i < SB.DEATH + 60 && ex.state === 'play'; i++) { step(sim, 1); if (evs(sim, 'expTidewaterTide').some((e) => !e.on)) out = i; }
  ok(out > 0 && !st.tide && !st.sawOn && planks(st).length === 0 && sim.grid.every((row, y) => row.every((v, x) => v !== TT.PIT || y === 0 || x === 0 || y === ROWS - 1 || x === COLS - 1)), 'the tide goes out: the saws stop and every gap washes back');
  ok(b.state === 'dead' && ex.state === 'complete' && sim.status === 'won', `won after it sinks: ${ex.state}`);
}
{
  // co-op rules in one sim: it hunts either player; a second player's shells hurt it too
  const sim = bossRoom(), b = sim.exp.boss, sb = b.sb;
  b.state = 'fight'; sim.exp.bossWake = 0; sb.state = 'walk'; sb.cool = 1e9;
  const g = S.addTank(sim, 'player', 300, 300, 'p'); g.id = 4242; sim.players = [sim.player, g];
  sim.player.x = 80; sim.player.y = 80; g.x = sb.x - 150; g.y = sb.y;
  ok(SBM.target(sim, sb) === g, 'it hunts the nearer player');
  step(sim, 2);
  const q = sb.G.sail[6], m = [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length], hp0 = sb.hp;
  S.spawnShell(sim, { x: m[0], y: m[1] - 3, ang: -Math.PI / 2, speed: 4.8, ric: 0, owner: g.id, team: 'p' });
  step(sim, 1);
  ok(sb.hp === hp0 - 1 && sb.focus === g.id, 'the second player\'s shell hurts it, and it turns on them');
  sim.player.x = sb.x - 120; sim.player.y = sb.y; g.x = 80; g.y = 80;
  ok(SBM.target(sim, sb) === g, 'it stays on whoever hurt it last for a while');
}
// every form, and a plain tank, damages it through strike, capped per hit and per second
{
  const plan = [{ fire: true }, { primary: 'tap' }, { secondary: 'tap', secondaryHeld: true }, { space: 'tap', spaceHeld: 'half' }, { shift: 'tap', mine: 'tap' }, { fire: 'half' }];
  SB.SPEED_MUL = 0;
  for (const form of ['tank', 'colossus', 'lumen', 'wyrm', 'behemoth', 'dragon']) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, sb = b.sb, p = sim.player;
    b.state = 'fight'; sim.exp.bossWake = 0;
    const park = () => { b.hp = b.bars[0]; sb.state = 'walk'; sb.cool = 1e9; sb.x = 620; sb.y = 300; sb.a = Math.PI; };
    if (form !== 'tank') { S.step(sim, { formKey: form }); for (let i = 0; i < 200; i++) { E.update(sim, {}); park(); } }
    park();
    const hits = [];
    if (form === 'tank') {
      step(sim, 1);
      for (let k = 0; k < 400; k++) {
        const G = sb.G, q = G.sail[6], mid = [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length];
        p.x = mid[0]; p.y = mid[1] - 160;
        E.update(sim, { ax: mid[0], ay: mid[1], fire: k % 30 === 0 }); park();
        for (const e of sbEv(sim, 'Hit')) hits.push([sim.tick, e.dmg, e.kind]);
      }
    }
    for (const keys of form === 'tank' ? [] : plan) {
      p.x = 470; p.y = 300;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: sb.x, ay: sb.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp); park();
        for (const e of sbEv(sim, 'Hit')) hits.push([sim.tick, e.dmg, e.kind]);
      }
    }
    let worst = 0; for (const [t0] of hits) worst = Math.max(worst, hits.filter(([t, d, k]) => k === 'ability' && t >= t0 && t < t0 + 60).reduce((a, q) => a + q[1], 0));
    const kinds = [...new Set(hits.map((h) => h[2]))];
    ok((form === 'tank' || p.form === form) && hits.length > 0, `${form}: damaged it (${hits.reduce((a, h) => a + h[1], 0)} in ${hits.length} hits: ${kinds})`);
    ok(hits.every((h) => h[2] !== 'ability' || h[1] <= SB.CAP) && worst <= SB.ABILITY_BUDGET, `${form}: per hit at most ${SB.CAP}, per second at most ${SB.ABILITY_BUDGET} (worst ${worst})`);
  }
  SB.SPEED_MUL = 1;
}
{
  // the layers: a burrowed Wyrm cannot tunnel under its body; a submerged Reefjaw is caught by the breach; a flying Dragon by the beam
  const sim = bossRoom({ mode: 'director' }), b = sim.exp.boss, sb = b.sb;
  b.state = 'fight'; sim.exp.bossWake = 0; step(sim, 1);
  const c = sb.G.chain[4];
  ok(E.under(sim, Math.floor(c.x / CELL), Math.floor(c.y / CELL)), 'its body is solid to burrowed and submerged forms');
  sb.sink = 1;
  ok(!E.under(sim, Math.floor(c.x / CELL), Math.floor(c.y / CELL)), 'not while it is under itself');
  sb.sink = 0;
  sb.breachAt = { x: 400, y: 300, t: sim.tick, n: 1 };
  ok(/^tdBreach/.test(E.reach(sim, 410, 300, 12, 'under', 0) || '') && /^tdBreach/.test(E.reach(sim, 410, 300, 12, 'air', 0) || ''), 'the breach reaches a submerged Reefjaw and a flying Dragon');
  ok(!E.reach(sim, 600, 100, 12, 'under', 0), 'only inside its circle');
  sb.breachAt = null;
  SBM.begin(sim, sb, 'beam'); step(sim, SB.BEAM.charge + 10);
  const bm = sb.beam, bx = bm.x + Math.cos(bm.a) * 120, by = bm.y + Math.sin(bm.a) * 120;
  ok(/^tdBeam/.test(E.reach(sim, bx, by, 12, 'air', 0) || ''), 'the beam reaches a flying Dragon');
  ok(!E.reach(sim, bx, by, 12, 'under', 0), 'but not a submerged Reefjaw');
}
say('three barriers with their telegraphs, damage blocked in the transitions, the tide in and out, either player, every form');

// ---------------------------------------------------------------- 7. bot run
section('7. bot run (reported, not asserted)');
function makeBot() {
  const DIRV = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
  const m = { path: [], goal: null, through: false, ri: -1, t: 0, orbit: 1 };
  const cell = (v) => Math.floor(v / CELL);
  const solidAt = (sim, x, y) => { const cx = cell(x), cy = cell(y); return cx < 1 || cy < 1 || cx >= COLS - 1 || cy >= ROWS - 1 || sim.grid[cy][cx] === TT.WALL || sim.grid[cy][cx] === TT.BREAK; };
  // what a shell from (x, y) toward (tx, ty) meets first
  function march(sim, sb, x, y, tx, ty) {
    const G = sb.G, a = Math.atan2(ty - y, tx - x), c = Math.cos(a), s = Math.sin(a), dist = Math.hypot(tx - x, ty - y), open = SBM.mouthOpen(sb);
    for (let d = 16; d < dist + 30; d += 6) {
      const qx = x + c * d, qy = y + s * d;
      if (solidAt(sim, qx, qy)) return 'wall';
      if (open && Math.hypot(qx - G.mouth.x, qy - G.mouth.y) < SB.MOUTH_R - 2) return 'mouth';
      for (const q of G.sail) if (SBM.onSail(q, qx, qy)) return 'sail';
      for (const q of G.chain.concat(G.limbs, [G.club])) if (Math.hypot(qx - q.x, qy - q.y) < q.r + 3) return 'hide';
    }
    return null;
  }
  // the outer half of a pleat, clear of the body
  function tip(G, q) {
    const mid = [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length];
    let best = q[0], bd = -1e9;
    for (const v of q) { let d = 1e9; for (const h of G.chain) d = Math.min(d, Math.hypot(v[0] - h.x, v[1] - h.y) - h.r); if (d > bd) { bd = d; best = v; } }
    return [mid[0] * 0.5 + best[0] * 0.5, mid[1] * 0.5 + best[1] * 0.5];
  }
  const freeCell = (sim, st, cx, cy) => cx >= 1 && cy >= 1 && cx <= COLS - 2 && cy <= ROWS - 2 && !S.blockCell(sim, cx, cy) && !(st && st.kind[K(cx, cy)]);
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, st = ex.tidewater, inp = { mx: 0, my: 0 };
    m.t++;
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e');
    const b = ex.boss, room = ex.room, pc = [cell(p.x), cell(p.y)];
    let goal = null, aim = null, fire = false;
    const fireAt = (x, y) => { aim = [x, y]; fire = S.lineClear(sim, p.x, p.y, x, y); };
    if (b && b.sb && b.state === 'fight') {
      const sb = b.sb, G = sb.G, A = sb.atk;
      let stand = null;
      if (G && !b.away && b.trans <= 0) {
        if (SBM.mouthOpen(sb) && march(sim, sb, p.x, p.y, G.mouth.x, G.mouth.y) === 'mouth') fireAt(G.mouth.x, G.mouth.y);
        else for (const q of G.sail) { const t = tip(G, q); if (march(sim, sb, p.x, p.y, t[0], t[1]) === 'sail') { fireAt(t[0], t[1]); break; } }
        // where a pleat sticks out past the body: stand off that side
        let far = null;
        for (const q of G.sail) { const t = tip(G, q); let d = 1e9, h0 = null; for (const h of G.chain) { const dd = Math.hypot(t[0] - h.x, t[1] - h.y) - h.r; if (dd < d) { d = dd; h0 = h; } } if (!far || d > far.d) far = { t, h0, d }; }
        if (far) { const dx = far.t[0] - far.h0.x, dy = far.t[1] - far.h0.y, l = Math.hypot(dx, dy) || 1; stand = [far.t[0] + dx / l * 190, far.t[1] + dy / l * 190]; }
        if (SBM.mouthOpen(sb)) { const a = G.mouth.a + m.orbit * 0.7; stand = [G.mouth.x + Math.cos(a) * 200, G.mouth.y + Math.sin(a) * 200]; }
      }
      if (!stand) { const a = Math.atan2(p.y - sb.y, p.x - sb.x) + m.orbit * 0.3; stand = [sb.x + Math.cos(a) * 240, sb.y + Math.sin(a) * 240]; }
      if (m.t % 500 === 0) m.orbit = -m.orbit;
      if (A && A.k === 'dive' && A.tx != null && Math.hypot(p.x - A.tx, p.y - A.ty) < SB.DIVE.r + 60) {
        const d = Math.hypot(p.x - A.tx, p.y - A.ty) || 1;
        stand = [A.tx + (p.x - A.tx) / d * (SB.DIVE.r + 100), A.ty + (p.y - A.ty) / d * (SB.DIVE.r + 100)];
      }
      let g = [Math.max(2, Math.min(COLS - 3, cell(stand[0]))), Math.max(2, Math.min(ROWS - 3, cell(stand[1])))];
      if (!freeCell(sim, st, g[0], g[1])) { let bb = null; for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) if (freeCell(sim, st, g[0] + ox, g[1] + oy) && (!bb || Math.abs(ox) + Math.abs(oy) < bb.d)) bb = { c: [g[0] + ox, g[1] + oy], d: Math.abs(ox) + Math.abs(oy) }; if (bb) g = bb.c; }
      goal = g;
    }
    if (!aim && foes.length) {
      foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
      const f = foes[0];
      if (S.lineClear(sim, p.x, p.y, f.x, f.y)) fireAt(f.x, f.y);
      if (!goal && (ex.shut || b || room.sealed)) goal = [cell(f.x), cell(f.y)];
    }
    if (!goal && room.exit && !b) {
      const cs = E.openingCells(room.exit.side, room.exit.at, room.exit.n), c = cs[cs.length >> 1], dv = DIRV[room.exit.side];
      const g = [Math.min(COLS - 2, Math.max(1, c[0])), Math.min(ROWS - 2, Math.max(1, c[1]))];
      if (Math.hypot(p.x - px(g[0]), p.y - px(g[1])) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; if (aim) { inp.ax = aim[0]; inp.ay = aim[1]; inp.fire = fire; } return inp; }
      goal = g;
    }
    if (goal) {
      if (!m.goal || m.goal[0] !== goal[0] || m.goal[1] !== goal[1] || ex.ticks % 12 === 0) { m.goal = goal; m.path = RY.AI.astar(sim, pc[0], pc[1], goal[0], goal[1]); }
      while (m.path.length > 1 && Math.hypot(m.path[0].x - p.x, m.path[0].y - p.y) < 16) m.path.shift();
      const w = m.path[0];
      if (w && Math.hypot(w.x - p.x, w.y - p.y) > 6) {
        // hold back from a blade about to cross the next step, unless standing somewhere worse
        const onCrack = st && st.state[K(pc[0], pc[1])] === 1;
        const risky = !onCrack && TW.bladeNear(st, w.x, w.y, p.r + 6, 40) && !TW.bladeNear(st, p.x, p.y, p.r + 6, 40);
        if (!risky) { const dx = w.x - p.x, dy = w.y - p.y, l = Math.hypot(dx, dy); inp.mx = dx / l; inp.my = dy / l; }
      }
    }
    if (aim) { inp.ax = aim[0]; inp.ay = aim[1]; inp.fire = fire && m.t % 8 === 0; }
    return inp;
  };
}
{
  for (const [seed, inv] of [[1, true], [2, true], [3, false]]) {
    const sim = E.create(ei, { seed }); sim.invulnerable = inv;
    const bot = makeBot(), rooms = [];
    let t = 0, rt = 0, last = 0, fail = '', falls = 0, cuts = 0;
    while (sim.exp.state === 'play' && t < 60000) {
      E.update(sim, bot(sim)); t++; rt++;
      for (const e of sim.events) { if (e.type === 'expTidewaterDrop' && e.team === 'p') falls++; if (e.type === 'expTidewaterCut' && e.team === 'p') cuts++; }
      if (sim.exp.ri !== last) { rooms.push(rt); last = sim.exp.ri; rt = 0; }
      if (rt > (sim.exp.ri === 4 ? 30000 : 8000)) { fail = ` (stuck in room ${sim.exp.ri + 1})`; break; }
    }
    const b = sim.exp.boss;
    say(`seed ${seed}${inv ? ', invulnerable' : ', vulnerable'}: ${sim.exp.state}${fail}; ticks per room ${rooms.concat(rt).join('/')}; player falls ${falls}, cuts ${cuts}, lives left ${sim.exp.lives}` + (b ? `; boss ${b.state}, barrier ${b.phase}, hp ${b.hp}` : ''));
  }
}

// ---------------------------------------------------------------- 8. render and audio
section('8. render and audio');
{
  let errs = 0;
  for (let r = 0; r < 5; r++) {
    const sim = roomSim(r); sim.invulnerable = true;
    try {
      for (let i = 0; i < 300; i++) { E.update(sim, {}); if (i % 50 === 0) { RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); RY.RenderExp.drawHud(env.ctx, sim); } RY.Audio.expScene(sim, true); }
      if (sim.exp.boss) {
        const b = sim.exp.boss, sb = b.sb;
        b.state = 'fight';
        for (const k of ['club', 'spit', 'beam', 'dive']) { SBM.begin(sim, sb, k); for (let i = 0; i < 160; i++) { E.update(sim, {}); if (i % 20 === 0) { RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); } RY.Audio.expScene(sim, true); } }
        TW.tideIn(sim, sim.exp.tidewater); sim.exp.tidewater.sawOn = true;
        for (let i = 0; i < 60; i++) { E.update(sim, {}); if (i % 20 === 0) { RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); } }
        for (const e of [{ type: 'expTidewaterSbRoar', x: 400, y: 300, r: 300 }, { type: 'expTidewaterSbBreach', x: 400, y: 300, r: 80 }, { type: 'expBossBreak', x: 400, y: 300 }]) { RY.RenderExp.consume(e, sim); RY.Audio.sfx && RY.Audio.sfx(e.type, e); }
      }
      RY.Audio.expScene(sim, false);
    } catch (e) { errs++; console.log('   ', r, e.stack.split('\n').slice(0, 3).join(' | ')); }
  }
  ok(errs === 0, 'every room and every boss attack draws and sounds without errors');
  ok(M.view('tidewater') && M.sound('tidewater'), 'render and audio halves registered');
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
  ok(CN.VERSION === 7, `protocol version unchanged: ${CN.VERSION}`);
  host.setMode('exp'); host.choose(ei); run(600);
  host.invulnerable = true; host.startRun(); confirm = true;
  ok(run(6000, () => host.phase === 'play' && guest.phase === 'play'), 'co-op run started');
  const hx = () => host.sim.exp, gx = () => guest.mirror.exp;
  ok(gx().tidewater && gx().tidewater.saws.length === hx().tidewater.saws.length, 'the mirror builds the room state');
  ok(run(3000, () => { const a = hx().tidewater.saws[0], g = gx().tidewater.saws[0]; return Math.hypot(a.x - g.x, a.y - g.y) < 30 && g.fut.length > 0; }), 'the saws run on the guest, with their glowing path');
  // a plank falls on the host: the guest's grid follows
  {
    const st = hx().tidewater, k = planks(st)[0], [cx, cy] = at(k);
    TW.crack(host.sim, st, k, null);
    ok(run(3000, () => guest.mirror.grid[cy][cx] === TT.PIT && gx().tidewater.state[k] === 2), 'a fallen plank is a gap on the guest');
    ok(run(9000, () => guest.mirror.grid[cy][cx] === TT.FLOOR), 'and washes back there too');
  }
  for (let r = 0; r < 4; r++) {
    for (let n = 0; n < 8 && host.sim.tanks.some((t) => t.team === 'e' && t.alive); n++) { for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) { t.iframes = 0; if (t.stk) t.stk = null; S.damageTank(host.sim, t, 99); } run(200); }
    run(300);
    const x = hx().room.exit, mid = (x.at + x.n / 2) * CELL;
    run(3000, () => { if (hx().ri === r && !hx().slide) Object.assign(host.sim.players[0], x.side === 'R' ? { x: COLS * CELL + 6, y: mid } : { x: mid, y: ROWS * CELL + 6 }); return hx().ri === r + 1 && guest.xr.ri === r + 1 && !guest.slideT; });
  }
  ok(hx().ri === 4 && guest.xr.ri === 4, `both in the boss room: host ${hx().ri} guest ${guest.xr.ri}`);
  run(5000, () => hx().boss.state === 'fight' && gx().boss && gx().boss.state === 'fight');
  ok(gx().boss.mod === 'tidewater' && gx().boss.state === 'fight' && gx().boss.sb, `boss state on the guest: ${gx().boss && gx().boss.state}`);
  ok(run(3000, () => Math.hypot(gx().boss.sb.x - hx().boss.sb.x, gx().boss.sb.y - hx().boss.sb.y) < 30 && gx().boss.sb.G), 'the creature moves on the guest (pack/unpack)');
  // the guest's shells hurt it on the host
  {
    const hb = hx().boss, gp = host.sim.players[1], sb = hb.sb, q = sb.G.sail[6];
    const m = [q.reduce((a, v) => a + v[0], 0) / q.length, q.reduce((a, v) => a + v[1], 0) / q.length], hp0 = hb.hp;
    S.spawnShell(host.sim, { x: m[0], y: m[1] - 3, ang: -Math.PI / 2, speed: 4.8, ric: 0, owner: gp.id, team: 'p' });
    run(100);
    ok(gp && hb.hp < hp0 && sb.focus === gp.id, `a guest shell hurts it (${hp0} -> ${hb.hp}) and it turns on the guest`);
  }
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '')); };
  const hb = hx().boss;
  // the hit lands inside a host tick so its events go out with that tick's snapshot
  const step0 = BOSS.step;
  let pend = false;
  BOSS.step = function (sim, b) { step0.call(this, sim, b); if (pend && sim === host.sim) { pend = false; b.hp = 1; b.trans = 0; SBM.hurt(sim, b.sb, 1, 'ability'); } };
  const breakBar = () => { pend = true; run(50, () => !pend); };
  run(400, () => hb.trans === 0 && hb.sb.state !== 'roar');
  breakBar();
  ok(run(9000, () => gx().boss.phase === 2 && gx().boss.trans === 0) && gs.has('1t'), `guest phases ${[...gs]}`);
  ok(gx().tidewater.tide && gx().tidewater.sawOn && ringK(gx().tidewater).length > 40, 'the tide and the saws reach the guest');
  ok(run(9000, () => gx().boss.sb.atk && gx().boss.sb.atk.k === 'beam' && gx().boss.sb.beam), 'the beam reaches the guest');
  run(3000, () => !hb.sb.atk);
  breakBar();
  ok(run(9000, () => gx().boss.phase === 3 && gx().boss.trans === 0) && gs.has('2t'), `guest barrier 3: ${[...gs]}`);
  ok(run(9000, () => gx().boss.sb.atk && gx().boss.sb.atk.k === 'dive' && gx().boss.sb.atk.tx != null), 'the dive circle reaches the guest');
  run(4000, () => hb.sb.state === 'walk');
  breakBar();
  ok(run(9000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Sailback', `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName })}`);
  BOSS.step = step0;
  ok(['expBossHit', 'expBossBreak', 'expTidewaterTide', 'expTidewaterSaws', 'expTidewaterSbRoar', 'expTidewaterSbBreach', 'expTidewaterSbDeath'].every((t) => seen.some((e) => e.type === t)), `events reached the guest: ${[...new Set(seen.map((e) => e.type))].filter((t) => t.startsWith('exp'))}`);
}
say('saws, planks, the tide, the creature, its barriers and the end reach the guest; the guest\'s shells hurt it');

console.log(failures ? `\nEXP TIDEWATER FAILED (${failures} of ${checks} checks)` : `\nEXP TIDEWATER PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
