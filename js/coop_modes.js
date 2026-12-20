(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, EX = RY.EX, SV = RY.SV, CP = RY.COOP, CN = RY.CoopNet, CELL = C.CELL, TT = C.TILE;
  const { Host, Guest, encEv, SNAP, IDLE_SNAP, TYPES, r1, r2, lerp } = CN;
  const S = () => RY.Sim, E = () => RY.Expedition, V = () => RY.Survival;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ZERO = { mx: 0, my: 0 };
  const MODES = ['campaign', 'exp', 'sv'];
  const BS = ['dormant', 'wake', 'fight', 'dying', 'dead'], VS = ['closed', 'opening', 'open', 'closing'], SH = ['closed', 'opening', 'open'], EST = ['play', 'complete', 'failed'];
  const SK = ['sweep', 'band', 'col'], PH = ['breather', 'active', 'clear', 'cards', 'dead'], SC = ['scrap', 'rapid'];
  const count = (m) => (m === 'exp' ? E().defs().length : V().ARENAS.length);
  const slotOf = (p) => p.slot || 0;
  const SLOW_FULL = 10;

  // ---------- host: lobby ----------
  Object.assign(Host.prototype, {
    chooseMode(i) { this.xsel[this.mode] = clamp(i, 0, count(this.mode) - 1); this.sendLobby(); },
    sendLobby() { this.ctl(['lobby', this.mode === 'campaign' ? this.sel : this.xsel[this.mode], this.mode === 'campaign' ? this.best : count(this.mode), this.mode]); },
    setMode(m) { if (MODES.includes(m) && m !== this.mode) { this.mode = m; this.sendLobby(); } },
    cur() { return this.mode === 'campaign' ? this.sel : this.xsel[this.mode]; },
    startRun() {
      if (this.mode === 'campaign') { this.startMission(this.sel); return true; }
      if (!this.connected) return false;
      if (this.mode === 'exp') this.expStart(this.xsel.exp); else this.svStart(this.xsel.sv);
      return true;
    },
    toLobby() {
      this.flushEv();
      this.sim = null; this.run = null; this.shop = null; this.kind = 'campaign'; this.paused = false; this.rec = null; this.epoch++;
      this.phase = 'lobby'; this.phaseT = 0;
      this.ctl(['phase', 'lobby', this.makeInfo()]);
      this.sendLobby();
      this.notes.push({ type: 'lobby' });
    },
    // the partner left mid-run: carry on solo, as Campaign co-op does
    dropPartner() {
      const sim = this.sim, p2 = sim && sim.players[1];
      if (p2) { sim.players.length = 1; sim.tanks = sim.tanks.filter((t) => t !== p2); }
      if (this.shop) this.shop.ready[1] = true;
    },
    modeMsg(m) { if (m[0] === 'pick') this.shopPick(1, m[1] | 0); },

    emitEvents(evs) {
      const sim = this.sim;
      for (const e of evs) {
        this.runStat(e);
        const enc = encEv(e);
        this.outEv.push([this.epoch, sim.tick, enc]);
        if (this.log) this.log.push(JSON.stringify([this.epoch, sim.tick, enc]));
      }
    },
    runStat(e) {
      const r = this.run, sim = this.sim;
      if (e.type === 'tankDestroyed') {
        if (e.team === 'e') { const w = r.ids.indexOf(e.by); if (w >= 0) this.pk[w]++; }
        else { const w = r.ids.indexOf(e.id); if (w >= 0) r.downs[w]++; }
      } else if (e.type === 'expPickup') {
        let best = -1, bd = 1e9;
        sim.players.forEach((p, i) => { const d = Math.hypot(p.x - e.x, p.y - e.y); if (d < bd) { bd = d; best = i; } });
        if (best >= 0) r.pickups[best]++;
      }
    },
    begin(kind, id, sim, extra) {
      this.epoch++; this.kind = kind; this.mission = id; this.sim = sim; this.endT = 0; this.paused = false; this.pk = [0, 0]; this.kills = {}; this.rec = null; this.shop = null;
      this.run = Object.assign({ kind, id, ids: sim.players.map((p) => p.id), downs: [0, 0], pickups: [0, 0], ri: 0 }, extra);
      this.phase = 'intro'; this.phaseT = 0;
      this.svKey = ''; this.svN = 0;
    },

    // ---------- Expeditions ----------
    expStart(ei) {
      this.flushEv();
      const sim = E().create(ei, { players: this.connected ? 2 : 1, seed: this.seed != null ? this.seed + this.epoch + 1 : undefined, invulnerable: this.invulnerable });
      this.begin('exp', ei, sim);
      this.lives = sim.exp.lives; this.cleared = 0;
      this.ctl(['run', { kind: 'exp', epoch: this.epoch, id: ei, pids: this.run.ids, lives: this.lives }]);
      this.notes.push({ type: 'run' });
      this.sendSnap();
    },
    expStep(inp) {
      const sim = this.sim, ex = sim.exp;
      E().update(sim, inp, this.p2input());
      this.emitEvents(sim.events);
      this.lives = ex.lives;
      const rm = sim.events.find((e) => e.type === 'expRoom');
      if (rm) this.roomChange(rm.how);
      if (ex.state !== 'play') {
        const won = ex.state === 'complete';
        if (++this.endT === 1) { this.ctl(['end', won ? 'won' : 'lost', this.makeInfo()]); this.notes.push({ type: 'end', status: won ? 'won' : 'lost', lives: ex.lives }); }
        if (this.endT >= (won ? 150 : 80)) this.setPhase(won ? 'victory' : 'gameover');
      }
      return true;
    },
    roomChange(how) {
      const ex = this.sim.exp;
      this.epoch++; this.run.ri = ex.ri;
      this.ctl(['room', { epoch: this.epoch, ri: ex.ri, how, dir: ex.slide ? ex.slide.dir : null, lives: ex.lives }]);
      this.notes.push({ type: 'room', how });
      this.sendSnap();
    },

    // ---------- Survival ----------
    svStart(arena) {
      this.flushEv();
      const seed = this.seed != null ? this.seed + this.epoch + 1 : (Math.random() * 4294967296) >>> 0;
      const sim = V().create(arena, seed, { coop: true, invulnerable: this.invulnerable });
      this.begin('sv', arena, sim);
      this.lives = 0; this.cleared = 0;
      this.ctl(['run', { kind: 'sv', epoch: this.epoch, id: arena, seed, pids: this.run.ids }]);
      this.notes.push({ type: 'run' });
      this.sendSnap();
    },
    svStep(inp) {
      const sim = this.sim, sv = sim.sv, ok = sim.status === 'play';
      S().step(sim, ok ? inp : ZERO, ok ? this.p2input() : ZERO);
      this.emitEvents(sim.events);
      this.cleared = sv.cleared;
      if (sv.phase === 'cards' && !this.shop) this.openShop();
      if (sim.status === 'lost') {
        if (++this.endT === 1) { this.ctl(['end', 'lost', this.makeInfo()]); this.notes.push({ type: 'end', status: 'lost', lives: 0 }); }
        if (this.endT >= 110) { this.setPhase('over'); this.recordRun(); }
      }
      return true;
    },
    // each living player gets an offer from the same pool as single-player, seeded per player
    openShop() {
      const sim = this.sim, sv = sim.sv, n = sim.players.length;
      const offers = [0, 1].map((i) => (i < n ? V().offer(V().mix(sv.seed, i + 1, 5), sv.wave, sv.pl[i].up) : []));
      sv.offers = offers[0];
      this.shop = { wave: sv.wave, offers, pick: [-1, -1], ready: offers.map((o, i) => !o.length || i >= n), left: CP.CARD_T };
      this.sendShop();
    },
    shopMsg() {
      const sh = this.shop, sv = this.sim.sv;
      return Object.assign({}, sh, { up: sv.pl.map((st) => Object.assign({}, st.up)), wallet: sv.pl.map((st) => st.score - st.spent), cost: CP.PICK_COST });
    },
    sendShop() { this.ctl(['shop', this.shopMsg()]); },
    shopPick(slot, idx) {
      const sh = this.shop, sim = this.sim;
      if (!sh || sh.ready[slot] || this.phase !== 'play') return false;
      const p = sim.players.find((q) => slotOf(q) === slot), offers = sh.offers[slot], st = sim.sv.pl[slot];
      if (!p || idx < 0 || idx >= offers.length || CP.PICK_COST > st.score - st.spent) return false;
      const id = offers[idx];
      st.up[id] = (st.up[id] || 0) + 1; st.picked.push(id); st.spent += CP.PICK_COST;
      V().applyStats(sim, p);
      sh.pick[slot] = idx; sh.ready[slot] = true;
      this.emitEvents([{ type: 'svPick', slot, id }]);
      this.sendShop();
      return true;
    },
    // both confirmed or the countdown ran out: dead players come back and the next wave begins
    endShop() {
      const sim = this.sim, sv = sim.sv;
      sim.events.length = 0;
      for (const p of sim.players) if (!p.alive) this.revive(p);
      this.shop = null; sv.offers = null;
      V().startWave(sim, sv.wave + 1);
      this.emitEvents(sim.events);
      this.ctl(['shop', null]);
    },
    revive(p) {
      const sim = this.sim, lead = sim.players.find((q) => q !== p && q.alive) || sim.player;
      Object.assign(p, { alive: true, hp: 1, iframes: CP.REVIVE_IFRAMES, vx: 0, vy: 0, cool: 0, mineCool: 0, recoil: 0 });
      E().placeBeside(sim, p, lead);
      sim.events.push({ type: 'coopRevive', x: p.x, y: p.y, slot: slotOf(p) });
    },
    recordRun() {
      const res = (this.info || {}).res;
      if (this.rec || !this.store || !res || !res.coop) return;
      this.rec = V().Board.record(this.store, res.arena, { score: res.score, wave: res.wave, date: V().dateStr(new Date()), p: res.pl.map((q) => q.score) }, true);
    },

    runTick(now, inp, confirm) {
      this.heartbeat(now);
      this.phaseT++;
      let stepped = false;
      switch (this.phase) {
        case 'intro': if (!this.paused && (this.phaseT >= 150 || (confirm && this.phaseT > 25))) this.setPhase('play'); break;
        case 'play':
          if (this.paused) break;
          if (this.shop) {
            const sh = this.shop;
            if (--sh.left <= 0 || sh.ready.every(Boolean)) { this.endShop(); stepped = true; }
          } else stepped = this.kind === 'exp' ? this.expStep(inp || {}) : this.svStep(inp || {});
          break;
        case 'victory': case 'gameover': case 'over': if (confirm && this.phaseT > 40) this.toLobby(); break;
        default: break;
      }
      this.sent++;
      const fast = this.phase === 'play' && !this.paused && !this.shop;
      if (this.sim && (fast ? this.sent % SNAP === 0 : this.sent % IDLE_SNAP === 0)) { this.flushEv(); this.sendSnap(); }
      return stepped;
    },

    // ---------- snapshot extras ----------
    xtra() { return this.kind === 'exp' ? this.expX() : this.svX(); },
    expX() {
      const sim = this.sim, ex = sim.exp, b = ex.boss;
      const stat = E().parseRoom(ex.def, ex.ri).pickups;
      let mask = 0;
      stat.forEach((k, i) => { if (ex.pickups.some((q) => q.x === (k.cx + 0.5) * CELL && q.y === (k.cy + 0.5) * CELL)) mask |= 1 << i; });
      return [ex.clock, ex.sl.map((s) => r1(s.pos)), ex.barrels.filter((q) => q.alive).map((q) => [q.id, r1(q.x), r1(q.y), q.fuse, q.fall]), mask,
        ex.shut ? [SH.indexOf(ex.shut.state), ex.shut.t] : 0, ex.back ? ex.back.t : 0, ex.beltOn ? 1 : 0, b ? bossOut(b) : 0,
        sim.players.map((p) => (p.pu ? [p.pu.triple | 0, p.pu.shield | 0, p.pu.speed | 0, p.pu.ric | 0] : 0)), [ex.lives, EST.indexOf(ex.state), ex.deadT]];
    },
    svX() {
      const sim = this.sim, sv = sim.sv, t = sim.tick;
      const queueN = sv.queue.reduce((a, g) => a + g.types.length, 0);
      const head = [sv.wave, PH.indexOf(sv.phase), sv.t, sv.score, sv.cleared, queueN];
      const pl = sim.players.map((p) => { const st = sv.pl[slotOf(p)]; return [st.score, st.combo, st.comboT, st.shield, st.rapidT, r2(p.def.speed)]; });
      const slow = [
        sv.scraps.map((s) => [s.id, Math.round(s.x), Math.round(s.y), s.v, SC.indexOf(s.kind), t - s.age, TYPES.indexOf(s.type), r2(s.rot || 0), s.by || 0]),
        sv.portals.map((q) => [q.id, TYPES.indexOf(q.type), q.lvl, t - q.t, q.x == null ? -1 : Math.round(q.x), q.y == null ? -1 : Math.round(q.y)]),
        sv.regrow.map((q) => [q.cx, q.cy, t - q.t])
      ];
      const key = JSON.stringify(slow);
      const same = key === this.svKey && ++this.svN < SLOW_FULL;
      if (!same) { this.svKey = key; this.svN = 0; }
      return [head, pl, same ? 0 : slow];
    }
  });

  const baseInfo = Host.prototype.makeInfo;
  Host.prototype.makeInfo = function () {
    const i = baseInfo.call(this), sim = this.sim;
    if (this.kind === 'exp' && sim) {
      const ex = sim.exp, won = ex.state === 'complete';
      Object.assign(i, { mode: 'exp', lives: ex.lives, cleared: won ? EX.ROOMS : Math.max(0, ex.best - 1), mission: ex.ei, kills: Object.assign({}, sim.kills), pk: this.pk.slice(),
        res: { ei: ex.ei, name: ex.def.name, boss: EX.BOSS.variants[ex.def.variant].name, won, ri: ex.best, ticks: ex.ticks, deaths: ex.deaths, downs: this.run.downs.slice(), pickups: this.run.pickups.slice() } });
    } else if (this.kind === 'sv' && sim) {
      const res = V().summary(sim);
      Object.assign(res, { name: V().ARENAS[res.arena].name, downs: this.run.downs.slice() });
      Object.assign(i, { mode: 'sv', lives: 0, cleared: res.cleared, mission: res.arena, kills: res.kills, pk: res.pl.map((q) => q.killTotal), res });
    }
    return i;
  };

  function bossOut(b) {
    return [BS.indexOf(b.state), b.t, b.hp, b.phase, b.hitT || 0, b.wakeT, b.dieT, r2(b.drum), Math.round(b.lane), r2(b.suck || 0), b.stagger,
      b.vents.map((v) => [VS.indexOf(v.state), r2(v.k), v.t, v.taken]),
      b.shots.map((s) => (s.kind === 'sweep' ? [s.id, 0, s.t, Math.round(s.y0), Math.round(s.y1)] : s.kind === 'band' ? [s.id, 1, s.t, Math.round(s.c), Math.round(s.c0)] : [s.id, 2, s.t, Math.round(s.x), 0])),
      b.rings.map((g) => [r1(g.r), r2(g.gaps[0]), r2(g.gaps[1]), g.id, g.hit ? 1 : 0]), b.shotId];
  }
  function bossIn(b, a) {
    Object.assign(b, { state: BS[a[0]], t: a[1], hp: a[2], phase: a[3], hitT: a[4], wakeT: a[5], dieT: a[6], drum: a[7] / 100, lane: a[8], suck: a[9] / 100, stagger: a[10], shotId: a[14] });
    a[11].forEach((q, i) => { const v = b.vents[i]; v.state = VS[q[0]]; v.k = q[1] / 100; v.t = q[2]; v.taken = q[3]; });
    b.shots = a[12].map((q) => Object.assign({ id: q[0], kind: SK[q[1]], t: q[2] }, q[1] === 0 ? { y0: q[3], y1: q[4] } : q[1] === 1 ? { c: q[3], c0: q[4] } : { x: q[3] }));
    b.rings = a[13].map((q) => ({ r: q[0] / 10, gaps: [q[1] / 100, q[2] / 100], id: q[3], hit: !!q[4] }));
  }

  // ---------- guest ----------
  const dead = () => ({ alive: false, x: 0, y: 0, r: 13, xf: 0 });
  // a throwaway simulation of the room: grid, gates, sliders, pickups, boss shell; the snapshots fill in what moves
  function shadowRoom(ei, ri) {
    const sim = E().create(ei, { seed: 1 });
    if (ri > 0) E().loadRoom(sim, ri, 'enter');
    sim.tanks = []; sim.shells = []; sim.mines = []; sim.mortars = []; sim.events = []; sim.players = []; sim.player = dead();
    return sim;
  }
  function svMirror(d) {
    const lv = V().arenaLevel(d.id);
    const sv = { arena: d.id, seed: d.seed, wave: 1, cleared: 0, phase: 'breather', t: 0, score: 0, scraps: [], portals: [], regrow: [], queue: [], plan: V().plan(d.seed, 1, CP.SV_SCALE), offers: null, coop: true, queueN: 0, pl: [V().mkPl(), V().mkPl()], breakables: lv.breakables };
    const m = { mission: 0, district: lv.district, grid: lv.grid, tanks: [], shells: [], mines: [], mortars: [], clones: [], lobs: [], events: [], status: 'play', tick: 0, player: dead(), players: [], mode: 'campaign', kills: {}, W: S().WPX, H: S().HPX, sv };
    RY.Forms.room(m);
    return m;
  }
  function snapOf(m) {
    const cl = new Map(m.tanks.map((t) => [t, Object.assign({}, t)]));
    return Object.assign({}, m, { tanks: m.tanks.map((t) => cl.get(t)), players: m.players.map((p) => cl.get(p) || p), player: cl.get(m.player) || m.player, exp: Object.assign({}, m.exp), shells: m.shells.slice(), mines: m.mines.slice(), mortars: [] });
  }

  const baseTick = Guest.prototype.tick;
  Object.assign(Guest.prototype, {
    tick(now, inp) {
      if (this.slideT > 0 && !this.paused) { this.slideT--; const sl = this.mirror && this.mirror.exp && this.mirror.exp.slide; if (sl && ++sl.t >= sl.dur) this.mirror.exp.slide = null; }
      if (this.shop && !this.paused && this.shop.left > 0) this.shop.left--;
      return baseTick.call(this, now, inp);
    },
    isFrozen() { return this.slideT > 0 || !!this.shop; },
    modeMsg(m) {
      switch (m[0]) {
        case 'run': this.onRun(m[1]); break;
        case 'room': this.onRoom(m[1]); break;
        case 'shop': this.onShop(m[1]); break;
        default: break;
      }
    },
    resetNet() {
      this.snaps = []; this.latest = -1; this.newest = -1; this.rt = -1; this.tobj = new Map(); this.pred = null; this.hist = []; this.off = { x: 0, y: 0 }; this.predDef = null; this.predPu = undefined;
    },
    onRun(d) {
      this.deliver(this.evq); this.evq = [];
      Object.assign(this, { kind: d.kind, epoch: d.epoch, pids: d.pids, lives: d.lives || 0, cleared: 0, mission: d.id, phase: 'intro', paused: false, endStatus: null, shop: null, slideT: 0, rec: null, ups: [{}, {}], xr: { ei: d.id, ri: 0, seed: d.seed, lastWave: 0 } });
      this.resetNet();
      this.mirror = d.kind === 'exp' ? shadowRoom(d.id, 0) : svMirror(d);
      this.notes.push({ type: 'run' });
    },
    onRoom(d) {
      this.deliver(this.evq); this.evq = [];
      const old = this.mirror, m = shadowRoom(this.xr.ei, d.ri);
      Object.assign(this, { epoch: d.epoch, lives: d.lives, endStatus: null });
      this.resetNet();
      this.xr.ri = d.ri;
      if (d.how === 'enter' && old) { m.exp.slide = { dir: d.dir, t: 0, dur: EX.SLIDE, snap: snapOf(old) }; this.slideT = EX.SLIDE; } else this.slideT = 0;
      this.mirror = m;
      this.notes.push({ type: 'room', how: d.how });
    },
    onShop(d) {
      const fresh = !d || !this.shop || this.shop.wave !== d.wave;
      this.shop = d;
      if (d) this.ups = d.up;
      if (fresh) this.notes.push({ type: 'shop', on: !!d });
    },
    pick(idx) { this.send('ctl', ['pick', idx]); },
    phaseHook(name) {
      if (name === 'lobby') { this.kind = 'campaign'; this.mirror = null; this.snaps = []; this.latest = -1; this.shop = null; this.slideT = 0; this.notes.push({ type: 'lobby' }); }
      else if (name === 'over') this.recordRun();
    },
    recordRun: Host.prototype.recordRun,
    modeBuild(A, B, k, rt) {
      const mir = this.mirror, xa = A.x, xb = B.x || xa, xn = k < 0.5 ? xa : xb;
      if (!xa || !xn) return;
      if (this.kind === 'exp') this.applyExp(mir, A, B, xa, xb, xn, k);
      else this.applySv(mir, A, B, xn, rt);
    },
    applyExp(mir, A, B, xa, xb, xn, k) {
      const ex = mir.exp, span = Math.max(1, B.tick - A.tick);
      ex.clock = Math.round(lerp(xa[0], xb[0], k));
      ex.sl.forEach((s, i) => { const a = xa[1][i], b = xb[1][i] == null ? a : xb[1][i]; s.pos = lerp(a, b, k) / 10; s.vel = (b - a) / 10 / span; });
      ex.barrels = xn[2].map((a) => ({ id: a[0], x: a[1] / 10, y: a[2] / 10, alive: true, fuse: a[3], fall: a[4] }));
      ex.pickups.forEach((q, i) => { q.taken = !(xn[3] & (1 << i)); });
      ex.pickups = ex.pickups.filter((q) => !q.taken);
      if (ex.shut && xn[4]) {
        ex.shut.state = SH[xn[4][0]]; ex.shut.t = xn[4][1];
        for (const [cx, cy] of ex.shut.cells) mir.grid[cy][cx] = ex.shut.state === 'closed' ? TT.WALL : TT.FLOOR;
      }
      if (ex.back) ex.back.t = xn[5];
      ex.beltOn = !!xn[6];
      if (ex.boss && xn[7]) bossIn(ex.boss, xn[7]);
      this.pids.forEach((id, i) => {
        const t = this.tobj.get(id), a = xn[8][i];
        if (t) t.pu = a ? { triple: a[0], shield: a[1], speed: a[2], ric: a[3] } : undefined;
        if (i === 1) this.predPu = a ? { triple: a[0], shield: a[1], speed: a[2], ric: a[3] } : undefined;
      });
      ex.lives = xn[9][0]; ex.state = EST[xn[9][1]]; ex.deadT = xn[9][2];
    },
    applySv(mir, A, B, xn, rt) {
      const sv = mir.sv, [hd, pl] = xn, tick = Math.round(rt);
      sv.wave = hd[0]; sv.phase = PH[hd[1]]; sv.t = hd[2]; sv.score = hd[3]; sv.cleared = hd[4]; sv.queueN = hd[5];
      if (this.xr.lastWave !== sv.wave) { this.xr.lastWave = sv.wave; sv.plan = V().plan(sv.seed, sv.wave, CP.SV_SCALE); }
      pl.forEach((q, i) => { Object.assign(sv.pl[i], { score: q[0], combo: q[1], comboT: q[2], shield: q[3], rapidT: q[4] }); if (i === 1) { this.predDef = Object.assign({}, RY.TANKS.player2, { speed: q[5] / 100 }); } });
      for (let i = 0; i < 2; i++) sv.pl[i].up = (this.ups && this.ups[i]) || {};
      // the slow lists are sent when they change; walk back to the newest snapshot that carried them
      let slow = null;
      for (let j = this.snaps.indexOf(A); j >= 0 && !slow; j--) if (this.snaps[j].x && this.snaps[j].x[2]) slow = this.snaps[j].x[2];
      if (!slow) return;
      sv.scraps = slow[0].map((a) => ({ id: a[0], x: a[1], y: a[2], v: a[3], kind: SC[a[4]], age: tick - a[5], life: SV.SCRAP_LIFE - (tick - a[5]), max: SV.SCRAP_LIFE, type: TYPES[a[6]], rot: a[7] / 100, by: a[8] })).filter((s) => s.life > 0);
      sv.portals = slow[1].map((a) => ({ id: a[0], type: TYPES[a[1]], lvl: a[2], t: tick - a[3], x: a[4] < 0 ? null : a[4], y: a[5] < 0 ? null : a[5] }));
      sv.regrow = slow[2].map((a) => ({ cx: a[0], cy: a[1], t: tick - a[2] }));
    }
  });
})();
