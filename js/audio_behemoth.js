(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const BH = RY.BH, LC = RY.LU.LANCE;

  // music: a slow swaying bass ostinato with distant bell tones over the built-in progression
  function step(dest, ch, i, t) {
    const S = K.STEP, r = ch.root;
    const bass = { 0: [r - 12, 5, 0], 6: [r - 12 + 7, 3, 0.5], 10: [r - 12 + 3, 5, -0.4] }[i];
    if (bass) {
      tone(dest, 'sine', mtof(bass[0]), t, S * bass[1], 0.62, { slide: mtof(bass[0] + bass[2]), attack: 0.03 });
      tone(dest, 'triangle', mtof(bass[0] + 12) * 1.003, t, S * bass[1] * 0.8, 0.2, { lp: 380 });
    }
    if (i === 3 || i === 11) {
      const n = ch.stab[i === 3 ? 0 : 2] + 36, f = mtof(n);
      tone(dest, 'sine', f, t, 2.6, 0.075, { attack: 0.004 }); tone(dest, 'sine', f * 2.76, t, 1.5, 0.03, { attack: 0.004 }); tone(dest, 'sine', f * 5.4, t, 0.8, 0.012, { attack: 0.004 });
    }
    if (i === 0) tone(dest, 'sine', mtof(r - 24), t, S * 15, 0.3, { attack: 0.9 });
  }

  // ---------- held loops: charge hum and shimmer, the organ-like beam drone, the muffled underwater bed ----------
  const L = { ready: false };
  function ensureLoop() {
    if (L.ready) return true;
    const ctx = K.ctx;
    if (!ctx || !K.sfxBus) return false;
    try {
      const osc = (type, f, dest) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f; g.gain.value = 0; o.connect(g); g.connect(dest); o.start(); return { o, g }; };
      // charge: a hum that tightens, plus a rising shimmer of motes
      L.hum = osc('sine', 55, K.sfxBus); L.hum2 = osc('triangle', 110, K.sfxBus);
      L.shim = [0, 1, 2, 3].map((i) => osc('sine', 1200 + i * 310, K.sfxBus));
      // beam: partials of D2 through a shared tremolo
      const trem = ctx.createGain(); trem.gain.value = 0.7; trem.connect(K.sfxBus);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 4.6; lg.gain.value = 0.28; lfo.connect(lg); lg.connect(trem.gain); lfo.start();
      const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1500; fl.connect(trem);
      L.organ = [[1, 'sine', 0.22], [2, 'sine', 0.2], [3, 'triangle', 0.13], [4, 'sine', 0.1], [5, 'triangle', 0.07], [6, 'sine', 0.045], [1.004, 'triangle', 0.1]].map(([m, ty, v]) => Object.assign(osc(ty, 73.4 * m, fl), { m, v }));
      L.trem = trem; L.fl = fl; L.lfo = lfo;
      // underwater: muffled noise and a rolling sub
      const src = ctx.createBufferSource(), nf = ctx.createBiquadFilter(), ng = ctx.createGain();
      src.buffer = K.noiseBuf; src.loop = true; nf.type = 'lowpass'; nf.frequency.value = 280; nf.Q.value = 1.4; ng.gain.value = 0; src.connect(nf); nf.connect(ng); ng.connect(K.sfxBus); src.start();
      L.wn = { g: ng, f: nf }; L.sub = osc('sine', 46, K.sfxBus);
      L.ready = true;
    } catch (e) { L.ready = false; }
    return L.ready;
  }

  function loops(sim, p, on) {
    if (!ensureLoop()) return;
    const live = on && p && p.alive, charge = live && p.bhChg > 0 ? p.bhChg / LC.charge : 0, beam = live && p.bhBeam ? 1 : 0, under = live && p.bhSub > 0 ? 1 : 0;
    const t = K.now(), tc = 0.05;
    L.hum.g.gain.setTargetAtTime(charge * 0.22, t, tc); L.hum.o.frequency.setTargetAtTime(52 + charge * charge * 70, t, tc);
    L.hum2.g.gain.setTargetAtTime(charge * charge * 0.14, t, tc); L.hum2.o.frequency.setTargetAtTime(104 + charge * charge * 140, t, tc);
    L.shim.forEach((s, i) => { s.g.gain.setTargetAtTime(charge * charge * 0.035, t, tc); s.o.frequency.setTargetAtTime((1200 + i * 310) * (0.7 + 0.9 * charge) + Math.sin(t * 9 + i) * 40, t, 0.03); });
    for (const s of L.organ) s.g.gain.setTargetAtTime(beam * s.v, t, 0.08);
    L.fl.frequency.setTargetAtTime(900 + beam * 900 + Math.sin(t * 0.9) * 200, t, 0.1);
    L.lfo.frequency.setTargetAtTime(4.2 + Math.sin(t * 0.37) * 0.8, t, 0.2);
    const wob = Math.sin(t * 1.3);
    L.wn.g.gain.setTargetAtTime(under * 0.5, t, 0.12); L.wn.f.frequency.setTargetAtTime(240 + 90 * wob, t, 0.1);
    L.sub.g.gain.setTargetAtTime(under * 0.3, t, 0.12); L.sub.o.frequency.setTargetAtTime(44 + 4 * Math.sin(t * 0.8), t, 0.1);
  }

  // the Bellow: very low detuned oscillators with a slow pitch wobble through a resonant low-pass
  function roar(B, t, dur, vol, base) {
    const ctx = K.ctx;
    try {
      const out = ctx.createGain(), fl = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      fl.type = 'lowpass'; fl.Q.value = 9; fl.frequency.setValueAtTime(140, t); fl.frequency.exponentialRampToValueAtTime(560, t + dur * 0.35); fl.frequency.exponentialRampToValueAtTime(130, t + dur);
      out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(vol, t + 0.16); out.gain.setValueAtTime(vol, t + dur * 0.55); out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      lfo.frequency.value = 2.6; lg.gain.value = 110; lfo.connect(lg); fl.connect(out); out.connect(B);
      for (const [m, ty, v] of [[1, 'sawtooth', 0.5], [1.012, 'sawtooth', 0.4], [0.5, 'sine', 0.8], [1.5, 'triangle', 0.25], [0.987, 'square', 0.14]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = ty; o.frequency.setValueAtTime(base * m, t); o.frequency.exponentialRampToValueAtTime(base * m * 0.72, t + dur); g.gain.value = v;
        lg.connect(o.detune); o.connect(g); g.connect(fl); o.start(t); o.stop(t + dur + 0.1);
      }
      lfo.start(t); lfo.stop(t + dur + 0.1);
    } catch (e) { /* the synthesized layers below still play */ }
    noise(B, t, dur * 0.8, 0.18, { type: 'bandpass', freq: 260, freqEnd: 120, attack: 0.2 });
  }

  function rush(B, t, dur, vol, f0, f1) { noise(B, t, dur, vol, { type: 'bandpass', freq: f0, freqEnd: f1, attack: dur * 0.45 }); }

  function sfx(name, o) {
    o = o || {};
    const t = K.now() + 0.005, B = K.sfxBus;
    switch (name) {
      case 'behemothXf':
        if (o.dir < 0) {
          rush(B, t, 0.5, 0.42, 1600, 180); tone(B, 'sine', 120, t, 0.5, 0.5, { slide: 36 });
          for (let i = 0; i < 5; i++) tone(B, 'sine', 500 - i * 60, t + 0.05 + i * 0.07, 0.16, 0.08, { slide: 150 });
          break;
        }
        rush(B, t, 1.0, 0.5, 240, 2000); noise(B, t, 0.9, 0.12, { type: 'highpass', freq: 3500, attack: 0.6 });
        tone(B, 'sine', 36, t + 0.05, 1.1, 0.55, { slide: 58, attack: 0.8 }); tone(B, 'sine', 54, t + 0.2, 0.9, 0.3, { slide: 84, attack: 0.6 });
        for (let i = 0; i < 6; i++) tone(B, 'sine', rnd(500, 1100), t + 0.12 + i * 0.13, 0.12, 0.06, { slide: rnd(160, 320) });
        break;
      case 'behemothMorph':
        rush(B, t, 0.5, 0.4, 300, 1800); tone(B, 'sine', 42, t, 0.7, 0.5, { slide: 70, attack: 0.3 }); tone(B, 'triangle', 80, t + 0.35, 0.5, 0.3, { slide: 40 });
        noise(B, t + 0.4, 0.5, 0.5, { freq: 2200, freqEnd: 160 });
        break;
      case 'behemothRing':
        noise(B, t, 0.9, 0.9, { freq: 4200, freqEnd: 140 }); noise(B, t, 0.45, 0.6, { type: 'highpass', freq: 2200 });
        tone(B, 'sine', 96, t, 0.9, 0.95, { slide: 26 }); tone(B, 'sine', 52, t, 1.5, 0.7, { slide: 32 }); tone(B, 'triangle', 190, t, 0.3, 0.3, { slide: 60 });
        for (let i = 0; i < 12; i++) noise(B, t + 0.05 + i * 0.03 + rnd(0, 0.02), 0.05, 0.3, { type: 'highpass', freq: rnd(3000, 7000) });
        tone(B, 'sine', 1320, t + 0.12, 1.2, 0.08, { attack: 0.01 }); tone(B, 'sine', 1320 * 2.76, t + 0.12, 0.7, 0.03);
        roar(B, t + 0.1, 1.7, 0.55, 40);
        break;
      case 'behemothFoldDone': tone(B, 'sine', 200, t, 0.2, 0.2, { slide: 70 }); break;
      case 'behemothCollapse':
        for (let i = 0; i < 5; i++) { noise(B, t + i * 0.04, 0.08, 0.5, { type: 'bandpass', freq: 1800 - i * 200 }); tone(B, 'triangle', 700 - i * 90, t + i * 0.04, 0.14, 0.2, { slide: 160 }); }
        noise(B, t, 0.7, 0.6, { freq: 3000, freqEnd: 120 }); tone(B, 'sine', 110, t, 0.7, 0.8, { slide: 30 }); rush(B, t + 0.1, 0.7, 0.3, 1800, 200);
        break;
      case 'behemothPlate':
        if (o.kind === 'grow') { tone(B, 'sine', 523, t, 0.25, 0.14); tone(B, 'sine', 784, t + 0.08, 0.35, 0.14); tone(B, 'sine', 784 * 2.76, t + 0.08, 0.2, 0.03); break; }
        noise(B, t, 0.06, 0.9, { type: 'bandpass', freq: 2400 }); noise(B, t + 0.03, 0.12, 0.5, { type: 'highpass', freq: 3800 });
        tone(B, 'triangle', 260, t, 0.3, 0.45, { slide: 80 }); tone(B, 'sine', 80, t, 0.3, 0.7, { slide: 34 });
        break;
      case 'behemothStep':
        tone(B, 'sine', 78 + (o.side | 0) * 4, t, 0.28, 0.85, { slide: 30 }); noise(B, t, 0.12, 0.45, { freq: 700, freqEnd: 110 });
        if (throttle('bhs', 70)) noise(B, t + 0.02, 0.18, 0.12, { type: 'bandpass', freq: 1400, freqEnd: 500 });
        break;
      case 'behemothCharge': tone(B, 'sine', 120, t, 0.3, 0.3, { slide: 260, attack: 0.08 }); break;
      case 'behemothChargeCancel': tone(B, 'triangle', 500, t, 0.25, 0.14, { slide: 100 }); noise(B, t, 0.15, 0.2, { freq: 1500, freqEnd: 200 }); break;
      case 'behemothBeamStart':
        noise(B, t, 0.5, 0.5, { type: 'bandpass', freq: 4000, freqEnd: 400 }); tone(B, 'sine', 64, t, 0.9, 0.8, { slide: 36 });
        for (const f of [220, 330, 440, 587]) { tone(B, 'triangle', f, t, 0.9, 0.12, { attack: 0.02 }); tone(B, 'sine', f * 1.004, t, 0.9, 0.09, { attack: 0.02 }); }
        tone(B, 'sine', 1760, t, 0.7, 0.08, { slide: 1100 }); tone(B, 'sine', 1760 * 2.76, t, 0.4, 0.025);
        break;
      case 'behemothBeamEnd':
        noise(B, t, 0.8, 0.45, { freq: 3000, freqEnd: 120 }); for (const f of [220, 330, 440]) tone(B, 'triangle', f, t, 0.7, 0.14, { slide: f * 0.5 });
        tone(B, 'sine', 74, t, 0.8, 0.5, { slide: 32 });
        for (let i = 0; i < 5; i++) noise(B, t + 0.08 + i * 0.07, 0.12, 0.2, { type: 'highpass', freq: 5200 - i * 500 });
        break;
      case 'behemothMelt':
        if (throttle('bhmelt', 70)) { for (let i = 0; i < 5; i++) noise(B, t + i * 0.025 + rnd(0, 0.02), 0.05, 0.35, { type: 'highpass', freq: rnd(3500, 7500) }); noise(B, t, 0.4, 0.4, { type: 'bandpass', freq: 2600, freqEnd: 600 }); }
        break;
      case 'behemothBoom':
        if (throttle('bhboom', 80)) { noise(B, t, 0.3, 0.4, { type: 'bandpass', freq: 3000, freqEnd: 400 }); tone(B, 'sine', 100, t, 0.3, 0.45, { slide: 34 }); }
        break;
      case 'behemothDive':
        noise(B, t, 0.5, 0.45, { type: 'bandpass', freq: 2400, freqEnd: 260 }); tone(B, 'sine', 90, t, 0.5, 0.6, { slide: 34 });
        for (let i = 0; i < 6; i++) tone(B, 'sine', rnd(260, 520), t + 0.05 + i * 0.06, 0.1, 0.1, { slide: rnd(500, 900) });
        tone(B, 'sine', 180, t + 0.3, 0.3, 0.3, { slide: 55 });
        break;
      case 'behemothRise': rush(B, t, 0.35, 0.35, 200, 1400); tone(B, 'sine', 40, t, 0.4, 0.55, { slide: 90, attack: 0.25 }); break;
      case 'behemothBreach':
        noise(B, t, 0.8, 0.85, { freq: 5000, freqEnd: 180 }); tone(B, 'sine', 100, t, 0.7, 0.9, { slide: 30 }); tone(B, 'sine', 55, t, 1.1, 0.6, { slide: 34 });
        for (let i = 0; i < 9; i++) noise(B, t + 0.04 + i * 0.035 + rnd(0, 0.02), 0.06, 0.28, { type: 'highpass', freq: rnd(3200, 7000) });
        tone(B, 'triangle', 220, t, 0.2, 0.3, { slide: 70 });
        break;
      case 'behemothBellow':
        roar(B, t, 1.5, 0.75, 36); tone(B, 'sine', 50, t, 1.5, 0.6, { slide: 30, attack: 0.1 }); noise(B, t, 0.5, 0.3, { freq: 600, freqEnd: 120, attack: 0.1 });
        break;
      case 'behemothStun':
        if (throttle('bhstun', 60)) for (let i = 0; i < 4; i++) { tone(B, 'sine', 2400 - i * 280, t + i * 0.05, 0.22, 0.09, { slide: 1900 - i * 250 }); tone(B, 'sine', (2400 - i * 280) * 1.5, t + i * 0.05, 0.14, 0.04); }
        break;
      case 'behemothShatter': if (throttle('bhsh', 40)) { noise(B, t, 0.12, 0.35, { type: 'highpass', freq: 4500 }); tone(B, 'sine', 2800, t, 0.12, 0.08, { slide: 1200 }); } break;
      case 'behemothCrack': if (throttle('bhcr', 60)) { noise(B, t, 0.07, 0.5, { type: 'bandpass', freq: 1500 }); tone(B, 'triangle', 300, t, 0.1, 0.2, { slide: 90 }); } break;
      case 'behemothEmpty': case 'behemothDeny':
        tone(B, 'square', 147, t, 0.14, 0.2, { lp: 700 }); tone(B, 'square', 110, t + 0.17, 0.24, 0.2, { lp: 600, slide: 90 });
        break;
      default: break;
    }
  }

  RY.AudioBehemoth = { music: { tail: 3, tc: 0.7, step }, sfx, loops, hitStop: { behemothBeamStart: 2, behemothBreach: 3, behemothRing: 3 } };
})();
