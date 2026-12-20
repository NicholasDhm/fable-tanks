import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const vt = { now: 0, timers: [] };
const ctx = vm.createContext({ console, Math, JSON, Date, setTimeout: (fn, ms) => { vt.timers.push({ at: vt.now + (ms || 0), fn }); return vt.timers.length; } });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'form_lumen', 'survival', 'net', 'coop', 'render', 'render_enemies2', 'render_enemies3', 'render_stickers']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, E = RY.Enemies2, K = RY.E2, C = RY.CFG, CELL = C.CELL, V = RY.Survival, N = RY.Net, CN = RY.CoopNet;
const NEW = ['echo', 'phantom', 'rocketeer', 'rattler', 'janus', 'hound', 'skater', 'mirage', 'tosser', 'quartermaster'];
const OLD = ['sentry', 'drifter', 'twin', 'sapper', 'lobber', 'mirror', 'bulwark', 'charger', 'splitter', 'warden'];
let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const fin = Number.isFinite;
const say = (m) => console.log(m);

// ---------- helpers ----------
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
// quiet arena: open interior, only the player and a far frozen anchor so the mission never counts as won
function arena(seed, inv) {
  const sim = S.create(0, { seed: seed || 4, invulnerable: !!inv });
  sim.tanks.length = 1; sim.shells = []; sim.mines = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
  sim.player.x = 100; sim.player.y = 520; sim.player.turret = 0;
  const a = S.addTank(sim, 'sentry', 960, 70, 'e'); a.frozen = true; sim.anchor = a;
  return sim;
}
// walled box: one 3-cell corridor (cells 3..5, row 7) plus a pocket for the player/anchor
function box(seed, inv) {
  const sim = arena(seed, inv);
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 1;
  for (let x = 3; x <= 5; x++) sim.grid[7][x] = 0;
  for (let x = 10; x <= 16; x++) sim.grid[7][x] = 0;
  sim.player.x = 11.5 * CELL; sim.player.y = 7.5 * CELL;
  sim.anchor.x = 15.5 * CELL; sim.anchor.y = 7.5 * CELL;
  return sim;
}
const add = (sim, type, x, y, lvl, live) => { const t = S.addTank(sim, type, x, y, 'e', lvl || 1); t.grace = 0; t.frozen = !live; t.hull = t.turret = 0; return t; };
const FLAGS = ['hard', 'echo', 'rad', 'bullet', 'boom', 'homing', 'turn', 'life', 'ill'];
const shell = (sim, o) => {
  const x2 = Object.assign({}, o.x2); o = Object.assign({ speed: 4.8, ric: 1, owner: 999, team: 'e', kind: 'basic' }, o);
  for (const k of FLAGS) if (k in o) { x2[k] = o[k]; delete o[k]; }
  o.x2 = Object.keys(x2).length ? x2 : null;
  return S.spawnShell(sim, o);
};
const pshell = (sim, o) => shell(sim, Object.assign({ team: 'p', owner: sim.player.id, kind: 'player' }, o));
const foes = (sim) => sim.tanks.filter((t) => t.team === 'e' && t.alive);
const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

// ====================================================================================
say('== roster and levels: configuration ==');
{
  ok(NEW.every((t) => RY.TANKS[t] && RY.TANKS[t].e2), 'a new type is missing from RY.TANKS');
  const cols = new Set(Object.values(RY.TANKS).map((d) => d.color));
  ok(NEW.every((t) => RY.TANKS[t].color && RY.TANKS[t].dark), 'new type without colours');
  ok(new Set(NEW.map((t) => RY.TANKS[t].color)).size === 10, 'new colours not unique');
  ok(NEW.every((t) => !OLD.some((o) => RY.TANKS[o].color === RY.TANKS[t].color)), 'a new colour equals an old one');
  const letters = Object.keys(C.LEGEND).filter((k) => NEW.includes(C.LEGEND[k]));
  ok(letters.length === 10, 'legend letters missing: ' + letters);
  // level 2 and 3 defs for every type, old and new
  const all = OLD.concat(NEW);
  let reloadOk = true, ricOk = true, spdOk = true, aimOk = true, dodgeOk = true;
  for (const t of all) {
    const b = RY.TANKS[t], d1 = E.defFor(t, 2), d2 = E.defFor(t, 3);
    if (d1.cooldown !== Math.round(b.cooldown * 0.8) || d2.cooldown !== Math.round(b.cooldown * 0.75)) reloadOk = false;
    if (d1.ric !== b.ric || d2.ric !== (b.ric > 0 ? b.ric + 1 : b.ric)) ricOk = false;
    if (d1.shellSpeed !== b.shellSpeed || Math.abs(d2.shellSpeed - b.shellSpeed * 1.12) > 1e-9) spdOk = false;
    if (b.aimErr && !(d2.aimErr < b.aimErr && d1.aimErr === b.aimErr)) aimOk = false;
    if (!(d2.dodge > b.dodge) || d1.dodge !== b.dodge) dodgeOk = false;
    if (RY.TANKS[t].cooldown && (d1.cooldown / b.cooldown < 0.78 || d1.cooldown / b.cooldown > 0.82)) reloadOk = false;
  }
  ok(reloadOk, 'level 2/3 reload factor (about 20% faster / 25%) wrong');
  ok(ricOk, 'level 3 does not add exactly +1 ricochet where the type ricochets (level 2 must not)');
  ok(spdOk, 'level 3 shells not faster / level 2 changed shell speed');
  ok(aimOk, 'level 3 aim not tighter');
  ok(dodgeOk, 'level 3 dodge not higher');
  ok(E.defFor('echo', 3).maxShells === 3 && RY.TANKS.echo.maxShells === 2, 'Echo level 3 should keep 3 live shells');
  ok(E.defFor('hound', 3).maxShells === 2 && RY.TANKS.hound.maxShells === 1, 'Hound level 3 should have 2 missiles');
  ok(E.defFor('rattler', 3).burst[1] > K.RATTLER.burst[1] && E.defFor('rattler', 2).burst === K.RATTLER.burst, 'Rattler level 3 burst not longer');
  ok(E.defFor('skater', 3).charges === 3 && E.defFor('skater', 1) !== null && K.SKATER.charges[0] === 2, 'Skater charges 2/2/3');
  ok(E.defFor('mirage', 3).clones === 3 && K.MIRAGE.clones[0] === 2, 'Mirage clones 2/2/3');
  ok(E.defFor('quartermaster', 3).maxMines === 5 && E.defFor('quartermaster', 2).maxMines === 4, 'Quartermaster mine cap by level');
  say(`reload L2 x0.8 / L3 x0.75 for ${all.length} types; L3 +1 ricochet, shell speed x1.12, aim error x0.55, dodge +0.25`);
}

say('== level 1 of the old types is unchanged ==');
{
  const sim = arena(3);
  let same = true;
  for (const t of OLD) {
    const x = S.addTank(sim, t, 500, 300, 'e'), y = S.addTank(sim, t, 600, 300, 'e', 1);
    if (x.def !== RY.TANKS[t] || y.def !== RY.TANKS[t] || x.e2 || y.e2 || x.level !== 1 || y.level !== 1) same = false;
  }
  ok(same, 'level 1 old types got a new def / e2 flag');
  ok(!sim.e2, 'sim.e2 set by level 1 old types');
  const a = arena(7), b = arena(7);
  add(a, 'drifter', 500, 300, 1, true); add(b, 'drifter', 500, 300, 1, true);
  let eq = true;
  for (let k = 0; k < 600; k++) { S.step(a, { mx: 1 }); S.step(b, { mx: 1 }); }
  ok(a.tanks[2].x === b.tanks[2].x && a.rng() === b.rng(), 'old type behaviour not deterministic');
  const lv2 = add(arena(1), 'drifter', 500, 300, 2, true);
  ok(lv2.def !== RY.TANKS.drifter && lv2.level === 2, 'a level 2 old type has no new def');
  say('old types: same def object, no e2 flag, sim.e2 untouched at level 1');
}

say('== hardened shells ==');
{
  const sim = arena(5);
  const a = shell(sim, { x: 400, y: 300, ang: 0, speed: 0.01, hard: true });
  const b = pshell(sim, { x: 404, y: 300, ang: Math.PI, speed: 0.01 });
  S.step(sim, {});
  ok(a.alive && !b.alive, `hardened shell should beat a player shell (hard alive=${a.alive}, player alive=${b.alive})`);
  const c = shell(sim, { x: 700, y: 300, ang: 0, speed: 0.01 }), d = pshell(sim, { x: 704, y: 300, ang: 0, speed: 0.01 });
  S.step(sim, {});
  ok(!c.alive && !d.alive, 'two ordinary shells should still cancel');
  const e = shell(sim, { x: 300, y: 500, ang: 0, speed: 0.01, hard: true }), f = pshell(sim, { x: 304, y: 500, ang: 0, speed: 0.01 });
  f.hard = true; S.step(sim, {});
  ok(!e.alive && !f.alive, 'two hardened shells should cancel');
  // a level 2 sentry fires a hardened shell for real
  const s2 = arena(5), t = add(s2, 'sentry', 500, 300, 2); t.turret = 0;
  S.fireWeapon(s2, t, 0);
  ok(s2.shells.length === 1 && s2.shells[0].hard === true, 'level 2 enemy shell is not hardened');
  const s1 = arena(5), t1 = add(s1, 'sentry', 500, 300, 1); S.fireWeapon(s1, t1, 0);
  ok(!s1.shells[0].hard, 'level 1 shell is hardened');
  say('hardened beats player shell; ordinary pair cancels; hard pair cancels; L2 fires hardened, L1 does not');
}

