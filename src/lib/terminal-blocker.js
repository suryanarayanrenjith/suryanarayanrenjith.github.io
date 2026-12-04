(function (w, d) {
    'use strict';

    try {
        if (w.self !== w.top) return;
    } catch (e) {
        return;
    }
    if (Object.prototype.hasOwnProperty.call(w, '__srTerminalBlocker')) return;

    var SCOPE = '[data-sr-terminal]';
    var SHELL_KEYS = { 65: 1, 80: 16, 85: 21 };
    var MAX_PASTE = 65536;
    var sink = null;

    function cap(evt, fn) {
        try {
            w.addEventListener(evt, fn, { capture: true, passive: false });
        } catch (e) {}
    }

    function stop(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }

    function inScope(t) {
        return !!(t && t.nodeType === 1 && typeof t.closest === 'function' && t.closest(SCOPE));
    }

    function live(e) {
        if (!sink || !e || e.isTrusted !== true) return false;
        var t = e.target;
        if (!t || t.nodeType !== 1) return false;
        var host = sink.host;
        if (!host || !host.isConnected || !host.contains(t)) return false;
        var body = d.body;
        return !!(body && body.classList.contains('cli-overlay-open'));
    }

    cap('keydown', function (e) {
        if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return;
        var code = SHELL_KEYS[e.keyCode || e.which];
        if (!code || !live(e)) return;
        var t = e.target;
        if (t.tagName !== 'TEXTAREA' || d.activeElement !== t) return;
        stop(e);
        try { sink.send(String.fromCharCode(code)); } catch (err) {}
    });

    cap('mousedown', function (e) {
        if (!(e.detail > 1) || e.button !== 0 || !live(e)) return;
        stop(e);
        try { sink.select(e.clientX, e.clientY, e.detail); } catch (err) {}
    });

    cap('paste', function (e) {
        if (!live(e)) return;
        var text = '';
        try { text = e.clipboardData ? e.clipboardData.getData('text/plain') : ''; } catch (err) {}
        if (text.length <= MAX_PASTE) return;
        stop(e);
        try { sink.refused('paste'); } catch (err) {}
    });

    function dropGuard(e) {
        if (!inScope(e.target)) return;
        stop(e);
        try { if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'; } catch (err) {}
    }
    cap('dragenter', dropGuard);
    cap('dragover', dropGuard);
    cap('drop', dropGuard);

    var noop = function () {};
    var api = {
        attach: function (opts) {
            if (!opts || typeof opts !== 'object' || typeof opts.send !== 'function') return null;
            var host = opts.host;
            if (!host || host.nodeType !== 1 || !host.isConnected || !inScope(host)) return null;
            if (sink && sink.host && sink.host.isConnected) return null;
            var entry = {
                host: host,
                send: opts.send,
                select: typeof opts.select === 'function' ? opts.select : noop,
                refused: typeof opts.refused === 'function' ? opts.refused : noop
            };
            sink = entry;
            return function () {
                if (sink === entry) sink = null;
            };
        }
    };
    try { Object.freeze(api); } catch (e) {}
    try {
        Object.defineProperty(w, '__srTerminalBlocker', { value: api, writable: false, configurable: false, enumerable: false });
    } catch (e) {}
})(window, document);
