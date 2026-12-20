import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console, Math });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'wyrm', 'form_lumen', 'form_wyrm']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, WY = RY.WY, DC = RY.DC, W = RY.Wyrm, TT = RY.CFG.TILE;
let failures = 0, checks = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); };
const say = (m) => console.log(m);
const near = (a, b, tol) => Math.abs(a - b) <= tol;

function dbare(x, y) {
  const sim = S.create(0, { seed: 3, mode: 'director' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = []; sim.mortars = [];
  for (let cy = 1; cy < 15; cy++) for (let cx = 1; cx < 25; cx++) sim.grid[cy][cx] = 0;
  sim.player.x = x || 300; sim.player.y = y || 300;
  S.addTank(sim, 'sentry', 1000, 600, 'e').frozen = true;
  return sim;
}
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const dummy = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; return t; };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const tally = (sim, n, inp, type) => { let c = 0; for (let k = 0; k < n; k++) { S.step(sim, inp || {}); c += evs(sim, type).length; } return c; };
const wyrm = (sim) => {
  S.step(sim, { formKey: 'wyrm' });
  for (let k = 0; k < 120 && !W.ready(sim.player); k++) S.step(sim, {});
  ok(W.ready(sim.player), 'Wyrm never became ready');
  return sim.player;
};
const shell = (sim, x, y, speed, ang) => S.spawnShell(sim, { x, y, ang: ang || 0, speed: speed == null ? 0.2 : speed, ric: 0, owner: 99, team: 'e' });
const mine = (sim, x, y) => { const m = { id: sim.nextId++, x, y, owner: 99, team: 'e', age: -1e6, alive: true, nextBeep: 1e9 }; sim.mines.push(m); return m; };
const cellAt = (sim, x, y) => sim.grid[Math.floor(y / 40)][Math.floor(x / 40)];
const tap = (sim, inp) => S.step(sim, Object.assign({ space: true, spaceHeld: true }, inp));
const clearIf = (p) => { p.iframes = 0; };
// steer the head through waypoints; returns ticks used
function go(sim, pts, extra) {
  const p = sim.player; let used = 0;
  for (const [tx, ty] of pts) {
    for (let k = 0; k < 220 && Math.hypot(tx - p.x, ty - p.y) > 4; k++, used++) {
      const dx = tx - p.x, dy = ty - p.y;
      S.step(sim, Object.assign({ mx: Math.abs(dx) > 3 ? Math.sign(dx) : 0, my: Math.abs(dy) > 3 ? Math.sign(dy) : 0 }, extra));
    }
  }
  return used;
}

console.log('== Wyrm: transformation ==');
{
  const sim = dbare(), p = sim.player;
  shell(sim, 700, 500, 3); shell(sim, 360, 300, 0.2); shell(sim, 900, 120, 0.2);
  const r0 = p.r;
  S.step(sim, { formKey: 'wyrm' });
  ok(p.form === 'wyrm' && p.wxT > 0 && p.wxT < WY.XF_DUR, 'H did not start the transformation');
  const x0 = sim.shells[0].x;
  run(sim, 20);
  const moved = sim.shells[0].x - x0;
  ok(moved >= 12 && moved <= 24, `slow motion off: shell moved ${moved.toFixed(1)} in 20 ticks`);
  const seg = p.seg; S.damageTank(sim, p, 5, 'shell');
  ok(p.alive && p.seg === seg && p.form === 'wyrm', 'not invulnerable during the animation');
  let ring = 0;
  for (let k = 0; k < 120 && !W.ready(p); k++) { S.step(sim, {}); ring += evs(sim, 'wyrmRing').length; }
  ok(W.ready(p) && ring === 1, `transformation never completed or ring events=${ring}`);
  ok(sim.shells.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > DC.RING_R), 'shell inside the shock ring survived');
  ok(sim.shells.some((s) => s.x > 800), 'far shell removed');
  ok(p.r === r0 && p.seg === WY.SEGS && p.segs.length === WY.SEGS, 'radius changed or body not 8 segments');
  const dur = sim.tick;
  say(`transform: H -> wyrm, invulnerable during animation, slow-mo moved ${moved.toFixed(1)}px/20 ticks, ring events=${ring} (clears shells within ${DC.RING_R}px = 3 cells), ready after ${dur} ticks (${(dur / 60).toFixed(2)} s), radius ${p.r} == tank ${r0}`);
  S.step(sim, { formKey: 'wyrm' });
  ok(p.form === 'tank', 'H did not fold back');
  const hp = p.hp; S.damageTank(sim, p, 5); ok(p.alive && p.hp === hp, 'not invulnerable during fold-back');
  let n = 0; while (p.wxT > 0 && n < 100) { S.step(sim, {}); n++; }
  ok(p.wxT === 0 && n < 40, `fold back took ${n} ticks`);
  say(`fold-back: ${n} ticks, back to tank`);
}

