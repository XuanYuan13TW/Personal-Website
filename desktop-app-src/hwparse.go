package main

// 電腦監控：把系統給的原始資料換算成數字和型號。這個檔不碰 Windows，在 Linux 就能測

import (
	"encoding/binary"
	"math"
	"sort"
	"strconv"
	"strings"
)

type memModule struct {
	Maker string `json:"maker"`
	Part  string `json:"part"`
	Slot  string `json:"slot"`
	Type  string `json:"type"`
	MB    int    `json:"mb"`
	Speed int    `json:"speed"` // MT/s
}

var memTypes = map[byte]string{0x18: "DDR3", 0x1A: "DDR4", 0x1B: "LPDDR", 0x1C: "LPDDR2", 0x1D: "LPDDR3", 0x1E: "LPDDR4", 0x22: "DDR5", 0x23: "LPDDR5"}

// 主機板回報的硬體清單（SMBIOS）裡，每一條記憶體是一筆第 17 類
func parseMemory(t []byte) []memModule {
	out := []memModule{}
	for len(t) >= 4 {
		kind, n := t[0], int(t[1])
		if n < 4 || n > len(t) {
			break
		}
		rec, rest := t[:n], t[n:]
		// 紀錄後面接著文字，每段以 0 結尾，連續兩個 0 是整筆的結尾
		end := strings.Index(string(rest), "\x00\x00")
		if end < 0 {
			break
		}
		texts := strings.Split(string(rest[:end]), "\x00")
		t = rest[end+2:]
		if kind == 127 {
			break
		}
		if kind != 17 || n < 0x15 {
			continue
		}
		text := func(at int) string {
			if at >= n || rec[at] == 0 || int(rec[at]) > len(texts) {
				return ""
			}
			return cleanName(texts[rec[at]-1])
		}
		word := func(at int) int {
			if at+2 > n {
				return 0
			}
			return int(binary.LittleEndian.Uint16(rec[at:]))
		}
		mb := word(0x0C)
		switch {
		case mb == 0 || mb == 0xFFFF: // 空的插槽
			continue
		case mb == 0x7FFF && n >= 0x20:
			mb = int(binary.LittleEndian.Uint32(rec[0x1C:]) & 0x7FFFFFFF)
		case mb&0x8000 != 0: // 單位是 KB
			mb = (mb & 0x7FFF) / 1024
		}
		speed := word(0x20)
		if speed == 0 || speed == 0xFFFF {
			speed = word(0x15)
		}
		if speed == 0xFFFF {
			speed = 0
		}
		out = append(out, memModule{Maker: text(0x17), Part: text(0x1A), Slot: text(0x10), Type: memTypes[rec[0x12]], MB: mb, Speed: speed})
	}
	return out
}

// 去掉多餘空白，以及廠商沒填時的假名稱
func cleanName(s string) string {
	s = strings.Join(strings.Fields(strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return ' '
		}
		return r
	}, s)), " ")
	switch strings.ToLower(s) {
	case "unknown", "undefined", "not specified", "to be filled by o.e.m.", "o.e.m.", "oem", "default string", "system manufacturer", "system product name", "system version", "x.x", "none", "n/a", "0000":
		return ""
	}
	return s
}

// 磁碟的廠牌常是介面名稱或已經寫在型號裡
func diskName(vendor, product string) string {
	vendor, product = cleanName(vendor), cleanName(product)
	switch strings.ToUpper(vendor) {
	case "", "NVME", "ATA", "(STANDARD DISK DRIVES)":
		return product
	}
	if strings.HasPrefix(strings.ToUpper(product), strings.ToUpper(vendor)) {
		return product
	}
	return strings.TrimSpace(vendor + " " + product)
}

// 每張顯示卡的佔用。計數器一列是一個程式在一個引擎的用量，名稱像
// pid_1234_luid_0x00000000_0x0000C3F5_phys_0_eng_0_engtype_3D。
// 同一個引擎把各程式加起來，再取最忙的引擎，跟工作管理員一樣
func gpuLoads(names []string, vals []float64) map[string]float64 {
	eng := map[[2]string]float64{}
	for i, n := range names {
		_, s, ok := strings.Cut(n, "_luid_")
		luid, e, ok2 := strings.Cut(s, "_phys_")
		if !ok || !ok2 || math.IsNaN(vals[i]) {
			continue
		}
		e, _, _ = strings.Cut(e, "_engtype_")
		eng[[2]string{strings.ToLower(luid), e}] += vals[i]
	}
	out := map[string]float64{}
	for k, v := range eng {
		out[k[0]] = max(out[k[0]], min(v, 100))
	}
	return out
}

