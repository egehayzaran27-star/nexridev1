/**
 * Aktif booking eşleştirmesi için peer cache.
 * F1.1 — Konum yayınları artık herkese değil, sadece eşleşmiş peer'a gider.
 * F0.5 — `peerStore` soyutlaması üzerinden çalışır; REDIS_URL set ise
 * Redis (paylaşılan), aksi halde in-memory.
 *
 * Tüm public API async.
 */
const { Booking, Driver } = require('../models');
const { getStore, TTL_MS_DEFAULT } = require('./peerStore');

const TTL_MS = TTL_MS_DEFAULT;
const D2P_PREFIX = 'peer:d2p:';
const P2D_PREFIX = 'peer:p2d:';

const _d2pKey = (id) => `${D2P_PREFIX}${id}`;
const _p2dKey = (id) => `${P2D_PREFIX}${id}`;

async function setActivePair(driverSeqId, passengerSeqId) {
    if (driverSeqId == null || passengerSeqId == null) return;
    const store = getStore();
    const dKey = _d2pKey(driverSeqId);
    const pKey = _p2dKey(passengerSeqId);

    // dispatch v1.1: yeni eşleşmeyi kurmadan önce taraflara ait eski (bayat)
    // satırları temizle. Aksi halde sürücüye yeni yolcu atanınca eski yolcunun
    // cache'i hâlâ eski sürücüye çözülüyordu.
    const [prevPassenger, prevDriver] = await Promise.all([
        store.get(dKey),
        store.get(pKey),
    ]);
    const cleanups = [];
    if (prevPassenger && prevPassenger !== String(passengerSeqId)) {
        cleanups.push(store.del(_p2dKey(prevPassenger)));
    }
    if (prevDriver && prevDriver !== String(driverSeqId)) {
        cleanups.push(store.del(_d2pKey(prevDriver)));
    }
    if (cleanups.length) await Promise.all(cleanups);

    await Promise.all([
        store.set(dKey, String(passengerSeqId), TTL_MS),
        store.set(pKey, String(driverSeqId), TTL_MS),
    ]);
}

async function clearByDriver(driverSeqId) {
    if (driverSeqId == null) return;
    const store = getStore();
    const passenger = await store.get(_d2pKey(driverSeqId));
    await store.del(_d2pKey(driverSeqId));
    if (passenger) await store.del(_p2dKey(passenger));
}

async function clearByPassenger(passengerSeqId) {
    if (passengerSeqId == null) return;
    const store = getStore();
    const driver = await store.get(_p2dKey(passengerSeqId));
    await store.del(_p2dKey(passengerSeqId));
    if (driver) await store.del(_d2pKey(driver));
}

async function _resolveActivePassengerForDriver(driverSeqId) {
    const driver = await Driver.findOne({ seqId: Number(driverSeqId) })
        .select('_id')
        .lean();
    if (!driver) return null;
    const booking = await Booking.findOne({
        driver: driver._id,
        status: { $in: ['Onaylandı', 'Yolda'] },
    })
        .populate('user', 'seqId')
        .select('user')
        .lean();
    if (!booking?.user?.seqId) return null;
    return String(booking.user.seqId);
}

async function _resolveActiveDriverForPassenger(passengerSeqId) {
    const { User } = require('../models');
    const user = await User.findOne({ seqId: Number(passengerSeqId) })
        .select('_id')
        .lean();
    if (!user) return null;
    const booking = await Booking.findOne({
        user: user._id,
        status: { $in: ['Onaylandı', 'Yolda'] },
    })
        .populate('driver', 'seqId')
        .select('driver')
        .lean();
    if (!booking?.driver?.seqId) return null;
    return String(booking.driver.seqId);
}

async function getPassengerForDriver(driverSeqId) {
    if (driverSeqId == null) return null;
    const store = getStore();
    const cached = await store.get(_d2pKey(driverSeqId));
    if (cached) return cached;
    const passenger = await _resolveActivePassengerForDriver(driverSeqId);
    if (passenger) await setActivePair(driverSeqId, passenger);
    return passenger;
}

async function getDriverForPassenger(passengerSeqId) {
    if (passengerSeqId == null) return null;
    const store = getStore();
    const cached = await store.get(_p2dKey(passengerSeqId));
    if (cached) return cached;
    const driver = await _resolveActiveDriverForPassenger(passengerSeqId);
    if (driver) await setActivePair(driver, passengerSeqId);
    return driver;
}

async function _resetForTests() {
    const { _resetForTests: resetStore } = require('./peerStore');
    resetStore();
    await getStore().clear();
}

module.exports = {
    setActivePair,
    clearByDriver,
    clearByPassenger,
    getPassengerForDriver,
    getDriverForPassenger,
    _resetForTests,
};
