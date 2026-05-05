# 🔍 Graphify Senior Audit — Prompt Kataloğu

> **Amaç:** Bir senior full-stack programcının, NexRide gibi bir projeyi graphify ile uçtan uca denetlemek için kullanacağı komut ve prompt'lar.
> 
> **Kullanım:** Her fazı sırasıyla uygula. Bir fazın çıktısı, bir sonraki fazın girdisidir.
> 
> **Ön Koşul:** `graphify .` komutunu proje root'unda çalıştırmış ol.

---

## Faz 0 — Ortam Hazırlığı

```bash
# 1. Graph'ı oluştur veya güncelle
cd /Users/macbook/nextride
graphify .

# 2. Oluşan raporu oku — genel tabloyu anla
cat graphify-out/GRAPH_REPORT.md

# 3. Görsel haritayı tarayıcıda aç
open graphify-out/graph.html
```

> **Dikkat:** `git rev-parse HEAD` ile commit hash'ini karşılaştır.
> Graph eski kalmışsa `graphify update .` çalıştır.

---

## Faz 1 — Kuş Bakışı: Mimari Genel Görünüm

Bu aşamada sistemin büyük resmini anlıyorsun. Her node'un ne olduğunu, hangi community'de yaşadığını ve en kritik bağlantı noktalarını keşfediyorsun.

### 1.1 — God Node'lar (Tanrı Düğümleri)
```
/graphify query "En çok bağlantıya sahip 10 node nedir? God Node'ları listele."
```
**Ne arıyoruz:** Hangi dosyalar/fonksiyonlar sistemin omurgasını oluşturuyor? Birinin değişmesi tüm sistemi etkiler mi?

### 1.2 — İzole Node'lar (Yetim Bileşenler)
```
/graphify query "Bağlantısız veya ≤1 bağlantılı isolated node'lar hangileri?"
```
**Ne arıyoruz:** Hiçbir yere bağlanmamış controller, service veya model — ya kullanılmıyor (dead code) ya da graphify edge'i kaçırmış.

### 1.3 — Community Haritası
```
/graphify query "Tüm community'leri cohesion (uyum) skorlarıyla listele. Hangi community'ler düşük cohesion'a sahip?"
```
**Ne arıyoruz:** Cohesion < 0.15 olan community'ler muhtemelen yanlış gruplanmış veya God Object barındırıyor.

### 1.4 — Köprü Node'lar (Bridge/Betweenness)
```
/graphify query "Hangi node'lar birden fazla community'yi birbirine bağlıyor (high betweenness centrality)?"
```
**Ne arıyoruz:** Bu node'lar bozulursa birden fazla modül devre dışı kalır. Bunlar en iyi test edilen, en az değişen birimler olmalı.

---

## Faz 2 — Katmanlı Mimari Denetimi (Layered Architecture)

Bu aşamada Route → Controller → Service → Repository → Model zincirinin düzgün çalışıp çalışmadığını doğruluyorsun.

### 2.1 — Katman İhlalleri: Route → Repository Doğrudan Erişim
```
/graphify query "Hangi route dosyaları doğrudan repository veya model dosyalarını import ediyor? Controller ve Service katmanını atlayan dosyalar var mı?"
```
**Ne arıyoruz:** `booking.routes.js` → `BookingRepository` gibi, Service katmanını bypass eden iş mantığı sızıntıları.

### 2.2 — Controller → Repository Kısayolu
```
/graphify query "Hangi controller'lar doğrudan repository'ye bağımlı? Service katmanını atlayan controller var mı?"
```
**Ne arıyoruz:** Controller'ın Service'i es geçip doğrudan DB'ye erişmesi — katmanlı mimari ihlali.

### 2.3 — İki Yönlü (Circular) Bağımlılıklar
```
/graphify query "Döngüsel bağımlılık (circular dependency) oluşturan dosya çiftlerini bul."
```
**Ne arıyoruz:** `A require B` ve `B require A` durumu — Node.js'te module cache sayesinde çalışır gibi görünür ama runtime'da `undefined` hatalara yol açabilir.

### 2.4 — Service Katmanı Bütünlüğü
```
/graphify path "BookingController" "BookingRepository"
```
**Ne arıyoruz:** Controller ile Repository arasında Service katmanı var mı? Doğrudan mı gidiyor yoksa katmanlı mı?

---

## Faz 3 — Kritik Akış Denetimi (End-to-End Flow)

Gerçek kullanıcı senaryolarını (use-case) graph üzerinden takip ederek kırılma noktalarını tespit ediyorsun.

### 3.1 — Sürüş Başlatma Akışı
```
/graphify query "Bir yolcu sürüş başlattığında hangi dosyalar sırayla tetiklenir? POST /bookings → dispatch → socket → sürücü kabul → status güncelleme akışını göster."
```
**Ne arıyoruz:** Akışta kopan veya eksik halka var mı? Her zincir halkası graph'ta birbirine bağlı mı?

