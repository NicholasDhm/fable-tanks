(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const K = RY.Audio.kit, { tone, noise, mtof } = K;

  // music: a playful plucked line that hops between octaves, like something trying on hats
  function step(dest, ch, i, t) {
    const S = K.STEP, n = [0, 2, 1, 2, 0, 1, 2, 1][i & 7];
    if (i % 2 === 0 || i === 7 || i === 13) tone(dest, 'triangle', mtof(ch.stab[n] + (i % 4 === 2 ? 24 : 12)), t, S * 0.8, 0.16, { lp: 2800 });
    if (i === 3 || i === 11) tone(dest, 'square', mtof(ch.stab[(n + 1) % 3] + 24), t, S * 0.4, 0.05, { lp: 2400 });
    if (i === 0 || i === 6 || i === 10) tone(dest, 'sine', mtof(ch.root), t, S * 1.6, 0.4);
    if (i % 4 === 2) noise(dest, t, 0.03, 0.16, { type: 'highpass', freq: 6000 });
  }

  function flutter(B, t, n, f0, f1, vol) {
    for (let i = 0; i < n; i++) noise(B, t + i * 0.028, 0.035, vol, { type: 'bandpass', freq: f0 + (f1 - f0) * (i / Math.max(1, n - 1)) });
  }

  function sfx(name, o) {
    const t = K.now() + 0.005, B = K.sfxBus;
    switch (name) {
      case 'mimicXf':
        if (o.dir < 0) { flutter(B, t, 7, 3200, 900, 0.28); tone(B, 'triangle', 660, t, 0.25, 0.2, { slide: 220 }); break; }
        flutter(B, t, 14, 900, 4200, 0.3);
        [392, 494, 587, 784].forEach((f, i) => tone(B, 'triangle', f, t + 0.08 + i * 0.09, 0.22, 0.2));
        break;
      case 'mimicRing': tone(B, 'sine', 90, t, 0.45, 0.6, { slide: 34 }); noise(B, t, 0.35, 0.4, { freq: 2600, freqEnd: 200 }); break;
      case 'mimicSwap': flutter(B, t, 12, 900, 3800, 0.24); tone(B, 'triangle', 260, t, 0.5, 0.24, { slide: 880 }); tone(B, 'sine', 980, t + 0.45, 0.2, 0.16); break;
      case 'mimicWheel': tone(B, 'sine', o.open ? 300 : 460, t, 0.14, 0.18, { slide: o.open ? 460 : 280 }); break;
      case 'mimicTick': if (K.throttle('mimicTick', 30)) tone(B, 'square', 1100, t, 0.025, 0.07, { lp: 3000 }); break;
      case 'mimicPip':
        noise(B, t, 0.12, 0.5, { type: 'bandpass', freq: 2200 }); tone(B, 'triangle', 620, t, 0.22, 0.3, { slide: 150 }); tone(B, 'sine', 110, t, 0.2, 0.45, { slide: 45 }); break;
      case 'mimicMend': tone(B, 'sine', 660, t, 0.08, 0.16); tone(B, 'sine', 990, t + 0.07, 0.12, 0.16); break;
      case 'mimicCollapse': flutter(B, t, 12, 3600, 500, 0.32); tone(B, 'sawtooth', 360, t, 0.6, 0.2, { slide: 60, lp: 1200 }); tone(B, 'sine', 120, t, 0.5, 0.6, { slide: 34 }); break;
      case 'mimicDeny': case 'mimicNo': tone(B, 'square', 170, t, 0.12, 0.14, { slide: 120, lp: 900 }); break;
      case 'mimicMites': case 'mimicDecoys': flutter(B, t, 6, 1800, 3600, 0.28); tone(B, 'triangle', 700, t, 0.16, 0.18, { slide: 1200 }); break;
      case 'mimicPoof': noise(B, t, 0.12, 0.3, { type: 'bandpass', freq: 2600, freqEnd: 900 }); break;
      case 'mimicCharge': tone(B, 'sine', 420, t, o.dur || 0.6, 0.12, { slide: 1500, attack: 0.1 }); break;
      case 'mimicGlue': tone(B, 'sine', 240, t, 0.9, 0.16, { slide: 520, attack: 0.1 }); break;
      case 'mimicGlueBreak': tone(B, 'sine', 420, t, 0.14, 0.16, { slide: 160 }); break;
      case 'mimicRevive': [392, 523, 659].forEach((f, i) => tone(B, 'triangle', f, t + i * 0.07, 0.24, 0.2)); break;
      case 'mimicDig': noise(B, t, 0.35, 0.45, { freq: 2200, freqEnd: 160 }); tone(B, 'sine', 200, t, 0.3, 0.35, { slide: 55 }); break;
      case 'mimicSurface': noise(B, t, 0.4, 0.6, { freq: 2400, freqEnd: 140 }); tone(B, 'sine', 90, t, 0.35, 0.6, { slide: 34 }); break;
      case 'mimicPost': tone(B, 'triangle', 520, t, 0.16, 0.2, { slide: 780 }); break;
      case 'mimicSnap': tone(B, 'sawtooth', 900, t, 0.14, 0.14, { slide: 180, lp: 3000 }); break;
      case 'mimicWire': noise(B, t, 0.08, 0.4, { type: 'highpass', freq: 4500 }); tone(B, 'sawtooth', 1300, t, 0.1, 0.12, { slide: 500 }); break;
      default: break;
    }
  }

  RY.AudioMimic = { music: { tail: 1.2, tc: 0.25, step }, sfx, hitStop: { mimicCollapse: 5, mimicPip: 2 } };
})();
