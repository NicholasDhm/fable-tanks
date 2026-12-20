(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const BH = RY.BH, SW = BH.SWIM, BL = BH.BELLOW, LU = RY.LU, LC = LU.LANCE, DC = RY.DC, R = RY.Render, fx = R.fx;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sst = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
  const backOut = (k) => { const s = 1.9, q = k - 1; return 1 + q * q * ((s + 1) * q + s); };

  // deep-navy, slate and sea-teal card with pale seafoam edges; warm amber for the lantern
  const NAVY = '#16233f', NAVY2 = '#1e3358', SLATE = '#4a5d78', SLATE_L = '#6f86a2', TEAL = '#238a8e', TEAL_L = '#3fb7b0', TEAL_D = '#176168';
  const FOAM = '#d3f0e2', FOAM_D = '#9fd6c4', AMBER = '#ffb13b', AMBER_L = '#ffd98a', HOT = '#fff4d6', CREAM = '#f3e8c9', INK = '#0e1626';
  const TISSUE = [[58, 120, 196], [96, 158, 224], [139, 190, 238], [190, 220, 248]];
  const DROP = ['#bfe3ff', '#8fc8f4', '#e9f6ff', '#6fb0e8', '#fffaf0'];
  const SHARD = ['#5b9fe0', '#8cc4f2', '#bfe0fa', '#e6f4ff', '#3f7fc4'];
  const LH = 22, SPINE = [24, 9.5, -5, -19.5, -34], SPW = [11, 13, 13.5, 12.5, 10];
  const FEET = [[34, -34], [-30, 32], [34, 34], [-30, -32]];  // FL, BR, FR, BL shoulders in body space
  const BARN = [[14, -26, 2.5], [11, -29.5, 1.8], [-12, 26, 2.4], [-14.5, 29, 1.8], [-27, -20, 2.2], [30, 12, 2], [32, 16.5, 1.5], [-31, 9, 2.2], [6, 23, 1.9], [-2, -25, 2], [19, 26, 1.7], [-23, -26, 1.6], [41, -19, 1.8], [45, 20, 2.2], [-8, 16.5, 1.4]];

  const RB = {
    parts: [], floor: [], wet: [], cuts: [], cracks: [], waves: [], ripples: [], warps: [], on: false,
    aimA: 0, lo: 34, lv: 0, spin: 0, spinV: 0, ign: 0, flare: 0, warn: 0, flash: 0, hitFlash: 0, subK: 0, jaw: 0, yaw: 0, tail: 0, lastHull: 0, recoil: 0, pop: [0, 0, 0, 0, 0], plates: 5, charge: 0, fire: 0, after: [], wake: [], wx: 0, wy: 0, blink: 0, drips: 0
  };

  function reset() {
    for (const k of ['parts', 'floor', 'wet', 'cuts', 'cracks', 'waves', 'ripples', 'warps', 'after', 'wake']) RB[k].length = 0;
    RB.on = false; RB.flare = RB.warn = RB.flash = RB.hitFlash = RB.subK = RB.jaw = RB.recoil = RB.ign = RB.charge = RB.fire = 0; RB.pop = [0, 0, 0, 0, 0]; RB.plates = 5; RB.drips = 0;
  }
  const owns = (p) => !!p && (p.form === 'behemoth' || p.bhT > 0);
  const ready = (p) => p.form === 'behemoth' && p.bhT >= BH.XF_DUR;
  const add = (o) => { if (RB.parts.length < 1500) RB.parts.push(o); };
  const addF = (o) => { if (RB.floor.length < 260) RB.floor.push(o); };
  const toWorld = (p, lx, ly) => { const c = Math.cos(p.hull), s = Math.sin(p.hull); return [p.x + lx * c - ly * s, p.y + lx * s + ly * c]; };

  // ---------- particle makers ----------
  function drops(x, y, n, speed, up, delay, z0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.2, 1) * speed;
      add({ kind: 'drop', x, y, z: (z0 || 0) + rnd(0, 6), vz: rnd(0.4, 1) * up, g: 0.42, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(34, 70), max: 70, size: rnd(1.4, 3.4), color: pick(DROP), delay: delay || 0 });
    }
  }
  function shards(x, y, n, speed, up, delay, ang, spread) {
    for (let i = 0; i < n; i++) {
      const a = ang != null ? ang + rnd(-spread, spread) : Math.random() * TAU, v = rnd(0.45, 1) * speed;
      add({ kind: 'shard', x, y, z: rnd(0, 8), vz: rnd(0.5, 1) * up, g: 0.4, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(40, 78), max: 78, size: rnd(5, 11), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: pick(SHARD), drag: 0.97, delay: delay || 0 });
    }
  }
  const ripple = (x, y, size, life, delay, lw, col) => addF({ kind: 'ripple', x, y, size, life, max: life, delay: delay || 0, lw: lw || 3, col: col || '190,225,250' });
  const press = (x, y, size, life, delay, lw) => add({ kind: 'press', x, y, size, life, max: life, delay: delay || 0, lw: lw || 12 });
  const bloom = (x, y, size, life, col, delay) => add({ kind: 'bloom', x, y, size, life, max: life, col: col || '255,200,110', delay: delay || 0 });
  function motes(x, y, n, speed, life, col) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.25, 1) * speed; add({ kind: 'mote', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.6, 1) * (life || 40), max: life || 40, size: rnd(1.2, 3), col: col || pick(['255,230,160', '255,255,230', '255,190,90']), drag: 0.95 }); }
  }
  function steam(x, y, n, spd) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.1, 1) * spd; add({ kind: 'steam', x, y, z: rnd(0, 10), vz: rnd(0.4, 1.3), g: -0.005, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(26, 52), max: 52, size: rnd(5, 11), drag: 0.95 }); }
  }
  function sparks(x, y, n, speed, col) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.3, 1) * speed; add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(10, 22), max: 22, col: col || '255,225,150', drag: 0.92 }); }
  }
  function dust(x, y, n, speed) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; fx.parts.push({ kind: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(22, 40), max: 40, size: rnd(4, 8), drag: 0.93 }); }
  }
  function flyPlate(x, y, ang, n) {
    for (let i = 0; i < n; i++) {
      const a = ang + rnd(-0.7, 0.7), v = rnd(2, 4.2);
      add({ kind: 'plate', x, y, z: rnd(6, 14), vz: rnd(4, 7), g: 0.36, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 70, max: 70, size: rnd(11, 14), rot: rnd(0, TAU), vr: rnd(-0.35, 0.35), drag: 0.985 });
    }
  }
  function wetPatch(x, y, r, life) { RB.wet.push({ x, y, r, t: 0, life: life || 330, seed: Math.random() * 50 }); if (RB.wet.length > 10) RB.wet.shift(); }
  function gridWarp(x, y, R0, R1, life, amp, band) { RB.warps.push({ x, y, r0: R0, r1: R1, t: 0, life, amp, band }); if (RB.warps.length > 8) RB.warps.shift(); }

  // ---------- events ----------
  function footPos(e) {
    const f = FEET[e.side | 0], c = Math.cos(e.hull), s = Math.sin(e.hull), lx = f[0] * 1.5, ly = f[1] * 1.6;
    return [e.x + lx * c - ly * s, e.y + lx * s + ly * c];
  }

  function consume(e, sim) {
    const p = sim && sim.player;
    switch (e.type) {
      case 'behemothXf':
        if (e.dir > 0) { ripple(e.x, e.y, 60, 36, 0, 3); RB.flare = 0.4; }
        else { ripple(e.x, e.y, 110, 40, 0, 4); ripple(e.x, e.y, 70, 34, 6, 3); drops(e.x, e.y, 22, 2.4, 6, 0); fx.shake = Math.max(fx.shake, 3); }
        break;
      case 'behemothMorph':
        ripple(e.x, e.y, 120, 40, 0, 5); ripple(e.x, e.y, 80, 32, 8, 3); shards(e.x, e.y, 12, 3.4, 6, 0); drops(e.x, e.y, 16, 2.6, 6, 0); fx.shake = Math.max(fx.shake, 4);
        break;
      case 'behemothRing': {
        const x = e.x, y = e.y, hx = x + Math.cos(e.hull) * 30, hy = y + Math.sin(e.hull) * 30;
        shards(x, y, 58, 5.2, 11.5, 0); shards(x, y, 26, 7.4, 8, 0); drops(x, y, 80, 4.2, 12, 0);
        for (let i = 0; i < 4; i++) ripple(x, y, 90 + i * 34, 44 + i * 6, i * 5, 5 - i * 0.7);
        addF({ kind: 'spray', x, y, size: 150, life: 30, max: 30, delay: 0 });
        press(hx, hy, 190, 48, 6, 13); press(hx, hy, 150, 46, 14, 11); press(hx, hy, 110, 44, 22, 9); press(hx, hy, 80, 40, 30, 7);
        bloom(x, y - 8, 150, 26, '255,230,160', 4);
        steam(x, y, 10, 2.4);
        wetPatch(x, y, 80, 360);
        RB.flash = 0.7; RB.ign = 1; RB.flare = 1.6; RB.jaw = 1; RB.recoil = 0.8;
        fx.shake = Math.max(fx.shake, 20);
        break;
      }
      case 'behemothFoldDone': ripple(e.x, e.y, 50, 24, 0, 3); break;
      case 'behemothStep': {
        const [fx_, fy_] = footPos(e);
        dust(fx_, fy_, 5, 1.4); drops(fx_, fy_, 3, 1.2, 2.6, 0);
        ripple(fx_, fy_, 24, 16, 0, 2, '230,240,250');
        gridWarp(fx_, fy_, 4, 96, 26, 3.4, 26);
        fx.shake = Math.max(fx.shake, 1.7);
        break;
      }
      case 'behemothCharge': RB.flare = Math.max(RB.flare, 0.3); break;
      case 'behemothChargeCancel': sparks(e.x, e.y, 10, 2.5, '255,210,130'); break;
      case 'behemothBeamStart': {
        RB.lv += 7; RB.recoil = 1; RB.flash = Math.max(RB.flash, 0.3); RB.flare = 1.9;
        const nx = e.x + Math.cos(e.ang) * 36, ny = e.y + Math.sin(e.ang) * 36;
        bloom(nx, ny - LH, 120, 18, '255,220,140'); bloom(nx, ny - LH, 64, 12, '255,255,235');
        press(nx, ny - LH * 0.6, 90, 26, 0, 8); sparks(nx, ny - LH, 22, 6.5);
        dust(e.x, e.y, 10, 2); fx.shake = Math.max(fx.shake, 10);
        break;
      }
      case 'behemothBeamEnd':
        RB.after.push({ x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, life: 40, max: 40 });
        steam(e.x1, e.y1, 12, 2.5); bloom(e.x1, e.y1, 90, 18, '255,200,110'); RB.flare = 0.8; fx.shake = Math.max(fx.shake, 4);
        break;
      case 'behemothBoom': {
        const s = e.size || 26;
        bloom(e.x, e.y, s * 2.4, 16, '255,210,130'); sparks(e.x, e.y, 8, 5.5); steam(e.x, e.y, 4, 2); drops(e.x, e.y, 6, 3, 5, 0);
        for (let i = 0; i < 3; i++) add({ kind: 'mote', x: e.x, y: e.y, vx: rnd(-2, 2), vy: rnd(-2, 2), life: 30, max: 30, size: rnd(2, 4), col: '255,170,90', drag: 0.94 });
        if (e.cx != null) RB.cuts.push({ cx: e.cx, cy: e.cy, t: 0 });
        fx.shake = Math.max(fx.shake, 5);
        break;
      }
      case 'behemothMelt': sparks(e.x, e.y, 16, 5, '255,190,100'); steam(e.x, e.y, 6, 2); break;
      case 'behemothPlate':
        if (e.kind === 'lost') {
          const slot = e.plates, w = toWorld(e, SPINE[slot] * 1.0, 0), side = Math.random() < 0.5 ? -1 : 1;
          flyPlate(w[0], w[1], e.hull + side * Math.PI / 2, 1); shards(w[0], w[1], 6, 3.4, 5, 0);
          sparks(w[0], w[1], 12, 4.4, '255,225,160'); ripple(w[0], w[1], 40, 20, 0, 3);
          RB.hitFlash = 1; RB.pop[slot] = 0; fx.shake = Math.max(fx.shake, 6);
        } else { RB.pop[e.plates - 1] = 1; const w = toWorld(e, SPINE[e.plates - 1], 0); sparks(w[0], w[1], 10, 2.6, '190,255,230'); ripple(w[0], w[1], 34, 18, 0, 2, '190,255,230'); }
        break;
      case 'behemothCollapse':
        for (let i = 0; i < 5; i++) { const w = toWorld(e, SPINE[i], 0); flyPlate(w[0], w[1], e.hull + (i % 2 ? 1 : -1) * rnd(0.6, 2.2), 1); }
        shards(e.x, e.y, 30, 5.4, 8, 0); drops(e.x, e.y, 44, 3.6, 8, 0); ripple(e.x, e.y, 120, 40, 0, 5); ripple(e.x, e.y, 80, 34, 8, 4);
        press(e.x, e.y, 110, 36, 0, 10); sparks(e.x, e.y, 24, 6, '255,225,160'); wetPatch(e.x, e.y, 56, 280);
        RB.flash = 0.4; fx.shake = Math.max(fx.shake, 14);
        break;
      case 'behemothDive':
        ripple(e.x, e.y, 90, 36, 0, 4); ripple(e.x, e.y, 64, 32, 7, 3); ripple(e.x, e.y, 40, 26, 14, 3);
        add({ kind: 'slurp', x: e.x, y: e.y, size: 74, life: 24, max: 24 });
        drops(e.x, e.y, 24, 2.8, 7, 0); shards(e.x, e.y, 10, 3, 6, 0); fx.shake = Math.max(fx.shake, 4);
        break;
      case 'behemothRise':
        for (let i = 0; i < 3; i++) add({ kind: 'slurp', x: e.x, y: e.y, size: 110 - i * 24, life: 20, max: 20, delay: i * 3, out: true });
        break;
      case 'behemothBreach': {
        const x = e.x, y = e.y, r = e.radius;
        for (let i = 0; i < 34; i++) { const a = i * TAU / 34 + rnd(-0.05, 0.05); add({ kind: 'shard', x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 10, z: rnd(0, 6), vz: rnd(3, 6), g: 0.36, vx: Math.cos(a) * rnd(3.4, 6), vy: Math.sin(a) * rnd(3.4, 6), life: rnd(40, 66), max: 66, size: rnd(6, 11), rot: a, vr: rnd(-0.2, 0.2), color: pick(SHARD), drag: 0.96 }); }
        shards(x, y, 26, 3, 11, 0); drops(x, y, 60, 3.6, 10, 0);
        for (let i = 0; i < 4; i++) ripple(x, y, r * (1.0 + i * 0.5), 38 + i * 6, i * 4, 5 - i);
        addF({ kind: 'spray', x, y, size: r * 1.9, life: 24, max: 24, delay: 0 });
        press(x, y, r * 1.5, 34, 0, 10); steam(x, y, 8, 2.4); bloom(x, y - 6, 110, 20, '255,230,160');
        wetPatch(x, y, r * 1.05, 330); RB.ign = 1; RB.flare = 1.2; RB.flash = Math.max(RB.flash, 0.35);
        fx.shake = Math.max(fx.shake, 16);
        break;
      }
      case 'behemothBellow': {
        RB.waves.push({ x: e.x, y: e.y, t: 0, seed: Math.random() * 50 });
        RB.jaw = 1.4; RB.flare = 1.0;
        press(e.x, e.y, 70, 24, 0, 10);
        for (let i = 0; i < 26; i++) { const a = i * TAU / 26; fx.parts.push({ kind: 'smoke', x: e.x + Math.cos(a) * 30, y: e.y + Math.sin(a) * 30, vx: Math.cos(a) * 3.2, vy: Math.sin(a) * 3.2, life: 32, max: 32, size: rnd(5, 8), drag: 0.95, thin: true }); }
        gridWarp(e.x, e.y, 10, BL.r + 20, BL.dur + 14, 7, 34);
        fx.shake = Math.max(fx.shake, 11);
        break;
      }
      case 'behemothStun': for (let i = 0; i < 5; i++) add({ kind: 'star', x: e.x, y: e.y, z: 18, vz: rnd(1, 3), g: 0.12, vx: rnd(-1.6, 1.6), vy: rnd(-1.6, 1.6), life: 34, max: 34, size: rnd(2.5, 4.5), rot: Math.random() * TAU, vr: 0.2 }); break;
      case 'behemothShatter': shards(e.x, e.y, 5, 2.4, 3, 0); sparks(e.x, e.y, 5, 3, '190,230,255'); break;
      case 'behemothCrack': RB.cracks.push({ cx: e.cx, cy: e.cy, t: 0, seed: Math.random() * 50 }); if (RB.cracks.length > 40) RB.cracks.shift(); break;
      case 'behemothEmpty': case 'behemothDeny': RB.warn = 26; break;
      default: break;
    }
  }

  // ---------- per-frame state ----------
  function update(sim) {
    const T = fx.time, p = sim && sim.player;
    if (RB.flare > 0) RB.flare *= 0.94; if (RB.flare < 0.01) RB.flare = 0;
    if (RB.warn > 0) RB.warn--;
    RB.flash *= 0.9; RB.hitFlash *= 0.9; RB.ign *= 0.96; RB.recoil *= 0.9; RB.jaw *= 0.93;
    for (const k of ['wet', 'cuts', 'cracks', 'warps', 'waves']) for (const q of RB[k]) q.t++;
    RB.wet = RB.wet.filter((w) => w.t < w.life);
    RB.cuts = RB.cuts.filter((c) => c.t < 700);
    RB.warps = RB.warps.filter((w) => w.t < w.life);
    RB.waves = RB.waves.filter((w) => w.t < 52);
    for (const f of RB.after) f.life--;
    RB.after = RB.after.filter((f) => f.life > 0);
    for (let i = 0; i < 5; i++) if (RB.pop[i] > 0) RB.pop[i] = Math.max(0, RB.pop[i] - 0.06);
    if (p && p.alive && owns(p)) {
      if (!RB.on) { RB.on = true; RB.aimA = p.turret; RB.lastHull = p.hull; RB.lo = 34; RB.lv = 0; RB.subK = 0; RB.plates = p.bhPl; }
      const d = wrap(p.turret - RB.aimA); RB.aimA += Math.sign(d) * Math.min(Math.abs(d), 0.16);
      const th = wrap(p.hull - RB.lastHull); RB.lastHull = p.hull; RB.tail += (clamp(th * 9, -1, 1) - RB.tail) * 0.12;
      const look = clamp(wrap(p.turret - p.hull), -1.2, 1.2); RB.yaw += (look * 0.3 - RB.yaw) * 0.12;
      // submergence 0..1
      const st = p.bhSub, sk = st === 1 ? sst(p.bhSubT / SW.dive, 0, 1) : st === 2 ? 1 : st === 3 ? 1 - sst(p.bhSubT / SW.rise, 0, 1) : 0;
      RB.subK += (sk - RB.subK) * 0.5; if (Math.abs(sk - RB.subK) < 0.02) RB.subK = sk;
      const rd = ready(p), chg = p.bhChg > 0 ? p.bhChg / LC.charge : 0, fire = p.bhBeam ? 1 : 0;
      RB.charge = chg; RB.fire += (fire - RB.fire) * 0.3;
      // lantern: spins up while charging, stalk bows back, then whips forward
      const tgt = fire ? 41 : 34 - 28 * chg;
      RB.lv += (tgt - RB.lo) * 0.14; RB.lv *= 0.8; RB.lo += RB.lv;
      RB.spinV += ((fire ? 0.5 : chg > 0 ? 0.05 + 0.55 * chg * chg : 0.03) - RB.spinV) * 0.08; RB.spin += RB.spinV;
      const lp = lanternPos(p);
      if (rd && p.bhPl < RB.plates) RB.plates = p.bhPl; else if (rd) RB.plates = p.bhPl;
      if (chg > 0 && T % 2 === 0) {
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * TAU, rr = rnd(60, 150) * (1.05 - 0.5 * chg), life = 22;
          add({ kind: 'mote', x: lp[0] + Math.cos(a) * rr, y: lp[1] + Math.sin(a) * rr * 0.8, vx: -Math.cos(a) * rr / life, vy: -Math.sin(a) * rr * 0.8 / life, life, max: life, size: rnd(1.4, 3), col: pick(['255,240,190', '255,255,235', '255,200,110']), drag: 1 });
        }
        fx.shake = Math.max(fx.shake, 0.6 + 2.6 * chg);
      }
      if (p.bhBeam) {
        const b = p.bhBeam;
        fx.shake = Math.max(fx.shake, 5.5 + Math.sin(T * 1.1) * 1.2);
        if (T % 2 === 0) { steam(b.x1, b.y1, 2, 2.2); drops(b.x1, b.y1, 2, 3, 4, 0); }
        if (T % 3 === 0) sparks(b.x1, b.y1, 3, 5.2, pick(['255,225,150', '255,200,110', '255,255,230']));
        const dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        if (T % 2 === 0) { const u = Math.random(), s = Math.random() < 0.5 ? -1 : 1; add({ kind: 'mote', x: b.x0 + dx * u + nx * s * 16, y: b.y0 + dy * u + ny * s * 16, vx: nx * s * 0.5, vy: ny * s * 0.5 - 0.2, life: 24, max: 24, size: rnd(1.2, 2.4), col: pick(['255,240,190', '190,255,235']), drag: 0.97 }); }
      }
      if (p.bhSub && RB.subK > 0.5) {
        const sp = Math.hypot(p.vx, p.vy);
        if (sp > 0.6 && T % 4 === 0) ripple(p.x - Math.cos(p.hull) * 14, p.y - Math.sin(p.hull) * 14, 26 + sp * 5, 30, 0, 2.2, '200,230,255');
        if (sp > 1.2 && T % 3 === 0) { const wl = toWorld(p, 54, 0); drops(wl[0], wl[1], 1, 1.6, 2.6, 0); }
        RB.wake.push({ x: p.x, y: p.y, hull: p.hull, t: 0 }); if (RB.wake.length > 26) RB.wake.shift();
      } else if (RB.wake.length) RB.wake.shift();
      // water running off the shell for a while after a breach
      if (RB.drips > 0) { RB.drips--; if (T % 2 === 0) { const w = toWorld(p, rnd(-30, 30), rnd(-30, 30)); drops(w[0], w[1], 1, 1.2, 1.6, 0); } }
      if (p.bhT === BH.XF_RING + 1 || p.bhT === BH.XF_RING) RB.drips = 70;
    } else { RB.on = false; RB.wake.length = 0; }
    const stunned = sim ? sim.tanks : [];
    for (const t of stunned) if (t.bhStun > 0 && T % 9 === 0 && t.alive) add({ kind: 'star', x: t.x + rnd(-8, 8), y: t.y, z: 24, vz: 0.5, g: 0.02, vx: rnd(-0.4, 0.4), vy: rnd(-0.3, 0.3), life: 26, max: 26, size: rnd(2, 3.4), rot: Math.random() * TAU, vr: 0.15 });
    for (const q of RB.parts) {
      if (q.delay > 0) { q.delay--; continue; }
      q.x += q.vx || 0; q.y += q.vy || 0;
      if (q.drag) { q.vx *= q.drag; q.vy *= q.drag; }
      if (q.rot != null) q.rot += q.vr || 0;
      if (q.vz != null) { q.z += q.vz; q.vz -= q.g; if (q.z < 0 && q.kind !== 'steam') { q.z = 0; q.vz *= -0.2; q.vx *= 0.6; q.vy *= 0.6; if (q.kind === 'drop' && q.vz > 0.4 && Math.random() < 0.25) ripple(q.x, q.y, 10, 12, 0, 1.2, '210,235,255'); } }
      q.life--;
    }
    RB.parts = RB.parts.filter((q) => q.life > 0);
    for (const q of RB.floor) { if (q.delay > 0) { q.delay--; continue; } q.life--; }
    RB.floor = RB.floor.filter((q) => q.life > 0);
  }

  function lanternPos(p) {
    const a = RB.on ? RB.aimA : p.turret, bob = Math.sin(fx.time * 0.05) * 1.6;
    const rise = p.form === 'behemoth' && p.bhT < BH.XF_DUR ? sst(p.bhT, 62, 80) : 1;
    const sub = RB.subK;
    return [p.x + Math.cos(a) * RB.lo, p.y + Math.sin(a) * RB.lo - (LH + bob) * rise * (1 - 0.9 * sub) + 6 * sub];
  }

  // ---------- art: the beast, in body space (+x forward, +y to the right) ----------
  function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
  const mirror = (pts) => pts.concat(pts.slice().reverse().map(([x, y]) => [x, -y]));

  const SHELL_PTS = (() => { const a = []; for (let i = 0; i < 44; i++) { const t = i * TAU / 44; a.push([-4 + 40 * Math.cos(t) * (1 + 0.05 * Math.cos(2 * t)), 33 * Math.sin(t)]); } return a; })();
  const HEAD_UP = [[24, -21], [38, -24], [50, -22.5], [60, -17], [65, -9], [66, 0]];
  const JAW_UP = [[44, -17], [58, -16], [68, -12], [73, -6], [74, 0]];
  const TAIL_PTS = [[-34, -10], [-48, -8], [-58, -4], [-64, 0], [-58, 4], [-48, 8], [-34, 10]];
  const FLIP = [[0, -6], [12, -10], [27, -11], [42, -6], [51, 1], [41, 8], [20, 10], [0, 6]];

  function silhouette(ctx) {
    poly(ctx, SHELL_PTS); ctx.moveTo(0, 0);
    ctx.moveTo(24, -21); for (const [x, y] of mirror(HEAD_UP).slice(1)) ctx.lineTo(x, y);
  }

  function drawFlipper(ctx, o, i) {
    const f = FEET[i], side = f[1] < 0 ? -1 : 1, front = f[0] > 0, D = o.gait * 136 / TAU;
    let s = Math.cos(TAU * (D - 34 * i) / 136) * (o.moving ? 1 : 0.15) + (o.moving ? 0 : Math.sin(o.T * 0.04 + i * 1.7) * 0.12);
    if (o.brace) s = -0.55; if (o.sub) s = Math.sin(o.T * 0.3 + i) * 0.6;
    const ang = side * (1.62 - 0.6 * s * (front ? 1 : 1.1)) + (front ? 0 : side * 0.25);
    const len = front ? 1 : 0.88, wid = front ? 1 : 0.9;
    ctx.save(); ctx.translate(f[0] * 0.85, f[1] * 0.78); ctx.rotate(ang);
    ctx.fillStyle = 'rgba(8,14,28,0.3)'; ctx.save(); ctx.translate(2.5, 4); ctx.scale(len, wid); poly(ctx, FLIP); ctx.fill(); ctx.restore();
    ctx.scale(len, wid);
    const lit = o.lit.y * side * Math.cos(ang) - o.lit.x * Math.sin(ang) * side;
    poly(ctx, FLIP); ctx.fillStyle = TEAL_D; ctx.fill();
    ctx.save(); poly(ctx, FLIP); ctx.clip(); ctx.fillStyle = lit < 0 ? TEAL_L : TEAL; ctx.fillRect(0, -12, 56, 12); ctx.fillStyle = lit < 0 ? TEAL : '#2c9ca0'; ctx.fillRect(0, 0, 56, 12); ctx.restore();
    ctx.strokeStyle = 'rgba(8,30,44,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(48, 0); ctx.moveTo(18, -9.5); ctx.lineTo(27, 0); ctx.lineTo(18, 9); ctx.moveTo(32, -8); ctx.lineTo(39, 0); ctx.lineTo(32, 6); ctx.stroke();
    ctx.strokeStyle = FOAM; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; poly(ctx, FLIP); ctx.stroke();
    ctx.restore();
  }

  function plate(ctx, cx, cy, len, wd, o, tone, lit01) {
    // a curved card plate: front edge bulges, rear edge is scalloped; two-tone crease along the spine
    const l = len / 2, w = wd / 2;
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(6,12,26,0.38)'; ctx.beginPath(); ctx.moveTo(l + 1.5, -w * 0.9 + 1.5); ctx.lineTo(-l + 1.5, -w + 2.5); ctx.lineTo(-l + 1.5, w + 2.5); ctx.lineTo(l + 1.5, w * 0.9 + 1.5); ctx.closePath(); ctx.fill();
    const path = () => { ctx.beginPath(); ctx.moveTo(l * 0.85, -w * 0.78); ctx.quadraticCurveTo(l * 1.18, 0, l * 0.85, w * 0.78); ctx.lineTo(-l * 0.92, w); ctx.quadraticCurveTo(-l * 0.5, w * 0.35, -l * 0.9, 0); ctx.quadraticCurveTo(-l * 0.5, -w * 0.35, -l * 0.92, -w); ctx.closePath(); };
    path(); ctx.fillStyle = tone[0]; ctx.fill();
    ctx.save(); path(); ctx.clip(); ctx.fillStyle = tone[1]; if (o.lit.y < 0) ctx.fillRect(-l * 2, -w * 2, l * 4, w * 2); else ctx.fillRect(-l * 2, 0, l * 4, w * 2); ctx.restore();
    if (lit01 > 0.02) {
      ctx.save(); path(); ctx.clip(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(l, w) * 1.3);
      g.addColorStop(0, `rgba(255,236,170,${0.9 * lit01})`); g.addColorStop(0.6, `rgba(255,170,60,${0.55 * lit01})`); g.addColorStop(1, `rgba(255,120,30,${0.15 * lit01})`);
      ctx.fillStyle = g; ctx.fillRect(-l * 2, -w * 2, l * 4, w * 4); ctx.restore();
    }
    ctx.strokeStyle = lit01 > 0.4 ? 'rgba(255,240,200,0.95)' : 'rgba(211,240,226,0.9)'; ctx.lineWidth = 1.1; ctx.lineJoin = 'round'; path(); ctx.stroke();
    ctx.strokeStyle = 'rgba(8,24,40,0.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(l * 0.8, 0); ctx.lineTo(-l * 0.85, 0); ctx.stroke();
    ctx.restore();
  }

  function barnacle(ctx, x, y, r) {
    ctx.fillStyle = 'rgba(6,12,26,0.4)'; ctx.beginPath(); ctx.arc(x + 0.9, y + 1.2, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ece3c8'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#a89c78'; ctx.lineWidth = 0.7; ctx.beginPath(); for (let a = 0; a < 7.5; a += 0.5) { const q = r * 0.15 + r * 0.7 * a / 7.5; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.stroke();
  }

  function kelp(ctx, o, x, y, ang, len, seed) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const n = 7, w0 = 3.4;
    const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n; pts.push([-len * u, Math.sin(o.T * 0.06 + seed + u * 4) * (1.5 + 5 * u) + o.tail * u * 8]); }
    ctx.beginPath(); for (let i = 0; i <= n; i++) ctx.lineTo(pts[i][0], pts[i][1] - w0 * (1 - i / n) - (i % 2 ? 1.2 : 0));
    for (let i = n; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + w0 * (1 - i / n) + (i % 2 ? 0 : 1.2));
    ctx.closePath(); ctx.fillStyle = '#2f8f6e'; ctx.fill(); ctx.strokeStyle = '#a9e0c0'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.strokeStyle = 'rgba(14,60,46,0.6)'; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i <= n; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.stroke();
    ctx.restore();
  }

  function drawHead(ctx, o) {
    const jaw = o.jaw, yaw = o.yaw;
    ctx.save(); ctx.translate(26, 0); ctx.rotate(yaw); ctx.translate(-26, 0);
    // lower jaw: heavy underbite, drops open while the Bellow sounds
    const jx = 6 * jaw;
    ctx.fillStyle = '#0b1a2a'; ctx.beginPath(); ctx.ellipse(56, 0, 12 + jaw * 3, 8 + 9 * jaw, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(jx, 0);
    poly(ctx, mirror(JAW_UP)); ctx.fillStyle = NAVY2; ctx.fill(); ctx.strokeStyle = FOAM_D; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = CREAM; for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(66, sg * 9); ctx.lineTo(76, sg * 8); ctx.lineTo(67, sg * 4.6); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#a89c78'; ctx.lineWidth = 0.6; ctx.stroke(); }
    ctx.restore();
    // upper head
    ctx.fillStyle = 'rgba(6,12,26,0.35)'; ctx.save(); ctx.translate(2, 3.5); poly(ctx, mirror(HEAD_UP)); ctx.fill(); ctx.restore();
    poly(ctx, mirror(HEAD_UP)); ctx.fillStyle = SLATE; ctx.fill();
    ctx.save(); poly(ctx, mirror(HEAD_UP)); ctx.clip();
    ctx.fillStyle = o.lit.y < 0 ? SLATE_L : '#3d5069'; ctx.fillRect(20, -30, 60, 30); ctx.fillStyle = o.lit.y < 0 ? '#3d5069' : SLATE_L; ctx.fillRect(20, 0, 60, 30);
    ctx.strokeStyle = 'rgba(8,24,40,0.4)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(66, 0); ctx.moveTo(40, -23); ctx.lineTo(48, -4); ctx.moveTo(40, 23); ctx.lineTo(48, 4); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = FOAM; ctx.lineWidth = 1.3; ctx.lineJoin = 'round'; poly(ctx, mirror(HEAD_UP)); ctx.stroke();
    ctx.fillStyle = '#0b1a2a'; for (const sg of [-1, 1]) { ctx.beginPath(); ctx.ellipse(61.5, sg * 4.2, 1.5, 1, 0.2 * sg, 0, TAU); ctx.fill(); }
    barnacle(ctx, 41, -19, 1.9); barnacle(ctx, 45, 19.5, 2.3); barnacle(ctx, 33, 15, 1.4);
    // eyes follow the aim point
    const sq = 1 - 0.55 * o.fire, bl = o.blink, look = o.look;
    for (const sg of [-1, 1]) {
      const ex = 49, ey = sg * 13.5, h = Math.max(0.5, 3.5 * sq * (1 - 0.9 * bl));
      ctx.fillStyle = 'rgba(6,12,26,0.4)'; ctx.beginPath(); ctx.ellipse(ex + 0.7, ey + 1, 4.3, h + 0.6, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f6f0dc'; ctx.beginPath(); ctx.ellipse(ex, ey, 4.2, h, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#2a3a4e'; ctx.lineWidth = 0.8; ctx.stroke();
      const px = ex + Math.cos(look) * 1.6, py = ey + Math.sin(look) * Math.min(1.5, h * 0.55);
      ctx.fillStyle = '#18222f'; ctx.beginPath(); ctx.ellipse(px, py, 1.7, Math.max(0.35, h * 0.62), 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(px - 0.5, py - 0.6, 0.55, 0, TAU); ctx.fill();
      ctx.fillStyle = NAVY; ctx.beginPath(); ctx.moveTo(ex - 5, ey - sg * 4.6 - sg * 0.2 * o.fire); ctx.lineTo(ex + 5.6, ey - sg * 2.6 + sg * 1.2 * o.fire); ctx.lineTo(ex + 1, ey - sg * 0.6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = FOAM_D; ctx.lineWidth = 0.6; ctx.stroke();
    }
    ctx.restore();
  }

  function drawBeastBody(ctx, o) {
    const sc = o.sc, T = o.T;
    ctx.save(); ctx.scale(sc, sc);
    // shadow
    ctx.save(); ctx.translate(7 + o.recoil * 2, 10); ctx.fillStyle = 'rgba(6,10,22,0.38)'; poly(ctx, SHELL_PTS); ctx.fill(); ctx.fillStyle = 'rgba(6,10,22,0.3)'; poly(ctx, mirror(HEAD_UP)); ctx.fill(); ctx.restore();
    // tail rudder
    ctx.save(); ctx.translate(-34, 0); ctx.rotate(o.tail * 0.35); ctx.translate(34, 0);
    poly(ctx, TAIL_PTS); ctx.fillStyle = TEAL_D; ctx.fill(); ctx.strokeStyle = FOAM; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.fillStyle = TEAL; ctx.beginPath(); ctx.moveTo(-40, -8); ctx.lineTo(-62, -3); ctx.lineTo(-64, 0); ctx.lineTo(-40, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(8,30,44,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-36, 0); ctx.lineTo(-62, 0); ctx.stroke();
    ctx.restore();
    for (const i of [1, 3, 0, 2]) drawFlipper(ctx, o, i);
    drawHead(ctx, o);
    // shell: scalloped skirt, dome, plates
    ctx.beginPath();
    const N = 24;
    for (let i = 0; i <= N; i++) {
      const t = i * TAU / N, tm = (i + 0.5) * TAU / N, x = -4 + 40 * Math.cos(t) * (1 + 0.05 * Math.cos(2 * t)), y = 33 * Math.sin(t);
      const cx2 = -4 + 43.4 * Math.cos(tm) * (1 + 0.05 * Math.cos(2 * tm)), cy2 = 36.4 * Math.sin(tm);
      if (!i) ctx.moveTo(x, y); else { const pt = (i - 1) * TAU / N, px = -4 + 40 * Math.cos(pt) * (1 + 0.05 * Math.cos(2 * pt)), py = 33 * Math.sin(pt), mx = -4 + 43.4 * Math.cos(pt + TAU / N / 2) * (1 + 0.05 * Math.cos(2 * (pt + TAU / N / 2))), my = 36.4 * Math.sin(pt + TAU / N / 2); ctx.quadraticCurveTo(mx, my, x, y); void px; void py; void cx2; void cy2; }
    }
    ctx.closePath(); ctx.fillStyle = NAVY; ctx.fill(); ctx.strokeStyle = FOAM_D; ctx.lineWidth = 1.3; ctx.stroke();
    const g = ctx.createRadialGradient(-4 - o.lit.x * 14, -o.lit.y * 14, 4, -4, 0, 44);
    g.addColorStop(0, '#2f4a6e'); g.addColorStop(0.6, '#24395c'); g.addColorStop(1, '#1b2c4c');
    ctx.save(); ctx.translate(-4, 0); ctx.scale(0.9, 0.9); ctx.translate(4, 0); poly(ctx, SHELL_PTS); ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(159,214,196,0.55)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    // side plates
    for (let i = 0; i < 5; i++) for (const sg of [-1, 1]) plate(ctx, SPINE[i] - 2, sg * (SPW[i] + 8.5), 14, 9.5 + (i % 2), o, ['#1f3556', '#2f4d74'], 0);
    // spine plates (the five that are health), tail first so the front ones overlap
    for (let i = 4; i >= 0; i--) {
      const present = i < o.plates, pop = o.pop[i];
      const charge = o.charge > 0 ? sst(o.charge * 5.6 - (4 - i), 0, 1) : o.fire ? 0.85 + 0.15 * Math.sin(T * 0.4 + i) : 0;
      const k = present ? (pop > 0 ? backOut(1 - pop) : 1) : 0;
      if (k <= 0.02) {
        ctx.fillStyle = '#0d1a30'; ctx.beginPath(); ctx.ellipse(SPINE[i], 0, 8.5, SPW[i] * 0.75, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(63,183,176,0.5)'; ctx.lineWidth = 0.9; ctx.stroke();
        if (charge > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,170,60,${0.5 * charge})`; ctx.beginPath(); ctx.ellipse(SPINE[i], 0, 7, SPW[i] * 0.6, 0, 0, TAU); ctx.fill(); ctx.restore(); }
        continue;
      }
      ctx.save(); ctx.translate(SPINE[i], 0); ctx.scale(k, k); ctx.translate(-SPINE[i], 0);
      plate(ctx, SPINE[i], 0, 17 - i * 0.6, SPW[i] * 2 - 2, o, ['#2a5d77', '#3f8399'], charge);
      if (o.hitFlash > 0.05) { ctx.fillStyle = `rgba(255,255,255,${0.5 * o.hitFlash})`; ctx.fillRect(SPINE[i] - 8, -SPW[i], 16, SPW[i] * 2); }
      ctx.restore();
    }
    for (const [x, y, r] of BARN) barnacle(ctx, x, y, r);
    kelp(ctx, o, -22, -26, Math.PI - 0.5, 30, 1.2); kelp(ctx, o, -30, 24, Math.PI + 0.45, 38, 3.4); kelp(ctx, o, 2, 28, Math.PI - 0.15, 22, 5.1);
    ctx.restore();
  }

  function stalkAndLantern(ctx, p, o) {
    const lp = o.lp, T = o.T, c = Math.cos(p.hull), s = Math.sin(p.hull);
    const bx = p.x + c * 36 * o.sc, by = p.y + s * 36 * o.sc - 7 * o.sc;
    const lx = lp[0], ly = lp[1], mx = (bx + lx) / 2, my = (by + ly) / 2 - 20 - 14 * o.charge - 6 * Math.abs(RB.lv);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha *= o.alpha;
    const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), cc = u * u; pts.push([a * bx + b * mx + cc * lx, a * by + b * my + cc * ly]); }
    const stroke = (w, col, off) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0] + (off || 0), q[1]) : ctx.moveTo(q[0] + (off || 0), q[1]))); ctx.stroke(); };
    stroke(7, 'rgba(6,12,26,0.3)', 3.5); stroke(6.2, NAVY); stroke(4, '#6fb7a8'); stroke(1.3, FOAM, -1);
    ctx.fillStyle = FOAM_D; for (let i = 2; i < 14; i += 3) { ctx.beginPath(); ctx.ellipse(pts[i][0], pts[i][1], 3.4, 1.7, Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) + Math.PI / 2, 0, TAU); ctx.fill(); }
    ctx.restore();
    drawLantern(ctx, lx, ly, o);
  }

  function drawLantern(ctx, x, y, o) {
    const T = o.T, ch = o.charge, fire = o.fire;
    const dim = ch > 0 ? 0.28 + 0.9 * sst(ch, 0.25, 1) : 0.85;
    const glow = clamp((fire ? 1.55 : dim) + RB.ign * 0.8 + RB.flare * 0.15, 0, 2.2) * (1 + 0.05 * Math.sin(T * 0.3)) * o.alpha;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const gr = 34 + 26 * glow, g = ctx.createRadialGradient(x, y, 0, x, y, gr);
    g.addColorStop(0, `rgba(255,236,170,${0.55 * glow})`); g.addColorStop(0.4, `rgba(255,170,60,${0.28 * glow})`); g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, gr, 0, TAU); ctx.fill(); ctx.restore();
    const r = 12.5 * (o.sc > 1 ? 1 : 0.5 + 0.5 * o.sc);
    ctx.save(); ctx.translate(x, y); ctx.globalAlpha *= clamp(o.alpha, 0, 1);
    ctx.fillStyle = 'rgba(6,12,26,0.25)'; ctx.beginPath(); ctx.ellipse(3, 14 + LH * 0.4, r * 0.9, r * 0.45, 0, 0, TAU); ctx.fill();
    // faceted orb: eight outer facets and eight inner, spinning
    const spin = RB.spin, N = 8;
    for (let layer = 0; layer < 2; layer++) {
      const r0 = layer ? r * 0.55 : r, off = layer ? TAU / N / 2 : 0;
      for (let i = 0; i < N; i++) {
        const a0 = spin * (layer ? -0.7 : 1) + off + i * TAU / N, a1 = a0 + TAU / N;
        const face = 0.5 + 0.5 * Math.cos(a0 + TAU / N / 2 - 2.2), bright = clamp(glow * (0.55 + 0.6 * face) * (layer ? 1.15 : 1), 0, 1.6);
        const col = [lerp(120, 255, Math.min(1, bright)), lerp(54, 205, Math.min(1, bright)), lerp(16, 120, Math.max(0, bright - 0.7))];
        ctx.fillStyle = rgba(col, 1);
        ctx.beginPath(); ctx.moveTo(Math.cos(a0) * r0 * (layer ? 0.3 : 0.6), Math.sin(a0) * r0 * (layer ? 0.3 : 0.6)); ctx.lineTo(Math.cos(a0) * r0, Math.sin(a0) * r0); ctx.lineTo(Math.cos(a1) * r0, Math.sin(a1) * r0); ctx.lineTo(Math.cos(a1) * r0 * (layer ? 0.3 : 0.6), Math.sin(a1) * r0 * (layer ? 0.3 : 0.6)); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(110,52,14,${layer ? 0.6 : 0.8})`; ctx.lineWidth = 0.8; ctx.stroke();
      }
    }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.9); cg.addColorStop(0, `rgba(255,255,235,${clamp(0.9 * glow, 0, 1)})`); cg.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, TAU); ctx.fill(); ctx.restore();
    ctx.strokeStyle = 'rgba(70,40,12,0.85)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#3b2412'; ctx.beginPath(); ctx.arc(0, 0, 2.3, 0, TAU); ctx.fill(); ctx.strokeStyle = '#d9a35a'; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(0, r); ctx.quadraticCurveTo(2 + Math.sin(T * 0.1) * 2, r + 6, 0, r + 9); ctx.stroke();
    ctx.restore();
  }

  // ---------- paper water ----------
  function tissueDisc(ctx, x, y, Rm, a, T, spread) {
    if (a <= 0.01 || Rm < 4) return;
    const n = 6;
    ctx.save(); ctx.translate(x, y);
    for (let i = n - 1; i >= 0; i--) {
      const r = Rm * (0.2 + 0.8 * (i + 1) / n) * (0.55 + 0.45 * spread), col = TISSUE[i % TISSUE.length];
      ctx.beginPath();
      for (let k = 0; k <= 44; k++) { const t = k * TAU / 44, rr = r + Math.sin(t * 7 + i * 1.7 + T * 0.05) * 2.2 + Math.sin(t * 3 - T * 0.03 + i) * 1.5; ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr * 0.9); }
      ctx.closePath(); ctx.fillStyle = rgba(col, a * (0.5 + 0.06 * i)); ctx.fill();
      ctx.strokeStyle = `rgba(235,246,255,${a * 0.75})`; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.strokeStyle = `rgba(30,70,130,${a * 0.35})`; ctx.lineWidth = 1; ctx.beginPath(); for (let k = 0; k < 6; k++) { const t = T * 0.01 * (i % 2 ? 1 : -1) + k * TAU / 6 + i; ctx.moveTo(Math.cos(t) * (r - 5), Math.sin(t) * (r - 5) * 0.9); ctx.lineTo(Math.cos(t + 0.2) * r, Math.sin(t + 0.2) * r * 0.9); } ctx.stroke();
    }
    ctx.restore();
  }

  function shadowShape(ctx, x, y, ang, s, a) {
    if (a <= 0.01) return;
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(s, s);
    ctx.fillStyle = `rgba(6,14,34,${a})`; poly(ctx, SHELL_PTS); ctx.fill(); poly(ctx, mirror(HEAD_UP)); ctx.fill(); poly(ctx, TAIL_PTS); ctx.fill();
    for (const [fx_, fy_, sd] of [[34, -34, -1], [34, 34, 1], [-30, -32, -1], [-30, 32, 1]]) { ctx.save(); ctx.translate(fx_ * 0.85, fy_ * 0.78); ctx.rotate(sd * 1.5); poly(ctx, FLIP); ctx.fill(); ctx.restore(); }
    ctx.restore();
  }

  function glowBloom(ctx, x, y, r, a, c0, c1) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,240,${a})`); g.addColorStop(0.25, `rgba(${c0},${a * 0.85})`); g.addColorStop(0.6, `rgba(${c1},${a * 0.4})`); g.addColorStop(1, `rgba(${c1},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
  }

  // ---------- the player ----------
  function drawPlayer(ctx, p, sim) {
    const T = fx.time, u = p.bhT, fold = p.form !== 'behemoth', rd = ready(p), sub = RB.subK;
    const mo = p.morph;
    // ---- transformation stages ----
    let ta = 0, waterA = 0, waterR = 0, spread = 1, shA = 0, beastA = 0, rise = 1, sinkOut = 0;
    if (!rd) {
      if (!fold) {
        ta = 1 - sst(u, 4, 34); waterA = sst(u, 0, 20) * (1 - sst(u, 64, 88)); waterR = 40 + 96 * sst(u, 0, 30) + 50 * sst(u, 62, 88); spread = sst(u, 0, 34);
        shA = sst(u, 22, 34) * (1 - sst(u, 56, 64)); beastA = sst(u, 60, 64); rise = backOut(sst(u, 60, 74));
      } else {
        const s = 1 - sst(u, 52, 88);
        ta = 1 - sst(u, 4, 40); waterA = sst(s, 0, 0.3) * sst(u, 0, 14) * 0.95; waterR = 90 + 34 * (1 - sst(u, 20, 80)); spread = 1;
        beastA = 1 - s; rise = 1 - 0.7 * s; sinkOut = s;
      }
    } else beastA = 1;
    if (RB.subK > 0.02) beastA *= 1 - 0.9 * sst(RB.subK, 0.3, 1);
    const hullA = p.hull;
    if (waterA > 0.01) tissueDisc(ctx, p.x, p.y, waterR, waterA * 0.82, T, spread);
    // tank, sinking into the paper water
    if (ta > 0.01 && !mo) {
      const bob = Math.sin(u * 0.33) * 2.4 * (1 - sst(u, 0, 28)), sinkY = fold ? 0 : 12 * sst(u, 8, 34), sc = fold ? 1 : 1 - 0.22 * sst(u, 10, 34);
      const prox = Object.create(p); prox.y = p.y + bob + sinkY; prox.z = 0;
      ctx.save(); ctx.globalAlpha = ta * ta * (fold ? 1 : 1); ctx.translate(prox.x, prox.y); ctx.scale(sc, sc); ctx.translate(-prox.x, -prox.y); R.drawTank(ctx, prox); ctx.restore();
      const veil = fold ? 0 : sst(u, 10, 34) * 0.62;
      if (veil > 0.01) { ctx.save(); ctx.globalAlpha = veil * ta; ctx.fillStyle = 'rgb(96,158,224)'; ctx.beginPath(); ctx.ellipse(p.x, prox.y + 2, 30 * sc, 24 * sc, 0, 0, TAU); ctx.fill(); ctx.restore(); }
    }
    // the dark shape circling beneath, and the lantern glow rising toward it
    if (shA > 0.01 && !fold) {
      const k = sst(u, 28, 62), a = -Math.PI / 2 + TAU * k + (u < 28 ? 0 : 0), orb = 52 * (1 - sst(u, 50, 62)) + 8, sx = p.x + Math.cos(a) * orb, sy = p.y + Math.sin(a) * orb * 0.8;
      const sz = 0.38 + 0.5 * sst(u, 30, 60), ang = a + Math.PI / 2 + 0.3 * Math.sin(u * 0.2);
      shadowShape(ctx, sx, sy, ang, sz, 0.62 * shA);
      const gk = sst(u, 26, 62), gd = 100 * (1 - gk), gx = lerp(sx, p.x, 0.0) + Math.cos(ang) * (60 * sz), gy = sy + Math.sin(ang) * (60 * sz) * 0.8;
      glowBloom(ctx, gx, gy, 18 + 44 * gk, (0.2 + 0.7 * gk) * shA, '255,190,80', '255,130,40'); void gd;
    }
    // ---- the beast ----
    if (beastA > 0.01 && (u > 56 || rd || fold)) {
      const bodyDrop = fold ? sinkOut * 26 : (1 - rise) * 34, sc = fold ? lerp(1, 0.62, sinkOut) : lerp(0.58, 1, clamp(rise, 0, 1.12));
      const bx = p.x, by = p.y + bodyDrop - 2 * Math.abs(Math.sin(T * 0.045)) * 0;
      const moving = Math.hypot(p.vx, p.vy) > 0.15;
      const lc = Math.cos(hullA), ls = Math.sin(hullA), lit = { x: -0.55 * lc - -0.83 * ls * -1, y: 0 };
      const L0 = { x: -0.55, y: -0.83 }, lx = L0.x * lc + L0.y * ls, ly = -L0.x * ls + L0.y * lc; void lit;
      const o = {
        T, sc: sc * (1 + 0.012 * Math.sin(T * 0.05)), gait: (((p.bhSide || 0) * BH.STRIDE + (p.bhStride || 0)) % 136) / 136 * TAU, moving, brace: !!p.bhBeam || RB.recoil > 0.4, sub: sub > 0.5, lit: { x: lx, y: ly }, tail: RB.tail, jaw: Math.min(1.2, RB.jaw), yaw: RB.yaw,
        look: clamp(wrap(p.turret - hullA), -1, 1), blink: (() => { const ph = T % 260; return ph > 248 ? Math.sin((ph - 248) / 12 * Math.PI) : 0; })(), fire: RB.fire,
        plates: rd || fold ? RB.plates : (u > BH.XF_RING ? 5 : 5), pop: RB.pop, charge: RB.charge, hitFlash: RB.hitFlash, recoil: RB.recoil, alpha: beastA
      };
      if (rd && p.bhSub === 0 && RB.subK < 0.02) o.plates = p.bhPl;
      const recoilShift = RB.recoil * 3.5;
      ctx.save(); ctx.globalAlpha = clamp(beastA, 0, 1);
      ctx.translate(bx - Math.cos(p.turret) * recoilShift, by - Math.sin(p.turret) * recoilShift); ctx.rotate(hullA);
      if (sub > 0.02) { const k = 1 - 0.0 * sub; ctx.scale(k, k); }
      drawBeastBody(ctx, o);
      ctx.restore();
      // sheets of water sliding off the shell right after the breach
      const sheet = !fold && u > 62 && u < 94 ? sst(u, 62, 66) * (1 - sst(u, 78, 94)) : 0;
      if (sheet > 0.02) {
        ctx.save(); ctx.translate(bx, by); ctx.rotate(hullA); ctx.scale(o.sc, o.sc); ctx.beginPath(); ctx.ellipse(-4, 0, 38, 31, 0, 0, TAU); ctx.clip();
        for (let i = 0; i < 12; i++) {
          const a = i * TAU / 12 + 0.3, k2 = clamp01((u - 62) / 30 + Math.sin(i * 3.7) * 0.1), r0 = 8 + 40 * k2, r1 = r0 + 18;
          ctx.strokeStyle = `rgba(190,226,252,${0.5 * sheet * (1 - k2 * 0.5)})`; ctx.lineWidth = 5 + 2 * Math.sin(i * 2.3); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(-4 + Math.cos(a) * r0, Math.sin(a) * r0 * 0.85); ctx.lineTo(-4 + Math.cos(a) * r1, Math.sin(a) * r1 * 0.85); ctx.stroke();
        }
        ctx.fillStyle = `rgba(150,200,240,${0.16 * sheet})`; ctx.fillRect(-60, -50, 120, 100);
        ctx.restore();
      }
      // lantern and stalk, high above the shell
      if (sub < 0.6) { const lp = lanternPos(p); stalkAndLantern(ctx, p, { lp, T, sc: o.sc, charge: RB.charge, fire: RB.fire, alpha: clamp(beastA * (1 - sub * 1.4), 0, 1) }); }
    }
    // ---- submerged: shadow, wake and the glow just under the surface ----
    if (sub > 0.02) {
      const wsp = Math.hypot(p.vx, p.vy);
      ctx.save();
      for (let i = RB.wake.length - 1; i >= 0; i -= 2) { const w = RB.wake[i], k = (RB.wake.length - i) / RB.wake.length; void w; void k; }
      shadowShape(ctx, p.x + 4, p.y + 5, hullA, 1.0, 0.5 * sst(sub, 0, 0.7));
      // paper water over the shadow: a pale sheet with a rippled lip
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(hullA); ctx.globalAlpha = 0.34 * sub;
      ctx.beginPath(); ctx.ellipse(-2, 0, 56, 44, 0, 0, TAU); ctx.fillStyle = 'rgb(96,158,224)'; ctx.fill(); ctx.restore();
      ctx.strokeStyle = `rgba(225,240,255,${0.55 * sub})`; ctx.lineWidth = 1.6;
      for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.ellipse(p.x, p.y, 54 + i * 9 + Math.sin(T * 0.1 + i) * 2, 40 + i * 8, hullA, 0, TAU); ctx.stroke(); }
      // V wake
      const hx = p.x + Math.cos(hullA) * 62, hy = p.y + Math.sin(hullA) * 62, wl = 70 + 70 * clamp01(wsp / 3.4);
      for (const sg of [-1, 1]) {
        const a = hullA + Math.PI + sg * 0.42, ex = hx + Math.cos(a) * wl, ey = hy + Math.sin(a) * wl;
        const gr = ctx.createLinearGradient(hx, hy, ex, ey); gr.addColorStop(0, `rgba(235,246,255,${0.85 * sub})`); gr.addColorStop(1, 'rgba(190,222,248,0)');
        ctx.strokeStyle = gr; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(hx + Math.cos(a + sg * 0.12) * 10, hy + Math.sin(a + sg * 0.12) * 10); ctx.lineTo(ex + Math.cos(a + sg * 0.12) * 10, ey + Math.sin(a + sg * 0.12) * 10); ctx.stroke();
        for (let k = 1; k < 5; k++) { const q = ((k + (T * 0.03) % 1) / 5) * wl, cx2 = hx + Math.cos(a) * q, cy2 = hy + Math.sin(a) * q; ctx.strokeStyle = `rgba(235,246,255,${0.5 * sub * (1 - q / wl)})`; ctx.beginPath(); ctx.arc(cx2, cy2, 5 + q * 0.12, a - 1.2, a + 1.2); ctx.stroke(); }
      }
      ctx.restore();
      // the lantern glow bobbing under the surface, with a rippled paper lip
      const lp = lanternPos(p), bob = Math.sin(T * 0.12) * 2.2, gx = p.x + Math.cos(RB.aimA) * 34, gy = p.y + Math.sin(RB.aimA) * 34 + bob;
      void lp;
      glowBloom(ctx, gx, gy, 36 + 4 * Math.sin(T * 0.2), 0.62 * sst(sub, 0.2, 1), '255,200,100', '255,150,50');
      ctx.strokeStyle = `rgba(255,225,160,${0.55 * sub})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(gx, gy, 16 + 2 * Math.sin(T * 0.2), 12, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(235,246,255,${0.5 * sub})`; ctx.beginPath(); ctx.ellipse(gx, gy, 24 + 3 * Math.sin(T * 0.2 + 1), 18, 0, 0, TAU); ctx.stroke();
    }
    if ((rd || (fold && u > 40)) && p.alive) drawPips(ctx, p, p.x, p.y - 86);
  }

  function drawPips(ctx, p, x, y) {
    const n = BH.PLATES, w = 13, g = 4, tw = n * w + (n - 1) * g;
    ctx.save();
    ctx.fillStyle = 'rgba(8,14,30,0.62)'; R.rr(ctx, x - tw / 2 - 5, y - 4, tw + 10, 16, 6); ctx.fill();
    for (let i = 0; i < n; i++) {
      const px = x - tw / 2 + i * (w + g), on = i < p.bhPl;
      ctx.beginPath(); ctx.moveTo(px + 2, y); ctx.lineTo(px + w - 2, y); ctx.lineTo(px + w, y + 4); ctx.lineTo(px + w - 2, y + 8); ctx.lineTo(px + 2, y + 8); ctx.lineTo(px, y + 4); ctx.closePath();
      if (on) { ctx.fillStyle = '#56a3b3'; ctx.fill(); ctx.strokeStyle = FOAM; } else { ctx.fillStyle = 'rgba(243,232,201,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(159,214,196,0.35)'; }
      ctx.lineWidth = 1.2; ctx.stroke();
    }
    if (p.bhPl < n && p.bhSub === 0) { ctx.strokeStyle = FOAM; ctx.lineWidth = 1.4; ctx.beginPath(); const px = x - tw / 2 + p.bhPl * (w + g) + w / 2; ctx.arc(px, y + 4, 7.5, -Math.PI / 2, -Math.PI / 2 + TAU * (p.bhRegT / BH.REGROW)); ctx.stroke(); }
    if (p.bhSub || p.bhBreath < SW.breath - 1) {
      const k = clamp01(p.bhBreath / SW.breath);
      ctx.fillStyle = 'rgba(8,14,30,0.62)'; R.rr(ctx, x - 28, y + 16, 56, 8, 4); ctx.fill();
      ctx.fillStyle = k * SW.breath < SW.min ? '#ff7a6a' : '#6fb7f0'; R.rr(ctx, x - 27, y + 17, Math.max(2, 54 * k), 6, 3); ctx.fill();
    }
    ctx.restore();
  }

  // fold-away drawn while another form takes over: the beast sinks into a ripple
  function drawLeaving(ctx, p, k) {
    const T = fx.time, a = (1 - k) * (1 - k);
    tissueDisc(ctx, p.x, p.y, 70 + 40 * k, 0.8 * Math.min(1, k * 4), T, 1);
    const L0 = { x: -0.55, y: -0.83 }, c = Math.cos(p.hull), s = Math.sin(p.hull);
    const o = { T, sc: 1 - 0.3 * k, gait: 0, moving: false, brace: false, sub: false, lit: { x: L0.x * c + L0.y * s, y: -L0.x * s + L0.y * c }, tail: 0, jaw: 0, yaw: 0, look: 0, blink: 0, fire: 0, plates: p.bhPl, pop: RB.pop, charge: 0, hitFlash: 0, recoil: 0, alpha: a };
    ctx.save(); ctx.globalAlpha = a; ctx.translate(p.x, p.y + 20 * k); ctx.rotate(p.hull); drawBeastBody(ctx, o); ctx.restore();
  }

  // ---------- floor layer ----------
  function warpLines(ctx, w) {
    const k = w.t / w.life, r = lerp(w.r0, w.r1, 1 - Math.pow(1 - k, 1.7)), a = (1 - k) * 0.8, band = w.band, W = COLS * CELL, H = ROWS * CELL;
    ctx.save(); ctx.lineWidth = 2; ctx.lineJoin = 'round';
    const lines = [];
    for (let gx = Math.max(0, Math.floor((w.x - r - band) / CELL)); gx <= Math.min(COLS, Math.ceil((w.x + r + band) / CELL)); gx++) lines.push([1, gx * CELL]);
    for (let gy = Math.max(0, Math.floor((w.y - r - band) / CELL)); gy <= Math.min(ROWS, Math.ceil((w.y + r + band) / CELL)); gy++) lines.push([0, gy * CELL]);
    for (const [vert, c0] of lines) {
      ctx.beginPath(); let pen = false;
      for (let s = 0; s <= (vert ? H : W); s += 5) {
        const x = vert ? c0 : s, y = vert ? s : c0, dx = x - w.x, dy = y - w.y, d = Math.hypot(dx, dy) || 1, e = (d - r) / band, env = Math.exp(-e * e * 1.4);
        if (env < 0.04) { pen = false; continue; }
        const off = w.amp * env * Math.sin(e * 3.2 - w.t * 0.1) * 1.6, px = x + dx / d * off, py = y + dy / d * off;
        if (pen) ctx.lineTo(px, py); else { ctx.moveTo(px, py); pen = true; }
      }
      ctx.strokeStyle = `rgba(190,238,225,${a * 0.5})`; ctx.stroke();
    }
    ctx.restore();
  }

  function caustics(ctx, b, T) {
    const dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (let d = 20; d < L; d += 17) {
      for (const sg of [-1, 1]) {
        for (let j = 0; j < 3; j++) {
          const lat = 22 + j * 15 + Math.sin(d * 0.07 + T * 0.04 + j) * 4, ph = d * 0.11 + T * 0.07 + j * 2 + sg;
          const cx = b.x0 + ux * (d + Math.sin(ph) * 5) + nx * sg * lat, cy = b.y0 + uy * (d + Math.sin(ph) * 5) + ny * sg * lat;
          const a = (0.34 - j * 0.09) * (0.55 + 0.45 * Math.sin(ph * 1.7)) * Math.min(1, d / 50);
          ctx.strokeStyle = `rgba(190,255,235,${Math.max(0, a)})`; ctx.lineWidth = 1.7 - j * 0.35;
          ctx.beginPath(); ctx.arc(cx, cy, 5 + Math.sin(ph) * 2 + j * 1.5, ph, ph + 2.1); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function drawFloor(ctx, sim) {
    const T = fx.time, p = sim.player;
    for (const w of RB.wet) {
      const k = w.t / w.life, a = (1 - k) * (k < 0.05 ? k / 0.05 : 1), r = w.r * (1 - 0.18 * k);
      ctx.save(); ctx.translate(w.x, w.y);
      ctx.beginPath(); for (let i = 0; i <= 30; i++) { const t = i * TAU / 30, rr = r * (1 + 0.1 * Math.sin(t * 5 + w.seed) + 0.06 * Math.sin(t * 9 + w.seed * 2)); ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr * 0.9); }
      ctx.closePath(); ctx.fillStyle = `rgba(8,34,70,${0.34 * a})`; ctx.fill(); ctx.strokeStyle = `rgba(170,215,245,${0.32 * a})`; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.strokeStyle = `rgba(170,215,245,${0.2 * a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(0, 0, r * 0.6, r * 0.52, 0.3, 0, TAU); ctx.stroke();
      ctx.restore();
    }
    for (const c of RB.cuts) {
      const k = c.t / 700, hot = Math.max(0, 1 - c.t / 260), x = c.cx * CELL, y = c.cy * CELL;
      ctx.fillStyle = `rgba(14,10,10,${0.36 * (1 - k)})`; ctx.fillRect(x + 1, y + 1, CELL - 2, CELL - 2);
      if (hot > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,${Math.round(120 + 90 * hot)},50,${0.85 * hot})`; ctx.lineWidth = 3; ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4); ctx.strokeStyle = `rgba(255,230,160,${0.6 * hot})`; ctx.lineWidth = 1; ctx.strokeRect(x + 4, y + 4, CELL - 8, CELL - 8); ctx.restore(); }
    }
    for (const w of RB.warps) warpLines(ctx, w);
    for (const q of RB.floor) {
      if (q.delay > 0) continue;
      const a = q.life / q.max, k = 1 - a;
      if (q.kind === 'ripple') {
        const e = 1 - Math.pow(1 - k, 2.2), r = q.size * e + 2;
        ctx.strokeStyle = `rgba(${q.col},${Math.min(1, a * 1.5) * 0.9})`; ctx.lineWidth = 1 + q.lw * a; ctx.beginPath(); ctx.ellipse(q.x, q.y, r, r * 0.86, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = `rgba(30,70,130,${0.22 * a})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(q.x, q.y, r * 0.88, r * 0.76, 0, 0, TAU); ctx.stroke();
      } else if (q.kind === 'spray') {
        const e = 1 - Math.pow(1 - k, 2), r = q.size * e;
        ctx.save(); ctx.translate(q.x, q.y); ctx.strokeStyle = `rgba(225,242,255,${a * 0.9})`; ctx.lineCap = 'round';
        for (let i = 0; i < 40; i++) { const t = i * TAU / 40 + Math.sin(i * 7.1) * 0.05, r0 = r * (0.78 + 0.1 * Math.sin(i * 3.3)), r1 = r * (1.02 + 0.08 * Math.sin(i * 5.1)); ctx.lineWidth = 2.4 * a + 0.6; ctx.beginPath(); ctx.moveTo(Math.cos(t) * r0, Math.sin(t) * r0 * 0.9); ctx.lineTo(Math.cos(t) * r1, Math.sin(t) * r1 * 0.9); ctx.stroke(); }
        ctx.restore();
      }
    }
    if (p && p.alive && p.bhBeam) caustics(ctx, p.bhBeam, T);
    for (const f of RB.after) { const k = f.life / f.max; ctx.save(); ctx.strokeStyle = `rgba(255,214,140,${0.12 * k})`; ctx.lineWidth = 30; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(f.x0, f.y0); ctx.lineTo(f.x1, f.y1); ctx.stroke(); ctx.restore(); }
  }

  // ---------- above layer ----------
  function beamPoints(b, d0) {
    const dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, out = [];
    for (const d of [0, 8, 18, 32, 52, 90]) { if (d >= L) break; out.push([b.x0 + ux * d, b.y0 + uy * d - d0 * Math.exp(-d / 22)]); }
    out.push([b.x1, b.y1]);
    return out;
  }
  function strokePts(ctx, pts, w, style) { ctx.strokeStyle = style; ctx.lineWidth = w; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); }

  function drawBeam(ctx, b, k, T, d0) {
    const pts = beamPoints(b, d0), dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
    const fl = 1 + 0.05 * Math.sin(T * 0.9) + 0.03 * Math.sin(T * 2.7);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const g = (c, a0, a1) => { const gr = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1); gr.addColorStop(0, `rgba(${c},${a0 * k})`); gr.addColorStop(1, `rgba(${c},${a1 * k})`); return gr; };
    strokePts(ctx, pts, 78 * fl, g('40,200,190', 0.09, 0.05)); strokePts(ctx, pts, 58 * fl, g('70,225,205', 0.16, 0.11)); strokePts(ctx, pts, 42 * fl, g('120,240,215', 0.26, 0.2));
    strokePts(ctx, pts, 30 * fl, g('255,190,80', 0.5, 0.42)); strokePts(ctx, pts, 20 * fl, g('255,200,100', 0.55, 0.45));
    // slow rotating lens bands: stripes that glide across the width
    for (let j = 0; j < 6; j++) {
      const ph = T * 0.045 + j * TAU / 6, lat = Math.sin(ph) * 11 * fl, a = 0.18 + 0.42 * Math.max(0, Math.cos(ph)), q = pts.map((pt, i) => [pt[0] + nx * lat * Math.min(1, i / 2), pt[1] + ny * lat * Math.min(1, i / 2)]);
      strokePts(ctx, q, 3.4, `rgba(255,222,150,${a * 0.8 * k})`);
    }
    strokePts(ctx, pts, 5.5 * fl, `rgba(255,250,228,${Math.min(1, k * 1.1)})`);
    // pale seafoam edges
    for (const sg of [-1, 1]) strokePts(ctx, pts.map((pt, i) => [pt[0] + nx * sg * 18 * Math.min(1, i / 2), pt[1] + ny * sg * 18 * Math.min(1, i / 2)]), 1.4, `rgba(190,255,235,${0.6 * k})`);
    ctx.restore();
  }

  function drawStun(ctx, t, T) {
    const x = t.x, y = t.y - t.r - 17;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const spiral = (cx, cy, r, ph, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); for (let a = 0; a < 11; a += 0.45) { const q = r * a / 11; ctx.lineTo(cx + Math.cos(a + ph) * q, cy + Math.sin(a + ph) * q * 0.62); } ctx.stroke(); };
    spiral(x, y, 11, T * 0.18, 'rgba(8,14,30,0.7)', 3.4); spiral(x, y, 11, T * 0.18, CREAM, 1.7);
    for (let i = 0; i < 2; i++) { const a = T * 0.1 + i * Math.PI, ox = x + Math.cos(a) * 17, oy = y + 4 + Math.sin(a) * 6; spiral(ox, oy, 5.5, -T * 0.25 + i, 'rgba(8,14,30,0.6)', 2.4); spiral(ox, oy, 5.5, -T * 0.25 + i, FOAM, 1.2); }
    ctx.strokeStyle = 'rgba(243,232,201,0.8)'; ctx.lineWidth = 1.6; const sh = Math.sin(T * 1.7) * 1.4;
    for (const sg of [-1, 1]) { ctx.beginPath(); ctx.arc(t.x + sg * (t.r + 4) + sh, t.y, 5, sg < 0 ? Math.PI * 0.7 : -Math.PI * 0.3, sg < 0 ? Math.PI * 1.3 : Math.PI * 0.3); ctx.stroke(); }
    ctx.restore();
  }

  function drawAbove(ctx, sim) {
    const p = sim.player, T = fx.time;
    // wall cuts: glowing molten edges
    if (sim.bhGlow && sim.bhGlow.length) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const g of sim.bhGlow) {
        const pu = 0.75 + 0.25 * Math.sin(T * 0.6 + g.cx * 1.7 + g.cy), a = g.border ? 0.3 * pu : (0.22 + 0.6 * g.k) * pu;
        ctx.fillStyle = g.border ? `rgba(190,255,235,${a})` : `rgba(255,${Math.round(190 - 90 * g.k)},${Math.round(90 - 50 * g.k)},${a})`;
        R.rr(ctx, g.cx * CELL, g.cy * CELL - 5, CELL, CELL - 1, 4); ctx.fill();
        if (!g.border) { ctx.strokeStyle = `rgba(255,${Math.round(235 - 60 * g.k)},170,${(0.35 + 0.6 * g.k) * pu})`; ctx.lineWidth = 2; R.rr(ctx, g.cx * CELL + 1, g.cy * CELL - 4, CELL - 2, CELL - 3, 4); ctx.stroke(); }
      }
      ctx.restore();
    }
    for (const f of RB.after) { const k = f.life / f.max; drawBeam(ctx, f, k * k * 0.5, T, 8); }
    if (p && p.alive && p.bhBeam) {
      const b = p.bhBeam, fl = 1 + 0.1 * Math.sin(T * 1.3) + 0.06 * Math.sin(T * 3.9);
      drawBeam(ctx, b, Math.min(1, 0.6 + b.t * 0.2), T, LH);
      glowBloom(ctx, b.x1, b.y1, 84 * fl, 0.9, '255,200,110', '255,140,50'); glowBloom(ctx, b.x1, b.y1, 38 * fl, 1, '255,255,235', '255,225,160');
    }
    // charge: motes draw in, the plates along the back light up (in the body), vignette in drawScreen
    // bellow pressure waves
    for (const w of RB.waves) drawWave(ctx, w);
    // wall cracks
    for (const c of RB.cracks) {
      if (sim.grid[c.cy] && sim.grid[c.cy][c.cx] !== 2) continue;
      const x = (c.cx + 0.5) * CELL, y = (c.cy + 0.5) * CELL, a = Math.min(1, c.t / 6) * 0.95;
      ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const [col, w] of [['rgba(8,12,24,0.75)', 3], ['rgba(243,232,201,0.8)', 1.2]]) {
        ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.lineWidth = w; ctx.beginPath();
        for (let i = 0; i < 4; i++) { let ax = 0, ay = 0, ang = c.seed + i * 1.7; ctx.moveTo(0, 0); for (let s = 0; s < 3; s++) { ang += Math.sin(c.seed * 3 + i * 5 + s) * 0.7; ax += Math.cos(ang) * 7; ay += Math.sin(ang) * 7; ctx.lineTo(ax, ay); } }
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const t of sim.tanks) if (t.alive && t.bhStun > 0) drawStun(ctx, t, T);
    drawParts(ctx);
  }

  function drawWave(ctx, w) {
    const k = clamp01(w.t / BL.dur), e = 1 - Math.pow(1 - k, 1.8), fade = 1 - sst(w.t, BL.dur - 4, 52);
    if (fade <= 0.01) return;
    ctx.save(); ctx.translate(w.x, w.y);
    for (let j = 0; j < 4; j++) {
      const r = BL.r * e - j * 20;
      if (r < 6) continue;
      const a = fade * (1 - j * 0.18) * (1 - k * 0.5), lw = (13 - j * 2.2) * (1 - k * 0.45);
      const segs = 7, start = w.seed * (j + 1);
      for (const [col, wd] of [[`rgba(8,20,44,${0.55 * a})`, lw + 5], [`rgba(63,183,176,${0.9 * a})`, lw], [`rgba(235,252,245,${0.95 * a})`, Math.max(1.2, lw * 0.28)]]) {
        ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.lineCap = 'round'; ctx.beginPath();
        for (let s = 0; s < segs; s++) { const a0 = start + s * TAU / segs + 0.07, a1 = a0 + TAU / segs * (0.72 + 0.12 * Math.sin(s * 2.7 + j)); ctx.moveTo(Math.cos(a0) * r, Math.sin(a0) * r * 0.9); ctx.arc(0, 0, r, a0, a1); }
        ctx.save(); ctx.scale(1, 0.9); ctx.stroke(); ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawParts(ctx) {
    const T = fx.time;
    for (const q of RB.parts) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max), z = q.z || 0;
      switch (q.kind) {
        case 'shard':
          ctx.fillStyle = 'rgba(8,14,30,0.22)'; ctx.beginPath(); ctx.arc(q.x + 1, q.y + 3, q.size * 0.35, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.8); ctx.translate(q.x, q.y - z); ctx.rotate(q.rot); ctx.fillStyle = q.color;
          ctx.beginPath(); ctx.moveTo(-q.size * 0.5, -q.size * 0.38); ctx.lineTo(q.size * 0.85, 0); ctx.lineTo(-q.size * 0.3, q.size * 0.5); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.restore(); break;
        case 'drop':
          ctx.fillStyle = 'rgba(8,14,30,0.18)'; ctx.beginPath(); ctx.arc(q.x + 1, q.y + 2, q.size * 0.6, 0, TAU); ctx.fill();
          ctx.globalAlpha = Math.min(1, a * 2); ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(q.x, q.y - z, q.size, 0, TAU); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(q.x - q.size * 0.3, q.y - z - q.size * 0.3, q.size * 0.35, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; break;
        case 'plate': {
          ctx.fillStyle = 'rgba(8,14,30,0.3)'; ctx.beginPath(); ctx.ellipse(q.x + 2, q.y + 4, q.size * 0.6, q.size * 0.35, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y - z); ctx.rotate(q.rot); ctx.scale(1, 0.6 + 0.4 * Math.abs(Math.sin(q.rot * 1.3)));
          ctx.fillStyle = '#56a3b3'; ctx.strokeStyle = FOAM; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(q.size * 0.7, 0); ctx.lineTo(q.size * 0.3, -q.size * 0.55); ctx.lineTo(-q.size * 0.6, -q.size * 0.5); ctx.lineTo(-q.size * 0.4, 0); ctx.lineTo(-q.size * 0.6, q.size * 0.5); ctx.lineTo(q.size * 0.3, q.size * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.strokeStyle = 'rgba(8,24,40,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(q.size * 0.1, -q.size * 0.4); ctx.lineTo(-q.size * 0.1, -q.size * 0.05); ctx.lineTo(q.size * 0.15, q.size * 0.2); ctx.stroke(); ctx.restore(); break;
        }
        case 'star':
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y - z); ctx.rotate(q.rot); ctx.fillStyle = '#fff4d6'; ctx.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? q.size * 0.4 : q.size; ctx.lineTo(Math.cos(i * TAU / 8) * r, Math.sin(i * TAU / 8) * r); } ctx.closePath(); ctx.fill(); ctx.restore(); break;
        case 'press': {
          const k = 1 - a, e = 1 - Math.pow(1 - k, 2.2), r = q.size * e + 4;
          for (const [col, wd] of [[`rgba(8,20,44,${0.5 * a})`, q.lw * a + 5], [`rgba(63,183,176,${0.85 * a})`, q.lw * a + 1.5], [`rgba(235,252,245,${0.9 * a})`, 1.5 + q.lw * a * 0.2]]) { ctx.strokeStyle = col; ctx.lineWidth = wd; ctx.beginPath(); ctx.ellipse(q.x, q.y, r, r * 0.9, 0, 0, TAU); ctx.stroke(); }
          break;
        }
        case 'slurp': {
          const k = 1 - a, r = q.out ? q.size * (0.3 + 0.7 * k) : q.size * (1 - 0.85 * k);
          ctx.strokeStyle = `rgba(225,242,255,${a * 0.9})`; ctx.lineWidth = 2 + 3 * a; ctx.beginPath(); ctx.ellipse(q.x, q.y, r, r * 0.85, 0, 0, TAU); ctx.stroke();
          ctx.strokeStyle = `rgba(30,70,130,${a * 0.4})`; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(q.x, q.y, r * 0.8, r * 0.68, 0, 0, TAU); ctx.stroke(); break;
        }
        default: break;
      }
    }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const q of RB.parts) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      switch (q.kind) {
        case 'mote': ctx.fillStyle = `rgba(${q.col},${Math.min(1, a * 1.6) * 0.9})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (0.5 + 0.7 * a), 0, TAU); ctx.fill(); break;
        case 'spark': ctx.strokeStyle = `rgba(${q.col},${Math.min(1, a * 1.5)})`; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 2.2, q.y - q.vy * 2.2); ctx.stroke(); break;
        case 'bloom': { const k = 1 - a, r = q.size * (0.35 + 0.65 * Math.min(1, k * 2.2)); glowBloom(ctx, q.x, q.y, r, Math.min(1, a * 1.5), q.col, '255,140,50'); break; }
        default: break;
      }
    }
    ctx.restore();
    for (const q of RB.parts) {
      if (q.kind !== 'steam' || q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max), k = 1 - a;
      ctx.fillStyle = `rgba(235,245,252,${0.3 * a * Math.min(1, k * 6)})`; ctx.beginPath(); ctx.arc(q.x, q.y - (q.z || 0), q.size * (0.6 + k), 0, TAU); ctx.fill();
    }
  }

  // ---------- screen layer ----------
  function drawScreen(ctx, sim) {
    const p = sim.player, W = COLS * CELL, H = ROWS * CELL;
    ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, H); ctx.clip();
    if (p && p.alive && p.bhChg > 0) {
      const k = p.bhChg / LC.charge, g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.35, W / 2, HUD + H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(6,14,30,0)'); g.addColorStop(1, `rgba(6,14,30,${0.5 * k})`); ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H);
    }
    if (p && p.bhBeam) { const g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.4, W / 2, HUD + H / 2, H); g.addColorStop(0, 'rgba(60,30,0,0)'); g.addColorStop(1, 'rgba(60,30,0,0.2)'); ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H); }
    if (p && p.alive && owns(p) && p.form === 'behemoth' && p.bhT > 0 && p.bhT < BH.XF_RING) {
      const k = sst(p.bhT, 10, 58), g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.3, W / 2, HUD + H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(10,30,70,0)'); g.addColorStop(1, `rgba(10,30,70,${0.38 * k})`); ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H);
    }
    if (RB.flash > 0.02) { ctx.fillStyle = `rgba(255,236,190,${Math.min(0.8, RB.flash)})`; ctx.fillRect(0, HUD, W, H); }
    ctx.restore();
  }

  // ---------- reticle ----------
  function reticle(ctx, p, mx, my) {
    if (!owns(p) || !ready(p)) return false;
    const T = fx.time, x = mx, y = my - HUD, ch = p.bhChg > 0 ? p.bhChg / LC.charge : 0, cd = p.bhCdBeam > 0 ? p.bhCdBeam / LC.cd : 0, low = p.bhEn < LC.min, sub = p.bhSub > 0, bc = p.bhCdBel > 0 ? 1 - p.bhCdBel / BL.cd : 1;
    ctx.save(); ctx.translate(0, HUD);
    ctx.setLineDash([3, 9]); ctx.strokeStyle = 'rgba(255,217,138,0.3)'; ctx.lineWidth = 1.5; const lp = lanternPos(p); ctx.beginPath(); ctx.moveTo(lp[0], lp[1]); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3;
    if (sub) {
      ctx.strokeStyle = 'rgba(10,30,60,0.5)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(x, y, 19, 14, 0, 0, TAU); ctx.stroke(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(190,225,252,0.9)'; ctx.lineWidth = 1.6; for (let i = 0; i < 3; i++) { const k = ((T * 0.02 + i / 3) % 1); ctx.globalAlpha = 1 - k; ctx.beginPath(); ctx.ellipse(x, y, 4 + 18 * k, 3 + 13 * k, 0, 0, TAU); ctx.stroke(); } ctx.globalAlpha = 1;
      ctx.restore(); return true;
    }
    ctx.strokeStyle = 'rgba(10,20,40,0.55)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 24, 0, TAU); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = low ? 'rgba(255,106,106,0.7)' : 'rgba(255,217,138,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 24, 0, TAU); ctx.stroke();
    if (bc < 1) { ctx.strokeStyle = 'rgba(63,183,176,0.9)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, 29, -Math.PI / 2, -Math.PI / 2 + TAU * bc); ctx.stroke(); }
    if (ch > 0 || p.bhBeam) {
      const f = p.bhBeam ? 1 : ch;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = p.bhBeam ? `rgba(255,248,220,${0.7 + 0.3 * Math.sin(T * 0.8)})` : 'rgba(255,190,80,0.95)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke(); ctx.restore();
    } else if (cd > 0) { ctx.strokeStyle = 'rgba(63,183,176,0.9)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - cd)); ctx.stroke(); }
    // a little lighthouse lens: six petals around an amber dot
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.01);
    ctx.fillStyle = low ? '#ff8a8a' : '#fff4d6';
    for (let i = 0; i < 6; i++) { ctx.rotate(TAU / 6); ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(10, -3.6); ctx.lineTo(10, 3.6); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.stroke();
    ctx.fillStyle = low ? '#ff8a8a' : AMBER; ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
    ctx.restore();
    return true;
  }

  // ---------- HUD ----------
  const INKC = '#12455a';
  function icon(ctx, name, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (name) {
      case 'behemoth': tabIcon(ctx, c); break;
      case 'beam': ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(11, -8); ctx.lineTo(11, 8); ctx.closePath(); ctx.fill(); ctx.globalAlpha /= 0.35; ctx.beginPath(); ctx.arc(-6, 0, 3.6, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(11, 0); ctx.stroke(); break;
      case 'dive': ctx.beginPath(); ctx.ellipse(0, 4, 9, 4, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 2); ctx.moveTo(-4, -2); ctx.lineTo(0, 3); ctx.lineTo(4, -2); ctx.stroke(); break;
      case 'surface': ctx.beginPath(); ctx.ellipse(0, 6, 9, 3.5, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(0, -8); ctx.moveTo(-4.5, -4); ctx.lineTo(0, -9); ctx.lineTo(4.5, -4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(-5, -5); ctx.moveTo(8, -2); ctx.lineTo(5, -5); ctx.stroke(); break;
      case 'bellow': ctx.beginPath(); ctx.arc(-8, 0, 2.6, 0, TAU); ctx.fill(); for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(-8, 0, i * 6.2, -0.8, 0.8); ctx.stroke(); } break;
      default: return false;
    }
    return true;
  }
  function tabIcon(ctx, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(-8, 7); ctx.quadraticCurveTo(-9, -6, 1, -6); ctx.stroke();
    ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + 0.4; ctx.lineTo(4 + Math.cos(a) * 5.5, -4 + Math.sin(a) * 5.5); } ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.arc(4, -4, 1.8, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-10, 9); ctx.lineTo(-2, 9); ctx.stroke();
  }

  const slots = (p) => {
    const rd = ready(p), under = p.bhSub > 0, land = rd && !under;
    return [
      { key: 'CLICK', name: 'LANTERN', icon: 'beam', on: land, cost: LC.min, ok: p.bhEn >= LC.min, cd: p.bhBeam ? 0 : p.bhCdBeam / LC.cd, active: !!p.bhBeam || p.bhChg > 0 },
      { key: 'SPACE', name: under ? 'BREACH' : 'DIVE', icon: under ? 'surface' : 'dive', on: rd, ok: under ? p.bhSub === 2 : p.bhBreath >= SW.min, cd: under ? 0 : p.bhCdDive / SW.redive, active: under, activeColor: '#3aa7d8' },
      { key: 'R-CLICK', name: 'BELLOW', icon: 'bellow', on: land, cd: p.bhCdBel / BL.cd }
    ];
  };

  // three gauges in the top bar: shell plates, beam energy, breath
  function gauges(ctx, p) {
    if (!owns(p)) return;
    const x = 812, gx = x + 38, gw = 96;
    R.text(ctx, 'SHELL', x, 17, { size: 8.5, color: 'rgba(243,232,201,0.6)' });
    for (let i = 0; i < BH.PLATES; i++) {
      const px = gx + i * 19.5, on = i < p.bhPl;
      ctx.beginPath(); ctx.moveTo(px + 2.5, 9); ctx.lineTo(px + 15, 9); ctx.lineTo(px + 18, 14); ctx.lineTo(px + 15, 19); ctx.lineTo(px + 2.5, 19); ctx.lineTo(px - 0.5, 14); ctx.closePath();
      if (on) { ctx.fillStyle = '#56a3b3'; ctx.fill(); ctx.strokeStyle = FOAM; } else { ctx.fillStyle = 'rgba(243,232,201,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(159,214,196,0.35)'; }
      ctx.lineWidth = 1.3; ctx.stroke();
      if (on) { ctx.strokeStyle = 'rgba(8,24,40,0.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px + 2, 14); ctx.lineTo(px + 15.5, 14); ctx.stroke(); }
    }
    if (ready(p) && p.bhPl < BH.PLATES) { ctx.strokeStyle = FOAM; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(gx + p.bhPl * 19.5 + 8.5, 14, 8.2, -Math.PI / 2, -Math.PI / 2 + TAU * (p.bhRegT / BH.REGROW)); ctx.stroke(); }
    const bar = (label, y, k, c0, c1, minK) => {
      R.text(ctx, label, x, y + 8, { size: 8.5, color: 'rgba(243,232,201,0.6)' });
      ctx.fillStyle = 'rgba(243,232,201,0.14)'; R.rr(ctx, gx, y, gw, 9, 4); ctx.fill();
      const g = ctx.createLinearGradient(gx, 0, gx + gw, 0); g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = minK != null && k < minK ? '#ff6a5a' : g; R.rr(ctx, gx, y, Math.max(3, gw * k), 9, 4); ctx.fill();
      ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 1; R.rr(ctx, gx, y, gw, 9, 4); ctx.stroke();
      if (minK != null) { ctx.strokeStyle = 'rgba(243,232,201,0.4)'; ctx.beginPath(); ctx.moveTo(gx + gw * minK, y); ctx.lineTo(gx + gw * minK, y + 9); ctx.stroke(); }
    };
    bar('BEAM', 22, clamp01(p.bhEn / LU.EN_MAX), '#c2701a', '#fff0b8', LC.min / LU.EN_MAX);
    bar('BREATH', 33, clamp01(p.bhBreath / SW.breath), '#2b6fb8', '#bfe3ff', SW.min / SW.breath);
    if (RB.warn > 0 && RB.warn % 8 < 4) { ctx.strokeStyle = 'rgba(255,106,90,0.9)'; ctx.lineWidth = 1.5; R.rr(ctx, x - 4, 5, 148, 40, 6); ctx.stroke(); }
  }

  function howtoArt(ctx) {
    const L0 = { x: -0.55, y: -0.83 }, c = Math.cos(-0.25), s = Math.sin(-0.25);
    const o = { T: fx.time, sc: 0.62, gait: 0.6, moving: true, brace: false, sub: false, lit: { x: L0.x * c + L0.y * s, y: -L0.x * s + L0.y * c }, tail: 0, jaw: 0, yaw: 0, look: 0, blink: 0, fire: 0, plates: 5, pop: [0, 0, 0, 0, 0], charge: 0, hitFlash: 0, recoil: 0, alpha: 1 };
    ctx.save(); ctx.rotate(-0.25); drawBeastBody(ctx, o); ctx.restore();
    const saved = RB.spin; drawLantern(ctx, 24, -30, { T: fx.time, sc: 1, charge: 0, fire: 0, alpha: 1 }); RB.spin = saved;
  }

  RY.RenderBehemoth = { reset, consume, update, owns, drawPlayer, drawLeaving, drawFloor, drawAbove, drawScreen, reticle, gauges, slots, icon, tabIcon, howtoArt, noMarks: (t) => !!t && t.team === 'p' && t.bhT > 0, state: RB };
  void pick; void INKC; void DC;
})();
