/**
 * Operasyonel hatalar için standart hata sınıfı.
 * statusCode ile HTTP cevabını, code ile makine-okur kategori belirler.
 */
class AppError extends Error {
    constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', details = undefined) {
        super(message);
        this.name = 'AppError';
        this.statusCode = statusCode;
        this.code = code;
        if (details !== undefined) this.details = details;
        this.isOperational = true;
        Error.captureStackTrace?.(this, this.constructor);
    }

    static badRequest(message, code = 'BAD_REQUEST', details) {
        return new AppError(message, 400, code, details);
    }
    static unauthorized(message = 'Yetkisiz.', code = 'UNAUTHORIZED') {
        return new AppError(message, 401, code);
    }
    static forbidden(message = 'Yetki yok.', code = 'FORBIDDEN') {
        return new AppError(message, 403, code);
    }
    static notFound(message = 'Bulunamadı.', code = 'NOT_FOUND') {
        return new AppError(message, 404, code);
    }
    static conflict(message, code = 'CONFLICT') {
        return new AppError(message, 409, code);
    }
}

module.exports = AppError;
