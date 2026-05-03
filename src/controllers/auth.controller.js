const UserRepository = require('../repositories/user.repository');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

class AuthController {
    login = asyncHandler(async (req, res) => {
        const { email, password } = req.body;
        const user = await UserRepository.findByEmail(email);
        if (!user) throw AppError.unauthorized('Kullanıcı bulunamadı.', 'AUTH_USER_NOT_FOUND');

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) throw AppError.unauthorized('Hatalı şifre.', 'AUTH_BAD_PASSWORD');

        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            env.JWT_SECRET,
            { expiresIn: env.JWT_EXPIRES_IN },
        );

        const { password: _pw, ...userWithoutPassword } = user;
        res.json({ success: true, token, user: userWithoutPassword });
    });

    register = asyncHandler(async (req, res) => {
        const { email, password, firstName, lastName, tcNo, role } = req.body;

        const existing = await UserRepository.findByEmail(email);
        if (existing) throw AppError.conflict('Bu e-posta zaten kullanımda.', 'EMAIL_TAKEN');

        const hashedPassword = await bcrypt.hash(password, 10);
        const result = UserRepository.create({
            email, password: hashedPassword, firstName, lastName, tcNo, role,
        });

        if (!result.success) throw AppError.badRequest('Kayıt yapılamadı.', 'REGISTER_FAILED');
        res.status(201).json({ success: true, message: 'Kayıt başarılı.' });
    });

    getProfile = asyncHandler(async (req, res) => {
        const user = await UserRepository.findById(req.user.id);
        if (!user) throw AppError.notFound('Kullanıcı bulunamadı.');
        const { password: _pw, ...safeUser } = user;
        res.json(safeUser);
    });
}

module.exports = new AuthController();
