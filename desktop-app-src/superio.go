package main

// 主機板風扇轉速：主機板上有一顆監控晶片（Super I/O），轉速記在它的暫存器裡。
// 這個檔只管跟晶片怎麼問答，不碰 Windows，在 Linux 就能拿假的晶片測。真的讀寫由 cputemp.go 走 PawnIO。
// 只讀轉速，不改風扇設定。暫存器位置照 LibreHardwareMonitor 和 Linux 核心的 nct6775、it87 驅動。
// 認不得的晶片一律不碰。

import "time"

type superPort interface {
	findBars() bool              // 讓驅動查出晶片用到哪些位址，之後才准讀寫那些位址
	in(port uint16) (byte, bool) // 讀一個位元組
	out(port uint16, v byte) bool
	close()
}

const (
	fanNCT  = iota + 1 // NCT6779 到 NCT6799：13 位元計數
	fanNCT6            // NCT6771、NCT6776：直接是轉速
	fanEC              // NCT6683、6686、6687（微星常見）：直接是轉速
	fanITE             // ITE（技嘉常見）：16 位元計數
)

type superChip struct {
	p     superPort
	id    uint16
	kind  int
	base  uint16
	hi    []uint16 // 每個風扇的高位元組在哪
	lo    []uint16
	cpu   int  // 多半接 CPU 風扇的是第幾個
	banks bool // ITE 有些晶片讀之前要先切回第 0 頁
}

func seq(from, step, n int) (out []uint16) {
	for i := 0; i < n; i++ {
		out = append(out, uint16(from+i*step))
	}
	return
}

func plusOne(a []uint16) (out []uint16) {
	for _, v := range a {
		out = append(out, v+1)
	}
	return
}

// 用編號認晶片
func superKnown(id uint16) (c superChip, ok bool) {
	c.id = id
	nct := func(n int) {
		c.kind, c.cpu = fanNCT, 1
		c.hi = []uint16{0x4B0, 0x4B2, 0x4B4, 0x4B6, 0x4B8, 0x4BA, 0x4CC}[:n]
	}
	switch hi := id >> 8; {
	case id&0xFFF0 == 0xB470:
		c.kind, c.cpu, c.hi = fanNCT6, 1, seq(0x656, 2, 4)
	case id&0xFFF0 == 0xC330:
		c.kind, c.cpu, c.hi = fanNCT6, 1, seq(0x656, 2, 5)
	case id&0xFFF0 == 0xC560:
		nct(5)
	case id == 0xC803, id == 0xC911, id == 0xC913, id == 0xD121, id == 0xD352, id == 0xD423:
		nct(6)
	case id == 0xD42A, id == 0xD42B, id == 0xD451, id == 0xD802, id == 0xD806:
		nct(7)
	case id == 0xC732:
		c.kind, c.hi = fanEC, seq(0x30, 2, 3)
	case id == 0xD440, id == 0xD441, id == 0xD592:
		c.kind, c.hi = fanEC, seq(0x140, 2, 16)
	case hi == 0x86 || hi == 0x87:
		n, reg6 := 0, uint16(0x4C)
		switch id {
		case 0x8613, 0x8620, 0x8728, 0x8771, 0x8772, 0x8720, 0x8721, 0x8716, 0x8718, 0x8726, 0x8790:
			n = 5
		case 0x8628, 0x8686, 0x8688:
			n = 6
		case 0x8689, 0x8696:
			n, c.banks = 6, true
		case 0x8665:
			n, reg6, c.banks = 6, 0x93, true
		case 0x8625:
			n, reg6 = 6, 0x93
		case 0x8631, 0x8638:
			n = 2
		case 0x8655:
			n, c.banks = 3, true
		case 0x8733, 0x8695:
			n = 3
		default:
			return c, false
		}
		c.kind = fanITE
		c.lo = []uint16{0x0D, 0x0E, 0x0F, 0x80, 0x82, reg6}[:n]
		c.hi = []uint16{0x18, 0x19, 0x1A, 0x81, 0x83, reg6 + 1}[:n]
		return c, true
	default:
		return c, false
	}
	c.lo = plusOne(c.hi)
	return c, true
}

func outs(p superPort, port uint16, vals ...byte) {
	for _, v := range vals {
		p.out(port, v)
	}
}

func confRead(p superPort, port uint16, reg byte) byte {
	p.out(port, reg)
	v, _ := p.in(port + 1)
	return v
}

func confWord(p superPort, port uint16, reg byte) uint16 {
	return uint16(confRead(p, port, reg))<<8 | uint16(confRead(p, port, reg+1))
}

func confWrite(p superPort, port uint16, reg, v byte) { outs(p, port, reg); p.out(port+1, v) }

// 讀位址兩次，一樣而且合理才算數
func superBase(p superPort, port uint16) (uint16, bool) {
	a := confWord(p, port, 0x60)
	time.Sleep(time.Millisecond)
	if a != confWord(p, port, 0x60) {
		return 0, false
	}
	if a&7 != 0 { // 有些 BIOS 會多填低位元，晶片自己不看
		a &= 0xFFF8
	}
	return a, a >= 0x100 && a&0xF000 == 0
}

