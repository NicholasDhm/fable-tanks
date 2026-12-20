import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console, Math, JSON, Date });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'form_lumen', 'survival']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, V = RY.Survival, SV = RY.SV, C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, TT = C.TILE;
const RUNS = +(process.env.RUNS || 30);
let failures = 0, checks = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { checks++; if (!c) fail(m); return !!c; };
const say = (m) => console.log(m);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fin = Number.isFinite;

// ---------- helpers ----------
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const countEv = (sim, n, inp, type) => { let c = 0; for (let k = 0; k < n; k++) { S.step(sim, inp || {}); c += evs(sim, type).length; } return c; };
const foes = (sim) => sim.tanks.filter((t) => t.alive && t.team === 'e');
const mk = (arena, seed) => V.create(arena == null ? 0 : arena, seed == null ? 11 : seed);
// quiet arena: breather forever, open floor, no enemies, player centred
function bare(arena, seed) {
  const sim = mk(arena, seed);
  sim.tanks.length = 1; sim.sv.phase = 'breather'; sim.sv.t = -1e9; sim.sv.queue = []; sim.sv.portals = [];
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) sim.grid[y][x] = TT.FLOOR;
  sim.player.x = 200; sim.player.y = 300;
  sim.events.length = 0;
  return sim;
}
const dummy = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; return t; };
const give = (sim, id, lv) => { sim.sv.up[id] = lv; V.applyStats(sim); };
const U = (id) => V.UP[id];
const shootAt = (sim, ang) => { const p = sim.player; p.cool = 0; p.mineCool = 0; p.turret = ang; S.fireWeapon(sim, p, ang); };
const hit = (sim, n) => { sim.player.iframes = 0; S.damageTank(sim, sim.player, n || 1, 'shell'); };

// ---------- bot used by the full-run section ----------
function makeBot(sim, seed) {
  const rng = S.mulberry32(seed ^ 0xB07), st = { path: null, pt: 0, strafe: 1, strafeT: 0, mineT: 0, noShot: 0 };
  return function think() {
    const p = sim.player, sv = sim.sv, inp = { mx: 0, my: 0, fire: false, mine: false };
    if (!p.alive) return inp;
    const fs = foes(sim);
    let near = null, nd = 1e9;
    for (const t of fs) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
    let vx = 0, vy = 0, danger = false;
    for (const s of sim.shells) {
      if (s.team === 'p' && s.age < 12 && s.bounces === 0) continue;
      const rx = p.x - s.x, ry = p.y - s.y, sp2 = s.vx * s.vx + s.vy * s.vy, tt = (rx * s.vx + ry * s.vy) / sp2;
      if (tt < 0 || tt > 40) continue;
      const cx = s.x + s.vx * tt - p.x, cy = s.y + s.vy * tt - p.y;
      if (Math.hypot(cx, cy) > 30) continue;
      const sp = Math.sqrt(sp2), px = -s.vy / sp, py = s.vx / sp, side = Math.sign(rx * px + ry * py) || 1;
      vx += px * side * 2; vy += py * side * 2; danger = true;
    }
    for (const m of sim.mines) { const d = Math.hypot(m.x - p.x, m.y - p.y); if (d < (m.blast || 80) + 30) { vx += (p.x - m.x) / d * 2; vy += (p.y - m.y) / d * 2; danger = true; } }
    for (const mo of sim.mortars) { const d = Math.hypot(mo.tx - p.x, mo.ty - p.y); if (d < 70) { vx += (p.x - mo.tx) / (d || 1) * 2; vy += (p.y - mo.ty) / (d || 1) * 2; danger = true; } }
    if (near) {
      const keep = near.def.move === 'chase' || near.type === 'charger' ? 230 : 190;
      if (--st.strafeT <= 0) { st.strafe = -st.strafe; st.strafeT = 40 + rng() * 60; }
      const ux = (near.x - p.x) / nd, uy = (near.y - p.y) / nd, rad = Math.max(-1, Math.min(1, (nd - keep) / 80));
      if (!danger) { vx += -uy * st.strafe * 0.8 + ux * rad; vy += ux * st.strafe * 0.8 + uy * rad; }
      const tl = nd / p.def.shellSpeed * 0.4, ax = near.x + (near.vx || 0) * tl, ay = near.y + (near.vy || 0) * tl;
      inp.ax = ax; inp.ay = ay;
      const rc = S.rayCast(sim, p, Math.atan2(ay - p.y, ax - p.x), p.def.ric, 0, near);
      if (rc.hit && rc.hit.team === 'e' && rc.bounces === 0) { inp.fire = true; st.noShot = 0; } else st.noShot++;
      if (nd < 110 && --st.mineT <= 0 && rng() < 0.08 && !danger) { inp.mine = true; st.mineT = 240; }
    }
    if (!danger && near && st.noShot > 70) {
      // no shot for a while: walk the A* route toward the foe to get a line on it
      if (--st.pt <= 0 || !st.path) { st.path = RY.AI.astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(near.x / CELL), Math.floor(near.y / CELL)); st.pt = 15; }
      while (st.path.length && Math.hypot(st.path[0].x - p.x, st.path[0].y - p.y) < 14) st.path.shift();
      if (st.path.length) { const w = st.path[0], d = Math.hypot(w.x - p.x, w.y - p.y) || 1; vx = (w.x - p.x) / d * 2; vy = (w.y - p.y) / d * 2; }
    } else if (!danger && (!near || nd > 260)) {
      let best = null, bd = 1e9;
      for (const s of sv.scraps) { const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd && d < 320) { bd = d; best = s; } }
      if (best) {
        if (S.lineClear(sim, p.x, p.y, best.x, best.y)) { vx += (best.x - p.x) / bd * 1.5; vy += (best.y - p.y) / bd * 1.5; }
        else {
          if (--st.pt <= 0 || !st.path) { st.path = RY.AI.astar(sim, Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(best.x / CELL), Math.floor(best.y / CELL)); st.pt = 15; }
          while (st.path.length && Math.hypot(st.path[0].x - p.x, st.path[0].y - p.y) < 14) st.path.shift();
          if (st.path.length) { const w = st.path[0], d = Math.hypot(w.x - p.x, w.y - p.y) || 1; vx += (w.x - p.x) / d * 1.5; vy += (w.y - p.y) / d * 1.5; }
        }
      }
    }
    const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (S.tileAt(sim, cx + dx, cy + dy) === 0) continue;
      const wx = (cx + dx + 0.5) * CELL, wy = (cy + dy + 0.5) * CELL, d = Math.hypot(p.x - wx, p.y - wy);
      if (d < 62) { vx += (p.x - wx) / d * 0.6; vy += (p.y - wy) / d * 0.6; }
    }
    const l = Math.hypot(vx, vy);
    if (l > 0.05) { inp.mx = vx / l; inp.my = vy / l; }
    return inp;
  };
}

