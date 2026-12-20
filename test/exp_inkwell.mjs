// Inkwell Flats: the darkness-and-lanterns expedition (js/exp_inkwell*.js) driven through the registry: rooms and routes, lantern posts,
// ink puddles, fair sight for hostiles in the dark, restart and room-change state, the AI, the Gloam's three barriers, every form against it,
// a scripted clear of the whole expedition with the plain tank, and a co-op round trip. Pure Node, index.html's scripts.
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, EX = RY.EX, CN = RY.CoopNet, N = RY.Net, I = RY.Inkwell;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE, W = COLS * CELL, H = ROWS * CELL;
const EXPS = RY.Rooms.EXPEDITIONS, INK = I.INK, BO = I.BOSS;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const px = (c) => (c + 0.5) * CELL;
const fin = Number.isFinite;
const ei = EXPS.findIndex((d) => d.id === 'inkwell'), DEF = EXPS[ei], MOD = M.get('inkwell'), BOSS = M.bossDef('inkwell');
const mk = (o) => E.create(ei, Object.assign({ seed: 7 }, o));
const room = (ri, o) => { const sim = mk(o); if (ri) E.loadRoom(sim, ri, 'restart'); return sim; };
const quiet = (ri, o) => { const sim = room(ri, Object.assign({ invulnerable: true }, o)); sim.tanks = sim.players.slice(); sim.exp.pre = []; return sim; };
const st = (sim) => sim.exp.inkwell;
const shell = (sim, x, y, ang, o) => S.spawnShell(sim, Object.assign({ x, y, ang, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' }, o));
const until = (sim, n, cond, inp) => { for (let i = 0; i < n; i++) { if (cond()) return true; E.update(sim, typeof inp === 'function' ? inp(i) : inp || {}); } return cond(); };
// a shell at a weak point from the first free spot around it, away from the boss's body
const shootAt = (sim, pt) => {
  const b = sim.exp.boss;
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * Math.PI * 2, x = pt.x + Math.cos(a) * 80, y = pt.y + Math.sin(a) * 80;
    if (S.solidPx(sim, x, y) || !S.lineClear(sim, x, y, pt.x, pt.y) || RY.ExpMods.segDist(b.x, b.y, x, y, pt.x, pt.y) < BO.body + 4) continue;
    return shell(sim, x, y, Math.atan2(pt.y - y, pt.x - x), { ric: 0 });
  }
  return null;
};
const evs = (sim, n, type, inp) => { const out = []; for (let i = 0; i < n; i++) { E.update(sim, inp || {}); for (const e of sim.events) if (e.type === type) out.push(Object.assign({ at: i }, e)); } return out; };

// ---------------------------------------------------------------- 1. registration
section('1. registration');
ok(ei >= 0 && DEF.order === 40 && EXPS.slice(0, 4).map((d) => d.id).join() === 'freight,detour,spire,inkwell', `order: ${EXPS.map((d) => d.id)}`);
ok(M.of(DEF).map((m) => m.id).includes('inkwell') && MOD.label === 'Darkness' && MOD.howto[0] === 'Darkness', 'mod listed, label and How to Play line');
ok(MOD.symbolTiles.n === TT.FLOOR && MOD.symbolTiles.l === TT.FLOOR, 'symbols n (ink) and l (post) are floor');
ok(DEF.rooms.length === 5 && DEF.rooms[4].boss && DEF.rooms[2].sealed && DEF.rooms.slice(0, 4).every((r) => r.exit && r.name), 'five rooms: four with exits (room 3 sealed) and the boss room');
ok(['floor', 'floor2', 'line', 'wall', 'wallTop', 'wallSide', 'brk', 'brkTop', 'brkSide'].every((k) => typeof DEF.palette[k] === 'string'), 'palette complete');
ok(E.bossTitle(DEF).name === 'The Gloam' && E.bossTitle(DEF).sub, 'boss title');
ok(!!M.view('inkwell') && !!M.sound('inkwell'), 'render and audio halves registered');
say(DEF.rooms.map((r) => r.name).join(' / '));

// ---------------------------------------------------------------- 2. rooms: parse, routes, placement
section('2. rooms');
for (let ri = 0; ri < 5; ri++) {
  const pr = E.parseRoom(DEF, ri), cfg = pr.mods.inkwell, posts = new Set(cfg.posts.map((q) => q.cy * COLS + q.cx));
  ok(pr.errors.length === 0, `room ${ri + 1} parse errors: ${pr.errors}`);
  const free = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS && pr.grid[y][x] === TT.FLOOR && !posts.has(y * COLS + x);
  const inside = (c, side) => (side === 'L' ? [c[0] + 1, c[1]] : side === 'R' ? [c[0] - 1, c[1]] : side === 'T' ? [c[0], c[1] + 1] : [c[0], c[1] - 1]);
  const start = ri === 0 ? [pr.player.cx, pr.player.cy] : inside(pr.enter.cells[1] || pr.enter.cells[0], pr.enter.side);
  const goal = pr.exit ? new Set(pr.exit.cells.map(([x, y]) => y * COLS + x)) : null;
  const seen = new Set([start[1] * COLS + start[0]]), q = [start];
  while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, k = ny * COLS + nx; if (!seen.has(k) && free(nx, ny)) { seen.add(k); q.push([nx, ny]); } } }
  if (goal) ok([...goal].some((k) => seen.has(k)), `room ${ri + 1}: no walkable route from the entrance to the exit`);
  ok(free(...start), `room ${ri + 1}: start on floor`);
  ok(pr.pickups.every((k) => free(k.cx, k.cy)) && pr.enemies.every((e) => free(e.cx, e.cy)), `room ${ri + 1}: pickups and enemies on floor`);
  ok(pr.enemies.every((e) => e.type !== 'sentry' && !e.unseen), `room ${ri + 1}: no stationary sentries (aiAdjust reaches moving tanks only)`);
  if (ri < 4) { const d = Math.min(...pr.enemies.map((e) => Math.hypot(e.cx - start[0], e.cy - start[1]))); ok(d >= 4, `room ${ri + 1}: nearest hostile ${d.toFixed(1)} cells from the entrance`); }
}
{
  const n = DEF.rooms.slice(0, 4).map((r, i) => E.parseRoom(DEF, i).enemies.length);
  ok(n[0] <= 2 && n[1] >= 4 && n[3] >= n[1], `rosters escalate: ${n}`);
  ok(DEF.rooms.slice(0, 4).every((r, i) => E.parseRoom(DEF, i).mods.inkwell.posts.length >= 4 && E.parseRoom(DEF, i).mods.inkwell.ink.length >= 4), 'every room has lantern posts and ink');
  ok((DEF.rooms[3].gates || []).length >= 1 && E.parseRoom(DEF, 3).barrels.length >= 1, 'room 4 mixes in Lance Gates and barrels');
  ok(DEF.rooms.flatMap((r, i) => E.parseRoom(DEF, i).enemies).filter((e) => e.type === 'phantom').length === 1, 'one Phantom in the whole expedition');
}
{
  const bad = { id: 'inkbad', name: 'Bad', blurb: '', order: 999, mods: ['inkwell'], palette: DEF.palette, rooms: [
    { name: 'a', exit: { side: 'R', at: 6, n: 3 }, inkwell: { postDur: 10 }, rows: DEF.rooms[0].rows.slice(1, -1).map((r) => r.slice(1, -1)) },
    { name: 'b', boss: { mod: 'inkwell', hp: [1, 2] }, rows: DEF.rooms[4].rows.slice(1, -1).map((r) => r.slice(1, -1)) }] };
  RY.Rooms.add(bad);
  const ib = EXPS.indexOf(bad);
  ok(E.parseRoom(bad, 0).errors.includes('inkwell: postDur 10 (at least 60 ticks)'), `postDur error: ${E.parseRoom(bad, 0).errors}`);
  ok(E.parseRoom(bad, 1).errors.some((m) => /^boss inkwell: hp/.test(m)), `boss hp error: ${E.parseRoom(bad, 1).errors}`);
  RY.Rooms.remove('inkbad');
  ok(ib >= 0 && EXPS.indexOf(bad) < 0, 'scratch expedition removed');
}
say('every room parses, has a route, keeps hostiles away from the entrance; config errors are reported');

