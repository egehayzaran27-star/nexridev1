# Mongoose + MongoDB + Docker Geçiş Planı

> Hedef: `user-db.js` (~835 satır SQLite) → **MongoDB + Mongoose** + Docker.
> Yaklaşım: **Strangler-fig** — repository arayüzü değişmez; her domain tek tek SQLite'tan MongoDB'ye taşınır.
> Tarih: 2026-05-03 · Tahmini süre: 7–10 iş günü.

---

## 0. Karar Notu

- **Prisma + SQLite alternatifi reddedildi.** Bu plan Mongoose + MongoDB üzerine.
- `package.json`'a önceden eklenen `prisma` ve `@prisma/client` devDependency'leri **kaldırılacak** (Faz 0).
- Faz 3'te silinen `mongoose` paketi **geri yüklenecek** (artık üretim DB sürücüsü).
- `docker-compose.yml`'e MongoDB servisi (replica set'li) **geri eklenecek**.

---

## 1. Hedefler & Başarı Kriterleri

| Hedef | Ölçüt |
|-------|-------|
| `user-db.js` parçalanması | Dosya silinir; her domain Mongoose modeli + repository sahibi |
| Şema tek kaynak | `src/models/*.js` Mongoose şemaları; index'ler kodda |
| Veri kaybı yok | SQLite → MongoDB migration script'i; pre/post sayım eşitliği |
| Test yeşil kalır | `npm test` her aşamada 18+ test geçer; Mongoose için yeni testler eklenir |
| API sözleşmesi korunur | Mobil/web cevap şekli **birebir** aynı (`id: number` → `id: string` dönüşüm katmanı şart) |
| Transaction güvenliği | Wallet/Booking transaction'ları MongoDB ACID transaction (replica set) ile çalışır |

---

## 2. Paradigma Değişikliği — Önemli Sonuçlar

| Konu | SQLite/Better-SQLite3 | MongoDB/Mongoose |
|------|----------------------|------------------|
| **ID** | `INTEGER AUTOINCREMENT` (sayı) | `ObjectId` (24 hex string) |
| **İlişki** | Foreign key + JOIN | `ref` + `populate()` veya gömülü doc |
| **Transaction** | Senkron, tek dosya | **Replica set** zorunlu (Docker RS init lazım) |
| **Şema** | Sabit, ALTER TABLE | Esnek; Mongoose şeması doğrulama yapar |
| **Sorgu** | SQL | JS object query (Mongoose) / `aggregate` |
| **Senkron/async** | better-sqlite3 senkron | Mongoose tamamen async |
| **Bağlantı** | Dosya (`sqlite.db`) | TCP (replica set URI) |

> **Kritik uyarı**: ID tipinin sayı → string olması mobil/web client'ı etkiler. İki yaklaşım:
> - **(A) Dönüşüm katmanı**: API hâlâ sayı id döner (Mongoose `_id` → kısa kod tablosu / sıra numarası alanı). Mobil değişmez.
> - **(B) Geçiş**: Tüm client'lar string id'ye geçer. Mobil PR şart.
>
> Bu plan **(A)** öneriyor: her dokümanda `seqId: Number` (auto-increment counter koleksiyonu ile) tutulur, API bu alanı `id` olarak döner. `_id` (ObjectId) iç kullanım.

---

## 3. Mevcut Envanter (özet)

8 tablo: `users`, `drivers`, `bookings`, `ratings`, `transactions`, `verification_codes`, `favorite_addresses`, `notifications`.
~35 fonksiyon. Consumer haritası `IYILESTIRME-PLANI.md`'de mevcut. (Tablo şeması için `user-db.js:initializeDatabase`.)

---

## 4. Mimari Yaklaşım — Strangler-Fig

```
┌──────────────┐       ┌──────────────────────┐
│ controllers  │──────▶│ repositories/*       │  (arayüz değişmez)
└──────────────┘       └──────┬───────┬───────┘
                              │       │
                  ┌───────────▼─┐   ┌─▼────────────┐
                  │ Mongoose    │   │ legacy       │
                  │ models      │   │ user-db.js   │
                  └─────────────┘   │ (kalan SQL)  │
                                    └──────────────┘
```

