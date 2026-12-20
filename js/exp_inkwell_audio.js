(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof } = K;

  // Audio half of Inkwell Flats: lantern whoomps and fizzles, the Gloam's lure hum, lunges, tendril lashes, shrieks and ink.
  // Peak gains stay around 0.05-0.1 per voice.
  RY.ExpMods.audio('inkwell', {
    sfx(name, o) {
      if (!K.ctx || !K.sfxBus) return;
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        case 'expInkwellLight':
          if (!K.throttle('inkLight', 60)) return;
          tone(B, 'sine', 330, t, 0.22, 0.07, { slide: 520 }); tone(B, 'triangle', 660, t + 0.03, 0.3, 0.035, { slide: 990 });
          noise(B, t, 0.18, 0.04, { freq: 900, freqEnd: 2600 }); break;
        case 'expInkwellOut': if (K.throttle('inkOut', 80)) noise(B, t, 0.3, 0.035, { type: 'highpass', freq: 2200, freqEnd: 900 }); break;
        case 'expInkwellSnuff': noise(B, t, 0.35, 0.06, { type: 'highpass', freq: 1800, freqEnd: 500 }); tone(B, 'sine', 240, t, 0.2, 0.04, { slide: 90 }); break;
        case 'expInkwellSplash': if (K.throttle('inkSplash', 70)) { tone(B, 'sine', 420, t, 0.12, 0.05, { slide: 110 }); noise(B, t, 0.1, 0.03, { freq: 700 }); } break;
        case 'expInkwellAim': tone(B, 'sine', 180, t, 1.1, 0.05, { slide: 520, attack: 0.5 }); tone(B, 'sine', 183, t, 1.1, 0.03, { slide: 530, attack: 0.5 }); break;
        case 'expInkwellLock': tone(B, 'triangle', 880, t, 0.06, 0.06); tone(B, 'triangle', 1320, t + 0.06, 0.06, 0.04); break;
        case 'expInkwellLunge': noise(B, t, 0.5, 0.09, { freq: 300, freqEnd: 2400, attack: 0.05 }); tone(B, 'sawtooth', 70, t, 0.45, 0.06, { slide: 45, lp: 400 }); break;
        case 'expInkwellSlam': tone(B, 'sine', 90, t, 0.4, 0.1, { slide: 40 }); noise(B, t, 0.3, 0.08, { freq: 500, freqEnd: 120 }); break;
        case 'expInkwellSettle': tone(B, 'sine', 140, t, 0.3, 0.05, { slide: 70 }); break;
        case 'expInkwellCoil': tone(B, 'square', o.fast ? 150 : 110, t, o.fast ? 0.5 : 0.8, 0.03, { slide: o.fast ? 260 : 190, lp: 700, attack: 0.2 }); break;
        case 'expInkwellLash': noise(B, t, 0.22, 0.09, { type: 'highpass', freq: 600, freqEnd: 4000 }); tone(B, 'sawtooth', 200, t, 0.15, 0.04, { slide: 60, lp: 1200 }); break;
        case 'expInkwellCaught': tone(B, 'sawtooth', 880, t, 0.4, 0.04, { slide: 1500, lp: 3000 }); tone(B, 'sawtooth', 930, t, 0.4, 0.03, { slide: 1400, lp: 3000 }); break;
        case 'expInkwellShriek':
          for (let i = 0; i < 3; i++) tone(B, 'sawtooth', 700 + i * 37, t + i * 0.04, 1.3, 0.04, { slide: 160 + i * 20, lp: 2800 });
          noise(B, t, 1.2, 0.06, { type: 'bandpass', freq: 2400, freqEnd: 400 }); break;
        case 'expInkwellRise': for (let i = 0; i < 8; i++) tone(B, 'sine', 160 + Math.random() * 220, t + i * 0.09, 0.12, 0.04, { slide: 400 + Math.random() * 300 }); tone(B, 'sine', 55, t, 1.4, 0.07, { slide: 80, attack: 0.4 }); break;
        case 'expInkwellSpit': tone(B, 'sine', 320, t, 0.25, 0.07, { slide: 80 }); noise(B, t, 0.12, 0.03, { freq: 800 }); break;
        case 'expInkwellBlot': noise(B, t, 0.3, 0.08, { freq: 900, freqEnd: 150 }); tone(B, 'sine', 120, t, 0.25, 0.05, { slide: 50 }); break;
        case 'expInkwellWarn': for (let i = 0; i < 4; i++) tone(B, 'sine', 900 - i * 80, t + i * 0.18, 0.08, 0.035, { slide: 500 }); break;
        case 'expInkwellFlood': noise(B, t, 1.2, 0.07, { freq: 200, freqEnd: 500, attack: 0.3 }); tone(B, 'sine', 48, t, 1.2, 0.06, { attack: 0.3 }); break;
        case 'expInkwellDown':
          for (let i = 0; i < 3; i++) tone(B, 'sawtooth', 500 - i * 60, t + i * 0.1, 1.6, 0.04, { slide: 70, lp: 1800 });
          noise(B, t, 1.6, 0.07, { freq: 1200, freqEnd: 90 }); break;
        case 'expInkwellGone': [60, 64, 67, 72, 76].forEach((n, i) => tone(B, 'triangle', mtof(n + 12), t + i * 0.12, 1.2, 0.05)); break;
        case 'expBossBreak': tone(B, 'sawtooth', 600, t, 0.8, 0.05, { slide: 120, lp: 2400 }); noise(B, t, 0.6, 0.07, { freq: 1600, freqEnd: 200 }); break;
        case 'expBossPhase': tone(B, 'sine', 70, t, 0.9, 0.07, { slide: 110, attack: 0.2 }); break;
        default: break;
      }
    },
    loops() {},
    // drips over the main progression: a high pluck on the off-beats, rarely
    music: {
      step(dest, ch, i, bar, t) {
        if (i % 16 === 6) tone(dest, 'sine', mtof((ch.stab ? ch.stab[(bar + i) % ch.stab.length] : ch.root) + 24), t, 0.25, 0.035, { slide: mtof(ch.root + 19) });
        if (i % 16 === 0 && bar % 2 === 0) tone(dest, 'triangle', mtof(ch.root - 12), t, 1.4, 0.03, { lp: 400, attack: 0.3 });
      }
    },
    bossLoops() {},
    // the Gloam's arrangement: a slow deep pulse and a cold bell a semitone off
    bossStep(dest, ch, i, bar, t) {
      if (i % 4 === 0) tone(dest, 'sawtooth', mtof(ch.root - 24), t, 0.35, 0.06, { lp: 320 });
      if (i % 8 === 6) tone(dest, 'sine', mtof(ch.root + 25), t, 0.6, 0.03);
      if (i % 16 === 10) noise(dest, t, 0.2, 0.025, { type: 'highpass', freq: 3000 });
    }
  });
})();
