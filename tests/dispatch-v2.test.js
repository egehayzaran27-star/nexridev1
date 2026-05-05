/**
 * dispatch v2.1 — sıralı teklif akışı (DB persist'li).
 */
const { Booking, User } = require('../src/models');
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

describe('dispatch v2.1 — sıralı teklif (DB persist)', () => {
    let passenger;
    let bookingId;

    beforeEach(async () => {
        DispatchService._resetForTests();
        await Booking.deleteMany({});
        await User.deleteMany({ email: /dispatch-v2/ });

        passenger = await User.create({
            firstName: 'Disp', lastName: 'V2',
            email: `dispatch-v2-pass-${Date.now()}@x.com`,
            password: 'pw', tcNo: '33333333333', role: 'user',
        });
        const b = await Booking.create({
            user: passenger._id,
            destination: '39.92,32.85',
            bookingDate: new Date().toISOString(),
            price: 50,
            status: 'Bekliyor',
        });
        bookingId = b.seqId;
    });

    afterEach(() => {
        DispatchService._resetForTests();
    });

    test('İlk adaya teklif gönderir, DB state güncellenir', async () => {
        const io = makeIoMock();
        const r = await DispatchService.createOffer(bookingId, [{ id: 1 }, { id: 2 }, { id: 3 }], io);
        expect(r.started).toBe(true);

        const offers = io.calls.filter(c => c.event === 'booking:offer');
        expect(offers).toHaveLength(1);
        expect(offers[0].room).toBe('driver-1');

        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBe(1);
        expect(state.candidateCount).toBe(3);
    });

    test('Decline → ikinci adaya geçer (DB index inkrement)', async () => {
        const io = makeIoMock();
        await DispatchService.createOffer(bookingId, [{ id: 1 }, { id: 2 }], io);
        const r = await DispatchService.declineOffer(bookingId, 1, io);
        expect(r.ok).toBe(true);

        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentIndex).toBe(1);
        expect(state.currentDriverId).toBe(2);

        const offers = io.calls.filter(c => c.event === 'booking:offer');
        expect(offers).toHaveLength(2);
        expect(offers[1].room).toBe('driver-2');
    });

    test('Tüm adaylar reddederse yolcuya booking:no-drivers gider', async () => {
        const io = makeIoMock();
        await DispatchService.createOffer(bookingId, [{ id: 1 }, { id: 2 }], io);
        await DispatchService.declineOffer(bookingId, 1, io);
        await DispatchService.declineOffer(bookingId, 2, io);

        const noDrivers = io.calls.filter(c => c.event === 'booking:no-drivers');
        expect(noDrivers).toHaveLength(1);
        expect(noDrivers[0].room).toBe(`user-${passenger.seqId}`);
        expect(noDrivers[0].payload).toEqual({ bookingId });

        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBeNull();
    });

    test('Aday listesi boşsa direkt no-drivers', async () => {
        const io = makeIoMock();
        const r = await DispatchService.createOffer(bookingId, [], io);
        expect(r.started).toBe(false);
        expect(r.reason).toBe('NO_CANDIDATES');
        const noDrivers = io.calls.filter(c => c.event === 'booking:no-drivers');
        expect(noDrivers).toHaveLength(1);
    });

    test('Accept → state temizlenir, mevcut adaya cancel bildirimi (farklı sürücü)', async () => {
        const io = makeIoMock();
        await DispatchService.createOffer(bookingId, [{ id: 1 }, { id: 2 }], io);
        const r = await DispatchService.acceptOffer(bookingId, 5, io);
        expect(r.ok).toBe(true);

        const cancelled = io.calls.filter(c => c.event === 'booking:offer-cancelled');
        expect(cancelled).toHaveLength(1);
        expect(cancelled[0].room).toBe('driver-1');

        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBeNull();
    });

    test('Geç decline (eski sürücüden) reddedilir', async () => {
        const io = makeIoMock();
        await DispatchService.createOffer(bookingId, [{ id: 1 }, { id: 2 }], io);
        await DispatchService.declineOffer(bookingId, 1, io); // ilerle → 2
        const r = await DispatchService.declineOffer(bookingId, 1, io); // eski
        expect(r.ok).toBe(false);
        expect(r.reason).toBe('NOT_CURRENT_OFFER');

        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBe(2);
    });

    test('hydrateOnBoot — süresi geçmiş teklif sıradakine atlar', async () => {
        const io = makeIoMock();
        // Süresi GEÇMİŞ bir teklif yaz → hydrate hemen advance etmeli
        const past = new Date(Date.now() - 1000);
        await Booking.updateOne({ seqId: bookingId }, {
            $set: {
                'dispatch.candidates': [10, 20],
                'dispatch.currentIndex': 0,
                'dispatch.currentDriverId': 10,
                'dispatch.offerExpiresAt': past,
            },
        });
        await DispatchService.hydrateOnBoot(io);

        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentIndex).toBe(1);
        expect(state.currentDriverId).toBe(20);
    });

    test('Kilit başka instance tarafından tutuluyorsa timer kurulmaz', async () => {
        const io = makeIoMock();
        // Başka instance'ın kilidini taklit et
        const { getStore } = require('../src/services/peerStore');
        await getStore().setNX(`dispatch:owner:${bookingId}`, 'OTHER-INSTANCE', 60000);

        await DispatchService.createOffer(bookingId, [{ id: 1 }, { id: 2 }], io);
        // booking:offer yine emit edilir (kilit timer'ı engeller, emit'i değil)
        const offers = io.calls.filter(c => c.event === 'booking:offer');
        expect(offers).toHaveLength(1);
        // Ama DB durumu yine güncel — başka instance timer'ı tutuyor
        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBe(1);
    });

    test('acceptOffer — yanlış sürücü kabul edemez (identity guard)', async () => {
        const io = makeIoMock();
        await DispatchService.createOffer(bookingId, [{ id: 10 }, { id: 20 }], io);
        
        // Sürücü 20 (teklif sahibi olmayan) kabul etmeye çalışıyor
        const r = await DispatchService.acceptOffer(bookingId, 20, io);
        expect(r.ok).toBe(false);
        expect(r.reason).toBe('NOT_CURRENT_OFFER');
        
        // DB hala Sürücü 10'da olmalı
        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBe(10);
    });

    test('cancelDispatch — aktif zinciri sonlandırır ve sürücüye iptal bildirir', async () => {
        const io = makeIoMock();
        await DispatchService.createOffer(bookingId, [{ id: 10 }, { id: 20 }], io);
        
        await DispatchService.cancelDispatch(bookingId, io);
        
        const state = await DispatchService.getOfferState(bookingId);
        expect(state.currentDriverId).toBeNull();
        expect(state.candidateCount).toBe(0); // candidates [] oldu
        
        const cancelled = io.calls.filter(c => c.event === 'booking:offer-cancelled');
        expect(cancelled).toHaveLength(1);
        expect(cancelled[0].room).toBe('driver-10');
        expect(cancelled[0].payload.reason).toBe('BOOKING_CANCELLED');
    });

    test('hydrateOnBoot — geçerli teklif için timer kurar (real timer)', async () => {
        const io = makeIoMock();
        // 80 ms sonra dolacak teklif
        const future = new Date(Date.now() + 80);
        await Booking.updateOne({ seqId: bookingId }, {
            $set: {
                'dispatch.candidates': [10, 20],
                'dispatch.currentIndex': 0,
                'dispatch.currentDriverId': 10,
                'dispatch.offerExpiresAt': future,
            },
        });
        await DispatchService.hydrateOnBoot(io);
        // Hemen state still index 0
        const before = await DispatchService.getOfferState(bookingId);
        expect(before.currentIndex).toBe(0);

        // Timer süresi + DB advance turunu bekle
        await new Promise((r) => setTimeout(r, 250));
        const after = await DispatchService.getOfferState(bookingId);
        expect(after.currentIndex).toBe(1);
        expect(after.currentDriverId).toBe(20);
    });
});
