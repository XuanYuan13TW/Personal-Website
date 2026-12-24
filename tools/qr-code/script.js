/* ══════════════════════════════════════════
   QR碼產生與解析工具 — script.js
   ══════════════════════════════════════════ */

// ── State ──
let qrCode = null;
let logoDataUrl = null;
let currentType = 'url';
let cameraStream = null;
let cameraReader = null;
let cameraActive = false;

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initTypeSelector();
    updateQR();
    // 首頁「QR 掃描」按鈕帶 #scan：直接切到掃描並開相機
    if (location.hash === '#scan') {
        const b = document.querySelector('.tab-btn[data-tab="scan"]');
        if (b) { b.click(); toggleCamera(); }
    }
});

// ══════════════════════════════════
//  Tab Navigation
// ══════════════════════════════════
function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
            if (btn.dataset.tab !== 'scan' && cameraActive) stopCamera();
        });
    });
}

// ══════════════════════════════════
//  Content Type Selector
// ══════════════════════════════════
function initTypeSelector() {
    document.querySelectorAll('.type-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.input-form').forEach(f => f.classList.remove('active'));
            btn.classList.add('active');
            currentType = btn.dataset.type;
            document.getElementById('form-' + currentType).classList.add('active');
            updateQR();
        });
    });
}

// ══════════════════════════════════
//  Content Data Builders
// ══════════════════════════════════
function getContentData() {
    switch (currentType) {
        case 'url':
            return val('f-url');
        case 'text':
            return val('f-text');
        case 'wifi': {
            const ssid = val('f-wifi-ssid');
            const pass = val('f-wifi-pass');
            const enc = val('f-wifi-enc');
            if (!ssid) return '';
            return `WIFI:T:${enc};S:${escWifi(ssid)};P:${escWifi(pass)};;`;
        }
        case 'vcard': {
            const ln = val('f-vc-ln'), fn = val('f-vc-fn');
            if (!ln && !fn) return '';
            let v = 'BEGIN:VCARD\nVERSION:3.0\n';
            // 中文姓名連在一起寫「姓名」，英文姓名寫「名 姓」
            const full = /[\u3400-\u9fff]/.test(ln + fn) ? ln + fn : (fn + ' ' + ln).trim();
            v += `N:${escCard(ln)};${escCard(fn)};;;\n`;
            v += `FN:${escCard(full)}\n`;
            if (val('f-vc-org')) v += `ORG:${escCard(val('f-vc-org'))}\n`;
            if (val('f-vc-email')) v += `EMAIL:${val('f-vc-email')}\n`;
            if (val('f-vc-tel')) v += `TEL:${val('f-vc-tel')}\n`;
            if (val('f-vc-addr')) v += `ADR:;;${escCard(val('f-vc-addr'))};;;;\n`;
            if (val('f-vc-url')) v += `URL:${val('f-vc-url')}\n`;
            v += 'END:VCARD';
            return v;
        }
        case 'calendar': {
            const title = val('f-cal-title');
            if (!title) return '';
            const sd = val('f-cal-sd'), st = val('f-cal-st');
            const ed = val('f-cal-ed'), et = val('f-cal-et');
            let v = 'BEGIN:VEVENT\n';
            v += `SUMMARY:${escCard(title)}\n`;
            if (sd) v += `DTSTART:${icalDate(sd, st)}\n`;
            if (ed) v += `DTEND:${icalDate(ed, et)}\n`;
            if (val('f-cal-loc')) v += `LOCATION:${escCard(val('f-cal-loc'))}\n`;
            if (val('f-cal-desc')) v += `DESCRIPTION:${escCard(val('f-cal-desc'))}\n`;
            v += 'END:VEVENT';
            return v;
        }
        case 'sms': {
            const tel = val('f-sms-tel'), msg = val('f-sms-msg');
            if (!tel) return '';
            return msg ? `SMSTO:${tel}:${msg}` : `SMSTO:${tel}`;
        }
        case 'phone':
            return val('f-phone') ? `tel:${val('f-phone')}` : '';
        case 'email': {
            const addr = val('f-email-addr');
            if (!addr) return '';
            const subj = val('f-email-subj');
            const body = val('f-email-body');
            let url = `mailto:${addr}`;
            const params = [];
            if (subj) params.push('subject=' + encodeURIComponent(subj));
            if (body) params.push('body=' + encodeURIComponent(body));
            if (params.length) url += '?' + params.join('&');
            return url;
        }
        default:
            return '';
    }
}