// 兩次讀數之間硬碟忙碌的比例。時間單位都是 100 奈秒
func diskBusy(idle0, at0, idle1, at1 int64) (float64, bool) {
	if at0 == 0 || at1 <= at0 || idle1 < idle0 {
		return 0, false
	}
	return min(100, max(0, 100-float64(idle1-idle0)*100/float64(at1-at0))), true
}

// Intel：MSR 0x1B1 是離上限還差幾度，0x1A2 是上限
func intelTemp(status, target uint64) (float64, bool) {
	if status&(1<<31) == 0 {
		return 0, false
	}
	top := float64(target >> 16 & 0xFF)
	if top < 50 || top > 130 {
		top = 100
	}
	return saneTemp(top - float64(status>>16&0x7F))
}

// AMD Ryzen：第 21 到 31 位元是溫度，單位 0.125 度。有些型號刻意多報幾度，要扣回來
func amdTemp(reg uint32, cpu string) (float64, bool) {
	t := float64(reg>>21) * 0.125
	if reg&0x80000 != 0 || reg&0x30000 == 0x30000 {
		t -= 49
	}
	for _, o := range []struct {
		name string
		off  float64
	}{{"1600X", 20}, {"1700X", 20}, {"1800X", 20}, {"2700X", 10}, {"Threadripper 19", 27}, {"Threadripper 29", 27}} {
		if strings.Contains(cpu, o.name) {
			t -= o.off
			break
		}
	}
	return saneTemp(t)
}

func saneTemp(t float64) (float64, bool) { return t, t > 0 && t < 130 }

// 耗電：累計用電量的計數器，unit 是單位暫存器。計數器 32 位元，會繞回 0
func watts(unit, e0, e1 uint64, sec float64) (float64, bool) {
	if sec <= 0 || unit == 0 {
		return 0, false
	}
	w := float64(uint32(e1)-uint32(e0)) / float64(uint64(1)<<(unit>>8&0x1F)) / sec
	return w, w > 0 && w < 2000
}

// ---------- 各程式的用量（作者 2026-12-28 要求） ----------

// 某個程序到目前為止的累計
type procRaw struct {
	name   string // 小寫檔名
	parent uint32
	born   int64  // 開啟時間。編號會重複使用，開啟時間一樣才是同一個
	cpu    int64  // 用掉的 CPU 時間，單位 100 奈秒
	mem    uint64 // 目前的私人記憶體
	io     uint64 // 讀加寫的位元組
}

type monProc struct {
	Exe  string  `json:"exe"`
	Name string  `json:"name"`
	N    int     `json:"n"` // 幾個程序合成這一列
	CPU  float64 `json:"cpu"`
	GPU  float64 `json:"gpu"`
	MB   int     `json:"mb"`
	IO   float64 `json:"io"` // 每秒位元組
}

// 每個程序在每個顯示卡引擎的用量
func gpuByPid(names []string, vals []float64) map[uint32]map[string]float64 {
	out := map[uint32]map[string]float64{}
	for i, n := range names {
		pid, eng, ok := strings.Cut(strings.TrimPrefix(n, "pid_"), "_luid_")
		id, err := strconv.ParseUint(pid, 10, 32)
		if !ok || err != nil || math.IsNaN(vals[i]) || vals[i] <= 0 {
			continue
		}
		if out[uint32(id)] == nil {
			out[uint32(id)] = map[string]float64{}
		}
		out[uint32(id)][eng] += vals[i]
	}
	return out
}

