const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { app } = require('electron');

class Win32InputDriver {
  constructor() {
    this.proc = null;
    this.ready = false;
    this.pendingLines = [];
    this.buffer = '';
    this.waiters = [];
  }

  getHelperPath() {
    if (app && app.isPackaged && process.resourcesPath) {
      const prodPath = path.join(process.resourcesPath, 'native', 'bin', 'WinInputHelper.exe');
      if (fs.existsSync(prodPath)) return prodPath;
    }
    const devPath = path.resolve(__dirname, '../../../native/bin/WinInputHelper.exe');
    if (fs.existsSync(devPath)) return devPath;
    if (process.resourcesPath) {
      const fallbackProd = path.join(process.resourcesPath, 'native', 'bin', 'WinInputHelper.exe');
      if (fs.existsSync(fallbackProd)) return fallbackProd;
    }
    return devPath;
  }

  start() {
    if (this.proc && !this.proc.killed) return true;

    const exePath = this.getHelperPath();
    if (!fs.existsSync(exePath)) {
      console.error('[Input:win32] WinInputHelper.exe not found at:', exePath);
      return false;
    }

    this.ready = false;
    this.proc = spawn(exePath, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });

    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) !== -1) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (line === 'READY') {
          this.ready = true;
          this.flushPending();
        } else if (this.waiters.length > 0) {
          const waiter = this.waiters.shift();
          waiter(line);
        }
      }
    });

    this.proc.stderr.on('data', (data) => {
      console.warn('[Input:win32 stderr]', data.toString());
    });

    this.proc.on('exit', () => {
      this.proc = null;
      this.ready = false;
    });

    return true;
  }

  flushPending() {
    if (!this.proc || !this.ready || !this.proc.stdin.writable) return;
    while (this.pendingLines.length > 0) {
      const line = this.pendingLines.shift();
      this.proc.stdin.write(line + '\n');
    }
  }

  sendRaw(line) {
    if (!this.proc || this.proc.killed) {
      if (!this.start()) return;
    }
    if (!this.ready || !this.proc.stdin.writable) {
      if (this.pendingLines.length < 256) {
        this.pendingLines.push(line);
      }
      return;
    }
    this.proc.stdin.write(line + '\n');
  }

  query(cmd, timeoutMs = 1500) {
    return new Promise((resolve) => {
      if (!this.proc || this.proc.killed) {
        if (!this.start()) return resolve(null);
      }
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      }, timeoutMs);

      this.waiters.push((line) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(line);
        }
      });

      this.sendRaw(cmd);
    });
  }

  async getPhysicalDisplays() {
    const res = await this.query('DISPLAYS');
    if (!res || !res.startsWith('DISPLAYS ')) return null;
    const parts = res.slice(9).split(';');
    if (parts.length < 2) return null;
    const [vx, vy, vw, vh] = parts[0].split(',').map(Number);
    const monitors = parts.slice(1).map((seg) => {
      const [left, top, width, height, primary, device] = seg.split(',');
      return {
        left: Number(left),
        top: Number(top),
        width: Number(width),
        height: Number(height),
        primary: primary === '1',
        device: device || ''
      };
    });
    return { virtual: { x: vx, y: vy, width: vw, height: vh }, monitors };
  }

  mouseMove(physX, physY) {
    this.sendRaw(`MM ${Math.round(physX)} ${Math.round(physY)}`);
  }

  mouseDown(button, physX, physY) {
    if (typeof physX === 'number' && typeof physY === 'number') {
      this.sendRaw(`MD ${button} ${Math.round(physX)} ${Math.round(physY)}`);
    } else {
      this.sendRaw(`MD ${button}`);
    }
  }

  mouseUp(button, physX, physY) {
    if (typeof physX === 'number' && typeof physY === 'number') {
      this.sendRaw(`MU ${button} ${Math.round(physX)} ${Math.round(physY)}`);
    } else {
      this.sendRaw(`MU ${button}`);
    }
  }

  mouseWheel(dx, dy) {
    this.sendRaw(`MW ${Math.round(dx)} ${Math.round(dy)}`);
  }

  keyDown(vk, extended = false) {
    this.sendRaw(`KD ${vk} ${extended ? 1 : 0}`);
  }

  keyUp(vk, extended = false) {
    this.sendRaw(`KU ${vk} ${extended ? 1 : 0}`);
  }

  unicodeText(str) {
    if (!str) return;
    for (let i = 0; i < str.length; i++) {
      const hex = str.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
      this.sendRaw(`UT ${hex}`);
    }
  }

  lockWorkstation() {
    this.sendRaw('LOCK');
  }

  releaseAll() {
    this.sendRaw('REL');
  }

  dispose() {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write('QUIT\n');
      } catch {}
      setTimeout(() => {
        if (this.proc && !this.proc.killed) this.proc.kill();
      }, 200);
    }
  }
}

module.exports = Win32InputDriver;
