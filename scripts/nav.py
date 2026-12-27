"""把 scripts/nav.html 的導覽列套到每一頁。

改選單：先改 scripts/nav.html，再跑 python3 scripts/nav.py
只檢查：python3 scripts/nav.py --check（有頁面不一樣就列出來）

每頁目前亮起的選項（active）會保留。內容已經一樣的頁面不會動到。
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
NAV = re.compile(r'[ \t]*<nav class="navbar">.*?</nav>[ \t]*\n?', re.S)
DROP = re.compile(r'<li class="nav-drop( open-active)?">.*?</ul>', re.S)


def plain(html):
    """拿掉註解、縮排和亮起的標記，只比內容"""
    html = re.sub(r"<!--.*?-->", "", html, flags=re.S)
    html = html.replace(" open-active", "").replace(' class="active"', "").replace("nav-parent active", "nav-parent")
    return [line.strip() for line in html.splitlines() if line.strip()]


def fill(template, old):
    """照舊的那一頁，把同一個選項標成亮起"""
    active = set(re.findall(r'<a href="([^"]+)" class="active"', old))
    opened = {re.search(r'aria-expanded="false">([^<]+)<', m[0])[1] for m in DROP.finditer(old) if m[1]}
    html = re.sub(r'<li><a href="([^"]+)"', lambda m: m[0] + (' class="active"' if m[1] in active else ""), template)

    def drop(m):
        name = re.search(r'aria-expanded="false">([^<]+)<', m[0])[1]
        if name not in opened:
            return m[0]
        return m[0].replace('class="nav-drop"', 'class="nav-drop open-active"').replace('class="nav-parent"', 'class="nav-parent active"')

    return DROP.sub(drop, html)


def main():
    check = "--check" in sys.argv
    template = (ROOT / "scripts/nav.html").read_text(encoding="utf-8")
    pages = diff = 0
    for page in sorted(ROOT.glob("*.html")):
        text = page.read_bytes().decode("utf-8")
        old = NAV.search(text)
        if not old:
            continue
        pages += 1
        if plain(old[0]) == plain(template):
            continue
        diff += 1
        print(("不一樣：" if check else "更新：") + page.name)
        if not check:
            page.write_bytes((text[:old.start()] + fill(template, old[0]) + text[old.end():]).encode("utf-8"))
    print(f"{pages} 頁有導覽列，{diff} 頁{'不一樣' if check else '已更新'}")
    return 1 if check and diff else 0


sys.exit(main())
