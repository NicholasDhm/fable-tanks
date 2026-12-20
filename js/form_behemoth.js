(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const B = RY.Behemoth, RB = RY.RenderBehemoth || {}, AB = RY.AudioBehemoth || {};  // the sim tests load the sim side only

  RY.Forms.register({
    id: 'behemoth', name: 'Reefjaw', key: 'KeyB', order: 40, color: '#f0a63a', lockMax: RY.BH.LOCK, config: RY.BH,
    sim: {
      init: B.init, room: B.room, expPost: B.expPost, tick: B.tick, update: B.update, owns: B.owns,
      enter: B.enter, exit: B.exit, hit: B.hit, busy: B.busy, untouchable: B.untouchable, canLeave: B.canLeave, lock: B.lock
    },
    render: {
      reset: RB.reset, consume: RB.consume, update: RB.update, owns: RB.owns, drawPlayer: RB.drawPlayer, drawLeaving: RB.drawLeaving,
      drawFloor: RB.drawFloor, drawAbove: RB.drawAbove, drawScreen: RB.drawScreen, reticle: RB.reticle, gauges: RB.gauges, noMarks: RB.noMarks,
      icon: RB.icon, tabIcon: RB.tabIcon, howtoArt: RB.howtoArt
    },
    audio: AB,
    hud: { slots: RB.slots, iconColor: '#12455a', costColor: '#c27a14', tint: 'rgba(240,166,58,0.16)' },
    howto: {
      title: "DIRECTOR'S CUT  -  B: the Reefjaw", artX: 70, artY: 62, minHeight: 170,
      lines: [
        ['Hold click', 'Tide Beam: charge from tail to jaws, then sweep the beam'],
        ['Space', 'Dive / surface: swim 4x faster, untouchable, then Breach (breaks walls above)'],
        ['Right-click', 'Bellow: stuns every tank within 5 cells (land only)'],
        ['', 'Health is 5 coral trees: a hit knocks one off, one regrows every 6 s.'],
        ['', 'No plates left folds you back to the tank (6 s lockout). Land speed is slow on purpose.'],
        ['', 'Underwater you pass under tanks, mines, pits and walls (not the border). Surfacing breaks the walls above you. Breath lasts 5 s.']
      ]
    }
  });
})();
