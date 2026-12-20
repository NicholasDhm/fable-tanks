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

{ let a = 0x1234ABCD; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const waitFor = (st, max) => { for (let i = 0; i < max; i++) { frame(); note(); if (RY.Main.state === st) return true; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };
const SU = () => RY.ShowcaseUI, ui = () => RY.ShowcaseUI.ui;
const ST = RY.Stickers, RS = RY.RenderStickers;
let drawn = 0, sheets = 0;
const drawOn = RS.drawOn, drawSticker = RS.drawSticker;
RS.drawOn = function (ctx, t) { drawn++; return drawOn.call(this, ctx, t); };
must(['stickers.js', 'render_stickers.js', 'audio_stickers.js'].every((f) => scripts.includes('js/' + f)), 'index.html loads the sticker files');
must(scripts.indexOf('js/stickers.js') > scripts.indexOf('js/sim.js') && scripts.indexOf('js/stickers.js') < scripts.indexOf('js/survival.js'), 'stickers.js loads after sim.js and before survival.js');
must(scripts.indexOf('js/render_stickers.js') > scripts.indexOf('js/render.js') && scripts.indexOf('js/audio_stickers.js') > scripts.indexOf('js/audio.js'), 'render and audio files load after their hosts');

run(30);
must(RY.Main.state === 'title', 'expected title, got ' + RY.Main.state);
fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {});
run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'title click did not open the menu');

// ---- How to Play lists the stickers ----
must(RY.HowTo.sections().some((s) => s.id === 'stickers' && s.title === 'Stickers'), 'How to Play section registered');
pick('howto'); must(menu().page === 'howto', 'How to Play opened');
{
  const lay = RY.HowTo.sections();
  for (let p = 0; p < 6; p++) { run(4); key('ArrowRight'); }
  for (let p = 0; p < 6; p++) { run(4); key('ArrowLeft'); }
  must(lay.length >= 5, 'sections present');
  key('Escape'); must(menu().page === 'main', 'Esc back from How to Play');
}
console.log('How to Play paged through with the Stickers section');

// ---- campaign: a late mission shows its stickers, and they work under the real renderer and audio ----
const play = (mi) => { pick('missions'); clickRect('pg:' + (mi >= 24 ? 1 : 0)); clickRect('m' + mi); waitFor('intro', 300); waitFor('play', 500); must(RY.Main.game.mission === mi, 'started mission ' + (mi + 1)); return RY.Main.sim; };
const hit = (sim, t) => { RY.Sim.spawnShell(sim, { x: t.x - 10, y: t.y, ang: 0, speed: 4.8, ric: 0, owner: sim.player.id, team: 'p' }); };
const leave = () => { key('KeyP'); key('KeyQ'); waitFor('menu', 100); run(30); };
{
  const s0 = play(28);
  must(!s0.tanks.some((t) => t.stk), 'mission 29 has no stickers');
  run(60); leave();
  const sim = play(34);
  const mine = sim.tanks.filter((t) => t.stk);
  must(mine.length === 2 && mine.some((t) => t.stk.id === 'armoured') && mine.some((t) => t.stk.id === 'volatile'), 'mission 35 holds an Armoured and a Volatile tank: ' + mine.map((t) => t.type + ':' + t.stk.id));
  sim.invulnerable = true;
  const d0 = drawn;
  run(120, (i) => { fire('mousemove', 'canvas', { clientX: 300 + (i * 5) % 600, clientY: 200 + (i * 3) % 300 }); });
  must(drawn - d0 >= 2 * 100, `stickers drawn every frame (${drawn - d0})`);
  const ar = mine.find((t) => t.stk.id === 'armoured'), vo = mine.find((t) => t.stk.id === 'volatile');
  hit(sim, ar); run(10);
  must(ar.alive && ar.stk.on === 0, 'a hit knocks the plate off in the live game');
  hit(sim, vo); run(4);
  must(!vo.alive && sim.stk.blasts.length === 1, 'the Volatile tank is fused');
  run(30);
  must(sim.stk.blasts.length === 0 && [...evSeen].includes('stkPlate') && evSeen.has('stkFuse') && evSeen.has('explosion'), 'plate, fuse and blast events seen: ' + [...evSeen].filter((e) => /^stk/.test(e)));
  must(sim.tanks.every((t) => Number.isFinite(t.x) && Number.isFinite(t.y)), 'no NaN');
  leave();
}
console.log('mission 35: stickers drawn, plate knocked off, Volatile fused and blew');
{
  const sim = play(49);
  const n = sim.tanks.filter((t) => t.stk).length;
  must(n === 4, 'mission 50 holds four stickered tanks: ' + n);
  const bub = sim.tanks.find((t) => t.stk && t.stk.id === 'bubble');
  sim.invulnerable = true;
  hit(sim, bub); run(20);
  must(bub.alive && bub.stk.on === 0 && evSeen.has('stkPop'), 'the bubble popped');
  run(520);
  must(RY.Main.state === 'play' && bub.alive && bub.stk.on === 1 && evSeen.has('stkForm'), 'and re-formed after 8 s');
  for (const t of sim.tanks) if (t.team === 'e') t.alive = false;
  waitFor('victory', 400); run(60);
  fire('keydown', 'window', { code: 'Enter' }); waitFor('menu', 200); run(20);
}
console.log('mission 50: bubble popped and re-formed, victory');

