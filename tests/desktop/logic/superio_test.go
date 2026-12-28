package main

import (
	"encoding/hex"
	"fmt"
	"testing"
)

// 假的主機板監控晶片：照真的晶片一樣要先進設定模式、選分頁才答得出來
type fakeChip struct {
	port, id, base uint16
	ldn            byte
	kind           int
	open, lock     bool
	bars           bool
	seq            []byte
	conf, idx      byte
	page           byte
	reg            map[uint16]byte
	bad            []string
}

func (f *fakeChip) findBars() bool { f.bars = f.open; return f.open }
func (f *fakeChip) close()         {}

func (f *fakeChip) in(p uint16) (byte, bool) {
	switch {
	case p == f.port+1:
		if !f.open {
			return 0xFF, true
		}
		switch f.conf {
		case 0x20:
			return byte(f.id >> 8), true
		case 0x21:
			return byte(f.id), true
		case 0x28:
			if f.lock {
				return 0x10, true
			}
			return 0, true
		case 0x60, 0x61:
			if f.ldn != map[bool]byte{true: 4, false: 0x0B}[f.kind == fanITE] {
				return 0, true
			}
			if f.conf == 0x60 {
				return byte(f.base >> 8), true
			}
			return byte(f.base), true
		}
		return 0, true
	case !f.bars || p&0xFFF8 != f.base&0xFFF8:
		f.bad = append(f.bad, fmt.Sprintf("讀了不該讀的 %x", p))
		return 0, false
	case p == f.base+4:
		return f.page, true
	case p == f.base+6:
		if f.lock {
			return 0xFF, true
		}
		if f.kind == fanITE {
			return f.reg[uint16(f.idx)], true
		}
		return f.reg[uint16(f.page)<<8|uint16(f.idx)], true
	}
	return 0, true
}

func (f *fakeChip) out(p uint16, v byte) bool {
	switch {
	case p == f.port:
		if f.open {
			if v == 0xAA && f.kind != fanITE {
				f.open = false
			}
			f.conf = v
			return true
		}
		f.seq = append(f.seq, v)
		n := len(f.seq)
		if f.kind == fanITE {
			f.open = n >= 4 && string(f.seq[n-4:]) == "\x87\x01\x55\x55"
		} else {
			f.open = n >= 2 && string(f.seq[n-2:]) == "\x87\x87"
		}
	case p == f.port+1:
		if !f.open {
			return true
		}
		switch f.conf {
		case 0x07:
			f.ldn = v
		case 0x28:
			f.lock = v&0x10 != 0
		case 0x02:
			f.open, f.seq = v&2 == 0, nil
		default:
			f.bad = append(f.bad, fmt.Sprintf("改了設定 %x", f.conf))
		}
	case !f.bars || p&0xFFF8 != f.base&0xFFF8:
		f.bad = append(f.bad, fmt.Sprintf("寫了不該寫的 %x", p))
		return false
	case p == f.base+4:
		f.page = v
	case p == f.base+5:
		f.idx = v
	case p == f.base+6:
		if f.kind != fanITE && f.kind != fanEC && f.idx == 0x4E {
			f.page = v
		} else if f.kind == fanITE && f.idx == 0x06 {
			f.reg[6] = v
		} else {
			f.bad = append(f.bad, fmt.Sprintf("改了暫存器 %x", f.idx))
		}
	}
	return true
}

