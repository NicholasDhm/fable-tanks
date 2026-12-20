(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof } = K;

  // Carbon Copy Annex, heard: paper punches and copier clacks, all synthesized and kept quiet (peaks around 0.05-0.1 per voice).
  const L = { g: null, ring: null };
  RY.ExpMods.audio('carbon', {
    sfx(name, o) {
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        // a shell through a hole: a soft punch and a short rising whistle
        case 'expCarbonShell': noise(B, t, 0.05, 0.05, { type: 'bandpass', freq: 2400 }); tone(B, 'sine', 520, t, 0.12, 0.04, { slide: 980 }); break;
        // a tank through a hole: a lower paper whoosh
        case 'expCarbonWarp': noise(B, t, 0.22, 0.07, { type: 'bandpass', freq: 900, freqEnd: 2600 }); tone(B, 'triangle', 180, t, 0.25, 0.06, { slide: 420 }); break;
        case 'expCarbonJam': tone(B, 'square', 110, t, 0.08, 0.05, { lp: 500 }); tone(B, 'square', 92, t + 0.09, 0.08, 0.05, { lp: 500 }); break;
        case 'expCarbonWarn': tone(B, 'triangle', 880, t, 0.06, 0.04); tone(B, 'triangle', 880, t + 0.16, 0.06, 0.04); break;
        // links change: two bell tones, the second one stepped
        case 'expCarbonSwap': case 'expCarbonLink': tone(B, 'sine', 660, t, 0.3, 0.06); tone(B, 'sine', 990, t + 0.08, 0.35, 0.05); break;
        // the Twin's copy: a copier clack and a muffled shot
        case 'expCarbonCopy': noise(B, t, 0.06, o.ghost ? 0.04 : 0.08, { type: 'bandpass', freq: 1500 }); tone(B, 'square', o.ghost ? 300 : 220, t + 0.01, 0.09, o.ghost ? 0.035 : 0.06, { slide: 120, lp: 1400 }); break;
        case 'expCarbonGlint': tone(B, 'sine', o.ret ? 1320 : 1760, t, 0.1, 0.05, { slide: o.ret ? 1100 : 2200 }); break;
        case 'expCarbonFan': noise(B, t, 0.12, 0.08, { type: 'bandpass', freq: 1100 }); tone(B, 'sawtooth', 160, t, 0.14, 0.05, { lp: 900, slide: 90 }); break;
        case 'expCarbonBlank': noise(B, t, 0.15, 0.05, { freq: 700, freqEnd: 200 }); break;
        case 'expCarbonDeflect': tone(B, 'triangle', 1240, t, 0.07, 0.04, { slide: 900 }); break;
        case 'expCarbonTradeWarn': tone(B, 'sine', 440, t, 0.5, 0.04, { slide: 660, attack: 0.2 }); break;
        case 'expCarbonTrade': noise(B, t, 0.3, 0.07, { type: 'bandpass', freq: 600, freqEnd: 2400 }); break;
        case 'expCarbonSplit': noise(B, t, 0.5, 0.08, { freq: 2000, freqEnd: 300 }); tone(B, 'sine', 330, t, 0.6, 0.06, { slide: 165 }); tone(B, 'sine', 495, t + 0.05, 0.6, 0.05, { slide: 247 }); break;
        case 'expCarbonSmear': noise(B, t, 0.6, 0.08, { freq: 1600, freqEnd: 120 }); break;
        // the stamp: a rising tone as the ring closes, then a thump
        case 'expCarbonRing': tone(B, 'triangle', 220, t, 1.3, 0.05, { slide: 880, attack: 0.3 }); break;
        case 'expCarbonTranspose': tone(B, 'sine', 90, t, 0.35, 0.1, { slide: 45 }); noise(B, t, 0.18, 0.08, { freq: 900 }); tone(B, 'triangle', 1320, t + 0.02, 0.2, 0.04, { slide: 660 }); break;
        case 'expCarbonStampHit': tone(B, 'sine', 90, t, 0.3, 0.09, { slide: 50 }); break;
        case 'expCarbonSeal': tone(B, 'triangle', 600, t, 0.12, 0.035, { slide: 400 }); break;
        case 'expCarbonDown':
          noise(B, t, 1.6, 0.1, { freq: 1800, freqEnd: 60 });
          tone(B, 'sine', 110, t, 1.4, 0.1, { slide: 30 });
          for (let i = 0; i < 4; i++) tone(B, 'sine', 880 / (i + 1), t + 0.15 * i, 0.4, 0.04);
          break;
        case 'expBossBreak': tone(B, 'sine', 70, t, 0.5, 0.1, { slide: 40 }); noise(B, t, 0.5, 0.08, { freq: 2200, freqEnd: 200 }); break;
        case 'expBossPhase': tone(B, 'sine', 523, t, 0.3, 0.05); tone(B, 'sine', 784, t + 0.1, 0.4, 0.05); break;
        default: break;
      }
    },
    // a faint held hum while any pair is about to trade partners
    loops(sim, st, on) {
      if (!K.ctx || !K.sfxBus) return;
      if (!L.g) {
        const o = K.ctx.createOscillator(); L.g = K.ctx.createGain(); o.type = 'sine'; o.frequency.value = 330; L.g.gain.value = 0;
        o.connect(L.g); L.g.connect(K.sfxBus); o.start();
      }
      const warn = on && st && st.swap && st.toSwap <= RY.Carbon.CP.warn;
      L.g.gain.setTargetAtTime(warn ? 0.025 : 0, K.now(), 0.08);
    },
    // a typewriter's light ticks between the beats
    music: { step(dest, ch, i, bar, t) {
      if (i % 4 === 3) noise(dest, t, 0.025, 0.03, { type: 'bandpass', freq: 3200 });
      if (i === 14 && bar % 2) tone(dest, 'triangle', mtof(ch.root + 31), t, 0.12, 0.025);
    } },
    bossLoops() {},
    // the boss arrangement: a mirrored bass (each phrase answered a fifth below) and copier rhythm
    bossStep(dest, ch, i, bar, t) {
      const S = K.STEP, r = ch.root - 12;
      if (i === 0) tone(dest, 'sawtooth', mtof(r), t, S * 7, 0.06, { lp: 420, attack: 0.1 });
      if (i === 8) tone(dest, 'sawtooth', mtof(r - 5), t, S * 7, 0.06, { lp: 420, attack: 0.1 });
      if (i % 4 === 2) tone(dest, 'square', mtof(r + 12), t, S * 0.8, 0.045, { lp: 900 });
      if (i % 2 === 1) noise(dest, t, 0.04, 0.05, { type: 'bandpass', freq: 1800 });
      if (i === 4 || i === 12) for (const n of [ch.stab[0], ch.stab[2]]) tone(dest, 'triangle', mtof(n), t, S * 1.5, 0.03);
    }
  });
})();
