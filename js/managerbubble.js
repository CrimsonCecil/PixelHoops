// 赛中教练名牌。两边共用比分牌下方的布局，只镜像底板和头像，文字保持正读。
(function(){
  const PH=window.PH, w=136, h=52;
  const ink='#090d20', navy='#10172b', white='#fff9ec';
  const colours=[
    {team:'#2658b5',edge:'#75bcff',base:'#1c3766',tile:'#223e70'},
    {team:'#a72d2c',edge:'#ff8373',base:'#73303a',tile:'#80333b'}
  ];
  const waves=[[2,4,4,2,2],[4,8,12,6,4],[6,12,6,10,4],[8,12,8,14,6]];

  // 跟随实际播放时钟，每秒取 12 格口型。战术口令抢占、关语音或换人时停止重绘。
  function animate(canvas,src,paint){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const {context,buffer}=src, start=context.currentTime, samples=buffer.getChannelData(0);
    function tick(){
      if(!canvas.isConnected){clearInterval(timer);return;}
      const age=context.currentTime-start, from=Math.floor(age*buffer.sampleRate);
      const end=Math.min(samples.length,from+Math.round(buffer.sampleRate/12));
      let energy=0,count=0;
      for(let i=from;i<end;i+=4){energy+=samples[i]**2;count++;}
      const rms=count?Math.sqrt(energy/count):0;
      paint(rms<.011?0:rms<.055?1:rms<.115?2:3,Math.floor(age*12));
    }
    const timer=setInterval(tick,1000/12);
    src.addEventListener('ended',()=>{
      clearInterval(timer);
      if(canvas.isConnected)paint(0,0);
    },{once:true});
    tick();
  }

  function draw(canvas,avatar,side,label){
    const face=document.createElement('canvas');
    face.width=face.height=40;
    PH.managerPortrait.draw(face,avatar);
    // 名牌的布局尺寸不变，以双倍分辨率绘制像素字。
    canvas.width=w*2;canvas.height=h*2;
    const c=canvas.getContext('2d'),{team,edge,base,tile}=colours[side];
    c.scale(2,2);
    c.imageSmoothingEnabled=false;
    function rect(x,y,a,b,col){
      c.fillStyle=col;c.fillRect(x,y,a,b);
    }
    function text(value,x,y,size,width){
      c.font=size+'px "Fusion Pixel 12px Proportional SC",monospace';
      // 按字形可见边界居中，消除句末全角标点带来的偏移。
      const m=c.measureText(value);
      const scale=Math.min(1,width/(m.actualBoundingBoxLeft+m.actualBoundingBoxRight));
      const left=(side?w-x:x)-(m.actualBoundingBoxRight-m.actualBoundingBoxLeft)*scale/2;
      const baseline=y+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2;
      c.save();
      c.translate(Math.round(left),Math.round(baseline));
      c.scale(scale,1);
      c.fillStyle=white;c.fillText(value,0,0);
      c.restore();
    }
    function orient(){
      if(side){c.translate(w,0);c.scale(-1,1);}
    }
    c.save();
    orient();
    rect(0,1,w,45,ink);
    rect(2,3,132,41,navy);
    rect(1,2,42,43,team);
    rect(0,1,2,45,edge);
    rect(44,2,91,17,team);
    c.restore();
    text(side?'对方教练':'我方教练',74,10.5,12,52);
    text(label,89,32,16,84);
    // 只重画头像和声波，喊声较大时抬头一格，肩膀保持原位。
    function paint(level,frame){
      const n=level===3?[3,2,1,3,1][frame%5]:level;
      c.save();
      orient();
      rect(2,3,40,41,base);
      for(let i=0;i<5;i++)for(let j=i%2;j<5;j+=2)rect(2+i*8,4+j*8,8,8,tile);
      const lift=n===3?1:0;
      c.drawImage(face,0,24,40,16,2,28,40,16);
      c.drawImage(face,0,0,40,24+lift,2,4-lift,40,24+lift);
      if(n){
        rect(18,23-lift,8,n+2,'#421b22');
        rect(19,23-lift,6,1,'#fff4d9');
        rect(20,24+n-lift,4,1,'#f07967');
      }
      rect(108,3,18,14,team);
      waves[n].forEach((height,i)=>rect(108+i*4,10-height/2,2,height,white));
      c.restore();
    }
    paint(0,0);
    return src=>animate(canvas,src,paint);
  }
  PH.managerBubble={draw};
})();
