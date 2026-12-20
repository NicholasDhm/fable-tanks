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
run(30);
if (RY.Main.state !== 'title') throw new Error('expected title, got ' + RY.Main.state);
fire('mousemove', 'canvas', { clientX: 700, clientY: 300 });
fire('mousedown', 'canvas', {});
fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');
// menu tour: every item and back
must(menu().sel === ids()[0], 'menu does not start on the first item');
key('ArrowDown'); must(menu().sel === ids()[1], 'Down did not move to the second item');
pick(ids()[ids().length - 1], false);
key('ArrowDown'); must(menu().sel === ids()[0], 'selection did not wrap');
key('ArrowUp'); must(menu().sel === ids()[ids().length - 1], 'Up did not wrap back'); must(menu().sel === 'sound', 'Sound should be the last item');
key('Enter'); must(menu().page === 'sound', 'Enter did not open Sound');
const muted0 = RY.Audio.isMuted(); key('Enter'); must(RY.Audio.isMuted() !== muted0, 'Sound page mute toggle did nothing'); key('Enter');
must(RY.Audio.isMuted() === muted0, 'mute toggle not reversible');
key('ArrowDown'); must(menu().sel === 'load', 'Sound Down'); picker.files = [{ name: 'menu-track.wav', type: 'audio/wav' }]; key('Enter');
must(RY.Audio.trackName() === 'menu-track.wav', 'Sound page Load button did not load the file');
key('ArrowDown'); key('Enter'); must(!RY.Audio.trackName(), 'Sound page clear button did not clear');
key('Escape'); must(menu().page === 'main', 'Esc did not go back from Sound');
pick('howto'); must(menu().page === 'howto', 'How to Play did not open');
run(30); key('Escape'); must(menu().page === 'main', 'Esc did not go back from How to Play');
clickRect('howto'); must(menu().page === 'howto', 'mouse click on How to Play failed'); clickRect('back'); must(menu().page === 'main', 'Back button failed');
pick('missions'); must(menu().page === 'missions', 'Mission Select did not open');
must(menu().sel === 'm0', 'Mission Select should start on the best mission reached');
key('ArrowRight'); must(menu().sel === 'm1', 'Right in grid'); key('ArrowDown'); must(menu().sel === 'm7', 'Down in grid');
menu().sel = 'm20'; key('Enter'); must(RY.Main.state === 'menu', 'locked mission started');
key('ArrowUp'); key('ArrowUp'); key('ArrowUp'); key('ArrowUp'); key('ArrowUp'); key('ArrowUp'); must(menu().sel === 'tog:campaign', 'Up to the mode toggle, got ' + menu().sel);
key('ArrowRight'); must(menu().mode === 'director', 'toggle did not switch to Director\'s Cut');
hover('tog:campaign'); must(menu().sel === 'tog:campaign', 'hover did not highlight'); clickRect('tog:campaign'); must(menu().mode === 'campaign', 'toggle click');
clickRect('tog:director'); must(menu().mode === 'director', 'toggle click director');
key('Escape'); must(menu().page === 'main', 'Esc from missions');
// extensibility: 4 dummy menu items and 2 dummy How to Play sections, keyboard + mouse reachable, then removed
{
  const fired = {};
  pick('howto'); const pages0 = RY.Main.rects().some((r) => r.id === 'next'); key('Escape'); menu().sel = 'campaign'; run(3);
  const base = ids(), dummies = [['dx40', 40], ['dx50', 50], ['dx60', 60], ['dx70', 70]].slice(0, 10 - base.length), dids = dummies.map((d) => d[0]);
  for (const [id, order] of dummies) RY.Menu.register({ id, label: 'Dummy ' + order, sub: 'sub ' + order, order, enter: () => { fired[id] = (fired[id] || 0) + 1; }, badge: () => 'b' + order });
  must(ids().join() === RY.Menu.items().slice().sort((a, b) => a.order - b.order).map((q) => q.id).join() && dids.every((d) => ids().includes(d)) && ids().length === base.length + dids.length, 'registry order wrong: ' + ids());
  run(3);
  const rs = RY.Main.rects();
  must(rs.length === ids().length && rs.every((r, i) => r.y + r.h <= 568 && (i === 0 || r.y >= rs[i - 1].y + rs[i - 1].h)), 'main menu rows overflow or overlap');
  for (const id of ids()) { pick(id, false); must(menu().sel === id, 'keyboard cannot reach ' + id); }
  for (const id of dids) { pick(id); must(fired[id] === 1, 'keyboard Enter did not fire ' + id); clickRect(id); must(fired[id] === 2, 'mouse click did not fire ' + id); }
  for (const id of ids()) { hover(id); must(menu().sel === id, 'hover did not select ' + id); }
  RY.HowTo.register({ id: 'dh1', title: 'Dummy 1', order: 45, draw(c, x, y) { RY.HowTo.heading(c, 'DUMMY ONE', x, y); return 300; } });
  RY.HowTo.register({ id: 'dh2', title: 'Dummy 2', order: 46, draw(c, x, y) { RY.HowTo.heading(c, 'DUMMY TWO', x, y); return 300; } });
  pick('howto'); must(menu().page === 'howto', 'How to Play did not open with extra sections');
  must(RY.Main.rects().some((r) => r.id === 'next') && menu().hp === 0, 'no page arrows with 2 extra sections');
  key('ArrowRight'); must(menu().hp === 1, 'Right did not turn the page');
  for (let i = 0; i < 12; i++) key('ArrowRight');
  const lastPg = menu().hp; key('ArrowRight'); must(menu().hp === lastPg, 'page ran past the last page');
  clickRect('prev'); must(menu().hp === lastPg - 1, 'prev arrow did not turn back'); clickRect('next'); must(menu().hp === lastPg, 'next arrow did not turn the page');
  clickRect('back'); must(menu().page === 'main', 'Back from paged How to Play');
  for (const id of dids) RY.Menu.unregister(id);
  RY.HowTo.unregister('dh1'); RY.HowTo.unregister('dh2'); menu().sel = 'campaign'; run(3);
  must(ids().length === base.length && RY.Main.rects().length === base.length, 'dummy menu items not removed');
  pick('howto'); must(RY.Main.rects().some((r) => r.id === 'next') === pages0, 'page arrows differ from the baseline after removing sections'); key('Escape'); menu().sel = 'campaign';
}
// Campaign mission 1 via mouse, then quit to menu from the pause overlay
clickRect('campaign');
waitFor0('intro', 200);
function waitFor0(st, max) { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); }
waitFor0('play', 400);
must(RY.Main.game.mode === 'campaign' && RY.Main.sim.mode === 'campaign', 'Campaign did not start in campaign mode');
run(20); key('KeyP'); must(RY.Main.paused, 'pause failed'); key('KeyQ'); waitFor0('menu', 100); run(20);
must(!RY.Main.paused && menu().page === 'main', 'Q did not quit to the menu');
// Director's Cut mission 1 via Mission Select, every ability
pick('missions'); must(menu().page === 'missions', 'reopen Mission Select');
key('ArrowUp'); key('ArrowUp'); key('ArrowRight'); must(menu().mode === 'director', 'toggle to Director\'s Cut'); key('ArrowDown'); key('Enter');
waitFor0('intro', 200); waitFor0('play', 400);
must(RY.Main.game.mode === 'director' && RY.Main.sim.mode === 'director', "Director's Cut did not start");
RY.Main.sim.invulnerable = true;
RY.Sim.addTank(RY.Main.sim, 'sentry', 980, 560, 'e').frozen = true;
{
  const sim = RY.Main.sim, p = sim.player;
  const aimAt = (x, y) => fire('mousemove', 'canvas', { clientX: x, clientY: y + 48 });
  const clickL = () => { fire('mousedown', 'canvas', { button: 0 }); run(2); fire('mouseup', 'window', { button: 0 }); };
  aimAt(600, 300);
  key('KeyF'); run(100); must(p.form === 'colossus' && p.xfT >= 66, 'F did not unfold the Colossus');
  must(evSeen.has('shockRing'), 'no shock ring');
  fire('keydown', 'window', { code: 'KeyD' }); run(20);
  aimAt(700, 400); clickL(); run(8); must(evSeen.has('superMissile'), 'click did not fire the Super Missile'); run(70);
  key('Space'); run(8); must(evSeen.has('jump'), 'Space did not jump'); run(60); must(evSeen.has('land'), 'no landing');
  aimAt(520, 200); fire('mousedown', 'canvas', { button: 2 }); fire('mouseup', 'window', { button: 2 }); run(4); must(evSeen.has('teleport'), 'right-click did not teleport'); run(40);
  aimAt(p.x + 200, p.y); fire('keydown', 'window', { code: 'ShiftLeft' }); fire('keyup', 'window', { code: 'ShiftLeft' }); run(4); must(evSeen.has('grappleFire'), 'Shift did not fire the grapple'); run(100);
  aimAt(p.x, p.y - 200); key('KeyE'); run(100);
  fire('keyup', 'window', { code: 'KeyD' });
  must(evSeen.has('grappleAttach') || evSeen.has('grappleMiss'), 'grapple did nothing');
  key('KeyF'); run(60); must(p.form === 'tank' && p.xfT === 0, 'F did not fold back'); must(evSeen.has('transform-1'), 'no fold-back event');
  key('KeyF'); run(100); must(p.form === 'colossus', 'second unfold failed');
}
RY.Main.game.cleared = 0;
killAll0();
function killAll0() { for (const t of RY.Main.sim.tanks) if (t.team === 'e') t.alive = false; }
waitFor0('clear', 400);
must(store.get('ry_best_dc') === '1', 'Director\'s Cut best not saved separately: ' + store.get('ry_best_dc'));
run(60); fire('keydown', 'window', { code: 'Enter' });
waitFor0('intro', 200); waitFor0('play', 400);
must(RY.Main.game.mission === 1 && store.get('ry_best_dc') === '2', 'Director\'s Cut did not advance');
RY.Main.game.lives = 1; RY.Main.sim.invulnerable = false; RY.Main.sim.player.alive = false;
waitFor0('gameover', 400); run(60); key('Enter'); waitFor0('menu', 200); run(20);
// Campaign from the menu
key('Enter'); waitFor0('intro', 200);
run(200, (i) => { if (i === 100) fire('keydown', 'window', { code: 'Enter' }); });
if (RY.Main.state !== 'play') throw new Error('expected play after intro, got ' + RY.Main.state);
fire('keydown', 'window', { code: 'KeyD' });
fire('keydown', 'window', { code: 'KeyW' });
run(330, (i) => {
  fire('mousemove', 'canvas', { clientX: 300 + (i * 3) % 600, clientY: 200 + (i * 2) % 300 });
  if (i % 20 === 0) fire('mousedown', 'canvas', { button: 0 });
  if (i % 20 === 5) fire('mouseup', 'window', { button: 0 });
  if (i === 40) fire('keydown', 'window', { code: 'Space' });
  if (i === 90) fire('mousedown', 'canvas', { button: 2 });
  if (i === 100) { fire('keyup', 'window', { code: 'KeyD' }); fire('keydown', 'window', { code: 'KeyA' }); }
  if (i === 150) fire('keydown', 'window', { code: 'KeyP' });
  if (i === 160) fire('keydown', 'window', { code: 'Escape' });
  if (i === 200) fire('keydown', 'window', { code: 'KeyM' });
  if (i === 210) fire('keydown', 'window', { code: 'KeyM' });
});
if (RY.Main.state === 'title') throw new Error('unexpectedly back at title');

