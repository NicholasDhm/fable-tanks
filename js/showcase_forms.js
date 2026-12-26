(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG;
  const SC = RY.Showcase, U = SC.util, S = () => RY.Sim;
  const { pc, gesture } = U;

  // Director's Cut form demos. The scripted player presses the form's key, then uses every ability in turn on
  // dummy targets, then presses the key again. The sim only ever sees the input object the game builds.
  // Abilities are named from the form's registered HUD slots; the tables below depend on nothing else but
  // inputs and public event names, so a changed form needs a change here and nowhere else.

  // Wyrm Space: false = hold to burrow (today); true = tap to burrow, tap again to surface.
  const NOTE = 'untouchable, and it passes under walls';
  const WYRM_TAP = true;

  const ROWS = [
    '################',
    '#..............#',
    '#..............#',
    '#......##......#',
    '#......##......#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '################'];

  // One table per form.
  //   start: helper cell; dummy: named target cells; xf: events that mark the transformation / the fold back.
  //   steps: { slot (index into the form's HUD slots), at (ticks after the form is ready), len, btn, aim, move, ev, note }
  //   btn: click | rclick | space | shift   aim: [cx, cy] or a dummy name   ev: public events any of which proves the ability
  const burrow = (at, hold, move, aim) => (WYRM_TAP
    ? [{ slot: 1, at, len: 1, btn: 'space', move, aim, ev: ['wyrmDive'], note: NOTE }, { slot: 1, at: at + hold, len: 1, btn: 'space', move: [0, 0], aim, ev: ['wyrmErupt'], note: NOTE }]
    : [{ slot: 1, at, len: hold, btn: 'space', move, aim, ev: ['wyrmDive'], note: NOTE }]);

  // the cursor from the wheel's centre out to a shape
  const wheelTo = (type, at) => (c) => {
    const i = RY.Mimic.SHAPES.findIndex((s) => s.type === type), q = RY.Mimic.spot(i, RY.MM.WHEEL.r * Math.min(1, Math.max(0, (c.t - c.d.t0 - at - 12) / 24)) || 0.01);
    return [q.x, q.y];
  };

  const SPEC = {
    colossus: {
      start: [2.5, 5.5], dummy: { a: [11.5, 2.5], b: [11.5, 7.5], c: [9.5, 5.5] }, xf: { on: ['transform'], off: ['foldDone'] },
      steps: [
        { slot: 0, at: 0, btn: 'click', aim: 'a', ev: ['superMissile'], note: 'a missile that lands where you point' },
        { slot: 1, at: 110, btn: 'space', move: [1, 0], aim: 'c', ev: ['jump'], note: 'a leap with a shockwave on landing' },
        { slot: 2, at: 220, btn: 'rclick', aim: [3.5, 8], ev: ['teleport'], note: 'blink to the cursor' },
        { slot: 3, at: 330, btn: 'shift', aim: 'b', ev: ['grappleFire'], note: 'a claw that reels you in' }
      ],
      tail: 60
    },
    lumen: {
      start: [2.5, 5.5], dummy: { a: [11.5, 3.5], b: [11.5, 6.5], c: [9.5, 5.5] }, xf: { on: ['lumenXf'], off: ['lumenFoldDone'] },
      steps: [
        { slot: 0, at: 0, len: 120, btn: 'click', aim: (c) => { const k = Math.min(1, Math.max(0, (c.t - c.d.t0 - 60) / 60)); const a = c.d.dum.a, b = c.d.dum.b; return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]; }, ev: ['lumenBeamStart'], note: 'charge, then sweep a beam' },
        { slot: 1, at: 150, btn: 'space', move: [1, 0], aim: 'c', ev: ['lumenDash'], note: 'a burning comet dash' },
        { slot: 2, at: 190, btn: 'rclick', aim: 'a', ev: ['lumenFold'], note: 'enemies slow to a crawl' },
        { slot: 3, at: 240, btn: 'shift', aim: 'b', ev: ['lumenStar'], note: 'eight homing darts' }
      ],
      tail: 80
    },
    wyrm: {
      start: [2.5, 5.5], dummy: { a: [11.5, 2.5], b: [11.5, 6.5], c: [5.5, 2.5], d: [10.5, 5.5] }, xf: { on: ['wyrmXf'], off: ['wyrmFoldDone'] },
      steps: [
        { slot: 0, at: 0, btn: 'click', aim: 'c', ev: ['wyrmWhip'], note: 'a 360 degree sweep of the tail' },
        { slot: 2, at: 60, btn: 'rclick', aim: 'a', ev: ['wyrmHole'], note: 'a hole that swallows tanks' }
      ].concat(burrow(150, 100, [1, 0], 'd'), [{ slot: 0, at: 280, btn: 'click', aim: 'b', ev: ['wyrmWhip'], note: 'a 360 degree sweep of the tail' }]),
      tail: 40
    },
    behemoth: {
      start: [2.5, 5.5], dummy: { a: [11.5, 3.5], b: [11.5, 6.5], c: [6.5, 2.5] }, xf: { on: ['behemothXf'], off: ['behemothFoldDone'] },
      steps: [
        { slot: 0, at: 0, len: 110, btn: 'click', aim: (c) => { const k = Math.min(1, Math.max(0, (c.t - c.d.t0 - 56) / 50)); const a = c.d.dum.a, b = c.d.dum.b; return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k]; }, ev: ['behemothBeamStart'], note: 'charge from tail to jaws, then sweep' },
        { slot: 2, at: 140, btn: 'rclick', aim: 'a', ev: ['behemothBellow'], note: 'stuns tanks within five cells' },
        { slot: 1, at: 210, len: 8, btn: 'space', move: [1, 0], aim: 'b', ev: ['behemothDive'], note: 'dive: fast and untouchable' },
        { slot: 1, at: 290, len: 8, btn: 'space', move: [0, 0], aim: 'b', ev: ['behemothBreach'], note: 'surface in a breach' }
      ],
      tail: 40
    },
    dragon: {
      start: [2.5, 5.5], dummy: { a: [11.5, 3.5], b: [11.5, 6.5], c: [7.5, 5.5] }, xf: { on: ['dragonXf'], off: ['dragonFoldDone'] },
      steps: [
        { slot: 0, at: 0, btn: 'click', aim: 'a', ev: ['dragonShot'], note: 'a fireball that leaves a burning trail' },
        { slot: 1, at: 50, len: 60, btn: 'rclick', aim: 'b', ev: ['dragonBreathStart'], note: 'a cone of flame' },
        { slot: 3, at: 130, len: 60, btn: 'shift', aim: 'a', ev: ['dragonGuard'], note: 'wings bat shells away' },
        { slot: 2, at: 210, btn: 'space', ev: ['dragonTakeoff'], note: 'take off and fly over the walls' },
        { slot: 2, at: 330, btn: 'space', ev: ['dragonLand'], note: 'land with a slam' }
      ],
      tail: 40
    },
    mimic: {
      start: [2.5, 5.5], dummy: { a: [11.5, 3.5], b: [11.5, 6.5], c: [12.5, 5.5] }, xf: { on: ['mimicXf'], off: ['mimicFoldDone'] },
      steps: [
        { slot: 0, at: 0, btn: 'click', aim: 'a', ev: ['fire'], note: 'the weapon of the tank it copies' },
        { slot: 2, at: 50, len: 70, btn: 'tab', aim: wheelTo('hound', 50), ev: ['mimicSwap'], note: 'hold for the wheel, point, let go' },
        { slot: 0, at: 150, btn: 'click', aim: 'b', ev: ['fire'], note: 'the Hound fires homing missiles' },
        { slot: 2, at: 240, len: 70, btn: 'tab', aim: wheelTo('skater', 240), ev: ['mimicSwap'], note: 'any tank with an ability is on it' },
        { slot: 1, at: 340, btn: 'space', move: [1, 0], aim: 'c', ev: ['e2dash'], note: 'the Skater dashes' }
      ],
      tail: 60
    }
  };

  const KEY0 = 24;
  function build(entry) {
    const f = RY.Forms.get(entry.form), spec = SPEC[f.id];
    const xfd = f.config && typeof f.config.XF_DUR === 'number' ? f.config.XF_DUR : 90;
    const T0 = KEY0 + xfd + 14;
    const steps = spec ? spec.steps : [{ slot: 0, at: 0, btn: 'click', aim: 'a', note: '' }];
    const dum = spec ? spec.dummy : { a: [11.5, 4.5] };
    const endAt = Math.max(...steps.map((s) => s.at + (s.len || 1))) + (spec ? spec.tail : 40);
    const FOLD = T0 + endAt, loop = FOLD + Math.round(xfd * 0.6) + 80;
    const slotAt = (c, i) => { const sl = f.hud.slots ? f.hud.slots(c.p)[i] : null; return sl ? sl.name + ' (' + sl.key + ')' : 'Ability'; };
    const key = f.keyLabel;
    return {
      loop, rows: ROWS, mode: 'director', seed: 7, inv: true, district: 3, id: 'f:' + f.id, steps, T0, FOLD, spec,
      setup(c) {
        const st = spec ? spec.start : [2.5, 5.5];
        c.p.x = pc(st[0]); c.p.y = pc(st[1]);
        c.d.t0 = T0; c.d.dum = {};
        for (const k of Object.keys(dum)) { const t = S().addTank(c.sim, 'sentry', pc(dum[k][0]), pc(dum[k][1]), 'e'); t.frozen = true; t.grace = 99999; c.d.dum[k] = { x: t.x, y: t.y, t }; }
        c.d.aim = [pc(dum.a[0]), pc(dum.a[1])];
      },
      act(c) {
        const aimOf = (a) => (typeof a === 'string' ? [c.d.dum[a].x, c.d.dum[a].y] : Array.isArray(a) ? [pc(a[0]), pc(a[1])] : a);
        const list = [{ at: KEY0, btn: 'key', form: f.id }];
        for (const s of steps) list.push({ at: T0 + s.at, len: s.len || 1, btn: s.btn, aim: typeof s.aim === 'function' ? s.aim : aimOf(s.aim), move: s.move });
        list.push({ at: FOLD, btn: 'key', form: f.id });
        steps.forEach((s, i) => { if (c.t === T0 + s.at) (c.d.cap ||= {})[i] = slotAt(c, s.slot); });
        const cur = steps.filter((s) => c.t >= T0 + s.at).pop();
        if (cur && cur.aim) c.d.aim = typeof cur.aim === 'function' ? cur.aim(c) : aimOf(cur.aim);
        return gesture(list, c, { ax: c.d.aim[0], ay: c.d.aim[1], mx: 0, my: 0 });
      },
      caps: [[0, 'Press ' + key + ' and the tank transforms into the ' + f.name + '.']].concat(
        steps.map((s, i) => [T0 + s.at, (c) => ((c.d.cap && c.d.cap[i]) || slotAt(c, s.slot)) + (s.note ? ': ' + s.note : '')]), [[FOLD, 'Press ' + key + ' again: it folds back into the tank.']]),
      sample(c) { return { form: c.p.form, alive: c.p.alive }; },
      check(c, log, ser) {
        const names = (list) => list || [];
        const on = spec ? spec.xf.on : [f.id + 'Xf'], off = spec ? spec.xf.off : [];
        const evAt = (types, lo, hi) => log.filter((e) => types.includes(e.type) && e.t >= lo && e.t <= hi);
        const out = [];
        out.push(['transformed into the form', ser.some((q) => q.form === f.id) && (spec ? evAt(on, 0, T0).length >= 1 : true), '']);
        steps.forEach((s, i) => {
          if (!s.ev) { out.push(['ability ' + i, true, 'no event listed']); return; }
          const seen = evAt(s.ev, T0 + s.at, T0 + s.at + (s.len || 1) + 140).length;
          out.push(['ability ' + (s.slot) + ' ' + s.ev.join('/') + ' @' + s.at, seen >= 1, seen]);
        });
        const slots = f.hud.slots ? f.hud.slots(c.p).length : 0, covered = new Set(steps.map((s) => s.slot));
        out.push(['every HUD slot is scripted', !spec || Array.from({ length: slots }, (_, i) => i).every((i) => covered.has(i)), slots + ' slots']);
        out.push(['folded back', c.p.form === 'tank' && (off.length === 0 || evAt(off, FOLD, loop).length >= 1)]);
        return out;
      }
    };
  }

  SC.scenario('generic:form', build);
  SC.formSpec = SPEC;
  for (const id of Object.keys(SPEC)) SC.scenario('f:' + id, build);
  SC.formFlags = { WYRM_TAP };
})();
