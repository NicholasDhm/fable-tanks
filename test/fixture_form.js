// A minimal form for tests: registered at runtime through RY.Forms.register only, with no edits to shared files.
// Key J. Armour of 2 hits, a click pulse with a cooldown, a lockout after the armour is spent.
(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const X = RY.Sim.x;
  const FX = { DUR: 10, CD: 20, LOCK: 90, ARMOR: 2, R: 90 };
  const log = RY.FixtureLog ||= { music: 0, loops: [], sfx: [], consumed: [] };
  const ev = (sim, type, o) => sim.events.push(Object.assign({ type }, o));
  const ready = (p) => p.form === 'fixture' && p.fxT >= FX.DUR;

  function init(sim, p) { Object.assign(p, { fxT: 0, fxCd: 0, fxLock: 0, fxArmor: 0 }); }
  function enter(sim, p) { p.fxT = 1; p.fxArmor = FX.ARMOR; ev(sim, 'fixtureXf', { dir: 1, x: p.x, y: p.y }); }
  function exit(sim, p) { p.fxT = 0; ev(sim, 'fixtureXf', { dir: -1, x: p.x, y: p.y }); }
  function tick(sim, p) {
    if (p.fxCd > 0) p.fxCd--;
    if (p.fxLock > 0) p.fxLock--;
    if (p.form === 'fixture' && p.fxT < FX.DUR) p.fxT++;
  }
  // absorbs the first hits; the one after that folds the form and starts the lockout
  function hit(sim, p) {
    if (!ready(p)) return false;
    if (p.fxArmor > 0) { p.fxArmor--; ev(sim, 'fixtureAbsorb', { x: p.x, y: p.y }); return true; }
    p.fxLock = FX.LOCK; p.form = 'tank'; p.fxT = 0;
    ev(sim, 'fixtureCollapse', { x: p.x, y: p.y });
    return true;
  }
  function update(sim, p, inp) {
    const mx = inp.mx || 0, my = inp.my || 0, l = Math.hypot(mx, my);
    X.drive(sim, p, l ? mx / l : 0, l ? my / l : 0, 1.4);
    if (inp.ax != null) p.turret = Math.atan2(inp.ay - p.y, inp.ax - p.x);
    if (!ready(p)) return;
    if (inp.formKey && RY.Forms.switchTo(sim, p, inp.formKey)) return;
    if (inp.primary && p.fxCd <= 0) {
      p.fxCd = FX.CD;
      ev(sim, 'fixturePulse', { x: p.x, y: p.y, radius: FX.R });
      for (const t of sim.tanks) if (t.alive && t.team === 'e' && Math.hypot(t.x - p.x, t.y - p.y) < FX.R + t.r) S.damageTank(sim, t, 1, 'fixture');
    }
  }
  const S = RY.Sim;

  RY.FIXTURE = FX;
  RY.Forms.register({
    id: 'fixture', name: 'Fixture', key: 'KeyJ', order: 40, color: '#e0c030', lockMax: FX.LOCK, config: FX,
    sim: {
      init, enter, exit, tick, update, hit, owns: (p) => p.form === 'fixture', lock: (p) => p.fxLock,
      busy: (p) => p.fxT > 0 && p.fxT < FX.DUR
    },
    render: {
      owns: (p) => p.form === 'fixture',
      consume: (e) => { log.consumed.push(e.type); },
      drawPlayer(ctx, p) { ctx.fillStyle = '#e0c030'; ctx.beginPath(); ctx.moveTo(p.x, p.y - 14); ctx.lineTo(p.x + 14, p.y); ctx.lineTo(p.x, p.y + 14); ctx.lineTo(p.x - 14, p.y); ctx.closePath(); ctx.fill(); },
      tabIcon(ctx, c) { ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.strokeRect(-7, -7, 14, 14); },
      icon(ctx, name, c) { if (name !== 'pulse') return false; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 8, 0, Math.PI * 2); ctx.stroke(); return true; }
    },
    audio: {
      music: { tail: 1, step() { log.music++; } },
      sfx(name) { log.sfx.push(name); },
      loops(sim, p, on) { log.loops.push(on ? 1 : 0); },
      hitStop: { fixturePulse: 3 }
    },
    hud: { slots: (p) => [{ key: 'CLICK', name: 'PULSE', icon: 'pulse', on: ready(p), cd: p.fxCd / FX.CD }] },
    howto: { title: "DIRECTOR'S CUT  -  J: the Fixture", lines: [['Click', 'Pulse: hurts tanks within 90 px'], ['', 'Two hits of armour, then a lockout.']] }
  });
})();
