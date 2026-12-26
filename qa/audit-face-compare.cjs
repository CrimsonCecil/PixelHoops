// The browser page is isolated from the game. Only the manual appearance table
// differs between left and right. No pose, size, light or angle adjustments.
module.exports = function compare({observations}) {
  const {game:G,render:R}=PH, keys=Object.keys(observations).filter(k=>observations[k].previous && G.ARCH[k]);
  if (!keys.length) return null;
  const width=575,height=183, cv=document.createElement('canvas');
  cv.width=2*width; cv.height=72+Math.ceil(keys.length/2)*height;
  const c=cv.getContext('2d'),b=document.createElement('canvas');
  b.width=b.height=72;
  const ctx=b.getContext('2d');
  const txt=(v,x,y,s,color='#edf2ff',max=500)=>{c.fillStyle=color;c.font='600 '+s+'px "PingFang SC",sans-serif';c.fillText(v,x,y,max)};
  c.fillStyle='#0d1726';c.fillRect(0,0,cv.width,cv.height);
  txt('PIXEL HOOPS     /     造型复核',20,31,20,'#ffbd72');
  txt('左为修改前，右为复核后。两边依次为正面 28 档、侧转 45° 和远景 8 档。',20,56,15,'#aec6dc',930);
  c.imageSmoothingEnabled=false;
  const summary={};
  for(const [i,k] of keys.entries()){
    const original=PH.rosterLooks[k],x=i%2*width,y=72+Math.floor(i/2)*height;
    const rendered=[];
    for(const [side,look] of [observations[k].previous,original].entries()){
      const dx=x+side*278;
      c.fillStyle=side?'#163742':'#253449';c.fillRect(dx+7,y,278,height-6);
      PH.rosterLooks[k]=look;
      const p=G.t5.makePlayer(0,k,'human');G.dress(p);
      const snaps=[];
      for(const [z,turn,offset,zoom] of [[28,0,70,3],[20,Math.PI/4,171,3],[8,0,240,4]]){
        ctx.clearRect(0,0,72,72);
        R.drawHead(ctx,p.col,36,36,z,turn-Math.PI/2);
        snaps.push(b.toDataURL());
        c.drawImage(b,dx+offset-36*zoom,y+74-36*zoom,72*zoom,72*zoom);
      }
      rendered.push(snaps);
    }
    if (!original) delete PH.rosterLooks[k];
    const [front,side,far]=rendered[0].map((s,i)=>s!==rendered[1][i]);
    summary[k]={front,side,far};
    txt(G.ARCH[k].full,x+19,y+162,15,undefined,245);
    txt(front||side||far?'已更新':'保留原稿',x+297,y+162,14,'#7be6c9');
    txt(k,x+390,y+162,12,'#a7cdd3',165);
  }
  return {summary,png:cv.toDataURL().split(',')[1]};
};
