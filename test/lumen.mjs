import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console, Math });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'form_lumen']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, LU = RY.LU, DC = RY.DC;
let failures = 0, checks = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const say = (m) => console.log(m);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

function dbare(mode) {
  const sim = S.create(0, { seed: 3, mode: mode || 'director' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = []; sim.mortars = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
  sim.player.x = 200; sim.player.y = 300;
  S.addTank(sim, 'sentry', 1000, 600, 'e').frozen = true;
  return sim;
}
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const dummy = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; return t; };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const cellOf = (v) => Math.floor(v / 40);
function lumen(sim) {
  S.step(sim, { formKey: 'lumen' });
  for (let k = 0; k < 120 && !RY.Lumen.ready(sim.player); k++) S.step(sim, {});
  ok(RY.Lumen.ready(sim.player), 'Lumen never became ready');
  return sim.player;
}
const countEv = (sim, n, inp, type) => { let c = 0; for (let k = 0; k < n; k++) { S.step(sim, inp || {}); c += evs(sim, type).length; } return c; };
const ABS = (sim) => sim.grid;

console.log('== Lumen: transformation ==');
{
  const sim = dbare(), p = sim.player;
  S.spawnShell(sim, { x: 700, y: 500, ang: 0, speed: 3, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 260, y: 300, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 900, y: 120, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  const r0 = p.r;
  S.step(sim, { formKey: 'lumen' });
  ok(p.form === 'lumen' && p.lxT > 0 && p.lxT < LU.XF_DUR, 'G did not start the transformation');
  ok(p.en === 100 && p.hover, 'energy not full / hover off after G');
  const x0 = sim.shells[0].x;
  run(sim, 20);
  const moved = sim.shells[0].x - x0;
  ok(moved >= 12 && moved <= 24, `slow motion off: shell moved ${moved.toFixed(1)} in 20 ticks`);
  const hp = p.hp, en = p.en;
  S.damageTank(sim, p, 5);
  ok(p.alive && p.hp === hp && p.en === en && p.form === 'lumen', 'not invulnerable during the animation');
  let ring = 0;
  for (let k = 0; k < 120 && !RY.Lumen.ready(p); k++) { S.step(sim, {}); ring += evs(sim, 'lumenRing').length; }
  ok(RY.Lumen.ready(p) && ring === 1, `transformation never completed or ring events=${ring}`);
  ok(sim.shells.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > DC.RING_R), 'shell inside the shock ring survived');
  ok(sim.shells.some((s) => s.x > 800), 'far shell removed');
  ok(p.r === r0, 'collision radius changed');
  const dur = sim.tick;
  say(`transform: G -> lumen, invulnerable during animation, slow-mo moved ${moved.toFixed(1)}px/20 ticks, ring events=${ring} (clears shells within ${DC.RING_R}px = 3 cells), ready after ~${dur} ticks (${(dur / 60).toFixed(2)} s), radius ${p.r} == tank ${r0}`);
  S.step(sim, { formKey: 'lumen' });
  ok(p.form === 'tank', 'G did not fold back');
  const hp2 = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp2, 'not invulnerable during fold-back');
  let n = 0; while (p.lxT > 0 && n < 100) { S.step(sim, {}); n++; }
  ok(p.lxT === 0 && n < 40 && !p.hover, `fold back took ${n} ticks`);
  say(`fold-back: ${n} ticks, hover off=${!p.hover}`);
}
console.log('== Lumen: F/G cross-morph ==');
{
  const sim = dbare(), p = sim.player;
  S.step(sim, { formKey: 'colossus' }); for (let k = 0; k < 100 && !S.active(sim, p); k++) S.step(sim, {});
  ok(S.active(sim, p), 'Colossus did not unfold');
  S.step(sim, { formKey: 'lumen' });
  ok(p.form === 'lumen' && p.xfT === 0 && evs(sim, 'lumenMorph').length === 1, 'G in Colossus did not morph');
  let n = 0; while (!RY.Lumen.ready(p) && n < 120) { S.step(sim, {}); n++; }
  ok(RY.Lumen.ready(p) && n < 60, `Colossus -> Lumen took ${n} ticks`);
  S.step(sim, { formKey: 'colossus' });
  ok(p.form === 'colossus' && p.lxT === 0 && !p.hover, 'F in Lumen did not morph');
  const hp = p.hp, ar = p.armor; S.damageTank(sim, p, 5);
  ok(p.alive && p.hp === hp && p.armor === ar, 'not invulnerable during morph');
  let m = 0; while (!S.active(sim, p) && m < 120) { S.step(sim, {}); m++; }
  ok(S.active(sim, p) && m < 60 && p.armor === DC.ARMOR, `Lumen -> Colossus took ${m} ticks`);
  S.step(sim, { formKey: 'lumen' });
  ok(p.form === 'lumen', 'G in Colossus again failed');
  say(`cross-morph: Colossus->Lumen ${n} ticks, Lumen->Colossus ${m} ticks, both invulnerable, repeatable`);
}
console.log('== Lumen Lance: charge ==');
{
  const sim = dbare(), p = lumen(sim);
  run(sim, 60);
  const aim = { ax: 800, ay: 300, fire: true };
  S.step(sim, aim); const start = sim.tick;
  run(sim, 49, aim);
  ok(p.chg > 0 && !p.beam, 'beam fired before the charge finished');
  let fired = -1;
  for (let k = 0; k < 20 && fired < 0; k++) { S.step(sim, aim); if (p.beam) fired = sim.tick - start + 1; }
  ok(fired >= 52 && fired <= 56, `charge took ${fired} ticks (expected ~54)`);
  say(`charge: beam fired after ${fired} ticks held (${(fired / 60).toFixed(2)} s)`);
  const sim2 = dbare(), q = lumen(sim2); run(sim2, 60);
  const en = q.en;
  run(sim2, 30, { ax: 800, ay: 300, fire: true });
  ok(q.chg > 0, 'not charging');
  S.step(sim2, { ax: 800, ay: 300, fire: false });
  ok(q.chg === 0 && !q.beam && q.en >= en && q.cdBeam === 0, 'early release charged a cost or cooldown');
  say(`early release at 30 ticks: cancelled, no beam, energy ${q.en.toFixed(1)} (>= ${en.toFixed(1)}), no cooldown`);
  const sim3 = dbare(), r = lumen(sim3); r.en = 19; r.latch = false;
  run(sim3, 80, { ax: 800, ay: 300, fire: true });
  ok(r.chg === 0 && !r.beam, 'beam started with < 20 energy');
  const sim4 = dbare(), r4 = lumen(sim4); r4.en = 20;
  S.step(sim4, { ax: 800, ay: 300, fire: true });
  ok(r4.chg > 0, 'did not start with exactly 20 energy');
  say('beam start needs 20 energy: refused at 19, accepted at 20');
}
console.log('== Lumen Lance: reach and destruction ==');
{
  const cases = [];
  for (const [px, py] of [[200, 300], [520, 330], [900, 100], [100, 560], [960, 580]]) {
    const sim = dbare(), p = sim.player; p.x = px; p.y = py;
    for (let a = 0; a < 360; a += 7) {
      const g = RY.Lumen.beamGeom(p, a * Math.PI / 180), cx = cellOf(g.x1), cy = cellOf(g.y1);
      const border = cx === 0 || cx === 25 || cy === 0 || cy === 15;
      cases.push(border);
      if (!border) fail(`beam end ${g.x1.toFixed(0)},${g.y1.toFixed(0)} not on the border (aim ${a}, from ${px},${py})`);
    }
  }
  ok(cases.every(Boolean), 'beam end not always on the border');
  const sim = dbare(), p = lumen(sim); p.x = 200; p.y = 300;
  for (const a of [0, 0.4, 1.9, 3.14, -2.2, -0.9]) {
    p.latch = false; run(sim, 2, { ax: p.x + Math.cos(a) * 100, ay: p.y + Math.sin(a) * 100 });
    run(sim, 56, { ax: p.x + Math.cos(a) * 100, ay: p.y + Math.sin(a) * 100, fire: true });
    ok(p.beam && cellOf(p.beam.x1) !== undefined, 'beam not active');
    const cx = cellOf(p.beam.x1), cy = cellOf(p.beam.y1);
    ok(cx === 0 || cx === 25 || cy === 0 || cy === 15, `sim beam end ${p.beam.x1.toFixed(0)},${p.beam.y1.toFixed(0)} not on border`);
    S.step(sim, {}); run(sim, 40);
  }
  say(`reach: ${cases.length} analytic aim angles from 5 positions end on the border wall; 6 live beams too`);
}
{
  const sim = dbare(), p = lumen(sim);
  sim.grid[7][8] = 1; sim.grid[7][9] = 2;
  const behind = dummy(sim, 'sentry', 700, 300), far = dummy(sim, 'sentry', 900, 300);
  const aim = { ax: 900, ay: 300, fire: true };
  run(sim, LU.LANCE.charge - 1, aim);
  ok(sim.grid[7][8] === 1 && behind.alive, 'something died before the beam');
  S.step(sim, aim);
  ok(!!p.beam && !behind.alive && !far.alive, 'tank behind a solid wall survived the beam');
  ok(sim.grid[7][9] === 0, 'breakable wall not destroyed instantly');
  ok(sim.grid[7][8] === 1, 'solid wall destroyed instantly');
  let melted = -1;
  for (let k = 1; k <= 20 && melted < 0; k++) { S.step(sim, aim); if (sim.grid[7][8] === 0) melted = k + 1; }
  ok(melted >= 11 && melted <= 13, `solid interior wall melted after ${melted} ticks of contact`);
  say(`beam: tank behind walls killed on first tick, breakable wall gone on tick 1, solid interior wall gone after ${melted} ticks (${(melted / 60).toFixed(2)} s) of contact`);
  const sim2 = dbare(), q = lumen(sim2); q.x = 1000; q.y = 300; q.en = 100;
  sim2.grid[7][12] = 1;
  let borderOk = true;
  for (let r = 0; r < 3; r++) {
    for (const a of [0, 0.5, -0.5, 1.0]) {
      q.latch = false; q.en = 100; q.cdBeam = 0;
      run(sim2, 2, { ax: q.x + Math.cos(a) * 100, ay: q.y + Math.sin(a) * 100 });
      run(sim2, 56 + 40, { ax: q.x + Math.cos(a) * 100, ay: q.y + Math.sin(a) * 100, fire: true });
      S.step(sim2, {});
    }
  }
  for (let x = 0; x < 26; x++) if (sim2.grid[0][x] !== 1 || sim2.grid[15][x] !== 1) borderOk = false;
  for (let y = 0; y < 16; y++) if (sim2.grid[y][0] !== 1 || sim2.grid[y][25] !== 1) borderOk = false;
  ok(borderOk, 'a border wall was destroyed');
  ok(sim2.lumenGlow.length >= 0, 'no glow list');
  say('beam: border walls intact after 12 long beams at the border');
}
{
  const sim = dbare(), p = lumen(sim);
  const w = dummy(sim, 'warden', 600, 300);
  const aim = { ax: 900, ay: 300, fire: true };
  run(sim, LU.LANCE.charge, aim);
  const drops = []; let last = w.hp, ticks = 0;
  for (let k = 0; k < 40 && w.alive; k++) { S.step(sim, aim); ticks++; if (w.hp !== last) { drops.push(ticks); last = w.hp; } }
  ok(!w.alive && drops.length === 3, `warden hp drops at ${drops}`);
  ok(drops[1] - drops[0] === 9 && drops[2] - drops[1] === 9, `warden damage interval ${drops[1] - drops[0]}, ${drops[2] - drops[1]} ticks (expected 9 = 0.15 s)`);
  say(`warden: loses 1 hp every ${drops[1] - drops[0]} ticks of contact (0.15 s); hp drops at beam ticks ${drops.join(', ')}`);
}
{
  const sim = dbare(), p = lumen(sim);
  const aim = { ax: 900, ay: 300, fire: true };
  S.spawnShell(sim, { x: 500, y: 300, ang: Math.PI / 2, speed: 0.1, ric: 0, owner: 99, team: 'e' });
  sim.mines.push({ id: 91, x: 600, y: 300, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 9999 });
  const e = dummy(sim, 'sentry', 640, 340);
  const en0 = p.en;
  run(sim, LU.LANCE.charge - 2, aim);
  S.step(sim, aim); S.step(sim, aim);
  ok(sim.shells.length === 0, 'shell in the beam path not removed');
  ok(sim.mines.length === 0 && !e.alive, 'mine in the path did not detonate');
  ok(p.alive && p.form === 'lumen' && p.en > en0 - 5, 'detonating the mine hurt the Lumen');
  say(`beam: shell removed, mine detonated (blast killed the tank beside it), Lumen untouched (energy ${p.en.toFixed(1)})`);
}
console.log('== Lumen Lance: sweep and energy ==');
{
  const sim = dbare(), p = lumen(sim);
  const aim = { ax: 800, ay: 300, fire: true };
  run(sim, LU.LANCE.charge, aim);
  ok(!!p.beam, 'beam not started for the sweep test');
  const a0 = p.beam.ang; let prev = a0, maxStep = 0;
  const up = { ax: p.x, ay: p.y - 500, fire: true };
  for (let k = 0; k < 30; k++) { S.step(sim, up); maxStep = Math.max(maxStep, Math.abs(p.beam.ang - prev)); prev = p.beam.ang; }
  const turned = Math.abs(p.beam.ang - a0) * 180 / Math.PI;
  ok(maxStep <= 100 * Math.PI / 180 / 60 + 1e-6, `beam turned ${maxStep} rad in one tick`);
  ok(near(turned, 50, 1.5), `beam turned ${turned.toFixed(1)} deg in 0.5 s (expected 50)`);
  say(`sweep: aim jumped 90 deg, beam turned ${turned.toFixed(1)} deg in 0.5 s, max ${(maxStep * 60 * 180 / Math.PI).toFixed(1)} deg/s`);
}
{
  const sim = dbare(), p = lumen(sim);
  const aim = { ax: 800, ay: 300, fire: true };
  run(sim, LU.LANCE.charge, aim);
  const e0 = p.en; run(sim, 60, aim);
  const per = e0 - p.en;
  ok(near(per, 22, 0.8), `drain ${per.toFixed(2)} per second`);
  let n = 60; while (p.beam && n < 600) { S.step(sim, aim); n++; }
  ok(!p.beam && p.en === 0 && near(n, 100 / (22 / 60), 3), `beam ended after ${n} ticks, energy ${p.en}`);
  ok(p.cdBeam > 0, 'no cooldown after the beam');
  const cd0 = p.cdBeam; run(sim, 40, { ax: 800, ay: 300 });
  ok(p.cdBeam === 0 && cd0 === 36, `cooldown ${cd0}`);
  say(`energy: beam drains ${per.toFixed(1)}/s, ran ${n} ticks (${(n / 60).toFixed(2)} s) from 100 to 0 and stopped; cooldown ${cd0} ticks (0.6 s)`);
  const sim2 = dbare(), q = lumen(sim2);
  S.step(sim2, {});
  run(sim2, LU.LANCE.charge, aim); const x0 = q.x;
  const sim3 = dbare(), q3 = lumen(sim3); run(sim3, 40, { mx: 1 }); const f0 = q3.x; run(sim3, 40, { mx: 1 }); const free = q3.x - f0;
  const sim4 = dbare(), q4 = lumen(sim4); run(sim4, 40, { mx: 1 }); const c0 = q4.x; run(sim4, 40, { mx: 1, ax: 900, ay: 300, fire: true }); const chg = q4.x - c0;
  const sim5 = dbare(), q5 = lumen(sim5); run(sim5, 54, { ax: 400, ay: 300, fire: true }); ok(!!q5.beam, 'beam for speed test'); const b0 = q5.x; run(sim5, 40, { mx: 1, ax: 900, ay: 300, fire: true }); const bm = q5.x - b0;
  ok(near(bm / free, 0.5, 0.06), `beam speed ratio ${(bm / free).toFixed(2)}`);
  ok(chg / free < 0.5 && chg / free > 0.3, `charge speed ratio ${(chg / free).toFixed(2)}`);
  say(`speed: free ${free.toFixed(1)}px/40t, while charging x${(chg / free).toFixed(2)} (the first ${LU.LANCE.charge} ticks of charge only), while firing x${(bm / free).toFixed(2)}`);
}
console.log('== Lumen: hover ==');
{
  const mk = (form) => {
    const sim = dbare(); sim.grid[7][8] = 3; sim.grid[7][9] = 3; sim.grid[7][10] = 3; sim.grid[7][14] = 1;
    sim.player.x = 250; sim.player.y = 300;
    if (form) lumen(sim);
    return sim;
  };
  const sim = mk(true), p = sim.player;
  let overPit = false, maxX = 0;
  for (let k = 0; k < 200; k++) { S.step(sim, { mx: 1, my: 0 }); if (sim.grid[7][cellOf(p.x)] === 3) overPit = true; maxX = Math.max(maxX, p.x); }
  ok(overPit && maxX > 450, 'Lumen did not cross the pit');
  ok(p.x <= 14 * 40 - p.r + 0.5, `Lumen entered a wall (x=${p.x.toFixed(1)})`);
  const t = mk(false); run(t, 200, { mx: 1, my: 0 });
  ok(t.player.x < 8 * 40, `tank crossed the pit (x=${t.player.x.toFixed(0)})`);
  const e = mk(true); e.player.x = 9 * 40 + 20; e.player.y = 300; e.player.vx = e.player.vy = 0;
  ok(e.grid[7][9] === 3, 'test setup');
  S.step(e, { formKey: 'lumen' }); run(e, 40);
  ok(e.player.form === 'tank' && e.player.lxT === 0 && e.grid[cellOf(e.player.y)][cellOf(e.player.x)] === 0, `form ended over a pit and was not resolved (${e.player.x.toFixed(0)},${e.player.y.toFixed(0)})`);
  say(`hover: crossed pit=${overPit}, stopped at wall x=${p.x.toFixed(1)}; tank blocked at x=${t.player.x.toFixed(0)}; fold-back over a pit resolved to floor cell ${cellOf(e.player.x)},${cellOf(e.player.y)}`);
}
console.log('== Lumen: defence ==');
{
  const sim = dbare(), p = lumen(sim); p.en = 60;
  const e = dummy(sim, 'sentry', 700, 300);
  const sh = S.spawnShell(sim, { x: p.x + 90, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
  let en0 = 0, en1 = 0, ticks = 0;
  for (let k = 0; k < 40 && sh.team === 'e'; k++) { en0 = p.en; S.step(sim, {}); en1 = p.en; ticks++; }
  ok(sh.team === 'p' && sh.vx > 0 && sh.noSelf, 'aura did not turn the shell around');
  ok(near(en1 - en0 - LU.EN_REGEN, -12, 0.05), `deflect cost ${(en0 + LU.EN_REGEN - en1).toFixed(2)}`);
  ok(Math.hypot(sh.x - p.x, sh.y - p.y) < 50, 'deflected too early/late');
  run(sim, 200);
  ok(!e.alive, 'deflected shell did not destroy the enemy');
  ok(p.alive && p.form === 'lumen', 'deflect hurt the Lumen');
  say(`deflect: shell reversed at ${Math.hypot(sh.x - p.x, sh.y - p.y).toFixed(0)}px from the Lumen, now player's, cost ${(en0 + LU.EN_REGEN - en1).toFixed(1)} energy, killed the enemy it was sent to`);
  const own = S.spawnShell(sim, { x: p.x + 60, y: p.y, ang: Math.PI, speed: 3, ric: 1, owner: 99, team: 'e' });
  run(sim, 60); ok(p.alive && p.form === 'lumen', 'collapsed under its own deflected shell');
}
{
  const sim = dbare(), p = lumen(sim); p.en = 80;
  sim.mines.push({ id: 90, x: p.x + 20, y: p.y, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 9999 });
  const before = p.en; S.step(sim, {});
  ok(p.alive && p.form === 'lumen' && near(before - p.en, 40 - LU.EN_REGEN, 0.1), `mine blast cost ${(before - p.en).toFixed(2)}`);
  const sim2 = dbare(), p2 = lumen(sim2); p2.en = 80;
  sim2.mortars.push({ x: 600, y: 300, tx: p2.x, ty: p2.y, t: 71, dur: 72, owner: 99, team: 'e', alive: true });
  const b2 = p2.en; S.step(sim2, {});
  ok(p2.form === 'lumen' && near(b2 - p2.en, 40 - LU.EN_REGEN, 0.1), `mortar cost ${(b2 - p2.en).toFixed(2)}`);
  say(`blast: mine cost ${(before - p.en + LU.EN_REGEN).toFixed(1)}, mortar cost ${(b2 - p2.en + LU.EN_REGEN).toFixed(1)} energy, Lumen stays formed`);
}
{
  const sim = dbare(), p = lumen(sim); p.en = 5;
  S.spawnShell(sim, { x: p.x + 70, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
  let col = false; for (let k = 0; k < 60 && !col; k++) { S.step(sim, {}); if (evs(sim, 'lumenCollapse').length) col = true; }
  ok(col && p.alive && p.form === 'tank' && p.lxT === 0 && sim.status === 'play', 'low-energy hit did not collapse the form');
  ok(p.lock >= 355 && p.iframes >= 85, `lock ${p.lock}, iframes ${p.iframes}`);
  const hp = p.hp; S.damageTank(sim, p, 5); ok(p.hp === hp, 'no invulnerability after collapse');
  S.step(sim, { formKey: 'lumen' }); ok(p.form === 'tank' && evs(sim, 'lumenDeny').length === 1, 'G worked during the lockout');
  run(sim, 100); S.step(sim, { formKey: 'lumen' }); ok(p.form === 'tank', 'G worked at 100 ticks into the lockout');
  const L0 = p.lock; run(sim, L0 - 2); S.step(sim, { formKey: 'lumen' }); ok(p.form === 'tank', 'G at lock=1 worked');
  S.step(sim, { formKey: 'lumen' }); ok(p.form === 'lumen', 'G did not work after the lockout');
  say(`collapse: low-energy hit -> back to the tank, alive, lock ${(LU.LOCK / 60)} s, invulnerable ${(LU.IFRAMES / 60).toFixed(1)} s, G denied until the lockout ended`);
  const sim2 = dbare(), q = lumen(sim2); q.en = 30;
  sim2.mines.push({ id: 90, x: q.x + 20, y: q.y, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 9999 });
  S.step(sim2, {}); ok(q.alive && q.form === 'tank' && q.lock > 0, 'blast with 30 energy did not collapse');
  const sim3 = dbare(), r = lumen(sim3); r.x = 9 * 40 + 20; sim3.grid[7][9] = 3; r.en = 1;
  sim3.mines.push({ id: 90, x: r.x + 20, y: r.y, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 9999 });
  S.step(sim3, {}); ok(r.form === 'tank' && sim3.grid[cellOf(r.y)][cellOf(r.x)] === 0, 'collapse over a pit did not resolve to floor');
}
console.log('== Comet Dash ==');
{
  const sim = dbare(), p = lumen(sim); p.en = 100; p.vx = p.vy = 0;
  sim.grid[7][6] = 3; sim.grid[7][7] = 3;
  const tgt = dummy(sim, 'sentry', 330, 300);
  const x0 = p.x, en0 = p.en;
  S.step(sim, { space: true, mx: 1, my: 0 });
  ok(!!p.dash, 'dash did not start');
  const startCost = en0 - p.en;
  ok(near(startCost, 15, 0.01), `dash cost ${startCost.toFixed(2)}`);
  let n = 0, pit = false, inv = true;
  while (p.dash && n < 60) { S.step(sim, {}); n++; if (sim.grid[7][cellOf(p.x)] === 3) pit = true; if (p.dash) { S.damageTank(sim, p, 5); inv = inv && p.alive && p.form === 'lumen' && p.en > 0; } }
  ok(near(p.x - x0, 200, 4), `dash distance ${(p.x - x0).toFixed(1)}`);
  ok(n + 1 === LU.DASH.dur, `dash took ${n + 1} ticks`);
  ok(pit && inv, 'dash did not cross the pit / was not invulnerable');
  ok(!tgt.alive, 'dash did not destroy the tank in the way');
    S.step(sim, { space: true, mx: 0, my: 1 }); ok(!p.dash, 'second dash inside the cooldown');
  say(`dash: ${(p.x - x0).toFixed(1)}px in ${n + 1} ticks (0.25 s), crossed pit=${pit}, invulnerable=${inv}, killed the tank in the way=${!tgt.alive}, cost ${startCost.toFixed(1)}, cooldown blocks a re-dash`);
}
{
  const sim = dbare(), p = lumen(sim); sim.grid[7][8] = 1; p.vx = p.vy = 0;
  S.step(sim, { space: true, mx: 1 }); run(sim, 30);
  ok(p.x <= 8 * 40 - p.r + 0.5 && p.x > 8 * 40 - p.r - 8 && !p.dash, `dash did not stop at the wall (x=${p.x.toFixed(1)})`);
  const sim2 = dbare(), q = lumen(sim2); q.x = 400; q.y = 300; q.turret = 0;
  S.step(sim2, { space: true });
  run(sim2, 20); ok(near(q.x, 600, 5), `standing dash went to ${q.x.toFixed(1)}`);
  say(`dash: stopped at the wall at x=${p.x.toFixed(1)} (wall face 320, radius 13); standing dash follows the aim direction`);
  const sim3 = dbare(), r = lumen(sim3); r.vx = r.vy = 0;
  S.step(sim3, { space: true, mx: 1 }); run(sim3, 16);
  const t1 = dummy(sim3, 'sentry', 300, 300), t2 = dummy(sim3, 'sentry', 350, 316);
  S.spawnShell(sim3, { x: 290, y: 300, ang: Math.PI / 2, speed: 0.1, ric: 0, owner: 99, team: 'e' });
  S.step(sim3, {});
  ok(!t1.alive && !t2.alive, 'trail did not destroy tanks');
  ok(sim3.shells.length === 0, 'trail did not remove the shell');
  const sim4 = dbare(), s4 = lumen(sim4); s4.vx = s4.vy = 0;
  S.step(sim4, { space: true, mx: 1 }); run(sim4, 100);
  const late = dummy(sim4, 'sentry', 300, 300); S.step(sim4, {});
  ok(late.alive, 'trail still burning after 1.5 s');
  say(`trail: kills tanks and shells touching it (${t1.alive || t2.alive ? 'FAIL' : 'both died'}); expired after 1.5 s`);
}
console.log('== Time Fold ==');
{
  const build = (fold) => {
    const sim = dbare(); sim.tanks[1].alive = false;
    const p = lumen(sim); p.en = 100; p.x = 200; p.y = 500;
    const tw = S.addTank(sim, 'twin', 900, 500, 'e'); tw.grace = 0;
    sim.player.alive = true;
    S.spawnShell(sim, { x: 900, y: 150, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
    S.spawnShell(sim, { x: 100, y: 100, ang: 0, speed: 3, ric: 0, owner: 98, team: 'p' });
    let cost = 0;
    if (fold) { const e0 = p.en; S.step(sim, { secondary: true }); cost = e0 - p.en; ok(sim.fold > 0, 'Time Fold did not start'); }
    return { sim, p, tw, cost };
  };
  const a = build(false), b = build(true);
  const snap = (o) => ({ sx: o.sim.shells[0].x, px: o.sim.shells[1].x, tx: o.tw.x, ty: o.tw.y, ppx: o.p.x });
  const s0a = snap(a), s0b = snap(b);
  for (let k = 0; k < 100; k++) { S.step(a.sim, { mx: 1 }); S.step(b.sim, { mx: 1 }); }
  const s1a = snap(a), s1b = snap(b);
  const rShell = (s0b.sx - s1b.sx) / (s0a.sx - s1a.sx);
  const rPlayerShell = (s1b.px - s0b.px) / (s1a.px - s0a.px);
  const dA = Math.hypot(s1a.tx - s0a.tx, s1a.ty - s0a.ty), dB = Math.hypot(s1b.tx - s0b.tx, s1b.ty - s0b.ty);
  const rTank = dB / dA, rPlayer = (s1b.ppx - s0b.ppx) / (s1a.ppx - s0a.ppx);
  ok(near(rShell, 0.2, 0.02), `enemy shell ratio ${rShell.toFixed(3)}`);
  ok(near(rPlayerShell, 1, 0.02), `player shell ratio ${rPlayerShell.toFixed(3)}`);
  ok(rTank > 0.1 && rTank < 0.35, `enemy tank movement ratio ${rTank.toFixed(3)}`);
  ok(near(rPlayer, 1, 0.01), `player speed ratio ${rPlayer.toFixed(3)}`);
  ok(near(b.cost, 35, 0.01), `fold cost ${b.cost.toFixed(2)}`);
  S.step(b.sim, { secondary: true });
  ok(b.sim.fold > 0 && b.p.cdFold > 0, 'cooldown state');
  const left = b.sim.fold;
  run(b.sim, left - 1); ok(b.sim.fold === 1, 'fold timer off'); S.step(b.sim, {}); ok(b.sim.fold === 0 && b.sim.foldK === 1, 'fold did not end');
  ok(b.p.cdFold > 0, 'fold cooldown too short');
  const cd = b.p.cdFold; run(b.sim, cd); b.p.en = 100; S.step(b.sim, { secondary: true });
  ok(b.sim.fold > 0, 'Time Fold not available after its cooldown');
  say(`time fold: enemy shell x${rShell.toFixed(2)}, enemy tank x${rTank.toFixed(2)}, player's own shell x${rPlayerShell.toFixed(2)}, player speed x${rPlayer.toFixed(2)}; cost ${b.cost.toFixed(1)}, lasts 3.5 s, cooldown ~10 s`);
}
console.log('== Starfall ==');
{
  const sim = dbare(), p = lumen(sim); sim.tanks[1].alive = false;
  sim.grid[7][10] = 1; sim.grid[6][10] = 1; sim.grid[8][10] = 1;
  const a = dummy(sim, 'sentry', 500, 300), b = dummy(sim, 'sentry', 300, 100), c = dummy(sim, 'sentry', 900, 540);
  p.en = 100; const en0 = p.en;
  S.step(sim, { shift: true, ax: 600, ay: 300 });
  const tids = sim.darts.map((d) => d.tid);
  ok(sim.darts.length === 8 && new Set(tids).size === 3 && [a, b, c].every((t) => tids.includes(t.id)), `dart targets ${tids}`);
  ok(near(en0 - p.en, 30, 0.01), `starfall cost ${en0 - p.en}`);
  let n = 0; while (sim.darts.length && n < 400) { S.step(sim, {}); n++; }
  ok(!a.alive && !b.alive && !c.alive, 'darts did not kill all targets (one behind walls)');
  say(`starfall: 8 darts, targets ${tids.join(',')} (3 distinct), all 3 enemies killed (one behind a wall) in ${n} ticks, cost 30`);
  const s2 = dbare(), q = lumen(s2); s2.tanks[1].alive = false;
  const es = []; for (let i = 0; i < 10; i++) es.push(dummy(s2, 'sentry', 300 + i * 70, 120 + (i % 3) * 150));
  q.en = 100; S.step(s2, { shift: true, ax: 600, ay: 300 });
  const d2 = new Set(s2.darts.map((d) => d.tid));
  const nearest8 = es.slice().sort((x, y) => Math.hypot(x.x - q.x, x.y - q.y) - Math.hypot(y.x - q.x, y.y - q.y)).slice(0, 8).map((t) => t.id);
  ok(d2.size === 8 && nearest8.every((id) => d2.has(id)), '10 enemies: darts did not take the 8 nearest');
  const s3 = dbare(), r = lumen(s3); s3.tanks[1].alive = false; r.en = 100;
  let ex = null, fizz = 0;
  try { S.step(s3, { shift: true, ax: 600, ay: 300 }); ok(s3.darts.length === 8, 'no darts without enemies'); for (let k = 0; k < 120; k++) { S.step(s3, {}); fizz += evs(s3, 'lumenStarFizzle').length; for (const d of s3.darts) if (!Number.isFinite(d.x + d.y + d.z)) throw new Error('non-finite dart'); } } catch (e) { ex = e; }
  ok(!ex && s3.darts.length === 0 && fizz === 8 && r.alive, `fizzle failed: ${ex} darts=${s3.darts.length} fizz=${fizz}`);
  say(`starfall: with 10 enemies the 8 nearest are chosen; with none the darts spiral out and fizzle (${fizz} fizzle events), no errors`);
}
console.log('== Energy ==');
{
  const sim = dbare(), p = lumen(sim); p.en = 50;
  run(sim, 60); ok(near(p.en, 50 + 14, 0.3), `regen ${p.en}`);
  const s2 = dbare(), q = lumen(s2); q.en = 50;
  const t = dummy(s2, 'sentry', 500, 300); const e0 = q.en;
  S.damageTank(s2, t, 99); run(s2, 2);
  ok(near(q.en - e0, 10 + 2 * LU.EN_REGEN, 0.1), `kill bonus ${q.en - e0}`);
  const s3 = dbare(), r = lumen(s3); r.en = 98; run(s3, 200); ok(r.en === 100, 'energy not capped');
  say(`energy: regen ${(p.en - 50).toFixed(1)}/s while not firing, +${(q.en - e0 - 2 * LU.EN_REGEN).toFixed(0)} per kill, capped at 100`);
}
console.log('== Campaign ==');
{
  const sim = S.create(0, { seed: 3 }); sim.tanks.length = 1; sim.shells = [];
  const p = sim.player, x0 = p.x, y0 = p.y, all = [];
  for (let k = 0; k < 80; k++) { S.step(sim, { formKey: k % 2 ? 'lumen' : 'colossus', space: true, secondary: true, shift: true, fire: k > 5, ax: 700, ay: 500 }); all.push(...sim.events.map((e) => e.type)); }
  ok(p.form === 'tank' && p.lxT === 0 && !p.dash && !p.beam && p.x === x0 && p.y === y0, 'Lumen inputs worked in Campaign');
  ok(!all.some((t) => t.startsWith('lumen')), 'Campaign emitted Lumen events');
  const d = S.create(0, { seed: 3 }); d.mode = 'director';
  say('campaign: G and every Lumen input ignored (form=tank, no Lumen events, position unchanged)');
}

console.log("== Lumen: scripted player, 90 simulated seconds per mission (Director's Cut) ==");
let cleared = 0; const notCleared = [];
for (let i = 0; i < RY.LEVELS.length; i++) {
  const before = failures, label = `M${String(i + 1).padStart(2, '0')}`;
  const sim = S.create(i, { seed: 3000 + i, mode: 'director' }), rng = S.mulberry32(900 + i), p = sim.player;
  let st = { mx: 0, my: 0 }, aimT = 0, aim = { x: 520, y: 320 }, bad = 0, evCount = 0, tail = 0, beams = 0, walls0 = 0, walls1 = 0, collapses = 0, maxLumenTicks = 0;
  const used = {};
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) if (sim.grid[y][x] === 1 || sim.grid[y][x] === 2) walls0++;
  const t0 = Date.now();
  try {
    for (let k = 0; k < 90 * 60; k++) {
      if (k % 40 === 0) { st.mx = Math.floor(rng() * 3) - 1; st.my = Math.floor(rng() * 3) - 1; }
      if (--aimT <= 0) {
        aimT = 15 + ((rng() * 30) | 0);
        let near1 = null, nd = 1e9;
        for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near1 = t; } }
        aim = near1 && rng() < 0.85 ? { x: near1.x, y: near1.y } : { x: rng() * sim.W, y: rng() * sim.H };
      }
      const hold = (k % 150) < 110;
      const inp = { mx: st.mx, my: st.my, ax: aim.x, ay: aim.y, fire: hold, mine: rng() < 0.01, formKey: p.form !== 'lumen' && p.lock <= 0 && p.lxT === 0 ? 'lumen' : null, space: rng() < 0.03, secondary: rng() < 0.01, shift: rng() < 0.03 };
      S.step(sim, inp);
      for (const e of sim.events) { evCount++; used[e.type] = (used[e.type] || 0) + 1; }
      const fin = Number.isFinite;
      for (const t of sim.tanks) if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret) || (t.alive && (t.x < 0 || t.y < 0 || t.x > sim.W || t.y > sim.H))) throw new Error(`${label}: bad tank ${t.type}`);
      for (const s of sim.shells) if (!fin(s.x) || !fin(s.y) || !fin(s.vx) || !fin(s.vy)) throw new Error(`${label}: bad shell`);
      for (const d of sim.darts) if (!fin(d.x) || !fin(d.y) || !fin(d.z)) throw new Error(`${label}: bad dart`);
      if (!fin(p.en) || !fin(p.x) || !fin(p.y) || !fin(p.lx) || (p.beam && !fin(p.beam.x1 + p.beam.y1))) throw new Error(`${label}: non-finite player state`);
      if (p.alive && !p.dash) {
        const cx = Math.floor(p.x / 40), cy = Math.floor(p.y / 40), v = (cx < 1 || cy < 1 || cx > 24 || cy > 14) ? 1 : sim.grid[cy][cx];
        if (v === 1 || v === 2 || (v === 3 && !p.hover)) bad++;
      }
      if (p.en < -1e-9 || p.en > 100 + 1e-9) throw new Error(`${label}: energy out of range ${p.en}`);
      if (sim.events.some((e) => e.type === 'lumenBeamStart')) beams++;
      if (sim.events.some((e) => e.type === 'lumenCollapse')) collapses++;
      if (sim.status !== 'play' && ++tail > 120) break;
    }
  } catch (e) { fail(`${label} exception: ${e.stack || e}`); }
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) if (sim.grid[y][x] === 1 || sim.grid[y][x] === 2) walls1++;
  ok(bad === 0, `${label}: player on a wall cell / off the floor on ${bad} steps`);
  const left = sim.tanks.filter((t) => t.team === 'e' && t.alive).length;
  if (sim.status === 'won') cleared++; else notCleared.push(`${label} (${sim.status}, ${left} left)`);
  console.log(`${label} ${RY.LEVELS[i].name.padEnd(22)} status=${sim.status.padEnd(4)} tick=${String(sim.tick).padStart(4)} left=${left} beams=${beams} dashes=${used.lumenDash || 0} folds=${used.lumenFold || 0} stars=${used.lumenStar || 0} deflects=${used.lumenDeflect || 0} collapses=${collapses} wallsDestroyed=${walls0 - walls1} offFloor=${bad} ${Date.now() - t0}ms ${failures === before ? 'ok' : 'FAIL'}`);
}
console.log(`Lumen scripted player cleared ${cleared} / ${RY.LEVELS.length}` + (notCleared.length ? `; not cleared: ${notCleared.join(', ')}` : ''));
ok(cleared >= Math.floor(RY.LEVELS.length * 20 / 24), `scripted Lumen player cleared only ${cleared} / ${RY.LEVELS.length}`);

console.log('== Lumen: beam-sweep stress, 90 simulated seconds per mission, enemies respawned, AI pathing after wall destruction ==');
{
  let stressBad = 0, destroyed = 0, respawns = 0;
  const kinds = ['sentry', 'drifter', 'charger', 'lobber', 'sapper', 'twin', 'mirror', 'bulwark'];
  for (let i = 0; i < RY.LEVELS.length; i++) {
    const sim = S.create(i, { seed: 5000 + i, mode: 'director' }), rng = S.mulberry32(700 + i), p = sim.player;
    let w0 = 0, w1 = 0, ang = 0;
    for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) if (sim.grid[y][x] === 1 || sim.grid[y][x] === 2) w0++;
    try {
      for (let k = 0; k < 90 * 60; k++) {
        if (k % 60 === 0 && sim.tanks.filter((t) => t.team === 'e' && t.alive).length < 3) {
          const q = S.addTank(sim, kinds[(rng() * kinds.length) | 0], 100 + rng() * 800, 100 + rng() * 480, 'e'); q.grace = 0; respawns++;
        }
        if (sim.status !== 'play') sim.status = 'play';
        ang += 0.03 + 0.02 * Math.sin(k / 50);
        const inp = { mx: Math.round(Math.cos(k / 90)), my: Math.round(Math.sin(k / 70)), ax: p.x + Math.cos(ang) * 300, ay: p.y + Math.sin(ang) * 300, fire: (k % 400) < 330, mine: false, formKey: p.form !== 'lumen' && p.lock <= 0 && p.lxT === 0 ? 'lumen' : null, secondary: k % 700 === 5 };
        S.step(sim, inp);
        if (!Number.isFinite(p.x + p.y + p.en)) throw new Error('non-finite player');
        for (const t of sim.tanks) if (!Number.isFinite(t.x + t.y)) throw new Error('non-finite tank ' + t.type);
        const cx = Math.floor(p.x / 40), cy = Math.floor(p.y / 40);
        if (p.alive && !p.dash && (cx < 1 || cy < 1 || cx > 24 || cy > 14 || sim.grid[cy][cx] === 1 || sim.grid[cy][cx] === 2)) stressBad++;
      }
    } catch (e) { fail(`stress M${i + 1} exception: ${e.stack || e}`); }
    for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) if (sim.grid[y][x] === 1 || sim.grid[y][x] === 2) w1++;
    destroyed += w0 - w1;
  }
  ok(stressBad === 0, `stress: player on a wall or outside the arena on ${stressBad} steps`);
  console.log(`stress: ${RY.LEVELS.length} missions x 90 s, no exceptions or NaN, ${respawns} enemies respawned, ${destroyed} walls destroyed in total, player off-floor steps ${stressBad}`);
}

console.log(failures ? `\nLUMEN FAILED (${failures} failures of ${checks} checks)` : `\nLUMEN PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
