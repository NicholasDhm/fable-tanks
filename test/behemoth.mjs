import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
const ctx = vm.createContext({ console, Math, localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'form_lumen', 'wyrm', 'form_wyrm', 'behemoth', 'form_behemoth', 'survival', 'exp_mods', 'rooms', 'hazards', 'expedition']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, E = RY.Expedition, HZ = RY.Hazards, LU = RY.LU, LC = LU.LANCE, DC = RY.DC, BH = RY.BH, B = RY.Behemoth;
const CELL = RY.CFG.CELL, SW = BH.SWIM;
let failures = 0, checks = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const say = (m) => console.log(m);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const TANK = RY.TANKS.player.speed;

function dbare(mode) {
  const sim = S.create(0, { seed: 3, mode: mode || 'director' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = []; sim.mortars = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
  sim.player.x = 200; sim.player.y = 300;
  S.addTank(sim, 'sentry', 1000, 600, 'e').frozen = true;
  return sim;
}
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const dummy = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; t.grace = 999; return t; };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const countEv = (sim, n, inp, type) => { let c = 0; for (let k = 0; k < n; k++) { S.step(sim, inp || {}); c += evs(sim, type).length; } return c; };
function behemoth(sim) {
  S.step(sim, { formKey: 'behemoth' });
  for (let k = 0; k < 200 && !B.ready(sim.player); k++) S.step(sim, {});
  ok(B.ready(sim.player), 'Behemoth never became ready');
  return sim.player;
}
const bare = () => { const sim = dbare(), p = behemoth(sim); sim.tanks[1].alive = false; run(sim, 30); return { sim, p }; };

console.log('== Behemoth: transformation ==');
{
  const sim = dbare(), p = sim.player;
  S.spawnShell(sim, { x: 700, y: 500, ang: 0, speed: 3, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 260, y: 300, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 200, y: 400, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 900, y: 120, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  const r0 = p.r;
  S.step(sim, { formKey: 'behemoth' });
  ok(p.form === 'behemoth' && p.bhT > 0 && p.bhT < BH.XF_DUR, 'B did not start the transformation');
  ok(p.bhPl === 5 && p.bhEn === 100, 'plates / energy not full after B');
  const x0 = sim.shells[0].x;
  run(sim, 20);
  const moved = sim.shells[0].x - x0;
  ok(moved >= 12 && moved <= 24, `slow motion off: shell moved ${moved.toFixed(1)} in 20 ticks`);
  const hp = p.hp, pl = p.bhPl;
  S.damageTank(sim, p, 5);
  ok(p.alive && p.hp === hp && p.bhPl === pl && p.form === 'behemoth', 'not invulnerable during the animation');
  let ring = 0, n = 21;
  for (; n < 200 && !B.ready(p); n++) { S.step(sim, {}); ring += evs(sim, 'behemothRing').length; }
  ok(B.ready(p) && ring === 1, `transformation never completed or ring events=${ring}`);
  ok(sim.shells.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > DC.RING_R), 'shell inside the shock ring (3 cells) survived');
  ok(sim.shells.some((s) => s.x > 800), 'far shell removed');
  ok(p.r === r0, 'collision radius changed');
  ok(sim.tick >= 90 && sim.tick <= 100, `transformation took ${sim.tick} ticks (~1.6 s = 96)`);
  say(`transform: B -> behemoth in ${sim.tick} ticks (${(sim.tick / 60).toFixed(2)} s), invulnerable during it, slow-mo moved ${moved.toFixed(1)}px/20 ticks, ring events=${ring} clears shells within ${DC.RING_R}px (3 cells), far shell kept, radius ${p.r} == tank ${r0}`);
  S.step(sim, { formKey: 'behemoth' });
  ok(p.form === 'tank', 'B did not fold back');
  const hp2 = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp2, 'not invulnerable during fold-back');
  let m = 0; while (p.bhT > 0 && m < 100) { S.step(sim, {}); m++; }
  ok(p.bhT === 0 && m < 40 && !p.hover, `fold back took ${m} ticks`);
  say(`fold-back: ${m} ticks (quicker than the ${BH.XF_DUR}-tick transformation)`);
}

console.log('== Behemoth: cross-morph with every other form ==');
{
  const ready = { colossus: (p) => p.xfT >= DC.XF_DUR, lumen: (p) => RY.Lumen.ready(p), wyrm: (p) => RY.Wyrm.ready(p), behemoth: (p) => B.ready(p) };
  const times = [];
  for (const other of ['colossus', 'lumen', 'wyrm']) {
    const sim = dbare(), p = sim.player;
    S.step(sim, { formKey: other }); for (let k = 0; k < 150 && !ready[other](p); k++) S.step(sim, {});
    ok(p.form === other && ready[other](p), `${other} did not become ready`);
    S.step(sim, { formKey: 'behemoth' });
    ok(p.form === 'behemoth' && evs(sim, 'behemothMorph').length === 1, `B in ${other} did not morph`);
    const hp = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp, `not invulnerable morphing ${other} -> behemoth`);
    let n = 0; while (!B.ready(p) && n < 150) { S.step(sim, {}); n++; }
    ok(B.ready(p) && n < 60 && p.bhPl === 5, `${other} -> Behemoth took ${n} ticks`);
    const key = { colossus: 'colossus', lumen: 'lumen', wyrm: 'wyrm' }[other];
    S.step(sim, { formKey: key });
    ok(p.form === other && p.bhT === 0 && (other === 'lumen' || !p.hover) && !p.bhBeam, `${key} key in the Behemoth did not morph to ${other}`);
    S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp, `not invulnerable morphing behemoth -> ${other}`);
    let m = 0; while (!ready[other](p) && m < 200) { S.step(sim, {}); m++; }
    ok(ready[other](p), `behemoth -> ${other} never completed (${m})`);
    S.step(sim, { formKey: 'behemoth' }); ok(p.form === 'behemoth', `B in ${other} again failed`);
    times.push(`${other}->B ${n} ticks, B->${other} ${m} ticks`);
  }
  say('cross-morph: ' + times.join('; ') + '; all invulnerable, repeatable');
  const reg = RY.Forms.get('behemoth');
  ok(reg && reg.key === 'KeyB' && reg.keyLabel === 'B' && RY.Forms.byKey('KeyB') === reg, 'form not registered on KeyB');
  const txt = reg.howto.title + ' ' + reg.howto.lines.map((l) => l.join(' ')).join(' ');
  ok(reg.name === 'Reefjaw' && /Reefjaw/.test(reg.howto.title), `display name is "${reg.name}", how-to title "${reg.howto.title}"`);
  ok(reg.howto.lines.some((l) => l[1].startsWith('Tide Beam')) && !/lantern|behemoth|lighthouse/i.test(txt), 'how-to lines must say Tide Beam and never Lantern / Behemoth');
  say(`registered as "${reg.name}", how-to "${reg.howto.title}", ability line "${reg.howto.lines[0][1]}"`);
}

