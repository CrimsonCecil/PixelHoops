const {open,chromium,fs}=require('./load.cjs');
async function boot(b,revision){
 const page=await open(b,revision),read=n=>fs.readFileSync('qa/'+n+'.cjs','utf8');
 for(let key of ['winning-shot-slow'])
  await page.addScriptTag({content:read(key).split("if (typeof require === 'function'")[0]});
 await page.addScriptTag({path:__dirname+'/situations.js'});
 return page
}
module.exports={boot,chromium,fs};