// ---------------------------------------------------------------- 3. lantern posts
section('3. lantern posts');
{
  const sim = quiet(0), s = st(sim), p = sim.player, q = s.posts.find((o) => o.cx === 11 && o.cy === 3);
  ok(s.posts.length === 5 && s.dark && q && q.lit === 0, 'room 1: five posts, all off');
  ok(S.blockCell(sim, q.cx, q.cy) && S.solidPx(sim, q.x, q.y) && !S.solidPx(sim, q.x + 14, q.y) && E.overlapAt(sim, q.x + 20, q.y, 12), 'a post blocks its cell, is a small round solid, overlaps');
  const sh = shell(sim, q.x, q.y + 120, -Math.PI / 2);
  const lit = evs(sim, 40, 'expInkwellLight');
  ok(lit.length === 1 && lit[0].i === q.i && q.lit > INK.post.dur - 40, `a shell lights the post (${lit.length} events, lit ${q.lit})`);
  ok(sh.vy > 0 || !sh.alive, 'and bounces off it');
  q.lit = 3;
  const out = evs(sim, 5, 'expInkwellOut');
  ok(out.length === 1 && q.lit === 0, 'it burns down and goes out (expInkwellOut)');
  ok(I.litAt(sim, s, q.x + 100, q.y, p) === false, 'off: its ground is dark');
  q.lit = 100;
  ok(I.litAt(sim, s, q.x + 100, q.y, p) && !I.litAt(sim, s, q.x + INK.post.r + 5, q.y, p), `lit: a circle of ${INK.post.r} px`);
  q.lit = 0;
  S.x.explode(sim, q.x + 30, q.y, 40, { dmg: 1, walls: false });
  ok(q.lit === INK.post.dur && s.flares.some((f) => f.r >= INK.flare.blastMin), 'a blast lights a post and leaves a flare');
  const q2 = s.posts.find((o) => o.cx === 5 && o.cy === 5);
  const g = E.clipBeam(sim, { x0: q2.x - 200, y0: q2.y, x1: q2.x + 300, y1: q2.y, len: 500 });
  ok(q2.lit === INK.post.dur && Math.abs(g.x1 - (q2.x - INK.post.body)) < 2, `a beam stops at a post and lights it (x1 ${g.x1.toFixed(1)})`);
  p.x = q2.x - 60; p.y = q2.y; p.hull = 0;
  step(sim, 60, { mx: 1, my: 0 });
  ok(p.x < q2.x - INK.post.body - p.r + 1, `a tank stops at a post (x ${p.x.toFixed(1)})`);
  const b = { x: q2.x + 3, y: q2.y, r: 13, alive: true };
  E.eject(sim, b);
  ok(Math.hypot(b.x - q2.x, b.y - q2.y) >= INK.post.body + 13 - 0.01, 'eject pushes a body out of a post');
}
say('posts light on a shell, a blast or a beam, burn for 15 s, block tanks and shells');