// ======================================================================
say('== Arenas ==');
{
  ok(V.ARENAS.length === 4, '4 arenas');
  const kinds = new Set();
  for (let i = 0; i < V.ARENAS.length; i++) {
    const a = V.ARENAS[i], lv = V.arenaLevel(i), errs = V.validateArena(i);
    ok(a.rows.length === ROWS && a.rows.every((r) => r.length === COLS), `${a.id}: 26x16`);
    ok(errs.length === 0, `${a.id}: valid (${errs.slice(0, 3)})`);
    ok(lv.grid.length === ROWS && lv.grid.every((r) => r.length === COLS), `${a.id}: grid size`);
    let border = true;
    for (let x = 0; x < COLS; x++) if (lv.grid[0][x] !== TT.WALL || lv.grid[ROWS - 1][x] !== TT.WALL) border = false;
    for (let y = 0; y < ROWS; y++) if (lv.grid[y][0] !== TT.WALL || lv.grid[y][COLS - 1] !== TT.WALL) border = false;
    ok(border, `${a.id}: walled border`);
    const seen = V.reach(lv.grid, lv.player.cx, lv.player.cy);
    let floor = 0, pits = 0, brk = 0;
    for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) { const v = lv.grid[y][x]; if (v === TT.FLOOR) floor++; if (v === TT.PIT) pits++; if (v === TT.BREAK) brk++; }
    ok(seen.size === floor, `${a.id}: every floor cell reachable (${seen.size}/${floor})`);
    const far = [...seen].filter((k) => Math.hypot(((k % COLS) - lv.player.cx) * CELL, (((k / COLS) | 0) - lv.player.cy) * CELL) >= SV.MIN_DIST).length;
    ok(far >= 60, `${a.id}: portal space ${far}`);
    const sim = mk(i);
    ok(sim.grid[lv.player.cy][lv.player.cx] === TT.FLOOR && sim.sv.cells.length >= 40, `${a.id}: sim cells ${sim.sv.cells.length}`);
    ok(sim.tanks.length === 1 && Math.floor(sim.player.x / CELL) === lv.player.cx, `${a.id}: player start`);
    kinds.add(`${pits > 20}/${brk > 10}`);
    say(`  ${a.id.padEnd(7)} floor=${floor} pits=${pits} breakable=${brk} portal-space=${far}`);
  }
  ok(kinds.size === 3, 'pit lake and breakable garden are distinct from the two wall arenas');
  const ids = V.ARENAS.map((a) => a.rows.join('')); ok(new Set(ids).size === 4, 'arenas differ');
}

say('== Wave budgets, unlocks, composition ==');
{
  let mono = true;
  for (let w = 1; w < 80; w++) if (!(V.budget(w + 1) > V.budget(w))) mono = false;
  ok(mono, 'budget strictly grows every wave');
  ok(V.budget(1) < V.budget(5) && V.budget(5) < V.budget(10) && V.budget(10) < V.budget(20), 'budget growth');
  const seen = {}, firstSeen = {};
  let spentOk = true, wardenOk = true, unlockOk = true, grpOk = true;
  for (let seed = 1; seed <= 60; seed++) {
    for (let w = 1; w <= 30; w++) {
      const p = V.plan(seed * 977, w);
      const nW = p.list.filter((t) => t === 'warden').length;
      if (nW !== (w % 5 === 0 ? (w >= 15 ? 2 : 1) : 0) || nW !== V.wardens(w)) wardenOk = false;
      if (nW && p.list.length === nW) wardenOk = false;
      for (const t of p.list) { if (t !== 'warden' && V.UNLOCK[t] > w) unlockOk = false; seen[t] = (seen[t] || 0) + 1; if (firstSeen[t] == null || w < firstSeen[t]) firstSeen[t] = w; }
      if (nW === 0 && (p.spent > p.budget || p.budget - p.spent >= 2)) spentOk = false;
      if (nW && (p.spent - nW * V.COST.warden > p.escort || p.escort - (p.spent - nW * V.COST.warden) >= 2)) spentOk = false;
      const g = p.groups;
      if (g.reduce((a, q) => a + q.types.length, 0) !== p.list.length || g[0].delay !== 0 || g.some((q, i) => i && q.delay < 70) || g.some((q) => q.types.length < 1 || q.types.length > 4)) grpOk = false;
    }
  }
  ok(wardenOk, 'a Warden every 5th wave, two from wave 15, always with escorts');
  ok(unlockOk, 'no type before its unlock wave');
  ok(spentOk, 'plans spend their budget (warden waves: the escort budget)');
  ok(grpOk, 'groups: first immediate, later ones spaced, at most 4 members');
  const w1 = new Set(); for (let s = 1; s <= 40; s++) for (const t of V.plan(s, 1).list) w1.add(t);
  ok([...w1].every((t) => t === 'sentry' || t === 'drifter'), 'wave 1 only Sentries and Drifters: ' + [...w1]);
  const order = ['sentry', 'drifter', 'twin', 'sapper', 'lobber', 'mirror', 'bulwark', 'charger', 'splitter'];
  ok(order.every((t, i) => !i || V.UNLOCK[t] >= V.UNLOCK[order[i - 1]]), 'unlock schedule is ordered');
  for (const t of order) ok(firstSeen[t] != null && firstSeen[t] >= V.UNLOCK[t] && firstSeen[t] <= V.UNLOCK[t] + 1, `${t} first appears at its unlock wave (${V.UNLOCK[t]}): ${firstSeen[t]}`);
  ok(seen.warden > 0, 'wardens appear');
  say('  first appearance: ' + order.map((t) => t + '@' + firstSeen[t]).join(' ') + ' warden@' + firstSeen.warden);
  // determinism
  let same = true, differ = 0;
  for (let w = 1; w <= 25; w++) {
    if (JSON.stringify(V.plan(4242, w)) !== JSON.stringify(V.plan(4242, w))) same = false;
    if (JSON.stringify(V.plan(4242, w)) !== JSON.stringify(V.plan(4243, w))) differ++;
  }
  ok(same, 'same seed: identical wave composition');
  ok(differ >= 20, 'different seeds differ: ' + differ + '/25 waves');
  const up = { ricochet: 1, shield: 1 };
  let offSame = true, offDiff = 0;
  for (let w = 1; w <= 30; w++) {
    if (V.offer(99, w, up).join() !== V.offer(99, w, up).join()) offSame = false;
    if (V.offer(99, w, up).join() !== V.offer(100, w, up).join()) offDiff++;
  }
  ok(offSame, 'same seed: identical card offers');
  ok(offDiff >= 24, 'different seeds: different offers ' + offDiff + '/30');
  const a = mk(1, 555), b = mk(1, 555);
  ok(JSON.stringify(a.sv.plan) === JSON.stringify(b.sv.plan), 'two sims, one seed, one plan');
}

say('== Portals ==');
{
  // pickSpot never lands in walls/pits/unreachable cells or near the player
  let bad = 0, n = 0, minD = 1e9;
  for (let arena = 0; arena < 4; arena++) {
    const sim = mk(arena, 31 + arena), reachable = V.reach(sim.grid, Math.floor(sim.player.x / CELL), Math.floor(sim.player.y / CELL));
    const rng = S.mulberry32(arena + 5);
    for (let i = 0; i < 1500; i++) {
      const c = sim.sv.cells[(rng() * sim.sv.cells.length) | 0];
      sim.player.x = (c.cx + 0.5) * CELL + (rng() - 0.5) * 30; sim.player.y = (c.cy + 0.5) * CELL + (rng() - 0.5) * 30;
      sim.sv.portals = rng() < 0.5 ? [{ x: (c.cx + 3.5) * CELL, y: (c.cy + 0.5) * CELL, t: 5 }] : [];
      const s = sim.sv.cells.length ? V.pickSpot(sim, rng) : null;
      if (!s) { bad++; continue; }
      n++;
      const d = Math.hypot(s.x - sim.player.x, s.y - sim.player.y); minD = Math.min(minD, d);
      if (sim.grid[s.cy][s.cx] !== TT.FLOOR || !reachable.has(s.cy * COLS + s.cx) || d < SV.MIN_DIST || Math.floor(s.x / CELL) !== s.cx) bad++;
    }
  }
  ok(n === 6000 && bad === 0, `6000 portal spots: ${bad} bad, min distance ${Math.round(minD)}px (${(minD / CELL).toFixed(1)} cells)`);
  ok(SV.MIN_DIST / CELL === 5, 'minimum distance is 5 cells');

  // timeline of the first group: breather, 1.2 s tear, climb out with grace
  const sim = mk(0, 8); sim.invulnerable = true;
  let tPortal = -1, tOpen = -1, openTank = null;
  for (let k = 0; k < 400 && tOpen < 0; k++) {
    S.step(sim, {});
    for (const e of sim.events) { if (e.type === 'svPortal' && tPortal < 0) tPortal = sim.tick; if (e.type === 'svOpen') { tOpen = sim.tick; openTank = sim.tanks.find((t) => t.id === e.id); } }
  }
  ok(tPortal >= SV.BREATHER && tPortal <= SV.BREATHER + 2, `first portal after the 3 s breather (tick ${tPortal})`);
  ok(tOpen - tPortal === SV.PORTAL && SV.PORTAL === 72, `tear lasts ${tOpen - tPortal} ticks (1.2 s)`);
  ok(openTank && openTank.grace > 0 && openTank.frozen && openTank.rise < 1, 'enemy climbs out frozen with spawn grace');
  run(sim, SV.RISE + 2);
  ok(openTank.rise === 1 && !openTank.frozen && openTank.grace > 0, 'then it is free but still harmless for a moment');
  ok(sim.shells.length === 0, 'no shells during grace');

  // rhythm over a whole wave: portals arrive in staggered groups, never all at once
  const sim2 = mk(0, 5); sim2.invulnerable = true; sim2.sv.groupT = 0;
  sim2.sv.plan = V.plan(5, 6); sim2.sv.queue = sim2.sv.plan.groups.map((g) => ({ types: g.types.slice(), lvls: g.lvls.slice(), delay: g.delay })); sim2.sv.wave = 6; sim2.sv.t = SV.BREATHER;
  const ticks = [];
  for (let k = 0; k < 2200; k++) { S.step(sim2, {}); for (const e of sim2.events) if (e.type === 'svPortal') ticks.push(sim2.tick); }
  const distinct = new Set(ticks).size;
  ok(ticks.length >= 6 && distinct >= 4, `wave 6: ${ticks.length} portals on ${distinct} different ticks`);
  ok(ticks[ticks.length - 1] - ticks[0] > 200, 'portals spread over time: ' + (ticks[ticks.length - 1] - ticks[0]) + ' ticks');
  const maxAt = Math.max(...[...new Set(ticks)].map((t) => ticks.filter((q) => q === t).length));
  ok(maxAt <= 1, 'members of a group are staggered by ' + SV.PORTAL_GAP + ' ticks');
}

