// The Sailback's rules (js/boss_sailback.js): armour and weak points, the attacks with their telegraphs, roars, walking,
// the death and the Director's Cut forms. It lives as the boss of Tidewater Basin, so every rig is that expedition's boss room;
// the expedition's own barriers, hazards, bot and co-op are in test/exp_tidewater.mjs.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, B = RY.Sailback, SB = RY.SB, C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL;
let failures = 0, checks = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); return !!c; };
const say = (m) => console.log(m);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const EXPS = RY.Rooms.EXPEDITIONS, ei = EXPS.findIndex((d) => d.id === 'tidewater');

// ---------- helpers ----------
const step = (sim, n, inp) => { for (let k = 0; k < (n || 1); k++) E.update(sim, inp || {}); };
// the creature's events reach the expedition as expTidewaterSb*
const evName = (type) => (type.startsWith('sb') ? SB.EV + type.slice(2) : type);
const evs = (sim, type) => sim.events.filter((e) => e.type === evName(type));
const until = (sim, cond, max, inp) => { for (let k = 1; k <= max; k++) { E.update(sim, typeof inp === 'function' ? inp(k) : inp || {}); if (cond(sim, k)) return k; } return -1; };
// the boss room with the creature parked: it never starts an attack or walks unless the test asks for it
function mk(o) {
  o = o || {};
  const sim = E.create(ei, { seed: o.seed || 7, mode: o.mode });
  E.loadRoom(sim, 4, 'restart');
  const b = sim.exp.boss, sb = b.sb, p = sim.player;
  sim.exp.bossWake = 0; b.state = 'fight';
  sb.state = 'walk'; sb.st = 0; sb.cool = 1e9; sb.big = 0;
  sb.x = o.bx != null ? o.bx : 600; sb.y = o.by != null ? o.by : 300; sb.a = o.ba != null ? o.ba : 0;
  sb.G = B.worldGeom(sb, 0);
  p.x = o.px != null ? o.px : 100; p.y = o.py != null ? o.py : 300;
  sim.invulnerable = o.inv !== false;
  if (o.phase) setPhase(sim, o.phase);
  if (!o.pillars) for (let cy = 1; cy <= 14; cy++) for (let cx = 1; cx <= 24; cx++) sim.grid[cy][cx] = TT.FLOOR;
  sim.sb = sb;
  sim.events.length = 0;
  return sim;
}
function setPhase(sim, ph) { const b = sim.exp.boss; b.phase = ph; b.sb.phase = ph; b.hp = b.bars[ph - 1]; b.sb.hp = b.bars.slice(ph - 1).reduce((a, v) => a + v, 0); }
const clear = (sim, x0, y0, x1, y1) => { for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) sim.grid[cy][cx] = TT.FLOOR; };
const foe = (sim, x, y) => { const t = S.addTank(sim, 'player', x, y, 'p'); t.frozen = true; return t; };
const shot = (sim, x, y, ang, team) => S.spawnShell(sim, { x, y, ang, speed: 4.8, ric: 1, owner: sim.player.id, team: team || 'p' });
const refresh = (sim) => { sim.sb.G = B.worldGeom(sim.sb, sim.tick); return sim.sb.G; };
const mid = (q) => [q.reduce((a, p) => a + p[0], 0) / q.length, q.reduce((a, p) => a + p[1], 0) / q.length];
const hpOf = (sim) => sim.sb.hp;

