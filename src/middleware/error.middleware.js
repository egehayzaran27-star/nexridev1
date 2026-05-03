const AppError = require('../utils/AppError');
const logger = require('../utils/logger');
const env = require('../config/env');

/**
 * Global hata yakalama middleware'i.
 * AppError fırlatıldıysa statusCode/code/details kullanılır;
 * aksi halde 500 dönülür.
 */
const errorHandler = (err, req, res, _next) => {
    const isAppError = err instanceof AppError;
    const statusCode = isAppError ? err.statusCode : (err.statusCode || 500);
    const code = isAppError ? err.code : 'INTERNAL_ERROR';
    const message = err.message || 'Sunucu hatası oluştu.';

    const meta = { method: req.method, path: req.path, code };
    if (statusCode >= 500) {
        logger.error(`${req.method} ${req.path} → ${message}`, { ...meta, stack: err.stack });
    } else {
        logger.warn(`${req.method} ${req.path} → ${message}`, meta);
    }

    const body = { success: false, error: message, code };
    if (isAppError && err.details) body.details = err.details;
    if (!env.isProd && statusCode >= 500) body.stack = err.stack;

    res.status(statusCode).json(body);
};

const notFoundHandler = (req, res) => {
    res.status(404).json({
        success: false,
        code: 'NOT_FOUND',
        error: `Endpoint bulunamadı: ${req.method} ${req.path}`,
    });
};

module.exports = { errorHandler, notFoundHandler };
