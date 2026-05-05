/**
 * Faz 3.5 — Booking + Rating repository Mongoose'a geçti.
 * cancelWithRefund → MongoDB ACID transaction ile çalışır.
 */
const mongoose = require('mongoose');
const { Booking, Rating, User, Driver, Transaction } = require('../models');
const socketRouting = require('../services/socketRouting');

class BookingRepository {

    static async getById(id) {
        const doc = await Booking.findOne({ seqId: Number(id) })
            .populate('user', 'seqId firstName lastName email')
            .populate('driver', 'seqId name carModel plate');
        if (!doc) return null;
        return BookingRepository._serialize(doc);
    }

    static async getByUserId(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return [];
        const docs = await Booking.find({ user: user._id })
            .populate('driver', 'seqId name carModel plate')
            .populate({ path: 'driver', select: 'seqId name carModel plate' })
            .sort({ createdAt: -1 })
            .limit(5);

        // rating bilgisini de ekle
        const result = [];
        for (const doc of docs) {
            const rating = await Rating.findOne({ booking: doc._id }).select('score').lean();
            result.push({ ...BookingRepository._serialize(doc), userRating: rating?.score ?? null });
        }
        return result;
    }

    static async getAllPaginated(limit = 50, offset = 0) {
        const docs = await Booking.find()
            .populate('user', 'seqId firstName lastName email')
            .populate('driver', 'seqId name')
            .sort({ createdAt: -1 })
            .skip(offset)
            .limit(limit);
        return docs.map(BookingRepository._serialize);
    }

    static async countAll() {
        return Booking.countDocuments();
    }

    static async create(payload) {
        const { userId, driverId, destination, pickupLocation, bookingDate, price } = payload;
        const userDoc   = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        const driverDoc = driverId ? await Driver.findOne({ seqId: Number(driverId) }).select('_id').lean() : null;
        try {
            const doc = await Booking.create({
                user: userDoc._id, driver: driverDoc?._id || null,
                destination, pickupLocation: pickupLocation || null,
                bookingDate: bookingDate || new Date().toISOString(),
                price: price || 0,
            });
            return { success: true, id: doc.seqId };
        } catch (err) {
            return { success: false, error: err.message };
        }
    }

