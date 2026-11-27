const {
  app,
  BrowserWindow,
  ipcMain,
  desktopCapturer,
  screen,
  session,
  clipboard,
  shell,
  Tray,
  Menu,
  nativeImage,
  powerSaveBlocker
} = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// Prevent Chromium from throttling background/occluded Electron Host renderer
// (Fixes 1000-4000ms latency spikes & 0 FPS freezes when switching windows!)
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
if (process.platform === 'win32') {
  app.setAppUserModelId('com.kochan.justconnect');
}

const ConfigStore = require('./store');
const { createInputDriver } = require('./input');
const { mapCodeToVk } = require('./keyMap');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let store = null;
let inputDriver = null;
let powerBlockerId = null;

// Display & Capture state
let cachedDisplays = [];
let activeDisplayIndex = 0;
let pendingCapture = { sourceId: null, includeAudio: true };

// Clipboard sync loop state
let clipboardWatchTimer = null;
let lastClipboardText = '';
let ignoreNextClipboardText = '';

function getDownloadsDir() {
  const dir = path.join(app.getPath('downloads'), 'JustConnect');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function loadAppIcon(forTray = false) {
  const resIconsDir = process.resourcesPath ? path.join(process.resourcesPath, 'icons') : null;
  const pngCandidates = forTray
    ? [
        resIconsDir && path.join(resIconsDir, 'tray.png'),
        resIconsDir && path.join(resIconsDir, 'icon.png'),
        path.join(__dirname, 'assets', 'tray.png'),
        path.join(__dirname, 'assets', 'icon.png'),
        path.resolve(__dirname, '../../build/icon.png')
      ].filter(Boolean)
    : [
        resIconsDir && path.join(resIconsDir, 'icon.png'),
        path.join(__dirname, 'assets', 'icon.png'),
        path.resolve(__dirname, '../../build/icon.png')
      ].filter(Boolean);

  for (const p of pngCandidates) {
    try {
      if (fs.existsSync(p)) {
        // createFromBuffer works reliably both from real disk AND inside app.asar on Windows!
        const img = nativeImage.createFromBuffer(fs.readFileSync(p));
        if (!img.isEmpty()) {
          return img;
        }
      }
    } catch {}
  }
  return nativeImage.createEmpty();
}

async function enumerateDisplays() {
  const electronDisplays = screen.getAllDisplays();
  const primaryId = screen.getPrimaryDisplay().id;
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 160, height: 90 }
  });

  // Also ask native Windows helper for exact physical monitor rects if available
  const nativeInfo = inputDriver ? await inputDriver.getPhysicalDisplays().catch(() => null) : null;

  const list = sources.map((src, idx) => {
    const matched =
      electronDisplays.find((d) => String(d.id) === String(src.display_id)) ||
      electronDisplays[idx] ||
      screen.getPrimaryDisplay();

    let physRect = {
      left: matched.bounds.x,
      top: matched.bounds.y,
      width: Math.round(matched.bounds.width * (matched.scaleFactor || 1)),
      height: Math.round(matched.bounds.height * (matched.scaleFactor || 1))
    };

    if (process.platform === 'win32' && typeof screen.dipToScreenRect === 'function') {
      try {
        const r = screen.dipToScreenRect(null, matched.bounds);
        physRect = { left: r.x, top: r.y, width: r.width, height: r.height };
      } catch {}
    }

    // Cross-validate against Win32 EnumDisplayMonitors if lengths match
    if (nativeInfo && nativeInfo.monitors && nativeInfo.monitors.length > 0) {
      const exact = nativeInfo.monitors.find(
        (m) => Math.abs(m.left - physRect.left) <= 4 && Math.abs(m.top - physRect.top) <= 4
      );
      if (exact) {
        physRect = { left: exact.left, top: exact.top, width: exact.width, height: exact.height };
      }
    }

    return {
      index: idx,
      sourceId: src.id,
      displayId: String(matched.id),
      name: src.name || matched.label || `Ekran ${idx + 1}`,
      primary: matched.id === primaryId,
      scaleFactor: matched.scaleFactor || 1,
      left: physRect.left,
      top: physRect.top,
      width: physRect.width,
      height: physRect.height
    };
  });

  // Put primary display first for intuitive default
  list.sort((a, b) => Number(b.primary) - Number(a.primary));
  list.forEach((d, i) => {
    d.index = i;
  });

  cachedDisplays = list;
  if (activeDisplayIndex >= cachedDisplays.length) activeDisplayIndex = 0;
  return cachedDisplays;
}

