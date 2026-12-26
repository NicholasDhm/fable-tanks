(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const TAU = Math.PI * 2, BINS = 256, HALF = 52, SOLID = 128;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), smooth = (v) => v * v * (3 - 2 * v);
  // past the target and back, so the new outline settles like something elastic
  const settle = (v) => { const q = v - 1; return 1 + 2.2 * q * q * q + 1.2 * q * q; };

  // polar coordinates of every pixel of an n x n image, around its centre
  let polar = null;
  function table(n) {
    if (polar && polar.n === n) return polar;
    const c = (n - 1) / 2, rad = new Float32Array(n * n), bin = new Float32Array(n * n);
    for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { rad[i] = Math.hypot(x - c, y - c); bin[i] = ((Math.atan2(y - c, x - c) / TAU + 1) % 1) * BINS; }
    return (polar = { n, rad, bin });
  }

  // how far the drawing reaches in every direction
  function outline(px, n) {
    const c = (n - 1) / 2, raw = new Float32Array(BINS), out = new Float32Array(BINS);
    for (let b = 0; b < BINS; b++) {
      const dx = Math.cos((b / BINS) * TAU), dy = Math.sin((b / BINS) * TAU);
      let r = c;
      while (r > 2 && px[(Math.round(c + dy * r) * n + Math.round(c + dx * r)) * 4 + 3] < SOLID) r -= 0.5;
      raw[b] = r;
    }
    for (let b = 0; b < BINS; b++) out[b] = (raw[(b + BINS - 1) % BINS] + raw[b] * 2 + raw[(b + 1) % BINS]) / 4;
    return out;
  }

  // the outline in between, k 0..1; the change runs round the hull from `back` (rad) to the front
  function between(ra, rb, k, back) {
    const out = new Float32Array(BINS), amp = Math.sin(Math.PI * k);
    for (let b = 0; b < BINS; b++) {
      const a = (b / BINS) * TAU, late = (1 - Math.cos(a - back)) / 2, q = settle(clamp01(k * 1.35 - late * 0.35));
      out[b] = Math.max(2, (ra[b] + (rb[b] - ra[b]) * q) * (1 + amp * (0.07 * Math.sin(3 * a + k * 11) + 0.05 * Math.sin(5 * a - k * 14) - 0.05)));
    }
    return out;
  }

  const S = new Float32Array(4);
  function sample(px, n, x, y, w) {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= n - 1 || y0 >= n - 1) return;
    const fx = x - x0, fy = y - y0, i = (y0 * n + x0) * 4;
    for (let c = 0; c < 4; c++) {
      const j = i + (c & 1 ? 4 : 0) + (c & 2 ? n * 4 : 0), a = px[j + 3] * w * (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy);
      S[0] += px[j] * a; S[1] += px[j + 1] * a; S[2] += px[j + 2] * a; S[3] += a;
    }
  }

  // both drawings pulled onto the outline in between; the new colours well up from the core to the rim
  function blend(dst, a, b, n, k, back, ra, rb) {
    const T = table(n), c = (n - 1) / 2, r = between(ra, rb, k, back), glow = Math.sin(Math.PI * k);
    for (let i = 0; i < n * n; i++) {
      const o = i * 4, b0 = Math.floor(T.bin[i]) % BINS, b1 = (b0 + 1) % BINS, f = T.bin[i] - Math.floor(T.bin[i]), d = T.rad[i];
      const rr = r[b0] + (r[b1] - r[b0]) * f, u = d / rr;
      if (u > 1.15) { dst[o + 3] = 0; continue; }
      const x = i % n - c, y = Math.floor(i / n) - c, q = clamp01(k * 1.7 - u * 0.7), m = smooth(q);
      const sa = (ra[b0] + (ra[b1] - ra[b0]) * f) / rr, sb = (rb[b0] + (rb[b1] - rb[b0]) * f) / rr;
      S[0] = S[1] = S[2] = S[3] = 0;
      if (m < 1) sample(a, n, c + x * sa, c + y * sa, 1 - m);
      if (m > 0) sample(b, n, c + x * sb, c + y * sb, m);
      if (S[3] < 1) { dst[o + 3] = 0; continue; }
      const h = glow * 0.4 * (1 - Math.min(1, Math.abs(q - 0.5) * 2.6));
      dst[o] = S[0] / S[3] * (1 - h) + 255 * h; dst[o + 1] = S[1] / S[3] * (1 - h) + 214 * h; dst[o + 2] = S[2] / S[3] * (1 - h) + 226 * h;
      dst[o + 3] = S[3];
    }
    return r;
  }

  let cv = null;
  function pad(n) {
    if (cv && cv.n === n) return cv;
    const mk = () => { const c = typeof document !== 'undefined' && document.createElement ? document.createElement('canvas') : null, x = c && c.getContext && c.getContext('2d', { willReadFrequently: true }); if (c) c.width = c.height = n; return x && x.getImageData && x.createImageData ? { c, x } : null; };
    const a = mk(), b = a && mk(), o = b && mk();
    return (cv = { n, a, b, o, img: o && o.x.createImageData(n, n) });
  }
  function shot(p, n, k, draw) {
    const x = p.x;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, n, n); x.setTransform(k, 0, 0, k, n / 2, n / 2);
    draw(x);
    return x.getImageData(0, 0, n, n).data;
  }

  // draws `from` turning into `to` at x, y; both are functions that draw their tank at 0, 0 without a shadow.
  // False when the canvas cannot be read, and the caller draws it plainly
  function draw(ctx, x, y, from, to, k, back, rim) {
    const sc = Math.max(1, Math.min(2, ctx.getTransform ? ctx.getTransform().a || 1 : 1)), n = Math.ceil(HALF * 2 * sc), p = pad(n);
    if (!p.img || !p.img.data) return false;
    const a = shot(p.a, n, sc, from), b = shot(p.b, n, sc, to);
    const r = blend(p.img.data, a, b, n, k, back, outline(a, n), outline(b, n));
    p.o.x.putImageData(p.img, 0, 0);
    ctx.drawImage(p.o.c, x - n / sc / 2, y - n / sc / 2, n / sc, n / sc);
    ctx.save(); ctx.globalAlpha *= 0.6 * Math.sin(Math.PI * k); ctx.strokeStyle = rim; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.beginPath();
    for (let i = 0; i < BINS; i++) { const t = (i / BINS) * TAU, d = r[i] / sc + 1; ctx.lineTo(x + Math.cos(t) * d, y + Math.sin(t) * d); }
    ctx.closePath(); ctx.stroke(); ctx.restore();
    return true;
  }

  RY.Morph = { draw, blend, outline, between, BINS };
})();
