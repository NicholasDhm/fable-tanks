(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof } = K;

  // Audio half of the reference mod: one-shot sounds for its events, a held loop, a music layer and the boss's arrangement.
  const L = { g: null };
  RY.ExpMods.audio('ref', {
    sfx(name, o) {
      const t = K.now() + 0.005, B = K.sfxBus;
      if (name === 'expRefPop') { tone(B, 'square', o.up ? 120 : 90, t, 0.18, 0.25, { slide: o.up ? 220 : 50, lp: 900 }); noise(B, t, 0.12, 0.3, { freq: 600 }); }
      else if (name === 'expRefPulse') tone(B, 'sine', 300, t, 0.5, 0.4, { slide: 60 });
      else if (name === 'expRefEye') tone(B, 'triangle', 660, t, 0.12, 0.15);
      else if (name === 'expRefDown') noise(B, t, 1.2, 0.8, { freq: 1200, freqEnd: 80 });
    },
    // st is null when the scene leaves the expedition: silence the loop
    loops(sim, st, on) {
      if (!K.ctx || !K.sfxBus) return;
      if (!L.g) {
        const o = K.ctx.createOscillator(); L.g = K.ctx.createGain(); o.type = 'sine'; o.frequency.value = 55; L.g.gain.value = 0;
        o.connect(L.g); L.g.connect(K.sfxBus); o.start();
      }
      L.g.gain.setTargetAtTime(on && st && st.up ? 0.05 : 0, K.now(), 0.1);
    },
    // a music layer under the main progression: dest is this mod's own gain on the music bus
    music: { step(dest, ch, i, bar, t) { if (i % 8 === 4) tone(dest, 'triangle', mtof(ch.root + 24), t, 0.08, 0.04); } },
    bossLoops() {},
    bossStep(dest, ch, i, bar, t) { if (i % 4 === 0) tone(dest, 'sawtooth', mtof(ch.root - 12), t, 0.2, 0.08, { lp: 500 }); }
  });
})();
