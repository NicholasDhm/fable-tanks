import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({ console, Math });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'form_lumen']) {
  vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
}
const RY = ctx.RY, S = RY.Sim, C = RY.CFG;
let failures = 0;
const fail = (m) => { failures++; console.log('  FAIL: ' + m); };
const ok = (c, m) => { if (!c) fail(m); };

function validate(i) {
  const lv = RY.LEVELS[i];
  ok(lv.rows.length === 16, 'rows != 16');
  for (const r of lv.rows) ok(r.length === 26, 'row width != 26: ' + r);
  for (let x = 0; x < 26; x++) ok(lv.rows[0][x] === '#' && lv.rows[15][x] === '#', 'top/bottom border open');
  for (let y = 0; y < 16; y++) ok(lv.rows[y][0] === '#' && lv.rows[y][25] === '#', 'side border open');
  const joined = lv.rows.join('');
  ok((joined.match(/P/g) || []).length === 1, 'player spawn count != 1');
  const p = RY.parseLevel(i);
  ok(p.enemies.length >= 1, 'no enemies');
  ok(p.enemies.length <= 10, 'more than 10 enemies');
  const seen = new Set(), q = [[p.player.cx, p.player.cy]];
  seen.add(p.player.cy * 26 + p.player.cx);
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= 26 || ny >= 16) continue;
      const t = p.grid[ny][nx];
      if (t === 1 || t === 3 || seen.has(ny * 26 + nx)) continue;
      seen.add(ny * 26 + nx); q.push([nx, ny]);
    }
  }
  for (const e of p.enemies) {
    ok(p.grid[e.cy][e.cx] === 0, `enemy ${e.type} spawn not on floor`);
    ok(seen.has(e.cy * 26 + e.cx), `enemy ${e.type} at ${e.cx},${e.cy} unreachable`);
  }
  ok(p.grid[p.player.cy][p.player.cx] === 0, 'player spawn not floor');
  return p;
}

function checkInvariants(sim, label) {
  const fin = Number.isFinite;
  for (const t of sim.tanks) {
    if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret)) throw new Error(`${label}: non-finite tank ${t.type}`);
    if (t.alive && (t.x < 0 || t.y < 0 || t.x > sim.W || t.y > sim.H)) throw new Error(`${label}: tank ${t.type} outside arena`);
    if (t.alive) {
      const n = S.liveShells(sim, t), m = S.liveMines(sim, t);
      if (n > t.def.maxShells) throw new Error(`${label}: ${t.type} has ${n} shells > ${t.def.maxShells}`);
      if (m > (t.def.maxMines || 0)) throw new Error(`${label}: ${t.type} has ${m} mines`);
    }
  }
  for (const s of sim.shells) if (!fin(s.x) || !fin(s.y) || !fin(s.vx) || !fin(s.vy)) throw new Error(`${label}: non-finite shell`);
  for (const m of sim.mines) if (!fin(m.x) || !fin(m.y)) throw new Error(`${label}: non-finite mine`);
  for (const m of sim.mortars) if (!fin(m.tx) || !fin(m.ty)) throw new Error(`${label}: non-finite mortar`);
  const p = sim.player;
  if (S.liveShells(sim, p) > 5) throw new Error(`${label}: player shells > 5`);
  if (S.liveMines(sim, p) > 2) throw new Error(`${label}: player mines > 2`);
}

function randomScript(sim, rng, st) {
  const p = sim.player;
  if (sim.tick % 40 === 0) { st.mx = Math.floor(rng() * 3) - 1; st.my = Math.floor(rng() * 3) - 1; }
  let near = null, nd = 1e9;
  for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
  const inp = { mx: st.mx || 0, my: st.my || 0, fire: sim.tick % 18 === 0, mine: sim.tick % 240 === 0 };
  if (near) { inp.ax = near.x; inp.ay = near.y; }
  return inp;
}

