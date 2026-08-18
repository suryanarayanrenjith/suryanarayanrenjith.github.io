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
            isEphemeral: true
        };
        return api;
    }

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

    win.__storageIsEphemeral = replaced.length > 0;
})(window);
