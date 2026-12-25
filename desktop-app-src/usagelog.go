package main

// 程式使用時間的紀錄檔（usage.json）：讀、寫、合併。這個檔不碰 Windows 功能，方便單獨測試

import (
	"encoding/json"
	"os"
	"time"
)

const (
	usageKeep = 400 // 每天的明細留幾天，更早的併進那個月
	bootKeep  = 200 // 留最近幾次開機
)

type appSecs map[string]int // 程式檔名（小寫）→ 秒數

type bootUse struct {
	At   int64   `json:"at"`  // 登入 Windows 的時間
	End  int64   `json:"end"` // 最後一次記到的時間
	Apps appSecs `json:"apps"`
}

type usageLog struct {
	Days   map[string]appSecs `json:"days"`   // 日期 → 用量
	Months map[string]appSecs `json:"months"` // 已經沒有每天明細的月份 → 用量
	Boots  []bootUse          `json:"boots"`  // 由舊到新
	Names  map[string]string  `json:"names"`  // 程式檔名 → 顯示名稱
}

func newUsage() *usageLog {
	return &usageLog{Days: map[string]appSecs{}, Months: map[string]appSecs{}, Boots: []bootUse{}, Names: map[string]string{}}
}

func addSecs(m map[string]appSecs, key string, apps appSecs) {
	if m[key] == nil {
		m[key] = appSecs{}
	}
	for exe, sec := range apps {
		m[key][exe] += sec
	}
}

func (u *usageLog) addBoot(b bootUse) {
	for i := len(u.Boots) - 1; i >= 0; i-- {
		if o := &u.Boots[i]; o.At == b.At {
			o.End = max(o.End, b.End)
			for exe, sec := range b.Apps {
				o.Apps[exe] += sec
			}
			return
		}
	}
	apps := appSecs{}
	for exe, sec := range b.Apps {
		apps[exe] = sec
	}
	u.Boots = append(u.Boots, bootUse{b.At, b.End, apps})
}

// 記一筆：這次開機（boot）、現在（now）在用 exe，用了 sec 秒
func (u *usageLog) add(boot int64, now time.Time, exe, name string, sec int) {
	addSecs(u.Days, now.Format(time.DateOnly), appSecs{exe: sec})
	u.addBoot(bootUse{boot, now.Unix(), appSecs{exe: sec}})
	if name != "" {
		u.Names[exe] = name
	}
}

// 檔案不存在回傳空的紀錄。內容壞掉就改名留著，重新開始記。讀不到（例如剛好被佔用）才回傳錯誤
func loadUsage(path string) (*usageLog, error) {
	b, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return newUsage(), nil
	}
	if err != nil {
		return nil, err
	}
	u := newUsage()
	if json.Unmarshal(b, u) != nil || u.Days == nil || u.Months == nil || u.Names == nil {
		_ = os.Rename(path, path+".bad")
		return newUsage(), nil
	}
	for i := range u.Boots {
		if u.Boots[i].Apps == nil {
			u.Boots[i].Apps = appSecs{}
		}
	}
	return u, nil
}

// 把這段時間記到的加進檔案。先寫暫存檔再換上，寫到一半斷電也不會壞掉原本的
func mergeUsage(path string, add *usageLog, now time.Time) error {
	u, err := loadUsage(path)
	if err != nil {
		return err
	}
	for day, apps := range add.Days {
		addSecs(u.Days, day, apps)
	}
	for _, b := range add.Boots {
		u.addBoot(b)
	}
	for exe, name := range add.Names {
		u.Names[exe] = name
	}
	oldest := now.AddDate(0, 0, -usageKeep).Format(time.DateOnly)
	for day, apps := range u.Days {
		if day < oldest {
			addSecs(u.Months, day[:min(7, len(day))], apps)
			delete(u.Days, day)
		}
	}
	if n := len(u.Boots) - bootKeep; n > 0 {
		u.Boots = u.Boots[n:]
	}
	b, err := json.Marshal(u)
	if err != nil {
		return err
	}
	if err := os.WriteFile(path+".tmp", b, 0o644); err != nil {
		return err
	}
	return os.Rename(path+".tmp", path)
}
