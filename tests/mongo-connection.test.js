/**
 * MongoDB bağlantı ve model smoke testi.
 * 
 * Bu test MongoDB'nin çalıştığını, modellerin doğru oluştuğunu
 * ve transaction desteğinin aktif olduğunu doğrular.
 * 
 * Gereksinim: MongoDB replica set çalışıyor olmalı.
 * Docker: docker compose up -d mongo mongo-init
 */
const mongoose = require('mongoose');
const { User, Driver, Booking, Notification } = require('../src/models');
const { Counter } = require('../src/models/_counter.model');

const TEST_MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/nexride_test?replicaSet=rs0&directConnection=true';

beforeAll(async () => {
  await mongoose.connect(TEST_MONGO_URI, {
    serverSelectionTimeoutMS: 5_000,
  });
  // Test DB'yi temizle
  const collections = Object.keys(mongoose.connection.collections);
  for (const name of collections) {
    await mongoose.connection.collections[name].deleteMany({});
  }
});

afterAll(async () => {
  // Test koleksiyonlarını temizle
  const collections = Object.keys(mongoose.connection.collections);
  for (const name of collections) {
    await mongoose.connection.collections[name].deleteMany({});
  }
  await mongoose.disconnect();
});

describe('MongoDB Bağlantı Testi', () => {
  test('Mongo bağlantısı aktif olmalı', () => {
    expect(mongoose.connection.readyState).toBe(1); // 1 = connected
  });

  test('Replica set olarak çalışmalı (transaction desteği)', async () => {
    const admin = mongoose.connection.db.admin();
    const result = await admin.command({ replSetGetStatus: 1 });
    expect(result.ok).toBe(1);
    expect(result.set).toBe('rs0');
  });
});

describe('User Model', () => {
  test('Yeni kullanıcı oluşturulabilmeli (auto-increment seqId)', async () => {
    const user = await User.create({
      firstName: 'Test',
      lastName: 'Kullanıcı',
      email: 'test@nexride.com',
      tcNo: '12345678901',
      password: 'hashedpassword123',
    });

    expect(user.seqId).toBe(1);
    expect(user.email).toBe('test@nexride.com');
    expect(user.balance).toBe(0);
    expect(user.role).toBe('user');
  });

  test('toJSON id olarak seqId dönmeli', async () => {
    const user = await User.findOne({ email: 'test@nexride.com' });
    const json = user.toJSON();

    expect(json.id).toBe(user.seqId);
    expect(json.password).toBeUndefined();
    expect(json._id).toBeUndefined();
    expect(json.__v).toBeUndefined();
  });

  test('Aynı email ile tekrar kayıt duplicate key hatası vermeli', async () => {
    await expect(User.create({
      firstName: 'Duplikat',
      lastName: 'Test',
      email: 'test@nexride.com',
      tcNo: '99999999999',
      password: 'pass',
    })).rejects.toThrow();
  });

  test('findOne({ seqId }) ile bulunabilmeli', async () => {
    const user = await User.findOne({ seqId: 1 });
    expect(user).not.toBeNull();
    expect(user.email).toBe('test@nexride.com');
  });
});

describe('Counter Model', () => {
  test('Counter doğru artmalı', async () => {
    const counter = await Counter.findById('user');
    expect(counter).not.toBeNull();
    expect(counter.seq).toBeGreaterThanOrEqual(1);
  });
});

describe('Driver Model', () => {
  test('Sürücü oluşturulabilmeli', async () => {
    const user = await User.findOne({ seqId: 1 });
    const driver = await Driver.create({
      user: user._id,
      name: 'Test Sürücü',
      carModel: 'Toyota Corolla',
      plate: '06 TEST 01',
      lat: 39.925,
      lng: 32.8665,
    });

    expect(driver.seqId).toBe(1);
    expect(driver.isAvailable).toBe(true);
    // GeoJSON senkronizasyonu
    expect(driver.location.coordinates).toEqual([32.8665, 39.925]);
  });
});

describe('Booking Model', () => {
  test('Rezervasyon oluşturulabilmeli', async () => {
    const user = await User.findOne({ seqId: 1 });
    const driver = await Driver.findOne({ seqId: 1 });

    const booking = await Booking.create({
      user: user._id,
      driver: driver._id,
      destination: 'Kızılay',
      pickupLocation: 'Çankaya',
      bookingDate: new Date().toISOString(),
      price: 50,
    });

    expect(booking.seqId).toBe(1);
    expect(booking.status).toBe('Bekliyor');
    expect(booking.tip).toBe(0);
  });
});

describe('Notification Model', () => {
  test('Bildirim oluşturulabilmeli', async () => {
    const user = await User.findOne({ seqId: 1 });

    const notif = await Notification.create({
      user: user._id,
      message: 'Hoş geldiniz!',
    });

    expect(notif.seqId).toBe(1);
    expect(notif.isRead).toBe(false);

    // Legacy uyumluluk kontrolü
    const json = notif.toJSON();
    expect(json.is_read).toBe(0);
    expect(json.created_at).toBeDefined();
  });
});

describe('Transaction Desteği', () => {
  test('withTransaction ile atomik işlem yapılabilmeli', async () => {
    const session = await mongoose.startSession();

    await session.withTransaction(async () => {
      const user = await User.findOne({ seqId: 1 }).session(session);
      await User.updateOne(
        { _id: user._id },
        { $inc: { balance: 100 } },
        { session }
      );
    });

    session.endSession();

    const user = await User.findOne({ seqId: 1 });
    expect(user.balance).toBe(100);
  });

  test('Transaction rollback çalışmalı (hata durumunda)', async () => {
    const session = await mongoose.startSession();
    const userBefore = await User.findOne({ seqId: 1 });
    const balanceBefore = userBefore.balance;

    try {
      await session.withTransaction(async () => {
        await User.updateOne(
          { _id: userBefore._id },
          { $inc: { balance: -50 } },
          { session }
        );
        // Kasıtlı hata → rollback tetikle
        throw new Error('Kasıtlı hata — rollback test');
      });
    } catch (err) {
      // Beklenen hata
    }

    session.endSession();

    const userAfter = await User.findOne({ seqId: 1 });
    expect(userAfter.balance).toBe(balanceBefore); // Bakiye değişmemiş olmalı
  });
});
