const jwt = require('jsonwebtoken');
const env = require('../config/env');

/**
 * Admin yetkisi kontrolü.
 * Yalnızca JWT içindeki role === 'admin' kabul edilir.
 */
const adminMiddleware = (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];
    if (!token) return res.status(401).json({ success: false, error: 'Yetkisiz.' });

    try {
        const decoded = jwt.verify(token, env.JWT_SECRET);

        if (decoded.role !== 'admin') {
            return res.status(403).json({ success: false, error: 'Bu işlem için yetkiniz yok.' });
        }

        req.user = decoded;
        next();
    } catch (err) {
        res.status(401).json({ success: false, error: 'Geçersiz veya süresi dolmuş oturum.' });
    }
};

module.exports = { adminMiddleware };
