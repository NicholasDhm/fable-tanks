(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit, { tone, noise, mtof, throttle } = K;

  // Ticker Yard sound: a tick-tock under the room, a rising ting before the chime, bells on the strike, a clunk as hands jump,
  // a crunch on a pinch; the Regulator adds bolts, doors, the cuckoo, the escapement and the mainspring. Peak gains stay near 0.05-0.1.
  const bell = (B, f, t, v, d) => { tone(B, 'sine', f, t, d || 1.4, v); tone(B, 'sine', f * 2.76, t, (d || 1.4) * 0.5, v * 0.35); tone(B, 'triangle', f * 5.4, t, 0.25, v * 0.15); };
  const L = { last: -1, warned: -1, bossTick: -1 };

  RY.ExpMods.audio('ticker', {
    sfx(name, o) {
      const t = K.now() + 0.005, B = K.sfxBus;
      switch (name) {
        case 'expTickerChime': { const n = ((o.n || 1) - 1) % 4; [0, 4, 7, 12].slice(0, 2 + (n % 3)).forEach((s, i) => bell(B, mtof(72 + s), t + i * 0.16, 0.07)); tone(B, 'square', 70, t + 0.02, 0.18, 0.06, { slide: 50, lp: 500 }); break; }
        case 'expTickerCrush': if (throttle('tkCrush', 80)) { noise(B, t, 0.25, 0.1, { freq: 1800, freqEnd: 200 }); tone(B, 'square', 120, t, 0.2, 0.07, { slide: 45, lp: 700 }); } break;
        case 'expTickerSpark': if (throttle('tkSpark', 60)) tone(B, 'triangle', 2400, t, 0.05, 0.04, { slide: 1600 }); break;
        case 'expTickerBolt': tone(B, 'square', 1250, t, 0.08, 0.05, { slide: 600, lp: 3000 }); noise(B, t, 0.08, 0.06, { type: 'bandpass', freq: 3000 }); break;
        case 'expTickerDoors': if (o.open) { tone(B, 'sawtooth', 160, t, 0.35, 0.05, { slide: 240, lp: 900 }); bell(B, mtof(79), t + 0.1, 0.04, 0.6); } else { noise(B, t, 0.1, 0.08, { freq: 900 }); tone(B, 'square', 95, t, 0.12, 0.07, { lp: 600 }); } break;
        case 'expTickerSlam': noise(B, t, 0.3, 0.1, { freq: 1200, freqEnd: 150 }); tone(B, 'square', 70, t, 0.3, 0.09, { slide: 40, lp: 500 }); for (let i = 0; i < 6; i++) tone(B, 'triangle', 1600 - i * 120, t + 0.3 + i * 0.07, 0.05, 0.04); break;
        case 'expTickerOverwind': for (let i = 0; i < 14; i++) tone(B, 'triangle', 900 + i * 90, t + i * 0.045, 0.04, 0.045); noise(B, t, 0.9, 0.07, { type: 'bandpass', freq: 600, freqEnd: 2600 }); break;
        case 'expTickerSecond': bell(B, mtof(84), t, 0.06, 0.8); break;
        case 'expTickerHatch': tone(B, 'triangle', 700, t, 0.06, 0.04); break;
        case 'expTickerCuckoo': tone(B, 'sine', mtof(76), t, 0.2, 0.08, { attack: 0.02 }); tone(B, 'sine', mtof(72), t + 0.24, 0.32, 0.08, { attack: 0.02 }); break;
        case 'expTickerTick': if (throttle('tkEsc', 200)) { tone(B, 'square', 1900, t, 0.03, 0.05, { lp: 4000 }); noise(B, t, 0.03, 0.05, { type: 'bandpass', freq: 3500 }); } break;
        case 'expTickerBob': tone(B, 'square', 90, t, 0.25, 0.08, { slide: 50, lp: 600 }); break;
        case 'expTickerStall': tone(B, 'sawtooth', 300, t, 0.6, 0.05, { slide: 80, lp: 900 }); break;
        case 'expTickerTear': noise(B, t, 0.6, 0.1, { freq: 6000, freqEnd: 900 }); for (let i = 0; i < 8; i++) tone(B, 'triangle', 2600 + Math.random() * 1800, t + i * 0.05, 0.08, 0.035); break;
        case 'expTickerSpring': tone(B, 'sawtooth', 600, t, 1.4, 0.06, { slide: 60, lp: 1800 }); noise(B, t, 1.2, 0.08, { type: 'bandpass', freq: 2200, freqEnd: 200 }); break;
        case 'expTickerBurst': noise(B, t, 0.4, 0.09, { freq: 1500, freqEnd: 150 }); for (let i = 0; i < 5; i++) tone(B, 'triangle', 1200 + i * 300, t + i * 0.06, 0.06, 0.04); break;
        case 'expTickerFall': noise(B, t, 0.5, 0.1, { freq: 900, freqEnd: 80 }); tone(B, 'sine', 70, t, 0.6, 0.1, { slide: 35 }); bell(B, mtof(55), t + 0.05, 0.05, 1.8); break;
        case 'expTickerCollapse': noise(B, t, 1.6, 0.1, { freq: 1200, freqEnd: 60 }); [0, 3, 7, 10, 12, 15].forEach((s, i) => bell(B, mtof(60 + s), t + 0.2 + i * 0.22, 0.05, 2)); break;
        case 'expBossBreak': noise(B, t, 0.5, 0.1, { freq: 2400, freqEnd: 200 }); bell(B, mtof(58), t, 0.07, 1.6); break;
        case 'expBossPhase': bell(B, mtof(70), t, 0.06, 1.2); bell(B, mtof(77), t + 0.2, 0.05, 1.2); break;
        default: break;
      }
    },
    // the room's own clockwork: a tick-tock each second, and a rising ting through the last two seconds before the chime
    loops(sim, st, on) {
      if (!on || !st || !K.ctx || !K.sfxBus) { L.last = -1; return; }
      const B = K.sfxBus, t = K.now() + 0.01, c = sim.exp.clock;
      if (!st.on || sim.exp.slide) return;
      const sec = Math.floor(c / 30);
      if (sec !== L.last) {
        L.last = sec;
        tone(B, 'triangle', sec % 2 ? 1500 : 1150, t, 0.025, 0.03, { lp: 5000 });
      }
      const w = Math.ceil(st.t / 30);
      if (st.t <= 120 && w !== L.warned) { L.warned = w; tone(B, 'sine', 1400 + (4 - w) * 220, t, 0.12, 0.035); }
    },
    music: {
      step(dest, ch, i, bar, t) {
        if (i % 4 === 0) tone(dest, 'triangle', mtof(ch.root + 24), t, 0.05, 0.03, { lp: 4000 });
        if (i % 8 === 6) tone(dest, 'sine', mtof(ch.stab[(bar + i) % 3] + 12), t, 0.25, 0.025);
      }
    },
    bossLoops() {},
    // the Regulator's arrangement: a low ostinato on the escapement's beat, bells on the bar, a ticking hi part
    bossStep(dest, ch, i, bar, t) {
      const S = K.STEP, r = ch.root - 12;
      if (i === 0) { tone(dest, 'sawtooth', mtof(r), t, S * 14, 0.07, { lp: 420, attack: 0.2 }); bell(dest, mtof(ch.stab[0] + 12), t, 0.05, 1.6); }
      if (i % 4 === 0) tone(dest, 'square', mtof(r + (i === 8 ? 7 : 0)), t, S * 0.8, 0.08, { lp: 650 });
      if (i % 2 === 1) tone(dest, 'triangle', i % 4 === 1 ? 1800 : 1400, t, 0.03, 0.035, { lp: 6000 });
      if (i === 10 || i === 14) tone(dest, 'sine', mtof(ch.stab[2] + (bar % 2 ? 1 : 0)), t, S * 1.5, 0.05);
      if (i === 12 && bar % 2) noise(dest, t, 0.08, 0.12, { type: 'bandpass', freq: 900, freqEnd: 300 });
    }
  });
})();
