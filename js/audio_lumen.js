(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // music: a shimmering high pad and a sparkling arpeggio over the built-in progression
  function step(dest, ch, i, t) {
    const S = K.STEP, tri = [ch.stab[0], ch.stab[1], ch.stab[2], ch.stab[0] + 12, ch.stab[1] + 12, ch.stab[2] + 12];
    if (i === 0) {
      for (const n of [ch.stab[0], ch.stab[1], ch.stab[2], ch.stab[1] + 12]) {
        tone(dest, 'sine', mtof(n + 24), t, S * 16, 0.05, { attack: 0.9 });
        tone(dest, 'sine', mtof(n + 24) * 1.006, t, S * 16, 0.045, { attack: 1.1 });
      }
    }
    if (i % 2 === 0) {
      const n = tri[[0, 2, 1, 3, 2, 4, 3, 5][(i >> 1) & 7]] + 24;
      tone(dest, 'triangle', mtof(n), t, S * 1.7, 0.07);
      if (i % 4 === 2) tone(dest, 'sine', mtof(n + 12), t + S * 0.5, S * 0.9, 0.035);
    }
    if (i === 7 || i === 15) tone(dest, 'sine', mtof(tri[(i >> 3) * 2 + 1] + 48), t, S * 2.4, 0.03, { slide: mtof(tri[(i >> 3) * 2 + 1] + 52) });
  }

  // held loops: charge whine, beam roar
  const L = { ready: false };
  function ensureLoop() {
    if (L.ready) return true;
    const ctx = K.ctx;
    if (!ctx || !K.sfxBus) return false;
    try {
      const mk = (type, f, lp, vol) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
        o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp; g.gain.value = 0;
        o.connect(fl); fl.connect(g); g.connect(K.sfxBus); o.start();
        return { o, g, fl, vol };
      };
      L.whine = mk('sawtooth', 220, 1800, 0.1);
      L.whine2 = mk('sine', 440, 6000, 0.08);
      L.saw1 = mk('sawtooth', 55, 700, 0.1); L.saw2 = mk('sawtooth', 55.9, 700, 0.1); L.saw3 = mk('sawtooth', 82.6, 900, 0.06);
      const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = K.noiseBuf; src.loop = true; fl.type = 'lowpass'; fl.frequency.value = 1400; g.gain.value = 0;
      src.connect(fl); fl.connect(g); g.connect(K.sfxBus); src.start();
      L.roar = { g, fl };
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }

  // held loops, driven by the active form every frame
  function loops(sim, p, on) {
    const charge = on && p.alive && p.chg > 0 ? p.chg / RY.LU.LANCE.charge : 0, beam = on && p.alive && p.beam ? 1 : 0;
    if (!ensureLoop()) return;
    const t = K.now(), tc = 0.04;
    L.whine.g.gain.setTargetAtTime(charge * L.whine.vol, t, tc);
    L.whine.o.frequency.setTargetAtTime(180 + charge * charge * 2400, t, tc);
    L.whine2.g.gain.setTargetAtTime(charge * charge * L.whine2.vol, t, tc);
    L.whine2.o.frequency.setTargetAtTime(360 + charge * charge * 4800, t, tc);
    const wob = 1 + Math.sin(t * 38) * 0.04;
    for (const s of [L.saw1, L.saw2, L.saw3]) s.g.gain.setTargetAtTime(beam * s.vol, t, tc);
    L.saw1.o.frequency.setTargetAtTime(55 * wob, t, tc); L.saw2.o.frequency.setTargetAtTime(55.9 / wob, t, tc);
    L.roar.g.gain.setTargetAtTime(beam * 0.5, t, tc);
    L.roar.fl.frequency.setTargetAtTime(900 + beam * 900 + Math.sin(t * 11) * 250 * beam, t, tc);
  }

  function sfx(name, o) {
    o = o || {};
    const t = K.now() + 0.005, B = K.sfxBus;
    switch (name) {
      case 'lumenXf':
        if (o.dir < 0) {
          noise(B, t, 0.45, 0.4, { type: 'bandpass', freq: 5200, freqEnd: 400 });
          for (let i = 0; i < 5; i++) tone(B, 'sine', 2600 - i * 380, t + i * 0.05, 0.35, 0.09, { slide: 500 - i * 40 });
          tone(B, 'triangle', 330, t + 0.18, 0.3, 0.22, { slide: 110 });
          break;
        }
        noise(B, t, 1.0, 0.45, { type: 'bandpass', freq: 500, freqEnd: 7000, attack: 0.8 });
        for (let i = 0; i < 9; i++) tone(B, 'sine', 700 * Math.pow(1.19, i), t + 0.1 + i * 0.07, 0.5, 0.07, { slide: 700 * Math.pow(1.19, i) * 1.5, attack: 0.05 });
        tone(B, 'triangle', 196, t, 0.95, 0.12, { slide: 1568, attack: 0.7 });
        for (const [f, v] of [[146.8, 0.18], [220, 0.16], [293.7, 0.14], [440, 0.12], [587.3, 0.1], [880, 0.08], [1174.7, 0.05]]) {
          tone(B, 'triangle', f, t + 0.85, 1.4, v, { attack: 0.06 });
          tone(B, 'sine', f * 1.004, t + 0.85, 1.4, v * 0.8, { attack: 0.06 });
        }
        tone(B, 'sine', 73.4, t + 0.85, 1.2, 0.45, { slide: 60 });
        noise(B, t + 0.85, 0.5, 0.35, { type: 'bandpass', freq: 3200, freqEnd: 600 });
        break;
      case 'lumenMorph':
        noise(B, t, 0.35, 0.3, { type: 'bandpass', freq: 3000, freqEnd: 1200 });
        tone(B, 'sine', 600, t, 0.12, 0.2, { slide: 1800 }); tone(B, 'sine', 1800, t + 0.11, 0.2, 0.18, { slide: 500 });
        tone(B, 'triangle', 880, t + 0.2, 0.3, 0.16, { slide: 1320 });
        break;
      case 'lumenRing':
        tone(B, 'sine', 90, t, 0.5, 0.6, { slide: 30 }); noise(B, t, 0.4, 0.4, { freq: 3000, freqEnd: 200 });
        break;
      case 'lumenCollapse':
        for (let i = 0; i < 16; i++) tone(B, i % 3 ? 'sine' : 'triangle', rnd(1800, 8500), t + i * 0.018 + rnd(0, 0.02), rnd(0.12, 0.4), rnd(0.07, 0.15), { slide: rnd(600, 2000) });
        noise(B, t, 0.3, 0.55, { type: 'highpass', freq: 5000 }); noise(B, t, 0.45, 0.4, { freq: 2200, freqEnd: 120 });
        tone(B, 'sine', 140, t, 0.4, 0.6, { slide: 40 });
        break;
      case 'lumenDeflect':
        if (throttle('ldef', 50)) { tone(B, 'sine', 2600, t, 0.3, 0.2, { slide: 2300 }); tone(B, 'triangle', 3900, t, 0.22, 0.12); tone(B, 'sine', 5200, t + 0.03, 0.18, 0.07); }
        break;
      case 'lumenAbsorb':
        tone(B, 'triangle', 1500, t, 0.18, 0.2, { slide: 700 }); noise(B, t, 0.08, 0.3, { type: 'highpass', freq: 4000 });
        break;
      case 'lumenDash':
        noise(B, t, 0.32, 0.5, { type: 'bandpass', freq: 400, freqEnd: 4200, attack: 0.07 });
        tone(B, 'sine', 260, t, 0.28, 0.3, { slide: 1500 }); tone(B, 'triangle', 780, t + 0.05, 0.25, 0.1, { slide: 2400 });
        break;
      case 'lumenDashStop': tone(B, 'sine', 120, t, 0.18, 0.4, { slide: 50 }); noise(B, t, 0.1, 0.3, { freq: 800, freqEnd: 150 }); break;
      case 'lumenFold':
        tone(B, 'sawtooth', 1000, t, 0.9, 0.14, { slide: 55, lp: 2400 });
        tone(B, 'sine', 500, t, 0.9, 0.22, { slide: 40 });
        noise(B, t, 0.8, 0.4, { type: 'bandpass', freq: 3500, freqEnd: 150 });
        for (let i = 0; i < 4; i++) tone(B, 'sine', 1400 - i * 260, t + 0.1 + i * 0.16, 0.3, 0.07, { slide: 700 - i * 100 });
        break;
      case 'lumenFoldEnd':
        tone(B, 'sawtooth', 60, t, 0.45, 0.14, { slide: 900, lp: 2600 }); tone(B, 'sine', 80, t, 0.45, 0.2, { slide: 1100 });
        noise(B, t, 0.4, 0.35, { type: 'bandpass', freq: 200, freqEnd: 5000 });
        tone(B, 'triangle', 1760, t + 0.4, 0.2, 0.12, { slide: 2600 });
        break;
      case 'lumenStar':
        for (let i = 0; i < 8; i++) tone(B, 'sine', 900 + i * 170, t + i * 0.035, 0.22, 0.13, { slide: 2600 + i * 220 });
        noise(B, t, 0.35, 0.3, { type: 'bandpass', freq: 1800, freqEnd: 6000 });
        break;
      case 'lumenStarHit':
        if (throttle('lsh', 35)) { tone(B, 'sine', 1900, t, 0.14, 0.2, { slide: 380 }); noise(B, t, 0.1, 0.35, { type: 'highpass', freq: 3000 }); tone(B, 'sine', 110, t, 0.18, 0.3, { slide: 45 }); }
        break;
      case 'lumenStarFizzle': if (throttle('lsf', 40)) tone(B, 'sine', rnd(2200, 3200), t, 0.3, 0.06, { slide: 600 }); break;
      case 'lumenEmpty':
        tone(B, 'square', 196, t, 0.14, 0.2, { lp: 900 }); tone(B, 'square', 147, t + 0.17, 0.22, 0.2, { lp: 800, slide: 120 });
        break;
      case 'lumenCharge': tone(B, 'triangle', 330, t, 0.25, 0.14, { slide: 880, attack: 0.05 }); break;
      case 'lumenChargeCancel': tone(B, 'sawtooth', 900, t, 0.25, 0.12, { slide: 140, lp: 2500 }); break;
      case 'lumenBeamStart':
        noise(B, t, 0.8, 0.9, { freq: 6000, freqEnd: 300 });
        tone(B, 'sine', 70, t, 0.9, 0.9, { slide: 32 }); tone(B, 'sine', 40, t + 0.03, 1.4, 0.7);
        tone(B, 'sawtooth', 880, t, 0.5, 0.2, { slide: 110, lp: 3000 }); tone(B, 'sawtooth', 1320, t, 0.4, 0.12, { slide: 200, lp: 3200 });
        tone(B, 'triangle', 2400, t, 0.35, 0.12, { slide: 600 });
        break;
      case 'lumenBeamEnd':
        noise(B, t, 1.1, 0.5, { freq: 3500, freqEnd: 90 });
        tone(B, 'sawtooth', 420, t, 1.0, 0.18, { slide: 45, lp: 1800 }); tone(B, 'sine', 90, t, 0.9, 0.5, { slide: 28 });
        for (let i = 0; i < 6; i++) tone(B, 'sine', 3000 - i * 330, t + 0.1 + i * 0.07, 0.4, 0.05, { slide: 700 });
        break;
      case 'lumenMelt':
        if (throttle('lmelt', 70)) { for (let i = 0; i < 5; i++) noise(B, t + i * 0.025 + rnd(0, 0.02), 0.04, 0.4, { type: 'highpass', freq: rnd(3500, 7500) }); noise(B, t, 0.35, 0.4, { freq: 2200, freqEnd: 200 }); }
        break;
      case 'lumenBoom':
        if (throttle('lboom', 80)) { noise(B, t, 0.35, 0.45, { freq: 2600, freqEnd: 150 }); tone(B, 'sine', 100, t, 0.3, 0.5, { slide: 32 }); }
        break;
      default: break;
    }
  }

  RY.AudioLumen = { music: { tail: 3, tc: 0.6, step }, sfx, loops, hitStop: { lumenBeamStart: 2 } };
})();
