// Live two-browser co-op test: two headless Chromium instances, real PeerJS cloud signalling, real WebRTC.
// Usage: node test/coop_live.mjs [--exp] [--sv] [path-to-chrome-headless-shell]
//   --exp  also play one co-op Expedition room transition (needs both pages live)
//   --sv   also play one co-op Survival wave and the upgrade pick
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = path.join(root, 'test', 'shots-coop');
const FLAGS = process.argv.slice(2).filter((a) => a.startsWith('--')), ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const BIN = ARGS[0] || execSync(`find ${os.homedir()}/Library/Caches/ms-playwright/chromium_headless_shell-1248 -name chrome-headless-shell -type f`).toString().trim().split('\n')[0];
const URL = 'file://' + path.join(root, 'index.html');
const LW = 1040, LH = 688, HUD = 48;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(SHOTS, { recursive: true });

const procs = [], dirs = [];
let failures = 0;
const ok = (c, m) => { if (!c) { failures++; console.log('  FAIL: ' + m); } return !!c; };
function cleanup() {
  for (const p of procs) { try { p.kill('SIGKILL'); } catch (e) { /* ignore */ } }
  for (const d of dirs) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* ignore */ } }
}
process.on('exit', cleanup);
process.on('SIGINT', () => { cleanup(); process.exit(130); });

async function launch(port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ry-coop-'));
  dirs.push(dir);
  const p = spawn(BIN, [`--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
  procs.push(p);
  let targets = null;
  for (let i = 0; i < 100 && !targets; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/json`); const j = await r.json(); if (j.some((t) => t.type === 'page')) targets = j; } catch (e) { await sleep(100); }
  }
  if (!targets) throw new Error('browser did not start on port ' + port);
  const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map(), logs = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id); if (m.error) rej(new Error(JSON.stringify(m.error))); else res(m.result); }
    else if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.args.map((a) => a.value).join(' '));
    else if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + JSON.stringify(m.params.exceptionDetails.exception && m.params.exceptionDetails.exception.description || m.params.exceptionDetails.text));
  };
  const send = (method, params) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const b = { send, logs, port };
  b.eval = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description)); return r.result.value; };
  b.dbg = () => b.eval('RY.Coop.debug()');
  b.rect = null;
  b.pt = (x, y) => ({ x: b.rect.left + (x / LW) * b.rect.width, y: b.rect.top + (y / LH) * b.rect.height });
  b.move = async (x, y) => { const p = b.pt(x, y); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); };
  b.mouse = async (type, x, y, button) => { const p = b.pt(x, y); await send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: button || 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
  b.click = async (x, y) => { await b.move(x, y); await b.mouse('mousePressed', x, y); await sleep(40); await b.mouse('mouseReleased', x, y); };
  const VK = { Enter: 13, Escape: 27, Backspace: 8, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Space: 32 };
  b.keyEv = async (type, code) => {
    const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code === 'Space' ? ' ' : code;
    const vk = VK[code] || (code.startsWith('Key') ? code.charCodeAt(3) : 0);
    await send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, text: type === 'keyDown' && key.length === 1 ? key : undefined });
  };
  b.key = async (code) => { await b.keyEv('keyDown', code); await sleep(30); await b.keyEv('keyUp', code); await sleep(60); };
  b.shot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png', clip: { x: b.rect.left, y: b.rect.top, width: b.rect.width, height: b.rect.height, scale: 1 } });
    fs.writeFileSync(path.join(SHOTS, name), Buffer.from(r.data, 'base64'));
    console.log('  screenshot ' + name);
  };
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await send('Page.navigate', { url: URL });
  for (let i = 0; i < 100; i++) { try { if (await b.eval('!!(window.RY && RY.Main && RY.Coop)')) break; } catch (e) { /* loading */ } await sleep(100); }
  b.rect = await b.eval("(() => { const r = document.getElementById('game').getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; })()");
  return b;
}

async function waitFor(b, fn, ms, label) {
  const t0 = Date.now();
  let d = null;
  while (Date.now() - t0 < ms) { d = await b.dbg(); if (fn(d)) return d; await sleep(100); }
  console.log(`  timeout waiting for ${label}; last state: ${JSON.stringify({ page: d.page, status: d.status, err: d.err, phase: d.phase, connected: d.connected })}`);
  return null;
}