console.log('== Wyrm: F/G/H cross-morph ==');
{
  const sim = dbare(), p = sim.player, seen = [];
  const settle = () => { for (let k = 0; k < 150; k++) S.step(sim, {}); };
  const press = (key) => { S.step(sim, { formKey: key }); for (const e of sim.events) if (/Morph$/.test(e.type) || e.type === 'wyrmXf') seen.push(e.type); settle(); };
  const isWy = () => p.form === 'wyrm' && W.ready(p), isCo = () => S.active(sim, p), isLu = () => p.form === 'lumen' && RY.Lumen.ready(p);
  press('colossus'); ok(isCo(), 'F: tank -> Colossus');
  press('wyrm'); ok(isWy(), 'H: Colossus -> Wyrm');
  press('lumen'); ok(isLu(), 'G: Wyrm -> Lumen');
  press('colossus'); ok(isCo(), 'F: Lumen -> Colossus');
  press('lumen'); ok(isLu(), 'G: Colossus -> Lumen');
  press('wyrm'); ok(isWy(), 'H: Lumen -> Wyrm');
  press('colossus'); ok(isCo(), 'F: Wyrm -> Colossus');
  press('colossus'); ok(p.form === 'tank' && !S.active(sim, p), 'F: Colossus -> tank');
  ok(p.alive && p.wxT === 0 && !p.whip && !p.bur, 'stale Wyrm state after the morph chain');
  say(`cross-morph: tank->Colossus->Wyrm->Lumen->Colossus->Lumen->Wyrm->Colossus->tank, all six F/G/H directions, morph events=${seen.length}`);
}

console.log('== Wyrm: body follows the head ==');
{
  const sim = dbare(500, 300), p = wyrm(sim);
  go(sim, [[700, 300], [700, 400], [560, 400]]);
  const pts = p.path.concat([{ x: p.x, y: p.y }]);
  const distToPath = (q) => { let b = 1e9; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], c = pts[i], vx = c.x - a.x, vy = c.y - a.y, l2 = vx * vx + vy * vy || 1; const u = Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / l2)); b = Math.min(b, Math.hypot(q.x - a.x - vx * u, q.y - a.y - vy * u)); } return b; };
  let maxOff = 0, maxSp = 0;
  p.segs.forEach((g, i) => { maxOff = Math.max(maxOff, distToPath(g)); });
  const arcs = p.segs.map((g, i) => (i === 0 ? Math.hypot(g.x - p.x, g.y - p.y) : Math.hypot(g.x - p.segs[i - 1].x, g.y - p.segs[i - 1].y)));
  const straight = arcs.filter((d) => d > WY.SP - 1.5).length;
  ok(maxOff < 1.5, `body segment ${maxOff.toFixed(2)} px off the head's path`);
  ok(arcs.every((d) => d <= WY.SP + 0.5 && d > WY.SP * 0.6), `segment spacing out of range: ${arcs.map((d) => d.toFixed(1)).join(',')}`);
  ok(straight >= 3, 'no straight stretch with full spacing');
  // single straight run: spacing is exactly WY.SP along the line
  const s2 = dbare(700, 300), q = wyrm(s2);
  go(s2, [[300, 300]]);
  const lens = q.segs.map((g) => Math.hypot(g.x - q.x, g.y - q.y));
  ok(lens.every((d, i) => near(d, (i + 1) * WY.SP, 1.2)), `straight spacing ${lens.map((d) => d.toFixed(1)).join(',')}`);
  say(`body: 8 segments follow the head's path within ${maxOff.toFixed(2)} px; straight-run distances ${lens.map((d) => d.toFixed(0)).join(',')} (spacing ${WY.SP})`);
}

console.log('== Wyrm: segments, regrow, collapse ==');
{
  const sim = dbare(), p = wyrm(sim);
  S.damageTank(sim, p, 1, 'shell');
  ok(p.seg === 7 && p.alive && p.form === 'wyrm', 'a hit did not remove exactly the last segment');
  ok(evs(sim, 'wyrmSeg').length === 1, 'no segment-lost event');
  ok(p.iframes > 0, 'no brief invulnerability after a hit');
  clearIf(p); S.damageTank(sim, p, 1, 'shell'); ok(p.seg === 6, 'second hit did not remove a segment');
  let t = 0; while (p.seg < 7 && t < 400) { S.step(sim, {}); t++; }
  ok(p.seg === 7 && near(t, WY.REGROW, 2), `regrow took ${t} ticks (want ${WY.REGROW})`);
  t = 0; while (p.seg < 8 && t < 400) { S.step(sim, {}); t++; }
  ok(p.seg === 8 && near(t, WY.REGROW, 2), `second regrow took ${t} ticks`);
  const s2 = dbare(), q = wyrm(s2);
  clearIf(q); S.damageTank(s2, q, 1, 'shell'); clearIf(q); S.damageTank(s2, q, 1, 'shell');
  ok(q.seg === 6, 'setup: two segments');
  const v = dummy(s2, 'sentry', q.x, q.y);
  run(s2, 1);
  ok(!v.alive && q.seg === 7, `kill did not regrow a segment immediately (seg ${q.seg})`);
  say(`segments: hit removes the last (8->7), regrow ${t === 0 ? '' : ''}in ${WY.REGROW} ticks (3 s), a kill regrows one at once`);
}
{
  const sim = dbare(), p = wyrm(sim);
  p.seg = 0;
  clearIf(p);
  const x = p.x, y = p.y;
  S.damageTank(sim, p, 1, 'shell');
  ok(p.alive && p.form === 'tank' && p.x === x && p.y === y, 'collapse killed the player or moved it');
  ok(evs(sim, 'wyrmCollapse').length === 1, 'no collapse event');
  ok(p.iframes === WY.IFRAMES && p.wlock === WY.LOCK, `iframes ${p.iframes} lockout ${p.wlock}`);
  const hp = p.hp; S.damageTank(sim, p, 1, 'shell'); ok(p.alive && p.hp === hp, 'not invulnerable after collapse');
  run(sim, 100);
  S.step(sim, { formKey: 'wyrm' });
  ok(p.form === 'tank' && evs(sim, 'wyrmDeny').length === 1, 'H worked during the lockout');
  run(sim, WY.LOCK - 101 - 100 + 100);
  const left = p.wlock;
  S.step(sim, { formKey: 'wyrm' });
  ok(p.form === 'wyrm' || left > 0, 'H still locked after 6 s');
  ok(p.form === 'wyrm', `lockout did not end (left ${left})`);
  say(`collapse: head-only + hit -> tank, player alive, ${WY.IFRAMES} ticks (1.5 s) invulnerable, ${WY.LOCK} ticks (6 s) lockout; H denied during it, works after`);
}

