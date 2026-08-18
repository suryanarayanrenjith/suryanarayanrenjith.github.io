#!/usr/bin/env node

import { promises as fs } from 'node:fs';
import path from 'node:path';

const FA_PKG = '@fortawesome/fontawesome-free';

const EXTERNAL_ICONS = [
    'globe', 'lightbulb', 'arrow-up-right-from-square', 'address-card',
    'paper-plane', 'rocket', 'github', 'linkedin', 'twitter',

    'x-twitter', 'discord', 'instagram', 'youtube', 'gitlab', 'stack-overflow',
    'envelope', 'link', 'code', 'code-branch', 'star',
    'chevron-left', 'chevron-right', 'chevron-up', 'chevron-down',
    'arrow-left', 'arrow-right', 'up-right-from-square',
    'circle-check', 'circle-info', 'circle-exclamation', 'circle-xmark',
    'triangle-exclamation', 'check', 'xmark',
    'magnifying-glass', 'gear', 'user', 'file-lines', 'file-pdf', 'folder',
    'briefcase', 'graduation-cap', 'laptop-code', 'shield-halved', 'database',
    'bug', 'lock', 'eye', 'calendar', 'location-dot', 'copy', 'bolt',
    'trophy', 'chart-line', 'microchip', 'play', 'pause', 'gamepad', 'music',
    'moon', 'sun', 'spinner', 'book', 'building'
];

const NON_ICON_TOKENS = new Set([
    'fa', 'fas', 'far', 'fab', 'fal', 'fad', 'fat',
    'fa-solid', 'fa-regular', 'fa-brands', 'fa-light', 'fa-thin', 'fa-duotone',
    'fa-classic', 'fa-sharp', 'fa-fw', 'fa-li', 'fa-ul', 'fa-border',
    'fa-pull-left', 'fa-pull-right', 'fa-spin', 'fa-spin-pulse',
    'fa-spin-reverse', 'fa-pulse', 'fa-beat', 'fa-fade', 'fa-beat-fade',
    'fa-bounce', 'fa-flip', 'fa-shake', 'fa-inverse', 'fa-stack',
    'fa-stack-1x', 'fa-stack-2x', 'fa-rotate-90', 'fa-rotate-180',
    'fa-rotate-270', 'fa-rotate-by', 'fa-flip-horizontal', 'fa-flip-vertical',
    'fa-flip-both', 'fa-2xs', 'fa-xs', 'fa-sm', 'fa-lg', 'fa-xl', 'fa-2xl',
    'fa-1x', 'fa-2x', 'fa-3x', 'fa-4x', 'fa-5x', 'fa-6x', 'fa-7x', 'fa-8x',
    'fa-9x', 'fa-10x', 'fa-width-auto',
    'fa-test', 'fa-fallback-notice'
]);

const SCAN_EXTENSIONS = ['.html', '.css', '.js', '.mjs'];
const SCAN_SKIP_DIRS = new Set(['vendor', 'node_modules']);

const FALLBACK_SVG = {
    viewBox: '0 0 512 512',
    path: 'M256 176a80 80 0 1 0 0 160 80 80 0 1 0 0-160z',
    ratio: 1
};

async function loadIconIndex(nodeModulesDir) {
    const metaPath = path.join(
        nodeModulesDir, FA_PKG, 'metadata', 'icon-families.json'
    );
    const families = JSON.parse(await fs.readFile(metaPath, 'utf8'));

    const index = new Map();

    const addStyles = (name, entry) => {
        const styles = {};
        const classic = entry.svgs && entry.svgs.classic;
        if (!classic) return;
        for (const style of ['solid', 'regular', 'brands']) {
            const svg = classic[style];
            if (!svg || !svg.path) continue;
            const width = Number(svg.width) || 512;
            const height = Number(svg.height) || 512;
            styles[style] = {
                viewBox: `0 0 ${width} ${height}`,
                path: svg.path,
                ratio: width / height
            };
        }
        if (Object.keys(styles).length) index.set(name, styles);
    };

    for (const [name, entry] of Object.entries(families)) {
        addStyles(name, entry);
    }

    for (const [name, entry] of Object.entries(families)) {
        const aliases = (entry.aliases && entry.aliases.names) || [];
        const canonical = index.get(name);
        if (!canonical) continue;
        for (const alias of aliases) {
            if (!index.has(alias)) index.set(alias, canonical);
        }
    }

    return index;
}

