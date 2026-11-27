import React, { useEffect, useRef, useState } from 'react';
import {
  Monitor,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Clipboard,
  FolderUp,
  MessageSquare,
  PhoneOff,
  Keyboard,
  Zap,
  Send,
  FolderOpen,
  Lock
} from 'lucide-react';
import { formatId, formatBytes } from '../lib/utils';

export function ViewerSession({
  sessionInfo,
  stream,
  stats,
  chatMessages,
  transfers,
  onSendControl,
  onSendChat,
  onSendFile,
  onDisconnect,
  onToast
}) {
  const videoRef = useRef(null);
  const wrapRef = useRef(null);
  const rootRef = useRef(null);
  const lastMoveRef = useRef(0);

  const [fitMode, setFitMode] = useState(true);
  const [audioOn, setAudioOn] = useState(true);
  const [keyMode, setKeyMode] = useState('smart'); // 'smart' | 'raw'
  const [quality, setQuality] = useState(sessionInfo.quality || 'balanced');
  const [activeDisplay, setActiveDisplay] = useState(sessionInfo.activeDisplay || 0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [drawer, setDrawer] = useState(null); // null | 'files' | 'chat' | 'actions'
  const [chatText, setChatText] = useState('');

  useEffect(() => {
    setActiveDisplay(sessionInfo.activeDisplay || 0);
    if (sessionInfo.quality) setQuality(sessionInfo.quality);
  }, [sessionInfo.activeDisplay, sessionInfo.quality]);

  useEffect(() => {
    const video = videoRef.current;
    if (video && stream) {
      video.srcObject = stream;
      video.muted = !audioOn;
      video.play().catch(() => {});
    }
  }, [stream]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = !audioOn;
    }
  }, [audioOn]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    const onBlur = () => onSendControl({ t: 'rel' });
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('blur', onBlur);
    };
  }, [onSendControl]);

  const canControl = Boolean(sessionInfo.permissions?.control);

  const getCoords = (ev) => {
    const video = videoRef.current;
    if (!video) return null;
    const rect = video.getBoundingClientRect();
    const vw = video.videoWidth || rect.width;
    const vh = video.videoHeight || rect.height;
    if (!vw || !vh || !rect.width || !rect.height) return null;

    let renderW = rect.width;
    let renderH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (fitMode) {
      const videoAspect = vw / vh;
      const elemAspect = rect.width / rect.height;
      if (elemAspect > videoAspect) {
        renderH = rect.height;
        renderW = renderH * videoAspect;
        offsetX = (rect.width - renderW) / 2;
      } else {
        renderW = rect.width;
        renderH = renderW / videoAspect;
        offsetY = (rect.height - renderH) / 2;
      }
    }

    const x = (ev.clientX - rect.left - offsetX) / renderW;
    const y = (ev.clientY - rect.top - offsetY) / renderH;
    if (x < 0 || x > 1 || y < 0 || y > 1) return null;
    return { x: Number(x.toFixed(5)), y: Number(y.toFixed(5)) };
  };

  const handleMouseMove = (e) => {
    if (!canControl) return;
    const now = performance.now();
    if (now - lastMoveRef.current < 10) return;
    const pt = getCoords(e);
    if (!pt) return;
    lastMoveRef.current = now;
    onSendControl({ t: 'mm', x: pt.x, y: pt.y });
  };

  const handleMouseDown = (e) => {
    wrapRef.current?.focus();
    if (!canControl) return;
    e.preventDefault();
    const pt = getCoords(e);
    if (!pt) return;
    onSendControl({ t: 'md', b: e.button, x: pt.x, y: pt.y });
  };

  const handleMouseUp = (e) => {
    if (!canControl) return;
    const pt = getCoords(e);
    onSendControl({ t: 'mu', b: e.button, x: pt?.x, y: pt?.y });
  };

  const handleWheel = (e) => {
    if (!canControl) return;
    e.preventDefault();
    const dy = e.deltaY > 0 ? -120 : (e.deltaY < 0 ? 120 : 0);
    const dx = e.deltaX > 0 ? 120 : (e.deltaX < 0 ? -120 : 0);
    onSendControl({ t: 'mw', dx, dy });
  };

  const handleKeyDown = (e) => {
    if (!canControl) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    e.preventDefault();
    onSendControl({
      t: 'kd',
      code: e.code,
      key: e.key,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
      mode: keyMode
    });
  };

  const handleKeyUp = (e) => {
    if (!canControl) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    e.preventDefault();
    onSendControl({
      t: 'ku',
      code: e.code,
      key: e.key,
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
      mode: keyMode
    });
  };

  const handleSendClipboard = async () => {
    const text = await window.justconnect.readClipboard();
    if (text) {
      onSendControl({ t: 'clip', text });
      onToast('Panonuz uzak bilgisayara gönderildi.');
    } else {
      onToast('Panonuzda metin bulunamadı.');
    }
    wrapRef.current?.focus();
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      rootRef.current?.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const displays = sessionInfo.displays || [];

  return (
    <div ref={rootRef} className="viewer-shell">
      <div className="viewer-bar">
        <div className="vb-group">
          <Monitor size={16} className="text-cyan" />
          <span className="vb-host">
            {sessionInfo.hostAlias || formatId(sessionInfo.targetId)}
          </span>
          <span className="vb-stats">
            {stats.rtt ?? '—'} ms · {stats.fps || 0} fps · {stats.mbps || 0} Mbps · {stats.transport || 'P2P'}
          </span>
        </div>

        <div className="vb-group vb-tools">
          {displays.length > 1 && (
            <select
              className="vb-select"
              value={activeDisplay}
              onChange={(e) => {
                const idx = Number(e.target.value);
                setActiveDisplay(idx);
                onSendControl({ t: 'display', index: idx });
                wrapRef.current?.focus();
              }}
              title="Monitör Değiştir"
            >
              {displays.map((d, i) => (
                <option key={d.sourceId || i} value={i}>
                  Ekran {i + 1} ({d.width}×{d.height}){d.primary ? ' ★' : ''}
                </option>
              ))}
            </select>
          )}

          <select
            className="vb-select"
            value={quality}
            onChange={(e) => {
              setQuality(e.target.value);
              onSendControl({ t: 'quality', preset: e.target.value });
              wrapRef.current?.focus();
            }}
            title="Kalite Profili"
          >
            <option value="ultra">Ultra 60fps</option>
            <option value="balanced">Dengeli 30fps</option>
            <option value="fast">Hızlı 720p</option>
          </select>

          <button
            type="button"
            className={`vb-btn ${keyMode === 'raw' ? 'active' : ''}`}
            onClick={() => {
              setKeyMode((m) => (m === 'smart' ? 'raw' : 'smart'));
              wrapRef.current?.focus();
            }}
            title="Klavye Modu: Akıllı (Türkçe uyumlu) veya Oyun/Ham (ScanCode)"
          >
            <Keyboard size={14} />
            <span>{keyMode === 'smart' ? 'TR/Akıllı' : 'Oyun/Ham'}</span>
          </button>

          <button
            type="button"
            className={`vb-btn ${drawer === 'actions' ? 'active' : ''}`}
            onClick={() => setDrawer(drawer === 'actions' ? null : 'actions')}
            title="Hızlı Kısayollar"
          >
            <Zap size={14} />
          </button>

          <button
            type="button"
            className={`vb-btn ${audioOn ? 'active' : ''}`}
            onClick={() => setAudioOn((v) => !v)}
            title="Uzak Sesi Aç/Kapat"
          >
            {audioOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>

          <button type="button" className="vb-btn" onClick={handleSendClipboard} title="Panoyu Uzak PC'ye Gönder">
            <Clipboard size={14} />
          </button>

          <button
            type="button"
            className={`vb-btn ${drawer === 'files' ? 'active' : ''}`}
            onClick={() => setDrawer(drawer === 'files' ? null : 'files')}
            title="Dosya Transferi"
          >
            <FolderUp size={14} />
          </button>

          <button
            type="button"
            className={`vb-btn ${drawer === 'chat' ? 'active' : ''}`}
            onClick={() => setDrawer(drawer === 'chat' ? null : 'chat')}
            title="Sohbet"
          >
            <MessageSquare size={14} />
          </button>

          <button
            type="button"
            className="vb-btn"
            onClick={() => setFitMode((v) => !v)}
            title="Ekrana Sığdır / 1:1 Boyut"
          >
            {fitMode ? 'Sığdır' : '1:1'}
          </button>

          <button type="button" className="vb-btn" onClick={toggleFullscreen} title="Tam Ekran">
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <button type="button" className="vb-btn vb-danger" onClick={onDisconnect}>
            <PhoneOff size={14} />
            <span>Kes</span>
          </button>
        </div>
      </div>

      <div
        ref={wrapRef}
        className="viewer-stage"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const files = Array.from(e.dataTransfer.files || []);
          if (files.length > 0) {
            setDrawer('files');
            files.forEach((f) => onSendFile(f));
          }
        }}
      >
        {!stream && (
          <div className="connecting-overlay">
            <div className="spinner-lg" />
            <div>Görüntü akışı kuruluyor (P2P WebRTC)...</div>
          </div>
        )}

        <video
          ref={videoRef}
          autoPlay
          playsInline
          className={`remote-video ${fitMode ? 'fit' : 'original'}`}
          onContextMenu={(e) => e.preventDefault()}
          onMouseMove={handleMouseMove}
          onMouseDown={handleMouseDown}
          onMouseUp={handleMouseUp}
          onWheel={handleWheel}
        />

        {!canControl && (
          <div className="view-only-badge">Sadece İzleme Modu — Fare &amp; Klavye Kapalı</div>
        )}

        {drawer === 'actions' && (
          <div className="viewer-popover">
            <div className="fp-head">
              <strong>Hızlı Komutlar</strong>
              <button type="button" className="icon-btn" onClick={() => setDrawer(null)}>✕</button>
            </div>
            <div className="actions-grid">
              <button type="button" className="btn-secondary" onClick={() => onSendControl({ t: 'action', name: 'taskmgr' })}>
                Görev Yöneticisi (Ctrl+Shift+Esc)
              </button>
              <button type="button" className="btn-secondary" onClick={() => onSendControl({ t: 'action', name: 'desktop' })}>
                Masaüstünü Göster (Win+D)
              </button>
              <button type="button" className="btn-secondary" onClick={() => onSendControl({ t: 'action', name: 'altTab' })}>
                Pencere Değiştir (Alt+Tab)
              </button>
              <button type="button" className="btn-danger-outline" onClick={() => onSendControl({ t: 'action', name: 'lock' })}>
                <Lock size={14} /> Uzak Bilgisayarı Kilitle
              </button>
            </div>
          </div>
        )}

        {drawer === 'files' && (
          <div className="viewer-drawer">
            <div className="fp-head">
              <strong>Dosya Transferi (P2P)</strong>
              <button type="button" className="icon-btn" onClick={() => setDrawer(null)}>✕</button>
            </div>
            <div className="fp-body">
              <label className="dropzone-sm">
                <input
                  type="file"
                  multiple
                  hidden
                  onChange={(e) => {
                    for (const f of Array.from(e.target.files || [])) onSendFile(f);
                    e.target.value = '';
                  }}
                />
                <span>Dosya seçin veya ekrana sürükleyip bırakın</span>
              </label>

              <div className="transfer-stack">
                {transfers.length === 0 && <div className="muted small">Henüz dosya transferi yok.</div>}
                {transfers.map((t) => {
                  const pct = t.size > 0 ? Math.min(100, Math.round((t.transferred / t.size) * 100)) : 100;
                  return (
                    <div key={t.id} className="transfer-row">
                      <div className="transfer-title">{t.direction === 'out' ? '↑' : '↓'} {t.name}</div>
                      <div className="transfer-meta">
                        <span>{formatBytes(t.transferred)} / {formatBytes(t.size)} · {t.status}</span>
                        {t.savedPath && (
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => window.justconnect.showFileInFolder(t.savedPath)}
                          >
                            <FolderOpen size={13} /> Aç
                          </button>
                        )}
                      </div>
                      <div className="progress-track"><div className="progress-bar" style={{ width: `${pct}%` }} /></div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {drawer === 'chat' && (
          <div className="viewer-drawer">
            <div className="fp-head">
              <strong>Oturum Sohbeti</strong>
              <button type="button" className="icon-btn" onClick={() => setDrawer(null)}>✕</button>
            </div>
            <div className="fp-messages">
              {chatMessages.length === 0 && <div className="muted small">Karşı tarafla mesajlaşabilirsiniz.</div>}
              {chatMessages.map((m, i) => (
                <div key={i} className={`chat-bubble ${m.fromMe ? 'me' : 'them'}`}>{m.text}</div>
              ))}
            </div>
            <form
              className="fp-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                onSendChat(chatText.trim());
                setChatText('');
              }}
            >
              <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Mesaj yaz..." />
              <button type="submit" className="btn-primary btn-sm"><Send size={14} /></button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
