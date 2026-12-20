// The form registry: ordering, transforms, lockouts, input, routing, audio dispatch, HUD layout, mode gating.
// A fixture form (fixture_form.js) is registered at runtime to prove a new form needs only its own files.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
const timers = [];
const handlers = {};
const sandbox = {
  console, Math, JSON, Date, Float32Array,
  localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) },
  setInterval: (fn) => { timers.push(fn); return timers.length; }, clearInterval: () => {},
  addEventListener: (type, fn) => { (handlers[type] ||= []).push(fn); }
};
const ctx = vm.createContext(sandbox);
const load = (f, dir = 'js') => vm.runInContext(fs.readFileSync(path.join(root, dir, f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'ai', 'sim', 'stickers', 'form_colossus', 'lumen', 'wyrm', 'form_lumen', 'form_wyrm', 'survival', 'exp_mods', 'rooms', 'hazards', 'expedition', 'forms_hud']) load(f);
const RY = ctx.RY, S = RY.Sim, E = RY.Expedition, V = RY.Survival, F = RY.Forms, C = RY.CFG;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } };
const section = (t) => console.log('\n' + t);
const say = (m) => console.log(m);
const throws = (fn) => { try { fn(); return false; } catch (e) { return true; } };

// registered only now, by the test: this file is all a new form needs besides its script tag
load('fixture_form', 'test');
const FX = RY.FIXTURE, LOG = RY.FixtureLog;
const BUILT = ['colossus', 'lumen', 'wyrm'], ALL = [...BUILT, 'fixture'];
const LOCKFIELD = { lumen: 'lock', wyrm: 'wlock', fixture: 'fxLock' };

const run = (sim, n, inp) => { for (let k = 0; k < n; k++) S.step(sim, inp || {}); };
const evs = (sim, type) => sim.events.filter((e) => e.type === type);
const director = (seed = 3) => { const sim = S.create(0, { seed, mode: 'director' }); sim.tanks.length = 1; sim.shells = []; return sim; };
const press = (sim, key) => { S.step(sim, { formKey: key }); const seen = sim.events.map((e) => e.type); for (let k = 0; k < 150; k++) S.step(sim, {}); return seen; };

section('1. registry');
{
  ok(F.list().map((f) => f.id).join() === 'colossus,lumen,wyrm,fixture', 'list() is not sorted by order: ' + F.list().map((f) => f.id));
  ok(F.get('fixture') && F.get('fixture').name === 'Fixture' && F.get('nope') === null, 'get()');
  ok(F.byKey('KeyF').id === 'colossus' && F.byKey('KeyG').id === 'lumen' && F.byKey('KeyH').id === 'wyrm' && F.byKey('KeyJ').id === 'fixture' && F.byKey('KeyZ') === null, 'byKey()');
  ok(F.get('fixture').keyLabel === 'J', 'key label');
  const early = F.register({ id: 'early', key: 'KeyU', order: 5, sim: {} });
  ok(F.list()[0].id === 'early', 'a lower order did not sort first');
  F.unregister('early');
  ok(!F.get('early') && !F.byKey('KeyU'), 'unregister left the form or its key behind');
  ok(throws(() => F.register({ id: 'clash', key: 'KeyF' })), 'a key already in use was accepted');
  ok(throws(() => F.register({ id: 'tank', key: 'KeyU' })) && throws(() => F.register({ id: 'expmore', key: 'KeyU' })) && throws(() => F.register({ id: 'svmore', key: 'KeyU' })), 'reserved ids were accepted');
  ok(throws(() => F.register({ id: 'Bad Id', key: 'KeyU' })) && throws(() => F.register({ id: 'nokey' })), 'malformed definitions were accepted');
  const before = F.list().length;
  F.register({ id: 'fixture', key: 'KeyJ', order: 40, color: '#e0c030', sim: F.get('fixture').sim, render: F.get('fixture').render, audio: F.get('fixture').audio, hud: F.get('fixture').hud });
  ok(F.list().length === before, 're-registering an id duplicated it');
  load('fixture_form', 'test');
  ok(F.list().length === before && F.list()[3].id === 'fixture', 'loading the fixture again changed the registry');
  ok(RY.HowTo.sections().some((s) => s.id === 'form:fixture') && RY.HowTo.sections().some((s) => s.id === 'form:wyrm'), 'forms did not register How to Play sections');
  const sec = RY.HowTo.sections().filter((s) => s.id.startsWith('form:')).map((s) => s.id);
  ok(sec.join() === 'form:colossus,form:lumen,form:wyrm,form:fixture', 'How to Play sections out of order: ' + sec);
  say(`registry: ${F.list().map((f) => f.id + '(' + f.keyLabel + ')').join(', ')}; reserved ids, key clashes and bad ids rejected; How to Play sections follow the order`);
}

