"""從網站的 js/festivals.js 產生手機版的節日清單 FestivalNames.java。build.sh 會自動跑。

用法：python3 gen_festivals.py 網站資料夾 輸出的 java 資料夾
"""
import json
import pathlib
import re
import sys

site, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
source = (site / "js/festivals.js").read_text(encoding="utf-8")


def table(name):
    found = re.search(r"const %s = (\{.*?\});" % name, source)
    if not found:
        sys.exit("js/festivals.js 找不到 " + name)
    return json.loads(found[1])


def method(name, names):
    lines = ["    static String %s(int m, int d) {" % name, "        switch (m * 100 + d) {"]
    for key, (short, _) in names.items():
        month, day = map(int, key.split("-"))
        lines.append("            case %d: return %s;" % (month * 100 + day, json.dumps(short, ensure_ascii=False)))
    return "\n".join(lines + ["        }", "        return null;", "    }"])


out.mkdir(parents=True, exist_ok=True)
(out / "FestivalNames.java").write_text(
    "package com.xuanyuan13.zhaizhaizai;\n\n/** 由 gen_festivals.py 產生，不要手改。要改節日請改 js/festivals.js。 */\n"
    "final class FestivalNames {\n" + method("lunar", table("LUNAR_FEST")) + "\n\n" + method("solar", table("SOLAR_FEST")) + "\n}\n",
    encoding="utf-8")
