(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;

  // ---------- music: a slow, heavy layer in the base key and tempo (drone, stomp pulse, a low bone-flute figure) ----------
  const prevBoss = A.bossStep;
  A.sbMusic = false; A.sbPhase = 1;
  function step(dest, ch, i, bar, t) {
    const S = K.STEP, r = ch.root - 12, ph = A.sbPhase || 1;
    if (i === 0) {
      tone(dest, 'sine', mtof(r), t, S * 15, 0.3, { attack: 0.35 });
      tone(dest, 'triangle', mtof(r + 12) * 1.004, t, S * 15, 0.1, { attack: 0.5, lp: 600 });
    }
    // the stomp: one thump per half bar, a second answering thump in later phases
    if (i === 0 || i === 8) tone(dest, 'sine', 96, t, 0.34, 0.75, { slide: 34 });
    if (ph >= 2 && (i === 4 || i === 12)) tone(dest, 'sine', 80, t, 0.26, 0.38, { slide: 32 });
    if (ph >= 3 && i % 4 === 2) noise(dest, t, 0.07, 0.16, { type: 'bandpass', freq: 380, freqEnd: 140 });
    // bone flute: root, fifth, minor third drifting every second bar
    if (bar % 2 === 0 && (i === 6 || i === 14)) {
      const n = r + 24 + (i === 6 ? 7 : bar % 4 === 0 ? 3 : 5);
      tone(dest, 'sine', mtof(n), t, S * 5, 0.1, { attack: 0.06 }); tone(dest, 'triangle', mtof(n + 12), t, S * 3, 0.025, { attack: 0.04, lp: 1400 });
    }
    if (i === 0 && bar % 4 === 3) tone(dest, 'sine', mtof(r - 12), t, S * 12, 0.34, { slide: mtof(r - 13), attack: 0.4 });
  }
  A.bossStep = function (dest, ch, i, bar, t) { if (A.sbMusic) step(dest, ch, i, bar, t); else if (prevBoss) prevBoss(dest, ch, i, bar, t); };

  // ---------- held loops: the beam's rising charge and its steady drone ----------
  const L = { ready: false };
  function ensure() {
    if (L.ready) return true;
    const ctx = K.ctx;
    if (!ctx || !K.sfxBus) return false;
    try {
      const mk = (type, f, lp, vol) => { const o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter(); o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp; g.gain.value = 0; o.connect(fl); fl.connect(g); g.connect(K.sfxBus); o.start(); return { o, g, vol }; };
      L.rise = mk('sine', 120, 2400, 0.16); L.rise2 = mk('triangle', 240, 1800, 0.08);
      L.drone = [[1, 'sine', 0.2], [2, 'triangle', 0.1], [3, 'sine', 0.07], [1.006, 'triangle', 0.09]].map(([m, ty, v]) => Object.assign(mk(ty, 73.4 * m, 1500, v), { m }));
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }
  // charge 0..1: rising whine; beam 0..1: sustained drone
  A.sbLoop = function (o) {
    if (!ensure()) return;
    const t = K.now(), c = o.charge || 0, b = o.beam || 0, tc = 0.06;
    L.rise.g.gain.setTargetAtTime(c * L.rise.vol, t, tc); L.rise.o.frequency.setTargetAtTime(110 + c * c * 900, t, tc);
    L.rise2.g.gain.setTargetAtTime(c * c * L.rise2.vol, t, tc); L.rise2.o.frequency.setTargetAtTime(220 + c * c * 1500, t, tc);
    const wob = 1 + Math.sin(t * 9) * 0.01;
    for (const d of L.drone) { d.g.gain.setTargetAtTime(b * d.vol, t, tc); d.o.frequency.setTargetAtTime(73.4 * d.m * wob, t, tc); }
  };

  // ---------- one-shots ----------
  A.sbSfx = function (name, o) {
    o = o || {};
    const t = K.now() + 0.005, B = K.sfxBus;
    if (!B) return;
    switch (name) {
      case 'sbFoot':
        if (!throttle('sbFoot', 120)) return;
        tone(B, 'sine', 70, t, 0.55, 1.0, { slide: 24 }); noise(B, t, 0.35, 0.55, { freq: 700, freqEnd: 70 }); tone(B, 'triangle', 190, t, 0.12, 0.3, { slide: 60 });
        tone(B, 'sine', 40, t + 0.02, 0.7, 0.55, { slide: 26 });
        break;
      case 'sbTink': if (throttle('sbTink', 50)) { tone(B, 'square', 2300, t, 0.09, 0.14, { slide: 2100, lp: 5000 }); tone(B, 'triangle', 3400, t, 0.12, 0.1); noise(B, t, 0.03, 0.2, { type: 'highpass', freq: 5000 }); } break;
      case 'sbHit':
        if (o.kind === 'sail') { noise(B, t, 0.22, 0.45, { type: 'bandpass', freq: 3200, freqEnd: 900 }); tone(B, 'triangle', 520, t, 0.12, 0.2, { slide: 220 }); }
        else if (o.kind === 'mouth') { tone(B, 'sine', 120, t, 0.4, 0.8, { slide: 40 }); noise(B, t, 0.25, 0.5, { freq: 2400, freqEnd: 260 }); tone(B, 'sawtooth', 300, t, 0.25, 0.14, { slide: 90, lp: 1200 }); }
        else if (o.kind === 'mine') { tone(B, 'sine', 80, t, 0.5, 0.9, { slide: 28 }); noise(B, t, 0.4, 0.6, { freq: 1500, freqEnd: 120 }); }
        else { tone(B, 'sine', 140, t, 0.3, 0.6, { slide: 50 }); noise(B, t, 0.18, 0.4, { freq: 1800, freqEnd: 250 }); }
        break;
      case 'sbTear': if (throttle('sbTear', 80)) { noise(B, t, 0.3, 0.5, { type: 'highpass', freq: 2200, freqEnd: 6500 }); noise(B, t + 0.08, 0.2, 0.32, { type: 'bandpass', freq: 4000, freqEnd: 1500 }); } break;
      case 'sbStagger': tone(B, 'sine', 100, t, 1.1, 0.9, { slide: 30 }); noise(B, t, 0.7, 0.6, { freq: 900, freqEnd: 80 }); tone(B, 'sawtooth', 220, t, 0.8, 0.12, { slide: 60, lp: 500 }); break;
      case 'sbClubWind': tone(B, 'sine', 70, t, 1.1, 0.2, { slide: 130, attack: 0.7 }); noise(B, t, 1.1, 0.14, { type: 'bandpass', freq: 220, freqEnd: 600, attack: 0.8 }); break;
      case 'sbClubSwing': noise(B, t, 0.32, 0.6, { type: 'bandpass', freq: 500, freqEnd: 1800, attack: 0.05 }); tone(B, 'sine', 90, t, 0.3, 0.3, { slide: 60 }); break;
      case 'sbClubImpact': tone(B, 'sine', 80, t, 0.5, 1.0, { slide: 28 }); noise(B, t, 0.3, 0.6, { freq: 1200, freqEnd: 100 }); tone(B, 'triangle', 420, t, 0.1, 0.25, { slide: 120 }); break;
      case 'sbClubHit': case 'sbRingHit': case 'sbBodyHit': case 'sbBeamHit': break;
      case 'sbSpit': tone(B, 'sine', 400, t, 0.18, 0.3, { slide: 120 }); noise(B, t, 0.12, 0.4, { type: 'bandpass', freq: 1400, freqEnd: 400 }); tone(B, 'triangle', 220, t, 0.2, 0.22, { slide: 70 }); break;
      case 'sbCharge': tone(B, 'sine', 90, t, 0.8, 0.4, { slide: 160, attack: 0.4 }); break;
      case 'sbBeam': noise(B, t, 0.5, 0.55, { type: 'bandpass', freq: 3000, freqEnd: 500 }); tone(B, 'sawtooth', 880, t, 0.4, 0.14, { slide: 110, lp: 3200 }); tone(B, 'sine', 70, t, 0.6, 0.8, { slide: 36 }); break;
      case 'sbBeamEnd': tone(B, 'sine', 400, t, 0.4, 0.2, { slide: 60 }); noise(B, t, 0.3, 0.3, { type: 'bandpass', freq: 2000, freqEnd: 300 }); break;
      case 'sbDive': noise(B, t, 0.9, 0.45, { type: 'bandpass', freq: 1800, freqEnd: 200 }); tone(B, 'sine', 160, t, 0.9, 0.5, { slide: 40 }); tone(B, 'triangle', 700, t, 0.5, 0.1, { slide: 120 }); break;
      case 'sbRipple': tone(B, 'sine', 700, t, 0.5, 0.1, { slide: 500 }); break;
      case 'sbBreach':
        noise(B, t, 0.9, 0.9, { freq: 3000, freqEnd: 90 }); tone(B, 'sine', 70, t, 0.8, 1.1, { slide: 22 }); tone(B, 'sine', 40, t + 0.03, 1.2, 0.7, { slide: 24 }); tone(B, 'sawtooth', 200, t, 0.5, 0.18, { slide: 50, lp: 800 });
        break;
      case 'sbPhase': break;
      case 'sbRoarWind': tone(B, 'sine', 38, t, 1.1, 0.5, { slide: 55, attack: 0.5 }); noise(B, t, 1.0, 0.18, { freq: 200, freqEnd: 500, attack: 0.7 }); break;
      case 'sbRoar':
        tone(B, 'sawtooth', 52, t, 1.5, 0.3, { slide: 34, lp: 380 }); tone(B, 'sine', 44, t, 1.7, 0.95, { slide: 28 }); tone(B, 'square', 78, t, 1.2, 0.14, { slide: 40, lp: 300 });
        noise(B, t, 1.2, 0.6, { freq: 1200, freqEnd: 80 });
        break;
      case 'sbDrop': tone(B, 'sine', 900, t, 0.3, 0.12, { slide: 200 }); noise(B, t + 0.25, 0.12, 0.3, { freq: 600, freqEnd: 120 }); break;
      case 'sbSmash': if (throttle('sbSmash', 90)) noise(B, t, 0.25, 0.4, { freq: 1500, freqEnd: 200 }); break;
      case 'sbRespawn': tone(B, 'sine', 500, t, 0.1, 0.18); tone(B, 'sine', 750, t + 0.08, 0.2, 0.18); break;
      case 'sbDeath':
        if (o.stage === 0) { tone(B, 'sine', 60, t, 1.6, 0.9, { slide: 24 }); tone(B, 'sawtooth', 120, t, 1.2, 0.16, { slide: 40, lp: 500 }); noise(B, t, 0.8, 0.4, { freq: 800, freqEnd: 80 }); }
        else if (o.stage === 1) { tone(B, 'sine', 70, t, 0.7, 0.8, { slide: 26 }); noise(B, t, 0.5, 0.5, { freq: 1200, freqEnd: 120 }); }
        else if (o.stage === 2) { noise(B, t, 0.9, 0.7, { type: 'highpass', freq: 1800, freqEnd: 7000 }); noise(B, t + 0.2, 0.6, 0.4, { type: 'bandpass', freq: 3000, freqEnd: 900 }); }
        else if (o.stage === 3) { tone(B, 'sine', 55, t, 1.8, 1.1, { slide: 20 }); noise(B, t, 1.4, 0.9, { freq: 3400, freqEnd: 70 }); for (let k = 0; k < 8; k++) noise(B, t + 0.1 + k * 0.09, 0.08, 0.35, { type: 'highpass', freq: 3000 + k * 400 }); [0, 4, 7, 12].forEach((n, k) => tone(B, 'sine', mtof(74 + n), t + 0.8 + k * 0.1, 0.8, 0.12)); }
        break;
      default: break;
    }
  };
})();