say('== Wave end, clean-up, regrow ==');
{
  // a wave ends exactly when its budget has spawned and everything is dead
  let early = 0, waves = 0, endedCleanly = 0;
  for (const arena of [0, 2]) {
    const sim = mk(arena, 70 + arena), bot = makeBot(sim, 70 + arena), pr = S.mulberry32(3);
    sim.invulnerable = true;
    let clearedSeen = 0;
    for (let k = 0; k < 30000 && sim.sv.wave < 5; k++) {
      const sv = sim.sv;
      if (sv.phase === 'cards') { V.pick(sim, 0); continue; }
      const before = sv.phase;
      S.step(sim, bot());
      if (sv.phase === 'clear' && before === 'active') {
        waves++;
        const alive = foes(sim).length;
        if (alive || sv.queue.length || sv.portals.length || sv.spawned < sv.plan.list.length) early++; else endedCleanly++;
      }
      if (sv.phase === 'clear' || sv.phase === 'cards') { if (foes(sim).length) early++; }
      clearedSeen = sv.cleared;
    }
    ok(clearedSeen >= 3, `arena ${arena}: bot cleared ${clearedSeen} waves`);
  }
  ok(waves >= 6 && early === 0 && endedCleanly === waves, `${waves} wave ends, none while hostiles, queue or portals remained (${early})`);
  // wave counts as spawned == planned (spawned counter resets nowhere, so compare per wave)
  const sim = mk(1, 3); sim.invulnerable = true;
  const bot = makeBot(sim, 3);
  let bad = 0, w = 0, base = 0;
  for (let k = 0; k < 40000 && w < 4; k++) {
    if (sim.sv.phase === 'cards') { ok(sim.sv.spawned - base === sim.sv.plan.list.length, `wave ${sim.sv.wave}: ${sim.sv.spawned - base} spawned of ${sim.sv.plan.list.length} planned`); base = sim.sv.spawned; V.pick(sim, 0); w++; continue; }
    S.step(sim, bot());
  }
  ok(w === 4 && bad === 0, 'four waves spawned exactly their plan');

  // leftover mines, shells and mortars are swept when the wave clears
  const s3 = bare(0, 4);
  s3.sv.phase = 'active'; s3.sv.t = 0; s3.sv.wave = 2; s3.sv.spawned = 1; s3.sv.hitUsed = false;
  S.layMine(s3, s3.player); S.spawnShell(s3, { x: 600, y: 300, ang: 0, speed: 3, ric: 1, owner: 77, team: 'e' }); s3.mortars.push({ x: 1, y: 1, tx: 500, ty: 300, t: 0, dur: 999, owner: 5, team: 'e', alive: true });
  s3.player.x = 900; s3.player.y = 500;
  S.step(s3, {});
  ok(s3.sv.phase === 'clear' && s3.mines.length === 0 && s3.shells.length === 0 && s3.mortars.length === 0, 'mines, shells and mortars cleared with the wave');
  ok(evs(s3, 'svClear').length === 1, 'one clear event');

  // breakable walls regrow on every 3rd wave only
  const g = mk(3, 21), orig = V.arenaLevel(3).breakables;
  ok(orig.length > 20, 'garden has ' + orig.length + ' breakables');
  const gone = orig.slice(0, 7);
  for (const b of gone) g.grid[b.cy][b.cx] = TT.FLOOR;
  g.sv.phase = 'clear'; g.sv.t = 0; g.sv.wave = 1; g.sv.cleared = 1;
  g.player.x = 60; g.player.y = 60;
  g.sv.phase = 'cards'; g.sv.offers = V.offer(g.sv.seed, 1, g.sv.up); V.pick(g, 0);
  let regrown = 0; for (let k = 0; k < 140; k++) { S.step(g, {}); regrown += evs(g, 'svRegrow').length; }
  ok(g.sv.wave === 2 && regrown === 0 && gone.every((b) => g.grid[b.cy][b.cx] === TT.FLOOR), 'wave 2: nothing regrows');
  g.sv.phase = 'cards'; g.sv.offers = V.offer(g.sv.seed, 2, g.sv.up); V.pick(g, 0);
  ok(g.sv.wave === 3 && g.sv.regrow.length === 7, 'wave 3 schedules the 7 destroyed hedges');
  for (let k = 0; k < SV.REGROW_T - 3; k++) S.step(g, {});
  ok(gone.every((b) => g.grid[b.cy][b.cx] === TT.FLOOR), 'still growing during the animation');
  for (let k = 0; k < 10; k++) { S.step(g, {}); regrown += evs(g, 'svRegrow').length; }
  ok(regrown === 7 && gone.every((b) => g.grid[b.cy][b.cx] === TT.BREAK), 'wave 3: all 7 regrown');
  // a tank standing in the cell postpones it
  const h = mk(3, 22), b0 = orig[0];
  h.grid[b0.cy][b0.cx] = TT.FLOOR; h.sv.wave = 2; h.sv.phase = 'cards'; h.sv.offers = V.offer(h.sv.seed, 2, h.sv.up);
  V.pick(h, 0);
  const blocker = dummy(h, 'sentry', (b0.cx + 0.5) * CELL, (b0.cy + 0.5) * CELL);
  run(h, 100);
  ok(h.grid[b0.cy][b0.cx] === TT.FLOOR, 'regrow waits for a tank to leave the cell');
  blocker.alive = false; run(h, 5);
  ok(h.grid[b0.cy][b0.cx] === TT.BREAK, 'and happens once it is free');
  // every 6th too
  const k6 = mk(3, 23); k6.grid[orig[1].cy][orig[1].cx] = TT.FLOOR; V.startWave(k6, 6);
  ok(k6.sv.regrow.length === 1, 'wave 6 regrows as well');
  const k4 = mk(3, 24); k4.grid[orig[1].cy][orig[1].cx] = TT.FLOOR; V.startWave(k4, 4); V.startWave(k4, 5);
  ok(k4.sv.regrow.length === 0, 'waves 4 and 5 do not');
}

