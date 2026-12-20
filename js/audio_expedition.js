(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;

  // the expedition on screen: its mods' music layers and loops, and the boss whose arrangement plays (set every frame by the UI)
  const scene = { mods: [], boss: null }, gains = {};
  A.expScene = function (sim, on) {
    const ex = sim && sim.exp, M = RY.ExpMods, mods = ex ? ex.mods : [];
    for (const m of scene.mods) if (!mods.includes(m)) { const a = M.sound(m.id); if (a && a.loops) a.loops(null, null, false); }
    scene.mods = mods; scene.boss = ex && ex.boss && (ex.boss.mod || 'pulper') !== 'pulper' ? ex.boss.mod : null;
    for (const m of mods) { const a = M.sound(m.id); if (a && a.loops) a.loops(sim, ex[m.key], !!on); }
    const ba = scene.boss && M.sound(scene.boss);
    if (ba && ba.bossLoops) ba.bossLoops(sim, ex.boss, !!on);
  };
  function gainOf(id) {
    if (!gains[id]) { gains[id] = K.ctx.createGain(); gains[id].gain.value = 1; gains[id].connect(K.musicBus); }
    return gains[id];
  }
  A.expStep = function (ch, i, bar, t, mode) {
    for (const m of scene.mods) { const a = RY.ExpMods.sound(m.id); if (a && a.music) a.music.step(gainOf(m.id), ch, i, bar, t, mode); }
  };

  // music: the existing progression, played darker for the Pulper (drone, tritone stabs, a driving low pulse); a mod boss brings its own
  A.bossStep = function (dest, ch, i, bar, t) {
    const ba = scene.boss && RY.ExpMods.sound(scene.boss);
    if (ba) { if (ba.bossStep) ba.bossStep(dest, ch, i, bar, t); return; }
    const S = K.STEP, r = ch.root - 12;
    if (i === 0) {
      tone(dest, 'sawtooth', mtof(r), t, S * 15, 0.09, { lp: 380, attack: 0.3 });
      tone(dest, 'sawtooth', mtof(r) * 1.007, t, S * 15, 0.07, { lp: 320, attack: 0.4 });
    }
    if (i % 4 === 2) tone(dest, 'square', mtof(r + (bar % 2 ? 6 : 0)), t, S * 1.2, 0.1, { lp: 700 });
    if (i === 0 && bar % 4 === 0) tone(dest, 'sine', mtof(r - 12), t, S * 8, 0.35, { slide: mtof(r - 14) });
    if (i === 6 || i === 14) for (const n of [ch.stab[0], ch.stab[1] + 1, ch.stab[2] + 6]) tone(dest, 'sawtooth', mtof(n - 12), t, S * 1.1, 0.035, { lp: 1100 });
    if (i === 10 || (i === 15 && bar % 2)) noise(dest, t, 0.09, 0.28, { type: 'bandpass', freq: 520, freqEnd: 160 });
  };

  // held loops: Lance whine (nearest charging gate), boss drum suction, sliding-wall grind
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
      L.whine = mk('sawtooth', 200, 1500, 0.07);
      L.whine2 = mk('sine', 400, 5000, 0.05);
      L.hum = mk('sawtooth', 62, 500, 0.12);
      L.hum2 = mk('sawtooth', 62.8, 500, 0.1);
      L.suck = mk('triangle', 90, 700, 0.1);
      const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = K.noiseBuf; src.loop = true; fl.type = 'bandpass'; fl.frequency.value = 500; fl.Q.value = 1.4; g.gain.value = 0;
      src.connect(fl); fl.connect(g); g.connect(K.sfxBus); src.start();
      L.wind = { g, fl };
      const s2 = ctx.createBufferSource(), f2 = ctx.createBiquadFilter(), g2 = ctx.createGain();
      s2.buffer = K.noiseBuf; s2.loop = true; f2.type = 'lowpass'; f2.frequency.value = 260; g2.gain.value = 0;
      s2.connect(f2); f2.connect(g2); g2.connect(K.sfxBus); s2.start();
      L.grind = { g: g2, fl: f2 };
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }
  // charge: 0..1 of the most advanced Lance charge; beam: 0..1 beam on screen; suck: drum pull; grind: sliding walls moving
  A.expLoop = function (o) {
    if (!ensureLoop()) return;
    const t = K.now(), tc = 0.05, c = o.charge || 0, b = o.beam || 0, s = o.suck || 0, g = o.grind || 0;
    L.whine.g.gain.setTargetAtTime(c * L.whine.vol, t, tc);
    L.whine.o.frequency.setTargetAtTime(160 + c * c * 1900, t, tc);
    L.whine2.g.gain.setTargetAtTime(c * c * L.whine2.vol, t, tc);
    L.whine2.o.frequency.setTargetAtTime(320 + c * c * 3800, t, tc);
    const wob = 1 + Math.sin(t * 31) * 0.035;
    L.hum.g.gain.setTargetAtTime(b * L.hum.vol, t, tc); L.hum2.g.gain.setTargetAtTime(b * L.hum2.vol, t, tc);
    L.hum.o.frequency.setTargetAtTime(62 * wob, t, tc); L.hum2.o.frequency.setTargetAtTime(62.8 / wob, t, tc);
    L.suck.g.gain.setTargetAtTime(s * L.suck.vol, t, 0.2); L.suck.o.frequency.setTargetAtTime(70 + 60 * s + Math.sin(t * 3) * 14 * s, t, 0.2);
    L.wind.g.gain.setTargetAtTime(s * 0.3, t, 0.2); L.wind.fl.frequency.setTargetAtTime(380 + 500 * s + Math.sin(t * 2.3) * 160 * s, t, 0.2);
    L.grind.g.gain.setTargetAtTime(g * 0.4, t, 0.08); L.grind.fl.frequency.setTargetAtTime(180 + 120 * g, t, 0.08);
  };

  A.expSfx = function (name, o) {
    o = o || {};
    const t = K.now() + 0.005, B = K.sfxBus;
    switch (name) {
      case 'expGateCharge': tone(B, 'sine', 300, t, 0.5, 0.13, { slide: 900, attack: 0.2 }); break;
      case 'expGateFire':
        noise(B, t, 0.6, 0.55, { type: 'bandpass', freq: 3200, freqEnd: 500 });
        tone(B, 'sawtooth', 880, t, 0.5, 0.2, { slide: 70, lp: 3600 });
        tone(B, 'sine', 90, t, 0.55, 0.7, { slide: 32 });
        tone(B, 'square', 62, t + 0.02, 0.7, 0.14, { lp: 600 });
        break;
      case 'expGateTick': if (throttle('gtick', 150)) { tone(B, 'sine', 1400, t, 0.05, 0.1, { slide: 600 }); } break;
      case 'expBeamHit': noise(B, t, 0.3, 0.6, { freq: 4000, freqEnd: 300 }); tone(B, 'sawtooth', 500, t, 0.3, 0.3, { slide: 40, lp: 2400 }); break;
      case 'expBarrel':
        if (!throttle('barrel', 40)) return;
        noise(B, t, 0.5, 0.7, { freq: 1600, freqEnd: 120 }); tone(B, 'sine', 140, t, 0.45, 0.8, { slide: 36 }); tone(B, 'triangle', 320, t, 0.25, 0.3, { slide: 70 });
        break;
      case 'expBarrelLand': tone(B, 'sine', 110, t, 0.2, 0.55, { slide: 45 }); noise(B, t, 0.1, 0.35, { freq: 500 }); break;
      case 'expBarrelDrop': tone(B, 'sine', 1400, t, 0.7, 0.07, { slide: 260 }); break;
      case 'expGrind': if (throttle('grind', 120)) noise(B, t, 0.18, 0.25, { freq: 380, freqEnd: 200 }); break;
      case 'expPickup': {
        const base = { triple: 72, shield: 76, speed: 79, ric: 74 }[o.kind] || 72;
        for (let i = 0; i < 4; i++) tone(B, 'sine', mtof(base + [0, 4, 7, 12][i]), t + i * 0.06, 0.25, 0.2);
        tone(B, 'triangle', mtof(base - 12), t, 0.3, 0.2);
        break;
      }
      case 'expExpire': tone(B, 'triangle', 700, t, 0.2, 0.18, { slide: 260 }); break;
      case 'expShield': tone(B, 'sine', 1760, t, 0.5, 0.25, { slide: 1500 }); tone(B, 'sine', 2637, t, 0.35, 0.15); noise(B, t, 0.1, 0.35, { type: 'highpass', freq: 5000 }); break;
      case 'expGlint': tone(B, 'sine', 3200, t, 0.09, 0.07, { slide: 4800 }); break;
      case 'expSlide': noise(B, t, 0.55, 0.3, { type: 'bandpass', freq: 400, freqEnd: 1800 }); tone(B, 'triangle', 200, t, 0.5, 0.15, { slide: 340 }); break;
      case 'expShutter':
        for (let i = 0; i < 5; i++) noise(B, t + i * 0.06, 0.08, 0.25, { type: 'bandpass', freq: 2200 - i * 200 });
        tone(B, 'square', 220, t + 0.3, 0.1, 0.12, { lp: 900 }); tone(B, 'sine', mtof(79), t + 0.34, 0.3, 0.15);
        break;
      case 'expRoom': tone(B, 'sine', mtof(74), t, 0.2, 0.14); tone(B, 'sine', mtof(81), t + 0.1, 0.35, 0.14); break;
      case 'expFailed': for (const [d, m] of [[0, 62], [0.25, 58], [0.5, 55], [0.75, 50]]) tone(B, 'sawtooth', mtof(m), t + d, 0.5, 0.13, { lp: 1400 }); break;
      case 'expRetry': tone(B, 'triangle', 330, t, 0.12, 0.14, { slide: 520 }); break;
      case 'expVentOpen': noise(B, t, 0.35, 0.35, { type: 'bandpass', freq: 3000, freqEnd: 900 }); tone(B, 'square', 140, t + 0.18, 0.1, 0.18, { lp: 800 }); break;
      case 'expVentClose': tone(B, 'square', 120, t, 0.12, 0.25, { slide: 60, lp: 800 }); noise(B, t, 0.08, 0.3, { freq: 700 }); break;
      case 'expVentHit': case 'expBossHit': tone(B, 'square', 900, t, 0.12, 0.25, { slide: 300, lp: 3200 }); noise(B, t, 0.18, 0.55, { freq: 2600, freqEnd: 300 }); tone(B, 'sine', 120, t, 0.25, 0.6, { slide: 40 }); break;
      case 'expClang': case 'expVentDeflect':
        if (!throttle('clang', 60)) return;
        tone(B, 'square', 1250, t, 0.16, 0.18, { slide: 1180, lp: 4500 }); tone(B, 'square', 1870, t, 0.1, 0.12, { slide: 1700, lp: 5000 }); noise(B, t, 0.05, 0.3, { type: 'highpass', freq: 3500 });
        break;
      case 'expSpit': noise(B, t, 0.18, 0.4, { type: 'bandpass', freq: 600, freqEnd: 180 }); tone(B, 'sine', 240, t, 0.2, 0.3, { slide: 80 }); break;
      case 'expBossWake':
        tone(B, 'sawtooth', 40, t, 2.2, 0.25, { slide: 90, attack: 1.4, lp: 400 }); noise(B, t, 2.0, 0.35, { freq: 200, freqEnd: 900, attack: 1.5 });
        for (let i = 0; i < 5; i++) tone(B, 'square', 80 + i * 20, t + 0.3 + i * 0.28, 0.12, 0.14, { lp: 600 });
        break;
      case 'expBossBreak': case 'expBossPhase': {
        if (name === 'expBossBreak') { tone(B, 'sawtooth', 220, t, 0.8, 0.22, { slide: 55, lp: 1600 }); noise(B, t, 0.7, 0.5, { freq: 1800, freqEnd: 150 }); }
        const ba = scene.boss && RY.ExpMods.sound(scene.boss);
        if (ba && ba.sfx) ba.sfx(name, o);
        break;
      }
      case 'expBossCharge': tone(B, 'sawtooth', 70, t, 1.4, 0.2, { slide: 240, attack: 0.9, lp: 900 }); break;
      case 'expBossFire':
        noise(B, t, 0.7, 0.6, { type: 'bandpass', freq: 2600, freqEnd: 300 }); tone(B, 'sawtooth', 600, t, 0.6, 0.22, { slide: 50, lp: 3000 }); tone(B, 'sine', 70, t, 0.6, 0.8, { slide: 28 });
        break;
      case 'expPhase':
        for (let i = 0; i < 3; i++) tone(B, 'sawtooth', 320, t + i * 0.3, 0.26, 0.2, { slide: 190, lp: 1800 });
        tone(B, 'sine', 70, t, 1.0, 0.8, { slide: 28 }); noise(B, t, 0.9, 0.5, { freq: 800, freqEnd: 120 });
        break;
      case 'expRing': tone(B, 'sine', 300, t, 0.6, 0.18, { slide: 1200 }); noise(B, t, 0.4, 0.2, { type: 'bandpass', freq: 1500, freqEnd: 4000 }); break;
      case 'expRingHit': noise(B, t, 0.25, 0.5, { freq: 3000, freqEnd: 300 }); break;
      case 'expDrum': noise(B, t, 0.3, 0.7, { freq: 900, freqEnd: 100 }); tone(B, 'sawtooth', 180, t, 0.3, 0.3, { slide: 40 }); break;
      case 'expBossDying': tone(B, 'sawtooth', 120, t, 2.4, 0.3, { slide: 30, lp: 700 }); noise(B, t, 2.0, 0.4, { freq: 1600, freqEnd: 100 }); break;
      case 'expVentBlow': noise(B, t, 0.8, 0.8, { freq: 1800, freqEnd: 80 }); tone(B, 'sine', 120, t, 0.7, 0.9, { slide: 30 }); break;
      case 'expTear': noise(B, t, 0.9, 0.55, { type: 'bandpass', freq: 3200, freqEnd: 400 }); tone(B, 'sawtooth', 300, t, 0.8, 0.2, { slide: 60, lp: 1500 }); break;
      case 'expCollapse': noise(B, t, 2.0, 0.9, { freq: 900, freqEnd: 60 }); tone(B, 'sine', 80, t, 1.8, 1.0, { slide: 22 }); break;
      case 'expComplete': break;
      default: RY.ExpMods.sfx(name, o); break;
    }
  };
})();
