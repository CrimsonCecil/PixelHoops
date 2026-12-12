const {boot,chromium,fs}=require('./engine.cjs');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});try{
const p=await boot(b);
for(const n of ['base','moves','tempo','scene'])await p.addScriptTag({path:__dirname+'/'+n+'.js'});
const data=await p.evaluate(()=>{
 const worlds=PH.COURTS.list.concat({id:'arena',name:'主场球馆'});
 const out={};
 for(const {id,name} of worlds){
  prepare('spin'); PH.render.setScene(id);
  window.lens=()=>[0,9.04,1.65,-.56,12.48,3.20,395];out[id]=shoot(40);
 }
 const grid=cv(996,1564);grid.fillStyle='#0a1122';grid.fillRect(0,0,996,1564);
 Object.assign(grid,{textBaseline:'middle',font:"16px 'Fusion Pixel 12px Proportional SC'"});
 worlds.forEach(({id,name},i)=>{
   const x=12+(i%2)*492,y=10+Math.floor(i/2)*310;
   grid.fillStyle='#151e34';grid.fillRect(x,y,480,302);
   grid.fillStyle='#ffc15f';grid.fillText(('0'+(i+1)).slice(-2),x+12,y+17);
   grid.fillStyle='#ecf2ff';grid.fillText(name,x+48,y+17);
   prepare('spin');PH.render.setScene(id);shoot(40);
   grid.drawImage(PH.render.getCtx().canvas,x,y+32);
 });
 out.courts=grid.canvas.toDataURL();
 return out
});
for (const [id,url] of Object.entries(data))fs.writeFileSync(__dirname+'/'+id+'.png',Buffer.from(url.split(',')[1],'base64'))
}finally{await b.close()}})()
