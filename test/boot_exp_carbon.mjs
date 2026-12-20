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


if (!rafCb) throw new Error('main loop did not schedule requestAnimationFrame');
const UI = () => RY.Expedition.UI;
const waitPage = (pg, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === 'exped' && UI().page === pg) return true; } throw new Error(`never reached page ${pg}; state=${RY.Main.state} page=${RY.Main.state === 'exped' ? UI().page : '-'}`); };
const waitState = (st, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };
const evAll = new Set();
const origUpdate = RY.Expedition.update;
RY.Expedition.update = function (sim, inp) { origUpdate(sim, inp); for (const e of sim.events) evAll.add(e.type); };
const EXPS = RY.Rooms.EXPEDITIONS, EI = EXPS.findIndex((d) => d.id === 'carbon');
must(EI >= 0, 'Carbon Copy Annex is not registered');

run(30);
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 }); fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');

// ---- Expeditions -> the select page with the Carbon Copy Annex card, then start it (Tank)
pick('expeditions');
waitState('exped', 100); run(30);
must(UI().page === 'select', 'expected the expedition select page, got ' + UI().page);
for (let i = 0; i < 20 && UI().sel !== EI; i++) key('ArrowRight');
must(UI().sel === EI && UI().form === 'tank', 'could not reach the Carbon Copy Annex card with Right: sel ' + UI().sel);
run(30);
must(UI().page === 'select', 'left the select page');
key('Enter');
waitPage('intro', 200); waitPage('play', 400); run(30);
let sim = UI().sim, ex = sim.exp;
must(ex.def.id === 'carbon' && ex.ri === 0 && ex.lives === 3 && sim.mode === 'campaign', 'Carbon Copy Annex did not start fresh in Tank mode');
must(ex.carbon && ex.carbon.holes.length === 4, 'room 1 has no holes');
// drive into a hole: the tank comes out of its partner
{
  sim.invulnerable = true;
  const st = ex.carbon, c0 = st.holes.find((h) => h.ch === 'c'), c1 = st.holes.find((h) => h.ch === 'c' && h !== c0);
  sim.player.x = c0.x - 40; sim.player.y = c0.y;
  fire('keydown', 'window', { code: 'KeyD' }); run(30); fire('keyup', 'window', { code: 'KeyD' }); run(5);
  must(Math.hypot(sim.player.x - c1.x, sim.player.y - c1.y) < 60 && evAll.has('expCarbonWarp'), `the tank did not travel through the hole (${sim.player.x.toFixed(0)}, ${sim.player.y.toFixed(0)})`);
}
// room 1 -> room 2 through the opening
{
  const ext = ex.room.exit, mid = (ext.at + ext.n / 2) * 40;
  for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
  sim.player.x = 26 * 40 - 20; sim.player.y = mid; run(10);
  sim.player.x = 26 * 40 + 6; sim.player.y = mid; run(10);
  must(ex.slide || ex.ri === 1, 'driving through the opening did not start the slide');
  run(60);
  must(ex.ri === 1 && !ex.slide && sim.player.x < 160, 'did not arrive in room 2: ri ' + ex.ri);
  must(store.get('ry_expeditions') && JSON.parse(store.get('ry_expeditions')).carbon.best >= 2, 'progress was not saved when reaching room 2');
}
// die and restart the room with one life fewer
sim.invulnerable = false;
sim.player.alive = false;
run(200);
must(ex.lives === 2 && ex.ri === 1 && ex.deaths === 1 && sim.player.alive, `death did not restart room 2 with 2 lives: lives ${ex.lives} ri ${ex.ri}`);
// the swap room: a full cycle of the links
RY.Expedition.loadRoom(sim, 3, 'restart'); UI().ui.banner = null;
run(320);
must(evAll.has('expCarbonWarn') && evAll.has('expCarbonSwap'), 'room 4 links never swapped');
// the boss: wake, the copy, then each barrier, then the end card
RY.Expedition.loadRoom(sim, 4, 'restart');
UI().ui.banner = null;
sim.invulnerable = true;
run(200);
const b = ex.boss;
must(b && b.state === 'fight' && b.sub === 'copy', 'the Carbon Twin did not wake: ' + (b && b.state));
fire('mousedown', 'canvas', { clientX: 300, clientY: 200 }); run(4); fire('mouseup', 'window', {}); run(40);
must(evAll.has('expCarbonCopy'), 'the Twin did not copy a shot');
const smack = () => { b.hp = 1; b.hitAt = -999; b.away = false; b.win = Math.max(b.win, 10); b.tank.iframes = 0; RY.Sim.damageTank(sim, b.tank, 1); };
smack(); run(140);
must(b.phase === 2 && b.sub === 'duo', 'barrier 2 did not start: ' + b.phase + ' ' + b.sub);
run(60);
smack(); run(140);
must(b.phase === 3 && b.sub === 'trans', 'barrier 3 did not start');
b.next = 1; run(100);
must(evAll.has('expCarbonRing') && evAll.has('expCarbonTranspose'), 'the stamp did not swap');
smack(); run(5);
must(b.state === 'dead', 'the last hit did not defeat the Twin');
waitPage('result', 1200);
must(UI().result.won && ex.state === 'complete', 'expedition not complete');
must(JSON.parse(store.get('ry_expeditions')).carbon.cleared === true, 'cleared flag not saved');
for (const t of ['expRoom', 'expSlide', 'expRetry', 'expBossWake', 'expBossBreak', 'expBossPhase', 'expCarbonSplit', 'expCarbonDown', 'expComplete']) must(evAll.has(t), 'event never seen: ' + t);
run(40); key('ArrowDown'); key('ArrowDown'); key('Enter');
waitState('menu', 200); run(30);
must(menu().page === 'main', 'did not return to the main menu');

// ---- Director's Cut: the boss room with each form renders and runs
pick('expeditions'); waitState('exped', 100); run(30);
for (let i = 0; i < 20 && UI().sel !== EI; i++) key('ArrowRight');
key('ArrowDown'); must(UI().form === 'director', 'Up/Down did not switch to Director\'s Cut');
key('Enter'); waitPage('intro', 200); waitPage('play', 400); run(20);
sim = UI().sim; ex = sim.exp;
must(sim.mode === 'director' && ex.def.id === 'carbon', "Director's Cut did not start");
sim.invulnerable = true;
RY.Expedition.loadRoom(sim, 4, 'restart'); UI().ui.banner = null; run(160);
for (const k of ['KeyF', 'KeyG', 'KeyH', 'KeyB', 'KeyJ']) { key(k); run(120); }
must(sim.player.form === 'dragon', 'forms did not cycle in the boss room: ' + sim.player.form);
fire('keydown', 'window', { code: 'KeyP' }); run(3); fire('keyup', 'window', { code: 'KeyP' }); run(3);
must(UI().page === 'play' && !UI().inPlay(), 'P did not pause');
key('KeyQ'); waitState('menu', 200); run(20);
must(!RY.Main.paused && menu().page === 'main', 'Q did not quit to the menu');
console.log('events seen:', [...evAll].filter((t) => t.startsWith('expCarbon')).sort().join(', '));
console.log('BOOT EXP CARBON OK');