### 3.2 — Sürücü Onboarding Akışı
```
/graphify query "Sürücü başvuru akışı nasıl çalışır? submitApplication → belge yükleme → admin onay → rol değişimi zincirini göster."
```
**Ne arıyoruz:** Başvuru, belge yükleme, admin incelemesi ve onay arasında kopukluk veya eksik adım.

### 3.3 — Ödeme / Cüzdan Akışı
```
/graphify query "Cüzdan bakiye yükleme, ödeme ve sürücüye kazanç aktarımı hangi dosya zincirinden geçer?"
```
**Ne arıyoruz:** Para akışında transaction bütünlüğü (ACID), eksik rollback veya hata durumunda bakiye tutarsızlığı.

### 3.4 — Bildirim Akışı
```
/graphify query "Bir bildirim oluşturulduğunda hangi katmanlardan geçer? Hem REST hem Socket.io yolunu göster."
```
**Ne arıyoruz:** REST endpoint'inden gelen bildirim ile WebSocket üzerinden gelen bildirimin aynı repository'yi kullanıp kullanmadığı.

---

## Faz 4 — Bağımlılık Yolu Analizi (Path Analysis)

İki bileşen arasında bağlantı var mı? Varsa kaç adımda ulaşılıyor? Yoksa neden yok?

### 4.1 — Controller ↔ Repository Bağlantıları
```
/graphify path "DriverController" "BookingRepository"
/graphify path "AdminController" "DriverRepository"
/graphify path "BookingController" "DispatchService"
```
**Ne arıyoruz:** "YOL BULUNAMADI" sonucu alınan çiftler — bunlar mimari kopukluğu işaret eder.

### 4.2 — Dispatch ↔ Socket Entegrasyonu
```
/graphify path "createOffer()" "initSocket()"
/graphify path "DispatchService" "socketRouting"
```
**Ne arıyoruz:** Dispatch teklifleri gerçekten Socket.io üzerinden sürücüye ulaşıyor mu? Arada kayıp halka var mı?

### 4.3 — Model ↔ Repository Tutarlılığı
```
/graphify path "Booking" "BookingRepository"
/graphify path "Driver" "DriverRepository"
/graphify path "User" "UserRepository"
```
**Ne arıyoruz:** Her model için karşılık gelen bir repository var mı? `Transaction` veya `Notification` modelleri orphan mı?

---

## Faz 5 — Güvenlik & Yetkilendirme Denetimi

### 5.1 — Auth Middleware Kapsamı
```
/graphify query "authMiddleware kullanmayan route endpoint'leri var mı? Hangi route dosyaları auth kontrolü olmadan çalışıyor?"
```
**Ne arıyoruz:** Korumasız endpoint'ler — bilgi sızıntısı veya yetkisiz erişim riski.

### 5.2 — Admin Yetki Sınırları
```
/graphify query "Admin-only işlemler hangi dosyalarda? Admin role kontrolü yapılmayan ama admin'e özel olması gereken endpoint var mı?"
```
**Ne arıyoruz:** Sıradan kullanıcının admin işlemi yapabildiği açık kapılar.

### 5.3 — Input Validation Kapsamı
```
/graphify query "validate middleware kullanmayan POST ve PATCH route'ları var mı?"
```
**Ne arıyoruz:** Doğrulanmamış kullanıcı girdisi — injection veya invalid data riski.

---

## Faz 6 — Real-Time (Socket.io) Denetimi

### 6.1 — Socket Event Haritası
```
/graphify query "Socket.io'da emit edilen tüm event isimlerini ve bunları dinleyen dosyaları listele."
```
**Ne arıyoruz:** Emit edilen ama hiçbir yerde dinlenmeyen event'ler (dead emit), veya dinlenen ama hiçbir yerden emit edilmeyen event'ler (orphan listener).

### 6.2 — Room Yönetimi
```
/graphify query "Socket.io room'larını (drivers-room, driver-{id}, user-{id}, admin-room) kim oluşturuyor, kim kullanıyor?"
```
**Ne arıyoruz:** Yanlış room'a emit edilen event'ler — bilgi sızıntısı veya bildirimin yanlış kişiye gitmesi.

### 6.3 — Broadcast vs Targeted Emit
```
/graphify query "io.emit() (broadcast) kullanan yerler var mı? Bunlar io.to(room).emit() ile değiştirilmeli mi?"
```
**Ne arıyoruz:** Tüm kullanıcılara gereksiz bilgi gönderen broadcast'ler — performans ve gizlilik sorunu.

---

## Faz 7 — Test Kapsamı & Kalite Denetimi

### 7.1 — Test Edilen vs Edilmeyen Modüller
```
/graphify query "Test dosyalarının hangi source dosyalarını test ettiğini göster. Test edilmeyen kritik dosyalar hangileri?"
```
**Ne arıyoruz:** Hiç test yazılmamış controller, service veya repository — en büyük risk buralarda.