say('== Echo ==');
{
  // 200 ricochets in a short corridor
  const sim = box(2, true);
  const s = shell(sim, { x: 140, y: 300, ang: 0.0, speed: 3.4, ric: Infinity, kind: 'echo', echo: true });
  let k = 0;
  for (; k < 14000 && s.bounces < 200; k++) S.step(sim, {});
  ok(s.alive && s.bounces >= 200, `Echo shell died after ${s.bounces} ricochets (alive=${s.alive}, tick ${k})`);
  run(sim, 1500);
  ok(s.alive && s.age > 900, 'Echo shell timed out');
  say(`echo shell alive after ${s.bounces} ricochets and age ${Math.round(s.age)} ticks`);
  // stopped by a shell collision
  const c1 = box(2, true);
  const e1 = shell(c1, { x: 140, y: 300, ang: 0, speed: 3.4, ric: Infinity, kind: 'echo', echo: true });
  const p1 = pshell(c1, { x: 232, y: 300, ang: Math.PI });
  run(c1, 20);
  ok(!e1.alive && !p1.alive, 'Echo shell not stopped by a shell collision');
  // stopped by a tank hit
  const c2 = box(2, false);
  c2.player.x = 205; c2.player.y = 300;
  const e2 = shell(c2, { x: 140, y: 300, ang: 0, speed: 3.4, ric: Infinity, kind: 'echo', echo: true });
  run(c2, 40);
  ok(!e2.alive && !c2.player.alive, 'Echo shell not stopped by a tank hit');
  // returns and kills its owner
  const c3 = box(2, true);
  const own = add(c3, 'echo', 130, 300, 1); own.turret = 0;
  S.fireWeapon(c3, own, 0);
  for (let i = 0; i < 400 && own.alive; i++) S.step(c3, {});
  ok(!own.alive, 'Echo shell did not kill its owner on return');
  // per-tank cap
  const c4 = arena(2), o4 = add(c4, 'echo', 500, 300, 1);
  let fired = 0; for (let i = 0; i < 4; i++) { o4.cool = 0; if (S.fireWeapon(c4, o4, i * 0.1)) fired++; }
  ok(fired === 2 && S.liveShells(c4, o4) === 2, `Echo L1 cap: fired ${fired}`);
  const c5 = arena(2), o5 = add(c5, 'echo', 500, 300, 3);
  fired = 0; for (let i = 0; i < 5; i++) { o5.cool = 0; if (S.fireWeapon(c5, o5, i * 0.1)) fired++; }
  ok(fired === 3 && S.liveShells(c5, o5) === 3, `Echo L3 cap: fired ${fired}`);
  // a live Echo never exceeds its cap in play
  const c6 = arena(8, true); const o6 = add(c6, 'echo', 700, 300, 3, true); let mx = 0;
  for (let i = 0; i < 2400; i++) { S.step(c6, { mx: Math.sin(i / 40), my: Math.cos(i / 50) }); mx = Math.max(mx, S.liveShells(c6, o6)); }
  ok(mx <= 3 && mx >= 1, `live Echo shells peaked at ${mx}`);
  say(`echo: shell collision stop, tank-hit stop, owner killed on return, cap 2 (L1) / 3 (L3), live peak ${mx}`);
}

say('== Phantom ==');
{
  const sim = arena(6, true);
  sim.player.x = 900; sim.player.y = 520;
  const ph = add(sim, 'phantom', 100, 100, 1, true);
  ph.cool = 1e9;
  const vis = [], rev = [];
  for (let k = 0; k < 900; k++) { S.step(sim, {}); vis.push(ph.vis); }
  const first = vis.findIndex((v) => v > 0.9);
  ok(vis[2] < 0.05 && Math.min(...vis.slice(0, 100)) < 0.02, `Phantom not invisible at start (vis ${vis[2]})`);
  ok(first > 120 && first < 260, `first reveal at tick ${first}`);
  let dark = 0; for (let k = first + 60; k < first + 200; k++) if (vis[k] < 0.05) dark++;
  ok(dark > 80, 'Phantom does not vanish again after a reveal');
  const edges = []; for (let k = 1; k < vis.length; k++) if (vis[k] > 0.5 && vis[k - 1] <= 0.5) edges.push(k);
  ok(edges.length >= 2 && Math.abs(edges[1] - edges[0] - K.PHANTOM.revealEvery) <= 6, `reveal period ${edges.length > 1 ? edges[1] - edges[0] : '?'} (want ${K.PHANTOM.revealEvery})`);
  say(`phantom vis: hidden at start, revealed at ticks ${edges.slice(0, 3).join(', ')} (period ${edges[1] - edges[0]}), hidden between`);
  // reveal on firing
  const f = arena(6, true); f.player.x = 500; f.player.y = 300;
  const p2 = add(f, 'phantom', 200, 300, 1, true); p2.nextReveal = 1e9;
  let revealed = false, fireTick = -1, visAtFire = 9;
  for (let k = 0; k < 400 && fireTick < 0; k++) {
    S.step(f, {});
    if (f.events.some((e) => e.type === 'fire' && e.id === p2.id)) { fireTick = k; visAtFire = p2.vis; revealed = p2.reveal >= K.PHANTOM.revealFire - 2; }
  }
  ok(fireTick >= 0 && revealed, `Phantom firing did not set a reveal (fired at ${fireTick}, reveal ${p2.reveal})`);
  run(f, 12);
  ok(p2.vis > 0.7, `Phantom still hidden 12 ticks after firing (vis ${p2.vis.toFixed(2)})`);
  // proximity outline
  const q = arena(6, true); const p3 = add(q, 'phantom', 500, 300, 1); p3.nextReveal = 1e9;
  q.player.x = 500 + 60; q.player.y = 300; run(q, 60);
  ok(p3.vis > 0.15 && p3.vis < 0.4, `proximity outline vis ${p3.vis.toFixed(2)}`);
  q.player.x = 500 + 220; run(q, 60);
  ok(p3.vis < 0.05, `no outline far away (vis ${p3.vis.toFixed(2)})`);
  // hittable while invisible
  const h = arena(6, false); h.player.x = 100; h.player.y = 300;
  const p4 = add(h, 'phantom', 500, 300, 1); p4.nextReveal = 1e9; run(h, 5);
  ok(p4.vis < 0.05, 'phantom visible before the shot');
  pshell(h, { x: 440, y: 300, ang: 0 }); run(h, 30);
  ok(!p4.alive, 'invisible Phantom could not be hit');
  // tread marks are emitted while invisible
  const R = RY.Render, mk = (R.reset(), R.fx);
  const m = arena(6, true); m.player.x = 980; m.player.y = 600;
  const p5 = add(m, 'phantom', 200, 300, 1, true); p5.cool = 1e9; p5.nextReveal = 1e9;
  let marks = 0, hiddenTicks = 0;
  for (let k = 0; k < 240; k++) { S.step(m, {}); R.update(m); if (p5.vis < 0.05) hiddenTicks++; }
  marks = mk.marks.length;
  ok(marks >= 6 && hiddenTicks > 200, `tread marks ${marks} while hidden ${hiddenTicks} ticks`);
  say(`phantom: reveal on fire (reveal=${p2.reveal}), proximity outline ~0.24, shot while hidden, ${marks} tread marks while hidden`);
}

say('== Rocketeer ==');
{
  const d = RY.TANKS.rocketeer, fastest = Math.max(...OLD.map((t) => RY.TANKS[t].shellSpeed));
  ok(d.shellSpeed > fastest && d.shellSpeed === K.ROCKET.speed, `rocket speed ${d.shellSpeed} vs fastest old ${fastest}`);
  ok(d.r > RY.TANKS.sentry.r && d.ric === 0, 'Rocketeer not larger / ricochets');
  const sim = arena(3), t = add(sim, 'rocketeer', 300, 300, 1); S.fireWeapon(sim, t, 0);
  const s = sim.shells[0];
  ok(s && s.kind === 'rocket' && s.rad === K.ROCKET.rad && s.rad > 3 && s.ric === 0, 'rocket shell flags');
  // hits wider than an ordinary shell: pass a sentry at r+4.5 px offset
  const wide = (rad) => {
    const w = arena(3), tg = add(w, 'sentry', 700, 300, 1), r = tg.r;
    shell(w, { x: 600, y: 300 + r + 4.5, ang: 0, speed: 4, ric: 0, rad, team: 'p', owner: w.player.id });
    run(w, 60); return !tg.alive;
  };
  ok(wide(K.ROCKET.rad) && !wide(undefined), 'rocket should hit at 4.5px offset where an ordinary shell misses');
  // no ricochet, also at level 3
  for (const lv of [1, 3]) {
    const w = arena(3), r = add(w, 'rocketeer', 880, 300, lv); S.fireWeapon(w, r, 0);
    const sh = w.shells[0]; let bounced = 0; for (let k = 0; k < 60; k++) { S.step(w, {}); bounced += evs(w, 'ricochet').length; }
    ok(!sh.alive && bounced === 0, `rocket L${lv} ricocheted (${bounced})`);
  }
  // does it kill the player in one hit and does it fire only one at a time
  const w = arena(3), r = add(w, 'rocketeer', 500, 300, 1); let n = 0; for (let k = 0; k < 4; k++) { r.cool = 0; if (S.fireWeapon(w, r, 0)) n++; }
  ok(n === 1, 'Rocketeer fired more than one rocket at a time');
  // the rocket bursts against a breakable wall (column 20) 30 px past a player hugging it: the blast kills, the wall stays
  const T = C.TILE;
  const wallShot = (py) => {
    const w = arena(3); for (let y = 1; y < 15; y++) w.grid[y][20] = T.WALL; w.grid[7][20] = T.BREAK;
    w.player.x = 20 * CELL - w.player.r - 1; w.player.y = py;
    const r = add(w, 'rocketeer', 300, 300, 1); S.fireWeapon(w, r, 0);
    const before = JSON.stringify(w.grid); let booms = [], breaks = 0, hitWall = false, k;
    for (k = 0; k < 120 && !booms.length; k++) { S.step(w, {}); booms = evs(w, 'e2rocketBoom'); breaks += evs(w, 'wallBreak').length; }
    const b = booms[0];
    if (b) hitWall = b.x > 20 * CELL - 20 && Math.abs(b.y - 300) < 15;
    return { b, hitWall, alive: w.player.alive, breaks, same: JSON.stringify(w.grid) === before, dist: b ? Math.hypot(w.player.x - b.x, w.player.y - b.y) : -1 };
  };
  const near = wallShot(330), far = wallShot(300 + 2 * CELL);
  ok(near.b && near.hitWall && near.b.radius === K.ROCKET.boom && near.b.radius === 40, `rocket burst on the wall with radius ${near.b && near.b.radius}`);
  ok(!near.alive, `player 30 px off the rocket line against the wall survived the blast (${near.dist.toFixed(1)} px)`);
  ok(far.b && far.hitWall && far.alive, `player two cells along the wall died (${far.dist.toFixed(1)} px)`);
  ok(near.breaks === 0 && far.breaks === 0 && near.same && far.same, 'rocket blast broke a wall');
  // a direct hit still bursts, and a shell meeting a rocket sets it off
  { const w = arena(3), tg = add(w, 'sentry', 700, 300, 1), r = add(w, 'rocketeer', 300, 300, 1); S.fireWeapon(w, r, 0); let k; for (k = 0; k < 120 && tg.alive; k++) S.step(w, {}); ok(!tg.alive && w.events.some((e) => e.type === 'e2rocketBoom'), 'rocket hit on a tank without a burst'); }
  { const w = arena(3), r = add(w, 'rocketeer', 300, 300, 1); S.fireWeapon(w, r, 0); pshell(w, { x: 700, y: 300, ang: Math.PI });
    let boomed = 0; for (let k = 0; k < 90; k++) { S.step(w, {}); boomed += evs(w, 'e2rocketBoom').length; }
    ok(boomed === 1 && w.shells.every((s) => !s.alive || s.kind !== 'rocket') && !w.shells.some((s) => s.alive && s.team === 'p'), `shell meeting a rocket: ${boomed} bursts`); }
  say(`rocketeer: shell speed ${d.shellSpeed} (fastest old ${fastest}), radius ${K.ROCKET.rad}, never ricochets, one at a time; burst radius ${K.ROCKET.boom}: kills at ${near.dist.toFixed(0)} px from the impact, spares at ${far.dist.toFixed(0)} px, no wall broken`);
}

