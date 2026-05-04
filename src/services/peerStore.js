/**
 * F0.5 — peer cache store soyutlaması.
 *
 * `socketRouting` ve gelecekte `dispatch.service` peer/state'lerini bu store
 * üzerinden tutar. Tek-node deployment'ta `MemoryStore`, multi-instance /
 * PM2 cluster için `RedisStore` (lazy ioredis) kullanılır.
 *
 * Tüm API async — Redis'in doğal asenkronluğuna uyum için.
 */
const env = require('../config/env');
const logger = require('../utils/logger');

const TTL_MS_DEFAULT = 5 * 60 * 1000;

class MemoryStore {
    constructor() {
        this.map = new Map();
    }

    async get(key) {
        const entry = this.map.get(key);
        if (!entry) return null;
        if (entry.expiresAt < Date.now()) {
            this.map.delete(key);
            return null;
        }
        return entry.value;
    }

    async set(key, value, ttlMs = TTL_MS_DEFAULT) {
        this.map.set(key, { value: String(value), expiresAt: Date.now() + ttlMs });
    }

    /**
     * Atomik conditional set — yalnız anahtar yoksa (veya süresi dolmuşsa) yazar.
     * Redis SET NX PX karşılığı. true = aldı, false = başkası tutuyor.
     */
    async setNX(key, value, ttlMs = TTL_MS_DEFAULT) {
        const existing = this.map.get(key);
        if (existing && existing.expiresAt >= Date.now()) return false;
        this.map.set(key, { value: String(value), expiresAt: Date.now() + ttlMs });
        return true;
    }

    async del(key) {
        this.map.delete(key);
    }

    /**
     * Yalnız beklenen sahip serbest bırakır — başka sahipse no-op.
     */
    async release(key, expectedValue) {
        const entry = this.map.get(key);
        if (!entry) return false;
        if (entry.value !== String(expectedValue)) return false;
        this.map.delete(key);
        return true;
    }

    async clear() {
        this.map.clear();
    }
}

/**
 * RedisStore — yalnız REDIS_URL set ise yüklenir. ioredis bağımlılığı
 * tipik dev kurulumunda gerekmez; production multi-instance için
 * `npm install ioredis` ile aktive edilir.
 */
class RedisStore {
    constructor(url) {
        // Lazy require — ioredis kurulu değilse buraya gelmemeli
        // (createStore() REDIS_URL boşsa MemoryStore döndürür).
        // eslint-disable-next-line global-require
        const Redis = require('ioredis');
        this.client = new Redis(url);
        this.client.on('error', (err) => {
            logger.warn('peerStore redis hatası', { err: err.message });
        });
    }

    async get(key) {
        return this.client.get(key);
    }

    async set(key, value, ttlMs = TTL_MS_DEFAULT) {
        await this.client.set(key, String(value), 'PX', ttlMs);
    }

    async setNX(key, value, ttlMs = TTL_MS_DEFAULT) {
        const r = await this.client.set(key, String(value), 'PX', ttlMs, 'NX');
        return r === 'OK';
    }

    async del(key) {
        await this.client.del(key);
    }

    async release(key, expectedValue) {
        // Lua: yalnız beklenen sahibi siler — atomik.
        const lua = `if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) else return 0 end`;
        const r = await this.client.eval(lua, 1, key, String(expectedValue));
        return r === 1;
    }

    async clear() {
        await this.client.flushdb();
    }
}

let _instance = null;

function createStore() {
    if (env.REDIS_URL) {
        try {
            return new RedisStore(env.REDIS_URL);
        } catch (err) {
            logger.warn('peerStore: RedisStore yüklenemedi, MemoryStore fallback', {
                err: err.message,
            });
            return new MemoryStore();
        }
    }
    return new MemoryStore();
}

function getStore() {
    if (!_instance) _instance = createStore();
    return _instance;
}

function _resetForTests() {
    _instance = new MemoryStore();
}

module.exports = {
    getStore,
    MemoryStore,
    RedisStore,
    TTL_MS_DEFAULT,
    _resetForTests,
};
