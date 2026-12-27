package main

import (
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func run(t *testing.T, name string, at0 int64, change map[int64]int64, skip map[int64]int64, want string) {
	var s offState
	at := at0
	got := ""
	for now := int64(0); now < 90000; now++ {
		if v, ok := change[now]; ok {
			at = v
		}
		if v, ok := skip[now]; ok {
			now = v
		}
		a := s.step(at, now)
		if a != offWait {
			got += fmt.Sprintf("%s@%d ", []string{"", "提醒", "關機", "收回", "結束"}[a], now)
		}
		if a == offEnd {
			break
		}
	}
	if got != want {
		t.Errorf("%s\n 得 %s\n 要 %s", name, got, want)
	}
}
func TestOff(t *testing.T) {
	run(t, "一小時", 3600, nil, nil, "提醒@3300 關機@3540 結束@3631 ")
	run(t, "五分鐘", 300, nil, nil, "關機@240 提醒@241 結束@331 ")
	run(t, "一分鐘不用再提醒", 60, nil, nil, "關機@0 結束@91 ")
	run(t, "倒數到一半取消", 3600, map[int64]int64{100: 0}, nil, "結束@100 ")
	run(t, "最後一分鐘取消要收回", 3600, map[int64]int64{3560: 0}, nil, "提醒@3300 關機@3540 收回@3560 結束@3561 ")
	run(t, "最後一分鐘延長", 3600, map[int64]int64{3560: 7200}, nil, "提醒@3300 關機@3540 收回@3560 提醒@6900 關機@7140 結束@7231 ")
	run(t, "電腦睡過頭", 3600, nil, map[int64]int64{100: 9000}, "結束@9000 ")
	run(t, "睡到剩 3 分鐘才醒", 3600, nil, map[int64]int64{100: 3420}, "提醒@3420 關機@3540 結束@3631 ")
}
func TestLog(t *testing.T) {
	d := t.TempDir()
	p := filepath.Join(d, "usage.json")
	now := time.Date(2026, 12, 25, 23, 59, 0, 0, time.Local)
	get := func() *usageLog {
		u, e := loadUsage(p)
		if e != nil {
			t.Fatal(e)
		}
		return u
	}
	a := newUsage()
	a.add1(100, now, "game.exe", "好玩的遊戲", 60)
	a.add1(100, now, "x.exe", "", 5)
	if e := mergeUsage(p, a, now); e != nil {
		t.Fatal(e)
	}
	b := newUsage()
	b.add1(100, now, "game.exe", "", 30)
	b.add1(100, now.Add(2*time.Minute), "game.exe", "好玩的遊戲", 10)
	b.add1(200, now.Add(3*time.Minute), "y.exe", "", 20)
	mergeUsage(p, b, now)
	u := get()
	if u.Days["2026-12-25"]["game.exe"] != 90 || u.Days["2026-12-26"]["game.exe"] != 10 || u.Names["game.exe"] != "好玩的遊戲" {
		t.Fatal(u)
	}
	if len(u.Boots) != 2 || u.Boots[0].Apps["game.exe"] != 100 || u.Boots[0].Apps["x.exe"] != 5 || u.Boots[1].Apps["y.exe"] != 20 || u.Boots[0].End != now.Add(2*time.Minute).Unix() {
		t.Fatal(u.Boots)
	}
	// 太舊的每天明細併進月份，總數不變
	later := now.AddDate(0, 0, 401)
	mergeUsage(p, newUsage(), later)
	u = get()
	if u.Days["2026-12-25"] != nil || u.Months["2026-12"]["game.exe"] != 90 || u.Days["2026-12-26"]["game.exe"] != 10 {
		t.Fatal(u.Days, u.Months)
	}
	mergeUsage(p, newUsage(), later.AddDate(0, 0, 3))
	u = get()
	if len(u.Days) != 0 || u.Months["2026-12"]["game.exe"] != 100 || u.Months["2026-12"]["y.exe"] != 20 {
		t.Fatal(u.Days, u.Months)
	}
	// 4.7 的舊格式沒有 months、boots
	os.WriteFile(p, []byte(`{"days":{"2026-12-24":{"a.exe":7}},"names":{"a.exe":"甲"}}`), 0o644)
	mergeUsage(p, a, now)
	u = get()
	if u.Days["2026-12-24"]["a.exe"] != 7 || len(u.Boots) != 1 || u.Names["a.exe"] != "甲" {
		t.Fatal(u)
	}
	for _, s := range []string{"", "{", "null", "[]", `{"days":null}`, `{"days":{"a":3}}`, `{"days":{},"boots":[{"at":100}]}`} {
		os.WriteFile(p, []byte(s), 0o644)
		if e := mergeUsage(p, a, now); e != nil {
			t.Fatal(s, e)
		}
		u = get()
		if u.Days["2026-12-25"]["game.exe"] != 60 || u.Boots[0].Apps["game.exe"] != 60 {
			t.Fatal(s, u)
		}
	}
	os.Remove(p)
	os.Mkdir(p, 0o755)
	if mergeUsage(p, a, now) == nil {
		t.Fatal("讀不到要回傳錯誤")
	}
	big := newUsage()
	for i := 0; i < 400; i++ {
		for j := 0; j < 25; j++ {
			x := now.AddDate(0, 0, -i)
			big.add1(x.Unix(), x, fmt.Sprintf("program-%d.exe", j), "某某程式", 3600)
		}
	}
	q := filepath.Join(d, "b.json")
	mergeUsage(q, big, now)
	t0 := time.Now()
	mergeUsage(q, a, now)
	st, _ := os.Stat(q)
	u, _ = loadUsage(q)
	t.Log("用了一年多的檔案", st.Size()/1024, "KB，存一次", time.Since(t0), "開機紀錄", len(u.Boots))
	if len(u.Boots) != 200 {
		t.Fatal(len(u.Boots))
	}
}

func (u *usageLog) add1(boot int64, now time.Time, exe, name string, sec int) {
	u.add(boot, now, map[string]string{exe: name}, sec)
}
func TestTotal(t *testing.T) {
	p := filepath.Join(t.TempDir(), "u.json")
	now := time.Date(2026, 12, 25, 12, 0, 0, 0, time.Local)
	os.WriteFile(p, []byte(`{"days":{"2026-12-25":{"a.exe":60,"b.exe":40}},"months":{"2025-01":{"z.exe":9}},"boots":[{"at":7,"apps":{"a.exe":50}}],"names":{}}`), 0o644)
	a := newUsage()
	for i := 0; i < 3; i++ {
		a.add(7, now, map[string]string{"a.exe": "", "c.exe": "丙"}, 5)
	}
	a.add(7, now, nil, 5)
	mergeUsage(p, a, now)
	u, _ := loadUsage(p)
	d := u.Days["2026-12-25"]
	if d["a.exe"] != 75 || d["c.exe"] != 15 || d["*"] != 120 || u.Boots[0].Apps["*"] != 70 || u.Boots[0].Apps["a.exe"] != 65 {
		t.Fatal(u)
	}
	mergeUsage(p, newUsage(), now.AddDate(0, 0, 401))
	u, _ = loadUsage(p)
	if u.Months["2026-12"].total() != 120 || u.Months["2025-01"].total() != 9 {
		t.Fatal(u.Months)
	}
}