    /**
     * F1.2 — Atomik durum geçişi.
     * options.acceptingDriverUserId: Sürücü kabul ediyorsa userId (atama burada yapılır).
     *
     * Hata kodları:
     *  - NOT_FOUND          : booking yok
     *  - INVALID_TRANSITION : geçersiz status akışı (örn. tamamlanmış booking yeniden onaylama)
     *  - BOOKING_ALREADY_TAKEN : başka bir sürücü kabul etti
     *  - DRIVER_BUSY        : sürücü artık müsait değil
     *  - DRIVER_NOT_FOUND   : kabul eden kullanıcı sürücü değil
     */
    static async updateStatus(id, status, options = {}) {
        const { acceptingDriverUserId = null } = options;

        const booking = await Booking.findOne({ seqId: Number(id) })
            .populate('driver', '_id user seqId')
            .populate('user', '_id seqId');
        if (!booking) return { success: false, code: 'NOT_FOUND', changes: 0 };

        const isAcceptTransition = ['Onaylandı', 'Yolda'].includes(status);
        const isTerminalTransition = ['Tamamlandı', 'İptal Edildi'].includes(status);

        if (isTerminalTransition && ['Tamamlandı', 'İptal Edildi'].includes(booking.status)) {
            return { success: false, code: 'INVALID_TRANSITION', changes: 0 };
        }

        // Kabul akışı (yarış koşulu kritik bölgesi)
        if (isAcceptTransition && booking.status === 'Bekliyor') {
            // Sürücü kim olacak? Booking'te zaten varsa onu kullan, yoksa kabul edenden çek.
            let driverDoc = booking.driver
                ? { _id: booking.driver._id, seqId: booking.driver.seqId, user: booking.driver.user }
                : null;
            if (!driverDoc) {
                if (!acceptingDriverUserId) {
                    return { success: false, code: 'DRIVER_NOT_FOUND', changes: 0 };
                }
                const userDoc = await User.findOne({ seqId: Number(acceptingDriverUserId) }).select('_id').lean();
                if (!userDoc) return { success: false, code: 'DRIVER_NOT_FOUND', changes: 0 };
                const dDoc = await Driver.findOne({ user: userDoc._id }).select('_id seqId user').lean();
                if (!dDoc) return { success: false, code: 'DRIVER_NOT_FOUND', changes: 0 };
                driverDoc = dDoc;
            }

            const session = await mongoose.startSession();
            try {
                let lockedBooking = null;
                let lockedDriver = null;
                await session.withTransaction(async () => {
                    // (1) Booking'i koşullu rezerve et
                    lockedBooking = await Booking.findOneAndUpdate(
                        { _id: booking._id, status: 'Bekliyor' },
                        { status, driver: driverDoc._id },
                        { returnDocument: 'after', session }
                    );
                    if (!lockedBooking) {
                        throw Object.assign(new Error('booking already taken'), { code: 'BOOKING_ALREADY_TAKEN' });
                    }

                    // (2) Driver'ı koşullu rezerve et
                    lockedDriver = await Driver.findOneAndUpdate(
                        { _id: driverDoc._id, isAvailable: true },
                        { isAvailable: false },
                        { returnDocument: 'after', session }
                    );
                    if (!lockedDriver) {
                        throw Object.assign(new Error('driver busy'), { code: 'DRIVER_BUSY' });
                    }
                });

                // F1.1 cache
                await socketRouting.setActivePair(driverDoc.seqId, booking.user.seqId);
                return { success: true, changes: 1 };
            } catch (err) {
                if (err.code === 'BOOKING_ALREADY_TAKEN' || err.code === 'DRIVER_BUSY') {
                    return { success: false, code: err.code, changes: 0 };
                }
                throw err;
            } finally {
                session.endSession();
            }
        }

        // İdempotent kabul (zaten Onaylandı/Yolda durumu)
        if (isAcceptTransition && [status].includes(booking.status)) {
            return { success: true, changes: 0, idempotent: true };
        }
        if (isAcceptTransition) {
            // Bekliyor değil ama Tamamlandı/İptal de değil — yine de geçersiz akış
            return { success: false, code: 'INVALID_TRANSITION', changes: 0 };
        }

        // Terminal geçişler (Tamamlandı / İptal Edildi)
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await Booking.updateOne({ _id: booking._id }, { status }, { session });

                if (booking.driver) {
                    await Driver.updateOne({ _id: booking.driver._id }, { isAvailable: true }, { session });

                    if (status === 'Tamamlandı' && booking.price > 0 && booking.driver.user) {
                        const total = booking.price + (booking.tip || 0);
                        await User.updateOne({ _id: booking.driver.user }, { $inc: { balance: total } }, { session });
                        await Transaction.create([{
                            user: booking.driver.user, type: 'Yolculuk Kazancı', amount: total,
                            details: `Yolculuk ID: ${booking.seqId}`,
                        }], { session });
                    }
                }
            });
        } finally {
            session.endSession();
        }

        if (booking.driver?.seqId) {
            await socketRouting.clearByDriver(booking.driver.seqId);
        }

        return { success: true, changes: 1 };
    }

    static async cancelWithRefund(bookingId) {
        const booking = await Booking.findOne({ seqId: Number(bookingId) })
            .populate('driver', 'seqId')
            .populate('user', 'seqId');
        if (!booking) throw new Error('Rezervasyon bulunamadı.');

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await Booking.updateOne({ _id: booking._id }, { status: 'İptal Edildi' }, { session });
                if (booking.status === 'Ödendi') {
                    await User.updateOne({ _id: booking.user._id }, { $inc: { balance: booking.price } }, { session });
                    await Transaction.create([{
                        user: booking.user._id, type: 'İade', amount: booking.price,
                        details: `${booking.destination} yolculuğu iptal iadesi`,
                    }], { session });
                }
                if (booking.driver) {
                    await Driver.updateOne({ _id: booking.driver._id }, { isAvailable: true }, { session });
                }
            });
        } finally {
            session.endSession();
        }

        // F1.1 — Socket peer cache invalidate
        if (booking.driver?.seqId) {
            await socketRouting.clearByDriver(booking.driver.seqId);
        }

        return { success: true };
    }

    static async addRating(payload) {
        const { driverId, userId, score, bookingId } = payload;
        const bookingDoc = await Booking.findOne({ seqId: Number(bookingId) }).select('_id').lean();
        const driverDoc  = await Driver.findOne({ seqId: Number(driverId) }).select('_id').lean();
        const userDoc    = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!bookingDoc || !driverDoc || !userDoc) return { success: false, error: 'Kayıt bulunamadı.' };
        try {
            const doc = await Rating.create({ booking: bookingDoc._id, driver: driverDoc._id, user: userDoc._id, score });
            return { success: true, id: doc.seqId };
        } catch (err) {
            if (err.code === 11000) return { success: false, error: 'Bu yolculuk zaten puanlanmış.' };
            return { success: false, error: err.message };
        }
    }

    static async search(term) {
        const re = new RegExp(term, 'i');
        const docs = await Booking.find({ destination: re })
            .populate('user', 'seqId firstName lastName email')
            .populate('driver', 'seqId name')
            .sort({ createdAt: -1 });
        return docs.map(BookingRepository._serialize);
    }

    static async getDriverStats(driverObjectId) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const [earningsAgg] = await Booking.aggregate([
            { $match: { driver: driverObjectId, status: 'Tamamlandı', createdAt: { $gte: today } } },
            { $group: { _id: null, totalEarnings: { $sum: { $add: ['$price', '$tip'] } }, totalTrips: { $sum: 1 } } },
        ]);

        return {
            dailyEarnings: earningsAgg?.totalEarnings || 0,
            dailyTrips:    earningsAgg?.totalTrips    || 0,
        };
    }

    // ── Serializer ──────────────────────────────────────────────────────────
    static _serialize(doc) {
        const o = doc.toObject ? doc.toObject() : doc;
        const user   = o.user;
        const driver = o.driver;
        return {
            id: o.seqId, userId: user?.seqId ?? o.user,
            driverId: driver?.seqId ?? o.driver,
            destination: o.destination, pickupLocation: o.pickupLocation,
            bookingDate: o.bookingDate, price: o.price, tip: o.tip, status: o.status,
            created_at: o.createdAt, createdAt: o.createdAt,
            // Populate edilmişse flat alanlar
            firstName: user?.firstName, lastName: user?.lastName, email: user?.email,
            driverName: driver?.name, carModel: driver?.carModel, plate: driver?.plate,
        };
    }
}

module.exports = BookingRepository;
