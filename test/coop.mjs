import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// virtual clock for timers used by the session layer (link close after 'bye')
const vt = { now: 0, timers: [] };
const ctx = vm.createContext({ console, Math, JSON, Date, setTimeout: (fn, ms) => { vt.timers.push({ at: vt.now + (ms || 0), fn }); return vt.timers.length; } });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'net', 'coop']) vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
const RY = ctx.RY, S = RY.Sim, C = RY.CFG, N = RY.Net, CN = RY.CoopNet, CELL = C.CELL;
let failures = 0;
const ok = (c, m) => { if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const fin = Number.isFinite;
function runTimers() { vt.timers.sort((a, b) => a.at - b.at); while (vt.timers.length && vt.timers[0].at <= vt.now) vt.timers.shift().fn(); }

// ---------- two-player simulation ----------
console.log('== P2 spawn on all missions ==');
{
  const offs = {};
  let bad = 0;
  for (let i = 0; i < RY.LEVELS.length; i++) {
    const lv = RY.parseLevel(i), sim = S.create(i, { players: 2, seed: 9 }), [p1, p2] = sim.players;
    const cx = Math.floor(p2.x / CELL), cy = Math.floor(p2.y / CELL), P = lv.player;
    const seen = new Set([P.cy * 26 + P.cx]), q = [[P.cx, P.cy]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (lv.grid[ny][nx] !== 0 || seen.has(ny * 26 + nx)) continue; seen.add(ny * 26 + nx); q.push([nx, ny]); } }
    const x0 = p2.x, y0 = p2.y; S.resolveWalls(sim, p2);
    const good = ok(sim.players.length === 2 && sim.player === p1 && sim.tanks[1] === p2 && p2.team === 'p' && p2.def === RY.TANKS.player2, `M${i + 1}: P2 not set up`)
      & ok(cx > 0 && cy > 0 && cx < 25 && cy < 15 && lv.grid[cy][cx] === 0, `M${i + 1}: P2 not on interior floor`)
      & ok(!(cx === P.cx && cy === P.cy) && !lv.enemies.some((e) => e.cx === cx && e.cy === cy), `M${i + 1}: P2 on another spawn`)
      & ok(seen.has(cy * 26 + cx), `M${i + 1}: P2 cell unreachable from P1`)
      & ok(Math.max(Math.abs(cx - P.cx), Math.abs(cy - P.cy)) <= 2, `M${i + 1}: P2 not beside P1 (${cx - P.cx},${cy - P.cy})`)
      & ok(p2.x === x0 && p2.y === y0, `M${i + 1}: P2 overlaps a wall`)
      & ok(sim.tanks.every((t) => t === p2 || Math.hypot(t.x - p2.x, t.y - p2.y) >= t.r + p2.r), `M${i + 1}: P2 overlaps a tank`);
    if (!good) bad++;
    const k = `${cx - P.cx},${cy - P.cy}`; offs[k] = (offs[k] || 0) + 1;
  }
  console.log(`${RY.LEVELS.length} missions checked, bad=${bad}; offsets from P1 spawn: ${JSON.stringify(offs)}`);
}

function arena(players) {
  const sim = S.create(0, { players, seed: 4 });
  sim.tanks.length = players; sim.shells = []; sim.mines = [];
  for (let y = 1; y < 15; y++) for (let x = 1; x < 25; x++) sim.grid[y][x] = 0;
  return sim;
}
const frozen = (sim, type, x, y) => { const t = S.addTank(sim, type, x, y, 'e'); t.frozen = true; return t; };

