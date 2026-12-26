// The Mimic: which hostiles are on the wheel, the wheel itself, every shape's weapon and ability, pips and lockout,
// allies and decoys, mode isolation, and random play over every mission and expedition room.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
const sandbox = { console, Math, JSON, Date, Float32Array, Float64Array, Int16Array, Uint8Array, localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } };
const ctx = vm.createContext(sandbox);
// the sim side of index.html, in its order
const skip = /^(render|audio|input|forms_hud|main|net|coop|coopui|showcase|survival_art|survival_ui|expedition_ui)|_(render|audio)$/;
const files = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/src="js\/(\w+)\.js"/g)].map((m) => m[1]).filter((f) => !skip.test(f));
for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const RY = ctx.RY, S = RY.Sim, M = RY.Mimic, MM = RY.MM, C = RY.CFG, CELL = C.CELL;

let checks = 0, fails = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('  FAIL: ' + m); } };
const section = (t) => console.log(t);
const pc = (c) => (c + 0.5) * CELL;
const log = [];
const step = (sim, inp, n = 1) => { for (let i = 0; i < n; i++) { S.step(sim, inp || {}); for (const e of sim.events) log.push(Object.assign({ t: sim.tick }, e)); } };
const evs = (type) => log.filter((e) => e.type === type);
const pointAt = (type) => { const q = M.spot(M.SHAPES.findIndex((s) => s.type === type)); return { ax: q.x, ay: q.y }; };

// an empty walled yard with a parked, harmless hostile far away so the mission does not end
function yard(shape, o = {}) {
  const sim = S.create(0, { seed: 5, mode: 'director' }), p = sim.player;
  for (let y = 1; y < C.ROWS - 1; y++) for (let x = 1; x < C.COLS - 1; x++) sim.grid[y][x] = 0;
  sim.tanks.length = 1; sim.shells = []; p.x = pc(5); p.y = pc(8);
  if (o.park !== false) dummy(sim, 24, 14);
  if (shape) { step(sim, { formKey: 'mimic' }); step(sim, {}, 90); if (p.mmType !== shape) M.swap(sim, p, shape); step(sim, {}, 45); }
  log.length = 0;
  return sim;
}
function dummy(sim, cx, cy, type = 'sentry') { const t = S.addTank(sim, type, pc(cx), pc(cy), 'e'); t.frozen = true; t.grace = 0; return t; }
const at = (cx, cy) => ({ ax: pc(cx), ay: pc(cy) });

section('the wheel holds every hostile with an ability');
{
  const on = M.SHAPES.map((s) => s.type), off = Object.keys(RY.TANKS).filter((t) => !on.includes(t) && !RY.TANKS[t].expBoss && !/^player/.test(t));
  ok(off.sort().join() === 'drifter,fable,mite,sentry', 'left out: ' + off);
  ok(new Set(on).size === on.length && on.every((t) => RY.TANKS[t]), 'duplicate or unknown shape');
  M.SHAPES.forEach((s, i) => { const q = M.spot(i); ok(M.pick(q.x, q.y) === s.type, `${s.type}: its spot does not pick it`); });
  ok(M.pick(MM.WHEEL.x + 5, MM.WHEEL.y) === null, 'the hub picks something');
  for (const s of M.SHAPES) ok(!s.def.boss && !s.def.splits && s.def.hp === 1, `${s.type}: the player's copy keeps a hostile-only flag`);
}

