/**
 * Merkezi env okuma + doğrulama (Joi).
 * server.js en başta require etmeli; eksik/yanlış env varsa fail-fast.
 */
require('dotenv').config();

const Joi = require('joi');

const parseOrigins = (raw) =>
    !raw ? [] : raw.split(',').map((s) => s.trim()).filter(Boolean);

const schema = Joi.object({
    NODE_ENV: Joi.string()
        .valid('development', 'test', 'staging', 'production')
        .default('development'),
    PORT: Joi.number().integer().min(0).max(65535).default(3001),
    LOG_LEVEL: Joi.string()
        .valid('error', 'warn', 'info', 'http', 'verbose', 'debug', 'silly')
        .default('info'),
    LOG_DIR: Joi.string().default('logs'),

    JWT_SECRET: Joi.string().min(32).required(),
    JWT_EXPIRES_IN: Joi.string()
        .pattern(/^\d+(ms|s|m|h|d|w|y)?$/)
        .default('24h'),
    REFRESH_TOKEN_SECRET: Joi.string().min(32).optional(),
    REFRESH_TOKEN_EXPIRES_IN: Joi.string()
        .pattern(/^\d+(ms|s|m|h|d|w|y)?$/)
        .default('30d'),

    EMAIL_USER: Joi.string().email().allow('').default(''),
    EMAIL_PASS: Joi.string().allow('').default(''),

    ALLOWED_ORIGINS: Joi.string().allow('').default(''),

    MONGO_URI: Joi.string()
        .pattern(/^mongodb(\+srv)?:\/\//)
        .required(),

    LOCAL_OSRM_URL: Joi.string().uri().allow('').default(''),

    REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).allow('').default(''),

    DISPATCH_OFFER_TIMEOUT_MS: Joi.number().integer().min(1000).max(120000).default(30000),
    DISPATCH_MAX_CANDIDATES: Joi.number().integer().min(1).max(20).default(5),

    IYZICO_API_KEY: Joi.string().allow('').default(''),
    IYZICO_SECRET: Joi.string().allow('').default(''),
    IYZICO_BASE_URL: Joi.string().uri().allow('').default(''),

    EXPO_ACCESS_TOKEN: Joi.string().allow('').default(''),

    SENTRY_DSN: Joi.string().uri().allow('').default(''),
})
    .unknown(true)
    .custom((value, helpers) => {
        if (value.NODE_ENV === 'production') {
            const prodRequired = [];
            if (value.JWT_SECRET.length < 64) {
                prodRequired.push('JWT_SECRET (production için min 64 karakter)');
            }
            if (!value.ALLOWED_ORIGINS) {
                prodRequired.push('ALLOWED_ORIGINS (production için zorunlu)');
            }
            if (prodRequired.length) {
                return helpers.error('any.custom', {
                    message: prodRequired.join(', '),
                });
            }
        }
        return value;
    }, 'production guard');

const { value, error } = schema.validate(process.env, {
    abortEarly: false,
    stripUnknown: false,
});

if (error) {
    // eslint-disable-next-line no-console
    console.error('[env] Geçersiz env:');
    error.details.forEach((d) => {
        // eslint-disable-next-line no-console
        console.error(`  - ${d.message}`);
    });
    process.exit(1);
}

const OPTIONAL_WARN = ['EMAIL_USER', 'EMAIL_PASS'];
OPTIONAL_WARN.forEach((k) => {
    if (!value[k]) {
        // eslint-disable-next-line no-console
        console.warn(`[env] Uyarı: ${k} tanımlı değil — ilgili özellik devre dışı kalabilir.`);
    }
});

const env = {
    NODE_ENV: value.NODE_ENV,
    PORT: value.PORT,
    LOG_LEVEL: value.LOG_LEVEL,
    LOG_DIR: value.LOG_DIR,

    JWT_SECRET: value.JWT_SECRET,
    JWT_EXPIRES_IN: value.JWT_EXPIRES_IN,
    REFRESH_TOKEN_SECRET: value.REFRESH_TOKEN_SECRET || value.JWT_SECRET,
    REFRESH_TOKEN_EXPIRES_IN: value.REFRESH_TOKEN_EXPIRES_IN,

    EMAIL_USER: value.EMAIL_USER,
    EMAIL_PASS: value.EMAIL_PASS,

    ALLOWED_ORIGINS: parseOrigins(value.ALLOWED_ORIGINS),

    MONGO_URI: value.MONGO_URI,

    LOCAL_OSRM_URL: value.LOCAL_OSRM_URL,

    REDIS_URL: value.REDIS_URL,

    DISPATCH_OFFER_TIMEOUT_MS: value.DISPATCH_OFFER_TIMEOUT_MS,
    DISPATCH_MAX_CANDIDATES: value.DISPATCH_MAX_CANDIDATES,

    IYZICO_API_KEY: value.IYZICO_API_KEY,
    IYZICO_SECRET: value.IYZICO_SECRET,
    IYZICO_BASE_URL: value.IYZICO_BASE_URL,

    EXPO_ACCESS_TOKEN: value.EXPO_ACCESS_TOKEN,

    SENTRY_DSN: value.SENTRY_DSN,
};

env.isProd = env.NODE_ENV === 'production';
env.isDev = env.NODE_ENV === 'development';
env.isTest = env.NODE_ENV === 'test';

module.exports = env;
