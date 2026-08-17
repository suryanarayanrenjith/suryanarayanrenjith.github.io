/**
 * Storage that cannot throw.
 *
 * `localStorage` and `sessionStorage` are the most deceptively dangerous APIs
 * on the platform, because they do not fail by returning null — they fail by
 * throwing, and they throw on *property access*, before you have called a
 * single method. That happens in more situations than most code accounts for:
 *
 *   • Safari in private browsing (historically, quota 0 — setItem throws)
 *   • "Block all cookies" / "Block third-party data" in every major browser
 *   • NoScript and similar extensions revoking the DOM-storage capability
 *   • file:// and sandboxed iframes with an opaque origin (SecurityError)
 *   • storage full — QuotaExceededError on an ordinary write
 *   • enterprise policy or a hardened profile disabling web storage outright
 *
 * Across this site, storage is read for genuinely optional things: a theme
 * preference, the last section, whether music was playing, a high score. Not
 * one of them is worth a broken page — yet an unguarded read at the top of an
 * inline <script> aborts that entire script block, taking every unrelated
 * feature defined below it down as well. That is how a visitor with cookies
 * disabled ends up with no navigation.
 *
 * Rather than wrapping several dozen call sites in try/catch and hoping the
 * next one is not forgotten, this replaces the two objects with a working
 * in-memory implementation whenever the real ones are unusable. Callers keep
 * their normal `localStorage.getItem(...)` code, values persist for the
 * lifetime of the page, and nothing throws. When real storage works, this
 * touches nothing at all.
 *
 * Must load first, and must not be deferred: every script that reads storage
 * has to see the replacement already in place.
 */
(function (win) {
    'use strict';

    function memoryStorage() {
        var data = Object.create(null);
        var api = {
            getItem: function (key) {
                key = String(key);
                return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
            },
            setItem: function (key, value) {
                data[String(key)] = String(value);
                api.length = Object.keys(data).length;
            },
            removeItem: function (key) {
                delete data[String(key)];
                api.length = Object.keys(data).length;
            },
            clear: function () {
                data = Object.create(null);
                api.length = 0;
            },
            key: function (index) {
                var keys = Object.keys(data);
                return index >= 0 && index < keys.length ? keys[index] : null;
            },
            length: 0,
            /* Lets feature code tell "saved" from "will not survive a reload",
               for anything that ever wants to say so. Nothing requires it. */
            isEphemeral: true
        };
        return api;
    }

    /**
     * Storage is only trustworthy if a real round-trip works. Merely reading
     * the property is not enough — Safari's private mode hands back a
     * perfectly ordinary Storage object whose setItem throws.
     */
    function usable(name) {
        try {
            var store = win[name];
            if (!store) return false;
            var probe = '__sr_probe__';
            store.setItem(probe, '1');
            var ok = store.getItem(probe) === '1';
            store.removeItem(probe);
            return ok;
        } catch (e) {
            return false;
        }
    }

    function install(name) {
        if (usable(name)) return false;
        var shim = memoryStorage();
        try {
            // An own property on `window` shadows the accessor inherited from
            // Window.prototype, which is how the replacement becomes visible
            // to plain `localStorage.getItem(...)` references.
            Object.defineProperty(win, name, {
                value: shim,
                configurable: true,
                writable: false
            });
        } catch (e) {
            try { win[name] = shim; } catch (e2) { return false; }
        }
        return true;
    }

    var replaced = [];
    if (install('localStorage')) replaced.push('localStorage');
    if (install('sessionStorage')) replaced.push('sessionStorage');

    // Read by anything that wants to avoid promising persistence it cannot
    // deliver (a "preference saved" toast, for instance).
    win.__storageIsEphemeral = replaced.length > 0;
})(window);
