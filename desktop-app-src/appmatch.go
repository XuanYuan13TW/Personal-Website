// 認出其他程式的檔名，不碰系統呼叫。
package main

import (
	"path/filepath"
	"strings"
)

// 檔案 file 是不是程式 name，回傳 .exe 或 .lnk，不是就空白。
// 認得「十三震天響.exe」「十三震天響 (1).exe」「十三震天響.exe - 捷徑.lnk」，不認「_試用」「_更新中」這種
func matchApp(file, name string) string {
	ext := strings.ToLower(filepath.Ext(file))
	rest, ok := strings.CutPrefix(file[:len(file)-len(ext)], name)
	if !ok || ext != ".exe" && ext != ".lnk" {
		return ""
	}
	if ext == ".lnk" {
		rest = strings.TrimPrefix(rest, ".exe")
		for _, s := range []string{" - 捷徑", " - Shortcut"} {
			rest = strings.TrimPrefix(rest, s)
		}
	}
	rest = strings.TrimSpace(rest)
	if rest == "" || strings.HasPrefix(rest, "(") && strings.HasSuffix(rest, ")") && strings.Trim(rest, "()0123456789") == "" {
		return ext
	}
	return ""
}

// 開機啟動的內容 "C:\…\十三震天響.exe" --tray 取出檔案位置
func quotedPath(s string) string {
	if t, ok := strings.CutPrefix(s, `"`); ok {
		p, _, _ := strings.Cut(t, `"`)
		return p
	}
	return s
}
