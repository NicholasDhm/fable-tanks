(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const TAU = Math.PI * 2, K = RY.STICKERS;
  const DEF = (id) => RY.Stickers.DEFS[id];
  const fx = () => RY.Render.fx;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const CREAM = '#fffaf0';

  // ---------- the sticker itself: a die-cut paper sticker with a white edge and a peeled corner, centred on (0, 0), s px across ----------
  function shape(ctx, id, h) {
    ctx.beginPath();
    switch (id) {
      case 'armoured': for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; ctx.lineTo(Math.cos(a) * h, Math.sin(a) * h); } break;
      case 'bubble': ctx.arc(0, 0, h, 0, TAU); break;
      case 'volatile': for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = i % 2 ? h * 0.74 : h; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } break;
      case 'swift': ctx.moveTo(h, 0); ctx.lineTo(h * 0.15, -h * 0.95); ctx.lineTo(-h, -h * 0.95); ctx.lineTo(-h, h * 0.95); ctx.lineTo(h * 0.15, h * 0.95); break;
      default: for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.lineTo(Math.cos(a) * h, Math.sin(a) * h); } break;
    }
    ctx.closePath();
  }

  function symbol(ctx, id, g, s) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    switch (id) {
      case 'armoured':
        shape(ctx, id, g * 0.66); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(0.7, s * 0.06); ctx.stroke();
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          ctx.fillStyle = '#39414b'; ctx.beginPath(); ctx.arc(x * g * 0.48, y * g * 0.48, g * 0.17, 0, TAU); ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(0.8, s * 0.07); ctx.beginPath(); ctx.moveTo(-g * 0.22, g * 0.2); ctx.lineTo(g * 0.22, -g * 0.2); ctx.stroke();
        break;
      case 'bubble':
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(0.9, s * 0.09); ctx.beginPath(); ctx.arc(0, 0, g * 0.5, 0, TAU); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-g * 0.2, -g * 0.22, g * 0.14, 0, TAU); ctx.fill();
        break;
      case 'volatile':
        ctx.fillStyle = '#23161a'; ctx.beginPath(); ctx.arc(-g * 0.12, g * 0.16, g * 0.46, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#23161a'; ctx.lineWidth = Math.max(0.9, s * 0.09); ctx.beginPath(); ctx.moveTo(g * 0.12, -g * 0.2); ctx.quadraticCurveTo(g * 0.4, -g * 0.3, g * 0.38, -g * 0.52); ctx.stroke();
        ctx.fillStyle = '#ffe14a'; ctx.beginPath();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, r = i % 2 ? g * 0.14 : g * 0.34; ctx.lineTo(g * 0.4 + Math.cos(a) * r, -g * 0.55 + Math.sin(a) * r); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(g * 0.4, -g * 0.55, g * 0.1, 0, TAU); ctx.fill();
        break;
      case 'swift':
        ctx.strokeStyle = '#5b4305'; ctx.lineWidth = Math.max(1, s * 0.13);
        for (const o of [-0.38, 0.12]) { ctx.beginPath(); ctx.moveTo(g * (o - 0.14), -g * 0.5); ctx.lineTo(g * (o + 0.28), 0); ctx.lineTo(g * (o - 0.14), g * 0.5); ctx.stroke(); }
        break;
      default:
        ctx.fillStyle = '#ffffff';
        for (const [y, x] of [[-0.5, -0.08], [0, 0.12], [0.5, -0.08]]) {
          ctx.beginPath(); ctx.moveTo(g * (x - 0.5), y * g - g * 0.14); ctx.lineTo(g * (x + 0.2), y * g - g * 0.14); ctx.lineTo(g * (x + 0.52), y * g); ctx.lineTo(g * (x + 0.2), y * g + g * 0.14); ctx.lineTo(g * (x - 0.5), y * g + g * 0.14); ctx.closePath(); ctx.fill();
        }
        break;
    }
  }

  function drawSticker(ctx, id, s, o) {
    const d = DEF(id), h = s / 2;
    o = o || {};
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.save(); ctx.translate(h * 0.12, h * 0.2); shape(ctx, id, h * 1.04); ctx.fillStyle = 'rgba(8,12,24,0.38)'; ctx.fill(); ctx.restore();
    shape(ctx, id, h * 1.04); ctx.fillStyle = CREAM; ctx.fill();
    shape(ctx, id, h * 0.84); ctx.fillStyle = d.color; ctx.fill(); ctx.lineWidth = Math.max(0.6, s * 0.04); ctx.strokeStyle = d.dark; ctx.stroke();
    symbol(ctx, id, h * 0.84, s);
    if (o.peel !== false) {
      ctx.fillStyle = 'rgba(8,12,24,0.28)'; ctx.beginPath(); ctx.moveTo(h * 0.98, h * 0.2); ctx.lineTo(h * 0.2, h * 0.98); ctx.lineTo(h * 0.5, h * 0.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = CREAM; ctx.beginPath(); ctx.moveTo(h * 0.92, h * 0.12); ctx.lineTo(h * 0.12, h * 0.92); ctx.lineTo(h * 0.36, h * 0.36); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(20,27,43,0.3)'; ctx.lineWidth = Math.max(0.5, s * 0.03); ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- on a tank (called from Render.drawTank for any tank that carries one) ----------
  function bubbleRing(ctx, t, s) {
    const T = fx().time, R = t.r * 1.62, w = R * (1 + 0.025 * Math.sin(T * 0.12 + t.id));
    ctx.save();
    if (s.on) {
      const g = ctx.createRadialGradient(t.x, t.y, R * 0.5, t.x, t.y, w);
      g.addColorStop(0, 'rgba(160,225,250,0)'); g.addColorStop(0.75, 'rgba(170,230,255,0.14)'); g.addColorStop(1, 'rgba(200,245,255,0.4)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(t.x, t.y, w, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(205,246,255,0.95)'; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(t.x, t.y, w, 0, TAU); ctx.stroke();
      const a0 = -2.5 + T * 0.012;
      ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.arc(t.x, t.y, w * 0.86, a0, a0 + 0.8); ctx.stroke();
      ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(t.x, t.y, w * 0.86, a0 + 3.1, a0 + 3.5); ctx.stroke();
    } else {
      const k = 1 - Math.max(0, s.t) / K.BUBBLE.regrow;
      ctx.setLineDash([3, 4]); ctx.strokeStyle = `rgba(200,240,255,${0.28 + 0.4 * k})`; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(t.x, t.y, R, -Math.PI / 2, -Math.PI / 2 + TAU * k); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawOn(ctx, t) {
    const s = t.stk, vis = t.vis == null ? 1 : t.vis;
    if (!s || vis <= 0.03) return;
    ctx.save();
    ctx.globalAlpha *= vis;
    if (s.id === 'bubble') bubbleRing(ctx, t, s);
    if (s.id !== 'armoured' || s.on) {
      ctx.translate(t.x, t.y); ctx.rotate(t.hull + (((t.id * 37) % 11) - 5) * 0.04);
      ctx.translate(-t.r * 0.36, 0);
      drawSticker(ctx, s.id, t.r * 1.12);
    }
    ctx.restore();
  }

  // ---------- effects: the plate fluttering off, the bubble's droplets, the Volatile warning ----------
  let F = [];
  const spark = (x, y, n, color, speed, life) => {
    for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = rnd(0.4, 1) * speed; F.push({ k: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: rnd(1.2, 2.2), color, drag: 0.9 }); }
  };

  function consume(e) {
    const R = fx();
    switch (e.type) {
      case 'stkPlate': {
        const a = (e.hull || 0) + Math.PI + rnd(-0.7, 0.7);
        F.push({ k: 'plate', x: e.x, y: e.y, z: 8, vx: Math.cos(a) * rnd(1.1, 1.9), vy: Math.sin(a) * rnd(1.1, 1.9), vz: 2.8, rot: rnd(0, TAU), vr: rnd(-0.2, 0.2), ph: rnd(0, TAU), life: 80, max: 80 });
        spark(e.x, e.y, 9, '#e6ebf2', 3.4, 14); spark(e.x, e.y, 4, '#ffe08a', 2.6, 12);
        F.push({ k: 'ring', x: e.x, y: e.y, size: 26, col: '220,228,240', life: 12, max: 12 });
        R.shake = Math.max(R.shake, 3);
        break;
      }
      case 'stkPop':
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + rnd(-0.2, 0.2), v = rnd(1.4, 2.8); F.push({ k: 'drop', x: e.x + Math.cos(a) * e.r * 1.5, y: e.y + Math.sin(a) * e.r * 1.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 20, max: 20, size: rnd(1.6, 3), drag: 0.92 }); }
        F.push({ k: 'ring', x: e.x, y: e.y, size: e.r * 1.9, col: '190,240,255', life: 16, max: 16 });
        break;
      case 'stkForm':
        F.push({ k: 'ring', x: e.x, y: e.y, size: e.r * 1.7, col: '190,240,255', life: 18, max: 18, inward: true });
        spark(e.x, e.y, 6, '#d8f6ff', 1.6, 18);
        break;
      case 'stkFuse':
        F.push({ k: 'fuse', x: e.x, y: e.y, life: e.dur || K.VOLATILE.warn, max: e.dur || K.VOLATILE.warn });
        break;
      default: break;
    }
  }

  function update() {
    for (const p of F) {
      if (p.k === 'plate') {
        p.ph += 0.33; p.rot += p.vr; p.vz -= 0.1; p.z += p.vz;
        if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= 0.5; p.vy *= 0.5; p.vr *= 0.5; }
        p.vx *= 0.97; p.vy *= 0.97;
      }
      p.x += p.vx || 0; p.y += p.vy || 0;
      if (p.drag) { p.vx *= p.drag; p.vy *= p.drag; }
      p.life--;
    }
    F = F.filter((p) => p.life > 0);
  }

  function drawAbove(ctx) {
    for (const p of F) {
      const a = Math.max(0, p.life / p.max);
      switch (p.k) {
        case 'dot': ctx.globalAlpha = a; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; break;
        case 'drop':
          ctx.globalAlpha = a; ctx.fillStyle = 'rgba(200,244,255,0.9)'; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.8; ctx.stroke(); ctx.globalAlpha = 1; break;
        case 'ring': {
          const k = p.inward ? a : 1 - a;
          ctx.strokeStyle = `rgba(${p.col},${a})`; ctx.lineWidth = 1.5 + 3 * a; ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * k) + 2, 0, TAU); ctx.stroke(); break;
        }
        case 'plate':
          ctx.fillStyle = `rgba(8,12,24,${0.28 * Math.min(1, a * 2)})`; ctx.beginPath(); ctx.ellipse(p.x + 1, p.y + 3, 6, 3.5, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.globalAlpha = Math.min(1, a * 2.5); ctx.translate(p.x, p.y - p.z); ctx.rotate(p.rot); ctx.scale(Math.max(0.12, Math.abs(Math.cos(p.ph))), 1);
          drawSticker(ctx, 'armoured', 15, { peel: false }); ctx.restore(); break;
        case 'fuse': {
          const on = (p.max - p.life) % 4 < 2, r = K.VOLATILE.radius;
          ctx.fillStyle = on ? 'rgba(255,110,50,0.32)' : 'rgba(255,200,90,0.12)'; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
          ctx.save(); ctx.setLineDash([6, 5]); ctx.strokeStyle = on ? 'rgba(255,70,40,0.95)' : 'rgba(255,170,70,0.7)'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.stroke(); ctx.restore();
          ctx.fillStyle = on ? '#fff3b0' : '#ffd24a'; ctx.beginPath();
          for (let i = 0; i < 8; i++) { const q = (i / 8) * TAU + p.life * 0.4, rr = i % 2 ? 3 : 11 + (on ? 3 : 0); ctx.lineTo(p.x + Math.cos(q) * rr, p.y + Math.sin(q) * rr); }
          ctx.closePath(); ctx.fill(); break;
        }
        default: break;
      }
    }
  }

  function reset() { F = []; }

  // ---------- How to Play ----------
  const HOW = {
    armoured: 'The first hit knocks the plate off; the second one counts.',
    bubble: 'Absorbs one hit and pops, then re-forms after 8 s unhit.',
    volatile: 'Blasts about a cell and a quarter after it dies, a short flash first. Hurts every tank; walls stay.',
    swift: 'Drives 30% faster.',
    rapid: 'Reloads 30% faster.'
  };
  RY.HowTo.register({ id: 'stickers', title: 'Stickers', order: 92, draw(c, x, y, w) {
    RY.HowTo.heading(c, 'STICKERS', x, y);
    let ry = y + 36;
    for (const id of RY.Stickers.IDS) {
      c.save(); c.translate(x + 11, ry - 5); drawSticker(c, id, 20); c.restore();
      ry += RY.HowTo.line(c, DEF(id).name, HOW[id], x + 30, ry, w - 30);
    }
    ry += RY.HowTo.note(c, 'Modifiers on a hostile, one per tank, on late missions and Survival waves from 12.', x, ry - 2, w);
    return ry - y + 6;
  } });

  RY.RenderStickers = { drawSticker, drawOn, consume, update, drawAbove, reset };
})();
