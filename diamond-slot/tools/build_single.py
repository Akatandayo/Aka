#!/usr/bin/env python3
"""index.html・style.css・js/*.js を、1つのHTMLファイルにまとめる。

使い方（diamond-slot フォルダで）:
    python3 tools/build_single.py
出力: dist/index.html（このファイルだけで遊べる。GitHub Pages などにはこの名前のまま置く）
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(path):
    with open(os.path.join(ROOT, path), encoding='utf-8') as f:
        return f.read()


def inline_css(m):
    return '<style>\n' + read(m.group(1)) + '\n</style>'


def inline_js(m):
    src = m.group(1)
    js = read(src)
    # <script> の中に入れると壊れる並びがあれば止める
    if '</script' in js.lower() or '<!--' in js:
        sys.exit(src + ' に </script または <!-- が含まれているため、まとめられません')
    return '<script>\n/* ' + src + ' */\n' + js + '\n</script>'


def main():
    html = read('index.html')
    html, n_css = re.subn(r'<link rel="stylesheet" href="(style\.css)">', inline_css, html)
    html, n_js = re.subn(r'<script src="(js/[\w.-]+\.js)"></script>', inline_js, html)
    if n_css != 1 or n_js == 0 or re.search(r'<script src="js/', html):
        sys.exit('index.html の構成が想定と違います（CSS %d / JS %d）' % (n_css, n_js))
    ver = re.search(r"VERSION: '([^']+)'", read('js/ui.js'))
    html = html.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- ダイヤモンドスロット 単独HTML版 %s（tools/build_single.py で生成。GitHub Pages では index.html の名前で置く） -->' % (ver.group(1) if ver else ''), 1)
    os.makedirs(os.path.join(ROOT, 'dist'), exist_ok=True)
    out = os.path.join(ROOT, 'dist', 'index.html')
    with open(out, 'w', encoding='utf-8') as f:
        f.write(html)
    print('%s  (CSS %d・JS %d ファイル, %d KB)' % (os.path.relpath(out, ROOT), n_css, n_js, os.path.getsize(out) // 1024))


if __name__ == '__main__':
    main()