console.log('== Wyrm: contact ==');
{
  const sim = dbare(600, 300), p = wyrm(sim);
  go(sim, [[500, 300]]);
  const g = p.segs[3], v = dummy(sim, 'sentry', g.x, g.y);
  run(sim, 2);
  ok(!v.alive && evs(sim, 'tankDestroyed').length >= 0, 'tank touching the body survived');
  const s2 = dbare(), q = wyrm(s2);
  const w = dummy(s2, 'warden', q.segs[4].x, q.segs[4].y); w.hp = w.maxHp = 10;
  run(s2, 90);
  const dmg = 10 - w.hp;
  ok(w.alive && dmg === 3, `Warden took ${dmg} in 90 ticks of contact (want 3: 1 per 0.5 s)`);
  say(`contact: tank on the body crushed; Warden took ${dmg} damage in 90 ticks (1 per ${WY.CONTACT_BOSS} ticks)`);
}

// closed loop used by the Constrict tests: 70 px square centered on a grid cell centre
const LOOP_C = [660, 340], H = 35;
function loopAround(sim, extra, h) {
  const p = sim.player, [cx, cy] = LOOP_C, hh = h || H;
  go(sim, [[cx - hh, cy - hh]]);
  let n = 0;
  for (const [tx, ty] of [[cx + hh, cy - hh], [cx + hh, cy + hh], [cx - hh, cy + hh], [cx - hh, cy - hh - 14]]) {
    for (let k = 0; k < 120 && !n && Math.hypot(tx - p.x, ty - p.y) > 4; k++) {
      S.step(sim, Object.assign({ mx: Math.abs(tx - p.x) > 3 ? Math.sign(tx - p.x) : 0, my: Math.abs(ty - p.y) > 3 ? Math.sign(ty - p.y) : 0 }, extra));
      n += evs(sim, 'wyrmConstrict').length;
    }
  }
  sim.closePass = p.pass;
  return n;
}
console.log('== Wyrm: Constrict ==');
{
  const sim = dbare(520, 305), p = wyrm(sim);
  const [cx, cy] = LOOP_C;
  const inT = dummy(sim, 'sentry', cx, cy), outT = dummy(sim, 'sentry', cx + 140, cy + 100);
  const inShell = shell(sim, cx + 6, cy - 4, 0.05), outShell = shell(sim, cx + 160, cy - 100, 0.05);
  const inMine = mine(sim, cx - 8, cy + 6), outMine = mine(sim, cx + 170, cy + 100);
  sim.grid[Math.floor(cy / 40)][Math.floor(cx / 40)] = TT.BREAK;
  const closes = loopAround(sim, {});
  ok(closes === 1, `expected exactly one Constrict, got ${closes}`);
  ok(!inT.alive && outT.alive, `inside tank alive=${inT.alive}, outside tank alive=${outT.alive}`);
  ok(!inShell.alive && outShell.alive, 'shell inside the loop survived or the outside one died');
  ok(!inMine.alive && outMine.alive, 'mine inside the loop survived or the outside one went');
  ok(cellAt(sim, cx, cy) === TT.FLOOR, 'breakable wall inside the loop survived');
  ok(sim.closePass === WY.PASS, `pass-through window not opened (${sim.closePass})`);
  say(`constrict: loop of ~${4 * 2 * H} px closed once; tank, shell, mine and breakable wall inside destroyed, outside tank/shell/mine spared`);
  const s5 = dbare(520, 305), r5 = wyrm(s5);
  clearIf(r5); S.damageTank(s5, r5, 1, 'shell'); run(s5, 3);
  const k5 = dummy(s5, 'sentry', LOOP_C[0], LOOP_C[1]);
  ok(loopAround(s5, {}, 30) === 1 && !k5.alive && r5.seg === 8, `Constrict kill did not regrow (seg ${r5.seg}, alive ${k5.alive})`);
  say('constrict: a kill by the loop regrows a lost segment at once');

  // pass-through window: crossing the body again within 1 s does nothing
  const s2 = dbare(520, 305), q = wyrm(s2);
  loopAround(s2, {});
  const left = s2.closePass;
  let during = 0, k = 0;
  const target = [[cx + 30, cy - 50], [cx + 60, cy + 20]];
  for (const [tx, ty] of target) for (let j = 0; j < 30 && Math.hypot(tx - q.x, ty - q.y) > 4 && q.pass > 0; j++, k++) { S.step(s2, { mx: Math.sign(tx - q.x) * (Math.abs(tx - q.x) > 3), my: Math.sign(ty - q.y) * (Math.abs(ty - q.y) > 3) }); during += evs(s2, 'wyrmConstrict').length; }
  ok(during === 0 && left === WY.PASS, `a loop closed inside the pass-through window (${during}), left ${left}`);
  run(s2, q.pass + 2);
  ok(q.pass === 0, 'pass window never expired');
  const again = loopAround(s2, {});
  ok(again >= 1, `Constrict did not work again after the window (${again})`);
  say(`pass-through: ${WY.PASS} ticks (1 s) after a close no new loop can form (${during} did); a second loop closed afterwards (${again})`);

  // the Warden takes 2
  const s3 = dbare(520, 305), r = wyrm(s3);
  const w = dummy(s3, 'warden', cx, cy); w.hp = w.maxHp = 10;
  loopAround(s3, {});
  ok(w.alive && w.hp === 8, `Warden hp ${w.hp} after Constrict (want 8)`);
  say(`constrict vs Warden: hp 10 -> ${w.hp} (2 damage, not killed)`);

  // hint line is available while approaching
  const s4 = dbare(520, 305), a = wyrm(s4);
  go(s4, [[cx - H, cy - H], [cx + H, cy - H], [cx + H, cy + H], [cx - H, cy + H], [cx - H, cy - 5]]);
  ok(W.loopTarget(a) !== null, 'no closing-point hint near a possible loop');
}

