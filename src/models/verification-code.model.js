const { Schema, model } = require('mongoose');

const VerificationCodeSchema = new Schema({
  email:     { type: String, required: true, unique: true, lowercase: true, trim: true },
  code:      { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }, // TTL index — süresi dolunca MongoDB otomatik siler
});

module.exports = model('VerificationCode', VerificationCodeSchema);
