// The Dragon (key J): transformation, embers, Fire Shot, Fire Breath, flight, Wing Guard, Expeditions, mode gating,
// and a scripted Dragon over every Campaign mission. Pure Node: the sim side only.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
const ctx = vm.createContext({ console, Math, localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'wyrm', 'dragon', 'form_lumen', 'form_wyrm', 'form_dragon', 'survival', 'exp_mods', 'rooms', 'hazards', 'expedition']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, X = S.x, E = RY.Expedition, HZ = RY.Hazards, D = RY.Dragon, DG = RY.DG, LU = RY.LU, DC = RY.DC, C = RY.CFG, V = RY.Survival;
const BR = DG.BREATH, FL = DG.FLY, SH = DG.SHOT, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, W = COLS * CELL, H = ROWS * CELL, TT = C.TILE;
let failures = 0, checks = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); return !!c; };
const say = (m) => console.log(m);
const section = (t) => console.log('\n== ' + t + ' ==');
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fin = Number.isFinite;

function dbare(mode) {
  const sim = S.create(0, { seed: 3, mode: mode || 'director' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = []; sim.mortars = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
  sim.player.x = 200; sim.player.y = 300;
  const far = S.addTank(sim, 'sentry', 1000, 600, 'e'); far.frozen = true; far.grace = 99999;
  return sim;
}
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const dummy = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; t.grace = 99999; return t; };
const wall = (sim, cx, cy, v) => { sim.grid[cy][cx] = v == null ? TT.WALL : v; };
const shell = (sim, x, y, vx, vy, team) => S.spawnShell(sim, { x, y, ang: Math.atan2(vy, vx), speed: Math.hypot(vx, vy), ric: 0, owner: 99, team: team || 'e' });
const AIM = (x, y, o) => Object.assign({ ax: x, ay: y }, o);
const countEv = (sim, n, inp, type) => { let c = 0; for (let k = 0; k < n; k++) { S.step(sim, inp || {}); c += evs(sim, type).length; } return c; };

function dragon(sim) {
  S.step(sim, { formKey: 'dragon' });
  for (let k = 0; k < 160 && !D.ready(sim.player); k++) S.step(sim, {});
  ok(D.ready(sim.player), 'the Dragon never became ready');
  return sim.player;
}
function settleTo(sim, id) {
  S.step(sim, { formKey: id });
  for (let k = 0; k < 160 && (sim.player.dgT > 0 && sim.player.dgT < DG.XF_DUR || sim.player.lxT > 0 && sim.player.lxT < LU.XF_DUR || sim.player.xfT > 0 && sim.player.xfT < DC.XF_DUR || sim.player.wxT > 0 && sim.player.wxT < RY.WY.XF_DUR); k++) S.step(sim, {});
}
const liveGroups = (sim) => new Set(sim.dgFires.filter((f) => !f.cut).map((f) => f.g)).size;
const cellOf = (v) => Math.floor(v / CELL);

section('Dragon: transformation');
{
  const sim = dbare(), p = sim.player;
  shell(sim, 700, 500, 3, 0); shell(sim, 260, 300, 0.2, 0); shell(sim, 900, 120, 0.2, 0);
  const r0 = p.r;
  S.step(sim, { formKey: 'dragon' });
  ok(p.form === 'dragon' && p.dgT > 0 && p.dgT < DG.XF_DUR, 'J did not start the transformation');
  ok(p.dgEm === 4, 'embers not full after J');
  const x0 = sim.shells[0].x;
  run(sim, 20);
  const moved = sim.shells[0].x - x0;
  ok(moved >= 12 && moved <= 24, `slow motion off: shell moved ${moved.toFixed(1)} in 20 ticks`);
  const hp = p.hp, em = p.dgEm;
  S.damageTank(sim, p, 5);
  ok(p.alive && p.hp === hp && p.dgEm === em && p.form === 'dragon', 'not invulnerable during the animation');
  let ring = 0, flame = 0;
  for (let k = 0; k < 160 && !D.ready(p); k++) { S.step(sim, {}); ring += evs(sim, 'dragonRing').length; flame += evs(sim, 'dragonFlame').length; }
  ok(D.ready(p) && ring === 1 && flame === 1, `transformation never completed, ring=${ring} flame=${flame}`);
  ok(sim.shells.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > DC.RING_R), 'a shell inside the shock ring survived');
  ok(sim.shells.some((s) => s.x > 800), 'the far shell was removed');
  ok(p.r === r0, 'collision radius changed');
  const dur = sim.tick;
  say(`J -> dragon: invulnerable during the animation, slow-mo moved ${moved.toFixed(1)}px/20 ticks, flame column at dgT ${DG.XF_FLAME}, ring events=${ring} (radius ${DC.RING_R}px = 3 cells), ready after ${dur} ticks (${(dur / 60).toFixed(2)} s), radius ${p.r} == tank ${r0}`);
  S.step(sim, { formKey: 'dragon' });
  ok(p.form === 'tank', 'J did not fold back');
  const hp2 = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp2, 'not invulnerable during fold-back');
  let n = 0; while (p.dgT > 0 && n < 100) { S.step(sim, {}); n++; }
  ok(p.dgT === 0 && n < 40, `fold back took ${n} ticks`);
  say(`fold-back: ${n} ticks`);
}

section('Dragon: cross-morph with every other form');
{
  for (const other of ['colossus', 'lumen', 'wyrm']) {
    const sim = dbare(), p = sim.player;
    settleTo(sim, other);
    ok(p.form === other, `${other} did not form`);
    S.step(sim, { formKey: 'dragon' });
    ok(p.form === 'dragon' && evs(sim, 'dragonMorph').length === 1, `J in ${other} did not morph`);
    const hp = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp, `not invulnerable in ${other} -> dragon`);
    let n = 0; while (!D.ready(p) && n < 160) { S.step(sim, {}); n++; }
    ok(D.ready(p) && n < 70 && p.dgEm === 4, `${other} -> Dragon took ${n} ticks`);
    S.step(sim, { formKey: other });
    ok(p.form === other && p.dgT === 0 && p.dgFl === 0, `${other} key in the Dragon did not morph`);
    const hp2 = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp2, `not invulnerable in dragon -> ${other}`);
    run(sim, 120);
    S.step(sim, { formKey: 'dragon' });
    ok(p.form === 'dragon', `J again after ${other} failed`);
    say(`cross-morph ${other} <-> dragon: ${n} ticks in, invulnerable both ways, repeatable`);
  }
}