console.log('== Wyrm: Burrow ==');
{
  const sim = dbare(), p = wyrm(sim);
  tap(sim);
  ok(p.bur && evs(sim, 'wyrmDive').length === 1, 'Space did not dive');
  const seg = p.seg;
  shell(sim, p.x, p.y, 0);
  sim.mines.push({ id: sim.nextId++, x: p.x, y: p.y, owner: 99, team: 'e', age: RY.CFG.MINE.fuse - 2, alive: true, nextBeep: 1e9 });
  const dm = dummy(sim, 'sentry', p.x + 20, p.y); void dm;
  run(sim, 5);
  ok(p.bur && p.seg === seg && p.form === 'wyrm' && p.alive, `burrowed Wyrm was hurt (seg ${p.seg})`);
  ok(sim.mines.length === 0, 'mine under the burrowed Wyrm did not blow');
  say('burrow: shell and mine blast on top of the burrowed Wyrm did nothing');
}
{
  const sim = dbare(), p = wyrm(sim);
  const row = Math.floor(p.y / 40);
  for (let c = 9; c <= 10; c++) sim.grid[row][c] = TT.WALL;
  sim.grid[row][11] = TT.PIT; sim.grid[row][12] = TT.PIT;
  const blocked = dbare(), bp = wyrm(blocked);
  for (let c = 9; c <= 10; c++) blocked.grid[row][c] = TT.WALL;
  run(blocked, 160, { mx: 1 });
  ok(bp.x < 9 * 40, `normal Wyrm passed the wall (x ${bp.x.toFixed(0)})`);
  let inWall = false, inPit = false;
  tap(sim, { mx: 1 });
  for (let k = 0; k < 100 && p.x < 560; k++) {
    S.step(sim, { mx: 1 });
    const t = cellAt(sim, p.x, p.y);
    if (t === TT.WALL) inWall = true; if (t === TT.PIT) inPit = true;
  }
  ok(inWall && inPit && p.bur, `burrow did not pass under wall/pit (wall ${inWall}, pit ${inPit})`);
  run(sim, 40, { mx: 1 });
  tap(sim);
  ok(!p.bur && cellAt(sim, p.x, p.y) === TT.FLOOR, `surfaced on tile ${cellAt(sim, p.x, p.y)}`);
  say(`burrow: passes under the wall and pit (inWall=${inWall}, inPit=${inPit}), the unburrowed Wyrm stops at x=${bp.x.toFixed(0)}; surfaced on floor`);
}
{
  const sa = dbare(300, 300), pa = wyrm(sa), sb = dbare(300, 300), pb = wyrm(sb);
  run(sa, 20, { mx: 1 }); tap(sb, { mx: 1 }); run(sb, 19, { mx: 1 });
  const ax = pa.x, bx = pb.x;
  run(sa, 30, { mx: 1 }); run(sb, 30, { mx: 1 });
  const ra = (pb.x - bx) / (pa.x - ax);
  ok(ra > 1.36 && ra < 1.44, `burrow speed ratio ${ra.toFixed(3)} (want 1.4)`);
  const sim = dbare(), p = wyrm(sim);
  tap(sim);
  let t = 1, why = null; while (p.bur && t < 400) { S.step(sim, {}); t++; for (const e of sim.events) if (e.type === 'wyrmErupt') why = e.why; }
  ok(!p.bur && near(t, WY.BURROW.breath, 3) && why === 'breath', `breath ran out after ${t} ticks (${why})`);
  const b0 = p.breath; ok(b0 <= 1, 'breath not empty');
  run(sim, 5, { spaceHeld: true });
  ok(!p.bur, 'held Space re-dived at once with an empty gauge');
  ok(tally(sim, 3, { space: true, spaceHeld: true }, 'wyrmDive') === 0 && !p.bur, 'a tap with an empty gauge dived');
  run(sim, 90, {}); ok(near(p.breath, WY.BURROW.breath / 2, 12), `breath ${p.breath.toFixed(0)} after 1.5 s (want ~half)`);
  run(sim, 100, {}); ok(p.breath === WY.BURROW.breath, `breath ${p.breath} after 3 s (want full ${WY.BURROW.breath})`);
  say(`burrow: speed x${ra.toFixed(2)} vs surface; breath lasts ${t} ticks (${(t / 60).toFixed(1)} s), forced surfacing, refills in ~${WY.BURROW.refill} ticks (3 s)`);
  // forced surfacing inside a wall block resolves to floor
  const s2 = dbare(), q = wyrm(s2), row = Math.floor(q.y / 40), c0 = Math.floor(q.x / 40) + 1;
  for (let r = row - 2; r <= row + 2; r++) for (let c = c0; c <= c0 + 4; c++) s2.grid[r][c] = TT.WALL;
  tap(s2);
  run(s2, 25, { mx: 1 });
  ok(cellAt(s2, q.x, q.y) === TT.WALL, `setup: head not inside the wall block (tile ${cellAt(s2, q.x, q.y)})`);
  run(s2, 260);
  ok(!q.bur && cellAt(s2, q.x, q.y) === TT.FLOOR && q.alive, 'forced surfacing inside rock did not land on floor');
  say('burrow: running out of breath inside a rock block resolves the head to the nearest floor');
}

