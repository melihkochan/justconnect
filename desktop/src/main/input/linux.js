const { spawn } = require('child_process');

/**
 * Linux X11 cross-platform input driver using xdotool in persistent stdin mode.
 */
class LinuxInputDriver {
  constructor() {
    this.proc = null;
  }

  start() {
    if (this.proc && !this.proc.killed) return true;
    try {
      this.proc = spawn('xdotool', ['-'], { stdio: ['pipe', 'ignore', 'ignore'] });
      this.proc.on('error', () => { this.proc = null; });
      this.proc.on('exit', () => { this.proc = null; });
      return true;
    } catch {
      return false;
    }
  }

  sendRaw(line) {
    if (!this.proc || this.proc.killed) this.start();
    if (this.proc && this.proc.stdin.writable) {
      this.proc.stdin.write(line + '\n');
    }
  }

  mapBtn(btn) {
    if (btn === 0) return 1;
    if (btn === 1) return 2;
    if (btn === 2) return 3;
    return 1;
  }

  async getPhysicalDisplays() { return null; }
  mouseMove(x, y) { this.sendRaw(`mousemove ${Math.round(x)} ${Math.round(y)}`); }
  mouseDown(btn, x, y) {
    if (typeof x === 'number' && typeof y === 'number') this.mouseMove(x, y);
    this.sendRaw(`mousedown ${this.mapBtn(btn)}`);
  }
  mouseUp(btn, x, y) {
    if (typeof x === 'number' && typeof y === 'number') this.mouseMove(x, y);
    this.sendRaw(`mouseup ${this.mapBtn(btn)}`);
  }
  mouseWheel(_dx, dy) {
    if (dy > 0) this.sendRaw('click 4');
    else if (dy < 0) this.sendRaw('click 5');
  }
  keyDown() {}
  keyUp() {}
  unicodeText(str) {
    if (str) this.sendRaw(`type --delay 0 "${str.replace(/"/g, '\\"')}"`);
  }
  lockWorkstation() {}
  releaseAll() {}
  dispose() {
    if (this.proc && !this.proc.killed) this.proc.kill();
  }
}

module.exports = LinuxInputDriver;
