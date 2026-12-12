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
