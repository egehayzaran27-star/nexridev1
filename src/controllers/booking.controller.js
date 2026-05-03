const BookingService = require('../services/booking.service');
const BookingRepository = require('../repositories/booking.repository');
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
        const result = await BookingService.updateBookingStatus(id, status, io);
        if (!result.success) {
            throw AppError.notFound(result.error || 'Rezervasyon güncellenemedi.', 'BOOKING_UPDATE_FAILED');
        }
        res.json({ success: true });
    });

    getMyBookings = asyncHandler(async (req, res) => {
        const { userId } = req.params;
        if (req.user.role !== 'admin' && Number(req.user.id) !== Number(userId)) {
            throw AppError.forbidden('Yalnızca kendi rezervasyonlarınızı görüntüleyebilirsiniz.');
        }
        const bookings = await BookingRepository.getByUserId(userId);
        res.json(bookings);
    });

    addRating = asyncHandler(async (req, res) => {
        const result = await BookingRepository.addRating(req.body);
        if (!result.success) {
            throw AppError.badRequest(result.error || 'Puan kaydedilemedi.', 'RATING_FAILED');
        }
        res.status(201).json(result);
    });
}

module.exports = new BookingController();