async function openCoop(b, fromMenu) {
  if (!fromMenu) { await b.click(520, 400); await sleep(700); }
  const r = await b.eval("RY.Main.rects().find((q) => q.id === 'coop')");
  await b.click(r.x + r.w / 2, r.y + r.h / 2);
  await sleep(800);
  return b.eval('RY.Main.state');
}

try {
  console.log('binary:', BIN);
  console.log('page:', URL);
  const A = await launch(9301), B = await launch(9302);
  console.log('two browsers up; WebRTC available:', await A.eval('typeof RTCPeerConnection'), '/', await B.eval('typeof RTCPeerConnection'), '; protocol', await A.eval('location.protocol'));
  ok(await openCoop(A) === 'coop' && await openCoop(B) === 'coop', 'menu did not open Co-op Online');
  // A hosts
  const tHost = Date.now();
  await A.key('Enter');
  const hostUp = await waitFor(A, (d) => d.page === 'host' && (d.status === 'waiting' || d.status === 'failed'), 15000, 'host code');
  ok(hostUp && hostUp.status === 'waiting', 'host did not register with the signalling server: ' + JSON.stringify(hostUp && { status: hostUp.status, err: hostUp.err }));
  if (!hostUp || hostUp.status !== 'waiting') throw new Error('signalling unavailable: ' + (hostUp ? hostUp.err : 'timeout'));
  const code = hostUp.code, regMs = Date.now() - tHost;
  ok(/^[ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(code), 'bad room code ' + code);
  console.log(`host registered room code ${code} in ${regMs} ms`);
  await sleep(300); await A.shot('01-host-code.png');
  // B joins: first a wrong code for the error path, then the real one
  await B.key('ArrowDown'); await B.key('Enter');
  ok((await B.dbg()).page === 'join', 'join page did not open');
  const wrong = code.split('').reverse().join('') === code ? 'ZZZZZZ' : code.split('').reverse().join('');
  for (const ch of wrong) await B.key('Key' + ch);
  await B.key('Enter');
  const tBad = Date.now();
  const bad = await waitFor(B, (d) => !!d.err, 20000, 'wrong-code error');
  console.log(`wrong code ${wrong}: "${bad && bad.err}" after ${Date.now() - tBad} ms`);
  ok(bad && /not found/.test(bad.err), 'wrong code did not report "not found"');
  await B.shot('02-join-error.png');
  for (let i = 0; i < 6; i++) await B.key('Backspace');
  await B.eval(`(() => { const e = new Event('paste'); e.clipboardData = { getData: () => ' ${code.toLowerCase()} ' }; window.dispatchEvent(e); })()`);
  const pasted = (await B.dbg()).typed;
  ok(pasted === code, `paste did not fill the code (${pasted})`);
  for (let i = 0; i < 6; i++) await B.key('Backspace');
  for (const ch of code) await B.key('Key' + ch);
  await B.shot('03-join-typed.png');
  const tJoin = Date.now();
  await B.key('Enter');
  const joined = await waitFor(B, (d) => d.connected || (!!d.err && d.status === ''), 40000, 'data channel');
  const connectMs = Date.now() - tJoin;
  ok(joined && joined.connected, 'data channel did not open: ' + (joined ? joined.err : 'timeout'));
  if (!joined || !joined.connected) throw new Error('WebRTC connection failed: ' + (joined ? joined.err : 'timeout'));
  const hostSeen = await waitFor(A, (d) => d.connected, 5000, 'host sees partner');
  console.log(`data channels open: guest Enter -> connected in ${connectMs} ms (guest-side measured ${joined.joinMs} ms); host connected=${!!hostSeen}`);
  await sleep(1200);
  await A.shot('04-host-partner-connected.png'); await B.shot('05-guest-waiting.png');
  // start mission 1
  await A.key('Enter');
  const inGame = await waitFor(B, (d) => d.page === 'game' && d.phase === 'intro', 5000, 'guest intro');
  ok(!!inGame, 'guest did not get the mission intro');
  await sleep(700); await A.shot('06-host-intro.png'); await B.shot('07-guest-intro.png');
  await A.key('Enter');
  ok(!!(await waitFor(B, (d) => d.phase === 'play', 4000, 'guest play')), 'guest never reached play');
  // drive both players for ~20 s
  // test hook: keep both tanks alive while the drive script wanders, so the 20 s window is not cut short by a retry
  await A.eval('RY.Coop.ui.sess.sim.invulnerable = true');
  const s0A = await A.dbg(), s0B = await B.dbg();
  const t0 = Date.now(), snaps0 = s0B.gstats.snaps;
  let maxP2Shells = 0, diffs = [], cleared = false, forced = false, shotTaken = false, pauseOk = false, rtts = [];
  const keysA = ['KeyD', 'KeyS', 'KeyA', 'KeyW'], keysB = ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
  let ka = -1, kb = -1;
  while (Date.now() - t0 < 22000) {
    const el = Date.now() - t0, step = Math.floor(el / 1500) % 4;
    if (step !== ka) { if (ka >= 0) await A.keyEv('keyUp', keysA[ka]); ka = step; await A.keyEv('keyDown', keysA[ka]); }
    if (step !== kb) { if (kb >= 0) await B.keyEv('keyUp', keysB[kb]); kb = step; await B.keyEv('keyDown', keysB[kb]); }
    const [da, db] = await Promise.all([A.dbg(), B.dbg()]);
    if (db.rtt) rtts.push(db.rtt);
    const enemy = da.tanks.find((t) => t.type !== 'player' && t.type !== 'player2');
    // first 14 s: fire at the walls away from the hostile so the mission lasts; then both aim at it
    const hunt = el > 14000;
    for (const [br, d, i] of [[A, da, 0], [B, db, 1]]) {
      const e = d.tanks.find((t) => t.type !== 'player' && t.type !== 'player2'), me = d.players[i];
      if (!e || !me) continue;
      const tx = hunt ? e.x : me.x + (i ? -1 : 1) * 60 * Math.cos(el / 900), ty = hunt ? e.y : (i ? 40 : 600);
      await br.move(tx, ty + HUD); await br.mouse('mousePressed', tx, ty + HUD); await sleep(20); await br.mouse('mouseReleased', tx, ty + HUD);
    }
    const p2id = da.players[1] && da.players[1].id;
    maxP2Shells = Math.max(maxP2Shells, da.shells.filter((s) => s.owner === p2id).length);
    if (da.players[0] && db.players[0] && da.players[0].alive && db.players[0].alive) diffs.push(Math.hypot(da.players[0].x - db.players[0].x, da.players[0].y - db.players[0].y));
    if (enemy && db.tanks.length) { const ge = db.tanks.find((t) => t.id === enemy.id); if (ge) diffs.push(Math.hypot(ge.x - enemy.x, ge.y - enemy.y)); }
    if (!shotTaken && el > 5000 && da.players.filter((p) => p && p.alive).length === 2 && db.players.filter((p) => p && p.alive).length === 2) { await A.shot('08-host-play.png'); await B.shot('09-guest-play.png'); shotTaken = true; }
    if (!pauseOk && el > 8000 && da.phase === 'play') {
      await B.key('KeyP');
      const pa = await waitFor(A, (d) => d.paused, 3000, 'host paused by guest');
      await sleep(300);
      await A.shot('10-host-paused.png'); await B.shot('11-guest-paused.png');
      const tk = (await A.dbg()).tick; await sleep(600); const tk2 = (await A.dbg()).tick;
      await B.key('KeyP');
      const pr = await waitFor(A, (d) => !d.paused, 3000, 'resume');
      pauseOk = ok(!!pa && tk === tk2 && !!pr, `pause from guest: paused=${!!pa} frozen=${tk === tk2} resumed=${!!pr}`);
    }
    if (da.phase !== 'play') { cleared = true; break; }
    await sleep(80);
  }
  for (const [br, k] of [[A, keysA[ka]], [B, keysB[kb]]]) await br.keyEv('keyUp', k);
  const s1A = await A.dbg(), s1B = await B.dbg(), secs = (Date.now() - t0) / 1000;
  await A.eval('RY.Coop.ui.sess.sim.invulnerable = false');
  if (!cleared && s1A.phase === 'play') {
    forced = true;
    await A.eval("RY.Coop.ui.sess.sim.tanks.forEach((t) => { if (t.team === 'e' && t.alive) RY.Sim.damageTank(RY.Coop.ui.sess.sim, t, 99); })");
  }
  const clearA = await waitFor(A, (d) => d.phase === 'clear' || d.phase === 'intro', 8000, 'host clear');
  const clearB = await waitFor(B, (d) => d.phase === 'clear', 8000, 'guest clear');
  ok(!!clearA && !!clearB, 'mission clear did not propagate');
  await sleep(1400); await A.shot('12-host-clear.png'); await B.shot('13-guest-clear.png');
  const fin = await B.dbg(), finA = await A.dbg();
  ok(maxP2Shells > 0, 'no guest-fired shell ever appeared in the host simulation');
  const both = (d) => d.tanks.filter((t) => t.type === 'player' || t.type === 'player2').length;
  const avgDiff = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0, maxDiff = diffs.length ? Math.max(...diffs) : 0;
  ok(diffs.length > 20 && maxDiff < 60, `guest view vs host: ${diffs.length} samples, max ${maxDiff.toFixed(1)} px`);
  const snapRate = (s1B.gstats.snaps - snaps0) / secs;
  const ls = finA.link, lg = fin.link;
  const avg = (st, k) => (st.outN[k] ? Math.round(st.outBytes[k] / st.outN[k]) : 0);
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
  console.log(`play: ${secs.toFixed(1)} s, cleared by play=${cleared && !forced}${forced ? ' (forced after the drive window)' : ''}, host phase=${finA.phase}, guest phase=${fin.phase}, P1/P2 kills=${JSON.stringify(fin.pk)}`);
  console.log(`player tanks visible mid-play: host ${shotTaken ? 2 : '?'} / guest ${shotTaken ? 2 : '?'}; max live guest-fired shells in host sim ${maxP2Shells}`);
  console.log(`guest view vs host (sampled ~same instant, guest renders ~100 ms behind): mean ${avgDiff.toFixed(1)} px, max ${maxDiff.toFixed(1)} px over ${diffs.length} samples`);
  console.log(`snapshots received by guest: ${snapRate.toFixed(1)}/s during play; host sent ${finA.snapCount} total`);
  console.log(`message sizes host->guest: snapshot avg ${avg(ls, 's')} B, events avg ${avg(ls, 'e')} B (${ls.outN.e || 0} msgs), total ${ls.out} B in ${ls.outMsgs} msgs; guest->host: input avg ${avg(lg, 'i')} B (${lg.outN.i} msgs), total ${lg.out} B`);
  console.log(`round trip (ping/pong over the reliable channel): guest median ${med(rtts).toFixed(1)} ms, last ${fin.rttLast && fin.rttLast.toFixed(1)} ms; host smoothed ${finA.rtt && finA.rtt.toFixed(1)} ms`);
  // mission 2: P2 destroyed -> banner on the guest, mission goes on for P1
  await A.key('Enter');
  await waitFor(A, (d) => d.phase === 'intro', 5000, 'mission 2');
  await sleep(600); await A.key('Enter');
  await waitFor(B, (d) => d.phase === 'play', 4000, 'mission 2 play');
  await sleep(800);
  await A.eval('RY.Sim.damageTank(RY.Coop.ui.sess.sim, RY.Coop.ui.sess.sim.players[1], 99)');
  const down = await waitFor(B, (d) => d.players[1] && !d.players[1].alive, 3000, 'guest sees own tank destroyed');
  await sleep(500);
  const st2 = await A.dbg();
  ok(!!down && st2.simStatus === 'play' && st2.lives === 3, `one player down: guest saw it=${!!down}, host status ${st2.simStatus}, lives ${st2.lives}`);
  await B.shot('15-guest-destroyed-banner.png'); await A.shot('16-host-partner-down.png');
  // host Q while paused ends the session for both
  await A.key('KeyP'); await sleep(300); await A.key('KeyQ');
  const gone = await waitFor(B, (d) => d.page !== 'game', 5000, 'guest leaves');
  await sleep(1200);
  const stA = await A.eval('RY.Main.state'), stB = await B.eval('RY.Main.state');
  ok(!!gone && stA === 'menu' && stB === 'menu', `Q did not end the session for both (A ${stA}, B ${stB})`);
  await B.shot('14-guest-menu-after-quit.png');
  // second session in the same pages: re-host, re-join, lose the last shared life -> game over on both sides
  ok(await openCoop(A, true) === 'coop' && await openCoop(B, true) === 'coop', 'could not reopen Co-op Online');
  await A.move(60, 660); await A.key('Enter');
  const h2 = await waitFor(A, (d) => d.page === 'host' && d.status === 'waiting', 15000, 'second host code');
  await B.move(60, 660); await B.key('ArrowDown'); await B.key('Enter');
  for (const ch of h2.code) await B.key('Key' + ch);
  await B.key('Enter');
  const j2 = await waitFor(B, (d) => d.connected, 40000, 'second connection');
  ok(!!j2, 'second session did not connect');
  await waitFor(A, (d) => d.connected, 5000, 'second host connected');
  await A.key('Enter'); await waitFor(A, (d) => d.phase === 'intro', 4000, 'intro'); await sleep(600); await A.key('Enter');
  await waitFor(B, (d) => d.phase === 'play', 4000, 'second play');
  await sleep(600);
  await A.eval('(() => { const s = RY.Coop.ui.sess; s.lives = 1; for (const p of s.sim.players) RY.Sim.damageTank(s.sim, p, 99); })()');
  const go1 = await waitFor(A, (d) => d.phase === 'gameover', 6000, 'host game over'), go2 = await waitFor(B, (d) => d.phase === 'gameover', 6000, 'guest game over');
  ok(!!go1 && !!go2 && go2.lives === 0, 'game over did not reach both sides');
  await sleep(1400); await A.shot('17-host-gameover.png'); await B.shot('18-guest-gameover.png');
  await A.key('Enter');
  await sleep(1500);
  const e1 = await A.eval('RY.Main.state'), e2 = await B.eval('RY.Main.state');
  ok(e1 === 'menu' && e2 === 'menu', `host Enter on game over did not return both to the menu (${e1}, ${e2})`);
  console.log(`second session: code ${h2.code}, connected=${!!j2}, game over on both=${!!go1 && !!go2}, back to menu: ${e1}/${e2}`);

  // optional: co-op Expedition room transition and Survival wave with the upgrade pick, two real browsers
  if (FLAGS.includes('--exp') || FLAGS.includes('--sv')) {
    ok(await openCoop(A, true) === 'coop' && await openCoop(B, true) === 'coop', 'could not reopen Co-op Online for the mode runs');
    await A.move(60, 660); await A.key('Enter');
    const h3 = await waitFor(A, (d) => d.page === 'host' && d.status === 'waiting', 15000, 'third host code');
    await B.move(60, 660); await B.key('ArrowDown'); await B.key('Enter');
    for (const ch of h3.code) await B.key('Key' + ch);
    await B.key('Enter');
    ok(!!(await waitFor(B, (d) => d.connected, 40000, 'third connection')), 'mode session did not connect');
    await waitFor(A, (d) => d.connected, 5000, 'third host connected');
    const clickRect = async (br, id) => { const r = await br.eval(`RY.Coop.rects().find((q) => q.id === '${id}')`); await br.click(r.x + r.w / 2, r.y + r.h / 2); await sleep(300); };
    if (FLAGS.includes('--exp')) {
      await clickRect(A, 'exp');
      ok(!!(await waitFor(B, (d) => d.mode === 'exp', 4000, 'guest sees Expedition')), 'guest did not see the Expedition choice');
      await A.shot('20-live-lobby-exp.png'); await B.shot('21-live-guest-lobby-exp.png');
      await clickRect(A, 'start');
      ok(!!(await waitFor(B, (d) => d.kind === 'exp' && d.phase === 'intro', 5000, 'exp intro')), 'guest did not get the expedition intro');
      await A.key('Enter');
      ok(!!(await waitFor(B, (d) => d.phase === 'play', 4000, 'exp play')), 'expedition never reached play');
      await A.eval('RY.Coop.ui.sess.invulnerable = true; RY.Coop.ui.sess.sim.invulnerable = true');
      await A.eval("(() => { const sim = RY.Coop.ui.sess.sim; sim.tanks.forEach((t) => { if (t.team === 'e' && t.alive) RY.Sim.damageTank(sim, t, 99); }); })()");
      await sleep(2500);
      await A.eval("(() => { const sim = RY.Coop.ui.sess.sim, e = sim.exp.room.exit, mid = (e.at + e.n / 2) * 40; sim.players[1].x = 26 * 40 + 6; sim.players[1].y = mid; })()");
      const moved = await waitFor(B, (d) => d.players[0] && d.players[1] && d.players.every((p) => p && p.alive), 6000, 'both alive after the transition');
      await sleep(1800);
      const ri = await Promise.all([A.eval('RY.Coop.ui.sess.sim.exp.ri'), B.eval('RY.Coop.ui.sess.mirror.exp.ri')]);
      ok(!!moved && ri[0] === 1 && ri[1] === 1, `room transition: host room ${ri[0]}, guest room ${ri[1]}`);
      await A.shot('22-live-exp-room2-host.png'); await B.shot('23-live-exp-room2-guest.png');
      await A.key('KeyP'); await sleep(300); await A.key('KeyQ'); await sleep(1500);
    }
    if (FLAGS.includes('--sv')) {
      if (FLAGS.includes('--exp')) {
        ok(await openCoop(A, true) === 'coop' && await openCoop(B, true) === 'coop', 'could not reopen Co-op Online for Survival');
        await A.move(60, 660); await A.key('Enter');
        const h4 = await waitFor(A, (d) => d.page === 'host' && d.status === 'waiting', 15000, 'fourth host code');
        await B.move(60, 660); await B.key('ArrowDown'); await B.key('Enter');
        for (const ch of h4.code) await B.key('Key' + ch);
        await B.key('Enter');
        await waitFor(B, (d) => d.connected, 40000, 'fourth connection');
        await waitFor(A, (d) => d.connected, 5000, 'fourth host connected');
      }
      await clickRect(A, 'sv');
      ok(!!(await waitFor(B, (d) => d.mode === 'sv', 4000, 'guest sees Survival')), 'guest did not see the Survival choice');
      await A.shot('24-live-lobby-sv.png');
      await clickRect(A, 'start');
      ok(!!(await waitFor(B, (d) => d.kind === 'sv' && d.phase === 'intro', 5000, 'sv intro')), 'guest did not get the survival intro');
      await A.key('Enter');
      ok(!!(await waitFor(B, (d) => d.phase === 'play', 4000, 'sv play')), 'survival never reached play');
      await A.eval('RY.Coop.ui.sess.invulnerable = true; RY.Coop.ui.sess.sim.invulnerable = true');
      await sleep(1500);
      await A.eval("(() => { const s = RY.Coop.ui.sess; const k = () => { if (s.shop) return; s.sim.tanks.forEach((t) => { if (t.team === 'e' && t.alive) { s.sim.cause = s.sim.players[0].id; RY.Sim.damageTank(s.sim, t, 99); } }); setTimeout(k, 50); }; k(); })()");
      const shop = await waitFor(B, (d) => !!d.shop, 60000, 'upgrade pick on the guest');
      ok(!!shop, 'the upgrade pick never opened on the guest');
      await sleep(1500); await A.shot('25-live-sv-shop-host.png'); await B.shot('26-live-sv-shop-guest.png');
      await A.key('Digit1'); await B.key('Digit2');
      const next = await waitFor(B, (d) => !d.shop, 5000, 'wave 2 after both picked');
      ok(!!next, 'wave did not start after both players confirmed');
      await sleep(1500); await A.shot('27-live-sv-wave2-host.png'); await B.shot('28-live-sv-wave2-guest.png');
      await A.key('KeyP'); await sleep(300); await A.key('KeyQ'); await sleep(1500);
    }
  }
  const errs = [...A.logs, ...B.logs].filter((l) => /EXCEPTION|Error/.test(l));
  ok(errs.length === 0, 'page errors: ' + errs.join(' | '));
  console.log(`session end: both back on the menu (A ${stA}, B ${stB}); page errors: ${errs.length}`);
} catch (e) {
  failures++;
  console.log('ERROR: ' + (e.stack || e));
} finally {
  cleanup();
}
console.log(failures ? `\nCOOP LIVE FAILED (${failures} failures)` : '\nCOOP LIVE PASSED');
process.exit(failures ? 1 : 0);
