#!/usr/bin/env node
/**
 * SQLite → MongoDB Veri Migrasyonu
 * Kullanım: node scripts/migrate-sqlite-to-mongo.js [--dry]
 * --dry: Sadece sayıları göster, yazma yapma.
 * Idempotent: Tekrar çalışırsa upsert ile günceller.
 */
require('../src/config/env');
const path = require('path');
const Database = require('better-sqlite3');
const mongoose = require('mongoose');
const { User, Driver, Booking, Rating, Transaction, Notification, FavoriteAddress, VerificationCode } = require('../src/models');
const { Counter } = require('../src/models/_counter.model');

const DRY = process.argv.includes('--dry');
const DB_PATH = path.resolve(__dirname, '../sqlite.pre-mongoose.db');

const log = {
  info: (...a) => console.log('\x1b[36m[INFO]\x1b[0m', ...a),
  ok:   (...a) => console.log('\x1b[32m[OK]\x1b[0m', ...a),
  warn: (...a) => console.log('\x1b[33m[WARN]\x1b[0m', ...a),
  err:  (...a) => console.error('\x1b[31m[ERR]\x1b[0m', ...a),
};

async function syncCounter(name, val) {
  if (!val) return;
  await Counter.updateOne({ _id: name }, { $max: { seq: val } }, { upsert: true });
}

async function migrateTable(label, rows, Model, mapFn, counterName) {
  log.info(`${label}: ${rows.length} satır`);
  if (DRY) return;
  let ok = 0, skip = 0;
  for (const row of rows) {
    const mapped = await mapFn(row);
    if (!mapped) { skip++; continue; }
    await Model.updateOne({ seqId: row.id }, { $set: mapped }, { upsert: true });
    ok++;
  }
  const max = rows.reduce((m, r) => (r.id > m ? r.id : m), 0);
  if (counterName) await syncCounter(counterName, max);
  log.ok(`${label}: ${ok} upsert, ${skip} atlandı, counter→${max}`);
}

