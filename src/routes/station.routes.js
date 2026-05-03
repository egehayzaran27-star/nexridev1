const express = require('express');
const router = express.Router();
const StationRepository = require('../repositories/station.repository');
const { adminMiddleware } = require('../middleware/admin.middleware');

/**
 * @route GET /api/stations
 * @desc Tüm taksi duraklarını getirir
 */
router.get('/', async (req, res, next) => {
    try {
        let stations = await StationRepository.getAll();
        if (stations.length === 0) {
            await StationRepository.seed();
            stations = await StationRepository.getAll();
        }
        res.json(stations);
    } catch (err) {
        next(err);
    }
});

/**
 * @route POST /api/stations
 * @desc Yeni bir taksi durağı ekler (Admin)
 */
router.post('/', adminMiddleware, async (req, res, next) => {
    try {
        const station = await StationRepository.create(req.body);
        res.status(201).json(station);
    } catch (err) {
        next(err);
    }
});

/**
 * @route DELETE /api/stations/:id
 * @desc Bir taksi durağını siler (Admin)
 */
router.delete('/:id', adminMiddleware, async (req, res, next) => {
    try {
        await StationRepository.delete(req.params.id);
        res.json({ success: true, message: 'Durak silindi.' });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
