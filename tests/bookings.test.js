const request = require('supertest');
const app = require('../server');

describe('Bookings — auth + validation', () => {
    test('GET /api/bookings/all → 401 (auth zorunlu)', async () => {
        const res = await request(app).get('/api/bookings/all');
        expect(res.status).toBe(401);
    });

    test('POST /api/bookings → 401 (auth zorunlu)', async () => {
        const res = await request(app).post('/api/bookings').send({});
        expect(res.status).toBe(401);
    });

    test('GET /api/bookings/my-bookings/:userId → 401 (auth zorunlu)', async () => {
        const res = await request(app).get('/api/bookings/my-bookings/1');
        expect(res.status).toBe(401);
    });

    test('PATCH /api/bookings/abc/cancel → 401 (auth zorunlu, validation auth sonrası)', async () => {
        const res = await request(app).patch('/api/bookings/abc/cancel');
        expect(res.status).toBe(401);
    });
});

describe('Errors', () => {
    test('Bilinmeyen endpoint → 404 NOT_FOUND', async () => {
        const res = await request(app).get('/api/bu-yok');
        expect(res.status).toBe(404);
        expect(res.body.code).toBe('NOT_FOUND');
    });
});
