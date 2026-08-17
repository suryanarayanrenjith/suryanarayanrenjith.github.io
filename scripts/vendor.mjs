#!/usr/bin/env node
/**
 * Vendor asset generator.
 *
 * Every third-party library the site used to pull from a public CDN
 * (cdnjs / jsdelivr / fonts.googleapis.com) is now installed from npm and
 * materialised into `src/vendor/` by this script. `src/vendor/` is generated
 * output — it is gitignored and rebuilt from `node_modules/` on every build.
 *
 * Two consumers, one directory:
 *
 *   • Vite-built pages (index, 404, policy, Game …) reference `/vendor/…`
 *     URLs, which vite.config.js deliberately leaves untouched so the paths
 *     stay stable and the bytes are emitted exactly once.
 *   • Verbatim-copied pages (Contact, Resume) are never seen by Vite at all,
 *     so they need those same stable `/vendor/…` URLs.
 *
 * `viteStaticCopy` copies `src/vendor/` → `dist/vendor/` unchanged.
 *
 * Guiding rule: byte-level parity with the CDN files that were replaced.
 * Where npm publishes the very same prebuilt browser bundle the CDN served
 * (three, tfjs, firebase compat, gsap …) we copy it verbatim rather than
 * re-bundling it, so runtime behaviour cannot drift. Only crypto-js has no
 * prebuilt browser file on npm, so it is bundled here — and verified against
 * the full package before it is written.
 */

import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build as esbuild, transform as esbuildTransform } from 'esbuild';
import { brandedBanner, bold, cyan, dim, green, red, yellow } from './branding.mjs';
import { generateIconCss } from './icons.mjs';

const require = createRequire(import.meta.url);

const ROOT       = path.resolve('.');
const NODE_MODS  = path.join(ROOT, 'node_modules');
const VENDOR_DIR = path.join(ROOT, 'src', 'vendor');

const KB = (n) => `${(n / 1024).toFixed(1)}KB`;

const emitted = [];

function pkgFile(pkg, ...rel) {
    return path.join(NODE_MODS, pkg, ...rel);
}

async function pkgVersion(pkg) {
    const raw = await fs.readFile(pkgFile(pkg, 'package.json'), 'utf8');
    return JSON.parse(raw).version;
}

async function ensureDir(dir) {
    await fs.mkdir(dir, { recursive: true });
}

async function record(destAbs, bytes) {
    emitted.push({ rel: path.relative(VENDOR_DIR, destAbs).split(path.sep).join('/'), bytes });
}

/** Copy a prebuilt npm browser bundle verbatim — no re-processing. */
async function copyVerbatim(srcAbs, destRel) {
    const destAbs = path.join(VENDOR_DIR, destRel);
    await ensureDir(path.dirname(destAbs));
    const buf = await fs.readFile(srcAbs);
    await fs.writeFile(destAbs, buf);
    await record(destAbs, buf.length);
    return buf.length;
}

async function writeText(destRel, text) {
    const destAbs = path.join(VENDOR_DIR, destRel);
    await ensureDir(path.dirname(destAbs));
    await fs.writeFile(destAbs, text, 'utf8');
    await record(destAbs, Buffer.byteLength(text));
    return Buffer.byteLength(text);
}

// ---------------------------------------------------------------------------
// crypto-js — the one library npm ships only as source modules.
//
// Resume/script.js touches exactly: enc.Hex, enc.Utf8, lib.CipherParams, AES,
// mode.CBC and pad.Pkcs7. Pulling `crypto-js/core` + `cipher-core` + `aes`
// (and aes's own prerequisites) covers all six and skips the ~20 hash/cipher
// modules the site never calls. The result is proven equivalent to the full
// package by an AES-CBC round-trip below before anything is written.
// ---------------------------------------------------------------------------
const CRYPTO_JS_ENTRY = `
import CryptoJS from 'crypto-js/core.js';
import 'crypto-js/enc-base64.js';
import 'crypto-js/md5.js';
import 'crypto-js/evpkdf.js';
import 'crypto-js/cipher-core.js';
import 'crypto-js/aes.js';

globalThis.CryptoJS = CryptoJS;
export default CryptoJS;
`;

const CRYPTO_JS_REQUIRED = [
    ['AES',              (C) => C.AES],
    ['enc.Hex',          (C) => C.enc && C.enc.Hex],
    ['enc.Utf8',         (C) => C.enc && C.enc.Utf8],
    ['lib.CipherParams', (C) => C.lib && C.lib.CipherParams],
    ['mode.CBC',         (C) => C.mode && C.mode.CBC],
    ['pad.Pkcs7',        (C) => C.pad && C.pad.Pkcs7]
];

