(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, CELL = C.CELL, COLS = C.COLS, ROWS = C.ROWS, HUD = C.HUD, TAU = Math.PI * 2;
  const LU = RY.LU, LC = LU.LANCE, DC = RY.DC, R = RY.Render, fx = R.fx;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sst = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const rgba = (c, a) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
  const wrap = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };

  const BS = 0.92, LIFT = 12;
  const SHARD = ['#2b2a85', '#7b4fd6', '#fffaf0', '#ff4fd8', '#bfe6ff', '#4a3fb0'];
  const RL = { parts: [], trench: [], cracks: [], after: [], ang: 0, bank: 0, spd: 0, rib: [[], [], []], aura: 0, flare: 0, warn: 0, clocks: [], on: false, bx: 0, by: 0 };
  const RIB = 14;

  function reset() {
    RL.parts.length = 0; RL.trench.length = 0; RL.cracks.length = 0; RL.after.length = 0; RL.clocks.length = 0;
    RL.aura = 0; RL.flare = 0; RL.warn = 0; RL.on = false; RL.rib = [[], [], []];
  }

  const add = (o) => { if (RL.parts.length < 1700) RL.parts.push(o); };
  const ring = (x, y, size, col, life, delay, lw) => add({ kind: 'ring', x, y, size, col, life, max: life, delay: delay || 0, lw: lw || 7 });
  const bloom = (x, y, size, life, col, delay) => add({ kind: 'bloom', x, y, size, life, max: life, col: col || '255,170,255', delay: delay || 0 });
  function motes(x, y, n, speed, life) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.25, 1) * speed;
      add({ kind: 'mote', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.6, 1) * (life || 40), max: life || 40, size: rnd(1.2, 3), col: pick(['255,255,255', '200,230,255', '255,170,255', '170,130,255']), drag: 0.95 });
    }
  }
  function sparks(x, y, n, speed, col) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.3, 1) * speed;
      add({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(10, 22), max: 22, col: col || '255,230,255', drag: 0.92 });
    }
  }
  function shards(x, y, n, speed, delay) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.3, 1) * speed;
      add({ kind: 'shard', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(28, 60), max: 60, size: rnd(3, 7), rot: Math.random() * TAU, vr: rnd(-0.35, 0.35), color: pick(SHARD), drag: 0.93, delay: delay || 0 });
    }
  }
  function feathers(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = rnd(0.5, 4.2);
      add({ kind: 'feather', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1.2, life: rnd(60, 120), max: 120, size: rnd(7, 13), rot: Math.random() * TAU, vr: rnd(-0.12, 0.12), color: pick(['#2b2a85', '#7b4fd6', '#fffaf0', '#b69cff', '#ff4fd8']), drag: 0.95, sway: Math.random() * TAU });
    }
  }
  function crack(x, y) {
    const rays = [], n = 8 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      let a = (i / n) * TAU + rnd(-0.2, 0.2), len = rnd(40, 100), px = 0, py = 0;
      const pts = [[0, 0]];
      for (let s = 0; s < 6; s++) { a += rnd(-0.45, 0.45); const l = len / 6 * rnd(0.7, 1.3); px += Math.cos(a) * l; py += Math.sin(a) * l; pts.push([px, py]); }
      rays.push(pts);
    }
    RL.cracks.push({ x, y, rays, life: 480, max: 480 });
    if (RL.cracks.length > 14) RL.cracks.shift();
  }

  function consume(e, sim) {
    switch (e.type) {
      case 'lumenXf':
        if (e.dir > 0) { sparks(e.x, e.y, 10, 2.6, '200,160,255'); RL.flare = 0.6; }
        else { ring(e.x, e.y, 60, '190,150,255', 18, 0, 5); feathers(e.x, e.y, 14); motes(e.x, e.y, 24, 3, 36); fx.shake = Math.max(fx.shake, 3); }
        break;
      case 'lumenMorph':
        ring(e.x, e.y, 70, e.to === 'lumen' ? '190,150,255' : '83,240,216', 18, 0, 6); shards(e.x, e.y, 16, 4, 0); motes(e.x, e.y, 18, 3, 30);
        RL.flare = 0.8; fx.shake = Math.max(fx.shake, 4);
        break;
      case 'lumenRing': {
        const r = e.radius;
        ring(e.x, e.y, r * 1.05, '215,180,255', 34, 0, 9); ring(e.x, e.y, r * 0.7, '255,255,255', 26, 3, 7); ring(e.x, e.y, r * 1.25, '150,205,255', 30, 6, 5);
        bloom(e.x, e.y, 140, 20, '200,150,255');
        motes(e.x, e.y, 100, 8.5, 56); shards(e.x, e.y, 34, 7, 0); sparks(e.x, e.y, 30, 7, '230,200,255');
        crack(e.x, e.y);
        fx.shake = Math.max(fx.shake, 16); fx.flash = Math.max(fx.flash, 0.7); RL.flare = 1.6;
        break;
      }
      case 'lumenCharge': RL.flare = Math.max(RL.flare, 0.35); break;
      case 'lumenChargeCancel': sparks(e.x, e.y, 10, 2.5, '200,170,255'); break;
      case 'lumenBeamStart': {
        const nx = e.x + Math.cos(e.ang) * 40, ny = e.y + Math.sin(e.ang) * 40;
        bloom(nx, ny - LIFT, 120, 16); bloom(nx, ny - LIFT, 70, 10, '255,255,255');
        ring(nx, ny - LIFT, 70, '255,200,255', 18, 0, 6); sparks(nx, ny - LIFT, 24, 7); shards(nx, ny - LIFT, 14, 6, 0);
        fx.shake = Math.max(fx.shake, 13); fx.flash = Math.max(fx.flash, 0.4); RL.flare = 1.8;
        break;
      }
      case 'lumenBeamEnd':
        RL.after.push({ x0: e.x0, y0: e.y0 - LIFT, x1: e.x1, y1: e.y1, life: 46, max: 46 });
        bloom(e.x1, e.y1, 110, 20, '255,150,255'); ring(e.x1, e.y1, 80, '255,180,255', 20, 0, 6); motes(e.x1, e.y1, 24, 4, 40);
        RL.flare = 1.0; fx.shake = Math.max(fx.shake, 5);
        break;
      case 'lumenBoom': {
        const s = e.size || 26;
        bloom(e.x, e.y, s * 2.4, 16, '255,190,255'); ring(e.x, e.y, s * 1.3, '255,220,255', 14, 0, 4);
        sparks(e.x, e.y, 8, 5.5); shards(e.x, e.y, 5, 5, 0);
        for (let i = 0; i < 4; i++) add({ kind: 'mote', x: e.x, y: e.y, vx: rnd(-2, 2), vy: rnd(-2, 2), life: 34, max: 34, size: rnd(2, 4), col: '255,180,120', drag: 0.94 });
        fx.shake = Math.max(fx.shake, 6);
        break;
      }
      case 'lumenMelt': sparks(e.x, e.y, 18, 5.5, '255,200,120'); motes(e.x, e.y, 10, 3, 40); break;
      case 'lumenDeflect': ring(e.x, e.y, 34, '210,235,255', 14, 0, 4); sparks(e.x, e.y, 10, 4.5, '210,235,255'); RL.flare = Math.max(RL.flare, 0.55); break;
      case 'lumenAbsorb': ring(e.x, e.y, 48, '255,150,255', 14, 0, 5); sparks(e.x, e.y, 12, 4.5, '255,170,255'); RL.flare = Math.max(RL.flare, 0.9); fx.shake = Math.max(fx.shake, 5); break;
      case 'lumenCollapse':
        feathers(e.x, e.y, 46); shards(e.x, e.y, 30, 7, 0); motes(e.x, e.y, 40, 6, 50);
        ring(e.x, e.y, 90, '255,255,255', 22, 0, 8); ring(e.x, e.y, 60, '190,150,255', 18, 3, 6); bloom(e.x, e.y, 120, 16, '230,200,255');
        fx.shake = Math.max(fx.shake, 12); fx.flash = Math.max(fx.flash, 0.55);
        break;
      case 'lumenDash':
        ring(e.x, e.y, 50, '255,170,255', 14, 0, 5); motes(e.x, e.y, 16, 3.5, 30); sparks(e.x, e.y, 10, 5, '255,200,255'); RL.flare = Math.max(RL.flare, 0.8); fx.shake = Math.max(fx.shake, 3);
        break;
      case 'lumenDashStop': sparks(e.x, e.y, 14, 5); ring(e.x, e.y, 40, '255,200,255', 12, 0, 4); fx.shake = Math.max(fx.shake, 4); break;
      case 'lumenFold': RL.clocks.push({ x: e.x, y: e.y, t: 0 }); RL.flare = 1.3; fx.flash = Math.max(fx.flash, 0.25); ring(e.x, e.y, 90, '200,170,255', 26, 0, 6); break;
      case 'lumenFoldEnd': ring(e.x, e.y, 120, '255,255,255', 22, 0, 5); RL.flare = Math.max(RL.flare, 0.7); break;
      case 'lumenStar': sparks(e.x, e.y, 22, 6, '220,235,255'); ring(e.x, e.y, 56, '210,235,255', 16, 0, 5); RL.flare = Math.max(RL.flare, 0.9); break;
      case 'lumenStarHit':
        bloom(e.x, e.y, 62, 12, '255,255,255'); ring(e.x, e.y, 34, '210,230,255', 12, 0, 4); sparks(e.x, e.y, 10, 4.5, '230,240,255'); fx.shake = Math.max(fx.shake, 3);
        break;
      case 'lumenStarFizzle': sparks(e.x, e.y, 5, 2, '200,200,255'); break;
      case 'lumenEmpty': case 'lumenDeny': RL.warn = 26; break;
      case 'lumenFoldDone': ring(e.x, e.y, 40, '190,150,255', 14, 0, 4); break;
      default: break;
    }
  }

  const owns = (p) => !!p && (p.form === 'lumen' || p.lxT > 0);
  const ready = (p) => p.form === 'lumen' && p.lxT >= LU.XF_DUR;

  function tailAnchors(x, y, ang) {
    const c = Math.cos(ang), s = Math.sin(ang), k = BS;
    return [[-27, 0], [-22, 5], [-22, -5]].map(([lx, ly]) => [x + (lx * c - ly * s) * k, y + (lx * s + ly * c) * k]);
  }

  function update(sim) {
    const T = fx.time;
    if (RL.flare > 0) RL.flare *= 0.94; if (RL.flare < 0.01) RL.flare = 0;
    if (RL.warn > 0) RL.warn--;
    for (let i = RL.clocks.length - 1; i >= 0; i--) if (++RL.clocks[i].t > 300) RL.clocks.splice(i, 1);
    for (const f of RL.after) f.life--;
    RL.after = RL.after.filter((f) => f.life > 0);
    for (const c of RL.cracks) c.life--;
    RL.cracks = RL.cracks.filter((c) => c.life > 0);
    for (const t of RL.trench) t.life--;
    RL.trench = RL.trench.filter((t) => t.life > 0);
    const p = sim && sim.player;
    if (p && p.alive && owns(p)) {
      const lx = p.lx, rd = ready(p);
      if (!RL.on) { RL.on = true; RL.ang = p.turret; RL.bank = 0; RL.rib = [[], [], []]; }
      const d = wrap(p.turret - RL.ang); RL.ang += Math.sign(d) * Math.min(Math.abs(d), 0.24);
      const c = Math.cos(RL.ang), s = Math.sin(RL.ang);
      const lat = -p.vx * s + p.vy * c, spd = Math.hypot(p.vx, p.vy);
      RL.bank += (Math.max(-1, Math.min(1, lat / 2.2)) - RL.bank) * 0.14; RL.spd += (Math.min(1, spd / 3) - RL.spd) * 0.14;
      const bob = Math.sin(T * 0.07) * 2.5 * (rd ? 1 : 0), lift = (LIFT * sst(lx, 0, 0.3) + bob);
      const anc = tailAnchors(p.x, p.y - lift, RL.ang);
      for (let ci = 0; ci < 3; ci++) {
        const ch = RL.rib[ci], a = anc[ci];
        if (!ch.length) for (let j = 0; j < RIB; j++) ch.push([a[0], a[1]]);
        ch[0][0] = a[0]; ch[0][1] = a[1];
        for (let j = 1; j < RIB; j++) {
          const q = ch[j], pr = ch[j - 1], tx = pr[0] - c * 5.2, ty = pr[1] - s * 5.2;
          q[0] += (tx - q[0]) * 0.3; q[1] += (ty - q[1]) * 0.3;
          const dx = q[0] - pr[0], dy = q[1] - pr[1], dd = Math.hypot(dx, dy), seg = 5.4;
          if (dd > seg) { q[0] = pr[0] + dx / dd * seg; q[1] = pr[1] + dy / dd * seg; }
        }
      }
      // aura intensity: ignites from the ground up during the transformation, swells while charging and firing
      const base = rd ? 1 : sst(lx, 0.6, 0.92);
      const target = base * (1 + (p.chg > 0 ? 1.1 * p.chg / LC.charge : 0) + (p.beam ? 1.1 : 0)) + RL.flare * 0.6;
      RL.aura += (target - RL.aura) * 0.18;
      const a = RL.aura;
      if (a > 0.08) {
        const n = Math.floor(a * 1.05 + Math.random());
        for (let i = 0; i < n; i++) {
          const ang = Math.random() * TAU, rr = rnd(18, 42);
          add({ kind: 'wisp', x: p.x + Math.cos(ang) * rr, y: p.y + 6 + Math.sin(ang) * rr * 0.55, vx: Math.cos(ang) * 0.12, vy: -rnd(0.7, 1.5) * (0.8 + a * 0.25), life: rnd(36, 66), max: 66, size: rnd(16, 32) * (0.8 + a * 0.2), seed: Math.random() * 50, layer: Math.random() < 0.55 ? 0 : 1 });
        }
        if (T % 3 === 0) add({ kind: 'mote', x: p.x + rnd(-30, 30), y: p.y + rnd(-14, 24), vx: rnd(-0.3, 0.3), vy: -rnd(0.2, 0.7), life: 70, max: 70, size: rnd(1, 2.4), col: pick(['255,255,255', '200,230,255', '190,150,255']), drag: 0.99, sway: Math.random() * TAU });
      }
      if (p.chg > 0) fx.shake = Math.max(fx.shake, 0.8 + 3.6 * p.chg / LC.charge);
      if (p.beam) {
        const b = p.beam;
        fx.shake = Math.max(fx.shake, 7 + Math.sin(T * 1.3) * 1.5);
        const dx = b.x1 - b.x0, dy = b.y1 - b.y0, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
        for (let i = 0; i < 6; i++) {
          const u = Math.random(), side = Math.random() < 0.5 ? -1 : 1, off = LC.half * rnd(0.6, 1.1) * side;
          const px = b.x0 + dx * u + nx * off, py = b.y0 + dy * u + ny * off - LIFT * (1 - u);
          const sp = rnd(1.5, 4.5);
          if (Math.random() < 0.55) add({ kind: 'shard', x: px, y: py, vx: nx * side * sp + dx / L * rnd(-0.5, 2), vy: ny * side * sp + dy / L * rnd(-0.5, 2), life: rnd(20, 42), max: 42, size: rnd(2.5, 5.5), rot: Math.random() * TAU, vr: rnd(-0.4, 0.4), color: pick(SHARD), drag: 0.95 });
          else add({ kind: 'mote', x: px, y: py, vx: nx * side * sp * 0.7, vy: ny * side * sp * 0.7, life: rnd(18, 36), max: 36, size: rnd(1.4, 2.8), col: pick(['255,200,255', '255,255,255', '255,150,230']), drag: 0.96 });
        }
        for (let i = 0; i < 3; i++) {
          const a2 = Math.atan2(dy, dx) + Math.PI + rnd(-1.1, 1.1), v = rnd(2, 7);
          add({ kind: 'spark', x: b.x1, y: b.y1, vx: Math.cos(a2) * v, vy: Math.sin(a2) * v, life: rnd(12, 26), max: 26, col: pick(['255,230,255', '255,170,255', '255,210,150']), drag: 0.93 });
        }
        if (T % 4 === 0) add({ kind: 'bloom', x: b.x1 + rnd(-10, 10), y: b.y1 + rnd(-10, 10), size: rnd(40, 70), life: 10, max: 10, col: '255,170,255', delay: 0 });
        if (T % 2 === 0) RL.trench.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, life: 620, max: 620 });
        if (RL.trench.length > 150) RL.trench.splice(0, RL.trench.length - 150);
      }
      if (p.trail.length > 1 && T % 2 === 0) {
        const q = p.trail[p.trail.length - 1 - ((Math.random() * Math.min(p.trail.length - 1, 30)) | 0)];
        if (q) add({ kind: 'ember', x: q.x + rnd(-4, 4), y: q.y + rnd(-4, 4), vx: rnd(-0.3, 0.3), vy: -rnd(0.3, 1.1), life: rnd(20, 40), max: 40, size: rnd(1.5, 3), col: pick(['255,160,255', '255,220,255', '255,150,120']), drag: 0.97 });
      }
    } else RL.on = false;
    if (sim && sim.darts) for (const d of sim.darts) if (T % 2 === 0) add({ kind: 'mote', x: d.x, y: d.y - d.z, vx: rnd(-0.2, 0.2), vy: rnd(-0.2, 0.2), life: 22, max: 22, size: 1.6, col: '220,235,255', drag: 0.95 });
    for (const q of RL.parts) {
      if (q.delay > 0) { q.delay--; continue; }
      q.x += q.vx || 0; q.y += q.vy || 0;
      if (q.drag) { q.vx *= q.drag; q.vy *= q.drag; }
      if (q.rot != null) q.rot += q.vr || 0;
      if (q.sway != null) { q.x += Math.sin(T * 0.1 + q.sway) * (q.kind === 'feather' ? 0.5 : 0.2); }
      if (q.kind === 'feather') q.vy += 0.03;
      q.life--;
    }
    RL.parts = RL.parts.filter((q) => q.life > 0);
  }

  // ---------- drawing: bird ----------
  function drawWing(ctx, side, o) {
    const N = 8, D = Math.PI / 180, armOpen = sst(o.wing, 0, 0.55);
    const al = lerp(172, 104, armOpen) * D + o.bank * side * 0.2 + o.spd * 0.1, A = 58 * (0.2 + 0.8 * armOpen);
    const ax = Math.cos(al), ay = Math.sin(al), sx = 6, sy = 5;
    ctx.save(); ctx.scale(1, side); ctx.lineJoin = 'round';
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1), open = sst(o.wing, f * 0.5, f * 0.5 + 0.4);
      if (open <= 0.01) continue;
      const flap = Math.sin(o.T * 0.07 - f * 1.6 + (side > 0 ? 0 : 0.7)) * (0.02 + 0.07 * f);
      const phi = lerp(180, lerp(174, 134, f), open) * D + o.bank * side * 0.22 * (0.3 + f) + o.spd * 0.12 + flap;
      const L = lerp(10, lerp(48, 22, f), open), wd = lerp(8.5, 6.5, f) * (0.4 + 0.6 * open);
      const rx = sx + ax * A * (0.1 + 0.9 * f), ry = sy + ay * A * (0.1 + 0.9 * f);
      const alt = i % 2 ? 26 : 0, c = [lerp(42, 128, f) + alt * 0.6, lerp(34, 84, f) + alt * 0.4, lerp(140, 228, f) + alt];
      ctx.save(); ctx.translate(rx, ry); ctx.rotate(phi);
      ctx.fillStyle = rgba([c[0] + 36, c[1] + 32, c[2] + 20], 1);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -wd / 2); ctx.lineTo(L * 0.78, -wd / 2); ctx.lineTo(L, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = rgba([c[0] - 22, c[1] - 20, c[2] - 28], 1);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.lineTo(L * 0.78, wd / 2); ctx.lineTo(0, wd / 2); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.9;
      ctx.beginPath(); ctx.moveTo(0, -wd / 2); ctx.lineTo(L * 0.78, -wd / 2); ctx.lineTo(L, 0); ctx.lineTo(L * 0.78, wd / 2); ctx.lineTo(0, wd / 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(1, 0); ctx.lineTo(L * 0.94, 0); ctx.stroke();
      if (open > 0.85 && i === N - 1) { ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = 'rgba(220,180,255,0.5)'; ctx.beginPath(); ctx.arc(L, 0, 3.4, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
    // leading edge strip
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(al);
    ctx.fillStyle = '#c9b6ff'; ctx.beginPath(); ctx.moveTo(0, -2.4); ctx.lineTo(A * 0.92, -1.2); ctx.lineTo(A, 0); ctx.lineTo(A * 0.92, 1.4); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.9; ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function drawBody(ctx, o) {
    const T = o.T, pu = 0.5 + 0.5 * Math.sin(T * 0.13);
    const N = [36, 0], Sp = [4, 9], Sn = [4, -9], R0 = [-6, 0], T0 = [-20, 0], Qp = [-29, 6], Qn = [-29, -6];
    const tri = (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); ctx.fill(); };
    tri([Qn, T0, R0, Sn], '#231e68'); tri([Qp, T0, R0, Sp], '#3a2c92');
    tri([N, Sn, R0], '#4b3fbd'); tri([N, Sp, R0], '#7a58e0');
    tri([N, [20, -3.6], [20, 3.6]], '#b9a2ff');
    tri([[10, -4], [-6, 0], [10, 4]], 'rgba(255,255,255,0.18)');
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.1; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(N[0], N[1]); ctx.lineTo(Sn[0], Sn[1]); ctx.lineTo(Qn[0], Qn[1]); ctx.lineTo(T0[0], T0[1]); ctx.lineTo(Qp[0], Qp[1]); ctx.lineTo(Sp[0], Sp[1]); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(N[0], 0); ctx.lineTo(R0[0], 0); ctx.moveTo(Sn[0], Sn[1]); ctx.lineTo(R0[0], 0); ctx.lineTo(Sp[0], Sp[1]); ctx.stroke();
    // core
    if (o.core > 0.02) {
      const r = (11 + 4 * pu) * o.core;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(2, 0, 0, 2, 0, r);
      g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.35, 'rgba(255,120,235,0.65)'); g.addColorStop(1, 'rgba(160,70,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(2, 0, r, 0, TAU); ctx.fill(); ctx.restore();
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ff7ae8'; ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(2, -4 * o.core); ctx.lineTo(-4, 0); ctx.lineTo(2, 4 * o.core); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }

  function drawPrism(ctx, o) {
    const T = o.T, cx = 39, ch = o.charge, boost = 1 + o.fire * 0.5;
    const P = [[49, 0], [39, -6.8], [29.5, 0], [39, 6.8]], cols = [[255, 255, 255], [255, 205, 255], [224, 130, 255], [150, 90, 255]];
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const gr = 15 + ch * 16 + o.fire * 8, g = ctx.createRadialGradient(cx + 4, 0, 0, cx + 4, 0, gr);
    g.addColorStop(0, `rgba(255,235,255,${0.55 + 0.25 * ch})`); g.addColorStop(0.45, 'rgba(255,110,230,0.28)'); g.addColorStop(1, 'rgba(170,90,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx + 4, 0, gr, 0, TAU); ctx.fill(); ctx.restore();
    for (let i = 0; i < 4; i++) {
      const a = P[i], b = P[(i + 1) % 4], k = 0.8 + 0.2 * Math.sin(T * 0.12 + i * 1.7);
      ctx.fillStyle = rgba(cols[i].map((v) => Math.min(255, v * k * boost)), 1);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]); for (let i = 1; i < 4; i++) ctx.lineTo(P[i][0], P[i][1]); ctx.closePath(); ctx.stroke();
    if (ch > 0.02) {
      // the charge orb at the nose
      const r = 3 + 21 * ch, ox = 54 + r * 0.5, pu = 0.9 + 0.1 * Math.sin(T * 0.8);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const og = ctx.createRadialGradient(ox, 0, 0, ox, 0, r * 1.7 * pu);
      og.addColorStop(0, 'rgba(255,235,255,0.95)'); og.addColorStop(0.18, 'rgba(255,120,240,0.85)'); og.addColorStop(0.55, 'rgba(160,70,255,0.45)'); og.addColorStop(1, 'rgba(120,60,255,0)');
      ctx.fillStyle = og; ctx.beginPath(); ctx.arc(ox, 0, r * 1.7 * pu, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * ch})`; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(ox, 0, r * 0.95, r * 0.55, T * 0.2, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.ellipse(ox, 0, r * 0.95, r * 0.55, -T * 0.17 + 1, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  function drawBird(ctx, x, y, o) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(o.ang);
    const sc = BS * (0.5 + 0.5 * o.body); ctx.scale(sc, sc);
    ctx.globalAlpha = o.alpha;
    drawWing(ctx, -1, o); drawWing(ctx, 1, o);
    drawBody(ctx, o); drawPrism(ctx, o);
    ctx.restore();
  }

  function drawRibbons(ctx, o) {
    if (o.rib < 0.02) return;
    const n = Math.max(2, Math.floor(RIB * o.rib));
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    RL.rib.forEach((ch, ci) => {
      if (ch.length < RIB) return;
      const cols = ci === 0 ? ['255,120,235', '255,235,255'] : ['150,90,255', '230,200,255'];
      for (let j = 1; j < n; j++) {
        const k = j / n, a = ch[j - 1], b = ch[j];
        const fl = Math.sin(o.T * 0.11 - j * 0.42 + ci * 2) * j * 0.55, dx = b[0] - a[0], dy = b[1] - a[1], dd = Math.hypot(dx, dy) || 1, nx = -dy / dd, ny = dx / dd;
        ctx.strokeStyle = `rgba(${cols[0]},${0.5 * (1 - k) * o.alpha})`; ctx.lineWidth = (9 - ci * 1.5) * (1 - k) + 1;
        ctx.beginPath(); ctx.moveTo(a[0] + nx * fl, a[1] + ny * fl); ctx.lineTo(b[0] + nx * (fl + 0.4), b[1] + ny * (fl + 0.4)); ctx.stroke();
        ctx.strokeStyle = `rgba(${cols[1]},${0.9 * (1 - k) * o.alpha})`; ctx.lineWidth = (3.4 - ci * 0.6) * (1 - k) + 0.5;
        ctx.beginPath(); ctx.moveTo(a[0] + nx * fl, a[1] + ny * fl); ctx.lineTo(b[0] + nx * (fl + 0.4), b[1] + ny * (fl + 0.4)); ctx.stroke();
      }
    });
    ctx.restore();
  }

  function drawPlayer(ctx, p, sim) {
    const T = fx.time, lx = p.lx, rd = ready(p), mo = p.morph;
    if (mo && mo.from === 'colossus' && p.form === 'lumen') {
      const k = mo.t / mo.dur;
      R.drawColossus(ctx, p, { xf: 1 - k * 0.85, alpha: 1 - k * k });
    }
    const pLift = sst(lx, 0, 0.3), bob = Math.sin(T * 0.07) * 2.5 * (rd ? 1 : sst(lx, 0.6, 1));
    const lift = LIFT * pLift + bob * pLift;
    const o = { T, ang: RL.on ? RL.ang : p.turret, bank: RL.bank, spd: RL.spd, body: sst(lx, 0.22, 0.52), wing: sst(lx, 0.3, 0.72), rib: sst(lx, 0.42, 0.72), core: sst(lx, 0.5, 0.75), alpha: sst(lx, 0.2, 0.42), charge: p.chg > 0 ? p.chg / LC.charge : 0, fire: p.beam ? 1 : 0 };
    // detached shadow
    const sa = 0.34 * pLift * (0.4 + 0.6 * o.body);
    if (sa > 0.01) {
      ctx.save(); ctx.fillStyle = `rgba(8,12,24,${sa})`; ctx.translate(p.x + 8 + lift * 0.2, p.y + 10 + lift * 0.6); ctx.rotate(o.ang); ctx.scale(1, 0.55);
      ctx.beginPath(); ctx.moveTo(30, 0); ctx.lineTo(-4, -42); ctx.lineTo(-24, -20); ctx.lineTo(-26, 0); ctx.lineTo(-24, 20); ctx.lineTo(-4, 42); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    // the tank hull lifts and folds inward
    const ta = 1 - sst(lx, 0.22, 0.46);
    if (ta > 0.01 && !(mo && mo.from === 'colossus')) {
      const pF = sst(lx, 0.08, 0.42), prox = Object.create(p);
      prox.y = p.y - lift * 1.1;
      ctx.save(); ctx.globalAlpha = ta; ctx.translate(prox.x, prox.y); ctx.rotate(p.hull); ctx.scale(1 + 0.15 * pF, 1 - 0.62 * pF); ctx.rotate(-p.hull); ctx.translate(-prox.x, -prox.y);
      R.drawTank(ctx, prox); ctx.restore();
    }
    const bx = p.x, by = p.y - lift;
    RL.bx = bx; RL.by = by;
    if (o.alpha > 0.01) {
      drawBackWisps(ctx);
      drawRibbons(ctx, o);
      drawBird(ctx, bx, by, o);
    }
    if (rd) drawEnergyBar(ctx, p, bx, by - 66);
  }

  function drawEnergyBar(ctx, p, x, y) {
    const w = 56, h = 7, k = clamp01(p.en / LU.EN_MAX);
    ctx.save();
    ctx.fillStyle = 'rgba(10,8,30,0.7)'; R.rr(ctx, x - w / 2 - 2, y - 2, w + 4, h + 4, 4); ctx.fill();
    const g = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    g.addColorStop(0, '#7b4fd6'); g.addColorStop(0.6, '#d85cf0'); g.addColorStop(1, '#ffffff');
    ctx.fillStyle = k * LU.EN_MAX < LC.min ? '#ff6a8a' : g; R.rr(ctx, x - w / 2, y, Math.max(2, w * k), h, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(x - w / 2 + 1, y + 1, Math.max(0, w * k - 2), 1.5);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 1; R.rr(ctx, x - w / 2 - 2, y - 2, w + 4, h + 4, 4); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.moveTo(x - w / 2 + w * LC.min / LU.EN_MAX, y); ctx.lineTo(x - w / 2 + w * LC.min / LU.EN_MAX, y + h); ctx.stroke();
    ctx.restore();
  }

  // ---------- floor layer ----------
  function drawFloor(ctx, sim) {
    for (const c of RL.cracks) {
      const a = Math.min(1, c.life / 200) * 0.7;
      ctx.save(); ctx.translate(c.x, c.y); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.globalAlpha = a;
      for (const [col, w, ox, add2] of [['rgba(150,90,255,0.25)', 6, 0, true], ['rgba(5,3,15,0.42)', 2.4, 0, false], ['rgba(243,232,201,0.55)', 1.2, 1.4, false]]) {
        ctx.save(); if (add2) ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
        for (const pts of c.rays) { ctx.moveTo(pts[0][0] + ox, pts[0][1] + ox); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] + ox, pts[i][1] + ox); }
        ctx.stroke(); ctx.restore();
      }
      ctx.restore();
    }
    if (RL.trench.length) {
      ctx.save(); ctx.lineCap = 'round';
      for (const t of RL.trench) {
        const a = Math.min(1, t.life / 200);
        ctx.strokeStyle = `rgba(6,4,16,${0.075 * a})`; ctx.lineWidth = 30; ctx.beginPath(); ctx.moveTo(t.x0, t.y0 + LIFT); ctx.lineTo(t.x1, t.y1); ctx.stroke();
        if (t.life > t.max - 40) { ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = 'rgba(255,120,200,0.05)'; ctx.lineWidth = 12; ctx.stroke(); ctx.globalCompositeOperation = 'source-over'; }
      }
      ctx.restore();
    }
    const p = sim.player;
    if (p && p.alive && owns(p) && RL.aura > 0.05) {
      const T = fx.time, pu = 1 + 0.07 * Math.sin(T * 0.1), r = (62 + 12 * Math.min(RL.aura, 2)) * pu, a = Math.min(1, RL.aura);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p.x, p.y + 6, 0, p.x, p.y + 6, r);
      g.addColorStop(0, `rgba(190,130,255,${0.36 * a})`); g.addColorStop(0.55, `rgba(120,80,240,${0.2 * a})`); g.addColorStop(1, 'rgba(90,60,220,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, r, r * 0.8, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(200,170,255,${0.3 * a})`; ctx.lineWidth = 1.5; ctx.setLineDash([7, 9]); ctx.lineDashOffset = -T * 0.5;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, LU.AURA_R * pu, LU.AURA_R * 0.8 * pu, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
      ctx.restore();
    }
    for (const c of RL.clocks) {
      for (let i = 0; i < 4; i++) {
        const age = c.t - i * 26; if (age < 0 || age > 150) continue;
        const k = age / 150, r = 30 + 330 * (1 - Math.pow(1 - k, 1.6)), a = (1 - k) * 0.85;
        ctx.save(); ctx.translate(c.x, c.y); ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(215,190,255,${a})`; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
        ctx.strokeStyle = `rgba(160,130,255,${a * 0.8})`; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r - 7, 0, TAU); ctx.stroke();
        ctx.rotate(c.t * 0.004 * (i % 2 ? -1 : 1));
        ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2; ctx.beginPath();
        for (let m = 0; m < 12; m++) { const aa = m * TAU / 12, l = m % 3 === 0 ? 11 : 6; ctx.moveTo(Math.cos(aa) * (r - 7 - l), Math.sin(aa) * (r - 7 - l)); ctx.lineTo(Math.cos(aa) * (r - 7), Math.sin(aa) * (r - 7)); }
        ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -(r - 16) * 0.7); ctx.moveTo(0, 0); ctx.lineTo((r - 16) * 0.45, (r - 16) * 0.25); ctx.stroke();
        ctx.restore();
      }
    }
  }

  // ---------- above layer: beam, trail, darts, particles ----------
  function drawBeamLine(ctx, b, k, T, live) {
    const x0 = b.x0, y0 = b.y0, x1 = b.x1, y1 = b.y1, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
    const fl = 1 + 0.1 * Math.sin(T * 1.9) + 0.07 * Math.sin(T * 3.7 + 1.3) + 0.05 * Math.sin(T * 7.1), w = k * fl;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const gr = (c, a0, a1) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, `rgba(${c},${a0})`); g.addColorStop(1, `rgba(${c},${a1})`); return g; };
    for (const [lw, c, a0, a1] of [[190, '110,70,255', 0.08, 0.05], [130, '135,70,255', 0.13, 0.09], [86, '175,60,250', 0.2, 0.15], [54, '235,60,225', 0.3, 0.24]]) {
      ctx.strokeStyle = gr(c, a0 * k, a1 * k); ctx.lineWidth = lw * w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    }
    ctx.strokeStyle = gr('255,80,225', 0.75 * k, 0.6 * k); ctx.lineWidth = 30 * w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = gr('255,185,255', 0.95 * k, 0.8 * k); ctx.lineWidth = 17 * w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(1, k * 1.1)})`; ctx.lineWidth = 8 * w; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.save(); ctx.translate(x0, y0); ctx.rotate(ang);
    ctx.strokeStyle = `rgba(255,215,255,${0.55 * k})`; ctx.lineWidth = 1.6; ctx.beginPath();
    const hw = 18 * w; ctx.moveTo(0, -hw); ctx.lineTo(L, -hw); ctx.moveTo(0, hw); ctx.lineTo(L, hw); ctx.stroke();
    // travelling pulse rings and energy streaks
    const sp = live ? 70 : 100, off = (T * 17) % sp;
    for (let s = off; s < L; s += sp) {
      const a = (1 - s / L) * 0.75 * k + 0.12 * k;
      ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(s, 0, 6.5, 24 * w, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = `rgba(255,150,255,${a * 0.6})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(s, 0, 9, 27 * w, 0, 0, TAU); ctx.stroke();
    }
    ctx.lineWidth = 2.6;
    for (let j = 0; j < 16; j++) {
      const s = ((T * 31 + j * L / 16 * 1.3) % (L + 80)) - 40, yy = Math.sin(j * 12.9 + Math.floor(T / 6) * 0.3) * 8 * w;
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * k})`; ctx.beginPath(); ctx.moveTo(s, yy); ctx.lineTo(s + 46, yy); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }

  function glowBloom(ctx, x, y, r, a, c0, c1) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.25, `rgba(${c0},${a * 0.85})`); g.addColorStop(0.6, `rgba(${c1},${a * 0.4})`); g.addColorStop(1, `rgba(${c1},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
  }

  function drawWisp(ctx, q) {
    const k = 1 - q.life / q.max, a = Math.sin(Math.min(1, k * 1.15) * Math.PI) * 0.3 * (q.layer ? 0.7 : 1);
    if (a <= 0.01) return;
    const h = q.size * (0.55 + 0.9 * Math.sin(Math.min(1, k * 1.3) * Math.PI * 0.75)), w = h * 0.34, c = [lerp(135, 150, k), lerp(75, 205, k), 255];
    const jag = 1 + 0.18 * Math.sin(q.seed + fx.time * 0.4);
    ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(Math.sin(q.seed + k * 5) * 0.25);
    ctx.fillStyle = rgba(c, a);
    ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(w * 0.55, -h * 0.55 * jag); ctx.lineTo(w * 0.28, -h * 0.4); ctx.lineTo(w, -h * 0.05); ctx.lineTo(w * 0.4, h * 0.12); ctx.lineTo(0, h * 0.32);
    ctx.lineTo(-w * 0.4, h * 0.12); ctx.lineTo(-w, -h * 0.05); ctx.lineTo(-w * 0.28, -h * 0.4); ctx.lineTo(-w * 0.55, -h * 0.55 * jag); ctx.closePath(); ctx.fill();
    ctx.fillStyle = rgba([225, 235, 255], a * 0.35); ctx.beginPath(); ctx.moveTo(0, -h * 0.7); ctx.lineTo(w * 0.28, -h * 0.1); ctx.lineTo(0, h * 0.12); ctx.lineTo(-w * 0.28, -h * 0.1); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawBackWisps(ctx) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const q of RL.parts) if (q.kind === 'wisp' && q.layer === 0 && !(q.delay > 0)) drawWisp(ctx, q);
    ctx.restore();
  }

  function drawParts(ctx) {
    for (const q of RL.parts) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      if (q.kind === 'shard') {
        ctx.save(); ctx.globalAlpha = Math.min(1, a * 1.8); ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.fillStyle = q.color;
        ctx.beginPath(); ctx.moveTo(-q.size * 0.6, -q.size * 0.4); ctx.lineTo(q.size * 0.8, 0); ctx.lineTo(-q.size * 0.2, q.size * 0.5); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.6; ctx.stroke(); ctx.restore();
      } else if (q.kind === 'feather') {
        ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y); ctx.rotate(q.rot); ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.sin(q.rot * 1.7)));
        ctx.fillStyle = q.color; ctx.beginPath(); ctx.moveTo(-q.size, 0); ctx.lineTo(0, -q.size * 0.32); ctx.lineTo(q.size, 0); ctx.lineTo(0, q.size * 0.32); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 0.7; ctx.stroke(); ctx.restore();
      }
    }
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const q of RL.parts) {
      if (q.delay > 0) continue;
      const a = Math.max(0, q.life / q.max);
      switch (q.kind) {
        case 'wisp': if (q.layer || !RL.on) drawWisp(ctx, q); break;
        case 'mote': ctx.fillStyle = `rgba(${q.col},${Math.min(1, a * 1.6) * 0.9})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (0.5 + 0.7 * a), 0, TAU); ctx.fill(); break;
        case 'ember':
          ctx.fillStyle = `rgba(${q.col},${Math.min(1, a * 1.8)})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.size * (0.6 + a * 0.6), 0, TAU); ctx.fill();
          ctx.fillStyle = `rgba(${q.col},${a * 0.25})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.size * 2.6, 0, TAU); ctx.fill(); break;
        case 'spark': ctx.strokeStyle = `rgba(${q.col},${Math.min(1, a * 1.5)})`; ctx.lineWidth = 1.8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 2.2, q.y - q.vy * 2.2); ctx.stroke(); break;
        case 'ring': {
          const k = 1 - a, e = 1 - Math.pow(1 - k, 2.4), r = q.size * e + 2;
          ctx.fillStyle = `rgba(${q.col},${0.08 * a})`; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = `rgba(${q.col},${Math.min(1, a * 1.4)})`; ctx.lineWidth = 1.5 + q.lw * a * a; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, TAU); ctx.stroke(); break;
        }
        case 'bloom': { const k = 1 - a, r = q.size * (0.35 + 0.65 * Math.min(1, k * 2.2)); glowBloom(ctx, q.x, q.y, r, Math.min(1, a * 1.5), q.col, '160,80,255'); break; }
        default: break;
      }
    }
    ctx.restore();
  }

  function drawTrail(ctx, p) {
    const T = p.trail; if (T.length < 2) return;
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    const tm = fx.time;
    for (let i = 1; i < T.length; i++) {
      if (T[i].start) continue;
      const a = T[i - 1], b = T[i], k = 1 - b.age / LU.DASH.trail, e = Math.pow(k, 0.7), fl = 1 + 0.25 * Math.sin(tm * 0.5 + i * 0.7);
      ctx.strokeStyle = `rgba(170,90,255,${0.32 * e})`; ctx.lineWidth = 22 * e * fl; ctx.beginPath(); ctx.moveTo(a.x, a.y - 6); ctx.lineTo(b.x, b.y - 6); ctx.stroke();
      ctx.strokeStyle = `rgba(255,90,225,${0.6 * e})`; ctx.lineWidth = 11 * e * fl; ctx.beginPath(); ctx.moveTo(a.x, a.y - 6); ctx.lineTo(b.x, b.y - 6); ctx.stroke();
      ctx.strokeStyle = `rgba(255,235,255,${0.95 * e})`; ctx.lineWidth = 4.5 * e; ctx.beginPath(); ctx.moveTo(a.x, a.y - 6); ctx.lineTo(b.x, b.y - 6); ctx.stroke();
    }
    ctx.restore();
  }

  function drawDarts(ctx, sim) {
    if (!sim.darts || !sim.darts.length) return;
    for (const d of sim.darts) {
      ctx.fillStyle = `rgba(8,12,24,${0.28 / (1 + d.z / 24)})`; ctx.beginPath(); ctx.ellipse(d.x + 4, d.y + 6, 5, 2.6, d.ang, 0, TAU); ctx.fill();
    }
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
    for (const d of sim.darts) {
      const tr = d.trail;
      for (let i = 1; i < tr.length; i++) {
        const k = i / tr.length, a = tr[i - 1], b = tr[i];
        ctx.strokeStyle = `rgba(150,200,255,${0.4 * k})`; ctx.lineWidth = 6 * k; ctx.beginPath(); ctx.moveTo(a.x, a.y - a.z); ctx.lineTo(b.x, b.y - b.z); ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.9 * k})`; ctx.lineWidth = 2 * k; ctx.stroke();
      }
    }
    ctx.restore();
    for (const d of sim.darts) {
      ctx.save(); ctx.translate(d.x, d.y - d.z); ctx.rotate(d.ang); ctx.scale(1 + d.z / 160, 1 + d.z / 160);
      ctx.fillStyle = '#fffaf0'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#7b4fd6'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, 4.5); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-2, 0); ctx.lineTo(-5, 4.5); ctx.closePath(); ctx.stroke();
      ctx.restore();
      glowBloom(ctx, d.x, d.y - d.z, 11, 0.75, '200,225,255', '140,150,255');
    }
  }

  function drawAbove(ctx, sim) {
    const p = sim.player, T = fx.time;
    if (sim.lumenGlow && sim.lumenGlow.length) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const g of sim.lumenGlow) {
        const pu = 0.75 + 0.25 * Math.sin(T * 0.6 + g.cx * 1.7 + g.cy);
        const a = g.border ? 0.38 * pu : (0.22 + 0.6 * g.k) * pu;
        ctx.fillStyle = g.border ? `rgba(230,170,255,${a})` : `rgba(255,${Math.round(190 - 90 * g.k)},${Math.round(150 - 60 * g.k)},${a})`;
        R.rr(ctx, g.cx * CELL, g.cy * CELL - 5, CELL, CELL - 1, 4); ctx.fill();
      }
      ctx.restore();
    }
    if (sim.foldK < 1) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
      for (const s of sim.shells) {
        if (s.team !== 'e') continue;
        const v = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / v, uy = s.vy / v;
        const g = ctx.createLinearGradient(s.x, s.y, s.x - ux * 46, s.y - uy * 46);
        g.addColorStop(0, 'rgba(235,215,255,0.85)'); g.addColorStop(1, 'rgba(140,100,255,0)');
        ctx.strokeStyle = g; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - ux * 46, s.y - uy * 46); ctx.stroke();
      }
      ctx.restore();
    }
    if (p && p.trail && p.trail.length) drawTrail(ctx, p);
    for (const f of RL.after) { const k = f.life / f.max; drawBeamLine(ctx, f, k * k * 0.55, T, false); }
    if (p && p.alive && p.beam) {
      const b = p.beam;
      drawBeamLine(ctx, { x0: b.x0, y0: b.y0 - LIFT, x1: b.x1, y1: b.y1 }, Math.min(1, 0.6 + b.t * 0.2), T, true);
      const fl = 1 + 0.12 * Math.sin(T * 1.7) + 0.08 * Math.sin(T * 4.3);
      glowBloom(ctx, b.x0, b.y0 - LIFT, 46 * fl, 0.95, '255,170,255', '170,80,255');
      glowBloom(ctx, b.x1, b.y1, 96 * fl, 0.95, '255,150,255', '180,70,255');
      glowBloom(ctx, b.x1, b.y1, 44 * fl, 1, '255,255,255', '255,200,255');
    }
    if (p && p.alive && owns(p)) {
      const lx = p.lx;
      // column of light rising from the floor during the transformation
      const col = sst(lx, 0.42, 0.7) * (1 - sst(lx, 0.72, 0.95));
      if (col > 0.01 && p.form === 'lumen') {
        const h = 240 * sst(lx, 0.42, 0.68), w = 15 + 20 * col;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(0, p.y, 0, p.y - h);
        g.addColorStop(0, `rgba(255,255,255,${0.95 * col})`); g.addColorStop(0.35, `rgba(215,160,255,${0.6 * col})`); g.addColorStop(1, 'rgba(150,100,255,0)');
        ctx.fillStyle = g; ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = `rgba(255,255,255,${0.5 * col})`; ctx.fillRect(p.x - w / 6, p.y - h * 0.85, w / 3, h * 0.85);
        glowBloom(ctx, p.x, p.y + 4, 56 * col + 14, 0.9 * col, '230,190,255', '150,90,255');
        ctx.strokeStyle = `rgba(230,200,255,${0.8 * col})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(p.x, p.y + 6, 26 + 40 * sst(lx, 0.45, 0.7), (26 + 40 * sst(lx, 0.45, 0.7)) * 0.5, 0, 0, TAU); ctx.stroke();
        ctx.restore();
      }
    }
    if (p && p.alive && p.morph && p.morph.from === 'lumen' && p.form === 'colossus') {
      const k = p.morph.t / p.morph.dur, o = { T, ang: RL.ang, bank: 0, spd: 0, body: 1, wing: 1 - k * 0.8, rib: 1 - k, core: 1 - k, alpha: (1 - k) * (1 - k), charge: 0, fire: 0 };
      drawRibbons(ctx, o); drawBird(ctx, p.x, p.y - LIFT * (1 - k), o);
    }
    drawDarts(ctx, sim);
    if (p && p.alive && p.chg > 0 && ready(p)) {
      // motes spiral into the prism
      const ch = p.chg / LC.charge, c = Math.cos(RL.ang), sn = Math.sin(RL.ang), nx = p.x + c * 46 * BS, ny = p.y - LIFT + sn * 46 * BS;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 34; i++) {
        const ph = ((T * 0.022 * (0.6 + 0.8 * ch) + i / 34 * 3.7) % 1), rr = (1 - ph) * (30 + 70 * ((i * 37) % 10) / 10), a = i * 2.399 + ph * 7.5 * (i % 2 ? 1 : -1);
        ctx.fillStyle = `rgba(${i % 3 ? '255,190,255' : '255,255,255'},${Math.min(1, ph * 1.6) * 0.85})`;
        ctx.beginPath(); ctx.arc(nx + Math.cos(a) * rr, ny + Math.sin(a) * rr * 0.8, 1.2 + ph * 1.8, 0, TAU); ctx.fill();
      }
      glowBloom(ctx, nx + c * 6, ny + sn * 6, 10 + 24 * ch, 0.3 + 0.25 * ch, '255,110,235', '150,70,255');
      ctx.restore();
    }
    drawParts(ctx);
    if (p && p.alive && p.dash) {
      glowBloom(ctx, p.x, p.y - 8, 40, 0.8, '255,170,255', '170,80,255');
    }
  }

  // ---------- screen layer ----------
  function drawScreen(ctx, sim) {
    const p = sim.player, W = COLS * CELL, H = ROWS * CELL;
    if (sim.fold > 0) {
      const t0 = LU.FOLD.dur - sim.fold, k = Math.min(1, t0 / 14, sim.fold / 24);
      ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, H); ctx.clip();
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = `rgba(128,128,128,${0.78 * k})`; ctx.fillRect(0, HUD, W, H);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(78,44,160,${0.2 * k})`; ctx.fillRect(0, HUD, W, H);
      const g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.3, W / 2, HUD + H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(30,10,70,0)'); g.addColorStop(1, `rgba(30,10,70,${0.5 * k})`);
      ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H);
      ctx.restore();
    }
    if (p && p.alive && p.chg > 0) {
      const k = p.chg / LC.charge;
      ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, H); ctx.clip();
      const g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.35, W / 2, HUD + H / 2, H * 0.95);
      g.addColorStop(0, 'rgba(14,0,34,0)'); g.addColorStop(1, `rgba(14,0,34,${0.5 * k})`);
      ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H); ctx.restore();
    }
    if (p && p.beam) {
      ctx.save(); ctx.beginPath(); ctx.rect(0, HUD, W, H); ctx.clip();
      const g = ctx.createRadialGradient(W / 2, HUD + H / 2, H * 0.4, W / 2, HUD + H / 2, H);
      g.addColorStop(0, 'rgba(60,0,80,0)'); g.addColorStop(1, 'rgba(60,0,80,0.25)');
      ctx.fillStyle = g; ctx.fillRect(0, HUD, W, H); ctx.restore();
    }
  }

  // ---------- reticle ----------
  function reticle(ctx, p, mx, my) {
    if (!owns(p) || !ready(p)) return false;
    const T = fx.time, x = mx, y = my - HUD, ch = p.chg > 0 ? p.chg / LC.charge : 0, cd = p.cdBeam > 0 ? p.cdBeam / LC.cd : 0, low = p.en < LC.min;
    ctx.save(); ctx.translate(0, HUD);
    ctx.setLineDash([4, 8]); ctx.strokeStyle = 'rgba(200,170,255,0.3)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(p.turret) * 50, p.y + Math.sin(p.turret) * 50 - LIFT); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 3;
    ctx.strokeStyle = 'rgba(10,6,30,0.55)'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(x, y, 25, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;
    const col = low ? '255,106,138' : '210,170,255';
    ctx.strokeStyle = `rgba(${col},0.55)`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 25, 0, TAU); ctx.stroke();
    if (ch > 0 || p.beam) {
      const f = p.beam ? 1 : ch;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = p.beam ? `rgba(255,255,255,${0.7 + 0.3 * Math.sin(T * 0.8)})` : 'rgba(255,120,240,0.95)'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(x, y, 25, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 25, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke(); ctx.restore();
    } else if (cd > 0) {
      ctx.strokeStyle = 'rgba(160,130,255,0.9)'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(x, y, 25, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - cd)); ctx.stroke();
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.015);
    ctx.fillStyle = low ? '#ff8aa0' : '#fffaf0';
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(17, 0); ctx.lineTo(11, -4.5); ctx.lineTo(11, 4.5); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 6, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 6, y); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = low ? '#ff8aa0' : '#ffd6ff'; ctx.beginPath(); ctx.arc(x, y, 1.9, 0, TAU); ctx.fill();
    ctx.restore();
    return true;
  }

  // ---------- HUD ----------
  const INK = '#141b2b', CREAM = '#f3e8c9', CORAL_D = '#b8431d', VIO = '#6a45c8', VIO_D = '#3a2a8a';
  function icon(ctx, name, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (name) {
      case 'xf': ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -8); ctx.lineTo(8, 0); ctx.lineTo(0, 8); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); break;
      case 'lumen': ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-3, -4); ctx.lineTo(-8, -9); ctx.lineTo(-6, 0); ctx.lineTo(-8, 9); ctx.lineTo(-3, 4); ctx.closePath(); ctx.stroke(); ctx.beginPath(); ctx.arc(1, 0, 1.8, 0, TAU); ctx.fill(); break;
      case 'fire': ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(10, 0); ctx.stroke(); break;
      case 'mine': ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, TAU); ctx.fill(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.beginPath(); ctx.moveTo(Math.cos(a) * 6, Math.sin(a) * 6); ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.stroke(); } break;
      case 'missile': ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); break;
      case 'jump': ctx.beginPath(); ctx.moveTo(-7, 3); ctx.lineTo(0, -5); ctx.lineTo(7, 3); ctx.moveTo(-7, 9); ctx.lineTo(0, 1); ctx.lineTo(7, 9); ctx.stroke(); break;
      case 'tele': ctx.beginPath(); ctx.arc(-7, 0, 2.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(5, 0); ctx.moveTo(2, -4); ctx.lineTo(6, 0); ctx.lineTo(2, 4); ctx.stroke(); break;
      case 'grapple': ctx.beginPath(); ctx.moveTo(-8, 7); ctx.lineTo(4, -4); ctx.stroke(); ctx.beginPath(); ctx.arc(6, -6, 4, 0.6, 5.2); ctx.stroke(); break;
      case 'lance': ctx.lineWidth = 5; ctx.globalAlpha *= 0.4; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(10, 0); ctx.stroke(); ctx.globalAlpha /= 0.4; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(10, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(-9, 0, 2.6, 0, TAU); ctx.fill(); break;
      case 'dash': ctx.beginPath(); ctx.moveTo(-9, 5); ctx.lineTo(4, 0); ctx.lineTo(-9, -5); ctx.moveTo(-4, 0); ctx.lineTo(-10, 0); ctx.stroke(); ctx.beginPath(); ctx.arc(7, 0, 3, 0, TAU); ctx.fill(); break;
      case 'fold': ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(0, 0); ctx.lineTo(4, 2); ctx.stroke(); break;
      case 'star': ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 - Math.PI / 2, r = i % 2 ? 3 : 9; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.stroke(); break;
      default: if (RY.RenderWyrm) RY.RenderWyrm.icon(ctx, name, c); break;
    }
  }

  function slotsFor(p) {
    const colo = p.form === 'colossus' && p.xf >= 1, lum = p.form === 'lumen' && p.lxT >= LU.XF_DUR, idle = !(p.xf > 0 && p.xf < 1) && !(p.lxT > 0 && p.lxT < LU.XF_DUR) && !p.jump && !p.grap && !p.dash;
    const en = p.en, afford = (c) => lum ? en >= c : true;
    const lockCd = p.lock > 0 ? 1 : 0;
    const F = { key: 'F', name: p.form === 'colossus' ? 'FOLD' : 'COLOSSUS', icon: 'xf', on: idle, cd: 0 };
    const G = { key: 'G', name: p.form === 'lumen' ? 'FOLD' : 'LUMEN', icon: 'lumen', on: idle && (p.form === 'lumen' || p.lock <= 0), cd: p.form === 'lumen' ? 0 : lockCd, lock: p.lock };
    if (lum) {
      return [F, G,
        { key: 'CLICK', name: 'LANCE', icon: 'lance', on: true, cost: LC.min, ok: afford(LC.min), cd: p.beam ? 0 : p.cdBeam / LC.cd, active: !!p.beam || p.chg > 0 },
        { key: 'SPACE', name: 'DASH', icon: 'dash', on: true, cost: LU.DASH.cost, ok: afford(LU.DASH.cost), cd: p.dash ? 1 : p.cdDash / LU.DASH.cd },
        { key: 'R-CLICK', name: 'TIME FOLD', icon: 'fold', on: true, cost: LU.FOLD.cost, ok: afford(LU.FOLD.cost), cd: p.cdFold / LU.FOLD.cd },
        { key: 'SHIFT/E', name: 'STARFALL', icon: 'star', on: true, cost: LU.STAR.cost, ok: afford(LU.STAR.cost), cd: p.cdStar / LU.STAR.cd }];
    }
    if (colo) {
      return [F, G,
        { key: 'CLICK', name: 'MISSILE', icon: 'missile', on: true, cd: p.cdMissile / DC.MISSILE.cd },
        { key: 'SPACE', name: 'JUMP', icon: 'jump', on: true, cd: p.jump ? 1 : p.cdJump / DC.JUMP.cd },
        { key: 'R-CLICK', name: 'TELEPORT', icon: 'tele', on: true, cd: p.cdTele / DC.TELE.cd },
        { key: 'SHIFT/E', name: 'GRAPPLE', icon: 'grapple', on: true, cd: p.grap ? 1 : p.cdGrap / DC.GRAPPLE.cd }];
    }
    const tank = p.form === 'tank' && p.xfT === 0 && p.lxT === 0;
    return [F, G,
      { key: 'CLICK', name: 'FIRE', icon: 'fire', on: tank, cd: p.cool / 12 },
      { key: 'SPACE', name: 'MINE', icon: 'mine', on: tank, cd: p.mineCool / 25 }];
  }

  function hud(ctx, p) {
    const W = COLS * CELL, slots = slotsFor(p), lum = p.form === 'lumen' && p.lxT >= LU.XF_DUR;
    if (RY.RenderWyrm) RY.RenderWyrm.addSlot(slots, p);
    // energy gauge in the top bar, or the lockout countdown
    if (lum || (p.lock > 0 && p.form !== 'lumen') || p.lxT > 0) {
      const x = 814, y = 25, w = 98, k = clamp01(p.en / LU.EN_MAX);
      if (p.lock > 0 && p.form === 'tank') R.text(ctx, `LUMEN LOCK ${(p.lock / 60).toFixed(1)}s`, x, 31, { size: 13, color: '#ff8a6a' });
      else {
        R.text(ctx, 'ENERGY', x, 19, { size: 10, color: 'rgba(243,232,201,0.6)' });
        R.text(ctx, String(Math.round(p.en)), x + w, 19, { size: 10, align: 'right', color: CREAM });
        ctx.fillStyle = 'rgba(243,232,201,0.14)'; R.rr(ctx, x, y, w, 12, 5); ctx.fill();
        const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#7b4fd6'); g.addColorStop(0.65, '#d85cf0'); g.addColorStop(1, '#ffffff');
        ctx.fillStyle = k * LU.EN_MAX < LC.min ? '#ff6a8a' : g; R.rr(ctx, x, y, Math.max(3, w * k), 12, 5); ctx.fill();
        ctx.strokeStyle = 'rgba(243,232,201,0.5)'; ctx.lineWidth = 1; R.rr(ctx, x, y, w, 12, 5); ctx.stroke();
      }
    }
    const sw = 60, gap = 8, x0 = W / 2 - (slots.length * sw + (slots.length - 1) * gap) / 2, y0 = ROWS * CELL + HUD - 54;
    ctx.save();
    if (p.alive && p.y > ROWS * CELL - 120 && Math.abs(p.x - W / 2) < W / 2 - x0 + 60) ctx.globalAlpha = 0.25;
    ctx.fillStyle = 'rgba(10,14,26,0.62)'; R.rr(ctx, x0 - 10, y0 - 8, slots.length * (sw + gap) - gap + 20, 58, 10); ctx.fill();
    slots.forEach((sl, i) => {
      const x = x0 + i * (sw + gap), usable = sl.on && sl.ok !== false, ready = usable && sl.cd <= 0;
      ctx.fillStyle = usable ? CREAM : 'rgba(243,232,201,0.28)'; R.rr(ctx, x, y0, sw, 46, 6); ctx.fill();
      if (lum && sl.cost) { ctx.fillStyle = usable ? 'rgba(123,79,214,0.22)' : 'rgba(123,79,214,0.1)'; R.rr(ctx, x, y0, sw, 46, 6); ctx.fill(); }
      if (ready || sl.active) { ctx.strokeStyle = lum ? '#d85cf0' : '#53f0d8'; ctx.lineWidth = 2; R.rr(ctx, x, y0, sw, 46, 6); ctx.stroke(); }
      ctx.save(); ctx.translate(x + sw / 2, y0 + 17); icon(ctx, sl.icon, usable ? (lum && sl.cost ? VIO_D : CORAL_D) : 'rgba(184,67,29,0.5)'); ctx.restore();
      if (sl.cd > 0 && sl.on) {
        ctx.save(); R.rr(ctx, x, y0, sw, 46, 6); ctx.clip(); ctx.fillStyle = 'rgba(20,27,43,0.62)';
        ctx.beginPath(); ctx.moveTo(x + sw / 2, y0 + 23); ctx.arc(x + sw / 2, y0 + 23, 50, -Math.PI / 2, -Math.PI / 2 - TAU * Math.min(1, sl.cd), true); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      R.text(ctx, sl.name, x + sw / 2, y0 + 41, { size: sl.name.length > 8 ? 8.5 : 9.5, align: 'center', color: usable ? INK : 'rgba(20,27,43,0.5)' });
      R.text(ctx, sl.key, x + sw / 2, y0 - 1, { size: 9.5, align: 'center', color: CREAM, shadow: 'rgba(8,12,24,0.8)', sd: 1 });
      if (lum && sl.cost) {
        ctx.fillStyle = usable ? VIO : 'rgba(106,69,200,0.45)'; ctx.beginPath(); ctx.moveTo(x + sw - 17, y0 + 7); ctx.lineTo(x + sw - 13, y0 + 3); ctx.lineTo(x + sw - 9, y0 + 7); ctx.lineTo(x + sw - 13, y0 + 11); ctx.closePath(); ctx.fill();
        R.text(ctx, String(sl.cost), x + sw - 7, y0 + 11, { size: 9, color: usable ? VIO_D : 'rgba(58,42,138,0.5)' });
      }
      if (sl.lock > 0) R.text(ctx, (sl.lock / 60).toFixed(1) + 's', x + sw / 2, y0 + 25, { size: 12, align: 'center', color: '#fff', shadow: 'rgba(8,12,24,0.9)', sd: 1 });
    });
    ctx.restore();
    return true;
  }

  RY.RenderLumen = { reset, consume, update, owns, drawPlayer, drawFloor, drawAbove, drawScreen, reticle, hud, drawBird, drawRibbons, state: RL };
})();
