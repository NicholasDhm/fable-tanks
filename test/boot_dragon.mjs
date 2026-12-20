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
// select a main-menu item by id with bounded Down presses (no hard-coded counts)
const pick = (id) => { for (let i = 0; i < 20 && menu().sel !== id; i++) key('ArrowDown'); must(menu().sel === id, 'could not reach menu item ' + id); key('Enter'); };
const evSeen = new Set();
const origStep = RY.Sim.step;
RY.Sim.step = function (sim, inp) { origStep(sim, inp); for (const e of sim.events) evSeen.add(e.type + (e.dir ? e.dir : '')); };

if (!rafCb) throw new Error('main loop did not schedule requestAnimationFrame');
const waitFor = (st, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };
run(30);
must(RY.Main.state === 'title', 'expected title');
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 }); fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60); must(RY.Main.state === 'menu', 'title click did not open the menu');
// Director's Cut mission 1 via Mission Select
pick('missions'); must(menu().page === 'missions', 'Mission Select did not open');
for (let i = 0; i < 6; i++) key('ArrowUp');
key('ArrowRight'); must(menu().mode === 'director', 'toggle to Director\'s Cut'); key('ArrowDown'); key('Enter');
waitFor('intro', 200); waitFor('play', 400);
const sim = RY.Main.sim, p = sim.player;
must(sim.mode === 'director', "Director's Cut did not start");
const aimAt = (x, y) => fire('mousemove', 'canvas', { clientX: x, clientY: y + 48 });
const keyDown = (c) => fire('keydown', 'window', { code: c }), keyUp = (c) => fire('keyup', 'window', { code: c });
const hold = (btn) => fire('mousedown', 'canvas', { button: btn }), release = (btn) => fire('mouseup', 'window', { button: btn });
sim.invulnerable = true;
let keep = true;
const keepAlive = () => { if (keep && !sim.tanks.some((t) => t.team === 'e' && t.alive)) { const t = RY.Sim.addTank(sim, 'sentry', 900 + (sim.tick % 6) * 10, 560, 'e'); t.frozen = true; } };
{ const prev = RY.Sim.step; RY.Sim.step = function (sm, inp) { prev(sm, inp); if (keep && sm.status === 'won') { sm.status = 'play'; sm.endTick = -1; keepAlive(); } }; }
aimAt(700, 300);
key('KeyJ'); run(120); must(p.form === 'dragon' && p.dgT >= 84 && p.dgEm === 4, 'J did not transform into the Dragon');
must(evSeen.has('dragonXf1') && evSeen.has('dragonFlame') && evSeen.has('dragonRing'), 'no transformation events');
// Fire Shot, then a wall burst
hold(0); release(0); run(4); must(evSeen.has('dragonShot'), 'click did not fire a fireball'); run(120);
must(evSeen.has('dragonBurst') || evSeen.has('dragonBurnHit') || sim.dgFires.length > 0, 'fireball left no fire');
// Fire Breath: held, sweeping the cursor
hold(2); run(10); must(p.dgBrOn && evSeen.has('dragonBreathStart'), 'right click did not start the breath');
for (let i = 0; i < 90; i++) { aimAt(520 + Math.cos(i / 20) * 300, 320 + Math.sin(i / 20) * 200); run(1); }
must(p.dgCone && p.dgCone.n > 10, 'breath had no cone');
release(2); run(6); must(!p.dgBrOn && evSeen.has('dragonBreathEnd'), 'breath did not end on release');
run(60);
// Flight: take-off, strafe, dive-bomb, landing
keyDown('KeyD'); key('Space'); run(2); must(evSeen.has('dragonTakeoff'), 'Space did not take off'); run(40);
must(p.dgFl === 2, 'did not reach flight');
hold(2); run(20); must(p.dgBrOn, 'no breath from the air'); release(2); run(6);
hold(0); release(0); run(4); must(evSeen.has('dragonDrop'), 'no dive-bomb from the air'); run(40);
keyUp('KeyD');
key('Space'); run(4); must(evSeen.has('dragonLanding'), 'Space did not start the landing'); run(30);
must(p.dgFl === 0 && evSeen.has('dragonLand'), 'did not land with a slam');
// Wing Guard, once the floor has burnt out
run(200); must(sim.dgFires.length === 0, 'fires did not burn out');
keyDown('ShiftLeft'); run(10); must(p.dgGd > 0 && evSeen.has('dragonGuard'), 'Shift did not raise Wing Guard');
RY.Sim.spawnShell(sim, { x: p.x + 46, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
run(40); keyUp('ShiftLeft'); run(10);
must(evSeen.has('dragonDeflect'), 'Wing Guard did not bat the shell away');
run(130);
// ember lost, then collapse
keep = false; sim.invulnerable = false; p.iframes = 0; sim.fold = 0; sim.foldK = 1; sim.foldTick = true;
for (const t of sim.tanks) if (t.team === 'e') t.alive = true;
RY.Sim.spawnShell(sim, { x: p.x + 90, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
run(40); must(p.dgEm === 3 && evSeen.has('dragonEmber'), 'a hit did not remove an ember');
p.dgEm = 1; p.iframes = 0;
RY.Sim.spawnShell(sim, { x: p.x + 90, y: p.y, ang: Math.PI, speed: 3, ric: 0, owner: 99, team: 'e' });
run(40);
must(p.form === 'tank' && evSeen.has('dragonCollapse') && p.dgLock > 0 && p.alive, 'collapse did not return to the tank with a lockout');
sim.invulnerable = true; keep = true;
p.dgLock = 0; run(2);
key('KeyF'); run(100); must(p.form === 'colossus', 'F did not unfold the Colossus');
key('KeyJ'); run(120); must(p.form === 'dragon', 'J while Colossus did not morph to the Dragon');
key('KeyG'); run(100); must(p.form === 'lumen', 'G while Dragon did not morph to the Lumen');
key('KeyJ'); run(120); must(p.form === 'dragon', 'J while Lumen did not morph to the Dragon');
key('KeyH'); run(100); must(p.form === 'wyrm', 'H while Dragon did not morph to the Wyrm');
key('KeyJ'); run(120); must(p.form === 'dragon', 'J while Wyrm did not morph to the Dragon');
key('KeyJ'); run(60); must(p.form === 'tank', 'J did not fold the Dragon back');
key('KeyJ'); run(120); must(p.form === 'dragon', 'final Dragon');
keep = false;
for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
waitFor('clear', 400);
run(60);
must(!sim.tanks.some((t) => t.team === 'p' && t.alive && sim.grid[Math.floor(t.y / 40)][Math.floor(t.x / 40)] === 3), 'player left over a pit');
console.log('states seen:', [...seen].join(', '));
console.log('dragon events seen:', [...evSeen].filter((e) => e.startsWith('dragon')).sort().join(', '));
console.log('BOOT DRAGON OK');