section('transform, wheel, fold back');
{
  const sim = yard(), p = sim.player;
  step(sim, { wheel: true, ax: 0, ay: 0 }, 5); ok(!p.mmWheel, 'Tab opened the wheel as the plain tank');
  step(sim, { formKey: 'mimic' }); step(sim, {}, 90);
  ok(p.form === 'mimic' && M.ready(p) && p.mmPips === 3 && p.def.name === 'Twin', 'did not become the Mimic');
  const cur = { ax: 900, ay: 100 };
  step(sim, { wheel: true, ...cur }, 10); ok(p.mmWheel && !p.mmWheel.sel, 'a resting cursor selected a shape');
  step(sim, { ...cur }); ok(!p.mmWheel && p.mmType === 'twin', 'a tap on Tab changed the shape');
  const s = S.spawnShell(sim, { x: 200, y: 100, ang: 0, speed: 4, ric: 0, owner: 99, team: 'e' }), x0 = s.x;
  step(sim, { wheel: true, ...cur }); step(sim, { wheel: true, fire: true, ...pointAt('hound') }, 50);
  ok(p.mmWheel.sel === 'hound' && s.x - x0 < 60, `the world did not slow (${Math.round(s.x - x0)} px)`);
  ok(!evs('fire').length, 'fired with the wheel open');
  step(sim, pointAt('hound')); ok(p.mmType === 'hound' && p.def.name === 'Hound' && !p.mmWheel, 'letting go did not morph');
  step(sim, { formKey: 'mimic' }); step(sim, {}, 40);
  ok(p.form === 'tank' && p.def === RY.TANKS.player && p.mmT === 0, 'did not fold back to the tank');
  step(sim, { formKey: 'mimic' }); step(sim, {}, 90); step(sim, { formKey: 'lumen' });
  ok(p.form === 'lumen' && p.def === RY.TANKS.player, 'crossing to the Lumen kept the shape\'s def');
  step(sim, {}, 90); step(sim, { formKey: 'mimic' }); step(sim, {}, 60);
  ok(p.form === 'mimic' && p.mmType === 'hound', 'coming back lost the last shape');
}

section('pips, collapse, lockout');
{
  const sim = yard('twin'), p = sim.player;
  for (let i = 0; i < 2; i++) { S.damageTank(sim, p, 1, 'shell'); ok(p.alive && p.mmPips === 2 - i, 'pip ' + i); step(sim, {}, 45); }
  S.damageTank(sim, p, 1, 'shell');
  ok(p.alive && p.form === 'tank' && p.def === RY.TANKS.player && p.mmLock === MM.LOCK && p.iframes > 0, 'the last pip did not fold the form');
  step(sim, { formKey: 'mimic' }); ok(p.form === 'tank' && sim.events.some((e) => e.type === 'mimicDeny'), 'no lockout');
  step(sim, {}, MM.LOCK); step(sim, { formKey: 'mimic' }); ok(p.form === 'mimic', 'still locked');
  const q = yard('twin'); S.damageTank(q, q.player, 1, 'shell'); step(q, {}, MM.PIP_REGEN + 5); ok(q.player.mmPips === 3, 'pip did not regrow');
}

section('weapons');
{
  // every shape's click kills a tank three to five cells ahead
  for (const s of M.SHAPES) {
    const sim = yard(s.type), foe = dummy(sim, 8, 8);
    let t = 0; for (; t < 260 && foe.alive; t++) step(sim, { fire: true, ...at(8, 8) });
    ok(!foe.alive, `${s.type}: its weapon did not destroy a parked tank`);
    ok(sim.player.alive && sim.player.mmPips >= 2, `${s.type}: hurt itself firing at a tank three cells away (${sim.player.mmPips} pips)`);
  }
  const n = (type, cell = [20, 8]) => { const sim = yard(type); step(sim, { fire: true, ...at(...cell) }); return sim.shells; };
  ok(n('twin').length === 2 && n('charger').length === 3 && n('janus').length === 2, 'volley sizes');
  ok(n('mirror')[0].ric === 3 && n('warden')[0].ric === 2, 'ricochets');
  { const e = n('echo')[0]; ok(e.echo && e.noSelf && e.life === MM.ECHO.life, 'echo shell'); }
  { const sim = yard('lobber'), foe = dummy(sim, 12, 8); for (let y = 4; y < 13; y++) sim.grid[y][8] = 1; step(sim, { fire: true, ...at(12, 8) }); step(sim, {}, 90); ok(!foe.alive, 'the mortar did not clear a wall'); }
  { const sim = yard('hound'), foe = dummy(sim, 12, 5); step(sim, { fire: true, ...at(12, 8) }); step(sim, {}, 240); ok(!foe.alive, 'the missile did not home on a hostile'); }
  { const sim = yard('needle'), a = dummy(sim, 9, 8), b = dummy(sim, 12, 8); step(sim, { fire: true, ...at(12, 8) }, 20); step(sim, at(12, 8), 5); ok(a.alive && !sim.shells.length, 'letting go early fired'); step(sim, { fire: true, ...at(12, 8) }, 42); step(sim, {}, 40); ok(!a.alive && !b.alive, 'the needle did not pierce'); }
  { const sim = yard('rocketeer'), p = sim.player; dummy(sim, 6, 8).x = p.x + 32; step(sim, { fire: true, ...at(12, 8) }); step(sim, {}, 20); ok(p.mmPips === 3, 'its own rocket hurt the Rocketeer'); }
  { const sim = yard('tosser'); step(sim, { fire: true, ...at(12, 8) }, 300); ok(M.shape('tosser').def.maxMines === 4 && sim.mines.length === 4, `tosser mines out: ${sim.mines.length}`); }
}

