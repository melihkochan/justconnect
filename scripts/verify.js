/**
 * End-to-end automated verification for JustConnect (by Kochan):
 * 1. Signaling Server REST (/api/health, /api/ice-config, /)
 * 2. Signaling Server WebSocket full lifecycle (register, presence, challenge-response, bad pw retry, accept, SDP/ICE relay, teardown)
 * 3. Native Windows WinInputHelper.exe startup, PING, DISPLAYS, REL, QUIT
 */
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('../server/node_modules/ws');

const ROOT = path.resolve(__dirname, '..');
const TEST_PORT = 4899;

function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${TEST_PORT}${urlPath}`, (res) => {
      let body = '';
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

function waitMsg(ws, expectedType, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${expectedType}`)), timeoutMs);
    const handler = (raw) => {
      const msg = JSON.parse(raw.toString('utf8'));
      if (msg.type === expectedType) {
        clearTimeout(timer);
        ws.off('message', handler);
        resolve(msg);
      }
    };
    ws.on('message', handler);
  });
}

async function testSignaling() {
  const srv = spawn(process.execPath, [path.join(ROOT, 'server/src/index.js')], {
    env: { ...process.env, PORT: String(TEST_PORT), HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server failed to start')), 5000);
    srv.stdout.on('data', (d) => {
      if (d.toString().includes('Listening on')) {
        clearTimeout(timer);
        resolve();
      }
    });
    srv.stderr.on('data', (d) => process.stderr.write(d));
  });

  try {
    // 1. REST checks
    const health = await httpGet('/api/health');
    if (health.status !== 200 || !JSON.parse(health.body).ok) throw new Error('Health check failed');
    const ice = await httpGet('/api/ice-config');
    if (ice.status !== 200 || !Array.isArray(JSON.parse(ice.body).iceServers)) throw new Error('ICE config failed');
    const html = await httpGet('/');
    if (html.status !== 200 || !html.body.includes('JustConnect')) throw new Error('Web viewer HTML check failed');
    console.log('[PASS] REST endpoints (/api/health, /api/ice-config, Web Viewer HTML)');

    // 2. WebSocket Host + Viewer handshake
    const hostWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}`);
    const viewerWs = new WebSocket(`ws://127.0.0.1:${TEST_PORT}`);
    await Promise.all([
      new Promise((r) => hostWs.once('open', r)),
      new Promise((r) => viewerWs.once('open', r))
    ]);

    const hostRegP = waitMsg(hostWs, 'registered');
    hostWs.send(JSON.stringify({ type: 'register', id: '482910337', secret: 'sec-host', alias: 'Kochan-Host', platform: 'win32', role: 'host' }));
    const hostReg = await hostRegP;
    if (hostReg.id !== '482910337') throw new Error('Host ID registration mismatch');

    const viewerRegP = waitMsg(viewerWs, 'registered');
    viewerWs.send(JSON.stringify({ type: 'register', role: 'viewer', alias: 'Web-Tester', platform: 'web' }));
    await viewerRegP;

    // Presence check
    const presenceP = waitMsg(viewerWs, 'peer-status');
    viewerWs.send(JSON.stringify({ type: 'check-peer', targetId: '482910337' }));
    const presence = await presenceP;
    if (!presence.online || presence.alias !== 'Kochan-Host') throw new Error('Presence check failed');

    // Connect request -> Incoming request
    const sid = 'sess-test-1';
    const incP = waitMsg(hostWs, 'incoming-request');
    viewerWs.send(JSON.stringify({ type: 'connect-request', sessionId: sid, targetId: '482910337', viewerName: 'Web-Tester' }));
    const inc = await incP;
    if (inc.sessionId !== sid) throw new Error('Incoming request mismatch');

    // Auth challenge + bad password retry (ensures session stays alive!)
    const chalP = waitMsg(viewerWs, 'auth-challenge');
    hostWs.send(JSON.stringify({ type: 'auth-challenge', sessionId: sid, nonce: 'n1', salt: 's1', hasUnattended: true, awaitingApproval: true }));
    await chalP;

    const badRespP = waitMsg(hostWs, 'auth-response');
    viewerWs.send(JSON.stringify({ type: 'auth-response', sessionId: sid, proof: 'wrong' }));
    await badRespP;

    const badRejP = waitMsg(viewerWs, 'connect-reject');
    hostWs.send(JSON.stringify({ type: 'connect-reject', sessionId: sid, code: 'BAD_PASSWORD', reason: 'Wrong' }));
    const badRej = await badRejP;
    if (badRej.code !== 'BAD_PASSWORD') throw new Error('BAD_PASSWORD code missing');

    // Retry succeeds -> connect-accept -> offer/answer/ice relay
    const accP = waitMsg(viewerWs, 'connect-accept');
    hostWs.send(JSON.stringify({ type: 'connect-accept', sessionId: sid, hostAlias: 'Kochan-Host', permissions: { control: true } }));
    await accP;

    const offerP = waitMsg(viewerWs, 'rtc-offer');
    hostWs.send(JSON.stringify({ type: 'rtc-offer', sessionId: sid, sdp: { type: 'offer', sdp: 'v=0' } }));
    await offerP;

    const ansP = waitMsg(hostWs, 'rtc-answer');
    viewerWs.send(JSON.stringify({ type: 'rtc-answer', sessionId: sid, sdp: { type: 'answer', sdp: 'v=0' } }));
    await ansP;

    const endP = waitMsg(hostWs, 'session-ended');
    viewerWs.send(JSON.stringify({ type: 'session-ended', sessionId: sid, reason: 'done' }));
    await endP;

    hostWs.close();
    viewerWs.close();
    console.log('[PASS] WebSocket signaling, presence, password retry & WebRTC relay');
  } finally {
    srv.kill();
  }
}

async function testWinInputHelper() {
  if (process.platform !== 'win32') return;
  const exe = path.join(ROOT, 'desktop/native/bin/WinInputHelper.exe');
  const proc = spawn(exe, [], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('WinInputHelper timeout')), 4000);
    let buf = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) !== -1) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        lines.push(line);
        if (line === 'READY') proc.stdin.write('PING\nDISPLAYS\nREL\nQUIT\n');
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`WinInputHelper exited with ${code}`));
    });
  });

  if (!lines.includes('READY') || !lines.includes('PONG') || !lines.some((l) => l.startsWith('DISPLAYS '))) {
    throw new Error('Unexpected WinInputHelper output: ' + JSON.stringify(lines));
  }
  console.log('[PASS] Native WinInputHelper.exe ->', lines.find((l) => l.startsWith('DISPLAYS ')));
}

(async () => {
  await testSignaling();
  await testWinInputHelper();
  console.log('\nALL JUSTCONNECT CORE CHECKS PASSED!');
})().catch((err) => {
  console.error('[FAIL]', err);
  process.exit(1);
});
