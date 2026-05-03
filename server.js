// Env doğrulamasını ilk satırda yap — eksik secret varsa açılmasın.
const env = require('./src/config/env');
const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const logger = require('./src/utils/logger');

const app = express();
const PORT = env.PORT;

// Trust Proxy: Ngrok veya benzeri proxy arkasındayken IP adreslerini doğru almak için
app.set('trust proxy', 1);

// App-wide logger access
app.locals.logger = logger;

// Beklenmedik hatalar
process.on('unhandledRejection', (reason) => logger.error('unhandledRejection', { reason }));
process.on('uncaughtException', (err) => logger.error('uncaughtException', { err: err.message, stack: err.stack }));

// CORS — whitelist (env.ALLOWED_ORIGINS boşsa same-origin/mobil için açık)
app.use(cors({
    origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (env.ALLOWED_ORIGINS.length === 0) return cb(null, true);
        if (env.ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
        return cb(new Error(`CORS engellendi: ${origin}`));
    },
    credentials: true,
}));

// Helmet — CSP frontend (Leaflet, Lucide, Google Fonts, Socket.io) için ayarlı
app.use(helmet({
    contentSecurityPolicy: {
        useDefaults: true,
        directives: {
            "default-src": ["'self'"],
            "script-src": [
                "'self'",
                "'unsafe-inline'", // inline <script> bloklarımız var
                "https://unpkg.com",
                "https://cdn.jsdelivr.net",
            ],
            "script-src-attr": ["'unsafe-inline'"], // Butonlardaki onclick olaylarına izin ver
            "style-src": [
                "'self'",
                "'unsafe-inline'",
                "https://fonts.googleapis.com",
                "https://unpkg.com",
            ],
            "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
            "img-src": ["'self'", "data:", "https:", "blob:"],
            "connect-src": ["'self'", "ws:", "wss:", "https:"],
            "worker-src": ["'self'", "blob:"],
        },
    },
    crossOriginEmbedderPolicy: false,
}));

// Morgan → Winston (request access logları)
app.use(morgan(env.isProd ? 'combined' : 'dev', {
    stream: { write: (msg) => logger.info(msg.trim()) },
}));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// Global rate limit — /api altı için
const apiLimiter = rateLimit({
    windowMs: 60 * 1000, // 1 dk
    max: 1000, // Artırıldı
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Çok fazla istek. Lütfen biraz sonra tekrar deneyin.' },
});
app.use('/api', apiLimiter);

// Auth endpoint'leri için sıkı limit
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 dk
    max: 100, // Artırıldı (10 -> 100)
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Çok fazla giriş denemesi. Lütfen sonra tekrar deneyin.' },
});
app.use(['/api/login', '/api/register'], authLimiter);

// Statik dosyalar
app.use(express.static(path.join(__dirname, 'public')));

// MODÜLER ROUTE'LAR
const authRoutes = require('./src/routes/auth.routes');
const bookingRoutes = require('./src/routes/booking.routes');
const driverRoutes = require('./src/routes/driver.routes');
const walletRoutes = require('./src/routes/wallet.routes');
const adminRoutes = require('./src/routes/admin.routes');
const mapsRoutes = require('./src/routes/maps.routes');
const notificationRoutes = require('./src/routes/notification.routes');
const stationRoutes = require('./src/routes/station.routes');
const { errorHandler, notFoundHandler } = require('./src/middleware/error.middleware');
const { initSocket } = require('./src/services/socket.service');

// Root API montajı
app.use('/api', authRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/drivers', driverRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/maps', mapsRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/stations', stationRoutes);

// Geriye dönük uyumluluk için ana dizindeki /api/send-email (eğer gerekirse)
app.post('/api/send-email', (req, res) => res.redirect(307, '/api/wallet/send-email'));

// Error Handling (Route'lardan sonra gelmeli)
app.use(notFoundHandler);
app.use(errorHandler);

// HTTP Server & Socket.io başlatma
const http = require('http');
const server = http.createServer(app);
const io = initSocket(server);
const mongo = require('./src/lib/mongoose');

// App genelinde io erişimi
app.set('io', io);

// Sunucuyu başlat — MongoDB bağlantısı önce
if (require.main === module) {
    (async () => {
        try {
            await mongo.connect();
            server.listen(PORT, '0.0.0.0', () => {
                logger.info(`🚀 Sunucu Hazır: http://localhost:${PORT}`);
                logger.info(`📂 Mod: ${env.NODE_ENV}`);
            });
        } catch (err) {
            logger.error('MongoDB bağlantı hatası — sunucu başlatılamadı', { error: err.message });
            process.exit(1);
        }
    })();
}

module.exports = app;
