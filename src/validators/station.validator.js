const Joi = require('joi');

const createStationSchema = Joi.object({
    name: Joi.string().max(255).required(),
    lat: Joi.number().required(),
    lng: Joi.number().required(),
    address: Joi.string().max(500).allow('', null).optional(),
    phone: Joi.string().max(20).allow('', null).optional(),
});

module.exports = { createStationSchema };
