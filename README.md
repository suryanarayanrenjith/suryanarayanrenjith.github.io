<div align="center">

# <img src="static/logo.svg" alt="SR Logo" width="36" height="36" align="texttop"> Surya Website

[![Uptime](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/suryanarayanrenjith/suryanarayanrenjith/main/.github/status.json&style=flat-square&label=Website%20Uptime)](https://surya.is-a.dev)
[![Bundled & Minified with Vite](https://img.shields.io/badge/Bundled_&_Minified_with-Vite-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![License: Custom (All Rights Reserved)](https://img.shields.io/badge/License-Custom_(All_Rights_Reserved)-red?style=flat-square)](LICENSE)

*Welcome to my awesome website! This repository hosts the source code for my portfolio website hosted on GitHub Pages.*

<br>
<img src="static/Screenshot.png" alt="Website Screenshot" width="800" style="border-radius: 8px;">

</div>

---

## <img src="static/icon-description.svg" alt="" width="28" height="28" align="texttop"> Description

This website showcases my projects, social media links, and my skills. Feel free to contact me if you have any questions or feedback!

## <img src="static/icon-building.svg" alt="" width="28" height="28" align="texttop"> Building

This project is configured strictly for **production builds only** - there is no dev server, no preview, and no test mode (blocked natively). A custom Vite configuration aggressively bundles, minifies (using proprietary plugins for HTML, CSS verbatim mapping, and internal branding), and content-hashes the website source from `src/` into a highly-optimized `dist/` directory that GitHub Actions deploys to GitHub Pages.

Every third-party library is installed from npm and served from this origin - nothing is fetched from a public CDN at runtime. Libraries consumed by the Vite-built pages (three.js, GSAP, Anime.js, Letterize.js) are bundled and tree-shaken into the page chunk; libraries consumed by the verbatim-copied pages, plus the web fonts, are materialised into `src/vendor/` by `scripts/vendor.mjs` and served from `/vendor/`. That directory is generated output - it is gitignored and rebuilt from `node_modules/` on every build, so package versions are pinned in `package.json` alone.

**Icons are not a webfont.** `scripts/icons.mjs` reads Font Awesome's own SVG geometry out of the pinned npm package and emits `vendor/icons.css`, in which every icon is an inline `data:` SVG painted through a CSS mask. The markup is unchanged - `<i class="fa-solid fa-terminal">` still works, including in the section HTML rendered by the external worker - but there is no font request, so icons cannot degrade into placeholder boxes when a font is blocked, and they render with scripting disabled. The set is chosen by scanning `src/` for `fa-*` class names, unioned with an explicit list for icons that only appear in worker-rendered HTML.

### Prerequisites

- **Node.js** `20+`
- **npm** `10+`

### Commands

| Command | Description |
|:---|:---|
| `npm install` | **One-time** - installs Vite, the build dependencies and the vendored libraries |
| `npm run vendor` | Regenerates `src/vendor/` from `node_modules/` (runs automatically before a build) |
| `npm run validate` | Validates the HTML structure |
| `npm run build` | Builds the site into `./dist` |
| `npm run clean` | Removes the `dist/` directory |

### Project layout

```text
.
├── src/                  ← website source (HTML, JS, CSS, assets)
│   └── vendor/           ← generated: npm libraries, icons and fonts
├── scripts/              ← build tooling
├── static/               ← static files
├── dist/                 ← build output
├── vite.config.js        ← Vite build config
├── package.json          ← project metadata and scripts
├── README.md             ← this file
└── LICENSE               ← license terms
```

## <img src="static/icon-license.svg" alt="" width="28" height="28" align="texttop"> License

This project is licensed under a custom **All Rights Reserved License**.

> ⛔ **WARNING**  
> You may not copy, modify, redistribute, or use the code in any way without explicit written permission from the copyright holder!

See the [LICENSE](LICENSE) file for full terms and details.
