export class SignalingClient {
  constructor({ onStatus, onMessage }) {
    this.onStatus = onStatus;
    this.onMessage = onMessage;
    this.ws = null;
    this.url = '';
    this.regInfo = null;
    this.reconnectTimer = null;
    this.pingTimer = null;
    this.closedIntentionally = false;
    this.iceServers = [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' }
    ];
  }

  connect(url, regInfo) {
    this.url = url;
    this.regInfo = regInfo;
    this.closedIntentionally = false;
    this._cleanupSocket();
    this._open();
  }

  updateRegistration(regInfo) {
    this.regInfo = { ...this.regInfo, ...regInfo };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'register', ...this.regInfo });
    }
  }

  _open() {
    if (!this.url) return;
    this.onStatus?.('connecting', 'Sunucuya bağlanıyor...');

    let ws;
    try {
      ws = new WebSocket(this.url);
    } catch {
      this.onStatus?.('offline', 'Geçersiz sunucu adresi');
      this._scheduleReconnect();
      return;
    }

    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.send({ type: 'register', ...this.regInfo });
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.send({ type: 'ping', ts: Date.now() });
        }
      }, 20000);
    };

    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type === 'registered') {
        if (Array.isArray(msg.iceServers) && msg.iceServers.length > 0) {
          this.iceServers = msg.iceServers;
        }
        this.onStatus?.('online', `Çevrimiçi (${msg.onlinePeers || 1} cihaz)`, msg.onlinePeers || 1);
      }
      this.onMessage?.(msg);
    };

    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.pingTimer);
      if (!this.closedIntentionally) {
        this.onStatus?.('offline', 'Sunucu bekleniyor...');
        this._scheduleReconnect();
      }
    };

    ws.onerror = () => {
      if (this.ws !== ws) return;
      this.onStatus?.('offline', 'Sunucuya erişilemiyor');
    };
  }

  _scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    if (this.closedIntentionally) return;
    this.reconnectTimer = setTimeout(() => this._open(), 3000);
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  _cleanupSocket() {
    clearTimeout(this.reconnectTimer);
    clearInterval(this.pingTimer);
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      try {
        old.onopen = old.onmessage = old.onclose = old.onerror = null;
        old.close();
      } catch {}
    }
  }

  disconnect() {
    this.closedIntentionally = true;
    this._cleanupSocket();
    this.onStatus?.('offline', 'Bağlantı kesildi');
  }
}
