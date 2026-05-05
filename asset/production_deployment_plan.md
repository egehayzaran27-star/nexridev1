# NexRide — Production Deployment & Maintenance Plan

Bu döküman, NexRide sisteminin yerel geliştirme ortamından (Ngrok) gerçek sunucu ortamına (Production) taşınması için gereken adımları ve mimariyi tanımlar.

## 🏗️ Hedef Mimari

- **Cloud Provider:** DigitalOcean Droplet veya AWS EC2 (Ubuntu 22.04 LTS)
- **Database:** MongoDB Atlas (Managed Service) — Veri güvenliği ve yedekleme için.
- **Process Manager:** PM2 (Backend için)
- **Web Server:** Nginx (Reverse Proxy + SSL)
- **SSL:** Let's Encrypt (Certbot)

---

## 📅 Faz 1: Hazırlık (Environment)

### 1. Secrets & Env Yönetimi
`.env` dosyasındaki tüm değişkenler production değerleriyle güncellenmelidir.
- `MONGODB_URI`: Atlas bağlantı string'i.
- `JWT_SECRET`: Çok güçlü bir random string.
- `EMAIL_USER/PASS`: Gerçek bir SMTP (SendGrid, Mailgun) hesabı.
- `ALLOWED_ORIGINS`: Gerçek web URL'iniz.

### 2. Dockerizasyon (Opsiyonel ama Önerilir)
Sistemi Docker ile paketlemek, "benim makinemde çalışıyordu" sorununu çözer.
- `backend/Dockerfile`: Express.js için.
- `docker-compose.yml`: Redis + API + Nginx üçlüsü için.

---

## 🚀 Faz 2: Dağıtım (Deployment)

### 1. Backend Kurulumu
```bash
# PM2 ile uygulamayı ayağa kaldır
pm2 start server.js --name "nexride-api"
pm2 save
pm2 startup
```

### 2. Nginx & SSL Konfigürasyonu
Nginx, 3001 portundaki API'yi dış dünyaya 443 (HTTPS) üzerinden açacaktır.
```nginx
server {
    server_name api.nexride.com;
    location / {
        proxy_pass http://localhost:3001;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_http_version 1.1;
    }
}
```

---

## 📱 Faz 3: Mobil Uygulama (Release)

### 1. Build Hazırlığı
- `mobile/src/store/useStore.js` içindeki `BASE_URL` ve `SOCKET_URL`, production domain'ine (`https://api.nexride.com`) güncellenmelidir.
- **EAS Build:** Expo Application Services kullanarak Android (AAB) ve iOS (IPA) paketleri oluşturulmalıdır.
  ```bash
  eas build --platform all
  ```

### 2. App Store / Play Store
- Uygulama mağazalarına yükleme için gizlilik politikası ve mağaza görselleri hazırlanmalıdır.

---

## 🛡️ Faz 4: Bakım & İzleme (Maintenance)

### 1. Logging (Winston)
Loglar `/var/log/nexride/` dizinine günlük olarak yazılmalı ve `logrotate` ile yönetilmelidir.

### 2. Health Checks
- UptimeRobot veya benzeri bir servisle API'nin `GET /api/health` (oluşturulacak) endpoint'i takip edilmelidir.

### 3. CI/CD Pipeline
- GitHub Actions ile her `main` branch push'unda otomatik olarak sunucuya deploy edilme akışı kurulmalıdır.

---

## 🛠️ Hemen Yapılması Gerekenler (TODO)
- [ ] MongoDB Atlas hesabı oluştur ve URI'yi al.
- [ ] Bir alan adı (domain) satın al.
- [ ] `src/utils/logger.js` production loglama seviyesine (info) çek.
- [ ] SSL sertifikası için `certbot` kurulumunu planla.
