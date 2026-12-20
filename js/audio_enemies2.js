(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise, mtof } = K;

  // shot sounds for the new fire kinds; returns true when handled
  A.e2Fire = function (kind, B, t) {
    switch (kind) {
      case 'echo':
        tone(B, 'sine', 880, t, 0.5, 0.2, { slide: 860 }); tone(B, 'sine', 1320, t, 0.4, 0.1);
        tone(B, 'sine', 880, t + 0.16, 0.45, 0.09, { slide: 850 }); tone(B, 'sine', 880, t + 0.32, 0.4, 0.05, { slide: 850 });
        return true;
      case 'rocket':
        noise(B, t, 0.04, 0.3, { type: 'highpass', freq: 2500 }); tone(B, 'sine', 110, t, 0.1, 0.3, { slide: 50 });
        noise(B, t, 0.45, 0.34, { type: 'bandpass', freq: 600, freqEnd: 3200, attack: 0.02 }); noise(B, t, 0.5, 0.1, { type: 'highpass', freq: 5000, attack: 0.1 });
        tone(B, 'sine', 500, t, 0.4, 0.07, { slide: 1500, attack: 0.03 });
        return true;
      case 'bullet': noise(B, t, 0.03, 0.22, { type: 'highpass', freq: 3500 }); tone(B, 'square', 900, t, 0.025, 0.07, { slide: 400 }); return true;
      case 'janus': tone(B, 'square', 520, t, 0.1, 0.16, { slide: 200, lp: 2800 }); tone(B, 'triangle', 300, t, 0.14, 0.18, { slide: 120 }); noise(B, t, 0.05, 0.14, { type: 'highpass', freq: 2500 }); return true;
      case 'missile':
        noise(B, t, 0.03, 0.2, { type: 'highpass', freq: 3000 }); tone(B, 'sine', 140, t, 0.08, 0.2, { slide: 70 });
        noise(B, t, 0.4, 0.24, { type: 'bandpass', freq: 800, freqEnd: 2600, attack: 0.03 }); tone(B, 'triangle', 700, t, 0.45, 0.06, { slide: 1300, attack: 0.05 });
        return true;
      default: return false;
    }
  };

  A.e2Sfx = function (name, o) {
    const B = K.sfxBus, t = K.now() + 0.005;
    if (!B) return;
    switch (name) {
      case 'e2dash': noise(B, t, 0.22, 0.3, { type: 'bandpass', freq: 3600, freqEnd: 700 }); tone(B, 'triangle', 1400, t, 0.12, 0.1, { slide: 500 }); break;
      case 'e2cloneDie': for (let i = 0; i < 4; i++) noise(B, t + i * 0.035, 0.05, 0.26, { type: 'highpass', freq: 2200 + i * 500 }); tone(B, 'triangle', 700, t, 0.12, 0.08, { slide: 200 }); break;
      case 'e2split': [0, 4, 7, 12].forEach((n, i) => tone(B, 'sine', mtof(84 + n), t + i * 0.05, 0.28, 0.1)); noise(B, t, 0.25, 0.12, { type: 'highpass', freq: 5000 }); break;
      case 'e2pop': tone(B, 'sine', 1500, t, 0.05, 0.09, { slide: 700 }); break;
      case 'e2lob': tone(B, 'sine', 300, t, 0.7, 0.18, { slide: 1100, attack: 0.08 }); noise(B, t, 0.1, 0.14, { freq: 700 }); break;
      case 'e2lobLand': noise(B, t, 0.18, 0.3, { freq: 600, freqEnd: 100 }); tone(B, 'sine', 90, t, 0.2, 0.4, { slide: 40 }); tone(B, 'triangle', 1500, t + 0.05, 0.12, 0.08); break;
      case 'e2lobHop': tone(B, 'sine', 420, t, 0.16, 0.09, { slide: 820 }); noise(B, t, 0.05, 0.12, { freq: 900 }); break;
      case 'e2rocketBoom':
        noise(B, t, 0.05, 0.42, { type: 'highpass', freq: 2800 }); noise(B, t, 0.2, 0.42, { type: 'bandpass', freq: 1800, freqEnd: 260 });
        tone(B, 'triangle', 150, t, 0.16, 0.42, { slide: 45 }); tone(B, 'square', 640, t + 0.01, 0.05, 0.06, { slide: 220, lp: 2400 });
        break;
      case 'e2charge': tone(B, 'sine', 1200, t, 0.1, 0.08, { slide: 1800 }); break;
      default: break;
    }
  };
})();
