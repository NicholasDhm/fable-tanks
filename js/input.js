(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const keys = {};
  const oneShot = {};
  const mouse = { x: 520, y: 300, down: false, right: false, inside: false };
  let pendingForm = null;
  const BIND = {
    Enter: 'confirm', NumpadEnter: 'confirm', KeyP: 'pause', Escape: 'pause', KeyM: 'mute', KeyQ: 'quit', KeyE: 'shift'
  };
  const MULTI = {
    Space: ['mine', 'space'], Enter: ['enter'], NumpadEnter: ['enter'], ShiftLeft: ['shift'], ShiftRight: ['shift'], Escape: ['back'],
    ArrowUp: ['up'], KeyW: ['up'], ArrowDown: ['down'], KeyS: ['down'], ArrowLeft: ['left'], KeyA: ['left'], ArrowRight: ['right'], KeyD: ['right']
  };
  const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'Tab']);
  let canvas = null;

  function setMouse(e) {
    if (!canvas) return;
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / (r.width || 1)) * RY.LW;
    mouse.y = ((e.clientY - r.top) / (r.height || 1)) * RY.LH;
    mouse.inside = true;
  }

  RY.Input = {
    mouse,
    onKey: null,
    attach(cv) {
      canvas = cv;
      window.addEventListener('keydown', (e) => {
        if (GAME_KEYS.has(e.code) && e.preventDefault) e.preventDefault();
        if (e.repeat) return;
        if (RY.Audio) RY.Audio.init();
        keys[e.code] = true;
        const b = BIND[e.code];
        if (b) oneShot[b] = true;
        for (const n of MULTI[e.code] || []) oneShot[n] = true;
        const form = RY.Forms && RY.Forms.byKey(e.code);
        if (form) pendingForm = form.id;
        if (RY.Input.onKey) RY.Input.onKey(e.code);
      });
      window.addEventListener('keyup', (e) => { keys[e.code] = false; });
      window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; mouse.right = false; oneShot.blur = true; });
      cv.addEventListener('mousemove', setMouse);
      cv.addEventListener('mousedown', (e) => {
        setMouse(e);
        if (RY.Audio) RY.Audio.init();
        if (e.button === 2) { mouse.right = true; oneShot.mine = true; oneShot.secondary = true; }
        else { mouse.down = true; oneShot.confirm = true; oneShot.click = true; oneShot.primary = true; }
      });
      window.addEventListener('mouseup', (e) => { if (e.button === 2) mouse.right = false; else mouse.down = false; });
      cv.addEventListener('mouseleave', () => { mouse.inside = false; });
      const noMenu = (e) => { if (e.preventDefault) e.preventDefault(); };
      cv.addEventListener('contextmenu', noMenu);
      window.addEventListener('contextmenu', noMenu);
    },
    axis() {
      const x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      const y = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
      return { x, y };
    },
    firing() { return mouse.down; },
    down(code) { return !!keys[code]; },
    take(name) { const v = !!oneShot[name]; oneShot[name] = false; return v; },
    takeForm() { const f = pendingForm; pendingForm = null; return f; },
    // the one place the player's per-tick input is built; every game screen steps the sim with this
    playerInput() {
      const ax = RY.Input.axis(), m = mouse;
      return { mx: ax.x, my: ax.y, ax: m.x, ay: m.y - RY.CFG.HUD, fire: !!m.down, mine: RY.Input.take('mine'), primary: RY.Input.take('primary'), secondary: RY.Input.take('secondary'), space: RY.Input.take('space'), shift: RY.Input.take('shift'), spaceHeld: !!keys.Space, formKey: RY.Input.takeForm() };
    },
    clear() { for (const k in oneShot) oneShot[k] = false; pendingForm = null; }
  };
})();
