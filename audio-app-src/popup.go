// 右下角圖示按右鍵跳出的小視窗：左邊是選單，右邊是混音。
// 不用 Windows 內建的選單，因為內建選單開著時，旁邊的音量條拉不動。
package main

import (
	"math"
	"slices"
	"strconv"
	"strings"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	popupClass = "ZhaiZhaiZai13AudioPopup"

	// 尺寸都是縮放 100% 時的像素
	menuW, itemH, sepH, padY     = 224, 27, 9, 8
	mixW, mixTitleH, rowH        = 380, 36, 42
	barX, barW, valX, muteX, rmW = 134, 132, 270, 310, 58

	colBack  = 0x16100a // 顏色是 BGR
	colLeft  = 0x22160b
	colGold  = 0xb3def5
	colText  = 0xffffff
	colDim   = 0x9a8f86
	colHover = 0x44301a
	colLine  = 0x4a4238
	colGreen = 0xa1e07e
	colTrack = 0x4a3a2a
	colFocus = 0xffd08f
)

var (
	gdi32          = windows.NewLazySystemDLL("gdi32.dll")
	procBeginPaint = user32.NewProc("BeginPaint")
	procEndPaint   = user32.NewProc("EndPaint")
	procFillRect   = user32.NewProc("FillRect")
	procDrawText   = user32.NewProc("DrawTextW")
	procInvalidate = user32.NewProc("InvalidateRect")
	procSetTimer   = user32.NewProc("SetTimer")
	procDestroyWin = user32.NewProc("DestroyWindow")
	procSetWinPos  = user32.NewProc("SetWindowPos")
	procCapture    = user32.NewProc("SetCapture")
	procUncapture  = user32.NewProc("ReleaseCapture")
	procMonitorAt  = user32.NewProc("MonitorFromPoint")
	procMonitor    = user32.NewProc("GetMonitorInfoW")
	procLoadCursor = user32.NewProc("LoadCursorW")
	procTrackMouse = user32.NewProc("TrackMouseEvent")
	procMonitorDpi = windows.NewLazySystemDLL("shcore.dll").NewProc("GetDpiForMonitor")
	procBrush      = gdi32.NewProc("CreateSolidBrush")
	procFont       = gdi32.NewProc("CreateFontW")
	procSelect     = gdi32.NewProc("SelectObject")
	procDelete     = gdi32.NewProc("DeleteObject")
	procMemDC      = gdi32.NewProc("CreateCompatibleDC")
	procMemBmp     = gdi32.NewProc("CreateCompatibleBitmap")
	procDeleteDC   = gdi32.NewProc("DeleteDC")
	procBitBlt     = gdi32.NewProc("BitBlt")
	procTextColor  = gdi32.NewProc("SetTextColor")
	procBkMode     = gdi32.NewProc("SetBkMode")
)

type rect struct{ l, t, r, b int32 }

func (r rect) has(x, y int32) bool { return x >= r.l && x < r.r && y >= r.t && y < r.b }

type menuItem struct {
	id      uintptr // 0 是分隔線
	text    string
	on, off bool // 打勾、灰色
	box     rect
}

type mixLine struct {
	mixApp
	touch               time.Time // 剛拉過，先不要被舊數值蓋掉
	box, bar, thumb, mu rect
}

// 全部在畫面的執行緒上用
type popup struct {
	t      *tray
	hwnd   uintptr
	scale  float64
	items  []menuItem
	rows   []*mixLine
	ok     bool // 有喇叭
	loaded bool
	w, h   int32
	scroll int // 右邊從第幾列開始
	shown  int // 右邊放得下幾列
	hover  int // 滑鼠或鍵盤停在哪：0 起是選單，1000 起是混音
	drag   *mixLine
	dirty  *mixLine // 還沒送出去的音量
	x, y   int32    // 按右鍵的位置
	work   rect
	read   func() mixer
	set    func(exe string, vol float64, mute bool)
	proc   uintptr
}