function normalizedToPhysical(nx, ny) {
  const disp = cachedDisplays[activeDisplayIndex] || cachedDisplays[0];
  if (!disp) {
    const p = screen.getPrimaryDisplay();
    return {
      x: Math.round(p.bounds.x + nx * p.bounds.width),
      y: Math.round(p.bounds.y + ny * p.bounds.height)
    };
  }
  const cx = Math.max(0, Math.min(1, Number(nx) || 0));
  const cy = Math.max(0, Math.min(1, Number(ny) || 0));
  return {
    x: Math.round(disp.left + cx * Math.max(1, disp.width - 1)),
    y: Math.round(disp.top + cy * Math.max(1, disp.height - 1))
  };
}

function handleInjectInput(ev) {
  if (!inputDriver || !ev || !ev.t) return;

  if (ev.t === 'mm') {
    const pt = normalizedToPhysical(ev.x, ev.y);
    inputDriver.mouseMove(pt.x, pt.y);
  } else if (ev.t === 'md') {
    if (typeof ev.x === 'number' && typeof ev.y === 'number') {
      const pt = normalizedToPhysical(ev.x, ev.y);
      inputDriver.mouseDown(Number(ev.b) || 0, pt.x, pt.y);
    } else {
      inputDriver.mouseDown(Number(ev.b) || 0);
    }
  } else if (ev.t === 'mu') {
    if (typeof ev.x === 'number' && typeof ev.y === 'number') {
      const pt = normalizedToPhysical(ev.x, ev.y);
      inputDriver.mouseUp(Number(ev.b) || 0, pt.x, pt.y);
    } else {
      inputDriver.mouseUp(Number(ev.b) || 0);
    }
  } else if (ev.t === 'mw') {
    inputDriver.mouseWheel(Number(ev.dx) || 0, Number(ev.dy) || 0);
  } else if (ev.t === 'kd' || ev.t === 'ku') {
    const isDown = ev.t === 'kd';
    const smartMode = ev.mode !== 'raw';
    const hasShortcutMod = Boolean(ev.ctrl || ev.alt || ev.meta);
    const isSinglePrintable = typeof ev.key === 'string' && ev.key.length === 1 && ev.code !== 'Space';

    // Smart layout-independent Unicode typing for normal text (Turkish ğüşıİöç & symbols!)
    if (smartMode && !hasShortcutMod && isSinglePrintable) {
      if (isDown) {
        inputDriver.unicodeText(ev.key);
      }
      return;
    }

    const mapped = mapCodeToVk(ev.code);
    if (mapped) {
      if (isDown) inputDriver.keyDown(mapped.vk, mapped.ext);
      else inputDriver.keyUp(mapped.vk, mapped.ext);
    } else if (isDown && isSinglePrintable) {
      inputDriver.unicodeText(ev.key);
    }
  } else if (ev.t === 'rel') {
    inputDriver.releaseAll();
  }
}