async function* walk(dir) {
    let entries;
    try {
        entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
        return;
    }
    for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
            if (SCAN_SKIP_DIRS.has(e.name)) continue;
            yield* walk(full);
        } else if (
            e.isFile() &&
            SCAN_EXTENSIONS.some((ext) => e.name.toLowerCase().endsWith(ext))
        ) {
            yield full;
        }
    }
}

const TOKEN_RE = /\bfa-[a-z0-9]+(?:-[a-z0-9]+)*/g;

async function scanUsedIconNames(srcDir) {
    const found = new Set();
    for await (const file of walk(srcDir)) {
        const text = await fs.readFile(file, 'utf8');
        for (const match of text.match(TOKEN_RE) || []) {
            if (NON_ICON_TOKENS.has(match)) continue;
            found.add(match.slice(3));
        }
    }
    return found;
}

function svgDataUri({ viewBox, path: d }) {
    const svg =
        `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${viewBox}'>` +
        `<path d='${d}'/></svg>`;
    const encoded = svg
        .replace(/%/g, '%25')
        .replace(/</g, '%3C')
        .replace(/>/g, '%3E')
        .replace(/#/g, '%23')
        .replace(/"/g, '%22')
        .replace(/\{/g, '%7B')
        .replace(/\}/g, '%7D')
        .replace(/\|/g, '%7C')
        .replace(/\^/g, '%5E')
        .replace(/`/g, '%60')
        .replace(/\\/g, '%5C')
        .replace(/\r?\n/g, '');
    return `url("data:image/svg+xml,${encoded}")`;
}

const BASE_SELECTOR = [
    '.fa', '.fas', '.far', '.fab', '.fa-solid', '.fa-regular', '.fa-brands',
    '.fa-classic'
].join(',');

function buildCss(icons) {
    const out = [];

    out.push(
        '/* Surya Website icon set — Font Awesome geometry, no webfont.',
        '   Generated by scripts/icons.mjs. Do not edit by hand. */'
    );

    out.push(
        `${BASE_SELECTOR}{` +
        `--sri:${svgDataUri(FALLBACK_SVG)};` +
        'display:inline-block;' +
        'width:1.25em;height:1em;' +
        'vertical-align:-.125em;' +
        'font-style:normal;font-weight:400;line-height:1;' +
        'text-rendering:auto;' +
        'color:inherit;' +
        'background-color:currentColor;' +
        '-webkit-mask-image:var(--sri);mask-image:var(--sri);' +
        '-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;' +
        '-webkit-mask-position:center;mask-position:center;' +
        '-webkit-mask-size:contain;mask-size:contain;' +
        '}'
    );

    out.push(
        BASE_SELECTOR.split(',').map((s) => `svg${s}`).join(',') +
        '{background-color:transparent;' +
        '-webkit-mask-image:none;mask-image:none;' +
        'overflow:visible}'
    );

    for (const { name, styles } of icons) {
        const primary = styles.solid || styles.brands || styles.regular;
        if (!primary) continue;

        out.push(
            `.fa-${name}{--sri:${svgDataUri(primary)};` +
            `width:${primary.ratio.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}em}`
        );

        if (styles.regular && primary !== styles.regular) {
            out.push(
                `.fa-regular.fa-${name},.far.fa-${name}{` +
                `--sri:${svgDataUri(styles.regular)};` +
                `width:${styles.regular.ratio.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}em}`
            );
        }
        if (styles.solid && primary !== styles.solid) {
            out.push(
                `.fa-solid.fa-${name},.fas.fa-${name}{` +
                `--sri:${svgDataUri(styles.solid)};` +
                `width:${styles.solid.ratio.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}em}`
            );
        }
    }

    out.push(
        '.fa-fw{width:1.25em!important}',
        '.fa-2xs{font-size:.625em;vertical-align:.225em}',
        '.fa-xs{font-size:.75em;vertical-align:.125em}',
        '.fa-sm{font-size:.875em;vertical-align:.05em}',
        '.fa-lg{font-size:1.25em;vertical-align:-.075em}',
        '.fa-xl{font-size:1.5em;vertical-align:-.125em}',
        '.fa-2xl{font-size:2em;vertical-align:-.1875em}',
        '.fa-1x{font-size:1em}.fa-2x{font-size:2em}.fa-3x{font-size:3em}',
        '.fa-4x{font-size:4em}.fa-5x{font-size:5em}.fa-6x{font-size:6em}',
        '.fa-7x{font-size:7em}.fa-8x{font-size:8em}.fa-9x{font-size:9em}',
        '.fa-10x{font-size:10em}',
        '.fa-border{border:.08em solid currentColor;border-radius:.1em;padding:.2em .25em .15em}',
        '.fa-pull-left{float:left;margin-right:.3em}',
        '.fa-pull-right{float:right;margin-left:.3em}',
        '.fa-ul{list-style-type:none;margin-left:2.5em;padding-left:0}',
        '.fa-ul>li{position:relative}',
        '.fa-li{position:absolute;left:-2em;text-align:center;width:2em;line-height:inherit}',
        '.fa-rotate-90{transform:rotate(90deg)}',
        '.fa-rotate-180{transform:rotate(180deg)}',
        '.fa-rotate-270{transform:rotate(270deg)}',
        '.fa-flip-horizontal{transform:scaleX(-1)}',
        '.fa-flip-vertical{transform:scaleY(-1)}',
        '.fa-flip-both{transform:scale(-1)}',
        '.fa-spin{animation:fa-spin 2s linear infinite}',
        '.fa-spin-reverse{animation-direction:reverse}',
        '.fa-pulse,.fa-spin-pulse{animation:fa-spin 1s steps(8) infinite}',
        '.fa-beat{animation:fa-beat 1s ease-in-out infinite}',
        '.fa-fade{animation:fa-fade 1s cubic-bezier(.4,0,.6,1) infinite}',
        '.fa-bounce{animation:fa-bounce 1s cubic-bezier(.28,.84,.42,1) infinite}',
        '@keyframes fa-spin{0%{transform:rotate(0)}100%{transform:rotate(360deg)}}',
        '@keyframes fa-beat{0%,90%{transform:scale(1)}45%{transform:scale(1.25)}}',
        '@keyframes fa-fade{50%{opacity:.4}}',
        '@keyframes fa-bounce{0%,10%,43%,70%,100%{transform:scale(1) translateY(0)}' +
            '30%{transform:scale(1,1.1) translateY(-.5em)}' +
            '50%{transform:scale(1.05,.95) translateY(0)}}',
        '@media (prefers-reduced-motion:reduce){' +
            '.fa-spin,.fa-pulse,.fa-spin-pulse,.fa-beat,.fa-fade,.fa-bounce{' +
            'animation-delay:-1ms;animation-duration:1ms;animation-iteration-count:1}}'
    );

    out.push(
        '@supports not ((-webkit-mask-image:url("i.svg")) or (mask-image:url("i.svg"))){' +
            `${BASE_SELECTOR}{` +
                'background-color:transparent;' +
                'background-image:var(--sri);' +
                'background-repeat:no-repeat;' +
                'background-position:center;' +
                'background-size:contain;' +
                'filter:invert(1)' +
            '}' +
            BASE_SELECTOR.split(',').map((s) => `body.light-theme ${s}`).join(',') +
            '{filter:none}' +
        '}'
    );

    return out.join('\n') + '\n';
}

export async function generateIconCss({ srcDir, nodeModules }) {
    const index = await loadIconIndex(nodeModules);
    const scanned = await scanUsedIconNames(srcDir);

    const wanted = new Set([...scanned, ...EXTERNAL_ICONS]);
    const resolved = [];
    const missing = [];

    for (const name of [...wanted].sort()) {
        const styles = index.get(name);
        if (!styles) {
            if (EXTERNAL_ICONS.includes(name)) missing.push(name);
            continue;
        }
        resolved.push({ name, styles });
    }

    return { css: buildCss(resolved), count: resolved.length, missing };
}
