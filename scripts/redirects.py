"""產生 _redirects：Cloudflare 上「資料夾/」打開裡面的 index.html，跟 GitHub Pages 一樣。新增有 index.html 的資料夾後再跑"""
import subprocess, os, urllib.parse as U
out = ["/ /index.html 200"]
ls = subprocess.run(["git", "-c", "core.quotepath=off", "ls-files", "*index.html"], capture_output=True, text=True).stdout.splitlines()
for f in sorted(ls):
    d = os.path.dirname(f)
    if os.path.basename(f) != "index.html" or not d or d.split("/")[0] in ("scripts", "tests", "audio-app-src", "desktop-app-src", "android-app-src"): continue
    p = "/" + U.quote(d)
    out += [f"{p} {p}/ 301", f"{p}/ {p}/index.html 200"]
open("_redirects", "w", encoding="utf-8", newline="\n").write("\n".join(out) + "\n")
print(len(out), "條")
