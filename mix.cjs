const {open,chromium,fs}=require('./load.cjs');
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});
 try{
 const page=await open(b);
 for(const path of [__dirname+'/base.js',__dirname+'/moves.js',__dirname+'/tempo.js',__dirname+'/music.js','js/audio.js'])await page.addScriptTag({path:require('path').resolve(path)});
 await page.evaluate(async ({order,events})=>{
   const sr=48000,fps=30,off={},cache={};
   let frames=0;
   for (const [part,n] of Object.entries(order)){off[part]=frames;frames+=n}
   const out=new Float32Array(sr*frames*2/fps);
   const put=(i,v,pan=0)=>{out[i*2]+=v*(1-pan);out[i*2+1]+=v*(1+pan)};
   const clip=async(kind,name,start,duration,gain=1,pan=0)=>{
     gain*=({dunk:.54,bigblock:.55,cheer2:.66,crowdIn:.63,swish:.83,swoosh:.52,clockHorn:.86,rim:.85})[name]??1;
     const data=cache[name]||=await PH.audio.mixRender(kind,name,duration);
     const j=Math.round(start*sr/fps);
     for(let i=0;i<data.length && j+i<out.length/2;i++){
       put(j+i,data[i]*gain,pan);
     }
   };
   scoreMusic(sr,put,off);
   const fx=(f,name,gain=1,pan=0)=>clip('sfx',name,f,2.25,gain,pan);
   for(const [part,cues] of Object.entries(events)){
     const times=timeline(part),seen=new Set();
     if(part==='win')cues.push([150,'clockHorn']);
     const levels={dunk:1.12,cheer2:.76,cheer:.75,cheerSoft:.64,bump:.81,bump2:.84,tick2:.7,clockHorn:.59,pass:1.39,bounce:1.07,squeak:.88,catch:1.18,board:1.1,rim:.95,swish:part==='win'?1.39:1.12,bigblock:1.13,jump:.82,grab:1};
     for(const [tick,name] of cues){
       if(!levels[name]||seen.has(name+tick))continue;
       seen.add(name+tick);
       const idx=times.findIndex(t=>Math.round(t)>=tick);
       if(idx<0)throw Error(part+' '+tick);
       await fx(off[part]+idx,name==='tick2'?'gtick2':name,levels[name],name==='pass'?-.21:name==='catch'?.19:0)
     }
   }
   for(const e of [[184,'swoosh',.72],[568,'swoosh',.78],[1012,'swoosh',.81],[1068,'crowdIn',.43],[1653,'crowdIn',.68],[1692,'swoosh',.65],[1714,'jump',.81]])await fx(...e);
   const pcm=new Int16Array(out.length);
   for(let i=0;i<out.length;i++){
     const c=out[i]+.12*(out[i-(i%2?17279:12385)]||0)+.057*(out[i-26304]||0);
     pcm[i]=Math.round(Math.tanh(c*2.08)*30811*Math.min(1,(out.length-i)/(sr*.7)));
   }
   window.sndBytes=new Uint8Array(pcm.buffer);
 },{order:require('./order.json'),events:Object.fromEntries(Object.keys(require('./order.json')).filter(n=>!['rise','stars','legends','five','logo'].includes(n)).map(n=>[n,require('./'+n+'.json')]))});
 const file=fs.openSync(__dirname+'/opening.pcm','w');
 for(let i=0;;i+=1024*1024){
   const audio=await page.evaluate(i=>{
     const bytes=sndBytes.subarray(i,i+1024*1024);
     let s='';
     for(let k=0;k<bytes.length;k+=8192)s+=String.fromCharCode(...bytes.subarray(k,k+8192));
     return btoa(s)
   },i);
   if(!audio)break;
   fs.writeSync(file,Buffer.from(audio,'base64'));
 }
 fs.closeSync(file);
 }finally{await b.close()}
})()
