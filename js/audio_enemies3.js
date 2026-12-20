(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof } = K;
  // the Needle's rising charge tone, per tank, so a cancel can cut it
  const charging = new Map();

  const fire0 = A.e2Fire;
  A.e2Fire = function (kind, B, t) {
    if (kind !== 'needle') return fire0 ? fire0(kind, B, t) : false;
    noise(B, t, 0.03, 0.34, { type: 'highpass', freq: 4200 }); tone(B, 'square', 1900, t, 0.05, 0.12, { slide: 600, lp: 5000 });
    tone(B, 'sine', 2600, t, 0.22, 0.08, { slide: 1200 }); noise(B, t + 0.01, 0.18, 0.1, { type: 'bandpass', freq: 5000, freqEnd: 1500 });
    return true;
  };

  function chargeTone(id, dur) {
    const ctx = K.ctx, B = K.sfxBus;
    if (!ctx || !B) return;
    stop(id, 0);
    const t = K.now() + 0.005, o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o2.type = 'triangle';
    o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(1680, t + dur);
    o2.frequency.setValueAtTime(843, t); o2.frequency.exponentialRampToValueAtTime(3370, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.05);
    o.connect(g); o2.connect(g); g.connect(B);
    o.start(t); o2.start(t); o.stop(t + dur + 0.1); o2.stop(t + dur + 0.1);
    charging.set(id, { o, o2, g });
    o.onended = () => { if (charging.get(id) && charging.get(id).o === o) charging.delete(id); };
  }
  function stop(id, fade) {
    const c = charging.get(id);
    if (!c) return;
    charging.delete(id);
    const t = K.now();
    try { c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(c.g.gain.value, t); c.g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.01, fade)); c.o.stop(t + fade + 0.02); c.o2.stop(t + fade + 0.02); } catch (e) { /* already stopped */ }
  }

  A.e3Sfx = function (name, o) {
    const B = K.sfxBus, t = K.now() + 0.005;
    if (!B) return;
    switch (name) {
      case 'e3needleCharge': chargeTone(o.id, o.dur || 1.5); break;
      case 'e3needleCancel': stop(o.id, 0.04); tone(B, 'sine', 900, t, 0.14, 0.08, { slide: 260 }); noise(B, t, 0.06, 0.1, { type: 'highpass', freq: 3000 }); break;
      case 'e3glueStart': noise(B, t, 0.25, 0.14, { type: 'bandpass', freq: 500, freqEnd: 900, attack: 0.04 }); tone(B, 'sine', 220, t, 0.25, 0.08, { slide: 330 }); break;
      case 'e3glueBreak': noise(B, t, 0.12, 0.2, { type: 'bandpass', freq: 700, freqEnd: 300 }); tone(B, 'triangle', 300, t, 0.12, 0.1, { slide: 140 }); break;
      case 'e3revive': [0, 5, 9, 12].forEach((n, i) => tone(B, 'triangle', mtof(64 + n), t + i * 0.06, 0.24, 0.1)); noise(B, t, 0.3, 0.12, { type: 'bandpass', freq: 800, freqEnd: 2400 }); break;
      case 'e3block': noise(B, t, 0.08, 0.3, { type: 'bandpass', freq: 1800, freqEnd: 500 }); tone(B, 'square', 180, t + 0.03, 0.08, 0.14, { slide: 90, lp: 1200 }); break;
      case 'e3blockHit': tone(B, 'square', 240, t, 0.05, 0.12, { slide: 140, lp: 1400 }); noise(B, t, 0.04, 0.14, { freq: 1500 }); break;
      case 'e3blockBreak': for (let i = 0; i < 3; i++) noise(B, t + i * 0.03, 0.06, 0.22, { type: 'highpass', freq: 1800 + i * 600 }); tone(B, 'triangle', 300, t, 0.1, 0.1, { slide: 120 }); break;
      case 'e3crumble': noise(B, t, 0.35, 0.12, { type: 'bandpass', freq: 1200, freqEnd: 300, attack: 0.05 }); break;
      case 'e3moleBulge': noise(B, t, 0.7, 0.16, { type: 'lowpass', freq: 220, freqEnd: 420, attack: 0.2 }); tone(B, 'sine', 55, t, 0.7, 0.18, { slide: 80, attack: 0.25 }); break;
      case 'e3molePop': noise(B, t, 0.22, 0.36, { freq: 700, freqEnd: 120 }); tone(B, 'sine', 120, t, 0.18, 0.34, { slide: 45 }); break;
      case 'e3moleSink': noise(B, t, 0.4, 0.16, { freq: 400, freqEnd: 90, attack: 0.05 }); break;
      case 'e3snap': tone(B, 'sawtooth', 1200, t, 0.3, 0.12, { slide: 110, lp: 3000 }); tone(B, 'triangle', 600, t, 0.2, 0.1, { slide: 90 }); noise(B, t, 0.05, 0.14, { type: 'highpass', freq: 3500 }); break;
      case 'e3wireHit': tone(B, 'sawtooth', 880, t, 0.16, 0.14, { slide: 1500, lp: 4000 }); noise(B, t, 0.1, 0.2, { type: 'highpass', freq: 4000 }); break;
      case 'e3wireCut': tone(B, 'sine', 2200, t, 0.04, 0.06, { slide: 3000 }); break;
      default: break;
    }
  };
})();