func TestFans(t *testing.T) {
	for _, c := range []struct {
		name string
		f    *fakeChip
		want string
	}{
		{"NCT6798", &fakeChip{port: 0x2E, id: 0xD42B, base: 0x290, kind: fanNCT, lock: true, reg: map[uint16]byte{
			0x4B0: 0xFF, 0x4B1: 0x1F, 0x4B2: 1350 >> 5, 0x4B3: 1350 & 31, 0x4B4: 0, 0x4B5: 5, 0x4CC: 675 >> 5, 0x4CD: 675 & 31}}, "[0 1000 -1 -1 -1 -1 2000] cpu 1"},
		{"NCT6776", &fakeChip{port: 0x4E, id: 0xC333, base: 0x290, kind: fanNCT6, reg: map[uint16]byte{0x656: 4, 0x657: 0xB0, 0x658: 0xFF, 0x659: 0xFF}}, "[1200 -1 0 0 0] cpu 1"},
		{"NCT6687", &fakeChip{port: 0x4E, id: 0xD592, base: 0xA20, kind: fanEC, page: 0xFF, reg: map[uint16]byte{0x140: 3, 0x141: 0x84, 0x15E: 2, 0x15F: 0x58}}, "[900 0 0 0 0 0 0 0 0 0 0 0 0 0 0 600] cpu 0"},
		{"IT8689", &fakeChip{port: 0x2E, id: 0x8689, base: 0xA40, kind: fanITE, reg: map[uint16]byte{
			0x06: 0x40, 0x0C: 0x10, 0x0D: 675 & 255, 0x18: 675 >> 8, 0x0E: 0xFF, 0x19: 0xFF, 0x80: 0x46, 0x81: 5, 0x82: 1, 0x83: 1}}, "[1000 0 -1 500 -1 -1] cpu 0"},
		{"IT8792 由 BIOS 開著", &fakeChip{port: 0x4E, id: 0x8733, base: 0xA60, kind: fanITE, open: true, reg: map[uint16]byte{0x0D: 0x46, 0x18: 5}}, "[500 -1 -1] cpu 0"},
	} {
		none := &fakeChip{port: 0x1000} // 另一個位置沒有晶片
		got := superDetect(func(slot int) superPort {
			if (slot == 0) == (c.f.port == 0x2E) {
				return c.f
			}
			none.port = map[int]uint16{0: 0x2E, 1: 0x4E}[slot]
			none.id = 0xFFFF
			return none
		})
		if len(got) != 1 {
			t.Errorf("%s 找到 %d 顆", c.name, len(got))
			continue
		}
		s := fmt.Sprint(got[0].fans(), " cpu ", got[0].cpu)
		if s != c.want {
			t.Errorf("%s 得到 %s 要 %s", c.name, s, c.want)
		}
		if len(c.f.bad) > 0 {
			t.Errorf("%s 碰了不該碰的 %v", c.name, c.f.bad)
		}
		if keep := c.f.port == 0x4E && c.f.kind == fanITE; c.f.open != keep {
			t.Errorf("%s 設定模式 %v", c.name, c.f.open)
		}
		if c.f.kind == fanEC && c.f.page != 0xFF {
			t.Errorf("%s 沒放掉分頁", c.name)
		}
	}
	// 認不得的晶片不碰
	odd := &fakeChip{port: 0x2E, id: 0x1234, base: 0x290, kind: fanNCT, reg: map[uint16]byte{}}
	if got := superDetect(func(slot int) superPort {
		if slot == 0 {
			return odd
		}
		return nil
	}); len(got) != 0 || odd.bars || len(odd.bad) > 0 || odd.open {
		t.Error("認不得的晶片", got, odd)
	}
}

func TestLaptopRPM(t *testing.T) {
	a, _ := asusRPM(0x10019)
	_, none := asusRPM(0x19)
	_, odd := asusRPM(0x1FFFF)
	g, _ := gigabyteRPM(0x9209) // 0x0992 反過來
	h, _ := gigabyteRPM(2450)
	if a != 2500 || none || odd || g != 2450 || h != 2450 || msiRPM(0, 0xC0) != 2500 || msiRPM(0, 0) != 0 {
		t.Error(a, none, odd, g, h)
	}
}

func TestAcer(t *testing.T) {
	for v, want := range map[uint64]string{0x0992 << 8: "2450 true", 0: "0 true", 0x0992<<8 | 1: "2450 false", 0xFFFF << 8: "65535 false"} {
		n, ok := acerRPM(v)
		if got := fmt.Sprint(n, ok); got != want {
			t.Error(v, got, want)
		}
	}
}

func TestEDID(t *testing.T) {
	b := make([]byte, 128)
	copy(b, "\x00\xff\xff\xff\xff\xff\xff\x00")
	copy(b[8:], []byte{0x10, 0xAC, 0x5D, 0x41}) // DEL
	d, _ := hex.DecodeString("565e00a0a0a029503020350055502100001a")
	copy(b[54:], d)
	copy(b[72:], "\x00\x00\x00\xfc\x00DELL U2722D\n ")
	if s, ok := parseEDID(b); !ok || s != (monScreen{"DELL U2722D", 2560, 1440, 27}) {
		t.Error(s, ok)
	}
	b[75] = 0
	if s, _ := parseEDID(b); s.Name != "DEL 415d" {
		t.Error(s)
	}
	if _, ok := parseEDID(b[:40]); ok {
		t.Error("太短")
	}
}

func TestLaptop(t *testing.T) {
	head := "\x01\x04\x00\x00a\x00\x00"
	for kind, want := range map[byte]bool{3: false, 9: true, 10 | 0x80: true, 31: true, 0: false} {
		if got := isLaptop([]byte(head + "\x03\x06\x00\x00\x01" + string([]byte{kind}) + "x\x00\x00")); got != want {
			t.Error(kind, got)
		}
	}
	if isLaptop(nil) || isLaptop([]byte{3, 200, 0, 0, 0, 9}) {
		t.Error("壞資料")
	}
}
