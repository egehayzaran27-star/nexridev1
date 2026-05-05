const DriverRepository = require('../repositories/driver.repository');
const driverDocs = require('../services/driverDocument.service');
const { User } = require('../models');
const AppError = require('../utils/AppError');

class DriverController {
    /**
     * Müsait sürücüleri listeler
     */
    async getAvailable(req, res, next) {
        try {
            const drivers = await DriverRepository.findAvailable();
            res.json(drivers);
        } catch (err) {
            next(err);
        }
    }

    /**
     * Tüm sürücüleri listeler
     */
    async getAll(req, res, next) {
        try {
            const drivers = await DriverRepository.findAll();
            res.json(drivers);
        } catch (err) {
            next(err);
        }
    }

    /**
     * Sürücü istatistiklerini getirir
     */
    async getStats(req, res, next) {
        try {
            const driverId = req.user.id;
            const stats = await DriverRepository.getStats(driverId);
            res.json(stats);
        } catch (err) {
            next(err);
        }
    }

    async getProfile(req, res, next) {
        try {
            const driver = await DriverRepository.findByUserId(req.user.id);
            if (!driver) return res.status(404).json({ success: false, error: 'Sürücü bulunamadı.' });
            res.json(driver);
        } catch (err) {
            next(err);
        }
    }

    async getById(req, res, next) {
        try {
            const driver = await DriverRepository.findByUserId(req.params.id);
            if (!driver) return res.status(404).json({ success: false, error: 'Sürücü bulunamadı.' });
            res.json(driver);
        } catch (err) {
            next(err);
        }
    }

    /**
     * Sürücü olma başvurusu / güncelleme
     */
    async becomeDriver(req, res, next) {
        try {
            const result = await DriverRepository.create({
                userId: req.user.id,
                ...req.body
            });
            if (result.success) {
                res.json({ success: true, message: 'Sürücü kaydı güncellendi.' });
            } else {
                res.status(400).json({ success: false, error: 'İşlem başarısız.' });
            }
        } catch (err) {
            next(err);
        }
    }

    /**
     * Sürücü müsaitlik durumunu değiştirir
     */
    async toggleStatus(req, res, next) {
        try {
            const { isAvailable } = req.body;
            const result = await DriverRepository.updateStatus(req.user.id, isAvailable);
            res.json({ success: true, isAvailable });
        } catch (err) {
            next(err);
        }
    }

    /**
     * Aşama 3.1 — Sürücü onboarding başvurusu
     */
    async submitApplication(req, res, next) {
        try {
            const result = await DriverRepository.submitApplication({
                userId: req.user.id,
                ...req.body,
            });
            if (!result.success) {
                const map = {
                    USER_NOT_FOUND:    () => AppError.notFound('Kullanıcı bulunamadı.', 'USER_NOT_FOUND'),
                    ALREADY_APPROVED:  () => AppError.conflict('Sürücü kaydınız zaten onaylı.', 'ALREADY_APPROVED'),
                    ALREADY_PENDING:   () => AppError.conflict('Halihazırda inceleme bekleyen bir başvurunuz var.', 'ALREADY_PENDING'),
                    PLATE_DUPLICATE:   () => AppError.conflict('Bu plaka başka bir sürücüye kayıtlı.', 'PLATE_DUPLICATE'),
                };
                throw (map[result.code] || (() => AppError.badRequest('Başvuru kaydedilemedi.', 'APPLICATION_FAILED')))();
            }
            res.status(201).json({ success: true, id: result.id, code: result.code });
        } catch (err) { next(err); }
    }

    /**
     * Belge yükleme — type ∈ license/registration/selfie
     */
    async uploadDocument(req, res, next) {
        try {
            const { type } = req.params;
            const { contentBase64, mimeType } = req.body;
            const saved = driverDocs.saveBase64Document({
                userSeqId: req.user.id,
                type,
                contentBase64,
                mimeType,
            });
            if (saved.error) {
                throw AppError.badRequest(`Belge yüklenemedi: ${saved.error}`, saved.error);
            }
            const result = await DriverRepository.setDocumentUrl(req.user.id, type, saved.url);
            if (!result.success) {
                throw AppError.badRequest('Belge kaydedilemedi.', result.code);
            }
            res.status(201).json({ success: true, url: saved.url, bytes: saved.bytes });
        } catch (err) { next(err); }
    }

    /**
     * Admin — bekleyen başvuruları listele
     */
    async listPending(req, res, next) {
        try {
            const list = await DriverRepository.listPendingApplications();
            res.json(list);
        } catch (err) { next(err); }
    }

    async approve(req, res, next) {
        try {
            const reviewer = await User.findOne({ seqId: Number(req.user.id) }).select('_id').lean();
            const result = await DriverRepository.approveDriver(req.params.id, reviewer?._id);
            if (!result.success) {
                const map = {
                    DRIVER_NOT_FOUND:  () => AppError.notFound('Sürücü bulunamadı.', 'DRIVER_NOT_FOUND'),
                    ALREADY_APPROVED:  () => AppError.conflict('Sürücü zaten onaylı.', 'ALREADY_APPROVED'),
                };
                throw (map[result.code] || (() => AppError.badRequest('Onaylanamadı.', 'APPROVE_FAILED')))();
            }
            res.json({ success: true });
        } catch (err) { next(err); }
    }

    async reject(req, res, next) {
        try {
            const reviewer = await User.findOne({ seqId: Number(req.user.id) }).select('_id').lean();
            const result = await DriverRepository.rejectDriver(req.params.id, req.body.reason, reviewer?._id);
            if (!result.success) {
                const map = {
                    DRIVER_NOT_FOUND:  () => AppError.notFound('Sürücü bulunamadı.', 'DRIVER_NOT_FOUND'),
                    ALREADY_APPROVED:  () => AppError.conflict('Onaylanmış sürücü reddedilemez.', 'ALREADY_APPROVED'),
                };
                throw (map[result.code] || (() => AppError.badRequest('Reddedilemedi.', 'REJECT_FAILED')))();
            }
            res.json({ success: true });
        } catch (err) { next(err); }
    }
}

module.exports = new DriverController();
