// Needle, Binder, Mason, Mole and Twine: every rule and level twist, the form interactions, determinism,
// the co-op snapshot, Survival and campaign placement, and the tick cost of two of each.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'wyrm', 'behemoth', 'dragon', 'form_lumen', 'form_wyrm', 'form_behemoth', 'form_dragon', 'survival', 'net', 'coop'];
function boot(src) {
  const ctx = vm.createContext({ console, Math, JSON, Date, performance, localStorage: { getItem: () => null, setItem: () => {} } });
  for (const f of FILES) vm.runInContext(src(f), ctx, { filename: f + '.js' });
  return ctx.RY;
}
const RY = boot((f) => fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'));
const C = RY.CFG, TT = C.TILE, CELL = C.CELL, S = RY.Sim, E3 = RY.E3, X = RY.Enemies3, E2 = RY.Enemies2, CN = RY.CoopNet, SV = RY.Survival;
const N = E3.NEEDLE, BD = E3.BINDER, MS = E3.MASON, ML = E3.MOLE, TW = E3.TWINE, TYPES = ['needle', 'binder', 'mason', 'mole', 'twine'];
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } };
const say = (m) => console.log(m);
const clampN = (v, a, b) => (v < a ? a : v > b ? b : v);

// an open walled arena; rows (optional) use '#' wall, 'b' breakable, 'o' pit
function arena(seed, o = {}) {
  const sim = S.create(0, { seed, mode: o.mode || 'campaign', invulnerable: !!o.inv });
  sim.tanks.length = 1; sim.shells.length = 0; sim.mines.length = 0; sim.mortars.length = 0;
  for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) {
    const ch = o.rows ? (o.rows[y] || '')[x] : null;
    const edge = x === 0 || y === 0 || x === C.COLS - 1 || y === C.ROWS - 1;
    sim.grid[y][x] = edge || ch === '#' ? TT.WALL : ch === 'b' ? TT.BREAK : ch === 'o' ? TT.PIT : TT.FLOOR;
  }
  const p = sim.player; p.x = o.px || 200; p.y = o.py || 320; p.vx = p.vy = 0;
  return sim;
}
const add = (sim, type, x, y, lvl) => { const t = S.addTank(sim, type, x, y, 'e', lvl || 1); t.grace = 0; return t; };
const log = (sim, n, inp, out) => { out = out || []; for (let k = 0; k < n; k++) { S.step(sim, typeof inp === 'function' ? inp(k) : inp || {}); for (const e of sim.events) out.push(Object.assign({ t: sim.tick }, e)); } return out; };
const of = (L, type, f) => L.filter((e) => e.type === type && (!f || f(e)));
const pshell = (sim, x, y, ang, speed) => S.spawnShell(sim, { x, y, ang, speed: speed || 4.8, ric: 0, owner: sim.player.id, team: 'p' });

