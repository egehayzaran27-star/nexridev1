/**
 * dispatch v2.1 — sıralı teklif akışı, DB persist'li.
 *
 * State Booking belgesindeki `dispatch` alt-belgesinde tutulur (restart'ta hydrate).
 * In-memory `timers` Map yalnız timeout kontrolü için tutulur — bu instance'ta
 * teklifi başlatan / hydrate eden process'in zamanlayıcısıdır.
 *
 * Multi-instance not: her instance kendi timer'ını kurar; race olduğunda
 * `accept` / `decline` operasyonları DB-koşullu (`currentDriverId` kontrolü ile)
 * yazıldığı için kazanan tek olur. Ortak peerStore (F0.5) gelecekte timer
 * sahipliğini kilitle paylaşmak için kullanılabilir.
 */
const crypto = require('crypto');
const { Booking } = require('../models');
const { getStore } = require('./peerStore');
const env = require('../config/env');
const logger = require('../utils/logger');

const INSTANCE_ID = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
const LOCK_TTL_BUFFER_MS = 5000; // timer süresinin biraz üstünde tut, accept gecikmesi için

function _lockKey(bookingId) {
    return `dispatch:owner:${bookingId}`;
}

async function _tryAcquireLock(bookingId, ttlMs) {
    return getStore().setNX(_lockKey(bookingId), INSTANCE_ID, ttlMs);
}

async function _releaseLock(bookingId) {
    return getStore().release(_lockKey(bookingId), INSTANCE_ID);
}

const timers = new Map(); // bookingId(string) → { timer, io }

function _key(bookingId) {
    return String(bookingId);
}

function _clearTimer(bookingId) {
    const t = timers.get(_key(bookingId));
    if (t?.timer) clearTimeout(t.timer);
    timers.delete(_key(bookingId));
}

function _emitToDriver(io, driverSeqId, payload) {
    if (!io || driverSeqId == null) return;
    io.to(`driver-${driverSeqId}`).emit('booking:offer', payload);
}

function _emitNoDrivers(io, passengerSeqId, bookingId) {
    if (!io || passengerSeqId == null) return;
    io.to(`user-${passengerSeqId}`).emit('booking:no-drivers', { bookingId });
}

/**
 * Booking belgesini bookingId (seqId) ile bul.
 */
async function _loadBooking(bookingId) {
    return Booking.findOne({ seqId: Number(bookingId) }).populate('user', 'seqId');
}

/**
 * Mevcut adaya teklif gönder, timeout kur. Booking belgesindeki dispatch
 * alt-belgesini günceller; başkası daha önce kabul/decline ile state'i
 * değiştirmişse (race), kendi yazımı reddedilir (currentIndex match guard).
 */
async function _offerCurrent(bookingId, io) {
    const booking = await _loadBooking(bookingId);
    if (!booking) return;
    if (booking.status !== 'Bekliyor') {
        _clearTimer(bookingId);
        return;
    }
    const d = booking.dispatch || {};
    const candidate = d.candidates?.[d.currentIndex];
    if (candidate == null) {
        // Aday tükendi
        _clearTimer(bookingId);
        await _releaseLock(bookingId);
        await Booking.updateOne(
            { _id: booking._id },
            {
                'dispatch.currentDriverId': null,
                'dispatch.offerExpiresAt': null,
            }
        );
        _emitNoDrivers(io, booking.user?.seqId, booking.seqId);
        logger.info('dispatch: aday tükendi', { bookingId: booking.seqId });
        return;
    }

    const expiresAt = new Date(Date.now() + env.DISPATCH_OFFER_TIMEOUT_MS);
    // Koşullu yazım — başkası index'i ilerlettiyse bizimki overwrite etmesin.
    const updated = await Booking.findOneAndUpdate(
        {
            _id: booking._id,
            'dispatch.currentIndex': d.currentIndex,
            status: 'Bekliyor',
        },
        {
            'dispatch.currentDriverId': candidate,
            'dispatch.offerExpiresAt': expiresAt,
        },
        { returnDocument: 'after' }
    );
    if (!updated) {
        // Race — başkası ilerletti, kendi timer'ımızı temizle
        _clearTimer(bookingId);
        return;
    }

    _emitToDriver(io, candidate, {
        id: booking.seqId,
        bookingId: booking.seqId,
        passengerId: booking.user?.seqId,
        destination: booking.destination,
        pickupLocation: booking.pickupLocation,
        price: booking.price,
        bookingDate: booking.bookingDate,
        offerExpiresInMs: env.DISPATCH_OFFER_TIMEOUT_MS,
        offeredAt: Date.now(),
    });

    // Multi-instance: yalnız kilidi alan instance timer kurar (DB-koşullu update
    // zaten ikinci kez advance'ı engelliyor; bu, gereksiz spurious tetiklenmeyi
    // de keser).
    _clearTimer(bookingId);
    const acquired = await _tryAcquireLock(
        bookingId,
        env.DISPATCH_OFFER_TIMEOUT_MS + LOCK_TTL_BUFFER_MS
    );
    if (!acquired) {
        logger.debug('dispatch: kilit başkasında, timer atlanıyor', { bookingId, instance: INSTANCE_ID });
        return;
    }
    const timer = setTimeout(() => {
        _advance(bookingId, io, 'TIMEOUT').catch((err) => {
            logger.warn('dispatch: timeout advance hatası', { err: err.message, bookingId });
        });
    }, env.DISPATCH_OFFER_TIMEOUT_MS);
    timers.set(_key(bookingId), { timer, io });

    logger.info('dispatch: teklif gönderildi', {
        bookingId: booking.seqId,
        driverId: candidate,
        index: d.currentIndex,
        total: d.candidates.length,
    });
}

