/**
 * Icon hydration — promotes CSS-masked icons to real inline SVG.
 *
 * WHY
 * ---
 * `/vendor/icons.css` paints each icon by masking a `background-color:
 * currentColor` box with an inline SVG (see scripts/icons.mjs). That is the
 * right primary technique: it needs no font, no script, and no second
 * request, so icons survive blocked webfonts and disabled scripting.
 *
 * It has one weakness, and it is a rendering one rather than a logic one.
 * A masked element is painted through the compositor's mask path, and that
 * path is fragile inside layers that are being transformed in 3D — which is
 * exactly what the Connections cards do:
 *
 *     .links-grid { perspective: 400px }
 *     .link-card  { transform-style: preserve-3d; will-change: transform }
 *     .link-card:hover { transform: rotateX(12deg) rotateY(-12deg) scale(1.12) }
 *     .link-card:hover .link-icon { animation: bounce … }
 *
 * A masked child inside a promoted, 3D-transformed, animating layer can lose
 * its mask raster on some GPU/driver combinations and simply stop being
 * painted — the element is still there, still `opacity: 1`, still the right
 * size, but nothing appears. It is driver-dependent, which is why it shows on
 * one machine and not another.
 *
 * Inline SVG is not painted through the mask path at all. A `<path
 * fill="currentColor">` goes through ordinary content rendering, inherits
 * colour the same way, and is immune to that whole class of artifact. This is
 * also what Font Awesome's own JavaScript build does — it replaces every
 * `<i>` with an `<svg>` — so it is a well-travelled approach rather than a
 * workaround.
 *
 * NO EXTRA PAYLOAD
 * ----------------
 * The geometry is not shipped twice. It is read back out of the stylesheet:
 * `getComputedStyle(el).maskImage` hands back the same `data:image/svg+xml`
 * URI the CSS set, and the viewBox and path are parsed straight out of it.
 * So this file stays a couple of KB no matter how many icons exist, it can
 * never disagree with the CSS, and any icon added to icons.css later is
 * hydrated automatically with no change here.
 *
 * FAILURE BEHAVIOUR
 * -----------------
 * Purely additive. If this script does not load, does not run, or cannot
 * parse a mask, the icon simply stays as the masked element it already was
 * and renders exactly as it does today.
 */
(function () {
    'use strict';

    if (!window.getComputedStyle || !document.createElementNS || !document.querySelectorAll) {
        return;
    }

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var SELECTOR = 'i[class*="fa-"], span[class*="fa-"], b[class*="fa-"]';
    var MARK = 'data-sr-icon';

    // Parsed geometry, keyed by the raw data URI — a page typically shows a
    // handful of distinct icons, so this collapses to a few entries.
    var cache = Object.create(null);

    function geometryFor(el) {
        var cs;
        try { cs = window.getComputedStyle(el); } catch (e) { return null; }
        if (!cs) return null;

        var raw = cs.maskImage || cs.webkitMaskImage || '';
        if (!raw || raw === 'none') return null;

        var match = /url\(\s*["']?\s*data:image\/svg\+xml,([\s\S]*?)\s*["']?\s*\)/.exec(raw);
        if (!match) return null;

        var key = match[1];
        if (key in cache) return cache[key];

        var markup;
        try { markup = decodeURIComponent(key); } catch (e) { markup = key; }

        var viewBox = /viewBox\s*=\s*['"]([^'"]+)['"]/.exec(markup);
        var path = /\sd\s*=\s*['"]([^'"]+)['"]/.exec(markup);

        cache[key] = (viewBox && path)
            ? { viewBox: viewBox[1], d: path[1] }
            : null;
        return cache[key];
    }

    function hydrate(el) {
        if (!el || el.nodeType !== 1) return;
        if (el.getAttribute(MARK)) return;

        var geo = geometryFor(el);
        if (!geo) return;

        var svg = document.createElementNS(SVG_NS, 'svg');

        // Keep the classes so every existing rule — sizing from icons.css,
        // `.link-icon`, `.p4-icon-marker`, the light-theme colour overrides —
        // continues to match. Inline styles, ids and data attributes ride
        // along for the same reason.
        for (var i = 0; i < el.attributes.length; i++) {
            var attr = el.attributes[i];
            var name = attr.name;
            if (name === 'class' || name === 'style' || name === 'id' ||
                name === 'title' || name === 'role' || name.indexOf('data-') === 0) {
                try { svg.setAttribute(name, attr.value); } catch (e) {}
            }
        }

        svg.setAttribute('viewBox', geo.viewBox);
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.setAttribute(MARK, '1');

        var path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('d', geo.d);
        svg.appendChild(path);

        if (el.parentNode) el.parentNode.replaceChild(svg, el);
    }

    function hydrateTree(root) {
        if (!root || root.nodeType !== 1) return;
        try {
            if (root.matches && root.matches(SELECTOR)) hydrate(root);
            var found = root.querySelectorAll(SELECTOR);
            // Live-ish list: replaceChild mutates the DOM, so snapshot first.
            for (var i = found.length - 1; i >= 0; i--) hydrate(found[i]);
        } catch (e) {}
    }

    function hydrateDocument() {
        hydrateTree(document.body || document.documentElement);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hydrateDocument);
    } else {
        hydrateDocument();
    }
    // Stylesheets may still be arriving when DOMContentLoaded fires; without
    // the computed mask there is nothing to read, so sweep again at load.
    window.addEventListener('load', hydrateDocument);

    // Section content, terminal output and modal panes are all injected after
    // the fact. Batch added nodes into one pass per frame so a chatty
    // terminal cannot turn this into per-mutation work.
    if (typeof MutationObserver === 'function') {
        var queue = [];
        var scheduled = false;

        function flush() {
            scheduled = false;
            var batch = queue;
            queue = [];
            for (var i = 0; i < batch.length; i++) hydrateTree(batch[i]);
        }

        var schedule = window.requestAnimationFrame
            ? function () { window.requestAnimationFrame(flush); }
            : function () { setTimeout(flush, 16); };

        try {
            new MutationObserver(function (mutations) {
                for (var i = 0; i < mutations.length; i++) {
                    var added = mutations[i].addedNodes;
                    for (var j = 0; j < added.length; j++) {
                        if (added[j].nodeType === 1) queue.push(added[j]);
                    }
                }
                if (queue.length && !scheduled) {
                    scheduled = true;
                    schedule();
                }
            }).observe(document.documentElement, { childList: true, subtree: true });
        } catch (e) {}
    }
})();
