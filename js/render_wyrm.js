(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const WY = RY.WY, BR = WY.BURROW, SP = WY.SPIT, WH = WY.WHIP, HO = WY.HOLE, R = RY.Render, fx = R.fx;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sst = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
  const lerpAng = (a, b, k) => a + wrap(b - a) * k;

  const J = { dark: [14, 92, 72], mid: [36, 168, 128], light: [112, 232, 184], coral: [242, 107, 58], cream: [243, 232, 201] };
  const BRASS = '#e6b53c', BRASS_L = '#ffe08a', BRASS_D = '#8a6410', EMB = '#ff8a2a', EMB_L = '#ffd27a', EMB_D = '#c2380f', JADE_S = '#0e4a3a';
  const mixRGB = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const rgb = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
  const shade = (b, tint) => {
    const base = b < 0.5 ? mixRGB(J.dark, J.mid, b * 2) : mixRGB(J.mid, J.light, (b - 0.5) * 2);
    return rgb(tint > 0 ? mixRGB(base, b < 0.5 ? J.coral : mixRGB(J.coral, J.cream, 0.5), tint) : base);
  };
  const LIGHT = [-0.55, -0.83];

  const RW = { parts: [], decals: [], cons: [], whipTail: null, prevWhip: null, warn: 0, flare: 0, ridgeT: 0, pose: null };
  function reset() { RW.parts.length = 0; RW.decals.length = 0; RW.cons.length = 0; RW.whipTail = null; RW.prevWhip = null; RW.warn = 0; RW.flare = 0; RW.ridgeT = 0; }

  const add = (o) => { if (RW.parts.length < 900) RW.parts.push(o); };
  const owns = (p) => !!p && (p.form === 'wyrm' || p.wxT > 0);
  const ready = (p) => p.form === 'wyrm' && p.wxT >= WY.XF_DUR;
  const decal = (d) => { RW.decals.push(d); if (RW.decals.length > 40) RW.decals.shift(); };

  // ---------- particles ----------
  function fxEmbers(x, y, n, speed, delay, z) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.2, 1) * speed;
      fx.parts.push({ kind: 'ember', x, y, z: (z || 0) + rnd(0, 6), vz: rnd(2, 7), g: 0.2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(36, 84), max: 84, size: rnd(1.3, 3), color: pick(['#ffe08a', '#ffb347', '#ff7a3a']), drag: 0.97, delay: delay || 0 });
    }
  }
  function fxRing(x, y, size, col, life, delay) { fx.parts.push({ kind: 'shock', x, y, size, col, life, max: life, delay: delay || 0 }); }
  function fxBloom(x, y, size, life, delay) { fx.parts.push({ kind: 'bloom', x, y, size, life, max: life, delay: delay || 0 }); }
  function fxDust(x, y, n, speed) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; fx.parts.push({ kind: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(22, 40), max: 40, size: rnd(5, 9), drag: 0.93 }); }
  }
  function fxPaper(x, y, n, speed, colors, delay) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.3, 1) * speed;
      fx.parts.push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(30, 62), max: 62, size: rnd(3, 7), rot: Math.random() * TAU, vr: rnd(-0.35, 0.35), color: pick(colors), drag: 0.93, delay: delay || 0 });
    }
  }
  function curls(x, y, n, speed, delay) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.4, 1) * speed;
      add({ kind: 'curl', x, y, z: rnd(0, 8), vz: rnd(1.5, 5), g: 0.14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(46, 90), max: 90, size: rnd(6, 11), rot: Math.random() * TAU, vr: rnd(-0.18, 0.18), color: pick(['#5fe0b0', '#2fb88a', '#f3e8c9', '#e6b53c']), drag: 0.96, delay: delay || 0 });
    }
  }
  function plates(x, y, n, speed, ang) {
    for (let i = 0; i < n; i++) {
      const a = ang != null ? ang + rnd(-0.9, 0.9) : Math.random() * TAU, v = rnd(0.4, 1) * speed;
      add({ kind: 'plate', x, y, z: rnd(2, 10), vz: rnd(3, 7), g: 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(60, 100), max: 100, size: rnd(7, 11), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), drag: 0.97 });
    }
  }
  const JADES = ['#2fb88a', '#5fe0b0', '#1f8f6a', '#e6b53c', '#f3e8c9'];

  function consume(e) {
    switch (e.type) {
      case 'wyrmXf':
        if (e.dir > 0) { fxPaper(e.x, e.y, 10, 2.6, JADES); fxEmbers(e.x, e.y, 6, 2, 0); RW.flare = 0.5; }
        else { fxRing(e.x, e.y, 70, '95,224,176', 18); fxPaper(e.x, e.y, 22, 4.4, JADES); curls(e.x, e.y, 8, 3.2); fx.shake = Math.max(fx.shake, 4); }
        break;
      case 'wyrmMorph':
        fxRing(e.x, e.y, 76, e.to === 'wyrm' ? '255,160,70' : '95,224,176', 18); fxPaper(e.x, e.y, 18, 4, JADES); curls(e.x, e.y, 8, 3.4); RW.flare = 0.7; fx.shake = Math.max(fx.shake, 4);
        break;
      case 'wyrmRing': {
        const r = e.radius;
        fxRing(e.x, e.y, r * 1.05, '255,170,90', 32); fxRing(e.x, e.y, r * 0.72, '95,224,176', 26, 3); fxRing(e.x, e.y, r * 1.28, '243,232,201', 22, 6); fxRing(e.x, e.y, r * 0.4, '255,225,150', 18, 1);
        fxBloom(e.x, e.y, 120, 16); fxDust(e.x, e.y, 22, 5);
        fxPaper(e.x, e.y, 60, 8, JADES); curls(e.x, e.y, 26, 6.5); plates(e.x, e.y, 10, 6);
        fxEmbers(e.x, e.y, 40, 6, 0);
        decal({ kind: 'ripple', x: e.x, y: e.y, r: r * 0.9, life: 600, max: 600, seed: Math.random() * 100 });
        fx.shake = Math.max(fx.shake, 16); fx.flash = Math.max(fx.flash, 0.45); RW.flare = 1.4;
        break;
      }
      case 'wyrmCollapse':
        for (const s of e.segs) { plates(s.x, s.y, 2, 3.5); curls(s.x, s.y, 1, 2.5); }
        plates(e.x, e.y, 6, 5); fxRing(e.x, e.y, 90, '255,200,120', 22); fxRing(e.x, e.y, 56, '95,224,176', 18, 3); fxBloom(e.x, e.y, 110, 14); fxDust(e.x, e.y, 14, 3);
        fx.shake = Math.max(fx.shake, 12); fx.flash = Math.max(fx.flash, 0.4);
        break;
      case 'wyrmSeg':
        if (e.kind === 'lost') {
          add({ kind: 'plate', x: e.x, y: e.y, z: 4, vz: 6.5, g: 0.34, vx: Math.cos(e.ang + 1.57 * (Math.random() < 0.5 ? 1 : -1)) * rnd(2, 3.4), vy: Math.sin(e.ang + 1.2) * rnd(2, 3.4), life: 90, max: 90, size: 13, rot: e.ang, vr: rnd(-0.34, 0.34), drag: 0.975, big: true });
          fxEmbers(e.x, e.y, 10, 3.4, 0); curls(e.x, e.y, 3, 2.6); fxRing(e.x, e.y, 34, '255,160,70', 12);
          fx.shake = Math.max(fx.shake, 6); RW.flare = Math.max(RW.flare, 0.5);
        } else { fxEmbers(e.x, e.y, 8, 2, 0); fxRing(e.x, e.y, 26, '95,224,176', 12); add({ kind: 'pop', x: e.x, y: e.y, life: 14, max: 14 }); }
        break;
      case 'wyrmConstrict': {
        const seed = Math.random() * 1000, lines = [];
        for (let i = 0; i < 16; i++) lines.push([Math.random(), Math.random(), Math.random(), Math.random()]);
        RW.cons.push({ poly: e.poly, cx: e.x, cy: e.y, t: 0, dur: 46, seed, lines, area: e.area });
        if (RW.cons.length > 4) RW.cons.shift();
        const step = Math.max(1, Math.floor(e.poly.length / 22));
        for (let i = 0; i < e.poly.length; i += step) {
          const q = e.poly[i];
          fx.parts.push({ kind: 'ember', x: q[0], y: q[1], z: 4, vz: 1.6, g: 0.05, vx: (e.x - q[0]) * 0.045, vy: (e.y - q[1]) * 0.045, life: 34, max: 34, size: rnd(2, 3.4), color: pick(['#ffe08a', '#ffb347', '#ff7a3a']), drag: 0.96 });
        }
        fxRing(e.x, e.y, Math.sqrt(e.area / Math.PI) * 1.3 + 20, '255,170,90', 22, 8);
        fxPaper(e.x, e.y, 26, 4.2, ['#f3e8c9', '#d9c9a0', '#5fe0b0'], 14); curls(e.x, e.y, 8, 2.6, 14); fxDust(e.x, e.y, 8, 2);
        fx.shake = Math.max(fx.shake, 12); fx.flash = Math.max(fx.flash, 0.3); RW.flare = 1.2;
        break;
      }
      case 'wyrmDive':
        fxDust(e.x, e.y, 12, 2.6); fxRing(e.x, e.y, 56, '210,200,170', 16); fxPaper(e.x, e.y, 12, 3.6, ['#f3e8c9', '#cdbf96', '#e6b53c']); fxEmbers(e.x, e.y, 8, 2.4, 0);
        fx.shake = Math.max(fx.shake, 5);
        break;
      case 'wyrmErupt': {
        const r = e.radius;
        decal({ kind: 'crater', x: e.x, y: e.y, r: r * 0.92, life: 900, max: 900, seed: Math.random() * 1000, petals: 9 + ((Math.random() * 4) | 0) });
        fxRing(e.x, e.y, r * 1.5, '243,232,201', 22); fxRing(e.x, e.y, r * 1.0, '255,160,70', 20, 2); fxBloom(e.x, e.y, r * 1.8, 14);
        fxDust(e.x, e.y, 24, 4.6); fxPaper(e.x, e.y, 36, 8.5, ['#f3e8c9', '#cdbf96', '#e6b53c', '#2fb88a']); curls(e.x, e.y, 12, 5.6); plates(e.x, e.y, 5, 5);
        fxEmbers(e.x, e.y, 36, 7, 0);
        fx.shake = Math.max(fx.shake, 14); fx.flash = Math.max(fx.flash, 0.22);
        break;
      }
      case 'wyrmSpit':
        fxEmbers(e.x, e.y, 10, 3.4, 0, 6); fxBloom(e.x, e.y, 46, 8); RW.flare = Math.max(RW.flare, 0.3);
        break;
      case 'wyrmSpitLand':
        fxBloom(e.x, e.y, 110, 16); fxRing(e.x, e.y, e.radius * 1.3, '255,170,60', 20); fxRing(e.x, e.y, e.radius * 0.8, '255,225,140', 16, 2);
        fxEmbers(e.x, e.y, 26, 5, 0); curls(e.x, e.y, 6, 3); fxDust(e.x, e.y, 6, 2.4);
        decal({ kind: 'scorch', x: e.x, y: e.y, r: e.radius * 0.95, life: 700, max: 700, seed: Math.random() * 100 });
        fx.shake = Math.max(fx.shake, 5);
        break;
      case 'wyrmPoolOut': fxEmbers(e.x, e.y, 6, 1.4, 0); break;
      case 'wyrmWhip': fx.shake = Math.max(fx.shake, 5); RW.flare = Math.max(RW.flare, 0.6); break;
      case 'wyrmWhipHit': fxPaper(e.x, e.y, 10, 4.5, JADES); fxEmbers(e.x, e.y, 6, 3, 0); fxRing(e.x, e.y, 36, '255,224,150', 12); fx.shake = Math.max(fx.shake, 4); break;
      case 'wyrmFling': fxDust(e.x, e.y, 5, 2); fxPaper(e.x, e.y, 6, 3, JADES); break;
      case 'wyrmCrush':
        fxPaper(e.x, e.y, 18, 6, ['#2fb88a', '#5fe0b0', '#f3e8c9', '#e6b53c']); fxRing(e.x, e.y, 46, '255,190,100', 16); fxEmbers(e.x, e.y, 8, 3.5, 0); fx.shake = Math.max(fx.shake, 6);
        break;
      case 'wyrmGrind': fxEmbers(e.x, e.y, 10, 4, 0); fxPaper(e.x, e.y, 8, 4, JADES); fx.shake = Math.max(fx.shake, 6); break;
      case 'wyrmBurn': fxEmbers(e.x, e.y, 18, 4, 0); fxBloom(e.x, e.y, 60, 12); fxRing(e.x, e.y, 40, '255,150,60', 14); break;
      case 'wyrmBurnShell': fxEmbers(e.x, e.y, 5, 2.2, 0); break;
      case 'wyrmHole': fxRing(e.x, e.y, e.radius, '200,180,255', 24); fxRing(e.x, e.y, e.radius * 0.5, '243,232,201', 18, 4); fxDust(e.x, e.y, 10, 3); fx.shake = Math.max(fx.shake, 4); break;
      case 'wyrmSwallow': fxPaper(e.x, e.y, e.small ? 4 : 14, 3.2, ['#f3e8c9', '#a8cc3c', '#2a2f3d', '#f26b3a']); fxRing(e.x, e.y, e.small ? 14 : 36, '210,190,255', 12); if (!e.small) fx.shake = Math.max(fx.shake, 5); break;
      case 'wyrmHoleClose':
        decal({ kind: 'patch', x: e.x, y: e.y, r: 34, life: 900, max: 900, seed: Math.random() * 100 });
        fxDust(e.x, e.y, 14, 3.4); fxRing(e.x, e.y, 60, '243,232,201', 18); fxPaper(e.x, e.y, 14, 4, ['#f3e8c9', '#cdbf96']); fx.shake = Math.max(fx.shake, 6);
        break;
      case 'wyrmDeny': RW.warn = 26; break;
      case 'wyrmFoldDone': fxRing(e.x, e.y, 40, '95,224,176', 14); break;
      default: break;
    }
  }

  function update(sim) {
    const T = fx.time, p = sim && sim.player;
    if (RW.flare > 0) RW.flare *= 0.94; if (RW.flare < 0.01) RW.flare = 0;
    if (RW.warn > 0) RW.warn--;
    for (const d of RW.decals) d.life--;
    RW.decals = RW.decals.filter((d) => d.life > 0);
    for (const c of RW.cons) c.t++;
    RW.cons = RW.cons.filter((c) => c.t < c.dur);
    if (RW.whipTail && ++RW.whipTail.t > 14) RW.whipTail = null;
    if (p && p.alive) {
      if (RW.prevWhip && !p.whip) RW.whipTail = { x: p.x, y: p.y, a0: RW.prevWhip.a0, t: 0 };
      RW.prevWhip = p.whip ? { a0: p.whip.a0 } : null;
    }
    if (sim) {
      if (p && p.alive && p.bur) {
        fx.shake = Math.max(fx.shake, 0.9);
        if (T % 3 === 0) fx.parts.push({ kind: 'smoke', x: p.x + rnd(-8, 8), y: p.y + rnd(-8, 8), vx: rnd(-0.4, 0.4), vy: rnd(-0.5, 0.1), life: 24, max: 24, size: rnd(4, 7), drag: 0.95 });
        if (T % 2 === 0) fx.parts.push({ kind: 'ember', x: p.x + rnd(-9, 9), y: p.y + rnd(-9, 9), z: 2, vz: rnd(1.5, 3.5), g: 0.12, vx: rnd(-0.4, 0.4), vy: rnd(-0.4, 0.4), life: rnd(20, 40), max: 40, size: rnd(1.4, 2.6), color: pick(['#ffe08a', '#ffb347', '#ff7a3a']), drag: 0.96 });
        if (T % 9 === 0) fxRing(p.x, p.y, 38, '230,200,150', 16);
        if (T % 4 === 0 && p.segs.length) { const s = p.segs[(Math.random() * p.segs.length) | 0]; fx.parts.push({ kind: 'smoke', x: s.x, y: s.y, vx: rnd(-0.3, 0.3), vy: rnd(-0.4, 0), life: 20, max: 20, size: rnd(3, 5), drag: 0.95 }); }
      }
      for (const g of sim.globs || []) if (T % 2 === 0) fx.parts.push({ kind: 'ember', x: g.x, y: g.y, z: g.z, vz: 0, g: 0, vx: rnd(-0.3, 0.3), vy: rnd(-0.3, 0.3), life: 18, max: 18, size: rnd(1.6, 3), color: pick(['#ffe08a', '#ffb347']), drag: 0.95 });
      for (const o of sim.pools || []) {
        if (T % 2 === 0) {
          const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * SP.r * 0.85;
          add({ kind: 'curl', x: o.x + Math.cos(a) * rr, y: o.y + Math.sin(a) * rr, z: 4, vz: rnd(0.7, 1.5), g: 0, vx: rnd(-0.12, 0.12), vy: rnd(-0.12, 0.12), life: rnd(34, 56), max: 56, size: rnd(4, 7), rot: Math.random() * TAU, vr: rnd(-0.12, 0.12), color: pick(['#ffb347', '#ff8a2a', '#ffd27a']), drag: 0.99, hot: true });
        }
        if (T % 3 === 0) fx.parts.push({ kind: 'ember', x: o.x + rnd(-SP.r, SP.r) * 0.7, y: o.y + rnd(-SP.r, SP.r) * 0.7, z: 6, vz: rnd(1.5, 3.4), g: 0.05, vx: 0, vy: 0, life: rnd(30, 56), max: 56, size: rnd(1.2, 2.4), color: pick(['#ffe08a', '#ffb347', '#ff7a3a']), drag: 1 });
      }
      for (const h of sim.holes || []) {
        for (let i = 0; i < 2; i++) {
          const a = Math.random() * TAU, rr = rnd(0.55, 1) * HO.r;
          add({ kind: 'scrap', x: h.x + Math.cos(a) * rr, y: h.y + Math.sin(a) * rr, hx: h.x, hy: h.y, a, rr, life: rnd(30, 52), max: 52, size: rnd(2.5, 5), rot: Math.random() * TAU, color: pick(['#f3e8c9', '#cdbf96', '#a8cc3c', '#9fb8e8', '#f26b3a']) });
        }
      }
      for (const t of sim.tanks) if (t.alive && t.emberT > 0 && T % 2 === 0) fx.parts.push({ kind: 'ember', x: t.x + rnd(-t.r, t.r) * 0.8, y: t.y + rnd(-t.r, t.r) * 0.8, z: 8, vz: rnd(1.4, 3), g: 0.05, vx: 0, vy: 0, life: rnd(22, 40), max: 40, size: rnd(1.3, 2.6), color: pick(['#ffe08a', '#ffb347', '#ff7a3a']), drag: 1 });
      if (p && p.alive && ready(p) && !p.bur) {
        const idle = 1 - clamp01(Math.hypot(p.vx, p.vy) / 2);
        if (T % 14 === 0 && p.segs.length) { const s = p.segs[(Math.random() * p.segs.length) | 0]; fx.parts.push({ kind: 'ember', x: s.x, y: s.y, z: 4, vz: rnd(1, 2.4), g: 0.04, vx: rnd(-0.2, 0.2), vy: rnd(-0.2, 0.2), life: rnd(26, 44), max: 44, size: rnd(1.2, 2.2) * (0.6 + 0.4 * idle), color: '#ffb347', drag: 1 }); }
      }
    }
    for (const q of RW.parts) {
      if (q.delay > 0) { q.delay--; continue; }
      if (q.kind === 'scrap') {
        q.a += 0.07 + 0.06 * (1 - q.rr / HO.r); q.rr *= 0.955;
        q.x = q.hx + Math.cos(q.a) * q.rr; q.y = q.hy + Math.sin(q.a) * q.rr; q.rot += 0.2;
        if (q.rr < 8) q.life = 0;
      } else {
        q.x += q.vx || 0; q.y += q.vy || 0;
        if (q.drag) { q.vx *= q.drag; q.vy *= q.drag; }
        if (q.rot != null) q.rot += q.vr || 0;
        if (q.vz != null) {
          q.z += q.vz; q.vz -= q.g || 0;
          if (q.z < 0) { q.z = 0; q.vz = -q.vz * 0.3; q.vx *= 0.6; q.vy *= 0.6; if (q.vz < 0.8 && q.g) { q.vz = 0; q.life = Math.min(q.life, 18); } }
        }
      }
      q.life--;
    }
    RW.parts = RW.parts.filter((q) => q.life > 0);
  }

  // ---------- the body ----------
  function sampleSet(p, ss) {
    const ripple = RW.pose;
    const pts = ripple ? ripple(ss) : RY.Wyrm.walk(p, ss);
    return pts;
  }

  const taper = (s) => lerp(15.5, 4.6, clamp01(s / (WY.SEGS * WY.SP + 30)));

  function nrm(a) { return [Math.sin(a), -Math.cos(a)]; }
  function edgePt(P, hw, sgn) { const n = nrm(P.ang); return [P.x + n[0] * hw * sgn, P.y + n[1] * hw * sgn]; }

  function drawPlate(ctx, N, M, F, hwN, hwM, hwF, tint, k) {
    const lN = edgePt(N, hwN, 1), rN = edgePt(N, hwN, -1), lM = edgePt(M, hwM, 1), rM = edgePt(M, hwM, -1), lF = edgePt(F, hwF, 1), rF = edgePt(F, hwF, -1);
    const nL = nrm(M.ang), bL = 0.5 + 0.5 * (nL[0] * LIGHT[0] + nL[1] * LIGHT[1]), bR = 1 - bL;
    const alt = k % 2 ? 0.04 : -0.04;
    const facet = (pts, b) => {
      ctx.fillStyle = shade(clamp01(b + alt), tint);
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill();
    };
    const c0 = [N.x, N.y], c1 = [M.x, M.y], c2 = [F.x, F.y];
    facet([c0, lN, lM, c1], bL + 0.1); facet([c1, lM, lF, c2], bL - 0.12);
    facet([c0, rN, rM, c1], bR + 0.1); facet([c1, rM, rF, c2], bR - 0.12);
    // fold lines
    ctx.lineWidth = 0.9; ctx.strokeStyle = 'rgba(10,50,40,0.55)';
    ctx.beginPath(); ctx.moveTo(lM[0], lM[1]); ctx.lineTo(c1[0], c1[1]); ctx.lineTo(rM[0], rM[1]); ctx.moveTo(c0[0], c0[1]); ctx.lineTo(c1[0], c1[1]); ctx.lineTo(c2[0], c2[1]); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(lN[0], lN[1]); ctx.lineTo(lM[0], lM[1]); ctx.stroke();
    // brass edges
    ctx.lineWidth = 1.7; ctx.strokeStyle = tint > 0.5 ? '#f3e8c9' : BRASS; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(lN[0], lN[1]); ctx.lineTo(lM[0], lM[1]); ctx.lineTo(lF[0], lF[1]); ctx.moveTo(rN[0], rN[1]); ctx.lineTo(rM[0], rM[1]); ctx.lineTo(rF[0], rF[1]); ctx.stroke();
    ctx.lineWidth = 0.7; ctx.strokeStyle = BRASS_D; ctx.beginPath(); ctx.moveTo(lN[0], lN[1]); ctx.lineTo(rN[0], rN[1]); ctx.stroke();
    // stud
    if (tint < 0.5) { ctx.fillStyle = BRASS_L; ctx.beginPath(); ctx.arc(M.x, M.y, 1.7, 0, TAU); ctx.fill(); ctx.strokeStyle = BRASS_D; ctx.lineWidth = 0.6; ctx.stroke(); }
    return [lN, rN, lF, rF];
  }

  // o: { wx, alpha, n, headAng }
  function drawBody(ctx, p, o) {
    const T = fx.time, wx = o.wx, n = o.n, SPc = WY.SP;
    if (n < 1 && wx < 0.15) return null;
    const g = [0];
    for (let k = 1; k <= Math.max(1, n); k++) g[k] = sst(wx, 0.1 + (k - 1) * 0.055, 0.3 + (k - 1) * 0.055);
    const nb = (k) => (k === 0 ? 8 : k === 1 ? 1.5 * SPc : (k + 0.5) * SPc);
    const b = [8];
    for (let k = 1; k <= n; k++) b[k] = b[k - 1] + (nb(k) - nb(k - 1)) * g[k];
    const tipLen = SPc * 0.95 * (g[n] || 0);
    const ss = [];
    for (let k = 0; k <= n; k++) { ss.push(b[k]); if (k < n) ss.push((b[k] + b[k + 1]) / 2); }
    ss.push(b[n] + tipLen);
    let pts = sampleSet(p, ss);
    const calm = 1 - clamp01(Math.hypot(p.vx, p.vy) / 2.2), rip = (0.35 + 0.65 * calm) * sst(wx, 0.5, 0.9);
    pts = pts.map((q, i) => {
      const s = ss[i], off = Math.sin(T * 0.1 - s * 0.045) * 3.2 * rip * (0.25 + 0.75 * clamp01(s / 240)), nn = nrm(q.ang);
      return { x: q.x + nn[0] * off, y: q.y + nn[1] * off, ang: q.ang };
    });
    const PB = (k) => pts[k * 2], PM = (k) => pts[k * 2 - 1];
    const wk = (k) => 0.35 + 0.65 * sst(g[k], 0, 0.6);
    // shadow ribbon
    ctx.save();
    ctx.fillStyle = 'rgba(8,12,24,0.34)';
    ctx.beginPath();
    for (let k = 0; k <= n; k++) { const e = edgePt(PB(k), taper(b[k]) * 0.9 * (k ? wk(k) : 1), 1); k ? ctx.lineTo(e[0] + 4, e[1] + 7) : ctx.moveTo(e[0] + 4, e[1] + 7); }
    const T0 = pts[pts.length - 1]; ctx.lineTo(T0.x + 4, T0.y + 7);
    for (let k = n; k >= 0; k--) { const e = edgePt(PB(k), taper(b[k]) * 0.9 * (k ? wk(k) : 1), -1); ctx.lineTo(e[0] + 4, e[1] + 7); }
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // plates, far to near
    const corners = [];
    for (let k = n; k >= 1; k--) {
      const tint = 1 - sst(g[k], 0.05, 0.75), w = wk(k);
      const hwN = taper(b[k - 1]) * 0.8 * w, hwF = taper(b[k]) * 0.8 * w, hwM = taper((b[k - 1] + b[k]) / 2) * 1.04 * w;
      corners[k] = drawPlate(ctx, PB(k - 1), PM(k), PB(k), hwN, hwM, hwF, tint, k);
    }
    // tail tip
    if (n >= 1 && tipLen > 0.5) {
      const F = PB(n), tip = pts[pts.length - 1], hw = taper(b[n]) * 0.8 * wk(n);
      const lF = edgePt(F, hw, 1), rF = edgePt(F, hw, -1);
      const nL = nrm(F.ang), bL = 0.5 + 0.5 * (nL[0] * LIGHT[0] + nL[1] * LIGHT[1]);
      ctx.fillStyle = shade(clamp01(bL + 0.05), 0); ctx.beginPath(); ctx.moveTo(F.x, F.y); ctx.lineTo(lF[0], lF[1]); ctx.lineTo(tip.x, tip.y); ctx.closePath(); ctx.fill();
      ctx.fillStyle = shade(clamp01(1 - bL - 0.05), 0); ctx.beginPath(); ctx.moveTo(F.x, F.y); ctx.lineTo(rF[0], rF[1]); ctx.lineTo(tip.x, tip.y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = BRASS; ctx.lineWidth = 1.5; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(lF[0], lF[1]); ctx.lineTo(tip.x, tip.y); ctx.lineTo(rF[0], rF[1]); ctx.stroke();
      ctx.fillStyle = EMB; ctx.beginPath(); ctx.arc(tip.x, tip.y, 1.8, 0, TAU); ctx.fill();
    }
    // ember light in the creases, running from head to tail
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const front = (wx - 0.56) / 0.3 * (n + 2);
    for (let k = 0; k <= n; k++) {
      const P = PB(k), hw = taper(b[k]) * 0.8 * (k ? wk(k) : 1) + 1;
      let e = clamp01(front - k);
      e *= 0.5 + 0.5 * Math.sin(T * 0.13 - k * 0.75) * 0.8 + 0.2;
      if (wx >= 1) e = 0.55 + 0.45 * Math.sin(T * 0.12 - k * 0.7);
      e *= o.alpha;
      if (e <= 0.02) continue;
      const l = edgePt(P, hw, 1), r = edgePt(P, hw, -1);
      ctx.strokeStyle = `rgba(255,110,20,${0.5 * e})`; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(r[0], r[1]); ctx.stroke();
      ctx.strokeStyle = `rgba(255,170,70,${0.85 * e})`; ctx.lineWidth = 2.6; ctx.stroke();
    }
    ctx.restore();
    // head-side neck
    return { P0: PB(0), pts };
  }

  // ---------- the head ----------
  function drawHead(ctx, x, y, ang, o) {
    const T = fx.time, hs = o.scale, jaw = o.jaw, glow = o.glow, a = o.alpha;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(ang); ctx.scale(hs, hs); ctx.lineJoin = 'round';
    // shadow
    ctx.fillStyle = 'rgba(8,12,24,0.36)'; ctx.beginPath(); ctx.moveTo(30 + 3, 7); ctx.lineTo(-6, 22); ctx.lineTo(-18, 14); ctx.lineTo(-18, 2); ctx.closePath(); ctx.fill();
    // fin crests
    for (const sg of [-1, 1]) {
      ctx.fillStyle = sg < 0 ? '#c99a2a' : '#a5791a'; ctx.beginPath(); ctx.moveTo(-1, sg * 11); ctx.lineTo(-20, sg * 24); ctx.lineTo(-14, sg * 9); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = BRASS_L; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = `rgba(255,140,50,${0.5 + 0.4 * glow})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-3, sg * 11); ctx.lineTo(-17, sg * 21); ctx.stroke();
    }
    // mandibles: curved pincers that open and snap shut
    for (const sg of [-1, 1]) {
      const op = jaw * 0.55;
      ctx.save(); ctx.translate(15, sg * 5); ctx.rotate(sg * op); ctx.scale(1.15, 1.15);
      ctx.fillStyle = BRASS; ctx.beginPath(); ctx.moveTo(-4, sg * 1); ctx.quadraticCurveTo(10, sg * 12, 30, sg * 3); ctx.lineTo(31, sg * 1); ctx.quadraticCurveTo(16, sg * 4.2, -4, sg * -2.5); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = BRASS_D; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = BRASS_L; ctx.beginPath(); ctx.moveTo(-3, sg * 0.5); ctx.quadraticCurveTo(10, sg * 8, 26, sg * 3.2); ctx.quadraticCurveTo(12, sg * 3.6, -3, sg * -1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3d0'; for (const tx of [14, 21]) { ctx.beginPath(); ctx.moveTo(tx, sg * 3.4); ctx.lineTo(tx + 2.6, sg * 0.4); ctx.lineTo(tx + 4.4, sg * 2.8); ctx.closePath(); ctx.fill(); }
      ctx.fillStyle = `rgba(255,${110 + 90 * glow},40,${0.55 + 0.45 * glow})`; ctx.beginPath(); ctx.moveTo(24, sg * 3.6); ctx.lineTo(31, sg * 1); ctx.lineTo(28, sg * 4.6); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // maw glow
    if (jaw > 0.05) {
      const gr = ctx.createRadialGradient(26, 0, 0, 26, 0, 14);
      gr.addColorStop(0, `rgba(255,220,120,${0.95 * jaw * glow})`); gr.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(26, 0, 14, 0, TAU); ctx.fill(); ctx.restore();
    }
    // skull wedge
    const skull = [[-16, -10], [-8, -15.5], [8, -13], [24, -4.5], [30, 0], [24, 4.5], [8, 13], [-8, 15.5], [-16, 10]];
    const facetP = (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); };
    const lc = o.tint > 0 ? 0.35 : 0;
    const base = (bb) => shade(bb, o.tint * 0.6);
    facetP([[-16, -10], [-8, -15.5], [8, -13], [24, -4.5], [30, 0], [-16, 0]], base(0.78 - lc));
    facetP([[-16, 10], [-8, 15.5], [8, 13], [24, 4.5], [30, 0], [-16, 0]], base(0.3));
    facetP([[-16, -10], [-8, -15.5], [0, -2], [-16, 0]], base(0.62));
    facetP([[-16, 10], [-8, 15.5], [0, 2], [-16, 0]], base(0.2));
    facetP([[8, -13], [24, -4.5], [30, 0], [4, 0]], base(0.9));
    facetP([[8, 13], [24, 4.5], [30, 0], [4, 0]], base(0.42));
    ctx.strokeStyle = 'rgba(10,50,40,0.7)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(30, 0); ctx.moveTo(0, -2); ctx.lineTo(8, -13); ctx.moveTo(0, 2); ctx.lineTo(8, 13); ctx.moveTo(-8, -15.5); ctx.lineTo(0, -2); ctx.moveTo(-8, 15.5); ctx.lineTo(0, 2); ctx.stroke();
    ctx.strokeStyle = BRASS; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(skull[0][0], skull[0][1]); for (let i = 1; i < skull.length; i++) ctx.lineTo(skull[i][0], skull[i][1]); ctx.closePath(); ctx.stroke();
    // dorsal crest
    ctx.fillStyle = BRASS_L; ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(-4, -4.5); ctx.lineTo(8, 0); ctx.lineTo(-4, 4.5); ctx.closePath(); ctx.fill(); ctx.strokeStyle = BRASS_D; ctx.lineWidth = 0.9; ctx.stroke();
    ctx.fillStyle = `rgba(255,${110 + 90 * glow},40,${0.65 + 0.35 * glow})`; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(-4, -2); ctx.lineTo(2, 0); ctx.lineTo(-4, 2); ctx.closePath(); ctx.fill();
    // eyes
    for (const sg of [-1, 1]) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(13, sg * 6, 0, 13, sg * 6, 8 * (0.4 + 0.6 * glow));
      gr.addColorStop(0, `rgba(255,170,60,${0.85 * glow})`); gr.addColorStop(1, 'rgba(255,100,20,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(13, sg * 6, 8, 0, TAU); ctx.fill(); ctx.restore();
      ctx.fillStyle = glow > 0.3 ? '#ffe9a0' : '#7d4a1a'; ctx.beginPath(); ctx.moveTo(17, sg * 6); ctx.lineTo(13, sg * 3.6); ctx.lineTo(9.5, sg * 6); ctx.lineTo(13, sg * 8.4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = EMB_D; ctx.lineWidth = 0.8; ctx.stroke();
    }
    ctx.restore();
  }

  // whip pose: the body lashes around the head in a widening spiral
  function whipPose(p, w) {
    const k = Math.min(1, w.t / WH.dur), th = w.a0 + TAU * k, bl = sst(w.t, 0, 4) * (1 - sst(w.t, WH.dur - 5, WH.dur));
    return (ss) => {
      const base = RY.Wyrm.walk(p, ss), out = [];
      const at = (s) => {
        const rho = 12 + s * 0.36, ang = th - s * 0.0085 * (1 + 2 * k * (1 - k) * 2);
        return [p.x + Math.cos(ang) * rho, p.y + Math.sin(ang) * rho];
      };
      for (let i = 0; i < ss.length; i++) {
        const s = ss[i], q = at(s), q2 = at(Math.max(0, s - 2));
        const sp = [lerp(base[i].x, q[0], bl), lerp(base[i].y, q[1], bl)];
        const sa = Math.atan2(q2[1] - q[1], q2[0] - q[0]);
        out.push({ x: sp[0], y: sp[1], ang: lerpAng(base[i].ang, sa, bl) });
      }
      return out;
    };
  }

  function drawPlayer(ctx, p, sim) {
    const T = fx.time, wx = p.wx;
    if (p.bur) { drawBurrowMarker(ctx, p); return; }
    const mo = p.wmorph;
    if (mo && mo.from === 'colossus') { const k = mo.t / mo.dur; R.drawColossus(ctx, p, { xf: 1 - k * 0.85, alpha: (1 - k) * (1 - k) }); }
    if (mo && mo.from === 'lumen' && RY.RenderLumen) {
      const k = mo.t / mo.dur, o = { T, ang: p.turret, bank: 0, spd: 0, body: 1, wing: 1 - k * 0.8, rib: 1 - k, core: 1 - k, alpha: (1 - k) * (1 - k), charge: 0, fire: 0 };
      RY.RenderLumen.drawRibbons(ctx, o); RY.RenderLumen.drawBird(ctx, p.x, p.y - 12 * (1 - k), o);
    }
    const ta = 1 - sst(wx, 0.04, 0.34);
    if (ta > 0.01 && !mo) {
      const pF = sst(wx, 0.0, 0.3);
      ctx.save(); ctx.globalAlpha = ta; ctx.translate(p.x, p.y); ctx.rotate(p.hull); ctx.scale(1 + 0.35 * pF, 1 - 0.5 * pF); ctx.rotate(-p.hull); ctx.translate(-p.x, -p.y);
      R.drawTank(ctx, p); ctx.restore();
    }
    const w = p.whip;
    RW.pose = w ? whipPose(p, w) : null;
    const body = drawBody(ctx, p, { wx, n: p.seg, alpha: 1 });
    let headAng = p.hull;
    if (w) { const k = Math.min(1, w.t / WH.dur), bl = sst(w.t, 0, 4) * (1 - sst(w.t, WH.dur - 5, WH.dur)); headAng = lerpAng(p.hull, w.a0 + TAU * k + 1.5, bl); }
    RW.pose = null;
    const hm = sst(wx, 0.18, 0.56), snap = wx < 0.58 ? 0 : wx < 1 ? Math.min(1.3, sst(wx, 0.58, 0.7) * 1.3) : 1;
    const act = Math.max(p.cdSpit > SP.cd - 14 ? 1 : 0, w ? 1 : 0, RW.flare > 0.5 ? 0.6 : 0);
    const jaw = wx < 1 ? snap : clamp01(0.4 + 0.14 * Math.sin(T * 0.07) + 0.6 * act);
    const glow = 0.35 + 0.65 * sst(wx, 0.55, 0.75) * (0.82 + 0.18 * Math.sin(T * 0.16));
    // turret disc folding away into the wedge
    if (hm < 0.98) {
      ctx.save(); ctx.globalAlpha = (1 - hm) * ta + (1 - hm) * 0.3; ctx.translate(p.x, p.y); ctx.rotate(p.hull);
      ctx.fillStyle = '#f26b3a'; ctx.beginPath(); ctx.arc(0, 0, 7.5 * (1 - hm * 0.5), 0, TAU); ctx.fill(); ctx.strokeStyle = '#b8431d'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.restore();
    }
    drawHead(ctx, p.x, p.y, headAng, { scale: (0.45 + 0.55 * hm) * 1.2, jaw, glow, alpha: clamp01(hm * 1.6), tint: 1 - hm });
    // potential loop hint
    const tgt = RY.Wyrm.loopTarget(p);
    if (tgt && !w) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.setLineDash([3, 6]); ctx.lineDashOffset = -T * 0.6; ctx.lineCap = 'round';
      const a = 0.28 + 0.12 * Math.sin(T * 0.2);
      ctx.strokeStyle = `rgba(255,150,50,${a})`; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(tgt.x, tgt.y); ctx.stroke();
      ctx.setLineDash([]); ctx.fillStyle = `rgba(255,190,90,${a + 0.2})`; ctx.beginPath(); ctx.arc(tgt.x, tgt.y, 4, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (body && wx >= 1 && p.seg < WY.SEGS && p.regT > 0) {
      const k = p.regT / WY.REGROW;
      ctx.save(); ctx.strokeStyle = `rgba(95,224,176,0.7)`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y - 30, 6, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke(); ctx.restore();
    }
  }

  // the Wyrm leaving for another form fades out in place
  function drawLeaving(ctx, p) {
    const mo = p.wmorph;
    if (!mo || mo.from !== 'wyrm' || owns(p)) return;
    const k = mo.t / mo.dur;
    ctx.save(); ctx.globalAlpha = (1 - k) * (1 - k);
    RW.pose = null;
    drawBody(ctx, p, { wx: 1 - k * 0.8, n: p.seg, alpha: 1 - k });
    drawHead(ctx, p.x, p.y, p.hull, { scale: 1 - k * 0.3, jaw: 0.2, glow: 1 - k, alpha: 1, tint: 0 });
    ctx.restore();
  }

  function drawBurrowMarker(ctx, p) {
    const T = fx.time;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const r = 22 + 3 * Math.sin(T * 0.3), gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    gr.addColorStop(0, 'rgba(255,170,70,0.55)'); gr.addColorStop(0.6, 'rgba(255,110,30,0.22)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(255,224,150,0.85)'; ctx.lineWidth = 2; ctx.setLineDash([4, 5]); ctx.lineDashOffset = -T * 0.8;
    ctx.beginPath(); ctx.arc(p.x, p.y, 17, 0, TAU); ctx.stroke(); ctx.restore();
  }

  // ---------- floor layer ----------
  function blob(ctx, x, y, r, T, seed, n) {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) {
      const a = (i % n) / n * TAU, rr = r * (0.93 + 0.07 * Math.sin(i * 2.3 + T * 0.14 + seed) + 0.045 * Math.sin(i * 5.1 - T * 0.19));
      const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.92;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath();
  }

  function drawRidge(ctx, p) {
    const T = fx.time, len = p.seg * WY.SP + WY.SP, ss = [];
    for (let s = 6; s < len; s += 9) ss.push(s);
    const pts = [{ x: p.x, y: p.y }].concat(RY.Wyrm.walk(p, ss));
    const line = (w, col, off) => {
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
      pts.forEach((q, i) => (i ? ctx.lineTo(q.x + (off ? off[0] : 0), q.y + (off ? off[1] : 0)) : ctx.moveTo(q.x + (off ? off[0] : 0), q.y + (off ? off[1] : 0))));
      ctx.stroke();
    };
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    line(28, 'rgba(8,12,24,0.22)', [3, 5]);
    line(24, 'rgba(8,10,20,0.35)');
    line(19, 'rgba(243,232,201,0.26)');
    line(12, 'rgba(243,232,201,0.20)', [-1.5, -2]);
    // torn jagged lips
    ctx.strokeStyle = 'rgba(255,248,224,0.7)'; ctx.lineWidth = 1.3; ctx.lineCap = 'butt';
    for (const sg of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const q = pts[i], r = pts[Math.min(pts.length - 1, i + 1)], pr = pts[Math.max(0, i - 1)], a = Math.atan2(r.y - pr.y, r.x - pr.x), w = (11 - i * 0.12) * (1 + 0.45 * Math.sin(i * 7.3 + sg));
        const x = q.x + Math.sin(a) * w * sg, y = q.y - Math.cos(a) * w * sg;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    ctx.strokeStyle = `rgba(255,110,30,${0.34 + 0.12 * Math.sin(T * 0.3)})`; ctx.lineWidth = 9;
    ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,214,130,0.72)'; ctx.lineWidth = 3;
    ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.stroke();
    // travelling ripples along the ridge
    for (let i = 0; i < pts.length; i += 3) {
      const ph = ((T * 0.05 - i * 0.12) % 1 + 1) % 1, q = pts[i];
      ctx.strokeStyle = `rgba(255,232,170,${0.4 * (1 - ph)})`; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(q.x, q.y, 6 + ph * 14, 0, TAU); ctx.stroke();
    }
    // the head mound
    const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 30);
    gr.addColorStop(0, 'rgba(255,200,100,0.65)'); gr.addColorStop(0.5, 'rgba(255,120,40,0.3)'); gr.addColorStop(1, 'rgba(255,100,30,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, 30, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.fillStyle = 'rgba(243,232,201,0.55)'; ctx.strokeStyle = 'rgba(8,10,20,0.5)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(p.x - 1, p.y - 2, 15 + 1.5 * Math.sin(T * 0.4), 0, TAU); ctx.fill(); ctx.stroke(); ctx.restore();
  }

  function drawCrater(ctx, d, a) {
    const r = d.r, T = fx.time;
    ctx.save(); ctx.translate(d.x, d.y); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(8,10,20,0.3)'; ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, TAU); ctx.fill();
    for (let i = 0; i < d.petals; i++) {
      const ang = i / d.petals * TAU + Math.sin(d.seed + i) * 0.2, len = r * (0.85 + 0.35 * Math.abs(Math.sin(d.seed * 1.7 + i * 2.1))), wd = r * 0.3;
      ctx.save(); ctx.rotate(ang);
      ctx.fillStyle = '#9d9066'; ctx.beginPath(); ctx.moveTo(r * 0.28, -wd * 0.5); ctx.lineTo(len, -wd * 0.1); ctx.lineTo(len * 0.92, wd * 0.55); ctx.lineTo(r * 0.28, wd * 0.7); ctx.closePath(); ctx.fill();
      ctx.fillStyle = i % 2 ? '#f3e8c9' : '#e2d6b0'; ctx.beginPath(); ctx.moveTo(r * 0.26, -wd * 0.5); ctx.lineTo(len * 0.92, -wd * 0.2); ctx.lineTo(len * 0.8, wd * 0.4); ctx.lineTo(r * 0.26, wd * 0.5); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,20,0.45)'; ctx.lineWidth = 0.8; ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#07090f'; ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, TAU); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const gr = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.62);
    gr.addColorStop(0, 'rgba(255,120,30,0)'); gr.addColorStop(0.55, `rgba(255,130,40,${0.55 + 0.15 * Math.sin(T * 0.1 + d.seed)})`); gr.addColorStop(1, 'rgba(255,90,20,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, TAU); ctx.fill(); ctx.restore();
    ctx.restore();
  }

  function drawPatch(ctx, d, a) {
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.seed * 0.1); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(8,10,20,0.3)'; ctx.beginPath(); ctx.arc(2, 3, d.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#dccfa6'; ctx.beginPath();
    for (let i = 0; i < 12; i++) { const ang = i / 12 * TAU, rr = d.r * (i % 2 ? 0.9 : 1.02); const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(90,70,40,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.strokeStyle = 'rgba(90,70,40,0.5)'; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(0, 0, d.r * 0.76, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(90,70,40,0.6)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-d.r * 0.5, -d.r * 0.5); ctx.lineTo(d.r * 0.5, d.r * 0.5); ctx.moveTo(d.r * 0.5, -d.r * 0.5); ctx.lineTo(-d.r * 0.5, d.r * 0.5); ctx.stroke();
    ctx.fillStyle = 'rgba(230,181,60,0.8)'; ctx.fillRect(-d.r * 0.2, -d.r * 1.05, d.r * 0.4, d.r * 0.5); ctx.fillRect(-d.r * 0.2, d.r * 0.55, d.r * 0.4, d.r * 0.5);
    ctx.restore();
  }

  function drawFloor(ctx, sim) {
    const T = fx.time, p = sim.player;
    for (const d of RW.decals) {
      const a = Math.min(1, d.life / 200) * 0.9;
      if (d.kind === 'crater') drawCrater(ctx, d, a);
      else if (d.kind === 'patch') drawPatch(ctx, d, a);
      else if (d.kind === 'scorch') {
        ctx.save(); ctx.globalAlpha = a * 0.7; ctx.fillStyle = 'rgba(14,6,6,0.5)'; blob(ctx, d.x, d.y, d.r * 0.95, 0, d.seed, 14); ctx.fill(); ctx.restore();
      } else if (d.kind === 'ripple') {
        ctx.save(); ctx.globalAlpha = Math.min(1, d.life / 160) * 0.35; ctx.strokeStyle = 'rgba(243,232,201,0.35)'; ctx.lineWidth = 1.5;
        for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(d.x, d.y, d.r * (0.45 + i * 0.28), 0, TAU); ctx.stroke(); }
        ctx.restore();
      }
    }
    // sinkholes
    for (const h of sim.holes || []) {
      const open = sst(h.t, 0, 12), close = 1 - sst(h.t, h.dur - 14, h.dur), e = open * close, R0 = 36 * e + 4;
      ctx.save(); ctx.translate(h.x, h.y);
      ctx.strokeStyle = `rgba(200,180,255,${0.28 * e})`; ctx.lineWidth = 2; ctx.setLineDash([6, 8]); ctx.lineDashOffset = -T * 0.6; ctx.beginPath(); ctx.arc(0, 0, HO.r * e, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, HO.r * 0.7 * e + 1);
      gr.addColorStop(0, `rgba(3,4,10,${0.95 * e})`); gr.addColorStop(0.5, `rgba(20,14,40,${0.55 * e})`); gr.addColorStop(1, 'rgba(30,20,60,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, HO.r * 0.7 * e + 1, 0, TAU); ctx.fill();
      // torn paper rim
      ctx.fillStyle = '#d6c9a0'; ctx.beginPath();
      for (let i = 0; i < 28; i++) { const ang = i / 28 * TAU, rr = R0 * (1.22 + 0.16 * Math.sin(i * 3.7 + h.id)) * (i % 2 ? 1 : 1.12); const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#05060c'; ctx.beginPath(); ctx.arc(0, 0, R0 * 1.02, 0, TAU); ctx.fill();
      // spiral arms
      ctx.rotate(T * 0.11);
      for (let arm = 0; arm < 4; arm++) {
        ctx.strokeStyle = arm % 2 ? `rgba(255,140,60,${0.55 * e})` : `rgba(243,232,201,${0.5 * e})`; ctx.lineWidth = 2.2; ctx.beginPath();
        for (let s = 0; s <= 22; s++) { const k = s / 22, rr = R0 * (0.12 + 1.0 * k), ang = arm * TAU / 4 + k * 3.3; const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr; s ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
        ctx.stroke();
      }
      ctx.restore();
    }
    // ember pools
    for (const o of sim.pools || []) {
      const grow = sst(o.t, 0, 10), fade = 1 - sst(o.t, o.life - 36, o.life), r = SP.r * (0.35 + 0.65 * grow), a = grow * fade;
      ctx.save();
      ctx.fillStyle = `rgba(12,6,8,${0.42 * a})`; blob(ctx, o.x + 1, o.y + 2, r * 1.14, T, o.id, 18); ctx.fill();
      const gr = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, r * 1.05);
      gr.addColorStop(0, `rgba(255,232,150,${0.95 * a})`); gr.addColorStop(0.45, `rgba(255,150,40,${0.85 * a})`); gr.addColorStop(1, `rgba(200,50,15,${0.7 * a})`);
      ctx.fillStyle = gr; blob(ctx, o.x, o.y, r, T, o.id, 18); ctx.fill();
      ctx.save(); blob(ctx, o.x, o.y, r, T, o.id, 18); ctx.clip();
      for (let i = 0; i < 10; i++) {
        const a0 = i / 10 * TAU + o.id, a1 = (i + 1) / 10 * TAU + o.id;
        ctx.fillStyle = i % 2 ? `rgba(255,236,150,${0.2 * a})` : `rgba(150,25,5,${0.2 * a})`;
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x + Math.cos(a0) * r * 1.1, o.y + Math.sin(a0) * r * 1.1); ctx.lineTo(o.x + Math.cos(a1) * r * 1.1, o.y + Math.sin(a1) * r * 1.1); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = `rgba(255,214,120,${0.9 * a})`; ctx.lineWidth = 2.2; blob(ctx, o.x, o.y, r, T, o.id, 18); ctx.stroke();
      ctx.strokeStyle = `rgba(90,20,6,${0.6 * a})`; ctx.lineWidth = 1; blob(ctx, o.x, o.y, r * 1.06, T, o.id, 18); ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      const g2 = ctx.createRadialGradient(o.x, o.y, r * 0.5, o.x, o.y, r * 1.7);
      g2.addColorStop(0, `rgba(255,140,40,${0.28 * a})`); g2.addColorStop(1, 'rgba(255,100,20,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(o.x, o.y, r * 1.7, 0, TAU); ctx.fill();
      ctx.restore();
    }
    if (p && p.alive && p.bur) drawRidge(ctx, p);
  }

  // ---------- above layer ----------
  function tongue(ctx, x, y, h, w, ph, hot) {
    const sw = Math.sin(ph) * w * 0.5;
    ctx.fillStyle = hot ? '#ff7a2a' : '#ff9a3a';
    ctx.beginPath(); ctx.moveTo(x - w, y); ctx.quadraticCurveTo(x - w * 0.7 + sw * 0.4, y - h * 0.55, x + sw, y - h); ctx.quadraticCurveTo(x + w * 0.7 + sw * 0.4, y - h * 0.5, x + w, y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(150,30,5,0.55)'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.fillStyle = '#ffd36a';
    ctx.beginPath(); ctx.moveTo(x - w * 0.5, y); ctx.quadraticCurveTo(x - w * 0.35 + sw * 0.3, y - h * 0.4, x + sw * 0.75, y - h * 0.68); ctx.quadraticCurveTo(x + w * 0.4 + sw * 0.3, y - h * 0.35, x + w * 0.5, y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,210,0.8)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + sw * 0.5, y - h * 0.45); ctx.stroke();
  }

  function drawConstrict(ctx, c) {
    const k = c.t / c.dur, sh = 1 - sst(k, 0.05, 0.5) * 0.88, fade = 1 - sst(k, 0.55, 1), T = fx.time;
    const sx = (x) => c.cx + (x - c.cx) * sh, sy = (y) => c.cy + (y - c.cy) * sh;
    ctx.save();
    ctx.beginPath(); c.poly.forEach((q, i) => (i ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1])))); ctx.closePath();
    ctx.fillStyle = `rgba(243,232,201,${0.5 * fade})`; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = `rgba(90,70,40,${0.55 * fade})`; ctx.lineWidth = 1.2; ctx.beginPath();
    for (const l of c.lines) { ctx.moveTo(sx(c.cx + (l[0] - 0.5) * 220), sy(c.cy + (l[1] - 0.5) * 220)); ctx.lineTo(sx(c.cx + (l[2] - 0.5) * 220), sy(c.cy + (l[3] - 0.5) * 220)); }
    ctx.stroke();
    ctx.fillStyle = `rgba(120,95,50,${0.22 * fade})`;
    for (let i = 0; i < c.lines.length; i += 2) { const l = c.lines[i]; ctx.beginPath(); ctx.moveTo(sx(c.cx + (l[0] - 0.5) * 200), sy(c.cy + (l[1] - 0.5) * 200)); ctx.lineTo(sx(c.cx + (l[2] - 0.5) * 200), sy(c.cy + (l[3] - 0.5) * 200)); ctx.lineTo(sx(c.cx + (l[1] - 0.5) * 200), sy(c.cy + (l[0] - 0.5) * 200)); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    // the snapping loop line
    ctx.globalCompositeOperation = 'lighter'; ctx.lineJoin = 'round';
    ctx.beginPath(); c.poly.forEach((q, i) => (i ? ctx.lineTo(sx(q[0]), sy(q[1])) : ctx.moveTo(sx(q[0]), sy(q[1])))); ctx.closePath();
    ctx.strokeStyle = `rgba(255,120,30,${0.55 * fade})`; ctx.lineWidth = 9 * (1 - k * 0.6); ctx.stroke();
    ctx.strokeStyle = `rgba(255,236,170,${0.95 * fade})`; ctx.lineWidth = 3; ctx.stroke();
    const gr = ctx.createRadialGradient(c.cx, c.cy, 0, c.cx, c.cy, 40 * sh + 10);
    gr.addColorStop(0, `rgba(255,200,110,${0.5 * fade * sst(k, 0.35, 0.6)})`); gr.addColorStop(1, 'rgba(255,120,30,0)');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(c.cx, c.cy, 40 * sh + 10, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawWhipFx(ctx, p, w, tail) {
    const T = fx.time, R0 = WH.r;
    const x = w ? p.x : tail.x, y = w ? p.y : tail.y, a0 = w ? w.a0 : tail.a0, k = w ? Math.min(1, w.t / WH.dur) : 1, fade = w ? 1 : 1 - tail.t / 14;
    const th = a0 + TAU * k;
    ctx.save(); ctx.translate(x, y); ctx.globalCompositeOperation = 'lighter';
    // swept wedge
    const sweep = Math.min(TAU, TAU * k), from = th - Math.min(sweep, 2.6);
    const gr = ctx.createRadialGradient(0, 0, 10, 0, 0, R0 + 8);
    gr.addColorStop(0, `rgba(150,255,210,${0.1 * fade})`); gr.addColorStop(0.7, `rgba(255,214,140,${0.26 * fade})`); gr.addColorStop(1, `rgba(255,150,60,${0.5 * fade})`);
    ctx.fillStyle = gr; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R0 + 8, from, th); ctx.closePath(); ctx.fill();
    // outer arc smear
    for (const [lw, col] of [[10, `rgba(255,130,40,${0.3 * fade})`], [4, `rgba(255,236,170,${0.85 * fade})`]]) {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(0, 0, R0 + 4, from, th); ctx.stroke();
    }
    // paper-fan afterimage blades
    ctx.globalCompositeOperation = 'source-over';
    for (let j = 1; j <= 5; j++) {
      const ang = th - j * 0.32, al = (0.55 - j * 0.09) * fade;
      if (al <= 0) break;
      ctx.save(); ctx.rotate(ang); ctx.globalAlpha = al;
      ctx.fillStyle = j % 2 ? '#5fe0b0' : '#f3e8c9'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(R0 * 0.96, -9 - j * 1.2); ctx.lineTo(R0 * 1.02, 0); ctx.lineTo(R0 * 0.96, 9 + j * 1.2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = BRASS; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.strokeStyle = 'rgba(10,60,50,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(R0 * 1.0, 0); ctx.stroke();
      ctx.restore();
    }
    // leading crack line
    ctx.globalCompositeOperation = 'lighter';
    ctx.rotate(th);
    const lg = ctx.createLinearGradient(0, 0, R0 + 10, 0);
    lg.addColorStop(0, `rgba(255,255,255,0)`); lg.addColorStop(0.55, `rgba(255,240,200,${0.55 * fade})`); lg.addColorStop(1, `rgba(255,160,60,${0.95 * fade})`);
    ctx.strokeStyle = lg; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(R0 + 10, 0); ctx.stroke();
    ctx.fillStyle = `rgba(255,220,140,${fade})`; ctx.beginPath(); ctx.arc(R0 + 6, 0, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawAbove(ctx, sim) {
    const T = fx.time, p = sim.player;
    for (const c of RW.cons) drawConstrict(ctx, c);
    if (p && p.alive) drawLeaving(ctx, p);
    // pools: paper-flame tongues above the floor glow
    for (const o of sim.pools || []) {
      const grow = sst(o.t, 0, 10), fade = 1 - sst(o.t, o.life - 36, o.life), a = grow * fade, r = SP.r * (0.35 + 0.65 * grow);
      ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.1);
      for (let i = 0; i < 11; i++) {
        const ang = i * 2.399 + o.id, rr = r * (0.12 + 0.62 * ((i * 0.381) % 1)), x = o.x + Math.cos(ang) * rr, y = o.y + Math.sin(ang) * rr * 0.92 + 4;
        const h = (13 + 13 * (0.5 + 0.5 * Math.sin(T * 0.21 + i * 2.1))) * (0.5 + 0.5 * a);
        tongue(ctx, x, y, h, 4.6 + (i % 3), T * 0.2 + i * 1.7, i % 2 === 0);
      }
      ctx.restore();
    }
    // burning tanks
    for (const t of sim.tanks) {
      if (!t.alive || !(t.emberT > 0)) continue;
      const k = Math.min(1, t.emberT / 8);
      ctx.save(); ctx.globalAlpha = k;
      for (let i = 0; i < 6; i++) {
        const ang = i / 6 * TAU + T * 0.03;
        tongue(ctx, t.x + Math.cos(ang) * t.r * 0.6, t.y + Math.sin(ang) * t.r * 0.5 + 3, (11 + 8 * Math.sin(T * 0.3 + i * 1.9)) * (0.6 + 0.4 * k), 3.6, T * 0.25 + i * 2, i % 2 === 0);
      }
      ctx.restore();
    }
    // spit globs
    for (const g of sim.globs || []) {
      const k = g.t / g.dur, sc = 1 - (g.z / SP.height) * 0.35;
      ctx.save(); ctx.fillStyle = `rgba(8,12,24,${0.32 * (1 - (g.z / SP.height) * 0.5)})`; ctx.beginPath(); ctx.ellipse(g.x + 3, g.y + 6, 9 * sc, 5 * sc, 0, 0, TAU); ctx.fill();
      ctx.translate(g.x, g.y - g.z);
      ctx.globalCompositeOperation = 'lighter'; const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, 22); gr.addColorStop(0, 'rgba(255,200,90,0.7)'); gr.addColorStop(1, 'rgba(255,110,30,0)'); ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, 22, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.rotate(T * 0.25);
      ctx.fillStyle = '#e0481a'; blob(ctx, 0, 0, 9.5, T, g.id, 9); ctx.fill(); ctx.strokeStyle = '#7a1a05'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#ff9a2e'; blob(ctx, -0.5, -0.5, 6.4, T * 1.3, g.id + 3, 8); ctx.fill();
      ctx.fillStyle = '#ffe08a'; blob(ctx, -1, -1, 3.2, T * 1.7, g.id + 5, 7); ctx.fill();
      ctx.rotate(-T * 0.25);
      for (let i = 0; i < 3; i++) tongue(ctx, Math.cos(i * 2.1 + T * 0.1) * 6, Math.sin(i * 2.1 + T * 0.1) * 4 - 4, 8, 2.6, T * 0.4 + i, true);
      ctx.restore();
    }
    // loop hint dots on the potential closing segment already drawn in drawPlayer; whip effect
    if (p && p.alive && p.whip) drawWhipFx(ctx, p, p.whip, null);
    else if (RW.whipTail && p) drawWhipFx(ctx, p, null, RW.whipTail);
    // own particles
    for (const q of RW.parts) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      switch (q.kind) {
        case 'plate': {
          ctx.fillStyle = 'rgba(8,12,24,0.28)'; ctx.beginPath(); ctx.ellipse(q.x + 2, q.y + 3, q.size * 0.5, q.size * 0.32, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y - q.z); ctx.rotate(q.rot); ctx.scale(1, Math.abs(Math.cos(q.rot * 0.7)) * 0.7 + 0.3);
          const s = q.size * (q.big ? 1.1 : 0.8);
          ctx.fillStyle = '#2fb88a'; ctx.beginPath(); ctx.moveTo(-s * 0.55, -s * 0.45); ctx.lineTo(s * 0.55, -s * 0.45); ctx.lineTo(s * 0.7, 0); ctx.lineTo(s * 0.55, s * 0.45); ctx.lineTo(-s * 0.55, s * 0.45); ctx.lineTo(-s * 0.7, 0); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#5fe0b0'; ctx.beginPath(); ctx.moveTo(-s * 0.55, -s * 0.45); ctx.lineTo(s * 0.55, -s * 0.45); ctx.lineTo(s * 0.7, 0); ctx.lineTo(-s * 0.7, 0); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = BRASS; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(-s * 0.55, -s * 0.45); ctx.lineTo(s * 0.55, -s * 0.45); ctx.lineTo(s * 0.7, 0); ctx.lineTo(s * 0.55, s * 0.45); ctx.lineTo(-s * 0.55, s * 0.45); ctx.lineTo(-s * 0.7, 0); ctx.closePath(); ctx.stroke();
          ctx.strokeStyle = EMB; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(s * 0.55, -s * 0.45); ctx.lineTo(s * 0.7, 0); ctx.lineTo(s * 0.55, s * 0.45); ctx.stroke();
          ctx.restore(); break;
        }
        case 'curl':
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.8) * (q.hot ? 0.9 : 1); ctx.translate(q.x, q.y - q.z); ctx.rotate(q.rot); ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(30,20,10,0.35)'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.arc(0.8, 1, q.size * 0.5, 0.2, 4.4); ctx.stroke();
          ctx.strokeStyle = q.color; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, q.size * 0.5, 0.2, 4.4); ctx.stroke();
          ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, q.size * 0.26, 0.5, 4.2); ctx.stroke();
          ctx.restore(); break;
        case 'scrap':
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2) * Math.min(1, q.rr / 24); ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.fillStyle = q.color; ctx.fillRect(-q.size / 2, -q.size / 3, q.size, q.size * 0.66); ctx.restore(); break;
        case 'pop': {
          const k = 1 - a; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(150,255,210,${a})`; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(q.x, q.y, 6 + k * 16, 0, TAU); ctx.stroke(); ctx.restore(); break;
        }
        default: break;
      }
    }
    if (p && p.alive && RW.flare > 0.1 && owns(p)) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const gr = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 70);
      gr.addColorStop(0, `rgba(255,160,60,${0.3 * Math.min(1, RW.flare)})`); gr.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, 70, 0, TAU); ctx.fill(); ctx.restore();
    }
  }

  // ---------- reticle ----------
  function reticle(ctx, p, mx, my) {
    if (!owns(p) || !ready(p)) return false;
    const T = fx.time, x = mx, y = my - HUD, cd = p.cdSpit / SP.cd, dim = p.bur;
    ctx.save(); ctx.translate(0, HUD);
    if (!dim) {
      ctx.setLineDash([3, 6]); ctx.strokeStyle = 'rgba(255,150,60,0.4)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, SP.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.globalAlpha = dim ? 0.5 : 1;
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3;
    ctx.strokeStyle = 'rgba(8,24,20,0.6)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 22, 0, TAU); ctx.stroke(); ctx.shadowBlur = 0;
    ctx.strokeStyle = cd > 0 ? 'rgba(95,224,176,0.9)' : '#5fe0b0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 22, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - cd)); ctx.stroke();
    // mandible brackets
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.01);
    for (let i = 0; i < 2; i++) {
      ctx.rotate(Math.PI);
      ctx.fillStyle = cd > 0 ? 'rgba(230,181,60,0.6)' : BRASS; ctx.strokeStyle = BRASS_D; ctx.lineWidth = 1;
      for (const sg of [-1, 1]) { ctx.beginPath(); ctx.moveTo(27, sg * 2); ctx.quadraticCurveTo(18, sg * 2, 13, sg * 8); ctx.lineTo(16, sg * 2); ctx.quadraticCurveTo(21, sg * 0.5, 27, sg * 2); ctx.fill(); ctx.stroke(); }
    }
    ctx.restore();
    ctx.fillStyle = cd > 0 ? '#ffd9a0' : '#ff9a3a'; ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.2; ctx.stroke();
    const n = (RY.Main && RY.Main.sim && RY.Main.sim.pools) ? RY.Main.sim.pools.length : 0;
    for (let i = 0; i < SP.max; i++) { ctx.fillStyle = i < n ? '#ff9a3a' : 'rgba(255,250,240,0.25)'; ctx.beginPath(); ctx.arc(x + (i - 1) * 9, y + 33, 2.6, 0, TAU); ctx.fill(); }
    ctx.restore();
    return true;
  }

  // ---------- HUD ----------
  const INK = '#141b2b', CREAM = '#f3e8c9', CORAL_D = '#b8431d';
  function icon(ctx, name, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (name) {
      case 'wyrm': ctx.beginPath(); ctx.moveTo(-9, 5); ctx.quadraticCurveTo(-5, -7, -1, 0); ctx.quadraticCurveTo(3, 7, 7, -2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(6, -6); ctx.lineTo(11, -1); ctx.lineTo(4, 1); ctx.closePath(); ctx.fill(); break;
      case 'spit': ctx.beginPath(); ctx.arc(-3, 3, 4.2, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-9, -4); ctx.quadraticCurveTo(0, -12, 8, -2); ctx.stroke(); ctx.beginPath(); ctx.arc(9, -1, 1.8, 0, TAU); ctx.fill(); break;
      case 'burrow': ctx.beginPath(); ctx.moveTo(-9, 1); ctx.lineTo(9, 1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(0, 7); ctx.moveTo(-4, 3); ctx.lineTo(0, 7); ctx.lineTo(4, 3); ctx.stroke(); break;
      case 'whip': ctx.beginPath(); ctx.arc(0, 0, 8, 0.4, 5.4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(6, -7); ctx.lineTo(9, -1); ctx.lineTo(3, -3); ctx.closePath(); ctx.fill(); break;
      case 'hole': ctx.beginPath(); for (let i = 0; i <= 22; i++) { const k = i / 22, a = k * 11, r = 1 + k * 9; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.stroke(); break;
      case 'xf': ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -8); ctx.lineTo(8, 0); ctx.lineTo(0, 8); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); break;
      case 'lumen': ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-3, -4); ctx.lineTo(-8, -9); ctx.lineTo(-6, 0); ctx.lineTo(-8, 9); ctx.lineTo(-3, 4); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(1, 0, 1.8, 0, TAU); ctx.fill(); break;
      default: break;
    }
  }

  function addSlot(slots, p) {
    if (p.form === 'wyrm') return;
    const idle = !(p.xf > 0 && p.xf < 1) && !(p.lxT > 0 && p.lxT < RY.LU.XF_DUR) && !p.jump && !p.grap && !p.dash && !(p.wxT > 0);
    slots.splice(2, 0, { key: 'H', name: 'WYRM', icon: 'wyrm', on: idle && p.wlock <= 0, cd: p.wlock > 0 ? 1 : 0, lock: p.wlock });
  }

  function hud(ctx, p) {
    if (!owns(p)) return false;
    const W = COLS * CELL, rd = ready(p), anim = !rd;
    // top bar: body chain and breath gauge
    const x = 812;
    R.text(ctx, 'BODY', x, 20, { size: 10, color: 'rgba(243,232,201,0.6)' });
    for (let i = 0; i < WY.SEGS; i++) {
      const px = x + 40 + i * 11.5, on = i < p.seg;
      ctx.beginPath(); ctx.moveTo(px, 9); ctx.lineTo(px + 8, 9); ctx.lineTo(px + 10, 14); ctx.lineTo(px + 8, 19); ctx.lineTo(px, 19); ctx.lineTo(px - 2, 14); ctx.closePath();
      if (on) { ctx.fillStyle = '#2fb88a'; ctx.fill(); ctx.strokeStyle = BRASS; } else { ctx.fillStyle = 'rgba(243,232,201,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(230,181,60,0.35)'; }
      ctx.lineWidth = 1.4; ctx.stroke();
      if (on) { ctx.fillStyle = '#5fe0b0'; ctx.fillRect(px + 1, 10.5, 6, 3); }
    }
    if (rd && p.seg < WY.SEGS) { ctx.strokeStyle = '#5fe0b0'; ctx.lineWidth = 1.6; ctx.beginPath(); const px = x + 40 + p.seg * 11.5 + 4; ctx.arc(px, 14, 8, -Math.PI / 2, -Math.PI / 2 + TAU * (p.regT / WY.REGROW)); ctx.stroke(); }
    const k = clamp01(p.breath / BR.breath), gx = x + 40, gw = 92;
    R.text(ctx, 'BREATH', x, 37, { size: 10, color: 'rgba(243,232,201,0.6)' });
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; R.rr(ctx, gx, 28, gw, 11, 5); ctx.fill();
    const g = ctx.createLinearGradient(gx, 0, gx + gw, 0); g.addColorStop(0, '#c2380f'); g.addColorStop(0.5, '#ff8a2a'); g.addColorStop(1, '#ffe08a');
    ctx.fillStyle = k * BR.breath < BR.min ? '#ff6a4a' : g; R.rr(ctx, gx, 28, Math.max(3, gw * k), 11, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 1; R.rr(ctx, gx, 28, gw, 11, 5); ctx.stroke();
    ctx.strokeStyle = 'rgba(243,232,201,0.35)'; ctx.beginPath(); ctx.moveTo(gx + gw * BR.min / BR.breath, 28); ctx.lineTo(gx + gw * BR.min / BR.breath, 39); ctx.stroke();

    const cdOf = (c, m) => c / m, idle = rd;
    const slots = [
      { key: 'F', name: 'COLOSSUS', icon: 'xf', on: idle && !p.bur, cd: 0 },
      { key: 'G', name: 'LUMEN', icon: 'lumen', on: idle && !p.bur, cd: 0 },
      { key: 'H', name: 'FOLD', icon: 'wyrm', on: idle && !p.bur, cd: 0 },
      { key: 'CLICK', name: 'SPIT', icon: 'spit', on: idle && !p.bur, cd: cdOf(p.cdSpit, SP.cd) },
      { key: 'SPACE', name: 'BURROW', icon: 'burrow', on: idle, cd: p.bur ? 0 : p.cdBur > 0 || p.breath < BR.min ? 1 : 1 - p.breath / BR.breath, active: p.bur },
      { key: 'R-CLICK', name: 'WHIP', icon: 'whip', on: idle && !p.bur, cd: p.whip ? 1 : cdOf(p.cdWhip, WH.cd) },
      { key: 'SHIFT/E', name: 'SINKHOLE', icon: 'hole', on: idle && !p.bur, cd: cdOf(p.cdHole, HO.cd) }
    ];
    const sw = 60, gap = 8, x0 = W / 2 - (slots.length * sw + (slots.length - 1) * gap) / 2, y0 = ROWS * CELL + HUD - 54;
    ctx.save();
    if (p.alive && p.y > ROWS * CELL - 120 && Math.abs(p.x - W / 2) < W / 2 - x0 + 60) ctx.globalAlpha = 0.25;
    ctx.fillStyle = 'rgba(10,14,26,0.62)'; R.rr(ctx, x0 - 10, y0 - 8, slots.length * (sw + gap) - gap + 20, 58, 10); ctx.fill();
    slots.forEach((sl, i) => {
      const sx = x0 + i * (sw + gap), ready2 = sl.on && sl.cd <= 0;
      ctx.fillStyle = sl.on ? CREAM : 'rgba(243,232,201,0.28)'; R.rr(ctx, sx, y0, sw, 46, 6); ctx.fill();
      if (i >= 3 && sl.on) { ctx.fillStyle = 'rgba(47,184,138,0.16)'; R.rr(ctx, sx, y0, sw, 46, 6); ctx.fill(); }
      if (ready2 || sl.active) { ctx.strokeStyle = sl.active ? '#ff8a2a' : '#2fb88a'; ctx.lineWidth = 2; R.rr(ctx, sx, y0, sw, 46, 6); ctx.stroke(); }
      ctx.save(); ctx.translate(sx + sw / 2, y0 + 17); icon(ctx, sl.icon, sl.on ? (i >= 3 ? '#14634b' : CORAL_D) : 'rgba(184,67,29,0.5)'); ctx.restore();
      if (sl.cd > 0 && sl.on) {
        ctx.save(); R.rr(ctx, sx, y0, sw, 46, 6); ctx.clip(); ctx.fillStyle = 'rgba(20,27,43,0.62)';
        ctx.beginPath(); ctx.moveTo(sx + sw / 2, y0 + 23); ctx.arc(sx + sw / 2, y0 + 23, 50, -Math.PI / 2, -Math.PI / 2 - TAU * Math.min(1, sl.cd), true); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      R.text(ctx, sl.name, sx + sw / 2, y0 + 41, { size: sl.name.length > 8 ? 8.5 : 9.5, align: 'center', color: sl.on ? INK : 'rgba(20,27,43,0.5)' });
      R.text(ctx, sl.key, sx + sw / 2, y0 - 1, { size: 9.5, align: 'center', color: CREAM, shadow: 'rgba(8,12,24,0.8)', sd: 1 });
    });
    ctx.restore();
    return true;
  }

  RY.RenderWyrm = { reset, consume, update, owns, drawPlayer, drawFloor, drawAbove, reticle, hud, icon, addSlot, drawHead, drawBody, state: RW };
})();
