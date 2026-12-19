(function () {
  const RY = (typeof window !== 'undefined' ? window : globalThis).RY ||= {};
  const G = typeof window !== 'undefined' ? window : globalThis;

  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const PREFIX = 'ricochet-yard-';
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
  const ERR = {
    notfound: 'Room code not found. Check the code with your partner.',
    timeout: 'Timed out waiting for the host to answer.',
    failed: 'Connection failed. Some strict networks block direct connections: try another network (a phone hotspot often works).',
    signal: 'Could not reach the matchmaking server. Check your internet connection.',
    unsupported: 'This browser cannot make peer-to-peer connections.'
  };

  function randInt(n) {
    if (G.crypto && G.crypto.getRandomValues) { const a = new Uint32Array(1); G.crypto.getRandomValues(a); return a[0] % n; }
    return (Math.random() * n) | 0;
  }
  function randomCode(n) { let s = ''; for (let i = 0; i < (n || 6); i++) s += ALPHA[randInt(ALPHA.length)]; return s; }
  function cleanCode(s) { return String(s || '').toUpperCase().split('').filter((c) => ALPHA.includes(c)).join('').slice(0, 6); }

  // ---------- signalling: { open(id) -> Promise, send(type, dst, payload), close(), onmessage(msg), onclose(reason) } ----------
  // Minimal client for the public PeerJS server's WebSocket protocol. Only the room code and WebRTC session data are sent.
  function peerJsSignal(o) {
    o = o || {};
    const base = o.url || 'wss://0.peerjs.com/peerjs';
    const sig = { onmessage: null, onclose: null, id: null };
    let ws = null, hb = null, closed = false;
    sig.open = (id) => new Promise((resolve, reject) => {
      if (!G.WebSocket) { reject('signal'); return; }
      sig.id = id;
      let opened = false;
      const token = randomCode(10).toLowerCase();
      try { ws = new G.WebSocket(`${base}?key=peerjs&id=${encodeURIComponent(id)}&token=${token}&version=1.5.4`); } catch (e) { reject('signal'); return; }
      const t = setTimeout(() => { if (!opened) { reject('signal'); sig.close(); } }, o.timeout || 10000);
      ws.onmessage = (ev) => {
        let m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.type === 'OPEN') { opened = true; clearTimeout(t); resolve(); return; }
        if (!opened && (m.type === 'ID-TAKEN' || m.type === 'ERROR')) { clearTimeout(t); reject(m.type === 'ID-TAKEN' ? 'taken' : 'signal'); return; }
        if (sig.onmessage) sig.onmessage(m);
      };
      ws.onerror = () => { if (!opened) { clearTimeout(t); reject('signal'); } };
      ws.onclose = () => {
        clearInterval(hb);
        if (!opened) { clearTimeout(t); reject('signal'); }
        else if (!closed && sig.onclose) sig.onclose('signal');
        closed = true;
      };
      hb = setInterval(() => { if (ws && ws.readyState === 1) ws.send('{"type":"HEARTBEAT"}'); }, 5000);
    });
    sig.send = (type, dst, payload) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, dst, payload })); };
    sig.close = () => { closed = true; clearInterval(hb); if (ws) { try { ws.close(); } catch (e) { /* ignore */ } } ws = null; };
    return sig;
  }

  // ---------- link: { send(ch, msg), close(), onmessage(ch, msg), onclose(reason), stats } over two data channels ----------
  // 'ctl' is reliable and ordered (control + FX events); 'fast' is unordered with maxRetransmits 0 (snapshots + inputs).
  function rtcLink(pc, chans) {
    const link = { onmessage: null, onclose: null, open: true, stats: { out: 0, in: 0, outMsgs: 0, inMsgs: 0, outBytes: {}, inBytes: {}, outN: {}, inN: {} } };
    const st = link.stats;
    let done = false;
    const finish = (why) => {
      if (done) return;
      done = true; link.open = false;
      for (const k in chans) { try { chans[k].close(); } catch (e) { /* ignore */ } }
      try { pc.close(); } catch (e) { /* ignore */ }
      if (link.onclose) link.onclose(why);
    };
    for (const k in chans) {
      const ch = chans[k];
      ch.onmessage = (ev) => {
        const s = typeof ev.data === 'string' ? ev.data : '';
        st.in += s.length; st.inMsgs++;
        let m;
        try { m = JSON.parse(s); } catch (e) { return; }
        st.inBytes[m[0]] = (st.inBytes[m[0]] || 0) + s.length; st.inN[m[0]] = (st.inN[m[0]] || 0) + 1;
        if (link.onmessage) link.onmessage(k, m);
      };
      ch.onclose = () => finish('closed');
    }
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') finish('failed'); };
    link.send = (k, m) => {
      const ch = chans[k];
      if (done || !ch || ch.readyState !== 'open') return false;
      if (k === 'fast' && ch.bufferedAmount > 65536) return false;
      const s = JSON.stringify(m);
      st.out += s.length; st.outMsgs++; st.outBytes[m[0]] = (st.outBytes[m[0]] || 0) + s.length; st.outN[m[0]] = (st.outN[m[0]] || 0) + 1;
      try { ch.send(s); } catch (e) { return false; }
      return true;
    };
    link.close = () => finish('local');
    return link;
  }

  function wirePc(pc, sig, peer, cid) {
    const pending = [];
    pc.onicecandidate = (e) => { if (e.candidate) sig.send('CANDIDATE', peer(), { candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate, type: 'data', connectionId: cid }); };
    return {
      add(c) { if (pc.remoteDescription) pc.addIceCandidate(c).catch(() => {}); else pending.push(c); },
      flush() { while (pending.length) pc.addIceCandidate(pending.shift()).catch(() => {}); }
    };
  }

  function whenOpen(chans, cb) {
    const check = () => { if (Object.values(chans).every((c) => c.readyState === 'open')) cb(); };
    for (const c of Object.values(chans)) c.onopen = check;
    check();
  }

  // h: { status(name, info), ready(link), fail(msg) }. Returns { code, cancel() }.
  function host(h, o) {
    o = o || {};
    const ctl = { code: null, cancel };
    let sig = null, pc = null, guest = null, ice = null, chans = null, dead = false, tries = 0, linkUp = false, connT = 0;
    const makeSig = o.signal || peerJsSignal;
    if (!G.RTCPeerConnection) { setTimeout(() => h.fail(ERR.unsupported), 0); return ctl; }
    function fail(msg) { if (dead) return; cancel(); h.fail(msg); }
    function resetPeer() {
      clearTimeout(connT);
      if (pc) { try { pc.close(); } catch (e) { /* ignore */ } }
      pc = null; guest = null; chans = null;
      if (!dead) h.status('waiting', ctl.code);
    }
    function register() {
      ctl.code = randomCode(6);
      sig = makeSig(o);
      sig.onmessage = onSig;
      sig.onclose = () => { if (!linkUp) fail(ERR.signal); };
      h.status('registering', ctl.code);
      sig.open(PREFIX + ctl.code).then(() => { if (!dead) h.status('waiting', ctl.code); }).catch((e) => {
        if (dead) return;
        if (e === 'taken' && ++tries < 4) { sig.close(); register(); } else fail(ERR.signal);
      });
    }
    function onSig(m) {
      if (dead) return;
      const p = m.payload || {};
      if (m.type === 'OFFER' && !pc && p.sdp) {
        guest = m.src;
        pc = new G.RTCPeerConnection({ iceServers: ICE });
        const my = pc, cid = p.connectionId || 'ry';
        ice = wirePc(pc, sig, () => guest, cid);
        chans = {};
        h.status('connecting', ctl.code);
        connT = setTimeout(() => { if (pc === my && !linkUp) resetPeer(); }, 20000);
        pc.ondatachannel = (e) => {
          const k = e.channel.label;
          if (k !== 'ctl' && k !== 'fast') return;
          chans[k] = e.channel;
          if (chans.ctl && chans.fast) whenOpen(chans, () => {
            if (linkUp || pc !== my) return;
            linkUp = true; clearTimeout(connT);
            const link = rtcLink(my, chans);
            sig.close();
            h.ready(link);
          });
        };
        pc.setRemoteDescription(p.sdp).then(() => { ice.flush(); return my.createAnswer(); }).then((a) => my.setLocalDescription(a)).then(() => {
          sig.send('ANSWER', guest, { sdp: { type: my.localDescription.type, sdp: my.localDescription.sdp }, type: 'data', connectionId: cid });
        }).catch(() => { if (pc === my) resetPeer(); });
      } else if (m.type === 'CANDIDATE' && pc && m.src === guest && p.candidate) ice.add(p.candidate);
      else if ((m.type === 'LEAVE' || m.type === 'EXPIRE') && pc && m.src === guest && !linkUp) resetPeer();
    }
    function cancel() {
      if (dead) return;
      dead = true; clearTimeout(connT);
      if (sig) sig.close();
      if (pc && !linkUp) { try { pc.close(); } catch (e) { /* ignore */ } }
    }
    register();
    return ctl;
  }

  // h: { status(name), ready(link), fail(msg) }. Returns { cancel() }.
  function join(code, h, o) {
    o = o || {};
    const ctl = { cancel };
    const hostId = PREFIX + cleanCode(code), cid = 'dc_' + randomCode(8).toLowerCase();
    let sig = null, pc = null, dead = false, linkUp = false, ansT = 0, connT = 0;
    const makeSig = o.signal || peerJsSignal;
    if (!G.RTCPeerConnection) { setTimeout(() => h.fail(ERR.unsupported), 0); return ctl; }
    function fail(msg) { if (dead) return; cancel(); h.fail(msg); }
    function cancel() {
      if (dead) return;
      dead = true; clearTimeout(ansT); clearTimeout(connT);
      if (sig) sig.close();
      if (pc && !linkUp) { try { pc.close(); } catch (e) { /* ignore */ } }
    }
    sig = makeSig(o);
    h.status('signal');
    let ice = null;
    sig.onmessage = (m) => {
      if (dead || m.src !== hostId) return;
      const p = m.payload || {};
      if (m.type === 'EXPIRE') fail(ERR.notfound);
      else if (m.type === 'LEAVE') fail(ERR.failed);
      else if (m.type === 'ANSWER' && p.sdp && !pc.remoteDescription) {
        clearTimeout(ansT);
        h.status('connecting');
        connT = setTimeout(() => fail(ERR.failed), o.connectTimeout || 20000);
        pc.setRemoteDescription(p.sdp).then(() => ice.flush()).catch(() => fail(ERR.failed));
      } else if (m.type === 'CANDIDATE' && p.candidate) ice.add(p.candidate);
    };
    sig.onclose = () => { if (!linkUp) fail(ERR.signal); };
    sig.open(PREFIX + 'g-' + randomCode(12).toLowerCase()).then(() => {
      if (dead) return;
      pc = new G.RTCPeerConnection({ iceServers: ICE });
      ice = wirePc(pc, sig, () => hostId, cid);
      const chans = { ctl: pc.createDataChannel('ctl', { ordered: true }), fast: pc.createDataChannel('fast', { ordered: false, maxRetransmits: 0 }) };
      pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && !linkUp) fail(ERR.failed); };
      whenOpen(chans, () => {
        if (linkUp || dead) return;
        linkUp = true; clearTimeout(connT);
        const link = rtcLink(pc, chans);
        sig.close();
        h.ready(link);
      });
      h.status('offer');
      ansT = setTimeout(() => fail(ERR.timeout), o.answerTimeout || 15000);
      return pc.createOffer().then((d) => pc.setLocalDescription(d)).then(() => {
        sig.send('OFFER', hostId, { sdp: { type: pc.localDescription.type, sdp: pc.localDescription.sdp }, type: 'data', connectionId: cid, label: 'ry', serialization: 'json', reliable: true });
      });
    }).catch((e) => fail(e === 'signal' || e === 'taken' ? ERR.signal : ERR.failed));
    return ctl;
  }

  // ---------- in-memory loopback with latency, jitter and loss on 'fast' (virtual clock: call pump(nowMs)) ----------
  function loopback(o) {
    o = o || {};
    const rng = o.rng || Math.random, lat = o.latency || 0, jit = o.jitter || 0, loss = o.loss || 0;
    const q = [];
    let now = 0, cut = false, seq = 0;
    const mk = (name) => ({ name, onmessage: null, onclose: null, open: true, lastCtl: 0, stats: { out: 0, in: 0, outMsgs: 0, inMsgs: 0, outBytes: {}, inBytes: {}, outN: {}, inN: {}, dropped: 0 } });
    const a = mk('a'), b = mk('b');
    a.peer = b; b.peer = a;
    for (const l of [a, b]) {
      l.send = (k, m) => {
        if (!l.open) return false;
        const s = JSON.stringify(m), st = l.stats;
        st.out += s.length; st.outMsgs++; st.outBytes[m[0]] = (st.outBytes[m[0]] || 0) + s.length; st.outN[m[0]] = (st.outN[m[0]] || 0) + 1;
        if (cut) return true;
        let at = now + lat + rng() * jit;
        if (k === 'fast') { if (rng() < loss) { st.dropped++; return true; } }
        else { at = Math.max(at, l.lastCtl); l.lastCtl = at; }
        q.push({ at, seq: seq++, to: l.peer, k, s });
        return true;
      };
      l.close = () => {
        if (!l.open) return;
        l.open = false;
        q.push({ at: now + lat, seq: seq++, to: l.peer, close: true });
      };
    }
    function pump(t) {
      now = t;
      q.sort((x, y) => x.at - y.at || x.seq - y.seq);
      while (q.length && q[0].at <= now) {
        const e = q.shift(), to = e.to;
        if (e.close) { if (to.open) { to.open = false; if (to.onclose) to.onclose('closed'); } continue; }
        if (!to.open) continue;
        to.stats.in += e.s.length; to.stats.inMsgs++;
        const m = JSON.parse(e.s);
        to.stats.inBytes[m[0]] = (to.stats.inBytes[m[0]] || 0) + e.s.length; to.stats.inN[m[0]] = (to.stats.inN[m[0]] || 0) + 1;
        if (to.onmessage) to.onmessage(e.k, m);
      }
    }
    return { a, b, pump, cut() { cut = true; q.length = 0; } };
  }

  RY.Net = { host, join, loopback, peerJsSignal, randomCode, cleanCode, ALPHA, PREFIX, ERR };
})();
