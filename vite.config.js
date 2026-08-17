import { defineConfig } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';
import { minify as htmlMinify } from 'html-minifier-terser';
import { transform as esbuildTransform } from 'esbuild';
import { promises as fsp } from 'node:fs';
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

// Third-party assets materialised from npm into src/vendor/ by
// scripts/vendor.mjs. They are copied to dist/vendor/ verbatim and shared by
// both the Vite-built pages and the verbatim-copied ones (Contact, Resume),
// so their URLs have to stay literal — letting Vite re-emit them under a
// hashed name would fork the bytes in two and break the copied pages, which
// Vite never rewrites.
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

/* ===========================================================================
 * Content-Security-Policy
 * ===========================================================================
 * GitHub Pages serves static files and cannot set response headers, so the
 * policy has to travel in a <meta http-equiv> tag. That costs two directives
 * — `frame-ancestors` and `report-uri` are header-only — and everything else
 * is enforced identically.
 *
 * On `'unsafe-inline'` for scripts: it stays, deliberately. The section HTML
 * is rendered by a Cloudflare Worker outside this repository and ships inline
 * `onclick` handlers (the project preview modals are built that way), so a
 * hash- or nonce-based policy would silently break the Projects section on
 * every deploy the worker changes. Pretending otherwise would trade a real
 * feature for a directive that reads stricter than it behaves.
 *
 * What the policy does buy, all of it enforced:
 *
 *   • no `'unsafe-eval'` — dynamic code execution is off page-wide. The one
 *     construct that needed it, the terminal's `calc`, was rewritten as a
 *     parser specifically so this directive could be omitted.
 *   • `connect-src` is an exact allowlist per page. Injected script cannot
 *     exfiltrate to an attacker-controlled host, which is the payload step
 *     of most XSS, even when the injection itself succeeds.
 *   • `object-src 'none'` — no Flash/Java/PDF plugin embedding.
 *   • `base-uri 'self'` — blocks the <base> tag hijack that silently
 *     re-points every relative URL on the page.
 *   • `form-action` — a stolen form cannot POST off-origin.
 *   • `frame-src 'none'` where no frames are used.
 *   • `upgrade-insecure-requests` — no mixed content, ever.
 *
 * Contact/ and Resume/ are deliberately not covered. They are copied verbatim
 * rather than built, and they run Firebase auth and TensorFlow.js — stacks
 * whose network and WASM requirements cannot be verified from here. A policy
 * that has not been exercised against the real auth flow is a liability, not
 * a hardening measure, so those two pages keep their current behaviour.
 */
const GA = ['https://www.googletagmanager.com'];
const GA_CONNECT = [
    'https://www.google-analytics.com',
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
    'https://www.googletagmanager.com'
];

const CSP_CONNECT = {
    'index.html': [
        'https://pages.surya-ops.workers.dev',
        'https://surya-verify.vercel.app',
        'https://uptime.surya-ops.workers.dev',
        'https://surya-api.vercel.app'
    ],
    '404.html': [],
    'policy.html': ['https://surya-verify.vercel.app'],
    'Goto/index.html': [
        'https://surya-verify.vercel.app',
        'https://surya-api.vercel.app'
    ],
    'Game/index.html': [],
    'Matrix/index.html': ['https://surya-verify.vercel.app'],
    'curl/index.html': []
};

function buildCsp(pageKey) {
    const connect = ["'self'"]
        .concat(CSP_CONNECT[pageKey] || [])
        .concat(GA_CONNECT);

    return [
        "default-src 'self'",
        // See the note above: inline scripts stay allowed, dynamic code
        // evaluation does not.
        `script-src 'self' 'unsafe-inline' ${GA.join(' ')}`,
        "style-src 'self' 'unsafe-inline'",
        `img-src 'self' data: blob: ${GA_CONNECT.join(' ')}`,
        "font-src 'self'",
        "media-src 'self'",
        `connect-src ${connect.join(' ')}`,
        "object-src 'none'",
        "frame-src 'none'",
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        'upgrade-insecure-requests'
    ].join('; ');
}

/**
 * Injects the policy as the first child of <head>. Position matters: a meta
 * CSP only governs resources requested *after* the parser reaches it, so it
 * has to precede every <script> and <link> on the page.
 */
const cspPlugin = () => ({
    name: 'sr-csp',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
        order: 'post',
        handler(html, ctx) {
            const key = String(ctx?.path || ctx?.filename || '')
                .replace(/\\/g, '/')
                .replace(/^.*\/src\//, '')
                .replace(/^\//, '');
            const pageKey = Object.keys(CSP_CONNECT).find((k) => key.endsWith(k));
            if (!pageKey) return html;

            const tag =
                `<meta http-equiv="Content-Security-Policy" content="${buildCsp(pageKey)}">`;

            if (/<meta\s+http-equiv=["']Content-Security-Policy/i.test(html)) return html;

            // After <meta charset>, not before it. The encoding declaration
            // has to land inside the document's first 1024 bytes to be
            // honoured, and an ~800-byte policy pushed ahead of it would eat
            // most of that budget. Nothing between <head> and the charset
            // meta requests a resource, so the policy still precedes every
            // element it needs to govern.
            const charset = html.match(/<meta[^>]*\bcharset\b[^>]*>/i);
            if (charset) {
                return html.replace(charset[0], `${charset[0]}${tag}`);
            }
            return html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${tag}`);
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
                // Shared client-side assets (anti-tamper, instant nav, theme
                // polish) live in src/lib/ and are served from /lib/.
                { src: 'lib',                dest: '.' },

                // npm-sourced third-party libraries, fonts and icon webfonts,
                // regenerated from node_modules by scripts/vendor.mjs on every
                // build. Served from /vendor/ — see VENDOR_LINK_RE above.
                { src: 'vendor',             dest: '.' },
                { src: 'CNAME',              dest: '.' },
                { src: '.nojekyll',          dest: '.' },
                { src: 'robots.txt',         dest: '.' },
                { src: 'assets',             dest: '.' },
                { src: 'Contact',            dest: '.' },
                { src: 'Resume',             dest: '.' },

                { src: '../LICENSE',         dest: '.' }
            ]
        }),

        protectPublicScriptsPlugin(),
        htmlMinifyPlugin(),
        cspPlugin(),
        verbatimCssMinifyPlugin()
    ]
    };
});
