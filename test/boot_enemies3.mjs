// Stubbed-DOM boot with index.html's scripts: the five newest hostiles in How to Play, the Tank Showcase and the campaign.
import { boot } from './coop_env.mjs';

const env = boot(), { RY, fire, run, key, store, ctx } = env;
const must = (c, m) => { if (!c) throw new Error(m); };
const TYPES = ['needle', 'binder', 'mason', 'mole', 'twine'];

// text widths from the font size, Trebuchet-like: bold 0.56 em, normal 0.52 em per character
const em = () => { const m = /(\d+(?:\.\d+)?)px/.exec(String(ctx.font)); return m ? +m[1] : 16; };
ctx.measureText = (s) => ({ width: String(s).length * em() * (/bold/.test(String(ctx.font)) ? 0.56 : 0.52) });
const drawn = [];
ctx.fillText = (s, x, y) => { drawn.push({ s: String(s), x, y, w: ctx.measureText(s).width, align: String(ctx.textAlign) }); };

RY.Main.bests.campaign = 50;
must(RY.Enemies3 && RY.RenderE3 && RY.Audio && RY.Audio.e3Sfx, 'enemies3, render_enemies3 and audio_enemies3 loaded');
for (const t of TYPES) must(RY.TANKS[t] && RY.Showcase.scenarios['t:' + t], t + ' has a roster entry and a showcase demo');

const menu = () => RY.Main.menu;
const evSeen = new Set();
const step0 = RY.Sim.step;
RY.Sim.step = function (sim, inp) { step0(sim, inp); for (const e of sim.events) evSeen.add(e.type); };
const rect = (id) => { const r = RY.Main.rects().find((q) => q.id === id); must(r, 'no menu rect ' + id); return r; };
const clickRect = (id) => { const r = rect(id), p = { clientX: r.x + r.w / 2, clientY: r.y + r.h / 2 }; fire('mousemove', 'canvas', p); run(3); fire('mousedown', 'canvas', p); fire('mouseup', 'window', {}); run(3); };
const pick = (id) => { for (let i = 0; i < 20 && menu().sel !== id; i++) key('ArrowDown'); must(menu().sel === id, 'could not reach menu item ' + id); key('Enter'); };
const waitFor = (st, max) => { for (let i = 0; i < max; i++) { env.frame(); if (RY.Main.state === st) return; } throw new Error(`never reached ${st}; state=${RY.Main.state}`); };

run(30);
fire('mousedown', 'canvas', {}); fire('mouseup', 'window', {}); run(60);
must(RY.Main.state === 'menu' && menu().page === 'main', 'menu did not open');

// ---- How to Play: the section fits either column and its text stays inside ----
{
  const sec = RY.HowTo.sections().find((s) => s.id === 'hostiles3');
  must(sec, 'How to Play section hostiles3 missing');
  for (const [x, w] of [[62, 450], [540, 440]]) {
    drawn.length = 0;
    const h = sec.draw(ctx, x, 120, w);
    must(h > 100 && h <= 604 - 120, `hostiles3 is ${h} px tall in a ${w} px column`);
    const over = drawn.filter((d) => d.x + d.w > x + w + 1);
    must(!over.length, `hostiles3 text leaves the ${w} px column: ${over.map((d) => d.s).join(' | ')}`);
    for (const t of TYPES) must(drawn.some((d) => d.s === RY.TANKS[t].name), 'How to Play names ' + t);
  }
  for (const s of RY.HowTo.sections()) { const h = s.draw(ctx, 62, 120, 450) || 0; must(h <= 604 - 120, `How to Play section ${s.id} is ${h} px tall`); }
  pick('howto'); must(menu().page === 'howto', 'How to Play did not open');
  let pages = 1, found = false;
  for (let i = 0; i < 14; i++) { drawn.length = 0; run(2); if (drawn.some((d) => d.s === 'NEWEST HOSTILES')) found = true; const hp = menu().hp; key('ArrowRight'); if (menu().hp === hp) break; pages++; }
  must(found, 'NEWEST HOSTILES never drawn on a How to Play page');
  key('Escape'); must(menu().page === 'main', 'Esc from How to Play');
  console.log(`How to Play: ${pages} pages, hostiles3 fits both columns`);
}

