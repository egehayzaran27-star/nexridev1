/**
 * Aşama 3.1 — Sürücü belge yükleme.
 *
 * Bağımlılıksız tasarım: multer/sharp kurmadan base64 alıp fs'e yazıyoruz.
 * Path konvansiyonu: uploads/drivers/{userSeqId}/{type}.{ext}
 *
 * Production'da bu yerel disk kalıcı olmayabilir — F4 sonrası S3/MinIO'ya
 * taşımak gerekecek. Şimdilik dev/staging için yeterli.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(process.cwd(), 'uploads', 'drivers');
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_EXT = {
    'image/jpeg': 'jpg',
    'image/png':  'png',
    'image/webp': 'webp',
};

function _ensureDir(p) {
    fs.mkdirSync(p, { recursive: true });
}

/**
 * base64 string'i diske yazar, public path döner. Hata durumunda { error }.
 */
function saveBase64Document({ userSeqId, type, contentBase64, mimeType }) {
    const ext = MIME_EXT[mimeType];
    if (!ext) return { error: 'UNSUPPORTED_MIME' };
    if (!['license', 'registration', 'selfie'].includes(type)) {
        return { error: 'INVALID_DOCUMENT_TYPE' };
    }

    // data:image/...;base64,XYZ → XYZ
    const stripped = contentBase64.replace(/^data:[^;]+;base64,/, '');
    let buf;
    try {
        buf = Buffer.from(stripped, 'base64');
    } catch {
        return { error: 'INVALID_BASE64' };
    }
    if (buf.length === 0) return { error: 'EMPTY_FILE' };
    if (buf.length > MAX_BYTES) return { error: 'FILE_TOO_LARGE' };

    const dir = path.join(ROOT, String(userSeqId));
    _ensureDir(dir);
    const filename = `${type}.${ext}`;
    const filePath = path.join(dir, filename);
    fs.writeFileSync(filePath, buf);

    // Web yolu (server.js statik klasör konfigürasyonuna bağlı; mevcut server
    // /uploads'u serve etmiyorsa F3.1 genişletmesinde eklenmeli).
    const url = `/uploads/drivers/${userSeqId}/${filename}`;
    return { url, bytes: buf.length };
}

module.exports = {
    saveBase64Document,
    ROOT,
    MAX_BYTES,
};
