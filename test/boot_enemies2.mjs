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
const store = new Map([['ry_best', '50']]);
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


const killAll = () => { for (const t of RY.Main.sim.tanks) if (t.team === 'e') t.alive = false; };
const waitFor = (st, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };
const total = RY.LEVELS.length;
must(total === 50, 'expected 50 missions, got ' + total);

if (!rafCb) throw new Error('main loop did not schedule requestAnimationFrame');
run(30);
must(RY.Main.state === 'title', 'expected title, got ' + RY.Main.state);
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 });
fire('mousedown', 'canvas', {});
fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');
console.log('load order ok; missions', total);

// ---- Mission Select with 50 missions ----
pick('missions'); must(menu().page === 'missions', 'Mission Select did not open');
must(menu().sel === 'm49' && menu().mp === 1, `should open on the last reached mission on page 2 (sel ${menu().sel}, page ${menu().mp})`);
{
  const rs = RY.Main.rects(), mids = rs.filter((r) => /^m\d+$/.test(r.id));
  must(mids.length === 26, 'page 2 should list 26 missions, has ' + mids.length);
  must(rs.some((r) => r.id === 'pg:0') && rs.some((r) => r.id === 'pg:1'), 'page tabs missing');
  must(mids.every((r) => r.x >= 0 && r.x + r.w <= 1040 - 20 && r.y + r.h <= 600), 'mission tiles leave the card');
  clickRect('pg:0'); must(menu().mp === 0, 'page tab 1 click'); must(RY.Main.rects().filter((r) => /^m\d+$/.test(r.id)).length === 24, 'page 1 should list 24 missions');
  clickRect('pg:1'); must(menu().mp === 1, 'page tab 2 click');
}
// keyboard to mission 50: Up to the tabs, across to page 2, Down into the grid, right along the last row
clickRect('pg:0'); key('ArrowRight'); must(menu().sel === 'pg:1', 'Right along the tabs: ' + menu().sel);
key('Enter'); must(menu().mp === 1 && menu().mode === 'campaign', 'Enter on a tab did not switch page');
key('ArrowDown'); must(menu().sel === 'm24', 'Down from the tabs did not reach mission 25: ' + menu().sel);
key('ArrowDown'); key('ArrowDown'); key('ArrowDown'); must(/^m(4[3-9]|3[7-9]|4[0-2])$/.test(menu().sel), 'Down through the districts: ' + menu().sel);
for (let i = 0; i < 8 && menu().sel !== 'm49'; i++) key('ArrowRight');
must(menu().sel === 'm49', 'keyboard could not reach mission 50: ' + menu().sel);
key('ArrowDown'); must(menu().sel === 'back', 'Down from the last row should reach Back: ' + menu().sel);
key('ArrowUp'); must(/^m\d+$/.test(menu().sel), 'Up from Back');

// ---- a mouse click in each district, start, and leave ----
const firsts = RY.DISTRICTS.map((d, di) => RY.LEVELS.findIndex((l) => l.district === di));
must(firsts.length === 8 && firsts.every((f) => f >= 0), 'district first missions ' + firsts);
for (let di = 0; di < 8; di++) {
  const mi = firsts[di]; 
  if (menu().page !== 'missions') { pick('missions'); }
  clickRect('pg:' + (di >> 2));
  clickRect('m' + mi);
  waitFor('intro', 300); waitFor('play', 500);
  must(RY.Main.game.mission === mi, `district ${di + 1}: clicked mission ${mi + 1}, got ${RY.Main.game.mission + 1}`);
  must(RY.Main.sim.district === di, `district ${di + 1}: arena district ${RY.Main.sim.district}`);
  run(30); key('KeyP'); must(RY.Main.paused, 'pause'); key('KeyQ'); waitFor('menu', 100); run(60);
}
console.log('clicked and started the first mission of all 8 districts');