### 7.2 — Mock Doğruluğu
```
/graphify query "Test dosyalarındaki mock'lar gerçek implementasyonla tutarlı mı? makeIoMock gibi yapılar gerçek Socket.io davranışını ne kadar karşılıyor?"
```
**Ne arıyoruz:** Mock ile gerçek implementasyon arasındaki fark — false positive testler.

### 7.3 — Edge Case Kapsamı
```
/graphify query "Dispatch akışında timeout, race condition ve concurrent accept senaryoları test ediliyor mu?"
```
**Ne arıyoruz:** Sadece "happy path" test eden, hata senaryolarını atlayan test suite'leri.

---

## Faz 8 — Production Hazırlık Denetimi

### 8.1 — Environment Bağımlılıkları
```
/graphify query "env.js veya process.env kullanan tüm dosyaları listele. Hangi environment değişkenleri zorunlu, hangileri opsiyonel?"
```
**Ne arıyoruz:** Production'da eksik env değişkeni nedeniyle crash riski.

### 8.2 — Error Handling Kapsamı
```
/graphify query "try-catch bloğu olmayan async fonksiyonlar var mı? Unhandled promise rejection riski taşıyan dosyalar hangileri?"
```
**Ne arıyoruz:** Yakalanmamış hatanın tüm process'i çökertmesi (PM2 restart döngüsü).

### 8.3 — Memory Leak Riskleri
```
/graphify query "setInterval, setTimeout veya event listener oluşturup temizlemeyen (clearInterval, removeListener) dosyalar var mı?"
```
**Ne arıyoruz:** Uzun süre çalışan process'te bellek şişmesi — SSE endpoint, socket listener, cron-like job'lar.

### 8.4 — Performans Darboğazları
```
/graphify query "N+1 sorgu riski taşıyan döngü içinde DB çağrısı yapan fonksiyonlar var mı?"
```
**Ne arıyoruz:** `for` döngüsü içinde `await Model.findOne()` — performans katili.

---

## 🎯 Hızlı Referans — En Sık Kullanacağın 10 Prompt

| # | Komut | Ne Bulur |
|---|-------|----------|
| 1 | `/graphify query "God Node'ları listele"` | Sistemin omurgası |
| 2 | `/graphify query "İzole node'ları bul"` | Dead code / Kopuk bileşenler |
| 3 | `/graphify path "A" "B"` | İki bileşen arasındaki yol |
| 4 | `/graphify query "Circular dependency bul"` | Döngüsel bağımlılıklar |
| 5 | `/graphify query "Auth middleware kapsamı"` | Korumasız endpoint'ler |
| 6 | `/graphify query "Socket.io event haritası"` | Orphan emit/listener |
| 7 | `/graphify query "Test kapsamı analizi"` | Test edilmeyen dosyalar |
| 8 | `/graphify query "N+1 sorgu riski"` | Performans sorunları |
| 9 | `/graphify query "Memory leak riskleri"` | Bellek sızıntıları |
| 10 | `/graphify explain "ModuleName"` | Tek modülün derinlemesine analizi |

---

## 📋 Denetim Kontrol Listesi

Her fazı tamamladığında kutucuğu işaretle:

- [x] Faz 0 — Graph oluşturuldu, rapor okundu
- [x] Faz 1 — God Node, İzole Node, Community analizi yapıldı
- [x] Faz 2 — Katman ihlalleri tespit edildi
- [x] Faz 3 — Kritik akışlar uçtan uca doğrulandı
- [x] Faz 4 — Bağımlılık yolları kontrol edildi
- [x] Faz 5 — Güvenlik & yetkilendirme denetlendi
- [x] Faz 6 — Socket.io event/room yapısı doğrulandı
- [x] Faz 7 — Test kapsamı ve kalitesi değerlendirildi
- [x] Faz 8 — Production hazırlık kontrolleri tamamlandı

---

## 📜 Denetim Günlüğü (Audit Log)

| Tarih | Faz | Bulgular | Sonuç |
|-------|-----|----------|-------|
| 2026-05-05 | 2, 5, 8 | `AdminController` layering violation, eksik Joi validasyonları, manuel try-catch hataları. | ✅ FIXED |
| 2026-05-05 | 4, 7 | `DispatchService` yetkisiz erişim ve zombie timer açıkları. | ✅ FIXED |
| 2026-05-05 | 1 | `DriverController` route shadowing (404) sorunu. | ✅ FIXED |

---

> **Not:** Bu prompt kataloğu NexRide projesi için özelleştirilmiştir ama yapı, herhangi bir Node.js/Express/MongoDB projesine uyarlanabilir. Her yeni proje için Faz 0'dan başla ve kataloğu projenin tech stack'ine göre güncelle.
