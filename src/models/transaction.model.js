const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const TransactionSchema = new Schema({
  seqId:   { type: Number, unique: true, index: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  type:    { type: String, required: true },  // 'Yükleme', 'Ödeme', 'Transfer Giden', 'Transfer Gelen', 'Bahşiş', 'İade', 'Yolculuk Kazancı', 'Bahşiş Kazancı'
  amount:  { type: Number, required: true },
  details: { type: String, default: null },
}, {
  timestamps: true,
});

// Auto-increment seqId
TransactionSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('transaction');
  }
});

TransactionSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    userId: o.user,
    type: o.type,
    amount: o.amount,
    details: o.details,
    created_at: o.createdAt, // Legacy uyumluluk
    createdAt: o.createdAt,
  };
});

module.exports = model('Transaction', TransactionSchema);
