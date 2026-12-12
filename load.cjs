const fs=require('fs'),{chromium}=require('playwright');
async function open(b,revision) {
 const p=await b.newPage({viewport:{width:1440,height:940}});
 p.on('pageerror',e=>console.log(e));p.on('console',m=>{if(m.type()==='log')console.log(m.text())});
 await p.setContent('<style>@font-face{font-family:"Fusion Pixel 12px Proportional SC";src:url(data:font/woff2;base64,'+fs.readFileSync('fonts/fusion-pixel-sc.woff2').toString('base64')+')}html,body{margin:0;background:#131a27}canvas{image-rendering:pixelated}</style><canvas id="court"></canvas>');
 for(const name of ['tune','ptype','courts','bound-defaults','bound-ink','render','roster','measurements','r5','r2k','game','b5','team5','team3']){
 let s=revision&&['render','courts'].includes(name)?require('child_process').execFileSync('git',['show',revision+':js/'+name+'.js'],{encoding:'utf8'}):fs.readFileSync('js/'+name+'.js','utf8');

 // Off-line capture uses cinema mode (no HUD), with the 3v3 board in the arena.
 if(name==='render' && process.argv[1].endsWith('shoot.cjs'))s=s.replace("'1 ON 1'", "'3 ON 3'");
 await p.addScriptTag({content:s})}
 await p.addScriptTag({content:fs.readFileSync('qa/spin-footwork.cjs','utf8').split("if (typeof require === 'function'")[0]});
 await p.evaluate(async()=>{
 await document.fonts.load("12px 'Fusion Pixel 12px Proportional SC'");
 const R=PH.render;R.init(document.querySelector('canvas'));
 window.camera=(x,y,z,yaw,d,h,zoom=380)=>{let cam=R.cam,sa=Math.sin(yaw),ca=Math.cos(yaw),pitch=Math.atan2(z-h,d);
 Object.assign(cam,{x:x-d*sa,y:y-d*ca,z:h,F:zoom,yaw,sa,ca,oy:0,ox:0,fy:Math.cos(pitch),fz:Math.sin(pitch),uy:-Math.sin(pitch),uz:Math.cos(pitch)})};
 window.cv=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=false;return ctx};
 });
 return p
}
module.exports={open,chromium,fs};
