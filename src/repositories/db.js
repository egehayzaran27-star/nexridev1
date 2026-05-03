const path = require('path');
const Database = require('better-sqlite3');

/**
 * Tek SQLite bağlantısı. Tüm repository'ler bu modülü import etmeli.
 * Şema kurulumu user-db.js içinde yapılmaktadır (ileride buraya taşınacak).
 */
const dbPath = process.env.DATABASE_PATH || path.resolve(__dirname, '../../sqlite.db');
const db = new Database(dbPath);

db.pragma('journal_mode = DELETE'); // Docker uyumluluğu
db.pragma('foreign_keys = ON');

module.exports = db;
