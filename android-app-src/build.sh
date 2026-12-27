#!/usr/bin/env bash
# 宅宅仔十三 手機版：不用 Gradle 的命令列建置（Linux）
# 需要：javac、aapt2（apktool 內附）、dalvik-exchange、zipalign、apksigner、keytool
set -euo pipefail
SDK=${SDK:-$HOME/sdk}
AAPT2=${AAPT2:-$SDK/apktool/prebuilt/linux/aapt2_64}
FW=${FW:-$SDK/apktool/brut/androlib/android-framework.jar}
ANDROID_JAR=${ANDROID_JAR:-$SDK/android.jar}
KS=${KS:-$SDK/zhaizhaizai13.jks}
# 簽章密碼不放在公開檔案：先看環境變數 KS_PASS，沒有就讀金鑰旁邊的同名 .pass 檔
KS_PASS_FILE=${KS_PASS_FILE:-${KS%.jks}.pass}
if [ -z "${KS_PASS:-}" ] && [ -f "$KS_PASS_FILE" ]; then KS_PASS=$(tr -d '\r\n' < "$KS_PASS_FILE"); fi
[ -n "${KS_PASS:-}" ] || { echo "找不到簽章密碼：設定 KS_PASS，或把密碼放進 $KS_PASS_FILE"; exit 1; }
export KS_PASS
VCODE=${VCODE:-1}; VNAME=${VNAME:-1.0}
OUT=build
SITE=${SITE:-..}
rm -rf $OUT && mkdir -p $OUT/cls $OUT/gen assets
cp "$SITE/js/tw-holidays.js" assets/tw-holidays.js   # 小工具的連假資料跟網站同一份
python3 gen_themes.py res $OUT/res $OUT/gen/com/xuanyuan13/zhaizhaizai   # 各配色的小工具版面
# TRIAL=1：試用版。套件名稱多 .trial，跟正式版並存
PKG=()
if [ "${TRIAL:-}" = 1 ]; then
  # 資源表的套件名稱要一起改，不然程式用名稱找不到版面（配色、月曆格子、天氣每日預報）
  PKG=(--rename-manifest-package com.xuanyuan13.zhaizhaizai.trial --rename-resources-package com.xuanyuan13.zhaizhaizai.trial)
  sed -i 's|<string name="app_name">[^<]*|<string name="app_name">十三試用版|' $OUT/res/values/strings.xml
fi
python3 gen_festivals.py "$SITE" $OUT/gen/com/xuanyuan13/zhaizhaizai   # 節日名稱跟網站同一份
"$AAPT2" compile --dir $OUT/res -o $OUT/res.zip
"$AAPT2" link -o $OUT/base.apk -I "$FW" --manifest AndroidManifest.xml \
  "${PKG[@]}" --min-sdk-version 24 --target-sdk-version 34 --version-code $VCODE --version-name "$VNAME" -A assets --java $OUT/gen $OUT/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" -d $OUT/cls $(find src $OUT/gen -name '*.java') 2>&1 | grep -v "warning\|^Picked up\|^Note" || true
[ -f $OUT/cls/com/xuanyuan13/zhaizhaizai/MainActivity.class ] || { echo "Java 編譯失敗"; exit 1; }
(cd $OUT/cls && zip -q -r ../classes.jar .)
dalvik-exchange --dex --min-sdk-version=24 --output=$OUT/classes.dex $OUT/classes.jar
cp $OUT/base.apk $OUT/unsigned.apk && zip -q -j $OUT/unsigned.apk $OUT/classes.dex
zipalign -f -p 4 $OUT/unsigned.apk $OUT/aligned.apk
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass:env KS_PASS -keypass:env KS_PASS \
  -alias zz13 -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=ZhaiZhaiZai13"
apksigner sign --ks "$KS" --ks-pass env:KS_PASS --ks-key-alias zz13 --min-sdk-version 24 \
  --out $OUT/ZhaiZhaiZai13.apk $OUT/aligned.apk
echo "完成：$OUT/ZhaiZhaiZai13.apk"
