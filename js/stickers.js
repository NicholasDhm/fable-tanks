(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const K = RY.STICKERS, IDS = K.IDS;

  // Stickers: one modifier per hostile tank (t.stk = { id, on, t, at, gr, acc }), independent of its type and level.
  //   on  armoured: plate still stuck; bubble: bubble up
  //   t   bubble: ticks until it re-forms (at: the sim tick it does)
  //   gr  ticks left in which further hits count as the one that just cost the sticker
  //   acc rapid: fractional reload ticks carried over
  // The rules hook into Sim at four points: damageTank (absorb, onDeath), drive (speedK), tickTimers (rapid) and step (tick).

  const DEFS = {
    armoured: {
      name: 'Armoured', color: '#aab4c0', dark: '#59636f', line: 'The first hit knocks the plate off.',
      how: ['A steel plate on the hull takes the first hit from anything: a shell, a mine or a blast.', 'The plate flutters away and the tank underneath is untouched.', 'Hit it again to destroy it. The plate never comes back.']
    },
    bubble: {
      name: 'Bubble', color: '#79d6ee', dark: '#2a8aa8', line: 'A soap bubble eats one hit, then re-forms.',
      how: ['A shimmering ring around the tank absorbs one hit from anything and pops.', 'It re-forms after 8 seconds without another hit, so pop it and finish the job.', 'A hit that lands as it pops does not count twice.']
    },
    volatile: {
      name: 'Volatile', color: '#e8512f', dark: '#8a2410', line: 'Explodes when destroyed, hurting everyone.',
      how: ['A fuse flashes for a fifth of a second after it dies, then it blasts about one cell and a quarter around.', 'The blast hurts every tank, yours and other hostiles too, so Volatile tanks chain.', 'It never breaks walls. Back off the moment it falls.']
    },
    swift: {
      name: 'Swift', color: '#f4c93a', dark: '#a37d0c', line: 'Drives 30% faster.',
      how: ['Only its driving speed changes: shells and reload stay the same.', 'It closes distance and slips away sooner than the plain version.']
    },
    rapid: {
      name: 'Rapid', color: '#a566dc', dark: '#5f2e92', line: 'Reloads 30% faster.',
      how: ['Its reload runs 30% quicker, so it fires more often.', 'Shell speed and driving are unchanged; a tank held back by its shell count gains less.']
    }
  };

  const STATS = {
    armoured: () => [['Extra hits', '1'], ['Absorbs', 'any damage'], ['Plate returns', 'never']],
    bubble: () => [['Absorbs', '1 hit'], ['Re-forms after', secs(K.BUBBLE.regrow) + ' unhit'], ['Same-hit window', secs(K.GRACE)]],
    volatile: () => [['Blast radius', (K.VOLATILE.radius / RY.CFG.CELL).toFixed(2).replace(/0$/, '') + ' cells'], ['Warning', secs(K.VOLATILE.warn)], ['Damage', K.VOLATILE.dmg + ' hit to every tank'], ['Walls', 'unharmed']],
    swift: () => [['Speed', '+' + Math.round((K.SWIFT.speed - 1) * 100) + '%'], ['Applies to', 'driving only']],
    rapid: () => [['Reload', Math.round((K.RAPID.reload - 1) * 100) + '% faster'], ['Applies to', 'every weapon']]
  };
  const secs = (ticks) => (ticks / 60).toFixed(ticks % 6 === 0 ? 1 : 2).replace(/\.?0+$/, '') + ' s';

  const S = () => RY.Sim;
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));

  // hostile tanks that may carry one: not bosses, Mites or expedition boss bodies
  const eligible = (t) => !!t && t.team === 'e' && !t.def.boss && !t.def.expBoss && !t.bossBody && t.type !== 'mite' && !t.clone;
  const allowed = (t, id) => IDS.includes(id) && eligible(t) && !(id === 'swift' && t.def.speed === 0);
  const make = (id) => ({ id, on: id === 'armoured' || id === 'bubble' ? 1 : 0, t: 0, at: 0, gr: 0, acc: 0 });

  // a room, a mission or a wave asks for one here; false when the tank cannot carry that sticker
  function give(sim, t, id) {
    if (!allowed(t, id)) return false;
    t.stk = make(id);
    sim.stk ||= { blasts: [] };
    return true;
  }
  function clear(t) { delete t.stk; }

  // damageTank hook: true when the sticker takes the hit (any attack that would hurt the tank costs the sticker instead, once)
  function absorb(sim, t) {
    const s = t.stk;
    if (!s || t.team !== 'e') return false;
    if (s.gr > 0) return true;
    if (s.id === 'armoured' && s.on) {
      s.on = 0; s.gr = K.GRACE;
      ev(sim, 'stkPlate', { x: t.x, y: t.y, id: t.id, hull: t.hull });
      return true;
    }
    if (s.id === 'bubble') {
      if (s.on) {
        s.on = 0; s.t = K.BUBBLE.regrow; s.at = sim.tick + s.t; s.gr = K.GRACE;
        ev(sim, 'stkPop', { x: t.x, y: t.y, r: t.r, id: t.id });
        return true;
      }
      s.t = K.BUBBLE.regrow; s.at = sim.tick + s.t;
    }
    return false;
  }

  // damageTank hook: a Volatile tank has just been destroyed; the blast follows after the warning
  function onDeath(sim, t) {
    if (t.stk.id !== 'volatile') return;
    const V = K.VOLATILE;
    sim.stk ||= { blasts: [] };
    sim.stk.blasts.push({ x: t.x, y: t.y, at: sim.tick + V.warn, cause: sim.cause || 0 });
    ev(sim, 'stkFuse', { x: t.x, y: t.y, dur: V.warn, id: t.id });
  }

  function tick(sim) {
    for (const t of sim.tanks) {
      const s = t.stk;
      if (!s) continue;
      if (s.gr > 0) s.gr--;
      if (s.id === 'bubble' && !s.on && t.alive && (s.t = s.at - sim.tick) <= 0) { s.on = 1; s.t = 0; ev(sim, 'stkForm', { x: t.x, y: t.y, r: t.r, id: t.id }); }
    }
    const B = sim.stk.blasts;
    if (!B.length) return;
    const due = B.filter((b) => sim.tick >= b.at);
    if (!due.length) return;
    sim.stk.blasts = B.filter((b) => sim.tick < b.at);
    const V = K.VOLATILE;
    for (const b of due) {
      sim.cause = b.cause; sim.via = { k: 'blast' };
      S().x.explode(sim, b.x, b.y, V.radius, { dmg: V.dmg, walls: false });
    }
  }
  const pending = (sim) => !!(sim.stk && sim.stk.blasts.length);

  const speedK = (t) => (t.stk && t.stk.id === 'swift' ? K.SWIFT.speed : 1);
  // true on the ticks a Rapid tank's reload timer drops by an extra tick
  function rapid(t) {
    const s = t.stk;
    if (s.id !== 'rapid') return false;
    s.acc += K.RAPID.reload - 1;
    if (s.acc < 1) return false;
    s.acc -= 1;
    return true;
  }

  // co-op: one integer per tank: id index (1-5), on flag, bubble ticks left
  const pack = (t) => (IDS.indexOf(t.stk.id) + 1) | (t.stk.on ? 8 : 0) | (Math.min(1023, t.stk.t) << 4);
  function unpack(c) {
    const id = IDS[(c & 7) - 1];
    return id ? { id, on: (c >> 3) & 1, t: c >> 4, at: 0, gr: 0, acc: 0 } : undefined;
  }

  // Survival: which sticker a rolled tank of this type carries, from a number in [0, 1)
  function pick(r, type) {
    const ok = IDS.filter((id) => !(id === 'swift' && RY.TANKS[type].speed === 0));
    return ok[Math.min(ok.length - 1, Math.floor(r * ok.length))];
  }
  const scrapK = (t) => (t.stk ? K.SURVIVAL.scrapK : 1);

  // Tank Showcase entries, one per sticker
  function showcaseEntries() {
    return IDS.map((id) => ({
      id: 'k:' + id, kind: 'sticker', group: 'sticker', sticker: id, type: 'drifter', name: DEFS[id].name, color: DEFS[id].color,
      line: DEFS[id].line, how: DEFS[id].how
    }));
  }

  RY.Stickers = { DEFS, IDS, eligible, allowed, make, give, clear, absorb, onDeath, tick, pending, speedK, rapid, pack, unpack, pick, scrapK, stats: (id) => STATS[id](), showcaseEntries };
})();
