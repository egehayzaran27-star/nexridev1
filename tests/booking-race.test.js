/**
 * F1.2 — Yarış koşulu testi.
 * Aynı booking'i N paralel istekle 'Yolda'ya çevirme denemesi:
 *  - Sadece 1 başarılı olmalı
 *  - Diğerleri BOOKING_ALREADY_TAKEN dönmeli
 *  - Driver isAvailable=false olmalı
 *  - Booking status='Yolda' olmalı
 */
const mongoose = require('mongoose');
const { User, Driver, Booking } = require('../src/models');
const BookingRepository = require('../src/repositories/booking.repository');

describe('F1.2 — booking accept yarış koşulu', () => {
    let testUser;
    let driverUser;
    let driverDoc;
    let bookingDoc;

    beforeEach(async () => {
        // Temiz slate — collection'ları boşalt
        await Booking.deleteMany({});
        await Driver.deleteMany({});
        await User.deleteMany({ email: /race-test/ });

        testUser = await User.create({
            firstName: 'Yolcu',
            lastName: 'Race',
            email: `race-test-passenger-${Date.now()}@x.com`,
            password: 'hashed-pw-placeholder',
            tcNo: '12345678901',
            role: 'user',
        });

        driverUser = await User.create({
            firstName: 'Sürücü',
            lastName: 'Race',
            email: `race-test-driver-${Date.now()}@x.com`,
            password: 'hashed-pw-placeholder',
            tcNo: '12345678902',
            role: 'driver',
        });

        driverDoc = await Driver.create({
            user: driverUser._id,
            name: 'Race Sürücü',
            carModel: 'Test Car',
            plate: `RACE-${Date.now()}`,
            isAvailable: true,
        });

        bookingDoc = await Booking.create({
            user: testUser._id,
            driver: null,
            destination: '39.92,32.85',
            bookingDate: new Date().toISOString(),
            price: 50,
            status: 'Bekliyor',
        });
    });

    test('5 paralel kabul → sadece 1 başarılı', async () => {
        const N = 5;
        const calls = Array.from({ length: N }, () =>
            BookingRepository.updateStatus(bookingDoc.seqId, 'Yolda', {
                acceptingDriverUserId: driverUser.seqId,
            })
        );
        const results = await Promise.all(calls);

        const successes = results.filter((r) => r.success && !r.idempotent);
        const conflicts = results.filter(
            (r) => !r.success && r.code === 'BOOKING_ALREADY_TAKEN'
        );

        expect(successes).toHaveLength(1);
        expect(conflicts.length).toBe(N - 1);

        const finalBooking = await Booking.findById(bookingDoc._id).lean();
        expect(finalBooking.status).toBe('Yolda');
        expect(finalBooking.driver.toString()).toBe(driverDoc._id.toString());

        const finalDriver = await Driver.findById(driverDoc._id).lean();
        expect(finalDriver.isAvailable).toBe(false);
    });

    test('Müsait olmayan sürücü → DRIVER_BUSY', async () => {
        await Driver.updateOne({ _id: driverDoc._id }, { isAvailable: false });

        const result = await BookingRepository.updateStatus(bookingDoc.seqId, 'Yolda', {
            acceptingDriverUserId: driverUser.seqId,
        });

        expect(result.success).toBe(false);
        expect(result.code).toBe('DRIVER_BUSY');

        // Booking değişmemiş olmalı (transaction rollback)
        const finalBooking = await Booking.findById(bookingDoc._id).lean();
        expect(finalBooking.status).toBe('Bekliyor');
        expect(finalBooking.driver).toBeNull();
    });

    test('İki farklı sürücü aynı booking → biri kabul, biri çakışma', async () => {
        const driver2User = await User.create({
            firstName: 'Sürücü2',
            lastName: 'Race',
            email: `race-test-driver2-${Date.now()}@x.com`,
            password: 'hashed-pw-placeholder',
            tcNo: '12345678903',
            role: 'driver',
        });
        await Driver.create({
            user: driver2User._id,
            name: 'Race Sürücü 2',
            carModel: 'Test Car 2',
            plate: `RACE2-${Date.now()}`,
            isAvailable: true,
        });

        const [r1, r2] = await Promise.all([
            BookingRepository.updateStatus(bookingDoc.seqId, 'Yolda', {
                acceptingDriverUserId: driverUser.seqId,
            }),
            BookingRepository.updateStatus(bookingDoc.seqId, 'Yolda', {
                acceptingDriverUserId: driver2User.seqId,
            }),
        ]);

        const wins = [r1, r2].filter((r) => r.success && !r.idempotent);
        const losses = [r1, r2].filter((r) => !r.success);
        expect(wins).toHaveLength(1);
        expect(losses).toHaveLength(1);
        expect(losses[0].code).toBe('BOOKING_ALREADY_TAKEN');
    });

    test('Tamamlandı sonrası tekrar kabul → INVALID_TRANSITION', async () => {
        await BookingRepository.updateStatus(bookingDoc.seqId, 'Yolda', {
            acceptingDriverUserId: driverUser.seqId,
        });
        await BookingRepository.updateStatus(bookingDoc.seqId, 'Tamamlandı');
        const result = await BookingRepository.updateStatus(bookingDoc.seqId, 'Yolda', {
            acceptingDriverUserId: driverUser.seqId,
        });
        expect(result.success).toBe(false);
        expect(result.code).toBe('INVALID_TRANSITION');
    });
});