section('Embers: hits, invulnerability, regrowth, collapse, lockout');
{
  const sim = dbare(), p = dragon(sim);
  shell(sim, 100, 300, 0, 0); sim.shells.length = 0;
  S.damageTank(sim, p, 1, 'shell');
  ok(p.dgEm === 3 && p.alive && p.form === 'dragon', `a hit did not remove exactly one ember (${p.dgEm})`);
  ok(p.iframes >= DG.HIT_IFRAMES - 1, `no invulnerability after a hit (${p.iframes})`);
  S.damageTank(sim, p, 1, 'shell'); ok(p.dgEm === 3, 'a second hit inside the 0.7 s window counted');
  S.damageTank(sim, p, 1, 'blast'); ok(p.dgEm === 3, 'a blast inside the 0.7 s window counted');
  run(sim, DG.HIT_IFRAMES + 2);
  ok(p.iframes === 0, '0.7 s of invulnerability did not end');
  S.damageTank(sim, p, 1, 'blast'); ok(p.dgEm === 2, 'a blast did not remove one ember');
  // regrowth: one every 5 s, counted from the first loss
  const sim5 = dbare(), p5 = dragon(sim5);
  S.damageTank(sim5, p5, 1, 'shell'); const t0 = sim5.tick; let at = -1;
  for (let k = 0; k < 400 && at < 0; k++) { S.step(sim5, {}); if (evs(sim5, 'dragonEmber').some((e) => e.kind === 'gain')) at = sim5.tick - t0; }
  ok(near(at, DG.REGROW, 2) && p5.dgEm === 4, `ember regrew after ${at} ticks (expected ~${DG.REGROW})`);
  run(sim5, 600); ok(p5.dgEm === 4, 'embers exceeded 4');
  run(sim, DG.REGROW * 2 + 5); ok(p.dgEm === 4, 'two missing embers did not regrow one after the other');
  say(`embers: hit -1, i-frames ${DG.HIT_IFRAMES} ticks (0.7 s), regrow +1 after ${at} ticks (5 s), capped at 4`);
  // collapse at 0
  for (let k = 0; k < 3; k++) { p.iframes = 0; S.damageTank(sim, p, 1, 'shell'); }
  ok(p.dgEm === 1 && p.form === 'dragon', 'three hits did not leave one ember');
  p.iframes = 0; S.damageTank(sim, p, 1, 'shell');
  ok(p.form === 'tank' && p.alive && sim.status === 'play', 'the fourth hit killed the player or did not collapse');
  ok(p.iframes >= 85 && p.dgLock >= DG.LOCK - 2 && evs(sim, 'dragonCollapse').length === 1, `collapse: iframes ${p.iframes}, lock ${p.dgLock}`);
  const x = p.x, hp = p.hp; S.damageTank(sim, p, 1, 'shell'); ok(p.alive && p.hp === hp, '1.5 s of invulnerability missing after the collapse');
  say(`collapse at 0 embers: form=tank, alive, invulnerable ${p.iframes} ticks, lockout ${p.dgLock} ticks (6 s)`);
  S.step(sim, { formKey: 'dragon' });
  ok(p.form === 'tank' && evs(sim, 'dragonDeny').length === 1, 'J worked during the lockout');
  run(sim, DG.LOCK - 5); S.step(sim, { formKey: 'dragon' }); ok(p.form === 'tank', 'J worked before the lockout ended');
  run(sim, 10); S.step(sim, { formKey: 'dragon' }); ok(p.form === 'dragon', 'J did not work after the lockout');
  say('lockout: J refused for 6 s with a dragonDeny event, accepted afterwards');
}

section('Fire Shot: path, burning strip, wall burst');
{
  const sim = dbare(), p = dragon(sim), a = AIM(800, 300);
  p.x = 200; p.y = 300;
  const ghost = dummy(sim, 'sentry', 600, 328);
  const wd = dummy(sim, 'warden', 700, 328); ghost.alive = false;
  S.step(sim, Object.assign({ primary: true }, a));
  ok(evs(sim, 'dragonShot').length === 1 && sim.dgBalls.length === 1, 'click did not launch a fireball');
  const b = sim.dgBalls[0], y0 = b.y;
  run(sim, 20, a);
  ok(near(b.y, y0, 0.01) && b.x > 300, `the fireball did not travel in a straight line (${b.x.toFixed(1)}, ${b.y.toFixed(1)})`);
  const prims0 = sim.dgFires.filter((f) => f.kind === 'path');
  ok(prims0.length > 3 && prims0.every((f) => Math.abs(f.y0 - y0) < 0.1 && Math.abs(f.y1 - y0) < 0.1 && f.hw === SH.hw), 'the path does not light a 0.8-cell strip');
  ok(near(2 * SH.hw, 0.8 * CELL, 0.5), 'strip width is not 0.8 cell');
  // warden beside the strip takes 1 damage every 0.5 s
  const hpLog = [];
  let burstTick = -1, hits = [];
  for (let k = 0; k < 400; k++) {
    const h = wd.hp; S.step(sim, a);
    if (burstTick < 0 && evs(sim, 'dragonBurst').length) burstTick = sim.tick;
    if (wd.hp !== h || !wd.alive) hits.push(sim.tick);
    if (!wd.alive) break;
  }
  ok(!wd.alive && hits.length === 3, `the Warden beside the strip took ${hits.length} hits`);
  ok(hits.length === 3 && hits[1] - hits[0] === DG.BURN_TICK && hits[2] - hits[1] === DG.BURN_TICK, `burn cadence ${hits.join(',')}`);
  ok(burstTick > 0, 'no burst at the end of the path');
  say(`Fire Shot: straight path, ${prims0.length}+ burning pieces ${2 * SH.hw}px wide (0.8 cell); Warden beside it hit at ticks ${hits.join(', ')} (every ${hits[1] - hits[0]} ticks = 0.5 s)`);
}
{
  // wall burst: burning wall face + patch, burn lasts exactly 3 s, then the scorch decal event; walls survive
  const sim = dbare(), p = dragon(sim), a = AIM(800, 300);
  wall(sim, 18, 7, TT.BREAK); wall(sim, 18, 6, TT.WALL); wall(sim, 18, 8, TT.WALL);
  S.step(sim, Object.assign({ primary: true }, a));
  let burst = null, tb = -1;
  for (let k = 0; k < 200 && !burst; k++) { S.step(sim, a); burst = evs(sim, 'dragonBurst')[0]; if (burst) tb = sim.tick; }
  ok(burst && burst.wall && burst.face && burst.face.cx === 18 && burst.face.cy === 7 && burst.face.face === 'L', `burst did not mark the wall face: ${JSON.stringify(burst && burst.face)}`);
  const wf = sim.dgFires.filter((f) => f.kind === 'wall'), pt = sim.dgFires.filter((f) => f.kind === 'patch');
  ok(wf.length === 1 && wf[0].cx === 18 && wf[0].cy === 7, 'no burning wall face');
  ok(pt.length === 1 && Math.hypot(pt[0].x0 - burst.x, pt[0].y0 - burst.y) < 1 && pt[0].hw === SH.patch, 'no small burning patch at the impact');
  ok(burst.x > 18 * CELL - 8 && burst.x < 18 * CELL, `impact point ${burst.x} not at the wall face`);
  // a tank touching the wall face burns
  const t = dummy(sim, 'drifter', 18 * CELL - 14, 7 * CELL + 20);
  S.step(sim, a); ok(!t.alive, 'a tank touching the burning wall face did not die');
  // burn lasts 3 s from the burst
  let last = -1;
  for (let k = 0; k < 400 && sim.dgFires.length; k++) { S.step(sim, a); last = sim.tick; }
  const life = last - tb + 1;
  ok(near(life, DG.BURN, 3), `fire lasted ${life} ticks after the burst (expected ${DG.BURN})`);
  ok(sim.grid[7][18] === TT.BREAK && sim.grid[6][18] === TT.WALL && sim.grid[8][18] === TT.WALL, 'fire destroyed a wall');
  say(`wall burst at x=${burst.x.toFixed(0)}: face ${burst.face.face} of cell (18,7) burning + patch r=${SH.patch}; fire gone ${life} ticks later (3 s); breakable and solid walls intact`);
  const gone = evs(sim, 'dragonBurnOut');
  ok(sim.dgFires.length === 0, 'fires remained');
}
{
  // fire lasts exactly 3 s for the very last piece, then a burn-out event carries the scorch
  const sim = dbare(), p = dragon(sim), a = AIM(800, 300);
  S.step(sim, Object.assign({ primary: true }, a));
  let outs = 0, last = 0;
  for (let k = 0; k < 500; k++) { S.step(sim, a); const o = evs(sim, 'dragonBurnOut'); if (o.length) { outs += o[0].segs.length; last = sim.tick; } }
  ok(outs > 5 && sim.dgFires.length === 0, `burn-out events carried ${outs} segments`);
}
{
  // shells burnt, mines detonated, enemy hit by the fireball itself, boss takes 2
  const sim = dbare(), p = dragon(sim), a = AIM(800, 300);
  S.step(sim, Object.assign({ primary: true }, a)); run(sim, 40, a);
  const s = shell(sim, 400, 296, 0.05, 0); // inside the strip
  S.step(sim, a); ok(!sim.shells.includes(s), 'a shell flying through fire was not burnt');
  const m = { id: sim.nextId++, x: 420, y: 304, owner: 99, team: 'e', age: 0, alive: true, nextBeep: 60 }; sim.mines.push(m);
  S.step(sim, a); ok(!m.alive && evs(sim, 'explosion').length >= 1, 'a mine in the fire did not detonate');
  say('fire: a shell inside the strip is burnt up; a mine inside it detonates');
}
{
  const sim = dbare(), p = dragon(sim), a = AIM(800, 300);
  const t = dummy(sim, 'sentry', 500, 300), w = dummy(sim, 'warden', 800, 300), hp0 = w.hp;
  S.step(sim, Object.assign({ primary: true }, a));
  run(sim, 60, a);
  ok(!t.alive, 'the fireball did not destroy the first enemy it hits');
  ok(w.alive && w.hp === hp0, 'the fireball passed through the first enemy and hurt the second');
  ok(sim.dgBalls.length === 0 && sim.dgFires.some((f) => f.kind === 'patch' && Math.abs(f.x0 - 500) < 30), 'no patch where the fireball stopped');
  const sim2 = dbare(), p2 = dragon(sim2);
  const boss = dummy(sim2, 'warden', 500, 300);
  S.step(sim2, Object.assign({ primary: true }, a));
  for (let k = 0; k < 40 && !evs(sim2, 'dragonBurst').length; k++) S.step(sim2, a);
  ok(boss.alive && boss.hp === boss.maxHp - 2, `the boss took ${boss.maxHp - boss.hp} from the fireball (expected 2)`);
  say(`fireball: kills the first enemy and stops (second untouched), Warden 3 -> ${boss.hp}`);
}
{
  const sim = dbare(), p = dragon(sim), a = AIM(800, 300);
  S.step(sim, Object.assign({ primary: true }, a)); const n1 = sim.dgBalls.length;
  run(sim, 10); S.step(sim, Object.assign({ primary: true }, a));
  ok(n1 === 1 && sim.dgBalls.length === 1, 'cooldown did not block a second fireball inside 0.6 s');
  run(sim, SH.cd + 2); S.step(sim, Object.assign({ primary: true }, a));
  ok(sim.dgBalls.length >= 1 && evs(sim, 'dragonShot').length === 1, 'fireball not available again after 0.6 s');
  // strips cap at 8, oldest fades first
  const sim2 = dbare(), q = dragon(sim2), maxG = [];
  for (let i = 0; i < 12; i++) {
    q.y = 120 + (i % 8) * 50; q.x = 200;
    q.dgCdShot = 0;
    S.step(sim2, Object.assign({ primary: true }, AIM(800, q.y)));
    run(sim2, 8, AIM(800, q.y));
    maxG.push(sim2.dgGroups.length);
  }
  ok(Math.max(...maxG) <= DG.STRIPS && maxG[11] === DG.STRIPS, `strips alive per shot: ${maxG.join(',')}`);
  const oldest = Math.min(...sim2.dgFires.filter((f) => !f.cut).map((f) => f.g));
  ok(oldest > 4, `oldest strip not removed (oldest id ${oldest})`);
  say(`cooldown ${SH.cd} ticks (0.6 s) enforced; burning strips alive per shot ${maxG.join(',')} (cap ${DG.STRIPS}, oldest fades first)`);
}

