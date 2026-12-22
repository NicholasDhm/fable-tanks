// Co-op Expeditions and Survival: lobby, room transitions, hazards, shared lives, shop, boards, end cards.
// Pure Node. Two sessions over an in-memory loopback with latency, jitter and loss on the unreliable channel.
// usage: node test/coop_modes.mjs [lobby|exp|hazard|sv|cards|e2e]   (no argument runs everything)
import { boot } from './coop_env.mjs';

const env = boot();
const RY = env.RY, S = RY.Sim, N = RY.Net, CN = RY.CoopNet, C = RY.CFG, CELL = C.CELL, E = RY.Expedition, V = RY.Survival, HZ = RY.Hazards, EX = RY.EX, CP = RY.COOP;
const W = C.COLS * CELL, H = C.ROWS * CELL, TT = C.TILE, vt = env.vt;
const only = process.argv[2] || '';
const want = (n) => !only || only === n;
let failures = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
const fin = Number.isFinite;
const mkStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }; };

// ---------- rig ----------
function rig(o) {
  o = o || {};
  const rng = S.mulberry32(o.seed || 1);
  const lb = N.loopback({ latency: o.latency ?? 80, jitter: o.jitter ?? 30, loss: o.loss ?? 0.05, rng });
  vt.now = 0; vt.timers.length = 0;
  const hs = mkStore(), gs = mkStore();
  const host = new CN.Host(lb.a, { code: 'TESTCD', best: RY.LEVELS.length, seed: o.seed || 100, log: true, store: hs });
  const guest = new CN.Guest(lb.b, { log: true, store: gs });
  const r = { lb, host, guest, hs, gs, tH: 0, tG: 5.3, dtH: 1000 / 60, dtG: (1000 / 60) * 1.004, exc: 0, nan: 0, bad: [], hostBot: null, guestBot: null, confirm: null, hist: new Map(), gseen: [] };
  const og = guest.onMsg.bind(guest);
  guest.onMsg = (k, m) => { if (m[0] === 's') r.gseen.push(m); og(k, m); };
  return r;
}

function checkWorld(r) {
  const { host, guest } = r, sim = host.sim, mir = guest.mirror;
  for (const w of [sim, mir]) {
    if (!w) continue;
    for (const t of w.tanks) if (!fin(t.x) || !fin(t.y) || !fin(t.hull) || !fin(t.turret)) r.nan++;
    for (const s of w.shells) if (!fin(s.x) || !fin(s.y)) r.nan++;
  }
  if (sim && host.phase === 'play' && !sim.exp?.slide) {
    for (const p of sim.players) if (p.alive && !onFloor(sim, p)) r.bad.push(`tick ${sim.tick} P${p.slot + 1} at ${Math.round(p.x)},${Math.round(p.y)}`);
  }
}
function onFloor(sim, t) {
  const cx = Math.floor(t.x / CELL), cy = Math.floor(t.y / CELL);
  if (cx < 0 || cy < 0 || cx >= C.COLS || cy >= C.ROWS) return true; // crossing an opening
  const v = sim.grid[cy][cx];
  return v !== TT.WALL && v !== TT.BREAK && v !== TT.PIT;
}

const idle = () => ({ mx: 0, my: 0, fire: false, click: false, mine: false });
// advances whichever side's tick is earliest, until cond() or ms of virtual time have passed
function run(r, ms, cond) {
  const { lb, host, guest } = r, end = Math.max(r.tH, r.tG) + ms;
  while (Math.min(r.tH, r.tG) < end) {
    if (cond && cond()) return true;
    const hostTurn = r.tH <= r.tG;
    try {
      if (hostTurn) {
        vt.now = r.tH; lb.pump(r.tH); env.runTimers();
        const inp = r.hostBot ? r.hostBot(r) : idle();
        host.tick(r.tH, inp, r.confirm ? r.confirm(r) : false);
        host.takeNotes();
        if (r.onHost) r.onHost(r);
      } else {
        vt.now = r.tG; lb.pump(r.tG); env.runTimers();
        guest.tick(r.tG, r.guestBot ? r.guestBot(r) : idle());
        guest.takeNotes();
        if (r.onGuest) r.onGuest(r);
        checkWorld(r);
      }
    } catch (e) { r.exc++; if (r.exc < 4) console.log('  exception: ' + (e.stack || e)); }
    if (hostTurn) r.tH += r.dtH; else r.tG += r.dtG;
  }
  return cond ? cond() : true;
}

