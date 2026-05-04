/**
 * F0.5 — peerStore MemoryStore davranış testi.
 * RedisStore davranışı ioredis kurulu olduğunda integration test'le doğrulanmalı;
 * burada yalnız sözleşme ve TTL semantiği kontrol edilir.
 */
const { MemoryStore } = require('../src/services/peerStore');

describe('peerStore — MemoryStore', () => {
    test('set / get / del temel akış', async () => {
        const s = new MemoryStore();
        await s.set('a', 'one');
        expect(await s.get('a')).toBe('one');
        await s.del('a');
        expect(await s.get('a')).toBeNull();
    });

    test('TTL süresi dolan anahtar null döner', async () => {
        const s = new MemoryStore();
        await s.set('temp', 'x', 10); // 10ms
        await new Promise((r) => setTimeout(r, 25));
        expect(await s.get('temp')).toBeNull();
    });

    test('clear tüm anahtarları siler', async () => {
        const s = new MemoryStore();
        await s.set('a', '1');
        await s.set('b', '2');
        await s.clear();
        expect(await s.get('a')).toBeNull();
        expect(await s.get('b')).toBeNull();
    });

    test('Sayısal değer string olarak depolanır (Redis uyumu)', async () => {
        const s = new MemoryStore();
        await s.set('n', 42);
        expect(await s.get('n')).toBe('42');
    });

    test('setNX yalnız boşsa yazar', async () => {
        const s = new MemoryStore();
        expect(await s.setNX('lock', 'A', 1000)).toBe(true);
        expect(await s.setNX('lock', 'B', 1000)).toBe(false);
        expect(await s.get('lock')).toBe('A');
    });

    test('setNX süresi dolmuşsa devralır', async () => {
        const s = new MemoryStore();
        await s.setNX('lock', 'A', 10);
        await new Promise((r) => setTimeout(r, 25));
        expect(await s.setNX('lock', 'B', 1000)).toBe(true);
        expect(await s.get('lock')).toBe('B');
    });

    test('release yalnız beklenen sahibi siler', async () => {
        const s = new MemoryStore();
        await s.setNX('lock', 'A', 1000);
        expect(await s.release('lock', 'B')).toBe(false); // yanlış sahip
        expect(await s.get('lock')).toBe('A');
        expect(await s.release('lock', 'A')).toBe(true);
        expect(await s.get('lock')).toBeNull();
    });
});
