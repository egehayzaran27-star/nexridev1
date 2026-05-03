const request = require('supertest');
const app = require('../server');

describe('Drivers — auth zorunlu', () => {
    test('GET /api/drivers — admin auth yoksa 401', async () => {
        const res = await request(app).get('/api/drivers');
        expect(res.status).toBe(401);
    });

    test('GET /api/drivers/available — auth yoksa 401', async () => {
        const res = await request(app).get('/api/drivers/available');
        expect(res.status).toBe(401);
    });
});
