/**
 * Faz 3.4 — Driver repository Mongoose'a geçti.
 * Haversine → MongoDB $near (2dsphere) geçişi dahil.
 */
const { Driver, Rating, User } = require('../models');

class DriverRepository {
    /**
     * Tüm müsait sürücüleri getirir
     */
    async findAvailable() {
        const docs = await Driver.find({ isAvailable: true, approvalStatus: 'approved' }).lean();
        return docs.map((d) => ({
            id: d.seqId, name: d.name, carModel: d.carModel,
            plate: d.plate, lat: d.lat, lng: d.lng,
            is_available: d.isAvailable ? 1 : 0, userId: d.user,
        }));
    }

    /**
     * Tüm sürücüleri ortalama puanıyla getirir
     */
    async findAll() {
        const docs = await Driver.aggregate([
            {
                $lookup: {
                    from: 'ratings', localField: '_id', foreignField: 'driver',
                    as: 'ratings',
                },
            },
            {
                $addFields: {
                    avgScore:    { $ifNull: [{ $avg: '$ratings.score' }, 0] },
                    ratingCount: { $size: '$ratings' },
                },
            },
            { $project: { ratings: 0 } },
        ]);
        return docs.map((d) => ({
            id: d.seqId, name: d.name, carModel: d.carModel,
            plate: d.plate, lat: d.lat, lng: d.lng,
            is_available: d.isAvailable ? 1 : 0, userId: d.user,
            avgScore: d.avgScore, ratingCount: d.ratingCount,
        }));
    }

    /**
     * Koordinata göre yakın müsait sürücüleri getirir (2dsphere)
     */
    async findNearby(lat, lng, limit = 5) {
        const MAX_DIST_M = 50_000; // 50 km
        const docs = await Driver.find({
            isAvailable: true,
            approvalStatus: 'approved',
            location: {
                $near: {
                    $geometry: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
                    $maxDistance: MAX_DIST_M,
                },
            },
        }).limit(limit).lean();
        return docs.map((d) => ({
            id: d.seqId, name: d.name, carModel: d.carModel,
            plate: d.plate, lat: d.lat, lng: d.lng,
            is_available: d.isAvailable ? 1 : 0,
        }));
    }

    /**
     * Sürücü konumunu günceller (seqId ile)
     */
    async updateLocation(driverId, lat, lng) {
        const result = await Driver.updateOne(
            { seqId: Number(driverId) },
            {
                lat, lng,
                location: { type: 'Point', coordinates: [Number(lng), Number(lat)] },
            }
        );
        return { changes: result.modifiedCount };
    }

