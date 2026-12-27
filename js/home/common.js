// 首頁共用：動畫模式、捲動時暫停。其他 js/home/ 的檔案都要用，要最先載入
// 動畫畫布捲出畫面就暫停，回到畫面再繼續，捲動時手機比較順
// 手指捲動時也先暫停動畫，停下來 0.2 秒後再繼續，讓捲動優先
// 首頁動畫：plain 基本（預設，作者 要求，2026-12-24 刪掉 still 無動畫）、tingni 霆霓一瞬、shihai 時海無涯，存 localStorage zzAnim
const ZZ_ANIM = (function () { try { const v = localStorage.getItem("zzAnim"); return v === "shihai" || v === "tingni" ? v : "plain"; } catch (e) { return "plain"; } })();
// 純色、無動畫或電腦版桌布模式：畫布只畫一張靜態畫面，人群幽靈不動
const ZZ_STILL = ZZ_ANIM === "still" || ZZ_ANIM === "plain" || !!window.__zzWallpaper;
if (ZZ_STILL) document.documentElement.classList.add("zz-still");
if (ZZ_ANIM === "plain") document.documentElement.classList.add("zz-plain");
// 霆霓一瞬、時海無涯改像素風（作者 2026-12-24 要求）：畫布用 1/4 解析度放大、大樓對齊格子、人影縮成小圖放大
const ZZ_PXS = !window.ZZStyle || ZZStyle.current === "pixel";   // 像素風格（一般風格用原本平滑的動畫）
const ZZ_PIX = ZZ_PXS && (ZZ_ANIM === "tingni" || ZZ_ANIM === "shihai");
const ZZ_PX = 4;
if (ZZ_PIX) document.documentElement.classList.add("zz-pix");
let scrolling = false, scrollTimer = 0, zzPaused = 0, pauseAt = 0;   // zzPaused：暫停的總時間，動畫接著原本的進度播
const resumers = [];
window.addEventListener("scroll", () => {
    if (!scrolling) { scrolling = true; pauseAt = performance.now(); document.documentElement.classList.add("is-scrolling"); }
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
        scrolling = false; zzPaused += performance.now() - pauseAt; document.documentElement.classList.remove("is-scrolling");
        resumers.forEach(r => r());
    }, 200);
}, { passive: true });
function pauseOffscreen(el) {
    let visible = true, waiting = null;
    const resume = () => { if (visible && !scrolling && waiting) { const f = waiting; waiting = null; requestAnimationFrame(f); } };
    resumers.push(resume);
    if ("IntersectionObserver" in window) new IntersectionObserver(es => {
        visible = es[es.length - 1].isIntersecting; resume();
    }).observe(el);
    return fn => { if (visible && !scrolling) requestAnimationFrame(fn); else waiting = fn; };
}
window.addEventListener("load", function () {
    document.body.classList.add("fade-in-active");
});