- Controller'lar yine `BookingRepository.getById(id)` çağırır.
- Repo içindeki implementasyon domain bazında tek tek Mongoose'a geçer.
- Her geçişte fonksiyon `user-db.js`'ten silinir; ilgili tablo MongoDB'ye **kalıcı** olarak devredilir.
- **İki DB aynı anda yazılmaz** — her domain için kesin bir cutover anı vardır (migration script çalışır → kod swap).

---

## 5. Docker Kurulumu (MongoDB Replica Set)

### Neden Replica Set?
MongoDB **transaction**'ları sadece replica set veya sharded cluster'da çalışır. Tek-node bile olsa, RS olarak başlatılması gerekir. Wallet ve Booking domain'lerinin transaction'ları için ZORUNLU.

### Hedef `docker-compose.yml`
```yaml
services:
  app:
    build: .
    container_name: nexride-app
    ports:
      - "3001:3001"
    volumes:
      - .:/app
      - node_modules_data:/app/node_modules
    environment:
      - PORT=3001
      - NODE_ENV=development
      - JWT_SECRET=${JWT_SECRET}
      - JWT_EXPIRES_IN=${JWT_EXPIRES_IN:-24h}
      - EMAIL_USER=${EMAIL_USER:-}
      - EMAIL_PASS=${EMAIL_PASS:-}
      - ALLOWED_ORIGINS=${ALLOWED_ORIGINS:-}
      - LOCAL_OSRM_URL=http://osrm:5000
      - MONGO_URI=mongodb://mongo:27017/nexride?replicaSet=rs0&directConnection=true
    depends_on:
      mongo-init:
        condition: service_completed_successfully
    command: npm run dev

  mongo:
    image: mongo:7
    container_name: nexride-mongo
    command: ["--replSet", "rs0", "--bind_ip_all", "--port", "27017"]
    ports:
      - "27017:27017"
    volumes:
      - mongo_data:/data/db
    healthcheck:
      test: echo 'db.runCommand("ping").ok' | mongosh --quiet
      interval: 10s
      timeout: 5s
      retries: 5

  mongo-init:
    image: mongo:7
    container_name: nexride-mongo-init
    depends_on:
      mongo:
        condition: service_healthy
    entrypoint:
      - bash
      - -c
      - |
        mongosh --host mongo:27017 --eval '
          try {
            rs.status();
          } catch (_) {
            rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] });
          }
        '
    restart: "no"

  osrm:
    image: osrm/osrm-backend
    container_name: nexride-osrm
    ports: ["5000:5000"]
    volumes:
      - ./osrm_data:/data
    command: osrm-routed --algorithm mld /data/ankara.osrm

volumes:
  node_modules_data:
  mongo_data:
```

### Yerel kullanıcı için
- `MONGO_URI` (.env): `mongodb://localhost:27017/nexride?replicaSet=rs0&directConnection=true`
- Docker dışı çalışacaksa: `brew install mongodb-community` + `mongod --replSet rs0 --dbpath ...` + `mongosh --eval 'rs.initiate()'`
- `.env.example` güncellemesi gerekir: `MONGO_URI=`, `DATABASE_PATH` kaldırılır.

---

## 6. Mongoose Şemaları (Taslak — `src/models/*.js`)

### `src/lib/mongoose.js` (tek bağlantı)
```js
const mongoose = require('mongoose');
const env = require('../config/env');
const logger = require('../utils/logger');

mongoose.set('strictQuery', true);

async function connect() {
  if (!env.MONGO_URI) throw new Error('MONGO_URI tanımlı değil');
  await mongoose.connect(env.MONGO_URI, {
    serverSelectionTimeoutMS: 10_000,
  });
  logger.info('Mongo bağlandı');
}

module.exports = { connect, mongoose };
```