section('2. transform, fold back and cross-morph for every pair');
{
  let pairs = 0;
  for (const a of ALL) {
    // tank -> a, a -> tank
    const sim = director(), p = sim.player;
    const seen = press(sim, a);
    ok(p.form === a, `${a}: key did not transform from the tank (form ${p.form})`);
    ok(seen.some((t) => t.startsWith(a)) || a === 'colossus', `${a}: no announce event on the transform`);
    press(sim, a);
    ok(p.form === 'tank', `${a}: the same key did not fold back (form ${p.form})`);
    for (const b of ALL) {
      const s2 = director(), q = s2.player;
      press(s2, a);
      ok(q.form === a, `${a}->${b}: setup`);
      S.step(s2, { formKey: b });
      pairs++;
      if (a === b) {
        for (let k = 0; k < 150; k++) S.step(s2, {});
        ok(q.form === 'tank', `${a}->${a}: pressing the current form's key did not fold to the tank (form ${q.form})`);
      } else {
        ok(q.form === b && q.morph && q.morph.from === a && q.morph.to === b, `${a}->${b}: key did not cross-morph (form ${q.form}, morph ${JSON.stringify(q.morph)})`);
        const types = s2.events.map((e) => e.type);
        ok(types.filter((t) => F.owner(t) && F.owner(t).id === b).length >= 1, `${a}->${b}: the arriving form did not announce`);
        for (let k = 0; k < 150; k++) S.step(s2, {});
        ok(q.form === b && q.morph === null && q.alive, `${a}->${b}: did not settle into the target`);
        press(s2, b);
        ok(q.form === 'tank', `${a}->${b}: could not fold back after the cross-morph`);
      }
    }
  }
  say(`${ALL.length} forms: tank -> form -> tank for each, and ${pairs} ordered pairs (including a form onto itself) checked`);
}

section('3. lockouts');
{
  for (const id of ['lumen', 'wyrm', 'fixture']) {
    const f = F.get(id), field = LOCKFIELD[id];
    const sim = director(), p = sim.player;
    p[field] = 50;
    ok(F.lock(id, p) === 50, `${id}: lock() does not report the lockout`);
    S.step(sim, { formKey: id });
    ok(p.form === 'tank' && evs(sim, id + 'Deny').length === 1, `${id}: key worked or did not deny during the lockout`);
    run(sim, 100);
    ok(p[field] === 0, `${id}: the lockout did not run down`);
    press(sim, id);
    ok(p.form === id, `${id}: key did not work after the lockout`);
    // cross-morph into a locked form from another one
    const other = ALL.find((q) => q !== id);
    const s2 = director(), q = s2.player;
    press(s2, other);
    q[field] = 40;
    S.step(s2, { formKey: id });
    ok(q.form === other && evs(s2, id + 'Deny').length === 1, `${id}: cross-morph into a locked form went through (form ${q.form})`);
    ok(f.lockMax > 0, `${id}: no lockMax for the selector ring`);
  }
  ok(F.lock('colossus', director().player) === 0, 'the Colossus has no lockout');
  say('lumen, wyrm and fixture: denied from the tank and from another form while locked, work once it runs down');
}

