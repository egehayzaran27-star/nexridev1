const express = require('express');
const rateLimit = require('express-rate-limit');
const WalletController = require('../controllers/wallet.controller');
const { authMiddleware } = require('../middleware/auth.middleware');
const { validate } = require('../middleware/validate.middleware');
const asyncHandler = require('../utils/asyncHandler');
const WalletRepository = require('../repositories/wallet.repository');
const {
    sendEmailSchema,
    depositSchema,
    paySchema,
    tipSchema,
    userIdParam,
} = require('../validators/wallet.validator');

const router = express.Router();

const emailLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    keyGenerator: (req) => req.body.email || req.ip,
    validate: { keyGeneratorIpFallback: false },
    message: { success: false, error: 'E-posta sınırı aşıldı.' },
});

router.post('/send-email', emailLimiter, validate({ body: sendEmailSchema }), WalletController.sendEmail);

router.get(
    '/balance/:userId',
    authMiddleware,
    validate({ params: userIdParam }),
    asyncHandler(async (req, res) => {
        const balance = await WalletRepository.getBalance(req.params.userId);
        res.json({ balance });
    }),
);

router.post('/deposit', authMiddleware, validate({ body: depositSchema }), WalletController.deposit);
router.get(
    '/transactions/:userId',
    authMiddleware,
    validate({ params: userIdParam }),
    WalletController.getTransactions,
);

router.post('/pay', authMiddleware, validate({ body: paySchema }), WalletController.pay);
router.post(
    '/tip',
    authMiddleware,
    validate({ body: tipSchema }),
    asyncHandler(async (req, res) => {
        const result = await WalletRepository.addTip(req.body.userId, req.body.bookingId, req.body.amount);
        res.json(result);
    }),
);

module.exports = router;