### Sıra-numarası (auto-increment)
```js
// src/models/_counter.model.js
const { Schema, model } = require('mongoose');
const Counter = model('Counter', new Schema({
  _id: String,        // 'user', 'booking', vb.
  seq: { type: Number, default: 0 },
}));
async function nextSeq(name) {
  const doc = await Counter.findByIdAndUpdate(name, { $inc: { seq: 1 }}, { new: true, upsert: true });
  return doc.seq;
}
module.exports = { Counter, nextSeq };
```

### `User`
```js
const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const UserSchema = new Schema({
  seqId:     { type: Number, unique: true, index: true },
  email:     { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:  { type: String, required: true },
  firstName: { type: String, required: true },
  lastName:  { type: String, required: true },
  tcNo:      { type: String },
  role:      { type: String, default: 'user', enum: ['user','passenger','driver','admin'] },
  balance:   { type: Number, default: 0 },
}, { timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' }});

UserSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) this.seqId = await nextSeq('user');
});

UserSchema.method('toJSON', function () {
  const o = this.toObject();
  return { id: o.seqId, ...o, _id: undefined, password: undefined, __v: undefined, seqId: undefined };
});

module.exports = model('User', UserSchema);
```

### `Driver`
```js
const DriverSchema = new Schema({
  seqId:       { type: Number, unique: true, index: true },
  user:        { type: Schema.Types.ObjectId, ref: 'User', unique: true, sparse: true },
  name:        { type: String, required: true },
  carModel:    { type: String, required: true },
  plate:       { type: String, required: true },
  lat:         Number,
  lng:         Number,
  isAvailable: { type: Boolean, default: true },
}, { timestamps: true });

DriverSchema.index({ lat: 1, lng: 1 }); // ileride 2dsphere için { location: '2dsphere' }
```

### `Booking`
```js
const BookingSchema = new Schema({
  seqId:          { type: Number, unique: true, index: true },
  user:           { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  driver:         { type: Schema.Types.ObjectId, ref: 'Driver' },
  pickupLocation: String,
  destination:    { type: String, required: true },
  price:          { type: Number, required: true, min: 0 },
  status:         { type: String, enum: ['Bekliyor','Yolda','Tamamlandı','İptal Edildi','Ödendi'], default: 'Bekliyor', index: true },
  tip:            { type: Number, default: 0 },
}, { timestamps: true });
```

### `Rating`
```js
const RatingSchema = new Schema({
  booking: { type: Schema.Types.ObjectId, ref: 'Booking', required: true },
  driver:  { type: Schema.Types.ObjectId, ref: 'Driver',  required: true, index: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User',    required: true },
  score:   { type: Number, required: true, min: 1, max: 5 },
  comment: String,
}, { timestamps: true });
```

### `Transaction`
```js
const TransactionSchema = new Schema({
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type:    { type: String, required: true },     // 'Yükleme','Ödeme','Bahşiş',...
  amount:  { type: Number, required: true },
  details: String,
}, { timestamps: true });
```

### `VerificationCode`
```js
const VerificationCodeSchema = new Schema({
  email:     { type: String, required: true, unique: true },
  code:      { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 }}, // TTL index
});
```

### `FavoriteAddress`, `Notification`
```js
const FavoriteAddressSchema = new Schema({
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  label:   String,
  address: String,
});

const NotificationSchema = new Schema({
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  message: { type: String, required: true },
  isRead:  { type: Boolean, default: false },
}, { timestamps: true });
```

---

## 7. Faz Adımları

### Faz 0 — Hazırlık (yarım gün)
- [ ] **Prisma'yı kaldır**: `npm uninstall prisma @prisma/client`
- [ ] **Mongoose'u geri kur**: `npm install mongoose`
- [ ] `docker-compose.yml`'e MongoDB + RS init servisleri eklenir (Bölüm 5)
- [ ] `.env.example` güncellenir: `MONGO_URI=mongodb://localhost:27017/nexride?replicaSet=rs0&directConnection=true`
- [ ] `src/config/env.js` — `MONGO_URI` zorunlu env'lere eklenir
- [ ] `src/lib/mongoose.js` (Bölüm 6) yazılır
- [ ] `server.js` — listen'den önce `await mongo.connect()`
- [ ] **Snapshot**: `cp sqlite.db sqlite.pre-mongoose.db`

