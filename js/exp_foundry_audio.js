(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof, throttle } = K;

  // Paperclip Foundry sound: coil hum, relay clicks, clinking clips. Conservative levels (about 0.05-0.1 per voice); unheard while built.
  const L = { hum: null, humG: null, crane: null, craneG: null };
  function loop(freq, type) {
    const o = K.ctx.createOscillator(), g = K.ctx.createGain(), f = K.ctx.createBiquadFilter();
    o.type = type; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.value = 520; g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(K.sfxBus); o.start();
    return { o, g };
  }
  const set = (g, v) => g.gain.setTargetAtTime(v, K.now(), 0.12);

  RY.ExpMods.audio('foundry', {
    sfx(name, o) {
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        case 'expFoundryPole':
          if (!throttle('fdPole', 90)) return;
          tone(B, 'square', o.pol > 0 ? 330 : o.pol < 0 ? 247 : 180, t, 0.07, 0.05, { lp: 2400 }); tone(B, 'square', o.pol > 0 ? 494 : 196, t + 0.06, 0.09, 0.05, { lp: 2400 });
          noise(B, t, 0.04, 0.06, { type: 'highpass', freq: 3000 });
          break;
        case 'expFoundryWarn':
          for (let i = 0; i < 3; i++) tone(B, 'triangle', 880, t + i * 0.16, 0.06, 0.05);
          break;
        case 'expFoundrySwitch':
          noise(B, t, 0.05, 0.1, { type: 'highpass', freq: 2500 }); tone(B, 'square', 140, t, 0.08, 0.07, { lp: 900 }); tone(B, 'triangle', o.sw > 0 ? 660 : 440, t + 0.05, 0.12, 0.06);
          break;
        case 'expFoundryCrush':
          noise(B, t, 0.5, 0.1, { freq: 1400, freqEnd: 120 }); tone(B, 'sawtooth', 110, t, 0.4, 0.08, { slide: 40, lp: 700 });
          for (let i = 0; i < 4; i++) tone(B, 'triangle', 1800 + i * 260, t + 0.05 + i * 0.05, 0.05, 0.03);
          break;
        case 'expFoundryCharge': tone(B, 'sawtooth', 60, t, 1.2, 0.07, { slide: 170, attack: 0.8, lp: 600 }); break;
        case 'expFoundryPull': tone(B, 'sawtooth', 55, t, 0.5, 0.09, { lp: 400 }); noise(B, t, 0.3, 0.06, { type: 'bandpass', freq: 300 }); break;
        case 'expFoundryHot': noise(B, t, 0.8, 0.08, { type: 'highpass', freq: 1800, freqEnd: 600 }); tone(B, 'sine', 900, t, 0.3, 0.04, { slide: 500 }); break;
        case 'expFoundryCool': noise(B, t, 0.3, 0.04, { type: 'highpass', freq: 2200 }); break;
        case 'expFoundryEat': if (throttle('fdEat', 70)) tone(B, 'sine', 420, t, 0.1, 0.05, { slide: 120 }); break;
        case 'expFoundryClang': if (throttle('fdClang', 60)) { tone(B, 'square', 1300, t, 0.12, 0.05, { slide: 1200, lp: 4200 }); tone(B, 'square', 1950, t, 0.08, 0.035, { lp: 5000 }); } break;
        case 'expFoundryCatch': if (throttle('fdCatch', 60)) tone(B, 'triangle', 700, t, 0.14, 0.04, { slide: 1100 }); break;
        case 'expFoundryFlip': for (let i = 0; i < 4; i++) tone(B, 'triangle', 520 + i * 130, t + i * 0.12, 0.1, 0.05); tone(B, 'sawtooth', 90, t, 1.0, 0.06, { slide: 200, lp: 700 }); break;
        case 'expFoundryFling': noise(B, t, 0.3, 0.08, { type: 'bandpass', freq: 1500, freqEnd: 500 }); break;
        case 'expFoundryThrowShell': if (throttle('fdThrow', 50)) tone(B, 'square', 600, t, 0.08, 0.04, { slide: 300, lp: 2000 }); break;
        case 'expFoundryClose': tone(B, 'square', 160, t, 0.12, 0.05, { lp: 800 }); break;
        case 'expFoundryRip': noise(B, t, 0.35, 0.09, { type: 'bandpass', freq: 700, freqEnd: 2200 }); tone(B, 'sawtooth', 90, t, 0.3, 0.06, { slide: 220, lp: 800 }); break;
        case 'expFoundryHurl': noise(B, t, 0.25, 0.06, { type: 'bandpass', freq: 900, freqEnd: 300 }); break;
        case 'expFoundryLand':
          noise(B, t, 0.45, 0.1, { freq: 1100, freqEnd: 90 }); tone(B, 'sine', 80, t, 0.4, 0.1, { slide: 35 });
          for (let i = 0; i < 3; i++) tone(B, 'triangle', 2100 + i * 300, t + 0.04 + i * 0.04, 0.04, 0.025);
          break;
        case 'expFoundryReload': tone(B, 'sine', 300, t, 0.6, 0.06, { slide: 900 }); noise(B, t, 0.5, 0.05, { type: 'highpass', freq: 1500 }); break;
        case 'expFoundryVent': noise(B, t, 1.4, 0.1, { type: 'highpass', freq: 900, freqEnd: 300 }); tone(B, 'sawtooth', 180, t, 1.0, 0.06, { slide: 60, lp: 900 }); break;
        case 'expFoundryArm': for (let i = 0; i < 3; i++) tone(B, 'square', 110 * (o.phase === 2 ? 1.5 : 1), t + i * 0.18, 0.14, 0.07, { lp: 900 }); break;
        case 'expFoundryCall': noise(B, t, 0.4, 0.06, { freq: 600, freqEnd: 200 }); break;
        case 'expFoundryDown': tone(B, 'sawtooth', 130, t, 1.8, 0.09, { slide: 30, lp: 800 }); noise(B, t, 1.2, 0.09, { freq: 1600, freqEnd: 100 }); break;
        case 'expFoundryDrop': noise(B, t, 0.9, 0.1, { freq: 900, freqEnd: 60 }); tone(B, 'sine', 70, t, 0.9, 0.1, { slide: 25 }); break;
        case 'expFoundryFold':
          for (let i = 0; i < 5; i++) tone(B, 'square', 240 - i * 25, t + i * 0.09, 0.1, 0.05, { lp: 1200 });
          if (o.last) noise(B, t, 1.2, 0.1, { freq: 800, freqEnd: 60 });
          break;
        case 'expBossBreak': tone(B, 'triangle', 330, t + 0.2, 0.5, 0.06, { slide: 165 }); break;
        case 'expBossPhase': tone(B, 'triangle', 196, t, 0.3, 0.06); tone(B, 'triangle', 294, t + 0.15, 0.4, 0.06); break;
        default: break;
      }
    },
    // a low coil hum while any plate in the room is live
    loops(sim, st, on) {
      if (!K.ctx || !K.sfxBus) return;
      if (!L.hum) { const q = loop(60, 'sawtooth'); L.hum = q.o; L.humG = q.g; }
      const live = on && st && st.pol && st.pol.some((p) => p !== 0);
      set(L.humG, live ? 0.025 : 0);
    },
    // a soft relay tick on the off-beats and a clink every other bar
    music: {
      step(dest, ch, i, bar, t) {
        if (i % 4 === 2) tone(dest, 'square', mtof(ch.root + 36), t, 0.03, 0.025, { lp: 3000 });
        if (i === 14 && bar % 2) tone(dest, 'triangle', mtof(ch.root + 31), t, 0.12, 0.03);
      }
    },
    // the crane's motor while it fights; a deeper drive when it pulls
    bossLoops(sim, b, on) {
      if (!K.ctx || !K.sfxBus) return;
      if (!L.crane) { const q = loop(45, 'square'); L.crane = q.o; L.craneG = q.g; }
      const live = on && b && b.state === 'fight';
      set(L.craneG, !live ? 0 : RY.Foundry.pulling(b) ? 0.06 : 0.02);
      L.crane.frequency.setTargetAtTime(RY.Foundry.pulling(b) ? 38 : 45, K.now(), 0.2);
    },
    bossStep(dest, ch, i, bar, t) {
      const S = K.STEP, r = ch.root - 12;
      if (i === 0) tone(dest, 'sawtooth', mtof(r), t, S * 14, 0.06, { lp: 420, attack: 0.25 });
      if (i % 4 === 0) tone(dest, 'square', mtof(r - 12), t, S * 0.8, 0.08, { lp: 500 });
      if (i % 8 === 6) tone(dest, 'square', mtof(r + 7), t, S * 0.5, 0.05, { lp: 1400 });
      if (i === 10 || i === 14) noise(dest, t, 0.06, 0.07, { type: 'highpass', freq: 3200 });
      if (i === 12 && bar % 2 === 0) for (const n of ch.stab) tone(dest, 'triangle', mtof(n), t, S * 1.4, 0.025);
    }
  });
})();