section('abilities');
{
  const mines = (type) => { const sim = yard(type), p = sim.player; for (let i = 0; i < 10; i++) { step(sim, { mine: true, space: true, mx: 1 }); step(sim, { mx: 1 }, 26); } return sim.mines.length; };
  ok(mines('twin') === 2 && mines('sapper') === 4 && mines('quartermaster') === 6, 'mine limits');
  {
    const sim = yard('bulwark'), p = sim.player; S.spawnShell(sim, { x: p.x + 120, y: p.y, ang: Math.PI, speed: 4, ric: 0, owner: 99, team: 'e' });
    step(sim, at(20, 8), 50); ok(evs('deflect').length === 1 && p.mmPips === 3, 'the shield did not deflect');
    S.spawnShell(sim, { x: p.x - 120, y: p.y, ang: 0, speed: 4, ric: 0, owner: 99, team: 'e' }); step(sim, at(20, 8), 50); ok(p.mmPips === 2, 'the shield covers the back');
  }
  {
    const sim = yard('splitter'), foe = dummy(sim, 12, 8); step(sim, { space: true });
    ok(M.allies(sim).length === 2 && M.allies(sim).every((t) => t.type === 'mite' && t.team === 'p'), 'no Mites'); step(sim, {}, 400);
    ok(!foe.alive && sim.player.mmPips === 3, 'the Mites did not fight, or hit their owner');
    const q = yard('splitter'); S.damageTank(q, q.player, 1); step(q); ok(M.allies(q).length === 2, 'a hit did not split');
    for (let i = 0; i < 6; i++) step(q, { space: true }, 500); ok(M.allies(q).length <= MM.ALLIES, 'too many allies');
  }
  {
    const sim = yard('skater'), p = sim.player, x = p.x; step(sim, { space: true, mx: 1 }); step(sim, {}, 12);
    ok(p.x - x > 60 && p.mmCharges === 2, `dash ${Math.round(p.x - x)} px`); for (let i = 0; i < 4; i++) step(sim, { space: true, mx: 1 }, 12); ok(p.mmCharges === 0, 'charges did not run out');
    step(sim, {}, 280); ok(p.mmCharges === 3, 'charges did not come back');
  }
  {
    const sim = yard('mirage'), p = sim.player; step(sim, { space: true }); const d = M.allies(sim);
    ok(d.length === 2 && d.every((t) => t.ill), 'no decoys'); const foe = dummy(sim, 9, 8); foe.x = d[0].x + 60; foe.y = d[0].y;
    ok(d.includes(RY.AI.target(sim, foe)), 'a hostile beside a decoy ignores it'); step(sim, {}, 200); ok(foe.alive, 'a decoy\'s shell did damage');
    step(sim, {}, MM.MIRAGE.life); ok(M.allies(sim).length === 0, 'decoys never expire');
  }
  {
    const sim = yard('phantom'), p = sim.player, foe = dummy(sim, 20, 8); step(sim, {}, 5); step(sim, { my: -1 }, 60);
    const g = RY.AI.target(sim, foe); ok(g !== p && Math.hypot(g.x - p.x, g.y - p.y) > 60, 'a hidden Phantom is still seen');
    step(sim, { fire: true, ...at(1, 1) }); step(sim, {}); ok(Math.hypot(RY.AI.target(sim, foe).x - p.x, RY.AI.target(sim, foe).y - p.y) < 5, 'firing did not give it away');
  }
  {
    const sim = yard('binder'), foe = dummy(sim, 6, 9, 'twin'); S.damageTank(sim, foe, 1); step(sim, {}, 2); step(sim, { space: true }); step(sim, {}, MM.BINDER.channel + 2);
    const a = M.allies(sim)[0]; ok(a && a.type === 'twin' && a.team === 'p' && !foe.alive, 'the wreck did not come back as an ally');
    const kills = JSON.stringify(sim.kills); S.damageTank(sim, a, 1); ok(!a.alive && JSON.stringify(sim.kills) === kills, 'losing an ally counted as a kill');
  }
  {
    const sim = yard('mason'), p = sim.player; for (const y of [5, 8, 11, 13]) { step(sim, { space: true, ...at(9, y) }); step(sim, {}, 45); }
    ok(sim.grid[5][9] === 2 && sim.grid[8][9] === 2 && sim.grid[11][9] === 2 && sim.grid[13][9] === 0, 'blocks'); step(sim, { space: true, ax: p.x, ay: p.y }); ok(sim.grid[8][5] === 0, 'block on itself');
    step(sim, {}, MM.MASON.life); ok(sim.grid[5][9] === 0 && sim.grid[8][9] === 0, 'blocks never crumble');
  }
  {
    const sim = yard('mole'), p = sim.player; step(sim, { space: true }); ok(p.under && S.untouchable(p), 'did not dig');
    S.spawnShell(sim, { x: p.x + 60, y: p.y, ang: Math.PI, speed: 4, ric: 0, owner: 99, team: 'e' }); step(sim, { fire: true, wheel: true, ...at(20, 8) }, 40); ok(p.mmPips === 3 && !evs('fire').length && !p.mmWheel, 'hit, fired or opened the wheel under the floor');
    step(sim, { formKey: 'mimic' }); ok(p.form === 'mimic', 'folded under the floor'); step(sim, { space: true }); ok(!p.under, 'did not surface');
    step(sim, {}, MM.MOLE.cd + 1); step(sim, { space: true }); step(sim, {}, MM.MOLE.max + 2); ok(!p.under, 'stayed under forever');
  }
  {
    const sim = yard('twine'), p = sim.player, foe = dummy(sim, 7, 9); step(sim, { space: true }); step(sim, { mx: 1 }, 70); step(sim, { my: 1 }, 40); ok(!foe.alive, 'the wire did not cut');
    step(sim, { mx: 1 }, 200); ok(!p.mmPost, 'the wire stretches without limit');
  }
}

