const request = require('supertest');
const app = require('../server');

describe('Wallet — validation + auth', () => {
    test('POST /api/wallet/send-email: eksik body → 400 VALIDATION_ERROR', async () => {
        const res = await request(app).post('/api/wallet/send-email').send({});
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('POST /api/wallet/deposit → 401 (auth zorunlu)', async () => {
        const res = await request(app).post('/api/wallet/deposit').send({ amount: 100 });
        expect(res.status).toBe(401);
    });

    test('POST /api/wallet/pay → 401 (auth zorunlu)', async () => {
        const res = await request(app).post('/api/wallet/pay').send({});
        expect(res.status).toBe(401);
    });

    test('GET /api/wallet/balance/1 → 401 (auth zorunlu)', async () => {
        const res = await request(app).get('/api/wallet/balance/1');
        expect(res.status).toBe(401);
    });
});
