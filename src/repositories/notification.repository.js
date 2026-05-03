/**
 * Faz 3.1 — Notification repository Mongoose'a geçti.
 * user-db.js bağlantısı kesildi.
 */
const { Notification } = require('../models');
const { User }         = require('../models');

class NotificationRepository {
    /**
     * Kullanıcıya ait son 20 bildirimi getirir (yeniden eskiye)
     */
    async findByUserId(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return [];
        const docs = await Notification.find({ user: user._id })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean();
        return docs.map((n) => ({
            id: n.seqId, userId, message: n.message,
            is_read: n.isRead ? 1 : 0, isRead: n.isRead,
            created_at: n.createdAt, createdAt: n.createdAt,
        }));
    }

    /**
     * Yeni bildirim oluşturur
     */
    async create(userId, message) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return null;
        const doc = await Notification.create({ user: user._id, message });
        return { id: doc.seqId };
    }

    /**
     * Tekil bildirimi okundu işaretler (seqId ile)
     */
    async markAsRead(id) {
        const result = await Notification.updateOne({ seqId: Number(id) }, { isRead: true });
        return { changes: result.modifiedCount };
    }

    /**
     * Kullanıcının tüm bildirimlerini okundu işaretler
     */
    async markAllAsRead(userId) {
        const user = await User.findOne({ seqId: Number(userId) }).select('_id').lean();
        if (!user) return { changes: 0 };
        const result = await Notification.updateMany({ user: user._id, isRead: false }, { isRead: true });
        return { changes: result.modifiedCount };
    }
}

module.exports = new NotificationRepository();
