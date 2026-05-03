const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const FavoriteAddressSchema = new Schema({
  seqId:   { type: Number, unique: true, index: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  label:   { type: String, required: true, trim: true },
  address: { type: String, required: true, trim: true },
  lat:     { type: Number, default: null },
  lng:     { type: Number, default: null },
});

// Auto-increment seqId
FavoriteAddressSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('favorite_address');
  }
});

FavoriteAddressSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    userId: o.user,
    label: o.label,
    address: o.address,
    lat: o.lat,
    lng: o.lng,
  };
});

module.exports = model('FavoriteAddress', FavoriteAddressSchema);
