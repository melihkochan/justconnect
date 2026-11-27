import { FileTransferManager } from './fileTransfer';

export class RtcViewerSession {
  constructor({
    sessionId,
    targetId,
    hostAlias,
    permissions,
    displays,
    iceServers,
    sendSignal,
    onStream,
    onMeta,
    onPermissions,
    onClipboard,
    onChat,
    onFilesUpdate,
    onFileComplete,
    onStats,
    onEnded
  }) {
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.hostAlias = hostAlias;
    this.permissions = permissions || { control: true, clipboard: true, files: true, audio: true };
    this.displays = displays || [];
    this.iceServers = iceServers;
    this.sendSignal = sendSignal;
    this.onStream = onStream;
    this.onMeta = onMeta;
    this.onPermissions = onPermissions;
    this.onClipboard = onClipboard;
    this.onChat = onChat;
    this.onStats = onStats;
    this.onEnded = onEnded;

    this.pc = null;
    this.controlDc = null;
    this.mouseDc = null;
    this.filesDc = null;
    this.startedAt = Date.now();
    this.statsTimer = null;
    this.lastBytes = 0;
    this.lastStatsTs = 0;
    this.lastRttMs = null;
    this.disposed = false;

    this.fileManager = new FileTransferManager({
      onUpdate: (items) => onFilesUpdate?.(items),
      onComplete: (item) => onFileComplete?.(item),
      onError: (err) => console.warn('[Viewer Files]', err)
    });

    this._initPeerConnection();
  }

  _initPeerConnection() {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal({ type: 'rtc-ice', sessionId: this.sessionId, candidate: ev.candidate });
      }
    };

    pc.ontrack = (ev) => {
      try {
        if (ev.receiver) {
          if ('playoutDelayHint' in ev.receiver) ev.receiver.playoutDelayHint = 0;
          if ('jitterBufferTarget' in ev.receiver) ev.receiver.jitterBufferTarget = 0;
        }
      } catch {}
      if (ev.streams && ev.streams[0]) {
        this.onStream?.(ev.streams[0]);
      }
    };

    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      if (dc.label === 'control') {
        this.controlDc = dc;
        dc.onmessage = (m) => this._handleControl(m.data);
      } else if (dc.label === 'mouse') {
        this.mouseDc = dc;
        dc.onmessage = (m) => this._handleControl(m.data);
      } else if (dc.label === 'files') {
        this.filesDc = dc;
        this.fileManager.attachChannel(dc);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.stop('connection-lost', false);
      }
    };

    this._startStats();
  }

  async handleOffer(sdp) {
    if (!this.pc) this._initPeerConnection();
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await this.pc.createAnswer();
    await this.pc.setLocalDescription(answer);
    this.sendSignal({
      type: 'rtc-answer',
      sessionId: this.sessionId,
      sdp: this.pc.localDescription
    });
  }

  async handleIce(candidate) {
    if (!this.pc || !candidate) return;
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {}
  }

  sendControl(obj) {
    if ((obj.t === 'mm' || obj.t === 'ping') && this.mouseDc && this.mouseDc.readyState === 'open') {
      this.mouseDc.send(JSON.stringify(obj));
      return;
    }
    if (this.controlDc && this.controlDc.readyState === 'open') {
      this.controlDc.send(JSON.stringify(obj));
    }
  }

  sendChat(text) {
    const ts = Date.now();
    this.sendControl({ t: 'chat', text, ts });
    this.onChat?.({ text, ts, fromMe: true });
  }

  sendFile(file) {
    return this.fileManager.sendFile(file);
  }

  _handleControl(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.t === 'meta') {
      if (msg.permissions) this.permissions = msg.permissions;
      if (msg.displays) this.displays = msg.displays;
      this.onMeta?.(msg);
    } else if (msg.t === 'perms') {
      this.permissions = msg.permissions;
      this.onPermissions?.(msg.permissions);
    } else if (msg.t === 'clip' && typeof msg.text === 'string') {
      window.justconnect?.writeClipboard(msg.text);
      this.onClipboard?.(msg.text);
    } else if (msg.t === 'chat' && msg.text) {
      this.onChat?.({ text: msg.text, ts: msg.ts || Date.now(), fromMe: false });
    } else if (msg.t === 'pong' && msg.ts) {
      this.lastRttMs = Math.max(1, Math.round(performance.now() - msg.ts));
    }
  }

  _startStats() {
    clearInterval(this.statsTimer);
    this.lastBytes = 0;
    this.lastStatsTs = performance.now();

    this.statsTimer = setInterval(async () => {
      if (!this.pc || this.disposed) return;
      this.sendControl({ t: 'ping', ts: performance.now() });
      try {
        const stats = await this.pc.getStats();
        let fps = 0;
        let bytes = 0;
        let width = 0;
        let height = 0;
        let rtt = this.lastRttMs;
        let transport = 'P2P';

        stats.forEach((r) => {
          if (r.type === 'inbound-rtp' && r.kind === 'video') {
            fps = Math.round(r.framesPerSecond || 0);
            bytes = r.bytesReceived || 0;
            width = r.frameWidth || 0;
            height = r.frameHeight || 0;
          }
          if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.bytesReceived > 0)) {
            if (typeof r.currentRoundTripTime === 'number') {
              rtt = Math.max(1, Math.round(r.currentRoundTripTime * 1000));
            }
            const local = stats.get(r.localCandidateId);
            const remote = stats.get(r.remoteCandidateId);
            if ((local && local.candidateType === 'relay') || (remote && remote.candidateType === 'relay')) {
              transport = 'Relay';
            }
          }
        });

        const now = performance.now();
        const dt = (now - this.lastStatsTs) / 1000;
        const mbps = dt > 0 && this.lastBytes > 0 ? Number((((bytes - this.lastBytes) * 8) / (dt * 1e6)).toFixed(1)) : 0;
        this.lastBytes = bytes;
        this.lastStatsTs = now;
        this.onStats?.({ rtt, fps, mbps, width, height, transport });
      } catch {}
    }, 1500);
  }

  stop(reason = 'viewer-closed', notifyPeer = true) {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.statsTimer);

    if (notifyPeer) {
      this.sendControl({ t: 'rel' });
      this.sendSignal({ type: 'session-ended', sessionId: this.sessionId, reason });
    }

    if (this.pc) {
      try { this.pc.close(); } catch {}
      this.pc = null;
    }

    const durationSec = Math.round((Date.now() - this.startedAt) / 1000);
    this.onEnded?.({ sessionId: this.sessionId, reason, durationSec });
  }
}
