package main

// 程式使用時間的紀錄檔（usage.json）：讀、寫、合併。這個檔不碰 Windows 功能，方便單獨測試

import (
	"encoding/json"
	"os"
	"time"
)

const usageKeep = 400 // 最多留幾天

type usageLog struct {
	Days  map[string]map[string]int `json:"days"`  // 日期 → 程式檔名（小寫）→ 秒數
	Names map[string]string         `json:"names"` // 程式檔名 → 顯示名稱
}

func newUsage() *usageLog {
	return &usageLog{Days: map[string]map[string]int{}, Names: map[string]string{}}
}

func (u *usageLog) add(day, exe, name string, sec int) {
	if u.Days[day] == nil {
		u.Days[day] = map[string]int{}
	}
	u.Days[day][exe] += sec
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
	if json.Unmarshal(b, u) != nil || u.Days == nil || u.Names == nil {
		_ = os.Rename(path, path+".bad")
		return newUsage(), nil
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
		for exe, sec := range apps {
			u.add(day, exe, add.Names[exe], sec)
		}
	}
	oldest := now.AddDate(0, 0, -usageKeep).Format(time.DateOnly)
	for day := range u.Days {
		if day < oldest {
			delete(u.Days, day)
		}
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
