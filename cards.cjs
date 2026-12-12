const {boot,chromium,fs}=require('./engine.cjs');
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.PH_CHROME});try{
 const page=await boot(b);
 for(const name of ['rise','stars','legends']){
 const count=require('./order.json')[name];
 const files=({rise:['tip183','spin000'],stars:['reverse125','range000'],legends:['thunder089','feed000']})[name];
 const refs=files.map(file=>'data:image/png;base64,'+fs.readFileSync(__dirname+'/f/'+file+'.png').toString('base64'));
 const cards=await page.evaluate(async({name,count,refs})=>{
 const ends=await Promise.all(refs.map(async raw=>{const i=new Image();i.src=raw;await i.decode();return i}));
  const top=name==='stars';
  const sides=name==='rise'?[['flagg','C. FLAGG','弗拉格','32','#103761','#17769a','#84f3fa'],['edwards','A. EDWARDS','爱德华兹','5','#46246c','#7c39ac','#ffc588']]:top?[['curry','S. CURRY','库里','30','#103476','#177adc','#84dcff'],['lebron','L. JAMES','詹姆斯','23','#531936','#c22e36','#ffb45c']]:
   [['kobe','K. BRYANT','科比','24','#39165a','#7a39b6','#ffda61'],['jordan','M. JORDAN','乔丹','23','#65142b','#cb2037','#ffe09c']];
  const c=cv(480,270),paper='#f8f1d6',ink='#0b0d20',ret=[];
  const fill=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))};
  function text(str,x,y,n,col,align='center',bold=false){
   c.font=n+'px "Fusion Pixel 12px Proportional SC"';c.textAlign=align;c.textBaseline='alphabetic';
   c.fillStyle=col;c.fillText(str,x,y);if(bold)c.fillText(str,x+1,y)
  }
  const cut=y=>264-Math.floor(y/9)*2;
  const stills=sides.map(([k],i)=>{
     const art=cv(222,218);
     PH.render.playerShow(art.canvas,PH.game.ARCH[k],i,{lean:0},i?-.34:.34,0,true);
     return art.canvas;
  });
  for(let j=0;j<count;j++){
   fill(0,0,480,270,ink);
   for(const [i,[key,en,cn,no,base,hot,light]] of sides.entries()){
    const dir=i?-1:1,x=i?355:125,edge=i?479:0;
    c.save();c.beginPath();
    for(let y=0;y<270;y+=3)c.rect(i?cut(y)+3:0,y,i?480-cut(y)-3:cut(y)-3,3);c.clip();
    fill(0,0,480,270,base);
    for(let y=0;y<270;y+=2) {
      const dx=16+Math.floor((237-y)*.68/2)*2;
      fill(i?480-dx-167:dx,y,167,2,hot);
      fill(i?480-dx-181:dx+177,y,3,2,light);
      for(let n=0;n<31;n++)if((y/2+n)%2===0)fill(edge+dir*n*4,y,n>12?1:2,n>12?1:2,hot);
    }
    for(let v=0;v<15;v++){
      const a=(v*137+(name==='rise'?5:top?8:12)*j)%395-85;
      fill(i?480-a-52:a,27+(v*81)%178,13+v*2,v%4===0?2:1,v%3===0?light:paper);
    }
    text(no,i?421:58,130,111,base,'center',true);
    c.drawImage(stills[i],x-111,17);
    fill(0,197,480,64,ink);fill(0,197,480,3,light);
    text(en,x,228,25,paper,'center',true);
    text(cn,x,250,17,light,'center',true);
    c.restore()
   }
   fill(0,0,480,21,ink);fill(0,260,480,10,ink);
   text(name==='rise'?'01   /   RISING STARS':top?'02   /   ALL STARS':'03   /   LEGENDS     3 ON 3',240,15,12,paper);
   for(let i=0;i<7;i++){
    fill(116+i*6,8,4,4,sides[0][6]);fill(360-i*6,8,4,4,sides[1][6]);
   }
   const glyph=['1100110011111','1100110110000','1100110110000','1100110011110','1100110000011','0111100000011','0011000111110'];
   for(let dy of [3,0]){
    for(let y=0;y<7;y++)for(let x=0;x<13;x++)if(glyph[y][x]==='1'){
       const X=212+4*x+Math.floor((7-y)*.85),Y=109+4*y+dy;
       if(dy)fill(X-3,Y-6,10,13,ink);else fill(X,Y,4,4,y<3?paper:'#ffb136')
    }
   }
   const dur=name==='rise'?8:top?7:6;
   const entering=j<dur,u=entering?(j+1)/dur:(j-count+1+dur)/dur;
   if(entering||j>=count-dur){
    c.save();c.beginPath();
    for(let y=0;y<270;y+=3){
     const x=Math.round(576*u-96+(270-y)*.34);
     c.rect(entering?x:0,y,entering?480-x:x,3)
    }
    c.clip();c.drawImage(ends[entering?0:1],0,0);c.restore();
    for(let y=0;y<270;y+=3){
     const x=Math.round(576*u-96+(270-y)*.34);
     fill(x-4,y,9,3,ink);fill(x-2,y,4,3,entering?sides[0][6]:sides[1][6])
    }
   }
   ret.push(c.canvas.toDataURL())
  }
  return ret
 },{name,count,refs});
 cards.forEach((s,j)=>fs.writeFileSync(__dirname+'/f/'+name+String(j).padStart(3,'0')+'.png',Buffer.from(s.split(',')[1],'base64')))
 }
}finally{await b.close()}})()
