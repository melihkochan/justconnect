import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Bell,
  ChevronDown,
  Minus,
  Square,
  X,
  Monitor,
  Clock,
  ArrowRight,
  Copy,
  Globe,
  Settings,
  Sun,
  Moon,
  ExternalLink,
  CheckCheck,
  ShieldCheck
} from 'lucide-react';
import { formatId, isValidId, formatTimeAgo } from '../lib/utils';

export function TopBar({
  config,
  notifications,
  unreadCount,
  onMarkAllRead,
  onSelectTab,
  onConnect,
  onToggleTheme,
  onToast
}) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const searchInputRef = useRef(null);
  const barRef = useRef(null);

  // Global Ctrl+K shortcut to focus search
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Close popovers on outside click
  useEffect(() => {
    const onClick = (e) => {
      if (barRef.current && !barRef.current.contains(e.target)) {
        setSearchOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, []);

  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();
  const digits = trimmed.replace(/[^0-9]/g, '');

  const matchingContacts = (config?.addressBook || []).filter(
    (c) =>
      !trimmed ||
      c.name.toLowerCase().includes(qLower) ||
      c.id.includes(digits || trimmed) ||
      (c.tag || '').toLowerCase().includes(qLower)
  ).slice(0, 4);

  const matchingHistory = (config?.history || []).filter(
    (h) =>
      /^\d{9}$/.test(h.id) &&
      (!trimmed || h.name.toLowerCase().includes(qLower) || h.id.includes(digits || trimmed))
  ).slice(0, 3);

  const canDirectConnect = isValidId(digits);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (canDirectConnect) {
      onConnect(digits);
      setQuery('');
      setSearchOpen(false);
    } else if (matchingContacts.length > 0) {
      onConnect(matchingContacts[0].id);
      setQuery('');
      setSearchOpen(false);
    }
  };

  const displayName = config?.alias || 'Melih Koçhan';
  const initials = displayName
    .split(/[\s-_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join('') || 'MK';

  const handleCopyMyId = async () => {
    if (!config?.deviceId) return;
    await window.justconnect.writeClipboard(formatId(config.deviceId));
    onToast('JustConnect ID kopyalandı!');
    setProfileOpen(false);
  };

  return (
    <header ref={barRef} className="topbar-shell">
      {/* Left: Global Command Search */}
      <div className="topbar-search-wrap no-drag">
        <form onSubmit={handleSearchSubmit} className={`topbar-search ${searchOpen ? 'focused' : ''}`}>
          <Search size={15} className="search-icon" />
          <input
            ref={searchInputRef}
            type="text"
            value={query}
            onFocus={() => {
              setSearchOpen(true);
              setNotifOpen(false);
              setProfileOpen(false);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setSearchOpen(true);
            }}
            placeholder="Arama yap veya 9 haneli ID yaz...   (Ctrl + K)"
          />
          {query && (
            <button type="button" className="search-clear" onClick={() => setQuery('')}>
              <X size={13} />
            </button>
          )}
        </form>

        {searchOpen && (
          <div className="glass-dropdown search-dropdown">
            {canDirectConnect && (
              <button
                type="button"
                className="sd-item sd-direct"
                onClick={() => {
                  onConnect(digits);
                  setQuery('');
                  setSearchOpen(false);
                }}
              >
                <ArrowRight size={15} className="text-cyan" />
                <div className="sd-copy">
                  <div className="sd-title">Hemen Bağlan: {formatId(digits)}</div>
                  <div className="sd-sub">Doğrudan P2P bağlantı isteği gönder</div>
                </div>
              </button>
            )}

            {matchingContacts.length > 0 && (
              <div className="sd-group">
                <div className="sd-label">ADRES DEFTERİ</div>
                {matchingContacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="sd-item"
                    onClick={() => {
                      onConnect(c.id);
                      setQuery('');
                      setSearchOpen(false);
                    }}
                  >
                    <Monitor size={15} className="text-cyan" />
                    <div className="sd-copy">
                      <div className="sd-title">{c.name}</div>
                      <div className="sd-sub mono">{formatId(c.id)} · {c.tag || 'Genel'}</div>
                    </div>
                    <span className="sd-action">Bağlan</span>
                  </button>
                ))}
              </div>
            )}

            {matchingHistory.length > 0 && (
              <div className="sd-group">
                <div className="sd-label">SON BAĞLANTILAR</div>
                {matchingHistory.map((h, i) => (
                  <button
                    key={`${h.id}-${i}`}
                    type="button"
                    className="sd-item"
                    onClick={() => {
                      onConnect(h.id);
                      setQuery('');
                      setSearchOpen(false);
                    }}
                  >
                    <Clock size={15} className="text-indigo" />
                    <div className="sd-copy">
                      <div className="sd-title">{h.name}</div>
                      <div className="sd-sub mono">{formatId(h.id)} · {formatTimeAgo(h.timestamp)}</div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className="sd-group">
              <div className="sd-label">HIZLI KOMUTLAR</div>
              <button
                type="button"
                className="sd-item"
                onClick={() => { onSelectTab('addressbook'); setSearchOpen(false); }}
              >
                <Globe size={15} className="text-green" />
                <div className="sd-copy"><div className="sd-title">Adres Defterini Aç</div></div>
              </button>
              <button
                type="button"
                className="sd-item"
                onClick={() => { onSelectTab('settings'); setSearchOpen(false); }}
              >
                <Settings size={15} className="text-amber" />
                <div className="sd-copy"><div className="sd-title">Ayarlar &amp; Güvenlik</div></div>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right: Notifications, Profile & Window Controls */}
      <div className="topbar-right no-drag">
        {/* Notification Bell */}
        <div className="popover-anchor">
          <button
            type="button"
            className={`tb-icon-btn ${notifOpen ? 'active' : ''}`}
            onClick={() => {
              setNotifOpen((v) => !v);
              setProfileOpen(false);
              setSearchOpen(false);
              if (!notifOpen && unreadCount > 0) onMarkAllRead?.();
            }}
            title="Bildirimler"
          >
            <Bell size={17} />
            {unreadCount > 0 && <span className="notif-dot" />}
          </button>

          {notifOpen && (
            <div className="glass-dropdown notif-dropdown">
              <div className="dd-head">
                <strong>Bildirimler</strong>
                <button type="button" className="dd-link" onClick={onMarkAllRead}>
                  <CheckCheck size={13} /> Tümü okundu
                </button>
              </div>
              <div className="notif-list">
                {notifications.length === 0 ? (
                  <div className="notif-empty">
                    <ShieldCheck size={20} className="text-cyan" />
                    <span>Yeni bildirim yok. Tüm sistemler sorunsuz çalışıyor.</span>
                  </div>
                ) : (
                  notifications.slice(0, 8).map((n) => (
                    <div key={n.id} className="notif-item">
                      <span className={`notif-bullet kind-${n.kind || 'info'}`} />
                      <div className="notif-copy">
                        <div className="notif-msg">{n.text}</div>
                        <div className="notif-time">{formatTimeAgo(n.ts)}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Profile Pill */}
        <div className="popover-anchor">
          <button
            type="button"
            className={`profile-pill ${profileOpen ? 'active' : ''}`}
            onClick={() => {
              setProfileOpen((v) => !v);
              setNotifOpen(false);
              setSearchOpen(false);
            }}
          >
            <span className="profile-avatar">{initials}</span>
            <span className="profile-name">{displayName}</span>
            <ChevronDown size={14} className="profile-caret" />
          </button>

          {profileOpen && (
            <div className="glass-dropdown profile-dropdown">
              <div className="pd-header">
                <div className="pd-name">{displayName}</div>
                <div className="pd-id mono">ID: {formatId(config?.deviceId)}</div>
              </div>
              <button type="button" className="sd-item" onClick={handleCopyMyId}>
                <Copy size={14} className="text-cyan" />
                <span>JustConnect ID Kopyala</span>
              </button>
              <button
                type="button"
                className="sd-item"
                onClick={() => {
                  onToggleTheme();
                  setProfileOpen(false);
                }}
              >
                {config?.theme === 'dark' ? <Sun size={14} className="text-amber" /> : <Moon size={14} className="text-indigo" />}
                <span>{config?.theme === 'dark' ? 'Açık Temaya Geç' : 'Koyu Temaya Geç'}</span>
              </button>
              <button
                type="button"
                className="sd-item"
                onClick={() => {
                  onSelectTab('settings');
                  setProfileOpen(false);
                }}
              >
                <Settings size={14} />
                <span>Cihaz &amp; Güvenlik Ayarları</span>
              </button>
              <div className="dd-divider" />
              <button
                type="button"
                className="sd-item"
                onClick={() => {
                  window.justconnect.openExternal('https://www.melihkochan.com');
                  setProfileOpen(false);
                }}
              >
                <ExternalLink size={14} className="text-cyan" />
                <span>www.melihkochan.com</span>
              </button>
            </div>
          )}
        </div>

        {/* Native-feel Window Controls */}
        <div className="win-controls">
          <button
            type="button"
            className="win-btn"
            title="Simge durumuna küçült"
            onClick={() => window.justconnect.minimizeWindow?.()}
          >
            <Minus size={14} />
          </button>
          <button
            type="button"
            className="win-btn"
            title="Büyüt / Küçült"
            onClick={() => window.justconnect.toggleMaximizeWindow?.()}
          >
            <Square size={11} />
          </button>
          <button
            type="button"
            className="win-btn win-close"
            title="Sistem tepsisine kapat"
            onClick={() => window.justconnect.closeWindow?.()}
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </header>
  );
}