say('== Upgrades: every card at level 1 and at max ==');
{
  ok(V.UPGRADES.length >= 16, V.UPGRADES.length + ' upgrades (>= 16)');
  ok(new Set(V.UPGRADES.map((u) => u.id)).size === V.UPGRADES.length, 'unique ids');
  ok(V.UPGRADES.every((u) => u.name && u.text && u.max >= 1 && u.weight > 0), 'every upgrade has name, text, max and weight');
  ok(V.UPGRADES.some((u) => u.max === 1) && V.UPGRADES.some((u) => u.max > 1), 'some capped at 1, some stack');
  const ART = vm.runInContext("RY.SurvivalArt || null", ctx); void ART;

  const base = RY.TANKS.player;
  // ricochet: shells carry +1 bounce per level, and really bounce that often
  for (const lv of [0, 1, U('ricochet').max]) {
    const sim = bare(); give(sim, 'ricochet', lv);
    ok(sim.player.def.ric === 1 + lv, `ricochet L${lv}: def.ric ${sim.player.def.ric}`);
    sim.player.x = 600; sim.player.y = 300; shootAt(sim, -1.3); sim.player.alive = false;
    ok(sim.shells[0].ric === 1 + lv, `ricochet L${lv}: shell ric ${sim.shells[0].ric}`);
    let bounces = 0; for (let k = 0; k < 900; k++) { S.step(sim, {}); bounces += evs(sim, 'ricochet').length; if (!sim.shells.length) break; }
    ok(bounces === 1 + lv, `ricochet L${lv}: ${bounces} bounces`);
  }
  // velocity
  for (const lv of [0, 1, U('velocity').max]) {
    const sim = bare(); give(sim, 'velocity', lv); shootAt(sim, 0);
    const s = sim.shells[0], sp = Math.hypot(s.vx, s.vy), want = base.shellSpeed * (1 + 0.18 * lv);
    ok(near(sp, want, 0.02), `velocity L${lv}: shell speed ${sp.toFixed(2)} vs ${want.toFixed(2)}`);
    const x0 = s.x; S.step(sim, {}); ok(near(s.x - x0, want, 0.05), `velocity L${lv}: moves ${(s.x - x0).toFixed(2)}/tick`);
  }
  // reload
  const cds = [0, 1, U('reload').max].map((lv) => { const sim = bare(); give(sim, 'reload', lv); shootAt(sim, 0); return sim.player.cool; });
  ok(cds[0] === 12 && cds[1] === Math.round(12 * 0.85) && cds[2] === Math.round(12 * Math.pow(0.85, 3)) && cds[0] > cds[1] && cds[1] > cds[2], 'reload cooldowns ' + cds);
  // magazine: live shell cap
  for (const lv of [0, 1, U('magazine').max]) {
    const sim = bare(); give(sim, 'magazine', lv);
    let n = 0; for (let k = 0; k < 20; k++) { sim.player.cool = 0; if (S.fireWeapon(sim, sim.player, k * 0.3)) n++; }
    ok(n === 5 + lv && S.liveShells(sim, sim.player) === 5 + lv, `magazine L${lv}: ${n} shells on the field`);
  }
  // twin barrel: two parallel shells
  {
    const sim = bare(); give(sim, 'twin', 1); shootAt(sim, 0);
    const [a, b] = sim.shells;
    ok(sim.shells.length === 2 && near(a.vx, b.vx, 1e-9) && near(a.vy, b.vy, 1e-9) && near(Math.abs(a.y - b.y), 10, 0.01) && near(a.x, b.x, 0.01), 'twin: two parallel shells 10px apart');
    let n = 0; for (let k = 0; k < 10; k++) { sim.player.cool = 0; if (S.fireWeapon(sim, sim.player, 1)) n++; }
    ok(S.liveShells(sim, sim.player) <= 5, 'twin: respects the shell cap');
    const one = bare(); shootAt(one, 0); ok(one.shells.length === 1, 'no twin: one shell');
  }
  // pierce: exactly L tanks are passed through, the next one stops the shell
  for (const lv of [1, U('pierce').max]) {
    const sim = bare(); give(sim, 'pierce', lv);
    sim.player.x = 100; sim.player.y = 300;
    const line = [0, 1, 2, 3].map((i) => dummy(sim, 'sentry', 260 + i * 70, 300));
    shootAt(sim, 0); run(sim, 160);
    const dead = line.filter((t) => !t.alive).length;
    ok(dead === lv + 1 && line.slice(0, lv + 1).every((t) => !t.alive) && line[lv + 1].alive, `pierce L${lv}: passes ${lv} tank(s), stops on the next (${dead} destroyed)`);
    ok(!sim.shells.length, `pierce L${lv}: shell consumed`);
  }
  { const sim = bare(); sim.player.x = 100; sim.player.y = 300; const line = [0, 1].map((i) => dummy(sim, 'sentry', 260 + i * 70, 300)); shootAt(sim, 0); run(sim, 120); ok(!line[0].alive && line[1].alive, 'no pierce: stops at the first tank'); }
  // burst finale: pops where the shell is spent; radius grows, never hurts the player
  for (const lv of [1, U('burst').max]) {
    const R = V.BURST_R[lv];
    for (const [off, dies] of [[R - 8, true], [R + 16, false]]) {
      const sim = bare(); give(sim, 'burst', lv); sim.grid[7][10] = TT.WALL;
      sim.player.x = 200; sim.player.y = 300 + 0; sim.player.turret = 0;
      // shell flies right along y=300 until the wall cell (10,7) at x 400..440 and, with ric 0, bursts at x~400
      shootAt(sim, 0); sim.shells[0].ric = 0;
      const foe = dummy(sim, 'sentry', 392, 300 - off);
      for (let k = 0; k < 120; k++) S.step(sim, {});
      ok(sim.player.alive, `burst L${lv}: the player is immune`);
      ok(!foe.alive === dies, `burst L${lv}: target ${off}px from the pop ${dies ? 'destroyed' : 'untouched'}`);
    }
    ok(V.BURST_R[lv] > V.BURST_R[lv - 1], 'burst radius grows with level');
  }
  // seeker: only after a ricochet, turns toward the nearest foe, faster per level
  {
    const turn = (lv, bounces) => {
      const sim = bare(); give(sim, 'seeker', lv); sim.player.x = 100; sim.player.y = 300;
      dummy(sim, 'sentry', 500, 600);
      const s = S.spawnShell(sim, { x: 300, y: 100, ang: 0, speed: 4.8, ric: 3, owner: sim.player.id, team: 'p' });
      s.bounces = bounces;
      for (let k = 0; k < 20; k++) S.step(sim, {});
      return Math.atan2(s.vy, s.vx);
    };
    ok(turn(0, 1) === 0, 'seeker L0: straight');
    ok(turn(3, 0) === 0, 'seeker L3 before a ricochet: straight');
    const a1 = turn(1, 1), a3 = turn(U('seeker').max, 1);
    ok(near(a1, 0.01 * 20, 0.005) && a1 > 0, `seeker L1 after a ricochet turns ${a1.toFixed(3)} rad toward the foe`);
    ok(a3 > a1 * 2.5 && near(a3, 0.03 * 20, 0.01), `seeker L${U('seeker').max} turns faster: ${a3.toFixed(3)}`);
  }
  // mine blast radius
  for (const lv of [0, 1, U('blast').max]) {
    const want = Math.round(80 * (1 + 0.25 * lv));
    for (const [d, dies] of [[want - 8, true], [want + 12, false]]) {
      const sim = bare(); give(sim, 'blast', lv); sim.player.x = 100; sim.player.y = 100;
      S.layMine(sim, sim.player); const m = sim.mines[0]; m.x = 600; m.y = 300;
      ok(lv === 0 ? m.blast === undefined : m.blast === want, `blast L${lv}: mine radius ${m.blast || 80}`);
      const foe = dummy(sim, 'sentry', 600 + d, 300); foe.r = 14;
      S.x.detonateMine(sim, m);
      ok(!foe.alive === dies, `blast L${lv}: foe at ${d}px ${dies ? 'dies' : 'lives'}`);
    }
  }
  // extra mines
  for (const lv of [0, 1, U('mines').max]) {
    const sim = bare(); give(sim, 'mines', lv);
    let n = 0; for (let k = 0; k < 12; k++) { sim.player.mineCool = 0; if (S.layMine(sim, sim.player)) n++; }
    ok(n === 2 + lv && S.liveMines(sim, sim.player) === 2 + lv, `mines L${lv}: ${n} mines`);
  }
  // cluster mines
  {
    const sim = bare(); sim.player.x = 100; sim.player.y = 100; give(sim, 'cluster', 1);
    S.layMine(sim, sim.player); const m = sim.mines[0]; m.x = 600; m.y = 300; ok(m.cluster === true, 'cluster: mine is tagged');
    S.x.detonateMine(sim, m);
    const minis = sim.mines.filter((q) => q.mini);
    ok(minis.length === 3 && sim.mines.filter((q) => q.alive).length === 3, `cluster: three mini-mines (${minis.length})`);
    ok(minis.every((q) => Math.hypot(q.x - 600, q.y - 300) > 30 && S.tileAt(sim, Math.floor(q.x / CELL), Math.floor(q.y / CELL)) === TT.FLOOR && q.blast < 80), 'cluster: thrown out onto floor, smaller blast');
    ok(S.liveMines(sim, sim.player) === 0, 'cluster: mini-mines do not use up the mine allowance');
    const foe = dummy(sim, 'sentry', minis[0].x + 20, minis[0].y);
    run(sim, 3);
    ok(!foe.alive && sim.sv.tags.mined >= 1, 'cluster: a mini-mine detonates beside a foe and counts as MINED');
    run(sim, 400);
    ok(sim.mines.length === 0, 'cluster: mini-mines burn out, no recursion');
    const plain = bare(); S.layMine(plain, plain.player); ok(!plain.mines[0].cluster, 'no cluster upgrade: plain mine');
  }
  // treads
  for (const lv of [0, 1, U('treads').max]) {
    const sim = bare(); give(sim, 'treads', lv);
    ok(near(sim.player.def.speed, base.speed * (1 + 0.1 * lv), 1e-9), `treads L${lv}: speed ${sim.player.def.speed.toFixed(2)}`);
    sim.player.x = 100; sim.player.y = 300; const x0 = sim.player.x; run(sim, 40, { mx: 1, my: 0 });
    sim.__d = sim.player.x - x0;
    ok(sim.__d > 70 * (1 + 0.1 * lv) && sim.__d < 90 * (1 + 0.1 * lv), `treads L${lv}: drove ${sim.__d.toFixed(0)}px in 40 ticks`);
  }
  // shield: one absorbed hit per wave per level
  for (const lv of [1, U('shield').max]) {
    const sim = bare(); give(sim, 'shield', lv); V.startWave(sim, 2);
    ok(sim.sv.shield === lv, `shield L${lv}: ${sim.sv.shield} charge(s) at wave start`);
    for (let i = 0; i < lv; i++) { hit(sim); ok(sim.player.alive && sim.sv.shield === lv - 1 - i, `shield L${lv}: hit ${i + 1} absorbed`); }
    ok(evs(sim, 'svShield').length >= 0, 'shield events');
    hit(sim); ok(!sim.player.alive, `shield L${lv}: hit ${lv + 1} is fatal`);
    const s2 = bare(); give(s2, 'shield', lv); V.startWave(s2, 2); hit(s2); V.startWave(s2, 3);
    ok(s2.sv.shield === lv, `shield L${lv}: recharged for the next wave`);
    ok(s2.sv.hitUsed === false, 'hitUsed resets per wave');
  }
  { // shield also absorbs a mine blast and ring is reported
    const sim = bare(); give(sim, 'shield', 1); V.startWave(sim, 2); S.layMine(sim, sim.player); S.x.detonateMine(sim, sim.mines[0]);
    ok(sim.player.alive && sim.sv.shield === 0 && evs(sim, 'svShield').length === 1, 'shield absorbs a blast, one event');
  }
  // second wind
  {
    const sim = bare(); give(sim, 'wind', 1); sim.player.x = 300; sim.player.y = 300;
    const nearFoe = dummy(sim, 'sentry', 400, 300), farFoe = dummy(sim, 'sentry', 900, 500), boss = dummy(sim, 'warden', 360, 380);
    S.spawnShell(sim, { x: 330, y: 300, ang: 0, speed: 3, ric: 1, owner: 99, team: 'e' });
    hit(sim);
    ok(sim.player.alive && sim.sv.windUsed && evs(sim, 'svWind').length === 1, 'wind: a fatal hit is survived');
    ok(!nearFoe.alive && farFoe.alive && boss.alive && boss.hp === 2, 'wind: shockwave kills nearby tanks, bruises the Warden, spares far ones');
    ok(sim.shells.length === 0, 'wind: shells in the blast vanish');
    ok(sim.player.iframes >= 100, 'wind: brief invulnerability');
    hit(sim); ok(!sim.player.alive, 'wind: only once per run');
    const s2 = bare(); give(s2, 'wind', 1); hit(s2); V.startWave(s2, 5); hit(s2);
    ok(!s2.player.alive, 'wind: not renewed by a new wave');
    ok(U('wind').max === 1, 'wind is capped at 1');
    const s3 = bare(); give(s3, 'shield', 1); give(s3, 'wind', 1); V.startWave(s3, 2); hit(s3); ok(s3.sv.shield === 0 && !s3.sv.windUsed, 'shield is spent before the wind');
    hit(s3); ok(s3.player.alive && s3.sv.windUsed, 'then the wind');
  }
  // magnet
  for (const lv of [0, 1, U('magnet').max]) {
    const R = SV.MAGNET_R + SV.MAGNET_PER * lv;
    ok(V.magnetR(bare(0).sv) === SV.MAGNET_R, 'default magnet radius ' + SV.MAGNET_R);
    for (const [d, moves] of [[R - 10, true], [R + 10, false]]) {
      const sim = bare(); give(sim, 'magnet', lv); sim.player.x = 600; sim.player.y = 300;
      sim.sv.scraps.push({ id: 1, x: 600 + d, y: 300, v: 10, kind: 'scrap', life: 480, max: 480, age: 20, type: 'sentry', rot: 0 });
      S.step(sim, {});
      const s = sim.sv.scraps[0];
      ok(!!s && (s.x < 600 + d - 0.5) === moves, `magnet L${lv} (${R}px): scrap at ${d}px ${moves ? 'flies in' : 'stays'}`);
    }
  }
  // salvage
  for (const lv of [1, U('salvage').max]) {
    const every = V.salvageEvery(lv), sim = bare(); give(sim, 'salvage', lv); sim.player.x = 100; sim.player.y = 100;
    const drops = [];
    for (let i = 1; i <= every * 2; i++) {
      const t = dummy(sim, 'sentry', 800, 300); t.iframes = 0; sim.cause = sim.player.id; sim.via = null; S.damageTank(sim, t, 1);
      if (sim.sv.scraps.some((s) => s.kind === 'rapid')) { drops.push(i); sim.sv.scraps = sim.sv.scraps.filter((s) => s.kind !== 'rapid'); }
    }
    ok(drops.length === 2 && drops[0] === every && drops[1] === every * 2, `salvage L${lv}: rapid-fire drops on kills ${drops} (every ${every})`);
  }
  ok(V.salvageEvery(1) === 10, 'salvage level 1: every 10th kill');
  {
    const sim = bare(); give(sim, 'salvage', 1); sim.player.x = 600; sim.player.y = 300;
    sim.sv.scraps.push({ id: 2, x: 600, y: 300, v: 0, kind: 'rapid', life: 480, max: 480, age: 20, rot: 0 });
    shootAt(sim, 0); const slow = sim.player.cool; sim.shells = []; sim.player.cool = 0;
    S.step(sim, {});
    ok(sim.sv.rapidT > 0 && evs(sim, 'svRapid').length === 1, 'rapid-fire pickup collected');
    shootAt(sim, 0);
    ok(sim.player.cool < slow && sim.player.cool === Math.round(12 * SV.RAPID_K), `rapid fire: cooldown ${slow} -> ${sim.player.cool}`);
    sim.shells = []; run(sim, SV.RAPID_T + 2);
    shootAt(sim, 0); ok(sim.player.cool === 12 && sim.sv.rapidT === 0, 'rapid fire is temporary');
  }
  // heavy stock
  for (const lv of [0, 1, U('stock').max]) {
    const sim = bare(); give(sim, 'stock', lv); const t = dummy(sim, 'twin', 800, 300); sim.cause = sim.player.id; S.damageTank(sim, t, 1);
    ok(sim.sv.scraps[0].v === Math.round(25 * (1 + 0.25 * lv)), `stock L${lv}: Twin scrap ${sim.sv.scraps[0].v}`);
  }
  ok(V.UPGRADES.every((u) => ['ricochet', 'velocity', 'reload', 'magazine', 'twin', 'pierce', 'burst', 'seeker', 'blast', 'mines', 'cluster', 'treads', 'shield', 'wind', 'magnet', 'salvage', 'stock'].includes(u.id)), 'all upgrades covered by this section');

  // offers: three distinct, never maxed, rarity-weighted, picking applies and advances
  const allMax = {}; for (const u of V.UPGRADES) allMax[u.id] = u.max;
  ok(V.offer(1, 1, allMax).length === 0, 'everything maxed: no offers');
  let maxedOffered = 0, dup = 0, short = 0, n = 0;
  const rng = S.mulberry32(5), freq = {};
  for (let i = 0; i < 4000; i++) {
    const up = {}; for (const u of V.UPGRADES) if (rng() < 0.4) up[u.id] = rng() < 0.5 ? u.max : 1 + ((rng() * u.max) | 0) % u.max;
    const o = V.offer(i * 31, 1 + (i % 25), up); n++;
    if (new Set(o).size !== o.length) dup++;
    if (o.some((id) => (up[id] || 0) >= U(id).max)) maxedOffered++;
    const avail = V.UPGRADES.filter((u) => (up[u.id] || 0) < u.max).length;
    if (o.length !== Math.min(3, avail)) short++;
  }
  ok(maxedOffered === 0 && dup === 0 && short === 0, `${n} offers: ${maxedOffered} maxed, ${dup} duplicates, ${short} short`);
  for (let i = 0; i < 20000; i++) for (const id of V.offer(i, 1, {})) freq[id] = (freq[id] || 0) + 1;
  ok(freq.ricochet > freq.twin * 1.8 && freq.twin > freq.wind * 1.4 && freq.velocity > freq.cluster * 2.4, `rarer cards appear less often: ricochet ${freq.ricochet}, twin ${freq.twin}, wind ${freq.wind}, cluster ${freq.cluster}`);
  ok(['wind', 'cluster', 'twin'].every((id) => V.rarity(U(id)) !== 'common') && V.rarity(U('ricochet')) === 'common', 'rarity labels');
  {
    const sim = mk(0, 1); sim.sv.phase = 'cards'; sim.sv.offers = ['ricochet', 'twin', 'wind'];
    ok(!V.pick(sim, 3) && !V.pick(sim, -1), 'out-of-range pick rejected');
    ok(V.pick(sim, 0) && sim.sv.up.ricochet === 1 && sim.player.def.ric === 2 && sim.sv.wave === 2 && sim.sv.phase === 'breather' && sim.sv.picked[0] === 'ricochet', 'pick applies the card and starts the next wave');
    ok(!V.pick(sim, 0), 'cannot pick outside the card screen');
    const base2 = RY.TANKS.player; ok(base2.ric === 1 && base2.maxShells === 5, 'base tank definition untouched');
  }
}

