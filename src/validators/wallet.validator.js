const Joi = require('joi');

const sendEmailSchema = Joi.object({
    email: Joi.string().email().required(),
});

const depositSchema = Joi.object({
    userId: Joi.number().integer().positive().required(),
    amount: Joi.number().positive().max(100000).required(),
    code: Joi.string().length(6).pattern(/^\d+$/).required(),
});

const paySchema = Joi.object({
    userId: Joi.number().integer().positive().required(),
    bookingId: Joi.number().integer().positive().required(),
    method: Joi.string().valid('Wallet', 'Cash', 'Card').required(),
    code: Joi.when('method', {
        is: 'Wallet',
        then: Joi.string().length(6).pattern(/^\d+$/).required(),
        otherwise: Joi.optional(),
    }),
});

const tipSchema = Joi.object({
    userId: Joi.number().integer().positive().required(),
    bookingId: Joi.number().integer().positive().required(),
    amount: Joi.number().positive().max(10000).required(),
});

const userIdParam = Joi.object({
    userId: Joi.number().integer().positive().required(),
});

module.exports = { sendEmailSchema, depositSchema, paySchema, tipSchema, userIdParam };
