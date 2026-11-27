const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { app } = require('electron');
const { generateId, normalizeId } = require('./protocol');

// Production default endpoints (can also be changed anytime from Settings -> Ağ)
const DEFAULT_SERVER_URL = process.env.JUSTCONNECT_SERVER_URL || 'wss://justconnect-vbd3.onrender.com';
const DEFAULT_WEB_URL = process.env.JUSTCONNECT_WEB_URL || 'https://justconnect-web.vercel.app/connect';

class ConfigStore {
  constructor() {
    this.filePath = path.join(app.getPath('userData'), 'justconnect-config.json');
    this.data = this.load();
  }

  getDefaults() {
    return {
      deviceId: generateId(),
      deviceSecret: crypto.randomBytes(24).toString('hex'),
      alias: os.hostname() || 'JustConnect PC',
      serverUrl: DEFAULT_SERVER_URL,
      webClientUrl: DEFAULT_WEB_URL,
      unattendedEnabled: false,
      unattendedSalt: crypto.randomBytes(16).toString('hex'),
      unattendedHash: '',
      allowInteractive: true,
      defaultPermissions: {
        control: true,
        clipboard: true,
        files: true,
        audio: true
      },
      defaultQuality: 'balanced',
      customIceServers: [],
      addressBook: [],
      history: [],
      theme: 'dark',
      language: 'tr'
    };
  }

  load() {
    const defaults = this.getDefaults();
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        const merged = {
          ...defaults,
          ...parsed,
          defaultPermissions: {
            ...defaults.defaultPermissions,
            ...(parsed.defaultPermissions || {})
          }
        };
        if (!/^\d{9}$/.test(String(merged.deviceId || ''))) {
          merged.deviceId = generateId();
        }
        // One-time migration from local dev localhost defaults to live public Render + Vercel endpoints
        if (!merged.migratedPublicV1) {
          if (!merged.serverUrl || merged.serverUrl === 'ws://localhost:4850') {
            merged.serverUrl = DEFAULT_SERVER_URL;
          }
          if (!merged.webClientUrl) {
            merged.webClientUrl = DEFAULT_WEB_URL;
          }
          merged.migratedPublicV1 = true;
          this.saveData(merged);
        }
        return merged;
      }
    } catch (err) {
      console.warn('[Store] Failed reading config, using defaults:', err.message);
    }
    this.saveData(defaults);
    return defaults;
  }

  saveData(obj) {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(obj, null, 2), 'utf8');
    } catch (err) {
      console.error('[Store] Failed saving config:', err.message);
    }
  }

  getPublicConfig() {
    const { unattendedHash, deviceSecret, ...rest } = this.data;
    return {
      ...rest,
      hasUnattendedPassword: Boolean(unattendedHash)
    };
  }

  getDeviceSecret() {
    return this.data.deviceSecret;
  }

  update(patch) {
    const allowed = [
      'alias',
      'serverUrl',
      'webClientUrl',
      'unattendedEnabled',
      'allowInteractive',
      'defaultPermissions',
      'defaultQuality',
      'customIceServers',
      'theme',
      'language'
    ];
    for (const key of allowed) {
      if (patch[key] !== undefined) {
        this.data[key] = patch[key];
      }
    }
    this.saveData(this.data);
    return this.getPublicConfig();
  }

  setUnattendedPassword(plainPassword) {
    if (!plainPassword) {
      this.data.unattendedHash = '';
      this.data.unattendedEnabled = false;
    } else {
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = crypto.createHash('sha256').update(`${salt}:${plainPassword}`).digest('hex');
      this.data.unattendedSalt = salt;
      this.data.unattendedHash = hash;
      this.data.unattendedEnabled = true;
    }
    this.saveData(this.data);
    return this.getPublicConfig();
  }

  getAuthChallengeMaterial() {
    return {
      enabled: Boolean(this.data.unattendedEnabled && this.data.unattendedHash),
      salt: this.data.unattendedSalt,
      allowInteractive: Boolean(this.data.allowInteractive)
    };
  }

  verifyUnattendedProof(nonce, clientProofHex) {
    if (!this.data.unattendedEnabled || !this.data.unattendedHash || !nonce || !clientProofHex) {
      return false;
    }
    const expected = crypto
      .createHmac('sha256', this.data.unattendedHash)
      .update(String(nonce))
      .digest('hex');
    try {
      const a = Buffer.from(expected, 'hex');
      const b = Buffer.from(String(clientProofHex), 'hex');
      if (a.length !== b.length) return false;
      return crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  }

  upsertContact(contact) {
    const id = normalizeId(contact.id);
    if (!/^\d{9}$/.test(id)) return this.data.addressBook;
    const entry = {
      id,
      name: String(contact.name || `Cihaz ${id}`).slice(0, 60),
      note: String(contact.note || '').slice(0, 120),
      tag: String(contact.tag || 'Genel').slice(0, 24),
      updatedAt: Date.now()
    };
    const idx = this.data.addressBook.findIndex((c) => c.id === id);
    if (idx >= 0) this.data.addressBook[idx] = { ...this.data.addressBook[idx], ...entry };
    else this.data.addressBook.unshift(entry);
    this.saveData(this.data);
    return this.data.addressBook;
  }

  removeContact(id) {
    const clean = normalizeId(id);
    this.data.addressBook = this.data.addressBook.filter((c) => c.id !== clean);
    this.saveData(this.data);
    return this.data.addressBook;
  }

  addHistory(entry) {
    const item = {
      id: normalizeId(entry.id) || String(entry.id || ''),
      name: String(entry.name || 'Cihaz').slice(0, 64),
      direction: entry.direction === 'in' ? 'in' : 'out',
      status: entry.status || 'completed',
      timestamp: entry.timestamp || Date.now(),
      durationSec: Number(entry.durationSec || 0)
    };
    this.data.history.unshift(item);
    this.data.history = this.data.history.slice(0, 60);
    this.saveData(this.data);
    return this.data.history;
  }

  clearHistory() {
    this.data.history = [];
    this.saveData(this.data);
    return [];
  }
}

module.exports = ConfigStore;
