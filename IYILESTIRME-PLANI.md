# NextRide — Backend & Frontend İyileştirme Planı

> Kapsam: Sadece **backend** (root + `src/` + `public/` API tüketimi) ve **frontend** (`public/`).
> Mobil (`/mobile`) bu planın **dışındadır**.
> Tarih: 2026-05-03

---

## 1. Yönetici Özeti

Proje, MongoDB → SQLite geçişi sonrası **temiz bir route/controller/service/repository** ayrımına sahip. Ancak şu üç eksen ciddi iyileştirme istiyor:

1. **Güvenlik:** Socket.io kimliksiz çalışıyor, JWT için kodda fallback secret var, admin yetkisi e-posta listesine gömülü, frontend'de `innerHTML` ile XSS riski mevcut.
2. **Modülerlik:** `user-db.js` (835 satır) tüm DB işlemlerini taşıyor; repository katmanı kısmen kullanılıyor. Root dizinde **ölü Mongoose kodu** kalmış.
3. **Nesnel kodlama:** Input validation yok (Joi/Zod), env yönetimi belgesiz (`.env.example` yok), TS kurulu ama kullanılmıyor, log rotasyonu yok.

---

## 2. Risk Matrisi

| # | Bulgu | Önem | Konum | Faz |
|---|-------|------|-------|-----|
| R1 | Socket.io: auth yok, `cors: "*"` | 🔴 Kritik | `src/services/socket.service.js:10-34` | 1 |
| R2 | JWT fallback secret kodda (`'fallback-secret'`, `'gizli-anahtar'`) | 🔴 Kritik | `src/middleware/auth.middleware.js:3`, `src/controllers/auth.controller.js:27` | 1 |
| R3 | Admin e-postaları kodda hardcoded | 🟠 Yüksek | `src/middleware/admin.middleware.js:16`, `public/store.js:40` | 1 |
| R4 | Frontend `innerHTML` + sanitization yok → XSS | 🟠 Yüksek | `public/dashboard.html:152`, `public/admin.html:184` | 1 |
| R5 | Input validation katmanı yok | 🟠 Yüksek | Tüm controller'lar | 2 |
| R6 | Helmet CSP **kapalı** | 🟡 Orta | `server.js:42` | 2 |
| R7 | Global rate-limit yok (sadece wallet'ta) | 🟡 Orta | `src/routes/wallet.routes.js:8` | 2 |
| R8 | `user-db.js` 835 satır monolit | 🟡 Orta | `user-db.js` | 3 |
| R9 | Root'ta ölü Mongoose kodu (`booking.js`, `driver.js`, `passenger.js`, `database.js`, `mongo-connection.js`, `fetch-records.js`) | 🟢 Düşük | Root | 3 |
| R10 | docker-compose'da kullanılmayan MongoDB servisi | 🟡 Orta | `docker-compose.yml` | 3 |
| R11 | TypeScript kurulu ama hiç kullanılmıyor | 🟢 Düşük | `tsconfig.json` | 3 |
| R12 | Test kapsamı çok düşük (3 test) | 🟡 Orta | `tests/api.test.js` | 3 |
| R13 | Log rotasyonu yok (`error.log`, `combined.log` sınırsız büyür) | 🟡 Orta | `server.js:19-35` | 2 |
| R14 | `nodemailer` `rejectUnauthorized: false` | 🟡 Orta | `src/services/email.service.js:16` | 2 |

---

## 3. Backend — Güvenlik İyileştirmeleri

### 3.1 JWT Secret Yönetimi (R2)
- `auth.middleware.js` ve `auth.controller.js` içindeki **fallback string'leri kaldır**. Boşsa uygulama açılış anında **fail-fast** etsin:
  ```js
  // src/config/env.js
  const required = ['JWT_SECRET', 'EMAIL_USER', 'EMAIL_PASS'];
  required.forEach(k => { if (!process.env[k]) throw new Error(`Missing env: ${k}`); });
  ```
- `src/config/env.js` dosyası oluştur, tüm env okumalarını oradan yap (controller'lar `process.env` çağırmasın).
- `.env.example` dosyası ekle (gerekli tüm anahtarlar boş değerle).

### 3.2 Socket.io Kimlik Doğrulama (R1)
- Bağlantı sırasında JWT zorunlu kıl:
  ```js
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    try { socket.user = jwt.verify(token, process.env.JWT_SECRET); next(); }
    catch { next(new Error('unauthorized')); }
  });
  ```
- `'join'` event'inde **client'tan gelen `userId` yerine** `socket.user.id` kullan.
- `cors.origin: "*"` yerine **whitelist** (env'den `ALLOWED_ORIGINS`).
- `driver:location-update`, `booking:request`, `send-notification` event'lerinde:
  - Payload tipini doğrula (lat/lng numerik aralık, id format).
  - Yetki kontrolü: yalnızca rolü `driver` olan socket konum gönderebilsin.

### 3.3 Admin Yetkilendirme (R3)
- E-posta listesini sil; **sadece `role === 'admin'`** kontrolü kalsın.
- DB'de `role` kolonuna unique constraint + admin yaratımı için ayrı CLI script (`scratch/seed-admin.js` benzeri ama versiyonlu).
- Frontend'de (`public/store.js:40`) e-posta tabanlı kontrolü kaldır; yalnızca `user.role` kullan (UI gizleme; gerçek koruma backend).

### 3.4 Genel Güvenlik Middleware (R6, R7)
- **Helmet CSP'yi aç**: Statik HTML/JS için inline-script-hash whitelist'i tanımla.
- **Global rate-limit** ekle (`express-rate-limit`): `/api` için 100 req/dk; `/api/login` ve `/api/register` için sıkı limit (5 req/dk).
- `app.use(express.json({ limit: '100kb' }))` — body boyutu sınırı.
- Express CORS middleware ekle (sadece socket.io değil), allowed origin listesi env'den.

### 3.5 Email Servisi (R14)
- `rejectUnauthorized: false` kaldır (Gmail için gerek yok).
- SMTP throttling ve hata yutması yerine **kuyruk** (basit in-memory yeterli, ileride BullMQ).

---

## 4. Backend — Modüler Yapı İyileştirmeleri

### 4.1 `user-db.js` Parçalama (R8)
Mevcut 835 satır dosyayı **domain bazlı repository**'lere böl:

```
src/repositories/
  ├── db.js                   # better-sqlite3 connection + pragma
  ├── user.repository.js
  ├── driver.repository.js
  ├── booking.repository.js   # şu an yok, eklenmeli
  ├── wallet.repository.js
  ├── notification.repository.js
  └── rating.repository.js
```

- Connection ve `db.pragma('foreign_keys = ON')` tek noktada (`db.js`) tutulsun.
- Her repository **sadece SQL** içersin; iş kuralı service'de.
- Controller'lar **doğrudan `userDb`'yi import etmesin** — yalnız repository veya service üzerinden.

### 4.2 Service Katmanı Tutarlılığı
- `src/services/` altında `booking.service.js`, `socket.service.js`, `email.service.js`, `maps.service.js` var. Eksik: `auth.service.js`, `wallet.service.js`. Controller'da kalan iş kuralları service'e çekilsin (controller = sadece HTTP I/O).

### 4.3 Ölü Kod Temizliği (R9, R10, R11)
- **Sil:** `booking.js`, `driver.js`, `passenger.js`, `database.js`, `mongo-connection.js`, `fetch-records.js`, `test-database.js` (root).
- **Sil/arşivle:** `scratch/` altındaki migration script'lerini `scripts/migrations/` altına versiyonla taşı (ad: `001_init.js`, `002_add_wallet.js` vb.).
- **docker-compose**: MongoDB servisi tamamen kaldır.
- **tsconfig.json**: ya TypeScript'e geç (büyük iş), ya da dosyayı sil + `typescript` devDependency'sini kaldır.

### 4.4 Loglama (R13)
- `winston-daily-rotate-file` ekle; `combined.log`/`error.log` yerine `logs/%DATE%-app.log` (max 14 gün).
- `socket.service.js` içindeki `console.log` çağrılarını Winston logger ile değiştir.
- Production'da JSON formatında log (Datadog/Loki uyumlu).

### 4.5 Konfig Modülü
```
src/config/
  ├── env.js          # tüm process.env okumaları + validation
  ├── database.js     # DB path
  ├── cors.js         # allowed origins
  └── constants.js    # OTP süresi, JWT exp, default ücret vb.
```

---

## 5. Backend — Nesnel / Temiz Kodlama

### 5.1 Input Validation (R5)
- **Joi** veya **Zod** ekle. Her route'a şema:
  ```js
  // src/validators/auth.validator.js
  export const registerSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(8).max(72).required(),
    firstName: Joi.string().min(2).max(50).required(),
    tcNo: Joi.string().length(11).pattern(/^\d+$/).required(),
    role: Joi.string().valid('passenger','driver').required()
  });
  ```
- Generic `validate(schema)` middleware → `req.body` doğrulanmadan controller'a geçmesin.

### 5.2 Hata Yönetimi
- `AppError` sınıfı (`statusCode`, `code`, `message`).
- Controller'lar `throw new AppError(...)` atsın; central `error.middleware.js` HTTP koduyla cevaplasın.
- Production'da stack trace **client'a dönmesin**.

### 5.3 Async Hata Sarmalı
- Her controller'da try/catch yerine `asyncHandler(fn)` HOC'u:
  ```js
  const asyncHandler = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
  ```

### 5.4 Test Kapsamı (R12)
- Hedef: **kritik path'ler %70 üzeri**.
- Eklenecek: `auth`, `booking lifecycle`, `wallet topup`, `socket auth` testleri.
- `supertest` zaten kurulu; `jest --coverage` script'ini ekle.

### 5.5 Lint & Format
- `eslint` (`airbnb-base` veya `standard`) + `prettier` ekle.
- `npm run lint`, `npm run format` script'leri.
- Pre-commit hook: `husky` + `lint-staged`.

---

## 6. Frontend (`public/`) — Güvenlik

### 6.1 XSS Koruması (R4)
- `innerHTML = arr.map(...)` örüntüsünü **DOMPurify** ile sarmalayın **veya** template literal yerine `document.createElement` + `textContent` kullanın.
- Liste render eden tüm yerleri tarayın: `dashboard.html`, `admin.html`, herhangi bir `*.html`.
- Backend tarafında **CSP header'ı aç** (R6) — XSS tetiklendiğinde bile script çalışmasın.

### 6.2 Token Yönetimi
- `localStorage` yerine ileride **httpOnly cookie** + CSRF token (büyük refactor; orta vadeli not).
- Mevcut yapıda en azından: token expiry kontrolü client tarafında, 401'de otomatik logout zaten var (`store.js:7-12`) — ✓ koruyun.
- `Authorization` header'ı her fetch'te elle eklemek yerine **tek bir `apiFetch()` wrapper'ı**:
  ```js
  // public/api.js
  export async function apiFetch(path, opts={}) {
    const token = localStorage.getItem('token');
    const headers = { 'Content-Type':'application/json', ...(token && {Authorization:`Bearer ${token}`}), ...opts.headers };
    const res = await fetch(`/api${path}`, { ...opts, headers });
    if (res.status === 401) { logout(); }
    return res.json();
  }
  ```

### 6.3 Admin UI Yetki Kontrolü (R3 frontend tarafı)
- `store.js:40` içindeki e-posta listesini sil; sadece `user.role === 'admin'` ile UI göster/gizle.

---

## 7. Frontend — Modüler Yapı / Temiz Kodlama

### 7.1 Mevcut Durum
- 12 statik HTML, vanilla JS, build adımı yok. Bu küçük admin/dashboard için **kabul edilebilir**, ama tekrar kodu çok.

### 7.2 Kısa Vadeli (Build'siz)
- `public/js/` altında ortak modüller:
  - `api.js` — fetch wrapper (yukarıda).
  - `auth.js` — login/logout/role.
  - `ui/render.js` — güvenli liste render helper'ları (DOMPurify dahili).
  - `socket.js` — tek socket instance, JWT ile auth.
- Her HTML sayfası kendi `dashboard.js`/`admin.js` dosyasını çağırsın; sayfa-spesifik mantık ayrı.

### 7.3 Orta Vadeli (Build'li — opsiyonel)
- Vite + Vanilla TS / Lit / Alpine.js. Tam SPA gerekmiyor; sadece tip güvenliği ve modül paketleme için.

---

## 8. Yol Haritası (Önerilen Sıralama)

### Faz 1 — Kritik Güvenlik (1-2 hafta)
- [ ] R1: Socket.io JWT auth + CORS whitelist
- [ ] R2: JWT fallback secret'leri kaldır + `src/config/env.js` + `.env.example`
- [ ] R3: Admin e-posta listesini hem backend hem frontend'den sil
- [ ] R4: Frontend `innerHTML` kullanan yerleri `textContent`/DOMPurify ile değiştir
- [ ] Helmet CSP aç (R6)

### Faz 2 — Temizlik & Sertleştirme (2-3 hafta)
- [ ] R5: Joi şemaları + `validate` middleware
- [ ] R7: Global rate-limit + body size limit + Express CORS
- [ ] R13: `winston-daily-rotate-file` + Winston logger her yerde
- [ ] R14: SMTP TLS düzeltmesi
- [ ] `AppError` sınıfı + `asyncHandler` + temiz error middleware

### Faz 3 — Modülerlik & Bakım (2-4 hafta)
- [x] R8: `user-db.js` → repository parçalama ve MongoDB geçişi
- [ ] R9: Root'taki ölü dosyaları sil
- [ ] R10: docker-compose'dan MongoDB'yi kaldır
- [ ] R11: TypeScript kararı (geç veya kaldır)
- [ ] R12: Test kapsamını %70'e çıkar
- [ ] ESLint + Prettier + Husky
- [ ] Frontend `api.js` / `auth.js` / `socket.js` modüller

---

## 9. Hızlı Kazanımlar (Bugün/Yarın yapılabilir)

| İş | Süre | Etki |
|----|------|------|
| `.env.example` yaz | 10 dk | Onboarding kolaylığı |
| Root'taki Mongoose dosyalarını sil | 5 dk | Kafa karışıklığını bitirir |
| Admin e-posta listesini sil | 15 dk | Güvenlik + temizlik |
| `cors.origin: "*"` → env whitelist | 15 dk | XSS/CSRF temel koruma |
| JWT fallback string'lerini sil + `env.js` | 30 dk | Prod sızıntı riski biter |
| `express.json({ limit: '100kb' })` ekle | 2 dk | DoS yüzeyi azalır |
| `tsconfig.json` kararı (sil veya kullan) | 5 dk | Kafa karışıklığı biter |
| docker-compose'dan MongoDB sil | 5 dk | Ram/CPU tasarrufu |

---

## 10. Önerilen Yeni Dizin Yapısı (Hedef)

```
nextride/
├── src/
│   ├── config/          # env, db, cors, constants
│   ├── routes/          # mevcut + tutarlı isimlendirme
│   ├── controllers/     # sadece HTTP I/O
│   ├── services/        # iş kuralları (auth, booking, wallet, socket, email, maps)
│   ├── repositories/    # sadece SQL
│   ├── validators/      # Joi şemaları
│   ├── middleware/      # auth, admin, validate, error, rateLimit
│   ├── utils/           # AppError, asyncHandler, logger
│   └── server.js        # entry (root'tan taşı)
├── public/
│   ├── js/
│   │   ├── api.js
│   │   ├── auth.js
│   │   ├── socket.js
│   │   └── ui/render.js
│   ├── pages/           # *.html
│   └── styles/
├── scripts/
│   ├── migrations/      # 001_*.js, 002_*.js
│   └── seed/
├── tests/
│   ├── unit/
│   └── integration/
├── logs/                # .gitignored
├── .env.example
├── docker-compose.yml   # MongoDB silinmiş
└── package.json
```

---

## 11. Notlar

- Mevcut **route/controller/service/repository** ayrımı temel; planın çoğu bu temele eklemeden ibaret. Sıfırdan refactor gerekmiyor.
- Socket.io ve JWT secret konuları **production'a çıkmadan önce mutlaka** çözülmeli.
- Mobil uygulama (`/mobile`) backend ile JWT üzerinden konuştuğu için backend'deki secret/auth değişikliklerinden etkilenir — Faz 1 sonrası mobil tarafında **token yenileme akışı** sınanmalı.
