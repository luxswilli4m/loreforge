"""Fill in sw.js with every file the app needs offline, plus a version that changes whenever any of them does.
Run from the repo root before committing:  python3 tools/build_precache.py"""
import hashlib, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEEP = ('.js', '.css', '.json', '.html', '.png', '.svg', '.webmanifest', '.woff2', '.jpg', '.webp')
SKIP_DIRS = {'.git', 'cloudflare', 'tools', 'node_modules', 'news', 'packs'}  # news/, packs/: published from Studio, not app updates

files = []
for d, dirs, fs in os.walk(ROOT):
    # skip these only at the top level: js/tools/ is part of the app and must be cached
    dirs[:] = sorted(x for x in dirs if not (d == ROOT and x in SKIP_DIRS) and x not in ('.git', 'node_modules'))
    for f in sorted(fs):
        if f == 'sw.js' or not f.endswith(KEEP): continue
        files.append(os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, '/'))

h = hashlib.sha1()
for f in files:
    if f == 'js/build.js': continue
    with open(os.path.join(ROOT, f), 'rb') as fh: h.update(f.encode()); h.update(fh.read())

html = open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()
font = re.search(r'href="(https://fonts\.googleapis\.com/css2\?[^"]+)"', html).group(1).replace('&amp;', '&')

p = os.path.join(ROOT, 'sw.js'); s = open(p, encoding='utf-8').read()
s = re.sub(r"const VERSION = .*?; // PRECACHE-VERSION", f"const VERSION = 'lf-{h.hexdigest()[:10]}'; // PRECACHE-VERSION", s)
s = re.sub(r"const FILES = .*?; // PRECACHE-FILES", "const FILES = " + json.dumps(['./'] + files) + "; // PRECACHE-FILES", s, flags=re.S)
s = re.sub(r"const FONT_CSS = .*?; // FONT-CSS", "const FONT_CSS = " + json.dumps(font) + "; // FONT-CSS", s)
open(p, 'w', encoding='utf-8').write(s)
# stamp the build, so the app can show when it was last updated (only when something actually changed)
import datetime, zoneinfo
bp = os.path.join(ROOT, 'js', 'build.js'); old = open(bp, encoding='utf-8').read() if os.path.exists(bp) else ''
bid = h.hexdigest()[:7]
if f"id: '{bid}'" not in old:
    now = datetime.datetime.now(zoneinfo.ZoneInfo('Australia/Melbourne')).isoformat(timespec='minutes')
    open(bp, 'w', encoding='utf-8').write(f"// Written by tools/build_precache.py — don't edit by hand.\nexport const BUILD = {{ id: '{bid}', time: '{now}' }};\n")
print(f'{len(files)} files, version lf-{h.hexdigest()[:10]}')
