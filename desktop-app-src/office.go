package main

// 檔案轉換：請這台電腦的 Word、Excel 把檔案轉成 PDF，外觀跟原檔一樣。網頁在 tools/file-converter/docs.js
// 沒裝 Office、有密碼、超過兩分鐘都當作轉不出來，網頁會改用內建排版

import (
	"context"
	"encoding/base64"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"syscall"
	"time"

	webview2 "github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

// 關掉巨集再開檔。密碼故意給錯的：沒密碼的檔案不受影響，有密碼的會直接失敗，不會卡在看不到的視窗
const officeScript = `
$ErrorActionPreference = 'Stop'
$in = $env:ZZ_IN; $out = $env:ZZ_OUT
if ($in -match '\.(docx?|rtf)$') {
  $w = New-Object -ComObject Word.Application
  try {
    $w.Visible = $false; $w.DisplayAlerts = 0; $w.AutomationSecurity = 3
    $d = $w.Documents.Open($in, $false, $true, $false, 'zz')
    $d.ExportAsFixedFormat($out, 17); $d.Close(0)
  } finally { $w.Quit(0); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($w) }
} else {
  $x = New-Object -ComObject Excel.Application
  try {
    $x.Visible = $false; $x.DisplayAlerts = $false; $x.AutomationSecurity = 3
    $b = $x.Workbooks.Open($in, 0, $true, 5, 'zz')
    $b.ExportAsFixedFormat(0, $out); $b.Close($false)
  } finally { $x.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($x) }
}`

var officeExt = regexp.MustCompile(`(?i)\.(docx?|rtf|xlsx?|xlsm)$`)
var officeTurn = make(chan struct{}, 1) // 一次轉一個

func officePDF(name string, data []byte) ([]byte, error) {
	ext := officeExt.FindString(name)
	if ext == "" {
		return nil, fmt.Errorf("不支援的檔案")
	}
	dir, err := os.MkdirTemp("", "zz13-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	in, out := filepath.Join(dir, "in"+strings.ToLower(ext)), filepath.Join(dir, "out.pdf")
	if err := os.WriteFile(in, data, 0o600); err != nil {
		return nil, err
	}
	officeTurn <- struct{}{}
	defer func() { <-officeTurn }()
	ctx, stop := context.WithTimeout(context.Background(), 2*time.Minute)
	defer stop()
	c := exec.CommandContext(ctx, filepath.Join(sysDir(), `WindowsPowerShell\v1.0\powershell.exe`), "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", officeScript)
	c.Env = append(os.Environ(), "ZZ_IN="+in, "ZZ_OUT="+out)
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW}
	if msg, err := c.CombinedOutput(); err != nil {
		return nil, fmt.Errorf("%w：%s", err, msg)
	}
	return os.ReadFile(out)
}

func bindOffice(v webview2.WebView) {
	_ = v.Bind("zzOfficePdf", func(id int, name, b64 string) {
		go func() { // 轉檔要幾秒，不能卡住視窗
			var pdf string
			if data, err := base64.StdEncoding.DecodeString(b64); err == nil {
				if p, err := officePDF(name, data); err == nil {
					pdf = base64.StdEncoding.EncodeToString(p)
				}
			}
			const step = 1 << 20
			for {
				n := min(step, len(pdf))
				part := pdf[:n]
				pdf = pdf[n:]
				more := pdf != ""
				v.Dispatch(func() { v.Eval(fmt.Sprintf("window.onZZOffice&&window.onZZOffice(%d,%q,%t)", id, part, more)) })
				if !more {
					return
				}
			}
		}()
	})
}
