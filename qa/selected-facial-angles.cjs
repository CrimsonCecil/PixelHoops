// 用真实游戏 drawHead 检查近正面两眼，而不把头像缩略图的尺寸当作比赛尺寸。
const fs=require('fs'),path=require('path'),assert=require('assert/strict');
const {chromium}=require(process.env.PH_PLAYWRIGHT||'playwright');
(async()=>{const bs=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME||undefined});try{
const page=await bs.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setContent('<canvas id="court"></canvas>');
for(const n of ['tune','ptype','courts','bound-roster','bound-ink','render','roster','measurements','r5','game','b5','team5']){let s=fs.readFileSync(path.join(__dirname,'../js',n+'.js'),'utf8');if(n==='bound-ink'){
const a='rect(ex,ey,W,eh,wh);';assert.equal(s.split(a).length,2);s=s.replace(a,"rect(ex,ey,W,eh,window.measureEye?(s<0?'#ff13c7':'#00ff93'):wh);");
const f="rect(ex+px,ey,pw,eh,'#21151a');";assert(s.includes(f));s=s.replace(f,"rect(ex+px,ey,pw,eh,window.measureEye?(s<0?'#ff13c7':'#00ff93'):'#21151a');")}
await page.addScriptTag({content:s})}await page.evaluate(()=>{PH.render.init(document.querySelector('#court'));window.measureEye=true});
const keys=await page.evaluate(()=>Object.keys(PH.boundRoster.variants)),fail=[],roll={views:0,candidates:0};for(let i=0;i<keys.length;i+=45){const r=await page.evaluate(keys=>{const roll={views:0,candidates:0,first:[]},G=PH.game,R=PH.render,cv=document.createElement('canvas');cv.width=cv.height=42;const c=cv.getContext('2d',{willReadFrequently:true});
for(const k of keys){const p=G.t5.makePlayer(0,k,'human');G.dress(p);for(const v of Object.keys(PH.boundRoster.variants[k])){PH.boundInk.use(k,v);roll.candidates++;for(const z of [9,12,15,20])for(const f of [-.31,0,.31]){c.clearRect(0,0,42,42);R.drawHead(c,p.col,21,21,z,-Math.PI/2+f);const a=c.getImageData(0,0,42,42).data,eyes=[[99,99,-1,-1,0],[99,99,-1,-1,0]];
for(let n=0;n<a.length;n+=4){const t=(a[n]===255&&a[n+1]===19&&a[n+2]===199)?0:(a[n]===0&&a[n+1]===255&&a[n+2]===147)?1:-1;if(t<0)continue;const b=eyes[t],x=n/4%42,y=Math.floor(n/168);b[0]=Math.min(x,b[0]);b[1]=Math.min(y,b[1]);b[2]=Math.max(x,b[2]);b[3]=Math.max(y,b[3]);b[4]++}const [l,r]=eyes;
if(!l[4]||!r[4]||l[1]!==r[1]||l[3]!==r[3]||Math.abs((l[2]-l[0])-(r[2]-r[0]))>1)roll.first.push({k,v,z,f,eyes});roll.views++}}}return roll},keys.slice(i,i+45));roll.views+=r.views;roll.candidates+=r.candidates;fail.push(...r.first)}
assert.deepEqual(errors,[]);if(fail.length)console.log(fail.length,JSON.stringify(fail.slice(0,7)));assert.equal(fail.length,0,'both eyes must render on same output rows at the tested near-frontal orientations');console.log('PASS symmetric eye apertures / same baseline:',roll.candidates,'profiles,',roll.views,'distance and view pairs.');
}finally{await bs.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});