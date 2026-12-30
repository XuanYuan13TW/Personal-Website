"""每一頁 <meta charset> 後面放 js/move.js（舊網址轉到 xuanyuan13.com）。新增頁面後再跑一次。--check 只檢查"""
import re, subprocess, sys, os
V = "20261230b"
SKIP = {"scripts/nav.html", "audio-app-src/ui/index.html", "nishuihan-infographics.html", "trial.html"}
bad = 0
for f in subprocess.run(["git", "-c", "core.quotepath=off", "ls-files", "*.html"], capture_output=True, text=True).stdout.splitlines():
    if f in SKIP: continue
    s = open(f, encoding="utf-8", newline="").read()
    tag = f'<script src="{"../" * f.count("/")}js/move.js?v={V}"></script>'
    if tag in s: continue
    bad += 1
    if "--check" in sys.argv: print("沒有", f); continue
    if re.search(r'js/move\.js\?v=\w+', s):   # 已經有了，只換版本
        open(f, "w", encoding="utf-8", newline="").write(re.sub(r'js/move\.js\?v=\w+', "js/move.js?v=" + V, s)); continue
    s = re.sub(r'[ \t]*<script src="[./]*js/move\.js[^>]*></script>\r?\n', "", s)
    t, n = re.subn(r'([ \t]*)(<meta charset=[^>]*>)([ \t]*\r?\n)?', lambda m: m[1] + m[2] + (m[3] or "\n") + m[1] + tag + (m[3] or "\n"), s, count=1, flags=re.I)
    if not n: print("找不到 charset", f); continue
    open(f, "w", encoding="utf-8", newline="").write(t)
print("OK" if not bad else f"{bad} 頁" + ("要補" if "--check" in sys.argv else "已放"))
