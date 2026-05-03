const socketIO = require('socket.io');
const jwt = require('jsonwebtoken');
const DriverRepository = require('../repositories/driver.repository');
const NotificationRepository = require('../repositories/notification.repository');
const mapsService = require('./maps.service');
const env = require('../config/env');
const logger = require('../utils/logger');

/**
 * CORS origin doğrulayıcı: ALLOWED_ORIGINS boşsa same-origin (no-origin)
 * isteklerine izin verir; doluysa whitelist'e bakar.
 */
function corsOriginCheck(origin, callback) {
    if (!origin) return callback(null, true); // same-origin, mobil native, vb.
    if (env.ALLOWED_ORIGINS.length === 0) return callback(null, true);
    if (env.ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new Error(`CORS engellendi: ${origin}`));
}

/**
 * Lat/Lng tipini ve aralığını doğrula.
 */
function isValidCoord(lat, lng) {
    return (
        typeof lat === 'number' && typeof lng === 'number' &&
        Number.isFinite(lat) && Number.isFinite(lng) &&
        lat >= -90 && lat <= 90 &&
        lng >= -180 && lng <= 180
    );
}

/**
 * Socket.io hizmetini başlatır ve olay dinleyicilerini kurar.
 */
function initSocket(server) {
    const io = socketIO(server, {
        cors: {
            origin: corsOriginCheck,
            methods: ['GET', 'POST'],
            credentials: true,
        },
    });

    // --- JWT Handshake Auth ---
    io.use((socket, next) => {
        const token =
            socket.handshake.auth?.token ||
            socket.handshake.headers?.authorization?.split(' ')[1];

        if (!token) return next(new Error('unauthorized: token yok'));

        try {
            const decoded = jwt.verify(token, env.JWT_SECRET);
            socket.user = {
                id: decoded.id,
                email: decoded.email,
                role: decoded.role,
            };
            return next();
        } catch (err) {
            return next(new Error('unauthorized: token geçersiz'));
        }
    });

    logger.info('📡 WebSocket Sunucusu Hazır');

    io.on('connection', (socket) => {
        const { id: userId, role } = socket.user;
        logger.debug(`🔌 Socket bağlandı socket=${socket.id} user=${userId} role=${role}`);

        // Otomatik room join — client'ın userId göndermesine ihtiyaç kalmadı.
        socket.join(`user-${userId}`);
        if (role === 'driver') {
            socket.join('drivers-room');
            io.emit('driver:connected', { driverId: userId });
        }

        // Geriye dönük uyumluluk: client hâlâ 'join' atıyor olabilir; payload'ı yok say.
        socket.on('join', () => {
            // no-op: auth'tan gelen kimlik kullanılıyor
        });

        // Sürücü konum güncellemesi
        socket.on('driver:location-update', async (data = {}) => {
            if (role !== 'driver') return; // yetkisiz
            const lat = Number(data.lat);
            const lng = Number(data.lng);
            if (!isValidCoord(lat, lng)) return;

            try {
                const snapped = await mapsService.snapToRoad(lat, lng);
                io.emit('driver:moved', { driverId: userId, lat: snapped.lat, lng: snapped.lng });
                await DriverRepository.updateLocation(userId, snapped.lat, snapped.lng);
            } catch (error) {
                io.emit('driver:moved', { driverId: userId, lat, lng });
            }
        });

        // Kullanıcı konum güncellemesi
        socket.on('user:location-update', (data = {}) => {
            const lat = Number(data.lat);
            const lng = Number(data.lng);
            if (!isValidCoord(lat, lng)) return;
            io.emit('user:moved', { userId, lat, lng });
        });

        // Bildirim gönderme — yalnız admin başkasına yollayabilir
        socket.on('send-notification', async (data = {}) => {
            const targetUserId = role === 'admin' ? data.userId : userId;
            const message = typeof data.message === 'string' ? data.message.slice(0, 500) : '';
            if (!targetUserId || !message) return;

            await NotificationRepository.create(targetUserId, message);
            io.to(`user-${targetUserId}`).emit('notification:new', { message });
        });

        // Rezervasyon talebi
        socket.on('booking:request', (bookingData = {}) => {
            if (role === 'driver') return; // sürücü rezervasyon oluşturamaz
            // Client'tan gelen ham veriye güvenmek yerine yalnızca id ve temel alanları geçir.
            const safe = {
                id: bookingData.id,
                pickup: bookingData.pickup,
                dropoff: bookingData.dropoff,
                passengerId: userId,
            };
            logger.info('🔔 Rezervasyon talebi', { bookingId: safe.id, passengerId: userId });
            io.to('drivers-room').emit('booking:new-request', safe);
        });

        socket.on('disconnect', () => {
            if (role === 'driver') {
                io.emit('driver:disconnected', { driverId: userId });
            }
            logger.debug(`❌ Socket koptu: ${socket.id}`);
        });
    });

    return io;
}

module.exports = { initSocket };