say('== Scoring ==');
{
  // scrap values by type at combo 0
  const types = ['sentry', 'drifter', 'twin', 'sapper', 'lobber', 'mirror', 'bulwark', 'charger', 'splitter', 'warden'];
  for (const tp of types) {
    const sim = bare(); sim.player.x = 100; sim.player.y = 100; const t = dummy(sim, tp, 900, 300);
    sim.cause = sim.player.id; sim.via = null; t.hp = 1; S.damageTank(sim, t, 5);
    ok(sim.sv.scraps.length === 1 && sim.sv.scraps[0].v === V.SCRAP[tp], `${tp} scrap worth ${V.SCRAP[tp]}`);
  }
  { const sim = bare(); sim.player.x = 100; sim.player.y = 100; const t = dummy(sim, 'splitter', 900, 300); sim.cause = sim.player.id; S.damageTank(sim, t, 1); const mites = sim.tanks.filter((q) => q.type === 'mite'); ok(mites.length === 2, 'splitter leaves two mites'); for (const m of mites) { m.iframes = 0; S.damageTank(sim, m, 1); } ok(sim.sv.scraps.filter((s) => s.type === 'mite').length === 2 && V.SCRAP.mite === 5, 'mites drop small scraps'); }
  // pickup radius, magnet, fade
  {
    const sim = bare(); sim.player.x = 600; sim.player.y = 300;
    const add = (x, y, life) => sim.sv.scraps.push({ id: sim.nextId++, x, y, v: 40, kind: 'scrap', life: life || SV.SCRAP_LIFE, max: SV.SCRAP_LIFE, age: 20, type: 'sentry', rot: 0 });
    add(600 + SV.PICK_R - 2, 300);
    S.step(sim, {});
    ok(sim.sv.score === 40 && sim.sv.scraps.length === 0 && evs(sim, 'svScrap').length === 1, 'scrap inside the pickup radius is collected at once (+40)');
    const sim2 = bare(); sim2.player.x = 600; sim2.player.y = 300;
    sim2.sv.scraps.push({ id: 5, x: 600 + SV.MAGNET_R + 14, y: 300, v: 40, kind: 'scrap', life: 480, max: 480, age: 20, type: 'sentry', rot: 0 });
    run(sim2, 30);
    ok(sim2.sv.score === 0 && sim2.sv.scraps.length === 1 && sim2.sv.scraps[0].x === 600 + SV.MAGNET_R + 14, 'outside the magnet radius a scrap just lies there');
    const sim3 = bare(); sim3.player.x = 600; sim3.player.y = 300;
    sim3.sv.scraps.push({ id: 6, x: 600 + SV.MAGNET_R - 6, y: 300, v: 40, kind: 'scrap', life: 480, max: 480, age: 20, type: 'sentry', rot: 0 });
    run(sim3, 40);
    ok(sim3.sv.score === 40, 'default magnet pulls a nearby scrap in');
    const sim4 = bare(); sim4.player.x = 100; sim4.player.y = 100;
    sim4.sv.scraps.push({ id: 7, x: 1000, y: 500, v: 40, kind: 'scrap', life: SV.SCRAP_LIFE, max: SV.SCRAP_LIFE, age: 0, type: 'sentry', rot: 0 });
    run(sim4, SV.SCRAP_LIFE - 2); ok(sim4.sv.scraps.length === 1, 'scrap still there just before 8 s');
    run(sim4, 3); ok(sim4.sv.scraps.length === 0 && sim4.sv.score === 0 && SV.SCRAP_LIFE === 480, 'scrap fades after 8 s without scoring');
  }
  // combo: rises with quick kills, caps, decays and breaks
  {
    const sim = bare(); sim.player.x = 100; sim.player.y = 100; const vals = [];
    for (let i = 0; i < 4; i++) { const t = dummy(sim, 'sentry', 900, 300); sim.cause = sim.player.id; sim.via = null; S.damageTank(sim, t, 1); vals.push(sim.sv.scraps[i].v); run(sim, 20); }
    ok(vals.join() === [10, 12.5, 15, 17.5].map(Math.round).join(), 'combo raises scrap value for quick kills: ' + vals);
    ok(sim.sv.combo === 4 && V.comboMult(sim.sv) === 2 && sim.sv.bestCombo === 4, 'combo 4 -> x2.00');
    run(sim, SV.COMBO_T);
    ok(sim.sv.combo === 0 && V.comboMult(sim.sv) === 1 && sim.sv.bestCombo === 4, 'combo breaks when kills stop (best stays)');
    let br = 0; const s2 = bare(); s2.player.x = 100; s2.player.y = 100;
    for (let i = 0; i < 2; i++) { const t = dummy(s2, 'sentry', 900, 300); s2.cause = s2.player.id; S.damageTank(s2, t, 1); }
    for (let k = 0; k < SV.COMBO_T + 5; k++) { S.step(s2, {}); br += evs(s2, 'svComboBreak').length; }
    ok(br === 1, 'one combo-break event');
    const s3 = bare(); s3.player.x = 100; s3.player.y = 100;
    for (let i = 0; i < 40; i++) { const t = dummy(s3, 'sentry', 900, 300); s3.cause = s3.player.id; S.damageTank(s3, t, 1); S.step(s3, {}); }
    ok(V.comboMult(s3.sv) === 1 + SV.COMBO_STEP * SV.COMBO_MAX && V.comboMult(s3.sv) === 5, 'multiplier caps at x5');
    const s4 = bare(); s4.player.x = 100; s4.player.y = 100;
    for (let i = 0; i < 3; i++) { const t = dummy(s4, 'sentry', 900, 300); s4.cause = s4.player.id; S.damageTank(s4, t, 1); run(s4, SV.COMBO_T - 20); }
    ok(s4.sv.combo === 3, 'kills inside the window keep the chain alive');
    const s5 = bare(); s5.player.x = 100; s5.player.y = 100;
    for (let i = 0; i < 3; i++) { const t = dummy(s5, 'sentry', 900, 300); s5.cause = s5.player.id; S.damageTank(s5, t, 1); run(s5, SV.COMBO_T + 10); }
    ok(s5.sv.bestCombo === 1 && s5.sv.scraps.every((s) => s.v === 10), 'slow kills never build a combo');
  }
  // tags: bank shot (ricochet kill) and mined
  {
    const sim = bare(); sim.player.x = 100; sim.player.y = 300; give(sim, 'ricochet', 1);
    const foe = dummy(sim, 'sentry', 300, 300);
    shootAt(sim, 0); run(sim, 60);
    ok(!foe.alive && evs(sim, 'svTag').length === 0 && sim.sv.tags.bank === 0, 'direct shell kill: no tag');
    const s2 = bare(); s2.player.x = 100; s2.player.y = 300; S.spawnShell(s2, { x: 250, y: 300, ang: 0, speed: 4.8, ric: 1, owner: s2.player.id, team: 'p' }).bounces = 1;
    const f2 = dummy(s2, 'sentry', 300, 300); let tag = null;
    for (let k = 0; k < 20; k++) { S.step(s2, {}); tag = tag || evs(s2, 'svTag')[0]; }
    ok(!f2.alive && tag && tag.text === 'BANK SHOT' && tag.pts === SV.BANK_BONUS && s2.sv.tags.bank === 1, 'ricochet kill: BANK SHOT +' + SV.BANK_BONUS);
    ok(s2.sv.score === SV.BANK_BONUS, 'tag bonus is paid at once');
    const s3 = bare(); s3.player.x = 100; s3.player.y = 100; S.layMine(s3, s3.player); s3.mines[0].x = 600; s3.mines[0].y = 300;
    const f3 = dummy(s3, 'sentry', 640, 300); S.x.detonateMine(s3, s3.mines[0]);
    const t3 = evs(s3, 'svTag')[0];
    ok(!f3.alive && t3 && t3.text === 'MINED' && t3.pts === SV.MINE_BONUS && s3.sv.tags.mined === 1, 'mine kill: MINED +' + SV.MINE_BONUS);
    // bonus scales with the combo multiplier, enemy-laid mines and mortars give nothing
    const s4 = bare(); s4.player.x = 100; s4.player.y = 100; s4.sv.combo = 4;
    const f4 = dummy(s4, 'sentry', 640, 300); S.layMine(s4, s4.player); s4.mines[0].x = 600; s4.mines[0].y = 300; S.x.detonateMine(s4, s4.mines[0]);
    ok(evs(s4, 'svTag')[0].pts === Math.round(SV.MINE_BONUS * 2), 'tag bonus scales with the combo');
    const s5 = bare(); const sap = dummy(s5, 'sapper', 100, 100); S.layMine(s5, sap); s5.mines[0].x = 600; s5.mines[0].y = 300; const f5 = dummy(s5, 'sentry', 640, 300); S.x.detonateMine(s5, s5.mines[0]);
    ok(!f5.alive && evs(s5, 'svTag').length === 0, 'an enemy mine killing an enemy earns no tag');
  }
  // wave and flawless bonuses
  for (const w of [1, 4, 10]) {
    const sim = bare(); sim.sv.phase = 'active'; sim.sv.t = 0; sim.sv.wave = w; sim.sv.spawned = 1; sim.sv.score = 100; sim.player.x = 900; sim.player.y = 500;
    S.step(sim, {});
    const e = evs(sim, 'svClear')[0], clear = SV.CLEAR_PER * w, fl = SV.FLAWLESS_BASE + SV.FLAWLESS_PER * w;
    ok(e && e.bonus === clear && e.flawless === fl && sim.sv.score === 100 + clear + fl && sim.sv.cleared === w, `wave ${w}: clear +${clear}, flawless +${fl}`);
  }
  ok(SV.CLEAR_PER * 10 > SV.CLEAR_PER * 3, 'wave bonus scales with the wave');
  {
    const sim = bare(); give(sim, 'shield', 1); V.startWave(sim, 3); sim.sv.queue = []; sim.sv.phase = 'active'; sim.sv.t = 0; sim.sv.spawned = 1; sim.player.x = 900; sim.player.y = 500;
    hit(sim); S.step(sim, {});
    const e = evs(sim, 'svClear')[0];
    ok(e && e.flawless === 0 && e.bonus === 150 && sim.sv.flawless === 0, 'a used shield forfeits the flawless bonus');
    const s2 = bare(); give(s2, 'wind', 1); V.startWave(s2, 2); s2.sv.queue = []; s2.sv.phase = 'active'; s2.sv.t = 0; s2.sv.spawned = 1; hit(s2); s2.player.x = 900; s2.player.y = 500; S.step(s2, {});
    ok(evs(s2, 'svClear')[0].flawless === 0, 'a used second wind forfeits it too');
    const s3 = bare(); give(s3, 'shield', 1); V.startWave(s3, 2); V.startWave(s3, 3); s3.sv.queue = []; s3.sv.phase = 'active'; s3.sv.t = 0; s3.sv.spawned = 1; s3.player.x = 900; s3.player.y = 500; S.step(s3, {});
    ok(evs(s3, 'svClear')[0].flawless > 0, 'an unused shield keeps the bonus');
  }
  { // phase flow after clearing: clear banner then cards, world frozen for the cards
    const sim = bare(); sim.sv.phase = 'active'; sim.sv.t = 0; sim.sv.spawned = 1; sim.sv.wave = 2; sim.player.x = 900; sim.player.y = 500;
    S.step(sim, {}); ok(sim.sv.phase === 'clear', 'phase clear'); run(sim, SV.CLEAR_T + 2);
    ok(sim.sv.phase === 'cards' && sim.sv.offers.length === 3 && sim.sv.offers.join() === V.offer(sim.sv.seed, 2, sim.sv.up).join(), 'then the three cards');
    const sc = sim.sv.scraps.length, t0 = sim.sv.t; run(sim, 30); ok(sim.sv.t === t0 && sim.sv.phase === 'cards', 'nothing advances while the cards wait');
    void sc;
  }
}

