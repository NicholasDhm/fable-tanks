(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof, throttle } = K;

  // Audio half of Tidewater Basin: creaking planks, splashes, the blades' whine (louder as the nearest one comes close),
  // lever clunks and the tide's wash. The Sailback's own voice (js/audio_sailback.js) plays through quieter buses here.
  const rnd = (a, b) => a + Math.random() * (b - a);
  const SB_SFX = 0.5, SB_MUSIC = 0.5;
  let ph = 1;
  const bus = { sfx: null, music: new Map() };
  function sbBus() {
    if (bus.sfx || !K.ctx || !K.sfxBus) return bus.sfx;
    try { bus.sfx = K.ctx.createGain(); bus.sfx.gain.value = SB_SFX; bus.sfx.connect(K.sfxBus); } catch (e) { bus.sfx = null; }
    return bus.sfx;
  }
  function musicBus(dest) {
    if (bus.music.has(dest)) return bus.music.get(dest);
    let g = null;
    try { g = K.ctx.createGain(); g.gain.value = SB_MUSIC; g.connect(dest); } catch (e) { g = dest; }
    bus.music.set(dest, g);
    return g;
  }
  const splash = (B, t, v) => { noise(B, t, 0.35, 0.08 * v, { type: 'bandpass', freq: 1400, freqEnd: 300 }); noise(B, t + 0.05, 0.5, 0.04 * v, { type: 'highpass', freq: 3000, freqEnd: 1200 }); tone(B, 'sine', 160, t, 0.25, 0.05 * v, { slide: 60 }); };

  // ---------- the saw whine: one held voice, pitch and level by the nearest moving blade ----------
  const L = { ready: false };
  function ensure() {
    if (L.ready) return true;
    const ctx = K.ctx;
    if (!ctx || !K.sfxBus) return false;
    try {
      const mk = (type, f, vol) => { const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; fl.type = 'bandpass'; fl.frequency.value = f * 2; fl.Q.value = 2; g.gain.value = 0; o.connect(fl); fl.connect(g); g.connect(K.sfxBus); o.start(); return { o, g, vol }; };
      L.a = mk('sawtooth', 620, 0.05); L.b = mk('square', 931, 0.02);
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }
  function whine(k, run) {
    if (!ensure()) return;
    const t = K.now(), tc = 0.08, f = 520 + 260 * k + (run ? 0 : -200);
    L.a.g.gain.setTargetAtTime(k * L.a.vol, t, tc); L.a.o.frequency.setTargetAtTime(f, t, tc);
    L.b.g.gain.setTargetAtTime(k * k * L.b.vol, t, tc); L.b.o.frequency.setTargetAtTime(f * 1.5, t, tc);
  }

  RY.ExpMods.audio('tidewater', {
    sfx(name, o) {
      o = o || {};
      if (name.startsWith('expTidewaterSb')) { A.sbSfx('sb' + name.slice(14), o, sbBus()); return; }
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        // a plank creaks as it gives
        case 'expTidewaterCrack': if (throttle('twCrack', 70)) { tone(B, 'sawtooth', rnd(150, 190), t, 0.45, 0.04, { slide: rnd(90, 120), lp: 900, attack: 0.05 }); noise(B, t + 0.3, 0.08, 0.05, { type: 'bandpass', freq: 1200 }); } break;
        case 'expTidewaterFall': if (throttle('twFall', 60)) { noise(B, t, 0.12, 0.06, { freq: 900, freqEnd: 200 }); splash(B, t + 0.1, 1); } break;
        case 'expTidewaterBreak': tone(B, 'sine', 70, t, 0.6, 0.1, { slide: 35 }); noise(B, t, 0.3, 0.08, { freq: 1200, freqEnd: 150 }); splash(B, t + 0.15, 1.4); break;
        case 'expTidewaterFill': if (throttle('twFill', 120)) noise(B, t, 0.4, 0.03, { type: 'bandpass', freq: 800, freqEnd: 1600 }); break;
        case 'expTidewaterDrop': tone(B, 'triangle', 480, t, 0.5, 0.06, { slide: 90 }); splash(B, t + 0.35, 1.2); break;
        case 'expTidewaterSplash': splash(B, t, 0.6); break;
        case 'expTidewaterCut': tone(B, 'sawtooth', 1400, t, 0.25, 0.07, { slide: 500, lp: 4000 }); noise(B, t, 0.2, 0.09, { type: 'highpass', freq: 2500 }); tone(B, 'sine', 110, t, 0.3, 0.08, { slide: 40 }); break;
        case 'expTidewaterSpark': if (throttle('twSpark', 40)) { tone(B, 'square', 2600, t, 0.05, 0.035, { slide: 1800, lp: 6000 }); noise(B, t, 0.04, 0.05, { type: 'highpass', freq: 5000 }); } break;
        case 'expTidewaterSwitch': tone(B, 'square', 320, t, 0.05, 0.06, { lp: 1500 }); tone(B, 'triangle', 640, t + 0.05, 0.12, 0.05); noise(B, t, 0.05, 0.05, { freq: 900 }); break;
        case 'expTidewaterDepart': if (throttle('twDepart', 200)) { tone(B, 'sine', 1180, t, 0.07, 0.035); tone(B, 'sine', 1180, t + 0.14, 0.07, 0.035); } break;
        case 'expTidewaterTide':
          // a long wash, rising as it comes in and falling as it goes out
          noise(B, t, 2.2, 0.08, { type: 'bandpass', freq: o.on ? 300 : 1400, freqEnd: o.on ? 1400 : 300, attack: 0.6 });
          tone(B, 'sine', o.on ? 55 : 82, t, 2.0, 0.07, { slide: o.on ? 82 : 55, attack: 0.5 });
          break;
        case 'expTidewaterSaws': for (let i = 0; i < 3; i++) tone(B, 'sawtooth', 220 + i * 160, t + i * 0.12, 0.3, 0.035, { slide: 520 + i * 160, lp: 3000 }); break;
        case 'expBossBreak': tone(B, 'sawtooth', 160, t, 0.7, 0.06, { slide: 50, lp: 900 }); splash(B, t + 0.1, 1.5); break;
        case 'expBossPhase': tone(B, 'triangle', 330, t, 0.25, 0.04); tone(B, 'triangle', 247, t + 0.15, 0.4, 0.04); break;
        default: break;
      }
    },
    loops(sim, st, on) {
      if (!on || !sim || !st || !st.sawOn || !st.saws.length) { if (L.ready) whine(0, false); return; }
      const p = sim.player;
      let best = 1e9, run = false;
      for (const w of st.saws) { const d = p ? Math.hypot(w.x - p.x, w.y - p.y) : 600; if (d < best) { best = d; run = w.waitT <= 0; } }
      whine(Math.max(0, Math.min(1, 1 - best / 420)) * (run ? 1 : 0.35), run);
    },
    // the basin's layer: a soft lapping figure on the off beats
    music: { step(dest, ch, i, bar, t) { if (i % 8 === 4) { tone(dest, 'sine', mtof(ch.root + 19), t, 0.3, 0.02, { attack: 0.04 }); noise(dest, t, 0.25, 0.008, { type: 'bandpass', freq: 600, freqEnd: 1200 }); } } },
    // the beam's charge and drone
    bossLoops(sim, b, on) {
      const sb = b && b.sb, A2 = sb && sb.atk;
      if (b) ph = b.phase || 1;
      if (!on || !sb) { A.sbLoop({ charge: 0, beam: 0 }); return; }
      const charge = sb.state === 'atk' && A2 && A2.k === 'beam' && !sb.beam ? Math.min(1, A2.t / RY.SB.BEAM.charge) : 0;
      A.sbLoop({ charge: charge * 0.5, beam: sb.beam ? 0.5 : 0 });
    },
    bossStep(dest, ch, i, bar, t) { A.sbStep(musicBus(dest), ch, i, bar, t, ph); }
  });
})();