// ====================================================================================
say('== roster ==');
{
  const cols = new Set();
  for (const t of TYPES) {
    const d = RY.TANKS[t];
    ok(d && d.e2 && d.name && d.color && d.dark, `${t}: roster entry`);
    ok(Object.entries(C.LEGEND).filter(([, v]) => v === t).length === 1, `${t}: one legend symbol`);
    ok(C.DANGER[t] > 0, `${t}: danger weight`);
    ok(!Object.values(RY.TANKS).some((o) => o !== d && o.color === d.color), `${t}: unique colour`);
    cols.add(d.color);
  }
  ok(Object.keys(C.LEGEND).every((k) => !/^\d+$/.test(k)) && !/[0-9 #.bPo]/.test(Object.keys(C.LEGEND).join('')), 'legend symbols are not digits, floor or terrain characters');
  ok(RY.TANKS.binder.maxShells === 0 && RY.TANKS.binder.fireKind === 'none', 'Binder is unarmed');
  say('  symbols: ' + TYPES.map((t) => Object.keys(C.LEGEND).find((k) => C.LEGEND[k] === t) + '=' + t).join(' '));
}

// ====================================================================================
say('== Needle ==');
{
  for (const L of [1, 2, 3]) {
    const sim = arena(1, { inv: false, px: 200, py: 320 }), t = add(sim, 'needle', 620, 320, L);
    t.def = Object.assign({}, t.def, { speed: 0 }); t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
    const ev = log(sim, 400, {});
    const ch = of(ev, 'e3needleCharge')[0], f = of(ev, 'fire', (e) => e.id === t.id)[0];
    ok(ch && f && f.t - ch.t === N.charge[L - 1], `L${L}: fires ${N.charge[L - 1]} ticks after the charge starts (${f && ch && f.t - ch.t})`);
    ok(f && f.kind === 'needle' && !of(ev, 'fire', (e) => e.id === t.id && e.t < f.t).length, `L${L}: one needle shot, none during the charge`);
    ok(!sim.player.alive, `L${L}: the shot destroys a still target`);
    ok(t.def.ric === (L === 3 ? 1 : 0), `L${L}: ricochets ${t.def.ric}`);
    ok(E2.defFor('needle', L).shellSpeed >= 11, `L${L}: shell speed ${E2.defFor('needle', L).shellSpeed}`);
  }
  // the shell is fast and thin
  {
    const sim = arena(2, { inv: true }), t = add(sim, 'needle', 620, 320, 1);
    t.def = Object.assign({}, t.def, { speed: 0 }); t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
    log(sim, N.charge[0] + 4);
    const s = sim.shells.find((q) => q.owner === t.id);
    ok(s && Math.abs(Math.hypot(s.vx, s.vy) - 11) < 0.01 && s.rad === N.rad, `shell 11 px/tick, radius ${N.rad} (${s && Math.hypot(s.vx, s.vy).toFixed(2)}, ${s && s.rad})`);
    ok(t.cool > 0 && t.nd.st === 'reloc', 'reloads and relocates after the shot');
    const x0 = t.x, y0 = t.y; t.def = RY.TANKS.needle;
    log(sim, 150);
    ok(Math.hypot(t.x - x0, t.y - y0) > 40, `moved to a new vantage (${Math.hypot(t.x - x0, t.y - y0).toFixed(0)} px)`);
  }
  // breaking sight cancels the charge
  {
    const sim = arena(3, { inv: false }), t = add(sim, 'needle', 620, 320, 1);
    t.def = Object.assign({}, t.def, { speed: 0 }); t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
    const ev = log(sim, 40);
    const ch = of(ev, 'e3needleCharge');
    ok(ch.length === 1 && t.nd.st === 'charge', 'charging');
    for (let y = 6; y <= 10; y++) sim.grid[y][10] = TT.WALL;
    const ev2 = log(sim, N.losEvery + 1);
    ok(of(ev2, 'e3needleCancel').length === 1 && t.nd.st === 'seek', `broken sight cancels within ${N.losEvery + 1} ticks`);
    log(sim, N.charge[0] + 20, {}, ev2);
    ok(!of(ev2, 'fire', (e) => e.id === t.id).length && sim.player.alive, 'no shot without sight');
  }
  // a stun cancels it too
  {
    const sim = arena(3, { inv: false }), t = add(sim, 'needle', 620, 320, 1);
    t.def = Object.assign({}, t.def, { speed: 0 }); t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
    log(sim, 40); t.frozen = 30;
    const ev = log(sim, 2);
    ok(of(ev, 'e3needleCancel').length === 1, 'a stun cancels the charge');
  }
  // the aim lags: the turret turns no faster than the cap, and a sidestep at the end beats it
  {
    const sim = arena(4, { inv: false }), t = add(sim, 'needle', 620, 320, 1);
    t.def = Object.assign({}, t.def, { speed: 0 }); t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
    let maxTurn = 0, last = null;
    for (let k = 0; k < 200; k++) {
      const side = t.nd.st === 'charge' ? (t.nd.p > 0.8 ? -1 : 1) : 0;
      S.step(sim, { mx: 0, my: side });
      if (t.nd.st === 'charge') { if (last != null) maxTurn = Math.max(maxTurn, Math.abs(S.wrap(t.turret - last))); last = t.turret; } else last = null;
    }
    ok(maxTurn <= N.turn + 1e-9, `turret turn per tick while charging ${maxTurn.toFixed(4)} <= ${N.turn}`);
    ok(sim.player.alive, 'reversing late in the charge beats the leading aim');
  }
  // level 3 banks off a wall onto a target out of sight; level 1 does not try
  for (const L of [1, 3]) {
    const rows = []; for (let y = 0; y < 16; y++) rows.push(y === 8 ? '###.....................##'.split('').map((c, x) => (x >= 3 && x <= 22 ? '#' : '.')).join('') : '');
    const sim = arena(5, { inv: true, rows, px: 500, py: 500 }), t = add(sim, 'needle', 500, 180, L);
    t.def = Object.assign({}, t.def, { speed: 0 }); t.turret = t.hull = Math.atan2(sim.player.y - t.y, sim.player.x - t.x);
    let bank = false; const ev = [];
    for (let k = 0; k < 300; k++) { S.step(sim, {}); for (const e of sim.events) ev.push(e); if (t.nd.st === 'charge' && t.nd.bank) bank = true; }
    if (L === 3) ok(bank && of(ev, 'fire', (e) => e.id === t.id).length >= 1, 'L3 banks its aim off a wall and fires');
    else ok(!of(ev, 'e3needleCharge').length, 'L1 never charges without sight');
  }
  // the drawn aim line follows the ricochet
  {
    const sim = arena(6), t = add(sim, 'needle', 500, 300, 3);
    const pts = X.aimPath(sim, t, 0, 1);
    ok(pts.length >= 6 && pts[pts.length - 2] < pts[2], 'aim path ends after one bounce off the east wall');
  }
}

// ====================================================================================
say('== Binder ==');
function binderSet(L, seed) {
  const sim = arena(seed || 7, { inv: true, px: 120, py: 120 });
  const a = add(sim, 'sentry', 600, 400, 1), b = add(sim, 'binder', 760, 400, L);
  a.frozen = 1e9;
  return { sim, a, b };
}
const kill = (sim, t) => { t.iframes = 0; S.damageTank(sim, t, 99); };
for (const L of [1, 2, 3]) {
  const { sim, a, b } = binderSet(L);
  log(sim, 5); kill(sim, a);
  const ev = log(sim, 600);
  const w = of(ev, 'e3wreck'), st = of(ev, 'e3glueStart'), rv = of(ev, 'e3revive');
  ok(w.length === 1 && st.length >= 1 && rv.length === 1, `L${L}: wreck, glue, revive (${w.length}/${st.length}/${rv.length})`);
  ok(rv[0] && rv[0].t - st[st.length - 1].t === BD.channel[L - 1], `L${L}: channel ${BD.channel[L - 1]} ticks (${rv[0] && rv[0].t - st[st.length - 1].t})`);
  ok(a.alive && a.hp === 1 && a.glued === 1 && sim.kills.sentry === 1, `L${L}: back with 1 hit point and a seam; one kill credited`);
  ok(!of(ev, 'fire', (e) => e.id === b.id).length && !sim.shells.some((s) => s.owner === b.id), `L${L}: the Binder never fires`);
  const ev2 = log(sim, 0); kill(sim, a); log(sim, 700, {}, ev2);
  ok(sim.kills.sentry === 1, `L${L}: a revived tank gives no second kill (${sim.kills.sentry})`);
  ok(of(ev2, 'e3revive').length === (BD.revives[L - 1] > 1 ? 1 : 0), `L${L}: ${BD.revives[L - 1]} revives in all`);
}
{
  const { sim, a, b } = binderSet(1);
  log(sim, 5); kill(sim, b); kill(sim, a);
  const ev = log(sim, 300);
  ok(!of(ev, 'e3wreck').length && !sim.e3.wrecks.length && !a.alive, 'no wreck once the Binder is gone');
}
{
  const { sim, a, b } = binderSet(1);
  log(sim, 5); kill(sim, a);
  const ev = log(sim, 400, () => ({}));
  void ev;
  const s2 = binderSet(1, 8);
  log(s2.sim, 5); kill(s2.sim, s2.a);
  let ch = false; const e2 = [];
  for (let k = 0; k < 400 && !ch; k++) { S.step(s2.sim, {}); if (s2.b.bd.chan && s2.b.bd.k > 20) ch = true; }
  kill(s2.sim, s2.b); log(s2.sim, 200, {}, e2);
  ok(ch && of(e2, 'e3glueBreak').length === 1 && !of(e2, 'e3revive').length && !s2.a.alive, 'killing the Binder mid-channel breaks it');
  const s3 = binderSet(1, 9);
  log(s3.sim, 5); kill(s3.sim, s3.a);
  for (let k = 0; k < 400 && !(s3.b.bd.chan && s3.b.bd.k > 20); k++) S.step(s3.sim, {});
  s3.b.frozen = 60; const e3 = log(s3.sim, 2);
  ok(of(e3, 'e3glueBreak').length === 1, 'a stun breaks the channel');
}
{
  const { sim, a, b } = binderSet(1);
  b.frozen = 1e9; log(sim, 5); kill(sim, a);
  log(sim, BD.wreck - 2);
  ok(sim.e3.wrecks.length === 1, 'wreck still there just before it expires');
  log(sim, 4);
  ok(!sim.e3.wrecks.length, `wreck expires after ${BD.wreck} ticks`);
}
{
  const sim = arena(10);
  ok(!X.revivable(add(sim, 'warden', 300, 300)) && !X.revivable(add(sim, 'binder', 400, 300)) && !X.revivable(Object.assign(add(sim, 'drifter', 500, 300), { clone: true })) && X.revivable(add(sim, 'sentry', 600, 300)), 'bosses, Binders and decoys cannot be revived');
  const m = S.addTank(sim, 'mite', 300, 500, 'e'); ok(!X.revivable(m), 'Mites cannot be revived');
}

// ====================================================================================
say('== Mason ==');
function masonRun(L, seed, n, rows) {
  const sim = arena(seed, { inv: true, px: 160, py: 320, rows }), t = add(sim, 'mason', 760, 320, L);
  const ev = [], bad = [];
  for (let k = 0; k < n; k++) {
    S.step(sim, { mx: Math.sin(k / 60), my: Math.cos(k / 80) * 0.6 });
    for (const e of sim.events) {
      ev.push(Object.assign({ t: sim.tick }, e));
      if (e.type === 'e3block') for (const [cx, cy] of [[e.cx, e.cy], [e.cx2, e.cy2]]) if (cx >= 0 && sim.tanks.some((o) => o.alive && Math.hypot(o.x - clampN(o.x, cx * CELL, cx * CELL + CELL), o.y - clampN(o.y, cy * CELL, cy * CELL + CELL)) < o.r)) bad.push('on a tank at ' + sim.tick);
    }
    const own = sim.e3.blocks.filter((b) => b.owner === t.id).length;
    if (own > MS.cap) bad.push('cap ' + own);
    if (k % 15 === 0 && sim.e3.blocks.length) {
      const keep = sim.e3.blocks; sim.e3.blocks = [];
      const free = X.reachCount(sim, []); sim.e3.blocks = keep;
      const now = X.reachCount(sim, []), mine = keep.filter((b) => free.seen[b.cy * C.COLS + b.cx]).length;
      if (now.n !== free.n - mine) bad.push(`walled off ${free.n - mine - now.n} cells at ${sim.tick}`);
      if (t.alive && !now.seen[Math.floor(t.y / CELL) * C.COLS + Math.floor(t.x / CELL)]) bad.push('Mason unreachable at ' + sim.tick);
    }
  }
  return { sim, t, ev, bad };
}
for (const L of [1, 2, 3]) {
  const { ev, bad } = masonRun(L, 11, 1500);
  const lays = of(ev, 'e3block');
  ok(lays.length >= 2, `L${L}: lays blocks (${lays.length})`);
  ok(lays.every((e, i) => !i || e.t - lays[i - 1].t >= MS.cd[L - 1]), `L${L}: at most one placement per ${MS.cd[L - 1]} ticks`);
  ok(L === 1 ? lays.every((e) => e.n === 1) : lays.some((e) => e.n === 2), `L${L}: ${L === 1 ? 'single blocks' : 'two-cell walls'}`);
  const cr = of(ev, 'e3crumble');
  ok(cr.length >= 1 && cr.every((c) => { const l = lays.filter((e) => e.t <= c.t && ((e.cx === c.cx && e.cy === c.cy) || (e.cx2 === c.cx && e.cy2 === c.cy))).pop(); return l && c.t - l.t === MS.life; }), `L${L}: blocks crumble after exactly ${MS.life} ticks`);
  ok(!bad.length, `L${L}: never over the cap, on a tank, or walling anyone off: ${bad.slice(0, 3).join('; ')}`);
}
// tight corridors: it never seals one
{
  const rows = ['', '', '', '', '#########.########', '', '', '', '', '', '', '#########.########'];
  for (const L of [2, 3]) { const { bad } = masonRun(L, 12, 1800, rows); ok(!bad.length, `L${L}: corridor map stays connected: ${bad.slice(0, 3).join('; ')}`); }
}
// one shell breaks a block; level 3 blocks take two
for (const L of [1, 3]) {
  const sim = arena(13, { inv: true, px: 160, py: 320 }), t = add(sim, 'mason', 900, 320, L);
  t.frozen = 1e9;
  X.state(sim); sim.grid[8][8] = TT.BREAK; sim.e3.blocks.push({ id: 999, cx: 8, cy: 8, hp: MS.hits[L - 1], max: MS.hits[L - 1], age: 0, life: MS.life, owner: t.id });
  const ev = [];
  pshell(sim, 200, 340, 0); log(sim, 60, {}, ev);
  if (L === 1) ok(of(ev, 'e3blockBreak').length === 1 && sim.grid[8][8] === TT.FLOOR && !sim.e3.blocks.length, 'L1: one shell breaks a block');
  else {
    ok(of(ev, 'e3blockHit', (e) => e.hp === 1).length === 1 && sim.grid[8][8] === TT.BREAK, 'L3: the first shell cracks the block');
    pshell(sim, 200, 340, 0); log(sim, 60, {}, ev);
    ok(of(ev, 'e3blockBreak').length === 1 && sim.grid[8][8] === TT.FLOOR, 'L3: the second shell breaks it');
  }
  ok(!sim.shells.some((s) => s.team === 'p'), `L${L}: the shell stops on the block`);
}

// ====================================================================================
say('== Mole ==');
for (const L of [1, 2, 3]) {
  const sim = arena(14, { inv: true, px: 520, py: 320 }), t = add(sim, 'mole', 900, 320, L);
  const ev = [], st = [];
  for (let k = 0; k < 1200; k++) { S.step(sim, {}); for (const e of sim.events) ev.push(Object.assign({ t: sim.tick }, e)); st.push([sim.tick, t.ml.st, !!t.under]); }
  const sink = of(ev, 'e3moleSink'), bul = of(ev, 'e3moleBulge'), pop = of(ev, 'e3molePop');
  ok(sink.length >= 2 && bul.length >= 2 && pop.length >= 2, `L${L}: cycles (${sink.length} sinks, ${bul.length} bulges, ${pop.length} pops)`);
  ok(pop.every((p) => bul.some((b) => p.t - b.t === ML.tele)), `L${L}: every pop is telegraphed ${ML.tele} ticks ahead`);
  ok(bul.every((b) => { const s = sink.filter((q) => q.t < b.t).pop(); return s && b.t - s.t >= ML.sink + ML.down[L - 1]; }), `L${L}: stays down at least ${ML.down[L - 1]} ticks`);
  ok(st.every(([, s, u]) => u === (s === 'down' || s === 'tele')), `L${L}: untouchable exactly while down or telegraphing`);
  const R = ML.ring[L - 1], dd = pop.map((p) => Math.hypot(p.x - sim.player.x, p.y - sim.player.y));
  ok(dd.every((d) => d >= R[0] - 14 && d <= R[1] + 14), `L${L}: surfaces ${R[0]}-${R[1]} px from you (${dd.map((d) => d | 0).join(',')})`);
  const fan = of(ev, 'fire', (e) => e.id === t.id);
  ok(L === 3 ? fan.some((e) => e.n === 3) : fan.every((e) => e.n === 1), `L${L}: ${L === 3 ? 'opens with a three-shell fan' : 'single shells'}`);
}
{
  const sim = arena(15, { inv: true, px: 160, py: 160 }), t = add(sim, 'mole', 600, 400, 1);
  for (let k = 0; k < 400 && t.ml.st !== 'down'; k++) S.step(sim, {});
  t.frozen = 1e9;
  ok(t.under, 'under the floor');
  pshell(sim, t.x - 60, t.y, 0); log(sim, 40);
  ok(t.alive, 'a shell passes over the mound');
  sim.mines.push({ id: sim.nextId++, x: t.x, y: t.y, owner: sim.player.id, team: 'p', age: C.MINE.arm + 1, alive: true, nextBeep: 1e9 });
  log(sim, 5);
  ok(t.alive && sim.mines.length === 1, 'a mine does not go off under it');
  kill(sim, t); ok(t.alive, 'no damage reaches it underground');
  t.frozen = 0;
  for (let k = 0; k < 900 && t.ml.st !== 'up'; k++) S.step(sim, {});
  kill(sim, t); ok(!t.alive, 'hit while surfaced');
}

// ====================================================================================
say('== Twine ==');
function pair(L, o = {}) {
  const sim = arena(o.seed || 16, { inv: o.inv, px: 520, py: 520 });
  const a = add(sim, 'twine', 400, 300, L);
  S.step(sim, {});
  const b = sim.tanks.find((q) => q.type === 'twine' && q !== a);
  a.grace = b.grace = 0;
  return { sim, a, b };
}
for (const L of [1, 2, 3]) {
  const { sim, a, b } = pair(L, { inv: true });
  ok(b && a.tw.mate === b.id && b.tw.mate === a.id && a.tw.lead && !b.tw.lead, `L${L}: spawns as a linked pair`);
  let over = 0;
  for (let k = 0; k < 900; k++) { S.step(sim, { mx: Math.sin(k / 40), my: Math.cos(k / 55) }); if (Math.hypot(a.x - b.x, a.y - b.y) > TW.len[L - 1] + 1) over++; }
  ok(!over, `L${L}: never further apart than the ${TW.len[L - 1]} px wire (${over} ticks over)`);
}
{
  const { sim, a, b } = pair(1, { inv: false });
  a.frozen = b.frozen = 1e9; a.x = 300; a.y = 300; b.x = 480; b.y = 300; sim.player.x = 390; sim.player.y = 300 + sim.player.r;
  const ev = log(sim, 4);
  ok(of(ev, 'e3wireHit').length === 1 && !sim.player.alive, 'the taut wire destroys you');
}
{
  const { sim, a, b } = pair(1, { inv: true });
  a.frozen = b.frozen = 1e9; a.x = 300; a.y = 300; b.x = 480; b.y = 300; sim.player.x = 390; sim.player.y = 300;
  const ev = log(sim, 200);
  const n = of(ev, 'e3wireHit').length;
  ok(n >= 4 && n <= Math.ceil(200 / TW.hitCd) + 1, `one hit per ${TW.hitCd} ticks while you sit on it (${n} in 200)`);
  sim.grid[7][9] = sim.grid[8][9] = TT.WALL; sim.player.x = 420;
  const ev2 = log(sim, 100);
  ok(a.tw.slack && !of(ev2, 'e3wireHit').length, 'a wall between them leaves the wire slack and harmless');
}
for (const L of [1, 3]) {
  const { sim, a, b } = pair(L, { inv: true });
  a.frozen = b.frozen = 1e9; a.x = 300; a.y = 200; b.x = 300; b.y = 420;
  sim.player.x = 120; sim.player.y = 600;
  const s = pshell(sim, 200, 310, 0); const ev = log(sim, 40);
  if (L === 1) ok(s.alive || s.x > 300, 'L1: shells pass through the wire');
  else ok(of(ev, 'e3wireCut').length === 1 && !s.alive, 'L3: the wire cuts a shell');
}
{
  const { sim, a, b } = pair(2, { inv: true });
  const base = a.def; kill(sim, b);
  const ev = log(sim, 2);
  ok(of(ev, 'e3snap').length === 1 && a.tw.berserk && !a.tw.mate, 'kill one: the wire snaps');
  ok(Math.abs(a.def.speed - base.speed * TW.rage.speed) < 1e-9 && a.def.cooldown === Math.round(base.cooldown * TW.rage.reload) && a.def.maxShells === TW.rage.shells, `the survivor goes berserk: speed x${TW.rage.speed}, reload x${TW.rage.reload}, ${TW.rage.shells} shells`);
}

// ====================================================================================
say('== Binder and Twine together ==');
{
  const { sim, a, b } = pair(1, { inv: true });
  const bi = add(sim, 'binder', 700, 200, 1);
  kill(sim, b);
  for (let k = 0; k < 900 && !b.alive; k++) S.step(sim, {});
  ok(b.alive && b.glued === 1 && b.tw.solo && b.tw.berserk && !b.tw.mate, 'a revived Twine comes back alone and berserk');
  void bi;
}

// ====================================================================================
say('== forms ==');
function director(seed) {
  const sim = S.create(0, { seed, mode: 'director' });
  sim.tanks.length = 1; sim.shells.length = 0; sim.mines.length = 0; sim.mortars.length = 0;
  for (let cy = 1; cy < 15; cy++) for (let cx = 1; cx < 25; cx++) sim.grid[cy][cx] = TT.FLOOR;
  sim.player.x = 300; sim.player.y = 300;
  return sim;
}
function become(sim, f, ready) { S.step(sim, { formKey: f }); for (let k = 0; k < 200 && !ready(sim.player); k++) S.step(sim, {}); return ready(sim.player); }
{
  const sim = director(17), p = sim.player;
  ok(become(sim, 'wyrm', (q) => RY.Wyrm.ready(q)), 'Wyrm ready');
  const m = add(sim, 'mole', 340, 300, 1);
  m.ml.st = 'down'; m.under = true; m.frozen = 1e9;
  S.step(sim, { space: true, spaceHeld: true });
  ok(p.bur, 'Wyrm burrowed');
  const tw = add(sim, 'twine', 200, 300, 1); S.step(sim, {}); const mate = sim.tanks.find((q) => q.type === 'twine' && q !== tw);
  tw.grace = mate.grace = 0; tw.frozen = mate.frozen = 1e9; tw.x = 300; tw.y = 200; mate.x = 300; mate.y = 420; p.e3wcd = 0;
  const ev = log(sim, 10);
  ok(!of(ev, 'e3wireHit').length && p.alive, 'the wire passes over a burrowed Wyrm');
  ok(m.alive, 'Mole and Wyrm both underground: no contact');
  for (let k = 0; k < 20; k++) S.step(sim, {});
  S.step(sim, { space: true, spaceHeld: true });
  for (let k = 0; k < 3; k++) S.step(sim, {});
  ok(!p.bur && !m.alive, 'the Wyrm erupting under a burrowed Mole destroys it');
}
{
  const sim = director(18), p = sim.player, m = add(sim, 'mole', 330, 300, 1);
  m.under = true; m.ml.st = 'down';
  p.form = 'behemoth'; p.bhSub = 0; p.bhCdDive = RY.BH.SWIM.redive;
  ok(X.reachUnder(sim, m), 'a Reefjaw breach reaches a burrowed Mole');
  p.bhCdDive = 0; ok(!X.reachUnder(sim, m), 'nothing else does');
  m.x = 300 + RY.BH.BREACH.r + m.r + 5; p.bhCdDive = RY.BH.SWIM.redive; ok(!X.reachUnder(sim, m), 'only inside the breach radius');
}
{
  const sim = director(19), p = sim.player;
  const tw = add(sim, 'twine', 200, 300, 1); S.step(sim, {}); const mate = sim.tanks.find((q) => q.type === 'twine' && q !== tw);
  tw.grace = mate.grace = 0; tw.frozen = mate.frozen = 1e9; tw.x = 300; tw.y = 200; mate.x = 300; mate.y = 420;
  for (const [name, set, unset] of [['jumping', () => { p.jump = { t: 0 }; }, () => { delete p.jump; }], ['a flying Dragon', () => { p.form = 'dragon'; p.dgFl = 10; p.dgExp = 0; }, () => { p.form = null; p.dgFl = 0; }], ['a submerged Reefjaw', () => { p.form = 'behemoth'; p.bhSub = 10; }, () => { p.form = null; p.bhSub = 0; }]]) {
    set(); p.e3wcd = 0;
    const ev = log(sim, 4);
    ok(!of(ev, 'e3wireHit').length, `the wire does not touch ${name}`);
    unset();
  }
}

// ====================================================================================
say('== stickers ==');
{
  const ST = RY.Stickers, IDS = RY.STICKERS.IDS;
  let crash = '';
  for (const type of TYPES) for (const id of IDS) {
    try {
      const sim = arena(41, { inv: true, px: 200, py: 320 }), t = add(sim, type, 700, 300, 2);
      add(sim, 'drifter', 760, 500, 1);
      ok(ST.give(sim, t, id) && t.stk.id === id, `${type} takes ${id}`);
      for (let k = 0; k < 400; k++) { S.step(sim, { mx: Math.sin(k / 40), my: Math.cos(k / 60), ax: t.x, ay: t.y, fire: k % 30 === 0 }); if (k === 200) for (const q of sim.tanks) if (q.team === 'e' && q.alive) kill(sim, q); }
    } catch (e) { crash = crash || `${type}/${id}: ${e.stack}`; }
  }
  ok(!crash, 'every sticker on every new type runs without error: ' + crash);
  {
    const sim = arena(42, { inv: true, px: 160, py: 160 }), m = add(sim, 'mole', 600, 400, 1);
    ST.give(sim, m, 'armoured');
    for (let k = 0; k < 400 && m.ml.st !== 'down'; k++) S.step(sim, {});
    m.frozen = 1e9; kill(sim, m);
    ok(m.alive && m.stk.on === 1, 'a burrowed Mole keeps its Armoured plate: nothing reaches it');
    m.frozen = 0;
    for (let k = 0; k < 900 && m.ml.st !== 'up'; k++) S.step(sim, {});
    kill(sim, m); ok(m.alive && m.stk.on === 0, 'surfaced, the first hit knocks the plate off');
    log(sim, RY.STICKERS.GRACE + 2); kill(sim, m); ok(!m.alive, 'the next hit destroys it');
  }
  {
    const { sim, a, b } = pair(1, { inv: true });
    ST.give(sim, b, 'bubble');
    kill(sim, b); ok(b.alive && b.stk.on === 0, 'a Bubble on a Twine half absorbs one hit');
    log(sim, RY.STICKERS.GRACE + 2); kill(sim, b);
    const ev = log(sim, 30);
    ok(!b.alive && a.tw.berserk && of(ev, 'e3snap').length === 1, 'then the half dies and the wire snaps');
  }
  {
    const { sim, a, b } = pair(1, { inv: true });
    ST.give(sim, a, 'volatile'); a.frozen = b.frozen = 1e9;
    const mo = add(sim, 'mole', a.x + 30, a.y, 1); mo.ml.st = 'down'; mo.under = true; mo.frozen = 1e9;
    kill(sim, a); log(sim, RY.STICKERS.VOLATILE.warn + 4);
    ok(mo.alive && b.tw.berserk, 'a Volatile Twine half blows up, its mate goes berserk, a burrowed Mole beside it is untouched');
  }
  {
    const { sim, a, b } = binderSet(1);
    ST.give(sim, a, 'armoured');
    log(sim, 5); kill(sim, a); log(sim, RY.STICKERS.GRACE + 2); kill(sim, a);
    for (let k = 0; k < 600 && !a.alive; k++) S.step(sim, {});
    ok(a.alive && a.glued === 1 && !a.stk, 'a revived tank comes back without its sticker');
    void b;
  }
}

// ====================================================================================
say('== determinism ==');
function mixed(seed, n, quiet) {
  const sim = arena(seed, { inv: true, px: 300, py: 320 });
  TYPES.forEach((t, i) => add(sim, t, 600 + (i % 3) * 120, 140 + i * 90, 2));
  add(sim, 'drifter', 820, 500, 1);
  const h = [];
  for (let k = 0; k < n; k++) {
    S.step(sim, { mx: Math.sin(k / 50), my: Math.cos(k / 70), ax: 800, ay: 300, fire: !quiet && k % 40 === 0 });
    if (k === 300) for (const t of sim.tanks) if (t.type === 'drifter') kill(sim, t);
    h.push(sim.events.map((e) => e.type).join(',') + '|' + sim.tanks.map((t) => (t.alive ? t.x.toFixed(2) + ',' + t.y.toFixed(2) : '-')).join(';'));
  }
  return { sim, h: h.join('\n') };
}
{
  const a = mixed(21, 1500), b = mixed(21, 1500), c = mixed(22, 1500);
  ok(a.h === b.h, 'same seed, same run');
  ok(a.h !== c.h, 'a different seed changes the run');
  say(`  1500 ticks with all five: ${a.sim.tanks.filter((t) => t.team === 'e' && t.alive).length} hostiles left, ${a.sim.e3.blocks.length} blocks, ${a.sim.e3.wrecks.length} wrecks`);
}

// ====================================================================================
say('== co-op snapshot ==');
{
  ok(CN.VERSION === 7, 'protocol version 7');
  const plain = S.create(0, { seed: 1 });
  S.step(plain, {});
  const m0 = CN.encSnap(plain, 1, 0, null);
  ok(m0.length === 11 && CN.decSnap(JSON.parse(JSON.stringify(m0))).e3 === null, 'without the new types the snapshot is unchanged');
  const { sim } = mixed(23, 600, true);
  for (let k = 0; k < 900 && !sim.e3.blocks.length; k++) S.step(sim, {});
  const grid0 = sim.grid.map((r) => r.map((v) => v));
  for (const b of sim.e3.blocks) grid0[b.cy][b.cx] = TT.FLOOR;
  ok(sim.e3.blocks.length >= 1, `host has blocks (${sim.e3.blocks.length})`);
  const msg = JSON.parse(JSON.stringify(CN.encSnap(sim, 1, 0, null))), d = CN.decSnap(msg);
  ok(d.e3 && msg[11] === 0, 'the new state rides at index 12 with an empty extra slot');
  const mir = { grid: grid0 }, tobj = new Map();
  for (const t of sim.tanks) if (t.alive) tobj.set(t.id, { id: t.id, type: t.type });
  X.snapIn(mir, d.e3, d.e3, 1, tobj);
  let same = true;
  for (const t of sim.tanks) {
    if (!t.alive || !t.e3k) continue;
    const g = tobj.get(t.id);
    if (t.type === 'needle' && (g.nd.st !== t.nd.st || Math.abs(g.nd.a - t.nd.a) > 0.01)) same = false;
    if (t.type === 'binder' && (g.bd.chan !== t.bd.chan || g.bd.left !== t.bd.left)) same = false;
    if (t.type === 'mole' && (g.ml.st !== t.ml.st || g.under !== !!t.under)) same = false;
    if (t.type === 'twine' && (g.tw.mate !== t.tw.mate || g.tw.berserk !== t.tw.berserk || g.tw.lead !== t.tw.lead)) same = false;
  }
  ok(same, 'guest mirrors Needle, Binder, Mole and Twine state');
  ok(sim.e3.blocks.every((b) => mir.grid[b.cy][b.cx] === TT.BREAK) && mir.e3.blocks.length === sim.e3.blocks.length, 'guest grid carries the blocks');
  ok(mir.e3.wrecks.length === sim.e3.wrecks.length, 'guest has the wrecks');
  const gone = sim.e3.blocks.map((b) => [b.cx, b.cy]);
  for (const b of sim.e3.blocks) { b.age = b.life; }
  S.step(sim, {});
  const d2 = CN.decSnap(JSON.parse(JSON.stringify(CN.encSnap(sim, 1, 0, null))));
  X.snapIn(mir, d.e3, d2.e3 || null, 1, tobj);
  ok(gone.every(([cx, cy]) => mir.grid[cy][cx] === TT.FLOOR), 'crumbled blocks leave the guest grid');
}

// ====================================================================================
say('== Survival ==');
{
  for (const t of TYPES) ok(SV.COST[t] > 0 && SV.UNLOCK[t] >= 25 && SV.SCRAP[t] > 0, `${t}: cost ${SV.COST[t]}, unlock wave ${SV.UNLOCK[t]}, scrap ${SV.SCRAP[t]}`);
  const first = {};
  for (let seed = 1; seed <= 6; seed++) for (let w = 1; w <= 40; w++) for (const t of SV.plan(seed, w).list) if (TYPES.includes(t)) first[t] = Math.min(first[t] || 99, w);
  ok(TYPES.every((t) => first[t] >= SV.UNLOCK[t] && first[t] <= SV.UNLOCK[t] + 6), 'each first appears from its unlock wave: ' + TYPES.map((t) => t + '@' + first[t]).join(' '));
  ok(SV.plan(3, 30).list.join() === SV.plan(3, 30).list.join(), 'plans stay a pure function of seed and wave');
}

// ====================================================================================
say('== campaign ==');
{
  let base = null;
  try { base = execSync('git merge-base HEAD main', { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { base = null; }
  ok(!!base, 'merge base with main found');
  if (base) {
    const OLD = boot((f) => (f === 'levels' || f === 'levels2' ? execSync(`git show ${base}:js/${f}.js`, { cwd: root }).toString() : fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8')));
    let same = 0;
    for (let i = 0; i < 29; i++) if (JSON.stringify(OLD.parseLevel(i)) === JSON.stringify(RY.parseLevel(i)) && JSON.stringify(OLD.LEVELS[i]) === JSON.stringify(RY.LEVELS[i])) same++;
    ok(same === 29, `missions 1-29 unchanged (${same}/29)`);
    const stk = (R, i) => JSON.stringify(R.parseLevel(i).enemies.filter((e) => e.stk).map((e) => [e.cx, e.cy, e.stk, e.level || 1]).sort());
    const moved = RY.LEVELS.map((_, i) => i).filter((i) => stk(OLD, i) !== stk(RY, i));
    ok(!moved.length, 'every sticker placement is where main has it: ' + moved.map((i) => i + 1).join(','));
  }
  const intro = {}, changed = [];
  for (let i = 0; i < RY.LEVELS.length; i++) {
    const es = RY.parseLevel(i).enemies, mine = es.filter((e) => TYPES.includes(e.type));
    if (i < 29) ok(!mine.length, `M${i + 1} has none of the new types`);
    if (mine.length) changed.push(`${i + 1}:${mine.map((e) => e.type + (e.level || 1)).join('+')}`);
    for (const e of mine) if (!intro[e.type]) intro[e.type] = { i, alone: new Set(mine.map((q) => q.type)).size === 1 };
  }
  ok(TYPES.every((t) => intro[t] && intro[t].i >= 29 && intro[t].alone), 'each type debuts alone in missions 30-50: ' + TYPES.map((t) => t + '@' + (intro[t] ? intro[t].i + 1 : '-')).join(' '));
  ok(RY.LEVELS.slice(29).some((l, k) => new Set(RY.parseLevel(29 + k).enemies.filter((e) => TYPES.includes(e.type)).map((e) => e.type)).size >= 3), 'later missions mix them');
  say('  missions with the new types: ' + changed.join(' '));
}

// ====================================================================================
say('== tick cost ==');
{
  const cost = (types) => {
    const sim = arena(31, { inv: true, px: 300, py: 320 });
    types.forEach((t, i) => add(sim, t, 520 + (i % 4) * 120, 100 + Math.floor(i / 4) * 160, 2));
    for (let k = 0; k < 120; k++) S.step(sim, { mx: Math.sin(k / 50), my: Math.cos(k / 70) });
    const t0 = performance.now(), n = 1200;
    for (let k = 0; k < n; k++) S.step(sim, { mx: Math.sin(k / 50), my: Math.cos(k / 70), ax: 800, ay: 300, fire: k % 45 === 0 });
    return (performance.now() - t0) / n;
  };
  const two = TYPES.flatMap((t) => [t, t]), base = Array(10).fill('drifter');
  cost(two); cost(base);
  const a = cost(two), b = cost(base);
  ok(a < 2, `two of each new type: ${a.toFixed(3)} ms per tick`);
  say(`  two of each (10 tanks, Twines add their mates): ${a.toFixed(3)} ms/tick; ten Drifters: ${b.toFixed(3)} ms/tick`);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) { console.log('ENEMIES3 FAILED: ' + failures); process.exit(1); }
console.log('ENEMIES3 OK');