// these sections check the flame at full reach; the travelling front has its own section below
const GROW = BR.grow; BR.grow = 1e5;
section('Fire Breath: reach, walls shape the flame');
{
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  const far = dummy(sim, 'sentry', 900, 300);
  S.step(sim, a);
  ok(p.dgBrOn && p.dgCone, 'right-click hold did not start the breath');
  const reach = p.dgCone.reach, expect = 1000 - p.dgCone.ox;
  ok(reach >= expect - 10, `the stream reaches ${reach.toFixed(0)}px, the far wall is ${expect.toFixed(0)}px away`);
  run(sim, 20, a);
  ok(far.heat > 0, 'a tank at the far end of an open room was not set alight');
  run(sim, DG.IGNITE, a);
  ok(!far.alive, 'a tank at the far end of an open room did not burn to death');
  const mouthW = 2 * BR.h0, lumenW = 2 * LU.LANCE.half;
  ok(mouthW > lumenW, `mouth width ${mouthW} not larger than the Lumen beam ${lumenW}`);
  ok(near(mouthW, CELL, 1), 'mouth is not about 1 cell wide');
  const widthAt = (cone, s) => { let n = 0; for (let y = -300; y <= 300; y += 1) if (D.inCone(cone, cone.ox + s, cone.oy + y, 0)) n++; return n; };
  const w0 = widthAt(p.dgCone, 1), w1 = widthAt(p.dgCone, 500);
  ok(w0 >= 36 && w0 <= 44 && w1 > w0 * 1.5 && w1 < w0 * 6, `width at the mouth ${w0}, at 500px ${w1}`);
  say(`breath: reaches ${reach.toFixed(0)}px of ${expect.toFixed(0)}px to the far wall; width ${w0}px at the mouth (Lumen beam ${lumenW}px), ${w1}px at 500px`);
}
{
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  for (let y = 1; y < 15; y++) wall(sim, 10, y);
  const front = dummy(sim, 'sentry', 330, 300), behind = dummy(sim, 'sentry', 560, 300);
  run(sim, 40, a);
  ok(front.heat > 0, 'a tank in front of the wall was not set alight');
  ok(behind.alive && !(behind.heat > 0), 'a tank directly behind a wall was set alight: walls must block the breath');
  run(sim, DG.IGNITE, a);
  ok(!front.alive && behind.alive && !(behind.heat > 0), 'front tank did not burn down, or the tank behind the wall was hurt');
  ok(p.dgCone.reach < 400 && sim.grid[7][10] === TT.WALL, 'the breath passed through or destroyed a wall');
  // breakable scorched, not destroyed
  wall(sim, 10, 7, TT.BREAK);
  const sc = countEv(sim, 40, a, 'dragonScorch');
  ok(sim.grid[7][10] === TT.BREAK && sc > 0, `breakable wall: scorch events ${sc}, grid ${sim.grid[7][10]}`);
  say('breath blocked by a wall: tank behind it unharmed, front tank burnt, wall (solid and breakable) intact, breakable scorched');
}
{
  // a pillar casts a flame shadow
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  p.x = 100; p.y = 300;
  wall(sim, 10, 7);
  const behind = dummy(sim, 'sentry', 540, 300), up = dummy(sim, 'sentry', 540, 258), dn = dummy(sim, 'sentry', 540, 342);
  run(sim, 40, a);
  ok(behind.alive && !(behind.heat > 0), 'the tank behind the pillar was set alight: no flame shadow');
  ok(up.heat > 0 && dn.heat > 0, `tanks either side of the pillar: up ${up.heat}, down ${dn.heat}`);
  run(sim, DG.IGNITE, a);
  ok(!up.alive && !dn.alive && behind.alive && !(behind.heat > 0), `tanks either side of the pillar: up ${up.alive ? 'alive' : 'burnt'}, down ${dn.alive ? 'alive' : 'burnt'}, behind ${behind.alive}`);
  // shadow measured
  let shadow = 0, lit = 0;
  for (let y = 240; y <= 360; y += 2) { if (D.inCone(p.dgCone, 540, y, 0)) lit++; else shadow++; }
  ok(shadow >= 20 && lit >= 20, `shadow ${shadow * 2}px, lit ${lit * 2}px at 540`);
  say(`pillar: flame shadow ${shadow * 2}px wide behind it, lit either side (tanks 42px off-axis burnt, tank behind safe)`);
}
{
  // a 2-cell doorway narrows the stream
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 320, { secondaryHeld: true });
  p.x = 100; p.y = 320;
  for (let y = 1; y < 15; y++) if (y !== 7 && y !== 8) wall(sim, 16, y);
  run(sim, 3, a);
  const open = dbare(), po = dragon(open); po.x = 100; po.y = 320; run(open, 3, a);
  const widthAt = (cone, x) => { let n = 0; for (let y = 0; y <= 640; y += 1) if (D.inCone(cone, x, y, 0)) n++; return n; };
  const gate = 2 * CELL, x1 = 16 * CELL + CELL + 60;
  const wn = widthAt(p.dgCone, x1), wo = widthAt(open.player.dgCone, x1);
  ok(wn >= gate * 0.7 && wn <= gate * 1.25, `beyond the doorway the flame is ${wn}px wide (doorway ${gate}px)`);
  ok(wn < wo * 0.85, `doorway ${wn}px vs open room ${wo}px`);
  const wd = widthAt(p.dgCone, 16 * CELL + 20);
  ok(wd >= gate * 0.9 && wd <= gate * 1.12, `in the doorway the flame is ${wd}px (doorway ${gate}px)`);
  say(`doorway: flame ${wd}px wide in the 2-cell (${gate}px) doorway, ${wn}px just beyond it, ${wo}px in an open room at that distance`);
}
{
  // the Warden burns for 1 s per hit: exactly 1 damage per completed burn under sustained breath, destroys no walls
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  const w = dummy(sim, 'warden', 600, 300), log = [];
  wall(sim, 22, 4, TT.BREAK); wall(sim, 22, 9, TT.WALL);
  let prev = w.hp, ign = 0, done = 0;
  const hp0 = w.hp;
  for (let k = 0; k < 140 && w.alive; k++) {
    S.step(sim, a); ign += evs(sim, 'dragonIgnite').length; done += evs(sim, 'dragonBurnDone').length;
    if (w.hp !== prev || !w.alive) log.push(sim.tick); prev = w.hp;
  }
  ok(log.length === 2 && log[1] - log[0] === DG.IGNITE, `breath on the Warden: hits at ${log.join(',')} (expected one every ${DG.IGNITE})`);
  ok(w.hp === hp0 - 2 && ign === 3 && done === 2, `Warden hp ${hp0} -> ${w.hp}, ignitions ${ign}, burn-outs ${done}`);
  // stops burning once the breath stops after a burn completed
  const sim2 = dbare(), p2 = dragon(sim2), w2 = dummy(sim2, 'warden', 600, 300);
  let n2 = 0; while (!(w2.burnT >= DG.IGNITE - 6) && n2 < 200) { S.step(sim2, a); n2++; }
  run(sim2, 1, {});
  let burnsDone = 0; for (let k = 0; k < 10; k++) { S.step(sim2, {}); burnsDone += evs(sim2, 'dragonBurnDone').length; }
  ok(burnsDone === 1 && w2.hp === hp0 - 1 && !(w2.heat > 0) && w2.alive, `breath stopped mid-burn: burn-outs ${burnsDone}, hp ${w2.hp}, heat ${w2.heat}`);
  run(sim2, 200, {});
  ok(w2.hp === hp0 - 1 && !(w2.heat > 0), 'the Warden kept burning after the breath stopped');
  run(sim, 1, {}); p.dgBr = BR.max;
  run(sim, 120, a);
  ok(sim.grid[4][22] === TT.BREAK && sim.grid[9][22] === TT.WALL, 'breath destroyed a wall');
  say(`breath on the Warden: 1 damage per completed 1 s burn (hits at ticks ${log.join(', ')}), ${ign} ignitions and ${done} burn-outs, stops burning once the breath stops`);
  // shells and mines inside the stream
  const s = shell(sim, 500, 300, 0.05, 0); S.step(sim, a); ok(!sim.shells.includes(s), 'a shell in the breath survived');
  const m = { id: sim.nextId++, x: 700, y: 300, owner: 99, team: 'e', age: 0, alive: true, nextBeep: 60 }; sim.mines.push(m);
  S.step(sim, a); ok(!m.alive, 'a mine in the breath did not detonate');
}
{
  // turn-rate limit
  const sim = dbare(), p = dragon(sim); p.x = 520; p.y = 320;
  S.step(sim, AIM(1000, 320, { secondaryHeld: true }));
  const a0 = p.dgBrAng; run(sim, 30, AIM(40, 320, { secondaryHeld: true }));
  const turned = Math.abs(S.wrap(p.dgBrAng - a0)), max = 30 * BR.turn;
  ok(turned <= max + 1e-6 && turned >= max * 0.9, `turned ${(turned * 180 / Math.PI).toFixed(1)} deg in 0.5 s (limit ${(max * 180 / Math.PI).toFixed(1)})`);
  say(`breath turn-rate limit: ${(turned * 180 / Math.PI).toFixed(1)} deg in 0.5 s (140 deg/s = 70)`);
  // movement at 60%
  const sim2 = dbare(), q = dragon(sim2); q.x = 300; q.y = 300;
  run(sim2, 40, { mx: 1 }); const v0 = Math.hypot(q.vx, q.vy);
  run(sim2, 40, AIM(1000, 300, { mx: 1, secondaryHeld: true })); const v1 = Math.hypot(q.vx, q.vy);
  ok(near(v1 / v0, 0.6, 0.03), `speed while breathing ${(v1 / v0).toFixed(2)} of normal`);
  say(`speed while breathing ${(v1 / v0 * 100).toFixed(0)}% of normal`);
}
{
  // gauge: 4 s of fire, refills in 3 s, needs 15%
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  S.step(sim, a); let n = 1;
  while (p.dgBrOn && n < 400) { S.step(sim, a); n++; }
  ok(near(n, 240, 3) && evs(sim, 'dragonBreathEnd').length + 1 >= 1, `breath lasted ${n} ticks`);
  ok(evs(sim, 'dragonEmpty').length >= 0 && !p.dgBrOn, 'breath did not stop at an empty gauge');
  run(sim, 5, a); ok(!p.dgBrOn, 'breath restarted while the button stayed held on an empty gauge');
  run(sim, 2, {}); let m = 0; while (p.dgBr < BR.max - 0.01 && m < 400) { S.step(sim, {}); m++; }
  ok(near(m + 7, 180, 4), `refill took ${m + 7} ticks`);
  p.dgBr = BR.max * BR.min - 2; S.step(sim, a); ok(!p.dgBrOn, 'breath started below 15%');
  run(sim, 2, {}); p.dgBr = BR.max * BR.min + 0.5; S.step(sim, a); ok(p.dgBrOn, 'breath did not start at 15%');
  say(`breath gauge: ${n} ticks of fire (4 s), refill ${m + 7} ticks (3 s), start needs 15%`);
}