func newPopup(t *tray) *popup {
	p := &popup{t: t, read: readMixer, set: setMixer}
	p.proc = windows.NewCallback(p.message)
	hinst, _, _ := procGetModule.Call(0)
	cur, _, _ := procLoadCursor.Call(0, 32512)
	wc := wndClassEx{style: 0x20000, proc: p.proc, instance: hinst, cursor: cur, class: utf16(popupClass)} // 有陰影
	wc.size = uint32(unsafe.Sizeof(wc))
	_, _, _ = procRegisterClass.Call(uintptr(unsafe.Pointer(&wc)))
	return p
}

func (p *popup) px(v int) int32 { return int32(math.Round(float64(v) * p.scale)) }

// 在滑鼠的位置打開
func (p *popup) show() {
	var pt struct{ x, y int32 }
	_, _, _ = procCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	p.showAt(pt.x, pt.y)
}

func (p *popup) showAt(x, y int32) {
	p.close()
	p.x, p.y, p.scale = x, y, 1
	mon, _, _ := procMonitorAt.Call(uintptr(uint32(x))|uintptr(uint32(y))<<32, 2)
	mi := struct {
		size       uint32
		full, work rect
		flags      uint32
	}{}
	mi.size = uint32(unsafe.Sizeof(mi))
	_, _, _ = procMonitor.Call(mon, uintptr(unsafe.Pointer(&mi)))
	p.work = mi.work
	var dx, dy uint32
	if procMonitorDpi.Find() == nil {
		_, _, _ = procMonitorDpi.Call(mon, 0, uintptr(unsafe.Pointer(&dx)), uintptr(unsafe.Pointer(&dy)))
	}
	if dx > 0 {
		p.scale = float64(dx) / 96
	}
	p.rows, p.scroll, p.hover, p.drag, p.dirty, p.loaded = nil, 0, -1, nil, nil, false
	p.fillMenu()
	p.refresh()
	hinst, _, _ := procGetModule.Call(0)
	name := uintptr(unsafe.Pointer(utf16(popupClass)))
	left, top := p.place()
	p.hwnd, _, _ = procCreateWindow.Call(0x88, name, uintptr(unsafe.Pointer(utf16(appTitle))), 0x80000000, // 最上層、不進工作列
		uintptr(left), uintptr(top), uintptr(p.w), uintptr(p.h), 0, 0, hinst, 0)
	if p.hwnd == 0 {
		return
	}
	_, _, _ = procShowWindow.Call(p.hwnd, 5)
	_, _, _ = procForeground.Call(p.hwnd) // 點別的地方才會收起來
	_, _, _ = procSetTimer.Call(p.hwnd, 1, 300, 0)
	_, _, _ = procSetTimer.Call(p.hwnd, 2, 40, 0)
}

func (p *popup) close() {
	if h := p.hwnd; h != 0 {
		p.flush()
		p.hwnd = 0
		_, _, _ = procDestroyWin.Call(h)
	}
}

func (p *popup) redraw() {
	if p.hwnd != 0 {
		_, _, _ = procInvalidate.Call(p.hwnd, 0, 0)
	}
}

func (p *popup) fillMenu() {
	t := p.t
	p.items = append(p.items[:0], menuItem{id: trayOpen, text: "打開十三震天響"})
	sep := func() { p.items = append(p.items, menuItem{}) }
	for i, it := range t.quick.Items {
		if i == 0 || strings.HasPrefix(it.Key, "s") && !strings.HasPrefix(t.quick.Items[i-1].Key, "s") {
			sep()
		}
		m := menuItem{id: uintptr(trayPick + i), text: it.Name, on: it.Cfg != "" && it.Key == t.quick.Now}
		if it.Cfg == "" {
			m.text, m.off = it.Name+"（空的）", true
		}
		p.items = append(p.items, m)
	}
	sep()
	if t.sharing {
		p.items = append(p.items, menuItem{id: trayStop, text: "停止把電腦聲音放進麥克風"})
	}
	p.items = append(p.items, menuItem{id: trayAuto, text: "開機時自動啟動", on: autoStart()})
	sep()
	p.items = append(p.items, menuItem{id: trayExit, text: "結束"})
	p.layout()
}