// ============================================================
say('== armour and weak points ==');
{
  const sim = mk(), sb = sim.sb, G = refresh(sim);
  ok(sb.max === 36 && sb.hp === 36 && sb.phase === 1, `campaign health 36 (got ${sb.max})`);
  ok(mk({ mode: 'director', seed: 2 }).sb.max === 108, 'Director\'s Cut health is 3x');
  // hide: a shell from the south into the belly
  const c = G.chain[4];
  const s = shot(sim, c.x, c.y + c.r + 14, -Math.PI / 2);
  step(sim, 6);
  ok(hpOf(sim) === 36, `hide hit does 0 (hp ${hpOf(sim)})`);
  ok(s.deflected >= 1, `hide hit deflects the shell (deflections ${s.deflected})`);
  let tinks = 0; sim.events.length = 0; shot(sim, c.x, c.y + c.r + 14, -Math.PI / 2); for (let k = 0; k < 6; k++) { E.update(sim, {}); tinks += evs(sim, 'sbTink').length; }
  ok(tinks >= 1, 'a hide hit emits sbTink');
  // sail: a shell dropped onto a pleat
  step(sim, 1); refresh(sim);
  const sh = shot(sim, mid(sim.sb.G.sail[6])[0], mid(sim.sb.G.sail[6])[1] - 3, -Math.PI / 2);
  step(sim, 1);
  ok(hpOf(sim) === 35, `sail hit does 1 (hp ${hpOf(sim)})`);
  ok(!sh.alive, 'the shell is used up on the sail');
  ok(sb.tornN >= 1, 'a pleat tears');
}
{
  // mouth: 3 only while open (the beam's late charge, the spit's rear-up)
  const sim = mk({ bx: 700, ba: Math.PI }), sb = sim.sb;
  let G = refresh(sim);
  shot(sim, G.mouth.x - 3, G.mouth.y - 2, 0);
  step(sim, 2);
  ok(hpOf(sim) === 36, `closed mouth takes nothing (hp ${hpOf(sim)})`);
  sb.state = 'walk'; B.begin(sim, sb, 'beam');
  step(sim, 42);
  ok(!B.mouthOpen(sb), 'mouth still shut early in the charge');
  step(sim, 18);
  ok(B.mouthOpen(sb), 'mouth open late in the charge');
  G = refresh(sim);
  shot(sim, G.mouth.x - 4, G.mouth.y, 0);
  step(sim, 1);
  ok(hpOf(sim) === 33, `open mouth takes 3 (hp ${hpOf(sim)})`);
  ok(sb.mouthHits === 1, 'mouth hit counted');
  const s2 = mk({ bx: 700, ba: Math.PI }), sb2 = s2.sb;
  B.begin(s2, sb2, 'spit');
  step(s2, SB.SPIT.open - 2);
  ok(!B.mouthOpen(sb2), 'spit: shut early in the rear-up');
  step(s2, 4);
  ok(B.mouthOpen(sb2), `spit: open from tick ${SB.SPIT.open} of the rear-up`);
  const G2 = refresh(s2); shot(s2, G2.mouth.x - 4, G2.mouth.y, 0); step(s2, 1);
  ok(hpOf(s2) === 33, `spit: the open mouth takes 3 (hp ${hpOf(s2)})`);
}
{
  // three mouth hits stagger, cancel the beam, double damage for 3 s (Director's Cut health keeps the barriers out of the way)
  const sim = mk({ bx: 700, ba: Math.PI, mode: 'director' }), sb = sim.sb, H0 = sb.max;
  B.begin(sim, sb, 'beam');
  step(sim, 58);
  const hit = () => { const G = sb.G; shot(sim, G.mouth.x - 4, G.mouth.y, 0); step(sim, 3); };
  hit(); hit();
  ok(sb.state === 'atk', 'two mouth hits do not stagger');
  hit();
  ok(sb.state === 'stagger' && sb.atk === null && sb.beam === null, `the third mouth hit staggers and cancels the beam (state ${sb.state})`);
  ok(hpOf(sim) === H0 - 9, `three mouth hits = 9 damage (hp ${hpOf(sim)})`);
  let beams = 0; for (let k = 0; k < 100; k++) { E.update(sim, {}); beams += evs(sim, 'sbBeam').length; }
  ok(beams === 0 && sb.beam === null, 'no beam after the stagger');
  ok(sb.state === 'stagger', 'still staggered after 100 ticks');
  const G = sb.G, c = G.chain[4], before = hpOf(sim);
  shot(sim, c.x, c.y + c.r + 14, -Math.PI / 2); step(sim, 6);
  ok(before - hpOf(sim) === 1, `staggered: a hide hit does 1 (got ${before - hpOf(sim)})`);
  const b2 = hpOf(sim), q = mid(sb.G.sail[5]);
  shot(sim, q[0], q[1] - 3, -Math.PI / 2); step(sim, 3);
  ok(b2 - hpOf(sim) === 2, `staggered: a sail hit does 2 (got ${b2 - hpOf(sim)})`);
  const b3 = hpOf(sim); hit();
  ok(b3 - hpOf(sim) === 6, `staggered: a mouth hit does 6 (got ${b3 - hpOf(sim)})`);
  const left = until(sim, (s) => s.sb.state !== 'stagger', 400);
  ok(left > 0, `stagger ends (${left})`);
  ok(sb.state === 'walk' || sb.state === 'atk', 'back to fighting');
  const b4 = hpOf(sim), c4 = refresh(sim).chain[4];
  shot(sim, c4.x, c4.y + c4.r + 14, -Math.PI / 2); step(sim, 2);
  ok(hpOf(sim) === b4, 'after the stagger the hide is armour again');
}
{
  const sim = mk({ bx: 700, ba: Math.PI }), sb = sim.sb;
  B.startStagger(sim, sb);
  const n = until(sim, (s) => s.sb.state !== 'stagger', 400);
  ok(near(n, 180, 2), `stagger lasts 3 s (${n} ticks)`);
}
{
  // an armed mine under it goes off and does 3
  const sim = mk({ bx: 600, ba: Math.PI }), sb = sim.sb;
  sim.mines.push({ id: 900, x: sb.x + 5, y: sb.y + 5, owner: sim.player.id, team: 'p', age: 100, alive: true, nextBeep: 9999 });
  step(sim, 3);
  ok(hpOf(sim) === 33, `a mine under it does 3 (hp ${hpOf(sim)})`);
}

