const {open,chromium,fs}=require('./load.cjs');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});try{
 const page=await open(b,'new');
 for(const path of [__dirname+'/angles.js','js/audio.js'])await page.addScriptTag({path:require('path').resolve(path)});
 const sound=await page.evaluate(async()=>{
   const sr=48000,frames=390, out=new Float32Array(sr*frames*2/30), music=PH.audio.mixRender,cache={};
   const clip=async(kind,name,start,duration,gain,pan=0)=>{
     const data=cache[name]||=await music(kind,name,duration);
     for(let i=0,j=start*sr/30;i<data.length && j+i<out.length/2;i++){
       const t=(j+i)/sr;
       const fade=kind==='music'?Math.min(1,(data.length-i)/(sr*.24)):1;
       const duck=name==='p1'?(t<1.2?.66:t>8.6&&t<9.24?.51:1):1;
       const v=data[i]*gain*fade*duck;
       out[(j+i)*2]+=v*(1-pan);out[(j+i)*2+1]+=v*(1+pan);
     }
   };
   await clip('music','p1',0,10.01,1.32);
   await clip('music','win',300,3,1);
   for (const [part,offset,cues] of [
    ['spin',0,[[65,'bounce',1.14],[131,'squeak',.94],[185,'bounce',.81]]],
    ['lob',120,[[7,'pass',1.58,-.3],[40,'jump',1.09],[51,'catch',1.14],[116,'board',1.15],[141,'swish',1.24],[141,'cheerSoft',.9]]],
    ['slam',210,[[19,'jump',1.27],[88,'dunk',1.05,-.09],[88,'cheer2',.68],[119,'bounce',.73]]]]){
    const times=timeline(part);
    for(const [tick,name,gain,pan] of cues){
     const start=offset+times.findIndex(t=>t>=tick);
     console.log(name,start);await clip('sfx',name,start,1.95,gain,pan)
    }
   }
   const pcm=new Int16Array(out.length);
   for(let i=0;i<out.length;i++){
    const c=out[i]+.11*(out[i-(i%2?17279:12385)]||0)+.057*(out[i-26304]||0);
    pcm[i]=Math.round(Math.tanh(c*2.86)*30811*Math.min(1,(out.length-i)/(sr*.7)));
   }
   let s='',bytes=new Uint8Array(pcm.buffer);
   for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
   return btoa(s)
 });fs.writeFileSync(__dirname+'/opening.pcm',Buffer.from(sound,'base64'));
}finally{await b.close()}})()
