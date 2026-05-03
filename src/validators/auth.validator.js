const Joi = require('joi');

const loginSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(1).max(72).required(),
});

const registerSchema = Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().min(8).max(72).required(),
    firstName: Joi.string().trim().min(2).max(50).required(),
    lastName: Joi.string().trim().min(2).max(50).required(),
    tcNo: Joi.string().length(11).pattern(/^\d+$/).required(),
    role: Joi.string().valid('user', 'passenger', 'driver').default('user'),
});

module.exports = { loginSchema, registerSchema };
