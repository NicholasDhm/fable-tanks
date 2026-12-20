// The Sailback boss art: a stocky deep-teal brute with a towering pleated paper sail and a bone club on its tail.
// Nominal units (1 = 1 px at game scale), origin on the spine between shoulders and hips, snout along +x.
// o: { T ticks, walk 0..1, tail -1..1, jaw 0..1, glow 0..1, neck -1..1, sink 0..1, rot (world angle; only steers the lighting), up [x,y] (local "height" lean),
//      stride (foot travel, 11), lift (foot lift, 1), torn (array of torn pleat flags), lit 0..1 (pleats glow tail to front), flash 0..1 (hit flash) }
// The sail leans toward the scene's fixed height direction: with the body turned by `rot`, pass up = the world height vector rotated by -rot, so the sail always leans the same way on screen.
// SailbackArt.mouth(o) -> {x, y, a}: where the beam leaves the mouth. SailbackArt.geom(o) -> hit shapes in the same local units.
(function () {
  const G = typeof window !== 'undefined' ? window : globalThis;
  const TAU = Math.PI * 2;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const sst = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const ramp = (stops) => { const c = stops.map(hex); return (b) => { b = clamp01(b) * (c.length - 1); const i = Math.min(c.length - 2, Math.floor(b)), k = b - i; return `rgb(${c[i].map((v, j) => Math.round(v + (c[i + 1][j] - v) * k)).join(',')})`; }; };
  function path(ctx, pts) { ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
  function poly(ctx, pts) { ctx.beginPath(); path(ctx, pts); }
  function fillPoly(ctx, pts, c) { ctx.fillStyle = c; poly(ctx, pts); ctx.fill(); }
  function addPoly(ctx, pts) { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } path(ctx, a < 0 ? pts.slice().reverse() : pts); }
  const mirror = (pts) => pts.concat(pts.slice(0, -1).reverse().map(([x, y]) => [x, -y]));

  // palette: deep teal hide, coral-to-amber paper sail, cream edges and bone
  const SKIN = ramp(['#071f25', '#0f3a42', '#18565f', '#24737a', '#3f9593', '#86c6b5']);
  const SAIL = ramp(['#6e2512', '#a9401b', '#d9602b', '#f08a3e', '#f6b566', '#fbe3b0']);
  const EDGE = '#f3e8c9', BONE = '#f1e5c3', BONE_D = '#b5a273', INK = 'rgba(3,18,22,0.5)', MOUTH = '#3a0d0b', EW = 2.1;
  const HEAD_S = 58, NECK0 = 36, TAIL0 = 40, TAIL_S = -150;
  const BODY = [[64, 22], [54, 31], [44, 44], [32, 50], [18, 47], [4, 40], [-10, 35], [-22, 35], [-32, 32], [-42, 27], [-56, 23], [-72, 19], [-88, 15.5], [-102, 12.5], [-114, 10.5], [-122, 9.5]];

  function spine(o) {
    const T = o.T || 0, tail = o.tail || 0, neck = o.neck || 0, w = o.walk || 0, yaw = Math.sin(w * TAU) * 0.035, step = 2;
    const F = [{ x: 0, y: 0, a: yaw }], B = [{ x: 0, y: 0, a: yaw }];
    let x = 0, y = 0;
    for (let s = step; s <= 80; s += step) { const a = yaw + neck * 0.55 * sst(NECK0, HEAD_S, s); x += Math.cos(a) * step; y += Math.sin(a) * step; F.push({ x, y, a }); }
    x = 0; y = 0;
    for (let s = -step; s >= TAIL_S - 30; s -= step) {
      const u = clamp01((-s - TAIL0) / (-TAIL_S - TAIL0)), a = yaw - (tail * 1.0 * u + Math.sin(T * 0.05 - u * 3.4) * 0.12 * u) - Math.sin(w * TAU) * 0.08 * u;
      x -= Math.cos(a) * step; y -= Math.sin(a) * step; B.push({ x, y, a });
    }
    return (s) => {
      const arr = s >= 0 ? F : B, f = Math.abs(s) / step, i = Math.min(arr.length - 2, Math.floor(f)), k = f - i, p = arr[i], q = arr[i + 1];
      return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k, a: p.a + (q.a - p.a) * k };
    };
  }
  const nrm = (a) => [Math.sin(a), -Math.cos(a)];
  const side = (P, hw, sg) => { const n = nrm(P.a); return [P.x + n[0] * hw * sg, P.y + n[1] * hw * sg]; };
  function lightOf(o) { const r = -(o.rot || 0), lx = -0.6, ly = -0.8; return [lx * Math.cos(r) - ly * Math.sin(r), lx * Math.sin(r) + ly * Math.cos(r)]; }
  const litAt = (L, a) => { const n = nrm(a); return 0.5 + 0.5 * (n[0] * L[0] + n[1] * L[1]); };
  const outline = (P, st) => st.map(([s, hw]) => side(P(s), hw, 1)).concat(st.map(([s, hw]) => side(P(s), hw, -1)).reverse());

  // faceted tube: a ridge down the spine and two folded facets per side
  function tube(ctx, P, st, L, pal) {
    for (let i = st.length - 2; i >= 0; i--) {
      const A = P(st[i][0]), B = P(st[i + 1][0]), ha = st[i][1], hb = st[i + 1][1], alt = (i % 2 ? 0.03 : -0.03) - 0.16 * clamp01((-st[i][0] - 30) / 100) + 0.05 * clamp01((st[i][0] - 10) / 30), l = litAt(L, (A.a + B.a) / 2);
      for (const [sg, lt] of [[1, l], [-1, 1 - l]]) {
        fillPoly(ctx, [[A.x, A.y], side(A, ha * 0.5, sg), side(B, hb * 0.5, sg), [B.x, B.y]], pal(lt * 0.6 + 0.26 + alt));
        fillPoly(ctx, [side(A, ha * 0.5, sg), side(A, ha, sg), side(B, hb, sg), side(B, hb * 0.5, sg)], pal(lt * 0.6 + 0.04 + alt));
      }
      ctx.strokeStyle = INK; ctx.lineWidth = 0.7; const a1 = side(A, ha * 0.5, 1), a2 = side(A, ha * 0.5, -1);
      ctx.beginPath(); ctx.moveTo(a1[0], a1[1]); ctx.lineTo(A.x, A.y); ctx.lineTo(a2[0], a2[1]); ctx.stroke();
    }
  }

  // thick bent limb as one polygon: pts with widths -> left/right rails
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
  // octagonal muscle mass lit from the upper left
  function mass(c, rx, ry, a) { const out = []; for (let i = 0; i < 8; i++) { const t = (i / 8) * TAU + Math.PI / 8; out.push([c[0] + Math.cos(t) * rx * Math.cos(a) - Math.sin(t) * ry * Math.sin(a), c[1] + Math.cos(t) * rx * Math.sin(a) + Math.sin(t) * ry * Math.cos(a)]); } return out; }
  function shadeMass(ctx, m, c, L, pal, k) {
    for (let i = 0; i < 8; i++) {
      const p = m[i], q = m[(i + 1) % 8], mx = (p[0] + q[0]) / 2 - c[0], my = (p[1] + q[1]) / 2 - c[1], d = Math.hypot(mx, my) || 1;
      const lt = 0.5 + 0.5 * (mx / d * L[0] + my / d * L[1]);
      fillPoly(ctx, [c, p, q], pal(lt * 0.62 + 0.12 + k));
    }
  }

  function gait(o) { const ph = (o.walk || 0) * TAU, st = o.stride || 11, lf = o.lift || 1; return [{ dx: Math.sin(ph) * st, up: Math.max(0, Math.cos(ph)), lf }, { dx: -Math.sin(ph) * st, up: Math.max(0, -Math.cos(ph)), lf }]; }
  function limbGeo(sg, fore, g) {
    const lx = -g.up * 3 * g.lf, ly = -g.up * 4 * g.lf, sc = 1 + g.up * 0.16 * g.lf;
    if (fore) {
      const pts = [[30, 38 * sg], [46, 56 * sg], [64 + g.dx + lx, 54 * sg + ly], [74 + g.dx + lx, 48 * sg + ly]];
      return { arm: rails(pts, [34, 26, 20, 17]), foot: pts[3], ang: -0.4 * sg, fw: 12, fl: 13, sc, claw: 1.45 };
    }
    const c = [-18, 37 * sg], ft = [6 + g.dx + lx, 54 * sg + ly];
    return { leg: rails([[-12, 46 * sg], [-4 + g.dx * 0.5, 52 * sg], ft], [22, 18, 16]), c, m: mass(c, 27, 20, 0.3 * sg), foot: ft, ang: 0.1 * sg, fw: 13, fl: 14, sc };
  }
  function foot(ctx, g2, pal) {
    ctx.save(); ctx.translate(g2.foot[0], g2.foot[1]); ctx.rotate(g2.ang); ctx.scale(g2.sc, g2.sc);
    const fw = g2.fw, fl = g2.fl, pad = [[-fl * 0.5, -fw * 0.9], [fl * 0.3, -fw * 1.05], [fl * 0.8, -fw * 0.45], [fl * 0.8, fw * 0.45], [fl * 0.3, fw * 1.05], [-fl * 0.5, fw * 0.9]];
    for (const k of [-1, 0, 1]) {
      const cy = k * fw * 0.68, cl = fl * (k ? 0.9 : 1.1) * (g2.claw || 1), cw = 3.2 * (g2.claw || 1) * 0.85;
      ctx.fillStyle = BONE; poly(ctx, [[fl * 0.5, cy - cw], [fl * 0.6 + cl, cy + k * 2.5 * (g2.claw || 1)], [fl * 0.5, cy + cw]]); ctx.fill();
      ctx.strokeStyle = BONE_D; ctx.lineWidth = 0.8; ctx.stroke();
    }
    ctx.strokeStyle = EDGE; ctx.lineWidth = EW * 2; poly(ctx, pad); ctx.stroke();
    fillPoly(ctx, pad, pal(0.6)); fillPoly(ctx, [[-fl * 0.5, 0], [fl * 0.8, 0], [fl * 0.8, fw * 0.45], [fl * 0.3, fw * 1.05], [-fl * 0.5, fw * 0.9]], pal(0.3));
    ctx.restore();
  }
  function edged(ctx, pts) { ctx.strokeStyle = EDGE; ctx.lineWidth = EW * 2; poly(ctx, pts); ctx.stroke(); }

  // ---------- the sail: tall pleated paper, leaning toward local "up" ----------
  const SAIL_A = 42, SAIL_B = -40, PLEAT = 5.5;
  function sailPts(P, o) {
    const up = o.up || [-0.16, -0.7], out = [];
    for (let s = SAIL_A, i = 0; s >= SAIL_B - 0.1; s -= PLEAT, i++) {
      const u = (SAIL_A - s) / (SAIL_A - SAIL_B), h = 78 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.04 + u * 1.0)), 0.8) * (i % 2 ? 0.9 : 1) + 4;
      const B = P(s), sway = Math.sin((o.T || 0) * 0.04 + u * 2) * 1.5;
      out.push({ b: [B.x, B.y], t: [B.x + up[0] * h + sway, B.y + up[1] * h], h, i });
    }
    const torn = o.torn;
    if (torn) for (let i = 0; i < out.length - 1; i++) if (torn[i]) for (const q of [out[i], out[i + 1]]) {
      const hh = Math.min(q.h, 14 + (q.i % 3) * 5), dx = q.t[0] - q.b[0], dy = q.t[1] - q.b[1], l = Math.hypot(dx, dy) || 1;
      q.t = [q.b[0] + dx / l * hh, q.b[1] + dy / l * hh]; q.h = hh; q.cut = true;
    }
    return out;
  }
  function sail(ctx, P, o) {
    const S = sailPts(P, o);
    ctx.fillStyle = 'rgba(2,12,16,0.35)'; ctx.beginPath();
    S.forEach((q, i) => (i ? ctx.lineTo(q.b[0] + q.h * 0.2, q.b[1] + q.h * 0.38) : ctx.moveTo(q.b[0], q.b[1] + 2)));
    for (let i = S.length - 1; i >= 0; i--) ctx.lineTo(S[i].b[0], S[i].b[1]); ctx.closePath(); ctx.fill();
    const top = S.map((q) => q.t), shape = [S[0].b].concat(top, [S[S.length - 1].b]);
    edged(ctx, shape);
    for (let i = 0; i < S.length - 1; i++) {
      const a = S[i], b = S[i + 1], k = i % 2, m = [(a.b[0] + a.t[0]) / 2, (a.b[1] + a.t[1]) / 2], n = [(b.b[0] + b.t[0]) / 2, (b.b[1] + b.t[1]) / 2];
      fillPoly(ctx, [a.b, m, n, b.b], SAIL(k ? 0.22 : 0.42));
      fillPoly(ctx, [m, a.t, b.t, n], SAIL(k ? 0.5 : 0.8));
    }
    ctx.strokeStyle = SAIL(0.05); ctx.lineWidth = 3.4; ctx.beginPath(); S.forEach((q, i) => (i ? ctx.lineTo(q.b[0], q.b[1]) : ctx.moveTo(q.b[0], q.b[1]))); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,28,10,0.45)'; ctx.lineWidth = 0.8; ctx.beginPath(); S.forEach((q) => { ctx.moveTo(q.b[0], q.b[1]); ctx.lineTo(q.t[0], q.t[1]); }); ctx.stroke();
    if (o.lit > 0) {
      const n = S.length - 1;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const k = clamp01(o.lit * (n + 3) - (n - 1 - i)); if (k <= 0) continue;
        const a = S[i], b = S[i + 1];
        fillPoly(ctx, [a.b, a.t, b.t, b.b], `rgba(255,${200 + 40 * k | 0},120,${0.62 * k})`);
        ctx.strokeStyle = `rgba(255,246,214,${0.9 * k})`; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(a.t[0], a.t[1]); ctx.lineTo(b.t[0], b.t[1]); ctx.stroke();
      }
      ctx.restore();
    }
    if (o.torn) for (let i = 0; i < S.length - 1; i++) if (o.torn[i]) {
      const a = S[i], b = S[i + 1], mx = (a.t[0] + b.t[0]) / 2, my = (a.t[1] + b.t[1]) / 2;
      ctx.strokeStyle = 'rgba(40,10,4,0.7)'; ctx.lineWidth = 1.2; ctx.beginPath();
      ctx.moveTo(a.t[0], a.t[1]); ctx.lineTo(mx + 2, my + 3); ctx.lineTo(mx - 2, my + 6); ctx.lineTo(b.t[0], b.t[1]); ctx.stroke();
    }
    // bone rib tips poke through the top edge
    S.forEach((q, i) => { if (i % 2 || !i || i === S.length - 1) return; const dx = q.t[0] - q.b[0], dy = q.t[1] - q.b[1], l = Math.hypot(dx, dy) || 1; fillPoly(ctx, [[q.t[0] - dy / l * 2.2, q.t[1] + dx / l * 2.2], [q.t[0] + dx / l * 8, q.t[1] + dy / l * 8], [q.t[0] + dy / l * 2.2, q.t[1] - dx / l * 2.2]], BONE); });
  }

  // ---------- tail club ----------
  const CLUB = [[4, -8], [-4, -16], [-19, -17], [-29, -9], [-29, 9], [-19, 17], [-4, 16], [4, 8]];
  function club(ctx, P, L, stroke) {
    const E = P(-119);
    ctx.save(); ctx.translate(E.x, E.y); ctx.rotate(E.a);
    if (stroke) { edged(ctx, CLUB); for (const sg of [-1, 1]) edged(ctx, [[-10, 15 * sg], [-17, 27 * sg], [-20, 15 * sg]]); ctx.restore(); return; }
    const lt = litAt(L, E.a) > 0.5;
    for (const sg of [-1, 1]) fillPoly(ctx, [[-10, 15 * sg], [-17, 27 * sg], [-20, 15 * sg]], sg < 0 === lt ? BONE : '#cdbb8c');
    fillPoly(ctx, [[4, -8], [-4, -16], [-19, -17], [-29, -9], [-29, 0], [4, 0]], lt ? '#f6ecd0' : '#c9b98e');
    fillPoly(ctx, [[4, 0], [-29, 0], [-29, 9], [-19, 17], [-4, 16], [4, 8]], lt ? '#b4a275' : '#e8dcb6');
    fillPoly(ctx, [[-4, -16], [-12, 0], [-4, 16], [4, 8], [4, -8]], '#ddd0a8');
    ctx.strokeStyle = 'rgba(80,60,30,0.5)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-4, -16); ctx.lineTo(-12, 0); ctx.lineTo(-4, 16); ctx.moveTo(-12, 0); ctx.lineTo(-29, 0); ctx.stroke();
    ctx.restore();
  }

  // ---------- head: broad blunt skull, heavy brow, slit eyes; origin at the back of the skull ----------
  const HS = 1.24, SK = [[-4, 16], [6, 25], [20, 26], [32, 21], [42, 18.5], [50, 14.5], [55, 8], [57, 0]];
  function headFrame(P) { const H = P(HEAD_S); return { x: H.x, y: H.y, a: H.a }; }
  function mouth(o) { const h = headFrame(spine(o)), mx = (48 + 9 * (o.jaw || 0)) * HS; return { x: h.x + Math.cos(h.a) * mx, y: h.y + Math.sin(h.a) * mx, a: h.a }; }
  function head(ctx, P, o, L) {
    const h = headFrame(P), jaw = o.jaw || 0, glow = o.glow || 0;
    ctx.save(); ctx.translate(h.x, h.y); ctx.rotate(h.a); ctx.scale(HS, HS);
    const lt = litAt(L, h.a), fs = (x) => (x > 26 ? 26 + (x - 26) * (1 - 0.36 * jaw) : x), skull = SK.map(([x, y]) => [fs(x), y]);
    const skullOut = mirror(skull);
    let J = null;
    if (jaw > 0.02) {
      const tip = 57 + 11 * jaw; J = mirror([[8, 24], [22, 25 + 2 * jaw], [36, 22 + 2 * jaw], [48, 17 + jaw], [tip - 4, 9], [tip, 0]]);
      edged(ctx, J);
    }
    edged(ctx, skullOut);
    for (const sg of [-1, 1]) edged(ctx, [[4, 15 * sg], [-16, 27 * sg], [10, 21 * sg]]);
    if (J) {
      fillPoly(ctx, J, SKIN(0.25));
      const M = J.map(([x, y]) => [x + 2.5, y * 0.7]), tip = 57 + 11 * jaw;
      fillPoly(ctx, M, MOUTH);
      fillPoly(ctx, [[24, -6], [tip - 12, -3.5], [tip - 9, 0], [tip - 12, 3.5], [24, 6]], '#7a2520');
      for (let i = 0; i < M.length; i++) {
        const a = M[i], b = M[(i + 1) % M.length]; if (a[0] < 20 && b[0] < 20) continue;
        for (const k of [0.25, 0.75]) { const x = a[0] + (b[0] - a[0]) * k, y = a[1] + (b[1] - a[1]) * k, sg = y < 0 ? -1 : 1; if (Math.abs(y) < 2) continue; fillPoly(ctx, [[x - 2.4, y], [x, y - sg * 6], [x + 2.4, y]], BONE); }
      }
    }
    if (glow > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const cx = 40 + 16 * jaw, R = 20 + 24 * glow, gr = ctx.createRadialGradient(cx, 0, 0, cx, 0, R);
      gr.addColorStop(0, `rgba(255,246,214,${0.95 * glow})`); gr.addColorStop(0.35, `rgba(255,196,90,${0.7 * glow})`); gr.addColorStop(1, 'rgba(255,140,40,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(cx, 0, R, 0, TAU); ctx.fill(); ctx.restore();
    }
    for (const sg of [-1, 1]) fillPoly(ctx, [[4, 15 * sg], [-16, 27 * sg], [10, 21 * sg]], sg < 0 ? BONE : '#cdbb8c');
    for (const sg of [-1, 1]) {
      const l = sg < 0 ? lt : 1 - lt, Q = skull.map(([x, y]) => [x, y * 0.45]);
      for (let i = 0; i < skull.length - 1; i++) {
        const alt = i % 2 ? 0.04 : -0.04;
        fillPoly(ctx, [[Q[i][0], 0], [Q[i][0], Q[i][1] * sg], [Q[i + 1][0], Q[i + 1][1] * sg], [Q[i + 1][0], 0]], SKIN(l * 0.6 + 0.3 + alt));
        fillPoly(ctx, [[Q[i][0], Q[i][1] * sg], [skull[i][0], skull[i][1] * sg], [skull[i + 1][0], skull[i + 1][1] * sg], [Q[i + 1][0], Q[i + 1][1] * sg]], SKIN(l * 0.6 + 0.08 + alt));
      }
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(fs(57), 0); ctx.stroke();
    ctx.strokeStyle = BONE_D; ctx.lineWidth = 0.7;
    for (const sg of [-1, 1]) {
      const n = 3 + Math.round(jaw * 3);
      for (let i = 0; i < n; i++) {
        const k = i / Math.max(1, n - 1), x = fs(42 + 13 * k), y = (17.5 - 13 * k) * sg, len = (i === 0 ? 8 : 5) + jaw * 3;
        fillPoly(ctx, [[x - 2.6, y], [x + len * 0.6, y + sg * len * 0.55], [x + 1.8, y - sg * 1.5]], BONE); ctx.stroke();
      }
    }
    for (const sg of [-1, 1]) {
      const l = sg < 0 ? lt : 1 - lt, brow = [[6, 13 * sg], [16, 21 * sg], [34, 15 * sg], [36, 10 * sg], [18, 9.5 * sg]];
      fillPoly(ctx, brow, SKIN(l * 0.5 + 0.42));
      ctx.strokeStyle = EDGE; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(6, 13 * sg); ctx.lineTo(16, 21 * sg); ctx.lineTo(34, 15 * sg); ctx.stroke();
      const eye = [[34, 11.8 * sg], [21, 14.4 * sg], [14, 12.8 * sg], [24, 11.4 * sg]];
      if (glow > 0.05) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.strokeStyle = `rgba(255,200,110,${0.55 * glow})`; ctx.lineWidth = 4; poly(ctx, eye); ctx.stroke(); ctx.restore(); }
      fillPoly(ctx, eye, '#fff2bf');
      ctx.fillStyle = 'rgba(3,18,22,0.85)'; ctx.beginPath(); ctx.ellipse(fs(52), 5 * sg, 2.3, 1.1, sg * 0.4, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(8, 0); ctx.lineTo(2, 8); ctx.moveTo(14, -5); ctx.lineTo(19, 0); ctx.lineTo(14, 5); ctx.stroke();
    // a little pleated crest on the skull, the sail's echo
    const up = o.up || [-0.16, -0.7], ca = Math.cos(-h.a), sa = Math.sin(-h.a), uh = [(up[0] * ca - up[1] * sa) / HS, (up[0] * sa + up[1] * ca) / HS], C = [];
    for (let x = 30, i = 0; x >= -6; x -= 4, i++) { const hh = 15 * Math.sin(Math.PI * (30 - x) / 36) * (i % 2 ? 0.8 : 1) + 1; C.push({ b: [x, 0], t: [x + uh[0] * hh, uh[1] * hh] }); }
    edged(ctx, [C[0].b].concat(C.map((q) => q.t), [C[C.length - 1].b]));
    for (let i = 0; i < C.length - 1; i++) fillPoly(ctx, [C[i].b, C[i].t, C[i + 1].t, C[i + 1].b], SAIL(i % 2 ? 0.45 : 0.8));
    ctx.restore();
  }

  // a submerging body fades as one layer (no see-through overlaps); falls back to plain alpha off-DOM
  function layered(ctx, alpha, fn) {
    if (alpha >= 0.999 || typeof document === 'undefined' || !ctx.getTransform) { ctx.save(); ctx.globalAlpha *= alpha; fn(ctx); ctx.restore(); return; }
    const c = layered.c || (layered.c = document.createElement('canvas'));
    if (!c || !c.getContext) { ctx.save(); ctx.globalAlpha *= alpha; fn(ctx); ctx.restore(); return; }
    if (c.width !== ctx.canvas.width || c.height !== ctx.canvas.height) { c.width = ctx.canvas.width; c.height = ctx.canvas.height; }
    const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height); x.setTransform(ctx.getTransform()); fn(x);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha *= alpha; ctx.drawImage(c, 0, 0); ctx.restore();
  }
  function draw(ctx, o) { o = o || {}; layered(ctx, 1 - 0.85 * (o.sink || 0), (c) => drawBody(c, o)); }
  function drawBody(ctx, o) {
    const P = spine(o), L = lightOf(o), g = gait(o), sink = o.sink || 0, glow = o.glow || 0;
    const fore = [limbGeo(-1, true, g[0]), limbGeo(1, true, g[1])], hind = [limbGeo(-1, false, g[1]), limbGeo(1, false, g[0])], body = outline(P, BODY);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // one cream silhouette for legs + body + tail, then the fills on top
    hind.forEach((h) => { foot(ctx, h, SKIN); edged(ctx, h.leg.out); edged(ctx, h.m); });
    edged(ctx, body); club(ctx, P, L, true);
    hind.forEach((h) => { shadeRails(ctx, h.leg, L, SKIN, 0); shadeMass(ctx, h.m, h.c, L, SKIN, 0.02); });
    tube(ctx, P, BODY, L, SKIN);
    club(ctx, P, L, false);
    fore.forEach((f) => { foot(ctx, f, SKIN); edged(ctx, f.arm.out); shadeRails(ctx, f.arm, L, SKIN, 0.04); });
    if (glow > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const sg of [-1, 1]) {
        ctx.strokeStyle = `rgba(255,190,90,${0.55 * glow})`; ctx.lineWidth = 5; ctx.beginPath();
        [[30, 34], [42, 32], [52, 24], [62, 18]].forEach(([s, hw], i) => { const p = side(P(s), hw, sg); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.stroke();
        ctx.strokeStyle = `rgba(255,240,200,${0.8 * glow})`; ctx.lineWidth = 1.6; ctx.stroke();
      }
      ctx.restore();
    }
    sail(ctx, P, o);
    head(ctx, P, o, L);
    if (o.flash > 0.01) {
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = `rgba(255,236,200,${0.5 * o.flash})`;
      for (const q of [body]) { poly(ctx, q); ctx.fill(); }
      const S = sailPts(P, o); poly(ctx, S.map((q) => q.b).concat(S.map((q) => q.t).reverse())); ctx.fill();
      const h = headFrame(P); ctx.translate(h.x, h.y); ctx.rotate(h.a); ctx.beginPath(); ctx.ellipse(32, 0, 40, 27, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // drop shadow as one union path (no double-darkening). o.shx/o.shy = local offset of the body's shadow
  function shadow(ctx, o) {
    o = o || {};
    const P = spine(o), g = gait(o), sx = o.shx != null ? o.shx : 12, sy = o.shy != null ? o.shy : 18, sink = o.sink || 0;
    ctx.save(); ctx.fillStyle = o.shadowColor || 'rgba(6,10,22,0.42)';
    if (sink > 0) ctx.globalAlpha *= 1 - sink;
    ctx.translate(sx, sy); ctx.beginPath();
    addPoly(ctx, outline(P, BODY));
    [limbGeo(-1, true, g[0]), limbGeo(1, true, g[1])].forEach((f) => { addPoly(ctx, f.arm.out); ctx.moveTo(f.foot[0] + 15, f.foot[1]); ctx.ellipse(f.foot[0] + 3, f.foot[1], 12, 10, 0, 0, TAU); });
    [limbGeo(-1, false, g[1]), limbGeo(1, false, g[0])].forEach((h) => { addPoly(ctx, h.leg.out); addPoly(ctx, h.m); ctx.moveTo(h.foot[0] + 19, h.foot[1]); ctx.ellipse(h.foot[0] + 4, h.foot[1], 15, 12, 0, 0, TAU); });
    const H = headFrame(P), c = Math.cos(H.a), s = Math.sin(H.a), tf = (x, y) => [H.x + (c * x - s * y) * HS, H.y + (s * x + c * y) * HS];
    addPoly(ctx, mirror(SK.map(([x, y]) => tf(x, y))));
    const E = P(-119); ctx.moveTo(E.x + 6, E.y); ctx.ellipse(E.x - Math.cos(E.a) * 12, E.y - Math.sin(E.a) * 12, 18, 17, E.a, 0, TAU);
    const S = sailPts(P, o), base = S.map((q) => q.b), top = S.map((q) => [q.b[0] + q.h * sx / 26, q.b[1] + q.h * sy / 26]);
    addPoly(ctx, base.concat(top.reverse()));
    ctx.fill('nonzero'); ctx.restore();
  }

  // hit shapes in local units: chain (head, body, tail, club) for movement, limbs for the hide, sail quads, mouth, feet
  function geom(o) {
    o = o || {};
    const P = spine(o), g = gait(o), H = headFrame(P), hc = Math.cos(H.a), hs = Math.sin(H.a), chain = [], limbs = [];
    const hp = (x, y) => [H.x + (hc * x - hs * y) * HS, H.y + (hs * x + hc * y) * HS];
    for (const [x, r, k] of [[20, 28, 'head'], [46, 19, 'head']]) { const q = hp(x, 0); chain.push({ x: q[0], y: q[1], r, k }); }
    for (const [s, r] of [[52, 32], [34, 44], [12, 40], [-12, 35], [-36, 28], [-62, 21], [-88, 16], [-114, 13]]) { const q = P(s); chain.push({ x: q.x, y: q.y, r, k: s > 20 ? 'body' : 'tail' }); }
    const E = P(-119), cc = [E.x - Math.cos(E.a) * 15, E.y - Math.sin(E.a) * 15];
    const club = { x: cc[0], y: cc[1], r: 22, a: E.a };
    const fore = [limbGeo(-1, true, g[0]), limbGeo(1, true, g[1])], hind = [limbGeo(-1, false, g[1]), limbGeo(1, false, g[0])];
    const feet = [];
    fore.forEach((f, i) => { feet.push({ x: f.foot[0], y: f.foot[1], up: g[i].up, fore: true, side: i ? 1 : -1 }); limbs.push({ x: f.foot[0], y: f.foot[1], r: 14 }); });
    hind.forEach((h, i) => { feet.push({ x: h.foot[0], y: h.foot[1], up: g[i ? 0 : 1].up, fore: false, side: i ? 1 : -1 }); limbs.push({ x: h.foot[0], y: h.foot[1], r: 15 }, { x: h.c[0], y: h.c[1], r: 24 }); });
    const S = sailPts(P, o), quads = [];
    for (let i = 0; i < S.length - 1; i++) quads.push([S[i].b, S[i].t, S[i + 1].t, S[i + 1].b]);
    return { chain, limbs, club, feet, sail: quads, mouth: mouth(o), head: { x: H.x, y: H.y, a: H.a }, P };
  }

  G.RY = G.RY || {};
  G.RY.SailbackArt = { draw, shadow, mouth, geom, pleats: Math.floor((SAIL_A - SAIL_B) / PLEAT), info: { name: 'Sailback', line: 'A stocky deep-teal brute that raises a towering pleated sail and swings a bone club for a tail.' } };
})();
