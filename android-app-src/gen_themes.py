#!/usr/bin/env python3
"""把 res 複製到 build/res，替每個配色產生小工具用的版面、背景與樣式。
配色規則跟網站 js/theme.js 相同：原本的金色、白色、深藍底換成所選配色的顏色。
產生的檔名：layout/widget_weather_blackred.xml、drawable/widget_bg_blackred.xml、樣式 WxDay_blackred。

像素風處理：桌面不會載入 App 的字型，所以把版面裡的 TextView 換成 ImageView，字由 Px.java 畫成圖。
每個 ImageView 原本的字、顏色、大小寫進 PxT.java（第三個參數指定的資料夾）。會走的時間外面加一層點陣格線。
外框、按鈕、今天的底是九宮格圖（px_*.9.png），四角用階梯切掉，桌面把小工具裁成圓角也看得到。

一般風格（網站配色旁的切換按鈕，存在 prefs 的 style）：同一份版面再產生一套，檔名結尾多 _n，
外框換成平滑斜角的 nm_*.9.png，拿掉點陣格線，字由 Px.java 改用系統字體畫。"""
import os, re, shutil, sys
import xml.etree.ElementTree as ET
from PIL import Image, ImageDraw

THEMES = {
    "whitegold": dict(light=True, bgA=(226, 218, 200), bgB=(252, 249, 242), accent=(140, 102, 22), text=(40, 34, 28), shade=(255, 255, 255)),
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
    if T["light"] and c == (142, 202, 230): return (31, 111, 159)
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

src, out, gen_java = sys.argv[1], sys.argv[2], sys.argv[3]
shutil.rmtree(out, ignore_errors=True); shutil.copytree(src, out)
layouts = sorted(f[:-4] for f in os.listdir(f"{src}/layout") if f.startswith("widget"))
draws = [f[:-4] for f in os.listdir(f"{src}/drawable")]

# ---- 九宮格與格線圖 ----
BASE = dict(light=False, bg=(13, 27, 42), accent=(245, 222, 179), text=(255, 255, 255), shade=(27, 27, 27))
D = 3   # 圖以 xxhdpi 畫，1dp = 3px

def mask(w, h, inset, step, n):
    """用格子判斷，邊緣剛好落在像素上。"""
    m = Image.new("L", (w * D, h * D), 0); px = m.load()
    for y in range(h * D):
        for x in range(w * D):
            u, v = min(x, w * D - 1 - x) / D - inset, min(y, h * D - 1 - y) / D - inset
            if u >= 0 and v >= 0 and int(u / step) + int(v / step) >= n: px[x, y] = 255
    return m

def nine(im, cut):
    """加上九宮格的邊：中間那段可以拉長。"""
    w, h = im.size
    o = Image.new("RGBA", (w + 2, h + 2), (0, 0, 0, 0)); o.paste(im, (1, 1))
    blk = (0, 0, 0, 255)
    for x in range(cut * D, w - cut * D): o.putpixel((x + 1, 0), blk)
    for y in range(cut * D, h - cut * D): o.putpixel((0, y + 1), blk)
    # 右邊和下面整條塗黑：內距為 0，不然內容會被多擠一圈
    for x in range(w): o.putpixel((x + 1, h + 1), blk)
    for y in range(h): o.putpixel((w + 1, y + 1), blk)
    return o

def frame(size, inset, step, n, border, fill, line):
    im = Image.new("RGBA", (size * D, size * D), (0, 0, 0, 0))
    im.paste(line + (255,), (0, 0), mask(size, size, inset, step, n))
    im.paste(fill + (255,), (0, 0), mask(size, size, inset + border, step, n))
    return im

def pixel_art(k, P):
    suf = "" if k is None else "_" + k
    os.makedirs(f"{out}/drawable-xxhdpi", exist_ok=True)
    os.makedirs(f"{out}/drawable-nodpi", exist_ok=True)
    save = lambda n, im: im.save(f"{out}/drawable-xxhdpi/{n}{suf}.9.png")
    bg, ac = P["bg"], P["accent"]
    # 外框：4dp 內縮、三階切角，整個落在半徑 32dp 的圓角裡，桌面怎麼裁都不會被吃掉
    im = frame(60, 4, 4, 3, 2, bg, mix(bg, ac, .62))
    d = ImageDraw.Draw(im)
    def box(x, y, w, h, c): d.rectangle((x * D, y * D, (x + w) * D - 1, (y + h) * D - 1), fill=c + (255,))
    # 左上、右下：實心階梯三角；右上、左下：亮色角框
    for i in range(3):
        for j in range(3 - i):
            x, y = 8 + 4 * i, 8 + 4 * j
            if i + j == 2: box(x, y, 4, 4, ac); box(56 - x, 56 - y, 4, 4, ac)
    save("px_panel", nine(im, 24))
    im = frame(24, 0, 2, 2, 1, mix(bg, ac, .13), mix(bg, ac, .5)); save("px_btn", nine(im, 6))
    # 主要按鈕：底部一條深色，像遊戲按鍵
    im = frame(24, 0, 2, 2, 1, ac, ac)
    dark = Image.new("RGBA", im.size, mix(ac, (0, 0, 0), .35) + (255,)); dark.putalpha(im.getchannel("A"))
    im.paste(dark.crop((0, 21 * D, 24 * D, 24 * D)), (0, 21 * D)); save("px_btn_main", nine(im, 6))
    save("px_today", nine(frame(16, 0, 2, 1, 1, ac, ac), 4))
    # 時間上面的格線：把字切成一格一格的點陣
    for name, cell, gap in (("px_led", 9, 2), ("px_led_s", 7, 2)):
        t = Image.new("RGBA", (cell * 8, cell * 8), (0, 0, 0, 0)); q = ImageDraw.Draw(t)
        for i in range(8):
            q.rectangle((i * cell, 0, i * cell + gap - 1, cell * 8), fill=bg + (255,))
            q.rectangle((0, i * cell, cell * 8, i * cell + gap - 1), fill=bg + (255,))
        t.save(f"{out}/drawable-nodpi/{name}_t{suf}.png")
        open(f"{out}/drawable/{name}{suf}.xml", "w").write('<?xml version="1.0" encoding="utf-8"?>\n<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@drawable/%s_t%s" android:tileMode="repeat" />\n' % (name, suf))
    t = Image.new("RGBA", (8 * D, 2 * D), (0, 0, 0, 0)); ImageDraw.Draw(t).rectangle((0, 0, 5 * D - 1, 2 * D - 1), fill=mix(bg, ac, .4) + (255,))
    t.save(f"{out}/drawable-xxhdpi/px_dash_t{suf}.png")
    open(f"{out}/drawable/px_dash{suf}.xml", "w").write('<?xml version="1.0" encoding="utf-8"?>\n<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@drawable/px_dash_t%s" android:tileMode="repeat" />\n' % suf)

def smooth_art(k, P):
    """一般風格的外框、按鈕：斜角、平滑邊。用四倍大小畫再縮小。"""
    suf = "" if k is None else "_" + k
    bg, ac = P["bg"], P["accent"]; Q = 4 * D
    def shape(size, *polys):
        im = Image.new("RGBA", (size * Q, size * Q), polys[0][1] + (0,)); d = ImageDraw.Draw(im)
        for pts, c in polys: d.polygon([(x * Q, y * Q) for x, y in pts], fill=c + (255,))
        return im.resize((size * D, size * D), Image.LANCZOS)
    def cut(size, inset, c):   # 左上、右下切大角，另外兩角切小角（桌面會裁圓角，直角會被吃掉）
        a, b, m = inset, size - inset, max(2, c * .55)
        return [(a + c, a), (b - m, a), (b, a + m), (b, b - c), (b - c, b), (a + m, b), (a, b - m), (a, a + c)]
    save = lambda n, im, c: nine(im, c).save(f"{out}/drawable-xxhdpi/{n}{suf}.9.png")
    ln = mix(bg, ac, .6)
    # 外框：斜角內側再一條實心斜帶
    band = lambda f: [f(20, 5.2), f(24, 5.2), f(5.2, 24), f(5.2, 20)]
    save("nm_panel", shape(60, (cut(60, 4, 15), ln), (cut(60, 5.2, 14.5), bg), (band(lambda x, y: (x + 2, y) if y < 6 else (x, y + 2)), ac),
                           (band(lambda x, y: (58 - x, 60 - y) if y < 6 else (60 - x, 58 - y)), ac)), 27)
    hexa = lambda s, i, c: [(i + c, i), (s - i - c, i), (s - i, i + c), (s - i, s - i - c), (s - i - c, s - i), (i + c, s - i), (i, s - i - c), (i, i + c)]
    save("nm_btn", shape(24, (hexa(24, 0, 7), mix(bg, ac, .5)), (hexa(24, 1, 6.6), mix(bg, ac, .13))), 8)
    save("nm_btn_main", shape(24, (hexa(24, 0, 7), ac)), 8)
    save("nm_today", shape(16, (hexa(16, 0, 5), ac)), 6)
    t = Image.new("RGBA", (12 * D, 2 * D), (0, 0, 0, 0)); ImageDraw.Draw(t).rectangle((0, 0, 12 * D, D // 2), fill=mix(bg, ac, .35) + (255,))
    t.save(f"{out}/drawable-xxhdpi/nm_dash_t{suf}.png")
    open(f"{out}/drawable/nm_dash{suf}.xml", "w").write('<?xml version="1.0" encoding="utf-8"?>\n<bitmap xmlns:android="http://schemas.android.com/apk/res/android" android:src="@drawable/nm_dash_t%s" android:tileMode="repeat" />\n' % suf)

pixel_art(None, BASE); smooth_art(None, BASE)
for k, T in THEMES.items():
    P = dict(light=T["light"], bg=mix(T["bgA"], T["bgB"], .62), accent=T["accent"], text=T["text"], shade=T["shade"])
    pixel_art(k, P); smooth_art(k, P)
PX = ["px_panel", "px_btn_main", "px_btn", "px_today", "px_led_s", "px_led", "px_dash", "nm_panel", "nm_btn_main", "nm_btn", "nm_today", "nm_dash"]
draws += PX

styles_xml = open(f"{src}/values/themes.xml", encoding="utf-8").read()
wstyles = re.findall(r'<style name="([A-Za-z]+)">', styles_xml)
wstyles = [s for s in wstyles if s != "AppTheme"]

# ---- 版面：文字換成圖 ----
A = "{http://schemas.android.com/apk/res/android}"
ET.register_namespace("android", A[1:-1])
STY = {m.group(1): dict(re.findall(r'<item name="android:(\w+)">(.*?)</item>', m.group(2))) for m in re.finditer(r'<style name="([A-Za-z]+)">(.*?)</style>', styles_xml, re.S)}
TEXT_ONLY = ("text", "textColor", "textSize", "textStyle", "fontFamily", "includeFontPadding", "singleLine", "maxLines", "ellipsize", "letterSpacing", "lineSpacingExtra", "gravity")
table = {}

def pixelate(name):
    tree = ET.parse(f"{src}/layout/{name}.xml"); rows = []; auto = [0]
    def get(e, k):
        v = e.get(A + k)
        if v is None and e.get("style"): v = STY[e.get("style")[7:]].get(k)
        return v
    def walk(parent):
        for i, e in enumerate(list(parent)):
            if e.tag == "TextView" and get(e, "textColor") and (e.get(A + "id") or e.get(A + "text")):   # 分隔線和藏起來的不換
                if not e.get(A + "id"):
                    auto[0] += 1; e.set(A + "id", "@+id/px_%d" % auto[0])
                grav = get(e, "gravity") or ""
                center = "center" in grav.replace("center_vertical", "")
                col = get(e, "textColor").lstrip("#"); col = ("FF" + col)[-8:]
                rows.append((e.get(A + "id").split("/")[1], e.get(A + "text") or "", col, float(get(e, "textSize")[:-2]), center, get(e, "textStyle") == "bold"))
                e.tag = "ImageView"
                e.set(A + "scaleType", "centerInside" if center else "fitEnd" if "end" in grav else "fitStart")
                if not center and e.get(A + "layout_height") == "match_parent" and "center_vertical" in grav: e.set(A + "layout_height", "wrap_content")
                for k in TEXT_ONLY: e.attrib.pop(A + k, None)
            elif e.tag in ("TextClock", "Chronometer"):
                # 會走的時間：外框接手版面設定，裡面疊一張格線
                sz = float(e.get(A + "textSize")[:-2]); grav = e.attrib.pop(A + "gravity", "")
                box = ET.Element("FrameLayout")
                for k in list(e.attrib):
                    if k.startswith(A + "layout_"): box.set(k, e.attrib.pop(k))
                inner = ET.SubElement(box, "FrameLayout", {A + "layout_width": "wrap_content", A + "layout_height": "wrap_content", A + "layout_gravity": grav or "start|center_vertical"})
                e.set(A + "layout_width", "wrap_content"); e.set(A + "layout_height", "wrap_content")
                e.set(A + "fontFamily", "monospace"); e.set(A + "textStyle", "bold"); e.set(A + "includeFontPadding", "false")
                inner.append(e)
                inner.set(A + "foreground", "@drawable/px_led" if sz >= 28 else "@drawable/px_led_s")
                parent.remove(e); parent.insert(i, box)
            else: walk(e)
    walk(tree.getroot())
    table[name] = rows
    return '<?xml version="1.0" encoding="utf-8"?>\n' + ET.tostring(tree.getroot(), encoding="unicode") + "\n"

XML = {n: pixelate(n) for n in layouts}
os.makedirs(gen_java, exist_ok=True)
with open(f"{gen_java}/PxT.java", "w", encoding="utf-8") as f:
    f.write("package com.xuanyuan13.zhaizhaizai;\n\n/** gen_themes.py 產生：每個版面裡用圖顯示的字（編號、預設文字、顏色、大小、置中、粗體）。 */\nfinal class PxT {\n    static Object[][] of(int layout) {\n")
    for n in layouts:
        f.write(f"        if (layout == R.layout.{n}) return new Object[][]{{" + ", ".join('{R.id.%s, "%s", 0x%s, %sf, %s, %s}' % (a, b, c, d, str(e).lower(), str(f).lower()) for a, b, c, d, e, f in table[n]) + "};\n")
    f.write("        return new Object[0][];\n    }\n}\n")

def rename_refs(s, k):
    s = re.sub(r"@drawable/(%s)\b" % "|".join(draws), lambda m: f"@drawable/{m.group(1)}_{k}", s)
    s = re.sub(r"@style/(%s)\b" % "|".join(wstyles), lambda m: f"@style/{m.group(1)}_{k}", s)
    return s

OWN = draws[:-len(PX)]   # res/drawable 裡的檔
def normal(s):
    """一般風格：外框換成平滑的，拿掉點陣格線，引用的圖改成 _n 那份。"""
    s = re.sub(r' android:foreground="@drawable/px_led(_s)?(_[a-z]+)?"', "", s)
    s = s.replace("@drawable/px_", "@drawable/nm_")
    return re.sub(r"(@(?:drawable|style)/(?:%s)(?:_(?:%s))?)(?=[\"<])" % ("|".join(OWN + wstyles), "|".join(THEMES)), r"\1_n", s)

def write(kind, name, s):
    open(f"{out}/{kind}/{name}.xml", "w", encoding="utf-8").write(s)
    if name.startswith("geo_wire"): return
    open(f"{out}/{kind}/{name}_n.xml", "w", encoding="utf-8").write(normal(s))

for n in layouts: write("layout", n, XML[n])
for n in OWN: write("drawable", n, open(f"{src}/drawable/{n}.xml", encoding="utf-8").read())

# 一般風格右下角的幾何圖：蜂巢加三角面
GEO_N = """<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="120dp" android:height="96dp" android:viewportWidth="120" android:viewportHeight="96">
    <path android:fillColor="#12F5DEB3" android:pathData="M70,96 L120,52 V96 Z M88,8 L108,8 L118,25 L108,42 L88,42 L78,25 Z" />
    <path android:fillColor="#0BF5DEB3" android:pathData="M70,96 L120,52 L84,58 Z" />
    <path android:strokeColor="#2AF5DEB3" android:strokeWidth="1" android:pathData="M58,26 L78,26 L88,43 L78,60 L58,60 L48,43 Z M84,58 L70,96 M84,58 L120,52" />
</vector>
"""
open(f"{out}/drawable/geo_wire_n.xml", "w", encoding="utf-8").write(GEO_N)

gen = ['<?xml version="1.0" encoding="utf-8"?>', "<resources>"]
def style(name, body):
    gen.append(f'    <style name="{name}">{body}</style>')
    gen.append(f'    <style name="{name}_n">{normal(body)}</style>')
for k, T in THEMES.items():
    open(f"{out}/drawable/geo_wire_{k}_n.xml", "w", encoding="utf-8").write(map_hex(T, GEO_N))
    for n in layouts:
        s = XML[n]
        write("layout", f"{n}_{k}", rename_refs(map_hex(T, s), k))
    for n in OWN:
        s = open(f"{src}/drawable/{n}.xml", encoding="utf-8").read()
        write("drawable", f"{n}_{k}", rename_refs(map_hex(T, s), k))   # 圖層清單裡引用的圖也要換成同配色
    for m in re.finditer(r'<style name="([A-Za-z]+)">(.*?)</style>', styles_xml, re.S):
        if m.group(1) == "AppTheme": continue
        style(f"{m.group(1)}_{k}", rename_refs(map_hex(T, m.group(2)), k))
    # App 本身（啟動畫面、狀態列）的配色，底色跟 theme.js 先蓋上的底色一樣
    hx = lambda c: "#%02X%02X%02X" % c
    light = "true" if T["light"] else "false"
    gen.append(f'    <style name="AppTheme_{k}" parent="AppTheme">'
               f'<item name="android:windowBackground">{hx(mix(T["bgA"], T["bgB"], .4))}</item>'
               f'<item name="android:statusBarColor">{hx(T["bgA"])}</item>'
               f'<item name="android:navigationBarColor">{hx(T["bgA"])}</item>'
               f'<item name="android:colorAccent">{hx(T["accent"])}</item>'
               f'<item name="android:windowLightStatusBar">{light}</item></style>')
for n in wstyles: gen.append(f'    <style name="{n}_n">' + normal(re.search(r'<style name="%s">(.*?)</style>' % n, styles_xml, re.S).group(1)) + "</style>")
gen.append("</resources>")
open(f"{out}/values/themes_gen.xml", "w", encoding="utf-8").write("\n".join(gen) + "\n")
print("配色資源：", len(THEMES) + 1, "套 × 2 種風格 ×", len(layouts), "個版面")
