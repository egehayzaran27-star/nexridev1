#!/usr/bin/env node
/**
 * Migration doğrulama script'i.
 * SQLite ve MongoDB belge sayılarını karşılaştırır.
 * Kullanım: node scripts/verify-migration.js
 */
require('../src/config/env');
const path = require('path');
const Database = require('better-sqlite3');
const mongoose = require('mongoose');
const { User, Driver, Booking, Rating, Transaction, Notification, FavoriteAddress } = require('../src/models');
const { Counter } = require('../src/models/_counter.model');

const DB_PATH = path.resolve(__dirname, '../sqlite.pre-mongoose.db');

const log = {
  ok:   (...a) => console.log('\x1b[32m✅\x1b[0m', ...a),
  fail: (...a) => console.error('\x1b[31m❌\x1b[0m', ...a),
  info: (...a) => console.log('\x1b[36mℹ️ \x1b[0m', ...a),
};

(async () => {
  const sqlite = new Database(DB_PATH, { readonly: true });
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });

  const checks = [
    { label: 'Users',         sql: 'SELECT COUNT(*) as c FROM users',              mongo: () => User.countDocuments()           },
    { label: 'Drivers',       sql: 'SELECT COUNT(*) as c FROM drivers',            mongo: () => Driver.countDocuments()         },
    { label: 'Bookings',      sql: 'SELECT COUNT(*) as c FROM bookings',           mongo: () => Booking.countDocuments()        },
    { label: 'Ratings',       sql: 'SELECT COUNT(*) as c FROM ratings',            mongo: () => Rating.countDocuments()         },
    { label: 'Transactions',  sql: 'SELECT COUNT(*) as c FROM transactions',       mongo: () => Transaction.countDocuments()    },
    { label: 'Notifications', sql: 'SELECT COUNT(*) as c FROM notifications',      mongo: () => Notification.countDocuments()   },
    { label: 'Favorites',     sql: 'SELECT COUNT(*) as c FROM favorite_addresses', mongo: () => FavoriteAddress.countDocuments() },
  ];

  let allOk = true;
  console.log('\n── Migration Doğrulama ──────────────────────────\n');

  for (const { label, sql, mongo } of checks) {
    const sqlCount   = sqlite.prepare(sql).get().c;
    const mongoCount = await mongo();
    const ok         = sqlCount === mongoCount;
    if (!ok) allOk = false;
    const fn = ok ? log.ok : log.fail;
    fn(`${label.padEnd(14)} SQLite=${sqlCount}  MongoDB=${mongoCount}${ok ? '' : '  ← FARK VAR!'}`);
  }

  // Counter kontrolü
  console.log('\n── Counter Değerleri ────────────────────────────\n');
  const counterNames = ['user', 'driver', 'booking', 'rating', 'transaction', 'notification', 'favorite_address'];
  for (const name of counterNames) {
    const c = await Counter.findById(name);
    log.info(`${name.padEnd(18)} seq=${c?.seq ?? 'YOK'}`);
  }

  // Örnek kayıt kontrolü
  console.log('\n── Örnek Kayıt Kontrolü ─────────────────────────\n');
  const firstUser = await User.findOne({ seqId: 1 });
  if (firstUser) {
    const json = firstUser.toJSON();
    log.ok(`User seqId=1 → id=${json.id}, email=${json.email}`);
    if (json.password !== undefined) log.fail('toJSON password sızdırıyor!');
    if (json._id !== undefined)      log.fail('toJSON _id sızdırıyor!');
  } else {
    log.info('seqId=1 olan user yok (boş DB veya migration yapılmadı)');
  }

  console.log('\n' + '─'.repeat(50));
  if (allOk) log.ok('Tüm sayılar eşit. Migration başarılı!');
  else        log.fail('Bazı sayılar eşleşmiyor. migrate-sqlite-to-mongo.js tekrar çalıştırın.');

  sqlite.close();
  await mongoose.disconnect();
  process.exit(allOk ? 0 : 1);
})().catch((e) => { console.error(e.message); process.exit(1); });