### Faz 1 — Modeller (yarım gün)
- [ ] `src/models/_counter.model.js` (auto-increment)
- [ ] 8 model dosyası (Bölüm 6 taslakları)
- [ ] **Mongo bağlantı testi**: `tests/mongo-connection.test.js` — `User.create` + `findOne` + transaction
- [ ] CI / lokal: docker compose up sonrası test geçmeli

### Faz 2 — Veri Migrasyonu Script'i (1 gün)
- [ ] `scripts/migrate-sqlite-to-mongo.js`
- [ ] **Sıralama**: users → drivers → bookings → ratings → transactions → notifications → favorites → verification_codes (skip — TTL ile dolar)
- [ ] Her satır için:
  - `seqId = sqliteId` (sıra numarasını koru, mobile FK referansları kırılmasın)
  - FK'ler: önce hedef koleksiyonda `findOne({ seqId })` → `_id`'yi al → ref alanına yaz
- [ ] **Dry-run modu**: `--dry` flag'i ile sadece sayım yapsın
- [ ] **Idempotent**: aynı script'i tekrar çalıştırmak hata vermesin (`upsert` kullan)
- [ ] **Doğrulama**:
  ```js
  expect(await User.countDocuments()).toBe(sqliteUserCount);
  expect(await Booking.countDocuments()).toBe(sqliteBookingCount);
  // ... her tablo için
  ```
- [ ] **Counter senkronu**: migration sonunda her counter'ı en yüksek `seqId`'ye çek

### Faz 3 — Domain Geçişleri (her biri ayrı PR, küçük ve geri-alınabilir)

#### 3.1 — Notification (en küçük, izole)
- [ ] Migration script'i ilgili tabloyu Mongo'ya taşır
- [ ] `src/repositories/notification.repository.js` Mongoose'a geç
- [ ] `user-db.js`'ten `addNotification`, `getNotificationsByUserId`, `markNotificationAsRead`, `markAllNotificationsAsRead` silinir
- [ ] `tests/notification.test.js` (3+ case)

#### 3.2 — VerificationCode (TTL index'in çalıştığını doğrula)
- [ ] `wallet.repository.js` veya yeni `verification.repository.js` Mongoose'a
- [ ] Eski `INSERT OR REPLACE` → `findOneAndUpdate({ email }, { code, expiresAt }, { upsert: true })`
- [ ] TTL index sayesinde `deleteVerificationCode` artık opsiyonel (yine de tutulabilir)