/**
 * Sıradakine geç — koşullu inkrement. `expectedDriverId` verilirse yalnız o anki
 * teklif sahibiyse ilerletir (geç kalan decline'ı geçersiz say).
 */
async function _advance(bookingId, io, reason, expectedDriverId = null) {
    const booking = await _loadBooking(bookingId);
    if (!booking) return { ok: false, reason: 'NOT_FOUND' };
    if (booking.status !== 'Bekliyor') {
        _clearTimer(bookingId);
        return { ok: false, reason: 'NOT_PENDING' };
    }
    const d = booking.dispatch || {};
    if (expectedDriverId != null &&
        d.currentDriverId != null &&
        Number(expectedDriverId) !== Number(d.currentDriverId)) {
        return { ok: false, reason: 'NOT_CURRENT_OFFER' };
    }

    const updated = await Booking.findOneAndUpdate(
        {
            _id: booking._id,
            'dispatch.currentIndex': d.currentIndex,
            status: 'Bekliyor',
        },
        {
            $inc: { 'dispatch.currentIndex': 1 },
            $set: {
                'dispatch.currentDriverId': null,
                'dispatch.offerExpiresAt': null,
            },
        },
        { returnDocument: 'after' }
    );
    if (!updated) {
        return { ok: false, reason: 'INDEX_RACE' };
    }
    // Mevcut adayın kilidini serbest bırak — _offerCurrent yenisini alacak
    await _releaseLock(bookingId);
    logger.info('dispatch: sıradakine geçiyor', {
        bookingId: booking.seqId,
        reason,
        nextIndex: updated.dispatch.currentIndex,
    });
    await _offerCurrent(bookingId, io);
    return { ok: true };
}

/**
 * Yeni teklif zinciri başlat. `candidates`: [{ id }] — id = driver.seqId.
 * Booking belgesi güncellenir, ilk teklif gönderilir, timer kurulur.
 */
async function createOffer(bookingId, candidates, io /*, payload, passengerSeqId */) {
    if (bookingId == null) return { started: false, reason: 'NO_BOOKING_ID' };

    if (!Array.isArray(candidates) || candidates.length === 0) {
        const booking = await _loadBooking(bookingId);
        _emitNoDrivers(io, booking?.user?.seqId, bookingId);
        return { started: false, reason: 'NO_CANDIDATES' };
    }

    const candidateIds = candidates.map((c) => Number(c.id ?? c));
    await Booking.updateOne(
        { seqId: Number(bookingId) },
        {
            $set: {
                'dispatch.candidates': candidateIds,
                'dispatch.currentIndex': 0,
                'dispatch.currentDriverId': null,
                'dispatch.offerExpiresAt': null,
            },
        }
    );

    await _offerCurrent(bookingId, io);
    return { started: true, candidateCount: candidateIds.length };
}

