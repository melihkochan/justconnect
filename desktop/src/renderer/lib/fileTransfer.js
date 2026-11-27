/**
 * Chunked P2P File Transfer Manager over a WebRTC DataChannel ("files").
 */
export class FileTransferManager {
  constructor({ onUpdate, onComplete, onError }) {
    this.dc = null;
    this.onUpdate = onUpdate;
    this.onComplete = onComplete;
    this.onError = onError;
    this.incoming = null;
    this.items = new Map();
  }

  attachChannel(dc) {
    this.dc = dc;
    dc.binaryType = 'arraybuffer';
    dc.onmessage = (ev) => this._handleMessage(ev.data);
  }

  list() {
    return Array.from(this.items.values());
  }

  _emit() {
    this.onUpdate?.(this.list());
  }

  async sendFile(file) {
    if (!this.dc || this.dc.readyState !== 'open') {
      this.onError?.('Dosya kanalı henüz hazır değil.');
      return;
    }

    const id = 'f-' + Math.random().toString(36).slice(2, 10);
    const entry = {
      id,
      name: file.name,
      size: file.size,
      transferred: 0,
      direction: 'out',
      status: 'Gönderiliyor...',
      savedPath: null
    };
    this.items.set(id, entry);
    this._emit();

    const dc = this.dc;
    dc.bufferedAmountLowThreshold = 256 * 1024;
    dc.send(JSON.stringify({ t: 'file-start', id, name: file.name, size: file.size, mime: file.type }));

    const chunkSize = 64 * 1024;
    let offset = 0;

    try {
      while (offset < file.size) {
        if (dc.readyState !== 'open') throw new Error('Bağlantı kapandı');
        if (dc.bufferedAmount > 1024 * 1024) {
          await new Promise((resolve) => {
            const onLow = () => {
              dc.removeEventListener('bufferedamountlow', onLow);
              resolve();
            };
            dc.addEventListener('bufferedamountlow', onLow);
          });
        }
        const chunk = await file.slice(offset, offset + chunkSize).arrayBuffer();
        dc.send(chunk);
        offset += chunk.byteLength;
        entry.transferred = offset;
        this._emit();
      }

      dc.send(JSON.stringify({ t: 'file-end', id }));
      entry.status = 'Gönderildi';
      this._emit();
      this.onComplete?.(entry);
    } catch (err) {
      entry.status = 'Hata';
      this._emit();
      this.onError?.(`Dosya gönderilemedi: ${err.message}`);
    }
  }

  async _handleMessage(data) {
    if (typeof data === 'string') {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }

      if (msg.t === 'file-start') {
        this.incoming = {
          id: msg.id,
          name: msg.name,
          size: msg.size,
          mime: msg.mime,
          chunks: [],
          received: 0
        };
        this.items.set(msg.id, {
          id: msg.id,
          name: msg.name,
          size: msg.size,
          transferred: 0,
          direction: 'in',
          status: 'Alınıyor...',
          savedPath: null
        });
        this._emit();
      } else if (msg.t === 'file-end' && this.incoming) {
        const inc = this.incoming;
        this.incoming = null;
        const entry = this.items.get(inc.id);

        try {
          const totalLen = inc.chunks.reduce((acc, c) => acc + c.byteLength, 0);
          const merged = new Uint8Array(totalLen);
          let pos = 0;
          for (const c of inc.chunks) {
            merged.set(new Uint8Array(c), pos);
            pos += c.byteLength;
          }

          let savedPath = null;
          if (window.justconnect?.saveReceivedFile) {
            savedPath = await window.justconnect.saveReceivedFile(inc.name, merged);
          }

          if (entry) {
            entry.transferred = inc.size;
            entry.status = 'Kaydedildi';
            entry.savedPath = savedPath;
          }
          this._emit();
          this.onComplete?.(entry);
        } catch (err) {
          if (entry) entry.status = 'Kaydedilemedi';
          this._emit();
          this.onError?.(`Dosya kaydedilemedi: ${err.message}`);
        }
      }
      return;
    }

    if (this.incoming && data instanceof ArrayBuffer) {
      this.incoming.chunks.push(data);
      this.incoming.received += data.byteLength;
      const entry = this.items.get(this.incoming.id);
      if (entry) entry.transferred = this.incoming.received;
      this._emit();
    }
  }
}