function handleHostAction(action) {
  if (!inputDriver) return;
  if (action === 'lock') {
    inputDriver.lockWorkstation();
  } else if (action === 'taskmgr') {
    // Ctrl + Shift + Esc
    inputDriver.keyDown(0xA2, false);
    inputDriver.keyDown(0xA0, false);
    inputDriver.keyDown(0x1B, false);
    inputDriver.keyUp(0x1B, false);
    inputDriver.keyUp(0xA0, false);
    inputDriver.keyUp(0xA2, false);
  } else if (action === 'desktop') {
    // Win + D
    inputDriver.keyDown(0x5B, true);
    inputDriver.keyDown(0x44, false);
    inputDriver.keyUp(0x44, false);
    inputDriver.keyUp(0x5B, true);
  } else if (action === 'altTab') {
    // Alt + Tab
    inputDriver.keyDown(0xA4, false);
    inputDriver.keyDown(0x09, false);
    inputDriver.keyUp(0x09, false);
    inputDriver.keyUp(0xA4, false);
  }
}

function setClipboardWatching(enabled) {
  if (clipboardWatchTimer) {
    clearInterval(clipboardWatchTimer);
    clipboardWatchTimer = null;
  }
  if (!enabled) return;

  lastClipboardText = clipboard.readText() || '';
  clipboardWatchTimer = setInterval(() => {
    try {
      const current = clipboard.readText() || '';
      if (current && current !== lastClipboardText) {
        lastClipboardText = current;
        if (current === ignoreNextClipboardText) {
          ignoreNextClipboardText = '';
          return;
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('clipboard:changed', current);
        }
      }
    } catch {}
  }, 600);
}

function setupDisplayMediaHandler() {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      let chosen = sources.find((s) => s.id === pendingCapture.sourceId);
      if (!chosen && cachedDisplays[activeDisplayIndex]) {
        chosen = sources.find((s) => s.id === cachedDisplays[activeDisplayIndex].sourceId);
      }
      if (!chosen) chosen = sources[0];

      if (!chosen) {
        return callback({});
      }

      const response = { video: chosen };
      if (pendingCapture.includeAudio && process.platform === 'win32') {
        response.audio = 'loopback';
      }
      callback(response);
    } catch (err) {
      console.error('[DisplayMedia] Error:', err);
      callback({});
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 980,
    minHeight: 650,
    frame: false,
    title: 'JustConnect — by Kochan',
    backgroundColor: '#040814',
    icon: loadAppIcon(false),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  const isDev = !app.isPackaged && process.env.NODE_ENV !== 'production';
  const prodHtml = path.join(__dirname, '../../dist-renderer/index.html');

  if (isDev && !process.env.JUSTCONNECT_USE_DIST) {
    mainWindow.loadURL('http://localhost:5179').catch(() => {
      if (fs.existsSync(prodHtml)) mainWindow.loadFile(prodHtml);
    });
  } else if (fs.existsSync(prodHtml)) {
    mainWindow.loadFile(prodHtml);
  } else {
    mainWindow.loadURL('http://localhost:5179');
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting && tray) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
}

