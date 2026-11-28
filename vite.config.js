import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { minify as htmlMinify } from 'html-minifier-terser';
import { transform as esbuildTransform } from 'esbuild';
import { promises as fsp } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join, relative } from 'node:path';

import { brandedBanner, bold, cyan, dim, red } from './scripts/branding.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PROJECT_ROOT = __dirname;
const SRC_DIR      = resolve(PROJECT_ROOT, 'src');
const DIST_DIR     = resolve(PROJECT_ROOT, 'dist');

const r = (...p) => resolve(SRC_DIR, ...p);

const PUBLIC_SCRIPT_RE =
    /<script\b[^>]*\bsrc=["']\/[\w./-]+\.js["'][^>]*><\/script>/gi;

const VENDOR_LINK_RE =
    /<link\b[^>]*\bhref=["']\/vendor\/[\w./-]+["'][^>]*>/gi;

const protectedScripts = new Map();
const placeholderFor = (id) => `<!--@@@@@@SR_KEEP:${id}@@@@@@-->`;
const PLACEHOLDER_RESTORE_RE = /<!--@@@@@@SR_KEEP:([^@]+?)@@@@@@-->/g;

const protectPublicScriptsPlugin = () => ({
    name: 'sr-protect-public-scripts',
    enforce: 'pre',
    apply: 'build',
    transformIndexHtml: {
        order: 'pre',
        handler(html, ctx) {
            const fileKey = String(ctx?.filename || ctx?.path || '_')
                .replace(/[\\/]/g, '_');
            let i = 0;
            const protect = (match) => {
                const id = `${fileKey}#${i++}`;
                protectedScripts.set(id, match);
                return placeholderFor(id);
            };
            return html
                .replace(PUBLIC_SCRIPT_RE, protect)
                .replace(VENDOR_LINK_RE, protect);
        }
    }
});

const suryaBrandingPlugin = () => {
    let printed = false;
    return {
        name: 'sr-surya-branding',
        apply: 'build',
        enforce: 'pre',
        buildStart() {
            if (printed) return;
            printed = true;
            process.stdout.write(
                brandedBanner('Production Build') +
                `  ${cyan('→')} ${dim('Bundling, minifying, and emitting to')} ${bold('dist/')}…\n\n`
            );
        }
    };
};

const verbatimCssMinifyPlugin = () => ({
    name: 'sr-verbatim-css-minify',
    apply: 'build',
    enforce: 'post',
    async closeBundle() {
        const distDir = DIST_DIR;
        const targets = ['Contact', 'Resume'];

        async function* walkCss(dir) {
            let entries;
            try {
                entries = await fsp.readdir(dir, { withFileTypes: true });
            } catch {
                return;
            }
            for (const e of entries) {
                const full = join(dir, e.name);
                if (e.isDirectory()) yield* walkCss(full);
                else if (e.isFile() && e.name.toLowerCase().endsWith('.css'))
                    yield full;
            }
        }

        let totalBefore = 0;
        let totalAfter = 0;
        let count = 0;

        for (const t of targets) {
            for await (const file of walkCss(join(distDir, t))) {
                try {
                    const orig = await fsp.readFile(file, 'utf8');
                    const result = await esbuildTransform(orig, {
                        loader: 'css',
                        minify: true,
                        target: 'es2020',
                        legalComments: 'none'
                    });
                    if (
                        typeof result.code === 'string' &&
                        result.code.length < orig.length
                    ) {
                        await fsp.writeFile(file, result.code, 'utf8');
                        totalBefore += orig.length;
                        totalAfter += result.code.length;
                        count++;
                        const rel = relative(distDir, file);
                        const pct = ((1 - result.code.length / orig.length) * 100).toFixed(1);
                        console.log(
                            `  ${rel.padEnd(32)} ${(orig.length / 1024).toFixed(1).padStart(7)}KB → ${(result.code.length / 1024).toFixed(1).padStart(7)}KB  -${pct}%`
                        );
                    }
                } catch (err) {
                    console.warn(`  [skip] ${relative(distDir, file)}: ${err?.message || err}`);
                }
            }
        }

        if (count > 0) {
            const saved = totalBefore - totalAfter;
            const pct = ((saved / totalBefore) * 100).toFixed(1);
            console.log(
                `[verbatim-css-minify] ${count} file(s), saved ${(saved / 1024).toFixed(1)}KB (-${pct}%)\n`
            );
        }
    }
});

const htmlMinifyPlugin = () => ({
    name: 'sr-html-minify-preserve-comments',
    enforce: 'post',
    apply: 'build',
    async transformIndexHtml(html, ctx) {
        const isCurl = ctx?.path?.endsWith('curl/index.html') || ctx?.filename?.includes(`${'curl'}`);
        try {
            let out = await htmlMinify(html, {
                collapseWhitespace: !isCurl,
                conservativeCollapse: true,
                removeComments: true,
                ignoreCustomComments: [/@@@@@@/],

                removeRedundantAttributes: false,
                removeEmptyAttributes: false,
                removeScriptTypeAttributes: false,
                removeStyleLinkTypeAttributes: true,
                useShortDoctype: false,
                minifyJS: {
                    format: { comments: false }
                },
                minifyCSS: false,
                decodeEntities: false,
                keepClosingSlash: true,
                preserveLineBreaks: false
            });

            out = out.replace(
                /<style\b([^>]*)>([\s\S]*?)<\/style>/gi,
                (_m, attrs, css) =>
                    `<style${attrs}>${css.replace(/\/\*[\s\S]*?\*\//g, '')}</style>`
            );

            out = out.replace(
                /(-->)\s*(<!DOCTYPE\s+html[^>]*>)/i,
                '$1\n$2'
            );

            out = out.replace(
                PLACEHOLDER_RESTORE_RE,
                (m, id) => protectedScripts.get(id) || m
            );

            return out;
        } catch (err) {
            console.warn('[html-minify] skipped:', err?.message || err);
            return html;
        }
    }
});

const GA = ['https://www.googletagmanager.com'];
const GA_CONNECT = [
    'https://www.google-analytics.com',
    'https://*.google-analytics.com',
    'https://analytics.google.com',
    'https://*.analytics.google.com',
    'https://www.googletagmanager.com'
];

const VERIFY = 'https://surya-verify.vercel.app';
const API = 'https://surya-api.vercel.app';
const MODEL = 'https://model.surya-ops.workers.dev';
const RECAPTCHA = ['https://www.google.com/recaptcha/', 'https://www.gstatic.com/recaptcha/'];

const CSP_PAGES = {
    'index.html': {
        connect: ['https://pages.surya-ops.workers.dev', VERIFY, 'https://uptime.surya-ops.workers.dev', API]
    },
    '404.html': { connect: [] },
    'policy.html': { connect: [VERIFY] },
    'Goto/index.html': { connect: [VERIFY, API] },
    'Game/index.html': { connect: [] },
    'Matrix/index.html': { connect: [VERIFY] },
    'curl/index.html': { connect: [] },
    'Contact/index.html': {
        connect: [VERIFY, MODEL, 'https://disposable.debounce.io']
    },
    'Resume/index.html': {
        connect: [
            API, VERIFY, MODEL, 'https://img.surya-ops.workers.dev', 'https://disposable.debounce.io',
            'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com',
            'https://firestore.googleapis.com', 'https://content-firebaseappcheck.googleapis.com',
            'https://www.google.com/recaptcha/'
        ],
        scripts: RECAPTCHA,
        frames: ['blob:', 'https://surya-is-a-dev.firebaseapp.com', 'https://www.google.com/recaptcha/', 'https://recaptcha.google.com/recaptcha/'],
        objects: "blob:"
    }
};

const INLINE_SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const CSP_META_RE = /<meta\s+http-equiv=["']Content-Security-Policy["'][^>]*>/gi;
const INLINE_HANDLER_RE = /<[a-z][^>]*\son[a-z]+\s*=/i;

function inlineScriptHashes(html) {
    const hashes = new Set();
    for (const m of html.matchAll(INLINE_SCRIPT_RE)) {
        const attrs = m[1];
        if (/\bsrc\s*=/i.test(attrs)) continue;
        const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
        if (type && /json/i.test(type)) continue;
        const text = m[2].replace(/\r\n?/g, '\n');
        hashes.add(`'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`);
    }
    return [...hashes];
}

async function speculationRulesHash() {
    const code = await fsp.readFile(resolve(SRC_DIR, 'lib', 'instant-nav.js'), 'utf8');
    let captured = null;
    const sandbox = {
        navigator: {},
        location: { origin: 'https://surya.is-a.dev', pathname: '/', search: '' },
        window: { matchMedia: () => ({ matches: false }) },
        HTMLScriptElement: { supports: (kind) => kind === 'speculationrules' },
        document: {
            head: { appendChild(node) { if (node && node.type === 'speculationrules') captured = node.textContent; } },
            createElement: () => ({}),
            addEventListener() {}
        }
    };
    runInNewContext(code, sandbox, { timeout: 1000 });
    if (typeof captured !== 'string' || !captured.startsWith('{')) {
        throw new Error('could not derive the speculation rules text from lib/instant-nav.js');
    }
    return `'sha256-${createHash('sha256').update(captured, 'utf8').digest('base64')}'`;
}

function buildCsp(spec, hashes) {
    const connect = ["'self'"].concat(spec.connect || [], GA_CONNECT);
    const scripts = ["'self'", "'unsafe-inline'", "'inline-speculation-rules'"]
        .concat(hashes, GA, spec.scripts || []);
    return [
        "default-src 'self'",
        `script-src ${scripts.join(' ')}`,
        `script-src-attr ${spec.attrs || "'none'"}`,
        "style-src 'self' 'unsafe-inline'",
        `img-src 'self' data: blob: ${GA_CONNECT.join(' ')}`,
        "font-src 'self'",
        "media-src 'self'",
        `connect-src ${connect.join(' ')}`,
        `object-src ${spec.objects || "'none'"}`,
        `frame-src ${(spec.frames || ["'none'"]).join(' ')}`,
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "base-uri 'none'",
        "form-action 'self'",
        'upgrade-insecure-requests'
    ].join('; ');
}

const cspFinalizePlugin = () => ({
    name: 'sr-csp-finalize',
    apply: 'build',
    enforce: 'post',
    async closeBundle() {
        const problems = [];
        const rulesHash = await speculationRulesHash();
        for (const [page, spec] of Object.entries(CSP_PAGES)) {
            const file = join(DIST_DIR, page);
            let html;
            try {
                html = await fsp.readFile(file, 'utf8');
            } catch {
                problems.push(`${page}: missing from dist`);
                continue;
            }
            html = html.replace(CSP_META_RE, '');
            if (!spec.attrs && INLINE_HANDLER_RE.test(html.replace(INLINE_SCRIPT_RE, ''))) {
                problems.push(`${page}: inline event handler attribute found (blocked by script-src-attr 'none')`);
            }
            if (/\bhref\s*=\s*["']\s*javascript:/i.test(html)) {
                problems.push(`${page}: javascript: URL found`);
            }
            const hashes = inlineScriptHashes(html);
            if (html.includes('/lib/instant-nav.js')) hashes.push(rulesHash);
            const tag = `<meta http-equiv="Content-Security-Policy" content="${buildCsp(spec, hashes)}">`;
            const anchor = html.match(/<meta[^>]*\bcharset\b[^>]*>/i) || html.match(/<head\b[^>]*>/i);
            if (!anchor) {
                problems.push(`${page}: no charset meta or head element to anchor the policy`);
                continue;
            }
            html = html.replace(anchor[0], `${anchor[0]}${tag}`);
            const firstScript = html.search(/<script\b/i);
            if (firstScript !== -1 && firstScript < html.indexOf(tag)) {
                problems.push(`${page}: a script precedes the policy`);
            }
            await fsp.writeFile(file, html, 'utf8');
            console.log(`  ${'csp'.padEnd(6)} ${page.padEnd(22)} ${String(hashes.length).padStart(3)} inline script hash(es)`);
        }
        if (problems.length) {
            throw new Error('Content-Security-Policy finalisation failed:\n  ' + problems.join('\n  '));
        }
    }
});

const refuseNonBuild = (command) => {
    if (command === 'build') return;
    process.stderr.write(
        brandedBanner('Production-Build-Only Project') +
        `  ${red('✗')} Dev server, preview, serve, and all non-build modes are disabled.\n` +
        '\n' +
        `  ${cyan('→')} The only supported command is:\n` +
        `      ${bold(cyan('npm run build'))}\n\n`
    );
    throw new Error('Vite is configured for production builds only.');
};

export default defineConfig(({ command }) => {
    refuseNonBuild(command);
    return {
    root: SRC_DIR,
    publicDir: false,
    base: '/',
    appType: 'mpa',

    resolve: {
        preserveSymlinks: true
    },

    build: {
        outDir: DIST_DIR,
        emptyOutDir: true,
        assetsDir: '_app',
        cssCodeSplit: true,
        modulePreload: { polyfill: true },
        target: 'es2020',
        sourcemap: false,
        chunkSizeWarningLimit: 2000,
        minify: 'terser',
        terserOptions: {
            compress: {
                drop_debugger: true,
                passes: 2
            },
            format: { comments: false },
            mangle: { safari10: true }
        },
        cssMinify: 'esbuild',
        rollupOptions: {
            external: [/^https?:\/\//],
            input: {
                index:    r('index.html'),
                notfound: r('404.html'),
                policy:   r('policy.html'),
                game:     r('Game/index.html'),
                goto:     r('Goto/index.html'),
                matrix:   r('Matrix/index.html'),
                curl:     r('curl/index.html')
            },
            output: {
                entryFileNames: '_app/js/[name]-[hash].js',
                chunkFileNames: '_app/js/[name]-[hash].js',
                assetFileNames: ({ name }) => {
                    if (!name) return '_app/assets/[name]-[hash][extname]';
                    if (/\.(css)$/i.test(name)) return '_app/css/[name]-[hash][extname]';
                    if (/\.(woff2?|ttf|eot|otf)$/i.test(name)) return '_app/fonts/[name]-[hash][extname]';
                    if (/\.(png|jpe?g|gif|webp|avif|svg|ico)$/i.test(name)) return '_app/img/[name]-[hash][extname]';
                    if (/\.(mp3|wav|ogg|m4a)$/i.test(name)) return '_app/media/[name]-[hash][extname]';
                    return '_app/assets/[name]-[hash][extname]';
                }
            }
        }
    },

    plugins: [
        suryaBrandingPlugin(),

        viteStaticCopy({

            targets: [
                { src: 'lib',                dest: '.' },

                { src: 'vendor',             dest: '.' },
                { src: 'CNAME',              dest: '.' },
                { src: '.nojekyll',          dest: '.' },
                { src: 'robots.txt',         dest: '.' },
                { src: '.well-known',        dest: '.' },
                { src: 'assets',             dest: '.' },
                { src: 'Contact',            dest: '.' },
                { src: 'Resume',             dest: '.' },

                { src: '../LICENSE',         dest: '.' }
            ]
        }),

        protectPublicScriptsPlugin(),
        htmlMinifyPlugin(),
        verbatimCssMinifyPlugin(),
        cspFinalizePlugin()
    ]
    };
});
