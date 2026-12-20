(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, E3 = RY.E3;
  const SC = RY.Showcase, U = SC.util, S = () => RY.Sim, X = () => RY.Enemies3;
  const { pc, dist, lead, toward, secs } = U;

  // ---------- texts, stats and level notes ----------
  Object.assign(U.TEXT, {
    needle: ['Sniper: a held aim, then a fast shot.', ['Holds an aim line on you for 1.5 s, then fires.', 'Keep moving, or break its sight to cancel the shot.', 'After each shot it reloads and moves away.']],
    binder: ['Unarmed; glues wrecks back together.', ['A destroyed hostile leaves a wreck; it glues it back in 2 s, with 1 hit point.', 'It hides behind allies. Killing or stunning it breaks the glue: kill it first.', 'Bosses, Mites and decoys stay down; a glued tank gives no second kill.']],
    mason: ['Blocks your shots with paper walls.', ['Every 5 s it lays a paper block across your line of fire.', 'One shell breaks a block; blocks crumble after 8 s.', 'It never walls you in.']],
    mole: ['Digs under the floor; pops up behind.', ['Underground it is a moving mound that shells pass over.', 'The floor cracks for 0.7 s where it will surface, behind or beside you.', 'Shoot it while it is up, or mine the spot.']],
    twine: ['A pair joined by a deadly wire.', ['They flank you to sweep the taut wire across you. Shells pass through it.', 'A wall between them leaves it slack and harmless.', 'Kill one: the wire snaps and the other goes berserk.']]
  });
  const MORE = {
    needle: (l) => (l === 2 ? ['Charges in ' + secs(E3.NEEDLE.charge[1]) + ' instead of ' + secs(E3.NEEDLE.charge[0]) + '.'] : l === 3 ? ['Charges in ' + secs(E3.NEEDLE.charge[2]) + '. Its shell ricochets once and the aim line draws the bounce; it can also bank its aim off a wall.'] : []),
    binder: (l) => (l === 2 ? ['Two revives instead of one.'] : l === 3 ? ['Channels in ' + secs(E3.BINDER.channel[2]) + ' instead of ' + secs(E3.BINDER.channel[1]) + '.'] : []),
    mason: (l) => (l === 2 ? ['Lays two-cell walls.'] : l === 3 ? ['Lays a block every ' + secs(E3.MASON.cd[2]) + ' instead of ' + secs(E3.MASON.cd[1]) + ', and each block takes two hits.'] : []),
    mole: (l) => (l === 2 ? ['Stays down ' + secs(E3.MOLE.down[1]) + ' instead of ' + secs(E3.MOLE.down[0]) + ', but surfaces ' + E3.MOLE.ring[1].join('-') + ' px from you instead of ' + E3.MOLE.ring[0].join('-') + '.'] : l === 3 ? ['Opens with a three-shell fan as it surfaces.'] : []),
    twine: (l) => (l === 2 ? ['Wire ' + E3.TWINE.len[1] + ' px instead of ' + E3.TWINE.len[0] + '.'] : l === 3 ? ['The wire also destroys your shells that cross it.'] : [])
  };
  const notes0 = SC.levelNotes;
  SC.levelNotes = function (e, lvl) {
    let out = notes0(e, lvl);
    if (!e || !MORE[e.type]) return out;
    if (e.type === 'binder') out = out.map((s) => (/hardened/.test(s) ? 'Brass trim and one chevron.' : s)).filter((s) => !/^(Reload|Shell speed|Aim error)/.test(s));
    return out.concat(MORE[e.type](lvl));
  };
  const stats0 = SC.stats;
  SC.stats = function (e, lvl) {
    const out = stats0(e, lvl);
    if (!e || e.kind !== 'hostile' || !MORE[e.type]) return out;
    const L = (lvl || 1) - 1;
    switch (e.type) {
      case 'needle': out.push(['Aim hold', secs(E3.NEEDLE.charge[L])]); break;
      case 'binder': return out.filter((r) => !/^(Shell speed|Ricochets|Reload|Shells at once)$/.test(r[0])).concat([['Weapon', 'none'], ['Revives', String(E3.BINDER.revives[L])], ['Glue time', secs(E3.BINDER.channel[L])]]);
      case 'mason': out.push(['Block every', secs(E3.MASON.cd[L])]); break;
      case 'mole': out.push(['Warning', secs(E3.MOLE.tele)]); break;
      case 'twine': out.push(['Wire', E3.TWINE.len[L] + ' px']); break;
      default: break;
    }
    return out;
  };

  // ---------- helpers ----------
  const add = (c, type, cx, cy, a, grace) => { const t = S().addTank(c.sim, type, pc(cx), pc(cy), 'e', c.lvl || 1); t.grace = grace == null ? 30 : grace; t.hull = t.turret = a || 0; return t; };
  const addL1 = (c, type, cx, cy, a) => { const t = S().addTank(c.sim, type, pc(cx), pc(cy), 'e', 1); t.grace = 30; t.hull = t.turret = a || 0; return t; };
  const put = (t, cx, cy) => { t.x = pc(cx); t.y = pc(cy); t.vx = t.vy = 0; };
  const evs = (log, type, f) => log.filter((e) => e.type === type && (!f || f(e)));
  const ok = (name, v, detail) => [name, !!v, detail === undefined ? '' : String(detail)];
  const SHELL = 4.8;
  const aim = (c, tgt, k) => Object.assign({ mx: 0, my: 0 }, lead(c.p, tgt, SHELL, k == null ? 1 : k));
  function clear(c, tgt, others, ext) {
    const p = c.p;
    if (!S().lineClear(c.sim, p.x, p.y, tgt.x, tgt.y)) return false;
    const dx = tgt.x - p.x, dy = tgt.y - p.y, l2 = dx * dx + dy * dy || 1;
    for (const o of others || c.sim.tanks) {
      if (!o || o === tgt || o === p || !o.alive || o.under) continue;
      const k = ((o.x - p.x) * dx + (o.y - p.y) * dy) / l2;
      if (k > 0 && k < (ext || 1) && Math.hypot(p.x + dx * k - o.x, p.y + dy * k - o.y) < o.r + 6) return false;
    }
    return true;
  }
  const go = (c, cx, cy) => toward(c.p, pc(cx), pc(cy));
  const mine = (c) => c.sim.shells.some((q) => q.owner === c.p.id);

  // ---------- Needle ----------
  const COVER = [
    '################',
    '#..............#',
    '#..............#',
    '#....##........#',
    '#....##........#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '################'];
  SC.scenario('t:needle', {
    loop: 660, seed: 4, rows: COVER, inv: true,
    setup(c) { put(c.p, 2.5, 6.5); c.s = add(c, 'needle', 13, 3, Math.PI); c.d.ph = 'bait'; c.d.ph2 = 0; },
    act(c) {
      const s = c.s, d = c.d, n = s.nd, inp = aim(c, s, 0);
      if (!s.alive) return inp;
      if (d.ph === 'bait' && n.st === 'charge' && n.p > 0.3) d.ph = 'duck';
      if (d.ph === 'duck') {
        Object.assign(inp, go(c, 3.5, 3.5));
        if (n.st !== 'charge' && evs(c.demo.log, 'e3needleCancel').length) { d.ph = 'wait'; d.ph2 = c.t; }
      } else if (d.ph === 'wait') {
        Object.assign(inp, go(c, 3.5, 6.5));
        if (c.t - d.ph2 > 30 && !inp.mx && !inp.my) d.ph = 'still';
      } else if (d.ph === 'still') {
        if (evs(c.demo.log, 'fire', (e) => e.id === s.id).length) { d.ph = 'hunt'; d.ph2 = c.t; }
      } else if (d.ph === 'hunt') {
        Object.assign(inp, aim(c, s, 1));
        if (c.t - d.ph2 > 90 && c.t % 18 === 0 && clear(c, s)) inp.fire = true;
        if (!clear(c, s)) Object.assign(inp, go(c, 8, 7.5));
      }
      return inp;
    },
    caps: [[0, 'The Needle stays far away and aims...'], [(c) => (c.s.nd.st === 'charge' && c.d.ph === 'bait' ? 'It must hold its aim line on you for a moment before it fires.' : '')],
      [(c) => (c.d.ph === 'duck' ? 'Duck behind cover: broken sight cancels the shot.' : '')], [(c) => (c.d.ph === 'wait' || (c.d.ph === 'still' && c.s.nd.st !== 'reloc') ? 'Stand still in the open and the line settles on you...' : '')],
      [(c) => (c.d.ph === 'hunt' ? '...one very fast shell. Then it reloads and moves: hunt it now.' : '')]],
    sample(c) { const s = c.s; return { x: s.x, y: s.y, st: s.nd.st, alive: s.alive, hidden: !S().lineClear(c.sim, s.x, s.y, c.p.x, c.p.y) }; },
    check(c, log, ser) {
      const ch = evs(log, 'e3needleCharge'), shots = evs(log, 'fire', (e) => e.kind === 'needle'), cancel = evs(log, 'e3needleCancel', (e) => e.id === c.s.id && !evs(log, 'tankDestroyed', (k) => k.t === e.t).length);
      const L = (c.lvl || 1) - 1, need = E3.NEEDLE.charge[L];
      const held = shots.every((f) => { const q = ch.filter((e) => e.t <= f.t).pop(); return q && f.t - q.t >= need - 1; });
      const hit = evs(log, 'gone', (e) => e.kind === 'needle' && e.hit).length, f0 = shots[0], before = f0 && ser.find((q) => q.t === f0.t);
      const moved = before ? Math.max(0, ...ser.filter((q) => q.t > f0.t && q.alive).map((q) => Math.hypot(q.x - before.x, q.y - before.y))) : 0;
      const out = [ok('charged before every shot', shots.length >= 1 && held, shots.length), ok('cancelled when sight broke', cancel.length >= 1 && cancel.some((e) => ser.some((v) => v.t >= e.t - 4 && v.t < e.t && v.hidden)), cancel.length),
        ok('the shot hit you', hit >= 1, hit), ok('moved to a new vantage', moved > 40, Math.round(moved)), ok('destroyed while it reloads', evs(log, 'tankDestroyed', (e) => e.tankType === 'needle').length === 1)];
      if (c.lvl === 3) out.push(ok('one ricochet', c.s.def.ric === 1, c.s.def.ric));
      return out;
    }
  });

  // ---------- Binder ----------
  const YARD = [
    '################',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..........#...#',
    '#..........#...#',
    '#..............#',
    '################'];
  const BCUT = 400;
  SC.scenario('t:binder', {
    loop: 660, seed: 8, rows: YARD, inv: true, cuts: [BCUT],
    setup(c) { put(c.p, 2.5, 4.5); c.d.ally = addL1(c, 'sentry', 8, 4.5, Math.PI); c.s = add(c, 'binder', 13, 2, Math.PI); },
    act(c) {
      const s = c.s, a = c.d.ally, inp = aim(c, a.alive ? a : s, 1);
      if (c.t === BCUT) { put(c.p, 8, 1.5); c.sim.shells.length = 0; }
      if (c.t < BCUT) {
        if (a.alive && !a.glued && c.t % 30 === 10 && !mine(c) && clear(c, a)) inp.fire = true;
        return inp;
      }
      if (s.alive) {
        Object.assign(inp, aim(c, s, 0.6));
        const want = s.y > c.p.y + 30 ? [s.x / CELL - 0.5 + (s.x > a.x ? 1.5 : -1.5), 1.5] : [c.p.x / CELL - 0.5, c.p.y / CELL - 0.5];
        Object.assign(inp, toward(c.p, pc(want[0]), pc(want[1])));
        if (c.t % 14 === 0 && !mine(c) && clear(c, s, null, 3)) inp.fire = true;
      } else if (a.alive && c.t % 24 === 0 && clear(c, a)) inp.fire = true;
      return inp;
    },
    caps: [[0, 'A Binder carries no gun...'], [(c) => (evs(c.demo.log, 'e3wreck').length ? 'A destroyed tank leaves a wreck; the Binder drives to it...' : '')], [(c) => (c.s.bd.chan ? '...and glues it back together with a thread.' : '')],
      [(c) => (c.d.ally.glued && c.d.ally.alive ? 'It is back with 1 hit point and a glue seam.' : '')], [BCUT, 'Destroy the Binder first...'], [(c) => (!c.s.alive ? '...then nothing comes back.' : '')]],
    sample(c) { return { chan: c.s.bd.chan, glued: !!c.d.ally.glued, ally: c.d.ally.alive }; },
    check(c, log) {
      const L = (c.lvl || 1) - 1, st = evs(log, 'e3glueStart'), rv = evs(log, 'e3revive'), kb = evs(log, 'tankDestroyed', (e) => e.tankType === 'binder')[0], ks = evs(log, 'tankDestroyed', (e) => e.tankType === 'sentry');
      const ch = rv[0] && st.filter((e) => e.t < rv[0].t).pop();
      return [ok('revived the destroyed tank', rv.length === 1, rv.length), ok('after a full channel', ch && rv[0].t - ch.t >= E3.BINDER.channel[L] - 1, ch && rv[0].t - ch.t),
        ok('Binder destroyed before it could revive again', kb && (ks.length === 2 && kb.t < ks[1].t || evs(log, 'e3glueBreak', (e) => e.t - kb.t === 1).length === 1), kb && ks.map((e) => e.t)), ok('no revive after the Binder fell', !rv.some((e) => kb && e.t > kb.t)), ok('one kill credit for the revived tank', c.sim.kills.sentry === 1, c.sim.kills.sentry)];
    }
  });

  // ---------- Mason ----------
  SC.scenario('t:mason', {
    loop: 840, seed: 2, inv: true,
    setup(c) { put(c.p, 2.5, 4.5); c.s = add(c, 'mason', 12, 4.5, Math.PI); X().state(c.sim); X().lay(c.sim, c.s); c.d.pre = c.sim.e3.blocks.map((b) => ({ t: 0, cx: b.cx, cy: b.cy, cx2: -1, cy2: -1, n: 1 })); },
    act(c) {
      const s = c.s, inp = aim(c, s, 0.4);
      if (c.t < 330) { if (c.t % 26 === 0 && c.sim.e3.blocks.length && !mine(c) && !S().lineClear(c.sim, c.p.x, c.p.y, s.x, s.y)) inp.fire = true; const w = c.t % 220 < 110 ? 3.5 : 5.5; Object.assign(inp, go(c, 2.5, w)); }
      else Object.assign(inp, go(c, 1.6, c.t % 300 < 150 ? 1.6 : 7.4), U.dodge(c) || {});
      if (c.t >= 330) { inp.ax = s.x; inp.ay = s.y; }
      return inp;
    },
    caps: [[0, 'The Mason fires slow shells...'], [(c) => (c.sim.e3 && c.sim.e3.blocks.length ? '...and lays paper blocks across your line of fire.' : '')], [(c) => (evs(c.demo.log, 'e3blockHit').length || evs(c.demo.log, 'e3blockBreak').length ? 'Your shell stops on the block (one shell breaks it).' : '')], [330, 'Leave them: after 8 s the blocks crumble by themselves.']],
    sample(c) {
      const st = c.sim.e3, own = st.blocks.filter((b) => b.owner === c.s.id), base = X().reachCount(c.sim, []);
      const near = own.some((b) => c.sim.tanks.some((t) => t.alive && Math.hypot(t.x - (b.cx + 0.5) * CELL, t.y - (b.cy + 0.5) * CELL) < CELL / 2 + t.r - 2));
      return { n: own.length, reach: c.s.alive ? !!base.seen[Math.floor(c.s.y / CELL) * C.COLS + Math.floor(c.s.x / CELL)] : true, near };
    },
    check(c, log, ser) {
      const L = (c.lvl || 1) - 1, lays = c.d.pre.concat(evs(log, 'e3block')), stop = evs(log, 'e3blockHit', (e) => e.by === c.p.id).concat(evs(log, 'e3blockBreak', (e) => e.by === c.p.id)), cr = evs(log, 'e3crumble');
      const out = [ok('laid blocks', lays.length >= 1, lays.length), ok('a block stopped your shell', stop.length >= 1, stop.length), ok('blocks crumbled after 8 s', cr.length >= 1 && cr.every((b) => { const l = lays.filter((e) => e.t <= b.t && (e.cx === b.cx && e.cy === b.cy || e.cx2 === b.cx && e.cy2 === b.cy)).pop(); return l && b.t - l.t >= E3.MASON.life - 1; }), cr.length),
        ok('at most three standing', ser.every((q) => q.n <= E3.MASON.cap), Math.max(...ser.map((q) => q.n))), ok('the Mason stays reachable', ser.every((q) => q.reach)), ok('never on or beside a tank', ser.every((q) => !q.near))];
      if (L >= 1) out.push(ok('two-cell walls', lays.some((e) => e.n === 2), lays.map((e) => e.n).join('')));
      if (L === 2) out.push(ok('a block takes two hits', evs(log, 'e3blockHit').some((e) => e.hp === 1)));
      return out;
    }
  });

  // ---------- Mole ----------
  const ROOM = [
    '################',
    '#..............#',
    '#..#........#..#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..............#',
    '#..#........#..#',
    '#..............#',
    '################'];
  SC.scenario('t:mole', {
    loop: 720, seed: 3, rows: ROOM, inv: true,
    setup(c) { put(c.p, 6.5, 4.5); c.p.hull = 0; c.s = add(c, 'mole', 13, 4.5, Math.PI); c.d.shotUnder = false; },
    act(c) {
      const s = c.s, m = s.ml, inp = { mx: 0, my: 0, ax: s.x, ay: s.y };
      if (!s.alive) return inp;
      if (m.st === 'up' && evs(c.demo.log, 'e3molePop').length && c.t % 12 === 0 && clear(c, s)) inp.fire = true;
      if (m.st === 'down' && !c.d.shotUnder && dist(s, c.p) < 220 && dist(s, c.p) > 80) { inp.fire = true; c.d.shotUnder = true; }
      if (m.st === 'up' && !evs(c.demo.log, 'e3molePop').length) { inp.ax = c.p.x + 100; inp.ay = c.p.y; }
      return inp;
    },
    caps: [[0, 'A Mole digs in...'], [(c) => (c.s.ml.st === 'down' ? 'Underground it is a moving mound: shells pass over it.' : '')], [(c) => (c.s.ml.st === 'tele' ? 'The floor bulges and cracks behind you: it is coming up.' : '')],
      [(c) => (c.s.ml.st === 'up' && evs(c.demo.log, 'e3molePop').length ? 'Up and firing. Now it can be hit.' : '')]],
    sample(c) {
      const s = c.s;
      let over = false;
      if (s.under) for (const q of c.sim.shells) if (q.team === 'p' && Math.hypot(q.x - s.x, q.y - s.y) < s.r + 3) over = true;
      return { st: s.ml.st, under: !!s.under, over, alive: s.alive };
    },
    check(c, log, ser) {
      const L = (c.lvl || 1) - 1, bul = evs(log, 'e3moleBulge'), pop = evs(log, 'e3molePop'), k = evs(log, 'tankDestroyed', (e) => e.tankType === 'mole')[0];
      const kq = k && ser.find((q) => q.t === k.t - 1);
      const out = [ok('went under', ser.some((q) => q.under)), ok('a shell passed over the mound', ser.some((q) => q.over) && ser.filter((q) => q.under).every((q) => q.alive)),
        ok('telegraphed for 0.7 s before surfacing', pop.length >= 1 && bul.length >= 1 && pop.every((p) => bul.some((b) => p.t - b.t === E3.MOLE.tele)), pop.map((p) => p.t).join(',')),
        ok('destroyed while surfaced', k && kq && !kq.under, k && kq && kq.st)];
      if (L === 2) out.push(ok('three-shell fan on surfacing', evs(log, 'fire', (e) => e.id === c.s.id && e.n === 3).length >= 1));
      return out;
    }
  });

  // ---------- Twine ----------
  SC.scenario('t:twine', {
    loop: 800, seed: 6, inv: true,
    setup(c) { put(c.p, 8, 6.5); c.s = add(c, 'twine', 4, 1.5, 0); c.d.through = 0; },
    act(c) {
      const s = c.s, inp = { mx: 0, my: 0, ax: c.p.x + 50, ay: c.p.y };
      const tw = c.sim.tanks.filter((t) => t.type === 'twine' && t.alive);
      const hit = evs(c.demo.log, 'e3wireHit').length;
      if (!hit) {
        const pair = tw.length === 2 && s.tw.live && s.tw.mate ? tw : null;
        if (pair && c.d.through < 2 && c.t % 20 === 0) {
          const mx = (pair[0].x + pair[1].x) / 2, my = (pair[0].y + pair[1].y) / 2;
          if (dist({ x: mx, y: my }, c.p) > 70 && S().lineClear(c.sim, c.p.x, c.p.y, mx, my)) { inp.ax = mx; inp.ay = my; inp.fire = true; c.d.through++; }
        }
        return inp;
      }
      const tg = tw.sort((a, b) => dist(a, c.p) - dist(b, c.p))[0], sn = evs(c.demo.log, 'e3snap')[0];
      if (tg) { Object.assign(inp, aim(c, tg, 1), U.dodge(c) || {}); if (c.t % 12 === 0 && (!sn || c.t - sn.t > 120) && clear(c, tg)) inp.fire = true; }
      return inp;
    },
    caps: [[0, 'Two Twines share one taut wire...'], [60, 'They drive to either side of you to sweep it across you.'], [(c) => (evs(c.demo.log, 'e3wireHit').length ? 'The wire costs you a hit. Shoot one of them...' : '')], [(c) => (evs(c.demo.log, 'e3snap').length ? '...the wire snaps and the other goes berserk.' : '')]],
    sample(c) {
      const tw = c.sim.tanks.filter((t) => t.type === 'twine' && t.alive), s = tw.find((t) => t.tw.lead && t.tw.mate), m = s && tw.find((t) => t.id === s.tw.mate);
      let touch = 0;
      if (s && m && s.tw.live) for (const q of c.sim.shells) if (q.team === 'p' && X().segDist(q.x, q.y, s.x, s.y, m.x, m.y) < 3) touch++;
      return { n: tw.length, rage: tw.some((t) => t.tw.berserk && t.def.speed > RY.TANKS.twine.speed), touch };
    },
    check(c, log, ser) {
      const L = (c.lvl || 1) - 1, hit = evs(log, 'e3wireHit'), snap = evs(log, 'e3snap'), cut = evs(log, 'e3wireCut'), kills = evs(log, 'tankDestroyed', (e) => e.tankType === 'twine');
      const out = [ok('spawned as a pair', ser.some((q) => q.n === 2)), ok('the wire swept across you', hit.length >= 1, hit.length), ok('kill one: the wire snapped', snap.length === 1 && kills[0] && snap[0].t >= kills[0].t, snap.length),
        ok('the survivor went berserk', ser.some((q) => q.rage)), ok('both destroyed', kills.length === 2, kills.length)];
      if (L < 2) out.push(ok('your shells pass through the wire', ser.some((q) => q.touch > 0) && !cut.length));
      else out.push(ok('the wire cuts your shells', cut.length >= 1, cut.length));
      return out;
    }
  });
})();
