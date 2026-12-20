(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, E = RY.E2, CELL = C.CELL, TAU = Math.PI * 2;
  const R = RY.Render, fx = R.fx, rr = R.rr;
  const RE = RY.RenderE2 = { crumples: [], ghosts: [], pops: [], T: 0 };
  const NEW = new Set(['echo', 'phantom', 'rocketeer', 'rattler', 'janus', 'hound', 'skater', 'mirage', 'tosser', 'quartermaster', 'fable']);
  const lerp = (a, b, k) => a + (b - a) * k;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const BRASS = '#c9a24a', BRASS_D = '#7a5c1e', GOLD = '#ffd54a', GOLD_D = '#b5821a', FOIL = '#d9a62e', INK = '#24212e';

  RE.reset = function () { RE.crumples.length = 0; RE.ghosts.length = 0; RE.pops.length = 0; };
  RE.owns = (t) => NEW.has(t.type) || (t.level || 1) > 1;

  // ---------- hull outlines (hull-local frame, +x forward) ----------
  const HULL = {
    echo(c, L, r) {
      const a = L * 0.42, b = r * 0.64, k = r * 0.32;
      c.beginPath(); c.moveTo(-a + k, -b); c.lineTo(a - k * 0.4, -b); c.lineTo(a + L * 0.04, -b + k); c.lineTo(a + L * 0.04, b - k); c.lineTo(a - k * 0.4, b);
      c.lineTo(-a + k, b); c.lineTo(-a - L * 0.03, b - k); c.lineTo(-a - L * 0.03, -b + k); c.closePath();
    },
    phantom(c, L, r) {
      const a = L * 0.42, b = r * 0.64;
      c.beginPath(); c.moveTo(a, -b * 0.7); c.quadraticCurveTo(a + L * 0.08, 0, a, b * 0.7); c.lineTo(-a + 4, b);
      for (let i = 0; i < 3; i++) { const y0 = b - (i * 2 * b) / 3, y1 = b - ((i + 1) * 2 * b) / 3; c.quadraticCurveTo(-a - 5, (y0 + y1) / 2, -a + 4, y1); }
      c.closePath();
    },
    hound(c, L, r) {
      const a = L * 0.42, b = r * 0.64;
      c.beginPath(); c.moveTo(-a, -b); c.lineTo(L * 0.1, -b); c.lineTo(a + L * 0.07, -b * 0.42); c.lineTo(a + L * 0.07, b * 0.42); c.lineTo(L * 0.1, b); c.lineTo(-a, b); c.closePath();
    },
    skater(c, L, r) {
      const a = L * 0.42, b = r * 0.55;
      c.beginPath(); c.moveTo(a + L * 0.1, 0); c.lineTo(a - L * 0.12, -b); c.lineTo(-a, -b * 0.8); c.lineTo(-a - 2, 0); c.lineTo(-a, b * 0.8); c.lineTo(a - L * 0.12, b); c.closePath();
    },
    mirage(c, L, r) {
      const a = L * 0.45, b = r * 0.66;
      c.beginPath(); c.moveTo(a, 0); c.lineTo(a * 0.45, -b); c.lineTo(-a * 0.55, -b); c.lineTo(-a, 0); c.lineTo(-a * 0.55, b); c.lineTo(a * 0.45, b); c.closePath();
    },
    quartermaster(c, L, r) { rr(c, -L * 0.45, -r * 0.7, L * 0.9, r * 1.4, 2.5); },
    fable(c, L, r) {
      const a = L * 0.43, b = r * 0.66;
      c.beginPath(); c.moveTo(-a + 3, -b); c.lineTo(a - 2, -b); c.quadraticCurveTo(a + 3, -b * 0.5, a + 2, 0); c.quadraticCurveTo(a + 3, b * 0.5, a - 2, b);
      c.lineTo(-a + 3, b); c.quadraticCurveTo(-a - 2, b, -a - 2, b - 4); c.lineTo(-a - 2, -b + 4); c.quadraticCurveTo(-a - 2, -b, -a + 3, -b); c.closePath();
    }
  };
  function hullPath(c, t, L, r) { (HULL[t.type] || ((cc, l, q) => rr(cc, -l * 0.42, -q * 0.64, l * 0.84, q * 1.28, q * 0.38)))(c, L, r); }

  // ---------- hull details ----------
  const DETAIL = {
    echo(c, t, L, r) {
      c.strokeStyle = 'rgba(190,225,255,0.85)'; c.lineWidth = 1.2;
      for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-L * 0.22, 0, r * (0.18 + i * 0.17), -1.1, 1.1); c.stroke(); }
      c.fillStyle = 'rgba(200,230,255,0.6)'; c.fillRect(L * 0.3, -r * 0.5, 2, r);
    },
    phantom(c, t, L, r) {
      c.strokeStyle = t.dark; c.lineWidth = 1.2; c.setLineDash([3, 3]); hullPath(c, t, L, r); c.stroke(); c.setLineDash([]);
    },
    rocketeer(c, t, L, r) {
      for (const s of [-1, 1]) {
        c.fillStyle = '#f3e8c9'; rr(c, -L * 0.3, s * r * 0.46 - 2.6, L * 0.62, 5.2, 2.4); c.fill();
        c.strokeStyle = t.dark; c.lineWidth = 1; c.stroke();
        c.fillStyle = '#e8483a'; c.beginPath(); c.moveTo(L * 0.32, s * r * 0.46 - 2.6); c.lineTo(L * 0.5, s * r * 0.46); c.lineTo(L * 0.32, s * r * 0.46 + 2.6); c.closePath(); c.fill();
      }
    },
    rattler(c, t, L, r) {
      c.strokeStyle = '#e0b84a'; c.lineWidth = 1.6; c.beginPath();
      for (let i = 0; i < 6; i++) { const x = -L * 0.36 + i * 4.2; c.moveTo(x, r * 0.64); c.lineTo(x + 2, r * 0.9); c.lineTo(x + 4.2, r * 0.64); }
      c.stroke();
      c.fillStyle = t.dark; c.fillRect(-L * 0.4, -r * 0.5, 4, r);
    },
    janus(c, t, L, r) {
      c.save(); rr(c, -L * 0.42, -r * 0.64, L * 0.84, r * 1.28, r * 0.38); c.clip();
      c.fillStyle = '#2a2f3d'; c.fillRect(-L * 0.5, -r, L * 0.5, r * 2);
      c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(-1, -r, 2, r * 2);
      c.restore();
      c.fillStyle = '#ece6d6'; c.beginPath(); c.arc(-L * 0.28, 0, 2.2, 0, TAU); c.fill();
      c.fillStyle = '#2a2f3d'; c.beginPath(); c.arc(L * 0.28, 0, 2.2, 0, TAU); c.fill();
    },
    hound(c, t, L, r) {
      c.fillStyle = t.dark;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-L * 0.1, s * r * 0.64); c.lineTo(-L * 0.28, s * r * 1.02); c.lineTo(-L * 0.36, s * r * 0.64); c.closePath(); c.fill(); }
      c.fillStyle = '#f3e8c9'; c.beginPath(); c.arc(L * 0.4, 0, 2.2, 0, TAU); c.fill();
      c.strokeStyle = '#e8b923'; c.lineWidth = 2; c.beginPath(); c.moveTo(L * 0.12, -r * 0.6); c.lineTo(L * 0.12, r * 0.6); c.stroke();
    },
    skater(c, t, L, r) {
      c.strokeStyle = '#dfe9f2'; c.lineWidth = 2; c.lineCap = 'round';
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(-L * 0.52, s * r * 0.95); c.lineTo(L * 0.4, s * r * 0.95); c.quadraticCurveTo(L * 0.56, s * r * 0.95, L * 0.6, s * r * 0.7); c.stroke(); }
      c.lineCap = 'butt';
      c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.moveTo(-L * 0.3, -r * 0.2); c.lineTo(L * 0.2, 0); c.lineTo(-L * 0.3, r * 0.2); c.closePath(); c.fill();
    },
    mirage(c, t, L, r) {
      const g = c.createLinearGradient(-L * 0.4, -r, L * 0.4, r);
      g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(160,230,235,0.45)'); g.addColorStop(1, 'rgba(210,170,255,0.5)');
      c.fillStyle = g; hullPath(c, t, L, r); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(L * 0.45, 0); c.lineTo(-L * 0.45, 0); c.moveTo(L * 0.2, -r * 0.66); c.lineTo(-L * 0.25, r * 0.66); c.stroke();
    },
    tosser(c, t, L, r) {
      for (let i = 0; i < 3; i++) {
        const x = -L * 0.36 + i * 7;
        c.fillStyle = '#20242f'; c.beginPath(); c.arc(x, -r * 0.34, 3.3, 0, TAU); c.fill();
        c.fillStyle = '#e8483a'; c.beginPath(); c.arc(x, -r * 0.34, 1.2, 0, TAU); c.fill();
      }
      c.strokeStyle = '#f3e8c9'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(L * 0.12, -r * 0.6); c.lineTo(L * 0.12, r * 0.6); c.stroke();
    },
    fable(c, t, L, r) {
      const a = L * 0.43, b = r * 0.66;
      c.strokeStyle = 'rgba(120,96,60,0.55)'; c.lineWidth = 0.8;
      for (let i = 1; i <= 3; i++) { c.beginPath(); c.moveTo(a - 1 - i * 2.2, -b + 2); c.quadraticCurveTo(a + 2 - i * 2.2, 0, a - 1 - i * 2.2, b - 2); c.stroke(); }
      c.fillStyle = INK; rr(c, -a - 2, -b, 6, b * 2, 2); c.fill();
      c.fillStyle = FOIL; c.fillRect(-a + 6, -1.6, L * 0.58, 3.2);
      c.fillStyle = 'rgba(255,240,190,0.8)'; c.fillRect(-a + 6, -1.6, L * 0.58, 1);
      c.fillStyle = FOIL; for (const y of [-b * 0.55, b * 0.55]) c.fillRect(-a + 1.4, y - 0.8, 2.4, 1.6);
    },
    quartermaster(c, t, L, r) {
      c.fillStyle = '#b08a52'; rr(c, -L * 0.42, -r * 0.5, L * 0.38, r * 1.0, 1.5); c.fill();
      c.strokeStyle = '#6b4f26'; c.lineWidth = 1.2; c.stroke();
      c.beginPath(); c.moveTo(-L * 0.42, -r * 0.5); c.lineTo(-L * 0.04, r * 0.5); c.moveTo(-L * 0.04, -r * 0.5); c.lineTo(-L * 0.42, r * 0.5); c.stroke();
      c.fillStyle = BRASS; for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(L * 0.16 + i * 5, -r * 0.4, 1.5, 0, TAU); c.fill(); c.beginPath(); c.arc(L * 0.16 + i * 5, r * 0.4, 1.5, 0, TAU); c.fill(); }
    }
  };

  function treads(c, t, L, r, blade) {
    const tw = r * 0.55;
    for (const s of [-1, 1]) {
      if (blade) { c.fillStyle = '#3b4252'; rr(c, -L * 0.34, s * r * 0.8 - tw * 0.3, L * 0.68, tw * 0.6, tw * 0.3); c.fill(); continue; }
      c.fillStyle = t.type === 'fable' ? '#15131c' : '#20242f'; rr(c, -L / 2, s * r * 0.8 - tw / 2, L, tw, tw * 0.45); c.fill();
      c.fillStyle = t.type === 'fable' ? '#4a4458' : '#3b4252';
      const off = (t.tread || 0) % 6;
      for (let x = -L / 2 + 2 + off; x < L / 2 - 2; x += 6) c.fillRect(x, s * r * 0.8 - tw / 2 + 1.5, 2, tw - 3);
    }
  }

  function turretFor(c, t, r, dark, col) {
    const rc = (t.recoil || 0) * 5;
    let bl = r * 1.55, bw = 5, tr = r * 0.55;
    const ty = t.type;
    if (ty === 'echo') {
      c.fillStyle = dark; rr(c, 0, -2.2, bl - 5 - rc, 4.4, 1.5); c.fill();
      c.beginPath(); c.moveTo(bl - 6 - rc, -2.2); c.lineTo(bl + 2 - rc, -6); c.lineTo(bl + 2 - rc, 6); c.lineTo(bl - 6 - rc, 2.2); c.closePath(); c.fill();
      c.fillStyle = '#12151d'; c.fillRect(bl - rc, -4, 2, 8);
    } else if (ty === 'rocketeer') {
      c.fillStyle = dark; rr(c, 0, -4.5, bl - 2 - rc, 9, 2); c.fill();
      c.fillStyle = '#f3e8c9'; for (let i = 0; i < 3; i++) c.fillRect(6 + i * 7, -4.5, 3.4, 9);
      c.fillStyle = '#e8483a'; c.beginPath(); c.moveTo(bl - 2 - rc, -4.5); c.lineTo(bl + 8 - rc, 0); c.lineTo(bl - 2 - rc, 4.5); c.closePath(); c.fill();
      tr = r * 0.6;
    } else if (ty === 'rattler') {
      const ph = fx.time * (0.06 + 0.5 * (t.spin || 0));
      c.fillStyle = dark; rr(c, 0, -6, 8, 12, 2); c.fill();
      for (let k = 0; k < 3; k++) {
        const y = Math.sin(ph + (k * TAU) / 3) * 3.6, z = Math.cos(ph + (k * TAU) / 3);
        c.fillStyle = z > 0 ? '#6e6a62' : '#3d3a35'; rr(c, 6, y - 1.5, bl - 6 - rc * 0.4, 3, 1); c.fill();
      }
      c.fillStyle = '#12151d'; c.fillRect(bl - rc * 0.4 - 1, -6, 2, 12);
      tr = r * 0.5;
    } else if (ty === 'janus') {
      c.fillStyle = '#2a2f3d'; rr(c, 0, -2.6, bl - rc, 5.2, 2); c.fill(); c.fillStyle = '#12151d'; c.fillRect(bl - rc - 2, -3.6, 3, 7.2);
      c.fillStyle = '#ece6d6'; c.save(); c.rotate(Math.PI); rr(c, 0, -2.6, bl - rc, 5.2, 2); c.fill(); c.strokeStyle = '#2a2f3d'; c.lineWidth = 1; c.stroke(); c.fillStyle = '#c2bba8'; c.fillRect(bl - rc - 2, -3.6, 3, 7.2); c.restore();
    } else if (ty === 'hound') {
      c.fillStyle = dark; rr(c, 0, -5, bl - 4 - rc, 10, 3); c.fill();
      c.fillStyle = '#9bd9b4'; c.beginPath(); c.moveTo(bl - 6 - rc, -3); c.lineTo(bl + 4 - rc, 0); c.lineTo(bl - 6 - rc, 3); c.closePath(); c.fill();
      c.strokeStyle = '#115234'; c.lineWidth = 1; c.stroke();
    } else if (ty === 'skater') {
      c.fillStyle = dark; rr(c, 0, -2, bl * 0.95 - rc, 4, 1.5); c.fill(); c.fillStyle = '#12151d'; c.fillRect(bl * 0.95 - rc - 2, -3, 3, 6);
      tr = r * 0.5;
    } else if (ty === 'tosser') {
      c.fillStyle = dark; rr(c, 0, -7, r * 1.0 - rc, 14, 3); c.fill();
      c.fillStyle = '#12151d'; c.beginPath(); c.arc(r * 0.82 - rc, 0, 5.6, 0, TAU); c.fill();
      c.fillStyle = '#f3e8c9'; for (let i = 0; i < 3; i++) c.fillRect(3 + i * 4, -7, 1.6, 14);
      tr = r * 0.66;
    } else if (ty === 'quartermaster') {
      c.fillStyle = dark; rr(c, 0, -3, bl - rc, 6, 2); c.fill(); c.fillStyle = '#12151d'; c.fillRect(bl - rc - 2, -4, 3, 8);
      tr = r * 0.52;
    } else if (ty === 'fable') {
      c.fillStyle = INK; rr(c, 0, -bw / 2, bl - rc, bw, 2); c.fill(); c.fillStyle = FOIL; c.fillRect(bl - rc - 3, -bw / 2 - 1, 3, bw + 2);
      tr = r * 0.56;
    } else {
      c.fillStyle = dark; rr(c, 0, -bw / 2, bl - rc, bw, 2); c.fill(); c.fillStyle = '#12151d'; c.fillRect(bl - rc - 2, -bw / 2 - 1, 3, bw + 2);
    }
    c.fillStyle = col;
    if (ty === 'quartermaster') { rr(c, -tr, -tr, tr * 2, tr * 2, 3); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke(); }
    else if (ty === 'mirage') {
      c.beginPath(); c.moveTo(tr * 1.2, 0); c.lineTo(0, -tr * 0.9); c.lineTo(-tr * 1.1, 0); c.lineTo(0, tr * 0.9); c.closePath(); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.beginPath(); c.moveTo(tr * 1.2, 0); c.lineTo(0, -tr * 0.9); c.lineTo(-tr * 0.2, 0); c.closePath(); c.fill();
    } else {
      c.beginPath(); c.arc(0, 0, tr, 0, TAU); c.fill(); c.strokeStyle = dark; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.arc(-tr * 0.25, -tr * 0.25, tr * 0.5, 0, TAU); c.fill();
    }
    if (ty === 'echo') { c.strokeStyle = 'rgba(200,230,255,0.9)'; c.lineWidth = 1.2; for (const k of [0.45, 0.75]) { c.beginPath(); c.arc(0, 0, tr * k, 0, TAU); c.stroke(); } }
    if (ty === 'phantom') { c.fillStyle = '#4b4468'; for (const s of [-1, 1]) { c.beginPath(); c.ellipse(tr * 0.3, s * tr * 0.34, 2, 2.8, 0, 0, TAU); c.fill(); } }
    if (ty === 'janus') { c.save(); c.beginPath(); c.arc(0, 0, tr, 0, TAU); c.clip(); c.fillStyle = '#2a2f3d'; c.fillRect(-tr, -tr, tr, tr * 2); c.restore(); c.strokeStyle = '#2a2f3d'; c.lineWidth = 1.5; c.beginPath(); c.arc(0, 0, tr, 0, TAU); c.stroke(); }
    if (ty === 'hound') { c.fillStyle = '#f3e8c9'; c.beginPath(); c.arc(tr * 0.25, 0, 2.2, 0, TAU); c.fill(); }
    if (ty === 'skater') { c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, tr * 0.3, 0, TAU); c.fill(); }
    if (ty === 'quartermaster') { c.fillStyle = BRASS; c.beginPath(); c.arc(0, 0, 2, 0, TAU); c.fill(); }
    if (ty === 'rocketeer') { c.fillStyle = '#f3e8c9'; c.beginPath(); c.arc(0, 0, tr * 0.32, 0, TAU); c.fill(); }
    if (ty === 'fable') pennant(c, t, tr);
  }

  // a folded-page pennant on a thin mast at the back of the Fable Tank's turret
  function pennant(c, t, tr) {
    const sway = Math.sin(fx.time * 0.11 + (t.id || 0)) * 0.18, mx = -tr * 0.55, my = -tr * 0.35;
    c.strokeStyle = INK; c.lineWidth = 1.1; c.beginPath(); c.moveTo(mx, my); c.lineTo(mx - 3, my - 9); c.stroke();
    c.save(); c.translate(mx - 3, my - 9); c.rotate(-2.6 + sway);
    c.fillStyle = '#fbf3dc'; c.beginPath(); c.moveTo(0, 0); c.lineTo(10, 2.2); c.lineTo(0, 5.4); c.closePath(); c.fill();
    c.fillStyle = 'rgba(160,130,80,0.45)'; c.beginPath(); c.moveTo(0, 2.7); c.lineTo(10, 2.2); c.lineTo(0, 5.4); c.closePath(); c.fill();
    c.strokeStyle = FOIL; c.lineWidth = 0.8; c.beginPath(); c.moveTo(0, 0); c.lineTo(10, 2.2); c.lineTo(0, 5.4); c.stroke();
    c.restore();
  }

  // brass / gold trim and chevrons for levels 2 and 3 (hull frame)
  function trim(c, t, L, r) {
    const lv = t.level || 1;
    if (lv < 2) return;
    const col = lv === 3 ? GOLD : BRASS, dk = lv === 3 ? GOLD_D : BRASS_D;
    c.save();
    c.lineJoin = 'round';
    hullPath(c, t, L, r); c.strokeStyle = dk; c.lineWidth = lv === 3 ? 3.4 : 2.8; c.stroke();
    hullPath(c, t, L, r); c.strokeStyle = col; c.lineWidth = lv === 3 ? 2.2 : 1.7; c.stroke();
    const n = lv - 1;
    for (let i = 0; i < n; i++) {
      const x0 = -L * 0.2 - i * 5, w = r * 0.36;
      c.beginPath(); c.moveTo(x0 - 3, -w); c.lineTo(x0 + 2, 0); c.lineTo(x0 - 3, w);
      c.strokeStyle = dk; c.lineWidth = 3.4; c.stroke(); c.strokeStyle = col; c.lineWidth = 1.8; c.stroke();
    }
    c.restore();
  }

  function drawTankBody(c, t, base) {
    const d = t.def, r = t.r, L = r * 1.9, col = d.color, dark = d.dark;
    const isNew = NEW.has(t.type);
    if (!isNew) { base(c, t); c.save(); c.translate(t.x, t.y); c.rotate(t.hull); trim(c, t, L, r); c.restore(); return; }
    const clone = !!t.clone, sa = t.type === 'mirage' ? (clone ? E.MIRAGE.shadowClone : E.MIRAGE.shadowReal) : 0.38;
    c.fillStyle = `rgba(8,12,24,${sa})`;
    c.beginPath(); c.ellipse(t.x + 4, t.y + 6, r * 1.3, r * 1.05, t.hull, 0, TAU); c.fill();
    c.save(); c.translate(t.x, t.y); c.rotate(t.hull);
    treads(c, t, L, r, t.type === 'skater');
    hullPath(c, t, L, r); c.fillStyle = col; c.fill(); c.lineWidth = 1.5; c.strokeStyle = dark; c.stroke();
    if (DETAIL[t.type]) DETAIL[t.type](c, t, L, r);
    trim(c, t, L, r);
    c.restore();
    c.save(); c.translate(t.x, t.y); c.rotate(t.turret);
    turretFor(c, t, r, dark, col);
    c.restore();
  }

  // draws a tank; invisible Phantoms fade, shimmer in paper strips and show a faint outline
  RE.draw = function (c, t, base) {
    const vis = t.vis == null ? 1 : t.vis;
    if (vis < 0.015) return;
    c.save();
    if (t.type === 'phantom' && vis < 0.97) {
      const bands = 6, r = t.r * 1.6, T = fx.time;
      for (let i = 0; i < bands; i++) {
        const ph = Math.sin(T * 0.37 + i * 2.1 + t.id), a = clamp01(vis * 1.25 + ph * 0.22 * (1 - vis) * 2);
        c.save(); c.beginPath(); c.rect(t.x - r, t.y - r + (i * 2 * r) / bands, r * 2, (2 * r) / bands + 0.6); c.clip();
        c.globalAlpha = clamp01(a * (vis > 0.5 ? 1 : 0.8)); drawTankBody(c, t, base); c.restore();
      }
      c.globalAlpha = clamp01(vis * 1.6); c.strokeStyle = 'rgba(235,228,255,0.9)'; c.lineWidth = 1; c.setLineDash([3, 3]);
      c.beginPath(); c.arc(t.x, t.y, t.r * 1.15, 0, TAU); c.stroke(); c.setLineDash([]);
    } else {
      if (vis < 1) c.globalAlpha = vis;
      drawTankBody(c, t, base);
    }
    c.restore();
  };

  // ---------- Mirage clones, lobbed mines, markers ----------
  RE.drawClones = function (c, sim) {
    if (!sim.clones) return;
    const base = R.drawTankBase || R.drawTank;
    for (const k of sim.clones) { if (k.alive) { k.clone = true; k.vis = 1; RE.draw(c, k, base); } }
  };

  RE.drawFloor = function (c, sim) {
    for (const g of RE.ghosts) {
      const a = g.life / g.max;
      for (let i = 0; i < 3; i++) {
        const k = i / 3;
        c.save(); c.globalAlpha = 0.34 * a * (1 - k * 0.5);
        const t = { type: g.type, def: RY.TANKS[g.type], r: g.r, hull: g.hull, turret: g.turret, x: g.x - g.dx * k * 36 * (1 - a * 0.2), y: g.y - g.dy * k * 36 * (1 - a * 0.2), tread: 0, recoil: 0, level: 1, vis: 1 };
        drawTankBody(c, t, R.drawTankBase); c.restore();
      }
      c.strokeStyle = `rgba(255,248,170,${0.55 * a})`; c.lineWidth = 2.4; c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x - g.dx * 46, g.y - g.dy * 46); c.stroke();
    }
    for (const l of sim.lobs || []) {
      const k = l.t / l.dur, pulse = 0.5 + 0.5 * Math.sin(fx.time * 0.3);
      if (l.bx != null) {
        // the bounce: a dotted hop from the first spot to the second, and a fainter second marker
        const dx = l.bx - l.tx, dy = l.by - l.ty;
        c.strokeStyle = 'rgba(150,220,255,0.55)'; c.lineWidth = 1.4; c.setLineDash([2, 4]); c.beginPath();
        for (let i = 0; i <= 10; i++) { const u = i / 10, x = l.tx + dx * u, y = l.ty + dy * u - Math.sin(u * Math.PI) * 14; if (i) c.lineTo(x, y); else c.moveTo(x, y); }
        c.stroke(); c.setLineDash([]);
        c.save(); c.translate(l.bx, l.by);
        c.strokeStyle = `rgba(90,200,255,${0.3 + 0.15 * pulse})`; c.lineWidth = 1.6; c.setLineDash([3, 5]);
        c.beginPath(); c.arc(0, 0, 17, 0, TAU); c.stroke(); c.setLineDash([]);
        c.rotate(Math.atan2(dy, dx)); c.fillStyle = 'rgba(170,225,255,0.6)'; c.beginPath(); c.moveTo(-23, -4); c.lineTo(-17, 0); c.lineTo(-23, 4); c.closePath(); c.fill();
        c.restore();
      }
      c.save(); c.translate(l.tx, l.ty);
      c.strokeStyle = `rgba(90,200,255,${0.55 + 0.3 * pulse})`; c.lineWidth = 2; c.setLineDash([5, 4]);
      c.beginPath(); c.arc(0, 0, 21, 0, TAU); c.stroke(); c.setLineDash([]);
      c.fillStyle = `rgba(90,200,255,${0.08 + 0.2 * k})`; c.beginPath(); c.arc(0, 0, 21 * k, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(230,248,255,0.85)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-8, 0); c.lineTo(8, 0); c.moveTo(0, -8); c.lineTo(0, 8); c.stroke();
      c.restore();
    }
    for (const t of sim.tanks) {
      if (!t.alive || t.type !== 'fable' || !t.read) continue;
      const g = t.read, d = Math.hypot(g.x - t.x, g.y - t.y);
      if (d < 6) continue;
      c.save(); c.globalAlpha = 0.28;
      c.strokeStyle = '#f4e6bf'; c.lineWidth = 1; c.setLineDash([1.5, 4.5]);
      c.beginPath(); c.moveTo(t.x, t.y); c.lineTo(g.x, g.y); c.stroke(); c.setLineDash([]);
      c.strokeStyle = g.safe ? '#f4e6bf' : '#e8a05a'; c.lineWidth = 1.2;
      c.beginPath(); c.arc(g.x, g.y, t.r * 0.8, 0, TAU); c.stroke();
      c.beginPath(); c.moveTo(g.x - 3, g.y); c.lineTo(g.x + 3, g.y); c.stroke();
      c.restore();
    }
    for (const q of RE.crumples) {
      const k = 1 - q.life / q.max, s = Math.max(0.12, 1 - k * 0.9), a = Math.min(1, q.life / 14);
      c.save(); c.translate(q.x + q.vx * k * 10, q.y + q.vy * k * 10); c.rotate(q.rot + k * 5); c.globalAlpha = a;
      c.fillStyle = '#f3ecd8'; c.strokeStyle = 'rgba(80,70,60,0.5)'; c.lineWidth = 1;
      c.beginPath();
      for (let i = 0; i < 9; i++) { const ang = (i / 9) * TAU, rad = (q.r * s) * (0.72 + 0.32 * Math.sin(i * 2.7 + q.seed)); c.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad); }
      c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-q.r * s * 0.4, -q.r * s * 0.1); c.lineTo(q.r * s * 0.3, q.r * s * 0.35); c.moveTo(-q.r * s * 0.1, -q.r * s * 0.5); c.lineTo(q.r * s * 0.5, -q.r * s * 0.05); c.stroke();
      c.restore();
    }
  };

  RE.drawAbove = function (c, sim) {
    for (const l of sim.lobs || []) {
      const k = l.t / l.dur, gx = l.x + (l.tx - l.x) * k, gy = l.y + (l.ty - l.y) * k, h = Math.sin(k * Math.PI) * (l.hop ? E.TOSSER.hopH : 120);
      c.fillStyle = 'rgba(8,12,24,0.4)'; c.beginPath(); c.ellipse(gx, gy, 7, 4, 0, 0, TAU); c.fill();
      c.save(); c.translate(gx, gy - h); c.rotate(k * 9);
      c.fillStyle = '#2a2f3d'; c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fill();
      c.strokeStyle = '#6fc8ff'; c.lineWidth = 2;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; c.beginPath(); c.moveTo(Math.cos(a) * 8, Math.sin(a) * 8); c.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); c.stroke(); }
      c.fillStyle = '#e8483a'; c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fill();
      c.restore();
    }
    for (const p of RE.pops) {
      const a = p.life / p.max;
      c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 1.5; c.beginPath(); c.arc(p.x, p.y, 4 + (1 - a) * 9, 0, TAU); c.stroke();
    }
  };

  // ---------- shells ----------
  function sheen(c, x, y, rad, col) {
    const g = c.createRadialGradient(x - rad * 0.4, y - rad * 0.4, 0.5, x, y, rad);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, '#dfe6ef'); g.addColorStop(0.7, col || '#8d97a8'); g.addColorStop(1, '#4a5160');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
    c.strokeStyle = '#1d2230'; c.lineWidth = 1.2; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 0.9; c.beginPath(); c.arc(x, y, rad * 0.62, -2.6, -0.9); c.stroke();
  }

  RE.drawShell = function (c, s) {
    const T = fx.time, ang = Math.atan2(s.vy, s.vx);
    switch (s.kind) {
      case 'echo': {
        const b = Math.min(s.bounces || 0, 12), k = b / 12, rg = E.ECHO.halo + b * 0.35;
        c.save();
        for (let i = 0; i < 3; i++) {
          const ph = ((T * 0.045 + i / 3) % 1), rad = 4 + ph * (rg + 6 * k);
          c.strokeStyle = `rgba(${Math.round(120 + 135 * k)},${Math.round(190 + 60 * k)},255,${(1 - ph) * (0.45 + 0.4 * k)})`; c.lineWidth = 1.4 + k;
          c.beginPath(); c.arc(s.x, s.y, rad, 0, TAU); c.stroke();
        }
        const g = c.createRadialGradient(s.x, s.y, 0, s.x, s.y, rg);
        g.addColorStop(0, `rgba(210,235,255,${0.55 + 0.4 * k})`); g.addColorStop(1, 'rgba(120,170,255,0)');
        c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.beginPath(); c.arc(s.x, s.y, rg, 0, TAU); c.fill(); c.globalCompositeOperation = 'source-over';
        c.fillStyle = k > 0.5 ? '#ffffff' : '#cfe6ff'; c.beginPath(); c.arc(s.x, s.y, 3.6, 0, TAU); c.fill();
        c.strokeStyle = '#232f86'; c.lineWidth = 1.4; c.stroke();
        c.restore();
        return true;
      }
      case 'rocket': {
        c.save(); c.translate(s.x, s.y); c.rotate(ang);
        c.fillStyle = 'rgba(8,12,24,0.35)'; c.beginPath(); c.ellipse(2, 5, 9, 3.4, 0, 0, TAU); c.fill();
        const fl = 5 + Math.sin(T * 1.7) * 2; c.fillStyle = '#ffb347'; c.beginPath(); c.moveTo(-8, -2.4); c.lineTo(-8 - fl, 0); c.lineTo(-8, 2.4); c.closePath(); c.fill();
        c.fillStyle = '#fff3b0'; c.beginPath(); c.moveTo(-8, -1.1); c.lineTo(-8 - fl * 0.55, 0); c.lineTo(-8, 1.1); c.closePath(); c.fill();
        c.fillStyle = s.hard ? '#c8d0dc' : '#f3e8c9'; rr(c, -8, -3.3, 14, 6.6, 2.4); c.fill(); c.strokeStyle = '#2a2f3d'; c.lineWidth = 1; c.stroke();
        c.fillStyle = '#d4467e'; c.beginPath(); c.moveTo(5, -3.3); c.lineTo(11, 0); c.lineTo(5, 3.3); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = '#842247'; c.beginPath(); c.moveTo(-8, -3.3); c.lineTo(-11, -6); c.lineTo(-4, -3.3); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-8, 3.3); c.lineTo(-11, 6); c.lineTo(-4, 3.3); c.closePath(); c.fill();
        c.restore(); return true;
      }
      case 'bullet': {
        c.save(); c.translate(s.x, s.y); c.rotate(ang);
        c.strokeStyle = 'rgba(255,214,120,0.5)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-7, 0); c.lineTo(0, 0); c.stroke();
        if (s.hard) { sheen(c, 0, 0, 2.8); } else { c.fillStyle = '#ffd77a'; c.beginPath(); c.arc(0, 0, 2.3, 0, TAU); c.fill(); c.strokeStyle = '#5d3d1b'; c.lineWidth = 0.9; c.stroke(); }
        c.restore(); return true;
      }
      case 'missile': {
        c.save(); c.translate(s.x, s.y); c.rotate(ang);
        c.fillStyle = 'rgba(8,12,24,0.35)'; c.beginPath(); c.ellipse(1, 5, 8, 3, 0, 0, TAU); c.fill();
        const fl = 4 + Math.sin(T * 1.3) * 1.6; c.fillStyle = '#9fffd0'; c.beginPath(); c.moveTo(-6, -1.8); c.lineTo(-6 - fl, 0); c.lineTo(-6, 1.8); c.closePath(); c.fill();
        c.fillStyle = s.hard ? '#c8d0dc' : '#1f8a5a'; c.beginPath(); c.moveTo(8, 0); c.lineTo(2, -3.4); c.lineTo(-6, -3.4); c.lineTo(-6, 3.4); c.lineTo(2, 3.4); c.closePath(); c.fill();
        c.strokeStyle = '#0d3a25'; c.lineWidth = 1; c.stroke();
        c.fillStyle = '#f3e8c9'; c.beginPath(); c.moveTo(8, 0); c.lineTo(5, -1.9); c.lineTo(5, 1.9); c.closePath(); c.fill();
        c.fillStyle = '#115234'; c.beginPath(); c.moveTo(-6, -3.4); c.lineTo(-9, -6); c.lineTo(-2, -3.4); c.closePath(); c.fill(); c.beginPath(); c.moveTo(-6, 3.4); c.lineTo(-9, 6); c.lineTo(-2, 3.4); c.closePath(); c.fill();
        c.restore(); return true;
      }
      default: break;
    }
    if (s.hard) {
      c.fillStyle = 'rgba(8,12,24,0.35)'; c.beginPath(); c.arc(s.x + 2, s.y + 4, 3.6, 0, TAU); c.fill();
      sheen(c, s.x, s.y, 4.1);
      const sp = ((fx.time * 0.12 + s.x * 0.01) % 1);
      c.strokeStyle = `rgba(255,255,255,${0.9 * (1 - sp)})`; c.lineWidth = 1; c.beginPath(); c.arc(s.x, s.y, 4.1 + sp * 4, 0, TAU); c.stroke();
      return true;
    }
    return false;
  };

  // ---------- fx ----------
  RE.consume = function (e) {
    const P = fx.parts;
    switch (e.type) {
      case 'e2dash':
        RE.ghosts.push({ x: e.x, y: e.y, dx: e.dx, dy: e.dy, type: 'skater', r: 13, hull: Math.atan2(e.dy, e.dx), turret: Math.atan2(e.dy, e.dx), life: 16, max: 16 });
        for (let i = 0; i < 6; i++) P.push({ kind: 'dot', x: e.x, y: e.y, vx: -e.dx * rnd(1, 3) + rnd(-0.6, 0.6), vy: -e.dy * rnd(1, 3) + rnd(-0.6, 0.6), life: 14, max: 14, size: 1.8, color: '#fff6a8', drag: 0.9 });
        break;
      case 'e2cloneDie': {
        RE.crumples.push({ x: e.x, y: e.y, r: 14, rot: e.hull || 0, vx: rnd(-1, 1), vy: rnd(-1, 1), life: 46, max: 46, seed: Math.random() * 9 });
        for (let i = 0; i < 12; i++) { const a = Math.random() * TAU, v = rnd(0.5, 2.6); P.push({ kind: 'rect', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(26, 50), max: 50, size: rnd(2.5, 5), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: '#f7f1de', drag: 0.93 }); }
        break;
      }
      case 'e2split':
        for (let i = 0; i < 16; i++) { const a = Math.random() * TAU, v = rnd(0.8, 3); P.push({ kind: 'rect', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(20, 40), max: 40, size: rnd(2, 4), rot: Math.random() * TAU, vr: rnd(-0.3, 0.3), color: i % 2 ? '#f2a9c4' : '#a8e8ec', drag: 0.92 }); }
        P.push({ kind: 'shock', x: e.x, y: e.y, size: 48, col: '255,200,230', life: 18, max: 18, delay: 0 });
        break;
      case 'e2pop': RE.pops.push({ x: e.x, y: e.y, life: 12, max: 12 }); for (let i = 0; i < 5; i++) { const a = Math.random() * TAU; P.push({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(a) * 1.6, vy: Math.sin(a) * 1.6, life: 10, max: 10, size: 1.5, color: '#fffaf0', drag: 0.9 }); } break;
      case 'e2lob': for (let i = 0; i < 6; i++) { const a = Math.random() * TAU; P.push({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(a) * 1.8, vy: Math.sin(a) * 1.8, life: 12, max: 12, size: 1.8, color: '#9ad8ff', drag: 0.9 }); } break;
      case 'e2lobLand':
        P.push({ kind: 'shock', x: e.x, y: e.y, size: 30, col: '120,210,255', life: 16, max: 16, delay: 0 });
        for (let i = 0; i < 8; i++) { const a = Math.random() * TAU; P.push({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(a) * 2, vy: Math.sin(a) * 2, life: 12, max: 12, size: 2, color: '#d6f2ff', drag: 0.9 }); }
        break;
      case 'e2lobHop':
        P.push({ kind: 'shock', x: e.x, y: e.y, size: 20, col: '150,220,255', life: 12, max: 12, delay: 0 });
        for (let i = 0; i < 5; i++) { const a = Math.random() * TAU; P.push({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, life: 10, max: 10, size: 1.6, color: '#d6f2ff', drag: 0.9 }); }
        break;
      case 'e2rocketBoom': {
        const r = e.radius;
        P.push({ kind: 'flash', x: e.x, y: e.y, life: 6, max: 6, size: r * 0.8 });
        P.push({ kind: 'shock', x: e.x, y: e.y, size: r, col: '255,190,215', life: 16, max: 16, delay: 0 });
        P.push({ kind: 'shock', x: e.x, y: e.y, size: r * 0.55, col: '255,244,214', life: 10, max: 10, delay: 2 });
        for (let i = 0; i < 9; i++) { const a = Math.random() * TAU, v = rnd(1, 3.4); P.push({ kind: 'rect', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(22, 40), max: 40, size: rnd(2.5, 4.5), rot: Math.random() * TAU, vr: rnd(-0.35, 0.35), color: i % 3 ? '#f3e8c9' : '#d4467e', drag: 0.9 }); }
        for (let i = 0; i < 3; i++) P.push({ kind: 'smoke', x: e.x + rnd(-4, 4), y: e.y + rnd(-4, 4), vx: rnd(-0.3, 0.3), vy: rnd(-0.4, 0.1), life: rnd(24, 36), max: 36, size: 6, drag: 0.95 });
        fx.decals.push({ kind: 'scorch', x: e.x, y: e.y, r: r * 0.55, rot: Math.random() * TAU });
        if (fx.decals.length > 140) fx.decals.shift();
        fx.shake = Math.max(fx.shake, 4);
        break;
      }
      case 'e2charge': for (let i = 0; i < 5; i++) { const a = Math.random() * TAU; P.push({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(a) * 1.4, vy: Math.sin(a) * 1.4, life: 12, max: 12, size: 1.6, color: '#fff6a8', drag: 0.9 }); } break;
      default: break;
    }
  };

  RE.update = function (sim) {
    RE.T++;
    for (const q of RE.crumples) q.life--;
    RE.crumples = RE.crumples.filter((q) => q.life > 0);
    for (const g of RE.ghosts) g.life--;
    RE.ghosts = RE.ghosts.filter((g) => g.life > 0);
    for (const p of RE.pops) p.life--;
    RE.pops = RE.pops.filter((p) => p.life > 0);
    const P = fx.parts;
    for (const s of sim.shells) {
      if (s.kind === 'rocket' && fx.time % 2 === 0) P.push({ kind: 'smoke', x: s.x - s.vx * 1.4, y: s.y - s.vy * 1.4, vx: rnd(-0.2, 0.2), vy: rnd(-0.2, 0.2), life: 26, max: 26, size: 3.4, drag: 0.96 });
      else if (s.kind === 'missile' && fx.time % 2 === 0) P.push({ kind: 'smoke', x: s.x - s.vx * 1.6, y: s.y - s.vy * 1.6, vx: rnd(-0.15, 0.15), vy: rnd(-0.15, 0.15), life: 34, max: 34, size: 2.8, drag: 0.97 });
    }
    for (const t of sim.tanks) {
      if (t.alive && t.type === 'phantom' && t.vis > 0.35 && t.vis < 0.95 && fx.time % 3 === 0) P.push({ kind: 'rect', x: t.x + rnd(-14, 14), y: t.y + rnd(-14, 14), vx: rnd(-0.5, 0.5), vy: rnd(-0.8, 0.2), life: 20, max: 20, size: rnd(2, 3.4), rot: Math.random() * TAU, vr: 0.2, color: '#e9e3ff', drag: 0.95 });
    }
  };

  // ---------- How to Play ----------
  const INFO = [
    ['echo', 'Echo', 'Its shells ricochet forever; only a tank or another shell stops them.'],
    ['phantom', 'Phantom', 'Invisible. Watch its tread marks; it shows when it fires.'],
    ['rocketeer', 'Rocketeer', 'Fast rocket with a small blast where it hits; no ricochet.'],
    ['rattler', 'Rattler', 'Spins up, then sprays a short burst of small bullets.'],
    ['janus', 'Janus', 'Two barrels: every shot also fires out the back.'],
    ['hound', 'Hound', 'Homing missile with a limited turn; shoot it or out-turn it.'],
    ['skater', 'Skater', 'Dashes away from your shells; two charges, one back per 4 s.'],
    ['mirage', 'Mirage', 'Splits into two decoys that fire harmless shells. Find the real one.'],
    ['tosser', 'Tosser', 'Lobs mines onto your path; at higher levels they bounce.'],
    ['quartermaster', 'Quartermaster', 'Shoots and lays mines at chokepoints, never over its own.'],
    ['fable', 'Fable Tank', 'Reads every shell and slips between them; corner it.']
  ];
  // one column of the How to Play page holds 458 px below the heading (main.js HT.top 120 to HT.bottom 604)
  const STEP = Math.min(44, Math.floor(458 / INFO.length));
  function dummy(tp, lv) { const def = RY.TANKS[tp]; return { x: 0, y: 0, r: Math.min(def.r, 14) * 0.95, hull: 0, turret: -0.35, def, type: tp, recoil: 0, tread: 0, hp: def.hp, maxHp: def.hp, alive: true, level: lv || 1, vis: 1 }; }
  if (RY.HowTo) {
    const HT = RY.HowTo, P = RY.PALETTE;
    HT.register({ id: 'hostiles2', title: 'More hostiles', order: 91, draw(c, x, y) {
      HT.heading(c, 'MORE HOSTILES', x, y);
      INFO.forEach(([tp, nm, ds], i) => {
        const ry = y + 26 + i * STEP, t = dummy(tp); t.x = x + 28; t.y = ry + 14;
        R.drawTank(c, t, true);
        R.text(c, nm, x + 64, ry + 12, { size: 16, color: P.ink });
        R.text(c, ds, x + 64, ry + 31, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.62)' });
      });
      return 26 + INFO.length * STEP;
    } });
    HT.register({ id: 'levels', title: 'Tank levels', order: 92, draw(c, x, y) {
      HT.heading(c, 'TANK LEVELS', x, y);
      const rows = [['Level 1', 'Plain hull.', 1], ['Level 2  (veteran)', 'Brass trim and a chevron. Hardened shells your shells cannot cancel; reloads about 20% faster.', 2], ['Level 3  (elite)', 'Gold trim, two chevrons. Also +1 ricochet, faster shells, smarter aim and dodging, and a type extra.', 3]];
      rows.forEach(([nm, ds, lv], i) => {
        const ry = y + 28 + i * 62, t = dummy('twin', lv); t.x = x + 28; t.y = ry + 22;
        R.drawTank(c, t, true);
        R.text(c, nm, x + 64, ry + 14, { size: 16, color: P.ink });
        const words = ds.split(' '); let line = '', ly = ry + 32;
        for (const w of words) { const nxt = line ? line + ' ' + w : w; if (nxt.length > 54) { R.text(c, line, x + 64, ly, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.62)' }); ly += 15; line = w; } else line = nxt; }
        R.text(c, line, x + 64, ly, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.62)' });
      });
      return 28 + rows.length * 62;
    } });
  }
})();