section('a cooldown does not run while the wheel is open');
{
  const sim = yard('mole'), p = sim.player; step(sim, { space: true }); step(sim, {}, 15); step(sim, { space: true }); const cd = p.mmCds.mole;
  step(sim, { wheel: true, ax: 0, ay: 0 }, 80); ok(cd - p.mmCds.mole <= 1, 'the wheel refreshed an ability');
}

section('campaign and plain Director\'s Cut are untouched');
{
  const run = (mode, key) => { const sim = S.create(9, { seed: 11, mode }); let h = 0; for (let i = 0; i < 900; i++) { S.step(sim, { mx: Math.sin(i / 40), my: Math.cos(i / 30), fire: i % 20 === 0, ax: 500, ay: 300, wheel: key && i % 90 < 40, formKey: key && mode === 'campaign' && i % 200 === 5 ? 'mimic' : null }); for (const t of sim.tanks) h = (h * 31 + t.x * 1000 + t.y) % 1e9; } return h + '/' + sim.mim; };
  ok(run('campaign', true) === run('campaign', false), 'the campaign reacts to T or Tab');
  ok(run('director', true) === run('director', false), 'Tab changes the plain tank');
}

// ---------- random play ----------
function play(sim, ticks, seed, stats) {
  const rnd = S.mulberry32(seed), p = sim.player;
  let inp = {}, wheelT = 0, to = null;
  for (let i = 0; i < ticks && sim.status === 'play'; i++) {
    if (i % 12 === 0) { const foe = sim.tanks.find((t) => t.alive && t.team === 'e'), a = rnd() * 6.3, m = rnd() < 0.8; inp = { mx: m ? Math.cos(a) : 0, my: m ? Math.sin(a) : 0, ax: foe && rnd() < 0.8 ? foe.x : rnd() * 1040, ay: foe && rnd() < 0.8 ? foe.y : rnd() * 640, fire: rnd() < 0.7 }; }
    const o = Object.assign({}, inp, { space: rnd() < 0.04, secondary: rnd() < 0.02 }); o.mine = o.space || o.secondary; o.primary = o.fire;
    if (p.form === 'tank' && i % 30 === 0) o.formKey = 'mimic'; else if (rnd() < 0.001) o.formKey = ['colossus', 'lumen', 'wyrm', 'behemoth', 'dragon'][(rnd() * 5) | 0];
    else if (p.form !== 'mimic' && rnd() < 0.02) o.formKey = 'mimic';
    if (wheelT > 0) { wheelT--; Object.assign(o, wheelT > 0 ? { wheel: true } : {}, wheelT > 6 ? { ax: MM.WHEEL.x, ay: MM.WHEEL.y } : pointAt(to)); }
    else if (M.ready(p) && i % 100 === 0) { wheelT = 14; to = M.SHAPES[(rnd() * M.SHAPES.length) | 0].type; }
    S.step(sim, o);
    if (sim.events.some((e) => e.type === 'mimicSwap')) stats.seen.add(p.mmType);
    for (const e of sim.events) stats.ev[e.type] = (stats.ev[e.type] || 0) + 1;
    for (const t of sim.tanks) if (!Number.isFinite(t.x + t.y + t.vx + t.vy + t.turret)) throw new Error('NaN on ' + t.type);
    if (p.alive && p.form !== 'mimic' && p.def !== RY.TANKS.player) throw new Error('def leaked into ' + p.form);
    if (p.under && p.form !== 'mimic') throw new Error('under leaked');
    if (sim.tanks.filter((t) => t.mmAlly && t.alive).length > MM.ALLIES + 2) throw new Error('ally flood');
  }
}
section('the morph: starts as one drawing, ends as the other, and is a shape of its own in between');
{
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'render_morph.js'), 'utf8'), ctx, { filename: 'render_morph.js' });
  const G = RY.Morph, n = 105, c = (n - 1) / 2;
  const paint = (inside, rgb) => { const px = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) if (inside(i % n - c, Math.floor(i / n) - c)) px.set([...rgb, 255], i * 4); return px; };
  // a stubby red block and a slim blue one with a long gun
  const a = paint((x, y) => Math.abs(x) < 18 && Math.abs(y) < 18, [200, 0, 0]), b = paint((x, y) => (Math.abs(x) < 12 && Math.abs(y) < 9) || (x >= 0 && x < 40 && Math.abs(y) < 4), [0, 0, 200]);
  const ra = G.outline(a, n), rb = G.outline(b, n), at = (k) => { const d = new Uint8ClampedArray(n * n * 4); G.blend(d, a, b, n, k, Math.PI, ra, rb); return d; };
  const off = (p, q) => { let m = 0; for (let i = 3; i < p.length; i += 4) if ((p[i] > 128) !== (q[i] > 128)) m++; return m; };
  const area = (p) => { let m = 0; for (let i = 3; i < p.length; i += 4) if (p[i] > 128) m++; return m; };
  ok(Math.abs(ra[0] - 17) <= 1 && Math.abs(rb[0] - 39) <= 1, `outline reach ${ra[0]} ${rb[0]}`);
  ok(off(at(0), a) < area(a) * 0.03 && off(at(1), b) < area(b) * 0.06, `ends differ by ${off(at(0), a)} and ${off(at(1), b)} px`);
  const mid = at(0.5), r = G.between(ra, rb, 0.5, Math.PI);
  ok(off(mid, a) > area(a) * 0.08 && off(mid, b) > area(b) * 0.08, 'the middle is just one of the two');
  ok(r[0] > ra[0] + 4 && r[0] < rb[0] + 4, `the gun does not grow through the middle: ${r[0]}`);
  let last = at(0), jump = 0;
  for (let k = 1; k <= MM.SWAP; k++) { const d = at(k / MM.SWAP); jump = Math.max(jump, off(d, last)); last = d; for (let i = 3; i < d.length; i += 4) if (d[i] !== d[i]) ok(false, 'NaN pixel'); }
  ok(jump < area(a) * 0.25, `a frame jumps by ${jump} px of ${area(a)}`);
  const red = (p) => [p[(c * n + c) * 4], p[(c * n + c) * 4 + 2]];
  ok(red(at(0))[0] === 200 && red(at(1))[1] === 200, 'colours at the ends');
}
{
  const sim = yard('twin'), p = sim.player;
  M.swap(sim, p, 'needle');
  ok(p.mmFrom === 'twin' && p.mmSwap === MM.SWAP && p.def === M.shape('needle').def, 'a swap keeps the old shape for the morph and has the new rules at once');
  const x = p.x; step(sim, { mx: 1, my: 0 }, MM.SWAP); ok(p.mmSwap === 0 && p.x > x + 20, 'driving through a morph');
}
section('allies stay on your side');
{
  // glue a wreck of `type` back together next to the Binder
  const raise = (type, hx = 20) => {
    const sim = yard('binder', { park: false }), p = sim.player, w = dummy(sim, 6, 8, type); dummy(sim, hx, 8);
    w.hp = 1; S.damageTank(sim, w, 9, 'shell'); for (const t of sim.tanks) if (t.type === 'mite') { t.alive = false; t.mmDead = true; } step(sim, {}, 2); step(sim, { space: true }); step(sim, {}, MM.BINDER.channel + 2);
    return { sim, p, a: sim.tanks.find((t) => t.mmAlly && t.alive && t.type === type) };
  };
  const types = Object.keys(RY.TANKS).filter((t) => !/^player/.test(t) && !['mite', 'binder', 'sentry'].includes(t) && !RY.TANKS[t].boss && !RY.TANKS[t].expBoss);
  for (const type of types) {
    const { sim, p, a } = raise(type);
    ok(a, `${type}: not revived`); if (!a) continue;
    const foe = sim.tanks.find((t) => t.team === 'e' && t.alive), x = a.x, y = a.y, pips = p.mmPips; let far = 0, shots = 0;
    p.y = pc(3);
    foe.hp = 99;
    for (let i = 0; i < 1200; i++) { S.step(sim, {}); far = Math.max(far, Math.hypot(a.x - x, a.y - y)); shots += sim.events.filter((e) => (e.type === 'fire' && e.id === a.id) || e.type === 'mortarLaunch' || e.type === 'e2lob').length; }
    ok(shots > 0, `${type}: the revived tank never fires`);
    ok(type === 'mirror' || far > 20, `${type}: the revived tank stays put`);
    ok(p.form === 'mimic' && p.mmPips === pips, `${type}: hurt the player it fights for`);
  }
  const { sim, a } = raise('splitter');
  S.damageTank(sim, a, 9, 'shell');
  ok(sim.tanks.filter((t) => t.alive && t.team === 'e').length === 1, 'a revived Splitter splits into hostiles');
  for (const type of ['rocketeer', 'lobber', 'tosser']) {
    const r = raise(type, 13), foe = r.sim.tanks.find((t) => t.team === 'e' && t.alive), before = r.p.mmPips; foe.hp = 99; let near = 0;
    for (let i = 0; i < 1500; i++) { r.p.x = foe.x; r.p.y = foe.y + 34; S.step(r.sim, {}); near += r.sim.events.filter((e) => /xplosion|Boom/.test(e.type)).length; }
    ok(near > 0 && r.p.mmPips === before && r.p.form === 'mimic', `an allied ${type} blasts the player (${near} blasts)`);
  }
}
{
  const sim = yard('splitter'), p = sim.player;
  p.iframes = 0; S.x.explode(sim, p.x, p.y, 80, { dmg: 1 }); step(sim, {}, 3);
  ok(p.mmPips === MM.PIPS - 1 && M.allies(sim).length === 2, `Mites after a blast: ${M.allies(sim).length}`);
}
{
  const sim = yard('echo'), p = sim.player;
  step(sim, Object.assign({ fire: true }, at(20, 8)));
  const s = sim.shells.find((q) => q.owner === p.id); ok(s && s.echo, 'no Echo shell');
  M.swap(sim, p, 'splitter'); step(sim, { space: true });
  const m = M.allies(sim)[0]; m.frozen = true; s.x = m.x - 6; s.y = m.y; s.vx = 1; s.vy = 0; step(sim, {}, 6);
  ok(m.alive, 'an older shell kills a new ally');
}
{
  const sim = yard(null), w = dummy(sim, 6, 8, 'twin');
  S.damageTank(sim, w, 9, 'shell'); step(sim, {}, 30); step(sim, { formKey: 'mimic' }); step(sim, {}, 90);
  ok(sim.mim.wrecks.length === 0, 'an old kill turns into a fresh wreck');
}
{
  const sim = yard('twin'), p = sim.player; p.iframes = 0; S.damageTank(sim, p, 1, 'shell'); log.length = 0; step(sim, {}, MM.PIP_REGEN + 5);
  ok(evs('mimicMend').length === 1 && evs('mimicPip').length === 0, 'a pip back is not a hit');
}
for (const type of ['janus', 'needle', 'rocketeer', 'hound', 'echo']) {
  const X = RY.Expedition, sim = X.create(0, { seed: 3, mode: 'director', invulnerable: true }), p = sim.player;
  step(sim, { formKey: 'mimic' }); step(sim, {}, 90); M.swap(sim, p, type); step(sim, {}, 50); sim.shells = [];
  p.pu = { triple: 600, ric: 600, shield: 0, speed: 0 }; let n = 0, first = null;
  for (let i = 0; i < 60 && !n; i++) { step(sim, { fire: true, ax: p.x + 200, ay: p.y }); const mine = sim.shells.filter((s) => s.owner === p.id); n = mine.length; first = mine; }
  ok(n >= 3 && first.every((s) => s.ric > M.shape(type).def.ric), `${type}: pickups ignored, ${n} shells`);
}
section('random play: 50 missions, every expedition room');
{
  const stats = { seen: new Set(), ev: {} };
  for (let i = 0; i < RY.LEVELS.length; i++) { try { play(S.create(i, { seed: i + 1, mode: 'director', invulnerable: i % 2 === 0 }), 2400, i + 77, stats); checks++; } catch (e) { ok(false, `mission ${i + 1}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } }
  const X = RY.Expedition;
  RY.Rooms.EXPEDITIONS.forEach((d, ei) => d.rooms.forEach((_, ri) => {
    try { const sim = X.create(ei, { seed: ei * 9 + ri, mode: 'director', invulnerable: ri % 2 === 0 }); if (ri) X.loadRoom(sim, ri, 'restart'); play(sim, 1800, ei * 31 + ri, stats); checks++; } catch (e) { ok(false, `${d.id} room ${ri + 1}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); }
  }));
  ok(stats.seen.size === M.SHAPES.length, `shapes reached: ${stats.seen.size}`);
  for (const e of ['mimicMites', 'mimicDecoys', 'mimicRevive', 'mimicSurface', 'mimicPost', 'e2dash', 'e3block', 'mimicCollapse']) ok(stats.ev[e] > 0, `random play never produced ${e}`);
}

console.log(`\n${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