// ============================================================
say('== attacks: telegraph, then the effect where it was drawn ==');
{
  // stomp: a foot-fall every half cycle, ring of 72
  const sim = mk({ bx: 760, ba: Math.PI, px: 100, py: 300 }), sb = sim.sb;
  const falls = [];
  for (let k = 0; k < 400; k++) { E.update(sim, {}); for (const e of evs(sim, 'sbFoot')) falls.push({ t: sim.tick, x: e.x, y: e.y, r: e.r, side: e.side }); }
  ok(falls.length >= 6, `it walks and stomps (${falls.length} footfalls)`);
  ok(falls.every((f) => f.r === 72), 'ring radius is 72 (1.8 tiles)');
  const gaps = falls.slice(1).map((f, i) => f.t - falls[i].t);
  ok(gaps.every((g) => near(g, 48, 3)), `a foot is lifted 0.8 s before it lands (gaps ${gaps.join(',')})`);
  ok(falls.some((f, i) => i && f.side !== falls[i - 1].side), 'feet alternate');
  // effect at the telegraphed place: replay and put tanks at the first foot's spot
  const f0 = falls[0], t0 = sim.tick - 400, out = Math.atan2(f0.y - 300, 0) >= 0 ? 1 : -1;
  const sim2 = mk({ bx: 760, ba: Math.PI, px: 100, py: 300 });
  const inn = foe(sim2, f0.x, f0.y + out * 40), outside = foe(sim2, f0.x, f0.y + out * 118);
  sim2.invulnerable = false;
  let ringHits = 0, sh = null;
  const tf = f0.t - t0;
  for (let k = 0; k < tf + SB.RING_GROW + 2; k++) {
    if (k === tf - 2) { sh = shot(sim2, f0.x + 56, f0.y, Math.PI); sh.team = 'e'; }
    E.update(sim2, {}); ringHits += evs(sim2, 'sbRingHit').length;
  }
  ok(!inn.alive && ringHits >= 1, `a tank inside the ring dies (ring hits ${ringHits})`);
  ok(outside.alive, 'a tank just outside the ring is unharmed');
  ok(!sh.alive || sh.vx > 0, 'a shell meeting the ring is knocked outward or destroyed');
}
{
  // club sweep
  const sim = mk({ bx: 600, ba: 0, px: 560, py: 420 }), sb = sim.sb;
  sim.invulnerable = false;
  clear(sim, 3, 3, 22, 12);
  B.begin(sim, sb, 'club');
  const A = sb.atk, C0 = SB.CLUB;
  ok(A.path.length === 15 && A.side === 1, `club telegraphs its arc (${A.path.length} samples, side ${A.side})`);
  const mp = A.path[11], dx = mp.x - sb.x, dy = mp.y - sb.y, d = Math.hypot(dx, dy);
  const inT = foe(sim, mp.x, mp.y), outT = foe(sim, sb.x + dx / d * (d + 95), sb.y + dy / d * (d + 95));
  const cx = Math.floor(A.path[8].x / CELL), cy = Math.floor(A.path[8].y / CELL);
  sim.grid[cy][cx] = TT.BREAK;
  const ev0 = S.spawnShell(sim, { x: A.path[14].x, y: A.path[14].y, ang: 0, speed: 0.3, ric: 0, owner: sim.player.id, team: 'e' });
  let aliveAtWind = null, swungAt = -1, hit = 0;
  for (let k = 1; k <= C0.wind + C0.swing + 4; k++) {
    E.update(sim, {});
    if (k === C0.wind) aliveAtWind = inT.alive;
    if (evs(sim, 'sbClubSwing').length) swungAt = k;
    hit += evs(sim, 'sbClubHit').length + evs(sim, 'sbBodyHit').length;
  }
  ok(aliveAtWind === true, 'nothing happens during the 1.1 s wind-up');
  ok(swungAt === C0.wind + 1, `the swing starts when the wind-up ends (tick ${swungAt})`);
  ok(!inT.alive && hit >= 1, 'a tank in the telegraphed arc is hit');
  ok(outT.alive, 'a tank outside the arc is not');
  ok(!ev0.alive, 'the club destroys a shell in its way');
  ok(sim.grid[cy][cx] === TT.FLOOR, 'the club breaks a breakable block');
  ok(C0.wind / 60 >= 0.8 && C0.wind / 60 <= 1.2, 'club telegraph is 0.8-1.2 s');
}
{
  // bone spit: 5 shards (7 in phase 3), slow, cancellable
  for (const ph of [1, 3]) {
    const sim = mk({ bx: 700, ba: Math.PI, px: 100, py: 300, phase: ph }), sb = sim.sb;
    B.begin(sim, sb, 'spit');
    let spitAt = -1;
    for (let k = 1; k <= 80; k++) { E.update(sim, {}); if (evs(sim, 'sbSpit').length) { spitAt = k; break; } }
    ok(spitAt === SB.SPIT.wind, `phase ${ph}: spit after a ${SB.SPIT.wind / 60} s rear-up (tick ${spitAt})`);
    const shards = sim.shells.filter((s) => s.bone);
    ok(shards.length === (ph === 3 ? 7 : 5), `phase ${ph}: ${shards.length} shards`);
    ok(shards.every((s) => Math.hypot(s.vx, s.vy) < 3), 'shards are slow');
    if (ph === 1) {
      const s0 = shards[2], a = Math.atan2(s0.vy, s0.vx);
      const mine = shot(sim, s0.x + Math.cos(a) * 70, s0.y + Math.sin(a) * 70, a + Math.PI);
      let cancel = 0; for (let k = 0; k < 30; k++) { E.update(sim, {}); cancel += evs(sim, 'cancel').length; }
      ok(cancel >= 1 && !mine.alive && sim.shells.filter((q) => q.bone).length === 4, 'a player shell cancels a shard');
    }
  }
  const sim = mk({ bx: 700, ba: Math.PI, px: 100, py: 300 });
  B.begin(sim, sim.sb, 'spit'); step(sim, SB.SPIT.wind + 1);
  const shards = sim.shells.filter((s) => s.bone);
  ok(shards.length === 5 && shards.every((s) => s.owner === SB.ID), 'shards belong to the boss');
  step(sim, 30);
  ok(sim.shells.filter((s) => s.bone).length === 5, 'shards of one fan do not cancel each other');
}

