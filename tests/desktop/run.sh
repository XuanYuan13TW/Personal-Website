#!/usr/bin/env bash
# 電腦版的邏輯測試，在 Linux 就能跑：bash tests/desktop/run.sh
# 直接拿 desktop-app-src/ 的原始碼，碰到 Windows 的部分換成替身
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); SRC=$HERE/../../desktop-app-src
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
cp -r "$HERE"/{logic,track,update} "$T/"
fail=0

echo "== 使用時間、倒數關機、螢幕挑選、快捷鍵、電腦監控的換算、停班停課公告"
cp "$SRC"/{usagelog,offstep,screenpick,hotkey,hwparse,superio,dayoffparse}.go "$T/logic/"
(cd "$T/logic" && printf 'module logic\ngo 1.24\n' > go.mod && go test ./...) || fail=1

echo "== 背景記錄的啟動和交接"
cp "$SRC/usagelog.go" "$T/track/"
(cd "$T/track" && printf 'module trk\ngo 1.24\n' > go.mod && python3 extract.py "$SRC/usage.go" && go test ./...) || fail=1

echo "== 自動更新"
# Linux 要有執行權限才能試開新版
sed -e 's#"golang.org/x/sys/windows"#"upd/windows"#' -e 's#os.Create(tmp)#os.OpenFile(tmp, os.O_CREATE|os.O_RDWR|os.O_TRUNC, 0o755)#' "$SRC/update.go" > "$T/update/update.go"
(cd "$T/update" && printf 'module upd\ngo 1.24\n' > go.mod && go build -o upd . && ./upd | tee out.txt && ! grep -qE '^false|對 false|一樣 false|回來 false|回舊版 false|不動 false|不開 false|舊檔 false|沒通知|鎖放錯 [1-9]' out.txt && grep -q '三個同時更新 已換檔 已換檔 已換檔' out.txt) || fail=1

[ $fail = 0 ] && echo "全部通過" || { echo "有測試失敗"; exit 1; }
