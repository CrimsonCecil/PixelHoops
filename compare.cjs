const {boot,chromium,fs}=require('./engine.cjs'),cp=require('child_process');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});try{
const takes=[];
for(const revision of ['755eff8',null]){
const p=await boot(b,revision);
for(const n of ['base','moves','tempo','scene']){
 const content=fs.readFileSync(__dirname+'/'+n+'.js','utf8').replace("mode:'cinema'","mode:'1p'");
 await p.addScriptTag({content})
}
 takes.push(await p.evaluate(()=>{

  const images=[];
  for(const k of ['rooftop','park','arena']){
    prepare('spin');PH.render.setScene(k);
    window.lens=()=>[0,9.12,1.62,-.65,12.48,3.37,412];images.push(shoot(40));
  }
  return images
 }))
}
const p=await boot(b);
const board=await p.evaluate(async takes=>{
 const c=cv(2000,1926),ink='#0c1321',pale='#e9f1fa',muted='#a4b8ca',sun='#ffbd5b';
 const fill=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
 const text=(x,y,size,str,col,align='left')=>{c.fillStyle=col;c.font='600 '+size+'px "PingFang SC",sans-serif';c.textBaseline='alphabetic';c.textAlign=align;c.fillText(str,x,y)};
 fill(0,0,2000,1926,ink);fill(32,33,8,41,sun);
 text(60,67,36,'像素斗牛    /    球场光影',pale);text(1964,61,24,'PIXEL HOOPS     ·     480 × 270     /     2×',muted,'right');
 for(const [i,[name,note]] of [['01     天台日落','远近楼群、夕阳斜光与落地长影'],['02     夜间公园','青紫侧灯和冷暖分区'],['03     主场球馆','压暗上层看台，保留场内的亮部']].entries()){
  const y=148+595*i;
  text(34,y-16,23,name,pale);text(991,y-16,21,'当前线上',muted,'right');
  text(1009,y-16,23,note,pale);text(1968,y-16,21,'本次调整',sun,'right');
  for(let j=0;j<2;j++){const im=new Image();im.src=takes[j][i];await im.decode();c.drawImage(im,32+976*j,y,960,540)}
 }
 return c.canvas.toDataURL()
},takes);
fs.writeFileSync(__dirname+'/lighting.png',Buffer.from(board.split(',')[1],'base64'));
}finally{await b.close()}})();