// ----- the beam -----
function beamRig(phase) {
  const sim = mk({ bx: 780, ba: Math.PI, px: 100, py: 300, phase });
  clear(sim, 3, 3, 22, 12);
  for (let cy = 6; cy <= 8; cy++) for (let cx = 11; cx <= 12; cx++) sim.grid[cy][cx] = TT.WALL;
  sim.grid[7][14] = TT.BREAK;
  const exposed = foe(sim, 625, 300), covered = foe(sim, 410, 300);
  sim.invulnerable = false;
  return { sim, exposed, covered };
}
{
  const { sim, exposed, covered } = beamRig(1), sb = sim.sb, Bm = SB.BEAM;
  B.begin(sim, sb, 'beam');
  let firstBeam = -1, aliveAtCharge = true;
  for (let k = 1; k <= Bm.charge + 4; k++) {
    E.update(sim, {});
    if (k === Bm.charge) aliveAtCharge = exposed.alive && sim.grid[7][14] === TT.BREAK;
    if (sb.beam && firstBeam < 0) firstBeam = k;
  }
  ok(aliveAtCharge, 'during the 1.3 s charge nothing is hurt yet');
  ok(firstBeam === Bm.charge + 1, `beam fires after the charge (tick ${firstBeam})`);
  ok(Bm.charge / 60 >= 0.8 && Bm.charge / 60 <= 1.4, 'beam telegraph about 1.3 s');
  ok(sb.lit > 0.9 && sb.glow > 0.9, 'sail lit and throat glowing before the shot');
  step(sim, 6);
  ok(!exposed.alive, 'the beam kills a tank in the open');
  ok(sim.grid[7][14] === TT.FLOOR, 'the beam destroys a breakable block');
  ok(covered.alive, 'a tank behind a solid pillar survives');
  ok(sim.grid[7][11] === TT.WALL, 'solid pillars stay');
  ok(sb.beam && sb.beam.len < 330, `the beam stops at the pillar (len ${sb.beam && sb.beam.len.toFixed(0)})`);
  const sh = S.spawnShell(sim, { x: 560, y: 300, ang: 0, speed: 0.3, ric: 0, owner: sim.player.id, team: 'p' });
  step(sim, 2); ok(!sh.alive, 'the beam destroys shells');
  ok(Math.abs(sb.beam.a - Math.PI) < 0.3, 'the beam leaves the mouth along the head');
  ok(Math.hypot(sb.beam.x - sb.G.mouth.x, sb.beam.y - sb.G.mouth.y) < 2, 'the beam starts at the mouth');
}
for (const ph of [1, 2, 3]) {
  const sim = mk({ bx: 780, ba: Math.PI, px: 100, py: 300, phase: ph }), sb = sim.sb, Bm = SB.BEAM;
  clear(sim, 3, 3, 22, 12);
  B.begin(sim, sb, 'beam');
  let a0 = null, a1 = null;
  for (let k = 1; k <= Bm.charge + Bm.fire + 2; k++) { E.update(sim, {}); if (sb.beam) { if (a0 == null) a0 = sb.beam.a; a1 = sb.beam.a; } }
  const sweep = Math.abs(a1 - a0), want = ph === 3 ? Math.PI / 2 : Math.PI / 3;
  ok(near(sweep, want * (1 - 1 / Bm.fire), 0.06), `phase ${ph}: sweep ${(sweep * 180 / Math.PI).toFixed(1)} deg (want ${(want * 180 / Math.PI).toFixed(0)})`);
}
{
  // dive and breach
  const sim = mk({ bx: 760, ba: Math.PI, px: 200, py: 300, phase: 3 }), sb = sim.sb;
  clear(sim, 3, 3, 22, 12);
  sim.invulnerable = false;
  const p = sim.player; p.iframes = 1e9;
  B.begin(sim, sb, 'dive');
  step(sim, 70);
  ok(sb.untouch && sb.sink > 0.99, 'under the floor');
  const hp0 = hpOf(sim);
  const sh = shot(sim, sb.x, sb.y, 0); step(sim, 2);
  B.hurt(sim, sb, 3, 'ability');
  const st = E.strikeAt(sim, sb.x, sb.y, 60, 'blast');
  ok(hpOf(sim) === hp0 && sh.alive && !st, 'untouchable while under (shells pass, abilities do nothing)');
  const rip = until(sim, (s) => evs(s, 'sbRipple').length > 0, 300);
  ok(rip > 0, 'a warning ripple appears');
  const rev = sim.events.find((e) => e.type === evName('sbRipple')), tx = rev.x, ty = rev.y;
  ok(rev.r === 80, 'warning ring is 2 tiles');
  const ang = Math.atan2(sim.player.y - ty, sim.player.x - tx), nx = -Math.sin(ang), ny = Math.cos(ang);
  const inT = foe(sim, tx + nx * 30, ty + ny * 30), outT = foe(sim, tx + nx * 140, ty + ny * 140);
  const bcx = Math.floor((tx - nx * 40) / CELL), bcy = Math.floor((ty - ny * 40) / CELL);
  const wasFloor = sim.grid[bcy][bcx] === TT.FLOOR; if (wasFloor) sim.grid[bcy][bcx] = TT.BREAK;
  inT.iframes = 0;
  const t0 = sim.tick; let breachAt = -1, aliveBefore = true;
  for (let k = 1; k <= 120; k++) { E.update(sim, {}); if (evs(sim, 'sbBreach').length) { breachAt = sim.tick - t0; break; } if (!inT.alive) aliveBefore = false; }
  ok(breachAt === SB.DIVE.ripple, `the ring warns for 1 s (${breachAt} ticks)`);
  ok(aliveBefore, 'nobody is hurt during the warning');
  ok(!inT.alive, 'a tank inside the ring is destroyed by the breach');
  ok(outT.alive, 'a tank outside the ring is not');
  ok(!wasFloor || sim.grid[bcy][bcx] !== TT.BREAK, 'the breach breaks breakables in the ring');
  const end = until(sim, (s) => s.sb.state === 'walk', 200);
  ok(end > 0 && !sb.untouch, 'it surfaces and walks again');
  const hp1 = hpOf(sim);
  B.hurt(sim, sb, 2, 'ability'); ok(hpOf(sim) === hp1 - 2, 'touchable again once up');
}

