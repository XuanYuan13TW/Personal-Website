"""把首頁的頁尾和右下角的十三工具按鈕套到每一個有導覽列的頁面。

先改 index.html 的 <footer> 或 fabDial 那一塊，再跑 python3 scripts/fab.py
只檢查：python3 scripts/fab.py --check（有頁面不一樣就列出來）
"""
import pathlib
import re
import sys
import textwrap

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIAL = re.compile(r'    <div class="fab-dial" id="fabDial">.*?\n    </div>\n', re.S)
CFG = re.compile(r'<button type="button"( class="note-fab") id="cfgFab"(.*?)</button>')
BLOCK = re.compile(r"    <!-- 十三工具：.*?<!-- 十三工具結束 -->\n", re.S)

FOOT = re.compile(r"[ \t]*<footer.*?</footer>", re.S)


def block():
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    # 匯出設定的視窗只在首頁，其他頁按了就回首頁打開它
    dial, n = CFG.subn(r'<a href="index.html#export"\1\2</a>', DIAL.search(home)[0])
    assert n == 1, "index.html 找不到匯出設定的按鈕"
    tags = [re.search(r'    <(?:link|script)[^>]*"%s(?:\?v=[^"]*)?">(?:</script>)?\n' % re.escape(f), home)[0]
            for f in ("css/home-menu.css", "js/home/tools-menu.js", "js/home/app-buttons.js", "js/home/drive-buttons.js")]
    return "    <!-- 十三工具：由 scripts/fab.py 從首頁產生，不要直接改這裡 -->\n" + tags[0] + dial + "".join(tags[1:]) + "    <!-- 十三工具結束 -->\n"


def main():
    check, new = "--check" in sys.argv, block()
    foot = textwrap.indent(textwrap.dedent(FOOT.search((ROOT / "index.html").read_text(encoding="utf-8"))[0]), "    ")
    pages = diff = 0
    for page in sorted(ROOT.glob("*.html")):
        raw = page.read_bytes().decode("utf-8")
        text = raw.replace("\r\n", "\n")
        if page.name == "index.html" or '<nav class="navbar">' not in text:
            continue
        pages += 1
        out, n = FOOT.subn(lambda m: foot, BLOCK.sub("", text))
        assert n == 1, page.name + " 要剛好有一個 footer"
        at = out.rindex("</body>")
        out = out[:at] + new + out[at:]
        if out == text:
            continue
        diff += 1
        print(("不一樣：" if check else "更新：") + page.name)
        if not check:
            page.write_bytes((out.replace("\n", "\r\n") if "\r\n" in raw else out).encode("utf-8"))
    print(f"{pages} 頁有頁尾和十三工具，{diff} 頁{'不一樣' if check else '已更新'}")
    return 1 if check and diff else 0


sys.exit(main())
