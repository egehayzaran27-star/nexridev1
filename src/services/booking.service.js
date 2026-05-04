const BookingRepository = require('../repositories/booking.repository');
const DriverRepository = require('../repositories/driver.repository');
const DispatchService = require('./dispatch.service');
const env = require('../config/env');

/**
 * Rezervasyon ve sürücü eşleştirme mantığı.
 */
class BookingService {
    /**
     * Yeni bir rezervasyon talebi oluşturur ve uygun sürücüleri bulmaya çalışır.
     */
    static async createBookingRequest(bookingData, io) {
        const result = await BookingRepository.create(bookingData);
        if (!result.success) return result;

        const bookingId = result.id;
        const fullBookingData = { ...bookingData, id: bookingId, status: 'Bekliyor' };

        const coords = bookingData.destination.split(',').map(c => parseFloat(c.trim()));

        let nearbyDrivers = [];
        if (coords.length === 2 && !Number.isNaN(coords[0]) && !Number.isNaN(coords[1])) {
            nearbyDrivers = await DriverRepository.findNearby(
                coords[0],
                coords[1],
                env.DISPATCH_MAX_CANDIDATES
            );
        }

        // dispatch v2: sıralı teklif. Aday yoksa drivers-room fallback (canlı bağlı
        // ama konumu bilinmeyen sürücüler için bilgilendirme).
        if (nearbyDrivers.length > 0) {
            await DispatchService.createOffer(bookingId, nearbyDrivers, io);
        } else if (io) {
            io.to('drivers-room').emit('booking:new-request', fullBookingData);
        }

        return { success: true, id: bookingId, nearbyDriverCount: nearbyDrivers.length };
    }

    /**
     * Rezervasyon durumunu günceller ve ilgili taraflara haber verir.
     * options.acceptingDriverUserId — kabul eden sürücü (status=Yolda/Onaylandı için).
     */
    static async updateBookingStatus(bookingId, status, io, options = {}) {
        const result = await BookingRepository.updateStatus(bookingId, status, options);
        if (!result.success) {
            return { success: false, code: result.code, error: result.code };
        }
        const booking = await BookingRepository.getById(bookingId);

        // dispatch v2: kabul edildiğinde teklif zincirini sonlandır.
        if (status === 'Yolda' || status === 'Onaylandı') {
            await DispatchService.acceptOffer(bookingId, options.acceptingDriverUserId, io);
        }

        if (booking && io) {
            io.to(`user-${booking.userId}`).emit('booking:status-updated', {
                bookingId,
                status,
                message: status === 'Onaylandı' || status === 'Yolda'
                    ? 'Sürücü rezervasyonu onayladı'
                    : `Yolculuk durumu: ${status}`,
            });
        }
        return { success: true, idempotent: !!result.idempotent };
    }

    /**
     * Sürücü teklifi reddetti — dispatch zinciri sıradakine geçer.
     */
    static declineOffer(bookingId, decliningDriverSeqId, io = null) {
        return DispatchService.declineOffer(bookingId, decliningDriverSeqId, io);
    }
}

module.exports = BookingService;