// 兩次累計相減，同名程式合成一列。網頁引擎 msedgewebview2 算在開它的程式
func procUse(prev, cur map[uint32]procRaw, sec float64, threads int, gpu map[uint32]map[string]float64) []monProc {
	const web = "msedgewebview2.exe"
	owner := func(pid uint32) string {
		p := cur[pid]
		for i := 0; i < 8 && p.name == web; i++ {
			up, ok := cur[p.parent]
			if !ok || up.born > p.born { // 開它的程式已經關了，編號換了別人用
				return web
			}
			p = up
		}
		return p.name
	}
	by, eng := map[string]*monProc{}, map[string]map[string]float64{}
	mem := map[string]uint64{}
	for pid, c := range cur {
		if pid == 0 { // 閒置
			continue
		}
		n := owner(pid)
		m := by[n]
		if m == nil {
			m = &monProc{Exe: n}
			by[n], eng[n] = m, map[string]float64{}
		}
		m.N++
		mem[n] += c.mem
		if p, ok := prev[pid]; ok && p.born == c.born && sec > 0 && threads > 0 && c.cpu >= p.cpu && c.io >= p.io {
			m.CPU += float64(c.cpu-p.cpu) / 1e7 / sec / float64(threads) * 100
			m.IO += float64(c.io-p.io) / sec
		}
		for e, v := range gpu[pid] {
			eng[n][e] += v
		}
	}
	out := make([]monProc, 0, len(by))
	for n, m := range by {
		for _, v := range eng[n] {
			m.GPU = max(m.GPU, min(v, 100))
		}
		m.CPU = math.Round(min(m.CPU, 100)*10) / 10
		m.GPU = math.Round(m.GPU*10) / 10
		m.IO = math.Round(m.IO)
		m.MB = int(mem[n] >> 20)
		out = append(out, *m)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Exe < out[j].Exe })
	return out
}

// SMBIOS 第 3 類是機殼。筆電沒有主機板風扇接頭，而且那兩個位址常接著鍵盤控制器，不要碰
func isLaptop(t []byte) bool {
	for len(t) >= 6 {
		kind, n := t[0], int(t[1])
		if n < 4 || n > len(t) {
			return false
		}
		if kind == 3 && n > 5 {
			switch t[5] & 0x7F {
			case 8, 9, 10, 11, 12, 14, 30, 31, 32:
				return true
			}
			return false
		}
		end := strings.Index(string(t[n:]), "\x00\x00")
		if end < 0 {
			return false
		}
		t = t[n+end+2:]
	}
	return false
}

// Acer：最低一個位元組 0 才是成功，接著兩個位元組是轉速
func acerRPM(v uint64) (int, bool) {
	n := int(v >> 8 & 0xFFFF)
	return n, v&0xFF == 0
}

// ASUS：第 16 位元是有沒有這個風扇，低 16 位元是百轉
func asusRPM(v uint32) (int, bool) {
	n := int(v & 0xFFFF)
	return n * 100, v&0x10000 != 0 && n <= 120
}

// MSI：轉一圈花多久
func msiRPM(h, l byte) int {
	if n := int(h)<<8 | int(l); n > 0 {
		return 480000 / n
	}
	return 0
}

// 技嘉：部分機種的高低位元組相反
func gigabyteRPM(v uint16) (int, bool) {
	if v > 8500 {
		v = v>>8 | v<<8
	}
	return int(v), v <= 8500
}

type monScreen struct {
	Name string  `json:"name"`
	W    int     `json:"w"`
	H    int     `json:"h"`
	Inch float64 `json:"inch"`
}

// 螢幕自己報的資料（EDID）：型號、原生解析度、尺寸
func parseEDID(b []byte) (s monScreen, ok bool) {
	if len(b) < 128 || string(b[:8]) != "\x00\xff\xff\xff\xff\xff\xff\x00" {
		return s, false
	}
	id := int(b[8])<<8 | int(b[9])
	maker := string([]byte{byte(id>>10&31) + 64, byte(id>>5&31) + 64, byte(id&31) + 64})
	for at := 54; at+18 <= 126; at += 18 {
		d := b[at : at+18]
		if d[0] == 0 && d[1] == 0 {
			if d[3] == 0xFC {
				text, _, _ := strings.Cut(string(d[5:]), "\n")
				s.Name = cleanName(text)
			}
			continue
		}
		if s.W == 0 {
			s.W, s.H = int(d[2])|int(d[4]&0xF0)<<4, int(d[5])|int(d[7]&0xF0)<<4
			w, h := float64(int(d[12])|int(d[14]&0xF0)<<4), float64(int(d[13])|int(d[14]&0x0F)<<8)
			if w > 100 && h > 50 {
				s.Inch = math.Round(math.Hypot(w, h)/25.4*10) / 10
			}
		}
	}
	if s.Name == "" { // 筆電內建的螢幕通常沒寫型號
		s.Name = maker + " " + strconv.FormatInt(int64(b[10])|int64(b[11])<<8|0x10000, 16)[1:]
	}
	return s, true
}
