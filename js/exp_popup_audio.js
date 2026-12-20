(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof, throttle } = K;

  // Audio half of Pop-up Gorge: card flaps and paper snaps for the terrain, a ratcheting screw, a press thud, a sewing-machine rattle,
  // page flutters and a closing book. Peak gains stay near 0.05-0.1 per voice.
  const rnd = (a, b) => a + Math.random() * (b - a);
  const flap = (B, t, up, v) => {
    noise(B, t, 0.07, 0.07 * v, { type: 'bandpass', freq: up ? 1800 : 1200, freqEnd: up ? 700 : 400 });
    tone(B, 'triangle', up ? 180 : 140, t, 0.09, 0.05 * v, { slide: up ? 300 : 90, lp: 1200 });
  };
  RY.ExpMods.audio('popup', {
    sfx(name, o) {
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        case 'expPopupWall': if (throttle('popWall', 60)) { flap(B, t, o.on, 1); if (o.on) noise(B, t + 0.06, 0.05, 0.05, { freq: 500 }); } break;
        case 'expPopupBridge':
          if (!throttle('popBridge', 70)) break;
          if (o.on) { for (let i = 0; i < 3; i++) flap(B, t + i * 0.05, true, 0.8); }
          else { noise(B, t, 0.25, 0.08, { type: 'bandpass', freq: 2200, freqEnd: 300 }); tone(B, 'sine', 220, t + 0.05, 0.4, 0.05, { slide: 60 }); }
          break;
        case 'expPopupTab': tone(B, 'square', 1250, t, 0.04, 0.04, { lp: 3000 }); tone(B, 'triangle', 820, t + 0.04, 0.08, 0.05); break;
        case 'expPopupAim': if (throttle('popAim', 200)) { tone(B, 'sine', 1560, t, 0.06, 0.035); tone(B, 'sine', 1560, t + 0.1, 0.06, 0.035); } break;
        case 'expPopupFall': tone(B, 'triangle', 520, t, 0.7, 0.06, { slide: 70 }); noise(B, t + 0.5, 0.25, 0.05, { freq: 300 }); break;
        case 'expPopupDrop': noise(B, t, 0.2, 0.04, { freq: 600, freqEnd: 150 }); break;
        case 'expPopupPress':
          // the screw ratchets the plate out over the lane
          for (let i = 0; i < 6; i++) tone(B, 'square', 210 + i * 12, t + i * 0.09, 0.03, 0.035, { lp: 1400 });
          tone(B, 'sawtooth', 70, t, 1.2, 0.04, { slide: 110, lp: 400, attack: 0.3 });
          break;
        case 'expPopupSlam': tone(B, 'sine', 90, t, 0.5, 0.1, { slide: 38 }); noise(B, t, 0.35, 0.09, { freq: 900, freqEnd: 120 }); noise(B, t + 0.02, 0.6, 0.04, { type: 'bandpass', freq: 2400, freqEnd: 500 }); break;
        case 'expPopupScrew': if (o.open) { tone(B, 'triangle', o.head ? 990 : 660, t, 0.18, 0.05, { slide: o.head ? 1320 : 990 }); tone(B, 'sine', o.head ? 1980 : 1320, t + 0.08, 0.25, 0.03); } else tone(B, 'triangle', 440, t, 0.12, 0.04, { slide: 260 }); break;
        case 'expPopupThread': for (let i = 0; i < 4; i++) tone(B, 'square', 1700, t + i * 0.12, 0.025, 0.025, { lp: 4000 }); break;
        case 'expPopupNeedle': for (let i = 0; i < 10; i++) noise(B, t + i * 0.035, 0.025, 0.06, { type: 'highpass', freq: 3500 }); tone(B, 'sawtooth', 300, t, 0.35, 0.035, { slide: 900, lp: 2500 }); break;
        case 'expPopupStitch': if (throttle('popStitch', 50)) tone(B, 'triangle', 2400, t, 0.05, 0.04, { slide: 1800 }); break;
        case 'expPopupBox': for (let i = 0; i < 4; i++) tone(B, 'triangle', 330 + i * 110, t + i * 0.07, 0.1, 0.035); break;
        case 'expPopupPage': for (let i = 0; i < (o.n || 5); i++) noise(B, t + i * 0.08, 0.12, 0.045, { type: 'bandpass', freq: rnd(2500, 4200), freqEnd: rnd(900, 1500) }); break;
        case 'expPopupTear': if (throttle('popTear', 45)) noise(B, t, 0.12, 0.06, { type: 'highpass', freq: 2600, freqEnd: 5000 }); break;
        case 'expPopupHeart': if (o.open) { tone(B, 'sine', mtof(64), t, 0.6, 0.05); tone(B, 'sine', mtof(71), t + 0.08, 0.6, 0.04); tone(B, 'sine', mtof(76), t + 0.16, 0.7, 0.035); } else tone(B, 'sine', mtof(59), t, 0.3, 0.035); break;
        case 'expPopupRewind': for (let i = 0; i < 14; i++) tone(B, 'square', 520 - i * 22, t + i * 0.05, 0.03, 0.035, { lp: 1800 }); tone(B, 'sawtooth', 160, t, 1, 0.04, { slide: 50, lp: 600 }); break;
        case 'expPopupDeck': for (let i = 0; i < 3; i++) tone(B, 'triangle', 880, t + i * 0.3, 0.12, 0.05, { slide: 700 }); break;
        case 'expPopupCall': noise(B, t, 0.3, 0.05, { freq: 800, freqEnd: 200 }); break;
        case 'expPopupDown':
          tone(B, 'sine', 70, t, 1.8, 0.1, { slide: 30 }); noise(B, t, 1.2, 0.08, { freq: 1600, freqEnd: 90 });
          for (let i = 0; i < 8; i++) noise(B, t + 0.6 + i * 0.07, 0.1, 0.05, { type: 'bandpass', freq: rnd(1800, 3600) });
          tone(B, 'sine', 55, t + 1.9, 0.9, 0.1, { slide: 30 }); noise(B, t + 1.9, 0.5, 0.09, { freq: 700, freqEnd: 80 });
          break;
        case 'expBossBreak': tone(B, 'sawtooth', 180, t, 0.6, 0.05, { slide: 60, lp: 900 }); noise(B, t, 0.5, 0.07, { freq: 2000, freqEnd: 200 }); break;
        case 'expBossPhase': tone(B, 'triangle', 392, t, 0.2, 0.04); tone(B, 'triangle', 523, t + 0.12, 0.3, 0.04); break;
        default: break;
      }
    },
    loops() {},
    // a quiet music layer: a plucked paper-harp figure on the off beats
    music: { step(dest, ch, i, bar, t) { if (i % 4 === 2) tone(dest, 'triangle', mtof(ch.root + 24 + (i % 8 === 2 ? 7 : 12)), t, 0.12, 0.025); } },
    bossLoops() {},
    // the boss arrangement: a press-thump on the beat, a ratchet on the off beat, a low drone
    bossStep(dest, ch, i, bar, t) {
      if (i % 4 === 0) { tone(dest, 'sine', mtof(ch.root - 12), t, 0.3, 0.07, { slide: mtof(ch.root - 24) }); noise(dest, t, 0.08, 0.03, { freq: 400 }); }
      if (i % 4 === 2) tone(dest, 'square', mtof(ch.root + 24), t, 0.03, 0.02, { lp: 2000 });
      if (i % 16 === 0) tone(dest, 'sawtooth', mtof(ch.root - 12), t, 1.6, 0.025, { lp: 500, attack: 0.2 });
    }
  });
})();
