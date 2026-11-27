import { FileTransferManager } from './fileTransfer';

const QUALITY_PRESETS = {
  ultra: { maxFps: 60, maxBitrate: 6_500_000, scaleDown: 1 },
  balanced: { maxFps: 30, maxBitrate: 3_000_000, scaleDown: 1 },
  fast: { maxFps: 24, maxBitrate: 1_400_000, scaleDown: 1.35 }
};

export class RtcHostSession {
  constructor({
    sessionId,
    viewerName,
    hostAlias,
    permissions,
    quality = 'balanced',
    iceServers,
    sendSignal,
    onChat,
    onFilesUpdate,
    onFileComplete,
    onStateChange,
    onEnded
  }) {
    this.sessionId = sessionId;
    this.viewerName = viewerName;
    this.hostAlias = hostAlias;
    this.permissions = { ...permissions };
    this.quality = quality;
    this.iceServers = iceServers;
    this.sendSignal = sendSignal;
    this.onChat = onChat;
    this.onFileComplete = onFileComplete;
    this.onStateChange = onStateChange;
    this.onEnded = onEnded;

    this.pc = null;
    this.stream = null;
    this.videoSender = null;
    this.controlDc = null;
    this.mouseDc = null;
    this.filesDc = null;
    this.displays = [];
    this.activeDisplay = 0;
    this.startedAt = Date.now();
    this.unsubClip = null;
    this.disposed = false;

    this.fileManager = new FileTransferManager({
      onUpdate: (items) => onFilesUpdate?.(items),
      onComplete: (item) => onFileComplete?.(item),
      onError: (err) => console.warn('[Host Files]', err)
    });
  }

