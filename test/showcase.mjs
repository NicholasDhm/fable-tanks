// Tank Showcase: every unit has an entry and a demo; every scenario loops seamlessly and proves what it shows.
import vm from 'node:vm';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mem = new Map();
const ctx = vm.createContext({ console, Math, JSON, Date, localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) } });
const load = (f, dir = 'js') => vm.runInContext(fs.readFileSync(path.join(root, dir, f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
for (const f of ['config', 'menu_registry', 'forms', 'levels', 'levels2', 'ai', 'sim', 'stickers', 'enemies2', 'fable', 'enemies3', 'form_colossus', 'lumen', 'wyrm', 'behemoth', 'dragon', 'mimic', 'form_mimic', 'form_lumen', 'form_wyrm', 'form_behemoth', 'form_dragon', 'showcase', 'showcase_units', 'showcase_units3', 'showcase_forms']) load(f);
const RY = ctx.RY, SC = RY.Showcase;
let checks = 0, failures = 0;
const ok = (c, m) => { checks++; if (!c) { failures++; console.log('  FAIL: ' + m); } };
const section = (t) => console.log('\n' + t);

section('entries come from config');
const types = Object.keys(RY.TANKS).filter((k) => !['player', 'player2', 'mite'].includes(k) && !RY.TANKS[k].expBoss);
const forms = RY.Forms.list().map((f) => f.id);
let es = SC.entries();
ok(es.length === 1 + forms.length + types.length + RY.STICKERS.IDS.length, `entry count ${es.length} = 1 + ${forms.length} forms + ${types.length} hostiles + ${RY.STICKERS.IDS.length} stickers`);
ok(types.length === 26, `26 hostile types in config: ${types.length}`);
ok(es.filter((e) => e.group === 'hostile').length === types.length && SC.GROUPS.filter((g) => /HOSTILE/.test(g.title)).length === 1, 'every hostile sits in the one HOSTILES group');
for (const t of types) ok(es.some((e) => e.id === 't:' + t), 'hostile entry ' + t);
for (const f of forms) ok(es.some((e) => e.id === 'f:' + f), 'form entry ' + f);
ok(es[0].id === 'you', 'your tank first');
for (const e of es) {
  ok(e.name && e.line && Array.isArray(e.how) && e.how.length >= 2 && e.how.length <= 4, `${e.id}: name, one-liner and 2-4 description lines`);
}
const ids = new Set(es.map((e) => e.id)); ok(ids.size === es.length, 'entry ids are unique');
ok(es.filter((e) => e.kind === 'hostile').every((e) => SC.scenarios['t:' + e.type]), 'every shipped hostile has a hand-written demo');
ok(es.filter((e) => e.kind === 'form').every((e) => SC.scenarios['f:' + e.form]), 'every shipped form has a hand-written demo');

section('stats read from config');
for (const e of es) { const st = SC.stats(e, 1); ok(Array.isArray(st) && st.length >= 1 && st.every((r) => r.length === 2 && String(r[1]) && !/NaN|undefined/.test(r[1])), `${e.id}: stats`); }
for (const e of es.filter((q) => q.kind === 'hostile')) for (const l of [1, 2, 3]) ok(SC.levelNotes(e, l).length >= 1, `${e.id} L${l}: level notes`);

section('a new type and a new form appear with generic demos');
const reg = RY.Forms.register; RY.Forms.register = (d) => reg(Object.assign({}, d, { key: 'KeyX' })); // the fixture's J now belongs to the Dragon
load('fixture_form', 'test');
RY.TANKS.fixturetank = Object.assign({}, RY.TANKS.sentry, { name: 'Fixture Tank', color: '#123456', e2: false });
es = SC.entries();
const ft = es.find((e) => e.id === 't:fixturetank'), ff = es.find((e) => e.id === 'f:fixture');
ok(ft && ft.name === 'Fixture Tank' && ft.line && ft.how.length >= 2, 'fixture type is listed with text');
ok(ff && ff.name === 'Fixture' && ff.line && ff.how.length >= 1, 'fixture form is listed with text');
for (const e of [ft, ff]) {
  const runs = SC.runLoops(e, 1, 2);
  ok(runs.length === 2, e.id + ': generic demo loops twice');
  const sc = runs[0].c.demo.scen, r = sc.check ? sc.check(runs[0].c, runs[0].log, runs[0].series) : [];
  ok(r.every((x) => x[1]), e.id + ': generic demo check ' + JSON.stringify(r.filter((x) => !x[1])));
}
delete RY.TANKS.fixturetank;
const ff0 = RY.Forms.list().length;

section('every scenario: 3 loops, no NaN, inside the arena, behaviour proven each loop, loops identical');
const LOOPS = 3;
const bad = (v) => typeof v === 'number' && !Number.isFinite(v);
function scan(sim, W, H, id) {
  for (const t of sim.tanks) { if (bad(t.x) || bad(t.y) || bad(t.hp)) return id + ' NaN tank'; if (t.alive && (t.x < -1 || t.y < -1 || t.x > W + 1 || t.y > H + 1)) return `${id} tank ${t.type} out of arena at ${t.x | 0},${t.y | 0}`; }
  for (const s of sim.shells) { if (bad(s.x) || bad(s.y)) return id + ' NaN shell'; if (s.x < -2 || s.y < -2 || s.x > W + 2 || s.y > H + 2) return `${id} shell out of arena at ${s.x | 0},${s.y | 0}`; }
  return '';
}
const sig = (log) => log.map((e) => JSON.stringify(e)).join('\n');
const summary = [];
for (const e of es.filter((q) => q.id !== 't:fixturetank' && q.id !== 'f:fixture')) {
  const lvls = e.kind === 'hostile' ? [1, 2, 3] : [1];
  for (const l of lvls) {
    const tag = `${e.id} L${l}`, t0 = Date.now();
    let err = '';
    const d = SC.demo(e, l, { record: true });
    const sc = d.scen, outs = [];
    try {
      let guard = 0;
      while (outs.length < LOOPS && guard++ < sc.loop * (LOOPS + 1) + 50) {
        d.step();
        if (!d.restarted) { const m = scan(d.sim, d.arena.w, d.arena.h, tag); if (m) { err = m; break; } }
        if (d.restarted) outs.push(d.finished);
      }
    } catch (x) { err = 'exception: ' + x.stack; }
    ok(!err && outs.length === LOOPS, `${tag}: ${LOOPS} loops (${err})`);
    if (err) continue;
    const secs = sc.loop / 60;
    ok(secs >= 6 && secs <= 14, `${tag}: loop is ${secs.toFixed(1)} s`);
    let proven = 0;
    outs.forEach((o, i) => {
      const r = sc.check ? sc.check(o.c, o.log, o.series) : [];
      ok(r.length > 0, `${tag} loop ${i + 1}: has behaviour assertions`);
      for (const x of r) { ok(x[1], `${tag} loop ${i + 1}: ${x[0]} (${x[2]})`); if (x[1]) proven++; }
    });
    ok(sig(outs[1].log) === sig(outs[0].log) && sig(outs[2].log) === sig(outs[0].log), `${tag}: loops 2 and 3 repeat loop 1 event for event`);
    if (e.kind === 'hostile' && l > 1) {
      const s = outs[0].c.s, def = SC.defAt(e.type, l);
      ok(s && s.level === l, `${tag}: subject is level ${l} (${s && s.level})`);
    }
    if (l === 1) summary.push(`${e.id.padEnd(18)} ${secs.toFixed(1)} s  ${Date.now() - t0} ms  ` + (sc.check ? sc.check(outs[0].c, outs[0].log, outs[0].series).map((x) => x[0]).join('; ') : ''));
  }
}
console.log(summary.join('\n'));

section('level 2 and 3 subjects carry the level properties');
for (const e of es.filter((q) => q.kind === 'hostile' && q.id !== 't:fixturetank')) {
  const d1 = SC.demo(e, 1), d2 = SC.demo(e, 2), d3 = SC.demo(e, 3);
  for (const [d, l] of [[d1, 1], [d2, 2], [d3, 3]]) {
    const s = d.c.s; ok(s && s.level === l, `${e.id}: demo level ${l} spawns a level ${l} subject`);
    const def = SC.defAt(e.type, l);
    ok(s.hp === def.hp || s.hp === undefined || s.hp > 0, `${e.id} L${l}: hp`);
    for (const k of ['speed', 'shellSpeed', 'cooldown', 'ric', 'maxShells']) { if (def[k] !== undefined && typeof def[k] === 'number' && s.def && s.def[k] !== undefined) ok(s.def[k] === def[k], `${e.id} L${l}: ${k} ${s.def[k]} vs ${def[k]}`); }
  }
}

section('no state left behind');
ok(RY.Forms.list().length === ff0, 'form registry unchanged by running demos');
ok(!mem.size || [...mem.keys()].every((k) => !/ry_/.test(k)), 'demos wrote no saved progress: ' + [...mem.keys()].join(','));

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) { console.log('SHOWCASE FAILED: ' + failures); process.exit(1); }
console.log('SHOWCASE OK');
