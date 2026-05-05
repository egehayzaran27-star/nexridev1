/**
 * Faz 3.2 — VerificationCode + Faz 3.3 — User repository Mongoose'a geçti.
 * WalletRepository içindeki code yönetimi buraya taşındı.
 */
const bcrypt = require('bcryptjs');
const { User, VerificationCode, Driver } = require('../models');

class UserRepository {
    // ── Kullanıcı CRUD ────────────────────────────────────────────────────

    async findById(id) {
        const doc = await User.findOne({ seqId: Number(id) });
        return doc ? doc.toJSON() : null;
    }

    async findByEmail(email) {
        // password dahil — auth akışı için
        const doc = await User.findOne({ email: email.toLowerCase().trim() });
        if (!doc) return null;
        const obj = doc.toObject();
        return { ...doc.toJSON(), password: obj.password };
    }

    async findRaw(id) {
        // ObjectId döner — iç kullanım (wallet transaction'ları için)
        return User.findOne({ seqId: Number(id) });
    }

    async create(userData) {
        const { firstName, lastName, email, tcNo, password, phone, location } = userData;
        const salt   = await bcrypt.genSalt(10);
        const hashed = await bcrypt.hash(password, salt);
        try {
            console.log(`[UserRepository] Kayıt denemesi: ${email}`);
            const doc = await User.create({
                firstName, lastName, tcNo: tcNo || null,
                email: email.toLowerCase().trim(),
                password: hashed, phone: phone || null, location: location || null,
            });
            console.log(`[UserRepository] Kayıt başarılı: ${email} (ID: ${doc.seqId})`);
            return { success: true, id: doc.seqId };
        } catch (err) {
            console.error(`[UserRepository] Kayıt hatası (${email}):`, err.message);
            if (err.code === 11000) {
                if (err.keyPattern?.email) return { success: false, error: 'Bu e-posta adresi zaten kullanımda.' };
                if (err.keyPattern?.tcNo)  return { success: false, error: 'Bu TC Kimlik numarası zaten kayıtlı.' };
                return { success: false, error: 'Bu kullanıcı zaten mevcut.' };
            }
            throw err;
        }
    }

    async checkCredentials(email, password) {
        const raw = await User.findOne({ email: email.toLowerCase().trim() });
        if (!raw) return { success: false, error: 'E-posta veya şifre hatalı.' };

        const ok = await bcrypt.compare(password, raw.password);
        if (!ok)  return { success: false, error: 'E-posta veya şifre hatalı.' };

        // lastLogin güncelle
        await User.updateOne({ _id: raw._id }, { lastLogin: new Date() });

        const driverRecord = await Driver.findOne({ user: raw._id }).select('seqId').lean();
        return { success: true, user: { ...raw.toJSON(), isDriver: !!driverRecord } };
    }

    async update(id, data) {
        const { firstName, lastName, location, phone } = data;
        const result = await User.updateOne({ seqId: Number(id) }, { firstName, lastName, location, phone });
        return result.modifiedCount > 0;
    }

    async updatePassword(id, oldPassword, newPassword) {
        const raw = await User.findOne({ seqId: Number(id) });
        if (!raw) return { success: false, error: 'Kullanıcı bulunamadı.' };

        const ok = await bcrypt.compare(oldPassword, raw.password);
        if (!ok) return { success: false, error: 'Eski şifre hatalı.' };

        const hashed = await bcrypt.hash(newPassword, 10);
        await User.updateOne({ _id: raw._id }, { password: hashed });
        return { success: true, message: 'Şifre güncellendi.' };
    }

    async delete(id) {
        const result = await User.deleteOne({ seqId: Number(id) });
        return result.deletedCount > 0;
    }

    async findAll() {
        const docs = await User.find().sort({ createdAt: -1 });
        return docs.map((d) => d.toJSON());
    }

    async search(term) {
        const re = new RegExp(term, 'i');
        const docs = await User.find({
            $or: [{ firstName: re }, { lastName: re }, { email: re }, { tcNo: re }],
        }).sort({ createdAt: -1 });
        return docs.map((d) => d.toJSON());
    }

    // ── VerificationCode (Faz 3.2) ────────────────────────────────────────

    async saveCode(email, code, expiresAt) {
        // expiresAt: ms timestamp (SQLite uyumlu) veya Date
        const expDate = expiresAt instanceof Date ? expiresAt : new Date(Number(expiresAt));
        await VerificationCode.findOneAndUpdate(
            { email: email.toLowerCase().trim() },
            { code, expiresAt: expDate },
            { upsert: true, new: true }
        );
    }

    async getCode(email) {
        const doc = await VerificationCode.findOne({ email: email.toLowerCase().trim() }).lean();
        if (!doc) return null;
        return { email: doc.email, code: doc.code, expires_at: doc.expiresAt.getTime() };
    }

    async updateRole(id, role) {
        const result = await User.updateOne({ seqId: Number(id) }, { role });
        return result.modifiedCount > 0;
    }

    async deleteCode(email) {
        await VerificationCode.deleteOne({ email: email.toLowerCase().trim() });
    }
}

module.exports = new UserRepository();
