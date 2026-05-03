/**
 * Faz 3.5 — Booking + Rating repository Mongoose'a geçti.
 * cancelWithRefund → MongoDB ACID transaction ile çalışır.
 */
const mongoose = require('mongoose');
const { Booking, Rating, User, Driver, Transaction, Notification } = require('../models');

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

    static async updateStatus(id, status) {
        const booking = await Booking.findOne({ seqId: Number(id) }).populate('driver', '_id user seqId');
        if (!booking) return { changes: 0 };

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await Booking.updateOne({ _id: booking._id }, { status }, { session });

                if (booking.driver) {
                    if (['Onaylandı', 'Yolda'].includes(status)) {
                        await Driver.updateOne({ _id: booking.driver._id }, { isAvailable: false }, { session });
                    } else if (['Tamamlandı', 'İptal Edildi'].includes(status)) {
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
                }
            });
        } finally {
            session.endSession();
        }
        return { changes: 1 };
    }

    static async cancelWithRefund(bookingId) {
        const booking = await Booking.findOne({ seqId: Number(bookingId) });
        if (!booking) throw new Error('Rezervasyon bulunamadı.');

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                await Booking.updateOne({ _id: booking._id }, { status: 'İptal Edildi' }, { session });
                if (booking.status === 'Ödendi') {
                    await User.updateOne({ _id: booking.user }, { $inc: { balance: booking.price } }, { session });
                    await Transaction.create([{
                        user: booking.user, type: 'İade', amount: booking.price,
                        details: `${booking.destination} yolculuğu iptal iadesi`,
                    }], { session });
                }
            });
        } finally {
            session.endSession();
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
