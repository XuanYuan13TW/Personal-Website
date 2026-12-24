// 宅宅仔十三 意見回饋收件程式（貼到 Google 試算表的「擴充功能 → Apps Script」）
// 部署：部署 → 新增部署作業 → 類型選「網頁應用程式」
//      執行身分：我　　誰可以存取：所有人
// 回饋者不用登入，這裡也不記錄 IP、帳號或信箱，只存送出時間、類型、內容、頁面。

const SHEET_NAME = "回饋";
// 獨立專案（不是從試算表「擴充功能」開的）要填試算表 ID，從試算表網址 /d/ 後面那段複製
const SHEET_ID = "";
const MAX_LEN = 3000;

function doPost(e) {
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    if (d.hp) return out({ ok: true });              // 機器人才會填的隱藏欄位，直接丟掉
    const text = String(d.text || "").trim().slice(0, MAX_LEN);
    if (!text) return out({ ok: false, msg: "內容是空的" });
    const type = ["問題回報", "功能建議", "其他"].indexOf(d.type) >= 0 ? d.type : "其他";
    const page = String(d.page || "").slice(0, 200);
    const env = String(d.env || "").slice(0, 300);

    // 簡單防洗版：整個收件程式每分鐘最多 20 則
    const cache = CacheService.getScriptCache();
    const n = Number(cache.get("n") || 0);
    if (n >= 20) return out({ ok: false, msg: "目前送出的人太多，請稍後再試" });
    cache.put("n", String(n + 1), 60);

    const ss = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(SHEET_NAME);
    if (!sh) {
      sh = ss.insertSheet(SHEET_NAME);
      sh.appendRow(["時間", "類型", "內容", "頁面", "裝置資訊（回饋者自己勾選才有）", "處理狀態"]);
      sh.setFrozenRows(1);
    }
    // 開頭是 = + - @ 的內容前面加 '，避免被試算表當成公式
    const safe = s => /^[=+\-@]/.test(s) ? "'" + s : s;
    sh.appendRow([new Date(), type, safe(text), safe(page), safe(env), ""]);
    return out({ ok: true });
  } catch (err) {
    return out({ ok: false, msg: "伺服器錯誤" });
  }
}

function doGet() {
  return out({ ok: true, msg: "意見回饋收件程式正常運作" });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
