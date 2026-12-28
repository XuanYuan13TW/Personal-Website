package main

import (
	"strconv"
	"strings"
)

// 桌面精靈的全域快捷鍵：哪些組合能用、怎麼顯示。註冊在 widgetkeys.go

const (
	modAlt   = 1
	modCtrl  = 2
	modShift = 4
)

type hotkey struct {
	Mods uint32 `json:"mods"`
	Key  uint32 `json:"key"` // Windows 按鍵代碼，0 是不用快捷鍵
	Text string `json:"text"`
	OK   bool   `json:"ok"` // false 是被別的程式用走了
}

var otherKeys = map[uint32]string{
	0x20: "空白鍵", 0x21: "PageUp", 0x22: "PageDown", 0x23: "End", 0x24: "Home",
	0x25: "←", 0x26: "↑", 0x27: "→", 0x28: "↓", 0x2D: "Insert", 0x2E: "Delete",
	0xBA: ";", 0xBB: "=", 0xBC: ",", 0xBD: "-", 0xBE: ".", 0xBF: "/", 0xC0: "`", 0xDB: "[", 0xDC: "\\", 0xDD: "]", 0xDE: "'",
}

func keyName(k uint32) string {
	switch {
	case k >= '0' && k <= '9' || k >= 'A' && k <= 'Z':
		return string(rune(k))
	case k >= 0x60 && k <= 0x69:
		return "數字鍵盤 " + strconv.Itoa(int(k-0x60))
	case k >= 0x70 && k <= 0x87:
		return "F" + strconv.Itoa(int(k-0x6F))
	}
	return otherKeys[k]
}

func hotText(mods, key uint32) string {
	if key == 0 {
		return "不使用"
	}
	var p []string
	if mods&modCtrl != 0 {
		p = append(p, "Ctrl")
	}
	if mods&modAlt != 0 {
		p = append(p, "Alt")
	}
	if mods&modShift != 0 {
		p = append(p, "Shift")
	}
	return strings.Join(append(p, keyName(key)), " + ")
}

// 全域快捷鍵會蓋過別的程式，所以一般按鍵要配兩個輔助鍵，不然 Ctrl + C 這種會被搶走。F 鍵能單獨用
func hotValid(mods, key uint32) bool {
	if keyName(key) == "" || mods > modAlt|modCtrl|modShift {
		return false
	}
	if key >= 0x70 && key <= 0x87 {
		return !(key == 0x73 && mods&modAlt != 0) && key != 0x7B // Alt + F4 是關視窗，F12 系統保留
	}
	if mods == modCtrl|modAlt && key == 0x2E {
		return false
	}
	return mods&(mods-1) != 0
}

// 工具網址只收網站裡的頁面
func toolPath(p string) bool {
	if strings.ContainsAny(p, "\\:?\"%") || strings.Contains(p, "..") || strings.Contains(p, "//") {
		return false
	}
	return strings.HasPrefix(p, "tools/") || p == "feedback.html" || p == "#export"
}