#### 3.3 — User
- [ ] `findByEmail`, `findById`, `create`, `searchUsers`, `getAllUsers`, `update`, `delete`
- [ ] **Yatay yetki testleri** (Faz 2'de eklendi) bozulmamalı
- [ ] `id` alanı API cevaplarında `seqId` olmalı (Bölüm 6 `toJSON`)

#### 3.4 — Driver
- [ ] `becomeDriver` — `Driver.create({ user: user._id, ... })`
- [ ] `getAvailableDrivers`, `getDriversWithAvgRatings` — `aggregate` ile rating ortalaması
- [ ] `getNearbyDrivers` — Haversine yerine **GeoJSON + 2dsphere**:
  ```js
  // Schema: location: { type: { type: String, default: 'Point' }, coordinates: [Number] }
  Driver.find({ location: { $near: { $geometry: { type:'Point', coordinates:[lng,lat]}, $maxDistance: 5000 }}});
  ```
- [ ] `updateDriverLocation` — `findOneAndUpdate({ seqId }, { lat, lng, location: { ... }})`

#### 3.5 — Booking + Rating (en kritik)
- [ ] `addBooking`, `getById`, `getByUserId`, `getAllPaginated`, `updateStatus`, `cancelWithRefund`
- [ ] `cancelWithRefund` — **Mongoose session + transaction**:
  ```js
  const session = await mongoose.startSession();
  await session.withTransaction(async () => {
    await Booking.updateOne({ _id }, { status: 'İptal Edildi' }, { session });
    await User.updateOne({ _id: booking.user }, { $inc: { balance: booking.price }}, { session });
    await Transaction.create([{ user: booking.user, type: 'İade', amount: booking.price }], { session });
  });
  session.endSession();
  ```
- [ ] `addRating` — booking + rating insert (transaction)
- [ ] `populate('user driver')` ile join'ler

#### 3.6 — Wallet (en karmaşık, çoklu transaction)
- [ ] `addBalance`, `transferMoney`, `payForBooking`, `addTipToBooking` → tümü `withTransaction`
- [ ] **Concurrency testi**: aynı kullanıcının iki paralel ödemesi — bakiye eksiye düşmemeli (optimistic concurrency: `findOneAndUpdate({ _id, balance: { $gte: amount }}, { $inc: { balance: -amount }})`)

#### 3.7 — Cleanup
- [ ] `user-db.js`, `src/repositories/db.js`, `sqlite.db` repo'dan silinir
- [ ] `better-sqlite3` ve `bcryptjs` (bcryptjs kalır) — `npm uninstall better-sqlite3`
- [ ] `.gitignore` — `*.db` artık gereksiz, kalabilir
- [ ] `IYILESTIRME-PLANI.md` Faz 3 R8 "completed" işaretlenir

---

## 8. Veri Migrasyonu — Detay

### Script iskeleti (`scripts/migrate-sqlite-to-mongo.js`)
```js
require('../src/config/env');
const Database = require('better-sqlite3');
const mongoose = require('mongoose');
const { User, Driver, Booking, Rating, Transaction, Notification, FavoriteAddress } = require('../src/models');
const { Counter } = require('../src/models/_counter.model');

(async () => {
  const dry = process.argv.includes('--dry');
  const sqlite = new Database('sqlite.pre-mongoose.db', { readonly: true });
  await mongoose.connect(process.env.MONGO_URI);

  // 1) Users
  const users = sqlite.prepare('SELECT * FROM users').all();
  console.log(`Users: ${users.length}`);
  if (!dry) {
    for (const u of users) {
      await User.updateOne({ seqId: u.id }, {
        seqId: u.id, email: u.email, password: u.password,
        firstName: u.firstName, lastName: u.lastName, tcNo: u.tcNo,
        role: u.role || 'user', balance: u.balance || 0,
        createdAt: new Date(u.created_at),
      }, { upsert: true });
    }
  }

  // 2) Drivers — userId resolve
  const drivers = sqlite.prepare('SELECT * FROM drivers').all();
  for (const d of drivers) {
    const userDoc = d.userId ? await User.findOne({ seqId: d.userId }) : null;
    await Driver.updateOne({ seqId: d.id }, {
      seqId: d.id, user: userDoc?._id, name: d.name, carModel: d.carModel,
      plate: d.plate, lat: d.lat, lng: d.lng, isAvailable: !!d.is_available,
    }, { upsert: true });
  }

  // 3) Bookings, Ratings, Transactions, Notifications, Favorites — benzer
  // ...

  // 4) Counter senkronu
  const maxUser = await User.findOne().sort({ seqId: -1 }).select('seqId');
  await Counter.updateOne({ _id: 'user' }, { seq: maxUser?.seqId || 0 }, { upsert: true });
  // ... her counter için

  console.log('OK');
  process.exit(0);
})();
```

### Çalıştırma
```bash
# 1) Snapshot
cp sqlite.db sqlite.pre-mongoose.db

# 2) Mongo başlat
docker compose up -d mongo mongo-init

# 3) Dry run
node scripts/migrate-sqlite-to-mongo.js --dry

# 4) Gerçek migration
node scripts/migrate-sqlite-to-mongo.js

# 5) Doğrulama
node scripts/verify-migration.js
```

---

## 9. ID Stratejisi (KRİTİK)

| Karar | Açıklama |
|-------|----------|
| **API'de `id`** | `seqId` (Number) döner — mevcut mobil/web kırılmaz |
| **DB'de `_id`** | Mongoose ObjectId — iç kullanım, populate, ref |
| **Model `toJSON`** | `id: seqId` döner; `_id`, `__v`, `password`, `seqId` gizlenir |
| **Repository imzaları** | `getById(id)` parametresi sayı; içeride `findOne({ seqId: id })` |
| **Yeni kayıt** | `pre('save')` hook ile counter'dan `nextSeq()` |
| **Migration** | `seqId = sqliteId` — eski FK'lar geçerli kalır |

> **Alternatif (B)**: Tüm ID'leri ObjectId string'e geçir. Daha "Mongo native" ama mobil kontrat kırılır → bu plan reddetti.

---

## 10. Transaction Stratejisi

- MongoDB transaction'ları **replica set zorunlu** (`rs.initiate`).
- `mongoose.startSession()` + `session.withTransaction(async () => {...})` pattern'i her wallet/booking iş kuralı için.
- **Idempotency**: aynı request iki kez gelirse (network retry) bakiye iki kez düşmesin → işlem id'si veya optimistic update şart:
  ```js
  // Yetersiz bakiyede 0 doc match → atomik kontrol
  const r = await User.updateOne(
    { _id: userId, balance: { $gte: price }},
    { $inc: { balance: -price }},
    { session }
  );
  if (r.modifiedCount === 0) throw AppError.badRequest('Yetersiz bakiye veya çift istek.');
  ```

---

## 11. Risk Matrisi

| Risk | Olasılık | Etki | Önlem |
|------|----------|------|-------|
| Mobil ID dönüşümünü kırar | Orta | Yüksek | `toJSON` ile `seqId → id` katmanı; integration test |
| Replica set init başarısız (Docker) | Orta | Yüksek | `mongo-init` servisi healthcheck sonrası `rs.initiate` |
| Transaction olmadan wallet bozulur | Düşük | Çok yüksek | RS + `withTransaction` zorunlu; concurrency testi |
| Migration veri kaybı | Düşük | Çok yüksek | Snapshot + dry-run + verify script |
| `populate` performans regresyonu | Orta | Orta | Sıcak path'lerde index kontrolü; gerekirse `aggregate` |
| TTL index 60s gecikmeli | Düşük | Düşük | App kodu `expiresAt` kontrolü yapsın (TTL belt-and-suspenders) |
| Mongo dump backup'ı yok | Yüksek | Yüksek | `mongodump` cron ekle (Faz 3.7'de) |
| `mongoose` async — controller imzaları | Düşük | Düşük | Repo'lar zaten async |
| Mongo'nun Docker volume'ü corrupt | Düşük | Yüksek | `mongo_data` volume'ünü named volume olarak tut; düzenli backup |

