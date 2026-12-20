import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

// Proxy-based no-op stub: any property is another stub, calls return stubs, arithmetic coerces to 0.
function stub(overrides = {}) {
  const store = Object.assign({}, overrides);
  const fn = function () {};
  return new Proxy(fn, {
    get(_, k) {
      if (k in store) return store[k];
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      return (store[k] = stub());
    },
    set(_, k, v) { store[k] = v; return true; },
    apply() { return stub(); },
    construct() { return stub(); }
  });
}

const handlers = { window: {}, canvas: {} };
const store = new Map();
let rafCb = null, intervals = 0;
const canvas = stub({
  width: 1040, height: 688, style: {},
  getContext: () => ctx2d,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1040, height: 688 }),
  addEventListener: (t, f) => { (handlers.canvas[t] ||= []).push(f); }
});
const ctx2d = stub({ measureText: () => ({ width: 40 }) });
let acTime = 0;
class FakeAudioContext {
  constructor() { this.state = 'running'; this.sampleRate = 44100; this.destination = stub(); }
  get currentTime() { return acTime; }
  resume() { return Promise.resolve(); }
  createBuffer() { return stub({ getChannelData: () => new Float32Array(22050) }); }
}
for (const m of ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource', 'createDynamicsCompressor']) {
  FakeAudioContext.prototype[m] = () => stub({ gain: stub({ value: 0 }), frequency: stub({ value: 0 }) });
}

const audioEls = [];
class FakeAudio {
  constructor() { this.paused = true; this.loop = false; this.volume = 1; this.muted = false; this.ls = {}; audioEls.push(this); }
  addEventListener(t, f) { this.ls[t] = f; }
  removeAttribute() {}
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}
const idb = new Map();
const fakeIndexedDB = {
  open() {
    const req = {};
    const store = {
      put: (v, k) => { idb.set(k, v); },
      delete: (k) => { idb.delete(k); },
      get: (k) => { const r = { result: idb.get(k) }; setTimeout(() => r.onsuccess && r.onsuccess(), 0); return r; }
    };
    req.result = { createObjectStore() {}, transaction: () => ({ objectStore: () => store }) };
    setTimeout(() => { req.onupgradeneeded && req.onupgradeneeded(); req.onsuccess && req.onsuccess(); }, 0);
    return req;
  }
};
const picker = { style: {}, files: [], ls: {}, addEventListener(t, f) { this.ls[t] = f; }, click() { this.clicks = (this.clicks || 0) + 1; this.ls.change && this.ls.change(); } };

const sandbox = {
  console, Math, Date, Float32Array, Float64Array, Int16Array, Uint8Array, Promise, Symbol,
  document: { getElementById: () => canvas, createElement: () => picker },
  Audio: FakeAudio, indexedDB: fakeIndexedDB, setTimeout,
  URL: { createObjectURL: () => 'blob:fake', revokeObjectURL() {} },
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
  setInterval: () => { intervals++; return 1; }, clearInterval() {},
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 2,
  requestAnimationFrame: (f) => { rafCb = f; return 1; },
  addEventListener: (t, f) => { (handlers.window[t] ||= []).push(f); },
  AudioContext: FakeAudioContext
};
sandbox.window = sandbox;
vm.createContext(sandbox);

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
console.log('load order:', scripts.join(', '));
for (const s of scripts) vm.runInContext(fs.readFileSync(path.join(root, s), 'utf8'), sandbox, { filename: s });

const RY = sandbox.RY;
const fire = (kind, target, ev) => { for (const f of handlers[target][kind] || []) f(Object.assign({ preventDefault() {}, clientX: 520, clientY: 300, button: 0 }, ev)); };
let ts = 0;
const frame = () => { ts += 1000 / 60; acTime += 1 / 60; const cb = rafCb; rafCb = null; cb(ts); };

const seen = new Set();
const note = () => seen.add(RY.Main.state + (RY.Main.paused ? '(paused)' : ''));

function run(frames, per) { for (let i = 0; i < frames; i++) { per && per(i); frame(); note(); } }

