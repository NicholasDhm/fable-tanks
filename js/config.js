(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};

  RY.CFG = {
    COLS: 26, ROWS: 16, CELL: 40, HUD: 48,
    TILE: { FLOOR: 0, WALL: 1, BREAK: 2, PIT: 3 },
    LIVES: 3, EXTRA_LIFE_EVERY: 4,
    MINE: { arm: 60, fuse: 540, trigger: 52, blast: 80, r: 7 },
    MORTAR_BLAST: 38, MORTAR_FLIGHT: 72,
    GRACE: 60,
    LEGEND: { S: 'sentry', D: 'drifter', T: 'twin', K: 'sapper', L: 'lobber', M: 'mirror', B: 'bulwark', C: 'charger', X: 'splitter', W: 'warden' },
    // danger weight per hostile type, used to drive adaptive music
    DANGER: { sentry: 0.5, drifter: 0.6, twin: 0.8, sapper: 0.8, lobber: 0.8, mirror: 0.9, bulwark: 0.9, charger: 1, splitter: 0.8, mite: 0.3, warden: 2 }
  };

  // Director's Cut: durations in ticks (60/s), distances in px
  RY.DC = {
    XF_DUR: 66, XF_SLOW: 30, XF_RING: 44, XF_BACK: 2, SLOW: 0.3, SPEED: 1.35, RING_R: 120, SCALE: 2.2,
    ARMOR: 3, ARMOR_REGEN: 240, HIT_IFRAMES: 36,
    MISSILE: { cd: 60, radius: 88, dmg: 2, delay: 5 },
    JUMP: { dur: 42, dist: 160, height: 64, radius: 64, cd: 40 },
    TELE: { cd: 30, grace: 12, anim: 24 },
    GRAPPLE: { range: 560, out: 28, retract: 40, reel: 11, cd: 60 }
  };

  // the Lumen (key G): ticks at 60/s, distances in px, energy in points
  RY.LU = {
    XF_DUR: 78, XF_SLOW: 30, XF_RING: 52, XF_BACK: 3, XF_FROM_COL: 30, COL_FROM_LUMEN: 36, SPEED: 1.25,
    EN_MAX: 100, EN_REGEN: 14 / 60, EN_KILL: 10, AURA_R: 44, DEFLECT: 12, BLAST: 40, LOCK: 360, IFRAMES: 90,
    LANCE: { charge: 54, min: 20, drain: 22 / 60, turn: (100 * Math.PI / 180) / 60, half: 14, wall: 12, boss: 9, cd: 36, slowCharge: 0.4, slowFire: 0.5, nose: 36 },
    DASH: { dist: 200, dur: 15, cost: 15, cd: 72, trail: 90, trailR: 8 },
    FOLD: { dur: 210, k: 0.2, cost: 35, cd: 600 },
    STAR: { n: 8, cost: 30, cd: 240, blast: 30 }
  };

  // the Wyrm (key H): ticks at 60/s, distances in px
  RY.WY = {
    XF_DUR: 72, XF_SLOW: 30, XF_RING: 52, XF_BACK: 3, XF_FROM: 30, SPEED: 1.2,
    SEGS: 8, SP: 34, SEG_R: 11, HIT_IFRAMES: 24, REGROW: 180, LOCK: 360, IFRAMES: 90,
    LOOP_MIN: 136, PASS: 60, CONTACT_BOSS: 30,
    BURROW: { speed: 1.4, breath: 240, refill: 180, min: 40, redive: 30 },
    ERUPT: { r: 72, dmg: 2 },
    SPIT: { flight: 30, r: 52, life: 240, burn: 18, boss: 30, cd: 72, max: 3, height: 96 },
    WHIP: { dur: 21, r: 120, cd: 180, fuse: 30, fling: 7 },
    HOLE: { dur: 180, r: 100, cd: 480, swallow: 11, boss: 60 }
  };

  // Survival mode: ticks at 60/s, distances in px
  RY.SV = {
    BREATHER: 180, PORTAL: 72, PORTAL_GAP: 18, RISE: 40, CLEAR_T: 100, MIN_DIST: 200,
    SCRAP_LIFE: 480, PICK_R: 24, MAGNET_R: 56, MAGNET_PER: 44, COMBO_T: 150, COMBO_STEP: 0.25, COMBO_MAX: 16,
    REGROW_EVERY: 3, REGROW_T: 45, RAPID_T: 420, RAPID_K: 0.45, CLEAR_PER: 50, FLAWLESS_BASE: 100, FLAWLESS_PER: 20,
    BANK_BONUS: 25, MINE_BONUS: 20, BEST_N: 5
  };

  // Expeditions: ticks at 60/s, distances in px
  RY.EX = {
    LIVES: 3, ROOMS: 5, SLIDE: 30, DEATH: 90, KEY: 'ry_expeditions',
    GATE: { cycle: 300, charge: 120, fire: 48, danger: 70 },
    BARREL: { r: 12, blast: 74, chain: 5 },
    ICE: 0.045, BELT: 0.85,
    SLIDER: { dwell: 0.1, speed: 2.4 },
    PICK: { dur: 720, r: 15, speed: 1.4, ric: 2 },
    UNSEEN: { glint: 22 },
    BOSS: {
      face: 800, drum: { x: 800, y: 360, r: 50 }, cap: 2, shot: 1, mine: 2,
      vents: [{ id: 0, y0: 80, y1: 160 }, { id: 1, y0: 200, y1: 280 }, { id: 2, y0: 440, y1: 520 }],
      ring: { r0: 70, speed: 2.3, gap: 0.8, band: 7 },
      variants: [
        { id: 'salvo', name: 'Mk I', hp: 14, tag: 'five-shell salvos' },
        { id: 'roof', name: 'Mk II', hp: 18, tag: 'third emitter on the roof' },
        { id: 'drum', name: 'Mk III', hp: 22, tag: 'fast drum' }
      ]
    }
  };

  RY.LW = RY.CFG.COLS * RY.CFG.CELL;
  RY.LH = RY.CFG.ROWS * RY.CFG.CELL + RY.CFG.HUD;

  RY.PALETTE = {
    ink: '#141b2b', paper: '#f3e8c9', paperDark: '#cdbf96', white: '#fffaf0',
    coral: '#f26b3a', coralDark: '#b8431d', gold: '#e8b923', shadow: 'rgba(8,12,24,0.38)',
    confetti: ['#f26b3a', '#f3e8c9', '#e8b923', '#6fb7a8', '#e2674f', '#9fb8e8']
  };

  RY.DISTRICTS = [
    { name: 'Staple Row', floor: '#26344f', floor2: '#2b3a58', line: 'rgba(190,208,240,0.075)', wall: '#d9c9a0', wallTop: '#f3e8c9', wallSide: '#b9a77a', brk: '#e2674f', brkTop: '#f08a6c', brkSide: '#a8412e' },
    { name: 'Ink Marsh', floor: '#1f3d47', floor2: '#244753', line: 'rgba(180,235,230,0.075)', wall: '#d4d2a8', wallTop: '#eeeccb', wallSide: '#aeab7e', brk: '#e0705a', brkTop: '#f2937a', brkSide: '#a2432f' },
    { name: 'Glue Canyon', floor: '#3a3150', floor2: '#413757', line: 'rgba(220,200,245,0.075)', wall: '#dcc8a6', wallTop: '#f5e6cb', wallSide: '#b9a07a', brk: '#e56a55', brkTop: '#f48d78', brkSide: '#a7402f' },
    { name: 'Compass Citadel', floor: '#222844', floor2: '#272e4d', line: 'rgba(170,190,255,0.08)', wall: '#d6d2c4', wallTop: '#efece0', wallSide: '#aba698', brk: '#dd6450', brkTop: '#f08b78', brkSide: '#9f3d2d' }
  ];

  // speeds in px/tick, turn in rad/tick, cooldown in ticks
  const base = { r: 14, hp: 1, turn: 0.05, lead: 0, aimErr: 0.06, dodge: 0, keep: 0, ric: 1, maxShells: 2, burst: 'single', fire: 'direct', fireKind: 'basic' };
  const def = (o) => Object.assign({}, base, o);

  RY.TANKS = {
    player: def({ name: 'Player', color: '#f26b3a', dark: '#b8431d', r: 13, speed: 2.1, turn: 0, shellSpeed: 4.8, ric: 1, cooldown: 12, maxShells: 5, maxMines: 2, aimErr: 0, fireKind: 'player', tier: 0 }),
    sentry: def({ name: 'Sentry', color: '#d9a82b', dark: '#9a7510', speed: 0, turn: 0.018, shellSpeed: 3.2, ric: 1, cooldown: 150, maxShells: 1, aimErr: 0.04, move: 'static', fireKind: 'slow', tier: 1 }),
    drifter: def({ name: 'Drifter', color: '#8fb080', dark: '#5d7c52', speed: 1.0, turn: 0.04, shellSpeed: 3.8, ric: 1, cooldown: 110, maxShells: 2, aimErr: 0.12, lead: 0.2, dodge: 0.25, move: 'patrol', tier: 2 }),
    twin: def({ name: 'Twin', color: '#2fa3a0', dark: '#1b6b69', speed: 1.6, turn: 0.05, shellSpeed: 5.4, ric: 0, cooldown: 90, maxShells: 4, aimErr: 0.05, lead: 0.5, dodge: 0.5, move: 'chase', keep: 230, burst: 'twin', fireKind: 'fast', tier: 3 }),
    sapper: def({ name: 'Sapper', color: '#e8a21c', dark: '#2a2418', speed: 2.4, turn: 0.05, shellSpeed: 3.8, ric: 1, cooldown: 240, maxShells: 1, aimErr: 0.15, lead: 0.2, dodge: 0.4, move: 'sapper', keep: 110, maxMines: 3, tier: 3 }),
    lobber: def({ name: 'Lobber', color: '#8a4f93', dark: '#58305f', speed: 1.3, turn: 0.05, shellSpeed: 3, cooldown: 210, maxShells: 1, dodge: 0.3, move: 'kite', keepMin: 220, keepMax: 380, fire: 'mortar', fireKind: 'mortar', tier: 4 }),
    mirror: def({ name: 'Mirror', color: '#a8d6f0', dark: '#5d93b8', speed: 1.0, turn: 0.05, shellSpeed: 4.4, ric: 3, cooldown: 120, maxShells: 2, aimErr: 0.008, dodge: 0.2, move: 'mirror', bank: true, scan: 12, fireKind: 'bank', tier: 4 }),
    bulwark: def({ name: 'Bulwark', color: '#7c8794', dark: '#4a525c', r: 15, speed: 0.9, turn: 0.035, shellSpeed: 3.8, ric: 1, cooldown: 130, maxShells: 2, aimErr: 0.07, lead: 0.2, dodge: 0.1, move: 'chase', keep: 200, shield: 1.05, tier: 4 }),
    charger: def({ name: 'Charger', color: '#c4283c', dark: '#7c1020', speed: 3.0, turn: 0.08, shellSpeed: 4.6, ric: 0, cooldown: 80, maxShells: 3, aimErr: 0.05, dodge: 0.3, move: 'chase', keep: 0, burst: 'fan', fanRange: 200, fireKind: 'fan', tier: 4 }),
    splitter: def({ name: 'Splitter', color: '#a8cc3c', dark: '#6a8a1a', speed: 1.4, turn: 0.05, shellSpeed: 4.0, ric: 1, cooldown: 100, maxShells: 2, aimErr: 0.09, lead: 0.3, dodge: 0.3, move: 'chase', keep: 240, splits: true, tier: 3 }),
    mite: def({ name: 'Mite', color: '#c8e66a', dark: '#7c9a2a', r: 8, speed: 2.6, turn: 0.09, shellSpeed: 3.6, ric: 0, cooldown: 130, maxShells: 1, aimErr: 0.1, dodge: 0.2, move: 'chase', keep: 180, fireKind: 'tiny', tier: 2 }),
    warden: def({ name: 'Warden', color: '#3c3f48', dark: '#202228', r: 18, hp: 3, speed: 1.5, turn: 0.06, shellSpeed: 6.0, ric: 2, cooldown: 55, maxShells: 3, aimErr: 0.015, lead: 0.7, dodge: 0.85, move: 'chase', keep: 260, bank: true, scan: 24, maxMines: 2, boss: true, fireKind: 'boss', tier: 6 })
  };
  RY.TANKS.player2 = Object.assign({}, RY.TANKS.player, { name: 'Player 2', color: '#4fa8e0', dark: '#2a6a9a' });
})();
