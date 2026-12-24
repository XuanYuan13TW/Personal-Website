// 農曆換算（1900～2100）。
// 不用瀏覽器內建的農曆：它把 2027 年春節算成 2/7（正確是 2/6，那次新月在 23:55，差幾分鐘就跨日），2030 年春節也差一天。
// 每個農曆年一個數字（36 進位，從 1899 年起）：第 0～12 位元是各月大小（1 是 30 天，照順序含閏月），
// 13～16 是閏幾月（0 沒有），17～22 是正月初一離 1/1 幾天，23～24 是清明（4 月 4 日加幾天），25～26 是冬至（12 月 21 日加幾天）。
// 手機 App 的 Lunar.java 用同一份表，兩邊要一起改。
(function () {
    var T = ("s3f11 rcslu ssok2 1gwsyt 1g5mq2 sk8y3 rmk63 1fu7o6 1hastm rgy1l qmgk2 1h2dsi 1g8n51 spw6d rs6dn 1axeaz 1hdlf1 rjq0b qp7c9 s68q1 " +
            "1geg7m svj4i rxt7p r3ux9 1hj97a rpbqu qsf5h sbtn8 1gfy5l qpb4i s3frm r9kx2 1hm1bf rs6dz qy75i senoa 1glivo qs7gp s67gp rcm8j " +
            "1hronn rxrmz r14yj shgod 1gobqi qv9ed sbulg rgy15 1alnyr s3ez9 r6zot sn1va 1brd7x r10ve semk2 rjrmt qsabu s91sa rcq6t spw2f " +
            "rxro6 r3y5x shgph rpck2 qv6w5 sbv6t rgx1m qjrmf s0luj r9suy sn1wq rs6ll r1176 shgsy rjr51 qpm4r s6823 mczhn spui5 ruyjx " +
            "r3yax nkhpl rpdw2 qv9r9 sbuw5 mizil sviae s0kae r6qb9 3o2qd rs78p r12mq shhg2 2nl7q qpdg6 s3exj rcs7q 3tobe ruytx r3u89 " +
            "sk955 2qd1v qsf1n s906j re4pn 1ngpm s0ktm r70wl spw9w 2w095 lyg0j senit rjpyl 1qkdp n3mb9 rcyp6 sso9e 2ytut m4956 skabu " +
            "rpdp1 1w8q6 3a0ra re4s5 qmg8i 34es2 27smd sn291 rs5l7 1z6hj 3cvcb rjpzu qpdjq 378tl 2ec7m sspci rxsth 251sb 3ih57 rmizv " +
            "qsi8r 3a0tp 2f5gq lmonm s3fki 2auxx 3o3z9 msdp1 qy7jh 3fmwm 2hxh1 lpley s68y1 2gnte 3tqj6 my0iu r3y3a 3ih5j 2njkm 1tcr9 " +
            "s90lx 2hxs9 1ksk3 31llf r6zor 3o2ej 2qdsr 1z87u semi2 2krqd 1qmve 378sq rctcl 3tpqt 2vz1p 225kd nhnzp 2qcve 1tdph 3a2ed " +
            "mh5qi 1nogl 31ms6 2811q nn97a 2t705 1z8aa 3fnbm mjz51 1te8a 34eq3 2axzr 3qvfv 2vz2z 225li 3ihd6 2qd76 1w945 3a1xh 2f5aj " +
            "1knff s0kob").split(" ").map(function (s) { return parseInt(s, 36); });
    var FIRST = 1899;
    var num = function (y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
    var info = function (y) { return T[y - FIRST]; };
    var newYear = function (y) { return num(y, 1, 1) + (info(y) >> 17 & 63); };

    // 國曆換農曆：{ m: 月, d: 日, leap: 是不是閏月 }，超出範圍回傳 null
    window.zzLunar = function (y, m, d) {
        var n = num(y, m, d), t = new Date(n * 864e5), ly = t.getUTCFullYear();   // d 超過當月天數也算得對
        if (info(ly) !== undefined && n < newYear(ly)) ly--;
        var v = info(ly);
        if (v === undefined) return null;
        var left = n - newYear(ly), leap = v >> 13 & 15;
        for (var i = 0; i < (leap ? 13 : 12); i++) {
            var len = v >> i & 1 ? 30 : 29;
            if (left < len) {
                var isLeap = leap > 0 && i === leap;
                return { m: leap && i >= leap ? i : i + 1, d: left + 1, leap: isLeap };
            }
            left -= len;
        }
        return null;
    };
    // 節氣日期：清明是 4 月幾日、冬至是 12 月幾日
    window.zzTerm = function (y, name) {
        var v = info(y);
        return v === undefined ? 0 : name === "清明" ? 4 + (v >> 23 & 3) : 21 + (v >> 25 & 3);
    };
})();
