// 在 Windows 或 wine 上跑：GOOS=windows go test -c。登錄檔要先有 Equalizer APO 的路徑，見 README。
package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestConfig(t *testing.T) {
	dir := configDir()
	if engineDir() == "" || dir == "" {
		t.Skip("沒有裝 Equalizer APO")
	}
	conf := filepath.Join(dir, "config.txt")
	keep, _ := os.ReadFile(conf)
	defer os.WriteFile(conf, keep, 0o644)
	put := func(s string) { os.WriteFile(conf, []byte(s), 0o644) }
	os.Remove(filepath.Join(dir, bakFile))

	put("Preamp: -6 dB\r\nInclude: example.txt\r\nGraphicEQ: 25 0; 40 0; 63 0; 100 0; 160 0; 250 0; 400 0; 630 0; 1000 0; 1600 0; 2500 0; 4000 0; 6300 0; 10000 0; 16000 0")
	if isForeign() {
		t.Fatal("剛裝好的範例設定不該問使用者")
	}
	if err := applyConfig("Preamp: -1 dB\r\n"); err != nil || !isHooked() {
		t.Fatal("寫不進去", err)
	}
	if b, _ := os.ReadFile(filepath.Join(dir, ownFile)); string(b) != "Preamp: -1 dB\r\n" {
		t.Fatalf("內容不對 %q", b)
	}
	if readState().CanRestore {
		t.Fatal("範例設定不用備份")
	}
	mine := "\ufeffPreamp: -3 dB\r\n# 我的設定\r\n"
	put(mine)
	if !isForeign() || applyConfig("x") == nil {
		t.Fatal("沒同意前不能動使用者的設定")
	}
	if b, _ := os.ReadFile(conf); string(b) != mine {
		t.Fatal("使用者的設定被改了")
	}
	if err := hookConfig(); err != nil || !isHooked() || !readState().CanRestore {
		t.Fatal("接手失敗", err)
	}
	if err := restoreConfig(); err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(conf); string(b) != mine {
		t.Fatal("還原的內容不一樣")
	}
	m, _ := filepath.Glob(filepath.Join(dir, "*.tmp"))
	if len(m) > 0 {
		t.Fatal("留下暫存檔", m)
	}
}

func TestDevice(t *testing.T) {
	t.Log("目前裝置", defaultDevice(eRender), defaultDevice(eCapture))
	for _, id := range []string{"{11111111-2222-3333-4444-555555555501}", "{11111111-2222-3333-4444-555555555502}"} {
		n, a, off := deviceInfo("Render", id)
		t.Log(id, n, "接上", a, "關閉音效", off)
	}
	t.Logf("%+v", readState())
}

func TestSetup(t *testing.T) {
	dir := engineDir()
	if dir == "" {
		t.Skip()
	}
	p := filepath.Join(dir, "VSTPlugins", dynName)
	os.WriteFile(p, []byte("舊版"), 0o644)
	if partReady(dir, dynName) {
		t.Fatal("沒看出是舊版")
	}
	if c := setupElevated(nil); c != 0 || !partReady(dir, dynName) {
		t.Fatal("元件沒換成功", c)
	}
}

func TestBadInstaller(t *testing.T) {
	if engineDir() != "" {
		t.Skip()
	}
	f := filepath.Join(t.TempDir(), "x.exe")
	os.WriteFile(f, []byte("壞的"), 0o644)
	if c := setupElevated([]string{f}); c != exitHash {
		t.Fatal("雜湊不對也執行了", c)
	}
}

func TestDownload(t *testing.T) {
	if os.Getenv("ZZ_NET") == "" {
		t.Skip()
	}
	f, err := downloadAPO()
	if err != nil {
		t.Fatal(err)
	}
	st, _ := os.Stat(f)
	t.Log(st.Size(), job.pct)
	os.Remove(f)
}

func TestSettings(t *testing.T) {
	keep := loadSettings()
	defer saveSettings(keep)
	saveSettings(`{"a":"中文"}`)
	if loadSettings() != `{"a":"中文"}` {
		t.Fatal(loadSettings())
	}
}

func TestPage(t *testing.T) {
	p := page()
	if strings.Contains(p, "/*DATA*/") || strings.Contains(p, "/*CORE*/") || !strings.Contains(p, "SCENES") || len(p) > 1<<20 {
		t.Fatal("畫面沒組好", len(p))
	}
}