section('4. the fixture: ability, damage hook, HUD slot');
{
  const sim = director(), p = sim.player;
  const foe = S.addTank(sim, 'sentry', p.x + 50, p.y, 'e'); foe.frozen = true; foe.grace = 999; foe.hp = foe.maxHp = 1;
  sim.tanks.length = 2;
  press(sim, 'fixture');
  ok(p.form === 'fixture' && p.fxT >= FX.DUR && p.fxArmor === FX.ARMOR, 'fixture not ready after the transform');
  const slots0 = F.get('fixture').hud.slots(p);
  ok(slots0.length === 1 && slots0[0].name === 'PULSE' && slots0[0].on && slots0[0].cd === 0, 'HUD slot not ready before the pulse');
  S.step(sim, { primary: true, ax: p.x + 50, ay: p.y });
  ok(evs(sim, 'fixturePulse').length === 1 && !foe.alive, 'the click ability did not pulse and hit the tank');
  const slots1 = F.get('fixture').hud.slots(p);
  ok(slots1[0].cd > 0.9, 'HUD slot shows no cooldown after the pulse');
  S.step(sim, { primary: true }); ok(evs(sim, 'fixturePulse').length === 0, 'pulse fired inside its cooldown');
  run(sim, FX.CD);
  S.step(sim, { primary: true }); ok(evs(sim, 'fixturePulse').length === 1, 'pulse did not come back after the cooldown');
  // damage hook
  const hp = p.hp;
  for (let i = 0; i < FX.ARMOR; i++) { p.iframes = 0; S.damageTank(sim, p, 1, 'shell'); ok(p.alive && p.hp === hp && p.form === 'fixture', `armour hit ${i + 1} was not absorbed`); }
  ok(p.fxArmor === 0, 'armour not spent');
  p.iframes = 0; S.damageTank(sim, p, 1, 'shell');
  ok(p.form === 'tank' && p.alive && p.fxLock === FX.LOCK, 'the hit after the armour did not collapse the form into a lockout');
  say(`fixture: pulse kills a tank at 50 px, cooldown ${FX.CD} ticks shown on its HUD slot, ${FX.ARMOR} hits absorbed then a ${FX.LOCK}-tick lockout`);
}

section('5. standard input mapping');
{
  const keyHandlers = () => handlers;
  const canvas = { addEventListener: (type, fn) => { (handlers['canvas:' + type] ||= []).push(fn); }, getBoundingClientRect: () => ({ left: 0, top: 0, width: RY.LW, height: RY.LH }) };
  ctx.window = ctx;
  load('input');
  const I = RY.Input;
  I.attach(canvas);
  const fire = (type, e) => { for (const fn of handlers[type] || []) fn(Object.assign({ code: '', repeat: false }, e)); };
  const cfire = (type, e) => { for (const fn of handlers['canvas:' + type] || []) fn(Object.assign({ clientX: 100, clientY: 300, button: 0 }, e)); };
  const tap = (code) => { fire('keydown', { code }); fire('keyup', { code }); };
  const take = () => I.playerInput();

  ok(I.playerInput().formKey === null, 'formKey set with no key pressed');
  const expect = { KeyF: 'colossus', KeyG: 'lumen', KeyH: 'wyrm', KeyJ: 'fixture' };
  for (const [code, id] of Object.entries(expect)) { tap(code); ok(take().formKey === id, `${code} did not map to ${id}`); ok(take().formKey === null, `${code}: formKey was not consumed`); }
  tap('KeyZ'); ok(take().formKey === null, 'an unbound key set formKey');
  // a key learned from the registry after input.js was loaded
  F.register({ id: 'later', key: 'KeyK', order: 50, sim: {} });
  tap('KeyK'); ok(take().formKey === 'later', 'a form registered later was not picked up by input');
  F.unregister('later');
  tap('KeyK'); ok(take().formKey === null, 'an unregistered form key still maps');
  fire('keydown', { code: 'Space' });
  let inp = take();
  ok(inp.space === true && inp.spaceHeld === true && inp.mine === true, 'Space: space, spaceHeld and mine');
  ok(take().space === false && take().spaceHeld === true, 'Space: one-shot not consumed or hold lost');
  fire('keyup', { code: 'Space' });
  ok(take().spaceHeld === false, 'Space release did not clear spaceHeld');
  tap('ShiftLeft'); ok(take().shift === true, 'Shift'); tap('ShiftRight'); ok(take().shift === true, 'Right Shift'); tap('KeyE'); ok(take().shift === true, 'E'); ok(take().shift === false, 'shift not consumed');
  cfire('mousedown', { button: 0 });
  inp = take();
  ok(inp.primary === true && inp.fire === true && inp.secondary === false, 'left click: primary and fire');
  ok(take().primary === false && take().fire === true, 'left click: primary not consumed or hold lost');
  window_mouseup(0);
  ok(take().fire === false, 'left release did not clear fire');
  cfire('mousedown', { button: 2 });
  inp = take();
  ok(inp.secondary === true && inp.mine === true && inp.primary === false && inp.fire === false, 'right click: secondary and mine only');
  window_mouseup(2);
  fire('keydown', { code: 'KeyD' }); fire('keydown', { code: 'KeyS' });
  inp = take();
  ok(inp.mx === 1 && inp.my === 1, 'WASD axes');
  cfire('mousemove', { clientX: 520, clientY: 344 });
  inp = take();
  ok(Math.abs(inp.ax - 520) < 1e-6 && Math.abs(inp.ay - (344 - C.HUD)) < 1e-6, `aim point ${inp.ax},${inp.ay}`);
  ok(Object.keys(inp).sort().join() === 'ax,ay,fire,formKey,mine,mx,my,primary,secondary,shift,space,spaceHeld', 'the standard input set has other keys: ' + Object.keys(inp).sort());
  I.clear(); tap('KeyG'); I.clear(); ok(take().formKey === null, 'clear() left a pending form key');
  const main = fs.readFileSync(path.join(root, 'js/main.js'), 'utf8'), eui = fs.readFileSync(path.join(root, 'js/expedition_ui.js'), 'utf8');
  ok(/I\.playerInput\(\)/.test(main) && /I\(\)\.playerInput\(\)/.test(eui), 'main.js and expedition_ui.js do not both build input with playerInput()');
  say('F/G/H/J -> formKey by registry, Space/Shift/E/left/right click -> space, spaceHeld, mine, shift, primary, secondary, fire; main.js and expedition_ui.js use playerInput()');
  function window_mouseup(button) { for (const fn of handlers.mouseup || []) fn({ button }); }
}

