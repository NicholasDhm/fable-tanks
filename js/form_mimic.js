(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const M = RY.Mimic, RM = RY.RenderMimic || {}, AM = RY.AudioMimic || {};  // the sim tests load the sim side only

  // the wheel is a held key, which the standard input does not carry
  const I = RY.Input;
  if (I && I.playerInput && !I.mimicWheel) {
    const base = I.playerInput;
    I.mimicWheel = true;
    I.playerInput = function () {
      const inp = base.apply(this, arguments);
      inp.wheel = !!I.down('Tab');
      return inp;
    };
  }

  RY.Forms.register({
    id: 'mimic', name: 'Mimic', key: 'KeyT', order: 50, color: '#ff5fa2', lockMax: RY.MM.LOCK, config: RY.MM,
    sim: {
      init: M.init, room: M.room, tick: M.tick, update: M.update, owns: M.owns, enter: M.enter, exit: M.exit, hit: M.hit,
      busy: M.busy, untouchable: M.untouchable, canLeave: M.canLeave, lock: M.lock
    },
    render: {
      consume: RM.consume, owns: RM.owns, drawPlayer: RM.drawPlayer, drawLeaving: RM.drawLeaving, drawFloor: RM.drawFloor, drawScreen: RM.drawScreen,
      reticle: RM.reticle, gauges: RM.gauges, icon: RM.icon, tabIcon: RM.tabIcon, howtoArt: RM.howtoArt
    },
    audio: AM,
    hud: { slots: RM.slots, iconColor: '#a01f5c', tint: 'rgba(255,95,162,0.12)' },
    howto: {
      title: "DIRECTOR'S CUT  -  T: the Mimic", artK: 1,
      lines: [
        ['Hold Tab', 'The wheel: point at a tank, let go to become it'],
        ['Click', "That tank's weapon"],
        ['Space', "Its ability, or a mine if it has none"],
        ['', '23 shapes. Time crawls while the wheel is open.'],
        ['', '3 pips, one back every 5 s, shared by every shape. Out of pips folds you back (6 s).']
      ]
    }
  });
})();
