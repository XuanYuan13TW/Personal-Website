package main

// 停班停課公告的解析，跟 .github/scripts/fetch-dayoff.mjs、手機版 DayOff.java 同一套規則，改了要三邊一起改

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type dofItem struct {
	County string `json:"county"`
	Day    string `json:"day"`   // 2026-12-29，公告沒寫哪一天是空的
	Until  string `json:"until"` // 沒寫哪一天時，留到這天
}

const (
	dofFail  = iota // 抓不到，或格式看不懂
	dofQuiet        // 明天全臺都沒有公告
	dofWait         // 別的縣市有，選的縣市還沒有，晚點再看
	dofHit          // 選的縣市明天有公告
)

var (
	dofMark = regexp.MustCompile(`(?s)<Placemark.*?</Placemark>`)
	dofName = regexp.MustCompile(`(?s)<name>(.*?)</name>`)
	dofTime = regexp.MustCompile(`(\d{4})/(\d{1,2})/(\d{1,2}) \d{1,2}:\d{2}`)
	dofRow  = regexp.MustCompile(`(?s)<tr>.*?</tr>`)
	dofCell = regexp.MustCompile(`(?s)<td.*?</td>`)
	dofBr   = regexp.MustCompile(`(?i)<br\s*/?>`)
	dofTag  = regexp.MustCompile(`<[^>]+>`)
	dofCut  = regexp.MustCompile(`\n|。|；`)
	dofDate = regexp.MustCompile(`(\d{1,2})[月/](\d{1,2})日?`)
)

func dofPlain(s string) string {
	s = dofTag.ReplaceAllString(dofBr.ReplaceAllString(s, "\n"), "")
	return strings.TrimSpace(strings.ReplaceAll(s, "&nbsp;", " "))
}

func dofCounty(s string) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > 3 {
		r = r[:3]
	}
	return strings.Replace(string(r), "台", "臺", 1)
}

func parseDofKML(kml string) ([]dofItem, error) {
	var items []dofItem
	rows := 0
	for _, p := range dofMark.FindAllString(kml, -1) {
		n, t := dofName.FindStringSubmatch(p), dofTime.FindStringSubmatch(p)
		if n == nil || t == nil {
			continue
		}
		name := dofPlain(n[1])
		y, _ := strconv.Atoi(t[1])
		mo, _ := strconv.Atoi(t[2])
		d, _ := strconv.Atoi(t[3])
		base := time.Date(y, time.Month(mo), d, 0, 0, 0, 0, time.UTC)
		for _, row := range dofRow.FindAllString(p, -1) {
			c := dofCell.FindAllString(row, -1)
			if len(c) < 2 || dofPlain(c[0]) == "更新時間" || dofPlain(c[1]) == "" {
				continue
			}
			rows++
			var stop []string
			for _, s := range dofCut.Split(dofPlain(c[1]), -1) {
				if strings.Contains(s, "停止") {
					stop = append(stop, s)
				}
			}
			if stop == nil && strings.Contains(name, "停止") { // 內文沒寫停止時看區塊名稱
				stop = []string{""}
			}
			for _, s := range stop {
				it := dofItem{County: dofCounty(name)}
				if m := dofDate.FindStringSubmatch(s); m != nil {
					a, _ := strconv.Atoi(m[1])
					b, _ := strconv.Atoi(m[2])
					day := time.Date(y, time.Month(a), b, 0, 0, 0, 0, time.UTC)
					if day.Before(base.AddDate(0, 0, -180)) { // 12 月底公告 1 月的
						day = day.AddDate(1, 0, 0)
					}
					it.Day = day.Format(time.DateOnly)
				} else if strings.Contains(s, "今天") || strings.Contains(s, "今日") {
					it.Day = base.Format(time.DateOnly)
				} else if strings.Contains(s, "明天") || strings.Contains(s, "明日") {
					it.Day = base.AddDate(0, 0, 1).Format(time.DateOnly)
				} else {
					it.Until = base.AddDate(0, 0, 1).Format(time.DateOnly)
				}
				items = append(items, it)
			}
		}
	}
	if rows < 22 {
		return nil, errors.New("縣市不齊")
	}
	return items, nil
}

func parseDofKMZ(b []byte) ([]dofItem, error) {
	z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		return nil, err
	}
	for _, f := range z.File {
		if !strings.HasSuffix(f.Name, ".kml") {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return nil, err
		}
		defer r.Close()
		s, err := io.ReadAll(io.LimitReader(r, 64<<20))
		if err != nil {
			return nil, err
		}
		return parseDofKML(string(s))
	}
	return nil, errors.New("沒有 kml")
}

// 網站上的 data/dayoff.json。fresh 是 30 分鐘內抓的
func parseDofJSON(b []byte, now time.Time) (items []dofItem, fresh bool, err error) {
	var j struct {
		Updated time.Time `json:"updated"`
		Items   []dofItem `json:"items"`
	}
	if err = json.Unmarshal(b, &j); err != nil {
		return nil, false, err
	}
	if now.Sub(j.Updated) > 6*time.Hour { // 太舊，不能當成沒公告
		return nil, false, errors.New("太舊")
	}
	return j.Items, now.Sub(j.Updated) < 30*time.Minute, nil
}

func dofResult(items []dofItem, county, tomorrow string) int {
	res := dofQuiet
	for _, it := range items {
		if it.Day != tomorrow && (it.Day != "" || it.Until < tomorrow) {
			continue
		}
		if it.County == county {
			return dofHit
		}
		res = dofWait
	}
	return res
}

// 臺灣時間晚上 9 點到 12 點之間、今天還沒看出結果，才要去看
func dofDue(now time.Time, done string) bool {
	return now.Hour() >= 21 && done != now.Format(time.DateOnly)
}
