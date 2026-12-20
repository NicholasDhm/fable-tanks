(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const DC = RY.DC, X = RY.Sim.x, TAU = Math.PI * 2;
  const R = () => RY.Render, K = () => RY.Audio.kit;

  const slots = (p) => {
    const on = p.xf >= 1;
    return [
      { key: 'CLICK', name: 'MISSILE', icon: 'missile', on, cd: p.cdMissile / DC.MISSILE.cd },
      { key: 'SPACE', name: 'JUMP', icon: 'jump', on, cd: p.jump ? 1 : p.cdJump / DC.JUMP.cd },
      { key: 'R-CLICK', name: 'TELEPORT', icon: 'tele', on, cd: p.cdTele / DC.TELE.cd },
      { key: 'SHIFT/E', name: 'GRAPPLE', icon: 'grapple', on, cd: p.grap ? 1 : p.cdGrap / DC.GRAPPLE.cd }
    ];
  };

  // the arriving-from-another-form flourish; the unfold itself is drawn by Render.drawColossus
  function consume(e) {
    const fx = R().fx, c = R().fx.parts;
    if (e.type !== 'colossusMorph') return;
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * TAU, v = 1 + Math.random() * 3;
      c.push({ kind: 'dot', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 16, max: 16, size: 1.6, color: '#53f0d8', drag: 0.9 });
    }
    c.push({ kind: 'shock', x: e.x, y: e.y, size: 70, col: '83,240,216', life: 18, max: 18, delay: 0 });
    fx.shake = Math.max(fx.shake, 4);
  }

  RY.Forms.register({
    id: 'colossus', name: 'Colossus', key: 'KeyF', order: 10, color: '#53f0d8', inline: true, config: DC,
    sim: { enter: X.colossusEnter, exit: X.colossusExit, canLeave: (sim, p) => !p.grap },
    render: {
      consume,
      drawLeaving(ctx, p, k) { R().drawColossus(ctx, p, { xf: 1 - k * 0.85, alpha: (1 - k) * (1 - k) }); },
      reticle(ctx, p, mx, my) { if (p.xf < 1) return false; R().drawReticle(ctx, p, mx, my); return true; },
      icon(ctx, name, c) {
        ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        switch (name) {
          case 'missile': ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); break;
          case 'jump': ctx.beginPath(); ctx.moveTo(-7, 3); ctx.lineTo(0, -5); ctx.lineTo(7, 3); ctx.moveTo(-7, 9); ctx.lineTo(0, 1); ctx.lineTo(7, 9); ctx.stroke(); break;
          case 'tele': ctx.beginPath(); ctx.arc(-7, 0, 2.5, 0, TAU); ctx.fill(); ctx.beginPath(); ctx.moveTo(-3, 0); ctx.lineTo(5, 0); ctx.moveTo(2, -4); ctx.lineTo(6, 0); ctx.lineTo(2, 4); ctx.stroke(); break;
          default: return false;
        }
        return true;
      },
      tabIcon(ctx, c) {
        ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -8); ctx.lineTo(8, 0); ctx.lineTo(0, 8); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill();
      },
      howtoArt(ctx) {
        ctx.scale(0.62, 0.62);
        R().drawColossus(ctx, { x: 0, y: 0, hull: -0.35, turret: -0.5, tread: 0, vx: 0, vy: 0, recoil: 0, z: 0, xf: 1, iframes: 0, armor: 3 }, { xf: 1 });
      }
    },
    audio: {
      music: {
        tail: 1.8, tc: 0.25, boss: true,
        step(dest, ch, i, t) {
          const k = K(), S = k.STEP, arp = [0, 1, 2, 1, 2, 1, 0, 2], oct = (i >> 3) ? 24 : 12;
          k.tone(dest, 'sawtooth', k.mtof(ch.stab[arp[i & 7]] + oct), t, S * 0.9, 0.055, { lp: 3400 });
          if (i % 4 === 0 || i === 10) k.tone(dest, 'sine', 120, t, 0.1, 0.8, { slide: 42 });
          if (i === 4 || i === 12) k.noise(dest, t, 0.1, 0.4, { type: 'bandpass', freq: 2600 });
          if (i === 10 || i === 15) k.noise(dest, t, 0.05, 0.25, { type: 'bandpass', freq: 3200 });
          if (i % 2 === 1) k.noise(dest, t, 0.03, 0.14, { type: 'highpass', freq: 8000 });
        }
      },
      sfx(name) {
        if (name !== 'colossusMorph') return;
        const k = K(), t = k.now() + 0.005, B = k.sfxBus;
        k.noise(B, t, 0.35, 0.3, { type: 'bandpass', freq: 3000, freqEnd: 1200 });
        k.tone(B, 'sine', 600, t, 0.12, 0.2, { slide: 1800 }); k.tone(B, 'sine', 1800, t + 0.11, 0.2, 0.18, { slide: 500 });
        k.tone(B, 'triangle', 220, t + 0.15, 0.3, 0.2, { slide: 440 });
      }
    },
    hud: { slots },
    howto: {
      title: "DIRECTOR'S CUT  -  F: the Colossus", artK: 1,
      lines: [['Click', 'Super Missile, instant'], ['Space', 'Jump, shockwave on landing'], ['Right-click', 'Teleport to the cursor'], ['Shift / E', 'Grapple: reel to a wall or tank'],
        ['', '3 armour pips that regrow. Mines arm after 1 s and kill anything in 2 cells, you too.']]
    }
  });
})();
