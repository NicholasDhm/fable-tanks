(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof, throttle } = K;

  // Bellows Ridge: the bellows' breath and creak before a gust, the whoosh of the gust, a whistle for a fall, the Gale Baron's guns,
  // ratchet and rigging. A held wind bed follows the wind at the listener. Volumes are kept low (peaks about 0.05 to 0.1 per voice).
  const L = { g: null, fl: null, g2: null };
  RY.ExpMods.audio('bellows', {
    sfx(name, o) {
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        case 'expBellowsWarn':
          // an inhale through leather: a slow rising band of noise and a wooden creak
          noise(B, t, 1.4, 0.045, { type: 'bandpass', freq: 260, freqEnd: 1100, attack: 0.9 });
          tone(B, 'triangle', 92, t + 0.05, 0.5, 0.04, { slide: 120, lp: 600 });
          tone(B, 'triangle', 104, t + 0.7, 0.45, 0.035, { slide: 136, lp: 600 });
          break;
        case 'expBellowsGust':
          noise(B, t, 1.3, 0.08, { type: 'lowpass', freq: 1600, freqEnd: 380, attack: 0.08 });
          tone(B, 'sine', 70, t, 0.35, 0.07, { slide: 46 });
          break;
        case 'expBellowsFall':
          tone(B, 'sine', 900, t, 0.9, 0.05, { slide: 140 });
          noise(B, t + 0.75, 0.3, 0.05, { freq: 500, freqEnd: 120 });
          break;
        case 'expBellowsMine': if (throttle('bwMine', 120)) tone(B, 'triangle', 700, t, 0.2, 0.04, { slide: 200 }); break;
        case 'expBellowsKite': if (throttle('bwKite', 50)) { noise(B, t, 0.08, 0.07, { type: 'bandpass', freq: 2200 }); tone(B, 'triangle', 520, t, 0.12, 0.05, { slide: 380 }); } break;
        case 'expBellowsPorts': for (let i = 0; i < 3; i++) tone(B, 'square', 210 + i * 30, t + i * 0.08, 0.04, 0.035, { lp: 1400 }); break;
        case 'expBellowsBroadside':
          for (let i = 0; i < 3; i++) { noise(B, t + i * 0.06, 0.28, 0.09, { freq: 900, freqEnd: 140 }); tone(B, 'sine', 120 - i * 10, t + i * 0.06, 0.25, 0.08, { slide: 50 }); }
          break;
        case 'expBellowsGlint': tone(B, 'triangle', 1500, t, 0.06, 0.035); break;
        case 'expBellowsLuff':
          for (let i = 0; i < 5; i++) noise(B, t + i * 0.09, 0.07, 0.05, { type: 'bandpass', freq: 900 + i * 60 });
          break;
        case 'expBellowsSnap': tone(B, 'triangle', 640, t, 0.4, 0.08, { slide: 150 }); noise(B, t, 0.15, 0.06, { type: 'highpass', freq: 2000 }); break;
        case 'expBellowsKiteUp': for (let i = 0; i < 6; i++) noise(B, t + i * 0.05, 0.05, 0.04, { type: 'bandpass', freq: 1200 + i * 200 }); break;
        case 'expBellowsAnchor':
          for (let i = 0; i < 6; i++) tone(B, 'square', 300 + (i % 2) * 90, t + i * 0.05, 0.03, 0.03, { lp: 2000 });
          tone(B, 'sine', 80, t + 0.32, 0.5, 0.1, { slide: 40 });
          break;
        case 'expBellowsCrank': for (let i = 0; i < 8; i++) tone(B, 'square', 520, t + i * 0.06, 0.02, 0.03, { lp: 2400 }); break;
        case 'expBellowsMortar': for (let i = 0; i < (o.n || 2); i++) tone(B, 'sine', 90, t + i * 0.09, 0.2, 0.08, { slide: 55 }); break;
        case 'expBellowsTear': noise(B, t, 1.0, 0.09, { type: 'bandpass', freq: 3000, freqEnd: 600 }); break;
        case 'expBellowsCapsize':
          tone(B, 'sawtooth', 70, t, 1.4, 0.06, { slide: 38, lp: 400, attack: 0.2 });
          noise(B, t + 0.2, 1.4, 0.07, { freq: 700, freqEnd: 90 });
          break;
        case 'expBellowsDown': tone(B, 'sine', 60, t, 1.4, 0.1, { slide: 30 }); noise(B, t, 1.6, 0.08, { freq: 1100, freqEnd: 70 }); break;
        case 'expBellowsBlown': if (throttle('bwBlown', 80)) noise(B, t, 0.5, 0.05, { type: 'bandpass', freq: 600, freqEnd: 1600 }); break;
        case 'expBellowsEscort': if (throttle('bwEsc', 80)) tone(B, 'triangle', 300, t, 0.25, 0.04, { slide: 420 }); break;
        case 'expBellowsJam': for (let i = 0; i < 4; i++) tone(B, 'square', 240 - i * 30, t + i * 0.05, 0.05, 0.04, { lp: 1600 }); noise(B, t, 0.25, 0.05, { type: 'bandpass', freq: 1800 }); break;
        case 'expBellowsClang': if (throttle('bwClang', 60)) tone(B, 'triangle', 1100, t, 0.12, 0.05, { slide: 800 }); break;
        case 'expBossBreak':
          noise(B, t, 1.2, 0.08, { type: 'lowpass', freq: 2400, freqEnd: 200 });
          for (const n of [55, 62, 67]) tone(B, 'triangle', mtof(n), t + 0.1, 0.9, 0.05, { lp: 1600 });
          break;
        case 'expBossPhase': for (const [i, n] of [[0, 60], [1, 64], [2, 67], [3, 72]]) tone(B, 'triangle', mtof(n), t + i * 0.09, 0.3, 0.05); break;
        default: break;
      }
    },
    // a held wind bed, strongest when the wind is on the listener
    loops(sim, st, on) {
      if (!K.ctx || !K.sfxBus) return;
      if (!L.g) {
        try {
          const ctx = K.ctx, src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
          src.buffer = K.noiseBuf; src.loop = true; fl.type = 'bandpass'; fl.frequency.value = 500; fl.Q.value = 0.9; g.gain.value = 0;
          src.connect(fl); fl.connect(g); g.connect(K.sfxBus); src.start();
          const o = ctx.createOscillator(), g2 = ctx.createGain(); o.type = 'sine'; o.frequency.value = 48; g2.gain.value = 0; o.connect(g2); g2.connect(K.sfxBus); o.start();
          Object.assign(L, { g, fl, g2 });
        } catch (e) { return; }
      }
      let k = 0, storm = 0;
      if (on && st && sim && sim.player) {
        const w = RY.Bellows.windAt(sim, st, sim.player.x, sim.player.y, { x: 0, y: 0 });
        k = Math.min(1, Math.hypot(w.x, w.y) * 0.7 + (st.act.length ? 0.3 : 0));
        storm = st.storm ? 1 : 0;
      }
      const t = K.now();
      L.g.gain.setTargetAtTime(0.05 * k, t, 0.25);
      if (L.fl && L.fl.frequency) L.fl.frequency.setTargetAtTime(380 + 700 * k, t, 0.4);
      L.g2.gain.setTargetAtTime(0.04 * storm, t, 0.5);
    },
    // a light airy whistle over the progression, more of it while the wind blows
    music: {
      step(dest, ch, i, bar, t) {
        if (i === 6 || (i === 14 && bar % 2)) tone(dest, 'triangle', mtof(ch.stab[(bar + i) % 3] + 12), t, 0.35, 0.022, { attack: 0.05 });
        if (i === 0 && bar % 4 === 2) tone(dest, 'sine', mtof(ch.root + 24), t, 0.9, 0.018, { attack: 0.2 });
      }
    },
    bossLoops() {},
    // the Baron's arrangement: a rolling shanty bass, squeezebox chords and a deck drum
    bossStep(dest, ch, i, bar, t) {
      const S = K.STEP, r = ch.root - 12;
      if (i % 4 === 0) tone(dest, 'sawtooth', mtof(r + (i === 8 ? 7 : 0)), t, S * 2.4, 0.07, { lp: 520 });
      if (i % 8 === 2 || i % 8 === 3) for (const n of ch.stab) tone(dest, 'square', mtof(n), t, S * 0.9, 0.018, { lp: 1300 });
      if (i === 4 || i === 12) noise(dest, t, 0.12, 0.08, { type: 'bandpass', freq: 220, freqEnd: 120 });
      if (i === 14 && bar % 2) noise(dest, t, 0.06, 0.05, { type: 'highpass', freq: 3000 });
      if (i === 0 && bar % 4 === 0) tone(dest, 'triangle', mtof(ch.stab[2] + 12), t, S * 6, 0.03, { attack: 0.1 });
    }
  });
})();
