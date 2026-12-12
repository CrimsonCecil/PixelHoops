const {open,chromium,fs}=require('./load.cjs');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});
try{
const page=await open(b);
await page.addScriptTag({content:fs.readFileSync('js/input.js','utf8')});
await page.addScriptTag({content:fs.readFileSync('js/render5.js','utf8')});
const data=await page.evaluate(()=>{
 const {game:g,render:R,render5:r,T5}=PH;
 g.seed(73); T5.start({home:'LAL',away:'BOS',human:-1});
 const T=T5.T,c=R.getCtx(),{players}=g.G,frames=[];
 T.banner=null;Object.assign(T.cam,{preset:'broadcast',zoom:13,height:1});
 r.reset();
 players.forEach((p,i)=>{
  const [x,y]=[[-.63,-3.26],[.61,-4.37],[-.65,-2.32],[.64,-1.43],[0,-.53]][i%5],a=i<5?1:-1;
  if(i%5!==4)Object.assign(p,{x:x*a,y:y*a,face:Math.atan2(-y*a,-x*a)});
  Object.assign(p.col,{inkKey:'shadow'+i,style:['fade','locks','swept','curlfade','afro'][i%5],mask:null,beard:'',band:null,tattoos:null});
 });
 const original=R.drawPlayer,mask=new Uint8Array(480*270);
 R.drawPlayer=(p,o)=>{
  const a=new Uint32Array(c.getImageData(0,0,480,270).data.buffer);
  const h=original(p,o),b=new Uint32Array(c.getImageData(0,0,480,270).data.buffer);
  for(let k=0;k<a.length;k++)if(a[k]!==b[k])mask[k]=p.tm+1;
  return h
 };
 let t=0;
 for(let j=0;j<36;j++){
   const u=j/35;
   while(t<Math.round(13+u*38)){T5.tick(1/60);t++}
   mask.fill(0);
   T.cam.zoom=13.09+u*.92;T.cam.height=1.2-u*1.08;
   r.CAM5.oy=37;r.render(T,1/60);
   const pic=c.getImageData(0,0,480,270),q=pic.data;
   for(let k=0;k<mask.length;k++){
     const x=k%480,y=k/480|0,n=k*4;
     const v=(q[n]*.24+q[n+1]*.64+q[n+2]*.12)/255;
     const g=Math.max(0,1-((x-240)/281)**2-((y-112)/181)**2);
     const l=Math.max(0,1-Math.abs(y-108)/83)*g;
     const f=Math.min(1,.85*v+.44*g+.24*l);
     const col=mask[k]?(mask[k-480]!==mask[k]||!mask[k+(x>240?-1:1)]?[255,185,83]:mask[k]===1?[9+11*v,17+19*v,42+25*v]:[22+24*v,11+12*v,33+18*v]):[10+254*f*f,15+152*f*f,38+36*f+42*(1-f)*g];
     q[n]=col[0];q[n+1]=col[1];q[n+2]=col[2]
   }
   c.putImageData(pic,0,0); R.drawBall({...g.G.ball,x:0,y:0});
   c.textAlign='center';c.font='36px "Fusion Pixel 12px Proportional SC"';
   c.fillStyle='#12132b';c.fillRect(178,214,124,42); c.fillStyle='#ffb531';c.fillRect(179,254,122,3);
   c.fillStyle='#fff6e2';c.fillText('5 V 5',240,248);
   frames.push(c.canvas.toDataURL())
 }
 return frames
});
data.forEach((s,j)=>fs.writeFileSync(__dirname+'/f/five'+String(j).padStart(3,'0')+'.png',Buffer.from(s.split(',')[1],'base64')))
}finally{await b.close()}})()
