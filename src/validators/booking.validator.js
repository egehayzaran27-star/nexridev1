const Joi = require('joi');

const createBookingSchema = Joi.object({
    userId: Joi.number().integer().positive().required(),
    driverId: Joi.number().integer().positive().allow(null),
    pickupLocation: Joi.string().max(255).allow('', null),
    destination: Joi.string().max(255).required(),
    price: Joi.number().min(0).required(),
    distance: Joi.number().min(0).optional(),
    duration: Joi.number().min(0).optional(),
    paymentMethod: Joi.string().valid('Wallet', 'Cash', 'Card').optional(),
}).unknown(true); // Servis ek alanlar bekleyebilir

const updateStatusSchema = Joi.object({
    status: Joi.string()
        .valid('Bekliyor', 'Onaylandı', 'Yolda', 'Tamamlandı', 'İptal Edildi', 'Ödendi')
        .required(),
});

const idParam = Joi.object({
    id: Joi.number().integer().positive().required(),
});

const userIdParam = Joi.object({
    userId: Joi.number().integer().positive().required(),
});

const ratingSchema = Joi.object({
    bookingId: Joi.number().integer().positive().required(),
    driverId: Joi.number().integer().positive().required(),
    userId: Joi.number().integer().positive().required(),
    score: Joi.number().integer().min(1).max(5).required(),
    comment: Joi.string().max(500).allow('', null).optional(),
});

module.exports = { createBookingSchema, updateStatusSchema, idParam, userIdParam, ratingSchema };
