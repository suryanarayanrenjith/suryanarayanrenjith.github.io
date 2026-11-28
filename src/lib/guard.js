(function (w, d) {
    'use strict';

    try {
        if (w.self !== w.top) {
            d.documentElement.style.setProperty('display', 'none', 'important');
            try { w.top.location.replace(w.self.location.href); } catch (e) {}
            return;
        }
    } catch (e) {
        try { d.documentElement.style.setProperty('display', 'none', 'important'); } catch (e2) {}
        return;
    }

    var VERIFY = 'https://surya-verify.vercel.app';
    var PASS_KEY = 'sr.pass';
    var TIMEOUT_MS = 6000;
    var script = d.currentScript;
    var proxyCheck = !(script && script.getAttribute('data-proxy') === 'off');

    if (typeof w.fetch !== 'function' || typeof w.Promise !== 'function') return;

    function store(kind) {
        try { return w[kind]; } catch (e) { return null; }
    }

    function readPass() {
        try {
            var raw = store('sessionStorage') && store('sessionStorage').getItem(PASS_KEY);
            if (!raw) return null;
            var p = JSON.parse(raw);
            if (!p || typeof p.t !== 'string' || typeof p.e !== 'number') return null;
            if (p.e - Date.now() < 60000) return null;
            return p.t;
        } catch (e) {
            return null;
        }
    }

    function writePass(token, exp) {
        try { store('sessionStorage').setItem(PASS_KEY, JSON.stringify({ t: token, e: exp })); } catch (e) {}
    }

    function clearPass() {
        try { store('sessionStorage').removeItem(PASS_KEY); } catch (e) {}
    }

    function timed(url, init) {
        var opts = init || {};
        var controller = null;
        try {
            if (typeof AbortController === 'function') {
                controller = new AbortController();
                opts.signal = controller.signal;
            }
        } catch (e) {}
        return new Promise(function (resolve, reject) {
            var done = false;
            var timer = setTimeout(function () {
                if (done) return;
                done = true;
                if (controller) { try { controller.abort(); } catch (e) {} }
                reject(new Error('timeout'));
            }, TIMEOUT_MS);
            w.fetch(url, opts).then(function (res) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve(res);
            }, function (err) {
                if (done) return;
                done = true;
                clearTimeout(timer);
                reject(err);
            });
        });
    }

    function fingerprint() {
        try {
            return navigator.userAgent + '-' + screen.width + '-' + screen.height +
                   '-' + navigator.language + '-' + w.devicePixelRatio;
        } catch (e) {
            return 'unavailable';
        }
    }

    function reloadFlag() {
        var ls = store('localStorage');
        var now = Date.now();
        var flag = false;
        try {
            var last = ls && ls.getItem('lastRefresh');
            flag = !!(last && now - parseInt(last, 10) < 2000);
            if (ls) ls.setItem('lastRefresh', String(now));
        } catch (e) {}
        return flag;
    }

    var inflight = null;

    function verify(suspicious) {
        return timed(VERIFY + '/api/verify-user', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'omit',
            body: JSON.stringify({ fingerprint: fingerprint(), suspicious: !!suspicious })
        }).then(function (res) {
            if (res.status !== 200 && res.status !== 403) return null;
            return res.json()['catch'](function () { return null; });
        }).then(function (data) {
            if (!data || typeof data !== 'object') return null;
            if (data.suspicious === true || data.verified === false) {
                clearPass();
                w.location.replace('/404');
                return null;
            }
            if (typeof data.pass === 'string' && data.pass.length < 256 && typeof data.passExp === 'number') {
                writePass(data.pass, data.passExp);
                return data.pass;
            }
            return null;
        })['catch'](function () { return null; });
    }

    var lastAttempt = 0;

    function settle(t) {
        inflight = null;
        lastAttempt = Date.now();
        return t;
    }

    function pass(force) {
        if (!force) {
            var cached = readPass();
            if (cached) return Promise.resolve(cached);
        } else {
            clearPass();
        }
        if (inflight) return inflight;
        if (Date.now() - lastAttempt < (force ? 15000 : 60000)) return Promise.resolve(null);
        inflight = verify(false).then(settle);
        return inflight;
    }

    function passWithin(ms) {
        return new Promise(function (resolve) {
            var timer = setTimeout(function () { resolve(null); }, ms);
            pass(false).then(function (t) {
                clearTimeout(timer);
                resolve(t);
            }, function () {
                clearTimeout(timer);
                resolve(null);
            });
        });
    }

    function merged(init, token) {
        var src = init || {};
        var out = {};
        for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) out[k] = src[k];
        var headers = {};
        var h = src.headers;
        if (h && typeof h.forEach === 'function' && !(h instanceof Array)) {
            h.forEach(function (v, name) { headers[name] = v; });
        } else if (h) {
            for (var n in h) if (Object.prototype.hasOwnProperty.call(h, n)) headers[n] = h[n];
        }
        if (token) headers['X-Surya-Pass'] = token;
        out.headers = headers;
        if (!out.credentials) out.credentials = 'omit';
        return out;
    }

    function guardedFetch(url, init) {
        return pass(false).then(function (token) {
            return w.fetch(url, merged(init, token)).then(function (res) {
                if (res.status !== 428) return res;
                return pass(true).then(function (fresh) {
                    return w.fetch(url, merged(init, fresh));
                });
            });
        });
    }

    inflight = verify(reloadFlag()).then(settle);

    if (proxyCheck) {
        timed(VERIFY + '/api/verify-proxy', { method: 'GET', mode: 'cors', credentials: 'omit' })
            .then(function (res) { return res.ok ? res.json() : null; })
            .then(function (data) { if (data === true) w.location.replace('/policy.html'); })['catch'](function () {});
    }

    var api = { pass: pass, passWithin: passWithin, fetch: guardedFetch };
    try { Object.freeze(api); } catch (e) {}
    try {
        Object.defineProperty(w, 'SuryaGuard', { value: api, writable: false, configurable: false });
    } catch (e) {
        w.SuryaGuard = api;
    }
})(window, document);
