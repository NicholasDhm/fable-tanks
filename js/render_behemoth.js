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

  // slate hide, seafoam edges, living coral; warm amber for the beam
  const FOAM = '#d3f0e2', FOAM_D = '#9fd6c4', TEAL = '#238a8e', TEAL_L = '#3fb7b0', AMBER = '#ffb13b', CREAM = '#f3e8c9';
  const TISSUE = [[58, 120, 196], [96, 158, 224], [139, 190, 238], [190, 220, 248]];
  const DROP = ['#bfe3ff', '#8fc8f4', '#e9f6ff', '#6fb0e8', '#fffaf0'];
  const SHARD = ['#5b9fe0', '#8cc4f2', '#bfe0fa', '#e6f4ff', '#3f7fc4'];
  const CORAL_C = ['#e5603a', '#f6865c', '#b8401f', '#ffb48e'];
  const TREES = 5;

  const RB = {
    parts: [], floor: [], wet: [], cuts: [], cracks: [], scars: [], waves: [], warps: [], after: [], on: false, o: null,
    aimA: 0, ign: 0, flare: 0, warn: 0, flash: 0, hitFlash: 0, subK: 0, roar: 0, heave: 0, flinch: 0, mv: 0, rock: 0, neck: 0, tail: 0, lastHull: 0, recoil: 0,
    reefK: [1, 1, 1, 1, 1], seen: new WeakSet(), plates: 5, charge: 0, fire: 0, wave: 0, drips: 0,
    bend: new Float64Array(8), bw: new Float64Array(8), bv: new Float64Array(8), bx: 0, by: 0, bsim: null,
    wk: new Float64Array(96), wkI: 0, wkN: 0
  };

  function reset() {
    for (const k of ['parts', 'floor', 'wet', 'cuts', 'cracks', 'scars', 'waves', 'warps', 'after']) RB[k].length = 0;
    RB.on = false; RB.o = null; RB.flare = RB.warn = RB.flash = RB.hitFlash = RB.subK = RB.roar = RB.heave = RB.flinch = RB.recoil = RB.ign = RB.charge = RB.fire = RB.wave = 0;
    RB.reefK = [1, 1, 1, 1, 1]; RB.plates = 5; RB.drips = 0; RB.bend.fill(0); RB.bsim = null; RB.wkN = 0;
  }
  // the body behind the neck root lags the head through a turn: a chain of damped springs on world angle, each joint
  // chasing the one ahead of it (the first is the head's own heading), so the bend grows toward the tail and the tail
  // swings a little past before it settles. Drawing only: the sim's heading is the head's.
  const BK = 0.32, BD = 0.6, BMAX = 0.35;
  function bendReset(p, sim) { RB.bw.fill(p.hull); RB.bv.fill(0); RB.bend.fill(0); RB.bx = p.x; RB.by = p.y; RB.bsim = sim; }
  function bendStep(p, sim) {
    const W = RB.bw, V = RB.bv, n = W.length;
    if (RB.bsim !== sim || Math.abs(p.x - RB.bx) + Math.abs(p.y - RB.by) > 40 || Math.abs(wrap(p.hull - W[0])) > 0.5) bendReset(p, sim);
    RB.bx = p.x; RB.by = p.y;
    for (let q = 0; q < 2; q++) {
      W[0] = p.hull;
      for (let i = 1; i < n; i++) {
        V[i] += (BK * wrap(W[i - 1] - W[i]) - BD * V[i]) * 0.5; W[i] += V[i] * 0.5;
        const d = wrap(W[i] - W[i - 1]);
        if (d > BMAX || d < -BMAX) { W[i] = W[i - 1] + (d > 0 ? BMAX : -BMAX); V[i] = 0; }
      }
    }
    for (let i = 0; i < n; i++) RB.bend[i] = wrap(W[i] - p.hull);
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
  // a broken-off piece of coral, tumbling
  function flyCoral(x, y, ang, n, size) {
    for (let i = 0; i < n; i++) {
      const a = ang + rnd(-0.8, 0.8), v = rnd(2, 4.4);
      add({ kind: 'coral', x, y, z: rnd(8, 16), vz: rnd(4, 7), g: 0.36, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 76, max: 76, size: (size || 1) * rnd(0.8, 1.15), rot: rnd(0, TAU), vr: rnd(-0.35, 0.35), drag: 0.985, color: pick(CORAL_C) });
    }
  }
  // chunks of a broken wall cell, thrown away from the beast, and the cracks left in the floor
  function wallChunks(e, sim) {
    const p = sim && sim.player, D = (sim && sim.palette) || (RY.DISTRICTS && RY.DISTRICTS[(sim && sim.district) || 0]) || {};
    const top = e.breakable ? D.brkTop || '#f4937c' : D.wallTop || '#f8ead0', side = e.breakable ? D.brkSide || '#a8432f' : D.wallSide || '#bda47e', mid = e.breakable ? D.brk || '#e5705a' : D.wall || '#e2cfae';
    const base = p ? Math.atan2(e.y - p.y, e.x - p.x) : rnd(0, TAU);
    for (let i = 0; i < 8; i++) {
      const a = base + rnd(-1, 1) + (i % 3 === 0 ? rnd(-2, 2) : 0), v = rnd(2.4, 6.5), cx = e.x + rnd(-14, 14), cy = e.y + rnd(-14, 14);
      add({ kind: 'chunk', x: cx, y: cy, z: rnd(6, 16), vz: rnd(4, 9), g: 0.38, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(90, 140), max: 120, size: rnd(7, 13), rot: rnd(0, TAU), vr: rnd(-0.3, 0.3), drag: 0.97, top, side, mid });
    }
    dust(e.x, e.y, 6, 1.8); dust(e.x, e.y, 3, 0.8);
    RB.scars.push({ cx: e.cx, cy: e.cy, t: 0, seed: Math.random() * 50, mid, side }); if (RB.scars.length > 60) RB.scars.shift();
  }
  function wetPatch(x, y, r, life) { RB.wet.push({ x, y, r, t: 0, life: life || 330, seed: Math.random() * 50 }); if (RB.wet.length > 10) RB.wet.shift(); }
  function gridWarp(x, y, R0, R1, life, amp, band) { RB.warps.push({ x, y, r0: R0, r1: R1, t: 0, life, amp, band }); if (RB.warps.length > 8) RB.warps.shift(); }


  // ---------- the Reefjaw: art in body space (nominal px, origin on the spine between shoulders and hips, snout along +x) ----------
  // pose o: T, rot (body world angle: lighting), up (local height lean), shx/shy (shadow offset), gt/mv (gait cycle 0..1, moving 0..1), rock, tail, neck,
  // jaw, fan (frills), glow, wave (charge light, tail to head), fire, rear (bellow), look, blink, flash, sink, reefK[5]
  const RJ = (function () {
    const ss = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const ramp = (stops) => { const c = stops.map(hex); return (b) => { b = clamp01(b) * (c.length - 1); const i = Math.min(c.length - 2, Math.floor(b)), k = b - i; return `rgb(${c[i].map((v, j) => Math.round(v + (c[i + 1][j] - v) * k)).join(',')})`; }; };
    const path = (ctx, pts) => { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); };
    const poly = (ctx, pts) => { ctx.beginPath(); path(ctx, pts); };
    const fillPoly = (ctx, pts, c) => { ctx.fillStyle = c; poly(ctx, pts); ctx.fill(); };
    const addPoly = (ctx, pts) => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } path(ctx, a < 0 ? pts.slice().reverse() : pts); };
    const mirror = (pts) => pts.concat(pts.slice(0, -1).reverse().map(([x, y]) => [x, -y]));

    // dusky slate hide, seafoam edges and spots, coral crown, frills and reef
    const SKIN = ramp(['#161f33', '#25344f', '#364b6c', '#4d6688', '#6f8daf', '#a9c2d8']);
    const CORAL = ramp(['#7c2414', '#b8401f', '#e5603a', '#f6865c', '#ffb48e', '#ffe1cc']);
    const EDGE = '#9ff2dc', FOAM_C = '#8ff0d6', FOAM_RGB = [143, 240, 214], BONE = '#f6ecd2', INK_C = 'rgba(8,14,30,0.5)', MOUTH = '#3a0d14', EW = 2;
    const HEAD_S = 62, NECK0 = 34, TAIL0 = 36, TAIL_S = -148, GA = 17, U0 = [-0.16, -0.7];
    const BODY = [[68, 16], [58, 22], [46, 31], [34, 37], [20, 37], [6, 33], [-8, 30], [-20, 31], [-30, 29], [-40, 23], [-54, 19], [-70, 16], [-84, 14], [-96, 14.5], [-108, 20], [-120, 23], [-132, 19], [-141, 10], [-146, 2]];
    const mixc = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const hwAt = (s) => { for (let i = 0; i < BODY.length - 1; i++) if (s <= BODY[i][0] && s >= BODY[i + 1][0]) { const k = (BODY[i][0] - s) / (BODY[i][0] - BODY[i + 1][0]); return BODY[i][1] + (BODY[i + 1][1] - BODY[i][1]) * k; } return 2; };

    // o.bend: the body's lag behind the head, local angles at the knots s = NECK0 - i * BEND_DS (0 at the neck root, so the
    // head and mouth never move); the body behind the neck root is laid out backward from it
    const BEND_N = 8, BEND_DS = 30;
    function bendAt(bd, s) {
      if (!bd || s >= NECK0) return 0;
      const f = (NECK0 - s) / BEND_DS, i = Math.min(BEND_N - 2, f | 0), k = Math.min(1, f - i);
      return bd[i] + (bd[i + 1] - bd[i]) * k;
    }
    function spine(o) {
      const T = o.T || 0, tail = o.tail || 0, neck = o.neck || 0, rock = o.rock || 0, mv = o.mv || 0, yaw = rock * 0.1, step = 2, bd = o.bend;
      const F = [{ x: 0, y: 0, a: yaw }];
      let x = 0, y = 0;
      for (let s = step; s <= 80; s += step) { const a = yaw + neck * 0.6 * ss(NECK0, HEAD_S, s); x += Math.cos(a) * step; y += Math.sin(a) * step; F.push({ x, y, a }); }
      const R0 = F[NECK0 / step], B = [R0];
      x = R0.x; y = R0.y;
      for (let s = NECK0 - step; s >= TAIL_S - 30; s -= step) {
        const u = clamp01((-s - TAIL0) / (-TAIL_S - TAIL0)), a = yaw - (tail * 1.05 * u + Math.sin(T * 0.06 - u * 4.2) * 0.16 * u * (1 + 0.5 * mv) + rock * 0.4 * u) + bendAt(bd, s);
        x -= Math.cos(a) * step; y -= Math.sin(a) * step; B.push({ x, y, a });
      }
      return (s) => {
        const fw = s >= NECK0, arr = fw ? F : B, f = (fw ? s : NECK0 - s) / step, i = Math.min(arr.length - 2, Math.floor(f)), k = f - i, p = arr[i], q = arr[i + 1];
        return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: p.a + (q.a - p.a) * k };
      };
    }
    // the hind legs ride the bent hips: a rigid move of the flat leg drawing onto the spine at the hip (identity when straight)
    const HIP = -6;
    function hipT(P, o) {
      const da = bendAt(o.bend, HIP);
      if (!da) return null;
      const h = P(HIP), r = P(NECK0), c = Math.cos(da), s = Math.sin(da), y0 = (o.rock || 0) * 0.1, qx = r.x - Math.cos(y0) * (NECK0 - HIP), qy = r.y - Math.sin(y0) * (NECK0 - HIP);
      return [c, s, -s, c, h.x - (c * qx - s * qy), h.y - (s * qx + c * qy)];
    }
    const onHip = (ctx, m, fn) => { if (!m) { fn(); return; } ctx.save(); ctx.transform(m[0], m[1], m[2], m[3], m[4], m[5]); fn(); ctx.restore(); };
    const nrm = (a) => [Math.sin(a), -Math.cos(a)];
    const side = (P, hw, sg) => { const n = nrm(P.a); return [P.x + n[0] * hw * sg, P.y + n[1] * hw * sg]; };
    function lightOf(o) { const r = -(o.rot || 0), lx = -0.6, ly = -0.8; return [lx * Math.cos(r) - ly * Math.sin(r), lx * Math.sin(r) + ly * Math.cos(r)]; }
    const litAt = (L, a) => { const n = nrm(a); return 0.5 + 0.5 * (n[0] * L[0] + n[1] * L[1]); };
    const outline = (P, st) => st.map(([s, hw]) => side(P(s), hw, 1)).concat(st.map(([s, hw]) => side(P(s), hw, -1)).reverse());
    function edged(ctx, pts, c) { ctx.strokeStyle = c || EDGE; ctx.lineWidth = EW * 2; poly(ctx, pts); ctx.stroke(); }

    // charge light: 0..1 behind the wave front (which runs from the tail fin to the snout), pulsing along the body while firing
    function lvl(o, s) {
      const w = o.wave || 0, f = o.fire || 0;
      let v = w > 0 ? ss(0, 26, (TAIL_S - 2 + w * 232) - s) : 0;
      if (f > 0) v = Math.max(v, f * (0.78 + 0.22 * Math.sin((o.T || 0) * 0.35 - s * 0.045)));
      return v;
    }
    const heat = (l) => `rgb(${mixc(FOAM_RGB, [255, 190, 70], clamp01(l)).map(Math.round).join(',')})`;

    function tube(ctx, P, st, L, pal) {
      for (let i = st.length - 2; i >= 0; i--) {
        const A = P(st[i][0]), B = P(st[i + 1][0]), ha = st[i][1], hb = st[i + 1][1];
        const alt = (i % 2 ? 0.03 : -0.03) - 0.14 * clamp01((-st[i][0] - 30) / 100) + 0.05 * clamp01((st[i][0] - 10) / 30), l = litAt(L, (A.a + B.a) / 2);
        for (const [sg, lt] of [[1, l], [-1, 1 - l]]) {
          fillPoly(ctx, [[A.x, A.y], side(A, ha * 0.55, sg), side(B, hb * 0.55, sg), [B.x, B.y]], pal(lt * 0.6 + 0.26 + alt));
          fillPoly(ctx, [side(A, ha * 0.55, sg), side(A, ha, sg), side(B, hb, sg), side(B, hb * 0.55, sg)], pal(lt * 0.6 + 0.04 + alt));
        }
        ctx.strokeStyle = INK_C; ctx.lineWidth = 0.7; const a1 = side(A, ha * 0.55, 1), a2 = side(A, ha * 0.55, -1);
        ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(A.x, A.y); ctx.lineTo(a2[0], a2[1]); ctx.stroke();
      }
    }
    function rails(pts, ws) {
      const Lr = [], Rr = [];
      pts.forEach((p, i) => {
        const a0 = i > 0 ? Math.atan2(p[1] - pts[i - 1][1], p[0] - pts[i - 1][0]) : null, a1 = i < pts.length - 1 ? Math.atan2(pts[i + 1][1] - p[1], pts[i + 1][0] - p[0]) : null;
        const a = a0 == null ? a1 : a1 == null ? a0 : Math.atan2(Math.sin(a0) + Math.sin(a1), Math.cos(a0) + Math.cos(a1)), n = nrm(a), w = ws[i] / 2;
        Lr.push([p[0] + n[0] * w, p[1] + n[1] * w]); Rr.push([p[0] - n[0] * w, p[1] - n[1] * w]);
      });
      return { L: Lr, R: Rr, pts, out: Lr.concat(Rr.slice().reverse()) };
    }
    function shadeRails(ctx, r, L, pal, k) {
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = Math.atan2(r.pts[i + 1][1] - r.pts[i][1], r.pts[i + 1][0] - r.pts[i][0]), lt = litAt(L, a), alt = i % 2 ? 0.04 : 0;
        fillPoly(ctx, [r.L[i], r.L[i + 1], r.pts[i + 1], r.pts[i]], pal(lt * 0.55 + 0.22 + k + alt));
        fillPoly(ctx, [r.pts[i], r.pts[i + 1], r.R[i + 1], r.R[i]], pal((1 - lt) * 0.55 + 0.08 + k + alt));
      }
    }
    function mass(c, rx, ry, a) { const out = []; for (let i = 0; i < 8; i++) { const t = (i / 8) * TAU + Math.PI / 8; out.push([c[0] + Math.cos(t) * rx * Math.cos(a) - Math.sin(t) * ry * Math.sin(a), c[1] + Math.cos(t) * rx * Math.sin(a) + Math.sin(t) * ry * Math.cos(a)]); } return out; }
    function shadeMass(ctx, m, c, L, pal, k) {
      for (let i = 0; i < 8; i++) {
        const p = m[i], q = m[(i + 1) % 8], mx = (p[0] + q[0]) / 2 - c[0], my = (p[1] + q[1]) / 2 - c[1], d = Math.hypot(mx, my) || 1;
        fillPoly(ctx, [c, p, q], pal((0.5 + 0.5 * (mx / d * L[0] + my / d * L[1])) * 0.62 + 0.12 + k));
      }
    }

    // ---------- limbs: a walking gait, each foot plants on its own footfall (k: 0 front left, 1 back right, 2 front right, 3 back left) ----------
    function foot(o, k) {
      const mv = o.mv || 0;
      if (mv < 0.01) return { dx: 0, up: 0 };
      const f = ((((o.gt || 0) - k / 4) % 1) + 1) % 1;
      let dx, up;
      if (f < 0.75) { dx = GA * (1 - 2 * f / 0.75); up = 0; }
      else { const q = (f - 0.75) / 0.25, e = q * q * (3 - 2 * q); up = Math.pow(Math.sin(Math.PI * q), 0.6); dx = -GA + 2 * GA * e + 4 * up; }
      return { dx: dx * mv, up: up * mv };
    }
    function limbGeo(sg, fore, g, U) {
      const lx = U[0] * g.up * 18, ly = U[1] * g.up * 18, sc = 1 + g.up * 0.36;
      if (fore) {
        const pts = [[30, 32 * sg], [38, 54 * sg], [56 + g.dx + lx, 58 * sg + ly], [64 + g.dx + lx, 54 * sg + ly]];
        return { arm: rails(pts, [28, 22, 17, 15]), foot: pts[3], ground: [64 + g.dx, 54 * sg], ang: -0.25 * sg, r: 18, sc, up: g.up };
      }
      const c = [-16, 33 * sg], ft = [8 + g.dx + lx, 52 * sg + ly];
      return { leg: rails([[-10, 42 * sg], [-2 + g.dx * 0.5 + lx * 0.4, 50 * sg + ly * 0.4], ft], [20, 16, 13]), c, m: mass(c, 24, 18, 0.3 * sg), foot: ft, ground: [8 + g.dx, 52 * sg], ang: 0.2 * sg, r: 19, sc, up: g.up };
    }
    function limbs(o) {
      const U = o.up || U0, f = [foot(o, 0), foot(o, 1), foot(o, 2), foot(o, 3)];
      return { fore: [limbGeo(-1, true, f[0], U), limbGeo(1, true, f[2], U)], hind: [limbGeo(-1, false, f[3], U), limbGeo(1, false, f[1], U)] };
    }
    function webFoot(ctx, g2, pal, mode) {
      ctx.save(); ctx.translate(g2.foot[0], g2.foot[1]); ctx.rotate(g2.ang); ctx.scale(g2.sc, g2.sc);
      const r = g2.r, toes = [-0.75, -0.25, 0.25, 0.75].map((a) => [Math.cos(a) * r, Math.sin(a) * r]);
      const web = [[0, -r * 0.35]].concat(toes.map(([x, y], i) => [x * (i % 3 ? 1 : 0.95), y]), [[0, r * 0.35]]);
      if (mode === 'edge') { edged(ctx, web); ctx.restore(); return; }
      fillPoly(ctx, web, 'rgba(143,240,214,0.55)');
      ctx.strokeStyle = 'rgba(20,60,70,0.5)'; ctx.lineWidth = 0.8; ctx.beginPath(); for (let i = 1; i < web.length - 2; i++) { const m = [(web[i][0] + web[i + 1][0]) * 0.42, (web[i][1] + web[i + 1][1]) * 0.42]; ctx.moveTo(web[i][0], web[i][1]); ctx.lineTo(m[0], m[1]); ctx.lineTo(web[i + 1][0], web[i + 1][1]); } ctx.stroke();
      toes.forEach(([x, y]) => {
        const a = Math.atan2(y, x), n = [-Math.sin(a) * 2.6, Math.cos(a) * 2.6];
        fillPoly(ctx, [[n[0], n[1]], [x * 0.92 + n[0] * 0.6, y * 0.92 + n[1] * 0.6], [x * 0.92 - n[0] * 0.6, y * 0.92 - n[1] * 0.6], [-n[0], -n[1]]], pal(y < 0 ? 0.62 : 0.36));
        fillPoly(ctx, [[x * 0.88 + n[0] * 0.7, y * 0.88 + n[1] * 0.7], [x * 1.18, y * 1.18], [x * 0.88 - n[0] * 0.7, y * 0.88 - n[1] * 0.7]], BONE);
      });
      const pad = [[-r * 0.45, -r * 0.42], [r * 0.25, -r * 0.5], [r * 0.45, 0], [r * 0.25, r * 0.5], [-r * 0.45, r * 0.42]];
      fillPoly(ctx, pad, pal(0.58)); fillPoly(ctx, [[-r * 0.45, 0], [r * 0.45, 0], [r * 0.25, r * 0.5], [-r * 0.45, r * 0.42]], pal(0.32));
      ctx.restore();
    }

    // ---------- broad finned tail: coral membrane with seafoam ribs on both sides of the paddle ----------
    function tailFin(ctx, P, o, mode) {
      const S = [-92, -100, -108, -116, -124, -132, -139, -145], ext = [3, 9, 15, 19, 18, 14, 9, 3], lit = lvl(o, -118);
      for (const sg of [-1, 1]) {
        const inner = S.map((s) => side(P(s), hwAt(s) - 2, sg)), outer = S.map((s, i) => side(P(s - 3), hwAt(s) + ext[i], sg));
        const shape = inner.concat(outer.slice().reverse());
        if (mode === 'edge') { edged(ctx, shape); continue; }
        const lt = sg < 0 ? 0.8 : 0.45;
        fillPoly(ctx, shape, CORAL(lt));
        for (let i = 0; i < S.length - 1; i++) if (i % 2) fillPoly(ctx, [inner[i], outer[i], outer[i + 1], inner[i + 1]], CORAL(lt - 0.25));
        if (lit > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; fillPoly(ctx, shape, `rgba(255,170,60,${0.5 * lit})`); ctx.restore(); }
        ctx.strokeStyle = lit > 0.02 ? heat(lit) : FOAM_C; ctx.lineWidth = 1.1; ctx.beginPath(); S.forEach((s, i) => { ctx.moveTo(inner[i][0], inner[i][1]); ctx.lineTo(outer[i][0], outer[i][1]); }); ctx.stroke();
      }
    }

    // ---------- reef on the back: staghorn coral trees, rising toward the viewer ----------
    // [s, lateral offset, size, lean (-1..1 across the back)]; one tree per coral point of health, the biggest at the shoulder goes first
    const REEF = [[38, -5, 1.0, -0.5], [18, 6, 1.25, 0.45], [-4, -6, 1.1, -0.35], [-26, 5, 0.85, 0.5], [-46, -2, 0.55, -0.2]];
    function reefGeo(P, o) {
      const up = o.up || U0, T = o.T || 0, out = [];
      REEF.forEach(([s, off, k0, lean], i) => {
        const g = o.reefK ? o.reefK[i] : 1, k = k0 * (0.16 + 0.84 * clamp01(g));
        const B = P(s), n = nrm(B.a), t = [Math.cos(B.a), Math.sin(B.a)], base = [B.x + n[0] * off, B.y + n[1] * off], sw = Math.sin(T * 0.05 + i * 1.3) * 1.2 * k;
        const dir = (a, b) => [up[0] + t[0] * a - n[0] * b, up[1] + t[1] * a - n[1] * b];
        const at = (p, d, h) => [p[0] + d[0] * h + sw * h / 30, p[1] + d[1] * h];
        const d0 = dir(0.15, lean * 0.5), trunk = at(base, d0, 14 * k);
        const d1 = dir(0.55, lean * 0.6 + 0.35), d2 = dir(-0.45, lean * 0.6 - 0.35);
        const b1 = at(trunk, d1, 20 * k), b2 = at(trunk, d2, 17 * k);
        const t1 = at(b1, dir(0.2, lean + 0.6), 11 * k), t2 = at(b2, dir(-0.4, lean - 0.5), 9 * k), t3 = at(b1, dir(0.9, lean * 0.2), 8 * k);
        out.push({ s, base, k, h: 34 * k, segs: [[base, trunk, 6.5 * k, 5.2 * k], [trunk, b1, 5 * k, 3.6 * k], [trunk, b2, 4.6 * k, 3.2 * k], [b1, t1, 3.4 * k, 2.2 * k], [b2, t2, 3 * k, 2 * k], [b1, t3, 3 * k, 2 * k]], tips: [t1, t2, t3] });
      });
      return out;
    }
    function branch(ctx, a, b, wa, wb, c1, c2) {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), n = nrm(ang);
      fillPoly(ctx, [[a[0] + n[0] * wa, a[1] + n[1] * wa], [b[0] + n[0] * wb, b[1] + n[1] * wb], b, a], c1);
      fillPoly(ctx, [a, b, [b[0] - n[0] * wb, b[1] - n[1] * wb], [a[0] - n[0] * wa, a[1] - n[1] * wa]], c2);
      ctx.fillStyle = c1; ctx.beginPath(); ctx.arc(b[0], b[1], wb, 0, TAU); ctx.fill();
    }
    function reef(ctx, P, o) {
      const R_ = reefGeo(P, o);
      ctx.fillStyle = 'rgba(6,10,24,0.32)';
      R_.forEach((r) => r.segs.forEach(([a, b, wa]) => { ctx.beginPath(); ctx.ellipse((a[0] + b[0]) / 2 + r.h * 0.16, (a[1] + b[1]) / 2 + r.h * 0.42, wa + 1, wa + 1, 0, 0, TAU); ctx.fill(); }));
      R_.forEach((r) => {
        ctx.lineCap = 'round'; ctx.strokeStyle = CORAL(0.08);
        r.segs.forEach(([a, b, wa]) => { ctx.lineWidth = wa * 2 + 2.4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
        r.segs.forEach(([a, b, wa, wb], i) => branch(ctx, a, b, wa, wb, CORAL(0.72 + i * 0.03), CORAL(0.4 + i * 0.03)));
        r.tips.forEach((t) => { ctx.fillStyle = CORAL(1); ctx.beginPath(); ctx.arc(t[0], t[1], 2.6 * r.k, 0, TAU); ctx.fill(); });
        ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(r.base[0], r.base[1], Math.max(2.4, 3.5 * r.k), 0, TAU); ctx.fill();
        const l = lvl(o, r.s + 8);
        if (l > 0.02) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'round';
          r.segs.forEach(([a, b, wa]) => { ctx.strokeStyle = `rgba(255,176,70,${0.55 * l})`; ctx.lineWidth = wa * 2 + 1; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); });
          r.tips.forEach((t) => { const R2 = 9 * r.k + 4, g = ctx.createRadialGradient(t[0], t[1], 0, t[0], t[1], R2); g.addColorStop(0, `rgba(255,246,214,${0.95 * l})`); g.addColorStop(1, 'rgba(255,170,60,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(t[0], t[1], R2, 0, TAU); ctx.fill(); });
          ctx.restore();
        }
      });
    }
    // the reef's upper branches alone: what still pokes up through the paper while the beast swims under it, each out of a little slit
    function tips(ctx, P, o, T) {
      const R_ = reefGeo(P, o);
      ctx.lineCap = 'round';
      R_.forEach((r) => {
        r.segs.forEach(([a, b, wa, wb], si) => {
          if (!si) return;
          const a2 = [a[0] + (b[0] - a[0]) * (si < 3 ? 0.55 : 0.2), a[1] + (b[1] - a[1]) * (si < 3 ? 0.55 : 0.2)], w = Math.max(1.2, wa * 0.8), g = w + 2.5;
          ctx.fillStyle = 'rgba(4,8,20,0.55)'; ctx.beginPath(); ctx.ellipse(a2[0], a2[1] + 1, g + 1.5, g * 0.6, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(243,232,201,0.85)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.ellipse(a2[0], a2[1] + 1, g + 1.5, g * 0.6, 0, 0.15, Math.PI - 0.15); ctx.stroke();
          branch(ctx, a2, b, w, wb * 0.9, CORAL(0.72), CORAL(0.4));
          ctx.fillStyle = CORAL(1); ctx.beginPath(); ctx.arc(b[0], b[1], 2.4 * r.k, 0, TAU); ctx.fill();
        });
      });
      void T;
    }
    // under the paper: the fins that still cut through it, each rising out of a slit (tail paddle and the jaw frills)
    function fins(ctx, P, o) {
      const S = [-100, -108, -116, -124, -132, -139], ext = [9, 15, 19, 18, 14, 9];
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const sg of [-1, 1]) {
        const inner = S.map((s) => side(P(s), hwAt(s) + 1, sg)), outer = S.map((s, i) => side(P(s - 3), hwAt(s) + ext[i], sg));
        ctx.strokeStyle = 'rgba(4,8,20,0.6)'; ctx.lineWidth = 4; ctx.beginPath(); inner.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
        const shape = inner.concat(outer.slice().reverse());
        edged(ctx, shape, 'rgba(159,242,220,0.9)');
        fillPoly(ctx, shape, CORAL(sg < 0 ? 0.78 : 0.48));
        for (let i = 0; i < S.length - 1; i += 2) fillPoly(ctx, [inner[i], outer[i], outer[i + 1], inner[i + 1]], CORAL(sg < 0 ? 0.55 : 0.28));
        ctx.strokeStyle = 'rgba(243,232,201,0.9)'; ctx.lineWidth = 1.3; ctx.beginPath(); inner.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
      }
      const h = headFrame(P, o), T = o.T || 0;
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.a);
      for (const sg of [-1, 1]) {
        const f = frillPts(sg, 0.25, T), pts = f.pts.slice(3);
        ctx.strokeStyle = 'rgba(4,8,20,0.6)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(f.c[0] - 14, f.c[1]); ctx.lineTo(f.c[0] + 14, f.c[1]); ctx.stroke();
        edged(ctx, [f.c].concat(pts), 'rgba(159,242,220,0.9)');
        for (let i = 0; i < pts.length - 1; i++) fillPoly(ctx, [f.c, pts[i], pts[i + 1]], i % 2 ? CORAL(sg < 0 ? 0.55 : 0.3) : (sg < 0 ? '#ffe9d6' : '#d9bfae'));
        ctx.strokeStyle = 'rgba(243,232,201,0.9)'; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.moveTo(f.c[0] - 12, f.c[1]); ctx.lineTo(f.c[0] + 12, f.c[1]); ctx.stroke();
      }
      ctx.restore();
    }
    // the paper lifted over the back: a lit flank and a shaded flank along the spine, a crest fold and creases opening
    // back from the fins; a = strength, sp = speed 0..1
    function ridge(ctx, P, o, a, sp) {
      const L = lightOf(o);
      for (let i = 0; i < BODY.length - 1; i++) {
        const s0 = BODY[i][0], s1 = BODY[i + 1][0], A = P(s0), B = P(s1), l = litAt(L, (A.a + B.a) / 2), w0 = BODY[i][1] + 6, w1 = BODY[i + 1][1] + 6;
        for (const sg of [-1, 1]) {
          const lt = sg > 0 ? l : 1 - l;
          fillPoly(ctx, [[A.x, A.y], side(A, w0, sg), side(B, w1, sg), [B.x, B.y]], lt > 0.5 ? `rgba(243,232,201,${a * 0.34 * (lt - 0.5) * 2})` : `rgba(2,4,12,${a * 0.5 * (0.5 - lt) * 2})`);
        }
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(243,232,201,${0.5 * a})`; ctx.lineWidth = 1.6; ctx.beginPath();
      for (let s = -140; s <= 140; s += 10) { const q = P(s); s === -140 ? ctx.moveTo(q.x, q.y) : ctx.lineTo(q.x, q.y); }
      ctx.stroke();
      const len = 10 + 22 * sp;
      ctx.lineWidth = 1.1;
      for (const [s, hw] of [[60, 24], [-12, 40], [-90, 20]]) for (const sg of [-1, 1]) {
        const q = P(s), b = side(q, hw, sg), t = [Math.cos(q.a), Math.sin(q.a)], n = nrm(q.a);
        for (let j = 0; j < 2; j++) {
          const sp2 = 0.35 + j * 0.3, e = [b[0] - t[0] * len * (1 - j * 0.3) + n[0] * sg * len * sp2, b[1] - t[1] * len * (1 - j * 0.3) + n[1] * sg * len * sp2];
          ctx.strokeStyle = `rgba(2,4,12,${0.35 * a})`; ctx.beginPath(); ctx.moveTo(b[0] + 0.8, b[1] + 1); ctx.lineTo(e[0] + 0.8, e[1] + 1); ctx.stroke();
          ctx.strokeStyle = `rgba(243,232,201,${0.26 * a})`; ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(e[0], e[1]); ctx.stroke();
        }
      }
    }
    // the spine sampled into a flat array (x, y, half width per point), body space, snout first
    function samples(o, out, n) {
      const P = spine(o);
      for (let i = 0; i < n; i++) {
        const s = 142 - i * (292 / (n - 1)), q = P(s);
        out[i * 3] = q.x; out[i * 3 + 1] = q.y; out[i * 3 + 2] = s > 68 ? 4 + 18 * clamp01((142 - s) / 74) : hwAt(s);
      }
    }

    // ---------- head: long narrow snout with a spoon tip, fanned frills at the jaw, a crown of coral horns ----------
    const HS = 1.0, SK = [[-4, 14], [6, 21], [18, 22], [28, 17], [40, 11.5], [54, 9.5], [64, 9.5], [72, 11], [78, 7], [80, 0]];
    const hsOf = (o) => HS * (1 + 0.18 * (o.rear || 0));
    function headFrame(P, o) { const H = P(HEAD_S), b = -7 * (o.rear || 0); return { x: H.x + Math.cos(H.a) * b, y: H.y + Math.sin(H.a) * b, a: H.a }; }
    function mouth(o) { const h = headFrame(spine(o), o), mx = (70 + 6 * (o.jaw || 0)) * hsOf(o); return { x: h.x + Math.cos(h.a) * mx, y: h.y + Math.sin(h.a) * mx, a: h.a }; }
    function frillPts(sg, fan, T) {
      const c = [14, 16 * sg], R_ = 25 + 7 * fan, n = 10, sweep = Math.PI * (0.78 + 0.2 * fan), pts = [];
      for (let i = 0; i <= n; i++) { const t = Math.PI * 0.95 - (i / n) * sweep, r = R_ * (i % 2 ? 0.78 : 1) + Math.sin(T * 0.07 + i) * 0.6; pts.push([c[0] + Math.cos(t) * r, c[1] + Math.sin(t) * r * sg]); }
      return { c, pts };
    }
    const fanOf = (o) => clamp01(Math.max(o.fan || 0, (o.jaw || 0) * 0.85));
    const CROWN = [[[-2, 9], [-22, 22], [-40, 26]], [[-22, 22], [-30, 36]], [[-12, 16], [-14, 30]], [[-31, 25], [-44, 18]]];
    // the tall features (crown, frills) lean with the scene's fixed height direction: offset from where the flat drawing already sits
    function leanOf(o, a) {
      const up = o.up || U0, c = Math.cos(a), s = Math.sin(a), dx = up[0] - U0[0], dy = up[1] - U0[1];
      return [dx * c + dy * s, -dx * s + dy * c];
    }
    function head(ctx, P, o, L) {
      const h = headFrame(P, o), jaw = o.jaw || 0, glow = o.glow || 0, T = o.T || 0, fan = fanOf(o), look = o.look || 0, bl = o.blink || 0, ln = leanOf(o, h.a), hs = hsOf(o);
      ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.a); ctx.scale(hs, hs);
      const lt = litAt(L, h.a), fs = (x) => (x > 24 ? 24 + (x - 24) * (1 - 0.3 * jaw) : x), skull = SK.map(([x, y]) => [fs(x), y]);
      const fr = [-1, 1].map((sg) => frillPts(sg, fan, T));
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.save(); ctx.translate(ln[0] * 9, ln[1] * 9);
      const crownPass = (w, col) => { for (const sg of [-1, 1]) CROWN.forEach((br, bi) => { ctx.strokeStyle = col(sg, bi); ctx.lineWidth = w(bi); ctx.beginPath(); br.forEach(([x, y], i) => (i ? ctx.lineTo(x, y * sg) : ctx.moveTo(x, y * sg))); ctx.stroke(); }); };
      crownPass((bi) => (bi ? 5.5 : 8.5) + EW * 2, () => EDGE);
      ctx.restore();
      ctx.save(); ctx.translate(ln[0] * 5, ln[1] * 5); fr.forEach((f) => edged(ctx, [f.c].concat(f.pts))); ctx.restore();
      ctx.save(); ctx.translate(ln[0] * 9, ln[1] * 9);
      crownPass((bi) => (bi ? 5.5 : 8.5), (sg, bi) => CORAL(sg < 0 ? 0.7 - bi * 0.04 : 0.38));
      crownPass((bi) => (bi ? 2 : 3), (sg) => CORAL(sg < 0 ? 0.92 : 0.6));
      for (const sg of [-1, 1]) [[-40, 26], [-30, 36], [-14, 30], [-44, 18]].forEach(([x, y]) => { ctx.fillStyle = CORAL(1); ctx.beginPath(); ctx.arc(x, y * sg, 2.4, 0, TAU); ctx.fill(); });
      ctx.restore();
      ctx.save(); ctx.translate(ln[0] * 5, ln[1] * 5);
      fr.forEach((f, si) => {
        const sg = si ? 1 : -1;
        for (let i = 0; i < f.pts.length - 1; i++) fillPoly(ctx, [f.c, f.pts[i], f.pts[i + 1]], i % 2 ? CORAL(sg < 0 ? 0.55 : 0.3) : (sg < 0 ? '#ffe9d6' : '#d9bfae'));
        ctx.strokeStyle = 'rgba(120,40,20,0.45)'; ctx.lineWidth = 0.7; ctx.beginPath(); f.pts.forEach((p) => { ctx.moveTo(f.c[0], f.c[1]); ctx.lineTo(p[0], p[1]); }); ctx.stroke();
        const wl = lvl(o, 60);
        if (wl > 0.02) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (let i = 0; i < f.pts.length - 1; i += 2) fillPoly(ctx, [f.c, f.pts[i], f.pts[i + 1]], `rgba(255,180,70,${0.4 * wl})`); ctx.restore(); }
      });
      ctx.restore();
      // lower jaw and open maw
      let J = null;
      const tipX = 80 + 8 * jaw;
      if (jaw > 0.02) {
        J = mirror([[10, 20], [24, 18 + 2 * jaw], [40, 12 + 3 * jaw], [56, 10 + 2 * jaw], [70, 10 + 2 * jaw], [tipX - 4, 8 + jaw], [tipX, 0]]);
        edged(ctx, J);
      }
      edged(ctx, mirror(skull));
      if (J) {
        fillPoly(ctx, J, SKIN(0.25));
        const M = J.map(([x, y]) => [x + 2, y * 0.62]);
        fillPoly(ctx, M, MOUTH);
        fillPoly(ctx, [[26, -4], [tipX - 14, -3], [tipX - 10, 0], [tipX - 14, 3], [26, 4]], '#7d2a34');
        for (let i = 0; i < M.length; i++) {
          const a = M[i], b = M[(i + 1) % M.length]; if (a[0] < 22 && b[0] < 22) continue;
          for (const k of [0.2, 0.55, 0.85]) { const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, sg = y < 0 ? -1 : 1; if (Math.abs(y) < 2) continue; fillPoly(ctx, [[x - 1.6, y], [x, y - sg * 5], [x + 1.6, y]], BONE); }
        }
      }
      if (glow > 0.01) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const cx = 50 + 18 * jaw, R_ = 22 + 26 * glow, gr = ctx.createRadialGradient(cx, 0, 0, cx, 0, R_);
        gr.addColorStop(0, `rgba(255,246,214,${0.95 * glow})`); gr.addColorStop(0.35, `rgba(255,196,90,${0.7 * glow})`); gr.addColorStop(1, 'rgba(255,140,40,0)');
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, 0, R_, 0, TAU); ctx.fill(); ctx.restore();
      }
      for (const sg of [-1, 1]) {
        const l = sg < 0 ? lt : 1 - lt, Q = skull.map(([x, y]) => [x, y * 0.5]);
        for (let i = 0; i < skull.length - 1; i++) {
          const alt = i % 2 ? 0.04 : -0.04;
          fillPoly(ctx, [[Q[i][0], 0], [Q[i][0], Q[i][1] * sg], [Q[i + 1][0], Q[i + 1][1] * sg], [Q[i + 1][0], 0]], SKIN(l * 0.6 + 0.3 + alt));
          fillPoly(ctx, [[Q[i][0], Q[i][1] * sg], [skull[i][0], skull[i][1] * sg], [skull[i + 1][0], skull[i + 1][1] * sg], [Q[i + 1][0], Q[i + 1][1] * sg]], SKIN(l * 0.6 + 0.08 + alt));
        }
      }
      ctx.strokeStyle = INK_C; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(fs(80), 0); ctx.stroke();
      for (const sg of [-1, 1]) for (let i = 0; i < 7; i++) {
        const x0 = 34 + i * 6.6, x = fs(x0), y = (x0 < 40 ? 12 : x0 > 66 ? 10.5 : 9.6) * sg, len = 5 + (i === 5 ? 3 : 0) + jaw * 2;
        fillPoly(ctx, [[x - 1.5, y - sg * 0.5], [x + len * 0.35, y + sg * len], [x + 1.5, y - sg * 0.5]], BONE);
      }
      // seafoam spots down the snout, slit eyes of light under a ridge that follow the aim
      for (const sg of [-1, 1]) {
        const l = sg < 0 ? lt : 1 - lt;
        fillPoly(ctx, [[2, 12 * sg], [12, 19.5 * sg], [30, 13.5 * sg], [24, 9 * sg], [10, 9 * sg]], SKIN(l * 0.5 + 0.4));
        ctx.strokeStyle = EDGE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(2, 12 * sg); ctx.lineTo(12, 19.5 * sg); ctx.lineTo(30, 13.5 * sg); ctx.stroke();
        const ex = Math.cos(look) * 1.6, ey = Math.sin(look) * 1.3, sq = 1 - 0.85 * bl, cy = 11.6 * sg;
        const eye = [[30, 11.2 * sg], [17, 13.6 * sg], [11, 12 * sg], [21, 10.6 * sg]].map(([x, y]) => [x + ex, cy + (y - cy) * sq + ey]);
        if (glow > 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,200,110,${0.55 * glow})`; ctx.lineWidth = 4; poly(ctx, eye); ctx.stroke(); ctx.restore(); }
        fillPoly(ctx, eye, glow > 0.3 ? '#fff0c8' : '#f4fff9');
        ctx.fillStyle = 'rgba(8,14,30,0.8)'; ctx.beginPath(); ctx.ellipse(20 + ex * 2 + Math.cos(look) * 1.2, cy + ey * 1.6, 2.1, 0.9 * sq + 0.15, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = FOAM_C; [[44, 5], [52, 6], [60, 5.4]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(fs(x), y * sg, 1.5, 0, TAU); ctx.fill(); });
        ctx.fillStyle = 'rgba(8,14,30,0.85)'; ctx.beginPath(); ctx.ellipse(fs(75), 4 * sg, 2, 1, sg * 0.4, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    // a submerging body fades as one layer (no see-through overlaps); falls back to plain alpha off-DOM
    function layered(ctx, alpha, fn, force) {
      if ((alpha >= 0.999 && !force) || typeof document === 'undefined' || !ctx.getTransform) { ctx.save(); ctx.globalAlpha *= alpha; fn(ctx); ctx.restore(); return; }
      const c = layered.c || (layered.c = document.createElement('canvas'));
      if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) { c.width = ctx.canvas.width; c.height = ctx.canvas.height; }
      const x = c.getContext && c.getContext('2d');
      if (!x) { ctx.save(); ctx.globalAlpha *= alpha; fn(ctx); ctx.restore(); return; }
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(ctx.getTransform()); fn(x);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha *= alpha; ctx.drawImage(c, 0, 0); ctx.restore();
    }
    function draw(ctx, o) {
      o = o || {};
      const fl = o.flash || 0;
      layered(ctx, 1 - (o.sink || 0), (c) => {
        drawBody(c, o);
        if (fl > 0.02 && c.canvas) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = `rgba(255,255,255,${0.6 * fl})`; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore(); }
      }, fl > 0.02);
    }
    function drawBody(ctx, o) {
      const P = spine(o), L = lightOf(o), lb = limbs(o), glow = o.glow || 0, T = o.T || 0, br = Math.sin(T * 0.045) * (o.breath == null ? 1 : o.breath);
      const body = outline(P, BODY), w = o.wave || 0;
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.scale(1 + 0.006 * br, 1 + 0.014 * br);
      const hm = hipT(P, o);
      onHip(ctx, hm, () => lb.hind.forEach((h) => { webFoot(ctx, h, SKIN, 'edge'); edged(ctx, h.leg.out); edged(ctx, h.m); }));
      tailFin(ctx, P, o, 'edge'); edged(ctx, body);
      onHip(ctx, hm, () => lb.hind.forEach((h) => { webFoot(ctx, h, SKIN); shadeRails(ctx, h.leg, L, SKIN, 0); shadeMass(ctx, h.m, h.c, L, SKIN, 0.02); }));
      tailFin(ctx, P, o);
      tube(ctx, P, BODY, L, SKIN);
      // seafoam spots in two rows along the flanks; the charge light turns them amber from the tail forward
      for (let s = 40; s >= -128; s -= 9) for (const sg of [-1, 1]) {
        const hw = BODY.reduce((a, b) => (Math.abs(b[0] - s) < Math.abs(a[0] - s) ? b : a))[1], p = side(P(s), hw * 0.72, sg), l = lvl(o, s), rr = (1.6 + 1.4 * clamp01(hw / 34)) * (1 + 0.3 * l);
        ctx.globalAlpha = clamp01((sg < 0 ? 0.95 : 0.6) + 0.4 * l); ctx.fillStyle = l > 0.02 ? heat(l) : FOAM_C; ctx.beginPath(); ctx.arc(p[0], p[1], rr, 0, TAU); ctx.fill();
        if (l > 0.05) { ctx.globalAlpha = 1; ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,190,80,${0.34 * l})`; ctx.beginPath(); ctx.arc(p[0], p[1], rr * 2.7, 0, TAU); ctx.fill(); ctx.restore(); }
      }
      ctx.globalAlpha = 1;
      // a row of larger overlapping paper scale-plates down the spine, tail end first so the shoulder plates lap over
      if (typeof window === 'undefined' || !window.__noScales) for (let s = -122; s <= 30; s += 10) {
        const Q = P(s), hw = hwAt(s), w = hw * 0.46 + 2, ln = 15, lt = litAt(L, Q.a), c = Math.cos(Q.a), sn = Math.sin(Q.a), n = nrm(Q.a), tp = [Q.x + c * ln * 0.5, Q.y + sn * ln * 0.5];
        const tl = [Q.x - c * ln * 0.5 + n[0] * w, Q.y - sn * ln * 0.5 + n[1] * w], tr = [Q.x - c * ln * 0.5 - n[0] * w, Q.y - sn * ln * 0.5 - n[1] * w], m = [Q.x - c * ln * 0.35, Q.y - sn * ln * 0.35];
        const k = 0.5 - 0.14 * clamp01((-s - 30) / 100);
        fillPoly(ctx, [tp, tl, m], SKIN(lt * 0.5 + k)); fillPoly(ctx, [tp, m, tr], SKIN((1 - lt) * 0.5 + k - 0.03));
        ctx.strokeStyle = 'rgba(8,14,30,0.38)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tp[0], tp[1]); ctx.lineTo(tr[0], tr[1]); ctx.stroke();
        ctx.strokeStyle = 'rgba(159,242,220,0.5)'; ctx.beginPath(); ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tp[0], tp[1]); ctx.stroke();
      }
      lb.fore.forEach((f) => { webFoot(ctx, f, SKIN, 'edge'); webFoot(ctx, f, SKIN); edged(ctx, f.arm.out); shadeRails(ctx, f.arm, L, SKIN, 0.04); });
      if (glow > 0.01) {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        for (const sg of [-1, 1]) {
          ctx.strokeStyle = `rgba(255,190,90,${0.55 * glow})`; ctx.lineWidth = 5; ctx.beginPath();
          [[34, 30], [46, 27], [56, 20], [66, 15]].forEach(([s, hw], i) => { const p = side(P(s), hw, sg); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.stroke();
          ctx.strokeStyle = `rgba(255,240,200,${0.8 * glow})`; ctx.lineWidth = 1.6; ctx.stroke();
        }
        ctx.restore();
      }
      // the wave front itself: a band of light crossing the body
      if (w > 0.005 && w < 0.995 && !o.fire) {
        const sf = TAU_S(w), Pf = P(sf), hw = hwAt(Math.min(sf, 68)) + 3, a = side(Pf, hw, 1), b = side(Pf, hw, -1), e = ss(0, 0.06, w) * (1 - ss(0.9, 0.995, w));
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(Pf.x, Pf.y, 0, Pf.x, Pf.y, 34); g.addColorStop(0, `rgba(255,236,170,${0.6 * e})`); g.addColorStop(0.5, `rgba(255,180,70,${0.28 * e})`); g.addColorStop(1, 'rgba(255,140,40,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(Pf.x, Pf.y, 34, 0, TAU); ctx.fill();
        ctx.lineCap = 'round'; ctx.strokeStyle = `rgba(255,214,120,${0.7 * e})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        ctx.strokeStyle = `rgba(255,252,230,${0.9 * e})`; ctx.lineWidth = 1.4; ctx.stroke();
        ctx.restore();
      }
      reef(ctx, P, o);
      head(ctx, P, o, L);
      ctx.restore();
    }
    const TAU_S = (w) => TAIL_S - 2 + w * 232;

    function shadow(ctx, o) {
      o = o || {};
      const P = spine(o), lb = limbs(o), sx = o.shx != null ? o.shx : 12, sy = o.shy != null ? o.shy : 18, sink = o.sink || 0, hs = hsOf(o), rear = o.rear || 0;
      ctx.save(); ctx.fillStyle = o.shadowColor || 'rgba(6,10,22,0.42)';
      if (sink > 0) ctx.globalAlpha *= 1 - sink;
      ctx.translate(sx, sy); ctx.beginPath();
      addPoly(ctx, outline(P, BODY.map(([s, hw]) => [s, s < -90 ? hw + 12 : hw])));
      lb.fore.forEach((f) => { addPoly(ctx, f.arm.out); ctx.moveTo(f.ground[0] + 17, f.ground[1]); ctx.ellipse(f.ground[0] + 3, f.ground[1], 14, 12, 0, 0, TAU); });
      onHip(ctx, hipT(P, o), () => lb.hind.forEach((h) => { addPoly(ctx, h.leg.out); addPoly(ctx, h.m); ctx.moveTo(h.ground[0] + 20, h.ground[1]); ctx.ellipse(h.ground[0] + 4, h.ground[1], 16, 14, 0, 0, TAU); }));
      const H = headFrame(P, o), c = Math.cos(H.a), s = Math.sin(H.a), ox = rear * 8, oy = rear * 12, tf = (x, y) => [H.x + (c * x - s * y) * hs + ox, H.y + (s * x + c * y) * hs + oy];
      addPoly(ctx, mirror(SK.map(([x, y]) => tf(x, y))));
      for (const sg of [-1, 1]) { const f = frillPts(sg, fanOf(o), o.T || 0); addPoly(ctx, [f.c].concat(f.pts).map(([x, y]) => tf(x, y))); addPoly(ctx, [[-2, 6 * sg], [-40, 28 * sg], [-30, 38 * sg], [-10, 18 * sg]].map(([x, y]) => tf(x, y))); }
      if (!o.noReef) reefGeo(P, o).forEach((r) => r.segs.forEach(([a, b, wa]) => { const k = 1.8 * r.k; ctx.moveTo(b[0] + sx * k + wa + 2, b[1] + sy * k); ctx.ellipse(b[0] + sx * k, b[1] + sy * k, wa + 2, wa + 2, 0, 0, TAU); }));
      ctx.fill('nonzero'); ctx.restore();
    }
    // a pose for drawing in a given world angle
    function base(rot, T) {
      const c = Math.cos(rot), s = Math.sin(rot);
      return { T, rot, up: [U0[0] * c + U0[1] * s, -U0[0] * s + U0[1] * c], shx: 12 * c + 18 * s, shy: -12 * s + 18 * c };
    }
    const at = (o, s) => spine(o)(s);
    const PLANT = [[64 + GA, -56], [8 + GA, 52], [64 + GA, 56], [8 + GA, -52]];
    // where foot k plants, in body space; the hind pair rides the bent hips
    function plant(k, o) {
      const f = PLANT[k], m = k % 2 && o ? hipT(spine(o), o) : null;
      return m ? [m[0] * f[0] + m[2] * f[1] + m[4], m[1] * f[0] + m[3] * f[1] + m[5]] : f;
    }
    const waveJaw = (w) => ss(36, 78, TAU_S(w)), waveFan = (w) => ss(30, 66, TAU_S(w)), waveGlow = (w) => ss(40, 82, TAU_S(w));
    return { waveJaw, waveFan, waveGlow, draw, shadow, mouth, tips: (ctx, o) => tips(ctx, spine(o), o, o.T || 0), base, at, plant, layered, lvl, samples, fins: (ctx, o) => fins(ctx, spine(o), o), ridge: (ctx, o, a, sp) => ridge(ctx, spine(o), o, a, sp), reefGeo: (o) => reefGeo(spine(o), o), GA, HEAD_S };
  })();

  // ---------- events ----------
  function mouthWorld(p) {
    const o = RB.o;
    if (!o) return [p.x + Math.cos(p.hull) * BH.NOSE, p.y + Math.sin(p.hull) * BH.NOSE];
    const m = RJ.mouth(o), c = Math.cos(p.hull), s = Math.sin(p.hull);
    return [p.x + m.x * c - m.y * s, p.y + m.x * s + m.y * c];
  }
  function footPos(e) {
    const f = RJ.plant(e.side | 0, RB.o), c = Math.cos(e.hull), s = Math.sin(e.hull);
    return [e.x + f[0] * c - f[1] * s, e.y + f[0] * s + f[1] * c];
  }
  // coral tree i (0 = shoulder) in world space
  function treeWorld(e, i) {
    const o = RB.o || RJ.base(e.hull, fx.time), g = RJ.reefGeo(o)[i], r = g.segs[3][1], w = toWorld(e, r[0], r[1]);
    return w;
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
        const x = e.x, y = e.y, c = Math.cos(e.hull), s = Math.sin(e.hull), hx = x + c * 130, hy = y + s * 130;
        shards(x, y, 58, 5.2, 11.5, 0); shards(x, y, 26, 7.4, 8, 0); drops(x, y, 80, 4.2, 12, 0);
        shards(hx, hy, 30, 6.6, 10, 0, e.hull, 1.1); drops(hx, hy, 40, 4, 11, 0);
        for (let i = 0; i < 4; i++) ripple(x, y, 90 + i * 34, 44 + i * 6, i * 5, 5 - i * 0.7);
        ripple(hx, hy, 120, 40, 2, 5); ripple(hx, hy, 170, 46, 8, 4);
        addF({ kind: 'spray', x, y, size: 150, life: 30, max: 30, delay: 0 });
        addF({ kind: 'spray', x: hx, y: hy, size: 120, life: 28, max: 28, delay: 2 });
        press(hx + c * 6, hy + s * 6, 190, 48, 6, 13); press(hx, hy, 150, 46, 14, 11); press(hx, hy, 110, 44, 22, 9); press(hx, hy, 80, 40, 30, 7);
        bloom(x, y - 8, 150, 26, '255,230,160', 4);
        steam(x, y, 10, 2.4); steam(hx, hy, 8, 2.4);
        wetPatch(x, y, 100, 360);
        RB.flash = 0.7; RB.ign = 1; RB.flare = 1.6; RB.roar = 1; RB.heave = 1; RB.recoil = 0.8;
        fx.shake = Math.max(fx.shake, 20);
        break;
      }
      case 'behemothFoldDone': ripple(e.x, e.y, 50, 24, 0, 3); break;
      case 'behemothStep': {
        const [fx_, fy_] = footPos(e);
        dust(fx_, fy_, 7, 1.7); drops(fx_, fy_, 4, 1.4, 2.8, 0);
        ripple(fx_, fy_, 30, 18, 0, 2.4, '230,240,250');
        gridWarp(fx_, fy_, 4, 110, 28, 4, 28);
        fx.shake = Math.max(fx.shake, 2.2);
        RB.heave = Math.max(RB.heave, 0.22);
        break;
      }
      case 'behemothCharge': RB.flare = Math.max(RB.flare, 0.3); break;
      case 'behemothChargeCancel': sparks(e.x, e.y, 10, 2.5, '255,210,130'); break;
      case 'behemothBeamStart': {
        RB.recoil = 1; RB.flash = Math.max(RB.flash, 0.3); RB.flare = 1.9;
        const nx = e.x + Math.cos(e.ang) * BH.NOSE, ny = e.y + Math.sin(e.ang) * BH.NOSE;
        bloom(nx, ny - 4, 120, 18, '255,220,140'); bloom(nx, ny - 4, 64, 12, '255,255,235');
        press(nx, ny, 90, 26, 0, 8); sparks(nx, ny, 22, 6.5);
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
          const i = clamp(4 - e.plates, 0, 4), w = treeWorld(e, i), side = Math.random() < 0.5 ? -1 : 1;
          flyCoral(w[0], w[1], e.hull + side * Math.PI / 2, 3, 1.3); flyCoral(w[0], w[1], e.hull + side * Math.PI / 2, 4, 0.6);
          shards(w[0], w[1], 4, 3, 4, 0); sparks(w[0], w[1], 12, 4.4, '255,225,160'); ripple(w[0], w[1], 40, 20, 0, 3);
          RB.hitFlash = 1; RB.flinch = 1; RB.reefK[i] = 0; fx.shake = Math.max(fx.shake, 6);
        } else { const i = clamp(4 - e.plates + 1, 0, 4), w = treeWorld(e, i); sparks(w[0], w[1], 10, 2.6, '190,255,230'); ripple(w[0], w[1], 34, 18, 0, 2, '190,255,230'); }
        break;
      case 'behemothCollapse':
        for (let i = 0; i < 5; i++) { const w = treeWorld(e, i); flyCoral(w[0], w[1], e.hull + (i % 2 ? 1 : -1) * rnd(0.6, 2.2), 2, 1.2); }
        shards(e.x, e.y, 30, 5.4, 8, 0); drops(e.x, e.y, 44, 3.6, 8, 0); ripple(e.x, e.y, 120, 40, 0, 5); ripple(e.x, e.y, 80, 34, 8, 4);
        press(e.x, e.y, 110, 36, 0, 10); sparks(e.x, e.y, 24, 6, '255,225,160'); wetPatch(e.x, e.y, 70, 280);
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
        if (p) { const hm = mouthWorld(p); shards(hm[0], hm[1], 16, 5, 9, 0, p.hull, 0.9); }
        for (let i = 0; i < 4; i++) ripple(x, y, r * (1.0 + i * 0.5), 38 + i * 6, i * 4, 5 - i);
        addF({ kind: 'spray', x, y, size: r * 1.9, life: 24, max: 24, delay: 0 });
        press(x, y, r * 1.5, 34, 0, 10); steam(x, y, 8, 2.4); bloom(x, y - 6, 110, 20, '255,230,160');
        wetPatch(x, y, r * 1.05, 330); RB.ign = 1; RB.flare = 1.2; RB.flash = Math.max(RB.flash, 0.35); RB.roar = Math.max(RB.roar, 0.85); RB.heave = 1;
        fx.shake = Math.max(fx.shake, 16);
        break;
      }
      case 'behemothBellow': {
        RB.waves.push({ x: e.x, y: e.y, t: 0, seed: Math.random() * 50 });
        RB.roar = 1.2; RB.flare = 1.0;
        const hm = p ? mouthWorld(p) : [e.x, e.y], c = Math.cos(e.hull), s = Math.sin(e.hull);
        press(hm[0], hm[1], 90, 28, 0, 10); press(hm[0], hm[1], 140, 34, 6, 8);
        for (let i = 0; i < 26; i++) { const a = i * TAU / 26; fx.parts.push({ kind: 'smoke', x: hm[0] + Math.cos(a) * 24, y: hm[1] + Math.sin(a) * 24, vx: Math.cos(a) * 3.2 + c, vy: Math.sin(a) * 3.2 + s, life: 32, max: 32, size: rnd(5, 8), drag: 0.95, thin: true }); }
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
    // bhWallBreak does not carry the form id as a prefix, so the form's consume hook never sees it: read it from the tick's events
    if (sim && sim.events) for (const e of sim.events) if (e.type === 'bhWallBreak' && !RB.seen.has(e)) { RB.seen.add(e); wallChunks(e, sim); }
    if (RB.flare > 0) RB.flare *= 0.94; if (RB.flare < 0.01) RB.flare = 0;
    if (RB.warn > 0) RB.warn--;
    RB.flash *= 0.9; RB.hitFlash *= 0.9; RB.ign *= 0.96; RB.recoil *= 0.9; RB.roar *= 0.965; RB.heave *= 0.9; RB.flinch *= 0.88;
    for (const k of ['wet', 'cuts', 'cracks', 'scars', 'warps', 'waves']) for (const q of RB[k]) q.t++;
    RB.wet = RB.wet.filter((w) => w.t < w.life);
    RB.cuts = RB.cuts.filter((c) => c.t < 700);
    RB.scars = RB.scars.filter((c) => c.t < 1100);
    RB.warps = RB.warps.filter((w) => w.t < w.life);
    RB.waves = RB.waves.filter((w) => w.t < 52);
    for (const f of RB.after) f.life--;
    RB.after = RB.after.filter((f) => f.life > 0);
    if (p && p.alive && owns(p)) {
      if (!RB.on) { RB.on = true; RB.aimA = p.turret; RB.lastHull = p.hull; RB.subK = 0; RB.plates = p.bhPl; RB.mv = 0; RB.neck = 0; RB.tail = 0; RB.reefK = [0, 1, 2, 3, 4].map((i) => (i > 4 - p.bhPl ? 1 : 0)); bendReset(p, sim); }
      bendStep(p, sim);
      const d = wrap(p.turret - RB.aimA); RB.aimA += Math.sign(d) * Math.min(Math.abs(d), 0.16);
      const th = wrap(p.hull - RB.lastHull); RB.lastHull = p.hull;
      RB.tail *= 0.9;
      const look = clamp(wrap(p.turret - p.hull), -1.2, 1.2), nk = look * 0.5 + clamp(th * 16, -1, 1) * 0.45 + Math.sin(T * 0.021) * 0.05;
      RB.neck += (clamp(nk, -1, 1) - RB.neck) * 0.1;
      const st = p.bhSub, sk = st === 1 ? sst(p.bhSubT / SW.dive, 0, 1) : st === 2 ? 1 : st === 3 ? 1 - sst(p.bhSubT / SW.rise, 0, 1) : 0;
      RB.subK += (sk - RB.subK) * 0.5; if (Math.abs(sk - RB.subK) < 0.02) RB.subK = sk;
      const rd = ready(p), chg = p.bhChg > 0 ? p.bhChg / LC.charge : 0, fire = p.bhBeam ? 1 : 0;
      RB.charge = chg; RB.fire += (fire - RB.fire) * 0.3;
      // the charge light follows the charge exactly, and drains back when it is let go
      if (chg > 0) RB.wave = chg; else if (fire) RB.wave = 1; else RB.wave = Math.max(0, RB.wave - 0.04);
      if (p.bhBel) RB.roar = Math.max(RB.roar, 1);
      if (rd && p.bhSub === 0) RB.plates = p.bhPl;
      for (let i = 0; i < TREES; i++) { const want = i > 4 - p.bhPl ? 1 : 0; if (RB.reefK[i] < want) RB.reefK[i] = Math.min(want, RB.reefK[i] + 0.04); else if (RB.reefK[i] > want) RB.reefK[i] = Math.max(want, RB.reefK[i] - 0.2); }
      // gait: each foot plants on its own footfall, the body rocks on the planted pair and the tail swings against it
      const sp = Math.hypot(p.vx, p.vy), mvT = rd && !p.bhSub ? clamp01(sp / 0.3) : 0;
      RB.mv += (mvT - RB.mv) * 0.12;
      const cyc = 4 * BH.STRIDE, gt = ((((p.bhSide || 0) * BH.STRIDE + (p.bhStride || 0)) % cyc) + cyc) % cyc / cyc;
      RB.rock += (Math.sin(gt * TAU * 2 + 0.6) * RB.mv - RB.rock) * 0.25;
      const o = Object.assign(RJ.base(p.hull, T), {
        gt, mv: RB.mv, rock: RB.rock + Math.sin(T * 0.9) * RB.flinch * 0.5, tail: RB.tail + RB.flinch * 0.5, neck: RB.neck - RB.flinch * 0.3,
        jaw: Math.max(RB.roar > 0.02 ? Math.min(1.2, RB.roar) : 0, RJ.waveJaw(RB.wave), RB.fire),
        fan: Math.max(RJ.waveFan(RB.wave), Math.min(1, RB.roar * 1.2), RB.fire, 0.05 + 0.12 * Math.pow(Math.max(0, Math.sin(T * 0.023 + 1.3)), 8) + 0.08 * Math.pow(Math.max(0, Math.sin(T * 0.037)), 10)),
        glow: Math.max(RJ.waveGlow(RB.wave), RB.fire), wave: RB.wave, fire: RB.fire, rear: Math.min(1, RB.roar * 0.9), flash: RB.hitFlash, reefK: RB.reefK,
        look: clamp(wrap(RB.aimA - p.hull - RB.neck * 0.6), -1, 1), blink: (() => { const ph = T % 260; return ph > 248 ? Math.sin((ph - 248) / 12 * Math.PI) : 0; })(),
        sink: RB.subK, breath: 1, bend: RB.bend
      });
      RB.o = o;
      if (chg > 0 && T % 2 === 0) {
        const sf = -150 + chg * 232, q = RJ.at(o, clamp(sf, -146, 80)), w = toWorld(p, q.x, q.y);
        for (let i = 0; i < 2; i++) {
          const lat = rnd(-26, 26), c = Math.cos(p.hull + q.a), s = Math.sin(p.hull + q.a);
          add({ kind: 'mote', x: w[0] - s * lat, y: w[1] + c * lat, vx: c * 1.6 + s * lat * 0.02, vy: s * 1.6 - c * lat * 0.02, life: 22, max: 22, size: rnd(1.4, 3), col: pick(['255,240,190', '255,255,235', '255,200,110']), drag: 1 });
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
      // the wake: where the tail tip has been, newest first in a ring
      if (p.bhSub && RB.subK > 0.5) {
        const q = RJ.at(o, -150), w = toWorld(p, q.x, q.y), n = RB.wk.length / 2;
        RB.wkI = (RB.wkI + 1) % n; RB.wk[RB.wkI * 2] = w[0]; RB.wk[RB.wkI * 2 + 1] = w[1]; RB.wkN = Math.min(n, RB.wkN + 1);
      } else if (RB.wkN > 0) RB.wkN--;
      if (RB.drips > 0) { RB.drips--; if (T % 2 === 0) { const w = toWorld(p, rnd(-120, 100), rnd(-30, 30)); drops(w[0], w[1], 1, 1.2, 1.6, 0); } }
      if (p.bhT === BH.XF_RING + 1 || p.bhT === BH.XF_RING) RB.drips = 70;
    } else { RB.on = false; RB.o = null; RB.wkN = 0; }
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

  // ---------- paper water ----------
  function tissueDisc(ctx, x, y, Rm, a, T, spread, rot, stretch) {
    if (a <= 0.01 || Rm < 4) return;
    const n = 6;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0); ctx.scale(stretch || 1, 1);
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

  function glowBloom(ctx, x, y, r, a, c0, c1) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,240,${a})`); g.addColorStop(0.25, `rgba(${c0},${a * 0.85})`); g.addColorStop(0.6, `rgba(${c1},${a * 0.4})`); g.addColorStop(1, `rgba(${c1},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.restore();
  }

  // ---------- the player ----------
  const lerpAng = (a, b, k) => a + wrap(b - a) * k;
  // the long shadow of the beast under the paper water, with the coral tips cutting the surface
  function underShape(ctx, x, y, ang, sz, a, tipsA, T) {
    if (a <= 0.01) return;
    const o = Object.assign(RJ.base(ang, T), { shx: 0, shy: 0, shadowColor: `rgba(6,14,34,${a})`, reefK: [1, 1, 1, 1, 1] });
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sz, sz);
    RJ.shadow(ctx, o);
    if (tipsA > 0.01) { ctx.globalAlpha *= tipsA; RJ.tips(ctx, o); }
    ctx.restore();
  }

  // the submerged body seen where it passes under a wall: the same silhouette and crest, on the wall tops
  function overWalls(ctx, p, o, sim, a) {
    const g = sim && sim.grid;
    if (!g || a <= 0.01) return;
    const r = 170, cx0 = Math.max(0, Math.floor((p.x - r) / CELL)), cx1 = Math.min(COLS - 1, Math.floor((p.x + r) / CELL)), cy0 = Math.max(0, Math.floor((p.y - r) / CELL)), cy1 = Math.min(ROWS - 1, Math.floor((p.y + r) / CELL));
    let any = false;
    ctx.save(); ctx.beginPath();
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) if (g[cy] && (g[cy][cx] === 1 || g[cy][cx] === 2)) { ctx.rect(cx * CELL, cy * CELL - 5, CELL, CELL + 5); any = true; }
    if (any) {
      ctx.clip(); ctx.translate(p.x, p.y); ctx.rotate(p.hull);
      RJ.shadow(ctx, underPose(o, `rgba(10,16,34,${0.5 * a})`));
      RJ.ridge(ctx, o, a, 0);
    }
    ctx.restore();
  }
  const UP = {};
  function underPose(o, col) { Object.assign(UP, o); UP.sink = 0; UP.shx = 0; UP.shy = 0; UP.noReef = true; UP.shadowColor = col; return UP; }

  function drawPlayer(ctx, p, sim) {
    const T = fx.time, u = p.bhT, fold = p.form !== 'behemoth', rd = ready(p), sub = RB.subK;
    const mo = p.morph;
    // ---- transformation stages ----
    let ta = 0, waterA = 0, waterR = 0, spread = 1, shA = 0, beastA = 0, rise = 1, sinkOut = 0;
    if (!rd) {
      if (!fold) {
        ta = 1 - sst(u, 4, 34); waterA = sst(u, 0, 20) * (1 - sst(u, 64, 88)); waterR = 40 + 70 * sst(u, 0, 30) + 40 * sst(u, 62, 88); spread = sst(u, 0, 34);
        shA = sst(u, 22, 34) * (1 - sst(u, 56, 64)); beastA = sst(u, 58, 62); rise = backOut(sst(u, 60, 74));
      } else {
        const s = 1 - sst(u, 52, 88);
        ta = 1 - sst(u, 4, 40); waterA = sst(s, 0, 0.3) * sst(u, 0, 14) * 0.95; waterR = 110 + 34 * (1 - sst(u, 20, 80)); spread = 1;
        beastA = 1 - s * s; rise = 1 - 0.7 * s; sinkOut = s;
      }
    } else beastA = 1;
    const hullA = p.hull;
    if (waterA > 0.01) tissueDisc(ctx, p.x, p.y, waterR, waterA * 0.82, T, spread, hullA, 1.35);
    // tank, sinking into the paper water
    if (ta > 0.01 && !mo) {
      const bob = Math.sin(u * 0.33) * 2.4 * (1 - sst(u, 0, 28)), sinkY = fold ? 0 : 12 * sst(u, 8, 34), sc = fold ? 1 : 1 - 0.22 * sst(u, 10, 34);
      const prox = Object.create(p); prox.y = p.y + bob + sinkY; prox.z = 0;
      ctx.save(); ctx.globalAlpha = ta * ta; ctx.translate(prox.x, prox.y); ctx.scale(sc, sc); ctx.translate(-prox.x, -prox.y); R.drawTank(ctx, prox); ctx.restore();
      const veil = fold ? 0 : sst(u, 10, 34) * 0.62;
      if (veil > 0.01) { ctx.save(); ctx.globalAlpha = veil * ta; ctx.fillStyle = 'rgb(96,158,224)'; ctx.beginPath(); ctx.ellipse(p.x, prox.y + 2, 30 * sc, 24 * sc, 0, 0, TAU); ctx.fill(); ctx.restore(); }
    }
    // the vast dark shape circling beneath, its coral tips cutting the surface once around
    if (shA > 0.01 && !fold) {
      const k = sst(u, 28, 62), a = -Math.PI / 2 + TAU * k, orb = 120 * (1 - sst(u, 46, 62)) + 4;
      const sx = p.x + Math.cos(a) * orb, sy = p.y + Math.sin(a) * orb * 0.8, sz = 0.55 + 0.45 * sst(u, 30, 60), ang = lerpAng(a + Math.PI / 2, hullA, sst(u, 44, 62));
      underShape(ctx, sx, sy, ang, sz, 0.62 * shA, sst(u, 33, 42) * (1 - sst(u, 54, 62)) * shA, T);
    }
    // ---- the beast ----
    if (beastA > 0.01 && (u > 56 || rd || fold) && RB.o) {
      const bodyDrop = fold ? sinkOut * 22 : (1 - rise) * 28, sc = fold ? lerp(1, 0.7, sinkOut) : lerp(0.64, 1, clamp(rise, 0, 1.12));
      const o = Object.assign({}, RB.o), bx = p.x, by = p.y + bodyDrop;
      const grow = 1 + 0.045 * RB.heave, rs = RB.recoil * 3.5 + RB.flinch * 5;
      o.sink = Math.max(sub, fold ? sinkOut : 1 - sst(u, 58, 72));
      if (!rd && !fold) { o.jaw = Math.max(o.jaw, sst(u, 60, 70)); o.fan = Math.max(o.fan, sst(u, 60, 70)); }
      ctx.save(); ctx.globalAlpha = clamp(beastA, 0, 1);
      if (!fold && u < 90) { const hc = toWorld(p, 62, 0), rr = 50 + 340 * sst(u, 58, 82); ctx.beginPath(); ctx.arc(hc[0], hc[1], rr, 0, TAU); ctx.clip(); }
      ctx.translate(bx - Math.cos(hullA) * rs, by - Math.sin(hullA) * rs); ctx.rotate(hullA); ctx.scale(sc * grow, sc * grow);
      if (o.sink < 0.99) { RJ.shadow(ctx, o); RJ.draw(ctx, o); }
      // sheets of water sliding off the hide right after the breach
      const sheet = !fold && u > 62 && u < 96 ? sst(u, 62, 66) * (1 - sst(u, 78, 96)) : 0;
      if (sheet > 0.02) {
        ctx.save(); ctx.beginPath(); ctx.ellipse(-3, 0, 150, 40, 0, 0, TAU); ctx.clip(); ctx.lineCap = 'round';
        for (let i = 0; i < 18; i++) {
          const x = -140 + i * 16 + Math.sin(i * 3.7) * 5, sd = i % 2 ? 1 : -1, k2 = clamp01((u - 62) / 30 + Math.sin(i * 2.9) * 0.1), y0 = sd * (4 + 34 * k2);
          ctx.strokeStyle = `rgba(190,226,252,${0.5 * sheet * (1 - k2 * 0.5)})`; ctx.lineWidth = 4 + 2 * Math.sin(i * 2.3);
          ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x - 10, y0 + sd * 16); ctx.stroke();
        }
        ctx.fillStyle = `rgba(150,200,240,${0.14 * sheet})`; ctx.fillRect(-160, -50, 320, 100);
        ctx.restore();
      }
      ctx.restore();
    }
    // ---- submerged: the silhouette and the lifted paper are in the floor layer; on top, the fins and coral that cut through it ----
    if (sub > 0.02 && RB.o) {
      const o = RB.o;
      overWalls(ctx, p, o, sim, sst(sub, 0.15, 0.9));
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(hullA); ctx.globalAlpha = sst(sub, 0.35, 1);
      RJ.fins(ctx, o); RJ.tips(ctx, o);
      ctx.restore();
    }
    if ((rd || (fold && u > 40)) && p.alive) drawPips(ctx, p, p.x, p.y - 78);
  }

  function drawPips(ctx, p, x, y) {
    const n = BH.PLATES, w = 13, g = 4, tw = n * w + (n - 1) * g;
    ctx.save();
    ctx.fillStyle = 'rgba(8,14,30,0.62)'; R.rr(ctx, x - tw / 2 - 5, y - 4, tw + 10, 16, 6); ctx.fill();
    for (let i = 0; i < n; i++) {
      const px = x - tw / 2 + i * (w + g), on = i < p.bhPl;
      ctx.beginPath(); ctx.moveTo(px + 2, y); ctx.lineTo(px + w - 2, y); ctx.lineTo(px + w, y + 4); ctx.lineTo(px + w - 2, y + 8); ctx.lineTo(px + 2, y + 8); ctx.lineTo(px, y + 4); ctx.closePath();
      if (on) { ctx.fillStyle = '#e5603a'; ctx.fill(); ctx.strokeStyle = FOAM; } else { ctx.fillStyle = 'rgba(243,232,201,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(159,214,196,0.35)'; }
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
    const T = fx.time;
    tissueDisc(ctx, p.x, p.y, 110 + 40 * k, 0.8 * Math.min(1, k * 4), T, 1, p.hull, 1.35);
    const o = Object.assign(RJ.base(p.hull, T), { sink: Math.min(1, k * 1.15), reefK: [0, 1, 2, 3, 4].map((i) => (i > 4 - p.bhPl ? 1 : 0)), fan: 0.1, breath: 0 });
    ctx.save(); ctx.translate(p.x, p.y + 18 * k); ctx.rotate(p.hull); ctx.scale(1 - 0.3 * k, 1 - 0.3 * k); RJ.shadow(ctx, o); RJ.draw(ctx, o); ctx.restore();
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

  // ---------- under the paper ----------
  const SN = 27, SPL = new Float64Array(SN * 3), SPW = new Float64Array(SN * 3);
  let gdx = 0, gdy = 0, genv = 0;
  // how the paper over the beast moves a floor point: pushed out from the spine and lifted toward the viewer
  function lift(x, y, a) {
    let best = 1e9, nx = 0, ny = 0;
    for (let i = 0; i < SN - 1; i++) {
      const ax = SPW[i * 3], ay = SPW[i * 3 + 1], bx = SPW[i * 3 + 3], by = SPW[i * 3 + 4], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
      const t = l2 > 1e-6 ? clamp01(((x - ax) * ex + (y - ay) * ey) / l2) : 0, qx = ax + ex * t, qy = ay + ey * t, w = SPW[i * 3 + 2] + (SPW[i * 3 + 5] - SPW[i * 3 + 2]) * t + 12;
      const dx = x - qx, dy = y - qy, u = (dx * dx + dy * dy) / (w * w);
      if (u < best) { best = u; nx = dx; ny = dy; }
    }
    const u = Math.sqrt(best), d = Math.hypot(nx, ny) || 1, e = Math.exp(-best * 1.6);
    genv = e; gdx = nx / d * 13 * a * u * e; gdy = ny / d * 13 * a * u * e - 5 * a * e;
  }
  function gridLift(ctx, p, o, a) {
    RJ.samples(o, SPL, SN);
    const c = Math.cos(p.hull), s = Math.sin(p.hull);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < SN; i++) {
      const lx = SPL[i * 3], ly = SPL[i * 3 + 1], x = p.x + lx * c - ly * s, y = p.y + lx * s + ly * c;
      SPW[i * 3] = x; SPW[i * 3 + 1] = y; SPW[i * 3 + 2] = SPL[i * 3 + 2];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const M = 64, W = COLS * CELL, H = ROWS * CELL;
    x0 = Math.max(0, x0 - M); y0 = Math.max(0, y0 - M); x1 = Math.min(W, x1 + M); y1 = Math.min(H, y1 + M);
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineWidth = 1.3; ctx.strokeStyle = `rgba(243,232,201,${0.16 * a})`; ctx.beginPath();
    for (let pass = 0; pass < 2; pass++) {
      const vert = pass === 0, a0 = vert ? x0 : y0, a1 = vert ? x1 : y1, b0 = vert ? y0 : x0, b1 = vert ? y1 : x1;
      for (let g = Math.ceil(a0 / 20) * 20; g <= a1; g += 20) {
        let pen = false;
        for (let t = b0; t <= b1; t += 5) {
          const x = vert ? g : t, y = vert ? t : g;
          lift(x, y, a);
          if (genv < 0.06 || genv > 0.75) { pen = false; continue; }
          if (pen) ctx.lineTo(x + gdx, y + gdy); else { ctx.moveTo(x + gdx, y + gdy); pen = true; }
        }
      }
    }
    ctx.stroke(); ctx.restore();
  }
  function drawUnder(ctx, sim) {
    const p = sim.player, o = RB.o, sub = RB.subK;
    if (!p || !p.alive || !o || !owns(p)) return;
    const n = RB.wk.length / 2;
    if (RB.wkN > 1) {
      ctx.save(); ctx.lineCap = 'round';
      for (let j = 1; j < RB.wkN; j++) {
        const i0 = ((RB.wkI - j + 1) % n + n) % n, i1 = ((RB.wkI - j) % n + n) % n, k = j / n, f = (1 - k) * (1 - k);
        const ax = RB.wk[i0 * 2], ay = RB.wk[i0 * 2 + 1], bx = RB.wk[i1 * 2], by = RB.wk[i1 * 2 + 1], dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l, sp = 1.5 + 6 * k;
        if (l > 30) continue;
        ctx.strokeStyle = `rgba(2,4,12,${0.4 * f})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(ax, ay + 1); ctx.lineTo(bx, by + 1); ctx.stroke();
        ctx.strokeStyle = `rgba(243,232,201,${0.42 * f})`; ctx.lineWidth = 1.1; ctx.beginPath();
        ctx.moveTo(ax + nx * sp, ay + ny * sp); ctx.lineTo(bx + nx * (sp + 0.1), by + ny * (sp + 0.1)); ctx.moveTo(ax - nx * sp, ay - ny * sp); ctx.lineTo(bx - nx * (sp + 0.1), by - ny * (sp + 0.1)); ctx.stroke();
      }
      ctx.restore();
    }
    if (sub <= 0.02) return;
    const a = sst(sub, 0.15, 0.9), sp = clamp01(Math.hypot(p.vx, p.vy) / 2.5);
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.hull);
    RJ.shadow(ctx, underPose(o, `rgba(4,8,22,${0.6 * a})`));
    RJ.ridge(ctx, o, a, sp);
    ctx.restore();
    gridLift(ctx, p, o, a);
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
    for (const c of RB.scars) {
      const k = c.t / 1100, a = Math.min(1, c.t / 4) * (1 - k * k), x = (c.cx + 0.5) * CELL, y = (c.cy + 0.5) * CELL;
      ctx.save(); ctx.translate(x, y); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.fillStyle = `rgba(8,12,24,${0.22 * a})`; ctx.fillRect(-CELL / 2 + 2, -CELL / 2 + 2, CELL - 4, CELL - 4);
      for (const [col, w] of [[`rgba(6,10,22,${0.75 * a})`, 2.6], [`rgba(243,232,201,${0.28 * a})`, 0.9]]) {
        ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath();
        for (let i = 0; i < 5; i++) { let ax = 0, ay = 0, ang = c.seed + i * 1.26; ctx.moveTo(0, 0); for (let q = 0; q < 3; q++) { ang += Math.sin(c.seed * 3 + i * 5 + q) * 0.6; ax += Math.cos(ang) * 8; ay += Math.sin(ang) * 8; ctx.lineTo(ax, ay); } }
        ctx.stroke();
      }
      ctx.fillStyle = c.mid; ctx.globalAlpha = a;
      for (let i = 0; i < 5; i++) { const ang = c.seed * 2 + i * 1.9, r = 9 + (i * 7) % 9; ctx.fillRect(Math.cos(ang) * r - 1.5, Math.sin(ang) * r - 1.5, 3 + (i % 2), 3); }
      ctx.restore();
    }
    drawUnder(ctx, sim);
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
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const g = (c, a0, a1) => { const gr = ctx.createLinearGradient(b.x0, b.y0, b.x1, b.y1); gr.addColorStop(0, `rgba(${c},${a0 * k})`); gr.addColorStop(1, `rgba(${c},${a1 * k})`); return gr; };
    // seafoam-teal sheath: light on the dark floor
    ctx.globalCompositeOperation = 'lighter';
    strokePts(ctx, pts, 78 * fl, g('40,200,190', 0.09, 0.05)); strokePts(ctx, pts, 58 * fl, g('70,225,205', 0.16, 0.11)); strokePts(ctx, pts, 42 * fl, g('120,240,215', 0.2, 0.15));
    // the body is painted, not added, so it stays amber instead of washing to white
    ctx.globalCompositeOperation = 'source-over';
    strokePts(ctx, pts, 34 * fl, g('232,120,18', 0.78, 0.62)); strokePts(ctx, pts, 24 * fl, g('255,168,34', 0.92, 0.8));
    for (let j = 0; j < 6; j++) {
      const ph = T * 0.045 + j * TAU / 6, lat = Math.sin(ph) * 9 * fl, a = 0.12 + 0.4 * Math.max(0, Math.cos(ph)), q = pts.map((pt, i) => [pt[0] + nx * lat * Math.min(1, i / 2), pt[1] + ny * lat * Math.min(1, i / 2)]);
      strokePts(ctx, q, 3, `rgba(255,208,96,${a * k})`);
    }
    strokePts(ctx, pts, 11 * fl, g('255,214,110', 0.95, 0.85));
    strokePts(ctx, pts, 5 * fl, `rgba(255,250,226,${Math.min(1, k * 1.1)})`);
    ctx.globalCompositeOperation = 'lighter';
    for (const sg of [-1, 1]) strokePts(ctx, pts.map((pt, i) => [pt[0] + nx * sg * 19 * Math.min(1, i / 2), pt[1] + ny * sg * 19 * Math.min(1, i / 2)]), 1.4, `rgba(190,255,235,${0.6 * k})`);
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
    for (const f of RB.after) { const k = f.life / f.max; drawBeam(ctx, f, k * k * 0.5, T, 4); }
    if (p && p.alive && p.bhBeam) {
      const b = p.bhBeam, fl = 1 + 0.1 * Math.sin(T * 1.3) + 0.06 * Math.sin(T * 3.9);
      drawBeam(ctx, b, Math.min(1, 0.6 + b.t * 0.2), T, 4);
      glowBloom(ctx, b.x1, b.y1, 84 * fl, 0.8, '255,200,110', '255,140,50'); glowBloom(ctx, b.x1, b.y1, 38 * fl, 0.9, '255,245,205', '255,200,100');
      glowBloom(ctx, b.x0, b.y0, 46 * fl, 0.75, '255,205,110', '255,150,50');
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
        case 'coral': {
          ctx.fillStyle = 'rgba(8,14,30,0.3)'; ctx.beginPath(); ctx.ellipse(q.x + 2, q.y + 4, q.size * 5, q.size * 3, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2); ctx.translate(q.x, q.y - z); ctx.rotate(q.rot); ctx.lineCap = 'round'; const s0 = q.size;
          for (const [col, w] of [['#7c2414', 5.4], [q.color, 3.8]]) { ctx.strokeStyle = col; ctx.lineWidth = w * s0; ctx.beginPath(); ctx.moveTo(-9 * s0, 0); ctx.lineTo(8 * s0, 0); ctx.moveTo(0, 0); ctx.lineTo(6 * s0, -7 * s0); ctx.moveTo(-3 * s0, 0); ctx.lineTo(-7 * s0, 6 * s0); ctx.stroke(); }
          ctx.fillStyle = '#ffd7bd'; ctx.beginPath(); ctx.arc(8 * s0, 0, 2 * s0, 0, TAU); ctx.fill(); ctx.restore(); break;
        }
        case 'chunk': {
          ctx.fillStyle = 'rgba(8,14,30,0.3)'; ctx.beginPath(); ctx.ellipse(q.x + 2, q.y + 3, q.size * 0.7, q.size * 0.45, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 3); ctx.translate(q.x, q.y - z); ctx.rotate(q.rot); const h = q.size;
          ctx.fillStyle = q.side; ctx.fillRect(-h / 2, -h * 0.35 + 2, h, h * 0.8); ctx.fillStyle = q.top; ctx.fillRect(-h / 2, -h * 0.4, h, h * 0.8); ctx.fillStyle = q.mid; ctx.fillRect(-h / 2 + 1, -h * 0.4 + 1, h - 2, h * 0.8 - 2); ctx.restore(); break;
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
    ctx.setLineDash([3, 9]); ctx.strokeStyle = 'rgba(255,217,138,0.3)'; ctx.lineWidth = 1.5; const lp = mouthWorld(p); ctx.beginPath(); ctx.moveTo(lp[0], lp[1]); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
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
    // needle teeth closing in on an amber dot: the Reefjaw's bite
    ctx.save(); ctx.translate(x, y); ctx.rotate(T * 0.008);
    ctx.fillStyle = low ? '#ff8a8a' : '#f6ecd2';
    for (let i = 0; i < 8; i++) { ctx.rotate(TAU / 8); const l = i % 2 ? 11 : 15; ctx.beginPath(); ctx.moveTo(19, -3); ctx.lineTo(19 - l + 4, 0); ctx.lineTo(19, 3); ctx.closePath(); ctx.fill(); }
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
      case 'beam': ctx.globalAlpha *= 0.4; ctx.beginPath(); ctx.moveTo(2, -2.5); ctx.lineTo(13, -6); ctx.lineTo(13, 6); ctx.lineTo(2, 2.5); ctx.closePath(); ctx.fill(); ctx.globalAlpha /= 0.4; ctx.beginPath(); ctx.moveTo(-12, -2); ctx.lineTo(-3, -8); ctx.lineTo(3, -2.5); ctx.moveTo(-12, 2); ctx.lineTo(-3, 8); ctx.lineTo(3, 2.5); ctx.stroke(); ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(13, 0); ctx.stroke(); break;
      case 'dive': ctx.beginPath(); ctx.ellipse(0, 4, 9, 4, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(0, 2); ctx.moveTo(-4, -2); ctx.lineTo(0, 3); ctx.lineTo(4, -2); ctx.stroke(); break;
      case 'surface': ctx.beginPath(); ctx.ellipse(0, 6, 9, 3.5, 0, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(0, -8); ctx.moveTo(-4.5, -4); ctx.lineTo(0, -9); ctx.lineTo(4.5, -4); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-8, -2); ctx.lineTo(-5, -5); ctx.moveTo(8, -2); ctx.lineTo(5, -5); ctx.stroke(); break;
      case 'bellow': ctx.beginPath(); ctx.arc(-8, 0, 2.6, 0, TAU); ctx.fill(); for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(-8, 0, i * 6.2, -0.8, 0.8); ctx.stroke(); } break;
      default: return false;
    }
    return true;
  }
  // the Reefjaw from above: long snout, two coral horns, a frill and an eye
  function tabIcon(ctx, c) {
    ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(5, -3); ctx.lineTo(-2, -4); ctx.lineTo(-6, -8); ctx.lineTo(-11, -5); ctx.lineTo(-9, 0); ctx.lineTo(-11, 5); ctx.lineTo(-6, 8); ctx.lineTo(-2, 4); ctx.lineTo(5, 3); ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-7, -4); ctx.lineTo(-10, -9); ctx.moveTo(-7, 4); ctx.lineTo(-10, 9); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -1.6, 1.3, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.arc(0, 1.6, 1.3, 0, TAU); ctx.fill();
  }

  const slots = (p) => {
    const rd = ready(p), under = p.bhSub > 0, land = rd && !under;
    return [
      { key: 'CLICK', name: 'TIDE BEAM', icon: 'beam', on: land, cost: LC.min, ok: p.bhEn >= LC.min, cd: p.bhBeam ? 0 : p.bhCdBeam / LC.cd, active: !!p.bhBeam || p.bhChg > 0 },
      { key: 'SPACE', name: under ? 'BREACH' : 'DIVE', icon: under ? 'surface' : 'dive', on: rd, ok: under ? p.bhSub === 2 : p.bhBreath >= SW.min, cd: under ? 0 : p.bhCdDive / SW.redive, active: under, activeColor: '#3aa7d8' },
      { key: 'R-CLICK', name: 'BELLOW', icon: 'bellow', on: land, cd: p.bhCdBel / BL.cd }
    ];
  };

  // three gauges in the top bar: shell plates, beam energy, breath
  function gauges(ctx, p) {
    if (!owns(p)) return;
    const x = 812, gx = x + 38, gw = 96;
    R.text(ctx, 'REEF', x, 17, { size: 8.5, color: 'rgba(243,232,201,0.6)' });
    for (let i = 0; i < BH.PLATES; i++) {
      const px = gx + i * 19.5, on = i < p.bhPl;
      ctx.beginPath(); ctx.moveTo(px + 2.5, 9); ctx.lineTo(px + 15, 9); ctx.lineTo(px + 18, 14); ctx.lineTo(px + 15, 19); ctx.lineTo(px + 2.5, 19); ctx.lineTo(px - 0.5, 14); ctx.closePath();
      if (on) { ctx.fillStyle = '#e5603a'; ctx.fill(); ctx.strokeStyle = FOAM; } else { ctx.fillStyle = 'rgba(243,232,201,0.1)'; ctx.fill(); ctx.strokeStyle = 'rgba(159,214,196,0.35)'; }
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
    const o = Object.assign(RJ.base(-0.25, fx.time), { gt: 0.6, mv: 1, fan: 0.2, breath: 0, tail: 0.2 });
    ctx.save(); ctx.translate(16, 0); ctx.rotate(-0.25); ctx.scale(0.21, 0.21); RJ.shadow(ctx, o); RJ.draw(ctx, o); ctx.restore();
  }

  RY.RenderBehemoth = { reset, consume, update, owns, drawPlayer, drawLeaving, drawFloor, drawAbove, drawScreen, reticle, gauges, slots, icon, tabIcon, howtoArt, noMarks: (t) => !!t && t.team === 'p' && t.bhT > 0, state: RB };
  void pick; void DC; void rgba; void TEAL; void TEAL_L; void AMBER; void CREAM; void FOAM_D;
})();