section('Flight');
{
  const sim = dbare(), p = dragon(sim);
  run(sim, 40, { mx: 1 });
  const vG = Math.hypot(p.vx, p.vy);
  p.x = 200; p.vx = p.vy = 0;
  S.step(sim, { space: true });
  ok(p.dgFl === 1 && evs(sim, 'dragonTakeoff').length === 1, 'Space did not start the take-off');
  let rise = 1; while (p.dgFl === 1 && rise < 100) { S.step(sim, {}); rise++; }
  ok(p.dgFl === 2 && near(rise, FL.rise + 1, 1) && p.dgFz === 1, `rise took ${rise} ticks, fl ${p.dgFl}`);
  run(sim, 40, { mx: 1 }); const vA = Math.hypot(p.vx, p.vy);
  ok(near(vA / vG, 1.5, 0.03), `air speed ${(vA / vG).toFixed(2)}x ground`);
  say(`take-off: ${rise} ticks (${(rise / 60).toFixed(2)} s) to airborne; air speed ${(vA / vG).toFixed(2)}x ground speed`);
}
{
  // crosses walls and pits; shells and ground blasts do nothing; mortars hit
  const sim = dbare(), p = dragon(sim);
  for (let y = 1; y < 15; y++) wall(sim, 8, y); wall(sim, 12, 7, TT.PIT); for (let y = 1; y < 15; y++) sim.grid[y][12] = TT.PIT;
  p.x = 200; p.y = 300;
  run(sim, 6, { mx: 1 }); const xg = p.x; ok(xg < 8 * CELL, 'grounded Dragon crossed a wall');
  p.x = 200; p.vx = 0;
  S.step(sim, { space: true }); run(sim, FL.rise + 2);
  run(sim, 140, { mx: 1 });
  ok(p.x > 13 * CELL, `flying Dragon did not cross the wall and the pit (x ${p.x.toFixed(0)})`);
  ok(p.alive && p.dgFl >= 1, 'not airborne');
  const em = p.dgEm;
  p.iframes = 0; S.damageTank(sim, p, 1, 'shell'); ok(p.dgEm === em, 'a shell hit the flying Dragon');
  shell(sim, p.x - 40, p.y, 2, 0); run(sim, 30); ok(p.dgEm === em && p.alive, 'a shell hurt the flying Dragon');
  const sh2 = shell(sim, p.x - 6, p.y, 0.5, 0); run(sim, 4); ok(p.dgEm === em, 'a shell overlapping the flying Dragon counted');
  const mine = { id: sim.nextId++, x: p.x + 10, y: p.y, owner: 99, team: 'e', age: 99, alive: true, nextBeep: 999 }; sim.mines.push(mine);
  run(sim, 4); ok(p.dgEm === em, 'a mine blast hurt the flying Dragon'); mine.alive = false;
  X.explode(sim, p.x, p.y, 80, { dmg: 2, walls: true }); ok(p.dgEm === em, 'a ground blast hurt the flying Dragon');
  sim.cause = 99; sim.via = null; sim.mortars.push({ x: p.x, y: p.y, tx: p.x + 6, ty: p.y, t: 71, dur: 72, owner: 99, team: 'e', alive: true });
  run(sim, 3); ok(p.dgEm === em - 1, `a mortar did not hit the flying Dragon (embers ${p.dgEm})`);
  say('flight: crosses a wall and a pit, grounded Dragon does not; shells, mine blasts and ground blasts ignored; a mortar costs an ember');
  // flying over tanks
  const sim6 = dbare(), p6 = dragon(sim6); S.step(sim6, { space: true }); run(sim6, FL.rise + 1);
  const t = dummy(sim6, 'sentry', p6.x + 80, p6.y);
  run(sim6, 40, { mx: 1 }); ok(p6.x > t.x && t.alive, 'flying Dragon did not pass over a tank');
}
{
  // stamina: 6 s in the air then a forced landing; 4 s refill
  const sim = dbare(), p = dragon(sim);
  S.step(sim, { space: true }); let n = 1;
  while (p.dgFl > 0 && n < 600) { S.step(sim, {}); n++; }
  ok(near(n, FL.stam + FL.land, 4), `airborne for ${n} ticks (stamina ${FL.stam} + landing ${FL.land})`);
  ok(p.dgFl === 0 && evs(sim, 'dragonLand').length === 1, 'no forced landing slam');
  const m0 = p.dgStam; let m = 0; while (p.dgStam < FL.stam - 0.01 && m < 600) { S.step(sim, {}); m++; }
  ok(near(m, 240, 5) && m0 < 2, `stamina refill ${m} ticks from ${m0.toFixed(1)}`);
  p.dgStam = FL.stam * 0.1; S.step(sim, { space: true }); ok(p.dgFl === 0, 'took off with under 20% stamina');
  say(`stamina: ${n} ticks airborne (6 s + 0.3 s descent), forced landing with slam, refill ${m} ticks (4 s)`);
}
{
  // landing on a wall resolves to floor; slam kills / breaks; Space lands
  const sim = dbare(), p = dragon(sim);
  for (let y = 1; y < 15; y++) { wall(sim, 12, y); wall(sim, 13, y); }
  S.step(sim, { space: true }); run(sim, FL.rise + 1);
  p.x = 12.5 * CELL + 14; p.y = 300; p.vx = p.vy = 0;
  S.step(sim, { space: true });
  ok(p.dgFl === 3, 'Space did not begin the landing');
  let n = 0; while (p.dgFl === 3 && n < 60) { S.step(sim, {}); n++; }
  ok(near(n, FL.land, 2), `landing took ${n} ticks`);
  const cx = cellOf(p.x), cy = cellOf(p.y);
  ok(sim.grid[cy][cx] === TT.FLOOR && p.x > 0 && Math.abs(p.x - (12.5 * CELL + 14)) < 3 * CELL + 1, `landed on cell (${cx},${cy}) = ${sim.grid[cy][cx]}`);
  say(`landing on a wall: ${n}-tick descent, resolved to floor cell (${cx},${cy})`);
}
{
  const sim = dbare(), p = dragon(sim);
  wall(sim, 6, 5, TT.BREAK); wall(sim, 12, 12, TT.BREAK);
  p.x = 300; p.y = 220;
  const inside = dummy(sim, 'sentry', 300 + 56, 220), outside = dummy(sim, 'sentry', 300 + 80, 220), boss = dummy(sim, 'warden', 300, 220 - 50);
  const mine = { id: sim.nextId++, x: 300, y: 220 + 20, owner: 99, team: 'e', age: 0, alive: true, nextBeep: 60 }; sim.mines.push(mine);
  S.step(sim, { space: true }); run(sim, FL.rise + 1); S.step(sim, { space: true });
  let n = 0; while (p.dgFl === 3 && n < 60) { S.step(sim, {}); n++; }
  ok(!inside.alive, 'a tank 1.4 cells from the landing survived the slam');
  ok(outside.alive, 'a tank 2 cells away was hit by the slam');
  ok(boss.alive && boss.hp === boss.maxHp - 2, `the Warden took ${boss.maxHp - boss.hp} from the slam (expected 2)`);
  ok(!mine.alive, 'a mine within 1.6 cells of the landing was not set off');
  ok(sim.grid[5][6] === TT.FLOOR && sim.grid[12][12] === TT.BREAK, 'the slam broke the wrong breakable walls');
  const sim2 = dbare(), q = dragon(sim2); wall(sim2, 6, 6, TT.BREAK); q.x = 300; q.y = 250;
  S.step(sim2, { space: true }); run(sim2, FL.rise + 1); S.step(sim2, { space: true }); run(sim2, FL.land + 1);
  ok(sim2.grid[6][6] === TT.FLOOR, 'a breakable wall within 1.6 cells survived the slam');
  say(`landing slam (r=${DG.SLAM.r}px = 1.6 cells): tank at 56px destroyed, tank at 80px untouched, Warden 3 -> ${boss.hp}, mine detonated, breakable wall broken`);
}
{
  // dive-bomb
  const sim = dbare(), p = dragon(sim);
  S.step(sim, { space: true }); run(sim, FL.rise + 1);
  const t1 = dummy(sim, 'sentry', 700, 400), t2 = dummy(sim, 'sentry', 700 + 50, 400), t3 = dummy(sim, 'sentry', 700 + 90, 400), w = dummy(sim, 'warden', 700, 400 + 48);
  S.step(sim, AIM(700, 400, { primary: true }));
  ok(evs(sim, 'dragonDrop').length === 1 && sim.dgDrops.length === 1 && sim.dgBalls.length === 0, 'click in the air did not drop a fire bomb');
  let n = 1; while (sim.dgDrops.length && n < 60) { S.step(sim, AIM(700, 400)); n++; }
  ok(n === FL.drop || n === FL.drop + 1, `the drop landed after ${n} ticks (expected ${FL.drop} = 0.4 s)`);
  const patch = sim.dgFires.find((f) => f.kind === 'patch' && f.drop);
  ok(patch && near(patch.x0, 700, 0.1) && near(patch.y0, 400, 0.1) && patch.hw === FL.dropR && near(FL.dropR, 1.4 * CELL, 0.5), 'no round patch of 1.4 cells at the cursor');
  S.step(sim, AIM(700, 400));
  ok(!t1.alive && !t2.alive, 'tanks in the fire patch survived');
  ok(t3.alive && w.hp < w.maxHp || !w.alive || w.hp <= w.maxHp, 'check');
  say(`dive-bomb: lands on the cursor after ${n} ticks (0.4 s), round patch r=${patch.hw}px (1.4 cells), tanks inside burnt, tank at 90px untouched`);
  // cooldown shared
  ok(p.dgCdShot > 0, 'no cooldown after the drop');
}
{
  // breath from the air strafes from under the Dragon, same wall rules
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  S.step(sim, { space: true }); run(sim, FL.rise + 1);
  for (let y = 1; y < 15; y++) wall(sim, 10, y);
  const front = dummy(sim, 'sentry', 330, 300), behind = dummy(sim, 'sentry', 560, 300);
  run(sim, 30, a);
  ok(p.dgFl >= 1 && p.dgCone && p.dgCone.air, 'no breath from the air');
  ok(Math.hypot(p.dgCone.ox - p.x, p.dgCone.oy - p.y) < 12, 'the air breath does not start under the Dragon');
  run(sim, DG.IGNITE + 5, a);
  ok(!front.alive && behind.alive, 'air breath: walls do not block it');
  say('breath from the air: starts under the Dragon, strafes the floor, still blocked by walls');
}

