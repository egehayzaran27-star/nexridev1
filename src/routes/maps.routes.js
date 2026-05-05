const express = require('express');
const router = express.Router();
const mapsService = require('../services/maps.service');
const { validate } = require('../middleware/validate.middleware');
const asyncHandler = require('../utils/asyncHandler');
const { routeSchema, routeQuerySchema, snapQuerySchema } = require('../validators/maps.validator');

/**
 * @route POST /api/maps/route
 * @desc İki nokta arasındaki yol rotasını getirir (Mobil uyumlu)
 */
router.post('/route', validate({ body: routeSchema }), asyncHandler(async (req, res) => {
    const { start, end } = req.body;
    const route = await mapsService.getRoute(
        [parseFloat(start.latitude), parseFloat(start.longitude)],
        [parseFloat(end.latitude), parseFloat(end.longitude)]
    );
    res.json(route);
}));

/**
 * @route GET /api/maps/route
 */
router.get('/route', validate({ query: routeQuerySchema }), asyncHandler(async (req, res) => {
    const { startLat, startLng, endLat, endLng } = req.query;
    const route = await mapsService.getRoute(
        [parseFloat(startLat), parseFloat(startLng)],
        [parseFloat(endLat), parseFloat(endLng)]
    );
    res.json({ success: true, route });
}));

/**
 * @route GET /api/maps/snap
 * @desc Ham koordinatı en yakın yola kilitler
 */
router.get('/snap', validate({ query: snapQuerySchema }), asyncHandler(async (req, res) => {
    const { lat, lng } = req.query;
    const snapped = await mapsService.snapToRoad(parseFloat(lat), parseFloat(lng));
    res.json({ success: true, snapped });
}));

module.exports = router;