// the audio modules attach to the registry through the forms' own register calls
  const clock = { t: 0 };
  const stub = new Proxy(function () {}, {
    get(_, k) {
      if (k === 'currentTime') return clock.t;
      if (k === 'state') return 'running';
      if (k === 'sampleRate') return 44100;
      if (k === 'getChannelData') return () => new Float32Array(22050);
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return undefined;
      return stub;
    },
    set() { return true; }, apply() { return stub; }, construct() { return stub; }
  });
  ctx.AudioContext = function () { return stub; };
  ctx.Audio = function () {};
  ctx.indexedDB = undefined;
  load('audio'); load('audio_lumen'); load('audio_wyrm'); load('form_lumen'); load('form_wyrm');

section('6. event routing by prefix');
{
  const o = (t) => (F.owner(t) ? F.owner(t).id : null);
  ok(o('lumenBeamStart') === 'lumen' && o('wyrmWhip') === 'wyrm' && o('colossusMorph') === 'colossus' && o('fixturePulse') === 'fixture', 'built-in prefixes');
  ok(o('expRoom') === null && o('svTag') === null && o('fire') === null && o('transform') === null && o('tankDestroyed') === null, 'engine events were claimed by a form');
  F.register({ id: 'fix', key: 'KeyK', order: 60, sim: {}, render: { consume: (e) => LOG.consumed.push('fix:' + e.type) } });
  ok(o('fixturePulse') === 'fixture' && o('fixOther') === 'fix', 'the longest id did not win');
  ok(F.consume({ type: 'fixOther' }, {}) === true && LOG.consumed.includes('fix:fixOther'), 'consume() did not reach the owner');
  F.unregister('fix');
  LOG.consumed.length = 0;
  ok(F.consume({ type: 'fixturePulse' }, {}) === true && LOG.consumed.join() === 'fixturePulse', 'consume() did not reach the fixture');
  ok(F.consume({ type: 'tankDestroyed' }, {}) === false && LOG.consumed.length === 1, 'consume() claimed an engine event');
  ok(F.hitStop({ type: 'fixturePulse' }) === 3 && F.hitStop({ type: 'lumenBeamStart' }) === 2 && F.hitStop({ type: 'fire' }) === 0, 'hit stop by owner');
  say('events and sfx names route by id prefix (longest wins); engine events are not claimed; hit stop comes from the owner');
}