// ---------------------------------------------------------------- 4. ink puddles
section('4. ink');
{
  const drive = (y) => { const sim = quiet(0), p = sim.player; p.x = px(11) - 10; p.y = y; p.hull = 0; step(sim, 1); const x0 = p.x; step(sim, 50, { mx: 1, my: 0 }); return { d: p.x - x0, sim }; };
  const inked = drive(px(6)), dry = drive(px(9));
  ok(inked.d < dry.d * 0.75, `ink slows a tank: ${inked.d.toFixed(1)} vs ${dry.d.toFixed(1)} px`);
  const s = st(inked.sim), p = inked.sim.player;
  ok(s.marks[p.id] > INK.mark - 5, 'driving through ink marks the tank');
  p.y = px(9); step(inked.sim, INK.mark + 5);
  ok(!(s.marks[p.id] > 0), 'the mark fades after a few seconds');
  // a flying form skips the puddle
  const sim = quiet(0), q = sim.player; q.x = px(12); q.y = px(6); q.hover = true;
  ok(MOD.speed(sim, st(sim), q) === 1, 'a hovering body is not slowed by ink');
}
say('ink slows to ' + INK.slow + ' and marks for ' + INK.mark + ' ticks');

// ---------------------------------------------------------------- 5. sight in the dark
section('5. sight');
{
  const sim = quiet(0), s = st(sim), p = sim.player;
  p.x = px(3); p.y = px(9);
  const t = S.addTank(sim, 'twin', px(20), px(9), 'e'); t.frozen = true;
  ok(!I.sees(sim, s, t, p), 'a hostile across a dark room does not see the player');
  t.x = p.x + 70; ok(I.sees(sim, s, t, p), 'within hearing range it does');
  t.x = p.x + 100; t.y = p.y; ok(I.sees(sim, s, t, p), 'inside the player\'s lantern light it does');
  t.x = px(20);
  const q = s.posts.find((o) => o.cx === 5 && o.cy === 10); q.lit = 300;
  ok(I.sees(sim, s, t, p), 'a lit post next to the player gives the player away');
  sim.grid[9][12] = TT.WALL; ok(!I.sees(sim, s, t, p), 'but not through a wall'); sim.grid[9][12] = TT.FLOOR;
  q.lit = 0;
  s.marks[p.id] = 50; ok(I.sees(sim, s, t, p), 'an ink trail gives the player away'); delete s.marks[p.id];
  p.cool = 0; step(sim, 1, { fire: true, ax: p.x + 100, ay: p.y });
  ok(I.sees(sim, s, t, p) && s.flares.length > 0, 'a muzzle flash gives the player away and lights the dark for a moment');
  step(sim, INK.fired + 2);
  ok(!I.sees(sim, s, t, p) && s.flares.length === 0, 'for a moment only');
}
{
  // fair play: hostiles never fire at a player they could not see; the same hostiles do fire once the player is lit
  const run = (lit) => {
    const sim = room(1, { invulnerable: true, seed: 11 }), s = st(sim), p = sim.player;
    p.x = px(3); p.y = px(3); p.hull = 0;
    let fired = 0, unfair = 0, hazard = 0;
    for (let i = 0; i < 1500; i++) {
      if (lit) for (const q of s.posts) q.lit = 100;
      E.update(sim, {});
      p.x = px(3); p.y = px(3); p.vx = p.vy = 0;
      for (const e of sim.events) {
        if (e.type === 'tankDestroyed' && e.team === 'e' && e.by < 0) hazard++;
        if (e.type !== 'fire' || e.team !== 'e') continue;
        fired++;
        const t = sim.tanks.find((o) => o.id === e.id), d = Math.hypot(t.x - p.x, t.y - p.y);
        if (!lit && d > I.lantR(sim, s, p) + 30 && !I.litAt(sim, s, p.x, p.y, p) && !(s.marks[p.id] > 0)) unfair++;
      }
    }
    return { fired, unfair, hazard };
  };
  const dark = run(false), lit = run(true);
  ok(dark.unfair === 0, `no shots at an unseen player (${dark.fired} shots, ${dark.unfair} unfair)`);
  ok(lit.fired > dark.fired + 3, `lit, the same room fires (${lit.fired} shots vs ${dark.fired} dark)`);
  ok(dark.hazard === 0 && lit.hazard === 0, 'no hostile dies to the dark, the posts or the ink');
}
{
  // unseen hostiles patrol (they do not stand still and they do not stalk the player through the dark)
  const sim = room(2, { invulnerable: true, seed: 5 }), p = sim.player;
  p.x = px(12); p.y = px(1.4);
  const foes = sim.tanks.filter((t) => t.team === 'e'), start = foes.map((t) => [t.x, t.y]);
  let moved = 0, minD = 1e9, hazard = 0;
  for (let i = 0; i < 900; i++) {
    E.update(sim, {});
    for (const e of sim.events) if (e.type === 'tankDestroyed' && e.team === 'e' && e.by < 0) hazard++;
    p.x = px(12); p.y = px(1.4);
    for (const t of foes) if (t.alive) minD = Math.min(minD, Math.hypot(t.x - p.x, t.y - p.y));
  }
  foes.forEach((t, i) => { if (Math.hypot(t.x - start[i][0], t.y - start[i][1]) > 30) moved++; });
  ok(moved >= 3, `unseen hostiles patrol: ${moved} of ${foes.length} moved`);
  ok(hazard === 0, 'nobody died to the dark or the ink');
  say(`closest a patrolling hostile came to a still, hidden player in 15 s: ${minD.toFixed(0)} px`);
}
say('hostiles fire only at what they can see: lit ground, hearing ' + INK.hear + ' px, a flash for ' + INK.fired + ' ticks, an ink trail');