console.log('== Wyrm: Space toggles the burrow ==');
{
  const sim = dbare(), p = wyrm(sim);
  tap(sim);
  ok(p.bur, 'one tap did not burrow');
  run(sim, 120);
  ok(p.bur && p.breath > 0, 'burrow ended with Space released');
  ok(tally(sim, 1, { formKey: 'lumen' }, 'lumenXf') === 0 && p.form === 'wyrm' && p.bur, 'a form key worked while burrowed');
  const ru = tally(sim, 1, { space: true, spaceHeld: true }, 'wyrmErupt');
  ok(!p.bur && ru === 1, 'the second tap did not surface with one eruption');
  ok(tally(sim, 3, { space: true, spaceHeld: true }, 'wyrmDive') === 0 && !p.bur, 'a tap during the re-dive cooldown burrowed');
  run(sim, WY.BURROW.redive + 5);
  tap(sim); ok(p.bur, 'the next tap after the cooldown did not burrow');
  say('toggle: one tap burrows and stays burrowed with Space released, forms are refused while burrowed, the second tap surfaces with one eruption, a tap during the cooldown does nothing');
}
{
  const sim = dbare(), p = wyrm(sim);
  let dives = 0, erupts = 0, whys = [];
  const st = (inp) => { S.step(sim, inp); dives += evs(sim, 'wyrmDive').length; for (const e of evs(sim, 'wyrmErupt')) { erupts++; whys.push(e.why); } };
  st({ space: true, spaceHeld: true });
  for (let k = 0; k < 119; k++) st({ spaceHeld: true });
  ok(dives === 1 && erupts === 0 && p.bur, `holding Space for 2 s toggled ${dives} dives, ${erupts} surfacings`);
  for (let k = 0; k < 400 && erupts === 0; k++) st({ spaceHeld: true });
  ok(!p.bur && dives === 1 && erupts === 1 && whys[0] === 'breath', `held through the breath: dives ${dives}, erupts ${erupts} (${whys})`);
  const b = p.breath;
  tap(sim);
  ok(!p.bur && p.breath >= b, 'a tap right after a forced surfacing burrowed with an empty gauge');
  run(sim, 400);
  tap(sim); ok(p.bur, 'could not burrow after the breath refilled');
  say('toggle: holding Space for 2 s makes exactly one toggle; held through the breath it surfaces once (breath) and does not re-dive; a tap with an empty gauge does nothing');
}
{
  const s2 = dbare(), q = wyrm(s2), row = Math.floor(q.y / 40), c0 = Math.floor(q.x / 40) + 1;
  for (let r = row - 2; r <= row + 2; r++) for (let c = c0; c <= c0 + 4; c++) s2.grid[r][c] = TT.WALL;
  tap(s2); run(s2, 25, { mx: 1 });
  ok(cellAt(s2, q.x, q.y) === TT.WALL && q.bur, 'setup: not burrowed inside the rock');
  RY.Wyrm.exit(s2, q, 'lumen');
  ok(!q.bur && cellAt(s2, q.x, q.y) === TT.FLOOR, 'leaving the form while burrowed in rock did not land on floor');
  say('toggle: leaving the form while burrowed under rock lands on floor');
}

console.log('== Wyrm: eruption ==');
{
  const sim = dbare(), p = wyrm(sim);
  const a = dummy(sim, 'sentry', p.x + 55, p.y), b = dummy(sim, 'sentry', p.x, p.y - 100), c = dummy(sim, 'sentry', p.x - 120, p.y);
  const m1 = mine(sim, p.x - 40, p.y + 40), m2 = mine(sim, p.x + 110, p.y + 60);
  const row = Math.floor(p.y / 40), col = Math.floor((p.x + 50) / 40);
  sim.grid[row + 1][col] = TT.BREAK; sim.grid[row + 1][col + 4] = TT.BREAK;
  tap(sim); run(sim, 10);
  tap(sim);
  const px = p.x, py = p.y;
  const e = evs(sim, 'wyrmErupt')[0];
  ok(e && e.radius === WY.ERUPT.r && near(WY.ERUPT.r, 72, 0.1), 'no eruption event');
  ok(!a.alive && b.alive && c.alive, `eruption kills: near ${!a.alive}, 100px ${!b.alive}, 120px ${!c.alive}`);
  ok(!m1.alive && m2.alive, 'mine blast radius wrong');
  ok(sim.grid[row + 1][col] === TT.FLOOR && sim.grid[row + 1][col + 4] === TT.BREAK, 'eruption wall break radius wrong');
  say(`eruption: radius ${WY.ERUPT.r} px (1.8 cells) kills a tank at 55 px, spares 100/120 px, breaks the near wall, not the far one (head at ${px.toFixed(0)},${py.toFixed(0)})`);
}

