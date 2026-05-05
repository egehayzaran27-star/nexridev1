const BookingService = require('../services/booking.service');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

class BookingController {
    create = asyncHandler(async (req, res) => {
        const io = req.app.get('io');
        const result = await BookingService.createBookingRequest(req.body, io);
        if (!result.success) {
            throw AppError.badRequest(result.error || 'Rezervasyon oluşturulamadı.', 'BOOKING_CREATE_FAILED');
        }
        res.status(201).json(result);
    });

    updateStatus = asyncHandler(async (req, res) => {
        const { status } = req.body;
        const { id } = req.params;
        const io = req.app.get('io');

        // F1.2: kabul akışı yalnız sürücü/admin için
        const isAcceptTransition = ['Onaylandı', 'Yolda'].includes(status);
        if (isAcceptTransition && !['driver', 'admin'].includes(req.user.role)) {
            throw AppError.forbidden('Yalnızca sürücü veya admin rezervasyon kabul edebilir.', 'FORBIDDEN');
        }

        const options = {};
        if (isAcceptTransition && req.user.role === 'driver') {
            options.acceptingDriverUserId = req.user.id;
        }

        const result = await BookingService.updateBookingStatus(id, status, io, options);
        if (!result.success) {
            const map = {
                NOT_FOUND: () => AppError.notFound('Rezervasyon bulunamadı.', 'BOOKING_NOT_FOUND'),
                BOOKING_ALREADY_TAKEN: () => AppError.conflict('Bu rezervasyon başka bir sürücü tarafından alındı.', 'BOOKING_ALREADY_TAKEN'),
                DRIVER_BUSY: () => AppError.conflict('Sürücü artık müsait değil.', 'DRIVER_BUSY'),
                DRIVER_NOT_FOUND: () => AppError.badRequest('Kabul eden sürücü bulunamadı.', 'DRIVER_NOT_FOUND'),
                INVALID_TRANSITION: () => AppError.badRequest('Geçersiz durum geçişi.', 'INVALID_TRANSITION'),
            };
            throw (map[result.code] || (() => AppError.badRequest('Rezervasyon güncellenemedi.', 'BOOKING_UPDATE_FAILED')))();
        }
        res.json({ success: true, idempotent: result.idempotent || false });
    });

    getMyBookings = asyncHandler(async (req, res) => {
        const { userId } = req.params;
        if (req.user.role !== 'admin' && Number(req.user.id) !== Number(userId)) {
            throw AppError.forbidden('Yalnızca kendi rezervasyonlarınızı görüntüleyebilirsiniz.');
        }
        const bookings = await BookingService.getMyBookings(userId);
        res.json(bookings);
    });

    addRating = asyncHandler(async (req, res) => {
        const result = await BookingService.addRating(req.body);
        if (!result.success) {
            throw AppError.badRequest(result.error || 'Puan kaydedilemedi.', 'RATING_FAILED');
        }
        res.status(201).json(result);
    });

    getAll = asyncHandler(async (req, res) => {
        // Admin middleware routes'da zaten var, ama yine de kontrol edebiliriz
        const bookings = await BookingService.getAll(50, 0);
        res.json(bookings);
    });

    cancel = asyncHandler(async (req, res) => {
        const { id } = req.params;
        const io = req.app.get('io');
        const booking = await BookingService.getById(id);
        if (!booking) throw AppError.notFound('Rezervasyon bulunamadı.');
        
        if (req.user.role !== 'admin' && booking.userId !== req.user.id) {
            throw AppError.forbidden('Yetkisiz işlem.');
        }
        
        const result = await BookingService.cancel(id, io);
        res.json(result);
    });
}

module.exports = new BookingController();