---

## 12. Test Stratejisi

| Aşama | Test |
|-------|------|
| Faz 0 sonrası | Mongo bağlantı + transaction smoke testi |
| Migration sonrası | `tests/migration-verify.test.js` — sayı eşitlikleri (her koleksiyon) |
| Her domain PR'ı | Repository unit test (CRUD + edge case) |
| Booking/Wallet | **Concurrency testi** (Promise.all ile çoklu paralel istek) |
| Cleanup öncesi | Integration: register → login → booking → pay → rating happy-path |

### Test ortamı
- `tests/setup.js` — `MONGO_URI=mongodb://localhost:27017/nexride_test?...`
- Her test öncesi koleksiyonları temizle (`mongoose.connection.db.dropDatabase()`)
- Veya `mongodb-memory-server` kullan (replica set destekli sürüm gerekir — `MongoMemoryReplSet`)

---

## 13. Geri Dönüş (Rollback)

1. Her domain PR ayrı → revert kolay.
2. `sqlite.pre-mongoose.db` snapshot her geçişten önce alınır.
3. `user-db.js` Faz 3.7'ye kadar **silinmez** — fallback olarak durur.
4. Sorun çıkarsa: PR revert + `cp sqlite.pre-mongoose.db sqlite.db` + Mongo container stop.
5. **Production rollback ek plan**: Mongo'da yapılan yazımlar SQLite'a geri akmaz → cutover anı net olmalı, çift yazma yapılmaz, downtime planlanır (5-10 dk).