// ---------------------------------------------------------------- 6. state on restart and room change
section('6. state');
{
  const sim = mk(), ex = sim.exp, s0 = st(sim);
  for (const q of s0.posts) q.lit = 500;
  s0.marks[sim.player.id] = 100;
  sim.player.alive = false; sim.status = 'lost';
  step(sim, EX.DEATH + 2);
  const s1 = st(sim);
  ok(ex.lives === 2 && s1 !== s0 && s1.posts.every((q) => q.lit === 0) && !Object.keys(s1.marks).length && !s1.flares.length, 'restart: posts off, marks and flares cleared');
  for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
  s1.posts[0].lit = 500;
  E.transition(sim, 'R');
  const s2 = st(sim);
  ok(ex.ri === 1 && s2.posts.length === 4 && s2.posts.every((q) => q.lit === 0) && s2.lant === INK.lant, 'room change: the next room\'s posts, all off');
}
say('room state rebuilt on every load');

// ---------------------------------------------------------------- 7. render and audio
section('7. render and audio');
{
  RY.Audio.init();
  const VIEW = M.view('inkwell'), SOUND = M.sound('inkwell'), calls = {};
  for (const h of ['consume', 'update', 'drawFloor', 'drawWalls', 'drawAbove', 'drawMask', 'drawHud', 'reset', 'drawBoss', 'drawBossAbove', 'bossUpdate']) { const f = VIEW[h]; calls[h] = 0; VIEW[h] = function (...a) { calls[h]++; return f.apply(this, a); }; }
  let err = null;
  try {
    for (let ri = 0; ri < 5; ri++) {
      const sim = room(ri);
      for (const q of st(sim).posts) q.lit = 200;
      step(sim, 160);
      RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); RY.RenderExp.drawHud(env.ctx, sim);
    }
    const names = ['expInkwellLight', 'expInkwellOut', 'expInkwellSnuff', 'expInkwellSplash', 'expInkwellAim', 'expInkwellLock', 'expInkwellLunge', 'expInkwellSlam', 'expInkwellSettle',
      'expInkwellCoil', 'expInkwellLash', 'expInkwellCaught', 'expInkwellShriek', 'expInkwellRise', 'expInkwellSpit', 'expInkwellBlot', 'expInkwellWarn', 'expInkwellFlood', 'expInkwellDown', 'expInkwellGone'];
    const sim = room(4);
    for (const n of names) { ok(M.consume({ type: n, x: 400, y: 300, x1: 400, y1: 300 }, sim), `${n} routes to the render half`); ok(M.sfx(n, { x: 400, y: 300 }), `${n} routes to the audio half`); }
    SOUND.sfx('expBossBreak', {}); SOUND.sfx('expBossPhase', {});
    RY.Audio.expScene(sim, true);
    RY.Audio.expStep({ root: 48, stab: [60, 64, 67] }, 6, 0, 0, 'game');
    SOUND.bossStep(env.ctx, { root: 48, stab: [60, 64, 67] }, 6, 0, 0);
    RY.Render.reset();
  } catch (e) { err = e; }
  ok(!err, 'render and audio run without errors: ' + (err && err.stack));
  const never = Object.keys(calls).filter((k) => !calls[k] && k !== 'drawAbove');
  ok(never.length === 0, `render layers never called: ${never}`);
  const texts = env.drawn((c) => RY.Expedition.UI.drawHud(c, room(0)));
  ok(texts.includes('ROOM 1/5') && texts.includes('INKWELL FLATS'), 'HUD');
}
say('every layer drawn, every event and sound routed');

