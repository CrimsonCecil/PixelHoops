const {open,chromium,fs}=require('./load.cjs');
async function boot(b,revision){
 const page=await open(b,revision),read=n=>fs.readFileSync('qa/'+n+'.cjs','utf8');
 for(let key of ['winning-dunk-slow','winning-shot-slow','hard-contact-impact'])
  await page.addScriptTag({content:read(key).split("if (typeof require === 'function'")[0]});
 const src=read('t3-alley-palm');
 await page.addScriptTag({content:'window.startLob=()=>{const mirror=1,dt=1/120;'+src.slice(src.indexOf('const { game: gm'),src.indexOf('for (const dt'))+src.slice(src.indexOf('  T3.stop()'),src.indexOf('  let peak'))+';return {G,p,tick(j){'+src.slice(src.indexOf('    const t=j*dt'),src.indexOf('    if (b.state==='))+'}}}'});
 await page.addScriptTag({path:__dirname+'/situations.js'});
 return page
}
module.exports={boot,chromium,fs};