console.log('== AI targets the nearest living player ==');
{
  const sim = arena(2), [p1, p2] = sim.players;
  p1.x = 120; p1.y = 300; p2.x = 820; p2.y = 300;
  const e = S.addTank(sim, 'drifter', 600, 300, 'e'); e.grace = 0;
  const aimAt = (p) => Math.atan2(p.y - e.y, p.x - e.x);
  let cmd = RY.AI.think(sim, e);
  for (let k = 0; k < 6; k++) cmd = RY.AI.think(sim, e);
  ok(RY.AI.target(sim, e) === p2, 'target is not the nearer P2');
  ok(Math.abs(S.wrap(cmd.aim - aimAt(p2))) < 0.05, `aim ${cmd.aim.toFixed(2)} not toward P2 ${aimAt(p2).toFixed(2)}`);
  p2.alive = false;
  cmd = RY.AI.think(sim, e);
  ok(RY.AI.target(sim, e) === p1 && Math.abs(S.wrap(cmd.aim - aimAt(p1))) < 0.05, 'after P2 died the aim did not switch to P1 on the next think');
  p2.alive = true; p2.x = 560; p2.y = 200; p1.x = 560; p1.y = 420;
  ok(RY.AI.target(sim, e) === p2, 'tie-near target wrong');
  const s1 = arena(1);
  const e1 = S.addTank(s1, 'drifter', 600, 300, 'e');
  ok(RY.AI.target(s1, e1) === s1.player, 'single-player target is not sim.player');
  // line of fire: the partner is a valid target, an ally in the way is not
  const s2 = arena(2), [q1, q2] = s2.players;
  q1.x = 100; q1.y = 500; q2.x = 800; q2.y = 300;
  const sh = frozen(s2, 'twin', 600, 300);
  const okP2 = RY.AI.shotOk(s2, sh, 0, 20, q2);
  const ally = frozen(s2, 'sentry', 700, 300);
  const blocked = RY.AI.shotOk(s2, sh, 0, 20, q2);
  ok(okP2 && !blocked, `shotOk partner=${okP2} through-ally=${blocked}`);
  ally.alive = false;
  q2.y = 302;
  ok(RY.AI.shotOk(s2, sh, 0, 20, q1) === true, 'a shot that hits the non-target player should still count as valid');
  // dodge: enemies dodge shells from either player
  const s3 = arena(2);
  s3.players[0].x = 100; s3.players[0].y = 100; s3.players[1].x = 300; s3.players[1].y = 600;
  const dg = S.addTank(s3, 'warden', 500, 300, 'e'); dg.grace = 0;
  S.spawnShell(s3, { x: 500, y: 520, ang: -Math.PI / 2, speed: 4.8, ric: 1, owner: s3.players[1].id, team: 'p' });
  let moved = 0;
  for (let k = 0; k < 40 && dg.alive; k++) { S.step(s3, {}, {}); moved = Math.max(moved, Math.abs(dg.x - 500)); }
  ok(dg.alive && moved > 8, `Warden did not dodge P2's shell (alive=${dg.alive}, moved ${moved.toFixed(1)})`);
  console.log(`target nearest=P2, switch to P1 after P2 dies, shotOk partner=${okP2} through ally=${blocked}, warden dodged P2 shell by ${moved.toFixed(1)}px`);
}

console.log('== friendly fire, one player down, both down ==');
{
  const sim = arena(2), [p1, p2] = sim.players;
  frozen(sim, 'sentry', 980, 560);
  p1.x = 300; p1.y = 300; p2.x = 420; p2.y = 300;
  let ev = null;
  for (let k = 0; k < 40 && p2.alive; k++) { S.step(sim, { fire: k === 0, ax: 600, ay: 300 }, {}); ev = ev || sim.events.find((e) => e.type === 'tankDestroyed'); }
  ok(!p2.alive && ev && ev.team === 'p' && ev.by === p1.id, "P1's shell did not destroy P2");
  ok(sim.status === 'play', 'mission ended with P1 still alive: ' + sim.status);
  for (let k = 0; k < 60; k++) S.step(sim, { mx: 1, my: 0 }, {});
  ok(sim.status === 'play' && p1.alive, 'mission did not continue with one player');
  const s2 = arena(2), [a, b] = s2.players;
  frozen(s2, 'sentry', 980, 560);
  a.x = 330; a.y = 440; b.x = 330; b.y = 400;
  S.step(s2, {}, { mine: true });
  b.x = 700;
  ok(s2.mines.length === 1 && s2.mines[0].owner === b.id, 'P2 mine not laid');
  for (let k = 0; k < 90; k++) S.step(s2, {}, {});
  ok(s2.mines.length === 1, "P1 standing near P2's mine triggered it (same team should not trigger)");
  s2.mines[0].age = C.MINE.fuse - 1;
  S.step(s2, {}, {});
  ok(!a.alive && b.alive && s2.status === 'play', "P2's mine did not destroy P1");
  b.x = 330; b.y = 400; s2.mines.push({ id: 999, x: 330, y: 400, owner: b.id, team: 'p', age: C.MINE.fuse - 1, alive: true, nextBeep: 1e9 });
  S.step(s2, {}, {});
  ok(!b.alive && s2.status === 'lost', 'both down did not lose the mission: ' + s2.status);
  console.log(`P1 shell killed P2 (by=${ev && ev.by}); mission continued; P2 mine killed P1; both down -> ${s2.status}`);
}

