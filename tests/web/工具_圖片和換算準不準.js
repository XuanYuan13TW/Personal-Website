const { TMP } = require("./lib/paths");
const { chromium } = require("playwright");
const cp = require("child_process");
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({
    serviceWorkers: "block",
    viewport: { width: 1280, height: 900 },
    acceptDownloads: true,
  });
  const p = await c.newPage();
  const er = [];
  p.on("pageerror", (e) => er.push(e.message));
  await p.route(/^https?:\/\/(?!localhost)/, (r) => r.abort());
  const B = "http://localhost:8813/tools/";
  await p.goto(B + "text-converter/index.html");
  console.log(
    "字數",
    await p.evaluate(() => {
      const t = document.querySelector("textarea");
      t.value = "你好😀👨‍👩‍👧 a，b";
      t.dispatchEvent(new Event("input", { bubbles: true }));
      return (
        document.body.innerText
          .match(/[^\n]*字[^\n]*\d+[^\n]*/g)
          ?.slice(0, 6)
          .join(" / ") +
        " | " +
        [...document.querySelectorAll("[id*=ount],[id*=otal]")]
          .map((x) => x.id + "=" + x.textContent.trim().slice(0, 40))
          .join(" ")
      );
    }),
  );
  await p.goto(B + "discord-text-format/index.html");
  console.log(
    "DC",
    await p.evaluate(() => {
      const t = document.querySelector("textarea");
      t.value = "你好😀👨‍👩‍👧 a，b";
      t.dispatchEvent(new Event("input", { bubbles: true }));
      return ["totalCount", "nonWhiteSpaceCount", "whiteSpaceCount"]
        .map((i) => i + "=" + document.getElementById(i).textContent)
        .join(" ");
    }),
  );
  await p.goto(B + "image-resizer/index.html");
  // 直拍照片：檔案是橫的，EXIF 說要轉 90 度
  cp.execFileSync("python3", ["-c", "import sys\nfrom PIL import Image\nim=Image.new('RGB',(800,600),'red'); im.paste('blue',(400,0,800,600)); e=im.getexif(); e[274]=6; im.save(sys.argv[1],exif=e)", TMP + "/exif.jpg"]);
  await p.setInputFiles("#file", TMP + "/exif.jpg");
  await p.waitForTimeout(500);
  const [d] = await Promise.all([p.waitForEvent("download"), p.click("#run")]);
  console.log(
    "旋轉照片縮放",
    cp
      .execSync(
        "python3 -c \"from PIL import Image;im=Image.open('" +
          (await d.path()) +
          "');print(im.size,im.getpixel((im.size[0]//2,5)),im.getpixel((im.size[0]//2,im.size[1]-5)),dict(im.getexif()))\"",
      )
      .toString()
      .trim(),
  );
  await p.goto(B + "image-subtitle-card/index.html");
  await p
    .locator("input[type=file]")
    .first()
    .setInputFiles(TMP + "/exif.jpg");
  await p.waitForTimeout(700);
  console.log(
    "字幕圖卡",
    await p.evaluate(() => {
      const c = document.querySelector("canvas");
      return c.width + "x" + c.height;
    }),
  );
  console.log("錯誤", er.join("|"));
  await b.close();
})();
