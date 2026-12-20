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
    // drawing helpers for sections; heading baseline is y + 14, rows start at y + 36.
    // line and note take an optional column width: the text then wraps inside it; both return the height used
    heading(ctx, text, x, y) { RY.Render.text(ctx, text, x, y + 14, { size: 15, color: 'rgba(20,27,43,0.62)' }); },
    wrap(ctx, text, maxW, size, weight) {
      ctx.font = `${weight || 'bold'} ${size}px "Trebuchet MS", Verdana, sans-serif`;
      const out = [];
      let cur = '';
      for (const wd of String(text).split(' ')) { const t = cur ? cur + ' ' + wd : wd; if (cur && ctx.measureText(t).width > maxW) { out.push(cur); cur = wd; } else cur = t; }
      if (cur) out.push(cur);
      return out;
    },
    line(ctx, k, v, x, y, w) {
      RY.Render.text(ctx, k, x, y, { size: 14, color: RY.PALETTE.coralDark });
      const rows = w == null ? [v] : this.wrap(ctx, v, w - 118, 14, 'normal');
      rows.forEach((r, i) => RY.Render.text(ctx, r, x + 118, y + i * 17, { size: 14, weight: 'normal', color: RY.PALETTE.ink }));
      return 19 + (rows.length - 1) * 17;
    },
    note(ctx, text, x, y, w) {
      const rows = w == null ? [text] : this.wrap(ctx, text, w, 12, 'normal');
      rows.forEach((r, i) => RY.Render.text(ctx, r, x, y + i * 15, { size: 12, weight: 'normal', color: 'rgba(20,27,43,0.62)' }));
      return 17 + (rows.length - 1) * 15;
    }
  };
})();
