(function() {
    'use strict';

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

    var blockEvent = function(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return false;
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
        // Form fields are exempt. A blanket `user-select: none` on `*` also
        // hits <input> and <textarea>, where it stops the caret from
        // selecting text the *visitor themselves* just typed: no
        // double-click-to-select-a-word, no shift-arrow, no drag-select. That
        // broke the terminal prompt, the contact form and the resume form for
        // everyone, protected nothing (there is no site content in an empty
        // field), and is especially punishing for anyone editing by keyboard.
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
    cap(document, 'selectstart', blockEvent);

    cap(document, 'mousedown', function(e) {
        if (e.detail > 1) {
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
        73:  { ctrlShift: true },    
        74:  { ctrlShift: true },    
        67:  { ctrlShift: true },   
        77:  { ctrlShift: true },    
        69:  { ctrlShift: true },    
        85:  { ctrl: true },         
        83:  { ctrl: true },         
        80:  { ctrl: true },         
        65:  { ctrlOnly: true }      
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

        var origCreate = document.createElement.bind(document);
        document.createElement = function(tag) {
            var el = origCreate(tag);
            if (tag.toLowerCase() === 'iframe') {
                var origAppend = el.appendChild;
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
        window.__cloak(handleKeyBlock);
        window.__cloak(blockEvent);

            try { Object.freeze(Function.prototype); } catch (_) {}
    })();

    (function() {
        /* The viewport-size heuristic for a docked inspector, made safe
         * against the false positives that were destroying working pages.
         *
         * The original compared outerWidth/outerHeight against inner* with a
         * ~100px threshold and called nuke() — which wipes the document and
         * navigates to about:blank — the first time either exceeded it. Three
         * completely ordinary situations trip that:
         *
         *   • Mobile browsers. On Android Chrome, outerHeight includes the
         *     URL bar and system chrome while innerHeight does not, so the
         *     difference sits well over 100px on a normal phone with no
         *     inspector anywhere near it.
         *   • Any browser-side panel — Firefox's sidebar, a translation bar,
         *     an extension's docked panel, a password-manager banner.
         *   • The moment of a window resize, where the two values are read
         *     mid-transition and briefly disagree.
         *
         * The tightened version only applies the check on pointer-driven
         * desktop environments, requires the discrepancy to persist across
         * several samples rather than firing on a single reading, and uses a
         * threshold in line with real inspector sizes. It still catches a
         * docked inspector; it no longer catches a phone. */
        var strikes = 0;
        var STRIKES_NEEDED = 3;

        function isDesktopPointer() {
            try {
                if ('ontouchstart' in window) return false;
                if (navigator.maxTouchPoints > 0) return false;
                if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return false;
            } catch (e) {}
            return true;
        }

        function checkDimensions() {
            if (!isDesktopPointer()) { strikes = 0; return; }

            var threshold = 170;
            var widthDiff  = window.outerWidth  - window.innerWidth;
            var heightDiff = window.outerHeight - window.innerHeight;

            if (widthDiff > threshold || heightDiff > threshold) {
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


        function consoleTrap() {
            var sentinel = { toString: function() { nuke(); return ''; } };
            try {
                Object.defineProperty(sentinel, 'id', {
                    get: function() { nuke(); }
                });
            } catch (_) {}
            try { console.log('%c', sentinel); } catch (_) {}
            try { console.dir(sentinel); } catch (_) {}
        }

        function elementTrap() {
            var el = document.createElement('div');
            var accessed = false;
            Object.defineProperty(el, 'id', {
                get: function() {
                    if (!accessed) { accessed = true; nuke(); }
                    return '';
                }
            });
            try { console.log(el); } catch (_) {}
        }

        function firebugCheck() {
            if (window.Firebug && window.Firebug.chrome && window.Firebug.chrome.isInitialized) {
                nuke();
            }
        }

        setInterval(checkDimensions, 500);
        setInterval(debuggerTrap, 1500);
        setInterval(function() { consoleTrap(); elementTrap(); }, 3000);
        setInterval(firebugCheck, 5000);

        checkDimensions();
        debuggerTrap();
    })();

    cap(document, 'copy', function(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
        try {
            e.clipboardData.setData('text/plain', '');
        } catch (_) {}
    });
    cap(document, 'cut', blockEvent);

    setInterval(function() {
        injectStyle();
        try {
            document.oncontextmenu = function() { return false; };
            window.oncontextmenu   = function() { return false; };
        } catch (_) {}
    }, 2000);

})();
