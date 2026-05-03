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
        const docs = await Driver.find({ isAvailable: true }).lean();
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
            is_available: d.isAvailable ? 1 : 0, userId: d.user
        };
    }
}

module.exports = new DriverRepository();