const waitFor = (st, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };
const killAll = () => { for (const t of RY.Main.sim.tanks) if (t.team === 'e') t.alive = false; };
fire('keyup', 'window', { code: 'KeyA' });
// death -> retry same mission with one life fewer
RY.Main.sim.player.alive = false;
waitFor('intro', 400); waitFor('play', 400);
if (RY.Main.game.lives !== 2 || RY.Main.game.mission !== 0) throw new Error('retry state wrong: ' + JSON.stringify(RY.Main.game));
// clear mission 1 -> clear screen -> mission 2, extra life after 4th clear
RY.Main.game.cleared = 3;
killAll();
waitFor('clear', 400);
if (RY.Main.game.lives !== 3) throw new Error('extra life not awarded');
run(60); fire('keydown', 'window', { code: 'Enter' });
waitFor('intro', 200); waitFor('play', 400);
if (RY.Main.game.mission !== 1) throw new Error('did not advance to mission 2');
// game over
RY.Main.game.lives = 1;
RY.Main.sim.player.alive = false;
waitFor('gameover', 400);
run(60); fire('keydown', 'window', { code: 'Enter' });
waitFor('menu', 200); run(20);
// victory
run(40); key('Enter'); waitFor('intro', 200); waitFor('play', 400);
RY.Main.game.mission = RY.LEVELS.length - 1;
killAll();
waitFor('victory', 400);
run(120);
run(10); fire('keydown', 'window', { code: 'Enter' });
waitFor('menu', 200); run(20);
// custom soundtrack: load via picker and via drop, state changes, mute, clear, failure fallback
{
  const key = (code) => fire('keydown', 'window', { code });
  const fakeFile = { name: 'a-very-long-soundtrack-file-name-for-truncation.wav', type: 'audio/wav' };
  run(40); if (RY.Main.state !== 'menu') throw new Error('expected menu for track test');
  pick('sound'); if (menu().page !== 'sound') throw new Error('sound page for track test');
  picker.files = [fakeFile]; key('KeyL');
  if (!picker.clicks) throw new Error('L did not open the picker');
  const el = audioEls[audioEls.length - 1];
  if (!el || !el.loop || RY.Audio.trackName() !== fakeFile.name) throw new Error('custom track not loaded');
  run(30);
  if (!el.paused) throw new Error('custom track plays on title');
  key('Escape'); run(2); pick('campaign'); waitFor('intro', 200); waitFor('play', 400);
  run(5);
  if (el.paused) throw new Error('custom track not playing in play state');
  key('KeyM'); run(2); if (!el.muted) throw new Error('mute not applied to custom track'); key('KeyM'); run(2);
  key('KeyP'); run(3);
  if (!el.paused) throw new Error('custom track not paused on pause');
  key('KeyK'); run(2);
  if (RY.Audio.trackName()) throw new Error('K did not clear the track');
  key('KeyL'); run(2);
  const el2 = audioEls[audioEls.length - 1];
  if (RY.Audio.trackName() !== fakeFile.name || el2 === el) throw new Error('reload while paused failed');
  key('KeyP'); run(5);
  if (el2.paused) throw new Error('custom track did not resume after unpause');
  killAll(); waitFor('clear', 400); run(3);
  if (!el2.paused) throw new Error('custom track still playing on clear');
  el2.ls.error && el2.ls.error();
  if (RY.Audio.trackName()) throw new Error('failed track not dropped');
  fire('drop', 'window', { dataTransfer: { files: [{ name: 'x.mp3', type: 'audio/mpeg' }] } });
  if (RY.Audio.trackName() !== 'x.mp3') throw new Error('drop did not load the track');
  fire('drop', 'window', { dataTransfer: { files: [{ name: 'notes.txt', type: 'text/plain' }] } });
  run(10);
  RY.Audio.clearTrack();
  run(60); fire('keydown', 'window', { code: 'Enter' }); waitFor('intro', 400); waitFor('play', 400);
  console.log('custom track paths ok');
}
console.log('states seen:', [...seen].join(', '));
console.log('final state:', RY.Main.state, 'mission', RY.Main.game.mission + 1, 'lives', RY.Main.game.lives, 'intervals', intervals);
console.log('best saved:', store.get('ry_best'), 'director best saved:', store.get('ry_best_dc'), 'muted saved:', store.get('ry_muted'));
for (const need of ['title', 'menu', 'intro', 'play', 'play(paused)', 'clear', 'gameover', 'victory']) if (!seen.has(need)) throw new Error('never saw state ' + need);
if (store.get('ry_best') !== '2') throw new Error('best mission not persisted');
if (store.get('ry_best_dc') !== '2') throw new Error('director best mission not persisted');
console.log('BOOT PASSED');