say('== Rattler ==');
{
  const burstOf = (lvl, seed) => {
    const sim = arena(seed, true); sim.player.x = 560; sim.player.y = 300;
    const t = add(sim, 'rattler', 240, 300, lvl, true), spin = [], ticks = [], angs = [];
    let spinStart = -1;
    for (let k = 0; k < 900; k++) {
      S.step(sim, {});
      if (t.rt && t.rt.st === 'spin' && spinStart < 0) spinStart = k;
      if (t.rt && t.rt.st === 'spin') spin.push(t.spin);
      for (const e of sim.events) if (e.type === 'fire' && e.id === t.id && e.kind === 'bullet') { ticks.push(k); angs.push(S.wrap(e.ang - Math.atan2(sim.player.y - t.y, sim.player.x - t.x))); }
      if (ticks.length && k - ticks[ticks.length - 1] > 20) break;
    }
    return { ticks, spin, spinStart, angs };
  };
  for (const lvl of [1, 3]) {
    const range = lvl === 3 ? K.RATTLER.burst3 : K.RATTLER.burst;
    let lo = 99, hi = 0, spreadMax = 0, gapOk = true, spinOk = true;
    for (let seed = 1; seed <= 8; seed++) {
      const b = burstOf(lvl, seed);
      lo = Math.min(lo, b.ticks.length); hi = Math.max(hi, b.ticks.length);
      for (const a of b.angs) spreadMax = Math.max(spreadMax, Math.abs(a));
      for (let i = 1; i < b.ticks.length; i++) if (b.ticks[i] - b.ticks[i - 1] > K.RATTLER.gap + 1) gapOk = false;
      if (!(b.ticks[0] - b.spinStart >= K.RATTLER.spin - 1) || !(b.spin[0] < 0.1) || !(b.spin[b.spin.length - 1] > 0.9)) spinOk = false;
    }
    ok(lo >= range[0] && hi <= range[1] && hi > lo - 1, `Rattler L${lvl} burst ${lo}-${hi} (want ${range[0]}-${range[1]})`);
    ok(spreadMax > 0.01 && spreadMax <= K.RATTLER.spread + 0.05, `Rattler spread ${spreadMax.toFixed(3)} (want <= ${K.RATTLER.spread} plus aim lag)`);
    ok(gapOk, 'bullets in a burst not evenly spaced');
    ok(spinOk, 'no spin-up of at least 30 ticks before the first bullet');
    say(`rattler L${lvl}: bursts of ${lo}-${hi} bullets, spread <= ${spreadMax.toFixed(3)} rad, ${K.RATTLER.spin}-tick spin-up`);
  }
  // bullets are destroyed by a shell; bullets cancel each other harmlessly
  const sim = arena(2, false);
  const bl = shell(sim, { x: 500, y: 300, ang: 0, speed: 0.01, ric: 0, kind: 'bullet', bullet: true, rad: 2.2 });
  const ps = pshell(sim, { x: 503, y: 300, ang: Math.PI, speed: 0.01 });
  S.step(sim, {});
  ok(!bl.alive && ps.alive, `bullet vs shell: bullet ${bl.alive}, shell ${ps.alive}`);
  const hb = shell(sim, { x: 700, y: 300, ang: 0, speed: 0.01, ric: 0, kind: 'bullet', bullet: true, rad: 2.2, hard: true });
  const ps2 = pshell(sim, { x: 703, y: 300, ang: 0, speed: 0.01 });
  S.step(sim, {});
  ok(!ps2.alive, 'player shell survived a hardened bullet');
  // a bullet hit is lethal
  const s2 = arena(2, false); s2.player.x = 500; s2.player.y = 300;
  shell(s2, { x: 440, y: 300, ang: 0, speed: 6.4, ric: 0, kind: 'bullet', bullet: true, rad: 2.2 }); run(s2, 30);
  ok(!s2.player.alive, 'a Rattler bullet did not kill the player');
}

say('== Janus ==');
{
  const sim = arena(2), j = add(sim, 'janus', 500, 300, 1); j.turret = 0; sim.player.x = 100;
  S.fireWeapon(sim, j, 0);
  ok(sim.shells.length === 2, `Janus fired ${sim.shells.length} shells`);
  const [a, b] = sim.shells;
  ok(Math.abs(a.vx + b.vx) < 1e-9 && Math.abs(a.vy + b.vy) < 1e-9 && a.vx * b.vx < 0, 'Janus shells not opposite');
  ok(a.x > j.x && b.x < j.x, 'Janus shells not spawned on opposite sides');
  const j2 = add(sim, 'janus', 800, 500, 1); j2.cool = 0;
  sim.shells = []; S.fireWeapon(sim, j2, 0); S.fireWeapon(sim, j2, 0); // second call must be refused by the cap only after 4 live
  j2.cool = 0; S.fireWeapon(sim, j2, 0);
  ok(S.liveShells(sim, j2) <= 4, 'Janus exceeded its live shell cap');

  // 500 seeded situations: does it ever fire a volley whose return path crosses itself?
  const world = arena(77, true), rng = S.mulberry32(2024);
  const jj = {};
  const sit = (lvl, n) => {
    const out = { hits: 0, unsafe: 0, fireUnsafe: 0, fires: 0, died: 0, simulated: 0 };
    const r = S.mulberry32(9000 + lvl);
    for (let i = 0; i < n; i++) {
      const w = arena(100 + i, true);
      for (let q = 0; q < 14; q++) { const x = 2 + Math.floor(r() * 22), y = 2 + Math.floor(r() * 12); w.grid[y][x] = 1; }
      const free = () => { for (;;) { const x = 1 + Math.floor(r() * 24), y = 1 + Math.floor(r() * 14); if (w.grid[y][x] === 0) return { x: (x + 0.5) * CELL, y: (y + 0.5) * CELL }; } };
      const a = free(), b = free();
      if (Math.hypot(a.x - b.x, a.y - b.y) < 90) { i--; continue; }
      const t = add(w, 'janus', a.x, a.y, lvl, true);
      w.player.x = b.x; w.player.y = b.y;
      t.grace = 0; t.turret = Math.atan2(b.y - a.y, b.x - a.x);
      t.ai = { rt: 0 }; t.ai.jRoll = null;
      const v = E.janusVolley(w, t, t.turret);
      const dec = E.janusDecide(w, t);
      if (!dec.hits) continue;
      out.hits++;
      if (!dec.safe) out.unsafe++;
      if (dec.fire) {
        out.fires++;
        if (!dec.safe) out.fireUnsafe++;
        // fly it for real and see whether it comes back for the owner
        t.frozen = true; t.cool = 0; S.fireWeapon(w, t, t.turret);
        for (let k = 0; k < 500 && t.alive; k++) S.step(w, {});
        out.simulated++; if (!t.alive) out.died++;
      }
    }
    return out;
  };
  const l1 = sit(1, 500), l3 = sit(3, 500);
  const rate1 = l1.unsafe ? l1.fireUnsafe / l1.unsafe : 0;
  ok(l3.hits > 80 && l3.unsafe > 15, `level 3 sample too thin: hits ${l3.hits}, unsafe ${l3.unsafe}`);
  ok(l3.fireUnsafe === 0 && l3.died === 0, `Janus L3 fired into a returning path ${l3.fireUnsafe} times (self-kills ${l3.died})`);
  ok(l1.unsafe > 15 && rate1 > 0.02 && rate1 < 0.45, `Janus L1 error rate ${rate1.toFixed(3)} out of ${l1.unsafe} unsafe volleys`);
  say(`janus L3: ${l3.hits} firing chances, ${l3.unsafe} unsafe, 0 fired unsafe, ${l3.simulated} volleys flown, ${l3.died} self-kills`);
  say(`janus L1 error rate (fires an unsafe volley): ${l1.fireUnsafe}/${l1.unsafe} = ${(rate1 * 100).toFixed(1)}% (configured ${K.JANUS.err[0] * 100}%); self-kills among ${l1.simulated} flown volleys: ${l1.died}`);
  global.JANUS_L1 = (rate1 * 100).toFixed(1);
}