function val(id) { return document.getElementById(id).value.trim(); }

// 名片和行事曆格式裡，反斜線、逗號、分號、換行要跳脫，不然內容會被切斷
function escCard(s) { return s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n'); }

// QR 套件只取每個字的最低 8 位元，中文會變亂碼，所以先轉成 UTF-8 再交給套件
function toUtf8(s) {
    let out = '';
    new TextEncoder().encode(s).forEach(b => { out += String.fromCharCode(b); });
    return out;
}

function escWifi(s) {
    return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/:/g, '\\:').replace(/,/g, '\\,').replace(/"/g, '\\"');
}

function icalDate(date, time) {
    const d = date.replace(/-/g, '');
    if (time) return d + 'T' + time.replace(/:/g, '') + '00';
    return d;
}

// ══════════════════════════════════
//  QR Code Generation
// ══════════════════════════════════
function getQROptions() {
    const data = getContentData() || ' ';
    const size = parseInt(document.getElementById('s-size').value);
    const margin = parseInt(document.getElementById('s-margin').value);
    const fgColor = document.getElementById('s-fg').value;
    const bgColor = document.getElementById('s-bg').value;
    const transparent = document.getElementById('s-transparent').checked;
    const ec = document.getElementById('s-ec').value;
    const dotType = document.getElementById('s-dot').value;
    const csqType = document.getElementById('s-csq').value;
    const csqColor = document.getElementById('s-csq-color').value;
    const cdotType = document.getElementById('s-cdot').value;
    const cdotColor = document.getElementById('s-cdot-color').value;
    const logoSize = parseFloat(document.getElementById('s-logo-size').value);
    const logoMargin = parseInt(document.getElementById('s-logo-margin').value);

    const opts = {
        width: size,
        height: size,
        data: toUtf8(data),
        margin: margin,
        qrOptions: {
            errorCorrectionLevel: ec
        },
        dotsOptions: {
            color: fgColor,
            type: dotType
        },
        backgroundOptions: {
            color: transparent ? 'rgba(0,0,0,0)' : bgColor
        },
        cornersSquareOptions: {
            color: csqColor
        },
        cornersDotOptions: {
            color: cdotColor
        }
    };

    if (csqType) opts.cornersSquareOptions.type = csqType;
    if (cdotType) opts.cornersDotOptions.type = cdotType;

    if (logoDataUrl) {
        opts.image = logoDataUrl;
        opts.imageOptions = {
            crossOrigin: 'anonymous',
            margin: logoMargin,
            imageSize: logoSize,
            hideBackgroundDots: true
        };
    }

    return opts;
}

function updateQR() {
    const container = document.getElementById('qr-preview');
    const data = getContentData();

    if (!data || !data.trim()) {
        container.innerHTML = '<div class="qr-placeholder">請輸入內容</div>';
        qrCode = null;
        return;
    }

    const opts = getQROptions();

    try {
        if (!qrCode) {
            container.innerHTML = '';
            qrCode = new QRCodeStyling(opts);
            qrCode.append(container);
        } else {
            qrCode.update(opts);
        }
    } catch (e) {   // 超過 QR 碼容量，套件會丟出錯誤
        container.innerHTML = '<div class="qr-placeholder">內容太長，QR 碼放不下。請縮短內容，或把容錯率調低。</div>';
        qrCode = null;
    }
}

// ── Settings Handlers ──
function onSizeChange() {
    document.getElementById('v-size').textContent = document.getElementById('s-size').value;
    updateQR();
}

function onMarginChange() {
    document.getElementById('v-margin').textContent = document.getElementById('s-margin').value;
    updateQR();
}

function onLogoSizeChange() {
    document.getElementById('v-logo-size').textContent = document.getElementById('s-logo-size').value;
    updateQR();
}

function onLogoMarginChange() {
    document.getElementById('v-logo-margin').textContent = document.getElementById('s-logo-margin').value;
    updateQR();
}

function onLogoChange(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
        logoDataUrl = e.target.result;
        document.getElementById('s-ec').value = 'H';
        updateQR();
        toast('Logo 已載入，容錯率已自動提高至 H', 'success');
    };
    reader.readAsDataURL(file);
}