console.log('== Wyrm: Tail Whip ==');
{
  const sim = dbare(), p = wyrm(sim);
  const hullAim = { ax: p.x + 200, ay: p.y };
  const near1 = dummy(sim, 'sentry', p.x - 100, p.y + 20), near2 = dummy(sim, 'sentry', p.x + 90, p.y - 40), far = dummy(sim, 'sentry', p.x + 150, p.y);
  const warden = dummy(sim, 'warden', p.x, p.y - 100); warden.hp = warden.maxHp = 10;
  const sIn = shell(sim, p.x + 30, p.y + 100, 0.05), sOut = shell(sim, p.x + 200, p.y + 100, 0.05);
  const m = mine(sim, p.x + 5, p.y + 85); m.age = 0;
  const m0 = { x: m.x, y: m.y };
  S.step(sim, Object.assign({ primary: true }, hullAim));
  ok(evs(sim, 'wyrmWhip').length === 1 && p.whip, 'click did not start the whip');
  let steps = 1; while (p.whip && steps < 60) { S.step(sim, {}); steps++; }
  ok(steps >= WY.WHIP.dur && steps <= WY.WHIP.dur + 1, `whip lasted ${steps} ticks (want ${WY.WHIP.dur} = 0.35 s)`);
  ok(!near1.alive && !near2.alive && far.alive, `whip kills near=${!near1.alive},${!near2.alive} far(150px)=${!far.alive}`);
  ok(warden.alive && warden.hp === 9, `Warden hp ${warden.hp} (want 9)`);
  ok(!sIn.alive && sOut.alive, 'whip shell clearing wrong');
  ok(m.fling && Math.hypot(m.x - m0.x, m.y - m0.y) > 20, 'mine not flung');
  let boom = 0, t = 0; for (; t < 120 && !boom; t++) { S.step(sim, {}); if (evs(sim, 'explosion').length) boom = t + 1; }
  ok(boom > 0 && boom <= WY.WHIP.fuse + 2, `flung mine detonated after ${boom} ticks`);
  const cd = p.cdWhip;
  S.step(sim, Object.assign({ primary: true }, hullAim));
  ok(!p.whip && cd > 0, 'whip not on cooldown');
  run(sim, cd + 1);
  S.step(sim, Object.assign({ primary: true }, hullAim));
  ok(p.whip, 'whip did not come back after the cooldown');
  say(`tail whip: ${steps} ticks (0.35 s), kills within ${WY.WHIP.r} px (2 tanks) and spares one at 150 px, Warden -1, shell in range cleared, mine flung and blew ${boom} ticks later, cooldown ${WY.WHIP.cd} ticks (3 s)`);
}

console.log('== Wyrm: Sinkhole ==');
{
  const sim = dbare(300, 300), p = wyrm(sim);
  const H0 = { x: 420, y: 300 };
  const tk = dummy(sim, 'sentry', H0.x + 70, H0.y), tk2 = dummy(sim, 'sentry', H0.x - 40, H0.y + 60), out = dummy(sim, 'sentry', H0.x + 140, H0.y);
  const warden = dummy(sim, 'warden', H0.x, H0.y - 80); warden.hp = warden.maxHp = 10;
  const sh = shell(sim, H0.x + 60, H0.y + 30, 0.05), mi = mine(sim, H0.x - 70, H0.y - 20);
  const d0 = Math.hypot(tk.x - H0.x, tk.y - H0.y), wd0 = Math.hypot(warden.x - H0.x, warden.y - H0.y);
  S.step(sim, { secondary: true, ax: H0.x, ay: H0.y });
  ok(sim.holes.length === 1, 'no sinkhole opened');
  run(sim, 10);
  const d1 = Math.hypot(tk.x - H0.x, tk.y - H0.y);
  ok(d1 < d0 - 5, `tank not dragged (${d0.toFixed(0)} -> ${d1.toFixed(0)})`);
  let swallowed = 0, closed = 0; const px = p.x, py = p.y;
  for (let k = 0; k < WY.HOLE.dur + 5; k++) { S.step(sim, {}); swallowed += evs(sim, 'wyrmSwallow').length; closed += evs(sim, 'wyrmHoleClose').length; }
  ok(!tk.alive && !tk2.alive && out.alive, `swallow: ${!tk.alive}, ${!tk2.alive}; outside survived ${out.alive}`);
  ok(!sh.alive && !mi.alive, 'shell/mine not swallowed');
  ok(warden.alive && warden.hp < 10 && warden.hp >= 6, `Warden hp ${warden.hp}`);
  ok(Math.hypot(warden.x - H0.x, warden.y - H0.y) < wd0 - 20, 'Warden not dragged');
  ok(closed === 1 && sim.holes.length === 0, 'sinkhole did not close after 3 s');
  ok(p.alive && p.seg === 8 && p.x === px && p.y === py, 'player was affected by the sinkhole');
  say(`sinkhole: drags (tank ${d0.toFixed(0)} -> ${d1.toFixed(0)} px in 10 ticks), swallowed 2 tanks + shell + mine (${swallowed} swallow events), Warden dragged and left alive at hp ${warden.hp}/10, closed after ${WY.HOLE.dur} ticks (3 s)`);
  ok(p.cdHole > 0, 'no cooldown'); S.step(sim, { secondary: true, ax: H0.x, ay: H0.y }); ok(sim.holes.length === 0, 'sinkhole re-opened on cooldown');
  run(sim, p.cdHole + 1); S.step(sim, { secondary: true, ax: H0.x, ay: H0.y }); ok(sim.holes.length === 1, 'sinkhole did not come back after the cooldown');
}

