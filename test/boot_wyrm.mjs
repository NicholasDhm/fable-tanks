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
const evSeen = new Set();
const origStep = RY.Sim.step;
RY.Sim.step = function (sim, inp) { origStep(sim, inp); for (const e of sim.events) evSeen.add(e.type + (e.dir ? e.dir : '')); };

if (!rafCb) throw new Error('main loop did not schedule requestAnimationFrame');
const waitFor = (st, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };
run(30);
must(RY.Main.state === 'title', 'expected title');
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 }); fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60); must(RY.Main.state === 'menu', 'title click did not open the menu');
// Director's Cut mission 1: ArrowDown until the selected item is "director"
const pressUntil = (id, k) => { for (let i = 0; i < 30 && menu().sel !== id; i++) key(k || 'ArrowDown'); must(menu().sel === id, 'could not select ' + id); };
pressUntil('director'); key('Enter');
waitFor('intro', 200); waitFor('play', 400);
const sim = RY.Main.sim, p = sim.player;
must(sim.mode === 'director', "Director's Cut did not start");
const wf = RY.Forms.get('wyrm');
must(wf && wf.howto && wf.howto.title && Array.isArray(wf.howto.lines), 'the Wyrm form has no How to Play entry');
must(!JSON.stringify(wf.howto.lines).includes('Spit'), 'How to Play still mentions Ember Spit');
const aimAt = (x, y) => fire('mousemove', 'canvas', { clientX: x, clientY: y + 48 });
const keyDown = (c) => fire('keydown', 'window', { code: c }), keyUp = (c) => fire('keyup', 'window', { code: c });
const hold = (btn) => fire('mousedown', 'canvas', { button: btn }), release = (btn) => fire('mouseup', 'window', { button: btn });
sim.invulnerable = true;
let keep = true;
const keepAlive = () => { if (keep && !sim.tanks.some((t) => t.team === 'e' && t.alive)) { const t = RY.Sim.addTank(sim, 'sentry', 900 + (sim.tick % 6) * 10, 560, 'e'); t.frozen = true; } };
{ const prev = RY.Sim.step; RY.Sim.step = function (sm, inp) { prev(sm, inp); if (keep && sm.status === 'won') { sm.status = 'play'; sm.endTick = -1; keepAlive(); } }; }
aimAt(700, 300);
key('KeyH'); run(120); must(p.form === 'wyrm' && RY.Wyrm.ready(p), 'H did not transform into the Wyrm');
must(evSeen.has('wyrmXf1') && evSeen.has('wyrmRing'), 'no transformation events');
// steer: walk the head in a square that closes a loop (Constrict)
const sq = (dx, dy, n) => { keyDown(dx); if (dy) keyDown(dy); run(n); keyUp(dx); if (dy) keyUp(dy); };
p.x = 220; p.y = 200; p.path = []; p.plen = 0;
for (let i = 0; i < 6; i++) { p.path.push({ x: p.x - 8 * (7 - i), y: p.y }); }
sq('KeyD', null, 26); sq('KeyS', null, 22); sq('KeyA', null, 24); sq('KeyW', null, 30); run(4);
must(evSeen.has('wyrmConstrict'), 'looping the body did not Constrict');
// ability inputs
aimAt(700, 350);
hold(0); run(3); release(0); run(4); must(evSeen.has('wyrmWhip'), 'click did not whip'); run(30);
hold(2); release(2); run(4); must(evSeen.has('wyrmHole'), 'right-click did not open a sinkhole'); run(200);
key('ShiftLeft'); key('KeyE'); run(4); must(!p.whip && p.cdHole > 0, 'Shift/E did something');
// burrow and erupt
keyDown('Space'); run(2); keyUp('Space'); keyDown('KeyD'); run(30); must(p.bur && evSeen.has('wyrmDive'), 'tapping Space did not burrow'); keyUp('KeyD'); run(6);
must(p.bur && !evSeen.has('wyrmErupt'), 'releasing Space surfaced');
keyDown('Space'); run(2); keyUp('Space'); run(6);
must(!p.bur && evSeen.has('wyrmErupt'), 'tapping Space again did not erupt'); run(40);
// segment loss and collapse
sim.invulnerable = false;
for (const t of sim.tanks) if (t.team === 'e') { t.frozen = true; t.x = 960; t.y = 600; }
const shot = () => { p.iframes = 0; RY.Sim.spawnShell(sim, { x: p.x + 40, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' }); run(25); };
shot();
must(p.seg === 7 && evSeen.has('wyrmSeg'), 'a hit did not remove a segment');
p.seg = 0; shot();
must(p.form === 'tank' && p.alive && evSeen.has('wyrmCollapse') && p.wlock > 0, 'collapse did not return to the tank with a lockout');
key('KeyH'); run(10); must(p.form === 'tank' && evSeen.has('wyrmDeny'), 'H worked during the lockout');
sim.invulnerable = true; p.wlock = 0; run(2);
// cross-morphs
key('KeyH'); run(100); must(p.form === 'wyrm', 'H after the lockout');
key('KeyF'); run(100); must(p.form === 'colossus', 'F did not morph the Wyrm to the Colossus');
key('KeyH'); run(100); must(p.form === 'wyrm', 'H did not morph the Colossus to the Wyrm');
key('KeyG'); run(100); must(p.form === 'lumen', 'G did not morph the Wyrm to the Lumen');
key('KeyH'); run(100); must(p.form === 'wyrm', 'H did not morph the Lumen to the Wyrm');
key('KeyH'); run(60); must(p.form === 'tank', 'H did not fold the Wyrm back');
key('KeyH'); run(100); must(p.form === 'wyrm', 'final Wyrm');
keep = false;
for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
waitFor('clear', 400);
run(60);
console.log('states seen:', [...seen].join(', '));
console.log('wyrm events seen:', [...evSeen].filter((e) => e.startsWith('wyrm')).sort().join(', '));
console.log('BOOT WYRM OK');
