/**
 * F1.1 — socketRouting peer cache testi.
 * F0.5 — peerStore (default MemoryStore) üzerinden çalışır; tüm API async.
 */
const socketRouting = require('../src/services/socketRouting');

describe('socketRouting — peer cache', () => {
    beforeEach(async () => {
        await socketRouting._resetForTests();
    });

    test('setActivePair çift yönlü eşleşme kurar', async () => {
        await socketRouting.setActivePair(101, 202);
        const passenger = await socketRouting.getPassengerForDriver(101);
        const driver = await socketRouting.getDriverForPassenger(202);
        expect(passenger).toBe('202');
        expect(driver).toBe('101');
    });

    test('clearByDriver her iki yönü de temizler', async () => {
        await socketRouting.setActivePair(101, 202);
        await socketRouting.clearByDriver(101);
        const passenger = await socketRouting.getPassengerForDriver(101);
        const driver = await socketRouting.getDriverForPassenger(202);
        expect(passenger).toBeNull();
        expect(driver).toBeNull();
    });

    test('clearByPassenger her iki yönü de temizler', async () => {
        await socketRouting.setActivePair(101, 202);
        await socketRouting.clearByPassenger(202);
        const passenger = await socketRouting.getPassengerForDriver(101);
        const driver = await socketRouting.getDriverForPassenger(202);
        expect(passenger).toBeNull();
        expect(driver).toBeNull();
    });

    test('null/undefined kimliklerde çökmez', async () => {
        await expect(socketRouting.getPassengerForDriver(null)).resolves.toBeNull();
        await expect(socketRouting.getDriverForPassenger(undefined)).resolves.toBeNull();
        await expect(socketRouting.setActivePair(null, 5)).resolves.toBeUndefined();
        await expect(socketRouting.clearByDriver(null)).resolves.toBeUndefined();
    });

    test('dispatch v1.1: aynı sürücüye yeni yolcu atanınca eski yolcu cache temizlenir', async () => {
        await socketRouting.setActivePair(101, 202);
        await socketRouting.setActivePair(101, 303);
        expect(await socketRouting.getPassengerForDriver(101)).toBe('303');
        expect(await socketRouting.getDriverForPassenger(303)).toBe('101');
        expect(await socketRouting.getDriverForPassenger(202)).toBeNull();
    });

    test('dispatch v1.1: aynı yolcuya yeni sürücü atanınca eski sürücü cache temizlenir', async () => {
        await socketRouting.setActivePair(101, 202);
        await socketRouting.setActivePair(404, 202);
        expect(await socketRouting.getDriverForPassenger(202)).toBe('404');
        expect(await socketRouting.getPassengerForDriver(101)).toBeNull();
    });
});
