import React, { useRef, useState } from 'react';
import {
  Copy,
  Check,
  ShieldCheck,
  KeyRound,
  Monitor,
  Link2,
  Clock,
  Zap,
  BookUser,
  Settings,
  Play,
  MoreHorizontal,
  Loader2,
  X,
  Pencil,
  Globe,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  Info,
  ChevronRight
} from 'lucide-react';
import { formatId, formatTimeAgo, formatDuration, wsToHttpUrl } from '../lib/utils';
import heroEarthBg from '../assets/hero-earth.jpg';

export function HomeView({
  config,
  displays,
  serverStatus,
  onlinePeers,
  activeHost,
  activeViewer,
  connectState,
  onStartConnect,
  onCancelConnect,
  onSubmitUnattendedPassword,
  onUpdateAlias,
  onSelectTab,
  onToast
}) {
  const [targetInput, setTargetInput] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const [editingAlias, setEditingAlias] = useState(false);
  const [aliasDraft, setAliasDraft] = useState(config?.alias || '');
  const [pwDraft, setPwDraft] = useState('');
  const [quickPickOpen, setQuickPickOpen] = useState(false);

  const remoteInputRef = useRef(null);

  if (!config) return null;

  const formattedMyId = formatId(config.deviceId);
  const baseWebUrl = (config.webClientUrl || '').trim() || wsToHttpUrl(config.serverUrl);
  const webUrl = `${baseWebUrl.replace(/\/$/, '')}${baseWebUrl.includes('?') ? '&' : '?'}id=${config.deviceId}`;
  const contacts = config.addressBook || [];
  const history = config.history || [];

  const activeSessionCount = (activeHost ? 1 : 0) + (activeViewer ? 1 : 0);
  const totalDevicesCount = Math.max(contacts.length + 1, onlinePeers || 1);
  const latestActivity = history[0] || null;

  const nowTime = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  const handleCopyId = async () => {
    await window.justconnect.writeClipboard(formattedMyId);
    setCopiedId(true);
    onToast('9 haneli JustConnect ID panoya kopyalandı!');
    setTimeout(() => setCopiedId(false), 1800);
  };

  const handleCopyWebLink = async () => {
    await window.justconnect.writeClipboard(webUrl);
    onToast(`Kurulumsuz tarayıcı linki kopyalandı: ${webUrl}`);
  };

  const handleSaveAlias = async () => {
    const trimmed = aliasDraft.trim();
    if (trimmed) await onUpdateAlias(trimmed);
    setEditingAlias(false);
  };

  const handleSubmitConnect = (e) => {
    e.preventDefault();
    onStartConnect(targetInput);
  };

  const focusNewConnect = () => {
    remoteInputRef.current?.focus();
    remoteInputRef.current?.select();
  };

  // Build quick devices list from contacts + outgoing history
  const quickDevices = [];
  const seenIds = new Set();
  for (const c of contacts) {
    if (!seenIds.has(c.id)) {
      seenIds.add(c.id);
      quickDevices.push({ id: c.id, name: c.name, tag: c.tag || 'Kayıtlı' });
    }
  }
  for (const h of history) {
    if (/^\d{9}$/.test(h.id) && h.direction === 'out' && !seenIds.has(h.id)) {
      seenIds.add(h.id);
      quickDevices.push({ id: h.id, name: h.name, tag: 'Son' });
    }
  }

  const featuredDevice = quickDevices[0] || null;

  // Build timeline items (real history + live system milestone so panel is always informative)
  const timelineItems = history.slice(0, 3).map((h, idx) => ({
    id: `h-${h.timestamp}-${idx}`,
    kind: h.direction === 'in' ? 'in' : 'out',
    title: h.direction === 'in' ? 'Gelen bağlantı tamamlandı' : 'Uzak bağlantı kuruldu',
    subtitle: `${h.name} · ${formatDuration(h.durationSec)}`,
    meta: formatTimeAgo(h.timestamp),
    connectId: /^\d{9}$/.test(h.id) ? h.id : null
  }));

  if (timelineItems.length < 3) {
    timelineItems.push({
      id: 'sys-ready',
      kind: 'sys',
      title: serverStatus === 'online' ? 'JustConnect ağına bağlandı' : 'Signaling sunucusu bekleniyor',
      subtitle: `${config.alias} · ${displays.length || 1} ekran algılandı`,
      meta: nowTime,
      connectId: null
    });
  }
  if (timelineItems.length < 3) {
    timelineItems.push({
      id: 'sys-sec',
      kind: 'sys',
      title: 'Güvenlik motoru hazır',
      subtitle: 'DTLS/SRTP P2P şifreleme · v1.0.0',
      meta: 'Aktif',
      connectId: null
    });
  }

  return (
    <div className="dashboard-scroll">
      {/* Atmospheric Earth Network Backdrop */}
      <div className="hero-atmosphere" aria-hidden="true">
        <img src={heroEarthBg} alt="" className="hero-earth-img" />
        <div className="hero-earth-scrim" />
      </div>

      <div className="dashboard-inner">
        {/* HERO HEADER */}
        <section className="hero-banner">
          <div className="hero-left">
            <h1 className="hero-title">Hoş Geldin,</h1>
            <p className="hero-subtitle">
              JustConnect by Kochan ile uzaktan bağlantılarınızı güvenle yönetin.
            </p>

            {/* Compact My Device 9-Digit ID Bar right inside the Hero */}
            <div className="my-device-strip">
              <div className="mds-tag">BU CİHAZ ID</div>
              <div className="mds-id mono">{formattedMyId}</div>
              <button type="button" className="mds-copy-btn" onClick={handleCopyId}>
                {copiedId ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedId ? 'Kopyalandı' : 'Kopyala'}</span>
              </button>

              <span className="mds-sep" />

              {editingAlias ? (
                <div className="mds-edit-inline">
                  <input
                    value={aliasDraft}
                    onChange={(e) => setAliasDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSaveAlias()}
                    maxLength={40}
                    autoFocus
                  />
                  <button type="button" className="icon-btn-xs" onClick={handleSaveAlias}>
                    <Check size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="mds-alias-btn"
                  onClick={() => {
                    setAliasDraft(config.alias || '');
                    setEditingAlias(true);
                  }}
                  title="Cihaz adını değiştir"
                >
                  <span>{config.alias}</span>
                  <Pencil size={12} />
                </button>
              )}

              <span className="mds-chip">
                <Monitor size={12} /> {displays.length || 1} Ekran
              </span>
            </div>
          </div>

          {/* Right: Live System Health Pulse Card */}
          <div className={`hero-health-card state-${serverStatus}`}>
            <div className="hh-copy">
              <div className="hh-title-row">
                <span className="hh-dot" />
                <span className="hh-title">
                  {serverStatus === 'online'
                    ? 'Tüm Sistemler Çalışıyor'
                    : serverStatus === 'connecting'
                    ? 'Sunucuya Bağlanıyor...'
                    : 'Sunucu Bekleniyor'}
                </span>
              </div>
              <div className="hh-sub">
                Son kontrol: {nowTime} · {onlinePeers || 1} çevrimiçi düğüm
              </div>
            </div>

            <div className="hh-visual">
              <svg className="hh-pulse-svg" viewBox="0 0 88 34" fill="none" aria-hidden="true">
                <path
                  d="M2 20H20L27 20L32 7L39 29L46 12L52 20H86"
                  stroke="#38BDF8"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="hh-check-ring">
                <Check size={15} />
              </div>
            </div>
          </div>
        </section>

        {/* 3 KPI STAT CARDS WITH GLOWING SPARKLINES */}
        <section className="kpi-grid">
          {/* KPI 1: Toplam Cihaz */}
          <div className="glass-card kpi-card kpi-blue" onClick={() => onSelectTab('addressbook')}>
            <div className="kpi-content">
              <div className="kpi-icon-orb orb-blue">
                <Monitor size={22} />
              </div>
              <div className="kpi-meta">
                <div className="kpi-label">Toplam Cihaz</div>
                <div className="kpi-value-row">
                  <span className="kpi-value">{totalDevicesCount}</span>
                  <span className="kpi-delta delta-green">
                    +{onlinePeers || 1} çevrimiçi
                  </span>
                </div>
              </div>
            </div>
            <svg className="kpi-sparkline" viewBox="0 0 280 42" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="spBlue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M0 34 C35 28, 60 16, 98 24 C135 32, 165 20, 200 12 C230 5, 255 16, 280 18 L280 42 L0 42 Z" fill="url(#spBlue)" />
              <path d="M0 34 C35 28, 60 16, 98 24 C135 32, 165 20, 200 12 C230 5, 255 16, 280 18" stroke="#38BDF8" strokeWidth="2" fill="none" />
            </svg>
          </div>

          {/* KPI 2: Aktif Bağlantı */}
          <div
            className="glass-card kpi-card kpi-emerald"
            onClick={() => (activeViewer ? onSelectTab('viewer') : focusNewConnect())}
          >
            <div className="kpi-content">
              <div className="kpi-icon-orb orb-cyan">
                <Link2 size={22} />
              </div>
              <div className="kpi-meta">
                <div className="kpi-label">Aktif Bağlantı</div>
                <div className="kpi-value-row">
                  <span className="kpi-value">{activeSessionCount}</span>
                  <span className="kpi-delta delta-green">
                    {activeSessionCount > 0 ? 'Canlı P2P' : `${history.length} toplam`}
                  </span>
                </div>
              </div>
            </div>
            <svg className="kpi-sparkline" viewBox="0 0 280 42" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="spGreen" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M0 36 C42 32, 78 26, 118 19 C155 12, 185 24, 222 10 C248 2, 265 8, 280 12 L280 42 L0 42 Z" fill="url(#spGreen)" />
              <path d="M0 36 C42 32, 78 26, 118 19 C155 12, 185 24, 222 10 C248 2, 265 8, 280 12" stroke="#10B981" strokeWidth="2" fill="none" />
            </svg>
          </div>

          {/* KPI 3: Son Aktivite */}
          <div className="glass-card kpi-card kpi-indigo" onClick={() => onSelectTab('history')}>
            <div className="kpi-content">
              <div className="kpi-icon-orb orb-indigo">
                <Clock size={22} />
              </div>
              <div className="kpi-meta">
                <div className="kpi-label">Son Aktivite</div>
                <div className="kpi-value-row">
                  <span className="kpi-value kpi-value-sm">
                    {latestActivity ? formatTimeAgo(latestActivity.timestamp) : 'Hazır'}
                  </span>
                </div>
                <div className="kpi-footnote truncate">
                  {latestActivity ? latestActivity.name : 'İlk bağlantıya hazır'}
                </div>
              </div>
            </div>
            <svg className="kpi-sparkline" viewBox="0 0 280 42" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="spIndigo" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d="M0 35 C45 31, 88 26, 128 28 C165 30, 198 18, 232 10 C252 6, 268 13, 280 16 L280 42 L0 42 Z" fill="url(#spIndigo)" />
              <path d="M0 35 C45 31, 88 26, 128 28 C165 30, 198 18, 232 10 C252 6, 268 13, 280 16" stroke="#60A5FA" strokeWidth="2" fill="none" />
            </svg>
          </div>
        </section>

        {/* MIDDLE ROW: HIZLI ERİŞİM + UZAK BAĞLANTI */}
        <section className="mid-grid">
          {/* Quick Access Panel */}
          <div className="glass-card panel-card">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <Zap size={17} className="text-cyan" />
                <h2>Hızlı Erişim</h2>
              </div>
              <button type="button" className="panel-link" onClick={() => onSelectTab('addressbook')}>
                <span>Tümünü Gör</span>
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="quick-tiles-grid">
              <button type="button" className="quick-tile tile-cyan" onClick={focusNewConnect}>
                <div className="qt-icon">
                  <Monitor size={24} />
                </div>
                <span className="qt-label">Yeni Bağlantı</span>
              </button>

              <button
                type="button"
                className="quick-tile tile-violet"
                onClick={handleCopyWebLink}
                title={`Tarayıcı bağlantı adresini kopyala (${webUrl})`}
              >
                <div className="qt-icon">
                  <Globe size={24} />
                </div>
                <span className="qt-label">Web Bağlantı</span>
              </button>

              <button type="button" className="quick-tile tile-emerald" onClick={() => onSelectTab('addressbook')}>
                <div className="qt-icon">
                  <BookUser size={24} />
                </div>
                <span className="qt-label">Adres Defteri</span>
              </button>

              <button type="button" className="quick-tile tile-amber" onClick={() => onSelectTab('settings')}>
                <div className="qt-icon">
                  <Settings size={24} />
                </div>
                <span className="qt-label">Ayarlar</span>
              </button>
            </div>

            {quickDevices.length > 0 && (
              <div className="quick-saved-strip">
                <span className="qss-label">Hızlı Bağlan:</span>
                <div className="qss-pills">
                  {quickDevices.slice(0, 4).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="qss-pill"
                      onClick={() => {
                        setTargetInput(formatId(d.id));
                        onStartConnect(d.id);
                      }}
                    >
                      <span className="qss-name">{d.name}</span>
                      <span className="qss-id mono">{formatId(d.id)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Remote Connection Panel */}
          <div className="glass-card panel-card remote-connect-panel">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <ArrowUpRight size={18} className="text-cyan" />
                <h2>Uzak Bağlantı</h2>
              </div>
              <span className={`status-badge-pill badge-${serverStatus}`}>
                {serverStatus === 'online' ? 'Çevrimiçi' : serverStatus === 'connecting' ? 'Bağlanıyor' : 'Çevrimdışı'}
              </span>
            </div>

            <div className="remote-hero-body">
              {/* Illuminated Stylized Monitor Preview (matching reference aesthetic) */}
              <div className="mini-monitor-showcase" aria-hidden="true">
                <div className="mm-bezel">
                  <div className="mm-screen">
                    <div className="mm-bloom bloom-1" />
                    <div className="mm-bloom bloom-2" />
                    <div className="mm-bloom bloom-3" />
                    <div className="mm-hud-bar">
                      <span className="mm-dot" />
                      <span className="mm-hud-txt">P2P · 60 FPS</span>
                    </div>
                  </div>
                </div>
                <div className="mm-stand-neck" />
                <div className="mm-stand-base" />
              </div>

              {/* Remote Connect Form */}
              <div className="remote-connect-controls">
                <div className="rc-meta">
                  <div className="rc-meta-title">
                    {featuredDevice ? (
                      <>Hedef: <strong>{featuredDevice.name}</strong></>
                    ) : (
                      <>9 Haneli <strong>JustConnect ID</strong> Girin</>
                    )}
                  </div>
                  <div className="rc-meta-sub">
                    WebRTC Uçtan Uca Şifreli · Süre Sınırı Yok
                  </div>
                </div>

                <form className="rc-form" onSubmit={handleSubmitConnect}>
                  <input
                    ref={remoteInputRef}
                    type="text"
                    className="rc-id-input"
                    placeholder="482 910 337"
                    inputMode="numeric"
                    maxLength={11}
                    value={targetInput}
                    onChange={(e) => setTargetInput(formatId(e.target.value))}
                    disabled={connectState.status === 'requesting'}
                  />

                  <div className="rc-actions-row">
                    <button
                      type="submit"
                      className="btn-electric-connect"
                      disabled={connectState.status === 'requesting'}
                    >
                      {connectState.status === 'requesting' ? (
                        <Loader2 size={16} className="spin" />
                      ) : (
                        <Play size={14} fill="currentColor" />
                      )}
                      <span>{connectState.status === 'requesting' ? 'Bağlanıyor...' : 'Bağlan'}</span>
                    </button>

                    <div className="popover-anchor">
                      <button
                        type="button"
                        className="btn-more-circle"
                        title="Hızlı Seçenekler"
                        onClick={() => setQuickPickOpen((v) => !v)}
                      >
                        <MoreHorizontal size={17} />
                      </button>

                      {quickPickOpen && (
                        <div className="glass-dropdown rc-more-menu">
                          {featuredDevice && (
                            <button
                              type="button"
                              className="sd-item"
                              onClick={() => {
                                setTargetInput(formatId(featuredDevice.id));
                                setQuickPickOpen(false);
                              }}
                            >
                              <Monitor size={14} className="text-cyan" />
                              <span>Son Cihazı Doldur ({featuredDevice.name})</span>
                            </button>
                          )}
                          <button
                            type="button"
                            className="sd-item"
                            onClick={() => {
                              handleCopyWebLink();
                              setQuickPickOpen(false);
                            }}
                          >
                            <Globe size={14} className="text-indigo" />
                            <span>Tarayıcı Linkini Kopyala</span>
                          </button>
                          <button
                            type="button"
                            className="sd-item"
                            onClick={() => {
                              onSelectTab('addressbook');
                              setQuickPickOpen(false);
                            }}
                          >
                            <BookUser size={14} className="text-green" />
                            <span>Adres Defterinden Seç</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </form>
              </div>
            </div>

            {/* Live Connection Handshake Status */}
            {connectState.status === 'requesting' && (
              <div className="connect-pending-box">
                <Loader2 size={17} className="spin text-cyan" />
                <div className="pending-copy">
                  <div className="pending-title">{formatId(connectState.targetId)} aranıyor...</div>
                  <div className="pending-desc">
                    {connectState.challenge && !connectState.challenge.awaitingApproval
                      ? 'Katılımsız erişim şifresi bekleniyor.'
                      : 'Karşı tarafın onaylaması bekleniyor.'}
                  </div>
                </div>
                <button type="button" className="btn-ghost-sm" onClick={onCancelConnect}>
                  <X size={13} /> İptal
                </button>
              </div>
            )}

            {/* Unattended Password Prompt */}
            {connectState.status === 'requesting' && connectState.challenge?.hasUnattended && (
              <div className="pw-challenge-box">
                <div className="pw-label">Şifre ile beklemeden bağlan (Katılımsız Erişim)</div>
                <div className="pw-input-row">
                  <input
                    type="password"
                    placeholder="Erişim şifresini girin..."
                    value={pwDraft}
                    onChange={(e) => setPwDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onSubmitUnattendedPassword(pwDraft);
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => onSubmitUnattendedPassword(pwDraft)}
                  >
                    Doğrula
                  </button>
                </div>
                {connectState.pwError && <div className="err-inline">{connectState.pwError}</div>}
              </div>
            )}

            {connectState.error && <div className="error-box">{connectState.error}</div>}
          </div>
        </section>

        {/* BOTTOM ROW: SON ETKİNLİKLER + GÜVENLİK ÖZETİ */}
        <section className="bottom-grid">
          {/* Recent Activities Timeline */}
          <div className="glass-card panel-card">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <Clock size={17} className="text-cyan" />
                <h2>Son Etkinlikler</h2>
              </div>
              <button type="button" className="panel-link" onClick={() => onSelectTab('history')}>
                <span>Tüm Geçmiş</span>
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="activity-timeline">
              {timelineItems.map((item) => (
                <div
                  key={item.id}
                  className={`timeline-row ${item.connectId ? 'clickable' : ''}`}
                  onClick={() => {
                    if (item.connectId) {
                      setTargetInput(formatId(item.connectId));
                      onStartConnect(item.connectId);
                    }
                  }}
                >
                  <div className="tl-rail">
                    <span className={`tl-dot dot-${item.kind}`} />
                  </div>
                  <div className={`tl-icon-circle kind-${item.kind}`}>
                    {item.kind === 'in' ? (
                      <Play size={13} fill="currentColor" />
                    ) : item.kind === 'out' ? (
                      <Link2 size={14} />
                    ) : (
                      <Info size={14} />
                    )}
                  </div>
                  <div className="tl-copy">
                    <div className="tl-title">{item.title}</div>
                    <div className="tl-sub">
                      <span>{item.subtitle}</span>
                      <span>·</span>
                      <span>{item.meta}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Security Summary Panel */}
          <div className="glass-card panel-card security-panel">
            <div className="panel-head">
              <div className="panel-title-wrap">
                <ShieldCheck size={18} className="text-cyan" />
                <h2>Güvenlik Özeti</h2>
              </div>
              <button type="button" className="sec-pill-btn" onClick={() => onSelectTab('settings')}>
                <span>Ayarları Yönet</span>
              </button>
            </div>

            <div className="security-body">
              {/* Glowing 3D Neon Shield */}
              <div className="shield-glow-wrap" aria-hidden="true">
                <svg className="neon-shield-svg" viewBox="0 0 110 124" fill="none">
                  <defs>
                    <linearGradient id="shStroke" x1="15" y1="8" x2="95" y2="115" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#38BDF8" />
                      <stop offset="55%" stopColor="#3B82F6" />
                      <stop offset="100%" stopColor="#1D4ED8" />
                    </linearGradient>
                    <linearGradient id="shFill" x1="55" y1="10" x2="55" y2="116" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#1E3A8A" stopOpacity="0.08" />
                    </linearGradient>
                    <filter id="shGlow" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <path
                    d="M55 10L95 26V58C95 85 78 104 55 114C32 104 15 85 15 58V26L55 10Z"
                    fill="url(#shFill)"
                    stroke="url(#shStroke)"
                    strokeWidth="3.5"
                    filter="url(#shGlow)"
                  />
                  <path
                    d="M38 61L50 73L74 47"
                    stroke="#60A5FA"
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    filter="url(#shGlow)"
                  />
                </svg>
              </div>

              <div className="security-checklist">
                <div className="sec-row">
                  <CheckCircle2 size={17} className="text-green" />
                  <span>Tüm bağlantılar DTLS/SRTP şifreli</span>
                </div>
                <div className="sec-row">
                  <CheckCircle2 size={17} className="text-green" />
                  <span>
                    {config.allowInteractive !== false
                      ? 'Onay koruması aktif (İzinsiz erişim kapalı)'
                      : 'Yalnızca şifreli katılımsız erişim'}
                  </span>
                </div>
                <div className="sec-row clickable" onClick={() => onSelectTab('settings')}>
                  {config.unattendedEnabled && config.hasUnattendedPassword ? (
                    <CheckCircle2 size={17} className="text-green" />
                  ) : (
                    <AlertCircle size={17} className="text-amber" />
                  )}
                  <span>
                    Katılımsız şifre:{' '}
                    <strong>
                      {config.unattendedEnabled && config.hasUnattendedPassword ? 'Aktif' : 'Belirlenmedi'}
                    </strong>
                  </span>
                </div>
                <div className="sec-row">
                  <KeyRound size={16} className="text-cyan" />
                  <span>
                    Sistem sağlığı:{' '}
                    <strong className={serverStatus === 'online' ? 'text-green' : 'text-amber'}>
                      {serverStatus === 'online' ? '%100' : 'Beklemede'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
