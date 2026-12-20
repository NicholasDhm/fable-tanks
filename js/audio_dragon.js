(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // music: low war drums and a brassy riff in open fifths over the built-in progression
  function step(dest, ch, i, t) {
    const S = K.STEP, root = ch.stab[0];
    if (i % 8 === 0) {
      tone(dest, 'sine', mtof(root - 12), t, S * 2.4, 0.2, { slide: mtof(root - 12) * 0.55 });
      noise(dest, t, 0.09, 0.1, { freq: 500, freqEnd: 150 });
    }
    if (i % 8 === 6 || i === 11) tone(dest, 'sine', mtof(root - 5), t, S * 1.6, 0.14, { slide: mtof(root - 5) * 0.6 });
    if (i === 0 || i === 8) {
      for (const n of [root + 12, root + 19]) tone(dest, 'sawtooth', mtof(n), t, S * 7, 0.035, { attack: 0.05, lp: 1200 });
    }
    const riff = { 3: 0, 5: 7, 10: 5, 13: 3 };
    if (riff[i] !== undefined) {
      const n = root + 24 + riff[i];
      tone(dest, 'sawtooth', mtof(n), t, S * 1.6, 0.05, { attack: 0.02, lp: 1800 });
      tone(dest, 'sawtooth', mtof(n + 7), t, S * 1.6, 0.035, { attack: 0.02, lp: 1800 });
    }
  }

  const L = { ready: false };
  function ensureLoop() {
    if (L.ready) return true;
    const ctx = K.ctx;
    if (!ctx || !K.sfxBus) return false;
    try {
      const nz = (type, f, q, vol) => {
        const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = K.noiseBuf; src.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0;
        src.connect(fl); fl.connect(g); g.connect(K.sfxBus); src.start();
        return { g, fl, vol };
      };
      const osc = (type, f, lp, vol) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
        o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp; g.gain.value = 0;
        o.connect(fl); fl.connect(g); g.connect(K.sfxBus); o.start();
        return { o, g, vol };
      };
      L.crack = nz('highpass', 4200, 0.7, 0.16);
      L.roar = nz('bandpass', 650, 0.8, 0.5);
      L.growl1 = osc('sawtooth', 62, 500, 0.12); L.growl2 = osc('sawtooth', 63.4, 500, 0.1);
      const wing = nz('lowpass', 420, 0.5, 0.36), lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 3.4; lg.gain.value = 0; lfo.connect(lg); lg.connect(wing.g.gain); lfo.start();
      L.wing = wing; L.wingLfo = { o: lfo, g: lg };
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }

  // held loops: crackle of burning floor, breath roar, wing beat
  function loops(sim, p, on) {
    if (!ensureLoop()) return;
    const t = K.now(), tc = 0.05, live = on && p && p.alive;
    const breath = live && p.dgBrOn ? 1 : 0, fly = live && p.dgFl > 0 ? 1 : 0;
    const nf = on && sim && sim.dgFires ? sim.dgFires.length : 0, burn = Math.min(1, nf / 6);
    L.crack.g.gain.setTargetAtTime((burn * 0.6 + breath * 0.3) * L.crack.vol, t, tc);
    L.crack.fl.frequency.setTargetAtTime(3600 + Math.sin(t * 17) * 900, t, 0.02);
    L.roar.g.gain.setTargetAtTime(breath * L.roar.vol, t, tc);
    L.roar.fl.frequency.setTargetAtTime(520 + Math.sin(t * 9) * 160 + breath * 160, t, tc);
    const wob = 1 + Math.sin(t * 31) * 0.05;
    L.growl1.g.gain.setTargetAtTime(breath * L.growl1.vol, t, tc); L.growl2.g.gain.setTargetAtTime(breath * L.growl2.vol, t, tc);
    L.growl1.o.frequency.setTargetAtTime(62 * wob, t, tc); L.growl2.o.frequency.setTargetAtTime(63.4 / wob, t, tc);
    const fast = fly && p.dgFl === 2 ? 1 : 0;
    L.wing.g.gain.setTargetAtTime(fly * 0.06, t, tc);
    L.wingLfo.g.gain.setTargetAtTime(fly * L.wing.vol * 0.5, t, tc);
    L.wingLfo.o.frequency.setTargetAtTime(3.1 + fast * 0.5 + (p && p.dgFl ? Math.min(1, Math.hypot(p.vx || 0, p.vy || 0) / 3) * 0.6 : 0), t, 0.1);
  }

  function sfx(name, o) {
    o = o || {};
    const t = K.now() + 0.005, B = K.sfxBus;
    switch (name) {
      case 'dragonXf':
        if (o.dir < 0) {
          noise(B, t, 0.5, 0.4, { type: 'bandpass', freq: 3000, freqEnd: 200 });
          tone(B, 'triangle', 420, t, 0.4, 0.2, { slide: 90 }); tone(B, 'sine', 140, t + 0.15, 0.3, 0.35, { slide: 50 });
          for (let i = 0; i < 6; i++) noise(B, t + i * 0.06, 0.05, 0.25, { type: 'highpass', freq: 5000 });
          break;
        }
        for (let i = 0; i < 10; i++) noise(B, t + 0.05 + i * 0.07, 0.05, 0.3, { type: 'highpass', freq: rnd(3500, 7000) });
        noise(B, t, 1.0, 0.3, { type: 'bandpass', freq: 400, freqEnd: 2600, attack: 0.9 });
        tone(B, 'sine', 55, t, 1.0, 0.5, { slide: 38, attack: 0.5 });
        tone(B, 'sawtooth', 110, t + 0.3, 0.9, 0.12, { slide: 330, lp: 900, attack: 0.5 });
        break;
      case 'dragonFlame':
        noise(B, t, 1.7, 0.9, { freq: 900, freqEnd: 3200, attack: 0.15 });
        noise(B, t, 1.2, 0.5, { type: 'bandpass', freq: 1800, freqEnd: 500 });
        tone(B, 'sine', 80, t, 1.4, 0.8, { slide: 28 }); tone(B, 'sawtooth', 98, t, 1.4, 0.2, { slide: 70, lp: 700 }); tone(B, 'sawtooth', 147, t + 0.05, 1.3, 0.14, { slide: 98, lp: 900 });
        tone(B, 'triangle', 392, t + 0.1, 0.8, 0.1, { slide: 196, attack: 0.2 });
        break;
      case 'dragonRing':
        tone(B, 'sine', 95, t, 0.6, 0.7, { slide: 30 }); noise(B, t, 0.5, 0.6, { freq: 3500, freqEnd: 150 });
        tone(B, 'sawtooth', 660, t, 0.35, 0.14, { slide: 110, lp: 2200 });
        break;
      case 'dragonMorph':
        noise(B, t, 0.35, 0.35, { type: 'bandpass', freq: 2400, freqEnd: 600 });
        for (let i = 0; i < 4; i++) noise(B, t + i * 0.05, 0.04, 0.3, { type: 'highpass', freq: 5000 });
        tone(B, 'triangle', 300, t, 0.3, 0.2, { slide: 700 });
        break;
      case 'dragonFoldDone': tone(B, 'sine', 110, t, 0.2, 0.3, { slide: 55 }); noise(B, t, 0.15, 0.25, { freq: 1200, freqEnd: 200 }); break;
      case 'dragonCollapse':
        noise(B, t, 0.7, 0.55, { freq: 2600, freqEnd: 100 }); tone(B, 'sine', 130, t, 0.6, 0.7, { slide: 32 });
        tone(B, 'sawtooth', 330, t, 0.9, 0.18, { slide: 50, lp: 1400 });
        for (let i = 0; i < 12; i++) noise(B, t + i * 0.035 + rnd(0, 0.02), 0.05, 0.3, { type: 'highpass', freq: rnd(3000, 7000) });
        break;
      case 'dragonEmber':
        if (o.kind === 'lost') {
          tone(B, 'sawtooth', 520, t, 0.45, 0.22, { slide: 70, lp: 1800 }); tone(B, 'sine', 90, t, 0.3, 0.55, { slide: 35 });
          noise(B, t, 0.3, 0.45, { freq: 3000, freqEnd: 250 });
        } else {
          tone(B, 'triangle', 660, t, 0.18, 0.2, { slide: 990 }); tone(B, 'sine', 990, t + 0.09, 0.4, 0.18, { slide: 1320 });
          noise(B, t, 0.12, 0.15, { type: 'highpass', freq: 5000 });
        }
        break;
      case 'dragonShot':
        noise(B, t, 0.3, 0.55, { type: 'bandpass', freq: 1200, freqEnd: 3200, attack: 0.02 });
        tone(B, 'sawtooth', 300, t, 0.3, 0.22, { slide: 90, lp: 1600 }); tone(B, 'sine', 120, t, 0.2, 0.45, { slide: 50 });
        break;
      case 'dragonBurst':
        noise(B, t, 0.4, 0.6, { freq: 3000, freqEnd: 180 }); tone(B, 'sine', 100, t, 0.35, 0.65, { slide: 34 });
        for (let i = 0; i < 4; i++) noise(B, t + 0.03 + i * 0.03, 0.04, 0.3, { type: 'highpass', freq: rnd(4000, 7000) });
        break;
      case 'dragonBoom':
        if (throttle('dgboom', 80)) { noise(B, t, 0.35, 0.45, { freq: 2600, freqEnd: 150 }); tone(B, 'sine', 90, t, 0.3, 0.5, { slide: 32 }); }
        break;
      case 'dragonBurnHit':
        if (throttle('dgbh', 60)) { noise(B, t, 0.14, 0.35, { type: 'bandpass', freq: 3000, freqEnd: 900 }); tone(B, 'sine', 160, t, 0.12, 0.3, { slide: 70 }); }
        break;
      case 'dragonSizzle':
        if (throttle('dgsz', 90)) for (let i = 0; i < 4; i++) noise(B, t + i * 0.02 + rnd(0, 0.02), 0.04, 0.3, { type: 'highpass', freq: rnd(4500, 8000) });
        break;
      case 'dragonBurnOut': if (throttle('dgbo', 200)) noise(B, t, 0.3, 0.2, { type: 'bandpass', freq: 2500, freqEnd: 500 }); break;
      case 'dragonBreathStart':
        noise(B, t, 0.5, 0.65, { type: 'bandpass', freq: 500, freqEnd: 2600, attack: 0.06 });
        tone(B, 'sawtooth', 70, t, 0.6, 0.35, { slide: 140, lp: 700, attack: 0.1 }); tone(B, 'sine', 50, t, 0.5, 0.5, { slide: 40 });
        break;
      case 'dragonBreathEnd':
        noise(B, t, 0.5, 0.4, { freq: 2200, freqEnd: 120 }); tone(B, 'sawtooth', 120, t, 0.5, 0.15, { slide: 45, lp: 600 });
        break;
      case 'dragonEmpty':
      case 'dragonDeny':
        tone(B, 'square', 196, t, 0.12, 0.2, { lp: 900 }); tone(B, 'square', 139, t + 0.15, 0.2, 0.2, { lp: 800, slide: 110 });
        break;
      case 'dragonTakeoff':
        noise(B, t, 0.6, 0.65, { type: 'bandpass', freq: 300, freqEnd: 2400, attack: 0.1 });
        for (let i = 0; i < 3; i++) { tone(B, 'sine', 90, t + i * 0.13, 0.2, 0.4, { slide: 45 }); noise(B, t + i * 0.13, 0.14, 0.4, { freq: 900, freqEnd: 200 }); }
        tone(B, 'triangle', 220, t, 0.5, 0.12, { slide: 520, attack: 0.2 });
        break;
      case 'dragonLanding': noise(B, t, 0.3, 0.25, { type: 'bandpass', freq: 1800, freqEnd: 300 }); break;
      case 'dragonLand':
        tone(B, 'sine', 80, t, 0.55, 0.9, { slide: 26 }); noise(B, t, 0.45, 0.65, { freq: 1800, freqEnd: 100 });
        tone(B, 'triangle', 200, t, 0.2, 0.3, { slide: 60 }); noise(B, t + 0.04, 0.3, 0.25, { type: 'highpass', freq: 3000 });
        break;
      case 'dragonDrop':
        tone(B, 'sine', 1100, t, 0.4, 0.22, { slide: 220 }); noise(B, t, 0.4, 0.25, { type: 'bandpass', freq: 2400, freqEnd: 500 });
        break;
      case 'dragonDropHit':
        noise(B, t, 0.7, 0.8, { freq: 3500, freqEnd: 120 }); tone(B, 'sine', 85, t, 0.6, 0.9, { slide: 26 });
        tone(B, 'sawtooth', 220, t, 0.45, 0.2, { slide: 50, lp: 1200 });
        for (let i = 0; i < 6; i++) noise(B, t + 0.05 + i * 0.04, 0.05, 0.3, { type: 'highpass', freq: rnd(3500, 7500) });
        break;
      case 'dragonGuard':
        if (o.on) { tone(B, 'triangle', 180, t, 0.18, 0.5, { slide: 70 }); noise(B, t, 0.14, 0.55, { type: 'bandpass', freq: 1800, freqEnd: 600 }); tone(B, 'sine', 1400, t + 0.02, 0.2, 0.1, { slide: 900 }); }
        else { tone(B, 'triangle', 300, t, 0.15, 0.2, { slide: 140 }); noise(B, t, 0.1, 0.25, { type: 'bandpass', freq: 1200, freqEnd: 400 }); }
        break;
      case 'dragonDeflect':
        if (throttle('dgdef', 50)) { tone(B, 'triangle', 900, t, 0.1, 0.35, { slide: 500 }); tone(B, 'sine', 2800, t, 0.18, 0.2, { slide: 2200 }); noise(B, t, 0.06, 0.4, { type: 'highpass', freq: 4000 }); }
        break;
      default: break;
    }
  }

  RY.AudioDragon = { music: { tail: 3, tc: 0.5, step }, sfx, loops, hitStop: { dragonFlame: 3, dragonLand: 2 } };
})();
