// 只在手機 App 裡作用。App 的內建瀏覽器不會下載網頁產生的檔案（blob、data），複製也常被擋，
// 這裡接手：下載改存到手機（圖片在相簿「宅十三助手」，其他檔案在「下載/宅十三助手」），複製失敗就換另一種做法。
(function () {
    var app = window.ZZ13App;
    if (!app) return;

    function say(text) {
        var d = document.createElement("div");
        d.textContent = text;
        d.setAttribute("role", "status");
        d.style.cssText = "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:99999;max-width:86vw;padding:.7rem 1.1rem;background:#F5DEB3;color:#1b1b1b;font-size:.95rem;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.45)";
        document.body.appendChild(d);
        setTimeout(function () { d.remove(); }, 3500);
    }

    function base64(blob) {
        return new Promise(function (done, fail) {
            var r = new FileReader();
            r.onload = function () { done(String(r.result).split(",")[1] || ""); };
            r.onerror = fail;
            r.readAsDataURL(blob);
        });
    }

    function save(href, name) {
        say("儲存中…");
        return fetch(href).then(function (r) { return r.blob(); }).then(async function (blob) {
            if (app.fileBegin) {
                var id = app.fileBegin(name, blob.type || "");
                if (!id) return say("存檔失敗，手機空間不夠或系統版本太舊");
                // 分段傳給 App，大檔案才不會塞爆記憶體。每段是 3 的倍數，編碼後才接得起來
                var step = 3 * 256 * 1024;
                for (var i = 0; i < blob.size; i += step) {
                    if (!app.fileChunk(id, await base64(blob.slice(i, i + step)))) return say("存檔失敗，請再試一次");
                }
                var path = app.fileEnd(id);
                return say(path ? "已存到 " + path : "存檔失敗，請再試一次");
            }
            // 舊版 App 只會存 PNG
            if (blob.type === "image/png" && app.saveImage && app.saveImage(await base64(blob), name)) return say("已存到相簿「宅十三助手」");
            say("請先更新 App，才能存這種檔案");
        }).catch(function () { say("存檔失敗，請再試一次"); });
    }

    function take(a) {
        if (!a.hasAttribute("download") || !/^(blob|data):/i.test(a.href)) return false;
        save(a.href, a.download || "檔案");
        return true;
    }
    var click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (!take(this)) click.call(this); };
    document.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest("a[download]");
        if (a && take(a)) e.preventDefault();
    }, true);

    if (navigator.clipboard && navigator.clipboard.writeText) {
        var write = navigator.clipboard.writeText.bind(navigator.clipboard);
        navigator.clipboard.writeText = function (text) {
            return write(text).catch(function (err) {
                var t = document.createElement("textarea"), back = document.activeElement;
                t.value = text; t.style.cssText = "position:fixed;top:0;left:0;opacity:0";
                document.body.appendChild(t); t.select();
                var ok = document.execCommand("copy");
                t.remove(); if (back && back.focus) back.focus({ preventScroll: true });
                if (!ok) throw err;
            });
        };
    }
})();
