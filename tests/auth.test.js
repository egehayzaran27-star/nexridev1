const request = require('supertest');
const app = require('../server');

describe('Auth — validation', () => {
    test('login: eksik body → 400 VALIDATION_ERROR', async () => {
        const res = await request(app).post('/api/login').send({});
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
        expect(Array.isArray(res.body.details)).toBe(true);
    });

    test('login: geçersiz e-posta formatı → 400', async () => {
        const res = await request(app)
            .post('/api/login')
            .send({ email: 'not-an-email', password: 'something' });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
    });

    test('login: var olmayan kullanıcı → 401 AUTH_USER_NOT_FOUND', async () => {
        const res = await request(app)
            .post('/api/login')
            .send({ email: 'no-such-user-test@example.com', password: 'irrelevant1' });
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('AUTH_USER_NOT_FOUND');
    });

    test('register: eksik alanlar → 400 + birden fazla detay', async () => {
        const res = await request(app)
            .post('/api/register')
            .send({ email: 'test@example.com', password: 'short' });
        expect(res.status).toBe(400);
        expect(res.body.details.length).toBeGreaterThan(1);
    });

    test('register: geçersiz tcNo → 400', async () => {
        const res = await request(app).post('/api/register').send({
            email: 'whoever@example.com',
            password: 'longenoughpw',
            firstName: 'Ad',
            lastName: 'Soyad',
            tcNo: 'abc',
        });
        expect(res.status).toBe(400);
        const messages = res.body.details.join(' ');
        expect(messages).toMatch(/tcNo/);
    });

    test('profile: token yok → 401', async () => {
        const res = await request(app).get('/api/profile');
        expect(res.status).toBe(401);
    });

    test('profile: geçersiz token → 401', async () => {
        const res = await request(app).get('/api/profile').set('Authorization', 'Bearer not.a.jwt');
        expect(res.status).toBe(401);
    });
});