// 找出主機板上的監控晶片，有的主機板有兩顆。兩個位置各開一份，驅動准讀的位址是分開記的
func superDetect(open func(slot int) superPort) (found []superChip) {
	for slot, port := range []uint16{0x2E, 0x4E} {
		p := open(slot)
		if p == nil {
			continue
		}
		c, ok := superNuvoton(p, port)
		if !ok {
			c, ok = superITE(p, port)
		}
		if ok {
			c.p = p
			found = append(found, c)
		} else {
			p.close()
		}
	}
	return
}

// 技嘉的第二顆 ITE 由 BIOS 留在設定模式，不能送開關指令，關掉後要重新開機才叫得回來
func iteOpen(p superPort, port uint16) bool {
	id := confWord(p, port, 0x20)
	return port == 0x4E && (id>>8 == 0x86 || id>>8 == 0x87)
}

func superNuvoton(p superPort, port uint16) (superChip, bool) {
	if iteOpen(p, port) {
		return superChip{}, false
	}
	outs(p, port, 0x87, 0x87) // 進設定模式
	id := confWord(p, port, 0x20)
	if port == 0x4E && id == 0x8883 { // 技嘉 AM5 中間隔著一顆轉接晶片，讓它退開，露出後面那顆
		confWrite(p, port, 0x22, 0x80)
		time.Sleep(time.Millisecond)
		return superChip{}, false
	}
	c, ok := superKnown(id)
	if !ok || c.kind == fanITE {
		if !iteOpen(p, port) {
			p.out(port, 0xAA)
		}
		return c, false
	}
	defer p.out(port, 0xAA)
	if !p.findBars() {
		return c, false
	}
	confWrite(p, port, 0x07, 0x0B) // 硬體監控那一區
	if c.base, ok = superBase(p, port); !ok {
		return c, false
	}
	// NCT6791 以後，BIOS 會鎖住監控的位址，解開才讀得到
	if c.kind == fanNCT && id>>8 != 0xC5 {
		if v := confRead(p, port, 0x28); v&0x10 != 0 {
			confWrite(p, port, 0x28, v&^0x10)
		}
	}
	return c, true
}

func superITE(p superPort, port uint16) (superChip, bool) {
	if port == 0x2E {
		outs(p, port, 0x87, 0x01, 0x55, 0x55)
		defer func() { confWrite(p, port, 0x02, 0x02) }()
	}
	c, ok := superKnown(confWord(p, port, 0x20))
	if !ok || c.kind != fanITE || !p.findBars() {
		return c, false
	}
	confWrite(p, port, 0x07, 0x04)
	c.base, ok = superBase(p, port)
	return c, ok
}

func (c *superChip) read(reg uint16) (byte, bool) {
	p := c.p
	index, data := c.base+5, c.base+6
	switch c.kind {
	case fanITE:
		p.out(index, byte(reg))
		return p.in(data)
	case fanEC: // 要先等別人用完，讀完要放掉
		page := c.base + 4
		for i := 0; ; i++ {
			v, ok := p.in(page)
			if !ok || i == 20 {
				return 0, false
			}
			if v == 0xFF {
				break
			}
			time.Sleep(time.Millisecond)
		}
		p.out(page, byte(reg>>8))
		p.out(index, byte(reg))
		v, ok := p.in(data)
		p.out(page, 0xFF)
		return v, ok
	}
	p.out(index, 0x4E) // 選第幾頁
	p.out(data, byte(reg>>8))
	p.out(index, byte(reg))
	return p.in(data)
}

// 每個風扇的轉速，-1 是讀不到。讀不到和沒接風扇常常分不出來
func (c *superChip) fans() []int {
	out := make([]int, len(c.hi))
	if c.kind == fanITE && c.banks {
		if v, ok := c.read(0x06); ok && v&0x60 != 0 {
			c.p.out(c.base+5, 0x06)
			c.p.out(c.base+6, v&0x9F)
		}
	}
	on := byte(0xFF)
	if c.kind == fanITE {
		on, _ = c.read(0x0C) // 第 4 到第 6 個風扇有沒有開
	}
	for i := range c.hi {
		out[i] = -1
		if c.kind == fanITE && c.lo[i] != 0x93 && (i == 3 && on&0x10 == 0 || i == 4 && on&0x20 == 0 || i == 5 && on&0x04 == 0) {
			continue
		}
		h, ok1 := c.read(c.hi[i])
		l, ok2 := c.read(c.lo[i])
		if ok1 && ok2 {
			out[i] = fanRPM(c.kind, h, l)
		}
	}
	return out
}

// 計數是風扇轉一圈花多久，越小越快
func fanRPM(kind int, h, l byte) int {
	n := int(h)<<8 | int(l)
	switch kind {
	case fanNCT:
		n = int(h)<<5 | int(l&0x1F)
		if n >= 0x1FFF {
			return 0
		}
		if n < 0x15 {
			return -1
		}
		n = 1350000 / n
	case fanITE:
		if n == 0xFFFF {
			return 0
		}
		if n <= 0x3F {
			return -1
		}
		n = 1350000 / (n * 2)
	default:
		if n == 0xFFFF {
			return -1
		}
	}
	if n > 15000 { // 沒有這麼快的風扇，是雜訊
		return -1
	}
	if n < 60 {
		return 0
	}
	return n
}