function smartScript(sim, st) {
  const p = sim.player;
  let near = null, nd = 1e9;
  for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
  const inp = { mx: 0, my: 0, fire: false };
  if (!near) return inp;
  inp.ax = near.x; inp.ay = near.y;
  const ang = Math.atan2(near.y - p.y, near.x - p.x);
  const r = S.rayCast(sim, p, ang, 1);
  if (r.hit === near) { inp.fire = true; if (nd < 200) { inp.mx = -Math.cos(ang); inp.my = -Math.sin(ang); } return inp; }
  if (!st.path || sim.tick % 12 === 0) st.path = RY.AI.astar(sim, Math.floor(p.x / 40), Math.floor(p.y / 40), Math.floor(near.x / 40), Math.floor(near.y / 40));
  while (st.path.length && Math.hypot(st.path[0].x - p.x, st.path[0].y - p.y) < 10) st.path.shift();
  if (st.path.length) { inp.mx = st.path[0].x - p.x; inp.my = st.path[0].y - p.y; }
  return inp;
}

console.log('== mission validation + 90s random-script simulation ==');
for (let i = 0; i < RY.LEVELS.length; i++) {
  const before = failures;
  const label = `M${String(i + 1).padStart(2, '0')}`;
  const p = validate(i);
  const sim = S.create(i, { seed: 1000 + i });
  const rng = S.mulberry32(77 + i), st = {};
  let evCount = 0;
  const t0 = Date.now();
  try {
    let tail = 0;
    for (let k = 0; k < 90 * 60; k++) {
      S.step(sim, randomScript(sim, rng, st));
      evCount += sim.events.length;
      checkInvariants(sim, label);
      if (sim.status !== 'play' && ++tail > 300) break;
    }
  } catch (e) { fail(`${label} exception: ${e.stack || e}`); }
  ok(['play', 'won', 'lost'].includes(sim.status), 'bad status');
  const left = sim.tanks.filter((t) => t.team === 'e' && t.alive).length;
  console.log(`${label} ${RY.LEVELS[i].name.padEnd(22)} hostiles=${p.enemies.length} status=${sim.status.padEnd(4)} tick=${sim.tick} left=${left} kills=${JSON.stringify(sim.kills)} events=${evCount} ${Date.now() - t0}ms ${failures === before ? 'ok' : 'FAIL'}`);
}

console.log('== invulnerable scripted player clears missions 1-3 ==');
for (let i = 0; i < 3; i++) {
  const sim = S.create(i, { seed: 5 + i, invulnerable: true }), st = {};
  try {
    for (let k = 0; k < 90 * 60 && sim.status === 'play'; k++) { S.step(sim, smartScript(sim, st)); checkInvariants(sim, 'clear' + i); }
  } catch (e) { fail('clear test exception ' + (e.stack || e)); }
  ok(sim.status === 'won', `mission ${i + 1} not cleared (status=${sim.status}, left=${sim.tanks.filter((t) => t.team === 'e' && t.alive).length})`);
  console.log(`mission ${i + 1}: status=${sim.status} at tick ${sim.tick}`);
}

function bare(i) {
  const sim = S.create(i, { seed: 1 });
  sim.tanks.length = 1; sim.shells = []; sim.mines = [];
  sim.player.x = 100; sim.player.y = 100;
  return sim;
}

