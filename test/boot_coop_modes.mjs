// Boot flow for co-op Expeditions and Survival through the real menus, with the stubbed DOM of the other boot tests.
// The WebRTC transport is replaced by an in-memory loopback so a second, headless guest can join.
import { boot } from './coop_env.mjs';

const env = boot();
const { RY, vt } = env;
const S = RY.Sim, N = RY.Net, CN = RY.CoopNet, V = RY.Survival, E = RY.Expedition, TEXT = () => env.texts.map((t) => t.s);
const must = (c, m) => { if (!c) throw new Error(m); };
let checks = 0;
const ok = (c, m) => { checks++; must(c, m); };

const menu = () => RY.Main.menu;
const ids = () => RY.Menu.items().map((q) => q.id);
const pick = (id) => { for (let i = 0; i < 20 && menu().sel !== id; i++) env.key('ArrowDown'); must(menu().sel === id, 'could not reach menu item ' + id); env.key('Enter'); };
const ui = () => RY.Coop.ui;
const rect = (id) => { const r = RY.Coop.rects().find((q) => q.id === id); must(r, `no co-op rect ${id} on page ${ui().page}`); return r; };
const click = (id) => {
  const r = rect(id), x = r.x + r.w / 2, y = r.y + r.h / 2;
  env.fire('mousemove', 'canvas', { clientX: x, clientY: y }); env.run(3);
  env.fire('mousedown', 'canvas', { clientX: x, clientY: y }); env.fire('mouseup', 'window', {}); env.run(3);
};
const drawnText = () => { env.texts.length = 0; env.run(2); return TEXT().join('|'); };

// loopback transport: the UI's Net.host() hands the host side to the session, the test owns the guest side
const lb = N.loopback({ latency: 60, jitter: 20, loss: 0.03, rng: S.mulberry32(5) });
let guest = null, hosting = false, pending = null;
RY.Net.host = (h) => {
  hosting = true;
  const ctl = { code: 'LOOPBK', cancel() { hosting = false; } };
  h.status('waiting', 'LOOPBK');
  pending = { h, n: 6 };
  return ctl;
};
let gk = 0, gInp = { mx: 0, my: 0, fire: false, click: false }, shopNoteN = 0;
const frame = (n) => env.run(n || 1, () => {
  lb.pump(vt.now);
  if (pending && --pending.n <= 0) { const h = pending.h; pending = null; if (hosting) h.ready(lb.a); }
  if (guest) { guest.tick(vt.now + 5, gInp); shopNoteN += guest.takeNotes().filter((n) => n.type === 'shop').length; }
});
const wait = (cond, max, what) => { for (let i = 0; i < max; i++) { if (cond()) return true; frame(); } throw new Error('timeout waiting for ' + what + `; page=${ui().page} phase=${ui().sess && ui().sess.phase}`); };
const host = () => ui().sess;

frame(30);
must(RY.Main.state === 'title', 'expected title');
env.fire('mousemove', 'canvas', { clientX: 700, clientY: 300 }); env.fire('mousedown', 'canvas', {}); env.fire('mouseup', 'window', {});
frame(60);
ok(RY.Main.state === 'menu' && ids().includes('coop'), 'menu with Co-op Online');
ok(/Expeditions or Survival/.test(RY.Menu.get('coop').sub), 'Co-op subtitle does not mention the new modes: ' + RY.Menu.get('coop').sub);
ok(RY.HowTo.sections().some((q) => q.id === 'coop'), 'How to Play page for co-op');

// ---- Co-op -> Host -> partner joins
pick('coop');
wait(() => RY.Main.state === 'coop', 120, 'co-op state'); frame(20);
ok(ui().page === 'lobby', 'co-op lobby page');
click('host'); frame(5);
wait(() => ui().sess, 200, 'session on the host');
guest = new CN.Guest(lb.b, { log: true, store: { getItem: () => null, setItem() {} } });
wait(() => guest.version === CN.VERSION, 300, 'hello');
ok(ui().page === 'host' && host().connected, 'host lobby with a partner');
ok(/Campaign/.test(drawnText()) && /Expedition/.test(drawnText()) && /Survival/.test(drawnText()), 'mode picker not drawn');

// ---- choose Expedition: the guest sees it live
click('exp'); frame(30);
ok(host().mode === 'exp' && guest.hostMode === 'exp', `Expedition not chosen: host ${host().mode} guest ${guest.hostMode}`);
ok(/EXPEDITION/.test(drawnText()), 'expedition label missing');
click('next'); frame(40);
ok(guest.hostSel === 1 && host().cur() === 1, `expedition 2 not chosen: ${guest.hostSel}`);
click('prev'); frame(40);
ok(guest.hostSel === 0, 'prev did not return to expedition 1');
// ---- choose Survival, then arena 2
click('sv'); frame(30);
ok(host().mode === 'sv' && guest.hostMode === 'sv', 'Survival not chosen');
click('next'); frame(40);
ok(guest.hostSel === 1 && host().cur() === 1 && /ARENA/.test(drawnText()), 'arena not chosen');
// keyboard path
env.key('ArrowUp'); frame(30);
ok(host().mode === 'exp' && guest.hostMode === 'exp', 'Up did not step back to Expeditions');

