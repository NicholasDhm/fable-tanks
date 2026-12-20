// Boot test for Tidewater Basin: index.html's scripts in a stubbed browser; the main menu has no Boss Fight row; menu -> Expeditions ->
// Tidewater Basin, room 1 to room 2, a death and restart, the Sailback woken and beaten, the result page; then a Director's Cut start
// with a form in a basin room.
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

const ei = RY.Rooms.EXPEDITIONS.findIndex((d) => d.id === 'tidewater');
must(ei >= 0, 'Tidewater Basin is not registered');
must(ei === RY.Rooms.EXPEDITIONS.length - 1 && RY.Rooms.EXPEDITIONS.length === 10, 'Tidewater Basin is not the tenth and last expedition');

run(30);
must(RY.Main.state === 'title', 'expected title, got ' + RY.Main.state);
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 }); fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');
{
  const labels = RY.Menu.items().map((it) => it.label);
  const want = ['Campaign', "Director's Cut", 'Co-op Online', 'Expeditions', 'Survival', 'Tank Showcase', 'Mission Select', 'How to Play', 'Sound'];
  must(labels.join('|') === want.join('|'), 'main menu rows are not main\'s: ' + labels.join(', '));
  must(!RY.BossUI, 'the standalone boss page is still loaded');
}

// ---- Expeditions -> Tidewater Basin, Tank
pick('expeditions');
waitState('exped', 100); run(30);
must(UI().page === 'select', 'expected the expedition select page, got ' + UI().page);
for (let i = 0; i < 20 && UI().sel !== ei; i++) key('ArrowRight');
must(UI().sel === ei, 'Right never reached Tidewater Basin');
run(40);
const card = (() => { const t = []; const c = new Proxy({}, { get: (_, k) => (k === 'fillText' ? (s) => t.push(String(s)) : k === 'measureText' ? () => ({ width: 40 }) : () => {}), set: () => true }); UI().draw(c); return t; })();
must(card.includes('Tidewater Basin') && card.some((s) => /Crumbling floor/.test(s)), 'select card does not show Tidewater Basin: ' + card.filter((s) => /Tide|Basin|Crumbl/.test(s)));
key('Enter');
waitPage('intro', 200); waitPage('play', 400); run(30);
let sim = UI().sim, ex = sim.exp;
must(sim.mode === 'campaign' && ex.ei === ei && ex.ri === 0 && ex.lives === 3 && ex.tidewater, 'Tidewater Basin did not start fresh with its room state');
must(sim.player.alive, 'player not alive in room 1');
sim.invulnerable = true;
// across the causeway: the planks crack under the player
{
  const st = ex.tidewater;
  let k = -1;
  for (let q = 0; q < st.kind.length && k < 0; q++) if (st.kind[q] === 1) k = q;
  sim.player.x = (k % 26 + 0.5) * 40; sim.player.y = (Math.floor(k / 26) + 0.5) * 40;
  run(120);
}
must(evAll.has('expTidewaterCrack') && evAll.has('expTidewaterFall'), 'no plank cracked and fell in room 1');
run(200);
// drive through the opening into room 2
{
  const ext = ex.room.exit, mid = (ext.at + ext.n / 2) * 40;
  sim.invulnerable = true;
  for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
  sim.player.x = 26 * 40 - 20; sim.player.y = mid;
  run(10);
  sim.player.x = 26 * 40 + 6; sim.player.y = mid;
  run(10);
  must(ex.slide || ex.ri === 1, 'driving through the opening did not start the slide');
  run(60);
  must(ex.ri === 1 && !ex.slide, 'did not arrive in room 2');
  must(ex.tidewater && ex.tidewater.saws.length === 2, 'room 2 state not built');
  must(store.get('ry_expeditions') && JSON.parse(store.get('ry_expeditions')).tidewater.best >= 2, 'progress was not saved when reaching room 2');
}
// die and restart the room with one life fewer
sim.invulnerable = false;
sim.player.alive = false;
for (let i = 0; i < 400 && !(ex.lives === 2 && sim.player.alive && ex.deaths === 1); i++) run(1);
sim.invulnerable = true;
run(20);
must(ex.lives === 2 && ex.ri === 1 && ex.deaths === 1 && sim.player.alive, `death did not restart room 2 with 2 lives: lives ${ex.lives} ri ${ex.ri} alive ${sim.player.alive}`);
// reach the Sailback, wake it, beat its last barrier
RY.Expedition.loadRoom(sim, 4, 'restart');
UI().ui.banner = null;
run(300);
must(ex.boss && ex.boss.state === 'fight' && ex.boss.mod === 'tidewater', 'the Sailback did not wake: ' + (ex.boss && ex.boss.state));
run(300);
must(evAll.has('expTidewaterSbFoot'), 'the Sailback never stomped');
for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
sim.invulnerable = true;
{
  const b = ex.boss;
  b.phase = 3; b.sb.phase = 3; b.hp = 1; b.trans = 0;
  RY.Sailback.hurt(sim, b.sb, 1, 'ability');
  for (const e of sim.events) evAll.add(e.type);
}
run(30);
must(ex.boss.state === 'dying', 'the last hit did not start its death: ' + ex.boss.state);
waitPage('result', 1200);
must(UI().result.won && ex.state === 'complete', 'expedition not complete');
must(JSON.parse(store.get('ry_expeditions')).tidewater.cleared === true, 'cleared flag not saved');
for (const t of ['expRoom', 'expSlide', 'expRetry', 'expBossWake', 'expBossHit', 'expTidewaterSbDeath', 'expTidewaterTide', 'expComplete']) must(evAll.has(t), 'event never seen: ' + t);
run(40); key('ArrowDown'); key('ArrowDown'); key('Enter');
waitState('menu', 200); run(30);
must(menu().page === 'main', 'did not return to the main menu');

// ---- Director's Cut: a form in the basin
pick('expeditions'); waitState('exped', 100); run(30);
for (let i = 0; i < 20 && UI().sel !== ei; i++) key('ArrowRight');
key('ArrowDown'); must(UI().form === 'director', 'Up/Down did not switch to Director\'s Cut');
key('Enter'); waitPage('intro', 200); waitPage('play', 400); run(20);
sim = UI().sim; ex = sim.exp;
must(sim.mode === 'director' && ex.ei === ei, "Director's Cut did not start Tidewater Basin");
sim.invulnerable = true;
key('KeyF'); run(100);
must(sim.player.form === 'colossus', 'F did not unfold the Colossus in Tidewater Basin');
run(300);
key('Escape'); key('KeyQ'); waitState('menu', 200); run(20);
must(!RY.Main.paused && menu().page === 'main', 'Q did not quit to the menu');
console.log('events seen:', [...evAll].filter((t) => t.startsWith('exp')).sort().join(', '));
console.log('BOOT EXP TIDEWATER OK');
