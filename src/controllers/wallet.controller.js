const WalletRepository = require('../repositories/wallet.repository');
const UserRepository = require('../repositories/user.repository');
const { sendVerificationEmail } = require('../services/email.service');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

class WalletController {
    sendEmail = asyncHandler(async (req, res) => {
        const { email } = req.body;
        const code = Math.floor(100000 + Math.random() * 900000).toString();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await UserRepository.saveCode(email, code, expiresAt);
        await sendVerificationEmail(email, code);
        res.json({ success: true, message: 'Doğrulama kodu e-postanıza gönderildi.' });
    });

    deposit = asyncHandler(async (req, res) => {
        const { userId, amount, code } = req.body;
        const user = await UserRepository.findById(userId);
        if (!user) throw AppError.notFound('Kullanıcı bulunamadı.');

        const savedCode = await UserRepository.getCode(user.email);
        if (!savedCode || savedCode.code !== code)
            throw AppError.badRequest('Geçersiz doğrulama kodu.', 'INVALID_CODE');
        if (savedCode.expires_at < Date.now())
            throw AppError.badRequest('Kod süresi dolmuş.', 'CODE_EXPIRED');

        const result = await WalletRepository.addBalance(userId, amount);
        if (!result.success) throw AppError.badRequest(result.error || 'Yükleme başarısız.', 'DEPOSIT_FAILED');

        await UserRepository.deleteCode(user.email);
        res.json(result);
    });

    pay = asyncHandler(async (req, res) => {
        const { userId, bookingId, method, code } = req.body;
        if (method === 'Wallet') {
            const user = await UserRepository.findById(userId);
            if (!user) throw AppError.notFound('Kullanıcı bulunamadı.');
            const savedCode = await UserRepository.getCode(user.email);
            if (!savedCode || savedCode.code !== code)
                throw AppError.badRequest('Geçersiz doğrulama kodu.', 'INVALID_CODE');
            await UserRepository.deleteCode(user.email);
        }
        const result = await WalletRepository.pay(userId, bookingId, method);
        if (!result.success) throw AppError.badRequest(result.error || 'Ödeme başarısız.', 'PAY_FAILED');
        res.json(result);
    });

    getTransactions = asyncHandler(async (req, res) => {
        const { userId } = req.params;
        if (req.user.role !== 'admin' && Number(req.user.id) !== Number(userId)) {
            throw AppError.forbidden('Yalnızca kendi işlemlerinizi görüntüleyebilirsiniz.');
        }
        const transactions = await WalletRepository.getTransactions(userId);
        res.json(transactions);
    });
}

module.exports = new WalletController();