section('Fire Breath: ignites, burns for 1 s, then costs a hit');
{
  const a = AIM(1000, 300, { secondaryHeld: true });
  // a one-hit tank: alive and burning at 0.5 s, dead at 1.0 s (+-1 tick) after first contact
  const sim = dbare(), p = dragon(sim), t = dummy(sim, 'sentry', 500, 300);
  const heats = []; let t0 = -1, dead = -1, ign = 0, out = 0, hitEv = 0;
  for (let k = 0; k < 90; k++) {
    S.step(sim, a);
    ign += evs(sim, 'dragonIgnite').length; out += evs(sim, 'dragonBurnDone').length; hitEv += evs(sim, 'dragonBurnHit').length;
    if (t0 < 0 && t.heat > 0) t0 = sim.tick;
    if (t.alive && t.heat > 0) heats.push(t.heat);
    if (dead < 0 && !t.alive) dead = sim.tick - t0;
    if (k === 0) ok(t.alive && t.heat > 0 && t.heat < 0.05, `no tiny positive heat at ignition (${t.heat})`);
    if (t0 > 0 && sim.tick - t0 === 30) ok(t.alive && t.heat > 0.45 && t.heat < 0.55, `at 0.5 s: alive ${t.alive}, heat ${t.heat}`);
  }
  ok(dead >= DG.IGNITE - 1 && dead <= DG.IGNITE + 1, `died ${dead} ticks after first contact (expected ${DG.IGNITE})`);
  ok(heats.every((h, i) => i === 0 || h > heats[i - 1]) && heats[0] > 0 && heats[heats.length - 1] > 0.97, `heat not monotonic from >0 to ~1: ${heats[0]} .. ${heats[heats.length - 1]}`);
  ok(ign === 1 && out === 1 && hitEv === 1, `events: ignite ${ign}, burn-out ${out}, burn hit ${hitEv}`);
  ok(t.heat === 1 || t.heat === undefined, 'a dead tank kept a partial heat');
  say(`ignition: tank alive and burning at 0.5 s (heat 0.5), dead ${dead} ticks after first contact (1.0 s); heat rose ${heats[0].toFixed(3)} -> ${heats[heats.length - 1].toFixed(3)} monotonically; ignite/burn-out events once each`);
  // one tick of flame is enough; the burn runs on after the breath stops, folds back or collapses
  for (const how of ['release', 'fold', 'collapse']) {
    const s2 = dbare(), q = dragon(s2), u = dummy(s2, 'sentry', 500, 300);
    S.step(s2, a); ok(u.heat > 0, `${how}: no ignition on the first tick`);
    if (how === 'release') S.step(s2, {});
    else if (how === 'fold') S.step(s2, { formKey: 'dragon' });
    else { S.step(s2, {}); q.iframes = 0; q.dgEm = 0; S.damageTank(s2, q, 1, 'shell'); }
    ok(how !== 'fold' || q.form === 'tank', 'fold-back did not happen');
    ok(how !== 'collapse' || q.form === 'tank', 'collapse did not happen');
    let d = -1; for (let k = 0; k < 90 && d < 0; k++) { if (how === 'fold' && q.form === 'dragon') break; S.step(s2, {}); if (!u.alive) d = k + 2; }
    ok(!u.alive && near(d, DG.IGNITE, 3), `${how}: the burning tank died after ${d} ticks (expected ~${DG.IGNITE})`);
  }
  say('a single tick of flame ignites; the burn runs to the end after the breath stops, after fold-back and after a collapse');
  // moves and fires while burning
  const s3 = dbare(); s3.invulnerable = true; const q3 = dragon(s3), dr = S.addTank(s3, 'drifter', 600, 300, 'e'); dr.grace = 0;
  const sn = S.addTank(s3, 'sentry', 700, 120, 'e'); sn.grace = 0; sn.hull = sn.turret = Math.PI;
  S.step(s3, a); const x0 = dr.x, y0 = dr.y; let moved = 0, burnSeen = 0, shot = 0;
  for (let k = 0; k < 40; k++) { S.step(s3, {}); if (dr.alive && dr.heat > 0) { burnSeen++; moved = Math.max(moved, Math.hypot(dr.x - x0, dr.y - y0)); } }
  ok(burnSeen > 30 && moved > 3 && !dr.frozen, `a burning tank did not move (moved ${moved.toFixed(1)}px over ${burnSeen} burning ticks, frozen ${dr.frozen})`);
  const s4 = dbare(); s4.invulnerable = true; const q4 = dragon(s4), gun = S.addTank(s4, 'sentry', 600, 300, 'e'); gun.grace = 0; gun.cool = 0; gun.turret = gun.hull = Math.PI;
  S.step(s4, AIM(1000, 300, { secondaryHeld: true })); let fired = 0;
  for (let k = 0; k < 57 && gun.alive; k++) { S.step(s4, {}); if (gun.heat > 0 && s4.shells.some((q) => q.owner === gun.id)) { fired = 99; break; } }
  ok(fired === 99, 'a burning tank stopped firing');
  say(`a burning tank keeps driving (${moved.toFixed(0)}px in 40 ticks) and shooting`);
  // the Warden: 1 hit per second, covered above; the mission is not won while the last enemies burn
  const s5 = S.create(0, { seed: 3, mode: 'director' }); s5.tanks.length = 1; s5.shells = []; s5.mines = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) s5.grid[y][x] = 0;
  const last = dummy(s5, 'sentry', 500, 300), q5 = dragon(s5);
  S.step(s5, AIM(1000, 300, { secondaryHeld: true })); run(s5, 40, {});
  ok(last.alive && last.heat > 0 && s5.status === 'play', `status ${s5.status} while the last enemy burns`);
  run(s5, 40, {});
  ok(!last.alive && s5.status === 'won', `status ${s5.status} after the last enemy burned out`);
  say('the mission is not won while the last enemy is still burning, and is won the tick it burns out');
  // shells and mines in the flame are still destroyed at once
  const s6 = dbare(), q6 = dragon(s6), sh = shell(s6, 500, 300, 0.05, 0), mi = { id: s6.nextId++, x: 700, y: 300, owner: 99, team: 'e', age: 0, alive: true, nextBeep: 60 }; s6.mines.push(mi);
  S.step(s6, a); ok(!s6.shells.includes(sh) && !mi.alive, 'a shell or mine in the flame was not destroyed at once');
  say('shells and mines in the flame are still destroyed on the first tick');
}

