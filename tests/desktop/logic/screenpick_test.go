package main

import "testing"

func on(l []screenInfo) string {
	r := ""
	for _, s := range l {
		if s.On {
			r += s.ID
		}
	}
	return r
}
func TestScreens(t *testing.T) {
	mk := func() []screenInfo {
		return []screenInfo{{ID: "主", W: 2560, H: 1440, Primary: true}, {ID: "左", X: -1920, Y: 200, W: 1920, H: 1080}, {ID: "右", X: 2560, W: 1080, H: 1920}}
	}
	for want, exp := range map[string]string{"": "主", "左": "左", "右": "右", "拔掉了": "主"} {
		l := arrangeScreens(mk(), want, want)
		if on(l) != exp || l[0].ID != "左" || l[2].ID != "右" {
			t.Error(want, l)
		}
	}
	if on(arrangeScreens(nil, "x", "x")) != "" {
		t.Error()
	}
	if on(arrangeScreens([]screenInfo{{ID: "a"}, {ID: "b", X: 9}}, "", "")) != "a" {
		t.Error("沒有主螢幕")
	}
	m, i := splitMonitorID(`\\?\DISPLAY#DEL41A8#5&abc&0&UID256#{e6f07b5f}`)
	if m != "DEL41A8" || i != "5&abc&0&UID256" {
		t.Error(m, i)
	}
	for _, x := range []string{"", "MONITOR#a#b", `\\?\DISPLAY#a`} {
		if m, _ := splitMonitorID(x); m != "" {
			t.Error(x)
		}
	}
	b := make([]byte, 128)
	copy(b[72:], append([]byte{0, 0, 0, 0xFC, 0}, []byte("DELL U2720Q\n ")...))
	if edidName(b) != "DELL U2720Q" {
		t.Errorf("%q", edidName(b))
	}
	if edidName(nil) != "" || edidName(b[:80]) != "" {
		t.Error("壞 EDID")
	}
	l, p := rect{-1920, 200, 0, 1280}, rect{0, 0, 2560, 1440}
	for _, c := range []struct {
		r, w rect
		z, e bool
	}{{p, rect{-8, -8, 2568, 1400}, true, true}, {l, rect{-8, -8, 2568, 1400}, true, false}, {l, rect{-1928, 192, 8, 1248}, true, true}, {p, rect{-1928, 192, 8, 1248}, true, false}, {l, l, false, true}, {p, l, false, false}, {p, rect{100, 100, 900, 900}, false, false}, {l, rect{-1920, 0, 2560, 1440}, false, true}} {
		if covers(c.r, c.w, c.z) != c.e {
			t.Error(c)
		}
	}
}

func TestMany(t *testing.T) {
	mk := func(w string) []screenInfo {
		return arrangeScreens([]screenInfo{{ID: "M", W: 9, H: 9, Primary: true}, {ID: "L", X: -9, W: 9, H: 9}, {ID: "R", X: 9, W: 9, H: 9}}, w, w)
	}
	for w, e := range map[string]string{"*": "LMR", "L|R": "LR", "x|R": "R", "x|y": "M", "": "M"} {
		if g := on(mk(w)); g != e {
			t.Error(w, g)
		}
	}
	if !mk("*")[0].PicAll || mk("L")[0].PicAll {
		t.Error("All")
	}
	for _, c := range [][3]string{{"*", "L", "*"}, {"L", "", "L"}, {"bad", "L", "L"}, {"L|bad|L", "", "L"}, {"gone|L", "gone", "gone|L"}, {"", "R", "R"}} {
		if g := cleanChoice(c[0], c[1], mk("")); g != c[2] {
			t.Error(c, g)
		}
	}
	for _, c := range []struct{ w, me, mine, oth string }{{"*", "", "L", "MR"}, {"*", "M", "M", "LR"}, {"R", "M", "R", ""}, {"L|R", "M", "L", "R"}} {
		a, o := shareScreens(mk(c.w), c.me)
		g := ""
		for _, s := range o {
			g += s.ID
		}
		if a.ID != c.mine || g != c.oth {
			t.Error(c, a.ID, g)
		}
	}
	if a, o := shareScreens(nil, "x"); a.ID != "" || o != nil {
		t.Error()
	}
}

func TestSplit(t *testing.T) {
	f := func(p, k string) string {
		g := ""
		for _, s := range arrangeScreens([]screenInfo{{ID: "1", Primary: true}, {ID: "2", X: 9}}, p, k) {
			g += s.ID
			if s.Pic {
				g += "p"
			}
			if s.Tool {
				g += "t"
			}
			if s.On != (s.Pic || s.Tool) {
				t.Error("On")
			}
		}
		return g
	}
	for _, c := range [][3]string{{"", "", "1pt2"}, {"1", "2", "1p2t"}, {"2", "1", "1t2p"}, {"*", "2", "1p2pt"}, {"1", "*", "1pt2t"}, {"gone", "2", "1p2t"}} {
		if g := f(c[0], c[1]); g != c[2] {
			t.Error(c, g)
		}
	}
}
