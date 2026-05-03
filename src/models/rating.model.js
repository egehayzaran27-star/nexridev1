const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const RatingSchema = new Schema({
  seqId:   { type: Number, unique: true, index: true },
  booking: { type: Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  driver:  { type: Schema.Types.ObjectId, ref: 'Driver', required: true, index: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true },
  score:   { type: Number, required: true, min: 0, max: 5 },
}, {
  timestamps: true,
});

// Auto-increment seqId
RatingSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('rating');
  }
});

RatingSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    bookingId: o.booking,
    driverId: o.driver,
    userId: o.user,
    score: o.score,
    createdAt: o.createdAt,
  };
});

module.exports = model('Rating', RatingSchema);