console.log('== per-player caps ==');
{
  const sim = arena(2), [p1, p2] = sim.players;
  frozen(sim, 'sentry', 980, 560);
  p1.x = 200; p1.y = 200; p2.x = 200; p2.y = 500;
  let m1 = 0, m2 = 0, both = 0, mm1 = 0, mm2 = 0;
  for (let k = 0; k < 200; k++) {
    S.step(sim, { fire: true, ax: 900, ay: 120 }, { fire: true, ax: 900, ay: 560 });
    const a = S.liveShells(sim, p1), b = S.liveShells(sim, p2);
    m1 = Math.max(m1, a); m2 = Math.max(m2, b); if (a === 5 && b === 5) both++;
  }
  const s2 = arena(2), [r1, r2] = s2.players;
  frozen(s2, 'sentry', 980, 560);
  r1.x = 200; r1.y = 200; r2.x = 200; r2.y = 500;
  for (let k = 0; k < 120; k++) {
    S.step(s2, { mine: k % 30 === 0, mx: 1 }, { mine: k % 30 === 0, mx: 1 });
    mm1 = Math.max(mm1, S.liveMines(s2, r1)); mm2 = Math.max(mm2, S.liveMines(s2, r2));
  }
  ok(m1 === 5 && m2 === 5 && both > 0, `shell caps ${m1}/${m2}, ticks with 5+5 live=${both}`);
  ok(mm1 === 2 && mm2 === 2, `mine caps ${mm1}/${mm2}`);
  console.log(`max live shells P1=${m1} P2=${m2} (ticks with 10 live: ${both}); max mines P1=${mm1} P2=${mm2}`);
}

// ---------- sessions over an in-memory loopback ----------
function session(o) {
  o = o || {};
  const rng = S.mulberry32(o.seed || 1);
  const lb = N.loopback({ latency: o.latency ?? 80, jitter: o.jitter ?? 30, loss: o.loss ?? 0.05, rng });
  vt.now = 0; vt.timers = [];
  const host = new CN.Host(lb.a, { code: 'TESTCD', best: RY.LEVELS.length, seed: 100, log: true });
  const guest = new CN.Guest(lb.b, { log: true });
  const st = { tH: 0, tG: 5.3, dtH: 1000 / 60, dtG: (1000 / 60) * (o.drift || 1.004), hist: new Map(), errs: [], over: 0, samples: 0, presence: 0, nan: 0, ownConv: [], ownMove: [], hostGrids: new Map(), guestGrids: new Map(), exceptions: 0, rtts: [] };
  const go = guest.onMission.bind(guest);
  guest.onMission = (d) => { if (guest.mirror) st.guestGrids.set(guest.epoch, JSON.stringify(guest.mirror.grid)); go(d); };
  const sm = host.startMission.bind(host);
  host.startMission = (i) => { if (host.sim) st.hostGrids.set(host.epoch, JSON.stringify(host.sim.grid)); sm(i); };
  return { lb, host, guest, st };
}

function record(ses) {
  const { host, st } = ses, sim = host.sim;
  if (!sim) return;
  const m = new Map();
  for (const t of sim.tanks) if (t.alive) m.set(t.id, { x: t.x, y: t.y });
  st.hist.set(`${host.epoch}:${sim.tick}`, m);
}

