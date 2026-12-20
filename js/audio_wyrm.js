(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // music: a low stalking bass ostinato with woodblock-like ticks under the built-in progression
  A.wyrmStep = function (dest, ch, i, t) {
    const S = K.STEP, r = ch.root;
    const bass = { 0: [r, 3], 3: [r, 2], 6: [r + 3, 2], 8: [r, 3], 11: [r - 2, 2], 14: [r + 7, 2] }[i];
    if (bass) {
      tone(dest, 'triangle', mtof(bass[0]), t, S * bass[1] * 0.9, 0.5, { lp: 520 });
      tone(dest, 'sine', mtof(bass[0] - 12), t, S * bass[1], 0.42);
    }
    if (i === 2 || i === 5 || i === 10 || i === 13) {
      tone(dest, 'sine', 1180 + (i % 3) * 140, t, 0.045, 0.2, { slide: 760 });
      noise(dest, t, 0.03, 0.24, { type: 'bandpass', freq: 1900 });
    } else if (i === 7 || i === 15) {
      tone(dest, 'sine', 900, t, 0.04, 0.1, { slide: 600 });
    }
    if (i === 0 && ch.root) tone(dest, 'sawtooth', mtof(r - 12) * 1.01, t, S * 14, 0.05, { attack: 0.6, lp: 240 });
  };

  // held loops: underground rumble, pool sizzle, sinkhole swirl
  const L = { ready: false, last: 0, wd: null };
  function ensureLoop() {
    if (L.ready) return true;
    const ctx = K.ctx;
    if (!ctx || !K.sfxBus) return false;
    try {
      const noiseSrc = (type, f, q) => {
        const src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
        src.buffer = K.noiseBuf; src.loop = true; fl.type = type; fl.frequency.value = f; if (q) fl.Q.value = q; g.gain.value = 0;
        src.connect(fl); fl.connect(g); g.connect(K.sfxBus); src.start();
        return { g, fl };
      };
      const osc = (type, f, vol) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
        o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = 900; g.gain.value = 0;
        o.connect(fl); fl.connect(g); g.connect(K.sfxBus); o.start();
        return { o, g, fl, vol };
      };
      L.rumble = noiseSrc('lowpass', 150); L.grit = noiseSrc('bandpass', 700, 1.2);
      L.sub = osc('sine', 46, 0.5); L.sub2 = osc('triangle', 69, 0.2);
      L.siz = noiseSrc('highpass', 3600); L.sizLow = noiseSrc('bandpass', 1500, 2);
      L.sw1 = osc('sawtooth', 200, 0.1); L.sw2 = osc('sine', 300, 0.12); L.swN = noiseSrc('bandpass', 600, 3);
      L.wd = setInterval(() => { if (L.ready && K.now() - L.last > 0.25) apply(0, 0, 0); }, 120);
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }

  function apply(bur, pool, hole) {
    const t = K.now(), tc = 0.05, w = Math.sin(t * 7);
    L.rumble.g.gain.setTargetAtTime(bur * 0.55, t, tc); L.rumble.fl.frequency.setTargetAtTime(130 + 50 * w, t, tc);
    L.grit.g.gain.setTargetAtTime(bur * 0.14, t, tc); L.grit.fl.frequency.setTargetAtTime(500 + 300 * Math.sin(t * 3.1), t, tc);
    L.sub.g.gain.setTargetAtTime(bur * L.sub.vol, t, tc); L.sub.o.frequency.setTargetAtTime(44 + 5 * w, t, tc);
    L.sub2.g.gain.setTargetAtTime(bur * L.sub2.vol, t, tc); L.sub2.o.frequency.setTargetAtTime(66 + 6 * Math.sin(t * 5.3), t, tc);
    const crack = Math.random() < 0.35 ? 1 : 0.35;
    L.siz.g.gain.setTargetAtTime(pool * 0.07 * crack, t, 0.012); L.sizLow.g.gain.setTargetAtTime(pool * 0.09 * (Math.random() < 0.25 ? 1.6 : 0.6), t, 0.02);
    L.sizLow.fl.frequency.setTargetAtTime(1100 + Math.random() * 900, t, 0.02);
    const sp = 170 + 110 * (0.5 + 0.5 * Math.sin(t * 2.4));
    L.sw1.g.gain.setTargetAtTime(hole * L.sw1.vol, t, tc); L.sw1.o.frequency.setTargetAtTime(sp, t, 0.03); L.sw1.fl.frequency.setTargetAtTime(500 + 400 * Math.sin(t * 4.1), t, 0.03);
    L.sw2.g.gain.setTargetAtTime(hole * L.sw2.vol, t, tc); L.sw2.o.frequency.setTargetAtTime(sp * 1.51 + 14 * Math.sin(t * 9), t, 0.03);
    L.swN.g.gain.setTargetAtTime(hole * 0.3, t, tc); L.swN.fl.frequency.setTargetAtTime(400 + 700 * (0.5 + 0.5 * Math.sin(t * 2.4 + 1)), t, 0.04);
  }

  // all in 0..1; called every tick while a mission runs. Falls silent by itself when the calls stop.
  A.wyrmLoop = function (bur, pool, hole) {
    if (!ensureLoop()) return;
    L.last = K.now();
    apply(bur, pool, hole);
  };

  function rattle(B, t, n, f0, f1, gap, vol) {
    for (let i = 0; i < n; i++) {
      const k = i / Math.max(1, n - 1), tt = t + i * gap * (1 - 0.35 * k) + rnd(0, 0.008);
      noise(B, tt, 0.035, vol * (0.7 + 0.3 * Math.random()), { type: 'highpass', freq: rnd(2800, 5200) });
      tone(B, 'square', f0 + (f1 - f0) * k + rnd(-40, 40), tt, 0.04, vol * 0.35, { lp: 3200, slide: (f0 + (f1 - f0) * k) * 0.7 });
    }
  }

  A.wyrmSfx = function (name, o) {
    o = o || {};
    const t = K.now() + 0.005, B = K.sfxBus;
    switch (name) {
      case 'wyrmXf':
        if (o.dir < 0) {
          rattle(B, t, 8, 600, 2400, 0.035, 0.3);
          noise(B, t, 0.35, 0.3, { type: 'bandpass', freq: 400, freqEnd: 3200 });
          tone(B, 'sine', 120, t + 0.3, 0.25, 0.5, { slide: 48 });
          break;
        }
        rattle(B, t, 20, 2600, 380, 0.05, 0.32);
        noise(B, t, 0.8, 0.4, { type: 'bandpass', freq: 4200, freqEnd: 260, attack: 0.1 });
        tone(B, 'sawtooth', 520, t, 0.8, 0.12, { slide: 70, lp: 1800 });
        for (const [f, v] of [[55, 0.3], [82.4, 0.22], [110, 0.2], [116.5, 0.16]]) {
          tone(B, 'sawtooth', f, t + 0.78, 1.2, v, { lp: 520, attack: 0.05 });
          tone(B, 'sawtooth', f * 1.012, t + 0.78, 1.2, v * 0.8, { lp: 480, attack: 0.08 });
        }
        tone(B, 'sine', 41, t + 0.78, 1.3, 0.55);
        noise(B, t + 0.78, 0.6, 0.45, { freq: 1800, freqEnd: 120 });
        break;
      case 'wyrmMorph':
        rattle(B, t, 9, 2200, 500, 0.035, 0.28);
        noise(B, t, 0.35, 0.3, { type: 'bandpass', freq: 3000, freqEnd: 600 });
        tone(B, 'sawtooth', 240, t + 0.22, 0.4, 0.2, { slide: 70, lp: 900 });
        break;
      case 'wyrmRing':
        tone(B, 'sine', 80, t, 0.55, 0.7, { slide: 26 }); noise(B, t, 0.45, 0.5, { freq: 2400, freqEnd: 120 });
        for (let i = 0; i < 6; i++) noise(B, t + 0.05 + i * 0.03, 0.05, 0.3, { type: 'highpass', freq: 4500 });
        break;
      case 'wyrmCollapse':
        rattle(B, t, 12, 1800, 300, 0.04, 0.3);
        tone(B, 'sawtooth', 300, t, 0.7, 0.2, { slide: 45, lp: 900 }); tone(B, 'sine', 120, t, 0.5, 0.6, { slide: 34 });
        noise(B, t, 0.5, 0.5, { freq: 2000, freqEnd: 100 });
        break;
      case 'wyrmSeg':
        if (o.kind === 'lost') {
          noise(B, t, 0.1, 0.5, { type: 'bandpass', freq: 2600 }); tone(B, 'triangle', 700, t, 0.2, 0.3, { slide: 160 });
          tone(B, 'square', 1500, t, 0.05, 0.12, { lp: 3000 }); tone(B, 'sine', 100, t, 0.18, 0.45, { slide: 45 });
        } else { tone(B, 'sine', 600, t, 0.07, 0.18); tone(B, 'sine', 900, t + 0.06, 0.1, 0.18); noise(B, t, 0.04, 0.18, { type: 'highpass', freq: 5000 }); }
        break;
      case 'wyrmConstrict':
        noise(B, t, 0.28, 0.55, { type: 'bandpass', freq: 300, freqEnd: 5200, attack: 0.2 });
        tone(B, 'sawtooth', 200, t, 0.25, 0.14, { slide: 2000, attack: 0.15, lp: 3000 });
        tone(B, 'sine', 1800, t + 0.22, 0.12, 0.2, { slide: 300 });
        for (let i = 0; i < 14; i++) noise(B, t + 0.25 + i * 0.016 + rnd(0, 0.01), 0.035, rnd(0.25, 0.55), { type: 'bandpass', freq: rnd(1200, 5200), freqEnd: rnd(500, 1500) });
        noise(B, t + 0.25, 0.35, 0.45, { freq: 1800, freqEnd: 140 }); tone(B, 'sine', 95, t + 0.25, 0.4, 0.75, { slide: 34 });
        break;
      case 'wyrmDive':
        noise(B, t, 0.4, 0.45, { freq: 3200, freqEnd: 160 }); tone(B, 'sine', 320, t, 0.4, 0.4, { slide: 55 });
        for (let i = 0; i < 6; i++) noise(B, t + i * 0.03, 0.04, 0.3, { type: 'bandpass', freq: rnd(1500, 3500) });
        tone(B, 'sine', 90, t + 0.15, 0.35, 0.5, { slide: 32 });
        break;
      case 'wyrmErupt':
        noise(B, t, 0.65, 0.85, { freq: 2600, freqEnd: 110 }); tone(B, 'sine', 100, t, 0.55, 0.9, { slide: 26 }); tone(B, 'sine', 48, t + 0.02, 0.9, 0.6);
        for (let i = 0; i < 9; i++) noise(B, t + i * 0.022, 0.05, 0.4, { type: 'highpass', freq: rnd(3000, 6500) });
        tone(B, 'sawtooth', 150, t, 0.4, 0.25, { slide: 520, lp: 1400 }); tone(B, 'triangle', 1400, t + 0.05, 0.15, 0.2, { slide: 300 });
        break;
      case 'wyrmSpit':
        tone(B, 'sawtooth', 420, t, 0.18, 0.2, { slide: 1500, lp: 2800 }); noise(B, t, 0.16, 0.35, { type: 'bandpass', freq: 1200, freqEnd: 3400 });
        tone(B, 'sine', 160, t, 0.1, 0.3, { slide: 420 });
        break;
      case 'wyrmSpitLand':
        noise(B, t, 0.3, 0.6, { freq: 1900, freqEnd: 200 }); tone(B, 'sine', 170, t, 0.3, 0.55, { slide: 55 });
        for (let i = 0; i < 5; i++) noise(B, t + 0.05 + i * 0.04, 0.03, 0.3, { type: 'highpass', freq: rnd(4000, 7000) });
        break;
      case 'wyrmBurn': if (throttle('wburn', 60)) { noise(B, t, 0.25, 0.5, { type: 'highpass', freq: 2500, freqEnd: 800 }); tone(B, 'sine', 240, t, 0.2, 0.3, { slide: 80 }); } break;
      case 'wyrmBurnShell': if (throttle('wbs', 70)) { noise(B, t, 0.08, 0.3, { type: 'highpass', freq: 5000 }); tone(B, 'triangle', 1300, t, 0.07, 0.1, { slide: 500 }); } break;
      case 'wyrmWhip':
        noise(B, t, 0.04, 0.9, { type: 'highpass', freq: 5000 }); tone(B, 'square', 2600, t, 0.1, 0.25, { slide: 300, lp: 4500 });
        noise(B, t + 0.02, 0.34, 0.5, { type: 'bandpass', freq: 700, freqEnd: 2800, attack: 0.1 }); tone(B, 'sine', 140, t, 0.2, 0.4, { slide: 60 });
        tone(B, 'triangle', 400, t + 0.1, 0.25, 0.14, { slide: 1100 });
        break;
      case 'wyrmWhipHit': if (throttle('wwh', 50)) { noise(B, t, 0.08, 0.4, { type: 'bandpass', freq: 2400 }); tone(B, 'triangle', 900, t, 0.1, 0.2, { slide: 300 }); } break;
      case 'wyrmFling': if (throttle('wfl', 60)) { tone(B, 'sine', 300, t, 0.2, 0.2, { slide: 900 }); noise(B, t, 0.15, 0.25, { type: 'bandpass', freq: 1500, freqEnd: 3500 }); } break;
      case 'wyrmHole':
        tone(B, 'sine', 900, t, 0.8, 0.3, { slide: 90 }); tone(B, 'sine', 600, t + 0.05, 0.7, 0.2, { slide: 70 }); tone(B, 'sawtooth', 300, t, 0.6, 0.1, { slide: 55, lp: 800 });
        noise(B, t, 0.6, 0.35, { type: 'bandpass', freq: 2500, freqEnd: 250 });
        break;
      case 'wyrmHoleClose':
        tone(B, 'sine', 110, t, 0.45, 0.9, { slide: 30 }); noise(B, t, 0.3, 0.55, { freq: 900, freqEnd: 100 });
        noise(B, t + 0.03, 0.06, 0.5, { type: 'highpass', freq: 3500 }); tone(B, 'triangle', 500, t, 0.1, 0.2, { slide: 160 });
        break;
      case 'wyrmSwallow':
        if (o.small) { if (throttle('wsw', 40)) tone(B, 'sine', 480, t, 0.1, 0.18, { slide: 120 }); }
        else { tone(B, 'sine', 420, t, 0.25, 0.4, { slide: 60 }); noise(B, t, 0.2, 0.3, { freq: 1200, freqEnd: 150 }); tone(B, 'sine', 80, t + 0.1, 0.2, 0.4, { slide: 40 }); }
        break;
      case 'wyrmCrush':
        noise(B, t, 0.14, 0.6, { type: 'bandpass', freq: 1800, freqEnd: 600 }); tone(B, 'sine', 130, t, 0.2, 0.55, { slide: 45 });
        tone(B, 'triangle', 1100, t, 0.06, 0.2, { slide: 400 });
        break;
      case 'wyrmGrind': if (throttle('wgr', 90)) { noise(B, t, 0.16, 0.5, { type: 'bandpass', freq: 900 }); tone(B, 'sawtooth', 120, t, 0.14, 0.2, { slide: 70, lp: 600 }); } break;
      case 'wyrmDeny': tone(B, 'square', 196, t, 0.14, 0.2, { lp: 900 }); tone(B, 'square', 147, t + 0.17, 0.22, 0.2, { lp: 800, slide: 120 }); break;
      case 'wyrmFoldDone': tone(B, 'sine', 500, t, 0.06, 0.15); break;
      default: break;
    }
  };
})();
