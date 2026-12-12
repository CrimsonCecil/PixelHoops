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
     lob:[[12,'jump',.91],[13,'bump',.75],[60,'swish',1.24],[60,'cheerSoft',.8]],
     block:[[8,'jump'],[22,'bigblock',1.03,-.12],[22,'cheer2',.55],[56,'grab']],
     pair:[[19,'bump',.73],[42,'squeak',1.1],[45,'jump',.78],[69,'jump',.9],[117,'board',1.08],[130,'swish',1.13],[130,'cheerSoft',.76]],
     mill:[[16,'bump2',1.03],[18,'jump'],[45,'dunk',1.09],[45,'cheer2',.72]],
     impact:[[18,'jump',.94],[32,'pass',1.52,-.23],[40,'bump',.78]],
     slam:[[53,'catch',1.15,-.22],[74,'pass',1.39],[80,'bounce',1.21,.18],[86,'catch',1.16,.24],[94,'bump2',1.11]],
     big:[[112,'jump'],[128,'jump',.68],[138,'dunk',1.13],[138,'cheer2',.76]],
     handle:[[11,'bump',.82],[18,'jump',.89],[30,'gtick2',.72],[32,'pass',1.46,-.27],[54,'catch',1.14],[59,'squeak',.79],[67,'bounce',1.12,.15],[76,'bump',.7]],
     shot:[[90,'gtick2',.7],[95,'jump',1.14],[150,'clockHorn',.62],[220,'rim',.96,.12],[316,'rim',.91,-.11],[333,'swish',1.35],[333,'cheer2',.94],[362,'bounce',.72]]
   })){
     const times=timeline(part);
     for(const [tick,name,gain,pan] of cues){
       const idx=times.findIndex(t=>Math.round(t)>=tick);
       if(idx<0)throw Error(part+' '+tick);
       const frame=off[part]+idx; console.log(part,name,frame);await fx(frame,name,gain,pan)
     }
   }
   for(const e of [[256,'swoosh',.72],[516,'swoosh',.78],[732,'swoosh',.81],[998,'crowdIn',.61],[1020,'swoosh',.65],[1034,'jump',.81]])await fx(...e);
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
