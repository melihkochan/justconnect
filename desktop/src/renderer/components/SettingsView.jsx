import React, { useState } from 'react';
import { Save, KeyRound, Server, Shield, Sliders, FolderOpen, Sun, Moon } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export function SettingsView({ config, onUpdateConfig, onSetPassword, onReconnectServer, onToast }) {
  const [serverUrl, setServerUrl] = useState(config.serverUrl || 'wss://justconnect-vbd3.onrender.com');
  const [webClientUrl, setWebClientUrl] = useState(config.webClientUrl || 'https://justconnect-web.vercel.app/connect');
  const [alias, setAlias] = useState(config.alias || '');
  const [newPassword, setNewPassword] = useState('');
  const [turnUrl, setTurnUrl] = useState(config.customIceServers?.[0]?.urls || '');
  const [turnUser, setTurnUser] = useState(config.customIceServers?.[0]?.username || '');
  const [turnPass, setTurnPass] = useState(config.customIceServers?.[0]?.credential || '');

  const handleSaveNetwork = async () => {
    const customIceServers = turnUrl.trim()
      ? [{ urls: turnUrl.trim(), username: turnUser.trim() || undefined, credential: turnPass.trim() || undefined }]
      : [];
    const nextServer = serverUrl.trim() || 'wss://justconnect-vbd3.onrender.com';
    await onUpdateConfig({
      serverUrl: nextServer,
      webClientUrl: webClientUrl.trim(),
      alias: alias.trim() || config.alias,
      customIceServers
    });
    onReconnectServer(nextServer);
    onToast('Sunucu ve ağ ayarları kaydedildi.');
  };

  const handleSavePassword = async () => {
    if (newPassword.length < 4) {
      onToast('Şifre en az 4 karakter olmalıdır.');
      return;
    }
    await onSetPassword(newPassword);
    setNewPassword('');
    onToast('Katılımsız erişim şifresi güncellendi ve etkinleştirildi.');
  };

  const handleClearPassword = async () => {
    await onSetPassword('');
    onToast('Katılımsız erişim şifresi kaldırıldı.');
  };

  const togglePerm = async (key) => {
    const next = { ...config.defaultPermissions, [key]: !config.defaultPermissions[key] };
    await onUpdateConfig({ defaultPermissions: next });
  };

  return (
    <div className="page-scroll">
      <div className="page-header">
        <div>
          <h1>Ayarlar</h1>
          <p className="muted">Sunucu, güvenlik, görüntü kalitesi ve uygulama tercihleri.</p>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => onUpdateConfig({ theme: config.theme === 'dark' ? 'light' : 'dark' })}
        >
          {config.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          <span>{config.theme === 'dark' ? 'Açık Tema' : 'Koyu Tema'}</span>
        </button>
      </div>

      <div className="settings-stack">
        {/* NETWORK & SERVER */}
        <section className="card">
          <div className="settings-sec-head">
            <Server size={18} className="text-cyan" />
            <div>
              <h3>Sunucu &amp; Ağ (Signaling / TURN)</h3>
              <p className="muted small">Kendi VPS sunucunuzu veya yerel ağ adresinizi buraya girin.</p>
            </div>
          </div>

          <div className="form-grid">
            <label className="field-col">
              <span>Signaling Sunucu URL (ws:// veya wss://)</span>
              <input value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} placeholder="wss://justconnect-vbd3.onrender.com" />
            </label>
            <label className="field-col">
              <span>Web Bağlantı Sitesi (Vercel URL — opsiyonel)</span>
              <input value={webClientUrl} onChange={(e) => setWebClientUrl(e.target.value)} placeholder="https://justconnect-web.vercel.app/connect" />
            </label>
            <label className="field-col">
              <span>Cihaz Adı (Alias)</span>
              <input value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={40} />
            </label>
          </div>

          <div className="form-grid" style={{ marginTop: 12 }}>
            <label className="field-col">
              <span>Opsiyonel Özel TURN/Relay URL</span>
              <input value={turnUrl} onChange={(e) => setTurnUrl(e.target.value)} placeholder="turn:relay.kochan.dev:3478" />
            </label>
            <label className="field-col">
              <span>TURN Kullanıcı Adı</span>
              <input value={turnUser} onChange={(e) => setTurnUser(e.target.value)} placeholder="(opsiyonel)" />
            </label>
            <label className="field-col">
              <span>TURN Şifre</span>
              <input type="password" value={turnPass} onChange={(e) => setTurnPass(e.target.value)} placeholder="(opsiyonel)" />
            </label>
          </div>

          <div className="form-footer">
            <button type="button" className="btn-primary" onClick={handleSaveNetwork}>
              <Save size={15} />
              <span>Ağ Ayarlarını Kaydet &amp; Bağlan</span>
            </button>
          </div>
        </section>

        {/* SECURITY & UNATTENDED */}
        <section className="card">
          <div className="settings-sec-head">
            <KeyRound size={18} className="text-indigo" />
            <div>
              <h3>Katılımsız Erişim &amp; Güvenlik</h3>
              <p className="muted small">
                Bilgisayarın başında değilken kendi şifrenizle anında bağlanın. Şifre sunucuya asla düz metin gönderilmez (HMAC-SHA256).
              </p>
            </div>
          </div>

          <div className="pw-settings-row">
            <input
              type="password"
              placeholder={config.hasUnattendedPassword ? 'Yeni şifre belirle...' : 'Katılımsız erişim şifresi oluştur...'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <button type="button" className="btn-primary" onClick={handleSavePassword}>
              Şifreyi Kaydet
            </button>
            {config.hasUnattendedPassword && (
              <button type="button" className="btn-danger-outline" onClick={handleClearPassword}>
                Şifreyi Kaldır
              </button>
            )}
          </div>

          <label className="toggle-row" style={{ marginTop: 14 }}>
            <input
              type="checkbox"
              checked={config.allowInteractive !== false}
              onChange={(e) => onUpdateConfig({ allowInteractive: e.target.checked })}
            />
            <span>İnteraktif onay penceresini göster (Gelen istekleri ekrandan Kabul Et / Reddet)</span>
          </label>
        </section>

        {/* DEFAULT PERMISSIONS & VIDEO */}
        <section className="card">
          <div className="settings-sec-head">
            <Shield size={18} className="text-green" />
            <div>
              <h3>Varsayılan Gelen Bağlantı İzinleri</h3>
              <p className="muted small">Her bağlantıda anlık olarak değiştirilebilir.</p>
            </div>
          </div>

          <div className="perm-grid">
            <label className="toggle-row">
              <input type="checkbox" checked={config.defaultPermissions.control} onChange={() => togglePerm('control')} />
              <span>Fare &amp; Klavye Kontrolü</span>
            </label>
            <label className="toggle-row">
              <input type="checkbox" checked={config.defaultPermissions.clipboard} onChange={() => togglePerm('clipboard')} />
              <span>Pano Senkronizasyonu (Kopyala/Yapıştır)</span>
            </label>
            <label className="toggle-row">
              <input type="checkbox" checked={config.defaultPermissions.files} onChange={() => togglePerm('files')} />
              <span>Dosya Transferi</span>
            </label>
            <label className="toggle-row">
              <input type="checkbox" checked={config.defaultPermissions.audio} onChange={() => togglePerm('audio')} />
              <span>Sistem Sesi Aktarımı</span>
            </label>
          </div>
        </section>

        {/* QUALITY & DOWNLOADS */}
        <section className="card">
          <div className="settings-sec-head">
            <Sliders size={18} className="text-cyan" />
            <div>
              <h3>Görüntü Kalitesi &amp; İndirilenler</h3>
            </div>
          </div>

          <div className="form-grid">
            <label className="field-col">
              <span>Varsayılan Yayın Profili</span>
              <select
                value={config.defaultQuality || 'balanced'}
                onChange={(e) => onUpdateConfig({ defaultQuality: e.target.value })}
              >
                <option value="ultra">Ultra (60 FPS · Yüksek Bitrate · Cam Gibi Metin)</option>
                <option value="balanced">Dengeli (30 FPS · Önerilen)</option>
                <option value="fast">Hızlı / Düşük Bant Genişliği (24 FPS · 720p)</option>
              </select>
            </label>

            <div className="field-col">
              <span>Alınan Dosyalar Klasörü</span>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => window.justconnect.openDownloadsFolder()}
              >
                <FolderOpen size={15} />
                <span>İndirilenler / JustConnect Klasörünü Aç</span>
              </button>
            </div>
          </div>
        </section>

        {/* ABOUT BRANDING */}
        <section className="card about-card">
          <BrandLogo size={46} />
          <div style={{ flex: 1 }}>
            <div className="about-title">
              JustConnect <span className="badge-kochan-inline">by Kochan</span>
            </div>
            <div className="muted small">
              Sürüm 1.0.0 · <strong>www.melihkochan.com</strong> tarafından özgür, reklamsız ve sınırsız uzaktan erişim için geliştirildi.
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => window.justconnect.openExternal('https://www.melihkochan.com')}
          >
            www.melihkochan.com
          </button>
        </section>
      </div>
    </div>
  );
}
