(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const R = RY.Render = {};
  const fx = R.fx = { parts: [], decals: [], marks: [], ghosts: [], shake: 0, flash: 0, time: 0, last: {}, sx: 0, sy: 0 };
  const DC = RY.DC;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  R.reset = function () { fx.parts.length = 0; fx.decals.length = 0; fx.marks.length = 0; fx.ghosts.length = 0; fx.shake = 0; fx.flash = 0; fx.last = {}; if (RY.RenderLumen) RY.RenderLumen.reset(); if (RY.RenderWyrm) RY.RenderWyrm.reset(); if (RY.RenderE2) RY.RenderE2.reset(); };

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  R.rr = rr;

  R.text = function (ctx, s, x, y, o) {
    o = o || {};
    ctx.font = `${o.weight || 'bold'} ${o.size || 16}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic';
    if (o.shadow) { ctx.fillStyle = o.shadow; ctx.fillText(s, x + (o.sd || 2), y + (o.sd || 2)); }
    ctx.fillStyle = o.color || RY.PALETTE.paper;
    ctx.fillText(s, x, y);
  };

  function spark(x, y, n, color, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.4, 1) * speed;
      fx.parts.push({ kind: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: life || 14, max: life || 14, size: rnd(1.2, 2.4), color, drag: 0.9 });
    }
  }
  function confetti(x, y, n, speed, colors) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.3, 1) * speed;
      fx.parts.push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(30, 60), max: 60, size: rnd(3, 6), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: pick(colors || RY.PALETTE.confetti), drag: 0.93 });
    }
  }
  function smoke(x, y, n, size) {
    for (let i = 0; i < n; i++) fx.parts.push({ kind: 'smoke', x: x + rnd(-4, 4), y: y + rnd(-4, 4), vx: rnd(-0.4, 0.4), vy: rnd(-0.6, 0.1), life: rnd(30, 50), max: 50, size: size || 8, drag: 0.96 });
  }
  function addDecal(d) { fx.decals.push(d); if (fx.decals.length > 140) fx.decals.shift(); }


  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sst = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const PAPER = ['#f26b3a', '#f3e8c9', '#b8431d', '#53f0d8', '#f9a07a'];

  function ring(x, y, size, col, life, delay) { fx.parts.push({ kind: 'shock', x, y, size, col, life, max: life, delay: delay || 0 }); }
  function bloom(x, y, size, life, delay) { fx.parts.push({ kind: 'bloom', x, y, size, life, max: life, delay: delay || 0 }); }
  function later(delay, fn) { fx.parts.push({ kind: 'cb', fn, life: 1, max: 1, delay }); }
  function dust(x, y, n, speed) {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; fx.parts.push({ kind: 'smoke', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(22, 38), max: 38, size: rnd(5, 9), drag: 0.93 }); }
  }
  function chunks(x, y, n, speed, delay, colors) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.35, 1) * speed;
      fx.parts.push({ kind: 'chunk', x, y, z: rnd(2, 10), vz: rnd(2.5, 7.5), g: 0.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(46, 84), max: 84, size: rnd(4, 9), rot: Math.random() * TAU, vr: rnd(-0.4, 0.4), color: pick(colors || PAPER), drag: 0.975, delay: delay || 0 });
    }
  }
  function embers(x, y, n, speed, delay) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.2, 1) * speed;
      fx.parts.push({ kind: 'ember', x, y, z: rnd(0, 6), vz: rnd(3, 9), g: 0.22, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(40, 90), max: 90, size: rnd(1.2, 2.8), color: pick(['#ffe08a', '#ffb347', '#ff7a3a']), drag: 0.97, delay: delay || 0 });
    }
  }

  function shockRing(e) {
    ring(e.x, e.y, e.radius, '255,240,200', 28); ring(e.x, e.y, e.radius * 0.7, '83,240,216', 22, 3); ring(e.x, e.y, e.radius * 1.15, '243,232,201', 20, 6);
    bloom(e.x, e.y, 100, 14);
    confetti(e.x, e.y, 70, 8, PAPER);
    chunks(e.x, e.y, 22, 6, 0, PAPER);
    fx.shake = Math.max(fx.shake, 16); fx.flash = 0.85;
  }

  function superMissile(e, sim) {
    const p = sim && sim.player, m = p && p.rigMuzzle ? p.rigMuzzle : { x: e.sx + Math.cos(e.ang) * 30, y: e.sy + Math.sin(e.ang) * 30 };
    const D = DC.MISSILE.delay, R0 = e.radius, x = e.x, y = e.y;
    bloom(m.x, m.y, 70, 10); bloom(m.x, m.y, 38, 7); spark(m.x, m.y, 14, '#ffe08a', 5, 14); spark(m.x, m.y, 6, '#53f0d8', 3.4, 12);
    ring(m.x, m.y, 26, '255,240,200', 10);
    fx.shake = Math.max(fx.shake, 7);
    const dist = Math.hypot(x - m.x, y - m.y);
    fx.parts.push({ kind: 'streak', x0: m.x, y0: m.y, x1: x, y1: y, arc: 60 + dist * 0.22, life: D + 1, max: D + 1 });
    bloom(x, y, R0 * 1.5, 18, D); bloom(x, y, R0 * 2.4, 26, D + 1);
    ring(x, y, R0, '255,244,214', 24, D); ring(x, y, R0 * 0.78, '255,214,120', 22, D + 4); ring(x, y, R0 * 1.35, '83,240,216', 26, D + 8);
    chunks(x, y, 44, 8.5, D); embers(x, y, 52, 6.5, D);
    confetti2(x, y, 40, 9, D);
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * TAU, r0 = rnd(0, R0 * 0.35);
      fx.parts.push({ kind: 'plume', x: x + Math.cos(a) * r0, y: y + Math.sin(a) * r0, vx: rnd(-0.18, 0.18), vy: rnd(-0.55, -1.15), grow: rnd(0.25, 0.5), size: rnd(11, 17), life: rnd(80, 130), max: 130, drag: 0.992, delay: D + (i >> 1) * 3 });
    }
    later(D, () => {
      addDecal({ kind: 'blast', x, y, r: R0 * 0.95, rot: Math.random() * TAU, seed: Math.random() * 1000 });
      fx.shake = Math.max(fx.shake, 24); fx.flash = Math.max(fx.flash, 0.4);
    });
  }
  function confetti2(x, y, n, speed, delay) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.3, 1) * speed;
      fx.parts.push({ kind: 'rect', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(30, 60), max: 60, size: rnd(3, 6), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: pick(RY.PALETTE.confetti), drag: 0.93, delay });
    }
  }

  function land(e) {
    ring(e.x, e.y, e.radius, '243,232,201', 22); ring(e.x, e.y, e.radius * 1.3, '83,240,216', 20, 3);
    dust(e.x, e.y, 16, 3.4); chunks(e.x, e.y, 12, 4, 0, ['#cdbf96', '#f3e8c9', '#f26b3a']);
    bloom(e.x, e.y, 46, 10);
    addDecal({ kind: 'scorch', x: e.x, y: e.y, r: e.radius * 0.7, rot: Math.random() * TAU });
    fx.shake = Math.max(fx.shake, 13);
  }

  function teleportFx(e) {
    fx.ghosts.push({ x: e.fx, y: e.fy, hull: e.hull || 0, life: 22, max: 22, fold: true });
    const n = 16;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      fx.parts.push({ kind: 'rect', x: lerp(e.fx, e.x, k) + rnd(-7, 7), y: lerp(e.fy, e.y, k) + rnd(-7, 7), vx: rnd(-0.5, 0.5), vy: rnd(-0.5, 0.5), life: rnd(16, 34), max: 34, size: rnd(2.5, 5), rot: Math.random() * TAU, vr: rnd(-0.4, 0.4), color: pick(PAPER), drag: 0.95 });
    }
    ring(e.fx, e.fy, 30, '83,240,216', 12);
    ring(e.x, e.y, 54, '83,240,216', 18); ring(e.x, e.y, 34, '255,240,200', 14, 2);
    bloom(e.x, e.y, 44, 10); spark(e.x, e.y, 12, '#53f0d8', 3.4, 16);
    fx.shake = Math.max(fx.shake, 4);
  }

  R.consume = function (events, sim) {
    for (const e of events) {
      switch (e.type) {
        case 'fire':
          fx.parts.push({ kind: 'flash', x: e.x, y: e.y, life: 5, max: 5, size: e.kind === 'boss' || e.kind === 'mortar' ? 14 : 9 });
          spark(e.x, e.y, 4, '#ffe9a8', 2.6, 8);
          break;
        case 'ricochet': spark(e.x, e.y, 6, '#ffd77a', 3, 12); break;
        case 'shellDie': spark(e.x, e.y, 4, '#f3e8c9', 2, 10); break;
        case 'shellHit': spark(e.x, e.y, 6, '#ffffff', 3, 10); break;
        case 'cancel': spark(e.x, e.y, 8, '#fffaf0', 3, 12); smoke(e.x, e.y, 2, 5); break;
        case 'deflect': spark(e.x, e.y, 8, '#cfe4ff', 3.4, 14); break;
        case 'explosion': {
          const big = !e.small;
          fx.parts.push({ kind: 'ring', x: e.x, y: e.y, life: 24, max: 24, size: e.radius });
          fx.parts.push({ kind: 'ring', x: e.x, y: e.y, life: 16, max: 16, size: e.radius * 0.6 });
          fx.parts.push({ kind: 'flash', x: e.x, y: e.y, life: 9, max: 9, size: e.radius * 0.9 });
          confetti(e.x, e.y, big ? 26 : 14, big ? 6 : 4.5);
          smoke(e.x, e.y, big ? 8 : 4, big ? 12 : 8);
          addDecal({ kind: 'scorch', x: e.x, y: e.y, r: e.radius * (big ? 0.7 : 0.8), rot: Math.random() * TAU });
          fx.shake = Math.max(fx.shake, big ? 9 : 5);
          break;
        }
        case 'tankDestroyed':
          confetti(e.x, e.y, e.boss ? 40 : 22, 5.5, [e.color, '#f3e8c9', '#2a2f3d']);
          addDecal({ kind: 'x', x: e.x, y: e.y, r: e.boss ? 18 : 12, rot: Math.random() * 0.6 - 0.3 });
          fx.shake = Math.max(fx.shake, e.boss ? 14 : 7);
          break;
        case 'bossHit': spark(e.x, e.y, 14, '#e8b923', 4, 18); fx.shake = Math.max(fx.shake, 6); break;
        case 'wallBreak': confetti((e.cx + 0.5) * CELL, (e.cy + 0.5) * CELL, 8, 4, ['#e2674f', '#f08a6c', '#a8412e']); break;
        case 'mineLaid': smoke(e.x, e.y, 2, 5); break;
        case 'mortarLand': spark(e.x, e.y, 6, '#d9b8ff', 3, 14); break;
        case 'split': confetti(e.x, e.y, 14, 4, ['#a8cc3c', '#c8e66a', '#f3e8c9']); break;
        case 'transform':
          if (e.dir > 0) spark(e.x, e.y, 10, '#53f0d8', 2.4, 16);
          else { ring(e.x, e.y, 46, '83,240,216', 16); spark(e.x, e.y, 14, '#f3e8c9', 3, 14); fx.shake = Math.max(fx.shake, 3); }
          break;
        case 'shockRing': shockRing(e); break;
        case 'superMissile': superMissile(e, sim); break;
        case 'jump': dust(e.x, e.y, 7, 1.6); ring(e.x, e.y, 30, '210,200,170', 16); spark(e.x, e.y, 8, '#53f0d8', 2.6, 14); break;
        case 'land': land(e); break;
        case 'teleport': teleportFx(e); break;
        case 'grappleFire': spark(e.x + Math.cos(e.ang) * 20, e.y + Math.sin(e.ang) * 20, 6, '#f3e8c9', 2.4, 10); break;
        case 'grappleAttach':
          spark(e.x, e.y, 16, '#ffe08a', 4.2, 16); spark(e.x, e.y, 8, '#ffffff', 2.4, 10);
          fx.parts.push({ kind: 'flash', x: e.x, y: e.y, life: 7, max: 7, size: 18 }); ring(e.x, e.y, 24, '255,224,138', 12);
          fx.shake = Math.max(fx.shake, 4);
          break;
        case 'grappleMiss': spark(e.x, e.y, 5, '#f3e8c9', 2, 10); break;
        case 'crush':
          confetti(e.x, e.y, 24, 6, ['#f26b3a', '#f3e8c9', '#53f0d8']); ring(e.x, e.y, 44, '255,236,190', 16);
          fx.parts.push({ kind: 'bloom', x: e.x, y: e.y, life: 12, max: 12, size: 54 }); fx.shake = Math.max(fx.shake, 9);
          break;
        case 'pipLost': spark(e.x, e.y, 14, '#53f0d8', 4, 16); ring(e.x, e.y, 50, '83,240,216', 14); fx.shake = Math.max(fx.shake, 6); fx.flash = Math.max(fx.flash, 0.18); break;
        case 'pipGain': spark(e.x, e.y, 8, '#53f0d8', 2.4, 16); break;
        default: if (e.type.startsWith('exp') && RY.RenderExp) RY.RenderExp.consume(e, sim); else { if (RY.RenderLumen) RY.RenderLumen.consume(e, sim); if (RY.RenderWyrm) RY.RenderWyrm.consume(e, sim); if (RY.RenderE2 && e.type.startsWith('e2')) RY.RenderE2.consume(e, sim); } break;
      }
    }
  };

  R.update = function (sim) {
    fx.time++;
    fx.shake *= 0.87; if (fx.shake < 0.2) fx.shake = 0;
    fx.flash *= 0.87; if (fx.flash < 0.01) fx.flash = 0;
    fx.sx = (Math.random() * 2 - 1) * fx.shake; fx.sy = (Math.random() * 2 - 1) * fx.shake;
    for (const p of fx.parts) {
      if (p.delay > 0) { p.delay--; continue; }
      if (p.kind === 'cb') { p.fn(); p.life = 0; continue; }
      p.x += p.vx || 0; p.y += p.vy || 0;
      if (p.drag) { p.vx *= p.drag; p.vy *= p.drag; }
      if (p.rot != null) p.rot += p.vr;
      if (p.vz != null) {
        p.z += p.vz; p.vz -= p.g;
        if (p.z < 0) { p.z = 0; p.vz = -p.vz * 0.3; p.vx *= 0.6; p.vy *= 0.6; if (p.vz < 0.8) { p.vz = 0; p.life = Math.min(p.life, 14); } }
      }
      if (p.grow) p.size += p.grow;
      p.life--;
    }
    fx.parts = fx.parts.filter((p) => p.life > 0);
    if (fx.parts.length > 1100) fx.parts.splice(0, fx.parts.length - 1100);
    for (const m of fx.marks) m.life--;
    fx.marks = fx.marks.filter((m) => m.life > 0);
    for (const g of fx.ghosts) g.life--;
    fx.ghosts = fx.ghosts.filter((g) => g.life > 0);
    if (!sim) return;
    const pl = sim.player;
    if (pl && pl.alive && pl.xf > 0) {
      if (pl.xf < 1 && fx.time % 2 === 0) {
        const a = Math.random() * TAU, v = rnd(1.2, 3);
        fx.parts.push({ kind: 'rect', x: pl.x, y: pl.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 26, max: 26, size: rnd(2.5, 4.5), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: pick(PAPER), drag: 0.93 });
      }
      if (pl.xf >= 1 && Math.hypot(pl.vx, pl.vy) > 2.3 && fx.time % 2 === 0) fx.ghosts.push({ x: pl.x, y: pl.y - pl.z, hull: pl.hull, life: 9, max: 9 });
    }
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      const l = fx.last[t.id];
      if (!l) { fx.last[t.id] = { x: t.x, y: t.y }; continue; }
      if (Math.hypot(t.x - l.x, t.y - l.y) > 6) {
        if (!(t.xf > 0.5) && !(RY.RenderWyrm && RY.RenderWyrm.owns(t))) {
          const nx = -Math.sin(t.hull) * t.r * 0.78, ny = Math.cos(t.hull) * t.r * 0.78;
          fx.marks.push({ x: t.x + nx, y: t.y + ny, life: 420 }, { x: t.x - nx, y: t.y - ny, life: 420 });
          if (fx.marks.length > 320) fx.marks.splice(0, 2);
        }
        l.x = t.x; l.y = t.y;
      }
    }
    for (const s of sim.shells) if (fx.time % 2 === 0) fx.parts.push({ kind: 'smoke', x: s.x - s.vx * 0.5, y: s.y - s.vy * 0.5, vx: 0, vy: 0, life: 20, max: 20, size: 3, drag: 1, thin: true });
    if (RY.RenderLumen) RY.RenderLumen.update(sim);
    if (RY.RenderWyrm) RY.RenderWyrm.update(sim);
    if (RY.RenderE2) RY.RenderE2.update(sim);
    if (sim.exp && RY.RenderExp) RY.RenderExp.update(sim);
  };

  function drawTank(ctx, t) { if (RY.RenderE2 && RY.RenderE2.owns(t)) RY.RenderE2.draw(ctx, t, drawTank0); else drawTank0(ctx, t); }
  function drawTank0(ctx, t) {
    const d = t.def, r = t.r, L = r * 1.9, col = d.color, dark = d.dark;
    ctx.fillStyle = RY.PALETTE.shadow;
    ctx.beginPath(); ctx.ellipse(t.x + 4, t.y + 6, r * 1.3, r * 1.05, t.hull, 0, TAU); ctx.fill();

    ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.hull);
    const tw = r * 0.55;
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#20242f'; rr(ctx, -L / 2, s * r * 0.8 - tw / 2, L, tw, tw * 0.45); ctx.fill();
      ctx.fillStyle = '#3b4252';
      const off = t.tread % 6;
      for (let x = -L / 2 + 2 + off; x < L / 2 - 2; x += 6) ctx.fillRect(x, s * r * 0.8 - tw / 2 + 1.5, 2, tw - 3);
    }
    rr(ctx, -L * 0.42, -r * 0.64, L * 0.84, r * 1.28, r * 0.38);
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = dark; ctx.stroke();

    switch (t.type) {
      case 'player':
        ctx.fillStyle = '#fffaf0'; rr(ctx, -L * 0.4, -r * 0.13, L * 0.8, r * 0.26, 2); ctx.fill(); break;
      case 'sentry':
        ctx.fillStyle = dark; for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { ctx.beginPath(); ctx.arc(x * L * 0.3, y * r * 0.45, 1.8, 0, TAU); ctx.fill(); }
        break;
      case 'drifter':
        ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-L * 0.4, 0); ctx.lineTo(-L * 0.62, -r * 0.5); ctx.stroke();
        ctx.fillStyle = '#e8b923'; ctx.beginPath(); ctx.arc(-L * 0.62, -r * 0.5, 2.2, 0, TAU); ctx.fill(); break;
      case 'twin':
        ctx.fillStyle = dark; ctx.fillRect(-L * 0.38, -r * 0.5, 3, r); ctx.fillRect(L * 0.1, -r * 0.5, 3, r); break;
      case 'sapper': {
        ctx.save(); rr(ctx, -L * 0.42, -r * 0.64, L * 0.84, r * 1.28, r * 0.38); ctx.clip();
        ctx.fillStyle = '#2a2418';
        for (let x = -L * 0.5; x < L * 0.5; x += 8) { ctx.beginPath(); ctx.moveTo(x, -r); ctx.lineTo(x + 4, -r); ctx.lineTo(x + 4 + r * 2, r); ctx.lineTo(x + r * 2, r); ctx.fill(); }
        ctx.restore();
        ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(-L * 0.46, 0, 3.5, 0, TAU); ctx.fill(); break;
      }
      case 'lobber':
        ctx.fillStyle = dark; ctx.beginPath(); ctx.arc(-L * 0.2, 0, r * 0.3, 0, TAU); ctx.fill(); break;
      case 'mirror':
        ctx.strokeStyle = '#e8f6ff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-L * 0.35, -r * 0.5); ctx.lineTo(0, r * 0.5); ctx.lineTo(L * 0.35, -r * 0.5); ctx.stroke(); break;
      case 'bulwark':
        ctx.fillStyle = dark; ctx.fillRect(-L * 0.38, -r * 0.5, L * 0.76, 3); ctx.fillRect(-L * 0.38, r * 0.5 - 3, L * 0.76, 3); break;
      case 'charger':
        ctx.fillStyle = dark; ctx.beginPath(); ctx.moveTo(L * 0.4, -r * 0.62); ctx.lineTo(L * 0.72, 0); ctx.lineTo(L * 0.4, r * 0.62); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffd1d6'; ctx.beginPath(); ctx.moveTo(L * 0.5, -r * 0.2); ctx.lineTo(L * 0.62, 0); ctx.lineTo(L * 0.5, r * 0.2); ctx.fill(); break;
      case 'splitter': case 'mite':
        ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -r * 0.64); ctx.lineTo(0, r * 0.64); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(-L * 0.42, -r * 0.64, L * 0.42, r * 1.28); break;
      case 'warden':
        ctx.strokeStyle = '#e8b923'; ctx.lineWidth = 2.5;
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const x = sx * L * 0.42, y = sy * r * 0.64;
          ctx.beginPath(); ctx.moveTo(x - sx * 8, y); ctx.lineTo(x, y); ctx.lineTo(x, y - sy * 8); ctx.stroke();
        }
        break;
      default: break;
    }
    ctx.restore();

    ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.turret);
    const rc = t.recoil * 5;
    let bl = r * 1.55, bw = 5;
    if (t.type === 'lobber') { bl = r * 1.05; bw = 11; } else if (t.type === 'sentry') bw = 7; else if (t.type === 'warden') bw = 8; else if (t.type === 'mite') bw = 3;
    ctx.fillStyle = dark;
    if (t.type === 'twin') { rr(ctx, 0, -r * 0.4, bl - rc, 4, 1.5); ctx.fill(); rr(ctx, 0, r * 0.4 - 4, bl - rc, 4, 1.5); ctx.fill(); }
    else { rr(ctx, 0, -bw / 2, bl - rc, bw, 2); ctx.fill(); ctx.fillStyle = '#12151d'; ctx.fillRect(bl - rc - 2, -bw / 2 - 1, 3, bw + 2); }
    if (t.type === 'bulwark') {
      ctx.strokeStyle = 'rgba(8,12,24,0.4)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(2, 2, r * 0.98, -d.shield, d.shield); ctx.stroke();
      ctx.strokeStyle = '#eef3fa'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, r * 0.98, -d.shield, d.shield); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * 1.02, -d.shield * 0.8, d.shield * 0.8); ctx.stroke();
    }
    const tr = t.type === 'lobber' ? r * 0.68 : r * 0.55;
    ctx.fillStyle = col;
    if (t.type === 'mirror') {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.lineTo(Math.cos(a) * tr * 1.1, Math.sin(a) * tr * 1.1); }
      ctx.closePath(); ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(tr * 1.1, 0); ctx.lineTo(tr * 0.55, tr * 0.95); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(80,140,190,0.35)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-tr * 0.55, tr * 0.95); ctx.lineTo(-tr * 1.1, 0); ctx.closePath(); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, tr, 0, TAU); ctx.fill(); ctx.strokeStyle = dark; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(-tr * 0.25, -tr * 0.25, tr * 0.5, 0, TAU); ctx.fill();
    }
    if (t.type === 'player') { ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(0, 0, tr * 0.28, 0, TAU); ctx.fill(); }
    if (t.type === 'warden') { ctx.strokeStyle = '#e8b923'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, tr * 0.8, 0, TAU); ctx.stroke(); }
    ctx.restore();

    if (t.def.boss) {
      for (let i = 0; i < t.maxHp; i++) {
        const px = t.x + (i - (t.maxHp - 1) / 2) * 12, py = t.y - r - 12;
        ctx.beginPath(); ctx.arc(px, py, 4, 0, TAU);
        if (i < t.hp) { ctx.fillStyle = '#e8b923'; ctx.fill(); ctx.strokeStyle = '#fff3c4'; } else { ctx.strokeStyle = 'rgba(232,185,35,0.5)'; }
        ctx.lineWidth = 1.5; ctx.stroke();
      }
    }
  }
  R.drawTank = drawTank; R.drawTankBase = drawTank0;

  // ---------- Colossus ----------
  const K = { coral: '#f26b3a', coralD: '#b8431d', coralL: '#f9a07a', cream: '#f3e8c9', creamD: '#cdbf96', ink: '#141b2b', teal: '#53f0d8', tealD: '#1d6f6a', gold: '#ffe08a' };
  const mix = (a, b, k) => `rgb(${Math.round(lerp(a[0], b[0], k))},${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))})`;
  const RGB_CORAL = [242, 107, 58], RGB_CREAM = [243, 232, 201];
  const wing = (s) => [[[-10.4, 3 * s], [0, 3 * s], [10.4, 3 * s], [10.4, 8.3 * s], [0, 8.3 * s], [-10.4, 8.3 * s]], [[-9, 4 * s], [0, 6.5 * s], [10, 3 * s], [9.5, 10.5 * s], [0, 15 * s], [-8.5, 11.5 * s]]];
  const PL = {
    keel: [[[-10.4, -3], [0, -3], [10.4, -3], [10.4, 3], [0, 3], [-10.4, 3]], [[-9, -4], [0, -6.5], [10, -3], [10, 3], [0, 6.5], [-9, 4]]],
    wingL: wing(-1), wingR: wing(1),
    prow: [[[7.5, -3], [10.4, -3], [10.4, 3], [7.5, 3]], [[8, -3], [17.5, -0.6], [17.5, 0.6], [8, 3]]],
    rear: [[[-10.4, -8.3], [-8, -8.3], [-8, 8.3], [-10.4, 8.3]], [[-8.5, -4], [-14.5, -6.5], [-14.5, 6.5], [-8.5, 4]]]
  };
  const blend = (pair, k) => pair[0].map((p, i) => [lerp(p[0], pair[1][i][0], k), lerp(p[1], pair[1][i][1], k)]);

  function pathPts(ctx, pts) { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); }
  function facet(ctx, pts, base, edge) {
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p[0]; cy += p[1]; }
    cx /= pts.length; cy /= pts.length;
    pathPts(ctx, pts); ctx.fillStyle = base; ctx.fill();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      ctx.fillStyle = i % 2 ? 'rgba(40,12,20,0.24)' : 'rgba(255,255,255,0.26)';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.closePath(); ctx.fill();
    }
    pathPts(ctx, pts); ctx.strokeStyle = edge || '#6b2410'; ctx.lineWidth = 1; ctx.lineJoin = 'round'; ctx.stroke();
  }
  function strip(ctx, x0, y0, x1, y1, w, fill, cleat) {
    const d = Math.hypot(x1 - x0, y1 - y0);
    if (d < 0.05) return;
    ctx.save(); ctx.translate(x0, y0); ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
    ctx.fillStyle = fill; rr(ctx, 0, -w / 2, d, w, Math.min(1.4, w * 0.4)); ctx.fill();
    if (cleat) {
      ctx.strokeStyle = cleat; ctx.lineWidth = 0.7; ctx.beginPath();
      for (let x = 1.6; x < d - 1; x += 2.6) { ctx.moveTo(x, -w / 2 + 0.7); ctx.lineTo(x, w / 2 - 0.7); }
      ctx.stroke();
    }
    ctx.restore();
  }
  // two-bone reach: returns elbow and wrist for a shoulder, target and lengths; bend picks the elbow side
  function reach(sx, sy, tx, ty, l1, l2, bend) {
    const dx = tx - sx, dy = ty - sy, a = Math.atan2(dy, dx);
    const dd = Math.max(Math.abs(l1 - l2) + 0.05, Math.min(l1 + l2 - 0.05, Math.hypot(dx, dy)));
    const A = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + dd * dd - l2 * l2) / (2 * l1 * dd))));
    return { ex: sx + Math.cos(a + bend * A) * l1, ey: sy + Math.sin(a + bend * A) * l1, wx: sx + Math.cos(a) * dd, wy: sy + Math.sin(a) * dd };
  }
  function limb(ctx, sx, sy, r, w, c1, c2, pulse) {
    strip(ctx, sx, sy, r.ex, r.ey, w, c1); strip(ctx, r.ex, r.ey, r.wx, r.wy, w * 0.86, c2);
    ctx.strokeStyle = `rgba(83,240,216,${0.45 + 0.4 * pulse})`; ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(r.ex, r.ey); ctx.lineTo(r.wx, r.wy); ctx.stroke();
    ctx.strokeStyle = K.coralD; ctx.lineWidth = 0.6;
    for (const [x0, y0, x1, y1, ww] of [[sx, sy, r.ex, r.ey, w], [r.ex, r.ey, r.wx, r.wy, w * 0.86]]) {
      const d = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / d * ww / 2, ny = (x1 - x0) / d * ww / 2;
      ctx.beginPath(); ctx.moveTo(x0 + nx, y0 + ny); ctx.lineTo(x1 + nx, y1 + ny); ctx.moveTo(x0 - nx, y0 - ny); ctx.lineTo(x1 - nx, y1 - ny); ctx.stroke();
    }
    ctx.fillStyle = K.cream; ctx.strokeStyle = K.coralD; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(r.ex, r.ey, w * 0.58, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = K.teal; ctx.beginPath(); ctx.arc(r.ex, r.ey, w * 0.22, 0, TAU); ctx.fill();
  }
  function claw(ctx, open, a) {
    ctx.save(); ctx.rotate(a);
    ctx.fillStyle = K.cream; ctx.strokeStyle = K.coralD; ctx.lineWidth = 0.8;
    ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); ctx.stroke();
    for (const sg of [-1, 1]) {
      const sp = 0.5 + open * 2.6;
      ctx.beginPath(); ctx.moveTo(1, sg * 1.6); ctx.lineTo(6.2, sg * sp); ctx.lineTo(8.6, sg * (sp - 1.5 - open * 0.4)); ctx.lineTo(6.4, sg * (sp - 1.7)); ctx.lineTo(1.4, sg * 0.3); ctx.closePath();
      ctx.fillStyle = K.coral; ctx.fill(); ctx.stroke();
      ctx.strokeStyle = K.teal; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(6.6, sg * (sp - 0.4)); ctx.lineTo(8.3, sg * (sp - 1.4 - open * 0.4)); ctx.stroke();
      ctx.strokeStyle = K.coralD; ctx.lineWidth = 0.8;
    }
    ctx.fillStyle = K.teal; ctx.beginPath(); ctx.arc(0, 0, 0.9, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // t: tank-like state (x, y, hull, turret, tread, vx, vy, recoil, z, xf, grap). o: { xf, alpha, sqx, sqy }
  R.drawColossus = function (ctx, t, o) {
    o = o || {};
    const xf = o.xf != null ? o.xf : t.xf, T = fx.time;
    const pPl = sst(xf, 0.02, 0.3), pLg = sst(xf, 0.12, 0.5), pLg2 = sst(xf, 0.3, 0.6), pA1 = sst(xf, 0.3, 0.62), pA2 = sst(xf, 0.45, 0.78);
    const pRise = sst(xf, 0.45, 0.8), pBr = sst(xf, 0.62, 0.92), pCore = sst(xf, 0.58, 0.7), pLift = sst(xf, 0.25, 0.9), pCl = sst(xf, 0.65, 0.85);
    const Sc = 1 + (DC.SCALE - 1) * sst(xf, 0.1, 0.88), z = t.z || 0, tuck = clamp01(z / 28);
    const spd = Math.hypot(t.vx || 0, t.vy || 0), mv = clamp01(spd / 2.4) * (1 - tuck);
    const bob = Math.sin(T * 0.08) * 1.2 * (1 - mv) + Math.abs(Math.sin((t.tread || 0) * 0.11)) * 1.8 * mv;
    const lift = pLift * (7 + bob) + z, sz = Sc * (1 + z / 170);
    const pulse = 0.5 + 0.5 * Math.sin(T * 0.13), flick = t.iframes > 12 && !o.noFlicker && ((T >> 1) & 1) ? 0.55 : 1;
    const cH = Math.cos(t.hull), sH = Math.sin(t.hull);
    const toW = (lx, ly) => ({ x: t.x + (lx * cH - ly * sH) * sz, y: t.y - lift + (lx * sH + ly * cH) * sz });
    const sqx = o.sqx || 1, sqy = o.sqy || 1;

    ctx.save(); ctx.globalAlpha = (o.alpha != null ? o.alpha : 1) * flick;
    const sh = 1 - Math.min(0.55, z / 120), shr = 1 - z / 260;
    ctx.fillStyle = `rgba(8,12,24,${0.38 * sh * (0.55 + 0.45 * pPl)})`;
    ctx.beginPath(); ctx.ellipse(t.x + 4 + lift * 0.3, t.y + 6 + lift * 0.55, 17 * Sc * shr, 14 * Sc * shr, t.hull, 0, TAU); ctx.fill();
    ctx.translate(t.x, t.y - lift); ctx.scale(sqx * sz, sqy * sz); ctx.rotate(t.hull);

    // legs: the treads swing out and split into stepping outriggers
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const ph = (t.tread || 0) * 0.22 + (sx * sy > 0 ? 0 : Math.PI), stepA = Math.sin(ph) * 3.4 * mv, liftF = Math.max(0, Math.cos(ph)) * mv;
      const H = [lerp(0, 4.5 * sx, pLg), lerp(10.4 * sy, 6.5 * sy, pLg)];
      const Kn = [lerp(12.35 * sx, H[0] + 0.55 * sx * 8.5, pLg), lerp(10.4 * sy, H[1] + 0.83 * sy * 8.5, pLg)];
      let F = [Kn[0] + (3.2 * sx) * pLg2 + stepA * pLg2, Kn[1] + 6.2 * sy * pLg2 - liftF * 1.4 * sy * pLg2];
      F = [lerp(F[0], H[0] * 1.1, 0.55 * tuck), lerp(F[1], H[1] * 1.1, 0.55 * tuck)];
      const w1 = lerp(7.15, 5.8, pLg);
      strip(ctx, H[0], H[1], Kn[0], Kn[1], w1, '#20242f', '#3b4252');
      if (pLg2 > 0.02) {
        strip(ctx, Kn[0], Kn[1], F[0], F[1], 4.8 * pLg2 + 0.4, '#2a2f3d', '#454d60');
        const fa = Math.atan2(F[1] - Kn[1], F[0] - Kn[0]), fs = 1 + liftF * 0.25;
        ctx.save(); ctx.translate(F[0], F[1]); ctx.rotate(fa); ctx.scale(fs * pLg2, fs * pLg2);
        ctx.fillStyle = '#20242f'; rr(ctx, -2.6, -4, 8, 8, 2); ctx.fill();
        ctx.fillStyle = K.coral; rr(ctx, -1.6, -3, 5, 6, 1.4); ctx.fill();
        ctx.strokeStyle = K.cream; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(-0.4, -2.2); ctx.lineTo(-0.4, 2.2); ctx.moveTo(1.4, -2.2); ctx.lineTo(1.4, 2.2); ctx.stroke();
        ctx.restore();
      }
      if (pLg2 > 0.2) {
        ctx.fillStyle = K.cream; ctx.strokeStyle = K.coralD; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(Kn[0] + 3.2, Kn[1]); ctx.lineTo(Kn[0], Kn[1] + 3.2); ctx.lineTo(Kn[0] - 3.2, Kn[1]); ctx.lineTo(Kn[0], Kn[1] - 3.2); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = `rgba(83,240,216,${0.5 + 0.5 * pulse})`; ctx.beginPath(); ctx.arc(Kn[0], Kn[1], 1, 0, TAU); ctx.fill();
      }
    }

    // plates: the hull splits along its fold lines and the wings swing out
    const wc = mix(RGB_CORAL, RGB_CREAM, pPl * 0.9);
    facet(ctx, blend(PL.wingL, pPl), wc, K.coralD); facet(ctx, blend(PL.wingR, pPl), wc, K.coralD);
    facet(ctx, blend(PL.rear, pPl), K.coralD, '#7a2a12');
    facet(ctx, blend(PL.keel, pPl), K.coral, K.coralD);
    facet(ctx, blend(PL.prow, pPl), mix(RGB_CORAL, RGB_CREAM, pPl), K.coralD);
    if (pPl > 0.05) {
      ctx.save(); ctx.shadowColor = K.teal; ctx.shadowBlur = 5; ctx.strokeStyle = `rgba(83,240,216,${(0.45 + 0.45 * pulse) * pPl})`; ctx.lineWidth = 0.9;
      pathPts(ctx, blend(PL.keel, pPl)); ctx.stroke();
      ctx.lineWidth = 0.6; ctx.strokeStyle = `rgba(83,240,216,${(0.25 + 0.3 * pulse) * pPl})`;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 5.5 * s * pPl); ctx.lineTo(0, lerp(8.3, 12, pPl) * s); ctx.moveTo(-8 * pPl, 3.5 * s * pPl); ctx.lineTo(-7.5 * pPl, lerp(8.3, 9.5, pPl) * s); ctx.stroke(); }
      ctx.restore();
    }

    // arms
    const aim = (t.turret || 0) - t.hull, gr = t.grap, rec = t.recoil || 0;
    const l1 = 9 * (0.35 + 0.65 * pA1), l2 = 8.5 * pA2;
    let muzzle = null, wristL = null;
    if (pA1 > 0.03) {
      const sw = Math.sin((t.tread || 0) * 0.22) * 2.4 * mv, idle = Math.sin(T * 0.05) * 0.5;
      // right: shoulder cannon
      const wr = [lerp(-5, 11 + sw - Math.cos(aim) * rec * 3.5, pA1), lerp(8.5, 19 + idle - Math.sin(aim) * rec * 3.5, pA1)];
      const ar = reach(2, 10.5, wr[0], wr[1], l1, Math.max(0.1, l2), 1);
      limb(ctx, 2, 10.5, ar, 4.2, K.cream, K.coral, pulse);
      // left: grapple claw
      let tl = [11 - sw, -19 - idle], ca = -0.55 + Math.sin(T * 0.06) * 0.08, open = 0.45;
      if (gr) {
        const ga = (gr.ang || 0) - t.hull;
        tl = [2 + Math.cos(ga) * 17, -10.5 + Math.sin(ga) * 17]; ca = ga; open = gr.state === 'out' ? 1 : 0.1;
      }
      tl = [lerp(-5, tl[0], pA1), lerp(-8.5, tl[1], pA1)];
      const al = reach(2, -10.5, tl[0], tl[1], l1, Math.max(0.1, l2), -1);
      limb(ctx, 2, -10.5, al, 4.2, K.cream, K.coral, pulse);
      wristL = toW(al.wx, al.wy);
      if (pA2 > 0.25 && !gr) {
        ctx.save(); ctx.translate(al.wx, al.wy); ctx.scale(pCl * 1.4, pCl * 1.4); claw(ctx, open, ca); ctx.restore();
      }
      // cannon
      if (pA2 > 0.2) {
        ctx.save(); ctx.translate(ar.wx, ar.wy); ctx.rotate(aim);
        const bl = 11 + 14 * pBr - rec * 4;
        ctx.fillStyle = 'rgba(8,12,24,0.3)'; rr(ctx, -4 + 1, -4.6 + 1.6, 12, 9.2, 2); ctx.fill();
        ctx.fillStyle = K.creamD; rr(ctx, 4, -3, bl - 6, 6, 1.2); ctx.fill();
        ctx.strokeStyle = '#6b2410'; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.fillStyle = K.cream; rr(ctx, 8, -2.2, bl - 9.5, 4.4, 1); ctx.fill(); ctx.stroke();
        ctx.fillStyle = K.coralD; ctx.fillRect(10, -3.2, 1.6, 6.4);
        ctx.fillStyle = K.coral; rr(ctx, -4, -4.6, 12, 9.2, 2.4); ctx.fill(); ctx.strokeStyle = '#6b2410'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.28)'; rr(ctx, -4, -4.6, 12, 4, 2); ctx.fill();
        ctx.strokeStyle = `rgba(83,240,216,${0.55 + 0.45 * pulse})`; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-2.5, 0); ctx.lineTo(6, 0); ctx.stroke();
        ctx.save(); ctx.shadowColor = K.teal; ctx.shadowBlur = 6 + rec * 10; ctx.strokeStyle = K.teal; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(bl - 0.8, 0, 2.6, -1.2, 1.2); ctx.stroke(); ctx.restore();
        if (rec > 0.15) { ctx.fillStyle = `rgba(255,244,214,${rec})`; ctx.beginPath(); ctx.arc(bl + 4, 0, 4 + rec * 7, 0, TAU); ctx.fill(); }
        ctx.restore();
        muzzle = toW(ar.wx + Math.cos(aim) * (bl + 2.5), ar.wy + Math.sin(aim) * (bl + 2.5));
      }
    }
    if (!o.ghost) { t.rigMuzzle = muzzle || toW(8, 0); t.rigWrist = wristL || toW(2, -9); }

    // dorsal plate and core
    const dr = lerp(7.2, 5.6, pRise);
    const hex = (r, ox, oy) => { const pts = []; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.26; pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]); } return pts; };
    if (pRise > 0.05) { ctx.fillStyle = 'rgba(8,12,24,0.3)'; pathPts(ctx, hex(dr, 1.4 * pRise, 1.8 * pRise)); ctx.fill(); }
    facet(ctx, hex(dr, -0.5 * pRise, -0.6 * pRise), mix(RGB_CORAL, RGB_CREAM, pRise), K.coralD);
    if (pCore > 0.02) {
      const gr2 = ctx.createRadialGradient(0, -0.6, 0, 0, -0.6, 7.5 * pCore * (1 + 0.1 * pulse));
      gr2.addColorStop(0, 'rgba(255,250,225,0.85)'); gr2.addColorStop(0.3, 'rgba(255,224,138,0.5)'); gr2.addColorStop(0.7, 'rgba(83,240,216,0.18)'); gr2.addColorStop(1, 'rgba(83,240,216,0)');
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = gr2; ctx.beginPath(); ctx.arc(0, -0.6, 7.5 * pCore * (1 + 0.1 * pulse), 0, TAU); ctx.fill(); ctx.restore();
      ctx.strokeStyle = `rgba(83,240,216,${0.6 + 0.4 * pulse})`; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.arc(0, -0.6, dr * 0.62, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#fffbea'; ctx.strokeStyle = '#2b8f85'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.arc(0, -0.6, 2.4 * pCore, 0, TAU); ctx.fill(); ctx.stroke();
    } else { ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill(); }

    // paper scraps orbiting the core
    ctx.rotate(-t.hull);
    if (pCore > 0.3) {
      for (let i = 0; i < 7; i++) {
        const a = T * (0.035 + (i % 3) * 0.012) * (i % 2 ? -1 : 1) + i * 0.9, rad = 8.5 + (i % 3) * 2.4 + Math.sin(T * 0.05 + i) * 0.8;
        ctx.save(); ctx.translate(Math.cos(a) * rad, Math.sin(a) * rad * 0.85 - 1.5); ctx.rotate(a * 2 + i);
        ctx.fillStyle = i % 3 === 0 ? K.cream : i % 3 === 1 ? K.coral : K.teal; ctx.globalAlpha *= pCore;
        ctx.fillRect(-1.3, -0.8, 2.6, 1.6); ctx.restore();
      }
    }
    ctx.restore();
  };

  function drawGhost(ctx, g, a, sqx, sqy) {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(g.x, g.y); ctx.scale(sqx * DC.SCALE, sqy * DC.SCALE); ctx.rotate(g.hull);
    ctx.shadowColor = K.teal; ctx.shadowBlur = 8;
    for (const [pts, col] of [[blend(PL.wingL, 1), 'rgba(243,232,201,0.55)'], [blend(PL.wingR, 1), 'rgba(243,232,201,0.55)'], [blend(PL.keel, 1), 'rgba(242,107,58,0.7)'], [blend(PL.prow, 1), 'rgba(243,232,201,0.7)'], [blend(PL.rear, 1), 'rgba(184,67,29,0.7)']]) {
      pathPts(ctx, pts); ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = 'rgba(83,240,216,0.85)'; ctx.lineWidth = 0.8; ctx.stroke();
    }
    ctx.restore();
  }

  function drawGrapple(ctx, sim) {
    const p = sim.player, g = p && p.grap;
    if (!g || !p.alive) return;
    const w = p.rigWrist || { x: p.x, y: p.y };
    const x0 = w.x, y0 = w.y, x1 = g.x, y1 = g.y, L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
    if (L > 4) {
      ctx.save();
      ctx.strokeStyle = 'rgba(8,12,24,0.3)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 2, y0 + 5); ctx.lineTo(x1 + 2, y1 + 5); ctx.stroke();
      ctx.strokeStyle = 'rgba(83,240,216,0.55)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      const n = Math.max(2, Math.floor(L / 6.5));
      for (let i = 0; i <= n; i++) {
        const k = i / n, cx = lerp(x0, x1, k), cy = lerp(y0, y1, k);
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(a);
        if (i % 2) { ctx.fillStyle = K.creamD; rr(ctx, -1.8, -1.6, 3.6, 3.2, 1); } else { ctx.fillStyle = K.cream; rr(ctx, -3.6, -1.9, 7.2, 3.8, 1.8); }
        ctx.fill(); ctx.strokeStyle = K.coralD; ctx.lineWidth = 0.8; ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }
    ctx.save(); ctx.translate(g.x, g.y); ctx.scale(1.7, 1.7); claw(ctx, g.state === 'out' ? 1 : g.state === 'retract' ? 0.5 : 0.05, g.state === 'retract' ? a + Math.PI : g.ang); ctx.restore();
    if (g.state === 'reel') {
      const ux = Math.cos(p.hull), uy = Math.sin(p.hull), nx = -uy, ny = ux;
      ctx.save(); ctx.lineCap = 'round';
      for (let i = 0; i < 12; i++) {
        const off = (i - 5.5) * 6 + Math.sin(fx.time * 0.9 + i * 2) * 3, len = 36 + ((i * 37 + fx.time * 19) % 60), back = 14 + ((i * 53 + fx.time * 11) % 24);
        const sx = p.x - ux * back + nx * off, sy = p.y - uy * back + ny * off - 8;
        ctx.strokeStyle = `rgba(${i % 3 ? '243,232,201' : '83,240,216'},${0.25 + 0.4 * ((i * 7) % 5) / 5})`; ctx.lineWidth = 1 + (i % 3) * 0.6;
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx - ux * len, sy - uy * len); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawWalls(ctx, sim, D) {
    const g = sim.grid;
    ctx.fillStyle = 'rgba(8,12,24,0.4)';
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (g[y][x] === 1 || g[y][x] === 2) rr(ctx, x * CELL + 3, y * CELL + 7, CELL, CELL, 4), ctx.fill();
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      const v = g[y][x];
      if (v !== 1 && v !== 2) continue;
      const px = x * CELL, py = y * CELL, brk = v === 2;
      ctx.fillStyle = brk ? D.brkSide : D.wallSide; rr(ctx, px, py, CELL, CELL, 4); ctx.fill();
      ctx.fillStyle = brk ? D.brkTop : D.wallTop; rr(ctx, px, py - 5, CELL, CELL - 1, 4); ctx.fill();
      ctx.fillStyle = brk ? D.brk : D.wall; rr(ctx, px + 3, py - 2, CELL - 6, CELL - 7, 3); ctx.fill();
      if (brk) {
        ctx.save(); rr(ctx, px + 3, py - 2, CELL - 6, CELL - 7, 3); ctx.clip();
        ctx.strokeStyle = 'rgba(120,36,22,0.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
        for (let k = -CELL; k < CELL * 2; k += 8) { ctx.moveTo(px + k, py - 5); ctx.lineTo(px + k + CELL, py + CELL - 5); ctx.moveTo(px + k + CELL, py - 5); ctx.lineTo(px + k, py + CELL - 5); }
        ctx.stroke(); ctx.restore();
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(px + 5, py - 3); ctx.lineTo(px + CELL - 6, py - 3); ctx.stroke();
      }
    }
  }

  function drawPits(ctx, sim) {
    const g = sim.grid;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
      if (g[y][x] !== 3) continue;
      const px = x * CELL, py = y * CELL;
      ctx.fillStyle = '#0b0f1c'; ctx.fillRect(px, py, CELL, CELL);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(px, py, CELL, 7); ctx.fillRect(px, py, 5, CELL);
      ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(px, py + CELL - 2, CELL, 2); ctx.fillRect(px + CELL - 2, py, 2, CELL);
    }
  }

  function drawFloor(ctx, D) {
    const W = COLS * CELL, H = ROWS * CELL;
    ctx.fillStyle = D.floor; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = D.floor2;
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if ((x + y) % 2) ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
    ctx.strokeStyle = D.line; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = 0; x <= W; x += 20) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
    for (let y = 0; y <= H; y += 20) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
    ctx.stroke();
    ctx.strokeStyle = D.line; ctx.lineWidth = 2; ctx.beginPath();
    for (let x = 0; x <= W; x += CELL) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y <= H; y += CELL) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
  }

  function drawMine(ctx, m) {
    const rem = C.MINE.fuse - m.age, armed = m.age >= C.MINE.arm;
    const period = armed ? Math.max(5, Math.min(40, Math.round(rem * 0.12))) : 30;
    const on = armed ? (m.age % period) < period * 0.4 : (m.age % 30) < 6;
    ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.arc(m.x + 2, m.y + 3, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = '#2a2f3d'; ctx.beginPath(); ctx.arc(m.x, m.y, 8, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#555c70'; ctx.lineWidth = 2;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.beginPath(); ctx.moveTo(m.x + Math.cos(a) * 8, m.y + Math.sin(a) * 8); ctx.lineTo(m.x + Math.cos(a) * 11, m.y + Math.sin(a) * 11); ctx.stroke(); }
    ctx.fillStyle = on ? (armed ? '#ff4a3a' : '#e8b923') : '#5a2a2a';
    ctx.beginPath(); ctx.arc(m.x, m.y, 3.2, 0, TAU); ctx.fill();
    if (on && armed) { ctx.fillStyle = 'rgba(255,74,58,0.25)'; ctx.beginPath(); ctx.arc(m.x, m.y, 13, 0, TAU); ctx.fill(); }
  }

  R.drawWorld = function (ctx, sim, opts) {
    opts = opts || {};
    const D = sim.palette || RY.DISTRICTS[sim.district || 0];
    ctx.save();
    ctx.translate(fx.sx, HUD + fx.sy);
    ctx.beginPath(); ctx.rect(-6, -6, COLS * CELL + 12, ROWS * CELL + 12); ctx.clip();
    drawFloor(ctx, D);
    drawPits(ctx, sim);
    if (sim.exp && RY.RenderExp) RY.RenderExp.drawFloor(ctx, sim);
    for (const d of fx.decals) {
      if (d.kind === 'scorch') {
        ctx.fillStyle = 'rgba(8,10,20,0.28)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 0.85, d.rot, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(8,10,20,0.28)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.6, d.r * 0.5, d.rot, 0, TAU); ctx.fill();
      } else if (d.kind === 'blast') {
        ctx.fillStyle = 'rgba(8,10,20,0.3)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r, d.r * 0.88, d.rot, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(8,10,20,0.34)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.62, d.r * 0.54, d.rot, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(8,10,20,0.4)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.3, d.r * 0.26, d.rot, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(8,10,20,0.32)'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
        for (let i = 0; i < 12; i++) { const a = d.rot + i * TAU / 12 + Math.sin(d.seed + i * 5) * 0.12, r0 = d.r * 0.55, r1 = d.r * (1.05 + 0.3 * Math.abs(Math.sin(d.seed + i * 3))); ctx.moveTo(d.x + Math.cos(a) * r0, d.y + Math.sin(a) * r0); ctx.lineTo(d.x + Math.cos(a) * r1, d.y + Math.sin(a) * r1); }
        ctx.stroke();
        ctx.strokeStyle = 'rgba(243,232,201,0.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(d.x, d.y, d.r * 0.98, d.r * 0.86, d.rot, 0, TAU); ctx.stroke();
      } else {
        ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot);
        ctx.strokeStyle = 'rgba(12,14,24,0.7)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-d.r, -d.r); ctx.lineTo(d.r, d.r); ctx.moveTo(d.r, -d.r); ctx.lineTo(-d.r, d.r); ctx.stroke();
        ctx.restore();
      }
    }
    ctx.fillStyle = 'rgba(8,12,24,0.28)';
    for (const m of fx.marks) { ctx.globalAlpha = Math.min(1, m.life / 160); ctx.fillRect(m.x - 1.5, m.y - 1.5, 3, 3); }
    ctx.globalAlpha = 1;
    if (RY.RenderLumen) RY.RenderLumen.drawFloor(ctx, sim);
    if (RY.RenderWyrm) RY.RenderWyrm.drawFloor(ctx, sim);
    if (sim.sv) RY.SurvivalUI.drawFloor(ctx, sim, D);

    for (const m of sim.mortars) {
      const k = m.t / m.dur;
      ctx.strokeStyle = 'rgba(217,150,255,0.8)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(m.tx, m.ty, C.MORTAR_BLAST, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = `rgba(217,150,255,${0.1 + 0.25 * k})`; ctx.beginPath(); ctx.arc(m.tx, m.ty, C.MORTAR_BLAST * k, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e6b8ff'; ctx.beginPath(); ctx.arc(m.tx, m.ty, C.MORTAR_BLAST * k, 0, TAU); ctx.stroke();
    }
    for (const m of sim.mines) drawMine(ctx, m);
    if (RY.RenderE2) RY.RenderE2.drawFloor(ctx, sim);
    drawWalls(ctx, sim, D);
    if (sim.exp && RY.RenderExp) RY.RenderExp.drawWalls(ctx, sim);
    for (const g of fx.ghosts) {
      if (g.fold) { const k = 1 - g.life / g.max; drawGhost(ctx, g, 0.75 * (1 - k * k), 1 + k * 0.5, Math.max(0.06, 1 - k * 1.8)); }
      else drawGhost(ctx, g, 0.3 * (g.life / g.max), 1, 1);
    }
    let pl = null, plL = null, plW = null;
    for (const t of sim.tanks) {
      if (!t.alive) continue;
      if (t === sim.player && RY.RenderLumen && RY.RenderLumen.owns(t)) { plL = t; continue; }
      if (t === sim.player && RY.RenderWyrm && RY.RenderWyrm.owns(t)) { plW = t; continue; }
      if (t === sim.player && t.xf > 0) { pl = t; continue; }
      if (t.rise < 1) RY.SurvivalArt.drawRising(ctx, t, drawTank); else drawTank(ctx, t);
    }
    if (RY.RenderE2) RY.RenderE2.drawClones(ctx, sim);

    for (const s of sim.shells) {
      if (s.k2 && RY.RenderE2 && RY.RenderE2.drawShell(ctx, s)) continue;
      ctx.fillStyle = 'rgba(8,12,24,0.35)'; ctx.beginPath(); ctx.arc(s.x + 2, s.y + 4, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = s.team === 'p' ? '#fff3d6' : '#ffb27a'; ctx.beginPath(); ctx.arc(s.x, s.y, 3.4, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#2a2f3d'; ctx.lineWidth = 1; ctx.stroke();
    }
    if (pl) drawPlayerColossus(ctx, pl);
    if (plL) RY.RenderLumen.drawPlayer(ctx, plL, sim);
    if (plW) RY.RenderWyrm.drawPlayer(ctx, plW, sim);
    drawGrapple(ctx, sim);
    for (const m of sim.mortars) {
      const k = m.t / m.dur, gx = m.x + (m.tx - m.x) * k, gy = m.y + (m.ty - m.y) * k, h = Math.sin(k * Math.PI) * 110;
      ctx.fillStyle = 'rgba(8,12,24,0.4)'; ctx.beginPath(); ctx.ellipse(gx, gy, 6, 3.5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b36fc4'; ctx.beginPath(); ctx.arc(gx, gy - h, 6, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#58305f'; ctx.lineWidth = 1.5; ctx.stroke();
    }

    if (RY.RenderE2) RY.RenderE2.drawAbove(ctx, sim);
    if (RY.RenderLumen) RY.RenderLumen.drawAbove(ctx, sim);
    if (RY.RenderWyrm) RY.RenderWyrm.drawAbove(ctx, sim);
    if (sim.sv) RY.SurvivalUI.drawAbove(ctx, sim);
    if (sim.exp && RY.RenderExp) RY.RenderExp.drawAbove(ctx, sim);
    for (const p of opts.noParts ? [] : fx.parts) {
      if (p.delay > 0 || p.kind === 'cb') continue;
      const a = Math.max(0, p.life / p.max);
      switch (p.kind) {
        case 'smoke':
          ctx.fillStyle = `rgba(200,205,220,${(p.thin ? 0.3 : 0.32) * a})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (p.thin ? 1 + (1 - a) : 1 + (1 - a) * 1.4), 0, TAU); ctx.fill(); break;
        case 'dot': ctx.globalAlpha = a; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; break;
        case 'rect':
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.6); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66); ctx.restore(); break;
        case 'ring':
          ctx.strokeStyle = `rgba(255,236,190,${a})`; ctx.lineWidth = 2 + 5 * a;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 - a * a) + 2, 0, TAU); ctx.stroke(); break;
        case 'bloom': {
          const k = 1 - a, r = p.size * (0.3 + 0.7 * Math.min(1, k * 2.2)), g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a * 1.6)})`); g.addColorStop(0.35, `rgba(255,236,170,${a * 0.8})`); g.addColorStop(0.7, `rgba(255,150,70,${a * 0.35})`); g.addColorStop(1, 'rgba(255,120,60,0)');
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); ctx.restore(); break;
        }
        case 'shock': {
          const k = 1 - a, e = 1 - Math.pow(1 - k, 2.4), r = p.size * e + 2;
          ctx.fillStyle = `rgba(${p.col},${0.1 * a})`; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = `rgba(${p.col},${Math.min(1, a * 1.4)})`; ctx.lineWidth = 1.5 + 7 * a * a;
          ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke(); break;
        }
        case 'chunk':
          ctx.fillStyle = 'rgba(8,12,24,0.28)'; ctx.beginPath(); ctx.arc(p.x + 1, p.y + 2, p.size * 0.45, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.rot); ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.moveTo(-p.size * 0.6, -p.size * 0.4); ctx.lineTo(p.size * 0.7, 0); ctx.lineTo(-p.size * 0.2, p.size * 0.5); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(20,10,10,0.35)'; ctx.lineWidth = 0.7; ctx.stroke(); ctx.restore(); break;
        case 'ember':
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = Math.min(1, a * 1.8); ctx.fillStyle = p.color;
          ctx.beginPath(); ctx.arc(p.x, p.y - p.z, p.size * (0.6 + a * 0.6), 0, TAU); ctx.fill();
          ctx.globalAlpha *= 0.35; ctx.beginPath(); ctx.arc(p.x, p.y - p.z, p.size * 2.4, 0, TAU); ctx.fill(); ctx.restore(); break;
        case 'plume': {
          const k = 1 - a, al = Math.min(1, a * 2.2) * Math.min(1, k * 8 + 0.2);
          ctx.fillStyle = `rgba(70,60,74,${0.42 * al})`; ctx.beginPath(); ctx.arc(p.x + 2, p.y + 3, p.size * 1.05, 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(${Math.round(150 + 70 * a)},${Math.round(138 + 40 * a)},${Math.round(150 + 10 * a)},${0.5 * al})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(235,225,215,${0.2 * al})`; ctx.beginPath(); ctx.arc(p.x - p.size * 0.28, p.y - p.size * 0.3, p.size * 0.55, 0, TAU); ctx.fill(); break;
        }
        case 'streak': {
          const k = 1 - a, u = Math.min(1, k * 1.5), u0 = Math.max(0, u - 0.5), N = 12;
          const at = (v) => [lerp(p.x0, p.x1, v), lerp(p.y0, p.y1, v) - p.arc * 4 * v * (1 - v)];
          ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          for (const [w, c] of [[11, 'rgba(83,240,216,0.28)'], [5.5, 'rgba(210,255,248,0.75)'], [2.2, 'rgba(255,255,255,1)']]) {
            ctx.strokeStyle = c; ctx.lineWidth = w * (0.5 + 0.5 * a); ctx.beginPath();
            for (let i = 0; i <= N; i++) { const q = at(lerp(u0, u, i / N)); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
            ctx.stroke();
          }
          const h = at(u); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(h[0], h[1], 7, 0, TAU); ctx.fill(); ctx.restore(); break;
        }
        case 'flash':
          ctx.fillStyle = `rgba(255,244,214,${a * 0.9})`; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + (1 - a) * 0.5), 0, TAU); ctx.fill(); break;
        default: break;
      }
    }
    ctx.restore();
    if (RY.RenderLumen) RY.RenderLumen.drawScreen(ctx, sim);
    if (fx.flash > 0.01) { ctx.fillStyle = `rgba(255,250,235,${Math.min(1, fx.flash)})`; ctx.fillRect(0, HUD, COLS * CELL, ROWS * CELL); }
  };

  function drawPlayerColossus(ctx, t) {
    const xf = t.xf, k = t.teleT > 0 ? t.teleT / DC.TELE.anim : 0;
    if (xf < 0.6) { ctx.save(); ctx.globalAlpha = 1 - sst(xf, 0.12, 0.6); drawTank(ctx, t); ctx.restore(); }
    R.drawColossus(ctx, t, k ? { sqx: 1 + 0.45 * k, sqy: Math.max(0.1, 1 - 0.95 * k * k) } : null);
    if (k) { ctx.save(); ctx.strokeStyle = `rgba(83,240,216,${k})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(t.x, t.y, 20 + (1 - k) * 26, 0, TAU); ctx.stroke(); ctx.restore(); }
    if (xf >= 1) {
      const top = t.y - t.z - 62;
      for (let i = 0; i < DC.ARMOR; i++) {
        const px = t.x + (i - 1) * 13;
        ctx.beginPath(); ctx.moveTo(px, top - 6); ctx.lineTo(px + 5, top); ctx.lineTo(px, top + 6); ctx.lineTo(px - 5, top); ctx.closePath();
        if (i < t.armor) { ctx.fillStyle = '#53f0d8'; ctx.fill(); ctx.strokeStyle = '#eafffb'; } else { ctx.fillStyle = 'rgba(20,27,43,0.55)'; ctx.fill(); ctx.strokeStyle = 'rgba(83,240,216,0.45)'; }
        ctx.lineWidth = 1.5; ctx.stroke();
      }
      if (t.armor < DC.ARMOR) { ctx.strokeStyle = 'rgba(83,240,216,0.7)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(t.x + (t.armor - 1) * 13, top, 9, -Math.PI / 2, -Math.PI / 2 + TAU * (t.armorT / DC.ARMOR_REGEN)); ctx.stroke(); }
    }
  }

  function drawReticle(ctx, p, mx, my) {
    const T = fx.time, cd = p.cdMissile / DC.MISSILE.cd, ready = cd <= 0, x = mx, y = my - HUD;
    ctx.save(); ctx.translate(0, HUD);
    ctx.setLineDash([5, 7]); ctx.strokeStyle = 'rgba(255,250,240,0.2)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, DC.MISSILE.radius, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3;
    ctx.strokeStyle = 'rgba(8,12,24,0.45)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 27, 0, TAU); ctx.stroke();
    ctx.strokeStyle = ready ? '#53f0d8' : 'rgba(83,240,216,0.9)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 27, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - cd)); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.012);
    ctx.strokeStyle = ready ? '#fffaf0' : 'rgba(255,250,240,0.55)'; ctx.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(17, -6); ctx.lineTo(17, 0); ctx.lineTo(17, 6); ctx.moveTo(13, 0); ctx.lineTo(22, 0); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 8, 0, TAU); ctx.stroke();
    ctx.fillStyle = ready ? '#ffe08a' : '#fffaf0'; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, TAU); ctx.fill();
    ctx.restore();
  }

  R.drawCrosshair = function (ctx, p, mx, my) {
    if (p && p.alive && RY.RenderWyrm && RY.RenderWyrm.reticle(ctx, p, mx, my)) return;
    if (p && p.alive && RY.RenderLumen && RY.RenderLumen.reticle(ctx, p, mx, my)) return;
    if (p && p.alive && p.xf >= 1) { drawReticle(ctx, p, mx, my); return; }
    ctx.save(); ctx.translate(0, HUD);
    if (p && p.alive) {
      ctx.fillStyle = 'rgba(255,250,240,0.4)';
      for (let d = p.r + 24; d < p.r + 24 + 56; d += 9) { ctx.beginPath(); ctx.arc(p.x + Math.cos(p.turret) * d, p.y + Math.sin(p.turret) * d, 1.6, 0, TAU); ctx.fill(); }
    }
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3;
    ctx.beginPath(); ctx.arc(mx, my - HUD, 8, 0, TAU);
    ctx.moveTo(mx - 14, my - HUD); ctx.lineTo(mx - 5, my - HUD); ctx.moveTo(mx + 5, my - HUD); ctx.lineTo(mx + 14, my - HUD);
    ctx.moveTo(mx, my - HUD - 14); ctx.lineTo(mx, my - HUD - 5); ctx.moveTo(mx, my - HUD + 5); ctx.lineTo(mx, my - HUD + 14);
    ctx.stroke(); ctx.shadowBlur = 0;
    ctx.restore();
  };

  function drawDirectorHud(ctx, p) {
    ctx.fillStyle = K.coral; rr(ctx, 276, 12, 118, 24, 5); ctx.fill();
    ctx.fillStyle = K.cream; rr(ctx, 278, 14, 114, 20, 4); ctx.fill();
    R.text(ctx, "DIRECTOR'S CUT", 335, 29, { size: 12, align: 'center', color: K.coralD });
    if (RY.RenderWyrm && RY.RenderWyrm.hud(ctx, p)) return;
    if (RY.RenderLumen && RY.RenderLumen.hud(ctx, p)) return;
    const col = p.xf >= 1, W = COLS * CELL;
    const slots = [
      { key: 'F', name: col ? 'FOLD' : 'COLOSSUS', cd: 0, on: !p.jump && !p.grap && !(p.xf > 0 && p.xf < 1), icon: 'xf' },
      { key: 'CLICK', name: 'MISSILE', cd: p.cdMissile / DC.MISSILE.cd, on: col, icon: 'missile' },
      { key: 'SPACE', name: 'JUMP', cd: p.jump ? 1 : p.cdJump / DC.JUMP.cd, on: col, icon: 'jump' },
      { key: 'R-CLICK', name: 'TELEPORT', cd: p.cdTele / DC.TELE.cd, on: col, icon: 'tele' },
      { key: 'SHIFT/E', name: 'GRAPPLE', cd: p.grap ? 1 : p.cdGrap / DC.GRAPPLE.cd, on: col, icon: 'grapple' }
    ];
    const sw = 60, gap = 8, x0 = W / 2 - (slots.length * sw + (slots.length - 1) * gap) / 2, y0 = ROWS * CELL + HUD - 54;
    ctx.save();
    if (p.alive && p.y > ROWS * CELL - 120 && Math.abs(p.x - W / 2) < W / 2 - x0 + 60) ctx.globalAlpha = 0.25;
    ctx.fillStyle = 'rgba(10,14,26,0.62)'; rr(ctx, x0 - 10, y0 - 8, slots.length * (sw + gap) - gap + 20, 58, 10); ctx.fill();
    slots.forEach((sl, i) => {
      const x = x0 + i * (sw + gap), ready = sl.on && sl.cd <= 0;
      ctx.fillStyle = sl.on ? K.cream : 'rgba(243,232,201,0.28)'; rr(ctx, x, y0, sw, 46, 6); ctx.fill();
      if (ready) { ctx.strokeStyle = K.teal; ctx.lineWidth = 2; rr(ctx, x, y0, sw, 46, 6); ctx.stroke(); }
      ctx.save(); ctx.translate(x + sw / 2, y0 + 17); ctx.strokeStyle = sl.on ? K.coralD : 'rgba(184,67,29,0.5)'; ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      switch (sl.icon) {
        case 'xf': ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -8); ctx.lineTo(8, 0); ctx.lineTo(0, 8); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); break;
        case 'missile': ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); break;
        case 'jump': ctx.beginPath(); ctx.moveTo(-7, 3); ctx.lineTo(0, -5); ctx.lineTo(7, 3); ctx.moveTo(-7, 9); ctx.lineTo(0, 1); ctx.lineTo(7, 9); ctx.stroke(); break;
        case 'tele': ctx.beginPath(); ctx.arc(-7, 0, 2.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(5, 0); ctx.moveTo(2, -4); ctx.lineTo(6, 0); ctx.lineTo(2, 4); ctx.stroke(); break;
        default: ctx.beginPath(); ctx.moveTo(-8, 7); ctx.lineTo(4, -4); ctx.stroke(); ctx.beginPath(); ctx.arc(6, -6, 4, 0.6, 5.2); ctx.stroke();
      }
      ctx.restore();
      if (sl.cd > 0 && sl.on) {
        ctx.save(); rr(ctx, x, y0, sw, 46, 6); ctx.clip(); ctx.fillStyle = 'rgba(20,27,43,0.62)';
        ctx.beginPath(); ctx.moveTo(x + sw / 2, y0 + 23); ctx.arc(x + sw / 2, y0 + 23, 50, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, sl.cd) * -1, true); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      R.text(ctx, sl.name, x + sw / 2, y0 + 41, { size: 9.5, align: 'center', color: sl.on ? K.ink : 'rgba(20,27,43,0.5)' });
      R.text(ctx, sl.key, x + sw / 2, y0 - 1, { size: 9.5, align: 'center', color: K.cream, shadow: 'rgba(8,12,24,0.8)', sd: 1 });
    });
    ctx.restore();
  }

  R.drawDirectorHud = drawDirectorHud;

  R.drawHud = function (ctx, h) {
    const W = COLS * CELL, P = RY.PALETTE;
    ctx.fillStyle = '#10161f'; ctx.fillRect(0, 0, W, HUD);
    ctx.fillStyle = 'rgba(243,232,201,0.14)'; ctx.fillRect(0, HUD - 2, W, 2);
    R.text(ctx, `MISSION ${String(h.mission).padStart(2, '0')}`, 18, 30, { size: 20, color: P.paper });
    R.text(ctx, h.district, 150, 29, { size: 13, color: 'rgba(243,232,201,0.55)', weight: 'normal' });
    R.text(ctx, 'LIVES', 420, 29, { size: 13, color: 'rgba(243,232,201,0.55)' });
    for (let i = 0; i < Math.min(h.lives, 9); i++) {
      const x = 478 + i * 24;
      ctx.fillStyle = P.coralDark; rr(ctx, x, 14, 18, 20, 4); ctx.fill();
      ctx.fillStyle = P.coral; rr(ctx, x + 3, 16, 12, 16, 3); ctx.fill();
      ctx.fillStyle = '#fffaf0'; ctx.fillRect(x + 8, 16, 2, 16);
    }
    R.text(ctx, 'HOSTILES', 700, 29, { size: 13, color: 'rgba(243,232,201,0.55)' });
    R.text(ctx, String(h.hostiles), 782, 31, { size: 24, color: P.gold });
    if (h.p) { drawDirectorHud(ctx, h.p); }
    R.text(ctx, h.muted ? 'MUTED (M)' : 'SOUND (M)', W - 18, 29, { size: 13, align: 'right', color: h.muted ? '#e2674f' : 'rgba(243,232,201,0.55)' });
    if (h.muted) {
      ctx.strokeStyle = '#e2674f'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W - 112, 34); ctx.lineTo(W - 100, 14); ctx.stroke();
    }
  };

  R.shakeTo = function (v) { fx.shake = Math.max(fx.shake, v); };
})();