// ---- Tank Showcase: each unit page at each level draws every line ----
{
  const SU = RY.ShowcaseUI, ui = () => SU.ui;
  pick('showcase'); for (let i = 0; i < 120 && RY.Main.state !== 'showcase'; i++) env.frame();
  must(RY.Main.state === 'showcase', 'showcase did not open'); run(20);
  for (const t of TYPES) {
    const i = ui().ents.findIndex((e) => e.id === 't:' + t);
    must(i >= 0, 'showcase lists ' + t);
    ui().sel = 'e' + i; ui().idx = i; key('Enter'); run(10);
    must(ui().page === 'unit' && ui().idx === i && ui().demo, t + ': unit page with a demo');
    for (const L of [1, 2, 3]) {
      key('Digit' + L); run(6);
      must(ui().level === L && ui().demo.c.s.level === L, `${t} L${L}: level switch`);
      run(90);
      drawn.length = 0; SU.draw(ctx);
      const e = ui().ents[i], stats = RY.Showcase.stats(e, L), notes = RY.Showcase.levelNotes(e, L);
      const statY = stats.map(([k]) => { const d = drawn.find((q) => q.s === k && q.x === 698); return d ? d.y : null; });
      must(statY.every((y) => y != null && y < 472 - 4), `${t} L${L}: a stat row is cut or runs into the level buttons (${stats.map((s, k) => s[0] + '@' + statY[k]).join(', ')})`);
      const noteLines = drawn.filter((d) => d.x === 706 && d.y > 472);
      const words = notes.join(' ').split(' ').length, shown = noteLines.map((d) => d.s).join(' ').split(' ').length;
      must(shown === words && noteLines.every((d) => d.y <= 656), `${t} L${L}: level notes cut (${shown}/${words} words)`);
      const right = drawn.filter((d) => d.x >= 698 && d.align === 'left' && d.x + d.w > 698 + 288 + 2);
      must(!right.length, `${t} L${L}: text leaves the right column: ${right.map((d) => d.s).join(' | ')}`);
      must(drawn.some((d) => d.x === 54 + 14 && d.y > 520 && d.y < 570) || !ui().demo.caption, `${t} L${L}: caption drawn`);
    }
    run(Math.min(840, ui().demo.scen.loop + 30));
    must(ui().demo.loops >= 1, t + ': demo loops');
    key('Escape'); must(ui().page === 'list', t + ': back to the list');
  }
  key('Escape'); for (let i = 0; i < 120 && RY.Main.state !== 'menu'; i++) env.frame();
  must(RY.Main.state === 'menu', 'left the showcase');
  console.log('Tank Showcase: five unit pages, three levels each, every line drawn');
}

// ---- campaign: the debut missions and the finale run with the renderer and sound ----
const ms = RY.LEVELS.map((l, i) => i).filter((i) => RY.parseLevel(i).enemies.some((e) => TYPES.includes(e.type)));
must(ms.length && ms[0] >= 29, 'new types only from mission 30: ' + ms.map((i) => i + 1));
for (const mi of [30, 32, 34, 36, 38, 49]) {
  pick('missions'); must(menu().page === 'missions', 'Mission Select');
  clickRect('pg:' + (mi >= 24 ? 1 : 0)); clickRect('m' + mi);
  waitFor('intro', 300); waitFor('play', 500);
  const sim = RY.Main.sim;
  must(RY.Main.game.mission === mi, `started mission ${mi + 1}`);
  sim.invulnerable = true;
  run(900, (i) => { fire('mousemove', 'canvas', { clientX: 200 + (i * 7) % 700, clientY: 150 + (i * 5) % 350 }); if (i % 20 === 0) fire('mousedown', 'canvas', { button: 0 }); if (i % 20 === 6) fire('mouseup', 'window', { button: 0 }); });
  must(RY.Main.state === 'play' || RY.Main.state === 'clear', `mission ${mi + 1} state ${RY.Main.state}`);
  must(sim.tanks.every((t) => Number.isFinite(t.x) && Number.isFinite(t.y)), `NaN in mission ${mi + 1}`);
  if (RY.Main.state === 'play') { key('KeyP'); key('KeyQ'); }
  waitFor('menu', 400); run(20);
}
const want = ['e3needleCharge', 'e3block', 'e3moleBulge', 'e3molePop'];
console.log('e3 events seen in play: ' + [...evSeen].filter((e) => e.startsWith('e3')).sort().join(', '));
for (const w of want) must(evSeen.has(w), 'never saw ' + w + ' in play');
must(RY.Main.bests.campaign === 50 && !store.has('ry_sv_cross'), 'progress changed');
console.log('BOOT ENEMIES3 OK');
