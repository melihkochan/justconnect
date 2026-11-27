import React from 'react';
import { Home, BookUser, History, Settings, Monitor, Radio, ExternalLink } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export function Sidebar({
  activeTab,
  onSelectTab,
  serverStatus,
  serverStatusText,
  activeViewer,
  activeHost
}) {
  const navItems = [
    { id: 'home', label: 'Ana Sayfa', icon: Home },
    { id: 'addressbook', label: 'Adres Defteri', icon: BookUser },
    { id: 'history', label: 'Bağlantılar', icon: History },
    { id: 'settings', label: 'Ayarlar', icon: Settings }
  ];

  const statusLabel =
    serverStatus === 'online' ? 'Aktif' : serverStatus === 'connecting' ? 'Bağlanıyor' : 'Çevrimdışı';

  return (
    <aside className="sidebar">
      {/* Glowing blue ambient ribbon inside sidebar */}
      <div className="sidebar-glow-ribbon" aria-hidden="true" />

      <div className="sidebar-brand">
        <BrandLogo size={50} />
        <div className="brand-wordmark">
          <div className="brand-name">JUSTCONNECT</div>
          <div className="brand-by">BY KOCHAN</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${active ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span className="nav-icon-wrap">
                <Icon size={18} />
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}

        {activeViewer && (
          <div className="nav-section">
            <div className="nav-section-title">CANLI OTURUM</div>
            <button
              type="button"
              className={`nav-item nav-session ${activeTab === 'viewer' ? 'active' : ''}`}
              onClick={() => onSelectTab('viewer')}
            >
              <span className="nav-icon-wrap">
                <Monitor size={17} />
              </span>
              <span className="truncate">{activeViewer.hostAlias || activeViewer.targetId}</span>
            </button>
          </div>
        )}
      </nav>

      {activeHost && (
        <div className="host-mini-status">
          <Radio size={15} className="pulse-icon" />
          <div className="host-mini-copy">
            <div className="host-mini-title">Ekranınız Paylaşılıyor</div>
            <div className="host-mini-sub truncate">{activeHost.viewerName}</div>
          </div>
        </div>
      )}

      {/* System Status Card + www.melihkochan.com signature */}
      <div className={`sidebar-status-card status-${serverStatus}`}>
        <div className="ssc-top">
          <span className="ssc-dot" />
          <span className="ssc-label">Sistem Durumu</span>
        </div>

        <div className="ssc-mid">
          <span className="ssc-state">{statusLabel}</span>
          <svg className="ssc-ekg" viewBox="0 0 74 24" fill="none" aria-hidden="true">
            <path
              d="M2 14H18L24 14L28 4L34 21L40 9L45 14H72"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        <div className="ssc-sub" title={serverStatusText}>{serverStatusText}</div>

        <div className="ssc-footer">
          <span className="ssc-ver">v1.0.0</span>
          <button
            type="button"
            className="site-link-btn"
            onClick={() => window.justconnect.openExternal('https://www.melihkochan.com')}
            title="www.melihkochan.com"
          >
            <span>melihkochan.com</span>
            <ExternalLink size={10} />
          </button>
        </div>
      </div>
    </aside>
  );
}