console.log('== Behemoth: shell plates ==');
{
  const { sim, p } = bare();
  const hp = p.hp;
  S.damageTank(sim, p, 1, 'shell');
  ok(p.bhPl === 4 && p.alive && p.hp === hp && p.form === 'behemoth', 'a shell did not remove exactly one plate');
  ok(p.iframes > 40 && p.iframes <= BH.HIT_IFRAMES, `i-frames after a hit ${p.iframes} (expected ~42 = 0.7 s)`);
  S.damageTank(sim, p, 1, 'shell'); S.damageTank(sim, p, 2, 'blast');
  ok(p.bhPl === 4, 'a second hit during i-frames still removed a plate');
  run(sim, 43);
  S.damageTank(sim, p, 2, 'blast');
  ok(p.bhPl === 3, 'a blast did not remove a plate after the i-frames');
  const evsPlate = [];
  // regrow: one plate per 6 s
  const start = sim.tick; let regrown = -1;
  for (let k = 0; k < 800 && regrown < 0; k++) { S.step(sim, {}); if (p.bhPl === 4) regrown = sim.tick - start; }
  ok(regrown > 0 && regrown <= BH.REGROW && regrown >= BH.REGROW - 60, `a plate regrew after ${regrown} ticks (expected <= ${BH.REGROW})`);
  const t4 = sim.tick; let r2 = -1;
  for (let k = 0; k < 800 && r2 < 0; k++) { S.step(sim, {}); if (p.bhPl === 5) r2 = sim.tick - t4; }
  ok(r2 >= BH.REGROW - 1 && r2 <= BH.REGROW + 1, `next plate regrew after ${r2} ticks (expected ${BH.REGROW})`);
  run(sim, 400); ok(p.bhPl === 5, 'plates exceeded the maximum');
  // collapse at zero
  let collapsed = 0, hits = 0;
  for (let k = 0; k < 6 && p.form === 'behemoth'; k++) { S.damageTank(sim, p, 1, 'shell'); hits++; collapsed += evs(sim, 'behemothCollapse').length; run(sim, 43); }
  ok(p.form === 'tank' && hits === 5 && p.alive && p.hp === hp, `collapse after ${hits} hits, form ${p.form}, alive ${p.alive}`);
  ok(p.bhLock > 0 && p.bhLock <= BH.LOCK && p.iframes >= 0, 'no lockout after the collapse');
  say(`plates: shell/blast remove one (i-frames ${BH.HIT_IFRAMES} ticks = 0.7 s), regrow in ${regrown}/${r2} ticks (6 s), 5 hits collapse to the tank, player alive`);
  const sim2 = dbare(), q = behemoth(sim2); sim2.tanks[1].alive = false;
  for (let k = 0; k < 5; k++) { S.damageTank(sim2, q, 1, 'shell'); run(sim2, 43); }
  ok(q.form === 'tank' && q.alive, 'second collapse setup');
  const sim3 = dbare(), r = behemoth(sim3); sim3.tanks[1].alive = false; run(sim3, 5);
  r.bhPl = 1; r.iframes = 0; S.damageTank(sim3, r, 1, 'shell');
  ok(r.form === 'tank' && r.alive && r.iframes >= BH.IFRAMES - 2 && r.bhLock === BH.LOCK, `collapse state: form ${r.form}, iframes ${r.iframes}, lock ${r.bhLock}`);
  S.damageTank(sim3, r, 1, 'shell'); ok(r.alive, 'player died to a hit inside the collapse i-frames');
  S.step(sim3, { formKey: 'behemoth' });
  ok(r.form === 'tank' && evs(sim3, 'behemothDeny').length === 1, 'B worked during the lockout');
  run(sim3, 200); S.step(sim3, { formKey: 'behemoth' }); ok(r.form === 'tank', 'B worked before the 6 s lockout ended');
  run(sim3, 170); S.step(sim3, { formKey: 'behemoth' });
  ok(r.form === 'behemoth', 'B did not work after the lockout');
  say(`collapse: 1.5 s i-frames (${BH.IFRAMES}), lockout ${BH.LOCK} ticks (6 s) refuses B (behemothDeny) and then lets it through`);
}

console.log('== Behemoth: land movement ==');
{
  const dist = (form) => {
    const sim = dbare(); sim.tanks[1].alive = false;
    const p = sim.player; if (form) { p.x = 120; behemoth(sim); run(sim, 5); } else p.x = 120;
    const x0 = p.x; let v5 = 0;
    for (let k = 0; k < 120; k++) { S.step(sim, { mx: 1, my: 0 }); if (k === 4) v5 = Math.hypot(p.vx, p.vy); }
    return { d: p.x - x0, v5, vmax: Math.hypot(p.vx, p.vy) };
  };
  const t = dist(false), b = dist(true);
  const ratio = b.d / t.d;
  ok(ratio > 0.38 && ratio < 0.5, `land distance ratio over 2 s ${ratio.toFixed(3)} (expected ~0.45)`);
  ok(near(b.vmax / t.vmax, BH.SPEED, 0.02), `top speed ratio ${(b.vmax / t.vmax).toFixed(3)}`);
  ok(b.v5 < 0.6 * b.vmax && t.v5 > 0.8 * t.vmax, `Behemoth is not slow to start: speed after 5 ticks ${(b.v5 / b.vmax).toFixed(2)} of top (tank ${(t.v5 / t.vmax).toFixed(2)})`);
  const sim = dbare(); sim.tanks[1].alive = false; const p = behemoth(sim); run(sim, 10);
  run(sim, 60, { mx: 1, my: 0 }); const v = p.vx; run(sim, 6, {});
  ok(p.vx > 0.4 * v, `no momentum: speed ${(p.vx / v).toFixed(2)} of top 6 ticks after releasing`);
  // slow to turn: hull
  const a0 = p.hull; run(sim, 1, { mx: 0, my: 1 });
  ok(Math.abs(p.hull - a0) < 0.06, 'hull turned too quickly');
  say(`land: ${b.d.toFixed(0)}px vs tank ${t.d.toFixed(0)}px in 2 s = ${(ratio * 100).toFixed(0)}%, top speed ${(b.vmax / t.vmax * 100).toFixed(0)}% of the tank's; after 5 ticks ${(b.v5 / b.vmax * 100).toFixed(0)}% of top (tank ${(t.v5 / t.vmax * 100).toFixed(0)}%), coasts on after release; hull turns <= ${BH.TURN} rad/tick`);
  // footfalls
  const s2 = dbare(); s2.tanks[1].alive = false; behemoth(s2); run(s2, 5);
  const steps = countEv(s2, 240, { mx: 1, my: 0 }, 'behemothStep');
  ok(steps >= 4 && steps <= 10, `${steps} footfalls in 4 s of walking`);
  const idle = countEv(s2, 120, {}, 'behemothStep');
  ok(idle <= 1, `${idle} footfalls while standing`);
  say(`footfalls: ${steps} thuds in 4 s of walking, ${idle} while standing`);
}

console.log('== Tide Beam: charge ==');
{
  const { sim, p } = bare();
  const aim = { ax: 800, ay: 300, fire: true };
  S.step(sim, aim); const start = sim.tick;
  run(sim, 49, aim);
  ok(p.bhChg > 0 && !p.bhBeam, 'beam fired before the charge finished');
  let fired = -1;
  for (let k = 0; k < 20 && fired < 0; k++) { S.step(sim, aim); if (p.bhBeam) fired = sim.tick - start + 1; }
  ok(fired >= 52 && fired <= 56, `charge took ${fired} ticks (expected ~${LC.charge})`);
  say(`charge: beam fired after ${fired} ticks held (${(fired / 60).toFixed(2)} s; the Lumen's is ${LC.charge})`);
  const s2 = bare(), q = s2.p, sim2 = s2.sim; const en = q.bhEn;
  run(sim2, 30, { ax: 800, ay: 300, fire: true });
  ok(q.bhChg > 0, 'not charging');
  S.step(sim2, { ax: 800, ay: 300, fire: false });
  ok(q.bhChg === 0 && !q.bhBeam && q.bhEn >= en && q.bhCdBeam === 0, 'early release cost energy or a cooldown');
  const s3 = bare(), r = s3.p; r.bhEn = 19;
  run(s3.sim, 80, { ax: 800, ay: 300, fire: true });
  ok(r.bhChg === 0 && !r.bhBeam, 'beam started with < 20 energy');
  const s4 = bare(), r4 = s4.p; r4.bhEn = 20; S.step(s4.sim, { ax: 800, ay: 300, fire: true });
  ok(r4.bhChg > 0, 'did not start with exactly 20 energy');
  say('early release cancels for free; needs 20 energy (refused at 19, accepted at 20)');
}

