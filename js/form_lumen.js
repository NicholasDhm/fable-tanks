(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const L = RY.Lumen, RL = RY.RenderLumen || {}, AL = RY.AudioLumen || {};  // the sim tests load the sim side only

  RY.Forms.register({
    id: 'lumen', name: 'Lumen', key: 'KeyG', order: 20, color: '#d85cf0', lockMax: RY.LU.LOCK, config: RY.LU,
    sim: {
      init: L.init, room: L.room, expPost: L.expPost, tick: L.tick, update: L.update, owns: L.owns,
      enter: L.enter, exit: L.exit, hit: L.absorb, busy: L.busy, untouchable: L.untouchable, canLeave: L.canLeave, lock: L.lock
    },
    render: {
      reset: RL.reset, consume: RL.consume, update: RL.update, owns: RL.owns, drawPlayer: RL.drawPlayer, drawLeaving: RL.drawLeaving,
      drawFloor: RL.drawFloor, drawAbove: RL.drawAbove, drawScreen: RL.drawScreen, reticle: RL.reticle, gauges: RL.gauges,
      icon: RL.icon, tabIcon: RL.tabIcon, howtoArt: RL.howtoArt
    },
    audio: AL,
    hud: { slots: RL.slots, iconColor: '#3a2a8a', costColor: '#6a45c8', tint: 'rgba(123,79,214,0.22)' },
    howto: {
      title: "DIRECTOR'S CUT  -  G: the Lumen", artX: 22, artY: 62, minHeight: 160,
      lines: [
        ['Hold click', 'Lumen Lance: charge, then sweep a beam'], ['Space', 'Comet Dash, burning trail'], ['Right-click', 'Time Fold: enemies at 20% speed'], ['Shift / E', 'Starfall: 8 homing darts'],
        ['', 'Energy: aura deflects a shell for 12, a blast costs 40, the beam drains 22/s.'],
        ['', 'Empty energy collapses the form (6 s lockout). +10 per kill, 14/s regen.'],
        ['', 'Colossus: 3 armour pips that regrow. Mines arm after 1 s, kill anything in 2 cells, you too.']
      ]
    }
  });
})();