// ---------------------------------------------------------------- 8. the Gloam
section('8. the Gloam');
const bossRoom = (o) => { const sim = room(4, Object.assign({ invulnerable: true }, o)); return sim; };
const awake = (sim) => { until(sim, 400, () => sim.exp.boss.state === 'fight'); return sim.exp.boss; };
const openLure = (sim, b) => until(sim, 800, () => b.mode === 'recover');
{
  const sim = bossRoom(), b = sim.exp.boss, ex = sim.exp;
  ok(b.state === 'dormant' && b.bars.join() === '6,6,8' && b.phase === 1, 'dormant, barriers 6 / 6 / 8');
  let wake = null; for (let i = 0; i < 60 && !wake; i++) { step(sim, 1); wake = sim.events.find((e) => e.type === 'expBossWake'); }
  ok(wake && wake.x === BO.lurk.x, 'wakes in its ink well at the far side');
  awake(sim);
  ok(b.state === 'fight' && b.mode === 'lurk', 'rises and lurks');
  ok(E.bossPoints(sim).length === 0, 'lurking: the lure is closed');
  const p = sim.player; p.x = px(5); p.y = 320;
  // telegraph timing: aim (the lure brightens and swings), lock, lunge
  const seq = []; for (let i = 0; i < 400 && !seq.some((e) => e.type === 'expInkwellLunge'); i++) { step(sim, 1); for (const e of sim.events) if (/expInkwell(Aim|Lock|Lunge)/.test(e.type)) seq.push({ type: e.type, at: i }); }
  const at = (t) => (seq.find((e) => e.type === t) || {}).at;
  ok(at('expInkwellLock') - at('expInkwellAim') === BO.p1.aim - BO.p1.lock && at('expInkwellLunge') - at('expInkwellAim') === BO.p1.aim, `lunge telegraph: lock after ${at('expInkwellLock') - at('expInkwellAim')}, lunge after ${at('expInkwellLunge') - at('expInkwellAim')} ticks`);
  ok(until(sim, 200, () => b.mode === 'recover'), 'after the lunge: the recover window');
  const pt = E.bossPoints(sim)[0];
  ok(pt && pt.id === 1, 'the lure is open');
  p.x = px(2); p.y = px(13); const hp = b.hp; shootAt(sim, pt);
  until(sim, 40, () => b.hp < hp);
  ok(b.hp === hp - 1, `a shell into the lure: hp ${hp} -> ${b.hp}`);
  // a shell into the body is swallowed
  b.stun = 999; const n0 = b.hp; const bodyShell = shell(sim, b.x, b.y + 90, -Math.PI / 2, { ric: 0 });
  step(sim, 30); ok(!bodyShell.alive && b.hp === n0, 'the body swallows a shell'); b.stun = 0;
}
{
  // the lunge hits a player who stays in the line; a player who moves off it once it locks is missed
  const trial = (dodge) => {
    const sim = bossRoom(), b = sim.exp.boss, p = sim.player;
    awake(sim); sim.invulnerable = false; p.x = px(8); p.y = px(10.5);
    let locked = -1;
    for (let i = 0; i < 400 && b.mode !== 'recover' && p.alive; i++) {
      const inp = { mx: 0, my: 0 };
      if (b.mode === 'aim' && b.mt > BO.p1.aim - BO.p1.lock && locked < 0) locked = i;
      if (b.mode === 'lurk' || (b.mode === 'aim' && locked < 0)) { p.x = px(8); p.y = px(10.5); }
      if (dodge && locked >= 0) inp.my = 1;
      E.update(sim, inp);
    }
    return { alive: p.alive && sim.status === 'play', locked };
  };
  ok(!trial(false).alive, 'a still player is hit by the lunge');
  ok(trial(true).alive, 'a player who drives off the locked line is missed');
}
// barriers and transitions
const breakNow = (sim, b) => { b.hp = 1; const pt = BOSS.points(sim, b)[0]; return E.strike(sim, () => true, 'blast') || (pt && pt.open ? 0 : -1); };
{
  const sim = bossRoom(), b = sim.exp.boss, s = st(sim), breaks = [], starts = [];
  awake(sim); openLure(sim, b);
  for (const q of s.posts) q.lit = 300;
  b.hp = 1; sim.events.length = 0;
  E.strikeAt(sim, E.bossPoints(sim)[0].x, E.bossPoints(sim)[0].y, 20, 'blast');
  for (const e of sim.events) if (e.type === 'expBossBreak') breaks.push(e.phase);
  ok(b.hp === 0 && b.phase === 1 && b.trans === 150 && breaks.join() === '1', 'barrier 1 breaks (2 damage on 1 hp does not carry over)');
  ok(sim.events.some((e) => e.type === 'expInkwellShriek') && s.posts.every((q) => q.lit === 0) && s.lantGoal === INK.snuff, 'the shriek: every post goes out, lanterns snuff down');
  ok(E.strike(sim, () => true, 'blast') === 0 && E.bossPoints(sim).length === 0, 'the transition takes no damage');
  const x0 = b.x;
  step(sim, 149);
  ok(b.phase === 1 && b.trans === 1 && Math.abs(b.x - BO.lurk.x) < Math.abs(x0 - BO.lurk.x) + 1 && Math.abs(s.lant - INK.snuff) < 1, `it retreats into the dark (x ${b.x.toFixed(0)}), lanterns at ${s.lant.toFixed(0)} px`);
  step(sim, 1); for (const e of sim.events) if (e.type === 'expBossPhase') starts.push(e.phase);
  ok(b.phase === 2 && b.hp === 6 && b.mode === 'stalk' && starts.join() === '2', 'barrier 2: it stalks');
  // the eye is shut in the dark; it keeps to the dark and lashes tendrils from it
  const p = sim.player; p.x = px(7); p.y = px(8);
  let lit = 0, coil = null, lockAt = null, lashAt = null;
  for (let i = 0; i < 400; i++) {
    E.update(sim, {}); p.x = px(7); p.y = px(8);
    if (b.eye) lit++;
    for (const e of sim.events) { if (e.type === 'expInkwellCoil' && coil == null) coil = i; if (e.type === 'expInkwellLock' && coil != null && lockAt == null) lockAt = i; if (e.type === 'expInkwellLash' && coil != null && lashAt == null) lashAt = i; }
  }
  ok(lit === 0 && E.bossPoints(sim).length === 0, 'in the dark the eye stays shut');
  ok(coil != null && lockAt - coil === BO.p2.aim - BO.p2.lock + 1 && lashAt - coil === BO.p2.aim + 1, `tendril telegraph: coil, lock after ${lockAt - coil}, lash after ${lashAt - coil} ticks`);
  ok(Math.hypot(b.x - p.x, b.y - p.y) > 120, `it keeps its distance (${Math.hypot(b.x - p.x, b.y - p.y).toFixed(0)} px)`);
  // light a post where it lurks: caught, the eye opens, a shell lands
  const q = s.posts.slice().sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
  b.x = q.x + 60; b.y = q.y; b.tend = null; b.cool = 500;
  shell(sim, q.x - 80, q.y, 0);
  ok(until(sim, 40, () => b.mode === 'caught'), 'a post shot alight next to it: caught in the light');
  ok(b.eye && E.bossPoints(sim)[0] && E.bossPoints(sim)[0].id === 2, 'the eye is open while it is on lit ground');
  const e = E.bossPoints(sim)[0], hp = b.hp;
  b.ang = 0; const e2 = E.bossPoints(sim)[0];
  shell(sim, e2.x + 70, e2.y, Math.PI, { ric: 0 });
  until(sim, 30, () => b.hp < hp);
  ok(b.hp === hp - 1, `a shell into the eye: ${hp} -> ${b.hp}`);
  // barrier 2 breaks: back to the centre, the ink rises
  b.hp = 1; E.strike(sim, () => true, 'blast');
  ok(b.trans === 170 && b.mode === 'surface' && sim.events.some((e2) => e2.type === 'expInkwellRise') && s.lantGoal === INK.lant, 'barrier 2 breaks: it surfaces, lanterns come back');
  step(sim, 170);
  ok(b.phase === 3 && b.hp === 8 && b.mode === 'centre' && Math.hypot(b.x - BO.centre.x, b.y - BO.centre.y) < 60, `barrier 3 at the centre (${b.x.toFixed(0)}, ${b.y.toFixed(0)})`);
  ok(s.flood && s.flood.s === 'warn' && s.flood.cells.size > 40, 'the flood lanes are telegraphed');
  const wet = evs(sim, BO.p3.warn + 2, 'expInkwellFlood');
  ok(wet.length === 1 && Math.abs(wet[0].at - (BO.p3.warn - 1)) <= 1 && s.flood.wet, `lanes flood ${BO.p3.warn} ticks after the warning`);
  // a tank in a flooded lane is slowed and marked; a tendril aimed at it is quicker
  const k = [...s.flood.cells].find((c) => Math.hypot(px(c % COLS) - BO.centre.x, px((c / COLS) | 0) - BO.centre.y) > 200);
  p.x = px(k % COLS); p.y = px((k / COLS) | 0);
  step(sim, 1);
  ok(MOD.speed(sim, s, p) === INK.slow && s.marks[p.id] > 0, 'a flooded lane slows and marks');
  b.tend = null; b.maw = 0; b.cool = 1; b.atk = 1; step(sim, 1);
  ok(b.tend && b.tend.aim === BO.p3.aimInk, `against an inked player the tendril strikes faster (${b.tend && b.tend.aim} vs ${BO.p3.aim} ticks)`);
  until(sim, 100, () => !b.tend);
  ok(b.maw > 0 && E.bossPoints(sim)[0] && E.bossPoints(sim)[0].id === 3, 'after the lash the maw stays open');
  // the spit puts a lantern post out
  const lp = s.posts[0]; lp.lit = 400; p.x = lp.x + 30; p.y = lp.y + 30;
  b.maw = 0; b.cool = 1; b.atk = 0; b.tend = null;
  const rng0 = sim.rng; sim.rng = () => 0.1;
  step(sim, 1); sim.rng = rng0;
  ok(b.blobs.length === 1 && b.maw === BO.p3.maw, 'it spits an ink blob at a lit post and opens its maw');
  ok(until(sim, 80, () => sim.events.some((e2) => e2.type === 'expInkwellSnuff')) && lp.lit === 0, 'the blob puts the post out');
  ok(s.dim[p.id] > 0, 'and blots the lantern of a player it lands on');
  // the last barrier: the defeat, lights up, then the win
  b.maw = 50; b.hp = 1; E.strike(sim, () => true, 'shell');
  ok(b.state === 'dying' && sim.events.some((e2) => e2.type === 'expInkwellDown') && sim.exp.state === 'play', 'the last barrier: the defeat sequence starts');
  step(sim, 100);
  ok(s.dawn > 0.6 && s.posts.filter((q2) => q2.lit > 0).length >= 5, `the lights come back up (dawn ${s.dawn.toFixed(2)})`);
  step(sim, 110);
  ok(b.state === 'dead' && sim.exp.state === 'complete' && sim.status === 'won', `won only after the sequence: ${b.state} ${sim.exp.state}`);
}
// every form and the plain tank reach an open weak point through strike()
{
  const step0 = BOSS.step, hurt0 = BOSS.hurt;
  const LP = { x: px(15), y: px(8) };
  BOSS.step = (sim, b) => { b.mode = 'recover'; b.lp = LP; b.x = BO.lurk.x; b.y = BO.lurk.y; b.ang = Math.PI; };
  const plan = [['fire', { fire: true }], ['primary', { primary: 'tap' }], ['secondary', { secondary: 'tap', secondaryHeld: true }], ['space', { space: 'tap', spaceHeld: 'half' }], ['shift', { shift: 'tap', mine: 'tap' }], ['burst', { fire: 'half' }]];
  const want = { tank: ['shell'], colossus: ['blast', 'power'], lumen: ['beam', 'power'], wyrm: ['power'], behemoth: ['beam'], dragon: ['power', 'cone'] };
  for (const form of Object.keys(want)) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, p = sim.player, hits = {};
    b.state = 'fight'; b.hp = b.max = 1e6;
    BOSS.hurt = (s2, b2, pt, dmg, kind) => { hits[kind] = (hits[kind] || 0) + 1; return E.hurtBoss(s2, b2, dmg, pt); };
    for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    for (const [, keys] of plan) {
      p.x = LP.x - 140; p.y = LP.y;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: LP.x, ay: LP.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    ok(p.form === form && want[form].every((k) => hits[k] > 0), `${form}: hit the lure with ${JSON.stringify(hits)}, expected ${want[form]}`);
  }
  BOSS.step = step0; BOSS.hurt = hurt0;
}
// answers to the forms: nothing sits above or below it for free, Time Fold slows it, the Sinkhole drags it, the Bellow stuns it
{
  const sim = bossRoom(), b = sim.exp.boss; awake(sim);
  ok(/^gb/.test(E.reach(sim, b.x, b.y, 10, 'air', 0) || '') && /^gb/.test(E.reach(sim, b.x + 20, b.y, 10, 'under', 0) || ''), 'a form flying above or swimming below the body is bitten (reach)');
  ok(E.under(sim, Math.floor(b.x / CELL), Math.floor(b.y / CELL)), 'burrowed and submerged forms cannot pass under the body');
  ok(E.reach(sim, px(2), px(2), 10, 'air', 0) === null, 'and nothing reaches them far from it');
  const t0 = b.t; sim.foldK = 0.25; step(sim, 40); const slow = b.t - t0; sim.foldK = 1;
  ok(slow === 10, `Time Fold slows it (${slow} boss ticks in 40)`);
  const x0 = b.x; b.mode = 'lurk'; E.bossAffect(sim, 'pull', { x: b.x - 200, y: b.y, r: 80 });
  ok(b.x < x0, 'the Sinkhole drags it');
  E.bossAffect(sim, 'stun', { x: b.x, y: b.y, r: 100 });
  ok(b.stun === 70, 'the Bellow stuns it');
  const tk = S.addTank(sim, 'drifter', b.x + 5, b.y, 'e'); tk.frozen = true; S.resolveWalls(sim, tk);
  ok(Math.hypot(tk.x - b.x, tk.y - b.y) >= BO.body + tk.r - 0.01, 'its body pushes tanks out');
}
say('three barriers: lure after a lunge, eye on lit ground, maw between attacks; transitions; forms; win');