// the same scene fired by the Lumen and by the Behemoth must destroy the same things
function scene(form, aimTo, extra) {
  const sim = dbare(); sim.tanks[1].alive = false;
  sim.player.x = 100; sim.player.y = 300;
  const p = sim.player;
  S.step(sim, { formKey: form });
  for (let k = 0; k < 200 && !(form === 'lumen' ? RY.Lumen.ready(p) : B.ready(p)); k++) S.step(sim, {});
  const tank = dummy(sim, 'sentry', 520, 300), far = dummy(sim, 'drifter', 900, 300), off = dummy(sim, 'twin', 520, 420);
  const mine = { id: 900, x: 300, y: 300, owner: 99, team: 'e', age: 0, alive: true, nextBeep: 60 }; sim.mines.push(mine);
  const mine2 = { id: 901, x: 300, y: 500, owner: 99, team: 'e', age: 0, alive: true, nextBeep: 60 }; sim.mines.push(mine2);
  S.spawnShell(sim, { x: 420, y: 304, ang: Math.PI / 2, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 420, y: 340, ang: Math.PI / 2, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  sim.grid[7][12] = 2; sim.grid[8][12] = 2; sim.grid[7][17] = 1; sim.grid[8][17] = 1;
  if (extra) extra(sim);
  const inp = { ax: aimTo.x, ay: aimTo.y, fire: true };
  let startTick = -1;
  for (let k = 0; k < 140; k++) {
    S.step(sim, inp);
    if (startTick < 0 && (p.beam || p.bhBeam)) startTick = k;
  }
  return {
    startTick, tank: tank.alive, far: far.alive, off: off.alive, mine: mine.alive, mine2: mine2.alive, shell1: sim.shells.some((s) => Math.abs(s.x - 420) < 2 && s.y < 330), shell2: sim.shells.some((s) => Math.abs(s.x - 420) < 2 && s.y > 330),
    brk: sim.grid[7][12], brk2: sim.grid[8][12], wall: sim.grid[7][17], wall2: sim.grid[8][17], border: sim.grid[7][25], len: (p.beam || p.bhBeam).len, en: p.en != null && form === 'lumen' ? p.en : p.bhEn
  };
}

console.log('== Tide Beam: same destruction as the Lumen ==');
{
  const L = scene('lumen', { x: 1000, y: 300 }), Bh = scene('behemoth', { x: 1000, y: 300 });
  const keys = ['startTick', 'tank', 'far', 'off', 'mine', 'mine2', 'shell1', 'shell2', 'brk', 'brk2', 'wall', 'wall2', 'border'];
  for (const k of keys) ok(L[k] === Bh[k], `scene outcome "${k}" differs: Lumen ${L[k]} vs Behemoth ${Bh[k]}`);
  ok(!Bh.tank && !Bh.far && Bh.off && !Bh.mine && Bh.mine2 && !Bh.shell1 && Bh.shell2 && Bh.brk === 0 && Bh.brk2 === 2 && Bh.wall === 0 && Bh.wall2 === 1 && Bh.border === 1, `Behemoth outcomes unexpected ${JSON.stringify(Bh)}`);
  ok(near(L.en, Bh.en, 1e-6), `energy after the same scene: Lumen ${L.en}, Behemoth ${Bh.en}`);
  ok(Bh.len > 740, `beam length ${Bh.len} does not span the arena`);
  // the beam leaves the mouth: its origin is BH.NOSE ahead of the body centre along the aim, not the Lumen's 36 px nose
  {
    const sim = dbare(); sim.tanks[1].alive = false; const p = sim.player; p.x = 300; p.y = 300;
    S.step(sim, { formKey: 'behemoth' }); for (let k = 0; k < 200 && !B.ready(p); k++) S.step(sim, {});
    const inp = { ax: 300, ay: 600, fire: true };
    for (let k = 0; k < 80 && !p.bhBeam; k++) S.step(sim, inp);
    const b = p.bhBeam, ang = b.ang;
    ok(!!b && near(b.x0, p.x + Math.cos(ang) * BH.NOSE, 1e-6) && near(b.y0, p.y + Math.sin(ang) * BH.NOSE, 1e-6), `beam origin ${b && b.x0},${b && b.y0} is not NOSE ahead of the body at angle ${ang}`);
    ok(BH.NOSE > LC.nose + 60 && Math.hypot(b.x0 - p.x, b.y0 - p.y) > 130, 'the beam origin is not out at the mouth');
    say(`beam origin: ${BH.NOSE} px ahead of the body centre along the aim (the Lumen's nose is ${LC.nose}), at (${b.x0.toFixed(1)}, ${b.y0.toFixed(1)}) for a body at (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
    // a tank between the body and the mouth is under the neck: the beam still catches it
    const sim2 = dbare(); sim2.tanks[1].alive = false; const q = sim2.player; q.x = 300; q.y = 300;
    S.step(sim2, { formKey: 'behemoth' }); for (let k = 0; k < 200 && !B.ready(q); k++) S.step(sim2, {});
    const gap = dummy(sim2, 'sentry', q.x + 70, q.y), beside = dummy(sim2, 'twin', q.x, q.y - 90);
    for (let k = 0; k < 60; k++) S.step(sim2, { ax: 900, ay: 300, fire: true });
    ok(!gap.alive && beside.alive, `tank under the neck alive=${gap.alive}, tank 90 px to the side alive=${beside.alive}`);
    say('a tank standing between the body and the mouth is hit (the hit test runs from the body centre to the beam end); one 90 px to the side is not');
  }
  say(`same scene (tank, far tank behind walls, mine, shell, breakable wall, solid wall, border): Lumen ${JSON.stringify({ t: L.tank, f: L.far, mine: L.mine, s: L.shell1, brk: L.brk, wall: L.wall, border: L.border })} == Behemoth ${JSON.stringify({ t: Bh.tank, f: Bh.far, mine: Bh.mine, s: Bh.shell1, brk: Bh.brk, wall: Bh.wall, border: Bh.border })}; off-line tank, off-line mine, off-line shell and wall survive in both; beam length ${Bh.len.toFixed(0)} px; energy ${Bh.en.toFixed(2)} == ${L.en.toFixed(2)}`);
  // solid wall melts only after 12 ticks of contact
  const { sim, p } = bare(); sim.player.x = 100; sim.player.y = 300; sim.grid[7][8] = 1;
  let melt = -1, k0 = 0;
  for (let k = 0; k < 200; k++) { S.step(sim, { ax: 800, ay: 300, fire: true }); if (p.bhBeam && !k0) k0 = k; if (sim.grid[7][8] === 0 && melt < 0) { melt = k - k0; break; } }
  ok(melt >= LC.wall - 1 && melt <= LC.wall + 1, `solid wall melted after ${melt} ticks (expected ${LC.wall})`);
  say(`solid wall melts after ${melt} ticks of contact (Lumen: ${LC.wall}), border wall only glows`);
}

console.log('== Tide Beam: sustain, drain, recharge, sweep, movement cap, boss ==');
{
  const sc = (form) => {
    const sim = dbare(); sim.tanks[1].alive = false; const p = sim.player;
    S.step(sim, { formKey: form }); for (let k = 0; k < 200 && !(form === 'lumen' ? RY.Lumen.ready(p) : B.ready(p)); k++) S.step(sim, {});
    run(sim, 10);
    const inp = { ax: 800, ay: 300, fire: true };
    let beamAt = -1, endAt = -1;
    const en = () => (form === 'lumen' ? p.en : p.bhEn);
    const e0 = en(); let e60 = 0, e100 = 0;
    for (let k = 0; k < 600; k++) {
      S.step(sim, inp);
      const live = form === 'lumen' ? p.beam : p.bhBeam;
      if (live && beamAt < 0) beamAt = k;
      if (beamAt >= 0 && k === beamAt + 60) e60 = en();
      if (beamAt >= 0 && k === beamAt + 100) { e100 = en(); ok(!!(form === 'lumen' ? p.beam : p.bhBeam), `${form}: beam not sustained for 100 ticks`); }
      if (beamAt >= 0 && !live) { endAt = k; break; }
    }
    return { beamAt, endAt, e0, e60, e100 };
  };
  const L = sc('lumen'), Bh = sc('behemoth');
  ok(L.beamAt === Bh.beamAt && L.endAt === Bh.endAt, `sustain ticks differ: Lumen ${L.beamAt}-${L.endAt}, Behemoth ${Bh.beamAt}-${Bh.endAt}`);
  ok(near(Bh.e0 - Bh.e60, LC.drain * 60, 0.05) && near(L.e60, Bh.e60, 0.01), `drain over 60 ticks ${(Bh.e0 - Bh.e60).toFixed(2)} (expected ${(LC.drain * 60).toFixed(2)})`);
  say(`sustain: beam from tick ${Bh.beamAt} to ${Bh.endAt} on a full bar (Lumen ${L.beamAt}-${L.endAt}); drain ${(Bh.e0 - Bh.e60).toFixed(2)} per second = 22; ends when energy hits 0`);
  // recharge after release
  const { sim, p } = bare(); p.bhEn = 50; run(sim, 60); ok(near(p.bhEn, 50 + 14, 0.3), `regen ${p.bhEn}`);
  const k = dbare(); k.tanks[1].alive = false; const q = behemoth(k); q.bhEn = 50; const t = dummy(k, 'sentry', 500, 300); const e0 = q.bhEn;
  S.damageTank(k, t, 99); run(k, 2);
  ok(near(q.bhEn - e0, 10 + 2 * LU.EN_REGEN, 0.1), `kill bonus ${q.bhEn - e0}`);
  const c = bare(); c.p.bhEn = 98; run(c.sim, 200); ok(c.p.bhEn === 100, 'energy not capped');
  // cooldown after a beam
  const d = bare(); const inp = { ax: 800, ay: 300, fire: true }; run(d.sim, 70, inp); S.step(d.sim, { ax: 800, ay: 300, fire: false });
  ok(d.p.bhCdBeam > 0 && d.p.bhCdBeam <= LC.cd, 'no cooldown after release'); S.step(d.sim, inp); ok(d.p.bhChg === 0, 'recharged during the cooldown / without release');
  say('energy: +14/s regen while not firing, +10 per kill, capped at 100; 0.6 s cooldown after a beam, a held button does not re-fire');
  // sweep limited
  const s = bare(); run(s.sim, 5); s.p.x = 520; s.p.y = 300;
  run(s.sim, 60, { ax: 900, ay: 300, fire: true }); ok(!!s.p.bhBeam, 'beam up before the sweep');
  const a0 = s.p.bhBeam.ang; run(s.sim, 30, { ax: 520, ay: 600, fire: true });
  const turned = Math.abs(s.p.bhBeam.ang - a0);
  ok(near(turned, 30 * LC.turn, 0.02), `beam turned ${(turned * 180 / Math.PI).toFixed(1)} deg in 0.5 s (limit ${(30 * LC.turn * 180 / Math.PI).toFixed(1)})`);
  run(s.sim, 60, { ax: 520, ay: 600, fire: true });
  ok(near(s.p.bhBeam.ang, Math.atan2(600 - s.p.y, 520 - s.p.x), 0.01), 'beam never reached the aim point');
  say(`sweep: ${(turned * 180 / Math.PI).toFixed(1)} deg in 0.5 s (limit 100 deg/s), reaches the new aim point afterwards`);
  // movement cap
  const m = bare(); run(m.sim, 5); m.p.x = 300; m.p.y = 300;
  run(m.sim, 5, { ax: 900, ay: 300, fire: true });
  run(m.sim, 80, { ax: 900, ay: 300, fire: true, mx: 0, my: 1 });
  run(m.sim, 70, { ax: 900, ay: 300, fire: true, mx: 0, my: 1 });
  const sp = Math.hypot(m.p.vx, m.p.vy);
  ok(m.p.bhBeam && sp <= TANK * BH.FIRE_SPEED * 1.02 && sp >= TANK * BH.FIRE_SPEED * 0.9, `speed while firing ${sp.toFixed(3)} (cap ${(TANK * BH.FIRE_SPEED).toFixed(3)})`);
  say(`movement while firing: ${(sp / TANK * 100).toFixed(0)}% of the tank's speed (cap ${BH.FIRE_SPEED * 100}%), hull turn ${BH.FIRE_TURN} rad/tick`);
  // recoil
  const r = bare(); run(r.sim, 5); r.p.x = 300; r.p.y = 300; const rx = r.p.x;
  run(r.sim, 80, { ax: 900, ay: 300, fire: true });
  ok(r.p.x < rx - 3 && r.p.x > rx - 40, `recoil moved ${(r.p.x - rx).toFixed(1)}`);
  // boss cadence
  const bo = bare(); run(bo.sim, 5); bo.p.x = 120; bo.p.y = 300;
  const w = dummy(bo.sim, 'warden', 520, 300); w.hp = 3; w.maxHp = 3;
  const lw = scene('lumen', { x: 1000, y: 300 }, (sim) => { const t = dummy(sim, 'warden', 700, 300); t.hp = 3; t.maxHp = 3; sim.bossRef = t; });
  const hits = [];
  let lastHp = 3, started = -1;
  for (let k = 0; k < 160; k++) { S.step(bo.sim, { ax: 900, ay: 300, fire: true }); if (bo.p.bhBeam && started < 0) started = k; if (w.hp !== lastHp) { hits.push(k - started); lastHp = w.hp; } if (!w.alive) break; }
  ok(hits.length === 3 && hits[0] === LC.boss - 1 + 0 || (hits.length === 3 && hits[1] - hits[0] === LC.boss && hits[2] - hits[1] === LC.boss), `boss damage ticks ${hits} (every ${LC.boss})`);
  ok(!w.alive, 'Warden survived the beam');
  say(`boss: Warden loses 1 hit point every ${LC.boss} ticks of contact (hits at +${hits.join(', +')}) and dies on the third`);
}

console.log('== Submerge ==');
{
  const { sim, p } = bare();
  S.step(sim, { space: true });
  ok(p.bhSub === 1 && evs(sim, 'behemothDive').length === 1 && p.hover, 'Space did not start the dive');
  let n = 0; while (p.bhSub === 1 && n < 60) { S.step(sim, {}); n++; }
  ok(n >= SW.dive - 2 && n <= SW.dive + 1 && p.bhSub === 2, `dive took ${n + 1} ticks (expected ${SW.dive} = 0.4 s)`);
  say(`dive: Space -> submerged after ${n + 1} ticks (${((n + 1) / 60).toFixed(2)} s)`);
  // swim speed
  const s2 = bare(); s2.p.x = 80; run(s2.sim, 1, { space: true }); run(s2.sim, SW.dive + 2);
  const x0 = s2.p.x; let vmax = 0;
  for (let k = 0; k < 120; k++) { S.step(s2.sim, { mx: 1, my: 0 }); vmax = Math.max(vmax, Math.hypot(s2.p.vx, s2.p.vy)); }
  const dTank = (() => { const q = dbare(); q.tanks[1].alive = false; q.player.x = 80; const a = q.player.x; run(q, 120, { mx: 1, my: 0 }); return q.player.x - a; })();
  const sr = (s2.p.x - x0) / dTank;
  ok(near(vmax / TANK, SW.speed, 0.04), `swim top speed ${(vmax / TANK).toFixed(3)} x tank`);
  ok(sr > 1.5 && sr < 1.75, `swim distance ratio ${sr.toFixed(2)}`);
  say(`swim: top speed ${(vmax / TANK * 100).toFixed(0)}% of the tank's (${(vmax / (TANK * BH.SPEED)).toFixed(1)}x the land speed), ${(s2.p.x - x0).toFixed(0)}px in 2 s vs tank ${dTank.toFixed(0)}px`);
  // immunity
  const i = bare(); run(i.sim, 1, { space: true }); run(i.sim, SW.dive + 2);
  const hp = i.p.hp, pl = i.p.bhPl;
  S.spawnShell(i.sim, { x: i.p.x + 60, y: i.p.y, ang: Math.PI, speed: 4, ric: 0, owner: 99, team: 'e' });
  run(i.sim, 30);
  ok(i.p.bhPl === pl && i.p.alive, 'a shell hit the submerged Behemoth');
  S.x.explode(i.sim, i.p.x, i.p.y, 80, { dmg: 2, walls: false }); run(i.sim, 2);
  ok(i.p.bhPl === pl && i.p.alive && i.p.hp === hp, 'a blast hurt the submerged Behemoth');
  const mine = { id: 950, x: i.p.x, y: i.p.y, owner: 99, team: 'e', age: 100, alive: true, nextBeep: 999 }; i.sim.mines.push(mine);
  run(i.sim, 10); ok(mine.alive, 'a mine triggered under the submerged Behemoth');
  say('immunity: shell passed through, blast ignored, mine did not trigger while submerged');
  // under a tank, mine, pit and wall
  const u = bare(); u.p.x = 100; u.p.y = 300; u.sim.grid[7][6] = 3; u.sim.grid[7][7] = 3;
  const t = dummy(u.sim, 'bulwark', 330, 300); const m = { id: 951, x: 400, y: 300, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 999 }; u.sim.mines.push(m);
  u.sim.grid[7][14] = 1; u.sim.grid[7][11] = 2;
  run(u.sim, 1, { space: true }); run(u.sim, SW.dive + 2);
  let passedPit = false, overTank = false, overMine = false;
  for (let k = 0; k < 160; k++) {
    S.step(u.sim, { mx: 1, my: 0 });
    if (Math.floor(u.p.x / CELL) === 6) passedPit = true;
    if (Math.hypot(u.p.x - t.x, u.p.y - t.y) < 8) overTank = true;
    if (Math.hypot(u.p.x - m.x, u.p.y - m.y) < 8) overMine = true;
  }
  ok(passedPit && overTank && overMine && t.alive && m.alive, `passed pit ${passedPit}, over tank ${overTank}, over mine ${overMine}, tank alive ${t.alive}, mine alive ${m.alive}`);
  ok(u.p.x > 15 * CELL && u.sim.grid[7][14] === 1 && u.sim.grid[7][11] === 2, `the swim was stopped by the interior wall: x ${u.p.x.toFixed(1)} (wall at ${14 * CELL})`);
  say(`swim paths: crossed 2 pit cells, passed over a Bulwark and a mine (both untouched) and under a breakable and a solid interior wall (x=${u.p.x.toFixed(1)} > ${15 * CELL})`);
  // the border still blocks
  const bd = bare(); bd.p.x = 900; bd.p.y = 300; run(bd.sim, 1, { space: true }); run(bd.sim, SW.dive + 2); bd.p.x = 900; bd.p.y = 300;
  run(bd.sim, 120, { mx: 1, my: 0 }); const bx = bd.p.x; run(bd.sim, 60, { mx: 0, my: -1 });
  ok(bx <= 25 * CELL - bd.p.r + 0.5 && bd.p.y >= CELL + bd.p.r - 0.5, `submerged Behemoth crossed the border: ${bx.toFixed(1)}, ${bd.p.y.toFixed(1)}`);
  say(`the border ring still stops the swim (x=${bx.toFixed(1)} <= ${25 * CELL - bd.p.r}, y=${bd.p.y.toFixed(1)})`);
  // cannot attack
  const a = bare(); run(a.sim, 1, { space: true }); run(a.sim, SW.dive + 2);
  const e0 = a.p.bhEn;
  run(a.sim, 80, { fire: true, ax: 900, ay: 300 }); const b1 = a.p.bhBeam, c1 = a.p.bhChg;
  S.step(a.sim, { secondary: true, ax: 900, ay: 300 });
  ok(!b1 && c1 === 0 && !a.p.bhBel && a.p.bhCdBel === 0, 'attacked while submerged');
  say('cannot attack while submerged: no charge, no beam, no Bellow');
}

console.log('== Breath ==');
{
  const { sim, p } = bare();
  S.step(sim, { space: true }); const start = sim.tick;
  let riseAt = -1, why = '', empty = 0;
  for (let k = 0; k < 600; k++) { S.step(sim, {}); empty += evs(sim, 'behemothEmpty').length; const r = evs(sim, 'behemothRise')[0]; if (r && riseAt < 0) { riseAt = sim.tick - start; why = r.why; } if (p.bhSub === 0 && k > 10) break; }
  ok(riseAt >= 295 && riseAt <= 305 && why === 'breath', `forced surfacing began at ${riseAt} ticks (expected ~300, why=${why})`);
  ok(p.bhSub === 0 && !p.hover && p.bhCdDive > 0 && empty >= 1, `after forced surfacing: sub ${p.bhSub}, empty warnings ${empty}`);
  ok(p.bhBreath < 5, `breath ${p.bhBreath} after the dive`);
  const t0 = sim.tick; let full = -1;
  for (let k = 0; k < 600 && full < 0; k++) { S.step(sim, {}); if (p.bhBreath >= SW.breath - 1e-6) full = sim.tick - t0; }
  ok(full >= 235 && full <= 245, `breath refilled in ${full} ticks (expected ${SW.refill} = 4 s)`);
  say(`breath: forced surfacing after ${riseAt} ticks (${(riseAt / 60).toFixed(1)} s) with a warning, refills in ${full} ticks (${(full / 60).toFixed(1)} s) on land`);
  // low breath refuses a dive
  const q = bare(); q.p.bhBreath = SW.min - 6; S.step(q.sim, { space: true });
  ok(q.p.bhSub === 0 && evs(q.sim, 'behemothEmpty').length === 1, 'dive allowed with an empty gauge');
}

console.log('== Breach ==');
{
  const mk = () => { const { sim, p } = bare(); run(sim, 1, { space: true }); run(sim, SW.dive + 2); p.x = 400; p.y = 300; return { sim, p }; };
  const { sim, p } = mk();
  const near1 = dummy(sim, 'sentry', 400 + 60, 300), far1 = dummy(sim, 'sentry', 400, 300 + 100), boss = dummy(sim, 'warden', 400 - 50, 300 + 30); boss.hp = 3;
  const edge = dummy(sim, 'sentry', 400 + 66, 300 + 8), out = dummy(sim, 'sentry', 400 - 72, 300 - 4);
  sim.grid[8][10] = 2; sim.grid[9][12] = 2; sim.grid[9][11] = 2;  // centers (420,340): 45px; (500,380): 128px; (460,380): 100px
  const mi = { id: 960, x: 400, y: 300 - 50, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 999 }; sim.mines.push(mi);
  const mFar = { id: 961, x: 400, y: 300 - 140, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 999 }; sim.mines.push(mFar);
  S.spawnShell(sim, { x: 400 + 95, y: 300 + 30, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 400 - 40, y: 300 - 95, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 400 - 130, y: 300 + 40, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 400 + 20, y: 300 + 60, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'p' });
  const before = sim.shells.length;
  S.step(sim, { space: true });
  ok(p.bhSub === 3 && !evs(sim, 'behemothBreach').length, 'surfacing is not a 0.3 s rise first');
  let n = 0, br = null;
  while (n < 40 && !br) { S.step(sim, {}); br = evs(sim, 'behemothBreach')[0]; n++; }
  ok(br && n >= SW.rise - 1 && n <= SW.rise + 1, `the eruption came ${n} ticks after Space (expected ${SW.rise} = 0.3 s)`);
  ok(!near1.alive && !edge.alive, 'tanks within 1.7 cells survived the Breach');
  ok(far1.alive && out.alive, 'tanks beyond 1.7 cells were hit');
  ok(boss.alive && boss.hp === 1, `Warden hp ${boss.hp} after the Breach (expected 3 - 2)`);
  ok(!mi.alive && mFar.alive, 'mine radius wrong');
  ok(sim.grid[8][10] === 0 && sim.grid[9][12] === 2 && sim.grid[9][11] === 2, 'breakable wall radius wrong');
  const left = sim.shells.map((s) => `${Math.round(s.x - 400)},${Math.round(s.y - 300)},${s.team}`);
  ok(sim.shells.length === 3 && sim.shells.some((s) => s.team === 'p') && sim.shells.some((s) => s.x < 300), `swat radius wrong: ${left} (from ${before})`);
  ok(p.bhSub === 0 && !p.hover && p.alive && p.bhPl === 5, 'Behemoth not on land after the Breach');
  say(`breach: eruption ${n} ticks after Space; killed tanks at 60/66 px, spared 72+ and 100; Warden -2; mine at 50 px detonated, 140 px not; breakable at 49 px broken, 128/120 px kept; shells within ~2.5 cells (100px) swatted, outside and the player's own kept`);
  // landing in a pit resolves to floor
  const q = bare(); q.sim.grid[7][8] = 3; q.sim.grid[7][9] = 3; q.sim.grid[6][8] = 3; q.sim.grid[8][8] = 3;
  q.p.x = 8.5 * CELL; q.p.y = 7.5 * CELL; run(q.sim, 1, { space: true }); run(q.sim, SW.dive + 2);
  ok(q.p.bhSub === 2, 'setup dive over the pit'); run(q.sim, 1, { space: true }); run(q.sim, SW.rise + 2);
  const tile = q.sim.grid[Math.floor(q.p.y / CELL)][Math.floor(q.p.x / CELL)];
  ok(q.p.bhSub === 0 && tile === 0 && !q.p.hover, `surfaced on tile ${tile} at ${q.p.x.toFixed(0)},${q.p.y.toFixed(0)}`);
  // under a boss: pushed clear
  const r = bare(); const bb = dummy(r.sim, 'warden', 300, 300); r.p.x = 300; r.p.y = 300;
  run(r.sim, 1, { space: true }); run(r.sim, SW.dive + 2); r.p.x = 300; r.p.y = 300; run(r.sim, 1, { space: true }); run(r.sim, SW.rise + 2);
  ok(r.p.bhSub === 0 && Math.hypot(r.p.x - bb.x, r.p.y - bb.y) >= r.p.r + bb.r, 'surfaced inside a Warden');
  // under an ordinary tank: it is destroyed
  const u = bare(); const ut = dummy(u.sim, 'drifter', 300, 300); u.p.x = 300; u.p.y = 300;
  run(u.sim, 1, { space: true }); run(u.sim, SW.dive + 2); u.p.x = 300; u.p.y = 300; run(u.sim, 1, { space: true }); run(u.sim, SW.rise + 2);
  ok(!ut.alive && u.p.bhSub === 0, 'a tank above the surfacing point survived');
  say(`surfacing over a pit lands on floor (tile ${tile}); under a Warden the Behemoth is moved clear; under an ordinary tank the tank is destroyed`);
}

console.log('== Surfacing breaks the walls above ==');
{
  const footCells = (x, y) => { const out = []; for (let cy = 1; cy < 15; cy++) for (let cx = 1; cx < 25; cx++) { if (Math.hypot(Math.max(cx * CELL, Math.min(x, cx * CELL + CELL)) - x, Math.max(cy * CELL, Math.min(y, cy * CELL + CELL)) - y) < 44) out.push(cy * 26 + cx); } return out; };
  const submerged = (sim, p, x, y) => { run(sim, 1, { space: true }); run(sim, SW.dive + 2); p.x = x; p.y = y; };
  for (const kind of [1, 2]) {
    const { sim, p } = bare();
    for (let cy = 4; cy <= 10; cy++) for (let cx = 8; cx <= 14; cx++) sim.grid[cy][cx] = kind;
    submerged(sim, p, 11 * CELL + 8, 7 * CELL - 5);
    const want = new Set(footCells(p.x, p.y));
    S.step(sim, { space: true }); const got = [];
    for (let k = 0; k < 40 && p.bhSub; k++) { S.step(sim, {}); got.push(...evs(sim, 'bhWallBreak')); }
    const gotSet = new Set(got.map((e) => e.cy * 26 + e.cx));
    let kept = 0, floorOk = true, wrong = 0, breach = 0;
    for (let cy = 4; cy <= 10; cy++) for (let cx = 8; cx <= 14; cx++) {
      const k = cy * 26 + cx;
      if (want.has(k)) { if (sim.grid[cy][cx] !== 0) floorOk = false; }
      else if (sim.grid[cy][cx] === kind) kept++;
      else if (kind === 2 && Math.hypot((cx + 0.5) * CELL - p.x, (cy + 0.5) * CELL - p.y) < BH.BREACH.r) breach++;  // the Breach's own radius, unchanged
      else wrong++;
    }
    ok(want.size >= 6 && gotSet.size === want.size && [...want].every((k) => gotSet.has(k)) && got.length === want.size, `kind ${kind}: events ${got.length} for ${gotSet.size} cells, footprint ${want.size}`);
    ok(floorOk && wrong === 0 && kept === 49 - want.size - breach, `kind ${kind}: footprint floor ${floorOk}, untouched ${kept}, wrongly cleared ${wrong}`);
    ok(got.every((e) => e.breakable === (kind === 2) && Number.isFinite(e.x + e.y)), `kind ${kind}: bhWallBreak flags wrong`);
    ok(p.bhSub === 0 && sim.grid[Math.floor(p.y / CELL)][Math.floor(p.x / CELL)] === 0 && p.alive, `kind ${kind}: not on floor after surfacing`);
    say(`surfacing under a ${kind === 1 ? 'solid' : 'breakable'} wall block: ${want.size} cells (exactly the 1.1-cell circle) became floor, ${got.length} bhWallBreak events, the other ${kept} cells kept, standing on floor at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
  }
  {
    const { sim, p } = bare(); for (let cy = 5; cy <= 9; cy++) for (let cx = 9; cx <= 13; cx++) sim.grid[cy][cx] = 1;
    submerged(sim, p, 11.5 * CELL, 7.5 * CELL); p.bhBreath = 3; let n = 0;
    for (let k = 0; k < 80 && p.bhSub; k++) { S.step(sim, {}); n += evs(sim, 'bhWallBreak').length; }
    ok(p.bhSub === 0 && n === footCells(p.x, p.y).length && sim.grid[7][11] === 0 && sim.grid[5][9] === 1, `forced surfacing broke ${n} cells, centre ${sim.grid[7][11]}`);
    say(`forced surfacing (breath) under a wall breaks ${n} cells too`);
  }
  {
    const { sim, p } = bare(); for (const [r, c] of [[7, 9], [7, 10], [6, 9], [8, 9], [6, 10], [8, 10]]) sim.grid[r][c] = 3;
    submerged(sim, p, 9.5 * CELL, 7.5 * CELL);
    S.step(sim, { space: true }); let n = 0; for (let k = 0; k < SW.rise + 3; k++) { S.step(sim, {}); n += evs(sim, 'bhWallBreak').length; }
    const tile = sim.grid[Math.floor(p.y / CELL)][Math.floor(p.x / CELL)];
    ok(p.bhSub === 0 && tile === 0 && n === 0 && [[7, 9], [7, 10], [6, 9], [8, 9]].every(([r, c]) => sim.grid[r][c] === 3), `pit: tile ${tile}, events ${n}`);
    const b = bare(); submerged(b.sim, b.p, 1.2 * CELL, 5 * CELL);
    S.step(b.sim, { space: true }); run(b.sim, SW.rise + 3);
    ok(b.p.x >= CELL + b.p.r - 0.5 && b.sim.grid[5][0] === 1 && b.sim.grid[4][0] === 1 && b.p.bhSub === 0, `border broken or crossed: x ${b.p.x}`);
    say('surfacing over a pit lands on floor and leaves the pit; surfacing beside the border leaves the border and stands inside it');
  }
}

console.log('== Bellow ==');
{
  const { sim, p } = bare(); p.x = 500; p.y = 300;
  const mkT = (type, dx, dy) => dummy(sim, type, 500 + dx, 300 + dy);
  const t1 = mkT('twin', 120, 0), t2 = mkT('drifter', -190, 0), t3 = mkT('charger', 0, 215), boss = mkT('warden', 0, -180);
  boss.hp = 3; const hp0 = [t1.hp, t2.hp, t3.hp];
  const wNear = [13, 7], wMid = [14, 7], wFar = [16, 7];  // centers (540,300): 40px; (580,300): 80px; (660,300): 160px
  sim.grid[7][13] = 2; sim.grid[7][14] = 2; sim.grid[7][16] = 2;
  const mine = { id: 970, x: 380, y: 420, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 999 }; sim.mines.push(mine);
  S.spawnShell(sim, { x: 500 - 150, y: 300 - 100, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 500 + 205, y: 300 + 60, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 500 + 60, y: 300 + 60, ang: 0, speed: 0.01, ric: 0, owner: 99, team: 'p' });
  const pre = sim.tanks.map((t) => [t.x, t.y]);
  S.step(sim, { secondary: true });
  ok(p.bhBel && evs(sim, 'behemothBellow').length === 1 && p.bhCdBel === BH.BELLOW.cd, 'right click did not start the Bellow');
  const frontAt = [];
  let stunned = {}, nShots = 0; const shotsBefore = sim.shells.length;
  for (let k = 1; k <= 160; k++) {
    S.step(sim, {});
    for (const e of evs(sim, 'behemothStun')) if (!(e.id in stunned)) stunned[e.id] = k;
    for (const e of evs(sim, 'fire')) if (e.team === 'e') nShots++;
    if (k === 15) frontAt.push(Object.keys(stunned).length);
  }
  ok(stunned[t1.id] !== undefined && stunned[t2.id] !== undefined && stunned[t3.id] === undefined, `stun reach: t1(120) ${stunned[t1.id]}, t2(190) ${stunned[t2.id]}, t3(215) ${stunned[t3.id]}`);
  ok(stunned[boss.id] !== undefined, 'the Warden was not stunned');
  ok(stunned[t1.id] < stunned[t2.id], 'the wave did not travel outward (near tank first)');
  ok(stunned[t2.id] >= 25 && stunned[t2.id] <= 31, `wave reached 190 px at tick ${stunned[t2.id]} (expected ~29 of ${BH.BELLOW.dur})`);
  ok(t1.hp === hp0[0] && t2.hp === hp0[1] && boss.hp === 3 && t1.alive && t2.alive, 'the Bellow damaged a tank');
  ok(!mine.alive, 'mine within 5 cells not detonated'); ok(sim.shells.every((s) => s.x > 600 || s.team === 'p'), 'shell within 5 cells survived');
  ok(sim.shells.some((s) => s.x > 600 && s.team === 'e') && sim.shells.some((s) => s.team === 'p'), 'far shell / own shell wrongly removed');
  ok(sim.grid[7][13] === 0 && sim.grid[7][14] === 2 && sim.grid[7][16] === 2, `breakables: 40px ${sim.grid[7][13]}, 80px ${sim.grid[7][14]}, 160px ${sim.grid[7][16]}`);
  say(`bellow: stunned tanks at 120 and 190 px (ticks ${stunned[t1.id]}, ${stunned[t2.id]}), not the one at 215 px; Warden stunned; no tank took damage; mine detonated, shell at 150 px shattered, shell at 205 px and own shell kept; breakable at 40 px broken, 80 and 160 px kept (cracked)`);
  // stun duration and behaviour: tanks that would otherwise move and shoot
  const s2 = bare(); const q = s2.p; q.x = 500; q.y = 300;
  const mv = S.addTank(s2.sim, 'charger', 500 + 150, 300, 'e'); mv.grace = 0; const tw = S.addTank(s2.sim, 'twin', 500, 300 + 150, 'e'); tw.grace = 0;
  const bs = S.addTank(s2.sim, 'warden', 500 - 150, 300, 'e'); bs.grace = 0;
  S.step(s2.sim, { secondary: true });
  const t0 = {}, freeAt = {}, pos = {}; let shots = 0, moved = 0;
  for (let k = 1; k <= 200; k++) {
    S.step(s2.sim, { mx: 0, my: 0 });
    for (const e of evs(s2.sim, 'behemothStun')) if (!(e.id in t0)) { t0[e.id] = k; pos[e.id] = [e.x, e.y]; }
    for (const t of [mv, tw, bs]) {
      if (t.id in t0 && !(t.id in freeAt)) {
        if (k < t0[t.id] + (t === bs ? BH.BELLOW.boss : BH.BELLOW.stun) - 1) { moved += Math.hypot(t.x - pos[t.id][0], t.y - pos[t.id][1]); }
        if (!t.frozen && !(t.id in freeAt)) freeAt[t.id] = k;
      }
    }
    for (const e of evs(s2.sim, 'fire')) if ((e.id === mv.id || e.id === tw.id) && e.team === 'e' && k < t0[e.id] + BH.BELLOW.stun - 1) shots++;
  }
  ok(moved < 0.01 && shots === 0, `stunned tanks moved ${moved.toFixed(2)} and fired ${shots} shell(s)`);
  const dur = (t) => freeAt[t.id] - t0[t.id];
  ok(dur(bs) === BH.BELLOW.boss && dur(mv) === BH.BELLOW.stun && dur(tw) === BH.BELLOW.stun, `stun lengths: boss ${dur(bs)}, charger ${dur(mv)}, twin ${dur(tw)} (expected ${BH.BELLOW.boss} / ${BH.BELLOW.stun})`);
  const after = Math.hypot(mv.x - pos[mv.id][0], mv.y - pos[mv.id][1]) + Math.hypot(tw.x - pos[tw.id][0], tw.y - pos[tw.id][1]) + Math.hypot(bs.x - pos[bs.id][0], bs.y - pos[bs.id][1]);
  ok(after > 20, 'tanks never resumed after the stun');
  ok(!mv.frozen && !tw.frozen && !bs.frozen, 'frozen flag left on after the stun');
  say(`stun: tanks did not move or fire while stunned; lengths boss ${dur(bs)} ticks (1 s), others ${dur(mv)} (2.5 s); all resumed (moved ${after.toFixed(0)} px afterwards), flags cleared`);
  // dummies that were already frozen stay frozen
  const s3 = bare(); const fz = dummy(s3.sim, 'sentry', 600, 300); S.step(s3.sim, { secondary: true }); run(s3.sim, 300); ok(fz.frozen, 'a pre-frozen tank was thawed by the stun');
  // cooldown, land-only
  const c = bare(); S.step(c.sim, { secondary: true }); run(c.sim, 40);
  const cd0 = c.p.bhCdBel; S.step(c.sim, { secondary: true }); ok(evs(c.sim, 'behemothBellow').length === 0, 'Bellow fired during the cooldown');
  run(c.sim, cd0 - 3); S.step(c.sim, { secondary: true }); ok(evs(c.sim, 'behemothBellow').length === 0, 'Bellow fired a few ticks early');
  run(c.sim, 3); S.step(c.sim, { secondary: true }); ok(evs(c.sim, 'behemothBellow').length === 1, 'Bellow not ready after 7 s');
  say(`bellow cooldown ${BH.BELLOW.cd} ticks (7 s): refused during it, ready right after`);
  const d = bare(); run(d.sim, 1, { space: true }); run(d.sim, SW.dive + 2); S.step(d.sim, { secondary: true });
  ok(!d.p.bhBel && d.p.bhCdBel === 0, 'Bellow worked while submerged');
}

console.log('== Expeditions ==');
{
  const arena = (o) => {
    const sim = E.create(0, Object.assign({ seed: 5, mode: 'director' }, o)), ex = sim.exp;
    sim.tanks = [sim.player]; sim.shells = []; sim.mines = []; sim.mortars = [];
    ex.barrels = []; ex.pickups = []; ex.sl = []; ex.gates = []; ex.carry = []; ex.pre = [];
    if (ex.shut) { for (const [cx, cy] of ex.shut.cells) sim.grid[cy][cx] = 0; ex.shut = null; }
    for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
    ex.floor = new Uint8Array(26 * 16); ex.proof = new Uint8Array(26 * 16); ex.beltOn = true; sim.status = 'play';
    return sim;
  };
  const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
  const setClock = (sim, g, u) => { sim.exp.clock = ((u - g.ph) % 300 + 300) % 300; };
  const form = (sim) => { const p = sim.player; p.x = 300; p.y = 5.5 * CELL; step(sim, 1, { formKey: 'behemoth' }); step(sim, 120); return p; };
  const shot = (sub) => {
    const sim = arena(), ex = sim.exp, p = form(sim);
    const g = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false); ex.gates = [g];
    ok(B.ready(p), 'Behemoth did not form in an Expedition');
    if (sub) { step(sim, 1, { space: true }); step(sim, SW.dive + 2); ok(p.bhSub === 2, 'did not submerge in the Expedition'); p.y = 5.5 * CELL; }
    setClock(sim, g, 290); step(sim, 70, sub ? { mx: 0, my: 0 } : {});
    return { sim, p };
  };
  const land = shot(false);
  ok(land.p.alive && land.p.form === 'behemoth' && land.p.bhPl === 4, `Lance Gate on land: plates ${land.p.bhPl}, form ${land.p.form}, alive ${land.p.alive}`);
  const sub = shot(true);
  ok(sub.p.alive && sub.p.form === 'behemoth' && sub.p.bhPl === 4, `Lance Gate while submerged: plates ${sub.p.bhPl}, form ${sub.p.form}`);
  const sub1 = shot(true); sub1.p.bhPl = 1;
  const g2 = sub1.sim.exp; // already fired once; check collapse on the next shot instead
  const c = (() => { const sim = arena(), ex = sim.exp, p = form(sim); p.bhPl = 1; const g = HZ.makeGate({ w: 'L', at: 5, th: 1, ph: 0 }, 5, () => false, false); ex.gates = [g]; setClock(sim, g, 290); step(sim, 70); return p; })();
  ok(c.alive && c.form === 'tank', 'a Lance Gate beam on the last plate killed the player instead of collapsing the form');
  // one plate per shot (not per tick)
  ok(land.p.bhPl === 4 && sub.p.bhPl === 4, 'more than one plate lost per beam');
  say(`Lance Gate: costs one plate on land (${land.p.bhPl} left) and while submerged (${sub.p.bhPl} left); on the last plate the form collapses, the player lives`);
  // belts and ice
  const belt = (submerge) => {
    const sim = arena(), ex = sim.exp, p = sim.player; p.x = 300; p.y = 300; step(sim, 1, { formKey: 'behemoth' }); step(sim, 120);
    if (submerge) { step(sim, 1, { space: true }); step(sim, SW.dive + 2); }
    ex.floor.fill(2); step(sim, 1); const x0 = p.x; step(sim, 60); return p.x - x0;
  };
  const dl = belt(false), ds = belt(true);
  ok(dl > 30 && Math.abs(ds) < 1, `conveyor: land moved ${dl.toFixed(1)}, submerged ${ds.toFixed(2)}`);
  const ice = (submerge, on) => {
    const sim = arena(), ex = sim.exp, p = sim.player; p.x = 200; p.y = 300; step(sim, 1, { formKey: 'behemoth' }); step(sim, 120);
    if (submerge) { step(sim, 1, { space: true }); step(sim, SW.dive + 2); }
    if (on) ex.floor.fill(1);
    const x0 = p.x; step(sim, 60, { mx: 1, my: 0 }); return p.x - x0;
  };
  const il = ice(false, true), ln = ice(false, false), is = ice(true, true), sn = ice(true, false);
  ok(il < ln * 0.7 && Math.abs(is - sn) < 0.5, `ice: land ${il.toFixed(1)} vs ${ln.toFixed(1)} on plain floor, submerged ${is.toFixed(1)} vs ${sn.toFixed(1)}`);
  say(`conveyor: moved ${dl.toFixed(0)}px on land, ${ds.toFixed(1)}px submerged; ice: 60 ticks of walking cover ${il.toFixed(0)}px on ice vs ${ln.toFixed(0)}px on floor, swimming ${is.toFixed(0)}px on ice vs ${sn.toFixed(0)}px`);
  // sliding wall: passed under, resolved away from on surfacing
  {
    const sim = arena(), ex = sim.exp, p = sim.player; p.x = 200; p.y = 300; step(sim, 1, { formKey: 'behemoth' }); step(sim, 120);
    ex.sl = [HZ.makeSlider({ cx: 8, cy: 7, ax: 'y', len: 0, per: 360, ph: 0 }, 0)];
    step(sim, 1, { space: true }); step(sim, SW.dive + 2); p.x = 200; p.y = 7.5 * CELL;
    step(sim, 70, { mx: 1, my: 0 });
    ok(p.x > 8 * CELL + 20, `the submerged Behemoth did not pass under the sliding wall (x ${p.x.toFixed(1)})`);
    const R = HZ.slideRect(ex.sl[0]); p.x = (R.x0 + R.x1) / 2; p.y = (R.y0 + R.y1) / 2; p.vx = p.vy = 0;
    step(sim, 1, { space: true }); step(sim, SW.rise + 3);
    ok(p.bhSub === 0 && !HZ.circleRect(HZ.slideRect(ex.sl[0]), p.x, p.y, p.r - 0.5) && sim.grid[Math.floor(p.y / CELL)][Math.floor(p.x / CELL)] === 0, `surfaced inside the slider (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
    say('sliding wall: swum under, and surfacing in it moves the Behemoth clear without breaking anything');
  }
  // a barrel in the footprint goes off without costing a plate
  {
    const sim = arena(), ex = sim.exp, p = sim.player; p.x = 200; p.y = 300; step(sim, 1, { formKey: 'behemoth' }); step(sim, 120);
    step(sim, 1, { space: true }); step(sim, SW.dive + 2); p.x = 400; p.y = 300;
    const bar = HZ.addBarrel(sim, 400, 316, 0); sim.grid[7][10] = 1;
    step(sim, 1, { space: true }); step(sim, SW.rise + 30);
    ok(!bar.alive && p.bhPl === BH.PLATES && p.form === 'behemoth' && p.alive, `barrel alive ${bar.alive}, plates ${p.bhPl}`);
    ok(sim.grid[7][10] === 0, 'wall under the barrel not broken');
    say(`barrel in the footprint went off on surfacing and cost no plate (plates ${p.bhPl}/${BH.PLATES})`);
  }
  // the border, a closed shutter and the boss face still stop the swim
  {
    const sim = arena(), ex = sim.exp, p = sim.player; p.x = 200; p.y = 300; step(sim, 1, { formKey: 'behemoth' }); step(sim, 120);
    for (let cy = 5; cy <= 8; cy++) sim.grid[cy][25] = 1;
    dummy(sim, 'sentry', 300, 500);
    ex.shut = { cells: [[25, 5], [25, 6], [25, 7], [25, 8]], side: 'R', state: 'closed', t: 0 };
    step(sim, 1, { space: true }); step(sim, SW.dive + 2); p.x = 900; p.y = 260;
    step(sim, 120, { mx: 1, my: 0 });
    ok(p.x < 25 * CELL && ex.ri === 0, `swam through a closed exit (x ${p.x.toFixed(1)}, room ${ex.ri})`);
    say(`closed shutter in the border blocks the submerged Behemoth (x ${p.x.toFixed(1)} < ${25 * CELL})`);
    const bs = arena(); bs.exp.boss = HZ.bossInit(0); for (let cy = 1; cy < 15; cy++) for (let cx = 20; cx < 25; cx++) bs.grid[cy][cx] = 1;
    const q = bs.player; q.x = 200; q.y = 300; step(bs, 1, { formKey: 'behemoth' }); step(bs, 120); step(bs, 1, { space: true }); step(bs, SW.dive + 2); q.x = 600; q.y = 300;
    step(bs, 200, { mx: 1, my: 0 });
    ok(q.x < 20 * CELL, `swam into the boss face (x ${q.x.toFixed(1)})`);
    q.x = 20 * CELL - q.r + 1; step(bs, 1, { space: true }); step(bs, SW.rise + 3);
    ok(q.bhSub === 0 && [1, 7, 14].every((r) => bs.grid[r][20] === 1 && bs.grid[r][22] === 1), 'surfacing at the boss face broke it');
    say(`boss face: the swim stops at x=${q.x.toFixed(0)} (< ${20 * CELL}); surfacing against it breaks nothing`);
  }
  // pits in Expeditions
  const pit = arena(); pit.grid[7][5] = 3; pit.player.x = 100; pit.player.y = 300; step(pit, 1, { formKey: 'behemoth' }); step(pit, 120);
  step(pit, 100, { mx: 1, my: 0 }); ok(pit.player.x < 5 * CELL, 'a pit did not stop the walking Behemoth');
}

console.log('== Mode exclusivity ==');
{
  const sim = S.create(0, { seed: 3 }); sim.tanks.length = 1; sim.shells = [];
  const p = sim.player, x0 = p.x, y0 = p.y, all = [];
  for (let k = 0; k < 80; k++) { S.step(sim, { formKey: k % 2 ? 'behemoth' : 'lumen', space: true, secondary: true, shift: true, fire: k > 5, ax: 700, ay: 500 }); all.push(...sim.events.map((e) => e.type)); }
  ok(p.form === 'tank' && p.bhT === 0 && !p.bhBeam && p.bhSub === 0 && !p.bhBel && p.x === x0 && p.y === y0, 'Behemoth inputs worked in Campaign');
  ok(!all.some((t) => t.startsWith('behemoth')), 'Campaign emitted Behemoth events');
  const co = S.create(0, { seed: 3, players: 2 }); co.mode = 'director';
  for (let k = 0; k < 80; k++) S.step(co, { formKey: 'behemoth', space: true, secondary: true });
  ok(co.player.form === 'tank' && co.player.bhT === 0, 'B worked in co-op');
  const sv = S.create(0, { seed: 3, survival: { arena: 0, seed: 3 } });
  for (let k = 0; k < 80; k++) S.step(sv, { formKey: 'behemoth', space: true, secondary: true });
  ok(sv.player.form === 'tank' && sv.player.bhT === 0, 'B worked in Survival');
  say('campaign, co-op and survival: B and every Behemoth input ignored (form=tank, no Behemoth events, position unchanged)');
}

console.log("== Behemoth: scripted player, 90 simulated seconds per mission (Director's Cut) ==");
let cleared = 0; const notCleared = [];
for (let i = 0; i < RY.LEVELS.length; i++) {
  const before = failures, label = `M${String(i + 1).padStart(2, '0')}`;
  const sim = S.create(i, { seed: 3000 + i, mode: 'director' }), rng = S.mulberry32(900 + i), p = sim.player;
  let st = { mx: 0, my: 0 }, aimT = 0, aim = { x: 520, y: 320 }, bad = 0, tail = 0, beams = 0, collapses = 0;
  const used = {};
  const t0 = Date.now();
  try {
    for (let k = 0; k < 90 * 60; k++) {
      let near1 = null, nd = 1e9;
      for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near1 = t; } }
      if (k % 40 === 0) {
        if (near1 && rng() < 0.7) { const a = Math.atan2(near1.y - p.y, near1.x - p.x); st.mx = Math.round(Math.cos(a)); st.my = Math.round(Math.sin(a)); }
        else { st.mx = Math.floor(rng() * 3) - 1; st.my = Math.floor(rng() * 3) - 1; }
      }
      if (--aimT <= 0) {
        aimT = 10 + ((rng() * 20) | 0);
        aim = near1 && rng() < 0.9 ? { x: near1.x, y: near1.y } : { x: rng() * sim.W, y: rng() * sim.H };
      }
      const hold = (k % 160) < 120;
      const inp = { mx: st.mx, my: st.my, ax: aim.x, ay: aim.y, fire: hold, mine: rng() < 0.01, formKey: p.form !== 'behemoth' && p.bhLock <= 0 && p.bhT === 0 ? 'behemoth' : null, space: rng() < 0.02, secondary: rng() < 0.03, shift: rng() < 0.03 };
      S.step(sim, inp);
      for (const e of sim.events) used[e.type] = (used[e.type] || 0) + 1;
      const fin = Number.isFinite;
      for (const t of sim.tanks) if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret) || (t.alive && (t.x < 0 || t.y < 0 || t.x > sim.W || t.y > sim.H))) throw new Error(`${label}: bad tank ${t.type}`);
      for (const s of sim.shells) if (!fin(s.x) || !fin(s.y) || !fin(s.vx) || !fin(s.vy)) throw new Error(`${label}: bad shell`);
      if (!fin(p.bhEn) || !fin(p.x) || !fin(p.y) || !fin(p.bhX) || !fin(p.bhBreath) || (p.bhBeam && !fin(p.bhBeam.x1 + p.bhBeam.y1))) throw new Error(`${label}: non-finite player state`);
      if (p.alive && !p.bhSub) {
        const cx = Math.floor(p.x / 40), cy = Math.floor(p.y / 40), v = (cx < 1 || cy < 1 || cx > 24 || cy > 14) ? 1 : sim.grid[cy][cx];
        if (v === 1 || v === 2 || (v === 3 && !p.hover)) bad++;
      }
      if (p.bhEn < -1e-9 || p.bhEn > 100 + 1e-9 || p.bhBreath < -1e-9 || p.bhBreath > SW.breath + 1e-9 || p.bhPl < 0 || p.bhPl > 5) throw new Error(`${label}: gauge out of range`);
      if (sim.events.some((e) => e.type === 'behemothBeamStart')) beams++;
      if (sim.events.some((e) => e.type === 'behemothCollapse')) collapses++;
      if (sim.status !== 'play' && ++tail > 120) break;
    }
  } catch (e) { fail(`${label} exception: ${e.stack || e}`); }
  ok(bad === 0, `${label}: player on a wall cell / off the floor on ${bad} steps`);
  const left = sim.tanks.filter((t) => t.team === 'e' && t.alive).length;
  if (sim.status === 'won') cleared++; else notCleared.push(`${label} (${sim.status}, ${left} left)`);
  console.log(`${label} ${RY.LEVELS[i].name.padEnd(22)} status=${sim.status.padEnd(4)} tick=${String(sim.tick).padStart(4)} left=${left} beams=${beams} dives=${used.behemothDive || 0} breaches=${used.behemothBreach || 0} bellows=${used.behemothBellow || 0} stuns=${used.behemothStun || 0} plates=${used.behemothPlate || 0} collapses=${collapses} offFloor=${bad} ${Date.now() - t0}ms ${failures === before ? 'ok' : 'FAIL'}`);
}
console.log(`Behemoth scripted player cleared ${cleared} / ${RY.LEVELS.length}` + (notCleared.length ? `; not cleared: ${notCleared.join(', ')}` : ''));
ok(cleared >= Math.ceil(RY.LEVELS.length * 0.85), `scripted Behemoth player cleared only ${cleared} / ${RY.LEVELS.length}`);

console.log(failures ? `\nBEHEMOTH FAILED (${failures} failures of ${checks} checks)` : `\nBEHEMOTH PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
