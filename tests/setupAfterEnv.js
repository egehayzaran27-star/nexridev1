const mongoose = require('mongoose');

const TEST_MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27018/nexride_test?replicaSet=rs0&directConnection=true';

beforeAll(async () => {
    // Sadece henüz bağlı değilsek bağlan
    if (mongoose.connection.readyState === 0) {
        await mongoose.connect(TEST_MONGO_URI, {
            serverSelectionTimeoutMS: 5000,
        });
    }
});

afterAll(async () => {
    // Sadece test ortamında veritabanı temizliği (opsiyonel ama iyi olabilir)
    if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    }
});