async function acceptOffer(bookingId, acceptingDriverSeqId, io = null) {
    _clearTimer(bookingId);
    await _releaseLock(bookingId);
    const booking = await _loadBooking(bookingId);
    if (!booking) return { ok: false, reason: 'NOT_FOUND' };
    
    const currentDriverId = booking.dispatch?.currentDriverId;

    // Güvenlik: yalnız mevcut teklif sahibi veya atanmamış teklif kabul edebilir
    if (currentDriverId != null &&
        Number(currentDriverId) !== Number(acceptingDriverSeqId)) {
        logger.warn('dispatch: yetkisiz kabul girişimi', { bookingId, currentDriverId, acceptingDriverSeqId });
        return { ok: false, reason: 'NOT_CURRENT_OFFER' };
    }

    // Mevcut adaya cancel bildirimi (UI temizliği) — kabul eden farklıysa (admin senaryosu)
    if (io && currentDriverId != null &&
        Number(currentDriverId) !== Number(acceptingDriverSeqId)) {
        io.to(`driver-${currentDriverId}`).emit('booking:offer-cancelled', {
            bookingId: Number(bookingId),
            reason: 'TAKEN_BY_OTHER',
        });
    }

    await Booking.updateOne(
        { _id: booking._id },
        {
            $set: {
                'dispatch.currentDriverId': null,
                'dispatch.offerExpiresAt': null,
            },
        }
    );
    return { ok: true };
}

/**
 * Aktif dispatch zincirini zorla sonlandır (örn. rezervasyon iptal edildiğinde).
 */
async function cancelDispatch(bookingId, io = null) {
    _clearTimer(bookingId);
    await _releaseLock(bookingId);
    
    const booking = await _loadBooking(bookingId);
    if (!booking) return;

    const currentDriverId = booking.dispatch?.currentDriverId;
    if (io && currentDriverId != null) {
        io.to(`driver-${currentDriverId}`).emit('booking:offer-cancelled', {
            bookingId: Number(bookingId),
            reason: 'BOOKING_CANCELLED',
        });
    }

    await Booking.updateOne(
        { _id: booking._id },
        {
            $set: {
                'dispatch.candidates': [],
                'dispatch.currentIndex': 0,
                'dispatch.currentDriverId': null,
                'dispatch.offerExpiresAt': null,
            },
        }
    );
    logger.info('dispatch: zincir sonlandırıldı (cancel)', { bookingId });
}

async function declineOffer(bookingId, decliningDriverSeqId, io = null) {
    return _advance(bookingId, io, 'DECLINE', decliningDriverSeqId);
}

async function getOfferState(bookingId) {
    const booking = await _loadBooking(bookingId);
    if (!booking || !booking.dispatch?.candidates?.length) return null;
    return {
        bookingId: booking.seqId,
        currentIndex: booking.dispatch.currentIndex,
        currentDriverId: booking.dispatch.currentDriverId,
        candidateCount: booking.dispatch.candidates.length,
        offerExpiresAt: booking.dispatch.offerExpiresAt,
    };
}

/**
 * Boot-time hydrate — process restart'tan sonra status='Bekliyor' ve aktif teklifi
 * olan booking'lerin timer'larını yeniden kurar.
 */
async function hydrateOnBoot(io) {
    const now = new Date();
    const pending = await Booking.find({
        status: 'Bekliyor',
        'dispatch.candidates.0': { $exists: true },
    }).select('seqId dispatch user').populate('user', 'seqId');

    let owned = 0;
    for (const b of pending) {
        const expires = b.dispatch?.offerExpiresAt;
        if (!expires || expires <= now) {
            // Süresi geçmiş — kilidi al ve advance et (yarıştan biri kazanır)
            const claimed = await _tryAcquireLock(b.seqId, 5000);
            if (!claimed) continue;
            await _advance(b.seqId, io, 'HYDRATE_EXPIRED').catch(() => {});
            continue;
        }
        const remaining = expires.getTime() - now.getTime();
        const acquired = await _tryAcquireLock(b.seqId, remaining + LOCK_TTL_BUFFER_MS);
        if (!acquired) {
            logger.debug('dispatch hydrate: kilit başka instance\'ta', { bookingId: b.seqId });
            continue;
        }
        _clearTimer(b.seqId);
        const timer = setTimeout(() => {
            _advance(b.seqId, io, 'TIMEOUT').catch(() => {});
        }, remaining);
        timers.set(_key(b.seqId), { timer, io });
        owned += 1;
        logger.info('dispatch: hydrate timer kuruldu', {
            bookingId: b.seqId,
            driverId: b.dispatch.currentDriverId,
            remainingMs: remaining,
        });
    }
    return owned;
}

function _resetForTests() {
    for (const t of timers.values()) {
        if (t?.timer) clearTimeout(t.timer);
    }
    timers.clear();
    // Test'ler arası lock sızıntısını engelle
    const { _resetForTests: resetStore } = require('./peerStore');
    resetStore();
}

module.exports = {
    createOffer,
    acceptOffer,
    declineOffer,
    getOfferState,
    hydrateOnBoot,
    cancelDispatch,
    _resetForTests,
};