function connect(r) { run(r, 1500, () => r.guest.version === CN.VERSION); return r.guest.version === CN.VERSION; }
function launch(r, mode, id, o) {
  o = o || {};
  connect(r);
  r.host.setMode(mode); r.host.choose(id);
  run(r, 600);
  r.host.invulnerable = !!o.inv;
  r.host.startRun();
  r.confirm = () => r.host.phase === 'intro' && r.host.phaseT > 30;
  const up = run(r, 6000, () => r.host.phase === 'play' && r.guest.phase === 'play');
  r.confirm = null;
  return up;
}
const sameJSON = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// exit tile of the current room, as a point just past the opening
function pastExit(ex) {
  const e = ex.room.exit, mid = (e.at + e.n / 2) * CELL;
  return e.side === 'R' ? { x: W + 6, y: mid } : e.side === 'L' ? { x: -6, y: mid } : e.side === 'B' ? { x: mid, y: H + 6 } : { x: mid, y: -6 };
}
function clearRoom(r) {
  const sim = r.host.sim, ex = sim.exp;
  for (const t of sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(sim, t, 99);
  return run(r, 3000, () => !ex.shut || ex.shut.state === 'open');
}
function leave(r, who) {
  const sim = r.host.sim, ex = sim.exp, q = sim.players[who], pt = pastExit(ex);
  Object.assign(q, pt);
  const ri = ex.ri;
  return run(r, 1500, () => ex.ri === ri + 1);
}
const settle = (r, ms) => run(r, ms || 2500, () => r.guest.xr.ri === r.host.sim.exp.ri && !r.guest.slideT && r.guest.epoch === r.host.epoch && r.guest.phase === 'play');
const guestTank = (r, i) => r.guest.tobj.get(r.guest.pids[i]);

// ====================================================================
if (want('lobby')) {
  console.log('== lobby: the host\'s choice reaches the guest; a version mismatch is refused ==');
  const r = rig({ seed: 3 }), { host, guest } = r;
  ok(connect(r) && guest.code === 'TESTCD', 'hello not exchanged');
  host.setMode('exp'); run(r, 500);
  ok(guest.hostMode === 'exp' && guest.hostSel === 0, `mode not seen: ${guest.hostMode}/${guest.hostSel}`);
  host.choose(2); run(r, 500);
  ok(guest.hostSel === 2 && host.cur() === 2, `expedition choice not seen: ${guest.hostSel}`);
  host.choose(99); run(r, 500);
  ok(guest.hostSel === E.defs().length - 1, `choice not clamped: ${guest.hostSel}`);
  host.setMode('sv'); run(r, 500);
  ok(guest.hostMode === 'sv' && guest.hostSel === 0, `survival mode: ${guest.hostMode}/${guest.hostSel}`);
  host.choose(3); run(r, 500);
  ok(guest.hostSel === 3 && host.xsel.sv === 3 && host.xsel.exp === E.defs().length - 1, 'each mode keeps its own choice');
  host.setMode('exp'); run(r, 500);
  ok(guest.hostSel === E.defs().length - 1, 'switching back restores that mode\'s choice');
  host.setMode('campaign'); host.choose(1); run(r, 500);
  ok(guest.hostMode === 'campaign' && guest.hostSel === 1 && guest.kind === 'campaign', `campaign choice: ${guest.hostMode}/${guest.hostSel}`);
  ok(host.startRun() === true && host.sim && host.kind === 'campaign' && host.mission === 1, 'campaign start through startRun');
  ok(run(r, 4000, () => guest.mirror && guest.mission === 1), 'campaign mission did not start on the guest');

  const a = rig({ seed: 4 });
  connect(a);
  a.guest.send('ctl', ['hello', { v: CN.VERSION - 1, code: 'OLD' }]);
  run(a, 800);
  ok(a.host.over === 'version' && a.guest.over === 'version', `old guest refused: host=${a.host.over} guest=${a.guest.over}`);
  ok(CN.VERSION >= 3, 'protocol version not bumped: ' + CN.VERSION);
  const b = rig({ seed: 5 });
  b.host.send('ctl', ['hello', { v: CN.VERSION + 1, code: 'NEW' }]);
  run(b, 800);
  ok(b.guest.over === 'version', 'guest accepted a host with another version: ' + b.guest.over);
  console.log(`  protocol ${CN.VERSION}; mismatch refused on both ends`);
}

// ====================================================================
if (want('exp')) {
  console.log('== expeditions: spawn, transitions, revive, stale packets, shared lives ==');
  // spawn
  {
    const r = rig({ seed: 7 }), { host, guest } = r;
    ok(launch(r, 'exp', 0, { inv: true }), 'run did not start');
    const sim = host.sim, ex = sim.exp;
    ok(host.kind === 'exp' && guest.kind === 'exp' && ex.ri === 0 && guest.mirror.exp.ri === 0, 'not in room 1 on both');
    ok(sim.players.length === 2 && sim.players[1].def === RY.TANKS.player2 && sim.players.every((p) => p.alive), 'two plain tanks expected');
    ok(sim.players[0].form === undefined || sim.players[0].form === 'tank' || !sim.players[0].form, 'no forms in co-op');
    ok(dist(sim.players[0], sim.players[1]) >= sim.players[0].r + sim.players[1].r, 'players overlap at spawn');
    run(r, 800);
    ok(guestTank(r, 0) && guestTank(r, 1) && dist(guestTank(r, 0), sim.players[0]) < 6 && dist(guestTank(r, 1), sim.players[1]) < 12, 'guest does not show both tanks where the host has them');
    ok(guest.lives === EX.LIVES && host.lives === EX.LIVES, 'shared pool is not full at the start');
    ok(!sim.exp.def.form, 'expedition has a form');
  }
  // exit by P1, exit by P2 (guest)
  for (const who of [0, 1]) {
    const r = rig({ seed: 8 + who }), { host, guest } = r;
    launch(r, 'exp', 1, { inv: true });
    const sim = host.sim, ex = sim.exp, ep0 = host.epoch;
    ok(clearRoom(r), `P${who + 1}: room 1 did not open`);
    ok(leave(r, who), `P${who + 1}: exit not taken`);
    ok(ex.ri === 1 && host.epoch === ep0 + 1, `P${who + 1}: room/epoch ${ex.ri}/${host.epoch - ep0}`);
    const [a, b] = sim.players;
    ok(a.alive && b.alive && dist(a, b) >= a.r + b.r && onFloor(sim, a) && onFloor(sim, b), `P${who + 1}: partner not beside on free floor (${Math.round(dist(a, b))}px)`);
    ok(sim.tanks.every((t) => t === a || t === b || (dist(t, a) > t.r + a.r && dist(t, b) > t.r + b.r)), `P${who + 1}: a player overlaps an enemy at entry`);
    ok(sim.exp.barrels.every((q) => dist(q, a) > 24 && dist(q, b) > 24), `P${who + 1}: a player starts on a barrel`);
    ok(settle(r), `P${who + 1}: guest did not follow to room 2`);
    run(r, 600);
    ok(guest.mirror.exp.ri === 1, 'guest mirror is not in room 2');
    const ga = guestTank(r, 0), gb = guestTank(r, 1);
    ok(ga && gb && dist(ga, a) < 8 && dist(gb, b) < 14, `P${who + 1}: guest positions differ from host (${ga && Math.round(dist(ga, a))}, ${gb && Math.round(dist(gb, b))})`);
    ok(host.lives === EX.LIVES && guest.lives === EX.LIVES, 'a transition cost a life');
    // the room the guest sees is the room the host has
    let diff = 0;
    for (let y = 0; y < C.ROWS; y++) for (let x = 0; x < C.COLS; x++) if ((guest.mirror.grid[y][x] === TT.WALL) !== (sim.grid[y][x] === TT.WALL)) diff++;
    ok(diff === 0, `P${who + 1}: ${diff} wall cells differ between host room and guest mirror`);
    ok(r.exc === 0 && r.nan === 0 && r.bad.length === 0, `P${who + 1}: exc=${r.exc} nan=${r.nan} bad=${r.bad.slice(0, 2)}`);
    console.log(`  P${who + 1} exits: both in room 2, gap ${Math.round(dist(a, b))}px, guest error ${Math.round(dist(ga, a))}/${Math.round(dist(gb, b))}px`);
  }
  // a dead partner revives in the next room; stale snapshots are ignored
  {
    const r = rig({ seed: 12 }), { host, guest } = r;
    launch(r, 'exp', 0, { inv: false });
    const sim = host.sim, ex = sim.exp;
    host.invulnerable = false;
    clearRoom(r);
    S.damageTank(sim, sim.players[1], 99);
    const t0 = sim.tick;
    run(r, 2000);
    ok(!sim.players[1].alive && sim.status === 'play' && ex.lives === EX.LIVES, `one down: status ${sim.status}, lives ${ex.lives}`);
    ok(!guest.partnerAlive() || !guest.ownAlive(), 'guest does not see its own tank down');
    ok(guest.mirror.exp.downT[1] > 0, 'guest has no revive countdown');
    ok(run(r, 6000, () => sim.players[1].alive), 'partner not revived while P1 lives');
    const took = sim.tick - t0;
    ok(Math.abs(took - EX.REVIVE) <= 30 && ex.lives === EX.LIVES && ex.ri === 0, `revive after ${took} ticks, lives ${ex.lives}, room ${ex.ri}`);
    ok(onFloor(sim, sim.players[1]) && dist(sim.players[0], sim.players[1]) >= 26 && sim.players[1].iframes > 0, 'revived partner not placed beside P1 with iframes');
    ok(run(r, 600, () => guest.ownAlive()), 'guest does not see its own tank revived');
    console.log(`  partner revived in the same room after ${took} ticks`);
    S.damageTank(sim, sim.players[1], 99);
    run(r, 500);
    // remember a snapshot of this room, then leave
    const old = r.gseen[r.gseen.length - 1], statsBefore = guest.stats.stale, epGuest = guest.epoch;
    ok(leave(r, 0), 'P1 could not leave with the partner down');
    ok(settle(r), 'guest did not follow');
    ok(sim.players[1].alive && sim.players[1].hp >= 1 && onFloor(sim, sim.players[1]) && dist(sim.players[0], sim.players[1]) >= 26, 'dead partner not revived beside P1 in the next room');
    run(r, 400);
    ok(guest.ownAlive() && guest.partnerAlive(), 'guest does not see both tanks alive in room 2');
    // stale packet from the previous room
    const before = JSON.stringify(guest.snaps.map((s) => s.tick)), mirTanks = guest.mirror.tanks.length;
    ok(guest.epoch === epGuest + 1, 'guest epoch did not advance with the room');
    guest.onMsg('fast', old);
    guest.onMsg('fast', old);
    ok(guest.stats.stale >= statsBefore + 2 && JSON.stringify(guest.snaps.map((s) => s.tick)) === before, 'stale snapshot was not ignored');
    ok(guest.mirror.exp.ri === 1 && guest.mirror.tanks.length === mirTanks, 'stale snapshot changed the mirror');
    console.log(`  revived in room 2; ${guest.stats.stale} stale snapshots dropped in total`);
  }
  // both down: the room restarts and costs one life; spending the pool ends the run on both
  {
    const r = rig({ seed: 13 }), { host, guest } = r;
    launch(r, 'exp', 0, { inv: false });
    const sim = host.sim, ex = sim.exp;
    clearRoom(r); leave(r, 0); settle(r);
    run(r, 300);
    const ri = ex.ri, ep = host.epoch;
    S.damageTank(sim, sim.players[0], 99);
    run(r, 200);
    ok(ex.lives === EX.LIVES && sim.status === 'play', 'one tank down cost a life');
    S.damageTank(sim, sim.players[1], 99);
    ok(run(r, 4000, () => ex.lives === EX.LIVES - 1 && sim.status === 'play' && sim.players.every((p) => p.alive)), `room did not restart: lives ${ex.lives}, status ${sim.status}`);
    ok(ex.ri === ri && host.epoch > ep && sim.players.every((p) => p.alive && onFloor(sim, p)), 'restart state');
    ok(settle(r), 'guest did not follow the restart'); run(r, 500);
    ok(guest.lives === EX.LIVES - 1 && guest.ownAlive() && guest.partnerAlive(), `guest after restart: lives ${guest.lives}`);
    for (let k = 2; k >= 1; k--) {
      run(r, 300);
      for (const p of sim.players) S.damageTank(sim, p, 99);
      run(r, 3500, () => ex.lives === k - 1 || host.phase === 'gameover');
    }
    ok(run(r, 6000, () => host.phase === 'gameover' && guest.phase === 'gameover'), `game over not reached: host ${host.phase}, guest ${guest.phase}, lives ${ex.lives}`);
    ok(ex.lives === 0 && host.lives === 0 && guest.lives === 0 && ex.state === 'failed', 'pool not spent at game over');
    ok(sameJSON(guest.info.res, host.info.res) && guest.info.res.won === false, 'game over stats differ');
    run(r, 800);
    ok(r.exc === 0 && r.nan === 0, `exc=${r.exc} nan=${r.nan}`);
    const hl = host.log, gl = guest.log;
    ok(hl.length === gl.length && hl.every((x, i) => x === gl[i]) && guest.stats.evDup === 0 && guest.stats.evGap === 0, `event streams differ: ${hl.length}/${gl.length}`);
    console.log(`  pool ${EX.LIVES} -> 0: game over on both, ${hl.length} events matching`);
  }
}

// ====================================================================
if (want('hazard')) {
  console.log('== expeditions: hazards identical on both screens ==');
  const defs = E.defs();
  const find = (test) => { for (let ei = 0; ei < defs.length; ei++) for (let ri = 0; ri < 5; ri++) { const pr = E.parseRoom(defs[ei], ri), rm = defs[ei].rooms[ri]; if (test(pr, rm)) return { ei, ri, pr, rm }; } return null; };
  const kinds = {
    gate: find((pr, rm) => (rm.gates || []).length && !rm.boss), slider: find((pr, rm) => (rm.sliders || []).length), barrel: find((pr) => pr.barrels.length >= 2),
    pickup: find((pr) => pr.pickups.length), shooter: find((pr) => pr.enemies.some((e) => e.unseen))
  };
  console.log('  rooms used: ' + Object.entries(kinds).map(([k, v]) => `${k}=${v ? `E${v.ei + 1}R${v.ri + 1}` : '-'}`).join(' '));
  for (const k of Object.keys(kinds)) ok(!!kinds[k], `no ${k} room in the three expeditions`);
  const jump = (r, ri) => { const sim = r.host.sim; E.loadRoom(sim, ri, 'restart'); r.host.roomChange('restart'); r.host.sim.events.length = 0; };
  const goto = (kind, o) => {
    const k = kinds[kind], r = rig({ seed: 20 + Object.keys(kinds).indexOf(kind) });
    launch(r, 'exp', k.ei, { inv: !(o && o.live) });
    if (k.ri > 0) { jump(r, k.ri); ok(settle(r), `${kind}: guest did not reach room ${k.ri + 1}`); }
    return r;
  };
  // history of the host room for comparisons at the guest's render tick
  const record = (r) => {
    const sim = r.host.sim, ex = sim.exp;
    r.hist.set(`${r.host.epoch}:${sim.tick}`, { clock: ex.clock, sl: ex.sl.map((s) => s.pos), barrels: ex.barrels.filter((b) => b.alive).map((b) => b.id).sort().join(), pk: ex.pickups.length, shells: sim.shells.filter((s) => s.unseen).map((s) => s.id).join() });
  };
  const compare = (r, st, mir) => {
    const g = r.guest, rt = g.rt, ex = g.mirror && g.mirror.exp;
    if (!ex || g.epoch !== r.host.epoch || rt < 0) return;
    const a = r.hist.get(`${g.epoch}:${Math.floor(rt)}`), b = r.hist.get(`${g.epoch}:${Math.ceil(rt)}`);
    if (!a || !b) return;
    st.n++;
    if (Math.abs(ex.clock - a.clock) <= 2 || Math.abs(ex.clock - b.clock) <= 2) st.clock++;
    ex.sl.forEach((s, i) => { const lo = Math.min(a.sl[i], b.sl[i]) - 4, hi = Math.max(a.sl[i], b.sl[i]) + 4; st.sln++; if (s.pos >= lo && s.pos <= hi) st.sl++; });
    const gb = ex.barrels.filter((q) => q.alive).map((q) => q.id).sort().join();
    if (gb === a.barrels || gb === b.barrels) st.bar++;
    if (ex.pickups.length === a.pk || ex.pickups.length === b.pk) st.pk++;
    const gs = g.mirror.shells.filter((s) => s.unseen).length, ha = a.shells ? a.shells.split(',').filter(Boolean).length : 0, hb = b.shells ? b.shells.split(',').filter(Boolean).length : 0;
    st.shN += Math.max(ha, hb); st.shG += Math.min(gs, Math.max(ha, hb)); st.shMax = Math.max(st.shMax, gs);
    // gate phase
    for (const gt of ex.gates) { const sg = HZ.gateState(gt, ex.clock).s, hg = ex.gates.length ? HZ.gateState(gt, a.clock).s : sg, hg2 = HZ.gateState(gt, b.clock).s; st.gn++; if (sg === hg || sg === hg2) st.gp++; }
  };
  for (const kind of ['gate', 'slider', 'barrel', 'pickup', 'shooter']) {
    const r = goto(kind), { host, guest } = r, sim = host.sim, ex = sim.exp;
    const st = { n: 0, clock: 0, sl: 0, sln: 0, bar: 0, pk: 0, shN: 0, shG: 0, shMax: 0, gn: 0, gp: 0 };
    r.onHost = () => { if (host.phase === 'play' && !host.paused) record(r); };
    r.onGuest = () => compare(r, st);
    const pr = E.parseRoom(ex.def, ex.ri);
    if (kind === 'shooter') { /* the shooter sits in the next room; stand in its line through the opening */ }
    if (kind === 'barrel') {
      run(r, 800);
      const bs = ex.barrels.filter((b) => b.alive);
      HZ.boomBarrel(sim, bs[0]);
      run(r, 1500);
      ok(ex.barrels.filter((b) => b.alive).length < bs.length, 'barrel did not blow');
    }
    if (kind === 'pickup') {
      run(r, 600);
      const k0 = ex.pickups[0], p2 = sim.players[1], p1 = sim.players[0];
      const had = ex.pickups.length;
      Object.assign(p2, { x: k0.x, y: k0.y });
      Object.assign(p1, { x: k0.x + 120 < W - 60 ? k0.x + 120 : k0.x - 120, y: k0.y });
      run(r, 400);
      ok(ex.pickups.length === had - 1 && p2.pu && p2.pu[k0.kind] > 0 && !(p1.pu && p1.pu[k0.kind] > 0), 'pickup did not go to the player who touched it');
      ok(run(r, 800, () => guestTank(r, 1) && guestTank(r, 1).pu && guestTank(r, 1).pu[k0.kind] > 0), 'guest does not show the pickup effect on P2');
      ok(!(guestTank(r, 0) && guestTank(r, 0).pu && guestTank(r, 0).pu[k0.kind] > 0), 'guest shows the pickup effect on P1');
      const g = guest.mirror.exp.pickups;
      ok(g.length === ex.pickups.length, `guest pickup count ${g.length} vs host ${ex.pickups.length}`);
      // P1 touches the next one while P2 is far away
      if (ex.pickups.length) { const k1 = ex.pickups[0]; Object.assign(p1, { x: k1.x, y: k1.y }); Object.assign(p2, { x: k1.x + (k1.x > 200 ? -140 : 140), y: k1.y }); run(r, 300); ok(p1.pu && p1.pu[k1.kind] > 0 && !(p2.pu && p2.pu[k1.kind] > 0 && k1.kind !== k0.kind), 'second pickup went to the wrong player'); }
    }
    if (kind === 'gate') {
      // a beam hits whoever stands in it
      host.invulnerable = false; sim.invulnerable = false;
      const g = ex.gates[0], rc = g.rects[0], cx = (rc.x0 + rc.x1) / 2, cy = (rc.y0 + rc.y1) / 2;
      const T = HZ.gateState(g, 0), cyc = RY.EX.GATE.cycle;
      for (const who of [0, 1]) {
        sim.players.forEach((q) => { q.alive = true; q.hp = 1; q.iframes = 0; q.exShot = null; });
        // a floor cell outside every beam for the other tank
        const safe = [];
        for (let y = 2; y < C.ROWS - 2; y++) for (let x = 2; x < C.COLS - 2; x++) if (sim.grid[y][x] === TT.FLOOR && !ex.gates.some((q) => q.rects.some((z) => x * CELL < z.x1 && (x + 1) * CELL > z.x0 && y * CELL < z.y1 && (y + 1) * CELL > z.y0)) && !ex.sl.length) safe.push([x, y]);
        const s0 = safe[0] || [2, 2];
        // find a point inside the beam that is floor
        let px = cx, py = cy;
        for (let x = Math.floor(rc.x0 / CELL); x < Math.ceil(rc.x1 / CELL); x++) { const y = Math.floor(cy / CELL); if (sim.grid[y][x] === TT.FLOOR) { px = (x + 0.5) * CELL; py = (y + 0.5) * CELL; break; } }
        Object.assign(sim.players[who], { x: px, y: py });
        Object.assign(sim.players[1 - who], { x: (s0[0] + 0.5) * CELL, y: (s0[1] + 0.5) * CELL });
        ex.clock = Math.ceil(ex.clock / cyc) * cyc - g.ph + 2 + cyc * 3;
        run(r, 120);
        ok(sim.players[1 - who].alive, `beam hit the wrong tank (P${2 - who} stood outside)`);
        ok(!sim.players[who].alive, `beam did not hit P${who + 1} standing in it`);
        if (!sim.players[who].alive || sim.status === 'lost') { run(r, 60); }
        if (sim.status === 'lost') break;
      }
    }
    run(r, 6000);
    if (kind === 'gate') ok(st.gn > 100, 'no gate comparisons');
    const pct = (a, b) => (b ? a / b : 1);
    if (kind === 'gate') ok(pct(st.gp, st.gn) > 0.95, `gate phase matched ${st.gp}/${st.gn}`);
    if (kind === 'slider') { ok(st.sln > 200 && pct(st.sl, st.sln) > 0.97, `slider position matched ${st.sl}/${st.sln}`); }
    if (kind === 'barrel') ok(pct(st.bar, st.n) > 0.97, `barrels matched ${st.bar}/${st.n}`);
    if (kind === 'pickup') ok(pct(st.pk, st.n) > 0.97, `pickups matched ${st.pk}/${st.n}`);
    ok(pct(st.clock, st.n) > 0.95 && st.n > 300, `clock matched ${st.clock}/${st.n}`);
    ok(r.exc === 0 && r.nan === 0, `${kind}: exc=${r.exc} nan=${r.nan}`);
    console.log(`  ${kind}: ${st.n} comparisons, clock ${st.clock}, slider ${st.sl}/${st.sln}, barrels ${st.bar}, pickups ${st.pk}, gates ${st.gp}/${st.gn}`);
    kinds[kind].r = r; kinds[kind].st = st;
  }
  // unseen shooters: their shots exist on both screens and the glint event reaches the guest
  {
    const r = kinds.shooter.r, { host, guest } = r, sim = host.sim, ex = sim.exp;
    const ri = kinds.shooter.ri;
    // stand in the line of fire through the opening of the room before it
    const rj = ri - 1, r2 = rig({ seed: 31 });
    launch(r2, 'exp', kinds.shooter.ei, { inv: true });
    const sim2 = r2.host.sim, ex2 = sim2.exp;
    if (rj > 0) { E.loadRoom(sim2, rj, 'restart'); r2.host.roomChange('restart'); settle(r2); }
    ok(ex2.pre.length > 0, 'shooter room has no unseen shooters');
    for (const t of sim2.tanks) if (t.team === 'e' && t.alive) S.damageTank(sim2, t, 99);
    let glints = 0;
    const hostIds = new Set(), guestIds = new Set();
    r2.onHost = () => { for (const t of sim2.shells) if (t.unseen) hostIds.add(t.id); };
    r2.onGuest = () => { for (const t of r2.guest.mirror.shells) guestIds.add(t.id); };
    const e = ex2.room.exit, tgt = pastExit(ex2);
    const q = sim2.players[0], o = sim2.players[1];
    // park both in the opening's lane, short of the exit line
    const lane = e.side === 'R' ? { x: W - 60, y: tgt.y } : e.side === 'L' ? { x: 60, y: tgt.y } : e.side === 'B' ? { x: tgt.x, y: H - 60 } : { x: tgt.x, y: 60 };
    run(r2, 400, () => !ex2.shut || ex2.shut.state === 'open');
    Object.assign(q, lane); Object.assign(o, { x: lane.x + (e.side === 'L' || e.side === 'R' ? 0 : 40), y: lane.y + (e.side === 'L' || e.side === 'R' ? 40 : 0) });
    run(r2, 9000);
    glints = r2.host.log.filter((x) => x.includes('expGlint')).length;
    ok(glints > 0, 'unseen shooter never fired a glint');
    const shared = [...hostIds].filter((i) => guestIds.has(i)).length;
    ok(hostIds.size > 0 && shared >= Math.ceil(hostIds.size * 0.8), `shooter shots: host fired ${hostIds.size}, guest saw ${shared} of them`);
    ok(r2.guest.log.filter((x) => x.includes('expGlint')).length === glints, 'glint events differ between host and guest');
    console.log(`  shooter: ${glints} glints, ${hostIds.size} shots fired, ${shared} seen by the guest`);
  }
}

// ====================================================================
if (want('e2e') || want('exp-boss')) {
  console.log('== expeditions: the boss room is winnable and the result is the same on both ==');
  const r = rig({ seed: 41 }), { host, guest } = r;
  launch(r, 'exp', 0, { inv: true });
  const sim = host.sim, ex = sim.exp;
  E.loadRoom(sim, 4, 'restart'); host.roomChange('restart');
  ok(settle(r), 'guest did not reach the boss room');
  ok(run(r, 6000, () => ex.boss && ex.boss.state === 'fight'), 'boss never started fighting');
  r.onHost = () => {
    const b = ex.boss;
    if (b && b.state === 'fight' && sim.tick % 15 === 0) for (const v of b.vents) if (v.state === 'open' && v.taken < RY.EX.BOSS.cap) { HZ.hitVent(sim, v, 1); break; }
  };
  ok(run(r, 90000, () => host.phase === 'victory' && guest.phase === 'victory'), `boss not beaten: state ${ex.state}, boss hp ${ex.boss && ex.boss.hp}, phases ${host.phase}/${guest.phase}`);
  run(r, 600);
  const hi = host.info, gi = guest.info;
  ok(ex.state === 'complete' && hi.res.won && gi.res.won, 'expedition not complete on both');
  ok(sameJSON(hi, gi), 'victory stats differ between host and guest');
  ok(guest.lives === host.lives && guest.endStatus === 'won', 'lives/endStatus differ');
  ok(r.exc === 0 && r.nan === 0, `exc=${r.exc} nan=${r.nan}`);
  console.log(`  boss beaten: ${hi.res.ticks} ticks, pk ${hi.pk}, lives ${hi.lives}`);
}

// ====================================================================
// scripted players
function bot(slot, rng) {
  const mem = { k: 0, path: null, stuck: 0, last: null };
  return (r) => {
    const host = r.host, guest = r.guest, world = slot === 0 ? host.sim : guest.mirror;
    const inp = { mx: 0, my: 0, fire: false, click: false, mine: false };
    if (!world) return inp;
    const me = slot === 0 ? host.sim && host.sim.players[0] : guest.tobj.get(guest.pids[1]);
    mem.k++;
    if (!me || !me.alive) return inp;
    const foes = world.tanks.filter((t) => t.team === 'e' && t.alive);
    let tgt = null, td = 1e9;
    for (const t of foes) { const d = dist(t, me); if (d < td) { td = d; tgt = t; } }
    const ex = world.exp, sv = world.sv;
    let gx, gy;
    if (tgt) { inp.ax = tgt.x; inp.ay = tgt.y; gx = tgt.x; gy = tgt.y; inp.fire = mem.k % 18 < 5; inp.click = mem.k % 18 === 0; }
    else if (ex && ex.room && ex.room.exit && !(ex.shut && ex.shut.state === 'closed')) {
      const p = pastExit(ex), e = ex.room.exit;
      gx = Math.min(W - CELL * 0.6, Math.max(CELL * 0.6, p.x)); gy = Math.min(H - CELL * 0.6, Math.max(CELL * 0.6, p.y));
      inp.ax = p.x; inp.ay = p.y;
      if (dist(me, { x: gx, y: gy }) < 70) { inp.mx = e.side === 'R' ? 1 : e.side === 'L' ? -1 : 0; inp.my = e.side === 'B' ? 1 : e.side === 'T' ? -1 : 0; return inp; }
    } else if (sv && sv.scraps && sv.scraps.length) { const s = sv.scraps[0]; gx = s.x; gy = s.y; inp.ax = s.x; inp.ay = s.y; }
    else { inp.mx = Math.sin(mem.k / 40 + slot) > 0 ? 1 : -1; inp.my = Math.cos(mem.k / 55) > 0 ? 1 : -1; inp.ax = me.x + inp.mx * 100; inp.ay = me.y + inp.my * 100; inp.fire = mem.k % 30 < 4; return inp; }
    if (!mem.path || mem.k % 12 === 0) {
      try { mem.path = RY.AI.astar(world, Math.floor(me.x / CELL), Math.floor(me.y / CELL), Math.max(0, Math.min(C.COLS - 1, Math.floor(gx / CELL))), Math.max(0, Math.min(C.ROWS - 1, Math.floor(gy / CELL)))) || []; } catch (e) { mem.path = []; }
    }
    while (mem.path.length && Math.hypot(mem.path[0].x - me.x, mem.path[0].y - me.y) < 12) mem.path.shift();
    const wp = mem.path[0] || { x: gx, y: gy };
    inp.mx = Math.sign(Math.round(wp.x - me.x)) * (Math.abs(wp.x - me.x) > 6 ? 1 : 0);
    inp.my = Math.sign(Math.round(wp.y - me.y)) * (Math.abs(wp.y - me.y) > 6 ? 1 : 0);
    if (rng() < 0.01) inp.mine = true;
    return inp;
  };
}

if (want('e2e')) {
  console.log('== expeditions: three runs end to end with two scripted players ==');
  for (let ei = 0; ei < E.defs().length; ei++) {
    const r = rig({ seed: 50 + ei }), { host, guest } = r;
    r.hostBot = bot(0, S.mulberry32(1 + ei)); r.guestBot = bot(1, S.mulberry32(9 + ei));
    ok(launch(r, 'exp', ei, { inv: true }), `E${ei + 1}: run did not start`);
    const sim = host.sim, ex = sim.exp;
    const rooms = [0], forced = [];
    let stall = 0, lastRi = 0, lastTick = 0;
    r.onHost = () => {
      if (host.phase !== 'play' || host.paused) return;
      const b = ex.boss;
      if (b && b.state === 'fight' && sim.tick % 15 === 0) {
        if (b.vents) { for (const v of b.vents) if (v.state === 'open' && v.taken < RY.EX.BOSS.cap) { HZ.hitVent(sim, v, 1); break; } }
        else if (!(b.trans > 0)) E.hurtBoss(sim, b, 1, null);
      }
      if (ex.ri !== lastRi) { lastRi = ex.ri; lastTick = sim.tick; rooms.push(ex.ri); }
      // the bots are not smart: after a long time in one room, push them along like a patient human would
      if (sim.tick - lastTick > 1800 && !ex.boss) {
        lastTick = sim.tick;
        const fe = sim.tanks.filter((t) => t.team === 'e' && t.alive);
        if (fe.length) { for (const t of fe) S.damageTank(sim, t, 99); forced.push(`R${ex.ri + 1}:kill`); }
        else if (!ex.slide) { Object.assign(sim.players[0], pastExit(ex)); forced.push(`R${ex.ri + 1}:exit`); }
      }
    };
    ok(run(r, 400000, () => host.phase === 'victory' && guest.phase === 'victory'), `E${ei + 1}: not completed (room ${ex.ri + 1}, state ${ex.state}, phases ${host.phase}/${guest.phase})`);
    run(r, 1000);
    ok(rooms.join() === '0,1,2,3,4', `E${ei + 1}: rooms visited ${rooms}`);
    ok(r.exc === 0 && r.nan === 0, `E${ei + 1}: exc=${r.exc} nan=${r.nan}`);
    ok(r.bad.length === 0, `E${ei + 1}: players off the floor: ${r.bad.slice(0, 3)}`);
    const hl = host.log, gl = guest.log;
    ok(hl.length === gl.length && hl.every((x, i) => x === gl[i]) && guest.stats.evDup === 0 && guest.stats.evGap === 0, `E${ei + 1}: event streams differ: host ${hl.length} guest ${gl.length} dup ${guest.stats.evDup} gap ${guest.stats.evGap}`);
    ok(sameJSON(host.info, guest.info), `E${ei + 1}: final stats differ`);
    console.log(`  E${ei + 1} ${ex.def.name}: complete in ${sim.tick} ticks, ${hl.length} events, forced [${forced.join(' ')}], pk ${host.info.pk}`);
  }
}

// ====================================================================
const lastRes = {};
if (want('sv') || want('cards')) {
  console.log('== survival: scaling, credit, shop, revive, end of run, leaderboards ==');
  const mkRun = (arena, seed) => { const r = rig({ seed }); launch(r, 'sv', arena, { inv: false }); return r; };
  // scaling
  {
    const seed = 777;
    let all = true, lo = 9, hi = 0;
    for (let w = 1; w <= 12; w++) {
      const a = V.plan(seed, w, 1).list.length, b = V.plan(seed, w, CP.SV_SCALE).list.length, k = b / a;
      lo = Math.min(lo, k); hi = Math.max(hi, k);
      if (!(b > a)) all = false;
    }
    ok(all && lo > 1.1 && hi < 1.9, `plan scaling ${lo.toFixed(2)}..${hi.toFixed(2)}`);
    const r = mkRun(0, 61), sv = r.host.sim.sv;
    ok(sv.coop && sv.pl.length === 2 && sameJSON(sv.plan, V.plan(sv.seed, 1, CP.SV_SCALE)), 'wave 1 plan is not the scaled plan');
    ok(sv.plan.list.length > V.plan(sv.seed, 1, 1).list.length, 'wave not larger than solo');
    const old = CP.SV_SCALE; CP.SV_SCALE = 2;
    const r2 = mkRun(1, 62);
    ok(r2.host.sim.sv.plan.list.length > r.host.sim.sv.plan.list.length || r2.host.sim.sv.plan.list.length >= V.plan(r2.host.sim.sv.seed, 1, 1.4).list.length, 'the scaling number is not the knob');
    CP.SV_SCALE = old;
    console.log(`  scale ${CP.SV_SCALE}: waves ${lo.toFixed(2)}x..${hi.toFixed(2)}x of solo over waves 1-12; wave 1 has ${sv.plan.list.length} vs ${V.plan(sv.seed, 1, 1).list.length}`);
  }
  // credit, shop, countdown, revive, end of run
  {
    const r = mkRun(2, 63), { host, guest } = r, sim = host.sim, sv = sim.sv, [p1, p2] = sim.players;
    run(r, 400);
    ok(guest.kind === 'sv' && guest.mirror.sv && guest.mirror.sv.coop, 'guest mirror is not a survival mirror');
    // kill credit: a P2 shell kills a sentry that sits next to P1
    const freeAt = (x, y) => { sim.grid[Math.floor(y / CELL)][Math.floor(x / CELL)] = TT.FLOOR; };
    for (const t of sim.tanks) if (t.team === 'e') S.damageTank(sim, t, 99);
    sv.queue.length = 0; sv.portals.length = 0;
    const cell = sv.cells[5], ex0 = (cell.cx + 0.5) * CELL, ey0 = (cell.cy + 0.5) * CELL;
    Object.assign(p1, { x: ex0 + 60, y: ey0 }); Object.assign(p2, { x: ex0 - 60, y: ey0 });
    const tgt = S.addTank(sim, 'sentry', ex0, ey0, 'e'); tgt.frozen = true; tgt.grace = 999;
    const shell = S.spawnShell(sim, { x: ex0 - 30, y: ey0, ang: 0, speed: 8, ric: 0, owner: p2.id, team: 'p', kind: 'shell' });
    const k0 = [sv.pl[0].score, sv.pl[1].score, sv.score];
    run(r, 600);
    const kills = sv.pl.map((q) => Object.values(q.kills).reduce((a, b) => a + b, 0));
    ok(!tgt.alive && kills[1] >= 1 && kills[0] === 0, `kill credit: P1 ${kills[0]} P2 ${kills[1]} (target alive=${tgt.alive})`);
    ok(sv.pl[1].combo >= 1 && sv.pl[0].combo === 0, `combo per player: ${sv.pl[0].combo}/${sv.pl[1].combo}`);
    // P1 is nearer to the scrap but P2 gets the points
    Object.assign(p1, { x: ex0 + 28, y: ey0 });
    run(r, 4000, () => sv.pl[1].score > k0[1]);
    ok(sv.pl[1].score > k0[1] && sv.pl[0].score === k0[0], `scraps credited to the killer: P1 ${k0[0]}->${sv.pl[0].score}, P2 ${k0[1]}->${sv.pl[1].score}`);
    ok(run(r, 1500, () => guest.mirror.sv.pl[1].score === sv.pl[1].score && guest.mirror.sv.pl[0].score === sv.pl[0].score), `guest scores differ: ${guest.mirror.sv.pl.map((q) => q.score)} vs ${sv.pl.map((q) => q.score)}`);
    ok(sv.score >= sv.pl[1].score && guest.mirror.sv.score === sv.score, 'team score');
    // a down tank returns next wave
    S.damageTank(sim, p2, 99);
    run(r, 300);
    ok(!p2.alive && sim.status === 'play', 'one down ended the run');
    ok(run(r, 800, () => !guest.partnerAlive() || !guest.ownAlive()), 'guest does not see the down tank');
    // clear the wave
    host.invulnerable = false;
    const wave = sv.wave;
    r.onHost = () => { if (sv.phase === 'active' || sv.phase === 'breather') for (const t of sim.tanks) if (t.team === 'e' && t.alive) { sim.cause = p1.id; S.damageTank(sim, t, 99); } };
    ok(run(r, 90000, () => host.shop && guest.shop && guest.shop.wave === wave), `shop did not open on both (phase ${sv.phase})`);
    r.onHost = null;
    const sh = host.shop;
    ok(sh.offers[0].length >= 2 && sh.offers[1].length >= 2 && sh.offers[0].length <= 3, `offers: ${sh.offers.map((o) => o.length)}`);
    ok(sameJSON(guest.shop.offers, sh.offers), 'guest sees different offers');
    ok(sh.left > 0 && sh.left <= CP.CARD_T, 'countdown not running');
    const left0 = guest.shop.left;
    run(r, 3000);
    ok(guest.shop && guest.shop.left < left0 && Math.abs(guest.shop.left - host.shop.left) < 40, `countdown not in step: host ${host.shop.left}, guest ${guest.shop.left}`);
    // the guest buys
    const before = JSON.stringify(sim.players[1].def), upBefore = Object.assign({}, sv.pl[1].up);
    const pickIdx = 1, pickId = sh.offers[1][pickIdx];
    guest.pick(pickIdx);
    ok(run(r, 2000, () => sv.pl[1].up[pickId] === 1 && guest.shop && guest.shop.ready[1]), 'guest purchase not applied on the host');
    ok(!sameJSON(upBefore, sv.pl[1].up) && sv.pl[1].picked.includes(pickId) && sv.pl[0].picked.length === 0, 'purchase applied to the wrong tank');
    ok(guest.shop.up[1][pickId] === 1 && host.shop.pick[1] === pickIdx && guest.shop.pick[1] === pickIdx, 'purchase not shown on both');
    ok(host.shop && !host.shop.ready[0] && sim.sv.wave === wave, 'wave started although the host has not confirmed');
    // the host buys too: the wave starts without waiting for the countdown
    ok(host.shopPick(0, 0) && true, 'host pick failed');
    ok(run(r, 3000, () => !host.shop && sv.wave === wave + 1 && guest.shop === null), `wave did not start when both confirmed: wave ${sv.wave}, shop ${!!host.shop}/${!!guest.shop}`);
    ok(p2.alive && p2.hp >= 1 && onFloor(sim, p2), 'down tank did not return next wave');
    ok(run(r, 1500, () => guest.ownAlive() && guest.partnerAlive() && guest.mirror.sv.wave === wave + 1), 'guest does not see both tanks alive in the next wave');
    ok(sv.plan.list.length === V.plan(sv.seed, wave + 1, CP.SV_SCALE).list.length && guest.mirror.sv.plan.list.length === sv.plan.list.length, 'next wave composition');
    // the countdown alone starts the next wave
    r.onHost = () => { if (sv.phase === 'active' || sv.phase === 'breather') for (const t of sim.tanks) if (t.team === 'e' && t.alive) { sim.cause = p2.id; S.damageTank(sim, t, 99); } };
    ok(run(r, 90000, () => host.shop && guest.shop && guest.shop.wave === wave + 1), 'second shop did not open');
    r.onHost = null;
    const t0 = host.phaseT;
    ok(run(r, 40000, () => !host.shop && sv.wave === wave + 2 && guest.shop === null), `countdown did not start the wave: shop ${!!host.shop}, left ${host.shop && host.shop.left}`);
    const waited = host.phaseT - t0;
    ok(sv.pl[0].picked.length === 1 && sv.pl[1].picked.length === 1, `unconfirmed players got an upgrade: ${sv.pl[0].picked.length}/${sv.pl[1].picked.length}`);
    ok(waited >= CP.CARD_T - 120 && waited <= CP.CARD_T + 240, `countdown length ${waited} ticks vs ${CP.CARD_T}`);
    // both down ends the run on both
    host.invulnerable = false;
    run(r, 500);
    S.damageTank(sim, p1, 99);
    S.damageTank(sim, p2, 99);
    ok(run(r, 20000, () => host.phase === 'over' && guest.phase === 'over'), `run did not end on both: ${host.phase}/${guest.phase} status ${sim.status}`);
    run(r, 600);
    const hi = host.info, gi = guest.info;
    ok(sameJSON(hi.res, gi.res) && hi.res.coop && hi.res.wave === sv.wave, 'end results differ');
    const key = `ry_svco_${V.ARENAS[2].id}`;
    for (const [who, store] of [['host', r.hs], ['guest', r.gs]]) {
      const l = JSON.parse(store.getItem(key) || 'null');
      ok(Array.isArray(l) && l.length === 1 && l[0].score === sv.score && l[0].wave === sv.wave && sameJSON(l[0].p, sv.pl.map((q) => q.score)), `${who}: co-op board entry ${JSON.stringify(l)}`);
      ok(store.getItem(`ry_sv_${V.ARENAS[2].id}`) === null, `${who}: the solo board was touched`);
    }
    ok(r.exc === 0 && r.nan === 0, `exc=${r.exc} nan=${r.nan}`);
    const hl = host.log, gl = guest.log;
    ok(hl.length === gl.length && hl.every((x, i) => x === gl[i]) && guest.stats.evDup === 0 && guest.stats.evGap === 0, `event streams differ ${hl.length}/${gl.length}`);
    console.log(`  waves reached ${sv.wave}, team score ${sv.score}, P1/P2 scraps ${sv.pl.map((q) => q.score)}, countdown ${waited} ticks, board ${key}`);
    lastRes.sv = r;
  }
}

// ====================================================================
if (want('sv-e2e') || want('e2e')) {
  console.log('== survival: six waves in each arena with two scripted players ==');
  for (let a = 0; a < V.ARENAS.length; a++) {
    const r = rig({ seed: 70 + a }), { host, guest } = r;
    r.hostBot = bot(0, S.mulberry32(3 + a)); r.guestBot = bot(1, S.mulberry32(5 + a));
    ok(launch(r, 'sv', a, { inv: true }), `${V.ARENAS[a].name}: run did not start`);
    const sim = host.sim, sv = sim.sv;
    let tw = 0, forced = 0, picks = [0, 0]; r.hk = 0;
    r.onHost = () => {
      if (host.phase !== 'play') return;
      if (host.shop) {
        const sh = host.shop;
        if (++r.hk % 40 === 0) { if (!sh.ready[0] && sh.offers[0].length) { host.shopPick(0, sim.tick % sh.offers[0].length); picks[0]++; } }
        return;
      }
      if (sv.wave !== tw) { tw = sv.wave; r.waveTick = sim.tick; }
      if (sim.tick - r.waveTick > 2400 && sv.phase === 'active') { r.waveTick = sim.tick; forced++; for (const t of sim.tanks) if (t.team === 'e' && t.alive) { sim.cause = sim.players[0].id; S.damageTank(sim, t, 99); } }
    };
    r.onGuest = () => { if (guest.shop && !guest.shop.ready[1] && guest.shop.offers[1].length && r.tG % 700 < 20) { guest.pick((r.tG | 0) % guest.shop.offers[1].length); picks[1]++; } };
    ok(run(r, 600000, () => sv.wave >= 7), `${V.ARENAS[a].name}: only reached wave ${sv.wave} (phase ${sv.phase})`);
    // finish: both go down so the run ends with results on both
    host.invulnerable = false; sim.invulnerable = false;
    for (const p of sim.players) S.damageTank(sim, p, 99);
    ok(run(r, 20000, () => host.phase === 'over' && guest.phase === 'over'), `${V.ARENAS[a].name}: run did not end (${host.phase}/${guest.phase})`);
    run(r, 800);
    ok(r.exc === 0 && r.nan === 0, `${V.ARENAS[a].name}: exc=${r.exc} nan=${r.nan}`);
    ok(r.bad.length === 0, `${V.ARENAS[a].name}: off the floor ${r.bad.slice(0, 3)}`);
    const hl = host.log, gl = guest.log;
    ok(hl.length === gl.length && hl.every((x, i) => x === gl[i]) && guest.stats.evDup === 0 && guest.stats.evGap === 0, `${V.ARENAS[a].name}: event streams differ ${hl.length}/${gl.length} dup ${guest.stats.evDup} gap ${guest.stats.evGap}`);
    ok(sameJSON(host.info, guest.info), `${V.ARENAS[a].name}: final stats differ`);
    const res = host.info.res;
    ok(res.pl[0].killTotal + res.pl[1].killTotal === res.killTotal && res.pl[0].killTotal > 0 && res.pl[1].killTotal > 0, `${V.ARENAS[a].name}: kills per player ${res.pl.map((q) => q.killTotal)} of ${res.killTotal}`);
    console.log(`  ${V.ARENAS[a].name}: wave ${res.wave}, cleared ${res.cleared}, kills ${res.pl.map((q) => q.killTotal)}, scraps ${res.pl.map((q) => q.score)}, picks ${picks}, forced ${forced}, ${hl.length} events`);
  }
}

// ====================================================================
if (want('cards')) {
  console.log('== end cards: what is drawn equals the session stats, for host and guest ==');
  const ui = RY.Coop.ui, ctx = env.ctx;
  const TOTAL = RY.LEVELS.length;
  const texts = () => env.texts.map((t) => ({ s: t.s, x: t.x, y: t.y }));
  const draw = (sess) => { ui.sess = sess; ui.page = 'game'; ui.phaseT = 200; ui.t = 200; env.texts.length = 0; RY.Coop.draw(ctx); return texts(); };
  const rowOf = (ts, label) => { const t = ts.filter((q) => q.s === label).pop(); return t ? ts.filter((q) => Math.abs(q.y - t.y) < 2 && q !== t).sort((a, b) => a.x - b.x).map((q) => q.s) : null; };
  const has = (ts, s) => ts.some((q) => q.s === s);
  const nm = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  // Campaign: clear card, game over, victory
  {
    const r = rig({ seed: 81 }), { host, guest } = r;
    connect(r);
    host.invulnerable = true; host.startRun();
    r.confirm = () => host.phase === 'intro' && host.phaseT > 30;
    run(r, 6000, () => host.phase === 'play' && guest.phase === 'play');
    r.confirm = null;
    host.mk = [3, 5];
    for (const t of host.sim.tanks) if (t.team === 'e' && t.alive) { host.sim.cause = host.sim.players[1].id; S.damageTank(host.sim, t, 99); }
    ok(run(r, 8000, () => host.phase === 'clear' && guest.phase === 'clear' && guest.info && guest.info.info), 'clear card data missing');
    run(r, 500);
    for (const [who, sess] of [['host', host], ['guest', guest]]) {
      const ts = draw(sess), ci = host.clearInfo;
      ok(has(ts, 'MISSION CLEAR'), `campaign ${who}: the mission-clear card is not drawn`);
      ok(has(ts, `Mission ${ci.mission + 1}: ${RY.LEVELS[ci.mission].name}`), `campaign ${who}: mission title`);
      const pk = ci.mk;
      for (const [i, n] of pk.entries()) ok(has(ts, `${n} kill${n === 1 ? '' : 's'}`), `campaign ${who}: P${i + 1} kills ${n} not shown`);
      const tally = ts.filter((q) => /^x\d+$/.test(q.s)).map((q) => +q.s.slice(1)).sort((a, b) => a - b);
      const truth = Object.values(ci.kills).sort((a, b) => a - b);
      ok(sameJSON(tally, truth) && truth.length > 0, `campaign ${who}: tally ${tally} vs ${truth}`);
    }
    // game over: carry on to the next mission, then lose both tanks on the last life
    host.lives = 1;
    r.confirm = () => (host.phase === 'intro' || host.phase === 'clear') && host.phaseT > 70;
    run(r, 9000, () => host.phase === 'play' && guest.phase === 'play' && host.mission === 1);
    r.confirm = null;
    host.invulnerable = false; host.sim.invulnerable = false;
    host.pk = [7, 2]; host.kills = { sentry: 4, drifter: 2, twin: 1 };
    for (const p of host.sim.players) S.damageTank(host.sim, p, 99);
    host.sim.players[0].alive = host.sim.players[1].alive = false;
    ok(run(r, 12000, () => host.phase === 'gameover' && guest.phase === 'gameover'), `campaign game over not reached: ${host.phase}/${guest.phase}`);
    run(r, 500);
    for (const [who, sess] of [['host', host], ['guest', guest]]) {
      const ts = draw(sess), info = host.info;
      ok(has(ts, 'GAME OVER') && has(ts, `MISSIONS CLEARED: ${host.cleared} / ${TOTAL}`), `campaign ${who}: game over header/cleared (${ts.filter((q) => /CLEARED/.test(q.s)).map((q) => q.s)})`);
      ok(!has(ts, 'No hostiles recorded') || Object.keys(host.kills).length === 0, `campaign ${who}: shows "No hostiles recorded" although ${Object.keys(host.kills).length} types were killed`);
      for (const [i, n] of host.pk.entries()) ok(has(ts, `${n} kill${n === 1 ? '' : 's'}`), `campaign ${who}: P${i + 1} kills ${n} not shown`);
      const tally = ts.filter((q) => /^x\d+$/.test(q.s)).map((q) => +q.s.slice(1)).sort((a, b) => a - b), truth = Object.values(host.kills).sort((a, b) => a - b);
      ok(sameJSON(tally, truth), `campaign ${who}: tally ${tally} vs ${truth}`);
      ok(host.pk[0] + host.pk[1] > 0 || truth.length === 0, 'no kills recorded at all');
    }
    console.log(`  campaign clear + game over drawn identically for host and guest (pk ${host.pk})`);
  }
  // Expedition end cards
  for (const won of [true, false]) {
    const r = rig({ seed: 82 + (won ? 1 : 0) }), { host, guest } = r;
    launch(r, 'exp', 2, { inv: !won ? false : true });
    const sim = host.sim, ex = sim.exp;
    // give both players some history
    host.pk[0] = 4; host.pk[1] = 7; host.run.downs = [1, 2]; host.run.pickups = [3, 0];
    if (won) { E.loadRoom(sim, 4, 'restart'); host.roomChange('restart'); settle(r); ok(run(r, 6000, () => ex.boss && ex.boss.state === 'fight'), 'boss'); r.onHost = () => { const b = ex.boss; if (b && b.state === 'fight' && sim.tick % 15 === 0) for (const v of b.vents) if (v.state === 'open' && v.taken < EX.BOSS.cap) { HZ.hitVent(sim, v, 1); break; } }; }
    else { ex.lives = 1; host.invulnerable = false; sim.invulnerable = false; run(r, 200); for (const p of sim.players) S.damageTank(sim, p, 99); }
    const ph = won ? 'victory' : 'gameover';
    ok(run(r, 90000, () => host.phase === ph && guest.phase === ph), `expedition ${ph} not reached (${host.phase}/${guest.phase})`);
    run(r, 500);
    for (const [who, sess] of [['host', host], ['guest', guest]]) {
      const ts = draw(sess), res = host.info.res, tag = `expedition ${ph} ${who}`;
      ok(has(ts, won ? 'EXPEDITION COMPLETE' : 'EXPEDITION LOST'), `${tag}: title`);
      ok(rowOf(ts, 'KILLS') && sameJSON(rowOf(ts, 'KILLS'), host.info.pk.map(String)), `${tag}: kills row ${rowOf(ts, 'KILLS')} vs ${host.info.pk}`);
      const tl = ts.filter((q) => q.s === 'TANKS LOST');
      ok(tl.length === 2, `${tag}: tanks lost rows ${tl.length}`);
      const per = tl.map((t) => ts.filter((q) => Math.abs(q.y - t.y) < 2 && q !== t).map((q) => q.s));
      ok(per.some((v) => sameJSON(v, res.downs.map(String))) && per.some((v) => sameJSON(v, [String(res.deaths)])), `${tag}: tanks lost ${JSON.stringify(per)} vs ${res.downs}/${res.deaths}`);
      ok(sameJSON(rowOf(ts, 'PICKUPS'), res.pickups.map(String)), `${tag}: pickups ${rowOf(ts, 'PICKUPS')}`);
      ok(sameJSON(rowOf(ts, 'TIME'), [E.UI.fmt(res.ticks / 60)]), `${tag}: time ${rowOf(ts, 'TIME')} vs ${E.UI.fmt(res.ticks / 60)}`);
      if (won) ok(sameJSON(rowOf(ts, 'LIVES LEFT'), [String(host.info.lives)]), `${tag}: lives left ${rowOf(ts, 'LIVES LEFT')}`);
      else ok(sameJSON(rowOf(ts, 'FURTHEST ROOM'), [`${Math.min(5, res.ri)} of 5`]), `${tag}: furthest room ${rowOf(ts, 'FURTHEST ROOM')}`);
    }
  }
  console.log('  expedition end cards (complete and lost) drawn identically for host and guest');
  // Survival end card from the run in the sv section (or a fresh one)
  {
    let r = lastRes.sv;
    if (!r) { r = rig({ seed: 90 }); launch(r, 'sv', 1, { inv: false }); run(r, 600); const sim = r.host.sim; sim.sv.pl[0].kills = { sentry: 5, twin: 2 }; sim.sv.pl[1].kills = { sentry: 3 }; sim.sv.pl[0].score = 1234; sim.sv.pl[1].score = 56; sim.sv.score = 1290; for (const p of sim.players) S.damageTank(sim, p, 99); run(r, 20000, () => r.host.phase === 'over' && r.guest.phase === 'over'); run(r, 600); }
    const { host, guest } = r;
    ok(host.phase === 'over' && guest.phase === 'over', 'survival end phase');
    for (const [who, sess] of [['host', host], ['guest', guest]]) {
      const ts = draw(sess), res = host.info.res, tag = `survival ${who}`;
      ok(has(ts, 'RUN OVER') || has(ts, 'NEW CO-OP BEST'), `${tag}: title`);
      ok(sameJSON(rowOf(ts, 'WAVE REACHED'), [String(res.wave)]) && sameJSON(rowOf(ts, 'TEAM SCORE'), [nm(res.score)]) && sameJSON(rowOf(ts, 'WAVES CLEARED'), [String(res.cleared)]), `${tag}: team rows ${rowOf(ts, 'WAVE REACHED')} ${rowOf(ts, 'TEAM SCORE')} ${rowOf(ts, 'WAVES CLEARED')}`);
      ok(sameJSON(rowOf(ts, 'KILLS'), res.pl.map((q) => String(q.killTotal))), `${tag}: kills ${rowOf(ts, 'KILLS')} vs ${res.pl.map((q) => q.killTotal)}`);
      ok(sameJSON(rowOf(ts, 'SCRAPS'), res.pl.map((q) => nm(q.score))), `${tag}: scraps ${rowOf(ts, 'SCRAPS')} vs ${res.pl.map((q) => q.score)}`);
      ok(sameJSON(rowOf(ts, 'TANKS LOST'), res.downs.map(String)), `${tag}: tanks lost ${rowOf(ts, 'TANKS LOST')}`);
      ok(sameJSON(rowOf(ts, 'LONGEST COMBO'), res.pl.map((q) => String(q.bestCombo))), `${tag}: combo ${rowOf(ts, 'LONGEST COMBO')}`);
      const board = ts.filter((q) => /^\d[\d,]*$/.test(q.s) && q.x > 500 && q.x < 700 && q.y > 190 && q.y < 330).map((q) => q.s);
      ok(board.includes(nm(res.score)), `${tag}: leaderboard row ${board}`);
    }
    console.log('  survival end card drawn identically for host and guest');
  }
}

console.log(failures ? `\nCOOP MODES FAILED (${failures} of ${checks} checks)` : `\nCOOP MODES PASSED (${checks} checks)`);
process.exit(failures ? 1 : 0);
