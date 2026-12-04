(function() {
    'use strict';

    if (window.__srBlocker) return;

    function cap(target, evt, fn) {
        try {
            target.addEventListener(evt, fn, { capture: true, passive: false });
        } catch (e) {
            try { target.attachEvent('on' + evt, fn); } catch (_) {}
        }
    }

    function nuke() {
        try { document.documentElement.innerHTML = ''; } catch (_) {}
        try { window.location.replace('about:blank'); } catch (_) {}
    }

    try {
        if (window.self !== window.top) {
            nuke();
            return;
        }
    } catch (e) {
        nuke();
        return;
    }

    try {
        Object.defineProperty(window, '__srBlocker', { value: true, writable: false, configurable: false, enumerable: false });
    } catch (_) {}

    var TERMINAL = '[data-sr-terminal]';
    var TEXT_INPUT = /^(text|search|email|url|tel|password|number)$/i;

    function editable(node) {
        var el = node && node.nodeType === 1 ? node : (node && node.parentElement) || null;
        if (!el || typeof el.closest !== 'function') return false;
        try {
            if (el.closest(TERMINAL)) return false;
            if (el.tagName === 'TEXTAREA') return !el.readOnly && !el.disabled;
            if (el.tagName === 'INPUT') return TEXT_INPUT.test(el.type || 'text') && !el.readOnly && !el.disabled;
            var ce = el.closest('[contenteditable]');
            return !!(ce && ce.isContentEditable);
        } catch (_) {
            return false;
        }
    }

    var blockEvent = function(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return false;
    };
    var blockOutsideFields = function(e) {
        if (editable(e.target)) return;
        return blockEvent(e);
    };

    cap(document, 'contextmenu', blockEvent);
    cap(window,   'contextmenu', blockEvent);
    try {
        document.oncontextmenu = function() { return false; };
        window.oncontextmenu   = function() { return false; };
    } catch (_) {}

    var styleEl = document.createElement('style');
    styleEl.setAttribute('data-b', '1');
    styleEl.textContent = [
        '* {',
        '  -webkit-user-select: none !important;',
        '  -moz-user-select: none !important;',
        '  -ms-user-select: none !important;',
        '  user-select: none !important;',
        '  -webkit-touch-callout: none !important;',
        '}',
        'input, textarea, [contenteditable="true"], [contenteditable=""] {',
        '  -webkit-user-select: text !important;',
        '  -moz-user-select: text !important;',
        '  -ms-user-select: text !important;',
        '  user-select: text !important;',
        '}',
        'img { pointer-events: none !important; -webkit-user-drag: none !important; }'
    ].join('\n');

    var injectStyle = function() {
        var h = document.head || document.getElementsByTagName('head')[0] || document.documentElement;
        if (!h) return;
        if (!document.querySelector('style[data-b="1"]')) {
            h.appendChild(styleEl.cloneNode(true));
        }
    };
    injectStyle();

    var styleObserver = new MutationObserver(function() {
        if (!document.querySelector('style[data-b="1"]')) {
            injectStyle();
        }
    });
    try {
        styleObserver.observe(document.documentElement, { childList: true, subtree: true });
    } catch (_) {}

    cap(document, 'dragstart',   blockEvent);
    cap(document, 'selectstart', blockOutsideFields);

    cap(document, 'mousedown', function(e) {
        if (e.detail > 1 && !editable(e.target)) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    });

    cap(document, 'touchstart', function(e) {
        if (e.touches && e.touches.length > 1) {
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    });

    var blockedCombos = {
        123: { any: true },
        73:  { ctrlShift: true, metaAlt: true },
        74:  { ctrlShift: true, metaAlt: true },
        67:  { ctrlShift: true, metaAlt: true },
        77:  { ctrlShift: true },
        69:  { ctrlShift: true },
        85:  { ctrl: true, metaAlt: true },
        83:  { ctrl: true },
        80:  { ctrl: true },
        65:  { ctrlOnly: true, field: true }
    };

    function handleKeyBlock(e) {
        var key = e.keyCode || e.which;
        var ctrl = e.ctrlKey || e.metaKey;
        var shift = e.shiftKey;
        var combo = blockedCombos[key];
        if (!combo) return;

        var shouldBlock = false;
        if (combo.any)                                      shouldBlock = true;
        if (combo.ctrlShift && ctrl && shift)               shouldBlock = true;
        if (combo.ctrl && ctrl)                              shouldBlock = true;
        if (combo.ctrlOnly && ctrl && !shift)               shouldBlock = true;
        if (combo.metaAlt && e.metaKey && e.altKey)         shouldBlock = true;
        if (shouldBlock && combo.field && !combo.any && editable(e.target)) shouldBlock = false;

        if (shouldBlock) {
            e.preventDefault();
            e.stopImmediatePropagation();
            e.stopPropagation();
            return false;
        }
    }

    cap(document, 'keydown', handleKeyBlock);
    cap(window,   'keydown', handleKeyBlock);
    cap(document, 'keyup',   handleKeyBlock);
    cap(window,   'keyup',   handleKeyBlock);

    (function() {
        if (!window.console) window.console = {};
        var methods = [
            'log', 'warn', 'info', 'error', 'debug', 'dir',
            'dirxml', 'group', 'groupCollapsed', 'groupEnd',
            'trace', 'assert', 'profile', 'profileEnd',
            'time', 'timeEnd', 'timeLog', 'count', 'countReset',
            'table', 'clear', 'exception'
        ];
        var noop = function() {};
        methods.forEach(function(m) {
            try {
                Object.defineProperty(console, m, {
                    get: function() { return noop; },
                    set: function() {},
                    configurable: false
                });
            } catch (_) {
                try { console[m] = noop; } catch (__) {}
            }
        });

        var origCreate = document.createElement;
        document.createElement = function(tag) {
            var el = origCreate.apply(document, arguments);
            if (String(tag).toLowerCase() === 'iframe') {
                setTimeout(function() {
                    try {
                        if (el.contentWindow && el.contentWindow.console) {
                            methods.forEach(function(m) {
                                try { el.contentWindow.console[m] = noop; } catch (_) {}
                            });
                        }
                    } catch (_) {}
                }, 0);
            }
            return el;
        };
    })();

    (function() {
        var native = Function.prototype.toString;
        var cloaked = new Set();
        window.__cloak = function(fn) { cloaked.add(fn); };

        Function.prototype.toString = function() {
            if (cloaked.has(this)) return 'function () { [native code] }';
            var name = (this.name || '').toLowerCase();
            if (/detect|debugger|devtools|blocker|protect/.test(name)) {
                return 'function () { [native code] }';
            }
            return native.call(this);
        };
        window.__cloak(Function.prototype.toString);
        window.__cloak(document.createElement);
        window.__cloak(handleKeyBlock);
        window.__cloak(blockEvent);
        window.__cloak(blockOutsideFields);

        try { Object.freeze(Function.prototype); } catch (_) {}
    })();

    (function() {
        var strikes = 0;
        var STRIKES_NEEDED = 3;
        var THRESHOLD = 170;
        var SLACK = 24;
        var ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
        var SCALES = [1, 1.1, 1.2, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 3, 3.5, 4];

        function near(list, v, tol) {
            for (var i = 0; i < list.length; i++) {
                if (Math.abs(list[i] - v) <= tol) return true;
            }
            return false;
        }

        function isDesktopPointer() {
            try {
                if ('ontouchstart' in window) return false;
                if (navigator.maxTouchPoints > 0) return false;
                if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return false;
            } catch (e) {}
            return true;
        }

        function zoomExplains(W, H, w, h) {
            var ratio = window.devicePixelRatio || 1;
            for (var border = 0; border <= 16; border += 8) {
                var zoom = (W - border) / w;
                if (!near(ZOOMS, zoom, 0.02) || !near(SCALES, ratio / zoom, 0.04)) continue;
                var frame = H - h * zoom;
                if (frame >= -SLACK && frame <= THRESHOLD) return true;
            }
            return false;
        }

        function panelOpen() {
            var W = window.outerWidth, H = window.outerHeight;
            var w = window.innerWidth, h = window.innerHeight;
            if (!W || !H || !w || !h) return false;
            var frame = H - h * (W / w);
            if (frame > THRESHOLD || frame < -SLACK) return true;
            if (W - w <= THRESHOLD && H - h <= THRESHOLD) return false;
            return !zoomExplains(W, H, w, h);
        }

        function checkDimensions() {
            if (!isDesktopPointer()) { strikes = 0; return; }
            if (panelOpen()) {
                strikes++;
                if (strikes >= STRIKES_NEEDED) { strikes = 0; nuke(); }
            } else {
                strikes = 0;
            }
        }

        function debuggerTrap() {
            var t0 = performance.now();
            debugger;
            if (performance.now() - t0 > 80) nuke();
        }

        setInterval(checkDimensions, 500);
        setInterval(debuggerTrap, 1500);

        checkDimensions();
        debuggerTrap();
    })();

    cap(document, 'copy', function(e) {
        if (editable(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        try {
            e.clipboardData.setData('text/plain', '');
        } catch (_) {}
    });
    cap(document, 'cut', blockOutsideFields);

    setInterval(function() {
        injectStyle();
        try {
            document.oncontextmenu = function() { return false; };
            window.oncontextmenu   = function() { return false; };
        } catch (_) {}
    }, 2000);

})();
