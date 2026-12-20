// Shared stubbed-DOM environment for the co-op mode tests: loads index.html's scripts into a vm context
// with a virtual clock, a fake localStorage and a canvas context that records every fillText.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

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

export function boot(o = {}) {
  const handlers = { window: {}, canvas: {} };
  const store = new Map();
  const vt = { now: 0, timers: [] };
  let rafCb = null, acTime = 0;
  const texts = [];
  const ctx2d = stub({ measureText: (s) => ({ width: String(s).length * 7 }), fillText: (s, x, y) => { texts.push({ s: String(s), x, y }); } });
  const canvas = stub({
    width: 1040, height: 688, style: {},
    getContext: () => ctx2d,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1040, height: 688 }),
    addEventListener: (t, f) => { (handlers.canvas[t] ||= []).push(f); }
  });
  class FakeAudioContext {
    constructor() { this.state = 'running'; this.sampleRate = 44100; this.destination = stub(); }
    get currentTime() { return acTime; }
    resume() { return Promise.resolve(); }
    createBuffer() { return stub({ getChannelData: () => new Float32Array(22050) }); }
  }
  for (const m of ['createOscillator', 'createGain', 'createBiquadFilter', 'createBufferSource', 'createDynamicsCompressor']) {
    FakeAudioContext.prototype[m] = () => stub({ gain: stub({ value: 0 }), frequency: stub({ value: 0 }) });
  }
  class FakeAudio {
    constructor() { this.paused = true; this.loop = false; this.volume = 1; this.muted = false; }
    addEventListener() {} removeAttribute() {} play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; }
  }
  const idb = { open() { const req = {}; req.result = { createObjectStore() {}, transaction: () => ({ objectStore: () => ({ put() {}, delete() {}, get: () => ({ result: undefined }) }) }) }; return req; } };
  const sandbox = {
    console, Math, Date, JSON, Float32Array, Float64Array, Int16Array, Uint8Array, Uint32Array, Promise, Symbol, Map, Set,
    document: { getElementById: () => canvas, createElement: () => stub(), addEventListener() {}, hidden: false },
    Audio: FakeAudio, indexedDB: idb,
    setTimeout: (fn, ms) => { vt.timers.push({ at: vt.now + (ms || 0), fn }); return vt.timers.length; },
    setInterval: () => 1, clearInterval() {}, clearTimeout() {},
    performance: { now: () => vt.now },
    URL: { createObjectURL: () => 'blob:fake', revokeObjectURL() {} },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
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
  const runTimers = () => { vt.timers.sort((a, b) => a.at - b.at); while (vt.timers.length && vt.timers[0].at <= vt.now) vt.timers.shift().fn(); };
  const fire = (kind, target, ev) => { for (const f of handlers[target][kind] || []) f(Object.assign({ preventDefault() {}, clientX: 520, clientY: 300, button: 0 }, ev)); };
  const env = { RY, sandbox, store, vt, texts, scripts, handlers, ctx: ctx2d, fire, runTimers,
    frame() { vt.now += 1000 / 60; acTime += 1 / 60; runTimers(); const cb = rafCb; rafCb = null; cb(vt.now); },
    run(n, per) { for (let i = 0; i < n; i++) { per && per(i); env.frame(); } },
    key(code) { fire('keydown', 'window', { code }); fire('keyup', 'window', { code }); env.run(2); },
    // the text drawn by fn(ctx), as one array of strings
    drawn(fn) { texts.length = 0; fn(ctx2d); return texts.map((t) => t.s); }
  };
  return env;
}