// ============================================================
say('== barriers, roars, adds ==');
{
  const sim = mk({ bx: 700, ba: Math.PI, px: 140, py: 300 }), sb = sim.sb, b = sim.exp.boss;
  clear(sim, 3, 3, 22, 12);
  b.hp = 1; sb.hp = 25;
  const sh = S.spawnShell(sim, { x: 400, y: 200, ang: 0, speed: 0.3, ric: 0, owner: sim.player.id, team: 'p' });
  B.hurt(sim, sb, 1, 'ability');
  ok(sb.hp === 24 && b.phase === 1 && b.trans > 0 && sb.state === 'roar', `barrier 1 breaks at 24/36 with a roar (barrier ${b.phase}, ${sb.state}, trans ${b.trans})`);
  const x0 = sim.player.x;
  ok(B.hurt(sim, sb, 3, 'ability') === 0 && sb.hp === 24, 'invulnerable while roaring');
  let roarAt = -1, adds = 0;
  for (let k = 1; k <= SB.ROAR.total + 4; k++) { E.update(sim, {}); if (evs(sim, 'sbRoar').length) roarAt = k; adds += evs(sim, 'sbDrop').length; }
  ok(roarAt === SB.ROAR.wind, `the roar lands after a ${SB.ROAR.wind / 60} s wind-up (tick ${roarAt})`);
  ok(adds === 3 && sim.tanks.filter((t) => t.alive && t.type === 'mite').length === 3, `three Mites drop in (${adds})`);
  ok(!sh.alive, 'the roar shatters shells in flight');
  ok(sim.player.x < x0 - 10, `the pressure wave pushes the player back (${(x0 - sim.player.x).toFixed(0)} px)`);
  ok(sb.state === 'wade', `then it wades back to the middle (${sb.state})`);
  ok(until(sim, (s) => s.sb.state !== 'wade', 450) > 0 && Math.hypot(sb.x - W / 2, sb.y - H / 2) < SB.WADE.r + 4, 'and reaches it');
  until(sim, () => b.trans === 0, 400);
  ok(b.phase === 2 && sb.phase === 2, 'then it fights on behind barrier 2');
  b.hp = 1; B.hurt(sim, sb, 1, 'ability');
  ok(sb.hp === 12 && sb.state === 'roar' && b.trans > 0, 'barrier 2 breaks at 12/36 with a roar');
  step(sim, SB.ROAR.total + 2);
  ok(sim.tanks.filter((t) => t.type === 'mite').length === 6 && sb.atk && sb.atk.k === 'dive', 'second roar: three more Mites, and it goes under');
  ok(SB.STRIDE[2] > SB.STRIDE[1] && SB.STRIDE[1] > SB.STRIDE[0], 'it gets faster each barrier');
  ok(sb.tornN >= 4, `torn pleats accumulate (${sb.tornN})`);
}
{
  // a single hit never skips a barrier
  const sim = mk({ mode: 'director' }), sb = sim.sb, b = sim.exp.boss;
  b.hp = 3; sb.hp = 75; B.hurt(sim, sb, 99, 'ability');
  ok(sb.hp === 72 && b.phase === 1 && b.trans > 0, 'an ability hit is capped at 3 and stops at the barrier');
}

