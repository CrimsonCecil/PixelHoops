const {open,chromium,fs}=require('./load.cjs');
(async()=>{const b=await chromium.launch({executablePath:process.env.PH_CHROME});try{const p=await open(b);
for(const n of ['input','render5'])await p.addScriptTag({content:fs.readFileSync('js/'+n+'.js','utf8')});
const x=await p.evaluate(()=>{
const {game:g,render:R,render5:r,T5}=PH;g.seed(59);T5.start({home:'BOS',away:'LAL',human:-1});
const c=cv(960,542);
const t=T5.T;
for(let j=0;j<=270;j++){
 T5.tick(1/60);
 if(j!==40&&j!==270)continue;
 for (const a of ['broadcast','2k']){
  t.cam.preset=a;r.reset();
  for(let i=0;i<40;i++)r.render(t,1/60);
  c.drawImage(R.getCtx().canvas,a==='2k'?480:0,j===40?0:272);
  r.restore();
 }
}return c.canvas.toDataURL()
});fs.writeFileSync(__dirname+'/full.png',Buffer.from(x.split(',')[1],'base64'))
}finally{await b.close()}})()
