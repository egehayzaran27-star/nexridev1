# 🚕 NexRide — Sürüş Başlatma Akışı: Analiz & Eksiklik Raporu

## Akış Diyagramı (Mevcut Durum)

```mermaid
sequenceDiagram
    participant P as Yolcu (Mobile)
    participant API as BookingController
    participant BS as BookingService
    participant BR as BookingRepository
    participant DS as DispatchService
    participant DR as DriverRepository
    participant DB as MongoDB
    participant WS as Socket.io
    participant D as Sürücü (Mobile)

    P->>API: POST /bookings {userId, destination, price}
    API->>BS: createBookingRequest()
    BS->>BR: create() → DB'ye Booking yaz
    BS->>DR: findNearby(lat, lng, 5)
    DR->>DB: $near 2dsphere sorgu

    alt Yakın sürücü var
        BS->>DS: createOffer(bookingId, candidates, io)
        DS->>DB: dispatch.candidates = [...], currentIndex = 0
        DS->>WS: booking:offer → driver-{seqId} room
        WS->>D: 🔔 Alert: "YENİ ÇAĞRI!"
        
        alt Sürücü KABUL
            D->>API: PATCH /bookings/:id/status {status: "Yolda"}
            API->>BS: updateBookingStatus()
            BS->>BR: updateStatus() → Transaction(Booking+Driver)
            BS->>DS: acceptOffer() → timer temizle, kilit serbest
            BS->>WS: booking:status-updated → user-{seqId}
            WS->>P: ✅ "Sürücü kabul etti"
        end

        alt Sürücü REDDET
            D->>WS: booking:decline {bookingId}
            WS->>DS: declineOffer()
            DS->>DS: _advance() → currentIndex++
            DS->>DS: _offerCurrent() → sıradaki sürücüye teklif
        end

        alt TIMEOUT (30sn)
            DS->>DS: _advance() → otomatik sıradakine geç
        end
    end

    alt Yakın sürücü YOK
        BS->>WS: booking:new-request → drivers-room (broadcast)
        Note over WS,D: Eski model - broadcast, sıralı teklif yok
    end
```

---

## 📊 Graphify Sorgu Sonuçları

### `graphify path "createOffer()" "BookingRepository"` → **YOL BULUNAMADI** ❌

Bu, graph'ta `dispatch.service.js` ile `booking.repository.js` arasında **doğrudan edge olmadığını** gösteriyor. İkisi de `Booking` model'ini doğrudan import eder ama birbirinden haberdar değil — dolaylı bağlantı bile tespit edilemedi.

### God Nodes (En çok bağlantılı)
| Node | Edge Sayısı | Yorum |
|------|------------|-------|
| `DriverRepository` | 15 | Sağlıklı hub |
| `UserRepository` | 14 | OK |
| `DriverController` | 12 | OK |
| `BookingRepository` | 11 | OK ama dispatch ile kopuk |
| `getStore()` | 10 | Community köprüsü |

### Isolated Nodes (Bağlantısız)
- `WalletController`, `BookingController`, `AuthController` — graph'ta **≤1 bağlantılı** olarak işaretlenmiş.

---

## 🚨 Tespit Edilen Eksiklikler

