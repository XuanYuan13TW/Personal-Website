# 產生 css/shape.css（一般風格＋幾何）。改背景圖形、卡片框線改這裡再跑一次：python3 scripts/shape_css.py .
import math,sys
def pts(l): return ' '.join(f'{round(x)},{round(y)}' for x,y in l)
def hexa(cx,cy,r,rot=0): return [(cx+r*math.cos(math.radians(60*i+rot)),cy+r*math.sin(math.radians(60*i+rot))) for i in range(6)]
s=[]
def poly(p,a=None,w=None,dash=None):
    s.append(f"<polygon points='{pts(p)}'"+(f" fill='black' fill-opacity='{a}'" if a else "")+(" stroke='none'" if w==0 else "")+(f" stroke-dasharray='{dash}'" if dash else "")+"/>")
# 左上：蜂巢
R=92; dx=R*1.5; dy=R*math.sqrt(3)
for i,(x,y) in enumerate([(150,120),(150+dx,120+dy/2),(150,120+dy),(150+dx,120-dy/2),(150+2*dx,120)]):
    poly(hexa(x,y,R-7),{0:.3,2:.14,4:.2}.get(i),0 if i in(0,4) else None)
# 右下：低多邊形三角面
for p,a in [([(1600,620),(1600,1000),(1430,870)],.34),([(1430,870),(1600,1000),(1150,1000)],.18),([(1600,620),(1430,870),(1330,690)],.12),([(1330,690),(1430,870),(1150,1000)],.26),([(1600,620),(1330,690),(1470,520)],.07)]: poly(p,a)
# 右上：同心圓＋切線＋內接三角形
for r,d in ((90,None),(130,'3 9'),(190,None)): s.append(f"<circle cx='1400' cy='190' r='{r}'"+(f" stroke-dasharray='{d}'" if d else "")+"/>")
poly([(1400+130*math.cos(math.radians(a)),190+130*math.sin(math.radians(a))) for a in (-90,30,150)])
s.append("<path d='M1210 190H1590M1400 0V380'/>")
# 左下：平行斜線＋菱形
s.append("<path d='M0 640 340 1000M0 700 285 1000M0 760 228 1000'/>")
poly([(430,820),(490,900),(430,980),(370,900)],.22,0); poly([(430,790),(512,900),(430,1010),(348,900)])
# 中間零星小形狀
poly([(800,60),(826,104),(774,104)]); poly([(905,930),(925,950),(905,970),(885,950)],.5,0); s.append("<circle cx='690' cy='930' r='12'/>"); poly(hexa(1060,470,16))
svg="<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1600 1000' preserveAspectRatio='xMidYMid slice' fill='none' stroke='black' stroke-width='1.6' stroke-linejoin='round'>"+''.join(s)+"</svg>"
enc=lambda x:'data:image/svg+xml,'+x.replace('%','%25').replace('#','%23').replace('<','%3C').replace('>','%3E')
BG=enc(svg)
ORN=enc("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 160 14'><path d='M0 6.5h48v1H0zM112 6.5h48v1h-48zM63 1.5l6 11H57zM80 0l7 7-7 7-7-7zM93.5 1.5h7l3.5 5.5-3.5 5.5h-7L90 7z'/></svg>")
G='245, 222, 179'
def cut(a): return f"polygon({a} 0, 100% 0, 100% calc(100% - {a}), calc(100% - {a}) 100%, 0 100%, 0 {a})"
def corner(c,ln):    # 四邊細線、兩個斜角、斜角外的小三角
    d=c/math.sqrt(2)
    g=lambda ang:f"linear-gradient({ang}deg, rgba({G}, 0.95) {d-6.4:.1f}px, transparent {d-5.8:.1f}px, transparent {d-.7:.1f}px, {ln} {d-.2:.1f}px, {ln} {d+.8:.1f}px, transparent {d+1.3:.1f}px)"
    return f"""        {g(135)} left top / {c+3}px {c+3}px no-repeat border-box,
        {g(-45)} right bottom / {c+3}px {c+3}px no-repeat border-box,
        linear-gradient({ln}, {ln}) right top / calc(100% - {c}px) 1px no-repeat border-box,
        linear-gradient({ln}, {ln}) left bottom / calc(100% - {c}px) 1px no-repeat border-box,
        linear-gradient({ln}, {ln}) left bottom / 1px calc(100% - {c}px) no-repeat border-box,
        linear-gradient({ln}, {ln}) right top / 1px calc(100% - {c}px) no-repeat border-box"""
