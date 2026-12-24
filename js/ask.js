// 網站自己的確認視窗（取代瀏覽器的 confirm，App 裡不會出現網址標題）
// 用法：if (!await zzAsk("確定刪除嗎？")) return;
(function () {
    var css = ".zz-ask{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);padding:20px}" +
        ".zz-ask>div{background:#0D1B2A;border:1px solid rgba(245,222,179,.35);border-radius:16px;padding:22px 20px 16px;width:min(320px,100%);color:#fff;box-shadow:0 12px 40px rgba(0,0,0,.5);text-align:center}" +
        ".zz-ask p{margin:0 0 6px;font-size:1.05rem;font-weight:700}.zz-ask small{display:block;color:rgba(255,255,255,.6);font-size:.82rem;margin-bottom:14px}" +
        ".zz-ask .r{display:flex;gap:10px;margin-top:14px}.zz-ask button{flex:1;padding:.65rem;border-radius:10px;font:inherit;font-size:.95rem;cursor:pointer;border:1px solid rgba(245,222,179,.4);background:transparent;color:#F5DEB3}" +
        ".zz-ask button.ok{background:#e74c3c;border-color:#e74c3c;color:#fff;font-weight:700}";
    window.zzAsk = function (msg, sub, okText) {
        return new Promise(function (done) {
            if (!document.getElementById("zzAskCss")) { var s = document.createElement("style"); s.id = "zzAskCss"; s.textContent = css; document.head.appendChild(s); }
            var w = document.createElement("div"); w.className = "zz-ask"; w.setAttribute("role", "dialog"); w.setAttribute("aria-modal", "true");
            w.innerHTML = '<div><p></p><small></small><div class="r"><button type="button" class="no">取消</button><button type="button" class="ok"></button></div></div>';
            w.querySelector("p").textContent = msg;
            var sm = w.querySelector("small"); if (sub) sm.textContent = sub; else sm.remove();
            w.querySelector(".ok").textContent = okText || "刪除";
            function end(v) { w.remove(); document.removeEventListener("keydown", key); done(v); }
            function key(e) { if (e.key === "Escape") end(false); }   // Enter 交給目前選到的按鈕，預設是「取消」
            w.querySelector(".no").onclick = function () { end(false); };
            w.querySelector(".ok").onclick = function () { end(true); };
            w.onclick = function (e) { if (e.target === w) end(false); };
            document.addEventListener("keydown", key);
            document.body.appendChild(w);
            w.querySelector(".no").focus();
        });
    };
})();

// 存資料，存不進去就提示（空間滿了，或瀏覽器擋住）。用法：zzStore("鍵", 物件或文字)，回傳有沒有存成功
(function () {
    var last = 0;
    window.zzStore = function (key, value) {
        try {
            localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
            return true;
        } catch (e) {
            if (Date.now() - last > 6000) {   // 打字時每個字都會存，不要一直跳
                last = Date.now();
                var d = document.createElement("div");
                d.className = "zz-say"; d.setAttribute("role", "alert");
                d.textContent = e && /quota/i.test(e.name) ? "儲存空間滿了，剛剛的內容沒有存到。到「隨手筆記」刪掉幾頁手寫筆記，再存一次。" : "瀏覽器擋住存檔，關掉頁面後內容會不見。請檢查無痕模式或 Cookie 設定。";
                d.style.cssText = "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:99999;width:max-content;max-width:86vw;box-sizing:border-box;padding:.8rem 1.1rem;background:#8e1f1f;color:#fff;font-size:.95rem;line-height:1.5;text-align:center";
                document.body.appendChild(d);
                setTimeout(function () { d.remove(); }, 6000);
            }
            return false;
        }
    };
})();
