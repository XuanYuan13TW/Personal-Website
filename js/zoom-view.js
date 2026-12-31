// 點圖看大圖：下方橫桿調大小，滑鼠滾輪、手機雙指也能縮放，放大後拖著看。返回鍵、叉叉、Esc 都是關掉大圖
// 用法：ZZZoom({ src: 小圖, large: 大圖（可省略）, alt: 名稱, cloud: 大圖載不到時給的連結 })
window.ZZZoom = (function () {
  const css = document.createElement("style");
  css.textContent = `
.info-view { width: 100vw; height: 100vh; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; background: #05080d; overflow: hidden; }
.info-view::backdrop { background: #05080d; }
.info-stage { width: 100%; height: calc(100% - 60px - env(safe-area-inset-bottom)); overflow: auto; overscroll-behavior: contain; display: flex; touch-action: pan-x pan-y; }
.info-stage img { margin: auto; flex: none; max-width: 100%; max-height: 100%; cursor: zoom-in; -webkit-tap-highlight-color: transparent; }
.info-stage.big img { max-width: none; max-height: none; cursor: zoom-out; }
.info-close { position: absolute; top: 12px; right: 12px; width: 48px; height: 48px; padding: 0; border: 1px solid #F5DEB3; background: rgba(3,11,19,.85); color: #F5DEB3; font-size: 1.5rem; line-height: 1; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.info-fail { position: absolute; left: 0; right: 0; bottom: 72px; margin: 0; text-align: center; color: #fff; }
.info-fail a { color: #F5DEB3; }
.info-zoom { position: absolute; left: 0; right: 0; bottom: 0; height: 60px; padding: 0 12px env(safe-area-inset-bottom); display: flex; align-items: center; justify-content: center; gap: 8px; background: #0b1420; border-top: 1px solid rgba(245,222,179,.3); }
.info-zoom button { flex: none; min-width: 44px; height: 44px; padding: 0; border: 1px solid rgba(245,222,179,.5); background: transparent; color: #F5DEB3; font: 700 1.3rem/1 sans-serif; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.info-zoom .info-pct { min-width: 64px; font-size: .95rem; }
.info-zoom input { flex: 0 1 420px; min-width: 0; height: 44px; margin: 0; accent-color: #F5DEB3; cursor: pointer; }`;
  document.head.append(css);
  const view = document.createElement("dialog"); view.className = "info-view";
  view.innerHTML = '<div class="info-stage"><img alt=""></div><button type="button" class="info-close" aria-label="關閉">✕</button><p class="info-fail" hidden>大圖載入失敗，<a target="_blank" rel="noopener">到雲端看原圖</a></p>' +
    '<div class="info-zoom"><button type="button" data-by="-1" aria-label="縮小">−</button><input type="range" min="100" max="400" step="1" value="100" aria-label="放大程度"><button type="button" data-by="1" aria-label="放大">+</button><button type="button" class="info-pct" aria-label="回到整張" title="回到整張">100%</button></div>';
  const put = () => document.body.append(view); if (document.body) put(); else addEventListener("DOMContentLoaded", put);
  const $ = s => view.querySelector(s), stage = $(".info-stage"), pic = stage.firstChild, fail = $(".info-fail"), bar = $(".info-zoom input"), pct = $(".info-pct");
  let now = null, k = 1, base = null;   // k 是放大倍數，1 是整張剛好看得到

  function paint() {
    if (base) bar.max = Math.round(Math.min(10, Math.max(4, pic.naturalWidth / base.w || 0)) * 100);
    bar.value = Math.round(k * 100); pct.textContent = Math.round(k * 100) + "%"; bar.setAttribute("aria-valuetext", pct.textContent);
  }
  function fit() { stage.classList.remove("big"); pic.style.width = pic.style.height = ""; k = 1; base = null; paint(); }
  // x、y 是畫面上要留在原地的那一點，沒給就用畫面中間
  function zoom(to, x, y) {
    const b = pic.getBoundingClientRect(); if (!b.width) return;
    if (!base) { base = { w: b.width, h: b.height }; paint(); }
    to = Math.min(bar.max / 100, to);
    if (to <= 1.005) return fit();
    const s = stage.getBoundingClientRect(); x ??= s.left + s.width / 2; y ??= s.top + s.height / 2;
    const px = Math.min(1, Math.max(0, (x - b.left) / b.width)), py = Math.min(1, Math.max(0, (y - b.top) / b.height)), w = base.w * to, h = base.h * to;
    pic.style.width = w + "px"; pic.style.height = h + "px"; stage.classList.add("big");
    stage.scrollTo(px * w + Math.max(0, (s.width - w) / 2) - x + s.left, py * h + Math.max(0, (s.height - h) / 2) - y + s.top);
    k = to; paint();
  }
  function show() {
    const on = !!(now && history.state && history.state.zzPic === now.key);
    document.documentElement.style.overflow = on ? "hidden" : "";
    if (!on) { if (view.open) view.close(); pic.removeAttribute("src"); return; }
    const it = now, still = () => view.open && now === it && history.state && history.state.zzPic === it.key;
    fit(); fail.hidden = true; pic.alt = it.alt || ""; pic.src = it.src; view.setAttribute("aria-label", it.alt || "看大圖");
    if (it.large) {
      const big = new Image();
      big.onload = () => { if (still()) { pic.src = big.src; paint(); } };
      big.onerror = () => { if (still() && it.cloud) { $(".info-fail a").href = it.cloud; fail.hidden = false; } };
      big.src = it.large;
    }
    if (!view.open) view.showModal();
  }

  bar.oninput = () => zoom(bar.value / 100);
  view.querySelectorAll("[data-by]").forEach(b => { b.onclick = () => zoom(k + b.dataset.by * .25); });
  pct.onclick = fit;
  // 點一下放大，再點一下縮回
  pic.onclick = e => {
    if (k > 1) return fit();
    const w = pic.getBoundingClientRect().width;
    zoom(Math.max(1.8, Math.min(pic.naturalWidth / w, 3)), e.clientX, e.clientY);
  };
  stage.addEventListener("wheel", e => { e.preventDefault(); zoom(k * Math.exp(-(e.deltaMode ? e.deltaY * 30 : e.deltaY) * .0015), e.clientX, e.clientY); }, { passive: false });
  // 手機兩指縮放
  let pinch = null, pinched = 0;
  const two = t => ({ d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 });
  stage.addEventListener("touchstart", e => { if (e.touches.length === 2) pinch = { ...two(e.touches), k }; }, { passive: true });
  stage.addEventListener("touchmove", e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault(); const t = two(e.touches); zoom(pinch.k * t.d / pinch.d, t.x, t.y);
  }, { passive: false });
  const up = e => { if (pinch && e.touches.length < 2) { pinch = null; pinched = Date.now(); } };
  stage.addEventListener("touchend", up); stage.addEventListener("touchcancel", up);
  // 電腦用滑鼠拖著看，拖完那一下不算點擊
  let drag = null;
  stage.addEventListener("pointerdown", e => { if (e.pointerType === "mouse" && e.button === 0) drag = { x: e.clientX, y: e.clientY, l: stage.scrollLeft, t: stage.scrollTop, moved: false }; });
  addEventListener("pointermove", e => {
    if (!drag || !(e.buttons & 1)) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (drag.moved) stage.scrollTo(drag.l - e.clientX + drag.x, drag.t - e.clientY + drag.y);
  });
  stage.addEventListener("click", e => { if ((drag && drag.moved) || Date.now() - pinched < 400) e.stopPropagation(); else if (e.target === stage) history.back(); drag = null; }, true);
  pic.ondragstart = () => false;
  $(".info-close").onclick = () => history.back();
  view.addEventListener("cancel", e => { e.preventDefault(); history.back(); });
  addEventListener("popstate", show);
  addEventListener("resize", () => { if (view.open) fit(); });
  if (history.state && history.state.zzPic) history.replaceState(null, "", location.href);   // 看大圖時重新整理，回到原頁

  return it => {
    now = { ...it, key: it.large || it.src };
    history.pushState({ zzPic: now.key }, "", location.href);   // 按返回鍵是關掉大圖，不是離開這頁
    show();
  };
})();