    /**
     * Müsaitlik durumu günceller (userId bazlı)
     */
    async updateStatus(userId, isAvailable) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return { changes: 0 };
        const result = await Driver.updateOne({ user: user._id }, { isAvailable: !!isAvailable });
        return { changes: result.modifiedCount };
    }

    /**
     * Kullanıcıyı sürücü olarak kaydeder veya günceller
     */
    async create({ userId, name, carModel, plate }) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return { success: false, error: 'Kullanıcı bulunamadı.' };

        try {
            const existing = await Driver.findOne({ user: user._id });
            if (existing) {
                await Driver.updateOne({ _id: existing._id }, { name, carModel, plate });
                return { success: true, id: existing.seqId, message: 'Sürücü bilgileri güncellendi.' };
            }
            // Yeni sürücü — kullanıcı rolünü de güncelle
            const doc = await Driver.create({ user: user._id, name, carModel, plate, isAvailable: false });
            const userDoc = await User.findOne({ seqId: Number(userId) });
            if (userDoc && userDoc.role === 'user') {
                await User.updateOne({ _id: user._id }, { role: 'driver' });
            }
            return { success: true, id: doc.seqId };
        } catch (err) {
            if (err.code === 11000) return { success: false, error: 'Bu plaka zaten başka bir sürücü tarafından kullanılıyor.' };
            return { success: false, error: err.message };
        }
    }

    /**
     * Sürücü istatistiklerini getirir (userId bazlı)
     */
    async getStats(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return null;
        const driver = await Driver.findOne({ user: user._id }).select('_id seqId').lean();
        if (!driver) return null;

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const { Booking, Transaction } = require('../models');
        const [earningsAgg] = await Booking.aggregate([
            { $match: { driver: driver._id, status: 'Tamamlandı', createdAt: { $gte: today } } },
            { $group: { _id: null, totalEarnings: { $sum: { $add: ['$price', '$tip'] } }, totalTrips: { $sum: 1 } } },
        ]);
        const [ratingAgg] = await Rating.aggregate([
            { $match: { driver: driver._id } },
            { $group: { _id: null, avgScore: { $avg: '$score' }, ratingCount: { $sum: 1 } } },
        ]);

        return {
            dailyEarnings: earningsAgg?.totalEarnings || 0,
            dailyTrips:    earningsAgg?.totalTrips    || 0,
            avgScore:      ratingAgg?.avgScore        || 0,
            ratingCount:   ratingAgg?.ratingCount     || 0,
        };
    }

    /**
     * Sürücüyü siler ve kullanıcı rolünü 'user'a çeker
     */
    async delete(driverId) {
        const driver = await Driver.findOne({ seqId: Number(driverId) }).select('user').lean();
        if (!driver) return false;
        await Driver.deleteOne({ seqId: Number(driverId) });
        await User.updateOne({ _id: driver.user }, { role: 'user' });
        return true;
    }

    async findByUserId(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return null;
        const d = await Driver.findOne({ user: user._id }).lean();
        if (!d) return null;
        return {
            id: d.seqId, name: d.name, carModel: d.carModel,
            plate: d.plate, lat: d.lat, lng: d.lng,
            is_available: d.isAvailable ? 1 : 0, userId: d.user,
            approvalStatus: d.approvalStatus,
            rejectionReason: d.rejectionReason,
            licenseNo: d.licenseNo, licenseExpiry: d.licenseExpiry,
            licenseClass: d.licenseClass,
            vehicleYear: d.vehicleYear, vehicleColor: d.vehicleColor,
            documents: d.documents,
        };
    }

    /**
     * Aşama 3.1 — Sürücü başvurusu / onboarding.
     * Yeni başvurular `pending` ile başlar; isAvailable=false (onaylanana dek dispatch'e
     * girmesin). Başvuran sürücü tekrar gönderirse rejected → pending'e döner ve verisi
     * güncellenir (yeniden incelemeye düşer).
     */
    async submitApplication({ userId, name, carModel, plate, licenseNo, licenseExpiry, licenseClass, vehicleYear, vehicleColor }) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id role').lean();
        if (!user) return { success: false, code: 'USER_NOT_FOUND' };

        const existing = await Driver.findOne({ user: user._id });
        if (existing && existing.approvalStatus === 'approved') {
            return { success: false, code: 'ALREADY_APPROVED' };
        }
        if (existing && existing.approvalStatus === 'pending') {
            return { success: false, code: 'ALREADY_PENDING' };
        }

        const data = {
            name, carModel, plate,
            licenseNo, licenseExpiry, licenseClass,
            vehicleYear, vehicleColor,
            approvalStatus: 'pending',
            isAvailable: false,
            rejectionReason: null,
        };

        try {
            if (existing) {
                await Driver.updateOne({ _id: existing._id }, data);
                return { success: true, id: existing.seqId, code: 'RESUBMITTED' };
            }
            const doc = await Driver.create({ user: user._id, ...data });
            return { success: true, id: doc.seqId, code: 'SUBMITTED' };
        } catch (err) {
            if (err.code === 11000) return { success: false, code: 'PLATE_DUPLICATE' };
            throw err;
        }
    }

    /**
     * Belge URL'sini sürücü kaydında günceller. type ∈ license/registration/selfie.
     */
    async setDocumentUrl(userId, type, url) {
        if (!['license', 'registration', 'selfie'].includes(type)) {
            return { success: false, code: 'INVALID_DOCUMENT_TYPE' };
        }
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return { success: false, code: 'USER_NOT_FOUND' };
        const result = await Driver.updateOne(
            { user: user._id },
            { $set: { [`documents.${type}`]: url } }
        );
        if (result.matchedCount === 0) return { success: false, code: 'DRIVER_NOT_FOUND' };
        return { success: true };
    }

    async listPendingApplications() {
        const docs = await Driver.find({ approvalStatus: 'pending' })
            .populate('user', 'seqId firstName lastName email tcNo phone')
            .lean();
        return docs.map((d) => ({
            id: d.seqId,
            name: d.name, carModel: d.carModel, plate: d.plate,
            licenseNo: d.licenseNo, licenseExpiry: d.licenseExpiry, licenseClass: d.licenseClass,
            vehicleYear: d.vehicleYear, vehicleColor: d.vehicleColor,
            documents: d.documents,
            applicant: d.user,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
        }));
    }

    async approveDriver(driverSeqId, reviewerObjectId) {
        const driver = await Driver.findOne({ seqId: Number(driverSeqId) }).select('_id user approvalStatus').lean();
        if (!driver) return { success: false, code: 'DRIVER_NOT_FOUND' };
        if (driver.approvalStatus === 'approved') return { success: false, code: 'ALREADY_APPROVED' };

        await Driver.updateOne(
            { _id: driver._id },
            {
                $set: {
                    approvalStatus: 'approved',
                    approvedAt: new Date(),
                    reviewedBy: reviewerObjectId || null,
                    rejectionReason: null,
                    isAvailable: true,
                },
            }
        );
        // User rolünü 'driver'a çek
        await User.updateOne(
            { _id: driver.user, role: { $in: ['user', 'passenger'] } },
            { role: 'driver' }
        );
        return { success: true };
    }

    async rejectDriver(driverSeqId, reason, reviewerObjectId) {
        const driver = await Driver.findOne({ seqId: Number(driverSeqId) }).select('_id approvalStatus').lean();
        if (!driver) return { success: false, code: 'DRIVER_NOT_FOUND' };
        if (driver.approvalStatus === 'approved') return { success: false, code: 'ALREADY_APPROVED' };

        await Driver.updateOne(
            { _id: driver._id },
            {
                $set: {
                    approvalStatus: 'rejected',
                    rejectionReason: reason || 'Belirsiz',
                    reviewedBy: reviewerObjectId || null,
                    isAvailable: false,
                },
            }
        );
        return { success: true };
    }
}

module.exports = new DriverRepository();