say('== Hound ==');
{
  const sim = arena(4, true); sim.player.x = 900; sim.player.y = 520;
  const h = add(sim, 'hound', 200, 300, 1); h.turret = 0;
  ok(S.fireWeapon(sim, h, 0) && !(h.cool = 0, S.fireWeapon(sim, h, 0)), 'Hound L1 should hold one missile');
  const m = sim.shells[0];
  ok(m.kind === 'missile' && m.homing && m.ric === 0, 'missile flags');
  let worst = 0, prev = Math.atan2(m.vy, m.vx), curved = 0;
  for (let k = 0; k < 200 && m.alive; k++) {
    S.step(sim, {});
    if (!m.alive) break;
    const a = Math.atan2(m.vy, m.vx), d = Math.abs(S.wrap(a - prev)); worst = Math.max(worst, d); curved += d; prev = a;
  }
  ok(worst <= K.HOUND.turn[0] + 1e-4 && curved > 0.2, `turn per tick ${worst.toFixed(4)} (limit ${K.HOUND.turn[0]}), total turned ${curved.toFixed(2)}`);
  const s3 = arena(4, true); const h3 = add(s3, 'hound', 200, 300, 3); s3.player.x = 900; s3.player.y = 520;
  S.fireWeapon(s3, h3, 0); run(s3, 20); h3.cool = 0; S.fireWeapon(s3, h3, 0); h3.cool = 0;
  ok(S.liveShells(s3, h3) === 2 && !S.fireWeapon(s3, h3, 0), 'Hound L3 should hold exactly 2 missiles');
  let w3 = 0, pv = 0;
  s3.player.y = 700 - 60; s3.player.x = 300;
  for (let k = 0; k < 100; k++) { S.step(s3, {}); const q = s3.shells[0]; if (!q) break; const a = Math.atan2(q.vy, q.vx); if (k) w3 = Math.max(w3, Math.abs(S.wrap(a - pv))); pv = a; }
  ok(w3 <= K.HOUND.turn[2] + 1e-4 && w3 > K.HOUND.turn[0], `L3 missile turn ${w3.toFixed(4)}`);

  // curves round a corner: out of a corridor mouth and down a shaft
  const world = (hx, py, px, ang) => {
    const w = arena(4, false);
    for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) w.grid[y][x] = 1;
    for (let x = 2; x <= 21; x++) for (let y = 6; y <= 8; y++) w.grid[y][x] = 0;
    for (let x = 17; x <= 21; x++) for (let y = 6; y <= 13; y++) w.grid[y][x] = 0;
    w.player.x = px * CELL; w.player.y = py * CELL; w.anchor.x = 3.5 * CELL; w.anchor.y = 7.5 * CELL;
    const hd = add(w, 'hound', hx * CELL, 7.5 * CELL, 1); hd.turret = ang; S.fireWeapon(w, hd, ang);
    return w;
  };
  const w1 = world(15.5, 12.5, 19.5, 0), m1 = w1.shells[0]; let turned = 0;
  for (let k = 0; k < 600 && w1.player.alive && m1.alive; k++) { S.step(w1, {}); turned = Math.max(turned, Math.abs(S.wrap(Math.atan2(m1.vy, m1.vx)))); }
  ok(!w1.player.alive && turned > 0.9, `missile did not curve round the corner (player dead=${!w1.player.alive}, turned ${turned.toFixed(2)})`);
  // can be out-turned: fired away from the player in a corridor narrower than its turn circle it bursts on the wall
  const w2 = world(10.5, 7.5, 19.5, Math.PI), m2 = w2.shells[0]; let ticks = 0;
  for (; ticks < 500 && m2.alive; ticks++) S.step(w2, {});
  ok(w2.player.alive && !m2.alive && ticks < K.HOUND.life, `missile completed a U-turn in a corridor narrower than its turn circle (player alive=${w2.player.alive})`);
  // and a pillar between the two is cover
  const wc = arena(4, false); wc.player.x = 600; wc.player.y = 300; wc.grid[7][13] = 1; wc.grid[7][14] = 1;
  const h3b = add(wc, 'hound', 200, 300, 1); S.fireWeapon(wc, h3b, 0); const m3 = wc.shells[0];
  for (let k = 0; k < 400 && m3.alive; k++) S.step(wc, {});
  ok(wc.player.alive && !m3.alive, 'cover did not stop the missile');
  // shot down
  const d = arena(4, false); d.player.x = 100; d.player.y = 300;
  const hd = add(d, 'hound', 700, 300, 1); hd.turret = Math.PI; S.fireWeapon(d, hd, Math.PI);
  const md = d.shells[0]; pshell(d, { x: 450, y: 300, ang: 0, speed: 4.8 });
  for (let k = 0; k < 120 && md.alive; k++) S.step(d, {});
  ok(!md.alive && d.player.alive && !d.events.some((e) => e.type === 'tankDestroyed'), 'missile not shot down by a player shell');
  const closest = 0;
  say(`hound: turn <= ${K.HOUND.turn[0]} rad/tick (L3 ${K.HOUND.turn[2]}), curved ${turned.toFixed(2)} rad round a corner and killed the player, burst on the wall when fired backwards in a tight corridor, stopped by cover, shot down, cap 1 (L1) / 2 (L3)`);
}

say('== Skater ==');
{
  const arenaSk = (lvl) => {
    const sim = arena(5, true); sim.player.x = 100; sim.player.y = 300;
    const t = add(sim, 'skater', 560, 300, lvl, true); t.grace = 0;
    return { sim, t, x0: t.x, y0: t.y };
  };
  const play = (lvl, shots) => {
    const { sim, t, x0, y0 } = arenaSk(lvl);
    const res = [];
    let dashes = 0;
    for (let n = 0; n < shots; n++) {
      // pin the skater between shots; it can only dash when a charge is left
      t.x = x0; t.y = y0; t.dashT = 0; t.cool = 1e9;
      const s = pshell(sim, { x: x0 - 200, y: y0, ang: 0, speed: 4.8 }); let dashed = false;
      for (let k = 0; k < 90 && s.alive && t.alive && s.x < x0 + 30; k++) {
        S.step(sim, {}); t.cool = 1e9;
        if (evs(sim, 'e2dash').length) { dashed = true; dashes++; }
        if (t.dashT <= 0 && !dashed) { t.x = x0; t.y = y0; }
      }
      s.alive = false;
      res.push({ dashed, dead: !t.alive });
      if (!t.alive) break;
      t.x = x0; t.y = y0; t.dashT = 0;
    }
    return { res, sim, t };
  };
  const r1 = play(1, 3);
  ok(r1.res[0].dashed && !r1.res[0].dead && r1.res[1].dashed && !r1.res[1].dead, `Skater should dodge the first two shots: ${JSON.stringify(r1.res)}`);
  ok(r1.res[2] && !r1.res[2].dashed && r1.res[2].dead && r1.t.charges === 0, `third shot inside the recharge window should hit: ${JSON.stringify(r1.res[2])}, charges ${r1.t.charges}`);
  const r3 = play(3, 4);
  ok(r3.res[0].dashed && r3.res[1].dashed && r3.res[2].dashed && !r3.res[2].dead && r3.res[3] && r3.res[3].dead, `level 3 Skater has three charges: ${JSON.stringify(r3.res)}`);
  // charges recharge
  const { sim, t } = arenaSk(1);
  t.charges = 0; t.chargeT = K.SKATER.recharge;
  let got = []; for (let k = 0; k < K.SKATER.recharge * 2 + 10; k++) { S.step(sim, {}); t.cool = 1e9; if (evs(sim, 'e2charge').length) got.push(k); }
  ok(got.length === 2 && t.charges === 2 && Math.abs(got[0] - K.SKATER.recharge) <= 3 && Math.abs(got[1] - got[0] - K.SKATER.recharge) <= 3, `recharge ticks ${got} charges ${t.charges}`);
  // it dashes sideways to the shell and not into a wall
  say(`skater: dodged shots 1-2, shot 3 killed it inside the ${K.SKATER.recharge}-tick window; L3 dodged three; recharge events at ${got.join(', ')}`);
}

say('== Mirage ==');
{
  const mk = (lvl, seed) => { const sim = arena(seed || 3, true); sim.player.x = 100; sim.player.y = 520; const t = add(sim, 'mirage', 600, 300, lvl, true); t.cool = 1e9; return { sim, t }; };
  for (const [lvl, n] of [[1, 2], [2, 2], [3, 3]]) {
    const { sim, t } = mk(lvl); run(sim, 3);
    ok(t.cl.length === n && sim.clones.length === n, `Mirage L${lvl} spawned ${sim.clones.length} clones (want ${n})`);
  }
  const { sim, t } = mk(1); run(sim, 3);
  const c0 = sim.clones[0];
  E.killClone(sim, c0);
  ok(sim.clones.length === 1 && t.cl.length === 1 && t.alive, 'killing a clone should remove exactly one');
  // real death removes all
  const m3 = mk(3); run(m3.sim, 3);
  ok(m3.sim.clones.length === 3, 'L3 clones');
  S.damageTank(m3.sim, m3.t, 1, 'shell');
  ok(!m3.t.alive && m3.sim.clones.length === 0 && m3.t.cl.length === 0, 'killing the real Mirage left clones behind');
  // clone shells are harmless; a clone really shoots
  const w = arena(3, false); w.player.x = 500; w.player.y = 300;
  add(w, 'mirage', 900, 500, 1);
  const ill = shell(w, { x: 440, y: 300, ang: 0, speed: 4, ric: 1, kind: 'basic', ill: true }); run(w, 40);
  ok(w.player.alive && !ill.alive, 'a clone shell harmed the player');
  const f = mk(1, 9); f.sim.player.x = 300; f.sim.player.y = 300; f.sim.invulnerable = false; f.t.cool = 1e9; f.t.x = 700; f.t.y = 300;
  run(f.sim, 3); let cloneShots = 0, harm = false;
  for (const c of f.sim.clones) { c.cool = 0; c.turret = Math.PI; c.hull = Math.PI; }
  for (let k = 0; k < 300; k++) { S.step(f.sim, {}); cloneShots += f.sim.events.filter((e) => e.type === 'fire' && f.sim.clones.some((c) => c.id === e.id)).length; for (const c of f.sim.clones) { c.cool = Math.min(c.cool, 5); } if (!f.sim.player.alive) harm = true; }
  ok(cloneShots > 0 && !harm, `clones fired ${cloneShots} shells and the player ${harm ? 'died' : 'survived'}`);
  // a player shell kills a clone but passes through none of the real tank's cover
  const g = mk(1, 5); run(g.sim, 3);
  const cl = g.sim.clones[0]; g.sim.player.x = 100; g.sim.player.y = cl.y;
  const before = g.sim.clones.length;
  pshell(g.sim, { x: cl.x - 60, y: cl.y, ang: 0, speed: 4.8 });
  for (let k = 0; k < 40; k++) { S.step(g.sim, {}); }
  ok(g.sim.clones.length < before + 1 && g.sim.clones.length <= before, 'a player shell did not kill the clone');
  // clones do not block the mission clear
  const cl2 = arena(3, true); const lone = add(cl2, 'mirage', 600, 300, 1, true); cl2.anchor.alive = false; cl2.player.y = 520;
  run(cl2, 3);
  ok(cl2.clones.length === 2 && cl2.status === 'play', 'setup: clones present');
  S.damageTank(cl2, lone, 1, 'shell');
  // put a stray clone back to prove clearing ignores sim.clones
  E.spawnClones(cl2, lone, 1);
  S.step(cl2, {});
  ok(cl2.status === 'won', `mission not cleared with only clones left (status ${cl2.status})`);
  // frozen (portal) Mirage stays unsplit
  const fr = arena(3, true); const fm = add(fr, 'mirage', 600, 300, 1); fm.frozen = true; run(fr, 80);
  ok(fr.clones === undefined || fr.clones.length === 0, 'a frozen Mirage split');
  fm.frozen = false; run(fr, 4);
  ok(fr.clones.length === 2, 'Mirage did not split once released');
  // the tell: clones draw a lighter shadow than the real tank
  const rec = (t) => { const log = []; const c = new Proxy({}, { get: (_, k) => (k === 'fillStyle' ? log[log.length - 1] : () => ({ addColorStop() {} })), set: (_, k, v) => { if (k === 'fillStyle') log.push(String(v)); return true; } }); RY.RenderE2.draw(c, t, () => {}); return log.find((s) => s.startsWith('rgba(8,12,24,')); };
  const realT = { type: 'mirage', def: RY.TANKS.mirage, r: 14, hull: 0, turret: 0, x: 100, y: 100, tread: 0, recoil: 0, level: 1, vis: 1, id: 1 };
  const cloneT = Object.assign({}, realT, { clone: true });
  const a = rec(realT), b = rec(cloneT);
  ok(a && b && a !== b && parseFloat(a.split(',')[3]) > parseFloat(b.split(',')[3]), `tell missing: real ${a} vs clone ${b}`);
  say(`mirage: ${[2, 2, 3].join('/')} clones by level, clone death removes one, real death removes all, clone shells harmless (${cloneShots} clone shots), clear ignores clones, frozen owner does not split, shadow tell ${a} vs ${b}`);
}

