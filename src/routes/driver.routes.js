const express = require('express');
const DriverController = require('../controllers/driver.controller');
const { authMiddleware } = require('../middleware/auth.middleware');
const { adminMiddleware } = require('../middleware/admin.middleware');

const router = express.Router();

// Tüm sürücüleri listele (Admin)
router.get('/', adminMiddleware, DriverController.getAll);

// Herkese açık sürücü listesi
router.get('/available', authMiddleware, DriverController.getAvailable);

// Sürücüye özel işlemler
router.get('/me', authMiddleware, DriverController.getProfile);
router.get('/stats', authMiddleware, DriverController.getStats);
router.post('/become-driver', authMiddleware, DriverController.becomeDriver);
router.patch('/availability', authMiddleware, DriverController.toggleStatus);

module.exports = router;