async function buildCryptoJs() {
    const entryPath = path.join(NODE_MODS, '.cache-sr-vendor-crypto-js.mjs');
    await fs.writeFile(entryPath, CRYPTO_JS_ENTRY, 'utf8');

    try {
        // ESM copy first, purely so the verification below can import it.
        const esm = await esbuild({
            entryPoints: [entryPath],
            bundle: true,
            format: 'esm',
            platform: 'browser',
            target: 'es2020',
            minify: false,
            write: false,
            absWorkingDir: ROOT,
            legalComments: 'none'
        });
        const probePath = path.join(NODE_MODS, '.cache-sr-vendor-crypto-js.probe.mjs');
        await fs.writeFile(probePath, esm.outputFiles[0].text, 'utf8');

        await verifyCryptoJs(probePath);
        await fs.rm(probePath, { force: true });

        // Ship an IIFE that installs window.CryptoJS, exactly like the
        // cdnjs crypto-js.min.js build it replaces.
        const out = await esbuild({
            entryPoints: [entryPath],
            bundle: true,
            format: 'iife',
            platform: 'browser',
            target: 'es2020',
            minify: true,
            write: false,
            absWorkingDir: ROOT,
            legalComments: 'none'
        });
        return writeText('crypto-js.min.js', out.outputFiles[0].text);
    } finally {
        await fs.rm(entryPath, { force: true });
    }
}

/**
 * Proves the slimmed crypto-js bundle is behaviourally identical to the full
 * npm package for the exact operation Resume/script.js performs: AES-256-CBC
 * decrypt of a hex ciphertext via CipherParams, read back as UTF-8.
 */
async function verifyCryptoJs(probePath) {
    const { default: Slim } = await import(`file://${probePath.split(path.sep).join('/')}`);
    const Full = require('crypto-js');

    for (const [name, get] of CRYPTO_JS_REQUIRED) {
        if (!get(Slim)) {
            throw new Error(`crypto-js bundle is missing CryptoJS.${name}`);
        }
    }

    const key   = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';
    const iv    = '0f0e0d0c0b0a09080706050403020100';
    const plain = 'Surya Website — vendor bundle parity probe 0123456789 {"a":1}';

    const encrypt = (C) =>
        C.AES.encrypt(C.enc.Utf8.parse(plain), C.enc.Hex.parse(key), {
            iv: C.enc.Hex.parse(iv),
            mode: C.mode.CBC,
            padding: C.pad.Pkcs7
        }).ciphertext.toString(C.enc.Hex);

    // Mirrors decryptAES() in src/Resume/script.js one-for-one.
    const decrypt = (C, hex) =>
        C.AES.decrypt(
            C.lib.CipherParams.create({ ciphertext: C.enc.Hex.parse(hex) }),
            C.enc.Hex.parse(key),
            { iv: C.enc.Hex.parse(iv), mode: C.mode.CBC, padding: C.pad.Pkcs7 }
        ).toString(C.enc.Utf8);

    const fullCipher = encrypt(Full);
    const slimCipher = encrypt(Slim);

    if (fullCipher !== slimCipher) {
        throw new Error('crypto-js bundle produced a different ciphertext than the full package');
    }
    if (decrypt(Slim, fullCipher) !== plain) {
        throw new Error('crypto-js bundle failed to decrypt a full-package ciphertext');
    }
    if (decrypt(Full, slimCipher) !== plain) {
        throw new Error('full crypto-js failed to decrypt the bundle ciphertext');
    }
}

// ---------------------------------------------------------------------------
// Fontsource — self-hosted replacements for the fonts.googleapis.com <link>s.
//
// Each per-weight stylesheet already carries the same unicode-range split
// Google's css2 endpoint serves, so browsers still fetch only the subsets a
// page actually renders. Only the woff2/woff files the chosen weights
// reference get copied.
// ---------------------------------------------------------------------------
// Each entry reproduces one page's original `family=…:wght@…` request exactly.
// The weight sets are deliberately not merged: policy.html asked for
// 400;500;600;700 while 404.html asked for 400;500;700, and 404's `.btn` is
// styled `font-weight: 600`. With no 600 face to match, CSS font matching
// rounds that up to 700 — which is how the page has always rendered. Serving
// it a real 600 face would quietly restyle the button.
const FONTS = [
    { pkg: '@fontsource/jetbrains-mono',  out: 'jetbrains-mono.css',     weights: ['400', '500', '600', '700'], page: 'policy.html' },
    { pkg: '@fontsource/jetbrains-mono',  out: 'jetbrains-mono-404.css', weights: ['400', '500', '700'],        page: '404.html' },
    { pkg: '@fontsource/orbitron',        out: 'orbitron.css',           weights: ['600', '700', '800'],        page: 'Game/index.html' },
    { pkg: '@fontsource/share-tech-mono', out: 'share-tech-mono.css',    weights: ['400'],                      page: 'Game/index.html' },
    { pkg: '@fontsource/space-mono',      out: 'space-mono.css',         weights: ['400', '700'],               page: 'Contact/index.html' }
];

const FONT_URL_RE = /url\(\.\/files\/([\w.-]+)\)/g;

