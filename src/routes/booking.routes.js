const express = require('express');
const { authMiddleware } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const BookingController = require('../controllers/booking.controller');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const BookingRepository = require('../repositories/booking.repository');
const {
    createBookingSchema,
    updateStatusSchema,
    idParam,
    userIdParam,
    ratingSchema,
} = require('../validators/booking.validator');

const router = express.Router();

router.post('/ratings', authMiddleware, validate({ body: ratingSchema }), BookingController.addRating);

router.get(
    '/my-bookings/:userId',
    authMiddleware,
    validate({ params: userIdParam }),
    BookingController.getMyBookings,
);

router.get(
    '/all',
    authMiddleware,
    asyncHandler(async (_req, res) => {
        const bookings = await BookingRepository.getAllPaginated(50, 0);
        res.json(bookings);
    }),
);

router.post('/', authMiddleware, validate({ body: createBookingSchema }), BookingController.create);

router.patch(
    '/:id/status',
    authMiddleware,
    validate({ params: idParam, body: updateStatusSchema }),
    BookingController.updateStatus,
);

router.patch(
    '/:id/cancel',
    authMiddleware,
    validate({ params: idParam }),
    asyncHandler(async (req, res) => {
        const booking = await BookingRepository.getById(req.params.id);
        if (!booking) throw AppError.notFound('Rezervasyon bulunamadı.');
        if (req.user.role !== 'admin' && booking.userId !== req.user.id) {
            throw AppError.forbidden('Yetkisiz işlem.');
        }
        const result = await BookingRepository.cancelWithRefund(req.params.id);
        res.json(result);
    }),
);

router.get(
    '/booking-updates/:userId',
    authMiddleware,
    validate({ params: userIdParam }),
    (req, res) => {
        if (req.user.role !== 'admin' && Number(req.user.id) !== req.params.userId) {
            return res.status(403).json({ success: false, error: 'Yetkisiz.' });
        }
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');
        let writing = false;
        const interval = setInterval(async () => {
            if (writing) return;
            writing = true;
            try {
                const bookings = await BookingRepository.getByUserId(req.params.userId);
                res.write(`data: ${JSON.stringify(bookings)}\n\n`);
            } catch (_e) {
                // SSE stream sessizce devam etsin; bir sonraki tick yeniden dener
            } finally {
                writing = false;
            }
        }, 5000);
        req.on('close', () => clearInterval(interval));
    },
);

module.exports = router;