console.log('== Campaign and co-op ignore the Wyrm ==');
{
  const all = [];
  const camp = S.create(0, { seed: 3 }); camp.tanks.length = 1; camp.shells = [];
  const co = S.create(0, { seed: 3, players: 2 }); co.tanks.length = 1; co.shells = [];
  const co2 = S.create(0, { seed: 3, players: 2, mode: 'director' }); co2.tanks.length = 1; co2.shells = [];
  for (const [name, sim] of [['campaign', camp], ['co-op', co], ['co-op director', co2]]) {
    const p = sim.player, x0 = p.x, y0 = p.y;
    for (let k = 0; k < 80; k++) { S.step(sim, { formKey: k % 2 ? 'wyrm' : 'lumen', spaceHeld: true, primary: k % 20 === 0, secondary: k % 30 === 0, space: true, shift: true, fire: k > 5, ax: 700, ay: 500 }, { formKey: 'wyrm', spaceHeld: true }); all.push(...sim.events.map((e) => e.type)); }
    ok(sim.players.every((q) => q.form === 'tank' && !q.bur && !q.wxT), `${name}: a player left tank form`);
    ok(sim.holes.length === 0, `${name}: Wyrm world objects appeared`);
    if (name === 'campaign') ok(p.x === x0 && p.y === y0, 'campaign player moved by dig');
  }
  ok(!all.some((t) => t.startsWith('wyrm')), 'campaign or co-op emitted Wyrm events');
  say('campaign / co-op: H, Space-dig, whip and sinkhole inputs ignored (every player stays a tank, no wyrm events)');
}

console.log("== Wyrm: scripted player, 90 simulated seconds per mission (Director's Cut) ==");
let cleared = 0; const notCleared = [];
for (let i = 0; i < RY.LEVELS.length; i++) {
  const before = failures, label = `M${String(i + 1).padStart(2, '0')}`;
  const sim = S.create(i, { seed: 3000 + i, mode: 'director' }), rng = S.mulberry32(700 + i), p = sim.player;
  let bad = 0, tail = 0, loops = 0, dives = 0, erupts = 0, collapses = 0, whips = 0, holes = 0, crush = 0, ang = rng() * 6.28, turn = 0.07, aimT = 0, aim = { x: 500, y: 300 }, digT = 0;
  const t0 = Date.now(), fin = Number.isFinite;
  try {
    for (let k = 0; k < 90 * 60; k++) {
      if (k % 45 === 0) turn = (rng() < 0.5 ? -1 : 1) * (0.05 + rng() * 0.09);
      ang += turn;
      let tgt = null, nd = 1e9;
      for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; tgt = t; } }
      if (tgt && (k % 300) < 120) ang = Math.atan2(tgt.y - p.y, tgt.x - p.x) + 0.6 * Math.sin(k / 9);
      if (--aimT <= 0) { aimT = 10 + ((rng() * 25) | 0); aim = tgt && rng() < 0.85 ? { x: tgt.x, y: tgt.y } : { x: rng() * sim.W, y: rng() * sim.H }; }
      let tapNow = false; if (--digT <= 0) { tapNow = rng() < 0.6; digT = 20 + ((rng() * 90) | 0); }
      const inp = { mx: Math.round(Math.cos(ang) * 1.4), my: Math.round(Math.sin(ang) * 1.4), ax: aim.x, ay: aim.y, fire: true, primary: rng() < 0.05, secondary: rng() < 0.05, spaceHeld: tapNow, space: tapNow, mine: rng() < 0.01, formKey: (p.form !== 'wyrm' && p.wlock <= 0 && p.wxT === 0 && k < 20 || (p.form === 'tank' && p.wlock <= 0 && p.wxT === 0)) ? 'wyrm' : null };
      S.step(sim, inp);
      for (const e of sim.events) {
        if (e.type === 'wyrmConstrict') loops++; else if (e.type === 'wyrmDive') dives++; else if (e.type === 'wyrmErupt') erupts++;
        else if (e.type === 'wyrmCollapse') collapses++; else if (e.type === 'wyrmWhip') whips++;
        else if (e.type === 'wyrmHole') holes++; else if (e.type === 'wyrmCrush') crush++;
      }
      for (const t of sim.tanks) if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret) || (t.alive && (t.x < 0 || t.y < 0 || t.x > sim.W || t.y > sim.H))) throw new Error(`${label}: bad tank ${t.type} ${t.x} ${t.y}`);
      for (const s of sim.shells) if (!fin(s.x) || !fin(s.y) || !fin(s.vx) || !fin(s.vy)) throw new Error(`${label}: bad shell`);
      for (const h of sim.holes) if (!fin(h.x + h.y)) throw new Error(`${label}: bad hole`);
      if (!fin(p.breath) || !fin(p.x) || !fin(p.y) || !fin(p.wx) || p.seg < 0 || p.seg > WY.SEGS || p.breath < -1e-9 || p.breath > WY.BURROW.breath + 1e-9) throw new Error(`${label}: bad player state seg=${p.seg} breath=${p.breath}`);
      for (const g of p.segs) if (!fin(g.x) || !fin(g.y) || !fin(g.ang)) throw new Error(`${label}: non-finite segment`);
      if (p.alive && !p.bur) {
        const cx = Math.floor(p.x / 40), cy = Math.floor(p.y / 40), v = (cx < 1 || cy < 1 || cx > 24 || cy > 14) ? 1 : sim.grid[cy][cx];
        if (v !== 0) bad++;
      }
      if (sim.status !== 'play' && ++tail > 120) break;
    }
  } catch (e) { fail(`${label} exception: ${e.stack || e}`); }
  ok(bad === 0, `${label}: head off the free floor on ${bad} steps`);
  const left = sim.tanks.filter((t) => t.team === 'e' && t.alive).length;
  if (sim.status === 'won') cleared++; else notCleared.push(`${label} (${sim.status}, ${left} left)`);
  console.log(`${label} ${RY.LEVELS[i].name.padEnd(22)} status=${sim.status.padEnd(4)} tick=${String(sim.tick).padStart(4)} left=${left} loops=${loops} dives=${dives} erupts=${erupts} whips=${whips} holes=${holes} crushes=${crush} collapses=${collapses} offFloor=${bad} ${Date.now() - t0}ms ${failures === before ? 'ok' : 'FAIL'}`);
}
console.log(`Wyrm scripted player cleared ${cleared} / ${RY.LEVELS.length}` + (notCleared.length ? `; not cleared: ${notCleared.join(', ')}` : ''));
ok(cleared >= Math.floor(RY.LEVELS.length * 20 / 24), `scripted Wyrm player cleared only ${cleared} / ${RY.LEVELS.length}`);