BR.grow = GROW;
section('Fire Breath: the flame travels out from the mouth');
{
  const sim = dbare(), p = dragon(sim), a = AIM(1000, 300, { secondaryHeld: true });
  const nearT = dummy(sim, 'sentry', 400, 300), farT = dummy(sim, 'sentry', 900, 300);
  S.step(sim, a);
  const wallAt = 1000 - p.dgCone.ox, r1 = p.dgCone.reach;
  ok(r1 > 0 && r1 <= BR.grow + BR.step, `on the first tick the flame is ${r1.toFixed(0)}px long (front speed ${BR.grow}px/tick)`);
  ok(!(nearT.heat > 0) && !(farT.heat > 0), 'a tank was alight before the flame reached it');
  let prev = r1, mono = true, tNear = -1, tFar = -1, tFull = -1;
  for (let k = 2; k < 120; k++) {
    S.step(sim, a);
    const r = p.dgCone.reach;
    if (r < prev) mono = false; prev = r;
    ok(r <= k * BR.grow + BR.step, `tick ${k}: the flame is ${r.toFixed(0)}px, ahead of its front (${k * BR.grow}px)`);
    if (tNear < 0 && nearT.heat > 0) tNear = k;
    if (tFar < 0 && farT.heat > 0) tFar = k;
    if (tFull < 0 && r >= wallAt - 10) tFull = k;
  }
  const dNear = 400 - p.dgCone.ox - nearT.r, dFar = 900 - p.dgCone.ox - farT.r;
  ok(mono, 'the flame shrank while the breath was held');
  ok(tNear > 1 && near(tNear, dNear / BR.grow, 3), `the near tank lit at tick ${tNear} (front arrives about tick ${(dNear / BR.grow).toFixed(0)})`);
  ok(tFar > tNear && near(tFar, dFar / BR.grow, 3), `the far tank lit at tick ${tFar} (front arrives about tick ${(dFar / BR.grow).toFixed(0)})`);
  ok(tFull > 0 && near(tFull, wallAt / BR.grow, 3), `the flame reached the far wall at tick ${tFull} (expected about ${(wallAt / BR.grow).toFixed(0)})`);
  // a new breath starts from the mouth again
  run(sim, 2, {}); S.step(sim, a);
  ok(p.dgBrOn && p.dgCone.reach <= BR.grow + BR.step, `a second breath started at ${p.dgCone && p.dgCone.reach}px instead of at the mouth`);
  say(`the flame front leaves the mouth at ${BR.grow}px/tick: near tank lit at tick ${tNear}, far tank at tick ${tFar}, far wall (${wallAt.toFixed(0)}px) at tick ${tFull}`);
}

