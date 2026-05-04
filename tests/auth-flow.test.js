/**
 * Aşama 9.3 — Auth happy-path + duplicate detection + token authorization.
 * Validation/auth-gate negatifleri `auth.test.js` ve `api.test.js` içinde.
 */
const request = require('supertest');
const app = require('../server');
const { User } = require('../src/models');

const randTc = () => String(Math.floor(10000000000 + Math.random() * 90000000000));
const uniq = (p) => `auth-flow-${p}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

describe('Auth — happy path + token akışı', () => {
    afterAll(async () => {
        await User.deleteMany({ email: /auth-flow-/ });
    });

    test('register: geçerli payload → 201 + success:true', async () => {
        const email = `${uniq('reg')}@x.com`;
        const res = await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Ad', lastName: 'Soyad', tcNo: randTc(),
        });
        expect(res.status).toBe(201);
        expect(res.body.success).toBe(true);

        const created = await User.findOne({ email }).lean();
        expect(created).toBeTruthy();
        expect(created.password).not.toBe('longpass1'); // bcrypt hash
        expect(created.password).toMatch(/^\$2[aby]\$/);
    });

    test('register: aynı e-posta tekrar → 400 REGISTER_FAILED', async () => {
        const email = `${uniq('dup-email')}@x.com`;
        const tc1 = randTc(); const tc2 = randTc();
        await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Ad', lastName: 'So', tcNo: tc1,
        });
        const res = await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Ad', lastName: 'So', tcNo: tc2,
        });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('REGISTER_FAILED');
        expect(String(res.body.error)).toMatch(/e-posta/i);
    });

    test('register: aynı tcNo tekrar → 400 (TC çakışması mesajı)', async () => {
        const tcNo = randTc();
        await request(app).post('/api/register').send({
            email: `${uniq('dup-tc-1')}@x.com`,
            password: 'longpass1', firstName: 'Ad', lastName: 'So', tcNo,
        });
        const res = await request(app).post('/api/register').send({
            email: `${uniq('dup-tc-2')}@x.com`,
            password: 'longpass1', firstName: 'Ad', lastName: 'So', tcNo,
        });
        expect(res.status).toBe(400);
        expect(String(res.body.error)).toMatch(/TC Kimlik/i);
    });

    test('login: doğru kimlik → 200 + token + user (password hariç)', async () => {
        const email = `${uniq('login-ok')}@x.com`;
        await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Li', lastName: 'Ok', tcNo: randTc(),
        });
        const res = await request(app).post('/api/login').send({ email, password: 'longpass1' });
        expect(res.status).toBe(200);
        expect(typeof res.body.token).toBe('string');
        expect(res.body.token.split('.')).toHaveLength(3); // JWT
        expect(res.body.user).toBeDefined();
        expect(res.body.user.email).toBe(email);
        expect(res.body.user.password).toBeUndefined();
    });

    test('login: yanlış şifre → 401 AUTH_FAILED', async () => {
        const email = `${uniq('login-bad')}@x.com`;
        await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Lo', lastName: 'Bd', tcNo: randTc(),
        });
        const res = await request(app).post('/api/login').send({ email, password: 'wrongpass' });
        expect(res.status).toBe(401);
        expect(res.body.code).toBe('AUTH_FAILED');
    });

    test('GET /api/profile: geçerli token → kullanıcı (password yok)', async () => {
        const email = `${uniq('profile')}@x.com`;
        await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Pr', lastName: 'Rf', tcNo: randTc(),
        });
        const login = await request(app).post('/api/login').send({ email, password: 'longpass1' });
        const token = login.body.token;

        const res = await request(app).get('/api/profile').set('Authorization', `Bearer ${token}`);
        expect(res.status).toBe(200);
        expect(res.body.email).toBe(email);
        expect(res.body.firstName).toBe('Pr');
        expect(res.body.password).toBeUndefined();
    });

    test('Rol guard: normal kullanıcı admin endpointe → 403', async () => {
        const email = `${uniq('role-guard')}@x.com`;
        await request(app).post('/api/register').send({
            email, password: 'longpass1', firstName: 'Nv', lastName: 'Au', tcNo: randTc(),
        });
        const login = await request(app).post('/api/login').send({ email, password: 'longpass1' });
        const token = login.body.token;

        const res = await request(app).get('/api/drivers').set('Authorization', `Bearer ${token}`);
        // adminMiddleware → 403 (yetkisiz). authMiddleware geçtikten sonra rol kontrolü.
        expect([401, 403]).toContain(res.status);
        if (res.status === 403) expect(res.body.success).toBe(false);
    });

    test('Email büyük-küçük harf normalleştirilir (login case-insensitive)', async () => {
        const baseEmail = `${uniq('case')}@x.com`;
        await request(app).post('/api/register').send({
            email: baseEmail, password: 'longpass1', firstName: 'Cs', lastName: 'In', tcNo: randTc(),
        });
        const res = await request(app).post('/api/login').send({
            email: baseEmail.toUpperCase(), password: 'longpass1',
        });
        expect(res.status).toBe(200);
        expect(res.body.user.email).toBe(baseEmail);
    });
});