function removeLogo() {
    logoDataUrl = null;
    document.getElementById('s-logo').value = '';
    updateQR();
    toast('Logo 已移除', 'success');
}

// ══════════════════════════════════
//  Download
// ══════════════════════════════════
function downloadQR(ext) {
    if (!qrCode) { toast('請先產生 QR 碼', 'warning'); return; }
    const name = document.getElementById('dl-filename').value.trim() || 'qrcode';
    qrCode.download({ name: name, extension: ext });
}

// ══════════════════════════════════
//  Scanning — Camera
// ══════════════════════════════════
let cameraOpening = false;
async function toggleCamera() {
    if (cameraActive) { stopCamera(); return; }
    if (cameraOpening) return;   // 連按兩下會開兩次相機，其中一個關不掉
    cameraOpening = true;
    const video = document.getElementById('camera-video');
    const btn = document.getElementById('btn-camera');
    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, advanced: [{ focusMode: 'continuous' }] }
        });
        video.srcObject = cameraStream;
        video.style.display = 'block';
        await video.play();
        cameraActive = true;
        btn.textContent = '⏹ 停止掃描';
        scanCameraFrame();
    } catch (err) {
        stopCamera();
        toast('無法開啟相機：' + err.message, 'warning');
    }
    cameraOpening = false;
}

function stopCamera() {
    cameraActive = false;
    const video = document.getElementById('camera-video');
    const btn = document.getElementById('btn-camera');
    if (cameraStream) {
        cameraStream.getTracks().forEach(t => t.stop());
        cameraStream = null;
    }
    video.style.display = 'none';
    video.srcObject = null;
    btn.textContent = '📷 開啟相機掃描';
}

// 掃描用的解碼：手機原生偵測器 → ZXing（含反白）→ jsQR，整張和中間放大各試一次
let nativeDetector = null;
try {
    if ('BarcodeDetector' in window) nativeDetector = new BarcodeDetector({ formats: ['qr_code'] });
} catch (e) { nativeDetector = null; }

function zxingDecode(canvas) {
    if (typeof ZXing === 'undefined') return null;
    const hints = new Map();
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.QR_CODE]);
    const src = new ZXing.HTMLCanvasElementLuminanceSource(canvas);
    for (const lum of [src, src.invert()]) {
        for (const Bin of [ZXing.HybridBinarizer, ZXing.GlobalHistogramBinarizer]) {
            try { return new ZXing.QRCodeReader().decode(new ZXing.BinaryBitmap(new Bin(lum)), hints).getText(); } catch (e) { }
        }
    }
    return null;
}

function jsqrDecode(canvas) {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const r = jsQR(d.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });
    return r && r.data ? r.data : null;
}

// 把來源畫到指定大小的畫布：crop 是取中間多少比例（1 = 整張）
function frameCanvas(src, sw, sh, crop, max, filter) {
    const cw = sw * crop, ch = sh * crop, k = Math.min(1, max / Math.max(cw, ch));
    const c = document.createElement('canvas');
    c.width = Math.round(cw * k); c.height = Math.round(ch * k);
    const x = c.getContext('2d', { willReadFrequently: true });
    if (filter) x.filter = filter;   // 拉高對比，模糊或螢幕翻拍的 QR 碼比較認得出來
    x.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
    return c;
}

// 模糊時縮小反而比較好認，所以也試小尺寸和高對比
const SCAN_VARIANTS = [[1, 900], [0.6, 900], [1, 500, 'grayscale(1) contrast(2.5)'], [0.6, 450, 'grayscale(1) contrast(2.5)'], [0.6, 300, 'grayscale(1) contrast(4)'], [1, 1400]];
let scanTurn = 0;

// 相機每一格只試兩種做法輪流換，手機才不會卡；圖片檔就全部試
function decodeSource(src, sw, sh, quick) {
    const list = quick ? [SCAN_VARIANTS[scanTurn++ % SCAN_VARIANTS.length], SCAN_VARIANTS[scanTurn++ % SCAN_VARIANTS.length]] : SCAN_VARIANTS;
    for (const [crop, max, f] of list) {
        const c = frameCanvas(src, sw, sh, crop, max, f);
        const t = zxingDecode(c) || jsqrDecode(c);
        if (t) return t;
    }
    return null;
}

