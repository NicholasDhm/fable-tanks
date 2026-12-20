import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const must0 = (c, m) => { if (!c) throw new Error(m); };

// Stubbed boot flow for Inkwell Flats: menu, select page, room 1 to 2, a death, the Gloam, the end card, Director's Cut and co-op picker.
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
must0(scripts.indexOf('js/exp_inkwell.js') > scripts.indexOf('js/showcase_ui.js') && scripts.indexOf('js/exp_inkwell_audio.js') < scripts.indexOf('js/main.js') && scripts.indexOf('js/exp_inkwell_render.js') === scripts.indexOf('js/exp_inkwell.js') + 1, 'inkwell script tags out of place');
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

run(30);
must(RY.Main.state === 'title', 'expected title, got ' + RY.Main.state);
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 }); fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');
const EXPS = RY.Rooms.EXPEDITIONS, ei = EXPS.findIndex((d) => d.id === 'inkwell');
must(ei === 3, 'Inkwell Flats should be the fourth expedition, got index ' + ei);
must(RY.HowTo.sections().some((q) => q.id === 'expeditions'), 'How to Play section missing');

// ---- Expeditions -> page 2 -> Inkwell Flats, Tank
pick('expeditions');
waitState('exped', 100); run(30);
must(UI().page === 'select' && UI().sel === 0, 'expected the select page on card 1');
for (let i = 0; i < 6 && UI().sel !== ei; i++) key('ArrowRight');
must(UI().sel === ei, 'Right did not reach the Inkwell Flats card: ' + UI().sel);
run(30);
key('Enter');
waitPage('intro', 200); waitPage('play', 400); run(30);
let sim = UI().sim, ex = sim.exp;
must(sim.mode === 'campaign' && ex.ei === ei && ex.ri === 0 && ex.lives === 3, 'Inkwell Flats did not start fresh in Tank mode');
must(sim.player.alive && ex.inkwell && ex.inkwell.posts.length === 5, 'room 1 state');
// a shell lights a lantern post, then drive through the opening into room 2
{
  const q = ex.inkwell.posts[0];
  RY.Sim.spawnShell(sim, { x: q.x, y: q.y + 100, ang: -Math.PI / 2, speed: 4.8, ric: 1, owner: sim.player.id, team: 'p' });
  run(40);
  must(q.lit > 0, 'a shell did not light the post');
  const ext = ex.room.exit, mid = (ext.at + ext.n / 2) * 40;
  sim.invulnerable = true;
  sim.player.x = 26 * 40 - 20; sim.player.y = mid; run(10);
  sim.player.x = 26 * 40 + 6; sim.player.y = mid; run(10);
  must(ex.slide || ex.ri === 1, 'driving through the opening did not start the slide');
  run(60);
  must(ex.ri === 1 && !ex.slide && sim.player.x < 160, 'did not arrive in room 2: ri ' + ex.ri + ' x ' + sim.player.x);
  must(ex.inkwell.posts.every((o) => o.lit === 0), 'room 2 posts should start off');
  must(JSON.parse(store.get('ry_expeditions')).inkwell.best >= 2, 'progress was not saved when reaching room 2');
}
// die and restart the room with one life fewer
sim.invulnerable = false;
sim.player.alive = false;
run(200);
must(ex.lives === 2 && ex.ri === 1 && ex.deaths === 1 && sim.player.alive, `death did not restart room 2 with 2 lives: lives ${ex.lives} ri ${ex.ri} alive ${sim.player.alive}`);
// the Gloam: wake, three barriers, the defeat, the end card
RY.Expedition.loadRoom(sim, 4, 'restart');
UI().ui.banner = null;
sim.invulnerable = true;
run(260);
const b = ex.boss;
must(b && b.mod === 'inkwell' && b.state === 'fight', 'the Gloam did not wake: ' + (b && b.state));
const phases = new Set();
for (let i = 0; i < 1500 && b.state === 'fight'; i++) {
  if (!(b.trans > 0)) { b.hp = 1; RY.Expedition.hurtBoss(sim, b, 1, null); }
  phases.add(b.phase + (b.trans > 0 ? 't' : ''));
  run(1);
}
must(['1t', '2t', '3'].every((k) => phases.has(k)) && b.state === 'dying', 'barriers: ' + [...phases] + ' state ' + b.state);
waitPage('result', 1200);
must(UI().result.won && ex.state === 'complete' && ex.inkwell.dawn === 1, 'expedition not complete or the lights did not come up');
must(JSON.parse(store.get('ry_expeditions')).inkwell.cleared === true, 'cleared flag not saved');
for (const t of ['expRoom', 'expSlide', 'expRetry', 'expBossWake', 'expInkwellLight', 'expInkwellGone', 'expComplete']) must(evAll.has(t), 'event never seen: ' + t);
run(40); key('ArrowDown'); key('ArrowDown'); key('Enter');
waitState('menu', 200); run(30);
must(menu().page === 'main', 'did not return to the main menu');

// ---- Director's Cut start in Inkwell Flats, a form, every room renders
pick('expeditions'); waitState('exped', 100); run(10);
UI().setSel(ei); UI().setForm('director'); key('Enter'); waitPage('intro', 200); waitPage('play', 400); run(20);
sim = UI().sim; ex = sim.exp;
must(sim.mode === 'director' && ex.ei === ei, "Director's Cut did not start in Inkwell Flats");
sim.invulnerable = true;
key('KeyG'); run(100);
must(sim.player.form === 'lumen', 'G did not turn the tank into the Lumen');
for (let r = 1; r < 5; r++) { RY.Expedition.loadRoom(sim, r, 'restart'); UI().ui.banner = null; run(90); must(ex.ri === r && sim.player.alive, 'room ' + (r + 1) + ' did not run'); }
key('Escape'); key('KeyQ'); waitState('menu', 200); run(20);
must(!RY.Main.paused && menu().page === 'main', 'Q did not quit to the menu');
// the other expeditions still start
for (let i = 0; i < EXPS.length; i++) {
  if (EXPS[i].id === 'inkwell') continue;
  pick('expeditions'); waitState('exped', 100); run(10);
  UI().setSel(i); UI().setForm('tank'); key('Enter'); waitPage('intro', 200); waitPage('play', 400); run(60);
  must(UI().sim.exp.ei === i, 'expedition ' + (i + 1) + ' did not start');
  key('Escape'); key('KeyQ'); waitState('menu', 200); run(30);
}
console.log('events seen:', [...evAll].filter((t) => /Inkwell|Boss/.test(t)).sort().join(', '));
console.log('BOOT EXP INKWELL OK');
