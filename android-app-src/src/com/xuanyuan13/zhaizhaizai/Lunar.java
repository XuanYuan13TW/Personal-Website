package com.xuanyuan13.zhaizhaizai;

import java.util.Calendar;
import java.util.GregorianCalendar;
import java.util.TimeZone;

/**
 * 農曆換算（1900～2100）。不用系統內建的 ChineseCalendar：它把 2027 年春節算成 2/7（正確是 2/6）。
 * 表格跟網站 js/lunar.js 是同一份，格式說明寫在那裡，兩邊要一起改。
 */
class Lunar {
    static final int FIRST = 1899;
    static final int[] T;

    static {
        String[] s = ("s3f11 rcslu ssok2 1gwsyt 1g5mq2 sk8y3 rmk63 1fu7o6 1hastm rgy1l qmgk2 1h2dsi 1g8n51 spw6d rs6dn 1axeaz 1hdlf1 rjq0b qp7c9 s68q1 " +
                "1geg7m svj4i rxt7p r3ux9 1hj97a rpbqu qsf5h sbtn8 1gfy5l qpb4i s3frm r9kx2 1hm1bf rs6dz qy75i senoa 1glivo qs7gp s67gp rcm8j " +
                "1hronn rxrmz r14yj shgod 1gobqi qv9ed sbulg rgy15 1alnyr s3ez9 r6zot sn1va 1brd7x r10ve semk2 rjrmt qsabu s91sa rcq6t spw2f " +
                "rxro6 r3y5x shgph rpck2 qv6w5 sbv6t rgx1m qjrmf s0luj r9suy sn1wq rs6ll r1176 shgsy rjr51 qpm4r s6823 mczhn spui5 ruyjx " +
                "r3yax nkhpl rpdw2 qv9r9 sbuw5 mizil sviae s0kae r6qb9 3o2qd rs78p r12mq shhg2 2nl7q qpdg6 s3exj rcs7q 3tobe ruytx r3u89 " +
                "sk955 2qd1v qsf1n s906j re4pn 1ngpm s0ktm r70wl spw9w 2w095 lyg0j senit rjpyl 1qkdp n3mb9 rcyp6 sso9e 2ytut m4956 skabu " +
                "rpdp1 1w8q6 3a0ra re4s5 qmg8i 34es2 27smd sn291 rs5l7 1z6hj 3cvcb rjpzu qpdjq 378tl 2ec7m sspci rxsth 251sb 3ih57 rmizv " +
                "qsi8r 3a0tp 2f5gq lmonm s3fki 2auxx 3o3z9 msdp1 qy7jh 3fmwm 2hxh1 lpley s68y1 2gnte 3tqj6 my0iu r3y3a 3ih5j 2njkm 1tcr9 " +
                "s90lx 2hxs9 1ksk3 31llf r6zor 3o2ej 2qdsr 1z87u semi2 2krqd 1qmve 378sq rctcl 3tpqt 2vz1p 225kd nhnzp 2qcve 1tdph 3a2ed " +
                "mh5qi 1nogl 31ms6 2811q nn97a 2t705 1z8aa 3fnbm mjz51 1te8a 34eq3 2axzr 3qvfv 2vz2z 225li 3ihd6 2qd76 1w945 3a1xh 2f5aj " +
                "1knff s0kob").split(" ");
        T = new int[s.length];
        for (int i = 0; i < s.length; i++) T[i] = Integer.parseInt(s[i], 36);
    }

    static int num(int y, int m, int d) {
        GregorianCalendar g = new GregorianCalendar(TimeZone.getTimeZone("UTC"));
        g.clear();
        g.set(y, m - 1, d);
        return (int) Math.floor(g.getTimeInMillis() / 86400000.0);
    }

    static boolean has(int y) { return y >= FIRST && y < FIRST + T.length; }

    static int newYear(int y) { return num(y, 1, 1) + (T[y - FIRST] >> 17 & 63); }

    /** 國曆換農曆：{月, 日, 閏月是 1}，超出範圍回傳 null。 */
    static int[] of(int y, int m, int d) {
        int n = num(y, m, d), ly = y;
        if (has(ly) && n < newYear(ly)) ly--;
        if (!has(ly)) return null;
        int v = T[ly - FIRST], left = n - newYear(ly), leap = v >> 13 & 15;
        for (int i = 0; i < (leap > 0 ? 13 : 12); i++) {
            int len = (v >> i & 1) == 1 ? 30 : 29;
            if (left < len) return new int[]{leap > 0 && i >= leap ? i : i + 1, left + 1, leap > 0 && i == leap ? 1 : 0};
            left -= len;
        }
        return null;
    }

    static int[] of(Calendar c) { return of(c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH)); }

    /** 清明是 4 月幾日。 */
    static int qingming(int y) { return has(y) ? 4 + (T[y - FIRST] >> 23 & 3) : 0; }

    /** 冬至是 12 月幾日。 */
    static int dongzhi(int y) { return has(y) ? 21 + (T[y - FIRST] >> 25 & 3) : 0; }
}
