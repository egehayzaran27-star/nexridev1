const mongoose = require('mongoose');
const env = require('../config/env');
const logger = require('../utils/logger');

mongoose.set('strictQuery', true);

async function connect() {
  if (!env.MONGO_URI) throw new Error('MONGO_URI tanımlı değil');
  await mongoose.connect(env.MONGO_URI, {
    serverSelectionTimeoutMS: 10_000,
  });
  logger.info('✅ MongoDB bağlantısı başarılı');
}

async function disconnect() {
  await mongoose.disconnect();
  logger.info('MongoDB bağlantısı kapatıldı');
}

module.exports = { connect, disconnect, mongoose };
