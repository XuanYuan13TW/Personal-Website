package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func TestOfficeScript(t *testing.T) {
	f := filepath.Join(t.TempDir(), "s.ps1")
	os.WriteFile(f, []byte(officeScript), 0o600)
	o, err := exec.Command("powershell", "-NoProfile", "-Command", "$e=$null;[void][Management.Automation.Language.Parser]::ParseFile('"+f+"',[ref]$null,[ref]$e);$e.Count").CombinedOutput()
	if err != nil || strings.TrimSpace(string(o)) != "0" { t.Fatal(string(o), err) }
	for _, n := range []string{"a.docx", "a.xlsx"} {
		st := time.Now(); _, err := officePDF(n, []byte("x")); fmt.Println(n, time.Since(st), err)
		if err == nil { t.Fatal("沒有 Office 卻成功") }
	}
	if _, err := officePDF("a.exe", nil); err == nil { t.Fatal("exe") }
	m, _ := filepath.Glob(filepath.Join(os.TempDir(), "zz13-*")); if len(m) > 0 { t.Fatal("暫存沒清", m) }
}

func TestOfficeBind(t *testing.T) {
	runtime.LockOSThread()
	v := newView("t", 600, 400, "")
	if v == nil { t.Fatal("no view") }
	got := make(chan string, 1)
	v.Bind("report", func(s string) { got <- s; v.Dispatch(func() { v.Terminate() }) })
	bindOffice(v)
	v.SetHtml(`<script>let n=0;setInterval(()=>n++,100);window.onZZOffice=(id,p,m)=>report(id+"|"+p+"|"+m+"|ticks "+(n>5));setTimeout(()=>zzOfficePdf(7,"a.docx","eA=="),500)</script>`)
	go func() { time.Sleep(90 * time.Second); select { case got <- "timeout": default: }; v.Dispatch(func() { v.Terminate() }) }()
	v.Run()
	s := <-got; fmt.Println(s)
	if !strings.HasPrefix(s, "7||false") { t.Fatal(s) }
}
