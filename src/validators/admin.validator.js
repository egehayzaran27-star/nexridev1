const Joi = require('joi');

const promoteSchema = Joi.object({
    userId: Joi.number().integer().positive().required(),
});

module.exports = { promoteSchema };