// ============================================================
say('== walking: smashing blocks, never stuck ==');
{
  const sim = mk({ bx: 800, ba: Math.PI, px: 100, py: 300 }), sb = sim.sb;
  clear(sim, 3, 3, 22, 12);
  const cells = [[16, 6], [16, 7], [16, 8], [12, 6], [12, 7], [12, 8]];
  for (const [cx, cy] of cells) sim.grid[cy][cx] = TT.BREAK;
  sb.nav = B.buildNav(sim);
  let broken = 0;
  for (let k = 0; k < 900; k++) { E.update(sim, {}); broken += evs(sim, 'wallBreak').length; }
  ok(cells.every(([cx, cy]) => sim.grid[cy][cx] === TT.FLOOR), `it smashes the breakable blocks it walks into (${broken} broken)`);
  ok(sb.x < 700, 'and keeps walking through them');
}
{
  // solid pillars block it, it goes around
  const sim = mk({ bx: 800, ba: Math.PI, px: 100, py: 300 }), sb = sim.sb;
  clear(sim, 3, 3, 22, 12);
  for (let cy = 5; cy <= 9; cy++) for (let cx = 12; cx <= 13; cx++) sim.grid[cy][cx] = TT.WALL;
  sb.nav = B.buildNav(sim);
  let minX = 1e9, bad = 0;
  for (let k = 0; k < 1500; k++) {
    E.update(sim, {}); minX = Math.min(minX, sb.x);
    for (const c of sb.G.chain) { const cx = Math.floor(c.x / CELL), cy = Math.floor(c.y / CELL); if (sim.grid[cy] && sim.grid[cy][cx] === TT.WALL && cx >= 12 && cx <= 13 && cy >= 5 && cy <= 9 && Math.hypot(c.x - Math.max(480, Math.min(c.x, 560)), c.y - Math.max(200, Math.min(c.y, 400))) < c.r - 6) bad++; }
  }
  ok(minX < 600, `it walks around a solid pillar (min x ${minX.toFixed(0)})`);
  ok(bad === 0, 'its body never sinks into a solid block');
}
{
  // five minutes of chasing a fleeing player in the boss room, several seeds, attacks on
  const waypoints = [[100, 100], [100, 540], [500, 80], [900, 100], [900, 540], [500, 560], [300, 300], [700, 300], [140, 300]];
  const results = [];
  for (const seed of [11, 22, 33, 44]) {
    const sim = E.create(ei, { seed }); E.loadRoom(sim, 4, 'restart');
    const b = sim.exp.boss, sb = b.sb, p = sim.player;
    sim.invulnerable = true;
    let wi = 0, bad = 0, nan = 0;
    const kinds = {}, seen = {};
    try {
      for (let k = 0; k < 18000; k++) {
        const g = waypoints[wi];
        if (Math.hypot(g[0] - p.x, g[1] - p.y) < 30 || k % 400 === 399) wi = (wi + 1 + (k % 3)) % waypoints.length;
        const l = Math.hypot(g[0] - p.x, g[1] - p.y) || 1;
        E.update(sim, { mx: (g[0] - p.x) / l, my: (g[1] - p.y) / l, ax: sb.x, ay: sb.y });
        if (!Number.isFinite(sb.x) || !Number.isFinite(sb.y) || !Number.isFinite(sb.a) || !Number.isFinite(sb.walk)) nan++;
        if (sb.x < 20 || sb.x > W - 20 || sb.y < 20 || sb.y > H - 20) bad++;
        if (sb.atk) kinds[sb.atk.k] = 1;
        for (const e of sim.events) seen[e.type] = (seen[e.type] || 0) + 1;
        if (k === 6000 || k === 12000) { b.hp = 1; B.hurt(sim, sb, 1, 'ability'); }
      }
    } catch (e) { fail(`seed ${seed}: exception ${e.stack || e}`); }
    results.push(`seed ${seed}: max still ${sb.maxStuck} ticks, barrier ${b.phase}, attacks ${Object.keys(kinds).join('/')}, footfalls ${seen[evName('sbFoot')] || 0}`);
    ok(nan === 0, `seed ${seed}: no NaN`);
    ok(bad === 0, `seed ${seed}: always inside the arena (${bad} outside)`);
    ok(sb.maxStuck <= 120, `seed ${seed}: never stuck for more than 2 s (${sb.maxStuck} ticks)`);
    ok(seen[evName('sbFoot')] > 40, `seed ${seed}: it keeps walking (${seen[evName('sbFoot')]} footfalls)`);
    ok(['club', 'spit', 'beam', 'dive'].every((k) => kinds[k]), `seed ${seed}: every attack shows up across the barriers (${Object.keys(kinds)})`);
  }
  for (const r of results) say('  ' + r);
}
{
  // forced stuck: wedged by a solid block, it backs off and finds a way
  const sim = mk({ bx: 500, by: 300, ba: 0, px: 900, py: 300, pillars: true }), sb = sim.sb;
  sb.nav = new Uint8Array(sb.nav.length); // blind: walks straight at the target through the arena pillars
  let backs = 0, max = 0;
  for (let k = 0; k < 2400; k++) { E.update(sim, {}); if (sb.backT === 49) backs++; max = Math.max(max, sb.maxStuck); if (!Number.isFinite(sb.x)) break; }
  ok(max <= 120 && Number.isFinite(sb.x), `blind chase: never stuck beyond 2 s (${max}), backed off ${backs}x`);
}

