#!/usr/bin/env python3
"""ES モジュール群を 1 つの HTML にまとめる(外部ツール不要)。

使い方: python3 tools/build_single.py  →  subway-rogue.html を出力
three.js だけは CDN(importmap)から読み込む。
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ORDER = ['grid', 'props', 'blocks', 'layout', 'descents', 'level', 'npc', 'troubles', 'items', 'main']
OUT = ROOT / 'subway-rogue.html'

IMPORT_RE = re.compile(r"import\s+(\*\s+as\s+\w+|\{[^}]*\})\s+from\s+'([^']+)';", re.S)


def declared_names(src: str, i: int) -> list[str]:
    """const/let の直後から文末(深さ0の ;)までを走査し、深さ0で `名前 =` になっている名前を返す。"""
    names, depth, expect = [], 0, True
    while i < len(src):
        c = src[i]
        if c in '\'"`':
            q = c; i += 1
            while i < len(src) and src[i] != q:
                i += 2 if src[i] == '\\' else 1
        elif c in '([{':
            depth += 1
        elif c in ')]}':
            depth -= 1
        elif depth == 0 and c == ';':
            break
        elif depth == 0 and c == ',':
            expect = True
        elif depth == 0 and expect and (c.isalpha() or c in '_$'):
            m = re.match(r'[\w$]+', src[i:])
            names.append(m.group(0)); i += len(m.group(0)); expect = False
            continue
        i += 1
    return names


def convert(name: str, src: str) -> str:
    exports: list[str] = []

    def repl_import(m: re.Match) -> str:
        what, spec = m.group(1), m.group(2)
        if spec == 'three':
            return ''  # 先頭で一度だけ import する
        mod = Path(spec).stem
        if what.startswith('*'):
            alias = what.split()[-1]
            return f'const {alias} = __m.{mod};'
        names = [n.strip() for n in what.strip('{}').split(',') if n.strip()]
        parts = [f"{a.split(' as ')[0].strip()}: {a.split(' as ')[1].strip()}" if ' as ' in a else a for a in names]
        return f"const {{ {', '.join(parts)} }} = __m.{mod};"

    src = IMPORT_RE.sub(repl_import, src)

    def repl_export_list(m: re.Match) -> str:
        exports.extend(n.strip() for n in m.group(1).split(',') if n.strip())
        return ''

    src = re.sub(r'^export\s*\{([^}]*)\};?', repl_export_list, src, flags=re.M)

    # export const A = 1, B = [..]; のような複数宣言も拾う
    for m in re.finditer(r'^export\s+(?:const|let)\s+', src, flags=re.M):
        exports.extend(declared_names(src, m.end()))
    src = re.sub(r'^export\s+((?:const|let|function|class)\s+(\w+))', lambda m: (exports.append(m.group(2)) or m.group(1)), src, flags=re.M)
    leftover = re.findall(r'^\s*(?:import|export)\b.*', src, flags=re.M)
    if leftover:
        raise SystemExit(f'{name}.js に未対応の import/export があります: {leftover[:3]}')
    # テンプレート文字列を壊さないよう、インデントは付けない
    return f"// ===== {name}.js =====\n__m.{name} = (() => {{\n{src}\n  return {{ {', '.join(dict.fromkeys(exports))} }};\n}})();\n"


def main() -> None:
    chunks = ["import * as THREE from 'three';", 'const __m = {};']
    for name in ORDER:
        chunks.append(convert(name, (ROOT / f'{name}.js').read_text(encoding='utf-8')))
    script = '\n'.join(chunks).replace('</script>', '<\\/script>')
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    tag = '<script type="module" src="main.js"></script>'
    if tag not in html:
        raise SystemExit('index.html に main.js の script タグが見つかりません')
    html = html.replace(tag, f'<script type="module">\n{script}\n</script>')
    OUT.write_text(html, encoding='utf-8')
    print(f'wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