  async start() {
    this.displays = await window.justconnect.listDisplays();
    this.activeDisplay = 0;

    // Notify viewer that session is accepted along with monitor list
    this.sendSignal({
      type: 'connect-accept',
      sessionId: this.sessionId,
      permissions: this.permissions,
      displays: this.displays,
      hostAlias: this.hostAlias,
      hostPlatform: window.justconnect.platform
    });

    this.stream = await this._captureDisplay(0, this.permissions.audio);

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal({ type: 'rtc-ice', sessionId: this.sessionId, candidate: ev.candidate });
      }
    };

    pc.onconnectionstatechange = () => {
      this.onStateChange?.(pc.connectionState);
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        this.stop('connection-lost');
      }
    };

    for (const track of this.stream.getTracks()) {
      const sender = pc.addTrack(track, this.stream);
      if (track.kind === 'video') {
        this.videoSender = sender;
        try { track.contentHint = 'motion'; } catch {}
      }
    }

    // Prefer hardware-accelerated H.264 / low-latency VP8 for minimal encode lag
    try {
      const caps = RTCRtpSender.getCapabilities?.('video');
      if (caps?.codecs?.length) {
        const sorted = [...caps.codecs].sort((a, b) => {
          const rank = (m) => (m.mimeType === 'video/H264' ? 0 : m.mimeType === 'video/VP8' ? 1 : m.mimeType === 'video/VP9' ? 2 : 3);
          return rank(a) - rank(b);
        });
        const videoTransceiver = pc.getTransceivers().find((t) => t.sender === this.videoSender);
        if (videoTransceiver?.setCodecPreferences) {
          videoTransceiver.setCodecPreferences(sorted);
        }
      }
    } catch {}

    await this._applyVideoEncoding(this.quality);

    // Control DataChannel (reliable ordered for clicks, keys, clipboard, chat)
    const controlDc = pc.createDataChannel('control', { ordered: true });
    this.controlDc = controlDc;
    controlDc.onopen = () => {
      this._sendMeta();
      this._syncClipboardWatch();
    };
    controlDc.onmessage = (ev) => this._handleControl(ev.data, controlDc);

    // Unordered, zero-retransmit fast channel for mouse moves & RTT pings (no head-of-line lag!)
    const mouseDc = pc.createDataChannel('mouse', { ordered: false, maxRetransmits: 0 });
    this.mouseDc = mouseDc;
    mouseDc.onmessage = (ev) => this._handleControl(ev.data, mouseDc);

    // File Transfer DataChannel
    const filesDc = pc.createDataChannel('files', { ordered: true });
    this.filesDc = filesDc;
    this.fileManager.attachChannel(filesDc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.sendSignal({
      type: 'rtc-offer',
      sessionId: this.sessionId,
      sdp: pc.localDescription
    });
  }

  async _captureDisplay(index, includeAudio) {
    const disp = this.displays[index] || this.displays[0];
    await window.justconnect.prepareCapture({
      sourceId: disp?.sourceId,
      includeAudio: Boolean(includeAudio)
    });
    await window.justconnect.setActiveDisplay(index);
    const preset = QUALITY_PRESETS[this.quality] || QUALITY_PRESETS.balanced;

    const videoConstraints = {
      frameRate: { ideal: preset.maxFps, max: 60 }
    };

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: videoConstraints,
        audio: Boolean(includeAudio)
      });
      return stream;
    } catch {
      // Fallback to video-only if loopback audio fails on current OS/device
      return navigator.mediaDevices.getDisplayMedia({
        video: videoConstraints,
        audio: false
      });
    }
  }

  async _applyVideoEncoding(presetKey) {
    if (!this.videoSender) return;
    const preset = QUALITY_PRESETS[presetKey] || QUALITY_PRESETS.balanced;
    try {
      const params = this.videoSender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = preset.maxBitrate;
      params.encodings[0].maxFramerate = preset.maxFps;
      params.encodings[0].scaleResolutionDownBy = preset.scaleDown;
      params.degradationPreference = 'maintain-framerate';
      await this.videoSender.setParameters(params);
    } catch {}
  }

  async switchDisplay(index) {
    if (index < 0 || index >= this.displays.length) return;
    this.activeDisplay = index;
    try {
      const nextStream = await this._captureDisplay(index, false);
      const nextVideo = nextStream.getVideoTracks()[0];
      if (nextVideo && this.videoSender) {
        try { nextVideo.contentHint = 'motion'; } catch {}
        const oldVideo = this.stream?.getVideoTracks()[0];
        await this.videoSender.replaceTrack(nextVideo);
        if (oldVideo) {
          this.stream.removeTrack(oldVideo);
          oldVideo.stop();
        }
        this.stream.addTrack(nextVideo);
        await this._applyVideoEncoding(this.quality);
      }
      this._sendMeta();
    } catch (err) {
      console.error('[Host] Switch display failed:', err);
    }
  }

  async setQuality(presetKey) {
    if (!QUALITY_PRESETS[presetKey]) return;
    this.quality = presetKey;
    await this._applyVideoEncoding(presetKey);
    this._sendMeta();
  }

  updatePermissions(patch) {
    this.permissions = { ...this.permissions, ...patch };
    if (!this.permissions.control) {
      window.justconnect.releaseAllInput();
    }
    if (this.stream) {
      for (const t of this.stream.getAudioTracks()) {
        t.enabled = Boolean(this.permissions.audio);
      }
    }
    this._syncClipboardWatch();
    this._sendControl({ t: 'perms', permissions: this.permissions });
  }

  _syncClipboardWatch() {
    if (this.unsubClip) {
      this.unsubClip();
      this.unsubClip = null;
    }
    const active = Boolean(this.permissions.clipboard && !this.disposed);
    window.justconnect.setClipboardWatch(active);
    if (active) {
      this.unsubClip = window.justconnect.onClipboardChange((text) => {
        if (this.permissions.clipboard) {
          this._sendControl({ t: 'clip', text });
        }
      });
    }
  }

  _sendMeta() {
    this._sendControl({
      t: 'meta',
      hostAlias: this.hostAlias,
      hostPlatform: window.justconnect.platform,
      displays: this.displays,
      activeDisplay: this.activeDisplay,
      permissions: this.permissions,
      quality: this.quality
    });
  }

  _sendControl(obj) {
    if (this.controlDc && this.controlDc.readyState === 'open') {
      this.controlDc.send(JSON.stringify(obj));
    }
  }

  sendChat(text) {
    const ts = Date.now();
    this._sendControl({ t: 'chat', text, ts });
    this.onChat?.({ text, ts, fromMe: true });
  }

  sendFile(file) {
    if (!this.permissions.files) return;
    return this.fileManager.sendFile(file);
  }

  async handleAnswer(sdp) {
    if (!this.pc) return;
    await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
  }

  async handleIce(candidate) {
    if (!this.pc || !candidate) return;
    try {
      await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch {}
  }

  _handleControl(raw, channel = null) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.t === 'mm' || msg.t === 'md' || msg.t === 'mu' || msg.t === 'mw' || msg.t === 'kd' || msg.t === 'ku' || msg.t === 'rel') {
      if (this.permissions.control) {
        window.justconnect.injectInput(msg);
      }
    } else if (msg.t === 'action') {
      if (this.permissions.control) {
        window.justconnect.runHostAction(msg.name);
      }
    } else if (msg.t === 'display') {
      this.switchDisplay(Number(msg.index) || 0);
    } else if (msg.t === 'quality') {
      this.setQuality(msg.preset);
    } else if (msg.t === 'clip') {
      if (this.permissions.clipboard && typeof msg.text === 'string') {
        window.justconnect.writeClipboard(msg.text);
      }
    } else if (msg.t === 'chat' && msg.text) {
      this.onChat?.({ text: msg.text, ts: msg.ts || Date.now(), fromMe: false });
    } else if (msg.t === 'ping') {
      const targetDc = channel && channel.readyState === 'open' ? channel : this.controlDc;
      if (targetDc && targetDc.readyState === 'open') {
        targetDc.send(JSON.stringify({ t: 'pong', ts: msg.ts }));
      }
    }
  }

  stop(reason = 'host-ended', notifyPeer = true) {
    if (this.disposed) return;
    this.disposed = true;

    if (notifyPeer) {
      this.sendSignal({ type: 'session-ended', sessionId: this.sessionId, reason });
    }

    if (this.unsubClip) {
      this.unsubClip();
      this.unsubClip = null;
    }
    window.justconnect.setClipboardWatch(false);
    window.justconnect.releaseAllInput();

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.pc) {
      try { this.pc.close(); } catch {}
      this.pc = null;
    }

    const durationSec = Math.round((Date.now() - this.startedAt) / 1000);
    this.onEnded?.({ sessionId: this.sessionId, reason, durationSec });
  }
}