// ============================================================
say('== death ==');
{
  const sim = mk({ bx: 700, ba: Math.PI }), sb = sim.sb, b = sim.exp.boss;
  setPhase(sim, 3); b.hp = 1; sb.hp = 1;
  B.hurt(sim, sb, 1, 'ability');
  ok(sb.state === 'dying' && sim.exp.state === 'play', 'death sequence starts');
  const stages = [];
  let won = -1;
  for (let k = 1; k <= 400; k++) { E.update(sim, {}); for (const e of evs(sim, 'sbDeath')) stages.push(e.stage); if (sim.status === 'won') { won = k; break; } }
  ok(stages.join() === '1,2,3,4', `staggers, sail tears, rolls and sinks (${stages.join()})`);
  ok(won > 0 && sb.torn.every(Boolean), 'victory after the collapse; the sail is gone');
  ok(sb.state === 'dead' && sb.hp === 0, 'the boss is dead');
}

// ============================================================
say("== Director's Cut forms damage it, capped per hit ==");
{
  SB.SPEED_MUL = 0;
  const bx = (s) => ({ ax: s.sb.x, ay: s.sb.y });
  const plan = [
    ['colossus', 'Super Missile', (i, s) => (i < 2 ? { ...bx(s), fire: i === 0 } : {}), 160, 300],
    ['colossus', 'Jump slam', (i, s) => (i === 0 ? { space: true, mx: 1, my: 0 } : { ...bx(s) }), 120, 490],
    ['colossus', 'Grapple', (i, s) => (i === 0 ? { shift: true, ...bx(s) } : { ...bx(s) }), 120, 300],
    ['lumen', 'Lance beam', (i, s) => ({ ...bx(s), fire: true }), 200, 300],
    ['lumen', 'Comet Dash', (i, s) => (i === 0 ? { space: true, ...bx(s), mx: 1 } : { ...bx(s) }), 60, 460],
    ['lumen', 'Starfall', (i, s) => (i === 0 ? { shift: true, ...bx(s) } : { ...bx(s) }), 160, 300],
    ['wyrm', 'Tail Whip', (i, s) => (i === 0 ? { primary: true, ...bx(s) } : { ...bx(s) }), 60, 520],
    ['wyrm', 'Sinkhole', (i, s) => (i === 0 ? { secondary: true, ...bx(s) } : { ...bx(s) }), 200, 300],
    ['wyrm', 'Burrow eruption', (i, s) => (i === 40 ? { space: true, ...bx(s) } : i === 0 ? { space: true, mx: 1 } : { mx: i < 40 ? 1 : 0, ...bx(s) }), 160, 520],
    ['behemoth', 'Lantern Beam', (i, s) => ({ ...bx(s), fire: true }), 240, 300],
    ['behemoth', 'Submerge and breach', (i, s) => (i === 50 ? { space: true, ...bx(s) } : i === 0 ? { space: true, mx: 1 } : { mx: i < 50 ? 1 : 0, ...bx(s) }), 200, 500],
    ['dragon', 'Fire Shot', (i, s) => (i === 0 ? { primary: true, ...bx(s) } : { ...bx(s) }), 120, 300],
    ['dragon', 'Fire Breath', (i, s) => ({ ...bx(s), secondaryHeld: true, secondary: i === 0 }), 200, 480],
    ['dragon', 'Dive-bomb', (i, s) => (i === 0 ? { space: true, ...bx(s) } : i === 60 ? { primary: true, ...bx(s) } : { mx: i < 60 ? 1 : 0, ...bx(s) }), 200, 420]
  ];
  for (const [form, name, inpf, n, px] of plan) {
    const sim = mk({ seed: 5, mode: 'director', bx: 640, ba: Math.PI, px, pillars: true }), sb = sim.sb, p = sim.player, b = sim.exp.boss;
    const park = () => { b.hp = b.bars[0]; sb.hp = sb.max; sb.state = 'walk'; sb.cool = 1e9; sb.x = 640; sb.y = 300; sb.a = Math.PI; };
    clear(sim, 3, 3, 22, 12);
    for (let i = 0; i < 200; i++) { E.update(sim, { formKey: i === 0 ? form : null }); park(); }
    p.x = px; p.y = 300; p.vx = p.vy = 0; park();
    let maxHit = 0, total = 0;
    const win = [];
    for (let i = 0; i < n; i++) {
      E.update(sim, inpf(i, sim)); sb.cool = 1e9; sb.x = 640; sb.y = 300;
      for (const e of evs(sim, 'sbHit')) { maxHit = Math.max(maxHit, e.dmg); total += e.dmg; win.push([sim.tick, e.dmg]); }
    }
    let worst = 0; for (const [t0] of win) worst = Math.max(worst, win.filter(([t]) => t >= t0 && t < t0 + 60).reduce((a, q) => a + q[1], 0));
    ok(p.form === form, `${name}: in ${form} form`);
    ok(total >= 1, `${form} ${name}: damages the boss (${total})`);
    ok(maxHit <= SB.CAP && worst <= SB.ABILITY_BUDGET, `${form} ${name}: capped (max per hit ${maxHit}, per second ${worst}, total ${total})`);
    say(`  ${form.padEnd(9)} ${name.padEnd(20)} total ${total}, biggest hit ${maxHit}`);
  }
  SB.SPEED_MUL = 1;
}
{
  // it lives only in Tidewater Basin: no campaign or Director's Cut mission has it
  let bad = 0;
  for (let i = 0; i < RY.LEVELS.length; i++) { const sim = S.create(i, { seed: i }); if (sim.exp || sim.tanks.some((t) => t.type === 'sailback')) bad++; }
  ok(bad === 0, 'no campaign mission contains the boss');
  ok(!RY.BossUI && !(RY.Menu && RY.Menu.items && RY.Menu.items.some && RY.Menu.items.some((q) => /boss/i.test(q.label || ''))), 'there is no standalone boss page');
}

console.log(failures ? `\nSAILBACK FAILED (${failures} failures, ${checks} checks)` : `\nSAILBACK PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
