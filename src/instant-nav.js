(function () {
    'use strict';

    if (!document.head) return;

    // --- Connection / data-saver guard -------------------------------------
    var conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    if (conn && conn.saveData) return;
    if (conn && /(?:^|\b)(?:slow-2g|2g)$/.test(conn.effectiveType || '')) return;
    try {
        if (window.matchMedia && window.matchMedia('(prefers-reduced-data: reduce)').matches) return;
    } catch (e) {}

    var ORIGIN = location.origin;

    // The Goto redirector resolves a destination and bounces away — there is
    // no stable page to warm, so it is excluded from every layer.
    function isExcludedPath(pathname) {
        return pathname.indexOf('/Goto/') === 0;
    }

    function navigable(a) {
        if (!a || a.tagName !== 'A') return false;
        if (a.hasAttribute('download') || a.hasAttribute('data-no-prefetch')) return false;
        if ((a.getAttribute('rel') || '').toLowerCase().indexOf('external') !== -1) return false;
        if (a.origin !== ORIGIN) return false;
        if (a.protocol !== 'http:' && a.protocol !== 'https:') return false;
        // In-page (hash / current document) links — nothing new to load.
        if (a.pathname === location.pathname && a.search === location.search) return false;
        if (isExcludedPath(a.pathname)) return false;
        return true;
    }

    // --- 1. Speculation Rules (preferred, Chromium) ------------------------
    var supportsSpecRules =
        typeof HTMLScriptElement !== 'undefined' &&
        typeof HTMLScriptElement.supports === 'function' &&
        HTMLScriptElement.supports('speculationrules');

    if (supportsSpecRules) {
        try {
            var spec = document.createElement('script');
            spec.type = 'speculationrules';
            spec.textContent = JSON.stringify({
                prefetch: [{
                    source: 'document',
                    where: {
                        and: [
                            { href_matches: '/*' },
                            { not: { href_matches: '/Goto/*' } },
                            { not: { selector_matches: '[data-no-prefetch]' } },
                            { not: { selector_matches: '[download]' } },
                            { not: { selector_matches: '[rel~="external"]' } }
                        ]
                    },
                    eagerness: 'moderate'
                }]
            });
            document.head.appendChild(spec);
            return; // Browser now handles intent-based prefetching natively.
        } catch (e) {
            // Fall through to the manual fallback below.
        }
    }

    // --- 2. Manual prefetch-on-intent fallback -----------------------------
    var seen = Object.create(null);
    var active = 0;
    var MAX_ACTIVE = 3;

    function release() {
        if (active > 0) active--;
    }

    function prefetch(href) {
        if (seen[href] || active >= MAX_ACTIVE) return;
        seen[href] = true;
        active++;
        var link = document.createElement('link');
        link.rel = 'prefetch';
        link.as = 'document';
        link.href = href;
        link.addEventListener('load', release);
        link.addEventListener('error', release);
        document.head.appendChild(link);
    }

    function onIntent(e) {
        var target = e.target;
        var a = target && target.closest ? target.closest('a') : null;
        if (navigable(a)) prefetch(a.href);
    }

    document.addEventListener('pointerover', onIntent, { capture: true, passive: true });
    document.addEventListener('focusin', onIntent, { passive: true });
    document.addEventListener('touchstart', onIntent, { capture: true, passive: true });
})();