// 讀一次現在的音量，剛拉過的留著
func (p *popup) refresh() {
	m := p.read()
	p.ok, p.loaded = m.OK, true
	var now []mixApp
	if m.OK {
		all := m.Master
		all.Exe, all.Name = "", "整台電腦"
		for _, a := range m.Apps {
			if !a.Mute {
				all.Peak = max(all.Peak, a.Peak)
			}
		}
		now = append(append(now, all), m.Apps...)
	}
	rows := make([]*mixLine, 0, len(now))
	for _, a := range now {
		i := slices.IndexFunc(p.rows, func(r *mixLine) bool { return strings.EqualFold(r.Exe, a.Exe) })
		if i < 0 {
			rows = append(rows, &mixLine{mixApp: a})
			continue
		}
		r := p.rows[i]
		if r == p.drag || r == p.dirty || time.Since(r.touch) < 900*time.Millisecond {
			a.Vol, a.Mute = r.Vol, r.Mute
		}
		r.mixApp = a
		rows = append(rows, r)
	}
	if p.drag != nil && !slices.Contains(rows, p.drag) { // 拉到一半程式關掉了
		p.drag = nil
		_, _, _ = procUncapture.Call()
	}
	p.rows = rows
	p.layout()
}

func (p *popup) layout() {
	y := p.px(padY)
	for i := range p.items {
		h := p.px(itemH)
		if p.items[i].id == 0 {
			h = p.px(sepH)
		}
		p.items[i].box = rect{p.px(1), y, p.px(menuW), y + h}
		y += h
	}
	left := y + p.px(padY)
	limit := p.work.b - p.work.t
	if limit <= 0 {
		limit = 1 << 20
	}
	top := p.px(mixTitleH)
	fit := max(1, int((limit-top-p.px(padY))/p.px(rowH)))
	p.shown = min(len(p.rows), fit)
	p.scroll = max(0, min(p.scroll, len(p.rows)-p.shown))
	w, h := p.px(menuW+mixW), min(limit, max(left, top+int32(max(p.shown, 1))*p.px(rowH)+p.px(padY)))
	for i, r := range p.rows {
		r.box, r.bar, r.thumb, r.mu = rect{}, rect{}, rect{}, rect{}
		if i < p.scroll || i >= p.scroll+p.shown {
			continue
		}
		x, y := p.px(menuW), top+int32(i-p.scroll)*p.px(rowH)
		r.box = rect{x, y, w - p.px(1), y + p.px(rowH)}
		mid := y + p.px(rowH)/2 - p.px(3)
		r.bar = rect{x + p.px(barX), mid - p.px(3), x + p.px(barX+barW), mid + p.px(3)}
		at := r.bar.l + int32(float64(r.bar.r-r.bar.l)*r.Vol)
		r.thumb = rect{at - p.px(5), mid - p.px(9), at + p.px(5), mid + p.px(9)}
		r.mu = rect{x + p.px(muteX), y + p.px(8), x + p.px(muteX+rmW), y + p.px(rowH-10)}
	}
	if (w != p.w || h != p.h) && p.hwnd != 0 {
		p.w, p.h = w, h
		x, y := p.place()
		_, _, _ = procSetWinPos.Call(p.hwnd, 0, uintptr(x), uintptr(y), uintptr(w), uintptr(h), 0x14)
	}
	p.w, p.h = w, h
	p.redraw()
}

// 往上打開，超出螢幕就往內移
func (p *popup) place() (int32, int32) {
	x, y := p.x, p.y-p.h
	if y < p.work.t {
		y = p.y
	}
	x = max(p.work.l, min(x, p.work.r-p.w))
	y = max(p.work.t, min(y, p.work.b-p.h))
	return x, y
}

