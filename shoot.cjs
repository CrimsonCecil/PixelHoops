const {boot,chromium,fs}=require('./engine.cjs');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});try{
 const page=await boot(b);
 for(const n of ['base','moves','tempo','scene'])await page.addScriptTag({path:__dirname+'/'+n+'.js'});
 fs.mkdirSync(__dirname+'/f',{recursive:true});
 const all=await page.evaluate(()=>Object.keys(clips));
 for(const part of process.argv.length>2?process.argv.slice(2):all) {
   const frames=await page.evaluate(part=>prepare(part),part);
   if(frames!==require('./order.json')[part])throw Error(part+' '+frames);
   for(let i=0;i<frames;i+=15) {
    const pics=await page.evaluate(([i,max])=>Array.from({length:Math.min(15,max-i)},(_,n)=>shoot(i+n)),[i,frames]);
    for(let k=0;k<pics.length;k++)fs.writeFileSync(__dirname+'/f/'+part+String(i+k).padStart(3,'0')+'.png',Buffer.from(pics[k].split(',')[1],'base64'));
   }
   fs.writeFileSync(__dirname+'/'+part+'.json',JSON.stringify(await page.evaluate(()=>events)));
   console.log('Shot',part,frames)
 }
}finally{await b.close()}})()