section('7. music layers and loops for the active form only');
{
  const mkSim = (form, holes) => ({ player: { alive: true, form }, holes: holes ? [{}] : [] });
  const calls = {};
  const saved = {};
  for (const id of ['colossus', 'lumen', 'wyrm', 'fixture']) {
    const f = F.get(id);
    if (!f.audio.loops) continue;
    calls[id] = [];
    saved[id] = f.audio.loops;
    f.audio.loops = (sim, p, on) => { calls[id].push(on ? 1 : 0); };
  }
  const A = { id: undefined, setForm(id) { this.id = id; } };
  F.audioFrame(A, mkSim('fixture'), true);
  ok(A.id === 'fixture' && calls.fixture.join() === '1' && calls.lumen.length === 0 && calls.wyrm.length === 0, 'only the active form got loops, setForm(fixture)');
  F.audioFrame(A, mkSim('lumen'), true);
  ok(A.id === 'lumen' && calls.fixture.join() === '1,0' && calls.lumen.join() === '1', 'switching form did not stop the old loops exactly once');
  F.audioFrame(A, mkSim('lumen'), true);
  ok(calls.fixture.join() === '1,0' && calls.lumen.join() === '1,1' && calls.wyrm.length === 0, 'an idle form was called again');
  F.audioFrame(A, mkSim('tank'), true);
  ok(A.id === null && calls.lumen.join() === '1,1,0', 'back to the tank did not silence the form');
  F.audioFrame(A, mkSim('wyrm', false), true); F.audioFrame(A, mkSim('lumen', true), true);
  ok(calls.wyrm.join() === '1,1', 'a Wyrm sinkhole did not keep its loop while another form is active: ' + calls.wyrm.join());
  F.audioFrame(A, mkSim('lumen', false), true);
  ok(calls.wyrm.join() === '1,1,0', 'the sinkhole loop did not stop once it closed: ' + calls.wyrm.join());
  F.audioFrame(A, { player: { alive: false, form: 'lumen' }, holes: [] }, true);
  ok(A.id === null, 'a dead player still has an active form');
  F.audioFrame(A, mkSim('fixture'), false);
  ok(A.id === null, 'paused/off frame kept a form active');
  F.quiet(); F.silence(A);
  for (const id in saved) F.get(id).audio.loops = saved[id];
  ok(F.musicLayers().map((f) => f.id).join() === 'colossus,lumen,wyrm,fixture', 'musicLayers() not the forms with a music layer');

  // the real mixer, started below with a stand-in AudioContext
  const AU = RY.Audio;
  const steps = {};
  const spied = {};
  for (const f of F.musicLayers()) { steps[f.id] = 0; spied[f.id] = f.audio.music.step; f.audio.music.step = () => { steps[f.id]++; }; }
  AU.init(); AU.music('game');
  ok(timers.length === 1, 'the mixer did not start its scheduler');
  const tickTo = (t) => { while (clock.t < t - 1e-9) { clock.t += 0.05; timers[0](); } };
  const reset = () => { for (const k in steps) steps[k] = 0; };
  tickTo(1);
  ok(Object.values(steps).every((n) => n === 0), 'a layer played with no form active: ' + JSON.stringify(steps));
  AU.setForm('fixture'); reset(); tickTo(2);
  ok(steps.fixture > 0 && steps.lumen === 0 && steps.wyrm === 0 && steps.colossus === 0, 'active layer: ' + JSON.stringify(steps));
  AU.setForm('lumen'); reset(); tickTo(3.2);
  ok(steps.lumen > 0 && steps.wyrm === 0 && steps.colossus === 0 && steps.fixture > 0, 'tail of the old layer plus the new one: ' + JSON.stringify(steps));
  reset(); tickTo(6);
  ok(steps.lumen > 0 && steps.fixture === 0, 'the old layer outlived its tail: ' + JSON.stringify(steps));
  AU.setForm(null); reset(); tickTo(8.5);
  ok(steps.lumen > 0, 'the layer cut out with no tail');
  tickTo(9.5); reset(); tickTo(14);
  ok(Object.values(steps).every((n) => n === 0), 'a layer kept playing after its tail: ' + JSON.stringify(steps));
  // sfx fall through to the owner of the name, and an unknown name is harmless
  LOG.sfx.length = 0;
  AU.sfx('fixturePulse'); AU.sfx('fire', { kind: 'player' }); AU.sfx('somethingElse');
  ok(LOG.sfx.join() === 'fixturePulse', 'sfx routing: ' + LOG.sfx.join());
  for (const f of F.musicLayers()) f.audio.music.step = spied[f.id];
  AU.dispose();
  say('loops and music steps go to the active form only (previous form for its tail); a sinkhole keeps the Wyrm loop; sfx route to the owner');
}

