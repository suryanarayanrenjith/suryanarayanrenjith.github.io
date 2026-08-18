(function () {
    'use strict';

    if (!window.getComputedStyle || !document.createElementNS || !document.querySelectorAll) {
        return;
    }

    var SVG_NS = 'http://www.w3.org/2000/svg';
    var SELECTOR = 'i[class*="fa-"], span[class*="fa-"], b[class*="fa-"]';
    var MARK = 'data-sr-icon';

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
    window.addEventListener('load', hydrateDocument);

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
