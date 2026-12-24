#!/usr/bin/env bash
# 宅宅仔十三 手機版：不用 Gradle 的命令列建置（Linux）
# 需要：javac、aapt2（apktool 內附）、dalvik-exchange、zipalign、apksigner、keytool
set -euo pipefail
SDK=${SDK:-$HOME/sdk}
AAPT2=${AAPT2:-$SDK/apktool/prebuilt/linux/aapt2_64}
FW=${FW:-$SDK/apktool/brut/androlib/android-framework.jar}
ANDROID_JAR=${ANDROID_JAR:-$SDK/android.jar}
KS=${KS:-$SDK/zhaizhaizai13.jks}
VCODE=${VCODE:-1}; VNAME=${VNAME:-1.0}
OUT=build
SITE=${SITE:-..}
rm -rf $OUT && mkdir -p $OUT/cls $OUT/gen assets
cp "$SITE/js/tw-holidays.js" assets/tw-holidays.js   # 小工具的連假資料跟網站同一份
python3 gen_themes.py res $OUT/res $OUT/gen/com/xuanyuan13/zhaizhaizai   # 各配色的小工具版面
"$AAPT2" compile --dir $OUT/res -o $OUT/res.zip
"$AAPT2" link -o $OUT/base.apk -I "$FW" --manifest AndroidManifest.xml \
  --min-sdk-version 24 --target-sdk-version 34 --version-code $VCODE --version-name "$VNAME" -A assets --java $OUT/gen $OUT/res.zip
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" -d $OUT/cls $(find src $OUT/gen -name '*.java') 2>&1 | grep -v "warning\|^Picked up\|^Note" || true
[ -f $OUT/cls/com/xuanyuan13/zhaizhaizai/MainActivity.class ] || { echo "Java 編譯失敗"; exit 1; }
(cd $OUT/cls && zip -q -r ../classes.jar .)
dalvik-exchange --dex --min-sdk-version=24 --output=$OUT/classes.dex $OUT/classes.jar
cp $OUT/base.apk $OUT/unsigned.apk && zip -q -j $OUT/unsigned.apk $OUT/classes.dex
zipalign -f -p 4 $OUT/unsigned.apk $OUT/aligned.apk
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass zhaizhaizai13 -keypass zhaizhaizai13 \
  -alias zz13 -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=ZhaiZhaiZai13"
apksigner sign --ks "$KS" --ks-pass pass:zhaizhaizai13 --ks-key-alias zz13 --min-sdk-version 24 \
  --out $OUT/ZhaiZhaiZai13.apk $OUT/aligned.apk
echo "完成：$OUT/ZhaiZhaiZai13.apk"
