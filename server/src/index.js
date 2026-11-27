const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const { WebSocketServer } = require('ws');

const protocol = require('./protocol');
const { MSG, normalizeId, isValidId } = protocol;

const PORT = Number(process.env.PORT || 4850);
const HOST = process.env.HOST || '0.0.0.0';
const STARTED_AT = Date.now();

function buildIceServers() {
  const servers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  if (process.env.TURN_URL) {
    const turn = { urls: process.env.TURN_URL.split(',').map((s) => s.trim()).filter(Boolean) };
    if (process.env.TURN_USER) turn.username = process.env.TURN_USER;
    if (process.env.TURN_PASS) turn.credential = process.env.TURN_PASS;
    servers.push(turn);
  }
  return servers;
}

const app = express();
app.use(cors());
app.use(express.json());

const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// Connected peers: id -> { ws, id, secret, alias, platform, role, connectedAt, lastSeen }
const peers = new Map();
// Active sessions: sessionId -> { sessionId, hostId, viewerId, createdAt }
const sessions = new Map();

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    brand: 'JustConnect by Kochan',
    version: '1.0.0',
    onlinePeers: peers.size,
    activeSessions: sessions.size,
    uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000)
  });
});

app.get('/api/ice-config', (_req, res) => {
  res.json({ iceServers: buildIceServers() });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(publicDir, 'index.html'));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function cleanupPeer(peerId, ws) {
  const existing = peers.get(peerId);
  if (existing && existing.ws === ws) {
    peers.delete(peerId);
  }

  for (const [sid, sess] of sessions.entries()) {
    if (sess.hostId === peerId || sess.viewerId === peerId) {
      const otherId = sess.hostId === peerId ? sess.viewerId : sess.hostId;
      const other = peers.get(otherId);
      if (other) {
        sendJson(other.ws, {
          type: MSG.SESSION_ENDED,
          sessionId: sid,
          reason: 'peer-disconnected'
        });
      }
      sessions.delete(sid);
    }
  }
}

wss.on('connection', (ws) => {
  let boundId = null;
  ws.isAlive = true;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString('utf8'));
    } catch {
      return sendJson(ws, { type: MSG.ERROR, code: 'BAD_JSON', message: 'Invalid JSON payload' });
    }

    const type = msg.type;

    if (type === MSG.PING) {
      ws.isAlive = true;
      return sendJson(ws, { type: MSG.PONG, ts: msg.ts || Date.now() });
    }

    if (type === MSG.REGISTER) {
      const role = msg.role === 'viewer' ? 'viewer' : 'host';
      let id = msg.id ? normalizeId(msg.id) : '';
      const secret = String(msg.secret || '');

      if (role === 'viewer' && !isValidId(id)) {
        id = `web-${crypto.randomBytes(4).toString('hex')}`;
      } else if (!isValidId(id)) {
        return sendJson(ws, { type: MSG.ERROR, code: 'INVALID_ID', message: 'Geçersiz 9 haneli JustConnect ID' });
      }

      const existing = peers.get(id);
      if (existing && existing.ws !== ws) {
        // Prevent ID hijack if another device is actively holding this ID with a different secret
        if (existing.secret && secret && existing.secret !== secret) {
          return sendJson(ws, {
            type: MSG.ERROR,
            code: 'ID_IN_USE',
            message: 'Bu JustConnect ID başka bir cihaz tarafından kullanılıyor.'
          });
        }
        try {
          existing.ws.close(4001, 'Replaced by new connection');
        } catch {}
      }

      if (boundId && boundId !== id) {
        cleanupPeer(boundId, ws);
      }

      boundId = id;
      peers.set(id, {
        ws,
        id,
        secret: secret || crypto.randomBytes(16).toString('hex'),
        alias: String(msg.alias || 'JustConnect Cihazı').slice(0, 64),
        platform: String(msg.platform || 'unknown').slice(0, 32),
        role,
        connectedAt: Date.now(),
        lastSeen: Date.now()
      });

      return sendJson(ws, {
        type: MSG.REGISTERED,
        id,
        onlinePeers: peers.size,
        iceServers: buildIceServers()
      });
    }

    if (!boundId) {
      return sendJson(ws, { type: MSG.ERROR, code: 'NOT_REGISTERED', message: 'Önce kayıt olunmalıdır.' });
    }

    const me = peers.get(boundId);
    if (me) me.lastSeen = Date.now();

    if (type === MSG.CHECK_PEER) {
      const targetId = normalizeId(msg.targetId);
      const target = peers.get(targetId);
      return sendJson(ws, {
        type: MSG.PEER_STATUS,
        targetId,
        online: Boolean(target && target.ws.readyState === 1),
        alias: target ? target.alias : null,
        platform: target ? target.platform : null
      });
    }

    if (type === MSG.CONNECT_REQUEST) {
      const targetId = normalizeId(msg.targetId);
      const sessionId = String(msg.sessionId || crypto.randomBytes(8).toString('hex'));

      if (!isValidId(targetId)) {
        return sendJson(ws, {
          type: MSG.CONNECT_REJECT,
          sessionId,
          reason: 'Geçersiz 9 haneli ID formatı.'
        });
      }

      if (targetId === boundId) {
        return sendJson(ws, {
          type: MSG.CONNECT_REJECT,
          sessionId,
          reason: 'Kendi cihazınıza aynı oturumdan bağlanamazsınız. Test için tarayıcıdan (http://localhost:4850) bağlanabilirsiniz!'
        });
      }

      const target = peers.get(targetId);
      if (!target || target.ws.readyState !== 1) {
        return sendJson(ws, {
          type: MSG.CONNECT_REJECT,
          sessionId,
          reason: 'Hedef cihaz çevrimdışı veya JustConnect açık değil.'
        });
      }

      sessions.set(sessionId, {
        sessionId,
        hostId: targetId,
        viewerId: boundId,
        createdAt: Date.now()
      });

      return sendJson(target.ws, {
        type: MSG.INCOMING_REQUEST,
        sessionId,
        fromId: boundId,
        viewerName: String(msg.viewerName || (me ? me.alias : 'Misafir')).slice(0, 64),
        fromPlatform: me ? me.platform : 'web'
      });
    }

    // Relay session-scoped signaling messages
    const sessionId = String(msg.sessionId || '');
    const sess = sessions.get(sessionId);
    if (!sess) {
      if (type !== MSG.SESSION_ENDED) {
        return sendJson(ws, { type: MSG.ERROR, code: 'UNKNOWN_SESSION', sessionId, message: 'Oturum bulunamadı veya sonlandı.' });
      }
      return;
    }

    if (boundId !== sess.hostId && boundId !== sess.viewerId) {
      return sendJson(ws, { type: MSG.ERROR, code: 'FORBIDDEN', message: 'Bu oturuma erişim yetkiniz yok.' });
    }

    const otherId = boundId === sess.hostId ? sess.viewerId : sess.hostId;
    const other = peers.get(otherId);

    if (type === MSG.CONNECT_REJECT || type === MSG.SESSION_ENDED) {
      if (other) {
        sendJson(other.ws, { ...msg, fromId: boundId });
      }
      if (!(type === MSG.CONNECT_REJECT && msg.code === 'BAD_PASSWORD')) {
        sessions.delete(sessionId);
      }
      return;
    }

    if (
      type === MSG.AUTH_CHALLENGE ||
      type === MSG.AUTH_RESPONSE ||
      type === MSG.CONNECT_ACCEPT ||
      type === MSG.RTC_OFFER ||
      type === MSG.RTC_ANSWER ||
      type === MSG.RTC_ICE
    ) {
      if (!other || other.ws.readyState !== 1) {
        sessions.delete(sessionId);
        return sendJson(ws, { type: MSG.SESSION_ENDED, sessionId, reason: 'peer-disconnected' });
      }
      sendJson(other.ws, { ...msg, fromId: boundId });
    }
  });

  ws.on('close', () => {
    if (boundId) {
      cleanupPeer(boundId, ws);
    }
  });

  ws.on('error', () => {
    if (boundId) {
      cleanupPeer(boundId, ws);
    }
  });
});

// Keep-alive heartbeat to clear dead sockets promptly
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, HOST, () => {
  console.log(`\x1b[36m[JustConnect Server · by Kochan]\x1b[0m Listening on http://${HOST}:${PORT}`);
  console.log(`  • WebSocket Signaling: ws://localhost:${PORT}`);
  console.log(`  • Zero-Install Web Viewer: http://localhost:${PORT}`);
});
