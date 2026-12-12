// Edit at 30 fps; beat lengths in frames. Steps 75, 90, 100, 112.5, 120, 129, 138, 150, 164, 180.
window.bars=[24,20,20,18,16,16,15,14,14,13,13,12,12,11,11,11,10];
window.beats=[];
let beatAt=0;
for(const step of bars)for(let j=0;j<4;j++){beats.push(beatAt);beatAt+=step}
if(beatAt!==1000)throw Error(beatAt);
const timings=window.timeline, origLens=window.lens;
const cut={
 dawn:[[0,0],[72,108],[96,149]],
 spin:[[0,4],[19,37],[36,63],[67,104],[79,119]],
 lob:[[0,0],[15,23],[34,43],[62,70],[79,89]],
 block:[[0,0],[21,24],[34,37],[65,84]],
 pair:[[0,0],[19,27],[36,47],[60,77],[79,106]],
 mill:[[0,3],[10,27],[23,45],[39,71],[59,108]],
 impact:[[0,0],[19,29],[42,55],[55,73]],
 slam:[[0,0],[13,25],[27,62],[39,84],[51,110]],
 big:[[0,0],[12,32],[27,66],[35,78],[51,110]],
 clock:[[0,0],[23,36]], handle:[[0,0],[24,29],[67,74]],
 shot:[[0,0],[15,21],[32,47],[48,77],[62,103],[78,128],[88,147],[99,158],[116,182],[147,209]]
};
const mapFrames=id=>{
 const a=cut[id],out=[];
 for(let k=1;k<a.length;k++){
   const [f,u]=a[k-1],[e,v]=a[k];
   for(let t=f;t<e;t++)out.push(u+(v-u)*(t-f)/(e-f));
 }
 if(id!=='dawn')out.push(a.at(-1)[1]);
 return out;
};
const steps=Object.fromEntries(Object.keys(cut).map(k=>[k,mapFrames(k)]));
window.timeline=id=>{
 const prev=timings(id);
 return steps[id].map(t=>lerp(prev[Math.floor(t)],prev[Math.ceil(t)],t%1))
};
window.lens=(id,i,p,b,H,j)=>{
 const u=steps[id][j];
 if(id==='dawn'&&j<72){
  const k=smooth(j/72);return [0,11.85-k*1.75,2.44-.99*k,-.74+.71*k,11.1-4.45*k,4.9-4.29*k,402]
 }
 if(id==='shot'&&j>=129){
  const k=smooth((j-129)/18);return [.19,8.55,1.58,-.94+.07*k,9.63+1.81*k,1.59+1.28*k,408]
 }
 if(id==='shot' && j>116){
  const k=smooth((j-116)/24);
  return [0,12.24,2.93-1.4*k,-.49-.58*k,3.87+5.5*k,2.27-.78*k,431]
 }
 return origLens(id,i,p,b,H,u)
}
// Uninterrupted multiplayer possessions. The cuts only change cameras, never physics.
const ramp=window.timeline, track=window.lens;
Object.assign(cut,{
 lob:[[0,1],[14,17],[40,39],[60,60],[79,86]],
 pair:[[0,1],[24,44],[40,68],[56,95],[73,130],[79,143]],
 mill:[[0,0],[12,17],[36,41],[44,45],[59,69]],
 impact:[[0,0],[20,21],[38,32],[55,52]],
 slam:[[0,53],[12,69],[24,80],[36,88],[51,108]],
 big:[[0,109],[10,120],[26,136],[33,138],[51,164]],
 handle:[[0,0],[18,24],[28,34],[44,54],[67,86]],
 shot:[[0,87],[15,98],[32,113],[48,150],[62,176],[78,220],[88,246],[99,305],[107,316],[116,333],[147,373]]
});
const rebuilt=['lob','pair','mill','impact','slam','big','handle','shot'];
window.timeline=id=>rebuilt.includes(id)?mapFrames(id):ramp(id);
window.lens=(id,i,p,b,H,j)=>{
 let k;
 switch(id){
 case 'lob':
   if(j<23){k=j/23;return [2.14-1.26*k,11.73,1.23+.56*k,-.91-.34*k,5.24,.94+k*.62,400]}
   k=(j-23)/57;return [.23-.49*k,12,2.13+.66*Math.sin(3.33*k),-2.01-.34*k,5.04-.63*Math.sin(k*3),1.34+2.4*k,413];
 case 'pair':
   if(j<40){k=j/40;return [p.x*.46,9.64+.93*k,1.06+.38*k,1.88+.38*k,4.5+.7*k,.64+.42*k,386]}
   k=(j-40)/40;return [-.39,11.19+1.04*k,1.89+1.16*smooth(k*1.5),.65+.59*k,5.64-1.19*k,2.65+1.44*k,399];
 case 'mill':
   if(j<19){k=j/19;return [-.16,10.84+.92*k,1.44+.57*k,-1.38+.34*k,5.21,.9-.24*k,400]}
   k=(j-19)/41;return [-.12,12.13,2.51+.32*Math.sin(4.67*k),2.1+.54*k,5.34-.68*Math.sin(3*k),1.14+4.71*smooth(k),388];
 case 'impact':
   if(j<22){k=j/22;return [-.89+.44*k,9.79+.41*k,1.46+.29*k,-1.32+.39*k,10.83-1.21*k,5.51-1.1*k,380]}
   k=(j-22)/34;return [.53-3.38*smooth(k),10.71,1.94-.4*k,-.15+.71*k,6.24+1.95*k,2.09+1.45*k,386];
 case 'slam':
   k=j/52;return [-3.23+2.63*smooth(k),9.83+.79*k,1.21+.12*k,-.98+.65*k,7.53-.16*k,4.45-3.3*smooth(k),395];
 case 'big':
   if(j<34){k=j/34;return [-.21,11.76+.4*k,1.89+1.08*smooth(k),-1.29+.63*k,6.26-1.37*k,4.15+1.28*k,387]}
   k=(j-34)/18;return [-.22,11.95,2.74-.99*k,1.82+.77*k,4.74+2.8*k,5.38+1.47*k,387];
 case 'handle':
   if(j<30){k=j/30;return [-.3,9.03+.13*k,1.52+.37*k,-.4+.24*k,11.82-1.73*k,6.35-2*k,377]}
   if(j<44){k=(j-30)/14;return [-.27,9.2-1.43*k,1.59,.68+.44*k,9.13-.94*k,3.91-.45*k,375]}
   k=(j-44)/24;return [.31,6.18,.92+.19*k,1.75-.52*k,4.85+.88*k,.89+.82*k,387];
 case 'shot':
   if(j<33){k=j/33;return [.33,6.07,1.33+1.01*smooth(k),1.19+.32*k,5.14-.52*k,1.03+.97*k,399]}
   if(j<49){k=(j-33)/16;return [.17,8.22,2.16+1.26*smooth(k),.95+.2*k,10.95+.55*k,2.6-1.54*k,392]}
   if(j<63){k=(j-49)/14;return [b.x,b.y+.37,b.z-.39,.79+.26*k,4.04-.67*k,2.48+.32*k,402]}
   if(j<89){k=(j-63)/26;return [.04,12.09,3.53-.3*smooth(k),.69-.41*k,4.21-1.04*k,2.04+.39*k,420]}
   if(j<117){k=(j-89)/28;return [0,12.24,3.12-.08*k,-.41-.26*k,2.72+1.14*smooth(k),2.61-.33*k,431]}
   if(j>=129){k=smooth((j-129)/18);return [.09,9.05,1.58,-.68+.13*k,11.57+1.81*k,3.18+1.95*k,397]}
 }
 return track(id,i,p,b,H,j)
}
