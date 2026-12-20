(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof, throttle } = K;

  function line(B, t, notes, type, vol, lp) {
    for (const [dt, m, dur] of notes) tone(B, type || 'square', mtof(m), t + dt, dur, vol || 0.13, { lp: lp || 3000 });
  }

  // all names start with "sv"; called from A.sfx
  A.svSfx = function (name, o) {
    const B = K.sfxBus, t = K.now() + 0.005;
    if (!B) return;
    switch (name) {
      case 'svPortal':
        noise(B, t, 0.9, 0.35, { type: 'bandpass', freq: 500, freqEnd: 3600, attack: 0.5 });
        tone(B, 'sine', 90, t, 1.0, 0.3, { slide: 220, attack: 0.6 });
        tone(B, 'triangle', 640, t + 0.5, 0.5, 0.06, { slide: 1400 });
        break;
      case 'svOpen':
        noise(B, t, 0.22, 0.6, { freq: 3200, freqEnd: 500 });
        tone(B, 'sine', 170, t, 0.25, 0.6, { slide: 55 });
        tone(B, 'triangle', 1200, t + 0.04, 0.16, 0.14, { slide: 2000 });
        break;
      case 'svScrap': {
        if (!throttle('svScrap', 25)) return;
        const m = 72 + Math.min(o.k || 0, 14);
        tone(B, 'triangle', mtof(m), t, 0.09, 0.22, { slide: mtof(m + 2) });
        tone(B, 'sine', mtof(m + 12), t + 0.02, 0.07, 0.09);
        break;
      }
      case 'svCombo': {
        if (!throttle('svCombo', 60)) return;
        const m = 76 + Math.min((o.n || 2) * 2, 18);
        tone(B, 'square', mtof(m), t, 0.07, 0.1, { lp: 3000 }); tone(B, 'square', mtof(m + 7), t + 0.06, 0.1, 0.1, { lp: 3000 });
        break;
      }
      case 'svComboBreak':
        tone(B, 'triangle', 330, t, 0.22, 0.2, { slide: 140 }); noise(B, t, 0.12, 0.2, { freq: 900, freqEnd: 200 });
        break;
      case 'svTag':
        tone(B, 'square', mtof(88), t, 0.06, 0.12, { lp: 4000 }); tone(B, 'square', mtof(93), t + 0.06, 0.12, 0.12, { lp: 4000 });
        break;
      case 'svCardFlip': if (throttle('svFlip', 40)) { noise(B, t, 0.06, 0.3, { type: 'highpass', freq: 5000 }); tone(B, 'triangle', 600 + (o.i || 0) * 120, t, 0.07, 0.14, { slide: 1200 }); } break;
      case 'svCardPick':
        noise(B, t, 0.08, 0.25, { type: 'highpass', freq: 4000 });
        line(B, t, [[0, 69, 0.1], [0.07, 73, 0.1], [0.14, 76, 0.1], [0.21, 81, 0.35]], 'triangle', 0.2);
        break;
      case 'svWave':
        if (o.boss) { line(B, t, [[0, 50, 0.22], [0.25, 50, 0.22], [0.5, 53, 0.22], [0.75, 57, 0.7]], 'sawtooth', 0.14, 1800); tone(B, 'sine', 55, t, 1.2, 0.5, { slide: 40 }); }
        else line(B, t, [[0, 62, 0.1], [0.12, 65, 0.1], [0.24, 69, 0.1], [0.36, 74, 0.4], [0.36, 62, 0.4]], 'square', 0.14);
        break;
      case 'svClear': line(B, t, [[0, 67, 0.1], [0.11, 72, 0.1], [0.22, 76, 0.1], [0.33, 79, 0.45], [0.33, 64, 0.45]], 'square', 0.14); break;
      case 'svShield':
        noise(B, t, 0.3, 0.5, { type: 'highpass', freq: 3000 });
        tone(B, 'triangle', 1700, t, 0.3, 0.25, { slide: 300 }); tone(B, 'sine', 2600, t, 0.15, 0.12, { slide: 900 });
        break;
      case 'svWind':
        tone(B, 'sine', 70, t, 0.9, 0.9, { slide: 26 }); noise(B, t, 0.7, 0.8, { freq: 2600, freqEnd: 100 });
        line(B, t + 0.1, [[0, 69, 0.15], [0.12, 76, 0.15], [0.24, 81, 0.5]], 'triangle', 0.22);
        break;
      case 'svRapid': line(B, t, [[0, 79, 0.06], [0.06, 83, 0.06], [0.12, 88, 0.2]], 'square', 0.13); break;
      case 'svDrop': tone(B, 'sine', 900, t, 0.2, 0.15, { slide: 1500 }); break;
      case 'svRegrow': if (throttle('svRegrow', 80)) noise(B, t, 0.25, 0.22, { type: 'bandpass', freq: 1400, freqEnd: 600 }); break;
      case 'svCluster': tone(B, 'square', 500, t, 0.06, 0.14); tone(B, 'square', 760, t + 0.06, 0.06, 0.14); tone(B, 'square', 1020, t + 0.12, 0.08, 0.14); break;
      case 'svBest':
        line(B, t, [[0, 72, 0.12], [0.14, 76, 0.12], [0.28, 79, 0.12], [0.42, 84, 0.3], [0.42, 60, 0.3], [0.8, 79, 0.12], [0.94, 84, 0.12], [1.08, 88, 0.7], [1.08, 72, 0.7], [1.8, 91, 0.9]], 'square', 0.15);
        break;
      default: break;
    }
  };
})();