// ---- mission 25 (new hostiles) ----
pick('missions'); clickRect('pg:1'); clickRect('m24'); waitFor('intro', 300); waitFor('play', 500);
{
  const sim = RY.Main.sim;
  must(RY.Main.game.mission === 24 && sim.tanks.some((t) => t.type === 'echo'), 'mission 25 does not hold an Echo');
  must(menu().sel !== undefined, 'menu object gone');
  RY.Main.sim.invulnerable = true;
  run(240, (i) => { fire('mousemove', 'canvas', { clientX: 300 + (i * 5) % 600, clientY: 200 + (i * 3) % 300 }); if (i % 15 === 0) fire('mousedown', 'canvas', { button: 0 }); if (i % 15 === 5) fire('mouseup', 'window', { button: 0 }); });
  must(RY.Main.state === 'play' && sim.tick > 200 && sim.player.alive, 'mission 25 did not run');
  killAll(); waitFor('clear', 400); run(60);
  must(RY.Main.game.cleared >= 1 && store.get('ry_best') === '50', 'best must not shrink: ' + store.get('ry_best'));
  fire('keydown', 'window', { code: 'Enter' });
  waitFor('intro', 200); waitFor('play', 400);
  must(RY.Main.game.mission === 25, 'clear did not continue to mission 26: ' + (RY.Main.game.mission + 1));
  must(RY.Main.sim.tanks.filter((t) => t.team === 'e').some((t) => t.type === 'phantom'), 'mission 26 holds no Phantom');
  run(120);
  key('KeyP'); key('KeyQ'); waitFor('menu', 100); run(20);
}

// ---- mission 50 with its two level-3 Wardens ----
pick('missions'); clickRect('pg:1'); menu().sel = 'm49'; run(3); key('Enter'); waitFor('intro', 300); waitFor('play', 500);
{
  const sim = RY.Main.sim, foes = sim.tanks.filter((t) => t.team === 'e');
  must(RY.Main.game.mission === 49, 'did not start mission 50');
  must(foes.filter((t) => t.type === 'warden' && t.level === 3).length === 2 && foes.length >= 9, 'mission 50 roster wrong: ' + foes.map((t) => t.type + t.level));
  sim.invulnerable = true;
  run(300, (i) => { fire('mousemove', 'canvas', { clientX: 200 + (i * 7) % 700, clientY: 150 + (i * 5) % 350 }); if (i % 12 === 0) fire('mousedown', 'canvas', { button: 0 }); if (i % 12 === 5) fire('mouseup', 'window', { button: 0 }); });
  must(sim.tanks.every((t) => Number.isFinite(t.x) && Number.isFinite(t.y)), 'NaN in mission 50');
  killAll();
  waitFor('victory', 400); run(150);
  must(store.get('ry_best') === '50', 'best after victory ' + store.get('ry_best'));
  fire('keydown', 'window', { code: 'Enter' }); waitFor('menu', 200); run(20);
}
console.log('mission 50 cleared, victory screen shown and left');

// ---- extra life rule follows the mission count (every 4th clear) ----
pick('campaign'); waitFor('intro', 300); waitFor('play', 500);
{
  RY.Main.game.cleared = 3; RY.Main.game.lives = 3; RY.Main.sim.invulnerable = true; killAll(); waitFor('clear', 400);
  must(RY.Main.game.lives === 4 && RY.Main.game.extra, 'lives after clear ' + RY.Main.game.lives);
  run(60); fire('keydown', 'window', { code: 'Enter' }); waitFor('intro', 200); waitFor('play', 400);
  key('KeyP'); key('KeyQ'); waitFor('menu', 100); run(20);
}

// ---- How to Play: every page renders, hostiles and levels sections are present ----
{
  const secs = RY.HowTo.sections().map((s) => s.id);
  must(secs.includes('hostiles2') && secs.includes('levels'), 'How to Play sections missing: ' + secs);
  for (const sec of RY.HowTo.sections()) { const h = sec.draw(ctx2d, 62, 120, 450) || 0; must(h <= 604 - 120, `How to Play section ${sec.id} is ${h} px tall, more than a column`); }
  pick('howto'); must(menu().page === 'howto', 'How to Play did not open');
  let pages = 1;
  for (let i = 0; i < 12; i++) { const hp = menu().hp; key('ArrowRight'); run(4); if (menu().hp === hp) break; pages++; }
  must(pages >= 3, 'How to Play has only ' + pages + ' pages');
  for (let i = 0; i < pages; i++) { key('ArrowLeft'); run(3); }
  must(menu().hp === 0, 'could not page back to the first page');
  key('Escape'); must(menu().page === 'main', 'Esc from How to Play');
  console.log('How to Play pages', pages, 'sections', secs.join(','));
}

// ---- Director's Cut lists 50 missions too ----
pick('missions'); menu().sel = 'tog:director'; run(2); key('Enter'); must(menu().mode === 'director', "Director's Cut toggle");
clickRect('pg:1'); must(RY.Main.rects().filter((r) => /^m\d+$/.test(r.id)).length === 26, "Director's Cut page 2");
key('Escape'); run(10);

console.log('states seen:', [...seen].join(', '));
for (const need of ['title', 'menu', 'intro', 'play', 'play(paused)', 'clear', 'victory']) must(seen.has(need), 'never saw state ' + need);
console.log('BOOT ENEMIES2 PASSED');
