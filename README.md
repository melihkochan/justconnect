# JustConnect — by Kochan (`www.melihkochan.com`)

Süre sınırı, ticari kullanım uyarısı veya reklam olmadan kullanabileceğiniz, **P2P WebRTC** tabanlı, uçtan uca şifreli, çapraz platform uzaktan masaüstü kontrol merkezi.

## Özellikler
- **9 Haneli Benzersiz JustConnect ID** (her kurulumda otomatik üretilir ve kalıcı saklanır)
- **Onay Penceresi + Katılımsız Erişim Şifresi** (HMAC-SHA256 challenge-response — şifre sunucuya düz metin gitmez)
- **Düşük Gecikmeli Ekran & Sistem Sesi Paylaşımı** (Ultra 60fps / Dengeli 30fps / Hızlı 720p)
- **Çoklu Monitör & Per-Monitor DPI Uyumlu Native Windows Kontrolü** (`WinInputHelper.exe`)
- **Akıllı TR/Unicode Klavye** + **Oyun / Ham ScanCode** modu
- **Çift Yönlü Pano (Kopyala-Yapıştır)** & **P2P Sürükle-Bırak Dosya Transferi**
- **Kurulumsuz Tarayıcı İstemcisi (`/connect`)** — tek linkle (`?id=482910337`) uygulama indirmeden bağlanma
- **Adres Defteri (Canlı Çevrimiçi Durumu)**, **Geçmiş**, **Global Arama (`Ctrl + K`)** ve **Koyu/Açık Tema**

---

## Proje Klasör Yapısı

- `desktop/` — Windows / macOS / Linux Electron masaüstü uygulaması (`.exe` çıktıları `desktop/release/` içinde)
- `server/` — Node.js WebSocket Signaling sunucusu (Render / Railway / Fly.io / VPS'e 1 tıkla deploy edilebilir)
- `web/` — **Vercel'e doğrudan deploy edilebilir** herkese açık JustConnect tanıtım + indirme + tarayıcı bağlantı sitesi

---

## Hızlı Başlangıç (Lokal)

```bash
# 1. Bağımlılıkları kur
npm run install:all

# 2. Yerel signaling sunucusu + Masaüstü uygulamasını başlat
npm start

# (Geliştirme / hot-reload için)
npm run dev

# Windows taşınabilir + setup .exe üret
npm run dist:win
```

---

## Herkese Açık Yayınlama (Vercel + Render + .exe Dağıtımı)

> **Not:** Vercel statik/serverless olduğu için kalıcı WebSocket sunucusu çalıştırmaz. Bu yüzden **Web Sitesi (`web/`) Vercel'de**, küçücük **Signaling Sunucusu (`server/`) ücretsiz Render.com / Railway / VPS'te** çalışır. Görüntü/ses/dosya trafiği ise iki bilgisayar arasında doğrudan **P2P WebRTC** üzerinden akar, sunucuna yük bindirmez!

### 1. Signaling Sunucusunu Ücretsiz Yayınla (`server/`)
1. Projeyi GitHub'a yükle.
2. [Render.com](https://render.com) → **New Web Service** → repo'nu seç (**Root Directory:** `server`, **Start Command:** `node src/index.js`, **Plan:** Free) — veya repodaki `render.yaml` dosyasını kullan.
3. Sana verdiği URL'yi al (ör. `https://justconnect-signal.onrender.com` → WebSocket adresi: `wss://justconnect-signal.onrender.com`).

### 2. Herkese Açık Siteyi Vercel'e Yayınla (`web/`)
1. `web/config.js` dosyasını aç:
   - `SIGNALING_URL` satırına Render WebSocket adresini yaz (`wss://justconnect-signal.onrender.com`).
   - `WINDOWS_PORTABLE_URL` ve `WINDOWS_INSTALLER_URL` satırlarına GitHub Releases'e yüklediğin `desktop/release/JustConnect-1.0.0-portable.exe` ve `JustConnect-1.0.0-setup.exe` linklerini yaz.
2. [Vercel.com](https://vercel.com) → **Add New Project** → repo'nu seç → **Root Directory:** `web` seçip **Deploy** et!
3. İstersen Vercel'den kendi subdomain'ini bağla: ör. `justconnect.melihkochan.com`!

### 3. `.exe` İçine Varsayılan Sunucu Adresini Gömme (Arkadaşların Ayar Yapmadan Kullansın!)
`desktop/src/main/store.js` içindeki şu iki satırı kendi canlı adreslerinle değiştirip `npm run dist:win` çalıştırman yeterli:
```js
const DEFAULT_SERVER_URL = process.env.JUSTCONNECT_SERVER_URL || 'wss://justconnect-signal.onrender.com';
const DEFAULT_WEB_URL = process.env.JUSTCONNECT_WEB_URL || 'https://justconnect.melihkochan.com/connect';
```
Artık `.exe` dosyasını kime atarsan at:
- Açtığında otomatik kendi **benzersiz 9 haneli ID**'sini alır,
- Doğrudan senin canlı ağına bağlanır,
- **"Web Bağlantı"** butonuna basınca `https://justconnect.melihkochan.com/connect?id=482910337` şeklinde tek tıkla açılan link kopyalar!

---
*Crafted by **[www.melihkochan.com](https://www.melihkochan.com)** — JustConnect by Kochan*
