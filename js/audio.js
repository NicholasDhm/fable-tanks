(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const A = RY.Audio = {};
  let ctx = null, master = null, musicBus = null, sfxBus = null, jingleBus = null, noiseBuf = null;
  let muted = false, timer = null, treadGain = null, treadSrc = null;
  const layer = {};
  const last = {};
  let track = null, wantTrack = false, trackPending = false;
  let mode = null, danger = 0, step = 0, nextTime = 0, powerOn = false, powerUntil = 0, lumenOn = false, lumenUntil = 0, wyrmOn = false, wyrmUntil = 0;
  try { muted = localStorage.getItem('ry_muted') === '1'; } catch (e) { /* file:// may block storage */ }

  const BPM = 124, STEP = 60 / BPM / 4;
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  // 16 bars in D minor: chord triads (stab voicing), bass roots
  const CHORDS = {
    Dm: { stab: [62, 65, 69], root: 50 }, Bb: { stab: [58, 62, 65], root: 46 }, A: { stab: [57, 61, 64], root: 45 },
    Gm: { stab: [55, 58, 62], root: 43 }, F: { stab: [57, 60, 65], root: 41 }, C: { stab: [60, 64, 67], root: 48 }
  };
  const PROG = ['Dm', 'Dm', 'Bb', 'A', 'Dm', 'Gm', 'Bb', 'A', 'F', 'C', 'Gm', 'A', 'F', 'C', 'Bb', 'A'];
  const LEAD = [
    '0:74:2 2:77:2 4:81:3 8:79:2 10:77:2 12:74:4', '0:76:2 2:77:2 4:74:4 8:69:2 10:70:2 12:69:4',
    '0:74:2 2:77:2 4:82:3 8:81:2 10:79:2 12:77:4', '0:76:2 2:73:2 4:76:2 6:81:2 8:80:4 12:81:2 14:73:2',
    '0:81:2 2:77:2 4:74:2 6:77:2 8:81:4 12:79:2 14:77:2', '0:79:2 2:77:2 4:74:2 6:70:2 8:74:4 12:77:2 14:79:2',
    '0:82:3 4:81:2 6:79:2 8:77:2 10:74:2 12:77:4', '0:76:2 2:77:2 4:76:2 6:73:2 8:69:4 12:73:2 14:76:2',
    '0:81:4 4:84:2 6:81:2 8:77:4 12:79:2 14:81:2', '0:79:4 4:84:2 6:79:2 8:76:4 12:72:4',
    '0:79:2 2:77:2 4:79:2 6:82:2 8:79:4 12:77:2 14:74:2', '0:73:2 2:76:2 4:81:4 8:80:2 10:81:2 12:76:4',
    '0:81:2 2:84:2 4:81:2 6:77:2 8:81:4 12:84:4', '0:84:2 2:79:2 4:76:2 6:79:2 8:84:4 12:79:4',
    '0:82:2 2:79:2 4:77:2 6:74:2 8:77:2 10:79:2 12:82:4', '0:81:2 2:76:2 4:73:2 6:76:2 8:81:2 10:76:2 12:73:2 14:69:2'
  ].map((b) => b.split(' ').map((n) => { const [s, m, l] = n.split(':').map(Number); return { s, m, l }; }));
  const COUNTER = [[2, 1, 2], [6, 2, 2], [10, 1, 2], [14, 0, 2]];

  function now() { return ctx.currentTime; }

  function tone(dest, type, freq, t0, dur, vol, o) {
    o = o || {};
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.slide), t0 + dur);
    const a = o.attack || 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(dur, a + 0.01));
    let out = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); out = f; }
    out.connect(g); g.connect(dest);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  function noise(dest, t0, dur, vol, o) {
    o = o || {};
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noiseBuf; src.loop = true; f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 1000, t0);
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t0 + dur);
    if (o.attack) { g.gain.setValueAtTime(0.0001, t0); g.gain.linearRampToValueAtTime(vol, t0 + o.attack); }
    else g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t0, Math.random() * 0.2); src.stop(t0 + dur + 0.02);
  }

  A.init = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.55; musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
      jingleBus = ctx.createGain(); jingleBus.gain.value = 0.7; jingleBus.connect(master);
      const len = 22050;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      for (const n of ['kick', 'hat', 'snare', 'bass', 'chord', 'lead', 'counter', 'power', 'lumen', 'wyrm', 'boss']) {
        layer[n] = ctx.createGain(); layer[n].gain.value = 0; layer[n].connect(musicBus);
      }
      treadGain = ctx.createGain(); treadGain.gain.value = 0; treadGain.connect(sfxBus);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 220; f.connect(treadGain);
      treadSrc = ctx.createBufferSource(); treadSrc.buffer = noiseBuf; treadSrc.loop = true; treadSrc.connect(f); treadSrc.start();
      timer = setInterval(schedule, 25);
      applyLayers();
    } catch (e) { ctx = null; }
  };

  A.isMuted = () => muted;
  A.toggleMute = function () {
    muted = !muted;
    try { localStorage.setItem('ry_muted', muted ? '1' : '0'); } catch (e) { /* ignore */ }
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.8, now(), 0.02);
    if (track) track.el.muted = muted;
    return muted;
  };

  function applyLayers() {
    if (!ctx) return;
    const d = danger, c = (v) => Math.max(0, Math.min(1, v));
    let t;
    if (track) t = { kick: 0, hat: 0, snare: 0, bass: 0, chord: 0, lead: 0, counter: 0, power: 0 };
    else if (mode === 'game' || mode === 'boss') t = { kick: 0.3 + 0.7 * c(d * 4), hat: 0.4 + 0.6 * c(d * 3), snare: c((d - 0.2) * 3), bass: 0.75, chord: c((d - 0.1) * 3), lead: c((d - 0.3) * 3), counter: c((d - 0.55) * 3), power: powerOn ? 1 : 0 };
    else if (mode === 'title') t = { kick: 0, hat: 0.45, snare: 0, bass: 0.55, chord: 0, lead: 0.85, counter: 0.6, power: 0 };
    else t = { kick: 0, hat: 0, snare: 0, bass: 0, chord: 0, lead: 0, counter: 0, power: 0 };
    t.lumen = !track && mode === 'game' && lumenOn ? 1 : 0;
    t.wyrm = !track && mode === 'game' && wyrmOn ? 1 : 0;
    t.boss = !track && mode === 'boss' ? 1 : 0;
    for (const n in layer) layer[n].gain.setTargetAtTime(t[n], now(), n === 'power' ? 0.25 : n === 'lumen' ? 0.6 : 0.35);
  }

  A.music = function (m) {
    if (m === mode) return;
    mode = m; step = 0;
    if (ctx) { nextTime = now() + 0.06; applyLayers(); }
  };
  // extra high-energy layer while the Colossus is unfolded
  A.setPower = function (on) {
    if (on === powerOn) return;
    powerOn = on;
    if (ctx) { powerUntil = now() + 1.8; applyLayers(); }
  };
  // extra shimmering layer while the Lumen is formed (see audio_lumen.js)
  A.setLumen = function (on) {
    if (on === lumenOn) return;
    lumenOn = on;
    if (ctx) { lumenUntil = now() + 3; applyLayers(); }
  };
  // extra stalking bass and woodblock layer while the Wyrm is formed (see audio_wyrm.js)
  A.setWyrm = function (on) {
    if (on === wyrmOn) return;
    wyrmOn = on;
    if (ctx) { wyrmUntil = now() + 2.5; applyLayers(); }
  };
  A.setDanger = function (d) {
    if (Math.abs(d - danger) < 0.02) return;
    danger = d; applyLayers();
  };

  function schedule() {
    if (!ctx || !mode || ctx.state !== 'running') return;
    if (nextTime < now()) nextTime = now() + 0.03;
    while (nextTime < now() + 0.1) { playStep(step, nextTime); nextTime += STEP; step = (step + 1) % 256; }
  }

  function playStep(s, t) {
    const bar = s >> 4, i = s & 15, ch = CHORDS[PROG[bar]], title = mode === 'title';
    // percussion
    if (i === 0 || i === 8 || (!title && bar % 2 === 1 && i === 14)) tone(layer.kick, 'sine', 150, t, 0.13, 0.9, { slide: 45 });
    if (i === 4 || i === 12) noise(layer.snare, t, 0.12, 0.5, { type: 'bandpass', freq: 1900 }), tone(layer.snare, 'triangle', 190, t, 0.08, 0.35);
    if (bar % 4 === 3 && i >= 14) noise(layer.snare, t, 0.06, 0.4, { type: 'bandpass', freq: 2400 });
    if (i % 2 === 0) noise(layer.hat, t, 0.035, i % 4 === 0 ? 0.28 : 0.16, { type: 'highpass', freq: 7000 });
    // bass: oom-pah
    const r = ch.root;
    if (i === 0) tone(layer.bass, 'triangle', mtof(r), t, STEP * 3.5, 0.7);
    else if (i === 4) tone(layer.bass, 'triangle', mtof(r + 7), t, STEP * 2.5, 0.55);
    else if (i === 8) tone(layer.bass, 'triangle', mtof(r), t, STEP * 3.5, 0.7);
    else if (i === 12) tone(layer.bass, 'triangle', mtof(bar % 4 === 3 ? r + 4 : r + 7), t, STEP * 2.5, 0.55);
    else if (i === 14 && bar % 2 === 1) tone(layer.bass, 'triangle', mtof(r + 12), t, STEP * 1.5, 0.4);
    // chord stabs on the off-beats
    if (i === 6 || i === 14) for (const n of ch.stab) tone(layer.chord, 'square', mtof(n), t, STEP * 1.4, 0.07, { lp: 1800 });
    // lead
    for (const n of LEAD[bar]) {
      if (n.s !== i) continue;
      const dur = n.l * STEP * 0.92;
      if (title) {
        tone(layer.lead, 'sine', mtof(n.m + 12), t, dur + 0.15, 0.22);
        tone(layer.lead, 'sine', mtof(n.m + 24), t, dur * 0.5, 0.06);
      } else tone(layer.lead, 'square', mtof(n.m - (mode === 'boss' ? 12 : 0)), t, dur, 0.1, { lp: mode === 'boss' ? 1500 : 2600 });
    }
    // power layer: sixteenth arpeggio and doubled drums
    if (!title && (powerOn || t < powerUntil)) {
      const arp = [0, 1, 2, 1, 2, 1, 0, 2], oct = (i >> 3) ? 24 : 12;
      tone(layer.power, 'sawtooth', mtof(ch.stab[arp[i & 7]] + oct), t, STEP * 0.9, 0.055, { lp: 3400 });
      if (i % 4 === 0 || i === 10) tone(layer.power, 'sine', 120, t, 0.1, 0.8, { slide: 42 });
      if (i === 4 || i === 12) noise(layer.power, t, 0.1, 0.4, { type: 'bandpass', freq: 2600 });
      if (i === 10 || i === 15) noise(layer.power, t, 0.05, 0.25, { type: 'bandpass', freq: 3200 });
      if (i % 2 === 1) noise(layer.power, t, 0.03, 0.14, { type: 'highpass', freq: 8000 });
    }
    if (!title && (lumenOn || t < lumenUntil) && A.lumenStep) A.lumenStep(layer.lumen, ch, i, t);
    if (!title && (wyrmOn || t < wyrmUntil) && A.wyrmStep) A.wyrmStep(layer.wyrm, ch, i, t);
    if (!title && mode === 'boss' && A.bossStep) A.bossStep(layer.boss, ch, i, bar, t);
    // counter-melody
    for (const [cs, ci, cl] of COUNTER) if (cs === i) tone(layer.counter, 'triangle', mtof(ch.stab[ci] + 12), t, cl * STEP, 0.16);
  }

  function play(notes, vol) {
    if (!ctx) return;
    const t0 = now() + 0.02;
    for (const [dt, m, dur, type] of notes) tone(jingleBus, type || 'square', mtof(m), t0 + dt, dur, vol || 0.16, { lp: 3000 });
  }
  const JINGLES = {
    intro: [[0, 62, 0.12], [0.14, 65, 0.12], [0.28, 69, 0.12], [0.42, 74, 0.4], [0.42, 65, 0.4, 'triangle'], [0.9, 72, 0.1], [1.0, 74, 0.5]],
    clear: [[0, 67, 0.1], [0.11, 72, 0.1], [0.22, 76, 0.1], [0.33, 79, 0.45], [0.33, 64, 0.45, 'triangle'], [0.85, 84, 0.5]],
    dead: [[0, 69, 0.18], [0.2, 65, 0.18], [0.4, 62, 0.18], [0.6, 57, 0.6, 'sawtooth']],
    gameover: [[0, 62, 0.3], [0.35, 58, 0.3], [0.7, 55, 0.3], [1.05, 50, 1.1, 'sawtooth'], [1.05, 43, 1.1, 'triangle']],
    victory: [[0, 72, 0.14], [0.16, 76, 0.14], [0.32, 79, 0.14], [0.48, 84, 0.3], [0.85, 79, 0.14], [1.0, 84, 0.14], [1.16, 88, 0.7], [1.16, 72, 0.7, 'triangle'], [1.9, 91, 0.9]],
    extraLife: [[0, 79, 0.08, 'sine'], [0.08, 84, 0.08, 'sine'], [0.16, 88, 0.08, 'sine'], [0.24, 91, 0.3, 'sine'], [0.5, 96, 0.4, 'sine']]
  };
  A.jingle = function (name) { if (JINGLES[name]) play(JINGLES[name], name === 'extraLife' ? 0.2 : 0.16); };

  function throttle(name, ms) {
    const t = now() * 1000;
    if (last[name] && t - last[name] < ms) return false;
    last[name] = t; return true;
  }

  A.sfx = function (name, o) {
    if (!ctx || muted || ctx.state !== 'running') return;
    o = o || {};
    const t = now() + 0.005, B = sfxBus;
    switch (name) {
      case 'fire': {
        if (!throttle('fire' + o.kind, 30)) return;
        const k = o.kind || 'basic';
        if (A.e2Fire && A.e2Fire(k, B, t)) return;
        if (k === 'player') { tone(B, 'square', 520, t, 0.09, 0.2, { slide: 160, lp: 3000 }); noise(B, t, 0.05, 0.15, { type: 'highpass', freq: 3000 }); }
        else if (k === 'mortar') { tone(B, 'sine', 160, t, 0.25, 0.45, { slide: 60 }); noise(B, t, 0.12, 0.25, { freq: 600 }); }
        else if (k === 'fast' || k === 'fan') tone(B, 'sawtooth', 700, t, 0.07, 0.16, { slide: 280, lp: 3500 });
        else if (k === 'boss') { tone(B, 'sawtooth', 300, t, 0.2, 0.3, { slide: 70, lp: 2200 }); noise(B, t, 0.1, 0.2, { freq: 1500 }); }
        else if (k === 'bank') tone(B, 'triangle', 900, t, 0.14, 0.2, { slide: 400 });
        else if (k === 'tiny') tone(B, 'square', 800, t, 0.05, 0.1, { slide: 500, lp: 3000 });
        else tone(B, 'square', 380, t, 0.12, 0.2, { slide: 110, lp: 2400 });
        break;
      }
      case 'ricochet': if (throttle('ric', 40)) { tone(B, 'triangle', 1500, t, 0.05, 0.14, { slide: 900 }); } break;
      case 'cancel': tone(B, 'square', 900, t, 0.06, 0.15, { slide: 300 }); noise(B, t, 0.06, 0.2, { type: 'highpass', freq: 4000 }); break;
      case 'explosion':
        if (o.small) { noise(B, t, 0.3, 0.5, { freq: 1400, freqEnd: 200 }); tone(B, 'sine', 120, t, 0.25, 0.5, { slide: 40 }); }
        else { noise(B, t, 0.6, 0.8, { freq: 2200, freqEnd: 120 }); tone(B, 'sine', 90, t, 0.5, 0.8, { slide: 28 }); }
        break;
      case 'tankDestroyed': noise(B, t, 0.5, 0.7, { freq: 1800, freqEnd: 150 }); tone(B, 'sine', 110, t, 0.4, 0.7, { slide: 32 }); break;
      case 'mineLaid': tone(B, 'square', 300, t, 0.05, 0.15); tone(B, 'square', 200, t + 0.07, 0.07, 0.15); break;
      case 'mineBeep': tone(B, 'square', 1250 + (o.urgency || 0) * 500, t, 0.05, 0.1); break;
      case 'mortarLaunch': tone(B, 'sine', 400, t, 0.9, 0.2, { slide: 1500, attack: 0.1 }); break;
      case 'mortarLand': noise(B, t, 0.25, 0.7, { freq: 500, freqEnd: 80 }); tone(B, 'sine', 80, t, 0.3, 0.8, { slide: 30 }); break;
      case 'deflect': if (throttle('def', 60)) { tone(B, 'square', 1800, t, 0.25, 0.14, { slide: 1700 }); tone(B, 'triangle', 2700, t, 0.2, 0.12); } break;
      case 'wallBreak': if (throttle('wb', 60)) noise(B, t, 0.18, 0.4, { freq: 3000, freqEnd: 400 }); break;
      case 'bossHit': tone(B, 'sawtooth', 220, t, 0.3, 0.35, { slide: 80 }); noise(B, t, 0.2, 0.5, { freq: 2000, freqEnd: 300 }); break;
      case 'ui': tone(B, 'square', 660, t, 0.06, 0.15); tone(B, 'square', 990, t + 0.06, 0.09, 0.15); break;
      case 'tick': if (throttle('tick', 40)) tone(B, 'triangle', 880, t, 0.04, 0.1, { slide: 1200 }); break;
      case 'deny': tone(B, 'square', 170, t, 0.12, 0.14, { slide: 120, lp: 900 }); break;
      case 'transform':
        noise(B, t, 0.85, 0.6, { type: 'bandpass', freq: 250, freqEnd: 4200, attack: 0.6 });
        tone(B, 'sawtooth', 110, t, 0.8, 0.22, { slide: 880, attack: 0.55, lp: 2400 });
        tone(B, 'triangle', 220, t, 0.8, 0.2, { slide: 1760, attack: 0.6 });
        for (const [f, v] of [[146.8, 0.2], [220, 0.18], [293.7, 0.18], [440, 0.1]]) tone(B, 'sawtooth', f, t + 0.72, 0.9, v, { lp: 3600 });
        tone(B, 'sine', 73.4, t + 0.72, 1.0, 0.5); tone(B, 'sine', 1760, t + 0.74, 0.7, 0.07);
        noise(B, t + 0.72, 0.5, 0.5, { freq: 2600, freqEnd: 200 });
        break;
      case 'foldback':
        noise(B, t, 0.4, 0.5, { type: 'bandpass', freq: 3600, freqEnd: 260 });
        tone(B, 'sawtooth', 700, t, 0.4, 0.18, { slide: 90, lp: 2200 });
        tone(B, 'sine', 90, t + 0.3, 0.2, 0.5, { slide: 50 });
        break;
      case 'superMissile':
        tone(B, 'square', 300, t, 0.07, 0.16, { slide: 2200, lp: 4000 });
        noise(B, t + 0.07, 0.05, 0.9, { type: 'highpass', freq: 5000 });
        tone(B, 'triangle', 1800, t + 0.07, 0.06, 0.3, { slide: 400 });
        noise(B, t + 0.09, 0.9, 1.0, { freq: 2400, freqEnd: 50 });
        tone(B, 'sine', 80, t + 0.09, 0.8, 1.0, { slide: 24 });
        tone(B, 'sine', 44, t + 0.12, 1.5, 0.7, { slide: 26 });
        tone(B, 'sawtooth', 160, t + 0.09, 0.35, 0.3, { slide: 40, lp: 900 });
        break;
      case 'jump':
        tone(B, 'sine', 140, t, 0.3, 0.5, { slide: 600 });
        noise(B, t, 0.3, 0.35, { type: 'bandpass', freq: 400, freqEnd: 2600, attack: 0.1 });
        break;
      case 'land':
        tone(B, 'sine', 100, t, 0.45, 0.9, { slide: 28 });
        noise(B, t, 0.35, 0.8, { freq: 900, freqEnd: 70 });
        tone(B, 'triangle', 320, t, 0.1, 0.25, { slide: 90 });
        break;
      case 'teleport':
        tone(B, 'sine', 2000, t, 0.12, 0.18, { slide: 260 });
        noise(B, t, 0.1, 0.3, { type: 'highpass', freq: 5000 });
        tone(B, 'sine', 260, t + 0.1, 0.16, 0.2, { slide: 2200 });
        tone(B, 'triangle', 1500, t + 0.24, 0.1, 0.18, { slide: 700 });
        break;
      case 'grappleFire':
        tone(B, 'square', 260, t, 0.12, 0.16, { slide: 1500, lp: 3500 });
        noise(B, t, 0.12, 0.3, { type: 'bandpass', freq: 2500, freqEnd: 800 });
        break;
      case 'reel': if (throttle('reel', 70)) { tone(B, 'sawtooth', 420 + (o.k || 0) * 500, t, 0.14, 0.08, { slide: 700 + (o.k || 0) * 600, lp: 2600 }); } break;
      case 'clank':
        tone(B, 'square', 1250, t, 0.14, 0.2, { slide: 1180, lp: 4500 });
        tone(B, 'square', 1870, t, 0.1, 0.14, { slide: 1700, lp: 5000 });
        noise(B, t, 0.08, 0.5, { type: 'highpass', freq: 3500 });
        tone(B, 'sine', 110, t, 0.16, 0.45, { slide: 50 });
        break;
      case 'pipLost': tone(B, 'triangle', 820, t, 0.2, 0.3, { slide: 220 }); noise(B, t, 0.12, 0.4, { freq: 2200, freqEnd: 300 }); break;
      case 'pipGain': tone(B, 'sine', 660, t, 0.08, 0.2); tone(B, 'sine', 990, t + 0.07, 0.14, 0.2); break;
      default: if (A.expSfx && name.startsWith('exp')) A.expSfx(name, o); else if (A.lumenSfx && name.startsWith('lumen')) A.lumenSfx(name, o); else if (A.wyrmSfx && name.startsWith('wyrm')) A.wyrmSfx(name, o); else if (A.svSfx && name.startsWith('sv')) A.svSfx(name, o); else if (A.e2Sfx && name.startsWith('e2')) A.e2Sfx(name, o); break;
    }
  };

  A.setTread = function (v) {
    if (treadGain) treadGain.gain.setTargetAtTime(muted ? 0 : v * 0.12, now(), 0.08);
  };

  // ---------- custom soundtrack ----------
  const TRACK_VOL = 0.5;
  A.onTrackFail = null;

  function withDb(fn) {
    try {
      const req = indexedDB.open('ricochet-yard', 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('kv'); };
      req.onsuccess = () => { try { fn(req.result); } catch (e) { /* ignore */ } };
      req.onerror = () => {};
    } catch (e) { /* IndexedDB unavailable: session only */ }
  }
  function dbPut(blob, name) { withDb((db) => { db.transaction('kv', 'readwrite').objectStore('kv').put({ blob, name }, 'track'); }); }
  function dbDel() { withDb((db) => { db.transaction('kv', 'readwrite').objectStore('kv').delete('track'); }); }

  function dropTrack() {
    if (!track) return;
    try { track.el.pause(); track.el.removeAttribute('src'); URL.revokeObjectURL(track.url); } catch (e) { /* ignore */ }
    track = null; trackPending = false;
    applyLayers();
  }
  function failTrack(t) {
    if (track !== t) return;
    dropTrack(); dbDel();
    if (A.onTrackFail) A.onTrackFail();
  }

  A.trackName = () => (track ? track.name : null);

  A.setTrack = function (blob, name, persist) {
    dropTrack();
    try {
      const url = URL.createObjectURL(blob), el = new Audio();
      const t = track = { el, url, name: name || 'track' };
      el.loop = true; el.volume = TRACK_VOL; el.muted = muted; el.preload = 'auto';
      el.addEventListener('error', () => failTrack(t));
      el.src = url;
      if (persist !== false) dbPut(blob, t.name);
      applyLayers();
      A.syncTrack(wantTrack);
    } catch (e) { track = null; if (A.onTrackFail) A.onTrackFail(); }
  };

  A.clearTrack = function () { if (!track) return; dropTrack(); dbDel(); };

  A.restoreTrack = function () {
    withDb((db) => {
      const get = db.transaction('kv').objectStore('kv').get('track');
      get.onsuccess = () => { const v = get.result; if (v && v.blob && !track) A.setTrack(v.blob, v.name, false); };
    });
  };

  A.syncTrack = function (want) {
    wantTrack = want;
    if (!track) return;
    const t = track, el = t.el;
    if (!want) { if (!el.paused) el.pause(); return; }
    if (!el.paused || trackPending) return;
    trackPending = true;
    try {
      const p = el.play();
      if (p && p.then) p.then(() => { trackPending = false; }, (e) => {
        trackPending = false;
        if (!e || e.name !== 'NotAllowedError' && e.name !== 'AbortError') failTrack(t);
      });
      else trackPending = false;
    } catch (e) { trackPending = false; failTrack(t); }
  };

  A.dispose = function () { if (timer) clearInterval(timer); };
  A.kit = { tone, noise, now, mtof, throttle, STEP, get ctx() { return ctx; }, get sfxBus() { return sfxBus; }, get noiseBuf() { return noiseBuf; } };
})();
