package com.xuanyuan13.zhaizhaizai;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.os.Bundle;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.RelativeSizeSpan;
import android.widget.RemoteViews;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 像素風小工具用的 RemoteViews。桌面不會載入 App 自己的字型，所以文字先用像素字畫成圖再放上去。
 * 版面裡的 TextView 在建置時由 gen_themes.py 換成 ImageView，原本的字、顏色、大小記在 PxT。
 * 用法和 RemoteViews 一樣，全部設定完要呼叫 done()。會一直走的時間（TextClock、Chronometer）不經過這裡。
 * 一般風格走同一條路，差在 smooth() 用系統字體畫，邊緣平滑。
 */
final class Px extends RemoteViews {
    private static final int EM = 12;   // 像素字的原始大小
    private static byte[] glyphs;       // assets/zzpixel.bin，格式見 gen_glyphs.py
    /** 同一次更新裡內容相同的圖共用一張，避免超過小工具的圖片總量上限。 */
    private static final Map<String, Bitmap> CACHE = new LinkedHashMap<String, Bitmap>(64, .75f, true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Bitmap> e) { return size() > 160; }
    };

    private static final class S { String text; CharSequence cur; int color; float sp; boolean center, bold; int maxDp, maxH; }

    private final Context c;
    private final float unit;
    private final boolean normal;
    private final Map<Integer, S> st = new LinkedHashMap<>();

    Px(Context c, int layout) {
        super(c.getPackageName(), T.layout(c, layout));
        this.c = c;
        android.util.DisplayMetrics dm = c.getResources().getDisplayMetrics();
        float fs = Math.max(.85f, Math.min(1.2f, c.getResources().getConfiguration().fontScale));
        unit = dm.density * fs;
        normal = T.normal(c);
        for (Object[] r : PxT.of(layout)) {
            S s = new S();
            s.cur = (String) r[1];
            s.color = T.col(c, (Integer) r[2]);
            s.sp = (Float) r[3];
            s.center = (Boolean) r[4];
            s.bold = (Boolean) r[5];
            st.put((Integer) r[0], s);
        }
    }

    /** 小工具目前的寬度（dp），直向為準。讀不到時用保守值。 */
    static int width(Context c, int id) { return option(c, id, AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 320); }

    /** 小工具目前的高度（dp），直向為準。讀不到時回傳 0。 */
    static int height(Context c, int id) { return option(c, id, AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0); }

    private static int option(Context c, int id, String key, int def) {
        try {
            Bundle b = AppWidgetManager.getInstance(c).getAppWidgetOptions(id);
            int v = b.getInt(key, 0);
            if (v > 40) return v;
        } catch (Throwable ignored) { }
        return def;
    }

    /** 這段字最寬幾 dp，超過先縮小一級，再不夠就截斷加 …。 */
    Px max(int id, int dp) { S s = st.get(id); if (s != null) s.maxDp = dp; return this; }

    /** 這段字最高幾 dp，超過就從最大的字開始縮。 */
    Px maxHeight(int id, int dp) { S s = st.get(id); if (s != null) s.maxH = dp; return this; }

    @Override public void setTextViewText(int id, CharSequence t) {
        S s = st.get(id);
        if (s == null) super.setTextViewText(id, t); else s.cur = t;
    }

    @Override public void setTextColor(int id, int color) {
        S s = st.get(id);
        if (s == null) super.setTextColor(id, color); else s.color = color;
    }

    Px done() {
        for (Map.Entry<Integer, S> e : st.entrySet()) {
            S s = e.getValue();
            String plain = s.cur == null ? "" : s.cur.toString();
            Bitmap b = plain.trim().isEmpty() ? null : image(s.cur, s.color, s.sp, s.center, s.bold, s.maxDp, s.maxH);
            super.setImageViewBitmap(e.getKey(), b);
            if (b != null) super.setContentDescription(e.getKey(), plain.replace('\n', ' '));
        }
        return this;
    }

    /** 這段字用幾級字大小時的寬度（dp），排版前先估。 */
    int widthDp(String t, float sp) {
        if (normal) return (int) Math.ceil(paint(sp, false).measureText(t) / c.getResources().getDisplayMetrics().density);
        int w = 0;
        for (int i = 0; i < t.length(); i += Character.charCount(t.codePointAt(i))) w += advance(t.codePointAt(i));
        return (int) Math.ceil(w * scale(sp) / c.getResources().getDisplayMetrics().density);
    }

    // ---- 畫字 ----

    /** 單獨畫一行字，給鬧鐘提示框用。 */
    Bitmap text(String t, int color, float sp, int maxDp) { return image(t, color, sp, false, true, maxDp, 0); }

    /** 一小段同樣顏色、同樣倍率的字。 */
    private static final class Run { String t; int color, k, w; Icon icon; boolean shrunk; }

    private int scale(float sp) { return Math.max(1, Math.round(sp * unit / EM)); }

    private android.text.TextPaint paint(float sp, boolean bold) {
        android.text.TextPaint p = new android.text.TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        p.setTextSize(sp * unit);
        p.setTypeface(bold ? android.graphics.Typeface.DEFAULT_BOLD : android.graphics.Typeface.DEFAULT);
        return p;
    }

    /** 一般風格：系統字體。太寬先縮小到八五折，還放不下就截斷加 …，太高整段一起縮。 */
    private Bitmap smooth(CharSequence t, int color, float sp, boolean center, boolean bold, int max, int maxH) {
        int density = c.getResources().getDisplayMetrics().densityDpi;
        StringBuilder key = new StringBuilder("n").append(density).append(center).append(bold).append(',').append(sp * unit).append(',').append(color).append(',').append(max).append(',').append(maxH).append('|').append(t);
        if (t instanceof Spanned) {
            Spanned s = (Spanned) t;
            for (ForegroundColorSpan f : s.getSpans(0, t.length(), ForegroundColorSpan.class)) key.append('|').append(s.getSpanStart(f)).append(',').append(s.getSpanEnd(f)).append(',').append(f.getForegroundColor());
            for (RelativeSizeSpan f : s.getSpans(0, t.length(), RelativeSizeSpan.class)) key.append('|').append(s.getSpanStart(f)).append(',').append(s.getSpanEnd(f)).append('x').append(f.getSizeChange());
            for (android.text.style.StyleSpan f : s.getSpans(0, t.length(), android.text.style.StyleSpan.class)) key.append('|').append(s.getSpanStart(f)).append(',').append(s.getSpanEnd(f)).append('b').append(f.getStyle());
        }
        synchronized (CACHE) {
            Bitmap old = CACHE.get(key.toString());
            if (old != null) return old;
            android.text.TextPaint p = paint(sp, bold);
            p.setColor(color);
            float size = p.getTextSize();
            if (android.text.Layout.getDesiredWidth(t, p) > max)   // 最寬的一行，超過才縮
                p.setTextSize(Math.max(size * .85f, size * max / android.text.Layout.getDesiredWidth(t, p) * .995f));
            android.text.StaticLayout l = lay(t, p, center, max);
            while (maxH > 0 && l.getHeight() > maxH && p.getTextSize() > size * .55f) {
                p.setTextSize(p.getTextSize() * .94f);
                l = lay(t, p, center, max);
            }
            Bitmap b = Bitmap.createBitmap(Math.max(1, l.getWidth()), Math.max(1, l.getHeight()), Bitmap.Config.ARGB_8888);
            l.draw(new Canvas(b));
            b.setDensity(density);
            CACHE.put(key.toString(), b);
            return b;
        }
    }

    /** 每一行各自截到放得下，再排成一塊剛好大小的字。 */
    private static android.text.StaticLayout lay(CharSequence t, android.text.TextPaint p, boolean center, int max) {
        android.text.SpannableStringBuilder o = new android.text.SpannableStringBuilder();
        float w = 1;
        for (int from = 0, i = 0; i <= t.length(); i++) if (i == t.length() || t.charAt(i) == '\n') {
            CharSequence line = t.subSequence(from, i);
            if (android.text.Layout.getDesiredWidth(line, p) > max) line = android.text.TextUtils.ellipsize(line, p, max, android.text.TextUtils.TruncateAt.END);
            w = Math.max(w, android.text.Layout.getDesiredWidth(line, p));
            if (from > 0) o.append('\n');
            int at = o.length();
            o.append(line.toString());
            if (line instanceof Spanned) {   // 同一個樣式物件只能掛一次，跨行的要每行各做一份
                Spanned sp = (Spanned) line;
                for (Object x : sp.getSpans(0, line.length(), Object.class)) {
                    Object y = x instanceof ForegroundColorSpan ? new ForegroundColorSpan(((ForegroundColorSpan) x).getForegroundColor())
                            : x instanceof RelativeSizeSpan ? new RelativeSizeSpan(((RelativeSizeSpan) x).getSizeChange())
                            : x instanceof android.text.style.StyleSpan ? new android.text.style.StyleSpan(((android.text.style.StyleSpan) x).getStyle()) : null;
                    if (y != null) o.setSpan(y, at + sp.getSpanStart(x), at + sp.getSpanEnd(x), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                }
            }
            from = i + 1;
        }
        return android.text.StaticLayout.Builder.obtain(o, 0, o.length(), p, (int) Math.ceil(w) + 1)
                .setAlignment(center ? android.text.Layout.Alignment.ALIGN_CENTER : android.text.Layout.Alignment.ALIGN_NORMAL)
                .setIncludePad(false).build();
    }

    private synchronized Bitmap image(CharSequence t, int color, float sp, boolean center, boolean bold, int maxDp, int maxH) {
        int density = c.getResources().getDisplayMetrics().densityDpi;
        int max = maxDp > 0 ? Math.round(maxDp * c.getResources().getDisplayMetrics().density) : Integer.MAX_VALUE;
        if (normal) return smooth(t, color, sp, center, bold, Math.min(max, 4000), Math.round(maxH * c.getResources().getDisplayMetrics().density));
        List<List<Run>> lines = new ArrayList<>();
        StringBuilder key = new StringBuilder().append(density).append(center).append(T.light(c));
        int from = 0, n = t.length();
        for (int i = 0; i <= n; i++) if (i == n || t.charAt(i) == '\n') {
            List<Run> l = line(t, from, i, color, sp);
            fit(l, max);
            lines.add(l);
            from = i + 1;
        }
        if (maxH > 0) fitHeight(lines, Math.round(maxH * c.getResources().getDisplayMetrics().density));
        for (List<Run> l : lines) {
            for (Run r : l) key.append('|').append(r.icon != null ? "#" + r.icon.id : r.t).append(',').append(r.color).append(',').append(r.k);
            key.append('\n');
        }
        synchronized (CACHE) {
            Bitmap old = CACHE.get(key.toString());
            if (old != null) return old;
            Bitmap b = draw(lines, center);
            b.setDensity(density);
            CACHE.put(key.toString(), b);
            return b;
        }
    }

    private List<Run> line(CharSequence t, int from, int to, int color, float sp) {
        List<Run> out = new ArrayList<>();
        Run cur = null;
        for (int i = from; i < to; ) {
            int cp = Character.codePointAt(t, i), len = Character.charCount(cp);
            if (cp == 0xFE0F) { i += len; continue; }
            int col = color;
            float rel = 1;
            if (t instanceof Spanned) {
                Spanned s = (Spanned) t;
                for (ForegroundColorSpan f : s.getSpans(i, i + len, ForegroundColorSpan.class)) col = f.getForegroundColor();
                for (RelativeSizeSpan f : s.getSpans(i, i + len, RelativeSizeSpan.class)) rel *= f.getSizeChange();
            }
            int k = scale(sp * rel);
            Icon ic = Icon.of(cp);
            if (cur == null || ic != null || cur.icon != null || cur.color != col || cur.k != k) {
                cur = new Run();
                cur.t = "";
                cur.color = col;
                cur.k = k;
                cur.icon = ic;
                out.add(cur);
            }
            if (ic == null) cur.t += new String(Character.toChars(cp));
            i += len;
        }
        for (Run r : out) measure(r);
        return out;
    }

    private void measure(Run r) {
        int w = r.icon != null ? r.icon.w + 1 : 0;
        if (r.icon == null) for (int i = 0; i < r.t.length(); i += Character.charCount(r.t.codePointAt(i))) w += advance(r.t.codePointAt(i));
        r.w = w * r.k;
    }

    /** 點陣檔裡這個字的位置，沒有就回傳 -1。 */
    private int find(int cp) {
        synchronized (CACHE) {
            if (glyphs == null) {
                try {
                    java.io.InputStream in = c.getAssets().open("zzpixel.bin");
                    java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(400000);
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                    in.close();
                    glyphs = o.toByteArray();
                } catch (Throwable t) { glyphs = new byte[2]; }
            }
        }
        int lo = 0, hi = u16(0) - 1;
        while (lo <= hi) {
            int mid = (lo + hi) >>> 1, at = 2 + mid * 28, v = u16(at);
            if (v == cp) return at;
            if (v < cp) lo = mid + 1; else hi = mid - 1;
        }
        return -1;
    }

    private static int u16(int i) { return (glyphs[i] & 255) << 8 | (glyphs[i + 1] & 255); }

    private int advance(int cp) {
        int g = find(cp);
        return g >= 0 ? glyphs[g + 2] : (int) Math.ceil(fallback().measureText(new String(Character.toChars(cp))));
    }

    private static int sum(List<Run> l) { int w = 0; for (Run r : l) w += r.w; return w; }

    private void fit(List<Run> l, int max) {
        // 縮一級就放得下才縮，不然維持大小、後面截斷
        if (sum(l) > max) {
            for (Run r : l) if (r.k > 2) { r.k--; r.shrunk = true; measure(r); }
            if (sum(l) > max) for (Run r : l) { if (r.shrunk) r.k++; measure(r); }
        }
        while (sum(l) > max && !l.isEmpty()) {
            Run r = l.get(l.size() - 1);
            String s = r.t.endsWith("…") ? r.t.substring(0, r.t.length() - 1) : r.t;
            if (r.icon != null || s.isEmpty()) { l.remove(l.size() - 1); continue; }
            s = s.substring(0, s.offsetByCodePoints(s.length(), -1));
            if (s.isEmpty() && l.size() > 1) { l.remove(l.size() - 1); continue; }
            r.t = s + "…";
            measure(r);
            if (s.isEmpty()) break;
        }
    }

    private void fitHeight(List<List<Run>> lines, int max) {
        while (true) {
            int h = 0, big = 0;
            for (List<Run> l : lines) {
                int k = 1;
                for (Run r : l) k = Math.max(k, r.k);
                h += (EM + 1) * k;
                big = Math.max(big, k);
            }
            if (h <= max || big <= 2) return;
            for (List<Run> l : lines) for (Run r : l) if (r.k == big) { r.k--; measure(r); }
        }
    }

    /** 點陣檔沒有的字（少見字、表情符號）改用系統字型，一樣縮到 12 像素再放大。 */
    private static Paint fallback() {
        Paint p = new Paint();
        p.setAntiAlias(false);
        p.setTextSize(EM);
        return p;
    }

    /** 每個字先用原始大小畫，再整數倍放大，邊緣才會是乾淨的方塊。 */
    private Bitmap draw(List<List<Run>> lines, boolean center) {
        int w = 1, h = 0;
        int[] hs = new int[lines.size()];
        for (int i = 0; i < hs.length; i++) {
            int k = 1;
            for (Run r : lines.get(i)) k = Math.max(k, r.k);
            hs[i] = EM * k + (i > 0 ? k : 0);   // 行距一個像素
            h += hs[i];
            w = Math.max(w, sum(lines.get(i)));
        }
        Bitmap out = Bitmap.createBitmap(w, Math.max(1, h), Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(out);
        Paint blit = new Paint();
        blit.setFilterBitmap(false);
        int y = 0;
        for (int i = 0; i < hs.length; i++) {
            y += hs[i];
            int x = center ? (w - sum(lines.get(i))) / 2 : 0;
            for (Run r : lines.get(i)) {
                if (r.icon != null) r.icon.draw(cv, x, y - EM * r.k, r.k, r.color, T.light(c));
                else if (r.w > 0) {
                    Bitmap s = Bitmap.createBitmap(r.w / r.k, EM, Bitmap.Config.ARGB_8888);
                    int gx = 0;
                    for (int j = 0; j < r.t.length(); j += Character.charCount(r.t.codePointAt(j))) {
                        int cp = r.t.codePointAt(j), g = find(cp);
                        if (g < 0) {
                            Paint p = fallback();
                            p.setColor(r.color);
                            new Canvas(s).drawText(new String(Character.toChars(cp)), gx, EM - 2, p);
                        } else for (int v = 0; v < EM; v++) {
                            int bits = u16(g + 4 + v * 2);
                            for (int u = 0; u < 16 && gx + u < s.getWidth(); u++) if ((bits >> (15 - u) & 1) != 0) s.setPixel(gx + u, v, r.color);
                        }
                        gx += advance(cp);
                    }
                    cv.drawBitmap(s, null, new android.graphics.Rect(x, y - EM * r.k, x + r.w, y), blit);
                    s.recycle();
                }
                x += r.w;
            }
        }
        return out;
    }

    /** 手繪像素圖示，代替表情符號。 */
    private static final class Icon {
        static final Map<Integer, Icon> ALL = new HashMap<>();
        final int id, w;
        final String[] rows;

        private Icon(int cp, String... rows) {
            id = cp;
            this.rows = rows;
            int m = 0;
            for (String r : rows) m = Math.max(m, r.length());
            w = m;
            ALL.put(cp, this);
        }

        static Icon of(int cp) { return ALL.get(cp); }

        void draw(Canvas cv, int x, int y, int k, int color, boolean light) {
            Paint p = new Paint();
            int top = (EM - rows.length) / 2;
            for (int j = 0; j < rows.length; j++) for (int i = 0; i < rows[j].length(); i++) {
                int col;
                switch (rows[j].charAt(i)) {
                    case '#': col = color; break;           // 跟著文字顏色
                    case 'y': col = light ? 0xFFDFA100 : 0xFFF1C40F; break;
                    case 'o': col = 0xFFF39C12; break;
                    case 'w': col = light ? 0xFF8FA3B5 : 0xFFDDE6EE; break;
                    case 'g': col = light ? 0xFF667A8C : 0xFF9FB1C1; break;
                    case 'b': col = 0xFF5DADE2; break;
                    case 'r': col = 0xFFE74C3C; break;
                    case 'p': col = 0xFFF08AB4; break;
                    case 'n': col = light ? 0xFF2E9E5B : 0xFF58C27D; break;
                    default: continue;
                }
                p.setColor(col);
                cv.drawRect(x + i * k, y + (top + j) * k, x + (i + 1) * k, y + (top + j + 1) * k, p);
            }
        }

        static {
            new Icon(0x2600, "     o     ", " o   o   o ", "  o     o  ", "    yyy    ", "   yyyyy   ", "oo yyyyy oo", "   yyyyy   ", "    yyy    ", "  o     o  ", " o   o   o ", "     o     ");
            new Icon(0x1F324, "    o      ", " o  o  o   ", "   yyy     ", "  yyyyy    ", "oo yyyywww ", "  yyywwwwww", "   wwwwwwww", "  wwwwwwwww", "  ggggggggg");
            new Icon(0x26C5, "     o     ", "  yyy o    ", " yyyyy     ", " yywwww    ", "  wwwwwwww ", " wwwwwwwwww", "wwwwwwwwwww", " ggggggggg ");
            new Icon(0x2601, "    wwww   ", "   wwwwww  ", " wwwwwwwww ", "wwwwwwwwwww", "wwwwwwwwwww", " ggggggggg ");
            new Icon(0x1F327, "   wwww    ", "  wwwwwww  ", " wwwwwwwww ", "wwwwwwwwwww", " ggggggggg ", "           ", " b  b  b  b", "b  b  b  b ", "           ", "  b  b  b  ");
            new Icon(0x26C8, "   gggg    ", "  ggggggg  ", " ggggggggg ", "ggggggggggg", " ggggggggg ", "     yy    ", " b  yy   b ", "b  yyyy b  ", "     yy    ", " b  yy  b  ", "    y      ");
            new Icon(0x1F328, "   wwww    ", "  wwwwwww  ", " wwwwwwwww ", "wwwwwwwwwww", " ggggggggg ", "           ", " w   w   w ", "   w   w   ", " w   w   w ");
            new Icon(0x1F32B, "  wwwwwww  ", "           ", "ggggggggg  ", "           ", "  wwwwwwwww", "           ", " ggggggg   ");
            new Icon(0x1F319, "   yyy  ", "  yyy   ", " yyy    ", " yyy    ", " yyy    ", " yyyy  y", "  yyyyyy", "   yyyy ");
            new Icon(0x1F4A7, "   b   ", "   b   ", "  bbb  ", "  bbb  ", " bbbbb ", " bwbbb ", " bbbbb ", "  bbb  ");
            new Icon(0x23F0, " ##     ## ", "##  ###  ##", "#  #####  #", "  ##   ##  ", " ##  #  ## ", " ##  #  ## ", " ##  ## ## ", " ##     ## ", "  ##   ##  ", "   #####   ", "  #     #  ");
            new Icon(0x1F697, "   #####    ", "  #  #  #   ", " ##  #  ##  ", "############", "yy########rr", "############", "  ##    ##  ", "  ##    ##  ");
            new Icon(0x1F9ED, "   #####   ", "  #     #  ", " #     r # ", "#    rrr  #", "#   rrr   #", "#   r#w   #", "#   www   #", "#  www    #", " # w     # ", "  #     #  ", "   #####   ");
            new Icon(0x1F3A7, "   #####   ", "  #     #  ", " #       # ", " #       # ", "#         #", "rr       rr", "rrr     rrr", "rrr     rrr", "rrr     rrr", "rr       rr");
            new Icon(0x2713, "        #", "       ##", "      ## ", "#    ##  ", "##  ##   ", " ####    ", "  ##     ");
            new Icon(0x2715, "#     #", "##   ##", " ## ## ", "  ###  ", " ## ## ", "##   ##", "#     #");
            new Icon(0x27F2, "  ####  ", " #    # ", "#     ##", "#    ###", "#       ", "#      #", " #    # ", "  ####  ");
            new Icon(0x21BB, "  #####  #", " ##   ## #", "##     ###", "##    ####", "##        ", "##        ", "##      ##", " ##    ## ", "  ######  ");
            new Icon(0x22EF, "##  ##  ##", "##  ##  ##");
            new Icon(0x1F4DD, "######## ", "#      # ", "# #### ##", "#     ## ", "# ## ##  ", "#   ## # ", "# ##   # ", "#      # ", "######## ");
            new Icon(0x1F9EE, "###########", "#         #", "# bbbbbbb #", "# bbbbbbb #", "#         #", "# ww ww yy#", "#         #", "# ww ww yy#", "#         #", "# ww ww rr#", "#         #", "###########");
            // 快捷欄用的
            new Icon(0x1F4F7, "    ####   ", " ## #  # # ", "###########", "#         #", "#   ###   #", "#  #bbb#  #", "#  #bwb#  #", "#  #bbb#  #", "#   ###   #", "###########");
            new Icon(0x26FD, "#######    ", "#wwwww# #  ", "#wwwww#  # ", "#wwwww# ###", "####### # #", "##rrr##   #", "##rrr#### #", "##rrr## # #", "#######  # ", "#######    ", "#########  ");
            new Icon(0x1F4F6, "         ##", "         ##", "      ## ##", "      ## ##", "      ## ##", "   ## ## ##", "   ## ## ##", "   ## ## ##", "## ## ## ##", "## ## ## ##");
            new Icon(0x1F4AC, " ######### ", "#         #", "#         #", "# ## ## ##", "# ## ## ## ", "#         #", "#         #", " #### #### ", "    # #    ", "    ##     ", "    #      ");
            new Icon(0x1F4BE, "########## ", "#b wwww #b#", "#b wwbw #b#", "#b wwww #b#", "#bbbbbbbbb#", "#bbbbbbbbb#", "#b#######b#", "#b#wwwww#b#", "#b#wwwww#b#", "#b#wwwww#b#", "###########");
            new Icon(0x1F338, "    ppp    ", "    ppp    ", " pp ppp pp ", "ppppppppppp", "ppppyyypppp", " pppyyyppp ", "  ppyyypp  ", " ppppppppp ", " pppp pppp ", " ppp   ppp ", "  p     p  ");
            new Icon(0x1F4F1, " ####### ", " #     # ", " # # # # ", " #  #  # ", " # # # # ", " # ##  # ", " #   # # ", " #     # ", " ####### ", " ### ### ", " ####### ");
            new Icon(0x1F504, "   #####   ", "  #     #  ", " #       # ", " #     #####", " #      ### ", "         #  ", "  b         ", " bbb      b ", "bbbbb     b ", "  b      b  ", "   b    b   ", "    bbbb    ");
            new Icon(0x1F4C2, " ####       ", "#    #      ", "#     ##### ", "#          #", "#  yyyyyyyyy", "# yyyyyyyyy ", "# yyyyyyyyy ", "#yyyyyyyyy  ", "#yyyyyyyyy  ", "yyyyyyyyy   ");
            new Icon(0x1F5BC, "############", "#bbbbbbbbbb#", "#bbbbbbyybb#", "#bbbbbbyybb#", "#bbnbbbbbbb#", "#bnnnbbbbbb#", "#nnnnnbnnbb#", "#nnnnnnnnnn#", "#nnnnnnnnnn#", "############");
            new Icon(0x1F4C5, " ##     ## ", "rrrrrrrrrrr", "rrrrrrrrrrr", "#         #", "# ## ## # #", "#         #", "# ## ## # #", "#         #", "# ## ##   #", "#         #", "###########");
            new Icon(0x1F4B1, "        b  ", " bbbbbbbbb ", "        b  ", "   yyyyy   ", "  yyy#yyy  ", "  yy###yy  ", "  yyy#yyy  ", "  yy###yy  ", "   yyyyy   ", "  b        ", " bbbbbbbbb ", "  b        ");
            new Icon(0x1F9FE, "#########", "#       #", "# ##### #", "#       #", "# ##### #", "#       #", "# ##### #", "#       #", "#   rrr #", "#       #", "# ## ## #", "## ## ## ");
            new Icon(0x1F5DC, "     #     ", "     #     ", "   #####   ", "    ###    ", "     #     ", "yyyyyyyyyyy", "     #     ", "    ###    ", "   #####   ", "     #     ", "     #     ");
            new Icon(0x1F3A8, "   #####   ", "  #     ## ", " # rr yy  #", " # rr yy  #", "#         #", "# bb    ## ", "# bb   #   ", "#      #   ", " # nn   #  ", " # nn   #  ", "  #    #   ", "   ####    ");
            new Icon(0x1F308, "    rrrr    ", "  rroooorr  ", " rooyyyyoor ", " royynnyyor ", "royynbbnyyor", "roynb  bnyor", "roynb  bnyor", "wwwwb  bwwww", "wwwww  wwwww", " www    www ");
            new Icon(0x1F3A1, "   #r###   ", "  # # # b  ", " #  # #  # ", " y# # # ## ", "#  #####  #", "#### y ####", "#  #####  #", " n# # # #o ", " #  # #  # ", "  ##   ##  ", " ##     ## ", "###     ###");
        }
    }
}