func (p *popup) change(r *mixLine, vol float64) {
	r.Vol = max(0, min(1, math.Round(vol*100)/100))
	if r.Vol > 0 {
		r.Mute = false
	}
	if p.dirty != nil && p.dirty != r {
		p.flush()
	}
	r.touch, p.dirty = time.Now(), r
	p.layout()
}

func (p *popup) mute(r *mixLine) {
	p.flush()
	r.Mute, r.touch = !r.Mute, time.Now()
	p.set(r.Exe, r.Vol, r.Mute)
	p.redraw()
}

func (p *popup) flush() {
	if r := p.dirty; r != nil {
		p.dirty = nil
		p.set(r.Exe, r.Vol, r.Mute)
	}
}

// 選推薦和開機啟動時留著，方便一個一個比較
func (p *popup) choose(i int) {
	it := p.items[i]
	if it.id == 0 || it.off {
		return
	}
	keep := it.id == trayAuto || it.id >= trayPick
	if !keep {
		p.close()
	}
	p.t.do(it.id, it.on)
	if keep && p.hwnd != 0 {
		p.fillMenu()
	}
}

func (p *popup) hit(x, y int32) int {
	for i, it := range p.items {
		if it.id != 0 && !it.off && it.box.has(x, y) {
			return i
		}
	}
	for i, r := range p.rows {
		if r.box.has(x, y) {
			return 1000 + i
		}
	}
	return -1
}

func (p *popup) slide(x int32) {
	if r := p.drag; r != nil {
		p.change(r, float64(x-r.bar.l)/float64(r.bar.r-r.bar.l))
	}
}

func (p *popup) key(k uintptr) {
	row := func() *mixLine {
		if i := p.hover - 1000; i >= 0 && i < len(p.rows) {
			return p.rows[i]
		}
		return nil
	}()
	switch k {
	case 0x1B: // Esc
		p.close()
		return
	case 0x0D, 0x20: // Enter、空白鍵
		if row != nil {
			p.mute(row)
		} else if p.hover >= 0 && p.hover < len(p.items) {
			p.choose(p.hover)
		}
	case 0x25, 0x27: // 左右：調音量，在選單上按右會跳到混音
		if row != nil {
			d := .05
			if k == 0x25 {
				d = -d
			}
			p.change(row, row.Vol+d)
		} else if k == 0x27 && len(p.rows) > 0 {
			p.hover = 1000 + p.scroll
		}
	case 0x09: // Tab：在選單和混音之間換
		if row == nil && len(p.rows) > 0 {
			p.hover = 1000 + p.scroll
		} else {
			p.hover = 0
		}
	case 0x26, 0x28:
		d := 1
		if k == 0x26 {
			d = -1
		}
		if row != nil {
			i := max(0, min(len(p.rows)-1, p.hover-1000+d))
			p.hover = 1000 + i
			if i < p.scroll {
				p.scroll = i
			} else if i >= p.scroll+p.shown {
				p.scroll = i - p.shown + 1
			}
			p.layout()
			break
		}
		n := len(p.items)
		if p.hover < 0 && d < 0 {
			p.hover = n
		}
		for i := p.hover + d; ; i += d {
			i = (i + n) % n
			if p.items[i].id != 0 && !p.items[i].off {
				p.hover = i
				break
			}
		}
	}
	p.redraw()
}