console.log('== Bulwark shield ==');
{
  const sim = bare(0);
  const b = S.addTank(sim, 'bulwark', 500, 300, 'e'); b.frozen = true; b.turret = 0;
  S.spawnShell(sim, { x: 560, y: 300, ang: Math.PI, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' });
  let deflected = false;
  for (let k = 0; k < 30; k++) { S.step(sim, {}); if (sim.events.some((e) => e.type === 'deflect')) deflected = true; }
  ok(deflected, 'frontal shell not deflected');
  ok(b.alive, 'Bulwark died to a frontal shot');
  const sim2 = bare(0);
  const b2 = S.addTank(sim2, 'bulwark', 500, 300, 'e'); b2.frozen = true; b2.turret = 0;
  S.spawnShell(sim2, { x: 440, y: 300, ang: 0, speed: 4.8, ric: 1, owner: sim2.player.id, team: 'p' });
  for (let k = 0; k < 30; k++) S.step(sim2, {});
  ok(!b2.alive, 'rear shot did not kill Bulwark');
  const sim3 = bare(0);
  const b3 = S.addTank(sim3, 'bulwark', 500, 300, 'e'); b3.frozen = true; b3.turret = 0;
  sim3.mines.push({ id: 99, x: 520, y: 300, owner: sim3.player.id, team: 'p', age: 70, alive: true, nextBeep: 9999 });
  for (let k = 0; k < 5; k++) S.step(sim3, {});
  ok(!b3.alive, 'mine did not kill Bulwark');
  console.log(`frontal deflected=${deflected} alive=${b.alive}; rear kill=${!b2.alive}; mine kill=${!b3.alive}`);
}

console.log('== Splitter ==');
{
  const sim = bare(0);
  const x = S.addTank(sim, 'splitter', 500, 300, 'e'); x.frozen = true;
  S.addTank(sim, 'sentry', 900, 500, 'e').frozen = true;
  S.spawnShell(sim, { x: 440, y: 300, ang: 0, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' });
  for (let k = 0; k < 30; k++) S.step(sim, {});
  const mites = sim.tanks.filter((t) => t.type === 'mite' && t.alive);
  ok(!x.alive, 'Splitter survived');
  ok(mites.length === 2, 'expected 2 mites, got ' + mites.length);
  ok(mites.every((m) => m.r < x.r), 'mites not smaller');
  console.log(`splitter dead=${!x.alive} mites=${mites.length}`);
}

console.log('== Mechanics ==');
{
  const sim = bare(0);
  sim.player.y = 560;
  S.addTank(sim, 'sentry', 900, 500, 'e').frozen = true;
  S.spawnShell(sim, { x: 300, y: 100, ang: 0, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' });
  let ric = 0, die = 0;
  for (let k = 0; k < 400; k++) { S.step(sim, {}); for (const e of sim.events) { if (e.type === 'ricochet') ric++; if (e.type === 'shellDie') die++; } }
  ok(ric === 1 && die === 1, `shell ricochet/die counts ${ric}/${die}`);
  const s2 = bare(0);
  S.addTank(s2, 'sentry', 900, 500, 'e').frozen = true;
  S.spawnShell(s2, { x: 300, y: 300, ang: 0, speed: 4, ric: 0, owner: s2.player.id, team: 'p' });
  S.spawnShell(s2, { x: 380, y: 300, ang: Math.PI, speed: 4, ric: 0, owner: s2.player.id, team: 'p' });
  let cancel = false;
  for (let k = 0; k < 30; k++) { S.step(s2, {}); if (s2.events.some((e) => e.type === 'cancel')) cancel = true; }
  ok(cancel && s2.shells.length === 0, 'shell-vs-shell cancel failed');
  const s3 = bare(3);
  const g = s3.grid;
  let bx = -1, by = -1;
  for (let y = 0; y < 16 && bx < 0; y++) for (let x = 0; x < 26; x++) if (g[y][x] === 2) { bx = x; by = y; break; }
  S.addTank(s3, 'sentry', 900, 500, 'e').frozen = true;
  s3.mines.push({ id: 98, x: (bx + 0.5) * 40, y: (by + 0.5) * 40, owner: s3.player.id, team: 'p', age: 540, alive: true, nextBeep: 9999 });
  S.step(s3, {});
  ok(s3.grid[by][bx] === 0, 'mine did not remove breakable wall');
  const s4 = bare(0);
  S.addTank(s4, 'sentry', 900, 500, 'e').frozen = true;
  s4.player.x = 300; s4.player.y = 300;
  S.spawnShell(s4, { x: 600, y: 300, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
  let dead = false;
  for (let k = 0; k < 150; k++) S.step(s4, { mx: 0, my: 0 });
  dead = !s4.player.alive;
  ok(dead && s4.status === 'lost', 'player not killed by shell / lost not detected');
  console.log(`ricochets=${ric} die=${die} cancel=${cancel} breakableRemoved=${s3.grid[by][bx] === 0} playerKilled=${dead}`);
}


// ---------- Director's Cut ----------
function dbare() {
  const sim = S.create(0, { seed: 3, mode: 'director' });
  sim.tanks.length = 1; sim.shells = []; sim.mines = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
  sim.player.x = 200; sim.player.y = 300;
  S.addTank(sim, 'sentry', 1000, 600, 'e').frozen = true;
  return sim;
}
const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const dummy = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; return t; };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
function unfold(sim) {
  S.step(sim, { formKey: 'colossus' });
  for (let k = 0; k < 100 && !S.active(sim, sim.player); k++) S.step(sim, {});
  ok(S.active(sim, sim.player), 'Colossus never became active');
}
const floorAt = (sim, p) => sim.grid[Math.floor(p.y / 40)][Math.floor(p.x / 40)] === 0;
const DCOUT = [];
const say = (m) => { DCOUT.push(m); console.log(m); };

console.log("== Director's Cut ==");
{
  const sim = dbare(), p = sim.player;
  const speedTank = (() => { const q = dbare(); run(q, 5, { mx: 1, my: 0 }); const x0 = q.player.x; run(q, 20, { mx: 1, my: 0 }); return q.player.x - x0; })();
  S.spawnShell(sim, { x: 700, y: 500, ang: 0, speed: 3, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 260, y: 300, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  S.spawnShell(sim, { x: 900, y: 120, ang: 0, speed: 0.2, ric: 0, owner: 99, team: 'e' });
  const rBefore = p.r;
  S.step(sim, { formKey: 'colossus' });
  ok(p.form === 'colossus' && p.xfT > 0, 'F did not start the transform');
  const x0 = sim.shells[0].x;
  run(sim, 20);
  const moved = sim.shells[0].x - x0;
  ok(moved >= 12 && moved <= 24, `slow motion off: shell moved ${moved.toFixed(1)} in 20 ticks (expected ~18)`);
  const hp = p.hp, armor = p.armor;
  S.damageTank(sim, p, 5);
  ok(p.alive && p.hp === hp && p.armor === armor, 'player not invulnerable during the unfold');
  for (let k = 0; k < 100 && !S.active(sim, p); k++) S.step(sim, {});
  ok(S.active(sim, p), 'unfold never completed');
  ok(sim.shells.every((s) => Math.hypot(s.x - p.x, s.y - p.y) > 120), 'shell inside the shock ring survived');
  ok(sim.shells.some((s) => s.x > 800), 'far shell wrongly removed');
  ok(p.r === rBefore && p.armor === 3, 'collision radius changed or armour != 3');
  run(sim, 5, { mx: 1, my: 0 }); const x1 = p.x; run(sim, 20, { mx: 1, my: 0 });
  const ratio = (p.x - x1) / speedTank;
  ok(ratio > 1.25 && ratio < 1.45, `Colossus speed ratio ${ratio.toFixed(2)}`);
  S.step(sim, { formKey: 'colossus' });
  ok(p.form === 'tank', 'F did not fold back');
  let n = 0; while (p.xfT > 0 && n < 100) { S.step(sim, {}); n++; }
  ok(p.xfT === 0 && n < 40, `fold back took ${n} ticks`);
  say(`transform: form toggles, invulnerable=${p.hp === hp}, slow-mo moved ${moved.toFixed(1)}px/20 ticks (full speed ${(3 * 20).toFixed(0)}), ring cleared near shell, speed ratio ${ratio.toFixed(2)}, fold back ${n} ticks`);
}
{
  const sim = dbare(), p = sim.player; unfold(sim);
  sim.grid[7][12] = 1; sim.grid[8][12] = 2;
  const e1 = dummy(sim, 'sentry', 540, 300);
  S.spawnShell(sim, { x: 480, y: 320, ang: 0, speed: 0.1, ric: 0, owner: 99, team: 'e' });
  sim.mines.push({ id: 99, x: 470, y: 300, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 9999 });
  S.step(sim, { fire: true, ax: 500, ay: 300 });
  ok(evs(sim, 'superMissile').length === 1, 'no superMissile event');
  ok(!e1.alive, 'missile did not kill the tank behind the wall on the click tick');
  ok(sim.grid[8][12] === 0 && sim.grid[7][12] === 1, 'breakable wall not removed (or solid wall removed)');
  ok(sim.mines.length === 0 && evs(sim, 'explosion').length > 0, 'mine not detonated');
  ok(sim.shells.length === 0, 'shell not deleted');
  ok(p.alive && p.armor === 3, 'missile hurt the player');
  const e2 = dummy(sim, 'sentry', 540, 300);
  let early = false;
  for (let k = 0; k < 58; k++) { S.step(sim, { fire: true, ax: 500, ay: 300 }); if (!e2.alive) early = true; }
  ok(!early, 'second click inside 1 s did something');
  run(sim, 4, { fire: true, ax: 500, ay: 300 });
  ok(!e2.alive, 'missile did not recharge after 1 s');
  const s2 = dbare(), p2 = s2.player; unfold(s2);
  s2.mines.push({ id: 98, x: p2.x, y: p2.y, owner: 99, team: 'e', age: 70, alive: true, nextBeep: 9999 });
  S.step(s2, { fire: true, ax: p2.x, ay: p2.y });
  ok(p2.alive && p2.armor === 3 && s2.mines.length === 0, 'self-targeted missile hurt the Colossus');
  const s3 = dbare(); unfold(s3);
  const w = dummy(s3, 'warden', 500, 300);
  S.step(s3, { fire: true, ax: 500, ay: 300 });
  ok(w.alive && w.hp === 1, 'Warden should lose 2 hit points, hp=' + w.hp);
  say(`missile: killed behind wall=${!e1.alive}, breakable removed=${sim.grid[8][12] === 0}, cooldown held 58 ticks=${!early}, recharged=${!e2.alive}, self safe=${p2.alive && p2.armor === 3}, warden hp=${w.hp}`);
}
{
  const A1 = dbare(), p = A1.player; unfold(A1);
  A1.grid[7][6] = 1; A1.grid[7][7] = 1; A1.grid[7][8] = 3; A1.grid[7][10] = 2;
  const e = dummy(A1, 'sentry', 370, 330);
  S.step(A1, { space: true, mx: 1, my: 0 });
  ok(!!p.jump, 'jump did not start');
  let inWall = false, inPit = false, maxZ = 0, startedX = p.x;
  S.spawnShell(A1, { x: 200, y: 300, ang: 0, speed: 0.1, ric: 0, owner: 99, team: 'e' });
  for (let k = 0; k < 60 && p.jump; k++) {
    S.step(A1, {});
    const cx = Math.floor(p.x / 40);
    if (p.jump && A1.grid[7][cx] === 1) inWall = true;
    if (p.jump && A1.grid[7][cx] === 3) inPit = true;
    maxZ = Math.max(maxZ, p.z);
    if (p.jump && p.jump.t === 20) S.spawnShell(A1, { x: p.x - 5, y: p.y, ang: 0, speed: 1, ric: 0, owner: 99, team: 'e' });
  }
  ok(!p.jump && p.alive && p.armor === 3, 'jump did not end cleanly / player was hit while airborne');
  ok(inWall && inPit && maxZ > 30, `jump did not cross wall (${inWall}) and pit (${inPit}), maxZ=${maxZ.toFixed(0)}`);
  ok(Math.abs(p.x - (startedX + 160)) < 14 && floorAt(A1, p), `landed at ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
  ok(!e.alive && A1.grid[7][10] === 0, 'landing shockwave missed the tank / breakable wall');
  const B = dbare(); unfold(B); B.grid[7][9] = 1;
  S.step(B, { space: true, mx: 1, my: 0 }); run(B, 50);
  ok(!B.player.jump && floorAt(B, B.player) && Math.hypot(B.player.x - 360, B.player.y - 300) < 60, `wall landing resolved to ${B.player.x.toFixed(0)},${B.player.y.toFixed(0)}`);
  const C2 = dbare(); unfold(C2); const cx0 = C2.player.x, cy0 = C2.player.y;
  S.step(C2, { space: true }); let zUp = 0; for (let k = 0; k < 60; k++) { S.step(C2, {}); zUp = Math.max(zUp, C2.player.z); }
  ok(zUp > 30 && Math.hypot(C2.player.x - cx0, C2.player.y - cy0) < 1, 'standing jump should go straight up and land in place');
  say(`jump: crossed wall=${inWall} pit=${inPit} maxZ=${maxZ.toFixed(0)} landed x=${p.x.toFixed(0)} (start ${startedX.toFixed(0)}), shell-immune=${p.armor === 3}, shockwave killed tank=${!e.alive}, wall-landing resolved to ${B.player.x.toFixed(0)},${B.player.y.toFixed(0)} floor=${floorAt(B, B.player)}, standing jump z=${zUp.toFixed(0)}`);
}
{
  const sim = dbare(), p = sim.player; unfold(sim);
  S.step(sim, { secondary: true, ax: 700, ay: 500 });
  ok(p.x === 700 && p.y === 500 && evs(sim, 'teleport').length === 1, `teleport landed at ${p.x},${p.y}`);
  S.step(sim, { secondary: true, ax: 300, ay: 300 });
  ok(p.x === 700, 'second teleport inside the cooldown worked');
  run(sim, 30);
  sim.grid[5][20] = 1;
  S.step(sim, { secondary: true, ax: 820, ay: 220 });
  ok(floorAt(sim, p) && Math.hypot(p.x - 820, p.y - 220) < 45 && !(p.x === 700), `blocked teleport landed ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
  run(sim, 30);
  S.step(sim, { secondary: true, ax: -50, ay: -50 });
  ok(floorAt(sim, p) && p.x > 40 && p.y > 40, 'out-of-arena teleport not resolved');
  say(`teleport: exact landing 700,500; cooldown blocked 2nd; blocked target resolved to floor; out-of-arena resolved to ${p.x.toFixed(0)},${p.y.toFixed(0)}`);
}
{
  const A1 = dbare(), p = A1.player; unfold(A1);
  A1.grid[7][12] = 1; A1.grid[7][7] = 3; A1.grid[7][8] = 3;
  const bystander = dummy(A1, 'sentry', 330, 325);
  S.step(A1, { shift: true, ax: 600, ay: 300 });
  ok(!!p.grap, 'grapple did not fire');
  let overPit = false, ticks = 0, hist = [];
  while (p.grap && ticks < 150) { S.step(A1, {}); ticks++; if (p.grap && p.grap.state === 'reel') { hist.push(p.grap.state); const cx = Math.floor(p.x / 40); if (A1.grid[7][cx] === 3) overPit = true; } }
  ok(!p.grap && p.alive && p.armor === 3, 'grapple did not finish');
  ok(p.x > 430 && p.x < 480 && floorAt(A1, p), `wall grapple ended at ${p.x.toFixed(0)}`);
  ok(overPit, 'reel did not fly over the pit');
  ok(!bystander.alive, 'tank touched during the reel survived');
  const B = dbare(); unfold(B);
  const tgt = dummy(B, 'sentry', 440, 300);
  S.step(B, { shift: true, ax: 600, ay: 300 });
  let t2 = 0; while (B.player.grap && t2 < 150) { S.step(B, {}); t2++; }
  ok(!tgt.alive && B.player.alive && B.player.x < 440 && floorAt(B, B.player), 'enemy anchor not destroyed');
  const M = dbare(); unfold(M); M.player.y = 100;
  const sx = M.player.x, sy = M.player.y;
  S.step(M, { shift: true, ax: 900, ay: 100 });
  let sawMiss = false, t3 = 0; while (M.player.grap && t3 < 150) { S.step(M, {}); t3++; if (evs(M, 'grappleMiss').length) sawMiss = true; }
  ok(sawMiss && !M.player.grap && M.player.x === sx && M.player.y === sy && M.player.cdGrap > 0 === (M.player.cdGrap > 0), 'grapple miss did not retract in place');
  say(`grapple: wall anchor ended x=${p.x.toFixed(0)} over pit=${overPit} bystander crushed=${!bystander.alive}; enemy anchor killed=${!tgt.alive}; miss retracted in ${t3} ticks, position unchanged=${M.player.x === sx}`);
}
{
  const sim = dbare(), p = sim.player; unfold(sim);
  const hit = () => { S.spawnShell(sim, { x: p.x + 30, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' }); run(sim, 14); };
  hit(); const a1 = p.armor;
  hit(); const a1b = p.armor;
  run(sim, 40); hit(); const a2 = p.armor;
  ok(a1 === 2 && a1b === 2 && a2 === 1 && p.alive, `pips: ${a1}, ${a1b} (inside 0.6 s), ${a2}`);
  run(sim, 40); hit();
  ok(!p.alive && sim.status === 'lost', 'third hit did not destroy');
  const R2 = dbare(); unfold(R2); R2.player.armor = 1; R2.player.armorT = 0;
  run(R2, 239); const r1 = R2.player.armor; run(R2, 2); const r2 = R2.player.armor; run(R2, 240); const r3 = R2.player.armor;
  ok(r1 === 1 && r2 === 2 && r3 === 3, `regen ${r1},${r2},${r3}`);
  say(`armour: pips after hits ${a1}, ${a1b} (iframes), ${a2}, third destroys=${!p.alive}; regen ${r1} -> ${r2} -> ${r3} at 4 s steps`);
}
{
  const sim = S.create(0, { seed: 3 }); sim.tanks.length = 1; sim.shells = [];
  const p = sim.player; const x0 = p.x, y0 = p.y;
  ok(sim.mode === 'campaign', 'default mode not campaign');
  const all = []; run(sim, 40, { formKey: 'colossus', space: true, secondary: true, shift: true, ax: 700, ay: 500 });
  const d = dbare(); d.mode = 'director';
  for (let k = 0; k < 40; k++) { S.step(sim, { formKey: 'colossus', space: true, secondary: true, shift: true, ax: 700, ay: 500 }); all.push(...sim.events.map((e) => e.type)); }
  ok(p.form === 'tank' && p.xfT === 0 && !p.jump && !p.grap && p.x === x0 && p.y === y0, 'abilities worked in Campaign');
  ok(!all.some((t) => ['transform', 'jump', 'teleport', 'grappleFire', 'superMissile'].includes(t)), 'Campaign emitted ability events');
  const dd = dbare(), q = dd.player;
  run(dd, 5, { space: true, secondary: true, shift: true, ax: 700, ay: 500 });
  ok(q.x === 200 && q.y === 300 && !q.jump && !q.grap, 'abilities worked in tank form');
  S.step(dd, { fire: true, ax: 700, ay: 300 });
  ok(dd.shells.length === 1 && evs(dd, 'fire').length === 1, 'tank form in Director\'s Cut does not fire shells');
  say('campaign: xf/jump/teleport/grapple ignored (form=tank, position unchanged, no ability events); Director tank form fires normal shells');
}

console.log("== Director's Cut: scripted OP player, 90 simulated seconds per mission ==");
const MISSION_LINES = [];
let cleared = 0;
const notCleared = [];
for (let i = 0; i < RY.LEVELS.length; i++) {
  const before = failures, label = `M${String(i + 1).padStart(2, '0')}`;
  const sim = S.create(i, { seed: 2000 + i, mode: 'director' }), rng = S.mulberry32(500 + i), p = sim.player;
  let st = { mx: 0, my: 0 }, aimT = 0, aim = { x: 520, y: 320 }, floorBad = 0, evCount = 0, tail = 0;
  const used = {};
  const t0 = Date.now();
  try {
    for (let k = 0; k < 90 * 60; k++) {
      if (k % 40 === 0) { st.mx = Math.floor(rng() * 3) - 1; st.my = Math.floor(rng() * 3) - 1; }
      if (--aimT <= 0) {
        aimT = 20 + ((rng() * 40) | 0);
        let near = null, nd = 1e9;
        for (const t of sim.tanks) if (t.team === 'e' && t.alive) { const d = Math.hypot(t.x - p.x, t.y - p.y); if (d < nd) { nd = d; near = t; } }
        aim = near && rng() < 0.7 ? { x: near.x, y: near.y } : { x: rng() * sim.W, y: rng() * sim.H };
      }
      const inp = { mx: st.mx, my: st.my, ax: aim.x, ay: aim.y, fire: true, mine: rng() < 0.01, formKey: k === 5 || rng() < 0.002 ? 'colossus' : null, space: rng() < 0.03, secondary: rng() < 0.03, shift: rng() < 0.03 };
      S.step(sim, inp);
      for (const e of sim.events) { evCount++; used[e.type] = (used[e.type] || 0) + 1; }
      checkInvariants(sim, label);
      const fin = Number.isFinite;
      if (!fin(p.z) || !fin(p.vx) || !fin(p.vy) || !fin(p.xf) || !fin(p.armor)) throw new Error(`${label}: non-finite player state`);
      if (p.alive && !p.jump && !(p.grap && p.grap.state === 'reel')) {
        const cx = Math.floor(p.x / 40), cy = Math.floor(p.y / 40);
        if (cx < 1 || cy < 1 || cx > 24 || cy > 14 || sim.grid[cy][cx] !== 0) floorBad++;
      }
      if (sim.status !== 'play' && ++tail > 120) break;
    }
  } catch (e) { fail(`${label} exception: ${e.stack || e}`); }
  ok(floorBad === 0, `${label}: player off free floor on ${floorBad} steps`);
  const left = sim.tanks.filter((t) => t.team === 'e' && t.alive).length;
  if (sim.status === 'won') cleared++; else notCleared.push(`${label} (${sim.status}, ${left} left)`);
  const line = `${label} ${RY.LEVELS[i].name.padEnd(22)} status=${sim.status.padEnd(4)} tick=${String(sim.tick).padStart(4)} left=${left} armor=${p.armor} events=${evCount} missiles=${used.superMissile || 0} jumps=${used.jump || 0} teleports=${used.teleport || 0} grapples=${used.grappleAttach || 0} offFloor=${floorBad} ${Date.now() - t0}ms ${failures === before ? 'ok' : 'FAIL'}`;
  MISSION_LINES.push(line); console.log(line);
}
console.log(`Director's Cut scripted player cleared ${cleared} / ${RY.LEVELS.length}` + (notCleared.length ? `; not cleared: ${notCleared.join(', ')}` : ''));
ok(cleared >= Math.floor(RY.LEVELS.length * 0.7), `scripted OP player cleared only ${cleared} / ${RY.LEVELS.length}`);

console.log(failures ? `\nSMOKE FAILED (${failures} failures)` : '\nSMOKE PASSED');
process.exit(failures ? 1 : 0);
