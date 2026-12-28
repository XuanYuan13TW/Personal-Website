package main

import (
	"encoding/binary"
	"reflect"
	"testing"
)

func smRec(kind byte, body []byte, texts ...string) []byte {
	r := append([]byte{kind, byte(len(body) + 4), 0, 0}, body...)
	for _, t := range texts {
		r = append(append(r, t...), 0)
	}
	if len(texts) == 0 {
		r = append(r, 0)
	}
	return append(r, 0)
}

func memRec(mb, speed, conf uint16, ext uint32, texts ...string) []byte {
	b := make([]byte, 0x28)
	binary.LittleEndian.PutUint16(b[0x0C:], mb)
	b[0x10] = 1
	b[0x12] = 0x1A
	binary.LittleEndian.PutUint16(b[0x15:], speed)
	b[0x17], b[0x1A] = 2, 3
	binary.LittleEndian.PutUint32(b[0x1C:], ext)
	binary.LittleEndian.PutUint16(b[0x20:], conf)
	return smRec(17, b[4:], texts...)
}

func TestParseMemory(t *testing.T) {
	raw := smRec(0, make([]byte, 20), "BIOS", "1.0")
	raw = append(raw, smRec(32, make([]byte, 7))...) // 沒有文字的紀錄
	raw = append(raw, memRec(16384, 3200, 3600, 0, "DIMM_A2", "Kingston ", "KF3600C16D4/16GX  ")...)
	raw = append(raw, memRec(0, 0, 0, 0, "DIMM_B1", "Unknown", "Unknown")...) // 空插槽
	raw = append(raw, memRec(0x7FFF, 4800, 0, 49152, "DIMM_B2", "Unknown", "X")...)
	raw = append(raw, smRec(127, nil)...)
	want := []memModule{
		{"Kingston", "KF3600C16D4/16GX", "DIMM_A2", "DDR4", 16384, 3600},
		{"", "X", "DIMM_B2", "DDR4", 49152, 4800},
	}
	if got := parseMemory(raw); !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v", got)
	}
	for i := range raw { // 資料被截斷也不能當掉
		parseMemory(raw[:i])
		parseMemory(raw[i:])
	}
}

func TestDiskName(t *testing.T) {
	for _, c := range [][3]string{{"", "Samsung SSD 970 EVO 1TB ", "Samsung SSD 970 EVO 1TB"}, {"NVMe", "WDC PC SN730", "WDC PC SN730"}, {"WD", "Elements 25A3", "WD Elements 25A3"}, {"Samsung ", "Samsung Portable", "Samsung Portable"}} {
		if g := diskName(c[0], c[1]); g != c[2] {
			t.Errorf("%q", g)
		}
	}
}

func TestGpuLoads(t *testing.T) {
	n := []string{
		"pid_10_luid_0x00000000_0x0000C3F5_phys_0_eng_0_engtype_3D",
		"pid_22_luid_0x00000000_0x0000C3F5_phys_0_eng_0_engtype_3D",
		"pid_22_luid_0x00000000_0x0000C3F5_phys_0_eng_3_engtype_VideoDecode",
		"pid_10_luid_0x00000000_0x0000D111_phys_0_eng_0_engtype_3D", "奇怪的名稱"}
	g := gpuLoads(n, []float64{20, 15, 30, 130, 99})
	if !reflect.DeepEqual(g, map[string]float64{"0x00000000_0x0000c3f5": 35, "0x00000000_0x0000d111": 100}) {
		t.Fatal(g)
	}
}

func TestTemps(t *testing.T) {
	near := func(name string, v float64, ok bool, want float64) {
		if want == 0 && ok || want != 0 && (!ok || v < want-.01 || v > want+.01) {
			t.Errorf("%s %v %v 要 %v", name, v, ok, want)
		}
	}
	v, ok := intelTemp(1<<31|45<<16, 100<<16)
	near("intel", v, ok, 55)
	v, ok = intelTemp(45<<16, 100<<16)
	near("intel 沒有效", v, ok, 0)
	v, ok = intelTemp(1<<31|45<<16, 0)
	near("intel 沒上限", v, ok, 55)
	v, ok = amdTemp(uint32(60*8)<<21, "AMD Ryzen 5 5600X")
	near("5600X 沒有誤認成 1600X", v, ok, 60)
	v, ok = amdTemp(uint32(104*8)<<21|0x80000, "AMD Ryzen 7 7800X3D")
	near("範圍位元", v, ok, 55)
	v, ok = amdTemp(uint32(70*8)<<21, "AMD Ryzen 7 2700X")
	near("2700X", v, ok, 60)
	v, ok = amdTemp(0, "x")
	near("讀不到", v, ok, 0)
	v, ok = watts(0xA0E03, 0xFFFFF000, 0x000F0000, 2)
	near("耗電，計數器繞回", v, ok, float64(0xF1000)/16384/2)
	v, ok = diskBusy(100, 1000, 850, 2000)
	near("硬碟忙碌", v, ok, 25)
	_, ok = diskBusy(0, 0, 850, 2000)
	near("第一次讀", 0, ok, 0)
}
