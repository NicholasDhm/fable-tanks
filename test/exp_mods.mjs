// Expedition mods: the reference expedition in test/fixtures (exp_ref*.js) driven through the registry, every hook, the boss interface,
// all forms, the select screen and a co-op round trip. Pure Node; the fixture is loaded after index.html's scripts, as a new expedition would be.
// It doubles as the worked example for test/exp_<id>.mjs.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { boot } from './coop_env.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const env = boot();
const RY = env.RY, S = RY.Sim, E = RY.Expedition, M = RY.ExpMods, C = RY.CFG, EX = RY.EX, CN = RY.CoopNet, N = RY.Net;
const CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE;
const EXPS = RY.Rooms.EXPEDITIONS;
// this test counts and pages against the three built-in expeditions only
for (const d of EXPS.slice()) if (!['freight', 'detour', 'spire'].includes(d.id)) RY.Rooms.remove(d.id);
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const say = (m) => console.log('  ' + m);
const section = (t) => console.log('\n' + t);
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const load = (f) => vm.runInContext(fs.readFileSync(path.join(root, 'test', 'fixtures', f), 'utf8'), env.sandbox, { filename: f });
const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
const px = (c) => (c + 0.5) * CELL;

// ---------------------------------------------------------------- 1. registration
section('1. registration');
const before = EXPS.map((d) => d.id);
load('exp_ref.js'); load('exp_ref_render.js'); load('exp_ref_audio.js');
const REF = M.get('ref'), BOSS = M.bossDef('ref'), ei = () => EXPS.findIndex((d) => d.id === 'ref');
ok(before.slice(0, 3).join() === 'freight,detour,spire' && EXPS.map((d) => d.id).join() === before.concat('ref').join(), `order after add: ${EXPS.map((d) => d.id)}`);
const tmp = { id: 'tmp', name: 'Tmp', blurb: '', order: 15, palette: EXPS[0].palette, rooms: [{ name: 'a', exit: { side: 'R', at: 6, n: 3 }, rows: EXPS[0].rooms[0].rows.slice(1, -1).map((r) => r.slice(1, -1)) }, { name: 'b', boss: true, rows: EXPS[0].rooms[4].rows.slice(1, -1).map((r) => r.slice(1, -1)) }] };
RY.Rooms.add(tmp);
ok(EXPS.map((d) => d.id).join() === ['freight', 'tmp'].concat(before.slice(1), 'ref').join(), `order 15 lands second: ${EXPS.map((d) => d.id)}`);
RY.Rooms.remove('tmp');
ok(EXPS.length === before.length + 1 && ei() === before.length, 'remove');
ok(throws(() => RY.Rooms.add(Object.assign({}, tmp, { id: 'ref' })), /already registered/), 'duplicate expedition id');
ok(throws(() => RY.Rooms.add(Object.assign({}, tmp, { id: 'noboss', rooms: [tmp.rooms[0]] })), /last room must be a boss/), 'last room must be a boss');
ok(throws(() => RY.Rooms.add(Object.assign({}, tmp, { id: 'noorder', order: undefined })), /numeric order/), 'order is required');
ok(throws(() => M.register({ id: 'Bad' }), /lowercase/), 'mod id must be lowercase');
ok(throws(() => M.register({ id: 'twox', symbols: { x: 'wall' } }), /taken/), 'symbol x is the barrel');
ok(throws(() => M.register({ id: 'twos', symbols: { S: 'wall' } }), /taken/), 'symbol S is a sentry');
ok(throws(() => M.register({ id: 'gate' }), /collides/), 'prefix expGate is built in');
ok(throws(() => M.register({ id: 'refx' }), /collides/), 'prefix expRefx collides with expRef');
ok(throws(() => M.register({ id: 'ref' }), /already/), 'duplicate mod id');
M.register({ id: 'zap', symbols: { u: 'wall' } });
ok(throws(() => M.of({ id: 'clash', mods: ['ref', 'zap'], rooms: [] }), /both claim row symbol "u"/), 'two mods of one expedition claim the same symbol');
ok(throws(() => M.of({ id: 'unknown', mods: ['nope'], rooms: [] }), /unknown mod/), 'unknown mod');
ok(M.of(EXPS[ei()]).map((m) => m.id).join() === 'sliders,ref', `mods of ref: ${M.of(EXPS[ei()]).map((m) => m.id)}`);
ok(CN.VERSION === 6, `protocol version ${CN.VERSION}`);
say('Rooms.add keeps order, ids, symbols and event prefixes are validated');

