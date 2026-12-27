package main

import "testing"

func TestHotkey(t *testing.T) {
	for _, c := range []struct {
		m, k uint32
		ok   bool
		s    string
	}{
		{modCtrl | modAlt, '1', true, "Ctrl + Alt + 1"},
		{modCtrl | modShift, 'Q', true, "Ctrl + Shift + Q"},
		{modAlt | modShift, 0xC0, true, "Alt + Shift + `"},
		{0, 0x78, true, "F9"},
		{modCtrl, 0x70, true, "Ctrl + F1"},
		{modCtrl, 'C', false, "Ctrl + C"},
		{modShift, 'A', false, "Shift + A"},
		{0, 'A', false, "A"},
		{modAlt, 0x73, false, "Alt + F4"},
		{0, 0x7B, false, "F12"},
		{modCtrl | modAlt, 0x2E, false, "Ctrl + Alt + Delete"},
		{8 | modCtrl, 'A', false, "Ctrl + A"},
		{modCtrl | modAlt, 0x11, false, "Ctrl + Alt + "},
		{modCtrl | modAlt, 0, false, "不使用"},
	} {
		if hotValid(c.m, c.k) != c.ok || hotText(c.m, c.k) != c.s {
			t.Errorf("%d %x %v %q", c.m, c.k, hotValid(c.m, c.k), hotText(c.m, c.k))
		}
	}
}

func TestToolPath(t *testing.T) {
	for p, ok := range map[string]bool{
		"tools/qr-code/index.html#scan": true, "feedback.html": true, "#export": true,
		"https://a.b/": false, "tools/../x": false, "//a.b": false, "tools//a.b": false, `tools\a`: false, "": false, "index.html": false,
	} {
		if toolPath(p) != ok {
			t.Error(p)
		}
	}
}
