// 赛中场边漫画。画布跟随比分牌下方的空间等比缩放，右侧只镜像图案，文字仍然正读。
(function(){
  const PH=window.PH, w=136, h=52;
  const ink='#100f23',paper='#fff5d7',sun='#ffce38';
  const colours=[['#2552cb','#47bdff','#aafaff'],['#b92e46','#ff6547','#ffc595']];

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
    canvas.width=w;canvas.height=h;
    const c=canvas.getContext('2d'),[base,mid,hi]=colours[side];
    c.imageSmoothingEnabled=false;
    function rect(x,y,a,b,col){
      c.fillStyle=col;c.fillRect(x,y,a,b);
    }
    function poly(col,...xy){
      c.fillStyle=col;c.beginPath();
      for(let i=0;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
      c.closePath();c.fill();
    }
    function speaker(x,y,n,col){
      rect(x,y-2,3,5,col);rect(x+3,y-3,1,7,col);rect(x+4,y-4,2,9,col);
      if(n>=1){rect(x+8,y-2,1,5,col);rect(x+7,y-3,1,1,col);rect(x+7,y+3,1,1,col);}
      if(n>=2){rect(x+11,y-3,1,7,col);rect(x+10,y-4,1,1,col);rect(x+10,y+4,1,1,col);}
      if(n>=3){rect(x+14,y-4,1,9,col);rect(x+13,y-5,1,1,col);rect(x+13,y+5,1,1,col);}
    }
    function head(x,y,n,frame){
      // 身体留在底边，头部有独立的点头帧和口型帧。
      c.save();c.translate(x,y);
      const up=n===3?-2:n===2?-1:0,lean=n>1?(frame%4===0?2:1):0;
      c.drawImage(face,0,23,40,17,0,23,40,17);
      c.translate(lean,up);
      c.drawImage(face,0,0,40,25,0,0,40,25);
      if(n){
        const open=n===3?6:n===2?4:2;
        rect(15,19,10,n===1?2:3,ink);rect(16,19,8,open,ink);
        rect(16,19,8,1,'#fff5db');
        if(n>1)rect(17,19+open-2,6,1,'#f7776d');
        if(n===3)rect(18,22,4,1,'#ffb585');
      }
      c.restore();
    }
    function speed(x,y,col){
      for(let i=0;i<3;i++){
        const a=x+5*i;
        poly(col,a,y,a+3,y,a-2,y+12,a-5,y+12);
      }
    }
    function flash(x,y,n){
      if(n<2)return;
      poly(ink,x-1,y+9,x+3,y-3,x+9,y-2,x+2,y+10);
      poly(sun,x+1,y+7,x+4,y-1,x+6,y,x+2,y+8);
      if(n===3) {
        poly(ink,x+3,y+10,x+13,y+3,x+15,y+8,x+5,y+12);
        poly(paper,x+5,y+10,x+12,y+5,x+13,y+7,x+5,y+11);
      }
    }
    function paint(level,frame){
      const n=level===3 ? [3,2,1,3,1][frame%5] : level;
      c.clearRect(0,0,w,h);
      c.save();
      if(side){c.translate(w,0);c.scale(-1,1);}
      poly(ink,0,18,21,11,14,3,50,14,59,9,45,49,0,49);
      poly(base,0,20,41,11,55,12,43,46,0,46);
      poly(mid,0,21,45,12,0,38);
      speed(6,34,hi);
      head(5,6,n,frame);
      rect(0,45,43,2,mid);
      flash(33,3,n);
      const u=w-3;
      poly(ink,47,11,u,11,u-6,41,45,41,47,34,36,27,44,26);
      poly(base,49,13,u-2,13,u-7,39,47,39,49,31,42,28,46,27);
      poly(ink,49,8,u,8,u-7,38,44,38,46,33,36,26,45,25);
      poly(paper,51,11,u-3,11,u-9,35,48,35,49,31,42,27,48,27);
      poly(ink,u-23,1,u+1,1,u-3,15,u-26,15);
      poly(sun,u-22,3,u-1,3,u-4,13,u-24,13);
      speaker(u-20,8,n,ink);
      c.restore();
      c.font='12px "Fusion Pixel 12px Proportional SC",monospace';
      c.textAlign='center';c.textBaseline='middle';c.fillStyle=ink;
      c.fillText(label,side?w-86:86,24,69);
    }
    paint(0,0);
    return src=>animate(canvas,src,paint);
  }
  PH.managerBubble={draw};
})();
