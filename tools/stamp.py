#!/usr/bin/env python3
"""Перед кожним випуском: ставить номер збірки в index.html і записує web/version.json із сумами файлів.
Версію двигуна (файл VERSION) піднімати, лише коли змінився код Go."""
import hashlib, json, pathlib, re, sys, time
R = pathlib.Path(__file__).resolve().parent.parent
W = R / 'web'
app = (R / 'VERSION').read_text().strip()
needs = (R / 'NEEDS').read_text().strip()
old = json.loads((W / 'version.json').read_text())['build'] if (W / 'version.json').exists() else 0
build = max(old + 1, int(time.strftime('%y%m%d%H%M', time.gmtime())))
i = W / 'index.html'
i.write_text(re.sub(r'<meta name="build" content="\d+">', f'<meta name="build" content="{build}">', i.read_text()))
files = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(W.iterdir()) if p.is_file() and p.name != 'version.json'}
(W / 'version.json').write_text(json.dumps({'build': build, 'app': app, 'needs': needs, 'files': files}, indent=1) + '\n')
print('build', build, 'app', app)