LN=f"rgba({G}, 0.42)"
HOME=".live-clock, .stopwatch, .countdown, .weather, .mini-cal, .holiday-countdown"
def each(sel,suf): return ', '.join(x.strip()+suf for x in sel.split(','))
SHAPE={'hex':"polygon(25% 6.7%, 75% 6.7%, 100% 50%, 75% 93.3%, 25% 93.3%, 0 50%)",'tri':"polygon(50% 6%, 100% 94%, 0 94%)",'dia':"polygon(50% 0, 100% 50%, 50% 100%, 0 50%)",'pen':"polygon(50% 2%, 100% 38%, 81% 97%, 19% 97%, 0 38%)",'oct':"polygon(30% 0, 70% 0, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0 70%, 0 30%)"}
css=f"""/* 一般風格＋幾何（作者 2026-12-25 要求：配色旁可以跟像素風切換，並且比以前多一點幾何元素）
   js/theme.js 看 localStorage zzStyle = normal 才載入，像素風用的是 geo.css，兩個檔不會同時出現。
   字體用系統黑體，線條平滑。圓角由 theme.js 壓到 6px 以下。
   顏色只用原本的 #F5DEB3、深藍、白、黑，配色切換會自動換。 */

/* ===== 背景：等距三角格線＋幾何圖形 ===== */
body, .animated-bg {{
    background-image:
        linear-gradient(to top right, transparent calc(50% - 0.7px), rgba({G}, 0.05), transparent calc(50% + 0.7px)),
        linear-gradient(to bottom right, transparent calc(50% - 0.7px), rgba({G}, 0.05), transparent calc(50% + 0.7px));
    background-size: 48px 84px;
}}
html::before {{
    content: "";
    position: fixed;
    inset: -12%;
    z-index: 1;
    pointer-events: none;
    background: #F5DEB3;
    opacity: 0.13;
    will-change: transform;
    animation: zzFloat 40s steps(400) infinite alternate;
    -webkit-mask: url("{BG}") center / cover no-repeat;
    mask: url("{BG}") center / cover no-repeat;
}}
@keyframes zzFloat {{
    from {{ transform: translate(-2%, -1.5%) rotate(-1.2deg) scale(1); }}
    to {{ transform: translate(2%, 1.5%) rotate(1.2deg) scale(1.06); }}
}}
html.zz-wall::before {{ animation: none; }}
html.zz-wallimg::before {{ display: none; }}
@media (prefers-reduced-motion: reduce) {{ html::before {{ animation: none; }} }}
/* 手機、平板與 App：背景不飄移，捲動才順 */
@media (pointer: coarse) {{
    html::before {{ animation: none; will-change: auto; inset: 0; }}
    .cyberpunk-text::before, .cyberpunk-text::after {{ animation: none; }}
}}
html.zz-app::before {{ animation: none; will-change: auto; inset: 0; }}

/* ===== 卡片：左上、右下斜切，斜角外一個小三角。底色畫在 z-index -1 的偽元素，內容不會被切掉 ===== */
{HOME}, .hero-content, .tool-card, body > main:not(.wrap) {{
    position: relative;
    isolation: isolate;
    border: 1px solid transparent !important;   /* 框線畫在這 1px 裡，底色的偽元素才不會蓋住 */
    border-radius: 0 !important;
    box-shadow: none !important;
    background:
{corner(20,LN)} !important;
}}
.hero-content, .tool-card, body > main:not(.wrap) {{ z-index: 2; }}   /* 蓋過背景圖形，線條不壓在字上 */
{each(HOME,'::before')}, .hero-content::after, .tool-card::after, body > main:not(.wrap)::after {{
    content: "";
    position: absolute;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background:
        linear-gradient(135deg, rgba({G}, 0.055) 0 38%, transparent 38.2%),
        linear-gradient(-45deg, rgba({G}, 0.035) 0 22%, transparent 22.2%),
        rgba(9, 20, 33, 0.9);
    clip-path: {cut('19px')};
}}
body > main:not(.wrap)::after, .hero-content::after {{
    background:
        linear-gradient(135deg, rgba({G}, 0.05) 0 170px, transparent 170.7px),
        linear-gradient(-45deg, rgba({G}, 0.04) 0 120px, transparent 120.7px),
        rgba(9, 20, 33, 0.86);
}}
.tool-card:hover {{
    background:
{corner(20,'#F5DEB3')} !important;
}}
/* 每張卡片右下角淡淡一個大圖形，跟標題的小圖形同一種 */
{each(HOME,'::after')} {{
    content: "";
    position: absolute;
    right: 14px;
    bottom: 12px;
    z-index: -1;
    width: min(46%, 150px);
    aspect-ratio: 1;
    pointer-events: none;
    background: rgba({G}, 0.045);
    clip-path: {SHAPE['hex']};
}}
.stopwatch::after {{ clip-path: {SHAPE['tri']}; }}
.countdown::after {{ clip-path: {SHAPE['dia']}; }}
.holiday-countdown::after {{ clip-path: {SHAPE['pen']}; }}
.weather::after {{ clip-path: {SHAPE['oct']}; }}

/* 會捲動的視窗、有大圖的影片卡：直接切掉兩個角，斜邊補一條線 */
.video-card, .cfg-box, .wp-box, .fb-form, .zz-ask > div, .sheet .box, .wrap .panel, .sidebar {{
    border-radius: 0 !important;
    clip-path: {cut('18px')};
    background-image:
        linear-gradient(135deg, transparent 12px, {LN} 12.4px 13.8px, transparent 14.2px),
        linear-gradient(-45deg, transparent 12px, {LN} 12.4px 13.8px, transparent 14.2px) !important;
    background-origin: border-box !important;
    background-position: left top, right bottom !important;
    background-size: 24px 24px !important;
    background-repeat: no-repeat !important;
}}

/* ===== 標題前的小圖形 ===== */
.sw-title::before, .hc-label::before, .wx-hours-title::before, .hero-content > h2::before, body > main > h1::before, .toolkit-section-title::before {{
    content: "";
    display: inline-block;
    width: 0.72em;
    height: 0.72em;
    margin-right: 0.5em;
    vertical-align: -0.04em;
    background: #F5DEB3;
    clip-path: {SHAPE['hex']};
}}
.stopwatch .sw-title::before {{ clip-path: {SHAPE['tri']}; }}
.countdown .sw-title::before {{ clip-path: {SHAPE['dia']}; }}
.hc-label::before {{ clip-path: {SHAPE['pen']}; }}
.weather .sw-title::before {{ clip-path: {SHAPE['oct']}; }}
.wx-hours-title::before {{ clip-path: polygon(0 0, 100% 50%, 0 100%); }}
body > main > h1::after, .page-title::after, .wrap > h1::after, header > h1::after {{
    content: "";
    display: block;
    width: 160px;
    height: 14px;
    margin: 0.55rem auto 0;
    background: #F5DEB3;
    -webkit-mask: url("{ORN}") center / contain no-repeat;
    mask: url("{ORN}") center / contain no-repeat;
}}

body > main > h1::after, header > h1::after {{ margin-left: 0; }}   /* 標題靠左的頁面，花紋也靠左 */

/* ===== 按鈕：長六角形、平行四邊形、六角形 ===== */
.sw-btn, .fb-send, .cfg-btns button, .zz-ask button {{
    border: none !important;
    border-radius: 0 !important;
    background-color: rgba({G}, 0.13);
    clip-path: polygon(12px 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0 50%);
}}
.cfg-btns button:not(.main), .zz-ask button:not(.ok) {{ background-color: rgba({G}, 0.13) !important; }}   /* 沒有外框線，要靠底色看出是按鈕 */
.sw-btn {{ padding: calc(0.55rem + 1px) 14px; }}
.sw-btn:hover:not(:disabled), .cfg-btns button:hover {{ background-color: rgba({G}, 0.26); }}
.sw-primary, .fb-send, .cfg-btns button.main {{ background-color: #F5DEB3; }}
.sw-primary:hover:not(:disabled) {{ background-color: #fff0cf; }}
.cal-btns button, .cd-set-btn, .clock-alarm, .tool-card-tag, .top-nav a, .wp-btn, .wp-tabs button, .video-filter button {{
    border-color: transparent !important;
    border-radius: 0 !important;
    background-color: rgba({G}, 0.12);
    clip-path: polygon(9px 0, 100% 0, calc(100% - 9px) 100%, 0 100%);
}}
.cal-btns button, .clock-alarm, .cd-set-btn, .tool-card-tag {{ padding-left: 1.05rem; padding-right: 1.05rem; }}
.cal-btns button:hover, .cd-set-btn:hover, .clock-alarm:hover, .top-nav a:hover {{ background-color: rgba({G}, 0.24); }}
.fab-main, .fab-reload, .zz-theme > button, .desktop-download {{
    border: none !important;
    border-radius: 0 !important;
    clip-path: polygon(50% 0, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%);
}}
.zz-theme > button, .desktop-download {{ background-color: rgba({G}, 0.16); width: 36px; height: 36px; }}
@media (max-width: 420px) {{ .zz-theme > button {{ width: 32px; height: 32px; }} }}
.zz-theme > button:hover {{ background-color: rgba({G}, 0.3); }}
.desktop-download:hover {{ background-color: #F5DEB3; }}
.fab-main {{ width: 62px; height: 66px; }}
.sidebar {{ border-width: 1px; border-color: {LN}; }}
.sidebar h2::before, .panel-title::before {{
    content: "";
    display: inline-block;
    width: 0.62em;
    height: 0.62em;
    margin-right: 0.45em;
    background: #F5DEB3;
    clip-path: {SHAPE['dia']};
}}
.fab#add, .fab#newNote {{ border-radius: 0 !important; height: 64px; box-shadow: none; clip-path: polygon(50% 0, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%); }}
/* 電腦版左下兩顆按鈕：直角外框，兩個對角加三角形 */
#openWidgetBtn, #wallBtn {{ border-radius: 0 !important; box-shadow: none !important; background-image: linear-gradient(135deg, #F5DEB3 8px, transparent 8.5px), linear-gradient(315deg, #F5DEB3 8px, transparent 8.5px) !important; }}
.wp-btn:not(.main), .wp-tabs button:not(.on) {{ background: rgba(245, 222, 179, .14) !important; }}
.note-fab {{
    border-radius: 0 !important;
    clip-path: {cut('14px')};
}}

/* ===== 天氣小格：右上角切掉 ===== */
.wx-grid div, .wx-week div, .wx-hours div {{
    border-radius: 0 !important;
    background-color: rgba({G}, 0.075);
    clip-path: polygon(0 0, calc(100% - 9px) 0, 100% 9px, 100% 100%, 0 100%);
}}
.wx-week .today, .wx-hours .now {{ background-image: linear-gradient(#F5DEB3, #F5DEB3); background-size: 100% 2px; background-repeat: no-repeat; }}

/* ===== 月曆：今天兩個角各一個三角 ===== */
.cal-day {{ border-radius: 0 !important; }}
.cal-day.today {{
    background-image: linear-gradient(135deg, #F5DEB3 6.5px, transparent 7px), linear-gradient(-45deg, #F5DEB3 6.5px, transparent 7px);
}}
.cal-nav {{ border-radius: 0 !important; clip-path: {SHAPE['hex']}; }}
.cal-list {{ clip-path: {cut('19px')}; }}

/* ===== 導覽列：目前頁面底線中間一個菱形 ===== */
.navbar {{ box-shadow: 0 1px 0 rgba({G}, 0.35); }}
.navbar::after {{
    content: "";
    position: absolute;
    left: 0;
    bottom: -7px;
    width: 220px;
    height: 7px;
    background: linear-gradient(90deg, rgba({G}, 0.75), rgba({G}, 0.1));
    clip-path: polygon(0 0, 100% 0, calc(100% - 7px) 100%, 0 100%);
    pointer-events: none;
}}
.nav-links a.active {{
    border-bottom-color: transparent;
    background:
        linear-gradient(135deg, transparent 50%, #F5DEB3 50%) calc(50% - 2px) calc(100% - 4px) / 4px 4px no-repeat border-box,
        linear-gradient(225deg, transparent 50%, #F5DEB3 50%) calc(50% + 2px) calc(100% - 4px) / 4px 4px no-repeat border-box,
        linear-gradient(45deg, transparent 50%, #F5DEB3 50%) calc(50% - 2px) 100% / 4px 4px no-repeat border-box,
        linear-gradient(-45deg, transparent 50%, #F5DEB3 50%) calc(50% + 2px) 100% / 4px 4px no-repeat border-box,
        linear-gradient(#F5DEB3, #F5DEB3) left calc(100% - 3.5px) / calc(50% - 8px) 1.5px no-repeat border-box,
        linear-gradient(#F5DEB3, #F5DEB3) right calc(100% - 3.5px) / calc(50% - 8px) 1.5px no-repeat border-box;
}}
.nav-links .nav-sub a.active {{ background: rgba({G}, 0.12); }}

/* ===== 電腦版桌面精靈 widget.html ===== */
#bar ~ .clock {{
    background:
        linear-gradient(135deg, rgba({G}, 0.07) 0 34%, transparent 34.5%),
        linear-gradient(-45deg, rgba({G}, 0.05) 0 22%, transparent 22.5%);
}}
#bar ~ .hol {{ border: none; border-radius: 0; background: rgba(241, 196, 15, 0.13); clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px); }}
#bar ~ .tabs {{ border: none; border-radius: 0; background: none; padding: 0; gap: 2px; }}
#bar ~ .tabs button {{ border-radius: 0; background: rgba({G}, 0.09); clip-path: polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%); }}
#bar ~ .tabs button.active {{ background: #F5DEB3; }}
#bar ~ .panel .btns button {{ border: none; border-radius: 0; padding: 8px 0; background-color: rgba({G}, 0.13); clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 10px 100%, 0 50%); }}
#bar ~ .panel .btns .pri {{ background-color: #F5DEB3; }}
#bar ~ .panel .wx-st div {{ border-radius: 0; clip-path: polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%); }}
#bar ~ .panel .days button {{ border-radius: 0; clip-path: {SHAPE['hex']}; }}
#bar ~ .panel .days button.today {{ box-shadow: none; background: #F5DEB3; color: #0D1B2A; }}

/* ===== 頁尾、輸入框、捲軸、反白 ===== */
footer {{ border-top: 1px solid rgba({G}, 0.3); }}
input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):focus, select:focus, textarea:focus {{
    outline: 1px solid #F5DEB3;
    outline-offset: 1px;
    box-shadow: 0 0 0 3px rgba({G}, 0.15);
}}
* {{ scrollbar-width: thin; scrollbar-color: rgba({G}, 0.4) transparent; }}
::-webkit-scrollbar {{ width: 8px; height: 8px; }}
::-webkit-scrollbar-thumb {{ background: rgba({G}, 0.4); }}
::-webkit-scrollbar-track {{ background: transparent; }}
::selection {{ background: #F5DEB3; color: #0D1B2A; }}
"""
open(sys.argv[1]+'/css/shape.css','w',encoding='utf-8').write(css); print(len(css))
