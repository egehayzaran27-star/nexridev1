const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const DriverSchema = new Schema({
  seqId:       { type: Number, unique: true, index: true },
  user:        { type: Schema.Types.ObjectId, ref: 'User', unique: true, sparse: true },
  name:        { type: String, required: true, trim: true },
  carModel:    { type: String, required: true, trim: true },
  plate:       { type: String, required: true, unique: true, trim: true },
  lat:         { type: Number, default: null },
  lng:         { type: Number, default: null },
  isAvailable: { type: Boolean, default: true },
  // GeoJSON — 2dsphere index
  location:    {
    type:        { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], default: [0, 0] }, // [lng, lat]
  },
  // Aşama 3.1 — Onboarding & onay
  // Default 'approved': eski kayıtlar migration'sız uyumlu kalsın; yeni
  // başvurularda controller 'pending' olarak yazıyor.
  approvalStatus: {
    type: String,
    enum: ['pending', 'approved', 'rejected', 'suspended'],
    default: 'approved',
    index: true,
  },
  rejectionReason: { type: String, default: null },
  approvedAt:      { type: Date, default: null },
  reviewedBy:      { type: Schema.Types.ObjectId, ref: 'User', default: null },
  // Ehliyet
  licenseNo:       { type: String, default: null, trim: true },
  licenseExpiry:   { type: Date, default: null },
  licenseClass:    { type: String, default: null, trim: true },
  // Araç ek bilgileri
  vehicleYear:     { type: Number, default: null },
  vehicleColor:    { type: String, default: null, trim: true },
  // Belge URL'leri — fs'e yazılıp path döner
  documents: {
    license:      { type: String, default: null }, // ehliyet fotoğrafı
    registration: { type: String, default: null }, // ruhsat fotoğrafı
    selfie:       { type: String, default: null }, // selfie / yüz doğrulama
  },
}, {
  timestamps: true,
});

// Geo index (Faz 3.4'te aktif olacak)
DriverSchema.index({ location: '2dsphere' });
// Koordinat bazlı sorgu için yedek index
DriverSchema.index({ lat: 1, lng: 1 });

// Auto-increment seqId
DriverSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('driver');
  }
  // lat/lng değiştiğinde GeoJSON'ı senkronize et
  if (this.isModified('lat') || this.isModified('lng')) {
    if (this.lat != null && this.lng != null) {
      this.location = { type: 'Point', coordinates: [this.lng, this.lat] };
    }
  }
});

DriverSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    name: o.name,
    carModel: o.carModel,
    plate: o.plate,
    lat: o.lat,
    lng: o.lng,
    isAvailable: o.isAvailable,
    userId: o.user,  // ObjectId veya populate edilmişse obje
    approvalStatus: o.approvalStatus,
    rejectionReason: o.rejectionReason,
    licenseNo: o.licenseNo,
    licenseExpiry: o.licenseExpiry,
    licenseClass: o.licenseClass,
    vehicleYear: o.vehicleYear,
    vehicleColor: o.vehicleColor,
    documents: o.documents,
    createdAt: o.createdAt,
  };
});

module.exports = model('Driver', DriverSchema);
