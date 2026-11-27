import React, { useState } from 'react';
import { Radio, MousePointer, Volume2, MessageSquare, FolderUp, PhoneOff, Send, FolderOpen } from 'lucide-react';
import { formatBytes } from '../lib/utils';

export function ActiveHostBanner({
  hostInfo,
  chatMessages,
  transfers,
  onTogglePermission,
  onSendChat,
  onSendFile,
  onDisconnect
}) {
  const [drawer, setDrawer] = useState(null); // null | 'chat' | 'files'
  const [chatText, setChatText] = useState('');

  if (!hostInfo) return null;

  const { viewerName, permissions } = hostInfo;

  const handleChatSubmit = (e) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    onSendChat(chatText.trim());
    setChatText('');
  };

  return (
    <>
      <div className="active-host-bar">
        <div className="ah-left">
          <Radio size={16} className="pulse-icon" />
          <span>
            <strong>{viewerName}</strong> şu an ekranınıza bağlı
          </span>
        </div>

        <div className="ah-controls">
          <button
            type="button"
            className={`ah-btn ${permissions.control ? 'on' : 'off'}`}
            onClick={() => onTogglePermission('control')}
            title="Fare & Klavye Kontrolünü Aç/Kapat"
          >
            <MousePointer size={14} />
            <span>{permissions.control ? 'Kontrol Açık' : 'Kontrol Duraklatıldı'}</span>
          </button>

          <button
            type="button"
            className={`ah-btn ${permissions.audio ? 'on' : 'off'}`}
            onClick={() => onTogglePermission('audio')}
          >
            <Volume2 size={14} />
            <span>{permissions.audio ? 'Ses Açık' : 'Ses Kapalı'}</span>
          </button>

          <button
            type="button"
            className={`ah-btn ${drawer === 'files' ? 'on' : ''}`}
            onClick={() => setDrawer(drawer === 'files' ? null : 'files')}
          >
            <FolderUp size={14} />
            <span>Dosyalar ({transfers.length})</span>
          </button>

          <button
            type="button"
            className={`ah-btn ${drawer === 'chat' ? 'on' : ''}`}
            onClick={() => setDrawer(drawer === 'chat' ? null : 'chat')}
          >
            <MessageSquare size={14} />
            <span>Sohbet ({chatMessages.length})</span>
          </button>

          <button type="button" className="ah-btn ah-stop" onClick={onDisconnect}>
            <PhoneOff size={14} />
            <span>Oturumu Bitir</span>
          </button>
        </div>
      </div>

      {drawer === 'chat' && (
        <div className="floating-panel">
          <div className="fp-head">
            <strong>Sohbet — {viewerName}</strong>
            <button type="button" className="icon-btn" onClick={() => setDrawer(null)}>✕</button>
          </div>
          <div className="fp-messages">
            {chatMessages.length === 0 && <div className="muted small">Henüz mesaj yok.</div>}
            {chatMessages.map((m, i) => (
              <div key={i} className={`chat-bubble ${m.fromMe ? 'me' : 'them'}`}>{m.text}</div>
            ))}
          </div>
          <form className="fp-form" onSubmit={handleChatSubmit}>
            <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Mesaj yaz..." />
            <button type="submit" className="btn-primary btn-sm"><Send size={14} /></button>
          </form>
        </div>
      )}

      {drawer === 'files' && (
        <div className="floating-panel">
          <div className="fp-head">
            <strong>Dosya Transferi</strong>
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
              <span>Karşı tarafa dosya seçip gönder</span>
            </label>
            <div className="transfer-stack">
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
    </>
  );
}
