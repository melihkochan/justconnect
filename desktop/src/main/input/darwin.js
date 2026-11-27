const { spawn } = require('child_process');

/**
 * macOS cross-platform input driver using Python3 + Quartz/CoreGraphics
 * (Requires macOS Accessibility permission for JustConnect).
 */
const MAC_HELPER_PY = `
import sys
try:
    import Quartz
except Exception:
    sys.stdout.write("NO_QUARTZ\\n")
    sys.stdout.flush()
    sys.exit(0)

sys.stdout.write("READY\\n")
sys.stdout.flush()

def post_mouse(ev_type, x, y, btn=0):
    ev = Quartz.CGEventCreateMouseEvent(None, ev_type, (x, y), btn)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, ev)

for line in sys.stdin:
    parts = line.strip().split()
    if not parts:
        continue
    cmd = parts[0]
    try:
        if cmd == "MM" and len(parts) >= 3:
            post_mouse(Quartz.kCGEventMouseMoved, float(parts[1]), float(parts[2]))
        elif cmd == "MD" and len(parts) >= 4:
            btn = int(parts[1])
            t = Quartz.kCGEventLeftMouseDown if btn == 0 else (Quartz.kCGEventRightMouseDown if btn == 2 else Quartz.kCGEventOtherMouseDown)
            post_mouse(t, float(parts[2]), float(parts[3]), btn)
        elif cmd == "MU" and len(parts) >= 4:
            btn = int(parts[1])
            t = Quartz.kCGEventLeftMouseUp if btn == 0 else (Quartz.kCGEventRightMouseUp if btn == 2 else Quartz.kCGEventOtherMouseUp)
            post_mouse(t, float(parts[2]), float(parts[3]), btn)
        elif cmd == "MW" and len(parts) >= 3:
            dy = int(int(parts[2]) / 40)
            ev = Quartz.CGEventCreateScrollWheelEvent(None, Quartz.kCGScrollEventUnitLine, 1, dy)
            Quartz.CGEventPost(Quartz.kCGHIDEventTap, ev)
        elif cmd == "QUIT":
            break
    except Exception:
        pass
`;

class DarwinInputDriver {
  constructor() {
    this.proc = null;
    this.ready = false;
  }

  start() {
    if (this.proc && !this.proc.killed) return true;
    try {
      this.proc = spawn('python3', ['-c', MAC_HELPER_PY], { stdio: ['pipe', 'pipe', 'pipe'] });
      this.proc.stdout.on('data', (d) => {
        if (d.toString().includes('READY')) this.ready = true;
      });
      this.proc.on('exit', () => {
        this.proc = null;
        this.ready = false;
      });
      return true;
    } catch {
      return false;
    }
  }

  sendRaw(line) {
    if (!this.proc || this.proc.killed) this.start();
    if (this.proc && this.ready && this.proc.stdin.writable) {
      this.proc.stdin.write(line + '\n');
    }
  }

  async getPhysicalDisplays() { return null; }
  mouseMove(x, y) { this.sendRaw(`MM ${Math.round(x)} ${Math.round(y)}`); }
  mouseDown(btn, x, y) { this.sendRaw(`MD ${btn} ${Math.round(x || 0)} ${Math.round(y || 0)}`); }
  mouseUp(btn, x, y) { this.sendRaw(`MU ${btn} ${Math.round(x || 0)} ${Math.round(y || 0)}`); }
  mouseWheel(dx, dy) { this.sendRaw(`MW ${Math.round(dx)} ${Math.round(dy)}`); }
  keyDown() {}
  keyUp() {}
  unicodeText() {}
  lockWorkstation() {}
  releaseAll() {}
  dispose() {
    if (this.proc && !this.proc.killed) {
      try { this.proc.stdin.write('QUIT\n'); } catch {}
      this.proc.kill();
    }
  }
}

module.exports = DarwinInputDriver;
