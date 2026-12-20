(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const D = RY.Dragon, RD = RY.RenderDragon || {}, AD = RY.AudioDragon || {};  // the sim tests load the sim side only

  // the standard input has no held state for right click or Shift; the Dragon's breath and Wing Guard need both
  const I = RY.Input;
  if (I && I.playerInput && !I.dragonHeld) {
    const base = I.playerInput;
    I.dragonHeld = true;
    I.playerInput = function () {
      const inp = base.apply(this, arguments);
      inp.secondaryHeld = !!I.mouse.right;
      inp.shiftHeld = !!(I.down('ShiftLeft') || I.down('ShiftRight') || I.down('KeyE'));
      return inp;
    };
  }

  RY.Forms.register({
    id: 'dragon', name: 'Dragon', key: 'KeyJ', order: 40, color: '#e8452c', lockMax: RY.DG.LOCK, config: RY.DG,
    sim: {
      init: D.init, room: D.room, expPost: D.expPost, tick: D.tick, update: D.update, owns: D.owns,
      enter: D.enter, exit: D.exit, hit: D.hit, busy: D.busy, untouchable: D.untouchable, canLeave: D.canLeave, lock: D.lock
    },
    render: {
      reset: RD.reset, consume: RD.consume, update: RD.update, owns: RD.owns, drawPlayer: RD.drawPlayer, drawLeaving: RD.drawLeaving,
      drawFloor: RD.drawFloor, drawAbove: RD.drawAbove, drawScreen: RD.drawScreen, reticle: RD.reticle, gauges: RD.gauges,
      noMarks: RD.noMarks, icon: RD.icon, tabIcon: RD.tabIcon, howtoArt: RD.howtoArt
    },
    audio: AD,
    hud: { slots: RD.slots, iconColor: '#8a1f10', costColor: '#c8341c', tint: 'rgba(232,69,44,0.13)' },
    howto: {
      title: "DIRECTOR'S CUT  -  J: the Dragon", artX: 62, artY: 58, minHeight: 190,
      lines: [
        ['Click', 'Fire Shot: fireball, burning trail'],
        ['Hold right-click', 'Fire Breath: tanks burn 1 s, then fall'],
        ['Space', 'Take off / land, slam on landing'],
        ['Hold Shift / E', 'Wing Guard: bats shells away'],
        ['', 'Embers: 4 hearts, one regrows every 5 s.'],
        ['', 'Fire burns 3 s and never breaks walls.'],
        ['', 'Flying: click drops a bomb, breath strafes.']
      ]
    }
  });
})();
