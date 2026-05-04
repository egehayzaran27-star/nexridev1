/**
 * Aşama 9.3 — Wallet integration: deposit/pay/tip/transactions akışları.
 * Doğrulama kodu için /send-email atlanıyor (Gmail SMTP gerektirir);
 * UserRepository.saveCode ile direkt yazılıyor.
 */
const request = require('supertest');
const app = require('../server');
const { User, Booking, Driver, Transaction } = require('../src/models');
const UserRepository = require('../src/repositories/user.repository');

const randTc = () => String(Math.floor(10000000000 + Math.random() * 90000000000));
const uniq = (p) => `wallet-flow-${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

async function registerAndLogin(emailPrefix = 'u') {
    const email = `${uniq(emailPrefix)}@x.com`;
    const password = 'longpass1';
    const reg = await request(app).post('/api/register').send({
        email, password, firstName: 'Wa', lastName: 'Le', tcNo: randTc(),
    });
    expect(reg.status).toBe(201);
    const login = await request(app).post('/api/login').send({ email, password });
    expect(login.status).toBe(200);
    return { token: login.body.token, user: login.body.user, email };
}

async function setVerifyCode(email, code = '123456', ttlMs = 10 * 60 * 1000) {
    await UserRepository.saveCode(email, code, new Date(Date.now() + ttlMs));
}

describe('Wallet — deposit / pay / tip / transactions', () => {
    afterAll(async () => {
        await Booking.deleteMany({});
        await Transaction.deleteMany({});
        await User.deleteMany({ email: /wallet-flow-/ });
    });

    // ── deposit ────────────────────────────────────────────────────────────
    test('deposit: geçerli kod → 200, bakiye artar, kod silinir, transaction yazılır', async () => {
        const { token, user, email } = await registerAndLogin('dep-ok');
        await setVerifyCode(email, '654321');

        const res = await request(app)
            .post('/api/wallet/deposit')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, amount: 250, code: '654321' });
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const balRes = await request(app)
            .get(`/api/wallet/balance/${user.id}`)
            .set('Authorization', `Bearer ${token}`);
        expect(balRes.body.balance).toBe(250);

        // Kod tek-kullanımlık: tekrar deposit aynı kodla başarısız olmalı
        const reuse = await request(app)
            .post('/api/wallet/deposit')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, amount: 50, code: '654321' });
        expect(reuse.status).toBe(400);
        expect(reuse.body.code).toBe('INVALID_CODE');

        // Transaction kaydı oluştu
        const txRes = await request(app)
            .get(`/api/wallet/transactions/${user.id}`)
            .set('Authorization', `Bearer ${token}`);
        expect(txRes.status).toBe(200);
        expect(Array.isArray(txRes.body)).toBe(true);
        expect(txRes.body.find((t) => t.type === 'Yükleme' && t.amount === 250)).toBeDefined();
    });

    test('deposit: yanlış kod → 400 INVALID_CODE', async () => {
        const { token, user, email } = await registerAndLogin('dep-bad');
        await setVerifyCode(email, '111111');
        const res = await request(app)
            .post('/api/wallet/deposit')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, amount: 100, code: '999999' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_CODE');
    });

    test('deposit: süresi geçmiş kod → 400 CODE_EXPIRED', async () => {
        const { token, user, email } = await registerAndLogin('dep-exp');
        await setVerifyCode(email, '222222', -1000); // 1sn önce dolmuş
        const res = await request(app)
            .post('/api/wallet/deposit')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, amount: 100, code: '222222' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('CODE_EXPIRED');
    });

    // ── pay ────────────────────────────────────────────────────────────────
    test('pay (Wallet): kod yoksa Joi → 400 VALIDATION_ERROR', async () => {
        const { token, user } = await registerAndLogin('pay-nocode');
        const res = await request(app)
            .post('/api/wallet/pay')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, bookingId: 1, method: 'Wallet' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('pay (Cash): kod istenmez, booking → Ödendi', async () => {
        const { token, user } = await registerAndLogin('pay-cash');
        const userDoc = await User.findOne({ seqId: user.id });
        const booking = await Booking.create({
            user: userDoc._id, destination: 'A→B',
            bookingDate: new Date().toISOString(), price: 80, status: 'Bekliyor',
        });

        const res = await request(app)
            .post('/api/wallet/pay')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, bookingId: booking.seqId, method: 'Cash' });
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const after = await Booking.findById(booking._id).lean();
        expect(after.status).toBe('Ödendi');
    });

    test('pay (Wallet): yetersiz bakiye → 400 PAY_FAILED', async () => {
        const { token, user, email } = await registerAndLogin('pay-poor');
        const userDoc = await User.findOne({ seqId: user.id });
        const booking = await Booking.create({
            user: userDoc._id, destination: 'X→Y',
            bookingDate: new Date().toISOString(), price: 500, status: 'Bekliyor',
        });
        await setVerifyCode(email, '333333');

        const res = await request(app)
            .post('/api/wallet/pay')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, bookingId: booking.seqId, method: 'Wallet', code: '333333' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('PAY_FAILED');
        expect(String(res.body.error)).toMatch(/bakiye/i);

        // Booking yine 'Bekliyor' kalmalı (transaction rollback)
        const after = await Booking.findById(booking._id).lean();
        expect(after.status).toBe('Bekliyor');
    });

    test('pay (Wallet): yeterli bakiye → bakiye düşer, booking Ödendi, kod silinir', async () => {
        const { token, user, email } = await registerAndLogin('pay-ok');

        // 200 yükle
        await setVerifyCode(email, '444444');
        await request(app)
            .post('/api/wallet/deposit')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, amount: 200, code: '444444' });

        const userDoc = await User.findOne({ seqId: user.id });
        const booking = await Booking.create({
            user: userDoc._id, destination: 'C→D',
            bookingDate: new Date().toISOString(), price: 80, status: 'Bekliyor',
        });

        await setVerifyCode(email, '555555');
        const res = await request(app)
            .post('/api/wallet/pay')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, bookingId: booking.seqId, method: 'Wallet', code: '555555' });
        expect(res.status).toBe(200);

        const balRes = await request(app)
            .get(`/api/wallet/balance/${user.id}`)
            .set('Authorization', `Bearer ${token}`);
        expect(balRes.body.balance).toBe(120); // 200 - 80

        const after = await Booking.findById(booking._id).lean();
        expect(after.status).toBe('Ödendi');

        // Kod silinmiş olmalı
        const code = await UserRepository.getCode(email);
        expect(code).toBeNull();
    });

    // ── transactions ownership ─────────────────────────────────────────────
    test('GET /transactions/:userId: kendi işlemleri → 200', async () => {
        const { token, user } = await registerAndLogin('tx-own');
        const res = await request(app)
            .get(`/api/wallet/transactions/${user.id}`)
            .set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
        expect(Array.isArray(res.body)).toBe(true);
    });

    test('GET /transactions/:userId: başkasının → 403', async () => {
        const a = await registerAndLogin('tx-a');
        const b = await registerAndLogin('tx-b');
        const res = await request(app)
            .get(`/api/wallet/transactions/${b.user.id}`)
            .set('Authorization', `Bearer ${a.token}`);
        expect(res.status).toBe(403);
    });

    // ── tip ────────────────────────────────────────────────────────────────
    test('tip: bakiye düşer, booking.tip artar, transaction yazılır', async () => {
        const { token, user, email } = await registerAndLogin('tip-ok');

        await setVerifyCode(email, '666666');
        await request(app)
            .post('/api/wallet/deposit')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, amount: 100, code: '666666' });

        const userDoc = await User.findOne({ seqId: user.id });
        const booking = await Booking.create({
            user: userDoc._id, destination: 'Tip→Dest',
            bookingDate: new Date().toISOString(), price: 0, status: 'Tamamlandı',
        });

        const res = await request(app)
            .post('/api/wallet/tip')
            .set('Authorization', `Bearer ${token}`)
            .send({ userId: user.id, bookingId: booking.seqId, amount: 25 });
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);

        const balRes = await request(app)
            .get(`/api/wallet/balance/${user.id}`)
            .set('Authorization', `Bearer ${token}`);
        expect(balRes.body.balance).toBe(75); // 100 - 25

        const after = await Booking.findById(booking._id).lean();
        expect(after.tip).toBe(25);
    });
});
