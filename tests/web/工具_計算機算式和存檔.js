// 計算機：完整算式、括號、先乘除後加減、存成圖片、文字存到剪貼簿
const {chromium}=require('playwright'),fs=require('fs'),vm=require('vm'),R=require('path').join(__dirname,'../../tools/'),T='calculator';
vm.runInThisContext(fs.readFileSync(R+'calculator/vendor/decimal.min.js','utf8'));vm.runInThisContext(fs.readFileSync(R+T+'/engine.js','utf8'));
let bad=0,n=0;const ok=(c,m,x)=>{n++;if(!c){bad++;console.log('XX',m,x===undefined?'':x)}};
const P=(c,s)=>{for(const k of s.split(' ')){if(/^[\d.]+$/.test(k))for(const x of k)x==='.'?c.point():c.digit(x);else if(k==='=')c.eq();else if(k==='(')c.open();else if(k===')')c.close();else if(k==='%')c.percent();else if(k==='CE')c.ce();else if(c.K.bin[k])c.op(k);else c.unary(k)}};
const t=(kd,s,d,l)=>{const c=new ZZCalc.Calc(kd);P(c,s);ok(c.display===d&&c.line===l,s,c.display+' | '+c.line)};
t('std','1 + 2 + 3','3','1 + 2 + 3');t('std','2 + 3 * 4 =','14','2 + 3 × 4 =');t('std','( 1 + 2 ) * 3 =','9','(1 + 2) × 3 =');t('std','2 * ( 3 + ( 4 - 1','1','2 × (3 + (4 − 1');t('std','2 * ( 3 + ( 4 - 1 =','12','2 × (3 + (4 − 1)) =');
t('std','1 + 2 = ( 3 + 4 ) =','7','(3 + 4) =');t('std','1 + 2 = 5 =','7','5 + 2 =');t('std','5','5','');t('std','( (','0','((');t('std','100 + 50 * 2 + 10 % =','220','100 + 50 × 2 + 20 =');t('std','1 + 2 CE 5 =','6','1 + 5 =');t('std','2 ( 3 + 1 ) =','8','2 × (3 + 1) =');t('std','1 + 2 ) =','3','1 + 2 =');t('std','( 1 / 0 ) =','無法除以零','(1 ÷ 0');t('sci','2 * ( 3 + 4','4','2 × (3 + 4');t('prog','1 + 2 * 3','3','1 + 2 × 3');
let Q=Promise.resolve();   // 剪貼簿共用，一次只讓一頁用
(async()=>{const b=await chromium.launch(),base='http://localhost:8813/tools/'+T+'/index.html';
const one=async(sty,th,vp)=>{const c=await b.newContext({viewport:vp,acceptDownloads:true,permissions:['clipboard-read','clipboard-write'],serviceWorkers:'block'});await c.route(/^https?:\/\/(?!localhost)/,r=>r.abort());await c.addInitScript(([s,t])=>{localStorage.zzStyle=s;localStorage.zzTheme=t},[sty,th]);
const g=await c.newPage(),at=sty+' '+th+' '+vp.width;g.on('pageerror',e=>ok(false,at,e.message));await g.goto(base+'#std');await g.waitForTimeout(300);
await g.keyboard.type('(1234567+7654321)*(9999999-1111111)/(3333333+4444444)-123456789*(5555555+6666666)/7777777+88888888-(9999999*12345678)+3');
const r=await g.evaluate(()=>{const l=document.getElementById('line');return [document.documentElement.scrollWidth<=innerWidth,l.scrollHeight<=l.clientHeight+1,l.scrollWidth<=l.clientWidth+1,l.textContent]});
ok(r[0]&&r[1]&&r[2],at+' 版面',r);ok(r[3].startsWith('(1,234,567 + 7,654,321)')&&r[3].endsWith('+ 3'),at+' 算式',r[3]);
let [d]=await Promise.all([g.waitForEvent('download'),g.click('#savePic')]);ok(/^計算機_標準_[\d_-]+\.png$/.test(d.suggestedFilename()),'png 檔名',d.suggestedFilename());
const png=fs.readFileSync(await d.path()),box=await g.locator('#calc').boundingBox();ok(png.readUInt32BE(16)===Math.ceil(box.width)*2&&png.readUInt32BE(20)<box.height*2,at+' 圖片只有計算機',[png.readUInt32BE(16),png.readUInt32BE(20),box]);
if(process.env.KEEP)fs.writeFileSync(process.env.KEEP+'/'+at.replace(/ /g,'_')+'.png',png);
const read=()=>g.evaluate(()=>navigator.clipboard.readText()),lock=async f=>{const p=Q.then(f);Q=p.catch(()=>{});return p};const s=await lock(async()=>{await g.click('#saveTxt');await g.waitForTimeout(150);return read()});ok(/已存到剪貼簿/.test(await g.textContent('#toast')),at+' 提示');
const s2=await lock(async()=>{await g.evaluate(()=>{navigator.clipboard.writeText('x');navigator.clipboard.writeText=()=>Promise.reject(new Error('擋住'))});await g.click('#saveTxt');await g.waitForTimeout(150);return read()});ok(s2.includes('算式：(1,234,567 + '),at+' 剪貼簿被擋時的備用做法',s2);ok(s.includes('算式：(1,234,567 + ')&&s.includes('目前數字：3'),'txt',s);
await c.close()};
const themes=(process.env.THEMES||'').split(',').filter(Boolean),W=[{width:1280,height:900},{width:320,height:640}];
await Promise.all(['pixel','normal'].map(async s=>{for(const th of themes.length?themes:[''])for(const v of W)await one(s,th,v)}));
await b.close();console.log(n+' 項，錯 '+bad+' 項');if(!bad)console.log('OK');process.exit(bad?1:0)})().catch(e=>{console.log('FAIL',e.message.slice(0,500));process.exit(1)});