say('== Leaderboard ==');
{
  const B = V.Board;
  const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };
  let l = [];
  for (const sc of [500, 900, 100, 700, 300, 900, 50, 1200]) l = B.insert(l, { score: sc, wave: 1, date: '2026-01-01' }).list;
  ok(l.map((e) => e.score).join() === '1200,900,900,700,500', 'insert sorts descending and trims to 5: ' + l.map((e) => e.score));
  const a = { score: 900, wave: 3, date: 'a' }, r = B.insert([{ score: 900, wave: 2, date: 'old' }], a);
  ok(r.list[0].date === 'old' && r.rank === 1, 'ties keep the older entry on top');
  ok(B.insert(l, { score: 10, wave: 1, date: 'x' }).rank === -1 && B.insert(l, { score: 10, wave: 1, date: 'x' }).list.length === 5, 'a low score does not make the board');
  ok(B.insert(l, { score: 2000, wave: 1, date: 'x' }).rank === 0, 'a high score ranks first');
  const st = store();
  ok(B.load(st, 0).length === 0 && B.best(st, 0) === 0, 'empty board');
  let rec = B.record(st, 0, { score: 400, wave: 3, date: '2026-12-19' });
  ok(rec.rank === 0 && rec.newBest && B.best(st, 0) === 400, 'first score is a new best');
  rec = B.record(st, 0, { score: 300, wave: 2, date: '2026-12-19' });
  ok(rec.rank === 1 && !rec.newBest, 'a lower score is not');
  rec = B.record(st, 0, { score: 900, wave: 5, date: '2026-12-19' });
  ok(rec.rank === 0 && rec.newBest && rec.list.length === 3, 'a higher one is');
  rec = B.record(st, 0, { score: 900, wave: 6, date: '2026-12-20' });
  ok(rec.rank === 1 && !rec.newBest, 'matching the best is not a new best');
  for (let i = 0; i < 10; i++) B.record(st, 0, { score: 100 + i, wave: 1, date: '2026-12-19' });
  ok(B.load(st, 0).length === 5 && JSON.parse(st.m.get(B.key(0))).length === 5, 'stored board trimmed to 5');
  ok(B.load(st, 1).length === 0 && B.key(0) !== B.key(1), 'boards are per arena');
  st.m.set(B.key(2), '{not json'); ok(B.load(st, 2).length === 0, 'corrupt storage reads as empty');
  st.m.set(B.key(2), '[{"score":"x"},null,{"score":5,"wave":1,"date":"d"}]'); ok(B.load(st, 2).length === 1, 'invalid rows dropped');
  ok(/^\d{4}-\d{2}-\d{2}$/.test(V.dateStr(new Date())) && V.dateStr(new Date(2026, 11, 9)) === '2026-12-09', 'dates are YYYY-MM-DD');
  const sim = bare(); sim.sv.score = 123; sim.sv.wave = 4; ok(/^\d{4}-\d{2}-\d{2}$/.test(B.entry(sim).date) && B.entry(sim).score === 123 && B.entry(sim).wave === 4, 'entry from a run');
  const sm = V.summary(sim); ok(sm.seed === sim.sv.seed && fin(sm.score), 'summary has the seed');
}