function checkGuest(ses) {
  const { guest, st, host } = ses, mir = guest.mirror;
  if (!mir || guest.rt < 0) return;
  for (const t of mir.tanks) if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret)) st.nan++;
  for (const s of mir.shells) if (!fin(s.x) || !fin(s.y)) st.nan++;
  for (const m of mir.mines) if (!fin(m.x) || !fin(m.age)) st.nan++;
  for (const m of mir.mortars) if (!fin(m.t)) st.nan++;
  if (guest.epoch !== host.epoch) return;
  const a = st.hist.get(`${guest.epoch}:${Math.floor(guest.rt)}`), b = st.hist.get(`${guest.epoch}:${Math.ceil(guest.rt)}`);
  if (!a || !b) return;
  const k = guest.rt - Math.floor(guest.rt), own = guest.ownId();
  for (const t of mir.tanks) {
    if (t.id === own) continue;
    const pa = a.get(t.id), pb = b.get(t.id);
    if (!pa || !pb) { st.presence++; continue; }
    const ex = pa.x + (pb.x - pa.x) * k, ey = pa.y + (pb.y - pa.y) * k, e = Math.hypot(t.x - ex, t.y - ey);
    st.samples++; st.errs.push(e); if (e > 3) st.over++;
  }
}

function guestScript(ses, gs) {
  const { guest } = ses, mir = guest.mirror, k = gs.k++;
  const inp = { mx: 0, my: 0, fire: false, click: false, mine: false };
  if (!mir) return inp;
  const me = guest.tobj.get(guest.ownId());
  if (k % 50 === 0) { const r = gs.rng(); gs.dir = r < 0.3 ? [0, 0] : [Math.round(gs.rng() * 2 - 1), Math.round(gs.rng() * 2 - 1)]; }
  inp.mx = gs.dir[0]; inp.my = gs.dir[1];
  if (k % 600 === 300) gs.still = 80;
  if (gs.still > 0) { gs.still--; inp.mx = inp.my = 0; }
  let near = null, nd = 1e9;
  for (const t of mir.tanks) if (t.team === 'e' && me) { const d = Math.hypot(t.x - me.x, t.y - me.y); if (d < nd) { nd = d; near = t; } }
  if (near) { inp.ax = near.x; inp.ay = near.y; }
  inp.fire = k % 24 < 3; inp.click = k % 24 === 0;
  inp.mine = k % 300 === 150;
  return inp;
}

function hostScript(ses, hs) {
  const sim = ses.host.sim, inp = { mx: 0, my: 0, fire: false };
  if (!sim || !sim.players[0].alive) return inp;
  const p = sim.players[0];
  let near = null, nd = 1e9;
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

// advances whichever side's next tick is earliest until cond() or maxMs of virtual time
function run(ses, maxMs, cond, hooks) {
  const { lb, host, guest, st } = ses, end = Math.max(st.tH, st.tG) + maxMs;
  hooks = hooks || {};
  while (Math.min(st.tH, st.tG) < end) {
    if (cond && cond()) return true;
    const hostTurn = st.tH <= st.tG;
    try {
      if (hostTurn) {
        vt.now = st.tH; lb.pump(st.tH); runTimers();
        const inp = hooks.host ? hooks.host() : hostScript(ses, ses.hs);
        host.tick(st.tH, inp, hooks.confirm ? hooks.confirm() : (host.phase === 'clear' && host.phaseT > 60));
        record(ses); host.takeNotes();
      } else {
        vt.now = st.tG; lb.pump(st.tG); runTimers();
        const inp = hooks.guest ? hooks.guest() : guestScript(ses, ses.gs);
        guest.tick(st.tG, inp);
        checkGuest(ses);
        const me = guest.tobj.get(guest.ownId()), hp = host.sim && host.sim.players[1];
        if (me && me.alive && hp && hp.alive && guest.epoch === host.epoch && host.phase === 'play' && !host.paused) {
          const e = Math.hypot(me.x - hp.x, me.y - hp.y);
          if (ses.gs.still > 0 && ses.gs.still < 20) st.ownConv.push(e); else st.ownMove.push(e);
        }
        if (guest.rtt) st.rtts.push(guest.rtt);
        guest.takeNotes();
      }
    } catch (e) { st.exceptions++; if (st.exceptions < 3) console.log('  exception: ' + (e.stack || e)); }
    if (hostTurn) st.tH += st.dtH; else st.tG += st.dtG;
  }
  return cond ? cond() : true;
}

const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };

