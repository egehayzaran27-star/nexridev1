const Joi = require('joi');

const routeSchema = Joi.object({
    start: Joi.object({
        latitude: Joi.number().required(),
        longitude: Joi.number().required(),
    }).required(),
    end: Joi.object({
        latitude: Joi.number().required(),
        longitude: Joi.number().required(),
    }).required(),
});

const routeQuerySchema = Joi.object({
    startLat: Joi.number().required(),
    startLng: Joi.number().required(),
    endLat: Joi.number().required(),
    endLng: Joi.number().required(),
});

const snapQuerySchema = Joi.object({
    lat: Joi.number().required(),
    lng: Joi.number().required(),
});

module.exports = { routeSchema, routeQuerySchema, snapQuerySchema };
