const UserRepository = require('../repositories/user.repository');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

class AuthController {
    login = asyncHandler(async (req, res) => {
        const { email, password } = req.body;
        const result = await UserRepository.checkCredentials(email, password);
        if (!result.success) throw AppError.unauthorized(result.error, 'AUTH_FAILED');

        const { user } = result;
        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            env.JWT_SECRET,
            { expiresIn: env.JWT_EXPIRES_IN },
        );
        res.json({ success: true, token, user });
    });

    register = asyncHandler(async (req, res) => {
        const { email, password, firstName, lastName, tcNo, role } = req.body;
        // UserRepository.create() bcrypt hash yapıyor — burada tekrar hash etme
        const result = await UserRepository.create({ email, password, firstName, lastName, tcNo, role });
        if (!result.success) throw AppError.badRequest(result.error || 'Kayıt yapılamadı.', 'REGISTER_FAILED');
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
