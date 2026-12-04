#!/usr/bin/env node

import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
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

const FONTS = [
    { pkg: '@fontsource/jetbrains-mono',  out: 'jetbrains-mono.css',     weights: ['400', '500', '600', '700'], page: 'policy.html + terminal/session.js' },
    { pkg: '@fontsource/jetbrains-mono',  out: 'jetbrains-mono-404.css', weights: ['400', '500', '700'],        page: '404.html' },
    { pkg: '@fontsource/orbitron',        out: 'orbitron.css',           weights: ['600', '700', '800'],        page: 'zenith/index.js + modes/controller.js' },
    { pkg: '@fontsource/share-tech-mono', out: 'share-tech-mono.css',    weights: ['400'],                      page: 'zenith/index.js + modes/controller.js' },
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

const UNKERNEL = {
    version: '0.3.0-261202-b033dc7',
    release: 'https://github.com/pithings/unkernel/releases/download/v0.3.0-261202-b033dc7/',
    source: 'https://github.com/pithings/unkernel/tree/b033dc7',
    sdk: [
        ['dist/web.mjs', 'web.mjs', 'aa68156463de6b3194b1372832d2265bd064e8767d5bd80c14e2a57e953d47c7'],
        ['dist/_chunks/core.mjs', '_chunks/core.mjs', '5d9a5b391998d89c77cd65808dc8c90e96b67d45bfd657e7bd1e6bccbc11a8dc']
    ],
    notices: [
        ['LICENSE', '231f7edcc7352d7734a96eef0b8030f77982678c516876fcb81e25b32d68564c'],
        ['LICENSE-MIT', 'e2aa219a64c76b5bd06d177c4229a95edfff44a0276af9eb4b4b8e20c613e05e'],
        ['THIRD-PARTY.md', '3aaf44e8680f98a5c37918f47397b3b68a5ba426b5ccce21a059b04f7cc1dab4']
    ],
    assets: [
        ['unkernel-up.wasm.gz', 3922619, 'b5781ec2d6b6aa2759f7050da0ef58d05e29b0e1fc2d5190fcb75b9883e73a58'],
        ['alpine.erofs', 4046848, '2826402c876e22d1ac0fa07d9324eb66273234aaaf8e81b8b8521db517e3c395']
    ]
};

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function assertDigest(label, buf, want) {
    const got = sha256(buf);
    if (got !== want) {
        throw new Error(`${label}: SHA-256 ${got} does not match the pinned ${want}`);
    }
}

const KERNEL_DIR = path.join(ROOT, 'kernel');

async function localAsset(name, size, digest) {
    let buf;
    try {
        buf = await fs.readFile(path.join(KERNEL_DIR, name));
    } catch {
        throw new Error(`kernel/${name} is missing: the kernel and distro ship inside this repository and are never downloaded at build time`);
    }
    if (buf.length !== size) throw new Error(`kernel/${name}: ${buf.length} bytes, expected ${size}`);
    assertDigest(`kernel/${name}`, buf, digest);
    return buf;
}

async function buildUnkernel() {
    const installed = await pkgVersion('unkernel');
    if (installed !== UNKERNEL.version) {
        throw new Error(`unkernel ${installed} is installed, the terminal is pinned to ${UNKERNEL.version}`);
    }
    let bytes = 0;
    for (const [rel, out, digest] of UNKERNEL.sdk) {
        const buf = await fs.readFile(pkgFile('unkernel', rel));
        assertDigest(`unkernel/${rel}`, buf, digest);
        bytes += await writeBytes(`unkernel/${out}`, buf);
    }
    for (const [rel, digest] of UNKERNEL.notices) {
        const buf = await fs.readFile(pkgFile('unkernel', rel));
        assertDigest(`unkernel/${rel}`, buf, digest);
        bytes += await writeBytes(`unkernel/${rel}`, buf);
    }
    const pins = {};
    for (const [name, size, digest] of UNKERNEL.assets) {
        const buf = await localAsset(name, size, digest);
        bytes += await writeBytes(`unkernel/${name}`, buf);
        pins[name] = { size, sha256: digest };
        if (name.endsWith('.gz')) {
            const raw = gunzipSync(buf);
            pins[name].raw = { size: raw.length, sha256: sha256(raw) };
        }
    }
    bytes += await writeText('unkernel/pins.json', JSON.stringify({ version: UNKERNEL.version, assets: pins }));
    const notice = [
        'The in-page terminal boots unkernel: Linux compiled to WebAssembly, running Alpine Linux.',
        '',
        `unkernel ${UNKERNEL.version}`,
        `  source:  ${UNKERNEL.source}`,
        '  kernel:  GPL-2.0 (LICENSE), SDK: MIT (LICENSE-MIT), bundled software: THIRD-PARTY.md',
        `  release: ${UNKERNEL.release} (copies kept in this site's repository, served only from /vendor/unkernel/)`,
        ...UNKERNEL.assets.map(([name, size, digest]) => `    ${name.padEnd(20)} ${String(size).padStart(9)}  sha256 ${digest}`),
        '',
        'Alpine Linux 3.24.4 userland (alpine.erofs): package sources at https://gitlab.alpinelinux.org/alpine/aports',
        ''
    ].join('\n');
    bytes += await writeText('unkernel/NOTICE.txt', notice);
    return { bytes };
}

async function writeBytes(destRel, buf) {
    const destAbs = path.join(VENDOR_DIR, destRel);
    await ensureDir(path.dirname(destAbs));
    await fs.writeFile(destAbs, buf);
    await record(destAbs, buf.length);
    return buf.length;
}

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

    await note('three (Contact)', 'three-r128',
        await copyVerbatim(pkgFile('three-r128', 'build', 'three.min.js'), 'three-r128.min.js'));

    let fbBytes = 0;
    for (const name of ['firebase-app-compat', 'firebase-auth-compat', 'firebase-firestore-compat']) {
        fbBytes += await copyVerbatim(pkgFile('firebase', `${name}.js`), `${name}.min.js`);
    }
    await note('firebase (compat)', 'firebase', fbBytes);

    await note('crypto-js', 'crypto-js', await buildCryptoJs());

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

    {
        const uk = await buildUnkernel();
        versions.unkernel = UNKERNEL.version;
        process.stdout.write(
            `  ${green('✓')} ${bold('unkernel (terminal)'.padEnd(22))} ${dim(('v' + UNKERNEL.version.split('-')[0]).padEnd(12))} ${KB(uk.bytes).padStart(9)} ` +
            `${dim('— SDK + kernel + alpine from kernel/, sha256-pinned, no network')}\n`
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
