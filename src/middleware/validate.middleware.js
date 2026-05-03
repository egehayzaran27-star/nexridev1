const AppError = require('../utils/AppError');

/**
 * Joi şema doğrulama middleware'i.
 *   validate({ body: schema, params: schema, query: schema })
 *
 * Doğrulanmış veriyi req.body / req.params / req.query üzerine yazar.
 */
const validate = (schemas = {}) => (req, res, next) => {
    const targets = ['body', 'params', 'query'];
    const errors = [];

    for (const t of targets) {
        const schema = schemas[t];
        if (!schema) continue;

        const { value, error } = schema.validate(req[t], {
            abortEarly: false,
            stripUnknown: true,
            convert: true,
        });

        if (error) {
            errors.push(...error.details.map((d) => `${t}.${d.path.join('.')}: ${d.message}`));
        } else {
            req[t] = value;
        }
    }

    if (errors.length) {
        return next(AppError.badRequest('Geçersiz istek.', 'VALIDATION_ERROR', errors));
    }
    next();
};

module.exports = { validate };
