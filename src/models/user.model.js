const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const UserSchema = new Schema({
  seqId:      { type: Number, unique: true, index: true },
  firstName:  { type: String, required: true, trim: true },
  lastName:   { type: String, required: true, trim: true },
  email:      { type: String, required: true, unique: true, lowercase: true, trim: true },
  tcNo:       { type: String, unique: true, sparse: true },
  password:   { type: String, required: true },
  phone:      { type: String, default: null },
  location:   { type: String, default: null },
  balance:    { type: Number, default: 0 },
  role:       { type: String, default: 'user', enum: ['user', 'passenger', 'driver', 'admin'] },
  lastLogin:  { type: Date, default: null },
}, {
  timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

// Auto-increment seqId
UserSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('user');
  }
});

/**
 * toJSON: API cevaplarında `id` olarak seqId döner.
 * _id, password, __v, seqId gizlenir — mobil uyumluluk korunur.
 */
UserSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    firstName: o.firstName,
    lastName: o.lastName,
    email: o.email,
    tcNo: o.tcNo,
    phone: o.phone,
    location: o.location,
    balance: o.balance,
    role: o.role,
    lastLogin: o.lastLogin,
    createdAt: o.createdAt,
    created_at: o.createdAt, // Legacy uyumluluk
    updatedAt: o.updatedAt,
  };
});

module.exports = model('User', UserSchema);
