const SECTIONS = ['home', 'about', 'projects', 'resume', 'links'];
const SKIP = new Set(['script', 'style', 'svg', 'img', 'button', 'noscript', 'template', 'iframe', 'canvas', 'video', 'audio', 'picture', 'source', 'input', 'select', 'textarea', 'form', 'object', 'embed', 'link', 'meta']);
const HEADING = /^h[1-6]$/;

const squash = (s) => String(s || '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();

function renderSection(html, ansi) {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html, 'text/html');
  const B = ansi ? '\x1b[1m' : '';
  const D = ansi ? '\x1b[2m' : '';
  const C = ansi ? '\x1b[36m' : '';
  const R = ansi ? '\x1b[0m' : '';
  const out = [];
  let buf = '';
  let indent = '';
  const flush = () => {
    const t = buf.replace(/[ \t\r\n\f]+/g, ' ').trim();
    if (t) out.push(indent + t);
    buf = '';
  };
  const gap = () => {
    flush();
    if (out.length && out[out.length - 1] !== '') out.push('');
  };
  const visit = (node) => {
    if (node.nodeType === 3) {
      buf += node.nodeValue.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.localName;
    if (SKIP.has(tag) || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return;
    if (tag === 'br') { flush(); return; }
    if (HEADING.test(tag)) {
      gap();
      const t = squash(node.textContent);
      if (!t) return;
      if (tag === 'h1' || tag === 'h2') {
        out.push(ansi ? B + t.toUpperCase() + R : '# ' + t);
        out.push(ansi ? D + '\u2500'.repeat(Math.min(t.length, 64)) + R : '');
        if (ansi) out.push('');
      } else {
        out.push(indent + (ansi ? B + C + t + R : '## ' + t));
      }
      return;
    }
    if (tag === 'li') {
      flush();
      const saved = indent;
      const mark = out.length;
      indent = saved + '  ';
      node.childNodes.forEach(visit);
      flush();
      indent = saved;
      if (out.length > mark) out[mark] = saved + '\u2022 ' + out[mark].slice(saved.length + 2);
      return;
    }
    if (tag === 'a') {
      node.childNodes.forEach(visit);
      const href = node.getAttribute('href') || '';
      if (/^\/[\w\-./?=&%]*$/.test(href) && href.length < 120 && squash(node.textContent)) buf += ' ' + D + '<' + href + '>' + R;
      return;
    }
    const block = /^(p|div|section|article|header|footer|main|aside|nav|ul|ol|blockquote|pre|table|tr|figure|figcaption|dl|dt|dd|hr)$/.test(tag);
    if (block) gap();
    node.childNodes.forEach(visit);
    if (block) gap();
  };
  doc.body.childNodes.forEach(visit);
  flush();
  while (out.length && out[out.length - 1] === '') out.pop();
  while (out.length && out[0] === '') out.shift();
  return out.join('\n') + '\n';
}

function mirrorHtml(name) {
  const node = document.querySelector('#staticMirror [data-static-section="' + name + '"]');
  return node ? node.innerHTML : '';
}

async function liveHtml(name, budget) {
  if (typeof window.fetchSection !== 'function') return '';
  let timer = 0;
  try {
    const html = await Promise.race([
      window.fetchSection(name),
      new Promise((resolve) => { timer = setTimeout(() => resolve(''), budget); })
    ]);
    return typeof html === 'string' && html.length < 400000 ? html : '';
  } catch (_) {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

const sh = (lines) => lines.join('\n') + '\n';

const LAUNCHER = (target) => sh(['#!/bin/sh', 'exec ' + target + ' "$@"']);

const MOTD = sh([
  '',
  '\x1b[1m   ____                         ___  ____  \x1b[0m',
  '\x1b[1m  / ___| _   _ _ __ _   _  __ _ / _ \\/ ___| \x1b[0m',
  '\x1b[1m  \\___ \\| | | | \'__| | | |/ _` | | | \\___ \\ \x1b[0m',
  '\x1b[1m   ___) | |_| | |  | |_| | (_| | |_| |___) |\x1b[0m',
  '\x1b[1m  |____/ \\__,_|_|   \\__, |\\__,_|\\___/|____/ \x1b[0m',
  '\x1b[1m                    |___/                  \x1b[0m',
  '',
  '  \x1b[2mLinux 7.3 + Alpine 3.24, compiled to WebAssembly and booted inside this tab.\x1b[0m',
  '  \x1b[2mNo network interface: nothing you run here leaves your browser.\x1b[0m',
  '',
  '  \x1b[1m./about ./projects ./resume ./links\x1b[0m   read the portfolio',
  '  \x1b[1m./game ./matrix\x1b[0m                       launch Zenith Approach or the Matrix',
  '  \x1b[1mtheme music fx notify open\x1b[0m            drive the page from the shell',
  '  \x1b[1mneofetch  man <cmd>  cat README.txt\x1b[0m   and everything else busybox ships',
  '',
  '  \x1b[2mType exit to power off. The machine starts fresh on every boot.\x1b[0m',
  ''
]);

const README = sh([
  'Welcome to SuryaOS: a real Linux box running in your browser.',
  '',
  'This is Linux 7.3 (unkernel) with an Alpine 3.24 userland, compiled to',
  'WebAssembly and booted inside the page. It runs entirely on your device:',
  'there is no network interface, and nothing you do here reaches a server.',
  '',
  '  ./about ./projects ./resume ./links   print a portfolio section',
  '  ~/Documents/*.md                      the same sections as plain markdown',
  '  ./game   (or /Game, zenith)           fly Zenith Approach',
  '  ./matrix (or /Matrix)                 dive into the Matrix rain',
  '  theme | music | fx | notify | open    talk to the page around this terminal',
  '  man <command>                         manual pages for all of the above',
  '',
  'Your home directory lives in memory. Edit with vi, make files, break',
  'things: closing the terminal powers the machine off, and the next boot',
  'starts clean. The originals stay read-only under /opt/surya.'
]);

const ASHRC = sh([
  'PS1=\'\\[\\033]0;\\u@\\h: \\w\\007\\]\\[\\033[1;32m\\]\\u@\\h\\[\\033[0m\\]:\\[\\033[1;34m\\]\\w\\[\\033[0m\\]\\$ \'',
  'HISTFILE="$HOME/.ash_history"',
  'HISTSIZE=500',
  'alias ll=\'ls -la\'',
  'alias la=\'ls -A\'',
  'alias l=\'ls -CF\'',
  'alias ..=\'cd ..\'',
  'alias game=zenith',
  'alias play=zenith'
]);

const PROFILE = sh([
  'export KW_AUTO_APK=0',
  'export EDITOR=vi VISUAL=vi PAGER=less',
  'export ENV="$HOME/.ashrc"',
  'ulimit -c 0 2>/dev/null',
  'if [ "$(id -u)" != 0 ]; then',
  '\tulimit -u 192 2>/dev/null',
  '\tulimit -n 512 2>/dev/null',
  '\tulimit -f 131072 2>/dev/null',
  'fi',
  'case $- in *i*)',
  '\tif [ -z "${SURYA_MOTD-}" ] && [ -r /etc/motd ]; then cat /etc/motd; export SURYA_MOTD=1; fi',
  ';; esac'
]);

const SECTION_BIN = sh([
  '#!/bin/sh',
  'dir=/usr/share/surya/sections',
  'case "${1-}" in',
  '\t""|-h|--help) echo "usage: section <$(ls "$dir" | sed \'s/\\.txt$//\' | tr \'\\n\' \'|\' | sed \'s/|$//\')>"; exit 0 ;;',
  'esac',
  'name=$(printf %s "$1" | tr \'A-Z\' \'a-z\')',
  '[ "$name" = project ] && name=projects',
  'case $name in *[!a-z]*) name= ;; esac',
  'file="$dir/$name.txt"',
  'if [ -z "$name" ] || [ ! -r "$file" ]; then',
  '\techo "section: $1: unknown portfolio section" >&2',
  '\techo "available: $(ls "$dir" | sed \'s/\\.txt$//\' | tr \'\\n\' \' \')" >&2',
  '\texit 1',
  'fi',
  'cols=$(stty size 2>/dev/null | cut -d" " -f2)',
  'case $cols in ""|*[!0-9]*) cols=80 ;; esac',
  '[ "$cols" -gt 100 ] && cols=100',
  'echo',
  'sed \'s/^/  /\' "$file" | fold -s -w "$cols"',
  'echo'
]);

const LOGO = [
  '    .--.',
  '   |o_o |',
  '   |:_/ |',
  '  //   \\ \\',
  ' (|     | )',
  "/'\\_   _/`\\",
  '\\___)=(___/'
].join('\n') + '\n';

const NEOFETCH_BIN = sh([
  '#!/bin/sh',
  '. /etc/os-release 2>/dev/null',
  'up=$(cut -d. -f1 /proc/uptime)',
  'total=$(awk \'/^MemTotal/ {print int($2/1024)}\' /proc/meminfo)',
  'avail=$(awk \'/^MemAvailable/ {print int($2/1024)}\' /proc/meminfo)',
  'pkgs=$(apk info 2>/dev/null | wc -l)',
  'procs=$(ls -d /proc/[0-9]* 2>/dev/null | wc -l)',
  'e=$(printf \'\\033\')',
  'kv() { printf \'%s[1m%-10s%s[0m %s\\n\' "$e" "$1" "$e" "$2"; }',
  '{',
  '\tprintf \'%s[1m%s%s[0m\\n\' "$e" "$(id -un)@$(hostname)" "$e"',
  '\techo "-----------------------"',
  '\tkv OS "${PRETTY_NAME:-Alpine Linux} $(uname -m)"',
  '\tkv Host "unkernel (Linux on WebAssembly)"',
  '\tkv Kernel "$(uname -r)"',
  '\tkv Uptime "$((up / 60))m $((up % 60))s"',
  '\tkv Packages "$pkgs (apk)"',
  '\tkv Shell "busybox ash"',
  '\tkv Terminal "xterm.js on surya.is-a.dev"',
  '\tkv CPU "kwemu aarch64, JIT to wasm"',
  '\tkv Memory "$((total - avail))MiB / ${total}MiB"',
  '\tkv Processes "$procs visible to you"',
  '} | awk -v e="$e" \'NR == FNR { l[FNR] = $0; n = FNR; next } { i++; printf "  %s[1m%-13s%s[0m %s\\n", e, l[i], e, $0 } END { while (i < n) { i++; printf "  %s[1m%s%s[0m\\n", e, l[i], e } }\' /usr/share/surya/logo.txt -',
  'echo'
]);

const MAN_BIN = sh([
  '#!/bin/sh',
  'dir=/usr/share/surya/man',
  'if [ $# -eq 0 ]; then echo "What manual page do you want?" >&2; echo "For example, try \'man man\'." >&2; exit 1; fi',
  'page=$(printf %s "$1" | tr -cd \'a-z0-9-\')',
  'if [ -z "$page" ] || [ ! -r "$dir/$page" ]; then',
  '\techo "No manual entry for $1" >&2',
  '\techo "pages: $(ls "$dir" | tr \'\\n\' \' \')" >&2',
  '\texit 16',
  'fi',
  'if [ -t 1 ]; then exec less "$dir/$page"; fi',
  'cat "$dir/$page"'
]);

const page = (name, synopsis, body) => sh([
  name.toUpperCase() + '(1)                    SuryaOS Manual                    ' + name.toUpperCase() + '(1)',
  '',
  'NAME',
  '       ' + name + ' - ' + synopsis[0],
  '',
  'SYNOPSIS',
  ...synopsis.slice(1).map((s) => '       ' + s),
  '',
  'DESCRIPTION',
  ...body.map((s) => (s ? '       ' + s : '')),
  ''
]);

const MAN = {
  man: page('man', ['show a manual page', 'man <page>'], [
    'Shows one of the pages in /usr/share/surya/man with less(1).',
    'Pages: zenith, matrix, theme, music, fx, notify, open, section, neofetch, surya.'
  ]),
  surya: page('surya', ['what this machine is', 'man surya'], [
    'SuryaOS is unkernel (Linux 7.3 compiled to WebAssembly) running an Alpine',
    'Linux 3.24 userland inside surya.is-a.dev. The kernel, the emulated aarch64',
    'CPU and every process run in a Web Worker of your browser tab.',
    '',
    'The machine has no network interface, no display, sound, USB, serial or',
    'Bluetooth device. The only channel out of it is a short list of commands',
    'that ask the page to do something (zenith, matrix, theme, music, fx,',
    'notify, open); each checks its arguments against a fixed list, and open',
    'only accepts names from the site\'s own link list.',
    '',
    'You are surya (uid 1001), an unprivileged user. Root is locked and',
    'doas/sudo are closed. /opt/surya holds the read-only originals of the',
    'files in your home. Closing the terminal powers the machine off.'
  ]),
  zenith: page('zenith', ['fly Zenith Approach', 'zenith', 'game, play, ./game, /Game'], [
    'Folds the terminal away and launches the arcade rail shooter inside the',
    'live starfield. The command waits while you fly and prints the run',
    'summary when you leave the game.',
    '',
    'In game: Esc or the dock pauses, the pause menu exits, M toggles sound.'
  ]),
  matrix: page('matrix', ['dive into the Matrix rain', 'matrix', './matrix, /Matrix'], [
    'Turns the page into digital rain. Click and drag in the rain to bend the',
    'soundtrack. Esc brings you back; the command then returns.'
  ]),
  theme: page('theme', ['switch the page between light and dark', 'theme [light|dark|toggle|status]'], [
    'With no argument the theme toggles. status prints the active theme.'
  ]),
  music: page('music', ['control the background track', 'music [play|pause|toggle|status]'], [
    'With no argument prints whether the track is playing. Not available when',
    'the browser refused audio playback for this visit.'
  ]),
  fx: page('fx', ['experimental page effects', 'fx', 'fx <motion|vortex|freeze|audio|zen> [on|off|toggle]', 'fx reset'], [
    'With no argument lists every mode and whether it is on.'
  ]),
  notify: page('notify', ['show a notification on the page', 'notify [-i|-s|-w|-e] <message>'], [
    'Pushes a toast to the page: -i info (default), -s success, -w warning,',
    '-e error. Messages are plain text, at most 280 characters, and limited',
    'to a few per ten seconds.'
  ]),
  open: page('open', ['open one of the site\'s links', 'open <name>', 'open --list'], [
    'Names and targets come from the site\'s link list (surya-api fileLinks),',
    'which the page around this machine fetches; the machine itself still has',
    'no network. open --list prints the names and where each one goes.',
    '',
    'Section links (/?section=...) dock the terminal and move the page behind',
    'it. Other pages, such as /Resume, /Contact and the /Goto/ links, open in',
    'a new tab. Only paths on this site are accepted: URLs are refused.'
  ]),
  section: page('section', ['print a portfolio section', 'section <home|about|projects|resume|links>', './about, ./projects, ./resume, ./links'], [
    'Prints the section as text, taken from the live site when it loaded in',
    'time for this boot and from the copy bundled with the page otherwise.',
    'Markdown copies are in ~/Documents.'
  ]),
  neofetch: page('neofetch', ['system information', 'neofetch'], [
    'A shell script that reads /proc and /etc/os-release. Read it with',
    'less /usr/local/bin/neofetch.'
  ])
};

const SETUP = sh([
  '#!/bin/sh',
  'src=/opt/surya',
  'hostname portfolio',
  'echo portfolio > /etc/hostname',
  'printf \'127.0.0.1\\tlocalhost portfolio\\n::1\\tlocalhost\\n\' > /etc/hosts',
  'adduser -D -h /home/surya -s /bin/sh -g "Suryanarayan Renjith" surya',
  'sed -i \'/^user:/s#:/bin/sh$#:/sbin/nologin#\' /etc/passwd',
  'for g in wheel audio input video; do delgroup user "$g" 2>/dev/null; done',
  'printf \'permit nopass root\\n\' > /etc/doas.conf',
  'rm -rf /etc/doas.d',
  'chmod 0400 /etc/doas.conf',
  'find / -xdev -type f \\( -perm -4000 -o -perm -2000 \\) ! -path /usr/bin/doas -exec chmod ug-s {} + 2>/dev/null',
  'rm -f /etc/profile.d/kw-apk.sh /etc/profile.d/kw-gl.sh /etc/profile.d/kw-wayland.sh',
  'cp -a "$src/home/." /home/surya/',
  'chown -R surya:surya /home/surya',
  'chmod 750 /home/surya',
  'for f in about projects resume links game matrix; do chmod 755 "/home/surya/$f"; done',
  'mkdir -p /usr/local/bin /usr/share/surya',
  'for f in "$src"/bin/*; do install -m 755 "$f" /usr/local/bin/; done',
  'cp -r "$src/share/." /usr/share/surya/',
  'chmod -R a+rX /usr/share/surya',
  'install -m 755 "$src/root/Game" /Game',
  'install -m 755 "$src/root/Matrix" /Matrix',
  'install -m 644 "$src/etc/motd" /etc/motd',
  'install -m 644 "$src/etc/issue" /etc/issue',
  'install -m 644 "$src/etc/zz-surya.sh" /etc/profile.d/zz-surya.sh',
  'chmod 700 /root',
  'mount -o remount,hidepid=2 /proc 2>/dev/null',
  'for kv in kernel.dmesg_restrict=1 kernel.kptr_restrict=2 kernel.sysrq=0 user.max_user_namespaces=0 fs.protected_symlinks=1 fs.protected_hardlinks=1 fs.protected_fifos=2 fs.protected_regular=2 fs.suid_dumpable=0; do',
  '\tsysctl -q -w "$kv" 2>/dev/null',
  'done',
  'echo SURYA_SETUP_OK'
]);

export async function buildImage({ liveBudget = 1600 } = {}) {
  const live = await Promise.all(SECTIONS.map((name) => liveHtml(name, liveBudget)));
  const sections = {};
  const docs = {};
  const sources = {};
  SECTIONS.forEach((name, i) => {
    const html = live[i] || mirrorHtml(name);
    sources[name] = live[i] ? 'live' : 'bundled';
    const ansi = html ? renderSection(html, true) : 'This section has no content in this build.\n';
    const md = html ? renderSection(html, false) : '';
    sections[name + '.txt'] = ansi;
    docs[name + '.md'] = md;
  });
  const home = {
    'README.txt': README,
    '.ashrc': ASHRC,
    about: LAUNCHER('section about'),
    projects: LAUNCHER('section projects'),
    resume: LAUNCHER('section resume'),
    links: LAUNCHER('section links'),
    game: LAUNCHER('zenith'),
    matrix: LAUNCHER('matrix'),
    Documents: docs
  };
  const tree = {
    'setup.sh': SETUP,
    home,
    root: { Game: LAUNCHER('zenith'), Matrix: LAUNCHER('matrix') },
    bin: { section: SECTION_BIN, neofetch: NEOFETCH_BIN, man: MAN_BIN },
    share: { sections, man: MAN, 'logo.txt': LOGO },
    etc: {
      motd: MOTD,
      issue: 'SuryaOS (Alpine Linux 3.24) \\n \\l\n\n',
      'zz-surya.sh': PROFILE
    }
  };
  return { tree, sources };
}