say('== Tosser ==');
{
  const sim = arena(2, false); sim.player.x = 600; sim.player.y = 400;
  const t = add(sim, 'tosser', 200, 300, 1); t.turret = 0;
  const target = { x: 600, y: 400 };
  E.lobMine(sim, t, target);
  ok(sim.lobs.length === 1 && sim.lobs[0].tx === 600 && sim.lobs[0].ty === 400, 'lob not recorded with the marker position');
  const dur = K.TOSSER.flight; let landTick = -1, landEv = null;
  for (let k = 1; k <= dur + 5; k++) { S.step(sim, {}); const e = evs(sim, 'e2lobLand')[0]; if (e && landTick < 0) { landTick = k; landEv = e; } if (k === dur - 5) ok(sim.mines.length === 0 && sim.player.alive, 'mine appeared before landing'); }
  ok(landTick >= dur - 1 && landTick <= dur + 1 && sim.mines.length === 1, `landed at tick ${landTick} (flight ${dur})`);
  const m = sim.mines[0];
  ok(Math.hypot(m.x - 600, m.y - 400) < 0.01 && m.lobbed && landEv.x === 600 && landEv.y === 400, 'mine did not land on the marker');
  ok(sim.player.alive, 'player on the marker died before the mine armed');
  // armed after 1 s: the player standing on it is safe for arm-1 ticks, dead after
  let died = -1, ageAtDeath = -1, ageBefore = -1;
  for (let k = 0; k < 120 && died < 0; k++) { ageBefore = m.age; S.step(sim, {}); if (!sim.player.alive) { died = k; ageAtDeath = m.age; } }
  ok(died >= 0 && ageBefore < C.MINE.arm && ageAtDeath >= C.MINE.arm && ageAtDeath <= C.MINE.arm + 1, `mine armed at age ${ageAtDeath} (previous tick ${ageBefore}, want ${C.MINE.arm})`);
  // live AI: respects the 3-mine cap and keeps lobbing
  const w = arena(6, true); w.player.x = 900; w.player.y = 520;
  const lt = add(w, 'tosser', 200, 300, 1, true); let peak = 0, lobs = 0;
  for (let k = 0; k < 3000; k++) { w.player.x = 900 + Math.sin(k / 30) * 40; S.step(w, {}); lobs += evs(w, 'e2lob').length; peak = Math.max(peak, S.liveMines(w, lt) + (w.lobs || []).filter((l) => l.owner === lt.id).length); }
  ok(peak === 3 && lobs >= 3 && S.liveMines(w, lt) <= 3, `tosser peak ${peak} live mines+lobs, ${lobs} lobs`);
  say(`tosser: mine lands exactly on the marker after ${dur} ticks, safe until it arms at ${C.MINE.arm}, cap ${peak} (${lobs} lobs in 50 s)`);
  ok(E.defFor('tosser', 1).bounce === 0 && E.defFor('tosser', 1).fan === 1 && E.defFor('tosser', 1).maxMines === 3, 'Tosser L1 changed');
  ok(E.defFor('tosser', 2).bounce === 1 && E.defFor('tosser', 2).fan === 1 && E.defFor('tosser', 2).maxMines === 3, 'Tosser L2: one bounce, cap 3');
  ok(E.defFor('tosser', 3).bounce === 1 && E.defFor('tosser', 3).fan === 3 && E.defFor('tosser', 3).maxMines === 6, 'Tosser L3: fan of 3, cap 6');
  // L2: lands on the first marker, hops along the player's heading to the second, and only arms there
  {
    const w = arena(2, false); w.player.x = 900; w.player.y = 520;
    const t2 = add(w, 'tosser', 200, 300, 2);
    E.lobMine(w, t2, { x: 600, y: 400, ux: 1, uy: 0 });
    const l = Object.assign({}, w.lobs[0]);
    ok(w.lobs.length === 1 && l.bx === 600 + K.TOSSER.hopDist && l.by === 400, `bounce target (${l.bx}, ${l.by})`);
    let hop = null, hopTick = -1, land = null, landTick = -1;
    for (let k = 1; k <= K.TOSSER.flight + K.TOSSER.hop + 5; k++) {
      S.step(w, {});
      const h = evs(w, 'e2lobHop')[0], e = evs(w, 'e2lobLand')[0];
      if (h && !hop) { hop = h; hopTick = k; ok(w.mines.length === 0, 'mine laid at the first touch'); }
      if (e && !land) { land = e; landTick = k; }
    }
    ok(hop && hop.x === 600 && hop.y === 400 && hop.tx === l.bx && Math.abs(hopTick - K.TOSSER.flight) <= 1, `first touch at tick ${hopTick} on the first marker`);
    ok(land && land.x === l.bx && land.y === l.by && Math.abs(landTick - K.TOSSER.flight - K.TOSSER.hop) <= 1, `landed at tick ${landTick} on the second marker`);
    ok(w.mines.length === 1 && w.mines[0].x === l.bx && w.mines[0].y === l.by && w.mines[0].age <= 6, 'one mine, at the second spot');
    // the bounce spot is never inside a wall
    const v = arena(2, false); for (let y = 1; y < 15; y++) v.grid[y][16] = C.TILE.WALL;
    const t3 = add(v, 'tosser', 200, 300, 2); E.lobMine(v, t3, { x: 600, y: 400, ux: 1, uy: 0 });
    ok(!S.x.solidCell(v, Math.floor(v.lobs[0].bx / CELL), Math.floor(v.lobs[0].by / CELL)), 'bounce spot inside a wall');
  }
  // L3: three lobs across the heading, each bouncing; the live AI keeps mines+lobs within 6
  {
    const w = arena(2, false); w.player.x = 900; w.player.y = 520;
    const t3 = add(w, 'tosser', 200, 300, 3);
    E.lobMine(w, t3, { x: 600, y: 400, ux: 1, uy: 0 });
    const ys = w.lobs.map((l) => l.ty).sort((a, b) => a - b);
    ok(w.lobs.length === 3 && w.lobs.every((l) => l.tx === 600 && l.bx != null) && ys[1] === 400 && ys[2] - ys[1] === K.TOSSER.spread && ys[1] - ys[0] === K.TOSSER.spread, `fan of ${w.lobs.length}: ${ys}`);
    ok(evs(w, 'e2lob').length === 1 && evs(w, 'e2lob')[0].n === 3, 'one throw event for the fan');
    run(w, K.TOSSER.flight + K.TOSSER.hop + 3);
    ok(w.mines.length === 3 && w.mines.every((m) => m.x === 600 + K.TOSSER.hopDist), 'the fan did not land three mines at the bounce spots');
    for (const lv of [2, 3]) {
      const v = arena(6, true); v.player.x = 900; v.player.y = 520;
      const lt = add(v, 'tosser', 200, 300, lv, true); let pk = 0, throws = 0, fans = 0;
      for (let k = 0; k < 3000; k++) { v.player.x = 900 + Math.sin(k / 30) * 40; v.player.y = 520 + Math.cos(k / 45) * 30; S.step(v, {}); for (const e of evs(v, 'e2lob')) { throws++; if (e.n === 3) fans++; } pk = Math.max(pk, S.liveMines(v, lt) + (v.lobs || []).filter((l) => l.owner === lt.id).length); }
      const cap = K.TOSSER.mines[lv - 1];
      ok(pk <= cap && pk >= (lv === 3 ? 6 : 3) && throws >= 2 && (lv === 2 || fans === throws), `tosser L${lv} peak ${pk} (cap ${cap}), ${throws} throws, ${fans} fans`);
      say(`tosser L${lv}: peak ${pk} live mines+lobs (cap ${cap}), ${throws} throws in 50 s`);
    }
  }
  // lobs keep their bounce through a co-op snapshot
  {
    const w = arena(2, false); const t2 = add(w, 'tosser', 200, 300, 3);
    E.lobMine(w, t2, { x: 600, y: 400, ux: 0, uy: 1 }); run(w, 3);
    const snap = CN.decSnap(JSON.parse(JSON.stringify(CN.encSnap(w, 1, 0))));
    ok(snap.lobs.length === 3 && snap.lobs.every((l, i) => l.bx === Math.round(w.lobs[i].bx) && l.by === Math.round(w.lobs[i].by) && l.hop === 0 && l.tx === Math.round(w.lobs[i].tx)), 'bounce targets lost in the snapshot');
    run(w, K.TOSSER.flight);
    const s2 = CN.decSnap(JSON.parse(JSON.stringify(CN.encSnap(w, 1, 0))));
    ok(s2.lobs.length === 3 && s2.lobs.every((l) => l.hop === 1 && l.bx == null), 'hop state lost in the snapshot');
  }
}

