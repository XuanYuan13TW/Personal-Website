// 一次跑完網站測試：node tests/run.js
// 只跑一部分：node tests/run.js 首頁        （檔名有「首頁」的）
// 測試用頁：  PAGE=trial.html node tests/run.js 首頁   （用別的頁面代替首頁）
// 指定風格：  STY=normal node tests/run.js             （normal 一般、pixel 像素）
const { spawn } = require("child_process");
const fs = require("fs"), http = require("http"), path = require("path");
const { SITE_DIR, SITE_URL, TMP } = require("./web/lib/paths");

const WEB = path.join(__dirname, "web");
const LOGS = path.join(TMP, "logs");
const PORT = new URL(SITE_URL).port;
const JOBS = +process.env.JOBS || 4;
const SLOW = /^效能_|亂點亂填|六種配色/; // 要指名才跑
const limit = name => SLOW.test(name) ? 900 : 150; // 每支最多跑幾秒
const FIRST = "全站_連結"; // 頁內連結那支要用它的結果
const BAD = /^(壞|不對)|^(x|✗) |^(.{0,12}錯誤?|ERR)[:： ]+(?!\[\]|0|無|沒有|$)|：ERR /;

const report = []; // 只列出數值、沒有自己判斷對錯的，要打開結果看

const filters = process.argv.slice(2);
const names = fs.readdirSync(WEB).filter(f => f.endsWith(".js")).map(f => f.slice(0, -3))
    .filter(n => filters.length ? filters.some(f => n.includes(f)) || (n === FIRST && filters.some(f => "全站_頁內連結位置".includes(f))) : !SLOW.test(n));

function run(name) {
    return new Promise(done => {
        const log = path.join(LOGS, name + ".txt"), out = fs.openSync(log, "w"), t0 = Date.now();
        const hook = process.env.STY ? ["-r", path.join(WEB, "lib/style-hook.js")] : [];
        const p = spawn(process.execPath, [...hook, path.join(WEB, name + ".js")], { cwd: SITE_DIR, stdio: ["ignore", out, out] });
        const timer = setTimeout(() => p.kill("SIGKILL"), limit(name) * 1000);
        p.on("close", code => {
            clearTimeout(timer); fs.closeSync(out);
            const lines = fs.readFileSync(log, "utf8").split("\n"), bad = lines.filter(l => BAD.test(l));
            const ok = code === 0 && !bad.length, judged = lines.some(l => /^OK/.test(l));
            if (ok && !judged) report.push(name);
            console.log((!ok ? "失敗 " : judged ? "通過 " : "跑完 ") + name + "（" + Math.round((Date.now() - t0) / 1000) + " 秒）");
            if (!ok) {
                if (code === null) console.log("     超過 " + limit(name) + " 秒");
                (bad.length ? bad : lines.filter(l => /Error|Cannot/.test(l))).slice(0, 3).forEach(l => console.log("     " + l.slice(0, 200)));
                console.log("     完整結果：" + log);
            }
            done(ok);
        });
    });
}

const up = () => new Promise(r => http.get(SITE_URL, x => { x.resume(); r(true); }).on("error", () => r(false)));

(async () => {
    try { require.resolve("playwright"); } catch (e) { console.error("找不到 playwright，先照 tests/README.md 安裝"); process.exit(2); }
    if (!names.length) { console.error("沒有符合的測試"); process.exit(2); }
    if (await up()) { console.error("埠號 " + PORT + " 有別的程式在用，先關掉"); process.exit(2); }
    fs.mkdirSync(LOGS, { recursive: true });
    const server = spawn(process.env.PYTHON || "python3", [path.join(WEB, "lib/server.py"), SITE_DIR, PORT, process.env.PAGE || ""], { stdio: "ignore" });
    process.on("exit", () => server.kill());
    for (let i = 0; i < 50 && !(await up()); i++) await new Promise(r => setTimeout(r, 100));

    const failed = [], queue = names.filter(n => n !== FIRST);
    if (names.includes(FIRST) && !(await run(FIRST))) failed.push(FIRST);
    await Promise.all(Array.from({ length: JOBS }, async () => {
        while (queue.length) { const n = queue.shift(); if (!(await run(n))) failed.push(n); }
    }));
    console.log("\n" + names.length + " 支，失敗 " + failed.length + " 支" + (failed.length ? "：" + failed.join("、") : ""));
    if (report.length) console.log("「跑完」的 " + report.length + " 支只列出結果，不會自己判斷對錯，請到 " + LOGS + " 看");
    process.exit(failed.length ? 1 : 0);
})();