section('8. HUD layout at 3, 5 and 6 forms');
{
  const W = C.COLS * C.CELL, H = C.ROWS * C.CELL + C.HUD, HL = RY.FormsHud.layout;
  const rectsOf = (L) => [...L.tabs, ...L.slots];
  const inside = (r, b) => r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const dummies = [];
  const addDummy = () => { const id = 'dummy' + dummies.length; F.register({ id, key: 'Digit' + (dummies.length + 1), order: 100 + dummies.length, color: '#8899aa', sim: {}, render: { tabIcon() {} } }); dummies.push(id); };
  for (const n of [3, 5, 6]) {
    if (n === 3) F.unregister('fixture'); else if (!F.get('fixture')) load('fixture_form', 'test');
    while (F.list().length < n) addDummy();
    while (F.list().length > n) F.unregister(dummies.pop());
    ok(F.list().length === n, `registry has ${n} forms`);
    let first = null;
    for (const slots of [0, 1, 3, 4, 5, 7]) {
      const L = HL(n, slots, 7, W, H), all = rectsOf(L);
      ok(L.tabs.length === n && L.slots.length === slots, `${n} forms / ${slots} slots: rect counts`);
      ok(all.every((r) => inside(r, { x: 0, y: 0, w: W, h: H })), `${n} forms / ${slots} slots: a rect leaves the canvas`);
      ok(all.every((r) => inside(r, L.panel)) && inside(L.panel, { x: 0, y: 0, w: W, h: H }), `${n} forms / ${slots} slots: rects leave the panel or the panel leaves the canvas`);
      let hit = false; for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (overlap(all[i], all[j])) hit = true;
      ok(!hit, `${n} forms / ${slots} slots: rects overlap`);
      if (!first) first = L.tabs.map((t) => t.x).join(); else ok(L.tabs.map((t) => t.x).join() === first, `${n} forms: the tabs move when the slot count changes`);
    }
    // drawn with a recording canvas: every registered form gets a tab label, the current form's slots follow
    const texts = [];
    RY.Render = { rr() {}, text(c, t) { texts.push(t); } };
    const cx = new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
    const sim = director(), pl = sim.player; if (F.get('fixture')) press(sim, 'fixture');
    RY.FormsHud.draw(cx, pl);
    ok(F.list().every((f) => texts.includes(f.keyLabel)) && (n === 3 || texts.includes('PULSE')), `${n} forms: draw() skipped a tab or the form's slots (${texts})`);
    delete RY.Render;
  }
  while (dummies.length) F.unregister(dummies.pop());
  if (!F.get('fixture')) load('fixture_form', 'test');
  ok(F.list().length === 4, 'dummies left behind');
  say('selector + slots for 3, 5 and 6 forms (0..7 slots): inside the 1040 x 688 canvas and the panel, no overlaps, tabs stay put when the slot count changes');
}