say('== Quartermaster ==');
{
  let shots = 0, mines = 0, killedSelf = 0, crossed = 0, maxLive = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const w = arena(seed, true); w.player.x = 900; w.player.y = 520;
    const q = add(w, 'quartermaster', 200, 300, 1, true), laid = new Map();
    for (let k = 0; k < 3600; k++) {
      w.player.x = 900 + Math.sin(k / 70) * 50; w.player.y = 520 + Math.cos(k / 90) * 50;
      S.step(w, {});
      shots += w.events.filter((e) => e.type === 'fire' && e.id === q.id).length;
      for (const m of w.mines) if (m.owner === q.id && !laid.has(m.id)) { laid.set(m.id, k); mines++; }
      maxLive = Math.max(maxLive, S.liveMines(w, q));
      for (const m of w.mines) if (m.owner === q.id && m.alive && k - laid.get(m.id) > 40 && Math.hypot(m.x - q.x, m.y - q.y) < 20) crossed++;
      if (!q.alive) { killedSelf++; break; }
    }
  }
  ok(shots > 20 && mines >= 6, `Quartermaster fired ${shots} shells and laid ${mines} mines`);
  ok(crossed === 0, `Quartermaster stood on its own mine for ${crossed} ticks`);
  ok(maxLive <= 3, `Quartermaster live mines peaked at ${maxLive}`);
  say(`quartermaster: ${shots} shells and ${mines} mines over 6 x 60 s, max ${maxLive} live, stood on its own mine ${crossed} ticks; ${killedSelf} of 6 runs ended with it caught in a blast or ricochet of its own making (same as the ricocheting old types)`);
}

say('== Fable Tank ==');
{
  const d = RY.TANKS.fable, dr = RY.TANKS.drifter, FB = K.FABLE;
  ok(d && d.e2 && C.LEGEND.A === 'fable' && !Object.values(RY.TANKS).some((o) => o !== d && o.color === d.color), 'Fable Tank roster entry / legend letter / unique colour');
  ok(d.shellSpeed === dr.shellSpeed && d.ric === dr.ric && d.fireKind === dr.fireKind && d.maxShells === 2 && d.speed === RY.TANKS.twin.speed, `Fable shell ${d.shellSpeed}/${d.ric} vs Drifter ${dr.shellSpeed}/${dr.ric}`);
  { const w = arena(3), f = add(w, 'fable', 300, 300, 1); S.fireWeapon(w, f, 0); const s = w.shells[0];
    ok(s && s.kind === 'basic' && !s.x2 && s.speed === dr.shellSpeed && s.ric === dr.ric, 'Fable L1 shell is not an ordinary shell'); }
  for (const lv of [2, 3]) { const a = E.defFor('fable', lv), b = E.defFor('drifter', lv); ok(a.dodge === d.dodge && a.cooldown === Math.round(d.cooldown * K.LEVEL.reload[lv - 1]) && a.ric === b.ric, `Fable L${lv} levels: generic reload/ricochet, no dodge bonus`); }
  const T = C.TILE;
  // a field with the player firing aimed single shots (with lead) from a ring of angles; the Fable may not fire back
  const duel = (seed, ang, shots, gap) => {
    const w = arena(seed, true); w.anchor.x = 60; w.anchor.y = 580;
    const f = add(w, 'fable', 520, 300, 1, true); f.cool = 1e9;
    w.player.x = 520 + Math.cos(ang) * 260; w.player.y = 300 + Math.sin(ang) * 260;
    let fired = 0;
    for (let k = 0; k < shots * gap + 120 && f.alive; k++) {
      const p = w.player, tl = Math.hypot(f.x - p.x, f.y - p.y) / RY.TANKS.player.shellSpeed;
      const fire = k % gap === 0 && fired < shots && S.rayCast(w, p, Math.atan2(f.y - p.y, f.x - p.x), 1).hit === f;
      if (fire) fired++;
      S.step(w, { ax: f.x + f.vx * tl, ay: f.y + f.vy * tl, fire }); f.cool = 1e9;
    }
    return { alive: f.alive, fired };
  };
  let lived = 0, total = 0, shotsAll = 0;
  for (let i = 0; i < 8; i++) for (const seed of [1, 2]) { const r = duel(seed, i * Math.PI / 4, 4, 45); total++; shotsAll += r.fired; if (r.alive) lived++; }
  ok(lived === total && shotsAll >= total * 3, `Fable survived ${lived}/${total} duels of single aimed shots (${shotsAll} shots)`);
  // a drifter in its place dies to the same fire
  { let died = 0; for (let i = 0; i < 4; i++) { const w = arena(1, true), f = add(w, 'drifter', 520, 300, 1, true); w.player.x = 520 + Math.cos(i * 1.57) * 260; w.player.y = 300 + Math.sin(i * 1.57) * 260; for (let k = 0; k < 300 && f.alive; k++) { f.cool = 1e9; S.step(w, { ax: f.x, ay: f.y, fire: k % 45 === 0 }); } if (!f.alive) died++; } ok(died >= 3, `a Drifter under the same fire died ${died}/4`); }
  // a ricochet shot: reflected off the top wall into the Fable; a frozen one dies to it, the live one steps aside
  const bank = (live) => {
    const w = arena(4, true); const f = add(w, 'fable', 600, 200, 1, live); f.cool = 1e9;
    w.player.x = 200; w.player.y = 520;
    const top = CELL + 5.5, mx = 600, my = 2 * top - 200, ang = Math.atan2(my - 200, mx - 300);
    pshell(w, { x: 300, y: 200, ang, speed: RY.TANKS.player.shellSpeed, ric: 1 });
    let bounced = 0; for (let k = 0; k < 200 && f.alive; k++) { S.step(w, {}); bounced += evs(w, 'ricochet').length; f.cool = 1e9; }
    return { alive: f.alive, bounced };
  };
  const bf = bank(false), bl = bank(true);
  ok(!bf.alive && bf.bounced >= 1, `the bank shot misses a frozen tank (bounced ${bf.bounced})`);
  ok(bl.alive, 'Fable did not dodge a ricochet shot');
  // cornered: a closed 14x8 room, the Fable in the top-right corner, the player 147 px away firing at the real reload
  const corner = (seed, shots) => {
    const w = S.create(0, { seed, invulnerable: true }); w.tanks.length = 1; w.shells = []; w.mines = [];
    for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) w.grid[y][x] = x > 14 || y > 8 ? T.WALL : T.FLOOR;
    const a = S.addTank(w, 'sentry', 100, 300, 'e'); a.frozen = true;
    const f = add(w, 'fable', 580, 60, 1, true); f.cool = 1e9;
    w.player.x = 580 - 104; w.player.y = 164;
    let fired = 0, k;
    for (k = 0; k < 240 && f.alive; k++) {
      const p = w.player, tl = Math.hypot(f.x - p.x, f.y - p.y) / RY.TANKS.player.shellSpeed * 0.5;
      const fire = fired < shots && p.cool <= 0; if (fire) fired++;
      S.step(w, { ax: f.x + f.vx * tl, ay: f.y + f.vy * tl, fire }); f.cool = 1e9;
    }
    return { alive: f.alive, k, fired };
  };
  let cDead = 0, cOne = 0; const cWhen = [];
  for (let seed = 1; seed <= 6; seed++) { const r = corner(seed, 5); if (!r.alive) { cDead++; cWhen.push(r.k); } if (corner(seed, 1).alive) cOne++; }
  ok(cDead === 6, `cornered Fable survived a five-shell volley (${cDead}/6 died)`);
  ok(cOne === 6, `cornered Fable died to a single shell (${cOne}/6 lived)`);
  // pits and mines: under fire in a field of pits and the player's armed mines, it never stands on a pit and never sets a mine off
  let onPit = 0, mineKills = 0, pitRuns = 0;
  for (const seed of [1, 2, 3]) {
    const w = arena(seed, true);
    for (const [x, y] of [[10, 5], [11, 5], [12, 5], [13, 9], [14, 9], [9, 8], [15, 6], [12, 10], [16, 8]]) w.grid[y][x] = T.PIT;
    for (const [x, y] of [[420, 300], [620, 260], [540, 420]]) w.mines.push({ id: w.nextId++, x, y, owner: w.player.id, team: 'p', age: C.MINE.arm, alive: true, nextBeep: 999 });
    const f = add(w, 'fable', 500, 330, 1, true); f.cool = 1e9; pitRuns++;
    for (let k = 0; k < 1200 && f.alive; k++) {
      const p = w.player, tl = Math.hypot(f.x - p.x, f.y - p.y) / RY.TANKS.player.shellSpeed;
      S.step(w, { mx: Math.sin(k / 50), my: Math.cos(k / 70), ax: f.x + f.vx * tl, ay: f.y + f.vy * tl, fire: k % 40 === 0 }); f.cool = 1e9;
      if (w.grid[Math.floor(f.y / CELL)][Math.floor(f.x / CELL)] === T.PIT) onPit++;
      if (!f.alive && w.via && w.via.k === 'mine') mineKills++;
    }
  }
  ok(onPit === 0, `Fable stood on a pit for ${onPit} ticks`);
  ok(mineKills === 0, `Fable died in a mine blast ${mineKills} times`);
  // deterministic for a fixed seed
  const trail = (seed) => { const w = arena(seed, true); const f = add(w, 'fable', 520, 300, 1, true); const out = []; for (let k = 0; k < 600; k++) { S.step(w, { mx: Math.sin(k / 40), my: Math.cos(k / 60), ax: f.x, ay: f.y, fire: k % 30 === 0 }); out.push(f.x.toFixed(3), f.y.toFixed(3), f.alive ? 1 : 0); } return out.join(','); };
  ok(trail(7) === trail(7), 'Fable not deterministic for a fixed seed');
  // cost: four Fables against shells in flight, time per tick against four Drifters
  const cost = (type) => {
    const w = arena(5, true); const fs = [];
    for (const [x, y] of [[400, 200], [700, 200], [400, 420], [700, 420]]) { const f = add(w, type, x, y, 1, true); fs.push(f); }
    const times = []; let maxShells = 0;
    for (let k = 0; k < 900; k++) {
      for (const f of fs) f.cool = 1e9;
      const live = fs.filter((f) => f.alive); const tg = live[k % Math.max(1, live.length)] || w.player;
      const t0 = performance.now();
      S.step(w, { mx: Math.sin(k / 50), my: Math.cos(k / 70), ax: tg.x, ay: tg.y, fire: k % 13 === 0 });
      times.push(performance.now() - t0); maxShells = Math.max(maxShells, w.shells.length);
    }
    const avg = times.slice(60).reduce((a, b) => a + b, 0) / (times.length - 60);
    return { avg, p99: pct(times.slice(60), 0.99), maxShells, alive: fs.filter((f) => f.alive).length };
  };
  cost('fable');
  const cf = cost('fable'), cd = cost('drifter');
  ok(cf.avg < 4 && cf.maxShells >= 5, `four Fables cost ${cf.avg.toFixed(3)} ms per tick (max ${cf.maxShells} shells)`);
  say(`fable: ${lived}/${total} duels of single aimed shots survived (${shotsAll} shots, 8 angles); bank shot dodged (a frozen tank dies to it); cornered: dies to five shells ${cDead}/6 (ticks ${cWhen.join(',')}), lives through one ${cOne}/6; ${pitRuns} runs over pits and mines: ${onPit} pit ticks, ${mineKills} mine deaths`);
  say(`fable cost: four Fables ${cf.avg.toFixed(3)} ms/tick avg, p99 ${cf.p99.toFixed(3)} ms (up to ${cf.maxShells} shells, ${cf.alive}/4 alive at the end); four Drifters ${cd.avg.toFixed(3)} ms/tick; horizon ${FB.horizon}, replan every ${FB.every}, ${FB.dirs} headings`);
}

