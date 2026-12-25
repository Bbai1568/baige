#!/usr/bin/env python3
"""Build self-contained index.html from data.json + assets/style.css + assets/app.js.

Usage after editing data.json or assets:
    python build.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'data.json'
INDEX = ROOT / 'index.html'
VERSION = ROOT / 'version.json'
CSS = ROOT / 'assets' / 'style.css'
JS = ROOT / 'assets' / 'app.js'


def replace_tag(html, tag_id, open_tag, close_tag, content):
    pattern = r'(<' + re.escape(open_tag) + r' id="' + re.escape(tag_id) + r'"[^>]*>).*?(<' + re.escape(close_tag) + r'>)'
    result, n = re.subn(pattern, lambda m: m.group(1) + content + m.group(2), html, count=1, flags=re.S)
    if n != 1:
        raise SystemExit('placeholder <%s id="%s"> not found in index.html' % (open_tag, tag_id))
    return result


def main():
    data = json.loads(DATA.read_text(encoding='utf-8'))
    version = (data.get('site') or {}).get('version') or '1.0'
    html = INDEX.read_text(encoding='utf-8')

    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    css = CSS.read_text(encoding='utf-8').replace('</style', '<\\/style')
    js = JS.read_text(encoding='utf-8').replace('</script', '<\\/script')

    html = replace_tag(html, 'inline-style', 'style', '/style', css)
    html = replace_tag(html, 'boot-data', 'script', '/script', payload)
    html = replace_tag(html, 'inline-app', 'script', '/script', js)
    INDEX.write_text(html, encoding='utf-8')

    version_doc = {
        'version': version,
        'updatedAt': (data.get('site') or {}).get('updatedAt', ''),
        'count': len(data.get('resources', [])),
        'notice': '已更新 ' + str(len(data.get('resources', []))) + ' 项资源，点击立即查看',
    }
    VERSION.write_text(json.dumps(version_doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print('Built: version=%s, resources=%d, html=%d bytes' % (version, version_doc['count'], len(html.encode('utf-8'))))


if __name__ == '__main__':
    main()
