const { Schema, model } = require('mongoose');
const { nextSeq } = require('./_counter.model');

const NotificationSchema = new Schema({
  seqId:   { type: Number, unique: true, index: true },
  user:    { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  message: { type: String, required: true },
  isRead:  { type: Boolean, default: false },
}, {
  timestamps: true,
});

// Auto-increment seqId
NotificationSchema.pre('save', async function () {
  if (this.isNew && !this.seqId) {
    this.seqId = await nextSeq('notification');
  }
});

NotificationSchema.method('toJSON', function () {
  const o = this.toObject();
  return {
    id: o.seqId,
    userId: o.user,
    message: o.message,
    is_read: o.isRead ? 1 : 0,  // Legacy uyumluluk (SQLite integer)
    isRead: o.isRead,
    created_at: o.createdAt,     // Legacy uyumluluk
    createdAt: o.createdAt,
  };
});

module.exports = model('Notification', NotificationSchema);