// ---------------------------------------------------------------- 9. scripted clear with the plain tank
section('9. scripted clear');
const DIRV = { R: [1, 0], L: [-1, 0], B: [0, 1], T: [0, -1] };
function makeBot() {
  const m = { path: [] };
  return function bot(sim) {
    const ex = sim.exp, p = sim.player, inp = { mx: 0, my: 0 };
    if (m.ri !== ex.ri) { m.ri = ex.ri; m.through = false; m.goal = null; m.path = []; }
    if (ex.slide || !p.alive || ex.state !== 'play') return inp;
    const foes = sim.tanks.filter((t) => t.alive && t.team === 'e'), b = ex.boss, room = ex.room, s = st(sim);
    let goal = null, aimAt = null, shoot = false;
    if (b && b.state === 'fight') {
      const pts = E.bossPoints(sim);
      if (pts.length) { aimAt = [pts[0].x, pts[0].y]; shoot = S.lineClear(sim, p.x, p.y, pts[0].x, pts[0].y); }
      if (b.phase === 2 && !pts.length) {
        const face = (o) => { const d = Math.hypot(p.x - o.x, p.y - o.y) || 1; return [o.x + (p.x - o.x) / d * (INK.post.body + 3), o.y + (p.y - o.y) / d * (INK.post.body + 3)]; };
        const q = s.posts.filter((o) => o.lit <= 0 && Math.hypot(o.x - b.x, o.y - b.y) < INK.post.r - 30 && S.lineClear(sim, p.x, p.y, ...face(o))).sort((a, c) => Math.hypot(a.x - b.x, a.y - b.y) - Math.hypot(c.x - b.x, c.y - b.y))[0];
        if (q) { aimAt = [q.x, q.y]; shoot = true; }
      }
      const dry = (cx, cy) => !(s.flood && s.flood.s !== 'ebb' && s.flood.cells.has(cy * COLS + cx));
      if (b.phase === 1) goal = [6, 8];
      else if (b.phase === 2) goal = [12, 8];
      else { goal = [6, 8]; for (const [cx, cy] of [[6, 8], [6, 5], [6, 11], [12, 4], [12, 12], [19, 4], [19, 12]]) if (dry(cx, cy)) { goal = [cx, cy]; break; } }
    }
    if (!aimAt && foes.length) {
      foes.sort((a, c) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(c.x - p.x, c.y - p.y));
      const f = foes[0], d = Math.hypot(f.x - p.x, f.y - p.y);
      if (!goal && ex.shut && !(S.lineClear(sim, p.x, p.y, f.x, f.y) && d < 420)) goal = [Math.min(COLS - 2, Math.max(1, Math.floor(f.x / CELL))), Math.min(ROWS - 2, Math.max(1, Math.floor(f.y / CELL)))];
      if (d < 520) { aimAt = [f.x, f.y]; shoot = true; }
    }
    if (!goal && !b && room.exit) {
      const cs = E.openingCells(room.exit.side, room.exit.at, room.exit.n), c = cs[cs.length >> 1], dv = DIRV[room.exit.side];
      goal = [Math.min(COLS - 2, Math.max(1, c[0])), Math.min(ROWS - 2, Math.max(1, c[1]))];
      const gx = px(goal[0]), gy = px(goal[1]);
      if (Math.hypot(p.x - gx, p.y - gy) < 30 || m.through) { m.through = true; inp.mx = dv[0]; inp.my = dv[1]; }
      if (m.through) { if (aimAt) { inp.ax = aimAt[0]; inp.ay = aimAt[1]; inp.fire = shoot; } return inp; }
    }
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
  const sim = mk({ seed: 31 }); sim.invulnerable = true;
  const bot = makeBot(), rooms = [], phases = [];
  let lastRi = 0, rt = 0, t = 0, fail = '', lastPh = 1;
  while (sim.exp.state === 'play' && sim.status !== 'won' && t < 60000) {
    E.update(sim, bot(sim)); t++; rt++;
    if (sim.exp.ri !== lastRi) { rooms.push(rt); lastRi = sim.exp.ri; rt = 0; }
    const b = sim.exp.boss; if (b && b.phase !== lastPh) { phases.push(rt); lastPh = b.phase; }
    if (rt > (sim.exp.ri === 4 ? 30000 : 5000)) { fail = `stuck in room ${sim.exp.ri + 1}`; break; }
  }
  say(`plain tank (invulnerable bot): ${fail || 'complete'}, room ticks ${rooms.join('/')}, boss ${rt} (barriers broke at ${phases.join('/')})`);
  ok(!fail && sim.exp.state === 'complete' && sim.status === 'won', `scripted plain tank clears all five rooms and the Gloam ${fail}`);
}
{
  // a vulnerable bot for 30 s in every room: finite state, always on valid floor
  let bad = 0;
  for (let ri = 0; ri < 5; ri++) {
    const sim = room(ri, { seed: 77 + ri }), bot = makeBot();
    let msg = '';
    for (let t = 0; t < 1800 && !msg; t++) {
      if (sim.exp.state === 'failed') { sim.exp.lives = 3; sim.exp.state = 'play'; E.loadRoom(sim, sim.exp.ri, 'restart'); }
      if (sim.exp.state === 'complete') break;
      E.update(sim, bot(sim));
      const p = sim.player;
      if (!fin(p.x) || !fin(p.y)) msg = 'player not finite';
      for (const q of sim.tanks) if (!fin(q.x) || !fin(q.y)) msg = 'tank not finite';
      const b = sim.exp.boss; if (b && (!fin(b.x) || !fin(b.y))) msg = 'boss not finite';
      if (p.alive && !sim.exp.slide) { const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL); const tl = cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? TT.FLOOR : sim.grid[cy][cx]; if (tl !== TT.FLOOR) msg = `player inside tile ${tl}`; }
    }
    if (msg) { bad++; console.log(`  FAIL: room ${ri + 1}: ${msg}`); }
  }
  ok(bad === 0, 'five rooms x 30 s with a vulnerable bot: finite state, player on floor');
}