### 1. ❌ `destination` Koordinat Parsing Hatası (KRİTİK)
**Dosya:** [booking.service.js:20](file:///Users/macbook/nextride/src/services/booking.service.js#L20)

```javascript
const coords = bookingData.destination.split(',').map(c => parseFloat(c.trim()));
```

**Sorun:** Mobile'dan `destination` olarak `"39.9208, 32.8541"` gibi koordinat string gelir. Ama kullanıcı haritada adres isimleri veya daha karmaşık stringler yazdığında (`"Kızılay, Ankara"`) parse başarısız olur → `NaN` → `findNearby()` çağrılamaz → sürücü bulunamaz.

**Etki:** Dispatch sistemi tamamen devre dışı kalır, tüm yolcuya `booking:no-drivers` döner.

---

### 2. ❌ `acceptOffer` Status Tutarsızlığı (KRİTİK)
**Dosyalar:** 
- [booking.service.js:54](file:///Users/macbook/nextride/src/services/booking.service.js#L54)
- [DriverHomeScreen.js:118](file:///Users/macbook/nextride/mobile/src/screens/DriverHomeScreen.js#L118)

**Sorun:** Sürücü mobilde teklifi kabul edince `updateStatus(data.id, 'Yolda')` çağrılıyor. Service katmanında `status === 'Yolda' || status === 'Onaylandı'` kontrolü dispatch'i kapatır. **Ama** `booking.repository.js` L95'te `isAcceptTransition` guard'ı `Onaylandı` ve `Yolda` için ayrı ayrı tetiklenir.

**Problem:** Sürücü `'Yolda'` ile kabul ederse, durum doğrudan `Bekliyor → Yolda` geçişi olur. Ama mantıksal olarak `Bekliyor → Onaylandı → Yolda → Tamamlandı` akışı olmalı. Tek adımda `Yolda`'ya geçmek `Onaylandı` adımını tamamen bypass eder.

---

### 3. ❌ Mobile `selectedDriverId` Dispatch ile Uyumsuz (KRİTİK)
**Dosya:** [HomeScreen.js:386](file:///Users/macbook/nextride/mobile/src/screens/HomeScreen.js#L386)

```javascript
disabled={!destCoords || !selectedDriverId}
```

**Sorun:** Yolcu **mutlaka bir sürücü seçmek zorunda** bırakılıyor (`selectedDriverId`). Ama dispatch v2 sistemi zaten yakın sürücüleri **otomatik** buluyor ve sırayla teklif gönderiyor. Bu iki yaklaşım çelişiyor:

- Mobile: "Sürücü seçmeden buton basılmaz"
- Backend: "Sürücüyü ben bulup teklif ederim"

Bu yüzden `POST /bookings`'e `driverId: selectedDriverId` gönderiliyor → Booking `driver` alanı set ediliyor → dispatch bunu yok sayıp kendisi aday buluyor. **Karmakarışık bir durum.**

---

### 4. ⚠️ `pickupLocation` Gönderilmiyor (ORTA)
**Dosya:** [HomeScreen.js:118-124](file:///Users/macbook/nextride/mobile/src/screens/HomeScreen.js#L118-L124)

```javascript
const res = await apiClient.post('/bookings', {
    userId: user.id, 
    driverId: selectedDriverId, 
    destination,    // ✅ var
    price, 
    bookingDate: new Date().toISOString()
    // ❌ pickupLocation yok!
});
```

**Sorun:** Yolcunun konumu (`location`) alınıyor ama `pickupLocation` olarak gönderilmiyor. Sürücü teklif aldığında `pickupLocation: null` görür — nereye gideceğini bilmez.

---

### 5. ⚠️ `isOnline` Toggle Backend'e Yansımıyor (ORTA)
**Dosya:** [DriverHomeScreen.js:219](file:///Users/macbook/nextride/mobile/src/screens/DriverHomeScreen.js#L219)

```javascript
<Switch value={isOnline} onValueChange={setIsOnline} />
```

**Sorun:** Sürücü offline olduğunda:
- Konum güncellemesi durduruluyor (✅ doğru)
- **Ama** `DriverRepository.updateStatus()` çağrılmıyor! Sürücü DB'de hâlâ `isAvailable: true` kalır → dispatch onu aday olarak seçer → teklif gönderir → cevap gelmez → 30sn timeout → diğer adaylara geçer.

**Etki:** Offline sürücüler gereksiz timeout'a neden olur, yolcu bekleme süresi uzar.

---

### 6. ⚠️ Simülasyon Mantık Hatası (ORTA)
**Dosya:** [DriverHomeScreen.js:182-193](file:///Users/macbook/nextride/mobile/src/screens/DriverHomeScreen.js#L182-L193)

```javascript
const updateStatus = async (bookingId, newStatus) => {
    await apiClient.patch(`/bookings/${bookingId}/status`, { status: newStatus });
    if (newStatus === 'Onaylandı') {
       startSimulation(...); // Simülasyon 'Onaylandı' ile başlıyor
    }
};
```

**Ama** dispatch teklif kabul akışında sürücü `'Yolda'` gönderiyor (L118). `'Onaylandı'` gönderilmiyor → simülasyon hiç başlamıyor. **Dead code.**

---

### 7. ⚠️ Socket Reconnect Sorunu (DÜŞÜK)
**Dosya:** [HomeScreen.js:142-143](file:///Users/macbook/nextride/mobile/src/screens/HomeScreen.js#L142-L143)

```javascript
if (socketRef.current) socketRef.current.disconnect();
socketRef.current = io(SOCKET_URL, { auth: { token } });
```

**Sorun:** Her yeni booking isteğinde eski socket kapatılıp yeni açılıyor. `booking:no-drivers` veya `booking:status-updated` dinleyicileri yeni socket'a bağlanıyor, ama eski booking'ten kalan event'ler kaybolabilir.

---

## 📋 Düzeltme Planı

| # | Eksiklik | Öncelik | Çözüm | Dosya(lar) |
|---|----------|---------|-------|------------|
| 1 | Destination parsing | 🔴 Kritik | `pickupLocation` koordinatlarını `findNearby`'a geçir; destination'ı parse etme | `booking.service.js` |
| 2 | Status tutarsızlığı | 🔴 Kritik | Akışı `Bekliyor→Onaylandı→Yolda→Tamamlandı` olarak standardize et | `booking.service.js`, `DriverHomeScreen.js` |
| 3 | selectedDriverId vs dispatch | 🔴 Kritik | Mobile'dan `driverId` kaldır; dispatch'in otomatik eşleşmesine güven | `HomeScreen.js`, `booking.service.js` |
| 4 | pickupLocation eksik | 🟡 Orta | `location` koordinatlarını `pickupLocation` olarak gönder | `HomeScreen.js` |
| 5 | isOnline → DB sync | 🟡 Orta | Toggle'da `apiClient.patch('/drivers/status', {isAvailable})` çağır | `DriverHomeScreen.js` |
| 6 | Simülasyon dead code | 🟡 Orta | Status akışıyla senkronize et (düzeltme #2 ile birlikte) | `DriverHomeScreen.js` |
| 7 | Socket reconnect | 🟢 Düşük | Tek socket instance kullan, event listener'ları booking bazlı filtrele | `HomeScreen.js` |

### Önerilen Ek İyileştirmeler

| # | İyileştirme | Açıklama |
|---|-------------|----------|
| A | **Yolcu iptal butonu** | `bookingStatus === 'searching'` durumunda iptal butonu yok |
| B | **Dispatch timeout feedback** | Yolcuya "X. sürücüye teklif gönderildi" bilgisi eksik |
| C | **Sürücü teklif timer UI** | Alert yerine countdown'lu modal kullanılmalı |
| D | **OSRM rota çizgisi** | Haritada sürücü→yolcu arası polyline çizilmiyor |
| E | **Booking geçmişi sürücü bazlı** | `getByUserId` sadece yolcu bazlı; sürücü kendi geçmişini göremiyor |

---

> [!IMPORTANT]
> **Kodlamaya başlamadan önce onayınızı bekliyorum.**  
> Yukarıdaki 7 eksiklik + 5 iyileştirmeden hangilerini düzeltmemi istiyorsunuz?  
> Hepsini mi, yoksa sadece 🔴 kritikleri mi önceliklendiriyoruz?