say('== Scripted runs ==');
{
  const dist = [];
  let steps = 0, portals = 0, badPortal = 0, nan = 0, outside = 0, pickErr = 0;
  const bound = (v, lo, hi) => fin(v) && v >= lo && v <= hi;
  function audit(sim) {
    const W = C.COLS * CELL, H = C.ROWS * CELL;
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      if (![t.x, t.y, t.vx, t.vy, t.hull, t.turret].every(fin)) nan++;
      else if (!bound(t.x, 0, W) || !bound(t.y, 0, H)) outside++;
    }
    for (const s of sim.shells) { if (![s.x, s.y, s.vx, s.vy].every(fin)) nan++; else if (!bound(s.x, -4, W + 4) || !bound(s.y, -4, H + 4)) outside++; }
    for (const m of sim.mines) { if (![m.x, m.y].every(fin)) nan++; else if (!bound(m.x, 0, W) || !bound(m.y, 0, H)) outside++; }
    for (const s of sim.sv.scraps) { if (![s.x, s.y, s.v].every(fin)) nan++; else if (!bound(s.x, 0, W) || !bound(s.y, 0, H)) outside++; }
    const sv = sim.sv;
    if (![sv.score, sv.combo, sv.wave].every(fin) || sv.score < 0) nan++;
  }
  const t0 = Date.now();
  for (let arena = 0; arena < 4; arena++) {
    const waves = [];
    for (let r = 0; r < RUNS; r++) {
      const seed = 1000 + arena * 7919 + r * 104729;
      const sim = V.create(arena, seed), bot = makeBot(sim, seed), pr = S.mulberry32(seed + 99);
      let ticks = 0, openTick = {}, endedClean = true;
      try {
        while (sim.status === 'play' && ticks < 300000) {
          const sv = sim.sv;
          if (sv.phase === 'cards') { if (sv.wave >= 20) break; if (!V.pick(sim, (pr() * sv.offers.length) | 0)) pickErr++; continue; }
          S.step(sim, bot()); ticks++; steps++;
          for (const e of sim.events) {
            if (e.type === 'svPortal') {
              portals++;
              const c = { cx: Math.floor(e.x / CELL), cy: Math.floor(e.y / CELL) };
              if (sim.grid[c.cy][c.cx] !== TT.FLOOR || Math.hypot(e.x - e.px, e.y - e.py) < SV.MIN_DIST) badPortal++;
            }
          }
          if (ticks % 25 === 0) audit(sim);
        }
        audit(sim);
      } catch (err) { fail(`arena ${arena} seed ${seed}: exception ${err.stack}`); endedClean = false; }
      ok(endedClean, 'run finished');
      waves.push(sim.status === 'play' ? sim.sv.wave : sim.sv.wave);
      if (r === 0) { const again = V.create(arena, seed), b2 = makeBot(again, seed), pr2 = S.mulberry32(seed + 99); let t2 = 0; while (again.status === 'play' && t2 < ticks) { if (again.sv.phase === 'cards') { V.pick(again, (pr2() * again.sv.offers.length) | 0); continue; } S.step(again, b2()); t2++; } ok(again.sv.score === sim.sv.score && again.sv.wave === sim.sv.wave && again.tick === sim.tick, `arena ${arena}: a run replays identically from its seed (score ${sim.sv.score})`); }
    }
    waves.sort((a, b) => a - b);
    dist.push({ arena, min: waves[0], med: waves[waves.length >> 1], max: waves[waves.length - 1], all: waves.slice() });
  }
  ok(nan === 0, `no NaN/Infinity in ${steps} audited steps (${nan})`);
  ok(outside === 0, `entities stay inside the arena (${outside} outside)`);
  ok(badPortal === 0 && portals > 2000, `${portals} portals opened, ${badPortal} inside a wall/pit or closer than 5 cells to the player`);
  ok(pickErr === 0, 'every card pick accepted');
  say(`  ${4 * RUNS} runs, ${steps} ticks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  for (const d of dist) say(`  ${V.ARENAS[d.arena].id.padEnd(7)} waves reached  min ${d.min}  median ${d.med}  max ${d.max}   [${d.all.join(' ')}]`);
  const meds = dist.map((d) => d.med), all = dist.flatMap((d) => d.all), past5 = all.filter((w) => w >= 6).length / all.length;
  ok(past5 >= 0.6 && meds.every((m) => m >= 5), `a competent script usually gets past wave 5: ${(past5 * 100).toFixed(0)}% reach wave 6+ (medians ${meds})`);
  ok(all.filter((w) => w > 20).length <= all.length * 0.05, 'and rarely past wave 20');
}

console.log(failures ? `SURVIVAL FAILED (${failures} failures, ${checks} checks)` : `SURVIVAL PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
