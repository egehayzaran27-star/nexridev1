const socketIO = require('socket.io');
const jwt = require('jsonwebtoken');
const DriverRepository = require('../repositories/driver.repository');
const NotificationRepository = require('../repositories/notification.repository');
const BookingService = require('./booking.service');
const mapsService = require('./maps.service');
const socketRouting = require('./socketRouting');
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
        } catch (_err) {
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
            // Per-driver room — targeted dispatch (Aşama 2.5) için.
            socket.join(`driver-${userId}`);
            // Sürücü bağlandı bilgisi yalnız drivers-room ve admin-room için
            // (eskiden io.emit ile herkese gidiyordu — gereksiz/sızıntı).
            io.to('drivers-room').emit('driver:connected', { driverId: userId });
        }
        if (role === 'admin') {
            socket.join('admin-room');
        }

        // Geriye dönük uyumluluk: client hâlâ 'join' atıyor olabilir; payload'ı yok say.
        socket.on('join', () => {
            // no-op: auth'tan gelen kimlik kullanılıyor
        });

        // Sürücü konum güncellemesi — yalnızca eşleşmiş yolcuya yayılır.
        // DB güncellemesi her durumda yapılır (haritada boş taksi araması REST üzerinden).
        socket.on('driver:location-update', async (data = {}) => {
            if (role !== 'driver') return; // yetkisiz
            const lat = Number(data.lat);
            const lng = Number(data.lng);
            if (!isValidCoord(lat, lng)) return;

            let finalLat = lat;
            let finalLng = lng;
            try {
                const snapped = await mapsService.snapToRoad(lat, lng);
                finalLat = snapped.lat;
                finalLng = snapped.lng;
                await DriverRepository.updateLocation(userId, finalLat, finalLng);
            } catch (_e) {
                // snap başarısız: ham koordinatla devam
            }

            try {
                const passengerId = await socketRouting.getPassengerForDriver(userId);
                if (passengerId) {
                    io.to(`user-${passengerId}`).emit('driver:moved', {
                        driverId: userId,
                        lat: finalLat,
                        lng: finalLng,
                    });
                }
            } catch (err) {
                logger.warn('socket: driver:moved peer lookup hatası', { err: err.message, driverId: userId });
            }
        });

        // Yolcu konum güncellemesi — yalnızca eşleşmiş sürücüye yayılır.
        socket.on('user:location-update', async (data = {}) => {
            const lat = Number(data.lat);
            const lng = Number(data.lng);
            if (!isValidCoord(lat, lng)) return;

            try {
                const driverId = await socketRouting.getDriverForPassenger(userId);
                if (driverId) {
                    io.to(`user-${driverId}`).emit('user:moved', {
                        userId,
                        lat,
                        lng,
                    });
                }
            } catch (err) {
                logger.warn('socket: user:moved peer lookup hatası', { err: err.message, userId });
            }
        });

        // Bildirim gönderme — yalnız admin başkasına yollayabilir
        socket.on('send-notification', async (data = {}) => {
            const targetUserId = role === 'admin' ? data.userId : userId;
            const message = typeof data.message === 'string' ? data.message.slice(0, 500) : '';
            if (!targetUserId || !message) return;

            await NotificationRepository.create(targetUserId, message);
            io.to(`user-${targetUserId}`).emit('notification:new', { message });
        });

        // dispatch v2 — sürücü teklifi reddetti.
        socket.on('booking:decline', async (data = {}) => {
            if (role !== 'driver') return;
            const bookingId = data?.bookingId;
            if (bookingId == null) return;
            try {
                const r = await BookingService.declineOffer(bookingId, userId, io);
                logger.info('socket: booking:decline', {
                    bookingId,
                    driverId: userId,
                    ok: r.ok,
                    reason: r.reason,
                });
            } catch (err) {
                logger.warn('socket: booking:decline hata', { err: err.message, bookingId });
            }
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
                io.to('drivers-room').emit('driver:disconnected', { driverId: userId });
            }
            logger.debug(`❌ Socket koptu: ${socket.id}`);
        });
    });

    return io;
}

module.exports = { initSocket };
