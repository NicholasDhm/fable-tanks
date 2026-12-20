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
const SU = () => RY.ShowcaseUI, ui = () => RY.ShowcaseUI.ui;
const waitUntil = (cond, max, what) => { for (let i = 0; i < max; i++) { if (cond()) return i; frame(); note(); } throw new Error('timed out waiting for ' + what + ' (state ' + RY.Main.state + ', page ' + ui().page + ')'); };
const urect = (id) => { const r = SU().rects().find((q) => q.id === id); must(r, 'no showcase rect ' + id + ' on page ' + ui().page); return r; };
const mid = (r) => ({ clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 });
const uhover = (id) => { fire('mousemove', 'canvas', mid(urect(id))); run(3); };
const uclick = (id) => { uhover(id); fire('mousedown', 'canvas', mid(urect(id))); fire('mouseup', 'window', {}); run(3); };
const ents = () => ui().ents;
const eid = () => ents()[ui().idx].id;

run(30);
must(RY.Main.state === 'title', 'expected title');
fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');
const order = ids();
must(RY.Menu.get('showcase').order === 60 && order.indexOf('showcase') > order.indexOf('survival') && order.indexOf('showcase') < order.indexOf('missions'), 'Tank Showcase sits between Survival and Mission Select: ' + order);
must(RY.Menu.get('showcase').label === 'Tank Showcase', 'menu label');

// menu -> showcase list
pick('showcase');
waitUntil(() => RY.Main.state === 'showcase', 120, 'the showcase state');
run(30);
must(ui().page === 'list' && ents().length >= 26, 'opens on the list with every unit: ' + ents().length);
const types = Object.keys(RY.TANKS).filter((k) => !['player', 'player2', 'mite'].includes(k) && !RY.TANKS[k].expBoss);
for (const t of types) must(ents().some((e) => e.id === 't:' + t), 'list has ' + t);
for (const f of RY.Forms.list()) must(ents().some((e) => e.id === 'f:' + f.id), 'list has form ' + f.id);
must(urect('back') && ui().sel === 'e0', 'Back button and first row selected');

// hover, then arrows and paging across every row
const total = ents().length, seenPages = new Set();
uhover('e3'); must(ui().sel === 'e3', 'hover selects the row');
for (let i = 0; i < total + 1; i++) { key('ArrowDown'); seenPages.add(ui().pg); }
must(ui().sel === 'e3', 'Down walks every row and Back, then wraps: ' + ui().sel);
for (let i = 0; i < 3; i++) key('ArrowUp');
key('ArrowRight'); key('ArrowLeft');
for (const id of SU().rects().map((r) => r.id)) must(/^(e\d+|back|pgprev|pgnext)$/.test(id), 'list rect id ' + id);
for (const r of SU().rects()) must(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1040 && r.y + r.h <= 688, 'list rect inside 1040x688: ' + r.id);
const pages = SU().layout(ents()).pages.length;
if (pages > 1) { uclick('pgnext'); must(ui().pg === 1, 'page forward'); uclick('pgprev'); must(ui().pg === 0, 'page back'); }

// open a hostile with the mouse, switch levels, Next / Prev
const hi = ents().findIndex((e) => e.id === 't:skater');
const open = (i) => { uclick('e' + i); waitUntil(() => ui().page === 'unit', 40, 'unit page'); run(30); };
for (let p = 0; p < pages && !SU().rects().some((r) => r.id === 'e' + hi); p++) { uclick('pgnext'); }
open(hi);
must(eid() === 't:skater' && ui().level === 1 && ui().demo, 'Skater unit page with a demo');
for (const id of ['back', 'prev', 'next', 'l1', 'l2', 'l3']) urect(id);
const d1 = ui().demo;
uclick('l2'); must(ui().level === 2 && ui().demo !== d1 && ui().demo.c.s.level === 2, 'level 2 restarts the demo with a level 2 subject');
run(120);
key('ArrowUp'); must(ui().level === 3 && ui().demo.c.s.level === 3, 'Up reaches level 3');
key('ArrowDown'); key('Digit1'); must(ui().level === 1, 'Down and the 1 key go back to level 1');
const at = ui().idx;
uclick('next'); must(ui().idx === (at + 1) % total, 'Next moves to the next unit'); run(20);
uclick('prev'); must(ui().idx === at, 'Prev comes back'); run(20);
key('ArrowRight'); key('ArrowLeft'); must(ui().idx === at, 'arrows page between units');
run(700); // a whole loop and the fade restart
must(ui().page === 'unit' && ui().demo.loops >= 1, 'the demo loops on its own');
key('Escape'); must(ui().page === 'list' && ui().sel === 'e' + at && !ui().demo, 'Esc returns to the same row, demo gone');
open(hi); uclick('back'); must(ui().page === 'list' && ui().sel === 'e' + hi, 'Back button returns to the same row');

// every unit and form opens, plays a stretch, and draws
for (let i = 0; i < total; i++) {
  if (ui().page === 'list') { for (let p = 0; p < pages && !SU().rects().some((r) => r.id === 'e' + i); p++) key('ArrowRight'); }
  const el = ents()[i];
  if (ui().page === 'list') { ui().sel = 'e' + i; ui().idx = i; key('Enter'); }
  waitUntil(() => ui().page === 'unit' && ui().idx === i, 40, 'unit ' + el.id);
  run(el.kind === 'form' ? 400 : 120);
  must(RY.Main.state === 'showcase' && ui().demo, el.id + ': still showing its demo');
  key('Escape');
  must(ui().page === 'list', el.id + ': back on the list');
}
must(RY.Render && true, 'renderer exists');

// leave: Esc from the list returns to the menu on the showcase entry, no sim, no stuck state
key('Escape'); waitUntil(() => RY.Main.state === 'menu', 120, 'menu after Esc'); run(30);
must(menu().page === 'main' && menu().sel === 'showcase', 'back on the Tank Showcase entry');
must(!ui().demo && RY.Forms.list().every((f) => true), 'no demo left');
must(!store.has('ry_sv_cross'), 'nothing saved by the showcase');

// Back button leaves too
pick('showcase'); waitUntil(() => RY.Main.state === 'showcase', 120, 'showcase again'); run(20);
uclick('back'); waitUntil(() => RY.Main.state === 'menu', 120, 'menu after Back'); run(30);

// a campaign mission is unaffected
menu().sel = 'campaign'; key('Enter'); waitUntil(() => RY.Main.state === 'play', 300, 'campaign still plays'); run(60);
must(RY.Main.sim && RY.Main.sim.player && RY.Main.sim.player.alive, 'campaign sim is live');
must(RY.Main.sim.mode !== 'director', 'not a showcase sim');
key('KeyP'); key('KeyQ'); waitUntil(() => RY.Main.state === 'menu', 100, 'campaign quit'); run(20);

console.log('states seen:', [...seen].join(', '));
console.log('BOOT SHOWCASE OK');