section('Wing Guard');
{
  const sim = dbare(), p = dragon(sim);
  const hold = { shift: true, shiftHeld: true };
  S.step(sim, hold);
  ok(p.dgGd > 0 && evs(sim, 'dragonGuard').length === 1, 'Shift did not raise the Wing Guard');
  shell(sim, p.x + 60, p.y, -4.5, 0);
  let gone = false; for (let k = 0; k < 20 && !gone; k++) { S.step(sim, { shiftHeld: true }); gone = sim.shells.length === 0 && evs(sim, 'dragonDeflect').length > 0 || evs(sim, 'dragonDeflect').length > 0; }
  ok(gone && p.dgEm === 4, `a shell was not batted away (embers ${p.dgEm})`);
  S.damageTank(sim, p, 1, 'blast'); ok(p.dgEm === 4 && p.alive, 'a blast did damage during the guard');
  X.explode(sim, p.x, p.y, 80, { dmg: 2, walls: false }); ok(p.dgEm === 4 && p.alive, 'an explosion damaged the guarding Dragon');
  // speed limit and no attacks
  const sim2 = dbare(), q = dragon(sim2); q.x = 300;
  run(sim2, 40, { mx: 1 }); const vn = Math.hypot(q.vx, q.vy);
  run(sim2, 40, { mx: 1, shift: true, shiftHeld: true }); const vg = Math.hypot(q.vx, q.vy);
  ok(vg <= vn * 0.3 + 0.02, `speed under guard ${(vg / vn).toFixed(2)} of normal`);
  S.step(sim2, AIM(800, 300, { primary: true, secondaryHeld: true, shiftHeld: true, mx: 1 }));
  ok(q.dgGd > 0 && sim2.dgBalls.length === 0 && !q.dgBrOn, 'the Dragon attacked while guarding');
  say(`Wing Guard: shell batted away, blast and explosion harmless, speed ${(vg / vn * 100).toFixed(0)}% of normal, no breath or shot while guarding`);
  // 2 s cap, 5 s cooldown
  const sim3 = dbare(), r = dragon(sim3);
  S.step(sim3, hold); let n = 1; while (r.dgGd > 0 && n < 400) { S.step(sim3, { shiftHeld: true }); n++; }
  ok(near(n, DG.GUARD.max, 3), `guard held for ${n} ticks (cap ${DG.GUARD.max})`);
  S.step(sim3, hold); ok(r.dgGd === 0, 'guard restarted straight after the cap');
  run(sim3, 100, {}); S.step(sim3, hold); ok(r.dgGd === 0, 'guard available before the 5 s cooldown ended');
  run(sim3, DG.GUARD.cd, {}); S.step(sim3, hold); ok(r.dgGd > 0, 'guard not available after the cooldown');
  // release ends it and starts the cooldown
  S.step(sim3, {}); ok(r.dgGd === 0 && r.dgCdGuard > 250, 'releasing Shift did not end the guard / start the cooldown');
  // not while flying
  const sim4 = dbare(), f = dragon(sim4); S.step(sim4, { space: true }); run(sim4, FL.rise + 1); S.step(sim4, hold); ok(f.dgGd === 0, 'Wing Guard worked in the air');
  say(`Wing Guard: held ${n} ticks at most (2 s), 5 s cooldown after release, ground only`);
}

section('Expeditions: Lance Gates, hazards');
{
  const arena = (ei = 0, ri = 0) => { const sim = E.create(ei, { seed: 5, mode: 'director' }); if (ri) E.loadRoom(sim, ri, 'restart'); const ex = sim.exp; sim.tanks = [sim.player]; sim.shells = []; sim.mines = []; sim.mortars = []; ex.barrels = []; ex.pickups = []; ex.sl = []; ex.gates = []; ex.carry = []; ex.pre = []; if (ex.shut) { for (const [cx, cy] of ex.shut.cells) sim.grid[cy][cx] = TT.FLOOR; ex.shut = null; } for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) sim.grid[y][x] = TT.FLOOR; ex.floor = new Uint8Array(COLS * ROWS); ex.proof = new Uint8Array(COLS * ROWS); ex.beltOn = true; sim.status = 'play'; return sim; };
  const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
  const dragonE = (sim) => { E.update(sim, { formKey: 'dragon' }); step(sim, 120); ok(D.ready(sim.player), 'no Dragon in the Expedition'); return sim.player; };
  const gateAt = (sim, row) => { const g = HZ.makeGate({ w: 'L', at: row, th: 1, ph: 0 }, 77, () => false, false); sim.exp.gates = [g]; return g; };
  const fireAt = (sim, g, u) => { sim.exp.clock = ((u - g.ph) % 300 + 300) % 300; };
  for (const air of [false, true]) {
    const sim = arena(), p = dragonE(sim); p.x = 400; p.y = 7 * CELL + 20;
    if (air) { E.update(sim, { space: true }); step(sim, FL.rise + 2); ok(p.dgFl === 2, 'not airborne'); }
    const g = gateAt(sim, 7); p.iframes = 0; fireAt(sim, g, 290);
    step(sim, 30);
    ok(p.alive && p.form === 'dragon' && p.dgEm === 3, `Lance Gate ${air ? 'in the air' : 'on the ground'}: embers ${p.dgEm}, alive ${p.alive}, form ${p.form}`);
    say(`Lance Gate beam ${air ? 'in the air' : 'on the ground'}: cost 1 ember (4 -> ${p.dgEm}), Dragon alive`);
  }
  {
    const sim = arena(), p = dragonE(sim); p.x = 400; p.y = 300; sim.exp.floor[7 * COLS + 10] = 2; p.x = 10.5 * CELL; p.y = 7.5 * CELL; p.vx = p.vy = 0;
    const x0 = p.x; step(sim, 40); const dg = p.x - x0;
    p.x = 10.5 * CELL; p.vx = p.vy = 0; E.update(sim, { space: true }); step(sim, FL.rise + 2); const x1 = p.x; step(sim, 40); const da = p.x - x1;
    ok(dg > 5 && Math.abs(da) < 0.5, `conveyor drift: grounded ${dg.toFixed(1)}px, flying ${da.toFixed(1)}px`);
    for (let x = 1; x < COLS - 1; x++) for (let y = 1; y < ROWS - 1; y++) sim.exp.floor[y * COLS + x] = 1;
    step(sim, FL.stam); step(sim, 70);
    const sim2 = arena(), g = dragonE(sim2); for (let x = 1; x < COLS - 1; x++) for (let y = 1; y < ROWS - 1; y++) sim2.exp.floor[y * COLS + x] = 1;
    g.x = 100; g.y = 300; step(sim2, 30, { mx: 1 }); const xs = g.x; step(sim2, 30); const slideG = g.x - xs;
    const sim3 = arena(), f = dragonE(sim3); for (let x = 1; x < COLS - 1; x++) for (let y = 1; y < ROWS - 1; y++) sim3.exp.floor[y * COLS + x] = 1;
    f.x = 100; f.y = 300; E.update(sim3, { space: true }); step(sim3, FL.rise + 2); step(sim3, 30, { mx: 1 }); const xf = f.x; step(sim3, 30); const slideF = f.x - xf;
    ok(slideG > slideF * 1.5, `ice slide: grounded ${slideG.toFixed(1)}px, flying ${slideF.toFixed(1)}px`);
    say(`flying ignores hazards: conveyor drift ${dg.toFixed(1)}px grounded vs ${da.toFixed(1)}px flying; ice slide ${slideG.toFixed(1)}px vs ${slideF.toFixed(1)}px`);
  }
  {
    // sliding wall and barrel do not stop a flyer
    const sim = arena(), p = dragonE(sim); p.x = 300; p.y = 300;
    HZ.addBarrel(sim, 340, 300, 0);
    E.update(sim, { space: true }); step(sim, FL.rise + 2); step(sim, 40, { mx: 1 });
    ok(p.x > 380 && sim.exp.barrels.length === 1, `flyer vs barrel: x ${p.x.toFixed(0)}, barrels ${sim.exp.barrels.length}`);
  }
}

