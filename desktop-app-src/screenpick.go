// 螢幕清單的整理與挑選，不碰系統呼叫。
package main

import (
	"sort"
	"strings"
)

type screenInfo struct {
	ID      string `json:"id"`   // 螢幕本身的代號，換接頭或重開機都一樣
	Name    string `json:"name"` // 型號，例如 DELL U2720Q，讀不到就空白
	X       int32  `json:"x"`
	Y       int32  `json:"y"`
	W       int32  `json:"w"`
	H       int32  `json:"h"`
	Primary bool   `json:"primary"`
	Pic     bool   `json:"pic"`     // 這個螢幕要放桌布
	Tool    bool   `json:"tool"`    // 這個螢幕要放工具
	PicAll  bool   `json:"picAll"`  // 桌布選的是「全部螢幕」
	ToolAll bool   `json:"toolAll"` // 工具選的是「全部螢幕」
	On      bool   `json:"on"`      // 桌布或工具有一個要放，就要開視窗
	Path    string `json:"-"`       // 系統用的完整名稱，查這個螢幕原本的桌布用
}

func (s screenInfo) rect() rect { return rect{s.X, s.Y, s.X + s.W, s.Y + s.H} }

// 選了哪些螢幕：* 是全部，不然是用 | 隔開的代號
const allScreens = "*"

// 由左到右、由上到下排，並標出桌布和工具各放哪些。選過的都沒接著時用主螢幕
func arrangeScreens(l []screenInfo, pic, tool string) []screenInfo {
	sort.SliceStable(l, func(i, j int) bool {
		if l[i].X != l[j].X {
			return l[i].X < l[j].X
		}
		return l[i].Y < l[j].Y
	})
	p, t := pickScreens(l, pic), pickScreens(l, tool)
	for i := range l {
		l[i].Pic, l[i].Tool = p[i], t[i]
		l[i].PicAll, l[i].ToolAll = pic == allScreens, tool == allScreens
		l[i].On = p[i] || t[i]
	}
	return l
}

func pickScreens(l []screenInfo, want string) []bool {
	on, any, main := make([]bool, len(l)), false, 0
	for i, s := range l {
		on[i] = want == allScreens || inList(want, s.ID)
		any = any || on[i]
		if s.Primary {
			main = i
		}
	}
	if !any && len(l) > 0 {
		on[main] = true
	}
	return on
}

func inList(list, id string) bool {
	return id != "" && strings.Contains("|"+list+"|", "|"+id+"|")
}

// 網頁送來的選擇只留認得的：現在接著的，或以前選過、暫時拔掉的。一個都不剩就維持原樣
func cleanChoice(want, saved string, l []screenInfo) string {
	if want == allScreens {
		return want
	}
	keep := []string{}
	for _, id := range strings.Split(want, "|") {
		ok := inList(saved, id)
		for _, s := range l {
			ok = ok || s.ID == id
		}
		if ok && !inList(strings.Join(keep, "|"), id) {
			keep = append(keep, id)
		}
	}
	if len(keep) == 0 {
		return saved
	}
	return strings.Join(keep, "|")
}

func findScreen(l []screenInfo, id string) (screenInfo, bool) {
	for _, s := range l {
		if s.ID == id {
			return s, true
		}
	}
	return screenInfo{}, false
}

// 桌布主程序負責一個螢幕，其他的各開一個程序。me 是主程序目前的螢幕，還要放桌布就留著，不然換到第一個要放的
func shareScreens(l []screenInfo, me string) (mine screenInfo, others []screenInfo) {
	if s, ok := findScreen(l, me); ok && s.On {
		mine = s
	}
	for _, s := range l {
		if !s.On || s.ID == mine.ID {
			continue
		}
		if mine.ID == "" {
			mine = s
		} else {
			others = append(others, s)
		}
	}
	return
}

// \\?\DISPLAY#DEL41A8#5&abc&0&UID256#{…} 取出 DEL41A8 和 5&abc&0&UID256
func splitMonitorID(id string) (model, instance string) {
	p := strings.Split(id, "#")
	if len(p) < 3 || !strings.HasSuffix(strings.ToUpper(p[0]), "DISPLAY") {
		return "", ""
	}
	return p[1], p[2]
}

// 螢幕回報的資料（EDID）裡找型號名稱
func edidName(b []byte) string {
	for at := 54; at+18 <= len(b) && at <= 108; at += 18 {
		if b[at] == 0 && b[at+1] == 0 && b[at+2] == 0 && b[at+3] == 0xFC {
			s, _, _ := strings.Cut(string(b[at+5:at+18]), "\n")
			s = strings.Map(func(r rune) rune {
				if r < 32 || r > 126 {
					return -1
				}
				return r
			}, s)
			return strings.TrimSpace(s)
		}
	}
	return ""
}

// 視窗 win 有沒有把螢幕 r 整個蓋住。最大化的視窗四周會多出 8 像素，會壓到隔壁螢幕，所以看中心點落在哪個螢幕
func covers(r, win rect, zoomed bool) bool {
	if zoomed {
		mx, my := (win.Left+win.Right)/2, (win.Top+win.Bottom)/2
		return mx >= r.Left && mx < r.Right && my >= r.Top && my < r.Bottom
	}
	return win.Left <= r.Left && win.Top <= r.Top && win.Right >= r.Right && win.Bottom >= r.Bottom
}
