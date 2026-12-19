(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};

  function registry(onChange) {
    const list = [];
    return {
      list,
      add(it) {
        const i = list.findIndex((q) => q.id === it.id);
        if (i >= 0) list.splice(i, 1);
        list.push(it);
        list.sort((a, b) => (a.order || 0) - (b.order || 0));
        onChange();
      },
      remove(id) {
        const i = list.findIndex((q) => q.id === id);
        if (i >= 0) { list.splice(i, 1); onChange(); }
      }
    };
  }

  // Main-menu entries: enter() runs when chosen, badge() optionally returns right-aligned text.
  const menu = registry(() => {});
  RY.Menu = {
    register({ id, label, sub, order, enter, badge }) { menu.add({ id, label, sub: sub || '', order: order || 0, enter, badge }); },
    unregister: menu.remove,
    items() { return menu.list.slice(); },
    get(id) { return menu.list.find((q) => q.id === id); }
  };

  // How to Play sections: draw(ctx, x, y, w) draws from top y and returns the height used.
  let version = 0;
  const howto = registry(() => { version++; });
  RY.HowTo = {
    register({ id, title, order, draw }) { howto.add({ id, title, order: order || 0, draw }); },
    unregister: howto.remove,
    sections() { return howto.list.slice(); },
    get version() { return version; },
    // drawing helpers for sections; heading baseline is y + 14, rows start at y + 36
    heading(ctx, text, x, y) { RY.Render.text(ctx, text, x, y + 14, { size: 15, color: 'rgba(20,27,43,0.62)' }); },
    line(ctx, k, v, x, y) {
      RY.Render.text(ctx, k, x, y, { size: 14, color: RY.PALETTE.coralDark });
      RY.Render.text(ctx, v, x + 118, y, { size: 14, weight: 'normal', color: RY.PALETTE.ink });
    },
    note(ctx, text, x, y) { RY.Render.text(ctx, text, x, y, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.62)' }); }
  };
})();
