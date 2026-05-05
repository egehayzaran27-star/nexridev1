const express = require('express');
const router = express.Router();
const StationRepository = require('../repositories/station.repository');
const { adminMiddleware } = require('../middleware/admin.middleware');
const { validate } = require('../middleware/validate.middleware');
const { createStationSchema } = require('../validators/station.validator');
const asyncHandler = require('../utils/asyncHandler');

/**
 * @route GET /api/stations
 * @desc Tüm taksi duraklarını getirir
 */
router.get('/', asyncHandler(async (req, res) => {
    let stations = await StationRepository.getAll();
    if (stations.length === 0) {
        await StationRepository.seed();
        stations = await StationRepository.getAll();
    }
    res.json(stations);
}));

/**
 * @route POST /api/stations
 * @desc Yeni bir taksi durağı ekler (Admin)
 */
router.post('/', adminMiddleware, validate({ body: createStationSchema }), asyncHandler(async (req, res) => {
    const station = await StationRepository.create(req.body);
    res.status(201).json(station);
}));

/**
 * @route DELETE /api/stations/:id
 * @desc Bir taksi durağını siler (Admin)
 */
router.delete('/:id', adminMiddleware, asyncHandler(async (req, res) => {
    await StationRepository.delete(req.params.id);
    res.json({ success: true, message: 'Durak silindi.' });
}));

module.exports = router;
