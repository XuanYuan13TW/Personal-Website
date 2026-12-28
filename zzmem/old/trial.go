// 試用版：編譯時加 -X main.trialPage=trial.html。首頁改開試用頁，不自動更新，也不動開機自動啟動的設定，正式版不受影響。
package main

import "fmt"

var trialPage string

func homeURL() string { return siteURL + trialPage }

// 試用版的桌面精靈開 widget-trial.html
func widgetHome() string {
	if trialPage != "" {
		return siteURL + "widget-trial.html"
	}
	return siteURL + "widget.html"
}

// 從別頁回到首頁時，換回試用頁
func trialScript() string {
	return fmt.Sprintf(`if(/\/Personal-Website\/(index\.html)?$/i.test(location.pathname))location.replace(%q+location.hash);`, homeURL())
}
