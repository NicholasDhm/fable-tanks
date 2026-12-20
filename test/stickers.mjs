// Stickers: the five modifiers' rules against every damage source, the Director's Cut forms' attacks, where they appear, and the co-op wire.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const vt = { now: 0, timers: [] };
const mem = new Map();
const ctx = vm.createContext({
  console, Math, JSON, Date,
  localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
  setTimeout: (fn, ms) => { vt.timers.push({ at: vt.now + (ms || 0), fn }); return vt.timers.length; }
});
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'wyrm', 'behemoth', 'dragon', 'form_lumen', 'form_wyrm', 'form_behemoth', 'form_dragon', 'survival', 'exp_mods', 'rooms', 'hazards', 'expedition', 'net', 'coop']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, X = S.x, ST = RY.Stickers, K = RY.STICKERS, C = RY.CFG, CELL = C.CELL, TT = C.TILE, V = RY.Survival, N = RY.Net, CN = RY.CoopNet;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const section = (t) => console.log('\n== ' + t + ' ==');

// ---------- helpers ----------
function arena(o) {
  o = o || {};
  const sim = S.create(0, { seed: 5, mode: o.mode || 'campaign' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = []; sim.mortars = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = TT.FLOOR;
  sim.player.x = 100; sim.player.y = 100; sim.player.hp = sim.player.maxHp = 1;
  return sim;
}
const drain = (sim) => { (sim.log ||= []).push(...sim.events.map((e) => Object.assign({ tick: sim.tick }, e))); };
const step = (sim, inp) => { S.step(sim, inp || {}); drain(sim); };
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) step(sim, inp); };
const evs = (sim, type) => (sim.log || []).filter((e) => e.type === type);
const foe = (sim, type, x, y, id) => {
  const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; t.grace = 99999;
  if (id) ok(ST.give(sim, t, id), `${type} could not carry ${id}`);
  return t;
};
// the damage sources a stickered tank meets in the field; each does one hit worth of damage that would destroy a plain hp-1 tank
const SOURCES = {
  shell(sim, t) {
    S.spawnShell(sim, { x: t.x - 30, y: t.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' });
    for (let k = 0; k < 12; k++) step(sim);
  },
  mine(sim, t) {
    const m = { id: sim.nextId++, x: t.x, y: t.y, owner: sim.player.id, team: 'p', age: 100, alive: true, nextBeep: 1e9 };
    sim.mines.push(m); X.detonateMine(sim, m); drain(sim); step(sim);
  },
  blast(sim, t) { sim.cause = sim.player.id; X.explode(sim, t.x, t.y, 60, { dmg: 1, walls: false }); drain(sim); step(sim); }
};

section('data and eligibility');
{
  ok(K.IDS.length === 5 && ['armoured', 'bubble', 'volatile', 'swift', 'rapid'].every((i) => K.IDS.includes(i)), 'the five stickers');
  ok(K.BUBBLE.regrow === 480 && K.VOLATILE.radius === 1.25 * CELL && K.VOLATILE.warn === 12 && K.SWIFT.speed === 1.3 && K.RAPID.reload === 1.3, 'numbers in RY.STICKERS');
  const sim = arena();
  ok(ST.give(sim, foe(sim, 'twin', 400, 300), 'armoured'), 'a plain tank takes a sticker');
  const boss = foe(sim, 'warden', 500, 300), mite = foe(sim, 'mite', 600, 300), sentry = foe(sim, 'sentry', 700, 300);
  for (const id of K.IDS) ok(!ST.give(sim, boss, id) && !boss.stk, `bosses never carry ${id}`);
  for (const id of K.IDS) ok(!ST.give(sim, mite, id) && !mite.stk, `Mites never carry ${id}`);
  ok(!ST.give(sim, sim.player, 'armoured') && !sim.player.stk, 'player tanks never carry stickers');
  ok(!ST.give(sim, sentry, 'swift') && ST.give(sim, sentry, 'rapid'), 'a tank that cannot move is not given Swift');
  ok(!ST.give(sim, foe(sim, 'twin', 800, 300), 'nonsense'), 'unknown sticker refused');
  // a Splitter's Mites do not inherit its sticker
  for (const id of ['rapid', 'volatile']) {
    const s2 = arena(), sp = foe(s2, 'splitter', 600, 300, id);
    s2.player.x = 100;
    S.damageTank(s2, sp, 99); drain(s2);
    const mites = s2.tanks.filter((t) => t.type === 'mite');
    ok(mites.length === 2 && mites.every((m) => !m.stk), `${id} Splitter: two Mites, none stickered`);
  }
  // Mirage decoys
  const s3 = arena(), mg = foe(s3, 'mirage', 600, 300, 'rapid');
  RY.Enemies2.spawnClones(s3, mg, 2);
  ok((s3.clones || []).length >= 2 && s3.clones.every((c) => !c.stk) && s3.clones.every((c) => !ST.give(s3, c, 'armoured')), 'Mirage decoys carry no sticker and cannot be given one');
  // a hostile's sticker survives a level above 1
  const s4 = arena(), l3 = S.addTank(s4, 'echo', 500, 300, 'e', 3);
  ok(ST.give(s4, l3, 'bubble') && l3.level === 3 && l3.stk.on === 1, 'level 3 tanks carry stickers');
}

section('Armoured: the plate takes one hit from a shell, a mine and a blast');
for (const [name, src] of Object.entries(SOURCES)) {
  const sim = arena(), t = foe(sim, 'drifter', 600, 300, 'armoured');
  src(sim, t);
  ok(t.alive && t.stk.on === 0 && evs(sim, 'stkPlate').length === 1 && evs(sim, 'tankDestroyed').length === 0, `${name}: first hit costs the plate, tank alive`);
  src(sim, t);
  ok(t.alive && evs(sim, 'stkPlate').length === 1, `${name}: a second hit inside the same-hit window is swallowed`);
  run(sim, K.GRACE + 5); src(sim, t);
  ok(!t.alive && evs(sim, 'tankDestroyed').length === 1, `${name}: the next hit destroys it; the plate never returns`);
}
{
  // a tank with more hit points keeps them: the plate is an extra hit on top
  const sim = arena(), t = foe(sim, 'twin', 600, 300, 'armoured'); t.hp = t.maxHp = 2;
  SOURCES.shell(sim, t); run(sim, 40);
  ok(t.hp === 2 && t.stk.on === 0, 'plate absorbs before hit points');
  SOURCES.shell(sim, t);
  ok(t.alive && t.hp === 1, 'then hit points count as usual');
}

section('Bubble: absorbs one hit from any source, re-forms 480 ticks after the pop');
for (const [name, src] of Object.entries(SOURCES)) {
  const sim = arena(), t = foe(sim, 'drifter', 600, 300, 'bubble');
  src(sim, t);
  const pop = evs(sim, 'stkPop');
  ok(t.alive && t.stk.on === 0 && pop.length === 1, `${name}: pops, tank alive`);
  run(sim, K.BUBBLE.regrow - 2 - (sim.tick - pop[0].tick));
  ok(t.stk.on === 0 && evs(sim, 'stkForm').length === 0, `${name}: still down just before 8 s`);
  run(sim, 4);
  const form = evs(sim, 'stkForm');
  ok(t.stk.on === 1 && form.length === 1 && form[0].tick - pop[0].tick === K.BUBBLE.regrow, `${name}: re-forms exactly ${K.BUBBLE.regrow} ticks after the pop (${form[0] && form[0].tick - pop[0].tick})`);
  src(sim, t);
  ok(t.alive && evs(sim, 'stkPop').length === 2, `${name}: and absorbs the next hit`);
}
{
  // a hit while it is down kills a plain tank and a hurt one restarts the countdown
  const sim = arena(), t = foe(sim, 'twin', 600, 300, 'bubble'); t.hp = t.maxHp = 3;
  SOURCES.mine(sim, t); const pop = sim.tick;
  run(sim, 300);
  SOURCES.shell(sim, t);
  const at = t.stk.at;
  ok(t.hp === 2 && t.stk.on === 0 && at > pop + 300 + K.BUBBLE.regrow - 14 && at <= sim.tick + K.BUBBLE.regrow, `a hit while down costs a hit point and restarts the 8 s (hp ${t.hp}, due at ${at}, now ${sim.tick})`);
  run(sim, at - sim.tick - 1);
  ok(t.stk.on === 0 && at > pop + K.BUBBLE.regrow, 'still down a tick before, long after the first pop was due');
  run(sim, 1);
  ok(t.stk.on === 1, 're-forms 8 s after the last hit');
  const p2 = arena(), q = foe(p2, 'drifter', 600, 300, 'bubble');
  SOURCES.shell(p2, q); run(p2, K.GRACE + 2); SOURCES.shell(p2, q);
  ok(!q.alive, 'a plain tank hit while the bubble is down dies');
  ok(pop > 0, 'sanity');
}

section('Volatile, Swift and Rapid never absorb');
for (const id of ['volatile', 'swift', 'rapid']) {
  const sim = arena(), t = foe(sim, 'twin', 600, 300, id);
  SOURCES.shell(sim, t);
  ok(!t.alive, `${id}: a single shell destroys it`);
}

section('the Director forms: any attack that would destroy a normal tank costs the sticker once');
function dbare() {
  const sim = S.create(0, { seed: 3, mode: 'director' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = []; sim.mortars = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = TT.FLOOR;
  sim.player.x = 200; sim.player.y = 300;
  return sim;
}
const becomes = (sim, id, ready) => { step(sim, { formKey: id }); for (let k = 0; k < 220 && !ready(sim.player); k++) step(sim); return sim.player; };
const FORMS = {
  colossus: {
    prep(sim) { becomes(sim, 'colossus', (p) => S.active(sim, p)); return { x: 520, y: 300 }; },
    attack(sim, t) { return { ax: t.x, ay: t.y, fire: true }; }, ticks: 1
  },
  lumen: {
    prep(sim) { becomes(sim, 'lumen', (p) => RY.Lumen.ready(p)); run(sim, 40); return { x: 700, y: 300 }; },
    attack(sim, t) { return { ax: 900, ay: 300, fire: true }; }, ticks: 140
  },
  wyrm: {
    prep(sim) { const p = becomes(sim, 'wyrm', (q) => RY.Wyrm.ready(q)); return { x: p.x + 80, y: p.y + 20 }; },
    attack(sim, t) { return { primary: true, ax: sim.player.x + 200, ay: sim.player.y }; }, ticks: 30, once: true
  },
  behemoth: {
    prep(sim) { becomes(sim, 'behemoth', (p) => RY.Behemoth.ready(p)); run(sim, 40); return { x: 700, y: 300 }; },
    attack(sim, t) { return { ax: 900, ay: 300, fire: true }; }, ticks: 140
  },
  dragon: {
    prep(sim) { becomes(sim, 'dragon', (p) => RY.Dragon.ready(p)); return { x: 700, y: 300 }; },
    attack(sim, t) { return { ax: t.x, ay: t.y, primary: true }; }, ticks: 140, once: true
  }
};
for (const [fid, F] of Object.entries(FORMS)) {
  // control: a plain tank in the attack's path dies
  const c = dbare(), cp = F.prep(c), ct = foe(c, 'sentry', cp.x, cp.y);
  const first = (sim, t, inp) => { let died = -1; for (let k = 0; k < F.ticks; k++) { step(sim, k === 0 || !F.once ? inp(sim, t) : {}); if (!t.alive) { died = k; break; } } return died; };
  const died = first(c, ct, F.attack);
  ok(died >= 0, `${fid}: the attack destroys a plain tank (control)`);
  for (const id of ['armoured', 'bubble']) {
    const sim = dbare(), pt = F.prep(sim), t = foe(sim, 'sentry', pt.x, pt.y, id);
    let spent = -1, dead = -1;
    for (let k = 0; k < F.ticks; k++) {
      step(sim, k === 0 || !F.once ? F.attack(sim, t) : {});
      if (spent < 0 && !t.stk.on) spent = k;
      if (!t.alive) { dead = k; break; }
    }
    console.log(`  ${fid} vs ${id}: plain tank dies at tick ${died}, sticker spent at ${spent}, stickered tank ${dead < 0 ? 'survives' : 'dies at ' + dead}`);
    ok(spent >= 0 && spent <= died, `${fid} vs ${id}: the sticker is spent on the first contact (tick ${spent}, plain tank died at ${died})`);
    ok(spent >= 0 && (dead < 0 || dead >= spent + K.GRACE), `${fid} vs ${id}: the tank survives that first attack (spent ${spent}, died ${dead})`);
    if (F.once) {
      // a second attack after the same-hit window destroys it
      run(sim, K.GRACE + 5 + (sim.player.cdWhip || 0));
      for (let k = 0; k < F.ticks && t.alive; k++) step(sim, k === 0 ? F.attack(sim, t) : {});
      ok(!t.alive, `${fid} vs ${id}: the second attack destroys it`);
    }
  }
}

section('Volatile: blast radius, warning, chain, walls');
{
  const R = K.VOLATILE.radius, W = K.VOLATILE.warn;
  const sim = arena(), a = foe(sim, 'twin', 600, 300, 'volatile');
  const near = foe(sim, 'twin', 600 + R - 8, 300), far = foe(sim, 'twin', 600, 300 + R + 14), edge = foe(sim, 'twin', 600 - R - 3, 300);
  sim.grid[6][15] = TT.BREAK; sim.grid[6][14] = TT.WALL; const m = { id: sim.nextId++, x: 630, y: 275, owner: 99, team: 'e', age: 100, alive: true, nextBeep: 1e9 }; sim.mines.push(m);
  sim.player.x = 600; sim.player.y = 300 + R + 30; sim.player.hp = sim.player.maxHp = 1;
  SOURCES.shell(sim, a);
  const dead = evs(sim, 'tankDestroyed')[0], blasts0 = evs(sim, 'explosion').length;
  ok(dead && blasts0 === 0 && near.alive && far.alive && evs(sim, 'stkFuse').length === 1, 'the kill itself does not blast; a fuse warning is issued');
  run(sim, 40);
  const ex = evs(sim, 'explosion');
  ok(ex.length === 1 && ex[0].tick - dead.tick === W && ex[0].radius === R, `the blast comes ${W} ticks after the kill at radius ${R} (${ex[0] && ex[0].tick - dead.tick}, ${ex[0] && ex[0].radius})`);
  ok(!near.alive && !edge.alive, 'hostiles inside the radius (plus a third of a hull) die');
  ok(far.alive && sim.player.alive, 'a tank outside the radius survives');
  ok(sim.grid[6][15] === TT.BREAK && sim.grid[6][14] === TT.WALL && evs(sim, 'wallBreak').length === 0, 'walls untouched, breakable ones too');
  ok(m.alive, 'a mine inside the blast is not set off');
  // the player inside the radius is hurt, and can back off during the warning
  for (const back of [false, true]) {
    const s2 = arena(), v = foe(s2, 'twin', 600, 300, 'volatile'), p = s2.player;
    p.x = 600 - 30; p.y = 300; p.hp = p.maxHp = 1;
    SOURCES.shell(s2, v);
    // the kill was made by a shell of the player's; the player is 30 px from the blast
    if (back) { p.x = 600 - R - 40; }
    run(s2, 30);
    ok(back ? p.alive : !p.alive, back ? 'backing off during the warning survives the blast' : 'standing next to it is fatal');
  }
  // chain: A -> B -> C, each 12 ticks after the one before
  const s3 = arena(), A = foe(s3, 'twin', 500, 300, 'volatile'), B = foe(s3, 'twin', 500 + 44, 300, 'volatile'), Cc = foe(s3, 'twin', 500 + 88, 300);
  SOURCES.shell(s3, A); run(s3, 60);
  const kills = evs(s3, 'tankDestroyed'), ex3 = evs(s3, 'explosion');
  ok(kills.length === 3 && !A.alive && !B.alive && !Cc.alive, 'a chain of three');
  ok(ex3.length === 2 && ex3[1].tick - ex3[0].tick === W && kills[1].tick - kills[0].tick === W && kills[2].tick - kills[1].tick === W, `each blast follows the one before by ${W} ticks (${ex3.map((e) => e.tick)})`);
  // an Armoured neighbour spends its plate on the blast
  const s4 = arena(), v4 = foe(s4, 'twin', 500, 300, 'volatile'), ar = foe(s4, 'twin', 530, 300, 'armoured');
  SOURCES.shell(s4, v4); run(s4, 30);
  ok(ar.alive && ar.stk.on === 0, 'an Armoured tank in the blast loses its plate and lives');
}

section('Swift +30% driving, Rapid +30% reload');
{
  const sim = arena(), plain = foe(sim, 'twin', 200, 200), sw = foe(sim, 'twin', 200, 400, 'swift');
  for (let k = 0; k < 40; k++) { S.drive(sim, plain, 1, 0); S.drive(sim, sw, 1, 0); }
  const dp = plain.x - 200, ds = sw.x - 200;
  ok(Math.abs(ds / dp - 1.3) < 0.02 && Math.abs(Math.hypot(sw.vx, sw.vy) / Math.hypot(plain.vx, plain.vy) - 1.3) < 0.001, `Swift covers 1.3x the ground (${(ds / dp).toFixed(3)}), top speed ratio ${(sw.vx / plain.vx).toFixed(3)}`);
  const tk = (t) => { t.cool = 130; let n = 0; while (t.cool > 0 && n < 400) { X.tickTimers(t); n++; } return n; };
  const np = tk(foe(sim, 'twin', 300, 300)), nr = tk(foe(sim, 'twin', 300, 340, 'rapid'));
  ok(np === 130 && nr >= 99 && nr <= 101, `reload 130 ticks plain, ${nr} with Rapid (130/1.3 = 100)`);
  // over many shots the ratio is 1.3
  const r = foe(sim, 'twin', 300, 380, 'rapid'); let total = 0; for (let i = 0; i < 50; i++) { r.cool = 90; while (r.cool > 0) { X.tickTimers(r); total++; } }
  ok(Math.abs(90 * 50 / total - 1.3) < 0.02, `fire rate over 50 reloads ${(90 * 50 / total).toFixed(3)}x`);
  // movement only: Swift leaves the reload alone, Rapid leaves speed alone
  const a = foe(sim, 'twin', 300, 420, 'swift'); a.cool = 100; for (let i = 0; i < 100; i++) X.tickTimers(a);
  const b = foe(sim, 'twin', 300, 460, 'rapid'), b0 = { x: b.x }; for (let i = 0; i < 20; i++) S.drive(sim, b, 1, 0);
  const pl = foe(sim, 'twin', 300, 500); for (let i = 0; i < 20; i++) S.drive(sim, pl, 1, 0);
  ok(a.cool === 0 && Math.abs((b.x - b0.x) - (pl.x - 300)) < 1e-9, 'Swift is movement only, Rapid reload only');
  // a stickered tank in a real step fires sooner
  const f = (id) => { const s = arena(), t = S.addTank(s, 'twin', 800, 300, 'e'); t.grace = 0; t.frozen = false; if (id) ST.give(s, t, id); s.player.x = 300; s.player.y = 300; s.player.invulnerable = true; s.invulnerable = true; run(s, 1500); return evs(s, 'fire').filter((e) => e.team === 'e').length; };
  const fp = f(null), fr = f('rapid');
  ok(fr > fp * 1.15, `a Rapid Twin fires ${fr} times against ${fp} in 25 s`);
}

section('missions: 1-30 unchanged, 31-50 ramp');
{
  const fp = (i) => { const p = RY.parseLevel(i); return JSON.stringify([RY.LEVELS[i].rows, p.enemies.map((e) => [e.type, e.cx, e.cy, e.level || 1])]); };
  const h = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; };
  const sig = RY.LEVELS.map((_, i) => h(fp(i)));
  ok(sig.length === 50, '50 missions');
  // fingerprint of the maps and the enemy list, taken before stickers existed
  const BASE = [4139663142, 2024564832, 668738505, 2266362740, 928314940, 1991448682, 3522901989, 820423743, 3753808334, 105039380, 3958921986, 1083822396, 1404930043, 1137170099, 3453039490, 2668344455, 2517005551, 941706432, 3053403250, 3233063233, 454435285, 3847096364, 595116069, 2645212417, 3169916438, 2956733399, 3528201594, 646925364, 3195399980, 3099118088, 2757825147, 538698132, 2233443377, 186681179, 1641386778, 512500932, 2189208025, 2985022820, 2310098123, 3425399496, 452196093, 716945701, 412641256, 3702186651, 2187508849, 3154545127, 3117903245, 567145192, 779793299, 1250972635];
  // missions where enemies3.js swapped in its five types are checked there (sticker cells unchanged) instead
  const E3T = new Set(RY.Enemies3 ? RY.Enemies3.TYPES : []), skip = (i) => RY.parseLevel(i).enemies.some((e) => E3T.has(e.type));
  ok(sig.every((v, i) => v === BASE[i] || skip(i)), 'every mission map and enemy list is exactly as before stickers: ' + sig.map((v, i) => (v === BASE[i] || skip(i) ? '' : i + 1)).filter(Boolean).join(','));
  const none = [];
  for (let i = 0; i < 30; i++) {
    const p = RY.parseLevel(i), sim = S.create(i, { seed: 1 });
    if (p.enemies.some((e) => e.stk) || sim.tanks.some((t) => t.stk) || sim.stk) none.push(i + 1);
  }
  ok(!none.length, 'missions 1-30 have no stickers: ' + none.join(','));
  const counts = [];
  for (let i = 30; i < 50; i++) {
    const p = RY.parseLevel(i), sim = S.create(i, { seed: 1 });
    const foes = p.enemies.filter((e) => e.type !== 'warden'), st = p.enemies.filter((e) => e.stk);
    const live = sim.tanks.filter((t) => t.stk);
    ok(live.length === st.length && live.every((t) => t.team === 'e' && !t.def.boss && K.IDS.includes(t.stk.id)), `M${i + 1}: stickers reach the sim`);
    ok(p.enemies.every((e) => !e.stk || e.type !== 'warden'), `M${i + 1}: no boss carries one`);
    ok(st.every((e) => { const q = sim.tanks.find((t) => t.stk && t.x === (e.cx + 0.5) * CELL && t.y === (e.cy + 0.5) * CELL); return q && q.stk.id === e.stk && q.type === e.type; }), `M${i + 1}: each sticker on the tank the map names`);
    counts.push([i + 1, st.length, foes.length]);
  }
  console.log('  stickers / hostiles: ' + counts.map((c) => `M${c[0]} ${c[1]}/${c[2]}`).join(', '));
  ok(counts[0][1] === 1 && counts[1][1] === 1 && counts[2][1] === 1 && counts[3][1] === 1, 'one stickered tank in the low 30s');
  const frac = (a, b) => counts.slice(a - 31, b - 30).reduce((s, c) => s + c[1], 0) / counts.slice(a - 31, b - 30).reduce((s, c) => s + c[2], 0);
  ok(frac(31, 36) < frac(37, 42) && frac(37, 42) < frac(43, 50) + 0.06 && frac(43, 50) >= 0.4 && frac(43, 50) <= 0.62, `ramp ${frac(31, 36).toFixed(2)} -> ${frac(37, 42).toFixed(2)} -> ${frac(43, 50).toFixed(2)}`);
  const m50 = counts[19];
  ok(m50[1] / m50[2] >= 0.4 && m50[1] / m50[2] <= 0.62, `about half the tanks carry one by mission 50 (${m50[1]}/${m50[2]})`);
  const ids = new Set(); for (let i = 30; i < 50; i++) for (const e of RY.parseLevel(i).enemies) if (e.stk) ids.add(e.stk);
  ok(ids.size === 5, 'all five appear in the campaign: ' + [...ids].join(','));
}

section('Survival: waves 1-11 unchanged, later waves roll deterministically');
{
  const SK = K.SURVIVAL;
  ok(SK.from === 12, 'stickers start at wave 12');
  const noSk = (seed, w) => { const was = SK.from; SK.from = 1e9; const p = V.plan(seed, w); SK.from = was; return p; };
  let same = true, noField = true;
  for (let seed = 1; seed <= 40; seed++) for (let w = 1; w <= 11; w++) {
    const a = JSON.stringify(V.plan(seed * 31, w)), b = JSON.stringify(noSk(seed * 31, w));
    if (a !== b) same = false;
    if (/stk|stickers/.test(a)) noField = false;
  }
  ok(same && noField, 'plans of waves 1-11 are identical with and without the sticker rule, and carry no sticker field');
  let spentOk = true, n12 = 0, n30 = 0, tanks12 = 0, tanks30 = 0, mixSame = 0;
  for (let seed = 1; seed <= 200; seed++) {
    for (const w of [12, 20, 30]) {
      const p = V.plan(seed * 7, w), q = V.plan(seed * 7, w);
      if (JSON.stringify(p) !== JSON.stringify(q)) spentOk = false;
      const nW = p.wardens;
      if (nW === 0 && (p.spent > p.budget || p.budget - p.spent >= 2)) spentOk = false;
      const n = p.stickers.filter(Boolean).length;
      if (w === 12) { n12 += n; tanks12 += p.list.length; } else if (w === 30) { n30 += n; tanks30 += p.list.length; }
      if (p.stickers.some((s, i) => s && (p.list[i] === 'warden' || (s === 'swift' && p.list[i] === 'sentry')))) spentOk = false;
      if (p.stickers.length !== p.list.length || p.groups.some((g) => g.stks.length !== g.types.length)) spentOk = false;
    }
    mixSame += JSON.stringify(V.plan(seed, 12)) === JSON.stringify(V.plan(seed, 12)) ? 1 : 0;
  }
  ok(spentOk && mixSame === 200, 'later plans: deterministic, within budget (a sticker costs ' + SK.cost + '), none on a Warden, no Swift on a Sentry');
  ok(n12 > 0 && n30 > n12 * 2 && n30 / tanks30 > n12 / tanks12 * 2, `the roll rises with the wave: ${(100 * n12 / tanks12).toFixed(1)}% of tanks at wave 12, ${(100 * n30 / tanks30).toFixed(1)}% at wave 30`);
  ok(JSON.stringify(V.plan(1, 20)) !== JSON.stringify(V.plan(2, 20)), 'a different seed gives a different wave');
  // played out: stickered tanks appear, wave 1-11 spawn none
  const play = (w, seed) => {
    const sim = S.create(0, { seed: 9, mode: 'campaign', survival: { arena: 0, seed } });
    sim.player.invulnerable = true; sim.invulnerable = true;
    V.startWave(sim, w);
    const seen = [];
    for (let k = 0; k < 2400; k++) {
      S.step(sim, {});
      for (const t of sim.tanks) if (t.team === 'e' && t.type !== 'mite' && !t.seen) { t.seen = true; seen.push(t); }
      if (sim.sv.spawned >= sim.sv.plan.list.length) break;
    }
    return { sim, seen };
  };
  let early = 0, spawned = 0;
  for (const w of [1, 5, 11]) { const r = play(w, 1234); spawned += r.seen.length; early += r.seen.filter((t) => t.stk).length; }
  ok(spawned > 10 && early === 0, `waves 1, 5 and 11 spawned ${spawned} tanks, ${early} stickered`);
  let hit = 0;
  for (const seed of [11, 12, 13, 14, 15]) {
    const r = play(24, seed), pl = r.sim.sv.plan;
    const want = pl.stickers.filter(Boolean).length, got = r.seen.filter((t) => t.stk).length;
    if (want && want === got && r.seen.every((t) => !t.stk || pl.stickers.includes(t.stk.id))) hit++;
    ok(want === got, `seed ${seed} wave 24: ${got} stickered tanks spawned of ${want} planned`);
  }
  ok(hit >= 3, 'stickered tanks spawn as planned');
  // scrap: worth more
  const sc = (id) => {
    const sim = S.create(0, { seed: 9, mode: 'campaign', survival: { arena: 0, seed: 77 } });
    sim.tanks.length = 1; const t = S.addTank(sim, 'twin', 500, 300, 'e'); if (id) ST.give(sim, t, id);
    sim.cause = sim.player.id; sim.via = null; S.damageTank(sim, t, 99);
    return sim.sv.scraps[sim.sv.scraps.length - 1].v;
  };
  const base = sc(null), more = sc('rapid');
  ok(more > base && Math.abs(more / base - SK.scrapK) < 0.08, `a stickered tank is worth ${more} scrap against ${base}`);
}

section('co-op: sticker state rides the snapshot');
{
  ok(CN.VERSION === 7, 'protocol version 7: ' + CN.VERSION);
  const sim = arena();
  const a = foe(sim, 'twin', 300, 200, 'armoured'), b = foe(sim, 'twin', 400, 200, 'bubble'), c = foe(sim, 'twin', 500, 200, 'volatile'), d = foe(sim, 'twin', 600, 200), e = foe(sim, 'twin', 700, 200, 'rapid');
  e.rise = 0.4;
  const s = foe(sim, 'twin', 800, 200, 'swift');
  SOURCES.mine(sim, a); SOURCES.shell(sim, b); run(sim, 100);
  const wire = JSON.parse(JSON.stringify(CN.encSnap(sim, 1, 0, null)));
  const dec = CN.decSnap(wire), row = (t) => dec.tanks.get(t.id);
  const back = (t) => ST.unpack(row(t).stk);
  ok(back(a).id === 'armoured' && back(a).on === 0, 'armoured, plate off');
  ok(back(b).id === 'bubble' && back(b).on === 0 && back(b).t === b.stk.t && b.stk.t > 0 && b.stk.t < K.BUBBLE.regrow, `bubble down with its regrow timer (${back(b).t} of ${b.stk.t})`);
  ok(back(c).id === 'volatile' && back(s).id === 'swift' && back(e).id === 'rapid', 'volatile, swift and rapid');
  ok(!row(d).stk && ST.unpack(row(d).stk) === undefined, 'a plain tank carries none');
  ok(Math.abs(row(e).rise - 0.4) < 0.01 && row(e).stk, 'rise and sticker share a row');
  ok(Math.abs(row(a).x - a.x) < 0.1 && row(a).hp === a.hp, 'the rest of the row is unchanged');
  run(sim, K.BUBBLE.regrow);
  const up = ST.unpack(CN.decSnap(JSON.parse(JSON.stringify(CN.encSnap(sim, 1, 0, null)))).tanks.get(b.id).stk);
  ok(up.on === 1 && up.t === 0, 'bubble back up');
  for (let i = 0; i < 50; i++) for (const id of K.IDS) for (const on of [0, 1]) { const u = ST.unpack(ST.pack({ stk: { id, on, t: i * 9 } })); if (u.id !== id || u.on !== on || u.t !== i * 9) { ok(false, 'pack round trip ' + id); } }
  // a real host and guest over a loopback: the guest's tanks carry the same stickers and see them change
  const lb = N.loopback({ latency: 20, jitter: 0, loss: 0, rng: S.mulberry32(3) });
  vt.now = 0; vt.timers = [];
  const host = new CN.Host(lb.a, { code: 'STKTST', best: RY.LEVELS.length, seed: 100, log: true }), guest = new CN.Guest(lb.b, { log: true });
  const st = { tH: 0, tG: 5.3 };
  const pump = (ms, cond) => {
    const end = Math.max(st.tH, st.tG) + ms;
    while (Math.min(st.tH, st.tG) < end) {
      if (cond && cond()) return true;
      if (st.tH <= st.tG) { vt.now = st.tH; lb.pump(st.tH); host.tick(st.tH, {}, false); host.takeNotes(); st.tH += 1000 / 60; } else { vt.now = st.tG; lb.pump(st.tG); guest.tick(st.tG, {}); guest.takeNotes(); st.tG += 1000 / 60; }
    }
    return cond ? cond() : true;
  };
  pump(1500, () => guest.version === CN.VERSION);
  host.invulnerable = true; host.startMission(30);
  ok(pump(8000, () => guest.phase === 'play' && guest.mission === 30 && guest.mirror && guest.mirror.tanks.some((t) => t.stk)), 'guest reached mission 31');
  const hs = host.sim, mine = hs.tanks.find((t) => t.stk), gt = () => guest.mirror.tanks.find((t) => t.id === mine.id);
  ok(gt() && gt().stk && gt().stk.id === mine.stk.id && gt().stk.on === 1, `guest sees the ${mine.stk.id} sticker on ${mine.type}`);
  hs.tanks.forEach((t) => { if (t.team === 'e') t.frozen = true; });
  const bub = hs.tanks.find((t) => t.team === 'e' && t.alive && !t.stk && !t.def.boss);
  ST.give(hs, bub, 'bubble'); pump(200);
  S.damageTank(hs, bub, 1); pump(300);
  const gb = guest.mirror.tanks.find((t) => t.id === bub.id);
  ok(gb && gb.stk && gb.stk.id === 'bubble' && gb.stk.on === 0 && Math.abs(gb.stk.t - bub.stk.t) < 40 && bub.stk.t < K.BUBBLE.regrow, `guest sees the bubble down with a timer (${gb && gb.stk && gb.stk.t} vs host ${bub.stk.t})`);
  pump(K.BUBBLE.regrow * 17 + 400);
  ok(guest.mirror.tanks.find((t) => t.id === bub.id).stk.on === 1, 'and sees it re-form');
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) { console.log('STICKERS FAILED: ' + failures); process.exit(1); }
console.log('STICKERS OK');
