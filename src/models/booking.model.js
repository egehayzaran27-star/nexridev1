const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const BookingSchema = new Schema({
  seqId:          { type: Number, unique: true, index: true },
  user:           { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  driver:         { type: Schema.Types.ObjectId, ref: 'Driver', default: null },
  destination:    { type: String, required: true },
  pickupLocation: { type: String, default: null },
  bookingDate:    { type: String, required: true },
  price:          { type: Number, required: true, min: 0, default: 0 },
  tip:            { type: Number, default: 0 },
  status:         {
    type: String,
    enum: ['Bekliyor', 'Onaylandı', 'Yolda', 'Tamamlandı', 'İptal Edildi', 'Ödendi'],
    default: 'Bekliyor',
    index: true,
  },
  // dispatch v2 — sıralı teklif state'i (multi-instance / restart'ta hydrate için).
  // status='Bekliyor' iken anlamlı; accept/cancel sonrası temizlenir.
  dispatch: {
    candidates:    { type: [Number], default: [] },   // sürücü seqId listesi
    currentIndex:  { type: Number, default: 0 },
    currentDriverId: { type: Number, default: null },
    offerExpiresAt:  { type: Date, default: null },
  },
}, {
  timestamps: true,
});

// Auto-increment seqId
BookingSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('booking');
  }
});

BookingSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    userId: o.user,
    driverId: o.driver,
    destination: o.destination,
    pickupLocation: o.pickupLocation,
    bookingDate: o.bookingDate,
    price: o.price,
    tip: o.tip,
    status: o.status,
    createdAt: o.createdAt,
    created_at: o.createdAt, // Legacy uyumluluk
  };
});

module.exports = model('Booking', BookingSchema);
