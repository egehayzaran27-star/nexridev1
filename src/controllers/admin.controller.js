const UserRepository    = require('../repositories/user.repository');
const BookingService    = require('../services/booking.service');
const DriverRepository  = require('../repositories/driver.repository');

class AdminController {
    async getUsers(req, res, next) {
        try {
            const { q } = req.query;
            const users = q ? await UserRepository.search(q) : await UserRepository.findAll();
            res.json(users);
        } catch (err) { next(err); }
    }

    async deleteUser(req, res, next) {
        try {
            const result = await UserRepository.delete(req.params.id);
            if (result) res.json({ success: true, message: 'Kullanıcı silindi.' });
            else res.status(404).json({ success: false, error: 'Kullanıcı bulunamadı.' });
        } catch (err) { next(err); }
    }

    async deleteDriver(req, res, next) {
        try {
            const result = await DriverRepository.delete(req.params.id);
            if (result) res.json({ success: true, message: 'Sürücü silindi ve rolü normale döndürüldü.' });
            else res.status(404).json({ success: false, error: 'Sürücü bulunamadı.' });
        } catch (err) { next(err); }
    }

    async getAllBookings(req, res, next) {
        try {
            const { page = 1, limit = 100 } = req.query;
            const offset = (page - 1) * limit;
            const [bookings, total] = await Promise.all([
                BookingService.getAll(parseInt(limit), offset),
                BookingService.countAll(),
            ]);
            res.json({ bookings, total, page: parseInt(page), totalPages: Math.ceil(total / limit) });
        } catch (err) { next(err); }
    }

    async updatePrices(req, res, next) {
        try {
            res.json({ success: true, message: 'Fiyatlar güncellendi.' });
        } catch (err) { next(err); }
    }

    async cleanupDrivers(req, res, next) {
        try {
            res.json({ success: true, message: 'Temizlik yapıldı.' });
        } catch (err) { next(err); }
    }

    async fixPrices(req, res, next) {
        try {
            res.json({ success: true, message: 'Fiyatlar güncellendi.' });
        } catch (err) { next(err); }
    }

    async testEmail(req, res, next) {
        try {
            res.json({ success: true, message: 'Test e-postası kuyruğa alındı.' });
        } catch (err) { next(err); }
    }

    async promoteUser(req, res, next) {
        try {
            const { userId } = req.body;
            const success = await UserRepository.updateRole(userId, 'admin');
            if (success) res.json({ success: true, message: 'Kullanıcı yetkilendirildi.' });
            else res.status(404).json({ success: false, error: 'Kullanıcı bulunamadı.' });
        } catch (err) { next(err); }
    }
}

module.exports = new AdminController();