section("9. Director's Cut, Expeditions, and the modes that ignore forms");
{
  // Expedition started in Director's Cut mode
  const arena = (o) => {
    const sim = E.create(0, Object.assign({ seed: 5 }, o)), ex = sim.exp, TT = C.TILE;
    sim.tanks = [sim.player]; sim.shells = []; sim.mines = []; sim.mortars = [];
    ex.barrels = []; ex.pickups = []; ex.sl = []; ex.gates = []; ex.carry = []; ex.pre = [];
    if (ex.shut) { for (const [cx, cy] of ex.shut.cells) sim.grid[cy][cx] = TT.FLOOR; ex.shut = null; }
    for (let y = 1; y < C.ROWS - 1; y++) for (let x = 1; x < C.COLS - 1; x++) sim.grid[y][x] = TT.FLOOR;
    ex.floor = new Uint8Array(C.COLS * C.ROWS); ex.proof = new Uint8Array(C.COLS * C.ROWS); ex.beltOn = true; sim.status = 'play';
    return sim;
  };
  const step = (sim, n, inp) => { for (let i = 0; i < n; i++) E.update(sim, inp || {}); };
  const sim = arena({ mode: 'director' }), p = sim.player;
  ok(sim.mode === 'director' && sim.exp, "the Expedition is not in Director's Cut mode");
  p.x = 400; p.y = 300;
  for (const id of ALL) {
    step(sim, 1, { formKey: id }); step(sim, 120);
    ok(p.form === id, `Expedition, Director's Cut: ${id} key did not transform (form ${p.form})`);
    if (id === 'fixture') {
      let pulses = 0; for (let i = 0; i < 2; i++) { E.update(sim, { primary: true, ax: 700, ay: 300 }); pulses += evs(sim, 'fixturePulse').length; }
      ok(pulses === 1 && p.fxCd > 0, 'the fixture ability did not run in an Expedition');
    }
    step(sim, 1, { formKey: id }); step(sim, 120);
    ok(p.form === 'tank', `Expedition, Director's Cut: ${id} key did not fold back (form ${p.form})`);
  }
  step(sim, 1, { formKey: 'fixture' }); step(sim, 120); step(sim, 1, { formKey: 'lumen' }); step(sim, 120);
  ok(p.form === 'lumen', 'Expedition: fixture -> lumen cross-morph');
  const plain = arena({}), q = plain.player;
  step(plain, 1, { formKey: 'fixture' }); step(plain, 100, { formKey: 'lumen' }); step(plain, 100, { formKey: 'colossus' });
  ok(q.form === 'tank' && !q.fxT, 'a plain Expedition acted on a form key');

  // Campaign, Survival, and both co-op modes ignore every form
  const camp = S.create(0, { seed: 3 }); camp.tanks.length = 1;
  const sv = V.create(0, 11);
  const co = S.create(0, { seed: 3, players: 2 }); co.tanks.length = 1;
  const co2 = S.create(0, { seed: 3, players: 2, mode: 'director' }); co2.tanks.length = 1;
  for (const [name, s] of [['campaign', camp], ['survival', sv], ['co-op', co], ["co-op Director's Cut", co2]]) {
    const all = [];
    for (let k = 0; k < 90; k++) {
      const id = ALL[k % ALL.length];
      S.step(s, { formKey: id, primary: k % 5 === 0, secondary: k % 7 === 0, space: k % 11 === 0, spaceHeld: k % 3 === 0, shift: k % 13 === 0, ax: 700, ay: 400 }, { formKey: id });
      all.push(...s.events.map((e) => e.type));
    }
    ok((s.players || [s.player]).every((t) => t.form === 'tank' && !t.fxT && !t.fxArmor && !t.lxT && !t.wxT), `${name}: a player left the tank`);
    ok(!all.some((t) => F.owner(t)), `${name}: form events were emitted: ${all.filter((t) => F.owner(t)).slice(0, 3)}`);
  }
  say("fixture works in Director's Cut and in an Expedition started in Director's Cut; plain Expeditions, Campaign, Survival and both co-op modes ignore it");
}

section('10. shared files no longer name a form');
{
  for (const f of ['sim', 'render', 'audio', 'main', 'input', 'expedition_ui']) {
    const src = fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8');
    ok(!/Lumen|Wyrm/.test(src), `js/${f}.js still contains "Lumen" or "Wyrm"`);
    ok(!/lumen|wyrm/i.test(src), `js/${f}.js still mentions lumen or wyrm in any case`);
  }
  const idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  ok(/form_lumen\.js/.test(idx) && /form_wyrm\.js/.test(idx) && /forms\.js/.test(idx) && /forms_hud\.js/.test(idx), 'index.html does not load the form files');
  say('sim.js, render.js, audio.js, main.js, input.js and expedition_ui.js: no mention of Lumen or Wyrm');
}

console.log(`\n${failures ? 'FORMS FAILED (' + failures + ' failures of ' + checks + ' checks)' : 'FORMS PASSED (' + checks + ' checks)'}`);
process.exit(failures ? 1 : 0);