func (p *popup) message(h, msg, wp, lp uintptr) uintptr {
	if h == p.hwnd && h != 0 {
		x, y := int32(int16(lp)), int32(int16(lp>>16))
		switch msg {
		case 0x0F: // WM_PAINT
			p.paint()
			return 0
		case 0x14: // WM_ERASEBKGND
			return 1
		case 0x06: // WM_ACTIVATE：點了別的地方
			if wp&0xFFFF == 0 {
				p.close()
				return 0
			}
		case 0x87: // WM_GETDLGCODE：按鍵全部自己處理
			return 7
		case 0x100: // WM_KEYDOWN
			p.key(wp)
			return 0
		case 0x113: // WM_TIMER
			if wp == 2 {
				p.flush()
			} else {
				p.refresh()
			}
			return 0
		case 0x200: // WM_MOUSEMOVE
			if p.drag != nil {
				p.slide(x)
			} else if n := p.hit(x, y); n != p.hover {
				p.hover = n
				p.redraw()
			}
			ev := struct {
				size, flags uint32
				hwnd        uintptr
				hover       uint32
			}{flags: 2, hwnd: h}
			ev.size = uint32(unsafe.Sizeof(ev))
			_, _, _ = procTrackMouse.Call(uintptr(unsafe.Pointer(&ev)))
			return 0
		case 0x2A3: // WM_MOUSELEAVE
			if p.drag == nil && p.hover >= 0 {
				p.hover = -1
				p.redraw()
			}
			return 0
		case 0x201, 0x203: // 按下、連點
			if n := p.hit(x, y) - 1000; n >= 0 {
				r := p.rows[n]
				grab := rect{r.bar.l - p.px(8), r.box.t, r.bar.r + p.px(8), r.box.b}
				if r.mu.has(x, y) {
					p.mute(r)
				} else if grab.has(x, y) {
					p.drag = r
					_, _, _ = procCapture.Call(h)
					p.slide(x)
				}
			}
			return 0
		case wmLButtonUp, wmRButtonUp:
			if p.drag != nil {
				p.flush()
				p.drag = nil
				_, _, _ = procUncapture.Call()
			} else if n := p.hit(x, y); n >= 0 && n < len(p.items) {
				p.choose(n)
			}
			return 0
		case 0x215: // WM_CAPTURECHANGED
			if p.drag != nil {
				p.flush()
				p.drag = nil
			}
			return 0
		case 0x20A: // WM_MOUSEWHEEL：程式太多時上下捲
			if p.drag == nil {
				if int16(wp>>16) > 0 {
					p.scroll--
				} else {
					p.scroll++
				}
				p.layout()
			}
			return 0
		}
	}
	r, _, _ := procDefWindow.Call(h, msg, wp, lp)
	return r
}

