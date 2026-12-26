(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};

  // Player forms (Director's Cut): registry plus the dispatch the shared files call.
  // A form is registered once with RY.Forms.register(def); see "Adding a form" in README.md.
  const TANK = 'tank', LEAVE_TICKS = 20;
  const list = [], byId = {}, byCode = {};
  let version = 0;

  const call = (f, fn, ...a) => (f && fn ? fn(...a) : undefined);
  const keyLabel = (code) => (/^Key[A-Z]$/.test(code) ? code.slice(3) : /^Digit\d$/.test(code) ? code.slice(5) : code);

  function register(def) {
    if (!def || typeof def.id !== 'string' || !/^[a-z][a-z0-9]*$/.test(def.id)) throw new Error('form id must be lowercase letters and digits');
    if (def.id === TANK || /^(exp|sv)/.test(def.id)) throw new Error(`form id "${def.id}" is reserved`);
    if (!def.key) throw new Error(`form "${def.id}" needs a key (KeyboardEvent.code)`);
    const other = byCode[def.key];
    if (other && other.id !== def.id) throw new Error(`key ${def.key} already belongs to form "${other.id}"`);
    unregister(def.id);
    const f = Object.assign({ name: def.id, order: 100, color: '#cfd8e8', config: {}, inline: false }, def);
    f.sim = Object.assign({}, def.sim); f.render = Object.assign({}, def.render); f.audio = Object.assign({}, def.audio); f.hud = Object.assign({}, def.hud);
    f.keyLabel = def.keyLabel || keyLabel(def.key);
    list.push(f); byId[f.id] = f; byCode[f.key] = f;
    list.sort((a, b) => a.order - b.order);
    if (f.howto && RY.HowTo) RY.HowTo.register({ id: 'form:' + f.id, title: f.howto.title, order: 12 + f.order * 0.3, draw: (c, x, y, w) => drawHowTo(f, c, x, y, w) });
    version++;
    return f;
  }

  function unregister(id) {
    const f = byId[id];
    if (!f) return;
    list.splice(list.indexOf(f), 1); delete byId[id]; if (byCode[f.key] === f) delete byCode[f.key];
    if (RY.HowTo) RY.HowTo.unregister('form:' + id);
    version++;
  }

  // How to Play: heading, keyed lines beside a reserved art box, then notes across the full width
  const ART = { w: 124, h: 96 };
  function drawHowTo(f, c, x, y, w) {
    const h = f.howto, HT = RY.HowTo, keyed = h.lines.filter((l) => l[0]), notes = h.lines.filter((l) => !l[0]), art = f.render.howtoArt;
    HT.heading(c, h.title, x, y);
    let ry = y + 36;
    for (const l of keyed) ry += HT.line(c, l[0], l[1], x, ry, w - (art ? ART.w : 0));
    if (art) ry = Math.max(ry, y + 26 + ART.h);
    ry += 4;
    for (const l of notes) ry += HT.note(c, l[1], x, ry, w);
    if (art) {
      c.save(); c.beginPath(); c.rect(x + w - ART.w + 6, y + 18, ART.w - 6, ART.h + 8); c.clip();
      c.translate(x + w - ART.w / 2 + 3 + (h.artDx || 0), y + 22 + ART.h / 2 + (h.artDy || 0)); c.scale(h.artK || 1, h.artK || 1);
      art(c); c.restore();
    }
    return ry - y + 10;
  }

  // events and sfx names that start with a form's id belong to that form (longest id wins)
  function owner(type) {
    let best = null;
    for (const f of list) if (type.startsWith(f.id) && (!best || f.id.length > best.id.length)) best = f;
    return best;
  }

  const external = () => list.filter((f) => !f.inline);
  const director = (sim) => sim.mode === 'director' && sim.players && sim.players.length === 1;

  // ---------- sim ----------
  function init(sim, p) { p.morph = null; for (const f of list) call(f, f.sim.init, sim, p); }
  function room(sim) { for (const f of list) call(f, f.sim.room, sim); }
  function expPost(sim, p) { for (const f of list) call(f, f.sim.expPost, sim, p); }
  function tick(sim, p, inp) {
    for (const f of list) if (!f.inline) call(f, f.sim.tick, sim, p, inp);
    if (p.morph && ++p.morph.t >= p.morph.dur) p.morph = null;
  }
  function busy(p) { for (const f of list) if (f.sim.busy && f.sim.busy(p)) return true; return false; }
  function untouchable(p) { for (const f of list) if (f.sim.untouchable && f.sim.untouchable(p)) return true; return false; }
  function absorb(sim, p, src) { const f = byId[p.form]; return !!(f && f.sim.hit && f.sim.hit(sim, p, src)); }
  function blastHit(sim, p, x, y, r) { const f = byId[p.form]; return !!(f && f.sim.blastHit && f.sim.blastHit(sim, p, x, y, r)); }
  function shellHit(sim, s) {
    const p = sim.player, f = p && byId[p.form];
    return !!(f && f.sim.shellHit && f.sim.shellHit(sim, s));
  }
  const lockOf = (f, p) => (f.sim.lock ? f.sim.lock(p) : 0);

  // lets the form that owns this tick run its own update; true = the tick is consumed
  function update(sim, p, inp) {
    if (p !== sim.player || !director(sim)) return false;
    for (const f of list) if (f.sim.update && f.sim.owns && f.sim.owns(p)) { f.sim.update(sim, p, inp); return true; }
    return false;
  }

  // pressing a form's key: into that form, back to the tank when it is the current form, or straight across
  function switchTo(sim, p, key) {
    const td = key === TANK ? null : byId[key];
    if (key !== TANK && !td) return false;
    if (!director(sim) || p !== sim.player) return false;
    const from = p.form, fd = byId[from], to = key === from ? TANK : key;
    if (busy(p)) return false;
    if (fd && fd.sim.canLeave && !fd.sim.canLeave(sim, p)) return false;
    const target = to === TANK ? null : byId[to];
    if (target) {
      if (target.sim.canEnter && !target.sim.canEnter(sim, p, from)) return false;
      const lk = lockOf(target, p);
      if (lk > 0) { sim.events.push({ type: target.id + 'Deny', x: p.x, y: p.y, lock: lk }); return false; }
    }
    if (fd) fd.sim.exit(sim, p, to);
    p.form = to;
    if (fd && target) p.morph = { from, to, t: 0, dur: LEAVE_TICKS };
    if (target) target.sim.enter(sim, p, from);
    return true;
  }

  // ---------- input ----------
  const byKey = (code) => byCode[code] || null;

  // ---------- render ----------
  function renderOwner(p) {
    for (const f of list) if (!f.inline && f.render.owns && f.render.owns(p)) return f;
    return null;
  }
  const each = (name, ...a) => { for (const f of list) if (f.render[name]) f.render[name](...a); };
  function consume(e, sim) { const f = owner(e.type); if (f && f.render.consume) { f.render.consume(e, sim); return true; } return false; }
  function drawLeaving(ctx, p, sim) {
    const m = p.morph, f = m && byId[m.from];
    if (f && f.render.drawLeaving && !(f.render.owns && f.render.owns(p))) f.render.drawLeaving(ctx, p, m.t / m.dur, sim);
  }
  function reticle(ctx, p, mx, my) { for (const f of list) if (f.render.reticle && f.render.reticle(ctx, p, mx, my)) return true; return false; }
  function noMarks(t) { for (const f of list) if (f.render.noMarks && f.render.noMarks(t)) return true; return false; }
  function gauges(ctx, p) { const f = byId[p.form] || renderOwner(p); if (f && f.render.gauges) f.render.gauges(ctx, p); }

  // ---------- audio ----------
  function sfx(name, o) { const f = owner(name); if (f && f.audio.sfx) { f.audio.sfx(name, o); return true; } return false; }
  function hitStop(e) { const f = owner(e.type); return (f && f.audio.hitStop && f.audio.hitStop[e.type]) || 0; }
  const looping = {};
  // once per frame: the active form's music layer and loops; loops that were running get one call with on = false
  function audioFrame(A, sim, on) {
    const p = sim && sim.player, act = on && p && p.alive && p.form !== TANK ? byId[p.form] : null;
    A.setForm(act ? act.id : null);
    for (const f of list) {
      const lp = f.audio.loops;
      if (!lp) continue;
      if (f === act) { lp(sim, p, true); looping[f.id] = true; }
      else if (looping[f.id]) {
        if (on && p && p.alive && f.audio.persist && f.audio.persist(sim, p)) lp(sim, p, true);
        else { lp(sim, p, false); looping[f.id] = false; }
      }
    }
  }
  function quiet() { for (const f of list) if (f.audio.loops) { f.audio.loops(null, null, false); looping[f.id] = false; } }
  function silence(A) { A.setForm(null); quiet(); }
  const musicLayers = () => list.filter((f) => f.audio.music && f.audio.music.step);

  RY.Forms = {
    TANK, register, unregister, get: (id) => byId[id] || null, list: () => list.slice(), byKey, owner,
    get version() { return version; },
    init, room, expPost, tick, busy, untouchable, absorb, blastHit, shellHit, update, switchTo,
    lock: (id, p) => (byId[id] ? lockOf(byId[id], p) : 0),
    renderOwner,
    reset: () => each('reset'), consume, updateRender: (sim) => each('update', sim),
    drawFloor: (ctx, sim) => each('drawFloor', ctx, sim), drawAbove: (ctx, sim) => each('drawAbove', ctx, sim), drawScreen: (ctx, sim) => each('drawScreen', ctx, sim),
    drawLeaving, reticle, noMarks, gauges,
    sfx, hitStop, audioFrame, quiet, silence, musicLayers
  };
})();