---

## 14. Yol Haritası

| Hafta | İş | Çıktı |
|-------|----|-------|
| 1 | Faz 0 + Faz 1 + Faz 2 | Docker RS, modeller, migration script, snapshot, baseline test |
| 1 | Faz 3.1 + 3.2 | Notification + VerificationCode geçti |
| 2 | Faz 3.3 + 3.4 | User + Driver geçti (geo dahil) |
| 2 | Faz 3.5 | Booking + Rating geçti, transaction testleri |
| 3 | Faz 3.6 | Wallet geçti, concurrency testleri |
| 3 | Faz 3.7 | `user-db.js` silindi, `better-sqlite3` kaldırıldı, doküman + backup script |

---

## 15. Açık Sorular

- [ ] **(A) `seqId` katmanı vs (B) string ObjectId** — onay bekleniyor (plan A öneriyor).
- [ ] Mobil entegrasyon test paketi var mı? Yoksa cutover öncesi minimum smoke yazılmalı.
- [ ] Production'da Mongo nerede host'lanacak? (Atlas / self-hosted EC2 / Docker?). Atlas önerisi: backup + replica set hazır.
- [ ] `getNearbyDrivers` için 2dsphere index'e geçiş — Faz 3.4 içinde mi, sonra mı?
- [ ] `mongodb-memory-server` test'lerde mi, yoksa gerçek Mongo container mı? (Memory daha hızlı; RS destekli sürüm gerekiyor.)
- [ ] `bcryptjs` Mongo'da User.password için kalmaya devam (değişiklik yok).

---

## 16. Kabul Kriterleri (Definition of Done)

- [x] `user-db.js` ve `sqlite.db` repodan silindi.
- [x] `package.json`'da `better-sqlite3`, `prisma`, `@prisma/client` yok; `mongoose` var.
- [x] `docker compose up` ile MongoDB RS otomatik başlıyor; `app` Mongo bağlanıyor.
- [x] Tüm controller'lar Mongoose destekli repository'leri kullanıyor.
- [x] `npm test` ≥ 30 test geçiyor; coverage repository katmanı için ≥ %70.
- [x] Migration script idempotent; verify script "0 fark" diyor.
- [x] Mobil/web client değişiklik yapmadan çalışıyor (`id` Number kalıyor).
- [x] `mongodump` cron veya en azından manuel backup talimatı `README` içinde.
- [x] `IYILESTIRME-PLANI.md`'de Faz 3 R8 (user-db.js parçalama) "completed" işaretli.

---

## 17. Yapılacak İlk Hamleler (Onayınız sonrası)

- [x] 1. `npm uninstall prisma @prisma/client && npm install mongoose`
- [x] 2. `docker-compose.yml` → MongoDB + RS init servisleri (Bölüm 5)
- [x] 3. `src/config/env.js` → `MONGO_URI` zorunlu
- [x] 4. `.env.example` → `MONGO_URI` satırı
- [x] 5. `src/lib/mongoose.js` + `server.js`'e `connect()` çağrısı
- [x] 6. `src/models/` altında 8 model + counter
- [x] 7. `cp sqlite.db sqlite.pre-mongoose.db`
- [x] 8. `scripts/migrate-sqlite-to-mongo.js` taslağı
- [x] 9. `tests/mongo-connection.test.js` smoke testi

> Komut: "Faz 0'dan başla" — bu sıralamayla devam edilir.
