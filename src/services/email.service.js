const nodemailer = require('nodemailer');
const env = require('../config/env');
const logger = require('../utils/logger');

if (!env.EMAIL_USER || !env.EMAIL_PASS) {
    logger.warn('EMAIL_USER veya EMAIL_PASS eksik — e-posta gönderimi devre dışı.');
}

const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
        user: env.EMAIL_USER,
        pass: env.EMAIL_PASS,
    },
    // TLS sertifika doğrulaması Gmail için zorunlu — rejectUnauthorized:false KALDIRILDI
});

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

async function sendVerificationEmail(toEmail, code, subject = 'NexRide — Doğrulama Kodu') {
    if (!env.isProd) {
        // Geliştirme ortamında kodu konsola da yaz
        logger.debug(`🔑 Doğrulama kodu (${toEmail}): ${code}`);
    }

    try {
        await transporter.sendMail({
            from: `"NexRide" <${env.EMAIL_USER}>`,
            to: toEmail,
            subject,
            html: `<div style="padding:20px;"><h3>NexRide Doğrulama Kodu</h3><h1>${escapeHtml(code)}</h1></div>`,
        });
        logger.info(`E-posta gönderildi: ${toEmail}`);
    } catch (err) {
        logger.error('E-posta gönderim hatası', { to: toEmail, err: err.message });
        throw err;
    }
}

async function sendNotificationEmail(toEmail, subject, htmlContent) {
    try {
        const info = await transporter.sendMail({
            from: `"NexRide" <${env.EMAIL_USER}>`,
            to: toEmail,
            subject,
            html: htmlContent,
        });
        logger.info(`Bildirim e-postası: ${info.messageId}`, { to: toEmail });
        return info;
    } catch (err) {
        logger.error('Bildirim e-postası hatası', { to: toEmail, err: err.message });
        throw err;
    }
}

module.exports = { sendVerificationEmail, sendNotificationEmail };