func (p *popup) paint() {
	var ps [72]byte // PAINTSTRUCT
	dst, _, _ := procBeginPaint.Call(p.hwnd, uintptr(unsafe.Pointer(&ps)))
	defer procEndPaint.Call(p.hwnd, uintptr(unsafe.Pointer(&ps)))
	dc, _, _ := procMemDC.Call(dst)
	bmp, _, _ := procMemBmp.Call(dst, uintptr(p.w), uintptr(p.h))
	oldBmp, _, _ := procSelect.Call(dc, bmp)
	font := func(size, weight int) uintptr {
		f, _, _ := procFont.Call(uintptr(-p.px(size)), 0, 0, 0, uintptr(weight), 0, 0, 0, 1, 0, 0, 5, 0, uintptr(unsafe.Pointer(utf16("Microsoft JhengHei UI"))))
		return f
	}
	normal, bold := font(14, 400), font(14, 700)
	oldFont, _, _ := procSelect.Call(dc, normal)
	_, _, _ = procBkMode.Call(dc, 1)
	defer func() {
		_, _, _ = procBitBlt.Call(dst, 0, 0, uintptr(p.w), uintptr(p.h), dc, 0, 0, 0xCC0020)
		_, _, _ = procSelect.Call(dc, oldFont)
		_, _, _ = procSelect.Call(dc, oldBmp)
		for _, o := range []uintptr{normal, bold, bmp} {
			_, _, _ = procDelete.Call(o)
		}
		_, _, _ = procDeleteDC.Call(dc)
	}()
	fill := func(r rect, c uintptr) {
		b, _, _ := procBrush.Call(c)
		_, _, _ = procFillRect.Call(dc, uintptr(unsafe.Pointer(&r)), b)
		_, _, _ = procDelete.Call(b)
	}
	// align：0 靠左、1 置中、2 靠右
	text := func(s string, r rect, c uintptr, f uintptr, align uintptr) {
		_, _, _ = procSelect.Call(dc, f)
		_, _, _ = procTextColor.Call(dc, c)
		u := windows.StringToUTF16(s)
		_, _, _ = procDrawText.Call(dc, uintptr(unsafe.Pointer(&u[0])), ^uintptr(0), uintptr(unsafe.Pointer(&r)), align|0x4|0x20|0x800|0x8000)
	}
	one := max(1, p.px(1))

	fill(rect{0, 0, p.w, p.h}, colLine)
	fill(rect{one, one, p.px(menuW), p.h - one}, colLeft)
	fill(rect{p.px(menuW) + one, one, p.w - one, p.h - one}, colBack)
	for i, it := range p.items {
		if it.id == 0 {
			mid := (it.box.t + it.box.b) / 2
			fill(rect{it.box.l + p.px(12), mid, it.box.r - p.px(12), mid + one}, colLine)
			continue
		}
		if i == p.hover {
			fill(it.box, colHover)
		}
		c, f := uintptr(colText), normal
		if it.off {
			c = colDim
		}
		if it.on {
			m := (it.box.t + it.box.b) / 2
			fill(rect{it.box.l + p.px(14), m - p.px(4), it.box.l + p.px(22), m + p.px(4)}, colGold)
			c, f = colGold, bold
		}
		text(it.text, rect{it.box.l + p.px(34), it.box.t, it.box.r - p.px(8), it.box.b}, c, f, 0)
	}

	x := p.px(menuW)
	text("混音", rect{x + p.px(14), p.px(4), x + p.px(120), p.px(mixTitleH)}, colGold, bold, 0)
	if p.shown < len(p.rows) {
		text("滾輪看更多 "+strconv.Itoa(p.scroll+p.shown)+"/"+strconv.Itoa(len(p.rows)), rect{x + p.px(120), p.px(4), p.w - p.px(12), p.px(mixTitleH)}, colDim, normal, 2)
	}
	if note := map[bool]string{true: "現在沒有程式在播聲音。", false: "找不到喇叭或耳機。"}[p.ok]; p.loaded && len(p.rows) < 2 {
		y := p.px(mixTitleH) + int32(len(p.rows))*p.px(rowH)
		text(note, rect{x + p.px(14), y, p.w - p.px(8), y + p.px(rowH)}, colDim, normal, 0)
	}
	for i, r := range p.rows {
		if r.box.b == 0 {
			continue
		}
		on := p.hover == 1000+i || r == p.drag
		if on {
			fill(rect{r.box.l + one, r.box.t, r.box.r, r.box.b}, colHover)
		}
		c, f, k := uintptr(colText), normal, uintptr(colGold)
		if r.Exe == "" {
			c, f = colGold, bold
		}
		if r.Mute {
			c, k = colDim, colDim
		}
		text(r.Name, rect{x + p.px(14), r.box.t, r.bar.l - p.px(10), r.box.b - p.px(6)}, c, f, 0)
		fill(r.bar, colTrack)
		fill(rect{r.bar.l, r.bar.t, (r.thumb.l + r.thumb.r) / 2, r.bar.b}, k)
		if r.Peak > 0 && !r.Mute { // 現在多大聲
			v := max(0, min(1, 1+.36*math.Log10(r.Peak)))
			fill(rect{r.bar.l, r.bar.b + p.px(8), r.bar.l + int32(float64(r.bar.r-r.bar.l)*v), r.bar.b + p.px(11)}, colGreen)
		}
		fill(r.thumb, k)
		text(strconv.Itoa(int(math.Round(r.Vol*100))), rect{x + p.px(valX), r.box.t, x + p.px(valX+34), r.box.b - p.px(6)}, c, bold, 2)
		label, bc := "靜音", uintptr(colLine)
		if r.Mute {
			label, bc = "已靜音", colFocus
		}
		fill(r.mu, bc)
		fill(rect{r.mu.l + one, r.mu.t + one, r.mu.r - one, r.mu.b - one}, colBack)
		text(label, r.mu, c, normal, 1)
	}
}