// every hook of the mod and its boss, counted; the dispatch keeps calling m[hook] so wrapping after registration works
const fired = {};
const wrap = (o, names, tag) => { for (const h of names) if (typeof o[h] === 'function') { const f = o[h]; fired[tag + h] = 0; o[h] = function (...a) { fired[tag + h]++; return f.apply(this, a); }; } };
wrap(REF, M.HOOKS.concat(['parse', 'room', 'run', 'pack', 'unpack', 'apply']), '');
wrap(BOSS, ['title', 'parse', 'init', 'step', 'phaseEnd', 'phaseStart', 'points', 'damage', 'hurt', 'die', 'affect', 'body', 'collide', 'reach', 'penalty', 'danger', 'pack', 'unpack', 'apply'], 'boss.');
const VIEW = M.view('ref'), SOUND = M.sound('ref');
wrap(VIEW, ['consume', 'update', 'drawFloor', 'drawWalls', 'drawAbove', 'drawMask', 'drawHud', 'reset', 'drawBoss', 'drawBossAbove', 'bossUpdate'], 'view.');
wrap(SOUND, ['sfx', 'loops', 'bossStep'], 'sound.');
wrap(SOUND.music, ['step'], 'music.');

// ---------------------------------------------------------------- 2. room parse errors
section('2. room parse errors');
for (let r = 0; r < 2; r++) ok(E.parseRoom(EXPS[ei()], r).errors.length === 0, `ref room ${r + 1}: ${E.parseRoom(EXPS[ei()], r).errors}`);
{
  const bad = JSON.parse(JSON.stringify(tmp));
  bad.id = 'refbad'; bad.mods = ['ref'];
  bad.rooms[0].ref = { period: 5 };
  bad.rooms[0].rows[2] = '..?..... ........ ........';
  bad.rooms[1].boss = { mod: 'ref', hp: -1 };
  bad.rooms[1].rows[3] = '..u..... ........ ........';
  RY.Rooms.add(bad);
  const e0 = E.parseRoom(bad, 0).errors, e1 = E.parseRoom(bad, 1).errors;
  ok(e0.includes('ref: period 5 (at least 20 ticks)') && e0.some((m) => /^symbol \? at/.test(m)), `room 1 errors: ${e0}`);
  ok(e1.includes('ref: pop-up walls in the boss room') && e1.includes('boss ref: hp -1'), `room 2 errors: ${e1}`);
  bad.rooms[1].boss = { mod: 'nobody' };
  bad.id = 'refbad2'; // parse results are cached by id
  ok(E.parseRoom(bad, 1).errors.includes('boss nobody is not a registered boss'), 'unknown boss mod');
  RY.Rooms.remove('refbad2');
}
say('mod parse errors, unknown symbols and boss config errors are reported per room');

