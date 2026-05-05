/**
 * BookingService ↔ DispatchService entegrasyonu.
 * - Yakın sürücüler varsa dispatch v2 zinciri başlamalı (ilk adaya 'booking:offer').
 * - Yakın yoksa drivers-room'a 'booking:new-request' fallback.
 */
const { Booking, Driver, User } = require('../src/models');
const BookingService = require('../src/services/booking.service');
const DispatchService = require('../src/services/dispatch.service');

function makeIoMock() {
    const calls = [];
    return {
        calls,
        to(room) {
            return {
                emit(event, payload) {
                    calls.push({ room, event, payload });
                },
            };
        },
    };
}

describe('BookingService → dispatch v2 entegrasyonu', () => {
    let passenger;

    beforeEach(async () => {
        DispatchService._resetForTests();
        await Booking.deleteMany({});
        await Driver.deleteMany({});
        await User.deleteMany({ email: /dispatch-test/ });

        passenger = await User.create({
            firstName: 'Dispatch',
            lastName: 'Yolcu',
            email: `dispatch-test-pass-${Date.now()}@x.com`,
            password: 'pw',
            tcNo: '11111111111',
            role: 'user',
        });
    });

    test('Yakın sürücüler varsa dispatch v2 başlar — ilk adaya booking:offer', async () => {
        const passengerLat = 39.92;
        const passengerLng = 32.85;

        const drivers = [];
        for (let i = 0; i < 3; i++) {
            const u = await User.create({
                firstName: 'D', lastName: String(i),
                email: `dispatch-test-drv-${i}-${Date.now()}@x.com`,
                password: 'pw', tcNo: `2000000000${i}`, role: 'driver',
            });
            const d = await Driver.create({
                user: u._id,
                name: `Drv${i}`,
                carModel: 'Test',
                plate: `DSP-${i}-${Date.now()}`,
                isAvailable: true,
                lat: passengerLat + i * 0.001,
                lng: passengerLng + i * 0.001,
                location: { type: 'Point', coordinates: [passengerLng + i * 0.001, passengerLat + i * 0.001] },
            });
            drivers.push(d);
        }

        const io = makeIoMock();
        const result = await BookingService.createBookingRequest({
            userId: passenger.seqId,
            destination: 'Kızılay, Ankara',
            pickupLocation: `${passengerLat},${passengerLng}`,
            bookingDate: new Date().toISOString(),
            price: 50,
        }, io);

        expect(result.success).toBe(true);
        expect(result.nearbyDriverCount).toBe(3);

        const offers = io.calls.filter(c => c.event === 'booking:offer');
        expect(offers).toHaveLength(1);
        // En yakın sürücü ilk adaydır → drivers[0]
        expect(offers[0].room).toBe(`driver-${drivers[0].seqId}`);
        // drivers-room'a gitmemeli
        expect(io.calls.find(c => c.room === 'drivers-room')).toBeUndefined();
        // dispatch state aktif
        expect(DispatchService.getOfferState(result.id)).not.toBeNull();
    });

    test('Yakın sürücü yoksa drivers-room\'a fallback', async () => {
        const io = makeIoMock();
        const result = await BookingService.createBookingRequest({
            userId: passenger.seqId,
            destination: 'Test Dest',
            pickupLocation: '39.92,32.85',
            bookingDate: new Date().toISOString(),
            price: 50,
        }, io);

        expect(result.success).toBe(true);
        expect(result.nearbyDriverCount).toBe(0);
        expect(io.calls).toHaveLength(1);
        expect(io.calls[0]).toMatchObject({
            room: 'drivers-room',
            event: 'booking:new-request',
        });
    });

    test('Geçersiz destination → drivers-room fallback (koordinat parse edilemez)', async () => {
        const io = makeIoMock();
        const result = await BookingService.createBookingRequest({
            userId: passenger.seqId,
            destination: 'not-a-coord',
            bookingDate: new Date().toISOString(),
            price: 50,
        }, io);

        expect(result.success).toBe(true);
        expect(result.nearbyDriverCount).toBe(0);
        expect(io.calls).toHaveLength(1);
        expect(io.calls[0].room).toBe('drivers-room');
    });
});
