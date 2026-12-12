const {open,chromium,fs}=require('./load.cjs');
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});
 try{
 const page=await open(b);
 for(const path of [__dirname+'/base.js',__dirname+'/moves.js',__dirname+'/tempo.js',__dirname+'/music.js','js/audio.js'])await page.addScriptTag({path:require('path').resolve(path)});
 await page.evaluate(async order=>{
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
   for(const [part,cues] of Object.entries({
     dawn:[[65,'bounce',1.22,.15]],
     spin:[[65,'bounce',1.14],[131,'squeak',.94],[185,'bounce',.86]],
     lob:[[7,'pass',1.58,-.3],[40,'jump',1.09],[51,'catch',1.14],[116,'board',1.15],[141,'swish',1.24],[141,'cheerSoft',.85]],
     block:[[8,'jump'],[22,'bigblock',1.03,-.12],[22,'cheer2',.55],[56,'grab']],
     impact:[[19,'jump',.85],[21,'bump2',1.06],[45,'rim',1.23,.24]],
     pair:[[8,'pass',1.5,-.29],[32,'jump'],[41,'catch'],[54,'dunk',1.04],[54,'cheer2',.62],[81,'bounce',.8]],
     mill:[[35,'jump'],[44,'catch'],[61,'dunk',1.08],[61,'cheer2',.6],[88,'bounce',.83]],
     slam:[[19,'jump'],[88,'dunk',1.03],[88,'cheer2',.57],[115,'bounce',.77]],
     big:[[19,'jump'],[92,'dunk',1.13],[92,'cheer2',.59],[119,'bounce',.72]],
     handle:[[0,'squeak',.78],[14,'bounce',1.05,.2],[30,'gtick2',.71],[42,'squeak',.9],[49,'bounce',1.1,-.18],[65,'bounce',1.1,.15]],
     shot:[[90,'gtick2',.7],[95,'jump',1.14],[108,'bump',.75],[150,'clockHorn',.62],[218,'rim',.94,.12],[284,'rim',.84,-.11],[295,'rim',.76,-.06],[304,'swish',1.35],[304,'cheer2',.94]]
   })){
     const times=timeline(part);
     for(const [tick,name,gain,pan] of cues){
       const idx=times.findIndex(t=>Math.round(t)>=tick);
       if(idx<0)throw Error(part+' '+tick);
       const frame=off[part]+idx; console.log(part,name,frame);await fx(frame,name,gain,pan)
     }
   }
   for(const e of [[256,'swoosh',.72],[516,'swoosh',.78],[732,'swoosh',.81],[998,'crowdIn',.61]])await fx(...e);
   const pcm=new Int16Array(out.length);
   for(let i=0;i<out.length;i++){
     const c=out[i]+.12*(out[i-(i%2?17279:12385)]||0)+.057*(out[i-26304]||0);
     pcm[i]=Math.round(Math.tanh(c*2.08)*30811*Math.min(1,(out.length-i)/(sr*.7)));
   }
   window.sndBytes=new Uint8Array(pcm.buffer);
 },require('./order.json'));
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
