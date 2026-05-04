/**
 * Auto-increment counter koleksiyonu.
 * SQLite'taki AUTOINCREMENT yerine kullanılır.
 * Her koleksiyon için (_id = 'user', 'driver', vb.) bir sayaç tutar.
 */
const { Schema, model } = require('mongoose');

const CounterSchema = new Schema({
  _id: String,        // 'user', 'booking', 'driver', vb.
  seq: { type: Number, default: 0 },
});

const Counter = model('Counter', CounterSchema);

/**
 * Belirtilen isim için sonraki sıra numarasını atomik olarak alır.
 * @param {string} name - Counter adı (örn: 'user', 'booking')
 * @returns {Promise<number>} Sonraki sıra numarası
 */
async function nextSeq(name) {
  const doc = await Counter.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true }
  );
  return doc.seq;
}

module.exports = { Counter, nextSeq };