// ---------------------------------------------------------------- 3. state: per room and per run
section('3. state');
const mk = (o) => E.create(ei(), Object.assign({ seed: 7 }, o));
{
  const sim = mk(), ex = sim.exp;
  ok(ex.ref && ex.ref.pops.size === 6 && ex.ref.fans.size === 6 && ex.ref.tar.size === 8 && ex.ref.dark, 'room state built from the rows and the room field');
  ok(JSON.stringify(ex.run.ref) === '{"kills":0}', 'run state created on start');
  const sentry = sim.tanks.find((t) => t.team === 'e');
  S.damageTank(sim, sentry, 99);
  ok(ex.run.ref.kills === 1, 'killed hook counts into the run state');
  ex.ref.flips = 99;
  // die: the room restarts with fresh room state and the run state it had on entry
  sim.player.alive = false; sim.status = 'lost';
  step(sim, EX.DEATH + 2);
  ok(ex.lives === 2 && ex.ref.flips < 99 && ex.run.ref.kills === 0, `restart: lives ${ex.lives}, flips ${ex.ref.flips}, kills ${ex.run.ref.kills}`);
  S.damageTank(sim, sim.tanks.find((t) => t.team === 'e'), 99);
  E.transition(sim, 'R');
  ok(ex.ri === 1 && ex.ref.pops.size === 0 && ex.run.ref.kills === 1, 'room change: new room state, run state carried');
  ex.run.ref.kills = 5;
  E.loadRoom(sim, 1, 'restart');
  ok(ex.run.ref.kills === 1, `restart in room 2 restores the entry value: ${ex.run.ref.kills}`);
  ok(mk().exp.run.ref.kills === 0, 'a new run starts from run()');
}
say('room state rebuilt on every load and restart; run state carried across rooms and restored on a restart');

// ---------------------------------------------------------------- 4. hooks in the Pop Yard
section('4. hooks');
// pop-up column at x 11, rows 3-5 and 10-12; fans row 7, x 6-11; tar rows 9-10, x 4-7
const yard = () => {
  const sim = mk({ invulnerable: true });
  for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
  sim.tanks = [sim.player];
  return sim;
};
const phase = (sim, up) => { sim.exp.clock = up ? 0 : 120; step(sim, 1); };
{
  const sim = yard(), ex = sim.exp, p = sim.player;
  phase(sim, true);
  ok(ex.ref.up && sim.grid[4][11] === TT.FLOOR, 'walls up; the grid keeps floor under them');
  ok(S.blockCell(sim, 11, 4) && S.solidPx(sim, px(11), px(4)) && E.overlapAt(sim, px(11) - 30, px(4), 12) && E.under(sim, 11, 4), 'block, solid, overlap and under see an up wall');
  p.x = px(9); p.y = px(4); p.hull = 0;
  step(sim, 40, { mx: 1, my: 0 });
  ok(p.x < 11 * CELL - p.r + 1 && ex.ref.bumps > 0, `a tank stops at the up wall (x ${p.x.toFixed(1)})`);
  const sh = S.spawnShell(sim, { x: px(8), y: px(4), ang: 0, speed: 4, ric: 1, owner: p.id, team: 'p' });
  step(sim, 30);
  ok(sh.vx < 0 || !sh.alive, 'a shell bounces off the up wall');
  const g = E.clipBeam(sim, { x0: px(8), y0: px(4), x1: px(16), y1: px(4), len: 8 * CELL });
  ok(g.x1 > 10.5 * CELL && g.x1 < 11 * CELL + 1, `beamStop cuts a beam at the wall (x1 ${g.x1.toFixed(1)})`);
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  ok(pen[4 * COLS + 11] >= 20 && E.danger(sim, px(11), px(4), 16, 0), 'AI penalty and danger on pop-up cells');
  const q = { x: px(11), y: px(4) + 2, r: 14, alive: true };
  E.eject(sim, q);
  ok(q.x < 11 * CELL - 13 || q.x > 12 * CELL + 13 || q.y < 4 * CELL - 13, `eject pushes a body out (${q.x.toFixed(1)}, ${q.y.toFixed(1)})`);
  ok(E.reach(sim, px(8), px(7), 10, 'air', 0) === 'ref' + Math.floor(ex.clock / 240) && E.reach(sim, px(8), px(7), 10, 'under', 0) === null, 'reach: the fan row hurts flying forms while the walls are up');
  phase(sim, false);
  ok(!ex.ref.up && !S.blockCell(sim, 11, 4) && !S.solidPx(sim, px(11), px(4)), 'walls down: nothing solid');
  p.x = px(9); p.y = px(4);
  step(sim, 70, { mx: 1, my: 0 });
  ok(p.x > 12 * CELL, `a tank drives through a lowered wall (x ${p.x.toFixed(1)})`);
}
{
  const sim = yard(), ex = sim.exp, p = sim.player;
  phase(sim, true);
  S.x.explode(sim, px(10), px(11), 60, { walls: true });
  step(sim, 1);
  ok(ex.ref.down > 100 && !ex.ref.up, 'a blast drops the walls');
}
{
  const sim = yard(), p = sim.player;
  p.x = px(7); p.y = px(7);
  const x0 = p.x;
  step(sim, 30);
  ok(p.x > x0 + 10, `the fan pushes a tank (${(p.x - x0).toFixed(1)} px in 30 ticks)`);
  const sh = S.spawnShell(sim, { x: px(6), y: px(7), ang: -1.2, speed: 4, ric: 0, owner: p.id, team: 'p' });
  step(sim, 2);
  ok(Math.atan2(sh.vy, sh.vx) > -1.2 + 0.05, `the fan bends a shell (angle ${Math.atan2(sh.vy, sh.vx).toFixed(2)})`);
}
{
  const drive = (y) => { const sim = yard(), p = sim.player; p.x = px(3); p.y = y; p.hull = 0; step(sim, 1); const x0 = p.x; step(sim, 60, { mx: 1, my: 0 }); return p.x - x0; };
  const tar = drive(px(9)), plain = drive(px(13));
  ok(tar < plain * 0.7, `tar slows a tank: ${tar.toFixed(1)} vs ${plain.toFixed(1)} px`);
}
{
  const sim = yard(), d = S.addTank(sim, 'drifter', px(5), px(9), 'e');
  d.grace = 0;
  step(sim, 200);
  ok(fired.penalty > 0 && fired.danger > 0 && fired.aiAdjust > 0, `AI hooks: penalty ${fired.penalty}, danger ${fired.danger}, aiAdjust ${fired.aiAdjust}`);
}
say('pop-up walls block tanks, shells and beams, drop to a blast; fan pushes tanks and bends shells; tar slows; AI sees all of it');

