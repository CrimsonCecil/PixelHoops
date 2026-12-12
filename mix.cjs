const {open,chromium,fs}=require('./load.cjs');
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});
 try{
 const page=await open(b,'new');
 for(const path of [__dirname+'/base.js',__dirname+'/moves.js','js/audio.js'])await page.addScriptTag({path:require('path').resolve(path)});
 await page.evaluate(async order=>{
   const sr=48000,fps=30,off={},cache={};
   let frames=0;
   for (const [part,n] of Object.entries(order)){off[part]=frames;frames+=n}
   const out=new Float32Array(sr*frames*2/fps);
   const put=(i,v,pan=0)=>{out[i*2]+=v*(1-pan);out[i*2+1]+=v*(1+pan)};
   const clip=async(kind,name,start,duration,gain=1,pan=0)=>{
     const data=cache[name]||=await PH.audio.mixRender(kind,name,duration);
     const j=Math.round(start*sr/fps);
     for(let i=0;i<data.length && j+i<out.length/2;i++){
       const t=(j+i)/sr;
       const fade=kind==='music'?Math.min(1,(data.length-i)/(sr*.17)):1;
       const duck=name==='p1'?Math.min(1,.53+(t-5)*.055)*(t>11.86&&t<12.5?.23:1):1;
       put(j+i,data[i]*gain*fade*duck,pan);
     }
   };
   // Time values in this section are edit frames. No music under the last possession.
   await clip('music','p1',off.curry,20,1.26);
   await clip('music','p5',off.pair,15,.94);
   await clip('music','p1!',off.legends,6.22,1.03);
   await clip('music','win',off.logo,3,.93);
   const tau=Math.PI*2;
   function pulse(frame,gain=.1){
     for(let i=0;i<sr*.65;i++){
       const t=i/sr;
       const y=Math.sin(tau*(48*t+2.5*(1-Math.exp(-43*t))))+.23*Math.sin(tau*97*t);
       put(frame*1600+i,y*gain*Math.exp(-10*t)*Math.min(1,t*400))
     }
   }
   function swell(end,sec,gain,dir=1){
     let lp=0,b=0; const n=Math.round(sec*sr);
     for(let i=0;i<n;i++){
       const x=i/n;
       lp+=(Math.random()*2-1-lp)*(.04+.17*x*x);b+=(lp-b)*.023;
       put(end*1600-n+i,(lp-b)*gain*x*x*Math.min(1,(n-i)/750),dir*(x-.5))
     }
   }
   for(let [frame,hz,pan] of [[0,110,0],[5,165,.3],[16,220,-.3],[38,330,.32],[66,392,-.32],[92,494,.24]]){
     for(let i=0;i<sr*4;i++){
       const t=i/sr,x=frame*1600+i;
       put(x,.021*Math.min(1,t*4)*Math.exp(-t*.79)*Math.min(1,(4-t)*4)*(Math.sin(tau*hz*t)+.36*Math.sin(tau*(hz*2+1.1)*t)),pan)
     }
   }
   for(const [f,s,g] of [[108,3.5,.026],[150,1.05,.079],[225,.53,.059],[300,1,.09],[375,1.44,.096],[495,.41,.064],[622,.7,.063],[750,1.16,.13],[827,.55,.073],[975,.52,.092],[1046,.56,.068],[1172,.55,.068],[1200,.47,.072],[1275,1.45,.105],[1353,.75,.079],[1551,.87,.041],[1710,.6,.092]])swell(f,s,g,f%2?-1:1);
   for(const f of [108,150,225,300,375,622,750,827,975,1046,1172,1200,1275,1353,1682,1710])pulse(f,.101);
   for(const f of [1389,1418,1445,1471,1495,1517,1537,1556,1611,1641]){
     pulse(f,.057);pulse(f+5,.038)
   }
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
       await fx(off[part]+idx,name,gain,pan)
     }
   }
   for(const e of [[146,'cheerSoft',.49],[225,'cheerSoft',.57],[300,'badge',.82],[375,'start',.61],[865,'jump',.72,.25],[923,'swish',1.14],[924,'cheerSoft',.68],[955,'bounce',.76],[1200,'badge',.78],[1551,'swoosh',.75],[1687,'crowdIn',.63]])await fx(...e);
   const pcm=new Int16Array(out.length);
   for(let i=0;i<out.length;i++){
     const c=out[i]+.12*(out[i-(i%2?17279:12385)]||0)+.057*(out[i-26304]||0);
     pcm[i]=Math.round(Math.tanh(c*2.86)*30811*Math.min(1,(out.length-i)/(sr*.7)));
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