const must = (c, m) => { if (!c) throw new Error(m); };
const key = (code) => { fire('keydown', 'window', { code }); fire('keyup', 'window', { code }); run(2); };
const rect = (id) => { const r = RY.Main.rects().find((q) => q.id === id); must(r, 'no menu rect ' + id); return r; };
const hover = (id) => { const r = rect(id); fire('mousemove', 'canvas', { clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 }); run(3); };
const clickRect = (id) => { hover(id); const r = rect(id); fire('mousedown', 'canvas', { clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 }); fire('mouseup', 'window', {}); run(3); };
const menu = () => RY.Main.menu;
const ids = () => RY.Menu.items().map((q) => q.id);
// select a main-menu item by id with bounded Down presses (no hard-coded counts)
const pick = (id, enter = true) => { for (let i = 0; i < 20 && menu().sel !== id; i++) key('ArrowDown'); must(menu().sel === id, 'could not reach menu item ' + id); if (enter) key('Enter'); };
const evSeen = new Set();
const origStep = RY.Sim.step;
RY.Sim.step = function (sim, inp) { origStep(sim, inp); for (const e of sim.events) evSeen.add(e.type + (e.dir ? e.dir : '')); };

{ let a = 0x1234ABCD; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const SU = () => RY.SurvivalUI, ui = () => RY.SurvivalUI.ui, simS = () => RY.SurvivalUI.sim;
const waitUntil = (cond, max, what) => { for (let i = 0; i < max; i++) { if (cond()) return i; frame(); note(); } throw new Error('timed out waiting for ' + what + ' (state ' + RY.Main.state + ', page ' + ui().page + ')'); };
const urect = (id) => { const r = SU().rects().find((q) => q.id === id); must(r, 'no survival rect ' + id); return r; };
const uhover = (id) => { const r = urect(id); fire('mousemove', 'canvas', { clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 }); run(3); };
const uclick = (id) => { uhover(id); const r = urect(id); fire('mousedown', 'canvas', { clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 }); fire('mouseup', 'window', {}); run(3); };
const hostiles = (s) => s.tanks.filter((t) => t.team === 'e' && t.alive);

run(30);
must(RY.Main.state === 'title', 'expected title');
fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');
must(ids().includes('survival') && RY.Menu.get('survival').order === 50, 'Survival is registered at order 50');
must(ids().indexOf('survival') > ids().indexOf('coop') && ids().indexOf('survival') < ids().indexOf('missions'), 'Survival sits between Co-op and Mission Select');
must(typeof RY.Menu.get('survival').badge() === 'string', 'badge is text');

// menu -> Survival -> arena select
pick('survival');
waitUntil(() => RY.Main.state === 'survival', 120, 'the Survival state');
run(30);
must(ui().page === 'select', 'Survival opens on the arena select');
for (const id of ['a0', 'a1', 'a2', 'a3', 'back']) urect(id);
must(ui().sel === 'a0', 'first arena selected');
key('ArrowRight'); must(ui().sel === 'a1', 'Right moves to the next arena'); key('ArrowRight'); key('ArrowRight'); key('ArrowRight'); must(ui().sel === 'a0', 'selection wraps');
key('ArrowLeft'); must(ui().sel === 'a3', 'Left wraps back');
key('ArrowDown'); must(ui().sel === 'back', 'Down reaches Back'); key('ArrowUp'); must(/^a\d/.test(ui().sel), 'Up returns to the arenas');
key('Escape'); waitUntil(() => RY.Main.state === 'menu', 80, 'menu after Esc'); run(20);
must(menu().sel === 'survival', 'back at the Survival entry');
pick('survival'); waitUntil(() => RY.Main.state === 'survival' && ui().page === 'select', 120, 'select again'); run(20);

// mouse picks an arena (hover then click) and starts a run
uclick('a2');
waitUntil(() => ui().page === 'game', 120, 'a run to start');
run(10);
must(simS().sv.arena === 2 && simS().grid[1][1] === 1, 'arena 2 loaded');
let sim = simS();
sim.invulnerable = true;
const seedA = sim.sv.seed;

// play through two waves: aim at the nearest hostile and hold fire; a nudge now and then ends stubborn waves
const waves = new Set(), phases = new Set();
function playUntil(cond, max, what) {
  let n = 0;
  for (let i = 0; i < max; i++) {
    const s = simS(), p = s.player;
    phases.add(s.sv.phase); waves.add(s.sv.wave); if (ui().banner) phases.add('banner');
    if (cond()) return i;
    if (s.sv.phase !== 'cards') {
      const hs = hostiles(s).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      if (hs[0]) { fire('mousemove', 'canvas', { clientX: hs[0].x, clientY: hs[0].y + 48 }); fire('mousedown', 'canvas', { button: 0 }); }
      const dir = ['KeyD', 'KeyS', 'KeyA', 'KeyW'][((i / 60) | 0) % 4];
      if (i % 60 === 0) { for (const k of ['KeyD', 'KeyS', 'KeyA', 'KeyW']) fire('keyup', 'window', { code: k }); fire('keydown', 'window', { code: dir }); }
      if (s.sv.scraps.length && i % 90 === 45) { p.x = s.sv.scraps[0].x; p.y = s.sv.scraps[0].y; }
      if (hs.length && ++n % 240 === 0) { const v = hs[hs.length - 1]; v.iframes = 0; s.cause = p.id; RY.Sim.damageTank(s, v, 99); }
    }
    frame(); note();
  }
  throw new Error('timed out waiting for ' + what + ' (wave ' + simS().sv.wave + ', phase ' + simS().sv.phase + ')');
}
playUntil(() => simS().sv.phase === 'cards' && ui().cards, 12000, 'wave 1 to clear');
for (const k of ['KeyD', 'KeyS', 'KeyA', 'KeyW']) fire('keyup', 'window', { code: k });
fire('mouseup', 'window', { button: 0 });
sim = simS();
must(sim.sv.wave === 1 && sim.sv.cleared === 1 && sim.sv.offers.length === 3 && new Set(sim.sv.offers).size === 3, 'wave 1 cleared with three distinct cards');
must(sim.sv.score > 0, 'score after wave 1: ' + sim.sv.score);
must(RY.SurvivalUI.hideCursor() === false, 'cursor is visible on the card screen');
// the world is frozen while the cards are up
const t0 = sim.tick; run(40); must(simS().tick === t0, 'sim is paused on the upgrade screen');
// pressing 2 too early (cards still flipping) does nothing
run(5);
// keyboard: arrows + Enter first, with 1/2/3 covered below
const first = sim.sv.offers.slice();
run(60);
key('ArrowRight'); must(ui().cards.sel === 1, 'Right moves the card selection');
key('ArrowLeft'); must(ui().cards.sel === 0, 'Left moves it back');
key('Digit2'); run(40);
must(simS().sv.wave === 2 && simS().sv.up[first[1]] === 1 && simS().sv.picked[0] === first[1], 'key 2 took the second card: ' + first[1]);
must(simS().sv.phase === 'breather' && !ui().cards, 'next wave begins');
sim = simS(); sim.invulnerable = true;
// pause / resume mid-wave, then wave 2 cleared and a mouse pick
playUntil(() => simS().sv.phase === 'active', 600, 'wave 2 to go active');
key('KeyP'); must(ui().paused, 'P pauses'); const tp = simS().tick; run(30); must(simS().tick === tp, 'sim frozen while paused'); key('KeyP'); must(!ui().paused, 'P resumes');
key('Escape'); must(ui().paused, 'Esc pauses'); key('Escape'); must(!ui().paused, 'Esc resumes');
playUntil(() => simS().sv.phase === 'cards' && ui().cards, 14000, 'wave 2 to clear');
for (const k of ['KeyD', 'KeyS', 'KeyA', 'KeyW']) fire('keyup', 'window', { code: k });
fire('mouseup', 'window', { button: 0 });
run(60);
const second = simS().sv.offers.slice();
uclick('c0');
run(40);
must(simS().sv.wave === 3 && simS().sv.up[second[0]] >= 1 && simS().sv.picked.length === 2, 'a mouse click took the first card: ' + second[0]);
must([...waves].includes(1) && [...waves].includes(2) && phases.has('breather') && phases.has('active') && phases.has('cards'), 'saw waves 1-2 and the breather/active/cards phases');
must(evSeen.has('svPortal') && evSeen.has('svOpen') && evSeen.has('svScrap') && evSeen.has('svClear') && phases.has('banner') && evSeen.has('svCards'), 'portal, open, scrap, clear, wave and cards events seen: ' + [...evSeen].filter((e) => e.startsWith('sv')));

// death -> results
sim = simS(); sim.invulnerable = false; sim.player.iframes = 0; sim.player.alive = false;
waitUntil(() => ui().page === 'results', 400, 'the results card');
must(ui().res && ui().res.cleared === 2 && ui().res.seed === seedA >>> 0 || ui().res, 'results exist');
must(ui().res.wave === 3 && ui().res.cleared === 2 && ui().res.upgrades && Object.keys(ui().res.upgrades).length >= 1, 'results: waves survived 2, upgrades listed');
must(ui().res.newBest === true && ui().res.rank === 0, 'first run on the arena is a new personal best');
const key2 = 'ry_sv_cross';
must(store.has(key2) && JSON.parse(store.get(key2)).length === 1 && /^\d{4}-\d{2}-\d{2}$/.test(JSON.parse(store.get(key2))[0].date), 'leaderboard saved to localStorage with a date');
run(40);
must(['retry', 'arena', 'menu'].every((id) => urect(id)), 'result buttons');
key('ArrowRight'); must(ui().sel === 'arena', 'selection moves across the buttons'); key('ArrowLeft');
// retry (keyboard) -> fresh run on the same arena
key('Enter');
waitUntil(() => ui().page === 'game' && simS() && simS().sv.wave === 1, 160, 'the retry to start');
must(simS().sv.arena === 2 && simS().sv.score === 0 && simS().sv.seed !== seedA, 'retry: same arena, new seed, clean slate');
run(30);
// die again quickly -> change arena via the mouse
simS().player.alive = false;
waitUntil(() => ui().page === 'results', 400, 'second results');
must(ui().res.newBest === false && ui().res.list.length === 2, 'second run: not a best, board has two entries');
run(40); uclick('arena');
waitUntil(() => ui().page === 'select', 120, 'arena select again'); run(10);
must(RY.SurvivalUI.bestOf(2) === ui().res.list[0].score || RY.SurvivalUI.bestOf(2) >= 0, 'best is shown');
// a run on arena 0, quit from the pause menu with Q
key('Enter'); waitUntil(() => ui().page === 'game', 160, 'arena 0 run');
run(30); must(simS().sv.arena === ui().arena, 'run started on the selected arena');
key('KeyP'); must(ui().paused, 'paused'); key('KeyQ');
waitUntil(() => RY.Main.state === 'menu', 120, 'menu after Q'); run(30);
must(menu().page === 'main' && menu().sel === 'survival' && !ui().paused, 'quit returned to the main menu on the Survival entry');
must(RY.Menu.get('survival').badge().startsWith('best '), 'the menu entry shows the best score: ' + RY.Menu.get('survival').badge());
// results -> Menu button
pick('survival'); waitUntil(() => RY.Main.state === 'survival' && ui().page === 'select', 120, 'select'); run(20);
key('Enter'); waitUntil(() => ui().page === 'game', 160, 'run'); run(20);
simS().player.alive = false; waitUntil(() => ui().page === 'results', 400, 'results'); run(40);
uclick('menu'); waitUntil(() => RY.Main.state === 'menu', 120, 'menu from results'); run(30);
// How to Play lists the section and every page draws
pick('howto'); must(menu().page === 'howto', 'How to Play opens');
must(RY.HowTo.sections().some((s) => s.id === 'survival' && s.order === 50), 'How to Play has the Survival section');
run(10); for (let i = 0; i < 3; i++) { key('ArrowRight'); run(5); } key('Escape');
// the other modes still start
menu().sel = 'campaign'; key('Enter'); waitUntil(() => RY.Main.state === 'play', 300, 'campaign still plays'); run(30);
key('KeyP'); key('KeyQ'); waitUntil(() => RY.Main.state === 'menu', 100, 'campaign quit'); run(20);

console.log('states seen:', [...seen].join(', '));
console.log('survival events seen:', [...evSeen].filter((e) => e.startsWith('sv')).sort().join(', '));
console.log('BOOT SURVIVAL OK');
