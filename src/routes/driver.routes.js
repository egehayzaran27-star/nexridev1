const express = require('express');
const DriverController = require('../controllers/driver.controller');
const { authMiddleware } = require('../middleware/auth.middleware');
const { adminMiddleware } = require('../middleware/admin.middleware');
const {
    validateApplication,
    validateDocument,
    validateReject,
} = require('../validators/driver.validator');

const router = express.Router();

// Tüm sürücüleri listele (Admin)
router.get('/', adminMiddleware, DriverController.getAll);

// Aşama 3.1 — Admin onboarding yönetimi
router.get('/applications', adminMiddleware, DriverController.listPending);
router.post('/:id/approve', adminMiddleware, DriverController.approve);
router.post('/:id/reject', adminMiddleware, validateReject, DriverController.reject);

// Herkese açık sürücü listesi
router.get('/available', authMiddleware, DriverController.getAvailable);

// Sürücüye özel işlemler
router.get('/me', authMiddleware, DriverController.getProfile);
router.get('/stats', authMiddleware, DriverController.getStats);
router.post('/become-driver', authMiddleware, DriverController.becomeDriver); // legacy
router.post('/apply', authMiddleware, validateApplication, DriverController.submitApplication);
router.post('/documents/:type', authMiddleware, validateDocument, DriverController.uploadDocument);
router.patch('/availability', authMiddleware, DriverController.toggleStatus);

// Wildcard route EN SONA — spesifik route'ları gölgelememesi için
router.get('/:id', authMiddleware, DriverController.getById);

module.exports = router;