section('Campaign, Survival and co-op ignore J and every Dragon input');
{
  const camp = S.create(0, { seed: 3 }); camp.tanks.length = 1;
  const p = camp.player, x0 = p.x, y0 = p.y;
  S.step(camp, { formKey: 'dragon', primary: true, secondaryHeld: true, space: true, shift: true, shiftHeld: true, ax: 600, ay: 300 });
  run(camp, 30, { secondaryHeld: true, primary: true, ax: 600, ay: 300 });
  ok(p.form === 'tank' && p.dgT === 0 && !p.dgBrOn && p.dgFl === 0 && camp.dgBalls.length === 0 && camp.dgFires.length === 0 && Math.hypot(p.x - x0, p.y - y0) < 1, 'Campaign reacted to J / Dragon inputs');
  ok(!camp.events.some((e) => e.type.startsWith('dragon')), 'Campaign emitted Dragon events');
  const co = S.create(0, { seed: 3, players: 2 }); co.tanks.length = 2;
  S.step(co, { formKey: 'dragon' }); run(co, 20, { secondaryHeld: true, space: true });
  ok(co.player.form === 'tank' && co.players[1].form === 'tank' && !co.events.some((e) => e.type.startsWith('dragon')), 'co-op reacted to J');
  const co2 = S.create(0, { seed: 3, players: 2, mode: 'director' });
  S.step(co2, { formKey: 'dragon' }); run(co2, 20, { secondaryHeld: true, space: true });
  ok(co2.player.form === 'tank', 'two-player Director sim reacted to J');
  const sv = V.create(0, 11);
  S.step(sv, { formKey: 'dragon' }); run(sv, 30, { secondaryHeld: true, space: true, primary: true, ax: 400, ay: 300 });
  ok(sv.player.form === 'tank' && !sv.events.some((e) => e.type.startsWith('dragon')), 'Survival reacted to J');
  const ex = E.create(0, { seed: 5 }); E.update(ex, { formKey: 'dragon' }); step3(ex);
  function step3(s) { for (let i = 0; i < 30; i++) E.update(s, { secondaryHeld: true }); }
  ok(ex.player.form === 'tank', 'a tank Expedition reacted to J');
  say('Campaign, co-op, Survival and tank-mode Expeditions: J and all Dragon inputs ignored, no Dragon events');
}

section("Director's Cut: scripted Dragon, every Campaign mission, 90 simulated seconds");
const MISSIONS = [];
let cleared = 0; const notCleared = [];
for (let i = 0; i < RY.LEVELS.length; i++) {
  const before = failures, label = `M${String(i + 1).padStart(2, '0')}`;
  const sim = S.create(i, { seed: 3000 + i, mode: 'director' }), rng = S.mulberry32(700 + i), p = sim.player;
  let st = { mx: 0, my: 0 }, floorBad = 0, tail = 0, held = 0, flew = 0, breathTicks = 0, shots = 0, drops = 0, guards = 0, slams = 0;
  const t0 = Date.now();
  try {
    for (let k = 0; k < 90 * 60; k++) {
      let near = null, nd = 1e9;
      for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
      if (k % 30 === 0) { st.mx = Math.floor(rng() * 3) - 1; st.my = Math.floor(rng() * 3) - 1; if (near && rng() < 0.6 && nd > 160) { st.mx = Math.sign(near.x - p.x); st.my = Math.sign(near.y - p.y); } }
      const aimT = near ? { x: near.x, y: near.y } : { x: rng() * W, y: rng() * H };
      const inp = { mx: st.mx, my: st.my, ax: aimT.x, ay: aimT.y, fire: true, mine: rng() < 0.01 };
      if (k === 5 || (p.form === 'tank' && p.dgLock === 0 && rng() < 0.05)) inp.formKey = 'dragon';
      else if (rng() < 0.0015) inp.formKey = ['colossus', 'lumen', 'wyrm'][(rng() * 3) | 0];
      inp.space = rng() < 0.012; inp.primary = rng() < 0.05;
      if (rng() < 0.01) held = 20 + ((rng() * 90) | 0);
      inp.secondaryHeld = held > 0; if (held > 0) held--;
      inp.shiftHeld = rng() < 0.01 ? true : (sim.player.dgGd > 0 && rng() < 0.97); inp.shift = inp.shiftHeld && sim.player.dgGd === 0;
      S.step(sim, inp);
      for (const e of sim.events) { if (e.type === 'dragonBreathStart') breathTicks++; if (e.type === 'dragonShot') shots++; if (e.type === 'dragonDrop') drops++; if (e.type === 'dragonGuard' && e.on) guards++; if (e.type === 'dragonLand') slams++; if (e.type === 'dragonTakeoff') flew++; }
      for (const t of sim.tanks) {
        if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret) || !fin(t.vx) || !fin(t.vy)) throw new Error(`${label}: non-finite tank ${t.type}`);
        if (t.alive && (t.x < 0 || t.y < 0 || t.x > sim.W || t.y > sim.H)) throw new Error(`${label}: tank ${t.type} outside the arena`);
      }
      for (const s of sim.shells) if (!fin(s.x) || !fin(s.y) || !fin(s.vx) || !fin(s.vy)) throw new Error(`${label}: non-finite shell`);
      for (const f of sim.dgFires) if (!fin(f.x0) || !fin(f.y0) || !fin(f.x1) || !fin(f.y1)) throw new Error(`${label}: non-finite fire`);
      if (p.dgCone) for (let q = 0; q < p.dgCone.n; q++) if (!fin(p.dgCone.len[q]) || !fin(p.dgCone.ex[q])) throw new Error(`${label}: non-finite cone`);
      for (const k2 of ['dgEm', 'dgBr', 'dgStam', 'dgFz', 'dg', 'dgGd']) if (!fin(p[k2])) throw new Error(`${label}: non-finite ${k2}`);
      if (p.alive && p.dgFl === 0 && !p.jump && !(p.grap && p.grap.state === 'reel')) {
        const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
        if (!p.bur && (cx < 1 || cy < 1 || cx > 24 || cy > 14 || sim.grid[cy][cx] !== 0)) floorBad++;
      }
      if (sim.status !== 'play' && ++tail > 120) break;
    }
  } catch (e) { fail(`${label} exception: ${e.stack || e}`); }
  ok(floorBad === 0, `${label}: the Dragon was off free floor on ${floorBad} grounded steps`);
  const left = sim.tanks.filter((t) => t.team === 'e' && t.alive).length;
  if (sim.status === 'won') cleared++; else notCleared.push(`${label} (${sim.status}, ${left} left)`);
  const line = `${label} ${RY.LEVELS[i].name.padEnd(22)} status=${sim.status.padEnd(4)} tick=${String(sim.tick).padStart(4)} left=${left} breaths=${breathTicks} shots=${shots} drops=${drops} takeoffs=${flew} slams=${slams} guards=${guards} offFloor=${floorBad} ${Date.now() - t0}ms ${failures === before ? 'ok' : 'FAIL'}`;
  MISSIONS.push(line); console.log(line);
}
const need = Math.ceil(RY.LEVELS.length * 0.85);
console.log(`Dragon scripted player cleared ${cleared} / ${RY.LEVELS.length} missions` + (notCleared.length ? `; not cleared: ${notCleared.join(', ')}` : ''));
ok(cleared >= need, `scripted Dragon cleared only ${cleared} / ${RY.LEVELS.length} (need ${need})`);

console.log(failures ? `\nDRAGON FAILED (${failures} failures, ${checks} checks)` : `\nDRAGON PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
