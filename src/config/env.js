/**
 * Merkezi env okuma + doğrulama.
 * server.js en başta require etmeli; eksik env varsa fail-fast.
 */
require('dotenv').config();

const REQUIRED = ['JWT_SECRET', 'MONGO_URI'];
const OPTIONAL_WARN = ['EMAIL_USER', 'EMAIL_PASS'];

const missing = REQUIRED.filter((k) => !process.env[k] || !String(process.env[k]).trim());
if (missing.length) {
    // eslint-disable-next-line no-console
    console.error(`[env] Eksik zorunlu env: ${missing.join(', ')}`);
    process.exit(1);
}

OPTIONAL_WARN.forEach((k) => {
    if (!process.env[k]) {
        // eslint-disable-next-line no-console
        console.warn(`[env] Uyarı: ${k} tanımlı değil — ilgili özellik devre dışı kalabilir.`);
    }
});

const parseOrigins = (raw) => {
    if (!raw) return [];
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
};

const env = {
    NODE_ENV: process.env.NODE_ENV || 'development',
    PORT: parseInt(process.env.PORT, 10) || 3001,

    JWT_SECRET: process.env.JWT_SECRET,
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '24h',

    EMAIL_USER: process.env.EMAIL_USER || '',
    EMAIL_PASS: process.env.EMAIL_PASS || '',

    ALLOWED_ORIGINS: parseOrigins(process.env.ALLOWED_ORIGINS),

    LOCAL_OSRM_URL: process.env.LOCAL_OSRM_URL || '',

    MONGO_URI: process.env.MONGO_URI,
};

env.isProd = env.NODE_ENV === 'production';

module.exports = env;
