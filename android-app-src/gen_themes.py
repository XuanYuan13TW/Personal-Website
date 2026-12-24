#!/usr/bin/env python3
"""把 res 複製到 build/res，替每個配色產生小工具用的版面、背景與樣式。
配色規則跟網站 js/theme.js 相同：原本的金色、白色、深藍底換成所選配色的顏色。
產生的檔名：layout/widget_weather_blackred.xml、drawable/widget_bg_blackred.xml、樣式 WxDay_blackred。"""
import os, re, shutil, sys

THEMES = {
    "whitegold": dict(light=True, bgA=(226, 218, 200), bgB=(252, 249, 242), accent=(160, 120, 34), text=(40, 34, 28), shade=(255, 255, 255)),
    "blackgold": dict(light=False, bgA=(0, 0, 0), bgB=(28, 26, 22), accent=(218, 180, 70), text=(255, 255, 255), shade=(0, 0, 0)),
    "pinkblack": dict(light=False, bgA=(6, 3, 5), bgB=(34, 18, 27), accent=(255, 150, 196), text=(255, 255, 255), shade=(0, 0, 0)),
    "greenwhite": dict(light=True, bgA=(204, 228, 210), bgB=(246, 252, 247), accent=(28, 124, 72), text=(30, 46, 30), shade=(255, 255, 255)),
    "blackred": dict(light=False, bgA=(0, 0, 0), bgB=(34, 12, 12), accent=(228, 46, 56), text=(255, 255, 255), shade=(0, 0, 0)),
}

def mix(a, b, t): return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))

def map_rgb(T, c):
    r, g, b = c
    if c == (245, 222, 179): return T["accent"]
    if c == (255, 255, 255): return T["text"]
    if c in ((0, 0, 0), (27, 27, 27)): return T["shade"]
    if T["light"] and c == (241, 196, 15): return mix(T["accent"], T["text"], .15)
    mx, mn = max(c), min(c); L = (mx + mn) / 510
    if L < 0.24 and b > r + 5: return mix(T["bgA"], T["bgB"], min(1, L / 0.2))
    return None

def map_hex(T, s):
    def rep(m):
        h = m.group(1); a = h[:2] if len(h) == 8 else ""; h = h[-6:]
        o = map_rgb(T, (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)))
        return m.group(0) if o is None else "#" + a + "%02X%02X%02X" % o
    return re.sub(r"#([0-9A-Fa-f]{8}|[0-9A-Fa-f]{6})\b", rep, s)

src, out = sys.argv[1], sys.argv[2]
shutil.rmtree(out, ignore_errors=True); shutil.copytree(src, out)
layouts = [f[:-4] for f in os.listdir(f"{src}/layout") if f.startswith("widget")]
draws = [f[:-4] for f in os.listdir(f"{src}/drawable")]
styles_xml = open(f"{src}/values/themes.xml", encoding="utf-8").read()
wstyles = re.findall(r'<style name="([A-Za-z]+)">', styles_xml)
wstyles = [s for s in wstyles if s != "AppTheme"]

def rename_refs(s, k):
    s = re.sub(r"@drawable/(%s)\b" % "|".join(draws), lambda m: f"@drawable/{m.group(1)}_{k}", s)
    s = re.sub(r"@style/(%s)\b" % "|".join(wstyles), lambda m: f"@style/{m.group(1)}_{k}", s)
    return s

gen = ['<?xml version="1.0" encoding="utf-8"?>', "<resources>"]
for k, T in THEMES.items():
    for n in layouts:
        s = open(f"{src}/layout/{n}.xml", encoding="utf-8").read()
        open(f"{out}/layout/{n}_{k}.xml", "w", encoding="utf-8").write(rename_refs(map_hex(T, s), k))
    for n in draws:
        s = open(f"{src}/drawable/{n}.xml", encoding="utf-8").read()
        open(f"{out}/drawable/{n}_{k}.xml", "w", encoding="utf-8").write(rename_refs(map_hex(T, s), k))   # 圖層清單裡引用的圖也要換成同配色
    for m in re.finditer(r'<style name="([A-Za-z]+)">(.*?)</style>', styles_xml, re.S):
        if m.group(1) == "AppTheme": continue
        gen.append(f'    <style name="{m.group(1)}_{k}">' + rename_refs(map_hex(T, m.group(2)), k) + "</style>")
    # App 本身（啟動畫面、狀態列）的配色，底色跟 theme.js 先蓋上的底色一樣
    hx = lambda c: "#%02X%02X%02X" % c
    light = "true" if T["light"] else "false"
    gen.append(f'    <style name="AppTheme_{k}" parent="AppTheme">'
               f'<item name="android:windowBackground">{hx(mix(T["bgA"], T["bgB"], .4))}</item>'
               f'<item name="android:statusBarColor">{hx(T["bgA"])}</item>'
               f'<item name="android:navigationBarColor">{hx(T["bgA"])}</item>'
               f'<item name="android:colorAccent">{hx(T["accent"])}</item>'
               f'<item name="android:windowLightStatusBar">{light}</item></style>')
gen.append("</resources>")
open(f"{out}/values/themes_gen.xml", "w", encoding="utf-8").write("\n".join(gen) + "\n")
print("配色資源：", len(THEMES), "套 ×", len(layouts), "個版面")
