(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const W = RY.Wyrm, RW = RY.RenderWyrm || {}, AW = RY.AudioWyrm || {};  // the sim tests load the sim side only

  RY.Forms.register({
    id: 'wyrm', name: 'Wyrm', key: 'KeyH', order: 30, color: '#2fb88a', lockMax: RY.WY.LOCK, config: RY.WY,
    sim: {
      init: W.init, room: W.room, tick: W.tick, update: W.update, owns: W.owns,
      enter: W.enter, exit: W.exit, hit: W.hit, blastHit: W.nearBody, shellHit: W.shellHit,
      busy: W.busy, untouchable: W.untouchable, canLeave: W.canLeave, lock: W.lock
    },
    render: {
      reset: RW.reset, consume: RW.consume, update: RW.update, owns: RW.owns, drawPlayer: RW.drawPlayer, drawLeaving: RW.drawLeaving,
      drawFloor: RW.drawFloor, drawAbove: RW.drawAbove, reticle: RW.reticle, gauges: RW.gauges,
      icon: RW.icon, tabIcon: RW.tabIcon, howtoArt: RW.howtoArt
    },
    audio: AW,
    hud: { slots: RW.slots, iconColor: '#14634b', tint: 'rgba(47,184,138,0.16)' },
    howto: {
      title: "DIRECTOR'S CUT  -  H: the Wyrm", artX: 60, artY: 58, minHeight: 150,
      lines: [
        ['Passive', 'Constrict: cross your own body to snap the loop shut'],
        ['Hold Space', 'Burrow: untouchable, under walls; erupts on surfacing'],
        ['Click', 'Tail Whip: 360 deg sweep, clears shells, flings mines'],
        ['Right-click', 'Sinkhole: drags and swallows enemies at the cursor'],
        ['', 'Health is 8 body segments: a hit removes one, they regrow over time.'],
        ['', 'Body contact crushes tanks. Head only plus a hit folds you back (6 s).']
      ]
    }
  });
})();