let scanBusy = false, lastScan = 0;
async function scanCameraFrame() {
    if (!cameraActive) return;
    const video = document.getElementById('camera-video');
    const now = performance.now();
    if (video.readyState !== video.HAVE_ENOUGH_DATA || scanBusy || now - lastScan < 180) {
        requestAnimationFrame(scanCameraFrame);
        return;
    }
    scanBusy = true; lastScan = now;
    let text = null;
    try {
        if (nativeDetector) {
            const codes = await nativeDetector.detect(video);
            if (codes && codes.length) text = codes[0].rawValue;
        }
        if (!text) text = decodeSource(video, video.videoWidth, video.videoHeight, true);
    } catch (e) { }
    scanBusy = false;
    if (text && cameraActive) {
        showScanResult(text);
        stopCamera();
        return;
    }
    requestAnimationFrame(scanCameraFrame);
}

// ══════════════════════════════════
//  Scanning — File
// ══════════════════════════════════
function scanFile(event) {
    const file = event.target.files[0];
    event.target.value = '';   // 清掉才能再選同一張圖
    if (!file) return;
    decodeFromBlob(file);
}

// ══════════════════════════════════
//  Scanning — Clipboard
// ══════════════════════════════════
async function scanClipboard() {
    try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
            for (const type of item.types) {
                if (type.startsWith('image/')) {
                    const blob = await item.getType(type);
                    decodeFromBlob(blob);
                    return;
                }
            }
        }
        toast('剪貼簿中沒有圖片', 'warning');
    } catch (err) {
        toast('讀取剪貼簿失敗：' + err.message, 'warning');
    }
}

// ══════════════════════════════════
//  Scanning — Shared Decoder
// ══════════════════════════════════
function decodeFromBlob(blob) {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = async function () {
        let text = null;
        try {
            if (nativeDetector) { const codes = await nativeDetector.detect(img); if (codes && codes.length) text = codes[0].rawValue; }
        } catch (e) { }
        if (!text) text = decodeSource(img, img.naturalWidth, img.naturalHeight);
        URL.revokeObjectURL(url);
        if (text) showScanResult(text);
        else toast('未偵測到 QR 碼', 'warning');
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('圖片讀取失敗', 'warning'); };
    img.src = url;
}

// ══════════════════════════════════
//  Scan Result Display
// ══════════════════════════════════
function showScanResult(text) {
    const box = document.getElementById('scan-result');
    const input = document.getElementById('decoded-text');
    const linkBtn = document.getElementById('btn-open-link');
    input.value = text;
    box.classList.add('show');
    input.style.height = 'auto';   // 名片、行事曆有很多行，框跟著內容變高
    input.style.height = input.scrollHeight + 4 + 'px';
    linkBtn.style.display = isURL(text) ? 'inline-block' : 'none';
    toast('QR 碼解析成功！', 'success');
}

function copyDecoded() {
    const text = document.getElementById('decoded-text').value;
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => toast('已複製', 'success'), () => toast('複製失敗，請長按文字自己複製', 'warning'));
}

function openDecoded() {
    const text = document.getElementById('decoded-text').value;
    if (text) window.open(text, '_blank');
}

function useAsContent() {
    const text = document.getElementById('decoded-text').value;
    if (!text) return;
    // Switch to generate tab
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    document.querySelector('[data-tab="generate"]').classList.add('active');
    document.getElementById('tab-generate').classList.add('active');

    if (isURL(text)) {
        selectType('url');
        document.getElementById('f-url').value = text;
    } else {
        selectType('text');
        document.getElementById('f-text').value = text;
    }
    updateQR();
}

function selectType(type) {
    document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.input-form').forEach(f => f.classList.remove('active'));
    document.querySelector(`.type-btn[data-type="${type}"]`).classList.add('active');
    document.getElementById('form-' + type).classList.add('active');
    currentType = type;
}

// ══════════════════════════════════
//  Utilities
// ══════════════════════════════════
function isURL(str) {
    try { const u = new URL(str); return u.protocol === 'http:' || u.protocol === 'https:'; }
    catch { return false; }
}

function toast(msg, type) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.className = type + ' show';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.className = ''; }, 2500);
}