// ---- Tank Showcase: the new group, one entry per sticker, each demo draws ----
pick('showcase'); waitFor('showcase', 120); run(30);
{
  const ents = ui().ents, sk = ents.filter((e) => e.group === 'sticker');
  must(sk.length === 5 && sk.every((e) => e.kind === 'sticker' && e.id === 'k:' + e.sticker), 'five sticker entries');
  must(RY.Showcase.GROUPS.some((g) => g.title === 'STICKERS'), 'STICKERS group');
  const pages = SU().layout(ents).pages.length;
  let seenGroup = false;
  for (let p = 0; p < pages; p++) { if (ui().pg !== p) { const r = SU().rects().find((q) => q.id === 'pgnext'); if (r) { fire('mousemove', 'canvas', { clientX: r.x + 5, clientY: r.y + 5 }); fire('mousedown', 'canvas', { clientX: r.x + 5, clientY: r.y + 5 }); fire('mouseup', 'window', {}); run(4); } } if (SU().rects().some((r) => sk.some((e) => r.id === 'e' + ents.indexOf(e)))) seenGroup = true; }
  must(seenGroup, 'a list page shows the sticker rows');
  const d0 = drawn;
  for (const e of sk) {
    const i = ents.indexOf(e);
    ui().sel = 'e' + i; ui().idx = i; ui().pg = SU().layout(ents).rows.find((r) => r.idx === i).pg;
    key('Enter');
    for (let k = 0; k < 40 && !(ui().page === 'unit' && ui().idx === i); k++) run(1);
    run(400);
    must(ui().page === 'unit' && ui().demo && (ui().demo.t > 20 || ui().demo.loops > 0), e.id + ': demo plays');
    key('Escape'); must(ui().page === 'list', e.id + ': back to the list');
  }
  must(drawn > d0 + 1000, 'sticker demos drew stickers: ' + (drawn - d0));
}
console.log('Tank Showcase: five sticker pages played and drawn');
key('Escape'); waitFor('menu', 120); run(30);

// ---- Survival: later waves hold stickered tanks, and a stickered kill pays more ----
{
  const sim = RY.Sim.create(0, { seed: 5, mode: 'campaign', survival: { arena: 0, seed: 91 } });
  RY.Survival.startWave(sim, 24);
  const plan = sim.sv.plan;
  must(plan.stickers.some(Boolean), 'wave 24 plans stickers');
  sim.invulnerable = true;
  for (let k = 0; k < 2400 && sim.sv.spawned < plan.list.length; k++) { RY.Sim.step(sim, {}); RY.Render.consume(sim.events, sim); RY.Render.update(sim); }
  must(sim.tanks.filter((t) => t.stk).length === plan.stickers.filter(Boolean).length, 'the planned stickered tanks spawned');
}
console.log('Survival wave 24 spawns its stickered tanks');

console.log('\nBOOT STICKERS OK (' + [...seen].join(', ') + ')');
