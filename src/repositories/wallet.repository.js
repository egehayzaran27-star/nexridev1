/**
 * Faz 3.6 — Wallet repository Mongoose'a geçti.
 * Tüm para işlemleri MongoDB ACID transaction + optimistic concurrency ile.
 */
const mongoose = require('mongoose');
const { User, Transaction, Booking, Driver } = require('../models');

class WalletRepository {

    async getBalance(userId) {
        const doc = await User.findOne({ seqId: Number(userId) }).select('balance').lean();
        return doc ? (doc.balance || 0) : 0;
    }

    async addBalance(userId, amount) {
        const amt = Number(amount);
        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const result = await User.updateOne(
                    { seqId: Number(userId) },
                    { $inc: { balance: amt } },
                    { session }
                );
                if (result.modifiedCount === 0) throw new Error('Kullanıcı bulunamadı.');
                const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean().session(session);
                await Transaction.create([{
                    user: user._id, type: 'Yükleme', amount: amt, details: 'Kredi Kartı ile Yükleme',
                }], { session });
            });
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        } finally {
            session.endSession();
        }
    }

    async transfer(fromUserId, toEmail, amount) {
        const amt = Number(amount);
        const sender   = await User.findOne({ seqId: Number(fromUserId) });
        const receiver = await User.findOne({ email: toEmail.toLowerCase().trim() });

        if (!sender)   return { success: false, error: 'Gönderici bulunamadı.' };
        if (!receiver) return { success: false, error: 'Alıcı e-posta adresi bulunamadı.' };
        if (sender.seqId === receiver.seqId) return { success: false, error: 'Kendinize para gönderemezsiniz.' };

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                // Optimistic: bakiye yeterliyse düş
                const r = await User.updateOne(
                    { _id: sender._id, balance: { $gte: amt } },
                    { $inc: { balance: -amt } },
                    { session }
                );
                if (r.modifiedCount === 0) throw new Error('Yetersiz bakiye.');
                await User.updateOne({ _id: receiver._id }, { $inc: { balance: amt } }, { session });
                await Transaction.create([
                    { user: sender._id,   type: 'Transfer Giden', amount: amt, details: `${receiver.email} adresine transfer` },
                    { user: receiver._id, type: 'Transfer Gelen', amount: amt, details: `${sender.email} adresinden transfer` },
                ], { session });
            });
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        } finally {
            session.endSession();
        }
    }

    async getTransactions(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return [];
        const docs = await Transaction.find({ user: user._id })
            .sort({ createdAt: -1 }).limit(5).lean();
        return docs.map((t) => ({
            id: t.seqId, type: t.type, amount: t.amount,
            details: t.details, created_at: t.createdAt,
        }));
    }

    async pay(userId, bookingId, method = 'Wallet') {
        const user    = await User.findOne({ seqId: Number(userId) });
        const booking = await Booking.findOne({ seqId: Number(bookingId) });

        if (!user)    return { success: false, error: 'Kullanıcı bulunamadı.' };
        if (!booking) return { success: false, error: 'Rezervasyon bulunamadı.' };
        if (booking.status === 'Ödendi') return { success: false, error: 'Bu yolculuk zaten ödenmiş.' };

        // Cüzdan ödemesi controller validator'ından 'Wallet' (yeni) veya 'Cüzdan' (eski) gelebilir.
        // Cash/Card için bakiye düşürülmez.
        const isWalletPayment = method === 'Wallet' || method === 'Cüzdan';

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                if (isWalletPayment) {
                    const r = await User.updateOne(
                        { _id: user._id, balance: { $gte: booking.price } },
                        { $inc: { balance: -booking.price } },
                        { session }
                    );
                    if (r.modifiedCount === 0) throw new Error(`Yetersiz bakiye. Mevcut: ₺${user.balance}`);
                }
                await Booking.updateOne({ _id: booking._id }, { status: 'Ödendi' }, { session });
                await Transaction.create([{
                    user: user._id, type: 'Ödeme', amount: booking.price,
                    details: `${booking.destination} yolculuğu ödemesi (${method})`,
                }], { session });
            });
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        } finally {
            session.endSession();
        }
    }

    async addTip(userId, bookingId, tipAmount) {
        const amt     = Number(tipAmount);
        if (amt <= 0) return { success: false, error: "Bahşiş miktarı 0'dan büyük olmalıdır." };

        const user    = await User.findOne({ seqId: Number(userId) });
        const booking = await Booking.findOne({ seqId: Number(bookingId) }).populate('driver', 'user');

        if (!user)              return { success: false, error: 'Kullanıcı bulunamadı.' };
        if (!booking)           return { success: false, error: 'Rezervasyon bulunamadı.' };
        if (String(booking.user) !== String(user._id)) return { success: false, error: 'Yetkisiz işlem.' };

        const session = await mongoose.startSession();
        try {
            await session.withTransaction(async () => {
                const r = await User.updateOne(
                    { _id: user._id, balance: { $gte: amt } },
                    { $inc: { balance: -amt } },
                    { session }
                );
                if (r.modifiedCount === 0) throw new Error('Yetersiz bakiye.');
                await Booking.updateOne({ _id: booking._id }, { $inc: { tip: amt } }, { session });
                await Transaction.create([{
                    user: user._id, type: 'Bahşiş', amount: amt,
                    details: `Rezervasyon #${booking.seqId} için bahşiş`,
                }], { session });
                // Tamamlanmış yolculuklarda bahşişi hemen sürücüye aktar
                if (['Tamamlandı', 'Ödendi'].includes(booking.status) && booking.driver?.user) {
                    await User.updateOne({ _id: booking.driver.user }, { $inc: { balance: amt } }, { session });
                    await Transaction.create([{
                        user: booking.driver.user, type: 'Bahşiş Kazancı', amount: amt,
                        details: `Rezervasyon #${booking.seqId} için bahşiş alındı`,
                    }], { session });
                }
            });
            return { success: true };
        } catch (err) {
            return { success: false, error: err.message };
        } finally {
            session.endSession();
        }
    }

    async getUnpaidBookings(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return [];
        const docs = await Booking.find({ user: user._id, status: 'Bekliyor', price: { $gt: 0 } }).lean();
        return docs.map((b) => ({ id: b.seqId, destination: b.destination, price: b.price }));
    }
}

module.exports = new WalletRepository();