async function buildFonts() {
    const needed = new Set();
    let cssBytes = 0;

    for (const font of FONTS) {
        const parts = [];
        for (const weight of font.weights) {
            const file = pkgFile(font.pkg, `${weight}.css`);
            let css;
            try {
                css = await fs.readFile(file, 'utf8');
            } catch {
                throw new Error(`${font.pkg} has no ${weight}.css — the weight requested by the page does not exist`);
            }
            for (const m of css.matchAll(FONT_URL_RE)) needed.add(`${font.pkg}::${m[1]}`);
            parts.push(css);
        }

        const merged = parts.join('\n');
        const { code } = await esbuildTransform(merged, {
            loader: 'css',
            minify: true,
            legalComments: 'none'
        });
        cssBytes += await writeText(`fonts/${font.out}`, code);
    }

    let fileBytes = 0;
    for (const ref of needed) {
        const [pkg, name] = ref.split('::');
        fileBytes += await copyVerbatim(pkgFile(pkg, 'files', name), `fonts/files/${name}`);
    }

    return { cssBytes, fileBytes, fileCount: needed.size };
}

// ---------------------------------------------------------------------------

async function main() {
    process.stdout.write(
        brandedBanner('Vendor assets') +
        `  ${cyan('→')} Materialising npm packages into ${bold('src/vendor/')} ${dim('(replaces every CDN dependency)')}\n\n`
    );

    const t0 = Date.now();
    await fs.rm(VENDOR_DIR, { recursive: true, force: true });
    await ensureDir(VENDOR_DIR);

    const versions = {};
    const note = async (label, pkg, bytes) => {
        versions[label] = await pkgVersion(pkg);
        process.stdout.write(
            `  ${green('✓')} ${bold(label.padEnd(22))} ${dim(('v' + versions[label]).padEnd(12))} ${KB(bytes).padStart(9)}\n`
        );
    };

    // three r128 — Contact/script.js is written against the r128 API
    // (THREE.sRGBEncoding, renderer.outputEncoding), both of which were
    // removed in r152/r162. Pinning the matching npm release keeps the
    // robot scene pixel-identical instead of silently re-colouring it.
    await note('three (Contact)', 'three-r128',
        await copyVerbatim(pkgFile('three-r128', 'build', 'three.min.js'), 'three-r128.min.js'));

    // The exact browser bundle jsdelivr was serving as /npm/@tensorflow/tfjs.
    await note('@tensorflow/tfjs', '@tensorflow/tfjs',
        await copyVerbatim(pkgFile('@tensorflow', 'tfjs', 'dist', 'tf.min.js'), 'tfjs.min.js'));

    // firebase publishes its compat UMD builds at the package root already
    // minified — the same artefacts cdnjs mirrors.
    let fbBytes = 0;
    for (const name of ['firebase-app-compat', 'firebase-auth-compat', 'firebase-firestore-compat']) {
        fbBytes += await copyVerbatim(pkgFile('firebase', `${name}.js`), `${name}.min.js`);
    }
    await note('firebase (compat)', 'firebase', fbBytes);

    await note('crypto-js', 'crypto-js', await buildCryptoJs());

    // Font Awesome, minus the webfont. See scripts/icons.mjs for the full
    // reasoning: a glyph-in-a-font icon renders as a hollow placeholder box
    // the moment the font is blocked or fails, which is the default state of
    // several common privacy extensions. The geometry is re-emitted as inline
    // SVG masks in a single stylesheet instead, so icons paint on the first
    // frame with no font request, no second request, and no JavaScript.
    {
        const icons = await generateIconCss({
            srcDir: path.join(ROOT, 'src'),
            nodeModules: NODE_MODS
        });
        if (icons.missing.length) {
            process.stdout.write(
                `  ${yellow('!')} icons.mjs: unknown icon name(s) declared in EXTERNAL_ICONS — ` +
                `${icons.missing.join(', ')}\n`
            );
        }
        const { code } = await esbuildTransform(icons.css, {
            loader: 'css',
            minify: true,
            legalComments: 'none'
        });
        const bytes = await writeText('icons.css', code);
        versions['icons (font-awesome)'] = await pkgVersion('@fortawesome/fontawesome-free');
        process.stdout.write(
            `  ${green('✓')} ${bold('icons (font-awesome)'.padEnd(22))} ` +
            `${dim(('v' + versions['icons (font-awesome)']).padEnd(12))} ${KB(bytes).padStart(9)} ` +
            `${dim(`— ${icons.count} icons, 0 font files`)}\n`
        );
    }

    const fonts = await buildFonts();
    process.stdout.write(
        `  ${green('✓')} ${bold('@fontsource'.padEnd(22))} ${dim(`${FONTS.length} families`.padEnd(12))} ${KB(fonts.cssBytes).padStart(9)} ${dim(`+ ${fonts.fileCount} font files (${KB(fonts.fileBytes)})`)}\n`
    );

    const total = emitted.reduce((n, e) => n + e.bytes, 0);
    process.stdout.write(
        `\n  ${green('✓')} ${bold(`${emitted.length} file(s)`)} in ${bold('src/vendor/')} ${dim(`— ${KB(total)} total, ${((Date.now() - t0) / 1000).toFixed(2)}s`)}\n\n`
    );
}

main().catch((err) => {
    process.stderr.write(
        `\n  ${red('✗')} Vendor build failed: ${err?.stack || err?.message || err}\n\n`
    );
    process.exit(1);
});
