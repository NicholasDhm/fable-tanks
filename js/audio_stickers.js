(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio, K = A.kit;
  const { tone, noise } = K;

  A.stkSfx = function (name, o) {
    const B = K.sfxBus, t = K.now() + 0.005;
    if (!B) return;
    switch (name) {
      case 'stkPlate':
        tone(B, 'square', 1250, t, 0.12, 0.2, { slide: 1180, lp: 4200 }); tone(B, 'square', 1870, t, 0.08, 0.12, { slide: 1700, lp: 4800 });
        noise(B, t, 0.06, 0.4, { type: 'highpass', freq: 3000 }); tone(B, 'sine', 160, t, 0.12, 0.35, { slide: 70 });
        tone(B, 'triangle', 2400, t + 0.1, 0.4, 0.05, { slide: 2300 });
        break;
      case 'stkPop':
        tone(B, 'sine', 900, t, 0.07, 0.3, { slide: 260 }); noise(B, t, 0.05, 0.26, { type: 'highpass', freq: 4500 });
        tone(B, 'sine', 1500, t + 0.03, 0.12, 0.08, { slide: 700 });
        break;
      case 'stkForm':
        tone(B, 'sine', 520, t, 0.16, 0.1, { slide: 980, attack: 0.04 }); tone(B, 'sine', 1040, t + 0.07, 0.18, 0.07, { slide: 1500, attack: 0.04 });
        break;
      case 'stkFuse':
        noise(B, t, 0.2, 0.2, { type: 'bandpass', freq: 5200, freqEnd: 2600 });
        for (let i = 0; i < 3; i++) tone(B, 'square', 1500 + i * 260, t + i * 0.065, 0.04, 0.09, { lp: 3000 });
        break;
      default: break;
    }
  };
})();
