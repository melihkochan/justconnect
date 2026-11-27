/**
 * JustConnect Web Viewer (by Kochan)
 * Zero-install browser client connecting directly via WebRTC P2P to any JustConnect Desktop Host.
 */
(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    ws: null,
    myId: null,
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    sessionId: null,
    targetId: null,
    pc: null,
    controlDc: null,
    mouseDc: null,
    filesDc: null,
    permissions: { control: true, clipboard: true, files: true, audio: true },
    keyMode: 'smart', // 'smart' | 'raw'
    fitMode: true,
    audioEnabled: true,
    authChallenge: null,
    statsTimer: null,
    lastBytes: 0,
    lastStatsTs: 0,
    lastRttMs: null,
    incomingFile: null,
    transfers: new Map(),
    lastMouseMoveSent: 0
  };

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  function formatIdInput(val) {
    const digits = val.replace(/[^0-9]/g, '').slice(0, 9);
    return digits.replace(/(\d{3})(?=\d)/g, '$1 ');
  }

  function genSessionId() {
    return 's-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  async function sha256Hex(str) {
    const data = new TextEncoder().encode(str);
    const hash = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function hmacSha256Hex(keyHex, message) {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(keyHex), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
    return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function setServerStatus(kind, text, onlinePeers) {
    const pill = $('serverStatus');
    pill.className = `status-pill status-${kind}`;
    $('serverStatusText').textContent = text;

    const healthCard = $('heroHealthCard');
    if (healthCard) {
      healthCard.className = `hero-health-card state-${kind}`;
      const nowStr = new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      $('heroHealthTitle').textContent =
        kind === 'online'
          ? 'Tüm Sistemler Çalışıyor'
          : kind === 'connecting'
          ? 'Sunucuya Bağlanıyor...'
          : 'Sunucu Bağlantısı Koptu';
      $('heroHealthSub').textContent =
        kind === 'online'
          ? `Son kontrol: ${nowStr} · ${onlinePeers || 1} aktif düğüm`
          : `Son kontrol: ${nowStr}`;
    }

    const kpiPeers = $('kpiPeers');
    if (kpiPeers && typeof onlinePeers === 'number') {
      kpiPeers.textContent = String(onlinePeers);
    }

    const badge = $('connectPanelBadge');
    if (badge) {
      badge.textContent = kind === 'online' ? 'Çevrimiçi' : kind === 'connecting' ? 'Bağlanıyor' : 'Çevrimdışı';
    }
  }

  function loadRecentDevices() {
    try {
      const list = JSON.parse(localStorage.getItem('jc_web_recent') || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  function saveRecentDevice(id, alias) {
    const clean = String(id || '').replace(/[^0-9]/g, '');
    if (clean.length !== 9) return;
    const list = loadRecentDevices().filter((item) => item.id !== clean);
    list.unshift({ id: clean, alias: alias || formatIdInput(clean), ts: Date.now() });
    localStorage.setItem('jc_web_recent', JSON.stringify(list.slice(0, 6)));
    renderRecentDevices();
  }

  function renderRecentDevices() {
    const wrap = $('recentWrap');
    const box = $('recentList');
    if (!wrap || !box) return;
    const list = loadRecentDevices();
    if (!list.length) {
      wrap.classList.add('hidden');
      return;
    }
    wrap.classList.remove('hidden');
    box.innerHTML = '';
    list.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recent-pill';
      btn.innerHTML = `<span>${item.alias}</span><span class="recent-pill-id">${formatIdInput(item.id)}</span>`;
      btn.addEventListener('click', () => {
        $('targetIdInput').value = formatIdInput(item.id);
        $('connectForm').requestSubmit();
      });
      box.appendChild(btn);
    });
  }

  function getSignalingUrl() {
    const params = new URLSearchParams(location.search);
    const fromParam = params.get('server');
    if (fromParam && /^wss?:\/\//i.test(fromParam)) return fromParam;
    if (window.JUSTCONNECT_CONFIG && window.JUSTCONNECT_CONFIG.SIGNALING_URL) {
      return window.JUSTCONNECT_CONFIG.SIGNALING_URL;
    }
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${location.host}`;
  }

  function connectSignaling() {
    const wsUrl = getSignalingUrl();
    setServerStatus('connecting', 'Sunucuya bağlanıyor...');

    const ws = new WebSocket(wsUrl);
    state.ws = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({
        type: 'register',
        role: 'viewer',
        alias: $('viewerNameInput').value.trim() || 'Web Tarayıcı',
        platform: 'web'
      }));
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      handleSignal(msg);
    };

    ws.onclose = () => {
      setServerStatus('offline', 'Bağlantı koptu, yeniden bağlanıyor...');
      setTimeout(connectSignaling, 2500);
    };

    ws.onerror = () => {
      setServerStatus('offline', 'Sunucu erişilemiyor');
    };
  }

  function sendSignal(payload) {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify(payload));
    }
  }

  function handleSignal(msg) {
    switch (msg.type) {
      case 'registered':
        state.myId = msg.id;
        if (Array.isArray(msg.iceServers) && msg.iceServers.length) {
          state.iceServers = msg.iceServers;
        }
        setServerStatus('online', `Kochan Ağına Bağlı (${msg.onlinePeers} cihaz)`, msg.onlinePeers);
        break;

      case 'auth-challenge':
        if (msg.sessionId !== state.sessionId) return;
        state.authChallenge = msg;
        if (msg.hasUnattended) {
          $('passwordBox').classList.remove('hidden');
          $('pwError').classList.add('hidden');
        }
        if (!msg.awaitingApproval) {
          $('connectStateTitle').textContent = 'Şifre gerekli';
          $('connectStateDesc').textContent = 'Bu cihaz yalnızca katılımsız erişim şifresiyle bağlantı kabul ediyor.';
        }
        break;

      case 'connect-accept':
        if (msg.sessionId !== state.sessionId) return;
        if (msg.permissions) state.permissions = msg.permissions;
        enterViewerMode(msg.hostAlias || state.targetId, msg.displays || []);
        break;

      case 'connect-reject':
        if (msg.sessionId !== state.sessionId) return;
        if (msg.code === 'BAD_PASSWORD') {
          $('pwError').textContent = msg.reason || 'Şifre hatalı!';
          $('pwError').classList.remove('hidden');
          return;
        }
        resetConnectUI(msg.reason || 'Bağlantı reddedildi.');
        break;

      case 'rtc-offer':
        if (msg.sessionId !== state.sessionId) return;
        handleOffer(msg.sdp);
        break;

      case 'rtc-ice':
        if (msg.sessionId !== state.sessionId || !state.pc) return;
        if (msg.candidate) {
          state.pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
        break;

      case 'session-ended':
        if (msg.sessionId !== state.sessionId) return;
        teardownSession('Uzak oturum sonlandırıldı.');
        break;

      case 'error':
        if (msg.sessionId && msg.sessionId === state.sessionId) {
          resetConnectUI(msg.message || 'Bağlantı hatası.');
        }
        break;
    }
  }

  function resetConnectUI(errorMsg) {
    state.sessionId = null;
    state.authChallenge = null;
    $('connectBtn').disabled = false;
    $('connectStateBox').classList.add('hidden');
    $('passwordBox').classList.add('hidden');
    if (errorMsg) {
      $('connectError').textContent = errorMsg;
      $('connectError').classList.remove('hidden');
    } else {
      $('connectError').classList.add('hidden');
    }
  }

  function enterViewerMode(hostAlias, displays) {
    saveRecentDevice(state.targetId, hostAlias);
    $('landing').classList.add('hidden');
    $('viewerRoot').classList.remove('hidden');
    $('remoteHostLabel').textContent = `${hostAlias} (${formatIdInput(state.targetId)})`;
    updateMonitorSelect(displays, 0);
    updateViewOnlyBanner();
    setupPeerConnection();
    $('viewportWrap').focus();
  }

  function updateMonitorSelect(displays, activeIdx) {
    const sel = $('monitorSelect');
    sel.innerHTML = '';
    if (!displays || !displays.length) {
      const opt = document.createElement('option');
      opt.value = '0';
      opt.textContent = 'Ekran 1';
      sel.appendChild(opt);
      return;
    }
    displays.forEach((d, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx);
      opt.textContent = `Ekran ${idx + 1} (${d.width}×${d.height})${d.primary ? ' ★' : ''}`;
      if (idx === activeIdx) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function updateViewOnlyBanner() {
    if (state.permissions.control) {
      $('viewOnlyBanner').classList.add('hidden');
    } else {
      $('viewOnlyBanner').classList.remove('hidden');
    }
  }

  function setupPeerConnection() {
    if (state.pc) state.pc.close();
    const pc = new RTCPeerConnection({ iceServers: state.iceServers });
    state.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        sendSignal({ type: 'rtc-ice', sessionId: state.sessionId, candidate: ev.candidate });
      }
    };

    pc.ontrack = (ev) => {
      try {
        if (ev.receiver) {
          if ('playoutDelayHint' in ev.receiver) ev.receiver.playoutDelayHint = 0;
          if ('jitterBufferTarget' in ev.receiver) ev.receiver.jitterBufferTarget = 0;
        }
      } catch {}
      const video = $('remoteVideo');
      if (ev.streams && ev.streams[0]) {
        video.srcObject = ev.streams[0];
        video.muted = !state.audioEnabled;
        video.play().catch(() => {});
      }
    };

    pc.ondatachannel = (ev) => {
      const dc = ev.channel;
      if (dc.label === 'control') {
        state.controlDc = dc;
        dc.onmessage = (m) => handleControlMessage(m.data);
      } else if (dc.label === 'mouse') {
        state.mouseDc = dc;
        dc.onmessage = (m) => handleControlMessage(m.data);
      } else if (dc.label === 'files') {
        state.filesDc = dc;
        dc.binaryType = 'arraybuffer';
        dc.onmessage = (m) => handleFilesMessage(m.data);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        showToast('WebRTC bağlantısı zayıf veya koptu.');
      }
    };

    startStatsLoop();
  }

  async function handleOffer(sdp) {
    if (!state.pc) setupPeerConnection();
    await state.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    const answer = await state.pc.createAnswer();
    await state.pc.setLocalDescription(answer);
    sendSignal({ type: 'rtc-answer', sessionId: state.sessionId, sdp: state.pc.localDescription });
  }

  function sendControl(obj) {
    if ((obj.t === 'mm' || obj.t === 'ping') && state.mouseDc && state.mouseDc.readyState === 'open') {
      state.mouseDc.send(JSON.stringify(obj));
      return;
    }
    if (state.controlDc && state.controlDc.readyState === 'open') {
      state.controlDc.send(JSON.stringify(obj));
    }
  }

  function handleControlMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.t === 'meta') {
      if (msg.permissions) {
        state.permissions = msg.permissions;
        updateViewOnlyBanner();
      }
      if (msg.displays) updateMonitorSelect(msg.displays, msg.activeDisplay || 0);
      if (msg.quality) $('qualitySelect').value = msg.quality;
    } else if (msg.t === 'perms') {
      state.permissions = msg.permissions;
      updateViewOnlyBanner();
      showToast(state.permissions.control ? 'Kontrol izni açıldı' : 'Karşı taraf kontrolü kapattı (İzleme modu)');
    } else if (msg.t === 'clip' && msg.text) {
      navigator.clipboard?.writeText(msg.text).then(() => {
        showToast('Uzak pano kopyalandı');
      }).catch(() => {});
    } else if (msg.t === 'chat') {
      appendChat(msg.text, false);
      if ($('chatDrawer').classList.contains('hidden')) {
        showToast(`Mesaj: ${msg.text.slice(0, 50)}`);
      }
    } else if (msg.t === 'pong' && msg.ts) {
      state.lastRttMs = Math.max(1, Math.round(performance.now() - msg.ts));
    }
  }

  function startStatsLoop() {
    clearInterval(state.statsTimer);
    state.lastBytes = 0;
    state.lastStatsTs = performance.now();
    state.statsTimer = setInterval(async () => {
      if (!state.pc) return;
      sendControl({ t: 'ping', ts: performance.now() });
      try {
        const stats = await state.pc.getStats();
        let fps = 0;
        let bytes = 0;
        let rtt = state.lastRttMs;
        let pairType = 'P2P';

        stats.forEach((r) => {
          if (r.type === 'inbound-rtp' && r.kind === 'video') {
            fps = Math.round(r.framesPerSecond || 0);
            bytes = r.bytesReceived || 0;
          }
          if (r.type === 'candidate-pair' && r.state === 'succeeded' && (r.nominated || r.bytesReceived > 0)) {
            if (typeof r.currentRoundTripTime === 'number') {
              rtt = Math.max(1, Math.round(r.currentRoundTripTime * 1000));
            }
            const local = stats.get(r.localCandidateId);
            const remote = stats.get(r.remoteCandidateId);
            if ((local && local.candidateType === 'relay') || (remote && remote.candidateType === 'relay')) {
              pairType = 'Relay';
            }
          }
        });

        const now = performance.now();
        const dt = (now - state.lastStatsTs) / 1000;
        const mbps = dt > 0 && state.lastBytes > 0 ? (((bytes - state.lastBytes) * 8) / (dt * 1e6)).toFixed(1) : '0.0';
        state.lastBytes = bytes;
        state.lastStatsTs = now;
        $('statsBadge').textContent = `${rtt ?? '—'} ms · ${fps} fps · ${mbps} Mbps · ${pairType}`;
      } catch {}
    }, 1500);
  }

  // Letterbox-aware normalized coordinate calculation
  function getVideoCoords(ev) {
    const video = $('remoteVideo');
    const rect = video.getBoundingClientRect();
    const vw = video.videoWidth || rect.width;
    const vh = video.videoHeight || rect.height;
    if (!vw || !vh || !rect.width || !rect.height) return null;

    let renderW = rect.width;
    let renderH = rect.height;
    let offsetX = 0;
    let offsetY = 0;

    if (state.fitMode) {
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
  }

  function bindViewportInputs() {
    const video = $('remoteVideo');
    const wrap = $('viewportWrap');

    video.addEventListener('contextmenu', (e) => e.preventDefault());

    video.addEventListener('mousemove', (e) => {
      if (!state.permissions.control) return;
      const now = performance.now();
      if (now - state.lastMouseMoveSent < 10) return;
      const pt = getVideoCoords(e);
      if (!pt) return;
      state.lastMouseMoveSent = now;
      sendControl({ t: 'mm', x: pt.x, y: pt.y });
    });

    video.addEventListener('mousedown', (e) => {
      wrap.focus();
      if (!state.permissions.control) return;
      e.preventDefault();
      const pt = getVideoCoords(e);
      if (!pt) return;
      sendControl({ t: 'md', b: e.button, x: pt.x, y: pt.y });
    });

    window.addEventListener('mouseup', (e) => {
      if (!state.sessionId || !state.permissions.control) return;
      const pt = getVideoCoords(e);
      sendControl({ t: 'mu', b: e.button, x: pt ? pt.x : undefined, y: pt ? pt.y : undefined });
    });

    video.addEventListener('wheel', (e) => {
      if (!state.permissions.control) return;
      e.preventDefault();
      const dy = e.deltaY > 0 ? -120 : (e.deltaY < 0 ? 120 : 0);
      const dx = e.deltaX > 0 ? 120 : (e.deltaX < 0 ? -120 : 0);
      sendControl({ t: 'mw', dx, dy });
    }, { passive: false });

    wrap.addEventListener('keydown', (e) => {
      if (!state.permissions.control) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      e.preventDefault();
      sendControl({
        t: 'kd',
        code: e.code,
        key: e.key,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey,
        mode: state.keyMode
      });
    });

    wrap.addEventListener('keyup', (e) => {
      if (!state.permissions.control) return;
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;
      e.preventDefault();
      sendControl({
        t: 'ku',
        code: e.code,
        key: e.key,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey,
        mode: state.keyMode
      });
    });

    window.addEventListener('blur', () => {
      if (state.sessionId) sendControl({ t: 'rel' });
    });
  }

  // Chunked File Transfer over WebRTC DataChannel
  function renderTransfers() {
    const list = $('transferList');
    list.innerHTML = '';
    for (const item of state.transfers.values()) {
      const div = document.createElement('div');
      div.className = 'transfer-item';
      const pct = item.size > 0 ? Math.min(100, Math.round((item.transferred / item.size) * 100)) : 100;
      div.innerHTML = `
        <div class="transfer-name">${item.direction === 'out' ? '↑' : '↓'} ${item.name}</div>
        <div class="muted small">${(item.transferred / 1024).toFixed(0)} / ${(item.size / 1024).toFixed(0)} KB · ${item.status}</div>
        <div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      `;
      list.appendChild(div);
    }
  }

  async function sendFile(file) {
    if (!state.filesDc || state.filesDc.readyState !== 'open') {
      return showToast('Dosya kanalı hazır değil.');
    }
    if (!state.permissions.files) {
      return showToast('Karşı taraf dosya transferine izin vermedi.');
    }

    const id = 'f-' + Math.random().toString(36).slice(2);
    const entry = { id, name: file.name, size: file.size, transferred: 0, direction: 'out', status: 'Gönderiliyor...' };
    state.transfers.set(id, entry);
    renderTransfers();

    const dc = state.filesDc;
    dc.bufferedAmountLowThreshold = 256 * 1024;
    dc.send(JSON.stringify({ t: 'file-start', id, name: file.name, size: file.size, mime: file.type }));

    const chunkSize = 64 * 1024;
    let offset = 0;
    while (offset < file.size) {
      if (dc.bufferedAmount > 1024 * 1024) {
        await new Promise((res) => {
          dc.onbufferedamountlow = () => { dc.onbufferedamountlow = null; res(); };
        });
      }
      const slice = await file.slice(offset, offset + chunkSize).arrayBuffer();
      dc.send(slice);
      offset += slice.byteLength;
      entry.transferred = offset;
      renderTransfers();
    }

    dc.send(JSON.stringify({ t: 'file-end', id }));
    entry.status = 'Tamamlandı';
    renderTransfers();
    showToast(`Gönderildi: ${file.name}`);
  }

  function handleFilesMessage(data) {
    if (typeof data === 'string') {
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (msg.t === 'file-start') {
        state.incomingFile = { id: msg.id, name: msg.name, size: msg.size, mime: msg.mime, chunks: [], received: 0 };
        state.transfers.set(msg.id, { id: msg.id, name: msg.name, size: msg.size, transferred: 0, direction: 'in', status: 'Alınıyor...' });
        renderTransfers();
      } else if (msg.t === 'file-end' && state.incomingFile) {
        const f = state.incomingFile;
        const blob = new Blob(f.chunks, { type: f.mime || 'application/octet-stream' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        const entry = state.transfers.get(f.id);
        if (entry) entry.status = 'İndirildi';
        state.incomingFile = null;
        renderTransfers();
        showToast(`Dosya alındı: ${f.name}`);
      }
      return;
    }

    if (state.incomingFile) {
      state.incomingFile.chunks.push(data);
      state.incomingFile.received += data.byteLength;
      const entry = state.transfers.get(state.incomingFile.id);
      if (entry) entry.transferred = state.incomingFile.received;
      renderTransfers();
    }
  }

  function appendChat(text, isMe) {
    const box = $('chatMessages');
    const div = document.createElement('div');
    div.className = `chat-msg ${isMe ? 'chat-me' : 'chat-them'}`;
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  function teardownSession(message) {
    clearInterval(state.statsTimer);
    if (state.sessionId) {
      sendSignal({ type: 'session-ended', sessionId: state.sessionId, reason: 'viewer-closed' });
    }
    if (state.pc) {
      state.pc.close();
      state.pc = null;
    }
    state.controlDc = null;
    state.mouseDc = null;
    state.filesDc = null;
    $('remoteVideo').srcObject = null;
    $('viewerRoot').classList.add('hidden');
    $('landing').classList.remove('hidden');
    $('filesDrawer').classList.add('hidden');
    $('chatDrawer').classList.add('hidden');
    resetConnectUI(message || null);
  }

  // Event bindings
  $('targetIdInput').addEventListener('input', (e) => {
    e.target.value = formatIdInput(e.target.value);
  });

  $('connectForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const targetId = $('targetIdInput').value.replace(/[^0-9]/g, '');
    if (targetId.length !== 9) {
      $('connectError').textContent = 'Lütfen 9 haneli geçerli bir JustConnect ID girin.';
      $('connectError').classList.remove('hidden');
      return;
    }
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
      $('connectError').textContent = 'Sunucu bağlantısı henüz hazır değil.';
      $('connectError').classList.remove('hidden');
      return;
    }

    state.targetId = targetId;
    state.sessionId = genSessionId();
    state.authChallenge = null;

    $('connectError').classList.add('hidden');
    $('passwordBox').classList.add('hidden');
    $('connectBtn').disabled = true;
    $('connectStateBox').classList.remove('hidden');
    $('connectStateTitle').textContent = `${formatIdInput(targetId)} aranıyor...`;
    $('connectStateDesc').textContent = 'Karşı bilgisayardan onay bekleniyor.';

    sendSignal({
      type: 'connect-request',
      sessionId: state.sessionId,
      targetId,
      viewerName: $('viewerNameInput').value.trim() || 'Web Tarayıcı'
    });
  });

  $('cancelConnectBtn').addEventListener('click', () => {
    if (state.sessionId) {
      sendSignal({ type: 'session-ended', sessionId: state.sessionId, reason: 'cancelled' });
    }
    resetConnectUI(null);
  });

  $('submitPwBtn').addEventListener('click', async () => {
    const pw = $('unattendedPwInput').value;
    if (!pw || !state.authChallenge) return;
    const baseHash = await sha256Hex(`${state.authChallenge.salt}:${pw}`);
    const proof = await hmacSha256Hex(baseHash, state.authChallenge.nonce);
    sendSignal({ type: 'auth-response', sessionId: state.sessionId, proof });
  });

  $('monitorSelect').addEventListener('change', (e) => {
    sendControl({ t: 'display', index: Number(e.target.value) });
    $('viewportWrap').focus();
  });

  $('qualitySelect').addEventListener('change', (e) => {
    sendControl({ t: 'quality', preset: e.target.value });
    $('viewportWrap').focus();
  });

  $('keyModeBtn').addEventListener('click', () => {
    state.keyMode = state.keyMode === 'smart' ? 'raw' : 'smart';
    $('keyModeBtn').textContent = state.keyMode === 'smart' ? 'Klavye: Akıllı' : 'Klavye: Oyun/Ham';
    $('viewportWrap').focus();
  });

  $('audioBtn').addEventListener('click', () => {
    state.audioEnabled = !state.audioEnabled;
    $('remoteVideo').muted = !state.audioEnabled;
    $('audioBtn').textContent = state.audioEnabled ? 'Ses: Açık' : 'Ses: Kapalı';
    $('viewportWrap').focus();
  });

  $('clipBtn').addEventListener('click', async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        sendControl({ t: 'clip', text });
        showToast('Pano karşı bilgisayara gönderildi');
      }
    } catch {
      showToast('Tarayıcı pano erişimine izin vermedi');
    }
    $('viewportWrap').focus();
  });

  $('fitBtn').addEventListener('click', () => {
    state.fitMode = !state.fitMode;
    $('remoteVideo').classList.toggle('original-size', !state.fitMode);
    $('fitBtn').textContent = state.fitMode ? 'Sığdır' : '1:1 Orjinal';
    $('viewportWrap').focus();
  });

  $('fullscreenBtn').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      $('viewerRoot').requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  $('filesToggleBtn').addEventListener('click', () => {
    $('chatDrawer').classList.add('hidden');
    $('filesDrawer').classList.toggle('hidden');
  });
  $('closeFilesBtn').addEventListener('click', () => $('filesDrawer').classList.add('hidden'));

  $('chatToggleBtn').addEventListener('click', () => {
    $('filesDrawer').classList.add('hidden');
    $('chatDrawer').classList.toggle('hidden');
  });
  $('closeChatBtn').addEventListener('click', () => $('chatDrawer').classList.add('hidden'));

  $('fileInput').addEventListener('change', async (e) => {
    for (const file of Array.from(e.target.files || [])) {
      await sendFile(file);
    }
    e.target.value = '';
  });

  const dz = $('fileDropzone');
  dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.style.borderColor = '#67e8f9'; });
  dz.addEventListener('dragleave', () => { dz.style.borderColor = ''; });
  dz.addEventListener('drop', async (e) => {
    e.preventDefault();
    dz.style.borderColor = '';
    for (const file of Array.from(e.dataTransfer.files || [])) {
      await sendFile(file);
    }
  });

  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text) return;
    sendControl({ t: 'chat', text, ts: Date.now() });
    appendChat(text, true);
    $('chatInput').value = '';
  });

  $('disconnectBtn').addEventListener('click', () => teardownSession(null));

  // Restore saved viewer name & recent devices
  const savedName = localStorage.getItem('jc_web_name');
  if (savedName) $('viewerNameInput').value = savedName;
  $('viewerNameInput').addEventListener('input', (e) => {
    localStorage.setItem('jc_web_name', e.target.value.trim());
  });
  $('clearRecentBtn')?.addEventListener('click', () => {
    localStorage.removeItem('jc_web_recent');
    renderRecentDevices();
  });

  // Pre-fill target ID if opened via share link (?id=482910337)
  const urlParams = new URLSearchParams(location.search);
  const prefillId = urlParams.get('id');
  if (prefillId) {
    $('targetIdInput').value = formatIdInput(prefillId);
  }

  renderRecentDevices();
  bindViewportInputs();
  connectSignaling();
})();