// ---- start the expedition, play a little, leave room 1
click('start');
wait(() => ui().page === 'game' && host().kind === 'exp', 100, 'expedition start');
wait(() => guest.kind === 'exp' && guest.phase === 'intro', 200, 'guest intro');
ok(/CO-OP EXPEDITION/.test(drawnText()), 'intro card not drawn');
env.key('Enter');
wait(() => host().phase === 'play' && guest.phase === 'play', 400, 'play phase');
frame(120);
let sim = host().sim, ex = sim.exp;
host().invulnerable = true; sim.invulnerable = true;
gInp = { mx: 1, my: 0, ax: 800, ay: 300, fire: true, click: false };
frame(120);
ok(/ROOM 1\/5/.test(drawnText()), 'HUD not drawn');
for (const t of sim.tanks) if (t.team === 'e' && t.alive) S.damageTank(sim, t, 99);
wait(() => !ex.shut || ex.shut.state === 'open', 600, 'room 1 open');
const ext = ex.room.exit, mid = (ext.at + ext.n / 2) * 40;
Object.assign(sim.players[1], { x: 26 * 40 + 6, y: mid });
wait(() => ex.ri === 1, 200, 'room transition');
wait(() => guest.xr.ri === 1 && !guest.slideT, 400, 'guest in room 2');
frame(60);
ok(RY.Coop.debug().players.every((p) => p && p.alive), 'both players alive in room 2');
ok(/ROOM 2\/5/.test(drawnText()), 'room 2 HUD');
// pause from the host and resume
env.key('KeyP'); frame(10);
ok(host().paused && /PAUSED/.test(drawnText()), 'pause not shown');
env.key('KeyP'); frame(10);
ok(!host().paused, 'resume');
// end of the run: both down on the last life
ex.lives = 1; host().invulnerable = false; sim.invulnerable = false;
for (const p of sim.players) S.damageTank(sim, p, 99);
wait(() => host().phase === 'gameover' && guest.phase === 'gameover', 800, 'game over');
frame(60);
{
  const t = drawnText();
  ok(/EXPEDITION LOST/.test(t) && /KILLS/.test(t) && /TANKS LOST/.test(t), 'expedition end card: ' + t.slice(0, 200));
}
env.key('Enter');
wait(() => ui().page === 'host' && host().kind === 'campaign' && host().phase === 'lobby', 400, 'back to the host lobby');
wait(() => guest.phase === 'lobby', 400, 'guest back in the lobby');
frame(20);
ok(host().mode === 'exp' && /Expedition/.test(drawnText()), 'lobby after the run');

// ---- Survival: start without reconnecting, clear a wave, pick upgrades
click('sv'); frame(30);
click('start');
wait(() => ui().page === 'game' && host().kind === 'sv', 100, 'survival start');
wait(() => guest.kind === 'sv' && guest.phase === 'intro', 200, 'guest sv intro');
ok(/CO-OP SURVIVAL/.test(drawnText()), 'survival intro');
env.key('Enter');
wait(() => host().phase === 'play' && guest.phase === 'play', 400, 'sv play');
sim = host().sim;
host().invulnerable = true; sim.invulnerable = true;
frame(200);
ok(/WAVE 01/.test(drawnText()) && /TEAM SCORE/.test(drawnText()), 'survival HUD');
for (let i = 0; i < 6000 && !host().shop; i++) { for (const t of sim.tanks) if (t.team === 'e' && t.alive) { sim.cause = sim.players[0].id; S.damageTank(sim, t, 99); } frame(); }
ok(host().shop && host().shop.offers[0].length >= 2, 'shop did not open');
wait(() => guest.shop, 200, 'guest shop');
frame(70);
{
  const t = drawnText();
  ok(/Choose your upgrade/.test(t) && /NEXT WAVE IN/.test(t) && /P2 OFFER/.test(t), 'shop screen: ' + t.slice(0, 200));
}
const notesBefore = shopNoteN;
env.key('Digit1'); frame(10);
ok(host().shop && host().shop.ready[0] && host().sim.sv.pl[0].picked.length === 1, 'host pick by key 1');
wait(() => guest.shop && guest.shop.ready[0], 200, 'guest sees the host pick');
ok(shopNoteN === notesBefore, "a partner's pick must not reset the guest's own card selection");
ok(/Waiting for your partner/.test(drawnText()), 'host waits for partner');
guest.pick(0); frame(10);
wait(() => !host().shop && sim.sv.wave === 2, 400, 'wave 2 after both picked');
wait(() => guest.shop === null && guest.mirror.sv.wave === 2, 400, 'guest sees wave 2');
frame(60);
// end the run: both down
host().invulnerable = false; sim.invulnerable = false;
for (const p of sim.players) S.damageTank(sim, p, 99);
wait(() => host().phase === 'over' && guest.phase === 'over', 800, 'sv over');
frame(60);
{
  const t = drawnText();
  ok(/RUN OVER|NEW CO-OP BEST/.test(t) && /WAVE REACHED/.test(t) && /LONGEST COMBO/.test(t), 'survival end card: ' + t.slice(0, 200));
}
env.key('Enter');
wait(() => ui().page === 'host' && host().phase === 'lobby', 400, 'sv back to lobby');
wait(() => guest.phase === 'lobby', 400, 'guest back in lobby');
ok(host().mode === 'sv' && Object.keys(JSON.parse(vt.now && (env.store.get('ry_svco_' + V.ARENAS[1].id) || '[]'))).length === 1, 'co-op board entry written to local storage');
ok(env.store.get('ry_sv_' + V.ARENAS[1].id) == null, 'solo board untouched');

// ---- a Campaign mission from the same lobby, then leave
click('campaign'); frame(30);
ok(host().mode === 'campaign' && guest.hostMode === 'campaign', 'campaign chosen again');
click('start');
wait(() => ui().page === 'game' && host().kind === 'campaign' && guest.phase === 'intro', 300, 'campaign start');
env.key('Enter');
wait(() => host().phase === 'play', 300, 'campaign play'); frame(60);
env.key('KeyP'); frame(5); env.key('KeyQ');
wait(() => RY.Main.state === 'menu', 400, 'back to the menu');
console.log(`BOOT COOP MODES PASSED (${checks} checks)`);
process.exit(0);
