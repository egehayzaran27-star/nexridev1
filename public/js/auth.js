/* global localStorage, window */
(function () {
    'use strict';

    const KEY_USER = 'user';
    const KEY_TOKEN = 'token';

    const Auth = {
        getUser() {
            try {
                return JSON.parse(localStorage.getItem(KEY_USER));
            } catch (_e) {
                return null;
            }
        },
        getToken() {
            return localStorage.getItem(KEY_TOKEN);
        },
        setUser(user, token) {
            localStorage.setItem(KEY_USER, JSON.stringify(user));
            if (token) localStorage.setItem(KEY_TOKEN, token);
        },
        updateUser(patch) {
            const user = Auth.getUser();
            if (!user) return;
            Object.assign(user, patch);
            localStorage.setItem(KEY_USER, JSON.stringify(user));
        },
        logout(redirectTo = '/') {
            localStorage.removeItem(KEY_USER);
            localStorage.removeItem(KEY_TOKEN);
            window.location.href = redirectTo;
        },
        isAdmin() {
            const u = Auth.getUser();
            return !!(u && u.role === 'admin');
        },
        isDriver() {
            const u = Auth.getUser();
            return !!(u && (u.role === 'driver' || u.isDriver));
        },
    };

    window.Auth = Auth;
})();