// ---------------------------------------------------------------- 5. render and audio halves
section('5. render and audio');
{
  RY.Audio.init();
  const sim = mk(), ctx = env.ctx;
  sim.exp.clock = 0; step(sim, 2);
  ok(M.consume({ type: 'expRefPop', up: true }, sim) && M.sfx('expRefPop', { up: true }) && !M.consume({ type: 'expBarrel' }, sim), 'events and sounds route to the mod by prefix');
  RY.RenderExp.consume({ type: 'expRefPulse', x: 1, y: 1 }, sim);
  RY.RenderExp.update(sim);
  RY.Render.drawWorld(ctx, sim);
  RY.RenderExp.drawHud(ctx, sim);
  RY.Audio.expScene(sim, true);
  RY.Audio.expStep({ root: 48, stab: [60, 64, 67] }, 4, 0, 0, 'game');
  RY.Render.reset();
  const want = ['view.consume', 'view.update', 'view.drawFloor', 'view.drawWalls', 'view.drawAbove', 'view.drawMask', 'view.drawHud', 'view.reset', 'sound.sfx', 'sound.loops', 'music.step'];
  ok(want.every((k) => fired[k] > 0), `render/audio layers: ${want.filter((k) => !fired[k])} never called`);
  const texts = env.drawn((c) => RY.Expedition.UI.drawHud(c, sim));
  ok(texts.includes('ROOM 1/2') && texts.includes('WALLS UP'), `HUD: ${texts.filter((s) => /ROOM|WALLS/.test(s))}`);
}
say('render layers, HUD element, sfx, loops and music layer reached');