(async () => {
  log.info(`Mod: ${DRY ? 'DRY RUN' : 'GERÇEK MİGRASYON'}`);
  const sqlite = new Database(DB_PATH, { readonly: true });
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  log.ok('MongoDB bağlandı');

  // 1) Users
  await migrateTable('Users', sqlite.prepare('SELECT * FROM users').all(), User, (u) => ({
    seqId: u.id, firstName: u.firstName, lastName: u.lastName,
    email: u.email.toLowerCase().trim(), tcNo: u.tcNo || null,
    password: u.password, phone: u.phone || null, location: u.location || null,
    balance: u.balance || 0, role: u.role || 'user',
    lastLogin: u.last_login ? new Date(u.last_login) : null,
    createdAt: u.created_at ? new Date(u.created_at) : new Date(),
  }), 'user');

  // 2) Drivers
  await migrateTable('Drivers', sqlite.prepare('SELECT * FROM drivers').all(), Driver, async (d) => {
    const userDoc = d.userId ? await User.findOne({ seqId: d.userId }).select('_id').lean() : null;
    if (!userDoc) { log.warn(`Driver ${d.id} için kullanıcı bulunamadı — atlanıyor`); return null; }
    const lat = d.lat || null, lng = d.lng || null;
    return {
      seqId: d.id, user: userDoc._id, name: d.name,
      carModel: d.carModel, plate: d.plate, lat, lng,
      location: (lat && lng) ? { type: 'Point', coordinates: [lng, lat] } : { type: 'Point', coordinates: [0, 0] },
      isAvailable: !!d.is_available,
    };
  }, 'driver');

  // 3) Bookings
  await migrateTable('Bookings', sqlite.prepare('SELECT * FROM bookings').all(), Booking, async (b) => {
    const userDoc = b.userId ? await User.findOne({ seqId: b.userId }).select('_id').lean() : null;
    const driverDoc = b.driverId ? await Driver.findOne({ seqId: b.driverId }).select('_id').lean() : null;
    return {
      seqId: b.id, user: userDoc?._id || null, driver: driverDoc?._id || null,
      destination: b.destination, pickupLocation: b.pickupLocation || null,
      bookingDate: b.bookingDate || b.created_at || new Date().toISOString(),
      price: b.price || 0, tip: b.tip || 0, status: b.status || 'Bekliyor',
      createdAt: b.created_at ? new Date(b.created_at) : new Date(),
    };
  }, 'booking');

  // 4) Ratings
  await migrateTable('Ratings', sqlite.prepare('SELECT * FROM ratings').all(), Rating, async (r) => {
    const bDoc = r.bookingId ? await Booking.findOne({ seqId: r.bookingId }).select('_id').lean() : null;
    const dDoc = r.driverId ? await Driver.findOne({ seqId: r.driverId }).select('_id').lean() : null;
    const uDoc = r.userId ? await User.findOne({ seqId: r.userId }).select('_id').lean() : null;
    if (!bDoc || !dDoc || !uDoc) { log.warn(`Rating ${r.id} ref eksik — atlandı`); return null; }
    return { seqId: r.id, booking: bDoc._id, driver: dDoc._id, user: uDoc._id, score: r.score,
      createdAt: r.created_at ? new Date(r.created_at) : new Date() };
  }, 'rating');

  // 5) Transactions
  await migrateTable('Transactions', sqlite.prepare('SELECT * FROM transactions').all(), Transaction, async (t) => {
    const uDoc = t.userId ? await User.findOne({ seqId: t.userId }).select('_id').lean() : null;
    if (!uDoc) { log.warn(`Transaction ${t.id} user yok — atlandı`); return null; }
    return { seqId: t.id, user: uDoc._id, type: t.type, amount: t.amount, details: t.details || null,
      createdAt: t.created_at ? new Date(t.created_at) : new Date() };
  }, 'transaction');

  // 6) Notifications
  await migrateTable('Notifications', sqlite.prepare('SELECT * FROM notifications').all(), Notification, async (n) => {
    const uDoc = n.userId ? await User.findOne({ seqId: n.userId }).select('_id').lean() : null;
    if (!uDoc) return null;
    return { seqId: n.id, user: uDoc._id, message: n.message, isRead: n.is_read === 1,
      createdAt: n.created_at ? new Date(n.created_at) : new Date() };
  }, 'notification');

  // 7) Favorite Addresses
  await migrateTable('Favorites', sqlite.prepare('SELECT * FROM favorite_addresses').all(), FavoriteAddress, async (f) => {
    const uDoc = f.userId ? await User.findOne({ seqId: f.userId }).select('_id').lean() : null;
    if (!uDoc) return null;
    return { seqId: f.id, user: uDoc._id, label: f.label, address: f.address, lat: f.lat || null, lng: f.lng || null };
  }, 'favorite_address');

  // 8) Verification Codes (TTL — süresi dolmuşları atla)
  const vcRows = sqlite.prepare('SELECT * FROM verification_codes').all();
  log.info(`VerificationCodes: ${vcRows.length} satır`);
  if (!DRY) {
    let ok = 0;
    for (const v of vcRows) {
      if (v.expires_at && v.expires_at < Date.now()) continue;
      await VerificationCode.updateOne({ email: v.email.toLowerCase().trim() },
        { $set: { email: v.email.toLowerCase().trim(), code: v.code, expiresAt: new Date(v.expires_at) } },
        { upsert: true });
      ok++;
    }
    log.ok(`VerificationCodes: ${ok} upsert`);
  }

  // Özet
  if (!DRY) {
    console.log('\nMongoDB belge sayıları:');
    console.table({
      users: await User.countDocuments(), drivers: await Driver.countDocuments(),
      bookings: await Booking.countDocuments(), ratings: await Rating.countDocuments(),
      transactions: await Transaction.countDocuments(), notifications: await Notification.countDocuments(),
      favorites: await FavoriteAddress.countDocuments(), verificationCodes: await VerificationCode.countDocuments(),
    });
  }

  sqlite.close();
  await mongoose.disconnect();
  log.ok('Bitti. Doğrulama: node scripts/verify-migration.js');
  process.exit(0);
})().catch((e) => { log.err(e.message); process.exit(1); });