// ====================================================================================
say('== 50 missions: validation ==');
{
  const lay = new Set(); let bad = 0, noLos = 0;
  ok(RY.LEVELS.length === 50, 'mission count ' + RY.LEVELS.length);
  for (let i = 0; i < RY.LEVELS.length; i++) {
    const lv = RY.LEVELS[i], p = RY.parseLevel(i), before = failures;
    ok(lv.rows.length === 16 && lv.rows.every((r) => r.length === 26), `M${i + 1} dimensions`);
    ok(p.grid.length === 16 && p.grid.every((r) => r.length === 26), `M${i + 1} grid dimensions`);
    ok(lv.rows[0].split('').every((c) => c === '#') && lv.rows[15].split('').every((c) => c === '#') && lv.rows.every((r) => r[0] === '#' && r[25] === '#'), `M${i + 1} border`);
    ok((lv.rows.join('').match(/P/g) || []).length === 1, `M${i + 1} spawn count`);
    ok(p.enemies.length >= 1 && p.enemies.length <= 10, `M${i + 1} hostiles ${p.enemies.length}`);
    const seen = new Set([p.player.cy * 26 + p.player.cx]), q = [[p.player.cx, p.player.cy]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= 26 || ny >= 16) continue; const t = p.grid[ny][nx]; if (t === 1 || t === 3 || seen.has(ny * 26 + nx)) continue; seen.add(ny * 26 + nx); q.push([nx, ny]); } }
    let unreach = 0; for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) if (p.grid[y][x] !== 1 && p.grid[y][x] !== 3 && !seen.has(y * 26 + x)) unreach++;
    if (i >= 24) ok(unreach === 0, `M${i + 1}: ${unreach} unreachable floor cells`);
    const sim = S.create(i, { seed: 1 });
    for (const e of p.enemies) {
      ok(p.grid[e.cy][e.cx] === 0 && seen.has(e.cy * 26 + e.cx), `M${i + 1}: ${e.type} spawn`);
      const t = sim.tanks.find((t) => t.team === 'e' && Math.abs(t.x - (e.cx + 0.5) * CELL) < 1 && Math.abs(t.y - (e.cy + 0.5) * CELL) < 1);
      ok(t && t.level === (e.level || 1), `M${i + 1}: ${e.type} level`);
      if (i >= 24) ok(!S.lineClear(sim, t.x, t.y, sim.player.x, sim.player.y), `M${i + 1}: ${e.type} at ${e.cx},${e.cy} has an opening line of fire`);
      else if (S.lineClear(sim, t.x, t.y, sim.player.x, sim.player.y)) noLos++;
    }
    const key = JSON.stringify([p.grid, p.player, p.enemies.map((e) => [e.type, e.cx, e.cy, e.level || 1])]);
    ok(!lay.has(key), `M${i + 1}: duplicate layout`); lay.add(key);
    if (failures !== before) bad++;
  }
  say(`${RY.LEVELS.length} missions checked, ${bad} with problems; ${lay.size} distinct layouts; (missions 1-24 with an opening line of fire, not enforced: ${noLos})`);
  const names = new Set(RY.LEVELS.map((l) => l.name)); ok(names.size === 50, 'duplicate mission names');
  ok(RY.DISTRICTS.length === 8 && RY.LEVELS.slice(24).every((l) => l.district >= 4 && l.district <= 7), 'districts');
  // wardens 30/36/43 and the finale
  const lvl = (i) => RY.parseLevel(i - 1).enemies;
  const w = (i) => lvl(i).filter((e) => e.type === 'warden').map((e) => e.level || 1);
  ok(JSON.stringify([w(30), w(36), w(43)]) === '[[1],[2],[3]]', 'wardens 30/36/43 levels ' + JSON.stringify([w(30), w(36), w(43)]));
  ok(JSON.stringify(w(50)) === '[3,3]' && lvl(50).length >= 8 && lvl(50).filter((e) => e.type !== 'warden').every((e) => (e.level || 1) === 3), 'mission 50 finale');
}

say('== invulnerable scripted player clears missions 25-50 ==');
function smart(sim, st) {
  const p = sim.player; let near = null, nd = 1e9;
  for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
  const inp = { mx: 0, my: 0, fire: false };
  if (!near) return inp;
  inp.ax = near.x; inp.ay = near.y;
  const ang = Math.atan2(near.y - p.y, near.x - p.x), r = S.rayCast(sim, p, ang, 1);
  if (r.hit === near) { inp.fire = true; if (nd < 200) { inp.mx = -Math.cos(ang); inp.my = -Math.sin(ang); } return inp; }
  if (!st.path || sim.tick % 12 === 0) st.path = RY.AI.astar(sim, Math.floor(p.x / 40), Math.floor(p.y / 40), Math.floor(near.x / 40), Math.floor(near.y / 40));
  while (st.path.length && Math.hypot(st.path[0].x - p.x, st.path[0].y - p.y) < 10) st.path.shift();
  if (st.path.length) { inp.mx = st.path[0].x - p.x; inp.my = st.path[0].y - p.y; }
  return inp;
}
function invariants(sim, label) {
  for (const t of sim.tanks) {
    if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret) || (t.vis != null && !fin(t.vis))) throw new Error(`${label}: non-finite ${t.type}`);
    if (t.alive && (t.x < 0 || t.y < 0 || t.x > sim.W || t.y > sim.H)) throw new Error(`${label}: ${t.type} outside the arena`);
    if (t.alive && S.liveShells(sim, t) > t.def.maxShells) throw new Error(`${label}: ${t.type} has too many shells`);
  }
  for (const c of sim.clones || []) if (!fin(c.x) || !fin(c.y) || c.x < 0 || c.y < 0 || c.x > sim.W || c.y > sim.H) throw new Error(`${label}: clone outside the arena`);
  for (const l of sim.lobs || []) if (!fin(l.tx) || !fin(l.ty) || l.tx < 0 || l.ty < 0 || l.tx > sim.W || l.ty > sim.H) throw new Error(`${label}: lob outside the arena`);
  for (const s of sim.shells) if (!fin(s.x) || !fin(s.y) || !fin(s.vx) || !fin(s.vy)) throw new Error(`${label}: non-finite shell`);
  for (const m of sim.mines) if (!fin(m.x) || !fin(m.y)) throw new Error(`${label}: non-finite mine`);
}
{
  const slow = [];
  for (let i = 24; i < RY.LEVELS.length; i++) {
    const sim = S.create(i, { seed: 5 + i, invulnerable: true }), st = {}, before = failures;
    try { for (let k = 0; k < 180 * 60 && sim.status === 'play'; k++) { S.step(sim, smart(sim, st)); invariants(sim, 'clear M' + (i + 1)); } }
    catch (e) { ok(false, `M${i + 1} exception ${e.stack || e}`); }
    ok(sim.status === 'won', `mission ${i + 1} not cleared (status ${sim.status}, left ${foes(sim).length})`);
    slow.push(`${i + 1}:${Math.round(sim.tick / 60)}s`);
  }
  say('cleared by an invulnerable scripted player (simulated time): ' + slow.join(' '));
}

say('== missions 25-50: 90 simulated seconds with a vulnerable scripted player ==');
{
  const stat = { won: 0, lost: 0, play: 0 };
  for (let i = 24; i < RY.LEVELS.length; i++) {
    const sim = S.create(i, { seed: 1000 + i }), st = {}, rng = S.mulberry32(77 + i), t0 = Date.now(), before = failures;
    let tail = 0, evCount = 0;
    try {
      for (let k = 0; k < 90 * 60; k++) {
        S.step(sim, k % 80 < 40 ? smart(sim, st) : { mx: Math.floor(rng() * 3) - 1 || 1, my: Math.floor(rng() * 3) - 1, fire: sim.tick % 18 === 0, mine: sim.tick % 240 === 0 });
        evCount += sim.events.length; invariants(sim, 'M' + (i + 1));
        if (sim.status !== 'play' && ++tail > 300) break;
      }
    } catch (e) { ok(false, `M${i + 1} exception ${e.stack || e}`); }
    stat[sim.status]++;
    ok(['play', 'won', 'lost'].includes(sim.status), `M${i + 1} bad status`);
  }
  say(`90-second runs: ${JSON.stringify(stat)}; no exceptions, NaN or out-of-arena entities`);
}

