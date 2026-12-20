(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const C = RY.CFG, TOTAL = RY.LEVELS.length;
  const S = () => RY.Sim;

  // host sends a snapshot every SNAP ticks (30 Hz); the guest renders DELAY ticks (100 ms) behind the newest one
  const SNAP = 2, IDLE_SNAP = 15, DELAY = 6, PING_MS = 1000, TIMEOUT_MS = 8000, STALE_MS = 500, VERSION = 7;
  const TYPES = Object.keys(RY.TANKS), P2T = TYPES.indexOf('player2');
  // tank types registered after this file (an expedition's boss tank) are appended, so indices already in use never move
  const syncTypes = () => { if (TYPES.length !== Object.keys(RY.TANKS).length) for (const k of Object.keys(RY.TANKS)) if (!TYPES.includes(k)) TYPES.push(k); };
  const STATUS = ['play', 'won', 'lost'];
  const r1 = (v) => Math.round(v * 10), r2 = (v) => Math.round(v * 100);
  const lerp = (a, b, k) => a + (b - a) * k;
  const lerpAng = (a, b, k) => a + RY.Sim.wrap(b - a) * k;

  function encEv(e) {
    const o = {};
    for (const k in e) { const v = e[k]; o[k] = typeof v === 'number' ? Math.round(v * 100) / 100 : v; }
    return o;
  }

  // extra: mode-specific state (hazards, waves, shop) appended after the campaign fields, or null
  function encSnap(sim, epoch, ack, extra) {
    syncTypes();
    const tk = [], sh = [], mi = [], mo = [], cl = [], lb = [], E2 = RY.Enemies2;
    for (const t of sim.tanks) if (t.alive) {
      const row = [t.id, t.def === RY.TANKS.player2 || t.slot === 1 ? P2T : TYPES.indexOf(t.type), r1(t.x), r1(t.y), r2(t.hull), r2(t.turret), t.hp, Math.round(t.recoil * 20), r1(t.vx), r1(t.vy), t.level || 1, Math.round((t.vis == null ? 1 : t.vis) * 100), E2 ? E2.auxOut(t) : 0];
      if (t.rise != null || t.stk) row.push(t.rise != null ? Math.round(t.rise * 100) : null);
      if (t.stk) row.push(RY.Stickers.pack(t));
      tk.push(row);
    }
    for (const s of sim.shells) sh.push([s.id, r1(s.x), r1(s.y), r1(s.vx), r1(s.vy), s.team === 'p' ? 1 : 0].concat(E2 ? E2.shellOut(s) : [0, 0, 0]));
    for (const c of sim.clones || []) cl.push([c.id, c.owner, r1(c.x), r1(c.y), r2(c.hull), r2(c.turret), Math.round(c.recoil * 20)]);
    for (const l of sim.lobs || []) lb.push([Math.round(l.x), Math.round(l.y), Math.round(l.tx), Math.round(l.ty), Math.round(l.t), l.dur, l.bx != null ? Math.round(l.bx) : -1, l.bx != null ? Math.round(l.by) : -1, l.hop ? 1 : 0]);
    for (const m of sim.mines) mi.push([m.id, r1(m.x), r1(m.y), m.age]);
    for (const m of sim.mortars) mo.push([Math.round(m.x), Math.round(m.y), Math.round(m.tx), Math.round(m.ty), m.t, m.dur]);
    const out = ['s', epoch, sim.tick, ack, STATUS.indexOf(sim.status), tk, sh, mi, mo, cl, lb], e3 = RY.Enemies3 ? RY.Enemies3.snapOut(sim) : 0;
    if (extra || e3) out.push(extra || 0);
    if (e3) out.push(e3);
    return out;
  }

  function decSnap(m) {
    const tanks = new Map(), shells = new Map();
    for (const a of m[5]) tanks.set(a[0], { id: a[0], ti: a[1], x: a[2] / 10, y: a[3] / 10, hull: a[4] / 100, turret: a[5] / 100, hp: a[6], recoil: a[7] / 20, vx: a[8] / 10, vy: a[9] / 10, lvl: a[10] || 1, vis: (a[11] == null ? 100 : a[11]) / 100, aux: a[12] || 0, rise: a[13] == null ? undefined : a[13] / 100, stk: a[14] || 0 });
    for (const a of m[6]) shells.set(a[0], { id: a[0], x: a[1] / 10, y: a[2] / 10, vx: a[3] / 10, vy: a[4] / 10, team: a[5] ? 'p' : 'e', x2: [a[6] || 0, a[7] || 0, a[8] || 0] });
    const mines = m[7].map((a) => ({ id: a[0], x: a[1] / 10, y: a[2] / 10, age: a[3], alive: true }));
    const mortars = m[8].map((a) => ({ x: a[0], y: a[1], tx: a[2], ty: a[3], t: a[4], dur: a[5], alive: true }));
    const clones = (m[9] || []).map((a) => ({ id: a[0], owner: a[1], x: a[2] / 10, y: a[3] / 10, hull: a[4] / 100, turret: a[5] / 100, recoil: a[6] / 20 }));
    const lobs = (m[10] || []).map((a) => ({ x: a[0], y: a[1], tx: a[2], ty: a[3], t: a[4], dur: a[5], bx: a[6] >= 0 ? a[6] : null, by: a[6] >= 0 ? a[7] : null, hop: a[8] || 0, alive: true }));
    return { epoch: m[1], tick: m[2], ack: m[3], status: STATUS[m[4]] || 'play', tanks, shells, mines, mortars, clones, lobs, x: m[11] || null, e3: m[12] || null };
  }

  // ---------- shared link plumbing: ping/pong, timeout, close ----------
  // clock: optional real-time ms source so message callbacks between ticks are timed exactly
  function wire(s, link, clock) {
    s.link = link; s.connected = !!link; s.rtt = 0; s.lastRecv = 0; s.lastPing = -1e9; s.now = 0; s.notes = []; s.clock = clock || null;
    if (!link) return;
    link.onmessage = (k, m) => {
      const t = s.clock ? s.clock() : s.now;
      s.lastRecv = t;
      if (m[0] === 'ping') { s.send('ctl', ['pong', m[1]]); return; }
      if (m[0] === 'pong') { const r = t - m[1]; s.rtt = s.rtt ? s.rtt * 0.8 + r * 0.2 : r; s.rttLast = r; return; }
      s.onMsg(k, m);
    };
    link.onclose = () => s.drop('closed');
  }
  function heartbeat(s, now) {
    s.now = s.clock ? s.clock() : now;
    now = s.now;
    if (!s.connected) return;
    if (!s.lastRecv) s.lastRecv = now;
    if (now - s.lastPing >= PING_MS) { s.lastPing = now; s.send('ctl', ['ping', now]); }
    if (now - s.lastRecv > TIMEOUT_MS) s.drop('timeout');
  }
  const proto = {
    send(k, m) { return this.connected && this.link.send(k, m); },
    heartbeat(now) { heartbeat(this, now); },
    takeNotes() { const n = this.notes; this.notes = []; return n; },
    leave() { if (this.connected) { this.send('ctl', ['bye', 'quit']); this.connected = false; const l = this.link; setTimeout(() => l.close(), 300); } }
  };

  // ---------- host: runs the real simulation with two player tanks ----------
  function Host(link, o) {
    o = o || {};
    wire(this, link, o.clock);
    Object.assign(this, {
      code: o.code || '', seed: o.seed, phase: 'lobby', phaseT: 0, paused: false, pausedBy: 0, pauseWhy: '', lives: C.LIVES, cleared: 0, mission: 0, epoch: 0, sim: null,
      endT: 0, kills: {}, pk: [0, 0], mk: [0, 0], evSeq: 0, outEv: [], gin: null, ginAt: -1e9, used: { f: 0, m: 0 }, ack: 0, sent: 0, clearInfo: null, over: null,
      sel: 0, best: Math.max(1, o.best || 1), log: o.log ? [] : null, snapCount: 0, kind: 'campaign', mode: 'campaign', xsel: { exp: 0, sv: 0 }, run: null, shop: null, store: o.store || null
    });
    this.send('ctl', ['hello', { v: VERSION, code: this.code }]);
  }
  Object.assign(Host.prototype, proto, {
    role: 'host',
    onMsg(k, m) {
      switch (m[0]) {
        case 'i': if (!this.gin || m[1] > this.gin.seq) { this.gin = { seq: m[1], mx: m[2], my: m[3], dx: m[4], dy: m[5], fire: !!m[6], f: m[7], m: m[8] }; this.ginAt = this.now; } break;
        case 'hello':
          if (m[1].v !== VERSION) { this.over = 'version'; this.send('ctl', ['bye', 'version']); const l = this.link; this.connected = false; setTimeout(() => l.close(), 300); this.notes.push({ type: 'partnerLeft', why: 'version' }); }
          break;
        case 'pause': this.setPause(!!m[1], 2, m[2] || ''); break;
        case 'bye': this.over = 'partner'; this.drop('bye'); break;
        default: if (this.modeMsg) this.modeMsg(m); break;
      }
    },
    drop(why) {
      if (!this.connected) return;
      this.connected = false;
      try { this.link.close(); } catch (e) { /* ignore */ }
      if (this.kind !== 'campaign') this.dropPartner();
      const p2 = this.sim && this.sim.players[1];
      if (p2 && p2.alive) p2.alive = false;
      if (this.paused && this.pausedBy === 2) this.paused = false;
      this.notes.push({ type: 'partnerLeft', why });
    },
    ctl(m) { this.flushEv(); this.send('ctl', m); },
    choose(i) {
      if (this.mode !== 'campaign') { this.chooseMode(i); return; }
      this.sel = Math.max(0, Math.min(this.best - 1, i)); this.ctl(['lobby', this.sel, this.best, 'campaign']);
    },
    // what the end cards show; the guest holds the same object in `info`
    makeInfo() { return { lives: this.lives, cleared: this.cleared, mission: this.mission, info: this.clearInfo, kills: this.kills, pk: this.pk }; },
    startMission(i) {
      this.flushEv();
      this.epoch++; this.mission = i; this.endT = 0; this.mk = [0, 0]; this.paused = false;
      this.sim = S().create(i, { players: this.connected ? 2 : 1, seed: this.seed != null ? this.seed + this.epoch : undefined });
      if (this.invulnerable) this.sim.invulnerable = true;
      this.phase = 'intro'; this.phaseT = 0;
      this.ctl(['mission', { epoch: this.epoch, mission: i, lives: this.lives, cleared: this.cleared, pids: this.sim.players.map((p) => p.id) }]);
      this.notes.push({ type: 'mission' });
      this.sendSnap();
    },
    setPhase(name) {
      this.phase = name; this.phaseT = 0;
      this.ctl(['phase', name, this.makeInfo()]);
      this.notes.push({ type: 'phase', name });
    },
    setPause(on, who, why) {
      if (this.phase !== 'play' && this.phase !== 'intro') return;
      if (this.paused === on) return;
      this.paused = on; this.pausedBy = who; this.pauseWhy = why || '';
      this.ctl(['pause', on ? 1 : 0, who, this.pauseWhy]);
      this.notes.push({ type: 'pause', on });
    },
    quit() { this.ctl(['bye', 'quit']); this.over = 'quit'; const l = this.link; this.connected = false; if (l) setTimeout(() => l.close(), 300); },
    p2input() {
      const g = this.gin, p2 = this.sim.players[1];
      if (!g || !p2) return {};
      const fresh = this.now - this.ginAt <= STALE_MS && this.connected;
      const inp = { mx: fresh ? g.mx : 0, my: fresh ? g.my : 0, ax: p2.x + g.dx, ay: p2.y + g.dy, fire: fresh && (g.fire || g.f !== this.used.f), mine: g.m !== this.used.m };
      this.used.f = g.f; this.used.m = g.m; this.ack = g.seq;
      return inp;
    },
    step(inp) {
      const sim = this.sim;
      const i2 = this.p2input();
      S().step(sim, sim.status === 'play' ? inp : { mx: 0, my: 0 }, sim.status === 'play' ? i2 : { mx: 0, my: 0 });
      const ps = sim.players;
      for (const e of sim.events) {
        if (e.type === 'tankDestroyed' && e.team === 'e') {
          if (!e.again) this.kills[e.tankType] = (this.kills[e.tankType] || 0) + 1;
          const w = ps[0] && e.by === ps[0].id ? 0 : ps[1] && e.by === ps[1].id ? 1 : -1;
          if (w >= 0) { this.pk[w]++; this.mk[w]++; }
        }
        const enc = encEv(e);
        this.outEv.push([this.epoch, sim.tick, enc]);
        if (this.log) this.log.push(JSON.stringify([this.epoch, sim.tick, enc]));
      }
    },
    flushEv() {
      if (!this.outEv.length) return;
      if (this.connected) this.send('ctl', ['e', this.evSeq, this.outEv]);
      this.evSeq += this.outEv.length; this.outEv = [];
    },
    sendSnap() { if (this.sim && this.connected) { this.send('fast', encSnap(this.sim, this.epoch, this.ack, this.kind === 'campaign' ? null : this.xtra())); this.snapCount++; } },
    // one 60 Hz tick; inp is player 1's input. Returns true when the sim stepped (sim.events are fresh).
    tick(now, inp, confirm) {
      if (this.kind !== 'campaign') return this.runTick(now, inp, confirm);
      this.heartbeat(now);
      this.phaseT++;
      let stepped = false;
      const sim = this.sim;
      switch (this.phase) {
        case 'intro': if (!this.paused && (this.phaseT >= 150 || (confirm && this.phaseT > 25))) this.setPhase('play'); break;
        case 'play':
          if (this.paused) break;
          this.step(inp || {}); stepped = true;
          if (sim.status !== 'play') {
            if (++this.endT === 1) {
              const won = sim.status === 'won';
              if (won) {
                this.cleared++;
                const extra = this.cleared % C.EXTRA_LIFE_EVERY === 0;
                if (extra) this.lives++;
                this.clearInfo = { mission: this.mission, kills: Object.assign({}, sim.kills), mk: this.mk.slice(), extra };
              } else this.lives--;
              this.ctl(['end', sim.status, this.makeInfo()]);
              this.notes.push({ type: 'end', status: sim.status, lives: this.lives });
            }
            if (this.endT === 100) {
              if (sim.status === 'won') this.setPhase(this.mission + 1 >= TOTAL ? 'victory' : 'clear');
              else if (this.lives <= 0) this.setPhase('gameover');
              else this.startMission(this.mission);
            }
          }
          break;
        case 'clear': if ((confirm && this.phaseT > 40) || this.phaseT > 420) this.startMission(this.mission + 1); break;
        case 'gameover': case 'victory': if (confirm && this.phaseT > 40) { this.ctl(['bye', 'end']); this.over = 'end'; } break;
        default: break;
      }
      this.sent++;
      if (this.sim && (this.phase === 'play' && !this.paused ? this.sent % SNAP === 0 : this.sent % IDLE_SNAP === 0)) { this.flushEv(); this.sendSnap(); }
      return stepped;
    }
  });

  Object.defineProperty(Host.prototype, 'info', { get() { return this.makeInfo(); } });

  // ---------- guest: mirrors the host's state for the renderer; never runs game rules ----------
  function Guest(link, o) {
    o = o || {};
    wire(this, link, o.clock);
    Object.assign(this, {
      phase: 'lobby', paused: false, pausedBy: 0, pauseWhy: '', lives: C.LIVES, cleared: 0, mission: 0, epoch: 0, info: null, over: null, hostSel: 0, hostBest: 1, code: '',
      mirror: null, snaps: [], latest: -1, newest: -1, rt: -1, evq: [], nextSeq: 0, out: [], pids: [0, 0], tobj: new Map(),
      inSeq: 0, hist: [], pred: null, off: { x: 0, y: 0 }, fseq: 0, mseq: 0, endStatus: null,
      stats: { snaps: 0, stale: 0, evGap: 0, evDup: 0, events: 0 }, log: o.log ? [] : null, version: 0, kind: 'campaign', hostMode: 'campaign', store: o.store || null
    });
    this.send('ctl', ['hello', { v: VERSION }]);
  }
  Object.assign(Guest.prototype, proto, {
    role: 'guest',
    onMsg(k, m) {
      switch (m[0]) {
        case 's': this.onSnap(decSnap(m)); break;
        case 'e': {
          const list = m[2];
          for (let i = 0; i < list.length; i++) {
            const seq = m[1] + i;
            if (seq < this.nextSeq) { this.stats.evDup++; continue; }
            if (seq > this.nextSeq) this.stats.evGap++;
            this.nextSeq = seq + 1;
            this.evq.push(list[i]);
          }
          break;
        }
        case 'hello': this.version = m[1].v; this.code = m[1].code || ''; if (m[1].v !== VERSION) { this.over = 'version'; this.drop('version'); } break;
        case 'lobby': this.hostSel = m[1]; this.hostBest = m[2]; this.hostMode = m[3] || 'campaign'; break;
        case 'mission': this.kind = 'campaign'; this.onMission(m[1]); break;
        case 'phase': this.phase = m[1]; this.lives = m[2].lives; this.cleared = m[2].cleared; this.info = m[2]; this.paused = false; this.notes.push({ type: 'phase', name: m[1] }); if (this.phaseHook) this.phaseHook(m[1]); break;
        case 'end': this.endStatus = m[1]; this.lives = m[2].lives; this.cleared = m[2].cleared; this.info = m[2]; this.notes.push({ type: 'end', status: m[1], lives: m[2].lives }); break;
        case 'pause': this.paused = !!m[1]; this.pausedBy = m[2]; this.pauseWhy = m[3] || ''; this.notes.push({ type: 'pause', on: this.paused }); break;
        case 'bye': this.over = m[1] === 'end' ? 'end' : m[1] === 'version' ? 'version' : 'partner'; this.drop('bye'); break;
        default: if (this.modeMsg) this.modeMsg(m); break;
      }
    },
    drop(why) {
      if (!this.connected) return;
      this.connected = false;
      try { this.link.close(); } catch (e) { /* ignore */ }
      this.deliver(this.evq); this.evq = [];
      if (!this.over) this.over = 'lost';
      this.notes.push({ type: 'hostLeft', why });
    },
    deliver(list) {
      for (const [, , e] of list) {
        if (e.type === 'wallBreak' && this.mirror) this.mirror.grid[e.cy][e.cx] = C.TILE.FLOOR;
        else if (e.type === 'svRegrow' && this.mirror) this.mirror.grid[e.cy][e.cx] = C.TILE.BREAK;
        else if (this.mirror && this.mirror.exp && e.type.startsWith('exp')) RY.Expedition.guestEvent(this.mirror, e);
        this.out.push(e); this.stats.events++;
      }
      if (this.log) for (const x of list) this.log.push(JSON.stringify(x));
    },
    onMission(d) {
      this.deliver(this.evq); this.evq = [];
      const lv = RY.parseLevel(d.mission);
      this.epoch = d.epoch; this.mission = d.mission; this.lives = d.lives; this.cleared = d.cleared; this.pids = d.pids;
      this.phase = 'intro'; this.paused = false; this.endStatus = null;
      this.snaps = []; this.latest = -1; this.newest = -1; this.rt = -1; this.tobj = new Map(); this.pred = null; this.hist = []; this.off = { x: 0, y: 0 };
      const dead = { alive: false, x: 0, y: 0, r: 13, xf: 0 };
      this.mirror = { mission: d.mission, district: lv.district, grid: lv.grid, tanks: [], shells: [], mines: [], mortars: [], clones: [], lobs: [], events: [], status: 'play', tick: 0, player: dead, players: [], mode: 'campaign', kills: {}, W: S().WPX, H: S().HPX };
      RY.Forms.room(this.mirror);
      this.notes.push({ type: 'mission' });
    },
    onSnap(s) {
      if (s.epoch !== this.epoch || !this.mirror) { this.stats.stale++; return; }
      if (this.snaps.some((q) => q.tick === s.tick)) return;
      if (this.snaps.length && s.tick < this.snaps[0].tick) { this.stats.stale++; return; }
      this.stats.snaps++;
      this.snaps.push(s); this.snaps.sort((a, b) => a.tick - b.tick);
      if (this.snaps.length > 40) this.snaps.shift();
      if (s.tick > this.latest) { this.latest = s.tick; this.reconcile(s); }
      this.mirror.status = s.status;
    },
    ownId() { return this.pids[1] || 0; },
    move(t, mx, my) {
      const l = Math.hypot(mx, my);
      S().drive(this.mirror, t, l ? mx / l : 0, l ? my / l : 0, 1);
    },
    reconcile(s) {
      const st = s.tanks.get(this.ownId());
      if (!st) return;
      this.hist = this.hist.filter((h) => h.seq > s.ack);
      const def = this.predDef || RY.TANKS.player2;
      const c = { x: st.x, y: st.y, vx: st.vx, vy: st.vy, hull: st.hull, r: def.r, def, tread: 0, pu: this.predPu };
      for (const h of this.hist) this.move(c, h.mx, h.my);
      if (this.pred) {
        this.off.x += this.pred.x - c.x; this.off.y += this.pred.y - c.y;
        if (Math.hypot(this.off.x, this.off.y) > 48) this.off.x = this.off.y = 0;
        Object.assign(this.pred, { x: c.x, y: c.y, vx: c.vx, vy: c.vy, hull: c.hull });
      } else this.pred = c;
    },
    requestPause(on, why) { this.send('ctl', ['pause', on ? 1 : 0, why || '']); },
    // inp: { mx, my, ax, ay (world px), fire (held), click (edge), mine (edge) }. Returns the events to show this frame.
    tick(now, inp) {
      this.heartbeat(now);
      const mir = this.mirror;
      if (!mir) return this.drain();
      inp = inp || {};
      const live = this.phase === 'play' && !this.paused && !this.isFrozen();
      if (live && inp.click) this.fseq++;
      if (live && inp.mine) this.mseq++;
      const p = this.pred, mx = live ? inp.mx || 0 : 0, my = live ? inp.my || 0 : 0;
      const bx = p ? p.x + this.off.x : 0, by = p ? p.y + this.off.y : 0;
      const dx = inp.ax != null && p ? inp.ax - bx : this.lastAim ? this.lastAim[0] : 40, dy = inp.ay != null && p ? inp.ay - by : this.lastAim ? this.lastAim[1] : 0;
      this.lastAim = [dx, dy];
      this.inSeq++;
      this.send('fast', ['i', this.inSeq, mx, my, Math.round(dx), Math.round(dy), live && inp.fire ? 1 : 0, this.fseq, this.mseq]);
      if (p && live && this.latest >= 0) { this.hist.push({ seq: this.inSeq, mx, my }); this.move(p, mx, my); if (this.hist.length > 240) this.hist.shift(); }
      this.off.x *= 0.85; this.off.y *= 0.85;
      if (this.latest >= 0) {
        const target = this.latest - DELAY;
        if (this.rt < 0) this.rt = Math.max(this.snaps[0].tick, target);
        if (!this.paused) this.rt += 1;
        const err = target - this.rt;
        if (Math.abs(err) > 30) this.rt = target; else this.rt += err * 0.06;
        this.rt = Math.max(this.snaps[0].tick, Math.min(this.latest, this.rt));
        this.build(inp);
      }
      let n = 0;
      while (n < this.evq.length && (this.evq[n][0] < this.epoch || this.evq[n][1] <= this.rt)) n++;
      if (n) this.deliver(this.evq.splice(0, n));
      return this.drain();
    },
    drain() { const o = this.out; this.out = []; return o; },
    // interpolate the two snapshots around render tick rt into the mirror
    build(inp) {
      const mir = this.mirror, sn = this.snaps, rt = this.rt;
      let A = sn[0], B = sn[0];
      for (let i = 0; i < sn.length; i++) { if (sn[i].tick <= rt) A = sn[i]; if (sn[i].tick >= rt) { B = sn[i]; break; } B = sn[i]; }
      const span = B.tick - A.tick, k = span > 0 ? Math.max(0, Math.min(1, (rt - A.tick) / span)) : 1;
      mir.tick = rt;
      const tanks = [], own = this.ownId(), ids = new Set();
      const pick = (a, b) => (a && b ? 'both' : b ? (k >= 0.5 ? 'b' : null) : a ? (k < 0.5 ? 'a' : null) : null);
      for (const id of new Set([...A.tanks.keys(), ...B.tanks.keys()])) {
        const a = A.tanks.get(id), b = B.tanks.get(id), w = pick(a, b);
        if (!w) continue;
        const src = b || a;
        let t = this.tobj.get(id);
        if (!t) {
          syncTypes();
          const ty = TYPES[src.ti], p2 = src.ti === P2T, def = p2 ? RY.TANKS.player2 : RY.TANKS[ty];
          t = { id, type: p2 ? 'player' : ty, def, team: p2 || ty === 'player' ? 'p' : 'e', r: def.r, maxHp: def.hp, tread: 0, alive: true, xf: 0, z: 0, iframes: 0, x: src.x, y: src.y, level: 1, vis: 1 };
          this.tobj.set(id, t);
        }
        const ox = t.x, oy = t.y;
        if (w === 'both') {
          t.x = lerp(a.x, b.x, k); t.y = lerp(a.y, b.y, k); t.hull = lerpAng(a.hull, b.hull, k); t.turret = lerpAng(a.turret, b.turret, k);
          t.recoil = lerp(a.recoil, b.recoil, k); t.vx = lerp(a.vx, b.vx, k); t.vy = lerp(a.vy, b.vy, k); t.hp = b.hp;
        } else Object.assign(t, { x: src.x, y: src.y, hull: src.hull, turret: src.turret, recoil: src.recoil, vx: src.vx, vy: src.vy, hp: src.hp });
        if (id === own && this.pred) {
          const p = this.pred;
          t.x = p.x + this.off.x; t.y = p.y + this.off.y; t.hull = p.hull; t.vx = p.vx; t.vy = p.vy;
          if (inp.ax != null) t.turret = Math.atan2(inp.ay - t.y, inp.ax - t.x);
        }
        t.level = src.lvl; t.vis = src.vis; RY.Enemies2.auxIn(t, src.aux);
        if (src.rise != null) t.rise = src.rise; else delete t.rise;
        if (src.stk && RY.Stickers) t.stk = RY.Stickers.unpack(src.stk); else delete t.stk;
        t.tread += Math.hypot(t.x - ox, t.y - oy);
        tanks.push(t); ids.add(id);
      }
      for (const id of this.tobj.keys()) if (!ids.has(id)) this.tobj.get(id).alive = false;
      for (const t of tanks) t.alive = true;
      mir.tanks = tanks;
      const shells = [];
      for (const id of new Set([...A.shells.keys(), ...B.shells.keys()])) {
        const a = A.shells.get(id), b = B.shells.get(id), w = pick(a, b);
        if (!w) continue;
        const q = b || a, x2 = RY.Enemies2.shellIn(q.x2);
        if (w === 'both') shells.push(Object.assign({ id, x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), vx: b.vx, vy: b.vy, team: b.team, alive: true }, x2));
        else if (w === 'b') shells.push(Object.assign({ id, x: b.x - b.vx * (B.tick - rt), y: b.y - b.vy * (B.tick - rt), vx: b.vx, vy: b.vy, team: b.team, alive: true }, x2));
        else shells.push(Object.assign({ id, x: a.x + a.vx * (rt - A.tick), y: a.y + a.vy * (rt - A.tick), vx: a.vx, vy: a.vy, team: a.team, alive: true }, x2));
      }
      mir.shells = shells;
      const dt = Math.max(0, rt - A.tick);
      mir.mines = A.mines.map((m) => Object.assign({}, m, { age: Math.floor(m.age + dt) }));
      mir.mortars = A.mortars.map((m) => Object.assign({}, m, { t: Math.min(m.dur, m.t + dt) }));
      const cA = new Map(B.clones.map((c) => [c.id, c]));
      mir.clones = A.clones.map((c) => { const q = cA.get(c.id); return q ? { id: c.id, owner: c.owner, alive: true, r: 14, x: lerp(c.x, q.x, k), y: lerp(c.y, q.y, k), hull: lerpAng(c.hull, q.hull, k), turret: lerpAng(c.turret, q.turret, k), recoil: c.recoil, level: 1 } : Object.assign({ alive: true, r: 14, level: 1 }, c); });
      for (const c of mir.clones) { const o = this.tobj.get(c.owner); if (o) { c.level = o.level; c.type = o.type; c.def = o.def; c.team = 'e'; c.r = o.r; } }
      mir.lobs = A.lobs.map((m) => Object.assign({}, m, { t: Math.min(m.dur, m.t + dt) }));
      if (RY.Enemies3 && (A.e3 || B.e3 || mir.e3)) RY.Enemies3.snapIn(mir, A.e3, B.e3, k, this.tobj);
      mir.players = [this.tobj.get(this.pids[0]), this.tobj.get(this.pids[1])].filter(Boolean);
      mir.player = this.tobj.get(own) || mir.player;
      if (this.kind !== 'campaign') this.modeBuild(A, B, k, rt);
    },
    isFrozen() { return false; },
    ownAlive() { const t = this.tobj.get(this.ownId()); return !!(t && t.alive); },
    partnerAlive() { const t = this.tobj.get(this.pids[0]); return !!(t && t.alive); }
  });

  RY.CoopNet = { Host, Guest, encSnap, decSnap, encEv, SNAP, DELAY, IDLE_SNAP, TIMEOUT_MS, VERSION, TYPES, STATUS, r1, r2, lerp, lerpAng, wire };
})();
