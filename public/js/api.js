/* global window, fetch, io */
(function () {
    'use strict';

    /**
     * Kimlikli fetch sarmalayıcısı.
     * 401 → otomatik logout. Diğer hatalar çağırana bırakılır.
     */
    async function api(endpoint, options = {}) {
        const token = window.Auth?.getToken();
        const headers = {
            'Content-Type': 'application/json',
            ...(token && { Authorization: `Bearer ${token}` }),
            ...(options.headers || {}),
        };

        const res = await fetch(endpoint, { ...options, headers });
        if (res.status === 401) {
            window.Auth?.logout();
            return undefined;
        }
        return res;
    }

    /**
     * JSON kısayolu — başarısızsa { error } cevabı atar.
     */
    api.json = async function (endpoint, options = {}) {
        const res = await api(endpoint, options);
        if (!res) return null;
        const ct = res.headers.get('content-type') || '';
        return ct.includes('application/json') ? res.json() : res.text();
    };

    /**
     * Socket.io bağlantısı — JWT auth ile.
     */
    api.connectSocket = function () {
        const token = window.Auth?.getToken();
        if (!token || typeof io !== 'function') return null;
        return io({ auth: { token } });
    };

    window.Api = api;
})();