console.log('== netcode e2e: 80 ms latency, 30 ms jitter, 5% loss on the unreliable channel, guest clock 0.4% slow ==');
{
  const ses = session({ seed: 11 }), { host, guest, st, lb } = ses;
  ses.hs = {}; ses.gs = { k: 0, rng: S.mulberry32(5), dir: [0, 0], still: 0 };
  run(ses, 1500, () => guest.version === CN.VERSION);
  ok(guest.version === CN.VERSION && guest.code === 'TESTCD', 'hello not exchanged');
  host.choose(RY.LEVELS.length + 6);
  run(ses, 500);
  ok(host.sel === RY.LEVELS.length - 1 && guest.hostSel === RY.LEVELS.length - 1, `lobby selection not mirrored (${host.sel}/${guest.hostSel})`);
  host.choose(0);
  run(ses, 400);
  host.invulnerable = true;
  host.startMission(0);
  const lines = [];
  let pausedOk = false, naturalClears = 0;
  for (let mi = 0; mi < 4; mi++) {
    ok(run(ses, 4000, () => guest.phase === 'play' && guest.mission === mi), `guest never reached play for mission ${mi + 1}`);
    if (mi === 1) {
      run(ses, 1500);
      const t0 = host.sim.tick;
      guest.requestPause(true);
      run(ses, 600, () => host.paused);
      const t1 = host.sim.tick;
      run(ses, 1000);
      const frozenTick = host.sim.tick === t1, gp = guest.paused && guest.pausedBy === 2;
      guest.requestPause(false);
      run(ses, 600, () => !host.paused);
      run(ses, 300);
      pausedOk = ok(frozenTick && gp && !host.paused && host.sim.tick > t1 && t1 - t0 < 40, `pause from guest: frozen=${frozenTick} guestSaw=${gp} resumed=${!host.paused}`);
      ses.gs.still = 90;
    }
    if (mi === 2) ses.gs.still = 120;
    const cleared = run(ses, 60000, () => host.sim.status !== 'play');
    if (cleared && host.sim.status === 'won') naturalClears++;
    if (!cleared) { for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(host.sim, t, 99); }
    ok(run(ses, 5000, () => guest.phase === 'clear' && guest.info && guest.info.info && guest.info.info.mission === mi), `clear card for mission ${mi + 1} did not reach the guest`);
    lines.push(`M${mi + 1} ${cleared ? 'cleared by play' : 'forced'} tick=${host.sim.tick} guestPhase=${guest.phase} lives=${guest.lives} P1 kills=${host.mk[0]} P2 kills=${host.mk[1]} breaks=${host.log.filter((x) => x.includes('wallBreak') && x.startsWith('[' + host.epoch + ',')).length}`);
    ok(run(ses, 3000, () => guest.phase === 'intro' && guest.mission === mi + 1), `mission ${mi + 2} intro did not reach the guest`);
  }
  for (const l of lines) console.log('  ' + l);
  ok(host.lives === 4 && guest.lives === 4 && host.cleared === 4, `extra life after the 4th clear: host ${host.lives}, guest ${guest.lives}`);
  ok(host.pk[1] > 0, 'P2 (guest-scripted) never scored a kill: guest-fired shots did not work');
  // shared lives: P1 down alone keeps the mission going; both down costs one life and retries the mission
  host.invulnerable = false; host.sim.invulnerable = false;
  ok(run(ses, 4000, () => guest.phase === 'play'), 'mission 5 never started on the guest');
  run(ses, 500);
  S.damageTank(host.sim, host.sim.players[0], 99);
  run(ses, 1500);
  const oneDown = host.sim.status === 'play' && host.lives === 4 && !guest.partnerAlive() && guest.ownAlive();
  ok(oneDown, `one player down: status=${host.sim.status} lives=${host.lives} guest sees P1 alive=${guest.partnerAlive()} own alive=${guest.ownAlive()}`);
  const ep = host.epoch;
  S.damageTank(host.sim, host.sim.players[1], 99);
  ok(run(ses, 5000, () => guest.endStatus === 'lost' && guest.lives === 3), 'guest did not see the mission lost with one life less');
  ok(run(ses, 5000, () => guest.epoch === ep + 1 && guest.mission === 4 && guest.phase === 'intro'), 'retry of the same mission did not reach the guest');
  ok(host.lives === 3, 'host lives after both down: ' + host.lives);
  // game over: both down until the pool is empty
  for (let n = 0; n < 3; n++) {
    run(ses, 4000, () => host.phase === 'play' && host.sim.tick > 30);
    for (const p of host.sim.players) S.damageTank(host.sim, p, 99);
    run(ses, 3000, () => host.phase === 'intro' || host.phase === 'gameover');
  }
  ok(run(ses, 4000, () => guest.phase === 'gameover'), `game over did not reach the guest (host ${host.phase}, lives ${host.lives})`);
  ok(host.lives === 0 && guest.lives === 0, 'lives not 0 at game over');
  // flush: every event the host produced reaches the guest exactly once and in order
  run(ses, 1500);
  run(ses, 2000, null, { confirm: () => host.phaseT > 50 });
  ok(host.over === 'end' && guest.over === 'end', `end of session not propagated: host=${host.over} guest=${guest.over}`);
  run(ses, 800);
  const same = host.log.length === guest.log.length && host.log.every((x, i) => x === guest.log[i]);
  let firstDiff = -1; if (!same) firstDiff = host.log.findIndex((x, i) => x !== guest.log[i]);
  ok(same && guest.stats.evDup === 0 && guest.stats.evGap === 0, `event streams differ: host ${host.log.length}, guest ${guest.log.length}, first diff at ${firstDiff}, dups ${guest.stats.evDup}, gaps ${guest.stats.evGap}`);
  st.guestGrids.set(guest.epoch, JSON.stringify(guest.mirror.grid)); st.hostGrids.set(host.epoch, JSON.stringify(host.sim.grid));
  let gridSame = 0, gridDiff = 0;
  for (const [e, g] of st.hostGrids) { if (!st.guestGrids.has(e)) continue; if (st.guestGrids.get(e) === g) gridSame++; else gridDiff++; }
  const breaks = host.log.filter((x) => x.includes('"wallBreak"')).length;
  ok(gridDiff === 0 && gridSame >= 7 && breaks > 0, `tile replication: ${gridSame} missions equal, ${gridDiff} differ, wallBreaks=${breaks}`);
  ok(st.nan === 0 && st.exceptions === 0, `NaN=${st.nan} exceptions=${st.exceptions}`);
  const p99 = pct(st.errs, 0.99), mx = st.errs.length ? Math.max(...st.errs) : 0;
  ok(st.samples > 8000 && st.over / st.samples < 0.005, `interpolated positions off by >3px in ${st.over}/${st.samples}`);
  const conv = pct(st.ownConv, 0.95);
  ok(st.ownConv.length > 50 && conv < 2, `predicted own tank did not converge when still: p95 ${conv.toFixed(2)}px over ${st.ownConv.length}`);
  const types = {}; for (const x of host.log) { const t = JSON.parse(x)[2].type; types[t] = (types[t] || 0) + 1; }
  const ls = lb.a.stats, gs = lb.b.stats;
  console.log(`events host=${host.log.length} guest=${guest.log.length} identical=${same} dups=${guest.stats.evDup} gaps=${guest.stats.evGap}; types=${JSON.stringify(types)}`);
  console.log(`tiles: ${gridSame} mission grids identical, ${gridDiff} differ, ${breaks} wallBreak events; pause from guest ok=${pausedOk}; naturally cleared ${naturalClears}/4; NaN=${st.nan} exceptions=${st.exceptions}`);
  console.log(`interpolation vs host history at render tick: ${st.samples} samples, p50 ${pct(st.errs, 0.5).toFixed(3)}px p99 ${p99.toFixed(3)}px max ${mx.toFixed(2)}px, >3px ${st.over}, presence mismatches ${st.presence}`);
  console.log(`own tank (predicted) vs host now: still p95 ${conv.toFixed(2)}px (n=${st.ownConv.length}), moving p50 ${pct(st.ownMove, 0.5).toFixed(1)}px p95 ${pct(st.ownMove, 0.95).toFixed(1)}px (host lags by ~RTT/2)`);
  console.log(`snapshots sent ${host.snapCount}, received ${guest.stats.snaps}, dropped by loopback ${ls.dropped}, stale ${guest.stats.stale}; host->guest ${ls.out} B in ${ls.outMsgs} msgs (avg snapshot ${Math.round(ls.outBytes.s / ls.outN.s)} B, events ${ls.outN.e || 0} msgs avg ${Math.round((ls.outBytes.e || 0) / (ls.outN.e || 1))} B), guest->host ${gs.out} B in ${gs.outMsgs} msgs (avg input ${Math.round(gs.outBytes.i / gs.outN.i)} B); rtt p50 ${pct(st.rtts, 0.5).toFixed(0)}ms`);
}

