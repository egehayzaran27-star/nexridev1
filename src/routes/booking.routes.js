const express = require('express');
const BookingService = require('../services/booking.service');
const { authMiddleware } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const BookingController = require('../controllers/booking.controller');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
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
    BookingController.getAll,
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
    BookingController.cancel,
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
        
        // Güvenlik: 5 dakika sonra timeout (bellek sızıntısı ve sonsuz sorgu guard)
        const SSE_TIMEOUT_MS = 5 * 60 * 1000;
        let writing = false;
        
        const interval = setInterval(async () => {
            if (writing) return;
            writing = true;
            try {
                const bookings = await BookingService.getMyBookings(req.params.userId);
                res.write(`data: ${JSON.stringify(bookings)}\n\n`);
            } catch (_e) {
                // SSE stream sessizce devam etsin
            } finally {
                writing = false;
            }
        }, 5000);

        const sseTimeout = setTimeout(() => {
            clearInterval(interval);
            res.end();
        }, SSE_TIMEOUT_MS);

        req.on('close', () => {
            clearInterval(interval);
            clearTimeout(sseTimeout);
        });
    },
);

module.exports = router;
