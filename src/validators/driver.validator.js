const Joi = require('joi');

const applicationSchema = Joi.object({
    name:           Joi.string().min(2).max(80).required(),
    carModel:       Joi.string().min(2).max(80).required(),
    plate:          Joi.string().min(4).max(16).required(),
    licenseNo:      Joi.string().min(4).max(40).required(),
    licenseExpiry:  Joi.date().iso().greater('now').required(),
    licenseClass:   Joi.string().max(10).default('B'),
    vehicleYear:    Joi.number().integer().min(1980).max(new Date().getFullYear() + 1).required(),
    vehicleColor:   Joi.string().min(2).max(30).required(),
}).unknown(false);

const documentSchema = Joi.object({
    contentBase64:  Joi.string().required(),
    mimeType:       Joi.string().valid('image/jpeg', 'image/png', 'image/webp').required(),
}).unknown(false);

const rejectSchema = Joi.object({
    reason: Joi.string().min(2).max(500).required(),
}).unknown(false);

function validate(schema) {
    return (req, res, next) => {
        const { value, error } = schema.validate(req.body, { abortEarly: false });
        if (error) {
            return res.status(400).json({
                success: false,
                code: 'VALIDATION_FAILED',
                errors: error.details.map((d) => d.message),
            });
        }
        req.body = value;
        next();
    };
}

module.exports = {
    applicationSchema,
    documentSchema,
    rejectSchema,
    validateApplication: validate(applicationSchema),
    validateDocument:    validate(documentSchema),
    validateReject:      validate(rejectSchema),
};
