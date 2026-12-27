"""改了共用的 CSS 或 JS 之後，把所有頁面引用的 ?v= 換成新版本，不然使用者會吃到舊快取。

用法：python3 scripts/bump.py 20270101a js/site.js css/home.css js/home/
資料夾結尾加斜線，代表裡面全部的檔案。每次都用新的版本號。
"""
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
if len(sys.argv) < 3 or not re.fullmatch(r"\d{8}[a-z]", sys.argv[1]):
    sys.exit(__doc__)
version, targets = sys.argv[1], sys.argv[2:]
for t in targets:
    if not (ROOT / t).exists():
        sys.exit("找不到 " + t)
names = "|".join(re.escape(t) + (r"[^\"'?]+" if t.endswith("/") else "") for t in targets)
link = re.compile(r"""((?:src|href)=["'](?:\.\./)*(?:%s))(?:\?v=[^"']*)?(?=["'])""" % names)
pages = 0
for page in sorted([*ROOT.glob("*.html"), *ROOT.glob("tools/**/*.html")]):
    old = page.read_bytes().decode("utf-8")
    new = link.sub(lambda m: m[1] + "?v=" + version, old)
    if new != old:
        page.write_bytes(new.encode("utf-8"))
        pages += 1
print(f"{pages} 頁改成 ?v={version}")