console.log('== Wyrm: full 90 s stress, enemies respawned so every mission runs to the end ==');
{
  let bad = 0, respawns = 0, collapses = 0, loops = 0, ticks = 0;
  const kinds = ['sentry', 'drifter', 'charger', 'lobber', 'sapper', 'twin', 'mirror', 'bulwark', 'warden'];
  for (let i = 0; i < RY.LEVELS.length; i++) {
    const sim = S.create(i, { seed: 5000 + i, mode: 'director' }), rng = S.mulberry32(300 + i), p = sim.player;
    let ang = 0, digT = 0;
    try {
      for (let k = 0; k < 90 * 60; k++) {
        if (k % 50 === 0 && sim.tanks.filter((t) => t.team === 'e' && t.alive).length < 4) {
          const q = S.addTank(sim, kinds[(rng() * kinds.length) | 0], 100 + rng() * 800, 100 + rng() * 480, 'e'); q.grace = 0; respawns++;
          if (!S.nearestFree) continue;
          const f = S.nearestFree(sim, q.x, q.y); q.x = f.x; q.y = f.y;
        }
        if (sim.status !== 'play') sim.status = 'play';
        if (!p.alive) { p.alive = true; p.hp = 1; }
        if (k % 40 === 0) ang += (rng() - 0.5) * 3;
        let tapNow = false; if (--digT <= 0) { tapNow = rng() < 0.6; digT = 20 + ((rng() * 80) | 0); }
        const inp = { mx: Math.round(Math.cos(ang) * 1.4), my: Math.round(Math.sin(ang) * 1.4), ax: p.x + Math.cos(ang * 3) * 250, ay: p.y + Math.sin(ang * 3) * 250, fire: k % 90 < 20, primary: rng() < 0.03, secondary: rng() < 0.03, spaceHeld: tapNow, space: tapNow, formKey: (p.form === 'tank' && p.wlock <= 0 && p.wxT === 0) ? 'wyrm' : null };
        S.step(sim, inp); ticks++;
        for (const e of sim.events) { if (e.type === 'wyrmCollapse') collapses++; else if (e.type === 'wyrmConstrict') loops++; }
        if (!Number.isFinite(p.x + p.y + p.breath)) throw new Error('non-finite player');
        for (const t of sim.tanks) if (!Number.isFinite(t.x + t.y)) throw new Error('non-finite tank ' + t.type);
        if (p.alive && p.form === 'wyrm' && !p.bur) {
          const cx = Math.floor(p.x / 40), cy = Math.floor(p.y / 40);
          if (cx < 1 || cy < 1 || cx > 24 || cy > 14 || sim.grid[cy][cx] !== 0) bad++;
        }
      }
    } catch (e) { fail(`stress M${i + 1} exception: ${e.stack || e}`); }
  }
  ok(bad === 0, `stress: Wyrm head off free floor on ${bad} steps`);
  say(`stress: ${RY.LEVELS.length} missions x 90 s (${ticks} ticks), no exceptions or NaN, ${respawns} enemies respawned, ${loops} loops, ${collapses} collapses, head off-floor steps ${bad}`);
}

console.log(failures ? `\nWYRM FAILED (${failures} failures of ${checks} checks)` : `\nWYRM PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