// ---------------------------------------------------------------- 6. the boss
section('6. the boss');
const bossRoom = (o) => {
  const sim = mk(Object.assign({ invulnerable: true }, o));
  E.loadRoom(sim, 1, 'restart');
  return sim;
};
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss;
  ok(b.mod === 'ref' && b.state === 'dormant' && b.hp === 4 && b.phase === 1 && b.bars.join() === '4,3,4', 'boss created dormant, three barriers from boss.phases');
  let wake = null;
  for (let i = 0; i < 40 && !wake; i++) { step(sim, 1); wake = sim.events.find((e) => e.type === 'expBossWake'); }
  ok(wake && b.state === 'wake' && wake.x === BOSS.at.x, 'expBossWake at boss.at after boss.wake ticks');
  step(sim, 61);
  ok(b.state === 'fight', 'the boss steps itself from wake to fight');
  const bt = E.bossTitle(EXPS[ei()]);
  ok(bt.name === 'The Core' && RY.Expedition.UI.bossName(EXPS[ei()]) === 'THE CORE', 'title');
  const bar = env.drawn((c) => RY.Expedition.UI.drawBossBar(c, sim));
  ok(bar.includes('THE CORE') && bar.includes('barrier 1 / 3'), `boss bar: ${bar}`);
  // closed eye: no damage
  b.t = 100; step(sim, 1);
  ok(!b.open, 'eye closed');
  S.spawnShell(sim, { x: BOSS.at.x - 60, y: BOSS.at.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  step(sim, 20);
  ok(b.hp === 4, 'a closed weak point takes nothing');
  b.t = 179; step(sim, 1);
  ok(b.open, 'eye open');
  S.spawnShell(sim, { x: BOSS.at.x - 60, y: BOSS.at.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  let hit = null;
  for (let i = 0; i < 20 && !hit; i++) { step(sim, 1); hit = sim.events.find((e) => e.type === 'expBossHit'); }
  ok(b.hp === 2 && hit && hit.dmg === 2 && hit.pt === 1, `a shell into the open eye: hp ${b.hp}`);
  ok(E.under(sim, 22, 7) && !E.under(sim, 18, 7), 'the core is solid to burrowed and submerged forms');
  // the pulse hurts a grounded player and is a shot for flying forms
  sim.invulnerable = false; sim.player.x = BOSS.at.x - 80; sim.player.y = BOSS.at.y; sim.player.iframes = 0;
  b.t = 239; step(sim, 2);
  ok(sim.player.hp <= 0 || !sim.player.alive || sim.status === 'lost', 'the pulse hurts a grounded player');
  ok(E.reach(sim, BOSS.at.x - 80, BOSS.at.y, 10, 'air', 0) === 'core' + b.shot, 'and reaches a flying form');
  const pen = new Float64Array(COLS * ROWS); E.addPenalty(sim, pen);
  ok(pen[8 * COLS + 18] >= 10 && E.danger(sim, BOSS.at.x - 80, BOSS.at.y, 16, 0), 'boss AI penalty and danger');
  RY.RenderExp.update(sim); RY.Render.drawWorld(env.ctx, sim); RY.RenderExp.drawHud(env.ctx, sim);
  RY.Audio.expScene(sim, true); RY.Audio.bossStep(env.ctx, { root: 48, stab: [60, 64, 67] }, 0, 0, 0);
  ok(['view.drawBoss', 'view.drawBossAbove', 'view.bossUpdate', 'sound.bossStep'].every((k) => fired[k] > 0), 'the boss render and audio halves');
}
// every form and every damage kind reaches the weak point through the same strike()
{
  const step0 = BOSS.step;
  BOSS.step = (sim, b) => { b.open = true; };
  const plan = [['fire', { fire: true }], ['primary', { primary: 'tap' }], ['secondary', { secondary: 'tap', secondaryHeld: true }], ['space', { space: 'tap', spaceHeld: 'half' }], ['shift', { shift: 'tap', mine: 'tap' }], ['burst', { fire: 'half' }]];
  const want = { tank: ['shell'], colossus: ['blast', 'power'], lumen: ['beam', 'power', 'blast'], wyrm: ['power'], behemoth: ['beam', 'stun'], dragon: ['power', 'cone'] };
  const kinds = new Set();
  for (const form of Object.keys(want)) {
    const sim = bossRoom({ mode: form === 'tank' ? 'campaign' : 'director' }), b = sim.exp.boss, p = sim.player;
    b.state = 'fight'; b.hp = b.max = 1e6; b.hits = {};
    if (form !== 'tank') { S.step(sim, { formKey: form }); step(sim, 200); }
    for (const [, keys] of plan) {
      p.x = BOSS.at.x - 140; p.y = BOSS.at.y;
      for (let k = 0; k < 250; k++) {
        const inp = { ax: BOSS.at.x, ay: BOSS.at.y, mx: 0, my: 0 };
        for (const [n, v] of Object.entries(keys)) inp[n] = v === true || (v === 'tap' && k % 60 === 0) || (v === 'half' && k % 40 < 20);
        E.update(sim, inp);
      }
    }
    const got = Object.keys(b.hits);
    got.forEach((k) => kinds.add(k));
    ok(p.form === (form === 'tank' ? 'tank' : form) && want[form].every((k) => b.hits[k] > 0), `${form}: hit the eye with ${JSON.stringify(b.hits)}, expected ${want[form]}`);
  }
  ok(['shell', 'blast', 'power', 'beam', 'cone', 'stun'].every((k) => kinds.has(k)), `damage kinds seen: ${[...kinds]}`);
  BOSS.step = step0;
}
// barriers: each phase has its own hit points, a broken one starts the mod's transition beat, the last one wins the run
{
  const sim = bossRoom(), ex = sim.exp, b = ex.boss, breaks = [], starts = [];
  const note = () => { for (const e of sim.events) { if (e.type === 'expBossBreak') breaks.push(e.phase); if (e.type === 'expBossPhase') starts.push(e.phase); } };
  const tick = (n) => { for (let i = 0; i < n; i++) { step(sim, 1); note(); } };
  const blast = () => { sim.events.length = 0; const n = E.strikeAt(sim, b.x, b.y, 30, 'blast'); note(); return n; };
  b.state = 'fight'; b.t = 0; tick(1);
  b.hp = 1; blast();
  ok(b.hp === 0 && b.phase === 1 && b.trans === 90 && b.away && breaks.join() === '1', 'barrier 1 broke: 2 damage on 1 hp does not carry over');
  tick(1);
  ok(breaks.join() === '1' && blast() === 0 && b.hp === 0, 'the transition blocks damage');
  ok(sim.grid[4][8] === TT.WALL && sim.tanks.some((t) => t.type === 'drifter' && t.alive), 'the transition reshaped the arena and called in a tank');
  tick(89);
  const hulk = b.tank;
  ok(b.phase === 2 && b.trans === 0 && b.hp === 3 && b.max === 3 && hulk && hulk.alive && hulk.type === 'refhulk' && ex.state === 'play', 'phase 2: the Hulk, a boss tank');
  ok(E.bossPoints(sim).length === 0 && blast() === 0, 'the Hulk has no weak points');
  S.spawnShell(sim, { x: hulk.x - 70, y: hulk.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
  for (let i = 0; i < 30 && b.hp === 3; i++) tick(1);
  ok(b.hp === 2 && hulk.alive && hulk.hp === EX.BOSS_TANK_HP, `a shell on the Hulk's tank is boss damage: hp ${b.hp}`);
  hulk.iframes = 0; S.damageTank(sim, hulk, 5); tick(1);
  ok(b.hp === 1, `damage('tank', n) caps a 5-hit to 1: hp ${b.hp}`);
  hulk.iframes = 0; S.damageTank(sim, hulk, 1); tick(1);
  ok(breaks.join() === '1,2' && !hulk.alive && !b.tank && ex.state === 'play', 'barrier 2 broke, the Hulk left');
  tick(90);
  ok(b.phase === 3 && b.form === 'orb' && b.hp === 4 && starts.join() === '2,3', `phase order ${starts}`);
  const a0 = E.bossPoints(sim)[0]; tick(10); const a1 = E.bossPoints(sim)[0];
  ok(a0 && a1 && Math.hypot(a1.x - a0.x, a1.y - a0.y) > 10, 'the Orb\'s weak point moves with it');
  b.t = 400; tick(1);
  ok(b.away && E.bossPoints(sim).length === 0 && blast() === 0 && E.bossTargets(sim).length === 0, 'diving: untouchable and no target');
  b.t = 0; tick(1);
  ok(!b.away && E.bossTargets(sim).length === 1, 'surfaced');
  const x0 = b.x; E.bossAffect(sim, 'pull', { x: b.x - 100, y: b.y, r: 60 });
  ok(b.x < x0, 'the Sinkhole drags the Orb (affect pull)');
  E.bossAffect(sim, 'stun', { x: b.x, y: b.y, r: 100 });
  ok(b.stun === 60, 'the Bellow stuns the Orb (affect stun)');
  const q = S.addTank(sim, 'drifter', b.x + 5, b.y, 'e'); q.frozen = true; S.resolveWalls(sim, q);
  ok(Math.hypot(q.x - b.x, q.y - b.y) >= 20 + q.r - 0.01, 'the Orb\'s body pushes tanks out (boss.collide)');
  b.hp = 1; blast();
  ok(b.state === 'dead' && fired['boss.die'] > 0, 'the last barrier: die()');
  tick(1);
  ok(ex.state === 'complete' && sim.status === 'won', `won only after the last barrier: ${ex.state}`);
}
say('wake, title, bar, closed and open weak point, body, pulse, AI; six forms; three barriers with transitions; win');

// ---------------------------------------------------------------- 7. select screen and How to Play
section('7. select screen');
{
  const UI = RY.Expedition.UI;
  UI.open(); UI.setSel(ei());
  const t = env.drawn((c) => UI.draw(c));
  ok(['Reference Yard', 'THE CORE', 'Pop-up walls', 'Test only', `${EXPS.length} / ${EXPS.length}`, 'best room 1 / 2'].every((s) => t.includes(s)) || ['Reference Yard', 'THE CORE', 'Pop-up walls', 'Test only', `${EXPS.length} / ${EXPS.length}`, 'not attempted'].every((s) => t.includes(s)), `card texts: ${t.filter((s) => /Ref|CORE|Pop|Test|\/|attempt/.test(s))}`);
  ok(!t.includes('Staple Row Freight'), 'page 2 shows only its own card');
  UI.setSel(2); UI.ui.slide = null;
  const t2 = env.drawn((c) => UI.draw(c));
  ok(t2.includes('Staple Row Freight') && t2.includes(`3 / ${EXPS.length}`) && !t2.includes('Reference Yard'), 'page 1');
  const how = env.drawn((c) => RY.HowTo.sections().find((q) => q.id === 'expeditions').draw(c, 40, 100, 900));
  ok(how.includes('Pop-up walls'), 'How to Play line from the mod');
}
say('the fourth expedition pages in with its tag, boss and indicator');

// ---------------------------------------------------------------- 8. co-op round trip
section('8. co-op');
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
  host.setMode('exp'); host.choose(ei()); run(600);
  host.invulnerable = true; host.startRun(); confirm = true;
  ok(run(6000, () => host.phase === 'play' && guest.phase === 'play'), 'co-op run started');
  const hx = () => host.sim.exp, gx = () => guest.mirror.exp;
  ok(gx().ref && gx().ref.pops.size === 6, 'the mirror builds the room state');
  hx().clock = 0;
  ok(run(3000, () => hx().ref.flips >= 2 && gx().ref.flips === hx().ref.flips && gx().ref.up === hx().ref.up), `mod state on the guest: host flips ${hx().ref.flips} up ${hx().ref.up}, guest ${gx().ref.flips} ${gx().ref.up}`);
  ok(seen.some((e) => e.type === 'expRefPop') && gx().ref.lastPop !== undefined, 'mod events reach the guest and its apply()');
  // into the boss room
  for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(host.sim, t, 99);
  const pt = { x: COLS * CELL + 6, y: 7.5 * CELL };
  Object.assign(host.sim.players[0], pt);
  ok(run(3000, () => hx().ri === 1 && guest.xr.ri === 1 && !guest.slideT), 'both in the boss room');
  run(2500, () => hx().boss.state === 'fight' && gx().boss && gx().boss.state === 'fight');
  ok(gx().boss.mod === 'ref' && gx().boss.state === 'fight', `boss state on the guest: ${gx().boss && gx().boss.state}`);
  hx().boss.hp = 2;
  run(1500, () => gx().boss.hp === 2);
  ok(gx().boss.hp === 2 && gx().boss.open === hx().boss.open, 'boss pack/unpack');
  // the guest follows the barriers: same phase, the transition, then the next phase
  const gs = new Set();
  watch = () => { const g = gx().boss; if (g) gs.add(g.phase + (g.trans > 0 ? 't' : '')); };
  const shoot = (x, y) => S.spawnShell(host.sim, { x: x - 60, y, ang: 0, speed: 4.8, ric: 0, owner: host.sim.player.id, team: 'p' });
  hx().boss.t = 0; hx().boss.open = true; shoot(BOSS.at.x, BOSS.at.y);
  ok(run(3000, () => gx().boss.phase === 2 && hx().boss.phase === 2 && gx().boss.form === 'hulk') && gs.has('1t'), `guest phases ${[...gs]}`);
  ok(guest.tobj && [...guest.tobj.values()].some((t) => t.type === 'refhulk'), 'the Hulk tank reaches the guest (type registered after coop.js)');
  ok(guest.mirror.grid[4][8] === TT.WALL, 'the arena change reached the guest through boss.apply');
  const hb = hx().boss; hb.hp = 1; hb.tank.iframes = 0; S.damageTank(host.sim, hb.tank, 1);
  ok(run(4000, () => gx().boss.phase === 3 && gx().boss.trans === 0) && gs.has('2t'), `guest phase 3: ${[...gs]}`);
  hb.hp = 1; hb.stun = 9999;
  shoot(hb.x, hb.y);
  ok(run(6000, () => host.phase === 'victory' && guest.phase === 'victory'), `run won on both sides: ${host.phase} ${guest.phase}`);
  const res = host.info && host.info.res;
  ok(res && res.won && res.bossName === 'The Core' && res.rooms === 2, `end info: ${JSON.stringify(res && { won: res.won, bossName: res.bossName, rooms: res.rooms })}`);
  ok(['expBossHit', 'expBossBreak', 'expBossPhase', 'expRefShift', 'expRefDown'].every((t) => seen.some((e) => e.type === t)), `boss events reached the guest: ${[...new Set(seen.map((e) => e.type))]}`);
}
say('mod state, events, boss state and the end info reach the guest');

// ---------------------------------------------------------------- every hook fired
section('9. coverage');
const never = Object.keys(fired).filter((k) => !fired[k]);
ok(never.length === 0, `never called: ${never}`);
say(`${Object.keys(fired).length} hooks and layers called`);

console.log(failures ? `\nEXP MODS FAILED (${failures} of ${checks} checks)` : `\nEXP MODS PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