function createTray() {
  try {
    tray = new Tray(loadAppIcon(true));
    tray.setToolTip('JustConnect — by Kochan');
    const menu = Menu.buildFromTemplate([
      {
        label: 'JustConnect Penceresini Aç',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          }
        }
      },
      { type: 'separator' },
      {
        label: 'Çıkış',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(menu);
    tray.on('double-click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });
  } catch (err) {
    console.warn('[Tray] Unavailable:', err.message);
  }
}

function registerIpc() {
  ipcMain.handle('config:get', () => store.getPublicConfig());
  ipcMain.handle('config:getSecret', () => store.getDeviceSecret());
  ipcMain.handle('config:getAuthMaterial', () => store.getAuthChallengeMaterial());
  ipcMain.handle('config:update', (_e, patch) => store.update(patch));
  ipcMain.handle('config:setPassword', (_e, pw) => store.setUnattendedPassword(pw));
  ipcMain.handle('config:verifyProof', (_e, { nonce, proof }) => store.verifyUnattendedProof(nonce, proof));

  ipcMain.handle('contacts:upsert', (_e, c) => store.upsertContact(c));
  ipcMain.handle('contacts:remove', (_e, id) => store.removeContact(id));
  ipcMain.handle('history:add', (_e, entry) => store.addHistory(entry));
  ipcMain.handle('history:clear', () => store.clearHistory());

  ipcMain.handle('display:list', () => enumerateDisplays());
  ipcMain.handle('display:prepareCapture', async (_e, opts) => {
    if (!cachedDisplays.length) await enumerateDisplays();
    pendingCapture = {
      sourceId: opts?.sourceId || cachedDisplays[activeDisplayIndex]?.sourceId || null,
      includeAudio: opts?.includeAudio !== false
    };
    const foundIdx = cachedDisplays.findIndex((d) => d.sourceId === pendingCapture.sourceId);
    if (foundIdx >= 0) activeDisplayIndex = foundIdx;
    return { ok: true, activeDisplayIndex, displays: cachedDisplays };
  });
  ipcMain.handle('display:setActive', async (_e, index) => {
    if (!cachedDisplays.length) await enumerateDisplays();
    const safeIdx = Math.max(0, Math.min(cachedDisplays.length - 1, Number(index) || 0));
    activeDisplayIndex = safeIdx;
    return cachedDisplays[activeDisplayIndex];
  });

  ipcMain.on('input:inject', (_e, ev) => handleInjectInput(ev));
  ipcMain.on('input:releaseAll', () => inputDriver && inputDriver.releaseAll());
  ipcMain.on('input:action', (_e, action) => handleHostAction(action));

  ipcMain.handle('clipboard:read', () => clipboard.readText() || '');
  ipcMain.handle('clipboard:write', (_e, text) => {
    if (typeof text === 'string') {
      ignoreNextClipboardText = text;
      lastClipboardText = text;
      clipboard.writeText(text);
    }
    return true;
  });
  ipcMain.on('clipboard:watch', (_e, enabled) => {
    setClipboardWatching(Boolean(enabled));
    if (enabled && powerBlockerId === null) {
      powerBlockerId = powerSaveBlocker.start('prevent-display-sleep');
    } else if (!enabled && powerBlockerId !== null) {
      if (powerSaveBlocker.isStarted(powerBlockerId)) powerSaveBlocker.stop(powerBlockerId);
      powerBlockerId = null;
    }
  });

  ipcMain.handle('files:save', (_e, { name, buffer }) => {
    const dir = getDownloadsDir();
    const safeBase = path.basename(String(name || 'dosya.bin')).replace(/[<>:"/\\|?*\x00-\x1F]/g, '_');
    const ext = path.extname(safeBase);
    const stem = path.basename(safeBase, ext);

    let target = path.join(dir, safeBase);
    let counter = 1;
    while (fs.existsSync(target)) {
      target = path.join(dir, `${stem} (${counter++})${ext}`);
    }
    fs.writeFileSync(target, Buffer.from(buffer));
    return target;
  });

  ipcMain.handle('files:show', (_e, filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
    }
  });

  ipcMain.handle('files:openFolder', () => {
    shell.openPath(getDownloadsDir());
  });

  ipcMain.on('window:bringToFront', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });

  ipcMain.on('window:minimize', () => {
    if (mainWindow) mainWindow.minimize();
  });

  ipcMain.on('window:toggleMaximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });

  ipcMain.on('window:close', () => {
    if (mainWindow) mainWindow.close();
  });

  ipcMain.on('window:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('shell:openExternal', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) {
      return shell.openExternal(url);
    }
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    hostname: os.hostname(),
    downloadsDir: getDownloadsDir(),
    brand: 'JustConnect by Kochan',
    website: 'https://www.melihkochan.com'
  }));
}

app.whenReady().then(async () => {
  store = new ConfigStore();
  inputDriver = createInputDriver();
  inputDriver.start();

  setupDisplayMediaHandler();
  registerIpc();
  await enumerateDisplays().catch(() => {});
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow.show();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  setClipboardWatching(false);
  if (inputDriver) {
    inputDriver.releaseAll();
    inputDriver.dispose();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
