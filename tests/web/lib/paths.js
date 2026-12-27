// 每支測試共用的路徑。要改網址、網站位置或截圖資料夾，改這裡
const fs = require("fs"),
  path = require("path"),
  os = require("os");

const SITE_DIR = path.resolve(__dirname, "../../..");
const SITE_URL = "http://localhost:8813/";
const TMP = process.env.TEST_TMP || path.join(os.tmpdir(), "zz13-tests");
fs.mkdirSync(TMP, { recursive: true });

module.exports = { SITE_DIR, SITE_URL, TMP };