console.log('== disconnect paths ==');
{
  // guest drops mid-mission: host keeps playing solo, next mission has one player
  const a = session({ seed: 21 });
  a.hs = {}; a.gs = { k: 0, rng: S.mulberry32(6), dir: [0, 0], still: 0 };
  run(a, 800); a.host.invulnerable = true; a.host.startMission(2);
  run(a, 6000, () => a.host.phase === 'play' && a.host.sim.tick > 120);
  a.lb.b.close();
  let notes = [];
  run(a, 1000, () => !a.host.connected);
  notes = a.host.notes.slice();
  run(a, 1000, null, { guest: () => ({}) });
  const solo = a.host.sim.status === 'play' && a.host.sim.players[0].alive && !a.host.sim.players[1].alive && a.host.phase === 'play';
  for (const t of a.host.sim.tanks) if (t.team === 'e') S.damageTank(a.host.sim, t, 99);
  run(a, 12000, () => a.host.phase === 'intro' && a.host.mission === 3, { guest: () => ({}), confirm: () => a.host.phase === 'clear' });
  ok(solo && a.host.sim.players.length === 1 && a.host.mission === 3, `guest drop: solo=${solo} next mission players=${a.host.sim.players.length}`);
  console.log(`guest closed: host connected=${a.host.connected}, kept playing solo=${solo}, next mission players=${a.host.sim.players.length}`);
  // host vanishes without a close: guest times out and leaves
  const b = session({ seed: 22 });
  b.hs = {}; b.gs = { k: 0, rng: S.mulberry32(7), dir: [0, 0], still: 0 };
  run(b, 800); b.host.startMission(0);
  run(b, 4000, () => b.guest.phase === 'play');
  const tcut = b.st.tG;
  b.lb.cut();
  run(b, 12000, () => b.guest.over === 'lost', { host: () => ({}) });
  const after = b.st.tG - tcut;
  ok(b.guest.over === 'lost' && after > CN.TIMEOUT_MS - 100 && after < CN.TIMEOUT_MS + 1500, `silent host: guest over=${b.guest.over} after ${after.toFixed(0)}ms`);
  console.log(`silent host: guest detected loss after ${(after / 1000).toFixed(2)} s (timeout ${CN.TIMEOUT_MS / 1000} s), over=${b.guest.over}`);
  // Q while paused, from either side, ends the session for both
  for (const side of ['guest', 'host']) {
    const c = session({ seed: 23 });
    c.hs = {}; c.gs = { k: 0, rng: S.mulberry32(8), dir: [0, 0], still: 0 };
    run(c, 800); c.host.startMission(0);
    run(c, 4000, () => c.guest.phase === 'play');
    if (side === 'guest') c.guest.requestPause(true); else c.host.setPause(true, 1, '');
    run(c, 800, () => c.guest.paused && c.host.paused);
    const both = c.guest.paused && c.host.paused;
    if (side === 'guest') c.guest.leave(); else c.host.quit();
    run(c, 1500);
    const other = side === 'guest' ? c.host.over : c.guest.over;
    ok(both && other === 'partner' && !c.host.connected && !c.guest.connected, `${side} Q: paused both=${both} other.over=${other}`);
    console.log(`${side} paused (both paused=${both}) then quit: partner over=${other}, links closed=${!c.host.connected && !c.guest.connected}`);
  }
}

console.log(failures ? `\nCOOP FAILED (${failures} failures)` : '\nCOOP PASSED');
process.exit(failures ? 1 : 0);
