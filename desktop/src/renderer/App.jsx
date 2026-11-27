import React, { useEffect, useRef, useState, useCallback } from 'react';
import { SignalingClient } from './lib/signaling';
import { RtcHostSession } from './lib/rtcHost';
import { RtcViewerSession } from './lib/rtcViewer';
import {
  normalizeId,
  isValidId,
  genSessionId,
  genNonce,
  sha256Hex,
  hmacSha256Hex,
  playIncomingChime
} from './lib/utils';

import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { HomeView } from './components/HomeView';
import { AddressBookView } from './components/AddressBookView';
import { HistoryView } from './components/HistoryView';
import { SettingsView } from './components/SettingsView';
import { IncomingRequestModal } from './components/IncomingRequestModal';
import { ActiveHostBanner } from './components/ActiveHostBanner';
import { ViewerSession } from './components/ViewerSession';

export default function App() {
  const [config, setConfig] = useState(null);
  const [displays, setDisplays] = useState([]);
  const [activeTab, setActiveTab] = useState('home');
  const [serverStatus, setServerStatus] = useState('connecting');
  const [serverStatusText, setServerStatusText] = useState('Sunucuya bağlanıyor...');
  const [onlinePeers, setOnlinePeers] = useState(1);
  const [peerStatuses, setPeerStatuses] = useState({});
  const [toast, setToast] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Incoming host request modal
  const [incomingReq, setIncomingReq] = useState(null);

  // Active Host Session UI state
  const [activeHost, setActiveHost] = useState(null);
  const [hostChat, setHostChat] = useState([]);
  const [hostTransfers, setHostTransfers] = useState([]);

  // Outgoing Viewer connection handshake state
  const [connectState, setConnectState] = useState({
    status: 'idle', // 'idle' | 'requesting'
    sessionId: null,
    targetId: '',
    challenge: null,
    error: '',
    pwError: ''
  });

  // Active Viewer Session UI state
  const [activeViewer, setActiveViewer] = useState(null);
  const [viewerStream, setViewerStream] = useState(null);
  const [viewerStats, setViewerStats] = useState({ rtt: null, fps: 0, mbps: 0, transport: 'P2P' });
  const [viewerChat, setViewerChat] = useState([]);
  const [viewerTransfers, setViewerTransfers] = useState([]);

  // Mutable refs to prevent stale closures in WebSocket / WebRTC handlers
  const configRef = useRef(null);
  const secretRef = useRef('');
  const signalRef = useRef(null);
  const hostSessionRef = useRef(null);
  const viewerSessionRef = useRef(null);
  const pendingIncomingRef = useRef(null);
  const connectStateRef = useRef(connectState);
  const toastTimerRef = useRef(null);

  useEffect(() => { configRef.current = config; }, [config]);
  useEffect(() => { connectStateRef.current = connectState; }, [connectState]);

  const pushNotification = useCallback((text, kind = 'info') => {
    setNotifications((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, kind, ts: Date.now() },
      ...prev.slice(0, 24)
    ]);
    setUnreadCount((c) => Math.min(99, c + 1));
  }, []);

  const showToast = useCallback((message, kind = 'info') => {
    setToast(message);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
    if (kind !== 'silent') {
      pushNotification(message, kind);
    }
  }, [pushNotification]);

  const getIceServers = useCallback(() => {
    const base = signalRef.current?.iceServers || [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' }
    ];
    const custom = configRef.current?.customIceServers || [];
    return [...base, ...custom];
  }, []);

  const startHostSession = useCallback(async (req, permissions) => {
    const cfg = configRef.current;
    if (!cfg || !signalRef.current) return;

    pendingIncomingRef.current = null;
    setIncomingReq(null);
    setHostChat([]);
    setHostTransfers([]);

    const session = new RtcHostSession({
      sessionId: req.sessionId,
      viewerName: req.viewerName,
      hostAlias: cfg.alias,
      permissions,
      quality: cfg.defaultQuality || 'balanced',
      iceServers: getIceServers(),
      sendSignal: (payload) => signalRef.current?.send(payload),
      onChat: (m) => {
        setHostChat((prev) => [...prev, m]);
        if (!m.fromMe) showToast(`${req.viewerName}: ${m.text.slice(0, 50)}`);
      },
      onFilesUpdate: (items) => setHostTransfers(items),
      onFileComplete: (item) => {
        if (item.direction === 'in') showToast(`Dosya alındı: ${item.name}`, 'success');
        else showToast(`Dosya gönderildi: ${item.name}`, 'success');
      },
      onEnded: async ({ durationSec }) => {
        hostSessionRef.current = null;
        setActiveHost(null);
        const updatedHistory = await window.justconnect.addHistory({
          id: req.fromId,
          name: req.viewerName,
          direction: 'in',
          durationSec
        });
        setConfig((c) => (c ? { ...c, history: updatedHistory } : c));
        showToast('Gelen uzak bağlantı oturumu sonlandı.');
      }
    });

    hostSessionRef.current = session;
    setActiveHost({
      sessionId: req.sessionId,
      fromId: req.fromId,
      viewerName: req.viewerName,
      permissions: { ...permissions }
    });

    try {
      await session.start();
    } catch (err) {
      console.error('[App] Failed to start host session:', err);
      session.stop('capture-error');
      showToast('Ekran paylaşımı başlatılamadı.', 'warn');
    }
  }, [getIceServers, showToast]);

  const handleSignalMessage = useCallback(async (msg) => {
    switch (msg.type) {
      case 'peer-status':
        setPeerStatuses((prev) => ({
          ...prev,
          [msg.targetId]: { online: msg.online, alias: msg.alias, platform: msg.platform }
        }));
        break;

      case 'incoming-request': {
        if (hostSessionRef.current) {
          signalRef.current?.send({
            type: 'connect-reject',
            sessionId: msg.sessionId,
            reason: 'Bu cihaz şu anda başka bir aktif oturumda.'
          });
          return;
        }
        const auth = await window.justconnect.getAuthMaterial();
        const nonce = genNonce();
        const req = {
          sessionId: msg.sessionId,
          fromId: msg.fromId,
          viewerName: msg.viewerName || 'Misafir',
          fromPlatform: msg.fromPlatform || 'unknown',
          nonce
        };
        pendingIncomingRef.current = req;
        pushNotification(`${req.viewerName} bağlantı isteği gönderdi.`, 'info');

        if (auth.enabled) {
          signalRef.current?.send({
            type: 'auth-challenge',
            sessionId: msg.sessionId,
            nonce,
            salt: auth.salt,
            hasUnattended: true,
            awaitingApproval: auth.allowInteractive
          });
        }

        if (auth.allowInteractive || !auth.enabled) {
          window.justconnect.bringToFront();
          playIncomingChime();
          setIncomingReq(req);
        }
        break;
      }

      case 'auth-response': {
        const pending = pendingIncomingRef.current;
        if (!pending || pending.sessionId !== msg.sessionId) return;
        const ok = await window.justconnect.verifyUnattendedProof(pending.nonce, msg.proof);
        if (ok) {
          const perms = configRef.current?.defaultPermissions || {
            control: true, clipboard: true, files: true, audio: true
          };
          showToast(`${pending.viewerName} şifre ile bağlandı.`, 'success');
          await startHostSession(pending, perms);
        } else {
          signalRef.current?.send({
            type: 'connect-reject',
            sessionId: msg.sessionId,
            code: 'BAD_PASSWORD',
            reason: 'Erişim şifresi hatalı!'
          });
        }
        break;
      }

      case 'auth-challenge': {
        if (connectStateRef.current.sessionId !== msg.sessionId) return;
        setConnectState((prev) => ({ ...prev, challenge: msg, pwError: '' }));
        break;
      }

      case 'connect-accept': {
        const cs = connectStateRef.current;
        if (cs.sessionId !== msg.sessionId) return;

        setConnectState({ status: 'idle', sessionId: null, targetId: '', challenge: null, error: '', pwError: '' });
        setViewerStream(null);
        setViewerChat([]);
        setViewerTransfers([]);
        setViewerStats({ rtt: null, fps: 0, mbps: 0, transport: 'P2P' });

        if (viewerSessionRef.current) {
          viewerSessionRef.current.stop('replaced', true);
        }

        const vInfo = {
          sessionId: msg.sessionId,
          targetId: cs.targetId,
          hostAlias: msg.hostAlias || cs.targetId,
          permissions: msg.permissions || { control: true, clipboard: true, files: true, audio: true },
          displays: msg.displays || [],
          activeDisplay: 0,
          quality: configRef.current?.defaultQuality || 'balanced'
        };

        const viewer = new RtcViewerSession({
          ...vInfo,
          iceServers: getIceServers(),
          sendSignal: (payload) => signalRef.current?.send(payload),
          onStream: (s) => setViewerStream(s),
          onMeta: (meta) => {
            setActiveViewer((prev) =>
              prev
                ? {
                    ...prev,
                    hostAlias: meta.hostAlias || prev.hostAlias,
                    displays: meta.displays || prev.displays,
                    activeDisplay: meta.activeDisplay ?? prev.activeDisplay,
                    permissions: meta.permissions || prev.permissions,
                    quality: meta.quality || prev.quality
                  }
                : prev
            );
          },
          onPermissions: (permissions) => {
            setActiveViewer((prev) => (prev ? { ...prev, permissions } : prev));
            showToast(permissions.control ? 'Kontrol izni açıldı.' : 'Karşı taraf kontrolü duraklattı.');
          },
          onClipboard: () => showToast('Uzak bilgisayarın panosu senkronize edildi.', 'silent'),
          onChat: (m) => {
            setViewerChat((prev) => [...prev, m]);
            if (!m.fromMe) showToast(`${vInfo.hostAlias}: ${m.text.slice(0, 50)}`);
          },
          onFilesUpdate: (items) => setViewerTransfers(items),
          onFileComplete: (item) => {
            if (item.direction === 'in') showToast(`Dosya indirildi: ${item.name}`, 'success');
            else showToast(`Dosya gönderildi: ${item.name}`, 'success');
          },
          onStats: (st) => setViewerStats(st),
          onEnded: async ({ durationSec }) => {
            viewerSessionRef.current = null;
            setActiveViewer(null);
            setViewerStream(null);
            setActiveTab('home');
            const updatedHistory = await window.justconnect.addHistory({
              id: cs.targetId,
              name: vInfo.hostAlias,
              direction: 'out',
              durationSec
            });
            setConfig((c) => (c ? { ...c, history: updatedHistory } : c));
            showToast('Uzak bağlantı sonlandırıldı.');
          }
        });

        viewerSessionRef.current = viewer;
        setActiveViewer(vInfo);
        setActiveTab('viewer');
        pushNotification(`${vInfo.hostAlias} ile P2P bağlantı kuruldu.`, 'success');
        break;
      }

      case 'connect-reject': {
        if (connectStateRef.current.sessionId !== msg.sessionId) return;
        if (msg.code === 'BAD_PASSWORD') {
          setConnectState((prev) => ({ ...prev, pwError: msg.reason || 'Şifre hatalı!' }));
          return;
        }
        setConnectState({
          status: 'idle',
          sessionId: null,
          targetId: '',
          challenge: null,
          error: msg.reason || 'Bağlantı reddedildi.',
          pwError: ''
        });
        break;
      }

      case 'rtc-offer': {
        if (viewerSessionRef.current?.sessionId === msg.sessionId) {
          await viewerSessionRef.current.handleOffer(msg.sdp);
        }
        break;
      }

      case 'rtc-answer': {
        if (hostSessionRef.current?.sessionId === msg.sessionId) {
          await hostSessionRef.current.handleAnswer(msg.sdp);
        }
        break;
      }

      case 'rtc-ice': {
        if (hostSessionRef.current?.sessionId === msg.sessionId) {
          await hostSessionRef.current.handleIce(msg.candidate);
        } else if (viewerSessionRef.current?.sessionId === msg.sessionId) {
          await viewerSessionRef.current.handleIce(msg.candidate);
        }
        break;
      }

      case 'session-ended': {
        if (pendingIncomingRef.current?.sessionId === msg.sessionId) {
          pendingIncomingRef.current = null;
          setIncomingReq(null);
        }
        if (hostSessionRef.current?.sessionId === msg.sessionId) {
          hostSessionRef.current.stop('peer-ended', false);
        }
        if (viewerSessionRef.current?.sessionId === msg.sessionId) {
          viewerSessionRef.current.stop('peer-ended', false);
        }
        if (connectStateRef.current.sessionId === msg.sessionId) {
          setConnectState({
            status: 'idle',
            sessionId: null,
            targetId: '',
            challenge: null,
            error: 'Karşı taraf bağlantıyı sonlandırdı.',
            pwError: ''
          });
        }
        break;
      }

      case 'error': {
        if (msg.sessionId && msg.sessionId === connectStateRef.current.sessionId) {
          setConnectState({
            status: 'idle',
            sessionId: null,
            targetId: '',
            challenge: null,
            error: msg.message || 'Bağlantı hatası.',
            pwError: ''
          });
        } else if (msg.message) {
          showToast(msg.message, 'warn');
        }
        break;
      }
    }
  }, [getIceServers, pushNotification, showToast, startHostSession]);

  // Boot Electron config + signaling connection
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [cfg, secret, disp] = await Promise.all([
        window.justconnect.getConfig(),
        window.justconnect.getDeviceSecret(),
        window.justconnect.listDisplays()
      ]);
      if (!mounted) return;
      setConfig(cfg);
      configRef.current = cfg;
      secretRef.current = secret;
      setDisplays(disp || []);

      const client = new SignalingClient({
        onStatus: (st, txt, peersCount) => {
          setServerStatus(st);
          setServerStatusText(txt);
          if (typeof peersCount === 'number') setOnlinePeers(peersCount);
        },
        onMessage: (m) => handleSignalMessage(m)
      });
      signalRef.current = client;
      client.connect(cfg.serverUrl, {
        id: cfg.deviceId,
        secret,
        alias: cfg.alias,
        platform: window.justconnect.platform,
        role: 'host'
      });
    })();

    return () => {
      mounted = false;
      hostSessionRef.current?.stop('app-close', true);
      viewerSessionRef.current?.stop('app-close', true);
      signalRef.current?.disconnect();
    };
  }, [handleSignalMessage]);

  // Apply light/dark theme class on root
  useEffect(() => {
    document.documentElement.dataset.theme = config?.theme || 'dark';
  }, [config?.theme]);

  const handleStartConnect = (rawId) => {
    const targetId = normalizeId(rawId);
    if (!isValidId(targetId)) {
      setConnectState((prev) => ({ ...prev, error: 'Lütfen 9 haneli geçerli bir JustConnect ID girin.' }));
      return;
    }
    if (serverStatus !== 'online') {
      setConnectState((prev) => ({ ...prev, error: 'Signaling sunucusuna bağlı değilsiniz. Sunucunun çalıştığından emin olun.' }));
      return;
    }
    const sessionId = genSessionId();
    setActiveTab('home');
    setConnectState({
      status: 'requesting',
      sessionId,
      targetId,
      challenge: null,
      error: '',
      pwError: ''
    });

    signalRef.current?.send({
      type: 'connect-request',
      sessionId,
      targetId,
      viewerName: config?.alias || 'JustConnect Kullanıcısı'
    });
  };

  const handleCancelConnect = () => {
    if (connectState.sessionId) {
      signalRef.current?.send({ type: 'session-ended', sessionId: connectState.sessionId, reason: 'cancelled' });
    }
    setConnectState({ status: 'idle', sessionId: null, targetId: '', challenge: null, error: '', pwError: '' });
  };

  const handleSubmitUnattendedPassword = async (password) => {
    const cs = connectStateRef.current;
    if (!password || !cs.challenge || !cs.sessionId) return;
    const baseHash = await sha256Hex(`${cs.challenge.salt}:${password}`);
    const proof = await hmacSha256Hex(baseHash, cs.challenge.nonce);
    signalRef.current?.send({
      type: 'auth-response',
      sessionId: cs.sessionId,
      proof
    });
  };

  const handleUpdateConfig = async (patch) => {
    const next = await window.justconnect.updateConfig(patch);
    setConfig(next);
    if (patch.alias) {
      signalRef.current?.updateRegistration({ alias: patch.alias });
    }
  };

  const handleSetPassword = async (pw) => {
    const next = await window.justconnect.setUnattendedPassword(pw);
    setConfig(next);
  };

  const handleReconnectServer = (url) => {
    const cfg = configRef.current;
    if (!cfg || !signalRef.current) return;
    signalRef.current.connect(url, {
      id: cfg.deviceId,
      secret: secretRef.current,
      alias: cfg.alias,
      platform: window.justconnect.platform,
      role: 'host'
    });
  };

  const handleRefreshStatuses = useCallback(() => {
    const list = configRef.current?.addressBook || [];
    for (const c of list) {
      signalRef.current?.send({ type: 'check-peer', targetId: c.id });
    }
  }, []);

  const handleSaveContact = async (contact) => {
    const addressBook = await window.justconnect.upsertContact(contact);
    setConfig((c) => (c ? { ...c, addressBook } : c));
    showToast(`${contact.name} adres defterine kaydedildi.`, 'success');
  };

  const handleDeleteContact = async (id) => {
    const addressBook = await window.justconnect.removeContact(id);
    setConfig((c) => (c ? { ...c, addressBook } : c));
  };

  const handleClearHistory = async () => {
    const history = await window.justconnect.clearHistory();
    setConfig((c) => (c ? { ...c, history } : c));
  };

  const handleToggleHostPerm = (key) => {
    if (!hostSessionRef.current || !activeHost) return;
    const nextVal = !activeHost.permissions[key];
    hostSessionRef.current.updatePermissions({ [key]: nextVal });
    setActiveHost((prev) =>
      prev ? { ...prev, permissions: { ...prev.permissions, [key]: nextVal } } : prev
    );
  };

  if (!config) {
    return (
      <div className="boot-screen">
        <div className="spinner-lg" />
        <div>JustConnect başlatılıyor...</div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        serverStatus={serverStatus}
        serverStatusText={serverStatusText}
        activeViewer={activeViewer}
        activeHost={activeHost}
      />

      <main className="main-area">
        <TopBar
          config={config}
          notifications={notifications}
          unreadCount={unreadCount}
          onMarkAllRead={() => setUnreadCount(0)}
          onSelectTab={setActiveTab}
          onConnect={handleStartConnect}
          onToggleTheme={() => handleUpdateConfig({ theme: config.theme === 'dark' ? 'light' : 'dark' })}
          onToast={(m) => showToast(m, 'silent')}
        />

        <ActiveHostBanner
          hostInfo={activeHost}
          chatMessages={hostChat}
          transfers={hostTransfers}
          onTogglePermission={handleToggleHostPerm}
          onSendChat={(txt) => hostSessionRef.current?.sendChat(txt)}
          onSendFile={(f) => hostSessionRef.current?.sendFile(f)}
          onDisconnect={() => hostSessionRef.current?.stop('host-ended', true)}
        />

        <div className="content-frame">
          {activeTab === 'home' && (
            <HomeView
              config={config}
              displays={displays}
              serverStatus={serverStatus}
              onlinePeers={onlinePeers}
              activeHost={activeHost}
              activeViewer={activeViewer}
              connectState={connectState}
              onStartConnect={handleStartConnect}
              onCancelConnect={handleCancelConnect}
              onSubmitUnattendedPassword={handleSubmitUnattendedPassword}
              onUpdateAlias={(alias) => handleUpdateConfig({ alias })}
              onSelectTab={setActiveTab}
              onToast={(m) => showToast(m, 'silent')}
            />
          )}

          {activeTab === 'addressbook' && (
            <AddressBookView
              contacts={config.addressBook || []}
              peerStatuses={peerStatuses}
              onRefreshStatuses={handleRefreshStatuses}
              onSaveContact={handleSaveContact}
              onDeleteContact={handleDeleteContact}
              onConnect={handleStartConnect}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              history={config.history || []}
              onConnect={handleStartConnect}
              onSaveContact={handleSaveContact}
              onClearHistory={handleClearHistory}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              config={config}
              onUpdateConfig={handleUpdateConfig}
              onSetPassword={handleSetPassword}
              onReconnectServer={handleReconnectServer}
              onToast={(m) => showToast(m, 'success')}
            />
          )}

          {activeTab === 'viewer' && activeViewer && (
            <ViewerSession
              sessionInfo={activeViewer}
              stream={viewerStream}
              stats={viewerStats}
              chatMessages={viewerChat}
              transfers={viewerTransfers}
              onSendControl={(obj) => viewerSessionRef.current?.sendControl(obj)}
              onSendChat={(txt) => viewerSessionRef.current?.sendChat(txt)}
              onSendFile={(f) => viewerSessionRef.current?.sendFile(f)}
              onDisconnect={() => viewerSessionRef.current?.stop('viewer-closed', true)}
              onToast={(m) => showToast(m, 'silent')}
            />
          )}
        </div>
      </main>

      <IncomingRequestModal
        request={incomingReq}
        defaultPermissions={config.defaultPermissions}
        onAccept={(perms) => startHostSession(incomingReq, perms)}
        onReject={(reason) => {
          if (incomingReq) {
            signalRef.current?.send({
              type: 'connect-reject',
              sessionId: incomingReq.sessionId,
              reason
            });
          }
          pendingIncomingRef.current = null;
          setIncomingReq(null);
        }}
      />

      {toast && <div className="toast-pill">{toast}</div>}
    </div>
  );
}
