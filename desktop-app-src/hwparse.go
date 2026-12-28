package main

// 電腦監控：把系統給的原始資料換算成數字和型號。這個檔不碰 Windows，在 Linux 就能測

import (
	"encoding/binary"
	"math"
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
	case "unknown", "undefined", "not specified", "to be filled by o.e.m.", "default string", "system manufacturer", "none", "n/a", "0000":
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