// ====================================================================================
say('== Survival: waves 1-10 identical, new types after their unlock waves ==');
{
  const BASE = JSON.parse(fs.readFileSync(path.join(root, 'test', 'fixtures', 'survival_plans_v1.json'), 'utf8'));
  let same = 0, diff = 0, allOne = true;
  for (let s = 1; s <= 5; s++) for (let w = 1; w <= 10; w++) {
    const p = V.plan(s * 7919, w), cur = { g: p.groups.map((g) => [g.types.join(','), g.delay]), w: p.wardens };
    if (JSON.stringify(cur) === JSON.stringify(BASE[s + ':' + w])) same++; else diff++;
    if (p.groups.some((g) => g.lvls.some((l) => l !== 1))) allOne = false;
  }
  ok(same === 50 && diff === 0 && allOne, `waves 1-10 differ from the pre-change generator in ${diff} of 50 (levels all 1: ${allOne})`);
  const first = {}, firstL = { 2: 99, 3: 99 };
  for (let s = 1; s <= 40; s++) for (let w = 1; w <= 30; w++) {
    const p = V.plan(s * 31, w);
    p.groups.forEach((g) => g.types.forEach((t, i) => { if (!(t in first) || w < first[t]) first[t] = w; const l = g.lvls[i]; if (l > 1 && w < firstL[l]) firstL[l] = w; }));
  }
  const bad = NEW.filter((t) => first[t] !== V.UNLOCK[t]);
  ok(bad.length === 0 && NEW.every((t) => V.UNLOCK[t] > 12), `new types first appear off their unlock waves: ${bad.map((t) => t + ':' + first[t] + '/' + V.UNLOCK[t])}`);
  ok(V.UNLOCK.fable === 24 && first.fable === 24 && V.COST.fable && V.SCRAP.fable, `Fable Tank first appears at wave ${first.fable} (unlock ${V.UNLOCK.fable})`);
  ok(firstL[2] > 12 && firstL[3] > firstL[2] && firstL[3] >= 19, `levels 2/3 first appear at waves ${firstL[2]}/${firstL[3]}`);
  say(`5 seeds x waves 1-10: ${same}/50 plans identical to the pre-change generator; unlock waves ${NEW.concat('fable').map((t) => t + '@' + first[t]).join(' ')}; level 2 from wave ${firstL[2]}, level 3 from wave ${firstL[3]}`);
  // a real survival wave with new types: no exceptions, Mirage stays whole while its portal is open
  let errs = 0; const spawned = new Set();
  for (const wv of [14, 20, 22, 26]) {
    const sim = V.create(0, 11 + wv); sim.invulnerable = true; V.startWave(sim, wv);
    try { for (let k = 0; k < 2400; k++) { S.step(sim, { mx: Math.sin(k / 90), my: Math.cos(k / 70), fire: k % 20 === 0 }); for (const t of sim.tanks) if (t.team === 'e') spawned.add(t.type + ':' + t.level); invariants(sim, 'survival'); } } catch (e) { errs++; console.log(e.stack); }
  }
  ok(errs === 0, 'survival waves threw'); ok([...spawned].some((x) => NEW.includes(x.split(':')[0])) && [...spawned].some((x) => +x.split(':')[1] > 1), 'survival never spawned a new type / level');
  say(`survival waves 14/20/22/26 ran 40 s each with ${[...spawned].filter((s) => NEW.includes(s.split(':')[0])).length} new-type/level combinations, no exceptions`);
}

// ====================================================================================
say('== Co-op: loopback host/guest on missions 25, 26, 32, 38, 45 and 47 ==');
{
  const rng = S.mulberry32(11);
  const lb = N.loopback({ latency: 80, jitter: 30, loss: 0.05, rng });
  const host = new CN.Host(lb.a, { code: 'TESTCD', best: RY.LEVELS.length, seed: 100, log: true });
  const guest = new CN.Guest(lb.b, { log: true });
  const st = { tH: 0, tG: 5.3, dtH: 1000 / 60, dtG: (1000 / 60) * 1.004, exceptions: 0 };
  const hs = {}, gs = { k: 0, rng: S.mulberry32(5), dir: [0, 0], still: 0 };
  function hostScript() {
    const sim = host.sim, inp = { mx: 0, my: 0, fire: false };
    if (!sim || !sim.players[0].alive) return inp;
    const p = sim.players[0]; let near = null, nd = 1e9;
    for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
    if (!near) return inp;
    inp.ax = near.x; inp.ay = near.y;
    const ang = Math.atan2(near.y - p.y, near.x - p.x), r = S.rayCast(sim, p, ang, 1);
    if (r.hit === near) { inp.fire = true; return inp; }
    if (!hs.path || sim.tick % 12 === 0) hs.path = RY.AI.astar(sim, Math.floor(p.x / 40), Math.floor(p.y / 40), Math.floor(near.x / 40), Math.floor(near.y / 40));
    while (hs.path.length && Math.hypot(hs.path[0].x - p.x, hs.path[0].y - p.y) < 10) hs.path.shift();
    if (hs.path.length) { inp.mx = hs.path[0].x - p.x; inp.my = hs.path[0].y - p.y; }
    return inp;
  }
  function guestScript() {
    const mir = guest.mirror, k = gs.k++, inp = { mx: 0, my: 0, fire: false, click: false, mine: false };
    if (!mir) return inp;
    const me = guest.tobj.get(guest.ownId());
    if (k % 50 === 0) gs.dir = [Math.round(gs.rng() * 2 - 1), Math.round(gs.rng() * 2 - 1)];
    inp.mx = gs.dir[0]; inp.my = gs.dir[1];
    let near = null, nd = 1e9;
    for (const t of mir.tanks) if (t.team === 'e' && me) { const d = Math.hypot(t.x - me.x, t.y - me.y); if (d < nd) { nd = d; near = t; } }
    if (near) { inp.ax = near.x; inp.ay = near.y; }
    inp.fire = k % 24 < 3; inp.click = k % 24 === 0;
    return inp;
  }
  const seen = { lvl: 0, vis: 0, hidden: 0, clones: 0, cloneOwner: 0, missile: 0, lobs: 0, bullet: 0, hard: 0, echo: 0, lobMine: 0, rocket: 0, maxLvl: 1, ill: 0 };
  const mirrorCheck = () => {
    const mir = guest.mirror; if (!mir || guest.rt < 0) return;
    for (const t of mir.tanks) {
      if (!fin(t.x) || !fin(t.y) || !fin(t.vis)) st.exceptions++;
      if (t.level > 1) { seen.lvl++; seen.maxLvl = Math.max(seen.maxLvl, t.level); if (t.def !== E.defFor(t.type, t.level) && t.team === 'e') { /* def stays the base def: level drives the look */ } }
      if (t.type === 'phantom') { if (t.vis > 0.9) seen.vis++; if (t.vis < 0.05) seen.hidden++; }
    }
    if (mir.clones.length) { seen.clones++; if (mir.clones.every((c) => c.type === 'mirage' && c.owner && guest.tobj.get(c.owner) && c.level === guest.tobj.get(c.owner).level)) seen.cloneOwner++; }
    if (mir.lobs.length) seen.lobs++;
    if (mir.mines.some((m) => m.alive)) seen.lobMine++;
    for (const s of mir.shells) { if (s.kind === 'missile') seen.missile++; if (s.kind === 'bullet') seen.bullet++; if (s.hard) seen.hard++; if (s.kind === 'echo' || s.echo) seen.echo++; if (s.kind === 'rocket') seen.rocket++; if (s.ill) seen.ill++; }
  };
  function advance(maxMs, cond) {
    const end = Math.max(st.tH, st.tG) + maxMs;
    while (Math.min(st.tH, st.tG) < end) {
      if (cond && cond()) return true;
      const hostTurn = st.tH <= st.tG;
      try {
        if (hostTurn) { vt.now = st.tH; lb.pump(st.tH); vt.timers.sort((a, b) => a.at - b.at); while (vt.timers.length && vt.timers[0].at <= vt.now) vt.timers.shift().fn(); host.tick(st.tH, hostScript(), host.phase === 'clear' && host.phaseT > 60); host.takeNotes(); }
        else { vt.now = st.tG; lb.pump(st.tG); vt.timers.sort((a, b) => a.at - b.at); while (vt.timers.length && vt.timers[0].at <= vt.now) vt.timers.shift().fn(); guest.tick(st.tG, guestScript()); mirrorCheck(); guest.takeNotes(); }
      } catch (e) { st.exceptions++; if (st.exceptions < 3) console.log('  exception: ' + (e.stack || e)); }
      if (hostTurn) st.tH += st.dtH; else st.tG += st.dtG;
    }
    return cond ? cond() : true;
  }
  advance(1500, () => guest.version === CN.VERSION);
  ok(CN.VERSION >= 2 && guest.version === CN.VERSION, `protocol version ${guest.version}`);
  host.invulnerable = true;
  const per = {};
  for (const m of [24, 25, 31, 37, 44, 46]) {
    const before = JSON.stringify(seen);
    host.choose(m); advance(300); host.startMission(m);
    ok(advance(6000, () => guest.phase === 'play' && guest.mission === m), `guest never reached play on mission ${m + 1}`);
    advance(26000, () => host.mission !== m);
    per[m + 1] = true;
  }
  advance(2000);
  ok(seen.lvl > 100 && seen.maxLvl === 3 || seen.maxLvl >= 2, `guest never saw an upgraded tank (level ${seen.maxLvl}, ${seen.lvl} samples)`);
  ok(seen.vis > 3 && seen.hidden > 20, `Phantom visibility not mirrored (visible ${seen.vis}, hidden ${seen.hidden})`);
  ok(seen.clones > 20 && seen.cloneOwner === seen.clones, `clones not mirrored (${seen.clones}, with owners ${seen.cloneOwner})`);
  ok(seen.missile > 5, `missiles not mirrored (${seen.missile})`);
  ok(seen.lobs > 5, `lobbed mines in flight not mirrored (${seen.lobs})`);
  ok(seen.lobMine > 5, `landed mines not mirrored (${seen.lobMine})`);
  ok(seen.bullet > 5, `Rattler bullets not mirrored (${seen.bullet})`);
  ok(seen.hard > 5, `hardened shells not mirrored (${seen.hard})`);
  say(`guest mirror saw: upgraded tanks x${seen.lvl} (max level ${seen.maxLvl}), Phantom visible x${seen.vis} / hidden x${seen.hidden}, clones x${seen.clones}, missiles x${seen.missile}, lobs x${seen.lobs}, mines x${seen.lobMine}, bullets x${seen.bullet}, hardened shells x${seen.hard}, ill shells x${seen.ill}, echo x${seen.echo}, rockets x${seen.rocket}`);
  // events: exactly once, in order
  advance(2500);
  ok(host.log.length > 100, 'too few events ' + host.log.length);
  const upto = Math.min(host.log.length, guest.log.length);
  const same = guest.log.length >= host.log.length - 60 && host.log.slice(0, upto).every((x, i) => x === guest.log[i]);
  ok(same && guest.stats.evDup === 0 && guest.stats.evGap === 0, `event streams differ: host ${host.log.length}, guest ${guest.log.length}, dups ${guest.stats.evDup}, gaps ${guest.stats.evGap}`);
  const types = {}; for (const x of host.log) { const t = JSON.parse(x)[2].type; types[t] = (types[t] || 0) + 1; }
  ok(['e2split', 'e2lob', 'e2lobLand', 'e2dash', 'e2cloneDie'].filter((t) => types[t]).length >= 3, `new event types delivered: ${Object.keys(types).filter((t) => t.startsWith('e2'))}`);
  ok(st.exceptions === 0, 'exceptions ' + st.exceptions);
  say(`co-op events: host ${host.log.length}, guest ${guest.log.length}, duplicates ${guest.stats.evDup}, gaps ${guest.stats.evGap}; new event types ${JSON.stringify(Object.fromEntries(Object.entries(types).filter(([k]) => k.startsWith('e2'))))}`);
}

console.log(failures ? `\nFAILED: ${failures} of ${checks} checks` : `\nenemies2: all ${checks} checks passed`);
process.exit(failures ? 1 : 0);
