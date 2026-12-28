package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"os"
	"testing"
	"time"
)

func dofMk(first string, name string) string {
	s := ""
	for i := 0; i < 22; i++ {
		n, st := fmt.Sprintf("測%02d <span>尚未宣布消息區域</span>", i), "尚未宣布消息"
		if i == 0 {
			n, st = name, first
		}
		s += "<Placemark><name>" + n + "</name><description><![CDATA[<table><tr><td width='1'>台北市</td><td><span>" + st + "<br></span></td></tr><tr>\n<td>更新時間</td>\n<td>2026/12/28 20:00:01</td></tr></table>]]></description></Placemark>"
	}
	return s
}

func TestDayOff(t *testing.T) {
	red := `臺北市 <span class="s">停止上班、停止上課區域</span>`
	for _, c := range []struct {
		st, name string
		tpe, yil int
	}{
		{"明天停止上班、停止上課。", red, dofHit, dofWait},
		{"今天停止上班、停止上課。<br>明天照常上班、照常上課。", red, dofQuiet, dofQuiet},
		{"今天停止上班、停止上課。<br>明天停止上班、停止上課。", red, dofHit, dofWait},
		{"12月29日停止上班", red, dofHit, dofWait},
		{"1/1停止上班", red, dofQuiet, dofQuiet},
		{"已宣布", red, dofHit, dofWait},
		{"尚未宣布消息", "台北市 <span>尚未宣布消息區域</span>", dofQuiet, dofQuiet},
		{"明天照常上班、照常上課。", "臺北市 <span>照常上班、照常上課區域</span>", dofQuiet, dofQuiet},
	} {
		items, err := parseDofKML(dofMk(c.st, c.name))
		if err != nil {
			t.Fatal(err)
		}
		if g := dofResult(items, "臺北市", "2026-12-29"); g != c.tpe {
			t.Error(c.st, "臺北市", g, items)
		}
		if g := dofResult(items, "宜蘭縣", "2026-12-29"); g != c.yil {
			t.Error(c.st, "宜蘭縣", g, items)
		}
	}
	if _, err := parseDofKML("<html>壞掉</html>"); err == nil {
		t.Error("壞檔要報錯")
	}
	var b bytes.Buffer
	z := zip.NewWriter(&b)
	w, _ := z.Create("workschoolclose.kml")
	w.Write([]byte(dofMk("明天停止上班", red)))
	z.Close()
	if it, err := parseDofKMZ(b.Bytes()); err != nil || len(it) != 1 {
		t.Error(it, err)
	}
	if raw, err := os.ReadFile("/tmp/kmz/f"); err == nil { // 有抓下真的檔案才測
		if it, err := parseDofKMZ(raw); err != nil || len(it) != 0 {
			t.Error("真的檔案", it, err)
		}
	}
	now := time.Date(2026, 12, 28, 13, 0, 0, 0, time.UTC)
	js := func(at string) []byte {
		return []byte(`{"updated":"` + at + `","items":[{"county":"臺北市","day":"","until":"2026-12-29"}]}`)
	}
	if it, fresh, err := parseDofJSON(js("2026-12-28T12:50:00.123Z"), now); err != nil || !fresh || dofResult(it, "臺北市", "2026-12-29") != dofHit {
		t.Error("json", it, fresh, err)
	}
	if _, fresh, err := parseDofJSON(js("2026-12-28T10:00:00Z"), now); err != nil || fresh {
		t.Error("三小時前的不算新")
	}
	if _, _, err := parseDofJSON(js("2026-12-28T01:00:00Z"), now); err == nil {
		t.Error("太舊要報錯")
	}
	at := func(h int) time.Time { return time.Date(2026, 12, 28, h, 0, 0, 0, time.UTC) }
	if dofDue(at(20), "") || !dofDue(at(21), "2026-12-27") || dofDue(at(22), "2026-12-28") || dofDue(at(0), "") {
		t.Error("時間")
	}
}
