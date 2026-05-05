const express = require('express');
const AdminController = require('../controllers/admin.controller');
const { adminMiddleware } = require('../middleware/admin.middleware');
const { validate } = require('../middleware/validate.middleware');
const { promoteSchema } = require('../validators/admin.validator');
const asyncHandler = require('../utils/asyncHandler');
const { authMiddleware } = require('../middleware/auth.middleware');
const UserRepository = require('../repositories/user.repository');

const router = express.Router();

// Kullanıcı Yönetimi
router.get('/users', adminMiddleware, AdminController.getUsers);
router.delete('/users/:id', adminMiddleware, AdminController.deleteUser);
router.delete('/drivers/:id', adminMiddleware, AdminController.deleteDriver);

// Rezervasyon Yönetimi
router.get('/all-bookings', adminMiddleware, AdminController.getAllBookings);

// Sistem Araçları
router.post('/cleanup-drivers', adminMiddleware, AdminController.cleanupDrivers);
router.post('/fix-prices', adminMiddleware, AdminController.updatePrices);
router.post('/test-email', adminMiddleware, AdminController.testEmail);
router.post('/promote', adminMiddleware, validate({ body: promoteSchema }), AdminController.promoteUser);

// Profil Güncelleme (Auth katmanında da olabilir)
router.patch('/users/:id', authMiddleware, asyncHandler(async (req, res) => {
    if (req.user.role !== 'admin' && req.user.id != req.params.id) {
        return res.status(403).json({ error: 'Yetkisiz işlem.' });
    }
    const success = await UserRepository.update(req.params.id, req.body);
    if (success) res.json({ success: true, message: 'Profil güncellendi.' });
    else res.status(400).json({ success: false, error: 'Güncelleme başarısız.' });
}));

module.exports = router;