// ---------------------------------------------------------------- 10. co-op round trip
section('10. co-op');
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
  host.setMode('exp'); host.choose(ei); run(600);
  host.invulnerable = true; host.startRun(); confirm = true;
  ok(run(6000, () => host.phase === 'play' && guest.phase === 'play'), 'co-op run started');
  const hx = () => host.sim.exp, gx = () => guest.mirror.exp;
  ok(gx().inkwell && gx().inkwell.posts.length === 5 && host.sim.players.length === 2, 'the mirror builds the room state; two lanterns');
  const hs = hx().inkwell, q = hs.posts[1];
  S.spawnShell(host.sim, { x: q.x, y: q.y + 100, ang: -Math.PI / 2, speed: 4.8, ric: 1, owner: host.sim.player.id, team: 'p' });
  ok(run(3000, () => gx().inkwell.posts[1].lit > 0), 'a post lit on the host is lit on the guest');
  ok(run(1500, () => seen.some((e) => e.type === 'expInkwellLight')), 'the light event reaches the guest');
  const p2 = host.sim.players[1]; hs.marks[p2.id] = 150;
  ok(run(1000, () => gx().inkwell.marks[p2.id] > 0), 'ink marks reach the guest');
  // through the four rooms to the Gloam
  const past = [{ x: W + 6, y: 7.5 * CELL }, { x: 12.5 * CELL, y: H + 6 }, { x: W + 6, y: 10.5 * CELL }, { x: W + 6, y: 7.5 * CELL }];
  for (let ri = 0; ri < 4; ri++) {
    for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(host.sim, t, 99);
    run(200);
    Object.assign(host.sim.players[0], past[ri]);
    ok(run(4000, () => hx().ri === ri + 1 && guest.xr.ri === ri + 1 && !guest.slideT), `both reach room ${ri + 2}`);
  }
  ok(run(4000, () => hx().boss.state === 'fight' && gx().boss && gx().boss.state === 'fight'), `boss fighting on both: ${gx().boss && gx().boss.state}`);
  const hb = hx().boss;
  hb.hp = 2;
  ok(run(1500, () => gx().boss.hp === 2 && gx().boss.mod === 'inkwell'), 'boss pack/unpack');
  const step0 = BOSS.step;
  BOSS.step = (s2, b2) => { if (b2.pend) { b2.pend = false; b2.hp = 1; E.hurtBoss(s2, b2, 1, null); } step0(s2, b2); };
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '')); };
  hb.pend = true;
  ok(run(5000, () => gx().boss.phase === 2 && gx().boss.trans === 0 && gx().boss.mode === 'stalk') && gs.has('1t'), `guest phases ${[...gs]}`);
  ok(Math.abs(gx().inkwell.lant - INK.snuff) < 3, `the snuffed lanterns reach the guest (${gx().inkwell.lant})`);
  hb.pend = true;
  ok(run(6000, () => gx().boss.phase === 3 && gx().boss.trans === 0) && gs.has('2t'), `guest phase 3: ${[...gs]}`);
  ok(run(3000, () => gx().inkwell.flood && gx().inkwell.flood.cells.size === hx().inkwell.flood.cells.size && gx().inkwell.flood.s === hx().inkwell.flood.s), 'the flood lanes reach the guest');
  hb.pend = true;
  ok(run(4000, () => gx().boss.state === 'dying'), 'the defeat sequence plays on the guest');
  ok(run(8000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  BOSS.step = step0;
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Gloam' && res.rooms === 5, `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName, rooms: res.rooms })}`);
  ok(['expBossBreak', 'expBossPhase', 'expInkwellShriek', 'expInkwellRise', 'expInkwellDown'].every((t) => seen.some((e) => e.type === t)), `boss events reached the guest: ${[...new Set(seen.map((e) => e.type))].filter((t) => /Boss|Inkwell/.test(t))}`);
}
say('posts, marks, the boss, its barriers, the lanterns and the flood reach the guest; both win');

console.log(failures ? `\nEXP INKWELL FAILED (${failures} of ${checks} checks)` : `\nEXP INKWELL PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
